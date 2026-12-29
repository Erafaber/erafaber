// What the shelf takes (blockchain/CONTRACT.md, "Row 12c2"; chain version 9). The shelf is a place always there, beside the link that joins the
// players. It keeps the last copy of the World, signed by them, so that two Worlds never come to be: it runs nothing and decides nothing of the
// game. Plain ES module with no clock, no storage and nothing from outside this folder: the tests, a node and the relay (row 12c5a) run the same.
//
// A COPY is {block, marks, state}: the text of a block whose height is a multiple of KEEPERS.point, marks of it [{land, sig}, ...] in the order of
// the lands, and the state it left, the canonical text of [[key, value], ...] in the order of the keys.
// THE LINE names the last KEEPERS.line copies, the newest first: [{at, hash, height, holders, marked, taken}, ...]: who holds a land by that state, who marked it, and
// the shelf's own second in which it was taken. A shelf is {copy, line, number}: the last copy, the line, and a number that grows with every copy taken and never goes down.
//
// WHOLE (readCopy). The block reads and is signed by its writer; the state is that of its digest, and the chain's records in it are of that block. Of the marks those count that
// are good, of a land that holds one by that state or of the writer; and the writer counts among those who marked it, with no other mark: it signed the block's hash, and so its state.
// No more marks are asked for: whoever closes a page still counts as awake for 90 blocks, and a writer that never marks would stop the World.
// TAKEN (judge). Not of a second the shelf's clock has not reached; at most KEEPERS.above blocks above the copy it goes on from, and no more blocks than seconds since it; and at
// the World's PACE: nobody writes more than KEEPERS.above above a copy before the shelf took the next one, nor faster than a block a second. So for the copy it goes on from and each
// one below that in the line, it lies no more blocks above (the copy before that one + KEEPERS.above) than seconds went by, by the shelf's clock, since that one was taken. Without it
// a World that paused had seconds to spare for several copies one on the other, put in one instant. Then
//   it follows      its state names the last copy, and it is higher;
//   it contests     its state names an earlier copy B of the line, not the last one; no more than KEEPERS.contest seconds went by, by the shelf's clock, since the copy that
//                   followed B was taken; and of the lands that held one at B more marked it than marked any copy after B. Of as many, the last one stays. The copies after B leave the line.
//                   By time, not by height: how high others put their copies meanwhile closes nothing. And nobody is undone for more than (KEEPERS.above + KEEPERS.contest) blocks: a
//                   side was at most KEEPERS.above above B when the copy after B was taken, and writes a block a second since;
//   the first       with nothing in the line: marked by the genesis's author.
// A copy that is in the line already changes nothing but the marks counted for it: those it brings are added; its state is not looked at, and may be null.
// Anything else is refused, and what the block alone shows before the state is read. Nothing a sender gives makes any of this throw.
//
// THE SHELF THAT RUNS THE BLOCKS (row 12c5a; blockchain/relay/): it is given no state. Whoever puts a copy says which copy B of the line its chain goes on from and gives the texts of the blocks after B; the shelf runs them from the
// state of B it made itself, and judges what came out by the same rules (judge). What that put says of itself is judged before a block is run (early): of a true one nothing is refused later that could have been then. A put that came in time to
// contest does not come too late by waiting for its turn (came). contestable names the copies whose states such a shelf keeps.
//
// ONE AT A TIME: shelfTakes works out the next shelf from the one it is given, and waits for signatures on the way. Whoever keeps the shelf calls it again only when the last
// call has answered, with the shelf that gave; of two calls side by side one copy would be lost, though both were told that theirs was taken.

import { hasFields, isRecord, parseCanon } from './canon.js';
import { isHash, isParticipant } from './crypto.js';
import { blockHash, blockSigText, readBlock } from './chain.js';
import { KKEY, holdersOf, markText, marksShape } from './keepers.js';
import { KEEPERS } from './limits.js';
import { StateStore } from './state-store.js';

export const EMPTY = Object.freeze({ copy: null, line: Object.freeze([]), number: 0 });

const whole = (x) => typeof x === 'number' && x % 1 === 0 && x >= 0 && x <= 9007199254740991;
const sorted = (list) => [...list].sort((a, b) => (a < b ? -1 : 1));
const lands = (x) => Array.isArray(x) && x.length <= KEEPERS.lands + 1 && x.every(isParticipant);

/** The marks beside a copy: none, or a list as a block carries it. */
const besides = (x) => (Array.isArray(x) && x.length === 0) || marksShape(x) === '';

