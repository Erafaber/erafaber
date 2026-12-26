// A rule of all (blockchain/CONTRACT.md, delivery 5): chain version 2. Who is active, the vote of
// the active participants on a rule or on the charter, the delay before it comes into force, and the
// rules that run by themselves at the start of every block. Run by chain.js runOrder (the orders) and
// by node.js (the start of every block), on the state as it is; each order gives {ending, reason,
// result, writes, fuel} as judge.js's do. Plain ES module, the same in Node and in a browser;
// deterministic. Nothing here runs on a chain of version 1 (deliveries 3 and 4).
//
// TIME. Every length is a number of days of the chain's genesis (`day` blocks, chain.js chainParams):
// the active window W = RULES.activeDays days, a vote V = RULES.voteDays days, the delay D =
// RULES.delayDays days.
//
// ACTIVE. A participant is active at block h when one of its orders is in one of the W blocks before
// h (h - W to h - 1), whatever its receipt; an order signed by a delegated key counts for the
// participant whose key it is, never for the key. So the set and the count of block h are fixed at its
// start: an order of block h counts from block h + 1.
//
// THE CHAIN'S RECORDS (under "~", hidden from every program):
//   ~act/<participant>     {last, before?, in}: the last block holding one of its orders, the one before
//                          it, and the open votes whose electorate it is in (kept up as below)
//   ~actb/<h, 12 digits>/<participant>   "1": h is its last block (one key a participant)
//   ~actn                  how many ~actb keys there are: after the start of block h, the count of the
//                          participants active at h
//   ~open                  the open votes [{n, name, block, ends, at?, every?}], by n (at most RULES.open):
//                          from the proposal until refused or in force; at: the block it comes into force
//   ~ovote/<name>          n: the vote open on that name ("charter" for the charter)
//   ~opend/<participant>   how many open votes it proposed
//   ~ball/<n, 12 digits>/<participant>   its ballot {block, choice, by?}
//   ~every                 the names of the rules in force that run at every block, sorted
//   ~charter               {text, version}: the charter in force (block 0: the genesis's)
//   ~ptext/<n, 12 digits>  the text of charter proposal n
//   ~prop/<n>              (judge.js) a vote of all: {author, block, electorate, ends, name, no, size,
//                          state, yes, decided?, at?} and, for a rule, {depends, era, every?, id,
//                          replaces}; size "rule" or "charter" (a jury's proposal has no size)
// What it costs in state: one record of a few hundred characters and one key a participant that was
// ever active (the record names at most RULES.open votes); an order's own work on them is two to four
// keys, done once a participant a block. The start of a block deletes the ~actb keys of the block that
// leaves the window (at most the participants of one block) and reads at most RULES.open votes: no
// work grows with the length of the chain.
//
// THE ELECTORATE of a vote is the set of participants active at the block that holds its proposal,
// fixed there; its count is the proposal's `electorate`. Who is in it is known without a list: when
// a participant's first order of block h is taken, its record still says when it was last active
// before h, so for every open vote it decides, once, whether it was active at that vote's block, and
// keeps the votes it is in (`in`); a vote of block h itself is read from `before`.

//
// $FABER (delivery 6, faber.js), on a chain whose genesis has the currency (params.faber): a proposal of a
// vote of all costs the price of a jury of three (amounts.seat * JUDGE.jury), destroyed from its author's
// free amount (336), and its ballots earn nothing; a third kind of vote of all, {size: "amounts",
// amounts}, replaces the amounts in force (~amounts) at its block like a rule; the names faber and
// amounts are the chain's (334); a rule whose write reach could reach the currency's keys is refused
// (335); and the start of a block pays back the withdrawals due at it (faber.js payBackDue), after the
// votes and before the rules that run by themselves. Delivery 6, second half: the price is nothing while
// the free $FABER in existence is under `young`; amounts that come into force take out of the list of
// validators those whose weight they make 0; the start of a block applies first the reviews decided in
// the block before and ends the planted judgements whose day is over (review.js reviewStart).

