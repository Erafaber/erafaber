// $FABER, the chain's one currency (blockchain/CONTRACT.md, "The chain"; delivery 6, first half), of the
// game only (docs/DESIGN.md, "$FABER: validating is the mining"): it has no value outside it. Plain ES
// module, the same in Node and in a browser; deterministic, integers only.
//
// WHICH CHAINS. A chain of version 2 whose genesis lists the seed program FABER below (chain.faber, the same
// for every chain that wants the currency) has $FABER (chain.js chainParams(g).faber); every other chain
// runs exactly as before. Its genesis grants nothing (the maintainer, 2026-12-16): while the free $FABER
// in existence is under the amount `young`, a proposal costs nothing and its validators still earn, so the
// chain starts by itself from the starting amounts and the rewards of its first judgements.
//
// WHAT EACH PARTICIPANT HOLDS, under keys every program may read (a reach of faber/*), whole numbers, a
// key absent when 0:
//   faber/free/<p>      free: moved by transfer, paid as a price, added to by rewards
//   faber/locked/<p>    the starting amount until it is freed: it goes only into the deposit
//   faber/deposit/<p>   the deposit: what makes a validator, and its weight in the draw
//   faber/dlocked/<p>   the part of the deposit that came from the locked amount (it comes back locked)
//   faber/out/<p>       the part of the deposit asked back, paid at the start of block faber/due/<p>
//   faber/due/<p>       (the deposit still holds it: the chain can reach it until it is paid)
// chain.faber writes free amounts only (its reach writes faber/free/*): its one entry that writes is
// transfer, which moves free $FABER from one participant to another and never makes or destroys any. No
// other program writes these keys: a thing or a rule that declares a write reach that could reach them
// is refused (335), a program of mine reaches its owner's keys only, and chain.faber cannot be replaced
// by a vote (its name is the chain's, 334).
//
// THE NARROW DOOR. Everything else is written by the chain itself, through this module (a Purse), which
// judge.js, review.js, rules.js, chain.js and node.js use; no program and no order reaches it. It creates
// and destroys at these points only:
//   created locked: the starting amount, when a key's first order enters a block (startWrites)
//   created free:   the reward of a valid vote counted in a concluded judgement, of a review's juror and
//                   of a planted judgement answered as its known outcome (Purse.reward); the price of a
//                   review given back to the one who asked when the review changes the thing, and of a
//                   proposal cancelled by its author (Purse.refund)
//   destroyed:      the price of a proposal, of a vote of all and of a review, from its payer's free
//                   amount (Purse.pay; nothing while the free $FABER in existence is under `young`)
//   cut:            the cut for a wrong vote, from the voter's deposit (Purse.cut)
// and it moves at these: a deposit from free or locked (Purse.deposit), a withdrawal asked (Purse.ask) and
// paid back at its block (payBackDue), a starting amount freed after the set number of judgements
// (Purse.reward).
//
// THE CHAIN'S RECORDS (under "~", hidden from every program):
//   ~fabt            {created, cut, deposit, destroyed, earned, free, locked}: everything created, cut and
//                    destroyed, the sum of each kind held, and what the World has earned (below)
//   ~fab/<p>         {earned, judged, freed?, cuts?, lost?, last?}: present once p had its starting amount;
//                    what its votes earned; judged, its valid votes counted in concluded judgements less
//                    those a review found wrong (what frees the starting amount); freed: true once the
//                    starting amount is free (it stays free); cuts, lost, last: how many of its votes were
//                    cut, the $FABER taken, and the last cut {amount, block, proposal, by}
//   ~fabdue/<h>/<p>  p's withdrawal is paid at the start of block h
//   ~amounts         the amounts in force (AMOUNT_NAMES and version); absent: FIRST, version 0
// THE INVARIANT, at every block: created - destroyed - cut = free + locked + deposit (the sums of every
// participant's keys) and each sum is ~fabt's.
// WHAT THE WORLD HAS EARNED (the maintainer, 2026-12-16), ~fabt.earned: everything the chain created as rewards
// and refunds less everything it destroyed (prices) and cut, = created - destroyed - cut - the starting amounts
// created. A deposit, a withdrawal, a transfer, a starting amount created or freed do not move it. A proposal or
// a review costs nothing while it is under `young` (Purse.priceOf); a paid one lowers it by its price and each
// valid vote raises it by its reward, so once reached it hovers at `young`.

