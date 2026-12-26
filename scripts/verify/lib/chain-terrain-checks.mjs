// What chain-terrain.mjs asks of what lib/chain-terrain-probe.mjs found (Node only: it reads the real game, sim/). The ground is read from the keys of chain.wild and chain.world, never asked of chain.terrain;
// the game's counts, margins, amounts and radii are the game's own exports and methods, and the walk grid is worked out here from the nodes.
import fs from 'node:fs';
import { CONFIG, CRATER_PLOT, plotOrigin } from '../../../sim/config.js';
import { NODES, UNITS, WILD } from '../../../sim/rules.js';
import { World } from '../../../sim/world.js';
import { BLOCKS, HALF, PLAYERS, SEEDS, TRIED } from './chain-terrain-probe.mjs';

const D = 1e4, fx = (v) => Math.round(v * D), J = JSON.stringify, PLOTS = CONFIG.GRID ** 2, STEP = fx(CONFIG.PLOT_SIZE + CONFIG.WILD), HALF_WILD = fx(CONFIG.WILD) / 2, FRAME = fx(CONFIG.PLOT_SIZE + 2 * CONFIG.WILD);
/** What the documents say (blockchain/game/README.md, "A World makes itself"): the block of each seal, the most fuel of a run of the making, and what the three cost together when nothing is due. */
export const SAID = { seals: { 'chain.wild': 3, 'chain.world': 4, 'chain.claims': 5 }, run: 440000, idle: 1200 };
const CLOSED = 'The World is not open yet.', FAILED = 214;
/** The least distance between two nodes, which the game does not export. */
function spacing() {
  const found = /^const NODE_SPACING = ([\d.]+);$/m.exec(fs.readFileSync(new URL('../../../sim/world.js', import.meta.url), 'utf8')); if (!found) throw new Error('sim/world.js has no NODE_SPACING any more');
  return fx(Number(found[1]));
}
/** The rectangles in which the game puts the nodes of each strip of the wild, and at the end those of the crater. */
function rects() {
  const w = new World({ seed: 1 }); return [...w._wildStrips().map((r) => [r, WILD.PER_STRIP]), [w._craterRect(), WILD.CRATER]].map(([r, counts], i, all) => ({ x0: fx(r.x0), x1: fx(r.x1), z0: fx(r.z0), z1: fx(r.z1), counts, crater: i === all.length - 1 }));
}
const corner = (p) => { const o = plotOrigin(p); return { x: fx(o.x - CONFIG.WILD), z: fx(o.z - CONFIG.WILD) }; };
/** The nodes of all keepers, in places of the World, from the keys. */
function nodesOf(keys) {
  const out = [];
  for (let p = 0; p < PLOTS; p++) { const o = corner(p); for (const [id, n] of Object.entries(JSON.parse(keys.get(`chain.wild/${p}/nodes`) || '{}'))) out.push({ ...n, id, keeper: p, x: n.x + o.x, z: n.z + o.z }); }
  return out;
}

