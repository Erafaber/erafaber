// The loader of the game's programs (blockchain/game/README.md): the Era sources as the chain takes them, and a
// world that runs them in the box exactly as the chain runs a rule at every block (rules.js blockStart: the same
// options, the store of the chain's state with its digest) and as it runs a land's call. Plain ES module, the same
// in Node and in a browser; it imports nothing from the game (sim/) and nothing of it is imported by blockchain/src.
//
//   const g = new GameWorld({game, move, mode})   game: the text of game.era (its three programs, programsOf); move: of
//                                                 move.era (optional); mode 'regions' (the default: a node that runs the
//                                                 regions apart, a run a group a tick) or 'chain' (the rule's one run)
//   g.setup(input)                                the World set up from situations.mjs setupOf (world coordinates): the
//                                                 setup entry, a region entry a region (its things in its frame), seal
//   g.order(plot, units, order, caller)           a land's order (its points in world coordinates): {ending, ...}
//   g.craft(plot, recipe, times, caller)          a land's craft
//   g.equip(plot, unit, weapon, caller)           a land's weapon given or put back
//   g.tick()                                      the ticks of a block: {ending, fuel, ms, result: {ok, ev, runs, ...}}
//   g.units(), g.stock(p), g.stations(p), g.nodes(), g.loot(), g.water(p), g.grid(), g.progress()   read, in world coordinates
//   g.regionDigest(r), g.worldDigest(), g.digest()   a region's digest from its keys alone, the World's from theirs, the chain's
import { run, compile, ENDING, LIMITS_V2 } from '../src/box.js';
import { StateStore } from '../src/state-store.js';
import { RULES } from '../src/limits.js';
import { canon, parseCanon } from '../src/canon.js';
import { sha256 } from '../src/sha256.js';

/** The slots of a group's regions in chain.region's input (g0 to g24: the 25 regions of the test World). */
export const SLOTS = Array.from({ length: 25 }, (_, i) => 'g' + i);
/** What the game's programs may read and write: chain.game (the rule) and chain.land (a land's calls, the setup) the
 * World's keys; chain.region a group's regions (named in its input) and the World's numbers; move.era move/ too. */
export const GAME_REACH = Object.freeze({ read: ['game/*'], write: ['game/*'] });
export const LAND_REACH = GAME_REACH;
export const REGION_REACH = Object.freeze({ read: ['game/cfg', 'game/lim', 'game/tn', ...SLOTS.map((s) => `game/{input.${s}}/*`)].sort(), write: SLOTS.map((s) => `game/{input.${s}}/*`).sort() });
export const MOVE_REACH = Object.freeze({ read: ['game/*', 'move/*'], write: ['move/*'] });
export const GAME_NAME = 'game';
export const REGION_NAME = 'region';
export const LAND_NAME = 'land';
export const MOVE_NAME = 'move';
/** The chain's own keys (registry.js HIDDEN), hidden from every program. */
const HIDDEN = '~';
const SEED = 'chain';

/** The language versions of the programs: Era version 4 (the box's path search, fuel(), the decimals); move.era 2. */
export const GAME_ERA = 4;
export const REGION_ERA = 4;
export const LAND_ERA = 4;
export const MOVE_ERA = 2;
/** The programs as a genesis lists them (registry.js seed shape): {era, name, reach, source}. */
export const gameSeed = (source) => ({ era: GAME_ERA, name: GAME_NAME, reach: GAME_REACH, source });
export const regionSeed = (source) => ({ era: REGION_ERA, name: REGION_NAME, reach: REGION_REACH, source });
export const landSeed = (source) => ({ era: LAND_ERA, name: LAND_NAME, reach: LAND_REACH, source });
export const moveSeed = (source) => ({ era: MOVE_ERA, name: MOVE_NAME, reach: MOVE_REACH, source });

/** game.era holds three programs: the rule (chain.game), from REGION_MARK a group's tick (chain.region), from LAND_MARK a
 * land's entries and the setup (chain.land): a source holds at most 65,536 characters. */
