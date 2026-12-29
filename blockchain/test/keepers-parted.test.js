// Two groups that parted for longer than a branch goes back and meet again (blockchain/CONTRACT.md, "Row 12c2"), in simulated time and on threads (keepers-parted.mjs): whoever reaches the shelf goes on, the others stop 120 blocks
// above the last copy they read; with newcomers who claimed on one side or on both, for longer than the half hour after which an empty land is given up. keepers-meeting.test.js has the other cases; each group meets each kind of newcomers with one of the two sides at the shelf (all of them with every one: NOTES.md). The guard of keepers-sim.js looks all along at what must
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

for (const [part, name] of [[groups.slice(0, 2), 'two and three, two and two'], [groups.slice(2), 'one and two, one and one']]) test('parted for 25 minutes, ' + name + ', the shelf there for one side only, whichever: with nobody new, with newcomers on one side and on both: that side goes on and undoes nothing, the other loses two minutes', { timeout: 110000 }, async (t) => {
  const jobs = part.flatMap(([a, b]) => news.map(([x, y], k) => ({ a, b, min: 25, reach: (k + a + b) % 2 ? 'a' : 'b', x, y }))), r = await run(t, jobs);
  for (const [i, x] of r.entries()) { const k = jobs[i].reach === 'a' ? 0 : 1, what = JSON.stringify([jobs[i], x]); assert.ok(x.apart && x.undone[k] === 0 && x.undone[1 - k] <= 121, what); assert.ok(x.long[k] > x.long[1 - k] + 1300, what); }
});
test('parted for 40 minutes, and the side that goes on gave the lands of the other up after 31: they go to that World, are told that their land is gone, and nothing is asked of anybody', { timeout: 110000 }, async (t) => {
  const jobs = [[2, 3, 0, 0, 'a'], [2, 2, 2, 0, 'b'], [1, 2, 3, 0, 'b'], [3, 2, 0, 3, 'a'], [1, 1, 0, 2, 'b']].map(([a, b, x, y, reach]) => ({ a, b, min: 40, out: true, reach, x, y })), r = await run(t, jobs);
  for (const [i, x] of r.entries()) assert.equal(x.gone, jobs[i].reach === 'a' ? jobs[i].b : jobs[i].a, JSON.stringify([jobs[i], x]));
});
