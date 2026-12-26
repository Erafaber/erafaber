// Messages between programs (blockchain/CONTRACT.md row 9a): chain version 5. A program changes another only by sending
// it a value (send(name, value, carry), state.js); the chain keeps the message and the receiver's inbox entry applies
// it in a later block, the next one unless more waits than a block applies. Plain ES module, the same in Node and in a
// browser; deterministic. Used by chain.js (an order's run), rules.js blockStart (the applying) and node.js (the
// admission at the end of a block).
//
// THE LIFE OF A MESSAGE.
//   sent      by a run that ends ok (an order's, a rule's, a run that applies messages). Its sender, its number (the
//             sender's messages are numbered 1, 2, ... for ever) and its block are the chain's: nothing of them is in
//             the value. The run paid for it (prices.js PRICES_V5: send, and applyFuel: twice what applying it may use)
//             (chain version 8: send alone, to an inbox that did not name the sender as the last block left it)
//   admitted  at the end of the block (admit), by the inbox the receiver declares then: past its limit a sender or its
//             queue, or without an inbox, it is refused. When a block sends one receiver more than its queue has room
//             for, the first of every sender comes before the second of any, and the senders in an order drawn anew each
//             block (rankOf): no order of the block's orders, no sender with many messages and no name chosen to sort
//             first decides who finds room. Chain version 8: whom the inbox does not name (declare.js `from`) is refused
//             first (382): it has no place, no turn among its owner's and no part in the draw, which for an inbox that names its
//             senders comes from the block's draw and not from the state, so that nothing a stranger does moves it
//   waiting   in the chain's state, under the state digest and in a snapshot
//   applied   at the start of a later block, before the rules that run by themselves and the orders (applyWaiting), in
//             the order (block sent, sender, number): that of their keys, where a sender's name is followed by "/", so
//             thing.a-b comes before thing.a
//   lost      its applying did not end ok, or its receiver takes none any more, or none of its sender's (a new version with
//             another list, 382: an inbox never hands its entry what it does not name): nothing it did is kept
//
// THE RUNS. The messages of one receiver are applied in runs of at most MESSAGES.run messages and MESSAGES.chars
// characters of records (box.js deliver). A run that does not end ok has changed nothing: its messages are applied
// again, each in a run of its own, so only the bad ones are lost. Each spends at most the fuel it brought (`fuel` of
// the inbox when it was sent), alone or among others.
//
// THE BOUND. A block's messages use at most its messageFuel (a genesis parameter, beside the rules' and the orders').
// A message is taken only when what it may cost, costOf = MESSAGES.each + half the characters of its record (the chain
// reads it whole, whatever its fuel) + 2 * (call + its fuel), still fits: so applying never passes the bound, and the
// runs never use more than the sender's run paid, whatever ends how. What does not fit waits, in order, and its record is
// not read: its fuel is in its key and its length is known, so no turn does work that the block does not count. The
// programs with waiting messages take turns, by name, going on after the last one served (AT): a turn is at most a
// MESSAGES.share-th of the block's messageFuel, or one message, so the long queue of one program delays another by a
// turn, never by its length. (Versions 6 and 7: groups take turns, each as much as its budget holds; one whose messages are long
// and cheap can fill a block alone, is then first in the next, and so holds every other. Version 8 does not have this.)
//
// THE TWO PARTS (chain version 8; inParts). Half of messageFuel (limits.js PARTS) goes first to the rules, the other half at least to
// everybody else, asks for links included, since they use the same fuel. So nobody's programs, of one key or of a thousand,
// keep the rules of all waiting, nor the other way.
//   whose     a group is the rules' when every program of it is a rule of all or a copy of one ("chain."); any other is the others',
//             or somebody's program would enter the rules' part by a link. So who is accepted by a rule that takes links takes that
//             one group out of the rules' part, for as long as it stands linked, and no other copy: the rule's text decides whom it lets in.
//             A rule that takes no link and asks for none, as chain.land, cannot be touched
//   lending   first the rules, within their half; then the others, within all that is left; then the rules again. What is left at
//             the end is less than what the next in turn, of either part, may cost: in no part does a small message overtake a dear one of the same line
//   turns     the others' groups go by name. The rules' are a line for each rule, itself and all its copies, and the next step (an
//             ask, or a turn of one program's messages) is of the rule that has had the least fuel in the block: so a rule with a dear
//             inbox open to anyone, whatever its copies, slows itself down and leaves the others an equal share
//   goes on   each line, in the next block, at the group it was cut in; but at the one after, when that group began the line in
//             this block and had a step. The rule that begins is the first in turn that had none. So every group with something waiting
//             has a step within as many blocks as programs of the others' have something waiting, or, among the rules, as rules
//             have, times the programs of its own rule that have (programs: a linked group that fills its line alone begins it once for each of its own). Each part holds the dearest message there may be (chain.js fuelShape), or this were not so
//   a group   goes on in the rules' second turn where the first left it, and a turn of messages there is no room for in the first
//             waits whole: so what a group does is the same whatever the others leave it, as long as all of them fit in the block
//   the work  to find the next of a line looks at no waiting group of the other's: the names of rules lie together, and the copies linked with
//             somebody's program are found by their links, whose upkeep pays for the look
//
// WHAT A SENDER LEARNS. sent(n), as the last block left it: "waiting", "applied", "refused" or "lost" with the reason.
// It is a read of the sender's own, asked when the sender runs: no notice is ever sent, so none can loop or flood. The
// chain forgets the fate of all but a program's last MESSAGES.fates messages (null), but never one that still waits,
// nor one lost after that.
//
//   ~msg/<receiver>/<block>/<sender>/<number>/<fuel>   {carry, payer, value}: a waiting message, and the fuel it brought
//   ~queue/<receiver>                           how many wait for it (absent: none)
//   ~sent/<sender>                              the number of its last message
//   ~out/<sender>/<number>                      {reason, state}: waiting, refused or lost (applied: absent)
//   ~msgat                                      the receiver served last (version 8: {first, others, rules}, inParts; absent when nothing was cut)

