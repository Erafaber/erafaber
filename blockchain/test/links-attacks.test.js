// Attacks on live links, groups and slots, each on a chain of version 6 (blockchain/CONTRACT.md row 9b): a flood of asks;
// asks and closes in turn, to make every node find the groups again; a rule for links that faults or never ends; a forged
// asker; a callee that spends its caller's fuel; a caller that writes another's slot; and blocks whose author records other
// links, stands one past the ceiling or takes work past a budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { canon } from '../src/canon.js';
import { signOrder, readBlock, blockHash, blockSigText, blockText, CHAIN_REASON as R } from '../src/chain.js';
import { REASON_V2, ENDING } from '../src/box.js';
import { LINKS, GROUPS } from '../src/limits.js';
import { StateStore } from '../src/state-store.js';
import { MEMBER, POST, HAND, linkBench, mine6 } from './link-programs.js';
import { groupsOf } from './apart.js';

const J = (v) => JSON.stringify(v);
const good = async (B) => { const b = await B.block(); assert.ok(b.endings.every((r) => r === ENDING.ok), 'block ' + b.height + ': ' + b.endings + '; ' + b.reasons); return b; };
const members = async (n, opts = {}) => { const B = await linkBench(ed25519, { people: n, count: 2, ...opts }); for (let i = 0; i < n; i++) await B.install(i); await good(B); return B; };

test('a flood of asks: 64 wait for a program at most, the first of every owner before the second of any; the rest are refused at once; what its rule spends deciding them is a sixteenth of its budget a block, paid by who asked, and its own work is not touched', { timeout: 60000 }, async () => {
  const B = await linkBench(ed25519, { people: 5, count: 2 }), me = B.name(0), MANY = 40;
  await B.install(0, { ...MEMBER, source: MEMBER.source.replace('let r = have(key("set", "rule"), "true");', 'let r = false; let i = 0; while fuel() > 300 { i = i + 1; }') });
  // two owners with forty programs each, and an honest one with one, whose name sorts after theirs
  const [bad1, bad2, honest] = [1, 2, 3].sort((i, j) => (B.pub(i) < B.pub(j) ? -1 : 1));
  for (const i of [bad1, bad2]) for (let k = 0; k < MANY; k++) await B.install(i, { ...HAND, source: HAND.source + '// ' + k + '\n' }, 'h' + k);
  await B.install(honest, HAND, 'hand');
  while ((await B.block()).reasons.length);
  for (const i of [bad1, bad2]) for (let k = 0; k < MANY; k++) await B.call(i, B.name(i, 'h' + k), 'ask', [me]);
  await B.call(honest, B.name(honest, 'hand'), 'ask', [me]);
  let b = await good(B);
  const paid = b.block.receipts.reduce((s, r) => s + r.fuel, 0), l = B.linksOf(b), asks = (await B.a.links(me)).asks;
  assert.deepEqual([asks.length, l.refused.length, l.refused.every((x) => x.reason === R.tooManyAsks)], [LINKS.asks, 2 * MANY + 1 - LINKS.asks, true]);
  assert.ok(asks.some((x) => x.from === B.name(honest, 'hand')), 'the honest ask waits');
  let blocks = 0, work = 0;
  while ((await B.a.links(me)).asks.length) {
    await B.call(0, me, 'work', 440000);
    b = await good(B); blocks++;
    assert.equal(b.block.orders.length, 1, 'its own work, in every block');
    const spent = B.linksOf(b).answers.reduce((s, x) => s + x.fuel, 0);
    assert.ok(spent <= GROUPS.own / GROUPS.asks && spent > 0, 'deciding took ' + spent);
    work += spent;
    assert.ok(blocks < 30);
  }
  assert.ok(work <= paid, `decided with ${work}, paid ${paid}`);
  assert.deepEqual(B.checks, []);
  console.log(`a flood of ${2 * MANY} asks: ${LINKS.asks} waited, decided over ${blocks} blocks with ${work} units of the ${paid} their senders paid`);
});

