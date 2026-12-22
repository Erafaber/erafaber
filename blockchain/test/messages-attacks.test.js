// The attacks of the study's checker on messages between programs (blockchain/study/programs/CHECK.md), each on a chain
// of version 5 (blockchain/CONTRACT.md row 9a): a bad message a block among honest ones loses only itself; a flood is
// refused at the queue; no number of characters in one block loses a message; a sender cannot be forged; a block never
// does more work on messages than its bound nor than the senders paid; no long queue starves another program, the orders
// or the rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { CHAIN_REASON as R } from '../src/chain.js';
import { REASON_V2 } from '../src/box.js';
import { MESSAGES } from '../src/limits.js';
import { PRICES_V5, applyFuel } from '../src/prices.js';
import { applyWaiting, costOf, waitingOf, MKEY } from '../src/messages.js';
import { canon } from '../src/canon.js';
import { StateStore } from '../src/state-store.js';
import { seed } from '../src/registry.js';
import { SENDER, BELL, installMine, messageBench } from './message-programs.js';

const COUNT = (inbox) => ({
  source: `entry fn take(x) { let k = join([self(), "/n"], ""); let n = 0; if exists(k) { n = read(k); } write(k, n + 1); return 0; }
entry fn work(n) { let s = 0; for i in range(0, n) { s = (s * 31 + i) % 1000003; } write(join([self(), "/w"], ""), s); return s; }
fn main(x) { return 0; }
`,
  reach: { write: ['{self}/*'] }, inbox: { entry: 'take', ...inbox },
});
const bell = { source: BELL.source.replace('return numbers().tone;', 'return 0;'), reach: BELL.reach, inbox: BELL.inbox };
const mailOf = (b) => b.block.messages || { lost: [], refused: [], runs: [] };
/** The fuel a block spent applying messages: the runs, and each message run again alone. */
const workOf = (b, to = null) => mailOf(b).runs.filter((r) => to === null || r.to === to).reduce((s, r) => s + r.fuel + (r.alone ? r.alone.fuel : 0), 0);
const appliedOf = (b) => mailOf(b).runs.reduce((s, r) => s + r.count, 0);
const num = (B, key) => { const t = B.a.read(key); return t === undefined || t === null ? 0 : JSON.parse(t); };
/** A bench with SENDER installed for participants 1 .. n and the program `p` for participant 0 (its full name in B.to). */
async function bench(p, n, opts = {}) {
  const B = await messageBench(ed25519, { people: n + 1, count: 2, ...opts });
  await B.order(B.p(0), installMine('box', p));
  for (let i = 1; i <= n; i++) await B.order(B.p(i), installMine('s', SENDER));
  const b = await B.block();
  assert.ok(b.reasons.every((x) => x === 0), b.reasons.join());
  B.to = B.pub(0) + '.box';
  B.s = (i) => B.pub(i) + '.s';
  B.send = (i, list) => B.call(i, B.s(i), 'send_all', list);
  return B;
}

test('one bad message a block among honest ones, of both kinds (it faults; it never ends): only the bad one is lost, whoever sent it', async () => {
  const B = await bench(bell, 6);
  const honest = [1, 2, 3, 4, 5];
  for (let h = 0; h < 6; h++) {
    for (const i of honest) await B.send(i, [[B.to, { n: 1 }, 3]]);
    await B.send(6, [[B.to, { n: 1 }, 1], [B.to, h % 2 ? { spin: 1 } : { bad: 1 }, 1], [B.to, { n: 1 }, 1]]);
    const b = await B.block();
    if (h === 0) continue;
    const m = mailOf(b), before = h - 1;
    assert.deepEqual(m.lost, [{ from: B.s(6), number: before * 3 + 2, reason: before % 2 ? R.lostFuel : REASON_V2.failed, to: B.to }], 'block ' + b.height);
    assert.deepEqual([m.runs.length, m.runs[0].count, m.runs[0].alone !== undefined], [1, 18, true]);
  }
  await B.block();
  for (const i of honest) assert.equal(num(B, B.to + '/by/' + B.s(i)), 18, 'every honest message applied');
  assert.equal(num(B, B.to + '/by/' + B.s(6)), 12, 'and the bad sender\'s good ones');
  assert.equal((await B.a.messages(B.to)).count, 0);
  assert.deepEqual(B.checks, []);
});

