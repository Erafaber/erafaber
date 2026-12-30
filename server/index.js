// The Node development host: HTTP (static client and sim/, /api/health, the MCP endpoint),
// WebSocket connections handed to a GameHost (sim/host.js, which does everything between a
// client and the World), file storage, per-IP limits, the real-time loop and signals. The
// simulation modules stay free of Node: this file injects storage (storage.js) and AI-secret
// generation (node:crypto) and decides how many fixed ticks are due; it never passes wall-clock
// time into the world.
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { CONFIG } from '../sim/config.js';
import { World } from '../sim/world.js';
import { GameHost, playerMessage } from '../sim/host.js';
import { createAuth } from '../sim/auth.js';
import { fileStorage } from './storage.js';
import { handleMcpRequest, requireMcpToken } from './mcp.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

const TICK_MS = 1000 / CONFIG.TICK_HZ;
const MAX_CATCH_UP = 5;       // ticks run at most per timer callback; a longer stall slows the world down

// Client address for the per-IP limits. With TRUST_PROXY=1 it uses the first address of
// X-Forwarded-For (server behind nginx, a tunnel, etc.). IPv6 is grouped by /64, because a
// single host usually owns the whole /64 and could switch addresses at will.
export function clientIp(req, trustProxy = false) {
  let ip = '';
  if (trustProxy) {
    const xff = req?.headers?.['x-forwarded-for'];
    const first = (Array.isArray(xff) ? xff[0] : xff)?.split(',')[0]?.trim();
    if (first) ip = first;
  }
  if (!ip) ip = req?.socket?.remoteAddress || '';
  return normalizeIp(ip) || 'unknown';
}

export function normalizeIp(ip) {
  ip = String(ip).trim().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  if (!ip.includes(':')) return ip;
  // expands "::" and keeps the first 4 groups (the /64 prefix)
  const [head, tail] = ip.toLowerCase().split('::');
  const h = head ? head.split(':') : [];
  const t = tail !== undefined && tail ? tail.split(':') : [];
  if (t.length && t[t.length - 1].includes('.')) t.splice(-1, 1, '0', '0'); // embedded IPv4 suffix
  const groups = tail !== undefined ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  return groups.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(':') + '::/64';
}

/** Error message for the browser: world and market errors are already written for players, so they pass through as they are. */
export { playerMessage };

/**
 * Per-IP limits on player creation. Keeps only what still matters: IPs with no living players
 * and no creations in the last minute are dropped (otherwise the maps grow forever).
 */
export function makeIpLimiter({ maxPlayersPerIp, newPlayersPerMinute, hasPlayer }) {
  const ipPlayers = new Map(); // ip -> Set(playerId) created by this IP
  const ipJoins = new Map();   // ip -> [creation timestamps from the last minute]
  const tidy = (ip, now) => {
    const set = ipPlayers.get(ip);
    if (set) {
      for (const id of set) if (!hasPlayer(id)) set.delete(id);
      if (!set.size) ipPlayers.delete(ip);
    }
    const recent = (ipJoins.get(ip) || []).filter((t) => now - t < 60000);
    if (recent.length) ipJoins.set(ip, recent); else ipJoins.delete(ip);
    return { set: ipPlayers.get(ip), recent };
  };
  return {
    ipPlayers, ipJoins,
    /** → error message or null */
    check(ip, now) {
      const { set, recent } = tidy(ip, now);
      if ((set?.size ?? 0) >= maxPlayersPerIp) return 'New player limit reached for this address. Use the same browser (or your identity file) to return to your land.';
      if (recent.length >= newPlayersPerMinute) return 'Too many new players from this address. Try again in a minute.';
      return null;
    },
    note(ip, id, now) {
      if (!ipPlayers.has(ip)) ipPlayers.set(ip, new Set());
      ipPlayers.get(ip).add(id);
      if (!ipJoins.has(ip)) ipJoins.set(ip, []);
      ipJoins.get(ip).push(now);
    },
    /** Sweeps all IPs (called from time to time). */
    sweep(now) { for (const ip of new Set([...ipPlayers.keys(), ...ipJoins.keys()])) tidy(ip, now); },
  };
}

/**
 * Limits joins of any kind (reconnects included): every join builds and sends the whole static
 * world (up to a few MB), so a client must not be able to force it in a loop. Sliding window of
 * one minute per key (here: per IP; per public key the GameHost has its own, in game time). → { allow(key, now) → bool, sweep(now) }
 */
