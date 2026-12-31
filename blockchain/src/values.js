// The values of the box and the two walls: the input reader (text in) and the result writer (text
// out). Inside the box a value is an integer (a JS number that is a safe integer, never -0), a
// boolean, null, a string, a list (a JS Array, never with holes) or a record (a Rec: its keys
// sorted by UTF-16 code unit and its values, in two arrays). No host object crosses the wall: the
// input is text read by the box's own reader, and the result is text written by its own writer.

import { LIMITS, READINGS } from './limits.js';
import { ENDING, REASON } from './codes.js';
import { PRICES, sortFuel, listMemory, recordMemory, stringMemory } from './prices.js';
import { charCodeAt, sliceText, joinParts, fromCharCode, isArray, copyArray, ArrayOf, Bytes, textOfBytes, decodeBytes, subBytes, MapOf, mapGet, mapSet, mapSize } from './capture.js';

const MAX = 9007199254740991;

// Arrays whose size is known are made at that size: up to EXACT elements as a copy of a template
// of nulls, larger ones as new Array(n) (a host array that grows from empty takes room for 17
// elements at its first store, and leaves every array it outgrew to the garbage collector).
const EXACT = 32;
const TEMPLATES = [];
for (let n = 0; n <= EXACT; n++) { const t = []; for (let i = 0; i < n; i++) t[i] = null; TEMPLATES[n] = t; }
/** A new array for n elements, to be filled by index from 0: exactly n long when n is small. */
export const newArray = (n) => {
  switch (n) { // literals for the smallest sizes: the fastest exact allocation
    case 0: return [];
    case 1: return [null];
    case 2: return [null, null];
    case 3: return [null, null, null];
    case 4: return [null, null, null, null];
    case 5: return [null, null, null, null, null];
    case 6: return [null, null, null, null, null, null];
    default: return n <= EXACT ? copyArray(TEMPLATES[n]) : new ArrayOf(n);
  }
};

/** A record: keys sorted by code unit, values at the same positions. */
export class Rec {
  constructor(k, v) { this.k = k; this.v = v; }
}

/** The position of key in the sorted keys, or -1 - (where it would go). */
export function find(keys, key) {
  let lo = 0, hi = keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1, k = keys[mid];
    if (k === key) return mid; // (asked first: two strings are told equal sooner than they are put in order)
    if (k < key) lo = mid + 1; else hi = mid;
  }
  return -1 - lo;
}

/** How a run stops early: an ending, its reason, the reader's text. */
export class Stop {
  constructor(ending, reason, text) { this.ending = ending; this.reason = reason; this.text = text; this.fuelLeft = -1; }
}

// ---------------------------------------------------------------- the input reader

/**
 * Reads the input text (JSON, integers only). Returns {value, fuel, memory}: the fuel and memory
 * the copy costs (the caller charges them). Throws Stop(refused, reason) if the text breaks a
 * rule: not valid, nested deeper than LIMITS.nesting, a number that is not an integer in range, a
 * key twice in one record. The text is already known to be within LIMITS.input.
 * With build false nothing is kept (value is undefined) but every rule is checked and the fuel
 * and memory are the same: the box reads an input once to check and to count, and builds the values only
 * if they fit the budget, so the host never holds more than the budget allows. (A value of the store, whose
 * text is at most LIMITS_V2.value characters, is built at once: reading().)
 */
