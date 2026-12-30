// The driver that makes a node of chain version 9 live (blockchain/CONTRACT.md, "Row 12c2"): with a clock, timers, a link and a
// land's key it writes blocks when it is that land's turn, passes orders on, asks for what it lacks, marks milestones, takes over
// from a silent writer, goes to the better of two branches, keeps the last copy of the World on the shelf and comes back by it after an absence. Plain ES module: no DOM, no Node
// API, nothing from outside this folder; it runs in Node, in a page and in a Web Worker.
//
//   const keeper = new Keeper({node, land, link, shelf, clock, timers, random, tell, storage})
//     node     a Node of version 9 (node.js) made with the signer `land` and the same `clock`
//     land     {pub, sign(text) -> Promise<sig>} (crypto.js): the player's land key; it may hold no land yet
//     link     {send(to, text)}: to one sender by its land key, or to everybody it reaches (null). What it brings goes to
//              keeper.take(from, text), `from` being the land key the link checked that the message comes from. A link may lose, repeat, delay
//              and reorder; nothing else is asked of it, and the keeper knows nothing of how it works. One that says `nobody: true` reaches nobody now (a World in one tab):
//              then whoever comes back does not listen for others before it lives. That is all it changes. One that has `most(to)` says how many characters of blocks an answer to that one may have; one
//              that has `asks(to)` says false of whoever can be heard and would not hear a question: that one is not asked for blocks
//     shelf    the place beside the link that keeps the last copy of the World (shelf.js; the relay's: blockchain/relay/client.js). Each of these gives a promise that may fail, or never settle:
//                read(part)    {line, number, second?, others?, up?}: the last copies it took, by name, the newest first, a number that grows with every copy taken and never goes down, and its own second of the World when it says it. part: this node takes part with a land,
//                              or is about to; others: how many other lands do; up: seconds since the shelf began
//                get(hash)     the last copy, {block, marks, state}, when it is the one of that hash; else null. How it travels (whole, deflated, in pieces) is the shelf's matter
//                put(copy)     a copy given to it: what it made of it (shelf.js shelfTakes) shows in the answer, that of read() just after. state: null when the copy is in its line already and only marks are given
//                runs          true: it runs the blocks itself, and takes them from the node: put gets no state at all
//     clock    () -> milliseconds since 1970; timers {setTimeout(fn, ms), clearTimeout(handle)}; random () -> [0, 1), for choices alone
//     tell     (event) -> void: what the player must know, below
//     storage  the node's, or none: the player's last orders are kept in it (own/<number>), so that one no block holds yet outlives the page
//   keeper.start(true)                   the same, but it only watches: it takes the blocks of the others and goes where their chain goes, and writes, marks, puts and orders nothing (the player's land is played from another computer).
//                                        start() from there, and the other way round, stops it first
//   keeper.start(), keeper.stop()        start reads the line, listens LIVE.listen, then lives; keeper.wake() does so again (a page that was asleep; timers
//                                        that stood still for LIVE.frozen do it by themselves). Stopped it stays until start(), whatever was under way: what waited for an answer goes
//                                        no further, and says and sends nothing. What was half written is written whole: a block, a move, a copy taken, an order already given
//   keeper.take(from, text)              a message; '' when it was taken in, else why not (nothing is awaited: it is looked at in its turn)
//   await keeper.order(fields)           an order of the player's (signOrder's fields: kind, program, entry, input, ...): {ok: true, seq, hash} | {ok: false, why, text}.
//                                        why: 'stopped' (also when stop() comes before its turn does), 'offline' (it may not write while it does not reach the shelf), 'clock' (the shelf says that this computer's clock is wrong), 'behind' (it catches up, or there is no World to
//                                        go on with: the text says which), 'too many', 'too long', 'shape', or the node's.
//                                        It is sent again until a block holds it; `tell` says when one does, and if it never can
//   keeper.info                          {phase: 'listening' | 'behind' | 'live' | 'watching' (as 'live', of one that only watches) | 'offline' | 'stopped', height, at, writer, writing, target, clockWrong, heard: [lands], above: how many blocks its head is above the newest copy it
//                                        holds of those the shelf names, or null (it may write up to KEEPERS.above), copy: {at, height} of the last copy as the shelf last said, or null, waiting: orders of the player's no
//                                        block holds, trouble: null, or {error, since} while something cannot be saved, unmet: '' or whom this node does not hear and waits for (alive: only says so): 'there', others who are there; 'before', those who were there before the shelf began}
//   keeper.idle()                        a promise: everything taken in so far was looked at (for tests)
//   keeper.stats                         {messages, refused: {why: n}, written, moved, asked, answered, failed, threw: messages whose handling threw, which none should; lastError: the last of them}
//
// EVENTS, each {type, text, ...}, `text` in plain words for the player: no block by its number and no branch (the numbers are in the fields); a height is the World's time as the page shows it:
//   'waiting'  {}                                             there is no World to go on with: nobody has begun one, or the shelf holds none and this computer may not begin; it writes nothing and goes on asking
//   'broken'   {height}                                       the last copy cannot be read whole: it counts as none for a while
//   'offline'  {above, height, over}                          the shelf has not answered and this node may write no more (over: false); it answers again (over: true)
//   'live'     {height, with}                                 from now on it takes part. with: 'others' (somebody is on its chain), 'nobody', 'unheard' (others are there, and it waited for them for as long as it does)
//   'behind'   {height, target, share}                        it runs the blocks it missed; again as it goes on
//   'back'     {blocks, seconds, gone}                        it has run them all. gone, here and below: the player's land is not in the World any more
//   'branch'   {blocks, seconds, fork, back, gone, lost}      it left `blocks` blocks of its chain for a better branch; orders wait again (back) or are lost
//   'order'    {hash, seq, what: 'held' | 'back' | 'lost'}    a block holds an order of the player's; the block that held it was left behind and it waits again; this computer gives it up. A copy that another
//                                                             computer still has may enter all the same, since it is signed: then 'held' is told after 'lost', with late: true
//   'missed'   {blocks, seconds, vouched, height, alone, gone}  it took the last copy of the World: what was missed was not run here, and whose marks it carries. alone: {blocks, seconds} of its own chain that are gone at
//                                                             most, or null when that cannot be told
//   'clock'    {seconds} (0: right again)                     this computer's clock is so far from what it hears
//   'unkept'   {over}                                         the shelf answered, and could not save what it was given (over: false); it saved something again (over: true)
//   'trouble'  {error, over}                                  something cannot be saved or read (over: false; it goes on and tries again): once when it begins, again after LIVE.trouble while it lasts, and once (over: true, error:
//                                                             null) when all is written and nothing failed for LIVE.steady. A message of another computer never causes it: what cannot be read is refused
//
// THE MESSAGES are texts: a kind, a line end, a line of JSON and perhaps texts after it, one a line (a canonical text has no line end).
//   hi {at, hash, height}            who comes back says where it is; answered by      head {at, hash, height}
//   block {at, by, hash, height, prev} + its text        order + its text              mark {hash, height, land, sig}
//   ask {id, from: [[height, hash], ...]}   the blocks after the first of these you hold, and the marks you know of them; answered by    page {after, id, last: [height, hash], marks: [[height, [{land, sig}, ...]], ...], more, head} + texts,
//                                    or none {id, head} when it holds none of them
// Every one is checked for kind, size, and its sender's budget (LIVE.burst, rate) before anything else, then for its shape; a header is believed
// only to decide what to look at. All senders without a land share one budget and LIVE.peers places, so keys that cost nothing buy nothing; and of that budget each has only a small part (EACH), so that a few of them who never stop leave room for the questions and the
// claim of somebody who has just come. Against thousands of keys, each used once, that is no help: a price for each message is the link's matter.
//
// WHEN IT WRITES. A writer in its term, and the first of the lot after it: when the clock's second is past the last block's, so a
// block a second. While the chain's seconds are ahead of the clock (a writer whose clock is fast): one every two seconds, until
// they meet. Any other land: when its own clock has seen, since it took the last block, the silence the chain asks of it. For the same
// reason a block of somebody who took over is taken only when this node's clock has seen that silence (or the last block is that old:
// whoever comes back has not watched). It never writes two blocks after one block; and a height it wrote on a branch it left, only
// LIVE.rewrite seconds later than it otherwise would, if nobody else does (not so when it went to the last copy: that is the World);
// once it has waited so and written, those after it have their usual pace.
//   And only on a chain that holds a copy of the line as it last read it, at most KEEPERS.above blocks above the newest of them (#mayWrite).
//   Whoever comes back listens; when it heard nobody it writes as soon as the chain's own seconds show the silence, and of several that
// wake together each lets those of the others it heard that come before it in the turns go first, a second each.
//   A clock is wrong when more than half of the lands that said the time say so, each by its last signed block; its mark can only say that the two agree (a block's second is its writer's). What a header
// says counts for nothing. A land is who holds one by this node's own chain when it is counted: whom the last copy names is its maker's word. A node whose clock is wrong still writes, a minute after its silence, so nobody's word can stop the World. The last copy on the
// shelf says it too: its second is past, so a clock that is behind it is wrong, also a newcomer's, who has no chain yet and so hears of its clock from the lands that hold one by that copy.
//   A shelf that says its own second has the last word, whatever the lands say: by it copies are taken or are of the future, so a clock more than LIVE.wrong from it is wrong for this World, and one that agrees with it is right.
//
// THE SHELF: one World, by its last copy. A living node reads the line every LIVE.poll. It marks the last milestone and the last point it holds as soon as it holds them, on every branch it comes to, but never
// the block of a copy it took and did not run. Whoever would write next puts the highest point it holds the state of, marked by others or not (its writer signed it: shelf.js), LIVE.gather after it held it (at once when all the lot marked it), and each next one in the
// order of the turns LIVE.put later, while the line has none of it; marks the line has not counted yet are given too (#putCopy). One the shelf refused is put again after LIVE.put, twice as long each time up to LIVE.putMost; an answer that was lost is no refusal.
//   A living node that sees a last copy its chain does not hold goes on, and goes to it when a reading asked for LIVE.stay after the first that showed one still does and none between showed otherwise; at once when its
// chain holds no copy of the line (#onLine). It goes there (#goOn) by blocks when somebody gives them: up to KEEPERS.kept when they follow its head, or from a block it can go back to; else, when LIVE.give
// passed without one more, by the copy. Only what came as an answer to its own question counts as one more, and all that waiting together may take LIVE.giveMost and the pace asked of answers (LIVE.pullBlock,
// pullChars) for the blocks it ran: what else comes, though it raises the head, moves nothing on, or a land could hold it with a branch of its own, a block at a time.
//   Whoever comes back (a page opened, timers that stood still, the shelf found again) reads the line before anything else (mode 'line'), goes to the last copy when its chain does not hold it ('going'), listens and takes the
// blocks others have ('listen'), reads the line anew ('check'), and only then lives ('live'). While the shelf says that other lands are there, or began only just now after a time in which people played, and none of them is heard, it goes on listening,
// LIVE.alone at most (#unmet): one whose first words are lost would else begin a World of its own beside theirs, and lose what it did there. It never contests. With nothing in the line the genesis's author alone begins, and puts its highest point up to KEEPERS.above, like any copy.
//   A shelf that does not answer moves nobody: who lives writes up to KEEPERS.above blocks more, then says 'offline', and comes back when it answers.
//
// WHERE IT GOES. Each sender's head is remembered; one this node does not know is asked about, by the hashes of its own blocks. Blocks
// that follow its head are run (LIVE.run in one piece of work, messages in between). A branch is read, weighed, and run beside the
// node's own chain only when it would win (node.js weigh, tryBranch, goTo), with the marks this node heard and those that came with it; the line comes first (branches.js bound).
// Two chains that branched farther back than KEEPERS.back, or before the first state this node holds, are the line's to settle.
//
// WHAT ONE SENDER CAN MAKE IT DO is bounded: messages and characters a second, questions answered a second; a branch that fails is not
// asked of its sender again for a minute, then two, ... up to an hour; its blocks that fail when they follow the head, likewise a second, then two. One question
// about blocks is out at a time: lands are asked before others, whoever failed to give anything last, and an answer that keeps the others waiting is dropped (#slow).

