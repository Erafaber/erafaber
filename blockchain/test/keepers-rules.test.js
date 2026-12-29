// Single rules of the driver with the shelf (src/keeper.js; blockchain/CONTRACT.md, "Row 12c2"), each alone where nothing else would show it broken, in simulated time (keepers-sim.js); and that the guard which looks at every life of
// the tests (keepers-sim.js Guard) finds what a false copy does to a land that lives.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blockHash, readBlock } from '../src/chain.js';
import { forged, person } from './keepers-bench.js';
import { giveFalse, say } from './keepers-liars.js';
import { settled, told, world } from './keepers-sim.js';
import './shelf-sim.js';

const good = async (S, most) => { const r = await settled(S, most); assert.deepEqual(r.faults, []); return r; };
/** What land i asks of the shelf goes through `change`: {get, put, read} -> some of them, otherwise. To be called before it joins. */
const shelfOf = (S, i, change) => { const of = S.shelf.of.bind(S.shelf); S.shelf.of = (k) => { const s = of(k); return k === i ? { ...s, ...change(s) } : s; }; };

test('a shelf that answers one land for ten minutes with the same old line: it lives, writes up to 120 above that line\'s copy and puts none farther above it; then with the line as it is, of which its chain holds no copy: it writes nothing more there, and leaves that chain at once, not after 90 s', async () => {
  const S = await world(3, { ms: 100000, seed: 'stuck' }), { storage } = S.leave(0), puts = []; let stuck = null;
  shelfOf(S, 0, (s) => ({ put: (c) => { const { height } = JSON.parse(c.block); puts.push([height, S.live.get(0).node.last.height, !(stuck ?? S.shelf).line.some((e) => e.height === height)]); return s.put(c).then((x) => stuck ?? x); }, read: () => s.read().then((x) => stuck ?? x) }));
  const x = await S.join(0, { storage }); await S.run(20000); stuck = { line: S.shelf.line, number: S.shelf.now.number }; const top = stuck.line[0].height; assert.equal(top, 60);
  // with the others: it holds their blocks, far above the one copy it knows of
  await S.run(300000); assert.equal(x.keeper.info.phase, 'live'); assert.ok(x.node.head.height > top + 240 && S.one()); const whole = puts.filter((p) => p[2]); assert.ok(whole.length > 0 && whole.some((p) => p[1] >= top + 180), JSON.stringify(whole)); for (const [h] of whole) assert.ok(h <= top + 120, 'it puts the copy of ' + h + ' above ' + top);
  // alone, from a line it holds: 120 blocks and no more
  stuck = { line: S.shelf.line, number: S.shelf.now.number }; const from = stuck.line[0].height; S.cut([[0], [1, 2]]); await S.run(600000); assert.equal(x.node.head.height, from + 120); assert.ok(S.shelf.line.every((e) => x.node.hashAt(e.height) !== e.hash));
  const wrote = x.keeper.stats.written, was = x.node.head.hash, at = S.now; stuck = null; while (x.keeper.info.copy.height === from) await S.run(250); assert.ok(S.now - at <= 11000); assert.equal(x.keeper.info.phase, 'listening');
  // nothing more is written on the chain it leaves; on the copy it went to it may write as soon as it lives there
  const left = S.now; while (x.node.hashAt(from + 120) === was) { assert.equal(x.keeper.stats.written, wrote); await S.run(250); } assert.ok(S.now - left <= 12000); assert.equal(x.keeper.stats.written, wrote);
  await S.run(Math.max(0, 12000 - (S.now - left))); assert.equal(told(x, 'missed').length, 1); assert.notEqual(x.node.head.hash, was); assert.notEqual(x.node.hashAt(from + 120), was); assert.ok(S.shelf.line.some((e) => x.node.hashAt(e.height) === e.hash)); S.heal(); await good(S);
});

test('an answer of the shelf to what was asked before the computer slept is not used, even when it is newer than what it knew: it waits for one asked for since', async () => {
  const S = await world(2, { ms: 95000, seed: 'slept' }), { storage } = S.leave(0); let hold = false, late = null; shelfOf(S, 0, (s) => ({ put: (c) => (hold ? new Promise(() => {}) : s.put(c)), read: () => (hold ? new Promise((done) => { const at = S.now; s.read().then((x) => { late ??= { at, done, x }; }); }) : s.read()) }));
  const x = await S.join(0, { storage }); await S.run(25000); const { copy } = x.keeper.info; assert.equal(copy.height, 60); await S.run(1000 * (112 - x.node.head.height)); hold = true;
  while (late === null || late.x.line[0].height === 60) { late = null; await S.run(1000); } assert.equal(late.x.line[0].height, 120); assert.equal(x.keeper.info.copy.height, 60);
  x.keeper.wake(); assert.ok(late.at < S.now); late.done(late.x); await S.run(5000); assert.deepEqual([x.keeper.info.copy, x.keeper.info.phase], [copy, 'listening']); assert.equal(told(x, 'live').length, 1);
  hold = false; await S.run(30000); assert.equal(x.keeper.info.copy.height, 120); assert.equal(told(x, 'live').length, 2); await good(S);
});

test('a last copy of a second this computer\'s clock is more than a minute from is not taken, and the player is told of the clock; once it is right it is taken', async () => {
  const S = await world(2, { ms: 100000, seed: 'ahead of it' }); const { storage } = S.leave(0); S.leave(1); const n = await S.join(20, { fresh: true, off: -600000, who: await person(60) }); n.quiet = true; await S.run(40000);
  assert.deepEqual([n.node.head.height, told(n, 'missed').length, told(n, 'broken').length, n.keeper.stats.moved], [0, 0, 0, 0]); assert.equal(told(n, 'clock').length, 1);
  n.off = 0; await S.run(40000); assert.deepEqual([told(n, 'missed').length, n.keeper.info.phase], [1, 'live']); assert.ok(n.node.head.height >= S.shelf.line.at(-2).height); await S.join(0, { storage }); await S.run(15000); await good(S);
});

