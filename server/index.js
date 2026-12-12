import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { CONFIG } from './config.js';
import { World } from './world.js';
import { handleMcpRequest, requireMcpToken } from './mcp.js';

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

const envNum = (name, d) => { const v = Number(process.env[name]); return Number.isFinite(v) && v > 0 ? v : d; };

export function startServer({
  port = process.env.PORT || 3000,
  dataFile = process.env.DATA_FILE || 'data/world.json',
  maxPlayersPerIp = envNum('MAX_PLAYERS_PER_IP', 3),       // jogadores criados por IP que ainda existem
  newPlayersPerMinute = envNum('NEW_PLAYERS_PER_MINUTE', 3), // criações por IP por minuto
  idlePlotMinutes = envNum('IDLE_PLOT_MINUTES', 30),          // libera terreno vazio de quem está offline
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
    let plotsFree = 0;
    for (let i = 0; i < CONFIG.GRID * CONFIG.GRID; i++) {
      const p = world.getPlot(i);
      if (p && p.ownerId == null) plotsFree++;
    }
    res.json({ ok: true, players: world.dynamicState().players.length, plotsFree });
  });
  app.use(express.static(path.join(ROOT, 'client')));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    res.status(err.status || 500).json({ error: err.message || 'error' });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
  const ipConns = new Map();   // ip -> número de WebSockets abertos
  const sockets = new Map(); // playerId -> ws
  const ipPlayers = new Map(); // ip -> Set(playerId) criados por esse IP
  const ipJoins = new Map();   // ip -> [timestamps de criação no último minuto]

  // Limita a criação de jogadores (e portanto de terrenos) por IP. → mensagem de erro ou null.
  const ipLimitError = (ip, now) => {
    const set = ipPlayers.get(ip);
    if (set) for (const id of set) if (!world.players.has(id)) set.delete(id);
    const recent = (ipJoins.get(ip) || []).filter((t) => now - t < 60000);
    ipJoins.set(ip, recent);
    if ((set?.size ?? 0) >= maxPlayersPerIp) return 'Limite de jogadores novos para este endereço. Use o token salvo (mesmo navegador) para voltar ao seu terreno.';
    if (recent.length >= newPlayersPerMinute) return 'Muitos jogadores novos a partir deste endereço. Tente de novo em um minuto.';
    return null;
  };
  const noteNewPlayer = (ip, id, now) => {
    if (!ipPlayers.has(ip)) ipPlayers.set(ip, new Set());
    ipPlayers.get(ip).add(id);
    ipJoins.get(ip).push(now);
  };

  const applyInput = (player, msg) => {
    let mx = num(msg.mx), mz = num(msg.mz);
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    world.setInput(player.id, { mx, mz, angle: num(msg.angle), fire: !!msg.fire });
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
    ws.pendingInput = null; // input que chegou acima do limite: aplicado no próximo tick, nunca descartado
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
      // acima do limite só interessa o input mais recente de quem já entrou; o resto nem é lido
      if (over && !player) return;
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch { return over ? undefined : send(ws, { t: 'error', message: 'Mensagem inválida.' }); }
      if (!msg || typeof msg !== 'object') return;
      if (over) {
        // acima do limite: descarta, mas guarda o input mais recente (o cliente só envia mudanças)
        if (player && msg.t === 'input') ws.pendingInput = msg;
        return;
      }
      try {
        if (msg.t === 'join') {
          if (player) return;
          const rawName = typeof msg.name === 'string' ? msg.name : '';
          const name = rawName.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 20) || 'Jogador';
          const token = typeof msg.token === 'string' && msg.token.length <= 100 ? msg.token : null;
          const isNew = !world.getPlayerByToken(token);
          if (isNew) {
            const err = ipLimitError(ip, now);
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
          if (isNew) noteNewPlayer(ip, p.id, now);
          player = p;
          sockets.set(p.id, ws);
          ws.playerId = p.id;
          clearTimeout(joinTimer);
          world.setOnline(p.id, true);
          send(ws, { t: 'welcome', you: { id: p.id, token: p.token, plotId: p.plotId }, world: world.staticState() });
        } else if (!player) {
          send(ws, { t: 'error', message: 'Envie join primeiro.' });
        } else if (msg.t === 'input') {
          // sempre aplica o input mais novo (setInput é barato); o limite é o global por socket
          ws.pendingInput = null;
          applyInput(player, msg);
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
  world.on('event', (evt) => {
    if (evt.kind === 'message') {
      const ws = sockets.get(evt.playerId);
      if (ws) send(ws, { t: 'event', ...evt });
    } else broadcast({ t: 'event', ...evt });
  });

  let last = process.hrtime.bigint();
  const tickTimer = setInterval(() => {
    const nowT = process.hrtime.bigint();
    const dt = Math.min(0.25, Number(nowT - last) / 1e9);
    last = nowT;
    try {
      for (const [id, ws] of sockets) {
        if (ws.pendingInput) { const m = ws.pendingInput; ws.pendingInput = null; applyInput({ id }, m); }
      }
      world.tick(dt);
      if (sockets.size) broadcast({ t: 'state', ...world.dynamicState() });
    } catch (err) { console.error('Erro no tick:', err); }
  }, 1000 / CONFIG.TICK_HZ);
  const reclaimTimer = setInterval(() => {
    try { world.reclaimIdlePlots(idlePlotMinutes * 60000); } catch (e) { console.error('Erro ao liberar terrenos:', e); }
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
