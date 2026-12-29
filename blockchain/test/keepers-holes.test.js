// What stopped the World, parted it or undid too much of it under an earlier rule, and holds now (blockchain/CONTRACT.md, "Row 12c2"), with the real driver in simulated time and on threads (keepers-holes.mjs): in every case the
// The false copies here (`counts`) are given to the shelf that only counts marks, which a World in one tab still has, and whose rules the other judges by too; the same lives on the relay's shelf, which runs the blocks and takes none of them: shelf-false.test.js. All else is on that one.
// guard (keepers-sim.js) looks each second whether all are on one chain within two minutes, lose 240 blocks at most, write no more than 120 above the last copy they read, and never stop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';

const counts = (jobs) => jobs.map((x) => ({ ...x, shelf: 'counts' }));
const run = async (t, ...jobs) => { const r = await runJobs(new URL('./keepers-holes.mjs', import.meta.url), jobs, { threads: 4 }); for (const [i, x] of r.entries()) { const what = JSON.stringify([jobs[i], x]); t.diagnostic(JSON.stringify({ ...jobs[i], heads: x.heads[0], worst: x.worst })); assert.deepEqual([x.wrong, x.one], [[], true], what); } return r; };

test('pages that close and open: one plays on, one closes, one looks in; five of six gone at once; an evening alone; two who alternate; all the holders gone and a visitor who claims: the World goes on, a block a second while a land is there', { timeout: 100000 }, async (t) => {
  const [closings, most, evening, gap, over, visitor] = await run(t, { name: 'closings' }, { name: 'mostClose' }, { name: 'evening' }, { gap: true, name: 'alternate' }, { gap: false, name: 'alternate' }, { name: 'visitor' });
  assert.ok(closings.heads[0] >= 860 && closings.worst.lost === 0 && most.heads[0] >= 860 && most.worst.lost === 0); for (const x of [closings, most]) assert.ok(x.line[0] >= 840, x.line.join());
  // what the last one there wrote after the last copy is all that can be lost
  assert.ok(evening.worst.lost <= 70 && evening.heads[0] >= 2250); assert.ok(gap.worst.lost <= 70 && over.worst.lost === 0 && over.heads[0] >= 1780, JSON.stringify([gap.worst, over.worst])); assert.ok(visitor.holds);
});
test('the relay away, for three lands and back for one after the other, for all for five minutes, the link and the shelf by turns, the link alone for twenty minutes: nobody swaps chains over and over, nobody loses more than the last two minutes at a time', { timeout: 100000 }, async (t) => {
  const [swapping, branches, most, outage, one, two] = await run(t, { name: 'swapping' }, { name: 'branches' }, { name: 'most' }, { name: 'outage' }, { a: 1, b: 1, name: 'linkOnly' }, { a: 2, b: 3, name: 'linkOnly' });
  assert.ok(Math.max(...swapping.moved) <= 2, swapping.moved.join()); for (const x of [swapping, branches, most, outage, one, two]) assert.ok(x.worst.lost <= 125, JSON.stringify(x.worst));
  for (const o of outage.offline) assert.deepEqual(o, [false, true]); assert.ok(outage.heads[0] >= 950);
  // with the link alone cut one side plays on and is undone about every two minutes; the other never
  assert.deepEqual([one.missed.filter((n) => n === 0).length, two.missed.slice(2)], [1, [0, 0, 0]]); assert.ok(Math.max(...one.missed) >= 6 && Math.max(...one.missed) <= 14, one.missed.join());
});
test('the shelf itself: slow and losing answers after it took the copy, an old line half of the time, a true copy put again with a mark that came later, a land that never marks: nothing is undone', { timeout: 100000 }, async (t) => {
  const [lossy, old, again, noMark] = await run(t, { name: 'lossy' }, { name: 'old' }, { name: 'again' }, { name: 'noMark' });
  assert.deepEqual([lossy.worst.lost, old.worst.lost, noMark.worst.lost], [0, 0, 0]); assert.ok(lossy.heads[0] >= 950 && old.heads[0] >= 870 && noMark.heads[0] >= 870); assert.deepEqual([again.said, again.same], ['there already', true]); assert.ok(again.worst.lost <= 20);
});
test('false copies of a key without a land, one each time there can be, for five minutes; one just when two of four closed; one while a page opens: gone within two minutes, nobody who lives is moved, who opened its page comes back', { timeout: 100000 }, async (t) => {
  const [slow, same, own, opened] = await run(t, ...counts([{ name: 'slowLiar' }, { name: 'closed', none: true }, { name: 'closed', none: false }, { name: 'opened' }]));
  assert.ok(slow.lies.filter((w) => w === 'follows').length >= 3, slow.lies.join()); assert.deepEqual([slow.gone, slow.missed, slow.worst.lost, slow.open], [true, 0, 0, false]); assert.ok(slow.heads[0] >= 680);
  for (const x of [same, own]) { assert.deepEqual([x.said, x.missed, x.worst.lost], ['follows', 0, 0]); assert.ok(x.gone > 0 && x.gone <= 120, String(x.gone)); }
  assert.ok(opened.took); assert.deepEqual(opened.missed, [0, 0, 2]); assert.ok(opened.back - opened.gone <= 120, opened.back + ' ' + opened.gone);
});
test('after the World paused for ten minutes, false copies one on the other in one instant, by a key without a land: the first is contested, none moves a land that lives; and keys that name themselves holders in false copies and sign blocks of a thousand seconds ahead: no land takes its clock for wrong, the World keeps its pace', { timeout: 100000 }, async (t) => {
  const [two, eight, many, votes] = await run(t, ...counts([{ copies: 2, n: 3, name: 'stacked', up: 120 }, { copies: 8, n: 5, name: 'stacked', up: 60 }, { copies: 4, n: 1, name: 'stacked', up: 120 }, { name: 'votes' }]));
  for (const x of [two, eight, many]) { assert.deepEqual([x.holds, x.missed, x.open, x.worst.lost], [true, 0, false, 0], JSON.stringify(x)); assert.equal(x.said[0], 'follows'); assert.equal(x.said.at(-1), 'too soon'); assert.ok(x.why.includes('contests') && x.heads[0] >= 670); }
  assert.ok(votes.took >= 3); assert.deepEqual(votes.clock, [0, 0, 0]); assert.ok(votes.grew >= 170, String(votes.grew)); assert.equal(votes.worst.lost, 0);
});
test('one land writes a term as slowly as nobody takes over from, the chain\'s seconds two minutes behind, and closes its page: nobody takes its own clock for wrong, the World goes on at a block a second at once, and a false copy put then is contested', { timeout: 100000 }, async (t) => {
  for (const x of await run(t, ...counts([{ n: 4, name: 'slowTerm' }, { n: 6, name: 'slowTerm' }]))) { assert.ok(x.end.late >= 90, JSON.stringify(x.end)); assert.ok(x.clock.every((k) => k === 0), x.clock.join()); assert.ok(x.grew >= 110, String(x.grew)); assert.deepEqual([x.said, x.holds, x.missed, x.why.includes('contests')], ['follows', true, 0, true]); }
});
test('copies nobody marked: a stranger who writes at night and never marks a block or puts a copy does not stop another, whose claim enters an hour later; and the founder whose shelf went away just after the beginning, its page opened again, goes on from a first copy of block 120', { timeout: 100000 }, async (t) => {
  const [night, begun] = await run(t, { name: 'unmarked' }, { name: 'begun' });
  assert.ok(night.by.length >= 2 && night.by.slice(0, 2).every((x) => x), night.by.join()); assert.ok(night.at[0] > 140 && night.at[1] >= 120, night.at.join()); assert.ok(night.claimed);
  assert.deepEqual([begun.why[0], begun.line.at(-1)], ['first', 120]); assert.ok(begun.heads[0] >= 440, begun.heads.join());
});
test('a land that lies feeds one that comes back a branch of its own, a block at a time, unasked or as answers, just in time or at once: it is back within the 20 s that way may take, the listening and what the shelf takes', { timeout: 100000 }, async (t) => {
  const jobs = ['nothing', 'unasked', 'asked', 'prompt'].map((how) => ({ how, name: 'fed' })), r = await runJobs(new URL('./keepers-holes.mjs', import.meta.url), jobs, { threads: 4 }); t.diagnostic(JSON.stringify(r));
  for (const [i, x] of r.entries()) { assert.deepEqual([x.moved, x.one], [1, true], JSON.stringify([jobs[i], x])); assert.ok(x.live !== null && x.live <= (i < 2 ? 20 : 40), JSON.stringify([jobs[i], x])); }
});
test('what the rules do not close where nobody runs the blocks, as the contract says it: with nobody there, or just after the relay was away for all, any key puts what it likes and whoever comes takes it, and is told who vouches; a shelf that was emptied: all stop and say so', { timeout: 100000 }, async (t) => {
  const [alone, outage, emptied] = await run(t, ...counts([{ name: 'alone' }, { name: 'outageLiar' }, { name: 'emptied' }]));
  assert.deepEqual([alone.said, alone.open, alone.gone], ['follows', true, true]); assert.match(alone.text, /1 player vouches for it.*Your land is not in it any more: you may claim one again/);
  assert.deepEqual([outage.said, outage.open, outage.false], ['follows', true, [true, true, true]]);
  assert.deepEqual(emptied.line, []); for (const x of emptied.told) assert.match(x, /holds no copy of it: this computer waits until it holds one again/); assert.ok(Math.max(...emptied.heads) <= 300);
});
test('a land given up while its page was closed for more than an hour: it is told so, and claims again', { timeout: 100000 }, async (t) => { const [x] = await run(t, { name: 'given' }); assert.deepEqual([x.gone, x.holders], [true, [1, 2]]); assert.match(x.text, /did not run the last 1 hour|did not run the last 6\d minutes/); assert.match(x.text, /you may claim one again/); });
