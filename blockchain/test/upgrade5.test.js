// What existed before row 9a keeps working on chain version 5 (blockchain/CONTRACT.md): the whole recorded scenario of
// review, planted judgements and the cut played on a chain of version 5; the two kinds of new version of a program that
// takes and sends messages, whose cases compare what each version sends; a program's id covers all it declares; and what
// the validator agent shows a judge of the inbox and of the entries' reach.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { CHAIN_REASON as R, signOrder, genesisHash } from '../src/chain.js';
import { programId } from '../src/registry.js';
import { compile, declareReach } from '../src/box.js';
import { entriesAndInbox } from '../src/declare.js';
import { MemoryChain } from '../agent/link.js';
import { userPrompt, ballotPrompt, judgedData, ballotData } from '../agent/prompt.js';
import { reviewScenario } from './review-scenario.js';
import { judgeKeys } from './judge-scenario.js';
import { yes } from './rules-scenario.js';
import { BELL, TICK, SENDER, installMine, proposeThing5, proposeRule5, messageBench } from './message-programs.js';

const A = 'a'.repeat(64), B0 = 'b'.repeat(64);

test('the recorded scenario of review, planted judgements, the cut and cancelled proposals holds on chain version 5, every check of it, in Era version 5', { timeout: 60000 }, async () => {
  // the scenario's checks lean on who its draws take; a chain's name changes them, and this one's fit it as its own chain's do
  const B = await messageBench(ed25519, { name: 'review on version 5: 13' });
  B.adapt = (f) => (f.era === undefined ? f : { ...f, era: 5, ...(f.reach ? { reach: JSON.parse(JSON.stringify(f.reach).replaceAll('{owner}/', '{self}/')) } : {}) });
  const r = await reviewScenario(ed25519, B);
  assert.deepEqual(r.checks.filter((c) => !c.ok).map((c) => c.what), []);
  assert.ok(r.checks.length >= 47);
  assert.equal(B.genesis.chain, 5);
});

const LOOP = '  let w = 0;\n  for i in range(0, 40) { w = w + i; }\n';
/** A relay: what it takes it counts, and sends on to the bell; `ask` does the same for an order. */
const RELAY = {
  name: 'relay',
  source: `// a relay: it counts what it takes and rings the bell for it
fn on(x) {
${LOOP}  let k = join([self(), "/n"], "");
  let n = 0;
  if exists(k) { n = read(k); }
  write(k, n + x.n);
  return send("thing.bell", {n: x.n + call("thing.bell:rings", self())}, null);
}
entry fn take(x) { on(x); if x.n > 9 { consume("gold", 1); } return stamp().number; }
entry fn ask(x) { return on(x); }
view fn look(x) { return {colour: "grey", from: stamp().from}; }
fn main(x) { return 0; }
`,
  reach: { read: ['thing.bell/*'], write: ['{self}/*'] },
  entries: { take: { read: ['thing.bell/by/*'], write: ['{self}/n'] } },
  inbox: { entry: 'take', fuel: 8000, queue: 100, sender: 10 },
};
const with_ = (from, to, more = {}) => { const source = RELAY.source.replace(from, () => to); assert.notEqual(source, RELAY.source); return { ...RELAY, source, ...more }; };
const CHEAP = with_(LOOP, '');
const cheap = (from, to) => { const source = CHEAP.source.replace(from, () => to); assert.notEqual(source, CHEAP.source); return { ...RELAY, source }; };
const caseOf = (entry, input, extra = {}) => ({ caller: A, entry, input: JSON.stringify(input), signer: A, state: {}, ...extra });
const CASES = [
  caseOf('ask', { n: 1 }),
  caseOf('ask', { n: 2 }, { state: { 'thing.relay/n': 5, 'thing.bell/by/thing.relay': 3 } }),
  caseOf('take', { n: 3 }, { caller: A + '.x', message: { block: 4, carry: {}, number: 2 } }),
  caseOf('take', { n: 10 }, { caller: A + '.x', signer: B0, message: { block: 4, carry: { gold: 1 }, number: 3 } }),
  caseOf('take', { n: 10 }, { caller: A + '.x', message: { block: 4, carry: {}, number: 4 } }), // faults on both
];

