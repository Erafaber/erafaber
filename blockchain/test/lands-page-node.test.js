// What a node of a chain tells of the orders it ran (src/node.js listen), and the page, the tools and the seat on a real World (blockchain/CONTRACT.md, "Row 12c3"): chain version 9, the World's genesis, 24 lands.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canon } from '../src/canon.js';
import { genesisHash, orderHash, signOrder } from '../src/chain.js';
import { lotOf } from '../src/messages.js';
import { MemoryStorage, Node } from '../src/node.js';
import { CLAIMS, LAND } from '../game/lands.js';
import { Mirror, Page } from '../game/page.js';
import { Seat } from '../game/seat.js';
import { worldGenesis } from '../game/world-genesis.js';
import { Lands9, T0, person, quickCrypto } from './keepers-bench.js';
import { claimNumbers } from './lands-claims.js';
import { shown, wellMade } from './lands-page.js';
import { drawnCall, theirs, BARE } from './lands-seat.js';
import { ALL_TEXTS, LAND_NUMBERS, NUM, keysOf, madeOf, seedOf, unlike } from './lands-terrain.js';
import { keysAt } from './lands-terrain-bench.js';
import { dice } from './lands-war.js';

const J = JSON.stringify, copy = (v) => JSON.parse(J(v));

test('a node tells what each order of a block answered: made or taken, taken back with a branch, nothing for a copy or for what it reads again; no digest knows of it', async () => {
  const W = await Lands9.make(5, { nodes: 0 }), storage = new MemoryStorage(), heard = [[], []]; W.nodes = [await W.join(0, { storage }), await W.join(1), await W.join(2)]; const [a, b, c] = W.nodes; a.listen((x) => heard[0].push(x)); b.listen((x) => heard[1].push(x));
  const o = await W.add(3), bad = signOrder(W.people[4], W.gh, 2, { entry: 'add', input: '{"a"', kind: 'call', program: 'chain.register' }); await a.submit(await bad); const no = await signOrder(W.people[4], W.gh, 2, { entry: 'nothing', input: '0', kind: 'call', program: 'chain.register' }); for (const n of W.nodes) await n.submit(no);
  const by = W.next(); const w = await W.write(by < 3 ? by : 0, { at: T0 + 9000 }).catch((e) => e); assert.ok(w.ok, J(w)); const [x] = heard[0]; assert.deepEqual([x.kind, x.height, x.hash, x.orders.length], ['block', 2, a.head.hash, 2]); assert.deepEqual(heard[0], heard[1], 'who made it and who took it are told the same');
  const mine = x.orders.find((y) => y.hash === orderHash(o)), wrong = x.orders.find((y) => y.hash === orderHash(no)); assert.deepEqual(mine, { ending: 0, hash: orderHash(o), reason: 0, result: '0', signer: W.pub(3), text: '' }); assert.ok(wrong.ending !== 0 && wrong.reason > 0 && wrong.result === ''); assert.deepEqual(Object.keys(wrong).sort(), ['ending', 'hash', 'reason', 'result', 'signer', 'text']);
  // no listener, and one that throws: the same chain; what is told may be written in by whoever hears it
  assert.equal(c.head.hash, a.head.hash); assert.equal(c.snapshotText(), a.snapshotText()); a.listen(() => { throw new Error('a page that fails'); });
  let at = T0 + 20000; const one = await W.add(0, [a]); for (let k = 0; k < 3; k++) assert.ok((await W.write(0, { at: at += 9000, to: [a] })).ok); assert.equal(a.head.height, 5); a.listen((y) => heard[0].push(y)); heard[0].length = 0;
  let to = T0 + 20000; for (let k = 0; k < 9; k++) { await W.add(1 + (k % 2), [b, c]); const [i] = [1, 2].sort((p, q) => b.waitOf(W.pub(p)) - b.waitOf(W.pub(q))); assert.ok((await W.write(k === 1 ? 3 - i : i, { at: to += 3000, to: [b, c] })).ok); }
  const texts = []; for (let h = 3; h <= b.head.height; h++) texts.push(await b.block(h)); const v = await a.weigh(texts, b.marksAfter(2, b.head.height)), run = v.wins && await a.tryBranch(v); assert.ok(run, J([v.wins, v.by, v.why])); for (let s = { done: false }; !s.done;) s = await run.step(3); assert.equal(heard[0].length, 0, 'told when it goes there, not before'); assert.ok((await a.goTo(run)).ok);
  const [y] = heard[0]; assert.equal(heard[0].length, 1); assert.deepEqual([y.kind, y.fork, y.left, y.blocks.map((z) => z.height)], ['branch', 2, [orderHash(one)], [3, 4, 5, 6, 7, 8, 9, 10, 11]]); assert.deepEqual(y.blocks, heard[1].slice(1).map(({ hash, height, orders }) => ({ hash, height, orders })), 'the blocks of the branch as those told them who ran them on their head'); assert.equal(a.snapshotText(), b.snapshotText());
  heard[0].length = 0; const again = await Node.load({ crypto: quickCrypto, genesis: W.genesis, signer: W.people[0], storage }); again.listen((z) => heard[0].push(z)); assert.equal(again.head.hash, a.head.hash); assert.equal(heard[0].length, 0); assert.ok((await W.write(1, { at: to + 9000, to: [b] })).ok); assert.ok((await again.receive(await b.block(12))).ok); assert.equal(heard[0].length, 1);
});

