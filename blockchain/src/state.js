// What a run of Era version 2 has beside its registers: the store and the run's overlay of
// writes, the reach in force, the frames of calls between programs, who the program is dealing
// with (the signer and the immediate caller), the signer's allowances, and the built-ins of text
// and sort. The machine (machine.js) hands fuel and memory to these methods in w.fuel and w.mem and
// takes them back after; every method charges before it works and throws Stop for its endings.
//
// Order inside a built-in, as in prices.js: the checks of kind and range (fault), the fuel of the
// access or of the work (out of fuel), the checks that need that work (reach: fault), the memory
// (out of memory), then the work.

import { LIMITS, LIMITS_V2, LIMITS_V5 } from './limits.js';
import { ENDING, REASON_V2 as REASON } from './codes.js';
import { PRICES_V2 as P, PRICES_V6 as P6, keyFuel, reachFuel, whoFuel, allowFuel, scanFuel, joinFuel, sliceFuel, sortFuelOf, stringFuel, lookupFuel, moveFuel, listMemory, recordMemory, stringMemory, sendFuel, applyFuel, nameFuel, carryFuel } from './prices.js';
import { Rec, find, Stop, newArray, reading, copyValue, measureResult, writeResult, quote } from './values.js';
import { resolve, holds, holdsPrefix, resolveWork, filledChars, startsWith, takes, EMPTY_SET } from './reach.js';
import { Overlay } from './store.js';
import { isArray, sliceText, joinParts, charCodeAt, freeze, dict } from './capture.js';
import { pathSearch } from './paths.js';

