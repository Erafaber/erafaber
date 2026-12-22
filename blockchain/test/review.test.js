// The proof of delivery 6, second half (blockchain/CONTRACT.md, "Review"): the recorded scenario of
// review-scenario.js on three nodes with a short day (the invariant after every block on every node), its
// head recorded in review-head.json; the orders' shapes; a retired thing refused by name, by id and by a
// program; the count of a review's jury; the kept numbers; the cut of a deposit (more than there is, a part
// asked back, the locked part first); a node with one amount changed refusing the first block it prices
// differently; and the documents an AI is given.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ed25519, hash } from '../src/crypto.js';
import { canon } from '../src/canon.js';
import { StateStore } from '../src/state-store.js';
import { orderShape, readBlock } from '../src/chain.js';
import { REASON_V2 } from '../src/box.js';
import { Purse, FKEY, FIRST, FABER_NAME, supplyOf } from '../src/faber.js';
import { faberBench, DAY as FABER_DAY } from './faber-scenario.js';
import { propose as proposeThing, small } from './judge-scenario.js';
import { reviewDecision, keptNumbers, KEEP, RETIRE, STAYS } from '../src/review.js';
import { reviewScenario } from './review-scenario.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const RECORD_FILE = new URL('./review-head.json', import.meta.url);
const J = (v) => JSON.stringify(v);

let proof = null;
const theProof = async () => (proof = proof || await reviewScenario(ed25519));

test('the recorded scenario: three nodes on a chain with $FABER and no grant agree on every block of free and paid proposals, reviews that keep, retire and change, juries of two, cuts, planted judgements and a cancel; the invariant holds after every block on every node; late nodes reach the same head; its head is the recorded one', { timeout: 120000 }, async () => {
  const r = await theProof();
  const failed = r.checks.filter((c) => !c.ok).map((c) => c.what + ': got ' + J(c.got) + ', want ' + J(c.want));
  assert.deepEqual(failed, []);
  assert.ok(r.checks.length >= 45, r.checks.length + ' checks');
  const record = JSON.parse(fs.readFileSync(RECORD_FILE, 'utf8'));
  assert.deepEqual([r.head.height, r.head.hash, r.head.state, hash(r.heads.join('\n'))], [record.height, record.hash, record.state, record.heads], 'the recorded head (review-record.mjs)');
});

test('orders of review on a chain with $FABER: review, cancel, a vote that keeps or retires with what is wrong; none of them on a chain without it', () => {
  const base = { signer: 'b'.repeat(64), seq: 1, sig: 'c'.repeat(128) };
  const good = [
    { kind: 'review', program: 'thing.pot', ...base }, { kind: 'cancel', proposal: 3, ...base },
    { kind: 'vote', proposal: 2, verdict: 'keep', ...base }, { kind: 'vote', proposal: 2, verdict: 'retire', wrong: 'it leaks', ...base },
    { kind: 'vote', proposal: 2, verdict: 'retire', wrong: 'x'.repeat(1024), for: 'd'.repeat(64), ...base },
  ];
  for (const o of good) assert.equal(orderShape(o, 2, true), '', J(o));
  for (const o of good) assert.notEqual(orderShape(o, 2, false), '', 'without $FABER: ' + J(o));
  const bad = [
    { kind: 'review', ...base }, { kind: 'review', program: 'pot', ...base }, { kind: 'review', program: 'thing.pot', extra: 1, ...base },
    { kind: 'cancel', proposal: 0, ...base }, { kind: 'cancel', ...base },
    { kind: 'vote', proposal: 2, verdict: 'keep', wrong: 'x', ...base }, { kind: 'vote', proposal: 2, verdict: 'retire', ...base },
    { kind: 'vote', proposal: 2, verdict: 'retire', missing: 'x', ...base }, { kind: 'vote', proposal: 2, verdict: 'retire', wrong: '', ...base },
    { kind: 'vote', proposal: 2, verdict: 'retire', wrong: 'x'.repeat(1025), ...base }, { kind: 'vote', proposal: 2, verdict: 'refuse', wrong: 'x', ...base },
    { kind: 'vote', proposal: 2, verdict: 'approve', wrong: 'x', ...base }, { kind: 'vote', proposal: 2, verdict: 'retire', wrong: 'x', numbers: [{ name: 'a', value: 1 }], ...base },
  ];
  for (const o of bad) assert.notEqual(orderShape(o, 2, true), '', J(o));
  // a chain without $FABER keeps its votes as they were
  assert.equal(orderShape({ kind: 'vote', proposal: 2, verdict: 'refuse', missing: 'm', ...base }, 2, false), '');
});

