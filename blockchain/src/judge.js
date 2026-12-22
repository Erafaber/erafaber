// Proposals and validators (blockchain/CONTRACT.md, delivery 4): the orders by which a participant
// becomes an eligible validator, delegates its votes to a key of its own, proposes a new thing and
// votes on one, and by which a silent seat of a jury is drawn again. Run by chain.js runOrder in
// a block, on the state as it is at that order; each gives {ending, reason, result, writes, fuel}
// (fuel: what the order costs beyond the order's own; writes: in key order, applied by the block
// when it takes the order). Plain ES module, the same in Node and in a browser; deterministic.
//
// THE CHAIN'S RECORDS (under "~", hidden from every program):
//   ~val/<participant>         the height it enrolled at: an eligible validator
//   ~vals                      how many are enrolled (at most JUDGE.validators)
//   ~del/<participant>         the key it delegated its votes to
//   ~dfor/<key>                the participant whose votes that key signs
//   ~prop/<n, 12 digits>       proposal n: {author, block, depends: [{id, name}], era, id, jury:
//                              [{drawn, validator, vote?}], name, numbers: [{favours, name,
//                              value}], state, approved?, decided?}; its program's record is
//                              ~prog/thing/<id> (registry.js), written by its first proposal
//   ~props                     the number of the last proposal
//   ~pend/<participant>        its proposals waiting for their jury (at most JUDGE.pending)
//   ~wait/<validator>/<n>      a seat of proposal n waiting for that validator's vote
//   ~draws                     how many draws used the block's seed
//
// THE DRAW. Who may be drawn: every enrolled participant but the proposal's author (and, for a
// replacement, every one on its jury), each of weight weightOf() (one, until delivery 6 makes it
// the deposit's). When more are eligible than seats are to be filled, the seats are drawn by
// weight, without putting back, from SHA-256 of "erafaber-chain-jury:v1\n" + the block's draw
// (ctx.seed(): the block author's Ed25519 signature of "erafaber-chain-draw:v1\n" + the genesis
// hash + "\n" + the height, node.js) + "\n" + the count of draws (~draws); when no more are eligible
// than seats, all of them sit and nothing is drawn. Nothing the proposer chooses is in the seed: not
// its bytes, its sequence number, nor the block it lands in, whose draw it cannot know before the
// block is made. What the block's author can do is in NOTES.md ("Blockchain: proposals and validators").
//
// $FABER (delivery 6, faber.js), on a chain whose genesis has the currency (ctx.params.faber):
//   - the weight of an enrolled participant is its deposit less what it asked back, capped at the
//     ceiling, and 0 (not eligible) below the smallest deposit (weightOf);
//   - the seats are drawn by drawByDeposit: each participant holds a seat with a chance of exactly k
//     times its weight over the total weight (k seats), so splitting a deposit over many keys gives the
//     same sum of chances (a participant whose weight is a k-th of the total or more sits for certain);
//   - a deposit order puts free or locked $FABER in deposit and enrols the participant once its weight
//     is above 0; enrol {on: true} is refused below the smallest deposit (339); {on: false} leaves the draw
//     with the deposit kept; withdraw asks part of the deposit back (paid after the waiting days);
//   - a proposal pays `seat` for each seat drawn from its author's free amount, destroyed (336 when it
//     cannot); its record keeps the price and the reward of a vote in force when it entered, and the
//     judgement creates that reward, free, for each valid vote counted in it (votes later in the deciding
//     block too), to the participant whose seat it is (never to a delegated key);
//   - (delivery 6, second half) the price is nothing while the free $FABER in existence is under the amount
//     `young`; a validator whose weight falls to 0 (a withdrawal asked, a cut, a smallest deposit raised by
//     a vote) leaves the list of validators (its seats stay); the proposal that puts a thing in force is
//     recorded as the judgement that stands for it (~stand), which a review judges (review.js); and when a
//     jury is drawn and a proposal whose outcome a review confirmed exists, the draw's seed decides, 1 in
//     `plant`, to give one juror a planted judgement as well: a copy of a confirmed proposal (plant()).
//
// THE RECORDS OF REVIEW (review.js writes most of them; here for both):
//   ~stand/<id>                the proposal (or review) whose judgement put thing id in force as it stands
//   ~rev/<name>                the review open on thing.<name>     ~revp/<participant>  its open reviews
//   ~revn                      the reviews open in all             ~revat/<h>/<n>       review n takes effect at h
//   ~conf/<k>                  {outcome, proposal}: the k-th proposal whose outcome a review confirmed
//   ~confs, ~confof/<n>        how many; k of proposal n
//   ~plants                    the planted judgements open [{ends, n}], by n (at most REVIEW.planted)
//   ~revend/<h>/<n>            review n ends at the start of block h unless decided before (REVIEW.days)
//
// IMPROVING WHAT EXISTS (upgrade.js, a chain with $FABER): a proposal of a new version of a thing in force, or of
// a rule's or a seed's view, marked `change` ("same" with cases, "view"), is checked by every node before its jury
// is drawn; its record has change, replaces (the id in force it was checked against), owner "chain" for a rule
// or a seed, and checked (the fuel of each version on each case) for same behaviour.

