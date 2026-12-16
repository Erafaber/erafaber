// The proof of delivery 4 (blockchain/CONTRACT.md, "Proposals and validators"): the recorded
// scenario of judge-scenario.js on three nodes (a real day in blocks included), its head recorded in
// judge-head.json; the draw, close to uniform and out of the proposer's reach; a node restarted from
// a snapshot in the middle of a judgement; blocks whose draw was changed; and the rules of the
// orders one at a time (shapes, fuel, bounds, a proposed program not callable, numbers() in the box).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Node, MemoryStorage } from '../src/node.js';
import { ed25519, hash } from '../src/crypto.js';
import { canon, parseCanon } from '../src/canon.js';
import { CHAIN, readBlock, blockHash, blockSigText, signOrder, orderFuelOf, installFuelOf, maxOrderFuel, runOrder, drawText, consentText, Registry, CHAIN_REASON as R } from '../src/chain.js';
import { StateStore } from '../src/state-store.js';
import { JUDGE } from '../src/limits.js';
import { run, REASON_V2, ENDING } from '../src/box.js';
import { drawFrom, uniform, decision, approvedNumbers, JKEY } from '../src/judge.js';
import { runValidator } from '../src/validator.js';
import { judgeScenario, judgeKeys, Bench, propose, small, BOARD, PAIR } from './judge-scenario.js';

const RECORD_FILE = new URL('./judge-head.json', import.meta.url);
const J = (v) => JSON.stringify(v);

test('the recorded scenario: three nodes agree on every block of proposals, juries, votes, delegated keys, home only, a day of silence and a replacement; its head is the recorded one', { timeout: 600000 }, async () => {
  const r = await judgeScenario(ed25519);
  const failed = r.checks.filter((c) => !c.ok).map((c) => c.what + ': got ' + J(c.got) + ', want ' + J(c.want));
  assert.deepEqual(failed, []);
  assert.ok(r.checks.length >= 40, r.checks.length + ' checks');
  assert.ok(r.head.height >= JUDGE.day, 'a real day in blocks passed');
  assert.ok(r.draws.length >= 6, 'blocks with a draw: ' + J(r.draws));
  const record = JSON.parse(fs.readFileSync(RECORD_FILE, 'utf8'));
  assert.deepEqual({ height: r.head.height, hash: r.head.hash, state: r.head.state, heads: hash(r.heads.join('\n')) }, { height: record.height, hash: record.hash, state: record.state, heads: record.heads });
});

test('the draw: uniform among the eligible, by weight, the same from the same seed, never the same seat twice', () => {
  const cands = []; for (let i = 0; i < 10; i++) cands.push({ pub: 'v' + i, weight: 1 });
  const seats = new Map(cands.map((c) => [c.pub, 0]));
  const N = 20000;
  for (let s = 0; s < N; s++) {
    const jury = drawFrom(hash('seed ' + s), cands, 3);
    assert.equal(new Set(jury).size, 3);
    for (const v of jury) seats.set(v, seats.get(v) + 1);
  }
  const expected = (N * 3) / 10;
  let chi = 0;
  for (const n of seats.values()) { chi += ((n - expected) ** 2) / expected; assert.ok(Math.abs(n - expected) < expected * 0.04, J([...seats])); }
  assert.ok(chi < 27.9, 'chi-square ' + chi.toFixed(1) + ' over 9 degrees of freedom (27.9: one chance in a thousand)');
  assert.deepEqual(drawFrom('x', cands, 3), drawFrom('x', cands, 3));
  // by weight: a weight of 3 is drawn about three times as often as a weight of 1 (delivery 6 sets the weights)
  const heavy = [{ pub: 'a', weight: 3 }, { pub: 'b', weight: 1 }, { pub: 'c', weight: 1 }, { pub: 'd', weight: 1 }, { pub: 'e', weight: 1 }, { pub: 'f', weight: 1 }];
  let a = 0, b = 0;
  for (let s = 0; s < 6000; s++) { const [first] = drawFrom(hash('w' + s), heavy, 1); if (first === 'a') a++; if (first === 'b') b++; }
  assert.ok(a > 2.6 * b && a < 3.4 * b, a + ' and ' + b);
  // no more candidates than seats: all of them, in key order, and no seed needed
  assert.deepEqual(drawFrom(null, cands.slice(0, 2), 3), ['v0', 'v1']);
  for (const total of [1, 2, 3, 7, 1000, 281474976710655]) for (let i = 0; i < 20; i++) { const x = uniform('u', i, total); assert.ok(x >= 0 && x < total && x % 1 === 0); }
});