test('new versions of a program that takes and sends messages: the same behaviour, compared on what each version sends too (362), its cases closed; the inbox and the entries\' reach must be the same (353); a change of the view alone', { timeout: 60000 }, async () => {
  const B = await messageBench(ed25519, { people: 7, count: 2 });
  for (const i of [0, 1, 2, 3, 4]) await B.order(B.p(i), { kind: 'deposit', amount: 100, from: 'locked' });
  await B.order(B.p(6), installMine('s', SENDER));
  await B.block();
  const approve = async (n) => { for (const s of (await B.a.proposal(n)).jury) await B.order(B.keys.people.find((p) => p.pub === s.validator), { kind: 'vote', proposal: n, verdict: 'approve' }); const b = await B.block(); assert.equal((await B.a.proposal(n)).state, 'approved'); return b; };
  for (const p of [BELL, RELAY]) await B.order(B.p(0), proposeThing5(p));
  await B.block();
  await approve(1);
  await approve(2);
  const relay = async (n) => { await B.call(6, B.pub(6) + '.s', 'send_all', [['thing.relay', { n }, 1]]); await B.block(); return (await B.block()).block.messages.runs.find((r) => r.to === 'thing.relay'); };
  await relay(2);
  const old = await relay(2);
  assert.equal(old.ending, 0);

  const same = (p, cases = CASES) => ({ ...proposeThing5(p), change: 'same', cases });
  const bad = [
    [same(cheap('x.n + call', '1 + x.n + call')), R.differsMessages, 'the value it sends'],
    [same(cheap('return send("thing.bell", {n: x.n + call("thing.bell:rings", self())}, null);', 'let r = call("thing.bell:rings", self()); if x.n == 3 { return 1; } return send("thing.bell", {n: x.n + r}, null);')), R.differsMessages, 'none where the other sent one'],
    [same(cheap('consume("gold", 1);', '')), R.differsEnding, 'it does not take what the message carries'],
    [same({ ...CHEAP, inbox: { ...RELAY.inbox, queue: 99 } }), R.reachDiffers, 'another inbox'],
    [same({ ...CHEAP, entries: undefined }), R.reachDiffers, 'the entries\' reach gone'],
    [same(CHEAP, [caseOf('ask', { n: 1 }, { message: { block: 1, carry: {}, number: 1 } })]), R.casesBound, 'a message to an entry that is no inbox'],
    [same(CHEAP, [caseOf('ask', { n: 1 }, { state: { 'thing.other/n': 1 } })]), R.caseOutside, 'a key it does not reach'],
    [same(RELAY), R.alreadyInstalled, 'the same program'],
  ];
  for (const [f] of bad) await B.order(B.p(1), f);
  let b = await B.block();
  assert.deepEqual(b.reasons.map((r, i) => [bad[i][2], r]), bad.map((x) => [x[2], x[1]]));
  // the cheaper one, the same on every case: judged with its cases, and in force it takes the messages
  await B.order(B.p(1), same(CHEAP));
  b = await B.block();
  assert.deepEqual(b.reasons, [0]);
  const n = (await B.a.proposalsBy(B.pub(1)))[0], seat = (await B.a.waiting((await B.a.proposal(n)).jury[0].validator))[0];
  assert.deepEqual([seat.inbox, seat.entries, seat.replaces.inbox, seat.cases.map((c) => [c.ending, (c.messages || []).map((m) => m.value)])],
    [RELAY.inbox, RELAY.entries, RELAY.inbox, [[0, ['{"n":1}']], [0, ['{"n":5}']], [0, ['{"n":3}']], [0, ['{"n":10}']], [1, []]]]);
  const text = userPrompt(seat);
  for (const w of ['"inbox"', '"entries"', '"queue": 100', '"messages"', 'and every message sent,']) assert.ok(text.includes(w), w);
  await approve(n);
  const now = await relay(3);
  assert.ok(now.ending === 0 && now.fuel < old.fuel - 50, `${old.fuel} -> ${now.fuel}`);
  assert.equal((await B.a.view('thing.relay', 'look')).ending, 0);
  // the view alone; and a view version that changes what is sent is none
  const view = { ...CHEAP, source: CHEAP.source.replace('"grey"', '"blue"') };
  await B.order(B.p(2), { ...proposeThing5({ ...view, source: view.source.replace('x.n + call', 'x.n * 2 + call') }), change: 'view' });
  await B.order(B.p(2), { ...proposeThing5(view), change: 'view' });
  b = await B.block();
  assert.deepEqual(b.reasons, [R.codeDiffers, 0]);
  const m = (await B.a.proposalsBy(B.pub(2))).at(-1);
  await approve(m);
  assert.equal(JSON.parse((await B.a.view('thing.relay', 'look')).result).colour, 'blue');
  assert.equal((await relay(1)).ending, 0, 'and it still takes messages');
  assert.deepEqual(B.checks, []);
});

