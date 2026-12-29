// What a node keeps of the blocks behind its head (blockchain/CONTRACT.md, "Row 12c2"; chain version 9), in memory and in its
// storage, so that it can go back for a better branch, give blocks to those who ask and open again; and nothing that grows with
// the World's age. Plain ES module, the same in Node and in a browser; node.js alone uses it.
//
// IN MEMORY, of the blocks from KEEPERS.back + KEEPERS.point below the head on: a fact of each (branches.js factOf, with the turns after it and
// who held a land then); what each of the last KEEPERS.undo changed (the values before it), at most KEEPERS.undoChars; the state
// whole at every KEEPERS.point-th block (a value nothing changed since is the same string, held once); the text of the last
// KEEPERS.texts, at most KEEPERS.textChars. And of every block in the storage its height, hash and length.
//   Why both: with 24 lands a block changes 30,000 to 130,000 characters of a state of 1.1 million. What 1,200 blocks changed would be up
// to 150 MB; the state at every 60th block holds at most what changed since the one before, 1 MB: 21 of them, 22 MB. To go back a
// few blocks, the everyday case, the last changes are undone at once; further back the state kept before that block is taken
// and the node's own blocks from it on are run again, at most KEEPERS.point - 1 of them.
//
// IN THE STORAGE (texts by name; a node made without one keeps the same blocks in memory, and no states)
//   chain                                {chain, points: [{hash, height}, ...], tip: {hash, height}}: which of the rest counts, written last
//   point/<height>-<hash>                the state at that block (node.js snapshotText): the last one, those of the KEEPERS.above blocks before it, and those at every KEEPERS.far-th
//                                        block from which a branch might begin. (The copy of the World this chain stands on lies no farther back, and a branch the line leaves open begins at it or after it:
//                                        with the last state alone a node opened again just after a point could not run the better branch of the others, and played on beside them)
//   trail/<height>-<hash>                the facts up to the last point, so that a node opened again judges a branch that begins before it
//   block/<height>-<hash>-<prev>-<length>   a block's text: the last KEEPERS.kept, or KEEPERS.keptChars characters; prev: the hash of the block before it
// A name holds the block's hash, so two branches never write over each other, and moving to a branch is one change: its blocks (the last one
// first) and the state at its head are written beside what is there, then "chain" names them, then the old ones are deleted. A storage that
// fails at any of it leaves what "chain" named before, whole; what it could not delete goes when the chain is opened again.
//   What belongs to the chain is told by the names alone, block by block (lineOf): the one "chain" names, before it whatever the hash of the block before says,
// after it the longest line that follows. So a page closed between any two writes or deletions opens as one chain, and what is of another, however much was left of it, is deleted.

import { canon, parseCanon, hasFields } from './canon.js';
import { KEEPERS } from './limits.js';

const pad = (n) => String(n).padStart(12, '0');
const blockName = (height, hash, prev, chars) => 'block/' + pad(height) + '-' + hash + '-' + prev + '-' + chars;
const pointName = (p) => 'point/' + pad(p.height) + '-' + p.hash, trailName = (p) => 'trail/' + pad(p.height) + '-' + p.hash;
/** What the name of a block in the storage says of it. */
const parts = (name) => { const [h, hash, prev, chars] = name.slice(6).split('-'); return { chars: Number(chars), hash, height: Number(h), name, prev }; };

/** The one chain that goes through the block "tip" ({hash, height}), of the blocks `list` (parts): back from it as far as each one before is there, and on from it the longest line. In order; the tip itself may be missing (the genesis). */
function lineOf(list, tip) {
  const by = new Map(list.map((b) => [b.hash, b])), next = new Map(), back = [], on = [];
  // from the last height down: how many blocks follow each one, at most, and by which it goes on
  for (const b of [...list].sort((a, b) => b.height - a.height || (a.hash < b.hash ? -1 : 1))) {
    const long = 1 + (next.get(b.hash)?.long ?? 0), x = next.get(b.prev);
    if (x === undefined || long > x.long) next.set(b.prev, { b, long });
  }
  for (let b = by.get(tip.hash), h = tip.height; b !== undefined && b.height === h; b = by.get(b.prev), h--) back.push(b);
  for (let x = next.get(tip.hash), h = tip.height + 1; x !== undefined && x.b.height === h; x = next.get(x.b.hash), h++) on.push(x.b);
  return [...back.reverse(), ...on];
}