/** What a shelf answers, {line, number, ...}, as this node may use it: {line, number}, or null when it is not one. */
export function readLine(x) {
  if (!isRecord(x) || !whole(x.number) || !Array.isArray(x.line) || x.line.length > KEEPERS.line) return null;
  for (const [i, e] of x.line.entries()) if (!hasFields(e, ['at', 'hash', 'height', 'holders', 'marked', 'taken']) || !whole(e.at) || !whole(e.taken) || !whole(e.height) || !isHash(e.hash) || !lands(e.holders) || !lands(e.marked) || (i > 0 && e.height >= x.line[i - 1].height)) return null;
  return { line: x.line, number: x.number };
}

/** Of the marks of the block `b` whose hash is `h`, those of `who` that are signed well, each land once. */
async function goodMarks(marks, b, h, who, { chain, crypto }) {
  const text = markText(chain, b.height, h), mine = marks.filter((m) => who.has(m.land)), good = await Promise.all(mine.map((m) => crypto.verify(m.land, m.sig, text)));
  return mine.filter((m, i) => good[i]).map(({ land, sig }) => ({ land, sig }));
}

/** Do the chain's records in the state `s` belong to the block `b`? {holders, names: the points of its chain it names} or null: whoever goes on from it reads them with no more questions. */
function records(s, b, P) {
  const read = (key) => { const t = s.get(key); return t === undefined ? null : parseCanon(t); }, now = read(KKEY.now), term = read(KKEY.term), mark = read(KKEY.mark), names = read(KKEY.line);
  if (!hasFields(now, ['at', 'by']) || now.at !== b.at || now.by !== b.author) return null;
  if (!hasFields(term, ['first', 'lot', 'seed']) || !whole(term.first) || term.first < 1 || term.first > b.height || !isHash(term.seed) || !lands(term.lot)) return null;
  if (!hasFields(mark, ['by', 'hash', 'height']) || mark.height !== b.height - KEEPERS.milestone || !isHash(mark.hash) || !lands(mark.by)) return null;
  if (!Array.isArray(names) || names.length !== Math.min(KEEPERS.line, b.height / KEEPERS.point) || !names.every((x, i) => Array.isArray(x) && x.length === 2 && x[0] === b.height - (i + 1) * KEEPERS.point && isHash(x[1]))) return null;
  return { holders: holdersOf(s, P.keepers), names };
}

/** The block of a copy, read and not checked: {block, hash}, or null when it does not read. */
function blockOf(text, on) { const r = readBlock(text, on.params.version); return r.bad ? null : { block: r.block, hash: blockHash(r.block) }; }

/**
 * A copy read: {ok: false, why} when it is not whole, else {ok: true, at, block: the block read, hash, height, holders, marked: who marked it, its writer among them, marks: the good ones, names, pairs, state: a StateStore, text: the block's}.
 * on: {chain: the genesis hash, crypto: {verify}, params: chainParams of the genesis}; read: blockOf its block, when that was done.
 */