import { canon, hasFields, isRecord, parseCanon } from './canon.js';
import { isHash } from './crypto.js';
import { blockHash, orderHash, readBlock, signOrder } from './chain.js';
import { KEEPERS, LIVE } from './limits.js';
import { marksShape } from './keepers.js';
import { watched } from './past.js';
import { readLine } from './shelf.js';

const whole = (x) => typeof x === 'number' && x % 1 === 0 && x >= 0 && x <= 9007199254740991;
const isHead = (x) => isRecord(x) && whole(x.at) && whole(x.height) && isHash(x.hash);
const exact = (x, ...fields) => hasFields(x, fields);
/** The kinds of message: the most characters of one, how many texts may follow its line (-1: the body is a text alone), the shape of the line; answer: only when it was asked for; asks: it costs its sender a question. */
const MARKED = Math.ceil(LIVE.page / KEEPERS.milestone); // milestones in a page of blocks
const KINDS = Object.freeze({
  hi: { chars: 256, texts: 0, shape: (x) => exact(x, 'at', 'hash', 'height') && isHead(x), asks: true },
  head: { chars: 256, texts: 0, shape: (x) => exact(x, 'at', 'hash', 'height') && isHead(x) },
  block: { chars: LIVE.block + 512, texts: 1, shape: (x) => exact(x, 'at', 'by', 'hash', 'height', 'prev') && isHead(x) && isHash(x.by) && isHash(x.prev) },
  order: { chars: LIVE.order + 16, texts: -1 },
  mark: { chars: 512, texts: 0, shape: (x) => exact(x, 'hash', 'height', 'land', 'sig') && whole(x.height) && isHash(x.hash) && isHash(x.land) },
  ask: { chars: 8192, texts: 0, asks: true, shape: (x) => exact(x, 'from', 'id') && whole(x.id) && Array.isArray(x.from) && x.from.length >= 1 && x.from.length <= LIVE.asks && x.from.every((p) => Array.isArray(p) && p.length === 2 && whole(p[0]) && isHash(p[1])) },
  page: { chars: LIVE.block + LIVE.pageChars + 1024 + 300 * MARKED * KEEPERS.lands, texts: LIVE.page, answer: 'ask', shape: (x) => exact(x, 'after', 'head', 'id', 'last', 'marks', 'more') && whole(x.after) && whole(x.id) && isHead(x.head) && typeof x.more === 'boolean' && Array.isArray(x.last) && x.last.length === 2 && whole(x.last[0]) && isHash(x.last[1])
    && Array.isArray(x.marks) && x.marks.length <= MARKED && x.marks.every((m) => Array.isArray(m) && m.length === 2 && whole(m[0]) && marksShape(m[1]) === '') },
  none: { chars: 512, texts: 0, shape: (x) => exact(x, 'head', 'id') && whole(x.id) && isHead(x.head) },
});

/** What one sender without a land may take of what all of them share: messages and answers, at once and a second, before it is served after the others; places in the queue beyond LIVE.strangers for orders of
 *  signers of whom none waits yet (somebody's claim); and how many senders are told apart. Whoever has used up its part gets nothing of the last
 *  `keep` of what they share, and whoever has used little of it nearly all: so those who never stop leave room for the one who has just come. */
const EACH = Object.freeze({ answerRate: 0.75, answers: 8, burst: 30, first: 32, keep: 0.75, places: 256, rate: 5 });

/** Thrown in a job that waited while the keeper was stopped: it ends there (#still, #work). */
const ENDED = new Error('the keeper was stopped');
const GONE = ' Your land is not in it any more: you may claim one again.';
const ownName = (seq) => 'own/' + String(seq).padStart(12, '0');

/** How long, in words. */
export function inWords(seconds) {
  const s = Math.round(seconds), many = (n, what) => n + ' ' + what + (n === 1 ? '' : 's');
  if (s < 90) return many(s, 'second');
  if (s < 5400) return many(Math.round(s / 60), 'minute');
  return s < 129600 ? many(Math.round(s / 3600), 'hour') : many(Math.round(s / 86400), 'day');
}

/** So much at once, and so much a second. */
class Budget {
  constructor(most, rate, now) { this.most = most; this.rate = rate; this.left = most; this.at = now; }
  /** keep: what must be left after it. */
  spend(n, now, keep = 0) {
    this.left = Math.min(this.most, this.left + (Math.max(0, now - this.at) * this.rate) / 1000); this.at = now;
    const cost = Math.min(n, this.most);
    if (cost > this.left - keep) return false;
    this.left -= cost;
    return true;
  }
  /** One of this for somebody whose part of it is `own`: what that part had left says how far this may go down for it. */
  spendAs(own, now) { if (own === undefined) return this.spend(1, now); own.spend(0, now); const { left } = own; own.spend(1, now); return this.spend(1, now, EACH.keep * (this.most - 1) * (1 - left / own.most)); }
}

export class Keeper {
  #node; #land; #link; #shelf; #clock; #timers; #random; #tell;
  #watches = false; #mode = 'stopped'; #since = 0; // or 'line', 'going', 'listen', 'check', 'live' (THE SHELF, above), and since when
  #line = { line: [], number: -1 }; #reading = null; #readAt = 0; #asked = 0; #answered = 0; #away = false; // the line as last read; the reading that is out; when the next is due; when the last that was answered was asked for, and answered; was it said that the shelf does not
  #foreign = null; #going = null; // since when it sees a last copy its chain does not hold; the way to one: {began, blocks, chars: of the answers run on it, busy: ms their running took, copy: when it was asked for or null, entry, moved: when it last came nearer}
  #there = null; #lone = null; // {others, up}: the other lands the shelf last said are there, and how long it is up; since when this node waits to hear one of them
  #broken = { hash: null, times: 0, until: 0 }; // the last copy that was not whole
  #put = null; #point = null; // the copy given last, {busy, hash, marks, sent}; the point that waits to be given, {hash, since}
  #timer = null; #stepped = 0; // the next look at the clock; when the last one was
  #life = 0; #job = 0; // how often it was stopped; the life in which the job under way began
  #jobs = []; #busy = false; #given = new Set(); #inbox = 0; #inboxChars = 0; #ticking = false; #idle = [];
  #budgets = new Map(); // land (or '' for all who hold none) -> {messages, chars, answers}
  #each = new Map(); // sender without a land -> {messages, answers}: its part of what they share; the one heard longest ago goes first
  #unkept = false; // was it said that the shelf cannot save
  #answers; // the budget of all answers together
  #peers = new Map(); // sender -> {at, blockFails, blockUntil, claim, dull, fails, first, hash, heard, height, on, said, slow, until, weighed: when its branch was last looked at and left alone}
  #loose = new Map(); // hash of the block before -> {from, head, text}: blocks that came before the one they follow
  #seen = 0; // when this node's clock took the head
  #until = 0; #hello = 0; #woke = 0; #waking = null; // coming back: until when it listens, since when, when it may write
  #pull = null; // the question about blocks that is out, or its answer being run
  #trip = null; // the way back to the head of the others, over all the questions it takes: {at, from, had: a land then, share, told}
  #waits = false; // was it said that there is no World to go on with
  #ids = 0;
  #wrote = 0; // the highest block this node wrote, since it last went to the last copy (nobody goes back to a chain left for that) or wrote again a height it had written
  #marked = new Map(); #markTop = 0; // hash of a milestone -> {height, mark, sent, times}: the marks this node made; the highest
  #mine = new Map(); // seq -> {hash, sent, text}: the player's orders no block of this chain holds
  #error = null; #trouble = null; #failedAt = -Infinity; #unsaved = new Map(); #resaved = 0; // {error, said, since} while the storage fails; when it last did; texts it did not keep, to be written again; when that was last tried
  #own = []; #ownChars = 0; #storage; #opened = false; // {hash, seq, text}: the player's last orders, held or not, by their numbers; were those of the storage read
  #gone = new Map(); #goneChars = 0; // hash -> {hash, seq, text}: the last ones told lost, of which others may have copies
  #early = new Map(); // signer -> seq -> order: orders whose one before is on its way
  #offs = new Map(); // land -> how far from this clock the last block it signed was, or the last milestone it marked where the two agree
  #stone = { height: 0, when: 0 }; // the last milestone taken as it was made
  #shelfOff = null; // {off, when}: how far the shelf's own second was from this clock when it last said it, 0 when they agree
  #wrong = 0; #wrongBy = 0; #told = 0; // seconds this clock is wrong by, how many lands say so
  stats = { messages: 0, refused: {}, written: 0, moved: 0, asked: 0, answered: 0, failed: 0, threw: 0 };

  constructor({ node, land, link, shelf, clock, timers, random = () => 0, storage = null, tell = () => {} }) {
    this.#node = node; this.#land = land; this.#link = link; this.#shelf = shelf; this.#clock = clock; this.#timers = timers; this.#random = random; this.#storage = storage === null ? null : watched(storage); this.#tell = tell;
    this.#answers = new Budget(LIVE.allAnswers, LIVE.allAnswerRate, clock());
  }

  get #second() { return this.#secondAt(this.#clock()); }
  #secondAt(ms) { return Math.floor((ms - this.#node.params.t0) / 1000); }
  get #me() { return this.#land.pub; }
  /** Does it hold a land by the last copy? That is the word of whoever made it. */
  #named(k) { const last = this.#line.line[0]; return last !== undefined && last.holders.includes(k); }
  /** Does it hold a land, for its budget, its place and who is asked first? By this node's chain; while it comes back by the last copy too. */
  #known(k) { return this.#node.last.holders.includes(k) || (this.#mode !== 'live' && this.#named(k)); }
  /** Is its word for the time a land's? By this node's chain alone; by the last copy only while it has none. */
  #counts(k) { return this.#node.last.holders.includes(k) || (this.#node.head.height === 0 && this.#named(k)); }
  get #behind() { return this.#pull !== null && this.#pull.line === true; }
  get info() {
    const f = this.#node.last, last = this.#line.line[0], mine = this.#copyHeld();
    return {
      above: mine === undefined ? null : f.height - mine.height, at: f.at, clockWrong: this.#wrong, copy: last === undefined ? null : { at: last.at, height: last.height }, heard: this.#heardLands(), height: f.height, phase: this.#phase, target: this.#pull === null ? f.height : Math.max(f.height, this.#pull.to),
      trouble: this.#trouble === null ? null : { error: this.#trouble.error, since: this.#trouble.since }, unmet: this.#mode === 'live' ? (this.#alone ? 'there' : '') : this.#lone === null ? '' : this.#there.others > 0 ? 'there' : 'before', waiting: this.#mine.size, writer: f.author, writing: this.#phase === 'live' && this.#node.waitOf(this.#me) === 1,
    };
  }
  get #phase() { return this.#mode === 'stopped' ? 'stopped' : this.#away ? 'offline' : this.#mode === 'live' ? (this.#behind ? 'behind' : this.#watches ? 'watching' : 'live') : 'listening'; }
  #enter(mode) { this.#mode = mode; this.#since = this.#clock(); }

