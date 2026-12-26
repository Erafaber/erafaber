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
// store.js: get and scan, and apply(writes) or put and delete, or none of them when the host
// applies result.writes itself; or a record of key -> value text, or absent: an empty store), reach (the program's
// declaration, reach.js), programs (the table calls resolve names through: see tableOf), signer
// (the participant who signed the order: signer() in every program of the run), caller (who
// called the outermost program: caller() there; the signer when absent; a callee's caller() is the
// name of the program that called it), owner (the program's owner), name (the program's name in
// the table: a call back to it is a re-entry; allowances to it are its), entry (the entry to run:
// main when absent), allowances (the signer's: [{program, thing, amount}, ...], what allowance()
// and consume() of that program see during this run only), hidden (a prefix of keys the host keeps
// for itself, 1 to 64 characters: a read, write, delete of such a key or a scan of a prefix inside
// it is a fault, 216, whatever the reach; a scan of a shorter prefix never shows them; the chain
// gives "~", its registry and sequence numbers; the store's scan is then given a fourth argument,
// `before`, and must list only keys below it), numbers (the text of a record of integers: what
// numbers() gives the outermost program, {} when absent; a host's resolve() gives a callee's as
// `numbers`, and may give `as`, the name the callee is known by when it is not the name it was
// called by: caller() of its callees, its allowances, a re-entry). A host's resolve() may answer {retired: true} for a version it refuses to run: a call
// of it is a fault, 217; or {home: true} for one it runs for another signer only: a fault, 218.
//
// Version 5 (programs that meet by reading and by message; blockchain/CONTRACT.md row 9a), besides:
//   before     the store as the last block left it (get and scan, or a record; absent: `store`): every key that is not
//              the program's own is read there, and a reading entry of another program runs there whole
//   own        the prefix of the program's own keys: read live, the only ones it writes ("<name>/" when absent, '' when
//              it has no name). A table's entry gives its own as `own`
//   entries    {entry: {read, write}}: the reach of an entry that has one narrower than the program's (a table's too)
//   sent       {last: the number of the program's last message, known?: of its last one when the last block ended (those
//              after it wait; `last` when absent), fate(name, n) -> {reason, state} | null as that block left it, or a
//              record {n: {reason, state}} of the program's own}: what sent(n) knows. Absent: nothing sent yet
//   deliver    a list of messages [{block, carry: [{amount, thing}], draw?, from, fuel, number, payer, value}]: `entry` runs
//              once for each, in order, on its value (a canonical text), all in one run: caller() is `from`, signer()
//              null, stamp() the message's, allowance() what it carries; each spends at most its own `fuel`. The input
//              and `fuel` are not used. The first that does not end ok ends the run so, nothing kept, and its place is
//              in `at`; all ok: the result is their count
// A table's entry of version 5 may say `inbox`: {fuel: what a message to it must bring, from?: the names it takes messages
// of (declare.js, chain version 8): a message of another pays nothing for its applying, and brings 0}. The result has `messages`, what
// the run sent: [{carry, fuel, number, payer, to, value}] ([] unless it ended ok), and the digest covers them. A
// program of version 5 and one of an older version never call each other (211).
//
// Version 6 (live links, slots; row 9b), besides:
//   links      (self, name) -> "none" | "asked" | "waits" | "stands", the link of two programs as the block began, or a
//              record {"self name": state} ("asked" is of the one that asked; the others are of both). Absent: none
//   sent       with others(name) -> {last, known} of a program called along a link, or programs: {name: {last, known}}
//   height     the number of the block the run is part of (height()); 0 when absent
//   shown      the fuel limit the program is told (fuel()), when the host gives it less than that; `fuel` when absent
//   places     where the program keeps slots (["<place>/", ...] under `own`): what the version in force says, when that is
//              not the one that runs; what `entries` says when absent. A slot entry that writes elsewhere does not run (219).
//              A table's entry may say it too. A host that keeps what slotsOf (reach.js) made of the entries gives it as
//              `slots`, here and in what its resolve() answers
// A table's entry of version 6 may say `links`: {fuel: what deciding an ask may use}. What a run sent (`messages`) says
// besides who sent it (from: a program called along a link sends in its own name) and its kind: "message", "ask" (link)
// or "close" (unlink); `used`, sorted pairs of names, the links the run called along; the digest covers both.
//
// The input is JSON text (integers only). The result is the canonical text of the value main
// returned (sorted keys, no spaces, ASCII only), '' when the run did not end ok. The digest is
// SHA-256 of the box's version, the ending code, the reason code, the fuel used and the exact
// bytes of the result, and in version 2 the keys written and deleted with their value bytes:
// never the reader's text or the line, which travel beside it. In version 2 the writes reach the
// store only when the run ends ok; otherwise the store is left as it was.

