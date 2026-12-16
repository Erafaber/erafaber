// The proof of delivery chain-upgrades (blockchain/CONTRACT.md, "The chain", "A new version"): the recorded scenario
// of upgrade-scenario.js on three nodes with a short day (the invariant after every block on every node), its head
// recorded in upgrade-head.json; the orders' shapes; the check of a change of the view on the compiled form; what
// the World has earned; a view-only change judged by a jury of two, and refused with fewer; a node with one bound
// changed refusing the first block that uses it; the validator agent's question for both kinds; the documents.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ed25519, hash } from '../src/crypto.js';
import { canon, parseCanon, DEPTH } from '../src/canon.js';
import { compile, declareReach, LIMITS_V2 } from '../src/box.js';
import { StateStore } from '../src/state-store.js';
import { orderShape, chainParams, maxOrderFuel, upgradeFuelMax, CHAIN, readBlock, CHAIN_REASON as R } from '../src/chain.js';
import { viewOnly, functionsOf, inReach } from '../src/upgrade.js';
import { UPGRADE } from '../src/limits.js';
import { Purse, FKEY, FIRST, supplyOf } from '../src/faber.js';
import { questionOf, judgedData, isBallot, ballotData, VOTE_SCHEMA, BALLOT_SCHEMA } from '../agent/prompt.js';
import { faberBench } from './faber-scenario.js';
import { propose as proposeThing } from './judge-scenario.js';
import { upgradeScenario, upgradeBench, upgrade, testCase, COUNTER, COUNTER_SAME, SKY, BOARD_SOURCE, BOARD_VIEW } from './upgrade-scenario.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const RECORD_FILE = new URL('./upgrade-head.json', import.meta.url);
const J = (v) => JSON.stringify(v);

let proof = null;
const theProof = async () => (proof = proof || await upgradeScenario(ed25519));

test('the recorded scenario: three nodes on a chain with $FABER agree on every block of same-behaviour and view-only versions of a thing, a rule of all and a seed, their refusals, a review of a view version, what the World has earned, a review nobody decides; the invariant holds after every block on every node; late nodes reach the same head; its head is the recorded one', { timeout: 120000 }, async () => {
  const r = await theProof();
  const failed = r.checks.filter((c) => !c.ok).map((c) => c.what + ': got ' + J(c.got) + ', want ' + J(c.want));
  assert.deepEqual(failed, []);
  assert.ok(r.checks.length >= 40, r.checks.length + ' checks');
  const record = JSON.parse(fs.readFileSync(RECORD_FILE, 'utf8'));
  assert.deepEqual([r.head.height, r.head.hash, r.head.state, hash(r.heads.join('\n'))], [record.height, record.hash, record.state, record.heads], 'the recorded head (upgrade-record.mjs)');
});

test('orders of improving what exists, on a chain with $FABER only: a thing or a rule marked change same (with cases) or view; with a change no numbers and no every', () => {
  const base = { signer: 'b'.repeat(64), seq: 1, sig: 'c'.repeat(128) };
  const c = { entry: 'bump', input: '{"who":"a"}', signer: 'a'.repeat(64), caller: 'chain', state: { 'thing.x/a': 4 } };
  const thing = { kind: 'propose', name: 'x', era: 2, source: 'fn main(x) { return 0; }\n', ...base };
  const rule = { ...thing, size: 'rule' };
  const good = [
    { ...thing, change: 'view' }, { ...thing, change: 'same', cases: [c] }, { ...thing, change: 'same', cases: [c, { ...c, state: {} }], depends: ['chain.faber'] },
    { ...rule, change: 'view' }, { ...rule, change: 'same', cases: [c] },
  ];
  for (const o of good) assert.equal(orderShape(o, 2, true), '', J(o));
  for (const o of good) assert.notEqual(orderShape(o, 2, false), '', 'without $FABER: ' + J(o));
  const bad = [
    { ...thing, change: 'other' }, { ...thing, change: 'same' }, { ...thing, change: 'view', cases: [c] }, { ...thing, cases: [c] },
    { ...thing, change: 'view', numbers: [{ name: 'a', value: 1, favours: 'higher' }] }, { ...rule, change: 'view', every: true },
    { ...thing, change: 'same', cases: [] }, { ...thing, change: 'same', cases: [{ ...c, extra: 1 }] }, { ...thing, change: 'same', cases: [{ ...c, input: { who: 'a' } }] },
    { ...thing, change: 'same', cases: [{ ...c, state: { k: null } }] }, { ...thing, change: 'same', cases: [{ ...c, state: [] }] }, { ...thing, change: 'same', cases: c },
  ];
  for (const o of bad) assert.notEqual(orderShape(o, 2, true), '', J(o));
  // a case's state value nests at most LIMITS_V2.nesting (64) lists and records: the order's shape, so it is in no block
  const deep = (n) => { let v = 1; for (let i = 0; i < n; i++) v = i % 2 ? [v] : { a: v }; return v; };
  assert.equal(orderShape({ ...thing, change: 'same', cases: [{ ...c, state: { k: deep(LIMITS_V2.nesting) } }] }, 2, true), '');
  for (const n of [LIMITS_V2.nesting + 1, 100000]) assert.match(orderShape({ ...thing, change: 'same', cases: [{ ...c, state: { k: deep(n) } }] }, 2, true), /nests at most 64/, 'depth ' + n);
});

