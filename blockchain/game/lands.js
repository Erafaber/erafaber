// The loader of the lands (blockchain/game/README.md, "A land as a program"): the programs (chain.world, claims, land, wild, build, works, market, plans, terrain) as a genesis lists them (world-genesis.js),
// what a World's setup is as calls of the first and the last, and a bench that runs lands in the box as the chain runs a call of a copy
// (messages.js hostOf: the same options). Plain ES module, the same in Node and in a browser; it imports nothing from the game
// (sim/) and nothing of it is imported by blockchain/src.
//
//   const g = new Lands({land, world, claims, wild, build, works, market, plans})   the texts of the .era files of those names; without wild nobody keeps the nodes of nobody's ground,
//                                          without build and works nobody builds, nothing falls that a blow left hanging, and no settler comes to a land without one; without market and plans nobody trades
//   g.setup(input, {ticks})                the World of situations.mjs setupOf: written, sealed, every land begun
//   new Lands({..., terrain}).begin()      a World that makes itself, as from a genesis (terrain: world-genesis.js terrainText): block after block till a land can be claimed; -> how many. No setup is taken there
//   g.claim(who, {name}), g.rename(plot, {player, name, description, color})   a participant asks for a land; a holder changes names ("A land is claimed")
//   g.turn(plot, {fuel}, who)              a land's turn at the bench's block: {ending, fuel, ms, result, reads, writes, ...}
//   g.tick()                               a block: what the lands said to each other in the block before, then every land's turn (what
//                                          game-lockstep.js asks of a World); g.fate(message, tries) decides what becomes of each message
//   g.order(plot, units, order, who)  g.craft(plot, recipe, times, who)  g.equip(plot, unit, weapon, who)   points in world coordinates
//   g.build(plot, order, who)              an order to build (build.era), its points and sizes as the game's tools take them: `landOrder`; g.plan(plot, order): the dry run; g.collapse(plot, who): a piece of what falls, asked by anybody
//   g.trade(plot, order, who)              {type: 'offer', give, want, plans, to} | {type: 'accept', offer} | {type: 'cancel', offer}; g.planTrade(plot, order): the dry run
//   g.plans(plot, entry, x, who)           a participant's collection of blueprints: save, forget, take
//   g.offers({of, to, open}), g.dealings(p), g.blueprints(p), g.blueprint(p, id), g.bought(p)   what is offered, what became of p's requests, its blueprints
//   placing(g, plot, bp, at)               a blueprint as orders to place, tried on g (a copy of a node's state): what it costs, what is missing, the first refusal
//   g.units(), g.stock(p), g.stations(p), g.nodes(), g.loot()   what the lands hold, as row 9's reader (load.js) gives it
import { run, compile, ENDING, LIMITS_V2 } from '../src/box.js';
import { RULES as RULES_OF } from '../src/limits.js';
import { StateStore } from '../src/state-store.js';
import { canon, parseCanon } from '../src/canon.js';
import { sha256 } from '../src/sha256.js';
import { setupSteps, frameOf } from './load.js';
import { LAND_NUMBERS } from './lands-numbers.js';

export const ERA = 6;
export const WORLD_NAME = 'world', LANDS_NAME = 'land', WILD_NAME = 'wild', BUILD_NAME = 'build', WORKS_NAME = 'works', MARKET_NAME = 'market', PLANS_NAME = 'plans', CLAIMS_NAME = 'claims', TERRAIN_NAME = 'terrain';
export const WORLD = 'chain.' + WORLD_NAME, LAND = 'chain.' + LANDS_NAME, WILD = 'chain.' + WILD_NAME, BUILD = 'chain.' + BUILD_NAME, WORKS = 'chain.' + WORKS_NAME, MARKET = 'chain.' + MARKET_NAME, PLANS = 'chain.' + PLANS_NAME, CLAIMS = 'chain.' + CLAIMS_NAME, TERRAIN = 'chain.' + TERRAIN_NAME;
/** What the programs may touch: each writes its own keys alone (and so may read them: `read` does not say it again, for every pattern costs at every key), and all read every land's. */
export const WORLD_REACH = Object.freeze({ read: ['chain.claims/*', 'chain.land.*', 'chain.market/*', 'chain.wild/*'], write: ['{self}/*'] });
export const LAND_REACH = Object.freeze({ read: ['chain.claims/*', 'chain.land.*', 'chain.market/*', 'chain.wild/*', 'chain.world/*'], write: ['{self}/*'] });
export const WILD_REACH = Object.freeze({ read: ['chain.claims/*', 'chain.land.*', 'chain.world/*'], write: ['{self}/*'] });
/** Of the text of before row 12a, which tests still run beside today's: `new Lands` and a genesis without `claims` are a World whose setup, holders and beginnings are chain.world's own (`oldSteps`). */
export const OLD_WILD_REACH = Object.freeze({ read: ['chain.land.*', 'chain.world/*'], write: ['{self}/*'] });
export const CLAIMS_REACH = Object.freeze({ read: ['chain.*'], write: ['{self}/*'] });
/** chain.terrain answers out of its text alone: no keys at all. */
export const TERRAIN_REACH = Object.freeze({ read: [], write: [] });
/** chain.build only answers: it reads what lands and the World hold and writes nothing at all. */
// (one pattern for all the keys of the lands' programs, in these two and in chain.market: each more costs at every key, a great fall reads thousands, and what the keeper may use for one request is bound. Reading alone: nothing is hidden)
export const BUILD_REACH = Object.freeze({ read: ['chain.*'], write: [] });
export const WORKS_REACH = Object.freeze({ read: ['chain.*'], write: [] });
/** The keeper of goods, and the blueprints of each participant: each writes its own keys, as a land does. */
export const MARKET_REACH = Object.freeze({ read: ['chain.*'], write: ['{self}/*'] });
export const PLANS_REACH = Object.freeze({ read: ['chain.claims/*', 'chain.land.*', 'chain.market/*', 'chain.plans.*', 'chain.world/*'], write: ['{self}/*'] });
/**
 * How a land takes messages (chain version 8): `from`, of copies of its own rule alone, and a copy without a land sends none, so nobody but the World's lands
 * has a place. `fuel` is what land.era `hits` keeps to; at most `sender` of one land a block (two turns, the enemy's and its own). `queue` is what a block can bring, all of
 * it applied in the next: at most 5 * 24,100 fuel, and 125,000 of strangers' orders beside it leave the land's own turn 254,500.
 */