import { compile, declareReach, run, ENDING, LIMITS_V2, REASON_V2 } from './box.js';
import { canon, parseCanon } from './canon.js';
import { JUDGE, RULES } from './limits.js';
import { CHAIN_REASON as R, ERAS, HIDDEN, SEED_OWNER, isLocalName, namesHidden, programId, fullName, parseName, besideOf } from './registry.js';
import { JKEY, VOID, delegateOf, held, proposalOf, leaveBelow } from './judge.js';
import { Purse, amountsOf, amountsWrite, payBackDue, writesCurrency } from './faber.js';
import { reviewStart } from './review.js';
import { hostOf, collect, applyWaiting, startMeeting } from './messages.js';
import { Meter } from './groups.js';
import { SAME, upgradeCheck, casesWrite, casesOf } from './upgrade.js';
// Improving what exists (upgrade.js, a chain with $FABER): a proposal of a new version of a rule (a seed too) marked
// change "same", with cases, is checked by every node when it is proposed, before its vote; it keeps whether the rule
// runs at every block, and is void at its block if the version it was checked against is no longer the one in
// force. On a chain with $FABER a rule placed by a vote keeps its proposer, and the name its inventor.

/**
 * The states of a vote of all; and VOID (judge.js): approved, but at its block the registry no longer
 * takes the program under that name (ruleCheck): nothing is placed. Proposals are refused 307 so that
 * this does not happen; the state is there so that activation can never throw and halt the chain.
 */
export const OPEN = 'open', APPROVED = 'approved', REFUSED = 'refused', IN_FORCE = 'in force';
export { VOID };
/** The name of the charter's vote, and of the charter as readers see it (chain.charter). */
export const CHARTER = 'charter';
/** On a chain with $FABER: the name of a vote on the amounts (chain.amounts), and the currency's name. */
export const AMOUNTS = 'amounts', FABER_SEED = 'faber';

const pad = (n) => { let s = '' + n; while (s.length < 12) s = '0' + s; return s; };
export const AKEY = Object.freeze({
  act: (pub) => '~act/' + pub,
  block: (h, pub) => '~actb/' + pad(h) + '/' + pub,
  blockOf: (h) => '~actb/' + pad(h) + '/',
  blocks: '~actb/',
  count: '~actn',
  open: '~open',
  vote: (name) => '~ovote/' + name,
  author: (pub) => '~opend/' + pub,
  ballot: (n, pub) => '~ball/' + pad(n) + '/' + pub,
  every: '~every',
  charter: '~charter',
  text: (n) => '~ptext/' + pad(n),
});

const num = (state, key) => { const t = state.get(key); return t === undefined ? 0 : parseCanon(t); };
const read = (state, key, none) => { const t = state.get(key); return t === undefined ? none : parseCanon(t); };
const sortWrites = (w) => w.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
const refused = (reason) => ({ ending: ENDING.refused, reason, result: '', writes: [], fuel: 0 });
const done = (result, writes, fuel) => ({ ending: ENDING.ok, reason: 0, result: canon(result), writes: sortWrites(writes), fuel });
const count = (key, n) => [key, n === 0 ? null : canon(n)];
const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export const actOf = (state, pub) => read(state, AKEY.act(pub), null);
export const openOf = (state) => read(state, AKEY.open, []);
export const everyOf = (state) => read(state, AKEY.every, []);
const writeOpen = (list) => [AKEY.open, list.length ? canon(list) : null];

// ---------------------------------------------------------------- who is active

/**
 * Was the participant of record `rec` active at block h (an order in h - W .. h - 1)? The record must
 * still know: rec.last <= h. No record: never active.
 */
function knewActive(rec, h, W) {
  if (rec === null) return false;
  const a = rec.last < h ? rec.last : rec.before; // its last block before h
  return a !== undefined && a >= h - W;
}

/** Is the participant of record `rec` in the electorate of the open vote {n, block}? */
export function inElectorate(rec, vote, W) {
  if (rec === null) return false;
  if (vote.block < rec.last) return rec.in.includes(vote.n);
  return knewActive(rec, vote.block, W);
}

/** Is `pub` active at block h (the block being run: its earlier orders in h do not count)? */
export const activeAt = (state, pub, h, W) => knewActive(actOf(state, pub), h, W);

/** The participant an order counts for: the signer, or the participant whose delegated key signed it. */
export const actorOf = (state, o) => delegateOf(state, o.signer) || o.signer;