/**
 * The caller's storage, watched: whatever it throws is marked `storage: true`, so that nobody takes it for a fault of what was being read or
 * written; failing: what could not be written and was not since, by the kind of its name (what comes before "/"): Map(kind -> {error, name}).
 */
export function watched(storage) {
  const failing = new Map(), kind = (name) => name.split('/')[0];
  const mark = (e) => { const x = e !== null && typeof e === 'object' ? e : new Error(String(e)); try { x.storage = true; } catch { /* one that cannot be marked */ } return x.storage === true ? x : Object.assign(new Error(x.message, { cause: x }), { storage: true }); };
  const ask = async (what, ...a) => { try { return await storage[what](...a); } catch (e) { throw mark(e); } };
  return Object.freeze({
    failing,
    get: (name) => ask('get', name),
    list: (prefix) => ask('list', prefix),
    async put(name, text) { try { await ask('put', name, text); } catch (e) { failing.set(kind(name), { error: e, name }); throw e; } failing.delete(kind(name)); },
    async delete(name) { await ask('delete', name); if (failing.get(kind(name))?.name === name) failing.delete(kind(name)); },
  });
}

export class Past {
  #storage; #chain; #persist;
  #facts = []; // of consecutive heights, the last one the head's: {at, author, hash, height, holders, marks, seats, turns, wait}
  #undo = []; // {chars, height, journal}: what the last blocks changed
  #undoChars = 0;
  #points = []; // {height, pairs}
  #blocks = new Map(); // height -> {chars, hash, name}: the blocks in the storage, of consecutive heights up to the head
  #chars = 0;
  #texts = new Map(); // height -> the text of one of the last blocks
  #textChars = 0;
  #saved = []; // {hash, height}: the states in the storage, in order

  /** storage: the node's; null: none, and the blocks are kept in "inner", a storage in memory. */
  constructor(storage, inner, chain, first) {
    this.#storage = storage === null ? inner : storage;
    this.#persist = storage !== null;
    this.#chain = chain;
    this.#facts.push(first);
  }

