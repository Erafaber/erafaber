// A group's budget on a chain of version 6 (blockchain/CONTRACT.md row 9b, "The group's budget"; src/groups.js): each
// program brings GROUPS.own units a block, a group has their sum up to GROUPS.fuel, and what its runs spend is taken from
// it. When the work does not fit only that group runs slower; every program outside keeps its full speed. What strangers
// can take of it: messages, asks, orders, a partner in the group; and what a member can do about each.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { CHAIN_REASON as R } from '../src/chain.js';
import { ENDING } from '../src/box.js';
import { GROUPS } from '../src/limits.js';
import { MEMBER, linkBench, mine6, rule6 } from './link-programs.js';
import { yes } from './rules-scenario.js';

const J = (v) => JSON.stringify(v);
const good = async (B) => { const b = await B.block(); assert.ok(b.endings.every((r) => r === ENDING.ok), 'block ' + b.height + ': ' + b.endings + '; ' + b.reasons); return b; };
const SPEND = 'fn spend(most) { let to = fuel() - most; let i = 0; while fuel() > to { i = i + 1; } return i; }\n';
/** It works as much as an order, a message or its own turn at every block says. */
const BUSY = {
  name: 'busy',
  source: `// work: by order, by message, and by itself at every block
${SPEND}entry fn work(x) { return spend(x); }
entry fn take(x) { let k = join([self(), "/n"], ""); let n = 0; if exists(k) { n = read(k); } spend(x); write(k, n + 1); return 0; }
fn main(x) { spend(300000); let k = join([self(), "/turns"], ""); let n = 0; if exists(k) { n = read(k); } write(k, n + 1); return 0; }
`,
  reach: { write: ['{self}/*'] },
  inbox: { entry: 'take', fuel: 20000, queue: 1000, sender: 1000 },
};
const SENDER = { source: 'entry fn go(x) { for i in range(0, x.times) { send(x.to, x.value, null); } return 0; }\nfn main(x) { return 0; }\n', reach: {} };

/** p0 .. p(n-1) with a member each, those of `group` (the first ones) linked with m0. */
async function bench(n, group, opts = {}) {
  const B = await linkBench(ed25519, { people: n, count: 2, ...opts });
  for (let i = 0; i < n; i++) await B.install(i);
  await good(B);
  for (let i = 1; i < group; i++) await B.ask(i, [B.name(0)]);
  await good(B); await good(B);
  if (group > 1) assert.equal((await B.a.links(B.name(0))).group.length, group);
  return B;
}
/** The same orders asked in each of `blocks` blocks, [[signer, program's owner, fuel, times], ...]: the part of each line that was taken, and what the group of m0 spent in each. */
async function speeds(B, blocks, lines) {
  const taken = lines.map(() => 0), spent = [], index = new Map(lines.map(([by, of], k) => [B.pub(by) + ' ' + B.name(of), k]));
  const mates = new Set((await B.a.links(B.name(0))).group);
  for (let h = 0; h < blocks; h++) {
    for (const [by, of, fuel, times] of lines) for (let t = 0; t < times; t++) await B.call(by, B.name(of), ...(mates.has(B.name(of)) && of !== 0 ? ['add', { n: 1, on: [B.name(0)], work: fuel }] : ['work', fuel])); // a mate's work calls m0: the links stay in use
    const b = await good(B);
    b.block.orders.forEach((o) => { if (o.kind === 'call') taken[index.get(o.signer + ' ' + o.program)]++; });
    spent.push(b.block.orders.reduce((s, o, i) => s + (mates.has(o.program) ? b.block.receipts[i].fuel : 0), 0));
  }
  return { part: taken.map((n, k) => n / (blocks * lines[k][3])), spent };
}

test('a program over its budget alone runs slower, by its own work and no more; every program outside at full speed', { timeout: 60000 }, async () => {
  const B = await bench(8, 1), out = [1, 2, 3, 4, 5, 6, 7];
  const r = await speeds(B, 12, [[0, 0, 100000, 10], ...out.map((i) => [i, i, 100000, 1])]);
  assert.deepEqual(r.part.slice(1), out.map(() => 1), 'every other program');
  assert.ok(r.part[0] >= 0.4 && r.part[0] <= 0.5, 'twice its budget: ' + r.part[0]);
  assert.ok(r.spent.every((s) => s <= GROUPS.own + 10 * 3000));
  assert.deepEqual(B.checks, []);
  console.log(`alone, twice its budget: ${Math.round(100 * r.part[0])} % of its work, the seven outside 100 %`);
});

