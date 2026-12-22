// The proof of row 9a on a chain (blockchain/CONTRACT.md, "The World in groups of programs"; src/messages.js): the
// recorded scenario of messages-scenario.js, its head in messages-head.json; one writer a key, on every way a program
// comes in; Era version 5 alone; the record of a block's messages checked by every node; an inbox that is gone; how
// long a sender can learn what became of a message; what a message may carry and what it never costs; goods. The
// attacks are in messages-attacks.test.js, the order of the orders in messages-population.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ed25519, hash } from '../src/crypto.js';
import { canon } from '../src/canon.js';
import { makeGenesis, genesisShape, orderShape, readBlock, blockHash, blockSigText, blockText, CHAIN_REASON as R } from '../src/chain.js';
import { REASON_V2 } from '../src/box.js';
import { MESSAGES } from '../src/limits.js';
import { FABER, FABER_V5, FABER_NAME, FABER_THING } from '../src/faber.js';
import { seed } from '../src/registry.js';
import { fateOf, costOf, MKEY } from '../src/messages.js';
import { LEDGER } from './chain-ledger.js';
import { messagesScenario } from './messages-scenario.js';
import { KEEPER, BUYER, PAID, BELL, TICK, SENDER, installMine, proposeThing5, proposeRule5, messageBench } from './message-programs.js';

const J = (v) => JSON.stringify(v);
let proof = null;
const theProof = async () => (proof = proof || await messagesScenario(ed25519));
const mailOf = (b) => b.block.messages || { lost: [], refused: [], runs: [] };
const TAKE = 'entry fn take(x) { return 0; }\nfn main(x) { return 0; }\n';
const INBOX = { entry: 'take', fuel: 200, queue: 10, sender: 10 };

test('the recorded scenario: programs that read, purely call and message each other, a rule at every block, a payment by message and refusals; three nodes agree on every block, late ones reach the same head; its head is the recorded one', { timeout: 60000 }, async () => {
  const r = await theProof();
  assert.deepEqual(r.checks.filter((c) => !c.ok).map((c) => c.what + ': got ' + J(c.got) + ', want ' + J(c.want)), []);
  assert.ok(r.checks.length >= 19, r.checks.length + ' checks');
  const record = JSON.parse(fs.readFileSync(new URL('./messages-head.json', import.meta.url), 'utf8'));
  assert.deepEqual([r.head.height, r.head.hash, r.head.state, hash(r.heads.join('\n'))], [record.height, record.hash, record.state, record.heads], 'the recorded head (messages-record.mjs)');
});