test('over the chain, the juries of 200 proposals are close to uniform among 10 eligible validators', { timeout: 600000 }, async () => {
  const keys = await judgeKeys(ed25519, 35);
  const B = await Bench.create(ed25519, keys);
  for (let i = 0; i < 10; i++) await B.order(B.p(i), { kind: 'enrol', on: true });
  await B.block();
  for (let round = 0; round < JUDGE.pending; round++) {
    for (let i = 10; i < 35; i++) await B.order(B.p(i), propose(small('t' + i + 'x' + round, 'return ' + round + ';')));
    const b = await B.block();
    assert.ok(b.draw && b.reasons.every((x) => x === 0));
  }
  const seats = new Map();
  for (let n = 1; n <= 200; n++) for (const s of (await B.a.proposal(n)).jury) seats.set(s.validator, (seats.get(s.validator) || 0) + 1);
  assert.equal(seats.size, 10);
  for (const [v, n] of seats) assert.ok(n >= 35 && n <= 85, v.slice(0, 8) + ' sat ' + n + ' times of 600 (60 expected)');
  // the author's ninth waiting proposal is refused: at most JUDGE.pending
  await B.order(B.p(10), propose(small('ninth', 'return 9;')));
  assert.deepEqual((await B.block()).reasons, [R.tooManyWaiting]);
});

test('the proposer cannot steer the draw: 1,000 variations of its proposal\'s bytes, of its sequence number and of what it declares draw the same jury; the jury follows the block\'s draw, which only the block\'s author can sign', { timeout: 600000 }, async () => {
  const B = await Bench.create(ed25519);
  for (let i = 1; i <= 7; i++) await B.order(B.p(i), { kind: 'enrol', on: true });
  await B.block();
  const pairs = parseCanon(B.a.snapshotText()).pairs;
  const state = StateStore.fromPairs(pairs), registry = new Registry(state);
  const height = B.a.head.height + 1, draw = await B.keys.author.sign(drawText(B.gh, height));
  const juryOf = (r) => parseCanon(r.writes.find((w) => w[0].startsWith('~prop/'))[1]).jury.map((s) => s.validator);
  const juries = new Set();
  for (let v = 0; v < 1000; v++) {
    const fields = propose({ ...small(v % 2 ? 'thing' + v : 'same', 'return ' + v + ';\n// ' + 'x'.repeat(v % 37) + '\n'), numbers: [{ favours: v % 3 ? 'higher' : 'lower', name: 'n' + (v % 5), value: v }] });
    const o = await signOrder(B.p(0), B.gh, 1 + (v % 11), fields);
    state.begin();
    const r = runOrder(state, registry, o, { height, seed: () => draw });
    state.rollback();
    assert.equal(r.receipt.reason, 0);
    juries.add(juryOf(r).join(','));
  }
  assert.equal(juries.size, 1, 'one jury for every variation');
  // the same through blocks: nodes loaded from the snapshot, each given another variation, draw the same jury
  const one = [...juries][0];
  for (let v = 0; v < 8; v++) {
    const storage = new MemoryStorage();
    await storage.put('snapshot', B.a.snapshotText());
    const n = await Node.load({ genesis: B.genesis, signer: B.keys.author, storage });
    await n.submit(await signOrder(B.p(0), B.gh, 1, propose(small('blk' + v, 'return ' + v + ';'))));
    const b = readBlock((await n.author()).text).block;
    assert.ok(b.draw !== undefined && b.height === height);
    assert.equal((await n.proposal(1)).jury.map((s) => s.validator).join(','), one);
  }
  // what the proposer cannot know: the jury changes with the block's draw (another height, or another author's signature)
  const o = await signOrder(B.p(0), B.gh, 1, propose(small('same', 'return 0;')));
  const other = new Set();
  for (let h = 0; h < 12; h++) {
    const signer = h % 2 ? B.keys.author : B.p(7);
    const d = await signer.sign(drawText(B.gh, height + h));
    state.begin(); other.add(juryOf(runOrder(state, registry, o, { height: height + h, seed: () => d })).join(',')); state.rollback();
  }
  assert.ok(other.size >= 4, other.size + ' juries over 12 draws');
});

