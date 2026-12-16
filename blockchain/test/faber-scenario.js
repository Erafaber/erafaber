// The proof of delivery 6, first half (blockchain/CONTRACT.md, "$FABER"): a recorded scenario of three
// nodes in memory, joined by a link, on a chain of version 2 with $FABER whose day is DAY blocks (the
// active window 14 blocks, a vote 6, the delay 2, a silent seat 2, a withdrawal 7 days = 14 blocks). Its
// genesis holds the seed faber (src/faber.js) and grants p0 1,000 free $FABER (nobody else has free
// $FABER at the start: without a grant nobody could pay the first proposal). After every block the three
// nodes agree on its hash and state digest, and on every node the invariant holds: created - destroyed =
// the sum of every free, locked and deposited amount, each sum the chain's own. In order:
//   block 1: first orders. p1..p5 put their locked starting amounts (100) in deposit: eligible at exactly
//      the smallest deposit; p6 puts 99: one below, never drawn; p0 puts 300 of its free grant; p7 tries to
//      transfer: its $FABER is locked (214); p8 enrols with no deposit (339): a refused order still counts,
//      and its starting amount is created (as delivery 5 counts it active). 900 created, once a key.
//   block 2: second orders create nothing: p1 deposits locked it no longer has (336); p0 installs a shop
//      (a program of mine that takes $FABER by allowance); p7 pays 50 through it, with an allowance of 50:
//      its $FABER is locked (214); p7 proposes a thing: it cannot pay 30 (336); p9's first order, a
//      withdrawal with no deposit, is refused (337) and creates its starting amount.
//   #1 (block 3) thing a by p0: a jury of three drawn by deposit among p1..p5, 30 paid, destroyed. Block 4:
//      the first juror delegates its votes to a key and the key votes for it; the three approve: each
//      earns 10, to the juror (the key holds nothing): the judgement created what its proposal destroyed.
//   #2 (block 5) thing b: one vote in block 6 (the snapshot of the middle of a judgement), the second
//      decides in block 7 (2 of 3): 20 created; the silent seat votes in block 8: refused 321, nothing.
//   #3 (block 8) thing c: one vote in block 9; block 10, a day later, p9 replaces the two silent seats by
//      the two others; block 11 they vote: the first juror and the two replacements earn, the two replaced
//      nothing.
//   blocks 12-13: transfers; p9, given 29, cannot pay 30 (336, nothing taken); given 1 more, #4 thing d
//      by p9: p0's weight (300) is a third of the total (800) or more: it sits for certain; block 14, three
//      approve. p1 pays p0's shop 5 within an allowance of 5, then 5 with an allowance of 3 (215).
//   #5 the amounts (vote 20, judgements 3), #6 a rule, #7 thing e, by p0, block 15: 30 each, destroyed.
//      Block 16: seven of ten say yes to #5 and #6 (ballots earn nothing); both in force at block 18. In
//      block 18 #7's jury votes: each earns 10, the amount in force when #7 entered, not 20; a participant
//      whose valid votes reach 3 is freed at that vote: its locked amounts become free.
//   #8 thing f (block 19): 30 paid, three votes of 20 in block 20.
//   block 21: p3, p4, p5 enrol off (their deposits stay); #9 thing g: a jury of two, 20 paid; block 22 both
//      approve, 20 each. Block 23: p2 enrols off, #10 thing h stays at home: free. Block 24: they enrol
//      again; p6 (99) cannot (339).
//   block 25: p0 asks 100 of its deposit back, p6 its 99 (from the locked amount); block 26 p0 deposits 50
//      more meanwhile; at block 38 both wait (p0's weight 250); at the start of block 39 both are paid
//      back: p0's free, p6's locked.
//   Late nodes: one that ran nothing replays every block, and one loaded from the author's snapshot of
//   block 6 (in the middle of #2) takes the blocks after: each reaches the same head, balances and supply.
// Plain ES module, the same in Node and in a browser.
//
//   const r = await faberScenario(crypto)   {head, blocks, checks: [{what, ok, got, want}], heads, bench, texts}

