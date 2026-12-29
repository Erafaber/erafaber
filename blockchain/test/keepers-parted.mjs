// Two groups of lands that parted and meet again: the cases of keepers-parted.test.js, each a job of its own on a thread (job-pool.mjs).
import { settled, told, world } from './keepers-sim.js';
import './shelf-sim.js';
import { canon } from '../src/canon.js';
import { order, person } from './keepers-bench.js';
import { serveJobs } from './job-pool.mjs';

const MIN = 60000, call = (entry, x = 0) => ({ entry, input: JSON.stringify(x), kind: 'call', program: 'chain.register' });
/**
 * a and b lands play together, then the network is cut between them for `min` minutes. reach: who reaches the shelf meanwhile, 'both', 'a', 'b', 'none', or 'turns' (a and b by turns of five minutes). x newcomers come and claim on the side of the a, y on the other, `at` minutes after the cut (each a minute after the one before).
 * `out`: after 31 minutes the side that reaches the shelf gives up the lands of the other. `away`: minutes for which the pages of the b are closed, from the cut on.
 * {apart: were there two chains at the end of the cut, claimed: how many of the newcomers hold a land at the end, gone: how many of the lands given up were told so, long: [heads], undone: per side the most blocks since the cut that it left when they met, took: ms until all hold one chain (-1: never),
 * worst: of the guard, faults}.
 */
export async function parted({ a, at = 5, away = 0, b, min, out = false, reach, salt = 0, x = 0, y = 0 }) {
  const n = a + b, S = await world(n, { every: 8000, guard: true, ms: 130000, seed: ['parted', a, b, x, y, min, out, away, at, reach, salt].join(' ') }), A = Array.from({ length: a }, (_, i) => i), B = Array.from({ length: b }, (_, i) => a + i), all = () => [...A, ...B].map((i) => S.live.get(i));
  let turn = 0; const cut = () => { S.cut([A, B]); const lost = { a: B, b: A, both: [], none: [...A, ...B], turns: turn % 2 ? A : B }[reach]; S.shelf.away = new Set(lost); };
  cut(); const from = S.now, height = S.live.get(0).node.head.height, until = async (m) => { const ms = from + m * MIN - S.now; if (ms > 0) await S.run(ms); }, kept = new Map(), when = [];
  if (away > 0) { for (const i of B) kept.set(i, S.leave(i).storage); when.push([away, async () => { for (const [i, storage] of kept) await S.join(i, { storage }); }]); }
  for (const [k, [side, i]] of [...Array.from({ length: x }, (_, j) => [A, 100 + j]), ...Array.from({ length: y }, (_, j) => [B, 200 + j])].entries()) when.push([at + k, async () => { side.push(i); cut(); const z = await S.join(i, { fresh: true, who: await person(i + 10 * salt) }); await S.run(20000); await z.keeper.order(call('claim')); }]);
  if (out) when.push([31, async () => { const [side, others] = reach === 'b' ? [B, A.slice(0, a)] : [A, B.slice(0, b)]; for (const [j, i] of others.entries()) S.live.get(side[0]).keeper.take(S.W.founder.pub, 'order\n' + canon(await order(await person(900), S.W.gh, j + 1, 'out', S.W.pub(i)))); }]);
  if (reach === 'turns') for (let m = 5; m < min; m += 5) when.push([m, () => { turn++; cut(); }]);
  for (const [m, fn] of when.sort((p, q) => p[0] - q[0])) if (m < min) { await until(m); await fn(); }
  await until(min);
  const was = new Map(all().map((z) => [z.i, z.node.head])), apart = !S.one(all()), long = [A, B].map((g) => S.live.get(g[0]).node.head.height);
  S.heal(); S.shelf.away = new Set(); const took = await S.until(() => S.one(), 180000);
  const undone = [A, B].map((g) => Math.max(...g.map((i) => { const z = S.live.get(i), h = was.get(i); return z.node.hashAt(h.height) === h.hash || h.height < z.node.held.from ? 0 : h.height - height; }))), gone = [...A.slice(0, a), ...B.slice(0, b)].filter((i) => ['back', 'branch', 'missed'].some((type) => told(S.live.get(i), type).some((e) => e.gone && /you may claim one again/.test(e.text)))).length;
  // the newcomers whose claim could not be given while they waited give it now
  for (const z of all()) for (let k = 0; k < 30 && z.i >= 100 && !z.node.last.holders.includes(z.pub); k++) { if (z.keeper.info.waiting === 0) await z.keeper.order(call('claim')); await S.run(1000); }
  // (the turns are not looked at: lands come and go)
  S.orders = false; await S.until(() => all().every((z) => z.keeper.info.waiting === 0), 120000);
  const faults = (await settled(S, 1000)).faults.filter((t) => !/written \d+ s after/.test(t)), { holders } = S.live.get(0).node.last;
  return { apart, claimed: all().filter((z) => z.i >= 100 && holders.includes(z.pub)).length, faults, gone, long, took, undone, worst: S.guard.worst };
}
serveJobs(parted);
