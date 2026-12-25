// What the tests of units that gather beyond their land share (blockchain/CONTRACT.md row 9e): a situation of game/situations.mjs GROUND in the real game with the
// lands beside it, what each unit brought home and when, and the count of all goods with what every node gave.
import { groundSituation, setupOf, eraOrder } from '../game/situations.mjs';
import { Lands } from '../game/lands.js';
import { regionOf } from '../game/load.js';
import { toD } from '../game/numbers.mjs';
import { TEXTS, crowdInput } from './lands-war.js';

/** Blocks without a turn after which the lands of `grounds` are in truce. */
export const TRUCE = 3;
const clean = (bag) => Object.fromEntries(Object.entries(bag).filter(([, v]) => v > 0).sort());
const J = JSON.stringify;

/** The input of a World where only the plots `some` are held, from the setup of one where all are. */
export const heldBy = (x, some) => ({ ...x, owners: x.owners.map((o, p) => (some.includes(p) ? o || 'land' + p : '')), units: x.units.filter((u) => some.includes(u[3])) });

/**
 * A situation in the game and in lands that do T ticks a block: {brought: {unit: [game's, lands'] each [[goods, tick], ...]}, asks: {unit: [the ticks at which its land asked for what it
 * dug]}, died: [game's, lands'], stock: {plot: [game's, lands']}, nodes: [[id, game's amount, lands']] that differ, late: turns of fewer ticks, g, W, s}. each(g, r): what a test looks at after
 * every block; fate: what becomes of each message (Lands.fate).
 */
export function grounds(name, T, { texts = TEXTS, each = null, fate = null, moreFor = 0 } = {}) {
  const s = groundSituation(name), W = s.world, g = new Lands(texts), out = { asks: {}, brought: {}, died: [[], []], late: 0, g, W, s };
  const su = g.setup(heldBy(setupOf(W, s.owners, 1, undefined, { work: true }), s.lands), { ticks: T, lands: { truce: TRUCE } });
  if (su.ending !== 0) throw new Error(su.text);
  g.begunAt(g.height);
  g.fate = fate;
  const held = [new Map(), new Map()], mine = (u) => s.lands.includes(u.plotId);
  const look = (side, id, carry, t) => { const was = held[side].get(id) || {}, now = clean(carry); if (Object.keys(was).length && !Object.keys(now).length) (out.brought[id] ||= [[], []])[side].push([was, t]); held[side].set(id, now); };
  for (let t = 0; t < s.ticks + moreFor * T; t += T) {
    const away = s.truce && t >= s.truce.from ? s.truce.plot : -1;
    for (let k = t; k < t + T; k++) {
      for (const o of s.orders(W, k)) {
        W.orderUnits(W.plots[o.plot].ownerId, o.units, o.order);
        const r = g.order(o.plot, o.units, eraOrder(o.order, W));
        if (r.ending !== 0) throw new Error(`${name}: ${r.text}`);
      }
      // the game's truce begins when the lands' does: the last turn was that of the block before `from`
      if (s.truce && k === s.truce.from + (TRUCE - 1) * T) { const p = W.players.get(W.plots[s.truce.plot].ownerId); W.setOnline(p.id, false); p.offlineAt = -1e6; }
      W.tick(1);
      const alive = new Set();
      for (const u of W.units.values()) if (mine(u)) { alive.add(u.id); look(0, u.id, u.carry, k + 1); }
      for (const id of [...held[0].keys()]) if (!alive.has(id)) { held[0].delete(id); out.died[0].push([id, k + 1]); }
    }
    g.block();
    for (const p of s.lands) {
      if (p === away) continue;
      const r = g.turn(p);
      if (r.ending !== 0) throw new Error(`${name} tick ${t}: ${r.text} (line ${r.line})`);
      if (r.result.ticks < T) out.late++;
    }
    for (const m of g.waiting) for (const e of JSON.parse(m.value)) if (e[0] === 7 && m.block === g.height) (out.asks[e[2]] ||= []).push(t + T);
    const now = new Map(s.lands.flatMap((p) => g.own(p, 'units')).map((u) => [u.id, u]));
    for (const u of now.values()) look(1, u.id, u.carry, t + T);
    for (const id of [...held[1].keys()]) if (!now.has(id)) { held[1].delete(id); out.died[1].push([id, t + T]); }
    if (each) each(g, out);
  }
  out.stock = Object.fromEntries(s.lands.map((p) => [p, [clean([...W.players.values()].find((x) => x.plotId === p).stock), clean(g.stock(p).s)]]));
  const kept = new Map(g.nodes().map((n) => [n.i, n.a]));
  out.nodes = [...W.nodes.values()].filter((n) => kept.get(n.id) !== n.amount).map((n) => [n.id, n.amount, kept.get(n.id)]);
  return out;
}