import { run, ENDING, LIMITS_V2 } from './box.js';
import { canon, parseCanon, hasFields } from './canon.js';
import { hash, isHash } from './crypto.js';
import { MESSAGES, MESSAGES_V6, LINKS, GROUPS, PARTS } from './limits.js';
import { PRICES_V5, applyFuel } from './prices.js';
import { CHAIN_REASON as R, HIDDEN, THING_OWNER, fullName } from './registry.js';
import { ownerOf, GKEY } from './groups.js';
import { takes } from './reach.js';
import { LKEY, linkState, asksFor, askOut, answerOf, settleLinks, linksRecord } from './links.js';

const pad = (n, width) => { let s = '' + n; while (s.length < width) s = '0' + s; return s; };
export const MKEY = Object.freeze({
  message: (to, block, from, n, fuel) => '~msg/' + to + '/' + pad(block, 12) + '/' + from + '/' + pad(n, 16) + '/' + fuel,
  messagesOf: (to) => '~msg/' + to + '/',
  queue: (to) => '~queue/' + to,
  queues: '~queue/',
  sent: (from) => '~sent/' + from,
  out: (from, n) => '~out/' + from + '/' + pad(n, 16),
  at: '~msgat',
});
const num = (store, key) => { const t = store.get(key); return t === undefined ? 0 : parseCanon(t); };
/** What the key of a waiting message says of it, `prefix` being messagesOf(its receiver). */
const stampOf = (key, prefix) => { const [block, from, number, fuel] = key.slice(prefix.length).split('/'); return { block: Number(block), from, fuel: Number(fuel), number: Number(number) }; };
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sortWrites = (w) => w.sort((a, b) => byText(a[0], b[0]));
const WAITING = canon({ reason: 0, state: 'waiting' });

/** What the chain's own work for a waiting message counts, its record of `chars` characters: known before it is read. */
export const ownOf = (chars) => MESSAGES.each + (chars >> PRICES_V5.inputShift);
/** What applying a message that brought `fuel`, its record of `chars` characters, may cost a block, at most. */
export const costOf = (fuel, chars) => ownOf(chars) + applyFuel(fuel);

/** What became of message n of the program `from`, in `store`: {reason, state} or null (never sent, or forgotten). */
export function fateOf(store, from, n) {
  const last = num(store, MKEY.sent(from));
  if (n < 1 || n > last) return null;
  const t = store.get(MKEY.out(from, n));
  if (t !== undefined) return parseCanon(t);
  return n > last - MESSAGES.fates ? { reason: 0, state: 'applied' } : null;
}

/**
 * What every run of a program is given of the chain (box.js options): f, the program found (registry.find), signer
 * (null: none) and acting (registry.find). On chain version 5: its own keys live; everything else, and the version of
 * every program it calls, as the last block left it (state-store.js previous). view: a node's read at the head, where
 * the last block's is the head's. height: the block being made (the head's for a view): what height() gives on version 6.
 */
export function hostOf(state, registry, f, signer, acting, view = false, height = 0) {
  const store = { get: (k) => state.get(k), scan: (p, a, n, b) => state.scan(p, a, n, b) }; // read only: the block applies the writes
  const o = { version: f.program.version, store, reach: f.reach, owner: f.owner, name: f.as, hidden: HIDDEN, numbers: f.numbers };
  if (!registry.meet) { o.programs = registry.resolver(signer, acting); return o; }
  const last = view ? registry : registry.last, was = last.state;
  o.programs = last.resolver(signer, acting);
  o.before = view ? store : { get: (k) => was.get(k), scan: (p, a, n, b) => was.scan(p, a, n, b) };
  o.entries = f.entries; o.own = f.own;
  o.sent = { last: num(state, MKEY.sent(f.as)), known: num(was, MKEY.sent(f.as)), fate: (from, n) => fateOf(was, from, n) };
  if (!registry.linked) return o;
  // chain version 6: the links as the block began; the numbers of a program called along one; the block's number
  const others = new Map();
  o.sent.others = (name) => {
    let x = others.get(name);
    if (x === undefined) { x = { last: num(state, MKEY.sent(name)), known: num(was, MKEY.sent(name)) }; others.set(name, x); }
    return x;
  };
  o.links = (self, name) => linkState(was, self, name);
  // its slots lie where the version the last block left in force keeps them, whichever version runs (a kept one called by
  // its id, one installed in this block): what its callers write in this block, in runs of their own groups (registry.js)
  o.height = height; o.slots = f.slots; o.places = last.placesOf(f.as.startsWith('home.') ? fullName(THING_OWNER, f.name) : f.as, signer, acting);
  return o;
}