import { compile, declareReach, ENDING, LIMITS_V2, REASON_V2 } from './box.js';
import { canon, parseCanon } from './canon.js';
import { hash } from './crypto.js';
import { JUDGE, REVIEW } from './limits.js';
import { CHAIN_REASON as R, ERAS, SEED_OWNER, THING_OWNER, HOME_ONLY, isLocalName, namesHidden, parseName, programId, fullName, besideOf } from './registry.js';
import { Purse, FKEY, amountsOf, depositWeight, writesCurrency } from './faber.js';
import { SAME, RESERVED, upgradeCheck, casesWrite, casesOf, replacesOf, placeChange } from './upgrade.js';

/** The fuel of this delivery's work beyond an order's own (chain.js CHAIN holds them too). */
export const JUDGE_FUEL = Object.freeze({
  draw: 1000, // a draw (or the finding that nobody can be drawn): the seed, the jury's records
  drawPer: 16, // and every enrolled participant read for it (65,536 of them: 16.7 ms, 15.9 ns a unit)
  drawPerDeposit: 160, // on a chain with $FABER: its deposit read, and its rank hashed when the seats are drawn
  decide: 1000, // a vote that decides: the jury counted, the thing placed in the registry
});

/** The amounts in force when the order's chain has $FABER, else null (ctx: the block's context, chain.js runOrder). */
export const moneyOf = (state, ctx) => (ctx && ctx.params && ctx.params.faber ? amountsOf(state) : null);

/** The states of a proposal. */
export const WAITING = 'waiting', APPROVED = 'approved', REFUSED = 'refused', VOID = 'void';
/** A proposal or review its author cancelled (review.js cancel): it takes no vote, even in the block of its cancel. */
export const CANCELLED = 'cancelled';
export { HOME_ONLY };

const pad = (n) => { let s = '' + n; while (s.length < 12) s = '0' + s; return s; };
export const JKEY = Object.freeze({
  validator: (pub) => '~val/' + pub,
  validators: '~vals',
  delegate: (pub) => '~del/' + pub,
  delegateOf: (key) => '~dfor/' + key,
  proposal: (n) => '~prop/' + pad(n),
  proposals: '~props',
  pending: (pub) => '~pend/' + pub,
  waiting: (pub, n) => '~wait/' + pub + '/' + pad(n),
  waitingOf: (pub) => '~wait/' + pub + '/',
  draws: '~draws',
});
export const RKEY = Object.freeze({
  stand: (id) => '~stand/' + id,
  open: (name) => '~rev/' + name,
  per: (pub) => '~revp/' + pub,
  count: '~revn',
  due: (h, n) => '~revat/' + pad(h) + '/' + pad(n),
  dueOf: (h) => '~revat/' + pad(h) + '/',
  conf: (k) => '~conf/' + pad(k),
  confs: '~confs',
  confOf: (n) => '~confof/' + pad(n),
  plants: '~plants',
});

/** Thrown when an order needs the block's draw and the block has none (node.js refuses the block). */
export class NoDraw extends Error {
  constructor() { super('the block makes a draw and carries no draw'); }
}

/**
 * The weight of an enrolled participant in the draw: one each on a chain without $FABER; with it
 * (money: the amounts in force), its deposit less what it asked back, capped at the ceiling, 0 below
 * the smallest deposit.
 */
export const weightOf = (state, pub, money = null) => (money === null ? 1 : depositWeight(state, pub, money));

const num = (state, key) => { const t = state.get(key); return t === undefined ? 0 : parseCanon(t); };
const sortWrites = (w) => w.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
const refused = (reason, fuel = 0) => ({ ending: ENDING.refused, reason, result: '', writes: [], fuel });
const done = (result, writes, fuel = 0) => ({ ending: ENDING.ok, reason: 0, result: canon(result), writes: sortWrites(writes), fuel });
const count = (key, n) => [key, n === 0 ? null : canon(n)];

// ---------------------------------------------------------------- the draw

const SPAN = 281474976710656; // 2^48: the first 12 hex digits of a hash, an exact integer
/** A whole number from 0 to total - 1, the same in every engine: the hash of (seed, i, a), refused above the last multiple of total (no bias). */
export function uniform(seed, i, total) {
  const limit = SPAN - (SPAN % total);
  for (let a = 0; ; a++) {
    const v = parseInt(hash(seed + '\n' + i + '\n' + a).slice(0, 12), 16);
    if (v < limit) return v % total;
  }
}

/**
 * k of the candidates [{pub, weight}] (in key order), drawn by weight without putting back from
 * the seed; all of them, in key order, when there are no more than k.
 */
export function drawFrom(seed, candidates, k) {
  if (candidates.length <= k) return candidates.map((c) => c.pub);
  const pool = candidates.slice(), out = [];
  for (let i = 0; i < k; i++) {
    let total = 0;
    for (const c of pool) total += c.weight;
    let x = uniform(seed, i, total), j = 0;
    while (x >= pool[j].weight) { x -= pool[j].weight; j++; }
    out.push(pool[j].pub);
    pool.splice(j, 1);
  }
  return out;
}

