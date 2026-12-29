// What one sender can make a node do (src/keeper.js; blockchain/CONTRACT.md, "Row 12c2"): endless questions, orders, blocks and marks, by a land and by thousands of keys that hold none. The node's work for them stays within what its
// limits say, its memory of them too, and the World goes on at a block a second.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hash } from '../src/crypto.js';
import { KEEPERS, LIVE } from '../src/limits.js';
import { Gang, say } from './keepers-liars.js';
import { quickCrypto } from './keepers-bench.js';
import { Sim, settled } from './keepers-sim.js';
import './shelf-sim.js';

const counting = () => { const c = { n: 0, signer: quickCrypto.signer, verify: async (...a) => { c.n++; return quickCrypto.verify(...a); } }; return c; };
/** Land 0's work in `seconds` while `flood(k)` gives [from, text] pairs, all at once, every 100 ms. */
async function under(seed, seconds, flood) {
  const S = await new Sim({ seed }).found(5), work = counting(); for (let i = 0; i < 4; i++) await S.join(i, i === 0 ? { crypto: work } : {}); const G = await Gang.make(S, [4], { alive: false }); await S.run(60000);
  const x = S.live.get(0), before = { at: x.node.head.height, checks: work.n, sent: S.traffic.messages, stats: JSON.parse(JSON.stringify(x.keeper.stats)) }; let given = 0; const why = {}, sent = [];
  S.watch = (from, to, kind) => { if (from === 0 && !['block', 'mark', 'order', 'hi'].includes(kind)) sent.push(kind); return true; };
  for (let k = 0; k < seconds * 10; k++) { for (const [from, text] of flood(k, S, G)) { given++; const r = x.keeper.take(from, text); why[r] = (why[r] ?? 0) + 1; } await S.run(100); }
  S.watch = null; const r = { answers: sent.length, blocks: x.node.head.height - before.at, checks: work.n - before.checks, given, why, x }; S.liars.clear(); return { ...r, S, end: async () => assert.deepEqual((await settled(S)).faults, []) };
}

test('a land asks for blocks and heads a thousand times a second: a few a second are answered, the rest cost a glance', async (t) => {
  const r = await under('asks', 30, (k, S, G) => { const me = S.W.pub(4), n = G.node; return Array.from({ length: 100 }, (_, i) => [me, [say('ask', { from: [[0, n.genesisHash]], id: i }), say('hi', { at: 1, hash: n.genesisHash, height: 0 })][i % 2]]); });
  t.diagnostic(JSON.stringify({ given: r.given, answers: r.answers, ...r.why })); assert.ok(r.given >= 30000 && r.answers <= LIVE.answers + LIVE.answerRate * 31, String(r.answers)); assert.ok(r.blocks >= 28); await r.end();
});

test('thousands of keys without a land ask, offer blocks and heads: together they are one sender, and what is remembered of them is 32 names', async (t) => {
  const r = await under('strangers', 30, (k, S, G) => Array.from({ length: 60 }, (_, i) => { const from = hash('stranger ' + k + ' ' + i), h = hash('x' + k + i), at = Math.floor((S.now - S.W.genesis.t0) / 1000); return [from, [say('head', { at, hash: h, height: 90 + i }), say('ask', { from: [[0, G.node.genesisHash]], id: i }), say('block', { at, by: from, hash: h, height: G.node.head.height + 1, prev: G.node.head.hash }, '{}'), say('mark', { hash: h, height: 30, land: from, sig: 'a'.repeat(128) })][i % 4]]; }));
  t.diagnostic(JSON.stringify({ given: r.given, answers: r.answers, checks: r.checks, asked: r.x.keeper.stats.asked, ...r.why })); assert.ok(r.why['too many'] > r.given * 0.8); assert.ok(r.answers <= 2 * (LIVE.answers + LIVE.answerRate * 31) + 60); assert.ok(r.blocks >= 28, String(r.blocks)); assert.ok(r.x.keeper.remembered.peers <= KEEPERS.lands + LIVE.peers && r.x.keeper.remembered.strangers <= LIVE.peers); await r.end();
});

