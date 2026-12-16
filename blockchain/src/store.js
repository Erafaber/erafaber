// The store of Era version 2: keys and values, handed to a run by the host.
//
// The interface the box uses (keys and values are strings, a value is the canonical text of an
// Era value):
//   get(key)                  -> the value, or undefined when the key is not there
//   scan(prefix, after, limit, before?) -> the keys that start with prefix and come after `after`
//                                (null: from the first), in UTF-16 code unit order, at most limit of
//                                them, and only those below `before` when it is given (the box gives
//                                it when the host keeps keys of its own, options.hidden: it asks for
//                                the keys below them, then for those after them, and never fetches one)
// and, to receive the writes of a run that ended ok, one of:
//   apply(writes)             -> called once, with every key the run wrote or deleted in key
//                                order: [[key, value text | null (deleted)], ...], frozen. A store
//                                that can fail midway applies them all or none.
//   put(key, value), delete(key) -> called once for every key, in key order (a plain store that
//                                cannot fail, such as the tests')
// A store with neither (get and scan only) is only read: the box never writes it, and its host
// applies the run's result.writes itself when it chooses (the chain does, in its block).
// The box calls get and scan while a program runs, and apply, put or delete only after a run
// that ended ok. Host code must never run the box from inside get, scan, apply or a table's
// resolve: the box refuses to be entered while a run is in progress (a box defect).
//
// MemoryStore is a plain one in memory (the tests' store, the one the box makes when it is handed
// data: a record of key -> value text, and the chain's): its keys are kept sorted in chunks, so
// that a new key costs a search and a move inside one chunk, not inside the whole store. Overlay
// holds a run's writes until the run ends.

import { find } from './values.js';
import { ownKeys, dict, isArray } from './capture.js';
import { startsWith } from './reach.js';

const add = (a, x) => { a[a.length] = x; };
/** Keys a chunk holds at most before it is split in two. */
const CHUNK = 512;