const L2 = LIMITS_V2;
/** What sent(n) says of a message that is not applied, refused or lost yet. */
const WAITING = freeze({ reason: 0, state: 'waiting' });
const UNKNOWN = freeze({ reason: 0, state: 'unknown' });
/** What stamp() says when no message is being applied. */
const NO_STAMP = freeze({ block: 0, from: null, number: 0, payer: null });
const NONE = freeze([]);
/** What linked(name) may say (Era version 6): the states a host may give a pair of programs. */
const LINK_STATES = freeze(['none', 'asked', 'waits', 'stands']);
// what follows the host's prefix in `past` (World): L2.key times U+FFFF, made once with the captured
// functions, so that every key under the prefix (at most L2.key characters) sorts before it
const PAST_TAIL = (() => { const t = newArray(L2.key); for (let i = 0; i < L2.key; i++) t[i] = '\uFFFF'; return joinParts(t, ''); })();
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
  store; table; signer; caller; owner;
  overlay = new Overlay();
  // the frame in force: what it may read and write, and whether it may only read
  read = EMPTY_SET; write = EMPTY_SET; ro = false;
  // the outermost program
  topName; topReach; topRo;
  // frames of calls between programs, f = 0 .. n-1: the callee's name, the caller's reach and
  // read-only mark (restored when the callee returns), the overlay's mark when it started, whether
  // it was attempt(), the machine's depth at the call, and the allowances' undo mark
  fName = []; fRead = []; fWrite = []; fRo = []; fMark = []; fTry = []; fDepth = []; fAMark = [];
  // the numbers approved for each callee (the text of a record of integers), and the outermost program's
  fNumbers = []; topNumbers = '{}';
  // the name each callee is known by (caller() of its callees, its allowances, re-entry): the name
  // it was called by, or the one its table entry gives as `as` (a thing home only: its author's)
  fAs = [];
  tries = 0;
  // the signer's allowances for this run: to the program aProg[i], of the thing aThing[i], aLeft[i]
  // left; aLog: pairs (i, what was left before) of every consume, undone by an attempt() that fails
  aProg; aThing; aLeft; aLog = [];
  // what enter() and unwind() give the machine
  calleeParts = null; calleeFn = 0; calleeInput = null; unwound = null;
  tName = ''; tVersion = 0; tEntry = '';
  // Era version 3, path(): the largest window and open set this run's searches used (their memory is charged once)
  pathCells = 0; pathHeap = 0;
  // Era version 5, programs that meet by reading and by message (meetWith() turns it on; an older run never does):
  // each key of the store is one program's, the one whose prefix `own` begins it. The program reads its own keys live
  // (this run's writes, then `store`) and every other key as the last block left it (`before`), without this run's
  // writes. stale: a reading entry another program called runs, with all it calls, on `before` alone, its own keys too
  meet = false; before = null; own = ''; stale = false; fOwn = []; fStale = [];
  // the messages this run sent, in order; how many the program sent before it (a message's number goes on from there);
  // fate(name, n): what the chain knows of an earlier one; stamp: the message being applied
  // (of those up to `known`, the last one of the block before)
  sends = []; lastSent = 0; known = 0; fate = null; stamp = null; fSends = [];
  // Era version 6, live links and slots (linkWith() turns it on; an older run never does). links(self, name): the link of
  // two programs as the block began; others(name): {last, known} of the messages of a program called along one; height:
  // the block's number; shown: what fuel() adds to what is left (the limit the run is told, less what it was given).
  // places: where the running program keeps slots, whole prefixes ("<name>/<place>/"): not live to it. slot: inside a
  // slot entry, the prefixes of its caller's slot, the only keys live there; null anywhere else. used: the pairs of
  // programs this run made a writing call between; counts: what each program sent in this run
  six = false; links = null; others = null; height = 0; shown = 0;
  places = NONE; slot = null; fPlaces = []; fSlot = [];
  used = []; counts = dict();

  /**
   * store: the store (the interface of store.js); table(name, version) -> {parts, reach, owner}
   * | {bad: text} | null; signer, caller (of the outermost program), owner, name: strings or
   * null; reach: a Reach; reads: the entry the host runs only reads; allowances: {prog, thing,
   * left}, three lists of the same length (box.js checks them); numbers: the text of a record of
   * integers, what numbers() gives the outermost program (box.js checks it).
   */
  constructor(store, table, signer, caller, owner, name, reach, reads, allowances, hidden = null, numbers = '{}') {
    this.store = store; this.table = table; this.signer = signer; this.caller = caller; this.owner = owner;
    this.topName = name; this.topReach = reach; this.topRo = reads; this.topNumbers = numbers;
    this.aProg = allowances.prog; this.aThing = allowances.thing; this.aLeft = allowances.left;
    // the host's own keys (null: none): never read, written or shown, whatever the reach; `past`
    // sorts after every one of them (keys are at most L2.key characters), so a scan asks the store
    // for the keys below the prefix, then for those after `past`, and never fetches one of them
    this.hidden = hidden;
    this.past = hidden === null ? null : hidden + PAST_TAIL;
  }

  /**
   * An Era version 5 run: before, the store as the last block left it; own, the prefix of the outermost program's keys
   * ('' when it has no name: every key is its own); lastSent, the number of its last message; known, of its last one when
   * the last block ended (those after it wait); fate(name, n): {reason, state} of a message as that block left it, or null.
   */
  meetWith(before, own, lastSent, known, fate) {
    this.meet = true; this.before = before; this.own = own; this.lastSent = lastSent; this.known = known; this.fate = fate;
  }
  /**
   * An Era version 6 run, after meetWith(): the top, and places: where the outermost program keeps slots, under its own
   * prefix; slotted: the entry the host runs is a slot entry (its caller's slot alone is live).
   */
  linkWith(links, others, height, shown, places, slotted) {
    this.six = true; this.links = links; this.others = others; this.height = height; this.shown = shown;
    this.places = under(this.own, places, '');
    this.slot = slotted ? (this.caller === null ? NONE : under(this.own, places, this.caller + '/')) : null;
  }
  /** Is `key` read live, by the program running now? */
  live(key) {
    if (!this.meet) return true;
    if (this.stale || !startsWith(key, this.own)) return false;
    if (this.slot !== null) return startsAny(key, this.slot);
    return !startsAny(key, this.places);
  }
  /**
   * Does a live link join the program running now with `name`? Never in Era version 5: every call that may write is
   * refused (219). In version 6 a link that stood when the block began (whichever of the two asked for it) joins them:
   * open() goes on, the callee live with its own keys, and what an attempt() along it wrote and sent is undone (unwind).
   * The use is written down, that of a link that still waits for room too: who goes on asking keeps its place in line.
   */
  linked(name) {
    if (!this.six) return false;
    const self = this.running();
    this.charge(nameFuel('along', name.length));
    if (self === null) return false;
    const s = this.linkOf(self, name);
    if (s !== 'stands' && s !== 'waits') return false;
    this.alloc(P.entry);
    this.used[this.used.length] = freeze(self < name ? [self, name] : [name, self]);
    return s === 'stands';
  }
  /** What the host says of the link of two programs. */
  linkOf(self, name) {
    const s = this.links(self, name);
    for (let i = 0; i < LINK_STATES.length; i++) if (LINK_STATES[i] === s) return LINK_STATES[i];
    throw new Error('box defect: the host gave a link a state that is none');
  }

  /** A fault when key is one the host keeps for itself. */
  visible(key, what) {
    if (this.hidden !== null && startsWith(key, this.hidden)) throw fault(REASON.hiddenKey, what + " of '" + shown(key) + "': the host keeps those keys for itself");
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

  /** The reach of the outermost program, filled with its owner and its input. */
  begin(input) {
    const ctx = { owner: this.owner, self: this.topName, slot: this.caller, input };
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

  /** A value of the store or of the overlay, read as an input is read; `ours`: written by this run. Its fuel and memory are the same whether the box kept what the text reads as (values.js) or reads it now. */
  parse(text, ours) {
    if (!ours && (typeof text !== 'string' || text.length > L2.value)) throw fault(REASON.storeValue, 'a value in the store is not an Era value');
    const first = text.length >> P.inputShift;
    this.charge(first);
    let r;
    try { r = reading(text); } catch (e) {
      if (e instanceof Stop) throw fault(REASON.storeValue, 'a value in the store is not an Era value: ' + e.text);
      throw e;
    }
    this.charge(r.fuel - first);
    this.alloc(r.memory);
    return r.kept ? copyValue(r.value) : r.value;
  }

  /** read(key): the value, or null when the key is not there. */
  get(key) {
    this.key(key, 'read');
    const rs = this.read, ov = this.overlay;
    this.charge(P.store + keyFuel(key.length) + reachFuel(rs.n, rs.chars) + lookupFuel(ov.k.length, key.length));
    this.visible(key, 'read');
    if (!holds(rs, key)) throw fault(REASON.outsideReach, "read of '" + shown(key) + "' is outside the declared reach");
    const live = this.live(key), i = live ? find(ov.k, key) : -1;
    if (i >= 0) return ov.v[i] === null ? null : this.parse(ov.v[i], true);
    const text = (live ? this.store : this.before).get(key);
    if (text === undefined || text === null) return null;
    return this.parse(text, false);
  }

  /** exists(key), Era version 5: is the key there, whatever its value? The price of a read of a key that is not. */
  exists(key) {
    this.key(key, 'exists');
    const rs = this.read, ov = this.overlay;
    this.charge(P.store + keyFuel(key.length) + reachFuel(rs.n, rs.chars) + lookupFuel(ov.k.length, key.length));
    this.visible(key, 'exists');
    if (!holds(rs, key)) throw fault(REASON.outsideReach, "exists of '" + shown(key) + "' is outside the declared reach");
    const live = this.live(key), i = live ? find(ov.k, key) : -1;
    if (i >= 0) return ov.v[i] !== null;
    const text = (live ? this.store : this.before).get(key);
    return text !== undefined && text !== null;
  }

  /**
   * A read for a built-in that spends within a budget of its own (path, Era version 3): read() as get()
   * does it, at get()'s prices, but each charge through pay(units), which charges or answers false; on
   * false nothing more is done and the read gives undefined. The value, or null when the key is not there.
   */
  readPaid(key, pay) {
    const rs = this.read, ov = this.overlay;
    if (!pay(P.store + keyFuel(key.length) + reachFuel(rs.n, rs.chars) + lookupFuel(ov.k.length, key.length))) return undefined;
    this.visible(key, 'read');
    if (!holds(rs, key)) throw fault(REASON.outsideReach, "read of '" + shown(key) + "' is outside the declared reach");
    const live = this.live(key), i = live ? find(ov.k, key) : -1;
    const ours = i >= 0, text = ours ? ov.v[i] : (live ? this.store : this.before).get(key);
    if (text === undefined || text === null) return null;
    if (!ours && (typeof text !== 'string' || text.length > L2.value)) throw fault(REASON.storeValue, 'a value in the store is not an Era value');
    const first = text.length >> P.inputShift;
    if (!pay(first)) return undefined;
    let r;
    try { r = reading(text); } catch (e) {
      if (e instanceof Stop) throw fault(REASON.storeValue, 'a value in the store is not an Era value: ' + e.text);
      throw e;
    }
    if (!pay(r.fuel - first)) return undefined;
    this.alloc(r.memory);
    return r.kept ? copyValue(r.value) : r.value;
  }

  /** path(grid, ask): a path searched on a grid of the store (paths.js). */
  path(grid, ask) { return pathSearch(this, grid, ask); }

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
    this.visible(key, what);
    if (!holds(ws, key)) throw fault(REASON.outsideReach, what + " of '" + shown(key) + "' is outside the declared reach");
    // Era version 5: one writer a key, whatever the declaration says (the chain refuses one that says otherwise)
    if (this.meet && !startsWith(key, this.own)) throw fault(REASON.outsideReach, what + " of '" + shown(key) + "': a program writes only its own keys, those that begin with '" + shown(this.own) + "'");
    // Era version 6: a slot's keys are written by its caller's call alone, and that call writes nothing else
    if (this.six && !this.live(key)) throw fault(REASON.outsideReach, what + " of '" + shown(key) + "': " + (this.slot === null ? 'a slot is written only by a call of its own caller' : 'a slot entry writes only its caller\'s slot'));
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
    this.visible(prefix, 'scan');
    if (!holdsPrefix(rs, prefix)) throw fault(REASON.outsideReach, "scan of '" + shown(prefix) + "' is outside the declared reach");
    // a prefix shorter than the host's: its keys are never fetched, shown nor charged. They sort
    // together, from `hide` to `past`: the store is asked first for the keys below `hide` (its
    // scan's bound `before`), then for those after `past` (the run writes none of them, so the
    // overlay holds none)
    const hide = this.hidden !== null && startsWith(this.hidden, prefix) ? this.hidden : null;
    this.alloc(P.list);
    const from = after !== null && after >= prefix ? after : null;
    if (this.six) return this.tour(prefix, from, n, hide);
    if (this.meet && !this.live(prefix)) return this.scanMeet(prefix, from, n, hide);
    let oi = find(ov.k, from === null ? prefix : from);
    if (oi < 0) oi = -1 - oi; else if (from !== null) oi++;
    const out = [];
    let batch = null, bi = 0, done = false, cursor = from, bound = null;
    if (hide !== null) {
      if (cursor === null || cursor < hide) bound = hide; // below the hidden keys first
      else if (cursor < this.past) cursor = this.past; // `after` among them: from past them
    }
    for (;;) {
      if (out.length >= n) break;
      if ((batch === null || bi >= batch.length) && !done) {
        const affordable = (this.fuel - this.fuel % P.scanKey) / P.scanKey + 1;
        let want = n - out.length;
        if (want > affordable) want = affordable;
        if (want > 1024) want = 1024;
        batch = bound === null ? this.store.scan(prefix, cursor, want) : this.store.scan(prefix, cursor, want, bound);
        bi = 0;
        checkBatch(batch, prefix, cursor, want, bound, hide);
        if (batch.length) cursor = batch[batch.length - 1];
        if (batch.length < want) {
          // the keys below the hidden ones are all listed: on to those after them, once
          if (bound !== null) { bound = null; cursor = this.past; } else done = true;
        }
        if (batch.length === 0 && !done) continue;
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

  /**
   * scan of a prefix that is not inside the running program's own keys (Era version 5): the keys the last block left,
   * but the program's own ones, when the prefix is shorter than theirs, live. The keys under one prefix sort together,
   * so the answer is a few stretches in order: `before` up to the own keys, the own keys live, `before` after them;
   * the host's own keys (hide) left out in the same way.
   */
  scanMeet(prefix, from, n, hide) {
    const regions = [];
    if (!this.stale && startsWith(this.own, prefix) && !(this.hidden !== null && startsWith(this.own, this.hidden))) regions[0] = this.own;
    if (hide !== null) { if (regions.length === 1 && hide < this.own) { regions[1] = regions[0]; regions[0] = hide; } else regions[regions.length] = hide; }
    const out = [];
    let cursor = from;
    for (let r = 0; r < regions.length; r++) {
      const at = regions[r], past = at + PAST_TAIL;
      if (cursor !== null && cursor >= past) continue;
      if (cursor === null || cursor < at) { this.stretch(this.before, prefix, cursor, at, false, out, n, hide); cursor = null; }
      if (at !== hide) this.stretch(this.store, at, cursor, null, true, out, n, null);
      cursor = past;
    }
    this.stretch(this.before, prefix, cursor, null, false, out, n, hide);
    const l = newArray(out.length);
    for (let i = 0; i < out.length; i++) l[i] = out[i];
    return l;
  }

  /**
   * scan in Era version 6: as scanMeet, and the slots of the running program are holes in its own keys, listed as the
   * last block left them; inside a slot entry, the other way round, its caller's slot is an island in them. The keys
   * under one prefix sort together, so the answer is walked region by region, each inside the one that holds it.
   */
  tour(prefix, from, n, hide) {
    const out = [], live = this.live(prefix), marks = this.slot !== null ? this.slot : this.places;
    this.charge(P6.slot * marks.length);
    // the regions inside `prefix` that are not as it is, sorted and apart
    const inner = [];
    if (!this.stale) for (let i = 0; i < marks.length; i++) if (startsWith(marks[i], prefix) && marks[i] !== prefix) inner[inner.length] = { at: marks[i], live: this.slot !== null, holes: NONE };
    let holes = inner;
    if (!this.stale && this.slot === null && this.own !== prefix && startsWith(this.own, prefix)) holes = [{ at: this.own, live: true, holes: inner }];
    if (live && this.slot !== null) holes = NONE;
    if (hide !== null) { // the host's own keys: a region never listed
      const all = [];
      let put = false;
      for (let i = 0; i < holes.length; i++) {
        if (startsWith(holes[i].at, hide)) continue;
        if (!put && hide < holes[i].at) { all[all.length] = { at: hide, live: null, holes: NONE }; put = true; }
        all[all.length] = holes[i];
      }
      if (!put) all[all.length] = { at: hide, live: null, holes: NONE };
      holes = all;
    }
    this.walk(prefix, live, holes, from, out, n, hide);
    const l = newArray(out.length);
    for (let i = 0; i < out.length; i++) l[i] = out[i];
    return l;
  }
  /** One region of a tour: the keys under `prefix` after `from`, live or not, but for those of the regions inside it. */
  walk(prefix, live, holes, from, out, n, hide) {
    const source = live ? this.store : this.before;
    let cursor = from;
    for (let i = 0; i < holes.length; i++) {
      const h = holes[i], past = h.at + PAST_TAIL;
      if (cursor !== null && cursor >= past) continue;
      const inside = cursor !== null && cursor >= h.at;
      if (!inside) this.stretch(source, prefix, cursor, h.at, live, out, n, hide);
      if (h.live !== null) this.walk(h.at, h.live, h.holes, inside ? cursor : null, out, n, null);
      cursor = past;
    }
    this.stretch(source, prefix, cursor, null, live, out, n, hide);
  }

  /** Adds to out, up to n in all, the keys of `store` under prefix after `after` and below `bound`; live: with this run's writes. */
  stretch(store, prefix, after, bound, live, out, n, hide) {
    const ov = this.overlay;
    let oi = 0, batch = null, bi = 0, done = false, cursor = after;
    if (live) { oi = find(ov.k, after === null ? prefix : after); if (oi < 0) oi = -1 - oi; else if (after !== null) oi++; }
    while (out.length < n) {
      if ((batch === null || bi >= batch.length) && !done) {
        const affordable = (this.fuel - this.fuel % P.scanKey) / P.scanKey + 1;
        let want = n - out.length;
        if (want > affordable) want = affordable;
        if (want > 1024) want = 1024;
        batch = bound === null ? store.scan(prefix, cursor, want) : store.scan(prefix, cursor, want, bound);
        bi = 0;
        checkBatch(batch, prefix, cursor, want, bound, hide);
        if (batch.length) cursor = batch[batch.length - 1];
        if (batch.length < want) done = true;
      }
      const sk = bi < batch.length ? batch[bi] : null;
      const okey = live && oi < ov.k.length && startsWith(ov.k[oi], prefix) && (bound === null || ov.k[oi] < bound) ? ov.k[oi] : null;
      if (sk === null && okey === null) return;
      let key, gone = false;
      if (okey !== null && (sk === null || okey <= sk)) { key = okey; gone = ov.v[oi] === null; oi++; if (sk === key) bi++; } else { key = sk; bi++; }
      this.charge(scanFuel(key.length));
      if (gone) continue;
      this.alloc(P.item + stringMemory(key.length));
      out[out.length] = key;
    }
  }

  // ---------------------------------------------------------------- calls between programs

  /** A value copied for another program: it costs being written as a result is and read as an input is, and what comes out is the same (a tree: a list met twice is two), but no text is made. */
  copy(value, limit) {
    let w;
    try { w = measureResult(value, this.fuel, limit); } catch (e) { if (e instanceof Stop) this.fuel = e.fuelLeft; throw e; }
    this.fuel = w.fuelLeft;
    this.charge(w.fuel);
    this.alloc(P.writer + w.memory + w.length);
    return copyValue(value);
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
    for (let f = 0; f < this.fAs.length; f++) if (this.fAs[f] === name) throw fault(REASON.reentry, "'" + name + "' is already running in this run");
    const c = this.table === null ? null : this.table(name, version);
    if (c === null) throw fault(REASON.noProgram, "no program '" + name + "'" + (version ? ' version ' + version : ''));
    if (c.retired === true) throw fault(REASON.retired, "'" + name + "'" + (version ? ' version ' + version : '') + ' is retired');
    if (c.home === true) throw fault(REASON.homeOnly, "'" + name + "'" + (version ? ' version ' + version : '') + ' is in force for its author only');
    if (c.bad !== undefined) throw fault(REASON.noProgram, "the program '" + name + "' cannot run: " + c.bad);
    // what a program sees of another is part of its version's meaning: two meanings never share a run
    if (this.six !== (c.parts.version >= 6)) throw fault(REASON.noProgram, "the program '" + name + "' cannot run: a program of Era version 6 and one of an older version do not call each other");
    if (this.meet !== (c.parts.version >= 5)) throw fault(REASON.noProgram, "the program '" + name + "' cannot run: a program of Era version 5 and one of an older version do not call each other");
    const as = c.as === null ? name : c.as;
    if (as !== name) {
      if (as === this.topName) throw fault(REASON.reentry, "'" + name + "' is already running in this run");
      for (let f = 0; f < this.fAs.length; f++) if (this.fAs[f] === as) throw fault(REASON.reentry, "'" + name + "' is already running in this run");
    }
    const e = c.parts.entryMap[entry];
    if (e === undefined) throw fault(REASON.noProgram, "the program '" + name + "' has no entry '" + entry + "'");
    if (this.ro && !e.reads) throw fault(REASON.readOnly, "only reading is allowed here, and '" + entry + "' of '" + name + "' is not a reading entry");
    const pure = this.meet && e.reads;
    // Era version 6: a slot entry needs no link, whoever calls it, and always writes the caller's slot alone; its version
    // must keep its slots where the version in force does (a kept older one that does not is not called so)
    const slotted = this.six && !pure && c.slots !== null && c.slots.entries[entry] === true;
    if (this.six && !pure && this.slot !== null) throw fault(REASON.slotOnly, "'" + entry + "' of '" + name + "' may write, and a slot entry calls none that may");
    if (slotted) {
      if (!within(c.slots.places, c.places)) throw fault(REASON.noLink, "'" + entry + "' of '" + name + "' writes slots where the version in force keeps none");
    } else if (this.meet && !pure && !this.linked(as)) throw fault(REASON.noLink, "'" + entry + "' of '" + name + "' may write: a program changes another only by a message (send)" + (this.six ? ' or along a live link' : ''));
    if (this.six) this.charge(P6.slot * c.places.length);
    // the reach it acts within: its own (or its entry's, Era version 5), filled for this call (its owner, its input),
    // whoever calls it: a call neither narrows nor widens it; a reading entry writes nothing
    const ctx = { owner: c.owner, self: as, slot: this.running(), input: value }, reach = c.entries !== null && c.entries[entry] !== undefined ? c.entries[entry] : c.reach;
    this.fill(reach, ctx);
    const own = resolve(reach, ctx);
    const rs = this.read, ws = this.write;
    const input = this.copy(value, LIMITS.input);
    const f = this.fName.length;
    this.fName[f] = name; this.fRead[f] = rs; this.fWrite[f] = ws; this.fRo[f] = this.ro;
    this.fMark[f] = this.overlay.mark; this.fTry[f] = attempt; this.fDepth[f] = depth; this.fAMark[f] = this.aLog.length;
    this.fNumbers[f] = c.numbers; this.fAs[f] = as;
    this.fOwn[f] = this.own; this.fStale[f] = this.stale; this.fSends[f] = this.sends.length;
    this.fPlaces[f] = this.places; this.fSlot[f] = this.slot;
    if (this.meet) { this.own = c.own === null ? as + '/' : c.own; this.stale = this.stale || pure; }
    if (this.six) {
      this.places = this.marks(under(this.own, c.places, ''));
      this.slot = !slotted ? null : ctx.slot === null ? NONE : this.marks(under(this.own, c.places, ctx.slot + '/'));
    }
    if (attempt) this.tries++;
    this.read = own.read; this.write = e.reads ? EMPTY_SET : own.write; this.ro = e.reads;
    this.calleeParts = c.parts; this.calleeFn = e.fn; this.calleeInput = input;
  }

  /** Prefixes made for a call, their memory charged. */
  marks(list) {
    for (let i = 0; i < list.length; i++) this.alloc(stringMemory(list[i].length));
    return list;
  }

  /** The machine depth of the innermost call between programs, or -1. */
  boundary() { const n = this.fName.length; return n ? this.fDepth[n - 1] : -1; }

  /** The callee returned `value`: copies it back, closes its frame; attempt() gives {ok: true, value}. */
  leave(value) {
    const v = this.copy(value, LIMITS.result);
    const f = this.fName.length - 1, wasTry = this.fTry[f];
    this.read = this.fRead[f]; this.write = this.fWrite[f]; this.ro = this.fRo[f]; this.own = this.fOwn[f]; this.stale = this.fStale[f];
    this.places = this.fPlaces[f]; this.slot = this.fSlot[f];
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
    this.fMark.length = f; this.fTry.length = f; this.fDepth.length = f; this.fAMark.length = f;
    this.fNumbers.length = f; this.fAs.length = f;
    this.fOwn.length = f; this.fStale.length = f; this.fSends.length = f;
    this.fPlaces.length = f; this.fSlot.length = f;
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
    // what the calls inside consumed of the signer's allowances is given back with their writes
    const log = this.aLog, mark = this.fAMark[f];
    for (let i = log.length - 2; i >= mark; i -= 2) this.aLeft[log[i]] = log[i + 1];
    log.length = mark;
    // and what they sent was never sent: their numbers are free again
    if (this.six) for (let i = this.sends.length - 1; i >= this.fSends[f]; i--) this.counts['' + this.sends[i].from]--;
    this.sends.length = this.fSends[f];
    this.read = this.fRead[f]; this.write = this.fWrite[f]; this.ro = this.fRo[f]; this.own = this.fOwn[f]; this.stale = this.fStale[f];
    this.places = this.fPlaces[f]; this.slot = this.fSlot[f];
    const depth = this.fDepth[f];
    for (let g = f; g < this.fName.length; g++) if (this.fTry[g]) this.tries--;
    this.pop(f);
    this.unwound = this.failure(reason);
    return depth;
  }

  // ---------------------------------------------------------------- who the program is dealing with

  /** The name of the program running now (the outermost one's is the host's, null when not given). */
  running() { const n = this.fAs.length; return n === 0 ? this.topName : this.fAs[n - 1]; }

  /** A string the box holds (or null), handed to the program: charged as a small value read. */
  who(v) {
    const n = typeof v === 'string' ? v.length : 0;
    this.charge(whoFuel(n));
    if (typeof v === 'string') this.alloc(stringMemory(n));
    return v;
  }
  /** signer(): the participant who signed the order, the same at every depth. */
  signerNow() { return this.who(this.signer); }
  /** caller(): of the outermost program, the host's caller (the signer); of a callee, the name of the program that called it. */
  callerNow() {
    const n = this.fName.length;
    return this.who(n === 0 ? this.caller : n === 1 ? this.topName : this.fAs[n - 2]);
  }

  /**
   * numbers(): a new record of the numbers approved for the program running now (on the chain, by
   * the jury of a new thing; {} for any other program): charged as a read of its value.
   */
  numbersNow() {
    const n = this.fName.length;
    this.charge(P.store);
    return this.parse(n === 0 ? this.topNumbers : this.fNumbers[n - 1], true);
  }

  /** The index of the allowance of `thing` to the program running now, or -1; charged. */
  allowIndex(thing, what) {
    if (typeof thing !== 'string') throw wrongKind(what + ' needs the name of a thing (a string)', thing);
    const prog = this.aProg, n = prog.length;
    this.charge(allowFuel(n, thing.length));
    const self = this.running();
    if (self === null) return -1;
    for (let i = 0; i < n; i++) if (prog[i] === self && this.aThing[i] === thing) return i;
    return -1;
  }
  /** allowance(thing): what is left of what the signer allowed the program running now (0 when nothing). */
  allowance(thing) { const i = this.allowIndex(thing, 'allowance'); return i < 0 ? 0 : this.aLeft[i]; }
  /** consume(thing, n): takes n of it; more than is left is a fault and takes nothing. Gives what is left. */
  consume(thing, n) {
    if (typeof thing !== 'string') throw wrongKind('consume needs the name of a thing (a string)', thing);
    if (typeof n !== 'number') throw wrongKind('consume(thing, n): n is an integer', n);
    if (n < 0) throw fault(REASON.badArgument, 'consume(thing, n) needs n of 0 or more');
    const i = this.allowIndex(thing, 'consume');
    if (this.ro) throw fault(REASON.readOnly, 'consume where only reading is allowed');
    const left = i < 0 ? 0 : this.aLeft[i];
    if (n > left) throw fault(REASON.beyondAllowance, 'consume of ' + n + ' ' + shown(thing) + ': the signer allowed ' + left + ' more to this program');
    if (n === 0) return left;
    this.alloc(P.entry);
    const log = this.aLog;
    log[log.length] = i; log[log.length] = left;
    this.aLeft[i] = left - n;
    return left - n;
  }

  // ---------------------------------------------------------------- messages (Era version 5)

  /** self(): the full name of the program running now (null when the host gave it none). */
  selfNow() { return this.who(this.running()); }

  /**
   * send(target, value, carry): a message to the program `target` (its name alone, no version and no entry), applied in
   * the next block; gives the message's number (the program's messages are numbered 1, 2, ... for ever). carry: null, or
   * a record {thing: amount} of what the signer allowed `target`, taken from the order's allowance now. The run pays
   * here for its applying (prices.js applyFuel), by what the receiver's inbox asked when the last block ended; a program
   * that takes none is no fault: the chain refuses the message, and sent(n) says so. So it is with one whose inbox did not
   * name this program then (chain version 8): nothing is paid for an applying that cannot come. A message exists only if
   * the run ends ok.
   */
  send(target, value, carry) {
    if (typeof target !== 'string') throw wrongKind('send needs the name of a program', target);
    if (carry !== null && !(carry instanceof Rec)) throw wrongKind('send(name, value, carry): carry is null or a record {thing: amount}', carry);
    this.charge(this.six ? nameFuel('send', target.length) : sendFuel(target.length));
    this.maySend(target, 'send');
    const c = this.table === null ? null : this.table(target, 0);
    const heard = c !== null && (c.senders === undefined || c.senders === null || takes(c.senders, target, '' + this.running()));
    const fuel = !heard || c.inbox === undefined || c.inbox === null ? 0 : c.inbox;
    this.charge(applyFuel(fuel));
    const things = [];
    for (let i = 0; carry !== null && i < carry.k.length; i++) {
      const thing = carry.k[i], n = carry.v[i];
      if (typeof n !== 'number') throw wrongKind('send(name, value, carry): an amount is an integer', n);
      if (n < 0) throw fault(REASON.badArgument, 'send(name, value, carry): an amount is 0 or more');
      this.charge(allowFuel(this.aProg.length, thing.length));
      let at = -1;
      // what the signer allowed `target` is sent on by the program the signer called, never by one that program calls
      for (let j = 0; j < this.aProg.length; j++) if (this.aProg[j] === target && this.aThing[j] === thing && !(this.six && this.fAs.length > 0)) at = j;
      const left = at < 0 ? 0 : this.aLeft[at];
      if (n > left) throw fault(REASON.beyondAllowance, 'send with ' + n + ' ' + shown(thing) + ': the signer allowed ' + left + " more to '" + shown(target) + "'");
      if (n === 0) continue;
      if (this.six) this.charge(carryFuel(quote(thing).length));
      this.alloc(P.entry);
      const log = this.aLog;
      log[log.length] = at; log[log.length] = left;
      this.aLeft[at] = left - n;
      things[things.length] = freeze({ amount: n, thing });
    }
    let w;
    try { w = writeResult(value, this.fuel, LIMITS_V5.message); } catch (e) {
      if (e instanceof Stop) { this.fuel = e.fuelLeft; if (e.reason === REASON.resultTooLarge) e.text = 'a message is longer than ' + LIMITS_V5.message + ' characters'; }
      throw e;
    }
    this.fuel = w.fuelLeft;
    this.charge(w.text.length);
    this.alloc(P.writer + P.entry + stringMemory(w.text.length));
    // whose money it carries: the order's signer; of a message being applied (one sent to the program itself), its payer
    const payer = things.length === 0 ? null : this.stamp !== null ? this.stamp.payer : this.signer;
    if (this.six) return this.sendAs('message', freeze(things), fuel, payer, target, w.text);
    const number = this.lastSent + this.sends.length + 1;
    this.sends[this.sends.length] = freeze({ carry: freeze(things), fuel, number, payer, to: target, value: w.text });
    return number;
  }

  /** The checks of what leaves a program for another: where, and to whom. */
  maySend(target, what) {
    if (this.ro) throw fault(REASON.readOnly, what + ' where only reading is allowed');
    if (this.slot !== null) throw fault(REASON.slotOnly, what + ' inside a slot entry, which writes its caller\'s slot alone');
    this.named(target, what);
  }
  /** target must name a program, without a version or an entry. */
  named(target, what) {
    if (target.length > L2.target || !parseTarget(this, target) || this.tName !== target) throw fault(REASON.noProgram, what + " needs the name of a program, without a version or an entry: '" + shown(target) + "'");
  }
  /** Era version 6: what the program running now sends, under its own name and its own next number, whoever called it. */
  sendAs(kind, carry, fuel, payer, to, value) {
    const from = this.running(), k = '' + from;
    const n = (this.counts[k] === undefined ? 0 : this.counts[k]) + 1;
    this.counts[k] = n;
    const number = this.sentOf(from).last + n;
    this.sends[this.sends.length] = freeze({ carry, from, fuel, kind, number, payer, to, value });
    return number;
  }
  /** {last, known} of the messages the program `name` sent before this run. */
  sentOf(name) { return !this.six || this.fAs.length === 0 ? { last: this.lastSent, known: this.known } : this.others(name); }

  // ---------------------------------------------------------------- live links (Era version 6)

  /**
   * link(target): asks the program `target` for a live link; gives the ask's number (it is numbered among what the
   * program sends, and sent(n) says what became of it: waiting, then applied, refused or lost). The run pays here for
   * the deciding, by the fuel the other's rule asked when the last block ended, and for the link's whole life. Nothing
   * else follows in this run: a link stands from a later block.
   */
  ask(target) {
    if (typeof target !== 'string') throw wrongKind('link needs the name of a program', target);
    this.charge(nameFuel('ask', target.length));
    this.maySend(target, 'link');
    const c = this.table === null ? null : this.table(target, 0), fuel = c === null || c.links === undefined || c.links === null ? 0 : c.links;
    if (fuel > 0) this.charge(P6.open + P6.call + fuel);
    this.alloc(P.entry);
    return this.sendAs('ask', NONE, fuel, null, target, 'null');
  }
  /** unlink(target): closes the link with `target`, whoever asked for it, or takes back the ask; from the next block on. */
  unlink(target) {
    if (typeof target !== 'string') throw wrongKind('unlink needs the name of a program', target);
    this.charge(nameFuel('unlink', target.length));
    this.maySend(target, 'unlink');
    this.alloc(P.entry);
    return this.sendAs('close', NONE, 0, null, target, 'null');
  }
  /** linked(target): the link of the program running now with `target` as the block began: "none", "asked", "waits" or "stands". */
  linkedNow(target) {
    if (typeof target !== 'string') throw wrongKind('linked needs the name of a program', target);
    this.charge(nameFuel('linked', target.length));
    this.named(target, 'linked');
    const self = this.running(), s = self === null ? 'none' : this.linkOf(self, target);
    this.alloc(stringMemory(s.length));
    return s;
  }

  /**
   * sent(n): what became of the message n of the program running now, {reason, state}; state "unknown": never sent, or
   * forgotten. Always a record: comparing a record with null is a fault, so an answer of either kind could not be asked.
   */
  sentNow(n) {
    if (typeof n !== 'number') throw wrongKind('sent needs the number of a message', n);
    const name = this.running();
    this.charge(whoFuel(name === null ? 0 : name.length));
    let f = null;
    const s = this.sentOf(name), more = !this.six ? this.sends.length : this.counts['' + name] === undefined ? 0 : this.counts['' + name];
    // (inside a slot entry the program's own sends of this block are another group's to know: only what the last block left)
    if (!this.stale && this.slot === null && n > s.known && n <= s.last + more) f = WAITING;
    else if (name !== null && n >= 1) f = this.fate(name, n);
    if (f === null) f = UNKNOWN;
    this.alloc(recordMemory(2) + stringMemory(f.state.length));
    const k = newArray(2), vs = newArray(2);
    k[0] = 'reason'; k[1] = 'state'; vs[0] = f.reason; vs[1] = f.state;
    return new Rec(k, vs);
  }

  /** stamp(): what the chain says of the message being applied, {block, from, number, payer}; when none is, 0 and null. */
  stampNow() {
    const s = this.fName.length === 0 && this.stamp !== null ? this.stamp : NO_STAMP; // a program called while a message is applied was sent none
    const chars = (s.from === null ? 0 : s.from.length) + (s.payer === null ? 0 : s.payer.length);
    this.charge(whoFuel(chars));
    this.alloc(recordMemory(4) + 2 * stringMemory(chars));
    const k = newArray(4), vs = newArray(4);
    k[0] = 'block'; k[1] = 'from'; k[2] = 'number'; k[3] = 'payer'; vs[0] = s.block; vs[1] = s.from; vs[2] = s.number; vs[3] = s.payer;
    return new Rec(k, vs);
  }

  /** The next message of a run that applies several (box.js): who sent it, what it carries for this program. */
  receive(m) {
    this.stamp = m; this.signer = null; this.caller = m.from;
    this.aProg = newArray(m.carry.length); this.aThing = newArray(m.carry.length); this.aLeft = newArray(m.carry.length); this.aLog = [];
    for (let i = 0; i < m.carry.length; i++) { this.aProg[i] = this.topName; this.aThing[i] = m.carry[i].thing; this.aLeft[i] = m.carry[i].amount; }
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

/** The places of slots as whole prefixes under a program's own: own + place + tail. */
function under(own, places, tail) {
  if (places.length === 0) return NONE;
  const out = newArray(places.length);
  for (let i = 0; i < places.length; i++) out[i] = own + places[i] + tail;
  return out;
}
const startsAny = (key, list) => { for (let i = 0; i < list.length; i++) if (startsWith(key, list[i])) return true; return false; };
/** Is every string of `a` in `b`? */
export const within = (a, b) => { for (let i = 0; i < a.length; i++) { let there = false; for (let j = 0; j < b.length; j++) if (a[i] === b[j]) there = true; if (!there) return false; } return true; };

/**
 * The store's answer to scan must be what the interface says: a defect of the host otherwise. With
 * a bound, every key is below it; and no key is one the host keeps (`hide`): below the bound none
 * can be, after `past` none should be (a host key longer than the box's keys is a defect, never
 * another turn of the scan).
 */
function checkBatch(batch, prefix, after, want, before, hide) {
  if (!isArray(batch) || batch.length > want) throw new Error('box defect: the store\'s scan gave more keys than asked, or not a list');
  let last = after;
  for (let i = 0; i < batch.length; i++) {
    const k = batch[i];
    if (typeof k !== 'string' || !startsWith(k, prefix) || (last !== null && !(k > last))) throw new Error('box defect: the store\'s scan gave keys out of order or outside the prefix');
    if (before !== null && !(k < before)) throw new Error('box defect: the store\'s scan gave a key at or after its bound');
    if (hide !== null && startsWith(k, hide)) throw new Error('box defect: the store\'s scan gave a key the host keeps for itself');
    last = k;
  }
}