/**
 * The writes that record an order of block h (whatever its receipt) as its participant's activity: once a
 * participant a block (its first order of the block); the open votes it is in are decided here, from
 * the record as it was before.
 */
export function activityWrites(state, o, h, W) {
  const who = actorOf(state, o);
  const rec = actOf(state, who);
  if (rec !== null && rec.last >= h) return [];
  const inList = [];
  for (const v of openOf(state)) {
    if (rec !== null && v.block < rec.last) { if (rec.in.includes(v.n)) inList.push(v.n); } else if (knewActive(rec, v.block, W)) inList.push(v.n);
  }
  const next = { in: inList, last: h };
  if (rec !== null) next.before = rec.last;
  const writes = [[AKEY.act(who), canon(next)], [AKEY.block(h, who), '1']];
  // its key of the block it was last active in is there while that block is in the window
  if (rec !== null && rec.last >= h - W) writes.push([AKEY.block(rec.last, who), null]);
  else writes.push([AKEY.count, canon(num(state, AKEY.count) + 1)]);
  return writes;
}

// ---------------------------------------------------------------- proposals of a rule or of the charter

/**
 * propose {size: "rule", name, era, source, reach?, every?, depends?} or {size: "charter", text}: a vote
 * of all, by an active participant (326). A rule is "chain.<name>": a new one or a new version of one in
 * force, a seed included ("charter" is not a rule's name: 334). Refused at once for what it breaks (as
 * a proposal of a thing: 302, 306, 114, 216, the box's compile reasons, 307 and 217, 315), when a vote on
 * the name is open (327), when its author has RULES.openPer open (328), RULES.open are open (329), or it
 * runs at every block and RULES.every such rules are in force or proposed on other names (330). The
 * electorate is ctx.active, the count of the participants active at this block (node.js); the vote ends
 * at block + V.
 */
