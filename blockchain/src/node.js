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
//   node.listen(fn)              fn is told, after each block this node ran, what its orders answered, and which were left behind with a branch (listen, below); outside the chain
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
// The author is behind an interface, authority.authorOf(height) -> participant: up to chain version 8 one
// fixed participant authors every block (fixedAuthor). The storage is any object with async get,
// put, delete and list(prefix) of texts by name (MemoryStorage). Nothing here uses a clock: a node
// does what it is asked when it is asked, so its tests need no time at all.
//
// CHAIN VERSION 9 (keepers.js: who writes; branches.js: which of two branches; past.js: what is kept). `authority` counts for nothing:
//   Node.create({..., clock?})   clock(): milliseconds since 1970, the caller's. A block more than KEEPERS.ahead seconds ahead of it is refused
//                                for now ('future'); without one, no block is
//   node.waitOf(pub)             the seconds that must lie between the last block's and the next one for pub to write it
//   node.last                    the head as branches are weighed: {at, author, hash, height, holders, marks, turns: {at, by, first, lot, seed}, wait}
//   await node.author({at?, chars?})   the next block, by this node's signer. at: its second (the clock's, or the first it may write at); chars: the most
//                                characters of its orders. {ok: false, why: 'turn' | 'second', ...} when it may not write it; it carries the marks the node heard
//   await node.receive(text, {silent?})   refuses besides with why 'second', 'turn', 'future' and 'marks'; silent(seconds): has the caller seen the silence the
//                                writer had to wait for? 'early' when it says no
//   node.seqs(pub)               {last, next}: the last sequence number a block holds of pub's orders, and the one its next order takes; node.waitingBy: [[pub, orders in the queue, their characters]];
//                                await node.checkOrder(order): '' when its shape, length and signature are good, whatever its number, else why not;
//                                node.heldAs(seq): the hash of this node's signer's order of that number in the blocks it ran (the last KEEPERS.own), or undefined
//   node.unsaved                 what its storage refused to write and has not written since: a list of errors, [] when all is saved. Whatever a storage throws is marked: error.storage === true
//   await node.signedBlock(text) {at, author, hash, height} of a block signed by its writer, read and not compared with any chain, or null
//   await node.mark(height)      this node's signer's mark of that milestone {hash, height, land, sig}, or null (it is a land's, or that of the writer of the milestone, and never of the block of a copy this
//                                node took and did not run); await node.hear(mark) takes another's: {ok, why?}; node.marksOf(height): the lands whose marks of it are known
//   node.hashAt(height)          of a block it knows, or that its state names (keepers.js pointsOf); node.blockText(height) only of the last few: await node.block(height) reads the others from the storage
//   node.marksAfter(from, to)    the marks it knows of its milestones in those blocks: [[height, [{land, sig}, ...]], ...]
//   await node.weigh(texts, marks?, by?)   marks: as marksAfter gives them, of that branch; by: {line, to} as branches.js bound takes them. The consecutive blocks of a branch that begins at a block of this chain, read and not run: {ok: false, why} ('apart': no
//                                block of the last KEEPERS.back is before them; 'known'; 'next': they go on from the head: receive them) or
//                                {ok: true, wins, by, fork, lands, blocks, stop, there}: does it win (branches.js), by which rule ('line' first), why it ends before its last text, and does it hold the copy `to`
//   await node.tryBranch(w)      runs one that wins, on a state of its own, while this node goes on: {step(n) -> {done, ok, why, ran, of}}, n blocks a step
//   await node.goTo(run, by?)    moves to it once it ran whole and still wins: {ok, why?, fork, blocks, seconds, back: [hashes of orders that wait again],
//                                lost: [{hash, seq, signer, why}]}. A branch with a block that fails changes nothing, and that block is not run again
//   await node.copy(height, state?)   a copy of the World at that point of its chain (shelf.js): {block, marks: those it knows, state}, or null when it is not kept; state: false: without it
//   await node.copyOf(copy)      reads one (shelf.js readCopy; why besides: 'future'); await node.takeCopy(read) goes on from it: {ok, back, lost, blocks, seconds: how much farther its head is, alone: {blocks, seconds}
//                                of the chain left after the last point both are known to hold, or null when none is}. The chain left is kept until await node.settle(last): the line was read anew, and `last` is its last copy. true: this
//                                node went back to the chain it had left, which holds that copy when the other does not
// A node of version 9 with a storage keeps its state there by itself (past.js) and opens again, Node.load, without running more than the blocks since.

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
import { GROUPS, KEEPERS } from './limits.js';
import { KKEY, holdersOf, markText, marksShape, milestoneOf, openTurn, pointsOf, turnsOf, waitOf } from './keepers.js';
import { bound, factOf, milestoneBefore, proven, readBranch, weigh } from './branches.js';
import { Past, watched } from './past.js';
import { readCopy } from './shelf.js';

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
const SIGNED = '"sig":"",'.length + 128; // what the signature adds to the text of a block
const SNAPSHOT = 'snapshot';
const TALLY = 'tally'; // the count of seats (participation) at the snapshot's height, beside it
const VERIFIED_KEEP = 200000;
const FAILED_KEEP = 1024; // chain version 9: blocks that failed when a branch was run, the last ones
const ANSWERS_KEEP = 128; // chain version 9: blocks of a branch whose orders' answers are told when the node goes to it, the last ones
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
  #clock = null; // chain version 9: the caller's clock, or null
  #past = null; // chain version 9: what is kept of the blocks behind the head (past.js)
  #marks = new Map(); // chain version 9: height of a milestone -> {hash, sigs: land -> signature}, the last KEEPERS.marks
  #failed = new Set(); // chain version 9: hashes of blocks of other branches that failed when they were run
  #ran = null; // of a branch being run: the hashes of the orders of its blocks
  #mine = new Map(); #me = null; // chain version 9: of this node's signer's last orders in blocks it ran, their numbers and hashes; whose they are
  #named = null; // chain version 9: {hash, points}: the points its state names, read at the head `hash`: Map(height -> hash)
  #ear = null; // who is told what the orders of each block answered (listen)
  #answers = null; // of a branch being run: what the orders of its last blocks answered, told when the node goes to it
  #left = null; // chain version 9: the chain left for a copy, until the line was read anew: {head, marks, mine, past, registry, seats, since, state}
  /** What this node did: blocks authored (those made twice too) and checked, blocks refused, orders dropped. */
  stats = { authored: 0, twice: 0, checked: 0, refused: 0, dropped: 0 };

  constructor(key, o, branch = null) {
    if (key !== SECRET) throw new Error('a Node is made by Node.create() or Node.load()');
    if (branch !== null) { this.#asBranch(branch); return; }
    const why = genesisShape(o.genesis);
    if (why) throw new Error('not a genesis of this chain: ' + why);
    this.#genesis = o.genesis;
    this.#genesisHash = genesisHash(o.genesis);
    this.#params = chainParams(o.genesis);
    this.#authority = o.authority || fixedAuthor(o.genesis.author);
    this.#crypto = o.crypto || ed25519;
    this.#signer = o.signer || null;
    this.#storage = o.storage ? watched(o.storage) : null;
    this.#registry = this.#newRegistry();
    // block 0: the seed programs of the genesis, owned by the chain (version 2: and its charter)
    this.#state.apply(this.#registry.seedWrites(o.genesis.seeds, this.#params.faber));
    if (this.#params.rules) this.#state.apply(genesisWrites(o.genesis));
    this.#head = { height: 0, hash: this.#genesisHash, state: this.#state.digest() };
    this.#clock = o.clock || null;
    if (this.#turned) this.#past = new Past(this.#storage, new MemoryStorage(), this.#genesisHash, this.#factNow({ at: 0, author: o.genesis.author, hash: this.#genesisHash, height: 0, marks: null, wait: 0 }));
  }
  /** Is this chain one whose lands write the blocks by turns (chain version 9)? */
  get #turned() { return this.#params.version >= KEEPERS.chain; }

  /** The characters of an order this node takes into its queue: from chain version 9 on one that fits a block (KEEPERS.block). */
  get #longest() { return this.#turned ? KEEPERS.order : CHAIN.orderText; }

  /** The registry over the node's state; on chain version 5 the state also keeps the store as the last block left it. */
  #newRegistry() {
    if (this.#params.version >= 5) this.#state.keepPrevious();
    return new Registry(this.#state, this.#params.eras, { faber: this.#params.faber, copies: this.#params.copies, ...(this.#registry === undefined ? {} : { compiled: this.#registry.compiled }) });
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
  blockText(height) { if (this.#past !== null) return this.#past.textNow(height); return height > this.#base && height <= this.#base + this.#blocks.length ? this.#blocks[height - this.#base - 1] : undefined; }
  /** The heights of the blocks this node holds: from .. to. */
  get held() { if (this.#past !== null) return this.#past.held; return { from: this.#base + 1, to: this.#base + this.#blocks.length }; }

  async #checkSignature(o, h) {
    if (this.#verified.has(h)) return true;
    let ok = true;
    for (const [pub, sig, text] of orderSignatures(o, this.#genesisHash)) if (!(await this.#crypto.verify(pub, sig, text))) { ok = false; break; }
    if (ok) { if (this.#verified.size >= (this.#turned ? KEEPERS.verified : VERIFIED_KEEP)) this.#verified.clear(); this.#verified.add(h); }
    return ok;
  }

  /**
   * Tells fn(what), once the head has moved, what the orders of the blocks this node runs answered; one listener, null for
   * none. what is one of:
   *   {kind: 'block', height, hash, orders}: a block made or taken, on the head there was;
   *   {kind: 'branch', fork, left, blocks}: the node went to another branch after block `fork`: `left`, the hashes of the
   *     orders of the blocks it left, and `blocks`, the last ANSWERS_KEEP blocks of the branch, [{height, hash, orders}, ...];
   *   {kind: 'copy', height, hash}: its state is another one's copy: no block was run, so there are no answers.
   * orders: [{hash, signer, ending, reason, result, text}, ...] in the order of the block. It is no part of the chain: no
   * block, receipt or digest holds the result or the text, and the node keeps none of it. Blocks read again from the
   * storage are not told. fn may read the state (read()); what it throws stops nothing.
   */
  listen(fn) { this.#ear = fn; }
  #tell(what) {
    if (this.#answers !== null && what.kind === 'block') { this.#answers.push({ hash: what.hash, height: what.height, orders: what.orders }); if (this.#answers.length > ANSWERS_KEEP) this.#answers.shift(); }
    if (this.#ear === null || this.#loading) return;
    try { this.#ear(what); } catch (e) { this.lastError = e; }
  }

  /** Runs fn when every operation asked before it has ended. */
  #inTurn(fn) {
    const p = this.#turn.then(fn);
    this.#turn = p.then(() => {}, () => {});
    return p;
  }

  submit(o) { return this.#inTurn(() => this.#submit(o)); }
  author(o = {}) { return this.#inTurn(() => this.#author(o)); }
  receive(text, o = {}) { return this.#inTurn(() => this.#receive(text, o)); }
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
  seqs(pub) { const last = lastSeq(this.#state, pub); return { last, next: last + 1 + (this.#pending.get(pub) || 0) }; }
  heldAs(seq) { return this.#mine.get(seq); }
  get waitingBy() {
    const chars = new Map();
    for (const q of this.#queue) { q.chars ??= canon(q.order).length; chars.set(q.order.signer, (chars.get(q.order.signer) || 0) + q.chars); }
    return [...this.#pending].map(([pub, n]) => [pub, n, chars.get(pub) || 0]);
  }
  checkOrder(o) {
    return this.#inTurn(async () => {
      if (orderShape(o, this.#params.version, this.#params.faber)) return 'shape';
      try { if (canon(o).length > this.#longest) return 'too long'; } catch { return 'shape'; }
      return (await this.#checkSignature(o, orderHash(o))) ? '' : 'signature';
    });
  }
  async signedBlock(text) {
    const r = readBlock(text, this.#params.version);
    if (r.bad) return null;
    const { at, author, height, sig } = r.block, h = blockHash(r.block);
    return (await this.#crypto.verify(author, sig, blockSigText(h))) ? { at, author, hash: h, height } : null;
  }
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
  #count(events, by = 1) {
    for (const [pub, what] of events) {
      let t = this.#seats.get(pub);
      if (t === undefined) { t = [0, 0, 0]; this.#seats.set(pub, t); }
      t[what === 'drawn' ? 0 : what === 'voted' ? 1 : 2] += by;
    }
  }

  // ---------------------------------------------------------------- the queue

  async #submit(o) {
    const why = orderShape(o, this.#params.version, this.#params.faber);
    if (why) return { ok: false, why: 'shape', text: why };
    let text;
    try { text = canon(o); } catch (e) { return { ok: false, why: 'shape', text: e.message }; }
    if (text.length > this.#longest) return { ok: false, why: 'too long' };
    const clean = parseCanon(text);
    if (clean === null) return { ok: false, why: 'shape', text: 'no block could hold it: its lists and records nest too deep' };
    const h = orderHash(o);
    if (!(await this.#checkSignature(o, h))) return { ok: false, why: 'signature' };
    const expected = lastSeq(this.#state, o.signer) + 1 + (this.#pending.get(o.signer) || 0);
    if (o.seq < expected) return { ok: false, why: 'replay', expected };
    if (o.seq > expected) return { ok: false, why: 'gap', expected };
    if (isViewCall(this.#registry, o)) return { ok: false, why: 'view', text: 'a call of a reading entry is no order: ask node.view()' };
    this.#queue.push({ chars: text.length, order: clean, hash: h });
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

  async #author({ at, chars = null }) {
    const height = this.#head.height + 1;
    if (this.#signer === null || (!this.#turned && this.#authority.authorOf(height) !== this.#signer.pub)) throw new Error('this node is not the author of block ' + height);
    const state = this.#state, P = this.#params;
    let turn = this.#turned ? this.#ownTurn(height, at) : null;
    if (turn !== null && turn.why) return { ok: false, ...turn };
    // the block's draw, signed before any order runs (it holds nothing an order chooses); kept in
    // the block only when an order taken drew
    const draws = P.version >= CHAIN.senders || this.#queue.some((q) => q.order.kind === 'propose' || q.order.kind === 'replace' || q.order.kind === 'review');
    const draw = draws ? await this.#signer.sign(drawText(this.#genesisHash, height)) : null;
    const turns = P.version >= TURNS.chain;
    let made, full, twice = false, b, h, text, room = turn === null ? chars : Math.min(chars ?? KEEPERS.block, KEEPERS.block), tries = 0;
    const long = new Set(); // chain version 9: orders this block has no room for, not even alone (KEEPERS.block)
    state.begin();
    // (chain version 9: made again with fewer orders while the whole is longer than a block may be, KEEPERS.block)
    try { for (;;) {
      if (turn !== null) state.apply(turn.writes);
      made = this.#take(height, draw, twice || this.#crowded || (turns && height <= this.#turnsTo), room, long);
      full = made.full;
      // chain version 8: what waits does not fit and other orders come first in turns: the block is made again, in turns
      if (turns && full && !made.turns && this.#inTurns(height, null).some((q, i) => i <= made.seen && q !== this.#queue[i])) {
        state.rollback();
        state.begin();
        if (turn !== null) state.apply(turn.writes);
        made = this.#take(height, draw, twice = true, room, long);
      }
      const { start, ctx, orders, receipts, fuel } = made, { messages: mail, links } = this.#settle(height, start, ctx);
      b = { author: this.#signer.pub, fuel, height, orders, prev: this.#head.hash, receipts, state: state.digest() };
      if (mail !== undefined) b.messages = mail;
      if (links !== undefined) b.links = links;
      if (ctx.uses > 0) b.draw = draw;
      if (start !== null && start.ran.length) b.rules = start.ran;
      if (turn !== null) {
        b.at = turn.at; if (turn.marks !== undefined) b.marks = turn.marks;
        const over = blockText(b).length + SIGNED - KEEPERS.block, n = orders.length;
        if (over > 0 && (n > 0 || b.marks !== undefined)) {
          state.rollback(); state.begin();
          if (n <= 1 && b.marks !== undefined) turn = this.#ownTurn(height, turn.at, false); // the marks wait for the next block
          else if (n === 1) long.add(orderHash(orders[0]));
          else room = tries++ === 0 ? made.written - over : made.written >> 1;
          continue;
        }
      }
      h = blockHash(b);
      b.sig = await this.#signer.sign(blockSigText(h));
      text = blockText(b);
      await this.#store(height, text, h);
      break;
    } } catch (e) {
      state.rollback();
      throw e;
    }
    this.#took(height, h, b.state, text, turn === null ? null : factOf(b, h, turn.wait), state.commit(), made.events, b.orders);
    this.#held = made.held;
    this.#crowded = made.crowded;
    if (full) this.#turnsTo = height + TURNS.blocks;
    for (const signer of made.served) this.#served.set(signer, height);
    for (const [signer, at] of this.#served) if (at < height - GROUPS.patience) this.#served.delete(signer);
    this.#count(made.events);
    this.#dropFromQueue(made.gone);
    this.stats.authored++; this.stats.dropped += made.dropped.length;
    if (twice) this.stats.twice++;
    this.#tell({ kind: 'block', height, hash: h, orders: made.answers });
    if (turn !== null) await this.#keep();
    return { ok: true, text, height, hash: h, orders: b.orders.length, left: this.#queue.length, dropped: made.dropped, fuel: b.fuel };
  }

  /**
   * One attempt at the orders of a block, on the open state: the block's start, then the queue, first in first out or in
   * turns, until an order finds no room in the block's fuel. It changes the open state alone, so that rolling that back
   * undoes it whole; what the node is to remember of it comes back with the orders taken. full: an order found no room, the one after `seen` others of the line. long: the hashes of orders this block has no room for beside what its start did: they wait, and their signers' later ones.
   * written: the characters of the orders taken.
   */
  #take(height, draw, turns, chars, long) {
    let written = 0; // characters of the orders taken: a block nobody can be sent is a silence (chain version 9, the caller's limit)
    const state = this.#state, P = this.#params, orders = [], receipts = [], answers = [], gone = new Set(), dropped = [], events = [], served = [];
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
      if (long.has(q.hash)) { waits.add(o.signer); continue; }
      const n = chars === null ? 0 : canon(o).length;
      if (chars !== null && written + n > chars && orders.length > 0) { full = true; break; }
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
      written += n;
      state.apply(r.writes);
      if (r.take) r.take();
      orders.push(o); receipts.push(r.receipt); answers.push(answerOf(q.hash, o, r)); gone.add(q.hash);
      if (r.group !== undefined) served.push(o.signer);
      events.push(...seatEvents(o, r));
      if (r.messages) start.mail.outbox.push(...r.messages);
      fuel += r.receipt.fuel;
    }
    return { start, ctx, orders, receipts, answers, fuel, gone, dropped, events, served, held, crowded: waits.size > 0, turns, full, seen, written };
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
  async #store(height, text, h) {
    if (this.#loading) return;
    if (this.#past !== null) await this.#past.store(height, h, this.#head.hash, text);
    else if (this.#storage !== null) await this.#storage.put(blockName(height), text);
  }
  /** The block is the head. On chain version 9: its fact (branches.js), what it changed, and the seats it gave or took go behind it (past.js). */
  #took(height, h, stateDigest, text, fact = null, journal = null, events = [], orders = []) {
    this.#head = { height, hash: h, state: stateDigest };
    if (fact === null) { this.#blocks.push(text); return; }
    this.#past.take(this.#factNow(fact, events), text, journal, () => this.#state.pairs());
    if (this.#registry.compiled.size > KEEPERS.compiled) this.#registry.compiled.clear();
    const me = this.#me ?? (this.#signer === null ? null : this.#signer.pub);
    for (const o of orders) if (o.signer === me) { this.#mine.delete(o.seq); this.#mine.set(o.seq, orderHash(o)); if (this.#mine.size > KEEPERS.own) this.#mine.delete(this.#mine.keys().next().value); }
    for (const m of this.#marks.keys()) if (m <= height - KEEPERS.marks * KEEPERS.milestone) this.#marks.delete(m);
  }

  // ---------------------------------------------------------------- checking

  async #receive(text, { silent = null } = {}) {
    const refuse = (why, more = {}) => { this.stats.refused++; return { ok: false, height: this.#head.height + 1, why, ...more }; };
    const read = readBlock(text, this.#params.version);
    if (read.bad) return refuse('text', { text: read.bad });
    const b = read.block, height = this.#head.height + 1;
    if (this.#past !== null && b.height < height && this.#past.hashAt(b.height) === blockHash(b)) return { ok: true, height: b.height, hash: blockHash(b), known: true };
    if (b.height <= this.#head.height && this.blockText(b.height) === text) return { ok: true, height: b.height, hash: blockHash(b), known: true };
    if (b.height !== height) return refuse('height', { expected: height, got: b.height });
    if (b.prev !== this.#head.hash) return refuse('previous hash', { expected: this.#head.hash, got: b.prev });
    let turn = null;
    if (this.#turned) {
      const to = this.#lastSecond();
      if (to !== null && b.at > to && !this.#loading) return refuse('future', { text: 'more than ' + KEEPERS.ahead + ' s ahead of this node\'s clock', expected: to, got: b.at });
      turn = openTurn(this.#state, this.#params, this.#past.head.holders, b);
      if (turn.why) return refuse(turn.why, turn);
      // the caller's own clock has a say in a term taken from its writer (keeper.js): for now, and it is no fault of the block
      if (silent !== null && turn.wait > 1 && !silent(turn.wait)) return { ok: false, height, why: 'early', wait: turn.wait };
    } else {
      const author = this.#authority.authorOf(height);
      if (b.author !== author) return refuse('author', { expected: author, got: b.author });
    }
    const h = blockHash(b);
    if (!(await this.#crypto.verify(b.author, b.sig, blockSigText(h)))) return refuse('signature', { text: 'the author\'s signature of the block' });
    if (b.marks !== undefined) {
      const said = markText(this.#genesisHash, turn.milestone.height, turn.milestone.hash), good = await Promise.all(b.marks.map((m) => this.#crypto.verify(m.land, m.sig, said)));
      if (good.includes(false)) return refuse('marks', { text: 'the signature of a mark', index: good.indexOf(false) });
    }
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
    const state = this.#state, events = [], answers = [];
    let digest = null;
    state.begin();
    try {
      if (turn !== null) state.apply(turn.writes);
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
        answers.push(answerOf(hashes[i], o, r));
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
      await this.#store(height, text, h);
    } catch (e) {
      if (state.open) state.rollback();
      throw e;
    }
    this.#took(height, h, digest, text, turn === null ? null : factOf(b, h, turn.wait), state.commit(), events, b.orders);
    if (b.marks !== undefined) for (const m of b.marks) this.#heard(turn.milestone.height, turn.milestone.hash, m.land, m.sig);
    if (this.#ran !== null) for (const x of hashes) this.#ran.add(x);
    this.#count(events);
    this.#dropFromQueue(new Set(hashes));
    this.stats.checked++;
    this.#tell({ kind: 'block', height, hash: h, orders: answers });
    if (turn !== null) await this.#keep();
    return { ok: true, height, hash: h };
  }

  // ---------------------------------------------------------------- the turns, branches and states (chain version 9)

  /** The last second a block may say now, or null without a clock. */
  #lastSecond() { const s = this.#second(); return s === null ? null : s + KEEPERS.ahead; }
  #second() { return this.#clock === null ? null : Math.floor((this.#clock() - this.#params.t0) / 1000); }
  /** A block's fact as it is kept behind the head: with the turns after it and who holds a land then (the same list while nobody comes or goes). */
  #factNow(fact, events = [], was = this.#past === null ? null : this.#past.head) {
    const holders = holdersOf(this.#state, this.#params.keepers), term = turnsOf(this.#state);
    if (was !== null && was.turns !== null && term !== null && was.turns.first === term.first) term.lot = was.turns.lot;
    return { ...fact, holders: was !== null && was.holders.join() === holders.join() ? was.holders : holders, seats: events.length > 0 ? events : null, turns: term };
  }
  get last() { return this.#past.head; }
  get sizes() { return this.#past.sizes; }
  get unsaved() { return this.#storage === null ? [] : [...this.#storage.failing.values()].map((x) => x.error); }
  /** The second of a block of the last KEEPERS.back; the lands whose marks of the last milestone the blocks hold. */
  atOf(height) { const f = this.#past.fact(height); return f === undefined ? undefined : f.at; }
  /** The lot of the term a block is of. */
  lotAt(height) { const f = this.#past.fact(height); return f === undefined || f.turns === null ? [] : f.turns.lot; }
  get marksHeld() { const t = this.#state.get(KKEY.mark); return t === undefined ? [] : parseCanon(t).by; }
  hashAt(height) {
    if (this.#past === null) return undefined;
    const h = height === 0 ? this.#genesisHash : this.#past.hashAt(height), head = this.#past.head.hash;
    if (h !== undefined || height % KEEPERS.point !== 0) return h;
    if (this.#named === null || this.#named.hash !== head) this.#named = { hash: head, points: new Map(pointsOf(this.#state)) };
    return this.#named.points.get(height);
  }
  block(height) { return this.#inTurn(() => (this.#past === null ? this.blockText(height) : this.#past.text(height))); }
  waitOf(pub) { const f = this.#past.head; return waitOf(f.turns, f.holders, f.height + 1, pub, this.#params.author); }

  /** What this node's signer writes at the start of block `height`: {at, marks?, wait, writes}, or why it may not. marked: with the marks it heard. */
  #ownTurn(height, at, marked = true) {
    const f = this.#past.head, me = this.#signer.pub, wait = this.waitOf(me), m = milestoneOf(this.#state, height, f.hash);
    const second = at === undefined ? Math.max(f.at + wait, this.#second() || 0) : at, pool = m === null || !marked ? undefined : this.#marks.get(m.height);
    const marks = pool === undefined || pool.hash !== m.hash ? [] : [...pool.sigs].filter(([land]) => f.holders.includes(land) && !m.by.includes(land)).map(([land, sig]) => ({ land, sig })).sort((a, b) => (a.land < b.land ? -1 : 1));
    const more = marks.length > 0 ? { marks } : {};
    return { ...openTurn(this.#state, this.#params, f.holders, { at: second, author: me, height, prev: f.hash, ...more }), at: second, ...more };
  }

  #heard(height, h, land, sig) {
    let m = this.#marks.get(height);
    if (m === undefined || m.hash !== h) { m = { hash: h, sigs: new Map() }; this.#marks.set(height, m); }
    m.sigs.set(land, sig);
  }
  /** Is a mark one this node does not know yet, of a milestone of its chain and of a land? '' or why not; its signature is not looked at. */
  markNews(m) {
    if (!hasFields(m, ['hash', 'height', 'land', 'sig']) || marksShape([{ land: m.land, sig: m.sig }]) !== '') return 'shape';
    const f = typeof m.height === 'number' && m.height > 0 && m.height % KEEPERS.milestone === 0 && m.height > this.#head.height - KEEPERS.marks * KEEPERS.milestone ? this.#past.fact(m.height) : undefined;
    if (f === undefined || f.hash !== m.hash) return 'another block';
    if (!f.holders.includes(m.land) && f.author !== m.land) return 'no land';
    const pool = this.#marks.get(m.height);
    return pool !== undefined && pool.hash === m.hash && pool.sigs.has(m.land) ? 'known' : '';
  }
  hear(m) {
    return this.#inTurn(async () => {
      const why = this.markNews(m);
      if (why) return { ok: why === 'known', why };
      if (!(await this.#crypto.verify(m.land, m.sig, markText(this.#genesisHash, m.height, m.hash)))) return { ok: false, why: 'signature' };
      this.#heard(m.height, m.hash, m.land, m.sig);
      return { ok: true };
    });
  }
  mark(height) {
    return this.#inTurn(async () => {
      // (the first fact it has is of the genesis, of a copy it took, or far behind every milestone it is asked to mark)
      const f = height % KEEPERS.milestone !== 0 || height <= this.#past.oldest ? undefined : this.#past.fact(height);
      if (this.#signer === null || f === undefined || !(f.holders.includes(this.#signer.pub) || f.author === this.#signer.pub)) return null;
      const sig = await this.#signer.sign(markText(this.#genesisHash, height, f.hash));
      this.#heard(height, f.hash, this.#signer.pub, sig);
      return { hash: f.hash, height, land: this.#signer.pub, sig };
    });
  }
  /** The lands whose marks of the milestone at `height` this node knows. */
  marksOf(height) { const m = this.#marks.get(height); return m === undefined || m.hash !== this.hashAt(height) ? [] : [...m.sigs.keys()].sort(); }

  /** The storage keeps up with the head (past.js). A storage that fails here costs nothing that is saved: it is tried again at a later block. */
  async #keep() {
    if (this.#loading) return;
    try {
      if (this.#past.due) await this.#savePoint();
      await this.#past.letGo();
    } catch (e) { this.stats.unsaved = (this.stats.unsaved || 0) + 1; this.lastError = e; }
  }
  async #savePoint() {
    await this.#storage.put(TALLY, this.#tallyText());
    await this.#past.save(this.snapshotText());
  }
  #tallyText() { return canon({ height: this.#head.height, seats: [...this.#seats.keys()].sort().map((p) => [p, ...this.#seats.get(p)]), since: this.#since }); }

  /** A node that runs a branch of another's chain from one of its states on: it shares what never changes and keeps everything in memory. */
  #asBranch({ node, past, pairs, head }) {
    this.#genesis = node.#genesis; this.#genesisHash = node.#genesisHash; this.#params = node.#params; this.#crypto = node.#crypto;
    this.#authority = node.#authority; this.#signer = null; this.#storage = null; this.#verified = node.#verified; this.#ran = new Set(); this.#answers = []; this.#me = node.#signer === null ? null : node.#signer.pub;
    this.#state = StateStore.fromPairs(pairs);
    this.#registry = node.#registry; // for its compiled programs
    this.#registry = this.#newRegistry();
    this.#past = past;
    this.#head = { ...head, state: this.#state.digest() };
  }

  weigh(texts, marks = [], by = {}) { return this.#inTurn(() => this.#weigh(texts, marks, by)); }
  /** The marks this node knows of its milestones after block `from` up to block `to`: [[height, [{land, sig}, ...]], ...]. */
  marksAfter(from, to) {
    const out = [];
    for (let m = milestoneBefore(from + 1) + KEEPERS.milestone; m <= to; m += KEEPERS.milestone) {
      const x = this.#marks.get(m);
      if (x !== undefined && x.hash === this.hashAt(m)) out.push([m, [...x.sigs].map(([land, sig]) => ({ land, sig })).sort((a, b) => (a.land < b.land ? -1 : 1))]);
    }
    return out;
  }
  /** The lands whose marks of milestones after `fork` this node knows. */
  #standBy(fork) { const out = new Set(); for (const [m, x] of this.#marks) if (m > fork && x.hash === this.hashAt(m)) for (const land of x.sigs.keys()) out.add(land); return [...out]; }
  async #weigh(texts, marks, { line = [], to = null }) {
    let i = 0, first = null;
    for (; i < texts.length; i++) {
      const r = readBlock(texts[i], this.#params.version);
      if (r.bad) return { ok: false, why: 'text', text: r.bad };
      if (this.#past.hashAt(r.block.height) !== blockHash(r.block)) { first = r.block; break; }
    }
    if (first === null) return { ok: false, why: 'known' };
    const base = this.#past.fact(first.height - 1);
    if (base === undefined || base.hash !== first.prev || base.height < this.#head.height - KEEPERS.back) return { ok: false, why: 'apart' };
    if (base.height === this.#head.height) return { ok: false, why: 'next' };
    const read = readBranch(texts.slice(i), base, this.#params, this.#lastSecond(), (h) => this.#failed.has(h));
    // the marks that came with it, of milestones it holds: one of a land and a milestone, however often it was sent
    const said = new Map();
    for (const [m, list] of marks) { const x = m > base.height && m % KEEPERS.milestone === 0 ? read.blocks[m - base.height - 1] : undefined; if (x !== undefined) for (const k of list) if (base.holders.includes(k.land) && !said.has(m + k.land)) said.set(m + k.land, { hash: x.fact.hash, height: m, land: k.land, sig: k.sig }); }
    // what the line says, of the whole branch and then of what of it is signed well; a branch it sends this node to has nothing to win over
    const rule = (blocks) => bound(line, to, (h) => this.hashAt(h), (h) => (h <= base.height ? this.hashAt(h) : blocks[h - base.height - 1]?.fact.hash)), said1 = rule(read.blocks), ours = said1 === 'goes' ? [] : this.#past.after(base.height);
    if (said1 === 'stays') return { ok: true, blocks: [0, 0], by: 'line', fork: base.height, lands: [0, 0], later: read.later, list: [], marks: [], stop: read.why, there: false, wins: false };
    const p = await proven({ blocks: read.blocks, chain: this.#genesisHash, crypto: this.#crypto, fork: base.height, heard: this.#standBy(base.height), holders: base.holders, ours, said: [...said.values()] }), r = p.r;
    return { ok: true, blocks: r.blocks, marks: p.marks, by: said1 === '' ? r.by : 'line', fork: base.height, later: read.later, lands: r.lands, list: p.blocks.map((x) => x.text), stop: p.bad ? 'a signature that is not good' : read.why, there: to !== null && p.blocks[to.height - base.height - 1]?.fact.hash === to.hash, wins: r.theirs && (!p.bad || rule(p.blocks) === said1) };
  }

  tryBranch(w) {
    return this.#inTurn(async () => {
      const at = await this.#past.stateAt(w.fork, () => this.#state.pairs()), base = this.#past.fact(w.fork);
      if (at === null || base === undefined) return null;
      const pairs = at.pairs !== null ? at.pairs : new Node(SECRET, { genesis: this.#genesis, crypto: this.#crypto }).#state.pairs();
      const from = this.#past.fact(at.height), list = [];
      if (from === undefined) return null;
      // its own blocks between that state and the fork first
      for (let h = at.height + 1; h <= w.fork; h++) list.push(await this.#past.text(h));
      if (list.includes(undefined)) return null;
      const own = list.length, node = new Node(SECRET, null, { head: { hash: from.hash, height: at.height }, node: this, pairs, past: this.#past.fork(at.height, new MemoryStorage()) });
      list.push(...w.list);
      for (const k of w.marks) node.#heard(k.height, k.hash, k.land, k.sig);
      const run = { fork: w.fork, hash: base.hash, node, of: list.length, ok: true, ran: 0, why: '' };
      run.step = async (n) => {
        for (let i = 0; i < n && run.ok && run.ran < list.length; i++) {
          if (run.ran === own) { node.#ran.clear(); node.#answers = []; } // the orders of the branch alone
          const r = await node.receive(list[run.ran]);
          if (!r.ok) {
            run.ok = false; run.why = r.why + (r.text ? ': ' + r.text : '');
            if (run.ran >= own) { if (this.#failed.size >= FAILED_KEEP) this.#failed.delete(this.#failed.values().next().value); this.#failed.add(blockHash(parseCanon(list[run.ran]))); }
          } else { list[run.ran] = null; run.ran++; }
        }
        return { done: !run.ok || run.ran === list.length, of: run.of, ok: run.ok, ran: run.ran, why: run.why };
      };
      return run;
    });
  }

  goTo(run, { line = [], to = null } = {}) {
    return this.#inTurn(async () => {
      const P = this.#past, base = P.fact(run.fork), no = (why) => ({ ok: false, why });
      if (!run.ok || run.ran !== run.of) return no('not run');
      if (base === undefined || base.hash !== run.hash) return no('moved');
      const other = run.node, ours = P.after(run.fork), theirs = other.#past.after(run.fork), rule = bound(line, to, (h) => this.hashAt(h), (h) => other.hashAt(h));
      const r = weigh(rule === 'goes' ? [] : ours, theirs, run.fork, base.holders, [this.#standBy(run.fork), other.#standBy(run.fork)]);
      if (rule === 'stays' || !r.theirs) return no('no longer wins');
      const was = P.head, left = [];
      for (const f of ours) { const t = await P.text(f.height); if (t !== undefined) for (const o of parseCanon(t).orders) left.push({ hash: orderHash(o), order: o }); }
      await P.move(other.#past, run.fork, this.#storage === null ? '' : other.snapshotText());
      this.#state = other.#state; this.#registry = other.#registry; this.#head = other.#head;
      for (const f of ours) if (f.seats !== null) this.#count(f.seats, -1);
      for (const f of theirs) if (f.seats !== null) this.#count(f.seats);
      { const last = this.#signer === null ? 0 : lastSeq(this.#state, this.#signer.pub); for (const seq of this.#mine.keys()) if (seq > last) this.#mine.delete(seq); for (const [seq, x] of other.#mine) this.#mine.set(seq, x); }
      for (const [m, x] of other.#marks) for (const [land, sig] of x.sigs) this.#heard(m, x.hash, land, sig);
      const { back, lost } = this.#requeue(left, other.#ran);
      this.#tell({ kind: 'branch', blocks: other.#answers, fork: run.fork, left: left.map((q) => q.hash) });
      return { ok: true, back, blocks: ours.length, by: rule === 'goes' ? 'line' : r.by, fork: run.fork, lands: r.lands, lost, seconds: ours.length ? was.at - base.at : 0 };
    });
  }

  /** The queue again after the chain under it changed: `left`, orders of blocks left behind, before those that waited. {back, lost}. in: hashes of the orders the new blocks hold. */
  #requeue(left, held) {
    const next = new Map(), seen = new Set(), was = this.#queue, back = [], lost = [], first = left.length;
    this.#queue = []; this.#pending.clear(); this.#turnsTo = 0; this.#crowded = false;
    [...left, ...was].forEach((q, i) => {
      const o = q.order, expected = next.has(o.signer) ? next.get(o.signer) : lastSeq(this.#state, o.signer) + 1;
      if (seen.has(q.hash) || held.has(q.hash)) return;
      seen.add(q.hash);
      if (o.seq !== expected) { lost.push({ hash: q.hash, seq: o.seq, signer: o.signer, why: o.seq < expected ? 'replay' : 'gap' }); return; }
      next.set(o.signer, expected + 1);
      this.#queue.push(q);
      this.#pending.set(o.signer, (this.#pending.get(o.signer) || 0) + 1);
      if (i < first) back.push(q.hash);
    });
    return { back, lost };
  }

  /** Is the state at that point of its chain kept whole, so that a copy of it can be given? */
  keeps(height) { return this.#past.pointAt(height) !== null; }
  copy(height, state = true) {
    return this.#inTurn(async () => {
      const pairs = state ? this.#past.pointAt(height) : [], m = this.#marks.get(height), block = await this.#past.text(height);
      if (pairs === null || block === undefined) return null;
      const marks = m === undefined || m.hash !== this.hashAt(height) ? [] : [...m.sigs].map(([land, sig]) => ({ land, sig })).sort((a, b) => (a.land < b.land ? -1 : 1)).slice(0, KEEPERS.lands);
      return { block, marks, state: state ? canon(pairs) : null };
    });
  }
  async copyOf(copy) {
    const c = await readCopy(copy, { chain: this.#genesisHash, crypto: this.#crypto, params: this.#params }), to = this.#lastSecond();
    return c.ok && to !== null && c.at > to ? { ok: false, why: 'future' } : c;
  }
  takeCopy(c) {
    return this.#inTurn(async () => {
      const P = this.#past, was = P.head, before = { registry: this.#registry, state: this.#state }, digest = c.block.state, common = c.names.find(([h, x]) => this.hashAt(h) === x)?.[0], from = common === undefined ? undefined : P.fact(common);
      this.#state = c.state;
      this.#registry = this.#newRegistry();
      let past;
      try {
        const fact = this.#factNow(factOf(c.block, c.hash, 1), [], null);
        past = await this.#past.restart(fact, c.block.prev, c.text, canon({ chain: this.#genesisHash, hash: c.hash, height: c.height, pairs: c.pairs, state: digest }), c.pairs);
      } catch (e) { this.#state = before.state; this.#registry = before.registry; throw e; }
      if (this.#left !== null) await this.#past.forget(past); // (a copy taken after another, with no reading between)
      else this.#left = { ...before, head: this.#head, marks: new Map(this.#marks), mine: new Map(this.#mine), past: this.#past, seats: new Map(this.#seats), since: this.#since };
      this.#past = past; this.#head = { hash: c.hash, height: c.height, state: digest };
      this.#seats.clear(); this.#since = c.height; this.#marks.clear(); this.#mine.clear();
      for (const m of c.marks) this.#heard(c.height, c.hash, m.land, m.sig);
      const queued = this.#elsewhere();
      this.#tell({ kind: 'copy', hash: c.hash, height: c.height });
      return { ok: true, ...queued, alone: from === undefined ? null : { blocks: was.height - common, seconds: was.at - from.at }, blocks: c.height - was.height, seconds: c.at - was.at };
    });
  }
  /** The chain under the queue is another one, and its blocks are not known here: what others had waiting comes again from them, this node's own waits on. {back, lost}. */
  #elsewhere() {
    this.#held.clear(); this.#served.clear();
    if (this.#signer !== null) this.#queue = this.#queue.filter((q) => q.order.signer === this.#signer.pub);
    return this.#requeue([], new Set());
  }
  settle(last) {
    return this.#inTurn(async () => {
      const w = this.#left;
      if (w === null) return false;
      this.#left = null;
      if (this.hashAt(last.height) === last.hash || w.past.hashAt(last.height) !== last.hash) { await w.past.forget(this.#past); return false; }
      await w.past.again(this.#past);
      this.#state = w.state; this.#registry = w.registry; this.#past = w.past; this.#head = w.head; this.#marks = w.marks; this.#mine = w.mine; this.#seats = w.seats; this.#since = w.since;
      this.#elsewhere();
      this.#tell({ kind: 'copy', hash: w.head.hash, height: w.head.height });
      return true;
    });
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
    if (this.#past !== null) { await this.#savePoint(); return { height, characters: text.length }; }
    await this.#storage.put(TALLY, this.#tallyText());
    await this.#storage.put(SNAPSHOT, text);
    for (const name of await this.#storage.list('block/')) if (Number(name.slice(6)) <= height) await this.#storage.delete(name);
    return { height, characters: text.length };
  }

  /** A node from a storage: its snapshot (checked against its state digest) and the blocks after it, each checked again. */
  static async load(o) {
    const node = new Node(SECRET, o);
    await node.#loadFrom(node.#storage);
    return node;
  }

  async #loadFrom(storage) {
    const open = this.#past === null ? null : await this.#past.open();
    const text = open === null ? await storage.get(SNAPSHOT) : open.state === null ? undefined : '';
    if (text !== undefined) {
      const s = open === null ? parseCanon(text) : open.state;
      if (s === null || !hasFields(s, ['chain', 'hash', 'height', 'pairs', 'state']) || s.chain !== this.#genesisHash || !isHash(s.hash)) throw new Error('the snapshot is damaged or of another chain');
      this.#state = StateStore.fromPairs(s.pairs);
      this.#registry = this.#newRegistry();
      const digest = this.#state.digest();
      if (digest !== s.state) throw new Error('the snapshot\'s state does not give its state digest');
      this.#head = { height: s.height, hash: s.hash, state: digest };
      this.#base = s.height;
      if (open !== null) this.#past.restored(open.facts, this.#factNow({ at: turnsOf(this.#state).at, author: turnsOf(this.#state).by, hash: s.hash, height: s.height, marks: null, wait: 1 }), s.pairs);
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
      // a text of the storage that was damaged ends what can be opened: the blocks from there on are asked of others
      if (open !== null) for (const [i, name] of open.next.entries()) { const t = await storage.get(name); if (t === undefined || !(await this.#receive(t)).ok) { this.stats.damaged = true; await this.#past.leave(open.next.slice(i)); break; } }
      if (open === null) for (const name of await storage.list('block/')) {
        const h = Number(name.slice(6));
        if (h <= this.#head.height) continue;
        const r = await this.#receive(await storage.get(name));
        if (!r.ok) throw new Error('block ' + h + ' of the storage is refused: ' + r.why + (r.text ? ' (' + r.text + ')' : ''));
      }
    } finally { this.#loading = false; }
  }
}
/** What an order of a block answered, as a listener is told it. */
const answerOf = (hash, o, r) => ({ hash, signer: o.signer, ending: r.receipt.ending, reason: r.receipt.reason, result: r.result, text: r.text });
const SECRET = Object.freeze({});