export const LAND_INBOX = Object.freeze({ entry: 'hits', from: Object.freeze(['chain.claims', 'chain.land.*']), fuel: 24000, queue: 5, sender: 4 });
/** How the keeper of nobody's nodes takes messages (wild.era asks): a place for each message 24 lands can have unanswered there; nothing of its own waits behind them. */
export const WILD_INBOX = Object.freeze({ entry: 'asks', from: Object.freeze(['chain.claims', 'chain.land.*']), fuel: 24000, queue: 100, sender: 4 });
/** How the keeper of goods takes messages (market.era wake): two of a land wait at most, and all of 24 lands have a place. */
export const MARKET_INBOX = Object.freeze({ entry: 'wake', from: Object.freeze(['chain.claims', 'chain.land.*']), fuel: 24000, queue: 52, sender: 2 });
/**
 * How chain.claims takes the message of a claim, which it sends itself (claims.era lot): one at a time, with a lot (`draw`). `fuel` is above the most a claim can use, whatever is drawn (README.md, "A land is claimed"); the
 * order that sends it pays it twice.
 */
export const CLAIMS_INBOX = Object.freeze({ draw: true, entry: 'lot', from: Object.freeze(['{self}']), fuel: 60000, queue: 1, sender: 1 });
/** How a collection of blueprints hears that its participant holds no land any more (plans.era ended): of chain.claims alone. */
export const PLANS_INBOX = Object.freeze({ entry: 'ended', from: Object.freeze(['chain.claims']), fuel: 24000, queue: 1, sender: 1 });
/** What a turn may use when its caller says nothing (land.era `turn`). */
export const TURN_FUEL = 365000;
/** The participant of a plot in the box (a chain gives each land a key of its own). */
export const holderOf = (plot) => sha256('erafaber land ' + plot);

/**
 * Parts (load.js `pa`) shared among calls of chain.claims's build, one at least, so that each fits in a program's 500,000 fuel of a block: with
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
 * The World of situations.mjs setupOf as chain.world's calls, in order: [[entry, input], ...]. ticks: the most ticks of a turn; lands: numbers of lands-numbers.js changed (a test's
 * shorter truce). Then claimSteps, a block later: chain.claims reads these numbers as the last block left them; wildSteps before or after.
 */
