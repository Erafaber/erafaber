// What chain-building.mjs gives lib/chain-building-probe.mjs, in Node and in Chromium's workers: plain data, built in Node from the real game (sim/) and the
// programs' texts. No code of the game goes to a browser.
//
//   buildingInputs() -> {texts, work, asked, floor, tower, siege, lone}
//   texts    the programs by name, each blockchain/game/<name>.era (LAND_TEXTS of lands-record.mjs)
//   work     {setup, plots, blocks, frames}: WORKERS lands of the real game that build by a plan of WORK while their settlers gather. asked: 24 lands, an order to build each
//            in every block: the designs of `limits` (each at an edge of what the game takes) and others by chance.
//            frames[block]: {orders: [{plot, order, say, why, own, game: {ok, cost, ids: of what was made, gone: parts that fell besides}}], units: [{plot, units, order}], after: {plot: what
//            the land holds in the game ten ticks later (`landOf`)}}. order: as the game's tools take it, ids the game's. why: a word of the lands' refusal; own: an order
//            that only the lands refuse (their limit of 40 parts placed and 60 removed), not given to the game
//   floor    {setup, sides: [{V, A, foot, how, stands, grid}], blocks}: two lands with 441 slabs (tower: 135) on one pillar and a hut apart, each shot at by the three settlers of its
//            neighbour; stands, grid: the ids of the parts that stand in the game once the pillar is gone, and its walk grid; how: 'turns', the owner is at play, or 'alone', it sends nothing;
//            blocks: at the most
//   siege    {setup, V, foes, parts: how many stand, flats: nine orders of 40 flat parts}: a village of 600 parts (houses, towers, walls and stairs by chance) and three settlers of each of three neighbours at its edge
//   lone     the setup of one land
import fs from 'node:fs';
import { setupOf, eraOrder } from '../../../blockchain/game/situations.mjs';
import { countDown } from '../../../blockchain/game/numbers.mjs';
import { heldBy } from '../../../blockchain/test/lands-grounds.js';
import { DESIGNS, TIE, dice, drawnOrder, gameWorld, orderTie, tieOf } from '../../../blockchain/test/lands-build.js';
import { CONFIG, plotOrigin } from '../../../sim/config.js';
import { MAX_TOP, NODES, STATIONS, UNITS, storageCap } from '../../../sim/rules.js';
import { TURN, SAPLING_S } from './chain-building-probe.mjs';