/** The ground of one World beside the game's rules for it: {nodes, bad: {what: the first things wrong}, shut: blocked cells, least}. */
export function groundOf(pairs, G = { rects: rects(), spacing: spacing() }) {
  const keys = new Map(pairs), nodes = nodesOf(keys), bad = { place: [], counts: [], near: [], full: [], keeper: [], names: [], grid: [], water: [] }, say = (k, v) => { if (bad[k].length < 4) bad[k].push(v); };
  const by = G.rects.map(() => ({}));
  for (const n of nodes) {
    const at = G.rects.flatMap((r, i) => (n.x >= r.x0 && n.x <= r.x1 && n.z >= r.z0 && n.z <= r.z1 ? [i] : [])); if (at.length !== 1) { say('place', [n.id, n.kind, n.x, n.z]); continue; }
    by[at[0]][n.kind] = (by[at[0]][n.kind] || 0) + 1;
    if (n.amount !== NODES[n.kind].amount || n.max !== NODES[n.kind].amount) say('full', [n.id, n.kind, n.amount, n.max]);
    const line = (v) => Math.min(CONFIG.GRID - 1, Math.max(0, Math.floor((v - HALF_WILD) / STEP))), keeper = line(n.z) * CONFIG.GRID + line(n.x);
    if (n.keeper !== keeper || n.own !== G.rects[at[0]].crater || (n.own && keeper !== CRATER_PLOT)) say('keeper', [n.id, n.keeper, keeper, n.own]);
  }
  G.rects.forEach((r, i) => { for (const k of new Set([...Object.keys(r.counts), ...Object.keys(by[i])])) if (by[i][k] !== r.counts[k]) say('counts', [i, k, by[i][k] || 0, r.counts[k] || 0]); });
  let least = Infinity; for (let a = 0; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) { const d = (nodes[a].x - nodes[b].x) ** 2 + (nodes[a].z - nodes[b].z) ** 2; if (d < least) least = d; if (d < G.spacing ** 2) say('near', [nodes[a].id, nodes[b].id]); }
  for (let p = 0; p < PLOTS; p++) { const own = nodes.filter((n) => n.keeper === p).map((n) => n.id), want = own.map((_, k) => `n${p}.${k + 1}`); if (J(own.slice().sort()) !== J(want.sort())) say('names', [p, own.slice(0, 3)]); }
  // the walk grid of every plot's frame: a cell is shut when its centre lies within a node's radius and a settler's own
  const cell = fx(CONFIG.NAV_CELL), side = FRAME / cell; let shut = 0;
  for (let p = 0; p < PLOTS; p++) {
    const o = corner(p), want = new Uint8Array(side * side);
    for (const n of nodes) {
      const R = NODES[n.kind].radius ? fx(NODES[n.kind].radius + UNITS.settler.radius) : 0; if (!R) continue; const x = n.x - o.x, z = n.z - o.z; if (x < -R || z < -R || x > FRAME + R || z > FRAME + R) continue;
      for (let cz = Math.max(0, Math.floor((z - R) / cell)); cz < Math.min(side, (z + R) / cell + 1); cz++) for (let cx = Math.max(0, Math.floor((x - R) / cell)); cx < Math.min(side, (x + R) / cell + 1); cx++) if ((cx * cell + cell / 2 - x) ** 2 + (cz * cell + cell / 2 - z) ** 2 <= R * R) want[cz * side + cx] = 1;
    }
    for (let cz = 0; cz < side; cz++) { const row = JSON.parse(keys.get(`chain.world/grid/${p}/${cz}`) || '[0,0,0,0]'); for (let cx = 0; cx < side; cx++) { const is = Math.floor(row[Math.floor(cx / 24)] / 4 ** (cx % 24)) % 4; shut += want[cz * side + cx]; if (is !== want[cz * side + cx]) say('grid', [p, cx, cz, is]); } }
    const ponds = nodes.filter((n) => NODES[n.kind].water && !n.own && n.x >= o.x && n.z >= o.z && n.x < o.x + FRAME && n.z < o.z + FRAME).map((n) => J([n.x - o.x, n.z - o.z])).sort(), water = JSON.parse(keys.get('chain.world/water/' + p) || '[]').map((w) => J(w.slice(0, 2))).sort();
    if (J(ponds) !== J(water)) say('water', [p, water, ponds]);
  }
  return { nodes, bad, shut, least: Math.sqrt(least) };
}
function groundChecks(r, T, pairs, G) {
  const g = groundOf(pairs, G), strips = G.rects.length - 1, all = strips * Object.values(WILD.PER_STRIP).reduce((a, b) => a + b, 0) + Object.values(WILD.CRATER).reduce((a, b) => a + b, 0), W = `${T}: `;
  r.equal(`${W}nodes on ${strips} strips and in the crater, as many as the game puts there`, g.nodes.length, all);
  r.equal(`${W}each within the margins of a strip or of the crater, of each kind as many as sim/rules.js WILD says`, [g.bad.place, g.bad.counts], [[], []]);
  r.ok(`${W}no two nearer than the game's ${G.spacing / D}`, g.bad.near.length === 0 && g.least >= G.spacing, `least ${(g.least / D).toFixed(4)} ${J(g.bad.near)}`);
  r.equal(`${W}each full, kept by the plot nearest to it, the crater's its own, numbered from 1`, [g.bad.full, g.bad.keeper, g.bad.names], [[], [], []]);
  r.equal(`${W}the walk grid of every plot's frame is the one worked out from the nodes`, g.bad.grid, []); r.equal(`${W}and its ponds`, g.bad.water, []);
  r.atLeast(`${W}cells shut`, g.shut, 6000); return g;
}