test('a flood of 400 messages a block for 10 blocks against 4 a sender and a queue of 64 costs its receiver what 4 messages a block cost, a seed and a program of mine; honest senders are still heard', async () => {
  // a seed (chain.box) has as short a name as the study's victim; a program of mine, whose keys begin with its owner's 64
  // digits, pays about 190 more for each message applied
  const work = async (mine, flood) => {
    const p = COUNT({ fuel: 500, queue: 64, sender: 4 });
    const B = await bench(p, 4, { seeds: [seed('box', p.source, p.reach, 5, { inbox: p.inbox })] });
    if (!mine) B.to = 'chain.box';
    let fuel = 0, refused = 0;
    for (let h = 0; h < 11; h++) {
      if (h < 10) {
        for (const i of [1, 2, 3]) await B.send(i, [[B.to, { a: 1 }, 1]]);
        await B.call(0, B.to, 'work', 5000); // its own turn: about 23,000 units a block, as the study's victim
        if (flood) await B.send(4, [[B.to, { a: 1 }, flood]]);
      }
      const b = await B.block();
      if (h < 10) fuel += b.block.receipts[3].fuel;
      fuel += workOf(b, B.to);
      refused += mailOf(b).refused.length;
      assert.ok(mailOf(b).refused.every((x) => x.from === B.s(4) && x.reason === R.pastSender));
    }
    assert.deepEqual(B.checks, []);
    return { fuel, refused, applied: num(B, B.to + '/n') };
  };
  for (const [who, mine, most] of [['a seed', false, 1.06], ['a program of mine', true, 1.08]]) {
    const quiet = await work(mine, 0), few = await work(mine, 4), flooded = await work(mine, 400), times = (flooded.fuel / quiet.fuel).toFixed(3);
    assert.deepEqual([quiet.refused, quiet.applied, few.refused, few.applied, flooded.refused, flooded.applied], [0, 30, 0, 70, 3960, 70], who);
    assert.ok(quiet.fuel > 200000 && quiet.fuel < 260000, who + ', the receiver\'s own turns: ' + quiet.fuel);
    assert.equal(flooded.fuel, few.fuel, who + ': what is refused costs the receiver nothing');
    assert.ok(flooded.fuel <= quiet.fuel * most, `${who}: ${flooded.fuel} against ${quiet.fuel}: ${times} times`);
    console.log(`a flood of 400 messages a block, ${who}: the receiver's fuel ${quiet.fuel} -> ${flooded.fuel} (${times} times), the same as 4 a block`);
  }
});

test('more characters for one program in one block than an input may hold (14,000 messages of 75, 5,000 of 275), its queue admitting them: none is lost, each run within its bound', { timeout: 60000 }, async () => {
  for (const [times, chars] of [[14000, 75], [5000, 275]]) {
    const B = await bench(COUNT({ fuel: 430 + (chars >> 1), queue: 20000, sender: 20000 }), 4, { count: 1, blockFuel: 40000000 });
    assert.ok(times * chars > 1048576, 'more than the box\'s limit of an input');
    for (const i of [1, 2, 3, 4]) await B.send(i, [[B.to, 'x'.repeat(chars - 2), times / 4]]);
    let b = await B.block();
    assert.deepEqual([b.reasons, (await B.a.messages(B.to)).count, mailOf(b).refused], [[0, 0, 0, 0], times, []]);
    let blocks = 0;
    while ((await B.a.messages(B.to)).count > 0) {
      b = await B.block(); blocks++;
      assert.ok(mailOf(b).runs.every((r) => r.count <= MESSAGES.run && r.count * chars <= MESSAGES.chars && r.alone === undefined), 'each run bounded');
      assert.deepEqual(mailOf(b).lost, []);
      assert.ok(blocks < 10);
    }
    assert.equal(num(B, B.to + '/n'), times, times + ' messages of ' + chars);
  }
});

test('a forged sender is impossible: the stamp is the chain\'s, whatever the value says and whoever runs the entry', async () => {
  const LOG = { source: `entry fn take(x) { let s = stamp(); write(join([self(), "/last"], ""), [s.from, s.block, s.number, s.payer, caller(), signer()]); return 0; }
entry fn other(x) { return take(x); }
fn main(x) { return 0; }
`, reach: { write: ['{self}/*'] }, inbox: { entry: 'take', fuel: 2000, queue: 10, sender: 10 } };
  const B = await bench(LOG, 2);
  await B.send(1, [[B.to, { block: 1, caller: B.s(2), from: B.s(2), number: 99, payer: B.pub(2), signer: B.pub(2) }, 1]]);
  await B.block();
  await B.block();
  assert.deepEqual(JSON.parse(B.a.read(B.to + '/last')), [B.s(1), 2, 1, null, B.s(1), null]);
  // a participant's own order to the entry: nobody's message
  for (const entry of ['take', 'other']) {
    await B.call(2, B.to, entry, { from: B.s(1) });
    await B.block();
    assert.deepEqual(JSON.parse(B.a.read(B.to + '/last')), [null, 0, 0, null, B.pub(2), B.pub(2)], entry);
  }
});

