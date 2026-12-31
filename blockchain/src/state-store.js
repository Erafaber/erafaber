// The chain's state: one store of keys and values (the programs' keys and the chain's own: the
// registry, the sequence numbers), with a digest that is kept up as keys change, and a journal
// that undoes a block that was refused.
//
// THE STATE DIGEST. Every key belongs to one of BUCKETS buckets, by the first 12 bits of
// SHA-256(quote(key)). A key's leaf is SHA-256(quote(key) + " " + value). A bucket's hash is
// SHA-256 of its leaves joined in key order (an empty bucket: SHA-256 of nothing). The buckets are
// the leaves of a full binary tree of 12 levels whose nodes are SHA-256(left + right), the hashes
// written in hex (kept here as words, sha256.js); the digest is SHA-256("erafaber-chain-state:v1\n" + root). It is a function of the
// set of keys and values alone, whatever the history that made it, and it is kept up: a change of
// a key marks its bucket, and digest() hashes again only the leaves that changed, the buckets
// marked and the 12 nodes above each (a block that changes k keys costs at most k leaves, k
// buckets and 12k nodes, never the whole store). The cost of a bucket grows with the keys in it
// (BACKLOG: a participant can choose keys that fall in one bucket).
//
//   get(key), scan(prefix, after, limit, before?)   the interface of store.js the box reads
//   apply(writes)                           [[key, value | null], ...]: recorded in the journal when one is open
//   begin(), commit(), rollback()           a journal around a block: rollback undoes every apply since begin
//                                           (the journal keeps a key's value before the block once,
//                                           however often the block writes it); commit gives the journal back,
//                                           [[key, value before | undefined], ...]: what undoes the block (past.js)
//   keepPrevious()                          from now on, `previous`: the store as it was before the open journal (as the
//                                           last block left it; with none open, as it is), kept whole beside this one:
//                                           get and scan cost what they cost here whatever the block changed (chain version 5)
//   open                                    is a journal open (a block being made or checked)?
//   digest()                                the state digest, brought up to date
//   pairs()                                 every [key, value] in key order (a snapshot)

import { MemoryStore } from './store.js';
import { quote, find } from './values.js';
import { hashPair, hashTexts, hexOf, sha256 } from './sha256.js';
import { Int32 } from './capture.js';

export const BUCKET_BITS = 12;
export const BUCKETS = 1 << BUCKET_BITS;
const HEAD = 'erafaber-chain-state:v1\n';
const add = (a, x) => { a[a.length] = x; };

/** The bucket of a key: the first 12 bits of SHA-256 of the key as the box writes it. */
export const bucketOf = (key) => parseInt(sha256(quote(key)).slice(0, 3), 16);

export class StateStore {
  #store = new MemoryStore();
  // per bucket: its keys in order and, at the same places, their leaves (null: to hash again)
  #keys = [];
  #leaves = [];
  #bucketOfKey = new Map();
  // tree[0] holds the BUCKETS bucket hashes, tree[BUCKET_BITS] the root, each hash as eight words
  #tree = [];
  #dirty = new Uint8Array(BUCKETS);
  #dirtyList = [];
  #journal = null;
  #journaled = null; // the keys in the journal
  #previous = null; // keepPrevious(): a MemoryStore
  /** Work done by digest() since this store was made: {leaves, buckets, nodes} hashed. */
  work = { leaves: 0, buckets: 0, nodes: 0 };