const text = (name) => fs.readFileSync(new URL(`../../../blockchain/game/${name}.era`, import.meta.url), 'utf8');
const fx = (v) => Math.round(v * 1e4), clean = (bag) => Object.fromEntries(Object.entries(bag).filter(([, v]) => v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
const setupIn = (W, owners) => setupOf(W, owners, 1, undefined, { work: true, build: true });
const box = (x, y, z, sx, sy, sz, material = 'wood', more = {}) => ({ shape: 'box', material, x, y, z, sx, sy, sz, ...more });
const of = (W, p) => [...W.units.values()].filter((u) => u.plotId === p), nodesOf = (W, p) => [...W.nodes.values()].filter((n) => n.plotId === p);
export const WORKERS = 8, WORK_BLOCKS = 48, ASKED_BLOCKS = 12;

/** An order to build given to the game: {ok, cost, ids, gone} or {ok: false, why}. A sapling grows after SAPLING_S here, as the lands of the probe are told. */
function given(W, p, o) {
  const who = W.plots[p].ownerId, had = { ...W.players.get(who).stock };
  try {
    let r, ids = [], gone = [];
    if (o.type === 'place') ids = W.placeParts(who, o.parts).ids;
    else if (o.type === 'remove') { r = W.removeParts(who, { ids: o.ids }); gone = r.collapsedIds; }
    else if (o.type === 'station') ids = [W.buildStation(who, { type: o.kind, x: o.x, z: o.z, rot: o.rot || 0, ...(o.text === undefined ? {} : { text: o.text }) }).id];
    else if (o.type === 'unstation') W.removeStation(who, o.id);
    else if (o.type === 'plant') { ids = [(o.kind === 'tree' ? W.plantTree(who, o) : W.plantBush(who, o)).id]; W.regrow.set(ids[0], SAPLING_S); }
    else if (o.type === 'unplant') W.removeNode(who, o.id);
    else if (o.type === 'recruit') ids = [W.recruit(who, o.kind, { x: o.x, z: o.z }).id];
    else if (o.type === 'dismiss') W.dismissUnit(who, o.id);
    else throw new Error('no such order: ' + o.type);
    const has = W.players.get(who).stock, cost = {};
    for (const k of new Set([...Object.keys(had), ...Object.keys(has)])) cost[k] = (had[k] || 0) - (has[k] || 0);
    return { ok: true, cost: Object.fromEntries(Object.entries(cost).filter(([, v]) => v !== 0)), ids, gone };
  } catch (e) { if (e instanceof TypeError || e instanceof ReferenceError) throw e; return { ok: false, why: e.message }; }
}

/** What land p holds in the game, in the lands' own numbers; ids are the game's. grid: a character a cell of its ground, row by row: 0 free, 1 blocked, 2 its gate, ? a tie of rounding (TIE). */
export function landOf(W, p, kept) {
  const plot = W.plots[p], O = plotOrigin(p), stock = W.players.get(plot.ownerId).stock;
  const parts = Object.fromEntries(plot.parts.map((q) => [q.id, [fx(q.x), fx(q.z), fx(q.sx), fx(q.sz), fx(q.y), fx(q.sy), q.shape, q.material, Math.round(q.rot * 1000), q.color || '', Math.round(q.hp * 1000), Math.round(q.maxHp * 1000), !!q.gate]]));
  const stations = Object.fromEntries(plot.stations.map((s) => [s.id, [s.type, fx(s.x), fx(s.z), Math.round(s.hp * 1000), s.type === 'sign' ? s.text : '']]));
  const nodes = Object.fromEntries(nodesOf(W, p).map((n) => [n.id, [n.type, fx(n.x - O.x), fx(n.z - O.z), n.amount]]));
  const units = Object.fromEntries(of(W, p).map((u) => [u.id, { kind: u.kind, at: [fx(u.x - O.x), fx(u.z - O.z)], state: u.state, order: u.order.type, care: u._care ? u._care.kind : '', carry: clean(u.carry), hp: u.hp, needs: ['hunger', 'thirst', 'energy'].filter((k) => k in u.needs).map((k) => u.needs[k]) }]));
  // the grid changes only with what stands: reckoned again when that did
  const stands = JSON.stringify([Object.keys(parts), Object.keys(stations), nodesOf(W, p).map((n) => [n.id, n.amount > 0])]);
  if (kept.stands !== stands) {
    kept.stands = stands; kept.grid = '';
    const C = CONFIG.NAV_CELL, n = CONFIG.PLOT_SIZE / C;
    for (let cz = 0; cz < n; cz++) for (let cx = 0; cx < n; cx++) {
      const x = O.x + (cx + 0.5) * C, z = O.z + (cz + 0.5) * C;
      kept.grid += tieOf(W, p, cx, cz) <= TIE ? '?' : W.nav.isBlocked(x, z, p) ? '1' : W.nav.isBlocked(x, z) ? '2' : '0';
    }
  }
  return { stock: clean(stock), room: storageCap(plot.stations), parts, stations, nodes, units, grid: kept.grid };
}

/** `blocks` blocks of ten ticks of the game; plan(p, block) -> an order to build with what is said of it, or null; send(p, block) -> [{units, order}]. */
function played({ world: W, owners, plots }, blocks, plan, send = () => []) {
  // the game's limit of 16 path searches a tick is one of all lands together; a land as a program has its own: lifted here, as in chain-lands-input.mjs
  const paths = W._processPaths, kept = new Map(plots.map((p) => [p, {}]));
  W._processPaths = function () { do paths.call(this); while (this._pathQueue.length); };
  const out = { setup: setupIn(W, owners), plots, blocks, frames: [] };
  for (let b = 0; b < blocks; b++) {
    const row = { orders: [], units: [], after: {} };
    for (const p of plots) {
      const x = plan(p, b);
      if (x) { const { say = x.order.type, why = '', own = false, order, game = null } = x; row.orders.push({ plot: p, order, say, why, own, game: own ? { ok: false } : game || given(W, p, order) }); }
    }
    W.tick(TURN);
    for (const p of plots) row.after[p] = landOf(W, p, kept.get(p));
    // an order to units is carried out from the land's next turn on, whether it comes before its block's turn or after (blockchain/game/README.md): after these ticks
    for (const p of plots) for (const { units, order } of send(p, b)) { W.orderUnits(W.plots[p].ownerId, units, order); row.units.push({ plot: p, units, order: eraOrder(order) }); }
    out.frames.push(row);
  }
  return out;
}

const RAW = ['wood', 'plank', 'stone', 'brick', 'glass', 'fiber', 'clay', 'iron', 'gold', 'crystal', 'rope'];
const stockOf = (n, more = {}) => ({ ...Object.fromEntries(RAW.map((k) => [k, n])), food: 60, ...more });

/** The first place of a lattice where the game takes the order make(x, z), given to it: [the order, the game's answer]. near a tie: not that place. */
function firstPlace(W, p, make, at, tries = 4000) {
  for (let i = 0; i < tries; i++) {
    const o = make(1 + at(22001) / 1000, 1 + at(22001) / 1000);
    if (orderTie(W, p, o) <= TIE) continue;
    const game = given(W, p, o);
    if (game.ok) return { order: o, game };
  }
  throw new Error(`land ${p}: no place for ${JSON.stringify(make(0, 0)).slice(0, 200)}`);
}

/** Eight lands that build a house and a tower and live in them: the plan of each, begun a block after the one before. */
function work() {
  const w = gameWorld(11, WORKERS, { stock: stockOf(110, { wood: 170, plank: 220, stone: 200, food: 130 }) }), W = w.world, dies = new Map(w.plots.map((p) => [p, dice(700 + p)])), ids = new Map(w.plots.map((p) => [p, {}]));
  for (const u of W.units.values()) u._wanderT = 0;
  const at = (p, say, make) => { const r = firstPlace(W, p, make, dies.get(p)); ids.get(p)[say] = r.game.ids; return { say, ...r }; };
  const it = (p, say, order, more = {}) => ({ say, order, ...more }), got = (p, say) => ids.get(p)[say];
  const station = (say, kind, more = {}) => (p) => at(p, say, (x, z) => ({ type: 'station', kind, x, z, rot: 90 * (p % 4), ...more }));
  const near = (say, kind) => (p) => at(p, say, (x, z) => ({ type: 'recruit', kind, x, z }));
  // the farthest of its kind: nobody was sent to it
  const away = (kind) => (p) => { const O = plotOrigin(p), far = (n) => (n.x - O.x - 12) ** 2 + (n.z - O.z - 12) ** 2; return it(p, `a ${kind} of the wild away`, { type: 'unplant', id: nodesOf(W, p).filter((n) => n.type === kind && !n.planted).sort((a, b) => far(b) - far(a))[0].id }); };
  const PLAN = [
    (p) => at(p, 'a house with a gate and a roof', (x, z) => ({ type: 'place', parts: DESIGNS.house(x, z) })),
    (p) => at(p, 'a tower of floors on a pillar', (x, z) => ({ type: 'place', parts: DESIGNS.tower(x, z) })),
    (p) => { const top = W.plots[p].parts.filter((q) => got(p, 'a tower of floors on a pillar').includes(q.id)).reduce((a, b) => (a.y + a.sy > b.y + b.sy ? a : b)); return at(p, 'its roof', () => ({ type: 'place', parts: [{ ...box(top.x, top.y + top.sy, top.z, 1.8, 0.8, 1.8, 'stone'), shape: 'cone' }] })); },
    station('a bed', 'bed'), station('a second bed', 'bed'), station('a crate', 'crate'), station('a well', 'well'), station('a trap', 'spike_trap'), station('a campfire', 'campfire'), station('a sign', 'sign', { text: 'Bread "here", 2 a day' }),
    away('tree'), (p) => at(p, 'a tree', (x, z) => ({ type: 'plant', kind: 'tree', x, z })), away('rock'),
    (p) => at(p, 'a bush', (x, z) => ({ type: 'plant', kind: 'bush', x, z })),
    near('a settler for the first bed', 'settler'), near('a settler for the second', 'settler'),
    (p) => it(p, 'a settler for whom there is no bed', { type: 'recruit', kind: 'settler', x: 12, z: 14 }, { why: 'no free housing' }),
    near('a dog', 'animal'),
    // a pillar, a slab on it, and one that only that slab holds, which in turn holds it
    (p) => at(p, 'two slabs that hold each other', (x, z) => ({ type: 'place', parts: [box(x, 0, z, 0.5, 2, 0.5, 'stone'), box(x, 2, z, 1.5, 0.2, 1, 'plank'), box(x + 1.4, 2, z, 1.5, 0.2, 1, 'plank')] })),
    (p) => it(p, 'their pillar away: both fall', { type: 'remove', ids: [got(p, 'two slabs that hold each other')[0]] }),
    (p) => it(p, 'the roof of the tower away', { type: 'remove', ids: got(p, 'its roof') }),
    (p) => it(p, 'a wall of the house away: the roof has others', { type: 'remove', ids: [got(p, 'a house with a gate and a roof')[1]] }),
    (p) => it(p, 'the foot of the tower away: all of it falls', { type: 'remove', ids: [got(p, 'a tower of floors on a pillar')[0]] }),
    (p) => it(p, 'the second bed away', { type: 'unstation', id: got(p, 'a second bed')[0] }),
    (p) => it(p, 'the trap away', { type: 'unstation', id: got(p, 'a trap')[0] }),
    (p) => it(p, 'the pond away, for there is a well', { type: 'unplant', id: nodesOf(W, p).find((n) => n.type === 'pond').id }),
    (p) => it(p, 'the last water', { type: 'unstation', id: got(p, 'a well')[0] }, { why: 'needs water' }),
    (p) => it(p, 'the dog sent away', { type: 'dismiss', id: got(p, 'a dog')[0] }),
    (p) => it(p, 'a settler sent away', { type: 'dismiss', id: got(p, 'a settler for the second')[0] }),
    (p) => at(p, 'another house where there is room', (x, z) => ({ type: 'place', parts: DESIGNS.wall(x, z) })),
    (p) => it(p, 'the bush away', { type: 'unplant', id: got(p, 'a bush')[0] }),
    (p) => it(p, 'the crate away', { type: 'unstation', id: got(p, 'a crate')[0] }),
  ];
  const kinds = ['tree', 'rock', 'bush'];
  return played(w, WORK_BLOCKS, (p, b) => { const f = PLAN[b - 1 - (w.plots.indexOf(p) % 4)]; return f ? f(p) : null; }, (p, b) => {
    if (b !== 0) return [];
    const O = plotOrigin(p), from = (n) => (n.x - O.x - 12) ** 2 + (n.z - O.z - 12) ** 2;
    return of(W, p).slice(0, 3).map((u, i) => ({ units: [u.id], order: { type: 'gather', nodeId: nodesOf(W, p).filter((n) => n.type === kinds[i]).sort((a, c) => from(a) - from(c))[1].id } }));
  });
}

/** Lands that ask first and then order: each queue of designs begins with those at a limit, and goes on by chance. */
function asked() {
  const n = 24, w = gameWorld(12, n, { stock: stockOf(400, { food: 400 }) }), W = w.world, die = new Map(w.plots.map((p) => [p, dice(900 + p)])), L = w.plots, who = (p) => W.plots[p].ownerId, stock = (p, s) => { W.players.get(who(p)).stock = { ...s }; };
  for (const u of W.units.values()) u._wanderT = 0;
  // what stands before the first block: stations at their most, 24 nodes, 12 units, a stock of just enough, and one of nearly nothing
  const put = (p, make) => firstPlace(W, p, make, die.get(p)).game.ids, bare = (p) => { for (const nd of nodesOf(W, p)) if (nd.type !== 'pond') W.nodes.delete(nd.id); W._rebuildNodeNav(); };
  stock(L[4], stockOf(4000)); bare(L[4]);
  for (const [kind, s] of Object.entries(STATIONS)) for (let i = 0; i < s.max; i++) put(L[4], (x, z) => ({ type: 'station', kind, x, z, rot: 0 }));
  const signs = W.plots[L[4]].stations.filter((s) => s.type === 'sign'); put(L[5], (x, z) => ({ type: 'plant', kind: 'bush', x, z }));
  while (nodesOf(W, L[5]).length < 24) put(L[5], (x, z) => ({ type: 'plant', kind: 'bush', x, z }));
  while (of(W, L[6]).length < UNITS.MAX_PER_LAND) put(L[6], (x, z) => ({ type: 'recruit', kind: 'animal', x, z }));
  stock(L[4], stockOf(40)); stock(L[6], stockOf(5)); stock(L[7], { stone: 4 }); stock(L[8], {});
  const tiles = (p, k) => { bare(p); put(p, () => ({ type: 'place', parts: Array.from({ length: k }, (_, i) => box(1 + (i % 20) * 1.05, 0, 1 + Math.floor(i / 20), 0.9, 0.1, 0.9, 'plank')) })); };
  tiles(L[9], 200); stock(L[9], { wood: 20 });

  const A = (say, make) => (p) => ({ say, ...firstPlace(W, p, make, die.get(p)) }), one = (...parts) => ({ type: 'place', parts });
  /** An order that is refused wherever it is given: at a place where make(x, z, true), the same within the limit, is taken by a dry run. */
  const R = (say, why, make) => (p) => { for (let i = 0; i < 4000; i++) { const x = 1.5 + die.get(p)(21001) / 1000, z = 1.5 + die.get(p)(21001) / 1000; try { W.placeParts(who(p), make(x, z, true).parts, { dryRun: true }); } catch { continue; } return { say, why, order: make(x, z, false) }; } throw new Error('no place to refuse: ' + say); };
  const S = (say, why, order, more = {}) => (p) => ({ say, why, order: typeof order === 'function' ? order(p) : order, ...more }), own = { own: true };
  const top = (m) => [A(`${m} up to its highest`, (x, z) => one(box(x, 0, z, 0.3, MAX_TOP[m], 0.3, m))), R(`${m} a thousandth above`, 'too tall', (x, z, ok) => one(box(x, 0, z, 0.3, MAX_TOP[m] + (ok ? 0 : 0.001), 0.3, m)))];
  const on = (shape, dx) => (x, z) => one({ ...box(x, 0, z, 1, 1, 1, 'stone'), shape }, box(x + dx, 1, z, 0.4, 0.3, 0.4, 'stone'));
  const flat = (k) => (x, z) => ({ type: 'place', parts: Array.from({ length: k }, (_, i) => box(1 + (i % 10) * 0.6 + (x - 1) * 0.7, 0, 1 + Math.floor(i / 10) * 0.6 + (z - 1) * 0.8, 0.5, 0.1, 0.5, 'plank')) });
  const limits = [
    [
      A('the least size', (x, z) => one(box(x, 0, z, 0.1, 0.1, 0.1))), R('a hair under it', 'each size', (x, z, ok) => one(box(x, 0, z, ok ? 0.1 : 0.099, 0.1, 0.1))),
      A('the longest', (x, z) => one(box(12, 0, z, 12, 0.1, 0.3))), R('longer by a thousandth', 'each size', (x, z, ok) => one(box(12, 0, z, ok ? 12 : 12.001, 0.1, 0.3))),
      A('y as high as the ground goes', (x, z) => one(box(x, 0.05, z, 1, 0.1, 1))), R('y a thousandth above', 'not supported', (x, z, ok) => one(box(x, ok ? 0.05 : 0.051, z, 1, 0.1, 1))),
      A('just within the gap over a top', (x, z) => one(box(x, 0, z, 1, 1, 1), box(x, 1.149, z, 1, 0.3, 1))), R('just past it', 'not supported', (x, z, ok) => one(box(x, 0, z, 1, 1, 1), box(x, ok ? 1.149 : 1.151, z, 1, 0.3, 1))),
      A('at the very edge of the land', (x, z) => one(box(0.5, 0, z, 1, 0.1, 1))), R('over it by a hundredth', 'sticks out', (x, z, ok) => one(box(ok ? 0.5 : 0.49, 0, z, 1, 0.1, 1))),
      R('turned over it', 'sticks out', (x, z, ok) => one(box(0.6, 0, z, 1, 0.1, 1, 'wood', { rot: ok ? 0 : 45 }))), S('a place outside', 'outside the land', one(box(24.2, 0, 5, 0.1, 0.1, 0.1))),
    ],
    [...top('fiber'), ...top('clay'), ...top('wood'), ...top('glass'), ...top('stone'), A('iron, two pillars high, up to 16', (x, z) => one(box(x, 0, z, 0.3, 12, 0.3, 'iron'), box(x, 12, z, 0.3, 4, 0.3, 'iron'))), R('the second longer by a thousandth', 'too tall', (x, z, ok) => one(box(x, 0, z, 0.3, 12, 0.3, 'iron'), box(x, 12, z, 0.3, ok ? 4 : 4.001, 0.3, 'iron')))],
    [
      A('on the point of a cone', on('cone', 0)), R('beside it', 'not supported', (x, z, ok) => on('cone', ok ? 0 : 0.3)(x, z)), A('on a sphere', on('sphere', 0.1)), R('beside its top', 'not supported', (x, z, ok) => on('sphere', ok ? 0 : 0.35)(x, z)),
      R('beside the point of a pyramid', 'not supported', (x, z, ok) => on('pyramid', ok ? 0 : 0.4)(x, z)), A('on a cylinder, anywhere', on('cylinder', 0.4)),
      A('a colour, and a turn of ten rounds', (x, z) => one(box(x, 0, z, 1, 0.1, 1, 'wood', { color: '#ABcd09', rot: 3600 }))), R('no colour', 'colour', (x, z, ok) => one(box(x, 0, z, 1, 0.1, 1, 'wood', { color: ok ? '#ABcd09' : '#ABcd0g' }))),
      R('a turn past ten rounds', 'the turn', (x, z, ok) => one(box(x, 0, z, 1, 0.1, 1, 'wood', { rot: ok ? 0 : 3600.001 }))), A('a turn that rounds to none', (x, z) => one(box(x, 0, z, 1, 0.4, 0.4, 'wood', { rot: 359.9999 }))),
      S('no such shape', 'the shape', one({ ...box(5, 0, 5, 1, 1, 1), shape: 'tube' })), S('no such material', 'the material', one(box(5, 0, 5, 1, 1, 1, 'rope'))),
    ],
    [
      A('40 parts', flat(40)), S('41 parts', '1 to 40 parts', flat(41)(1, 1), own), S('no part', '1 to 40 parts', one()), S('over the stockpile', 'cover the stockpile', one(box(12, 0, 12, 1, 1, 1))), S('beside it, too near', 'cover the stockpile', one(box(14, 0, 12, 1.02, 1, 1))),
      S('on a node', 'on node', (p) => { const e = nodesOf(W, p).find((q) => q.type === 'rock'), O = plotOrigin(p); return one(box(e.x - O.x, 0, e.z - O.z, 0.5, 1, 0.5)); }),
      A('flat over the ground beside it', (x, z) => one(box(x, 0, z, 3, 0.2, 3))), A('a gate', (x, z) => one(box(x, 0, z, 2, 2, 0.3, 'wood', { gate: true }))), A('a wall turned by a thousandth of a degree', (x, z) => one(box(x, 0, z, 3, 1, 0.3, 'stone', { rot: 0.001 }))),
      S('no such unit', 'not one of your', { type: 'dismiss', id: 'u9' }), S('another land\'s unit', 'not one of your', (p) => ({ type: 'dismiss', id: of(W, L.find((q) => q !== p))[0].id })), S('no such node', 'no such node', { type: 'unplant', id: 'n9' }),
    ],
    [
      ...['workbench', 'crate', 'bed', 'spike_trap', 'well'].map((kind) => S(`one ${kind} too many`, 'the most it may', { type: 'station', kind, x: 3, z: 3, rot: 0 })), S('a sign away', '', { type: 'unstation', id: signs[0].id }),
      A('a sign of 80 characters', (x, z) => ({ type: 'station', kind: 'sign', x, z, rot: 90, text: 'é'.repeat(80) })), S('another away', '', { type: 'unstation', id: signs[1].id }), S('a sign of 81', '80 characters', { type: 'station', kind: 'sign', x: 3, z: 3, rot: 0, text: 'é'.repeat(81) }),
      S('a campfire with a text', 'only a sign', () => ({ type: 'station', kind: 'campfire', x: 3, z: 3, rot: 0, text: 'x' })), S('a sign turned by 45 degrees', 'turned by', { type: 'station', kind: 'sign', x: 3, z: 3, rot: 45 }), S('no such station there', 'no such station', { type: 'unstation', id: signs[0].id }),
    ],
    [
      S('a 25th node', 'nodes already', { type: 'plant', kind: 'tree', x: 5, z: 5 }), S('a bush away', '', (p) => ({ type: 'unplant', id: nodesOf(W, p).find((n) => n.type === 'bush').id })), A('a tree in its stead', (x, z) => ({ type: 'plant', kind: 'tree', x, z })),
      S('another away', '', (p) => ({ type: 'unplant', id: nodesOf(W, p).find((n) => n.type === 'reeds').id })), S('a tree too near a rock', 'too close', (p) => { const e = nodesOf(W, p).find((n) => n.type === 'rock'), O = plotOrigin(p), x = e.x - O.x; return { type: 'plant', kind: 'tree', x: Math.round((x > 12 ? x - 2 : x + 2) * 1000) / 1000, z: Math.round((e.z - O.z) * 1000) / 1000 }; }),
      S('a bush on the rim', 'half a unit', { type: 'plant', kind: 'bush', x: 0.499, z: 12 }), S('the pond, and no well', 'needs water', (p) => ({ type: 'unplant', id: nodesOf(W, p).find((n) => n.type === 'pond').id })), S('to plant a rock', 'a plant is', { type: 'plant', kind: 'rock', x: 5, z: 5 }, own),
      A('a well', (x, z) => ({ type: 'station', kind: 'well', x, z, rot: 0 })), S('the pond, for there is one', '', (p) => ({ type: 'unplant', id: nodesOf(W, p).find((n) => n.type === 'pond').id })), S('the last well', 'needs water', (p) => ({ type: 'unstation', id: W.plots[p].stations.find((s) => s.type === 'well').id })), S('no such station', 'a station is', { type: 'station', kind: 'moat', x: 5, z: 5, rot: 0 }),
    ],
    [
      S('a 13th unit', 'units already', { type: 'recruit', kind: 'animal', x: 12, z: 14 }), S('a dog sent away', '', (p) => ({ type: 'dismiss', id: of(W, p).find((u) => u.kind === 'animal').id })), S('a settler, and no bed', 'no free housing', { type: 'recruit', kind: 'settler', x: 12, z: 14 }), A('a dog again', (x, z) => ({ type: 'recruit', kind: 'animal', x, z })),
      S('two sent away', '', (p) => ({ type: 'dismiss', id: of(W, p).find((u) => u.kind === 'animal').id })), S('a ballista, and no goods for it', 'not enough goods', { type: 'recruit', kind: 'ballista', x: 12, z: 14.5 }), S('no such unit', 'a unit is', { type: 'recruit', kind: 'dragon', x: 12, z: 14 }), S('one outside', 'on the land', { type: 'recruit', kind: 'animal', x: 12, z: 24.5 }),
      S('a settler sent away', '', (p) => ({ type: 'dismiss', id: of(W, p).find((u) => u.kind === 'settler').id })), A('one for its place', (x, z) => ({ type: 'recruit', kind: 'settler', x, z })), S('one where a rock is', 'blocked', (p) => { const e = nodesOf(W, p).find((n) => n.type === 'rock'), O = plotOrigin(p); return { type: 'recruit', kind: 'animal', x: Math.round((e.x - O.x) * 1000) / 1000, z: Math.round((e.z - O.z) * 1000) / 1000 }; }), S('no such order', 'an order to build is', { type: 'burn' }, own),
    ],
    [
      // four stones of 1 unit each: 4 of stone, all there is
      A('for all the stock there is', (x, z) => one(...[0, 1, 2, 3].map((i) => box(x + i * 0.2, 0, z, 0.1, 0.1, 0.1, 'stone')))), R('for one more than there is', 'not enough goods', (x, z, ok) => one(box(x, 0, z, 0.1, 0.1, 0.1, 'stone'))), S('to give half back, of four ones', '', (p) => ({ type: 'remove', ids: W.plots[p].parts.map((q) => q.id) })),
      A('with that half', (x, z) => one(...[0, 1].map((i) => box(x + i * 0.2, 0, z, 0.1, 0.1, 0.1, 'stone')))), S('a bed, and nothing for it', 'not enough goods', { type: 'station', kind: 'bed', x: 3, z: 3, rot: 0 }), S('a tree, and nothing for it', 'not enough goods', (p) => ({ type: 'plant', kind: 'tree', ...clearOf(W, p) })),
    ],
    [R('with an empty stock', 'not enough goods', (x, z) => one(box(x, 0, z, 1, 1, 1)))],
    [
      S('60 parts away at once', '', (p) => ({ type: 'remove', ids: W.plots[p].parts.slice(0, 60).map((q) => q.id) })), S('61', '1 to 60 parts', (p) => ({ type: 'remove', ids: W.plots[p].parts.slice(0, 61).map((q) => q.id) }), own), S('none', '1 to 60 parts', { type: 'remove', ids: [] }),
      S('one that is gone', 'does not stand', { type: 'remove', ids: ['pt9'] }), A('the last goods used', (x, z) => one(box(x, 0.1, z, 0.3, 0.3, 0.3, 'plank'))),
    ],
  ];
  const asks = L.map((p, i) => [...(limits[i] || [])]);
  // by chance on the others, and after the queue of limits; the parts that stand by then are few, and what falls settles in its order
  const chance = (p) => {
    for (let i = 0; i < 200; i++) {
      const at = die.get(p), o = drawnOrder(W, p, at);
      if (!o) continue;
      if (o.type === 'recruit') { o.x = 2 + at(20001) / 1000; o.z = 2 + at(20001) / 1000; }
      if (orderTie(W, p, o) <= TIE) continue;
      return { say: 'by chance', order: o };
    }
    throw new Error('no order by chance');
  };
  for (const p of L.slice(limits.length)) stock(p, stockOf(18, { wood: 40, plank: 30, stone: 40 }));
  return played(w, ASKED_BLOCKS, (p) => { const f = asks[L.indexOf(p)].shift(); return f ? f(p) : chance(p); });
}
/** A place of land p's ground where a tree may be planted. */
function clearOf(W, p) {
  const O = plotOrigin(p), at = nodesOf(W, p).map((n) => [n.x - O.x, n.z - O.z]);
  for (let x = 1; x < 23; x += 0.5) for (let z = 1; z < 23; z += 0.5) if (Math.hypot(x - 12, z - 12) > 3 && at.every(([a, b]) => Math.hypot(a - x, b - z) > 3.5) && W.plots[p].parts.every((q) => Math.hypot(q.x - x, q.z - z) > 3)) return { x, z };
  throw new Error('no clear place on land ' + p);
}

/** Two lands of a floor or a tower on one pillar, their neighbours' settlers with crossbows beside it. */
function hung(name, blocks) {
  const w = gameWorld(5, 24, { stock: stockOf(9000) }), W = w.world, sides = [], pairs = [[6, 5], [18, 17]], how = ['turns', 'alone'];
  const slabs = []; for (let i = 0; i < 21; i++) for (let j = 0; j < 21; j++) slabs.push([1.4 + i, 1.4 + j]);
  slabs.sort((a, b) => Math.hypot(a[0] - 4.4, a[1] - 4.4) - Math.hypot(b[0] - 4.4, b[1] - 4.4));
  // the tower stands on a pillar too, for what is under 0.25 stops no bolt and the slab above would
  const parts = name === 'floor' ? [box(4.4, 0, 4.4, 0.5, 3, 0.5, 'iron'), ...slabs.map(([x, z]) => box(x, 3, z, 1.1, 0.1, 1.1, 'plank'))] : [box(4.4, 0, 4.4, 0.5, 2.5, 0.5, 'iron'), ...Array.from({ length: 135 }, (_, i) => box(4.4, +(2.5 + i * 0.1).toFixed(1), 4.4, 1, 0.1, 1, 'iron'))];
  const hut = [box(18, 0, 17, 0.3, 2, 0.3), box(18, 0, 19, 0.3, 2, 0.3), box(18, 2, 18, 0.6, 0.2, 2.6, 'plank')];
  for (const [V, A] of pairs) {
    for (const p of [V, A]) for (const n of nodesOf(W, p)) if (n.type !== 'pond') W.nodes.delete(n.id);
    const O = plotOrigin(V);
    of(W, V).forEach((u, i) => { u.x = O.x + 20 + 0.7 * i; u.z = O.z + 21.5; });
    of(W, A).forEach((u, i) => { u.x = O.x + 4.4 - 9.5; u.z = O.z + 3.4 + i; u.weapon = 'crossbow'; });
  }
  // nothing of nobody's stands in the line of fire
  for (const n of [...W.nodes.values()]) if (pairs.some(([V]) => { const O = plotOrigin(V); return n.x > O.x - 12 && n.x < O.x && n.z > O.z && n.z < O.z + 9; })) W.nodes.delete(n.id);
  W._rebuildNodeNav();
  for (const [i, [V, A]] of pairs.entries()) {
    const who = W.plots[V].ownerId; W.placeParts(who, hut); for (let k = 0; k < parts.length; k += 200) W.placeParts(who, parts.slice(k, k + 200));
    const foot = W.plots[V].parts[hut.length]; foot.hp = 30;
    sides.push({ V, A, foot: foot.id, how: how[i] });
  }
  for (const u of W.units.values()) for (const k of Object.keys(u.needs)) u.needs[k] = 100;
  const setup = heldBy(setupIn(W, w.owners), pairs.flat());
  for (const s of sides) { const plot = W.plots[s.V]; W._damagePart(s.V, plot.parts.find((q) => q.id === s.foot), 1e9, s.A); s.stands = plot.parts.map((q) => q.id).sort(); s.grid = landOf(W, s.V, {}).grid; }
  return { setup, sides, blocks };
}

/** A village of 600 parts on land V, and three settlers of each of three neighbours, with crossbows, at its edge. */
function siege() {
  const w = gameWorld(5, 24, { stock: stockOf(9000) }), W = w.world, V = 6, foes = [5, 7, 11], O = plotOrigin(V), who = W.plots[V].ownerId, at = dice(1);
  for (const p of [V, ...foes]) for (const n of nodesOf(W, p)) if (n.type !== 'pond') W.nodes.delete(n.id);
  W._rebuildNodeNav();
  const all = Object.values(DESIGNS);
  for (let i = 0; i < 30000 && W.plots[V].parts.length < 600; i++) { const d = all[at(4)](2 + at(20001) / 1000, 2 + at(20001) / 1000).slice(0, 600 - W.plots[V].parts.length); try { W.placeParts(who, d); } catch { /* no room there */ } }
  const spots = { 5: (i) => [O.x - 3, O.z + 6 + 5 * i], 7: (i) => [O.x + 27, O.z + 6 + 5 * i], 11: (i) => [O.x + 6 + 5 * i, O.z + 27] };
  for (const p of foes) of(W, p).forEach((u, i) => { [u.x, u.z] = spots[p](i); u.weapon = 'crossbow'; });
  for (const u of W.units.values()) for (const k of Object.keys(u.needs)) u.needs[k] = 100;
  const flat = (k) => Array.from({ length: 40 }, (_, i) => box(1 + (i % 10) * 0.6 + (k % 3) * 7, 0, 1 + Math.floor(i / 10) * 0.6 + Math.floor(k / 3) * 7, 0.5, 0.1, 0.5, 'plank'));
  return { setup: heldBy(setupIn(W, w.owners), [V, ...foes]), V, foes, parts: W.plots[V].parts.length, flats: Array.from({ length: 9 }, (_, k) => ({ type: 'place', parts: flat(k) })) };
}

export function buildingInputs() {
  const w = gameWorld(5, 1, { stock: stockOf(60) });
  return {
    texts: { build: text('build'), claims: text('claims'), land: text('land'), market: text('market'), plans: text('plans'), wild: text('wild'), works: text('works'), world: text('world') }, grow: { bush: countDown(SAPLING_S), tree: countDown(SAPLING_S) },
    work: work(), asked: asked(), floor: hung('floor', 230), tower: hung('tower', 130), siege: siege(), lone: setupIn(w.world, w.owners),
  };
}
