// The network is cut in sides that go on apart and is healed (blockchain/CONTRACT.md, "Row 12c2"), in simulated time (keepers-sim.js, keepers-cuts.mjs): one chain for all within two minutes, whoever reached the shelf meanwhile and
// however long it was; whoever was left behind is told, and its orders enter again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';

const MIN = 60000, SIDES = { 'one alone and five': [[0], [1, 2, 3, 4, 5]], 'three and three': [[0, 1, 2], [3, 4, 5]], 'three sides of two': [[0, 1], [2, 3], [4, 5]], 'two and four': [[0, 1], [2, 3, 4, 5]] };

for (const [times, name] of [[[22 * MIN], '22 minutes'], [[19 * MIN, 5 * MIN, 30000], '30 s, 5 and 19 minutes']]) test('cut in two unequal sides, two equal ones and three, for ' + name + ', with the shelf there for the first side, the last, all and none', { timeout: 110000 }, async (t) => {
  // the longest first; of the two longest a half and a quarter of the pairs (all of them: NOTES.md)
  const jobs = times.map((ms) => [ms, [22 * MIN, 19 * MIN].indexOf(ms)]).flatMap(([ms, m]) => Object.entries(SIDES).flatMap(([name, sides], s) => [0, sides.length - 1, 'all', 'none'].filter((_, k) => m < 0 || (m === 0 ? (k + s) % 2 === 0 : (k + 3 * s) % 4 === 1)).map((reach) => ({ ms, name, reach, sides })))), r = await runJobs(new URL('./keepers-cuts.mjs', import.meta.url), jobs, { threads: 4 }), slow = {};
  for (const [i, x] of r.entries()) {
    const { ms, name, reach } = jobs[i], what = JSON.stringify([name, reach, x]); slow[ms / 1000 + ' s, ' + reach] = Math.max(slow[ms / 1000 + ' s, ' + reach] ?? 0, x.took / 1000);
    assert.deepEqual([x.whole, x.faults], [true, []], what); assert.ok(x.took >= 0 && x.took <= 120000 && x.worst.lost <= 125, what); if (reach !== 'all') assert.ok(x.apart, what);
    // the side that reaches the shelf is not moved, once it has put a copy
    if (typeof reach === 'number' && ms >= 5 * MIN) { assert.equal(x.moved[reach], 0, what); assert.ok(x.stays.every((s, k) => s === (k === reach)), what); assert.ok(x.back > 0, what + ': orders of the side left behind enter again'); }
    for (const [branch, missed] of x.told) assert.ok(branch + missed >= 1, what);
  }
  t.diagnostic(JSON.stringify(slow));
});