test('the count of a review: of three, two that agree; of two, both, one of each stays; the numbers kept are the median of the keeping votes, of two the least favourable to the author', () => {
  const s = (verdict, numbers) => ({ validator: 'v', drawn: 1, ...(verdict === null ? {} : { vote: { verdict, ...(numbers ? { numbers } : {}) } }) });
  const cases = [
    [['keep', 'keep', null], KEEP], [['retire', 'correct', null], null], [['retire', 'retire', null], RETIRE], [['retire', 'keep', 'correct'], KEEP],
    [['keep', null], null], [['keep', 'correct'], KEEP], [['retire', 'retire'], RETIRE], [['retire', 'keep'], STAYS], [['retire', null], null],
  ];
  for (const [vs, want] of cases) assert.equal(reviewDecision(vs.map((v) => s(v))), want, J(vs));
  const rec = (jury) => ({ numbers: [{ favours: 'higher', name: 'cap', value: 12 }, { favours: 'lower', name: 'fee', value: 5 }], jury });
  assert.deepEqual(keptNumbers(rec([s('correct', [{ name: 'cap', value: 8 }]), s('correct', [{ name: 'cap', value: 9 }, { name: 'fee', value: 7 }]), s('keep')])), [{ name: 'cap', value: 9 }, { name: 'fee', value: 5 }], 'three: the median; a keep counts the value in force');
  assert.deepEqual(keptNumbers(rec([s('correct', [{ name: 'cap', value: 8 }, { name: 'fee', value: 4 }]), s('correct', [{ name: 'cap', value: 10 }, { name: 'fee', value: 6 }])])), [{ name: 'cap', value: 8 }, { name: 'fee', value: 6 }], 'two: the least favourable to the author');
  assert.deepEqual(keptNumbers(rec([s('keep'), s('retire'), s('keep')])), [{ name: 'cap', value: 12 }, { name: 'fee', value: 5 }], 'a retire is not a keeping vote');
});

test('the cut of a deposit: what is there when less, the locked part first, the part asked back shrinks to what is left (and goes with its index when nothing is); the totals keep the invariant', () => {
  const p = 'a'.repeat(64), st = new StateStore();
  const put = (pairs) => st.apply(pairs.map(([k, v]) => [k, v === null ? null : canon(v)]));
  put([[FKEY.deposit(p), 100], [FKEY.dlocked(p), 70], [FKEY.out(p), 95], [FKEY.due(p), 9], [FKEY.payAt(9, p), 1], [FKEY.who(p), { earned: 0, judged: 4 }], [FKEY.totals, { created: 100, cut: 0, deposit: 100, destroyed: 0, free: 0, locked: 0 }]]);
  let purse = new Purse(st);
  assert.equal(purse.cut(p, 20, { block: 3, by: 7, proposal: 2 }), 20);
  purse.uncount(p);
  st.apply(purse.writes());
  const g = (k) => st.get(k);
  assert.deepEqual([g(FKEY.deposit(p)), g(FKEY.dlocked(p)), g(FKEY.out(p)), g(FKEY.due(p)), g(FKEY.payAt(9, p))], ['80', '50', '80', '9', '1'], 'the locked part first; asked back 95 of 80 left: 80');
  assert.deepEqual(JSON.parse(g(FKEY.who(p))), { cuts: 1, earned: 0, judged: 3, last: { amount: 20, block: 3, by: 7, proposal: 2 }, lost: 20 });
  // a cut lowers what the World has earned (delivery chain-upgrades, 0a)
  assert.deepEqual(supplyOf(st), { created: 100, destroyed: 0, cut: 20, total: 80, free: 0, locked: 0, deposit: 80, earned: -20 });
  purse = new Purse(st);
  assert.equal(purse.cut(p, 500, { block: 4, by: 8, proposal: 5 }), 80, 'more than there is: what is there');
  st.apply(purse.writes());
  assert.deepEqual([g(FKEY.deposit(p)), g(FKEY.dlocked(p)), g(FKEY.out(p)), g(FKEY.due(p)), g(FKEY.payAt(9, p))], [undefined, undefined, undefined, undefined, undefined], 'nothing left: no withdrawal waits');
  assert.deepEqual(supplyOf(st), { created: 100, destroyed: 0, cut: 100, total: 0, free: 0, locked: 0, deposit: 0, earned: -100 });
  purse = new Purse(st);
  assert.equal(purse.cut(p, 20, { block: 5, by: 9, proposal: 6 }), 0, 'an empty deposit: a cut of nothing, counted');
  st.apply(purse.writes());
  assert.equal(JSON.parse(g(FKEY.who(p))).cuts, 3);
  // the price: nothing while what the World has earned is under young (delivery chain-upgrades: not the free $FABER in existence)
  const y = new StateStore();
  y.apply([[FKEY.totals, canon({ created: 999, cut: 0, deposit: 0, destroyed: 0, earned: 999, free: 999, locked: 0 })]]);
  assert.deepEqual([new Purse(y).priceOf(30, FIRST), new Purse(y).priceOf(30, { ...FIRST, young: 999 }), new Purse(y).priceOf(30, { ...FIRST, young: 0 })], [0, 30, 30]);
  const z = new StateStore(); // 999 free, all of it from starting amounts: nothing earned, young
  z.apply([[FKEY.totals, canon({ created: 999, cut: 0, deposit: 0, destroyed: 0, earned: 0, free: 999, locked: 0 })]]);
  assert.deepEqual([new Purse(z).priceOf(30, { ...FIRST, young: 999 }), new Purse(z).priceOf(30, { ...FIRST, young: 1 })], [0, 0]);
});

