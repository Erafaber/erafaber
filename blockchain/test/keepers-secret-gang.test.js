// A branch kept secret by a gang whose lands stand on it alone, and shown late (blockchain/CONTRACT.md, "Row 12c2"): the cases of keepers-secret.test.js whose files would take too long together.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';

const run = async (jobs) => { const r = await runJobs(new URL('./keepers-secret.mjs', import.meta.url), jobs, { threads: 4 }); for (const x of r) assert.deepEqual(x.faults, [], JSON.stringify(x)); return r; };
const worst = (rows) => rows.reduce((a, b) => (b.seconds > a.seconds ? b : a));

for (const phase of [0, 30]) test('a gang whose lands stand on its branch alone, and that puts no copy, begun ' + phase + ' blocks into the term: more of them than of the honest lands, or as many, undo at most what was written since the last copy but one; one fewer, no more than any branch shown late', { timeout: 110000 }, async (t) => {
  // (nothing tells a gang from a cut of the network; the last copy ends it: nobody leaves a chain that holds it for one that does not. keepers-gang.test.js: the gang puts copies too)
  const r = await run([[3, 4], [2, 2], [5, 4]].flatMap(([n, k]) => [30000, 60000, 110000, 300000].map((ms) => ({ apart: true, k, ms, n, phase })))), of = (n) => r.filter((x) => x.n === n);
  for (const n of [3, 2, 5]) t.diagnostic(JSON.stringify(worst(of(n)))); for (const x of [...of(3), ...of(2)]) assert.ok(x.seconds <= 68, JSON.stringify(x));
  assert.ok(worst(of(5)).seconds <= 31, JSON.stringify(worst(of(5)))); for (const x of r.filter((y) => y.ms === 300000)) assert.equal(x.blocks, 0, JSON.stringify(x));
});