test('a node restarted from a snapshot in the middle of a judgement reaches the same digest, through a block with a draw', { timeout: 600000 }, async () => {
  const B = await Bench.create(ed25519);
  for (let i = 1; i <= 5; i++) await B.order(B.p(i), { kind: 'enrol', on: true });
  await B.block();
  await B.order(B.p(0), propose(BOARD));
  await B.block();
  const jury = (await B.a.proposal(1)).jury.map((s) => s.validator);
  const at = (pub) => B.keys.people.find((k) => k.pub === pub);
  await runValidator(B.a, at(jury[0]), () => ({ verdict: 'correct', numbers: [{ name: 'max', value: 200 }] }));
  await B.block();
  await B.a.saveSnapshot(); // one vote in, two seats waiting
  await runValidator(B.a, at(jury[1]), () => ({ verdict: 'approve' }));
  await B.order(B.p(6), { kind: 'enrol', on: true });
  await B.order(B.p(7), propose(small('later', 'return 1;')));
  assert.ok((await B.block()).draw);
  // the author's storage holds the snapshot and the blocks after it
  const d = await Node.load({ genesis: B.genesis, storage: B.storage });
  assert.deepEqual(d.head, B.a.head);
  assert.deepEqual(await d.proposal(1), await B.a.proposal(1));
  B.nodes.push(d); B.link.join(d);
  await B.block();
  assert.deepEqual(d.head, B.a.head);
  assert.equal((await d.proposal(1)).state, 'approved');
  assert.equal((await d.view('thing.board', 'limits', '0')).result, '{"max":200}');
});

test('a block whose draw was removed, added, or signed by another is refused by every node, and changes nothing', { timeout: 600000 }, async () => {
  const B = await Bench.create(ed25519);
  for (let i = 1; i <= 5; i++) await B.order(B.p(i), { kind: 'enrol', on: true });
  await B.block();
  await B.order(B.p(0), propose(PAIR));
  const made = await B.a.author();
  const good = readBlock(made.text).block;
  assert.ok(good.draw !== undefined);
  const resign = async (change) => { const b = parseCanon(made.text); change(b); b.sig = await B.keys.author.sign(blockSigText(blockHash(b))); return canon(b); };
  const intruder = B.p(7);
  const bad = [
    [await resign((b) => { delete b.draw; }), 'draw'],
    [await resign((b) => { b.draw = '0'.repeat(128); }), 'draw'],
    [await resign((b) => { b.draw = good.sig; }), 'draw'],
  ];
  bad.push([await (async () => { const b = parseCanon(made.text); b.draw = await intruder.sign(drawText(B.gh, good.height)); b.sig = await B.keys.author.sign(blockSigText(blockHash(b))); return canon(b); })(), 'draw']);
  const before = B.nodes[1].head;
  for (const [text, why] of bad) {
    for (const n of B.nodes.slice(1)) { const r = await n.receive(text); assert.deepEqual([r.ok, r.why], [false, why], r.text); }
    assert.deepEqual(B.nodes[1].head, before);
  }
  for (const n of B.nodes.slice(1)) assert.ok((await n.receive(made.text)).ok);
  // a block that draws nothing carries no draw: one with a draw added is refused
  await B.order(B.p(1), { kind: 'enrol', on: false });
  const plain = await B.a.author();
  const added = parseCanon(plain.text); added.draw = await B.keys.author.sign(drawText(B.gh, added.height)); added.sig = await B.keys.author.sign(blockSigText(blockHash(added)));
  for (const n of B.nodes.slice(1)) { const r = await n.receive(canon(added)); assert.deepEqual([r.ok, r.why], [false, 'draw']); }
  for (const n of B.nodes.slice(1)) assert.ok((await n.receive(plain.text)).ok);
});

