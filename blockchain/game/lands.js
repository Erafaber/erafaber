// The loader of the lands (blockchain/game/README.md, "A land as a program"): chain.world and chain.land as a genesis lists them,
// what a World's setup is as chain.world's calls, and a bench that runs lands in the box as the chain runs a call of a copy
// (messages.js hostOf: the same options). Plain ES module, the same in Node and in a browser; it imports nothing from the game
// (sim/) and nothing of it is imported by blockchain/src.
//
//   const g = new Lands({land, world})     the texts of land.era and world.era
//   g.setup(input, {ticks})                the World of situations.mjs setupOf: written, sealed, every land begun
//   g.turn(plot, {fuel}, who)              a land's turn at the bench's block: {ending, fuel, ms, result, reads, writes, ...}
//   g.tick()                               a block: every land's turn (what game-lockstep.js asks of a World)
//   g.order(plot, units, order, who)  g.craft(plot, recipe, times, who)  g.equip(plot, unit, weapon, who)   points in world coordinates
//   g.units(), g.stock(p), g.stations(p), g.nodes(), g.loot()   what the lands hold, as row 9's reader (load.js) gives it
import { run, compile, ENDING, LIMITS_V2 } from '../src/box.js';
import { StateStore } from '../src/state-store.js';
import { canon, parseCanon } from '../src/canon.js';
import { sha256 } from '../src/sha256.js';
import { setupSteps, frameOf } from './load.js';

export const ERA = 6;
export const WORLD_NAME = 'world', LANDS_NAME = 'land';
export const WORLD = 'chain.' + WORLD_NAME, LAND = 'chain.' + LANDS_NAME;
/** What the programs may touch: chain.world its own keys; a land its own, and it reads chain.world's. */
export const WORLD_REACH = Object.freeze({ read: ['{self}/*'], write: ['{self}/*'] });
export const LAND_REACH = Object.freeze({ read: ['chain.world/*', '{self}/*'], write: ['{self}/*'] });
/** What a turn may use when its caller says nothing (land.era budget). */
export const TURN_FUEL = 365000;
/** The participant of a plot in the box (a chain gives each land a key of its own). */
export const holderOf = (plot) => sha256('erafaber land ' + plot);

/**
 * Parts (load.js `pa`) shared among calls of chain.world's build, one at least, so that each fits in a program's 500,000 fuel of a block: with
 * 600 parts kept a call reads and writes for about 230,000, and marking a cell of the walk grid under a part's bounds is at most 75 more.
 */
export function buildCalls(parts, num, { most = 60, cells = 2500 } = {}) {
  const calls = [[]];
  let used = 0;
  for (const p of parts) {
    const side = (Math.sqrt(p[3] ** 2 + p[4] ** 2) + 2 * num.nav.inflate) / num.nav.cell + 1, area = side * side, last = calls[calls.length - 1];
    if (last.length > 0 && (last.length >= most || used + area > cells)) { calls.push([p]); used = area; } else { last.push(p); used += area; }
  }
  return calls;
}

/**
 * The World of situations.mjs setupOf as chain.world's calls, in order: [[entry, input], ...]. owner(plot): its participant; ticks: the most
 * ticks of a turn. A land's buildings go in as many calls as buildCalls says.
 */
export function worldSteps(input, { owner = holderOf, ticks = 10 } = {}) {
  const { regions } = setupSteps(input), num = input.num, steps = [['setup', { num, t: input.tick, ticks }]];
  for (const r of regions) {
    if (r.o === '') continue;
    steps.push(['land', {
      owner: owner(r.r), plot: r.r, stockpile: r.sp, stock: r.stock,
      units: r.units.map((u) => [u[0], u[1], u[2], u[4], u[5], u[7], u[8], u[9], u[10]]),
      nodes: r.nodes.map((n) => [n[0], n[1], n[2], n[3], n[4], n[5], n[6], n[7] === r.r, n[8]]),
      water: r.wn.filter((w) => w[3] < 0 || w[3] === num.world.crater || w[3] === r.r).map((w) => [w[1], w[2], w[3] === r.r]).sort((a, b) => b[2] - a[2]),
      shapes: r.shapes,
    }]);
    for (const pl of r.plots) {
      const own = pl.p === r.r;
      buildCalls(pl.pa, num).forEach((parts, i) => steps.push(['build', { own, plot: r.r, parts, stations: i === 0 ? pl.st : [] }]));
    }
  }
  steps.push(['seal', {}]);
  return steps;
}

