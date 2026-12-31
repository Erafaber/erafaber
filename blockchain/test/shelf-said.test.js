// What a player hears of the place that keeps the World (src/keeper.js; blockchain/CONTRACT.md, "Row 12c5b", "From the verifiers of row 12c5a"), in simulated time: an order on an empty shelf, a clock that is wrong, a shelf that cannot save, play that was undone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canon, parseCanon } from '../src/canon.js';
import { LIVE } from '../src/limits.js';
import { settled, told, world } from './keepers-sim.js';
import './shelf-sim.js';

const add = { entry: 'add', input: '1', kind: 'call', program: 'chain.register' };
/** An order's answer while the clock runs. */
const asked = async (S, x) => { let r = null; x.keeper.order(add).then((y) => { r = y; }); await S.run(1500); assert.ok(r !== null); return r; };

test('the shelf is lost: an order is answered with what is so, not with "catching up"; each time it is lost whoever waits is told, also a node that waited once before the World began; once a copy is there again orders are taken', async () => {
  const S = await world(3, { ms: 100000, orders: false, seed: 'lost shelf' }), x = S.live.get(1), before = told(x, 'waiting').length, copy = S.shelf.now.copy, kept = canonOf(S);
  await S.shelf.empty(); await S.run(LIVE.poll + 3000); assert.equal(told(x, 'waiting').length, before + 1); const r = await asked(S, x); assert.match(r.text, /holds no copy of it/); assert.doesNotMatch(r.text, /catching up/);
  // the maintainer fills it, and later it is lost once more
  assert.ok(copy !== null); await refill(S, kept); await S.run(60000); assert.equal(x.keeper.info.phase, 'live'); assert.equal((await asked(S, x)).ok, true);
  await S.shelf.empty(); await S.run(LIVE.poll + 3000); assert.equal(told(x, 'waiting').length, before + 2); assert.match((await asked(S, x)).text, /holds no copy of it/);
});
const canonOf = (S) => new Map(S.shelf.storage.m);
const refill = async (S, kept) => { const number = S.shelf.now.number + 1; S.shelf.storage.m.clear(); for (const [k, v] of kept) S.shelf.storage.m.set(k, k === 'shelf' ? canon({ ...parseCanon(v), number }) : v); S.shelf.ready = S.shelf.open(); await S.shelf.ready; };

test('a clock an hour ahead: whoever has it is told that it is wrong, never that it is in the World with others, nor is an order of its taken that would be undone; set right, it is told so and its orders stand', async () => {
  const S = await world(3, { ms: 130000, orders: false, seed: 'an hour ahead' }), { storage } = S.leave(2); await S.run(20000); const x = await S.join(2, { off: 3600000, storage }); await S.run(90000);
  assert.ok(told(x, 'clock').at(-1)?.seconds < -3500, JSON.stringify(told(x, 'clock'))); for (const e of told(x, 'live')) { assert.doesNotMatch(e.text, /in the World with others|Nobody else/); assert.match(e.text, /clock is wrong/); }
  const r = await asked(S, x); assert.equal(r.ok, false); assert.match(r.text, /clock is .* ahead of the World's/);
  x.off = 0; x.keeper.wake(); await S.run(120000); assert.equal(told(x, 'clock').at(-1).seconds, 0); assert.match(told(x, 'live').at(-1).text, /with others/); assert.equal((await asked(S, x)).ok, true); assert.deepEqual((await settled(S)).faults, []);
});

test('cut off for half a minute with orders of its own: its player is told once, in plain words, how much of what was played was undone, and each of those orders comes into the World again, once', async () => {
  const S = await world(3, { ms: 70000, orders: false, seed: 'parted' }), x = S.live.get(0), y = S.live.get(1), before = y.node.seqs(x.pub).last, given = [];
  S.cut([[0], [1, 2]]); for (let i = 0; i < 4; i++) { given.push(await asked(S, x)); await S.run(2500); } await S.run(20000); assert.ok(given.every((r) => r.ok)); assert.equal(y.node.seqs(x.pub).last, before); S.heal(); await S.run(40000);
  const said = told(x, 'branch'), [e] = said; assert.equal(said.length, 1, JSON.stringify(said)); assert.deepEqual([e.back, e.lost, e.gone], [4, 0, false]); assert.ok(e.seconds >= 30 && e.seconds <= 45, String(e.seconds));
  assert.equal(e.text, `The World went on without the last ${e.seconds} seconds that were played here: they were undone.`); assert.doesNotMatch(e.text, /block|branch/i); for (const i of [1, 2]) assert.equal(told(S.live.get(i), 'branch').length, 0);
  // each order it was told of is said to wait again, and then to be in the World
  const of = (hash) => told(x, 'order').filter((o) => o.hash === hash).map((o) => o.what); for (const { hash } of given) assert.deepEqual(of(hash), ['held', 'back', 'held']);
  assert.deepEqual((await S.blocks(y)).flatMap((b) => b.orders).filter((o) => o.signer === x.pub).map((o) => o.seq), Array.from({ length: before + 4 }, (_, i) => i + 1)); assert.deepEqual((await settled(S)).faults, []);
});

test('a shelf that answers and cannot save: the lands are told once, with what it means, and once when it saves again', async () => {
  const S = await world(2, { ms: 70000, orders: false, seed: 'full disk' }), put = S.shelf.storage.put.bind(S.shelf.storage); S.shelf.storage.put = async () => { throw new Error('no room'); };
  await S.run(100000); const all = () => [...S.live.values()].flatMap((x) => told(x, 'unkept')); assert.ok(all().length >= 1); assert.ok(all().every((e) => e.over === false && /cannot save/.test(e.text))); for (const x of S.live.values()) assert.ok(told(x, 'unkept').length <= 1);
  S.shelf.storage.put = put; await S.run(120000); for (const x of S.live.values()) if (told(x, 'unkept').length > 0) assert.equal(told(x, 'unkept').at(-1).over, true); assert.ok(S.shelf.line[0].height >= 120); assert.deepEqual((await settled(S)).faults, []);
});