test('one writer a key: a declaration whose write list reaches any other key is refused, installed, proposed or in a genesis; the same for the reach of an entry and an inbox that is not one', async () => {
  const B = await messageBench(ed25519, { people: 3, count: 2 });
  const p = (reach, more = {}) => ({ source: TAKE, reach, ...more });
  const me = B.pub(0), own = { write: ['{self}/*'] };
  const bad = [
    [p({ write: ['*'] }), R.writesOthers], [p({ write: ['{owner}/x'] }), R.writesOthers], [p({ write: [me + '.a/x'] }), R.writesOthers], [p({ write: ['{self}x'] }), REASON_V2.reachInvalid],
    [p({ write: ['{self}/a', 'chain/x'] }), R.writesOthers], [p({ write: ['{input.a}/x'] }), R.writesOthers], [p({ write: ['faber/free/*'] }), R.writesOthers],
    [p({ write: ['{self}'] }), R.writesOthers], [p({ read: ['~msg/*'] }), REASON_V2.hiddenKey],
    [p({ write: ['{self}/a/*'] }, { entries: { take: { write: ['{self}/*'] } } }), R.entryReach], [p({ read: ['x'] }, { entries: { take: { read: ['y'] } } }), R.entryReach],
    [p(own, { entries: { none: { read: [] } } }), R.entryReach],
    [p(own, { inbox: { ...INBOX, entry: 'none' } }), R.badInbox], [p(own, { inbox: { ...INBOX, fuel: MESSAGES.most + 1 } }), R.badInbox], [p(own, { inbox: { ...INBOX, queue: 0 } }), R.badInbox],
    [p(own, { inbox: { ...INBOX, sender: MESSAGES.sender + 1 } }), R.badInbox], [{ ...p(own, { inbox: { ...INBOX } }), source: 'view fn take(x) { return 0; }\nfn main(x) { return 0; }\n' }, R.badInbox],
  ];
  for (const [d] of bad) await B.order(B.p(0), installMine('a', d));
  let b = await B.block();
  assert.deepEqual(b.reasons, bad.map((x) => x[1]), 'installed');
  for (const [d] of bad) await B.order(B.p(0), proposeThing5({ name: 'a', ...d }));
  b = await B.block();
  assert.deepEqual(b.reasons, bad.map((x) => x[1]), 'proposed as a thing');
  for (const [d] of bad) await B.order(B.p(0), proposeRule5({ name: 'a', ...d }));
  b = await B.block();
  assert.deepEqual(b.reasons, bad.map((x) => x[1]), 'proposed as a rule');
  for (const [d] of bad) assert.throws(() => messageGenesis(B, [seed('a', d.source, d.reach, 5, { entries: d.entries, inbox: d.inbox })]), J(d.reach));
  assert.equal(genesisShape(messageGenesis(B, [seed('a', TAKE, own, 5, { entries: { take: { write: ['{self}/x'] } }, inbox: INBOX })])), '');
  // the reach it does have: any key but the chain's own is read
  await B.order(B.p(0), installMine('a', p({ read: ['*'], write: ['{self}/x', '{self}/y/{owner}/*'] })));
  assert.deepEqual((await B.block()).reasons, [0]);
  assert.deepEqual(B.checks, []);
});
const messageGenesis = (B, seeds, faber = FABER_V5) => makeGenesis('g', B.keys.author.pub, [faber, ...seeds], { chain: 5, day: 2, charter: 'c' });

test('chain version 5 admits programs of Era version 5 alone, seeds too (306); its genesis names its three fuels; orders of earlier versions keep their shape', async () => {
  const B = await messageBench(ed25519, { people: 2, count: 1 });
  for (const era of [2, 3, 4]) await B.order(B.p(0), { kind: 'install', name: 'a' + era, size: 'mine', era, source: 'fn main(x) { return 0; }\n' });
  for (const era of [2, 4]) await B.order(B.p(0), { kind: 'propose', name: 't' + era, era, source: 'fn main(x) { return 0; }\n' });
  assert.deepEqual((await B.block()).reasons, Array(5).fill(R.eraUnknown));
  assert.throws(() => messageGenesis(B, [LEDGER]));
  assert.throws(() => messageGenesis(B, [], FABER), 'the currency of the earlier versions');
  const g = messageGenesis(B, []);
  assert.deepEqual([g.chain, g.era, g.messageFuel, g.ruleFuel, g.blockFuel], [5, 5, 4000000, 4000000, 24000000]);
  assert.notEqual(genesisShape({ ...g, messageFuel: 100000 }), '');
  const least = costOf(MESSAGES.most, MESSAGES.record);
  assert.deepEqual([genesisShape({ ...g, messageFuel: least - 1 }) === '', genesisShape({ ...g, messageFuel: least })], [false, '']);
  assert.notEqual(genesisShape({ ...g, blockFuel: 20000000 }), '', 'the orders keep the fuel they have on earlier versions');
  const install = { seq: 1, signer: B.pub(0), sig: 'a'.repeat(128), ...installMine('a', { source: TAKE, reach: {}, inbox: INBOX }) };
  assert.equal(orderShape(install, 5, true), '');
  assert.notEqual(orderShape(install, 4, true), '');
});