test('a land sends good orders without end, orders with gaps, and orders badly signed: its place in the queue is 64, those with gaps 8, and signatures are checked only after the cheap checks', async (t) => {
  const { order } = await import('./keepers-bench.js'), S0 = await new Sim({ seed: 'x' }).found(5), good = []; for (let i = 0; i < 3000; i++) good.push(JSON.stringify(await order(S0.W.people[4], S0.W.gh, 2 + i, 'note', i)));
  const r = await under('orders', 20, (k, S) => Array.from({ length: 30 }, (_, i) => { const o = JSON.parse(good[(k * 10 + i) % 3000]); return [S.W.pub(4), 'order\n' + JSON.stringify(i % 3 === 0 ? o : i % 3 === 1 ? { ...o, seq: o.seq + 900 } : { ...o, sig: 'b'.repeat(128) })]; }));
  t.diagnostic(JSON.stringify({ given: r.given, checks: r.checks, queue: r.x.node.queueLength, ...r.why })); assert.ok(r.blocks >= 18); assert.ok(r.checks < 20 * (LIVE.rate + 25) + LIVE.burst, String(r.checks)); assert.ok(r.x.keeper.remembered.early <= KEEPERS.lands * LIVE.early); await r.end();
});

test('orders as long as may be passed on whose one before never comes, of forty signers that hold no land and of one that does, well signed and not, and blocks of megabytes that follow nothing: what is kept of them stays within its characters', { timeout: 60000 }, async (t) => {
  const { order, person } = await import('./keepers-bench.js'), S = await new Sim({ orders: false, seed: 'megabytes' }).found(3), x = await S.join(0), y = await S.join(1); await S.run(20000); const pad = 'x'.repeat(LIVE.order - 600), from = (await person(99)).pub, most = { earlyChars: 0, looseChars: 0 };
  const give = async (who, text) => { x.keeper.take(who, text); await S.run(260); const r = x.keeper.remembered; for (const k of Object.keys(most)) most[k] = Math.max(most[k], r[k]); };
  for (let s = 0; s < 40; s++) { const who = await person(200 + s); for (const seq of [2, 3]) { const o = await order(who, S.W.gh, seq, 'note', pad); await give(from, 'order\n' + JSON.stringify(o)); await give(from, 'order\n' + JSON.stringify({ ...o, seq: seq + 3 })); await give(from, 'order\n' + JSON.stringify({ pad, seq, signer: hash('nobody ' + s) })); } }
  assert.ok(most.earlyChars > 1000000 && most.earlyChars <= LIVE.earlyStrangers, JSON.stringify(most)); const strangers = x.keeper.remembered.early; assert.ok(strangers >= 1);
  for (let seq = 3; seq < 11; seq++) await give(S.W.pub(1), 'order\n' + JSON.stringify(await order(S.W.people[1], S.W.gh, seq, 'note', pad))); assert.ok(x.keeper.remembered.early - strangers >= 1); assert.ok(most.earlyChars <= LIVE.earlyStrangers + LIVE.earlyOwn, JSON.stringify(most));
  const at = Math.floor((S.now - S.W.genesis.t0) / 1000), long = 'y'.repeat(LIVE.block - 1000); for (let k = 0; k < 24; k++) { const who = k % 2 ? from : S.W.pub(1); await give(who, say('block', { at, by: who, hash: hash('b' + k), height: x.node.head.height + 3, prev: hash('p' + k) }, long)); await S.run(240); } await S.run(20000);
  t.diagnostic(JSON.stringify(most)); assert.ok(most.looseChars >= 4000000 && most.looseChars <= LIVE.looseChars); assert.ok(y.node.head.height > 100 && S.one()); assert.deepEqual((await settled(S)).faults, []);
});

test('texts that are no message, too long, of another kind, answers nobody asked for: refused by their first letters', async () => {
  const r = await under('texts', 5, (k, S) => ['', 'x', 'hi', 'hi\n', 'hi\n{}', 'constructor\n{}', '__proto__\n{}', 'hi\n' + 'a'.repeat(300), 'page\n{}', 'mark\nnull', 'ask\n[]', 'ask\n{"from":[],"id":1}', 'order\n5', 'order\nnull', 'block\n{}\n{}\n{}', 7, null, undefined, { a: 1 }].map((text) => [S.W.pub(4), text]));
  assert.ok(r.why.shape > 0 && r.why.kind > 0 && r.why.size > 0 && r.why['not asked'] > 0); assert.ok(r.blocks >= 4); assert.equal(r.x.tells.filter((e) => e.type === 'trouble').length, 0); await r.end();
});
