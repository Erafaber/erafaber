// Declared reach, Era version 2: what a program may read and write in the store, written beside
// the program as data, canonical and hashable, for its validators to judge.
//
//   {"read": [pattern, ...], "write": [pattern, ...]}       both lists optional, at most LIMITS_V2.reach each
//
// A pattern is a key of the store, or a prefix of keys when it ends with `*`. It may hold
// placeholders, filled when the program is run: {owner} the owner of the program, {input.NAME} the
// string in field NAME of the program's input. A placeholder whose value is not a non-empty string
// without `/` of at most LIMITS_V2.key characters, or a pattern longer than a key once filled, leaves its pattern out (the program reaches less, never more), and a placeholder is
// a whole segment of the key: preceded by the start or `/`, followed by the end or `/` (write
// `{input.seller}/*`, never `{input.seller}*` or `{owner}_x`, so that "al" never reaches "alice"
// or "al_ice", and never two placeholders side by side, so that ("a", "bc") and ("ab", "c") differ).
// A key that may be written may be read. The canonical text: both lists sorted by code unit,
// without repeats, written as the box writes a result; its digest is SHA-256 of that text.
//
// A program acts within its own reach, whoever calls it: a call neither narrows nor widens it (the
// maintainer's decision of 2026-12-15, blockchain/CONTRACT.md "What a program may do with what is
// another's"). There is no placeholder of the caller or of the signer in a program's reach: what a program
// reaches does not follow who uses it; a program learns who it is dealing with from signer() and caller().
// (Era version 6: the reach of an ENTRY may name {slot}, below: a part of the program's own keys, never another's.)

import { LIMITS_V2 } from './limits.js';
import { charCodeAt, sliceText, isArray, ownKeys, freeze, joinParts, dict } from './capture.js';
import { Rec, find, quote } from './values.js';
import { sha256 } from './sha256.js';
import { bits } from './prices.js';

const L = LIMITS_V2;
const add = (a, x) => { a[a.length] = x; };

/** True when s starts with p. */
export function startsWith(s, p) {
  const n = p.length;
  if (n > s.length) return false;
  for (let i = 0; i < n; i++) if (charCodeAt(s, i) !== charCodeAt(p, i)) return false;
  return true;
}

