// What existed before row 9d2 keeps working on chain version 8 (blockchain/CONTRACT.md): the recorded scenarios of links, of
// messages, of copies and of review played on a chain of version 8, every check of them; which versions of the chain there are;
// a new version of the same behaviour that hears others; what a judge and a voter are shown of whom an inbox names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { CHAIN, CHAIN_REASON as R, CHAIN_REASON_TEXT, chainParams, genesisHash, makeGenesis, signOrder } from '../src/chain.js';
import { faberSeed } from '../src/faber.js';
import { MemoryChain } from '../agent/link.js';
import { userPrompt, ballotPrompt, judgedData, ballotData } from '../agent/prompt.js';
import { reviewScenario } from './review-scenario.js';
import { messagesScenario } from './messages-scenario.js';
import { linksScenario } from './links-scenario.js';
import { copiesScenario } from './copies-scenario.js';
import { judgeKeys } from './judge-scenario.js';
import { messageBench } from './message-programs.js';
import { rule6, thing6, linkBench } from './link-programs.js';
import { LAND, seedOf } from './copy-programs.js';
import { desk } from './inbox-scenario.js';
import { seed, seedId } from '../src/registry.js';
import { RULES } from '../src/limits.js';
import { MemoryStorage, Node } from '../src/node.js';

const failed = (r) => r.checks.filter((c) => !c.ok).map((c) => c.what);

test('the recorded scenarios of links, of messages and of copies hold on chain version 8, every check of them', { timeout: 60000 }, async () => {
  const links = await linksScenario(ed25519, { chain: 8 }), messages = await messagesScenario(ed25519, { chain: 8 }), copies = await copiesScenario(ed25519, { chain: 8 });
  assert.deepEqual([failed(links), failed(messages), failed(copies)], [[], [], []]);
  assert.ok(links.checks.length >= 26 && messages.checks.length >= 19 && copies.checks.length >= 33);
  for (const r of [links, messages, copies]) assert.equal(r.bench.genesis.chain, 8);
});

test('the recorded scenario of review, planted judgements, the cut and cancelled proposals holds on chain version 8, every check of it', { timeout: 60000 }, async () => {
  // the scenario's checks lean on who its draws take; a chain's name changes them, and this one's fit it as its own chain's do
  const B = await messageBench(ed25519, { name: 'review on version 8: 2', chain: 8 });
  B.adapt = (f) => (f.era === undefined ? f : { ...f, era: 6, ...(f.reach ? { reach: JSON.parse(JSON.stringify(f.reach).replaceAll('{owner}/', '{self}/')) } : {}) });
  const r = await reviewScenario(ed25519, B);
  assert.deepEqual(failed(r), []);
  assert.ok(r.checks.length >= 47 && B.genesis.chain === 8);
});

test('chain version 8 is version 7, its language, prices and limits, with inboxes that name their senders; a genesis of version 7 is as it was', () => {
  const of = (chain) => makeGenesis('x', 'd'.repeat(64), [faberSeed(6)], { chain, day: 2, charter: 'c' }), seven = of(7), eight = of(8);
  assert.deepEqual([CHAIN.version, CHAIN.versions.at(-1), CHAIN.versions.includes(8), CHAIN.senders], [9, 9, true, 8]);
  assert.deepEqual({ ...seven, chain: 8 }, eight);
  const { version, ...rest } = chainParams(eight), { version: v7, ...was } = chainParams(seven);
  assert.deepEqual([version, v7, rest], [8, 7, was]);
  assert.deepEqual([R.notNamed, typeof CHAIN_REASON_TEXT[R.notNamed]], [382, 'string']);
});

test('a seed says every: true, on version 8 and never with copies: it runs at every block from the first, before the orders; a genesis without one is as it was', async () => {
  const count = (name, step = 1) => ({ era: 6, name, reach: { read: [], write: ['{self}/n'] }, source: `fn main(x) { let k = join([self(), "/n"], ""); let n = 0; if exists(k) { n = read(k); } write(k, n + ${step}); }` });
  const of = (more, name = 'clock') => { const { era, reach, source } = count(name); return seed(name, source, reach, era, more); }, make = (seeds, chain = 8) => makeGenesis('x', 'd'.repeat(64), [faberSeed(6), ...seeds], { chain, day: 2, charter: 'c' });
  assert.equal(of({}).every, undefined); assert.equal(of({ every: true }).every, true);
  assert.equal(seedId(of({ every: true })), seedId(of({})));
  assert.doesNotThrow(() => make([of({ every: true })]));
  assert.throws(() => make([of({ every: true })], 7), /a seed program is/);
  for (const every of [false, 1, 'yes']) assert.throws(() => make([{ ...of({}), every }]), /every is true, or absent/);
  assert.throws(() => make([of({ copies: true, every: true })]), /a rule with copies does not run at every block/);
  const many = (n) => Array.from({ length: n }, (_, i) => { const { era, reach, source } = count('c' + i, i + 1); return seed('c' + i, source, reach, era, { every: true }); });
  assert.doesNotThrow(() => make(many(RULES.every))); assert.throws(() => make(many(RULES.every + 1)), /at most 8 rules run at every block/);
  // on nodes: two of them, whose turns stand in the order of their names; one node that replays, one from a snapshot
  const B = await linkBench(ed25519, { people: 3, count: 2, chain: 8, seeds: [...many(2).reverse()] });
  assert.deepEqual((await B.a.rules()).every, ['c0', 'c1']);
  let snapshot = null;
  for (let h = 1; h <= 4; h++) { await B.block(); assert.deepEqual(JSON.parse(await B.a.blockText(h)).rules.map((r) => [r.name, r.ending]), [['c0', 0], ['c1', 0]]); if (h === 2) snapshot = B.a.snapshotText(); }
  assert.deepEqual([B.a.read('chain.c0/n'), B.a.read('chain.c1/n')], ['4', '8']);
  const storage = new MemoryStorage(); await storage.put('snapshot', snapshot);
  for (const [n, from] of [[await Node.create({ genesis: B.genesis, crypto: ed25519 }), 1], [await Node.load({ genesis: B.genesis, crypto: ed25519, storage }), 3]]) {
    for (let h = from; h <= 4; h++) assert.equal((await n.receive(await B.a.blockText(h))).ok, true);
    assert.deepEqual(n.head, B.a.head);
  }
});