/** Every node of the World as its keeper has it: id -> {amount, max, kind, own, by, regrow, plot: its keeper's}. */
export function nodesOf(g) {
  const out = new Map();
  for (let p = 0; p < g.num.world.plots; p++) for (const [id, n] of Object.entries(g.kept(p) || {})) { if (out.has(id)) throw new Error('two keepers of ' + id); out.set(id, { ...n, plot: p }); }
  return out;
}

/**
 * The count of what nodes give, block after block: next(blocks a node needs to grow) -> {given: goods taken from nodes since the last call, bad: what no node may do}. A node that was
 * empty and has goods grew, whole, not before its time; what else it lost, it gave. changed: the ids an owner's order took away (what they held is gone with them) or planted.
 */
export class NodeCount {
  constructor(g) { this.g = g; this.was = nodesOf(g); this.empty = new Map([...this.was].filter(([, n]) => n.amount === 0).map(([id]) => [id, null])); this.grown = 0; this.taken = {}; }
  next(changed = new Set()) {
    const { g } = this, now = nodesOf(g), given = {}, bad = [];
    for (const id of this.was.keys()) if (!now.has(id)) { if (!changed.has(id)) bad.push(id + ' is gone'); this.empty.delete(id); }
    for (const [id, n] of now) {
      if (!this.was.has(id)) { if (!changed.has(id)) bad.push(id + ' is new'); if (n.amount > 0) bad.push(id + ' was planted with goods'); this.empty.set(id, g.height); continue; }
      const o = this.was.get(id), good = g.num.nt[n.kind].g;
      if (!Number.isInteger(n.amount) || n.amount < 0 || n.amount > n.max) bad.push(`${id} holds ${n.amount} of ${n.max}`);
      let had = o.amount;
      // grown and emptied between two looks: it grows again at another time
      const again = n.amount === 0 && o.amount === 0 && (n.regrow !== o.regrow || n.by !== o.by);
      if (n.amount > o.amount || again) {
        const since = this.empty.get(id), least = Math.floor((g.num.nt[n.kind].rg - 1) / 10);
        if (o.amount > 0) bad.push(id + ' grew before it was empty');
        else if (since != null && g.height - since < least) bad.push(`${id} grew after ${g.height - since} blocks of ${least}`);
        had = n.max; this.grown++;
      }
      if (n.amount === 0 && had > 0) this.empty.set(id, g.height);
      if (had > n.amount && good) given[good] = (given[good] || 0) + had - n.amount;
    }
    this.was = now;
    for (const [k, v] of Object.entries(given)) this.taken[k] = (this.taken[k] || 0) + v;
    return { given, bad };
  }
}

/**
 * Lands of n settlers with all of them beside nodes of others: {setup: the World as chain.world's input, orders: [{plot, units, order}]}. some: the plots held; at(p, i): the plots
 * whose nodes settler i of land p may be sent to, the first that has one with goods left and nobody at it; few: at most so many items a node; kind: all at the first node of that kind there. All have iron tools and full needs.
 */
export function abroadInput(n, { some = null, at, few = null, weapon = 0, kind = null }) {
  const x = crowdInput(n, some), orders = [], taken = new Set(), place = new Map(), num = x.num;
  const held = Array.from({ length: num.world.plots }, (_, p) => p).filter((p) => x.owners[p] !== ''), rs = x.rs.map((r) => (few && r[5] > few ? [...r.slice(0, 5), few, ...r.slice(6)] : r));
  const near = (r) => regionOf(num, r[3], r[4]);
  for (const p of held) x.units.filter((u) => u[3] === p && u[2] === 'settler').forEach((u, i) => {
    let r;
    for (const q of at(p, i)) { r = rs.find((y) => near(y) === q && (kind ? y[2] === kind : !taken.has(y[0])) && y[5] > 0 && num.nt[y[2]].g); if (r) break; }
    if (!r) return;
    taken.add(r[0]); place.set(u[0], [r[3] + 13000, r[4]]);
    orders.push({ plot: p, units: [u[0]], order: { type: 'gather', nodeId: r[0], plotId: near(r) } });
  });
  const full = [toD(100), toD(100), toD(100)];
  const units = x.units.filter((u) => held.includes(u[3])).map((u) => { const v = [...u]; if (place.has(u[0])) [v[4], v[5]] = place.get(u[0]); if (u[2] === 'settler') { v[7] = weapon; v[9] = full; v[10] = {}; } return v; });
  return { setup: { ...x, rs, stock: x.stock.map((s, p) => (held.includes(p) ? { ...s, iron_tools: 1 } : s)), units }, orders };
}
/** `at` of abroadInput: the plots beside p, another first for each settler, the crater among them for those beside it. */
export const aroundOf = (p, i) => { const l = [p - 1, p + 1, p - 5, p + 5].filter((q) => q >= 0 && q < 25 && Math.abs((q % 5) - (p % 5)) <= 1); return [...l.slice(i % l.length), ...l]; };
