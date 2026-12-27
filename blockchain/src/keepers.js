// Who writes the blocks (blockchain/CONTRACT.md, "Row 12c2"; chain version 9): the turns of the lands that are awake, the
// second a block says, and the marks lands put on milestones. Plain ES module, the same in Node and in a browser;
// deterministic (no clock, no chance): everything here is worked out from the state the last block left and from the block.
//
// WHO HOLDS A LAND. The genesis names the beginning of the keys that say so (`keepers`; what follows it is the
// participant). They are read in key order, KEEPERS.lands of them at most: a key without a land costs nobody anything.
//
// THE TURNS. A term is KEEPERS.term blocks. Its first block fixes the lot: the lands that signed an order in the last
// KEEPERS.awake blocks, and its writer, in the order of SHA-256(seed, land), the seed being the hash of the block before.
// What a land must see between the last block's second and its own (waitOf):
//   the writer of the term                                  1 s: any second after the last block's
//   when the term is over, or its writer holds no land      the first in line 1 s, the others 3 s and one more for each before them
//   while it is not                                         every other land 3 s and one more for each before it
// The line: the lot, the writer whose term is over, then the lands outside the lot by the same draw. Whoever writes out of
// its term begins a new one. The first block is the genesis's author's alone. From the second on, while nobody holds a land that
// author writes, and after 10 s of silence anyone.
//   When every land's place has passed and KEEPERS.nobody seconds more, all who hold one are away: then the genesis's author may
// write, and KEEPERS.nobody later anybody. Without it nobody could claim a land until one of them came back. They stand for no
// land (branches.js), so what they write loses to a branch with one land in it; and any land that comes back writes at once.
//   The writer whose term is over comes after the lot and before the lands outside it: those have signed nothing for a
// minute and a half, most of them have nobody there, and a player alone in a World of 24 lands would otherwise stand still
// for 26 s at the end of every minute. The lot looks back over more than a term (90 blocks, not 30): a writer that left
// everybody's orders out of its 60 blocks would otherwise be alone in the lot of the next term, and write every second one.
//
// MILESTONES AND MARKS. Every KEEPERS.milestone-th block is one. A land that holds it signs markText: its height and hash. The
// blocks of the next KEEPERS.milestone carry the marks heard, `marks`: [{land, sig}, ...] in the order of the lands, each
// land once a milestone. A mark is of one block, so it counts on no other branch.
//
// THE CHAIN'S RECORDS (under "~", hidden from every program):
//   ~keep/now    {at, by}               the last block's second and writer
//   ~keep/term   {first, lot, seed}     the term it is of: its first height, the lot in its order, what drew it
//   ~keep/mark   {by, hash, height}     the last milestone, and the lands whose marks blocks hold
//   ~keep/line   [[height, hash], ...]  the last KEEPERS.line blocks of this chain at a multiple of KEEPERS.point (the genesis is one), the newest first. The block after each
//                                       writes it, so the state of such a block names those before it: whoever reads a copy of the World sees which copies it goes on from (shelf.js)
//
// (the state cannot hold the hash of the block it is the state of: a milestone enters the record in the block after it)

import { canon, parseCanon, hasFields } from './canon.js';
import { hash, isParticipant, isSignature } from './crypto.js';
import { KEEPERS } from './limits.js';
import { AKEY } from './rules.js';

export const KKEY = Object.freeze({ now: '~keep/now', term: '~keep/term', mark: '~keep/mark', line: '~keep/line' });
const MARK_HEAD = 'erafaber-chain-mark:v1\n';
const LOT_HEAD = 'erafaber-chain-lot:v1\n';
const HEX64 = /^[0-9a-f]{64}$/;
const read = (store, key) => { const t = store.get(key); return t === undefined ? null : parseCanon(t); };

/** The text a land signs to mark the milestone `height` whose hash is `h`, on the chain `chain` (its genesis hash). */
export const markText = (chain, height, h) => MARK_HEAD + chain + '\n' + height + '\n' + h;

/** The participants who hold a land, in key order: at most KEEPERS.lands (a register that holds more counts its first ones). */
export function holdersOf(store, prefix) {
  const out = [];
  for (const k of store.scan(prefix, null, KEEPERS.lands)) { const who = k.slice(prefix.length); if (HEX64.test(who)) out.push(who); }
  return out;
}

/** Lands in the order of a draw: by SHA-256 of the seed and the land (two lands never draw the same). */
export function drawn(lands, seed) {
  return lands.map((land) => [hash(LOT_HEAD + seed + '\n' + land), land]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1)).map((x) => x[1]);
}

/** The holders that signed an order in the KEEPERS.awake blocks before block `height` (rules.js: the block of a participant's last order). */
export function awakeAt(store, holders, height) {
  return holders.filter((who) => { const a = read(store, AKEY.act(who)); return a !== null && a.last >= height - KEEPERS.awake; });
}

/** The points of its own chain a state names (~keep/line, above): [[height, hash], ...], the newest first. */
export const pointsOf = (store) => read(store, KKEY.line) ?? [];

