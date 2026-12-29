// Two groups that parted for longer than a branch goes back and meet again (blockchain/CONTRACT.md, "Row 12c2"), in simulated time and on threads (keepers-parted.mjs): the shelf
// there for both, for neither or by turns, and with one side asleep for a while; keepers-parted.test.js has it there for one side only. The guard of keepers-sim.js looks all along at what must
// hold; there are never two Worlds of more than that, so nobody chooses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { worstOf } from './keepers-random.mjs';
import { runJobs } from './job-pool.mjs';

const run = async (t, jobs) => {
  const r = await runJobs(new URL('./keepers-parted.mjs', import.meta.url), jobs, { threads: 4 }); t.diagnostic(JSON.stringify({ lives: r.length, slowest: Math.max(...r.map((x) => x.took)) / 1000, worst: worstOf(r.map((x, seed) => ({ ...x, seed }))) }));
  for (const [i, x] of r.entries()) { const what = JSON.stringify([jobs[i], x]); assert.deepEqual(x.faults, [], what); assert.ok(x.took >= 0 && x.took <= 120000, what); assert.equal(x.claimed, (jobs[i].x ?? 0) + (jobs[i].y ?? 0), what); assert.ok(x.worst.lost <= 240, what); }
  return r;
};
const groups = [[2, 3], [2, 2], [1, 2], [1, 1]], news = [[0, 0], [2, 0], [0, 2], [1, 3]];

for (const [part, name] of [[groups.slice(0, 2), 'two and three, two and two'], [groups.slice(2), 'one and two, one and one']]) test('parted for 25 minutes, ' + name + ', with nobody new, with newcomers on one side and on both, the shelf there for both sides, for neither, and by turns: one chain within two minutes of meeting, and nobody loses more than the last two minutes at a time', { timeout: 110000 }, async (t) => {
  const jobs = part.flatMap(([a, b]) => news.map(([x, y], k) => ({ a, b, min: 25, reach: ['both', 'none', 'turns'][(k + 2 * a + b) % 3], x, y }))), r = await run(t, jobs);
  // with the shelf for neither all stop: the World is as long as it was, and two minutes more
  for (const [i, x] of r.entries()) if (jobs[i].reach === 'none') assert.ok(Math.max(...x.long) - 130 <= 125, JSON.stringify([jobs[i], x]));
});
test('parted for 35 minutes, one side asleep for ten of them: how long or how many each side is counts for nothing, the copies do', { timeout: 110000 }, async (t) => {
  await run(t, [[2, 2, 0, 'both'], [2, 2, 2, 'a'], [2, 2, 0, 'turns'], [1, 1, 0, 'b'], [1, 1, 2, 'both'], [2, 3, 0, 'b'], [2, 3, 0, 'turns']].map(([a, b, y, reach]) => ({ a, away: 10, b, min: 35, reach, y })));
});
