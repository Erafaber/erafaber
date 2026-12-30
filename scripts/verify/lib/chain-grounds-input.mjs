// What chain-grounds.mjs gives lib/chain-grounds-probe.mjs, in Node and in Chromium's workers: plain data, built in Node from the
// old game's recordings (blockchain/test/tape.js, through blockchain/game/situations.mjs) and the programs' texts. No code of the game goes to a browser.
//
//   groundsInputs() -> {texts, before, wide, situations, crowd, vein, busy, rivals, pairs, bushes}
//   texts       the programs by name, each blockchain/game/<name>.era (LAND_TEXTS of lands-record.mjs)
//   before      the last three as commit BEFORE has them, the one before delivery chain-rivals (no land built then)
//   wide        {setup, orders: [{plot, units, order}]}: 24 lands of 3 settlers, all with iron tools and full needs, each beside a node of another keeper's
//   situations  {name: {lands, setup, ticks, orders, truce, brought, stock}}: a made situation of row 9e played in the real game, the plots `lands`
//               alone held in the setup. orders[tick]: [{plot, units, order}]; brought[unit]: [[goods, tick], ...], each load it put down;
//               stock[plot]: the goods at the last tick; truce: {plot, from: tick} or null: whose participant stops, and when
//   crowd       the setup of 24 lands of 3 settlers, every need full, iron tools in every stock
//   vein        {setup, orders}: as `wide`, every settler at one vein of the crater; every vein there holds two items for each of them
//   busy        the setup of the situation `busy`, 24 lands, whose trees and bushes grow again after REGROW ticks
//   rivals      {setup, matches: [{say, node, keeper, amount, good, sides: [{plot, at: the tick of its order, units, order, game: items it had}]}]}: settlers of two lands at
//               one node (MATCHES, all in one World), played in the real game; bushes: the same for BUSHES, two bushes that grow again
//   pairs       {setup, orders, pairs}: as `wide`, but two settlers of two lands at each node (`paired`)
//   grove       {setup, matches, before}: a keeper's grove and a visitor in it (`grove`)
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { NODES } from '../../../blockchain/game/rules.js';
import { groundSituation, situation, setupOf, eraOrder, crowd as crowdOf } from '../../../blockchain/game/situations.mjs';
import { regionOf } from '../../../blockchain/game/load.js';
import { toD } from '../../../blockchain/game/numbers.mjs';
import { crowdInput } from '../../../blockchain/test/lands-war.js';
import { abroadInput } from '../../../blockchain/test/lands-grounds.js';
import { pairedInput } from '../../../blockchain/test/lands-rivals.js';
import { TURN, TRUCE, RIVALS, GROVE, BUSHES as LONG } from './chain-grounds-probe.mjs';

/** The commit before delivery chain-rivals, whose lands today's are compared with. */
export const BEFORE = 'f483cd1';
const text = (name) => fs.readFileSync(new URL(`../../../blockchain/game/${name}.era`, import.meta.url), 'utf8');
/** The commit before delivery chain-fair: a keeper's units had more than a visitor's from node to node. */
const UNFAIR = 'cb770fe';
const was = (name, commit = BEFORE) => execFileSync('git', ['show', `${commit}:blockchain/game/${name}.era`], { cwd: new URL('../../..', import.meta.url), encoding: 'utf8' });
const REGROW = 151, FEW = 5;   // ticks; the most a node holds in `wide`
const clean = (bag) => Object.fromEntries(Object.entries(bag).filter(([, v]) => v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)));

/** A made situation played in the real game to its end, in truce as the lands are: TRUCE blocks after the participant's last turn. */
function played(name) {
  const s = groundSituation(name), W = s.world, all = setupOf(W, s.owners, 1, undefined, { work: true });
  const setup = { ...all, owners: all.owners.map((o, p) => (s.lands.includes(p) ? o : '')), units: all.units.filter((u) => s.lands.includes(u[3])) };
  const out = { lands: s.lands, setup, ticks: s.ticks, truce: s.truce || null, orders: {}, brought: {}, stock: {} }, held = new Map();
  for (let t = 0; t < s.ticks; t++) {
    const list = s.orders(W, t);
    if (list.length && t % TURN !== 0) throw new Error(`${name}: an order at tick ${t} is not at a block's border`);
    if (list.length) out.orders[t] = list.map((o) => ({ plot: o.plot, units: o.units, order: eraOrder(o.order, W) }));
    for (const o of list) W.orderUnits(W.plots[o.plot].ownerId, o.units, o.order);
    if (s.truce && t === s.truce.from + (TRUCE - 1) * TURN) { const p = W.players.get(W.plots[s.truce.plot].ownerId); W.setOnline(p.id, false); p.offlineAt = -1e6; }
    W.tick(1);
    for (const u of W.units.values()) if (s.lands.includes(u.plotId)) {
      const was = held.get(u.id) || {}, now = clean(u.carry);
      if (Object.keys(was).length && !Object.keys(now).length) (out.brought[u.id] ||= []).push([was, t + 1]);
      held.set(u.id, now);
    }
  }
  for (const p of s.lands) out.stock[p] = clean([...W.players.values()].find((x) => x.plotId === p).stock);
  return out;
}