export function proposeAll(state, registry, o, ctx) {
  const P = ctx.params, h = ctx.height;
  if (!activeAt(state, o.signer, h, P.window)) return refused(R.notActive);
  let name, id = null, depends = [], replaces = null, every = false, beside = null;
  const writes = [];
  let fuel = RULES.proposeFuel;
  if (o.size === 'rule') {
    if (!registry.eras.includes(o.era)) return refused(R.eraUnknown);
    if (!isLocalName(o.name)) return refused(R.badName);
    if (o.name === CHARTER || (P.faber && (o.name === AMOUNTS || o.name === FABER_SEED))) return refused(R.reservedName);
    const d = declareReach(o.reach, o.era);
    if (!d.ok) return refused(REASON_V2.reachInvalid);
    if (namesHidden(d.reach)) return refused(REASON_V2.hiddenKey);
    if (registry.notOwn(d.reach)) return refused(registry.notOwn(d.reach)); // chain version 5: it writes only its own keys
    if (!registry.meet && P.faber && writesCurrency(d.reach, SEED_OWNER)) return refused(R.currencyKeys);
    if (o.source.length > LIMITS_V2.source) return refused(REASON_V2.sourceTooLong);
    const c = compile(o.source, o.era);
    if (!c.ok) return refused(c.reason);
    beside = registry.beside(o, d.reach, c.program);
    if (beside.reason !== undefined) return refused(beside.reason);
    // chain version 7: a name has copies for ever or never (its next version, and the version in force when this one comes
    // into force is the one of now or one that said the same: one vote a name). A change says it with the reach (353)
    const has = registry.copies ? registry.hasCopies(o.name) : null;
    if (o.change === undefined && has !== null && has !== (beside.copies === true)) return refused(R.copiesDiffer);
    id = programId(o.era, d.reach, o.source, beside);
    // a change (same behaviour) is of a program new to the registry
    const why = o.change !== undefined ? (registry.stateOf(SEED_OWNER, id) !== null ? R.alreadyInstalled : 0) : registry.ruleCheck(id, o.name);
    if (why) return refused(why);
    // one name a program, also while votes are open or approved and waiting (at most RULES.open reads):
    // two names of one id would both come into force, and replacing one would retire the other's id
    for (const v of openOf(state)) {
      const p = proposalOf(state, v.n);
      if (p !== null && p.size === 'rule' && p.id === id && v.name !== o.name) return refused(R.alreadyInstalled);
    }
    for (const full of o.depends || []) {
      const x = held(registry, full, o.signer);
      if (x === null) return refused(R.notHeld);
      depends.push({ id: x.id, name: full });
    }
    name = o.name;
    const named = registry.name(SEED_OWNER, name);
    replaces = named === null ? null : named.id;
    // same behaviour: it runs at every block exactly when the version in force does
    every = o.change !== undefined ? named !== null && (registry.stateOf(SEED_OWNER, named.id) || {}).every === true : o.every === true;
    writes.push(...registry.ruleRecordWrites(id, o.era, d.reach, o.source, beside));
  } else name = o.size === AMOUNTS ? AMOUNTS : CHARTER;
  if (state.get(AKEY.vote(name)) !== undefined) return refused(R.voteOpen);
  const mine = num(state, AKEY.author(o.signer));
  if (mine >= RULES.openPer) return refused(R.tooManyOpenOfAuthor);
  const open = openOf(state);
  if (open.length >= RULES.open) return refused(R.tooManyOpen);
  if (every) {
    const slots = new Set(everyOf(state));
    for (const v of open) if (v.every) slots.add(v.name);
    if (!slots.has(name) && slots.size >= RULES.every) return refused(R.tooManyEvery);
  }
  const n = num(state, JKEY.proposals) + 1, ends = h + P.vote;
  // same behaviour: the cases run on both versions by every node, the last check before the price (its work paid by the order)
  let up = null;
  if (o.size === 'rule' && o.change !== undefined) {
    up = upgradeCheck(registry, SEED_OWNER, o, declareReach(o.reach, o.era).reach, compile(o.source, o.era).program, beside);
    if (up.reason !== undefined) return { ending: ENDING.refused, reason: up.reason, result: up.result, writes: [], fuel: fuel + up.fuel, text: up.text };
    fuel += up.fuel;
    writes.push(casesWrite(n, o.cases, up.results));
  }
  const rec = { author: o.signer, block: h, electorate: ctx.active, ends, name, no: 0, size: o.size, state: OPEN, yes: 0 };
  if (up !== null) { rec.change = SAME; rec.checked = up.checked; }
  if (P.faber) {
    // the price of a jury of three (nothing while the World is young), destroyed; the ballots earn nothing
    const purse = new Purse(state), A = amountsOf(state), price = purse.priceOf(A.seat * JUDGE.jury, A);
    if (!purse.pay(o.signer, price)) return { ...refused(R.noFunds), fuel };
    writes.push(...purse.writes());
    rec.price = price;
  }
  if (o.size === 'rule') { rec.depends = depends; rec.era = o.era; rec.id = id; rec.replaces = replaces; if (every) rec.every = true; }
  else if (o.size === AMOUNTS) rec.amounts = o.amounts;
  else writes.push([AKEY.text(n), canon(o.text)]);
  const entry = { block: h, ends, n, name };
  if (every) entry.every = true;
  writes.push(
    [JKEY.proposals, canon(n)], [JKEY.proposal(n), canon(rec)], [AKEY.vote(name), canon(n)],
    [AKEY.author(o.signer), canon(mine + 1)], writeOpen([...open, entry]),
  );
  return done({ ends, electorate: ctx.active, name: fullName(SEED_OWNER, name), proposal: n, size: o.size }, writes, fuel);
}

/**
 * ballot {proposal, choice: "yes" | "no", for?}: one ballot of a participant of the electorate, final.
 * Signed by it, or by its delegated key with for: it (312 otherwise). Refused: 317 no such proposal, 331 a
 * proposal of a jury, 321 after the end (a later block than the one that approved it, or once the vote
 * ended), 333 outside the electorate, 320 a second ballot. The vote is approved by the ballot that makes
 * yes more than 2/3 of the electorate (exactly 2/3 is not enough); ballots later in that block count
 * and change nothing. It comes into force at that block + D (node.js, at the start of that block).
 */
