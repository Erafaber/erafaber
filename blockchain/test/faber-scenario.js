// The proof of delivery 6, first half (blockchain/CONTRACT.md, "$FABER"), as the second half left it: a
// recorded scenario of three nodes in memory, joined by a link, on a chain of version 2 with $FABER whose
// day is DAY blocks (the active window 14 blocks, a vote 6, the delay 2, a silent seat 2, a withdrawal 7
// days = 14 blocks). Its genesis holds the seed faber (src/faber.js) and grants nothing (the maintainer,
// 2026-12-16): the World is young until the free $FABER in existence reaches `young`, and its proposals
// cost nothing meanwhile; the first free $FABER is the reward of their votes. After every block the three
// nodes agree on its hash and state digest, and on every node the invariant holds: created - destroyed -
// cut = the sum of every free, locked and deposited amount, each sum the chain's own. In order:
//   block 1: first orders. p0..p5 put their locked starting amounts (100) in deposit: eligible at exactly the
//      smallest deposit; p6 puts 99: one below, never drawn; p7 tries to transfer: its $FABER is locked
//      (214); p8 enrols with no deposit (339): a refused order still counts, and its starting amount is
//      created (as delivery 5 counts it active). 900 created, all locked or in deposit: nothing free.
//   block 2: second orders create nothing: p1 deposits locked it no longer has (336); p0 installs a shop (a
//      program of mine that takes $FABER by allowance); p7 pays 50 through it within an allowance of 50: its
//      $FABER is locked (214); p9's first order, a withdrawal with no deposit, is refused (337) and creates
//      its starting amount.
//   #1 (block 3) thing a by p0: a jury of three drawn by deposit among p1..p5; it costs nothing (the World
//      is young: no free $FABER at all). Block 4: the first juror delegates its votes to a key and the key
//      votes for it; the three approve: each earns 10, to the juror (the key holds nothing): 30 created from
//      a proposal that paid nothing, the first free $FABER of the chain.
//   #2 (block 5) thing b: one vote in block 6 (the snapshot of the middle of a judgement), the second
//      decides in block 7 (2 of 3): 20 created; the silent seat votes in block 8: refused 321, nothing.
//   #3 (block 8) thing c: one vote in block 9; block 10, a day later, p9 replaces the two silent seats by
//      the two others; block 11 they vote: the first juror and the two replacements earn, the two replaced
//      nothing.
//   #4 the amounts (vote 20, judgements 3, young 50), #5 a rule, #6 thing e, by p0, block 12: free, the free
//      $FABER in existence (80) being under 1,000. Block 13: seven of ten say yes to #4 and #5 (ballots earn
//      nothing); both in force at block 15. In block 15 #6's jury votes: each earns 10, the amount in force
//      when #6 entered, not 20; a participant whose valid votes reach 3 is freed at that vote.
//   block 16: the free $FABER in existence (110) is over young (50): proposals cost their price. p0, whose
//      only $FABER is its starting amount in deposit, cannot pay 30 (336); p9, given 29 by the jurors, cannot
//      either (336, nothing taken); a juror pays p0's shop 5 within an allowance of 5, then 5 with an
//      allowance of 3 (215). Block 17: p9, given 1 more, pays 30 for #7 thing d, destroyed; block 18 three
//      approve, 20 each.
//   blocks 19-22: all but two validators enrol off (their deposits stay); #8 thing g: a jury of two, 20 paid;
//      both approve, 20 each. One more off: #9 thing h stays at home, free. They enrol again; p6 (99) cannot
//      (339).
//   block 23: p0 asks its 100 back (its weight falls to 0: it leaves the list of validators), p6 its 99, and
//      a second withdrawal while one waits (338); a freed juror asks 50 of its deposit back (its weight, 50,
//      is 0: it leaves the list too). At the start of block 37 all are paid back: p0's and p6's locked
//      again (they came from the locked amount), the juror's 50 free.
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
export const CHARTER = 'The charter of the $FABER test chain: approve what is possible in reality.\n';
/** p0's shop: a program of mine that takes the price from its caller's signer, by the allowance to chain.faber. */
export const SHOP = { source: 'entry fn buy(x) { return call("chain.faber:transfer", {from: signer(), to: x.owner, amount: x.price}); }\nfn main(x) { return 0; }\n', reach: {} };
export const NEW_AMOUNTS = Object.freeze({ ...FIRST, vote: 20, judgements: 3, young: 50 });