/**
 * Every settler of `crowd` beside a node of its own that somebody else keeps, on a neighbour's side: the first of each land on another land's ground; of the
 * lands round the crater the second in the crater and the third in the wild nearest it, of the others on another's ground and in the wild another land keeps.
 */
function abroad(crowd) {
  const { crater } = crowd.num.world, at = (p) => [p % 5, Math.floor(p / 5)], beside = (p, q) => p !== q && at(p).every((v, i) => Math.abs(v - at(q)[i]) <= 1);
  const near = (r) => regionOf(crowd.num, r[3], r[4]), taken = new Set(), count = new Map(), orders = [];
  const units = crowd.units.map((u) => {
    const p = u[3], i = count.get(p) || 0, round = beside(p, crater);
    count.set(p, i + 1);
    const own = i < 2, nobody = round && i > 0;
    const r = crowd.rs.find((n) => { const q = near(n); return !taken.has(n[0]) && n[5] > 0 && crowd.num.nt[n[2]].g && beside(p, q) && (q === crater) === nobody && (n[7] === q) === own; });
    if (!r) throw new Error(`no node for settler ${i} of land ${p}`);
    taken.add(r[0]);
    orders.push({ plot: p, units: [u[0]], order: { type: 'gather', nodeId: r[0], plotId: near(r) } });
    const v = [...u];
    v[4] = r[3] + 13000; v[5] = r[4]; v[7] = 0;
    return v;
  });
  return { setup: { ...crowd, units, rs: crowd.rs.map((n) => (n[5] > FEW ? [...n.slice(0, 5), FEW, ...n.slice(6)] : n)) }, orders };
}

/**
 * The matches of delivery chain-rivals: settlers of `sides` round one node of `keeper`'s ground (held: a land has it, though none of its settlers digs there), in the
 * order they stand; at: the tick of their order. No two of one kind on one ground, so that nobody goes from one match to another.
 */
