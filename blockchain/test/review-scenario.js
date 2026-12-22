// The proof of delivery 6, second half (blockchain/CONTRACT.md, "Review"; "$FABER"): a recorded scenario of
// three nodes in memory, joined by a link, on a chain of version 2 with $FABER whose day is DAY blocks (a
// silent seat, a cancel and a planted judgement wait 2 blocks; a vote 6, its delay 2; a withdrawal 14).
// After every block the three nodes agree on its hash and state digest, and on every node the invariant
// holds: created - destroyed - cut = the sum of every free, locked and deposited amount. p0 is the author of
// every thing reviewed; p9, not a validator, asks most reviews; the jurors give $FABER to whoever must pay.
// In order:
//   blocks 1-7, the World young and then not: the genesis grants nothing (ten starting amounts, nothing
//      free); p0 proposes the amounts (young 30, plant 1: every draw plants when it can) and the things pot,
//      jar and mug, all free; bowl in block 4, free (young still 1,000); the amounts in force at block 5;
//      at block 6 cup and plate are paid (what the World has earned, 120, over 30), a deposit from free
//      moves nothing earned and tray is paid too (delivery chain-upgrades: before it, the free $FABER in
//      existence was measured, and the deposit made tray free; young was 60). Block 22 votes young 0 with plant 0.
//   R1, the pot kept (blocks 8-10): its price destroyed; the pot's dissenting first vote cut 20 (the voter's
//      weight 0: it leaves the list of validators; its vote no longer counts towards freeing its starting
//      amount); a deposit of 20 enrols it again. A snapshot of block 8, in the middle of R1.
//   R2, the jar retired (blocks 10-12): the price back; the three approving votes cut; the jar callable in
//      its deciding block, refused 217 from the next, what it wrote kept; its name proposed again by p1.
//   R3, the mug's capacity changed 12 -> 9 (blocks 12-14): the price back, nobody cut; what was filled under
//      12 follows the new capacity (a further fill fails), its view reads 9.
//   Planted judgements (plant 1, a confirmed proposal existing): one answered as its known outcome
//      (rewarded, counted), one the other way (cut), one left a day (ended, nothing); then plant 0 by a vote:
//      a draw plants nothing.
//   Juries of two for reviews: bowl kept with a number changed (both correct: the value least favourable to
//      its author), cup retired (both retire: its approvers cut, one whose deposit, paid back to 10, is less
//      than the cut, one whose deposit is being asked back: the cut reaches that part), plate stays (one keep,
//      one retire: nothing changes, the price stays destroyed, nobody cut). A review with one eligible
//      validator besides the author and the asker is refused 345 and costs nothing.
//   R of the pot again: retired, judging R1's votes (they are cut, not the pot's first jury's; the vote cut
//      by R1 is not cut again); the pot's first proposal is confirmed refuse now.
//   A paid proposal no one judges: cancelled after a day by its author (before: 341; by another: 340), the
//      price back, the vote cast in it rewarded nothing.
//   Late nodes: one that ran nothing replays every block, and one loaded from the snapshot of block 8 (in
//   the middle of R1) takes the blocks after: each reaches the same head, balances, supply and records.
// Plain ES module, the same in Node and in a browser.
//
//   const r = await reviewScenario(crypto)   (or on a bench of its own: upgrade5.test.js)   {head, blocks, checks, heads, bench, texts, at}

import { Node, MemoryStorage } from '../src/node.js';
import { CHAIN_REASON as R } from '../src/chain.js';
import { canon } from '../src/canon.js';
import { hash } from '../src/crypto.js';
import { REASON_V2 } from '../src/box.js';
import { FABER_NAME, FIRST } from '../src/faber.js';
import { propose as proposeThing, small } from './judge-scenario.js';
import { faberBench, invariant, proposalsOf } from './faber-scenario.js';

export const REVIEW_CHAIN = 'erafaber-review-test';
export const DAY = 2;
export const PEOPLE = 10;
export const A1 = Object.freeze({ ...FIRST, young: 30, plant: 1 });
// young 0 too (delivery chain-upgrades): what the World has earned falls with every cut, so the proposals after it are paid only so
export const A2 = Object.freeze({ ...A1, plant: 0, young: 0 });