export function readInput(text, build) {
  const n = text.length;
  let i = 0, values = 0, fuelSort = 0, memory = 0, lastLength = 0;
  const refuse = (reason, what) => { throw new Stop(ENDING.refused, reason, what + ' at character ' + i); };
  const ws = () => { while (i < n) { const c = charCodeAt(text, i); if (c > 32 || (c !== 32 && c !== 9 && c !== 10 && c !== 13)) break; i++; } };
  const hex = (c) => (c >= 48 && c <= 57 ? c - 48 : c >= 97 && c <= 102 ? c - 87 : c >= 65 && c <= 70 ? c - 55 : -1);

  function string(keep) { // at the opening quote
    i++;
    const start = i;
    let from = i, parts = null, escapes = 0;
    for (;;) {
      if (i >= n) refuse(REASON.inputInvalid, 'a string is not closed');
      const c = charCodeAt(text, i);
      if (c === 34) break;
      if (c < 32) refuse(REASON.inputInvalid, 'a control character inside a string');
      if (c !== 92) { i++; continue; }
      if (keep) { if (parts === null) parts = []; parts[parts.length] = sliceText(text, from, i); }
      const e = i + 1 < n ? charCodeAt(text, i + 1) : 0;
      let code;
      if (e === 34) code = 34; else if (e === 92) code = 92; else if (e === 47) code = 47;
      else if (e === 98) code = 8; else if (e === 102) code = 12; else if (e === 110) code = 10;
      else if (e === 114) code = 13; else if (e === 116) code = 9;
      else if (e === 117) {
        if (i + 6 > n) refuse(REASON.inputInvalid, 'a \\u escape without four hex digits');
        code = 0;
        for (let k = 2; k < 6; k++) {
          const h = hex(charCodeAt(text, i + k));
          if (h < 0) refuse(REASON.inputInvalid, 'a \\u escape without four hex digits');
          code = code * 16 + h;
        }
        i += 4;
      } else refuse(REASON.inputInvalid, 'an escape JSON does not have');
      if (keep) parts[parts.length] = fromCharCode(code);
      escapes += e === 117 ? 5 : 1; // the characters an escape takes beyond the one it stands for
      i += 2; from = i;
    }
    const length = i - start - escapes;
    let s;
    if (!keep) s = undefined;
    else if (parts === null) s = sliceText(text, from, i);
    else { parts[parts.length] = sliceText(text, from, i); s = joinParts(parts, ''); }
    i++;
    memory += stringMemory(length);
    lastLength = length;
    return s;
  }

  function number() {
    let neg = false;
    if (charCodeAt(text, i) === 45) { neg = true; i++; }
    const from = i;
    while (i < n) { const c = charCodeAt(text, i); if (c >= 48 && c <= 57) i++; else break; }
    if (i === from) refuse(REASON.inputInvalid, 'a minus sign without digits');
    if (charCodeAt(text, from) === 48 && i - from > 1) refuse(REASON.inputInvalid, 'a number starts with 0');
    if (i < n) {
      const c = charCodeAt(text, i);
      if (c === 46 || c === 101 || c === 69) refuse(REASON.inputNumber, 'a number that is not an integer');
    }
    if (i - from > 16) refuse(REASON.inputNumber, 'a number outside the integer range');
    let v = 0;
    for (let k = from; k < i; k++) v = v * 10 + (charCodeAt(text, k) - 48);
    if (v > MAX) refuse(REASON.inputNumber, 'a number outside the integer range');
    return neg ? 0 - v : v;
  }

  function word(w, v) {
    for (let k = 0; k < w.length; k++) if (i + k >= n || charCodeAt(text, i + k) !== charCodeAt(w, k)) refuse(REASON.inputInvalid, 'an unknown word');
    i += w.length;
    return v;
  }

  function value(depth) {
    ws();
    if (i >= n) refuse(REASON.inputInvalid, 'a value is missing');
    values++;
    const c = charCodeAt(text, i);
    if (c === 34) return string(build);
    if (c === 45 || (c >= 48 && c <= 57)) return number();
    if (c === 116) return word('true', true);
    if (c === 102) return word('false', false);
    if (c === 110) return word('null', null);
    if (c === 91 || c === 123) {
      if (depth >= LIMITS.nesting) refuse(REASON.inputTooNested, 'nested deeper than ' + LIMITS.nesting + ' levels');
      i++; ws();
      if (c === 91) {
        const l = build ? [] : null;
        let count = 0;
        if (i < n && charCodeAt(text, i) === 93) { i++; memory += listMemory(0); return build ? newArray(0) : null; }
        for (;;) {
          const v = value(depth + 1);
          if (build) l[count] = v;
          count++;
          ws();
          const d = i < n ? charCodeAt(text, i) : 0;
          i++;
          if (d === 93) break;
          if (d !== 44) { i--; refuse(REASON.inputInvalid, "expected ',' or ']'"); }
        }
        memory += listMemory(count);
        if (build && count <= EXACT) { const e = newArray(count); for (let k = 0; k < count; k++) e[k] = l[k]; return e; }
        return l;
      }
      const keys = [], vals = [];
      let chars = 0;
      if (i < n && charCodeAt(text, i) === 125) { i++; memory += recordMemory(0); return build ? new Rec(newArray(0), newArray(0)) : undefined; }
      for (;;) {
        ws();
        if (i >= n || charCodeAt(text, i) !== 34) refuse(REASON.inputInvalid, 'expected a key');
        const k = string(true); // the keys are kept in both readings: a key twice is a refusal
        chars += lastLength;
        ws();
        if (i >= n || charCodeAt(text, i) !== 58) refuse(REASON.inputInvalid, "expected ':'");
        i++;
        keys[keys.length] = k;
        vals[vals.length] = value(depth + 1);
        ws();
        const d = i < n ? charCodeAt(text, i) : 0;
        i++;
        if (d === 125) break;
        if (d !== 44) { i--; refuse(REASON.inputInvalid, "expected ',' or '}'"); }
      }
      fuelSort += sortFuel(keys.length, chars);
      memory += recordMemory(keys.length);
      const r = sortRecord(keys, vals);
      if (r === null) refuse(REASON.inputInvalid, 'a key twice in one record');
      return build ? r : undefined;
    }
    refuse(REASON.inputInvalid, 'an unexpected character');
  }

  const v = value(0);
  ws();
  if (i < n) refuse(REASON.inputInvalid, 'text after the value');
  const fuel = values * PRICES.inputValue + (n >> PRICES.inputShift) + fuelSort;
  return { value: v, fuel, memory };
}