test('every node checks the record of a block\'s messages: a changed one is refused with why "messages"', async () => {
  const B = await messageBench(ed25519, { people: 3, count: 2 });
  await B.order(B.p(0), installMine('box', { source: TAKE, reach: {}, inbox: INBOX }));
  await B.order(B.p(1), installMine('s', SENDER));
  await B.block();
  await B.call(1, B.pub(1) + '.s', 'send_all', [[B.pub(0) + '.box', 1, 2], ['chain.none', 1, 1]]);
  await B.block();
  const forged = async (change) => {
    const r = await B.a.author(), b = JSON.parse(r.text);
    change(b);
    delete b.sig;
    b.sig = await B.keys.author.sign(blockSigText(blockHash(b)));
    const out = [readBlock(blockText(b)).bad, await B.nodes[1].receive(blockText(b))];
    assert.equal((await B.nodes[1].receive(r.text)).ok, true);
    return out;
  };
  let [bad, r] = await forged((b) => { b.messages.runs[0].count = 1; });
  assert.deepEqual([bad, r.ok, r.why], [undefined, false, 'messages']);
  await B.call(1, B.pub(1) + '.s', 'send_all', [['chain.none', 1, 1]]);
  [, r] = await forged((b) => { delete b.messages; });
  assert.deepEqual([r.ok, r.why], [false, 'messages'], 'a refusal left out');
  [, r] = await forged((b) => { b.messages = { lost: [{ from: 'a.b', number: 1, reason: 214, to: 'c.d' }], refused: [], runs: [] }; });
  assert.deepEqual([r.ok, r.why], [false, 'messages'], 'a loss that was none');
  [bad] = await forged((b) => { b.messages = { lost: [], refused: [], runs: [] }; });
  assert.notEqual(bad, undefined, 'nothing to say is left out');
});

test('a receiver whose new version takes no messages: those that waited are lost (369), later ones refused (363); its keys stay with its name', async () => {
  const B = await messageBench(ed25519, { people: 3, count: 2, messageFuel: costOf(MESSAGES.most, MESSAGES.record) });
  const box = B.pub(0) + '.box', count = { source: 'entry fn take(x) { while fuel() > 1000 { } write(join([self(), "/last"], ""), x); return 0; }\nview fn last(x) { return read(join([self(), "/last"], "")); }\nfn main(x) { return 0; }\n', reach: { write: ['{self}/last'] } };
  await B.order(B.p(0), installMine('box', { ...count, inbox: { ...INBOX, fuel: 200000 } }));
  await B.order(B.p(1), installMine('s', SENDER));
  await B.block();
  await B.call(1, B.pub(1) + '.s', 'send_all', [[box, 7, 1], [box, 8, 2]]);
  await B.block();
  await B.order(B.p(0), installMine('box', count));
  let b = await B.block();
  assert.deepEqual([b.reasons, mailOf(b).runs.map((r) => r.count), (await B.a.messages(box)).count], [[0], [1], 2], 'one fits in a block');
  await B.call(1, B.pub(1) + '.s', 'send_all', [[box, 9, 1]]);
  b = await B.block();
  assert.deepEqual([mailOf(b).lost.map((x) => [x.number, x.reason]), mailOf(b).refused.map((x) => [x.number, x.reason]), (await B.a.messages(box)).count], [[[2, R.inboxGone]], [[4, R.noInbox]], 1]);
  b = await B.block();
  assert.deepEqual([mailOf(b).lost.map((x) => x.number), (await B.a.messages(box)).count], [[3], 0]);
  assert.equal((await B.a.view(box, 'last')).result, '7', 'the new version reads what the old one wrote');
  assert.deepEqual([await B.a.sent(B.pub(1) + '.s', 1), await B.a.sent(B.pub(1) + '.s', 3), await B.a.sent(B.pub(1) + '.s', 4), await B.a.sent(B.pub(1) + '.s', 5)], [{ reason: 0, state: 'applied' }, { reason: R.inboxGone, state: 'lost' }, { reason: R.noInbox, state: 'refused' }, null]);
  assert.deepEqual(B.checks, []);
});

test('the longest message (65,536 characters, each written twice as long in its record), at the most an inbox may ask, is applied on a chain of the least messageFuel: nothing waits for ever', async () => {
  const B = await messageBench(ed25519, { people: 2, count: 2, messageFuel: costOf(MESSAGES.most, MESSAGES.record) });
  const LONG = { source: 'entry fn go(to) { let s = "\\""; while len(s) < 16384 { s = join([s, s], ""); } return send(to, join([s, slice(s, 0, 16383)], ""), null); }\nfn main(x) { return 0; }\n', reach: {} };
  const SPIN = { source: 'entry fn take(x) { write(join([self(), "/len"], ""), len(x)); while fuel() > 200 { } return 0; }\nfn main(x) { return 0; }\n', reach: { write: ['{self}/len'] }, inbox: { entry: 'take', fuel: MESSAGES.most, queue: 4, sender: 4 } };
  await B.order(B.p(0), installMine('box', SPIN));
  await B.order(B.p(1), installMine('long', LONG));
  await B.block();
  const box = B.pub(0) + '.box';
  await B.call(1, B.pub(1) + '.long', 'go', box);
  assert.deepEqual((await B.block()).reasons, [0]);
  const { count, first } = await B.a.messages(box);
  assert.deepEqual([count, first[0].value.length, canon(first[0].value).length > 131000], [1, 65536, true]);
  const b = await B.block();
  assert.deepEqual([mailOf(b).lost, (await B.a.messages(box)).count, B.a.read(box + '/len')], [[], 0, '32767']);
  assert.deepEqual(B.checks, []);
});