/**
 * k of the candidates [{pub, weight}] (in key order), drawn so that each holds a seat with a chance of
 * exactly k * weight / total (a chain with $FABER): all of them, in key order, when there are no more
 * than k. First, while some candidate's k * weight reaches the total weight of those left, it sits for
 * certain (in key order) and k and the total shrink. Then the others are put in an order no one chooses,
 * by SHA-256 of "erafaber-chain-seat:v1\n" + seed + "\n" + key (then the key), and laid end to end, each
 * k * weight long, on a line of k * total; one whole number u from 0 to total - 1 (uniform()) gives the
 * k points u, u + total, ..., and the candidate under each point sits. A candidate shorter than the step
 * holds at most one point, and holds one for exactly k * weight of the total values of u: so the chances
 * of keys add up, and one deposit split over many keys has the same sum of chances (no rounding: u and
 * every length are whole numbers). The order changes with every draw, so where a key sorts gives no one
 * two seats together more often.
 */
export function drawByDeposit(seed, candidates, k, at = null) { // at: u given (tests count the seats of every u)
  if (candidates.length <= k) return candidates.map((c) => c.pub);
  let pool = candidates.slice(), left = k;
  const out = [];
  for (;;) {
    let total = 0;
    for (const c of pool) total += c.weight;
    const sure = new Set(pool.filter((c) => left * c.weight >= total).map((c) => c.pub));
    if (sure.size === 0) break;
    for (const c of pool) if (sure.has(c.pub)) out.push(c.pub);
    left -= sure.size;
    pool = pool.filter((c) => !sure.has(c.pub));
    if (left === 0) return out;
    if (pool.length <= left) { for (const c of pool) out.push(c.pub); return out; }
  }
  let total = 0;
  for (const c of pool) total += c.weight;
  const key = hash('erafaber-chain-seat:v1\n' + seed).slice(0, 32); // 128 bits of the seed: a rank is two blocks of SHA-256
  const ranked = pool.map((c) => ({ c, r: parseInt(hash(key + c.pub).slice(0, 12), 16) })); // 48 bits, an exact integer
  ranked.sort((a, b) => (a.r !== b.r ? a.r - b.r : a.c.pub < b.c.pub ? -1 : 1));
  const u = at === null ? uniform(seed, 'u', total) : at;
  let i = 0, end = left * ranked[0].c.weight;
  for (let j = 0; j < left; j++) {
    const point = u + j * total;
    while (point >= end) { i++; end += left * ranked[i].c.weight; }
    out.push(ranked[i].c.pub);
  }
  return out;
}

/** The seats of a draw: drawByDeposit on a chain with $FABER, else drawFrom (deliveries 4 and 5, unchanged). */
export const drawSeats = (seed, candidates, k, byDeposit) => (byDeposit ? drawByDeposit(seed, candidates, k) : drawFrom(seed, candidates, k));

/** The enrolled participants not in `exclude`, of weight above 0 (money: the amounts in force, or null), in key order; and how many were read. */
export function eligible(state, exclude, money = null) {
  const list = [];
  let after = null, scanned = 0;
  for (;;) {
    const batch = state.scan('~val/', after, 1024);
    for (const k of batch) {
      scanned++;
      const pub = k.slice(5);
      if (exclude.has(pub)) continue;
      const weight = weightOf(state, pub, money);
      if (weight > 0) list.push({ pub, weight });
    }
    if (batch.length < 1024) break;
    after = batch[batch.length - 1];
  }
  return { list, scanned };
}

export const drawFuel = (scanned, money = null) => JUDGE_FUEL.draw + (money === null ? JUDGE_FUEL.drawPer : JUDGE_FUEL.drawPerDeposit) * scanned;

/**
 * The writes that take out of the list of validators those of `pubs` who are enrolled and whose weight
 * (purse.weight: after the purse's changes) is 0 now; their seats stay, and a later deposit enrols them again.
 */
export function leaveAtZero(state, purse, pubs, money) {
  const gone = [...new Set(pubs)].filter((p) => state.get(JKEY.validator(p)) !== undefined && purse.weight(p, money) === 0).sort();
  if (gone.length === 0) return [];
  return [...gone.map((p) => [JKEY.validator(p), null]), count(JKEY.validators, num(state, JKEY.validators) - gone.length)];
}

/** The writes that take out of the list of validators every enrolled participant whose weight is 0 under `amounts` (a vote on the amounts in force). */
export function leaveBelow(state, amounts) {
  const gone = [];
  let after = null;
  for (;;) {
    const batch = state.scan('~val/', after, 1024);
    for (const k of batch) if (depositWeight(state, k.slice(5), amounts) === 0) gone.push(k);
    if (batch.length < 1024) break;
    after = batch[batch.length - 1];
  }
  if (gone.length === 0) return [];
  return [...gone.map((k) => [k, null]), count(JKEY.validators, num(state, JKEY.validators) - gone.length)];
}

/** The seed of the next draw: from the block's draw and the count of draws (written). */
export function jurySeed(state, ctx, writes) {
  const base = ctx === null ? null : ctx.seed();
  if (base === null) throw new NoDraw();
  const n = num(state, JKEY.draws) + 1;
  writes.push([JKEY.draws, canon(n)]);
  return hash('erafaber-chain-jury:v1\n' + base + '\n' + n);
}

// ---------------------------------------------------------------- validators and delegated keys

/** Is `key` a key delegated for votes (it signs only votes for its participant)? */
export const delegateOf = (state, key) => { const t = state.get(JKEY.delegateOf(key)); return t === undefined ? null : parseCanon(t); };

/**
 * enrol {on}: on true, the signer becomes an eligible validator; false, it stops being one (its seats
 * stay). With $FABER, on true needs a deposit of at least the smallest (339): a depositor who wants no
 * seat for a while enrols off and keeps its deposit; a deposit enrols it again.
 */