const isNameStart = (c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const isNameChar = (c) => isNameStart(c) || (c >= 48 && c <= 57);

/**
 * Reads one pattern: {parts, prefix} where parts are strings and placeholders
 * ({what: 'owner' | 'self' | 'input', field}), or a string saying why it is not valid. {self}, the full name the
 * program runs as, is of Era version 5: a declaration of an older version that holds it is refused as before. {slot}, the
 * name of who calls the entry, is of version 6 and of the reach of an entry only (`slots`), in one form: a place under the
 * program's own name, then the slot, then what lies in it, "{self}/<place>/{slot}/..." (what it only reads may end there:
 * "{self}/taken/{slot}"). So it never names a key that is not the program's, and what follows the caller is only which part
 * of the program's own keys the entry may touch. slots: false, 'read' or 'write', the list the pattern is of.
 */
function parsePattern(text, version, slots) {
  if (typeof text !== 'string') return 'a pattern is a string';
  if (text.length > L.key + 1) return 'a pattern is longer than ' + (L.key + 1) + ' characters';
  const parts = [];
  let i = 0, from = 0, prefix = false;
  const n = text.length;
  while (i < n) {
    const c = charCodeAt(text, i);
    if (c === 42) { // *
      if (i !== n - 1) return 'a * may only end a pattern: ' + text;
      if (i > 0 && charCodeAt(text, i - 1) === 125) return 'a placeholder is never followed directly by *: write {...}/* in ' + text;
      if (i > from) add(parts, sliceText(text, from, i));
      prefix = true; i++; from = i; break;
    }
    if (c === 125) return 'a } without its { in ' + text;
    if (c !== 123) { i++; continue; }
    // a placeholder is a whole segment of the key: after the start or a /, before the end or a /
    // (so that "al" never reaches "al_ice" and two placeholders never run together)
    if (i > 0 && charCodeAt(text, i - 1) !== 47) return 'a placeholder is a whole segment of the key (after the start or a /): ' + text;
    if (i > from) add(parts, sliceText(text, from, i));
    let j = i + 1;
    while (j < n && charCodeAt(text, j) !== 125) j++;
    if (j >= n) return 'a { without its } in ' + text;
    if (j + 1 < n && charCodeAt(text, j + 1) !== 47) {
      if (charCodeAt(text, j + 1) === 42) return 'a placeholder is never followed directly by *: write {...}/* in ' + text;
      return 'a placeholder is a whole segment of the key (before the end or a /): ' + text;
    }
    const name = sliceText(text, i + 1, j);
    if (name === 'owner' || (name === 'self' && version >= 5)) add(parts, freeze({ what: name, field: '' }));
    else if (name === 'slot' && version >= 6 && slots) {
      if (parts.length !== 2 || parts[0].what !== 'self' || parts[1].length < 3 || (slots === 'write' && j + 2 >= n)) return 'a slot is one place of the program\'s own keys, "{self}/<place>/{slot}/...": ' + text;
      add(parts, freeze({ what: name, field: '' }));
    }
    else if (startsWith(name, 'input.') && name.length > 6) {
      const field = sliceText(name, 6, name.length);
      for (let k = 0; k < field.length; k++) {
        const d = charCodeAt(field, k);
        if (!(k === 0 ? isNameStart(d) : isNameChar(d))) return 'not a field name: {' + name + '}';
      }
      add(parts, freeze({ what: 'input', field }));
    } else return 'not a placeholder: {' + name + '} (there are ' + (version >= 5 ? '{self}, ' : '') + '{owner} and {input.NAME}' + (version >= 6 ? ', and {slot} in the reach of an entry)' : ')');
    i = j + 1; from = i;
  }
  if (from < n) add(parts, sliceText(text, from, n));
  return freeze({ parts: freeze(parts), prefix });
}

/** Sorts strings by UTF-16 code unit and drops repeats (n is at most LIMITS_V2.reach). */
function sortedUnique(list) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const x = list[i];
    let j = out.length;
    while (j > 0 && out[j - 1] > x) j--;
    if (j > 0 && out[j - 1] === x) continue;
    for (let k = out.length; k > j; k--) out[k] = out[k - 1];
    out[j] = x;
  }
  return out;
}

const listText = (l) => { const q = []; for (let i = 0; i < l.length; i++) q[i] = quote(l[i]); return '[' + joinParts(q, ',') + ']'; };

/** A declaration of reach checked and made canonical. Only declare() makes one. */
export class Reach {
  read; write; text; digest; parsedRead; parsedWrite;
  constructor(read, write, parsedRead, parsedWrite) {
    this.read = freeze(read); this.write = freeze(write);
    this.parsedRead = freeze(parsedRead); this.parsedWrite = freeze(parsedWrite);
    this.text = '{"read":' + listText(read) + ',"write":' + listText(write) + '}';
    this.digest = sha256(this.text);
    freeze(this);
  }
}
const NOTHING = new Reach([], [], [], []);
export { NOTHING as NO_REACH };

/**
 * Checks a declaration ({read, write}, lists of patterns; absent or null: nothing) and makes it
 * canonical: {ok: true, reach} or {ok: false, text}. version: the language version of its program
 * ({self} is a placeholder from version 5 on). slots: it is the reach of an entry, which from version 6 on may name {slot}.
 */