test('a thing a review retired is refused by name, by id and to a program that calls it (217), and its versions say retired; a later review of it is refused 342', { timeout: 120000 }, async () => {
  const p = await theProof(), a = p.bench.a;
  const v = await a.versions('thing.pot');
  assert.deepEqual(v.map((x) => x.state), ['retired']);
  assert.equal((await a.view('thing.pot', 'view', 'null')).reason, REASON_V2.retired);
  assert.equal((await a.view('thing.pot', 'view', 'null', null, v[0].id)).reason, REASON_V2.retired);
  assert.deepEqual((await a.versions('thing.jar')).map((x) => x.state), ['retired', 'in force'], 'the jar\'s name proposed again: a new version in force');
  // the block that retired the jar was the one after its review's decision, and the receipt of a call there is 217
  const t = readBlock(a.blockText(p.at.retired)).block;
  assert.equal(t.receipts[0].reason, REASON_V2.retired);
  // after the proof: a program that calls the pot faults 217; a review of the pot (retired) or of a rule is refused 342
  const B = p.bench;
  await B.order(B.p(1), { kind: 'install', name: 'asker', size: 'mine', era: 2, source: 'fn main(x) { return call("thing.pot:view", null); }\n' });
  await B.order(B.p(9), { kind: 'review', program: 'thing.pot' });
  await B.order(B.p(9), { kind: 'review', program: 'chain.faber' });
  let b = await B.block();
  assert.deepEqual(b.reasons, [0, 342, 342]);
  await B.call(1, B.pub(1) + '.asker', 'main', null);
  b = await B.block();
  assert.deepEqual([b.endings, b.reasons], [[1], [REASON_V2.retired]]);
});