test('a canonical text nests at most DEPTH lists and records, checked on the text before it is parsed: the same on every node whatever its stack', () => {
  const nest = (n) => '['.repeat(n) + '1' + ']'.repeat(n);
  assert.deepEqual([J(parseCanon(nest(3))), parseCanon(nest(DEPTH)) !== null, parseCanon(nest(DEPTH + 1)), parseCanon(nest(100000))], ['[[[1]]]', true, null, null]);
  assert.equal(J(parseCanon('{"a":"[[[[{{"}')), '{"a":"[[[[{{"}', 'brackets inside a string do not nest');
  assert.equal(J(parseCanon('["\\"[",["x"]]')), '["\\"[",["x"]]', 'an escaped quote does not end the string');
  // a block whose order carries a state value nested 100,000 deep is not a block, on any node (it was a stack overflow before)
  const order = { kind: 'propose', name: 'x', era: 2, source: 'fn main(x) { return 0; }\n', signer: 'b'.repeat(64), seq: 1, sig: 'c'.repeat(128), change: 'same', cases: [{ entry: 'main', input: 'null', signer: 'a'.repeat(64), caller: 'a'.repeat(64), state: { k: 1 } }] };
  const text = canon(order).replace('"k":1', '"k":' + nest(100000));
  assert.equal(parseCanon(text), null);
  assert.equal(readBlock('{"orders":[' + text + ']}').bad, 'not the canonical text of a block');
});

