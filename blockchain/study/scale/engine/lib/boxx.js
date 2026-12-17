// The box of blockchain/src/box.js with the engine as a parameter: makeBox(execute) gives {compile, run} whose run
// is box.js runOnce, line for line, but for the function that executes the compiled program. Everything else (the
// input reader, the World of state.js with its prices, the result writer, the digest) is the box's own, imported.
// So a candidate engine is compared with today's machine on the whole call, and a difference is the engine's.
import { compile, Program, tableOf, digestOf, digestOf2, digestOf3, ENDING, ENDING_NAMES, REASON, REASON_TEXT, REASON_V2, REASON_TEXT_V2, LIMITS, LIMITS_V2, PRICES, MemoryStore } from '../../../../src/box.js';
import { readInput, writeResult, Stop, Rec } from '../../../../src/values.js';
import { declare } from '../../../../src/reach.js';
import { isStore, isStoreData } from '../../../../src/store.js';
import { World } from '../../../../src/state.js';

const freeze = Object.freeze, isArray = Array.isArray, ownKeys = Object.keys;
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const NO_WRITES = freeze([]);
const ended = (ending, reason, fuel, memory, result, text, line) => freeze({ ending, name: ENDING_NAMES[ending], reason, fuel, memory, result, digest: digestOf(ending, reason, fuel, result), text: text || (reason ? REASON_TEXT[reason] : ''), line: line || 0 });
const ended2 = (ending, reason, fuel, memory, result, text, line, writes = NO_WRITES) => freeze({ ending, name: ENDING_NAMES[ending], reason, fuel, memory, result, digest: digestOf2(ending, reason, fuel, result, writes), text: text || (reason ? REASON_TEXT_V2[reason] : ''), line: line || 0, writes });
const ended3 = (ending, reason, fuel, memory, result, text, line, writes = NO_WRITES) => freeze({ ending, name: ENDING_NAMES[ending], reason, fuel, memory, result, digest: digestOf3(ending, reason, fuel, result, writes), text: text || (reason ? REASON_TEXT_V2[reason] : ''), line: line || 0, writes });
const isVersion = (v) => v === 1 || v === 2 || v === 3;
const isBudget = (n, limit) => typeof n === 'number' && n >= 0 && n <= limit && n % 1 === 0;
const isName = (x) => x === undefined || x === null || typeof x === 'string';
const isLabel = (x, limit) => typeof x === 'string' && x.length >= 1 && x.length <= limit;
const tooLong = (x) => typeof x === 'string' && x.length > LIMITS_V2.target;
function numbersOf(x) {
  if (x === undefined || x === null) return '{}';
  if (typeof x !== 'string' || x.length > LIMITS_V2.value) return null;
  let v;
  try { v = readInput(x, true).value; } catch (e) { if (e instanceof Stop) return null; throw e; }
  if (!(v instanceof Rec)) return null;
  for (let i = 0; i < v.v.length; i++) if (typeof v.v[i] !== 'number') return null;
  return x;
}
function allowancesOf(list) {
  const out = { prog: [], thing: [], left: [] };
  if (list === undefined || list === null) return out;
  if (!isArray(list) || list.length > LIMITS_V2.allowances) return null;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a === null || typeof a !== 'object' || isArray(a)) return null;
    const ks = ownKeys(a);
    if (ks.length !== 3 || !hasOwn(a, 'program') || !hasOwn(a, 'thing') || !hasOwn(a, 'amount')) return null;
    if (!isLabel(a.program, LIMITS_V2.target) || !isLabel(a.thing, LIMITS_V2.thing) || !isBudget(a.amount, 9007199254740991)) return null;
    for (let j = 0; j < i; j++) if (out.prog[j] === a.program && out.thing[j] === a.thing) return null;
    out.prog[i] = a.program; out.thing[i] = a.thing; out.left[i] = a.amount;
  }
  return out;
}
function handOver(store, writes) {
  if (typeof store.apply === 'function') { store.apply(writes); return; }
  if (typeof store.put !== 'function' || typeof store.delete !== 'function') return;
  for (let i = 0; i < writes.length; i++) { if (writes[i][1] === null) store.delete(writes[i][0]); else store.put(writes[i][0], writes[i][1]); }
}

/**
 * execute(parts, input, fuel, memory, memoryBudget, world, fn) -> {ending, reason, text, line, fuelLeft, memory, value}:
 * the signature of machine.js execute. WorldClass: the World the run is given (state.js World, or a subclass with more
 * built-ins); compileFn: the compiler (box.js compile, or a candidate's). probe: {world(ms)} adds up the time spent in
 * the World's own methods when asked (measure only).
 */