/** A record of keys in the order they were read: sorted by code unit (merge sort), or null if a key repeats. */
function sortRecord(keys, vals) {
  const n = keys.length;
  if (n <= 8) { // insertion sort, in place: the same order as the merge sort below
    for (let i = 1; i < n; i++) {
      const k = keys[i], v = vals[i];
      let j = i;
      while (j > 0 && keys[j - 1] > k) { keys[j] = keys[j - 1]; vals[j] = vals[j - 1]; j--; }
      keys[j] = k; vals[j] = v;
    }
    for (let i = 1; i < n; i++) if (keys[i] === keys[i - 1]) return null;
    const k = newArray(n), v = newArray(n);
    for (let i = 0; i < n; i++) { k[i] = keys[i]; v[i] = vals[i]; }
    return new Rec(k, v);
  }
  let idx = [], tmp = [];
  for (let i = 0; i < n; i++) { idx[i] = i; tmp[i] = 0; }
  for (let width = 1; width < n; width *= 2) {
    for (let lo = 0; lo < n; lo += 2 * width) {
      const mid = lo + width < n ? lo + width : n, hi = lo + 2 * width < n ? lo + 2 * width : n;
      let a = lo, b = mid, o = lo;
      while (a < mid && b < hi) tmp[o++] = keys[idx[b]] < keys[idx[a]] ? idx[b++] : idx[a++];
      while (a < mid) tmp[o++] = idx[a++];
      while (b < hi) tmp[o++] = idx[b++];
    }
    const t = idx; idx = tmp; tmp = t;
  }
  const k = newArray(n), v = newArray(n);
  for (let i = 0; i < n; i++) {
    k[i] = keys[idx[i]]; v[i] = vals[idx[i]];
    if (i > 0 && k[i] === k[i - 1]) return null;
  }
  return new Rec(k, v);
}

