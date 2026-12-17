// The candidate price list of the study (REPORT.md section 3): what a NEW version of Era could take. The prices of
// versions 1 to 4 are frozen (blockchain/CONTRACT.md "Versions of the box"); nothing here edits them. This file
// registers the variant `cand` of the box (lib/make-box.mjs), a copy of blockchain/src with the changes below made to
// every version's prices, so that the price test's cases and the game's programs run on it as they are.
//
// Tried and taken out: half the price of filling a declaration of reach (5 to 10 ns a unit in the game's runs): its
// worst case, 64 patterns with placeholders in a run that returns at once, then cost 2.4 to 2.5 times the ordinary unit.
//
// CAND is the whole of it: each line a price that changes, with what it was. Two of the changes are not numbers:
//  - "narrow": a string the box makes by slice(), and every string of an input the reader found a character above 255
//    in, is made again as a string of its own (one byte a character when all are below 256). The host otherwise keeps
//    a slice of a wide text as a view of it, and every compare of such a key goes its slow way: the case that set the
//    price of every lookup in version 4. With it the fixed part of a key compared goes back to version 3's.
//  - "keyWritten": a key written or deleted pays its length as it is written out (6 for a character outside ASCII),
//    not its characters: the digest and the store take it in that form.
import { variant } from './lib/make-box.mjs';

export const CAND = Object.freeze({
  store: [20, 10], // every store access: a read of a key that is not there took 1.2 ns a unit
  who: ['24 + characters / 2', '2 + characters / 16'], // signer(), caller(): 0.1 to 0.4 ns a unit
  sliceShift: [3, 1], // slice: a character of the new string, 1 for 8 -> 1 for 2 (it is made again: narrow)
  inputValue: [4, 6], // a value read (an input, a store read, a call's copy): a unit's record read took 17 to 19 ns a unit, an instruction 5 to 8
  joinShift: [2, 3], // join: a character of the new string, 1 for 4 -> 1 for 8 (0.6 to 3 ns a unit on long strings)
  pathCell: [6, 12], // a cell expanded: the goal walled off took 33 to 41 ns a unit
  lookupPad: [80, 32], // the fixed part of a key compared: version 3's, with "narrow"
  fadd: [5, 8], // fadd, fsub: 20 to 26 ns a unit at the worst
  narrow: [false, true],
  keyWritten: [false, true],
});