export function declare(data, version = 2, slots = false) {
  if (data instanceof Reach) return { ok: true, reach: data };
  if (data === undefined || data === null) return { ok: true, reach: NOTHING };
  if (typeof data !== 'object' || isArray(data)) return { ok: false, text: 'a declaration of reach is a record {read: [...], write: [...]}' };
  const names = ownKeys(data);
  for (let i = 0; i < names.length; i++) if (names[i] !== 'read' && names[i] !== 'write') return { ok: false, text: 'a declaration of reach has only read and write, not ' + names[i] };
  const lists = [];
  for (let w = 0; w < 2; w++) {
    const which = w === 0 ? 'read' : 'write';
    const l = data[which] === undefined ? [] : data[which];
    if (!isArray(l)) return { ok: false, text: which + ' is a list of patterns' };
    if (l.length > L.reach) return { ok: false, text: which + ' has more than ' + L.reach + ' patterns' };
    const parsed = [], texts = [];
    for (let i = 0; i < l.length; i++) {
      const p = parsePattern(l[i], version, slots && which);
      if (typeof p === 'string') return { ok: false, text: p };
      add(texts, l[i]);
    }
    const sorted = sortedUnique(texts);
    for (let i = 0; i < sorted.length; i++) add(parsed, parsePattern(sorted[i], version, slots && which));
    add(lists, sorted); add(lists, parsed);
  }
  return { ok: true, reach: new Reach(lists[0], lists[2], lists[1], lists[3]) };
}

/** Is pattern `p` inside one of the patterns `list` as they are written (so whatever fills their placeholders)? */
function inPatterns(p, list) {
  for (let i = 0; i < list.length; i++) {
    const q = list[i], n = q.length;
    if (p === q || (n > 0 && charCodeAt(q, n - 1) === 42 && startsWith(p, sliceText(q, 0, n - 1)))) return true;
  }
  return false;
}
/**
 * Era version 5: is the reach `inner` of one entry inside `outer`, its program's: every pattern it writes inside one
 * the program writes, every pattern it reads inside one the program reads or writes? The pattern that is not, or null.
 */
export function notWithin(inner, outer) {
  for (let i = 0; i < inner.write.length; i++) if (!inPatterns(inner.write[i], outer.write)) return inner.write[i];
  for (let i = 0; i < inner.read.length; i++) if (!inPatterns(inner.read[i], outer.read) && !inPatterns(inner.read[i], outer.write)) return inner.read[i];
  return null;
}

/**
 * Era version 6: the slots a program keeps, from the reach of its entries ({entry: Reach} or null): {entries: {entry:
 * true} the slot entries, places: ["<place>/", ...] where they lie under its own keys, sorted}, null when it has none, or a
 * string saying why they are not valid. A slot entry is one that writes to {slot}; all it writes lies in slots (an entry that
 * also needs a key every caller shares is none: it takes messages, or a live link). No place lies inside another.
 */
export function slotsOf(entries, most) {
  if (entries === null) return null;
  const out = dict(), places = [], names = ownKeys(entries);
  for (let i = 0; i < names.length; i++) {
    const w = entries[names[i]].parsedWrite;
    let n = 0;
    for (let j = 0; j < w.length; j++) {
      const parts = w[j].parts;
      if (parts.length < 3 || parts[2].what !== 'slot') continue;
      n++;
      add(places, sliceText(parts[1], 1, parts[1].length));
    }
    if (n === 0) continue;
    if (n !== w.length) return 'the entry ' + names[i] + ' writes in its caller\'s slot and also keys every caller shares';
    out[names[i]] = true;
  }
  if (places.length === 0) return null;
  const sorted = sortedUnique(places);
  if (sorted.length > most) return 'a program keeps slots in at most ' + most + ' places';
  for (let i = 1; i < sorted.length; i++) if (startsWith(sorted[i], sorted[i - 1])) return 'a place of slots lies inside another: ' + sorted[i];
  return freeze({ entries: freeze(out), places: freeze(sorted) });
}

// ---------------------------------------------------------------- who may write to an inbox (chain version 8)

/** Where in a program's full name its owner's key begins, -1 when it has no owner: "<key>.<name>", "chain.<rule>.<key>". */
function ownerAt(name) {
  if (startsWith(name, 'thing.') || startsWith(name, 'home.')) return -1;
  if (!startsWith(name, 'chain.')) return 0;
  const at = name.length - 64;
  return at > 6 && charCodeAt(name, at - 1) === 46 ? at : -1;
}
/** Does text[at..] begin with s[from..to)? */
function hasAt(text, at, s, from, to) {
  if (text.length - at < to - from) return false;
  for (let i = from; i < to; i++) if (charCodeAt(text, at + i - from) !== charCodeAt(s, i)) return false;
  return true;
}
/**
 * Does the inbox of the program `to` take what the program `from` sends? list: the names it declares (declare.js `from`,
 * checked there): a full name, or a name's beginning, up to a dot, and *. {self} is `to`; {owner}, the key of its owner: when
 * it has none (a rule under its own name) the item names nobody. Both names are the chain's words, no field of a value.
 */