/**
 * The messages a run of `from` sent (r.messages), as the block collects them, and the write of the sender's last number:
 * {writes, messages}. Chain version 6: each program's own (r.messages says who sent each), its asks and closes among
 * them, and {kind: "used", pair} for each link the run called along.
 */
export function collect(from, r) {
  if (r.used !== undefined) {
    if (r.ending !== ENDING.ok) return { writes: [], messages: [] };
    const last = new Map();
    for (const m of r.messages) last.set(m.from, m.number);
    return { writes: [...last].map(([name, n]) => [MKEY.sent(name), canon(n)]), messages: [...r.messages, ...r.used.map((pair) => ({ kind: 'used', pair }))] };
  }
  if (r.ending !== ENDING.ok || r.messages === undefined || r.messages.length === 0) return { writes: [], messages: [] };
  const messages = r.messages.map((m) => ({ ...m, from }));
  return { writes: [[MKEY.sent(from), canon(messages[messages.length - 1].number)]], messages };
}

/**
 * The order in which senders find room in the queue of `to`, from `drawn`: the digest of the state as the block's orders and
 * rules left it, or, for an inbox that names its senders, the block's draw (its author's signature of its height). Either is
 * the same whatever the order of those orders, and not known to a sender when it signs one, so that neither a name made to
 * sort first nor a choice among many programs of one owner takes a place for sure.
 */
function rankOf(drawn, to) {
  const ranks = new Map();
  return (from) => {
    let r = ranks.get(from);
    if (r === undefined) { r = hash('erafaber-chain-queue:v1\n' + drawn + '\n' + to + '\n' + from); ranks.set(from, r); }
    return r;
  };
}

/**
 * The end of block h: the messages its runs sent, `outbox`, enter their receivers' queues or are refused. Applies its
 * writes; gives the refused: [{from, number, reason, to}] by sender and number. Chain version 6 (`six`): the turns of a
 * queue without room for all are of owners, not of programs (one owner's hundred programs take one turn, not a hundred),
 * and what is forgotten is settle's to say (forget). Chain version 8: whom an inbox does not name is out before turns and
 * places are given; seed(): the block's draw (node.js), asked only when an inbox that names its senders overflows.
 */
export function admit(state, registry, h, outbox, six = false, seed = null) {
  if (outbox.length === 0) return [];
  const boxes = new Map(), refused = [], writes = [], inboxes = new Map(), named = new Map(), ownerIn = (from) => (six ? ownerOf(from) || from : from);
  const inboxOf = (to) => {
    let x = inboxes.get(to);
    if (x === undefined) { const f = registry.find(to, null, 0, null, true); x = f.reason === undefined ? f.inbox : null; inboxes.set(to, x); }
    return x;
  };
  const refuse = (m, reason) => {
    refused.push({ from: m.from, number: m.number, reason, to: m.to });
    writes.push([MKEY.out(m.from, m.number), canon({ reason, state: 'refused' })]);
  };
  // a message that brought nothing for its applying: when it was sent its receiver took none, or none of its sender's
  const unpaid = (m) => { const f = registry.last.find(m.to, null, 0, null, true); return f.reason === undefined && f.inbox !== null ? R.notNamed : R.noInbox; };
  // the place of each among its sender's messages of the block to its receiver
  const list = [...outbox].sort((a, b) => byText(a.from, b.from) || a.number - b.number), place = new Map();
  for (const m of list) {
    const k = m.from + '/' + m.to, n = (place.get(k) || 0) + 1, inbox = inboxOf(m.to);
    place.set(k, n);
    if (inbox !== null && inbox.from !== undefined) {
      if (n === 1) named.set(k, takes(inbox.from, m.to, m.from));
      if (!named.get(k)) { refuse(m, R.notNamed); continue; }
    }
    if (!boxes.has(m.to)) boxes.set(m.to, []);
    let turn = n;
    if (six) { const o = ownerIn(m.from) + '//' + m.to; turn = (place.get(o) || 0) + 1; place.set(o, turn); }
    boxes.get(m.to).push({ m, n, turn });
    if (six) continue;
    // the sender's fate of long ago is forgotten, unless it still waits
    const old = m.number - MESSAGES.fates, t = old >= 1 ? state.get(MKEY.out(m.from, old)) : undefined;
    if (t !== undefined && t !== WAITING) writes.push([MKEY.out(m.from, old), null]);
  }
  let drawn = null; // asked only when a queue overflows, and before anything is written here
  for (const to of [...boxes.keys()].sort(byText)) {
    const inbox = inboxOf(to), was = num(state, MKEY.queue(to)), asking = boxes.get(to);
    if (inbox !== null && was + asking.length > inbox.queue) {
      const own = seed !== null && inbox.from !== undefined;
      if (!own && drawn === null) drawn = state.digest();
      const rank = rankOf(own ? seed() : drawn, to);
      asking.sort((a, b) => a.turn - b.turn || byText(rank(ownerIn(a.m.from)), rank(ownerIn(b.m.from))) || byText(a.m.from, b.m.from));
    }
    let count = was;
    for (const { m, n } of asking) {
      const reason = inbox === null ? R.noInbox : m.fuel === 0 ? unpaid(m) : n > inbox.sender ? R.pastSender : count >= inbox.queue ? R.queueFull : 0;
      if (reason !== 0) { refuse(m, reason); continue; }
      count++;
      writes.push([MKEY.message(to, h, m.from, m.number, m.fuel), canon({ carry: m.carry, payer: m.payer, value: m.value })], [MKEY.out(m.from, m.number), WAITING]);
    }
    if (count !== was) writes.push([MKEY.queue(to), canon(count)]);
  }
  state.apply(sortWrites(writes));
  return refused.sort((a, b) => byText(a.from, b.from) || a.number - b.number);
}

