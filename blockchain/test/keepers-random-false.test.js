// Lives of a World in which somebody without a land puts false copies all along (keepers-random.mjs; what must hold: keepers-random.test.js), on the relay's shelf, which runs the blocks (row 12c5a) and
// takes none; and eight of them on the one that only counts marks, which takes some: what the contract says of them holds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';
import { worstOf } from './keepers-random.mjs';

const run = async (t, jobs) => {
  const r = await runJobs(new URL('./keepers-random.mjs', import.meta.url), jobs, { threads: 4 }), open = r.filter((x) => x.open).map((x) => x.seed);
  t.diagnostic(JSON.stringify({ blocks: r.reduce((n, x) => n + x.blocks, 0), liars: r.filter((x) => x.liars > 0).length, open, slowest: Math.max(...r.map((x) => x.took)), worst: worstOf(r) }));
  for (const x of r) assert.deepEqual(x.faults, [], 'seed ' + x.seed + ': ' + x.did.join('; ')); return r;
};
test('15 lives of 8 minutes in which somebody without a land puts false copies all along, several one on the other where the seconds allow it, also just after all were away together', { timeout: 110000 }, async (t) => {
  // with a shelf that asks for no pace, every one of the first twelve has lands moved or a false copy that stays (NOTES.md); in 83121 and 83136 a land alone was told that it is with others; in 87192 lands that had each
  // played alone wrote again, a block in 10 s, the heights they had written there, and so no copy that contests a false one came in its 120 s
  const seeds = [81015, 81028, 81079, 81102, 81109, 81189, 81229, 81233, 81262, 81311, 81357, 81373, 83121, 83136, 87192], r = await run(t, [...seeds.slice(0, 4), 81311, ...seeds.slice(12)].map((seed) => ({ lying: true, minutes: 8, seed, shelf: 'counts' }))), taken = r.reduce((n, x) => n + x.copies, 0); assert.ok(taken >= 10 && r.filter((x) => x.open).length <= 1, String(taken));
  // the relay's shelf: not one is taken, also of those that stand on the true blocks with one lie at the end
  const q = await run(t, seeds.map((seed) => ({ lying: true, minutes: 8, seed, shelf: 'runs' }))), why = q.flatMap((x) => x.rows); assert.deepEqual([q.reduce((n, x) => n + x.copies, 0), q.reduce((n, x) => n + x.falsely, 0), q.filter((x) => x.open).length], [0, 0, 0]); assert.ok(why.filter((w) => w === 'false').length >= 15, why.join());
});