test('a key the last copy names, and no land by the node\'s own chain, is a stranger to one that lives, and a land\'s to one that comes back (what it says of the time: keepers-holes.test.js, "votes")', async () => {
  const S = await world(3, { ms: 100000, seed: 'named', shelf: 'counts' }), x = S.live.get(0); // (a shelf that says whom nobody's blocks name)
  assert.equal(x.keeper.remembered.strangers, 0); const p = await person(70); S.liars.set(70, { i: 70, keeper: { take: () => '' }, pub: p.pub }); S.send(70, null, 'hi\n{"at":1,"hash":"' + 'a'.repeat(64) + '","height":1}'); await S.run(1000); assert.equal(x.keeper.remembered.strangers, 1);
  const line = S.shelf.line, [e] = line; S.shelf.now = { ...S.shelf.now, line: [{ ...e, holders: [...e.holders, p.pub].sort() }, ...line.slice(1)], number: S.shelf.now.number + 1 }; await S.run(12000); assert.equal(x.keeper.info.phase, 'live'); assert.equal(x.keeper.remembered.strangers, 1, 'living, by its own chain alone');
  x.keeper.wake(); await S.run(1000); assert.equal(x.keeper.remembered.strangers, 0, 'coming back, by both');
});

test('what keys say of the time that only a last copy names, to a newcomer with no chain yet, counts until it has one: then they hold no land there, and their word is gone before it lives', async () => {
  const S = await world(2, { ms: 100000, seed: 'their word', shelf: 'counts' }), who = await Promise.all([70, 71, 72].map((i) => person(i))), text = await S.live.get(0).node.block(S.live.get(0).node.head.height); let false1 = true;
  const more = (x) => ({ ...x, line: x.line.map((e, i) => (i === 0 ? { ...e, holders: [...e.holders, ...who.map((p) => p.pub)].sort() } : e)) }); shelfOf(S, 20, (s) => ({ get: (h) => (false1 ? Promise.resolve(null) : s.get(h)), read: () => s.read().then((x) => (false1 ? more(x) : x)) }));
  who.forEach((p, i) => S.liars.set(70 + i, { i: 70 + i, keeper: { take: () => '' }, pub: p.pub })); S.watch = (from, to, kind) => !(to === 20 && false1 && (kind === 'block' || kind === 'page') && from < 20);
  const n = await S.join(20, { fresh: true, who: await person(60) }); n.quiet = true; const shout = async () => { for (const [i, p] of who.entries()) { const t = await forged(text, (b) => ({ at: Math.floor((S.now - S.W.genesis.t0) / 1000) + 1000, height: b.height + 1, orders: [], receipts: [] }), p), b = readBlock(t, 9).block; S.send(70 + i, null, say('block', { at: b.at, by: p.pub, hash: blockHash(b), height: b.height, prev: b.prev }, t)); } };
  for (let k = 0; k < 12; k++) { await shout(); await S.run(1000); } assert.equal(n.node.head.height, 0); assert.ok(Math.abs(n.keeper.info.clockWrong - 1000) < 20, String(n.keeper.info.clockWrong));
  false1 = false; assert.ok(await S.until(() => n.node.head.height > 0, 60000) >= 0); assert.ok(await S.until(() => n.keeper.info.phase === 'live', 30000) >= 0); await S.run(1000); assert.equal(n.keeper.info.clockWrong, 0); for (const i of [0, 1]) assert.equal(told(S.live.get(i), 'clock').length, 0); await good(S);
});

test('the guard of these tests: a false copy that nobody could contest moves the lands that live, and that is a fault, with what they lost; the same copy with nobody there is what the contract leaves open, and so is one whose witnesses all close their pages', async () => {
  for (const [what, stay] of [['moved', 2], ['open', 0], ['left', 1]]) {
    // (the shelf that only counts marks: the one that runs the blocks takes no such copy, shelf-false.test.js)
    const S = await world(2, { guard: true, ms: 130000, seed: 'guard ' + what, shelf: 'counts' }), give = S.shelf.give.bind(S.shelf), kept = []; for (let i = stay; i < 2; i++) kept.push(S.leave(i).storage);
    // (a shelf without the rule: it refuses what the honest ones put after the false one)
    S.shelf.give = (c, by) => (typeof by !== 'string' && S.shelf.lies.size > 0 ? Promise.resolve(null) : give(c, by)); const said = giveFalse(S, [await person(77)], { lands: [(await person(77)).pub] });
    while (said.why === undefined) await S.run(1000); assert.equal(said.why, 'follows'); assert.equal(S.guard.open, what === 'open'); if (what === 'left') { S.leave(0); await S.run(1000); }
    await S.run(140000); assert.equal(S.guard.open, what !== 'moved'); if (what !== 'moved') { assert.deepEqual(S.wrong, []); continue; }
    assert.ok(S.wrong.some((w) => /land 0, which lives, is moved by the false copy/.test(w)) && S.wrong.some((w) => /land 1, which lives/.test(w)) && S.wrong.some((w) => /is in the line after 121 s/.test(w)), S.wrong.join('; ')); assert.ok(S.guard.worst.lost >= 60 && S.guard.falsely === 2, JSON.stringify(S.guard.worst));
  }
});