/**
 * The next messages of `to` that one run applies, within `left` of the block's fuel and a turn's `share`: [{key, m, cost,
 * own}]. Whether one is taken is known from its key and its length: the record of one that waits is not read.
 */
function nextOf(state, to, left, share) {
  const prefix = MKEY.messagesOf(to), out = [];
  let after = null, chars = 0, fuel = PRICES_V5.call, cost = 0;
  for (;;) {
    const keys = state.scan(prefix, after, 64);
    for (const key of keys) {
      if (out.length >= MESSAGES.run) return out;
      const text = state.get(key), stamp = stampOf(key, prefix), c = costOf(stamp.fuel, text.length);
      chars += text.length; fuel += stamp.fuel; cost += c;
      if (cost > left || (out.length > 0 && (cost > share || chars > MESSAGES.chars || fuel > LIMITS_V2.fuel))) return out;
      out.push({ key, cost: c, own: ownOf(text.length), m: { ...stamp, ...parseCanon(text) } });
    }
    if (keys.length < 64) return out;
    after = keys[keys.length - 1];
  }
}

/**
 * Chain version 8: what the lot gives a message to `to` whose inbox says `draw`: a hash of the draw of the block that applies it (its author's
 * signature of the chain and the height: node.js) and of what the chain knows the message by. So it is the same on every node, another for every
 * message, and moved by nothing that its sender may choose once it was sent.
 */
export const lotOf = (seed, to, m) => hash('erafaber-chain-lot:v1\n' + seed + '\n' + to + '\n' + m.from + '\n' + m.number);

/** Why a message is lost, from how its run ended: the box's reason of a fault, the chain's of the rest. */
const lossOf = (r) => (r.ending === ENDING.outOfFuel ? R.lostFuel : r.ending === ENDING.outOfMemory ? R.lostMemory : r.ending === ENDING.tooDeep ? R.lostDeep : r.reason);

/**
 * The start of a block: the waiting messages applied (the top), at most params.messageFuel of them. Applies its writes;
 * gives {runs, lost, outbox}: runs [{count, digest, ending, fuel, reason, to, alone?: {digest, fuel}}] (alone, after a
 * run that did not end ok: the fuel of its messages' own runs and the hash of their digests), lost [{from, number,
 * reason, to}], outbox: what they sent.
 */
export function applyWaiting(state, registry, params) {
  const runs = [], lost = [], outbox = [], share = Math.floor(params.messageFuel / MESSAGES.share);
  let left = params.messageFuel, at = state.get(MKEY.at), from = at === undefined ? null : MKEY.queue(parseCanon(at));
  const first = from;
  for (;;) {
    let next = state.scan(MKEY.queues, from, 1);
    if (next.length === 0) next = state.scan(MKEY.queues, null, 1);
    if (next.length === 0) break; // nothing waits
    const to = next[0].slice(MKEY.queues.length), batch = nextOf(state, to, left, share);
    if (batch.length === 0) break; // the block's fuel for messages is spent: its turn comes first in the next block
    from = next[0];
    const writes = [], drop = (x, reason) => {
      writes.push([x.key, null], [MKEY.out(x.m.from, x.m.number), reason === 0 ? null : canon({ reason, state: 'lost' })]);
      if (reason !== 0) lost.push({ from: x.m.from, number: x.m.number, reason, to });
    };
    const f = registry.find(to, null, 0, null, true);
    if (f.reason !== undefined || f.inbox === null) {
      for (const x of batch) { drop(x, R.inboxGone); left -= x.cost; }
    } else {
      const apply = (list) => {
        const r = run(f.program, '', { ...hostOf(state, registry, f, null, true), memory: LIMITS_V2.memory, entry: f.inbox.entry, deliver: list });
        if (r.ending === ENDING.ok) { const c = collect(f.as, r); state.apply([...r.writes, ...c.writes]); outbox.push(...c.messages); }
        left -= r.fuel;
        return r;
      };
      const r = apply(batch.map((x) => x.m));
      const rec = { count: batch.length, digest: r.digest, ending: r.ending, fuel: r.fuel, reason: r.reason, to };
      if (r.ending === ENDING.ok) for (const x of batch) drop(x, 0);
      else if (batch.length === 1) drop(batch[0], lossOf(r)); // alone already
      else {
        let fuel = 0, digests = '';
        for (const x of batch) { const one = apply([x.m]); fuel += one.fuel; digests += one.digest; drop(x, one.ending === ENDING.ok ? 0 : lossOf(one)); }
        rec.alone = { digest: hash(digests), fuel };
      }
      runs.push(rec);
      for (const x of batch) left -= x.own;
    }
    const count = num(state, MKEY.queue(to)) - batch.length;
    writes.push([MKEY.queue(to), count === 0 ? null : canon(count)]);
    state.apply(sortWrites(writes));
  }
  if (from !== first) state.apply([[MKEY.at, canon(from.slice(MKEY.queues.length))]]);
  lost.sort((a, b) => byText(a.from, b.from) || a.number - b.number);
  return { runs, lost, outbox };
}