test('a view change changes only what is drawn: a rule of all whose writing entry calls a seed\'s view writes the same after a jury approved a new view; a node\'s read draws the new one; a review of a thing\'s same version shows and corrects its numbers', { timeout: 120000 }, async () => {
  const B = await upgradeBench(ed25519);
  const a = B.a, pub = (i) => B.pub(i), ord = (i, f) => B.order(B.p(i), f), people = B.keys.people;
  const index = (k) => people.findIndex((p) => p.pub === k);
  const jury = async (n) => (await a.proposal(n)).jury.map((s) => index(s.validator));
  const all = async (n, verdict, extra = {}) => { for (const j of await jury(n)) await ord(j, { kind: 'vote', proposal: n, verdict, ...extra }); };
  const last = async (i) => { const l = await a.proposalsBy(pub(i)); return l[l.length - 1]; };
  for (const i of [1, 2, 3, 4, 5, 6, 7, 8]) await ord(i, { kind: 'deposit', amount: 100, from: 'locked' });
  await ord(9, { kind: 'deposit', amount: 50, from: 'locked' });
  await ord(0, { kind: 'deposit', amount: 1, from: 'locked' });
  await B.block();
  const ECHO = 'entry fn set(x) { let d = call("chain.board:draw", {who: "x"}); write("chain/echo/c", d.colour); return d.colour; }\nview fn look(x) { return call("chain.board:draw", {who: "x"}).colour; }\nfn main(x) { return 0; }\n';
  await ord(0, { kind: 'propose', size: 'rule', name: 'echo', era: 2, source: ECHO, reach: { write: ['chain/echo/*'] } });
  await ord(0, proposeThing(COUNTER));
  await B.block();
  for (let i = 0; i <= 9; i++) await ord(i, { kind: 'ballot', proposal: 1, choice: 'yes' });
  await all(2, 'approve');
  await B.block();
  await ord(5, upgrade(BOARD_VIEW, 'view', undefined, true));
  await ord(1, upgrade(COUNTER_SAME, 'same', [testCase('bump', { who: 'a' })]));
  let b = await B.block();
  assert.deepEqual(b.reasons, [0, 0]);
  const nBoard = await last(5), nSame = await last(1);
  await ord(2, { kind: 'call', program: 'chain.echo', entry: 'set', input: 'null' });
  await all(nBoard, 'approve'); await all(nSame, 'approve');
  b = await B.block();
  assert.deepEqual([b.reasons[0], a.read('chain/echo/c'), (await a.proposal(nBoard)).state, (await a.proposal(nSame)).state], [0, '"grey"', 'approved', 'approved']);
  const board = await a.versions('chain.board');
  await ord(2, { kind: 'call', program: 'chain.echo', entry: 'set', input: '{"again":1}' });
  await ord(9, { kind: 'review', program: 'thing.counter' });
  b = await B.block();
  assert.deepEqual([b.reasons, a.read('chain/echo/c'), (await a.versions('chain.echo')).map((v) => v.state)], [[0, 0], '"grey"', ['in force']], 'the rule of all still writes what the view it was voted with gave');
  assert.deepEqual([(await a.view('chain.board', 'draw', '{"who":"x"}')).result, (await a.view('chain.echo', 'look', 'null')).result], ['{"colour":"green","text":null}', '"green"'], 'what is drawn is the new view');
  assert.deepEqual([board.map((x) => x.state), (await a.proposal(nBoard)).replaces], [['replaced', 'in force'], board[0].id]);
  // (the review) the counter's same version: its numbers declared and in force, shown and corrected
  const R = await last(9), r = await a.proposal(R), w = (await a.waiting(pub((await jury(R))[0]))).find((x) => x.proposal === R);
  assert.deepEqual([r.numbers, w.numbers], [[{ favours: 'higher', name: 'cap', value: 9 }], [{ favours: 'higher', name: 'cap', value: 9 }]]);
  await all(R, 'correct', { numbers: [{ name: 'cap', value: 5 }] });
  b = await B.block();
  assert.deepEqual(b.reasons, [0, 0, 0]);
  await B.block();
  const v = await a.versions('thing.counter');
  assert.deepEqual([(await a.proposal(R)).state, v.map((x) => x.state), v[1].numbers], ['changed', ['retired', 'in force'], { cap: 5 }]);
  assert.deepEqual(B.checks.filter((c) => !c.ok).map((c) => c.what), []);
});