test('the two guides say what is true on a chain of version 5: how a program knows its owner, which seed gives $FABER, that only chain.faber moves $FABER and an order allows it to no other program', async () => {
  const guide = (name) => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8').replace(/\s+/g, ' ');
  const lang = guide('LANGUAGE.md'), chain = guide('CHAIN.md');
  // the owner: the idiom of the guide holds, the one of the older versions proves nothing
  const check = 'caller() == slice(self(), 0, 64)';
  assert.ok(lang.includes(check), 'LANGUAGE.md: ' + check);
  assert.ok(lang.includes('x.owner proves nothing'), 'LANGUAGE.md withdraws the older idiom');
  const till = (test) => ({ source: `entry fn name(x) { if not (${test}) { fail("owner only"); } write(join([self(), "/price"], ""), x.price); return 0; }\nfn main(x) { return 0; }\n`, reach: { read: ['{owner}/*'], write: ['{self}/*'] } });
  const B = await messageBench(ed25519, { people: 3, count: 2 });
  await B.order(B.p(0), installMine('till', till(check)));
  await B.order(B.p(0), installMine('old', till('caller() == x.owner')));
  // a shop that believes what it is allowed is money, and one that hands on what a message carried
  const shop = (body) => ({ source: `entry fn take(x) { ${body} return 0; }\nfn main(x) { return 0; }\n`, reach: { write: ['{self}/*'] }, inbox: { entry: 'take', fuel: 20000, queue: 4, sender: 4 } });
  await B.order(B.p(0), installMine('shop', shop('consume(x, 5); write(join([self(), "/sold"], ""), 1);')));
  await B.order(B.p(0), installMine('hand', shop('send("chain.faber", x, {gold: 5});')));
  await B.order(B.p(1), installMine('buys', { source: 'fn main(x) { let c = {}; c[x.thing] = 5; return send(x.to, x.thing, c); }\n', reach: {} }));
  assert.deepEqual((await B.block()).reasons, [0, 0, 0, 0, 0]);
  await B.call(0, B.pub(0) + '.till', 'name', { price: 100 });
  for (const p of ['till', 'old']) await B.call(1, B.pub(0) + '.' + p, 'name', { owner: B.pub(1), price: 1 });
  assert.deepEqual((await B.block()).reasons, [0, REASON_V2.failed, 0], 'the owner, a stranger, a stranger under the older idiom');
  assert.equal(B.a.read(B.pub(0) + '.till/price'), '100');
  // the currency
  assert.ok(chain.includes('FABER_V5'), 'CHAIN.md names the seed of version 5');
  assert.equal(genesisShape(messageGenesis(B, [])), '');
  assert.ok(chain.includes('inbox fuel ' + FABER_V5.inbox.fuel.toLocaleString('en-US')), 'CHAIN.md: what a payment by message asks');
  // carried
  for (const text of [lang, chain]) assert.ok(text.includes('only chain.faber moves $FABER'), 'both guides say what moves money');
  const before = [await B.a.balance(B.pub(0)), await B.a.balance(B.pub(1))];
  // $FABER allowed to a shop is no order, whether the shop is called or sent a message: it would take it for a payment
  const buys = (p, thing, to = B.pub(0) + '.' + p) => ({ kind: 'call', program: B.pub(1) + '.buys', input: J({ thing, to }), allow: [{ amount: 5, program: to, thing }] });
  const takes = { kind: 'call', program: B.pub(0) + '.shop', entry: 'take', input: J(FABER_THING), allow: [{ amount: 5, program: B.pub(0) + '.shop', thing: FABER_THING }] };
  for (const o of [buys('shop', FABER_THING), takes]) {
    const r = await B.offer(B.p(1), o);
    assert.deepEqual([r.ok, r.why], [false, 'shape'], J(r));
    assert.match(r.text, /only chain\.faber moves \$FABER/);
  }
  const shaped = (o) => ({ ...o, signer: B.pub(1), seq: 1, sig: '0'.repeat(128) });
  assert.deepEqual([orderShape(shaped(takes), 4, true), orderShape(shaped(takes), 5, false), orderShape(shaped(buys('', FABER_THING, FABER_NAME)), 5, true)], ['', '', ''], 'earlier chains, a chain without $FABER and chain.faber itself: as before');
  // any other thing is carried as before, a permission that its receiver cannot hand on
  for (const p of ['shop', 'hand']) await B.order(B.p(1), buys(p, 'gold'));
  assert.deepEqual((await B.block()).reasons, [0, 0]);
  const b = await B.block();
  assert.deepEqual([mailOf(b).lost.map((x) => [x.to, x.reason]), B.a.read(B.pub(0) + '.shop/sold')], [[[B.pub(0) + '.hand', REASON_V2.beyondAllowance]], '1']);
  assert.deepEqual([await B.a.balance(B.pub(0)), await B.a.balance(B.pub(1))], before, 'no $FABER moved');
  assert.deepEqual(B.checks, []);
});

