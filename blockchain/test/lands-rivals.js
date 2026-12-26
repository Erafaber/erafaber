// What the tests of units of several lands at one node share (blockchain/CONTRACT.md row 9e2): a match, the same units at the same node in the real game and in the lands,
// and what each land had of it in both.
import { crowd, eraOrder, keeperOf, setupOf } from '../game/situations.mjs';
import { Lands, WILD, holderOf } from '../game/lands.js';
import { abroadInput, aroundOf, heldBy, NodeCount } from './lands-grounds.js';
import { TEXTS } from './lands-war.js';

/** abroadInput(n) of 24 lands, all abroad, with the units two by two at one node, of two lands, wherever a node's plot has two: {setup, orders, rivals: how many units stand so}. few: abroadInput's. */
export function pairedInput(n, few = null) {
  const { setup, orders } = abroadInput(n, { at: aroundOf, few }), at = new Map(setup.rs.map((r) => [r[0], r])), done = new Set(), place = new Map();
  for (const a of orders) {
    const [u] = a.units, b = done.has(u) ? null : orders.find((o) => !done.has(o.units[0]) && o.plot !== a.plot && o.order.plotId === a.order.plotId);
    if (!b) continue;
    done.add(u); done.add(b.units[0]);
    b.order = { ...b.order, nodeId: a.order.nodeId };
    const r = at.get(a.order.nodeId);
    place.set(b.units[0], [r[3] - 13000, r[4]]);
  }
  return { setup: { ...setup, units: setup.units.map((u) => (place.has(u[0]) ? [...u.slice(0, 4), ...place.get(u[0]), ...u.slice(6)] : u)) }, orders, rivals: done.size };
}

/**
 * What units dug on others' ground, asked for and were granted, looked at after the turns of every block: next() -> what is wrong. An ask is granted once, no more than it was for, and within twenty
 * blocks; a unit has one claim a node and one not asked for, its last; what it holds and dug is never more than a load; and a claim asked for stays with its unit till its message was heard,
 * the twenty blocks are over or the unit is dead: an answer to another ask does not end it. seen: {granted, wild: of chain.wild, several: units seen with two asks out, keepers: with asks at two keepers, nobody: one of them chain.wild}.
 */
export class Claims {
  asks = new Map(); rows = new Set(); had = new Map(); seen = { granted: 0, wild: 0, several: 0, keepers: 0, nobody: 0 };
  constructor(g) { this.g = g; }
  next() {
    const { g, seen } = this, bad = [], plots = [...g.owners.keys()].filter((p) => g.begun(p)), key = (unit, node, block) => [unit, node, block].join(' ');
    for (const m of g.applied) if (m.ending === 0) for (const e of m.value) if (e[0] === 7) { const a = this.asks.get(key(e[2], e[1], e[5])); if (a) a.heard = true; }
    for (let p = 0; p < g.num.world.plots; p++) for (const q of plots) for (const [h, unit, bag, , , node] of (g.begun(p) ? g.own(p, 'owed/' + q) : g.read(`${WILD}/${p}/owed/${q}`)) || []) {
      const row = [p, q, h, unit, node].join(' '), n = Object.values(bag).reduce((a, v) => a + v, 0);
      if (node === undefined || this.rows.has(row)) continue;
      this.rows.add(row); seen.granted++; if (!g.begun(p)) seen.wild++;
      const of = [...this.asks.values()].filter((a) => a.unit === unit && a.node === node && a.plot === p && a.block < h && a.block >= h - 20).at(-1);
      if (!of || of.paid || n > of.n) bad.push(`${row}: granted ${n} for ${JSON.stringify(of)}`); else of.paid = true;
    }
    for (const m of g.waiting) if (m.block === g.height) for (const e of JSON.parse(m.value)) if (e[0] === 7 && !this.asks.has(key(e[2], e[1], e[5]))) this.asks.set(key(e[2], e[1], e[5]), { unit: e[2], node: e[1], n: e[3], block: e[5], plot: e[6], paid: false, heard: false });
    const now = new Map();
    for (const p of plots) for (const u of g.own(p, 'units')) {
      const load = Object.values(u.carry).reduce((n, v) => n + v, 0), dug = u.dug.reduce((n, d) => n + d[2], 0), out = u.dug.filter((d) => d[3] > 0), at = new Set(out.map((d) => d[0]));
      if (load + dug > g.num.units[u.kind].carry) bad.push(`${u.id} holds ${load} and dug ${dug}`);
      if (new Set(u.dug.map((d) => d[1])).size !== u.dug.length || u.dug.slice(0, -1).some((d) => d[3] === 0)) bad.push(`${u.id}: ${JSON.stringify(u.dug)}`);
      if (out.length > 1) seen.several++; if (at.size > 1) { seen.keepers++; if ([...at].some((q) => !g.owners.has(q))) seen.nobody++; }
      now.set(u.id, out);
      for (const [plot, node, n, block] of this.had.get(u.id) || []) if (!out.some((d) => d[1] === node && d[3] === block)) {
        const a = this.asks.get(key(u.id, node, block));
        if (u.hp[0] > 0 && a && !a.heard && g.height - block <= 20) bad.push(`${u.id}: its ask for ${n} of ${node} (plot ${plot}, block ${block}) is gone and was not heard`);
      }
    }
    this.had = now;
    return bad;
  }
}