import { canon, parseCanon, isRecord, hasFields } from './canon.js';
import { programId, seed } from './registry.js';

export const FABER_SOURCE = `// chain.faber: $FABER, the currency of the chain (blockchain/src/faber.js), a seed program of the genesis,
// the same for every chain that has it. Its rules, for a judge:
// F1. A participant (a public key, 64 lowercase hex digits) holds whole amounts, each a key absent when 0:
//     faber/free/<key> (free), faber/locked/<key> (the starting amount, until freed), faber/deposit/<key>
//     (its deposit), faber/dlocked/<key> (the deposit's part that came from the locked amount),
//     faber/out/<key> (the part of the deposit asked back) and faber/due/<key> (the block it is paid at).
// F2. This program writes free amounts only (its reach), and only by transfer: from a participant to a
//     participant, taking from "from" only when (a) from is caller(), a participant calling it directly, or
//     (b) from is signer() and the caller is a program, within the allowance of "$FABER" the signer gave
//     chain.faber in the order. What leaves one free amount enters another: nothing is made or destroyed.
// F3. The chain alone, by its own code that no program and no order reaches, creates the starting amount
//     (locked) and the reward of a valid vote (free), destroys the price of a proposal (free), puts amounts
//     in deposit, pays a withdrawal back and frees a starting amount.
fn amount(k) {
  let v = read(k);
  if v == null { return 0; }
  return v;
}
fn at(kind, p) { return join(["faber/", kind, "/", p], ""); }
fn isKey(p) {
  if len(p) != 64 { return false; }
  for i in range(0, 64) {
    let c = slice(p, i, i + 1);
    if not ((compare(c, "0") >= 0 and compare(c, "9") <= 0) or (compare(c, "a") >= 0 and compare(c, "f") <= 0)) { return false; }
  }
  return true;
}
view fn balance(x) {
  let p = x.holder;
  return {free: amount(at("free", p)), locked: amount(at("locked", p)), deposit: amount(at("deposit", p)), depositLocked: amount(at("dlocked", p)), withdrawing: amount(at("out", p)), due: amount(at("due", p))};
}
view fn main(x) { return balance(x); }
entry fn transfer(x) {
  if x.amount < 1 { fail("transfer 1 or more"); }
  let from = get(x, "from", caller());
  if from != caller() {
    if from != signer() { fail("chain.faber takes only the caller's own, or the signer's within the order's allowance"); }
    consume("$FABER", x.amount);
  }
  if not isKey(from) { fail("a program holds no $FABER: only a participant pays"); }
  if not isKey(x.to) { fail("$FABER goes to a participant: 64 lowercase hex digits"); }
  let kf = at("free", from);
  let have = amount(kf);
  if have < x.amount { fail("not enough free $FABER (locked and deposited $FABER never move by transfer)"); }
  if have == x.amount { delete(kf); } else { write(kf, have - x.amount); }
  let kt = at("free", x.to);
  let got = amount(kt) + x.amount;
  write(kt, got);
  return {from: amount(kf), to: got};
}
`;
export const FABER_REACH = Object.freeze({ read: ['faber/*'], write: ['faber/free/*'] });
/** The seed program of the currency, as a genesis lists it. */
export const FABER = seed('faber', FABER_SOURCE, FABER_REACH);
export const FABER_ID = programId(FABER.era, FABER.reach, FABER.source);
/**
 * The currency's seed on a chain of version 5, where no program calls another's writing entry (blockchain/CONTRACT.md
 * row 9a): a participant's own order transfers, and a program that is to be paid sends chain.faber a message that carries
 * what the order's signer allowed (send("chain.faber", {to, amount}, {"$FABER": amount})). The same rules otherwise.
 */