test('a heavy member in a group with room: all at full speed, though it spends twice what it brings; without room it is the slow one, its mates keep their first turn, and no program outside loses any', { timeout: 60000 }, async () => {
  const B = await bench(12, 9), mates = [1, 2, 3, 4, 5, 6, 7, 8], out = [9, 10, 11];
  // the group of 9 has its ceiling, 3 programs' budgets: m0 takes 2 of them, the eight a little
  const room = await speeds(B, 8, [[0, 0, 200000, 5], ...mates.map((i) => [i, i, 50000, 1]), ...out.map((i) => [i, i, 100000, 1])]);
  assert.deepEqual(room.part, room.part.map(() => 1), 'with room');
  // the study's case (REPORT.md section 4, "In a group of 9, 12 budgets a block"): the heavy one's work is 1.33 times the
  // group's budget, each mate's 4 % of it
  const full = await speeds(B, 12, [[0, 0, 100000, 20], ...mates.map((i) => [i, i, 60000, 1]), ...out.map((i) => [i, i, 100000, 1])]);
  const pct = full.part.map((x) => Math.round(100 * x));
  assert.deepEqual(pct.slice(9), [100, 100, 100], 'every program outside');
  assert.ok(pct[0] < 60 && pct[0] > 35, 'the heavy one: ' + pct);
  assert.ok(pct.slice(1, 9).every((x) => x >= 90), 'its mates, whose owners send one order each: ' + pct);
  assert.ok(full.spent.every((s) => s <= GROUPS.fuel + 20 * 1000) && full.spent.reduce((s, x) => s + x, 0) / 12 > 0.85 * GROUPS.fuel, 'the budget is used, never passed: ' + full.spent);
  assert.deepEqual(B.checks, []);
  console.log(`a group of 9 asked for 1.65 budgets a block: the heavy member at ${pct[0]} %, its mates at ${pct.slice(1, 9).join(', ')} %, outside 100 % (the study, 12 budgets of one program: 46 % all)`);
});

test('a run larger than the whole budget of its group ends out of fuel in one block, and the group goes on in the next; its mates\' orders wait, none is lost', { timeout: 60000 }, async () => {
  const B = await bench(5, 3);
  await B.call(0, B.name(0), 'work', 4000000);
  await B.call(1, B.name(1), 'work', 1000);
  await B.call(4, B.name(4), 'work', 100000);
  let b = await B.block();
  assert.deepEqual(b.block.orders.map((o, i) => [o.program, b.endings[i]]), [[B.name(0), ENDING.outOfFuel], [B.name(4), ENDING.ok]]);
  assert.ok(b.block.receipts[0].fuel >= GROUPS.fuel && b.block.receipts[0].fuel < GROUPS.fuel + 3000, 'the whole budget, once');
  b = await good(B);
  assert.deepEqual(b.block.orders.map((o) => o.program), [B.name(1)], 'the mate\'s order a block later');
  assert.deepEqual(B.checks, []);
});

test('messages take at most half of a group\'s budget: the rest waits in its queue and none is lost, the owner\'s orders run; a rule whose program has too little left misses its turn (377), and the other rules run', { timeout: 60000 }, async () => {
  const B = await linkBench(ed25519, { people: 7, count: 2, name: 'a rule and its messages' });
  for (let i = 1; i < 7; i++) await B.order(B.p(i), { kind: 'deposit', amount: 100, from: 'locked' });
  const to = ['chain.tick', B.name(0, 'busy')];
  for (let i = 1; i < 7; i++) for (const s of ['s0', 's1']) await B.order(B.p(i), mine6(s, { ...SENDER, source: SENDER.source + '// ' + s + '\n' }));
  await B.order(B.p(0), mine6('busy', BUSY));
  await good(B);
  const TICK = { ...BUSY, name: 'tick', source: BUSY.source + '// tick\n' };
  await B.order(B.p(1), rule6(TICK, true));
  await B.order(B.p(2), rule6({ ...BUSY, name: 'tock', source: BUSY.source + '// tock\n' }, true));
  await good(B);
  for (const n of [1, 2]) for (let i = 0; i < 7; i++) await B.order(B.p(i), yes(n));
  let b;
  for (let k = 0; k < 12 && !(b && b.block.rules && b.block.rules.length === 2); k++) b = await B.block();
  const turns = (x) => x.block.rules.map((r) => [r.name, r.ending, r.reason]);
  assert.deepEqual(turns(b), [['tick', ENDING.ok, 0], ['tock', ENDING.ok, 0]]);
  // sixty messages of nearly 20,000 units each for the rule tick, and as many for p0's program: 250,000 a block of each. A
  // sender has paid for each twice over (its run alone too), so its own budget holds about ten of them
  for (let i = 1; i < 7; i++) for (const k of [0, 1]) await B.call(i, B.name(i, 's' + k), 'go', { times: 10, to: to[k], value: 17000 });
  await good(B);
  let missed = 0, blocks = 0;
  while ((await B.a.messages('chain.tick')).count > 0) {
    await B.call(0, B.name(0, 'busy'), 'work', 200000);
    b = await good(B); blocks++;
    const m = b.block.messages, spent = (to) => m.runs.filter((r) => r.to === to).reduce((s, r) => s + r.fuel, 0);
    assert.deepEqual([m.lost, b.block.orders.length], [[], 1], 'no message is lost, the owner\'s order is taken');
    assert.ok(spent('chain.tick') <= GROUPS.own / GROUPS.mail && spent(B.name(0, 'busy')) <= GROUPS.own / GROUPS.mail);
    const [tick, tock] = turns(b);
    assert.deepEqual(tock, ['tock', ENDING.ok, 0], 'a rule outside the group loses no turn');
    if (tick[2] === R.groupSpent) { missed++; assert.equal(tick[1], ENDING.refused); } else assert.deepEqual(tick, ['tick', ENDING.ok, 0]);
    assert.ok(blocks < 12);
  }
  assert.ok(missed >= 2 && blocks >= 3, `${missed} turns missed in ${blocks} blocks`);
  b = await good(B);
  assert.deepEqual([turns(b)[0], B.json('chain.tick/n'), B.json(B.name(0, 'busy') + '/n')], [['tick', ENDING.ok, 0], 60, 60]);
  assert.deepEqual(B.checks, []);
});

