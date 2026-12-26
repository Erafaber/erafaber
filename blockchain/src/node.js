// A node of the chain (blockchain/CONTRACT.md, delivery 3): it holds the state (the store and the
// registry in it) and the chain of blocks, accepts orders into a queue, authors blocks or checks
// them by running them, starts from nothing and is brought to the head by replaying blocks, and
// saves and loads itself (a snapshot at a height and the blocks after it) through a storage.
//
//   const node = await Node.create({genesis, signer?, authority?, crypto?, storage?})
//                                genesis: makeGenesis(name, author's key) (chain.js); orders are
//                                signed for it with signOrder(signer, node.genesisHash, seq, fields)
//   node.head                    {height, hash, state}
//   await node.submit(order)     {ok: true, hash} | {ok: false, why}: why is 'shape', 'too long',
//                                'signature', 'replay', 'gap' or 'view'; nothing changes when refused
//   await node.author()          the next block from the queue (this node's signer must be the
//                                author of that height): {ok, text, height, hash, orders, left, dropped}
//   await node.receive(text)     a block checked by running it: {ok: true, height, hash} or
//                                {ok: false, height, why, index?, field?, expected?, got?, text}; a
//                                refused block changes nothing
//   await node.view(program, entry, input, caller?, id?)   a reading entry, answered locally on the
//                                state at the head, never in a block (caller: the participant asking,
//                                signer() and caller() of the view; none when absent)
//
// Block 0 is the genesis: a node starts with the genesis's seed programs installed (registry.js).
//   node.blockText(height)       a block this node holds (undefined for one before its snapshot)
//   await node.saveSnapshot()    the state at the head into the storage, and the blocks up to it
//                                dropped from the storage (the node keeps the texts it holds)
//   await Node.load({genesis, storage, ...})    a node from its storage: the snapshot, then the blocks after it
//
// Proposals and validators (delivery 4, judge.js): reads for a validator and for anyone, answered
// on the state at the head, in turn like the rest:
//   await node.waiting(pub)      the proposals waiting for the vote of pub (or of the participant
//                                whose delegated key pub is): [{proposal, for, author, name, id, era,
//                                source, reach, numbers, depends: [{name, id, source}], drawn, jury}]
//   await node.proposal(n)       proposal n as the chain keeps it (its jury, votes, the texts of what
//                                is missing, its state, the approved numbers), or null
//   await node.versions(name)    every version of "<owner>.<name>": [{version, id, state, source,
//                                reach}] (a thing's with its author and numbers), or null
//   await node.validator(pub)    {enrolled, delegate, delegateOf}: is pub enrolled, its delegated key, whose key it is
//   await node.nextSeq(pub)      the sequence number pub's next order takes (its orders in the queue counted)
//   await node.queued(pub)       pub's orders in the queue, oldest first
//   await node.proposalsBy(pub)  the numbers of pub's proposals, ascending: proposals are numbered 1, 2,
//                                ... in the order the blocks take them; one refused at once takes none
//   await node.participation(pub)   {drawn, voted, replaced, waiting, since}: how many seats of juries
//                                pub was drawn to, voted in (itself or through its delegated key) and
//                                lost to a replacement for its silence, counted from the blocks this
//                                node ran since block `since` (0: the genesis; a node loaded from a
//                                snapshot counts from it, unless its storage kept the count with it,
//                                saveSnapshot); waiting: its seats waiting now (from the state)
//
// TO START (a sketch; blockchain/test/judge-scenario.js does all of it):
//   const author = await ed25519.generate()        // or ed25519.signer(seed): a fixed key (crypto.js)
//   const genesis = makeGenesis('my-chain', author.pub, [])          // chain.js; seeds: programs of all
//   const node = await Node.create({ genesis, signer: author })      // the node of the blocks' author
//   const other = await Node.create({ genesis })                     // a node that checks them
//   await node.submit(await signOrder(alice, node.genesisHash, await node.nextSeq(alice.pub), fields))
//   const b = await node.author(); await other.receive(b.text)       // a block, checked by the other
// A block that draws (a proposal or a replacement that chooses among more eligible validators than
// seats; on chain version 8 also the places in the queue of an inbox that names its senders, when more ask than fit, and the lot of
// a message whose receiver's inbox says `draw`: messages.js admit, lotOf) carries `draw`: its author's signature of drawText(genesis hash, height) (chain.js), which
// a node checks before running the block; a block with a draw that nothing in it made, or one that
// draws and carries none, is refused ('draw').
//
// A rule of all (delivery 5, rules.js), on a chain of version 2 (makeGenesis(name, author, seeds,
// {chain: 2, day, charter})): every block starts with the chain's own work (who stops being active,
// votes that end, rules that come into force, the rules that run by themselves, whose record the
// block holds as `rules`), then its orders. Reads, on the state at the head:
//   node.params                  chainParams of its genesis: {version, rules, day, window, vote, delay, orderFuel}
//   await node.active(pub?)      at the next block: {at, count, window} (with pub: {at, active, last})
//   await node.activeList()      {at, count, participants}: every participant active at the next block, in key order
//   await node.ballots(pub)      the open votes of all pub (or the participant whose delegated key pub is) is
//                                in the electorate of and has not answered (rules.js ballotsFor)
//   await node.ballot(n, pub)    pub's ballot in vote n: {block, choice, by?}, or null
//   await node.charter()         the charter in force {text, version} (null on version 1)
//   await node.rules()           {every: names of the rules that run at every block, open: the open votes [{n, name, block, ends, at?, every?}]}
//
// $FABER (delivery 6, faber.js), on a chain whose genesis lists the seed faber (node.params.faber):
//   await node.balance(pub)      {free, locked, deposit, depositLocked, withdrawing, due, weight, started,
//                                earned, judged, freed, toFree} (null on a chain without $FABER)
//   await node.supply()          {created, destroyed, total, free, locked, deposit} (null without it)
//   await node.amounts()         the amounts in force {ceiling, cut, deposit, judgements, plant, seat, start,
//                                vote, waitDays, young, version} (version 0: the first; null without it)
// Review, the cut and planted judgements (delivery 6, second half, review.js): a review's seat is in
// waiting(pub) with review: true; a planted judgement has the shape of any proposal there; proposal(n)
// gives a review's record (its outcome, the numbers kept, the cuts it made) and a planted one's;
// participation(pub) also gives `cuts`: {count, amount, last: {amount, block, proposal, by} | null}.
// Improving what exists (upgrade.js): waiting(pub) gives a change's `change` (same, view), `replaces` {version, id,
// source, reach} and, for same behaviour, `cases` with each version's results and fuel; ballots(pub) too for a rule's;
//   await node.inventor(name)    who first put "<owner>.<name>" in force ("chain" for a seed), kept on a chain with
//                                $FABER (null otherwise); versions(name) gives each version's author (its proposer)
// Messages between programs (chain version 5, messages.js): a block holds `messages`, the record of those applied, lost
// and refused, checked as `rules` is (refused with why "messages"). Reads, on the state at the head:
//   await node.messages(name)    what waits for the program: {count, first: [{block, carry, from, fuel, number, payer, value}]}
//   await node.sent(name, n)     what became of its message n: {reason, state: waiting | applied | refused | lost}, or null
// Live links and groups (chain version 6, links.js, groups.js): a block holds `links`, the record of the asks decided and of
// the links closed, refused, begun and waiting, checked as `messages` is (why "links"); one that holds an order past its
// group's budget is refused (why "group"). The author leaves such an order in its queue, and its signer's later ones with
// it, for the next block. Reads, on the state at the head:
//   await node.link(a, b)        the link of two programs: {state: none | asked | waits | stands, at?, from?, most?, used?}
//   await node.links(name)       {asks: [{block, from, fuel, number}] waiting for it, group: [names], stands, waits: [names]}
// A copy of a rule (chain version 7, registry.js copyName) is a name like any other in all of these, in view and in versions.
//
// One thing at a time: submit, author, receive, view and saveSnapshot wait for one another (a
// queue of the node), so none starts while another is between its awaits. A block goes into the
// storage before the head moves: a storage that fails leaves the node at the head it had, its
// state as it was, and the error is the storage's.
//
// THE TURNS: which of the waiting orders an author takes. It is the author's choice: no node refuses a block for it.
// While all that waits fits in the block's fuel, first in, first out. From chain version 8, when an order finds no room,
// the block is undone and made again in turns: the first order of every signer, in the order they arrived, then the
// second of each, and so on; a signer's own keep their order. So however many orders one participant has waiting, they
// delay nobody's first order: that one is left out only when it does not fit after the first orders of others that came
// before it. (An order its group has no budget for waits apart, with its signer's later ones, and takes no room: inTurns.)
//   The block ends at the first order in turn that does not fit, whoever has a smaller one after it: what an order uses
// is known only by running it, so looking further would cost the author runs it throws away. That order never waits
// for ever: ahead of it in the next block are only first orders that arrived before it.
//   For TURNS.blocks blocks after one that could not hold all that waited, the author takes turns at once, whatever
// waits: so nobody makes it build a block twice more than once in nine. Many keys that each send a dear order still
// fill the blocks (CONTRACT.md, Open, "Delivery 6").
//
// The author is behind an interface, authority.authorOf(height) -> participant: in this delivery one
// fixed participant authors every block (fixedAuthor). The storage is any object with async get,
// put, delete and list(prefix) of texts by name (MemoryStorage). Nothing here uses a clock: a node
// does what it is asked when it is asked, so its tests need no time at all.

