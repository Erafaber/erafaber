// The lot (blockchain/CONTRACT.md row 12a), chain version 8: an inbox that says `draw: true` is told by stamp() of 64 characters nobody chose,
// the hash of the block's draw and of what the chain knows the message by; the block that applies one carries its draw, no other does, and
// every node finds the same; a block that hides it, brings another or brings one that nothing needs is refused; and who may declare it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519, hash } from '../src/crypto.js';
import { CHAIN_REASON as R, blockHash, blockSigText, drawText, genesisShape, makeGenesis } from '../src/chain.js';
import { canon, parseCanon } from '../src/canon.js';
import { faberSeed } from '../src/faber.js';
import { compile, run } from '../src/box.js';
import { Node, MemoryStorage } from '../src/node.js';
import { programId } from '../src/registry.js';
import { linkBench, mine6 } from './link-programs.js';
import { SENDER } from './message-programs.js';
import { seedOf } from './copy-programs.js';

/** It keeps what stamp() said of each message: of the run itself, and of a program it calls while it applies it. */
const URN = (draw = true, more = {}) => ({
  source: `view fn inner(x) { return stamp(); }
entry fn take(v) {
  if v == "bad" { let r = null; return r.x; }
  let s = stamp();
  write(join([self(), "/said/", s.from, "/", s.number], ""), {stamp: s, inner: call(slice(v, 0, len(v)), 0)});
  return 0;
}
entry fn ask(x) { return stamp(); }
fn main(x) { return stamp(); }
`,
  reach: { write: ['{self}/*'] },
  inbox: { entry: 'take', fuel: 4000, queue: 50, sender: 20, ...(draw ? { draw: true } : {}), ...more },
});
const said = (B, to, from, n) => B.json(`${to}/said/${from}/${n}`), drawOf = (b) => parseCanon(b.text === undefined ? canon(b.block) : b.text).draw;

test('a message to an inbox that asks for a lot has one, another for each, the same on every node; the block that applies it carries its draw, and no other block does', async () => {
  const B = await linkBench(ed25519, { people: 4, chain: 8 }), urn = B.name(0, 'urn'), plain = B.name(0, 'plain'), s = (i) => B.name(i, 's'), echo = B.name(3, 'echo');
  await B.order(B.p(0), mine6('urn', URN()));
  await B.order(B.p(0), mine6('plain', { ...URN(false), source: URN(false).source + '// plain\n' }));
  await B.order(B.p(3), mine6('echo', { source: 'view fn main2(x) { return stamp(); }\nfn main(x) { return stamp(); }\n', reach: {} }));
  for (const i of [1, 2]) await B.order(B.p(i), mine6('s', SENDER));
  let b = await B.block();
  assert.deepEqual([b.reasons, 'draw' in b.block], [[0, 0, 0, 0, 0], false]);
  const view = echo + ':main2', drawn = [];
  // a message to an inbox that does not ask: no draw, and stamp() is what it was
  await B.call(1, s(1), 'send_all', [[plain, view, 1]]);
  b = await B.block(); assert.equal('draw' in b.block, false);
  b = await B.block(); assert.equal('draw' in b.block, false);
  assert.deepEqual(said(B, plain, s(1), 1), { inner: { block: 0, from: null, number: 0, payer: null }, stamp: { block: b.height - 1, from: s(1), number: 1, payer: null } });
  // two senders, two messages each, one of them bad: it is lost alone, and the others' lots do not move for being run again
  await B.call(1, s(1), 'send_all', [[urn, view, 2]]);
  await B.call(2, s(2), 'send_all', [[urn, view, 1], [urn, 'bad', 1]]);
  b = await B.block(); assert.equal('draw' in b.block, false, 'sent, not applied: nothing is drawn');
  const text = await (async () => { const r = await B.a.author(); for (const n of B.nodes.slice(1)) { const x = await n.receive(r.text); assert.equal(x.ok, true, x.why + ' ' + x.text); } return r.text; })();
  const block = parseCanon(text), seed = await B.keys.author.sign(drawText(B.gh, block.height));
  assert.equal(block.draw, seed);
  assert.deepEqual([block.messages.runs[0].count, block.messages.lost.map((x) => [x.from, x.number])], [3 + 1, [[s(2), 2]]]);
  for (const [from, n] of [[s(1), 2], [s(1), 3], [s(2), 1]]) {
    const x = said(B, urn, from, n), want = hash('erafaber-chain-lot:v1\n' + seed + '\n' + urn + '\n' + from + '\n' + n);
    assert.deepEqual(x.stamp, { block: block.height - 1, draw: want, from, number: n, payer: null });
    assert.deepEqual(x.inner, { block: 0, from: null, number: 0, payer: null }, 'a program called while it is applied is told nothing');
    assert.match(want, /^[0-9a-f]{64}$/); drawn.push(want);
  }
  assert.equal(new Set(drawn).size, 3);
  assert.equal(new Set(B.nodes.map((n) => n.head.hash)).size, 1);
  // an order that calls the program has none, in any entry
  for (const entry of ['ask', 'main']) { const o = { version: 6, name: 'a.b', reach: URN().reach, entry }; assert.deepEqual(JSON.parse(run(compile(URN().source, 6).program, '0', o).result), { block: 0, from: null, number: 0, payer: null }); }
  // the block after has nothing to draw; a node from a snapshot and one that replays all find the same
  b = await B.block(); assert.equal('draw' in b.block, false);
  const late = await Node.create({ genesis: B.genesis, crypto: ed25519 });
  for (let h = 1; h <= B.a.head.height; h++) { const r = await late.receive(await B.a.blockText(h)); assert.equal(r.ok, true, r.why); }
  assert.deepEqual([late.head.hash, late.head.state], [B.a.head.hash, B.a.head.state]);
  assert.deepEqual(B.checks, []);
});