const PEOPLE = 24, SEATS = 4, BLOCKS = 200;
test('24 lands of a real World: four are played through the tools for two hundred blocks; the node, one that only takes the blocks and the box answer and show the same; one restored from a copy goes on', { timeout: 110000 }, async (t) => {
  const people = await Promise.all(Array.from({ length: PEOPLE }, (_, i) => person(i))), founder = await person('founder'), charter = fs.readFileSync(new URL('../CHARTER.md', import.meta.url), 'utf8'), lands = { ...LAND_NUMBERS, ...claimNumbers({ every: 1, rename: 20 }) };
  const genesis = worldGenesis({ charter, founder: founder.pub, num: NUM, seed: seedOf(4), t0: T0, texts: ALL_TEXTS, lands }), gh = genesisHash(genesis);
  // one node writes for whoever's turn it is; another only takes the blocks
  let now = founder; const signer = { get pub() { return now.pub; }, sign: (text) => now.sign(text) }, A = await Node.create({ crypto: quickCrypto, genesis, signer }), B = await Node.create({ crypto: quickCrypto, genesis }), last = [null, null]; A.listen((x) => { last[0] = x; }); B.listen((x) => { last[1] = x; });
  const box = madeOf(seedOf(4), { more: { lands } }), rnd = dice(77), wait = new Map(), send = async (who, o) => { const x = await signOrder(who, gh, await A.nextSeq(who.pub), { entry: o.entry, input: canon(o.input), kind: 'call', program: o.program }), r = await A.submit(x); assert.ok(r.ok, J(r)); return orderHash(x); };
  const write = async () => { const holders = A.last.holders || []; now = holders.length ? people.find((p) => holders.includes(p.pub) && A.waitOf(p.pub) === 1) || founder : founder; const r = await A.author(); assert.ok(r.ok, J(r)); const y = await B.receive(r.text); assert.ok(y.ok, J(y)); return JSON.parse(r.text); };
  while (A.head.height < box.height) await write(); assert.deepEqual(unlike(keysAt(null, A), keysOf(box.state.pairs())).slice(0, 3), []); const start = A.head.height; // the World is made
  const seats = people.slice(0, SEATS).map((who) => ({ asked: new Set(), mirror: new Mirror(), seat: new Seat({ get: (k) => A.read(k), texts: box, who: who.pub }), who })), watch = [A, B].map((n) => new Page({ get: (k) => n.read(k), who: people[0].pub })), look = watch.map(() => new Mirror());
  for (const s of seats) s.mirror.take(copy(s.seat.open({ genesis: gh, hash: A.head.hash, height: A.head.height }))); watch.forEach((p, i) => look[i].take(copy(p.open({ genesis: gh, hash: A.head.hash, height: A.head.height }))));
  let id = 0, answers = 0, taken = 0, second = 0, compared = 0, C = null; const heard = (s, list) => { for (const x of list) { assert.ok(s.asked.delete(x.id), 'answered once'); answers++; if (x.ok) taken++; else assert.ok(!BARE.test(theirs(x.error)) || /null/.test(x.error), x.error); } if (s.seat.lastError) throw s.seat.lastError; };
  const ask = (s, what) => { const k = 'c' + ++id; s.asked.add(k); heard(s, s.seat.call(k, what, second)); };
  const block = async () => {
    for (const s of seats) { const n = s.seat.next(second); heard(s, n.answers); for (const o of n.orders) s.seat.signed(o.key, await send(s.who, o)); }
    for (const p of people.slice(SEATS)) { const plot = A.read(`${CLAIMS}/of/${p.pub}`); if (plot !== undefined && plot !== null) await send(p, { entry: 'turn', input: {}, program: `${LAND}.${p.pub}` }); else if (!wait.has(p) || wait.get(p) < second) { wait.set(p, second + 1 + rnd(9)); await send(p, { entry: 'claim', input: { name: 'P' + people.indexOf(p) }, program: CLAIMS }); } }
    const b = await write(); second++; const [x, y] = last; assert.deepEqual(y, x, 'the node that takes the block tells the same'); assert.equal(x.height, b.height);
    // the box, given the same lots and orders: the same answers
    if (b.draw !== undefined) box.lot = (m) => lotOf(b.draw, m.to, m); box.block(); assert.equal(box.height, b.height); b.orders.forEach((o, i) => { const r = box.call(o.program, o.entry, JSON.parse(o.input), o.signer), z = x.orders[i]; assert.deepEqual([z.hash, z.signer, z.ending, z.reason, z.result, z.text], [orderHash(o), o.signer, r.ending, r.reason, r.result === null ? '' : canon(r.result), r.text || ''], `block ${b.height}: ${o.program} ${o.entry}`); compared++; }); box.known();
    for (const s of seats) { const r = s.seat.heard(x, second); for (const m of [...r.states, ...r.messages]) if (m) wellMade(m, s.who.pub); s.mirror.take(copy(r.states)).take(copy(r.messages)); heard(s, r.answers); }
    const [p, q] = watch.map((w, i) => { const r = w.block({ hash: b.height + '', height: b.height, orders: last[i].orders }); look[i].take(copy(r.states)).take(copy(r.messages)); return r; }); assert.deepEqual(q, p, 'both pages are told the same');
    if (C) { assert.ok((await C.node.receive(J(b))).ok); const r = C.seat.heard(C.last, second); C.mirror.take(copy(r.states)).take(copy(r.messages)); assert.deepEqual(shown(C.mirror), shown(seats[1].mirror), 'who came by a copy sees what who was there sees'); }
  };
  ask(seats[0], { name: 'Player 0', t: 'join' }); let all = 0;
  while (all < PEOPLE) { assert.ok(second < 230, 'all have a land by now: ' + all); for (const [i, s] of seats.entries()) if (s.seat.page.plot === null && s.asked.size === 0) ask(s, { name: 'Player ' + i, t: 'join' }); await block(); all = [...box.owners.keys()].filter((p) => box.begun(p)).length; }
  t.diagnostic(`24 lands after ${A.head.height} blocks`);
  for (let i = 0; i < BLOCKS; i++) {
    for (const s of seats) for (let k = 0; k < 2 && rnd(3) > 0; k++) ask(s, drawnCall(rnd, s.seat, ['Player 0', 'player 1', 'P7'])); await block();
    if (C === null && A.keeps && [...Array(61).keys()].some((d) => A.keeps(A.head.height - d))) {
      let h = A.head.height; while (!A.keeps(h)) h--; const node = await Node.create({ crypto: quickCrypto, genesis }), got = await node.copyOf(await A.copy(h)); if (!got.ok) continue; const c = { mirror: new Mirror(), node, seat: new Seat({ get: (k) => node.read(k), memory: copy(seats[1].seat.page.memory), texts: box, who: people[1].pub }) }; node.listen((x) => { c.last = x; }); for (let k = 1; k <= start; k++) assert.ok((await node.receive(await A.block(k))).ok);
      c.mirror.take(copy(c.seat.open({ genesis: gh, hash: node.head.hash, height: start }))); assert.ok((await node.takeCopy(got)).ok); assert.equal(c.last.kind, 'copy'); const r = c.seat.heard(c.last, second); assert.deepEqual([r.states, r.messages.slice(0, 3).map((m) => m.t)], [[], ['welcome', 'state', 'chain']]); c.mirror.take(copy(r.messages));
      for (let k = h + 1; k <= A.head.height; k++) { assert.ok((await node.receive(await A.block(k))).ok); const x = c.seat.heard(c.last, second); c.mirror.take(copy(x.states)).take(copy(x.messages)); } C = c;
    }
  }
  for (let i = 0; i < 30 && seats.some((s) => s.asked.size); i++) await block(); assert.equal(seats.reduce((n, s) => n + s.asked.size, 0), 0, 'every call has its answer');
  assert.ok(C !== null, 'one came by a copy'); assert.deepEqual(unlike(keysAt(null, A), keysOf(box.state.pairs())).slice(0, 3), []); t.diagnostic(`${second} blocks, ${compared} orders, ${id} calls, ${taken} of ${answers} taken`); assert.ok(taken > 100 && compared > 24 * BLOCKS);
});