import { LIMITS, LIMITS_V2, LIMITS_V3, LIMITS_V4, LIMITS_V5, LIMITS_V6, SENDERS } from './limits.js';
import { ENDING, ENDING_NAMES, REASON, REASON_TEXT, REASON_V2, REASON_TEXT_V2 } from './codes.js';
import { PRICES, PRICES_V2, PRICES_V3, PRICES_V4, PRICES_V5, PRICES_V6, PRICE_FACTOR } from './prices.js';
import { compileSource, CompileError } from './compile.js';
import { readInput, writeResult, Stop, quote, Rec } from './values.js';
import { execute } from './machine.js';
import { sha256 } from './sha256.js';
import { freeze, dict, hasOwn, joinParts, ownKeys, isArray } from './capture.js';
import { declare, slotsOf, Reach } from './reach.js';
import { MemoryStore, isStore, isStoreData } from './store.js';
import { World, within } from './state.js';

export { LIMITS, LIMITS_V2, LIMITS_V3, LIMITS_V4, LIMITS_V5, LIMITS_V6, ENDING, ENDING_NAMES, REASON, REASON_TEXT, REASON_V2, REASON_TEXT_V2, PRICES, PRICES_V2, PRICES_V3, PRICES_V4, PRICES_V5, PRICES_V6, PRICE_FACTOR, sha256, MemoryStore, Reach };
/** declareReach(data): a declaration of reach checked and made canonical, {ok, reach: {read, write, text, digest}} or {ok: false, text}. */
export { declare as declareReach };

/** The language versions of the box. A program is identified with its version. */
export const VERSIONS = freeze([1, 2, 3, 4, 5, 6]);
/** The newest version of the box: the language, the compiler, the prices and the limits together. */
export const VERSION = 6;
const HEADER = 'era 1 prices ' + PRICES.version + ' limits ' + LIMITS.version + '\n';
const HEADER_V2 = 'era 2 prices ' + PRICES_V2.version + ' limits ' + LIMITS_V2.version + '\n';
const HEADER_V3 = 'era 3 prices ' + PRICES_V3.version + ' limits ' + LIMITS_V3.version + '\n';
const HEADER_V4 = 'era 4 prices ' + PRICES_V4.version + ' limits ' + LIMITS_V4.version + '\n';
const HEADER_V5 = 'era 5 prices ' + PRICES_V5.version + ' limits ' + LIMITS_V5.version + '\n';
const HEADER_V6 = 'era 6 prices ' + PRICES_V6.version + ' limits ' + LIMITS_V6.version + '\n';
const isVersion = (v) => v === 1 || v === 2 || v === 3 || v === 4 || v === 5 || v === 6;
const VERSIONS_TEXT = 'the box has language versions 1, 2, 3, 4, 5 and 6';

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

/** The digest of an ending of version 3: as version 2's, under the header of version 3. */
export function digestOf3(ending, reason, fuel, result, writes) {
  return sha256(result + writesText(writes), HEADER_V3 + ending + '\n' + reason + '\n' + fuel + '\n');
}