import { Node, MemoryStorage } from '../src/node.js';
import { makeGenesis, consentText, CHAIN_REASON as R } from '../src/chain.js';
import { canon, parseCanon } from '../src/canon.js';
import { hash } from '../src/crypto.js';
import { ENDING, REASON_V2 } from '../src/box.js';
import { FABER, FABER_NAME, FABER_THING, FIRST } from '../src/faber.js';
import { MemoryLink } from './chain-link.js';
import { Bench, judgeKeys, propose as proposeThing, small } from './judge-scenario.js';

export const FABER_CHAIN = 'erafaber-faber-test';
export const DAY = 2;
export const PEOPLE = 10;
export const GRANT = 1000;
export const CHARTER = 'The charter of the $FABER test chain: approve what is possible in reality.\n';
/** p0's shop: a program of mine that takes the price from its caller's signer, by the allowance to chain.faber. */
export const SHOP = { source: 'entry fn buy(x) { return call("chain.faber:transfer", {from: signer(), to: x.owner, amount: x.price}); }\nfn main(x) { return 0; }\n', reach: {} };
export const NEW_AMOUNTS = Object.freeze({ ...FIRST, vote: 20, judgements: 3 });

export const faberGenesis = (author, p0, day = DAY) => makeGenesis(FABER_CHAIN, author.pub, [FABER], { chain: 2, day, charter: CHARTER, grants: [{ to: p0, amount: GRANT }] });

/** '' when the invariant holds on the node's state, else what breaks it. */
export function invariant(node) {
  const pairs = parseCanon(node.snapshotText()).pairs;
  const sum = { free: 0, locked: 0, deposit: 0 }, per = new Map();
  let t = null;
  for (const [k, v] of pairs) {
    if (k === '~fabt') { t = parseCanon(v); continue; }
    const m = /^faber\/(free|locked|deposit|dlocked|out|due)\/(.+)$/.exec(k);
    if (m === null) continue;
    const n = parseCanon(v);
    if (!Number.isSafeInteger(n) || n < 1) return 'not a whole amount above 0: ' + k + ' ' + v;
    if (sum[m[1]] !== undefined) sum[m[1]] += n;
    per.set(m[2], { ...per.get(m[2]), [m[1]]: n });
  }
  for (const [p, x] of per) {
    if ((x.dlocked || 0) > (x.deposit || 0) || (x.out || 0) > (x.deposit || 0)) return 'a deposit holds less than its locked part or what is asked back: ' + p;
    if ((x.out === undefined) !== (x.due === undefined)) return 'a withdrawal without its block, or a block without one: ' + p;
  }
  if (t === null) return per.size === 0 ? '' : 'balances without the chain\'s totals';
  if (t.created - t.destroyed !== sum.free + sum.locked + sum.deposit) return 'created ' + t.created + ' - destroyed ' + t.destroyed + ' is not the sum held ' + (sum.free + sum.locked + sum.deposit);
  if (t.free !== sum.free || t.locked !== sum.locked || t.deposit !== sum.deposit) return 'the totals of each kind ' + canon(t) + ' are not the sums ' + canon(sum);
  return '';
}

/** Bench (judge-scenario.js) whose every block also checks the invariant on every node. */
export class FaberBench extends Bench {
  invariants = 0;
  async block() {
    const r = await super.block();
    this.nodes.forEach((n, i) => { const why = invariant(n); this.invariants++; if (why) this.check('the invariant on node ' + i + ' after block ' + r.height, why, ''); });
    return r;
  }
}

export async function faberBench(crypto, day = DAY) {
  const keys = await judgeKeys(crypto, PEOPLE, 'erafaber-faber-author');
  const genesis = faberGenesis(keys.author, keys.people[0].pub, day);
  const storage = new MemoryStorage();
  const a = await Node.create({ genesis, signer: keys.author, crypto, storage });
  const b = await Node.create({ genesis, crypto }), c = await Node.create({ genesis, crypto });
  return new FaberBench(crypto, keys, [a, b, c], new MemoryLink().join(a).join(b).join(c), genesis, storage);
}