const vessel = (name, capacity) => ({
  name,
  source: `// thing.${name}: a vessel each participant fills; numbers: capacity (a higher one favours the author).
entry fn fill(x) {
  let k = join(["thing.${name}/", signer()], "");
  let v = read(k);
  if v == null { v = 0; }
  if v + x.litres > numbers().capacity { fail("the ${name} is full"); }
  write(k, v + x.litres);
  return v + x.litres;
}
view fn view(x) { return numbers(); }
fn main(x) { return numbers().capacity; }
`,
  reach: { read: ['{owner}/*'], write: ['{owner}/*'] },
  numbers: [{ favours: 'higher', name: 'capacity', value: capacity }],
});
export const POT = vessel('pot', 12), MUG = vessel('mug', 12);
export const JAR = { name: 'jar', source: 'entry fn put(x) { write(join(["thing.jar/", signer()], ""), x.n); return x.n; }\nfn main(x) { return "jar"; }\n', reach: { write: ['{owner}/*'] } };
export const BOWL = small('bowl', 'return numbers().size;', [{ favours: 'higher', name: 'size', value: 5 }]);

/** What engines.mjs and review-record.mjs compare: {height, hash, state, heads, checks, failed}. */
export async function reviewSummary(crypto) {
  const r = await reviewScenario(crypto);
  return { height: r.head.height, hash: r.head.hash, state: r.head.state, heads: hash(r.heads.join('\n')), checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => c.what) };
}