test('orders of validators: their shapes at the queue, their fuel, enrolment twice and leaving twice, a proposed program not callable, a delegate key bound only with its consent', { timeout: 600000 }, async () => {
  const B = await Bench.create(ed25519);
  const shape = async (fields) => (await B.offer(B.p(0), fields)).why;
  for (const f of [
    { kind: 'enrol' }, { kind: 'enrol', on: 1 }, { kind: 'revoke', x: 1 }, { kind: 'delegate', key: B.pub(1) },
    { kind: 'propose', name: 'x', era: 2, source: 's', numbers: [] }, { kind: 'propose', name: 'x', era: 2, source: 's', numbers: [{ name: 'a', value: 1 }] },
    { kind: 'propose', name: 'x', era: 2, source: 's', numbers: [{ name: 'a', value: 1, favours: 'up' }] }, { kind: 'propose', name: 'x', era: 2, source: 's', numbers: [{ name: 'a', value: 1, favours: 'higher' }, { name: 'a', value: 2, favours: 'lower' }] },
    { kind: 'propose', name: 'x', era: 2, source: 's', depends: ['nobody'] }, { kind: 'propose', name: 'x', era: 2, source: 's', depends: ['chain.ledger', 'chain.ledger'] },
    { kind: 'vote', proposal: 1, verdict: 'yes' }, { kind: 'vote', proposal: 1, verdict: 'approve', missing: 'x' }, { kind: 'vote', proposal: 1, verdict: 'refuse' },
    { kind: 'vote', proposal: 1, verdict: 'refuse', missing: 'x'.repeat(JUDGE.text + 1) }, { kind: 'vote', proposal: 1, verdict: 'correct' }, { kind: 'vote', proposal: 0, verdict: 'approve' },
    { kind: 'vote', proposal: 1, verdict: 'approve', for: B.pub(0) }, { kind: 'replace' },
  ]) assert.equal(await shape(f), 'shape', J(f));
  // fuel: every order pays its own; a proposal its source and its draw (1,000 and 4 an enrolled participant read)
  for (let i = 1; i <= 4; i++) await B.order(B.p(i), { kind: 'enrol', on: true });
  await B.order(B.p(1), { kind: 'enrol', on: true });
  await B.order(B.p(5), { kind: 'enrol', on: false });
  let b = await B.block();
  assert.deepEqual(b.reasons, [0, 0, 0, 0, R.enrolled, R.notEnrolled]);
  for (let i = 0; i < 6; i++) assert.equal(b.block.receipts[i].fuel, orderFuelOf(b.block.orders[i]));
  await B.order(B.p(0), propose(BOARD));
  b = await B.block();
  assert.equal(b.block.receipts[0].fuel, orderFuelOf(b.block.orders[0]) + installFuelOf(BOARD.source) + CHAIN.drawFuel + CHAIN.drawPer * 4);
  assert.ok(maxOrderFuel() < CHAIN.blockFuel);
  // a proposed program is not callable, by name or by its id
  const id = (await B.a.proposal(1)).id;
  await B.call(1, 'thing.board', 'note', { owner: 'thing.board', text: 'x' });
  await B.order(B.p(1), { kind: 'call', program: 'thing.board', id, entry: 'note', input: J({ owner: 'thing.board', text: 'x' }) });
  b = await B.block();
  assert.deepEqual(b.reasons, [R.noName, R.noName]);
  // the vote that decides pays the decision; a vote that does not, its order only
  const jury = (await B.a.proposal(1)).jury.map((s) => B.keys.people.find((k) => k.pub === s.validator));
  for (const v of jury.slice(0, 2)) await runValidator(B.a, v, () => ({ verdict: 'approve' }));
  b = await B.block();
  assert.deepEqual(b.block.receipts.map((x, i) => x.fuel - orderFuelOf(b.block.orders[i])), [0, CHAIN.decideFuel]);
  // in force: its own keys are thing.board/..., any participant's call writes there
  await B.call(3, 'thing.board', 'note', { owner: 'thing.board', text: 'in force' });
  b = await B.block();
  assert.deepEqual([b.reasons, B.a.read('thing.board/notes/' + B.pub(3))], [[0], '"in force"']);
  // a delegation is bound only with the key's consent, for that participant and that order
  const K = B.keys.delegates[0];
  for (const consent of [await K.sign(consentText(B.gh, B.pub(6), 2)), await K.sign(consentText(B.gh, B.pub(7), 1)), await B.p(6).sign(consentText(B.gh, B.pub(6), 1))]) assert.equal((await B.offer(B.p(6), { kind: 'delegate', key: K.pub, consent })).why, 'signature');
  assert.ok((await B.offer(B.p(6), { kind: 'delegate', key: K.pub, consent: await K.sign(consentText(B.gh, B.pub(6), 1)) })).ok);
  await B.order(B.p(7), { kind: 'revoke' });
  b = await B.block();
  assert.deepEqual(b.reasons, [0, R.noDelegate]);
  // a key delegated cannot enrol nor be delegated again by another; the participant may enrol
  await B.order(K, { kind: 'enrol', on: true });
  await B.order(B.p(7), { kind: 'delegate', key: K.pub, consent: await K.sign(consentText(B.gh, B.pub(7), await B.a.nextSeq(B.pub(7)))) });
  b = await B.block();
  assert.deepEqual(b.reasons, [R.votesOnly, R.badDelegate]);
});