export class MemoryStore {
  // sorted chunks of keys: every key of a chunk comes before every key of the next one; the
  // store holds one chunk, perhaps empty, when it holds no key
  #chunks = [[]];
  #values = dict();
  #size = 0;
  /** data: a record of key -> value text (absent: an empty store). */
  constructor(data) {
    if (data === undefined || data === null) return;
    const ks = ownKeys(data);
    for (let i = 0; i < ks.length; i++) this.put(ks[i], data[ks[i]]);
  }
  /** The chunk a key belongs in: the first whose last key is not before it, or the last chunk. */
  #chunkOf(key) {
    const cs = this.#chunks;
    let lo = 0, hi = cs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1, c = cs[mid];
      if (c.length && c[c.length - 1] < key) lo = mid + 1; else hi = mid;
    }
    return lo;
  }
  get(key) { return this.#values[key]; }
  put(key, value) {
    if (this.#values[key] === undefined) {
      const ci = this.#chunkOf(key), ks = this.#chunks[ci], at = -1 - find(ks, key);
      for (let j = ks.length; j > at; j--) ks[j] = ks[j - 1];
      ks[at] = key;
      this.#size++;
      if (ks.length > 2 * CHUNK) {
        const right = [];
        for (let j = CHUNK; j < ks.length; j++) add(right, ks[j]);
        ks.length = CHUNK;
        const cs = this.#chunks;
        for (let j = cs.length; j > ci + 1; j--) cs[j] = cs[j - 1];
        cs[ci + 1] = right;
      }
    }
    this.#values[key] = value;
  }
  delete(key) {
    if (this.#values[key] === undefined) return;
    const ci = this.#chunkOf(key), ks = this.#chunks[ci], at = find(ks, key);
    for (let j = at; j < ks.length - 1; j++) ks[j] = ks[j + 1];
    ks.length = ks.length - 1;
    delete this.#values[key];
    this.#size--;
    const cs = this.#chunks;
    if (ks.length === 0 && cs.length > 1) { for (let j = ci; j < cs.length - 1; j++) cs[j] = cs[j + 1]; cs.length = cs.length - 1; }
  }
  /** Applies the writes of a run (or of anything): [[key, value text | null], ...]. */
  apply(writes) {
    for (let i = 0; i < writes.length; i++) { if (writes[i][1] === null) this.delete(writes[i][0]); else this.put(writes[i][0], writes[i][1]); }
  }
  scan(prefix, after, limit, before = null) {
    const out = [], start = after !== null && after >= prefix ? after : prefix;
    const cs = this.#chunks;
    let ci = this.#chunkOf(start), i = find(cs[ci], start);
    if (i < 0) i = -1 - i; else if (start === after) i++;
    for (; ci < cs.length && out.length < limit; ci++, i = 0) {
      const ks = cs[ci];
      for (; i < ks.length && out.length < limit; i++) {
        if (!startsWith(ks[i], prefix) || (before !== null && before !== undefined && !(ks[i] < before))) return out;
        add(out, ks[i]);
      }
    }
    return out;
  }
  /** Every key and value, in key order, as a record (for tests and vectors; a key named __proto__ is in pairs() only). */
  data() {
    const out = {}, cs = this.#chunks;
    for (let c = 0; c < cs.length; c++) for (let i = 0; i < cs[c].length; i++) out[cs[c][i]] = this.#values[cs[c][i]];
    return out;
  }
  /** Every key and value, in key order: [[key, value], ...]. */
  pairs() {
    const out = [], cs = this.#chunks;
    for (let c = 0; c < cs.length; c++) for (let i = 0; i < cs[c].length; i++) add(out, [cs[c][i], this.#values[cs[c][i]]]);
    return out;
  }
  get size() { return this.#size; }
}

/** Is x a store the box can use (get and scan; and apply, or put and delete, or neither: store.js)? */
export const isStore = (x) => x !== null && typeof x === 'object' && typeof x.get === 'function' && typeof x.scan === 'function';

/** Is x store data: a record whose values are all strings? */
export function isStoreData(x) {
  if (x === null || typeof x !== 'object' || isArray(x)) return false;
  const ks = ownKeys(x);
  for (let i = 0; i < ks.length; i++) if (typeof x[ks[i]] !== 'string') return false;
  return true;
}

/**
 * The writes of one run, before they reach the store: keys in code-unit order, each with its new
 * value text, or null for a key deleted. Every change is recorded so that the changes made since
 * a mark can be undone (a call that failed softly, attempt()).
 */
export class Overlay {
  k = []; // keys, sorted
  v = []; // value texts, null: deleted
  uk = []; // undo: the key changed
  uv = []; // undo: its value before (a text, null, or undefined when it was not in the overlay)
  /** Sets key (at its place `i` from find) to value; records how to undo it. */
  set(i, key, value) {
    if (i >= 0) { add(this.uk, key); add(this.uv, this.v[i]); this.v[i] = value; return; }
    const at = -1 - i, ks = this.k, vs = this.v;
    for (let j = ks.length; j > at; j--) { ks[j] = ks[j - 1]; vs[j] = vs[j - 1]; }
    ks[at] = key; vs[at] = value;
    add(this.uk, key); add(this.uv, undefined);
  }
  get mark() { return this.uk.length; }
  /** Undoes every change made since mark, the last first. */
  rollback(mark) {
    const ks = this.k, vs = this.v;
    for (let u = this.uk.length - 1; u >= mark; u--) {
      const key = this.uk[u], before = this.uv[u], i = find(ks, key);
      if (before !== undefined) vs[i] = before;
      else {
        for (let j = i; j < ks.length - 1; j++) { ks[j] = ks[j + 1]; vs[j] = vs[j + 1]; }
        ks.length = ks.length - 1; vs.length = vs.length - 1;
      }
    }
    this.uk.length = mark; this.uv.length = mark;
  }
}
