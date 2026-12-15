// What a run of Era version 2 has beside its registers: the store and the run's overlay of
// writes, the reach in force, the frames of calls between programs, and the built-ins of text and
// sort. The machine (machine.js) hands fuel and memory to these methods in w.fuel and w.mem and
// takes them back after; every method charges before it works and throws Stop for its endings.
//
// Order inside a built-in, as in prices.js: the checks of kind and range (fault), the fuel of the
// access or of the work (out of fuel), the checks that need that work (reach: fault), the memory
// (out of memory), then the work.

import { LIMITS, LIMITS_V2 } from './limits.js';
import { ENDING, REASON_V2 as REASON } from './codes.js';
import { PRICES_V2 as P, keyFuel, reachFuel, meetFuel, scanFuel, joinFuel, sliceFuel, sortFuelOf, stringFuel, lookupFuel, moveFuel, listMemory, recordMemory, stringMemory } from './prices.js';
import { Rec, find, Stop, newArray, readInput, writeResult } from './values.js';
import { resolve, meet, holds, holdsPrefix, resolveWork, filledChars, startsWith, EMPTY_SET } from './reach.js';
import { Overlay } from './store.js';
import { isArray, sliceText, joinParts, charCodeAt } from './capture.js';

const L2 = LIMITS_V2;
const kindName = (v) => (v === null ? 'null' : typeof v === 'number' ? 'an integer' : typeof v === 'string' ? 'a string'
  : typeof v === 'boolean' ? 'a boolean' : isArray(v) ? 'a list' : 'a record');
