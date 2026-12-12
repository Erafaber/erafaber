import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { startServer } from '../server/index.js';

const PORT = 3121;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mundo-e2e-'));
const dataFile = path.join(tmp, 'world.json');
let srv;

function wsMessages(ws) {
  const msgs = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    msgs.push(m);
    for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m); }
  });
  return {
    msgs,
    waitFor(pred, ms = 4000) {
      const found = msgs.find(pred);
      if (found) return Promise.resolve(found);
      return new Promise((resolve, reject) => {
        const w = { pred, resolve };
        waiters.push(w);
        setTimeout(() => { waiters.splice(waiters.indexOf(w), 1); reject(new Error('timeout waiting for WS message')); }, ms);
      });
    },
  };
}

async function mcp(token, method, params, id = 1) {
  const res = await fetch(`http://localhost:${PORT}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  });
  const text = await res.text();
  let body;
  if (text.startsWith('event:') || text.includes('\ndata:') || text.startsWith('data:')) {
    const line = text.split('\n').find((l) => l.startsWith('data:'));
    body = JSON.parse(line.slice(5));
  } else {
    try { body = JSON.parse(text); } catch { body = text; }
  }
  return { status: res.status, body };
}
const toolText = (r) => JSON.parse(r.body.result.content[0].text);

test('e2e: WebSocket join, MCP com token, update de terreno chega ao cliente', async () => {
  srv = startServer({ port: PORT, dataFile });
  await new Promise((r) => (srv.server.listening ? r() : srv.server.once('listening', r)));

  const health = await (await fetch(`http://localhost:${PORT}/api/health`)).json();
  assert.equal(health.ok, true);

  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const box = wsMessages(ws);
  await new Promise((r, j) => { ws.once('open', r); ws.once('error', j); });
  ws.send(JSON.stringify({ t: 'join', name: 'Tester' }));
  const welcome = await box.waitFor((m) => m.t === 'welcome');
  assert.ok(welcome.you.token);
  assert.equal(typeof welcome.you.plotId, 'number');
  assert.equal(welcome.world.plots.length, 25);
  const { token, plotId } = welcome.you;
  await box.waitFor((m) => m.t === 'state');

  // sem token -> 401; token invalido -> 401
  assert.equal((await mcp(null, 'tools/list', {})).status, 401);
  assert.equal((await mcp('bogus', 'tools/list', {})).status, 401);

  const init = await mcp(token, 'initialize', {
    protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' },
  });
  assert.equal(init.status, 200);
  assert.ok(init.body.result.serverInfo);
  assert.ok(init.body.result.instructions);

  const list = await mcp(token, 'tools/list', {}, 2);
  const names = list.body.result.tools.map((t) => t.name);
  for (const n of ['get_plot', 'place_blocks', 'fill_box', 'remove_box', 'clear_plot', 'spawn_npc', 'update_npc',
    'remove_npc', 'create_trigger', 'remove_trigger', 'set_plot_info', 'set_appearance', 'get_world']) {
    assert.ok(names.includes(n), `tool ${n}`);
  }
  assert.equal(names.length, 13);

  const plotUpdate = box.waitFor((m) => m.t === 'plot' && m.plot.id === plotId && m.plot.blocks.length === 27 && m.plot.npcs.length === 1);

  const fill = await mcp(token, 'tools/call', {
    name: 'fill_box', arguments: { x1: 2, y1: 0, z1: 2, x2: 4, y2: 2, z2: 4, kind: 'brick' },
  }, 3);
  assert.notEqual(fill.body.result.isError, true, JSON.stringify(fill.body));
  const npc = await mcp(token, 'tools/call', {
    name: 'spawn_npc', arguments: { name: 'Guarda', kind: 'humanoid', behavior: 'guard', hostile: true, x: 10, z: 10 },
  }, 4);
  assert.notEqual(npc.body.result.isError, true, JSON.stringify(npc.body));

  const upd = await plotUpdate;
  assert.equal(upd.plot.ownerId, welcome.you.id);

  const got = await mcp(token, 'tools/call', { name: 'get_plot', arguments: { include_blocks: false } }, 5);
  const plot = toolText(got);
  assert.ok(JSON.stringify(plot).includes('Guarda'));
  assert.ok(JSON.stringify(plot).includes('27'));

  // erro do mundo vira isError
  const bad = await mcp(token, 'tools/call', {
    name: 'fill_box', arguments: { x1: 0, y1: 0, z1: 0, x2: 1, y2: 1, z2: 1, kind: 'nope' },
  }, 6);
  assert.equal(bad.body.result.isError, true);

  // GET /mcp -> 405
  assert.equal((await fetch(`http://localhost:${PORT}/mcp`)).status, 405);

  ws.close();
});