  get head() { return this.#facts[this.#facts.length - 1]; }
  /** The fact of a block, from KEEPERS.back + KEEPERS.point below the head on; else undefined. */
  fact(height) { return this.#facts[height - this.#facts[0].height]; }
  get oldest() { return this.#facts[0].height; }
  /** The facts of the blocks after "height". */
  after(height) { return this.#facts.slice(height + 1 - this.#facts[0].height); }
  /** The hash of a block this node ran and still knows: from its facts, or from the names of its storage. */
  hashAt(height) { const f = this.fact(height), b = this.#blocks.get(height); return f !== undefined ? f.hash : b === undefined ? undefined : b.hash; }
  /** The first and the last block in the storage. */
  get held() { const to = this.head.height; return { from: to + 1 - this.#blocks.size, to }; }
  textNow(height) { return this.#texts.get(height); }
  /** A block's text, from memory or from the storage; undefined when it is let go. */
  async text(height) {
    const now = this.#texts.get(height), b = this.#blocks.get(height);
    return now !== undefined || b === undefined ? now : this.#storage.get(b.name);
  }
  /** What is held in memory, in numbers (for the measures and the test of the bound). */
  get sizes() {
    return { facts: this.#facts.length, points: this.#points.length, texts: this.#texts.size, textChars: this.#textChars, undo: this.#undo.length, undoChars: this.#undoChars, blocks: this.#blocks.size, blockChars: this.#chars, saved: this.#saved.length };
  }

  /** The next block's text into the storage, before the head moves. */
  async store(height, hash, prev, text) { await this.#storage.put(blockName(height, hash, prev, text.length), text); }

  /** The next block is the head: its fact, its text, what it changed ([[key, value before], ...]) and, at a point, the state. pairs(): every [key, value]. */
  take(fact, text, journal, pairs) {
    const prev = this.head.hash;
    this.#facts.push(fact);
    // as far as the state kept whole before the oldest block a branch may begin after
    if (this.#facts.length > KEEPERS.back + KEEPERS.point + 1) this.#facts.splice(0, this.#facts.length - KEEPERS.back - KEEPERS.point - 1);
    let chars = 0;
    for (const [k, v] of journal) chars += k.length + (v === undefined ? 0 : v.length);
    this.#undo.push({ chars, height: fact.height, journal }); this.#undoChars += chars;
    while (this.#undo.length > KEEPERS.undo || (this.#undoChars > KEEPERS.undoChars && this.#undo.length > 0)) this.#undoChars -= this.#undo.shift().chars;
    if (fact.height % KEEPERS.point === 0) this.#points.push({ height: fact.height, pairs: pairs() });
    // the state from which the oldest block a branch may begin at can be reached stays
    while (this.#points.length > 1 && this.#points[1].height <= fact.height - KEEPERS.back) this.#points.shift();
    this.#keep(fact.height, fact.hash, prev, text);
  }
  #keep(height, hash, prev, text) {
    this.#blocks.set(height, { chars: text.length, hash, name: blockName(height, hash, prev, text.length) }); this.#chars += text.length;
    this.#texts.set(height, text); this.#textChars += text.length;
    for (const [h, t] of this.#texts) { if (this.#texts.size <= KEEPERS.texts && this.#textChars <= KEEPERS.textChars) break; this.#texts.delete(h); this.#textChars -= t.length; }
  }

  /** The blocks the storage need not hold any more are deleted; those after its last state stay, whatever their length. */
  async letGo() {
    const last = this.#persist ? (this.#saved.length ? this.#saved[this.#saved.length - 1].height : 0) : this.head.height;
    for (const [h, b] of this.#blocks) {
      if ((this.#blocks.size <= KEEPERS.kept && this.#chars <= KEEPERS.keptChars) || h > last) break;
      this.#blocks.delete(h); this.#chars -= b.chars;
      await this.#drop(b.name);
    }
  }
  /** A text the chain no longer names goes: a storage that fails to delete it holds it until the chain is opened again. */
  async #drop(name) { try { await this.#storage.delete(name); } catch { /* open() deletes it */ } }

  /** Is it time to keep the state at the head in the storage? */
  get due() {
    if (!this.#persist) return false;
    const at = this.head.height, last = this.#saved.length ? this.#saved[this.#saved.length - 1].height : 0;
    if (at > last && at % KEEPERS.point === 0) return true;
    let chars = 0;
    for (let h = at; h > last; h--) chars += this.#blocks.has(h) ? this.#blocks.get(h).chars : 0;
    return chars > KEEPERS.keptChars / 4;
  }

  /** The state at the head (its text) into the storage: written beside what is there, then named by "chain", then the old ones deleted. */
  async save(text) { await this.#name(text, this.head, this.#saved, this); }
  async #name(text, head, saved, past) {
    const p = { hash: head.hash, height: head.height }, points = [...saved.filter((x) => x.height < p.height), p], S = this.#storage;
    // the last ones, those at every KEEPERS.far-th block, and none a branch can no longer begin after
    const stay = points.filter((x) => x.height >= p.height - KEEPERS.above || (x.height % KEEPERS.far === 0 && x.height > p.height - KEEPERS.back - KEEPERS.far));
    await S.put(pointName(p), text);
    await S.put(trailName(p), past.#trail());
    await S.put('chain', canon({ chain: this.#chain, points: stay, tip: p }));
    const was = this.#saved;
    this.#saved = stay;
    for (const x of was) {
      if (x.hash === p.hash) continue;
      await this.#drop(trailName(x));
      if (!stay.some((y) => y.hash === x.hash)) await this.#drop(pointName(x));
    }
  }

  /** The facts as one text: the lists many of them share (who held a land, the turns' lots) are written once. */
  #trail() {
    const lists = [], at = new Map();
    const place = (list) => { if (list === null) return -1; if (!at.has(list)) { at.set(list, lists.length); lists.push(list); } return at.get(list); };
    const facts = this.#facts.map((f) => [f.at, f.author, f.hash, f.height, place(f.holders), place(f.marks), f.wait, ...(f.turns === null ? [] : [f.turns.first, place(f.turns.lot), f.turns.seed])]);
    return canon({ facts, lists });
  }
  #untrail(text) {
    const t = text === undefined ? null : parseCanon(text);
    if (t === null || !hasFields(t, ['facts', 'lists'])) return null;
    const list = (i) => (i < 0 ? null : t.lists[i]);
    return t.facts.map(([at, author, hash, height, holders, marks, wait, first, lot, seed]) => ({ at, author, hash, height, holders: list(holders), marks: list(marks), seats: null, turns: first === undefined ? null : { at, by: author, first, lot: list(lot), seed }, wait }));
  }

  // ---------------------------------------------------------------- going back

  /** The state this node can give at or before block "height": {height, pairs}, or null. now(): every [key, value] at the head. */
  async stateAt(height, now) {
    const head = this.head.height, first = this.#undo.length ? this.#undo[0].height : head + 1;
    if (height >= first - 1) {
      const m = new Map(now());
      for (let i = this.#undo.length - 1; i >= 0 && this.#undo[i].height > height; i--) for (const [k, v] of this.#undo[i].journal) { if (v === undefined) m.delete(k); else m.set(k, v); }
      return { height, pairs: [...m] };
    }
    for (let i = this.#points.length - 1; i >= 0; i--) if (this.#points[i].height <= height) return this.#points[i];
    for (let i = this.#saved.length - 1; i >= 0; i--) {
      const p = this.#saved[i];
      if (p.height > height) continue;
      const s = parseCanon((await this.#storage.get(pointName(p))) || '');
      if (s !== null && s.hash === p.hash) return { height: p.height, pairs: s.pairs };
    }
    return this.#facts[0].height === 0 ? { height: 0, pairs: null } : null; // from the genesis
  }
  /** The state kept whole at block "height" ([[key, value], ...]), or null. */
  pointAt(height) { const p = this.#points.find((x) => x.height === height); return p === undefined ? null : p.pairs; }

  /** A past that shares this one's up to block "height" and keeps its own blocks after it in memory: a branch being run. */
  fork(height, inner) {
    const p = new Past(null, inner, this.#chain, this.fact(height));
    p.#facts = this.#facts.slice(0, height + 1 - this.#facts[0].height);
    p.#undo = this.#undo.filter((u) => u.height <= height); p.#undoChars = p.#undo.reduce((n, u) => n + u.chars, 0);
    p.#points = this.#points.filter((x) => x.height <= height);
    return p;
  }

  /**
   * This node goes to the branch "other" (a fork of this past at block "height", run to its head): the storage first, all or
   * nothing, then the memory. state: the text of the state at the branch's head.
   */
  async move(other, height, state) {
    const S = this.#storage, put = [];
    try {
      // the last one first: until the one after the fork is written nothing joins them to this chain
      for (const [h, b] of [...other.#blocks].reverse()) if (h > height) { const text = await other.text(h); put.push(b.name); await S.put(b.name, text); }
      if (this.#persist) await this.#name(state, other.head, this.#saved.filter((x) => x.height <= height), other);
    } catch (e) {
      for (const name of put.reverse()) await this.#drop(name);
      throw e;
    }
    const gone = [];
    for (const [h, b] of this.#blocks) if (h > height) { gone.push(b.name); this.#chars -= b.chars; this.#blocks.delete(h); }
    for (const [h, t] of this.#texts) if (h > height) { this.#texts.delete(h); this.#textChars -= t.length; }
    for (const [h, b] of other.#blocks) if (h > height) { this.#blocks.set(h, b); this.#chars += b.chars; }
    this.#facts = other.#facts; this.#undo = other.#undo; this.#undoChars = other.#undoChars; this.#points = other.#points;
    for (const name of gone) await this.#drop(name);
  }

  /**
   * The past of this node once it goes on from a copy of the World: the block it is the state of (prev: the hash of the one before it), and nothing before it. "chain" names it from here
   * on; this one's texts stay beside it until forget() or again() (a page opened again meanwhile deletes them).
   */
  async restart(fact, prev, text, state, pairs) {
    const next = new Past(this.#persist ? this.#storage : null, this.#storage, this.#chain, fact);
    await next.store(fact.height, fact.hash, prev, text);
    if (this.#persist) await next.#name(state, fact, [], next);
    next.#points = [{ height: fact.height, pairs }];
    next.#keep(fact.height, fact.hash, prev, text);
    return next;
  }
  /** The names of this past's texts in the storage. */
  #names() { return [...[...this.#blocks.values()].map((b) => b.name), ...this.#saved.flatMap((p) => [pointName(p), trailName(p)])]; }
  /** The chain went on along the past "next": this one's texts go. */
  async forget(next) { const keep = new Set(next.#names()); for (const name of this.#names()) if (!keep.has(name)) await this.#drop(name); }
  /** The chain is this past again, and not "next". */
  async again(next) {
    if (this.#persist) { const tip = this.#saved[this.#saved.length - 1]; if (tip === undefined) await this.#storage.delete('chain'); else await this.#storage.put('chain', canon({ chain: this.#chain, points: this.#saved, tip })); }
    await next.forget(this);
  }

  // ---------------------------------------------------------------- opening again

  /**
   * What the storage holds of this chain: {state: a state as node.js snapshotText writes it, read, or null (the genesis), facts: up to
   * it, next: the names of the blocks after it, in order, for the caller to run}. What is not of the chain (a move that a failing storage or a closed page left half done) is deleted.
   */
  async open() {
    const S = this.#storage, text = await S.get('chain'), c = text === undefined ? null : parseCanon(text);
    if (text !== undefined && (c === null || !hasFields(c, ['chain', 'points', 'tip']) || c.chain !== this.#chain)) throw new Error('the storage is damaged or holds another chain');
    const all = (await S.list('block/')).map(parts), line = lineOf(all, c === null ? { hash: this.#chain, height: 0 } : c.tip), points = c === null ? [] : c.points;
    // the last state that reads whole
    let state = null, i = points.length - 1;
    for (; i >= 0; i--) { const t = await S.get(pointName(points[i])), s = t === undefined ? null : parseCanon(t); if (s !== null && s.hash === points[i].hash) { state = s; break; } }
    if (points.length > 0 && state === null) throw new Error('the storage holds no state that can be read');
    this.#saved = points.slice(0, i + 1);
    const from = state === null ? 0 : points[i].height, names = new Set(line.map((b) => b.name)), facts = state === null ? null : this.#untrail(await S.get(trailName(points[i])));
    for (const b of all) if (!names.has(b.name)) await this.#drop(b.name);
    const keep = new Set(this.#saved.map(pointName));
    for (const name of await S.list('point/')) if (!keep.has(name)) await this.#drop(name);
    for (const name of await S.list('trail/')) if (state === null || name !== trailName(points[i])) await this.#drop(name);
    for (const b of line) if (b.height <= from) { this.#blocks.set(b.height, { chars: b.chars, hash: b.hash, name: b.name }); this.#chars += b.chars; }
    return { facts, next: line.filter((b) => b.height > from).map((b) => b.name), state };
  }
  /** Of the blocks open() named, these cannot be run (the first is damaged): they go. */
  async leave(names) { for (const name of names) await this.#drop(name); }
  /** The state open() gave is this node's: the facts up to it (null: only "fact", its own), and that state kept whole. */
  restored(facts, fact, pairs) {
    this.#facts = facts !== null && facts.length > 0 && facts[facts.length - 1].hash === fact.hash ? facts : [fact];
    if (fact.height % KEEPERS.point === 0) this.#points = [{ height: fact.height, pairs }];
  }
}
