// The proof of delivery 5 (blockchain/CONTRACT.md, "A rule of all"; chain version 2): the recorded
// scenario of rules-scenario.js on three nodes with a short day, its head recorded in rules-head.json;
// the genesis's day and charter; the bounds of votes and of the rules that run at every block; a
// block's record of its rules, changed, refused; a node with one changed constant refusing the first
// block that uses it; who is active, kept at a cost that does not grow with the chain.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Node } from '../src/node.js';
import { ed25519 } from '../src/crypto.js';
import { canon, parseCanon } from '../src/canon.js';
import { CHAIN, makeGenesis, genesisHash, genesisShape, orderShape, chainParams, maxOrderFuel, readBlock, blockHash, blockSigText, blockText, CHAIN_REASON as R } from '../src/chain.js';
import { RULES, JUDGE } from '../src/limits.js';
import { ENDING } from '../src/box.js';
import { LEDGER, LEDGER_NAME } from './chain-ledger.js';
import { Bench, judgeKeys } from './judge-scenario.js';
import { rulesScenario, rulesBench, rulesGenesis, proposeRule, proposeCharter, yes, DAY, CHARTER_1, WEATHER, SPIN, QUIET } from './rules-scenario.js';
import { MemoryLink } from './chain-link.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const RECORD_FILE = new URL('./rules-head.json', import.meta.url);
const J = (v) => JSON.stringify(v);

let proof = null;
const theProof = async () => (proof = proof || await rulesScenario(ed25519));

test('the recorded scenario: three nodes on a chain with a short day agree on every block of votes of all, delays, activations, rules run at every block and the charter; late nodes reach the same head; its head is the recorded one', { timeout: 600000 }, async () => {
  const r = await theProof();
  const failed = r.checks.filter((c) => !c.ok).map((c) => c.what + ': got ' + J(c.got) + ', want ' + J(c.want));
  assert.deepEqual(failed, []);
  assert.ok(r.checks.length >= 30, r.checks.length + ' checks');
  const record = JSON.parse(fs.readFileSync(RECORD_FILE, 'utf8'));
  const { hash } = await import('../src/crypto.js');
  assert.deepEqual([r.head.height, r.head.hash, r.head.state, hash(r.heads.join('\n'))], [record.height, record.hash, record.state, record.heads], 'the recorded head (rules-record.mjs)');
});

test('the genesis of version 2 holds the day and the charter, both in its hash; version 1 is the genesis it was', async () => {
  const author = await ed25519.signer('a'.repeat(64));
  const v1 = makeGenesis('g', author.pub, [LEDGER]);
  assert.deepEqual(Object.keys(v1).sort(), ['author', 'blockFuel', 'chain', 'era', 'name', 'seeds'], 'version 1: no day, no charter');
  assert.equal(v1.chain, 1);
  const g = (o) => makeGenesis('g', author.pub, [LEDGER], { chain: 2, charter: 'c', ...o });
  assert.equal(g({}).day, RULES.day, 'the day defaults to the contract\'s');
  const hashes = new Set([v1, g({}), g({ day: 5 }), g({ day: 6 }), g({ charter: 'd' })].map(genesisHash));
  assert.equal(hashes.size, 5, 'the version, the day and the charter are each in the hash');
  const p = chainParams(g({ day: 5 }));
  assert.deepEqual([p.version, p.rules, p.day, p.window, p.vote, p.delay, p.orderFuel], [2, true, 5, 35, 15, 5, CHAIN.blockFuel - RULES.fuel]);
  const q = chainParams(v1);
  assert.deepEqual([q.rules, q.day, q.orderFuel], [false, JUDGE.day, CHAIN.blockFuel]);
  assert.ok(maxOrderFuel() < p.orderFuel, 'no order passes a block\'s fuel for orders');
  assert.equal(RULES.share * RULES.every, RULES.fuel);
  for (const bad of [{ day: 0 }, { day: 1.5 }, { day: RULES.maxDay + 1 }, { charter: '' }, { charter: 'x'.repeat(RULES.charter + 1) }, { charter: null }]) assert.throws(() => g(bad), /the genesis/, J(bad));
  assert.match(genesisShape({ ...v1, day: 5 }), /a genesis has/, 'a version 1 genesis with a day is not one');
});

