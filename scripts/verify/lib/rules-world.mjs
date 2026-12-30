// A World of the chain in memory for the scenarios of the rules (economy, production, building, combat, market): the programs in the box block after block (blockchain/test/lands-seat.js Table), and players who
// know of it only what a page and an AI are told.
//
//   const w = new RulesWorld({names, plots, seed, num, lands})   a World that made itself, in which each name claimed a land, on the plot given, and has begun it. num, lands: numbers of the World changed
//   w.run(seconds, done)     blocks, one a second, until done() is true -> did it become true?
//   w.away(p), w.back(p)     a player closes his page: nothing is signed for his land; he opens it again
//   p.ask(call)              a command of the page ({t: ...}) or a tool of the AI (tool(name, args)), with the blocks until its answer -> {ok, result, error}; p.must(call): the result, or the scenario stops
//   p.land(), p.shown        what get_land answers the AI now; what the messages alone made of the World at the page (blockchain/game/page.js Mirror)
//   p.goods(bag), p.stock(bag), p.clear()   by hand, where no player could: goods put to the stock; the stock as given; the land without its nodes
import { NODES, ORIGINS } from './rules-numbers.mjs';
import { claimNumbers, drawOf, newcomer } from '../../../blockchain/test/lands-claims.js';
import { LAND_NUMBERS, NUM, madeOf, seedOf } from '../../../blockchain/test/lands-terrain.js';
import { Table } from '../../../blockchain/test/lands-seat.js';
import { sha256 } from '../../../blockchain/src/sha256.js';

const copy = (v) => JSON.parse(JSON.stringify(v));
export const tool = (name, args = {}) => ({ args, tool: name });
export const order = (units, o) => tool('order_units', { order: o, unit_ids: units.map((u) => u.id ?? u) });
export const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
export const total = (bag) => Object.values(bag ?? {}).reduce((n, v) => n + v, 0);
export { LAND_NUMBERS, NUM };

/** Every message is held against the state at each block (Table.hear), or only taken, in the long plays: `fast`. */
class Quick extends Table {
  hear(s, what) { if (!this.fast) { super.hear(s, what); return; } const r = s.seat.heard(what, this.now); s.mirror.take(r.states).take(r.messages); this.answered(s, r.answers); }
}

class Player {
  constructor(w, name, i) { Object.assign(this, { name, seatAt: w.table.seats[i], w }); }
  get shown() { return this.seatAt.mirror; }
  get plot() { return this.seatAt.seat.page.plot; }
  get origin() { return ORIGINS[this.plot]; }
  /** The land as everybody sees it: {parts, stations, truce, era, ...}. */
  get ground() { return this.shown.plots[this.plot]; }
  get stockNow() { return this.shown.land.stock; }
  get id() { return this.seatAt.who; }
  units(kind = 'settler') { return [...this.shown.units.values()].filter((u) => u.plotId === this.plot && (kind === null || u.kind === kind)); }
  nodes(type = null) { return [...this.shown.nodes.values()].filter((n) => n.plotId === this.plot && (type === null || n.type === type)); }
  ask(call, most = 40) {
    const s = this.seatAt, id = this.w.table.call(s, copy(call)); for (let i = 0; i < most && s.asked.has(id); i++) this.w.table.block();
    return s.had.get(id) ?? { error: `no answer after ${most} s`, ok: false };
  }
  must(call) { const a = this.ask(call); if (!a.ok) throw new Error(`${JSON.stringify(call).slice(0, 200)} is refused: ${a.error}`); return a.result; }
  land(more = {}) { return this.must(tool('get_land', more)); }
  /** The page looks at the World anew: something was changed by hand. */
  look() { const { g } = this.w.table; for (const s of this.w.table.seats) if (!s.away) s.mirror.take(copy(s.seat.open({ genesis: 'g', hash: '', height: g.height }))); }
  stock(goods, room = this.w.g.own(this.plot, 'stock').room) { this.w.g.put(this.plot, 'stock', { goods, room }); this.look(); }
  goods(bag) { const goods = { ...this.w.g.own(this.plot, 'stock').goods }; for (const [k, n] of Object.entries(bag)) goods[k] = (goods[k] ?? 0) + n; this.stock(goods); }
  /** Every node goes by the player's own tool; the pond, which he may not take while the land has no well, is taken off the map by hand and its people still drink there. */
  clear() {
    for (const n of this.nodes()) if (!NODES[n.type].water) this.must(tool('remove_node', { node_id: n.id }));
    const { g } = this.w, left = Object.fromEntries(Object.entries(g.own(this.plot, 'nodes')).filter(([, n]) => !n.own)); g.put(this.plot, 'nodes', left); g.put(this.plot, 'land', { ...g.own(this.plot, 'land'), nodes: Object.keys(left).length }); this.look();
  }
}

export class RulesWorld {
  constructor({ names = ['Alice'], plots = null, seed = 7, num = NUM, lands = {}, fast = false } = {}) {
    const g = madeOf(seedOf(seed), { more: { lands: { ...LAND_NUMBERS, ...lands }, num } }), whos = names.map((_, i) => newcomer(40 + i)), T = this.table = new Quick(g, whos, { seed }); T.fast = fast;
    this.players = names.map((n, i) => new Player(this, n, i));
    // (the lot that scatters a land is a writer's signature on the chain: here it is of the seed)
    g.lot = (m) => { const lot = sha256(`lot ${seed} ${m.number}`); return plots === null ? lot : drawOf(g, plots[this.claims++], lot.slice(12)); };
    for (const p of this.players) p.must({ name: p.name, t: 'join' });
    if (!this.run(30, () => this.players.every((p) => p.plot !== null && g.begun(p.plot)))) throw new Error('the lands do not begin');
  }
  claims = 0;
  get g() { return this.table.g; }
  get now() { return this.g.height; }
  run(seconds, done = null) { for (let i = 0; i < seconds; i++) { if (done !== null && done()) return true; this.table.block(); } return done !== null && done(); }
  away(p) { p.seatAt.away = Infinity; }
  back(p) { p.seatAt.away = 0; p.shown.take(copy(p.seatAt.seat.open({ genesis: 'g', hash: '', height: this.now }))); }
}
export { claimNumbers };

/** A call that must be taken: its result, or undefined. */
export function taken(r, name, p, call) { const a = p.ask(call); r.ok(name, a.ok, a.error); return a.result; }
/** A call that must be refused, in words that say why. signed: the same as an order that the land's own key signs past the page, [entry, input] of its program: (g) => what the program answers; it must refuse too. */
export function refused(r, name, p, call, words, signed = null) {
  const a = p.ask(call), raw = signed === null ? null : signed(p.w.g), ok = !a.ok && words.test(a.error);
  r.ok(name, ok && (raw === null || raw.ending !== 0), { page: a.ok ? 'taken' : a.error, ...(raw === null ? {} : { program: raw.ending === 0 ? 'taken' : raw.text }) }); if (raw !== null && raw.ending === 0) p.look();
}