export function ballot(state, registry, o, ctx) {
  const voter = o.for !== undefined ? o.for : o.signer, h = ctx.height, P = ctx.params;
  if (o.for !== undefined && delegateOf(state, o.signer) !== o.for) return refused(R.votesOnly);
  const rec = proposalOf(state, o.proposal);
  if (rec === null) return refused(R.noProposal);
  if (rec.size === undefined) return refused(R.notAVoteOfAll);
  if (rec.state !== OPEN && !(rec.state === APPROVED && rec.decided === h)) return refused(R.decided);
  if (!inElectorate(actOf(state, voter), { n: o.proposal, block: rec.block }, P.window)) return refused(R.notInElectorate);
  const key = AKEY.ballot(o.proposal, voter);
  if (state.get(key) !== undefined) return refused(R.votedAlready);
  const b = { block: h, choice: o.choice };
  if (o.for !== undefined) b.by = o.signer;
  if (o.choice === 'yes') rec.yes++; else rec.no++;
  const writes = [[key, canon(b)]];
  let fuel = 0;
  if (rec.state === OPEN && rec.yes * 3 > rec.electorate * 2) {
    fuel = RULES.decideFuel;
    rec.state = APPROVED; rec.decided = h; rec.at = h + P.delay;
    writes.push(writeOpen(openOf(state).map((v) => (v.n === o.proposal ? { ...v, at: rec.at } : v))));
  }
  writes.push([JKEY.proposal(o.proposal), canon(rec)]);
  return done({ no: rec.no, proposal: o.proposal, state: rec.state, yes: rec.yes }, writes, fuel);
}

// ---------------------------------------------------------------- the start of a block

/**
 * What the chain does at the start of block h, before its orders, on a chain of version 2: the
 * participants whose last block leaves the window stop being active; the votes whose time is over end
 * refused; the approved votes whose block has come are placed in force (the version they replace
 * retired; the charter replaced); then the rules in force that run by themselves are called, by name,
 * each within RULES.share of fuel, signer() and caller() "chain", entry main, input {height: h}: a run
 * that does not end ok changes nothing. Applies its writes to the state (inside the block's journal);
 * gives {active: the count of the participants active at h, ran: [{name, ending, reason, fuel, digest}], mail: {runs,
 * lost, outbox}} (chain version 5: the waiting messages, applied between the chain's own work and those rules, and what
 * they and the rules sent: messages.js). Chain version 6: `mail` also has the asks decided (`answers`), and `meter` what each
 * group of programs has left of its budget for the block's orders; a rule whose group has too little left misses its turn (377).
 * seed(): chain version 8, the block's draw (messages.js startMeeting).
 */
