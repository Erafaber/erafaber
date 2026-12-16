// The proof of delivery chain-upgrades (blockchain/CONTRACT.md, "The chain", "A new version"): improving what
// exists. A recorded scenario of three nodes in memory, joined by a link, on a chain of version 2 with $FABER and
// a second seed (chain.board), whose day is DAY blocks (a cancel waits 2 blocks, a vote 6 and its delay 2, a
// review nobody decides 6). After every block the three nodes agree on its hash and state digest, and on every
// node the invariant holds: created - destroyed - cut = the sum of every free, locked and deposited amount.
// p0 invents the things and the rule; p1..p8 are the validators; p9 asks the reviews. In order:
//   blocks 1-4, the World young: p0 proposes the amounts (young 60, plant 1), the rule chain.sky, the things pot
//      and counter (a number, cap 9), all free; approved. p2 bumps the counter (the real key holds 1); p3
//      installs `user` (calls thing.counter by name) and `pinned` (thing.counter@1). p5's view-only proposals of
//      the seed chain.board that also change an entry (355), a helper an entry uses (355), the reach (353), add
//      an entry (354): each refused at once, at its proposer's cost only (the order's fuel); then a view of it
//      (green; a function only the view reaches; a variable of post renamed, its lines laid out again) goes to a
//      jury of three. p9 asks a review of the pot (R1).
//   block 5, what the World has earned: the amounts in force; earned 60 = young. A transfer and a deposit from
//      free move nothing earned. p1's same-behaviour versions of thing.counter that differ in a result (349), a
//      written key (350), an ending (348), are not cheaper (351), exceed the bounds (352), declare another reach
//      (353), start from a key outside the reach or of the chain's (357): each refused at once with its reason,
//      at p1's cost only. Then the cheaper one, identical on its cases (one of them bumps p2, whose real key holds
//      1: the case reads nothing of it), is paid (60 is not under 60): earned 30. p2's view of chain.sky (a rule
//      of all) is free (30 is under 60). The board's view approved; R1 keeps the pot. A snapshot of block 5.
//   block 6: the counter's same version approved: the callers follow it (a call by name, `user`) with less fuel,
//      `pinned` is refused 217, its numbers are kept; the sky's view approved by a jury of three. The rewards
//      bring earned over young again: p4's view of the counter is paid, and its draw plants a judgement (R1
//      confirmed the pot).
//   block 7-9: the counter's view approved (its numbers kept); the planted judgement answered right. R2, a review
//      of the sky's view version, retires it: the version it replaced is back in force, the view's approving
//      votes are cut. R3 of the pot nobody decides (one juror votes keep).
//   block 9-12: p3's same-behaviour version of chain.sky goes to the vote of all (its cases in every ballot),
//      approved, in force one day after. p7's view of the pot no one judges, cancelled after a day: the price back.
//   block 13: R3 ends by itself, three days after it was asked: the price back, the vote cast earns and counts
//      nothing, nobody cut; the pot is reviewed again.
//   The inventor and the proposers of counter (p0; p0, p1, p4), sky (p0; p0, p2, p3) and board (chain; chain, p5).
//   Late nodes: one that ran nothing replays every block, and one loaded from the snapshot of block 5 (the
//   counter's same version waiting for its jury) takes the blocks after: each reaches the same head and records.
// Plain ES module, the same in Node and in a browser.
//
//   const r = await upgradeScenario(crypto)   {head, blocks, checks, heads, bench, texts, seen}

import { Node, MemoryStorage } from '../src/node.js';
import { makeGenesis, orderFuelOf, CHAIN_REASON as R } from '../src/chain.js';
import { canon } from '../src/canon.js';
import { hash } from '../src/crypto.js';
import { REASON_V2 } from '../src/box.js';
import { seed } from '../src/registry.js';
import { FABER, FABER_NAME, FIRST } from '../src/faber.js';
import { UPGRADE } from '../src/limits.js';
import { MemoryLink } from './chain-link.js';
import { judgeKeys, propose as proposeThing } from './judge-scenario.js';
import { FaberBench, invariant, proposalsOf } from './faber-scenario.js';

export const UPGRADE_CHAIN = 'erafaber-upgrade-test';
export const DAY = 2;
export const PEOPLE = 10;
export const CHARTER = 'The charter of the upgrade test chain: approve what is possible in reality.\n';
export const A1 = Object.freeze({ ...FIRST, young: 60, plant: 1 });

const thing = (name, source, reach = {}, numbers) => ({ name, source, reach, numbers });