// ---------------------------------------------------------------- chain version 6: asks and messages, a group at a time

/** What applying a message may cost a block of chain version 6, at most: as costOf, and the runs it may take (MESSAGES_V6.turn). */
export const costOf6 = (fuel, chars) => MESSAGES_V6.turn + costOf(fuel, chars);

/** The next program with something waiting for it, messages or asks, after `at` in the order of names (null: the first); under: only of names that begin so. */
function waitingAfter(state, at, under = '') {
  let first = null;
  for (const kind of [MKEY.queues, LKEY.waiting]) {
    const k = state.scan(kind + under, at === null ? null : kind + at, 1);
    if (k.length && (first === null || k[0].slice(kind.length) < first)) first = k[0].slice(kind.length);
  }
  return first;
}

/**
 * The start of block h on chain version 6: the asks that wait are decided and the waiting messages applied, a group at a
 * time, each within its budget (groups.js: a GROUPS.asks-th of it for asks, a GROUPS.mail-th for messages), all of them
 * within the block's messageFuel. A group's own work, its order included, depends on nothing of another's: its programs
 * take turns, in an order drawn anew each block. The groups go by the name of the first program of theirs that has
 * something waiting, beginning with the one the block before stopped in for want of its own fuel (AT, written only then); on
 * chain version 8 in two parts (inParts). Applies its writes; gives {runs, lost, answers, outbox} (applyWaiting; answers: the links' record of the asks decided).
 * seed(): the block's draw, asked only when an inbox that says `draw` applies a message (lotOf).
 */
