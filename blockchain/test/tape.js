// THE OLD GAME AS IT ANSWERED (blockchain/README.md, "The recordings"). The chain was built beside a game that ran before it (sim/), and its tests compare the two at every step. What that game showed and
// answered is recorded (recorded/*.tape), and this module plays it back: `World` and `GameHost` have the fields and the calls of the old game's by the same names, but hold no rule of it. Each call is looked
// for on the tape: the one recorded there gives its recorded answer, and what it changed is changed here; any other call fails, with the text of both. So a test reads what the old game held after the very
// calls it made, or it does not go on.
//
//   new World({seed, scene})   a World of the old game (scene: a name of its own on the tapes, no more): units, nodes, plots, players, loot, regrow, market..., rows of plain fields. What a test writes into them itself goes to the tape with its next call, as a
//                         part of that call: another value written is another call. W.ask(name, ...) asks what is no call of the game (old-game.mjs ASKS).
//   asked(name, ...args)  the answer of a function of the old game that needs no World (what a part costs)
//   refusal(e)            in a catch around a call of the old game: what it said, but a call that is not on the tape is thrown again
//   given(name)           data taken from the old game that is no answer to a call (the places of its nodes, the texts of its refusals)
//
// The recordings were made by record-game.mjs, which plays the same calls on sim/ itself; both go with it (blockchain/CONTRACT.md, row 12c6c), and the recordings are never made again. When a rule of the
// World is changed on purpose, the comparison with the old game ends to hold there: the test then names the change and what differs, as game/differences.js does; no recording is made of the chain instead.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { parentPort, threadId } from 'node:worker_threads';
import { CONFIG, ORIGINS } from '../game/rules.js';

export const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'recorded');
/** Places are recorded in this fraction of a unit, the scale the chain keeps them in and every comparison is made on. */
export const FINE = 1e4;
const isObj = (v) => v !== null && typeof v === 'object';
/** A call's text, a long one from a little before its character `at`, the first that differs. */
const cut = (t, at = 0) => { if (t.length <= 600) return t; const from = at < 400 ? 0 : at - 200, to = from + 600; return `${from ? `(from character ${from}) ...` : ''}${t.slice(from, to)}${to < t.length ? '...' : ''} (${t.length} characters)`; };
/** How many characters two texts begin with alike. */
const alike = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return i; };

// ---------------------------------------------------------------- what is not on the tape
/** Something was asked that is not recorded: no answer of the old game, so nobody may take it for its refusal. Whoever catches what the old game says passes it on (refusal). */
export class Miss extends Error {}
/** What the old game said when it refused, of an error caught around a call of it; a miss is thrown again. */
export function refusal(e) { if (e instanceof Miss) throw e; return e.message; }
let unjudged = null;
const miss = (text) => { const e = new Miss(text); unjudged ??= e; return e; };
/** For a test that provokes misses, or plants a fault that may end in one: those of fn() (it may be async) are the caller's to judge. */
export function judged(fn) {
  const was = unjudged, back = () => { unjudged = was; }; let r;
  try { r = fn(); } catch (e) { back(); throw e; }
  if (typeof r?.then === 'function') return r.then((v) => { back(); return v; }, (e) => { back(); throw e; }); back(); return r;
}
// A miss that a catch hid all the same: the process fails at its end, and no thread and no scenario gives an answer after it but one that says what failed.
process.on('exit', (code) => { if (unjudged && !code) { console.error(unjudged.stack); process.exitCode = 1; } });
const failed = (m) => m?.error !== undefined || m?.result?.checks?.some((c) => !c.pass);
for (const [port, name] of [[parentPort, 'postMessage'], [process, 'send']]) if (port?.[name]) { const say = port[name]; port[name] = function (m, ...more) { if (unjudged && !failed(m)) throw unjudged; return say.call(this, m, ...more); }; }

