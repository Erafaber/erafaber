// A bad network and wrong clocks (blockchain/CONTRACT.md, "Row 12c2"), in simulated time (keepers-sim.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { settled, told, world } from './keepers-sim.js';
import './shelf-sim.js';

const good = async (S, most) => { const r = await settled(S, most); assert.deepEqual(r.faults, []); return r; };

test('messages lost (a fifth), repeated (a fifth), up to 2.5 s late and so out of order, for ten minutes: blocks go on, and all come to one chain as soon as it ends', { timeout: 60000 }, async (t) => {
  const S = await world(6, { delay: [20, 2500], loss: 0.2, ms: 10 * 60000, seed: 'lossy', twice: 0.2 }), low = Math.min(...S.heads().map((h) => h.height));
  t.diagnostic(JSON.stringify({ blocks: low, moved: [...S.live.values()].map((x) => x.keeper.stats.moved) })); assert.ok(low > 450, String(low));
  S.loss = 0; S.twice = 0; S.delay = [20, 120]; assert.ok((await good(S)).took <= 20000);
});

test('clocks some seconds wrong, both ways: nobody notices, no branch, no block refused for ever', async () => {
  const S = await world(6, { clocks: { 1: 4000, 2: -5000, 3: 9000, 4: -12000 }, ms: 10 * 60000, seed: 'seconds' }); assert.ok(Math.min(...S.heads().map((h) => h.height)) > 500);
  for (const x of S.live.values()) assert.equal(told(x, 'clock').length, 0); await good(S);
});

test('a clock minutes fast and one minutes slow: each is told so, neither stops the others, and both are in again when it is set right', async () => {
  const S = await world(6, { clocks: { 1: 200000, 2: -200000 }, ms: 10 * 60000, seed: 'minutes' }), right = [0, 3, 4, 5].map((i) => S.live.get(i));
  assert.ok(S.one(right)); assert.ok(right[0].node.head.height > 540, String(right[0].node.head.height)); for (const x of right) { assert.equal(told(x, 'clock').length, 0); assert.equal(told(x, 'branch').every((e) => e.blocks < 5), true); }
  const fast = told(S.live.get(1), 'clock'), slow = told(S.live.get(2), 'clock'); assert.ok(fast.length >= 1 && slow.length >= 1);
  assert.match(fast[0].text, /clock is 3 minutes ahead of the World's: set it right/); assert.match(slow[0].text, /clock is 3 minutes behind the World's/);
  S.live.get(1).off = 0; S.live.get(2).off = 0; await S.run(90000); for (const i of [1, 2]) assert.equal(told(S.live.get(i), 'clock').at(-1).seconds, 0); await good(S);
});