test('asks and closes in turn, block after block: each close and each ask is paid by who sends it, the groups stay right, and nobody else\'s turn is lost', { timeout: 60000 }, async () => {
  const N = 12, B = await members(N), churn = [];
  for (let i = 1; i < N - 1; i++) await B.ask(i, [B.name(i - 1)]);
  await good(B); await good(B);
  let closed = 0, stood = 0;
  for (let h = 0; h < 16; h++) {
    // every member of the line cuts its link and asks again in the same block: in every block first (each close then finds the
    // link just accepted), then once it stands
    if (h < 4 || h % 3 === 0) for (let i = 1; i < N - 1; i++) { await B.call(i, B.name(i), 'close', B.name(i - 1)); await B.ask(i, [B.name(i - 1)]); }
    await B.call(N - 1, B.name(N - 1), 'work', 300000);
    const b = await good(B), l = B.linksOf(b);
    assert.ok(b.block.orders.some((o) => o.program === B.name(N - 1)), 'the one outside works in every block');
    closed += l.closed.length; stood += l.stand.length;
    const groups = groupsOf(StateStore.fromPairs(JSON.parse(B.a.snapshotText()).pairs));
    assert.ok(groups.every((g) => g.length <= GROUPS.programs));
    const orders = b.block.orders.map((o, k) => [o.entry, b.block.receipts[k].fuel]).filter(([e]) => e === 'close' || e === 'ask');
    churn.push(...orders.map(([, f]) => f));
  }
  assert.ok(closed >= 70 && stood >= 40, `${closed} closed, ${stood} stood`);
  assert.ok(Math.min(...churn) > 7000, 'the cheapest of these orders paid ' + Math.min(...churn));
  assert.deepEqual(B.checks, []);
});

test('a rule for links that faults, never ends, asks for memory without end or answers nonsense lets nobody in, costs only what the asker paid, and its program goes on', { timeout: 60000 }, async () => {
  const bodies = { faults: 'fail("no");', 'never ends': 'while true { }', memory: 'let l = []; while true { push(l, "aaaaaaaaaaaaaaaa"); }', text: 'return "yes";', record: 'return {most: 16};', one: 'return 1;', negative: 'return -3;', 'too large': 'return 1000000;', nothing: 'return null;' };
  const names = Object.keys(bodies), B = await linkBench(ed25519, { people: names.length + 1, count: 2 }), me = B.name(names.length);
  for (const [i, k] of names.entries()) await B.install(i, { source: `entry fn let_in(x) { write(join([self(), "/n"], ""), 1); ${bodies[k]} }\nentry fn ok(x) { return 1; }\nfn main(x) { return 0; }\n`, reach: { write: ['{self}/*'] }, links: { entry: 'let_in', fuel: 4000 } });
  await B.install(names.length);
  await good(B);
  await B.ask(names.length, names.map((_, i) => B.name(i)));
  await good(B);
  for (let i = 0; i < names.length; i++) await B.call(i, B.name(i), 'ok', 0);
  const b = await good(B), by = Object.fromEntries(B.linksOf(b).answers.map((x) => [names[names.findIndex((_, i) => B.name(i) === x.to)], [x.reason, x.fuel <= 4000]]));
  assert.deepEqual(by, { faults: [REASON_V2.failed, true], 'never ends': [R.lostFuel, true], memory: [by.memory[0], true], text: [R.linkRefused, true], record: [R.linkRefused, true], one: [R.linkRefused, true], negative: [R.linkRefused, true], 'too large': [0, true], nothing: [R.linkRefused, true] });
  assert.ok([R.lostFuel, R.lostMemory].includes(by.memory[0]), J(by));
  assert.deepEqual([(await B.a.links(me)).stands, (await B.a.link(me, B.name(names.indexOf('too large')))).most], [[B.name(names.indexOf('too large'))], GROUPS.programs], 'a number over the ceiling is the ceiling');
  assert.deepEqual([B.json(B.name(0) + '/n'), B.json(B.name(1) + '/n'), B.json(B.name(3) + '/n')], [null, null, 1], 'a rule that does not end well wrote nothing');
  assert.deepEqual(B.checks, []);
});