export function makeRateWindow(maxPerMinute) {
  const hits = new Map();   // key -> [timestamps in the last minute]
  const recent = (key, now) => {
    const list = (hits.get(key) || []).filter((t) => now - t < 60000);
    if (list.length) hits.set(key, list); else hits.delete(key);
    return list;
  };
  return {
    hits,
    allow(key, now) {
      const list = recent(key, now);
      if (list.length >= maxPerMinute) return false;
      list.push(now);
      hits.set(key, list);
      return true;
    },
    sweep(now) { for (const k of [...hits.keys()]) recent(k, now); },
  };
}

const envNum = (name, d) => { const v = Number(process.env[name]); return Number.isFinite(v) && v > 0 ? v : d; };

export function startServer({
  port = process.env.PORT || 3000,
  dataFile = process.env.DATA_FILE || 'data/world.json',
  maxPlayersPerIp = envNum('MAX_PLAYERS_PER_IP', 3),       // players created per IP that still exist
  newPlayersPerMinute = envNum('NEW_PLAYERS_PER_MINUTE', 3), // creations per IP per minute
  idlePlotMinutes = envNum('IDLE_PLOT_MINUTES', 30),          // frees the empty plot of someone who is offline
  idleBuiltPlotDays = envNum('IDLE_BUILT_PLOT_DAYS', 7),      // frees a built plot after this much offline time (real time)
  joinsPerMinuteToken = envNum('JOINS_PER_MINUTE_TOKEN', 5),   // joins (reconnections included) per player key per minute
  joinsPerMinuteIp = envNum('JOINS_PER_MINUTE_IP', 20),        // joins per IP per minute
  maxConnectionsPerIp = envNum('MAX_CONNECTIONS_PER_IP', 20),  // simultaneously open WebSockets per IP
  trustProxy = process.env.TRUST_PROXY === '1',                // uses the first X-Forwarded-For address
  // Names browsers reach this server under (location.host: "example.com", "192.168.1.5:3000"),
  // comma separated. A join signs the name the browser connected to (sim/auth.js), and only
  // these names plus localhost/127.0.0.1/[::1] at the listening port are accepted.
  publicHosts = process.env.PUBLIC_HOSTS || '',
} = {}) {
  const extraHosts = (Array.isArray(publicHosts) ? publicHosts : String(publicHosts).split(',')).map((h) => String(h).trim().toLowerCase()).filter(Boolean);
  let server = null;
  const hostIds = () => {
    const port = server?.address()?.port;
    if (!port) return extraHosts;
    const loop = ['localhost', '127.0.0.1', '[::1]'];
    return [...extraHosts, ...loop.map((h) => `${h}:${port}`), ...(port === 80 || port === 443 ? loop : [])];
  };
  const reclaim = { emptyMs: idlePlotMinutes * 60000, builtMs: idleBuiltPlotDays * 24 * 3600000 };
  const world = new World({ storage: dataFile ? fileStorage(dataFile) : null, newSecret: () => crypto.randomUUID(), reclaim });
  world.load();
  // the reclaim thresholds are world state; a changed environment is applied as an input at this tick
  world.setReclaimRules(reclaim);
  // nobody is connected to a server that just started: players saved as online go offline now
  // (their absence and truce countdown start at this tick)
  for (const p of [...world.players.values()]) if (p.online) world.setOnline(p.id, false);

  // Per-IP limits (they need the socket's address): player creation and joins of any kind.
  const ipLimit = makeIpLimiter({ maxPlayersPerIp, newPlayersPerMinute, hasPlayer: (id) => world.players.has(id) });
  const ipJoinsAll = makeRateWindow(joinsPerMinuteIp);
  const host = new GameHost({
    world,
    auth: createAuth(),
    hostIds,
    random: (buf) => crypto.getRandomValues(buf),
    limits: { joinsPerMinutePerKey: joinsPerMinuteToken },
    gate: {
      check({ remote, isNew }) {
        const now = Date.now();
        // 1013 (try again later): the client retries with backoff, it does not give up
        if (!ipJoinsAll.allow(remote, now)) return { message: 'Too many connections in a row. Retrying shortly...', code: 1013, reason: 'too many joins' };
        if (isNew) {
          const err = ipLimit.check(remote, now);
          if (err) return { message: err, code: 1008, reason: 'too many players' };
        }
        return null;
      },
      joined({ remote, playerId, isNew }) { if (isNew) ipLimit.note(remote, playerId, Date.now()); },
    },
  });

  const app = express();
  app.disable('x-powered-by');
  app.use('/vendor/three', express.static(path.join(ROOT, 'node_modules/three/build')));
  app.use('/vendor/three-addons', express.static(path.join(ROOT, 'node_modules/three/examples/jsm')));
  // the browser imports the portable modules (sim/auth.js through client/identity.js, later the whole simulation)
  app.use('/sim', express.static(path.join(ROOT, 'sim')));
  app.use('/net', express.static(path.join(ROOT, 'net')));
  // AI secret checked before express.json: a client without one cannot make the server parse 2 MB
  app.post('/mcp', requireMcpToken(world), express.json({ limit: '2mb' }), (req, res) => {
    Promise.resolve(handleMcpRequest(world, req, res)).catch((err) => {
      console.error('MCP error:', err);
      if (!res.headersSent) res.status(500).json({ error: 'internal error' });
    });
  });
  const notAllowed = (req, res) => res.status(405).set('Allow', 'POST').json({ error: 'Method not allowed' });
  app.get('/mcp', notAllowed);
  app.delete('/mcp', notAllowed);
  app.get('/api/health', (req, res) => {
    let landsFree = 0;
    for (let i = 0; i < CONFIG.GRID * CONFIG.GRID; i++) {
      const p = world.getPlot(i);
      if (p && p.ownerId == null && !p.public) landsFree++;
    }
    res.json({ ok: true, players: world.players.size, landsFree });
  });
  app.use(express.static(path.join(ROOT, 'client')));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    res.status(err.status || 500).json({ error: err.message || 'error' });
  });

  server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8192 });
  const ipConns = new Map();   // ip -> number of open WebSockets
  // a broadcast hands the same object to every connection: serialize it once
  const wire = new WeakMap();
  const encode = (msg) => {
    let data = wire.get(msg);
    if (data === undefined) { data = JSON.stringify(msg); wire.set(msg, data); }
    return data;
  };

  wss.on('connection', (ws, req) => {
    const ip = clientIp(req, trustProxy);
    const conns = (ipConns.get(ip) || 0) + 1;
    ipConns.set(ip, conns);
    let counted = true;
    const release = () => {
      if (!counted) return;
      counted = false;
      const n = (ipConns.get(ip) || 1) - 1;
      if (n <= 0) ipConns.delete(ip); else ipConns.set(ip, n);
    };
    if (conns > maxConnectionsPerIp) {
      release();
      ws.close(1008, 'too many connections');
      return;
    }
    const connId = host.open({
      remote: ip,
      send: (msg) => { if (ws.readyState === WebSocket.OPEN) ws.send(encode(msg)); },
      close: (code, reason) => {
        ws.close(code, reason);
        // a flooding client may not finish the closing handshake
        if (code === 1008 || code === 1009) setTimeout(() => ws.terminate(), 1000).unref?.();
      },
    });
    ws.on('message', (raw) => {
      try {
        const p = host.receive(connId, raw.toString());
        if (p) p.catch((err) => console.error('Join error:', err));
      } catch (err) { console.error('Error handling message:', err); }
    });
    ws.on('close', () => { release(); host.closed(connId); });
    ws.on('error', () => {});
  });

  // Fixed-step loop: real time only decides how many whole ticks are due (accumulator with a
  // bounded catch-up); the world itself only ever advances by exactly 1/TICK_HZ per tick.
  let last = performance.now(), behind = 0;
  const tickTimer = setInterval(() => {
    const now = performance.now();
    behind += (now - last) / TICK_MS;
    last = now;
    let due = Math.floor(behind);
    if (due > MAX_CATCH_UP) { behind = due = MAX_CATCH_UP; }   // after a long stall: drop the backlog
    behind -= due;
    if (due <= 0) return;
    try { host.advance(due); } catch (err) { console.error('Tick error:', err); }
  }, TICK_MS);
  const sweepTimer = setInterval(() => {
    ipLimit.sweep(Date.now());
    ipJoinsAll.sweep(Date.now());
  }, 60000);
  sweepTimer.unref?.();
  const saveTimer = setInterval(() => { try { world.save(); } catch (e) { console.error('Error saving:', e); } }, 10000);

  let closed = false;
  const close = () => {
    if (closed) return Promise.resolve();
    closed = true;
    clearInterval(tickTimer);
    clearInterval(saveTimer);
    clearInterval(sweepTimer);
    try { world.save(); } catch (e) { console.error('Error saving:', e); }
    return new Promise((resolve) => {
      for (const ws of wss.clients) ws.terminate();
      wss.close(() => server.close(() => { host.dispose(); resolve(); }));
      server.closeAllConnections?.();
    });
  };

  server.listen(Number(port));
  return { server, world, host, close };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 3000;
  const app = startServer({ port });
  app.server.on('listening', () => console.log(`Erafaber is up: http://localhost:${app.server.address().port}`));
  app.server.on('error', (e) => { console.error('Failed to start the server:', e.message); process.exit(1); });
  const stop = () => { app.close().then(() => process.exit(0)); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