/** What the state says of the turns after its last block: {at, by, first, lot, seed}; before the first block, null. */
export function turnsOf(store) {
  const now = read(store, KKEY.now);
  return now === null ? null : { ...now, ...read(store, KKEY.term) };
}

/** Is the term of `turns` over at block `height`? Also when its writer holds no land any more. */
const over = (turns, holders, height) => turns === null || height - turns.first >= KEEPERS.term || !holders.includes(turns.by);

/** Everybody but the writer of a term that goes on, in the order in which they may write block `height`. */
export function lineOf(turns, holders, height) {
  if (turns === null) return [...holders];
  const lot = turns.lot.filter((x) => x !== turns.by && holders.includes(x)), last = over(turns, holders, height) && holders.includes(turns.by) ? [turns.by] : [];
  return [...lot, ...last, ...drawn(holders.filter((x) => x !== turns.by && !turns.lot.includes(x)), turns.seed)];
}

/**
 * The seconds that must lie between the last block's second and that of block `height` for `who` to write it (Infinity: never). turns: turnsOf the state before; holders: who holds a land there; author: the genesis's.
 */
export function waitOf(turns, holders, height, who, author) {
  if (turns === null) return who === author ? 1 : Infinity;
  if (holders.length === 0) return who === author ? 1 : KEEPERS.nobody;
  if (!holders.includes(who)) return KEEPERS.silence + holders.length + (who === author ? 1 : 2) * KEEPERS.nobody;
  const ended = over(turns, holders, height);
  if (!ended && who === turns.by) return 1;
  const place = lineOf(turns, holders, height).indexOf(who);
  return ended && place === 0 ? 1 : KEEPERS.silence + place;
}

/** The milestone whose marks block `height` may carry, as the state before it and its previous hash say: {by, hash, height}, or null. */
export function milestoneOf(store, height, prev) {
  if (height <= KEEPERS.milestone) return null;
  return (height - 1) % KEEPERS.milestone === 0 ? { by: [], hash: prev, height: height - 1 } : read(store, KKEY.mark);
}

/** Is x a list of marks a block may carry (not whose they are, nor their signatures)? '' when it is, else why not. */
export function marksShape(x) {
  if (!Array.isArray(x) || x.length < 1 || x.length > KEEPERS.lands) return 'marks are a list of 1 to ' + KEEPERS.lands;
  for (let i = 0; i < x.length; i++) {
    if (!hasFields(x[i], ['land', 'sig']) || !isParticipant(x[i].land) || !isSignature(x[i].sig)) return 'a mark is {land, sig}';
    if (i > 0 && !(x[i - 1].land < x[i].land)) return 'marks are in the order of their lands, each land once';
  }
  return '';
}

/**
 * Block {height, prev, author, at, marks} against the turns, on the state before it: {why, text, ...} when it may not be; else
 * {wait, writes, milestone, term}: what its writer had to wait, the chain's records after it (applied at its start, before
 * anything runs), the milestone its marks are of (their signatures are the caller's to check: they take time).
 */
export function openTurn(store, P, holders, { height, prev, author, at, marks }) {
  const turns = turnsOf(store), last = turns === null ? 0 : turns.at;
  if (at <= last) return { why: 'second', text: 'a block\'s second comes after the last block\'s', expected: last + 1, got: at };
  const wait = waitOf(turns, holders, height, author, P.author);
  if (wait === Infinity) return { why: 'turn', text: 'the first block is the genesis\'s author\'s', expected: P.author, got: author };
  if (at - last < wait) return { why: 'turn', text: 'it is not the turn of the writer: it may write ' + wait + ' s after the last block', expected: last + wait, got: at };
  const milestone = milestoneOf(store, height, prev), writes = [[KKEY.now, canon({ at, by: author })]];
  if (marks !== undefined) {
    if (milestone === null) return { why: 'marks', text: 'there is no milestone yet' };
    for (const m of marks) {
      if (!holders.includes(m.land)) return { why: 'marks', text: 'a mark of someone who holds no land', got: m.land };
      if (milestone.by.includes(m.land)) return { why: 'marks', text: 'a land marks a milestone once', got: m.land };
    }
  }
  if (milestone !== null && (marks !== undefined || height - 1 === milestone.height)) {
    const by = marks === undefined ? milestone.by : [...milestone.by, ...marks.map((m) => m.land)].sort((a, b) => (a < b ? -1 : 1));
    writes.push([KKEY.mark, canon({ ...milestone, by })]);
  }
  if ((height - 1) % KEEPERS.point === 0) writes.push([KKEY.line, canon([[height - 1, prev], ...pointsOf(store)].slice(0, KEEPERS.line))]);
  let term = turns === null ? null : { first: turns.first, lot: turns.lot, seed: turns.seed };
  // a term begins with whoever writes out of the last one (also the writer of one that is over, drawn again)
  if (turns === null || author !== turns.by || height - turns.first >= KEEPERS.term || (holders.length > 0 && turns.lot.length === 0)) {
    const lot = awakeAt(store, holders, height);
    if (holders.includes(author) && !lot.includes(author)) lot.push(author);
    term = { first: height, lot: drawn(lot, prev), seed: prev };
    writes.push([KKEY.term, canon(term)]);
  }
  return { milestone, term, wait, writes };
}