// ---------------------------------------------------------------- what was read, kept
//
// The programs of a World read the same texts of the store again and again: a value that has not
// changed since the last block, or that several of them read. What a text reads as (its value, and the
// fuel and the memory its reading costs) is a function of the text alone, so it is kept by the text,
// for the whole process, and a text that is found is not read again. A run never gets what is kept:
// values change in place (a field set, an element pushed), so each reading hands out copyValue() of
// it, made only once its memory is paid for. A caller charges what the reading says, so nothing a
// program or a node can see tells a text found from one read now. (Both are sums by the one list of
// prices that reading has in every version of Era: a version that reads at other prices has to keep its
// own apart, CONTRACT.md, "Row 12d".) A text read now is read once: its
// value is built before the run has paid for it, at most some 3 MB for the longest text there may
// be, of which there is one at a time.
//
// BOUNDED (limits.js READINGS): by the characters of the texts, by their number, and by the memory
// the box would charge for the values, which bounds their bytes whatever their shape. The kept texts
// are in two halves: a text goes into the young one, and so does one found in the old one; when
// the young one is full it becomes the old one, and what the old one held is let go. So what is read
// often stays, nothing is searched for something to throw out, and a program that reads thousands of
// texts pays for each what it paid before.
//
// Only lists, records and strings are kept. A number or a word is read as fast as it is found, and an
// engine may give a text of digits a place in a Map that anybody can foresee.

let young = new MapOf(), old = new MapOf(), youngChars = 0, youngMemory = 0, oldChars = 0, oldMemory = 0;

/** What the text of a value of the store reads as: {value, fuel, memory, kept}, or the Stop readInput throws. Of a kept one the caller takes copyValue(value) and never changes the value itself. */
export function reading(text) {
  let r = mapGet(young, text);
  if (r !== undefined) return r;
  r = mapGet(old, text);
  if (r === undefined) {
    const c = text.length > 0 ? charCodeAt(text, 0) : 0, now = readInput(text, true);
    r = { value: now.value, fuel: now.fuel, memory: now.memory, kept: c === 34 || c === 91 || c === 123 };
    if (!r.kept) return r;
  }
  const chars = text.length, memory = r.memory + 2 * chars;
  if (chars > READINGS.chars / 2 || memory > READINGS.memory / 2) { r.kept = false; return r; }
  if (youngChars + chars > READINGS.chars / 2 || youngMemory + memory > READINGS.memory / 2 || mapSize(young) >= READINGS.entries / 2) {
    old = young; oldChars = youngChars; oldMemory = youngMemory;
    young = new MapOf(); youngChars = 0; youngMemory = 0;
  }
  mapSet(young, text, r);
  youngChars += chars; youngMemory += memory;
  return r;
}
/** What is kept now, {chars, entries, memory}, a text in both halves counted twice (for tests and measurements). */
export const readingsKept = () => ({ chars: youngChars + oldChars, entries: mapSize(young) + mapSize(old), memory: youngMemory + oldMemory });
/** Lets everything kept go (for tests and measurements: nothing but the time of the next readings changes). */
export function forgetReadings() { young = new MapOf(); old = new MapOf(); youngChars = 0; youngMemory = 0; oldChars = 0; oldMemory = 0; }

/** A value of its own, down to the last list: every list and record new, with their arrays (a new field moves the keys in place); strings and numbers never change. */
export function copyValue(v) {
  if (v === null || typeof v !== 'object') return v;
  return v instanceof Rec ? new Rec(copyArray(v.k), copyItems(v.v)) : copyItems(v);
}
function copyItems(list) {
  const l = copyArray(list), n = l.length;
  for (let i = 0; i < n; i++) { const x = l[i]; if (typeof x === 'object' && x !== null) l[i] = copyValue(x); }
  return l;
}

// ---------------------------------------------------------------- the result writer
//
// The writer makes no host string while it writes: it writes ASCII bytes into one buffer of the
// box (grown by doubling, never beyond LIMITS.result bytes, kept between runs) and makes the text
// once at the end. So writing a result costs the
// host at most a fixed amount on top of the memory budget (RESULT_BYTES in prices.js), whatever
// the shape of the value. Every piece is paid for before its work: a string or a key first pays
// for its own length (the counting pass that finds its written length), then for the rest of its
// written length, and its room in the result is checked before one byte of it is written.

const HEX = [48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 97, 98, 99, 100, 101, 102]; // '0' .. '9', 'a' .. 'f'
const TEXT_BLOCK = 8192;
let buffer = new Bytes(4096);