export function startMeeting(state, registry, params, h, meter, seed = null) {
  const runs = [], lost = [], answers = [], outbox = [];
  // keep: of what is left, what the part whose turn it is may not touch (chain version 8; before it, nothing)
  let left = params.messageFuel, keep = 0, full = false;
  const t = state.get(MKEY.at), first = t === undefined ? null : parseCanon(t);
  // a fate past the sender's last MESSAGES.fates (as the last block left them) is forgotten, a loss too
  const was = registry.last.state, remembered = (m) => m.number > num(was, MKEY.sent(m.from)) - MESSAGES.fates;
  /** One ask decided: true, or false when the group or the block has no room for it. */
  const decide = (g, to, x) => {
    if (x.fuel > meter.room(g, 'asks')) return false;
    if (LINKS.each + x.fuel > left - keep) { full = true; return false; }
    const f = registry.find(to, null, 0, null, true), writes = askOut(state, to, x);
    let r = null, reason = R.noLinks, how = 'refused';
    if (f.reason === undefined && f.links !== null) {
      const with_ = meter.of(x.from), brings = with_ === g ? 0 : with_.members.length;
      r = run(f.program, canon({ brings, from: x.from, room: GROUPS.programs - g.members.length, size: g.members.length }), {
        ...hostOf(state, registry, f, null, true, false, h), fuel: x.fuel, memory: LIMITS_V2.memory, signer: null, caller: x.from, entry: f.links.entry,
      });
      meter.spend(g, 'asks', r.fuel);
      const most = r.ending === ENDING.ok ? answerOf(r.result) : 0;
      if (r.ending === ENDING.ok) { const c = collect(f.as, r); state.apply([...r.writes, ...c.writes]); outbox.push(...c.messages); }
      if (most > 0) { reason = 0; outbox.push({ kind: 'accepted', from: x.from, number: x.number, to, most }); }
      else if (r.ending === ENDING.ok) reason = R.linkRefused;
      else { reason = lossOf(r); how = 'lost'; }
    }
    left -= LINKS.each + (r === null ? 0 : r.fuel);
    writes.push([MKEY.out(x.from, x.number), reason === 0 || !remembered(x) ? null : canon({ reason, state: how })]);
    state.apply(sortWrites(writes));
    answers.push({ digest: r === null ? hash('') : r.digest, ending: r === null ? ENDING.refused : r.ending, from: x.from, fuel: r === null ? 0 : r.fuel, number: x.number, reason, to });
    return true;
  };
  /** One turn of a program's messages: true, or false when none waits or the group or the block has no room for one. */
  const turn = (g, to) => {
    const room = meter.room(g, 'mail'), share = Math.floor(meter.whole(g, 'mail') / 4);
    let batch = nextOf6(state, to, left, room, share);
    // a turn the rules' first part has no room for waits whole, so that what a group does is the same whatever the others leave it; one larger than the part is cut
    if (keep > 0 && batch !== null && batch.length > 0 && mostOf(batch) > left - keep) batch = mostOf(batch) > params.messageFuel - keep ? nextOf6(state, to, left - keep, room, share) : null;
    if (batch === null) { full = true; return false; }
    if (batch.length === 0) return false;
    const writes = [], f = registry.find(to, null, 0, null, true);
    const drop = (x, reason) => {
      writes.push([x.key, null], [MKEY.out(x.m.from, x.m.number), reason === 0 || !remembered(x.m) ? null : canon({ reason, state: 'lost' })]);
      if (reason !== 0) lost.push({ from: x.m.from, number: x.m.number, reason, to });
    };
    const inbox = f.reason === undefined ? f.inbox : null, heard = [];
    // chain version 8: admitted by the list of the version before, and not named by this one's
    for (const x of batch) if (inbox !== null && (inbox.from === undefined || takes(inbox.from, to, x.m.from))) heard.push(x); else { drop(x, inbox === null ? R.inboxGone : R.notNamed); left -= x.own; }
    if (heard.length === 0) left -= MESSAGES_V6.turn;
    else {
      const apply = (list) => {
        const r = run(f.program, '', { ...hostOf(state, registry, f, null, true, false, h), memory: LIMITS_V2.memory, entry: inbox.entry, deliver: list });
        if (r.ending === ENDING.ok) { const c = collect(f.as, r); state.apply([...r.writes, ...c.writes]); outbox.push(...c.messages); }
        left -= MESSAGES_V6.turn + r.fuel;
        meter.spend(g, 'mail', r.fuel);
        return r;
      };
      if (seed !== null && inbox.draw === true) for (const x of heard) x.m.draw = lotOf(seed(), to, x.m);
      const r = apply(heard.map((x) => x.m));
      const rec = { count: heard.length, digest: r.digest, ending: r.ending, fuel: r.fuel, reason: r.reason, to };
      if (r.ending === ENDING.ok) for (const x of heard) drop(x, 0);
      else if (heard.length === 1) drop(heard[0], lossOf(r));
      else {
        let fuel = 0, digests = '';
        for (const x of heard) { const one = apply([x.m]); fuel += one.fuel; digests += one.digest; drop(x, one.ending === ENDING.ok ? 0 : lossOf(one)); }
        rec.alone = { digest: hash(digests), fuel };
      }
      runs.push(rec);
      for (const x of heard) left -= x.own;
    }
    const count = num(state, MKEY.queue(to)) - batch.length;
    writes.push([MKEY.queue(to), count === 0 ? null : canon(count)]);
    state.apply(sortWrites(writes));
    return true;
  };
  /** The programs of a group in the order of this block, and its work: the asks, one a program and round; then the messages, a turn a program and round. */
  const inTurn = (g) => {
    const draw = new Map(g.members.map((m) => [m, g.members.length === 1 ? '' : hash('erafaber-chain-turn:v1\n' + h + '\n' + m)]));
    return [...g.members].sort((a, b) => byText(draw.get(a), draw.get(b)));
  };
  const jobs = (g) => [(m) => { const x = asksFor(state, m, 1); return x.length > 0 && decide(g, m, x[0]); }, (m) => turn(g, m)];
  let next = null;
  if (params.version >= PARTS.chain) {
    // a group's work a step at a time: true for each ask or turn done, false for one there is no room for, which is tried again when the group goes on
    const steps = function* (g) {
      const members = inTurn(g);
      for (const one of jobs(g)) {
        let on = members;
        while (on.length) {
          const again = [];
          for (const m of on) {
            let did = one(m);
            while (full) { full = false; yield false; did = one(m); }
            if (did) { again.push(m); yield true; }
          }
          on = again;
        }
      }
    };
    next = inParts(state, meter, first, params.messageFuel, { left: () => left, keep: (n) => { keep = n; }, steps });
  } else {
    let at = first, before = first, wrapped = first === null;
    const done = new Set();
    while (!full) {
      const name = waitingAfter(state, at);
      if (name === null || (wrapped && first !== null && name > first)) { if (wrapped) break; wrapped = true; at = null; continue; }
      before = at; at = name;
      const g = meter.of(name);
      if (done.has(g)) continue;
      done.add(g);
      const members = inTurn(g);
      for (const one of jobs(g)) {
        let on = members;
        while (on.length && !full) on = on.filter((m) => !full && one(m));
      }
    }
    // the group the block's fuel ended in goes first in the next one, so that none waits for ever for a block with room
    next = full && before !== null ? canon(before) : null;
  }
  if ((t === undefined ? null : t) !== next) state.apply([[MKEY.at, next]]);
  lost.sort((a, b) => byText(a.from, b.from) || a.number - b.number);
  // each program's runs in the order they ran, the programs by name: the same however the groups were taken
  const order = new Map(runs.map((r, i) => [r, i]));
  runs.sort((a, b) => byText(a.to, b.to) || order.get(a) - order.get(b));
  answers.sort((a, b) => byText(a.from, b.from) || a.number - b.number);
  return { runs, lost, answers, outbox };
}

/** What a turn of these messages (nextOf6) may cost the block, at most. */
function mostOf(batch) {
  const one = MESSAGES_V6.turn + PRICES_V5.call, fuel = batch.reduce((n, x) => n + x.m.fuel, 0), own = batch.reduce((n, x) => n + x.own, 0);
  return own + one + fuel + (batch.length > 1 ? batch.length * one + fuel : 0);
}