export const REGION_MARK = '// ==== chain.region';
export const LAND_MARK = '// ==== chain.land';
export function programsOf(text) {
  const i = text.indexOf('\n' + REGION_MARK), j = text.indexOf('\n' + LAND_MARK);
  if (i < 0 || j < i) throw new Error('game.era: no line ' + REGION_MARK + ' before ' + LAND_MARK);
  return { game: text.slice(0, i + 1), region: text.slice(i + 1, j + 1), land: text.slice(j + 1) };
}
const compiled = (text, era, what) => {
  const c = compile(text, era);
  if (!c.ok) throw new Error(`${what} is refused: ${c.reason} ${c.text} (line ${c.line})`);
  return c.program;
};
/** The input of a group's tick (game.era chain.game inputOf): its regions, also in the slots its reach names. */
export function groupInput(rs, t, sh, rel = [], mb = 0) {
  const x = { mb, rel, rs, sh, t };
  rs.forEach((r, i) => { x[SLOTS[i]] = String(r); });
  return x;
}

// ---------------------------------------------------------------- the World's frames (world coordinates in the scale)

/** Region r's frame: its corner in world coordinates (the land's corner less a wild strip). */
export function frameOf(num, r) {
  const W = num.world;
  return { x: (r % W.grid) * W.step, z: Math.floor(r / W.grid) * W.step, w: W.plot + 2 * W.wild };
}
/** The region whose ground holds a point (the land and half of each wild strip beside it). */
export function regionOf(num, x, z) {
  const W = num.world, ax = (v) => Math.min(W.grid - 1, Math.max(0, Math.floor((v - W.wild / 2) / W.step)));
  return ax(z) * W.grid + ax(x);
}
/** The input of the setup (game.era chain.land): the World's own, then each region's things in its frame, then seal. */
export function setupSteps(input, rule = 0) {
  const num = input.num, R = num.world.plots, inf = num.nav.inflate, cell = num.nav.cell;
  const common = { n: input.n, num, rule, share: input.share, tick: input.tick };
  const meets = (f, x, z, ext) => x + ext >= f.x - cell && x - ext < f.x + f.w + cell && z + ext >= f.z - cell && z - ext < f.z + f.w + cell;
  const rs = input.rs || [];
  const water = rs.filter((n) => num.nt[n[2]].wa);
  const regions = [];
  for (let r = 0; r < R; r++) {
    const f = frameOf(num, r), lx = (v) => v - f.x, lz = (v) => v - f.z;
    const plots = [];
    for (const pl of input.plots) {
      const own = pl.p === r;
      const pa = pl.pa.filter((a) => own || meets(f, a[1], a[2], Math.hypot(a[3], a[4]) / 2 + inf)).map((a) => [a[0], lx(a[1]), lz(a[2]), ...a.slice(3)]);
      const st = pl.st.map((a, i) => ({ a, i })).filter(({ a }) => own || meets(f, a[2], a[3], Math.hypot(num.stations[a[1]].sx, num.stations[a[1]].sz) / 2 + inf));
      // a station keeps its place in its land's list (its order is the game's: beds and traps are looked at in it)
      if (own) plots.push({ p: pl.p, pa, st: st.map(({ a }) => [a[0], a[1], lx(a[2]), lz(a[3]), a[4], a[5]]) });
      else if (pa.length || st.length) plots.push({ p: pl.p, pa, st: st.map(({ a }) => [a[0], a[1], lx(a[2]), lz(a[3]), a[4], a[5]]) });
    }
    regions.push({
      r, o: input.owners[r], sp: [lx(input.sp[r][0]), lz(input.sp[r][1])],
      units: input.units.filter((u) => u[3] === r).map((u) => [...u.slice(0, 4), lx(u[4]), lz(u[5]), ...u.slice(6)]),
      stock: (input.stock && input.stock[r]) || {},
      nodes: rs.filter((n) => regionOf(num, n[3], n[4]) === r).map((n) => [n[0], n[1], n[2], lx(n[3]), lz(n[4]), ...n.slice(5)]),
      wn: water.map((n) => [n[0], lx(n[3]), lz(n[4]), n[7]]),
      shapes: input.nodes.filter((n) => meets(f, n[0], n[1], n[2] + inf)).map((n) => [lx(n[0]), lz(n[1]), n[2]]),
      plots,
    });
  }
  return { common, regions };
}
/** A unit's places shifted by (dx, dz) (game.era shiftU), a new record. */
export function shifted(u, dx, dz) {
  const v = JSON.parse(JSON.stringify(u));
  v.x += dx; v.z += dz;
  if (v.g.length === 2) v.g = [v.g[0] + dx, v.g[1] + dz];
  v.pa = v.pa.map((q, i) => q + (i % 2 ? dz : dx));
  if ('x' in v.o) { v.o.x += dx; v.o.z += dz; }
  if (v.cr && v.cr.k) { v.cr.x += dx; v.cr.z += dz; if (v.cr.bf.length === 2) v.cr.bf = [v.cr.bf[0] + dx, v.cr.bf[1] + dz]; }
  if (v.wo && 'x' in v.wo) { v.wo.x += dx; v.wo.z += dz; }
  return v;
}