/** Characters s takes when written: in quotes, every character outside 0x20 .. 0x7e as \uXXXX, " and \ escaped. */
function writtenLength(s) {
  const n = s.length;
  let length = n + 2;
  for (let i = 0; i < n; i++) {
    const c = charCodeAt(s, i);
    if (c < 32 || c > 126) length += 5; else if (c === 34 || c === 92) length += 1;
  }
  return length;
}

/**
 * Writes a box value as the result text: JSON with record keys in sorted order, no spaces, only
 * ASCII (every character outside 0x20 .. 0x7e is written \uXXXX, lowercase). Charges fuel as it
 * goes and returns {text, fuelLeft}. Throws Stop: out of fuel, or the faults "result too deep"
 * (containers nested deeper than LIMITS.nesting) and "result too large" (more than LIMITS.result
 * characters, or `limit`: Era version 2 writes stored values and the values passed between programs
 * with their own limits); its fuelLeft says what was left.
 */
export function writeResult(value, fuelLeft, limit = LIMITS.result) {
  let fuel = fuelLeft, at = 0;
  const stop = (ending, reason, text) => { const s = new Stop(ending, reason, text); s.fuelLeft = ending === ENDING.outOfFuel ? 0 : fuel; throw s; };
  const charge = (units) => { if (units > fuel) stop(ENDING.outOfFuel, REASON.none, 'out of fuel while writing the result'); fuel -= units; };
  /** Checks that `length` more characters fit in the result, and makes room for them in the buffer. */
  const room = (length) => {
    const need = at + length;
    if (need > limit) stop(ENDING.fault, REASON.resultTooLarge, 'the result is longer than ' + limit + ' characters');
    if (need <= buffer.length) return;
    let size = buffer.length * 2;
    while (size < need) size *= 2;
    if (size > LIMITS.result) size = LIMITS.result;
    const b = new Bytes(size), old = buffer;
    for (let i = 0; i < at; i++) b[i] = old[i];
    buffer = b;
  };
  const put = (c) => { room(1); buffer[at++] = c; };
  const putWord = (w) => { room(w.length); for (let i = 0; i < w.length; i++) buffer[at++] = charCodeAt(w, i); };
  const putString = (s, length) => { // room(length) was checked
    const b = buffer, n = s.length;
    b[at++] = 34;
    for (let i = 0; i < n; i++) {
      const c = charCodeAt(s, i);
      if (c >= 32 && c <= 126) {
        if (c === 34 || c === 92) b[at++] = 92;
        b[at++] = c;
      } else {
        b[at++] = 92; b[at++] = 117;
        b[at++] = HEX[c >> 12]; b[at++] = HEX[(c >> 8) & 15]; b[at++] = HEX[(c >> 4) & 15]; b[at++] = HEX[c & 15];
      }
    }
    b[at++] = 34;
  };
  const SHIFT = PRICES.outputShift;
  /** Pays for a string of the result, its own length first, then measures it: its written length. */
  const measure = (s) => {
    const first = (s.length + 2) >> SHIFT;
    charge(first);
    const length = writtenLength(s);
    charge((length >> SHIFT) - first);
    return length;
  };

  function write(v, depth) {
    charge(PRICES.outputValue);
    if (v === null) { putWord('null'); return; }
    if (v === true) { putWord('true'); return; }
    if (v === false) { putWord('false'); return; }
    if (typeof v === 'number') { const t = '' + v; charge(t.length >> SHIFT); putWord(t); return; }
    if (typeof v === 'string') { const length = measure(v); room(length); putString(v, length); return; }
    if (depth >= LIMITS.nesting) stop(ENDING.fault, REASON.resultTooDeep, 'the result is nested deeper than ' + LIMITS.nesting + ' levels');
    if (isArray(v)) {
      put(91);
      for (let i = 0; i < v.length; i++) { if (i) put(44); write(v[i], depth + 1); }
      put(93);
      return;
    }
    const k = v.k, vals = v.v;
    put(123);
    for (let i = 0; i < k.length; i++) {
      const length = measure(k[i]);
      room(length + (i ? 2 : 1));
      if (i) buffer[at++] = 44;
      putString(k[i], length);
      buffer[at++] = 58;
      write(vals[i], depth + 1);
    }
    put(125);
  }

  write(value, 0);
  // the text, made once: by the host's decoder when it is long (only ASCII bytes, which every
  // decoder writes as themselves), so that no block of it is made apart
  const bytes = subBytes(buffer, 0, at);
  return { text: at <= TEXT_BLOCK ? textOfBytes(bytes) : decodeBytes(bytes), fuelLeft: fuel };
}

