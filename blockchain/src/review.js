// Review, the cut for a wrong vote and planted proposals (blockchain/CONTRACT.md, delivery 6, second half),
// on a chain whose genesis has $FABER (faber.js). Run by chain.js runOrder (the orders review, cancel and the
// votes of reviews and planted judgements) and by rules.js blockStart (what takes effect at the start of a
// block); each order gives {ending, reason, result, writes, fuel} as judge.js's do. Plain ES module, the
// same in Node and in a browser; deterministic, integers only.
//
// A REVIEW. review {program: "thing.<name>"}: any participant asks for a review of a thing in force for
// everyone (not of a rule of all, a seed, the charter or the amounts, which change by a vote of all; not of
// a program of mine, a thing home only or retired: 342). One open review a thing (343); at most REVIEW.per
// open of one participant and REVIEW.open in all (344); no limit over time. A jury is drawn as for a
// proposal (drawByDeposit, the block's seed) among the eligible validators other than the thing's author
// and the one who asks: three when there are three or more, the two when there are two; with fewer the
// review is refused at once and nothing is paid (345). It pays the price of a proposal by the same rule (a
// seat each, nothing while the free $FABER in existence is under `young`), destroyed (336 when short). Its
// record (~prop/<n>, the numbering of proposals) has review: true, the numbers in force with their
// directions, and `judges`: the proposal or review whose judgement stands for the thing (~stand/<id>).
//
// ITS JUDGEMENT. Each juror votes keep, correct (keep with numbers) or retire with `wrong`, the text of what
// is wrong (1 to JUDGE.text). Of three, two that agree on keep or retire decide, in the block where they
// agree (votes later in that block still count); the numbers are the median of the keeping votes (a plain
// keep counts the value in force), of two the one least favourable to the thing's author. Of two, the
// thing changes only if both say so: both retire, or both keep (a number takes the value least favourable
// to the author); one keep and one retire: it stays as it is ("stays": no cut, nothing confirmed, the
// price stays destroyed). A silent juror is replaced as in a judgement (judge.js replace). The jurors earn
// as in a judgement (the reward in force when the review was asked, for each valid vote counted).
//
// ITS EFFECT, at the start of the block after the decision, before that block's orders, the same on every
// node (reviewStart): retired, the thing's version is retired (a call by name, id or name@N is refused
// 217; what was written under it stays; its name may be proposed again by anyone); kept with other
// numbers, they are the thing's numbers from then on (numbers(), node.versions()). If it changed the
// thing, the one who asked gets the price back (created free); if not, the price stays destroyed.
//
// THE CUT. When a review keeps, changes or retires, it judges the votes of the judgement that stands for
// the thing (the first jury, or the last review that kept or changed it): a vote that went the other way
// on keep or retire (approved or kept what the review retires; refused or retired what it keeps; a
// different number is not wrong) takes `cut` of its participant's deposit (Purse.cut: what is there when
// less, the part asked back included), destroyed, and no longer counts towards freeing the starting amount.
// A vote is cut at most once (vote.cut marks it). A weight that falls to 0 leaves the list of validators.
// Then the review stands for the thing (kept or changed), and the thing's first proposal is CONFIRMED
// (~conf): outcome approve when kept, refuse when retired.
//
// PLANTED JUDGEMENTS (judge.js plant() makes them at a draw): a copy of a confirmed proposal waiting for one
// juror. Its vote installs nothing: approve or correct when the outcome is approve, refuse when it is
// refuse, is rewarded and counted as a valid vote; the other side is cut as a wrong vote. Unanswered, it
// ends after a day with no reward and no cut. It is not replaced or cancelled (346). Everything on the
// chain is public: a validator that searches the chain can recognise a copy (its id is in the registry
// already); planting catches a validator that votes without judging, not one that cheats with care.
//
// CANCEL. cancel {proposal}: a proposal of a new thing, or a review, still waiting a day (the chain's) after
// the block that took it may be cancelled by its author (by the one who asked, for a review): the whole
// price comes back (created free), nobody is rewarded, the votes already cast count for nothing, and its
// place is free again (the author's waiting proposals; the thing's open review). A vote of all is not
// cancelled: it ends by itself after three days.