export function terrainChecks(r, x) {
  const G = { rects: rects(), spacing: spacing() }, { made, strangers, play, many } = x;
  // --- made
  let T = 'no order at all';
  r.ok(`${T}: the two authors are two keys, and no block has an order`, made.authors[0] !== made.authors[1] && made.blocks.length === BLOCKS && made.blocks.every((b) => b.orders === 0), J(made.authors));
  r.equal(`${T}: after every block both chains hold the same keys of chain.claims, wild, world and terrain, from the same runs`, made.blocks.filter((b) => b.unlike.length || !b.sameRuns).map((b) => [b.height, b.unlike]), []);
  r.ok(`${T}: the node that only follows holds them too`, made.second); r.equal(`${T}: nothing wrong between nodes`, made.failed, []);
  const first = (of) => Object.fromEntries(Object.keys(SAID.seals).map((n) => [n, (made.blocks.find((b) => b[of].includes(n)) || { height: 0 }).height]));
  r.equal(`${T}: the block of each seal, as blockchain/game/README.md says, whoever is the author`, [first('sealed'), first('sealedToo')], [SAID.seals, SAID.seals]);
  const runs = made.blocks.flatMap((b) => b.runs.map((q) => [b.height, ...q])), most = Math.max(...runs.map((q) => q[3]));
  r.equal(`${T}: the three rules run once in every block, in the order of their names, and none fails`, made.blocks.filter((b) => J(b.runs.map((q) => q.slice(0, 2))) !== J([['claims', 0], ['wild', 0], ['world', 0]])).map((b) => b.height), []);
  r.atMost(`${T}: the dearest run, fuel`, most, SAID.run); r.atMost(`${T}: the three together once the World is open, fuel a block`, Math.max(...made.blocks.filter((b) => b.height > SAID.seals['chain.claims']).map((b) => b.runs.reduce((n, q) => n + q[2], 0))), SAID.idle);
  r.metric('making', { most, runs: made.blocks.slice(0, 6).map((b) => b.runs.map((q) => q[2])) });
  // --- the ground
  const ground = groundChecks(r, 'the ground of the first seed', made.pairs, G);
  T = 'another seed'; r.ok(`${T}: another genesis; the same seed and author give the same one, another author another`, made.genesis.again === made.genesis.a && new Set([made.genesis.a, made.genesis.b, made.genesis.other]).size === 3, J(made.genesis));
  const theirs = groundChecks(r, 'the ground of another seed', made.other, G), at = (g) => new Set(g.nodes.map((n) => `${n.kind} ${n.x} ${n.z}`)), a = at(ground), same = [...at(theirs)].filter((k) => a.has(k)).length;
  r.equal(`${T}: nodes that stand where one of the same kind stands in the first`, same, 0);
  r.ok(`${T}: only the ground differs: the nodes, the walk grids and the ponds`, made.unlike.length > 500 && made.unlike.every((k) => /^chain\.(world\/(grid|water)\/|wild\/\d+\/nodes$)/.test(k)), J(made.unlike.filter((k) => !/^chain\.(world\/(grid|water)\/|wild\/\d+\/nodes$)/.test(k)).slice(0, 4)));
  r.equal(`more seeds, in the box: each opens in the block the documents say`, many.map((w) => [w.seed, w.opens]), SEEDS.many.map((s) => [s, SAID.seals['chain.claims']]));
  for (const w of many) groundChecks(r, `the ground of ${w.seed}`, w.pairs, G);
  // --- strangers
  T = 'strangers'; const S = strangers, open = SAID.seals['chain.claims'];
  r.equal(`${T}: the same orders make a World where the genesis leaves it to orders`, S.made, 'sealed');
  r.equal(`${T}: what they try: setup, ground, seal and main`, S.entries.slice().sort(), ['chain.claims:land', 'chain.claims:main', 'chain.claims:seal', 'chain.terrain:main', 'chain.wild:ground', 'chain.wild:main', 'chain.wild:seal', 'chain.world:ground', 'chain.world:main', 'chain.world:seal', 'chain.world:setup']);
  r.equal(`${T}: two of them try every one in each of the blocks 1 to ${TRIED}`, S.blocks.filter((b) => J(b.tried) !== J(S.entries.flatMap((e) => [e, e]).sort()) || b.waiting).map((b) => b.height).concat(S.blocks.length), [TRIED]);
  r.equal(`${T}: each is refused by the program (${FAILED})`, S.blocks.filter((b) => b.let.length || J(b.reasons) !== J([FAILED])).map((b) => [b.height, b.let, b.reasons]), []);
  r.equal(`${T}: no key of chain.world, wild or terrain is another than where nobody tried, after any block`, S.blocks.filter((b) => b.unlike.length).map((b) => [b.height, b.unlike]), []);
  r.equal(`${T}: none of chain.claims before the first claim is taken`, S.blocks.filter((b) => b.height < open && b.claims.length).map((b) => [b.height, b.claims]), []);
  T = 'a claim'; r.equal(`${T} before the seal is refused, in words before it is signed too; the first in the block of the seal is taken`, S.blocks.filter((b) => b.height <= open).map((b) => [b.height, b.claim, b.height < open ? b.why : '']), Array.from({ length: open }, (_, i) => [i + 1, i + 1 < open ? FAILED : 0, i + 1 < open ? CLOSED : '']));
  r.ok(`${T} taken is given a plot, not the crater`, Number.isInteger(S.plot) && S.plot >= 0 && S.plot < PLOTS && S.plot !== CRATER_PLOT, J(S.plot)); r.equal(`${T}: nothing wrong between nodes`, S.failed, []);
  // --- play
  T = 'participants on three nodes'; const P = play, plots = P.plots.map((p) => p.plot);
  r.metric('play', { height: P.height, plots, ticks: P.plots.map((p) => p.ticks), crater: P.crater, goods: P.plots.map((p) => p.goods) });
  r.ok(`${T}: ${PLAYERS} claim, each another plot, never the crater, and every land begins`, P.plots.length === PLAYERS && new Set(plots).size === PLAYERS && !plots.includes(CRATER_PLOT) && P.plots.every((p) => p.begun && p.own > 0), J(plots));
  r.equal(`${T}: no order of theirs is refused`, P.refused, []);
  // (the World is that of the first seed: other numbers of a claim move no node)
  const nearest = P.plots.map((p) => ground.nodes.filter((n) => n.keeper === p.plot && !n.own && gives(n)).sort((m, n) => (m.x - p.pile[0]) ** 2 + (m.z - p.pile[1]) ** 2 - (n.x - p.pile[0]) ** 2 - (n.z - p.pile[1]) ** 2)[0].id);
  r.equal(`${T}: each sends a settler to the node of the wild nearest its stockpile`, P.plots.map((p) => p.jobs.wild && p.jobs.wild.node), nearest);
  r.ok(`${T}: each brings goods of the wild and of the crater home`, P.plots.every((p) => p.goods.wild > 0 && p.goods.crater > 0), J(P.plots.map((p) => p.goods)));
  r.equal(`${T}: the gold and crystal of the lands are what the crater's nodes lost`, P.crater.had, P.crater.taken);
  r.equal(`${T}: after every block each node has one keeper, and those the World made are where they were`, [P.twice.slice(0, 4), P.lost], [[], []]); r.equal(`${T}: nodes the World made`, P.nodes, ground.nodes.length);
  r.equal(`${T}: a snapshot of block ${HALF} is of the middle of the making (begun; chain.world and chain.wild not sealed)`, P.half, [true, false, false]);
  r.equal(`${T}: a node that replays every block and one from that snapshot reach the same head`, P.late.map((c) => c[1]), [true, true]); r.equal(`${T}: nothing wrong between nodes`, P.failed, []);
}
/** Does the node give anything to a settler? */
const gives = (n) => !!NODES[n.kind].gives;

export function playChecks(r, plays) {
  const T = 'random play of Worlds that made themselves, messages refused, lost and late', all = {};
  for (const p of plays) for (const [k, n] of Object.entries(p.seen)) if (typeof n === 'number') all[k] = (all[k] || 0) + n;
  r.equal(`${T}: the first thing wrong of each`, plays.filter((p) => p.bad).map((p) => [p.seed, String(p.bad).slice(0, 300)]), []);
  r.ok(`${T}: enough happened: lands begun, orders`, all.begun >= 15 && all.orders >= 300, all);
}
