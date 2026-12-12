// (6) The real server over the network on a free port: WebSocket join and welcome, an order
// moves a unit, MCP initialize / tools/list / get_land / place_parts / craft with the player's AI
// secret as bearer token, 401 without one, and no land can edit another.
import { Report, sleep } from '../lib/check.mjs';
import { liveServer, wsClient, mcpCall, mcpTool } from '../lib/live.mjs';
import { START } from '../../../sim/rules.js';
import { plotOrigin } from '../../../sim/config.js';

export const name = 'live';
export const description = 'server on a free port: WebSocket join/order, MCP with token, 401 without, no cross-land edits';

const CORE_TOOLS = ['get_land', 'get_rules', 'get_world', 'place_parts', 'remove_parts', 'build_station', 'remove_station', 'craft',
  'recruit', 'dismiss_unit', 'equip_unit', 'order_units', 'plant_tree', 'remove_node', 'set_land_info', 'save_blueprint',
  'list_blueprints', 'place_blueprint', 'market_list', 'market_offer', 'market_accept', 'market_cancel'];

/** A local point of a land at least 2.5 from every node, station, part and the stockpile. */
function freeSpot(world, plotId, avoid = []) {
  const o = plotOrigin(plotId), plot = world.getPlot(plotId);
  const things = [...world.nodes.values()].filter((n) => n.plotId === plotId).map((n) => ({ x: n.x - o.x, z: n.z - o.z }))
    .concat(plot.stations, plot.parts, [plot.stockpile], avoid);
  for (let x = 2; x <= 22; x += 0.5) for (let z = 2; z <= 22; z += 0.5) {
    if (things.every((t) => Math.hypot(t.x - x, t.z - z) > 2.5)) return { x, z };
  }
  throw new Error(`no free spot on land ${plotId}`);
}