test('a block that hides the draw its messages need, brings another, or brings one nothing needs is refused by every node, and changes nothing there', async () => {
  const B = await linkBench(ed25519, { people: 2, count: 2, chain: 8, seeds: [seedOf({ ...URN(), name: 'urn' })] }), s = B.name(1, 's'), node = B.nodes[1];
  const signed = async (b) => { b.sig = await B.keys.author.sign(blockSigText(blockHash(b))); return canon(b); };
  const forged = async (text, change) => { const b = parseCanon(text), was = canon(node.head); await change(b); const r = await node.receive(await signed(b)); assert.equal(canon(node.head), was); return [r.ok, r.why]; };
  await B.order(B.p(1), mine6('s', SENDER));
  await B.block();
  await B.call(1, s, 'send_all', [['chain.urn', 'chain.urn:inner', 1]]);
  let made = await B.a.author();
  assert.deepEqual(await forged(made.text, async (b) => { b.draw = await B.keys.author.sign(drawText(B.gh, b.height)); }), [false, 'draw']);
  assert.equal((await node.receive(made.text)).ok, true);
  made = await B.a.author();
  assert.notEqual(parseCanon(made.text).draw, undefined);
  assert.deepEqual(await forged(made.text, (b) => { delete b.draw; }), [false, 'draw']);
  assert.deepEqual(await forged(made.text, async (b) => { b.draw = await B.keys.author.sign(drawText(B.gh, b.height + 1)); }), [false, 'draw']);
  assert.equal((await node.receive(made.text)).ok, true);
  assert.equal(node.head.hash, B.a.head.hash);
});

test('who may declare it: `draw: true` on version 8 alone, in an order as in a seed; the id covers it, its readers see it, and without it a declaration is what it was', async () => {
  const B = await linkBench(ed25519, { people: 2, count: 2, chain: 8 }), offer = (inbox) => B.offer(B.p(0), mine6('urn', { ...URN(), inbox }));
  const box = URN().inbox;
  for (const draw of [false, 1, 'true', null, {}]) { const r = await offer({ ...box, draw }); assert.deepEqual([r.ok, r.why], [false, 'shape'], canon(draw)); }
  const both = { ...box, from: ['{self}'] };
  assert.equal((await offer(both)).ok, true);
  assert.deepEqual((await B.block()).reasons, [0]);
  const v = (await B.a.versions(B.name(0, 'urn')))[0];
  assert.deepEqual(v.inbox, { draw: true, entry: 'take', from: ['{self}'], fuel: 4000, queue: 50, sender: 20 });
  for (const chain of [5, 6, 7]) { const old = await linkBench(ed25519, { people: 1, count: 1, chain }), r = await old.offer(old.p(0), { ...mine6('urn', URN()), era: chain < 6 ? 5 : 6 }); assert.deepEqual([r.ok, r.why], [false, 'shape'], 'chain ' + chain); }
  const g = (p, chain = 8) => makeGenesis('x', 'd'.repeat(64), [faberSeed(6), seedOf({ ...p, name: 'urn' })], { chain, day: 2, charter: 'c' }), made = g(URN());
  assert.equal(genesisShape(made), '');
  assert.throws(() => g(URN(), 7), /seed program/);
  for (const draw of [false, 'true', 1]) { const x = structuredClone(made); x.seeds[1].inbox.draw = draw; assert.notEqual(genesisShape(x), ''); }
  const reach = made.seeds[1].reach, id = (inbox) => programId(6, reach, URN().source, { entries: null, inbox, links: null, copies: null }), bare = URN(false).inbox;
  assert.notEqual(id(made.seeds[1].inbox), id(bare));
  assert.equal('draw' in g(URN(false)).seeds[1].inbox, false);
});

test('a lot costs the characters it brings, and falls evenly', () => {
  const p = compile('entry fn take(v) { let s = stamp(); return 0; }\nfn main(x) { return 0; }', 6).program, m = { block: 1, carry: [], from: 'a.b', fuel: 1000, number: 1, payer: null, value: '0' };
  const of = (x) => run(p, '', { version: 6, name: 'c.d', reach: {}, entry: 'take', deliver: [x] }), a = of(m), b = of({ ...m, draw: 'a'.repeat(64) });
  assert.deepEqual([a.ending, b.ending, b.fuel - a.fuel], [0, 0, 32]);
  assert.ok(b.memory > a.memory);
  for (const draw of ['', 'a'.repeat(65), 7]) assert.equal(of({ ...m, draw }).ending, 5);
  // the plot of a claim is a lot's first 48 bits modulo the free ones (game/claims.era): 24,000 lots over 24
  const n = Array(24).fill(0); for (let i = 1; i <= 24000; i++) n[parseInt(hash('erafaber-chain-lot:v1\nx\nchain.claims\nchain.claims\n' + i).slice(0, 12), 16) % 24]++;
  const chi = n.reduce((s, k) => s + (k - 1000) ** 2 / 1000, 0); assert.ok(chi < 49.7, 'chi squared of 23 degrees: ' + chi); // 0.1 %
});
