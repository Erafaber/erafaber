// A thread's work for lands-terrain.test.js: Worlds that make themselves from the seeds `from` to `to`, each beside the World that orders make of the same places (lands-terrain.js).
import { serveJobs } from './job-pool.mjs';
import { byOrders, groundOf, keysOf, madeOf, seedOf, unlike, WORLD } from './lands-terrain.js';

serveJobs(({ from, to, beside = true }) => {
  const out = { blocks: 0, differ: [], keys: 0, left: 0, most: 0 };
  for (let i = from; i < to; i++) {
    const g = madeOf(seedOf(i), { each: (r) => { out.most = Math.max(out.most, r.fuel); } }), a = keysOf(g.state.pairs()); out.blocks = Math.max(out.blocks, g.height); if (!beside) continue;
    const nodes = groundOf(g), b = keysOf(byOrders(nodes, g).state.pairs()), bad = unlike(a, b, (k) => k === WORLD + '/by'); out.keys += a.size;
    if (nodes.length < 499) out.left++; if (bad.length) out.differ.push([i, bad.slice(0, 5)]);
  }
  return out;
});
