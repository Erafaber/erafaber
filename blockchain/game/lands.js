// The loader of the lands (blockchain/game/README.md, "A land as a program"): chain.world, chain.land and chain.wild as a genesis lists them,
// what a World's setup is as calls of the first and the last, and a bench that runs lands in the box as the chain runs a call of a copy
// (messages.js hostOf: the same options). Plain ES module, the same in Node and in a browser; it imports nothing from the game
// (sim/) and nothing of it is imported by blockchain/src.
//
//   const g = new Lands({land, world, wild, build})   the texts of land.era, world.era, wild.era and build.era; without wild nobody keeps the nodes of nobody's ground,
//                                          without build nobody builds, nothing falls that a blow left hanging, and no settler comes to a land without one
//   g.setup(input, {ticks})                the World of situations.mjs setupOf: written, sealed, every land begun
//   g.turn(plot, {fuel}, who)              a land's turn at the bench's block: {ending, fuel, ms, result, reads, writes, ...}
//   g.tick()                               a block: what the lands said to each other in the block before, then every land's turn (what
//                                          game-lockstep.js asks of a World); g.fate(message, tries) decides what becomes of each message
//   g.order(plot, units, order, who)  g.craft(plot, recipe, times, who)  g.equip(plot, unit, weapon, who)   points in world coordinates
//   g.build(plot, order, who)              an order to build (build.era), its points and sizes as the game's tools take them: `landOrder`; g.plan(plot, order): the dry run; g.collapse(plot, who): a piece of what falls, asked by anybody
//   g.units(), g.stock(p), g.stations(p), g.nodes(), g.loot()   what the lands hold, as row 9's reader (load.js) gives it
import { run, compile, ENDING, LIMITS_V2 } from '../src/box.js';
import { StateStore } from '../src/state-store.js';
import { canon, parseCanon } from '../src/canon.js';
import { sha256 } from '../src/sha256.js';
import { setupSteps, frameOf } from './load.js';
import { LAND_NUMBERS } from './lands-numbers.js';

export const ERA = 6;
export const WORLD_NAME = 'world', LANDS_NAME = 'land', WILD_NAME = 'wild', BUILD_NAME = 'build';
export const WORLD = 'chain.' + WORLD_NAME, LAND = 'chain.' + LANDS_NAME, WILD = 'chain.' + WILD_NAME, BUILD = 'chain.' + BUILD_NAME;
/** What the programs may touch: each writes its own keys alone, and all read every land's. */
export const WORLD_REACH = Object.freeze({ read: ['chain.land.*', 'chain.wild/*', '{self}/*'], write: ['{self}/*'] });
export const LAND_REACH = Object.freeze({ read: ['chain.land.*', 'chain.wild/*', 'chain.world/*', '{self}/*'], write: ['{self}/*'] });
export const WILD_REACH = Object.freeze({ read: ['chain.land.*', 'chain.world/*', '{self}/*'], write: ['{self}/*'] });
/** chain.build only answers: it reads what lands and the World hold and writes nothing at all. */
export const BUILD_REACH = Object.freeze({ read: ['chain.land.*', 'chain.world/*'], write: [] });
/**
 * How a land takes messages (chain version 8): `from`, of copies of its own rule alone, and a copy without a land sends none, so nobody but the World's lands
 * has a place. `fuel` is what land.era `hits` keeps to; at most `sender` of one land a block (two turns, the enemy's and its own). `queue` is what a block can bring, all of
 * it applied in the next: at most 5 * 24,100 fuel, and 125,000 of strangers' orders beside it leave the land's own turn 254,500.
 */