import { ENDING } from './box.js';
import { canon, parseCanon } from './canon.js';
import { JUDGE, REVIEW } from './limits.js';
import { CHAIN_REASON as R, KEY, THING_OWNER, IN_FORCE, RETIRED, parseName, fullName } from './registry.js';
import { JKEY, RKEY, WAITING, CANCELLED, JUDGE_FUEL, eligible, drawFuel, drawSeats, jurySeed, delegateOf, proposalOf, leaveAtZero, vote as voteProposal } from './judge.js';
import { Purse, amountsOf } from './faber.js';

/** A review's outcome when decided, and its states after it took effect; a planted judgement's; a cancelled proposal's. */
export const KEEP = 'keep', RETIRE = 'retire', STAYS = 'stays';
export const DECIDED = 'decided', KEPT = 'kept', CHANGED = 'changed', RETIRED_BY_REVIEW = 'retired';
export const ANSWERED = 'answered', UNANSWERED = 'unanswered';
export { CANCELLED };

const num = (state, key) => { const t = state.get(key); return t === undefined ? 0 : parseCanon(t); };
const sortWrites = (w) => w.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
const refused = (reason, fuel = 0) => ({ ending: ENDING.refused, reason, result: '', writes: [], fuel });
const done = (result, writes, fuel = 0) => ({ ending: ENDING.ok, reason: 0, result: canon(result), writes: sortWrites(writes), fuel });
const count = (key, n) => [key, n === 0 ? null : canon(n)];
const own = (r, k) => r !== null && typeof r === 'object' && Object.prototype.hasOwnProperty.call(r, k);
const asRecord = (list) => { const r = Object.create(null); for (const x of list) r[x.name] = x.value; return r; };
/** Did a vote keep (approve, correct, keep) rather than refuse or retire? */
const keeps = (verdict) => verdict !== 'refuse' && verdict !== 'retire';

// ---------------------------------------------------------------- asking

/** review {program}: a new jury for the thing in force under program ("thing.<name>"). */
export function review(state, registry, o, ctx) {
  const t = parseName(o.program);
  if (t === null || t.owner !== THING_OWNER) return refused(R.notReviewable);
  const named = registry.name(THING_OWNER, t.name);
  const st = named === null ? null : registry.stateOf(THING_OWNER, named.id);
  if (st === null || st.state !== IN_FORCE) return refused(R.notReviewable);
  if (state.get(RKEY.open(t.name)) !== undefined) return refused(R.reviewOpen);
  const mine = num(state, RKEY.per(o.signer)), all = num(state, RKEY.count);
  if (mine >= REVIEW.per || all >= REVIEW.open) return refused(R.tooManyReviews);
  const money = amountsOf(state);
  const el = eligible(state, new Set([o.signer, st.author]), money);
  const fuel = REVIEW.fuel + drawFuel(el.scanned, money);
  if (el.list.length < JUDGE.jury - 1) return refused(R.tooFewToReview, fuel);
  const size = el.list.length >= JUDGE.jury ? JUDGE.jury : JUDGE.jury - 1;
  const purse = new Purse(state), price = purse.priceOf(size * money.seat, money);
  if (!purse.pay(o.signer, price)) return refused(R.noFunds, fuel);
  const writes = purse.writes();
  const stand = num(state, RKEY.stand(named.id)), judged = stand === 0 ? null : proposalOf(state, stand);
  const numbers = judged === null ? [] : judged.numbers.map((d) => ({ favours: d.favours, name: d.name, value: own(st.numbers, d.name) ? st.numbers[d.name] : d.value }));
  const n = num(state, JKEY.proposals) + 1, h = ctx.height;
  const jury = drawSeats(el.list.length > size ? jurySeed(state, ctx, writes) : '', el.list, size, true);
  const rec = {
    author: o.signer, block: h, depends: judged === null ? [] : judged.depends, era: registry.record(THING_OWNER, named.id).era, id: named.id,
    judges: stand, jury: jury.map((v) => ({ drawn: h, validator: v })), name: t.name, numbers,
    origin: judged === null ? 0 : judged.review === true ? judged.origin : stand, price, review: true, reward: money.vote,
    state: WAITING, thingAuthor: st.author,
  };
  for (const v of jury) writes.push([JKEY.waiting(v, n), canon(n)]);
  writes.push([JKEY.proposals, canon(n)], [JKEY.proposal(n), canon(rec)], [RKEY.open(t.name), canon(n)], [RKEY.per(o.signer), canon(mine + 1)], [RKEY.count, canon(all + 1)]);
  return done({ jury, name: fullName(THING_OWNER, t.name), price, proposal: n }, writes, fuel);
}