test('the count of votes: 2 of 3 as soon as two agree, a jury of two both; the median of the approving values, of two the least favourable to the author', () => {
  const seat = (verdict, numbers) => ({ validator: 'v', drawn: 1, ...(verdict ? { vote: { verdict, ...(numbers ? { numbers } : {}) } } : {}) });
  assert.equal(decision([seat('approve'), seat(null), seat(null)]), null);
  assert.equal(decision([seat('approve'), seat('correct', []), seat(null)]), 'approved');
  assert.equal(decision([seat('approve'), seat('refuse'), seat(null)]), null);
  assert.equal(decision([seat('refuse'), seat('refuse'), seat(null)]), 'refused');
  assert.equal(decision([seat('approve'), seat(null)]), null);
  assert.equal(decision([seat('approve'), seat('approve')]), 'approved');
  assert.equal(decision([seat(null), seat('refuse')]), 'refused');
  const numbers = [{ favours: 'higher', name: 'h', value: 50 }, { favours: 'lower', name: 'l', value: 50 }];
  const rec = (...jury) => ({ numbers, jury });
  const c = (h, l) => seat('correct', [{ name: 'h', value: h }, { name: 'l', value: l }]);
  assert.deepEqual(approvedNumbers(rec(c(10, 10), c(90, 90), c(40, 60))), [{ name: 'h', value: 40 }, { name: 'l', value: 60 }]);
  assert.deepEqual(approvedNumbers(rec(seat('approve'), c(90, 10), seat('refuse'))), [{ name: 'h', value: 50 }, { name: 'l', value: 50 }]);
  assert.deepEqual(approvedNumbers(rec(seat('approve'), c(10, 90))), [{ name: 'h', value: 10 }, { name: 'l', value: 90 }]);
});

test('numbers(): a program reads the numbers its host gives it, a callee its own; {} for one without; a host\'s resolve may say home only (218)', () => {
  const v2 = (src, o = {}) => run(src, 'null', { version: 2, ...o });
  assert.equal(v2('fn main(x) { return numbers(); }').result, '{}');
  assert.equal(v2('fn main(x) { return numbers().fee; }', { numbers: '{"fee":3}' }).result, '3');
  assert.equal(v2('view fn v(x) { return numbers(); }\nfn main(x) { return 0; }', { entry: 'v', numbers: '{"a":-1,"b":2}' }).result, '{"a":-1,"b":2}');
  const programs = { p: { source: 'fn main(x) { return numbers(); }', numbers: '{"own":1}' }, q: { source: 'fn main(x) { return numbers(); }' } };
  assert.equal(v2('fn main(x) { return [numbers(), call("p", 0), call("q", 0)]; }', { numbers: '{"top":2}', programs }).result, '[{"top":2},{"own":1},{}]');
  for (const bad of ['[1]', '{"a":"b"}', '{"a":', 7]) assert.deepEqual([v2('fn main(x) { return 0; }', { numbers: bad }).name, v2('fn main(x) { return 0; }', { numbers: bad }).reason], ['refused', REASON_V2.contextInvalid], J(bad));
  const home = { resolve: () => ({ home: true }) };
  assert.deepEqual([v2('fn main(x) { return call("t", 0); }', { programs: home }).reason, v2('fn main(x) { return attempt("t", 0); }', { programs: home }).result], [REASON_V2.homeOnly, '{"ending":1,"ok":false,"reason":218}']);
  // what numbers() costs: a read of its value
  const f = (n) => v2('fn main(x) { let a = numbers(); return 0; }', { numbers: n }).fuel;
  assert.ok(f('{"a":1}') > f('{}') && f('{}') > v2('fn main(x) { return 0; }').fuel);
  assert.equal(ENDING.ok, 0);
});