/** What a state of the game holds, read in world coordinates: from any pairs(prefix?) and get(key) (a GameWorld's
 * store, a node of the chain). */
export class GameReader {
  #num = null;
  constructor(get, pairs, scan = null) { this.get = get; this.pairs = pairs; this.scan = scan; }
  read(key) { const v = this.get(key); return v === undefined || v === null ? null : parseCanon(v); }
  get num() { if (!this.#num) this.#num = this.read('game/num'); return this.#num; }
  under(prefix) {
    if (this.scan) return this.scan(prefix).map((k) => [k, parseCanon(this.get(k))]);
    const out = [];
    for (const [k, v] of this.pairs()) if (k.startsWith(prefix)) out.push([k, parseCanon(v)]);
    return out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }
  /** Every unit: id -> unit, its places in world coordinates. */
  units() {
    const num = this.num, out = new Map();
    for (let r = 0; r < num.world.plots; r++) { const f = frameOf(num, r); for (const [, u] of this.under(`game/${r}/u/`)) out.set(u.id, shifted(u, f.x, f.z)); }
    return out;
  }
  stock(p) { return this.read(`game/${p}/k`); }
  stations(p) { const f = frameOf(this.num, p); return this.under(`game/${p}/t/`).map(([, s]) => ({ ...s, x: s.x + f.x, z: s.z + f.z })).sort((a, b) => a.q - b.q); }
  parts(p) { const f = frameOf(this.num, p), b = this.read(`game/${p}/p`); return b ? b.pa.map((e) => ({ ...e, x: e.x + f.x, z: e.z + f.z })) : []; }
  nodes() { const num = this.num, out = []; for (let r = 0; r < num.world.plots; r++) { const f = frameOf(num, r); for (const [, n] of this.under(`game/${r}/d/`)) out.push({ ...n, x: n.x + f.x, z: n.z + f.z, q: r }); } return out; }
  loot() { const num = this.num, out = []; for (let r = 0; r < num.world.plots; r++) { const f = frameOf(num, r); for (const [, l] of this.under(`game/${r}/l/`)) out.push({ ...l, x: l.x + f.x, z: l.z + f.z }); } return out.sort((a, b) => (a.k < b.k ? -1 : 1)); }
  water(p) { const f = frameOf(this.num, p), fr = this.read(`game/${p}/f`); return { o: fr.wo.map((s) => [s[0], s[1], s[2] + f.x, s[3] + f.z, s[4]]), u: fr.pu.map((s) => [s[0], s[1] + f.x, s[2] + f.z]) }; }
  shots() { const num = this.num, out = []; for (let r = 0; r < num.world.plots; r++) { const f = frameOf(num, r); for (const [, s] of this.under(`game/${r}/h/`)) out.push({ ...s, x: s.x + f.x, z: s.z + f.z }); } return out.sort((a, b) => a.k - b.k); }
  /** The walk grid of the World as the regions keep it: each cell from the region whose ground holds it. */
  grid() {
    const num = this.num, N = num.nav.cells, C = num.nav.cell, T = num.nav.tile, PI = num.nav.per;
    const FT = frameOf(num, 0).w / C / T, out = new Uint8Array(N * N), tiles = new Map();
    for (let r = 0; r < num.world.plots; r++) for (const [k, v] of this.under(`game/${r}/n/`)) tiles.set(k, v);
    for (let cz = 0; cz < N; cz++) for (let cx = 0; cx < N; cx++) {
      const r = regionOf(num, cx * C + C / 2, cz * C + C / 2), f = frameOf(num, r), fx = cx - f.x / C, fz = cz - f.z / C;
      const t = tiles.get(`game/${r}/n/${fz * FT + Math.floor(fx / T)}`);
      const i = fx % T;
      out[cz * N + cx] = t ? Math.floor(t[Math.floor(i / PI)] / 32 ** (i % PI)) % 32 : 0;
    }
    return out;
  }
  /** Where the World's tick stands: [the last tick every region ended, the group in progress (its index), its part (0
   * none, 1 units, 2 shots), its next unit or shot]. */
  progress() {
    const w = this.read('game/w');
    if (!w.p) return [w.t, 0, 0, 0];
    for (let i = 0; i < w.gs.length; i++) {
      const c = this.read(`game/${w.gs[i].rs[0]}/c`);
      if (c.t <= w.t) return [w.t, i, c.ph, c.i];
    }
    return [w.t + 1, 0, 0, 0];
  }
  /** The keys and values of region r, in order: what its digest is made from. */
  regionPairs(r) { const p = `game/${r}/`; return [...this.pairs()].filter(([k]) => k.startsWith(p)).sort((a, b) => (a[0] < b[0] ? -1 : 1)); }
  commonPairs() { return [...this.pairs()].filter(([k]) => !/^game\/\d+\//.test(k)).sort((a, b) => (a[0] < b[0] ? -1 : 1)); }
  /** A region's digest, from its keys alone: SHA-256 of its pairs' canonical text. */
  regionDigest(r) { return digestOfPairs('erafaber-region:v1\n' + r, this.regionPairs(r)); }
  /** The World's digest: SHA-256 of the World's own keys' digest and every region's, in order (the tree is row 15). */
  worldDigest() {
    const parts = [digestOfPairs('erafaber-world-own:v1', this.commonPairs())];
    for (let r = 0; r < this.num.world.plots; r++) parts.push(this.regionDigest(r));
    return sha256('erafaber-world:v1\n' + parts.join('\n'));
  }
}
/** The digest of a list of pairs (key, value text), in their order. */
export function digestOfPairs(head, pairs) { return sha256(head + '\n' + pairs.map(([k, v]) => JSON.stringify(k) + ' ' + v + '\n').join('')); }

export class GameWorld extends GameReader {
  #state = new StateStore();
  #game; #region; #land; #move; #table; #share; #mode;
  reads = { keys: 0, chars: 0 };
  constructor({ game: text, move = null, share = RULES.share, mode = 'regions' } = {}) {
    super((k) => this.#state.get(k), () => this.#state.pairs(), (p) => this.#state.scan(p, null, 1 << 30));
    const p = programsOf(text);
    this.#game = compiled(p.game, GAME_ERA, 'game.era chain.game');
    this.#region = compiled(p.region, REGION_ERA, 'game.era chain.region');
    this.#land = compiled(p.land, LAND_ERA, 'game.era chain.land');
    if (move !== null) this.#move = compiled(move, MOVE_ERA, 'move.era');
    this.#table = {
      ['chain.' + GAME_NAME]: { source: p.game, reach: GAME_REACH, owner: SEED, era: GAME_ERA },
      ['chain.' + REGION_NAME]: { source: p.region, reach: REGION_REACH, owner: SEED, era: REGION_ERA },
      ['chain.' + LAND_NAME]: { source: p.land, reach: LAND_REACH, owner: SEED, era: LAND_ERA },
    };
    if (move !== null) this.#table['chain.' + MOVE_NAME] = { source: move, reach: MOVE_REACH, owner: SEED, era: MOVE_ERA };
    this.#share = share;
    this.#mode = mode;
    this.sources = p;
  }
  get state() { return this.#state; }
  get size() { return this.#state.size; }
  get mode() { return this.#mode; }
  /** A run of program p (entry, input value, who signs and calls), its writes applied when it ends ok. */
  #run(program, name, reach, entry, input, who, fuel) {
    const t0 = performance.now(), reads = this.reads, k0 = reads.keys, c0 = reads.chars;
    const r = run(program, canon(input), {
      version: program.version, fuel, memory: LIMITS_V2.memory,
      store: { get: (k) => { const v = this.#state.get(k); reads.keys++; if (v !== undefined) reads.chars += k.length + v.length; return v; }, scan: (p, a, n, b) => this.#state.scan(p, a, n, b) },
      reach, programs: this.#table, signer: who, caller: who, owner: SEED, name: 'chain.' + name, entry, hidden: HIDDEN,
    });
    const t1 = performance.now();
    if (r.ending === ENDING.ok) this.#state.apply(r.writes);
    const ms = t1 - t0, msApply = performance.now() - t1;
    return { ending: r.ending, reason: r.reason, text: r.text, line: r.line, fuel: r.fuel, memory: r.memory, ms, msApply, reads: { keys: reads.keys - k0, chars: reads.chars - c0 }, keys: r.writes ? r.writes.length : 0, chars: r.writes ? r.writes.reduce((n, [k, v]) => n + k.length + (v === null ? 0 : v.length), 0) : 0, writes: r.writes || [], result: r.result ? parseCanon(r.result) : null };
  }
  #landRun(entry, input, who) { return this.#run(this.#land, LAND_NAME, LAND_REACH, entry, input, who, LIMITS_V2.fuel); }
  /** The World set up (setupSteps): the first ending that is not ok, or seal's. */
  setup(input, who = 'setup') {
    const { common, regions } = setupSteps(input, this.#mode === 'chain' ? this.#share : 0);
    let r = this.#landRun('setup', common, who);
    if (r.ending !== 0) return r;
    for (const x of regions) { r = this.#landRun('region', x, who); if (r.ending !== 0) return r; }
    return this.#landRun('seal', {}, who);
  }
  /** Points of an order in world coordinates, given to the land in its region's frame. */
  localOrder(plot, order) {
    if (order.type !== 'move' && order.type !== 'guard') return order;
    const f = frameOf(this.num, plot);
    return { ...order, x: order.x - f.x, z: order.z - f.z };
  }
  order(plot, units, order, who) { return this.#landRun('order', { order: this.localOrder(plot, order), plot, units }, who); }
  craft(plot, recipe, times, who) { return this.#landRun('craft', { plot, recipe, times }, who); }
  equip(plot, unit, weapon, who) { return this.#landRun('equip', { plot, unit, weapon }, who); }
  /** A group's tick run apart (a node that runs the regions): k shares of a region, at most num.region.cap (game.era
   * chain.game shareOf: the same share as on one chain). */
  groupTick(rs, t, rel = []) { return this.groupTickOn(rs, t, Math.min(this.num.region.cap, rs.length * this.read('game/cfg').sh), rel); }
  /** A group's tick on a share of sh (the measurement's), num.region.grid of memory for its searches' copies. */
  groupTickOn(rs, t, sh, rel = []) {
    const r = this.#run(this.#region, REGION_NAME, REGION_REACH, 'tick', groupInput(rs, t, sh, rel, this.num.region.grid), SEED, sh);
    return { ...r, share: sh };
  }
  /** The ticks of a block (game/cfg n): in 'regions' mode each tick planned by chain.game's plan, then each group's
   * tick a run of its own; in 'chain' mode the rule's one run (chain.game main), as a chain runs it. */
  tick(height = 1) {
    if (this.#mode === 'chain') {
      const r = this.#run(this.#game, GAME_NAME, GAME_REACH, 'main', { height }, SEED, this.#share);
      const runs = r.result && r.result.runs ? r.result.runs.map((x) => ({ fuel: null, f: x.f, share: null, done: x.done, rs: x.rs, t: x.t, miss: x.miss, pn: x.pn, pc: x.pc })) : [];
      const ev = r.result && r.result.runs ? eventsOf(r.result.runs) : [];
      return { ...r, runs, result: r.result ? { ...r.result, ev, runs, miss: runs.reduce((n, x) => n + x.miss, 0), pn: runs.reduce((n, x) => n + x.pn, 0), pc: runs.reduce((n, x) => n + x.pc, 0) } : null };
    }
    const n = this.read('game/cfg').n, runs = [], plans = [];
    let ok = 0, stop = false, ending = 0, text = '', line = 0;
    for (let k = 0; k < n && !stop; k++) {
      const p = this.#run(this.#game, GAME_NAME, GAME_REACH, 'plan', { plan: true }, SEED, LIMITS_V2.fuel);
      plans.push(p);
      if (p.ending !== 0) { ending = p.ending; text = p.text; line = p.line; break; }
      const w = p.result;
      for (const g of w.gs) {
        if (this.read(`game/${g.rs[0]}/c`).t > w.t) continue;
        const r = this.groupTick(g.rs, w.t + 1, g.rel);
        runs.push({ ending: r.ending, fuel: r.fuel, f: r.result ? r.result.f : null, share: r.share, done: r.result ? r.result.done : false, rs: g.rs, t: w.t + 1, miss: r.result ? r.result.miss : 0, pn: r.result ? r.result.pn : 0, pc: r.result ? r.result.pc : 0, ms: r.ms, msApply: r.msApply, keys: r.keys, chars: r.chars, reads: r.reads, memory: r.memory, ev: r.result ? r.result.ev : [], evk: r.result ? r.result.evk : [], text: r.text, line: r.line });
        if (r.ending !== 0) { ending = r.ending; text = r.text; line = r.line; stop = true; break; }
        if (!r.result.done) { stop = true; break; }
      }
      if (!stop) ok++;
    }
    if (!stop && ending === 0) { const p = this.#run(this.#game, GAME_NAME, GAME_REACH, 'plan', { plan: false }, SEED, LIMITS_V2.fuel); plans.push(p); }
    const sum = (xs, f) => xs.reduce((a, x) => a + (f(x) || 0), 0);
    return {
      ending, text, line, runs, plans,
      fuel: sum(runs, (x) => x.fuel), planFuel: sum(plans, (x) => x.fuel), ms: sum(runs, (x) => x.ms) + sum(plans, (x) => x.ms), msApply: sum(runs, (x) => x.msApply) + sum(plans, (x) => x.msApply),
      keys: sum(runs, (x) => x.keys), chars: sum(runs, (x) => x.chars),
      result: { ok, ev: eventsOf(runs), runs, miss: sum(runs, (x) => x.miss), pn: sum(runs, (x) => x.pn), pc: sum(runs, (x) => x.pc), t: this.read('game/w').t },
    };
  }
  /** A path as the tick would plan it now (game.era chain.region route): points in world coordinates. */
  route({ fx, fz, tx, tz, p }) {
    const num = this.num, f = frameOf(num, p), rs = Array.from({ length: num.world.plots }, (_, i) => i);
    const r = this.#run(this.#region, REGION_NAME, REGION_REACH, 'route', { ...groupInput(rs, 0, 0), r: p, fx: fx - f.x, fz: fz - f.z, tx: tx - f.x, tz: tz - f.z, p }, 'viewer', LIMITS_V2.fuel);
    if (r.result) r.result.pts = r.result.pts.map((v, i) => v + (i % 2 ? f.z : f.x));
    return r;
  }
  /** The event form of movement (move.era): a land's order, the rule at a block, where a unit is. */
  moveOrder(input, who) { return this.#run(this.#move, MOVE_NAME, MOVE_REACH, 'order', input, who, LIMITS_V2.fuel); }
  moveSetup(input, who = 'setup') { return this.#run(this.#move, MOVE_NAME, MOVE_REACH, 'setup', input, who, LIMITS_V2.fuel); }
  moveTick(height) { return this.#run(this.#move, MOVE_NAME, MOVE_REACH, 'main', { height }, SEED, this.#share); }
  view(entry, input, which = 'game') {
    if (which === 'land') return this.#landRun(entry, input, 'viewer');
    if (which === 'game') return this.#run(this.#game, GAME_NAME, GAME_REACH, entry, input, 'viewer', LIMITS_V2.fuel);
    return this.#run(this.#move, MOVE_NAME, MOVE_REACH, entry, input, 'viewer', LIMITS_V2.fuel);
  }
  digest() { return this.#state.digest(); }
  /** Characters of the state's keys and values under a prefix (its size as the chain keeps it). */
  sizeOf(prefix = '') {
    let keys = 0, chars = 0;
    for (const [k, v] of this.#state.pairs()) if (k.startsWith(prefix)) { keys++; chars += k.length + v.length; }
    return { keys, chars };
  }
}
/** The events of group runs, a tick at a time in the World's order (each event's place, evk, the phase and the number
 * of the unit or shot that made it). */
export function eventsOf(runs) {
  const out = [];
  const byT = new Map();
  for (const r of runs) { if (!r.ev) continue; if (!byT.has(r.t)) byT.set(r.t, []); r.ev.forEach((e, i) => byT.get(r.t).push([r.evk[i], e])); }
  for (const t of [...byT.keys()].sort((a, b) => a - b)) for (const [, e] of byT.get(t).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) out.push(e);
  return out;
}

/** A unit's health or need as the game's double ([m, k], game.era): the number it stands for, exact. */
export const doubleOf = (d) => (d[0] === 0 ? 0 : d[0] * 2 ** -d[1]);
