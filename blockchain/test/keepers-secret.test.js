// A branch kept secret and shown late (blockchain/CONTRACT.md, "Row 12c2"): it holds copies of everybody's orders, is written and marked by all the lands of the gang, its blocks as fast and as far
// ahead of the clock as the others take them (keepers-secret.mjs). How much of the World's last minutes it can undo at most, over when it begins, how long it is kept and who helps; the largest is in the contract, found over
// 496 cases (by 4 s of keeping from 14 to 50 s and by 5 from 50 to 125, four places of the term); those that gave it are here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';

const run = async (jobs) => { const r = await runJobs(new URL('./keepers-secret.mjs', import.meta.url), jobs, { threads: 4 }); for (const x of r) assert.deepEqual(x.faults, [], JSON.stringify(x)); return r; };
const worst = (rows) => rows.reduce((a, b) => (b.seconds > a.seconds ? b : a)), sides = [[5, 1], [5, 3], [3, 4]];

test('one that lies among six, three among eight, four among seven: the last 31 seconds at most; kept for longer than a milestone and its marks take, it is worth nothing, whoever helps', { timeout: 110000 }, async (t) => {
  const r = await run(sides.flatMap(([n, k]) => [0, 27].flatMap((phase) => [22000, 26000, 46000].map((ms) => ({ k, ms, n, phase })))));
  for (const [n, k] of sides) t.diagnostic(JSON.stringify(worst(r.filter((x) => x.n === n && x.k === k))));
  assert.ok(worst(r).seconds >= 20 && worst(r).seconds <= 31, JSON.stringify(worst(r))); assert.ok(r.filter((x) => x.ms >= 46000).every((x) => x.blocks === 0), JSON.stringify(r));
});
test('a gang whose lands stand on its branch alone, and that puts no copy: more of them than of the honest lands, or as many, undo at most what was written since the last copy but one; one fewer, no more than any branch shown late', { timeout: 110000 }, async (t) => {
  // (nothing tells a gang from a cut of the network; the last copy ends it: nobody leaves a chain that holds it for one that does not. keepers-gang.test.js: the gang puts copies too)
  const r = await run([[3, 4], [2, 2], [5, 4]].flatMap(([n, k]) => [0, 30].flatMap((phase) => [30000, 60000, 110000, 300000].map((ms) => ({ apart: true, k, ms, n, phase }))))), of = (n) => r.filter((x) => x.n === n);
  for (const n of [3, 2, 5]) t.diagnostic(JSON.stringify(worst(of(n)))); for (const x of [...of(3), ...of(2)]) assert.ok(x.seconds <= 68, JSON.stringify(x));
  assert.ok(worst(of(5)).seconds <= 31, JSON.stringify(worst(of(5)))); for (const x of r.filter((y) => y.ms === 300000)) assert.equal(x.blocks, 0, JSON.stringify(x));
});
test('a writer that is as slow as nobody takes over from, alone or with three friends: the last 74 seconds at most', { timeout: 110000 }, async (t) => {
  const r = await run(sides.slice(0, 2).flatMap(([n, k]) => [65000, 75000, 120000].map((ms) => ({ k, ms, n, phase: 0, slow: true }))));
  t.diagnostic(JSON.stringify(worst(r))); assert.ok(worst(r).seconds >= 60 && worst(r).seconds <= 74, JSON.stringify(worst(r))); assert.ok(r.filter((x) => x.ms >= 120000).every((x) => x.blocks === 0), JSON.stringify(r));
});