// ---------------------------------------------------------------- calls as text
const REF = new WeakMap(); // a row of a World -> [table, id]
/** A value as the tape has it: rows by their names, and what JSON has no word for. */
function packed(v) {
  if (typeof v === 'number') return Number.isFinite(v) && !Object.is(v, -0) ? v : { $n: Object.is(v, -0) ? '-0' : String(v) };
  if (v === undefined) return { $n: 'undefined' };
  if (typeof v === 'function' || typeof v === 'symbol' || typeof v === 'bigint') return { $n: typeof v };
  if (!isObj(v)) return v;
  if (REF.has(v)) return { $r: REF.get(v) };
  if (Array.isArray(v)) return v.map(packed);
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, packed(x)]));
}
export const textOf = (name, args, edits = []) => { const a = args.map(packed); while (a.length && isObj(a.at(-1)) && a.at(-1).$n === 'undefined') a.pop(); return JSON.stringify(edits.length ? [name, a, packed(edits)] : [name, a]); };

// ---------------------------------------------------------------- patches: a value told by what differs from the last of its kind
/** 0: the same; [v]: this instead; {field: patch, "-": [fields gone]}, of a list also {"#": its length}. */
export function applyPatch(old, p) {
  if (p === 0) return old;
  if (Array.isArray(p)) return p[0];
  if (Array.isArray(old)) { const out = old.slice(0, p['#'] ?? old.length); for (const k of Object.keys(p)) if (k !== '#') out[k] = applyPatch(out[k], p[k]); return out; }
  const out = { ...old }; for (const k of p['-'] || []) delete out[k];
  for (const k of Object.keys(p)) if (k !== '-') out[k] = applyPatch(out[k], p[k]);
  return out;
}