  constructor() {
    // of a store without keys the nodes of one level are all alike: hashed once, then copied
    for (let level = 0, width = BUCKETS; level <= BUCKET_BITS; level++, width >>= 1) {
      const row = new Int32(8 * width);
      if (level === 0) hashTexts([], row, 0); else hashPair(this.#tree[level - 1], 0, row, 0);
      for (let i = 8; i < row.length; i++) row[i] = row[i - 8];
      this.#tree[level] = row;
    }
    for (let b = 0; b < BUCKETS; b++) { this.#keys[b] = []; this.#leaves[b] = []; }
  }

  get(key) { return this.#store.get(key); }
  scan(prefix, after, limit, before = null) { return this.#store.scan(prefix, after, limit, before); }
  get size() { return this.#store.size; }
  pairs() { return this.#store.pairs(); }

  #bucket(key) {
    let b = this.#bucketOfKey.get(key);
    if (b === undefined) { b = bucketOf(key); this.#bucketOfKey.set(key, b); }
    return b;
  }

  #set(key, value) {
    const before = this.#store.get(key);
    if (before === (value === null ? undefined : value)) return;
    if (this.#previous !== null && this.#journal === null && !this.#undoing) { if (value === null) this.#previous.delete(key); else this.#previous.put(key, value); }
    if (this.#journal !== null && !this.#journaled.has(key)) { this.#journaled.add(key); add(this.#journal, [key, before]); }
    const b = this.#bucket(key), ks = this.#keys[b], leaves = this.#leaves[b], found = find(ks, key);
    if (value === null) {
      this.#store.delete(key);
      for (let j = found; j < ks.length - 1; j++) { ks[j] = ks[j + 1]; leaves[j] = leaves[j + 1]; }
      ks.length = ks.length - 1; leaves.length = ks.length;
      this.#bucketOfKey.delete(key);
    } else {
      const at = found < 0 ? -1 - found : found;
      if (found < 0) {
        for (let j = ks.length; j > at; j--) { ks[j] = ks[j - 1]; leaves[j] = leaves[j - 1]; }
        ks[at] = key;
      }
      this.#store.put(key, value);
      leaves[at] = null;
    }
    if (!this.#dirty[b]) { this.#dirty[b] = 1; add(this.#dirtyList, b); }
  }

  apply(writes) { for (let i = 0; i < writes.length; i++) this.#set(writes[i][0], writes[i][1]); }

  get open() { return this.#journal !== null; }
  begin() { if (this.#journal !== null) throw new Error('a journal is already open'); this.#journal = []; this.#journaled = new Set(); }
  commit() {
    const j = this.#journal, p = this.#previous;
    this.#journal = null; this.#journaled = null;
    if (p === null || j === null) return j;
    for (let i = 0; i < j.length; i++) { const v = this.#store.get(j[i][0]); if (v === undefined) p.delete(j[i][0]); else p.put(j[i][0], v); }
    return j;
  }
  #undoing = false; // a rollback: the previous store has none of what it undoes
  rollback() {
    const j = this.#journal;
    if (j === null) throw new Error('no journal is open');
    this.#journal = null; this.#journaled = null; this.#undoing = true;
    for (let i = j.length - 1; i >= 0; i--) this.#set(j[i][0], j[i][1] === undefined ? null : j[i][1]);
    this.#undoing = false;
  }

  /** The store as the last block left it (undefined when it is not kept): get and scan only. */
  get previous() { return this.#previous === null ? undefined : this.#previous; }
  keepPrevious() {
    if (this.#journal !== null) throw new Error('a journal is open');
    const p = new MemoryStore(), pairs = this.#store.pairs();
    for (let i = 0; i < pairs.length; i++) p.put(pairs[i][0], pairs[i][1]);
    this.#previous = p;
  }

  /** The state digest (see the top), hashing again only what changed since it was last asked. */
  digest() {
    const list = this.#dirtyList, tree = this.#tree, work = this.work;
    let parents = [];
    for (let i = 0; i < list.length; i++) {
      const b = list[i], ks = this.#keys[b], leaves = this.#leaves[b];
      for (let k = 0; k < ks.length; k++) if (leaves[k] === null) { leaves[k] = sha256(this.#store.get(ks[k]), quote(ks[k]) + ' '); work.leaves++; }
      hashTexts(leaves, tree[0], b);
      work.buckets++;
      this.#dirty[b] = 0;
      add(parents, b >> 1);
    }
    list.length = 0;
    for (let level = 1; level <= BUCKET_BITS; level++) {
      const row = tree[level], below = tree[level - 1], next = [];
      let last = -1;
      // parents come from buckets marked in any order: sort them so that each is hashed once
      parents = sortNumbers(parents);
      for (let i = 0; i < parents.length; i++) {
        const p = parents[i];
        if (p === last) continue;
        last = p;
        hashPair(below, 2 * p, row, p);
        work.nodes++;
        add(next, p >> 1);
      }
      parents = next;
    }
    return sha256(hexOf(tree[BUCKET_BITS], 0), HEAD);
  }

  /** A store made from pairs [[key, value], ...] (a snapshot), with its digest computed whole. */
  static fromPairs(pairs) {
    const s = new StateStore();
    for (let i = 0; i < pairs.length; i++) s.#set(pairs[i][0], pairs[i][1]);
    return s;
  }
}

/** A new array of the numbers of `a` in ascending order (merge sort). */
function sortNumbers(a) {
  let src = a, dst = new Array(a.length);
  const n = a.length;
  for (let width = 1; width < n; width *= 2) {
    for (let lo = 0; lo < n; lo += 2 * width) {
      const mid = lo + width < n ? lo + width : n, hi = lo + 2 * width < n ? lo + 2 * width : n;
      let x = lo, y = mid, o = lo;
      while (x < mid && y < hi) dst[o++] = src[y] < src[x] ? src[y++] : src[x++];
      while (x < mid) dst[o++] = src[x++];
      while (y < hi) dst[o++] = src[y++];
    }
    const t = src; src = dst; dst = t;
  }
  return src;
}