export function takes(list, to, from) {
  for (let k = 0; k < list.length; k++) {
    const p = list[k], star = charCodeAt(p, p.length - 1) === 42, end = star ? p.length - 1 : p.length;
    let i = 0, j = 0, fits = true;
    while (fits && i < end) {
      const c = charCodeAt(p, i);
      if (c !== 123) { fits = j < from.length && charCodeAt(from, j) === c; i++; j++; continue; }
      if (charCodeAt(p, i + 1) === 115) { fits = hasAt(from, j, to, 0, to.length); i += 6; j += to.length; continue; } // {self}
      const at = ownerAt(to); // {owner}
      fits = at >= 0 && hasAt(from, j, to, at, at + 64); i += 7; j += 64;
    }
    if (fits && (star ? j < from.length : j === from.length)) return true;
  }
  return false;
}

// ---------------------------------------------------------------- reach in force
//
// A set of keys: patterns resolved (no placeholder left), sorted by text, none inside another.
// t[i]: the text; p[i]: true when it is a prefix. n and chars price the checks against it.

export class KeySet {
  t; p; n; chars;
  constructor(t, p) {
    this.t = t; this.p = p; this.n = t.length;
    let c = 0;
    for (let i = 0; i < t.length; i++) c += t[i].length;
    this.chars = c;
  }
}
export const EMPTY_SET = new KeySet([], []);
/** The set of every key: what a program run with no declared reach is NOT given (it is given EMPTY_SET). */
export const ALL_KEYS = new KeySet([''], [true]);

/** Entry i before entry j: by text, and a prefix before the exact key of the same text. */
const before = (ts, ps, i, j) => ts[i] < ts[j] || (ts[i] === ts[j] && ps[i] && !ps[j]);

/**
 * A KeySet of entries (texts and prefix marks): sorted (merge sort), then one pass drops repeats
 * and entries inside a prefix kept before them (sorted, the keys under a prefix follow it).
 */
function keySet(ts, ps) {
  const n = ts.length;
  let idx = [], tmp = [];
  for (let i = 0; i < n; i++) { idx[i] = i; tmp[i] = 0; }
  for (let width = 1; width < n; width *= 2) {
    for (let lo = 0; lo < n; lo += 2 * width) {
      const mid = lo + width < n ? lo + width : n, hi = lo + 2 * width < n ? lo + 2 * width : n;
      let a = lo, b = mid, o = lo;
      while (a < mid && b < hi) tmp[o++] = before(ts, ps, idx[b], idx[a]) ? idx[b++] : idx[a++];
      while (a < mid) tmp[o++] = idx[a++];
      while (b < hi) tmp[o++] = idx[b++];
    }
    const t = idx; idx = tmp; tmp = t;
  }
  const t = [], p = [];
  let cur = null, last = null, lastPrefix = false;
  for (let k = 0; k < n; k++) {
    const x = ts[idx[k]], px = ps[idx[k]];
    if (cur !== null && startsWith(x, cur)) continue; // inside a prefix kept before it
    if (last !== null && x === last && px === lastPrefix) continue; // a repeat
    add(t, x); add(p, px); last = x; lastPrefix = px;
    if (px) cur = x;
  }
  return new KeySet(t, p);
}

const isParty = (v) => {
  if (typeof v !== 'string' || v.length === 0 || v.length > L.key) return false;
  for (let i = 0; i < v.length; i++) if (charCodeAt(v, i) === 47) return false;
  return true;
};