// ---------------------------------------------------------------- the tapes
let index = null;
const files = new Map(), roots = new Map();
export const indexOf = () => (index ??= fs.existsSync(path.join(DIR, 'index.json')) ? JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8')) : { files: {} });
/** A file: a line for each recording, its name, a tab and its JSON; of a World without its runs, which have a line each behind it that begins with a tab, and how each of them begins. Each is read when it is asked for: a test needs a few of many. */
export function unroll(bytes) {
  const out = {}, held = []; for (const line of zlib.brotliDecompressSync(bytes).toString('utf8').split('\n')) if (line[0] === '\t') held.at(-1).push(line); else held.push([line]);
  for (const [first, ...rest] of held) { const i = first.indexOf('\t'); lazy(out, first.slice(0, i), () => { const all = JSON.parse(first.slice(i + 1)); if (!all.heads) return all; const { heads, ...others } = all, v = { runs: [], ...others }; rest.forEach((l, r) => lazy(v.runs, r, () => JSON.parse(l))); return Object.defineProperty(v, 'heads', { value: heads }); }); }
  return out;
}
const lazy = (o, k, make) => { let v; Object.defineProperty(o, k, { configurable: true, enumerable: true, get: () => (v ??= make()) }); };
/** The bytes of a file, unpacked: what unroll() reads. */
export const lined = (holds) => Object.entries(holds).map(([k, v]) => { if (!v.runs) return `${k}\t${JSON.stringify(v)}`; const { runs, ...rest } = v; return [`${k}\t${JSON.stringify({ heads: headsOf(v), ...rest })}`, ...runs.map((r) => '\t' + JSON.stringify(r))].join('\n'); }).join('\n');
/** Where each run of a reel leaves another, and with what call: [run, place, number of its text]. */
const headsOf = (reel) => reel.heads || reel.runs.map((x) => [x.p, x.k, x.ops[0]]);
/** What is recorded under a name: a World by how it began ('World {"seed":7}'), or data. */
function reel(key) {
  if (roots.has(key)) return roots.get(key);
  const file = Object.entries(indexOf().files).find(([, f]) => f.holds.includes(key))?.[0];
  if (!file) throw miss(`the old game: nothing is recorded of ${key} (blockchain/test/recorded; record-game.mjs)`);
  if (!files.has(file)) files.set(file, unroll(fs.readFileSync(path.join(DIR, file))));
  const got = files.get(file)[key]; if (got === undefined) throw new Error(`the old game: ${file} should hold ${key} and does not`);
  roots.set(key, got); return got;
}
/** For the tests of this module: a tape as it is changed on purpose. */
export function withReel(key, value, fn) { const was = roots.get(key); roots.set(key, value); try { return fn(); } finally { if (was === undefined) roots.delete(key); else roots.set(key, was); } }
export const reelOf = (key) => clone(reel(key));

/** Reads one World's tape call by call. do(text) -> {dt, sets, moves: [column, value, ...], adds, dels, value | error, events}. */
export class Tape {
  constructor(key) { this.key = key; this.reel = reel(key); this.heads = headsOf(this.reel); this.answers = new Map(); this.#enter(0); }
  get place() { return `recording ${this.key}, after ${this.done} calls`; }
  done = 0; miss = null;
  #enter(r) {
    const run = this.run = this.reel.runs[r]; this.r = r; this.at = 0; this.moving = new Map(); // (column -> how it goes on by itself, tick by tick)
    const due = this.due = new Map(), put = (k, x) => { const l = due.get(k); if (l) l.push(x); else due.set(k, [x]); };
    const list = (flat, width, make) => { let k = 0; for (let i = 0; i < (flat || []).length; i += width) { k += flat[i]; put(k, make(flat, i)); } };
    // (the order within a call: rows gone, rows come, then their fields)
    list(run.dt, 2, (f, i) => ({ dt: f[i + 1] })); list(run.dels, 3, (f, i) => ({ del: [f[i + 1], f[i + 2]] })); list(run.adds, 3, (f, i) => ({ add: [f[i + 1], f[i + 2]] }));
    for (const [table, field, kind, rows] of run.cols || []) for (const [id, ...flat] of rows) {
      const col = { field, id, kind, table }; let k = 0;
      for (let i = 0; i < flat.length;) {
        k += flat[i];
        if (kind === 0) { put(k, { col, set: flat[i + 1] }); i += 2; } else if (kind === 1) { put(k, flat[i + 1] === 9 ? { col, set: flat[i + 2] } : { col, line: [flat[i + 1], flat[i + 2]] }); i += 3; } else if (flat[i + 1] === -1) { put(k, { col, set: flat[i + 2] }); i += 3; } else { put(k, { col, step: flat[i + 1] === -2 ? 0 : this.reel.steps[flat[i + 1]] }); i += 2; }
      }
    }
    list(run.res, 2, (f, i) => ({ res: f[i + 1] })); list(run.ev, 2, (f, i) => ({ ev: f[i + 1] }));
  }
  next() { const l = []; if (this.at < this.run.ops.length) l.push(this.run.ops[this.at]); for (const [p, k, op] of this.heads) if (p === this.r && k === this.at) l.push(op); return l.map((i) => this.reel.texts[i]); }
  /** (a tape that was asked something else once gives no answer any more) */
  do(text) {
    if (this.miss) throw this.miss;
    if (this.reel.texts[this.run.ops[this.at]] !== text) {
      const r = this.heads.findIndex(([p, k, op]) => p === this.r && k === this.at && this.reel.texts[op] === text);
      if (r < 0) { const l = this.next().slice(0, 3), at = l.map((x) => alike(x, text)); throw this.miss = miss(`the old game was not asked this: ${cut(text, Math.max(0, ...at))}\n  ${this.place}, ${l.length ? 'it was asked: ' + l.map((x, i) => cut(x, at[i])).join('\n  or: ') : 'it was asked nothing more'}`); }
      this.#enter(r);
    }
    this.at++; this.done++;
    const due = this.due.get(this.at) || [], out = { adds: [], dels: [], dt: 0, events: [], moves: [], sets: [], value: null };
    for (const d of due) if (d.dt !== undefined) out.dt = d.dt;
    for (const d of due) {
      if (d.del) { out.dels.push(d.del); for (const c of this.moving.keys()) if (c.table === d.del[0] && c.id === d.del[1]) this.moving.delete(c); } else if (d.add) out.adds.push(d.add); else if (d.col) {
        if (d.line && (d.line[0] || d.line[1])) this.moving.set(d.col, { from: Math.round(this.now(d.col) * FINE), line: d.line, t: 0 }); else if (d.step) this.moving.set(d.col, { step: d.step }); else { this.moving.delete(d.col); if (d.set !== undefined) out.sets.push([d.col.table, d.col.id, d.col.field, d.set]); }
      } else if (d.res !== undefined) this.#answer(d.res, out); else if (d.ev) for (const e of d.ev) out.events.push(this.#event(e));
    }
    if (out.dt > 0) for (const [col, m] of this.moving) {
      const was = this.now(col); let v;
      if (m.line) { m.t += out.dt; v = Math.round(m.from + m.line[0] / 16 + m.t * m.line[1]) / FINE; } else { v = was; for (let i = 0; i < out.dt; i++) v += m.step; }
      if (v !== was) out.moves.push(col, v);
    }
    return out;
  }
  /** What a field holds now: the World that is played says it, for it has what the tests wrote there too. */
  now(col) { return this.read(col); }
  #kept(kind, p) { const v = applyPatch(this.answers.get(kind), p); this.answers.set(kind, v); return clone(v); }
  #answer(a, out) { if (a[0] === 'e') { out.error = a[1]; out.type = a[2]; } else if (a[0] === 'r') out.ref = a[1]; else out.value = this.#kept(a[1], a[2]); }
  #event(e) { return e.length === 1 ? e[0] : [e[0], this.#kept('event ' + e[0] + ' ' + e[1], e[2])]; }
}

// ---------------------------------------------------------------- the World played back
const live = () => globalThis[Symbol.for('erafaber.old-game')] || null;
const same = (a, b) => { if (a === b) return true; if (!isObj(a) || !isObj(b)) return a !== a && b !== b; if (Array.isArray(a) !== Array.isArray(b)) return false; const k = Object.keys(a); return k.length === Object.keys(b).length && k.every((x) => x in b && same(a[x], b[x])); }; // eslint-disable-line no-self-compare
const clone = (v) => { if (!isObj(v)) return v; if (Array.isArray(v)) { const l = new Array(v.length); for (let i = 0; i < l.length; i++) l[i] = clone(v[i]); return l; } const o = {}; for (const k in v) o[k] = clone(v[k]); return o; };
/** Fields whose parts change one by one; a test may hold on to them. */
export const PARTED = new Set(['needs', 'stock']);
/** Bags of a row that a test may write into; what else of it is an object is frozen, so that a write into one fails instead of being missed. */
const OPEN = new Set(['needs', 'carry', 'stock']);
const freeze = (v) => { if (isObj(v) && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Object.keys(v)) freeze(v[k]); } return v; };