test('what strangers can take: their orders to a program\'s entries, a quarter of its group\'s budget, whoever and however many they are; its owner\'s work is not touched', { timeout: 60000 }, async () => {
  const OPEN = { ...MEMBER, source: MEMBER.source + '// open\n' };
  const B = await linkBench(ed25519, { people: 12, count: 2 }), me = B.name(0);
  await B.install(0, OPEN);
  await good(B);
  const strangers = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], got = { owner: 0, others: [] };
  for (let h = 0; h < 6; h++) {
    for (const i of strangers) await B.call(i, me, 'work', 60000);
    await B.call(0, me, 'work', 340000);
    const b = await good(B), mine = b.block.orders.findIndex((o) => o.signer === B.pub(0));
    if (mine >= 0) got.owner++;
    got.others.push(b.block.orders.reduce((s, o, i) => s + (i === mine ? 0 : b.block.receipts[i].fuel), 0));
  }
  assert.equal(got.owner, 6, 'the owner\'s work, two thirds of the budget, is done in every block');
  assert.ok(got.others.every((x) => x <= GROUPS.own / GROUPS.others + 3000) && got.others.some((x) => x > 100000), J(got));
  assert.deepEqual(B.checks, []);
});
test('partners in the group that spend everything: one alone leaves its mate every second block at least; three in league one in four, while their links stand; it closes them by orders, which take nothing of the budget, and is at full speed again', { timeout: 60000 }, async () => {
  // p0 works 250,000 units a block and has one order in the queue at a time; each partner sends one run a block that takes
  // nearly all the group may spend; p5 is outside
  const play = async (partners) => {
    const B = await bench(6, partners + 1), whole = Math.min(GROUPS.fuel, (partners + 1) * GROUPS.own), mates = Array.from({ length: partners }, (_, i) => i + 1), done = [];
    const turn = async () => {
      for (const i of mates) await B.call(i, B.name(i), 'add', { n: 1, on: [B.name(0)], work: whole - 20000 });
      if ((await B.a.queued(B.pub(0))).length === 0) await B.call(0, B.name(0), 'work', 250000);
      await B.call(5, B.name(5), 'work', 250000);
      const b = await B.block(), by = (i) => b.block.orders.filter((o, k) => o.kind === 'call' && o.signer === B.pub(i) && b.endings[k] === ENDING.ok).length;
      assert.equal(by(5), 1, 'the program outside');
      return by(0);
    };
    for (let h = 0; h < 8; h++) done.push(await turn());
    let closed = 0;
    for (const i of mates) await B.order(B.p(0), { kind: 'unlink', name: 'm', with: B.name(i) });
    while ((await B.a.links(B.name(0))).group.length > 1) { await turn(); closed++; assert.ok(closed <= 8); }
    const after = [];
    for (let h = 0; h < 4; h++) after.push(await turn());
    assert.deepEqual(after, [1, 1, 1, 1], 'alone again, a turn in every block');
    assert.deepEqual(B.checks, []);
    return { done, closed };
  };
  const one = await play(1), three = await play(3), sum = (l) => l.reduce((s, x) => s + x, 0);
  assert.ok(sum(one.done) >= 4, 'one partner: every second block at least: ' + one.done);
  assert.ok(sum(three.done) >= 2 && sum(three.done) <= 3, 'three: one in four: ' + three.done);
  console.log(`turns of a program in each block beside partners that spend all: one partner ${J(one.done)}, three ${J(three.done)}; alone again ${three.closed} blocks after it sent its closes`);
});
