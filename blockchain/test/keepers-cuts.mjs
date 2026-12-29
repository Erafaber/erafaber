// One cut of the network and what came of it: the cases of keepers-cuts.test.js, each a job of its own on a thread (job-pool.mjs).
import { settled, told, world } from './keepers-sim.js';
import './shelf-sim.js';
import { serveJobs } from './job-pool.mjs';

/** reach: the number of the side that reaches the shelf while it lasts, or 'all', 'none'. */
serveJobs(async ({ ms, reach, sides }) => {
  const S = await world(sides.flat().length, { every: 7000, guard: true, ms: 130000, seed: JSON.stringify([sides, reach]) + ms }); S.cut(sides); S.shelf.away = new Set(reach === 'all' ? [] : sides.filter((_, k) => k !== reach).flat()); await S.run(ms);
  const apart = !S.one(), whole = sides.every((g) => S.one(g.map((i) => S.live.get(i)))), heads = sides.map((g) => S.live.get(g[0]).node.head); S.heal(); S.shelf.away = new Set(); const { faults, took } = await settled(S, 120000);
  const at = S.live.get(0).node, left = [...S.live.values()].filter((x) => x.keeper.stats.moved > 0);
  return { apart, back: [...S.given.values()].filter((o) => o.told.includes('back')).length, faults, moved: sides.map((g) => g.filter((i) => S.live.get(i).keeper.stats.moved > 0).length), ms, stays: heads.map((h) => at.hashAt(h.height) === h.hash), told: left.map((x) => [told(x, 'branch').length, told(x, 'missed').length]), took, whole, worst: S.guard.worst };
});
