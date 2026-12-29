// Pages of one World that all close and come back in turn come to one chain (blockchain/CONTRACT.md, "Row 12c5b", "What must hold"), in simulated time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, RICH } from './shared-lib.js';

test('three leave some seconds apart, the last one with more blocks than the others, and come back in the order they left: he is on their chain within seconds, though it parted from his before the last state he had kept', async () => {
  // (runs, seconds between the three goings, asleep, between the three comings: with the last state alone kept, the third played on alone for 121, 110 and 100 s)
  for (const [seed, run, d1, d2, gap, r1, r2] of [[61, 42, 8, 36, 16, 17, 10], [123, 45, 4, 38, 44, 11, 18], [106, 72, 9, 6, 39, 7, 7]]) {
    const G = await Group.make({ data: RICH, seed: 'apart ' + seed }), P = []; for (let k = 1; k <= 3; k++) { const p = await G.open(k); await G.settle(p, 'P' + k); P.push(p); } await G.run(1000 * run); for (const [k, wait] of [[0, d1], [1, d2], [2, gap]]) { P[k].close(); await G.run(1000 * wait); }
    let apart = 0; const look = async (s) => { for (let i = 0; i < s; i++) { await G.run(1000); const there = P.filter((p) => p.world !== null && p.live), h = Math.min(...there.map((p) => p.node.head.height)); apart = new Set(there.map((p) => p.node.hashAt(h) ?? 'none')).size > 1 ? apart + 1 : 0; assert.ok(apart <= 35, seed + ': on chains of their own for ' + apart + ' s'); } };
    for (const [k, wait] of [[0, r1], [1, r2], [2, 150]]) { await P[k].open(); P[k].world.join('P' + (k + 1)); await look(wait); } await G.same(); assert.deepEqual(P.map((p) => p.shared.away), ['', '', '']); G.close();
  }
});
