// No false state gets onto the relay's shelf (blockchain/CONTRACT.md, "Row 12c5a"): each case of "What it does not close" (row 12c2) that needs one, played on the shelf that only counts marks, which takes it, and on the relay's, which runs the blocks and
// refuses it; and the false copies of keepers-holes and keepers-gang, all refused there. In simulated time and on threads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';

const on = (file, jobs) => runJobs(new URL(file, import.meta.url), jobs, { threads: 4 });
/** Each case on both shelves: [on the one that counts, on the relay's]. */
const both = async (t, cases) => { const r = await on('./shelf-false.mjs', cases.flatMap((x) => ['counts', 'runs'].map((shelf) => ({ ...x, shelf })))); return cases.map((x, i) => { const pair = [r[2 * i], r[2 * i + 1]]; t.diagnostic(JSON.stringify([x, pair.map(({ why, refusal, false: lost }) => [why, refusal, lost])])); return pair; }); };
const REFUSED = { order: 'order', receipt: 'receipt', state: 'state digest' };
/** The shelf that counts took it and every land went to it; the relay's refused it at the block with the lie, and no land was moved or lost its place. */
function holds(what, [counts, runs], refusal) {
  assert.equal(counts.why, 'follows', what); assert.ok(counts.moved > 0 && counts.false.every((x) => x), what);
  assert.deepEqual([runs.why, runs.refusal, runs.line, runs.moved], ['false', refusal, false, 0], what); assert.ok(runs.holds.every((x) => x) && runs.one, what); assert.deepEqual(runs.wrong, [], what);
}

test('at night, when all have closed their pages, by one key without a land and by twenty that vouch for it: another state, an order that ended otherwise, a land given up in another\'s name', { timeout: 100000 }, async (t) => {
  const cases = [{ keys: 1, lie: 'state' }, { keys: 1, lie: 'receipt' }, { keys: 1, lie: 'order' }, { keys: 20, lie: 'state' }].map((x) => ({ name: 'night', ...x }));
  for (const [i, r] of (await both(t, cases)).entries()) { holds(JSON.stringify([cases[i], r]), r, REFUSED[cases[i].lie]); if (cases[i].lie === 'state') assert.ok(r[0].holds.every((x) => !x)); }
});
test('in the second in which a relay that was away for all is back, before anybody lives again', { timeout: 100000 }, async (t) => {
  const cases = ['state', 'receipt', 'order'].map((lie) => ({ lie, name: 'outage' })); for (const [i, r] of (await both(t, cases)).entries()) holds(JSON.stringify([cases[i], r]), r, REFUSED[cases[i].lie]);
});
test('on the copy of others, while the one land that is there was cut off and does not hold it', { timeout: 100000 }, async (t) => {
  const cases = ['state', 'order'].map((lie) => ({ lie, name: 'cut' })); for (const [i, r] of (await both(t, cases)).entries()) holds(JSON.stringify([cases[i], r]), r, 'turn');
});
test('in the term of a land that writes as slowly as nobody takes over from, two minutes behind, beside three and five honest ones', { timeout: 100000 }, async (t) => {
  const cases = [{ lie: 'state', n: 4 }, { lie: 'receipt', n: 4 }, { lie: 'state', n: 6 }].map((x) => ({ name: 'slow', ...x })); for (const [i, r] of (await both(t, cases)).entries()) holds(JSON.stringify([cases[i], r]), r, REFUSED[cases[i].lie]);
});
test('the false copies of keepers-holes and keepers-gang, made up whole: none is taken, nobody moves, nobody\'s clock is called wrong, nothing is lost', { timeout: 100000 }, async (t) => {
  const jobs = [{ name: 'slowLiar' }, { name: 'closed', none: true }, { name: 'closed', none: false }, { name: 'opened' }, { copies: 2, n: 3, name: 'stacked', up: 120 }, { copies: 8, n: 5, name: 'stacked', up: 60 }, { name: 'votes' }, { n: 4, name: 'slowTerm' }, { name: 'alone' }, { name: 'outageLiar' }], r = await on('./keepers-holes.mjs', jobs);
  for (const [i, x] of r.entries()) {
    const what = JSON.stringify([jobs[i], x]); assert.deepEqual([x.wrong, x.one], [[], true], what); assert.ok(!x.why.includes('contests'), what); assert.ok(!(x.open ?? false) && [x.missed ?? 0].flat().every((n) => n === 0) && [x.clock ?? 0].flat().every((n) => n === 0), what);
    if (x.lies) assert.ok(x.lies.length >= 8 && x.lies.every((w) => ['blocks', 'wait', 'waits'].includes(w)), x.lies.join()); if (typeof x.said === 'string') assert.equal(x.said, 'blocks', what); if (x.false) assert.deepEqual(x.false, [false, false, false], what);
  }
  const alone = r[8]; assert.equal(alone.text ?? '', '', 'whoever comes back alone finds its World'); assert.ok(r[6].grew >= 170 && (r[6].took ?? 0) === 0);
  const keys = [1, 5, 20].map((k) => ({ keys: k, names: k === 5, shelf: 'runs', stay: 2 })); for (const [i, x] of (await on('./keepers-gang.mjs', keys)).entries()) { assert.deepEqual([x.faults, x.missed, x.took, x.gone], [[], 0, 0, 0], JSON.stringify([keys[i], x])); assert.ok(x.height >= 290); }
});