test('a forged asker: the rule sees the chain\'s word for who asks; a program can ask, send and close in no name but its own; a participant\'s order to the deciding entry lets nobody in', { timeout: 60000 }, async () => {
  const B = await members(4), m = (i) => B.name(i);
  // m0 lets m1 alone in; m2 asks, and says it is m1 by every way it has: an order with a forged input changes nothing
  await B.call(0, m(0), 'rule', { rule: 'mates', mates: [m(1)] });
  await good(B);
  await B.call(2, m(0), 'let_in', { brings: 1, from: m(1), room: 15, size: 1 });
  await B.ask(2, [m(0)]);
  let b = await good(B);
  assert.equal(b.block.links, undefined, 'an order to the entry is no ask');
  b = await good(B);
  assert.deepEqual(B.linksOf(b).answers.map((x) => [x.from, x.reason]), [[m(2), R.linkRefused]]);
  assert.deepEqual(B.json(m(0) + '/seen/' + m(2)), [1, 15, 1]);
  // an owner closes only the links of its own programs
  await B.ask(1, [m(0)]);
  await good(B); await good(B);
  await B.order(B.p(2), { kind: 'unlink', name: 'm', with: m(0) });
  await B.call(2, m(2), 'close', m(0));
  b = await B.block();
  assert.deepEqual([b.reasons, await B.state(1, 0)], [[R.nothingToClose, 0], 'stands']);
  assert.deepEqual(B.checks, []);
});

test('a callee that spends its caller\'s fuel, or faults, along a link: the order pays and ends, both programs\' keys are as they were, and the caller\'s next order goes on', { timeout: 60000 }, async () => {
  const B = await linkBench(ed25519, { people: 2, count: 2 }), m = (i) => B.name(i);
  await B.install(0);
  await B.install(1, { ...MEMBER, source: MEMBER.source.replace('  if has(x, "work") { spend(x.work); }', '  write(key("set", "early"), 1);\n  if x.n == 13 { while true { } }') });
  await good(B);
  await B.ask(0, [m(1)]);
  await good(B); await good(B);
  await B.call(0, m(0), 'add', { n: 13, on: [m(1)] });
  let b = await B.block();
  assert.deepEqual([b.endings, B.json(m(0) + '/sum/' + B.pub(0)), B.json(m(1) + '/set/early')], [[ENDING.outOfFuel], null, null], 'attempt() does not catch the end of the fuel');
  assert.ok(b.block.receipts[0].fuel <= 2 * GROUPS.own + 3000, 'no more than the group\'s budget');
  await B.call(0, m(0), 'add', { n: 1, on: [m(1)] });
  b = await good(B);
  assert.deepEqual([B.json(m(0) + '/sum/' + B.pub(0)), B.json(m(1) + '/sum/' + m(0)), B.json(m(1) + '/set/early')], [1, 1, 1]);
  assert.deepEqual(B.checks, []);
});

test('a caller reaches no other caller\'s slot, whatever it says it is; a slot entry sends, asks and writes nothing else', { timeout: 60000 }, async () => {
  const ODD = {
    source: POST.source.replace('entry fn put(x) {', `entry fn into(x) { write(join([self(), "/box/", x, "/letters"], ""), "mine"); return 0; }
entry fn wipe(x) { delete(join([self(), "/box/", x, "/letters"], "")); return 0; }
entry fn shared(x) { write(join([self(), "/got"], ""), 0); return 0; }
entry fn says(x) { return send(x, 1, null); }
entry fn asks(x) { return link(x); }
entry fn put(x) {`),
    reach: POST.reach, entries: Object.fromEntries(['put', 'into', 'wipe', 'shared', 'says', 'asks'].map((k) => [k, POST.entries.put])),
  };
  const B = await linkBench(ed25519, { people: 4, count: 2 }), post = B.name(0, 'post'), hand = (i) => B.name(i, 'hand');
  await B.install(0, ODD, 'post');
  for (const i of [1, 2]) await B.install(i, HAND, 'hand');
  await good(B);
  await B.call(1, hand(1), 'go', [[post + ':put', 5]]);
  await good(B);
  const before = B.a.read(post + '/box/' + hand(1) + '/letters'), want = [REASON_V2.outsideReach, REASON_V2.outsideReach, REASON_V2.outsideReach, REASON_V2.slotOnly, REASON_V2.slotOnly];
  const tries = [[post + ':into', hand(1)], [post + ':wipe', hand(1)], [post + ':shared', 0], [post + ':says', hand(1)], [post + ':asks', hand(1)]];
  for (const [e, x] of tries) await B.order(B.p(3), { kind: 'call', program: post, entry: e.split(':')[1], input: J(x) }); // a participant
  const b = await B.block();
  assert.deepEqual(b.reasons.slice(0, 3), want.slice(0, 3), 'by an order');
  const LOG = { source: 'entry fn go(x) { let out = []; for c in x { let r = attempt(c[0], c[1]); if r.ok { push(out, 0); } else { push(out, r.reason); } } write(join([self(), "/said"], ""), out); return 0; }\nfn main(x) { return 0; }\n', reach: { write: ['{self}/*'] } };
  await B.install(2, LOG, 'log');
  await good(B);
  await B.call(2, B.name(2, 'log'), 'go', tries);
  await good(B);
  assert.deepEqual(B.json(B.name(2, 'log') + '/said'), want, 'by a program');
  assert.equal(B.a.read(post + '/box/' + hand(1) + '/letters'), before);
  assert.deepEqual(B.checks, []);
});

