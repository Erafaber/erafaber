// Two sides that played at different times, never together: the cases of keepers-apart.test.js, each a job of its own on a thread (job-pool.mjs).
import { settled, told, world } from './keepers-sim.js';
import './shelf-sim.js';
import { serveJobs } from './job-pool.mjs';

/** All play two minutes; then side 0 alone for min[0] minutes, closes; side 1 alone for min[1], and stays; side 0 opens again. The most blocks anybody left is of the guard, as is what must hold all along (keepers-sim.js). */
serveJobs(async ({ min, sides }) => {
  const S = await world(sides.flat().length, { every: 10000, guard: true, ms: 120000, seed: 'apart ' + JSON.stringify([min, sides]) }), kept = new Map(sides.flat().map((i) => [i, S.leave(i).storage])), open = async (g) => { for (const i of g) await S.join(i, { storage: kept.get(i) }); };
  await open(sides[0]); await S.run(min[0] * 60000); const first = S.live.get(sides[0][0]).node.head; for (const i of sides[0]) kept.set(i, S.leave(i).storage);
  const last = S.shelf.line[0]; await open(sides[1]); await S.run(60000); const went = S.live.get(sides[1][0]).node.hashAt(last.height) === last.hash; await S.run((min[1] - 1) * 60000); await open(sides[0]);
  const { faults, took } = await settled(S, 120000), at = sides.map((g) => g.map((i) => S.live.get(i)));
  return { faults, first: first.height, last: last.height, missed: at.map((g) => g.map((x) => told(x, 'missed').length)), took, went, worst: S.guard.worst };
});