// ---------------------------------------------------------------- the seed chain.board, and its views
export const BOARD_SOURCE = `// chain.board: a notice board, a seed of the test chain
fn width(t) { return len(t); }
entry fn post(x) {
  let k = join(["chain/board/", x.who], "");
  write(k, x.text);
  return width(x.text);
}
view fn draw(x) { return {colour: "grey", text: read(join(["chain/board/", x.who], ""))}; }
fn main(x) { return 0; }
`;
export const BOARD_REACH = { write: ['chain/board/*'] };
export const BOARD = seed('board', BOARD_SOURCE, BOARD_REACH);
/** The board drawn green: only the view and a function only it reaches differ; post's variable renamed, its lines laid out again. */
export const BOARD_VIEW = thing('board', `// chain.board, a new view: green
fn width(t) { return len(t); }
entry fn post(x) { let key = join(["chain/board/", x.who], ""); write(key, x.text); return width(x.text); }
fn shade(x) { return "green"; }
view fn draw(x) { return {colour: shade(0), text: read(join(["chain/board/", x.who], ""))}; }
fn main(x) { return 0; }
`, BOARD_REACH);
export const BOARD_BAD = Object.freeze({
  entry: thing('board', BOARD_SOURCE.replace('return width(x.text);', 'return width(x.text) + 1;').replace('"grey"', '"red"'), BOARD_REACH),
  helper: thing('board', BOARD_SOURCE.replace('return len(t);', 'return len(t) * 2;').replace('"grey"', '"red"'), BOARD_REACH),
  reach: thing('board', BOARD_SOURCE.replace('"grey"', '"red"'), { read: ['chain/*'], write: ['chain/board/*'] }),
  added: thing('board', BOARD_SOURCE.replace('fn main(x)', 'entry fn wipe(x) { delete(join(["chain/board/", x.who], "")); return 0; }\nfn main(x)').replace('"grey"', '"red"'), BOARD_REACH),
});

// ---------------------------------------------------------------- the thing counter, and its new versions
const COUNTER_V1 = `// thing.counter: counts the bumps of each who
entry fn bump(x) {
  let k = join(["thing.counter/", x.who], "");
  let n = read(k);
  if n == null { n = 0; }
  let w = 0;
  for i in range(0, 40) { w = w + i; }
  write(k, n + 1);
  return n + 1;
}
view fn look(x) { return {colour: "grey", n: read(join(["thing.counter/", x.who], ""))}; }
fn main(x) { return numbers().cap; }
`;
const COUNTER_REACH = { write: ['{owner}/*'] };
export const COUNTER = thing('counter', COUNTER_V1, COUNTER_REACH, [{ favours: 'higher', name: 'cap', value: 9 }]);
const SAME_SOURCE = COUNTER_V1.replace('  let w = 0;\n  for i in range(0, 40) { w = w + i; }\n', '').replace('counts the bumps', 'counts the bumps (no wasted loop)');
export const COUNTER_SAME = thing('counter', SAME_SOURCE, COUNTER_REACH);
export const COUNTER_BAD = Object.freeze({
  result: thing('counter', SAME_SOURCE.replace('  return n + 1;', '  return n + 2;'), COUNTER_REACH),
  writes: thing('counter', SAME_SOURCE.replace('write(k, n + 1);', 'write(k, n + 2);'), COUNTER_REACH),
  ending: thing('counter', SAME_SOURCE.replace('if n == null { n = 0; }', 'if n == null { n = 0; }\n  if n == 4 { fail("four"); }'), COUNTER_REACH),
  dearer: thing('counter', COUNTER_V1.replace('range(0, 40)', 'range(0, 50)'), COUNTER_REACH),
  reach: thing('counter', SAME_SOURCE, { read: ['thing.counter/*'], write: ['{owner}/*'] }),
});
export const COUNTER_VIEW = thing('counter', SAME_SOURCE.replace('{colour: "grey"', '{colour: "blue"'), COUNTER_REACH);

// ---------------------------------------------------------------- the rule chain.sky, its view and its same version
const SKY_V1 = `// chain.sky: the colour of the sky
entry fn set(x) { write("chain/sky/colour", x.colour); return x.colour; }
view fn look(x) { return {colour: read("chain/sky/colour"), shape: "sky"}; }
fn main(x) {
  let w = 0;
  for i in range(0, 40) { w = w + i; }
  return read("chain/sky/colour");
}
`;
const SKY_REACH = { write: ['chain/sky/*'] };
export const SKY = thing('sky', SKY_V1, SKY_REACH);
export const SKY_VIEW = thing('sky', SKY_V1.replace('shape: "sky"}', 'shape: "sky", stars: 3}'), SKY_REACH);
export const SKY_SAME = thing('sky', SKY_V1.replace('  let w = 0;\n  for i in range(0, 40) { w = w + i; }\n', '').replace('the colour of the sky', 'the colour of the sky (no wasted loop)'), SKY_REACH);