// ---------------------------------------------------------------- chain version 8: the two parts

const isRule = (name) => name.startsWith('chain.'), ruleOf = (name) => name.split('.')[1];
const PAST = '/'; // the character after ".": past every copy of a rule, "chain.<rule>/", and past every rule, "chain/"
const waits = (state, name) => state.get(MKEY.queue(name)) !== undefined || state.get(LKEY.asks(name)) !== undefined;

/** The rules with something waiting, for themselves or for a copy: found in a few looks each, however many copies wait. */
function rulesWaiting(state) {
  const out = new Set();
  for (let at = null; ;) {
    const name = waitingAfter(state, at, 'chain.');
    if (name === null) return [...out].sort(byText);
    out.add(ruleOf(name));
    at = ownerOf(name) === null ? name : 'chain.' + ruleOf(name) + PAST;
  }
}

/** The programs with something waiting that are rules or copies in a group with a program that is not, sorted. Links that nobody uses close, so this looks at no more than their upkeep pays. */
function mixedWaiting(state, meter, ofRules) {
  const out = [], under = GKEY.in('chain.');
  for (let after = null; ;) {
    const keys = state.scan(under, after, 64);
    for (const k of keys) { const name = k.slice(GKEY.in('').length); if (waits(state, name) && !ofRules(meter.of(name))) out.push(name); }
    if (keys.length < 64) return out;
    after = keys[keys.length - 1];
  }
}

/**
 * The two parts (the header): the groups with something waiting served within `whole` fuel. The others' groups are one line, in the order
 * of names; the rules' are a line for each rule, itself and its copies, and the next step is of the line that has had the least fuel in
 * this block. kept: what the block before left under AT, {first, others, rules}: the rule that begins, where the others go on, where each
 * rule's line does (names, each the last one served); null when nothing was cut. Gives what this block leaves, as text (null: nothing).
 */
function inParts(state, meter, kept, whole, { left, keep, steps }) {
  const done = new Set(), ofRules = (g) => g.members.every(isRule), from = kept === null ? { first: null, others: null, rules: [] } : kept;
  const line = (rule, start, next) => ({ rule, start, next, at: start, before: start, wrapped: start === null, work: null, groups: 0, steps: 0, used: 0, cut: false, ended: false });
  const mixed = mixedWaiting(state, meter, ofRules);
  let m = 0;
  const others = line(null, from.others, (at) => {
    let name = waitingAfter(state, at);
    if (name !== null && isRule(name)) name = waitingAfter(state, 'chain' + PAST);
    if (at === null) m = 0;
    while (at !== null && m < mixed.length && mixed[m] <= at) m++;
    return m < mixed.length && (name === null || mixed[m] < name) ? mixed[m] : name;
  });
  const rules = rulesWaiting(state).map((rule) => line(rule, from.rules.find((n) => ruleOf(n) === rule) || null, (at) => {
    const own = 'chain.' + rule;
    return at === null && waits(state, own) ? own : waitingAfter(state, at === own ? null : at, own + '.');
  }));
  const k = from.first === null ? 0 : rules.findIndex((l) => l.rule >= from.first);
  if (k > 0) rules.push(...rules.splice(0, k));
  /** The next group of a line, once round from where it began: false when there is none. */
  const begin = (l) => {
    for (;;) {
      const name = l.next(l.at);
      if (name === null || (l.wrapped && l.start !== null && name > l.start)) { if (l.wrapped) return false; l.wrapped = true; l.at = null; continue; }
      const g = meter.of(name), before = l.at;
      l.at = name;
      if (done.has(g) || ofRules(g) !== (l.rule !== null)) continue;
      done.add(g); l.before = before; l.groups++; l.work = steps(g);
      return true;
    }
  };
  const serve = (lines, forOthers) => {
    keep(forOthers);
    for (const l of lines) l.cut = false;
    for (;;) {
      let l = null;
      for (const x of lines) if (!x.ended && !x.cut && (l === null || x.used < l.used)) l = x;
      if (l === null) return;
      if (l.work === null && !begin(l)) { l.ended = true; continue; }
      const was = left(), r = l.work.next();
      if (r.done) l.work = null; else if (r.value) { l.steps++; l.used += was - left(); } else l.cut = true;
    }
  };
  serve(rules, whole - Math.floor(whole / PARTS.rules));
  serve([others], 0);
  serve(rules, 0);
  // a line goes on with the group it was cut in, or after it when that one began the line in this block and had a step: so no group holds its line for ever
  const goesOn = (l) => (l.groups === 1 && l.steps > 0 ? l.at : l.before), cut = rules.filter((l) => !l.ended);
  // the rule that begins: the first in turn that had nothing in this block, or else the first that was cut
  const first = cut.length ? (cut.find((l) => l.steps === 0) || cut[0]).rule : null, at = others.ended ? null : goesOn(others);
  return first === null && at === null ? null : canon({ first, others: at, rules: cut.map(goesOn).filter((n) => n !== null) });
}

/**
 * The next messages of `to` that one run applies: as nextOf, within the group's `room` (what their runs may use, the
 * shared one and each alone) and a turn's `share`, or one message. [] when none waits or the group has no room for the
 * first; null when the block has none (`left`).
 */
