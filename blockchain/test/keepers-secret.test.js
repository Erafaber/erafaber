// A branch kept secret and shown late (blockchain/CONTRACT.md, "Row 12c2"): it holds copies of everybody's orders, is written and marked by all the lands of the gang, its blocks as fast and as far
// ahead of the clock as the others take them (keepers-secret.mjs). How much of the World's last minutes it can undo at most, over when it begins, how long it is kept and who helps; the largest is in the contract, found over
// 496 cases (by 4 s of keeping from 14 to 50 s and by 5 from 50 to 125, four places of the term); those that gave it are here. A gang on a branch of its own: keepers-secret-gang.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';

const run = async (jobs) => { const r = await runJobs(new URL('./keepers-secret.mjs', import.meta.url), jobs, { threads: 4 }); for (const x of r) assert.deepEqual(x.faults, [], JSON.stringify(x)); return r; };
const worst = (rows) => rows.reduce((a, b) => (b.seconds > a.seconds ? b : a)), sides = [[5, 1], [5, 3], [3, 4]];

const all = [];
for (const phase of [0, 27]) test('one that lies among six, three among eight, four among seven, begun ' + phase + ' blocks into the term: the last 31 seconds at most; kept for longer than a milestone and its marks take, it is worth nothing, whoever helps', { timeout: 110000 }, async (t) => {
  const r = await run(sides.flatMap(([n, k]) => [22000, 26000, 46000].map((ms) => ({ k, ms, n, phase })))); all.push(...r);
  for (const [n, k] of sides) t.diagnostic(JSON.stringify(worst(r.filter((x) => x.n === n && x.k === k))));
  if (phase === 27) assert.ok(worst(all).seconds >= 20, JSON.stringify(worst(all))); assert.ok(worst(r).seconds <= 31, JSON.stringify(worst(r))); assert.ok(r.filter((x) => x.ms >= 46000).every((x) => x.blocks === 0), JSON.stringify(r));
});
test('a writer that is as slow as nobody takes over from, alone or with three friends: the last 74 seconds at most', { timeout: 110000 }, async (t) => {
  const r = await run(sides.slice(0, 2).flatMap(([n, k]) => [65000, 75000, 120000].map((ms) => ({ k, ms, n, phase: 0, slow: true }))));
  t.diagnostic(JSON.stringify(worst(r))); assert.ok(worst(r).seconds >= 60 && worst(r).seconds <= 74, JSON.stringify(worst(r))); assert.ok(r.filter((x) => x.ms >= 120000).every((x) => x.blocks === 0), JSON.stringify(r));
});