export async function reviewScenario(crypto, bench = null) {
  const B = bench || await faberBench(crypto, { name: REVIEW_CHAIN, seed: 'erafaber-review-author', people: PEOPLE });
  const P = (i) => B.p(i), pub = (i) => B.pub(i), a = B.a;
  const people = B.keys.people;
  const index = (k) => people.findIndex((p) => p.pub === k);
  const bal = (i) => a.balance(typeof i === 'number' ? pub(i) : i);
  const sup = () => a.supply();
  const rec = (n) => a.proposal(n);
  const jury = async (n) => (await rec(n)).jury.map((s) => index(s.validator));
  const enrolled = async (i) => (await a.validator(pub(i))).enrolled;
  const VAL = [1, 2, 3, 4, 5, 6, 7, 8];
  const at = {}; // heights of note, for review.test.js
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
    if (need > 0) throw new Error('the jurors cannot fund ' + n + ' for p' + to);
  };
  const thing = (i, t) => ord(i, proposeThing(t));
  const review = (i, name) => ord(i, { kind: 'review', program: 'thing.' + name });
  const vote = (i, n, verdict, extra = {}) => ord(i, { kind: 'vote', proposal: n, verdict, ...extra });
  const last = async (i) => { const l = await a.proposalsBy(pub(i)); return l[l.length - 1]; };
  /** Enrols on exactly `list` of the validators p0..p8 (each must weigh 100 or more). */
  const only = async (list) => {
    for (const i of [0, ...VAL]) {
      const on = await enrolled(i), want = list.includes(i);
      if (on !== want) await ord(i, { kind: 'enrol', on: want });
    }
  };
  /** Gives each of `who` (cut below the smallest deposit) what it lacks of 100 in deposit, from free (funded). */
  const refill = async (who) => {
    for (const i of who) {
      const b = await bal(i), lack = 100 - (b.deposit - b.withdrawing);
      if (lack <= 0) continue;
      await fund(i, lack);
      await ord(i, { kind: 'deposit', amount: lack, from: 'free' });
      move(i, -lack);
    }
  };
  const priceNow = async (full, A) => ((await sup()).earned < A.young ? 0 : full); // young measures what the World has earned (faber.js)
  let b, s0, i0, i1, i2;

  // ---------------------------------------------------------------- the World young, then not
  for (let i = 0; i <= 8; i++) await ord(i, { kind: 'deposit', amount: 100, from: 'locked' });
  await ord(9, { kind: 'deposit', amount: 50, from: 'locked' });
  b = await blk();
  B.check('block 1: the genesis grants nothing: ten starting amounts are all there is, none of it free, nothing earned', [b.reasons.every((x) => x === 0), await sup()], [true, { created: 1000, destroyed: 0, cut: 0, total: 1000, free: 0, locked: 50, deposit: 950, earned: 0 }]);
  await ord(0, { kind: 'propose', size: 'amounts', amounts: A1 });
  for (const t of [POT, JAR, MUG]) await thing(0, t);
  b = await blk();
  B.check('block 2: the amounts (young 60, plant 1) and three things, all free: no free $FABER exists', [b.reasons, (await Promise.all([1, 2, 3, 4].map(rec))).map((x) => x.price)], [[0, 0, 0, 0], [0, 0, 0, 0]]);
  for (let i = 0; i <= 6; i++) await ord(i, { kind: 'ballot', proposal: 1, choice: 'yes' });
  const JP = await jury(2), JJ = await jury(3), JM = await jury(4);
  const dissent = JP[2];
  await vote(JP[0], 2, 'approve'); await vote(JP[1], 2, 'approve'); await vote(dissent, 2, 'refuse', { missing: 'unglazed clay leaks' });
  for (const j of JJ) await vote(j, 3, 'approve');
  for (const j of JM) await vote(j, 4, 'approve');
  b = await blk();
  B.check('block 3: the amounts approved (in force at 5); pot approved 2 to 1, jar and mug by three: nine valid votes, 90 created, all free', [(await rec(1)).at, (await rec(2)).state, (await rec(3)).state, (await rec(4)).state, (await sup()).free], [5, 'approved', 'approved', 'approved', 90]);
  await thing(0, BOWL);
  b = await blk();
  B.check('block 4: bowl free still (90 under young, 1,000 until the amounts come into force)', [b.reasons, (await rec(5)).price], [[0], 0]);
  for (const j of await jury(5)) await vote(j, 5, 'approve');
  b = await blk();
  B.check('block 5: the amounts in force (young 60); bowl approved: 120 free', [await a.amounts(), (await sup()).free], [{ ...A1, version: 1 }, 120]);
  await fund(0, 90);
  i0 = await thing(0, small('cup', 'return "cup";'));
  i1 = await thing(0, small('plate', 'return "plate";'));
  const depositor = VAL.find((i) => (delta.get(i) || 0) === 0) || 8;
  await fund(depositor, 10);
  await ord(depositor, { kind: 'deposit', amount: 10, from: 'free' });
  i2 = await thing(0, small('tray', 'return "tray";'));
  b = await blk();
  // delivery chain-upgrades, 0a: young measures what the World has earned, which a deposit does not move (it no longer keeps the World young)
  B.check('block 6: no longer young: cup paid 30 (earned 120), plate 30 (earned 90); a deposit of 10 from free leaves what the World has earned at 60, not under 60: tray is paid 30 too', [b.reasons[i0], b.reasons[i1], b.reasons[i2], (await rec(6)).price, (await rec(7)).price, (await rec(8)).price, (await sup()).free, (await sup()).earned], [0, 0, 0, 30, 30, 30, 20, 30]);
  const JC = await jury(6);
  for (const n of [6, 7, 8]) for (const j of await jury(n)) await vote(j, n, 'approve');
  await ord(0, { kind: 'enrol', on: false }); // the author of every thing reviewed is never a juror again
  b = await blk();
  B.check('block 7: cup, plate and tray approved: 90 created', [(await rec(6)).state, (await rec(7)).state, (await rec(8)).state, (await sup()).free], ['approved', 'approved', 'approved', 110]);

  // ---------------------------------------------------------------- R1: the pot kept
  // Q, an approver of the cup whose votes no earlier review finds wrong, asks 90 back: its deposit is 10 when the cup is reviewed
  const Q = JC.find((j) => !JJ.includes(j) && j !== dissent);
  B.check('an approver of the cup that approved neither the jar nor refused the pot', Q !== undefined, true);
  await ord(Q, { kind: 'withdraw', amount: 90 });
  await fund(9, 30);
  i0 = await review(9, 'pot');
  s0 = await sup();
  b = await blk();
  const R1 = await last(9), r1 = await rec(R1);
  B.check('block 8: p9 asks for a review of the pot: a jury of three drawn among the validators but the pot\'s author and p9; 30 paid, destroyed', [b.reasons[i0], b.draw, r1.review, r1.jury.length, r1.jury.every((s) => ![0, 9].includes(index(s.validator))), r1.price, (await sup()).destroyed - s0.destroyed, r1.judges, r1.numbers], [0, true, true, 3, true, 30, 30, 2, [{ favours: 'higher', name: 'capacity', value: 12 }]]);
  const waitingR1 = await a.waiting(r1.jury[0].validator);
  B.check('the review\'s seat in waiting(): review: true, the pot\'s source and the numbers in force', [waitingR1.map((w) => [w.proposal, w.review, w.name, w.numbers.map((x) => x.value)])], [[[R1, true, 'thing.pot', [12]]]]);
  const snapEight = a.snapshotText();
  at.snapshot = a.head.height;
  const jr1 = await jury(R1);
  for (const j of jr1) await vote(j, R1, 'keep');
  await ord(5, { kind: 'call', program: 'thing.jar', entry: 'put', input: JSON.stringify({ n: 3 }) });
  await ord(5, { kind: 'call', program: 'thing.mug', entry: 'fill', input: JSON.stringify({ litres: 10 }) });
  b = await blk();
  B.check('block 9: R1 decided keep by three; jar and mug used meanwhile', [(await rec(R1)).state, (await rec(R1)).outcome, (await rec(R1)).at, b.reasons.slice(-2)], ['decided', 'keep', 10, [0, 0]]);
  at.firstCut = a.head.height + 1;
  const dBefore = await bal(dissent);
  s0 = await sup();
  b = await blk();
  const dAfter = await bal(dissent), r1x = await rec(R1);
  B.check('block 10 (its start): the pot kept as it was: the price stays destroyed (no refund), the review stands for the pot', [r1x.state, r1x.applied, (await sup()).created - s0.created - 0, B.a.read('~stand/' + r1.id)], ['kept', 10, 0, canon(R1)]);
  B.check('the dissenting first vote cut 20 of its deposit (destroyed); its weight 80 is 0, so it left the list, and its vote no longer counts towards freeing its starting amount', [(await sup()).cut - s0.cut, dAfter.cuts, dAfter.lost, dAfter.deposit, await enrolled(dissent), dBefore.judged - dAfter.judged, dAfter.toFree - dBefore.toFree, (await rec(2)).jury.map((s) => s.vote.cut === undefined ? null : s.vote.cut)], [20, 1, 20, 80, false, 1, 1, [null, null, 20]]);
  B.check('the pot\'s first proposal is confirmed: outcome approve', [B.a.read('~confs'), B.a.read('~conf/000000000001')], ['1', canon({ outcome: 'approve', proposal: 2 })]);

  // ---------------------------------------------------------------- R2: the jar retired
  await refill([dissent]);
  await fund(9, 30);
  i0 = await review(9, 'jar');
  b = await blk();
  B.check('block 11: a deposit of 20 from free enrols the one cut again (weight 100), its seats kept', [(await bal(dissent)).deposit, (await bal(dissent)).weight, await enrolled(dissent), b.reasons[i0]], [100, 100, true, 0]);
  const R2 = await last(9);
  const p9before = await freeOf(9);
  for (const j of await jury(R2)) await vote(j, R2, 'retire', { wrong: 'a jar holds a number of what?' });
  i1 = await ord(5, { kind: 'call', program: 'thing.jar', entry: 'put', input: JSON.stringify({ n: 4 }) });
  b = await blk();
  B.check('block 12: R2 decided retire; in its deciding block the jar is still callable', [(await rec(R2)).outcome, b.reasons[i1], B.a.read('thing.jar/' + pub(5))], ['retire', 0, '4']);
  s0 = await sup();
  const jjBefore = await Promise.all(JJ.map((j) => bal(j)));
  i0 = await ord(5, { kind: 'call', program: 'thing.jar', entry: 'put', input: JSON.stringify({ n: 5 }) });
  at.retired = a.head.height + 1;
  b = await blk();
  const jjAfter = await Promise.all(JJ.map((j) => bal(j)));
  B.check('block 13: the jar retired from its start: a call is refused 217; what it wrote stays; its version retired, the record kept', [b.reasons[i0], B.a.read('thing.jar/' + pub(5)), (await a.versions('thing.jar')).map((v) => v.state), (await rec(R2)).state], [REASON_V2.retired, '4', ['retired'], 'retired']);
  B.check('the price back to p9 (30 created); the three approving votes cut 20 each, and their weight 0 took them off the list', [(await bal(9)).free - p9before, (await sup()).cut - s0.cut, jjAfter.map((x, k) => x.lost - jjBefore[k].lost), await Promise.all(JJ.map(enrolled))], [30, 60, [20, 20, 20], [false, false, false]]);
  await refill(JJ);
  await fund(1, 30);
  i0 = await thing(1, small('jar', 'return "jar, again";'));
  await fund(9, 30);
  i1 = await review(9, 'mug');
  b = await blk();
  const jar2 = await last(1), R3 = await last(9), planted1 = await rec(jar2 + 1);
  B.check('block 14: the jar\'s name proposed again by another (a new program), paid; the cut ones enrolled again; p9 asks a review of the mug', [b.reasons[i0], b.reasons[i1], (await rec(jar2)).name, (await rec(jar2)).price, await Promise.all(JJ.map(enrolled))], [0, 0, 'jar', 30, [true, true, true]]);
  const conf1 = planted1 === null ? null : { 2: 'approve', 3: 'refuse' }[planted1.planted];
  B.check('plant 1 and confirmed proposals (the pot\'s, approve; the jar\'s, refuse): the draw planted a judgement for one juror of the new jar, a copy of one of them with its known outcome', [planted1 !== null && conf1 !== undefined, planted1 && planted1.outcome === conf1, planted1 && (await jury(jar2)).includes(index(planted1.jury[0].validator))], [true, true, true]);
  const pv1 = planted1.jury[0].validator;
  const shape = (await a.waiting(pv1)).find((w) => w.proposal === jar2 + 1), orig1 = await rec(planted1.planted);
  B.check('through waiting() the planted judgement has the shape of any proposal (the jury of the draw that planted it)', [Object.keys(shape).sort(), shape.name, shape.id, shape.author, shape.jury, shape.review], [['author', 'depends', 'drawn', 'era', 'for', 'id', 'jury', 'name', 'numbers', 'proposal', 'reach', 'source'], 'thing.' + orig1.name, orig1.id, pub(0), 3, undefined]);

  // ---------------------------------------------------------------- R3: the mug's capacity changed
  const jr3 = await jury(R3);
  await vote(jr3[0], R3, 'correct', { numbers: [{ name: 'capacity', value: 8 }] });
  await vote(jr3[1], R3, 'correct', { numbers: [{ name: 'capacity', value: 9 }] });
  await vote(jr3[2], R3, 'keep');
  for (const j of await jury(jar2)) await vote(j, jar2, 'approve');
  const pv1Before = await bal(pv1);
  await vote(index(pv1), jar2 + 1, ...(conf1 === 'approve' ? ['approve'] : ['refuse', { missing: 'it was retired' }])); // the copy's known outcome
  i0 = await ord(5, { kind: 'call', program: 'thing.mug', entry: 'fill', input: JSON.stringify({ litres: 1 }) });
  b = await blk();
  const pv1After = await bal(pv1);
  B.check('block 15: R3 decided keep, two correcting; the mug still takes a litre under its capacity of 12 (11); the new jar approved', [(await rec(R3)).outcome, b.reasons[i0], B.a.read('thing.mug/' + pub(5)), (await rec(jar2)).state], ['keep', 0, '11', 'approved']);
  B.check('the planted judgement answered as its known outcome: rewarded 10 and counted as a valid vote, nothing installed', [(await rec(jar2 + 1)).state, (await rec(jar2 + 1)).right, pv1After.earned - pv1Before.earned - 10, pv1After.judged - pv1Before.judged - 1, pv1After.cuts - pv1Before.cuts], ['answered', true, 10, 1, 0]);
  s0 = await sup();
  const p9b3 = await freeOf(9);
  i0 = await ord(5, { kind: 'call', program: 'thing.mug', entry: 'fill', input: JSON.stringify({ litres: 1 }) });
  at.changed = a.head.height + 1;
  b = await blk();
  B.check('block 16: the mug\'s capacity is 9 from its start (the median of 8, 9 and 12, the keep counting 12); what was filled under 12 follows: a further litre fails; its view reads 9', [(await rec(R3)).state, (await rec(R3)).approved, b.reasons[i0], (await a.view('thing.mug', 'view', 'null')).result, (await a.versions('thing.mug'))[0].numbers], ['changed', [{ name: 'capacity', value: 9 }], REASON_V2.failed, '{"capacity":9}', { capacity: 9 }]);
  B.check('a changed thing: the price back to p9, nobody cut', [(await bal(9)).free - p9b3, (await sup()).cut - s0.cut, (await rec(R3)).cuts], [30, 0, 0]);

  // ---------------------------------------------------------------- planted: answered the other way, and left a day
  await fund(1, 30);
  await thing(1, small('spoon', 'return "spoon";'));
  b = await blk();
  const spoon = await last(1), planted2 = await rec(spoon + 1);
  B.check('block 17: a second planted judgement', [planted2 !== null && planted2.planted !== undefined], [true]);
  const pv2 = index(planted2.jury[0].validator), pv2Before = await bal(pv2);
  for (const j of await jury(spoon)) await vote(j, spoon, 'approve');
  await vote(pv2, spoon + 1, planted2.outcome === 'approve' ? 'refuse' : 'approve', planted2.outcome === 'approve' ? { missing: 'not judged' } : {});
  s0 = await sup();
  b = await blk();
  const pv2After = await bal(pv2);
  B.check('block 18: the planted judgement answered the other way: cut 20 as a wrong vote, nothing earned or counted by it; its weight 0 leaves the list', [(await rec(spoon + 1)).state, (await rec(spoon + 1)).right, pv2After.lost - pv2Before.lost, (await sup()).cut - s0.cut, await enrolled(pv2)], ['answered', false, 20, 20, false]);
  await refill([pv2]);
  await fund(1, 30);
  await thing(1, small('fork', 'return "fork";'));
  b = await blk();
  const fork = await last(1), planted3 = await rec(fork + 1);
  const pv3 = index(planted3.jury[0].validator), pv3Before = await bal(pv3);
  for (const j of await jury(fork)) await vote(j, fork, 'approve');
  b = await blk();
  b = await blk();
  const pv3After = await bal(pv3);
  B.check('blocks 19-21: a third planted judgement left unanswered ends after a day: nothing earned, nothing cut, no seat waiting', [(await rec(fork + 1)).state, pv3After.lost - pv3Before.lost, (await a.waiting(pub(pv3))).some((w) => w.proposal === fork + 1)], ['unanswered', 0, false]);

  // ---------------------------------------------------------------- plant 0 by a vote
  await fund(1, 30);
  i0 = await ord(1, { kind: 'propose', size: 'amounts', amounts: A2 });
  b = await blk();
  const vA2 = await last(1);
  B.check('block 22: a vote of all on plant 0 and young 0, paid 30 (not young)', [b.reasons[i0], (await rec(vA2)).size, (await rec(vA2)).price], [0, 'amounts', 30]);
  for (let i = 0; i <= 9; i++) await ord(i, { kind: 'ballot', proposal: vA2, choice: 'yes' });
  b = await blk();
  while ((await a.amounts()).plant !== 0 && a.head.height < 40) b = await blk();
  await fund(1, 30);
  await thing(1, small('knife', 'return "knife";'));
  b = await blk();
  const knife = await last(1);
  B.check('plant 0 by a vote of all: a draw plants nothing', [(await a.amounts()).plant, await rec(knife + 1)], [0, null]);
  for (const j of await jury(knife)) await vote(j, knife, 'approve');
  b = await blk();

  // ---------------------------------------------------------------- juries of two
  const able = [];
  for (const i of VAL) { const x = await bal(i); if (i !== Q && x.deposit - x.withdrawing >= 100) able.push(i); }
  const Q2 = JC.find((j) => j !== Q && able.includes(j));
  const pair1 = able.filter((i) => i !== Q2).slice(0, 2), pair2 = able.filter((i) => i !== Q2).slice(2, 4);
  await only(pair1);
  await fund(9, 20);
  i0 = await review(9, 'bowl');
  b = await blk();
  const RB = await last(9);
  B.check('a review with exactly two eligible: a jury of the two, 20 paid, nothing drawn', [b.reasons[i0], (await jury(RB)).sort(), (await rec(RB)).price, b.draw], [0, pair1.slice().sort(), 20, false]);
  const jb = await jury(RB);
  await vote(jb[0], RB, 'correct', { numbers: [{ name: 'size', value: 4 }] });
  await vote(jb[1], RB, 'correct', { numbers: [{ name: 'size', value: 3 }] });
  b = await blk();
  const p9bb = await freeOf(9);
  s0 = await sup();
  b = await blk();
  B.check('both keep with numbers 4 and 3: the bowl\'s size is 3, the value least favourable to its author; the price back, nobody cut', [(await rec(RB)).state, (await a.versions('thing.bowl'))[0].numbers, (await bal(9)).free - p9bb, (await sup()).cut - s0.cut], ['changed', { size: 3 }, 20, 0]);
  // cup: retired by two; Q's deposit was paid back to 10 (at block 22), Q2 asks its deposit back meanwhile
  await only(pair2.length === 2 ? pair2 : pair1);
  await ord(Q2, { kind: 'withdraw', amount: 100 });
  await fund(9, 20);
  i0 = await review(9, 'cup');
  b = await blk();
  const RC = await last(9), jc = await jury(RC);
  for (const j of jc) await vote(j, RC, 'retire', { wrong: 'a cup of what?' });
  const qBefore = await bal(Q), q2Before = await bal(Q2);
  B.check('before the cut: Q\'s deposit paid back to 10 (it asked 90), Q2 asks all of its 100 back', [qBefore.deposit, qBefore.withdrawing, q2Before.deposit, q2Before.withdrawing], [10, 0, 100, 100]);
  b = await blk();
  const p9bc = await freeOf(9);
  s0 = await sup();
  b = await blk();
  const qAfter = await bal(Q), q2After = await bal(Q2);
  B.check('both retire: the cup retired, the price back; its three approving votes cut', [(await rec(RC)).state, (await bal(9)).free - p9bc, (await rec(RC)).cuts], ['retired', 20, 3]);
  B.check('a cut larger than the deposit takes what is there (10); a cut reaching a part asked back takes 20 of it (80 left, 80 asked back)', [qAfter.deposit, qAfter.lost - qBefore.lost, q2After.deposit, q2After.withdrawing, q2After.lost - q2Before.lost, (await sup()).cut - s0.cut], [0, 10, 80, 80, 20, 10 + 20 + 20]);
  // plate: one keep, one retire: it stays
  await fund(9, 20);
  i0 = await review(9, 'plate');
  b = await blk();
  const RP = await last(9), jp = await jury(RP);
  await vote(jp[0], RP, 'keep'); await vote(jp[1], RP, 'retire', { wrong: 'a plate is not a thing' });
  s0 = await sup();
  b = await blk();
  b = await blk();
  B.check('one keeps and one retires: the plate stays as it is, the price stays destroyed, nobody cut, nothing confirmed', [(await rec(RP)).state, (await a.versions('thing.plate'))[0].state, (await sup()).cut - s0.cut, (await sup()).created - s0.created, B.a.read('~confof/000000000007')], ['stays', 'in force', 0, 20, undefined]);
  // one eligible: refused
  await only([pair1[0]]);
  await fund(9, 30);
  i0 = await review(9, 'tray');
  s0 = await sup();
  const p9t = await freeOf(9);
  b = await blk();
  B.check('a review with one eligible validator besides the author and the asker is refused 345: nothing paid', [b.reasons[i0], (await sup()).destroyed - s0.destroyed, (await bal(9)).free - p9t], [R.tooFewToReview, 0, 0]);

  // ---------------------------------------------------------------- the pot again: R1's votes judged
  await only(able.filter((i) => i !== Q2));
  await refill(able.filter((i) => i !== Q2));
  await fund(9, 30);
  i0 = await review(9, 'pot');
  b = await blk();
  const R4 = await last(9), r4 = await rec(R4);
  B.check('a second review of the pot judges the votes of R1, which stands for it', [b.reasons[i0], r4.judges], [0, R1]);
  for (const j of await jury(R4)) await vote(j, R4, 'retire', { wrong: 'it leaks after all' });
  const keepers = jr1, kBefore = await Promise.all(keepers.map((k) => bal(k)));
  const firstJury = [JP[0], JP[1], dissent].filter((k) => !keepers.includes(k)), fBefore = await Promise.all(firstJury.map((k) => bal(k)));
  b = await blk();
  b = await blk();
  const kAfter = await Promise.all(keepers.map((k) => bal(k))), fAfter = await Promise.all(firstJury.map((k) => bal(k)));
  const marks = async (n) => (await rec(n)).jury.map((s) => (s.vote === undefined || s.vote.cut === undefined ? null : s.vote.cut));
  B.check('R4 retires the pot: R1\'s three keeping votes cut, 20 each; the pot\'s first jury not judged again (its one wrong vote, cut by R1, not cut again; who sat only there: no cut)', [(await rec(R4)).state, kAfter.map((x, k) => x.cuts - kBefore[k].cuts), await marks(R1), await marks(2), fAfter.map((x, k) => x.cuts - fBefore[k].cuts)], ['retired', [1, 1, 1], [20, 20, 20], [null, null, 20], firstJury.map(() => 0)]);
  B.check('the pot\'s first proposal is confirmed refuse now', B.a.read('~conf/000000000001'), canon({ outcome: 'refuse', proposal: 2 }));

  // ---------------------------------------------------------------- a paid proposal no one judges: cancelled
  await refill(able.filter((i) => i !== Q2));
  await fund(1, 30);
  await thing(1, small('lonely', 'return "lonely";'));
  b = await blk();
  const lonely = await last(1), jl = await jury(lonely);
  const lBefore = await bal(jl[0]);
  await vote(jl[0], lonely, 'approve');
  i0 = await ord(1, { kind: 'cancel', proposal: lonely });
  i1 = await ord(2, { kind: 'cancel', proposal: lonely });
  b = await blk();
  B.check('a cancel before a day 341, by another than the author 340', [b.reasons[i0], b.reasons[i1]], [R.tooSoon, R.notAsker]);
  const p1before = await freeOf(1);
  s0 = await sup();
  i0 = await ord(1, { kind: 'cancel', proposal: lonely });
  b = await blk();
  B.check('a day after: cancelled by its author, the whole price back (30 created), nobody rewarded: the vote cast earns nothing; no seat waits', [b.reasons[i0], (await rec(lonely)).state, (await bal(1)).free - p1before, (await sup()).created - s0.created, (await bal(jl[0])).earned - lBefore.earned, (await Promise.all(jl.map((j) => a.waiting(pub(j))))).some((l) => l.some((w) => w.proposal === lonely))], [0, 'cancelled', 30, 30, 0, false]);
  // Q2's withdrawal is paid what is left of it
  const q2 = await bal(Q2), q2held = q2.free + q2.locked;
  while (a.head.height < q2.due) b = await blk();
  const q2Paid = await bal(Q2);
  B.check('Q2\'s withdrawal (all its deposit) paid at its block what the cuts left of it', [q2.withdrawing === q2.deposit, q2.deposit < 100, q2Paid.deposit, q2Paid.withdrawing, q2Paid.free + q2Paid.locked - q2held], [true, true, 0, 0, q2.deposit]);
  b = await blk();

  // ---------------------------------------------------------------- the invariant, and late nodes
  B.check('the invariant held after every block on every node', B.invariants, 3 * a.head.height);
  const S = await sup();
  B.check('the total of $FABER is what the chain created minus what it destroyed and cut, on every node', [await Promise.all(B.nodes.map((n) => n.supply())), S.total === S.created - S.destroyed - S.cut], [[S, S, S], true]);
  const texts = [];
  for (let h = 1; h <= a.head.height; h++) texts.push(a.blockText(h));
  const count = Number(B.a.read('~props'));
  const all = async (node) => canon([node.head, await node.supply(), await Promise.all(people.map((p) => node.balance(p.pub))), await proposalsOf(node, count), await node.amounts(), await Promise.all(people.map((p) => node.participation(p.pub).then((x) => x.cuts)))]);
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
  B.check('a node that ran nothing replays every block to the same head, balances, supply, records and cuts', await lateFrom(null), want);
  B.check('a node loaded from the snapshot of block 8 (R1 open, no vote yet) and the blocks after: the same', await lateFrom(snapEight), want);

  return { head: a.head, blocks: B.blocks, checks: B.checks, heads: B.heads, bench: B, texts, at };
}