import { run, ENDING, REASON_V2 } from './box.js';
import { canon, parseCanon, hasFields } from './canon.js';
import { ed25519, isHash, isParticipant } from './crypto.js';
import { StateStore } from './state-store.js';
import { HIDDEN } from './registry.js';
import {
  CHAIN, genesisHash, genesisShape, orderShape, orderSignatures, orderHash, lastSeq, isViewCall, runOrder,
  blockHash, blockSigText, blockText, readBlock, RECEIPT_FIELDS, Registry, reasonText, drawText, chainParams,
} from './chain.js';
import { NoDraw, waitingFor, proposalOf, delegateOf, proposalsOf, seatsWaiting, seatEvents, JKEY } from './judge.js';
import { blockStart, genesisWrites, activeFrom, actOf, ballotsFor, ballotOf, charterOf, everyOf, openOf } from './rules.js';
import { balanceOf, supplyOf, amountsOf, cutsOf } from './faber.js';
import { hostOf, admit, messagesRecord, waitingOf, fateOf, settle } from './messages.js';
import { linkOf, linksOfProgram } from './links.js';
import { GROUPS } from './limits.js';

/** What a block's start and its orders are given of the block: its height, its draw (null: none) when they ask for it, the chain's params, and what the block's start (rules.js) leaves (started): the count of the active and, on chain version 6, the groups' budgets. */
function drawContext(height, draw, params) {
  return { height, params, active: 0, meter: null, uses: 0, seed() { if (draw === null) throw new NoDraw(); this.uses++; return draw; } };
}