/** The calls of the old game's World; what is asked of it besides goes through ask(). */
const CALLS = ['join', 'setReclaimRules', 'setOnline', 'touch', 'tick', 'placeParts', 'removeParts', 'buildStation', 'removeStation', 'craft', 'plantTree', 'plantBush', 'removeNode', 'setLandInfo', 'saveBlueprint', 'placeBlueprint', 'recruit', 'dismissUnit', 'equipUnit', 'orderUnits',
  'reclaimIdlePlots', 'staticState', 'dynamicState', 'landState', 'getPlayerByPub', '_cap', '_used', '_steal', '_damagePart', '_damageUnit', '_landChanged', '_plotChanged', '_rebuildNodeNav', '_rebuildPlotIndex', '_markAttacked', '_dropPlayer', '_checkParts', '_solidPartAt', '_makeUnit'];
const TRADES = ['createOffer', 'acceptOffer', 'cancelOffer', 'saveBlueprint', 'deleteBlueprint', 'listOffers', 'listBlueprints'];

const tally = { values: 0 };
/** How many values of the old game the tests of this process have read (record-game.mjs --count). */
export const counted = () => tally.values;
const leaves = (v) => { if (!isObj(v)) return 1; let n = 0; for (const k of Object.keys(v)) n += leaves(v[k]); return n; };
const COUNT = process.env.ERAFABER_OLD_COUNT; let book = null, due = false;
const counting = () => COUNT !== undefined;
/** Writes the count down once the test has read what it wanted, and before a thread gives its answer: it may be ended as soon as it has. */
const write = () => { due = false; book ??= fs.openSync(path.join(COUNT, `${process.pid}-${threadId}`), 'w'); fs.writeSync(book, String(tally.values).padEnd(20), 0); };
function noted() { if (!COUNT || due) return; due = true; queueMicrotask(write); }
if (COUNT && parentPort) { const { postMessage } = parentPort; parentPort.postMessage = function (...a) { write(); return postMessage.apply(this, a); }; }
const MAY = new Set(['cost', 'refund', 'refused']), RAW = new WeakMap(), raw = (r) => RAW.get(r) || r;
/**
 * A row that says when a test writes into it (table.dirty, the rows written into), so that not every row of a World need be looked at before each call. While the recordings are made or counted its reads are counted too, and one of
 * a field it has not fails (but `refused`, `cost` and `refund`, by which the tests tell one kind of answer from another).
 */