/** The writes that close a review's place: the thing's open review, the asker's count, the count in all. */
function closeReview(state, rec) {
  return [[RKEY.open(rec.name), null], count(RKEY.per(rec.author), num(state, RKEY.per(rec.author)) - 1), count(RKEY.count, num(state, RKEY.count) - 1)];
}

/** cancel {proposal}: a waiting proposal of a new thing, or a review, a day after its block, by its author: the price back, nothing rewarded. */
export function cancel(state, registry, o, ctx) {
  const rec = proposalOf(state, o.proposal);
  if (rec === null) return refused(R.noProposal);
  if (rec.size !== undefined) return refused(R.notAJury);
  if (rec.planted !== undefined) return refused(R.planted);
  if (rec.state !== WAITING) return refused(R.decided);
  if (o.signer !== rec.author) return refused(R.notAsker);
  if (ctx.height - rec.block < ctx.params.day) return refused(R.tooSoon);
  const purse = new Purse(state), price = rec.price === undefined ? 0 : rec.price;
  purse.refund(rec.author, price);
  const writes = purse.writes();
  for (const s of rec.jury) { const k = JKEY.waiting(s.validator, o.proposal); if (state.get(k) !== undefined) writes.push([k, null]); }
  if (rec.review === true) writes.push(...closeReview(state, rec));
  else writes.push(count(JKEY.pending(rec.author), num(state, JKEY.pending(rec.author)) - 1));
  rec.state = CANCELLED; rec.decided = ctx.height;
  writes.push([JKEY.proposal(o.proposal), canon(rec)]);
  return done({ proposal: o.proposal, refunded: price, state: CANCELLED }, writes, REVIEW.fuel);
}

// ---------------------------------------------------------------- votes

/** A vote order on a chain with $FABER: of a review, of a planted judgement, or of a proposal (judge.js vote). */
export function voteAny(state, registry, o, ctx) {
  if (o.for !== undefined && delegateOf(state, o.signer) !== o.for) return refused(R.votesOnly);
  const rec = proposalOf(state, o.proposal);
  if (rec !== null && rec.size === undefined) {
    if (rec.review === true) return voteReview(state, o, ctx, rec);
    if (o.verdict === 'keep' || o.verdict === 'retire') return refused(R.wrongVerdict);
    if (rec.planted !== undefined) return votePlanted(state, o, ctx, rec);
  }
  return voteProposal(state, registry, o, ctx);
}

/** keep, retire, stays, or null (not yet): of three, two that agree; of two, both (one of each: stays). */
export function reviewDecision(jury) {
  let keep = 0, ret = 0;
  for (const s of jury) if (s.vote !== undefined) { if (keeps(s.vote.verdict)) keep++; else ret++; }
  if (jury.length >= JUDGE.jury) return keep >= 2 ? KEEP : ret >= 2 ? RETIRE : null;
  if (keep + ret < jury.length) return null;
  return keep === jury.length ? KEEP : ret === jury.length ? RETIRE : STAYS;
}

/** The kept value of each number: the median of the keeping votes (keep: the value in force), of an even count the one least favourable to the author. */
export function keptNumbers(rec) {
  const yes = rec.jury.filter((s) => s.vote !== undefined && keeps(s.vote.verdict));
  return rec.numbers.map((d) => {
    const values = yes.map((s) => { const c = (s.vote.numbers || []).find((x) => x.name === d.name); return c === undefined ? d.value : c.value; });
    values.sort((a, b) => (d.favours === 'higher' ? a - b : b - a));
    return { name: d.name, value: values[(values.length - 1) >> 1] };
  });
}