export const FABER_V5_SOURCE = `// chain.faber: $FABER, the currency of the chain (blockchain/src/faber.js), a seed program of the genesis,
// the same for every chain of version 5 that has it. Its rules, for a judge:
// F1. A participant (a public key, 64 lowercase hex digits) holds whole amounts, each a key absent when 0:
//     faber/free/<key> (free), faber/locked/<key> (the starting amount, until freed), faber/deposit/<key>
//     (its deposit), faber/dlocked/<key> (the deposit's part that came from the locked amount),
//     faber/out/<key> (the part of the deposit asked back) and faber/due/<key> (the block it is paid at).
// F2. This program writes free amounts only (its reach), and only to move them from a participant to a participant:
//     (a) transfer, a participant's own order: from caller(); (b) pay, a message of a program: from the payer the
//     chain stamps on it, the signer of the order it was sent in, at most the "$FABER" it carries, which the chain
//     took from that order's allowance. What leaves one free amount enters another: nothing is made or destroyed.
// F3. The chain alone, by its own code that no program and no order reaches, creates the starting amount
//     (locked) and the reward of a valid vote (free), destroys the price of a proposal (free), puts amounts
//     in deposit, pays a withdrawal back and frees a starting amount.
fn amount(k) {
  let v = read(k);
  if v == null { return 0; }
  return v;
}
fn at(kind, p) { return join(["faber/", kind, "/", p], ""); }
fn isKey(p) {
  if len(p) != 64 { return false; }
  for i in range(0, 64) {
    let c = slice(p, i, i + 1);
    if not ((compare(c, "0") >= 0 and compare(c, "9") <= 0) or (compare(c, "a") >= 0 and compare(c, "f") <= 0)) { return false; }
  }
  return true;
}
view fn balance(x) {
  let p = x.holder;
  return {free: amount(at("free", p)), locked: amount(at("locked", p)), deposit: amount(at("deposit", p)), depositLocked: amount(at("dlocked", p)), withdrawing: amount(at("out", p)), due: amount(at("due", p))};
}
view fn main(x) { return balance(x); }
fn move(from, to, n) {
  if n < 1 { fail("move 1 or more"); }
  if not isKey(to) { fail("$FABER goes to a participant: 64 lowercase hex digits"); }
  let kf = at("free", from);
  let have = amount(kf);
  if have < n { fail("not enough free $FABER (locked and deposited $FABER never move)"); }
  if have == n { delete(kf); } else { write(kf, have - n); }
  let kt = at("free", to);
  let got = amount(kt) + n;
  write(kt, got);
  return {from: amount(kf), to: got};
}
entry fn transfer(x) { return move(caller(), x.to, x.amount); }
entry fn pay(x) {
  let s = stamp();
  if s.from == null { fail("pay is what a program asks by message: a participant transfers"); }
  if s.payer == null { fail("the message carries no $FABER"); }
  consume("$FABER", x.amount);
  return move(s.payer, x.to, x.amount);
}
`;
/** What its inbox asks: a payment (measured: NOTES.md) with room; every program may send as many as the chain takes. */
export const FABER_INBOX = Object.freeze({ entry: 'pay', fuel: 4000, queue: 65536, sender: 65536 });
/** The seed program of the currency on a chain of version 5. */
export const FABER_V5 = seed('faber', FABER_V5_SOURCE, FABER_REACH, 5, { inbox: FABER_INBOX });
/** ... and on a chain of version 6: the same program in Era version 6. It declares no rule for links, so it takes none: no one shares its group. */
export const FABER_V6 = seed('faber', FABER_V5_SOURCE, FABER_REACH, 6, { inbox: FABER_INBOX });
/** The currency's seed for a chain of `version`. */
export const faberSeed = (version) => (version >= 6 ? FABER_V6 : version >= 5 ? FABER_V5 : FABER);
/** Its full name, and the thing an allowance to it names. */
export const FABER_NAME = 'chain.faber', FABER_THING = '$FABER';