test('a block whose author records other links, stands one past the ceiling or takes work past a budget is refused by the others, who take the honest one', { timeout: 60000 }, async () => {
  const N = GROUPS.programs + 1, B = await members(N), other = B.nodes[1];
  const forged = async (change, resign = true) => {
    const r = await B.a.author(), b = JSON.parse(r.text);
    await change(b);
    if (resign) { delete b.sig; b.sig = await B.keys.author.sign(blockSigText(blockHash(b))); }
    const bad = await other.receive(blockText(b)), text = readBlock(blockText(b)).bad;
    const honest = await other.receive(r.text);
    assert.equal(honest.ok, true, honest.why);
    return text !== undefined ? 'text' : bad.ok ? 'taken' : bad.why;
  };
  for (let i = 1; i < N; i++) await B.ask(i, [B.name(i - 1)]);
  await good(B);
  // the last link of the line would be the seventeenth program's: it waits
  assert.equal(await forged((b) => { assert.equal(b.links.wait.length, 1); b.links.stand.push(b.links.wait.pop()); b.links.stand.sort((x, y) => (canon(x) < canon(y) ? -1 : 1)); }), 'links');
  await B.call(0, B.name(0), 'close', B.name(1));
  assert.equal(await forged((b) => { b.links.closed = []; }), 'links', 'a close left out');
  await B.ask(0, [B.name(1)]);
  assert.equal(await forged((b) => { b.links = { answers: [], closed: [], refused: [], stand: [[B.name(0), B.name(1)].sort()], wait: [] }; }), 'links', 'a link nobody accepted');
  assert.equal(await forged((b) => { b.links.answers[0].reason = R.linkRefused; }), 'links', 'another answer');
  assert.equal(await forged((b) => { delete b.links; if (b.links === undefined) b.links = { answers: [], closed: [], refused: [], stand: [], wait: [] }; }), 'text', 'nothing to say is left out');
  // work past the budget: an order of m16, whose budget one order has already spent, put into the block besides
  const last = (await B.a.links(B.name(N - 1))).group.length === 1 ? N - 1 : 0, whole = Math.min(GROUPS.fuel, GROUPS.own * (await B.a.links(B.name(last))).group.length);
  await B.call(last, B.name(last), 'work', whole - 60000);
  const seq = await B.a.nextSeq(B.pub(last)), more = await signOrder(B.p(last), B.gh, seq, { kind: 'call', program: B.name(last), entry: 'work', input: '100000' });
  assert.equal(await forged((b) => { b.orders.push(more); b.receipts.push({ ...b.receipts[0], fuel: 101000 }); b.fuel += 101000; }), 'group');
  // and one that says the order ended out of fuel, which it would not have on a fresh budget
  await B.call(last, B.name(last), 'work', whole - 60000);
  const after = await signOrder(B.p(last), B.gh, await B.a.nextSeq(B.pub(last)), { kind: 'call', program: B.name(last), entry: 'work', input: '100000' });
  assert.equal(await forged((b) => { b.orders.push(after); b.receipts.push({ digest: b.receipts[0].digest, ending: ENDING.outOfFuel, fuel: 60000, reason: 0 }); b.fuel += 60000; }), 'group');
  assert.equal(B.a.head.state, other.head.state);
});