export function worldSteps(input, { ticks = 10, lands = {} } = {}) {
  const steps = [['setup', { lands: { ...LAND_NUMBERS, ...lands }, num: input.num, t: input.tick, ticks }]], w = input.num.world, side = w.plot + 2 * w.wild;
  // the ground of every plot as it is when nobody holds it: its walk grid, and the ponds of the wild about it. Of one that is held without what its land has on its own ground, which ends with that land
  const mine = (r, x, z) => r.o !== '' && x >= w.wild && z >= w.wild && x < w.wild + w.plot && z < w.wild + w.plot, beside = (r, k) => r.plots.filter((pl) => r.o === '' || pl.p !== r.r).flatMap((pl) => pl[k]);
  for (const r of setupSteps(input).regions) steps.push(['ground', { parts: beside(r, 'pa'), plot: r.r, shapes: r.shapes.filter(([x, z]) => !mine(r, x, z)), stations: beside(r, 'st'), water: r.wn.filter((n) => n[3] < 0 && n[1] >= 0 && n[2] >= 0 && n[1] < side && n[2] < side).map((n) => [n[1], n[2]]) }]);
  return [...steps, ['seal', {}]];
}
/** The lands that a World begins with, none perhaps, as chain.claims's calls, in order. owner(plot): its participant; names: by plot, of players. A land's buildings go in as many calls as buildCalls says. */
export function claimSteps(input, { owner = holderOf, names = {} } = {}) {
  const num = input.num, steps = [];
  for (const r of setupSteps(input).regions.filter((x) => x.o !== '')) {
    steps.push(['land', {
      ...(names[r.r] === undefined ? {} : { name: names[r.r] }), owner: owner(r.r), plot: r.r, stockpile: r.sp, stock: r.stock,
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

/** The calls of a chain.world of before row 12a (`OLD_WILD_REACH`), which wrote the lands too. */
export const oldSteps = (input, opts = {}) => [...worldSteps(input, opts).slice(0, -1), ...claimSteps(input, opts)];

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
  /** The World's numbers and who holds which plot, from the keys of chain.world and chain.claims: of a node (`new LandsReader(null, (k) => node.read(k), new Map()).known()`) or of a box that was given a snapshot. */
  known() {
    const num = this.read(WORLD + '/num'), holders = this.read(CLAIMS + '/holders') || this.read(WORLD + '/holders');
    if (num === null || holders === null) throw new Error('no World of lands in this state: chain.world/num and chain.claims/holders are missing');
    this.num = num; this.owners = new Map(holders.flatMap((who, p) => (who === '' ? [] : [[p, who]])));
    return this;
  }
  name(p) { return LAND + '.' + this.owners.get(p); }
  read(key) { const v = this.get(key); return v === undefined || v === null ? null : parseCanon(v); }
  /**
   * A land's key; 'units': both halves of each unit as one record, those alive (land.era `open`), with needs and timers as they are now (`readUnit`); 'parts': all of them in a list, those the land
   * changed as it keeps them and the others as chain.claims does; 'solid/<row>', 'over/<row>', and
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
    return own === null && given ? this.read(`${CLAIMS}/${given[1]}/${p}/${given[2]}`) ?? this.read(`${WORLD}/${given[1]}/${p}/${given[2]}`) : own;
  }
  /** Has the land of plot p begun? One that was claimed has not before its second turn: chain.wild keeps the nodes near its plot. */
  begun(p) { return this.owners.has(p) && this.read(this.name(p) + '/seen') !== null; }
  // A LAND GIVEN UP (README.md, "A land is given up")
  /** The plots that are closing, the oldest first: {plot, who, at: the block it was decided in, away: the blocks without a turn before it, shut: the block from which its land is closed, or null}. */
  closing() { return (this.read(CLAIMS + '/closings') || []).map((plot) => { const c = this.read(`${CLAIMS}/closing/${plot}`); return { plot, who: c.who, at: c.at, away: c.away, shut: c.shut ?? null }; }).sort((a, b) => a.at - b.at || a.plot - b.plot); }
  /** What became of the last land of a participant that holds none: {plot, at, away, clearing: may it not claim again yet?}; null when it holds one, never had one, or another land was given up on that plot since. */
  gaveUp(who) {
    if (this.read(`${CLAIMS}/of/${who}`) !== null) return null;
    const plot = this.read(`${CLAIMS}/gone/${who}`); if (plot !== null) { const c = this.read(`${CLAIMS}/closing/${plot}`); return { plot, at: c.at, away: c.away, clearing: true }; }
    const all = Array.from({ length: this.num.world.plots }, (_, p) => [p, this.read(`${CLAIMS}/last/${p}`)]).filter(([, l]) => l !== null && l.who === who).sort((a, b) => b[1].at - a[1].at)[0];
    return all ? { plot: all[0], at: all[1].at, away: all[1].away, clearing: false } : null;
  }
  /** Under which keys what belongs to the ground of plot p stands, its nodes and what was granted of them: its land's; of a land given up that land's still, till chain.wild has them back; else chain.wild's. */
  keeping(p) {
    if (this.begun(p)) return this.name(p) + '/';
    const c = this.read(`${CLAIMS}/closing/${p}`), back = c && this.read(`${WILD}/back/${p}`), old = c && `${LAND}.${c.who}/`;
    return c && !(back && back[0] === c.at && back[1] >= this.num.world.plots) && this.read(old + 'nodes') !== null ? old : `${WILD}/${p}/`;
  }
  // NAMES. Whoever chose them, they are data: show them as text, and never as part of a key, of a page's markup or of what an AI is told to do
  /** The name of the player who holds plot p, '' for nobody; the plot of the player of that name (letters large or small), -1; a participant's name, '' for one without a land. */
  player(p) { return (this.owners.has(p) && (this.read(CLAIMS + '/names') || [])[p]) || ''; }
  plotOf(name) { return (this.read(CLAIMS + '/low') || []).findIndex((low, p) => this.owners.has(p) && low === (name.replace(/[A-Z]/g, (c) => c.toLowerCase()) || null)); }
  playerOf(who) { const p = this.read(`${CLAIMS}/of/${who}`); return p === null ? '' : this.player(p); }
  /** A land's {name, description, color, at: the block of the last change, 0 none}, null for a plot nobody holds. */
  info(p) { return this.owners.has(p) ? this.read(`${CLAIMS}/info/${p}`) : null; }
  /** The claim whose lot is not drawn yet {at, name, who}, or null; and the block from which a land may be claimed. */
  claims() { const w = this.read(CLAIMS + '/wait'); return { next: this.read(CLAIMS + '/next') || 0, waits: w === null ? null : { at: w.at, name: w.name, who: w.who } }; }
  /** A land's needs and timers at tick t, the land's own when absent, null for one that has not begun: what chain.world `needs` answers, reckoned in doubles. */
  needs(p, t = null) {
    if (!this.begun(p)) return null;
    const turn = this.own(p, 'turn'), at = t ?? turn.t, alive = new Set(this.read(this.name(p) + '/seen').filter((u) => u.hp[0] > 0).map((u) => u.id));
    return { t: at, units: Object.fromEntries(this.read(this.name(p) + '/units').filter((u) => alive.has(u.id)).map((u) => { const { again, hold, needs, ready, trap, wait } = readUnit(u, Math.max(at, tickOf(turn, u))); return [u.id, { again, due: u.due, hold, needs, ready, trap, wait }]; })) };
  }
  /** The open offers as they are kept, by their ids, oldest first: all; of: those of this plot; to: those addressed to it, or with `open` also those to nobody. of and to: a plot, or its player's name. Each with the names of who offers (`seller`) and of whom it is addressed to (`buyer`, '' nobody). */
  offers({ of = null, to = null, open = false } = {}) {
    const out = [], names = this.read(CLAIMS + '/names') || []; if (typeof of === 'string') of = this.plotOf(of); if (typeof to === 'string') to = this.plotOf(to);
    for (const p of of === null ? this.owners.keys() : [of]) for (const [n] of (this.read(`${MARKET}/at/${p}`) || { open: [] }).open) { const o = this.read(`${MARKET}/offer/${p}.${n}`); if (to === null || o.to === to || (open && o.to < 0 && p !== to)) out.push({ id: `${p}.${n}`, ...o, seller: names[p] || '', buyer: names[o.to] || '' }); }
    return out.sort((a, b) => Number(a.id.split('.')[1]) - Number(b.id.split('.')[1]) || a.by - b.by);
  }
  /** What a land has with the keeper of the market: {asks: requests it has not answered yet, came: records the land has not taken [block, goods, room, raided?], said: the last things that became of requests [block, offer, text]}. */
  dealings(p) {
    const at = this.read(`${MARKET}/at/${p}`) || { took: 0 }, got = (this.own(p, 'got') || {}).m || 0;
    return { asks: ((this.own(p, 'deal') || {}).asks || []).filter((a) => a[0] > at.took), came: (at.recs || []).filter((r) => r[0] > got).map(([h]) => [h, ...this.read(`${MARKET}/to/${p}/${h}`)]), said: this.read(`${MARKET}/said/${p}`) || [] };
  }
  /** The participant's blueprints: {number: {author: a participant (`playerOf`), cost, name, parts: how many}}; one with its parts; those bought that wait to be taken [number, seller, blueprint, parts, offer]. */
  blueprints(p) { return this.read(`${PLANS}.${this.owners.get(p)}/list`) || {}; }
  blueprint(p, id) { return this.blueprints(p)[id] ? this.read(`${PLANS}.${this.owners.get(p)}/bp/${id}`) : null; }
  bought(p) { const got = this.read(`${PLANS}.${this.owners.get(p)}/got`) || 0; return (this.read(`${MARKET}/titles/${p}`) || []).filter((t) => t[0] > got); }
  /** Is the land of plot p in truce, its owner away (chain.world `truce`)? height: the state's block, which a caller that has a node knows; without it the last in which any land had a turn. */
  truce(p, height = this.now) { return this.begun(p) && height - this.own(p, 'pace').awake >= this.read(WORLD + '/war').truce; }
  /** The block whose state this is: the last in which a land had a turn. */
  get now() { return Math.max(0, ...[...this.owners.keys()].map((p) => (this.own(p, 'turn') || { block: 0 }).block)); }
  /** What raiders took at the stockpile of plot p, as far as it is still written down, the oldest first: [{goods, height, q: the raider's plot, unit}]. */
  raidsOf(p) {
    // seized at the stockpile, not picked up from a heap or dug: where the goods were, and no node named
    // (what raiders had of its offers stands at the market, in the frame of a plot that is none); of one raider in one block, one raid
    const N = this.read(WORLD + '/trade'), cols = N.grid, pile = this.own(p, 'land').stockpile, x = pile[0] + (p % cols) * N.step, z = pile[1] + (Math.floor(p / cols) - Math.floor(N.plots / cols)) * N.step, raids = [];
    const took = (q, rows, x0, z0) => { for (const r of rows || []) if (r[5] === undefined && r[3] === x0 && r[4] === z0) { const one = raids.find((e) => e.height === r[0] && e.q === q && e.unit === r[1]); if (one) for (const [k, n] of Object.entries(r[2])) one.goods[k] = (one.goods[k] || 0) + n; else raids.push({ goods: { ...r[2] }, height: r[0], q, unit: r[1] }); } };
    for (const q of this.owners.keys()) if (q !== p) { took(q, this.own(p, 'owed/' + q), pile[0], pile[1]); took(q, this.read(MARKET + '/owed/' + q), x, z); }
    return raids.sort((a, b) => a.height - b.height);
  }
  /** What notices.js reads of a land, as its keys are now, null when it has not begun; height: the block they are of. */
  told(p, height = this.now) {
    if (!this.begun(p)) return null;
    const turn = this.own(p, 'turn'), land = this.own(p, 'land'), e = land.edge, home = (u) => u.x >= e && u.z >= e && u.x < e + land.plot && u.z < e + land.plot, needs = this.needs(p).units, nodes = {};
    const live = new Map(this.read(this.name(p) + '/seen').filter((u) => u.hp[0] > 0).map((u) => [u.id, u]));
    const units = this.read(this.name(p) + '/units').filter((u) => live.has(u.id)).map((u) => {
      const s = live.get(u.id), o = u.order, plot = o.plot ?? o.plotId ?? (o.target ? o.target.plotId : undefined) ?? p;
      if (o.type === 'gather') { const n = (this.kept(plot) || {})[o.node]; if (n) nodes[o.node] = { amount: n.amount, kind: n.kind, own: n.own, plot }; }
      return { care: u.care.kind || '', foe: s.foe.until || 0, home: home(s), id: u.id, kind: s.kind, loaded: u.loaded, needs: needs[u.id].needs.map(double), order: { node: o.node, plot, type: o.type }, state: u.state, wait: u.wait };
    });
    const raids = this.raidsOf(p);
    return { dead: this.own(p, 'dead') || [], goods: this.own(p, 'stock').goods, height, hit: (this.own(p, 'spent') || {}).hit || 0, nodes, plot: p, raids, standing: (this.own(p, 'stations') || []).reduce((n, s) => n + s.hp, 0), t: turn.t, truce: this.truce(p, height), truces: [...this.owners.keys()].filter((q) => q !== p && this.truce(q, height)), units, water: land.water.some((w) => w.own) };
  }
  /** What `drawn` takes of a land, as its keys are now. */
  scene(p) { return Object.fromEntries(['dead', 'seen', 'track', 'turn', 'units'].map((k) => [k, this.read(this.name(p) + '/' + k)])); }
  /** A land's units as row 9's reader gives them (load.js): short names, places in world coordinates. */
  unitsOf(p) {
    if (!this.begun(p)) return [];
    const f = frameOf(this.num, p), at = (list) => list.map((v, i) => v + (i % 2 ? f.z : f.x));
    return this.own(p, 'units').map((u) => ({
      id: u.id, p, k: u.kind, x: u.x + f.x, z: u.z + f.z, hp: u.hp, nd: u.needs, cy: u.carry, s: u.state, w: u.weapon, ri: u.foe.id || null, g: at(u.goal), pa: at(u.path),
      o: { t: u.order.type }, cr: u.care.kind ? { k: u.care.kind } : {},
    }));
  }
  units() { return new Map([...this.owners.keys()].flatMap((p) => this.unitsOf(p)).map((u) => [u.id, u])); }
  /** The goods of a land {c: room, s: goods}; of one that has not begun those it will begin with; null for a plot nobody holds. */
  stock(p) { if (!this.owners.has(p)) return null; const s = this.own(p, 'stock') || this.read(`${CLAIMS}/land/${p}`).stock; return { c: s.room, s: s.goods }; }
  stations(p) { return this.own(p, 'stations'); }
  /** The nodes under a keeper's keys, those that messages took from as they left them (land.era renew). */
  #nodes(at) {
    const kept = this.read(at + 'nodes'), taken = this.read(at + 'taken'); if (kept === null || taken === null) return kept;
    const all = { ...kept }; // (what read() gave may be the reader's own copy: page.js keeps it)
    for (const [id, [amount, regrow = 0, by = 0]] of Object.entries(taken)) if (all[id]) all[id] = { ...all[id], amount, regrow, by };
    return all;
  }
  /** The nodes of plot p's keeping, whoever keeps them (`keeping`): the land that holds it, once it has begun, or chain.wild. Those of a land's own ground ended with it. */
  kept(p) { const at = this.keeping(p), all = this.#nodes(at); return all !== null && !this.begun(p) && at.startsWith(LAND) ? Object.fromEntries(Object.entries(all).filter(([, n]) => !n.own)) : all; }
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

// BLUEPRINTS (README.md, "Blueprints"). chain.plans keeps the parts as [shape, material, x, y, z, sx, sy, sz, turn, gate, colour] from the corner of their ground; what turns and moves one, and
// cuts it into orders to place that each hold themselves up, is a player's own work and stands here.
const rounded = (v) => Math.round(v * 1000) / 1000;
/** Half of what a part covers along x and along z, turned by `deg`. */
function reachOf(p, deg) {
  const d = ((deg % 360) + 360) % 360, [c, s] = d % 90 === 0 ? [d % 180 === 0 ? 1 : 0, d % 180 === 0 ? 0 : 1] : [Math.abs(Math.cos((d * Math.PI) / 180)), Math.abs(Math.sin((d * Math.PI) / 180))];
  return [(p.sx * c + p.sz * s) / 2, (p.sx * s + p.sz * c) / 2];
}
/** Parts as the game's tools take them -> as chain.plans `save` takes them in `parts`. */
export const plansParts = (parts) => parts.map((p) => [p.shape, p.material, ...[p.x, p.y || 0, p.z, p.sx, p.sy, p.sz].map((v) => Math.round(v * 1e4)), Math.round((p.rot || 0) * 1e3), !!p.gate, (p.color || '').toLowerCase()]);
/** The parts of a blueprint `bp` (LandsReader.blueprint) as they stand on a land with the corner of their ground at x, z, turned by rot (0, 90, 180 or 270): what the game's place_blueprint places. */
export function turnedParts(bp, { x, z, rot = 0 }) {
  if (![0, 90, 180, 270].includes(rot)) throw new Error('rot must be 0, 90, 180 or 270');
  const [c, s] = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] }[rot];
  const all = bp.parts.map(([shape, material, px, py, pz, sx, sy, sz, turn, gate, colour]) => ({ shape, material, x: (px * c + pz * s) / 1e4, y: py / 1e4, z: (pz * c - px * s) / 1e4, sx: sx / 1e4, sy: sy / 1e4, sz: sz / 1e4, rot: (turn / 1e3 + rot) % 360, gate, color: colour || null }));
  const X = Math.min(...all.map((p) => p.x - reachOf(p, p.rot)[0])), Z = Math.min(...all.map((p) => p.z - reachOf(p, p.rot)[1]));
  return all.map((p) => ({ ...p, x: rounded(p.x - X + x), z: rounded(p.z - Z + z) }));
}
/** The same parts, each after every other that may hold it (its top at the foot of this one, over a common piece of ground), else in the order they had: any first few of them hold themselves up. */
export function heldFirst(parts, gap = 0.15) {
  const box = parts.map((p) => [p.x, p.z, ...reachOf(p, p.rot)]), out = [], state = parts.map(() => 0);
  const under = (i) => parts.map((_, j) => j).filter((j) => j !== i && Math.abs(parts[j].y + parts[j].sy - parts[i].y) <= gap + 1e-9 && Math.abs(box[i][0] - box[j][0]) < box[i][2] + box[j][2] && Math.abs(box[i][1] - box[j][1]) < box[i][3] + box[j][3]);
  const visit = (i) => { if (state[i]) return; state[i] = 1; if (parts[i].y > 0.05) for (const j of under(i)) visit(j); out.push(parts[i]); };
  parts.forEach((_, i) => visit(i));
  return out;
}
/**
 * How a blueprint is placed: in orders of up to 40 parts, one a block. g: a Lands of its own that holds a node's snapshot (README.md, "Why an order was refused"): it is played on there, with goods enough, and thrown away.
 * -> {orders: one after the other, as the game's tools write them: Lands.build takes them so, and the land's entry `build` on a chain takes landOrder(g.num, order); cost: of all of it, missing: of that in the stock now, refused: null, or {part, text}: the first that the land refuses (part -1: there is no such blueprint or land), blocks: how many orders or were given before that}.
 * It is not all or nothing, as in the game: each order is, and between two of them the land lives on, so a later one can be refused though all were taken here.
 */
export function placing(g, plot, bp, at) {
  if (!g.num) g.known();
  const none = !bp ? 'there is no such blueprint in this collection' : !g.owners.has(plot) ? 'nobody holds that plot' : '';
  if (none) return { blocks: 0, cost: {}, missing: {}, orders: [], refused: { part: -1, text: none } };
  const parts = heldFirst(turnedParts(bp, at)), have = g.own(plot, 'stock').goods, orders = [];
  const cost = bp.cost, missing = Object.fromEntries(Object.entries(cost).map(([k, n]) => [k, n - (have[k] || 0)]).filter(([, n]) => n > 0));
  const done = (refused) => ({ blocks: orders.length, cost, missing, orders, refused });
  g.put(plot, 'stock', { goods: Object.fromEntries(Object.keys(cost).map((k) => [k, 1e9])), room: 1e12 });
  // each block an order and then the land's turn, as its owner gives them: a land that misses a block has less fuel for its orders
  const next = () => { const t = g.turn(plot); if (t.ending !== 0) throw new Error(t.text); g.block(); };
  const less = (order, text) => order.parts.length > 1 && /place fewer|used what they may/.test(text);
  g.block(); next();
  for (let i = 0, n = 40; i < parts.length; ) {
    const order = { type: 'place', parts: parts.slice(i, i + n) }, p = g.plan(plot, order);
    // too much for one order, for the ground they cover or what stands there: fewer
    if (p.ending !== 0 && less(order, p.text)) { n = Math.max(1, Math.min(n, order.parts.length) - 5); continue; }
    if (p.ending !== 0) { const k = /^part (\d+)/.exec(p.text); return done({ part: i + (k ? Number(k[1]) : 0), text: p.text }); }
    order.parts = order.parts.map((q, j) => (p.result.said.on[j] >= 0 ? { ...q, on: p.result.said.on[j] } : q));
    const r = g.build(plot, order);
    if (r.ending !== 0 && less(order, r.text)) { n = Math.max(1, order.parts.length - 5); next(); continue; }
    if (r.ending !== 0) return done({ part: i, text: r.text });
    orders.push(order); i += order.parts.length; n = 40;
    next();
  }
  return done(null);
}

const inboxOf = (name) => (name === WILD ? WILD_INBOX : name === MARKET ? MARKET_INBOX : name === CLAIMS ? CLAIMS_INBOX : name.startsWith(PLANS + '.') ? PLANS_INBOX : LAND_INBOX);
/** What a rule that runs at every block has (rules.js RULES.share), which is all that a program has in a block. */
const RULE_FUEL = RULES_OF.share;
/** The programs by the key of their text: name, reach, and a rule that each participant has a copy of. */
const RULES = { land: [LAND, LAND_REACH, true], world: [WORLD, WORLD_REACH], claims: [CLAIMS, CLAIMS_REACH], wild: [WILD, WILD_REACH], build: [BUILD, BUILD_REACH], works: [WORKS, WORKS_REACH], market: [MARKET, MARKET_REACH], plans: [PLANS, PLANS_REACH, true], terrain: [TERRAIN, TERRAIN_REACH] };
/** The rule a name is of: itself, or the one it is a copy of. */
const ruleOf = (name) => (name.startsWith(LAND + '.') ? LAND : name.startsWith(PLANS + '.') ? PLANS : name);
const REACH = Object.fromEntries(Object.values(RULES).map(([name, reach]) => [name, reach]));
/** The half of a unit's record that other lands read (land.era `save`: the key `seen`). */
const SEEN = ['carry', 'foe', 'hp', 'id', 'kind', 'weapon', 'x', 'z'];

/** A name, a description or a colour that is no text, in the game's words, before anything is signed: the language cannot ask a value's kind, and a raw order is refused with the interpreter's words. -> what `Lands.call` answers, or null. */
export function wrongNames(x, change = false) {
  const text = (v) => v === undefined || typeof v === 'string', wrong = x === null || typeof x !== 'object' || Array.isArray(x) ? 'an order for names is a record' : change ? (x.player === null || text(x.player) ? ['name', 'description', 'color'].filter((k) => x[k] !== null && !text(x[k])).map((k) => k + ' must be a string')[0] : 'Invalid name.') : text(x.name) ? null : 'Invalid name.';
  return wrong ? { ending: ENDING.fault, fuel: 0, line: 0, memory: 0, reads: { chars: 0, keys: 0 }, reason: 214, result: null, text: wrong, writes: [] } : null;
}

export class Lands extends LandsReader {
  #programs; #table; #others = [];
  height = 1;
  // THE MESSAGES, as the chain treats them (messages.js), but its budgets: a run that ends ok sends; at the start of the next block each is applied in a run
  // of its own, in the order of their blocks, senders and numbers. fate(m, tries): 'applied', 'refused', 'lost', or 'late' (it waits a block more).
  waiting = []; fates = new Map(); last = new Map(); applied = [];
  fate = null; miss = null; ruled = null;
  /** texts: the programs' by name, or a Lands whose compiled programs this one takes. */
  constructor(texts) {
    const { land, world, claims = null, wild = null, build = null, works = null, market = null, plans = null, terrain = null } = texts;
    super(null, (k) => this.state.get(k), new Map());
    this.state = new StateStore();
    if (texts instanceof Lands) { this.#programs = texts.#programs; this.#table = texts.#table; for (const k of ['itself', 'old', 'reaches', 'wild']) this[k] = texts[k]; this.lot = (m) => sha256(`${this.height} ${m.from} ${m.number}`); this.makers = new Map(); return; }
    const made = (text, what) => { const c = compile(text, ERA); if (!c.ok) throw new Error(`${what} is refused: ${c.reason} ${c.text} (line ${c.line})`); return c.program; };
    this.#programs = Object.fromEntries(Object.entries({ land, world, claims, wild, build, works, market, plans, terrain }).filter(([, text]) => text !== null).map(([k, text]) => [RULES[k][0], made(text, k + '.era')]));
    this.wild = wild !== null; this.old = claims === null; this.itself = terrain !== null; this.makers = new Map(); const reaches = this.old ? { ...REACH, [WILD]: OLD_WILD_REACH } : REACH; this.reaches = reaches;
    this.lot = (m) => sha256(`${this.height} ${m.from} ${m.number}`); // the lot of a message, as the chain gives it by the block's draw (messages.js lotOf): a test's own
    // what a call or a message by name finds, as the chain's registry says it: a copy of the lands' rule is the rule, and its inbox is what a sender pays for
    this.#table = { resolve: (name) => {
      const of = ruleOf(name), program = this.#programs[of];
      if (program === undefined) return null;
      return { program, reach: reaches[of], owner: 'chain', era: ERA, ...(of === LAND || of === PLANS ? { as: name, own: name + '/' } : {}), ...(of === LAND || of === WILD || of === MARKET || of === CLAIMS || of === PLANS ? { inbox: inboxOf(name) } : {}) };
    } };
  }
  /** Another text for every land, from its next call: what a vote does. */
  replace(land) {
    const c = compile(land, ERA);
    if (!c.ok) throw new Error(`the lands' new text is refused: ${c.text} (line ${c.line})`);
    this.#programs[LAND] = c.program;
  }
  /** A call of `entry` of a program (a rule's own name, or a copy's), as the chain runs an order of `who`; its writes applied when it ends ok. */
  call(name, entry, input, who, fuel = LIMITS_V2.fuel, message = null, shown = LIMITS_V2.fuel) {
    const reads = { keys: 0, chars: 0 }, state = this.state, of = ruleOf(name);
    const get = (k) => { const v = state.get(k); if (v !== undefined) { reads.keys++; reads.chars += k.length + v.length; } return v; };
    const text = canon(input), t0 = performance.now();
    const r = run(this.#programs[of], text, {
      version: ERA, fuel, shown, memory: LIMITS_V2.memory, store: { get, scan: (p, a, n, b) => state.scan(p, a, n, b) }, reach: this.reaches[of],
      programs: this.#table, before: this.before, signer: message ? null : who, caller: message ? message.from : who, owner: 'chain', name, own: name + '/', entry, hidden: '~', height: this.height,
      sent: { last: this.last.get(name) || 0, known: this.last.get(name) || 0, fate: (from, n) => this.fateOf(from, n) }, ...(message ? { deliver: [message] } : {}),
    });
    const ms = performance.now() - t0;
    if (r.ending === ENDING.ok) {
      state.apply(r.writes);
      for (const m of r.messages || []) { this.waiting.push({ ...m, from: name, block: this.height }); this.last.set(name, m.number); }
    }
    return { ending: r.ending, reason: r.reason, text: r.text, line: r.line, fuel: r.fuel, memory: r.memory, ms, reads, writes: r.writes || [], result: r.result ? parseCanon(r.result) : null };
  }
  /** What became of message n of a program, as a program asks (sent()). */
  fateOf(from, n) { return this.#fateOf(from, n); }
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
        const r = this.call(m.to, box.entry, null, null, box.fuel, { block: m.block, carry: m.carry, ...(box.draw ? { draw: this.lot(m) } : {}), from: m.from, fuel: box.fuel, number: m.number, payer: m.payer, value: m.value });
        if (r.ending !== ENDING.ok) f = { reason: r.reason || 366, state: 'lost' };
        this.applied.push({ from: m.from, to: m.to, number: m.number, value: parseCanon(m.value), fuel: r.fuel, ending: r.ending, reason: r.reason, text: r.text });
      }
      this.fates.set(m.from + ' ' + m.number, { block: this.height, what: f });
      if (m.to === CLAIMS && f.state === 'applied') this.known();
    }
    this.rule();
  }
  /** The run of chain.claims that a block begins with, after its messages and before its orders ("A land is given up"), and in a World that makes itself those of chain.wild and chain.world after it (`makers`): the chain's own, by their names, as of every rule that says `every`. miss(height, name): a test's blocks in which one has no room. */
  rule() {
    if (this.old) return null;
    // (a lot drawn in this block had of the program's fuel first, and fuel() does not say so)
    const run = (name) => (this.miss !== null && this.miss(this.height, name) ? null : this.call(name, 'main', { height: this.height }, 'chain', RULE_FUEL - this.applied.reduce((n, m) => (m.to === name ? n + m.fuel : n), 0), null, RULE_FUEL));
    const r = run(CLAIMS); if (this.itself) for (const name of [WILD, WORLD]) this.makers.set(name, run(name));
    if (r === null) return null;
    this.ruled = r; const at = CLAIMS + '/holders', held = this.state.get(at);
    if (held !== undefined && this.owners.size !== parseCanon(held).filter((w) => w !== '').length) this.known();
    return r;
  }
  /** The new messages a land's inbox has no place for (messages.js admit): the first of every sender before the second of any, the senders in an order drawn each block. */
  #pastQueue(list) {
    const out = new Set(), boxes = new Map();
    for (const m of list) { if (!boxes.has(m.to)) boxes.set(m.to, []); boxes.get(m.to).push(m); }
    for (const [to, all] of boxes) {
      const box = inboxOf(to);
      if (this.#programs[ruleOf(to)] === undefined) { for (const m of all) out.add(m); continue; }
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
  setup(input, { ticks = 1, lands = {}, names = {}, owner = holderOf } = {}) {
    this.num = input.num;
    let r;
    for (const [entry, x] of this.old ? [] : worldSteps(input, { lands, ticks })) { r = this.call(WORLD, entry, x, 'maker'); if (r.ending !== ENDING.ok) return r; }
    // (on a chain a block later; here nothing is kept of a last block yet, so each program reads the others' keys as they are)
    for (const [entry, x] of this.old ? oldSteps(input, { lands, owner, ticks }) : claimSteps(input, { names, owner })) {
      if (entry === 'land') this.owners.set(x.plot, x.owner);
      r = this.call(this.old ? WORLD : CLAIMS, entry, x, 'maker');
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
  /** A World that makes itself, from the block after its genesis on. -> the block from which a land can be claimed */
  begin(most = 100) {
    if (!this.itself) throw new Error('a World without chain.terrain is made by setup');
    this.height = 0; this.#keep();
    while (this.read(CLAIMS + '/sealed') === null) { if (this.height >= most) throw new Error('the World is not made after ' + most + ' blocks: ' + [this.ruled, ...this.makers.values()].map((r) => r && r.text).join(' | ')); this.block(); }
    this.known(); return this.height;
  }
  /** The lands of a setup as those of a chain that began them in the block `height`: no block without a turn lies behind them. sealed: the block in which that chain sealed chain.claims (its key `open`). */
  begunAt(height, sealed = height) {
    this.height = height; if (!this.old && this.state.get(CLAIMS + '/open') !== undefined) this.state.apply([[CLAIMS + '/open', canon(sealed)]]);
    for (const p of this.owners.keys()) this.put(p, 'pace', { ...this.own(p, 'pace'), awake: height });
    this.#keep();
  }
  nodesGiven(input) { return claimSteps(input).filter(([e]) => e === 'land').flatMap(([, x]) => x.nodes.map((n) => n[0])); }
  /** The nodes of every keeper; without wild.era, those of ground no land holds as they began: nothing changes them. */
  nodes() { return [...super.nodes(), ...this.#others]; }
  who(plot, who) { return who === undefined || who === 'land' + plot ? this.owners.get(plot) : who; }
  /** A participant without a land asks for one: x {name}. The plot is drawn in the next block; from the block after it `turn` begins the land, which takes two (README.md, "A land is claimed"). */
  claim(who, x = {}) { return wrongNames(x) || this.call(CLAIMS, 'claim', x, who); }
  /** Names changed: x {player, name, description, color}. */
  rename(plot, x, who) { return wrongNames(x, true) || this.call(CLAIMS, 'rename', x, this.who(plot, who)); }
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
  /** Trade (README.md, "The market"): {type: 'offer', give, want, plans, to} | {type: 'accept' | 'cancel', offer}, and what a node says to it before anything is signed. */
  trade(plot, order, who) { return this.call(this.name(plot), 'trade', order, this.who(plot, who)); }
  planTrade(plot, order) { return this.call(MARKET, 'plan', { order, plot }, null); }
  /** The participant's collection of blueprints ("Blueprints"): 'save', 'forget' or 'take'. */
  plans(plot, entry, x = {}, who) { return this.call(PLANS + '.' + this.owners.get(plot), entry, x, this.who(plot, who)); }
  /** Anybody's: a piece of what still falls on a land whose owner is gone (README.md, "What falls"). */
  collapse(plot, who) { return this.call(this.name(plot), 'collapse', {}, this.who(plot, who)); }
  /** What a player's AI asks a node before it signs: on the state as the last block left it. */
  plan(plot, order) { return this.call(BUILD, 'plan', { order: landOrder(this.num, order), plot }, null); }
  /** What of the refund of such an order would find no room in the storage now: goods, {} when all does. Asked before the order is signed, it is what notices.js wants of it. */
  lost(plot, order) { return this.call(BUILD, 'lost', { order: landOrder(this.num, order), plot }, null); }
  /** The keys and values of a land under its name, sorted. */
  pairs(plot) { const n = this.name(plot) + '/'; return [...this.state.pairs()].filter(([k]) => k.startsWith(n)).map(([k, v]) => [k.slice(n.length), v]).sort((a, b) => (a[0] < b[0] ? -1 : 1)); }
}

/** A state seen through its get(key): what is written stays in here, in two layers, that of the block at hand and those of blocks played before it. No scan: no order of a participant's needs one. */
class Above {
  #below; #old = new Map(); #new = new Map();
  constructor(get) { this.#below = get; const was = (k) => { const v = this.#old.has(k) ? this.#old.get(k) : get(k); return v === null ? undefined : v; }; this.previous = { get: was, scan: this.scan }; }
  get(k) { return this.#new.has(k) ? this.#new.get(k) ?? undefined : this.previous.get(k); }
  scan() { throw new Error('an order that is only asked cannot look through the keys'); }
  apply(writes) { for (const [k, v] of writes) this.#new.set(k, v); }
  get open() { return true; }
  settle() { for (const [k, v] of this.#new) this.#old.set(k, v); this.#new.clear(); }
  clear() { this.#new.clear(); this.#old.clear(); }
  mark() { return new Map(this.#new); }
  back(kept) { this.#new = new Map(kept); }
}
/**
 * ASKED FIRST (README.md, "The page and the player's AI"): the programs' own entries run on the state of a node, or of a bench, without a copy of it and without touching it. What an order would answer
 * in the next block, it answers here, several after one another as in one block; `next()` goes on to the block after, `clear(height)` forgets it all. texts: as Lands; get(key): the state; fate(from, n): what became
 * of a message ({reason, state} or null), of which only a claim asks.
 */
export class Asking extends Lands {
  constructor(texts, get, { fate = () => null } = {}) { super(texts); this.state = new Above(get); this.fateOf = fate; this.last = { get: () => 2 ** 50, set() {} }; }
  /** Begins anew: the next block of a state of block `height`. */
  clear(height) { this.state.clear(); this.waiting = []; this.height = height + 1; return this.known(); }
  /** The block after, in which the land `plot` had its turn: only the count of its blocks and what the turn finds when nobody is about are played, not its ticks. */
  next(plot) { if (this.owners.has(plot) && this.begun(plot)) this.put(plot, 'pace', { ...this.own(plot, 'pace'), awake: this.height, careful: 0 }); this.state.settle(); this.waiting = []; this.height++; return this; }
  goods(plot, goods, room) { this.put(plot, 'stock', { goods, room }); }
  /** Another one that begins where this one stands, for a trial that is thrown away. */
  over() { return new Asking(this, (k) => this.state.get(k), { fate: this.fateOf }).clear(this.height - 1); }
  /** What the block at hand has so far; put back, an order asked since then is as if it had not been. */
  mark() { const kept = this.state.mark(), { waiting } = this; return () => { this.state.back(kept); this.waiting = waiting; }; }
}