const MATCHES = {
  'two equal rivals at a node of nobody\'s ground': { keeper: 12, kind: 'gold_vein', amount: 6, sides: [{ plot: 7, n: 1 }, { plot: 13, n: 1 }] },
  'two equal rivals at a node of another land\'s': { keeper: 6, held: true, kind: 'tree', amount: 8, sides: [{ plot: 5, n: 1 }, { plot: 1, n: 1 }] },
  'the keeper and a visitor at the keeper\'s own': { keeper: 8, kind: 'tree', amount: 8, sides: [{ plot: 8, n: 1 }, { plot: 9, n: 1 }] },
  'one settler against three': { keeper: 12, kind: 'crystal_node', amount: 6, sides: [{ plot: 11, n: 1 }, { plot: 17, n: 3 }] },
  'one that comes 20 ticks later': { keeper: 16, held: true, kind: 'tree', amount: 8, sides: [{ plot: 15, n: 1 }, { plot: 21, n: 1, at: 20 }] },
  'one that comes 50 ticks later': { keeper: 12, kind: 'iron_vein', amount: 10, sides: [{ plot: 3, n: 1 }, { plot: 2, n: 1, at: 50 }] },
};
/** Bushes that grow again, the only two of the World with fruit. */
const BUSHES = {
  'nobody\'s bush': { keeper: 3, kind: 'bush', amount: 6, sides: [{ plot: 7, n: 1 }, { plot: 1, n: 1 }] },
  'the keeper\'s own bush': { keeper: 6, kind: 'bush', amount: 6, sides: [{ plot: 6, n: 1 }, { plot: 5, n: 1 }] },
};
/** 24 lands of 3 abroad, their settlers two by two, of two lands, at one node of 1 to 6 items: {setup, orders, pairs: [[node, items, its keeper's plot, [plot, unit], [plot, unit]], ...]}. */
function paired() {
  const { setup, orders } = pairedInput(3), by = new Map();
  for (const o of orders) { const at = o.order.nodeId; by.set(at, [...(by.get(at) || []), o]); }
  const two = [...by].filter(([, l]) => l.length === 2), items = new Map(two.map(([id], i) => [id, 1 + ((i * 5) % 6)])), place = new Map(setup.rs.map((r) => [r[0], r]));
  const rs = setup.rs.map((r) => (items.has(r[0]) ? [...r.slice(0, 5), Math.min(items.get(r[0]), r[6]), ...r.slice(6)] : r));
  return { setup: { ...setup, rs }, orders, pairs: two.map(([id, [a, b]]) => [id, Math.min(items.get(id), place.get(id)[6]), a.order.plotId, [a.plot, a.units[0]], [b.plot, b.units[0]]]) };
}
/** Of a crowd of the real game: only these matches' settlers, fresh and unarmed beside their nodes, and no other node of their kinds with anything left. -> [{say, node, good, sides: [{plot, at, units}]}] */
function matched(W, matches) {
  const units = [...W.units.values()], used = new Set(), kinds = new Set(Object.values(matches).map((m) => m.kind)), chosen = new Set();
  const out = Object.entries(matches).map(([say, m]) => {
    const node = [...W.nodes.values()].find((n) => n.type === m.kind && n.plotId === m.keeper);
    if (!node) throw new Error('no node for ' + say);
    chosen.add(node.id);
    node.amount = m.amount;
    node.max = Math.max(node.max, m.amount);
    let k = 0;
    const many = m.sides.reduce((a, s) => a + s.n, 0), sides = m.sides.map(({ plot, n, at = 0 }) => ({ plot, at, units: units.filter((u) => u.plotId === plot).slice(0, n).map((u) => {
      const a = (2 * Math.PI * k++) / many;
      Object.assign(u, { x: Math.round((node.x + 1.3 * Math.cos(a)) * 100) / 100, z: Math.round((node.z + 1.3 * Math.sin(a)) * 100) / 100 });
      used.add(u.id);
      return u.id;
    }) }));
    return { say, keeper: m.keeper, amount: m.amount, node: node.id, good: NODES[m.kind].gives, sides };
  });
  for (const n of W.nodes.values()) if (kinds.has(n.type) && !chosen.has(n.id)) { n.amount = 0; W.regrow.set(n.id, 2000); }
  for (const u of units) { if (!used.has(u.id)) { W.units.delete(u.id); continue; } u.weapon = null; u.carry = {}; for (const n of Object.keys(u.needs)) u.needs[n] = 100; }
  for (const p of W.players.values()) { delete p.stock.stone_tools; p.stock.iron_tools = 1; }
  return out;
}
/** Matches of the real game, all in one World, for `blocks` of TURN ticks, and the lands' input of the same beginning: {setup, matches: [{say, node, keeper, amount, good, sides: [{plot, at, units, order, game: items it had}]}]}. food: what every stock has of it at each block's start. */
function rivals(matches, blocks, food = null) {
  const { world: W, owners } = crowdOf(3, { work: true }), list = matched(W, matches), held = Object.values(matches).flatMap((m) => [...(m.held ? [m.keeper] : []), ...m.sides.map((s) => s.plot)]);
  const all = setupOf(W, owners, 1, undefined, { work: true }), hands = new Map();
  for (const m of list) for (const s of m.sides) { s.order = eraOrder({ type: 'gather', nodeId: m.node }, W); s.game = 0; }
  for (let t = 0; t < blocks * TURN; t++) {
    if (food !== null && t % TURN === 0) for (const p of W.players.values()) p.stock.food = food;
    for (const m of list) for (const s of m.sides) if (s.at === t) W.orderUnits(W.plots[s.plot].ownerId, s.units, { type: 'gather', nodeId: m.node });
    W.tick(1);
    // each item as it comes into a hand
    for (const m of list) for (const s of m.sides) for (const id of s.units) { const n = W.units.get(id).carry[m.good] || 0; s.game += Math.max(0, n - (hands.get(id) || 0)); hands.set(id, n); }
  }
  return { setup: { ...all, owners: all.owners.map((o, p) => (held.includes(p) ? o : '')) }, matches: list };
}

/**
 * GROVE's matches: the settlers of a keeper and of a visitor, n of each, turn about round one of the keeper's trees, every tree full, sent to it after GROVE.quiet blocks; played in the real game.
 * -> {setup, matches: [{n, start, trees: {node: items, where not setup's}, set: what else of setup is the match's own, sides: [{plot, units, order}], game: [items the keeper's took, the visitor's]}], before: the
 * programs as commit UNFAIR has them}
 */