export function blockStart(state, registry, params, h, seed = null) {
  const W = params.window;
  if (registry.copies) registry.risen.clear(); // the rules this block's start puts in force (registry.js)
  // the block that leaves the window
  const gone = h - W - 1;
  if (gone >= 1) {
    const prefix = AKEY.blockOf(gone);
    let n = 0;
    for (;;) {
      const batch = state.scan(prefix, null, 1024);
      if (batch.length === 0) break;
      state.apply(batch.map((k) => [k, null]));
      n += batch.length;
    }
    if (n) state.apply([count(AKEY.count, num(state, AKEY.count) - n)]);
  }
  // votes that end, rules that come into force
  const open = openOf(state);
  if (open.length) {
    const keep = [];
    for (const v of open) {
      const ended = v.at === undefined && v.ends <= h, due = v.at !== undefined && v.at <= h;
      if (!ended && !due) { keep.push(v); continue; }
      const rec = proposalOf(state, v.n), writes = [];
      if (ended) { rec.state = REFUSED; rec.decided = h; } else {
        rec.state = IN_FORCE;
        if (rec.size === CHARTER) {
          const was = read(state, AKEY.charter, null);
          writes.push([AKEY.charter, canon({ text: read(state, AKEY.text(v.n), ''), version: was === null ? 1 : was.version + 1 })]);
        } else if (rec.size === AMOUNTS) {
          // and every validator whose weight the new smallest deposit makes 0 leaves the list (its seats stay)
          writes.push(amountsWrite(state, rec.amounts), ...leaveBelow(state, rec.amounts));
        } else if (registry.ruleCheck(rec.id, rec.name) !== 0 || (rec.change !== undefined && ((registry.name(SEED_OWNER, rec.name) || {}).id !== rec.replaces || registry.stateOf(SEED_OWNER, rec.id) !== null))) {
          // the program is meanwhile under another name, in force, or retired: nothing to place (never a throw); a
          // same-behaviour version, also when the version it was checked against is no longer the one in force
          rec.state = VOID;
        } else {
          writes.push(...registry.placeRule(rec.id, rec.name, rec.every === true, params.faber ? rec.author : null));
          if (registry.copies) registry.risen.add(rec.name);
          const ev = everyOf(state).filter((x) => x !== rec.name);
          if (rec.every === true) ev.push(rec.name);
          ev.sort(byName);
          writes.push([AKEY.every, ev.length ? canon(ev) : null]);
        }
      }
      writes.push([JKEY.proposal(v.n), canon(rec)], [AKEY.vote(v.name), null], count(AKEY.author(rec.author), num(state, AKEY.author(rec.author)) - 1));
      state.apply(sortWrites(writes));
    }
    state.apply([writeOpen(keep)]);
  }
  // $FABER: the reviews decided in the block before take effect, planted judgements a day old end; then
  // the withdrawals due at this block are paid back (after the cuts, which reach what is asked back)
  if (params.faber) {
    reviewStart(state, registry, h);
    const w = payBackDue(state, h);
    if (w.length) state.apply(w);
  }
  const active = num(state, AKEY.count);
  // chain version 5: the waiting messages, before any other turn of their receivers (messages.js); version 6: the asks for
  // links first, all of it a group at a time, each within its budget (groups.js: `meter`, which the block's orders go on)
  const meter = registry.linked ? new Meter(state, params) : null;
  const mail = meter !== null ? startMeeting(state, registry, params, h, meter, seed) : registry.meet ? applyWaiting(state, registry, params) : { runs: [], lost: [], outbox: [] };
  // the rules that run by themselves
  const ran = [];
  for (const name of everyOf(state)) ran.push(everyRun(state, registry, params, h, name, meter, mail.outbox));
  return { active, ran, mail, meter };
}

/** One turn of the rule `name` at the start of block h: its record; what it sent goes into `outbox`. */
function everyRun(state, registry, params, h, name, meter, outbox) {
  const f = registry.find(fullName(SEED_OWNER, name), null, 0, SEED_OWNER, true); // acting (registry.find): a view change never changes what a rule writes
  const o = { ...hostOf(state, registry, f, SEED_OWNER, true, false, h), fuel: params.share === undefined ? RULES.share : params.share, memory: LIMITS_V2.memory, signer: SEED_OWNER, caller: SEED_OWNER, entry: 'main' };
  let g = null, least = 0;
  if (meter !== null) {
    g = meter.of(f.as);
    o.shown = Math.min(o.fuel, params.groupFuel); // what fuel() says it has, whatever its group left
    least = Math.min(o.shown, g.whole); // the budget of its own: a whole group's, at most
    o.fuel = Math.min(o.shown, g.left);
  }
  const r = run(f.program, canon({ height: h }), o);
  if (g !== null) meter.spend(g, null, r.fuel);
  // chain version 6: what others of its group spent left it too little: it missed this block's turn, and that is no failure of its own
  if (r.ending === ENDING.outOfFuel && o.fuel < least) return { digest: r.digest, ending: ENDING.refused, fuel: r.fuel, name, reason: R.groupSpent };
  if (r.ending === ENDING.ok) state.apply(r.writes);
  const sent = collect(f.as, r);
  if (sent.messages.length) { state.apply(sent.writes); outbox.push(...sent.messages); }
  return { digest: r.digest, ending: r.ending, fuel: r.fuel, name, reason: r.reason };
}

/** The writes of block 0 of a chain of version 2: the genesis's charter, version 1; and (version 8) the names of its seeds that run at every block. */
export function genesisWrites(genesis) {
  const every = genesis.seeds.filter((s) => s.every === true).map((s) => s.name).sort(byName);
  return [[AKEY.charter, canon({ text: genesis.charter, version: 1 })], ...(every.length ? [[AKEY.every, canon(every)]] : [])];
}

/** Is r a record of a block's rules ([{digest, ending, fuel, name, reason}])? */
export const isRuleRecord = (x) => x !== null && typeof x === 'object' && Object.keys(x).sort().join(',') === 'digest,ending,fuel,name,reason'
  && typeof x.name === 'string' && typeof x.digest === 'string' && [x.ending, x.reason, x.fuel].every((n) => typeof n === 'number' && n >= 0 && n % 1 === 0);

