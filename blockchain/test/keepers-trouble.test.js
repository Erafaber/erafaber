// What must not reach the player, and what must (src/keeper.js, EVENTS): no text of another computer, however hostile, is told as a trouble of the storage or throws; a storage that fails is told once, again after ten minutes and
// once when it is over; an order has an answer also when the page closes. In simulated time (keepers-sim.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { canon } from '../src/canon.js';
import { signOrder } from '../src/chain.js';
import { hash } from '../src/crypto.js';
import { LIVE } from '../src/limits.js';
import { MemoryStorage } from '../src/node.js';
import { person } from './keepers-bench.js';
import { say } from './keepers-liars.js';
import { dice, settled, told, world } from './keepers-sim.js';
import './shelf-sim.js';

const MIN = 60000, call = (entry = 'add') => ({ entry, input: '1', kind: 'call', program: 'chain.register' });
/** A storage that fails while `bad(name)` says so. */
class Moody extends MemoryStorage { bad = () => false; async put(n, t) { if (this.bad(n)) throw new Error('the disk is full'); return super.put(n, t); } }

test('orders whose text no block could hold (a fraction, lists 20,000 deep, 300 deep, a number too large), of a key without a land and of a land: refused as a bad message, and no player hears of it', async () => {
  const S = await world(3, { ms: MIN, seed: 'hostile order' }), liar = await person(99); S.liars.set(99, { keeper: { take: () => '' }, pub: liar.pub });
  const deep = (n) => '['.repeat(n) + ']'.repeat(n), next = S.live.get(0).node.seqs(S.W.pub(1)).next + 3;
  for (const [who, seq] of [['ab'.repeat(32), 1], ['cd'.repeat(32), 4], [S.W.pub(1), next]]) for (const x of ['0.5', '1e300', deep(20000), deep(300), '{"a":' + deep(5000) + '}']) for (const from of [99, 1]) { S.send(from, null, 'order\n{"signer":"' + who + '","seq":' + seq + ',"x":' + x + '}'); await S.run(200); }
  for (const x of S.live.values()) { assert.equal(told(x, 'trouble').length, 0); assert.equal(x.keeper.stats.threw, 0); assert.equal(x.keeper.stats.failed, 0); } assert.ok(S.live.get(0).keeper.stats.refused.shape >= 25);
  S.liars.clear(); assert.deepEqual((await settled(S)).faults, []);
});