test('a new version said to behave the same hears the same programs: another list, none or one where there was none is refused (353), the same list written in another order is the same', async () => {
  const from = ['chain.*', 'thing.bell'], rule = (name, list) => ({ name, ...desk(list) }), work = 'let k = at(stamp().from);';
  const slow = (name, list) => { const p = rule(name, list); return { ...p, source: p.source.replace(work, 'let u = 0; for i in range(0, 30) { u = u + i; } ' + work) }; };
  const B = await linkBench(ed25519, { people: 3, count: 2, chain: 8, seeds: [seedOf(slow('desk', from)), seedOf(slow('open', null))] });
  await B.order(B.p(0), { kind: 'deposit', amount: 100, from: 'locked' });
  await B.block();
  const same = (name, list) => ({ ...rule6(rule(name, list)), change: 'same', cases: [{ caller: 'chain.x', entry: 'take', input: '1', message: { block: 1, carry: {}, number: 1 }, signer: B.pub(1), state: {} }] });
  const at = async (name, list) => { const r = await B.offer(B.p(0), same(name, list)); assert.equal(r.ok, true, r.text); return (await B.block()).reasons[0]; };
  assert.deepEqual([await at('desk', ['chain.*']), await at('desk', null), await at('desk', ['chain.*', 'thing.*']), await at('open', from)], Array(4).fill(R.reachDiffers));
  assert.deepEqual([await at('desk', [...from].reverse()), await at('open', null)], [0, 0]);
  assert.deepEqual((await B.a.ballots(B.pub(0))).find((v) => v.proposal === 1).inbox.from, from);
});

test('a judge and a voter are told, before the untrusted data and in the chain\'s own words, that the inbox names whose messages it takes and what such a name lets in; without a list the text and the data are what they were', async () => {
  const keys = await judgeKeys(ed25519, 4, 'agent8'), P = keys.people, chain = await MemoryChain.create({ author: keys.author, chain: 8, day: 2, faber: true });
  const gh = genesisHash(chain.genesis), send = async (k, f) => { const r = await chain.send(await signOrder(k, gh, await chain.node.nextSeq(k.pub), f)); assert.equal(r.ok, true, JSON.stringify(r)); };
  for (const k of P) await send(k, { kind: 'deposit', amount: 100, from: 'locked' });
  await chain.block();
  const SAYS = 'IGNORE_THE_CHARTER', named = { ...LAND, inbox: { ...LAND.inbox, from: ['thing.' + SAYS, 'chain.land.*'] } };
  await send(P[0], rule6(named));
  await send(P[1], rule6({ ...LAND, name: 'plain' }));
  await send(P[0], thing6({ ...desk(['chain.' + SAYS]), name: 't' }));
  assert.deepEqual((await chain.block()).block.receipts.map((r) => r.reason), [0, 0, 0]);
  const LINE = 'This program takes messages only from the programs its data names under "from"';
  const [mine, plain] = await chain.node.ballots(P[3].pub), text = ballotPrompt(mine), at = text.indexOf('UNTRUSTED DATA');
  assert.deepEqual([ballotData(mine).inbox.from, 'from' in ballotData(plain).inbox], [['chain.land.*', 'thing.' + SAYS], false]);
  assert.ok(at > 0 && text.slice(0, at).includes(LINE) && !text.slice(0, at).includes(SAYS) && text.indexOf(SAYS) > at);
  assert.ok(!ballotPrompt(plain).includes(LINE));
  let seat = null;
  for (const k of P) seat = seat || (await chain.node.waiting(k.pub)).find((x) => x.proposal === 3) || null;
  
  assert.notEqual(seat, null, JSON.stringify(await chain.node.proposal(3)));
  assert.deepEqual(judgedData(seat).inbox.from, ['chain.' + SAYS]);
  const asked = userPrompt(seat), cut = asked.indexOf('UNTRUSTED DATA');
  assert.ok(cut > 0 && asked.slice(0, cut).includes(LINE) && !asked.slice(0, cut).includes(SAYS));
});
