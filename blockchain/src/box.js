// The box, Era versions 1 and 2: compile a program, run it on one value with fuel and memory, and
// say how it ended. Plain ES module, no imports from outside this folder, the same file in Node and
// in a browser (where it runs in a worker of its own: box-worker.js).
//
//   compile(source, version = 1)  -> {ok: true, program} or {ok: false, ending (refused), reason, text, line}
//   run(program | source, input, options)
//                                 -> {ending, name, reason, fuel, memory, result, digest, text, line}
//                                    and, in version 2, writes: [[key, value text | null], ...]
//
// options (all optional): fuel, memory (the budget, at most the chain's limits); version (1 or 2,
// for a source: 1 when absent; a Program has its own). Version 2 only: store (the interface of
// store.js, or a record of key -> value text, or absent: an empty store), reach (the program's
// declaration, reach.js), programs (the table calls resolve names through: see tableOf), caller
// (the participant who signed the call), owner (the program's owner), name (the program's name in
// the table: a call back to it is a re-entry), entry (the entry to run: main when absent).
//
// The input is JSON text (integers only). The result is the canonical text of the value main
// returned (sorted keys, no spaces, ASCII only), '' when the run did not end ok. The digest is
// SHA-256 of the box's version, the ending code, the reason code, the fuel used and the exact
// bytes of the result, and in version 2 the keys written and deleted with their value bytes:
// never the reader's text or the line, which travel beside it. In version 2 the writes reach the
// store only when the run ends ok; otherwise the store is left as it was.

import { LIMITS, LIMITS_V2 } from './limits.js';
import { ENDING, ENDING_NAMES, REASON, REASON_TEXT, REASON_V2, REASON_TEXT_V2 } from './codes.js';
import { PRICES, PRICES_V2, PRICE_FACTOR } from './prices.js';
import { compileSource, CompileError } from './compile.js';
import { readInput, writeResult, Stop, quote } from './values.js';
import { execute } from './machine.js';
import { sha256 } from './sha256.js';
import { freeze, dict, hasOwn, joinParts, ownKeys } from './capture.js';
import { declare, Reach } from './reach.js';
import { MemoryStore, isStore, isStoreData } from './store.js';
import { World } from './state.js';

export { LIMITS, LIMITS_V2, ENDING, ENDING_NAMES, REASON, REASON_TEXT, REASON_V2, REASON_TEXT_V2, PRICES, PRICES_V2, PRICE_FACTOR, sha256, MemoryStore, Reach };
/** declareReach(data): a declaration of reach checked and made canonical, {ok, reach: {read, write, text, digest}} or {ok: false, text}. */
export { declare as declareReach };

/** The language versions of the box. A program is identified with its version. */
export const VERSIONS = freeze([1, 2]);
/** The newest version of the box: the language, the compiler, the prices and the limits together. */
export const VERSION = 2;
const HEADER = 'era 1 prices ' + PRICES.version + ' limits ' + LIMITS.version + '\n';
const HEADER_V2 = 'era 2 prices ' + PRICES_V2.version + ' limits ' + LIMITS_V2.version + '\n';

