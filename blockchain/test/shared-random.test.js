// Random lives of a World that several people share (blockchain/CONTRACT.md, "Row 12c5b", "What must hold"), in simulated time and on threads: shared-random.mjs says what happens in one and what is looked at.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';

const SEEDS = 14;
test(`${SEEDS} random lives: people come, build, close and open their pages, lose their connection, play from two computers, the relay is killed; there are never two Worlds, nobody loses his land and each ends in the World with the others`, async (t) => {
  const all = await runJobs(new URL('./shared-random.mjs', import.meta.url), Array.from({ length: SEEDS }, (_, i) => i)), did = {}; for (const r of all) for (const [k, n] of Object.entries(r.did)) did[k] = (did[k] || 0) + n;
  t.diagnostic(`${Math.max(...all.map((r) => r.most))} s apart at most; ${JSON.stringify(did)}`); assert.deepEqual(all.filter((r) => r.wrong.length > 0).map((r) => ({ seed: r.seed, wrong: r.wrong })), []); for (const what of ['again', 'build', 'close', 'come', 'cut', 'kill', 'open', 'start', 'stranger', 'talk', 'twin']) assert.ok(did[what] > 0, what);
});
