// Two branches of one chain (blockchain/CONTRACT.md, "Row 12c2"; chain version 9): which of them a node goes to, worked out
// from what is in them alone, so that every node that holds both chooses the same; and what can be said of a branch before a
// block of it is run. Plain ES module, the same in Node and in a browser; deterministic.
//
// FIRST THE LINE (bound), the last copies of the World as the shelf names them (shelf.js), before all that follows:
//   a. a branch that does not hold the newest copy that lies KEEPERS.depth blocks or more below the last one is out: nobody goes back
//      behind it, however many lands stand elsewhere;
//   b. nobody leaves a chain that holds the last copy for a branch that does not;
//   c. a node on its way to a copy goes to the branch that holds it.
// WHICH ONE (weigh), when the line leaves it open, from the last block both hold (the fork):
//   1. a block ahead of the clock is not there yet (readBranch leaves it out: the only thing a clock decides, and only for now);
//   2. the branch with more lands, of those that held one at the fork, that wrote a block or marked a milestone in it since. Only
//      a milestone after the fork counts: the marks of an earlier one are of a block both hold, and anybody can copy them.
//      A mark counts whether a block carries it or a node heard it (`heard`; whoever gives its blocks gives the marks it knows
//      with them): a writer that left the marks out of its blocks could otherwise have its own public blocks undone by a
//      branch it kept secret, for as long as it and its friends write one term after another;
//   3. the one with more blocks; when their ends lie within KEEPERS.close seconds of each other, counted up to the last second
//      both reach (one may only have been heard later);
//   4. the first block of each: whose writer came first in the turns (it had less to wait), then the earlier second, then the
//      lower hash.
// Orders count for nothing: anybody can copy everybody's orders into a branch of its own.
//
// WHAT IS READ BEFORE RUNNING (readBranch): shape, height, the hash of the block before, the second, that no block is one that
// failed when it was run, the turn of the first block (its lot is known); then, only when it would win by what it says, the
// signatures (proven). What needs the state (whether a later writer had the turn, whether a mark's land holds one) is found when it is
// run, before anything of that block runs, and nothing of a branch counts until all of it ran.
//
// WHICH SIGNATURES, AND HOW MANY. Anybody can send a branch, so what decides is looked at first, and the first signature that is
// not good ends it: the block that carries it and all after it are gone, and of marks that came beside the blocks all the rest.
//   1. of each land that held one at the fork, the first block it wrote or the first mark of it that counts: at most one check a land;
//   2. when it still wins, the writers of the other blocks: one check a block;
//   3. when it still wins, the marks that came beside the blocks and are in none of them, of the last KEEPERS.marks milestones: they are to be known, and decide nothing.
// A mark in a block that decides nothing (of somebody who held no land, of a land that stands already, of a milestone before the fork) is
// not looked at here: when the block is run, a mark of somebody who may not mark is refused before any signature.
//   So a branch that loses costs at most 2 checks a land and 1 a block, and 2 more for what is false, whatever a stranger sends: signatures of its own keys are never looked at, and
// a false name of a land is the last thing looked at. Only lands that did sign it can make it cost KEEPERS.marks checks each more.
// Measured: 1,235 blocks of 64 Mi characters with 253 good marks of a stranger's own keys each, 1 check (0.06 ms); what is left is to read them, 45 ns a character.

import { KEEPERS } from './limits.js';
import { readBlock, blockHash, blockSigText } from './chain.js';
import { markText, waitOf } from './keepers.js';

/** The height of the milestone whose marks a block of height h may carry (0: none). */
export const milestoneBefore = (h) => KEEPERS.milestone * Math.floor((h - 1) / KEEPERS.milestone);

/** What a branch is weighed by, of each block: {at, author, hash, height, marks: the lands whose marks it carries, wait: what its writer had to wait}. */
export const factOf = (b, h, wait) => ({ at: b.at, author: b.author, hash: h, height: b.height, marks: b.marks === undefined ? null : b.marks.map((m) => m.land), wait });