test('what became of a message is known for a program\'s last ' + MESSAGES.fates + ' messages, and the chain keeps no more than that', async () => {
  const B = await messageBench(ed25519, { people: 2, count: 1 });
  await B.order(B.p(1), installMine('s', SENDER));
  await B.block();
  const s = B.pub(1) + '.s', kept = () => JSON.parse(B.a.snapshotText()).pairs.filter((x) => x[0].startsWith('~out/')).length;
  for (let k = 0; k < 3; k++) { await B.call(1, s, 'send_all', [['chain.none', 1, 3000]]); await B.block(); }
  assert.equal(kept(), MESSAGES.fates);
  const last = 9000, first = last - MESSAGES.fates + 1;
  for (const [n, want] of [[last, 'refused'], [first, 'refused'], [first - 1, 'unknown'], [last + 1, 'unknown'], [0, 'unknown']]) assert.equal(JSON.parse((await B.a.view(s, 'told', J(n))).result).state, want, 'message ' + n);
  // a pure store: an applied one leaves no key
  const store = { get: (k) => ({ [MKEY.sent('a')]: '5000' })[k] };
  assert.deepEqual([fateOf(store, 'a', 5000), fateOf(store, 'a', 904), fateOf(store, 'a', 5001)], [{ reason: 0, state: 'applied' }, null, null]);
});