  // ---------------------------------------------------------------- its life

  start(watches = false) {
    if (this.#mode !== 'stopped') { if (watches === this.#watches) return; this.stop(); }
    this.#watches = watches; this.#stepped = this.#clock();
    this.#begin();
    // (when it was stopped in the middle of something the chain under the player's orders may be another one)
    this.#do(async () => { if (this.#storage !== null && !this.#opened) await this.#openOwn(); await this.#again(); await this.#took(); });
    this.#schedule(1 + Math.floor(this.#random() * LIVE.step));
  }
  stop() {
    for (const no of [...this.#given]) no();
    this.#mode = 'stopped'; this.#life++; if (this.#timer !== null) this.#timers.clearTimeout(this.#timer); this.#timer = null; this.#jobs = []; this.#inbox = 0; this.#inboxChars = 0; this.#ticking = false;
  }
  wake() { if (this.#mode !== 'stopped') this.#begin(); }
  /** Was it stopped since the job under way began, started again or not? Then that job does nothing more. */
  get #over() { return this.#mode === 'stopped' || this.#job !== this.#life; }
  #ended() { if (this.#over) throw ENDED; }
  /** What the job under way waits for: everything it waits for goes through here. */
  async #still(x) { const r = await x; this.#ended(); return r; }
  #begin() {
    const now = this.#clock();
    this.#enter('line'); this.#until = now + LIVE.listen; this.#hello = now; this.#woke = now; this.#waking = null; this.#seen = now; this.#pull = null; this.#trip = null; this.#offs.clear(); this.#shelfOff = null; this.#waits = false;
    this.#there = null; this.#lone = null; this.#reading = null; this.#readAt = now; this.#answered = now; this.#away = false; this.#foreign = null; this.#going = null; this.#put = null; this.#point = null; this.#broken.until = 0;
    for (const o of this.#mine.values()) o.sent = 0;
    for (const m of this.#marked.values()) m.sent = Math.min(m.sent, now);
    for (const p of this.#peers.values()) { p.heard = Math.min(p.heard, now - 1); p.claim = Math.min(p.claim, now); p.first = Math.min(p.first, now); p.said = Math.min(p.said, now - 1); p.blockUntil = Math.min(p.blockUntil, now + LIVE.ban); p.until = p.fails > 0 ? Math.min(p.until, now + LIVE.banMost) : 0; }
  }
  idle() { return this.#jobs.length === 0 && !this.#busy ? Promise.resolve() : new Promise((r) => { this.#idle.push(r); }); }

  #schedule(ms) {
    this.#timer = this.#timers.setTimeout(() => {
      if (this.#mode === 'stopped') return;
      const now = this.#clock(), was = this.#stepped;
      this.#stepped = now;
      // its timers stood still, or its clock was set back: what it remembers in that clock's time says nothing any more
      if (now - was > LIVE.frozen || now < was - 1000) this.wake();
      if (!this.#ticking) { this.#ticking = true; this.#do(() => { this.#ticking = false; return this.#step(); }); }
      this.#schedule(LIVE.step - (((now - this.#node.params.t0) % LIVE.step) + LIVE.step) % LIVE.step);
    }, ms);
  }
  /** One thing at a time: a message, a look at the clock, a piece of a long work. */
  #do(fn) { this.#jobs.push(fn); if (!this.#busy) this.#work(); return this; }
  async #work() {
    this.#busy = true;
    while (this.#jobs.length > 0) {
      const fn = this.#jobs.shift();
      this.#job = this.#life;
      try { await fn(); } catch (e) { if (e !== ENDED) this.#fails(e); }
      this.#job = this.#life;
      this.#health();
    }
    this.#busy = false;
    for (const r of this.#idle.splice(0)) r();
  }
  #fails(e) { this.stats.failed++; this.#failedAt = this.#clock(); this.#error = e; }
  /** What the player is told of a storage that fails, in one place (EVENTS, 'trouble'): from what failed since the last look and what is still not written. */
  #health() {
    if (this.#mode === 'stopped') return;
    const now = this.#clock(), node = this.#node.unsaved, bad = node[0] ?? this.#unsaved.values().next().value?.error, t = this.#trouble;
    if (this.#failedAt > now) this.#failedAt = now; // a clock set back
    const e = this.#error ?? bad;
    this.#error = null;
    if (bad !== undefined && bad === e && bad !== t?.error) this.#failedAt = now; // the node went on without a word (a state not kept)
    if (t === null) { if (e === undefined) return; } else {
      if (bad === undefined && now - this.#failedAt >= LIVE.steady) { this.#trouble = null; this.#say('trouble', 'What could not be saved or read on this computer can be again.', { error: null, over: true }); return; }
      if (e !== undefined) t.error = e;
      if (e === undefined || (now >= t.said && now - t.said < LIVE.trouble)) return;
    }
    this.#trouble = { error: e ?? t.error, said: now, since: t === null ? now : t.since };
    this.#say('trouble', 'Something cannot be saved or read on this computer: ' + (this.#trouble.error?.message ?? this.#trouble.error) + '. The World goes on and it is tried again; until then, what was played here may be lost if this page closes.', { error: this.#trouble.error, over: false });
  }
  /** A text of the player's into the storage; one that is not kept is written again (#saveAgain) until it is, or is dropped. */
  async #save(name, text) {
    this.#unsaved.delete(name);
    if (this.#storage === null) return;
    try { await this.#storage.put(name, text); } catch (e) { this.#unsaved.set(name, { error: e, text }); this.#fails(e); }
  }
  async #unsave(name) { this.#unsaved.delete(name); if (this.#storage !== null) try { await this.#storage.delete(name); } catch { /* it is looked at again when the page opens */ } }
  async #saveAgain() {
    const now = this.#clock();
    if (this.#unsaved.size === 0 || (now >= this.#resaved && now - this.#resaved < LIVE.resave)) return;
    this.#resaved = now;
    for (const [name, x] of [...this.#unsaved]) { if (this.#unsaved.get(name) !== x) continue; await this.#still(this.#save(name, x.text)); if (this.#unsaved.has(name)) return; }
  }
  #say(type, text, more = {}) { if (!this.#over) this.#tell({ type, text, ...more }); }
  #send(to, kind, line, ...texts) { if (!this.#over) this.#link.send(to, [kind, ...(line === null ? [] : [canon(line)]), ...texts].join('\n')); }
  get #headLine() { const f = this.#node.last; return { at: f.at, hash: f.hash, height: f.height }; }

  async #step() {
    const now = this.#clock();
    if (this.#mode === 'stopped') return;
    if (this.#mode !== 'live' && now >= this.#hello) { this.#hello = now + LIVE.hello; this.#send(null, 'hi', this.#headLine); }
    await this.#saveAgain();
    this.#read(now);
    if (this.#mode !== 'line') { await this.#follow(); this.#ask(); }
    this.#goOn();
    if (this.#mode === 'live' || this.#node.head.height === 0 || this.#lag > 0 || this.#shelfOff !== null) this.#checkClock();
    this.#lost(now);
    if (this.#mode !== 'live' || this.#watches) return;
    await this.#write();
    await this.#mark();
    await this.#putCopy();
    this.#resend();
  }

  /** The listening is over. */
  #live() {
    const now = this.#clock(), N = this.#node, mine = N.waitOf(this.#me), land = N.last.holders.includes(this.#me), heard = this.#nearby, here = heard.filter((k) => this.#on(k)), unheard = this.#lone !== null; this.#lone = null;
    this.#enter('live'); this.#foreign = null; this.#going = null;
    // of those heard while listening, how many come before this one; of keys that hold no land, which wait alike, three at most
    const before = heard.filter((k) => N.waitOf(k) < mine).length + Math.min(3, heard.filter((k) => N.waitOf(k) === mine && k < this.#me).length);
    this.#waking = { after: N.head.height, from: now + 1000 * before };
    this.#checkClock();
    // (while its clock is wrong nothing says that all is well)
    this.#say('live', this.#wrong !== 0 ? 'Your computer has the World as it is kept, but its clock is wrong: until that is set right your ' + (land ? 'land' : 'computer') + ' cannot take part.' : here.length > 0 ? (land ? 'Your land is in the World with others.' : 'You are in the World with others.')
      : unheard ? 'Others are in the World now, but your computer does not hear them: it goes on without them, and what you do now may not stand.'
      : 'Nobody else is in the World now: it goes on with your ' + (land ? 'land.' : 'computer.'), { height: N.head.height, with: here.length > 0 ? 'others' : unheard ? 'unheard' : 'nobody' });
  }
  /** Who was heard just now. */
  get #nearby() { const now = this.#clock(); return [...this.#peers].filter(([, p]) => p.heard >= this.#woke && now - p.heard <= 3 * LIVE.hello && p.height > 0).map(([k]) => k); }
  /** Is this one on this node's chain: the head it said since is a block of it, or one so new that it may be on its way, of somebody whose head was a block of it before? */
  #on(k) { const p = this.#peers.get(k), N = this.#node; return p.said >= this.#woke && (N.hashAt(p.height) === p.hash || (p.on && p.height > N.head.height && this.#clock() - p.first < LIVE.fresh && p.height - N.head.height <= LIVE.fresh / 1000)); }
  /** Does this node, which is at the last copy, have to go on listening: others are there by the shelf's word, or were just before it began, and no land was heard that is on its chain, or on another branch that was looked at, or one is heard whose blocks it still lacks? (Of two branches the usual rules decide, and nobody waits. What a key without a land says is no sign of them.) */
  #unmet(last) {
    const now = this.#clock(), t = this.#there, others = t !== null && !this.#watches && this.#link.nobody !== true && (t.others > 0 || (t.up < LIVE.back && last.height > 0 && this.#second - last.at <= LIVE.recent && last.marked.some((k) => k !== this.#me && last.holders.includes(k))));
    // (a last copy that names no land is of a World that has just begun: there whoever takes part may hold one by now)
    const lands = this.#nearby.filter((k) => last.holders.length === 0 || this.#known(k)), weighed = (k) => this.#peers.get(k).weighed >= Math.max(this.#woke, now - LIVE.weighed), behind = (k) => this.#peers.get(k).height - this.#node.head.height > LIVE.fresh / 1000;
    if (!others || (lands.some((k) => this.#on(k) || weighed(k)) && !lands.some((k) => behind(k) && !weighed(k)))) { this.#lone = null; return false; }
    this.#lone ??= now; return now - this.#lone < (last.holders.length === 0 ? LIVE.young : LIVE.alone);
  }
  /** Alive, and no word for a while of the lands that the shelf says are there. */
  get #alone() { return !this.#watches && this.#there !== null && this.#there.others > 0 && this.#clock() - this.#since > LIVE.unheard && !this.#heardLands().some((k) => this.#clock() - this.#peers.get(k).heard <= LIVE.unheard); }

  // ---------------------------------------------------------------- the shelf

  /** The copies the line names, but for one that was not whole. */
  get #copies() { const b = this.#broken; return b.hash !== null && this.#clock() < b.until ? this.#line.line.filter((e) => e.hash !== b.hash) : this.#line.line; }
  #holds(e) { return this.#node.hashAt(e.height) === e.hash; }
  /** The newest copy of the line this node's chain holds. */
  #copyHeld() { return this.#copies.find((e) => this.#holds(e)); }
  /** What the two branches of node.weigh are held against first. */
  get #by() { return { line: this.#copies, to: this.#going === null ? null : this.#going.entry }; }
  /** May the genesis's author begin the World: nothing is in the line, and its chain has not gone past what the first copy may hold? */
  get #begins() { return this.#line.number >= 0 && this.#line.line.length === 0 && this.#node.params.author === this.#me && this.#node.head.height <= KEEPERS.above; }
  /** Does the shelf let this node write its next block? */
  #mayWrite() { const e = this.#copyHeld(), { height } = this.#node.head; return e !== undefined ? height < e.height + KEEPERS.above : this.#begins && height < KEEPERS.above; }
  /** Asks the shelf; then(answer, or null when it failed) comes in its turn, like a message. */
  #ofShelf(ask, then) {
    const life = this.#life, on = (x) => { if (this.#mode !== 'stopped' && life === this.#life) this.#do(() => then(x)); };
    let p;
    try { p = Promise.resolve(ask()); } catch { p = Promise.resolve(null); }
    p.then((x) => on(x ?? null), () => on(null));
  }
  /** The line is read again when it is time, or when an answer takes too long: one that comes late is heard all the same. */
  #read(now) {
    if (this.#reading !== null && now - this.#reading.since < LIVE.read) return;
    if (now < this.#readAt) return;
    const mine = { since: now };
    this.#reading = mine; this.#readAt = now + LIVE.poll;
    this.#ofShelf(() => this.#shelf.read(!this.#watches && (this.#has || this.#named(this.#me))), (x) => { if (this.#reading === mine) this.#reading = null; return this.#onLine(x, now); });
  }
  /** An answer of the shelf to what was asked at `asked`: the line. */
  async #onLine(x, asked) {
    const r = readLine(x), now = this.#clock(), N = this.#node;
    if (asked < this.#woke) return; // from before it slept
    // (its second lies between the asking and the answer)
    if (Number.isSafeInteger(x?.second)) { const s = x.second, from = this.#secondAt(asked), to = this.#second; this.#shelfOff = { off: s > to + LIVE.wrong ? s - to : s < from - LIVE.wrong ? s - from : 0, when: now }; }
    if (r !== null && whole(x.others) && whole(x.up)) this.#there = { others: x.others, up: x.up };
    if (r === null || r.number < this.#line.number) { this.#readAt = Math.min(this.#readAt, now + (this.#mode === 'live' ? LIVE.put : LIVE.hello)); return; } // none, or an old one
    this.#line = r; this.#asked = asked; this.#answered = now;
    if (this.#away) {
      const was = this.#mode;
      this.#away = false; this.#lone = null; // (nobody could be heard meanwhile: a wait for the others begins anew, #unmet)
      this.#say('offline', 'The place that keeps the World answers again.', { above: this.info.above, height: N.head.height, over: true });
      if (was === 'live' && !this.#over) this.wake();
    }
    const copies = this.#copies, last = copies[0];
    if (last === undefined) { this.#noWorld(); return; }
    this.#waits = false;
    if (asked >= this.#since && this.#mode !== 'going' && await this.#still(N.settle(last))) await this.#changed();
    if (this.#mode === 'live') {
      if (this.#holds(last)) { this.#foreign = null; return; }
      if (this.#copyHeld() === undefined) { this.#go(last); return; }
      if (this.#foreign === null || now < this.#foreign) this.#foreign = now;
      if (asked - this.#foreign >= LIVE.stay) this.#go(last); else this.#readAt = Math.max(now, Math.min(this.#readAt, this.#foreign + LIVE.stay));
    } else if (this.#mode === 'check') {
      if (asked < this.#since) return;
      if (!this.#holds(last)) this.#go(last); else if (this.#unmet(last)) this.#listen(LIVE.hello); else this.#live();
    } else if (this.#mode !== 'listen') { if (this.#holds(last)) this.#listen(); else if (this.#going === null || this.#going.entry.hash !== last.hash) this.#go(last); }
  }
  /** The line is empty: the genesis's author begins the World, everybody else waits. */
  #noWorld() {
    if (this.#begins) { if (this.#mode !== 'live') this.#live(); return; }
    if (this.#mode !== 'line') { this.#enter('line'); this.#going = null; }
    if (this.#waits) return;
    this.#waits = true;
    this.#say('waiting', this.#waiting);
  }
  get #waiting() { return this.#node.head.height === 0 ? 'Nothing of this World is kept yet: this computer has only its beginning, and waits.' : 'The place that keeps the World holds no copy of it: this computer waits until it holds one again.'; }
  #listen(ms = LIVE.listen) { const now = this.#clock(); this.#enter('listen'); this.#going = null; this.#until = now + (this.#link.nobody === true ? 0 : ms); this.#hello = Math.min(this.#hello, now); }
  /** This node leaves what it does for the copy `entry`. */
  #go(entry) {
    const now = this.#clock(), was = this.#going;
    if (was === null) { this.#hello = now; for (const p of this.#peers.values()) if (p.fails === 0) { p.dull = 0; p.slow = 0; p.until = 0; } }
    this.#enter('going'); this.#foreign = null;
    this.#going = { began: now, blocks: 0, busy: 0, chars: 0, ...was, copy: null, entry, moved: now };
  }
  /** One look at the way to a copy, or at the listening after it. (What a key without a land says it has holds nobody back for long.) */
  #goOn() {
    const now = this.#clock(), g = this.#going, N = this.#node, pull = this.#pull, { height } = N.head;
    // (a question on a slow way holds nobody up before its answer begins: what is to be said to the player is said)
    const silent = pull !== null && pull.asked && pull.got === 0 && now - pull.since > LIVE.answer;
    if (this.#mode === 'listen' && now >= this.#until && (pull === null || silent || (!pull.line && now - this.#until >= (this.#known(pull.peer) ? LIVE.giveMost : LIVE.fresh)))) { this.#enter('check'); this.#reading = null; this.#readAt = now; return; }
    if (this.#mode !== 'going') return;
    if (this.#holds(g.entry)) { this.#listen(); return; }
    if (g.copy !== null) { if (now - g.copy < LIVE.copy) return; g.copy = null; }
    // (a branch that holds the copy and is being run gets there)
    const late = now - g.began - g.busy > LIVE.giveMost + LIVE.pullBlock * g.blocks + (1000 * g.chars) / LIVE.pullChars;
    const others = pull !== null || [...this.#peers.values()].some((p) => p.hash !== null && p.height > height && p.fails === 0 && now - p.heard <= LIVE.heard / 2 && N.hashAt(p.height) !== p.hash);
    if (!(height === 0 && this.#shelf.runs === true) && (pull?.there === true || (!late && now - g.moved < (others ? LIVE.give : LIVE.fresh))) && g.entry.height - height <= KEEPERS.kept) return; // (who has nothing yet takes the copy at once where the shelf ran its blocks: it is shorter than all the blocks since the beginning. A copy that only marks speak for may be of one land alone: there the others are asked first)
    g.copy = now;
    this.#ofShelf(() => this.#shelf.get(g.entry.hash), (x) => (this.#going === g ? this.#onCopy(g, x) : undefined));
  }
  /** Blocks this node asked for were run on its way to a copy, for `ms`: they count while they can still lead there. */
  #nearer(blocks, chars, ms) {
    const g = this.#going;
    if (g === null) return;
    g.busy += ms;
    if (this.#node.head.height <= g.entry.height) { g.blocks += blocks; g.chars += chars; g.moved = this.#clock(); }
  }
  async #onCopy(g, x) {
    const N = this.#node, now = this.#clock(), later = () => { g.copy = null; g.moved = now - LIVE.give + LIVE.put; this.#readAt = Math.min(this.#readAt, now); };
    if (this.#holds(g.entry)) return;
    if (x === null) { later(); return; } // it did not come, or another one is the last by now
    const c = await this.#still(N.copyOf(x));
    if (this.#going !== g) return;
    if (c.ok && c.hash === g.entry.hash) { await this.#take(c); return; }
    if (c.why === 'future') { later(); return; } // this computer's clock (#checkClock)
    const b = this.#broken, times = b.hash === g.entry.hash ? b.times + 1 : 0;
    this.#broken = { hash: g.entry.hash, times, until: now + LIVE.broken * 2 ** Math.min(6, times) };
    this.#going = null; this.#enter('line'); this.#readAt = now; this.#reading = null;
    if (times === 0) this.#say('broken', 'The last copy of the World that was kept (World time ' + g.entry.height + ' s) cannot be read whole: this computer does without it, and tries again.', { height: g.entry.height });
  }
  /** This node goes on from the copy it read. */
  async #take(c) {
    const N = this.#node, was = N.last, had = this.#has, r = await N.takeCopy(c), gone = had && !this.#has, vouched = c.marked;
    this.#pull = null; this.#trip = null; this.#loose.clear(); if (was.height > 0) this.stats.moved++; this.#wrote = 0;
    this.#ended();
    for (const p of this.#peers.values()) if (p.fails === 0) { p.dull = 0; p.first = 0; p.slow = 0; p.until = 0; }
    this.#listen();
    const lost = was.height === 0 || r.alone?.blocks === 0 ? '' : r.alone === null ? ' What only your computer had seen is gone, if there was any.' : ' What only your computer had seen is gone: at most its last ' + inWords(r.alone.seconds) + '.';
    this.#say('missed', (was.height === 0 ? 'Your computer took the World as it was last kept: ' : r.seconds > 0 ? 'Your computer did not run the last ' + inWords(r.seconds) + ' of the World: ' : 'Your computer left its own chain for the World as it was last kept: ')
      + 'it goes on from World time ' + c.height + ' s, and ' + vouched.length + (vouched.length === 1 ? ' player vouches' : ' players vouch') + ' for it.' + lost + (gone ? GONE : ''), { alone: r.alone, blocks: r.blocks, gone, height: c.height, seconds: r.seconds, vouched });
    await this.#changed();
  }
  /** The chain under this node is another one, by no block it ran. (The blocks after a copy may hold some of the player's orders: they are the same, and count once.) */
  async #changed() { this.#seen = this.#clock(); await this.#again(); await this.#took(); }
  /** The shelf has not answered for long, and this node may write no more, or has not begun to: the player is told. */
  #lost(now) {
    if (this.#away || now - this.#answered < LIVE.away || (this.#mode === 'live' && this.#mayWrite())) return;
    this.#away = true;
    this.#say('offline', (this.#mode === 'live' ? 'The place that keeps the World does not answer, and your computer may write no more of it alone' : 'The place that keeps the World does not answer, and without it your computer does not know how far the World is') + ': it waits until it answers.', { above: this.info.above, height: this.#node.head.height, over: false });
  }
  /**
   * The marks of milestones: of the last one and of the last point, as soon as this node holds them, once for each block, also of a height it marked on a branch it left; the last one again while no block holds it.
   */
  async #mark() {
    const N = this.#node, now = this.#clock(), { height } = N.head, top = height - (height % KEEPERS.milestone);
    for (const m of new Set([height - (height % KEEPERS.point), top])) {
      const h = N.hashAt(m);
      if (m === 0 || h === undefined || this.#marked.has(h) || m < this.#markTop - KEEPERS.above) continue;
      const mark = await this.#still(N.mark(m));
      if (mark === null) continue;
      this.#markTop = Math.max(this.#markTop, m); this.#marked.set(h, { height: m, mark, sent: now, times: 1 });
      if (this.#marked.size > KEEPERS.marks) this.#marked.delete(this.#marked.keys().next().value);
      this.#send(null, 'mark', mark);
    }
    const M = this.#marked.get(N.hashAt(top));
    if (M !== undefined && M.times < LIVE.marks && now - M.sent >= LIVE.mark && !(height > top && N.marksHeld.includes(this.#me))) { M.times++; M.sent = now; this.#send(null, 'mark', M.mark); }
  }
  /** Gives the shelf the marks it has not counted, or the next copy when it is this node's turn (THE SHELF, above). */
  async #putCopy() {
    const N = this.#node, now = this.#clock(), mine = this.#copyHeld(), P = this.#put, { height } = N.head, from = mine === undefined ? 0 : mine.height;
    if (this.#away || (mine === undefined && !this.#begins) || (P !== null && P.busy && now - P.sent < LIVE.copy)) return;
    const tried = (hash, marks) => P !== null && P.hash === hash && (P.marks === marks || P.times > 0) && now - P.sent < (P.marks === marks ? Math.min(LIVE.putMost, LIVE.put * 2 ** Math.max(0, P.times - 1)) : LIVE.put);
    if (from > 0) {
      const known = N.marksOf(from), more = known.filter((k) => !mine.marked.includes(k));
      if (more.length > 0 && !tried(mine.hash, known.length)) { await this.#give(from, mine.hash, known.length, false); return; }
    }
    // (the first copy of all has the mark of the genesis's author, who alone begins)
    let at = Math.min(height - (height % KEEPERS.point), from + KEEPERS.above);
    while (at > from && !(N.keeps(at) && (mine !== undefined || N.marksOf(at).includes(this.#me)))) at -= KEEPERS.point;
    if (at <= from) { this.#point = null; return; }
    const hash = N.hashAt(at), marks = N.marksOf(at);
    if (this.#point === null || this.#point.hash !== hash || now < this.#point.since) this.#point = { hash, since: now };
    if (tried(hash, marks.length)) return;
    const my = N.waitOf(this.#me), place = N.last.holders.filter((k) => k !== this.#me && N.waitOf(k) < my).length;
    const due = this.#point.since + LIVE.put * place + (N.lotAt(at).every((k) => marks.includes(k)) ? 0 : LIVE.gather);
    if (now < due) return;
    if (place > 0 && this.#asked < due) { this.#readAt = Math.min(this.#readAt, now); return; } // has nobody before it put one? A copy is long, a reading is not
    await this.#give(at, hash, marks.length, true);
  }
  async #give(height, hash, marks, whole) {
    const copy = await this.#still(this.#node.copy(height, whole && this.#shelf.runs !== true)), now = this.#clock(), P = { busy: true, hash, marks, sent: now, times: this.#put?.hash === hash ? this.#put.times : 0 };
    this.#put = P;
    if (copy === null) { P.busy = false; return; }
    this.#ofShelf(() => this.#shelf.put(copy), (x) => {
      P.busy = false;
      if (x === null) return undefined;
      if ((x.why === 'storage') !== this.#unkept) { this.#unkept = !this.#unkept; this.#say('unkept', this.#unkept ? 'The place that keeps the World cannot save it now: the World goes on for some two minutes more, and then waits. Whoever runs it has to look at it.' : 'The place that keeps the World saves it again.', { over: !this.#unkept }); }
      if (whole && readLine(x)?.line.some((e) => e.hash === hash) === false) { P.times++; P.sent = this.#clock(); }
      return this.#onLine(x, now);
    });
  }

  // ---------------------------------------------------------------- messages

  /** Whose budget a sender spends: its own when it holds a land here, else that of all who hold none. */
  #budget(from) {
    const land = this.#known(from), key = land ? from : '', now = this.#clock();
    let b = this.#budgets.get(key);
    if (b === undefined) {
      if (this.#budgets.size > KEEPERS.lands) this.#budgets.clear(); // lands that came and went
      const k = land ? 1 : 2;
      b = { answers: new Budget(LIVE.answers * k, LIVE.answerRate * k, now), chars: new Budget(LIVE.charsBurst, LIVE.charsRate * k, now), messages: new Budget(LIVE.burst * k, LIVE.rate * k, now) };
      this.#budgets.set(key, b);
    }
    return b;
  }
  /** The part of a sender without a land in what they all share; null for a land. */
  #part(from) {
    if (this.#known(from)) return null;
    const now = this.#clock(), e = this.#each.get(from) ?? { answers: new Budget(EACH.answers, EACH.answerRate, now), messages: new Budget(EACH.burst, EACH.rate, now) };
    this.#each.delete(from); this.#each.set(from, e); if (this.#each.size > EACH.places) this.#each.delete(this.#each.keys().next().value);
    return e;
  }
  /** Is this an answer the keeper waits for from this sender? Those are bounded by its own questions. */
  #awaited(from, kind) {
    if (kind === 'ask') return this.#pull !== null && this.#pull.peer === from && this.#pull.asked;
    return false;
  }
  take(from, text) {
    const no = (why) => { this.stats.refused[why] = (this.stats.refused[why] || 0) + 1; return why; };
    this.stats.messages++;
    if (this.#mode === 'stopped') return no('stopped');
    if (!isHash(from) || from === this.#me || typeof text !== 'string') return no('shape');
    const end = text.slice(0, 8).indexOf('\n'), kind = end < 0 ? '' : text.slice(0, end), K = Object.hasOwn(KINDS, kind) ? KINDS[kind] : null;
    if (K === null) return no('kind');
    if (text.length > K.chars) return no('size');
    const now = this.#clock(), b = this.#budget(from), own = this.#part(from);
    if (K.answer !== undefined) { if (!this.#awaited(from, K.answer)) return no('not asked'); } else if (!b.messages.spendAs(own?.messages, now) || !b.chars.spend(text.length, now)) return no('too many');
    if (K.asks && !(b.answers.spendAs(own?.answers, now) && this.#answers.spend(1, now))) return no('too many');
    if (this.#inbox >= LIVE.inbox || this.#inboxChars + text.length > LIVE.inboxChars) return no('full');
    this.#inbox++; this.#inboxChars += text.length;
    this.#do(async () => {
      this.#inbox--; this.#inboxChars -= text.length;
      // every handler refuses what it cannot read; if one threw all the same, the message is refused and only the storage's own failures are the player's to know
      try { await this.#handle(from, kind, K, text.slice(end + 1)); } catch (e) { if (e === ENDED || e?.storage === true) throw e; this.stats.threw++; this.lastError = e; no('threw'); }
    });
    return '';
  }
  async #handle(from, kind, K, body) {
    const no = (why) => { this.stats.refused[why] = (this.stats.refused[why] || 0) + 1; };
    if (this.#mode === 'stopped') return undefined;
    if (K.texts === -1) return this.#onOrder(from, body);
    const lines = body.split('\n');
    let x;
    try { x = JSON.parse(lines[0]); } catch { return no('shape'); }
    if (!K.shape(x) || lines.length - 1 > K.texts) return no('shape');
    const texts = lines.slice(1);
    if (kind === 'hi' || kind === 'head') { this.#heard(from, x); if (kind === 'hi') this.#send(from, 'head', this.#headLine); return undefined; }
    if (kind === 'none' || kind === 'page') this.#heard(from, x.head); else this.#heard(from, null);
    if (kind === 'block') return texts.length === 1 ? this.#onBlock(from, x, texts[0]) : no('shape');
    if (kind === 'mark') {
      const r = await this.#still(this.#node.hear(x)), here = this.#node.last;
      // a land marks a milestone as soon as it holds it, so its mark can say that its clock and this one agree, also of lands that write nothing now. It never says that one is wrong: the second is the
      // writer's, and one that writes slowly, each block a second after its last, leaves the chain's seconds minutes behind, whoever marks them
      if (r.ok && r.why === undefined && x.land === from && here.holders.includes(from) && x.height === this.#stone.height && this.#clock() - this.#stone.when <= LIVE.stone) {
        const off = this.#node.atOf(x.height) - this.#second;
        if (Math.abs(off) <= LIVE.wrong) this.#offs.set(from, off);
      }
      // a mark of another block of a height this node is past: its sender holds another branch (the lands that write nothing say so only here)
      if (r.why === 'another block' && x.land === from && x.height <= here.height && x.height > here.height - KEEPERS.back) this.#heard(from, { at: here.at, hash: x.hash, height: x.height });
      return r.ok ? undefined : no('mark: ' + r.why);
    }
    if (kind === 'ask') return this.#answerAsk(from, x);
    if (kind === 'page') return this.#onPage(from, x, texts);
    return this.#onNone(from, x);
  }

  /** How much is remembered of others, in numbers (for the tests of the bounds). */
  get remembered() { return { budgets: this.#budgets.size, early: [...this.#early.values()].reduce((n, e) => n + e.size, 0), earlyChars: this.#earlyChars(() => true), inbox: this.#inbox, loose: this.#loose.size, looseChars: this.#looseChars(() => true), offs: this.#offs.size, peers: this.#peers.size, strangers: [...this.#peers.keys()].filter((x) => !this.#known(x)).length }; }
  /** What is remembered of a sender: its head as it last said it, and since when this node does not know it. */
  #heard(from, head) {
    const now = this.#clock();
    let p = this.#peers.get(from);
    if (p === undefined) {
      if (!this.#known(from) || this.#peers.size >= KEEPERS.lands + LIVE.peers) {
        // the places of the senders without a land heard longest ago
        const others = [...this.#peers].filter(([k]) => !this.#known(k)).sort((a, b) => a[1].heard - b[1].heard || (a[0] < b[0] ? -1 : 1));
        for (const [k] of others.slice(0, Math.max(0, others.length - LIVE.peers + 1))) this.#peers.delete(k);
      }
      p = { at: 0, blockFails: 0, blockUntil: 0, claim: -Infinity, dull: 0, fails: 0, first: now, hash: null, heard: now, height: 0, on: false, said: -Infinity, slow: 0, until: 0, weighed: -Infinity };
      this.#peers.set(from, p);
    }
    const before = p.said; p.heard = now; if (head !== null) p.said = now;
    // (on: its head before this one was a block of this chain, and it said so just now: one said before a cut says nothing of where it is after it)
    if (head !== null && head.hash !== p.hash) { const on = p.hash !== null && this.#node.hashAt(p.height) === p.hash; if (on) p.on = now - before <= 2 * LIVE.hello; if (on || p.hash === null) p.first = now; p.at = head.at; p.hash = head.hash; p.height = head.height; }
    return p;
  }
  /** The lands of this node's state it heard in the last minute. */
  #heardLands() { const now = this.#clock(); return this.#node.last.holders.filter((x) => x !== this.#me && this.#peers.has(x) && now - this.#peers.get(x).heard <= LIVE.heard); }
  /** A branch of this sender failed: it is not asked again for a while. */
  #ban(from) { const p = this.#peers.get(from); this.stats.failed++; if (p !== undefined) p.until = this.#clock() + Math.min(LIVE.banMost, LIVE.ban * 2 ** Math.min(20, p.fails++)); }

  // ---------------------------------------------------------------- blocks

  /** Has this node's clock seen a silence of so many seconds? Since it took the last block, or, of one it did not see made, by its second. */
  #silent(seconds) { return this.#clock() - this.#seen >= 1000 * seconds || this.#second - this.#node.last.at >= seconds + LIVE.slack; }

  async #onBlock(from, head, text) {
    const N = this.#node, now = this.#clock(), p = this.#peers.get(from), second = this.#second;
    if (head.at - second > KEEPERS.ahead) {
      // not taken now, whatever it is; but signed by a land it is that land's word for the time
      if (head.by !== from || !this.#counts(from) || now - p.claim < LIVE.claim) return;
      p.claim = now;
      const b = await this.#still(N.signedBlock(text));
      if (b !== null && b.author === from && b.hash === head.hash) this.#offs.set(from, b.at - second);
      return;
    }
    head = { ...head, second };
    if (N.hashAt(head.height) === head.hash) { this.#heard(from, head); return; }
    this.#heard(from, head);
    if (head.height > N.head.height + LIVE.loose || head.height <= N.head.height - KEEPERS.back) return;
    if (head.prev !== N.head.hash || now < p.blockUntil || this.#mode === 'line') { this.#keepLoose(from, head, text); return; }
    await this.#next(from, head, text);
    await this.#fromLoose();
  }
  #keepLoose(from, head, text) {
    // half of the characters at most of one sender, the oldest go when there are too many; one place a sender beyond half of them: nobody fills them all
    const drop = (whose, most) => { for (const [k, x] of this.#loose) { if (this.#looseChars(whose) + text.length <= most) break; if (whose(x)) this.#loose.delete(k); } };
    drop((x) => x.from === from, LIVE.looseChars / 2); drop(() => true, LIVE.looseChars);
    if (this.#loose.size >= LIVE.loose) { const mine = [...this.#loose].find(([, x]) => x.from === from); this.#loose.delete(mine !== undefined ? mine[0] : this.#loose.keys().next().value); }
    this.#loose.set(head.prev + ' ' + from, { from, head, text });
  }
  #looseChars(whose) { let n = 0; for (const x of this.#loose.values()) if (whose(x)) n += x.text.length; return n; }
  /** The next block, live: true when it is the head now. */
  async #next(from, head, text) {
    const r = await this.#still(this.#node.receive(text, { silent: (s) => this.#silent(s) }));
    if (r.ok) {
      if (r.known === true) return true;
      const f = this.#node.last;
      if (f.author === from && f.holders.includes(from)) this.#offs.set(from, f.at - head.second);
      this.#milestone();
      await this.#took();
      return true;
    }
    if (r.why === 'early' || r.why === 'future') { this.#keepLoose(from, head, text); return false; }
    if (r.why === 'height' || r.why === 'previous hash') return false; // the line lied, or the head moved on
    const p = this.#peers.get(from);
    if (p !== undefined) { p.blockUntil = this.#clock() + Math.min(LIVE.ban, 1000 * 2 ** Math.min(10, p.blockFails++)); p.until = Math.max(p.until, p.blockUntil); }
    this.stats.failed++;
    return false;
  }
  /** Blocks that came early and now follow the head, or whose silence this clock has now seen. */
  async #fromLoose() {
    for (let going = true; going;) {
      going = false;
      const N = this.#node;
      for (const [k, x] of [...this.#loose]) {
        if (x.head.height <= N.head.height) { this.#loose.delete(k); continue; }
        if (x.head.prev !== N.head.hash || this.#clock() < (this.#peers.get(x.from) || { blockUntil: 0 }).blockUntil) continue;
        this.#loose.delete(k);
        if (await this.#next(x.from, x.head, x.text)) { going = true; break; }
      }
    }
  }
  #milestone() { const h = this.#node.head.height; if (h % KEEPERS.milestone === 0) this.#stone = { height: h, when: this.#clock() }; }
  /** The head moved on by a block. */
  async #took() {
    this.#seen = this.#clock();
    if (this.#mine.size === 0 && this.#gone.size === 0) return;
    const { last } = this.#node.seqs(this.#me);
    for (const x of [...this.#gone.values()]) if (x.seq <= last && this.#node.heldAs(x.seq) === x.hash) {
      this.#ended(); // (whom it tells may stop it: what is not said now is said after the next start)
      await this.#keepOwn(x);
      this.#after(x);
    }
    for (const [seq, o] of this.#mine) if (seq <= last) { this.#ended(); if (this.#other(o, seq)) { this.#lose({ hash: o.hash, seq }); continue; } this.#mine.delete(seq); if (o.late === true) this.#after({ hash: o.hash, seq }); else this.#say('order', 'Your order is in the World.', { hash: o.hash, height: this.#node.head.height, seq, what: 'held' }); }
  }

  /**
   * The hashes of this node's blocks, the last ones first and then further apart: as far as it goes back every milestone, so that the answer begins close before the fork, and so that somebody whose
   * blocks begin at a copy, which is of such a height, finds one it holds.
   */
  #locator() {
    const N = this.#node, top = N.head.height, from = Math.max(1, N.held.from), out = [], name = (h) => { const x = h >= from ? N.hashAt(h) : undefined; if (x !== undefined && out.at(-1)?.[0] !== h) out.push([h, x]); };
    for (const back of [0, 1, 2, 4, 8, 16]) name(top - back);
    let h = KEEPERS.milestone * Math.floor((top - 17) / KEEPERS.milestone);
    for (; h >= from && h >= top - KEEPERS.back - KEEPERS.milestone; h -= KEEPERS.milestone) name(h);
    for (let step = KEEPERS.point; h >= from && out.length < LIVE.asks - 2; h -= step, step *= 2) name(h);
    name(from);
    out.push([0, N.genesisHash]);
    return out;
  }
  /**
   * Has the answer of one sender kept this node waiting too long? A branch from somebody without a land gives way to any land at once; one that
   * took LIVE.pull (twice as long each time it was too slow) to whoever else can be asked; and whatever comes must come at some pace.
   */
  #slow(pull, others, now) {
    if (pull.run !== undefined) return false;
    const land = (k) => this.#known(k), p = this.#peers.get(pull.peer), waited = Math.max(0, pull.waited + (pull.asked ? now - pull.since : 0) - this.#late(pull)), most = LIVE.pull * 2 ** Math.min(6, p === undefined ? 0 : p.slow);
    if (!pull.line && !land(pull.peer) && others.some(land)) return true;
    if (!pull.line && waited > most && others.some((k) => !land(pull.peer) || land(k))) return true;
    return waited > most + LIVE.pullBlock * pull.got + (1000 * pull.chars) / LIVE.pullChars;
  }
  /** ms more that this question may take by the link's own account: while it is on its way it is not said again. (But when there was a choice, and no question of this node was slow yet, the one asked may just have left: another is asked soon.) */
  #late(pull) { return this.#dumb || !pull.choice ? this.#link.late?.(pull.peer) ?? 0 : 0; }
  #dumb = false;
  /** Asks somebody whose head this node does not know, one at a time. */
  #ask() {
    const now = this.#clock(), N = this.#node, land = (k) => this.#known(k), pull = this.#pull;
    const unknown = [...this.#peers].filter(([, p]) => p.hash !== null && p.height > 0 && p.until <= now && now - p.heard <= LIVE.heard / 2 && now - p.first >= LIVE.loosen && N.hashAt(p.height) !== p.hash && p.at - this.#second <= KEEPERS.ahead + LIVE.slack);
    // (a chain that ends before the oldest block held here is no question about blocks: the line settles it)
    const list = unknown.filter(([k, p]) => !(p.height <= N.head.height && p.height < N.held.from) && (pull === null || k !== pull.peer) && this.#link.asks?.(k) !== false);
    if (pull !== null) {
      const p = this.#peers.get(pull.peer), dead = pull.asked ? now - pull.since > LIVE.answer + this.#late(pull) : pull.due === true && now - pull.since > LIVE.unasked;
      if (!dead && !this.#slow(pull, list.map(([k]) => k), now)) return;
      if (pull.asked && pull.got === 0) this.#dumb = true;
      if (p !== undefined) { if (!dead) p.slow++; p.until = Math.max(p.until, now + LIVE.answer * 2 ** Math.min(3, p.dull++)); }
      this.#pull = null;
    }
    // (somebody is ahead who cannot be asked: those who can say where they are, for they may have written nothing since they last said so)
    if (list.length === 0 && now >= this.#hello && unknown.some(([k]) => this.#link.asks?.(k) === false)) { this.#hello = now + LIVE.hello; this.#send(null, 'hi', this.#headLine); }
    if (list.length === 0) return;
    // lands before others, and of them those that last had something to give, the highest first; what others say of their height is worth nothing
    const lands = list.filter(([k]) => land(k)), from = lands.length > 0 ? lands : list, idle = Math.min(...from.map(([, p]) => p.dull + p.slow)), fit = from.filter(([, p]) => p.dull + p.slow === idle), best = lands.length > 0 ? Math.max(...fit.map(([, p]) => p.height)) : 0;
    const top = fit.filter(([, p]) => p.height >= best).sort((a, b) => (a[0] < b[0] ? -1 : 1)), [peer, p] = top[Math.floor(this.#random() * top.length)];
    this.#pull = { asked: true, chars: 0, choice: list.length > 1, from: N.head.height, got: 0, id: ++this.#ids, line: false, marks: [], peer, since: now, texts: [], to: p.height, waited: 0 };
    this.stats.asked++;
    this.#send(peer, 'ask', { from: this.#locator(), id: this.#pull.id });
  }
  async #answerAsk(from, { id, from: list }) {
    const N = this.#node, at = list.find(([h, hash]) => (h === 0 ? hash === N.genesisHash && N.held.from <= 1 : N.hashAt(h) === hash && h >= N.held.from - 1));
    this.stats.answered++;
    if (at === undefined) { this.#send(from, 'none', { head: this.#headLine, id }); return; }
    // (a link may say that this one can be sent less at once)
    const texts = [], most = Math.min(LIVE.pageChars, this.#link.most?.(from) ?? LIVE.pageChars);
    let chars = 0, h = at[0] + 1;
    for (; h <= N.head.height && texts.length < LIVE.page; h++) {
      const t = await this.#still(N.block(h));
      if (t === undefined || (texts.length > 0 && chars + t.length > most)) break;
      texts.push(t); chars += t.length;
    }
    const last = h - 1;
    this.#send(from, 'page', { after: at[0], head: this.#headLine, id, last: [last, N.hashAt(last) || at[1]], marks: N.marksAfter(at[0], last), more: last < N.head.height }, ...texts);
  }
  /** The sender asked has nothing this node lacks, or nothing that wins: it is asked again later, and later. */
  /** Its branch is another one than this node's, and does not win, or is the line's to settle. */
  #apart(peer) { const p = this.#peers.get(peer); if (p !== undefined) p.weighed = this.#clock(); this.#dull(peer); }
  #dull(peer) { const p = this.#peers.get(peer); if (p !== undefined) p.until = this.#clock() + Math.min(30000, 2000 * 2 ** Math.min(4, p.dull++)); }
  #onNone(from, x) {
    const pull = this.#pull;
    if (pull !== null && pull.asked && pull.peer === from && pull.id === x.id) { this.#pull = null; this.#dumb = this.#clock() - pull.since > LIVE.answer; this.#apart(from); }
  }
  async #onPage(from, x, texts) {
    const pull = this.#pull, N = this.#node;
    if (pull === null || !pull.asked || pull.peer !== from || pull.id !== x.id) return;
    pull.asked = false; pull.waited += this.#clock() - pull.since; this.#dumb = this.#clock() - pull.since > LIVE.answer;
    pull.to = Math.max(pull.to, x.head.height);
    if (texts.length === 0) { if (!pull.texts.length) { this.#pull = null; this.#dull(from); return; } } else if (x.last[0] !== x.after + texts.length) { this.#pull = null; this.#ban(from); return; }
    if (pull.texts.length === 0) {
      pull.fork = x.after;
      // blocks that follow the head are run as they come; a branch is weighed whole
      pull.line = N.hashAt(x.after) === N.head.hash;
      if (pull.line) this.#setOut(N.head.height);
      // the two parted before the oldest state held here: no blocks lead to the line's last copy
      if (!pull.line && N.hashAt(x.after) === N.genesisHash && N.held.from > 1) { this.#pull = null; this.#apart(from); if (this.#going !== null) this.#going.moved = -Infinity; return; }
      // farther than one of the two goes back by itself: both sides leave it to the line. On the way to a copy the others' side may be as long as what is run of missed blocks
      if (!pull.line && (N.head.height - x.after > KEEPERS.back || x.head.height - x.after > (this.#going === null ? KEEPERS.back : KEEPERS.kept))) { this.#pull = null; this.#apart(from); return; }
    }
    if (!pull.line && !this.#follows(pull.last ?? [x.after, N.hashAt(x.after)], texts, x.last)) { this.#pull = null; this.#ban(from); return; }
    for (const t of texts) { pull.texts.push(t); pull.chars += t.length; pull.got++; }
    if (this.#going !== null && texts.length > 0) this.#going.moved = this.#clock();
    pull.marks.push(...x.marks);
    pull.last = x.last; pull.more = x.more && texts.length > 0;
    pull.due = !pull.line && pull.more && pull.texts.length <= (this.#going === null ? 2 * KEEPERS.back : KEEPERS.kept) && pull.chars <= KEEPERS.keptChars;
    await this.#follow();
  }
  /** Are these texts blocks, one after the other, from the one after `before` to `last` ([height, hash])? What is in them is looked at later. */
  #follows([height, prev], texts, last) {
    for (const t of texts) { const r = readBlock(t, this.#node.params.version); if (r.bad || r.block.height !== ++height || (prev !== undefined && r.block.prev !== prev)) return false; prev = blockHash(r.block); }
    return texts.length === 0 || prev === last[1];
  }
  /** The next page, no sooner than whoever answers will take the question. */
  #askMore() {
    const pull = this.#pull, now = this.#clock();
    if (now - pull.since < 1000 / LIVE.answerRate || this.#link.asks?.(pull.peer) === false) return;
    pull.asked = true; pull.due = false; pull.id = ++this.#ids; pull.since = now;
    this.#send(pull.peer, 'ask', { from: [pull.last], id: pull.id });
  }
  /** One piece of the work on what the last question brought. What throws in it for what is in a text, which nothing should, ends the question: no player is told of it. */
  async #follow() {
    const pull = this.#pull;
    try { await this.#followOn(); } catch (e) {
      if (e === ENDED || e?.storage === true) throw e;
      this.stats.threw++; this.lastError = e;
      if (pull !== null) { if (this.#pull === pull) this.#pull = null; this.#ban(pull.peer); }
    }
  }
  async #followOn() {
    const pull = this.#pull, N = this.#node;
    if (pull === null) { await this.#fromLoose(); return; }
    if (pull.asked) return;
    if (pull.due) { this.#askMore(); return; }
    const more = () => { const id = pull.id; this.#timers.setTimeout(() => { if (this.#pull === pull && pull.id === id && this.#mode !== 'stopped' && !pull.queued) { pull.queued = true; this.#do(() => { pull.queued = false; return this.#pull === pull ? this.#follow() : undefined; }); } }, 1); };
    if (pull.line) {
      let ran = this.#clock();
      for (let i = 0; i < LIVE.run && pull.texts.length > 0; i++) {
        const r = await this.#still(N.receive(pull.texts[0], { silent: (s) => this.#silent(s) }));
        if (this.#pull !== pull) return;
        if (r.ok) {
          const { length } = pull.texts.shift(), now = this.#clock();
          if (r.known !== true) { this.#nearer(1, length, now - ran); await this.#took(); }
          ran = now;
          if (this.#pull !== pull) return; // woken meanwhile: it listens again, and asks again for what is left
          continue;
        }
        this.#pull = null;
        if (r.why === 'early' || r.why === 'future') this.#dull(pull.peer);
        else if (r.why === 'height' || r.why === 'previous hash') { /* the head moved while it came: it is asked again */ } else this.#ban(pull.peer);
        return;
      }
      this.#onWay(N.head.height, pull.to);
      if (pull.texts.length > 0) { more(); return; }
      if (pull.more) { this.#askMore(); return; }
      this.#pull = null; this.#good(pull.peer); this.#arrived();
      await this.#fromLoose();
      return;
    }
    if (pull.run === undefined) {
      const w = await this.#still(N.weigh(pull.texts, pull.marks, this.#by));
      if (this.#pull !== pull) return;
      if (!w.ok && w.why === 'next') { pull.line = true; this.#setOut(N.head.height); await this.#follow(); return; }
      if (!w.ok || !w.wins) {
        this.#pull = null;
        if ((w.ok && w.stop && !w.later) || w.why === 'text') this.#ban(pull.peer); else this.#apart(pull.peer);
        return;
      }
      pull.texts = []; pull.stop = w.stop !== '' && !w.later;
      pull.run = await this.#still(N.tryBranch(w));
      if (this.#pull !== pull) return;
      pull.there = w.there; pull.top = w.fork + w.list.length;
      // its branch wins, and this node (opened again since) holds no state from before the two parted: the line settles it, and no blocks lead to its last copy
      if (pull.run === null) { this.#pull = null; this.#apart(pull.peer); if (this.#going !== null) this.#going.moved = -Infinity; return; }
      pull.began = this.#setOut(w.fork);
    }
    const s = await this.#still(pull.run.step(LIVE.run));
    if (this.#pull !== pull) return;
    // (who left with a block that nobody else has comes back by a branch: he is told of his way as anybody is)
    if (s.ok) this.#onWay(pull.top - (s.of - s.ran), pull.to);
    if (!s.done) { more(); return; }
    this.#pull = null;
    if (!s.ok || pull.stop) this.#ban(pull.peer); else this.#good(pull.peer);
    const had = this.#has, g = s.ok ? await N.goTo(pull.run, this.#by) : s;
    if (!g.ok) { if (pull.began) this.#trip = null; return; }
    if (g.blocks > 0 && this.#trip !== null) this.#trip.had = this.#has; // ('branch' says that the land is gone)
    await this.#moved(g, had && !this.#has);
    // (what follows the pages that were weighed is asked for next, and is of the same way)
    if (!pull.more || N.head.height >= pull.to) this.#arrived();
  }
  /** The way back to the others' head begins, after the block of this height, if none is under way: does it? */
  #setOut(from) { if (this.#trip !== null) return false; this.#trip = { at: this.#node.last.at, from, had: this.#has, share: 0, told: false }; return true; }
  /** The blocks up to that height were run: of a long way the player is told how much is behind him. */
  #onWay(height, to) {
    const trip = this.#trip;
    if (trip === null || (height - trip.from < LIVE.run && !trip.told)) return;
    trip.told = true; trip.share = Math.max(trip.share, Math.min(1, (height - trip.from) / Math.max(1, to - trip.from)));
    this.#say('behind', 'Catching up with the World: ' + Math.floor(100 * trip.share) + '% of what you missed.', { height, share: trip.share, target: to });
  }
  #arrived() {
    const trip = this.#trip, { height } = this.#node.head; this.#trip = null;
    if (trip === null || !trip.told) return;
    const gone = trip.had && !this.#has, seconds = Math.max(0, this.#node.last.at - trip.at);
    this.#say('back', 'You are back: your computer ran the ' + (height - trip.from) + ' blocks you missed (' + inWords(seconds) + ').' + (gone ? GONE : ''), { blocks: height - trip.from, gone, seconds });
  }
  #good(peer) { const p = this.#peers.get(peer); if (p !== undefined) { p.dull = 0; p.slow = 0; p.until = 0; } }
  /** This node is on another branch now. */
  async #moved(g, gone) {
    this.#seen = this.#clock(); this.stats.moved++;
    if (this.#going !== null) this.#wrote = 0;
    this.#ended();
    await this.#again();
    if (g.blocks > 0) this.#say('branch', 'The World went on without the last ' + inWords(g.seconds) + ' that were played here: they were undone.' + (gone ? GONE : ''), { back: g.back.length, blocks: g.blocks, fork: g.fork, gone, lands: g.lands, lost: g.lost.length, rule: g.by, seconds: g.seconds });
    await this.#took();
    this.#seen = this.#clock();
    await this.#fromLoose();
  }

  // ---------------------------------------------------------------- writing

  async #write() {
    const N = this.#node, now = this.#clock(), last = N.last, s = this.#second, wait = N.waitOf(this.#me);
    if (this.#waking !== null && N.head.height !== this.#waking.after) this.#waking = null;
    if (this.#behind || !this.#mayWrite()) return;
    const since = now - this.#seen, again = N.head.height + 1 <= this.#wrote ? 1000 * LIVE.rewrite : 0;
    let at;
    // more than one land says this clock is wrong: its blocks would be refused; yet nobody's word stops it for good
    if (this.#wrongBy >= 2 && since < 1000 * wait + LIVE.heard) return;
    if (this.#waking !== null && now < this.#waking.from) return;
    if (this.#waking !== null && last.at + wait <= s) at = s; // the chain's own seconds show the silence: this clock need not have seen it
    else if (wait === 1) { if (!(s > last.at ? since >= again : since >= 2000 + again)) return; at = Math.max(s, last.at + 1); }
    else { if (since < 1000 * wait + again) return; at = Math.max(s, last.at + wait); }
    if (at > s + LIVE.lead) return;
    const r = await N.author({ at, chars: LIVE.orders });
    if (!r.ok) return;
    // (written once after that wait, nobody else having come first, the heights that follow have their usual pace: else a World whose lands each played alone for a minute goes on at a block in ten seconds for ten)
    this.#wrote = again > 0 && since >= again ? r.height : Math.max(this.#wrote, r.height); this.stats.written++; this.#milestone();
    this.#ended();
    this.#send(null, 'block', { at, by: this.#me, hash: r.hash, height: r.height, prev: last.hash }, r.text);
    await this.#took();
  }

  // ---------------------------------------------------------------- the clock

  /** Does the player hold a land in the World as it is here? */
  get #has() { return this.#node.last.holders.includes(this.#me); }
  /** How far this clock is behind the last copy, whose second is past: seconds, or 0 when that is no more than two clocks may differ by. */
  get #lag() { const last = this.#line.line[0], s = last === undefined ? 0 : last.at - this.#second; return s > LIVE.wrong ? s : 0; }
  /** What the lands heard in the last minutes say of this clock, each by the last block it signed, or by a mark when that agrees: seconds it is wrong by, or 0 unless more than half of them say so. */
  #checkClock() {
    const now = this.#clock();
    for (const k of this.#offs.keys()) { const p = this.#peers.get(k); if (p === undefined || now - p.heard > LIVE.offs || !this.#counts(k)) this.#offs.delete(k); }
    const all = [...this.#offs.values()].sort((a, b) => a - b), most = [all.filter((x) => x > LIVE.wrong), all.filter((x) => x < -LIVE.wrong)].find((x) => 2 * x.length > all.length) ?? [];
    if (this.#shelfOff !== null && now - this.#shelfOff.when > LIVE.offs) this.#shelfOff = null;
    const said = this.#shelfOff, off = said !== null ? said.off : most.length > 0 ? most[most.length >> 1] : this.#lag;
    this.#wrong = off; this.#wrongBy = said === null || said.off !== 0 ? most.length : 0;
    if ((off === 0) === (this.#told === 0)) return;
    this.#told = off;
    this.#say('clock', off === 0 ? 'This computer\'s clock agrees with the World again.' : 'This computer\'s clock is ' + inWords(Math.abs(off)) + (off > 0 ? ' behind' : ' ahead of') + ' the World\'s: set it right, or your land cannot take part.', { seconds: off });
  }

  #clockWords(off) { return 'its clock is ' + inWords(Math.abs(off)) + (off > 0 ? ' behind' : ' ahead of') + ' the World\'s.'; }

  // ---------------------------------------------------------------- orders

  order(fields) {
    return new Promise((done) => {
      const stopped = () => resolve({ ok: false, why: 'stopped', text: 'Your computer is not in the World now: open the World again to give orders.' }), resolve = (r) => { this.#given.delete(stopped); done(r); };
      if (this.#mode === 'stopped' || this.#watches) { stopped(); return; }
      if (this.#away || (this.#phase === 'live' && !this.#mayWrite())) { resolve({ ok: false, why: 'offline', text: this.#shelfOff !== null && this.#shelfOff.off !== 0 ? 'The World cannot go on from your computer now: ' + this.#clockWords(this.#shelfOff.off) + ' Set it right, and give the order again.' : 'The World cannot go on from your computer now: the place that keeps it has not taken what was played last. Give the order again when it does.' }); return; }
      if (this.#shelfOff !== null && this.#shelfOff.off !== 0) { resolve({ ok: false, why: 'clock', text: 'The World cannot go on from your computer now: ' + this.#clockWords(this.#shelfOff.off) + ' Set it right, and give the order again.' }); return; }
      if (this.#phase !== 'live') { resolve(this.#waits && this.#node.head.height > 0 ? { ok: false, why: 'behind', text: this.#waiting + ' Give the order again then.' } : { ok: false, why: 'behind', text: this.#node.head.height === 0 ? 'Your computer has no World yet: it waits for one.' : 'Your computer is catching up with the World: give the order again in a moment.' }); return; }
      this.#given.add(stopped);
      this.#do(async () => {
        if (this.#mine.size >= LIVE.perLand) { resolve({ ok: false, why: 'too many', text: 'Too many of your orders wait to enter the World.' }); return; }
        try {
          const N = this.#node, seq = N.seqs(this.#me).next, o = await signOrder(this.#land, N.genesisHash, seq, fields), text = canon(o);
          if (text.length > LIVE.order) { resolve({ ok: false, why: 'too long', text: 'An order is at most ' + LIVE.order + ' characters.' }); return; }
          if (!this.#given.has(stopped)) return; // stopped while it was signed
          this.#given.delete(stopped); // from here on it is given, whatever comes: it is kept and its answer says so, also when stop() comes now (it is sent after the next start)
          const r = await N.submit(o);
          if (!r.ok) { resolve({ ok: false, text: r.text || 'the order is refused: ' + r.why, why: r.why }); return; }
          this.#mine.set(seq, { hash: r.hash, sent: this.#clock(), text });
          await this.#keepOwn({ hash: r.hash, seq, text }).catch((e) => { if (e !== ENDED) throw e; });
          this.#send(null, 'order', null, text);
          resolve({ hash: r.hash, ok: true, seq });
        } catch (e) { resolve({ ok: false, text: e.message, why: 'shape' }); }
      });
    });
  }
  async #keepOwn(o) {
    const drop = [], after = [];
    this.#forget(o.hash);
    // (one that came in late may have later ones after it)
    while (this.#own.length > 0 && this.#own[this.#own.length - 1].seq >= o.seq) { const x = this.#own.pop(); if (x.seq > o.seq && this.#node.heldAs(o.seq) === o.hash) after.unshift(x); else this.#ownChars -= x.text.length; }
    this.#own.push(o, ...after); this.#ownChars += o.text.length;
    while (this.#own.length > LIVE.own || this.#ownChars > LIVE.ownChars) { const x = this.#own.shift(); this.#ownChars -= x.text.length; drop.push(x.seq); }
    await this.#still(this.#save(ownName(o.seq), o.text));
    for (const seq of drop) await this.#still(this.#unsave(ownName(seq)));
  }
  async #openOwn() {
    const list = [], here = new Set(this.#own.map((x) => x.seq));
    for (const name of (await this.#still(this.#storage.list('own/'))).sort()) {
      const text = await this.#still(this.#storage.get(name)), o = text === undefined ? null : parseCanon(text); // (a damaged text is no order)
      if (isRecord(o) && o.signer === this.#me && whole(o.seq)) { if (!here.has(o.seq)) list.push({ hash: orderHash(o), seq: o.seq, text }); } else await this.#still(this.#unsave(name));
    }
    this.#own = [...list, ...this.#own].sort((a, b) => a.seq - b.seq); this.#ownChars = this.#own.reduce((n, x) => n + x.text.length, 0); this.#opened = true;
  }
  /**
   * The chain under the player's orders changed: those with a number no block of it holds wait again, as long as none before them is missing;
   * the others can never be held, nor can one whose number a block gave to another order of the player's: one signed on another computer, or here before this
   * node knew the World as it is.
   */
  async #again() {
    const N = this.#node;
    for (const x of [...this.#own]) {
      this.#ended();
      const { last, next } = N.seqs(this.#me);
      if (x.seq <= last) { if (this.#other(x)) this.#lose(x); continue; } // a block holds it: #took says so
      if (x.seq < next) { if (!this.#mine.has(x.seq)) this.#back(x); continue; } // the node's queue has it
      const r = x.seq === next ? await this.#still(N.submit(JSON.parse(x.text))) : { ok: false };
      if (r.ok) { if (!this.#mine.has(x.seq)) this.#back(x); continue; }
      this.#lose(x);
    }
    if (!this.#watches) for (const o of await this.#still(N.queued(this.#me))) await this.#adopt(o);
  }
  /** An order of the player's that waits here and was signed on another computer: this one's orders are numbered after it, and nobody can hold them who lacks it. So it is sent like one of this computer's until a block holds it. */
  async #adopt(o) {
    if (this.#mine.has(o.seq)) return; const text = canon(o), hash = orderHash(o);
    this.#mine.set(o.seq, { hash, late: this.#gone.has(hash), sent: 0, text }); // (late: its player was told that it was lost)
    await this.#keepOwn({ hash, seq: o.seq, text });
  }
  #after(x) { this.#say('order', 'An order you were told was lost is in the World after all: another computer still had it.', { hash: x.hash, height: this.#node.head.height, late: true, seq: x.seq, what: 'held' }); }
  /** Did a block give the number of this order to another one? */
  #other(x, seq = x.seq) { const h = this.#node.heldAs(seq); return h !== undefined && h !== x.hash; }
  #back(x) { this.#mine.set(x.seq, { hash: x.hash, sent: 0, text: x.text }); this.#say('order', 'Your order is in no block of the World as it is now: it waits to enter again.', { hash: x.hash, seq: x.seq, what: 'back' }); }
  #forget(hash) { const x = this.#gone.get(hash); if (x !== undefined) { this.#goneChars -= x.text.length; this.#gone.delete(hash); } }
  #lose(x) {
    const i = this.#own.findIndex((y) => y.hash === x.hash);
    if (i >= 0) { const { hash, seq, text } = this.#own[i]; this.#forget(hash); this.#gone.set(hash, { hash, seq, text }); this.#goneChars += text.length; for (const k of this.#gone.keys()) { if (this.#gone.size <= LIVE.own && this.#goneChars <= LIVE.ownChars) break; this.#forget(k); } }
    if (i >= 0) { this.#ownChars -= this.#own[i].text.length; this.#own.splice(i, 1); this.#unsave(ownName(x.seq)); }
    this.#mine.delete(x.seq);
    this.#say('order', 'Your order is not in the World as it is now, and this computer cannot send it again: give it again if you still want it.', { hash: x.hash, seq: x.seq, what: 'lost' });
  }
  #resend() {
    const now = this.#clock();
    let n = 0;
    for (const [, o] of [...this.#mine].sort((a, b) => a[0] - b[0])) if (now - o.sent >= LIVE.resend && n < LIVE.early) { o.sent = now; n++; this.#send(null, 'order', null, o.text); }
  }
  async #onOrder(from, text) {
    const N = this.#node, no = (why) => { this.stats.refused[why] = (this.stats.refused[why] || 0) + 1; };
    let o;
    try { o = JSON.parse(text); } catch { return no('shape'); }
    if (!isRecord(o) || !isHash(o.signer) || !whole(o.seq)) return no('shape');
    const { next } = N.seqs(o.signer);
    if (o.seq > next + LIVE.early) { this.#heard(from, null); return no('gap'); }
    // the chain's data or nothing: a fraction, or lists in lists without end, have no text a block could hold
    if (o.seq >= next) { try { o = parseCanon(canon(o)); } catch { o = null; } if (o === null) return no('shape'); }
    this.#heard(from, null);
    if (o.seq < next) return undefined; // a block or the queue holds it
    if (o.seq > next) {
      return this.#keepEarly(o, text.length, no);
    }
    for (let x = o; x !== undefined;) {
      const land = N.last.holders.includes(x.signer), by = N.waitingBy, mine = by.find(([k]) => k === x.signer), long = canon(x).length, sum = (list, i) => list.reduce((n, y) => n + y[i], 0);
      if (N.queueLength >= LIVE.queue || sum(by, 2) + long > LIVE.queueChars || (mine !== undefined && (mine[1] >= LIVE.perLand || mine[2] + long > LIVE.perLandChars))) return no('queue');
      const others = land ? [] : by.filter(([k]) => !N.last.holders.includes(k));
      if (!land && (sum(others, 1) >= LIVE.strangers + (mine === undefined ? EACH.first : 0) || sum(others, 2) + long > LIVE.strangersChars)) return no('queue');
      const r = await this.#still(N.submit(x));
      if (!r.ok) return no('order: ' + r.why);
      if (x.signer === this.#me && !this.#watches) await this.#adopt(x);
      const e = this.#early.get(x.signer), seq = x.seq + 1;
      x = undefined;
      if (e !== undefined) { x = e.get(seq)?.order; for (const k of e.keys()) if (k <= seq) e.delete(k); if (e.size === 0) this.#early.delete(o.signer); }
    }
    return undefined;
  }

  /** The characters of the orders kept whose one before is on its way, of the signers `whose` says. */
  #earlyChars(whose) { let n = 0; for (const [k, e] of this.#early) if (whose(k)) for (const x of e.values()) n += x.chars; return n; }
  /** Keeps an order until the one before it comes: signed well, few of a signer, and of so many characters; all who hold no land share one small place. */
  async #keepEarly(order, chars, no) {
    const N = this.#node, who = order.signer, land = (k) => N.last.holders.includes(k), here = land(who);
    if (this.#early.get(who)?.has(order.seq)) return undefined;
    // those whose number a block or the queue has passed meanwhile
    for (const [k, e] of this.#early) { const { next } = N.seqs(k); for (const seq of e.keys()) if (seq < next) e.delete(seq); if (e.size === 0) this.#early.delete(k); }
    const own = this.#early.get(who);
    if (own !== undefined && (own.size >= LIVE.early || this.#earlyChars((k) => k === who) + chars > LIVE.earlyOwn)) return no('gap');
    if (this.#earlyChars((k) => land(k) === here) + chars > (here ? LIVE.earlyChars : LIVE.earlyStrangers) || (own === undefined && this.#early.size >= 2 * KEEPERS.lands)) return no('gap');
    const why = await this.#still(N.checkOrder(order));
    if (why) return no('order: ' + why);
    if (own === undefined) this.#early.set(who, new Map([[order.seq, { chars, order }]])); else own.set(order.seq, { chars, order });
    return undefined;
  }

}