/** The blocks that pass before the first order: a land looks round it once, and then sees who comes. */
const QUIET = 5;

/**
 * keeper: the plot whose ground the node is on (12: nobody's); wild: nobody holds that plot, so chain.wild keeps the node; strip: the node is in the wild that the keeper's land keeps; kind, amount, max, seed: which of its nodes; sides: [{plot, n: settlers, at: the tick of their order, tools}],
 * who stand round the node; blocks of T ticks; flip: the first two lands have each other's names; start: the height it begins at, which the draw goes by; more: also every other node
 * of the kind (absent, they are empty); food: what every stock has of it at the start of each block, for a long match (a full stock takes no more); fate: what becomes of each message (Lands.fate); each(g, W, block, node's id) after every block; turn(p, block, g): does land p take its turn? (absent, always).
 * -> {game, land: {plot: items it had of the node}, left, gameLeft, asks: messages' asks, late: turns of fewer ticks, fuel: of all turns, short, bad: what no node may do, g, W}
 */
export function match({ keeper, kind, amount, max = null, seed = 0, sides, blocks = 30, T = 10, flip = false, start = 1, texts = TEXTS, more = false, food = null, fate = null, each = null, turn = null, game = true, wild = false, strip = false }) {
  const s = crowd(12, { work: true }), W = s.world, plots = [...new Set([keeper, ...sides.map((x) => x.plot)])].filter((p) => p !== 12 && !(wild && p === keeper)).sort((a, b) => a - b);
  const node = [...W.nodes.values()].filter((n) => n.type === kind && (strip ? n.plotId === null && keeperOf(n) === keeper : n.plotId === keeper))[seed], player = (p) => [...W.players.values()].find((q) => q.plotId === p);
  if (!more) for (const n of W.nodes.values()) if (n.type === kind && n.id !== node.id) { n.amount = 0; W.regrow.set(n.id, 2000); }
  node.amount = amount; if (max) node.max = max;
  const units = [...W.units.values()], ids = new Map(), many = sides.reduce((n, x) => n + x.n, 0);
  for (const u of units) { u.weapon = null; for (const n of Object.keys(u.needs)) u.needs[n] = 100; if (!plots.includes(u.plotId)) W.units.delete(u.id); }
  let k = 0;
  for (const x of sides) {
    const stock = player(x.plot).stock, mine = units.filter((u) => u.plotId === x.plot).slice(0, x.n);
    if (mine.length !== x.n) throw new Error(`land ${x.plot} has ${mine.length} settlers, not ${x.n}`);
    delete stock.stone_tools; delete stock.iron_tools; stock[x.tools || 'iron_tools'] = 1;
    ids.set(x, mine.map((u) => u.id));
    for (const u of mine) { const a = (2 * Math.PI * k++) / many; u.x = Math.round((node.x + 1.3 * Math.cos(a)) * 100) / 100; u.z = Math.round((node.z + 1.3 * Math.sin(a)) * 100) / 100; u.carry = {}; }
  }
  const g = new Lands(texts), name = new Map(flip ? [[sides[0].plot, sides[1].plot], [sides[1].plot, sides[0].plot]] : []);
  const r = g.setup(heldBy(setupOf(W, s.owners, 1, undefined, { work: true }), plots), { ticks: T, owner: (p) => holderOf(name.get(p) ?? p) });
  if (r.ending !== 0) throw new Error(r.text);
  g.begunAt(start); g.fate = fate;
  const orders = sides.map((x) => ({ at: QUIET * T + (x.at || 0), plot: x.plot, units: ids.get(x), order: { type: 'gather', nodeId: node.id } }));
  const good = g.num.nt[kind].g, none = () => Object.fromEntries(sides.map((x) => [x.plot, 0])), out = { game: none(), land: none(), asks: 0, late: 0, fuel: 0, bad: [], node: node.id, g, W };
  const count = new NodeCount(g);
  for (let t = 0; t < (QUIET + blocks) * T; t += T) {
    if (food !== null) for (const p of plots) { player(p).stock.food = food; const o = g.own(p, 'stock'); g.put(p, 'stock', { ...o, goods: { ...o.goods, food } }); }
    for (let j = t; j < t + T; j++) {
      for (const o of orders) if (o.at === j) { W.orderUnits(W.plots[o.plot].ownerId, o.units, o.order); const q = g.order(o.plot, o.units, eraOrder(o.order, W)); if (q.ending !== 0) throw new Error(q.text); }
      if (!game) continue;
      const had = new Map([...W.units.values()].map((u) => [u.id, u.carry[good] || 0]));
      W.tick(1);
      for (const u of W.units.values()) { const n = (u.carry[good] || 0) - (had.get(u.id) || 0); if (n > 0) out.game[u.plotId] += n; }
    }
    g.block();
    for (const m of g.applied) { if (m.ending !== 0) out.bad.push(`a message ends ${m.ending} ${m.text}`); out.asks += m.value.filter((e) => e[0] === 7).length; }
    for (const p of plots) { if (turn && !turn(p, t / T - QUIET, g)) continue; const q = g.turn(p); if (q.ending !== 0) throw new Error(`${p}: ${q.text} line ${q.line}`); out.fuel += q.fuel; if (q.result.ticks < T) out.late++; }
    // what the keepers granted in this block, and what a keeper's own units took of its nodes: the rest of what the nodes gave
    const { given, bad } = count.next();
    let rest = given[good] || 0;
    for (const x of sides) for (const q of more ? Array.from({ length: g.num.world.plots }, (_, i) => i) : [keeper]) {
      for (const o of (g.owners.has(q) ? g.own(q, 'owed/' + x.plot) : g.read(`${WILD}/${q}/owed/${x.plot}`)) || []) if (o[0] === g.height) { out.land[x.plot] += o[2][good] || 0; rest -= o[2][good] || 0; }
    }
    if (rest !== 0) { if (sides.some((x) => x.plot === keeper) && rest > 0) out.land[keeper] += rest; else out.bad.push(`block ${t / T}: ${rest} ${good} of nobody's`); }
    out.bad.push(...bad);
    if (each) each(g, W, t / T - QUIET, node.id);
  }
  out.left = g.kept(keeper)[node.id].amount; out.gameLeft = node.amount;
  return out;
}
