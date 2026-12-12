// The portable game tools (sim/tools.js) through callTool, and their zod schemas (server/tool-schemas.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../sim/world.js';
import { TOOLS, INSTRUCTIONS, callTool } from '../sim/tools.js';
import { TOOL_SCHEMAS, inputSchema } from '../server/tool-schemas.js';
import { plotOrigin } from '../sim/config.js';
import { START, PART } from '../sim/rules.js';

const SPEC_TOOLS = ['get_land', 'get_rules', 'get_world', 'place_parts', 'remove_parts', 'build_station', 'remove_station', 'craft',
  'recruit', 'dismiss_unit', 'equip_unit', 'order_units', 'plant_tree', 'plant_bush', 'remove_node', 'set_land_info', 'save_blueprint',
  'list_blueprints', 'place_blueprint', 'market_list', 'market_offer', 'market_accept', 'market_cancel'];

function setup() {
  const w = new World({ seed: 5 });
  const a = w.join('Ana');
  const b = w.join('Beto');
  return { w, a, b };
}

test('every SPEC tool exists once, with a description, a handler and a zod schema', () => {
  assert.deepEqual(TOOLS.map((t) => t.name).sort(), [...SPEC_TOOLS].sort());
  for (const t of TOOLS) {
    assert.equal(typeof t.handler, 'function');
    assert.ok(t.description.length > 10, t.name);
  }
  assert.deepEqual(Object.keys(TOOL_SCHEMAS).sort(), [...SPEC_TOOLS].sort());
  assert.ok(INSTRUCTIONS.length > 500);
  assert.match(INSTRUCTIONS, /get_land/);
  // strict schemas: unknown fields are errors
  assert.equal(inputSchema('craft').safeParse({ recipe: 'stone_tools' }).success, true);
  assert.equal(inputSchema('craft').safeParse({ recipe: 'stone_tools', plotId: 3 }).success, false);
  assert.equal(inputSchema('order_units').safeParse({ unit_ids: ['u1'], order: { type: 'gather', node_id: 'n1' } }).success, true);
  assert.equal(inputSchema('order_units').safeParse({ unit_ids: ['u1'], order: { type: 'fly' } }).success, false);
  assert.throws(() => inputSchema('nope'));
});

test('callTool: reads, presence, and errors written for the AI', () => {
  const { w, a } = setup();
  w.tick(5);
  const land = callTool(w, a.id, 'get_land', {});
  assert.equal(land.land.id, a.plotId);
  assert.deepEqual(land.stock, START.STOCK);
  assert.equal(land.units.length, START.SETTLERS);
  assert.ok(Array.isArray(land.can_craft_now) && Array.isArray(land.problems));
  assert.equal(land.parts, undefined);
  assert.deepEqual(callTool(w, a.id, 'get_land', { include_parts: true }).parts, []);
  assert.equal(w.players.get(a.id).lastTouch, w.time, 'a call marks the player present');
  assert.ok(callTool(w, a.id, 'get_rules').rules.NEEDS);
  assert.equal(callTool(w, a.id, 'get_world').you.plotId, a.plotId);
  assert.throws(() => callTool(w, a.id, 'nope', {}), /Unknown tool "nope"/);
  assert.throws(() => callTool(w, a.id, 'constructor', {}), /Unknown tool/);
  assert.throws(() => callTool(w, a.id, 'get_land', [1]), /must be an object/);
  assert.throws(() => callTool(w, 'p999', 'get_land', {}), /Unknown player/);
  assert.throws(() => callTool(w, a.id, 'craft', { recipe: 'plank' }), /workbench/);
});

test('callTool: edits with snake_case arguments map onto the world', () => {
  const { w, a, b } = setup();
  const part = { shape: 'box', material: 'wood', x: 0.5, y: 0, z: 0.5, sx: 0.8, sy: 1, sz: 0.8 };
  const dry = callTool(w, a.id, 'place_parts', { parts: [part], dry_run: true });
  assert.equal(dry.placed, 0);
  assert.equal(w.getPlot(a.plotId).parts.length, 0);
  const real = callTool(w, a.id, 'place_parts', { parts: [part] });
  assert.equal(real.placed, 1);
  const placed = w.getPlot(a.plotId).parts[0];
  assert.deepEqual([placed.rot, placed.gate, placed.color], [0, false, null]);
  assert.throws(() => callTool(w, a.id, 'place_parts', { parts: 'x' }), /non-empty array/);
  const removed = callTool(w, a.id, 'remove_parts', { box: { x1: 0, z1: 0, x2: 2, z2: 2, y1: undefined } });
  assert.equal(removed.removed, 1);
  assert.throws(() => callTool(w, a.id, 'remove_parts', {}), /ids and\/or box/);
  assert.equal(callTool(w, a.id, 'craft', { recipe: 'stone_tools' }).made.stone_tools, 1);
  // order_units: node_id -> nodeId, plot_id -> plotId, target.plot_id -> target.plotId
  const units = [...w.units.values()].filter((u) => u.ownerId === a.id);
  const o = plotOrigin(a.plotId);
  const tree = [...w.nodes.values()].find((n) => n.plotId === a.plotId && n.type === 'tree');
  callTool(w, a.id, 'order_units', { unit_ids: [units[0].id], order: { type: 'gather', node_id: tree.id } });
  assert.equal(w.units.get(units[0].id).order.nodeId, tree.id);
  callTool(w, a.id, 'order_units', { unit_ids: [units[1].id], order: { type: 'raid', plot_id: b.plotId } });
  assert.equal(w.units.get(units[1].id).order.plotId, b.plotId);
  callTool(w, a.id, 'order_units', { unit_ids: [units[1].id], order: { type: 'move', x: o.x + 4, z: o.z + 4 } });
  assert.equal(w.units.get(units[1].id).order.type, 'move');
  assert.throws(() => callTool(w, a.id, 'order_units', { unit_ids: [units[1].id], order: null }), /order must be an object/);
  // only your own land
  const bUnit = [...w.units.values()].find((u) => u.ownerId === b.id);
  assert.throws(() => callTool(w, a.id, 'order_units', { unit_ids: [bUnit.id], order: { type: 'idle' } }));
  // set_land_info returns the plot without its parts
  const info = callTool(w, a.id, 'set_land_info', { name: 'Ana Town' });
  assert.equal(info.name, 'Ana Town');
  assert.equal(info.parts, undefined);
  assert.equal(typeof info.partCount, 'number');
  // market: a pure request needs no give
  const req = callTool(w, a.id, 'market_offer', { want: { items: { iron: 2 } } });
  assert.deepEqual(req.give.items, {});
  assert.equal(callTool(w, b.id, 'market_list').offers.length, 1);
  callTool(w, a.id, 'market_cancel', { offer_id: req.id });
  assert.equal(callTool(w, b.id, 'market_list').offers.length, 0);
  // planting and stations take local coordinates
  assert.ok(PART.MAX_PER_CALL > 0);
  assert.throws(() => callTool(w, a.id, 'plant_tree', { x: -5, z: 3 }));
});