export async function readCopy(copy, on, read = null) {
  const no = (why) => ({ ok: false, why });
  try {
    if (!isRecord(copy) || typeof copy.block !== 'string' || typeof copy.state !== 'string' || !besides(copy.marks)) return no('shape');
    const r = read ?? blockOf(copy.block, on);
    if (r === null) return no('block');
    const { block: b, hash: h } = r;
    if (b.height === 0 || b.height % KEEPERS.point !== 0) return no('point');
    if (!(await on.crypto.verify(b.author, b.sig, blockSigText(h)))) return no('signature');
    const pairs = parseCanon(copy.state);
    if (!Array.isArray(pairs) || !pairs.every((p, i) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string' && (i === 0 || pairs[i - 1][0] < p[0]))) return no('state');
    const state = StateStore.fromPairs(pairs);
    if (state.digest() !== b.state) return no('digest');
    const x = records(state, b, on.params);
    if (x === null) return no('records');
    const marks = await goodMarks(copy.marks, b, h, new Set([...x.holders, b.author]), on);
    return { ok: true, at: b.at, block: b, hash: h, height: b.height, holders: x.holders, marked: sorted(new Set([b.author, ...marks.map((m) => m.land)])), marks, names: x.names, pairs, state, text: copy.block };
  } catch { return no('unreadable'); }
}

/** Is a whole copy taken into the line (TAKEN, above)? c: {at, hash, height, holders, marked, names}; second: the shelf's; author: the genesis's; came: the second in which it was put. {why, line}: the line after it, or null when it is refused. */
export function judge(line, c, second, author, came = second) {
  const no = (why) => ({ line: null, why }), entry = { at: c.at, hash: c.hash, height: c.height, holders: c.holders, marked: c.marked, taken: second };
  if (c.at > second) return no('future');
  if (line.length === 0) return c.marked.includes(author) ? { line: [entry], why: 'first' } : no('author');
  const names = (e) => c.names.some(([height, h]) => height === e.height && h === e.hash), i = line.findIndex(names);
  if (i < 0) return no('names none');
  const from = line[i];
  if (c.height <= from.height) return no('not higher');
  if (c.height - from.height > c.at - from.at) return no('seconds');
  if (c.height - from.height > KEEPERS.above) return no('too high');
  for (let j = i; j + 1 < line.length; j++) if (c.height - (line[j + 1].height + KEEPERS.above) > second - line[j].taken) return no('too soon');
  if (i > 0) {
    if (came - line[i - 1].taken > KEEPERS.contest) return no('too late');
    const held = new Set(from.holders), count = (list) => list.filter((x) => held.has(x)).length;
    if (count(c.marked) <= Math.max(...line.slice(0, i).map((e) => count(e.marked)))) return no('fewer marks');
  }
  return { line: [entry, ...line.slice(i)].slice(0, KEEPERS.line), why: i === 0 ? 'follows' : 'contests' };
}

/** Why a copy whose blocks are given is refused before any of them is run, or ''. c: what the put says of it, {at, from: [height, hash] of the copy it goes on from (the genesis's when nothing is in the line), hash, height}; marked: its writer and the lands whose good marks came with it, in any order, each once or more. */
export function early(line, { at, from, hash, height }, marked, second, { chain, params }, came = second) {
  if (height === 0 || height % KEEPERS.point !== 0) return 'point';
  if (line.length === 0 && (from[0] !== 0 || from[1] !== chain)) return 'names none';
  if (height <= from[0]) return 'not higher';
  if (height - from[0] > KEEPERS.above) return 'too high';
  const j = judge(line, { at, hash, height, holders: [], marked: [...new Set(marked)], names: [from] }, second, params.author, came);
  return j.line === null ? j.why : '';
}

/** The copies of a line another may still go on from at the shelf's second `second`: the last one, and each whose place after it can still be contested. */
export const contestable = (line, second) => line.filter((e, i) => i === 0 || second - line[i - 1].taken <= KEEPERS.contest);

/** Why a copy of the block `b`, whose hash is `h`, is not taken whatever its state holds, or ''. */
async function refused(line, b, h, marks, second, on) {
  if (b.height === 0 || b.height % KEEPERS.point !== 0) return 'point';
  if (b.at > second) return 'future';
  if (line.length > 0) return b.height > line[0].height + KEEPERS.above ? 'too high' : '';
  return b.author === on.params.author || (await goodMarks(marks, b, h, new Set([on.params.author]), on)).length > 0 ? '' : 'author';
}

/** The shelf after `copy` was put on it at its own second `second`: {took, why, shelf}; the same shelf when nothing changed. on: as in readCopy. One call at a time (above). */
export async function shelfTakes(shelf, copy, second, on) {
  const no = (why) => ({ shelf, took: false, why });
  try {
    if (!isRecord(copy) || typeof copy.block !== 'string' || !besides(copy.marks)) return no('shape');
    const r = blockOf(copy.block, on);
    if (r === null) return no('block');
    const { block: b, hash: h } = r, i = shelf.line.findIndex((e) => e.hash === h);
    if (i >= 0) {
      const e = shelf.line[i], marks = await goodMarks(copy.marks.filter((m) => !e.marked.includes(m.land)), b, h, new Set([...e.holders, b.author]), on);
      if (marks.length === 0) return no('there already');
      const all = i === 0 && shelf.copy !== null ? { ...shelf.copy, marks: [...shelf.copy.marks, ...marks].sort((a, b) => (a.land < b.land ? -1 : 1)) } : shelf.copy;
      return { shelf: { ...shelf, copy: all, line: shelf.line.map((x) => (x === e ? { ...e, marked: sorted([...e.marked, ...marks.map((m) => m.land)]) } : x)) }, took: false, why: 'marks' };
    }
    const early = await refused(shelf.line, b, h, copy.marks, second, on);
    if (early !== '') return no(early);
    const c = await readCopy(copy, on, r);
    if (!c.ok) return no(c.why);
    const j = judge(shelf.line, c, second, on.params.author);
    if (j.line === null) return no(j.why);
    return { shelf: { copy: { block: copy.block, marks: c.marks, state: copy.state }, line: j.line, number: shelf.number + 1 }, took: true, why: j.why };
  } catch { return no('unreadable'); }
}