test('a block\'s work on messages is at most its messageFuel and at most what the senders paid, when every message is the worst one; the orders and the rules lose nothing to it', { timeout: 60000 }, async () => {
  // every message uses nearly all it brought; the sixth, the last of each shared run, then never ends: all six run twice
  const SPIN = { source: 'entry fn take(x) { let i = 0; while x or fuel() > 100 { i = i + 1; } return 0; }\nfn main(x) { return 0; }\n', reach: {}, inbox: { entry: 'take', fuel: 20000, queue: 65536, sender: 65536 } };
  const B = await bench(SPIN, 4, { count: 1 });
  const each = 96, list = [];
  for (let k = 0; k < each / 6; k++) list.push([B.to, false, 5], [B.to, true, 1]);
  for (const i of [1, 2, 3, 4]) await B.send(i, list);
  let b = await B.block();
  const paid = b.block.receipts.reduce((s, r) => s + r.fuel, 0);
  assert.ok(paid >= 4 * each * (PRICES_V5.send + applyFuel(20000)), 'each send paid for two runs of its message: ' + paid);
  let work = 0, lost = 0, blocks = 0;
  while ((await B.a.messages(B.to)).count > 0) {
    // the orders have their own fuel: they run in the same block as if nothing waited
    await B.send(1, [['chain.none', 1, 1]]);
    b = await B.block(); blocks++;
    assert.deepEqual(b.reasons, [0]);
    const w = workOf(b), n = appliedOf(b);
    assert.ok(w + MESSAGES.each * n <= MESSAGES.fuel, 'block ' + b.height + ': ' + w);
    assert.ok(w <= n * applyFuel(20000));
    work += w; lost += mailOf(b).lost.length;
    assert.ok(mailOf(b).lost.every((x) => x.reason === R.lostFuel));
  }
  assert.equal(lost, 4 * each / 6);
  assert.ok(work <= paid, `the work ${work}, paid ${paid}`);
  assert.ok(work > paid * 0.6, `and it is most of what was paid, so the case is near the worst one: ${work} of ${paid}`);
  console.log(`the worst messages: ${work} units of work, ${paid} paid by their senders`);
  assert.ok(blocks >= Math.floor(4 * each * costOf(20000, 0) / MESSAGES.fuel), blocks + ' blocks');
});

test('one owner with three times more programs than a queue has places, every name sorting before the honest one, does not keep the honest sender out: who finds room is drawn anew each block, whatever the order of the orders', { timeout: 60000 }, async () => {
  const QUEUE = 8, PROGRAMS = 24, BLOCKS = 24;
  const play = async (reverse) => {
    const B = await messageBench(ed25519, { people: 4, count: 2 });
    const [bad, ...others] = [1, 2, 3].sort((i, j) => (B.pub(i) < B.pub(j) ? -1 : 1)), honest = others[1];
    await B.order(B.p(0), installMine('box', COUNT({ fuel: 700, queue: QUEUE, sender: 1 })));
    for (let k = 0; k < PROGRAMS; k++) await B.order(B.p(bad), installMine('s' + k, { ...SENDER, source: SENDER.source + '// ' + k + '\n' }));
    await B.order(B.p(honest), installMine('s', SENDER));
    assert.ok((await B.block()).reasons.every((x) => x === 0));
    const to = B.pub(0) + '.box', me = B.pub(honest) + '.s', digests = [];
    let kept = 0;
    for (let h = 0; h < BLOCKS; h++) {
      const ask = () => B.call(honest, me, 'send_all', [[to, 1, 1]]);
      if (reverse) await ask();
      for (let k = 0; k < PROGRAMS; k++) await B.call(bad, B.pub(bad) + '.s' + k, 'send_all', [[to, 1, 1]]);
      if (!reverse) await ask();
      const b = await B.block(), m = mailOf(b);
      assert.deepEqual([m.refused.length, m.refused.every((x) => x.reason === R.queueFull)], [PROGRAMS + 1 - QUEUE, true]);
      if (!m.refused.some((x) => x.from === me)) kept++;
      digests.push(B.a.head.state);
    }
    assert.deepEqual(B.checks, []);
    return { kept, digests };
  };
  const one = await play(false), two = await play(true);
  assert.ok(one.kept >= 3 && one.kept <= 14, `the honest sender found room in ${one.kept} blocks of ${BLOCKS} (one sender of ${PROGRAMS + 1}, ${QUEUE} places: about 8)`);
  assert.deepEqual(two, one, 'the same in the other order of the orders');
});