export const POT = thing('pot', 'view fn look(x) { return {shape: "pot"}; }\nfn main(x) { return "pot"; }\n');
export const POT_VIEW = thing('pot', 'view fn look(x) { return {glaze: "blue", shape: "pot"}; }\nfn main(x) { return "pot"; }\n');

/** A case: the entry, its input (as JSON text), the state it starts from, the signer and caller it runs as. */
export const testCase = (entry, input, state = {}, signer = 'a'.repeat(64), caller = signer) => ({ caller, entry, input: JSON.stringify(input), signer, state });

/** The fields of a proposal of a new version of thing t (rule: of the rule or seed "chain.<t.name>") marked `change`. */
export function upgrade(t, change, cases, rule = false) {
  const f = rule ? { kind: 'propose', size: 'rule', name: t.name, era: 2, source: t.source } : proposeThing({ name: t.name, source: t.source, reach: t.reach });
  if (rule && Object.keys(t.reach).length) f.reach = t.reach;
  f.change = change;
  if (cases !== undefined) f.cases = cases;
  return f;
}

export const upgradeGenesis = (author, day = DAY) => makeGenesis(UPGRADE_CHAIN, author.pub, [FABER, BOARD], { chain: 2, day, charter: CHARTER });

/** A bench of three nodes on the chain, the author's with a storage. */
export async function upgradeBench(crypto) {
  const keys = await judgeKeys(crypto, PEOPLE, 'erafaber-upgrade-author');
  const genesis = upgradeGenesis(keys.author);
  const storage = new MemoryStorage();
  const a = await Node.create({ genesis, signer: keys.author, crypto, storage });
  const b = await Node.create({ genesis, crypto }), c = await Node.create({ genesis, crypto });
  return new FaberBench(crypto, keys, [a, b, c], new MemoryLink().join(a).join(b).join(c), genesis, storage);
}

/** What engines.mjs and upgrade-record.mjs compare: {height, hash, state, heads, checks, failed}. */
export async function upgradeSummary(crypto) {
  const r = await upgradeScenario(crypto);
  return { height: r.head.height, hash: r.head.hash, state: r.head.state, heads: hash(r.heads.join('\n')), checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => c.what) };
}