export function enrol(state, o, ctx) {
  const k = JKEY.validator(o.signer), n = num(state, JKEY.validators), was = state.get(k) !== undefined;
  if (o.on) {
    if (was) return refused(R.enrolled);
    const money = moneyOf(state, ctx);
    if (money !== null && depositWeight(state, o.signer, money) === 0) return refused(R.depositTooSmall);
    if (n >= JUDGE.validators) return refused(R.tooManyValidators);
    return done({ enrolled: true }, [[k, canon(ctx.height)], count(JKEY.validators, n + 1)]);
  }
  if (!was) return refused(R.notEnrolled);
  return done({ enrolled: false }, [[k, null], count(JKEY.validators, n - 1)]);
}

/**
 * delegate {key, consent}: the signer's votes may be signed by `key` (which consented: its
 * signature, checked with the order's, node.js). The signer has at most one; the key is not the
 * signer, not enrolled, has no delegate and is no one else's.
 */
export function delegate(state, o) {
  const A = o.signer, K = o.key;
  if (state.get(JKEY.delegate(A)) !== undefined) return refused(R.hasDelegate);
  if (K === A || state.get(JKEY.validator(K)) !== undefined || state.get(JKEY.delegate(K)) !== undefined || state.get(JKEY.delegateOf(K)) !== undefined) return refused(R.badDelegate);
  return done({ delegate: K }, [[JKEY.delegate(A), canon(K)], [JKEY.delegateOf(K), canon(A)]]);
}

/**
 * deposit {amount, from: "free" | "locked"} (a chain with $FABER): amount of the signer's free or locked
 * $FABER into its deposit (336 when it has less). The signer is enrolled by it once its weight is above 0
 * (325 when the chain holds as many validators as it may).
 */
export function deposit(state, o, ctx) {
  const money = amountsOf(state), purse = new Purse(state);
  if (!purse.deposit(o.signer, o.from, o.amount)) return refused(R.noFunds);
  const writes = purse.writes(), k = JKEY.validator(o.signer);
  let enrolled = state.get(k) !== undefined;
  const weight = purse.weight(o.signer, money);
  if (!enrolled && weight > 0) {
    const n = num(state, JKEY.validators);
    if (n >= JUDGE.validators) return refused(R.tooManyValidators);
    writes.push([k, canon(ctx.height)], count(JKEY.validators, n + 1));
    enrolled = true;
  }
  return done({ deposit: purse.int(FKEY.deposit(o.signer)), enrolled, weight }, writes);
}

/**
 * withdraw {amount} (a chain with $FABER): amount of the signer's deposit asked back, paid at the start
 * of the block waitDays days later (at least the next block): what is left of it then, the part that
 * came from the locked amount locked again. Meanwhile it counts for nothing in the draw and stays in the
 * deposit. Refused: 338 one waits already, 337 more than the deposit.
 */
export function withdraw(state, o, ctx) {
  const money = amountsOf(state), purse = new Purse(state), p = o.signer;
  if (purse.int(FKEY.out(p)) > 0) return refused(R.withdrawing);
  if (o.amount > purse.int(FKEY.deposit(p))) return refused(R.tooMuch);
  const wait = money.waitDays * ctx.params.day, due = ctx.height + (wait < 1 ? 1 : wait);
  purse.ask(p, o.amount, due);
  // a weight of 0 leaves the list of validators (its seats stay; a later deposit enrols it again)
  return done({ amount: o.amount, due, weight: purse.weight(p, money) }, [...purse.writes(), ...leaveAtZero(state, purse, [p], money)]);
}

/** revoke {}: the signer's delegated key signs nothing for it any more (and is a key like any other again). */
export function revoke(state, o) {
  const t = state.get(JKEY.delegate(o.signer));
  if (t === undefined) return refused(R.noDelegate);
  const K = parseCanon(t);
  return done({ withdrawn: K }, [[JKEY.delegate(o.signer), null], [JKEY.delegateOf(K), null]]);
}

// ---------------------------------------------------------------- proposals

/**
 * Does `author` hold the program `full` names: is it in force for everyone (a seed, a thing in
 * force, a program of mine: every one is callable by every participant)? A thing home only, even
 * the author's, is not: a thing approved for everyone could call it for its author only. {id} of
 * the version in force, or null.
 */
export function held(registry, full, author) {
  const n = parseName(full);
  const f = registry.find(full, null, 0, author);
  if (n === null || f.reason !== undefined) return null;
  if (n.owner === THING_OWNER && f.owner !== full) return null; // home only: run as its author's
  return { id: f.id };
}

/** The numbers of a list [{name, value}] as a record {name: value}. */
const asRecord = (list) => { const r = Object.create(null); for (const x of list) r[x.name] = x.value; return r; };

/**
 * propose {name, era, source, reach?, numbers?, depends?}: a new thing, or a new version of the
 * thing "thing.<name>", for a jury. Refused at once for what it breaks (as an install: 302, 306,
 * 114, 216, the box's compile reasons; 307 and 217 as registry.js thingCheck says; 315 a
 * dependency not held; 316 too many waiting). Then the jury: three drawn when three or more are
 * eligible besides the author, the two when there are two, and with fewer the program is placed
 * home only, in force for its author only, with the numbers it declares (it may be proposed again).
 */