export const faberGenesis = (author, day = DAY, name = FABER_CHAIN) => makeGenesis(name, author.pub, [FABER], { chain: 2, day, charter: CHARTER });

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
  if (t.created - t.destroyed - t.cut !== sum.free + sum.locked + sum.deposit) return 'created ' + t.created + ' - destroyed ' + t.destroyed + ' - cut ' + t.cut + ' is not the sum held ' + (sum.free + sum.locked + sum.deposit);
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

/** A bench of three nodes on a chain with $FABER: `people` keys, the author's node with a storage. */
export async function faberBench(crypto, { day = DAY, people = PEOPLE, name = FABER_CHAIN, seed = 'erafaber-faber-author' } = {}) {
  const keys = await judgeKeys(crypto, people, seed);
  const genesis = faberGenesis(keys.author, day, name);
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
export async function proposalsOf(node, n) { const out = []; for (let k = 1; k <= n; k++) out.push(await node.proposal(k)); return out; }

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
  const frees = async (list) => Promise.all(list.map(async (i) => (await bal(i)).free));
  const enrolled = async (i) => (await a.validator(pub(i))).enrolled;
  const allBalances = async (node) => Promise.all([...people.map((p) => p.pub), D.pub].map((k) => node.balance(k)));
  const shopName = pub(0) + '.shop';
  const jurors = [1, 2, 3, 4, 5];
  let b, s0;

  // block 1: first orders
  for (const i of [0, 1, 2, 3, 4, 5]) await dep(i, 100, 'locked');
  await dep(6, 99, 'locked');
  await transfer(7, 8, 10);
  await B.order(P(8), { kind: 'enrol', on: true });
  b = await B.block();
  B.check('block 1: six deposits of the locked starting amount, one of 99; a transfer of locked $FABER fails (214); an enrol with no deposit is refused (339)', [b.reasons, b.endings[7]], [[0, 0, 0, 0, 0, 0, 0, REASON_V2.failed, R.depositTooSmall], ENDING.fault]);
  B.check('the genesis grants nothing: nine starting amounts (p0..p8, 100 each, the refused orders too) created, nothing free; p9 sent nothing: none', [await sup(), (await bal(9)).started, (await bal(8)).locked], [{ created: 900, destroyed: 0, cut: 0, total: 900, free: 0, locked: 201, deposit: 699, earned: 0 }, false, 100]);
  B.check('eligible at exactly the smallest deposit (p0..p5, weight 100); one below (p6, 99) and p7, p8 not', [await Promise.all([0, 1, 2, 3, 4, 5, 6, 7, 8].map(enrolled)), (await bal(1)).weight, (await bal(6)).weight], [[true, true, true, true, true, true, false, false, false], 100, 0]);
  B.check('p1 holds its starting amount in deposit, locked part 100; chain.faber\'s view says the same', [await bal(1), (await a.view(FABER_NAME, 'balance', JSON.stringify({ holder: pub(1) }))).result], [{ free: 0, locked: 0, deposit: 100, depositLocked: 100, withdrawing: 0, due: 0, weight: 100, started: true, earned: 0, judged: 0, freed: false, toFree: 10, cuts: 0, lost: 0 }, canon({ deposit: 100, depositLocked: 100, due: 0, free: 0, locked: 0, withdrawing: 0 })]);

  // block 2: second orders create nothing; locked $FABER refused in an allowance
  s0 = await sup();
  await dep(1, 1, 'locked');
  await B.order(P(0), { kind: 'install', name: 'shop', size: 'mine', era: 2, source: SHOP.source });
  await B.order(P(7), { kind: 'call', program: shopName, entry: 'buy', input: JSON.stringify({ owner: pub(0), price: 50 }), allow: [{ amount: 50, program: FABER_NAME, thing: FABER_THING }] });
  await B.order(P(9), { kind: 'withdraw', amount: 10 });
  b = await B.block();
  B.check('block 2: a deposit of locked $FABER p1 no longer has 336; p7 pays 50 through the shop within its allowance of 50: locked, it fails 214; p9 withdraws with no deposit 337', b.reasons, [R.noFunds, 0, REASON_V2.failed, R.tooMuch]);
  B.check('only p9\'s first order created a starting amount (100); nothing of p7 moved', [(await sup()).created - s0.created, await bal(7)], [100, { free: 0, locked: 100, deposit: 0, depositLocked: 0, withdrawing: 0, due: 0, weight: 0, started: true, earned: 0, judged: 0, freed: false, toFree: 10, cuts: 0, lost: 0 }]);

  // #1, block 3: p0 proposes a, free while the World is young
  s0 = await sup();
  await thing(0, 'a');
  b = await B.block();
  const p1 = await a.proposal(1), J1 = await jury(1);
  B.check('#1 a: a jury of three drawn by deposit among p1..p5; free (no free $FABER exists: the World is young); the reward of its votes 10', [b.reasons, b.draw, J1.length, J1.every((k) => jurors.includes(index(k))), p1.price, p1.reward, (await sup()).destroyed - s0.destroyed], [[0], true, 3, true, 0, 10, 0]);
  // block 4: the first juror delegates to D, which votes for it; the others vote
  const j0 = signerOf(J1[0]);
  await B.order(j0, { kind: 'delegate', key: D.pub, consent: await D.sign(consentText(B.gh, J1[0], await a.nextSeq(J1[0]))) });
  await approve(D, 1, { for: J1[0] });
  await approve(J1[1], 1); await approve(J1[2], 1);
  s0 = await sup();
  b = await B.block();
  B.check('block 4: approved by three; each juror earned 10 (the delegated key\'s vote to its participant): 30 created by a proposal that paid nothing, the first free $FABER', [b.reasons, (await a.proposal(1)).state, await frees(J1), (await sup()).created - s0.created, (await sup()).free], [[0, 0, 0, 0], 'approved', [10, 10, 10], 30, 30]);
  B.check('the delegated key holds nothing and never had a starting amount', [await bal(D.pub)], [{ free: 0, locked: 0, deposit: 0, depositLocked: 0, withdrawing: 0, due: 0, weight: 0, started: false, earned: 0, judged: 0, freed: false, toFree: 0, cuts: 0, lost: 0 }]);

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
  B.check('#2 b: decided by two of three in block 7: 20 created, nothing paid; the silent seat earned nothing', [(await a.proposal(2)).state, (await sup()).created - s0.created, (await a.proposal(2)).price, (await bal(J2[2])).earned - silentBefore.earned], ['approved', 20, 0, 0]);
  await approve(J2[2], 2);
  await thing(0, 'c');
  b = await B.block();
  B.check('block 8: the silent seat\'s late vote is refused 321 and earns nothing; #3 c proposed', [b.reasons, (await bal(J2[2])).free - silentBefore.free, (await bal(J2[2])).judged - silentBefore.judged], [[R.decided, 0], 0, 0]);

  // #3: one vote in block 9; block 10 a replacement of the two silent seats; block 11 the replacements vote
  const J3 = await jury(3);
  await approve(J3[0], 3);
  b = await B.block();
  await B.order(P(9), { kind: 'replace', proposal: 3 });
  b = await B.block();
  const J3b = await jury(3);
  const others = jurors.map(pub).filter((k) => !J3.includes(k));
  B.check('block 10, a day after the draw: the two silent seats replaced by the two others (no draw: as many as seats)', [b.reasons, J3b[0] === J3[0], [J3b[1], J3b[2]].sort(), b.draw], [[0], true, others.sort(), false]);
  const before3 = await judged([J3[1], J3[2], ...others, J3[0]]);
  for (const k of others) await approve(k, 3);
  s0 = await sup();
  b = await B.block();
  const after3 = await judged([J3[1], J3[2], ...others, J3[0]]);
  B.check('block 11: the replacements vote: 30 created, for the first juror and the two replacements; the two replaced earn nothing', [(await a.proposal(3)).state, (await sup()).created - s0.created, after3.map((x, i) => x - before3[i])], ['approved', 30, [0, 0, 1, 1, 1]]);

  // #4 the amounts, #5 a rule, #6 thing e (block 12): free, the World young
  s0 = await sup();
  await B.order(P(0), { kind: 'propose', size: 'amounts', amounts: NEW_AMOUNTS });
  await B.order(P(0), { kind: 'propose', size: 'rule', name: 'hello', era: 2, source: 'fn main(x) { return "hello"; }\n' });
  await thing(0, 'e');
  b = await B.block();
  const p4 = await a.proposal(4), p5 = await a.proposal(5), p6 = await a.proposal(6);
  B.check('block 12: a vote on the amounts, one on a rule and #6 e, all free (the free $FABER in existence, 80, under young, 1,000): nothing destroyed', [b.reasons, p4.size, p4.price, p5.price, p6.price, p6.reward, (await sup()).destroyed - s0.destroyed, (await sup()).free, p4.electorate], [[0, 0, 0], 'amounts', 0, 0, 0, 10, 0, 80, 10]);
  const ballots4 = await a.ballots(pub(3));
  B.check('what a voter reads of the amounts: the new ones and those they replace', [ballots4.map((x) => [x.proposal, x.name]), ballots4[0].amounts, ballots4[0].replaces], [[[4, 'chain.amounts'], [5, 'chain.hello']], NEW_AMOUNTS, FIRST]);
  for (const n of [4, 5]) for (const i of [0, 1, 2, 3, 4, 5, 6]) await B.order(P(i), { kind: 'ballot', proposal: n, choice: 'yes' });
  s0 = await sup();
  b = await B.block();
  B.check('block 13: seven of ten approve both; ballots earn nothing; in force at block 15', [(await a.proposal(4)).state, (await a.proposal(4)).at, (await a.proposal(5)).at, (await sup()).created - s0.created], ['approved', 15, 15, 0]);
  await until(15);
  B.check('at block 14 the first amounts are in force', await a.amounts(), { ...FIRST, version: 0 });
  const J6 = await jury(6);
  for (const k of J6) await approve(k, 6);
  const j6before = await Promise.all(J6.map((k) => bal(k)));
  s0 = await sup();
  b = await B.block();
  const j6after = await Promise.all(J6.map((k) => bal(k)));
  B.check('block 15: the amounts of #4 in force (version 1); #6, open across the change, pays 10 a vote (its entry\'s), not 20', [await a.amounts(), (await sup()).created - s0.created, j6after.map((x, i) => x.earned - j6before[i].earned)], [{ ...NEW_AMOUNTS, version: 1 }, 30, [10, 10, 10]]);
  B.check('chain.hello in force', (await a.versions('chain.hello')).map((x) => x.state), ['in force']);
  B.check('a juror of #6 is freed at its vote when its valid votes reach 3 (the amount in force): its starting amount free, nothing locked left', j6after.map((x) => (x.judged >= 3 ? x.freed && x.locked + x.depositLocked === 0 : !x.freed)), [true, true, true]);
  B.check('at least one participant was freed by block 15', j6after.some((x) => x.freed), true);

  // block 16: no longer young: p0 cannot pay (locked); p9, given 29, cannot either; the shop and an allowance
  B.check('the free $FABER in existence (110) is now over young (50)', (await sup()).free, 110);
  let need = 29;
  const gave = [], left = await frees(jurors);
  for (let j = 0; j < jurors.length; j++) { const g = left[j] < need ? left[j] : need; if (g > 0) { await transfer(jurors[j], 9, g); gave.push(jurors[j]); need -= g; left[j] -= g; } }
  await thing(0, 'f');
  await thing(9, 'd');
  const R1 = jurors[left.indexOf(Math.max(...left))], r1free = left[jurors.indexOf(R1)];
  await B.order(P(R1), { kind: 'call', program: shopName, entry: 'buy', input: JSON.stringify({ owner: pub(0), price: 5 }), allow: [{ amount: 5, program: FABER_NAME, thing: FABER_THING }] });
  await B.order(P(R1), { kind: 'call', program: shopName, entry: 'buy', input: JSON.stringify({ owner: pub(0), price: 5 }), allow: [{ amount: 3, program: FABER_NAME, thing: FABER_THING }] });
  s0 = await sup();
  b = await B.block();
  B.check('block 16: the jurors give p9 29; p0, whose only $FABER is its locked deposit, cannot pay 30 (336); nor can p9 (336): nothing taken, nothing destroyed; a juror pays p0\'s shop 5 within its allowance of 5; 5 with an allowance of 3 fails 215', [b.reasons, (await bal(9)).free, (await bal(0)).free, (await sup()).destroyed - s0.destroyed, (await bal(R1)).free], [[...gave.map(() => 0), R.noFunds, R.noFunds, 0, REASON_V2.beyondAllowance], 29, 5, 0, r1free - 5]);
  await transfer(R1, 9, 1);
  await thing(9, 'd');
  s0 = await sup();
  b = await B.block();
  B.check('block 17: p9, given 1 more, pays 30 for #7 d, destroyed; the reward of its votes 20 (the amounts in force)', [b.reasons, (await bal(9)).free, (await a.proposal(7)).price, (await a.proposal(7)).reward, (await sup()).destroyed - s0.destroyed], [[0, 0], 0, 30, 20, 30]);
  for (const k of await jury(7)) await approve(k, 7);
  s0 = await sup();
  b = await B.block();
  B.check('block 18: #7 approved by its three: 20 each, 60 created', [(await a.proposal(7)).state, (await sup()).created - s0.created], ['approved', 60]);

  // blocks 19-22: a jury of two; at home; enrolled again
  const rich = await frees([0, ...jurors]), X = [0, ...jurors][rich.indexOf(Math.max(...rich))];
  const [Y, Z] = jurors.filter((i) => i !== X);
  const off = [0, ...jurors].filter((i) => i !== X && i !== Y && i !== Z);
  for (const i of off) await B.order(P(i), { kind: 'enrol', on: false });
  const xFree = (await bal(X)).free;
  await thing(X, 'g');
  b = await B.block();
  const p8 = await a.proposal(8);
  B.check('block 19: all but two validators enrol off, their deposits kept; #8 g: a jury of two, 20 paid, nothing drawn', [b.reasons, p8.jury.map((s) => s.validator).sort(), p8.price, b.draw, (await bal(X)).free, (await bal(off[0])).deposit], [[...off.map(() => 0), 0], [pub(Y), pub(Z)].sort(), 20, false, xFree - 20, 100]);
  for (const i of [Y, Z]) await approve(pub(i), 8);
  s0 = await sup();
  b = await B.block();
  B.check('block 20: both approve: 20 each, 40 created', [(await a.proposal(8)).state, (await sup()).created - s0.created], ['approved', 40]);
  await B.order(P(Y), { kind: 'enrol', on: false });
  const xFree2 = (await bal(X)).free;
  await thing(X, 'h');
  b = await B.block();
  B.check('block 21: one eligible besides its author: #9 h stays at home, free', [b.reasons, (await a.proposal(9)).state, (await a.proposal(9)).price, (await bal(X)).free - xFree2], [[0, 0], 'home only', 0, 0]);
  for (const i of [...off, Y, 6]) await B.order(P(i), { kind: 'enrol', on: true });
  b = await B.block();
  B.check('block 22: they enrol again (deposits of 100); p6 (99) cannot 339', b.reasons, [...off.map(() => 0), 0, R.depositTooSmall]);

  // block 23: withdrawals, paid at 37
  const freedNow = await Promise.all(jurors.map(async (i) => (await bal(i)).freed)), W = jurors[freedNow.indexOf(true)];
  B.check('a juror is freed by block 22 (its deposit is free $FABER now)', W !== undefined, true);
  await B.order(P(0), { kind: 'withdraw', amount: 100 });
  await B.order(P(6), { kind: 'withdraw', amount: 99 });
  await B.order(P(6), { kind: 'withdraw', amount: 1 });
  await B.order(P(W), { kind: 'withdraw', amount: 50 });
  const wFree = (await bal(W)).free;
  b = await B.block();
  B.check('block 23: p0 asks its 100 back, p6 its 99, paid at 23 + 7 days (37); a second withdrawal while one waits 338; a freed juror asks 50 back', [b.reasons, (await bal(0)).due, (await bal(6)).withdrawing, (await bal(W)).withdrawing], [[0, 0, R.withdrawing, 0], 37, 99, 50]);
  B.check('what is asked back weighs nothing and stays in the deposit: p0 (100 of 100) and the juror (50 of 100) at weight 0 leave the list of validators', [(await bal(0)).deposit, (await bal(0)).weight, await enrolled(0), (await bal(W)).deposit, (await bal(W)).weight, await enrolled(W)], [100, 0, false, 100, 0, false]);
  await until(37);
  const w0 = await bal(0), w6 = await bal(6);
  B.check('at block 36 all still wait', [w0.withdrawing, w6.withdrawing, w6.deposit, (await bal(W)).withdrawing], [100, 99, 99, 50]);
  b = await B.block();
  const x0 = await bal(0), x6 = await bal(6), xW = await bal(W);
  B.check('at the start of block 37 all are paid back: p0 100 and p6 99 locked again (they came from the locked amount), the freed juror 50 free', [x0.locked, x0.deposit, x0.withdrawing, x6.locked, x6.deposit, x6.depositLocked, xW.free - wFree, xW.deposit, xW.withdrawing], [100, 0, 0, 100, 0, 0, 50, 50, 0]);
  b = await B.block();

  // the invariant, on every node, after every block
  B.check('the invariant held after every block on every node', B.invariants, 3 * a.head.height);
  const S = await sup();
  B.check('the total of $FABER is what the chain created minus what it destroyed, on every node', await Promise.all(B.nodes.map((n) => n.supply())), [S, S, S]);

  // late nodes: from every block, and from the snapshot of block 6 followed by the blocks after
  const texts = [];
  for (let h = 1; h <= a.head.height; h++) texts.push(a.blockText(h));
  const want = canon([a.head, await a.supply(), await allBalances(a), await proposalsOf(a, 9), await a.amounts()]);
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
    return canon([n.head, await n.supply(), await allBalances(n), await proposalsOf(n, 9), await n.amounts()]);
  };
  B.check('a node that ran nothing replays every block to the same head, balances, supply and proposals, the invariant holding at each', await lateFrom(null), want);
  B.check('a node loaded from the snapshot of block 6 (the middle of #2) and the blocks after: the same', await lateFrom(snapSix), want);

  return { head: a.head, blocks: B.blocks, checks: B.checks, heads: B.heads, bench: B, texts };
}