test('a node built with one amount changed (young 90, not 1,000) agrees until the first block it prices differently: block 4, whose proposal is free at 1,000 and costs its price at 90', { timeout: 120000 }, async () => {
  const p = await theProof();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-review-const-'));
  try {
    const src = path.join(here, '..', 'src');
    for (const f of fs.readdirSync(src)) fs.copyFileSync(path.join(src, f), path.join(dir, f));
    const text = fs.readFileSync(path.join(dir, 'faber.js'), 'utf8');
    const changed = text.replace('waitDays: 7, young: 1000 }', 'waitDays: 7, young: 90 }');
    assert.notEqual(changed, text);
    fs.writeFileSync(path.join(dir, 'faber.js'), changed);
    const other = await import(pathToFileURL(path.join(dir, 'node.js')).href);
    const n = await other.Node.create({ genesis: p.bench.genesis });
    let refused = null;
    for (let h = 1; h <= p.texts.length; h++) { const r = await n.receive(p.texts[h - 1]); if (!r.ok) { refused = r; break; } }
    assert.ok(refused !== null, 'the changed node took every block');
    console.log('# the node with young 90 refuses block ' + refused.height + ': ' + refused.text);
    assert.deepEqual([refused.height, refused.why, refused.index], [4, 'receipt', 0]);
    assert.equal(readBlock(p.texts[3]).block.orders[0].kind, 'propose');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a cancelled proposal or review takes no vote, even in the block of its cancel: each vote 321, created rises by the refund only, no juror earns or counts a judgement, nothing installed', { timeout: 120000 }, async () => {
  const B = await faberBench(ed25519, { name: 'erafaber-review-cancel', seed: 'review-cancel', people: 7 });
  const a = B.a, pub = (i) => B.pub(i), ord = (i, f) => B.order(B.p(i), f);
  const idx = (k) => B.keys.people.findIndex((p) => p.pub === k);
  const jury = async (n) => (await a.proposal(n)).jury.map((s) => idx(s.validator));
  const last = async (i) => (await a.proposalsBy(pub(i))).pop();
  for (let i = 0; i <= 5; i++) await ord(i, { kind: 'deposit', amount: 100, from: 'locked' });
  await ord(6, { kind: 'deposit', amount: 50, from: 'locked' }); // p6 asks the review, never a validator
  await B.block();
  // young 0: every proposal and review is paid from then on
  await ord(0, { kind: 'propose', size: 'amounts', amounts: { ...FIRST, young: 0 } });
  await ord(0, proposeThing(small('first', 'return 1;')));
  await B.block();
  for (let i = 0; i <= 5; i++) await ord(i, { kind: 'ballot', proposal: 1, choice: 'yes' });
  for (const j of await jury(2)) await ord(j, { kind: 'vote', proposal: 2, verdict: 'approve' });
  await B.block();
  while ((await a.amounts()).young !== 0) await B.block();
  for (const j of await jury(2)) await ord(j, { kind: 'call', program: FABER_NAME, entry: 'transfer', input: JSON.stringify({ to: pub(0), amount: 10 }) });
  await B.block();
  const cancelThenVote = async (asker, n, verdict, extra) => {
    const price = (await a.proposal(n)).price, J = await jury(n);
    assert.ok(price > 0 && J.length >= 2, 'a paid record with a jury');
    while (a.head.height - (await a.proposal(n)).block < FABER_DAY) await B.block();
    const s0 = await a.supply(), before = await Promise.all(J.map((j) => a.balance(pub(j))));
    await ord(asker, { kind: 'cancel', proposal: n });
    for (const j of J) await ord(j, { kind: 'vote', proposal: n, verdict, ...extra });
    const b = await B.block();
    const s1 = await a.supply(), after = await Promise.all(J.map((j) => a.balance(pub(j))));
    assert.deepEqual(b.reasons, [0, ...J.map(() => 321)]);
    assert.equal((await a.proposal(n)).state, 'cancelled');
    assert.deepEqual([s1.created - s0.created, s1.destroyed - s0.destroyed], [price, 0]);
    assert.deepEqual(after.map((x, k) => [x.earned - before[k].earned, x.judged - before[k].judged]), J.map(() => [0, 0]));
  };
  // a paid proposal of a thing
  await ord(0, proposeThing(small('second', 'return 2;')));
  await B.block();
  await cancelThenVote(0, await last(0), 'approve');
  await B.block();
  assert.equal(await a.versions('thing.second'), null, 'nothing installed');
  // a paid review of thing.first, asked by p6 with the price p0 had back
  await ord(0, { kind: 'call', program: FABER_NAME, entry: 'transfer', input: JSON.stringify({ to: pub(6), amount: (await a.balance(pub(0))).free }) });
  assert.deepEqual((await B.block()).reasons, [0]);
  await ord(6,{ kind: 'review', program: 'thing.first' });
  assert.deepEqual((await B.block()).reasons, [0], 'the review is asked');
  await cancelThenVote(6, await last(6), 'retire', { wrong: 'nothing' });
  await B.block();
  assert.deepEqual((await a.versions('thing.first')).map((v) => v.state), ['in force']);
  assert.deepEqual(B.checks.filter((c) => !c.ok).map((c) => c.what), []);
});

test('the documents an AI is given: LANGUAGE.md the language Era, at most 120 lines and 16,500 characters; CHAIN.md the chain (orders, things, votes, rules of all, $FABER, review), at most 130 lines and 18,000 characters', () => {
  const lang = fs.readFileSync(new URL('../LANGUAGE.md', import.meta.url), 'utf8');
  const chain = fs.readFileSync(new URL('../CHAIN.md', import.meta.url), 'utf8');
  assert.ok(lang.split('\n').length - 1 <= 120, lang.split('\n').length - 1 + ' lines in LANGUAGE.md');
  assert.ok(chain.split('\n').length - 1 <= 130, chain.split('\n').length - 1 + ' lines in CHAIN.md');
  // the maintainer's decision of 2026-12-22: lines alone let the guides grow in longer lines
  assert.ok(lang.length <= 16500, lang.length + ' characters in LANGUAGE.md');
  assert.ok(chain.length <= 18000, chain.length + ' characters in CHAIN.md');
  assert.ok(lang.includes('blockchain/CHAIN.md'), 'LANGUAGE.md says where the chain is');
  // what an AI needs of the second half: the price while young, review, its verdicts, the cut, cancel, planted judgements
  for (const w of ['WHILE THE WORLD IS YOUNG', '{kind: "review", program: "thing.<name>"}', '{kind: "cancel", proposal: N}', '{verdict: "keep"}', '"retire" with', 'wrong:', 'THE CUT', 'a part asked back included', 'copies of earlier proposals', 'participation(pub).cuts', 'grants nothing', 'node.blockText(height)', 'call("chain.faber:transfer"', 'the deposit\'s free part first']) assert.ok(chain.includes(w), w);
  for (const n of [340, 341, 342, 343, 344, 345, 347]) assert.ok(chain.includes(String(n)), n);
  assert.ok(!/grants\?|grants:/.test(chain), 'no grants');
});