/** The chain's own work at the start of a block (rules.js blockStart), given ctx and told to it; null on chain version 1. On version 8 it may ask for the draw: an inbox that says so (messages.js lotOf). */
function started(ctx, state, registry) {
  if (!ctx.params.rules) return null;
  const start = blockStart(state, registry, ctx.params, ctx.height, ctx.params.version >= CHAIN.senders ? () => ctx.seed() : null);
  ctx.active = start.active; ctx.meter = start.meter;
  return start;
}

/** The author of every block is one fixed participant. */
export const fixedAuthor = (pub) => Object.freeze({ authorOf: () => pub });

/** A storage in memory: texts by name. */
export class MemoryStorage {
  #m = new Map();
  async get(name) { return this.#m.get(name); }
  async put(name, text) { this.#m.set(name, text); }
  async delete(name) { this.#m.delete(name); }
  async list(prefix) { return [...this.#m.keys()].filter((k) => k.startsWith(prefix)).sort(); }
  /** Characters held, by name prefix (for measurements). */
  size(prefix = '') { let n = 0; for (const [k, v] of this.#m) if (k.startsWith(prefix)) n += v.length; return n; }
}

const blockName = (h) => 'block/' + String(h).padStart(12, '0');
const SNAPSHOT = 'snapshot';
const TALLY = 'tally'; // the count of seats (participation) at the snapshot's height, beside it
const VERIFIED_KEEP = 200000;
/** The author's turns (THE TURNS, at the top): from which version of the chain, and for how many blocks after one that could not hold all that waited. */
const TURNS = Object.freeze({ chain: 8, blocks: 8 });

export class Node {
  #state = new StateStore();
  #registry;
  #genesis; #genesisHash; #authority; #crypto; #signer; #storage; #params;
  #blocks = []; // texts of the blocks held: #blocks[i] is block #base + 1 + i
  #base = 0;
  #head;
  #queue = []; // {order, hash}, first in first out
  #pending = new Map(); // signer -> orders of theirs in the queue
  #held = new Map(); // chain version 6: hash of an order in the queue -> blocks this node, their author, held it back as the first of its group
  #served = new Map(); // chain version 6: signer -> the block this node last took a call of theirs in (inTurns)
  #crowded = false; // chain version 6: did the last block this node made hold back an order of a group with no budget left
  #turnsTo = 0; // chain version 8: the last block this node makes in turns without trying first in, first out (THE TURNS)
  #verified = new Set(); // hashes of orders whose signature this node checked
  #loading = false;
  #turn = Promise.resolve(); // the node's queue of operations
  #seats = new Map(); // participant -> [drawn, voted, replaced], from the blocks run since #since
  #since = 0;
  /** What this node did: blocks authored (those made twice too) and checked, blocks refused, orders dropped. */
  stats = { authored: 0, twice: 0, checked: 0, refused: 0, dropped: 0 };

  constructor(key, o) {
    if (key !== SECRET) throw new Error('a Node is made by Node.create() or Node.load()');
    const why = genesisShape(o.genesis);
    if (why) throw new Error('not a genesis of this chain: ' + why);
    this.#genesis = o.genesis;
    this.#genesisHash = genesisHash(o.genesis);
    this.#params = chainParams(o.genesis);
    this.#authority = o.authority || fixedAuthor(o.genesis.author);
    this.#crypto = o.crypto || ed25519;
    this.#signer = o.signer || null;
    this.#storage = o.storage || null;
    this.#registry = this.#newRegistry();
    // block 0: the seed programs of the genesis, owned by the chain (version 2: and its charter)
    this.#state.apply(this.#registry.seedWrites(o.genesis.seeds, this.#params.faber));
    if (this.#params.rules) this.#state.apply(genesisWrites(o.genesis));
    this.#head = { height: 0, hash: this.#genesisHash, state: this.#state.digest() };
  }

  /** The registry over the node's state; on chain version 5 the state also keeps the store as the last block left it. */
  #newRegistry() {
    if (this.#params.version >= 5) this.#state.keepPrevious();
    return new Registry(this.#state, this.#params.eras, { faber: this.#params.faber, copies: this.#params.copies });
  }

  static async create(o) { return new Node(SECRET, o); }

  get head() { return { ...this.#head }; }
  get genesisHash() { return this.#genesisHash; }
  get params() { return this.#params; }
  get queueLength() { return this.#queue.length; }
  /** The state digest's work so far: {leaves, buckets, nodes} hashed. */
  get digestWork() { return { ...this.#state.work }; }
  /** Keys in the state (the programs' and the chain's). */
  get stateSize() { return this.#state.size; }
  /** A key of the state, read as the box reads it (for tests and views). */
  read(key) { return this.#state.get(key); }
  blockText(height) { return height > this.#base && height <= this.#base + this.#blocks.length ? this.#blocks[height - this.#base - 1] : undefined; }
  /** The heights of the blocks this node holds: from .. to. */
  get held() { return { from: this.#base + 1, to: this.#base + this.#blocks.length }; }

  async #checkSignature(o, h) {
    if (this.#verified.has(h)) return true;
    let ok = true;
    for (const [pub, sig, text] of orderSignatures(o, this.#genesisHash)) if (!(await this.#crypto.verify(pub, sig, text))) { ok = false; break; }
    if (ok) { if (this.#verified.size >= VERIFIED_KEEP) this.#verified.clear(); this.#verified.add(h); }
    return ok;
  }

  /** Runs fn when every operation asked before it has ended. */
  #inTurn(fn) {
    const p = this.#turn.then(fn);
    this.#turn = p.then(() => {}, () => {});
    return p;
  }

  submit(o) { return this.#inTurn(() => this.#submit(o)); }
  author() { return this.#inTurn(() => this.#author()); }
  receive(text) { return this.#inTurn(() => this.#receive(text)); }
  saveSnapshot() { return this.#inTurn(() => this.#saveSnapshot()); }
  view(program, entry, input = 'null', caller = null, id = null) { return this.#inTurn(() => this.#view(program, entry, input, caller, id)); }
  waiting(pub) { return this.#inTurn(() => waitingFor(this.#state, this.#registry, pub)); }
  proposal(n) { return this.#inTurn(() => proposalOf(this.#state, n)); }
  versions(full) { return this.#inTurn(() => this.#registry.versions(full)); }
  inventor(full) { return this.#inTurn(() => this.#registry.inventor(full)); }
  validator(pub) {
    return this.#inTurn(() => {
      const d = this.#state.get(JKEY.delegate(pub));
      return { enrolled: this.#state.get(JKEY.validator(pub)) !== undefined, delegate: d === undefined ? null : parseCanon(d), delegateOf: delegateOf(this.#state, pub) };
    });
  }
  nextSeq(pub) { return this.#inTurn(() => lastSeq(this.#state, pub) + 1 + (this.#pending.get(pub) || 0)); }
  queued(pub) { return this.#inTurn(() => this.#queue.filter((q) => q.order.signer === pub).map((q) => parseCanon(canon(q.order)))); }
  proposalsBy(pub) { return this.#inTurn(() => proposalsOf(this.#state, pub)); }
  active(pub = null) {
    return this.#inTurn(() => {
      const at = this.#head.height + 1, W = this.#params.window;
      if (pub === null) return { at, count: this.#params.rules ? activeFrom(this.#state, at, W, false).count : 0, window: W };
      const rec = this.#params.rules ? actOf(this.#state, pub) : null;
      return { at, active: rec !== null && rec.last >= at - W, last: rec === null ? null : rec.last };
    });
  }
  activeList() {
    return this.#inTurn(() => {
      const at = this.#head.height + 1;
      if (!this.#params.rules) return { at, count: 0, participants: [] };
      return { at, ...activeFrom(this.#state, at, this.#params.window, true) };
    });
  }
  ballots(pub) { return this.#inTurn(() => (this.#params.rules ? ballotsFor(this.#state, this.#registry, pub, this.#params.window) : [])); }
  ballot(n, pub) { return this.#inTurn(() => ballotOf(this.#state, n, pub)); }
  charter() { return this.#inTurn(() => charterOf(this.#state)); }
  rules() { return this.#inTurn(() => ({ every: everyOf(this.#state), open: openOf(this.#state) })); }
  balance(pub) { return this.#inTurn(() => (this.#params.faber ? balanceOf(this.#state, pub) : null)); }
  supply() { return this.#inTurn(() => (this.#params.faber ? supplyOf(this.#state) : null)); }
  amounts() { return this.#inTurn(() => (this.#params.faber ? amountsOf(this.#state) : null)); }
  messages(program) { return this.#inTurn(() => waitingOf(this.#state, program)); }
  sent(program, n) { return this.#inTurn(() => fateOf(this.#state, program, n)); }
  link(a, b) { return this.#inTurn(() => (this.#params.version >= 6 ? linkOf(this.#state, a, b) : null)); }
  links(program) { return this.#inTurn(() => (this.#params.version >= 6 ? linksOfProgram(this.#state, program) : null)); }
  participation(pub) {
    return this.#inTurn(() => {
      const t = this.#seats.get(pub) || [0, 0, 0];
      const out = { drawn: t[0], voted: t[1], replaced: t[2], waiting: seatsWaiting(this.#state, pub), since: this.#since };
      if (this.#params.faber) out.cuts = cutsOf(this.#state, pub); // from the state: every node gives the same
      return out;
    });
  }

  /** The seats an order taken in a block gave or took (judge.js seatEvents), counted once the block is the head. */
  #count(events) {
    for (const [pub, what] of events) {
      let t = this.#seats.get(pub);
      if (t === undefined) { t = [0, 0, 0]; this.#seats.set(pub, t); }
      t[what === 'drawn' ? 0 : what === 'voted' ? 1 : 2]++;
    }
  }

  // ---------------------------------------------------------------- the queue

  async #submit(o) {
    const why = orderShape(o, this.#params.version, this.#params.faber);
    if (why) return { ok: false, why: 'shape', text: why };
    let text;
    try { text = canon(o); } catch (e) { return { ok: false, why: 'shape', text: e.message }; }
    if (text.length > CHAIN.orderText) return { ok: false, why: 'too long' };
    const h = orderHash(o);
    if (!(await this.#checkSignature(o, h))) return { ok: false, why: 'signature' };
    const expected = lastSeq(this.#state, o.signer) + 1 + (this.#pending.get(o.signer) || 0);
    if (o.seq < expected) return { ok: false, why: 'replay', expected };
    if (o.seq > expected) return { ok: false, why: 'gap', expected };
    if (isViewCall(this.#registry, o)) return { ok: false, why: 'view', text: 'a call of a reading entry is no order: ask node.view()' };
    this.#queue.push({ order: parseCanon(text), hash: h });
    this.#pending.set(o.signer, (this.#pending.get(o.signer) || 0) + 1);
    return { ok: true, hash: h };
  }

  #dropFromQueue(hashes) {
    if (!hashes.size) return;
    const kept = [];
    this.#pending.clear();
    for (const q of this.#queue) {
      if (hashes.has(q.hash) || q.order.seq <= lastSeq(this.#state, q.order.signer)) continue;
      kept.push(q);
      this.#pending.set(q.order.signer, (this.#pending.get(q.order.signer) || 0) + 1);
    }
    this.#queue = kept;
  }

  // ---------------------------------------------------------------- authoring

  async #author() {
    const height = this.#head.height + 1;
    if (this.#signer === null || this.#authority.authorOf(height) !== this.#signer.pub) throw new Error('this node is not the author of block ' + height);
    const state = this.#state, P = this.#params;
    // the block's draw, signed before any order runs (it holds nothing an order chooses); kept in
    // the block only when an order taken drew
    const draws = P.version >= CHAIN.senders || this.#queue.some((q) => q.order.kind === 'propose' || q.order.kind === 'replace' || q.order.kind === 'review');
    const draw = draws ? await this.#signer.sign(drawText(this.#genesisHash, height)) : null;
    const turns = P.version >= TURNS.chain;
    let made, full, twice = false, b, h, text;
    state.begin();
    try {
      made = this.#take(height, draw, this.#crowded || (turns && height <= this.#turnsTo));
      full = made.full;
      // chain version 8: what waits does not fit and other orders come first in turns: the block is made again, in turns
      if (turns && full && !made.turns && this.#inTurns(height, null).some((q, i) => i <= made.seen && q !== this.#queue[i])) {
        state.rollback();
        state.begin();
        made = this.#take(height, draw, twice = true);
      }
      const { start, ctx, orders, receipts, fuel } = made, { messages: mail, links } = this.#settle(height, start, ctx);
      b = { author: this.#signer.pub, fuel, height, orders, prev: this.#head.hash, receipts, state: state.digest() };
      if (mail !== undefined) b.messages = mail;
      if (links !== undefined) b.links = links;
      if (ctx.uses > 0) b.draw = draw;
      if (start !== null && start.ran.length) b.rules = start.ran;
      h = blockHash(b);
      b.sig = await this.#signer.sign(blockSigText(h));
      text = blockText(b);
      await this.#store(height, text);
    } catch (e) {
      state.rollback();
      throw e;
    }
    state.commit();
    this.#took(height, h, b.state, text);
    this.#held = made.held;
    this.#crowded = made.crowded;
    if (full) this.#turnsTo = height + TURNS.blocks;
    for (const signer of made.served) this.#served.set(signer, height);
    for (const [signer, at] of this.#served) if (at < height - GROUPS.patience) this.#served.delete(signer);
    this.#count(made.events);
    this.#dropFromQueue(made.gone);
    this.stats.authored++; this.stats.dropped += made.dropped.length;
    if (twice) this.stats.twice++;
    return { ok: true, text, height, hash: h, orders: b.orders.length, left: this.#queue.length, dropped: made.dropped, fuel: b.fuel };
  }

  /**
   * One attempt at the orders of a block, on the open state: the block's start, then the queue, first in first out or in
   * turns, until an order finds no room in the block's fuel. It changes the open state alone, so that rolling that back
   * undoes it whole; what the node is to remember of it comes back with the orders taken. full: an order found no room, the one after `seen` others of the line.
   */
  #take(height, draw, turns) {
    const state = this.#state, P = this.#params, orders = [], receipts = [], gone = new Set(), dropped = [], events = [], served = [];
    // version 2: the chain's own work at the start of the block, before its orders
    const ctx = drawContext(height, draw, P), start = started(ctx, state, this.#registry);
    const line = turns ? this.#inTurns(height, start.meter) : this.#queue;
    // chain version 6: the signers with an order that waits for its group's next budget (their later orders wait with
    // it), the groups with no more room, and what is known of the orders held
    const waits = new Set(), spent = new Map(), held = new Map();
    let fuel = 0, seen = 0, full = false;
    for (; seen < line.length; seen++) {
      const q = line[seen], o = q.order;
      if (waits.has(o.signer)) { if (this.#held.has(q.hash)) held.set(q.hash, this.#held.get(q.hash)); continue; }
      const last = lastSeq(state, o.signer);
      if (o.seq !== last + 1) { gone.add(q.hash); dropped.push({ hash: q.hash, why: o.seq <= last ? 'replay' : 'gap' }); continue; }
      if (isViewCall(this.#registry, o)) { gone.add(q.hash); dropped.push({ hash: q.hash, why: 'view' }); continue; }
      const uses = ctx.uses, group = start !== null && start.meter && o.kind === 'call' ? this.#laneOf(start.meter, o) : null, tries = spent.get(group) || 0;
      if (group !== null && tries >= GROUPS.tries) { waits.add(o.signer); continue; }
      const r = runOrder(state, this.#registry, o, ctx);
      // chain version 6: its group's budget of the block is spent: it waits. The first order of a group that finds too
      // little waits too, GROUPS.patience blocks for a budget the group's messages and rules did not touch; then it ends
      const waited = this.#held.get(q.hash) || 0;
      if (r.late || (r.cut && waited < GROUPS.patience)) {
        if (r.undo) state.apply(r.undo);
        waits.add(o.signer); spent.set(group, tries + 1); held.set(q.hash, r.late ? waited : waited + 1);
        continue;
      }
      if (fuel + r.receipt.fuel > P.orderFuel) {
        ctx.uses = uses; // an order not taken drew nothing
        if (r.undo) state.apply(r.undo); // and made no starting amount
        // an order that no block could hold is dropped, never left to stop the queue for ever
        // (none can be made today: chain.js maxOrderFuel, tested)
        if (orders.length === 0) { gone.add(q.hash); dropped.push({ hash: q.hash, why: 'too much fuel' }); continue; }
        full = true;
        break; // the next order would pass the block's fuel: it waits, and the block ends with it (THE TURNS)
      }
      state.apply(r.writes);
      if (r.take) r.take();
      orders.push(o); receipts.push(r.receipt); gone.add(q.hash);
      if (r.group !== undefined) served.push(o.signer);
      events.push(...seatEvents(o, r));
      if (r.messages) start.mail.outbox.push(...r.messages);
      fuel += r.receipt.fuel;
    }
    return { start, ctx, orders, receipts, fuel, gone, dropped, events, served, held, crowded: waits.size > 0, turns, full, seen };
  }

  /**
   * The end of a block, after its orders: version 5, the messages sent enter their receivers' queues or are refused;
   * version 6, the links change too; version 8, a full inbox that names its senders gives its places by the block's draw
   * (ctx.seed). The block's records of both, {messages, links} (undefined: nothing to say).
   */
  #settle(height, start, ctx) {
    const V = this.#params.version;
    if (V >= 6) return settle(this.#state, this.#registry, height, start.mail, V >= CHAIN.senders ? () => ctx.seed() : null);
    return V >= 5 ? { messages: messagesRecord(start.mail, admit(this.#state, this.#registry, height, start.mail.outbox)) } : {};
  }

  /**
   * The queue in turns (THE TURNS, at the top): the first order of every signer, then the second of each, and so on, each
   * round in the order they arrived. After a block that held an order back for want of its group's budget, the first ones
   * give their places among themselves to who was served longest ago: a partner of a group that sends more than its
   * budget holds takes the turns that are left, never its mates' first one. On chain versions 6 and 7 all of them do; from
   * version 8 those that spend from one part of one group's budget, so what is held back in a group moves nobody outside it.
   */
  #inTurns(height, meter) {
    const count = new Map(), rounds = [];
    for (const q of this.#queue) {
      const n = count.get(q.order.signer) || 0;
      count.set(q.order.signer, n + 1);
      if (n === rounds.length) rounds.push([]);
      rounds[n].push(q);
    }
    if (this.#crowded && rounds.length) {
      const first = rounds[0], lanes = new Map(), at = (i) => { const t = this.#served.get(first[i].order.signer); return t === undefined || t < height - GROUPS.patience ? 0 : t; };
      for (let i = 0; i < first.length; i++) {
        const o = first[i].order, lane = this.#params.version < TURNS.chain ? 'all' : o.kind === 'call' ? this.#laneOf(meter, o) : null;
        if (lane === null) continue;
        if (!lanes.has(lane)) lanes.set(lane, []);
        lanes.get(lane).push(i);
      }
      rounds[0] = [...first];
      for (const places of lanes.values()) [...places].sort((i, j) => at(i) - at(j) || i - j).forEach((i, k) => { rounds[0][places[k]] = first[i]; });
    }
    return rounds.flat();
  }
  /** The part of a group's budget an order spends from, by name: the author counts what did not fit of each apart. */
  #laneOf(meter, o) { const g = meter.of(o.program); return g.id + '/' + meter.laneOf(g, o.signer); }

  /** The block into the storage (not while loading from it): before the head moves. */
  async #store(height, text) {
    if (this.#storage !== null && !this.#loading) await this.#storage.put(blockName(height), text);
  }
  #took(height, h, stateDigest, text) {
    this.#head = { height, hash: h, state: stateDigest };
    this.#blocks.push(text);
  }

  // ---------------------------------------------------------------- checking

  async #receive(text) {
    const refuse = (why, more = {}) => { this.stats.refused++; return { ok: false, height: this.#head.height + 1, why, ...more }; };
    const read = readBlock(text);
    if (read.bad) return refuse('text', { text: read.bad });
    const b = read.block, height = this.#head.height + 1;
    if (b.height <= this.#head.height && this.blockText(b.height) === text) return { ok: true, height: b.height, hash: blockHash(b), known: true };
    if (b.height !== height) return refuse('height', { expected: height, got: b.height });
    if (b.prev !== this.#head.hash) return refuse('previous hash', { expected: this.#head.hash, got: b.prev });
    const author = this.#authority.authorOf(height);
    if (b.author !== author) return refuse('author', { expected: author, got: b.author });
    const h = blockHash(b);
    if (!(await this.#crypto.verify(b.author, b.sig, blockSigText(h)))) return refuse('signature', { text: 'the author\'s signature of the block' });
    if (b.draw !== undefined && !(await this.#crypto.verify(b.author, b.draw, drawText(this.#genesisHash, height)))) return refuse('draw', { text: 'the author\'s signature of the block\'s draw' });
    const P = this.#params;
    if (b.fuel > P.orderFuel) return refuse('fuel', { text: 'more than the block\'s fuel', expected: P.orderFuel, got: b.fuel });
    if (b.rules !== undefined && !P.rules) return refuse('rules', { text: 'a block of chain version 1 runs no rules by themselves' });
    if (b.messages !== undefined && P.version < 5) return refuse('messages', { text: 'programs send messages on chain version 5 only' });
    if (b.links !== undefined && P.version < 6) return refuse('links', { text: 'live links join programs from chain version 6 on' });
    const hashes = [];
    for (let i = 0; i < b.orders.length; i++) {
      const why = orderShape(b.orders[i], P.version, P.faber);
      if (why) return refuse('order', { index: i, text: why });
      if (canon(b.orders[i]).length > CHAIN.orderText) return refuse('order', { index: i, text: 'longer than an order may be' });
      hashes[i] = orderHash(b.orders[i]);
    }
    const sigs = await Promise.all(b.orders.map((o, i) => this.#checkSignature(o, hashes[i])));
    for (let i = 0; i < sigs.length; i++) if (!sigs[i]) return refuse('order', { index: i, text: 'the signature' });
    const state = this.#state, events = [];
    let digest = null;
    state.begin();
    try {
      let fuel = 0, refused = null;
      const ctx = drawContext(height, b.draw === undefined ? null : b.draw, P);
      let start = null;
      try { start = started(ctx, state, this.#registry); } catch (e) {
        if (!(e instanceof NoDraw)) throw e;
        refused = refuse('draw', { text: 'a message applied in this block is given a lot and the block carries no draw' });
      }
      if (start !== null && canon(start.ran.length ? start.ran : null) !== canon(b.rules === undefined ? null : b.rules)) {
        refused = refuse('rules', { text: 'the record of the rules that ran by themselves differs', expected: canon(b.rules === undefined ? [] : b.rules), got: canon(start.ran) });
      }
      for (let i = 0; i < b.orders.length && refused === null; i++) {
        const o = b.orders[i], last = lastSeq(state, o.signer);
        if (o.seq !== last + 1) { refused = refuse('order', { index: i, text: o.seq <= last ? 'a replay' : 'a gap', expected: last + 1, got: o.seq }); break; }
        if (isViewCall(this.#registry, o)) { refused = refuse('order', { index: i, text: 'a call of a reading entry is no order' }); break; }
        let r;
        try { r = runOrder(state, this.#registry, o, ctx); } catch (e) {
          if (!(e instanceof NoDraw)) throw e;
          refused = refuse('draw', { index: i, text: 'order ' + i + ' draws and the block carries no draw' });
          break;
        }
        if (r.late) { refused = refuse('group', { index: i, text: 'order ' + i + ' does not fit: ' + r.text }); break; }
        const want = b.receipts[i];
        for (const f of RECEIPT_FIELDS) if (r.receipt[f] !== want[f]) { refused = refuse('receipt', { index: i, field: f, expected: want[f], got: r.receipt[f], text: 'receipt ' + i + ' differs in ' + f }); break; }
        if (refused !== null) break;
        state.apply(r.writes);
        if (r.take) r.take();
        events.push(...seatEvents(o, r));
        if (r.messages) start.mail.outbox.push(...r.messages);
        fuel += r.receipt.fuel;
      }
      if (refused === null && P.version >= 5) {
        let ends = null;
        try { ends = this.#settle(height, start, ctx); } catch (e) {
          if (!(e instanceof NoDraw)) throw e;
          refused = refuse('draw', { text: 'the places of an inbox are drawn and the block carries no draw' });
        }
        for (const what of ends === null ? [] : ['messages', 'links']) {
          const got = canon(ends[what] === undefined ? null : ends[what]), want = canon(b[what] === undefined ? null : b[what]);
          if (got !== want && refused === null) refused = refuse(what, { text: 'the record of the block\'s ' + what + ' differs', expected: want, got });
        }
      }
      if (refused === null && fuel !== b.fuel) refused = refuse('fuel', { expected: b.fuel, got: fuel, text: 'the block\'s fuel is not the sum of its receipts' });
      if (refused === null && b.draw !== undefined && ctx.uses === 0) refused = refuse('draw', { text: 'the block carries a draw that nothing in it made' });
      if (refused === null) { digest = state.digest(); if (digest !== b.state) refused = refuse('state digest', { expected: b.state, got: digest }); }
      if (refused !== null) { state.rollback(); return refused; }
      await this.#store(height, text);
    } catch (e) {
      if (state.open) state.rollback();
      throw e;
    }
    state.commit();
    this.#took(height, h, digest, text);
    this.#count(events);
    this.#dropFromQueue(new Set(hashes));
    this.stats.checked++;
    return { ok: true, height, hash: h };
  }

  // ---------------------------------------------------------------- views

  /** Runs a reading entry of a program in force (or of a fixed id) on the state at the head: the box's result. */
  #view(program, entry, input, caller, id) {
    if (caller !== null && !isParticipant(caller)) return { ending: ENDING.refused, reason: REASON_V2.contextInvalid, result: '', text: 'a caller is a participant (64 hex digits) or none' };
    const f = this.#registry.find(program, id, 0, caller);
    if (f.reason !== undefined) return { ending: ENDING.refused, reason: f.reason, result: '', text: reasonText(f.reason) };
    if (!f.program.views.includes(entry)) return { ending: ENDING.refused, reason: REASON_V2.noEntry, result: '', text: 'not a reading entry of the program' };
    return run(f.program, input, { ...hostOf(this.#state, this.#registry, f, caller, false, true, this.#head.height), fuel: CHAIN.callFuel, memory: CHAIN.callMemory, signer: caller, caller, entry });
  }

  // ---------------------------------------------------------------- saving and loading

  /** The text of a snapshot of the state at the head (not while a block is being made or checked). */
  snapshotText() {
    if (this.#state.open) throw new Error('a block is being made or checked: its state is not the head\'s');
    return canon({ chain: this.#genesisHash, hash: this.#head.hash, height: this.#head.height, pairs: this.#state.pairs(), state: this.#head.state });
  }

  async #saveSnapshot() {
    if (this.#storage === null) throw new Error('this node has no storage');
    const height = this.#head.height, text = this.snapshotText();
    const seats = [...this.#seats.keys()].sort().map((p) => [p, ...this.#seats.get(p)]);
    await this.#storage.put(TALLY, canon({ height, seats, since: this.#since }));
    await this.#storage.put(SNAPSHOT, text);
    for (const name of await this.#storage.list('block/')) if (Number(name.slice(6)) <= height) await this.#storage.delete(name);
    return { height, characters: text.length };
  }

  /** A node from a storage: its snapshot (checked against its state digest) and the blocks after it, each checked again. */
  static async load(o) {
    const node = new Node(SECRET, o);
    await node.#loadFrom(o.storage);
    return node;
  }

  async #loadFrom(storage) {
    const text = await storage.get(SNAPSHOT);
    if (text !== undefined) {
      const s = parseCanon(text);
      if (s === null || !hasFields(s, ['chain', 'hash', 'height', 'pairs', 'state']) || s.chain !== this.#genesisHash || !isHash(s.hash)) throw new Error('the snapshot is damaged or of another chain');
      this.#state = StateStore.fromPairs(s.pairs);
      this.#registry = this.#newRegistry();
      const digest = this.#state.digest();
      if (digest !== s.state) throw new Error('the snapshot\'s state does not give its state digest');
      this.#head = { height: s.height, hash: s.hash, state: digest };
      this.#base = s.height;
      // the count of seats kept beside this snapshot, else counted from it
      const t = await storage.get(TALLY), tally = t === undefined ? null : parseCanon(t);
      this.#since = s.height;
      if (tally !== null && hasFields(tally, ['height', 'seats', 'since']) && tally.height === s.height) {
        for (const [p, d, v, r] of tally.seats) this.#seats.set(p, [d, v, r]);
        this.#since = tally.since;
      }
    }
    this.#loading = true;
    try {
      for (const name of await storage.list('block/')) {
        const h = Number(name.slice(6));
        if (h <= this.#head.height) continue;
        const r = await this.#receive(await storage.get(name));
        if (!r.ok) throw new Error('block ' + h + ' of the storage is refused: ' + r.why + (r.text ? ' (' + r.text + ')' : ''));
      }
    } finally { this.#loading = false; }
  }
}
const SECRET = Object.freeze({});