function ended3(ending, reason, fuel, memory, result, text, line, writes = NO_WRITES) {
  return freeze({
    ending, name: ENDING_NAMES[ending], reason, fuel, memory, result,
    digest: digestOf3(ending, reason, fuel, result, writes),
    text: text || (reason ? REASON_TEXT_V2[reason] : ''), line: line || 0, writes,
  });
}

/** The digest of an ending of version 4: as version 2's, under the header of version 4. */
export function digestOf4(ending, reason, fuel, result, writes) {
  return sha256(result + writesText(writes), HEADER_V4 + ending + '\n' + reason + '\n' + fuel + '\n');
}

function ended4(ending, reason, fuel, memory, result, text, line, writes = NO_WRITES) {
  return freeze({
    ending, name: ENDING_NAMES[ending], reason, fuel, memory, result,
    digest: digestOf4(ending, reason, fuel, result, writes),
    text: text || (reason ? REASON_TEXT_V2[reason] : ''), line: line || 0, writes,
  });
}

/** The text of the messages a run sent that its digest covers: their count, then a line a message. */
export function messagesText(messages) {
  const lines = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i], parts = [];
    for (let j = 0; j < m.carry.length; j++) parts[j] = quote(m.carry[j].thing) + ' ' + m.carry[j].amount;
    lines[i] = quote(m.to) + ' ' + m.number + ' ' + m.fuel + ' [' + joinParts(parts, ',') + '] ' + (m.payer === null ? '-' : quote(m.payer)) + ' ' + m.value + '\n';
  }
  return '\n' + messages.length + '\n' + joinParts(lines, '');
}

/** The digest of an ending of version 5: as version 2's, under the header of version 5, then the messages sent (messagesText). */
export function digestOf5(ending, reason, fuel, result, writes, messages) {
  return sha256(result + writesText(writes) + messagesText(messages), HEADER_V5 + ending + '\n' + reason + '\n' + fuel + '\n');
}

function ended5(ending, reason, fuel, memory, result, text, line, writes = NO_WRITES, messages = NO_WRITES, at = -1) {
  const r = {
    ending, name: ENDING_NAMES[ending], reason, fuel, memory, result,
    digest: digestOf5(ending, reason, fuel, result, writes, messages),
    text: text || (reason ? REASON_TEXT_V2[reason] : ''), line: line || 0, writes, messages,
  };
  if (at >= 0) r.at = at; // of a run that applies messages: the one that ended it
  return freeze(r);
}

/** What a run of version 6 sent and the links it used, as its digest covers them: a line a message with its sender and its kind, then a line a pair. */
export function meetingsText(messages, used) {
  const lines = [], pairs = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i], parts = [];
    for (let j = 0; j < m.carry.length; j++) parts[j] = quote(m.carry[j].thing) + ' ' + m.carry[j].amount;
    lines[i] = m.kind + ' ' + (m.from === null ? '-' : quote(m.from)) + ' ' + quote(m.to) + ' ' + m.number + ' ' + m.fuel + ' [' + joinParts(parts, ',') + '] ' + (m.payer === null ? '-' : quote(m.payer)) + ' ' + m.value + '\n';
  }
  for (let i = 0; i < used.length; i++) pairs[i] = quote(used[i][0]) + ' ' + quote(used[i][1]) + '\n';
  return '\n' + messages.length + '\n' + joinParts(lines, '') + '\n' + used.length + '\n' + joinParts(pairs, '');
}

/** The digest of an ending of version 6: as version 2's, under the header of version 6, then what it sent and the links it used (meetingsText). */
export function digestOf6(ending, reason, fuel, result, writes, messages, used) {
  return sha256(result + writesText(writes) + meetingsText(messages, used), HEADER_V6 + ending + '\n' + reason + '\n' + fuel + '\n');
}