test('the fuel of a block and of its rules are parameters of a genesis; the defaults are the chain\'s constants, and are never written', () => {
  const pub = 'a'.repeat(64), g = (o) => makeGenesis('x', pub, [], { chain: 2, day: 5, charter: 'c', ...o }), plain = g({}), more = { blockFuel: 100000000, ruleFuel: 80000000, ruleShare: 10000000 };
  assert.deepEqual(Object.keys(plain).sort(), ['author', 'blockFuel', 'chain', 'charter', 'day', 'era', 'name', 'seeds'], 'a genesis that names no fuel keeps the text of every genesis made before');
  assert.deepEqual([chainParams(plain).orderFuel, chainParams(plain).share], [CHAIN.blockFuel - RULES.fuel, RULES.share]);
  const own = g(more); assert.equal(genesisShape(own), '');
  assert.deepEqual([chainParams(own).orderFuel, chainParams(own).share], [more.blockFuel - more.ruleFuel, more.ruleShare]);
  for (const bad of [
    { ruleShare: 10000001, ruleFuel: 90000000, blockFuel: 200000000 }, // a share above a run's budget
    { ruleShare: 1000000, ruleFuel: 7000000, blockFuel: 30000000 }, // no room for 8 shares
    { ruleShare: 1000000, ruleFuel: 20000000, blockFuel: 20000000 }, // no room for the orders
    { blockFuel: 19999999 }, // below the chain's block
  ]) assert.throws(() => g(bad), canon(bad));
  assert.throws(() => makeGenesis('x', pub, [], more), /version 2 only/);
  assert.notEqual(genesisShape({ ...plain, ruleFuel: RULES.fuel, ruleShare: RULES.share }), '', 'the defaults are never written');
});

test('orders of a vote of all: their shapes on version 2, and no order at all on version 1', () => {
  const base = { signer: 'b'.repeat(64), seq: 1, sig: 'c'.repeat(128) };
  const rule = { kind: 'propose', size: 'rule', name: 'r', era: 2, source: 'fn main(x) { return 0; }', ...base };
  const good = [rule, { ...rule, every: true, reach: { write: ['chain/r/*'] }, depends: [LEDGER_NAME] }, { kind: 'propose', size: 'charter', text: 'c', ...base }, { kind: 'ballot', proposal: 1, choice: 'yes', ...base }, { kind: 'ballot', proposal: 2, choice: 'no', for: 'd'.repeat(64), ...base }];
  for (const o of good) assert.equal(orderShape(o, 2), '', J(o));
  for (const o of good) assert.notEqual(orderShape(o, 1), '', 'version 1: ' + J(o));
  const bad = [
    { ...rule, every: false }, { ...rule, numbers: [] }, { ...rule, size: 'thing' }, { ...rule, depends: [] },
    { kind: 'propose', size: 'charter', text: '', ...base }, { kind: 'propose', size: 'charter', text: 'x'.repeat(RULES.charter + 1), ...base }, { kind: 'propose', size: 'charter', text: 't', name: 'n', ...base },
    { kind: 'ballot', proposal: 1, choice: 'maybe', ...base }, { kind: 'ballot', proposal: 0, choice: 'yes', ...base }, { kind: 'ballot', proposal: 1, choice: 'yes', for: base.signer, ...base }, { kind: 'ballot', proposal: 1, choice: true, ...base },
  ];
  for (const o of bad) assert.notEqual(orderShape(o, 2), '', J(o));
});

