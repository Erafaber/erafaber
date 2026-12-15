import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { startServer } from '../server/index.js';
import { RULES, START } from '../sim/rules.js';
import { plotOrigin } from '../sim/config.js';
import { toHex, joinText } from '../sim/auth.js';
import { World } from '../sim/world.js';

const PORT = 3221;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-e2e-'));
const dataFile = path.join(tmp, 'world.json');
let srv;

function wsMessages(ws) {
  const msgs = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    msgs.push(m);
    for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); clearTimeout(w.timer); w.resolve(m); }
  });
  return {
    msgs,
    /** Resolves with the first message (already received or future) matching `pred`. */
    waitFor(pred, ms = 5000) {
      const found = msgs.find(pred);
      if (found) return Promise.resolve(found);
      return new Promise((resolve, reject) => {
        const w = { pred, resolve };
        w.timer = setTimeout(() => { waiters.splice(waiters.indexOf(w), 1); reject(new Error('timeout waiting for a WebSocket message')); }, ms);
        waiters.push(w);
      });
    },
    /** Resolves with the first message received from now on that matches `pred`. */
    next(pred, ms = 5000) {
      const start = msgs.length;
      const found = () => msgs.slice(start).find(pred);
      return new Promise((resolve, reject) => {
        const w = { pred: (m) => pred(m), resolve };
        const hit = found();
        if (hit) return resolve(hit);
        w.timer = setTimeout(() => { waiters.splice(waiters.indexOf(w), 1); reject(new Error('timeout waiting for a new WebSocket message')); }, ms);
        waiters.push(w);
      });
    },
  };
}

/** An Ed25519 identity like client/identity.js makes. */
async function newIdentity() {
  const subtle = globalThis.crypto.subtle;
  const pair = await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const pub = toHex(new Uint8Array(await subtle.exportKey('raw', pair.publicKey)));
  return { pub, sign: async (text) => toHex(new Uint8Array(await subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(text)))) };
}

/** Opens a socket, waits for {t:'hello'} and answers with a join signed by `id`. */
async function joinAs(name, id, { badSig = false, host = `localhost:${PORT}` } = {}) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const box = wsMessages(ws);
  await new Promise((r, j) => { ws.once('open', r); ws.once('error', j); });
  const hello = await box.waitFor((m) => m.t === 'hello');
  assert.match(hello.nonce, /^[0-9a-f]{32}$/);
  const sig = await id.sign(joinText(host, badSig ? 'f'.repeat(32) : hello.nonce));
  ws.send(JSON.stringify({ t: 'join', name, pub: id.pub, sig, host }));
  return { ws, box };
}
const closedWith = (ws) => new Promise((r) => ws.once('close', (code) => r(code)));