/** What engines.mjs and faber-record.mjs compare: {height, hash, state, heads, checks, failed}. */
export async function faberSummary(crypto) {
  const r = await faberScenario(crypto);
  return { height: r.head.height, hash: r.head.hash, state: r.head.state, heads: hash(r.heads.join('\n')), checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => c.what) };
}

/** The proposal records 1 .. n of a node. */
async function proposalsOf(node, n) { const out = []; for (let k = 1; k <= n; k++) out.push(await node.proposal(k)); return out; }

export async function faberScenario(crypto) {
  const B = await faberBench(crypto);
  const P = (i) => B.p(i), pub = (i) => B.pub(i), a = B.a, D = B.keys.delegates[0];
  const people = B.keys.people;
  const signerOf = (k) => people.find((p) => p.pub === k);
  const index = (k) => people.findIndex((p) => p.pub === k);
  const bal = (i) => a.balance(typeof i === 'number' ? pub(i) : i);
  const sup = () => a.supply();
  const dep = (i, amount, from) => B.order(P(i), { kind: 'deposit', amount, from });
  const transfer = (i, to, amount) => B.call(i, FABER_NAME, 'transfer', { to: pub(to), amount });
  const thing = (i, name) => B.order(P(i), proposeThing(small(name, 'return "' + name + '";')));
  const jury = async (n) => (await a.proposal(n)).jury.map((s) => s.validator);
  const approve = (k, n, extra = {}) => B.order(signerOf(k) || k, { kind: 'vote', proposal: n, verdict: 'approve', ...extra });
  const until = async (h) => { while (a.head.height < h - 1) await B.block(); }; // the next block is h
  const judged = async (ks) => Promise.all(ks.map(async (k) => (await bal(k)).judged));
  const allBalances = async (node) => Promise.all([...people.map((p) => p.pub), D.pub].map((k) => node.balance(k)));
  const shopName = pub(0) + '.shop';
  let b, s0;

  // block 1: first orders
  for (const i of [1, 2, 3, 4, 5]) await dep(i, 100, 'locked');
  await dep(6, 99, 'locked');
  await dep(0, 300, 'free');
  await transfer(7, 8, 10);
  await B.order(P(8), { kind: 'enrol', on: true });
  b = await B.block();
  B.check('block 1: five deposits of the locked starting amount, one of 99, p0 300 of its grant; a transfer of locked $FABER fails (214); an enrol with no deposit is refused (339)', [b.reasons, b.endings[7]], [[0, 0, 0, 0, 0, 0, 0, REASON_V2.failed, R.depositTooSmall], ENDING.fault]);
  B.check('the grant (1,000) and nine starting amounts (p0..p8, 100 each, the refused orders too) created; p9 sent nothing: none', [await sup(), (await bal(9)).started, (await bal(8)).locked], [{ created: 1900, destroyed: 0, total: 1900, free: 700, locked: 301, deposit: 899 }, false, 100]);
  const v = async (i) => (await a.validator(pub(i))).enrolled;
  B.check('eligible at exactly the smallest deposit (p1..p5, weight 100) and p0 (300); one below (p6, 99) and p7, p8 not', [await Promise.all([0, 1, 2, 3, 4, 5, 6, 7, 8].map(v)), (await bal(1)).weight, (await bal(6)).weight, (await bal(0)).weight], [[true, true, true, true, true, true, false, false, false], 100, 0, 300]);
  B.check('p1 holds its starting amount in deposit, locked part 100; chain.faber\'s view says the same', [await bal(1), (await a.view(FABER_NAME, 'balance', JSON.stringify({ holder: pub(1) }))).result], [{ free: 0, locked: 0, deposit: 100, depositLocked: 100, withdrawing: 0, due: 0, weight: 100, started: true, earned: 0, judged: 0, freed: false, toFree: 10 }, canon({ deposit: 100, depositLocked: 100, due: 0, free: 0, locked: 0, withdrawing: 0 })]);

  // block 2: second orders create nothing; locked $FABER refused in an allowance and a proposal
  s0 = await sup();
  await dep(1, 1, 'locked');
  await B.order(P(0), { kind: 'install', name: 'shop', size: 'mine', era: 2, source: SHOP.source });
  await B.order(P(7), { kind: 'call', program: shopName, entry: 'buy', input: JSON.stringify({ owner: pub(0), price: 50 }), allow: [{ amount: 50, program: FABER_NAME, thing: FABER_THING }] });
  await thing(7, 'never');
  await B.order(P(9), { kind: 'withdraw', amount: 10 });
  b = await B.block();
  B.check('block 2: a deposit of locked $FABER p1 no longer has 336; p7 pays 50 through the shop within its allowance of 50: locked, it fails 214; p7 cannot pay a proposal 336; p9 withdraws with no deposit 337', b.reasons, [R.noFunds, 0, REASON_V2.failed, R.noFunds, R.tooMuch]);
  const s2 = await sup();
  B.check('only p9\'s first order created a starting amount (100); nothing of p7 moved', [s2.created - s0.created, await bal(7), (await a.proposal(1))], [100, { free: 0, locked: 100, deposit: 0, depositLocked: 0, withdrawing: 0, due: 0, weight: 0, started: true, earned: 0, judged: 0, freed: false, toFree: 10 }, null]);

  // #1, block 3: p0 proposes a; 30 paid
  s0 = await sup();
  await thing(0, 'a');
  b = await B.block();
  const p1 = await a.proposal(1), J1 = await jury(1);
  B.check('#1 a: a jury of three drawn by deposit among p1..p5, 30 destroyed from p0\'s free amount; the reward of its votes 10', [b.reasons, b.draw, J1.length, J1.every((k) => [1, 2, 3, 4, 5].includes(index(k))), p1.price, p1.reward, (await sup()).destroyed - s0.destroyed, (await bal(0)).free], [[0], true, 3, true, 30, 10, 30, 670]);
  // block 4: the first juror delegates to D, which votes for it; the others vote
  const j0 = signerOf(J1[0]);
  await B.order(j0, { kind: 'delegate', key: D.pub, consent: await D.sign(consentText(B.gh, J1[0], await a.nextSeq(J1[0]))) });
  await approve(D, 1, { for: J1[0] });
  await approve(J1[1], 1); await approve(J1[2], 1);
  s0 = await sup();
  b = await B.block();
  const s4 = await sup();
  B.check('block 4: approved by three; each juror earned 10 (the delegated key\'s vote to its participant); the judgement created what its proposal destroyed (30)', [b.reasons, (await a.proposal(1)).state, await Promise.all(J1.map(async (k) => (await bal(k)).free)), s4.created - s0.created, p1.price], [[0, 0, 0, 0], 'approved', [10, 10, 10], 30, 30]);
  B.check('the delegated key holds nothing and never had a starting amount', [await bal(D.pub)], [{ free: 0, locked: 0, deposit: 0, depositLocked: 0, withdrawing: 0, due: 0, weight: 0, started: false, earned: 0, judged: 0, freed: false, toFree: 0 }]);

  // #2, block 5: b; one vote in block 6 (snapshot), the deciding one in block 7, the silent seat in block 8
  await thing(0, 'b');
  b = await B.block();
  const J2 = await jury(2);
  await approve(J2[0], 2);
  b = await B.block();
  const snapSix = a.snapshotText();
  await approve(J2[1], 2);
  s0 = await sup();
  const silentBefore = await bal(J2[2]);
  b = await B.block();
  B.check('#2 b: decided by two of three in block 7: 20 created, 30 destroyed; the silent seat earned nothing', [(await a.proposal(2)).state, (await sup()).created - s0.created, (await a.proposal(2)).price, (await bal(J2[2])).earned - silentBefore.earned], ['approved', 20, 30, 0]);
  await approve(J2[2], 2);
  await thing(0, 'c');
  s0 = await sup();
  b = await B.block();
  B.check('block 8: the silent seat\'s late vote is refused 321 and earns nothing; #3 c proposed', [b.reasons, (await bal(J2[2])).free - silentBefore.free, (await bal(J2[2])).judged - silentBefore.judged], [[R.decided, 0], 0, 0]);

  // #3: one vote in block 9; block 10 a replacement of the two silent seats; block 11 the replacements vote
  const J3 = await jury(3);
  await approve(J3[0], 3);
  b = await B.block();
  await B.order(P(9), { kind: 'replace', proposal: 3 });
  b = await B.block();
  const J3b = await jury(3);
  const others = [1, 2, 3, 4, 5].map(pub).filter((k) => !J3.includes(k));
  B.check('block 10, a day after the draw: the two silent seats replaced by the two others (no draw: as many as seats)', [b.reasons, J3b[0] === J3[0], [J3b[1], J3b[2]].sort(), b.draw], [[0], true, others.sort(), false]);
  const before3 = await judged([J3[1], J3[2], ...others, J3[0]]);
  for (const k of others) await approve(k, 3);
  s0 = await sup();
  b = await B.block();
  const after3 = await judged([J3[1], J3[2], ...others, J3[0]]);
  B.check('block 11: the replacements vote: 30 created, for the first juror and the two replacements; the two replaced earn nothing', [(await a.proposal(3)).state, (await sup()).created - s0.created, after3.map((x, i) => x - before3[i])], ['approved', 30, [0, 0, 1, 1, 1]]);

  // blocks 12-13: transfers; p9 short by one, then paid; #4 d with p0 certain; the shop and an allowance
  await transfer(0, 9, 29);
  await thing(9, 'd');
  s0 = await sup();
  b = await B.block();
  B.check('block 12: p0 gives p9 29; p9 cannot pay 30 (336): nothing taken, nothing destroyed', [b.reasons, (await bal(9)).free, (await sup()).destroyed - s0.destroyed, (await bal(0)).free], [[0, R.noFunds], 29, 0, 670 - 30 - 30 - 29]);
  await transfer(0, 9, 1);
  await thing(9, 'd');
  await transfer(0, 1, 10);
  b = await B.block();
  B.check('block 13: p9 given 1 more pays 30 for #4 d; p0, a third of the weight (300 of 800) or more, sits for certain', [b.reasons, (await bal(9)).free, (await jury(4)).includes(pub(0)), (await a.proposal(4)).price], [[0, 0, 0], 0, true, 30]);
  await B.order(P(1), { kind: 'call', program: shopName, entry: 'buy', input: JSON.stringify({ owner: pub(0), price: 5 }), allow: [{ amount: 5, program: FABER_NAME, thing: FABER_THING }] });
  await B.order(P(1), { kind: 'call', program: shopName, entry: 'buy', input: JSON.stringify({ owner: pub(0), price: 5 }), allow: [{ amount: 3, program: FABER_NAME, thing: FABER_THING }] });
  for (const k of await jury(4)) await approve(k, 4);
  const p1free = (await bal(1)).free, p0free = (await bal(0)).free;
  b = await B.block();
  const wasJuror = (await jury(4)).includes(pub(1)) ? 10 : 0, p0juror = 10;
  B.check('block 14: p1 pays p0\'s shop 5 within its allowance of 5; 5 with an allowance of 3 fails 215; #4 approved by its three (p0 earns 10)', [b.reasons, (await bal(1)).free - p1free, (await bal(0)).free - p0free, (await a.proposal(4)).state], [[0, REASON_V2.beyondAllowance, 0, 0, 0], wasJuror - 5, 5 + p0juror, 'approved']);

  // #5 the amounts, #6 a rule, #7 thing e (block 15)
  s0 = await sup();
  await B.order(P(0), { kind: 'propose', size: 'amounts', amounts: NEW_AMOUNTS });
  await B.order(P(0), { kind: 'propose', size: 'rule', name: 'hello', era: 2, source: 'fn main(x) { return "hello"; }\n' });
  await thing(0, 'e');
  b = await B.block();
  const p5 = await a.proposal(5), p6 = await a.proposal(6), p7 = await a.proposal(7);
  B.check('block 15: a vote on the amounts and one on a rule, 30 each (a jury of three\'s price), and #7 e, 30: 90 destroyed', [b.reasons, p5.size, p5.price, p6.price, p7.price, p7.reward, (await sup()).destroyed - s0.destroyed, p5.electorate], [[0, 0, 0], 'amounts', 30, 30, 30, 10, 90, 10]);
  const ballots5 = await a.ballots(pub(3));
  B.check('what a voter reads of the amounts: the new ones and those they replace', [ballots5.map((x) => [x.proposal, x.name]), ballots5[0].amounts, ballots5[0].replaces], [[[5, 'chain.amounts'], [6, 'chain.hello']], NEW_AMOUNTS, FIRST]);
  for (const n of [5, 6]) for (const i of [0, 1, 2, 3, 4, 5, 6]) await B.order(P(i), { kind: 'ballot', proposal: n, choice: 'yes' });
  s0 = await sup();
  b = await B.block();
  B.check('block 16: seven of ten approve both; ballots earn nothing; in force at block 18', [(await a.proposal(5)).state, (await a.proposal(5)).at, (await a.proposal(6)).at, (await sup()).created - s0.created], ['approved', 18, 18, 0]);
  await until(18);
  B.check('at block 17 the first amounts are in force', await a.amounts(), { ...FIRST, version: 0 });
  const J7 = await jury(7);
  for (const k of J7) await approve(k, 7);
  const j7before = await Promise.all(J7.map((k) => bal(k)));
  s0 = await sup();
  b = await B.block();
  const j7after = await Promise.all(J7.map((k) => bal(k)));
  B.check('block 18: the amounts of #5 in force (version 1); #7, open across the change, pays 10 a vote (its entry\'s), not 20', [await a.amounts(), (await sup()).created - s0.created, j7after.map((x, i) => x.earned - j7before[i].earned)], [{ ...NEW_AMOUNTS, version: 1 }, 30, [10, 10, 10]]);
  B.check('chain.hello in force', (await a.versions('chain.hello')).map((x) => x.state), ['in force']);
  const freed7 = j7after.map((x) => [x.judged >= 3, x.freed, x.freed ? x.locked + x.depositLocked : -1]);
  B.check('a juror of #7 is freed at its vote when its valid votes reach 3 (the amount in force): its starting amount free, nothing locked left', freed7.map(([reach, f, l]) => (reach ? f && l === 0 : !f)), [true, true, true]);
  B.check('at least one participant was freed by block 18', j7after.some((x) => x.freed), true);

  // #8 f: 30 paid, 20 a vote
  await thing(0, 'f');
  b = await B.block();
  const J8 = await jury(8);
  for (const k of J8) await approve(k, 8);
  s0 = await sup();
  b = await B.block();
  B.check('#8 f, after the change: 30 paid, three votes of 20 created (60)', [(await a.proposal(8)).price, (await a.proposal(8)).reward, (await sup()).created - s0.created], [30, 20, 60]);

  // block 21: a jury of two; block 23: at home
  for (const i of [3, 4, 5]) await B.order(P(i), { kind: 'enrol', on: false });
  await thing(0, 'g');
  b = await B.block();
  const p9 = await a.proposal(9);
  B.check('block 21: p3, p4, p5 enrol off, their deposits kept; #9 g: a jury of two (p1, p2), 20 paid, nothing drawn', [b.reasons, p9.jury.map((s) => s.validator).sort(), p9.price, b.draw, (await bal(3)).deposit], [[0, 0, 0, 0], [pub(1), pub(2)].sort(), 20, false, 100]);
  for (const i of [1, 2]) await approve(pub(i), 9);
  s0 = await sup();
  b = await B.block();
  B.check('block 22: both approve: 20 each, 40 created', [(await a.proposal(9)).state, (await sup()).created - s0.created], ['approved', 40]);
  await B.order(P(2), { kind: 'enrol', on: false });
  const free0 = (await bal(0)).free;
  await thing(0, 'h');
  b = await B.block();
  B.check('block 23: one eligible besides its author: #10 h stays at home, free', [b.reasons, (await a.proposal(10)).state, (await a.proposal(10)).price, (await bal(0)).free - free0], [[0, 0], 'home only', 0, 0]);
  for (const i of [2, 3, 4, 5, 6]) await B.order(P(i), { kind: 'enrol', on: true });
  b = await B.block();
  B.check('block 24: p2..p5 enrol again (deposits of 100); p6 (99) cannot 339', b.reasons, [0, 0, 0, 0, R.depositTooSmall]);

  // block 25: withdrawals; block 26 a second deposit meanwhile; paid at 39
  await B.order(P(0), { kind: 'withdraw', amount: 100 });
  await B.order(P(6), { kind: 'withdraw', amount: 99 });
  await B.order(P(6), { kind: 'withdraw', amount: 1 });
  b = await B.block();
  B.check('block 25: p0 asks 100 back, p6 its 99, paid at 25 + 7 days (39); a second withdrawal while one waits 338', [b.reasons, (await bal(0)).due, (await bal(0)).weight, (await bal(6)).withdrawing], [[0, 0, R.withdrawing], 39, 200, 99]);
  await dep(0, 50, 'free');
  b = await B.block();
  B.check('block 26: p0 deposits 50 more while it waits: weight 250 (the 100 asked back counts for nothing, and stays in the deposit)', [(await bal(0)).deposit, (await bal(0)).weight, (await bal(0)).withdrawing], [350, 250, 100]);
  await until(39);
  const w0 = await bal(0), w6 = await bal(6);
  B.check('at block 38 both still wait', [w0.withdrawing, w6.withdrawing, w6.deposit], [100, 99, 99]);
  b = await B.block();
  const x0 = await bal(0), x6 = await bal(6);
  B.check('at the start of block 39 both are paid back: p0 100 free, p6 99 locked again (it came from the locked amount)', [x0.free - w0.free, x0.deposit, x0.withdrawing, x0.weight, x6.locked, x6.deposit, x6.depositLocked, x6.withdrawing], [100, 250, 0, 250, 100, 0, 0, 0]);
  b = await B.block();

  // the invariant, on every node, after every block
  B.check('the invariant held after every block on every node', B.invariants, 3 * a.head.height);
  const S = await sup();
  B.check('the total of $FABER is what the chain created minus what it destroyed, on every node', await Promise.all(B.nodes.map((n) => n.supply())), [S, S, S]);

  // late nodes: from every block, and from the snapshot of block 6 followed by the blocks after
  const texts = [];
  for (let h = 1; h <= a.head.height; h++) texts.push(a.blockText(h));
  const want = canon([a.head, await a.supply(), await allBalances(a), await proposalsOf(a, 10), await a.amounts()]);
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
    return canon([n.head, await n.supply(), await allBalances(n), await proposalsOf(n, 10), await n.amounts()]);
  };
  B.check('a node that ran nothing replays every block to the same head, balances, supply and proposals, the invariant holding at each', await lateFrom(null), want);
  B.check('a node loaded from the snapshot of block 6 (the middle of #2) and the blocks after: the same', await lateFrom(snapSix), want);

  return { head: a.head, blocks: B.blocks, checks: B.checks, heads: B.heads, bench: B, texts };
}