/** What lands hold, read from get(key) and pairs(): a bench's store or a node of a chain. owners: plot -> participant. */
export class LandsReader {
  constructor(num, get, owners) { this.num = num; this.get = get; this.owners = owners; }
  name(p) { return LAND + '.' + this.owners.get(p); }
  read(key) { const v = this.get(key); return v === undefined || v === null ? null : parseCanon(v); }
  own(p, k) { return this.read(this.name(p) + '/' + k); }
  /** A land's units as row 9's reader gives them (load.js): short names, places in world coordinates. */
  unitsOf(p) {
    const f = frameOf(this.num, p), at = (list) => list.map((v, i) => v + (i % 2 ? f.z : f.x));
    return this.own(p, 'units').map((u) => ({
      id: u.id, p, k: u.kind, x: u.x + f.x, z: u.z + f.z, hp: u.hp, nd: u.needs, cy: u.carry, s: u.state, w: u.weapon, ri: null, g: at(u.goal), pa: at(u.path),
      o: { t: u.order.type }, cr: u.care.kind ? { k: u.care.kind } : {},
    }));
  }
  units() { return new Map([...this.owners.keys()].flatMap((p) => this.unitsOf(p)).map((u) => [u.id, u])); }
  stock(p) { const s = this.own(p, 'stock'); return { c: s.room, s: s.goods }; }
  stations(p) { return this.own(p, 'stations'); }
  nodes() { return [...this.owners.keys()].flatMap((p) => Object.entries(this.own(p, 'nodes')).map(([i, n]) => ({ i, a: n.amount, m: n.max, rg: n.regrow }))); }
  loot() { return [...this.owners.keys()].flatMap((p) => (this.own(p, 'loot') || []).map((l) => ({ i: l.goods, x: l.x + frameOf(this.num, p).x, z: l.z + frameOf(this.num, p).z, until: l.until }))).sort((a, b) => a.until - b.until); }
}