test('bounds: two open votes a participant, sixteen in all, eight rules that run at every block (in force or proposed); the charter\'s name is not a rule\'s; one vote a name', { timeout: 120000 }, async () => {
  const keys = await judgeKeys(ed25519, 9, 'erafaber-rules-bounds');
  const genesis = makeGenesis('erafaber-rules-bounds', keys.author.pub, [LEDGER], { chain: 2, day: 2, charter: CHARTER_1 });
  const a = await Node.create({ genesis, signer: keys.author }), b = await Node.create({ genesis });
  const B = new Bench(ed25519, keys, [a, b], new MemoryLink().join(a).join(b), genesis, null);
  for (let i = 0; i < 9; i++) await B.call(i, LEDGER_NAME, 'claim', {});
  await B.block();
  const r = (n, every) => ({ name: n, source: 'fn main(x) { return "' + n + '"; }\n', reach: {}, every });
  for (let i = 0; i < 4; i++) for (const k of [0, 1]) await B.order(B.p(i), proposeRule(r('e' + i + k, true)));
  await B.order(B.p(4), proposeRule(r('e9', true)));
  for (let i = 4; i < 8; i++) for (const k of [0, 1]) await B.order(B.p(i), proposeRule(r('n' + i + k, false)));
  await B.order(B.p(8), proposeRule(r('n8', false)));
  await B.order(B.p(0), proposeRule(r('n00', false)));
  await B.order(B.p(8), proposeRule(r('charter', false)));
  await B.order(B.p(8), proposeCharter('a new charter'));
  const blk = await B.block();
  assert.deepEqual(blk.reasons, [0, 0, 0, 0, 0, 0, 0, 0, R.tooManyEvery, 0, 0, 0, 0, 0, 0, 0, 0, R.tooManyOpen, R.tooManyOpenOfAuthor, R.reservedName, R.tooManyOpen]);
  assert.deepEqual(B.checks.filter((c) => !c.ok), []);
  assert.equal((await a.rules()).open.length, RULES.open);
  assert.deepEqual((await a.rules()).open.filter((v) => v.every).length, RULES.every);
  // seven of nine approve the eight every-rules: from their day on, every block runs the eight within their shares
  for (let n = 1; n <= 8; n++) for (let i = 0; i < 7; i++) await B.order(B.p(i), yes(n));
  await B.block(); // 3: approved, in force at 3 + a day of 2 blocks
  while (a.head.height < 4) await B.block();
  const ran = (await B.block()).block.rules;
  assert.deepEqual(ran.map((x) => [x.name, x.ending]), ['e00', 'e01', 'e10', 'e11', 'e20', 'e21', 'e30', 'e31'].map((n) => [n, ENDING.ok]));
  assert.ok(ran.every((x) => x.fuel <= RULES.share), J(ran.map((x) => x.fuel)));
  assert.deepEqual((await a.rules()).every.length, RULES.every);
  // a ninth every-rule is refused while eight are in force
  await B.order(B.p(8), proposeRule(r('e99', true)));
  assert.deepEqual((await B.block()).reasons, [R.tooManyEvery]);
});

test('one name a program: the same source under a second name is refused 307 while the first vote is open, approved and waiting, and in force; replacing the first leaves no twin running', { timeout: 120000 }, async () => {
  const keys = await judgeKeys(ed25519, 3, 'erafaber-rules-twins');
  const genesis = makeGenesis('erafaber-rules-twins', keys.author.pub, [LEDGER], { chain: 2, day: 2, charter: CHARTER_1 });
  const a = await Node.create({ genesis, signer: keys.author }), b = await Node.create({ genesis });
  const B = new Bench(ed25519, keys, [a, b], new MemoryLink().join(a).join(b), genesis, null);
  for (let i = 0; i < 3; i++) await B.call(i, LEDGER_NAME, 'claim', {});
  await B.block(); // 1
  const src = 'fn main(x) { write("chain/twin/n", x.height); return 1; }\n';
  const twin = (name) => proposeRule({ name, source: src, reach: { write: ['chain/twin/*'] }, every: true });
  await B.order(B.p(0), twin('twin1'));
  await B.order(B.p(1), twin('twin2'));
  assert.deepEqual((await B.block()).reasons, [0, R.alreadyInstalled], 'a twin in the same block as the first'); // 2: proposal 1
  for (let i = 0; i < 3; i++) await B.order(B.p(i), yes(1));
  await B.order(B.p(1), twin('twin2'));
  assert.deepEqual((await B.block()).reasons, [0, 0, 0, R.alreadyInstalled], 'a twin of an approved vote waiting for its day'); // 3: approved, in force at 5
  await B.block();
  await B.order(B.p(1), twin('twin2'));
  assert.deepEqual((await B.block()).reasons, [R.alreadyInstalled], 'a twin of a rule in force'); // 5
  assert.deepEqual((await a.rules()).every, ['twin1']);
  // twin1 replaced: its version 1 retired, and nothing else runs that body
  await B.order(B.p(0), proposeRule({ name: 'twin1', source: 'fn main(x) { return 2; }\n', reach: {} }));
  await B.block(); // 6
  for (let i = 0; i < 3; i++) await B.order(B.p(i), yes(2));
  await B.block(); // 7: approved, in force at 9
  while (a.head.height < 9) await B.block();
  assert.deepEqual((await a.versions('chain.twin1')).map((v) => v.state), ['retired', 'in force']);
  assert.deepEqual([(await a.rules()).every, (await B.block()).block.rules || []], [[], []], 'no rule runs at every block');
  await B.order(B.p(1), twin('twin2'));
  assert.deepEqual((await B.block()).reasons, [R.alreadyInstalled], 'the retired program under another name');
  assert.deepEqual(B.checks.filter((c) => !c.ok), [], 'the nodes agree');
});

