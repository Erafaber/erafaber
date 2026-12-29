// Random lives of a World in which players come and go (keepers-random.mjs --more): newcomers with nothing but the genesis at any time, also with everybody away; claims while the network is cut; whole groups that close while others
// open; a founder who holds no land; the shelf and the relay away, slow, forgetful. What must hold is looked at as in keepers-random.test.js. Hundreds of others were run when this was built (NOTES.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';
import { worstOf } from './keepers-random.mjs';

const run = async (t, jobs) => {
  const r = await runJobs(new URL('./keepers-random.mjs', import.meta.url), jobs.map((x) => ({ more: true, ...x })), { threads: 4 }); // 4: a dozen such files run side by side
  t.diagnostic(JSON.stringify({ blocks: r.reduce((n, x) => n + x.blocks, 0), slowest: Math.max(...r.map((x) => x.took)), worst: worstOf(r) })); for (const x of r) assert.deepEqual(x.faults, [], 'seed ' + x.seed + ': ' + x.did.join('; '));
};

test('6 lives of 30 minutes in which players come, claim, go in groups and are cut apart', { timeout: 110000 }, (t) => run(t, Array.from({ length: 6 }, (_, i) => ({ minutes: 30, pace: 6, seed: 71000 + i }))));
test('seeds that failed, under the rules before and under these: a page opened again whose states do not go back to where two chains parted, two Worlds founded apart, a branch that no blocks lead to', { timeout: 110000 }, async (t) => {
  await run(t, [108, 1167, 3029].map((seed) => ({ minutes: 30, pace: 6, seed, shelf: 'counts' })));
  // (3029 is a life with a shelf that loses a third of its answers and takes 3 s for each: 1 s over the bound at one stage of the relay's shelf. NOTES.md)
  await run(t, [108, 143, 40, 16, 59, 1167, 3029].map((seed) => ({ minutes: 30, pace: 6, seed, shelf: 'runs' })));
});
