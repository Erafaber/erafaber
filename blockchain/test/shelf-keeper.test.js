// What a Keeper does with a shelf that says its own second and may refuse (src/keeper.js; blockchain/CONTRACT.md, "Row 12c5a", "The clock"), in simulated time: it tells the player of a wrong clock, and puts a refused copy again later each time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LIVE } from '../src/limits.js';
import { settled, told, world } from './keepers-sim.js';
import './shelf-sim.js';

const last = (x) => told(x, 'clock').at(-1)?.seconds;
test('every land\'s clock ten minutes fast, so that none of them hears it from the others: by the shelf\'s second each is told, the copies they make wait and are not taken, an order says why it cannot be given; the clocks set right, they go on once the World\'s time has come to what they wrote ahead of it', async () => {
  const S = await world(3, { ms: 130000, seed: 'all fast' }), kept = [0, 1, 2].map((i) => S.leave(i).storage), top = S.shelf.line[0].height; for (const i of [0, 1, 2]) await S.join(i, { off: 600000, storage: kept[i] }); await S.run(200000);
  for (const x of S.live.values()) { assert.ok(Math.abs(Math.abs(last(x)) - 600) <= 5, String(last(x))); assert.match(told(x, 'clock').at(-1).text, /clock/); } assert.equal(S.shelf.line[0].height, top); assert.ok(Object.keys(S.shelf.refused).every((w) => ['future', 'wait'].includes(w)), JSON.stringify(S.shelf.refused));
  await S.run(200000); const x = S.live.get(0), r = await Promise.race([x.keeper.order({ entry: 'add', input: '1', kind: 'call', program: 'chain.register' }), S.run(3000).then(() => null)]); assert.equal(r?.why, 'offline', JSON.stringify(r)); assert.match(r.text, /clock is .* ahead of the World's/);
  for (const y of S.live.values()) { y.off = 0; y.keeper.wake(); } await S.run(900000); for (const y of S.live.values()) assert.equal(last(y), 0); assert.ok(S.shelf.line[0].height > top); assert.ok(S.one());
});

test('one land\'s clock right, and that of all others ten minutes behind: they are told, it is not', async () => {
  const S = await world(4, { ms: 100000, seed: 'one right' }), kept = [1, 2, 3].map((i) => S.leave(i).storage); for (const i of [1, 2, 3]) await S.join(i, { off: -600000, storage: kept[i - 1] }); await S.run(120000);
  assert.ok([undefined, 0].includes(last(S.live.get(0))), String(last(S.live.get(0)))); for (const i of [1, 2, 3]) assert.ok(Math.abs(Math.abs(last(S.live.get(i))) - 600) <= 5, String(last(S.live.get(i))));
});

test('a relay whose own clock is a few seconds wrong takes the copies all the same, and nobody is told that its clock is', async () => {
  for (const off of [-4000, 4000]) { const S = await world(3, { ms: 100000, seed: 'relay ' + off }); S.shelf.off = off; await S.run(300000); assert.ok(S.shelf.line[0].height >= 360, String(S.shelf.line[0].height)); for (const x of S.live.values()) assert.equal(told(x, 'clock').length, 0); assert.deepEqual((await settled(S)).faults, []); }
});

test('a copy the shelf refuses is put again after 5 s, 10, 20 and 40, and no sooner; an answer that is lost is no refusal; once it is taken the next is put at once', async () => {
  const S = await world(1, { ms: 100000, seed: 'refused' }), { storage } = S.leave(0), puts = []; let no = true; const of = S.shelf.of.bind(S.shelf); S.shelf.of = (...a) => { const s = of(...a); return { ...s, put: async (c) => { puts.push([S.now, JSON.parse(c.block).height]); return no ? s.read() : s.put(c); } }; };
  await S.join(0, { storage }); await S.run(500000); const h = puts.at(-1)[1], at = puts.filter((p) => p[1] === h).map((p) => p[0]), gaps = at.slice(1).map((t, i) => t - at[i]); assert.ok(gaps.length >= 4, gaps.join()); for (const [i, g] of gaps.entries()) { const least = Math.min(LIVE.putMost, LIVE.put * 2 ** i); assert.ok(g >= Math.min(least, LIVE.putMost) * 0.99 && g <= least + 12000, gaps.join()); }
  no = false; await S.run(LIVE.putMost + 100000); assert.ok(S.shelf.line[0].height > h);
});
