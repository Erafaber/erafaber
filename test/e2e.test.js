import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { startServer } from '../server/index.js';
import { RULES, START } from '../server/rules.js';
import { plotOrigin } from '../server/config.js';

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

  // ---- WebSocket join ----
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const box = wsMessages(ws);
  await new Promise((r, j) => { ws.once('open', r); ws.once('error', j); });
  ws.send(JSON.stringify({ t: 'join', name: 'Tester' }));
  const welcome = await box.waitFor((m) => m.t === 'welcome');
  assert.ok(welcome.you.token);
  assert.equal(typeof welcome.you.plotId, 'number');
  assert.deepEqual(welcome.rules.START, RULES.START);
  assert.deepEqual(Object.keys(welcome.rules.RECIPES), Object.keys(RULES.RECIPES));
  assert.equal(welcome.world.plots.length, 25);
  assert.ok(welcome.world.worldSize > 0);
  assert.ok(welcome.world.nodes.length > 0);
  assert.deepEqual(welcome.land.stock, START.STOCK);
  assert.ok(Array.isArray(welcome.offers));
  const { token, plotId, id: playerId } = welcome.you;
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

  ws.close();
});

after(async () => {
  if (srv) await srv.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});