function ended6(ending, reason, fuel, memory, result, text, line, writes = NO_WRITES, messages = NO_WRITES, at = -1, used = NO_WRITES) {
  const r = {
    ending, name: ENDING_NAMES[ending], reason, fuel, memory, result,
    digest: digestOf6(ending, reason, fuel, result, writes, messages, used),
    text: text || (reason ? REASON_TEXT_V2[reason] : ''), line: line || 0, writes, messages, used,
  };
  if (at >= 0) r.at = at;
  return freeze(r);
}

/** The pairs of programs a run called along, each once, sorted. */
function pairsOf(used) {
  const out = [];
  for (let i = 0; i < used.length; i++) {
    const u = used[i];
    let j = out.length;
    while (j > 0 && (out[j - 1][0] > u[0] || (out[j - 1][0] === u[0] && out[j - 1][1] > u[1]))) j--;
    if (j > 0 && out[j - 1][0] === u[0] && out[j - 1][1] === u[1]) continue;
    for (let k = out.length; k > j; k--) out[k] = out[k - 1];
    out[j] = u;
  }
  return freeze(out);
}

/** Compiles a source text in language `version`: {ok: true, program} or {ok: false, ending, reason, text, line}. */
export function compile(source, version = 1) {
  if (!isVersion(version)) return freeze({ ok: false, ending: ENDING.refused, reason: REASON_V2.versionUnknown, text: VERSIONS_TEXT, line: 0 });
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

/** One version of a program of the table, made ready: {parts, reach, owner, numbers, as} or {bad: why}. */
/**
 * Is x the text of a record of integers (what numbers() gives a program), at most a kept value
 * long? The text, '{}' when x is absent, or null.
 */
function numbersOf(x) {
  if (x === undefined || x === null) return '{}';
  if (typeof x !== 'string' || x.length > LIMITS_V2.value) return null;
  let v;
  try { v = readInput(x, true).value; } catch (e) { if (e instanceof Stop) return null; throw e; }
  if (!(v instanceof Rec)) return null;
  for (let i = 0; i < v.v.length; i++) if (typeof v.v[i] !== 'number') return null;
  return x;
}

function readyEntry(e, fromHost) {
  if (e === null || typeof e !== 'object') return { bad: 'not an entry of the table' };
  if (fromHost && e.retired === true) return { retired: true };
  if (fromHost && e.home === true) return { home: true };
  const numbers = numbersOf(e.numbers);
  if (numbers === null) return { bad: 'its numbers are not the text of a record of integers' };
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
  const d = declare(e.reach, parts.version);
  if (!d.ok) return { bad: d.text };
  const entries = parts.version >= 5 ? entriesOf(e.entries, parts) : null;
  if (typeof entries === 'string') return { bad: entries };
  const own = parts.version < 5 || e.own === undefined || e.own === null ? null : e.own, inbox = parts.version < 5 || e.inbox === undefined || e.inbox === null ? 0 : e.inbox.fuel;
  if (own !== null && !isLabel(own, LIMITS_V2.target + 1)) return { bad: 'the prefix of its own keys (own) is a string of at most ' + (LIMITS_V2.target + 1) + ' characters' };
  if (!isBudget(inbox, LIMITS.fuel)) return { bad: 'what its inbox asks for a message is a whole number of fuel' };
  const senders = parts.version < 6 || inbox === 0 || e.inbox.from === undefined ? null : e.inbox.from;
  if (senders !== null) {
    if (!isArray(senders) || senders.length > SENDERS.from) return { bad: 'the names its inbox takes messages of are a list of at most ' + SENDERS.from };
    for (let i = 0; i < senders.length; i++) if (!isLabel(senders[i], SENDERS.name)) return { bad: 'a name its inbox takes messages of is a string of at most ' + SENDERS.name + ' characters' };
  }
  const links = parts.version < 6 || e.links === undefined || e.links === null ? 0 : e.links.fuel, slots = parts.version < 6 ? null : fromHost && e.slots !== undefined ? e.slots : slotsOf(entries, LIMITS_V6.slots);
  if (!isBudget(links, LIMITS.fuel)) return { bad: 'what deciding an ask for a link may use is a whole number of fuel' };
  if (typeof slots === 'string') return { bad: slots };
  const places = placesOf(e.places, slots);
  if (places === null) return { bad: 'the places of its slots are not valid' };
  const owner = e.owner === undefined ? null : e.owner;
  if (owner !== null && typeof owner !== 'string') return { bad: 'the owner is not a string' };
  // the name the callee is known by (caller() of its callees, its allowances), when it is not the
  // name it was called by: a host gives it for a program that must not act under that name
  const as = e.as === undefined || e.as === null ? null : e.as;
  if (as !== null && (typeof as !== 'string' || as.length === 0 || tooLong(as))) return { bad: 'the name it is known by (as) is a string of at most ' + LIMITS_V2.target + ' characters' };
  return { parts, reach: d.reach, owner, numbers, as, entries, own, inbox, senders, links, slots, places };
}

/** Era version 6: where a program keeps slots, what the host says (a list of at most LIMITS_V6.slots places) or what its entries declare; or null. */
function placesOf(data, slots) {
  if (data === undefined || data === null) return slots === null ? NO_WRITES : slots.places;
  if (!isArray(data) || data.length > LIMITS_V6.slots) return null;
  for (let i = 0; i < data.length; i++) if (!isLabel(data[i], LIMITS_V2.key) || (i > 0 && !(data[i - 1] < data[i]))) return null;
  return data;
}

/** Era version 6: the links of a run, (self, name) -> state, from the host's function or its record; null when neither. */
function linksOf(data) {
  if (data === undefined || data === null) return () => 'none';
  if (typeof data === 'function') return data;
  if (typeof data !== 'object' || isArray(data)) return null;
  const at = (a, b) => (hasOwn(data, a + ' ' + b) ? data[a + ' ' + b] : undefined);
  return (self, name) => { const s = at(self, name), t = at(name, self); return s !== undefined ? s : t !== undefined && t !== 'asked' ? t : 'none'; };
}

const NOTHING_SENT = freeze({ last: 0, known: 0 });
/** Era version 6: {last, known} of what another program sent before the run, from the host's function or its record. */
function othersOf(data) {
  if (data === undefined || data === null) return () => NOTHING_SENT;
  if (typeof data.others === 'function') return data.others;
  const p = data.programs;
  if (p === undefined || p === null) return () => NOTHING_SENT;
  return (name) => (typeof p === 'object' && hasOwn(p, name) ? { last: p[name].last, known: p[name].known === undefined ? p[name].last : p[name].known } : NOTHING_SENT);
}

/** Era version 5: the declared reach of each entry that has its own, {entry: Reach} (null: none), or why they are not valid. */
function entriesOf(data, parts) {
  if (data === undefined || data === null) return null;
  if (typeof data !== 'object' || isArray(data)) return 'entries is a record {entry: {read, write}}';
  const names = ownKeys(data), out = dict();
  for (let i = 0; i < names.length; i++) {
    if (parts.entryMap[names[i]] === undefined) return 'entries names an entry the program does not have: ' + names[i];
    const d = declare(data[names[i]], parts.version, true);
    if (!d.ok) return d.text;
    out[names[i]] = d.reach;
  }
  return out;
}

const NO_FATE = () => null;
/** Era version 5: what a run knows of the messages its program sent before, {last, fate}, or null when it is not of the right shape. */
function sentOf(data, name) {
  if (data === undefined || data === null) return { last: 0, known: 0, fate: NO_FATE };
  if (typeof data !== 'object' || !isBudget(data.last, 9007199254740991)) return null;
  const f = data.fate, last = data.last, known = data.known === undefined || data.known === null ? last : data.known;
  if (!isBudget(known, last)) return null;
  if (f === undefined || f === null) return { last, known, fate: NO_FATE };
  if (typeof f === 'function') return { last, known, fate: f };
  if (typeof f !== 'object') return null;
  return { last, known, fate: (who, n) => (who === name && hasOwn(f, '' + n) ? f['' + n] : null) };
}

/** Is x a list of messages to apply (the top: deliver), each value a text? Their values are read when each is applied. */
function areMessages(x) {
  if (!isArray(x) || x.length > LIMITS_V5.deliver) return false;
  let chars = 0, fuel = PRICES.call;
  for (let i = 0; i < x.length; i++) {
    const m = x[i];
    if (m === null || typeof m !== 'object' || !isLabel(m.from, LIMITS_V2.target) || !isBudget(m.block, 9007199254740991) || !isBudget(m.number, 9007199254740991) || !isBudget(m.fuel, LIMITS.fuel)) return false;
    if (m.draw !== undefined && !isLabel(m.draw, 64)) return false;
    if (typeof m.value !== 'string' || (m.payer !== null && !isLabel(m.payer, LIMITS_V2.target)) || !isArray(m.carry) || m.carry.length > LIMITS_V2.allowances) return false;
    for (let j = 0; j < m.carry.length; j++) {
      const c = m.carry[j];
      if (c === null || typeof c !== 'object' || !isLabel(c.thing, LIMITS_V2.thing) || !isBudget(c.amount, 9007199254740991)) return false;
    }
    chars += m.value.length; fuel += m.fuel;
    if (chars > LIMITS.input || fuel > LIMITS.fuel) return false;
  }
  return true;
}

/**
 * The table a run resolves calls through, from what the host hands in: an object with
 * resolve(name, version) -> {program, reach, owner, numbers?, as?} | null (version 0: the version in force;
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

/**
 * The writes of a run that ended ok, to the store: apply(writes) once when the store has it (the
 * host makes it atomic); a store of the four methods of version 2 gets them one put or delete at a
 * time, in key order; a store that only reads (get and scan) gets nothing, and its host applies
 * the run's writes itself.
 */
function handOver(store, writes) {
  if (typeof store.apply === 'function') { store.apply(writes); return; }
  if (typeof store.put !== 'function' || typeof store.delete !== 'function') return;
  for (let i = 0; i < writes.length; i++) { if (writes[i][1] === null) store.delete(writes[i][0]); else store.put(writes[i][0], writes[i][1]); }
}

const isBudget = (n, limit) => typeof n === 'number' && n >= 0 && n <= limit && n % 1 === 0;
const isName = (x) => x === undefined || x === null || typeof x === 'string';
const isLabel = (x, limit) => typeof x === 'string' && x.length >= 1 && x.length <= limit;
const tooLong = (x) => typeof x === 'string' && x.length > LIMITS_V2.target;

/**
 * The signer's allowances of a run, from the host (absent or null: none): {prog, thing, left}, or
 * null when they are not a list of at most LIMITS_V2.allowances records {program, thing, amount}
 * with nothing else, program and thing non-empty strings of at most LIMITS_V2.target and
 * LIMITS_V2.thing characters, amount a whole number from 0, and no (program, thing) twice.
 */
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

// The machine's registers, the writer's buffer and the run's state are the module's own: a run in
// progress must never be interrupted by another. A store or a table is host code the box calls
// while a program runs; if it runs the box again, that is a defect of the host (the outer run
// would otherwise end with a wrong result and a valid digest), so the box refuses to be entered.
let running = false;

/**
 * Runs a program (a Program, or a source text compiled first) on the input text, with the options
 * above, within a budget of fuel and memory no larger than the chain's limits (the limits when not
 * given). Never throws for anything a program, an input, a budget or a context does; ends in
 * exactly one of the six endings. Throws a box defect when it is entered while a run is in progress
 * (a store's get or scan, or a table's resolve, that runs the box).
 */
export function run(program, input = 'null', options = undefined) {
  if (running) throw new Error('box defect: the box was entered while a run is in progress (a store or a table must not run the box)');
  running = true;
  try { return runOnce(program, input, options); } finally { running = false; }
}

function runOnce(program, input, options) {
  const o = options;
  const fuelBudget = o && o.fuel !== undefined ? o.fuel : LIMITS.fuel;
  const memoryBudget = o && o.memory !== undefined ? o.memory : LIMITS.memory;
  const asked = o && o.version !== undefined ? o.version : undefined;
  const given = typeof program === 'string' ? null : Program.parts(program);
  const version = asked !== undefined ? asked : given !== null ? given.version : 1;
  if (!isVersion(version)) return ended2(ENDING.refused, REASON_V2.versionUnknown, 0, 0, '', VERSIONS_TEXT);
  if (given !== null && given.version !== version) return ended2(ENDING.refused, REASON_V2.versionUnknown, 0, 0, '', 'the program was compiled in version ' + given.version);
  const end = version === 1 ? ended : version === 2 ? ended2 : version === 3 ? ended3 : version === 4 ? ended4 : version === 5 ? ended5 : ended6;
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
  if (version >= 2) {
    const entry = o && o.entry !== undefined ? o.entry : 'main';
    const e = typeof entry === 'string' ? parts.entryMap[entry] : undefined;
    if (e === undefined) return end(ENDING.refused, REASON_V2.noEntry, 0, 0, '', 'the program has no entry ' + entry);
    fn = e.fn;
    const d = declare(o ? o.reach : undefined, version);
    if (!d.ok) return end(ENDING.refused, REASON_V2.reachInvalid, 0, 0, '', d.text);
    const entries = version >= 5 && o ? entriesOf(o.entries, parts) : null;
    if (typeof entries === 'string') return end(ENDING.refused, REASON_V2.reachInvalid, 0, 0, '', entries);
    const reach = entries !== null && entries[entry] !== undefined ? entries[entry] : d.reach;
    if (o && (!isName(o.signer) || !isName(o.caller) || !isName(o.owner) || !isName(o.name))) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'signer, caller, owner and name are strings');
    // what signer() and caller() hand a program is a name: no longer than the name of a call
    if (o && (tooLong(o.signer) || tooLong(o.caller) || tooLong(o.name))) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'signer, caller and name are at most ' + LIMITS_V2.target + ' characters');
    const allowances = allowancesOf(o ? o.allowances : undefined);
    if (allowances === null) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'allowances are a list of at most ' + LIMITS_V2.allowances + ' {program, thing, amount}: names of 1 to ' + LIMITS_V2.target + ' and ' + LIMITS_V2.thing + ' characters, a whole amount from 0, no pair twice');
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
    // caller() of the outermost program: the host's caller, the signer when none is given
    world = new World(store, tableOf(programs), name('signer'), typeof (o && o.caller) === 'string' ? o.caller : name('signer'), name('owner'), name('name'), reach, e.reads, allowances, hidden, numbers);
    if (version >= 5) {
      let before = o ? o.before : undefined;
      if (before === undefined || before === null) before = store;
      else if (!isStore(before)) {
        if (!isStoreData(before)) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'before is a store, or a record of key -> value text');
        before = new MemoryStore(before);
      }
      const own = o && o.own !== undefined && o.own !== null ? o.own : name('name') === null ? '' : name('name') + '/';
      if (typeof own !== 'string' || own.length > LIMITS_V2.target + 1) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'own is a prefix of at most ' + (LIMITS_V2.target + 1) + ' characters');
      const sent = sentOf(o ? o.sent : undefined, name('name'));
      if (sent === null) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'sent is {last: a whole number, fate}');
      world.meetWith(before, own, sent.last, sent.known, sent.fate);
      if (version >= 6) {
        const slots = o && o.slots !== undefined ? o.slots : slotsOf(entries, LIMITS_V6.slots), links = linksOf(o ? o.links : undefined);
        if (typeof slots === 'string') return end(ENDING.refused, REASON_V2.reachInvalid, 0, 0, '', slots);
        const places = placesOf(o ? o.places : undefined, slots), height = o && o.height !== undefined ? o.height : 0, told = o && o.shown !== undefined ? o.shown : fuelBudget;
        if (links === null || places === null || !isBudget(height, 9007199254740991) || !isBudget(told, LIMITS.fuel) || told < fuelBudget) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'links, places, height or shown are not what a run of version 6 is given');
        const slotted = slots !== null && slots.entries[entry] === true;
        if (slotted && o.deliver !== undefined && o.deliver !== null) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'a slot entry applies no messages');
        // as state.js open() asks of a callee: only where the version in force keeps slots is a slot its caller's alone
        if (slotted && !within(slots.places, places)) return end(ENDING.refused, REASON_V2.noLink, 0, 0, '', "'" + entry + "' writes slots where the version in force when the block began keeps none");
        world.linkWith(links, othersOf(o ? o.sent : undefined), height, o && o.deliver ? 0 : told - fuelBudget, places, slotted);
      }
      if (o && o.deliver !== undefined && o.deliver !== null) {
        if (e.reads || !areMessages(o.deliver)) return end(ENDING.refused, REASON_V2.contextInvalid, 0, 0, '', 'deliver is a list of messages, for an entry that may write');
        return deliver(parts, fn, world, o.deliver, memoryBudget, end);
      }
    }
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
  const writes = finish(world);
  return end(ENDING.ok, REASON.none, fuelBudget - w.fuelLeft, r.memory, w.text, '', 0, writes, version >= 5 ? freeze(world.sends) : undefined, -1, version >= 6 ? pairsOf(world.used) : undefined);
}