export async function run() {
  const r = new Report();
  const srv = await liveServer();
  const { base, world } = srv;
  r.metric('base', base);
  const health = await (await fetch(`${base}/api/health`)).json().catch(() => null);
  r.equal('health ok', health?.ok, true);

  // ---- WebSocket ----
  const A = wsClient(base, `VerifyA${Date.now() % 10000}`);
  const B = wsClient(base, `VerifyB${Date.now() % 10000}`);
  try {
    const wa = await A.join();
    const wb = await B.join();
    r.ok('welcome carries AI secret, plot, rules, world and land', !!(wa.you?.aiSecret && Number.isInteger(wa.you?.plotId) && wa.rules && wa.world?.plots?.length && wa.land));
    r.equal('fresh land starts with START.STOCK', wa.land?.stock, START.STOCK);
    r.ok('the two players got different lands', wa.you.plotId !== wb.you.plotId);
    const TA = wa.you.aiSecret, TB = wb.you.aiSecret;
    const oa = plotOrigin(wa.you.plotId);

    // an order moves a unit
    await A.next((m) => m.t === 'state' && (m.units || []).some((u) => u.ownerId === wa.you.id)).catch(() => null);
    await sleep(200);
    const mine = [...A.units.values()].filter((u) => u.ownerId === wa.you.id);
    r.equal('own settlers in the state stream', mine.length, START.SETTLERS);
    const unit = mine[0];
    const start = { x: unit.x, z: unit.z };
    const target = { x: oa.x + 3, z: oa.z + 3 };
    A.send({ t: 'order', unitIds: [unit.id], order: { type: 'move', ...target } });
    const t0 = Date.now();
    while (Date.now() - t0 < 6000 && Math.hypot(A.units.get(unit.id).x - start.x, A.units.get(unit.id).z - start.z) < 1) await sleep(100);
    const moved = Math.hypot(A.units.get(unit.id).x - start.x, A.units.get(unit.id).z - start.z);
    r.atLeast('unit moved after a WebSocket order (units)', +moved.toFixed(2), 1);
    r.equal('server-side order', world.units.get(unit.id)?.order?.type, 'move');

    // a WebSocket order on another land's unit is refused
    const bUnit = [...world.units.values()].find((u) => u.plotId === wb.you.plotId && u.kind === 'settler');
    const errP = A.next((m) => m.t === 'error', 4000).catch(() => null);
    A.send({ t: 'order', unitIds: [bUnit.id], order: { type: 'move', x: oa.x + 5, z: oa.z + 5 } });
    r.ok('WebSocket order on a foreign unit answers an error', !!(await errP));
    r.ok('the foreign unit did not take the order', world.units.get(bUnit.id)?.order?.type !== 'move' || world.units.get(bUnit.id)?.order?.x !== oa.x + 5);

    // ---- MCP ----
    r.equal('MCP without a token: HTTP', (await mcpCall(base, null, 'tools/list')).status, 401);
    r.equal('MCP with a wrong token: HTTP', (await mcpCall(base, 'not-a-token', 'tools/list')).status, 401);
    const init = await mcpCall(base, TA, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'erafaber-verify', version: '1' } });
    r.equal('initialize: HTTP', init.status, 200);
    r.equal('server name', init.body?.result?.serverInfo?.name, 'erafaber');
    r.atLeast('instructions length', init.body?.result?.instructions?.length ?? 0, 500);
    const list = await mcpCall(base, TA, 'tools/list');
    const names = (list.body?.result?.tools || []).map((t) => t.name);
    const missing = CORE_TOOLS.filter((n) => !names.includes(n));
    r.ok('tools/list has every SPEC tool', missing.length === 0, `missing ${missing.join(', ')}`);
    r.metric('tools', names.length);

    const land = await mcpTool(base, TA, 'get_land');
    r.equal('get_land ok', land.isError, false);
    r.equal('get_land is my land', land.data?.land?.id, wa.you.plotId);
    r.equal('get_land stock', land.data?.stock?.wood, START.STOCK.wood);

    const part = { shape: 'box', material: 'wood', ...freeSpot(world, wa.you.plotId, [{ x: 3, z: 3 }]), y: 0, sx: 0.8, sy: 1, sz: 0.8 };
    const dry = await mcpTool(base, TA, 'place_parts', { parts: [part], dry_run: true });
    r.ok('place_parts dry run prices the part', !dry.isError && dry.data?.placed === 0 && dry.data?.cost?.wood >= 1, dry.text.slice(0, 200));
    r.equal('dry run kept the stock', world.landState(wa.you.id).stock.wood, START.STOCK.wood);
    const real = await mcpTool(base, TA, 'place_parts', { parts: [part] });
    r.ok('place_parts real call placed it', !real.isError && real.data?.placed === 1, real.text.slice(0, 200));
    r.equal('the part is on the server plot', world.getPlot(wa.you.plotId).parts.length, 1);
    r.equal('stock charged', world.landState(wa.you.id).stock.wood, START.STOCK.wood - (dry.data?.cost?.wood || 0));
    const bad = await mcpTool(base, TA, 'craft', { recipe: 'plank' });
    r.equal('craft without a workbench is a tool error', bad.isError, true);
    const crafted = await mcpTool(base, TA, 'craft', { recipe: 'stone_tools' });
    r.ok('craft stone_tools', !crafted.isError && crafted.data?.made?.stone_tools === 1, crafted.text.slice(0, 200));

    // ---- no cross-land edits ----
    const bPart = await mcpTool(base, TB, 'place_parts', { parts: [{ ...part, ...freeSpot(world, wb.you.plotId) }] });
    r.ok('B places a part on its own land', !bPart.isError, bPart.text.slice(0, 200));
    const bId = bPart.data?.ids?.[0];
    const rm = await mcpTool(base, TA, 'remove_parts', { ids: [bId] });
    r.equal("A cannot remove B's part", rm.isError, true);
    r.ok("B's part is still there", world.getPlot(wb.you.plotId).parts.some((p) => p.id === bId));
    const ord = await mcpTool(base, TA, 'order_units', { unit_ids: [bUnit.id], order: { type: 'idle' } });
    r.equal("A cannot order B's unit", ord.isError, true);
    const dis = await mcpTool(base, TA, 'dismiss_unit', { unit_id: bUnit.id });
    r.equal("A cannot dismiss B's unit", dis.isError, true);
    r.ok("B's unit still exists", world.units.has(bUnit.id));
    const bNode = [...world.nodes.values()].find((n) => n.plotId === wb.you.plotId && n.type === 'tree');
    const rn = await mcpTool(base, TA, 'remove_node', { node_id: bNode.id });
    r.equal("A cannot remove B's node", rn.isError, true);
    const sneaky = await mcpTool(base, TA, 'place_parts', { parts: [part], plot_id: wb.you.plotId });
    r.equal('an extra plot_id argument is rejected', sneaky.isError, true);
    r.equal("B's plot still has one part", world.getPlot(wb.you.plotId).parts.length, 1);
  } finally {
    A.close();
    B.close();
  }
  return r.result();
}