test('5,000 messages of every kind with fields of every wrong sort, among them orders well signed by the one who sends them: none throws, none is told as a trouble, and the World goes on', { timeout: 100000 }, async (t) => {
  const S = await world(4, { every: 6000, ms: 100000, seed: 'fuzz' }), x = S.live.get(0), n = x.node, liar = await person(99), rnd = dice('fuzz'), pick = (l) => l[Math.floor(rnd() * l.length)], gh = n.genesisHash;
  const odd = [null, 0, -1, 0.5, 1e300, '', 'x', 'constructor', '__proto__', [], {}, [[]], [null], { a: 1 }, true, hash('x'), 'a'.repeat(128), [[0, hash('x')]], [[30, [{ land: S.W.pub(1), sig: 'a'.repeat(128) }]]], JSON.parse('['.repeat(3000) + ']'.repeat(3000)), JSON.parse('{"__proto__":{"a":1}}'), 9007199254740991];
  const spoil = (v, depth = 0) => { if (depth > 3 || v === null || typeof v !== 'object' || rnd() < 0.3) return pick(odd); const c = Array.isArray(v) ? [...v] : { ...v }, k = pick(Object.keys(c)); if (k === undefined) return pick(odd); const r = rnd(); if (r < 0.1 && !Array.isArray(c)) delete c[k]; else if (r < 0.2 && !Array.isArray(c)) c[pick(['more', 'at', 'marks', 'draw'])] = pick(odd); else c[k] = spoil(c[k], depth + 1); return c; };
  const kinds = [call(), { kind: 'propose', name: 'p', program: 'thing.x', size: 'rule', source: 'fn main(x) { return 0; }', reach: { read: ['a'], write: [] }, cases: [] }, { kind: 'install', name: 'p', reach: {}, source: 'fn main(x) { return 0; }' }, { kind: 'ballot', choice: 'yes', vote: 1 }, { kind: 'vote', proposal: 1, answers: [] }, { kind: 'delegate', consent: 'a'.repeat(128), key: hash('k') }, { kind: 'enroll' }, { kind: 'replace', proposal: 1, seat: 0 }, { kind: 'unlink', a: 'chain.register', b: 'x.y' }, { kind: 'withdraw', amount: 1 }];
  const kindsSeen = new Set(), threw = [];
  for (let k = 0; k < 5000; k++) {
    const h = n.head.height, head = { at: n.last.at, hash: n.head.hash, height: h }, text = await n.block(h - Math.floor(rnd() * Math.min(20, h - n.held.from + 1))), block = JSON.parse(text), from = rnd() < 0.5 ? liar.pub : S.W.pub(1 + Math.floor(rnd() * 3)), held = n.hashAt(30) ?? n.head.hash;
    const line = { ask: { from: [[h, n.head.hash]], id: k }, block: { at: head.at + 1, by: from, hash: hash('b' + k), height: h + 1, prev: n.head.hash }, head, hi: head, mark: { hash: held, height: 30, land: from, sig: 'a'.repeat(128) }, none: { head, id: k }, page: { after: h, head: { ...head, height: h + 2 }, id: k, last: [h + 1, hash('l')], marks: [[30, []]], more: false } };
    const kind = pick([...Object.keys(line), 'order', 'order', 'block', 'answer', 'answer']); kindsSeen.add(kind); let m;
    if (kind === 'order') { let o; try { o = await signOrder(liar, gh, n.seqs(liar.pub).next, spoil(pick(kinds)) ?? {}); } catch { o = { ...call(), seq: n.seqs(liar.pub).next + Math.floor(rnd() * 3), sig: 'a'.repeat(128), signer: liar.pub, [pick(['input', 'more', 'program'])]: spoil([0.5, [0.5]]) }; } m = 'order\n' + JSON.stringify(o); }
    else if (kind === 'answer') {
      // the answer to a question it asked: a head nobody knows first
      x.keeper.take(from, say('head', { at: head.at, hash: hash('far' + k), height: h + 3 })); let asked = null; S.watch = (who, to, what, t2) => { if (who === 0 && what === 'ask') asked = { q: JSON.parse(t2.split('\n')[1]), to }; return !(who === 0 && what === 'ask'); }; await S.run(1000); S.watch = null; if (asked === null) continue;
      const who = [...S.live.values()].some((y) => y.pub === from) ? from : liar.pub, b = spoil(block); let body; try { body = canon(b); } catch { body = JSON.stringify(b); }
      m = say('page', { after: h, head: { at: head.at, hash: hash('far' + k), height: h + 3 }, id: asked.q.id, last: [h + 1, hash('l')], marks: [], more: false }).concat('\n', body); x.keeper.take(who, m); await S.run(50); continue;
    } else { const l = rnd() < 0.7 ? spoil(line[kind]) : line[kind], body = rnd() < 0.5 ? JSON.stringify(spoil(block)) : text; m = kind + '\n' + JSON.stringify(l) + (['block', 'page'].includes(kind) ? '\n' + body : ''); }
    x.keeper.take(from, m); if (k % 5 === 0) await S.run(200);
    if (x.keeper.stats.threw > threw.length) { threw.push(m.slice(0, 200) + ' ' + x.keeper.lastError.stack); }
  }
  t.diagnostic(JSON.stringify({ kinds: kindsSeen.size, refused: x.keeper.stats.refused })); assert.deepEqual(threw.slice(0, 3), []); assert.deepEqual(told(x, 'trouble'), []); await S.run(MIN); assert.ok(S.one());
});

test('an order given to a computer that stops before its turn comes is answered, and so is one given after; both say why, and neither is in the World later', async () => {
  const S = await world(2, { ms: MIN, orders: false, seed: 'stop' }), x = S.live.get(0), y = S.live.get(1), answers = [];
  x.keeper.take(y.pub, say('hi', { at: 1, hash: 'a'.repeat(64), height: 1 })); for (let k = 0; k < 3; k++) x.keeper.order(call()).then((r) => answers.push(r)); x.keeper.stop(); await S.run(1000);
  x.keeper.order(call()).then((r) => answers.push(r)); await S.run(1000); assert.deepEqual(answers.map((r) => [r.ok, r.why]), Array(4).fill([false, 'stopped'])); for (const r of answers) assert.match(r.text, /open the World again/);
  // one already on its way when it stops is given: it says so, and the World takes it when the page opens again
  x.keeper.start(); await S.run(20000); let given = null; const sign = x.node.submit.bind(x.node); x.node.submit = async (o) => { x.keeper.stop(); return sign(o); }; x.keeper.order(call('note')).then((r) => { given = r; }); await S.run(1000); x.node.submit = sign; assert.equal(given.ok, true);
  const was = x.node.seqs(x.pub).last; x.keeper.start(); await S.run(30000); assert.equal(y.node.seqs(x.pub).last, was + 1); assert.deepEqual((await settled(S)).faults, []);
});