export async function upgradeScenario(crypto) {
  const B = await upgradeBench(crypto);
  const P = (i) => B.p(i), pub = (i) => B.pub(i), a = B.a, people = B.keys.people;
  const index = (k) => people.findIndex((p) => p.pub === k);
  const bal = (i) => a.balance(typeof i === 'number' ? pub(i) : i);
  const sup = () => a.supply();
  const rec = (n) => a.proposal(n);
  const jury = async (n) => (await rec(n)).jury.map((s) => index(s.validator));
  const VAL = [1, 2, 3, 4, 5, 6, 7, 8];
  const seen = {}; // what the deciders were shown, for upgrade.test.js
  let q = 0; // orders queued for the next block
  const delta = new Map(); // free moved by the orders queued, per participant
  const ord = async (i, fields) => { await B.order(P(i), fields); return q++; };
  const blk = async () => { const r = await B.block(); q = 0; delta.clear(); return r; };
  const freeOf = async (i) => (await bal(i)).free + (delta.get(i) || 0);
  const move = (i, n) => delta.set(i, (delta.get(i) || 0) + n);
  /** Transfers from the richest validators so that `to` holds n free in the next block. */
  const fund = async (to, n) => {
    let need = n - await freeOf(to);
    const rich = [];
    for (const i of VAL) if (i !== to) rich.push([await freeOf(i), i]);
    rich.sort((x, y) => y[0] - x[0] || x[1] - y[1]);
    for (const [f, i] of rich) {
      if (need <= 0) break;
      const g = f < need ? f : need;
      if (g <= 0) continue;
      await ord(i, { kind: 'call', program: FABER_NAME, entry: 'transfer', input: JSON.stringify({ to: pub(to), amount: g }) });
      move(i, -g); move(to, g); need -= g;
    }
    if (need > 0) throw new Error('the validators cannot fund ' + n + ' for p' + to);
  };
  const vote = (i, n, verdict, extra = {}) => ord(i, { kind: 'vote', proposal: n, verdict, ...extra });
  const approveAll = async (n) => { for (const j of await jury(n)) await vote(j, n, 'approve'); };
  const last = async (i) => { const l = await a.proposalsBy(pub(i)); return l[l.length - 1]; };
  const call = (i, program, entry, input) => ord(i, { kind: 'call', program, ...(entry === 'main' ? {} : { entry }), input: JSON.stringify(input) });
  const view = async (program, entry, input, id = null) => a.view(program, entry, JSON.stringify(input), null, id);
  const states = async (full) => (await a.versions(full)).map((v) => v.state);
  const authors = async (full) => (await a.versions(full)).map((v) => (v.author === 'chain' ? 'chain' : 'p' + index(v.author)));
  const props = async () => (await a.proposalsBy(pub(1))).length + (await a.proposalsBy(pub(5))).length;
  const base = async (i, fields) => orderFuelOf({ ...fields, signer: pub(i), seq: await a.nextSeq(pub(i)), sig: '0'.repeat(128) });
  let b, s0, i0, i1;

  // ---------------------------------------------------------------- blocks 1-4: the World young
  for (const i of VAL) await ord(i, { kind: 'deposit', amount: 100, from: 'locked' });
  await ord(9, { kind: 'deposit', amount: 50, from: 'locked' });
  await ord(0, { kind: 'deposit', amount: 1, from: 'locked' });
  b = await blk();
  B.check('block 1: ten starting amounts, eight validators, nothing earned', [b.reasons.every((x) => x === 0), (await sup()).earned], [true, 0]);
  await ord(0, { kind: 'propose', size: 'amounts', amounts: A1 });
  await ord(0, { kind: 'propose', size: 'rule', name: SKY.name, era: 2, source: SKY.source, reach: SKY.reach });
  await ord(0, proposeThing(POT));
  await ord(0, proposeThing(COUNTER));
  b = await blk();
  const vAmounts = 1, vSky = 2, nPot = 3, nCounter = 4;
  B.check('block 2: the amounts (young 60, plant 1), the rule chain.sky, the things pot and counter: all free', [b.reasons, (await Promise.all([1, 2, 3, 4].map(rec))).map((x) => x.price)], [[0, 0, 0, 0], [0, 0, 0, 0]]);
  for (let i = 0; i <= 9; i++) { await ord(i, { kind: 'ballot', proposal: vAmounts, choice: 'yes' }); await ord(i, { kind: 'ballot', proposal: vSky, choice: 'yes' }); }
  await approveAll(nPot); await approveAll(nCounter);
  b = await blk();
  B.check('block 3: both votes approved (in force at block 5); pot and counter approved: six valid votes, 60 created and earned', [(await rec(vAmounts)).at, (await rec(vSky)).at, (await rec(nPot)).state, (await rec(nCounter)).state, (await sup()).earned], [5, 5, 'approved', 'approved', 60]);
  B.check('the inventor of thing.counter is p0, its first version p0\'s', [await a.inventor('thing.counter'), await authors('thing.counter')], [pub(0), ['p0']]);

  // block 4: a real bump; the callers installed; view-only proposals of the seed chain.board; a review of the pot
  await call(2, 'thing.counter', 'bump', { who: pub(2) });
  const userSource = 'fn main(x) { return call("thing.counter:bump", {who: x.who}); }\n', pinnedSource = 'fn main(x) { return call("thing.counter@1:bump", {who: x.who}); }\n';
  await ord(3, { kind: 'install', name: 'user', size: 'mine', era: 2, source: userSource });
  await ord(3, { kind: 'install', name: 'pinned', size: 'mine', era: 2, source: pinnedSource });
  const iUser4 = await call(3, pub(3) + '.user', 'main', { who: 'u' });
  const bads = ['entry', 'helper', 'reach', 'added'];
  const badFuel = [];
  for (const k of bads) { const f = upgrade(BOARD_BAD[k], 'view', undefined, true); badFuel.push(await base(5, f)); await ord(5, f); }
  const iBoard = await ord(5, upgrade(BOARD_VIEW, 'view', undefined, true));
  s0 = await sup();
  const before5 = await props();
  await ord(9, { kind: 'review', program: 'thing.pot' });
  b = await blk();
  const nBoard = (await a.proposalsBy(pub(5)))[0], R1 = await last(9);
  B.check('block 4: p2\'s real bump of the counter (its key now 1) and p3\'s user call by name (1); the callers installed', [b.reasons.slice(0, 4), a.read('thing.counter/' + pub(2))], [[0, 0, 0, 0], '1']);
  B.check('a view-only proposal of the seed chain.board that also changes an entry (355), a helper an entry uses (355), the reach (353), or adds an entry (354): each refused at once', b.reasons.slice(4, 8), [R.codeDiffers, R.codeDiffers, R.reachDiffers, R.entriesDiffer]);
  B.check('each at its proposer\'s cost only: the order\'s fuel and the check\'s, no proposal number, nothing paid', [b.block.receipts.slice(4, 8).every((x, k) => x.fuel > badFuel[k] + UPGRADE.checkFuel), before5, (await a.proposalsBy(pub(5))).length, (await sup()).destroyed - s0.destroyed], [true, 0, 1, 0]);
  const board = await rec(nBoard);
  B.check('the board\'s view (green, a function only the view reaches, a variable of post renamed) goes to a jury of three, never a vote of all; free (young until block 5)', [b.reasons[iBoard], board.change, board.owner, board.jury.length, board.size, board.price, board.replaces], [0, 'view', 'chain', 3, undefined, 0, (await a.versions('chain.board'))[0].id]);
  const bw = (await a.waiting(pub((await jury(nBoard))[0]))).find((w) => w.proposal === nBoard);
  seen.view = bw;
  B.check('its jurors see the kind and the version it would replace with its source', [bw.name, bw.change, bw.replaces.version, bw.replaces.source, bw.source === BOARD_VIEW.source, bw.cases], ['chain.board', 'view', 1, BOARD_SOURCE, true, undefined]);
  B.check('R1, a review of the pot', [b.reasons[b.reasons.length - 1], (await rec(R1)).review], [0, true]);
  const fuelUser4 = b.block.receipts[iUser4].fuel, fuelBump4 = b.block.receipts[0].fuel;

  // ---------------------------------------------------------------- block 5: what the World has earned
  B.check('the start of block 5: earned 60 (the six votes), young 60 in force from this block', (await sup()).earned, 60);
  await fund(1, 30);
  await fund(6, 10);
  await ord(6, { kind: 'deposit', amount: 10, from: 'free' });
  const cases = [
    testCase('bump', { who: 'a' }), testCase('bump', { who: 'a' }, { 'thing.counter/a': 4 }), testCase('look', { who: 'a' }, { 'thing.counter/a': 7 }),
    testCase('main', null), testCase('bump', { who: pub(2) }),
  ];
  const sameBad = [
    ['result', upgrade(COUNTER_BAD.result, 'same', cases)], ['writes', upgrade(COUNTER_BAD.writes, 'same', cases)], ['ending', upgrade(COUNTER_BAD.ending, 'same', cases)],
    ['dearer', upgrade(COUNTER_BAD.dearer, 'same', cases)], ['bounds', upgrade(COUNTER_SAME, 'same', Array.from({ length: UPGRADE.cases + 1 }, () => cases[0]))],
    ['reach', upgrade(COUNTER_BAD.reach, 'same', cases)], ['outside', upgrade(COUNTER_SAME, 'same', [...cases, testCase('bump', { who: 'a' }, { ['faber/free/' + pub(1)]: 100 })])],
    ['hidden', upgrade(COUNTER_SAME, 'same', [testCase('bump', { who: 'a' }, { ['~seq/' + pub(1)]: 9 })])],
  ];
  const sameFuel = [], iBad = [];
  for (const [, f] of sameBad) { sameFuel.push(await base(1, f)); iBad.push(await ord(1, f)); }
  s0 = await sup();
  const iSame = await ord(1, upgrade(COUNTER_SAME, 'same', cases));
  const iSkyView = await ord(2, upgrade(SKY_VIEW, 'view', undefined, true));
  await approveAll(nBoard);
  for (const j of await jury(R1)) await vote(j, R1, 'keep');
  b = await blk();
  const nSame = await last(1), nSkyView = await last(2);
  B.check('block 5: a transfer and a deposit from free move nothing earned', [b.reasons.slice(0, iBad[0]).every((x) => x === 0)], [true]);
  B.check('same-behaviour versions that differ in a result (349), a written key (350), an ending (348), are not cheaper (351), exceed the bounds (352), declare another reach (353), start from a key outside the reach (357) or of the chain\'s (357): each refused at once', iBad.map((k) => b.reasons[k]), [R.differsResult, R.differsWrites, R.differsEnding, R.notCheaper, R.casesBound, R.reachDiffers, R.caseOutside, R.caseOutside]);
  B.check('each at p1\'s cost only: the order\'s fuel and more (the cases run until the first that differs), no proposal number', [iBad.every((k, m) => b.block.receipts[k].fuel > sameFuel[m]), (await a.proposalsBy(pub(1))).length], [true, 1]);
  const same = await rec(nSame), skyView = await rec(nSkyView);
  const total = (k) => same.checked.reduce((s, x) => s + x[k], 0);
  B.check('the cheaper same-behaviour version, identical on its five cases (cheaper on every bump, the same on the view and main), goes to a jury of three marked checked; paid 30: the transfer and the deposit before it left earned at 60, not under young 60', [b.reasons[iSame], same.change, same.jury.length, same.checked.length, total(1) < total(0), [0, 1, 4].every((k) => same.checked[k][1] < same.checked[k][0]), [2, 3].every((k) => same.checked[k][1] === same.checked[k][0]), same.price], [0, 'same', 3, 5, true, true, true, 30]);
  B.check('p2\'s view of the rule chain.sky, after it: free (earned 30, under young): a jury of three, not a vote of all', [b.reasons[iSkyView], skyView.change, skyView.owner, skyView.jury.length, skyView.price, skyView.size], [0, 'view', 'chain', 3, 0, undefined]);
  const sw = (await a.waiting(pub((await jury(nSame))[0]))).find((w) => w.proposal === nSame);
  seen.same = sw;
  B.check('its jurors see the cases with both versions\' results and fuel, and the version it would replace', [sw.change, sw.replaces.version, sw.replaces.source, sw.cases.length, sw.cases.map((c) => c.result), sw.cases.map((c) => [c.fuel.old, c.fuel.new]), sw.cases[1].state], ['same', 1, COUNTER.source, 5, ['1', '5', '{"colour":"grey","n":7}', '9', '1'], same.checked, { 'thing.counter/a': 4 }]);
  B.check('the case that bumps p2 reads nothing of the chain\'s real state (its key holds 1 there): it gives 1 and writes 1, as from nothing', [sw.cases[4].result, sw.cases[4].writes, a.read('thing.counter/' + pub(2))], ['1', [['thing.counter/' + pub(2), '1']], '1']);
  B.check('the board\'s view approved by its jury of three: in force at once; the version it replaced is "replaced", called by nothing (217)', [(await rec(nBoard)).state, await states('chain.board'), (await view('chain.board', 'draw', { who: 'x' })).result, (await view('chain.board', 'draw', { who: 'x' }, board.replaces)).reason], ['approved', ['replaced', 'in force'], '{"colour":"green","text":null}', REASON_V2.retired]);
  B.check('what the board\'s writing entry does is as before: post', (await a.versions('chain.board'))[1].author, pub(5));
  B.check('earned after block 5: 30 + the board\'s three votes + R1\'s three votes = 90', (await sup()).earned, 90);
  const snapFive = a.snapshotText();

  // ---------------------------------------------------------------- block 6: the callers follow; earned over young again
  await approveAll(nSame);
  await approveAll(nSkyView);
  const iBump6 = await call(2, 'thing.counter', 'bump', { who: pub(2) });
  const iUser6 = await call(3, pub(3) + '.user', 'main', { who: 'u' });
  const iPinned = await call(3, pub(3) + '.pinned', 'main', { who: 'u' });
  await fund(4, 30);
  const iCounterView = await ord(4, upgrade(COUNTER_VIEW, 'view'));
  b = await blk();
  const nCounterView = await last(4);
  B.check('block 6: the counter\'s same version approved (p1\'s, version 2), the first retired; its number kept', [(await rec(nSame)).state, await states('thing.counter'), (await a.versions('thing.counter'))[1].numbers, (await view('thing.counter', 'look', { who: pub(2) })).result], ['approved', ['retired', 'in force'], { cap: 9 }, '{"colour":"grey","n":2}']);
  B.check('the callers follow it: a call by name bumps p2 to 2 with less fuel than at block 4, so does p3\'s user program; pinned to version 1, refused 217', [b.reasons[iBump6], b.block.receipts[iBump6].fuel < fuelBump4, b.reasons[iUser6], b.block.receipts[iUser6].fuel < fuelUser4, b.endings[iPinned], b.reasons[iPinned], a.read('thing.counter/' + pub(2))], [0, true, 0, true, 1, REASON_V2.retired, '2']);
  B.check('the sky\'s view approved by a jury of three: in force at once, its stars drawn; version 1 replaced', [(await rec(nSkyView)).state, await states('chain.sky'), (await view('chain.sky', 'look', null)).result], ['approved', ['replaced', 'in force'], '{"colour":null,"shape":"sky","stars":3}']);
  const cview = await rec(nCounterView), planted = cview.jury.length === 3 ? (await rec(nCounterView + 1)) : null;
  B.check('the rewards brought earned over young: p4\'s view of the counter is paid 30; its draw planted a judgement (R1 confirmed the pot)', [b.reasons[iCounterView], cview.change, cview.price, planted !== null && planted.planted === nPot, planted !== null ? planted.outcome : null], [0, 'view', 30, true, 'approve']);

  // ---------------------------------------------------------------- blocks 7-9: the counter's view; R2 of the sky's view; R3 nobody decides
  await approveAll(nCounterView);
  const plantedJuror = index(planted.jury[0].validator), pjBefore = await bal(plantedJuror);
  await vote(plantedJuror, nCounterView + 1, 'approve');
  await fund(9, 60);
  const iR2 = await ord(9, { kind: 'review', program: 'chain.sky' });
  const iR3 = await ord(9, { kind: 'review', program: 'thing.pot' });
  b = await blk();
  const R2 = (await a.proposalsBy(pub(9)))[1], R3 = (await a.proposalsBy(pub(9)))[2];
  B.check('block 7: the counter\'s view approved (p4\'s, version 3): its number kept, drawn blue, bumps as before', [(await rec(nCounterView)).state, await states('thing.counter'), (await a.versions('thing.counter'))[2].numbers, (await view('thing.counter', 'look', { who: pub(2) })).result], ['approved', ['retired', 'retired', 'in force'], { cap: 9 }, '{"colour":"blue","n":2}']);
  B.check('the planted judgement answered as its known outcome: rewarded and counted (its juror sat on the view\'s jury too: 10 for each vote)', [(await rec(nCounterView + 1)).state, (await rec(nCounterView + 1)).right, (await bal(plantedJuror)).earned - pjBefore.earned, (await bal(plantedJuror)).judged - pjBefore.judged], ['answered', true, 20, 2]);
  const r2 = await rec(R2);
  B.check('R2: a review of the sky\'s view version (a rule\'s), by a jury drawn without its author and the asker; R3 of the pot', [b.reasons[iR2], b.reasons[iR3], r2.review, r2.owner, r2.judges, r2.thingAuthor, r2.jury.map((s) => s.validator).includes(pub(2)), (await rec(R3)).ends], [0, 0, true, 'chain', nSkyView, pub(2), false, b.height + 3 * DAY]);
  const skyViewJury = skyView.jury.map((s) => index(s.validator));
  const cutBefore = await Promise.all(skyViewJury.map((j) => bal(j)));
  for (const j of await jury(R2)) await vote(j, R2, 'retire', { wrong: 'a sky has no stars by day' });
  const R3jury = await jury(R3), R3juror = R3jury[0];
  await vote(R3juror, R3, 'keep');
  b = await blk();
  B.check('block 8: R2 decided (retire, at the next block); R3 has one vote, keep', [(await rec(R2)).state, (await rec(R2)).outcome, (await rec(R3)).state, (await rec(R3)).jury[0].vote.verdict], ['decided', 'retire', 'waiting', 'keep']);
  const p9before = await bal(9), r3Before = await bal(R3juror); // the keep vote is in: it earns only if R3 is decided
  s0 = await sup();
  const skyCases = [testCase('main', null, { 'chain/sky/colour': 'blue' }), testCase('set', { colour: 'red' }), testCase('look', null, { 'chain/sky/colour': 'blue' }), testCase('main', null, {}, 'chain', 'chain')];
  await fund(3, 30);
  const skyFuel = await base(3, upgrade(SKY_SAME, 'same', skyCases, true));
  const iSkySame = await ord(3, upgrade(SKY_SAME, 'same', skyCases, true));
  b = await blk();
  B.check('block 9: R2 took effect: the sky\'s view version retired, version 1 back in force, its view as before; the price back to p9', [(await rec(R2)).state, await states('chain.sky'), (await view('chain.sky', 'look', null)).result, (await bal(9)).free - p9before.free], ['retired', ['in force', 'retired'], '{"colour":null,"shape":"sky"}', 30]);
  B.check('the view\'s approving votes judged by R2 and cut 20 each', [(await rec(R2)).cuts, (await Promise.all(skyViewJury.map((j) => bal(j)))).map((x, k) => x.lost - cutBefore[k].lost), (await sup()).cut - s0.cut], [3, [20, 20, 20], 60]);
  const nSkySame = await last(3), skySame = await rec(nSkySame);
  B.check('p3\'s same-behaviour version of the rule chain.sky, checked on four cases against version 1 (in force again), goes to the vote of all, paid 30', [b.reasons[iSkySame], skySame.size, skySame.change, skySame.replaces, skySame.checked.length, skySame.price, b.block.receipts[iSkySame].fuel > skyFuel], [0, 'rule', 'same', (await a.versions('chain.sky'))[0].id, 4, 30, true]);
  const ballot = (await a.ballots(pub(0))).find((x) => x.proposal === nSkySame);
  seen.ballot = ballot;
  B.check('every ballot shows its cases with both versions\' results and fuel, and the version it replaces', [ballot.change, ballot.cases.map((c) => c.result), ballot.replaces.source], ['same', ['"blue"', '"red"', '{"colour":"blue","shape":"sky"}', 'null'], SKY.source]);

  // ---------------------------------------------------------------- blocks 10-13: the vote; a cancel; R3 ends by itself
  for (let i = 0; i <= 9; i++) await ord(i, { kind: 'ballot', proposal: nSkySame, choice: 'yes' });
  await fund(7, 30);
  const earnedPot = (await sup()).earned;
  const iPotView = await ord(7, upgrade(POT_VIEW, 'view'));
  b = await blk();
  const nPotView = await last(7), potView = await rec(nPotView);
  B.check('block 10: the vote on the sky\'s same version approved (in force at block 12); p7\'s view of the pot proposed, priced by what the World has earned', [(await rec(nSkySame)).state, (await rec(nSkySame)).at, b.reasons[iPotView], potView.price], ['approved', b.height + DAY, 0, earnedPot < A1.young ? 0 : 30]);
  await blk();
  b = await blk();
  B.check('block 12: the sky\'s same version in force (p3\'s), version 1 retired; it reads as before', [await states('chain.sky'), (await a.versions('chain.sky'))[2].author, (await view('chain.sky', 'look', null)).result], [['retired', 'retired', 'in force'], pub(3), '{"colour":null,"shape":"sky"}']);
  const p7before = await bal(7);
  s0 = await sup();
  i0 = await ord(7, { kind: 'cancel', proposal: nPotView });
  b = await blk();
  const r3 = await rec(R3);
  B.check('block 13: the pot\'s view no one judged, cancelled by its author a day after: the whole price back (created: it and R3\'s)', [b.reasons[i0], (await rec(nPotView)).state, (await bal(7)).free - p7before.free, (await sup()).created - s0.created], [0, 'cancelled', potView.price, potView.price + r3.price]);
  B.check('R3, asked at block 7 and paid 30, nobody decided: it ended at the start of block 13, three days after; the price back to p9; the keep vote earned and counted nothing; nobody cut; no seat waits', [r3.state, r3.ended, r3.price, (await bal(9)).free - p9before.free - 30, (await bal(R3juror)).earned - r3Before.earned, (await bal(R3juror)).judged - r3Before.judged, (await sup()).cut - s0.cut, (await Promise.all(R3jury.map((j) => a.waiting(pub(j))))).some((l) => l.some((w) => w.proposal === R3))], ['ended', 13, 30, 30, 0, 0, 0, false]);
  i1 = await ord(9, { kind: 'review', program: 'thing.pot' });
  const iVoteLate = await vote(R3jury[1], R3, 'keep');
  b = await blk();
  B.check('the pot may be reviewed again; a vote on the ended review is refused 321', [b.reasons[i1], b.reasons[iVoteLate]], [0, R.decided]);

  // ---------------------------------------------------------------- the inventor and the proposers
  B.check('the inventor stays: counter p0 (versions p0, p1, p4), sky p0 (p0, p2, p3), board chain (chain, p5), pot p0', [
    await a.inventor('thing.counter'), await authors('thing.counter'), await a.inventor('chain.sky'), await authors('chain.sky'),
    await a.inventor('chain.board'), await authors('chain.board'), await a.inventor('thing.pot'), await a.inventor('thing.none'),
  ], [pub(0), ['p0', 'p1', 'p4'], pub(0), ['p0', 'p2', 'p3'], 'chain', ['chain', 'p5'], pub(0), null]);

  // ---------------------------------------------------------------- the invariant, and late nodes
  B.check('the invariant held after every block on every node', B.invariants, 3 * a.head.height);
  const S = await sup();
  B.check('the total of $FABER is what the chain created minus what it destroyed and cut, on every node; earned on every node the same', [await Promise.all(B.nodes.map((n) => n.supply())), S.total === S.created - S.destroyed - S.cut], [[S, S, S], true]);
  const texts = [];
  for (let h = 1; h <= a.head.height; h++) texts.push(a.blockText(h));
  const count = Number(JSON.parse(a.read('~props')));
  const all = async (node) => canon([node.head, await node.supply(), await Promise.all(people.map((p) => node.balance(p.pub))), await proposalsOf(node, count),
    await Promise.all(['thing.counter', 'chain.sky', 'chain.board', 'thing.pot'].map(async (n) => [await node.versions(n), await node.inventor(n)]))]);
  const want = await all(a);
  const lateFrom = async (snap) => {
    let n;
    if (snap === null) n = await Node.create({ genesis: B.genesis, crypto });
    else { const s = new MemoryStorage(); await s.put('snapshot', snap); n = await Node.load({ genesis: B.genesis, crypto, storage: s }); }
    for (let h = n.head.height + 1; h <= texts.length; h++) {
      const r = await n.receive(texts[h - 1]);
      if (!r.ok) return 'refused block ' + h + ': ' + r.why;
      const why = invariant(n);
      if (why) return 'the invariant after block ' + h + ': ' + why;
    }
    return all(n);
  };
  B.check('a node that ran nothing replays every block to the same head, balances, supply, records, versions and inventors', await lateFrom(null), want);
  B.check('a node loaded from the snapshot of block 5 (the counter\'s same version waiting for its jury) and the blocks after: the same', await lateFrom(snapFive), want);

  return { head: a.head, blocks: B.blocks, checks: B.checks, heads: B.heads, bench: B, texts, seen, at: { same: 5, nSame } };
}
