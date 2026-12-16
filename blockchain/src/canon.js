// The canonical text of the chain's data (orders, receipts, blocks, records of the registry,
// snapshots): JSON with keys sorted by UTF-16 code unit, no spaces, strings written as the box
// writes them (`"` and `\` escaped, every character outside 0x20 .. 0x7e as \uXXXX, lowercase hex),
// integers only (safe integers, in decimal), booleans and null. So every text is ASCII and its
// bytes are its characters: the box's SHA-256 hashes it as it is.
//
//   canon(value)      -> the text; throws for anything that is not such data (a defect of the caller)
//   parseCanon(text)  -> the value, or null when the text is not exactly the canonical text of a value
//                        (not JSON, a key twice, spaces, another order of keys, a fraction, an escape
//                        written another way): one value has one text, so one byte changed is never
//                        the same data

import { quote } from './values.js';
import { isArray, ownKeys, joinParts } from './capture.js';

const parseJSON = JSON.parse;
const MAX = 9007199254740991;

/** Sorts strings by UTF-16 code unit (merge sort, a total order: the keys of a record are distinct). */
export function sortStrings(list) {
  let src = [], dst = [];
  const n = list.length;
  for (let i = 0; i < n; i++) { src[i] = list[i]; dst[i] = null; }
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

/** The canonical text of a value of the chain's data. */
export function canon(v) {
  if (v === null) return 'null';
  if (v === true) return 'true';
  if (v === false) return 'false';
  if (typeof v === 'string') return quote(v);
  if (typeof v === 'number') {
    if (v % 1 !== 0 || v > MAX || v < -MAX) throw new Error('canon: not a safe integer: ' + v);
    return '' + (v === 0 ? 0 : v);
  }
  if (isArray(v)) {
    const parts = [];
    for (let i = 0; i < v.length; i++) parts[i] = canon(v[i]);
    return '[' + joinParts(parts, ',') + ']';
  }
  if (typeof v === 'object') {
    const ks = sortStrings(ownKeys(v)), parts = [];
    for (let i = 0; i < ks.length; i++) {
      if (v[ks[i]] === undefined) throw new Error('canon: undefined field ' + ks[i]);
      parts[i] = quote(ks[i]) + ':' + canon(v[ks[i]]);
    }
    return '{' + joinParts(parts, ',') + '}';
  }
  throw new Error('canon: not data: ' + typeof v);
}

/**
 * The most lists and records a canonical text nests (DEPTH): a deeper text is not the chain's data. Checked on
 * the text before it is parsed, so that canon() (recursive) never runs deeper than this on what a node is given:
 * otherwise a text nested some thousands deep would be data on a node with a large stack and not on one with a
 * small stack, and a block holding it would split the nodes. The chain's own data nests far less (a block, its
 * orders, a case's state value: at most LIMITS_V2.nesting more, upgrade.js casesShape).
 */
export const DEPTH = 256;

/** The value of a canonical text, or null when the text is not canonical (see the top) or nests deeper than DEPTH. */
export function parseCanon(text) {
  if (typeof text !== 'string') return null;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); if (c < 32 || c > 126) return null; }
  let depth = 0, inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (inString) { if (c === 92) i++; else if (c === 34) inString = false; continue; }
    if (c === 34) inString = true;
    else if (c === 91 || c === 123) { if (++depth > DEPTH) return null; } else if (c === 93 || c === 125) depth--;
  }
  let v;
  try { v = parseJSON(text); } catch { return null; }
  let again;
  try { again = canon(v); } catch { return null; }
  return again === text ? v : null;
}

/** Is x a record (a plain object, not a list or null)? */
export const isRecord = (x) => x !== null && typeof x === 'object' && !isArray(x);
/** Does record x have exactly the fields `required` and perhaps some of `optional`? */
export function hasFields(x, required, optional = []) {
  if (!isRecord(x)) return false;
  const ks = ownKeys(x);
  let found = 0;
  for (let i = 0; i < ks.length; i++) {
    let known = false;
    for (let j = 0; j < required.length; j++) if (required[j] === ks[i]) { known = true; found++; }
    for (let j = 0; j < optional.length; j++) if (optional[j] === ks[i]) known = true;
    if (!known) return false;
  }
  return found === required.length;
}