async function openJoin(port, name, token) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  const box = wsMessages(ws);
  const closed = new Promise((r) => ws.once('close', (code) => r(code)));
  await new Promise((r, j) => { ws.once('open', r); ws.once('error', j); });
  ws.send(JSON.stringify({ t: 'join', name, ...(token ? { token } : {}) }));
  return { ws, box, closed };
}

test('e2e: inputs muito proximos nao se perdem (para depois de andar)', async () => {
  const { ws, box } = await openJoin(PORT, 'Rapido');
  const welcome = await box.waitFor((m) => m.t === 'welcome');
  const me = () => [...box.msgs].reverse().find((m) => m.t === 'state')?.players.find((p) => p.id === welcome.you.id);
  await box.waitFor((m) => m.t === 'state');
  ws.send(JSON.stringify({ t: 'input', mx: 1, mz: 0, angle: 0, fire: false }));
  await new Promise((r) => setTimeout(r, 10));
  ws.send(JSON.stringify({ t: 'input', mx: 0, mz: 0, angle: 0, fire: false }));
  await new Promise((r) => setTimeout(r, 300));
  const x1 = me().x;
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(me().x, x1, 'o jogador deve ficar parado depois do input de parar');
  // rajada acima de 60/s: o ultimo input (parar) ainda vale
  for (let i = 0; i < 80; i++) ws.send(JSON.stringify({ t: 'input', mx: i % 2 ? 1 : -1, mz: 0, angle: 0, fire: false }));
  ws.send(JSON.stringify({ t: 'input', mx: 0, mz: 0, angle: 0, fire: false }));
  await new Promise((r) => setTimeout(r, 300));
  const x2 = me().x;
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(me().x, x2, 'input de parar acima do limite nao pode ser perdido');
  ws.close();
});

test('e2e: limite de jogadores novos por IP e esquema MCP estrito', async () => {
  const PORT2 = PORT + 1;
  const srv2 = startServer({ port: PORT2, dataFile: path.join(tmp, 'world2.json'), maxPlayersPerIp: 2, newPlayersPerMinute: 10 });
  await new Promise((r) => (srv2.server.listening ? r() : srv2.server.once('listening', r)));
  try {
    const a = await openJoin(PORT2, 'A');
    const wa = await a.box.waitFor((m) => m.t === 'welcome');
    const b = await openJoin(PORT2, 'B');
    await b.box.waitFor((m) => m.t === 'welcome');
    const c = await openJoin(PORT2, 'C');
    await c.box.waitFor((m) => m.t === 'error');
    assert.equal(await c.closed, 1008);
    a.ws.close();
    await a.closed;
    // quem ja tem token volta normalmente
    const a2 = await openJoin(PORT2, 'A', wa.you.token);
    const back = await a2.box.waitFor((m) => m.t === 'welcome');
    assert.equal(back.you.id, wa.you.id);
    a2.ws.close(); b.ws.close();
    const health = await (await fetch(`http://localhost:${PORT2}/api/health`)).json();
    assert.equal(health.plotsFree, 23);
  } finally {
    await srv2.close();
  }
});

test('e2e: MCP rejeita campo desconhecido e limita taxa por token', async () => {
  const { ws, box } = await openJoin(PORT, 'Taxa');
  const { you } = await box.waitFor((m) => m.t === 'welcome');
  const bad = await mcp(you.token, 'tools/call', { name: 'create_trigger', arguments: { x: 1.5, z: 1, effects: [{ type: 'heal', amount: 5 }] } });
  assert.equal(bad.body.result.isError, true);
  const extra = await mcp(you.token, 'tools/call', { name: 'spawn_npc', arguments: { plotId: 0 } });
  assert.equal(extra.body.result.isError, true);
  const ok = await mcp(you.token, 'tools/call', { name: 'spawn_npc', arguments: {} });
  assert.notEqual(ok.body.result.isError, true, JSON.stringify(ok.body));
  const codes = await Promise.all(Array.from({ length: 40 }, (_, i) => mcp(you.token, 'tools/list', {}, i).then((r) => r.status)));
  assert.ok(codes.includes(429), `esperava 429, veio ${[...new Set(codes)]}`);
  ws.close();
});