/**
 * The first amounts (in force until a vote of all replaces them): a valid vote creates `vote`; a
 * proposal costs `seat` for each seat of its jury drawn; `deposit` is the smallest deposit; `start` the
 * starting amount; `ceiling` the ceiling of a deposit's weight; `judgements` the valid votes that free a
 * starting amount; `waitDays` the days a withdrawal waits; `young` the free $FABER in existence under which
 * a proposal (and a review) costs nothing; `cut` what a wrong vote takes of the deposit; `plant` the chance,
 * 1 in plant, that a jury's draw plants a judgement (0: never).
 */
export const FIRST = Object.freeze({ ceiling: 1000, cut: 20, deposit: 100, judgements: 10, plant: 10, seat: 10, start: 100, vote: 10, waitDays: 7, young: 1000 });
export const AMOUNT_NAMES = Object.freeze(Object.keys(FIRST).sort());
/** The bounds of each amount, [least, most] (and ceiling >= deposit): every sum stays an exact integer. */
export const AMOUNT_BOUNDS = Object.freeze({ ceiling: [1, 1e9], cut: [0, 1e6], deposit: [1, 1e9], judgements: [0, 10000], plant: [0, 1e6], seat: [0, 1e6], start: [0, 1e6], vote: [0, 1e6], waitDays: [0, 1000], young: [0, 1e9] });

const pad = (n) => { let s = '' + n; while (s.length < 12) s = '0' + s; return s; };
export const FKEY = Object.freeze({
  free: (p) => 'faber/free/' + p,
  locked: (p) => 'faber/locked/' + p,
  deposit: (p) => 'faber/deposit/' + p,
  dlocked: (p) => 'faber/dlocked/' + p,
  out: (p) => 'faber/out/' + p,
  due: (p) => 'faber/due/' + p,
  who: (p) => '~fab/' + p,
  totals: '~fabt',
  payAt: (h, p) => '~fabdue/' + pad(h) + '/' + p,
  payAtOf: (h) => '~fabdue/' + pad(h) + '/',
  amounts: '~amounts',
});
export const KINDS = Object.freeze(['free', 'locked', 'deposit', 'dlocked', 'out', 'due']);

/** '' when a is a record of amounts (every name, each a whole number in its bounds, ceiling >= deposit), else why not. */
export function amountsShape(a) {
  if (!isRecord(a) || !hasFields(a, AMOUNT_NAMES)) return 'the amounts are {' + AMOUNT_NAMES.join(', ') + '}';
  for (const k of AMOUNT_NAMES) {
    const v = a[k], [lo, hi] = AMOUNT_BOUNDS[k];
    if (typeof v !== 'number' || v % 1 !== 0 || v < lo || v > hi) return 'the amount ' + k + ' is a whole number from ' + lo + ' to ' + hi;
  }
  return a.ceiling >= a.deposit ? '' : 'the ceiling of a deposit\'s weight is at least the smallest deposit';
}

const sameSeed = (s, version) => canon(s) === canon(faberSeed(version));

/**
 * Could a declared reach, for a program of owner `owner`, write a key of the currency (faber/...)? A
 * pattern's {owner} is the owner's; any other placeholder may be anything; a `*` reaches every key under
 * what comes before it.
 */
export function writesCurrency(reach, owner) {
  for (const p of reach.write) {
    const q = p.split('{owner}').join(owner);
    let end = q.length;
    for (const c of ['{', '*']) { const i = q.indexOf(c); if (i >= 0 && i < end) end = i; }
    const head = q.slice(0, end);
    if (head.startsWith('faber/') || (end < q.length && 'faber/'.startsWith(head))) return true;
  }
  return false;
}

/** Does the genesis g give its chain $FABER: a chain of version 2 that lists the seed faber? */
export const hasFaber = (g) => g.chain >= 2 && Array.isArray(g.seeds) && g.seeds.some((s) => s !== null && typeof s === 'object' && s.name === 'faber');