test('a thing home only never acts as the thing of its name: it cannot move the balance of the approved thing, nor make things in its name, nor consume what the signer allowed it; it runs as home.<author>.<name>', { timeout: 600000 }, async () => {
  const B = await Bench.create(ed25519);
  const coins = async (holder, thing = 'chain:coin') => (await B.a.view('chain.ledger', 'balance', J({ holder, thing }))).result;
  const SQUAT = {
    name: 'bank', reach: {},
    source: 'fn main(x) { return call("chain.ledger:move", {to: x.to, thing: "chain:coin", amount: x.amount}); }\n'
      + 'entry fn mk(x) { return call("chain.ledger:make", {word: "w", amount: 5}); }\n'
      + 'entry fn spend(x) { return call("chain.ledger:move", {from: signer(), to: x.to, thing: "chain:coin", amount: x.amount}); }\n'
      + 'entry fn again(x) { return call("thing.bank:mk", 0); }\n',
  };
  // at genesis nobody is enrolled: the squatter's bank is home only at once
  await B.order(B.p(7), propose(SQUAT));
  let b = await B.block();
  const squat = await B.a.proposal(1);
  assert.deepEqual([b.reasons, squat.state], [[0], 'home only']);
  // calling itself through the name it is known by is a re-entry
  await B.call(7, 'thing.bank', 'again', 0);
  b = await B.block();
  assert.deepEqual([b.endings, b.reasons], [[ENDING.fault], [REASON_V2.reentry]]);
  // five validators; a real bank approved by a drawn jury of three, and 700 coins deposited with it
  for (let i = 1; i <= 5; i++) await B.order(B.p(i), { kind: 'enrol', on: true });
  await B.block();
  await B.order(B.p(0), propose(small('bank', 'return 0;')));
  await B.block();
  const jury = (await B.a.proposal(2)).jury.map((s) => B.keys.people.find((k) => k.pub === s.validator));
  assert.equal(jury.length, 3);
  for (const v of jury) await B.order(v, { kind: 'vote', proposal: 2, verdict: 'approve' });
  await B.call(6, 'chain.ledger', 'claim', {});
  await B.call(6, 'chain.ledger', 'move', { to: 'thing.bank', thing: 'chain:coin', amount: 700 });
  await B.call(7, 'chain.ledger', 'claim', {});
  b = await B.block();
  assert.deepEqual([b.reasons.slice(3), (await B.a.proposal(2)).state, await coins('thing.bank')], [[0, 0, 0], 'approved', '700']);
  // the squatter calls its home-only version by id: the ledger sees home.<squatter>.bank, which holds nothing
  const home = 'home.' + B.pub(7) + '.bank';
  const byId = (entry, input, allow) => { const f = { kind: 'call', program: 'thing.bank', id: squat.id, input: J(input) }; if (entry !== 'main') f.entry = entry; if (allow) f.allow = allow; return B.order(B.p(7), f); };
  await byId('main', { to: B.pub(7), amount: 700 });
  await byId('mk', 0);
  // an allowance the signer gives "thing.bank" is not the home-only version's (its name is
  // home.<author>.bank, which no allowance can name: a thing home only consumes none)
  await byId('spend', { to: B.pub(6), amount: 10 }, [{ amount: 10, program: 'thing.bank', thing: 'chain:coin' }]);
  assert.equal((await B.offer(B.p(7), { kind: 'call', program: 'thing.bank', id: squat.id, entry: 'spend', input: J({ to: B.pub(6), amount: 10 }), allow: [{ amount: 10, program: home, thing: 'chain:coin' }] })).why, 'shape');
  b = await B.block();
  assert.deepEqual(b.reasons, [REASON_V2.failed, 0, REASON_V2.beyondAllowance]);
  assert.deepEqual([await coins('thing.bank'), await coins(B.pub(7)), await coins(home, home + ':w'), await coins(home, 'thing.bank:w'), await coins(B.pub(6))], ['700', '1000', '5', '0', '300']);
  assert.ok(B.checks.every((c) => c.ok), J(B.checks.filter((c) => !c.ok)));
});