/** A compiled program. Only compile() makes one; its parts cannot be reached or forged. */
export class Program {
  #parts;
  constructor(parts, key) {
    if (key !== SECRET) throw new Error('a Program is made by compile()');
    this.#parts = parts;
    freeze(this);
  }
  /** Always ends (no while, no recursion): reported by the compiler, for a judge. */
  get bounded() { return this.#parts.bounded; }
  /** Number of instructions of the compiled program. */
  get instructions() { return this.#parts.instructions; }
  /** The language version it was compiled in. */
  get version() { return this.#parts.version; }
  /** Its entries that may write (main among them unless main is a view), sorted. */
  get entries() { return this.#parts.entryNames; }
  /** Its reading entries (view fn), sorted. */
  get views() { return this.#parts.viewNames; }
  static parts(p) { return p !== null && typeof p === 'object' && #parts in p ? p.#parts : null; }
}
const SECRET = freeze({});

/** The digest of an ending of version 1: SHA-256 of the version, the codes, the fuel and the result bytes. */
export function digestOf(ending, reason, fuel, result) {
  return sha256(result, HEADER + ending + '\n' + reason + '\n' + fuel + '\n');
}

/** The text of a run's writes that its digest covers: their count, then a line a key: "key" value-text, or "key" - for a delete. */
export function writesText(writes) {
  const lines = [];
  for (let i = 0; i < writes.length; i++) lines[i] = quote(writes[i][0]) + ' ' + (writes[i][1] === null ? '-' : writes[i][1]) + '\n';
  return '\n' + writes.length + '\n' + joinParts(lines, '');
}

/** The digest of an ending of version 2: as version 1's, then the writes (writesText). */
export function digestOf2(ending, reason, fuel, result, writes) {
  return sha256(result + writesText(writes), HEADER_V2 + ending + '\n' + reason + '\n' + fuel + '\n');
}

const NO_WRITES = freeze([]);

function ended(ending, reason, fuel, memory, result, text, line) {
  return freeze({
    ending, name: ENDING_NAMES[ending], reason, fuel, memory, result,
    digest: digestOf(ending, reason, fuel, result),
    text: text || (reason ? REASON_TEXT[reason] : ''), line: line || 0,
  });
}

function ended2(ending, reason, fuel, memory, result, text, line, writes = NO_WRITES) {
  return freeze({
    ending, name: ENDING_NAMES[ending], reason, fuel, memory, result,
    digest: digestOf2(ending, reason, fuel, result, writes),
    text: text || (reason ? REASON_TEXT_V2[reason] : ''), line: line || 0, writes,
  });
}

/** Compiles a source text in language `version`: {ok: true, program} or {ok: false, ending, reason, text, line}. */
export function compile(source, version = 1) {
  if (version !== 1 && version !== 2) return freeze({ ok: false, ending: ENDING.refused, reason: REASON_V2.versionUnknown, text: 'the box has language versions 1 and 2', line: 0 });
  try {
    return freeze({ ok: true, program: new Program(compileSource(source, version), SECRET) });
  } catch (e) {
    if (!(e instanceof CompileError)) throw e; // a defect of the box itself
    return freeze({ ok: false, ending: ENDING.refused, reason: e.reason, text: e.text, line: e.line });
  }
}

// Programs of a table compiled once: by version and source text (at most KEEP, then forgotten).
const KEEP = 256;
let kept = dict(), keptCount = 0;
function compiledOf(source, version) {
  const key = version + ':' + source;
  let c = kept[key];
  if (c === undefined) {
    c = compile(source, version);
    if (keptCount >= KEEP) { kept = dict(); keptCount = 0; }
    kept[key] = c; keptCount++;
  }
  return c;
}

/** One version of a program of the table, made ready: {parts, reach, owner} or {bad: why}. */
function readyEntry(e, fromHost) {
  if (e === null || typeof e !== 'object') return { bad: 'not an entry of the table' };
  const era = e.era === undefined ? 2 : e.era;
  let parts;
  if (e.program !== undefined) {
    parts = Program.parts(e.program);
    if (parts === null) return { bad: 'not a program' };
  } else {
    // a host's resolve() is asked while the program runs, so it gives programs compiled before
    // (compile is not metered); a table given as data is compiled before the run starts
    if (fromHost) return { bad: 'a table\'s resolve() gives compiled programs (compile())' };
    if (typeof e.source !== 'string') return { bad: 'no source' };
    if (e.source.length > LIMITS.source) return { bad: 'the source is longer than the limit' };
    const c = compiledOf(e.source, era);
    if (!c.ok) return { bad: 'refused ' + c.reason + ' (' + c.text + ', line ' + c.line + ')' };
    parts = Program.parts(c.program);
  }
  const d = declare(e.reach);
  if (!d.ok) return { bad: d.text };
  const owner = e.owner === undefined ? null : e.owner;
  if (owner !== null && typeof owner !== 'string') return { bad: 'the owner is not a string' };
  return { parts, reach: d.reach, owner };
}

/**
 * The table a run resolves calls through, from what the host hands in: an object with
 * resolve(name, version) -> {program, reach, owner} | null (version 0: the version in force;
 * program: what compile() made), or data: {name: {inForce: n, versions: {n: {source | program,
 * reach, owner, era}, ...}}, ...} (an entry without versions is a program of one version, 1; era
 * is its language version, 2 when absent). Data is compiled here, before the run starts, so that
 * nothing unmetered is done while a program runs. Returns lookup(name, version) for the machine,
 * each name resolved once a run.
 */
export function tableOf(programs) {
  if (programs === undefined || programs === null) return null;
  const memo = dict();
  if (typeof programs.resolve === 'function') {
    return (name, version) => {
      const key = name + '@' + version;
      const m = memo[key];
      if (m !== undefined) return m;
      const found = programs.resolve(name, version);
      const r = found === null || found === undefined ? null : readyEntry(found, true);
      memo[key] = r;
      return r;
    };
  }
  const names = ownKeys(programs);
  for (let i = 0; i < names.length; i++) {
    const name = names[i], p = programs[name];
    if (p !== null && typeof p === 'object' && p.versions !== undefined) {
      const vs = p.versions !== null && typeof p.versions === 'object' ? p.versions : {};
      const numbers = ownKeys(vs);
      for (let j = 0; j < numbers.length; j++) memo[name + '@' + numbers[j]] = readyEntry(vs[numbers[j]], false);
      memo[name + '@0'] = hasOwn(vs, '' + p.inForce) ? memo[name + '@' + p.inForce] : null;
    } else { memo[name + '@1'] = readyEntry(p, false); memo[name + '@0'] = memo[name + '@1']; }
  }
  return (name, version) => { const m = memo[name + '@' + version]; return m === undefined ? null : m; };
}

const isBudget = (n, limit) => typeof n === 'number' && n >= 0 && n <= limit && n % 1 === 0;
const isName = (x) => x === undefined || x === null || typeof x === 'string';

/**
 * Runs a program (a Program, or a source text compiled first) on the input text, with the options
 * above, within a budget of fuel and memory no larger than the chain's limits (the limits when not
 * given). Never throws for anything a program, an input, a budget or a context does; ends in
 * exactly one of the six endings.
 */
export function run(program, input = 'null', options = undefined) {
  const o = options;
  const fuelBudget = o && o.fuel !== undefined ? o.fuel : LIMITS.fuel;
  const memoryBudget = o && o.memory !== undefined ? o.memory : LIMITS.memory;
  const asked = o && o.version !== undefined ? o.version : undefined;
  const given = typeof program === 'string' ? null : Program.parts(program);
  const version = asked !== undefined ? asked : given !== null ? given.version : 1;
  if (version !== 1 && version !== 2) return ended2(ENDING.refused, REASON_V2.versionUnknown, 0, 0, '', 'the box has language versions 1 and 2');
  if (given !== null && given.version !== version) return ended2(ENDING.refused, REASON_V2.versionUnknown, 0, 0, '', 'the program was compiled in version ' + given.version);
  const end = version === 1 ? ended : ended2;
  if (!isBudget(fuelBudget, LIMITS.fuel) || !isBudget(memoryBudget, LIMITS.memory)) {
    return end(ENDING.refused, REASON.budget, 0, 0, '', 'a budget must be a whole number from 0 to the limit (fuel ' + LIMITS.fuel + ', memory ' + LIMITS.memory + ')');
  }
  let parts;
  if (typeof program === 'string') {
    const c = compile(program, version);
    if (!c.ok) return end(c.ending, c.reason, 0, 0, '', c.text, c.line);
    parts = Program.parts(c.program);
  } else {
    parts = given;
    if (parts === null) return end(ENDING.refused, REASON.sourceNotText, 0, 0, '', 'not a program: give a source text or what compile() made');
  }
  // version 2: the context of the call, checked before anything runs
  let world = null, fn = parts.main;
  if (version === 2) {
    const entry = o && o.entry !== undefined ? o.entry : 'main';
    const e = typeof entry === 'string' ? parts.entryMap[entry] : undefined;
    if (e === undefined) return end(ENDING.refused, REASON_V2.noEntry, 0, 0, '', 'the program has no entry ' + entry);
    fn = e.fn;
    const d = declare(o ? o.reach : undefined);
    if (!d.ok) return end(ENDING.refused, REASON_V2.reachInvalid, 0, 0, '', d.text);
    if (o && (!isName(o.caller) || !isName(o.owner) || !isName(o.name))) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'caller, owner and name are strings');
    let store = o ? o.store : undefined;
    if (store === undefined || store === null) store = new MemoryStore();
    else if (!isStore(store)) {
      if (!isStoreData(store)) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'a store has get, put, delete and scan, or is a record of key -> value text');
      store = new MemoryStore(store);
    }
    const programs = o ? o.programs : undefined;
    if (programs !== undefined && programs !== null && typeof programs !== 'object') return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'the table of programs is a record or has resolve()');
    const name = (k) => (o && typeof o[k] === 'string' ? o[k] : null);
    world = new World(store, tableOf(programs), name('caller'), name('owner'), name('name'), d.reach, e.reads);
  }
  if (typeof input !== 'string') return end(ENDING.refused, REASON.inputNotText, 0, 0, '');
  if (input.length > LIMITS.input) return end(ENDING.refused, REASON.inputTooLong, 0, 0, '', 'the input is longer than ' + LIMITS.input + ' characters');
  let read;
  try { read = readInput(input, false); } catch (e) {
    if (!(e instanceof Stop)) throw e;
    return end(e.ending, e.reason, 0, 0, '', e.text);
  }
  // the price of the call, then copying the input in: fuel first, then memory
  const inFuel = PRICES.call + read.fuel;
  if (inFuel > fuelBudget) return end(ENDING.outOfFuel, REASON.none, fuelBudget, 0, '', 'out of fuel before the program starts');
  if (read.memory > memoryBudget) return end(ENDING.outOfMemory, REASON.none, inFuel, 0, '', 'out of memory while copying the input in');
  const r = execute(parts, readInput(input, true).value, fuelBudget - inFuel, read.memory, memoryBudget, world, fn);
  if (r.ending !== ENDING.ok) return end(r.ending, r.reason, fuelBudget - r.fuelLeft, r.memory, '', r.text, r.line);
  let w;
  try { w = writeResult(r.value, r.fuelLeft); } catch (e) {
    if (!(e instanceof Stop)) throw e;
    return end(e.ending, e.reason, fuelBudget - e.fuelLeft, r.memory, '', e.text, 0);
  }
  if (version === 1) return ended(ENDING.ok, REASON.none, fuelBudget - w.fuelLeft, r.memory, w.text, '', 0);
  // the whole run ended ok: its writes reach the store, in key order
  const ov = world.overlay, writes = [];
  for (let i = 0; i < ov.k.length; i++) writes[i] = freeze([ov.k[i], ov.v[i]]);
  const store = world.store;
  for (let i = 0; i < writes.length; i++) { if (writes[i][1] === null) store.delete(writes[i][0]); else store.put(writes[i][0], writes[i][1]); }
  return ended2(ENDING.ok, REASON.none, fuelBudget - w.fuelLeft, r.memory, w.text, '', 0, freeze(writes));
}