/** '' when g's currency is as it must be (none, or FABER on version 2 with no other seed writing its keys), else why not. */
export function faberShape(g) {
  if (g.grants !== undefined) return 'a genesis grants nothing: proposals are free while the World is young';
  const seeds = Array.isArray(g.seeds) ? g.seeds : [];
  const f = seeds.find((s) => s !== null && typeof s === 'object' && s.name === 'faber');
  if (f === undefined) return '';
  if (g.chain < 2) return 'the seed faber (the currency) needs chain version 2';
  if (!sameSeed(f, g.chain)) return 'the seed faber is the currency: ' + (g.chain >= 6 ? 'FABER_V6' : g.chain >= 5 ? 'FABER_V5' : 'FABER') + ' of blockchain/src/faber.js';
  if (g.chain >= 5) return ''; // every other seed writes its own keys only (registry.js seedsShape)
  for (const s of seeds) if (s !== f && writesCurrency(s.reach, 'chain')) return 'the seed ' + s.name + ' could write the currency\'s keys (faber/)';
  return '';
}

// ---------------------------------------------------------------- reading

const intOf = (state, k) => { const t = state.get(k); return t === undefined ? 0 : parseCanon(t); };
const recOf = (state, k) => { const t = state.get(k); return t === undefined ? null : parseCanon(t); };

/** The amounts in force: {ceiling, deposit, judgements, seat, start, vote, waitDays, version} (version 0: the first). */
export const amountsOf = (state) => recOf(state, FKEY.amounts) || { ...FIRST, version: 0 };

/** The weight of p in the draw: its deposit less what it asked back, 0 below the smallest deposit, at most the ceiling. */
export function depositWeight(state, p, amounts) {
  const w = intOf(state, FKEY.deposit(p)) - intOf(state, FKEY.out(p));
  return w < amounts.deposit ? 0 : w < amounts.ceiling ? w : amounts.ceiling;
}

/** What the chain holds of $FABER: {created, destroyed, cut, total (created - destroyed - cut), free, locked, deposit}. */
export function supplyOf(state) {
  const t = recOf(state, FKEY.totals) || ZERO_TOTALS;
  return { created: t.created, destroyed: t.destroyed, cut: t.cut, total: t.created - t.destroyed - t.cut, free: t.free, locked: t.locked, deposit: t.deposit, earned: t.earned || 0 };
}

/** The cuts of p's votes: {count, amount, last: {amount, block, proposal, by} | null}. */
export function cutsOf(state, p) {
  const w = recOf(state, FKEY.who(p));
  return { count: w !== null && w.cuts ? w.cuts : 0, amount: w !== null && w.lost ? w.lost : 0, last: w !== null && w.last ? w.last : null };
}

/**
 * What p holds and where it stands: {free, locked, deposit, depositLocked, withdrawing, due, weight,
 * started, earned, judged, freed, toFree, cuts, lost} (toFree: the valid votes still missing to free its
 * starting amount; cuts and lost: its votes cut, and the $FABER they took).
 */
export function balanceOf(state, p) {
  const a = amountsOf(state), w = recOf(state, FKEY.who(p));
  const freed = w !== null && w.freed === true, judged = w === null ? 0 : w.judged;
  return {
    free: intOf(state, FKEY.free(p)), locked: intOf(state, FKEY.locked(p)), deposit: intOf(state, FKEY.deposit(p)),
    depositLocked: intOf(state, FKEY.dlocked(p)), withdrawing: intOf(state, FKEY.out(p)), due: intOf(state, FKEY.due(p)),
    weight: depositWeight(state, p, a), started: w !== null, earned: w === null ? 0 : w.earned, judged, freed,
    toFree: freed || w === null ? 0 : Math.max(0, a.judgements - judged),
    cuts: w !== null && w.cuts ? w.cuts : 0, lost: w !== null && w.lost ? w.lost : 0,
  };
}

// ---------------------------------------------------------------- the narrow door

const ZERO_TOTALS = Object.freeze({ created: 0, cut: 0, deposit: 0, destroyed: 0, earned: 0, free: 0, locked: 0 });

/**
 * The chain's changes of $FABER in one order (or one start of a block): reads the state, keeps its own
 * values, and gives them as writes (writes(): in key order, a whole number 0 written as a deletion).
 * Every method keeps the invariant: what it creates or destroys is counted in ~fabt with what moves.
 */