function watched(row, table) {
  const traps = {
    defineProperty(t, k, d) { table.dirty.add(t); return Reflect.defineProperty(t, k, d); },
    deleteProperty(t, k) { table.dirty.add(t); return delete t[k]; },
    set(t, k, v) { table.dirty.add(t); t[k] = OPEN.has(k) ? bag(v, table, t) : isObj(v) && !(table.plots && (k === 'parts' || k === 'stations')) ? freeze(v) : v; return true; },
  };
  if (counting()) traps.get = (t, k) => { if (typeof k === 'symbol' || k === 'toJSON' || k === 'then' || MAY.has(k)) return t[k]; if (!(k in t)) throw new Error(`the old game: a row has no ${k} on the tape (${Object.keys(t).join(' ')})`); const v = t[k]; if (typeof v !== 'function') { tally.values += leaves(v); noted(); } return v; };
  const p = new Proxy(row, traps); RAW.set(p, row); return p;
}
/** A bag of OPEN, which says of its row that a test wrote into it. */
function bag(v, table, row) {
  if (!isObj(v)) return v; const wrote = () => table.dirty.add(row), own = raw(v);
  const p = new Proxy(own, { defineProperty(t, k, d) { wrote(); return Reflect.defineProperty(t, k, d); }, deleteProperty(t, k) { wrote(); return delete t[k]; }, set(t, k, x) { wrote(); t[k] = x; return true; } }); RAW.set(p, own); return p;
}
/** Rows by their names, which say when one came or went by a test. */
class Rows extends Map {
  moved = false;
  set(id, row) { this.moved = true; return super.set(id, row); }
  delete(id) { this.moved = true; return super.delete(id); }
  clear() { this.moved = true; super.clear(); }
  /** From the tape. */
  put(id, row) { super.set(id, row); }
}
const NONE = [];