/** The lands, of `holders` (who held one at the fork), that wrote a block of `list` or marked a milestone after the fork. heard: lands whose marks of milestones of `list` are known besides. */
export function standing(list, fork, holders, heard = []) {
  const held = new Set(holders), out = new Set(heard.filter((x) => held.has(x)));
  for (const f of list) {
    if (held.has(f.author)) out.add(f.author);
    if (f.marks !== null && milestoneBefore(f.height) > fork) for (const land of f.marks) if (held.has(land)) out.add(land);
  }
  return out;
}

/**
 * What the line says of two branches (FIRST THE LINE, above): 'stays' (theirs is not to be gone to), 'goes' (it is, whatever weigh says) or ''. line: [{hash, height}, ...], the newest first; to: the
 * copy this node is on its way to, or null; ours, theirs: height -> the hash of that branch's block there, or undefined.
 */
export function bound(line, to, ours, theirs) {
  const holds = (at, e) => at(e.height) === e.hash;
  if (line.length === 0) return '';
  const last = line[0], pin = line.find((e) => e.height <= last.height - KEEPERS.depth);
  if (pin !== undefined && !holds(theirs, pin)) return 'stays';
  if ((pin !== undefined && !holds(ours, pin)) || (to !== null && holds(theirs, to))) return 'goes';
  return holds(ours, last) && !holds(theirs, last) ? 'stays' : '';
}

/**
 * Does the branch `theirs` win over `ours`? Both are lists of factOf, from the block after the fork on, in order. fork: the height
 * of the last block both hold; holders: who held a land there; heard: [ours, theirs], the lands whose marks of milestones after the fork are known. {theirs: true | false, by: the rule that decided, lands: [ours, theirs], blocks: [ours, theirs]}.
 */
export function weigh(ours, theirs, fork, holders, heard = [[], []]) {
  const say = (yes, by, lands = [0, 0], blocks = [ours.length, theirs.length]) => ({ theirs: yes, by, lands, blocks });
  if (theirs.length === 0) return say(false, 'nothing');
  if (ours.length === 0) return say(true, 'goes on');
  const lands = [standing(ours, fork, holders, heard[0]).size, standing(theirs, fork, holders, heard[1]).size];
  if (lands[0] !== lands[1]) return say(lands[1] > lands[0], 'lands', lands);
  const a = ours[ours.length - 1].at, b = theirs[theirs.length - 1].at, to = Math.abs(a - b) <= KEEPERS.close ? Math.min(a, b) : Math.max(a, b);
  const upTo = (list) => { let n = 0; for (const f of list) if (f.at <= to) n++; return n; }, blocks = [upTo(ours), upTo(theirs)];
  if (blocks[0] !== blocks[1]) return say(blocks[1] > blocks[0], 'blocks', lands, blocks);
  const x = ours[0], y = theirs[0];
  if (x.wait !== y.wait) return say(y.wait < x.wait, 'turn', lands, blocks);
  if (x.at !== y.at) return say(y.at < x.at, 'second', lands, blocks);
  return say(y.hash < x.hash, 'hash', lands, blocks);
}

/**
 * The part of a branch that holds together, read and not run. texts: its blocks in order, the first one after `base`: {at, hash, height,
 * holders, turns} of the fork; P: chainParams; to: the last second taken (null: any); failed(hash): did that block fail when
 * it was run. {blocks: [{block, fact, text}], why: '' or why it ends before the last text, later: it ends for the clock alone}.
 */
