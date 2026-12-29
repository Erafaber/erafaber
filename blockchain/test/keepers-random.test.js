// A few random lives of a World (keepers-random.mjs: falls, comings back, cuts, noise, wrong clocks, the shelf away, slow, forgetful or behind, one or two that lie, false copies) on every run of the suite; thousands of others were run
// when this was built (NOTES.md). At every second what the contract asks (keepers-sim.js Guard): one chain within two minutes, 240 blocks of play lost at most, no more than 120 above the last copy read, never stopped, nobody
// told "with others" while alone; no false copy moves a land that lives, or stays beside one; at the end one chain, the turns kept, no order lost without a word, none applied twice. open: a false copy came when no land lived that held one at
// the copy before, or all who did left before it was gone; the life ends there.
// All these lives are on the relay's shelf, which runs the blocks (row 12c5a). On the one that only counts marks, whose rules the other judges by too, goes a fixed sample: eight with false copies in keepers-random-false.test.js, and three seeds that once failed in keepers-coming.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';
import { worstOf } from './keepers-random.mjs';

const run = async (t, jobs) => {
  const r = await runJobs(new URL('./keepers-random.mjs', import.meta.url), jobs, { threads: 4 }), open = r.filter((x) => x.open).map((x) => x.seed);
  t.diagnostic(JSON.stringify({ blocks: r.reduce((n, x) => n + x.blocks, 0), liars: r.filter((x) => x.liars > 0).length, open, slowest: Math.max(...r.map((x) => x.took)), worst: worstOf(r) }));
  for (const x of r) assert.deepEqual(x.faults, [], 'seed ' + x.seed + ': ' + x.did.join('; ')); return r;
};
for (const first of [31000, 31003]) test('3 slow lives of 30 minutes from ' + first + ', in which lands are alone, away or cut apart for longer than a branch goes back, all of them may be away, and somebody without a land comes and goes', { timeout: 110000 }, async (t) => { await run(t, Array.from({ length: 3 }, (_, i) => ({ minutes: 30, pace: 15, seed: first + i }))); });
test('25 random lives of 8 minutes', { timeout: 110000 }, async (t) => {
  // 1 to 12, and those that once showed a fault of the driver (NOTES.md): under the rules before, and under these: 196, 199, 1472, 3391, 3472, 3519, 1043 and 5655
  const r = await run(t, [...Array.from({ length: 12 }, (_, i) => i + 1), 17, 188, 1069, 1345, 40194, 196, 199, 1043, 1472, 3391, 3472, 3519, 5655].map((seed) => ({ minutes: 8, seed }))); assert.ok(r.filter((x) => x.open).length <= 1);
});
