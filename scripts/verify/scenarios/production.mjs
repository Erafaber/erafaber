// (2) Production chain by direct World calls: stone tools -> workbench -> planks -> kiln -> bricks
// -> furnace -> iron. Each step must need what the one before made, and the era must follow.
import { Report, stable } from '../lib/check.mjs';
import { newWorld, advance, unitsOf, stockOf, give, clearNodes, dist } from '../lib/sim.mjs';
import { RECIPES, STATIONS, eraOf } from '../../../server/rules.js';

export const name = 'production';
export const description = 'stone tools, workbench, planks, kiln, bricks, furnace, iron (direct World calls)';

export async function run() {
  const r = new Report();
  const { w, players: [a] } = newWorld(7);
  const stock = stockOf(w, a);
  const plot = () => w.getPlot(a.plotId);
  const eras = [plot().era];
  const snap = () => stable(stock);
  // the era is refreshed when the world flushes its changes (a microtask): let it run first
  const era = async () => { await new Promise((res) => setImmediate(res)); const e = plot().era; if (eras[eras.length - 1] !== e) eras.push(e); return e; };

  // Ore needs tools: a wild iron vein cannot be gathered with bare hands.
  const settler = unitsOf(w, a)[0];
  const sp = w._stockpileWorld(a.plotId);
  const vein = [...w.nodes.values()].filter((n) => n.type === 'iron_vein' && n.plotId === null).sort((p, q) => dist(p, sp) - dist(q, sp))[0];
  r.throws('iron vein refused without tools', () => w.orderUnits(a.id, [settler.id], { type: 'gather', nodeId: vein.id }));

  // Stations need a recipe's station; failures change nothing.
  clearNodes(w, a);
  let before = snap();
  r.throws('plank without a workbench is refused', () => w.craft(a.id, 'plank'));
  r.equal('stock unchanged after a refused craft', snap(), before);

  // 1. stone tools by hand
  const tools = r.succeeds('craft stone_tools by hand', () => w.craft(a.id, 'stone_tools'));
  r.equal('stone_tools made', tools?.made, RECIPES.stone_tools.out);
  r.equal('tool tier after stone tools', w.landState(a.id).toolTier, 1);
  r.equal('era after stone tools', await era(), eraOf({ tool: 1 }));

  // The tools make ore reachable: a settler really fetches iron ore from the wild.
  r.succeeds('iron vein accepted with stone tools', () => w.orderUnits(a.id, [settler.id], { type: 'gather', nodeId: vein.id }));
  const oreT = advance(w, 300, () => (stock.iron_ore || 0) >= 2);
  r.ok('settler delivered iron ore from the wild within 300 s', oreT, `iron_ore ${stock.iron_ore || 0}`);
  w.orderUnits(a.id, [settler.id], { type: 'idle' });

  // 2. workbench and planks
  give(w, a, STATIONS.workbench.cost);
  r.succeeds('build workbench', () => w.buildStation(a.id, { type: 'workbench', x: 4, z: 4 }));
  r.equal('era with a workbench', await era(), eraOf({ stations: [{ type: 'workbench' }], tool: 1 }));
  give(w, a, { wood: 2 * RECIPES.plank.in.wood });
  const planks0 = stock.plank || 0;
  r.succeeds('craft plank x2', () => w.craft(a.id, 'plank', 2));
  r.equal('planks made', (stock.plank || 0) - planks0, 2 * RECIPES.plank.out.plank);

  // 3. kiln and bricks
  r.throws('brick without a kiln is refused', () => w.craft(a.id, 'brick'));
  give(w, a, STATIONS.kiln.cost);
  r.succeeds('build kiln', () => w.buildStation(a.id, { type: 'kiln', x: 4, z: 9 }));
  r.equal('era with a kiln', await era(), eraOf({ stations: [{ type: 'kiln' }], tool: 1 }));
  const batches = Math.ceil(STATIONS.furnace.cost.brick / RECIPES.brick.out.brick);
  give(w, a, { clay: batches * RECIPES.brick.in.clay, wood: batches * RECIPES.brick.in.wood });
  r.succeeds(`craft brick x${batches}`, () => w.craft(a.id, 'brick', batches));
  r.atLeast('bricks in stock', stock.brick || 0, STATIONS.furnace.cost.brick);
  give(w, a, { wood: RECIPES.charcoal.in.wood });
  r.succeeds('craft charcoal in the kiln', () => w.craft(a.id, 'charcoal'));
  r.atLeast('coal in stock', stock.coal || 0, 1);

  // 4. furnace and iron
  r.throws('iron without a furnace is refused', () => w.craft(a.id, 'iron'));
  give(w, a, { stone: STATIONS.furnace.cost.stone });
  r.succeeds('build furnace from the bricks', () => w.buildStation(a.id, { type: 'furnace', x: 9, z: 4 }));
  r.equal('era with a furnace', await era(), eraOf({ stations: [{ type: 'furnace' }], tool: 1 }));
  before = snap();
  const iron = r.succeeds('craft iron', () => w.craft(a.id, 'iron'));
  r.equal('iron made', iron?.made, RECIPES.iron.out);
  r.ok('iron craft consumed ore and coal', snap() !== before, before);

  // Missing inputs: the error names them and nothing changes.
  before = snap();
  r.throws('iron x50 without the ore is refused', () => w.craft(a.id, 'iron', 50));
  r.equal('stock unchanged after the refusal', snap(), before);

  r.metric('eras', eras);
  r.metric('stock', { ...stock });
  r.metric('stations', plot().stations.map((s) => s.type));
  return r.result();
}