/** The checks every seat's vote passes (and the seat), or a refusal. */
function seatOf(rec, voter, o, h) {
  if (rec.state === CANCELLED || (rec.state !== WAITING && rec.decided !== h)) return { why: R.decided };
  if (voter === rec.author || voter === rec.thingAuthor) return { why: R.ownProposal };
  const seat = rec.jury.find((s) => s.validator === voter);
  if (seat === undefined) return { why: R.notOnJury };
  if (seat.vote !== undefined) return { why: R.votedAlready };
  if (o.verdict === 'correct') for (const c of o.numbers) if (!rec.numbers.some((d) => d.name === c.name)) return { why: R.notDeclared };
  seat.vote = { block: h, verdict: o.verdict };
  if (o.numbers !== undefined) seat.vote.numbers = o.numbers;
  if (o.missing !== undefined) seat.vote.missing = o.missing;
  if (o.wrong !== undefined) seat.vote.wrong = o.wrong;
  if (o.for !== undefined) seat.vote.by = o.signer;
  return { seat };
}

function voteReview(state, o, ctx, rec) {
  const voter = o.for !== undefined ? o.for : o.signer, h = ctx.height;
  if (o.verdict === 'approve' || o.verdict === 'refuse') return refused(R.wrongVerdict);
  const s = seatOf(rec, voter, o, h);
  if (s.why !== undefined) return refused(s.why);
  const writes = [], purse = new Purse(state), A = amountsOf(state);
  const wait = JKEY.waiting(voter, o.proposal);
  if (state.get(wait) !== undefined) writes.push([wait, null]);
  let fuel = 0;
  if (rec.state !== WAITING) purse.reward(voter, rec.reward, A); // decided earlier in this block: it counts
  else {
    const outcome = reviewDecision(rec.jury);
    if (outcome !== null) {
      fuel = JUDGE_FUEL.decide;
      rec.state = DECIDED; rec.outcome = outcome; rec.decided = h; rec.at = h + 1;
      for (const x of rec.jury) if (x.vote !== undefined) purse.reward(x.validator, rec.reward, A); else writes.push([JKEY.waiting(x.validator, o.proposal), null]);
      writes.push([RKEY.due(h + 1, o.proposal), '1']);
    }
  }
  writes.push(...purse.writes(), [JKEY.proposal(o.proposal), canon(rec)]);
  return done({ proposal: o.proposal, state: rec.state }, writes, fuel);
}

function votePlanted(state, o, ctx, rec) {
  const voter = o.for !== undefined ? o.for : o.signer, h = ctx.height, n = o.proposal;
  if (rec.state !== WAITING) return refused(R.decided);
  const s = seatOf(rec, voter, o, h);
  if (s.why !== undefined) return refused(s.why);
  const purse = new Purse(state), A = amountsOf(state), right = (o.verdict === 'refuse' ? 'refuse' : 'approve') === rec.outcome;
  if (right) purse.reward(voter, rec.reward, A);
  else s.seat.vote.cut = purse.cut(voter, A.cut, { block: h, by: n, proposal: n });
  rec.state = ANSWERED; rec.right = right; rec.decided = h;
  const open = parseCanon(state.get(RKEY.plants)).filter((x) => x.n !== n);
  const writes = [[JKEY.waiting(voter, n), null], [RKEY.plants, open.length ? canon(open) : null], ...purse.writes(), [JKEY.proposal(n), canon(rec)]];
  if (!right) writes.push(...leaveAtZero(state, purse, [voter], A));
  return done({ proposal: n, state: ANSWERED }, writes, JUDGE_FUEL.decide);
}

// ---------------------------------------------------------------- the start of a block