// ---------------------------------------------------------------- reads (node.js)

/** The charter in force: {text, version}, or null on a chain of version 1. */
export const charterOf = (state) => read(state, AKEY.charter, null);

/** Who is active at block h (the head's next block): {count, participants} (participants in key order, when asked). */
export function activeFrom(state, h, W, list) {
  // the keys of the block that leaves the window at the start of h are still there
  const from = h - W, gone = h - W - 1;
  let n = num(state, AKEY.count);
  if (gone >= 1) {
    let after = null;
    for (;;) { const batch = state.scan(AKEY.blockOf(gone), after, 1024); n -= batch.length; if (batch.length < 1024) break; after = batch[batch.length - 1]; }
  }
  if (!list) return { count: n };
  const out = [];
  // "~actb/<from>" with no slash sorts after every key of an earlier block and before every key of block from
  let after = from >= 1 ? AKEY.blocks + pad(from) : null;
  for (;;) {
    const batch = state.scan(AKEY.blocks, after, 1024);
    for (const k of batch) out.push(k.slice(AKEY.blocks.length + 13));
    if (batch.length < 1024) break;
    after = batch[batch.length - 1];
  }
  out.sort(byName);
  return { count: n, participants: out };
}

/** What a voter reads of an open vote: the program and what it replaces, or the charter's texts. */
function describe(state, registry, rec, n) {
  const out = { proposal: n, size: rec.size, name: fullName(SEED_OWNER, rec.name), block: rec.block, ends: rec.ends, electorate: rec.electorate, yes: rec.yes, no: rec.no };
  if (rec.size === AMOUNTS) {
    const now = amountsOf(state), replaces = {};
    for (const k of Object.keys(rec.amounts)) replaces[k] = now[k];
    out.amounts = rec.amounts;
    out.replaces = replaces;
    return out;
  }
  if (rec.size === CHARTER) {
    const c = charterOf(state);
    out.text = read(state, AKEY.text(n), '');
    out.replaces = { text: c === null ? '' : c.text };
    return out;
  }
  const prog = registry.record(SEED_OWNER, rec.id);
  out.id = rec.id; out.era = rec.era; out.source = prog.source; out.reach = prog.reach; out.every = rec.every === true;
  Object.assign(out, besideOf(prog)); // its entries' reach and its inbox (chain version 5)
  out.depends = rec.depends.map((x) => { const p = parseName(x.name); const r = registry.record(p.owner, x.id); return { name: x.name, id: x.id, source: r === null ? null : r.source }; });
  if (rec.replaces === null) out.replaces = null; else {
    const old = registry.record(SEED_OWNER, rec.replaces), st = registry.stateOf(SEED_OWNER, rec.replaces);
    out.replaces = { id: rec.replaces, source: old.source, reach: old.reach, ...besideOf(old), every: st !== null && st.every === true };
  }
  // same behaviour (upgrade.js): checked by every node; the cases with both versions' results and fuel
  if (rec.change !== undefined) { out.change = rec.change; out.cases = casesOf(state, n, rec); }
  return out;
}

/**
 * The open votes `pub` (or the participant whose delegated key `pub` is) is in the electorate of and
 * has not answered: [{proposal, for, size, name, block, ends, electorate, yes, no, ...}] (a rule: id,
 * era, source, reach, every, depends with their sources, replaces: {id, source, reach, every} or null;
 * the charter: text, replaces: {text}). At most RULES.open.
 */
export function ballotsFor(state, registry, pub, W) {
  const who = delegateOf(state, pub) || pub, rec = actOf(state, who), out = [];
  for (const v of openOf(state)) {
    if (v.at !== undefined || !inElectorate(rec, v, W) || state.get(AKEY.ballot(v.n, who)) !== undefined) continue;
    out.push({ ...describe(state, registry, proposalOf(state, v.n), v.n), for: who });
  }
  return out;
}

/** The ballot `pub` gave in vote n: {block, choice, by?}, or null. */
export const ballotOf = (state, n, pub) => read(state, AKEY.ballot(n, pub), null);