export function propose(state, registry, o, ctx) {
  // owner: a thing; or, for a change of the view alone (change "view", size "rule"), a rule of all or a seed of the chain (upgrade.js)
  const owner = o.size === 'rule' ? SEED_OWNER : THING_OWNER;
  if (!registry.eras.includes(o.era)) return refused(R.eraUnknown);
  if (!isLocalName(o.name)) return refused(R.badName);
  if (owner === SEED_OWNER && RESERVED.includes(o.name)) return refused(R.reservedName);
  const d = declareReach(o.reach, o.era);
  if (!d.ok) return refused(REASON_V2.reachInvalid);
  if (namesHidden(d.reach)) return refused(REASON_V2.hiddenKey);
  const money = moneyOf(state, ctx);
  // chain version 5: a program writes only its own keys (declare.js), so never the currency's
  if (registry.notOwn(d.reach)) return refused(registry.notOwn(d.reach));
  if (!registry.meet && money !== null && writesCurrency(d.reach, owner === THING_OWNER ? fullName(THING_OWNER, o.name) : SEED_OWNER)) return refused(R.currencyKeys);
  if (o.source.length > LIMITS_V2.source) return refused(REASON_V2.sourceTooLong);
  const c = compile(o.source, o.era);
  if (!c.ok) return refused(c.reason);
  const beside = registry.beside(o, d.reach, c.program); // its entries' reach and its inbox (chain version 5)
  if (beside.reason !== undefined) return refused(beside.reason);
  const id = programId(o.era, d.reach, o.source, beside);
  // a change is of a program new to the registry (a version put back is a review's)
  const why = o.change !== undefined ? (registry.stateOf(owner, id) !== null ? R.alreadyInstalled : 0) : registry.thingCheck(id, o.name, o.signer);
  if (why) return refused(why);
  const depends = [];
  for (const full of o.depends || []) {
    const h = held(registry, full, o.signer);
    if (h === null) return refused(R.notHeld);
    depends.push({ id: h.id, name: full });
  }
  const waiting = num(state, JKEY.pending(o.signer));
  if (waiting >= JUDGE.pending) return refused(R.tooManyWaiting);
  // same behaviour, or the view alone: checked by every node before any jury (its work paid by the order)
  let up = null;
  if (o.change !== undefined) {
    up = upgradeCheck(registry, owner, o, d.reach, c.program, beside);
    if (up.reason !== undefined) return { ending: ENDING.refused, reason: up.reason, result: up.result, writes: [], fuel: up.fuel, text: up.text };
  }
  const n = num(state, JKEY.proposals) + 1;
  const el = eligible(state, new Set([o.signer]), money);
  const fuel = (up === null ? 0 : up.fuel) + drawFuel(el.scanned, money);
  const numbers = o.numbers || [];
  const size = el.list.length >= JUDGE.jury ? JUDGE.jury : el.list.length === JUDGE.jury - 1 ? JUDGE.jury - 1 : 0;
  if (up !== null && size === 0) return refused(R.tooFewJurors, fuel); // a change is never home only
  const writes = owner === THING_OWNER ? [...registry.thingRecordWrites(id, o.era, d.reach, o.source, beside)] : [...registry.ruleRecordWrites(id, o.era, d.reach, o.source, beside)];
  const rec = { author: o.signer, block: ctx.height, depends, era: o.era, id, jury: [], name: o.name, numbers, state: WAITING };
  if (up !== null) {
    rec.change = o.change; rec.replaces = up.replaces;
    if (owner === SEED_OWNER) rec.owner = SEED_OWNER;
    else if (money !== null) {
      // a thing's numbers stay as they are, and so do their declarations: a later review of this version shows and may correct them (review.js)
      const declared = declaredOf(state, up.replaces);
      if (declared.length) rec.declared = declared;
    }
    if (o.change === SAME) { rec.checked = up.checked; writes.push(casesWrite(n, o.cases, up.results)); }
  }
  if (money !== null) {
    // the price of the seats drawn (nothing while the World is young), destroyed; the judgement pays by the amounts in force now
    const purse = new Purse(state), price = purse.priceOf(size * money.seat, money);
    if (!purse.pay(o.signer, price)) return refused(R.noFunds, fuel);
    writes.push(...purse.writes());
    rec.price = price; rec.reward = money.vote;
  }
  let jury = [], last = n, planted = null, plantFuel = 0;
  if (size > 0) {
    const seed = el.list.length > size ? jurySeed(state, ctx, writes) : null;
    jury = drawSeats(seed === null ? '' : seed, el.list, size, money !== null);
    rec.jury = jury.map((v) => ({ drawn: ctx.height, validator: v }));
    for (const v of jury) writes.push([JKEY.waiting(v, n), canon(n)]);
    writes.push([JKEY.pending(o.signer), canon(waiting + 1)]);
    if (money !== null && money.plant > 0) {
      const p = plant(state, ctx, writes, seed, jury, n, money);
      plantFuel = p.fuel; planted = p.planted;
      if (planted !== null) last = planted.proposal;
    }
  } else {
    rec.state = HOME_ONLY;
    writes.push(...registry.placeThing(id, o.name, o.signer, asRecord(numbers), true));
  }
  writes.push([JKEY.proposal(n), canon(rec)], [JKEY.proposals, canon(last)]);
  const result = { id, jury, name: fullName(owner, o.name), proposal: n, state: rec.state };
  if (planted !== null) result.planted = planted; // the node's read of the seats (seatEvents); the record is on the chain
  return done(result, writes, fuel + plantFuel);
}