test('a change of the view alone, on the compiled form: a view, a function only views reach, a local variable renamed, lines laid out again pass; an entry, a helper an entry uses, a view an entry calls, a constant, a name, an entry added or made a view do not', () => {
  const P = (s) => { const c = compile(s, 2); assert.ok(c.ok, s); return c.program; };
  const BASE = 'view fn look(x) { return {c: "grey"}; }\nfn helper(t) { return len(t); }\nentry fn put(x) {\n  let k = "a";\n  if x > 1 { write(k, x); }\n  return helper(k);\n}\nfn main(x) { return 0; }\n';
  const old = P(BASE);
  const cases = [
    ['the view only, longer (every function after it moves)', BASE.replace('{c: "grey"}', '{c: "green", n: len(join(["a", "b"], "")), more: [1, 2, 3]}'), 0],
    ['a variable renamed, the lines laid out again', BASE.replace('entry fn put(x) {\n  let k = "a";\n  if x > 1 { write(k, x); }\n  return helper(k);\n}', 'entry fn put(x) { let key = "a"; if x > 1 {\n write(key, x);\n }\n return helper(key); }'), 0],
    ['a function only the view reaches, new', BASE.replace('view fn look(x) { return {c: "grey"}; }', 'fn shade(x) { return "blue"; }\nview fn look(x) { return {c: shade(0)}; }'), 0],
    ['the body of put', BASE.replace('if x > 1', 'if x > 2'), R.codeDiffers],
    ['a constant of put', BASE.replace('let k = "a"', 'let k = "b"'), R.codeDiffers],
    ['the helper put uses', BASE.replace('return len(t);', 'return len(t) + 0;'), R.codeDiffers],
    ['the helper renamed', BASE.replace('fn helper(t)', 'fn helper2(t)').replace('return helper(k)', 'return helper2(k)'), R.codeDiffers],
    ['main', BASE.replace('fn main(x) { return 0; }', 'fn main(x) { return 1; }'), R.codeDiffers],
    ['an entry added', BASE + 'entry fn wipe(x) { delete("a"); return 0; }\n', R.entriesDiffer],
    ['a view added', BASE + 'view fn other(x) { return 0; }\n', R.entriesDiffer],
    ['the view made a plain entry', BASE.replace('view fn look', 'entry fn look'), R.entriesDiffer],
  ];
  for (const [what, src, want] of cases) assert.equal(viewOnly(old, P(src)), want, what);
  // a view that a writing entry calls as a function is part of what it does
  const CALLED = 'view fn look(x) { return 1; }\nentry fn put(x) { write("a", look(0)); return 0; }\nfn main(x) { return 0; }\n';
  assert.equal(viewOnly(P(CALLED), P(CALLED.replace('return 1;', 'return 2;'))), R.codeDiffers);
  // the form: jumps from the function's start, constants by value, calls by name
  const f = functionsOf(old).find((x) => x.name === 'put');
  assert.ok(f.form.includes('"a"') && f.form.includes('fn helper') && f.form.includes('@'), f.form);
  assert.deepEqual(functionsOf(old).map((x) => [x.name, x.kind]), [['look', 'view'], ['helper', 'fn'], ['put', 'entry'], ['main', 'main']]);
});

test('what a case may start from: keys inside the declared reach, filled for the owner and the case\'s input', () => {
  const reach = declareReach({ read: ['prices/*'], write: ['{owner}/*', 'goods/{input.who}'] }).reach;
  const yes = [['thing.x/a', '{}'], ['prices/bread', 'null'], ['goods/ann', '{"who":"ann"}']];
  const no = [['thing.y/a', '{}'], ['goods/ann', '{"who":"bob"}'], ['goods/ann', 'not json'], ['goods/a/b', '{"who":"a/b"}'], ['faber/free/x', '{}']];
  for (const [k, input] of yes) assert.ok(inReach(reach, 'thing.x', input, k), k + ' ' + input);
  for (const [k, input] of no) assert.ok(!inReach(reach, 'thing.x', input, k), k + ' ' + input);
});

test('what the World has earned: rewards and refunds less prices and cuts; a starting amount, a deposit, a withdrawal paid back do not move it; the price is nothing under young', () => {
  const p = 'a'.repeat(64), st = new StateStore();
  const step = (f) => { const purse = new Purse(st); f(purse); st.apply(purse.writes()); return supplyOf(st).earned; };
  const seen = [
    step((x) => x.start(p, FIRST)), step((x) => x.reward(p, 10, FIRST)), step((x) => x.deposit(p, 'free', 10)), step((x) => x.deposit(p, 'locked', 50)),
    step((x) => x.ask(p, 30, 9)), step((x) => x.payBack(p)), step((x) => x.reward(p, 10, FIRST)), step((x) => x.pay(p, 5)), step((x) => x.refund(p, 5)), step((x) => x.cut(p, 3, { block: 1, by: 2, proposal: 1 })),
  ];
  assert.deepEqual(seen, [0, 10, 10, 10, 10, 10, 20, 15, 20, 17]);
  const s = supplyOf(st);
  assert.equal(s.earned, s.created - s.destroyed - s.cut - FIRST.start, 'earned = created - destroyed - cut - the starting amounts');
  assert.deepEqual([new Purse(st).priceOf(30, { ...FIRST, young: 18 }), new Purse(st).priceOf(30, { ...FIRST, young: 17 })], [0, 30]);
});