test('a computer stopped while it is busy, with a look at the clock waiting, and started again lives on', async () => {
  const S = await world(2, { ms: MIN, seed: 'busy' }), x = S.live.get(0), y = S.live.get(1), hear = x.node.hear.bind(x.node); let release; x.node.hear = async (m) => { await new Promise((r) => { release = r; }); return hear(m); };
  x.keeper.take(y.pub, say('mark', { hash: x.node.hashAt(30), height: 30, land: y.pub, sig: 'a'.repeat(128) })); await S.run(2000); x.node.hear = hear; x.keeper.stop(); x.keeper.start(); release(); await S.run(30000);
  assert.equal(x.keeper.info.phase, 'live'); assert.deepEqual((await settled(S)).faults, []);
});

test('a storage that keeps nothing for 25 minutes: told once, again after 10 and 20, and once when it is over; info says it meanwhile; the player\'s order given then is kept as soon as it can be', async () => {
  const S = await world(3, { ms: MIN, orders: false, seed: 'disk' }); S.leave(2); const disk = new Moody(), x = await S.join(2, { storage: disk }); await S.run(MIN); assert.equal(x.keeper.info.trouble, null);
  disk.bad = () => true; const from = S.now, at = () => told(x, 'trouble').map((e) => [Math.round((e.when - (from - S.W.genesis.t0)) / MIN), e.over]); await S.run(30000); const r = await x.keeper.order(call()); await S.run(25 * MIN - 30000);
  assert.deepEqual(at(), [[0, false], [10, false], [20, false]]); assert.match(told(x, 'trouble')[0].text, /cannot be saved or read on this computer: the disk is full/); assert.match(x.keeper.info.trouble.error.message, /full/); assert.ok(x.keeper.info.trouble.since - from < 5000);
  disk.bad = () => false; await S.run(5 * MIN); assert.equal(told(x, 'trouble').length, 4); assert.deepEqual([told(x, 'trouble')[3].over, told(x, 'trouble')[3].error, x.keeper.info.trouble], [true, null, null]);
  assert.ok(S.one()); assert.ok(x.keeper.stats.failed > 50); assert.ok(!r.ok || (await disk.list('own/')).length > 0); assert.equal(LIVE.trouble, 10 * MIN);
});

test('only the state cannot be saved, or only the player\'s orders, or every second write: told once as well, over when it is written; a storage that comes and goes says no more than that', async () => {
  for (const [what, bad] of [['state', (n) => n.startsWith('point/')], ['orders', (n) => n.startsWith('own/')], ['now and then', () => k++ % 2 === 0]]) {
    var k = 0; const S = await world(3, { ms: MIN, seed: 'part of the disk ' + what }); S.leave(2); const disk = new Moody(), x = await S.join(2, { storage: disk }); await S.run(MIN); disk.bad = bad; await S.run(9 * MIN);
    assert.deepEqual(told(x, 'trouble').map((e) => e.over), [false], what); assert.ok(x.keeper.info.trouble !== null); if (what === 'state') assert.ok(x.node.unsaved.length > 0 && x.node.stats.unsaved >= 7); const head = x.node.head.height;
    disk.bad = () => false; await S.run(4 * MIN); assert.deepEqual(told(x, 'trouble').map((e) => e.over), [false, true], what); assert.equal(x.keeper.info.trouble, null); assert.ok(x.node.head.height > head + 200 && S.one(), what); assert.deepEqual(x.node.unsaved, []);
    if (what === 'orders') { const seqs = (await disk.list('own/')).map((n) => Number(n.slice(4))); assert.deepEqual(seqs, seqs.map((_, i) => seqs[0] + i), 'every order is kept in the end'); assert.ok(seqs.length > 100); }
  }
});

test('a computer woken while it runs the blocks it missed, right after the last one of a piece: it listens again, runs the rest and says nothing failed', async () => {
  const S = await world(3, { ms: MIN, orders: false, seed: 'woken' }); S.cut([[0], [1, 2]]); assert.ok((await S.live.get(0).keeper.order(call())).ok); const was = S.leave(0); S.heal(); await S.run(5 * MIN); // (an order of its own that nobody has: after every block it looks whether it is in)
  const x = await S.join(0, { start: false, storage: was.storage }); let ran = 0, woken = 0; const receive = x.node.receive.bind(x.node), seqs = x.node.seqs.bind(x.node); let last = false;
  x.node.receive = async (...a) => { const r = await receive(...a); last = r.ok && x.keeper.info.phase === 'listening' && ++ran % LIVE.run === 0; return r; };
  x.node.seqs = (who) => { if (last && woken < 3) { last = false; woken++; x.keeper.wake(); } return seqs(who); };
  x.keeper.start(); await S.run(90000);
  assert.equal(woken, 3); assert.deepEqual(told(x, 'trouble'), []); assert.deepEqual([x.keeper.stats.threw, x.keeper.stats.failed], [0, 0]); assert.ok(S.one());
});