// servidor proprio, com limite por IP folgado: estes testes criam varios jogadores
const PORT3 = PORT + 2;
let srv3;
async function server3() {
  if (!srv3) {
    srv3 = startServer({ port: PORT3, dataFile: path.join(tmp, 'world3.json'), maxPlayersPerIp: 50, newPlayersPerMinute: 50 });
    await new Promise((r) => (srv3.server.listening ? r() : srv3.server.once('listening', r)));
  }
  return srv3;
}

test('e2e: inundacao de mensagens nao trava o tick e derruba o socket', async () => {
  await server3();
  const { ws, box } = await openJoin(PORT3, 'Vitima');
  await box.waitFor((m) => m.t === 'welcome');
  await box.waitFor((m) => m.t === 'state');
  // socket que nunca manda join e envia 50k quadros de uma vez
  const bad = new WebSocket(`ws://localhost:${PORT3}/ws`);
  const badClosed = new Promise((r) => bad.once('close', (code) => r(code)));
  await new Promise((r, j) => { bad.once('open', r); bad.once('error', j); });
  const frame = JSON.stringify({ t: 'chat', text: 'x' });
  for (let i = 0; i < 50000; i++) bad.send(frame);
  const t0 = Date.now();
  let lastState = t0, maxGap = 0;
  const onMsg = (raw) => {
    if (JSON.parse(raw.toString()).t !== 'state') return;
    const now = Date.now();
    maxGap = Math.max(maxGap, now - lastState);
    lastState = now;
  };
  ws.on('message', onMsg);
  await new Promise((r) => setTimeout(r, 1500));
  ws.off('message', onMsg);
  maxGap = Math.max(maxGap, Date.now() - lastState);
  assert.ok(maxGap < 500, `tick parou por ${maxGap} ms durante a inundacao`);
  const t1 = Date.now();
  const health = await fetch(`http://localhost:${PORT3}/api/health`);
  assert.equal(health.status, 200);
  assert.ok(Date.now() - t1 < 500, 'health demorou demais');
  assert.equal(await badClosed, 1008);
  ws.close();
});

test('e2e: join com nome que nao e texto vira nome padrao', async () => {
  await server3();
  const ws = new WebSocket(`ws://localhost:${PORT3}/ws`);
  const box = wsMessages(ws);
  await new Promise((r, j) => { ws.once('open', r); ws.once('error', j); });
  ws.send(JSON.stringify({ t: 'join', name: { toString: 1 } }));
  const m = await box.waitFor((x) => x.t === 'welcome' || x.t === 'error');
  assert.equal(m.t, 'welcome', JSON.stringify(m));
  ws.close();
});

test('e2e: lote JSON-RPC conta uma ficha por mensagem', async () => {
  await server3();
  const { ws, box } = await openJoin(PORT3, 'Lote');
  const { you } = await box.waitFor((m) => m.t === 'welcome');
  const post = (body) => fetch(`http://localhost:${PORT3}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${you.token}` },
    body: JSON.stringify(body),
  });
  const call = (i) => ({ jsonrpc: '2.0', id: i, method: 'tools/call', params: { name: 'fill_box', arguments: { x1: 0, y1: 5, z1: 0, x2: 3, y2: 5, z2: 3, kind: 'stone' } } });
  // lote enorme: recusado inteiro
  const big = await post(Array.from({ length: 100 }, (_, i) => call(i)));
  assert.equal(big.status, 400);
  // lotes de 15: o segundo estoura o balde (20 fichas)
  const a = await post(Array.from({ length: 15 }, (_, i) => call(i)));
  assert.notEqual(a.status, 429);
  await a.text();
  const b = await post(Array.from({ length: 15 }, (_, i) => call(100 + i)));
  assert.equal(b.status, 429);
  ws.close();
});

after(async () => {
  if (srv) await srv.close();
  if (srv3) await srv3.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});