/**
 * Planting (a chain with $FABER, `plant` above 0): when a jury is drawn for proposal n and a proposal whose
 * outcome a review confirmed exists (~conf), the chance 1 in amounts.plant, from the draw's seed (or, when
 * every eligible validator sits and nothing was drawn, a seed of its own), gives one of the jurors a
 * planted judgement as well: a copy of a confirmed proposal chosen by the seed, numbered n + 1, waiting for
 * that juror alone, which node.waiting() shows as any proposal. Never to the confirmed proposal's own
 * author; at most REVIEW.planted open at once; it ends after a day unanswered (review.js). {fuel, planted:
 * {proposal, validator} | null}.
 */
function plant(state, ctx, writes, seed, jury, n, money) {
  const confs = num(state, RKEY.confs), t = state.get(RKEY.plants), open = t === undefined ? [] : parseCanon(t);
  if (confs === 0 || open.length >= REVIEW.planted) return { fuel: 0, planted: null };
  const s = seed === null ? jurySeed(state, ctx, writes) : seed;
  if (uniform(s, 'plant', money.plant) !== 0) return { fuel: REVIEW.plantFuel, planted: null };
  const c = parseCanon(state.get(RKEY.conf(uniform(s, 'plant-of', confs) + 1)));
  const orig = proposalOf(state, c.proposal), validator = jury[uniform(s, 'plant-seat', jury.length)];
  if (validator === orig.author) return { fuel: REVIEW.plantFuel, planted: null };
  const m = n + 1, h = ctx.height;
  const rec = {
    author: orig.author, block: h, depends: orig.depends, ends: h + ctx.params.day, era: orig.era, id: orig.id,
    jury: [{ drawn: h, validator }], name: orig.name, numbers: orig.numbers, outcome: c.outcome, planted: c.proposal,
    reward: money.vote, shown: jury.length, state: WAITING,
  };
  writes.push([JKEY.proposal(m), canon(rec)], [JKEY.waiting(validator, m), canon(m)], [RKEY.plants, canon([...open, { ends: rec.ends, n: m }])]);
  return { fuel: REVIEW.plantFuel, planted: { proposal: m, validator } };
}

/** approved, refused, or null (not yet): 2 of 3 as soon as two agree; a jury of two, both approve (one refusal refuses). */
export function decision(jury) {
  let yes = 0, no = 0;
  for (const s of jury) if (s.vote !== undefined) { if (s.vote.verdict === 'refuse') no++; else yes++; }
  const need = (jury.length >> 1) + 1;
  if (jury.length >= JUDGE.jury) return yes >= need ? APPROVED : no >= need ? REFUSED : null;
  return no >= 1 ? REFUSED : yes === jury.length ? APPROVED : null;
}

/**
 * The approved value of each declared number: the median of the approving votes (a plain approve
 * counts the proposed value), sorted from the least favourable to the author; of an even count, the
 * lower middle: so of two approving votes (a jury of two, or 2 of 3 decided at the second approval)
 * the one least favourable to the author. [{name, value}] in the declared order.
 */
export function approvedNumbers(rec) {
  const yes = rec.jury.filter((s) => s.vote !== undefined && s.vote.verdict !== 'refuse');
  return rec.numbers.map((d) => {
    const values = yes.map((s) => { const c = (s.vote.numbers || []).find((x) => x.name === d.name); return c === undefined ? d.value : c.value; });
    values.sort((a, b) => (d.favours === 'higher' ? a - b : b - a)); // least favourable to the author first
    return { name: d.name, value: values[(values.length - 1) >> 1] };
  });
}

/** The proposal n, or null. */
export const proposalOf = (state, n) => { const t = state.get(JKEY.proposal(n)); return t === undefined ? null : parseCanon(t); };

/**
 * The declarations [{favours, name}] of a thing's numbers, from the judgement that stands for its version `id`
 * (~stand: its first jury, the last review that kept or changed it, or the change that put it in force, which
 * carries them on as `declared`); [] when none stands.
 */
export function declaredOf(state, id) {
  const j = proposalOf(state, num(state, RKEY.stand(id)));
  if (j === null) return [];
  return (j.change !== undefined ? j.declared || [] : j.numbers).map((d) => ({ favours: d.favours, name: d.name }));
}

/**
 * vote {proposal, verdict, numbers?, missing?, for?}: one vote of a seat: approve, correct (approve
 * with corrected numbers) or refuse (with what is missing). Signed by the seat's validator, or by its
 * delegated key with for: the validator. Refused: 312 a key that is not for's delegate, 317 no such
 * proposal, 321 decided in an earlier block, 319 by its author, 318 not on its jury, 320 voted
 * already, 322 a number it does not declare. A proposal is decided by the block in which its jury
 * agrees (decision()); a vote later in that same block still counts (so three may approve, and the
 * numbers take the median of three) but cannot change the outcome. The vote that decides places an
 * approved thing in the registry, in force for everyone, with the approved numbers and the reach it
 * declared; a vote of the same block after it places the numbers again, only while that program is
 * still the version in force under its name (a later approval in the block retired it: it stays so).
 */