export function readBranch(texts, base, P, to, failed) {
  const blocks = [];
  let last = base;
  const end = (why, later = false) => ({ blocks, later, why });
  for (const text of texts) {
    const r = readBlock(text, P.version);
    if (r.bad) return end(r.bad);
    const b = r.block, height = last.height + 1;
    if (b.height !== height || b.prev !== last.hash) return end('a block that does not follow the one before');
    if (b.at <= last.at) return end('a second that does not come after the last block\'s');
    if (to !== null && b.at > to) return end('a block ahead of the clock', true);
    const h = blockHash(b);
    if (failed(h)) return end('a block that failed when it was run');
    let wait = 1;
    if (height === base.height + 1) {
      wait = waitOf(base.turns, base.holders, height, b.author, P.author);
      if (b.at - last.at < wait) return end('a block out of turn');
    }
    last = { at: b.at, hash: h, height };
    blocks.push({ block: b, fact: factOf(b, h, wait), text });
  }
  return end('');
}

/**
 * Does the branch win by what is signed in it (WHICH SIGNATURES, above)? blocks: readBranch's; said: the marks that came beside them, [{land, sig, height, hash: its block's of that height}], each land once
 * a milestone, of holders; ours, fork, holders: as in weigh; heard: the lands whose marks after the fork are known on our side; chain: the genesis hash.
 * {r: what weigh says at the end, blocks: those that hold, marks: those of `said` that were found good, bad: was a block left out for a signature}.
 */
export async function proven({ blocks, chain, crypto, fork, heard, holders, ours, said }) {
  const held = new Set(holders), byWriter = (x) => crypto.verify(x.block.author, x.block.sig, blockSigText(x.fact.hash)), byLand = (land, sig, m, h) => crypto.verify(land, sig, markText(chain, m, h));
  let list = blocks, marks = [], left = [...said].sort((a, b) => a.height - b.height || (a.land < b.land ? -1 : 1));
  const facts = () => list.map((x) => x.fact), end = () => fork + list.length, judge = (lands) => weigh(ours, facts(), fork, holders, [heard, lands]);
  const out = (r) => ({ bad: list.length < blocks.length, blocks: list, marks, r });
  /** Is this mark good? After one that is not, no other is looked at. */
  const good = async (k) => { if (await byLand(k.land, k.sig, k.height, k.hash)) { marks.push(k); return true; } left = []; return false; };
  /** The lands that stand by a mark beside the blocks alone. */
  const beside = async () => {
    marks = marks.filter((k) => k.height <= end());
    const stands = standing(facts(), fork, holders, marks.map((k) => k.land));
    for (const k of left) if (k.height <= end() && !stands.has(k.land)) { if (!(await good(k))) break; stands.add(k.land); }
    return marks.map((k) => k.land);
  };
  let r = judge(left.map((k) => k.land));
  if (!r.theirs) return out(r);
  const seen = new Set(), signed = new Set();
  /** Does what block i is the first to say of lands hold? */
  const first = async (i) => {
    const { block: b } = blocks[i], m = milestoneBefore(b.height);
    if (held.has(b.author) && !seen.has(b.author)) { seen.add(b.author); signed.add(i); if (!(await byWriter(blocks[i]))) return false; }
    if (b.marks !== undefined && m > fork) for (const x of b.marks) if (held.has(x.land) && !seen.has(x.land)) { seen.add(x.land); if (!(await byLand(x.land, x.sig, m, blocks[m - fork - 1].fact.hash))) return false; }
    return true;
  };
  for (let i = 0; i < blocks.length && seen.size < held.size; i++) if (!(await first(i))) { list = blocks.slice(0, i); break; }
  r = judge(await beside());
  for (let i = 0; i < list.length && r.theirs; i++) if (!signed.has(i) && !(await byWriter(list[i]))) { list = list.slice(0, i); r = judge(await beside()); }
  if (!r.theirs) return out(r);
  const known = new Set(marks.map((k) => k.height + k.land));
  for (const x of list) if (x.block.marks !== undefined) for (const k of x.block.marks) known.add(milestoneBefore(x.block.height) + k.land);
  for (const k of left) if (k.height <= end() && k.height > end() - KEEPERS.marks * KEEPERS.milestone && !known.has(k.height + k.land) && !(await good(k))) break;
  return out(r);
}