test('money by message: what an order costs its signer is at most what it wrote; a payment lost or refused spends nothing; the total of $FABER is kept', async () => {
  const r = await theProof(), B = r.bench, a = B.a; // the scenario's chain goes on: some of its people hold free $FABER
  const frees = async () => Promise.all(B.keys.people.map(async (p) => (await a.balance(p.pub)).free));
  const rich = (await frees()).findIndex((n) => n >= 9), payer = B.pub(rich), to = B.pub(9);
  assert.ok(rich >= 0);
  const PAYS = { source: `entry fn pay(x) {
  for i in range(0, len(x.each)) {
    let c = null;
    if x.carry[i] > 0 { c = {"$FABER": x.carry[i]}; }
    send(x.at, {amount: x.each[i], to: x.to}, c);
  }
  return 0;
}
fn main(x) { return 0; }
`, reach: {} };
  await B.order(B.p(rich), installMine('pays', PAYS));
  await B.block();
  const pay = (each, carry, allowed, at = FABER_NAME) => B.order(B.p(rich), { kind: 'call', program: payer + '.pays', entry: 'pay', input: J({ at, carry, each, to }), allow: [{ amount: allowed, program: FABER_NAME, thing: FABER_THING }] });
  const before = await frees(), supply = await a.supply();
  const settle = async () => { await B.block(); const b = await B.block(); return mailOf(b).lost.filter((x) => x.to === FABER_NAME).map((x) => x.reason); };
  // three sends of 2 under an allowance of 5: the third cannot carry its part, and the order that fails sends nothing
  await pay([2, 2, 2], [2, 2, 2], 5);
  await pay([2, 2], [2, 2], 5);
  assert.deepEqual((await B.block()).reasons, [REASON_V2.beyondAllowance, 0]);
  assert.deepEqual(mailOf(await B.block()).lost, []);
  assert.deepEqual([(await frees())[rich], (await frees())[9]], [before[rich] - 4, before[9] + 4]);
  // it asks more than it carries; it carries nothing: lost, spent nothing
  await pay([3, 1], [1, 0], 5);
  assert.deepEqual(await settle(), [REASON_V2.beyondAllowance, REASON_V2.failed]);
  // more than is free, and to one that is no key
  await pay([100000], [100000], 100000);
  assert.deepEqual(await settle(), [REASON_V2.failed]);
  assert.deepEqual([(await frees())[rich], (await frees())[9]], [before[rich] - 4, before[9] + 4]);
  // an allowance to chain.faber is carried to nobody else
  await pay([1], [1], 5, 'thing.bell');
  assert.deepEqual((await B.block()).reasons, [REASON_V2.beyondAllowance]);
  assert.equal((await a.messages('thing.bell')).count, 1, 'only the rule\'s own message');
  const now = await a.supply();
  assert.deepEqual([now.total, now.free, now.created], [supply.total, supply.free, supply.created]);
  // nobody asks for another's $FABER directly: the entry pay is for messages, transfer moves the caller's own
  await B.call(9, FABER_NAME, 'pay', { amount: 1, to });
  await B.call(9, FABER_NAME, 'transfer', { amount: 1, from: payer, to: payer });
  const b = await B.block();
  assert.deepEqual(b.reasons, [REASON_V2.failed, 0]);
  assert.deepEqual([(await frees())[rich], (await frees())[9]], [before[rich] - 3, before[9] + 3]);
  assert.deepEqual(B.checks.filter((c) => !c.ok), []);
});

test('goods: one sword and two buyers give one sword and one refusal, whichever order asks first; an order with its limit price is refused when the price moved', async () => {
  const got = [];
  for (const asks of [[1, 2], [2, 1]]) {
    const B = await messageBench(ed25519, { people: 3, count: 2 });
    const keeper = B.pub(0) + '.keeper', buyer = (i) => B.pub(i) + '.buyer';
    await B.order(B.p(0), installMine('keeper', KEEPER));
    for (const i of [1, 2]) await B.order(B.p(i), installMine('buyer', BUYER));
    await B.block();
    for (const [item, price] of [['sword', 5], ['bow', 5]]) await B.call(0, keeper, 'stock', { item, price });
    await B.block();
    for (const i of asks) await B.call(i, buyer(i), 'buy', { item: 'sword', keeper, limit: 5 });
    await B.block();
    const b = await B.block();
    assert.equal(mailOf(b).lost.length, 1, 'one refusal');
    const owner = JSON.parse(B.a.read(keeper + '/own/sword'));
    assert.deepEqual([mailOf(b).lost[0].from, owner].sort(), [buyer(1), buyer(2)].sort());
    got.push(['a', 'b'][[buyer(1), buyer(2)].sort().indexOf(owner)]);
    // the price moves between the message and its applying
    await B.call(1, buyer(1), 'buy', { item: 'bow', keeper, limit: 5 });
    await B.call(0, keeper, 'stock', { item: 'bow', price: 6 });
    await B.block();
    const c = await B.block();
    assert.deepEqual([mailOf(c).lost.map((x) => [x.from, x.reason]), (await B.a.view(keeper, 'owner', '"bow"')).result], [[[buyer(1), REASON_V2.failed]], 'null']);
    for (const i of [1, 2]) await B.call(i, buyer(i), 'learn', 1);
    await B.block();
    assert.deepEqual([1, 2].filter((i) => B.a.read(buyer(i) + '/mine/sword')).map(buyer), [owner], 'each buyer knows what it has');
    assert.deepEqual(B.checks, []);
  }
  assert.deepEqual(got, ['a', 'a'], 'the first sender by name, not the first order');
});