export function vote(state, registry, o, ctx) {
  const voter = o.for !== undefined ? o.for : o.signer;
  if (o.for !== undefined && delegateOf(state, o.signer) !== o.for) return refused(R.votesOnly);
  const rec = proposalOf(state, o.proposal);
  if (rec === null) return refused(R.noProposal);
  if (rec.size !== undefined) return refused(R.notAJury); // a vote of all (rules.js) takes ballots
  // a vote later in the block of a decision still counts; never one in the block of a cancel
  if (rec.state === CANCELLED || (rec.state !== WAITING && rec.decided !== ctx.height)) return refused(R.decided);
  if (voter === rec.author) return refused(R.ownProposal);
  const seat = rec.jury.find((s) => s.validator === voter);
  if (seat === undefined) return refused(R.notOnJury);
  if (seat.vote !== undefined) return refused(R.votedAlready);
  if (o.verdict === 'correct') for (const c of o.numbers) if (!rec.numbers.some((d) => d.name === c.name)) return refused(R.notDeclared);
  seat.vote = { block: ctx.height, verdict: o.verdict };
  if (o.numbers !== undefined) seat.vote.numbers = o.numbers;
  if (o.missing !== undefined) seat.vote.missing = o.missing;
  if (o.for !== undefined) seat.vote.by = o.signer;
  const writes = [];
  const wait = JKEY.waiting(voter, o.proposal);
  if (state.get(wait) !== undefined) writes.push([wait, null]);
  let fuel = 0;
  // $FABER: the reward of the proposal's record for each valid vote counted in the concluded judgement
  const purse = rec.reward !== undefined ? new Purse(state) : null;
  if (rec.state !== WAITING) {
    // decided earlier in this block: the vote counts, the outcome stays (two agree already)
    // its numbers are placed again only while the program is still the version in force under its
    // name: a later approval of the same name in this block (which retired it) is never undone
    // (a change carries no numbers: nothing to place again)
    if (rec.state === APPROVED && rec.change === undefined && o.verdict !== 'refuse' && registry.inForceAs(rec.id, rec.name)) {
      fuel = JUDGE_FUEL.decide;
      rec.approved = approvedNumbers(rec);
      writes.push(...registry.placeThing(rec.id, rec.name, rec.author, asRecord(rec.approved), false, purse !== null));
    }
    if (purse !== null) purse.reward(voter, rec.reward, amountsOf(state));
  } else {
    const outcome = decision(rec.jury);
    if (outcome !== null) {
      fuel = JUDGE_FUEL.decide;
      rec.state = outcome;
      rec.decided = ctx.height;
      if (purse !== null) { const A = amountsOf(state); for (const s of rec.jury) if (s.vote !== undefined) purse.reward(s.validator, rec.reward, A); }
      for (const s of rec.jury) if (s.vote === undefined) writes.push([JKEY.waiting(s.validator, o.proposal), null]);
      writes.push(count(JKEY.pending(rec.author), num(state, JKEY.pending(rec.author)) - 1));
      if (outcome === APPROVED) {
        rec.approved = approvedNumbers(rec);
        if (rec.change !== undefined) {
          // same behaviour or the view alone: void if the version it was checked against is no longer the one in force
          const w = placeChange(registry, rec, o.proposal);
          if (w === null) rec.state = VOID; else writes.push(...w);
        } else if (registry.thingCheck(rec.id, rec.name, rec.author) !== 0) rec.state = VOID; // the same program placed meanwhile by another proposal, or retired: nothing to place
        else {
          writes.push(...registry.placeThing(rec.id, rec.name, rec.author, asRecord(rec.approved), false, purse !== null));
          // $FABER: this judgement stands for the thing in force, until a review keeps or changes it (review.js)
          if (purse !== null) writes.push([RKEY.stand(rec.id), canon(o.proposal)]);
        }
      }
    }
  }
  if (purse !== null) writes.push(...purse.writes());
  writes.push([JKEY.proposal(o.proposal), canon(rec)]);
  return done({ proposal: o.proposal, state: rec.state }, writes, fuel);
}

/**
 * replace {proposal}: every seat that has not voted and was drawn a day (JUDGE.day blocks) ago or
 * more is drawn again, among the eligible who are neither the author nor on the jury, as far as
 * there are such; by anyone. Refused: 317, 321, 323 no seat has waited a day, 324 nobody else.
 */
export function replace(state, registry, o, ctx) {
  const rec = proposalOf(state, o.proposal);
  if (rec === null) return refused(R.noProposal);
  if (rec.size !== undefined) return refused(R.notAJury); // a vote of all has no jury
  if (rec.planted !== undefined) return refused(R.planted); // one seat, ending by itself after a day
  if (rec.state !== WAITING) return refused(R.decided);
  // the day: the genesis's on a chain of version 2 (chain.js chainParams), JUDGE.day on version 1
  const day = ctx.params ? ctx.params.day : JUDGE.day;
  const due = rec.jury.filter((s) => s.vote === undefined && ctx.height - s.drawn >= day);
  if (due.length === 0) return refused(R.notADay);
  const money = moneyOf(state, ctx);
  // a review's jury draws neither the one who asked nor the thing's author
  const el = eligible(state, new Set([rec.author, ...rec.jury.map((s) => s.validator), ...(rec.thingAuthor === undefined ? [] : [rec.thingAuthor])]), money);
  const fuel = drawFuel(el.scanned, money);
  if (el.list.length === 0) return refused(R.nobodyElse, fuel);
  const k = due.length < el.list.length ? due.length : el.list.length;
  const writes = [];
  const picks = drawSeats(el.list.length > k ? jurySeed(state, ctx, writes) : '', el.list, k, money !== null);
  const replaced = [];
  for (let i = 0; i < picks.length; i++) {
    const s = due[i];
    writes.push([JKEY.waiting(s.validator, o.proposal), null], [JKEY.waiting(picks[i], o.proposal), canon(o.proposal)]);
    replaced.push({ now: picks[i], was: s.validator });
    s.validator = picks[i];
    s.drawn = ctx.height;
  }
  writes.push([JKEY.proposal(o.proposal), canon(rec)]);
  return done({ proposal: o.proposal, replaced }, writes, fuel);
}

