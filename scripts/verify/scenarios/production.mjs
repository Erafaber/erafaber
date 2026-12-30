// (production) From bare hands to iron: stone tools, ore from the wild, workbench, planks, kiln, bricks and charcoal, furnace, iron. Each step needs what the one before made, is refused without it with nothing spent,
// and the era of the land that everybody sees follows. One land of the chain in memory, by the AI's tools; what is asked afterwards is what the page and the AI are told (lib/rules-world.mjs).
import { Report } from '../lib/check.mjs';
import { ERAS, NODES, RECIPES, STATIONS } from '../lib/rules-numbers.mjs';
import { RulesWorld, dist, order, refused, taken, tool } from '../lib/rules-world.mjs';

export const name = 'production';
export const description = 'stone tools, iron ore from the wild, workbench, planks, kiln, bricks, furnace, iron: each step needs the one before';

const [IRON, CERAMIC, WOOD, STONE] = ERAS;
const times = (bag, n) => Object.fromEntries(Object.entries(bag).map(([k, v]) => [k, v * n]));

export async function run() {
  const r = new Report(), w = new RulesWorld({ seed: 7 }), [a] = w.players, eras = [a.ground.era], stock = () => a.land().stock, craft = (recipe, n = 1) => tool('craft', { recipe, times: n });
  const build = (type, x, z) => tool('build_station', { type, x, z }), signed = (recipe, n = 1) => (g) => g.craft(a.plot, recipe, n);
  /** The era of the land as everybody sees it on the plot, and as get_land tells the AI. */
  const era = (name, want) => { const seen = [a.ground.era, a.land().land.era]; if (eras.at(-1) !== seen[0]) eras.push(seen[0]); r.equal(name, seen, [want, want]); };
  /** What a call that is taken takes from the stock and puts there: {goods: more or less}. */
  const change = (fn) => { const was = stock(); fn(); const now = stock(); return Object.fromEntries([...new Set([...Object.keys(was), ...Object.keys(now)])].map((k) => [k, (now[k] ?? 0) - (was[k] ?? 0)]).filter(([, n]) => n !== 0)); };
  const net = (recipe, n = 1) => { const out = times(RECIPES[recipe].out, n); for (const [k, v] of Object.entries(times(RECIPES[recipe].in, n))) out[k] = (out[k] ?? 0) - v; return out; };

  // ore needs tools
  const [settler] = a.units(), pile = { x: a.origin.x + a.ground.stockpile.x, z: a.origin.z + a.ground.stockpile.z }, veins = [...a.shown.nodes.values()].filter((n) => n.type === 'iron_vein' && n.plotId === null).sort((p, q) => dist(p, pile) - dist(q, pile)), [vein] = veins;
  const dig = order([settler], { node_id: vein.id, type: 'gather' });
  refused(r, 'iron vein refused without tools', a, dig, new RegExp(`tool tier ${NODES.iron_vein.tool}`), (g) => g.order(a.plot, [settler.id], { nodeId: vein.id, plotId: a.seatAt.seat.page.world.plotOfNode(vein.id), type: 'gather' }));

  // a recipe needs its station
  a.clear(); let before = stock();
  refused(r, 'plank without a workbench is refused', a, craft('plank'), /needs a workbench/, signed('plank')); r.equal('stock unchanged after a refused craft', stock(), before);

  // 1. stone tools by hand, and ore with them
  let made = null; const tools = change(() => { made = taken(r, 'craft stone_tools by hand', a, craft('stone_tools')); });
  r.equal('stone_tools made', made?.made, RECIPES.stone_tools.out); r.equal('the stock paid for them and has them', tools, net('stone_tools')); r.equal('tool tier after stone tools', a.land().tool_tier, 1); era('era after stone tools', STONE);
  taken(r, 'iron vein accepted with stone tools', a, dig); const from = w.now, ore = w.run(300, () => (a.stockNow.iron_ore ?? 0) >= 2);
  r.ok('settler delivered iron ore from the wild within 300 s', ore, `iron_ore ${a.stockNow.iron_ore ?? 0}`); r.metric('oreAfterS', w.now - from);
  a.must(order([settler], { type: 'idle' }));

  // 2. workbench and planks
  a.goods(STATIONS.workbench.cost); r.equal('the workbench costs what the rules say', change(() => taken(r, 'build workbench', a, build('workbench', 4, 4))), times(STATIONS.workbench.cost, -1)); era('era with a workbench', WOOD);
  a.goods(times(RECIPES.plank.in, 2)); r.equal('planks made', change(() => taken(r, 'craft plank x2', a, craft('plank', 2))), net('plank', 2));

  // 3. kiln, bricks and charcoal
  refused(r, 'brick without a kiln is refused', a, craft('brick'), /needs a kiln/, signed('brick')); a.goods(STATIONS.kiln.cost); taken(r, 'build kiln', a, build('kiln', 4, 9)); era('era with a kiln', CERAMIC);
  const batches = Math.ceil(STATIONS.furnace.cost.brick / RECIPES.brick.out.brick); a.goods(times(RECIPES.brick.in, batches));
  r.equal('bricks made', change(() => taken(r, `craft brick x${batches}`, a, craft('brick', batches))), net('brick', batches)); r.atLeast('bricks in stock', stock().brick ?? 0, STATIONS.furnace.cost.brick);
  a.goods(RECIPES.charcoal.in); taken(r, 'craft charcoal in the kiln', a, craft('charcoal')); r.atLeast('coal in stock', stock().coal ?? 0, 1);

  // 4. furnace and iron
  refused(r, 'iron without a furnace is refused', a, craft('iron'), /needs a furnace/, signed('iron')); a.goods({ stone: STATIONS.furnace.cost.stone });
  r.equal('the furnace is built from the bricks', change(() => taken(r, 'build furnace from the bricks', a, build('furnace', 9, 4))), times(STATIONS.furnace.cost, -1)); era('era with a furnace', IRON);
  const spent = change(() => { made = taken(r, 'craft iron', a, craft('iron')); }); r.equal('iron made', made?.made, RECIPES.iron.out); r.equal('iron craft consumed ore and coal', spent, net('iron'));

  // what is missing is named, and nothing changes
  before = stock(); refused(r, 'iron x50 without the ore is refused', a, craft('iron', 50), /missing .*iron_ore/, signed('iron', 50)); r.equal('stock unchanged after the refusal', stock(), before);
  r.metric('eras', eras); r.metric('stock', before); r.metric('stations', a.ground.stations.map((s) => s.type)); return r.result();
}