/**
 * What writing a value as writeResult does and reading that text back as readInput does would cost, without making the text: {length,
 * fuelLeft, fuel, memory}, length: the characters of the text; fuelLeft: after the writing; fuel and memory: of the reading. It charges and
 * stops exactly as writeResult does, at the same points. For a value passed from one program to another (state.js copy), which
 * is then copyValue() of it.
 */
export function measureResult(value, fuelLeft, limit) {
  let fuel = fuelLeft, at = 0, values = 0, sort = 0, memory = 0;
  const stop = (ending, reason, text) => { const s = new Stop(ending, reason, text); s.fuelLeft = ending === ENDING.outOfFuel ? 0 : fuel; throw s; };
  const charge = (units) => { if (units > fuel) stop(ENDING.outOfFuel, REASON.none, 'out of fuel while writing the result'); fuel -= units; };
  const room = (length) => { at += length; if (at > limit) stop(ENDING.fault, REASON.resultTooLarge, 'the result is longer than ' + limit + ' characters'); };
  const SHIFT = PRICES.outputShift;
  const measure = (s) => {
    const first = (s.length + 2) >> SHIFT;
    charge(first);
    const length = writtenLength(s);
    charge((length >> SHIFT) - first);
    memory += stringMemory(s.length);
    return length;
  };
  function write(v, depth) {
    charge(PRICES.outputValue);
    values++;
    if (v === null || v === true) { room(4); return; }
    if (v === false) { room(5); return; }
    if (typeof v === 'number') { const n = ('' + v).length; charge(n >> SHIFT); room(n); return; }
    if (typeof v === 'string') { room(measure(v)); return; }
    if (depth >= LIMITS.nesting) stop(ENDING.fault, REASON.resultTooDeep, 'the result is nested deeper than ' + LIMITS.nesting + ' levels');
    if (isArray(v)) {
      room(1);
      for (let i = 0; i < v.length; i++) { if (i) room(1); write(v[i], depth + 1); }
      room(1);
      memory += listMemory(v.length);
      return;
    }
    const k = v.k, vals = v.v, n = k.length;
    let chars = 0;
    room(1);
    for (let i = 0; i < n; i++) {
      room(measure(k[i]) + (i ? 2 : 1));
      chars += k[i].length;
      write(vals[i], depth + 1);
    }
    room(1);
    sort += sortFuel(n, chars);
    memory += recordMemory(n);
  }
  write(value, 0);
  return { length: at, fuelLeft: fuel, fuel: values * PRICES.inputValue + (at >> PRICES.inputShift) + sort, memory };
}

/** The text of a string as the writer writes it (quoted, ASCII only): how a key enters a digest. */
export function quote(s) {
  const n = s.length, written = writtenLength(s);
  if (written === n + 2) return '"' + s + '"'; // nothing to escape: nearly every key and every hash
  const b = new Bytes(written);
  let at = 0;
  b[at++] = 34;
  for (let i = 0; i < n; i++) {
    const c = charCodeAt(s, i);
    if (c >= 32 && c <= 126) {
      if (c === 34 || c === 92) b[at++] = 92;
      b[at++] = c;
    } else {
      b[at++] = 92; b[at++] = 117;
      b[at++] = HEX[c >> 12]; b[at++] = HEX[(c >> 8) & 15]; b[at++] = HEX[(c >> 4) & 15]; b[at++] = HEX[c & 15];
    }
  }
  b[at++] = 34;
  return at <= TEXT_BLOCK ? textOfBytes(b) : decodeBytes(b);
}
