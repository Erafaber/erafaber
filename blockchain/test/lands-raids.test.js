// Lands that raid, and all 24 at once, beside the real game (blockchain/CONTRACT.md row 9d); how it is judged is said in lands-fights.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beside, against } from './lands-war.js';

test('raid-work: three seizures as in the game; the hunter\'s arrow meets the other settler', { timeout: 60000 }, () => {
  const r = beside('raid-work', { moreFor: 2 });
  assert.deepEqual(r.refused, []);
  // land 14's hunter comes by a line of his own: his arrow at u578 hits u579, who passes by. Both die in the end, u578 34 ticks later than in the game,
  // and the food they would have brought home is not in land 13's stock
  assert.deepEqual(against(r, { off: 3, also: ['u579'], far: { u578: 34 }, stock: [13] }), []);
  assert.equal(r.parted.get('u579')[1], 'other');
  assert.ok(r.g.stock(13).s.food < 44);
});
test('gate: a stranger is shut out by a gate and walks round, as in the game', { timeout: 60000 }, () => {
  const r = beside('gate', { moreFor: 2 });
  assert.deepEqual([r.refused, against(r, { off: 0 })], [[], []]);
});
test('busy: 24 lands fight and raid at once', { timeout: 60000 }, () => {
  const r = beside('busy', { moreFor: 2 });
  // in the game the World's paths wait in one queue: here nobody waits, and all set out a tick or two sooner. Of two guards of land 1, side by side, land 0's
  // arrows kill the other one; u1065 dies 41 ticks sooner; u985 lives; a third load is carried off by land 4 from land 3
  assert.deepEqual(against(r, { off: 6, not: ['u849', 'u985'], also: ['u850'], far: { u1065: 41 }, more: [[4, 3]], stock: [3] }), []);
  // the order given to the one that is dead here and not in the game
  assert.deepEqual(r.refused.map((x) => x.slice(0, 3)), [[140, 1, 'move']]);
});