// ---------------------------------------------------------------- what a validator reads

/**
 * The proposals waiting for the vote of `pub`, or of the participant whose delegated key `pub`
 * is: [{proposal, for, author, name, id, era, source, reach, entries?, inbox?, numbers, depends: [{name, id, source}],
 * drawn, jury}] (drawn: the block of the draw of this seat; jury: the number of seats). A review's
 * seat has review: true besides (its numbers: those in force, with their directions; author: the one who
 * asked); a planted judgement has exactly the shape of a proposal (its jury: the seats of the draw that
 * planted it).
 */
export function waitingFor(state, registry, pub) {
  const who = delegateOf(state, pub) || pub;
  const out = [];
  let after = null;
  for (;;) {
    const batch = state.scan(JKEY.waitingOf(who), after, 1024);
    for (const k of batch) {
      const n = parseCanon(state.get(k)), rec = proposalOf(state, n);
      const owner = rec.owner === undefined ? THING_OWNER : rec.owner; // "chain": a rule's or a seed's view (upgrade.js)
      const prog = registry.record(owner, rec.id);
      const seat = rec.jury.find((s) => s.validator === who);
      const w = {
        proposal: n, for: who, author: rec.author, name: fullName(owner, rec.name), id: rec.id, era: rec.era,
        source: prog.source, reach: prog.reach, ...besideOf(prog), numbers: rec.numbers,
        depends: rec.depends.map((x) => { const p = parseName(x.name); const r = registry.record(p.owner, x.id); return { name: x.name, id: x.id, source: r === null ? null : r.source }; }),
        drawn: seat.drawn, jury: rec.shown === undefined ? rec.jury.length : rec.shown,
      };
      if (rec.review === true) w.review = true;
      // a change: its kind, the version it would replace with its source, and for same behaviour the cases with both versions' results and fuel
      if (rec.change !== undefined) {
        w.change = rec.change;
        w.replaces = replacesOf(registry, owner, rec.name, rec.replaces);
        if (rec.change === SAME) w.cases = casesOf(state, n, rec);
      }
      out.push(w);
    }
    if (batch.length < 1024) break;
    after = batch[batch.length - 1];
  }
  return out;
}

/**
 * The numbers of the proposals `author` made, from the first: proposals are numbered 1, 2, ... in
 * the order the blocks take them (a proposal refused at once takes no number). Reads every proposal
 * record (a read of the node, never in a block).
 */
export function proposalsOf(state, author) {
  const out = [];
  let after = null;
  for (;;) {
    const batch = state.scan('~prop/', after, 1024);
    for (const k of batch) { const r = parseCanon(state.get(k)); if (r.author === author && r.planted === undefined) out.push(Number(k.slice(6))); } // a planted copy is no one's proposal
    if (batch.length < 1024) break;
    after = batch[batch.length - 1];
  }
  return out;
}

/** How many seats of proposals wait for pub's vote now. */
export function seatsWaiting(state, pub) {
  let n = 0, after = null;
  for (;;) {
    const batch = state.scan(JKEY.waitingOf(pub), after, 1024);
    n += batch.length;
    if (batch.length < 1024) break;
    after = batch[batch.length - 1];
  }
  return n;
}

/**
 * What an order taken in a block (o, and r: chain.js runOrder's answer) tells of the participants'
 * seats (node.js participation): [[pub,
 * 'drawn' | 'voted' | 'replaced'], ...]. A participant is drawn when a proposal or a replacement
 * seats it (a jury of two included), votes when a vote for it ends ok, is replaced when a replacement
 * takes its silent seat. Read from the order and its run's result, so every node that ran the block
 * finds the same; nothing of it is in the state (a later delivery may keep it there).
 */
export function seatEvents(o, r) {
  if (r.receipt.ending !== ENDING.ok) return [];
  if (o.kind === 'vote') return [[o.for !== undefined ? o.for : o.signer, 'voted']];
  if (o.kind === 'review') return parseCanon(r.result).jury.map((v) => [v, 'drawn']);
  if ((o.kind !== 'propose' && o.kind !== 'replace') || (o.size !== undefined && o.change !== 'view')) return []; // a vote of all has no seats (a rule's view has a jury)
  const res = parseCanon(r.result);
  if (o.kind === 'propose') return [...res.jury.map((v) => [v, 'drawn']), ...(res.planted ? [[res.planted.validator, 'drawn']] : [])];
  const out = [];
  for (const x of res.replaced) out.push([x.was, 'replaced'], [x.now, 'drawn']);
  return out;
}

export { SEED_OWNER };