const wrongKind = (what, v) => new Stop(ENDING.fault, REASON.wrongKind, what + ', found ' + kindName(v));
const fault = (reason, text) => new Stop(ENDING.fault, reason, text);
const shown = (s) => (s.length > 60 ? sliceText(s, 0, 57) + '...' : s);
const isName = (c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95 || c === 45 || c === 46;
const isIdStart = (c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;

/** Decimal digits of a safe integer, with its sign. */
function digits(x) {
  let n = x < 0 ? 2 : 1, a = x < 0 ? 0 - x : x;
  while (a >= 10) { a = (a - a % 10) / 10; n++; }
  return n;
}

/**
 * Reads the name of a call: `name`, `name@3` (that version), `name:entry`, `name@3:entry`.
 * name: letters, digits, _ - . ; version: a whole number from 1, no leading 0; entry: a function
 * name (main when absent). Returns false when the text is not such a name (this.t* hold the parts).
 */
function parseTarget(w, s) {
  const n = s.length;
  let i = 0;
  while (i < n && isName(charCodeAt(s, i))) i++;
  if (i === 0) return false;
  w.tName = sliceText(s, 0, i);
  w.tVersion = 0; w.tEntry = 'main';
  if (i < n && charCodeAt(s, i) === 64) { // @
    i++;
    const from = i;
    let v = 0;
    while (i < n && charCodeAt(s, i) >= 48 && charCodeAt(s, i) <= 57) { v = v * 10 + charCodeAt(s, i) - 48; i++; }
    if (i === from || charCodeAt(s, from) === 48 || i - from > 9) return false;
    w.tVersion = v;
  }
  if (i < n && charCodeAt(s, i) === 58) { // :
    i++;
    const from = i;
    if (i >= n || !isIdStart(charCodeAt(s, i))) return false;
    while (i < n && (isIdStart(charCodeAt(s, i)) || (charCodeAt(s, i) >= 48 && charCodeAt(s, i) <= 57))) i++;
    w.tEntry = sliceText(s, from, i);
  }
  return i === n;
}

export class World {
  fuel = 0; mem = 0; memBudget = 0;
  store; table; caller; owner;
  overlay = new Overlay();
  // the frame in force: what it may read and write, and whether it may only read
  read = EMPTY_SET; write = EMPTY_SET; ro = false;
  // the outermost program
  topName; topReach; topRo;
  // frames of calls between programs, f = 0 .. n-1: the callee's name, the caller's reach and
  // read-only mark (restored when the callee returns), the overlay's mark when it started, whether
  // it was attempt(), and the machine's depth at the call
  fName = []; fRead = []; fWrite = []; fRo = []; fMark = []; fTry = []; fDepth = [];
  tries = 0;
  // what enter() and unwind() give the machine
  calleeParts = null; calleeFn = 0; calleeInput = null; unwound = null;
  tName = ''; tVersion = 0; tEntry = '';

  /**
   * store: the store (the interface of store.js); table(name, version) -> {parts, reach, owner}
   * | {bad: text} | null; caller, owner, name: strings or null; reach: a Reach; reads: the entry
   * the host runs only reads.
   */
  constructor(store, table, caller, owner, name, reach, reads) {
    this.store = store; this.table = table; this.caller = caller; this.owner = owner;
    this.topName = name; this.topReach = reach; this.topRo = reads;
  }

  charge(units) {
    if (units > this.fuel) { this.fuel = 0; throw new Stop(ENDING.outOfFuel, REASON.none, 'out of fuel'); }
    this.fuel -= units;
  }
  alloc(units) {
    if (this.mem + units > this.memBudget) throw new Stop(ENDING.outOfMemory, REASON.none, 'out of memory');
    this.mem += units;
  }

  /** Charges the work and the memory of filling a declaration of reach for ctx, before it is filled. */
  fill(reach, ctx) {
    const filled = filledChars(reach, ctx);
    this.charge(resolveWork(reach, filled));
    this.alloc(filled * P.stringChar);
  }

  /** The reach of the outermost program, filled with the participant, its owner and its input. */
  begin(input) {
    const ctx = { caller: this.caller, owner: this.owner, input };
    this.fill(this.topReach, ctx);
    const r = resolve(this.topReach, ctx);
    this.read = r.read;
    this.write = this.topRo ? EMPTY_SET : r.write;
    this.ro = this.topRo;
  }

  // ---------------------------------------------------------------- the store

  key(k, what) {
    if (typeof k !== 'string') throw wrongKind(what + ' needs a string key', k);
    if (k.length > L2.key) throw fault(REASON.badArgument, what + ': a key is longer than ' + L2.key + ' characters');
  }

  /** A value of the store or of the overlay, read as an input is read; `ours`: written by this run. */
  parse(text, ours) {
    if (!ours && (typeof text !== 'string' || text.length > L2.value)) throw fault(REASON.storeValue, 'a value in the store is not an Era value');
    const first = text.length >> P.inputShift;
    this.charge(first);
    let r;
    try { r = readInput(text, false); } catch (e) {
      if (e instanceof Stop) throw fault(REASON.storeValue, 'a value in the store is not an Era value: ' + e.text);
      throw e;
    }
    this.charge(r.fuel - first);
    this.alloc(r.memory);
    return readInput(text, true).value;
  }

  /** read(key): the value, or null when the key is not there. */
  get(key) {
    this.key(key, 'read');
    const rs = this.read, ov = this.overlay;
    this.charge(P.store + keyFuel(key.length) + reachFuel(rs.n, rs.chars) + lookupFuel(ov.k.length, key.length));
    if (!holds(rs, key)) throw fault(REASON.outsideReach, "read of '" + shown(key) + "' is outside the declared reach");
    const i = find(ov.k, key);
    if (i >= 0) return ov.v[i] === null ? null : this.parse(ov.v[i], true);
    const text = this.store.get(key);
    if (text === undefined || text === null) return null;
    return this.parse(text, false);
  }

  /** Puts key's new value text (null: deleted) into the overlay. */
  set(key, text) {
    const ov = this.overlay, n = ov.k.length;
    this.charge(lookupFuel(n, key.length));
    const i = find(ov.k, key);
    if (i < 0) this.charge(moveFuel(n - (-1 - i)));
    this.alloc(P.entry + (text === null ? 0 : stringMemory(text.length)));
    ov.set(i, key, text);
  }

  /** The checks of a write or a delete, and its fuel. */
  writable(key, what) {
    const ws = this.write;
    this.charge(P.store + keyFuel(key.length) + key.length + reachFuel(ws.n, ws.chars));
    if (this.ro) throw fault(REASON.readOnly, what + ' where only reading is allowed');
    if (!holds(ws, key)) throw fault(REASON.outsideReach, what + " of '" + shown(key) + "' is outside the declared reach");
  }

  /** write(key, value) */
  put(key, value) {
    this.key(key, 'write');
    if (value === null) throw fault(REASON.badArgument, 'write(key, null): the store keeps no null, use delete(key)');
    this.writable(key, 'write');
    let w;
    try { w = writeResult(value, this.fuel, L2.value); } catch (e) {
      if (e instanceof Stop) { this.fuel = e.fuelLeft; if (e.reason === REASON.resultTooLarge) e.text = 'a value to keep is longer than ' + L2.value + ' characters'; }
      throw e;
    }
    this.fuel = w.fuelLeft;
    this.alloc(P.writer);
    this.set(key, w.text);
  }

  /** delete(key) */
  del(key) {
    this.key(key, 'delete');
    this.writable(key, 'delete');
    this.set(key, null);
  }

  /** scan(prefix, after, n): the keys under prefix after `after` (null: from the first), sorted, at most n. */
  scan(prefix, after, n) {
    this.key(prefix, 'scan');
    if (after !== null && typeof after !== 'string') throw wrongKind('scan(prefix, after, n): after is a string or null', after);
    if (typeof n !== 'number') throw wrongKind('scan(prefix, after, n): n is an integer', n);
    if (n < 0) throw fault(REASON.badArgument, 'scan(prefix, after, n) needs n of 0 or more');
    const rs = this.read, ov = this.overlay;
    this.charge(P.store + keyFuel(prefix.length) + reachFuel(rs.n, rs.chars) + lookupFuel(ov.k.length, prefix.length));
    if (!holdsPrefix(rs, prefix)) throw fault(REASON.outsideReach, "scan of '" + shown(prefix) + "' is outside the declared reach");
    this.alloc(P.list);
    const from = after !== null && after >= prefix ? after : null;
    let oi = find(ov.k, from === null ? prefix : from);
    if (oi < 0) oi = -1 - oi; else if (from !== null) oi++;
    const out = [];
    let batch = null, bi = 0, done = false, cursor = from;
    for (;;) {
      if (out.length >= n) break;
      if ((batch === null || bi >= batch.length) && !done) {
        const affordable = (this.fuel - this.fuel % P.scanKey) / P.scanKey + 1;
        let want = n - out.length;
        if (want > affordable) want = affordable;
        if (want > 1024) want = 1024;
        batch = this.store.scan(prefix, cursor, want);
        bi = 0;
        checkBatch(batch, prefix, cursor, want);
        if (batch.length < want) done = true;
        if (batch.length) cursor = batch[batch.length - 1];
      }
      const sk = batch !== null && bi < batch.length ? batch[bi] : null;
      const okey = oi < ov.k.length && startsWith(ov.k[oi], prefix) ? ov.k[oi] : null;
      if (sk === null && okey === null) break;
      let key, gone = false;
      if (okey !== null && (sk === null || okey <= sk)) { key = okey; gone = ov.v[oi] === null; oi++; if (sk === key) bi++; } else { key = sk; bi++; }
      this.charge(scanFuel(key.length));
      if (gone) continue;
      this.alloc(P.item + stringMemory(key.length));
      out[out.length] = key;
    }
    const l = newArray(out.length);
    for (let i = 0; i < out.length; i++) l[i] = out[i];
    return l;
  }

  // ---------------------------------------------------------------- calls between programs

  /** A value copied for another program: written as a result is written, read as an input is read. */
  copy(value, limit) {
    let w;
    try { w = writeResult(value, this.fuel, limit); } catch (e) { if (e instanceof Stop) this.fuel = e.fuelLeft; throw e; }
    this.fuel = w.fuelLeft;
    const text = w.text, r = readInput(text, false);
    this.charge(r.fuel);
    this.alloc(P.writer + r.memory + text.length);
    return readInput(text, true).value;
  }

  /**
   * call(target, value) or attempt(target, value) at machine depth `depth`: resolves the program,
   * checks that it may be called from here, makes the reach it acts within, copies the input and
   * opens its frame. Leaves calleeParts, calleeFn and calleeInput for the machine. A call that
   * cannot be made is a fault; under attempt() it is the value {ending, ok: false, reason}
   * instead (calleeParts null, the value in unwound).
   */
  enter(target, value, attempt, depth) {
    if (!attempt) { this.open(target, value, false, depth); return; }
    try { this.open(target, value, true, depth); } catch (e) {
      if (!(e instanceof Stop) || e.ending !== ENDING.fault) throw e;
      this.calleeParts = null;
      this.unwound = this.failure(e.reason);
    }
  }

  /** The value attempt() gives for a fault: {ending: 1, ok: false, reason}. */
  failure(reason) {
    this.alloc(recordMemory(3));
    const k = newArray(3), vs = newArray(3);
    k[0] = 'ending'; k[1] = 'ok'; k[2] = 'reason'; vs[0] = ENDING.fault; vs[1] = false; vs[2] = reason;
    return new Rec(k, vs);
  }

  open(target, value, attempt, depth) {
    if (typeof target !== 'string') throw wrongKind((attempt ? 'attempt' : 'call') + ' needs the name of a program', target);
    this.charge(P.programCall + keyFuel(target.length));
    if (target.length > L2.target || !parseTarget(this, target)) throw fault(REASON.noProgram, "not the name of a program: '" + shown(target) + "' (name, name@version, name:entry)");
    const name = this.tName, entry = this.tEntry, version = this.tVersion;
    if (name === this.topName) throw fault(REASON.reentry, "'" + name + "' is already running in this run");
    for (let f = 0; f < this.fName.length; f++) if (this.fName[f] === name) throw fault(REASON.reentry, "'" + name + "' is already running in this run");
    const c = this.table === null ? null : this.table(name, version);
    if (c === null) throw fault(REASON.noProgram, "no program '" + name + "'" + (version ? ' version ' + version : ''));
    if (c.bad !== undefined) throw fault(REASON.noProgram, "the program '" + name + "' cannot run: " + c.bad);
    const e = c.parts.entryMap[entry];
    if (e === undefined) throw fault(REASON.noProgram, "the program '" + name + "' has no entry '" + entry + "'");
    if (this.ro && !e.reads) throw fault(REASON.readOnly, "only reading is allowed here, and '" + entry + "' of '" + name + "' is not a reading entry");
    // the reach it acts within: its own, filled for this call, within what this frame may do
    const ctx = { caller: this.caller, owner: c.owner, input: value };
    this.fill(c.reach, ctx);
    const own = resolve(c.reach, ctx);
    const rs = this.read, ws = this.write;
    this.charge(meetFuel(rs.n, rs.chars, own.read.n, own.read.chars));
    const read = meet(rs, own.read);
    let write = EMPTY_SET;
    if (!e.reads) { this.charge(meetFuel(ws.n, ws.chars, own.write.n, own.write.chars)); write = meet(ws, own.write); }
    const input = this.copy(value, LIMITS.input);
    const f = this.fName.length;
    this.fName[f] = name; this.fRead[f] = rs; this.fWrite[f] = ws; this.fRo[f] = this.ro;
    this.fMark[f] = this.overlay.mark; this.fTry[f] = attempt; this.fDepth[f] = depth;
    if (attempt) this.tries++;
    this.read = read; this.write = write; this.ro = e.reads;
    this.calleeParts = c.parts; this.calleeFn = e.fn; this.calleeInput = input;
  }

  /** The machine depth of the innermost call between programs, or -1. */
  boundary() { const n = this.fName.length; return n ? this.fDepth[n - 1] : -1; }

  /** The callee returned `value`: copies it back, closes its frame; attempt() gives {ok: true, value}. */
  leave(value) {
    const v = this.copy(value, LIMITS.result);
    const f = this.fName.length - 1, wasTry = this.fTry[f];
    this.read = this.fRead[f]; this.write = this.fWrite[f]; this.ro = this.fRo[f];
    this.pop(f);
    if (!wasTry) return v;
    this.tries--;
    this.alloc(recordMemory(2));
    const k = newArray(2), vs = newArray(2);
    k[0] = 'ok'; k[1] = 'value'; vs[0] = true; vs[1] = v;
    return new Rec(k, vs);
  }

  pop(f) {
    this.fName.length = f; this.fRead.length = f; this.fWrite.length = f; this.fRo.length = f;
    this.fMark.length = f; this.fTry.length = f; this.fDepth.length = f;
  }

  /** Is there an attempt() that a fault would end in? */
  get recoverable() { return this.tries > 0; }

  /**
   * A fault inside an attempt(): every frame from the innermost attempt() in is closed, the writes
   * made since it began are undone, and its caller gets {ending, ok: false, reason}. Returns the
   * machine depth to go back to; the value is in this.unwound.
   */
  unwind(reason) {
    let f = this.fName.length - 1;
    while (!this.fTry[f]) f--;
    this.overlay.rollback(this.fMark[f]);
    this.read = this.fRead[f]; this.write = this.fWrite[f]; this.ro = this.fRo[f];
    const depth = this.fDepth[f];
    for (let g = f; g < this.fName.length; g++) if (this.fTry[g]) this.tries--;
    this.pop(f);
    this.unwound = this.failure(reason);
    return depth;
  }

  // ---------------------------------------------------------------- text and sort

  /** join(list, separator): strings and integers (written in decimal) joined. */
  join(l, sep) {
    if (!isArray(l)) throw wrongKind('join needs a list', l);
    if (typeof sep !== 'string') throw wrongKind('join(list, separator): the separator is a string', sep);
    const n = l.length;
    this.charge(n);
    let chars = n > 0 ? sep.length * (n - 1) : 0, ints = 0;
    for (let i = 0; i < n; i++) {
      const x = l[i];
      if (typeof x === 'string') chars += x.length;
      else if (typeof x === 'number') { chars += digits(x); ints++; } else throw wrongKind('join needs a list of strings and integers', x);
    }
    if (chars > L2.string) throw fault(REASON.resultTooLarge, 'join would make a string longer than ' + L2.string + ' characters');
    this.charge(joinFuel(n, ints, chars) - n);
    this.alloc(stringMemory(chars));
    if (ints === 0) return joinParts(l, sep);
    const parts = newArray(n);
    for (let i = 0; i < n; i++) parts[i] = typeof l[i] === 'number' ? '' + l[i] : l[i];
    return joinParts(parts, sep);
  }

  /** slice(s, from, to): the characters from .. to-1. */
  slice(s, from, to) {
    if (typeof s !== 'string') throw wrongKind('slice needs a string', s);
    if (typeof from !== 'number' || typeof to !== 'number') throw wrongKind('slice(s, from, to) needs integers', typeof from !== 'number' ? from : to);
    if (from < 0 || from > to || to > s.length) throw fault(REASON.indexRange, 'slice ' + from + ' .. ' + to + ' is outside 0 .. ' + s.length);
    this.charge(sliceFuel(to - from));
    this.alloc(stringMemory(to - from));
    return sliceText(s, from, to);
  }

  /** compare(a, b): -1, 0 or 1; two strings (by UTF-16 code unit) or two integers. */
  compare(a, b) {
    if (typeof a === 'string' && typeof b === 'string') {
      this.charge(stringFuel(a.length < b.length ? a.length : b.length));
      return a < b ? -1 : a === b ? 0 : 1;
    }
    if (typeof a === 'number' && typeof b === 'number') return a < b ? -1 : a === b ? 0 : 1;
    throw wrongKind('compare needs two strings or two integers', typeof a === 'string' || typeof a === 'number' ? b : a);
  }

  /** sort(list): a new list, the integers or the strings of list in order (strings by UTF-16 code unit). */
  sort(l) {
    if (!isArray(l)) throw wrongKind('sort needs a list', l);
    const n = l.length;
    this.charge(n);
    let chars = 0;
    if (n > 0) {
      const kind = typeof l[0];
      if (kind !== 'number' && kind !== 'string') throw wrongKind('sort needs a list of integers or of strings', l[0]);
      for (let i = 0; i < n; i++) {
        const x = l[i];
        if (typeof x !== kind) throw wrongKind('sort needs a list of integers or of strings, not both', x);
        if (kind === 'string') chars += x.length;
      }
    }
    this.charge(sortFuelOf(n, chars) - n);
    this.alloc(listMemory(n));
    let src = newArray(n), dst = newArray(n);
    for (let i = 0; i < n; i++) src[i] = l[i];
    for (let width = 1; width < n; width *= 2) {
      for (let lo = 0; lo < n; lo += 2 * width) {
        const mid = lo + width < n ? lo + width : n, hi = lo + 2 * width < n ? lo + 2 * width : n;
        let a = lo, b = mid, o = lo;
        while (a < mid && b < hi) dst[o++] = src[b] < src[a] ? src[b++] : src[a++];
        while (a < mid) dst[o++] = src[a++];
        while (b < hi) dst[o++] = src[b++];
      }
      const t = src; src = dst; dst = t;
    }
    return src;
  }
}

/** The store's answer to scan must be what the interface says: a defect of the host otherwise. */
function checkBatch(batch, prefix, after, want) {
  if (!isArray(batch) || batch.length > want) throw new Error('box defect: the store\'s scan gave more keys than asked, or not a list');
  let last = after;
  for (let i = 0; i < batch.length; i++) {
    const k = batch[i];
    if (typeof k !== 'string' || !startsWith(k, prefix) || (last !== null && !(k > last))) throw new Error('box defect: the store\'s scan gave keys out of order or outside the prefix');
    last = k;
  }
}
