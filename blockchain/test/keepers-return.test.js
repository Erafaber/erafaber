// Whoever comes back after an absence, within the hour, and newcomers who know only the genesis (blockchain/CONTRACT.md, "Row 12c2"), in simulated time (keepers-sim.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { person } from './keepers-bench.js';
import { Sim, settled, told, world } from './keepers-sim.js';
import './shelf-sim.js';

const MIN = 60000;
const good = async (S, most) => { const r = await settled(S, most); assert.deepEqual(r.faults, []); return r; };

test('a node that leaves and comes back after 2, 10 and 59 minutes runs the blocks it missed and says how far it is (after 70: keepers-return-late.test.js)', { timeout: 100000 }, async () => {
  const S = await world(5, { every: 9000, guard: true, ms: 100000, seed: 'back' });
  for (const min of [2, 10, 59]) {
    const was = S.leave(2); await S.run(min * MIN); const y = await S.join(2, { storage: was.storage }); await S.run(MIN);
    assert.ok(S.one(), min + ' minutes'); const missed = told(y, 'missed'), back = told(y, 'back');
    assert.equal(missed.length, 0); assert.equal(back.length, 1); assert.ok(Math.abs(back[0].blocks - min * 60) < 20 && /You are back/.test(back[0].text), JSON.stringify(back)); if (min > 5) { const b = told(y, 'behind'); assert.ok(b.length > 5 && b.every((e, i) => i === 0 || e.share >= b[i - 1].share) && /Catching up.*%/.test(b[0].text)); }
    assert.equal(told(y, 'live').length, 1);
  }
  S.live.delete(2); await good(S);
});

test('newcomers who know only the genesis while all are away: they take the World as it was last kept and go on with it; whoever comes back runs what they wrote and undoes only what no copy had', { timeout: 60000 }, async () => {
  const S = await world(2, { guard: true, ms: 100000, seed: 'waits' }), kept = [0, 1].map((i) => S.leave(i).storage), at = S.shelf.line[0].height, xs = []; for (const i of [20, 21, 22]) { const x = await S.join(i, { fresh: true, who: await person(i + 40) }); x.quiet = true; xs.push(x); }
  await S.run(MIN); assert.ok(S.one()); for (const x of xs) { assert.deepEqual(told(x, 'missed').map((e) => [e.height, e.alone?.blocks ?? 0]), [[at, 0]]); assert.match(told(x, 'missed')[0].text, /^Your computer took the World as it was last kept: it goes on from World time 60 s, and 2 players vouch for it\.$/); assert.ok(x.node.head.height > at); }
  assert.ok((await xs[0].keeper.order({ entry: 'claim', input: '0', kind: 'call', program: 'chain.register' })).ok); await S.run(MIN); assert.equal(xs[1].node.last.holders.length, 3);
  const y = await S.join(0, { storage: kept[0] }); await S.run(30000); assert.ok(S.one()); assert.ok(S.guard.worst.left <= 60 && y.node.last.holders.length === 3); await good(S);
});

test('nothing is kept yet: newcomers are told to wait and write nothing however long; the genesis\'s author begins alone, the first copy is of its block 60, and they are in its World seconds after', { timeout: 60000 }, async () => {
  const S = await new Sim({ boot: true, guard: true, seed: 'nothing kept' }).found(0); S.W.first = []; const xs = []; for (const i of [20, 21, 22]) { const x = await S.join(i, { fresh: true, who: await person(i + 40) }); x.quiet = true; xs.push(x); }
  await S.run(20 * MIN); for (const x of xs) { assert.deepEqual(x.tells.map((e) => e.type), ['waiting']); assert.match(x.tells[0].text, /waits/); assert.deepEqual([x.node.head.height, x.keeper.stats.written, x.keeper.info.phase], [0, 0, 'listening']); }
  // an order is not taken in, and the reason says why
  const no = await xs[0].keeper.order({ entry: 'claim', input: '0', kind: 'call', program: 'chain.register' }); assert.equal(no.why, 'behind'); assert.match(no.text, /has no World yet: it waits/);
  const f = await S.join(9, { who: S.W.founder }); f.quiet = true; await S.run(30000); assert.ok(f.node.head.height >= 25); for (const x of xs) assert.equal(x.node.head.height, 0); await S.run(50000); assert.ok(S.one()); for (const x of xs) { assert.equal(told(x, 'live').length, 1); assert.match(told(x, 'live')[0].text, /You are in the World with others/); assert.equal(x.keeper.stats.written, 0); }
  assert.deepEqual(S.shelf.line.map((e) => [e.height, e.marked]), [[60, [S.W.founder.pub]]]); await good(S);
});
