// Copies of the World put on the shelf by keys without a land and by a gang of lands (blockchain/CONTRACT.md, "Row 12c2"), in simulated time and on threads (keepers-gang.mjs): whom they move and what they undo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';

// (false copies on the shelf that only counts marks; on the one that runs the blocks: shelf-false.test.js. The gang's own blocks, which are true, on that one)
const run = (jobs) => runJobs(new URL('./keepers-gang.mjs', import.meta.url), jobs, { threads: 4 }); // 4: a dozen such files run side by side

test('false copies of one key without a land, of five and of twenty, each time one can be put, for five minutes, beside one, two and three lands that live: each is gone within two minutes and moves nobody who lives', { timeout: 110000 }, async (t) => {
  const jobs = [1, 5, 20].flatMap((keys) => [1, 2, 3].map((stay) => ({ keys, names: keys === 5, shelf: 'counts', stay }))), r = await run(jobs); t.diagnostic(JSON.stringify(r.map((x, i) => [jobs[i].keys, jobs[i].stay, x.took, x.gone, x.height])));
  for (const [i, x] of r.entries()) { const what = JSON.stringify([jobs[i], x]); assert.deepEqual([x.faults, x.missed], [[], 0], what); assert.ok(x.took >= 1 && x.gone <= 120 && x.height >= 290, what); }
});
for (const lands of [[[3, 2], [5, 4]], [[1, 1], [2, 2], [3, 4]]]) test('a gang of lands that writes a chain nobody hears of and puts its copies, ' + lands.map(([n, k]) => k + ' beside ' + n).join(', ') + ': fewer than the honest lands undo no more than a branch shown late does, and nothing when it is not shown; as many or more undo the last minutes at a time', { timeout: 110000 }, async (t) => {
  const jobs = lands.flatMap(([n, k]) => [true, false].map((show) => ({ k, ms: 300000, n, show }))), r = await run(jobs);
  for (const x of r) t.diagnostic(JSON.stringify(x));
  for (const [i, x] of r.entries()) { const what = JSON.stringify([jobs[i], x]); assert.deepEqual(x.faults, [], what); if (x.k < x.n) assert.ok(x.seconds <= (jobs[i].show ? 31 : 0), what); else assert.ok(x.seconds <= 130, what); }
});