/** Records proposal `origin`'s outcome as confirmed by a review (the first REVIEW.confirmed are kept; a later review updates its outcome). */
function confirm(state, origin, outcome, writes) {
  const k = num(state, RKEY.confOf(origin));
  if (k !== 0) { writes.push([RKEY.conf(k), canon({ outcome, proposal: origin })]); return; }
  const n = num(state, RKEY.confs);
  if (n >= REVIEW.confirmed) return;
  writes.push([RKEY.confs, canon(n + 1)], [RKEY.conf(n + 1), canon({ outcome, proposal: origin })], [RKEY.confOf(origin), canon(n + 1)]);
}

/** The writes of review n taking effect at the start of block h: the thing changed or not, the price back or not, the cuts, what it confirms. */
function conclude(state, registry, n, h) {
  const rec = proposalOf(state, n), A = amountsOf(state), purse = new Purse(state);
  const writes = [[RKEY.due(h, n), null], ...closeReview(state, rec)];
  const st = registry.stateOf(THING_OWNER, rec.id);
  const live = st !== null && st.state === IN_FORCE; // still in force (no new version replaced it meanwhile)
  let side = null;
  if (rec.outcome === RETIRE) {
    side = RETIRE; rec.state = RETIRED_BY_REVIEW;
    if (live) writes.push([KEY.state(THING_OWNER, rec.id), canon({ ...st, state: RETIRED })]);
    purse.refund(rec.author, rec.price);
  } else if (rec.outcome === KEEP) {
    side = KEEP;
    rec.approved = keptNumbers(rec);
    const changed = rec.approved.some((x, i) => x.value !== rec.numbers[i].value);
    rec.state = changed ? CHANGED : KEPT;
    if (changed) {
      purse.refund(rec.author, rec.price);
      if (live) writes.push([KEY.state(THING_OWNER, rec.id), canon({ ...st, numbers: asRecord(rec.approved) })]);
    }
    if (live) writes.push([RKEY.stand(rec.id), canon(n)]);
  } else rec.state = STAYS;
  rec.applied = h;
  const cut = [];
  if (side !== null && rec.judges !== 0) {
    const j = proposalOf(state, rec.judges);
    for (const s of j.jury) {
      if (s.vote === undefined || s.vote.cut !== undefined || keeps(s.vote.verdict) === (side === KEEP)) continue;
      s.vote.cut = purse.cut(s.validator, A.cut, { block: h, by: n, proposal: rec.judges });
      purse.uncount(s.validator);
      cut.push(s.validator);
    }
    if (cut.length) writes.push([JKEY.proposal(rec.judges), canon(j)]);
    if (rec.origin !== 0) confirm(state, rec.origin, side === KEEP ? 'approve' : 'refuse', writes);
  }
  rec.cuts = cut.length;
  writes.push(...purse.writes(), ...leaveAtZero(state, purse, cut, A), [JKEY.proposal(n), canon(rec)]);
  return sortWrites(writes);
}

/**
 * The work of review at the start of block h on a chain with $FABER (rules.js blockStart, before the
 * withdrawals due are paid): the reviews decided in block h - 1 take effect, in the order of their
 * numbers; the planted judgements whose day is over end unanswered. Applied to the state (inside the
 * block's journal), as the rest of the start of a block.
 */
export function reviewStart(state, registry, h) {
  const prefix = RKEY.dueOf(h);
  for (;;) {
    const batch = state.scan(prefix, null, 64);
    if (batch.length === 0) break;
    for (const k of batch) state.apply(conclude(state, registry, Number(k.slice(prefix.length)), h));
  }
  const t = state.get(RKEY.plants);
  if (t === undefined) return;
  const open = parseCanon(t), keep = [];
  for (const p of open) {
    if (p.ends > h) { keep.push(p); continue; }
    const rec = proposalOf(state, p.n);
    rec.state = UNANSWERED; rec.decided = h;
    state.apply(sortWrites([[JKEY.waiting(rec.jury[0].validator, p.n), null], [JKEY.proposal(p.n), canon(rec)]]));
  }
  if (keep.length !== open.length) state.apply([[RKEY.plants, keep.length ? canon(keep) : null]]);
}

/** The open review of thing.<name> (its proposal number), or 0. */
export const openReviewOf = (state, name) => num(state, RKEY.open(name));
