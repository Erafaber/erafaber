// The store of Era version 2: keys and values, handed to a run by the host.
//
// The interface the box uses (any object with these four methods; keys and values are strings,
// a value is the canonical text of an Era value):
//   get(key)                  -> the value, or undefined when the key is not there
//   put(key, value)
//   delete(key)
//   scan(prefix, after, limit) -> the keys that start with prefix and come after `after` (null:
//                                from the first), in UTF-16 code unit order, at most limit of them
// The box calls get and scan while a program runs, and put and delete only at the end of a run
// that ended ok, once for every key the run wrote or deleted, in key order.
//
// MemoryStore is a plain one in memory (the tests' store, and the one the box makes when it is
// handed data: a record of key -> value text). Overlay holds a run's writes until the run ends.

import { find } from './values.js';
import { ownKeys, dict, isArray } from './capture.js';
import { startsWith } from './reach.js';

const add = (a, x) => { a[a.length] = x; };

export class MemoryStore {
  #keys = [];
  #values = dict();
  /** data: a record of key -> value text (absent: an empty store). */
  constructor(data) {
    if (data === undefined || data === null) return;
    const ks = ownKeys(data);
    for (let i = 0; i < ks.length; i++) this.put(ks[i], data[ks[i]]);
  }
  get(key) { return this.#values[key]; }
  put(key, value) {
    if (this.#values[key] === undefined) {
      const ks = this.#keys, at = -1 - find(ks, key);
      for (let j = ks.length; j > at; j--) ks[j] = ks[j - 1];
      ks[at] = key;
    }
    this.#values[key] = value;
  }
  delete(key) {
    if (this.#values[key] === undefined) return;
    const ks = this.#keys, at = find(ks, key);
    for (let j = at; j < ks.length - 1; j++) ks[j] = ks[j + 1];
    ks.length = ks.length - 1;
    delete this.#values[key];
  }
  scan(prefix, after, limit) {
    const ks = this.#keys, out = [];
    let i = find(ks, prefix);
    if (i < 0) i = -1 - i;
    if (after !== null && after >= prefix) { let j = find(ks, after); j = j < 0 ? -1 - j : j + 1; if (j > i) i = j; }
    for (; i < ks.length && out.length < limit; i++) {
      if (!startsWith(ks[i], prefix)) break;
      add(out, ks[i]);
    }
    return out;
  }
  /** Every key and value, in key order, as a record (for tests and vectors). */
  data() {
    const out = {}, ks = this.#keys;
    for (let i = 0; i < ks.length; i++) out[ks[i]] = this.#values[ks[i]];
    return out;
  }
  get size() { return this.#keys.length; }
}

/** Is x a store the box can use (the four methods)? */
export const isStore = (x) => x !== null && typeof x === 'object' && typeof x.get === 'function' && typeof x.put === 'function'
  && typeof x.delete === 'function' && typeof x.scan === 'function';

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