export class Purse {
  #state; #vals = new Map(); #touched = new Set();
  constructor(state) { this.#state = state; }
  #read(k) {
    if (this.#vals.has(k)) return this.#vals.get(k);
    const t = this.#state.get(k), v = t === undefined ? null : parseCanon(t);
    this.#vals.set(k, v);
    return v;
  }
  #write(k, v) { this.#vals.set(k, v); this.#touched.add(k); }
  /** A participant's whole amount of a kind (FKEY's): 0 when absent. */
  int(k) { const v = this.#read(k); return v === null ? 0 : v; }
  #add(k, n) { if (n !== 0) this.#write(k, this.int(k) + n); }
  #count(change) {
    const t = { ...ZERO_TOTALS, ...(this.#read(FKEY.totals) || {}) };
    for (const k of Object.keys(change)) t[k] += change[k];
    this.#write(FKEY.totals, t);
  }
  /** p's weight now (after this purse's changes). */
  weight(p, amounts) { const w = this.int(FKEY.deposit(p)) - this.int(FKEY.out(p)); return w < amounts.deposit ? 0 : w < amounts.ceiling ? w : amounts.ceiling; }

  /** The starting amount of p, created once a key: locked (free at once when no judgement is asked). false when p had it. */
  start(p, amounts) {
    if (this.#read(FKEY.who(p)) !== null) return false;
    const freed = amounts.judgements === 0, rec = { earned: 0, judged: 0 };
    if (freed) rec.freed = true;
    this.#write(FKEY.who(p), rec);
    if (amounts.start > 0) { this.#add(freed ? FKEY.free(p) : FKEY.locked(p), amounts.start); this.#count({ created: amounts.start, [freed ? 'free' : 'locked']: amounts.start }); }
    return true;
  }
  /** What the World has earned now: the rewards and refunds created less the prices destroyed and the cuts (the top of this file). */
  earned() { const t = this.#read(FKEY.totals); return t === null || t.earned === undefined ? 0 : t.earned; }
  /** What a proposal (or a review) of full price `price` costs now: nothing while what the World has earned is under amounts.young. */
  priceOf(price, amounts) { return this.earned() < amounts.young ? 0 : price; }
  /** n created free for p: a review's price given back, or a cancelled proposal's. */
  refund(p, n) { if (n > 0) { this.#add(FKEY.free(p), n); this.#count({ created: n, earned: n, free: n }); } }
  /**
   * The cut of one wrong vote of p: n of its deposit (what is there, when less; its part asked back
   * included, which shrinks to what is left), from the part that came from the locked amount first, taken
   * out of existence. Counted in p's record (cuts, lost, last: {...last, amount}). Gives the amount taken.
   */
  cut(p, n, last) {
    const dep = this.int(FKEY.deposit(p)), take = n < dep ? n : dep;
    const w = { ...(this.#read(FKEY.who(p)) || { earned: 0, judged: 0 }) };
    w.cuts = (w.cuts || 0) + 1; w.lost = (w.lost || 0) + take; w.last = { ...last, amount: take };
    this.#write(FKEY.who(p), w);
    if (take === 0) return 0;
    const dl = this.int(FKEY.dlocked(p));
    this.#add(FKEY.deposit(p), -take); this.#add(FKEY.dlocked(p), -(take < dl ? take : dl));
    const left = dep - take, out = this.int(FKEY.out(p));
    if (out > left) {
      if (left > 0) this.#write(FKEY.out(p), left);
      else { const due = this.int(FKEY.due(p)); this.#write(FKEY.out(p), 0); this.#write(FKEY.due(p), 0); this.#write(FKEY.payAt(due, p), 0); }
    }
    this.#count({ deposit: -take, cut: take, earned: -take });
    return take;
  }
  /** One valid vote of p found wrong by a review: it no longer counts towards freeing the starting amount (a freed one stays free). */
  uncount(p) {
    const w = this.#read(FKEY.who(p));
    if (w !== null && w.judged > 0) this.#write(FKEY.who(p), { ...w, judged: w.judged - 1 });
  }
  /** The price n, destroyed from p's free amount: false (nothing taken) when p has less. */
  pay(p, n) {
    if (this.int(FKEY.free(p)) < n) return false;
    if (n > 0) { this.#add(FKEY.free(p), -n); this.#count({ destroyed: n, earned: -n, free: -n }); }
    return true;
  }
  /** The reward n of one valid vote of p in a concluded judgement, created free; the vote counted, and the starting amount freed at amounts.judgements. */
  reward(p, n, amounts) {
    if (n > 0) { this.#add(FKEY.free(p), n); this.#count({ created: n, earned: n, free: n }); }
    const w = { ...(this.#read(FKEY.who(p)) || { earned: 0, judged: 0 }) };
    w.earned += n; w.judged += 1;
    if (w.freed !== true && w.judged >= amounts.judgements) {
      w.freed = true;
      const l = this.int(FKEY.locked(p));
      if (l > 0) { this.#add(FKEY.locked(p), -l); this.#add(FKEY.free(p), l); this.#count({ locked: -l, free: l }); }
      this.#add(FKEY.dlocked(p), -this.int(FKEY.dlocked(p))); // the deposit's locked part is free money in deposit now
    }
    this.#write(FKEY.who(p), w);
  }
  /** n of p's free ('free') or locked ('locked') amount into its deposit: false (nothing moved) when p has less. */
  deposit(p, from, n) {
    const k = from === 'locked' ? FKEY.locked(p) : FKEY.free(p);
    if (this.int(k) < n) return false;
    this.#add(k, -n); this.#add(FKEY.deposit(p), n);
    if (from === 'locked') this.#add(FKEY.dlocked(p), n);
    this.#count({ [from === 'locked' ? 'locked' : 'free']: -n, deposit: n });
    return true;
  }
  /** n of p's deposit asked back, paid at the start of block due (the deposit holds it until then). */
  ask(p, n, due) { this.#write(FKEY.out(p), n); this.#write(FKEY.due(p), due); this.#write(FKEY.payAt(due, p), 1); }
  /** p's withdrawal paid back: what is left of it in the deposit, its free part first; what came from the locked amount comes back locked. */
  payBack(p) {
    const out = this.int(FKEY.out(p)), dep = this.int(FKEY.deposit(p)), dl = this.int(FKEY.dlocked(p));
    const pay = out < dep ? out : dep, freePart = dep - dl, pf = pay < freePart ? pay : freePart, pl = pay - pf;
    this.#add(FKEY.deposit(p), -pay); this.#add(FKEY.dlocked(p), -pl);
    this.#add(FKEY.free(p), pf); this.#add(FKEY.locked(p), pl);
    this.#count({ deposit: -pay, free: pf, locked: pl });
    this.#write(FKEY.out(p), 0); this.#write(FKEY.due(p), 0);
    return { paid: pay, free: pf, locked: pl };
  }
  /** The changes as writes, in key order: [[key, text | null], ...]. */
  writes() {
    return [...this.#touched].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map((k) => {
      const v = this.#vals.get(k);
      return [k, v === null || v === 0 ? null : canon(v)];
    });
  }
}

/** The writes of the starting amount of p when its first order enters a block, before that order runs ([] when p had it). */
export function startWrites(state, p) {
  const purse = new Purse(state);
  return purse.start(p, amountsOf(state)) ? purse.writes() : [];
}

/** The writes that pay back, at the start of block h, every withdrawal due at h (and remove the index). */
export function payBackDue(state, h) {
  const purse = new Purse(state), gone = [];
  const prefix = FKEY.payAtOf(h);
  let after = null;
  for (;;) {
    const batch = state.scan(prefix, after, 1024);
    for (const k of batch) { purse.payBack(k.slice(prefix.length)); gone.push([k, null]); }
    if (batch.length < 1024) break;
    after = batch[batch.length - 1];
  }
  if (gone.length === 0) return [];
  return [...purse.writes(), ...gone].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

/** The record of the amounts that come into force: the proposal's, with the next version. */
export const amountsWrite = (state, amounts) => [FKEY.amounts, canon({ ...amounts, version: amountsOf(state).version + 1 })];