export const LAND_INBOX = Object.freeze({ entry: 'hits', from: Object.freeze(['chain.land.*']), fuel: 24000, queue: 5, sender: 4 });
/** How the keeper of nobody's nodes takes messages (wild.era asks): a place for each message 24 lands can have unanswered there; nothing of its own waits behind them. */
export const WILD_INBOX = Object.freeze({ entry: 'asks', from: Object.freeze(['chain.land.*']), fuel: 24000, queue: 96, sender: 4 });
/** What a turn may use when its caller says nothing (land.era mayUse). */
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
 * ticks of a turn; lands: numbers of lands-numbers.js changed (a test's shorter truce). A land's buildings go in as many calls as buildCalls says.
 */
export function worldSteps(input, { owner = holderOf, ticks = 10, lands = {} } = {}) {
  const { regions } = setupSteps(input), num = input.num, steps = [['setup', { lands: { ...LAND_NUMBERS, ...lands }, num, t: input.tick, ticks }]];
  for (const r of regions) {
    // the ground of a plot nobody holds: its walk grid
    if (r.o === '') { steps.push(['ground', { parts: r.plots.flatMap((pl) => pl.pa), plot: r.r, shapes: r.shapes, stations: r.plots.flatMap((pl) => pl.st) }]); continue; }
    steps.push(['land', {
      owner: owner(r.r), plot: r.r, stockpile: r.sp, stock: r.stock,
      units: r.units.map((u) => [u[0], u[1], u[2], u[4], u[5], u[7], u[8], u[9], u[10]]),
      nodes: r.nodes.map((n) => [n[0], n[1], n[2], n[3], n[4], n[5], n[6], n[7] === r.r, n[8], ...(n.length > 9 ? [n[9]] : [])]),
      water: r.wn.filter((w) => w[3] < 0 || w[3] === num.world.crater || w[3] === r.r).map((w) => [w[1], w[2], w[3] === r.r]).sort((a, b) => b[2] - a[2]),
      shapes: r.shapes,
    }]);
    for (const pl of r.plots) {
      const own = pl.p === r.r;
      buildCalls(pl.pa, num).forEach((parts, i) => steps.push(['build', { own, plot: r.r, parts, stations: i === 0 ? pl.st.map((s) => (input.signs && input.signs[s[0]] !== undefined ? [...s, input.signs[s[0]]] : s)) : [] }]));
    }
  }
  steps.push(['seal', {}]);
  return steps;
}

/** The nodes of the plots nobody holds, as chain.wild's calls, in order. After worldSteps, or beside them. */
export function wildSteps(input, { ticks = 10 } = {}) {
  const steps = setupSteps(input).regions.filter((r) => r.o === '' && r.nodes.length > 0)
    .map((r) => ['ground', { nodes: r.nodes.map((n) => [n[0], n[1], n[2], n[3], n[4], n[5], n[6], n[7] === r.r, n[8]]), plot: r.r, t: input.tick, ticks }]);
  return [...steps, ['seal', {}]];
}

// NEEDS AND TIMERS (README.md, "Needs and timers"): a unit keeps its needs as they were at a tick, and ticks where it once kept counts. Here is what they are at a
// later one, as the game counts them: `readUnit`, and back, `keptUnit`. The one place where tests, probes and measurements turn the one into the other.
const TIMERS = ['again', 'hold', 'ready', 'trap'];
let need = null;   // numbers.json need of the last World read: the same for all of a run
const double = ([m, k]) => m * 2 ** -k;
/** A double as the language keeps it: [m, k], m / 2^k with 2^52 <= m < 2^53, or [0, 0]. */
function decimal(x) {
  if (x === 0) return [0, 0];
  let k = 52 - Math.floor(Math.log2(x));
  while (x * 2 ** k >= 2 ** 53) k--;
  while (x * 2 ** k < 2 ** 52) k++;
  return [x * 2 ** k, k];
}
const power = (x) => 2 ** (52 - decimal(x)[1]);
/** x after n falls of c, one after the other, or rises: land.era `glide`, in doubles. */
export function later(x, c, n, up = false) {
  const step = (v) => (up ? v + c : Math.max(0, v - c));
  for (; n > 1 && (up || x > 0); ) {
    const a = step(x), b = step(a), P = b > 0 ? power(b) : 0;
    n -= 2;
    if (b > 0 && power(a) === P && (!up || power(x) === P)) { const ulp = P / 2 ** 52, j = Math.min(n, Math.floor((up ? 2 * P - ulp - b : b - P - ulp) / Math.abs(b - a))); if (j > 0) { x = b + j * (b - a); n -= j; continue; } }
    x = b;
  }
  return n < 1 ? x : step(x);
}
/** The tick a unit of a land has done: a turn may end within a tick, some units before it and some after (land.era `after`). */
export const tickOf = (turn, u) => turn.t + (turn.middle && u.n <= turn.after ? 1 : 0);
const sleeps = (c) => c.on === true && (c.kind === 'sleep' || c.kind === 'collapse');
/** The needs of a unit as a land keeps it, at tick t, if nothing befalls it till then. */
function needsAt(u, t) {
  const work = need.work.includes(u.state) ? 1 : 0;
  return u.needs.map((v, j) => decimal(j === 2 && sleeps(u.care) ? Math.min(double(need.full), later(double(v), double(u.care.bed ? need.bed : need.gnd), t - u.at, true)) : later(double(v), double(need.dec[j][work]), t - u.at)));
}
/** A unit as a land keeps it -> as it is at tick t: its needs then, its timers as the ticks still to go. */
export function readUnit(u, t) {
  const { at, due, low, ...out } = u, c = u.care;
  for (const k of TIMERS) out[k] = Math.max(0, u[k] - t);
  out.wait = u.wait.map((e) => Math.max(0, e - t));
  out.needs = needsAt(u, t);
  if (c.kind) out.care = { ...c, doing: c.kind === 'eat' ? 0 : c.on ? t - c.doing : c.doing, time: t - c.time };
  return out;
}
/** And back. */
export function keptUnit(u, t) {
  const out = { ...u, at: t, due: 0, low: u.needs.filter((v) => double(v) < double(need.low)).length }, c = u.care;
  for (const k of TIMERS) out[k] = u[k] > 0 ? t + u[k] : 0;
  out.wait = u.wait.map((n) => (n > 0 ? t + n : 0));
  if (c.kind) out.care = { ...c, doing: c.on ? t - c.doing : c.doing, time: t - c.time };
  return out;
}

/**
 * THE TRACK (README.md, "The track"): where each unit of a land was at each tick of a block. before, after: the land's keys {dead, seen, track, turn, units} as the block
 * before and this one left them, values; height: this block's. -> {from: the tick at the block's start, to, cut: no fuel was left to write it, units: Map id -> {at(t) -> [x, z],
 * null when it was no more, died: the tick or null (`from`: of a blow that reached it before the block's first tick), bends: the ticks at which its walk changed}}. When cut
 * all are drawn straight: the reader sees `cut`. A bed is no walk: a tick longer than any step.
 */
export function drawn({ before, after, height }) {
  const from = before.turn.t, to = after.turn.t, track = after.track && after.track.at === height ? after.track : { by: {} };
  const parts = track.was ? [track.was, track] : [track], ends = new Map(after.seen.map((u) => [u.id, u])), units = new Map(), number = new Map([...before.units, ...after.units].map((u) => [u.id, u.n]));
  const done = (turn, id) => turn.t + (turn.middle && number.get(id) <= turn.after ? 1 : 0);
  for (const u of before.seen) {
    const e = ends.get(u.id), points = [[done(before.turn, u.id), u.x, u.z]];
    let bx = u.x, bz = u.z;
    for (const part of parts) {
      const list = (part.by || {})[u.id] || [];
      for (const [k, dx, dz] of list) points.push([from + k, bx + dx, bz + dz]);
      if (list.length) [, bx, bz] = points.at(-1);
    }
    let died = null;
    if (e) { const t = done(after.turn, u.id); if (points.at(-1)[0] < t) points.push([t, e.x, e.z]); } else { const last = (after.dead || []).findLast((d) => d[1] === u.id); died = last ? last[0] : points.at(-1)[0]; }
    units.set(u.id, { died, bends: points.slice(1, -1).map((p) => p[0]), at(t) {
      if (died !== null && t > died) return null;
      const i = points.findIndex((p) => p[0] >= t);
      if (i <= 0) return (i ? points.at(-1) : points[0]).slice(1);
      const [a, b] = [points[i - 1], points[i]], f = (t - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    } });
  }
  return { from, to, cut: parts.some((p) => !p.by), units };
}

/** What lands hold, read from get(key) and pairs(): a bench's store or a node of a chain. owners: plot -> participant. */
export class LandsReader {
  constructor(num, get, owners) { this.num = num; this.get = get; this.owners = owners; }
  get num() { return this.numbers; }
  set num(num) { this.numbers = num; if (num) need = num.need; }
  name(p) { return LAND + '.' + this.owners.get(p); }
  read(key) { const v = this.get(key); return v === undefined || v === null ? null : parseCanon(v); }
  /**
   * A land's key; 'units': both halves of each unit as one record, those alive (land.era `open`), with needs and timers as they are now (`readUnit`); 'parts': all of them in a list, those the land
   * changed as it keeps them and the others as chain.world does; 'solid/<row>', 'over/<row>', and
   * 'form/<n>', 'rest/<n>', 'tops/<n>' (build.era): the same.
   */
  own(p, k) {
    const at = this.name(p) + '/';
    if (k === 'units') {
      const seen = this.read(at + 'seen');
      if (seen === null) return null;
      const by = new Map(seen.map((s) => [s.id, s])), turn = this.read(at + 'turn');
      return this.read(at + 'units').filter((u) => by.has(u.id)).map((u) => ({ ...readUnit(u, tickOf(turn, u)), ...by.get(u.id) }));
    }
    if (k === 'nodes') return this.#nodes(at);
    if (k === 'parts') { const n = (this.own(p, 'land') || { parts: 0 }).parts, out = []; for (let c = 0; 5 * c < n; c++) out.push(...this.own(p, 'parts/' + c)); return out; }
    // the heaps with those that fell by a message since the last turn
    if (k === 'loot') { const all = [...(this.read(at + k) || []), ...(this.read(at + 'fell') || [])]; return all.length ? all : null; }
    const own = this.read(at + k), given = /^(parts|solid|over|form|rest|tops)\/(\d+)$/.exec(k);
    return own === null && given ? this.read(`${WORLD}/${given[1]}/${p}/${given[2]}`) : own;
  }
  /** A land's needs and timers at tick t, the land's own when absent: what chain.world `needs` answers, reckoned in doubles. */
  needs(p, t = null) {
    const turn = this.own(p, 'turn'), at = t ?? turn.t, alive = new Set(this.read(this.name(p) + '/seen').filter((u) => u.hp[0] > 0).map((u) => u.id));
    return { t: at, units: Object.fromEntries(this.read(this.name(p) + '/units').filter((u) => alive.has(u.id)).map((u) => { const { again, hold, needs, ready, trap, wait } = readUnit(u, Math.max(at, tickOf(turn, u))); return [u.id, { again, due: u.due, hold, needs, ready, trap, wait }]; })) };
  }
  /** What `drawn` takes of a land, as its keys are now. */
  scene(p) { return Object.fromEntries(['dead', 'seen', 'track', 'turn', 'units'].map((k) => [k, this.read(this.name(p) + '/' + k)])); }
  /** A land's units as row 9's reader gives them (load.js): short names, places in world coordinates. */
  unitsOf(p) {
    const f = frameOf(this.num, p), at = (list) => list.map((v, i) => v + (i % 2 ? f.z : f.x));
    return this.own(p, 'units').map((u) => ({
      id: u.id, p, k: u.kind, x: u.x + f.x, z: u.z + f.z, hp: u.hp, nd: u.needs, cy: u.carry, s: u.state, w: u.weapon, ri: u.foe.id || null, g: at(u.goal), pa: at(u.path),
      o: { t: u.order.type }, cr: u.care.kind ? { k: u.care.kind } : {},
    }));
  }
  units() { return new Map([...this.owners.keys()].flatMap((p) => this.unitsOf(p)).map((u) => [u.id, u])); }
  stock(p) { const s = this.own(p, 'stock'); return { c: s.room, s: s.goods }; }
  stations(p) { return this.own(p, 'stations'); }
  /** The nodes under a keeper's keys, those that messages took from as they left them (land.era renew). */
  #nodes(at) {
    const all = this.read(at + 'nodes');
    if (all !== null) for (const [id, [amount, regrow = 0, by = 0]] of Object.entries(this.read(at + 'taken') || {})) if (all[id]) Object.assign(all[id], { amount, regrow, by });
    return all;
  }
  /** The nodes of plot p's keeping, whoever keeps them: the land that holds it, or chain.wild. */
  kept(p) { return this.owners.has(p) ? this.own(p, 'nodes') : this.#nodes(`${WILD}/${p}/`); }
  nodes() { return Array.from({ length: this.num.world.plots }, (_, p) => p).flatMap((p) => Object.entries(this.kept(p) || {}).map(([i, n]) => ({ i, a: n.amount, m: n.max, rg: n.regrow }))); }
  loot() { return [...this.owners.keys()].flatMap((p) => (this.own(p, 'loot') || []).map((l) => ({ i: l.goods, x: l.x + frameOf(this.num, p).x, z: l.z + frameOf(this.num, p).z, until: l.until }))).sort((a, b) => a.until - b.until); }
}

/**
 * An order to build as the game's tools take it (lengths in units, a part's and a station's place, a plant's and a unit's in the land's own ground from 0 to 24, turns in degrees)
 * as chain.build does: 1/10,000 of a unit in the land's frame, thousandths of a degree.
 */
export function landOrder(num, o) {
  const L = (v) => Math.round(v * 1e4), P = (v) => L(v) + num.world.wild, D = (v) => Math.round(v * 1e3);
  const { rot, color, ...out } = o;
  if (o.parts && o.type === 'place') out.parts = o.parts.map((p) => [p.shape, p.material, P(p.x), L(p.y || 0), P(p.z), L(p.sx), L(p.sy), L(p.sz), D(p.rot || 0), !!p.gate, (p.color || '').toLowerCase(), p.on >= 0 ? p.on : -1]);
  if (rot !== undefined) out.turn = D(rot);
  for (const k of ['x', 'z']) if (typeof o[k] === 'number') out[k] = P(o[k]);
  return out;
}

const inboxOf = (name) => (name === WILD ? WILD_INBOX : LAND_INBOX);
/** The half of a unit's record that other lands read (land.era `save`: the key `seen`). */
const SEEN = ['carry', 'foe', 'hp', 'id', 'kind', 'weapon', 'x', 'z'];

export class Lands extends LandsReader {
  #programs; #table; #others = [];
  height = 1;
  // THE MESSAGES, as the chain treats them (messages.js), but its budgets: a run that ends ok sends; at the start of the next block each is applied in a run
  // of its own, in the order of their blocks, senders and numbers. fate(m, tries): 'applied', 'refused', 'lost', or 'late' (it waits a block more).
  waiting = []; fates = new Map(); last = new Map(); applied = [];
  fate = null;
  constructor({ land, world, wild = null, build = null }) {
    super(null, (k) => this.state.get(k), new Map());
    this.state = new StateStore();
    const made = (text, what) => { const c = compile(text, ERA); if (!c.ok) throw new Error(`${what} is refused: ${c.reason} ${c.text} (line ${c.line})`); return c.program; };
    this.#programs = { [LAND]: made(land, 'land.era'), [WORLD]: made(world, 'world.era'), ...(wild === null ? {} : { [WILD]: made(wild, 'wild.era') }), ...(build === null ? {} : { [BUILD]: made(build, 'build.era') }) };
    this.wild = wild !== null;
    // what a call or a message by name finds, as the chain's registry says it: a copy of the lands' rule is the rule, and its inbox is what a sender pays for
    const rule = (name, reach, more) => ({ program: this.#programs[name], reach, owner: 'chain', era: ERA, ...more });
    this.#table = { resolve: (name) => (name === WORLD ? rule(WORLD, WORLD_REACH) : name === WILD && wild !== null ? rule(WILD, WILD_REACH, { inbox: WILD_INBOX }) : name === BUILD && build !== null ? rule(BUILD, BUILD_REACH) : name === LAND || name.startsWith(LAND + '.') ? rule(LAND, LAND_REACH, { as: name, own: name + '/', inbox: LAND_INBOX }) : null) };
  }
  /** Another text for every land, from its next call: what a vote does. */
  replace(land) {
    const c = compile(land, ERA);
    if (!c.ok) throw new Error(`the lands' new text is refused: ${c.text} (line ${c.line})`);
    this.#programs[LAND] = c.program;
  }
  /** A call of `entry` of a program (a rule's own name, or a copy's), as the chain runs an order of `who`; its writes applied when it ends ok. */
  call(name, entry, input, who, fuel = LIMITS_V2.fuel, message = null) {
    const reads = { keys: 0, chars: 0 }, state = this.state, copy = name.startsWith(LAND + '.');
    const get = (k) => { const v = state.get(k); if (v !== undefined) { reads.keys++; reads.chars += k.length + v.length; } return v; };
    const text = canon(input), t0 = performance.now();
    const r = run(this.#programs[copy ? LAND : name], text, {
      version: ERA, fuel, shown: LIMITS_V2.fuel, memory: LIMITS_V2.memory, store: { get, scan: (p, a, n, b) => state.scan(p, a, n, b) }, reach: copy || name === LAND ? LAND_REACH : name === WILD ? WILD_REACH : name === BUILD ? BUILD_REACH : WORLD_REACH,
      programs: this.#table, before: this.before, signer: message ? null : who, caller: message ? message.from : who, owner: 'chain', name, own: name + '/', entry, hidden: '~', height: this.height,
      sent: { last: this.last.get(name) || 0, known: this.last.get(name) || 0, fate: (from, n) => this.#fateOf(from, n) }, ...(message ? { deliver: [message] } : {}),
    });
    const ms = performance.now() - t0;
    if (r.ending === ENDING.ok) {
      state.apply(r.writes);
      for (const m of r.messages || []) { this.waiting.push({ ...m, from: name, block: this.height }); this.last.set(name, m.number); }
    }
    return { ending: r.ending, reason: r.reason, text: r.text, line: r.line, fuel: r.fuel, memory: r.memory, ms, reads, writes: r.writes || [], result: r.result ? parseCanon(r.result) : null };
  }
  #fateOf(from, n) {
    if (n < 1 || n > (this.last.get(from) || 0)) return null;
    // what was applied in this block is not known before the next
    const f = this.fates.get(from + ' ' + n);
    return f === undefined || f.block >= this.height ? { reason: 0, state: 'waiting' } : f.what;
  }
  /** What other programs hold is read as the last block left it (state-store.js previous: what is written since waits in a journal). */
  get before() { const p = this.state.previous; return p === undefined ? undefined : { get: (k) => p.get(k), scan: (a, b, n, c) => p.scan(a, b, n, c) }; }
  #keep() { if (this.state.open) this.state.commit(); if (this.state.previous === undefined) this.state.keepPrevious(); this.state.begin(); }
  /** The next block begins: the state as the last left it is kept, and the messages that wait are applied. */
  block() {
    this.height++;
    this.#keep();
    const list = this.waiting.sort((a, b) => a.block - b.block || (a.from < b.from ? -1 : a.from > b.from ? 1 : a.number - b.number));
    this.waiting = [];
    this.applied = [];
    const held = new Set(), full = this.#pastQueue(list);
    for (const m of list) {
      if (full.has(m)) { this.fates.set(m.from + ' ' + m.number, { block: this.height, what: { reason: 365, state: 'refused' } }); continue; }
      m.tries = (m.tries || 0) + 1;
      // one that waits keeps the later ones of its sender to that land behind it, as the chain's queue does
      const what = held.has(m.from + ' ' + m.to) ? 'late' : this.fate === null ? 'applied' : this.fate(m, m.tries);
      if (what === 'late') { held.add(m.from + ' ' + m.to); this.waiting.push(m); continue; }
      let f = { reason: 0, state: 'applied' };
      if (what === 'refused') f = { reason: 365, state: 'refused' };
      else if (what === 'lost') f = { reason: 366, state: 'lost' };
      else {
        const box = inboxOf(m.to);
        const r = this.call(m.to, box.entry, null, null, box.fuel, { block: m.block, carry: m.carry, from: m.from, fuel: box.fuel, number: m.number, payer: m.payer, value: m.value });
        if (r.ending !== ENDING.ok) f = { reason: r.reason || 366, state: 'lost' };
        this.applied.push({ from: m.from, to: m.to, number: m.number, value: parseCanon(m.value), fuel: r.fuel, ending: r.ending, reason: r.reason, text: r.text });
      }
      this.fates.set(m.from + ' ' + m.number, { block: this.height, what: f });
    }
  }
  /** The new messages a land's inbox has no place for (messages.js admit): the first of every sender before the second of any, the senders in an order drawn each block. */
  #pastQueue(list) {
    const out = new Set(), boxes = new Map();
    for (const m of list) { if (!boxes.has(m.to)) boxes.set(m.to, []); boxes.get(m.to).push(m); }
    for (const [to, all] of boxes) {
      const box = inboxOf(to);
      if (to === WILD && !this.wild) { for (const m of all) out.add(m); continue; }
      const nth = new Map(), fresh = all.filter((m) => !m.tries).map((m) => { const n = (nth.get(m.from) || 0) + 1; nth.set(m.from, n); return { m, n, rank: all.length > box.queue ? sha256(`${this.height} ${to} ${m.from}`) : '' }; });
      fresh.sort((a, b) => a.n - b.n || (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0));
      let left = box.queue - (all.length - fresh.length);
      for (const x of fresh) if (x.n > box.sender || left <= 0) out.add(x.m); else left--;
    }
    return out;
  }
  /** Keys of a land written by a test: 'units' as own() gives them, in their two halves. */
  put(p, k, v) {
    const at = this.name(p) + '/', w = (key, x) => [at + key, x === null ? null : canon(x)];
    // what a test changes, the land's last turn did not see: its next is no quiet one
    const turn = this.read(at + 'turn');
    if (turn !== null && k !== 'turn' && turn.rest && turn.rest.length) this.state.apply([w('turn', { ...turn, rest: [] })]);
    if (k !== 'units') { this.state.apply([w(k, v)]); return; }
    const half = (u, seen) => Object.fromEntries(Object.entries(u).filter(([f]) => f === 'id' || SEEN.includes(f) === seen));
    this.state.apply([w('seen', v.map((u) => half(u, true))), w('units', v.map((u) => half(keptUnit(u, tickOf(turn, u)), false)))]);
  }
  /** The World written, sealed and every land begun; the first call that does not end ok, or the last. owner(plot): its participant; messages of one block are applied by their names. */
  setup(input, { ticks = 1, lands = {}, owner = holderOf } = {}) {
    this.num = input.num;
    let r;
    for (const [entry, x] of worldSteps(input, { lands, owner, ticks })) {
      if (entry === 'land') this.owners.set(x.plot, x.owner);
      r = this.call(WORLD, entry, x, 'maker');
      if (r.ending !== ENDING.ok) return r;
    }
    if (this.wild) for (const [entry, x] of wildSteps(input, { ticks })) { r = this.call(WILD, entry, x, 'maker'); if (r.ending !== ENDING.ok) return r; }
    const mine = new Set(this.wild ? (input.rs || []).map((n) => n[0]) : this.nodesGiven(input));
    this.#others = (input.rs || []).filter((n) => !mine.has(n[0])).map((n) => ({ i: n[0], a: n[5], m: n[6], rg: n[8] }));
    this.#keep();
    for (const p of this.owners.keys()) { r = this.turn(p); if (r.ending !== ENDING.ok) return r; }
    this.#keep();
    return r;
  }
  /** The lands of a setup as those of a chain that began them in the block `height`: no block without a turn lies behind them. */
  begunAt(height) {
    this.height = height;
    for (const p of this.owners.keys()) this.put(p, 'pace', { ...this.own(p, 'pace'), awake: height });
    this.#keep();
  }
  nodesGiven(input) { return worldSteps(input).filter(([e]) => e === 'land').flatMap(([, x]) => x.nodes.map((n) => n[0])); }
  /** The nodes of every keeper; without wild.era, those of ground no land holds as they began: nothing changes them. */
  nodes() { return [...super.nodes(), ...this.#others]; }
  who(plot, who) { return who === undefined || who === 'land' + plot ? this.owners.get(plot) : who; }
  turn(plot, input = {}, who = undefined) { return this.call(this.name(plot), 'turn', input, this.who(plot, who)); }
  tick() {
    const runs = [], ev = [], dead = new Map([...this.owners.keys()].map((p) => [p, this.own(p, 'dead') || []]));
    this.block();
    let ending = 0, text = '', line = 0;
    for (const p of this.owners.keys()) {
      const r = this.turn(p);
      if (r.ending !== 0) { ending = r.ending; text = r.text; line = r.line; break; }
      runs.push({ ...r, rs: [p], f: TURN_FUEL, share: TURN_FUEL, ticks: r.result.ticks });
    }
    // the deaths of the block, by a message or in a turn: what each land's own list has gained
    for (const [p, was] of dead) for (const d of (this.own(p, 'dead') || []).filter((x) => !was.some((y) => y[1] === x[1]))) ev.push(['kill', d[1], d[4] < 0 ? null : d[4], d[2] || null]);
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
  build(plot, order, who) { return this.call(this.name(plot), 'build', landOrder(this.num, order), this.who(plot, who)); }
  /** Anybody's: a piece of what still falls on a land whose owner is gone (README.md, "What falls"). */
  collapse(plot, who) { return this.call(this.name(plot), 'collapse', {}, this.who(plot, who)); }
  /** What a player's AI asks a node before it signs: on the state as the last block left it. */
  plan(plot, order) { return this.call(BUILD, 'plan', { order: landOrder(this.num, order), plot }, null); }
  /** The keys and values of a land under its name, sorted. */
  pairs(plot) { const n = this.name(plot) + '/'; return [...this.state.pairs()].filter(([k]) => k.startsWith(n)).map(([k, v]) => [k.slice(n.length), v]).sort((a, b) => (a[0] < b[0] ? -1 : 1)); }
}
