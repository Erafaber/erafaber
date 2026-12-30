// Whoever comes back after more than an hour, and a newcomer (blockchain/CONTRACT.md, "Row 12c2"), in simulated time (keepers-sim.js): the last copy of the World is taken, not run. keepers-return.test.js has the shorter absences.
import test from 'node:test';
import assert from 'node:assert/strict';
import { settled, told, world } from './keepers-sim.js';
import './shelf-sim.js';

const MIN = 60000;
const good = async (S, most) => { const r = await settled(S, most); assert.deepEqual(r.faults, []); return r; };

test('a node that leaves and comes back after 70 minutes takes the last copy and says who vouches for it and what it did not run', { timeout: 100000 }, async () => {
  const S = await world(5, { every: 9000, guard: true, ms: 100000, seed: 'back' }), was = S.leave(2); await S.run(70 * MIN); const y = await S.join(2, { storage: was.storage }); await S.run(MIN);
  assert.ok(S.one()); const missed = told(y, 'missed');
  assert.equal(missed.length, 1); assert.ok(missed[0].blocks > 4100 && missed[0].vouched.length > 2); assert.match(missed[0].text, /did not run the last 69 minutes|did not run the last 70 minutes/); assert.match(missed[0].text, /goes on from World time \d+ s, and \d players vouch for it/); assert.ok(y.node.held.from > 4000 && !missed[0].gone);
  assert.equal(told(y, 'live').length, 1); S.live.delete(2); await good(S);
});

test('a newcomer who knows only the genesis: a World of 3 minutes it runs, one of 65 it takes as it was last kept; then it plays', { timeout: 100000 }, async () => {
  for (const min of [3, 65]) {
    const S = await world(5, { every: 9000, guard: true, ms: min * MIN, seed: 'new' + min }), n = await S.join(9, { fresh: true, who: S.W.founder }); await S.run(45000);
    assert.ok(S.one(), min + ''); assert.equal(told(n, min < 60 ? 'back' : 'missed').length, 1); if (min > 60) assert.ok(n.node.held.from > 3500 && told(n, 'missed')[0].vouched.length >= 3);
    const r = await n.keeper.order({ entry: 'note', input: '1', kind: 'call', program: 'chain.register' }); assert.ok(r.ok, JSON.stringify(r)); await S.run(5000); assert.deepEqual(told(n, 'order').filter((e) => e.hash === r.hash).map((e) => e.what), ['held']);
    S.leave(9); await good(S);
  }
});