export class Lands extends LandsReader {
  #programs; #table; #others = [];
  height = 1;
  constructor({ land, world }) {
    super(null, (k) => this.state.get(k), new Map());
    this.state = new StateStore();
    const made = (text, what) => { const c = compile(text, ERA); if (!c.ok) throw new Error(`${what} is refused: ${c.reason} ${c.text} (line ${c.line})`); return c.program; };
    this.#programs = { [LAND]: made(land, 'land.era'), [WORLD]: made(world, 'world.era') };
    this.#table = { [LAND]: { source: land, reach: LAND_REACH, owner: 'chain', era: ERA }, [WORLD]: { source: world, reach: WORLD_REACH, owner: 'chain', era: ERA } };
  }
  /** Another text for every land, from its next call: what a vote does. */
  replace(land) {
    const c = compile(land, ERA);
    if (!c.ok) throw new Error(`the lands' new text is refused: ${c.text} (line ${c.line})`);
    this.#programs[LAND] = c.program; this.#table[LAND] = { ...this.#table[LAND], source: land };
  }
  /** A call of `entry` of a program (a rule's own name, or a copy's), as the chain runs an order of `who`; its writes applied when it ends ok. */
  call(name, entry, input, who, fuel = LIMITS_V2.fuel) {
    const reads = { keys: 0, chars: 0 }, state = this.state, copy = name.startsWith(LAND + '.');
    const get = (k) => { const v = state.get(k); if (v !== undefined) { reads.keys++; reads.chars += k.length + v.length; } return v; };
    const text = canon(input), t0 = performance.now();
    const r = run(this.#programs[copy ? LAND : name], text, {
      version: ERA, fuel, shown: LIMITS_V2.fuel, memory: LIMITS_V2.memory, store: { get, scan: (p, a, n, b) => state.scan(p, a, n, b) }, reach: copy || name === LAND ? LAND_REACH : WORLD_REACH,
      programs: this.#table, signer: who, caller: who, owner: 'chain', name, own: name + '/', entry, hidden: '~', height: this.height,
    });
    const ms = performance.now() - t0;
    if (r.ending === ENDING.ok) state.apply(r.writes);
    return { ending: r.ending, reason: r.reason, text: r.text, line: r.line, fuel: r.fuel, memory: r.memory, ms, reads, writes: r.writes || [], result: r.result ? parseCanon(r.result) : null };
  }
  /** The World written, sealed and every land begun; the first call that does not end ok, or the last. */
  setup(input, { ticks = 1 } = {}) {
    this.num = input.num;
    let r;
    for (const [entry, x] of worldSteps(input, { ticks })) {
      if (entry === 'land') this.owners.set(x.plot, x.owner);
      r = this.call(WORLD, entry, x, 'maker');
      if (r.ending !== ENDING.ok) return r;
    }
    const mine = new Set(this.nodesGiven(input));
    this.#others = (input.rs || []).filter((n) => !mine.has(n[0])).map((n) => ({ i: n[0], a: n[5], m: n[6], rg: n[8] }));
    for (const p of this.owners.keys()) { r = this.turn(p); if (r.ending !== ENDING.ok) return r; }
    return r;
  }
  nodesGiven(input) { return worldSteps(input).filter(([e]) => e === 'land').flatMap(([, x]) => x.nodes.map((n) => n[0])); }
  /** The nodes of every land and those of ground no land holds, which nothing changes. */
  nodes() { return [...super.nodes(), ...this.#others]; }
  who(plot, who) { return who === undefined || who === 'land' + plot ? this.owners.get(plot) : who; }
  turn(plot, input = {}, who = undefined) { return this.call(this.name(plot), 'turn', input, this.who(plot, who)); }
  tick() {
    this.height++;
    const runs = [], ev = [];
    let ending = 0, text = '', line = 0;
    for (const p of this.owners.keys()) {
      const r = this.turn(p);
      if (r.ending !== 0) { ending = r.ending; text = r.text; line = r.line; break; }
      for (const d of r.result.dead) ev.push(['kill', d[1], null, d[2]]);
      runs.push({ ...r, rs: [p], f: TURN_FUEL, share: TURN_FUEL, ticks: r.result.ticks });
    }
    return { ending, text, line, runs, fuel: runs.reduce((n, x) => n + x.fuel, 0), result: { ok: Math.min(...runs.map((x) => x.ticks)), ev, miss: 0 } };
  }
  /** Points of an order in world coordinates, given to the land in its frame. */
  localOrder(plot, order) {
    if (order.type !== 'move' && order.type !== 'guard') return order;
    const f = frameOf(this.num, plot);
    return { ...order, x: order.x - f.x, z: order.z - f.z };
  }
  order(plot, units, order, who) { return this.call(this.name(plot), 'order', { order: this.localOrder(plot, order), units }, this.who(plot, who)); }
  craft(plot, recipe, times, who) { return this.call(this.name(plot), 'craft', { recipe, times }, this.who(plot, who)); }
  equip(plot, unit, weapon, who) { return this.call(this.name(plot), 'equip', { unit, weapon }, this.who(plot, who)); }
  /** The keys and values of a land under its name, sorted. */
  pairs(plot) { const n = this.name(plot) + '/'; return [...this.state.pairs()].filter(([k]) => k.startsWith(n)).map(([k, v]) => [k.slice(n.length), v]).sort((a, b) => (a[0] < b[0] ? -1 : 1)); }
}