test('a rule whose program the registry no longer takes at its block is void: activation never throws, the name is freed', async () => {
  const { blockStart } = await import('../src/rules.js');
  const { JKEY } = await import('../src/judge.js');
  const m = new Map();
  const state = {
    get: (k) => m.get(k),
    scan: (p, after, n) => [...m.keys()].filter((k) => k.startsWith(p) && (after === null || k > after)).sort().slice(0, n),
    apply: (w) => { for (const [k, v] of w) if (v === null) m.delete(k); else m.set(k, v); },
  };
  const rec = { author: 'p', block: 1, electorate: 1, ends: 7, name: 'b', no: 0, size: 'rule', state: 'approved', yes: 1, decided: 2, at: 4, depends: [], era: 2, id: 'x'.repeat(64), replaces: null, every: true };
  state.apply([[JKEY.proposal(1), canon(rec)], ['~open', canon([{ at: 4, block: 1, ends: 7, every: true, n: 1, name: 'b' }])], ['~ovote/b', canon(1)], ['~opend/p', canon(1)]]);
  const registry = { ruleCheck: () => 217, placeRule: () => { throw new Error('placeRule: the rule is retired and is never placed again'); } };
  const r = blockStart(state, registry, { window: 35 }, 4);
  assert.deepEqual([r.ran, parseCanon(m.get(JKEY.proposal(1))).state, m.has('~open'), m.has('~ovote/b'), m.has('~opend/p'), m.has('~every')], [[], 'void', false, false, false, false]);
});

test('a charter with a control character other than newline and tab, or a lone surrogate, is no charter: refused at the order\'s shape and in a genesis', async () => {
  const base = { signer: 'b'.repeat(64), seq: 1, sig: 'c'.repeat(128) };
  const charter = (text) => ({ kind: 'propose', size: 'charter', text, ...base });
  assert.equal(orderShape(charter('line one\n\tline two'), 2), '');
  assert.equal(orderShape(charter('a 😀 face'), 2), '');
  for (const t of ['late\u0000 with a NUL', 'an \u001b[31m escape', 'a \r return', 'a \u007f', 'a \u0085', 'lone \ud800', 'lone \udc00 low']) assert.notEqual(orderShape(charter(t), 2), '', J(t));
  const author = await ed25519.signer('a'.repeat(64));
  assert.throws(() => makeGenesis('g', author.pub, [LEDGER], { chain: 2, charter: 'with a NUL\u0000' }), /the genesis/);
  assert.equal(genesisShape(makeGenesis('g', author.pub, [LEDGER], { chain: 2, charter: fs.readFileSync(new URL('../CHARTER.md', import.meta.url), 'utf8') })), '', 'CHARTER.md is a charter');
});