export function makeBox(execute, { WorldClass = World, compileFn = compile, partsOf = (p) => Program.parts(p) } = {}) {
  function run(program, input = 'null', options = undefined) {
    const o = options;
    const fuelBudget = o && o.fuel !== undefined ? o.fuel : LIMITS.fuel;
    const memoryBudget = o && o.memory !== undefined ? o.memory : LIMITS.memory;
    const asked = o && o.version !== undefined ? o.version : undefined;
    const given = typeof program === 'string' ? null : partsOf(program);
    const version = asked !== undefined ? asked : given !== null ? given.version : 1;
    if (!isVersion(version) && !(given !== null && given.version === version)) return ended2(ENDING.refused, REASON_V2.versionUnknown, 0, 0, '', 'the box has language versions 1, 2 and 3');
    if (given !== null && given.version !== version) return ended2(ENDING.refused, REASON_V2.versionUnknown, 0, 0, '', 'the program was compiled in version ' + given.version);
    const end = version === 1 ? ended : version === 2 ? ended2 : ended3;
    if (!isBudget(fuelBudget, LIMITS.fuel) || !isBudget(memoryBudget, LIMITS.memory)) return end(ENDING.refused, REASON.budget, 0, 0, '', 'a budget must be a whole number from 0 to the limit');
    let parts;
    if (typeof program === 'string') {
      const c = compileFn(program, version);
      if (!c.ok) return end(c.ending, c.reason, 0, 0, '', c.text, c.line);
      parts = partsOf(c.program);
    } else {
      parts = given;
      if (parts === null) return end(ENDING.refused, REASON.sourceNotText, 0, 0, '', 'not a program');
    }
    let world = null, fn = parts.main;
    if (version >= 2) {
      const entry = o && o.entry !== undefined ? o.entry : 'main';
      const e = typeof entry === 'string' ? parts.entryMap[entry] : undefined;
      if (e === undefined) return end(ENDING.refused, REASON_V2.noEntry, 0, 0, '', 'the program has no entry ' + entry);
      fn = e.fn;
      const d = declare(o ? o.reach : undefined);
      if (!d.ok) return end(ENDING.refused, REASON_V2.reachInvalid, 0, 0, '', d.text);
      if (o && (!isName(o.signer) || !isName(o.caller) || !isName(o.owner) || !isName(o.name))) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'signer, caller, owner and name are strings');
      if (o && (tooLong(o.signer) || tooLong(o.caller) || tooLong(o.name))) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'signer, caller and name are too long');
      const allowances = allowancesOf(o ? o.allowances : undefined);
      if (allowances === null) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'allowances');
      let store = o ? o.store : undefined;
      if (store === undefined || store === null) store = new MemoryStore();
      else if (!isStore(store)) {
        if (!isStoreData(store)) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'a store has get, put, delete and scan, or is a record of key -> value text');
        store = new MemoryStore(store);
      }
      const programs = o ? o.programs : undefined;
      if (programs !== undefined && programs !== null && typeof programs !== 'object') return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'the table of programs is a record or has resolve()');
      const hidden = o && o.hidden !== undefined && o.hidden !== null ? o.hidden : null;
      if (hidden !== null && !isLabel(hidden, 64)) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'hidden is a prefix of 1 to 64 characters');
      const numbers = numbersOf(o ? o.numbers : undefined);
      if (numbers === null) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'numbers is the text of a record of integers');
      const name = (k) => (o && typeof o[k] === 'string' ? o[k] : null);
      world = new WorldClass(store, tableOf(programs), name('signer'), typeof (o && o.caller) === 'string' ? o.caller : name('signer'), name('owner'), name('name'), d.reach, e.reads, allowances, hidden, numbers);
    }
    if (typeof input !== 'string') return end(ENDING.refused, REASON.inputNotText, 0, 0, '');
    if (input.length > LIMITS.input) return end(ENDING.refused, REASON.inputTooLong, 0, 0, '', 'the input is too long');
    let read;
    try { read = readInput(input, false); } catch (e) {
      if (!(e instanceof Stop)) throw e;
      return end(e.ending, e.reason, 0, 0, '', e.text);
    }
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
    const ov = world.overlay, writes = [];
    for (let i = 0; i < ov.k.length; i++) writes[i] = freeze([ov.k[i], ov.v[i]]);
    freeze(writes);
    handOver(world.store, writes);
    return end(ENDING.ok, REASON.none, fuelBudget - w.fuelLeft, r.memory, w.text, '', 0, writes);
  }
  return { compile: compileFn, run };
}
