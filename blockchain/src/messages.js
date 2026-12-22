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
//   admitted  at the end of the block (admit), by the inbox the receiver declares then: past its limit a sender or its
//             queue, or without an inbox, it is refused. When a block sends one receiver more than its queue has room
//             for, the first of every sender comes before the second of any, and the senders in an order drawn anew each
//             block (rankOf): no order of the block's orders, no sender with many messages and no name chosen to sort
//             first decides who finds room
//   waiting   in the chain's state, under the state digest and in a snapshot
//   applied   at the start of a later block, before the rules that run by themselves and the orders (applyWaiting), in
//             the order (block sent, sender, number): that of their keys, where a sender's name is followed by "/", so
//             thing.a-b comes before thing.a
//   lost      its applying did not end ok, or its receiver takes none any more: nothing it did is kept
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
// turn, never by its length.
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
//   ~msgat                                      the receiver served last

import { run, ENDING, LIMITS_V2 } from './box.js';
import { canon, parseCanon, hasFields } from './canon.js';
import { hash, isHash } from './crypto.js';
import { MESSAGES } from './limits.js';
import { PRICES_V5, applyFuel } from './prices.js';
import { CHAIN_REASON as R, HIDDEN } from './registry.js';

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
 * the last block's is the head's.
 */
export function hostOf(state, registry, f, signer, acting, view = false) {
  const store = { get: (k) => state.get(k), scan: (p, a, n, b) => state.scan(p, a, n, b) }; // read only: the block applies the writes
  const o = { version: f.program.version, store, reach: f.reach, owner: f.owner, name: f.as, hidden: HIDDEN, numbers: f.numbers };
  if (!registry.meet) { o.programs = registry.resolver(signer, acting); return o; }
  const last = view ? registry : registry.last, was = last.state;
  o.programs = last.resolver(signer, acting);
  o.before = view ? store : { get: (k) => was.get(k), scan: (p, a, n, b) => was.scan(p, a, n, b) };
  o.entries = f.entries; o.own = f.own;
  o.sent = { last: num(state, MKEY.sent(f.as)), known: num(was, MKEY.sent(f.as)), fate: (from, n) => fateOf(was, from, n) };
  return o;
}

/** The messages a run of `from` sent (r.messages), as the block collects them, and the write of the sender's last number: {writes, messages}. */
export function collect(from, r) {
  if (r.ending !== ENDING.ok || r.messages === undefined || r.messages.length === 0) return { writes: [], messages: [] };
  const messages = r.messages.map((m) => ({ ...m, from }));
  return { writes: [[MKEY.sent(from), canon(messages[messages.length - 1].number)]], messages };
}

/**
 * The order in which senders find room in the queue of `to`, from the digest of the state as the block's orders and rules
 * left it: the same whatever the order of those orders, and not known to a sender when it signs one, so that neither a
 * name made to sort first nor a choice among many programs of one owner takes a place for sure.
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
 * writes; gives the refused: [{from, number, reason, to}] by sender and number.
 */
export function admit(state, registry, h, outbox) {
  if (outbox.length === 0) return [];
  const boxes = new Map(), refused = [], writes = [];
  // the place of each among its sender's messages of the block to its receiver
  const list = [...outbox].sort((a, b) => byText(a.from, b.from) || a.number - b.number), place = new Map();
  for (const m of list) {
    const k = m.from + '/' + m.to, n = (place.get(k) || 0) + 1;
    place.set(k, n);
    if (!boxes.has(m.to)) boxes.set(m.to, []);
    boxes.get(m.to).push({ m, n });
    // the sender's fate of long ago is forgotten, unless it still waits
    const old = m.number - MESSAGES.fates, t = old >= 1 ? state.get(MKEY.out(m.from, old)) : undefined;
    if (t !== undefined && t !== WAITING) writes.push([MKEY.out(m.from, old), null]);
  }
  let drawn = null; // asked only when a queue overflows, and before anything is written here
  for (const to of [...boxes.keys()].sort(byText)) {
    const f = registry.find(to, null, 0, null, true), inbox = f.reason === undefined ? f.inbox : null;
    const was = num(state, MKEY.queue(to)), asking = boxes.get(to);
    if (inbox !== null && was + asking.length > inbox.queue) {
      if (drawn === null) drawn = state.digest();
      const rank = rankOf(drawn, to);
      asking.sort((a, b) => a.n - b.n || byText(rank(a.m.from), rank(b.m.from)) || byText(a.m.from, b.m.from));
    }
    let count = was;
    for (const { m, n } of asking) {
      const reason = inbox === null || m.fuel === 0 ? R.noInbox : n > inbox.sender ? R.pastSender : count >= inbox.queue ? R.queueFull : 0;
      if (reason !== 0) {
        refused.push({ from: m.from, number: m.number, reason, to });
        writes.push([MKEY.out(m.from, m.number), canon({ reason, state: 'refused' })]);
        continue;
      }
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