test('a program\'s id covers all it declares: its entries\' reach and its inbox change it, their absence leaves the id as it was made', () => {
  const p = compile(BELL.source, 5).program, reach = declareReach(BELL.reach, 5).reach;
  const id = (o) => { const x = entriesAndInbox(o, reach, p, { entries: 1, inbox: 2 }); assert.equal(x.reason, undefined, x.text); return programId(5, reach, BELL.source, x); };
  const all = [{}, { entries: BELL.entries }, { inbox: BELL.inbox }, { entries: BELL.entries, inbox: BELL.inbox }, ...['fuel', 'queue', 'sender'].map((k) => ({ inbox: { ...BELL.inbox, [k]: 7 } })), { entries: { ring: { write: ['{self}/*'] } } }, { entries: { ring: {} } }];
  assert.equal(new Set(all.map(id)).size, all.length);
  assert.equal(id({ inbox: { sender: 1000, queue: 1000, fuel: BELL.inbox.fuel, entry: 'ring' } }), id({ inbox: BELL.inbox }), 'the order of the fields is nothing');
  assert.equal(id({}), programId(5, reach, BELL.source));
});

test('the validator agent on a chain of version 5: a judge sees the inbox and the entries\' reach, of a thing and of a rule; a question of an earlier chain keeps its bytes', async () => {
  const keys = await judgeKeys(ed25519, 4, 'agent5'), P = keys.people;
  const chain = await MemoryChain.create({ author: keys.author, chain: 5, day: 2, faber: true });
  assert.equal(chain.genesis.chain, 5);
  const gh = genesisHash(chain.genesis);
  const send = async (k, f) => { const r = await chain.send(await signOrder(k, gh, await chain.node.nextSeq(k.pub), f)); assert.equal(r.ok, true, JSON.stringify(r)); };
  for (const k of P) await send(k, { kind: 'deposit', amount: 100, from: 'locked' });
  await chain.block();
  await send(P[0], proposeThing5(BELL));
  await send(P[0], proposeRule5({ ...TICK, inbox: { entry: 'main', fuel: 500, queue: 1, sender: 1 } }, true));
  const b = await chain.block();
  assert.deepEqual(b.block.receipts.map((r) => r.reason), [0, 0]);
  const seats = []; for (const k of P) for (const w of await chain.node.waiting(k.pub)) seats.push(w);
  const thing = judgedData(seats[0]);
  assert.deepEqual([thing.inbox, thing.entries], [BELL.inbox, BELL.entries]);
  assert.ok(userPrompt(seats[0]).includes('"sender": 1000'));
  const rule = (await chain.node.ballots(P[1].pub))[0];
  assert.equal(ballotData(rule).inbox.entry, 'main');
  assert.ok(ballotPrompt(rule).includes('"inbox"'));
  const { inbox, entries, ...older } = seats[0];
  assert.deepEqual(Object.keys(judgedData({ ...older, era: 4 })), ['name', 'era', 'reach', 'numbers', 'depends', 'source']);
  await send(P[1], yes(2));
  assert.deepEqual((await chain.block()).block.receipts.map((r) => r.reason), [0]);
});