test('a full queue of one program delays another\'s message by a turn, never by its length; a sender with many messages does not push out another\'s first', async () => {
  const B = await bench(COUNT({ fuel: 500, queue: 3500, sender: 3500 }), 3, { count: 1, messageFuel: costOf(MESSAGES.most, MESSAGES.record) });
  await B.order(B.p(3), installMine('zz', COUNT({ fuel: 500, queue: 10, sender: 10 })));
  await B.block();
  await B.send(1, [[B.to, 1, 3500]]);
  await B.block();
  await B.send(2, [[B.pub(3) + '.zz', 1, 1], [B.to, 1, 1]]);
  await B.block();
  const b = await B.block();
  assert.equal(num(B, B.pub(3) + '.zz/n'), 1, 'the other program\'s message was applied in the next block');
  assert.ok((await B.a.messages(B.to)).count > 1500, 'though the first one\'s queue still waits');
  assert.ok(mailOf(b).runs.length > 2, 'turns');
  // the queue is full again: the first of every sender finds room before the second of any
  const C = await bench(COUNT({ fuel: 400, queue: 3, sender: 3 }), 3, { count: 1 });
  await C.send(1, [[C.to, 1, 3]]); await C.send(2, [[C.to, 1, 1]]); await C.send(3, [[C.to, 1, 1]]);
  const c = await C.block();
  assert.deepEqual(mailOf(c).refused.map((x) => [x.from, x.number, x.reason]), [[C.s(1), 2, R.queueFull], [C.s(1), 3, R.queueFull]]);
});

/** How many characters of texts longer than 1,000 `work` looks at: parseCanon looks at each of what it reads. */
function longCharactersRead(work) {
  const real = String.prototype.charCodeAt;
  let n = 0;
  String.prototype.charCodeAt = function (i) { if (this.length > 1000) n++; return real.call(this, i); };
  try { work(); } finally { String.prototype.charCodeAt = real; }
  return n;
}
test('a message that does not fit the turn or the block is not read: a hundred receivers, each with a small message and then a large one', () => {
  const record = (value) => canon({ carry: [], payer: null, value }), small = record('1'), large = record(canon(Array(32000).fill(1)));
  const N = 100, messageFuel = costOf(MESSAGES.most, MESSAGES.record), pairs = [], names = [];
  for (let i = 0; i < N; i++) {
    const to = 'thing.r' + (100 + i);
    names.push(to);
    pairs.push([MKEY.message(to, 1, 'thing.a', 2 * i + 1, 1), small], [MKEY.message(to, 1, 'thing.a', 2 * i + 2, MESSAGES.most), large], [MKEY.queue(to), '2']);
  }
  const state = new StateStore(), block = () => applyWaiting(state, { find: () => ({ reason: 1 }) }, { messageFuel }); // no receiver is there: each taken is lost
  state.begin();
  state.apply(pairs.sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  // what is left after the small ones is less than a large one may cost, so the block ends without taking any
  assert.ok(messageFuel - N * costOf(1, small.length) < costOf(MESSAGES.most, large.length) && costOf(MESSAGES.most, large.length) <= messageFuel);
  let r;
  assert.equal(longCharactersRead(() => { r = block(); }), 0);
  assert.deepEqual(r.lost.map((x) => [x.to, x.number]), names.map((to, i) => [to, 2 * i + 1]));
  for (const to of names) assert.equal(state.get(MKEY.queue(to)), '1');
  // the key says who sent it, when, its number and the fuel it brought
  const first = waitingOf(state, names[0]);
  assert.deepEqual([first.count, { ...first.first[0], value: first.first[0].value.length }], [1, { block: 1, carry: [], from: 'thing.a', fuel: MESSAGES.most, number: 2, payer: null, value: 64001 }]);
  // the next block has room for one: that one is read, and no other
  const read = longCharactersRead(() => { r = block(); });
  assert.deepEqual(r.lost.map((x) => [x.to, x.number]), [[names[0], 2]]);
  assert.ok(read >= large.length && read < 10 * large.length, read + ' characters read');
});