function nextOf6(state, to, left, room, share) {
  const prefix = MKEY.messagesOf(to), out = [];
  let after = null, chars = 0, fuel = PRICES_V5.call, cost = MESSAGES_V6.turn, alone = 0;
  for (;;) {
    const keys = state.scan(prefix, after, 64);
    for (const key of keys) {
      if (out.length >= MESSAGES.run) return out;
      const text = state.get(key), stamp = stampOf(key, prefix), own = ownOf(text.length);
      chars += text.length; fuel += stamp.fuel; alone += PRICES_V5.call + stamp.fuel;
      cost += own + stamp.fuel + (out.length === 0 ? PRICES_V5.call : MESSAGES_V6.turn + PRICES_V5.call + stamp.fuel);
      if (out.length === 1) cost += MESSAGES_V6.turn + PRICES_V5.call + out[0].m.fuel; // with a second message, the first may run again alone
      const uses = out.length === 0 ? fuel : fuel + alone;
      if (uses > room) return out;
      if (cost > left) return out.length ? out : null;
      if (out.length > 0 && (uses > share || chars > MESSAGES.chars || fuel > LIMITS_V2.fuel)) return out;
      out.push({ key, own, m: { ...stamp, ...parseCanon(text) } });
    }
    if (keys.length < 64) return out;
    after = keys[keys.length - 1];
  }
}

/**
 * The end of block h on chain version 6: the messages enter their queues (admit), then the links change (links.js
 * settleLinks) by what the block's runs and orders asked. start: what startMeeting gave, its outbox with all that the
 * block's runs sent since; seed(): the block's draw (chain version 8: admit). Applies its writes; gives the block's two records,
 * {messages, links} (undefined: nothing to say).
 */
export function settle(state, registry, h, start, seed = null) {
  const box = { message: [], ask: [], close: [], used: [], accepted: [] };
  for (const m of start.outbox) box[m.kind].push(m);
  const refused = admit(state, registry, h, box.message, true, seed);
  const used = new Map(box.used.map((u) => [u.pair.join('/'), u.pair]));
  let drawn = null;
  const s = settleLinks(state, registry, h, { accepted: box.accepted, closes: box.close, asks: box.ask, used: [...used.values()] },
    (to) => { if (drawn === null) drawn = state.digest(); return rankOf(drawn, to); });
  const writes = [];
  for (const m of s.admitted) writes.push([MKEY.out(m.from, m.number), WAITING]);
  for (const m of s.refused) if (m.number > 0) writes.push([MKEY.out(m.from, m.number), canon({ reason: m.reason, state: 'refused' })]);
  state.apply(sortWrites(writes));
  forget(state, [...box.message, ...box.ask, ...box.close]);
  return { messages: messagesRecord(start, refused), links: linksRecord(start.answers, s) };
}

/** Chain version 6: the fates past each sender's last MESSAGES.fates are forgotten, however many it sent in the block; never one that still waits. */
function forget(state, sent) {
  const last = new Map(), writes = [];
  for (const m of sent) if (m.number > (last.get(m.from) || 0)) last.set(m.from, m.number);
  for (const m of sent) {
    const old = m.number - MESSAGES.fates, t = old >= 1 && last.has(m.from) ? state.get(MKEY.out(m.from, old)) : undefined;
    if (t !== undefined && t !== WAITING) writes.push([MKEY.out(m.from, old), null]);
  }
  state.apply(sortWrites(writes));
}

/** The block's record of its messages, {lost, refused, runs}, or undefined when there is nothing to say. */
export const messagesRecord = (start, refused) => (start.runs.length || start.lost.length || refused.length ? { lost: start.lost, refused, runs: start.runs } : undefined);

const whole = (n) => typeof n === 'number' && n >= 0 && n % 1 === 0;
const isGone = (x) => hasFields(x, ['from', 'number', 'reason', 'to']) && typeof x.from === 'string' && typeof x.to === 'string' && whole(x.number) && whole(x.reason);
const isRun = (x) => hasFields(x, ['count', 'digest', 'ending', 'fuel', 'reason', 'to'], ['alone']) && typeof x.to === 'string' && isHash(x.digest) && [x.count, x.ending, x.fuel, x.reason].every(whole)
  && (x.alone === undefined || (hasFields(x.alone, ['digest', 'fuel']) && isHash(x.alone.digest) && whole(x.alone.fuel)));
/** Is x a block's record of its messages? */
export const isMessagesRecord = (x) => hasFields(x, ['lost', 'refused', 'runs']) && [x.lost, x.refused, x.runs].every(Array.isArray) && x.lost.every(isGone) && x.refused.every(isGone) && x.runs.every(isRun)
  && x.lost.length + x.refused.length + x.runs.length > 0;

// ---------------------------------------------------------------- reads (node.js)

/** The messages waiting for `to`: {count, first: [{block, carry, from, fuel, number, payer, value}]} (at most `most` of them, in order). */
export function waitingOf(state, to, most = 100) {
  const prefix = MKEY.messagesOf(to), first = [];
  for (const key of state.scan(prefix, null, most)) first.push({ ...stampOf(key, prefix), ...parseCanon(state.get(key)) });
  return { count: num(state, MKEY.queue(to)), first };
}