test('a view-only change of a thing judged by a jury of two (only two eligible): approved, its numbers kept, its proposer and inventor read back; with one eligible it is refused at once (358), never home only', { timeout: 120000 }, async () => {
  const B = await faberBench(ed25519, { name: 'erafaber-upgrade-two', seed: 'upgrade-two', people: 4 });
  const a = B.a, pub = (i) => B.pub(i), ord = (i, f) => B.order(B.p(i), f);
  const LAMP = { name: 'lamp', source: 'view fn look(x) { return {light: "dim"}; }\nview fn watts(x) { return numbers().watts; }\nfn main(x) { return numbers().watts; }\n', reach: {}, numbers: [{ favours: 'higher', name: 'watts', value: 40 }] };
  const LAMP2 = { name: 'lamp', source: LAMP.source.replace('"dim"', '"bright"'), reach: {} };
  await ord(1, { kind: 'deposit', amount: 100, from: 'locked' });
  await ord(2, { kind: 'deposit', amount: 100, from: 'locked' });
  await ord(0, { kind: 'deposit', amount: 1, from: 'locked' });
  await ord(3, { kind: 'deposit', amount: 1, from: 'locked' });
  await B.block();
  await ord(0, proposeThing(LAMP));
  await B.block();
  for (const i of [1, 2]) await ord(i, { kind: 'vote', proposal: 1, verdict: 'approve' });
  await B.block();
  await ord(3, upgrade(LAMP2, 'view'));
  let b = await B.block();
  const p = await a.proposal(2);
  assert.deepEqual([b.reasons, p.change, p.jury.map((s) => s.validator).sort(), p.numbers], [[0], 'view', [pub(1), pub(2)].sort(), []]);
  for (const i of [1, 2]) await ord(i, { kind: 'vote', proposal: 2, verdict: 'approve' });
  await B.block();
  const v = await a.versions('thing.lamp');
  assert.deepEqual([(await a.proposal(2)).state, v.map((x) => x.state), v.map((x) => x.author), v[1].numbers, await a.inventor('thing.lamp')], ['approved', ['retired', 'in force'], [pub(0), pub(3)], { watts: 40 }, pub(0)]);
  assert.deepEqual([(await a.view('thing.lamp', 'look', 'null')).result, (await a.view('thing.lamp', 'watts', 'null')).result], ['{"light":"bright"}', '40']);
  // one eligible validator besides the proposer: refused at once
  await ord(1, { kind: 'withdraw', amount: 100 });
  await ord(3, upgrade({ ...LAMP2, source: LAMP.source.replace('"dim"', '"off"') }, 'view'));
  b = await B.block();
  assert.deepEqual(b.reasons, [0, R.tooFewJurors]);
  assert.deepEqual(B.checks.filter((c) => !c.ok).map((c) => c.what), []);
});