/** The whole run ended ok: its writes are handed to the store as one set, in key order (store.js). */
function finish(world) {
  const ov = world.overlay, writes = [];
  for (let i = 0; i < ov.k.length; i++) writes[i] = freeze([ov.k[i], ov.v[i]]);
  freeze(writes);
  handOver(world.store, writes);
  return writes;
}

/**
 * Era version 5: the entry run once for each message, in order, all in one run (the top: deliver). A message pays out of
 * the fuel it brought, the same whether it is alone or among others: PRICES_V5.deliver, its value read as an input is,
 * its entry's reach and its work; what the entry returns is not written out. The run itself pays PRICES.call once. The
 * memory is the run's, shared by all.
 */
function deliver(parts, fn, world, messages, memoryBudget, end) {
  let fuel = PRICES.call, memory = 0;
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    // its characters are paid before they are read: a long value brought too little to read it costs no reading
    if (PRICES_V5.deliver + (m.value.length >> PRICES.inputShift) > m.fuel) return end(ENDING.outOfFuel, REASON.none, fuel + m.fuel, memory, '', 'out of fuel before the message is applied', 0, NO_WRITES, NO_WRITES, i);
    let read;
    try { read = readInput(m.value, false); } catch (e) {
      if (!(e instanceof Stop)) throw e;
      return end(ENDING.fault, REASON_V2.storeValue, fuel, memory, '', e.text, 0, NO_WRITES, NO_WRITES, i);
    }
    const first = PRICES_V5.deliver + read.fuel;
    if (first > m.fuel) return end(ENDING.outOfFuel, REASON.none, fuel + m.fuel, memory, '', 'out of fuel before the message is applied', 0, NO_WRITES, NO_WRITES, i);
    if (memory + read.memory > memoryBudget) return end(ENDING.outOfMemory, REASON.none, fuel + first, memory, '', 'out of memory while copying a message in', 0, NO_WRITES, NO_WRITES, i);
    world.receive(m);
    const r = execute(parts, readInput(m.value, true).value, m.fuel - first, memory + read.memory, memoryBudget, world, fn);
    fuel += m.fuel - r.fuelLeft;
    memory = r.memory;
    if (r.ending !== ENDING.ok) return end(r.ending, r.reason, fuel, memory, '', r.text, r.line, NO_WRITES, NO_WRITES, i);
  }
  return end(ENDING.ok, REASON.none, fuel, memory, '' + messages.length, '', 0, finish(world), freeze(world.sends), -1, pairsOf(world.used));
}