function cand(f) {
  const P = 'src/prices.js';
  f.rep(P, '  store: 20,', '  store: 10,');
  f.rep(P, 'export const whoFuel = (length) => P2.store + P2.inputValue + (length >> P2.inputShift);', 'export const whoFuel = (length) => 2 + (length >> 4);');
  f.rep(P, '  joinShift: 2,', '  joinShift: 3,');
  f.rep(P, '  sliceShift: 3,', '  sliceShift: 1,');
  f.rep(P, '  inputValue: 4,', '  inputValue: 6,');
  f.rep(P, '  pathCell: 6,', '  pathCell: 12,');
  f.rep(P, '  lookupPad: 80,', '  lookupPad: 32,');
  f.rep(P, '  fadd: 5,', '  fadd: 8,');
  // narrow: a string made again as its own
  f.append('src/capture.js', `
const NARROW_MIN = 13, NARROW_CHUNK = 4096;
const codesToText = (codes) => applyFn(fromCodes, null, codes);
/** s as a string of its own, never a view of another: one byte a character when every character is below 256. */
export function narrow(s) {
  const n = s.length;
  if (n < NARROW_MIN) return s;
  // made by String.fromCharCode from the codes, never by the host's TextDecoder: in Chromium a decoded text is a
  // string the page's side owns, and comparing it with the box's own strings goes the slow way again (measured: 3.5 to
  // 4.0 times the ordinary unit with the decoder, 1.3 without)
  let top = 0;
  for (let i = 0; i < n; i++) { const c = charCodeAt(s, i); if (c > top) top = c; }
  if (n <= NARROW_CHUNK) {
    const b = top < 256 ? new Uint8Array(n) : new Uint16Array(n);
    for (let i = 0; i < n; i++) b[i] = charCodeAt(s, i);
    return codesToText(b);
  }
  const parts = [];
  for (let from = 0; from < n; from += NARROW_CHUNK) {
    const m = n - from < NARROW_CHUNK ? n - from : NARROW_CHUNK, w = top < 256 ? new Uint8Array(m) : new Uint16Array(m);
    for (let i = 0; i < m; i++) w[i] = charCodeAt(s, from + i);
    parts[parts.length] = codesToText(w);
  }
  return joinParts(parts, '');
}
/** Has the text a character above 255 (the host then keeps it, and every slice of it, two bytes a character)? */
export function isWide(text) { for (let i = 0; i < text.length; i++) if (charCodeAt(text, i) > 255) return true; return false; }
/** The length of a key as the result writer writes it: 6 for a character outside 0x20 .. 0x7e, 2 for " and \\\\. */
export function writtenLength(s) {
  let n = s.length;
  for (let i = 0; i < s.length; i++) { const c = charCodeAt(s, i); if (c < 32 || c > 126) n += 5; else if (c === 34 || c === 92) n += 1; }
  return n;
}`);
  f.rep('src/state.js', "import { isArray, sliceText, joinParts, charCodeAt } from './capture.js';", "import { isArray, sliceText, joinParts, charCodeAt, narrow, writtenLength } from './capture.js';");
  f.rep('src/state.js', '    return sliceText(s, from, to);\n  }\n\n  /** compare(a, b)', '    return narrow(sliceText(s, from, to));\n  }\n\n  /** compare(a, b)');
  f.rep('src/state.js', 'this.charge(P.store + keyFuel(key.length) + key.length + reachFuel(ws.n, ws.chars));', 'this.charge(P.store + keyFuel(key.length) + writtenLength(key) + reachFuel(ws.n, ws.chars));');
  f.rep('src/values.js', "import { charCodeAt, sliceText, joinParts, fromCharCode, isArray, copyArray, ArrayOf, Bytes, textOfBytes, decodeBytes, subBytes } from './capture.js';",
    "import { charCodeAt, sliceText, joinParts, fromCharCode, isArray, copyArray, ArrayOf, Bytes, textOfBytes, decodeBytes, subBytes, narrow, isWide } from './capture.js';");
  f.rep('src/values.js', "  const n = text.length;\n  let i = 0, values = 0, fuelSort = 0, memory = 0, lastLength = 0;", "  const n = text.length, wideText = build && isWide(text);\n  let i = 0, values = 0, fuelSort = 0, memory = 0, lastLength = 0;");
  f.rep('src/values.js', "    else { parts[parts.length] = sliceText(text, from, i); s = joinParts(parts, ''); }\n    i++;", "    else { parts[parts.length] = sliceText(text, from, i); s = joinParts(parts, ''); }\n    if (wideText && keep) s = narrow(s);\n    i++;");
}
variant('cand', cand);
// cand2: the candidate with the hole the check found closed (CHECK.md P1). The compiler keeps every name and string
// of a program as a slice of its source, and the host keeps a slice of 13 characters or more as a view of the source:
// a field name of 13 or more then compares the slow way, and the candidate's pad of 32 no longer pays it. Here the
// compiler's names and strings are made again as strings of their own too (7-attacks.mjs --part prices measures it).
const VARIANT_CAND2 = (f) => {
  cand(f);
  const C = 'src/compile.js';
  f.rep(C, "import { charCodeAt, sliceText, joinParts, Int32, freeze, dict } from './capture.js';", "import { charCodeAt, sliceText, joinParts, Int32, freeze, dict, narrow } from './capture.js';");
  f.rep(C, 'add(T, ID); add(V, sliceText(src, i, j));', 'add(T, ID); add(V, narrow(sliceText(src, i, j)));');
  f.rep(C, "add(T, STR); add(V, joinParts(parts, ''));", "add(T, STR); add(V, narrow(joinParts(parts, '')));");
};
variant('cand2', VARIANT_CAND2);
// cand3: cand2, and every string the reader keeps of an input, a store read or a call's copy made again too (not
// only those of a text with a character above 255): a record read from a one-byte text keeps its keys as slices of
// that text, and a name against such a key still compared the slow way on cand2 (measured: 3.7 to 4.0).
variant('cand3', (f) => {
  VARIANT_CAND2(f);
  f.rep('src/values.js', 'const n = text.length, wideText = build && isWide(text);', 'const n = text.length, wideText = build;');
});
