// An engine-internal change, no new version of the box: the keys of every record read from the store or the input,
// and its short strings, are replaced by one host string per text (the host's own table of names), so that == and
// the search of a field compare two host pointers instead of two texts. Results and fuel cannot change: a string is
// replaced by an equal string. Here it is a pass after the box's reader (the reader itself is not the study's to
// change); built into the reader it would cost one table lookup a key and no second walk.
import { World } from '../../../../src/state.js';
import { Rec } from '../../../../src/values.js';

const table = new Map();
const LIMIT = 65536, SHORT = 32;
/** The host's own copy of a name: a string used as a property key is kept once by the engine. */
function named(s) {
  let t = table.get(s);
  if (t === undefined) {
    if (table.size >= LIMIT) table.clear();
    const o = {}; o[s] = 0;
    for (const k in o) t = k;
    table.set(s, t);
  }
  return t;
}
export function intern(v) {
  if (typeof v !== 'object' || v === null) return;
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) { const x = v[i]; if (typeof x === 'string') { if (x.length <= SHORT) v[i] = named(x); } else if (typeof x === 'object' && x !== null) intern(x); } return; }
  const k = v.k, vs = v.v;
  for (let i = 0; i < k.length; i++) { k[i] = named(k[i]); const x = vs[i]; if (typeof x === 'string') { if (x.length <= SHORT) vs[i] = named(x); } else if (typeof x === 'object' && x !== null) intern(x); }
}
export class InternWorld extends World {
  begin(input) { intern(input); return super.begin(input); }
  get(key) { const v = super.get(key); intern(v); return v; }
}
