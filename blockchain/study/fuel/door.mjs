// Section 6 of REPORT.md, the door between programs without the canonical text: the variant `door` of the box
// (lib/make-box.mjs). Today a value given to another program, and the value it gives back, is written out as a result
// is written (its canonical text), read once to count it and read again to build it (state.js copy): three passes over
// text. Here it is copied as a value, in one pass that counts as it copies: every list and record made anew (the
// callee cannot change what its caller holds, as today), strings shared (they cannot be changed).
//
// The price of the copy in this variant: DOOR.value a value and a unit for DOOR.chars characters of its strings and
// keys; the limits are today's (nesting 64, the input's and the result's characters, counted as the text would have
// been within a few characters). It is a price for the measurement, not a proposal of numbers: the fuel of a run that
// calls differs from today's.
import { variant } from './lib/make-box.mjs';

export const DOOR = Object.freeze({ value: 2, charsShift: 3 });

variant('door', (f) => {
  f.rep('src/state.js', "  copy(value, limit) {\n    let w;", "  copy(value, limit) {\n    DOOR_N = 0; DOOR_C = 0; DOOR_M = 0;\n    const out = doorCopy(value, 0);\n    if (DOOR_C + 2 * DOOR_N > limit) throw fault(REASON.resultTooLarge, 'a value given to or by a program is longer than ' + limit + ' characters');\n    this.charge(DOOR_N * " + DOOR.value + " + (DOOR_C >> " + DOOR.charsShift + "));\n    this.alloc(DOOR_M);\n    return out;\n  }\n  copyByText(value, limit) {\n    let w;");
  f.append('src/state.js', `
let DOOR_N = 0, DOOR_C = 0, DOOR_M = 0;
/** A value copied as a value: lists and records made anew, counted as it goes (values, characters, memory). */
function doorCopy(v, depth) {
  DOOR_N++;
  if (v === null || typeof v === 'boolean') { DOOR_C += 4; return v; }
  if (typeof v === 'number') { DOOR_C += 8; return v; }
  if (typeof v === 'string') { DOOR_C += v.length; DOOR_M += stringMemory(v.length); return v; }
  if (depth >= LIMITS.nesting) throw fault(REASON.resultTooDeep, 'a value nested deeper than ' + LIMITS.nesting);
  if (isArray(v)) {
    const n = v.length, out = newArray(n);
    DOOR_M += listMemory(n);
    for (let i = 0; i < n; i++) out[i] = doorCopy(v[i], depth + 1);
    return out;
  }
  const n = v.k.length, k = newArray(n), vs = newArray(n);
  DOOR_M += recordMemory(n);
  for (let i = 0; i < n; i++) { const key = v.k[i]; k[i] = key; DOOR_C += key.length; vs[i] = doorCopy(v.v[i], depth + 1); }
  return new Rec(k, vs);
}`);
});
