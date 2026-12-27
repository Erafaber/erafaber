// A few random lives of a World (keepers-random.mjs: falls, comings back, cuts, noise, wrong clocks, the shelf away, slow, forgetful or behind, one or two that lie, false copies) on every run of the suite; thousands of others were run
// when this was built (NOTES.md). At every second what the contract asks (keepers-sim.js Guard): one chain within two minutes, 240 blocks of play lost at most, no more than 120 above the last copy read, never stopped, nobody
// told "with others" while alone; no false copy moves a land that lives, or stays beside one; at the end one chain, the turns kept, no order lost without a word, none applied twice. open: a false copy came when no land lived that held one at
// the copy before, or all who did left before it was gone; the life ends there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';
import { worstOf } from './keepers-random.mjs';

const run = async (t, jobs) => {
  const r = await runJobs(new URL('./keepers-random.mjs', import.meta.url), jobs, { threads: 4 }), open = r.filter((x) => x.open).map((x) => x.seed);
  t.diagnostic(JSON.stringify({ blocks: r.reduce((n, x) => n + x.blocks, 0), liars: r.filter((x) => x.liars > 0).length, open, slowest: Math.max(...r.map((x) => x.took)), worst: worstOf(r) }));
  for (const x of r) assert.deepEqual(x.faults, [], 'seed ' + x.seed + ': ' + x.did.join('; ')); return r;
};
test('6 slow lives of 30 minutes, in which lands are alone, away or cut apart for longer than a branch goes back, all of them may be away, and somebody without a land comes and goes', { timeout: 110000 }, async (t) => { await run(t, Array.from({ length: 6 }, (_, i) => ({ minutes: 30, pace: 15, seed: 31000 + i }))); });
test('15 lives of 8 minutes in which somebody without a land puts false copies all along, several one on the other where the seconds allow it, also just after all were away together', { timeout: 110000 }, async (t) => {
  // with a shelf that asks for no pace, every one of the first twelve has lands moved or a false copy that stays (NOTES.md); in 83121 and 83136 a land alone was told that it is with others; in 87192 lands that had each
  // played alone wrote again, a block in 10 s, the heights they had written there, and so no copy that contests a false one came in its 120 s
  const r = await run(t, [81015, 81028, 81079, 81102, 81109, 81189, 81229, 81233, 81262, 81311, 81357, 81373, 83121, 83136, 87192].map((seed) => ({ lying: true, minutes: 8, seed }))); assert.ok(r.reduce((n, x) => n + x.copies, 0) >= 20 && r.filter((x) => x.open).length <= 1);
});
test('25 random lives of 8 minutes', { timeout: 110000 }, async (t) => {
  // 1 to 12, and those that once showed a fault of the driver (NOTES.md): under the rules before, and under these: 196, 199, 1472, 3391, 3472, 3519, 1043 and 5655
  const r = await run(t, [...Array.from({ length: 12 }, (_, i) => i + 1), 17, 188, 1069, 1345, 40194, 196, 199, 1043, 1472, 3391, 3472, 3519, 5655].map((seed) => ({ minutes: 8, seed }))); assert.ok(r.filter((x) => x.open).length <= 1);
});