/** The value of a placeholder: a string, or null (ctx.self: the full name the program runs as, Era version 5). */
function valueOf(x, ctx) {
  if (x.what === 'owner') return ctx.owner;
  if (x.what === 'self') return ctx.self;
  if (x.what === 'slot') return ctx.slot;
  if (ctx.input instanceof Rec) { const at = find(ctx.input.k, x.field); return at >= 0 ? ctx.input.v[at] : null; }
  return null;
}

/**
 * The length of a parsed pattern once filled, or -1 when it cannot be filled: a placeholder that is
 * not a party, or a filled pattern longer than a key (it could match no key: leaving it out takes
 * nothing from the program, and the box never builds a string it has not charged for).
 */
function filledLength(parts, ctx) {
  let len = 0;
  for (let k = 0; k < parts.length; k++) {
    const x = parts[k];
    if (typeof x === 'string') len += x.length;
    else { const v = valueOf(x, ctx); if (!isParty(v)) return -1; len += v.length; }
    if (len > L.key) return -1;
  }
  return len;
}

/** Fills the placeholders of parsed patterns; those that cannot be filled are left out. */
function fill(parsed, ctx, ts, ps) {
  for (let i = 0; i < parsed.length; i++) {
    const parts = parsed[i].parts;
    if (parts.length === 1 && typeof parts[0] === 'string') { add(ts, parts[0]); add(ps, parsed[i].prefix); continue; } // as declared
    if (filledLength(parts, ctx) < 0) continue;
    const out = [];
    for (let k = 0; k < parts.length; k++) { const x = parts[k]; add(out, typeof x === 'string' ? x : valueOf(x, ctx)); }
    add(ts, joinParts(out, '')); add(ps, parsed[i].prefix);
  }
}

/**
 * The characters of the patterns with placeholders of a declaration once filled for ctx (those that
 * cannot be filled count 0; each kept one at most LIMITS_V2.key): the strings filling makes. A
 * pattern without placeholders is kept as declared, and its characters are already in resolveWork.
 */
export function filledChars(reach, ctx) {
  let chars = 0;
  const lists = [reach.parsedRead, reach.parsedWrite];
  for (let w = 0; w < 2; w++) {
    const l = lists[w];
    for (let i = 0; i < l.length; i++) {
      const parts = l[i].parts;
      if (parts.length === 1 && typeof parts[0] === 'string') continue;
      const n = filledLength(parts, ctx);
      if (n > 0) chars += n;
    }
  }
  return chars;
}

/**
 * The work of resolving a declaration of n patterns of `chars` characters as written, `filled`
 * once filled: n * (bits(n) + 2) + chars + filled (the caller charges it, and the memory of the
 * filled strings).
 */
export function resolveWork(reach, filled) {
  let n = 0, chars = 0;
  const r = reach.read, w = reach.write;
  for (let i = 0; i < r.length; i++) { n++; chars += r[i].length; }
  for (let i = 0; i < w.length; i++) { n++; chars += w[i].length; }
  return n * (bits(n) + 2) + chars + filled;
}

/**
 * The reach of a declaration in force for one run of the program: {read, write}, two KeySets
 * (read holds every key that may be read: the read patterns and the write patterns).
 * ctx: {owner, self, slot, input}: the program's owner, the name it runs as, who calls it (Era version 6: caller()), its input value.
 */
export function resolve(reach, ctx) {
  const rt = [], rp = [], wt = [], wp = [];
  fill(reach.parsedRead, ctx, rt, rp);
  fill(reach.parsedWrite, ctx, wt, wp);
  for (let i = 0; i < wt.length; i++) { add(rt, wt[i]); add(rp, wp[i]); }
  return { read: keySet(rt, rp), write: keySet(wt, wp) };
}

/** Is the key in the set? */
export function holds(set, key) {
  for (let i = 0; i < set.n; i++) if (set.p[i] ? startsWith(key, set.t[i]) : key === set.t[i]) return true;
  return false;
}

/** Is every key that starts with `prefix` in the set (scan of a prefix)? */
export function holdsPrefix(set, prefix) {
  for (let i = 0; i < set.n; i++) if (set.p[i] && startsWith(prefix, set.t[i])) return true;
  return false;
}
