import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { CONFIG } from './config.js';
import { RULES } from './rules.js';
import { World } from './world.js';
import { handleMcpRequest, requireMcpToken } from './mcp.js';
import { toPortuguese } from './errors-pt.js';
import { StateEncoder } from './state-delta.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

const MSG_LIMIT_PER_S = 60;   // acima disso, mensagens são descartadas (exceto o input mais novo)
const MSG_FLOOD_PER_S = 200;  // acima disso, a conexão é encerrada (1008)

// Endereço do cliente para os limites por IP. Com TRUST_PROXY=1 usa o 1º endereço de
// X-Forwarded-For (servidor atrás de nginx, túnel etc.). IPv6 é agrupado por /64, porque um
// único host costuma ter a /64 inteira e poderia trocar de endereço à vontade.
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
  // expande "::" e fica com os 4 primeiros grupos (prefixo /64)
  const [head, tail] = ip.toLowerCase().split('::');
  const h = head ? head.split(':') : [];
  const t = tail !== undefined && tail ? tail.split(':') : [];
  if (t.length && t[t.length - 1].includes('.')) t.splice(-1, 1, '0', '0'); // sufixo IPv4 embutido
  const groups = tail !== undefined ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  return groups.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(':') + '::/64';
}

/** Erro já escrito em português para o jogador (não passa pela tradução). */
const ptError = (message) => Object.assign(new Error(message), { pt: true });
/** Mensagem de erro para o navegador: as do mundo/mercado vêm em inglês (para a IA) e são traduzidas. */
export const playerMessage = (e) => (e?.pt ? e.message : toPortuguese(e?.message));

/**
 * Limites de criação de jogadores por IP. Guarda só o que ainda importa: IPs sem jogadores vivos
 * e sem criações no último minuto são apagados (senão os mapas crescem para sempre).
 */
