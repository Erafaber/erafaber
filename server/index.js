// The Node host of the simulation: HTTP, WebSocket, MCP, the save file, tokens and the real-time
// tick loop. The simulation modules (world.js and what it imports) stay free of Node: this file
// injects storage (storage.js) and token generation (node:crypto) and decides how many fixed
// ticks are due; it never passes wall-clock time into the world.
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { CONFIG } from './config.js';
import { RULES } from './rules.js';
import { World } from './world.js';
import { fileStorage } from './storage.js';
import { handleMcpRequest, requireMcpToken } from './mcp.js';
import { StateEncoder } from './state-delta.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

const TICK_MS = 1000 / CONFIG.TICK_HZ;
const MAX_CATCH_UP = 5;       // ticks run at most per timer callback; a longer stall slows the world down
const MSG_LIMIT_PER_S = 60;   // above this, messages are dropped (except the newest input)
const MSG_FLOOD_PER_S = 200;  // above this, the connection is closed (1008)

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
export const playerMessage = (e) => String(e?.message || 'Something went wrong.');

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
      if ((set?.size ?? 0) >= maxPlayersPerIp) return 'New player limit reached for this address. Use your saved token (same browser) to return to your land.';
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
 * Limits joins of any kind (reconnects with a saved token included): every join builds and sends
 * the whole static world (up to a few MB), so a client must not be able to force it in a loop.
 * Sliding window of one minute per key (token and IP). → { allow(key, now) → bool, sweep(now) }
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
  joinsPerMinuteToken = envNum('JOINS_PER_MINUTE_TOKEN', 5),   // joins (reconnections included) per token per minute
  joinsPerMinuteIp = envNum('JOINS_PER_MINUTE_IP', 20),        // joins per IP per minute
  maxConnectionsPerIp = envNum('MAX_CONNECTIONS_PER_IP', 20),  // simultaneously open WebSockets per IP
  trustProxy = process.env.TRUST_PROXY === '1',                // uses the first X-Forwarded-For address
} = {}) {
  const reclaim = { emptyMs: idlePlotMinutes * 60000, builtMs: idleBuiltPlotDays * 24 * 3600000 };
  const world = new World({ storage: dataFile ? fileStorage(dataFile) : null, newToken: () => crypto.randomUUID(), reclaim });
  world.load();
  // the reclaim thresholds are world state; a changed environment is applied as an input at this tick
  world.setReclaimRules(reclaim);
  // nobody is connected to a server that just started: players saved as online go offline now
  // (their absence and truce countdown start at this tick)
  for (const p of [...world.players.values()]) if (p.online) world.setOnline(p.id, false);

  const app = express();
  app.disable('x-powered-by');
  app.use('/vendor/three', express.static(path.join(ROOT, 'node_modules/three/build')));
  app.use('/vendor/three-addons', express.static(path.join(ROOT, 'node_modules/three/examples/jsm')));
  // token checked before express.json: a client without a token cannot make the server parse 2 MB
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

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8192 });
  const ipConns = new Map();   // ip -> number of open WebSockets
  const sockets = new Map(); // playerId -> ws
  // Limits player creation (and therefore plots) per IP.
  const ipLimit = makeIpLimiter({ maxPlayersPerIp, newPlayersPerMinute, hasPlayer: (id) => world.players.has(id) });
  // Each join sends the whole static world: limit joins per token and per IP.
  const tokenJoins = makeRateWindow(joinsPerMinuteToken);
  const ipJoinsAll = makeRateWindow(joinsPerMinuteIp);

  const str = (v, max = 64) => (typeof v === 'string' && v.length <= max ? v : null);
  const need = (v, what) => { if (v == null) throw new Error(`Invalid field: ${what}.`); return v; };
  const COMMANDS = {
    order: (p, m) => {
      if (!Array.isArray(m.unitIds) || m.unitIds.length > 100 || !m.unitIds.every((x) => typeof x === 'string' || typeof x === 'number')) throw new Error('Invalid field: unitIds.');
      if (!m.order || typeof m.order !== 'object' || Array.isArray(m.order)) throw new Error('Invalid field: order.');
      world.orderUnits(p.id, m.unitIds, m.order);
    },
    craft: (p, m) => {
      const times = m.times === undefined ? 1 : m.times;
      if (!Number.isInteger(times) || times < 1 || times > 1000) throw new Error('Invalid quantity.');
      world.craft(p.id, need(str(m.recipe), 'recipe'), times);
    },
    recruit: (p, m) => { world.recruit(p.id, need(str(m.kind), 'kind')); },
    equip: (p, m) => {
      if (m.weapon !== null && str(m.weapon) === null) throw new Error('Invalid field: weapon.');
      world.equipUnit(p.id, need(m.unitId, 'unitId'), m.weapon);
    },
    station: (p, m) => {
      if (!Number.isFinite(m.x) || !Number.isFinite(m.z)) throw new Error('Invalid position.');
      const o = { type: need(str(m.type), 'type'), x: m.x, z: m.z, rot: Number.isFinite(m.rot) ? m.rot : 0 };
      if (typeof m.text === 'string') o.text = m.text.slice(0, 200);
      world.buildStation(p.id, o);
    },
    removeStation: (p, m) => { world.removeStation(p.id, need(m.id, 'id')); },
    dismiss: (p, m) => { world.dismissUnit(p.id, need(m.unitId, 'unitId')); },
    market: (p, m) => {
      if (m.op === 'offer') {
        const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
        if (!isObj(m.give) && !isObj(m.want)) throw new Error('The offer is empty.');
        const o = { give: isObj(m.give) ? m.give : {}, want: isObj(m.want) ? m.want : {} };
        if (typeof m.to === 'string' && m.to) o.to = m.to.slice(0, 40);
        world.market.createOffer(p.id, o);
      } else if (m.op === 'accept') world.market.acceptOffer(p.id, need(str(m.offerId ?? m.id), 'offerId'));
      else if (m.op === 'cancel') world.market.cancelOffer(p.id, need(str(m.offerId ?? m.id), 'offerId'));
      else throw new Error('Invalid market operation.');
    },
  };

  const send = (ws, obj) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
  };
  const broadcast = (obj) => {
    const data = JSON.stringify(obj);
    for (const ws of sockets.values()) if (ws.readyState === WebSocket.OPEN) ws.send(data);
  };

  wss.on('connection', (ws, req) => {
    let player = null;
    let winStart = 0, winCount = 0; // fixed 1 s window: O(1) cost per message
    let flooded = false;
    let lastChat = 0;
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
    const joinTimer = setTimeout(() => { if (!player) ws.close(1008, 'join timeout'); }, 10000);

    ws.on('message', (raw) => {
      if (flooded) return;
      const now = Date.now();
      if (now - winStart >= 1000) { winStart = now; winCount = 0; }
      winCount++;
      if (winCount > MSG_FLOOD_PER_S) {
        // far above the limit: close the connection without processing anything else
        flooded = true;
        ws.close(1008, 'too many messages');
        setTimeout(() => ws.terminate(), 1000).unref?.();
        return;
      }
      const over = winCount > MSG_LIMIT_PER_S; // global limit per socket
      if (over) return; // above the limit: drop
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch { return over ? undefined : send(ws, { t: 'error', message: 'Invalid message.' }); }
      if (!msg || typeof msg !== 'object') return;
      try {
        if (msg.t === 'join') {
          if (player) return;
          const rawName = typeof msg.name === 'string' ? msg.name : '';
          const name = rawName.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 20) || 'Player';
          const token = typeof msg.token === 'string' && msg.token.length <= 100 ? msg.token : null;
          const isNew = !world.getPlayerByToken(token);
          if (!ipJoinsAll.allow(ip, now) || (!isNew && !tokenJoins.allow(token, now))) {
            // 1013 (try again later): the client retries with backoff, it does not give up
            send(ws, { t: 'error', message: 'Too many connections in a row. Retrying shortly...' });
            return ws.close(1013, 'too many joins');
          }
          if (isNew) {
            const err = ipLimit.check(ip, now);
            if (err) {
              send(ws, { t: 'error', message: err });
              return ws.close(1008, 'too many players');
            }
          }
          let p;
          try { p = world.join(name, token); } catch (e) {
            send(ws, { t: 'error', message: e.message === 'WORLD_FULL' ? 'The world is full: there are no free plots.' : 'Could not join.' });
            return ws.close(1008, 'join failed');
          }
          const old = sockets.get(p.id);
          if (old && old !== ws) {
            old.replaced = true;
            send(old, { t: 'error', message: 'You joined from another tab; this connection was closed.' });
            old.close(4000, 'replaced');
          }
          if (isNew) ipLimit.note(ip, p.id, now);
          player = p;
          sockets.set(p.id, ws);
          ws.playerId = p.id;
          clearTimeout(joinTimer);
          world.setOnline(p.id, true);
          send(ws, { t: 'welcome', you: { id: p.id, token: p.token, plotId: p.plotId }, rules: RULES, world: world.staticState(), land: world.landState(p.id), offers: world.market.listOffers() });
          send(ws, encoder.full(world.dynamicState()));   // the next 'state' messages are only differences
        } else if (!player) {
          send(ws, { t: 'error', message: 'Send join first.' });
        } else if (typeof msg.t === 'string' && Object.hasOwn(COMMANDS, msg.t)) {   // never inherited names (constructor, __proto__...)
          try { COMMANDS[msg.t](player, msg); } catch (e) { send(ws, { t: 'error', message: playerMessage(e) }); }
        } else if (msg.t === 'chat') {
          if (typeof msg.text !== 'string') return;
          const text = msg.text.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
          if (!text) return;
          if (now - lastChat < 700) return send(ws, { t: 'error', message: 'Slow down with the chat.' });
          lastChat = now;
          broadcast({ t: 'event', kind: 'chat', name: player.name, text });
        }
      } catch (err) {
        console.error('Error handling message:', err);
        send(ws, { t: 'error', message: 'Internal error.' });
      }
    });

    ws.on('close', () => {
      clearTimeout(joinTimer);
      release();
      if (player && sockets.get(player.id) === ws) {
        sockets.delete(player.id);
        try { world.setOnline(player.id, false); } catch {}
      }
    });
    ws.on('error', () => {});
  });

  world.on('plot', (plot) => broadcast({ t: 'plot', plot }));
  // a hit that only lowers HP: [[plotId, partOrStationId, hp], ...] once per tick instead of the whole plot
  world.on('hp', (hp) => broadcast({ t: 'hp', hp }));
  world.on('nodes', (nodes) => broadcast({ t: 'nodes', nodes }));
  world.on('land', (playerId) => {
    const ws = sockets.get(playerId);
    if (ws) { try { send(ws, { t: 'land', land: world.landState(playerId) }); } catch (e) { console.error('Land error:', e); } }
  });
  world.on('market', () => broadcast({ t: 'market', offers: world.market.listOffers() }));
  world.on('event', (evt) => {
    if (evt.kind === 'notice') {
      const ws = sockets.get(evt.playerId);
      if (ws) send(ws, { t: 'event', ...evt });
    } else broadcast({ t: 'event', ...evt });
  });

  // Dynamic state as differences (see state-delta.js): a full frame every 10 s.
  const encoder = new StateEncoder({ keyframeTicks: CONFIG.TICK_HZ * 10 });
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
    try {
      for (let i = 0; i < due; i++) {
        world.tick();   // the idle-land reclaim runs inside tick() (world.reclaimRules)
      }
      if (sockets.size) broadcast(encoder.next(world.dynamicState()));
      else encoder.last.clear();   // nobody listening: the next one to join gets the full frame
    } catch (err) { console.error('Tick error:', err); }
  }, TICK_MS);
  const reclaimTimer = setInterval(() => {
    ipLimit.sweep(Date.now());
    tokenJoins.sweep(Date.now());
    ipJoinsAll.sweep(Date.now());
  }, 60000);
  reclaimTimer.unref?.();
  const saveTimer = setInterval(() => { try { world.save(); } catch (e) { console.error('Error saving:', e); } }, 10000);

  let closed = false;
  const close = () => {
    if (closed) return Promise.resolve();
    closed = true;
    clearInterval(tickTimer);
    clearInterval(saveTimer);
    clearInterval(reclaimTimer);
    try { world.save(); } catch (e) { console.error('Error saving:', e); }
    return new Promise((resolve) => {
      for (const ws of wss.clients) ws.terminate();
      wss.close(() => server.close(() => resolve()));
      server.closeAllConnections?.();
    });
  };

  server.listen(Number(port));
  return { server, world, close };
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