test('a node built with one bound changed (a case\'s fuel 300, not 50,000) agrees until the first block that uses it: block 5, whose same-behaviour proposals it refuses otherwise', { timeout: 120000 }, async () => {
  const p = await theProof();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-upgrade-bound-'));
  try {
    const src = path.join(here, '..', 'src');
    for (const f of fs.readdirSync(src)) fs.copyFileSync(path.join(src, f), path.join(dir, f));
    const text = fs.readFileSync(path.join(dir, 'limits.js'), 'utf8');
    const changed = text.replace('fuel: 50000, // fuel of one case', 'fuel: 300, // fuel of one case');
    assert.notEqual(changed, text);
    fs.writeFileSync(path.join(dir, 'limits.js'), changed);
    const other = await import(pathToFileURL(path.join(dir, 'node.js')).href);
    const n = await other.Node.create({ genesis: p.bench.genesis });
    let refused = null;
    for (let h = 1; h <= p.texts.length; h++) { const r = await n.receive(p.texts[h - 1]); if (!r.ok) { refused = r; break; } }
    assert.ok(refused !== null, 'the changed node took every block');
    console.log('# the node with a case\'s fuel of 300 refuses block ' + refused.height + ': ' + refused.text);
    assert.deepEqual([refused.height, refused.why], [p.at.same, 'receipt']);
    const o = readBlock(p.texts[refused.height - 1]).block.orders[refused.index];
    assert.deepEqual([o.kind, o.change], ['propose', 'same']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the validator agent\'s question: the same judge and answer shape as any proposal of that size, saying which kind it is, the old source beside the new one, the cases with both versions\' results and fuel; byte-fixed; nothing of who proposed it', { timeout: 120000 }, async () => {
  const { seen } = await theProof();
  for (const [p, kind] of [[seen.same, 'same behaviour'], [seen.view, 'view only']]) {
    const q = questionOf(p), d = judgedData(p);
    assert.equal(q.schema, VOTE_SCHEMA, 'a jury\'s vote');
    assert.deepEqual([d.kind, d.replaces.version, typeof d.replaces.source, d.source === p.source], [kind, 1, 'string', true]);
    assert.ok(q.user.includes(kind === 'view only' ? 'changes only how it is drawn' : 'claims to do exactly the same'), q.user.slice(0, 600));
    assert.ok(q.user.includes(JSON.stringify(d.replaces.source)), 'the old source in the data');
    assert.equal(questionOf({ ...p, proposal: 999, for: 'f'.repeat(64), author: 'e'.repeat(64), drawn: 1 }).user, q.user, 'the same bytes whoever proposed it, for whomever');
    assert.ok(!q.user.includes(p.author), 'not its author');
  }
  const d = judgedData(seen.same);
  assert.deepEqual(d.replaces.source, COUNTER.source);
  assert.deepEqual(d.cases.map((c) => [c.entry, c.result, typeof c.fuel.old, typeof c.fuel.new]), [['bump', '1', 'number', 'number'], ['bump', '5', 'number', 'number'], ['look', '{"colour":"grey","n":7}', 'number', 'number'], ['main', '9', 'number', 'number'], ['bump', '1', 'number', 'number']]);
  assert.equal(judgedData(seen.view).cases, undefined);
  // a rule's same behaviour: a ballot, its cases in the data
  const bq = questionOf(seen.ballot), bd = ballotData(seen.ballot);
  assert.deepEqual([isBallot(seen.ballot), bq.schema, bd.change, bd.cases.length, bd.replaces.source], [true, BALLOT_SCHEMA, 'same behaviour', 4, SKY.source]);
  assert.ok(bq.user.includes('claims to do exactly the same'));
  // any other proposal: no kind, its bytes as before (agent.test.js holds the recorded bytes)
  assert.equal('kind' in judgedData({ ...seen.view, change: undefined }), false);
});

test('the fuel: a change\'s check is paid by its order and fits a block with the largest draw', () => {
  assert.equal(upgradeFuelMax(), UPGRADE.checkFuel + Math.max(UPGRADE.sourceChar * 2 * 65536, UPGRADE.sourceChar * 65536 + UPGRADE.text + UPGRADE.cases * 2 * (UPGRADE.caseFuel + UPGRADE.fuel)));
  assert.ok(maxOrderFuel() < chainParams({ chain: 2, blockFuel: CHAIN.blockFuel, day: 2 }).orderFuel, maxOrderFuel() + ' fits');
});

test('the documents: CHAIN.md says what an AI needs to propose both kinds (within its 130 lines), CONTRACT.md the formula of what the World has earned and the end of a review nobody decides', () => {
  const chain = fs.readFileSync(new URL('../CHAIN.md', import.meta.url), 'utf8');
  const contract = fs.readFileSync(new URL('../CONTRACT.md', import.meta.url), 'utf8');
  const lang = fs.readFileSync(new URL('../LANGUAGE.md', import.meta.url), 'utf8');
  assert.ok(chain.split('\n').length - 1 <= 130 && lang.split('\n').length - 1 <= 120);
  for (const w of ['change: "same"', 'change: "view"', 'cases', 'inventor(', 'WHAT THE WORLD HAS EARNED', 'chain.<name>', 'three days']) assert.ok(chain.includes(w), w);
  for (let n = 348; n <= 358; n++) assert.ok(chain.includes(String(n)), n);
  for (const w of ['created - destroyed - cut - the starting amounts', 'Delivery chain-upgrades', 'nobody decides']) assert.ok(contract.includes(w), w);
  assert.ok(lang.includes('view fn') && lang.includes('change of the view'), 'LANGUAGE.md: what a view-only change may differ in');
  assert.ok(BOARD_SOURCE.includes('view fn draw'));
});