export function makeIpLimiter({ maxPlayersPerIp, newPlayersPerMinute, hasPlayer }) {
  const ipPlayers = new Map(); // ip -> Set(playerId) criados por esse IP
  const ipJoins = new Map();   // ip -> [timestamps de criação no último minuto]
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
    /** → mensagem de erro ou null */
    check(ip, now) {
      const { set, recent } = tidy(ip, now);
      if ((set?.size ?? 0) >= maxPlayersPerIp) return 'Limite de jogadores novos para este endereço. Use o token salvo (mesmo navegador) para voltar ao seu terreno.';
      if (recent.length >= newPlayersPerMinute) return 'Muitos jogadores novos a partir deste endereço. Tente de novo em um minuto.';
      return null;
    },
    note(ip, id, now) {
      if (!ipPlayers.has(ip)) ipPlayers.set(ip, new Set());
      ipPlayers.get(ip).add(id);
      if (!ipJoins.has(ip)) ipJoins.set(ip, []);
      ipJoins.get(ip).push(now);
    },
    /** Varre todos os IPs (chamado de tempos em tempos). */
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
  maxPlayersPerIp = envNum('MAX_PLAYERS_PER_IP', 3),       // jogadores criados por IP que ainda existem
  newPlayersPerMinute = envNum('NEW_PLAYERS_PER_MINUTE', 3), // criações por IP por minuto
  idlePlotMinutes = envNum('IDLE_PLOT_MINUTES', 30),          // libera terreno vazio de quem está offline
  idleBuiltPlotDays = envNum('IDLE_BUILT_PLOT_DAYS', 7),      // libera terreno construído após esse tempo offline (tempo real)
  joinsPerMinuteToken = envNum('JOINS_PER_MINUTE_TOKEN', 5),   // joins (reconexões incluídas) por token por minuto
  joinsPerMinuteIp = envNum('JOINS_PER_MINUTE_IP', 20),        // joins por IP por minuto
  maxConnectionsPerIp = envNum('MAX_CONNECTIONS_PER_IP', 20),  // WebSockets abertos ao mesmo tempo por IP
  trustProxy = process.env.TRUST_PROXY === '1',                // usa o 1º endereço de X-Forwarded-For
} = {}) {
  const world = new World({ dataFile });
  world.load();

  const app = express();
  app.disable('x-powered-by');
  app.use('/vendor/three', express.static(path.join(ROOT, 'node_modules/three/build')));
  app.use('/vendor/three-addons', express.static(path.join(ROOT, 'node_modules/three/examples/jsm')));
  // token conferido antes do express.json: cliente sem token não faz o servidor parsear 2 MB
  app.post('/mcp', requireMcpToken(world), express.json({ limit: '2mb' }), (req, res) => {
    Promise.resolve(handleMcpRequest(world, req, res)).catch((err) => {
      console.error('Erro MCP:', err);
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
  const ipConns = new Map();   // ip -> número de WebSockets abertos
  const sockets = new Map(); // playerId -> ws
  // Limita a criação de jogadores (e portanto de terrenos) por IP.
  const ipLimit = makeIpLimiter({ maxPlayersPerIp, newPlayersPerMinute, hasPlayer: (id) => world.players.has(id) });
  // Cada join envia o mundo estático inteiro: limita joins por token e por IP.
  const tokenJoins = makeRateWindow(joinsPerMinuteToken);
  const ipJoinsAll = makeRateWindow(joinsPerMinuteIp);

  const str = (v, max = 64) => (typeof v === 'string' && v.length <= max ? v : null);
  const need = (v, what) => { if (v == null) throw ptError(`Campo inválido: ${what}.`); return v; };
  const COMMANDS = {
    order: (p, m) => {
      if (!Array.isArray(m.unitIds) || m.unitIds.length > 100 || !m.unitIds.every((x) => typeof x === 'string' || typeof x === 'number')) throw ptError('Campo inválido: unitIds.');
      if (!m.order || typeof m.order !== 'object' || Array.isArray(m.order)) throw ptError('Campo inválido: order.');
      world.orderUnits(p.id, m.unitIds, m.order);
    },
    craft: (p, m) => {
      const times = m.times === undefined ? 1 : m.times;
      if (!Number.isInteger(times) || times < 1 || times > 1000) throw ptError('Quantidade inválida.');
      world.craft(p.id, need(str(m.recipe), 'recipe'), times);
    },
    recruit: (p, m) => { world.recruit(p.id, need(str(m.kind), 'kind')); },
    equip: (p, m) => {
      if (m.weapon !== null && str(m.weapon) === null) throw ptError('Campo inválido: weapon.');
      world.equipUnit(p.id, need(m.unitId, 'unitId'), m.weapon);
    },
    station: (p, m) => {
      if (!Number.isFinite(m.x) || !Number.isFinite(m.z)) throw ptError('Posição inválida.');
      const o = { type: need(str(m.type), 'type'), x: m.x, z: m.z, rot: Number.isFinite(m.rot) ? m.rot : 0 };
      if (typeof m.text === 'string') o.text = m.text.slice(0, 200);
      world.buildStation(p.id, o);
    },
    removeStation: (p, m) => { world.removeStation(p.id, need(m.id, 'id')); },
    dismiss: (p, m) => { world.dismissUnit(p.id, need(m.unitId, 'unitId')); },
    market: (p, m) => {
      if (m.op === 'offer') {
        const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
        if (!isObj(m.give) && !isObj(m.want)) throw ptError('Oferta vazia.');
        const o = { give: isObj(m.give) ? m.give : {}, want: isObj(m.want) ? m.want : {} };
        if (typeof m.to === 'string' && m.to) o.to = m.to.slice(0, 40);
        world.market.createOffer(p.id, o);
      } else if (m.op === 'accept') world.market.acceptOffer(p.id, need(str(m.offerId ?? m.id), 'offerId'));
      else if (m.op === 'cancel') world.market.cancelOffer(p.id, need(str(m.offerId ?? m.id), 'offerId'));
      else throw ptError('Operação de mercado inválida.');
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
    let winStart = 0, winCount = 0; // janela fixa de 1 s: custo O(1) por mensagem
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
        // muito acima do limite: encerra a conexão sem processar mais nada
        flooded = true;
        ws.close(1008, 'too many messages');
        setTimeout(() => ws.terminate(), 1000).unref?.();
        return;
      }
      const over = winCount > MSG_LIMIT_PER_S; // limite global por socket
      if (over) return; // acima do limite: descarta
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch { return over ? undefined : send(ws, { t: 'error', message: 'Mensagem inválida.' }); }
      if (!msg || typeof msg !== 'object') return;
      try {
        if (msg.t === 'join') {
          if (player) return;
          const rawName = typeof msg.name === 'string' ? msg.name : '';
          const name = rawName.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 20) || 'Jogador';
          const token = typeof msg.token === 'string' && msg.token.length <= 100 ? msg.token : null;
          const isNew = !world.getPlayerByToken(token);
          if (!ipJoinsAll.allow(ip, now) || (!isNew && !tokenJoins.allow(token, now))) {
            // 1013 (try again later): the client retries with backoff, it does not give up
            send(ws, { t: 'error', message: 'Muitas conexões seguidas. Tentando de novo em instantes...' });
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
            send(ws, { t: 'error', message: e.message === 'WORLD_FULL' ? 'O mundo está cheio: não há terrenos livres.' : 'Não foi possível entrar.' });
            return ws.close(1008, 'join failed');
          }
          const old = sockets.get(p.id);
          if (old && old !== ws) {
            old.replaced = true;
            send(old, { t: 'error', message: 'Você entrou em outra aba; esta conexão foi encerrada.' });
            old.close(4000, 'replaced');
          }
          if (isNew) ipLimit.note(ip, p.id, now);
          player = p;
          sockets.set(p.id, ws);
          ws.playerId = p.id;
          clearTimeout(joinTimer);
          world.setOnline(p.id, true);
          send(ws, { t: 'welcome', you: { id: p.id, token: p.token, plotId: p.plotId }, rules: RULES, world: world.staticState(), land: world.landState(p.id), offers: world.market.listOffers() });
          send(ws, encoder.full(world.dynamicState()));   // as próximas mensagens 'state' são só diferenças
        } else if (!player) {
          send(ws, { t: 'error', message: 'Envie join primeiro.' });
        } else if (typeof msg.t === 'string' && Object.hasOwn(COMMANDS, msg.t)) {   // never inherited names (constructor, __proto__...)
          try { COMMANDS[msg.t](player, msg); } catch (e) { send(ws, { t: 'error', message: playerMessage(e) }); }
        } else if (msg.t === 'chat') {
          if (typeof msg.text !== 'string') return;
          const text = msg.text.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
          if (!text) return;
          if (now - lastChat < 700) return send(ws, { t: 'error', message: 'Devagar com o chat.' });
          lastChat = now;
          broadcast({ t: 'event', kind: 'chat', name: player.name, text });
        }
      } catch (err) {
        console.error('Erro ao tratar mensagem:', err);
        send(ws, { t: 'error', message: 'Erro interno.' });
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
    if (ws) { try { send(ws, { t: 'land', land: world.landState(playerId) }); } catch (e) { console.error('Erro land:', e); } }
  });
  world.on('market', () => broadcast({ t: 'market', offers: world.market.listOffers() }));
  world.on('event', (evt) => {
    if (evt.kind === 'notice') {
      const ws = sockets.get(evt.playerId);
      if (ws) send(ws, { t: 'event', ...evt });
    } else broadcast({ t: 'event', ...evt });
  });

  // Estado dinâmico em diferenças (ver state-delta.js): quadro completo a cada 10 s.
  const encoder = new StateEncoder({ keyframeTicks: CONFIG.TICK_HZ * 10 });
  let last = process.hrtime.bigint();
  const tickTimer = setInterval(() => {
    const nowT = process.hrtime.bigint();
    const dt = Math.min(0.25, Number(nowT - last) / 1e9);
    last = nowT;
    try {
      world.tick(dt);
      if (sockets.size) broadcast(encoder.next(world.dynamicState()));
      else encoder.last.clear();   // sem ninguém ouvindo: o próximo a entrar recebe o quadro completo
    } catch (err) { console.error('Erro no tick:', err); }
  }, 1000 / CONFIG.TICK_HZ);
  const reclaimTimer = setInterval(() => {
    try { world.reclaimIdlePlots(idlePlotMinutes * 60000, { builtMs: idleBuiltPlotDays * 24 * 3600000 }); } catch (e) { console.error('Erro ao liberar terrenos:', e); }
    ipLimit.sweep(Date.now());
    tokenJoins.sweep(Date.now());
    ipJoinsAll.sweep(Date.now());
  }, 60000);
  reclaimTimer.unref?.();
  const saveTimer = setInterval(() => { try { world.save(); } catch (e) { console.error('Erro ao salvar:', e); } }, 10000);

  let closed = false;
  const close = () => {
    if (closed) return Promise.resolve();
    closed = true;
    clearInterval(tickTimer);
    clearInterval(saveTimer);
    clearInterval(reclaimTimer);
    try { world.save(); } catch (e) { console.error('Erro ao salvar:', e); }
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
  app.server.on('listening', () => console.log(`Mundo IA no ar: http://localhost:${app.server.address().port}`));
  app.server.on('error', (e) => { console.error('Falha ao iniciar o servidor:', e.message); process.exit(1); });
  const stop = () => { app.close().then(() => process.exit(0)); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