function grove() {
  const matches = []; let base = null;
  for (const n of GROVE.sizes) for (const [keeper, visitor] of GROVE.places) for (const [start, seed] of GROVE.starts) {
    const { world: W, owners } = crowdOf(12, { work: true }), plots = [keeper, visitor], units = [...W.units.values()], player = (p) => W.players.get(W.plots[p].ownerId);
    const tree = [...W.nodes.values()].filter((e) => e.type === 'tree' && e.plotId === keeper)[seed];
    tree.amount = GROVE.amount;
    for (const u of units) { u.weapon = null; u.carry = {}; for (const k of Object.keys(u.needs)) u.needs[k] = 100; if (!plots.includes(u.plotId)) W.units.delete(u.id); }
    const sides = plots.map((plot, i) => ({ plot, units: units.filter((u) => u.plotId === plot).slice(0, n).map((u, j) => {
      const a = (2 * Math.PI * (i * n + j)) / (2 * n);
      Object.assign(u, { x: Math.round((tree.x + 1.3 * Math.cos(a)) * 100) / 100, z: Math.round((tree.z + 1.3 * Math.sin(a)) * 100) / 100 });
      return u.id;
    }) }));
    for (const p of plots) { const { stock } = player(p); delete stock.stone_tools; stock.iron_tools = 1; }
    const all = setupOf(W, owners, 1, undefined, { work: true }), { rs, owners: who, units: us, stock, ...rest } = all;
    base ||= { rs, rest: JSON.stringify(rest) };
    const trees = Object.fromEntries(rs.flatMap((r, i) => (r[5] === base.rs[i][5] ? [] : [[r[0], r[5]]])));
    if (JSON.stringify(rest) !== base.rest || rs.some((r, i) => JSON.stringify([r.slice(0, 5), r.slice(6)]) !== JSON.stringify([base.rs[i].slice(0, 5), base.rs[i].slice(6)]))) throw new Error('two matches of the grove differ in more than was thought');
    const game = [0, 0], order = eraOrder({ type: 'gather', nodeId: tree.id }, W), hands = () => plots.map((p) => new Map(units.filter((u) => u.plotId === p).map((u) => [u.id, u.carry.wood || 0])));
    for (let t = 0, was = hands(); t < (GROVE.quiet + GROVE.blocks) * TURN; t++) {
      if (t === GROVE.quiet * TURN) for (const s of sides) W.orderUnits(W.plots[s.plot].ownerId, s.units, { type: 'gather', nodeId: tree.id });
      W.tick(1);
      const now = hands();
      now.forEach((l, i) => { for (const [id, v] of l) game[i] += Math.max(0, v - was[i].get(id)); });
      was = now;
    }
    matches.push({ n, start, trees, set: { owners: who.map((o, p) => (plots.includes(p) ? o : '')), units: us, stock }, sides: sides.map((s) => ({ ...s, order })), game });
    base.setup ||= all;
  }
  return { setup: base.setup, matches, before: Object.fromEntries(['build', 'land', 'market', 'plans', 'wild', 'works', 'world'].map((k) => [k, was(k, UNFAIR)])) };
}

export function groundsInputs() {
  const s = situation('busy'), all = setupOf(s.world, s.owners, 1, undefined, { work: true }), full = [toD(100), toD(100), toD(100)], three = crowdInput(3);
  const crowd = { ...three, stock: three.stock.map((q) => ({ ...q, iron_tools: 1 })), units: three.units.map((u) => u.map((v, i) => (i === 9 ? full : i === 10 ? {} : v))) };
  const nt = Object.fromEntries(Object.entries(all.num.nt).map(([k, n]) => [k, n.rg > 0 ? { ...n, rg: REGROW } : n]));
  // two items for each settler: with fewer the lands, that see what the others dug, would not all ask
  const vein = abroadInput(3, { at: () => [12], kind: 'gold_vein' }), plenty = 2 * vein.orders.length;
  vein.setup.rs = vein.setup.rs.map((r) => (r[2] === 'gold_vein' ? [...r.slice(0, 5), plenty, plenty, ...r.slice(7)] : r));
  return {
    texts: { build: text('build'), claims: text('claims'), land: text('land'), market: text('market'), plans: text('plans'), wild: text('wild'), works: text('works'), world: text('world') },
    before: { land: was('land'), world: was('world'), wild: was('wild') },
    wide: abroad(crowd),
    situations: Object.fromEntries(['wilds', 'crater', 'last', 'truce'].map((name) => [name, played(name)])),
    crowd,
    vein,
    busy: { ...all, num: { ...all.num, nt } },
    rivals: rivals(MATCHES, RIVALS.blocks),
    bushes: rivals(BUSHES, LONG.blocks, LONG.food),
    pairs: paired(),
    grove: grove(),
  };
}