test('a node built with one changed constant (the delay, two days) refuses the first block that uses it: the block of the first approval', { timeout: 600000 }, async () => {
  const p = await theProof();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-rules-const-'));
  try {
    const src = path.join(here, '..', 'src');
    for (const f of fs.readdirSync(src)) fs.copyFileSync(path.join(src, f), path.join(dir, f));
    const limits = fs.readFileSync(path.join(dir, 'limits.js'), 'utf8');
    const changed = limits.replace('delayDays: 1,', 'delayDays: 2,');
    assert.notEqual(changed, limits);
    fs.writeFileSync(path.join(dir, 'limits.js'), changed);
    const other = await import(pathToFileURL(path.join(dir, 'node.js')).href);
    const n = await other.Node.create({ genesis: p.bench.genesis });
    let refused = null;
    for (let h = 1; h <= p.texts.length; h++) { const r = await n.receive(p.texts[h - 1]); if (!r.ok) { refused = r; break; } }
    assert.ok(refused !== null, 'the changed node took every block');
    console.log('# the node with delayDays 2 refuses block ' + refused.height + ': ' + refused.text);
    // the ballot that approves (the first order of block 4) writes the block it comes into force at
    assert.deepEqual([refused.height, refused.why, refused.index, refused.field], [4, 'receipt', 0, 'digest']);
    assert.equal(n.head.height, 3);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a block whose record of the rules that ran was changed, or removed, or added on a chain of version 1, is refused and changes nothing', { timeout: 600000 }, async () => {
  const p = await theProof();
  const A = p.bench.keys.author;
  const at = 16; // the first block that runs rules by themselves
  const n = await Node.create({ genesis: p.bench.genesis });
  for (let h = 1; h < at; h++) assert.ok((await n.receive(p.texts[h - 1])).ok);
  const resign = async (change) => { const b = readBlock(p.texts[at - 1]).block; change(b); delete b.sig; b.sig = await A.sign(blockSigText(blockHash(b))); return blockText(b); };
  const before = n.head;
  for (const [what, change] of [['a fuel', (b) => { b.rules[2].fuel += 1; }], ['an ending', (b) => { b.rules[0].ending = ENDING.ok; }], ['removed', (b) => { delete b.rules; }], ['one dropped', (b) => { b.rules.pop(); }]]) {
    const r = await n.receive(await resign(change));
    assert.deepEqual([r.ok, r.why], [false, 'rules'], what);
    assert.deepEqual(n.head, before, what);
  }
  assert.ok((await n.receive(p.texts[at - 1])).ok, 'the block as made is taken');
  // version 1 runs no rules by themselves
  const v1 = makeGenesis('v1', A.pub);
  const m = await Node.create({ genesis: v1, signer: A }), c = await Node.create({ genesis: v1 });
  const made = readBlock((await m.author()).text).block;
  made.rules = [{ digest: 'e'.repeat(64), ending: 0, fuel: 1, name: 'x', reason: 0 }];
  delete made.sig; made.sig = await A.sign(blockSigText(blockHash(made)));
  assert.equal((await c.receive(blockText(made))).why, 'rules');
});

test('who is active: an order of block h counts from h + 1 for 35 blocks; a delegated key\'s orders count for its participant; the keys kept do not grow with the chain', { timeout: 120000 }, async () => {
  const B = await rulesBench(ed25519);
  const a = B.a, W = a.params.window, D = B.keys.delegates[0];
  const { consentText } = await import('../src/chain.js');
  await B.call(0, LEDGER_NAME, 'claim', {});
  await B.order(B.p(1), { kind: 'delegate', key: D.pub, consent: await D.sign(consentText(B.gh, B.pub(1), await a.nextSeq(B.pub(1)))) });
  await B.block(); // 1
  assert.deepEqual([(await a.active()).count, (await a.active(B.pub(0))).active, (await a.active(D.pub)).active], [2, true, false]);
  // the key's order counts for p1, never for the key
  await B.block();
  await B.order(D, yes(99, { for: B.pub(1) }));
  await B.block(); // 3
  assert.deepEqual([(await a.active(B.pub(1))).last, (await a.active(D.pub)).last], [3, null]);
  const keysUnder = (p) => parseCanon(a.snapshotText()).pairs.filter(([k]) => k.startsWith(p)).length;
  // p0 is active through block 1 + W, not after
  while (a.head.height < 1 + W - 1) await B.block();
  assert.equal((await a.active(B.pub(0))).active, true, 'at block ' + (1 + W));
  await B.block();
  assert.deepEqual([(await a.active(B.pub(0))).active, (await a.active()).count, (await a.activeList()).participants], [false, 1, [B.pub(1)]]);
  // three windows of blocks later, with p2 acting at every block: one key a participant, nothing more
  for (let i = 0; i < 3 * W; i++) { await B.call(2, LEDGER_NAME, 'move', { to: B.pub(2), thing: 'chain:coin', amount: 1 }); await B.block(); }
  assert.deepEqual([keysUnder('~actb/'), keysUnder('~act/'), (await a.active()).count, a.read('~actn')], [1, 3, 1, '1']);
  assert.deepEqual(B.checks.filter((c) => !c.ok), [], 'the nodes agree');
});