let nextRpc = 1;
async function mcp(token, method, params) {
  const res = await fetch(`http://localhost:${PORT}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: nextRpc++, method, params }),
  });
  const text = await res.text();
  let body;
  const line = text.split('\n').find((l) => l.startsWith('data:'));
  try { body = JSON.parse(line ? line.slice(5) : text); } catch { body = text; }
  return { status: res.status, body };
}
async function tool(token, name, args = {}) {
  const r = await mcp(token, 'tools/call', { name, arguments: args });
  assert.equal(r.status, 200, `${name}: HTTP ${r.status}`);
  const res = r.body.result;
  const text = res.content[0].text;
  let data = text;
  try { data = JSON.parse(text); } catch { /* error text */ }
  return { isError: !!res.isError, data, text };
}

const SPEC_TOOLS = ['get_land', 'get_rules', 'get_world', 'place_parts', 'remove_parts', 'build_station', 'remove_station', 'craft',
  'recruit', 'dismiss_unit', 'equip_unit', 'order_units', 'plant_tree', 'plant_bush', 'remove_node', 'set_land_info', 'save_blueprint',
  'list_blueprints', 'place_blueprint', 'market_list', 'market_offer', 'market_accept', 'market_cancel'];

test('e2e: WebSocket join, order, MCP calls and live updates', async () => {
  srv = startServer({ port: PORT, dataFile });
  await new Promise((r) => (srv.server.listening ? r() : srv.server.once('listening', r)));

  const health = await (await fetch(`http://localhost:${PORT}/api/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.players, 0);
  assert.equal(health.landsFree, 24);

  // ---- WebSocket join (signed) ----
  const me = await newIdentity();
  // a signature over another nonce is refused and closes the socket (1008)
  const forged = await joinAs('Tester', me, { badSig: true });
  const forgedClose = closedWith(forged.ws);
  assert.match((await forged.box.waitFor((m) => m.t === 'error')).message, /identity/);
  assert.equal(await forgedClose, 1008);
  assert.ok(!forged.box.msgs.some((m) => m.t === 'welcome'));
  // an old-style join (token, no signature) is refused too
  const legacy = new WebSocket(`ws://localhost:${PORT}/ws`);
  const legacyBox = wsMessages(legacy);
  await new Promise((r, j) => { legacy.once('open', r); legacy.once('error', j); });
  const legacyClose = closedWith(legacy);
  legacy.send(JSON.stringify({ t: 'join', name: 'Tester', token: 'whatever' }));
  assert.equal(await legacyClose, 1008);
  assert.ok(!legacyBox.msgs.some((m) => m.t === 'welcome'));
  assert.equal((await (await fetch(`http://localhost:${PORT}/api/health`)).json()).players, 0, 'refused joins create nobody');

  const { ws, box } = await joinAs('Tester', me);
  const welcome = await box.waitFor((m) => m.t === 'welcome');
  assert.ok(welcome.you.aiSecret);
  assert.equal(welcome.you.token, undefined, 'there is no token any more');
  assert.equal(typeof welcome.you.plotId, 'number');
  assert.deepEqual(welcome.rules.START, RULES.START);
  assert.deepEqual(Object.keys(welcome.rules.RECIPES), Object.keys(RULES.RECIPES));
  assert.equal(welcome.world.plots.length, 25);
  assert.ok(welcome.world.worldSize > 0);
  assert.ok(welcome.world.nodes.length > 0);
  assert.deepEqual(welcome.land.stock, START.STOCK);
  assert.ok(Array.isArray(welcome.offers));
  const { aiSecret: token, plotId, id: playerId } = welcome.you;
  assert.equal(srv.world.players.get(playerId).pub, me.pub, 'the world stores the public key');
  assert.equal(welcome.world.plots[plotId].ownerId, playerId);
  assert.equal((await (await fetch(`http://localhost:${PORT}/api/health`)).json()).players, 1);

  // ---- an order command moves a unit ----
  const st = await box.waitFor((m) => m.t === 'state' && m.units.some((u) => u.ownerId === playerId));
  const mine = st.units.filter((u) => u.ownerId === playerId);
  assert.equal(mine.length, START.SETTLERS);
  const o = plotOrigin(plotId);
  const unit = mine[0];
  const target = { x: o.x + 2, z: o.z + 2 };
  ws.send(JSON.stringify({ t: 'order', unitIds: [unit.id], order: { type: 'move', ...target } }));
  const moving = await box.waitFor((m) => m.t === 'state' && m.units.some((u) => u.id === unit.id && u.order.type === 'move'));
  assert.equal(moving.units.find((u) => u.id === unit.id).order.x, target.x);
  // state messages are deltas: a unit that only moved comes as a [id, x, z, angle, hp, state] tuple
  const posOf = (m, id) => {
    const u = m.units.find((v) => v.id === id);
    if (u) return u;
    const t = (m.moves || []).find((v) => v[0] === id);
    return t ? { x: t[1], z: t[2] } : null;
  };
  const moved = await box.waitFor((m) => {
    if (m.t !== 'state') return false;
    const p = posOf(m, unit.id);
    return !!p && Math.hypot(p.x - unit.x, p.z - unit.z) > 0.5;
  });
  assert.ok(moved);
  // a bad command answers with an error and keeps the socket open
  ws.send(JSON.stringify({ t: 'order', unitIds: ['nope'], order: { type: 'idle' } }));
  const err = await box.waitFor((m) => m.t === 'error');
  assert.match(err.message, /not one of your units/, 'browser errors are shown as the world wrote them');
  // inherited Object names are not commands: ignored silently, no error, socket still works
  const errorsBefore = box.msgs.filter((m) => m.t === 'error').length;
  for (const t of ['constructor', 'toString', 'hasOwnProperty', '__proto__', '__defineGetter__', 'valueOf']) ws.send(JSON.stringify({ t }));
  ws.send(JSON.stringify({ t: 'chat', text: 'still here' }));
  await box.waitFor((m) => m.t === 'event' && m.kind === 'chat' && m.text === 'still here');
  assert.equal(box.msgs.filter((m) => m.t === 'error').length, errorsBefore, 'inherited names answer nothing');

  // ---- MCP over HTTP ----
  assert.equal((await mcp(null, 'tools/list', {})).status, 401);
  assert.equal((await mcp('bogus', 'tools/list', {})).status, 401);
  const init = await mcp(token, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  assert.equal(init.status, 200);
  assert.ok(init.body.result.serverInfo);
  assert.ok(init.body.result.instructions.length > 500);
  // the warning about other players' text comes first in the Node host's instructions too (one shared text)
  assert.ok(init.body.result.instructions.startsWith('UNTRUSTED TEXT:'), init.body.result.instructions.slice(0, 80));
  const list = await mcp(token, 'tools/list', {});
  const names = list.body.result.tools.map((t) => t.name).sort();
  assert.equal(names.length, 23);   // the SPEC tools plus plant_bush (needs)
  assert.deepEqual(names, [...SPEC_TOOLS].sort());

  const land = await tool(token, 'get_land');
  assert.equal(land.isError, false);
  assert.equal(land.data.stock.wood, START.STOCK.wood);
  assert.ok(land.data.units.length >= START.SETTLERS);
  // needs: every settler shows hunger/thirst/energy; the land's pond is listed as water
  for (const u of land.data.units) assert.deepEqual(Object.keys(u.needs).sort(), ['energy', 'hunger', 'thirst']);
  assert.equal(land.data.needs.water_sources.length, 1);
  assert.equal(land.data.needs.water_sources[0].kind, 'pond');
  assert.equal(land.data.needs.food_in_stock, START.STOCK.food);
  assert.ok(Array.isArray(land.data.problems));
  assert.match(init.body.result.instructions, /plant_bush/);
  const rules = await tool(token, 'get_rules');
  assert.match(rules.data.notes.needs, /hunger/);
  assert.ok(rules.data.rules.NEEDS.hunger.decayPerS > 0);
  const pond = land.data.nodes.find((n) => n.type === 'pond');
  const gatherPond = await tool(token, 'order_units', { unit_ids: [land.data.units[0].id], order: { type: 'gather', node_id: pond.id } });
  assert.equal(gatherPond.isError, true);
  assert.match(gatherPond.text, /cannot be gathered/);
  const removePond = await tool(token, 'remove_node', { node_id: pond.id });
  assert.equal(removePond.isError, true);
  assert.match(removePond.text, /well/);

  // dry run prices the design and changes nothing
  const part = { shape: 'box', material: 'wood', x: 0.5, y: 0, z: 0.5, sx: 0.8, sy: 1, sz: 0.8 };
  const dry = await tool(token, 'place_parts', { parts: [part], dry_run: true });
  assert.equal(dry.isError, false, dry.text);
  assert.equal(dry.data.placed, 0);
  assert.ok(dry.data.cost.wood >= 1);
  assert.equal((await tool(token, 'get_land')).data.stock.wood, START.STOCK.wood);

  // the real call updates the plot (broadcast) and the land (owner only)
  const plotMsg = box.next((m) => m.t === 'plot' && m.plot.id === plotId && m.plot.parts.length === 1);
  const landMsg = box.next((m) => m.t === 'land' && m.land.stock.wood < START.STOCK.wood);
  const real = await tool(token, 'place_parts', { parts: [part] });
  assert.equal(real.isError, false, real.text);
  assert.equal(real.data.placed, 1);
  assert.equal(real.data.ids.length, 1);
  const pm = await plotMsg;
  assert.equal(pm.plot.parts[0].id, real.data.ids[0]);
  assert.equal((await landMsg).land.stock.wood, START.STOCK.wood - real.data.cost.wood);

  // errors are tool errors, not HTTP failures
  const bad = await tool(token, 'craft', { recipe: 'plank' });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /workbench/);

  const crafted = await tool(token, 'craft', { recipe: 'stone_tools' });
  assert.equal(crafted.isError, false, crafted.text);
  assert.equal(crafted.data.made.stone_tools, 1);

  // a market offer reaches the socket
  const marketMsg = box.next((m) => m.t === 'market' && m.offers.length === 1);
  const offer = await tool(token, 'market_offer', { give: { items: { food: 5 } }, want: { items: { iron: 1 } } });
  assert.equal(offer.isError, false, offer.text);
  const mm = await marketMsg;
  assert.equal(mm.offers[0].give.items.food, 5);
  assert.equal(mm.offers[0].sellerName, 'Tester');
  // a pure request needs no `give`
  const request = await tool(token, 'market_offer', { want: { items: { iron: 2 } } });
  assert.equal(request.isError, false, request.text);
  assert.deepEqual(request.data.give.items, {});
  // get_world lists war targets for other lands and the units near yours
  const gw = await tool(token, 'get_world');
  assert.equal(gw.isError, false, gw.text);
  assert.ok(Array.isArray(gw.data.foreign_units_near_you));
  const listed = await tool(token, 'market_list');
  assert.equal(listed.isError, false);
  assert.equal(JSON.stringify(listed.data).includes('Tester'), true);

  // ---- a tool call through the socket (how a helper-linked AI acts through a tab) ----
  ws.send(JSON.stringify({ t: 'tool', id: 't1', name: 'get_land', args: {} }));
  const tr = await box.waitFor((m) => m.t === 'toolResult' && m.id === 't1');
  assert.equal(tr.ok, true);
  assert.equal(tr.result.land.id, plotId);
  ws.send(JSON.stringify({ t: 'tool', id: 't2', name: 'craft', args: { recipe: 'plank' } }));
  const tr2 = await box.waitFor((m) => m.t === 'toolResult' && m.id === 't2');
  assert.equal(tr2.ok, false);
  assert.match(tr2.error, /workbench/);

  // ---- the same key from another tab: same player, the old connection is closed (4000) ----
  const oldClose = closedWith(ws);
  const again = await joinAs('Tester', me);
  const welcome2 = await again.box.waitFor((m) => m.t === 'welcome');
  assert.equal(welcome2.you.id, playerId);
  assert.equal(welcome2.you.aiSecret, token);
  assert.equal(await oldClose, 4000);
  assert.match(box.msgs.filter((m) => m.t === 'error').at(-1).message, /another tab/);
  assert.equal(srv.world.players.get(playerId).online, true, 'still online through the new connection');
  // a different key is a different player
  const other = await joinAs('Tester', await newIdentity());
  const welcome3 = await other.box.waitFor((m) => m.t === 'welcome');
  assert.notEqual(welcome3.you.id, playerId);
  assert.notEqual(welcome3.you.aiSecret, token);

  other.ws.close();
  const gone = closedWith(again.ws);
  again.ws.close();
  await gone;
  for (let i = 0; i < 50 && srv.world.players.get(playerId).online; i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(srv.world.players.get(playerId).online, false, 'closing the socket takes the player offline');
});

test('e2e: joins sign the host name; an old save\'s land is claimed with its token, not its name', async () => {
  // a save from before public keys, with one player and its token
  const file = path.join(tmp, 'legacy.json');
  const w0 = new World({ seed: 5 });
  const ana = w0.join('Ana');
  const snap = JSON.parse(JSON.stringify(w0.snapshot()));
  for (const p of snap.players) { delete p.pub; delete p.legacyToken; p.token = 'legacy-token-of-ana-42'; }
  fs.writeFileSync(file, JSON.stringify(snap));
  const s2 = startServer({ port: 0, dataFile: file, publicHosts: 'Game.Example' });
  try {
    await new Promise((r) => (s2.server.listening ? r() : s2.server.once('listening', r)));
    const port = s2.server.address().port;
    const tryJoin = async (url, signFor, extra = {}) => {
      const id = await newIdentity();
      const ws = new WebSocket(url);
      const box = wsMessages(ws);
      await new Promise((r, j) => { ws.once('open', r); ws.once('error', j); });
      const hello = await box.waitFor((m) => m.t === 'hello');
      const closed = closedWith(ws);
      ws.send(JSON.stringify({ t: 'join', name: 'Ana', pub: id.pub, sig: await id.sign(joinText(signFor, hello.nonce)), host: signFor, ...extra }));
      const first = await box.waitFor((m) => m.t === 'welcome' || m.t === 'error');
      if (first.t === 'error') return { error: first.message, code: await closed };
      ws.close();
      await closed;
      return { welcome: first };
    };
    const local = `ws://127.0.0.1:${port}/ws`;
    // signed for another host: refused, also when the message claims one of our names
    assert.equal((await tryJoin(local, 'evil.example')).code, 1008);
    const relayed = await (async () => {
      const id = await newIdentity();
      const ws = new WebSocket(local);
      const box = wsMessages(ws);
      await new Promise((r, j) => { ws.once('open', r); ws.once('error', j); });
      const hello = await box.waitFor((m) => m.t === 'hello');
      const closed = closedWith(ws);
      ws.send(JSON.stringify({ t: 'join', name: 'Eve', pub: id.pub, sig: await id.sign(joinText('evil.example', hello.nonce)), host: `127.0.0.1:${port}` }));
      return closed;
    })();
    assert.equal(await relayed, 1008);
    assert.equal(s2.world.players.size, 1, 'refused joins create nobody');
    // the old owner's name alone: a new player, Ana's land stays hers
    const byName = await tryJoin(local, `127.0.0.1:${port}`);
    assert.ok(byName.welcome);
    assert.notEqual(byName.welcome.you.id, ana.id);
    assert.equal(s2.world.players.get(ana.id).pub, null);
    // through a configured public name (a reverse proxy), with the old token: Ana's land
    const owner = await tryJoin(local, 'game.example', { legacyToken: 'legacy-token-of-ana-42' });
    assert.ok(owner.welcome, owner.error);
    assert.equal(owner.welcome.you.id, ana.id);
    assert.equal(s2.world.players.get(ana.id).legacyToken, null);
  } finally {
    await s2.close();
  }
});

after(async () => {
  if (srv) await srv.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});