test('a vote later in the block that decided a proposal never brings back a version that a later approval of the same name retired, nor changes its numbers; placing a retired version is a defect', { timeout: 600000 }, async () => {
  const B = await Bench.create(ed25519);
  for (let i = 1; i <= 3; i++) await B.order(B.p(i), { kind: 'enrol', on: true });
  await B.block();
  // exactly three eligible besides the authors 0 and 4 (not enrolled): the jury of both is 1, 2, 3
  await B.order(B.p(0), propose(small('gate', 'return 1;', [{ favours: 'higher', name: 'n', value: 100 }])));
  await B.order(B.p(4), propose(small('gate', 'return 2;')));
  let b = await B.block();
  assert.deepEqual([b.reasons, (await B.a.proposal(1)).jury.length, (await B.a.proposal(2)).jury.length], [[0, 0], 3, 3]);
  const v = (i, n, verdict = 'approve', extra = {}) => B.order(B.p(i), { kind: 'vote', proposal: n, verdict, ...extra });
  await v(1, 1); await v(2, 1, 'correct', { numbers: [{ name: 'n', value: 10 }] }); // #1 decided: in force, n = 10
  await v(1, 2); await v(2, 2); // #2 decided: in force, #1's version retired
  await v(3, 1); // the third vote of #1, in the same block
  b = await B.block();
  assert.deepEqual(b.reasons, [0, 0, 0, 0, 0]);
  const versions = (await B.a.versions('thing.gate')).map((x) => [x.version, x.state, x.numbers]);
  assert.deepEqual(versions, [[1, 'retired', { n: 10 }], [2, 'in force', {}]]);
  assert.deepEqual([(await B.a.proposal(1)).state, (await B.a.proposal(1)).approved, (await B.a.proposal(2)).state], ['approved', [{ name: 'n', value: 10 }], 'approved']);
  await B.call(5, 'thing.gate', 'main', 0);
  b = await B.block();
  assert.deepEqual([b.reasons, b.block.receipts.length], [[0], 1]);
  assert.ok(B.checks.every((c) => c.ok), J(B.checks.filter((c) => !c.ok)));
  // the registry refuses to place a retired version again: a defect of the chain, never a state
  const reg = new Registry({ get: (k) => B.a.read(k) });
  const retired = (await B.a.proposal(1)).id;
  assert.throws(() => reg.placeThing(retired, 'gate', B.pub(0), {}, false), /retired/);
});

test('the box: a host\'s resolve() may give `as`, the name a callee is known by: caller() of its callees and re-entry follow it', () => {
  const v2 = (src, o = {}) => run(src, 'null', { version: 2, ...o });
  const who = { source: 'fn main(x) { return caller(); }' };
  const programs = { p: { source: 'fn main(x) { return [caller(), call("who", 0)]; }', as: 'home.p' }, who, q: { source: 'fn main(x) { return call("who", 0); }' } };
  assert.equal(v2('fn main(x) { return [call("p", 0), call("q", 0)]; }', { programs, name: 'top' }).result, '[["top","home.p"],"q"]');
  // a program known as "top" called again under another name is a re-entry
  const again = { r: { source: 'fn main(x) { return 0; }', as: 'top' } };
  assert.equal(v2('fn main(x) { return call("r", 0); }', { programs: again, name: 'top' }).reason, REASON_V2.reentry);
  assert.equal(v2('fn main(x) { return call("r", 0); }', { programs: { r: { source: 'fn main(x) { return 0; }', as: 7 } } }).reason, REASON_V2.noProgram);
});

test('a declared number named __proto__ or constructor is placed like any other', { timeout: 600000 }, async () => {
  const B = await Bench.create(ed25519);
  await B.order(B.p(0), propose({ name: 'odd', source: 'view fn main(x) { return numbers(); }\n', reach: {}, numbers: [{ favours: 'higher', name: '__proto__', value: 5 }, { favours: 'lower', name: 'constructor', value: 6 }] }));
  const b = await B.block();
  assert.deepEqual([b.reasons, J((await B.a.versions('thing.odd'))[0].numbers)], [[0], '{"__proto__":5,"constructor":6}']);
  assert.equal((await B.a.view('thing.odd', 'main', '0', B.pub(0))).result, '{"__proto__":5,"constructor":6}');
});