export class World {
  #game; #tables = new Map(); #hears = []; #messages = null;
  constructor(options = {}) {
    const key = 'World ' + JSON.stringify(options);
    this.seed = options.seed ?? 1; this.tickCount = 0; this.origins = ORIGINS.map((o) => ({ ...o }));
    this.units = new Rows(); this.nodes = new Rows(); this.players = new Rows(); this.regrow = new Rows(); this.loot = []; this.shots = []; this.reclaimRules = null; this.market = { blueprints: new Rows(), offers: new Rows() };
    this.plots = ORIGINS.map(() => null);
    for (const c of TRADES) this.market[c] = (...args) => this.#do('market.' + c, args);
    this.nav = { isBlocked: (...a) => this.#do('nav.isBlocked', a), nearestFree: (...a) => this.#do('nav.nearestFree', a) };
    for (const t of ['units', 'nodes', 'players', 'regrow']) this.#tables.set(t, { all: () => this[t] });
    for (const t of ['offers', 'blueprints']) this.#tables.set(t, { all: () => this.market[t] });
    for (const t of ['loot', 'shots', 'plots']) this.#tables.set(t, { all: () => this[t], list: true });
    ORIGINS.forEach((_, p) => { for (const t of ['parts', 'stations']) this.#tables.set(`${t}:${p}`, this.#of(p, t)); });
    this.ask = (name, ...args) => this.#do('ask.' + name, args); // (a field of its own: situations.mjs is given Worlds made of another by Object.create)
    // of each table: all(), the rows as the tests have them (a list or a Map); shadow, id -> the row as the last call left it; rows, given: the same side by side, in their order (of: the Map they were in); dirty: the rows a test
    // wrote into, or into a bag of theirs; loose: those it made itself, which do not say so and are looked at before every call
    for (const [name, t] of this.#tables) Object.assign(t, { at: new Map(), dirty: new Set(), given: [], loose: new Set(), of: null, plots: name === 'plots', rows: [], shadow: new Map() });
    this.#game = live() ? live().open(key) : new Tape(key); this.#game.read = (col) => this.#held(col);
    this.#take(this.#game.do('["begin",[]]'));
  }
  /** The parts, or the stations, of plot p: a list its row holds. */
  #of(p, t) { let given = null, row = null; return { all: () => { const now = this.plots[p]; if (now !== given) { given = now; row = raw(now); } return row?.[t] ?? NONE; }, list: true }; }
  get time() { return this.tickCount / CONFIG.TICK_HZ; }
  /** What the old game says of itself: on('event', fn). */
  on(name, fn) { if (name !== 'event') throw new Error(`the old game: only its events are on the tape, not ${name}`); this.#hears.push(['event', fn]); return this; }
  /** Hears what one of its inner calls was given: '_notice' ({args, said: was it said or was its pause not over, tick}), '_damageUnit' ({args: [unit, amount], tick}), 'placeParts' ({args: [player, parts], tick}). */
  watch(name, fn) { this.#do('watch', [name]); this.#hears.push([name, fn]); }
  /** Its bound of path searches a tick lifted, as each land of the chain has its own. */
  lift() { this.#do('lift', []); }
  _stockpileWorld(p) { const o = this.origins[p], s = this.plots[p].stockpile; return { x: o.x + s.x, z: o.z + s.z }; }
  /** For GameHost. */
  hosted(name, args, messages) { this.#messages = messages; return this.#do('host.' + name, args); }
  #row(table, id) { return this.#tables.get(table).at.get(id); }
  /** A column's field: what it holds. Its row is kept at hand, for a unit that goes is asked after every tick. */
  #held(col) {
    if (col.table === 'regrow') return this.regrow.get(col.id); const given = this.#row(col.table, col.id);
    if (col.given !== given) { const [f, k] = col.field.split('.'); col.given = given; col.row = raw(given); col.f = f; col.k = k; }
    if (col.k === undefined) return col.row[col.f];
    const b = col.row[col.f]; if (b !== col.has) { col.has = b; col.bag = raw(b); } return col.bag[col.k];
  }
  static call(name) { World.prototype[name] = function (...args) { return this.#do(name, args); }; }
  #do(name, args) {
    const text = textOf(name, args, this.#written()), r = this.#game.do(text); this.#take(r);
    for (const e of r.events) { if (e[0].startsWith('to ')) { this.#messages(Number(e[0].slice(3)), e[1]); continue; } for (const [what, fn] of this.#hears) if (what === e[0]) fn(e[1]); }
    if (r.error !== undefined) throw r.type === 'TypeError' ? new TypeError(r.error) : new Error(r.error);
    if (r.ref) return this.#row(...r.ref);
    if (counting()) { tally.values += leaves(r.value); noted(); }
    if (name === '_makeUnit') { const t = this.#tables.get('units'), row = watched(r.value, t); for (const k of OPEN) if (k in r.value) r.value[k] = bag(r.value[k], t, r.value); for (const k in r.value) if (!OPEN.has(k)) freeze(r.value[k]); REF.set(row, ['made', r.value.id]); return row; }
    return r.value === null ? undefined : r.value;
  }
  #rules = null;
  /** Are the rows of a table those that the last call left, in their order? */
  #those(t, all) {
    if (!t.list) return all === t.of && !all.moved;
    if (all.length !== t.given.length) return false; for (let i = 0; i < all.length; i++) if (all[i] !== t.given[i]) return false; return true;
  }
  /** What the tests wrote into this World since the last call: [table, id, field, value], ['+', table, id, row], ['-', table, id]. */
  #written() {
    const out = [];
    for (const [table, t] of this.#tables) {
      const all = t.all();
      if (table === 'regrow') {
        if (!all.moved && all === t.of) continue; all.moved = false; t.of = all;
        for (const [id, left] of all) if (left !== t.shadow.get(id)) { out.push(t.shadow.has(id) ? [table, id, '', left] : ['+', table, id, left]); t.shadow.set(id, left); }
      } else {
        const plots = table === 'plots', look = (id, given) => {
          const row = raw(given), was = t.shadow.get(id);
          if (was === undefined) { out.push(['+', table, id, { ...row }]); this.#know(table, t, id, given); return; }
          for (const k in row) if (row[k] !== was[k] && !(plots && (k === 'parts' || k === 'stations')) && !same(row[k], was[k])) { out.push([table, id, k, clone(row[k])]); was[k] = clone(row[k]); }
        };
        if (this.#those(t, all)) { if (t.dirty.size || t.loose.size) { for (let i = 0; i < t.rows.length; i++) if (t.dirty.has(t.rows[i]) || t.loose.has(t.rows[i])) look(t.rows[i].id, t.given[i]); t.dirty.clear(); } continue; }
        const seen = (id, r) => { const row = raw(r); if (t.at.get(id) !== r || t.dirty.has(row) || t.loose.has(row)) look(id, r); };
        if (t.list) { for (const r of all) if (r) seen(r.id, r); } else for (const [id, r] of all) seen(id, r);
      }
      const n = t.list ? all.length : all.size;
      if (t.shadow.size !== n) { const has = t.list ? new Set(all.map((r) => r.id)) : all; for (const id of [...t.shadow.keys()]) if (!has.has(id)) { out.push(['-', table, id]); t.shadow.delete(id); t.at.delete(id); } }
      if (table !== 'regrow') this.#aside(t, all);
    }
    if (!same(this.reclaimRules, this.#rules)) { out.push(['W', 'W', 'reclaimRules', clone(this.reclaimRules)]); this.#rules = clone(this.reclaimRules); }
    return out;
  }
  /** The rows side by side again. */
  #aside(t, all) { t.dirty.clear(); if (!t.list) { t.of = all; all.moved = false; } t.given = [...(t.list ? all : all.values())]; t.rows = t.given.map(raw); }
  #know(table, t, id, given) { const { parts, stations, ...rest } = raw(given), row = table === 'plots' ? rest : raw(given); t.shadow.set(id, clone(row)); t.at.set(id, given); if (raw(given) === given) t.loose.add(given); REF.set(given, [table, id]); }
  #take(r) {
    this.tickCount += r.dt;
    for (const [table, id] of r.dels) {
      const t = this.#tables.get(table), all = t.all(), given = t.at.get(id); if (t.list) all.splice(all.indexOf(given), 1); else all.delete(id); t.shadow.delete(id); t.at.delete(id);
      if (!t.list) all.moved = false; const i = t.given.indexOf(given); if (i >= 0) for (const l of [t.given, t.rows]) l.splice(i, 1);
    }
    for (const [table, rows] of r.adds) for (const r1 of rowsOf(rows)) {
      const t = this.#tables.get(table), all = t.all(), id = r1.id;
      if (table === 'regrow') { all.put(id, r1.left); t.shadow.set(id, r1.left); continue; }
      const plain = clone(r1), row = watched(plain, t); if (table === 'plots') { plain.parts = []; plain.stations = []; }
      for (const k in plain) if (OPEN.has(k)) plain[k] = bag(plain[k], t, plain); else if (!(t.plots && (k === 'parts' || k === 'stations'))) freeze(plain[k]);
      if (table === 'plots') all[id] = row; else if (t.list) all.push(row); else { all.put(id, row); t.of = all; }
      this.#know(table, t, id, row); t.given.push(row); t.rows.push(plain);
    }
    for (const [table, id, field, value] of r.sets) {
      if (table === 'W') { this[field] = clone(value); this.#rules = clone(value); continue; }
      const t = this.#tables.get(table); if (table === 'regrow') { this.regrow.put(id, value); t.shadow.set(id, value); continue; }
      const row = raw(t.at.get(id)), was = t.shadow.get(id), dot = field.indexOf('.');
      if (dot > 0) { const f = field.slice(0, dot), k = field.slice(dot + 1); if (value === null) { delete raw(row[f])[k]; delete was[f][k]; } else { raw(row[f])[k] = value; was[f][k] = value; } } else if (!OPEN.has(field)) { row[field] = freeze(value); was[field] = value; } else { row[field] = bag(clone(value), t, row); was[field] = clone(value); }
    }
    const m = r.moves || []; for (let i = 0; i < m.length; i += 2) {
      const col = m[i], v = m[i + 1], t = this.#tables.get(col.table), was = t.shadow; if (col.table === 'regrow') { this.regrow.put(col.id, v); was.set(col.id, v); continue; }
      this.#held(col); if (col.k === undefined) { col.row[col.f] = v; was.get(col.id)[col.f] = v; } else { col.bag[col.k] = v; was.get(col.id)[col.f][col.k] = v; }
    }
  }
}
for (const name of CALLS) World.call(name);
/** Rows told field by field: {id: [...], x: [...]}. */
function rowsOf(t) { const keys = Object.keys(t), n = t.id.length; return Array.from({ length: n }, (_, i) => Object.fromEntries(keys.map((k) => [k, Array.isArray(t[k]) ? t[k][i] : t[k].all]))); }

/** The old game's host, which speaks to pages: open({send}), receive(connection, message), advance(ticks). */
export class GameHost {
  constructor({ world, limits }) { this.world = world; this.conns = []; this.out = (c, m) => this.conns[c].send(m); world.hosted('new', [limits], this.out); }
  open({ send }) { const c = this.conns.length; this.conns.push({ send }); this.world.hosted('open', [], this.out); return c; }
  closed(c) { return this.world.hosted('closed', [c], this.out); }
  receive(c, message) { return this.world.hosted('receive', [c, message], this.out); }
  advance(n = 1) { return this.world.hosted('advance', [n], this.out); }
}

/** The answer of a function of the old game that needs no World. */
export function asked(name, ...args) {
  const text = textOf(name, args), v = live() ? live().asked(text) : reel('asked ' + name)[text];
  if (v === undefined) throw miss(`the old game was not asked this: ${cut(text)} (recorded/, "asked ${name}")`);
  if (counting()) { tally.values += leaves(v); noted(); } return clone(v);
}
/** Data taken from the old game (old-game.mjs GIVEN). */
export function given(name) { const v = live() ? live().given(name) : reel('given ' + name); if (counting()) { tally.values += leaves(v); noted(); } return clone(v); }
