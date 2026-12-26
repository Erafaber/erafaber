// The registry of programs: part of the chain's state, kept in the same store as the programs'
// keys, under keys that begin with `~` (HIDDEN), which no program reaches whatever its reach
// declares: a declaration with a pattern that begins with `~` is refused (216) at install and in a
// genesis, and the box is run with `hidden: "~"`, so a read, write, delete or scan of such a key is
// a fault (216) and a scan of a shorter prefix never shows one (a placeholder filled with "~seq"
// included). A program of mine reaches besides only keys that begin with its owner, a participant
// of 64 hex digits, and a `/` (isMine below); a seed program what the genesis declares for it.
//
// A version replaced by an install is retired unless the install says keep: true; its owner may
// retire a kept version later (a retire order); a retired version is never called (217, by id or
// by name@N, from an order or a program) nor installed again, and its record stays to be read.
//
// Seed programs are installed at block 0 from the genesis (installSeeds): owned by the chain itself,
// SEED_OWNER ("chain"), which is not a key (not 64 hex digits): no one can sign an order with it,
// so no install can replace them (an install writes under its signer's own names only); later
// deliveries change them as rules of all. Their size is "rule" and their reach is their own,
// which may be wider than one owner.
//
//   ~prog/<owner>/<id>     {era, name, owner, reach: {read, write}, size, source}: written once, when
//                          the owner first installs the id, and never again
//   ~state/<owner>/<id>    {name, state}: state "in force", "replaced" (kept: it may still be
//                          called by id or name@N) or "retired" (never called again)
//   ~name/<owner>/<name>   {id, versions}: the id in force under the name and how many installs
//                          the name has had
//   ~ver/<owner>/<name>/N  the id of version N of the name (a call's "name@N"), kept for ever
//   ~seq/<participant>     the last sequence number of the participant's orders (chain.js)
//   ~inv/<owner>/<name>    (a chain with $FABER) the inventor: the author of the proposal that first put the name in
//                          force for everyone ("chain" for a seed), never changed by a later version
//   ~msg/ ~queue/ ~sent/ ~out/ ~msgat   (chain version 5) the messages between programs: messages.js
//   ~ask/ ~asks/ ~asked/ ~link/ ~stand/ ~wait/ ~idle/ ~in/ ~group/   (chain version 6) live links and groups: links.js
// A rule's or seed's version a change of the view replaced (upgrade.js) is "replaced" and called by nothing (217), so
// that a review of the view version can put it back in force.
// Every record is small but the program's own, and an install or a call reads and writes the same
// few keys whatever the name's history: a name with thousands of versions costs what a new one
// costs (an install writes its own source once, and four keys of a few dozen characters).
//
// A program's id is SHA-256 of one canonical text of its language version, its source and its
// declared reach (programId), and on chain version 5 of its entries' reach and its inbox when it declares them
// (declare.js). A participant names their programs with their own names ([A-Za-z0-9_-],
// 1 to 64 characters); on the chain, and in a call between programs, a program is
// "<owner>.<name>": the owner's public key, a dot, the name (the box's names of calls have no `/`).
//
// A RULE WITH COPIES (chain version 7, CONTRACT.md row 9b2). A rule or a seed that declares copies: true is one record here,
// as any rule, and a program for each participant besides: "chain.<rule>.<participant>" (copyName). Nothing is written for
// a copy: find() answers for the name with the rule's version and the participant as its owner, so a copy is there from the
// start, for as long as the rule is, and a new version by vote is every copy's at once whatever their number. Its keys, its
// queue, its links and its numbers are kept under its own name, as any program's, by whoever first makes it act and pays.

import { compile, declareReach, ENDING, LIMITS_V2, REASON_V2 } from './box.js';
import { canon, parseCanon } from './canon.js';
import { hash, isParticipant, isHash } from './crypto.js';
import { SELF, writesOwn, declareShape, entriesAndInbox, declaredData, besideFields } from './declare.js';
import { slotsOf } from './reach.js';
import { LIMITS_V6, RULES } from './limits.js';

/** The sizes of program; only "mine" is installed by an order in this version of the chain ("rule": the seed programs). */
export const SIZES = Object.freeze(['mine', 'thing', 'rule']);
/** The language versions a chain of version 1 or 2 runs. */
export const ERAS = Object.freeze([2]);
/** The language versions a chain of version 3 runs: version 2 and Era version 3 (the path search built into the box). */
export const ERAS_V3 = Object.freeze([2, 3]);
/** The language versions a chain of version 4 runs: versions 2 and 3 and Era version 4 (fuel(), the decimals, the long-key price). */
export const ERAS_V4 = Object.freeze([2, 3, 4]);
/**
 * The language version a chain of version 5 runs: Era version 5 alone, seeds included (a new program is written in the
 * newest version only: the maintainer, 2026-12-22), so that every program of the chain meets the others in one way.
 */
export const ERAS_V5 = Object.freeze([5]);
/** The language version a chain of version 6 runs: Era version 6 alone, for the same reason. */
export const ERAS_V6 = Object.freeze([6]);
/** Do the programs of a chain that runs these versions meet by reading and by message (chain version 5 on)? */
const meets = (eras) => eras[eras.length - 1] >= 5;
/** Where a program found (find) keeps slots: ["<place>/", ...]. */
const placesIn = (f) => (f.reason !== undefined || f.slots === null || f.slots === undefined ? NO_PLACES : f.slots.places);
const NO_PLACES = Object.freeze([]);
/** The language versions a chain of `version` runs. */
export const erasOf = (version) => (version >= 6 ? ERAS_V6 : version >= 5 ? ERAS_V5 : version >= 4 ? ERAS_V4 : version >= 3 ? ERAS_V3 : ERAS);

/** The reasons the chain adds to the box's (an ending refused, 5). */
export const CHAIN_REASON = Object.freeze({
  sizeNotBuilt: 301, // an install of a size other than mine (not built in this version), or no size
  badName: 302, // a participant's own name that is not 1 to 64 of A-Z a-z 0-9 _ -
  reachNotMine: 303, // a program of mine that declares a pattern outside its owner's part ({owner}/ or the owner's key and /)
  noName: 304, // a call of a name that is not in the registry
  noId: 305, // a call with a fixed id that is not one of the name's
  eraUnknown: 306, // a language version the chain does not run
  alreadyInstalled: 307, // the id is in force under this name already, or is the owner's under another name
  notKept: 308, // a retire order of the version in force (only a kept version is retired)
  // proposals and validators (judge.js)
  enrolled: 309, // an enrol order of a participant who is enrolled already
  notEnrolled: 310, // an enrol order that leaves, of a participant who is not enrolled
  hasDelegate: 311, // a delegation by a participant who has a delegated key already (withdraw it first)
  votesOnly: 312, // an order signed by a key delegated for votes that is not a vote for its participant
  badDelegate: 313, // a delegation to the signer itself, to an enrolled key, to a key that has a delegate or is one
  noDelegate: 314, // a withdrawal of a delegation by a participant who has none
  notHeld: 315, // a proposal that depends on a program its author does not hold (in force for everyone, or the author's own)
  tooManyWaiting: 316, // a proposal of an author who has JUDGE.pending proposals waiting already
  noProposal: 317, // a vote or a replacement of a proposal that does not exist
  notOnJury: 318, // a vote by a participant who has no seat on the proposal's jury
  ownProposal: 319, // a vote by the proposal's author
  votedAlready: 320, // a second vote of one seat
  decided: 321, // a vote or a replacement after the proposal was decided
  notDeclared: 322, // a correction of a number the proposal does not declare
  notADay: 323, // a replacement before a day in blocks passed without a vote of any seat
  nobodyElse: 324, // a replacement when no other eligible validator exists (besides the author and the jury)
  tooManyValidators: 325, // an enrol order when JUDGE.validators are enrolled
  // a rule of all (rules.js, chain version 2)
  notActive: 326, // a proposal of a rule or of the charter by a participant who is not active
  voteOpen: 327, // a proposal of a name whose vote is open (from its proposal until it is refused or in force)
  tooManyOpenOfAuthor: 328, // a proposal of a participant who has RULES.openPer votes open
  tooManyOpen: 329, // a proposal when RULES.open votes are open
  tooManyEvery: 330, // a rule that runs at every block past the bound (RULES.every, in force or proposed)
  notAVoteOfAll: 331, // a ballot for a proposal judged by a jury
  notAJury: 332, // a jury's vote, or a replacement, for a vote of all
  notInElectorate: 333, // a ballot by a participant outside the electorate (not active at the proposal's block)
  reservedName: 334, // a rule named "charter" (the charter's name), or on a chain with $FABER "faber" or "amounts"
  // $FABER (faber.js, judge.js, rules.js; a chain whose genesis has the currency)
  currencyKeys: 335, // a thing or a rule whose declared write reach could reach the currency's keys (faber/...)
  noFunds: 336, // not enough $FABER of the kind needed: free for a price or a deposit from free, locked for a deposit from locked
  tooMuch: 337, // a withdrawal of more than the deposit holds
  withdrawing: 338, // a withdrawal while one waits (one at a time)
  depositTooSmall: 339, // an enrol order of a participant whose deposit (less what it asked back) is below the smallest deposit
  // review, the cut and planted proposals (review.js; a chain with $FABER)
  notAsker: 340, // a cancel by someone other than the proposal's author (or the review's asker)
  tooSoon: 341, // a cancel before a day passed since the proposal entered its block
  notReviewable: 342, // a review of what is not a thing in force for everyone (a rule of all, a seed, the charter, the amounts, a program of mine, a thing home only or retired)
  reviewOpen: 343, // a review of a thing that has one open
  tooManyReviews: 344, // a review past the bounds of open reviews (REVIEW.per of one participant, REVIEW.open in all)
  tooFewToReview: 345, // a review with fewer than two eligible validators besides the thing's author and the one who asks
  planted: 346, // a replacement or a cancel of a planted judgement (it takes one vote of its seat, or ends after a day)
  wrongVerdict: 347, // a verdict of a review (keep, retire) on a proposal, or of a proposal (approve, refuse) on a review
  // improving what exists (upgrade.js; a chain with $FABER): a same-behaviour proposal and a change of the view alone
  differsEnding: 348, // a case of a same-behaviour proposal ends otherwise (its ending or its reason) on the new version
  differsResult: 349, // a case's result differs
  differsWrites: 350, // a case writes other keys or other values
  notCheaper: 351, // the new version uses no less fuel over its cases than the version in force
  casesBound: 352, // the cases break a bound (UPGRADE: count, input, keys, a value, their text, a result, the fuel of a case)
  reachDiffers: 353, // the declared reach is not the version in force's
  entriesDiffer: 354, // the names of the entries or of the views are not the version in force's (an entry added, removed, made a view)
  codeDiffers: 355, // a change of the view that changes the code of a writing entry or of a function one reaches
  nothingInForce: 356, // a change of a name with no version in force for everyone (unknown, home only, retired)
  caseOutside: 357, // a case starts from a key outside the program's declared reach, or a key of the chain's (~)
  tooFewJurors: 358, // a change with fewer than two eligible validators besides its author: it needs a jury
  // programs that meet by reading and by message (declare.js, messages.js; chain version 5)
  writesOthers: 359, // a declared write reach that is not under the program's own name ({self}/)
  entryReach: 360, // the reach of an entry: no such entry, or not inside the program's
  badInbox: 361, // an inbox: no such entry, one that only reads, a number outside the chain's bounds, or a list of senders that is not valid
  differsMessages: 362, // a case of a same-behaviour proposal sends other messages
  noInbox: 363, // a message to a program that takes none, or that is not there
  pastSender: 364, // a message past what its receiver takes from one sender a block
  queueFull: 365, // a message past the most that wait for its receiver
  lostFuel: 366, // a message whose applying needed more fuel than it brought
  lostMemory: 367, // ... more memory than a run has
  lostDeep: 368, // ... more frames than a run has
  inboxGone: 369, // a waiting message whose receiver takes none any more
  // live links, groups and slots (links.js, groups.js, declare.js; chain version 6)
  noLinks: 370, // an ask of a program that takes no links, that is not there, or by or of a thing home only
  linkedAlready: 371, // an ask of a program linked or asked already (by either of the two), or of the asker itself
  tooManyAsks: 372, // an ask past LINKS.asks waiting for one program
  tooManyLinks: 373, // an ask by or of a program with LINKS.per links
  linkRefused: 374, // an ask the other program's rule did not accept
  badSlots: 375, // a declaration of slots: an entry that writes also what every caller shares, a place inside another, too many
  badLinks: 376, // a declaration of links: no such entry, one that only reads or a slot entry, or fuel outside the chain's bounds
  groupSpent: 377, // a rule at every block that missed its turn: its group had spent its budget
  closedBySide: 378, // a link closed by one of its two programs, or by the owner of one
  closedByDisuse: 379, // a link closed after LINKS.idle blocks without a writing call along it
  nothingToClose: 380, // an unlink of a program neither linked nor asked
  // rules of which each participant has a copy (chain version 7)
  copiesDiffer: 381, // a new version of a rule that would give it copies, or take them away
  // an inbox that says who may write to it (chain version 8)
  notNamed: 382, // a message of a program its receiver's inbox does not name (refused; or lost, when a new version's does not)
});
/** The prefix of the chain's own keys (the registry, the sequence numbers): no program reaches them. */
export const HIDDEN = '~';
export const CHAIN_REASON_TEXT = Object.freeze({
  301: 'only programs of the size mine are installed in this version of the chain',
  302: 'a name is 1 to 64 of A-Z a-z 0-9 _ -',
  303: 'every pattern of a program of mine begins with {owner}/ or its owner\'s key and a /',
  304: 'no program under that name',
  305: 'that id is not one of the name\'s',
  306: 'the chain does not run that language version',
  307: 'that program is already in force under this name, or is under another name of its owner',
  308: 'the version in force is not retired: only a kept version is',
  309: 'already enrolled as a validator',
  310: 'not enrolled as a validator',
  311: 'a key is delegated for votes already: withdraw it first',
  312: 'a key delegated for votes signs votes for its participant only',
  313: 'that key cannot be delegated for votes (the signer, an enrolled key, a key with a delegate or one already, or, on chain version 2, a key that is active)',
  314: 'no key is delegated for votes',
  315: 'the author does not hold a program the proposal depends on',
  316: 'too many proposals of this author are waiting for their jury',
  317: 'no such proposal',
  318: 'not on the jury of this proposal',
  319: 'the author of a proposal does not vote on it',
  320: 'this seat has voted already',
  321: 'the proposal is decided',
  322: 'the proposal declares no such number',
  323: 'no seat has waited a day in blocks for its vote',
  324: 'no other eligible validator to draw',
  325: 'as many validators as the chain holds are enrolled',
  326: 'only an active participant proposes a rule of all or the charter (one of its orders in the last 7 days of blocks)',
  327: 'a vote on this name is open: one vote a name, from its proposal until it is refused or in force',
  328: 'this participant has as many open votes of all as one may',
  329: 'as many votes of all are open as the chain holds',
  330: 'as many rules run at every block (in force or proposed) as the chain allows',
  331: 'this proposal is judged by a jury: it takes votes, not ballots',
  332: 'this proposal is a vote of all: it takes ballots, not a jury\'s votes or replacements',
  333: 'not in the electorate of this vote: not active at the block that holds the proposal',
  334: 'that name is the chain\'s own: charter, and on a chain with $FABER faber and amounts',
  335: 'only chain.faber writes the currency\'s keys (faber/...): a write reach that could reach them is refused',
  336: 'not enough $FABER: free for a price or a deposit from free, locked for a deposit from locked',
  337: 'more than the deposit holds',
  338: 'a withdrawal is waiting already: one at a time',
  339: 'the deposit, less what was asked back, is below the smallest deposit',
  340: 'only the author of a proposal (the one who asked, for a review) cancels it',
  341: 'a proposal is cancelled only after a day (the chain\'s) without a decision',
  342: 'only a thing in force for everyone is reviewed: a rule of all, a seed, the charter and the amounts change by a vote of all',
  343: 'this thing has a review open: one at a time',
  344: 'as many reviews are open as one participant, or the chain, may have',
  345: 'fewer than two eligible validators besides the thing\'s author and the one who asks: no review, and nothing paid',
  346: 'a planted judgement takes one vote of its seat, or ends after a day: it is not replaced or cancelled',
  347: 'a review takes keep, correct or retire; a proposal approve, correct or refuse',
  348: 'same behaviour: a case ends otherwise on the new version (its ending or reason)',
  349: 'same behaviour: a case gives another result on the new version',
  350: 'same behaviour: a case writes other keys or values on the new version',
  351: 'same behaviour: the new version is not cheaper in fuel over its cases',
  352: 'same behaviour: the cases break a bound (count, input, keys, a value, their text, a result, a case\'s fuel)',
  353: 'a new version marked same or view declares the reach of the version in force, no other',
  354: 'a new version marked same or view has the entries and views of the version in force, by name',
  355: 'a change of the view alone changes nothing a writing entry runs',
  356: 'no version of that name is in force for everyone to be replaced',
  357: 'a case starts only from keys inside the program\'s declared reach, none of the chain\'s (~)',
  358: 'fewer than two eligible validators besides the author: a new version marked same or view needs a jury',
  359: 'a program writes only its own keys: every pattern of its write reach begins with {self}/',
  360: 'the reach of an entry names an entry of the program and lies inside the program\'s',
  361: 'an inbox is an entry that may write, its fuel, queue and sender within the chain\'s bounds, and its from, if any, names of programs, each once',
  362: 'same behaviour: a case sends other messages on the new version',
  363: 'the program a message was sent to takes no messages, or is not there',
  364: 'the message is past what its receiver takes from one sender a block',
  365: 'the queue of the message\'s receiver is full',
  366: 'the message was lost: applying it needed more fuel than its receiver\'s inbox asks',
  367: 'the message was lost: applying it ran out of memory',
  368: 'the message was lost: applying it went too deep',
  369: 'the message was lost: its receiver takes no messages any more',
  370: 'the program asked takes no live links, or is not there, or one of the two is home only',
  371: 'the two programs are linked already, or one has asked the other, or are one',
  372: 'too many asks wait for the program asked',
  373: 'one of the two programs has as many links as a program may',
  374: 'the rule of the program asked did not accept the link',
  375: 'a slot entry writes only under {self}/<place>/{slot}/, a program has at most 4 places, none inside another, and a slot entry may write',
  376: 'links is an entry that may write and is no slot entry, and its fuel within the chain\'s bounds',
  377: 'the group of the rule had spent its budget of the block: the rule missed its turn',
  378: 'the link was closed by one of its two sides',
  379: 'the link was closed: no writing call along it for too many blocks',
  380: 'there is no link and no ask with that program to close',
  381: 'a new version of a rule has copies exactly when the version in force does: a rule with copies is a new name',
  382: 'the program the message was sent to takes none from its sender: its inbox does not name it',
});

export const KEY = Object.freeze({
  inventor: (owner, name) => '~inv/' + owner + '/' + name, // a chain with $FABER: who first put the name in force

  seq: (pub) => '~seq/' + pub,
  name: (owner, name) => '~name/' + owner + '/' + name,
  version: (owner, name, n) => '~ver/' + owner + '/' + name + '/' + n,
  program: (owner, id) => '~prog/' + owner + '/' + id,
  state: (owner, id) => '~state/' + owner + '/' + id,
});

const LOCAL = /^[A-Za-z0-9_-]{1,64}$/;
export const isLocalName = (x) => typeof x === 'string' && LOCAL.test(x);
/** The owner of the seed programs: the chain itself, not a key anyone can sign with (not 64 hex digits). */
export const SEED_OWNER = 'chain';
/**
 * The owner of the new things (judge.js): no one, the things themselves, not a key. A thing is
 * "thing.<name>"; any participant may propose a new version of it; its versions are in the
 * registry under this owner, each with its author.
 */
export const THING_OWNER = 'thing';
/** The name of a program on the chain: "<owner>.<name>" (a participant's key, "chain" for a seed program, "thing" for a new thing). */
export const fullName = (owner, name) => owner + '.' + name;
/**
 * The name of a participant's copy of the rule "chain.<rule>" (chain version 7): "chain.<rule>.<participant>". No other
 * program can have it: a rule's name holds no dot, a program of mine begins with its owner's key, and "thing." and
 * "home." begin otherwise; and since a program's keys begin with its name and a "/", no pattern of one's own keys
 * reaches another's.
 */
export const copyName = (rule, participant) => SEED_OWNER + '.' + rule + '.' + participant;
/**
 * {owner, name} of "<owner>.<name>", or null. copies (a chain of version 7 on): the name of a copy too, {owner: "chain",
 * name: the rule's, copy: the participant}; whether that rule has copies is the registry's to say (find).
 */
export function parseName(full, copies = false) {
  if (typeof full !== 'string') return null;
  if (full.startsWith(SEED_OWNER + '.')) {
    const name = full.slice(SEED_OWNER.length + 1), at = copies ? name.indexOf('.') : -1;
    if (at < 0) return isLocalName(name) ? { owner: SEED_OWNER, name } : null;
    const rule = name.slice(0, at), copy = name.slice(at + 1);
    return isLocalName(rule) && isParticipant(copy) ? { owner: SEED_OWNER, name: rule, copy } : null;
  }
  if (full.startsWith(THING_OWNER + '.')) { const name = full.slice(THING_OWNER.length + 1); return isLocalName(name) ? { owner: THING_OWNER, name } : null; }
  if (full.length < 66 || full.charCodeAt(64) !== 46) return null;
  const owner = full.slice(0, 64), name = full.slice(65);
  return isParticipant(owner) && isLocalName(name) ? { owner, name } : null;
}

/**
 * Is `item` what the `from` of an inbox may hold (declare.js; chain version 8): the full name a program sends under, or the
 * beginning of such names, up to a dot, and *? owned: the program that declares it has a participant for owner, so {owner} may
 * stand where a key does. Whether the program named is there is not asked: it may come later.
 */
export function sendersNamed(item, owned) {
  if (item === '{self}') return true;
  const star = item.endsWith('.*'), parts = (star ? item.slice(0, -2) : item).split('.'), [first, a, b] = parts, n = parts.length + (star ? 1 : 0);
  const key = (x) => isParticipant(x) || (owned && x === '{owner}'), last = (x) => (star ? x === undefined : isLocalName(x));
  if (first === SEED_OWNER) return n === 2 ? last(a) : n === 3 && isLocalName(a) && (star || key(b));
  if (first === THING_OWNER) return n === 2 && last(a);
  if (first === 'home') return (star && n === 2) || (n === 3 && key(a) && last(b));
  return n === 2 && key(first) && last(a);
}

/**
 * The id of a program: SHA-256 of the canonical text of its language version, its declared reach and its source; and,
 * when it has them, the reach of its entries, its inbox, its rule for links and that it has copies (declare.js: {entries,
 * inbox, links, copies}).
 */
export const programId = (era, reach, source, beside = {}) => hash('erafaber-program:v1\n' + canon({ era, reach: { read: reach.read, write: reach.write }, source, ...declaredData(beside) }));

/**
 * Does a declaration reach only what a program of mine may: every pattern under its owner's part,
 * `{owner}/...` or `<owner's key>/...`? Nothing of anyone else, the signer included, whoever calls it.
 */
export function isMine(reach, owner) {
  const lists = [reach.read, reach.write];
  for (let w = 0; w < 2; w++) for (let i = 0; i < lists[w].length; i++) {
    const p = lists[w][i];
    if (!p.startsWith('{owner}/') && !p.startsWith(owner + '/')) return false;
  }
  return true;
}

/** Is one pattern of a reach one a program of mine of `owner` may declare? */
export const isMinePattern = (p, owner) => p.startsWith('{owner}/') || p.startsWith(owner + '/');

/** Does a declaration name the chain's own keys (a pattern that begins with HIDDEN)? Refused for every size. */
export function namesHidden(reach) {
  const lists = [reach.read, reach.write];
  for (let w = 0; w < 2; w++) for (let i = 0; i < lists[w].length; i++) if (lists[w][i].startsWith(HIDDEN)) return true;
  return false;
}

/**
 * Checks the seed programs of a genesis: a list of {era, name, reach: {read, write}, source}, each
 * compiling and of a valid reach that names none of the chain's own keys, names unique, and no two
 * of one id (the same source and reach under two names would write one record). '' when they are,
 * else why not.
 */
/**
 * (Era version 5: and `entries` and `inbox`, version 6 `links` too, declare.js; each writes only its own keys. copies: a
 * chain of version 7 on, where a seed may say copies: true. senders: one of version 8 on, where an inbox may say `from` and
 * a seed every: true, never with copies: it runs at every block, as a rule voted so. It is no part of the program's id.)
 */
export function seedsShape(seeds, eras = ERAS, copies = false, senders = false) {
  if (!Array.isArray(seeds)) return 'the seed programs are a list';
  const names = new Set(), ids = new Set(), beside = [...besideFields(eras[eras.length - 1]), ...(copies ? ['copies'] : []), ...(senders ? ['every'] : [])];
  let running = 0;
  for (const s of seeds) {
    const v5 = s !== null && typeof s === 'object' && meets(eras);
    if (s === null || typeof s !== 'object' || Object.keys(s).filter((k) => !v5 || !beside.includes(k)).sort().join(',') !== 'era,name,reach,source') return 'a seed program is {era, name, reach, source}' + (v5 ? ' and perhaps ' + beside.join(' and ') : '');
    if (!eras.includes(s.era) || !isLocalName(s.name) || names.has(s.name) || typeof s.source !== 'string') return 'a seed program has a language version the chain runs, a name of its own and a source';
    names.add(s.name);
    if (s.every !== undefined) {
      if (s.every !== true) return 'the seed program ' + s.name + ': every is true, or absent (the rule runs when it is called)';
      if (s.copies === true) return 'the seed program ' + s.name + ': a rule with copies does not run at every block';
      if (++running > RULES.every) return 'at most ' + RULES.every + ' rules run at every block';
    }
    const d = declareReach(s.reach, s.era);
    if (!d.ok || d.reach.text !== canon({ read: s.reach.read, write: s.reach.write })) return 'a seed program\'s reach is valid and canonical {read, write}';
    if (namesHidden(d.reach)) return 'the seed program ' + s.name + ' names the chain\'s own keys (' + HIDDEN + ')';
    // one writer a key; chain.faber is the currency's own program and no other (faber.js faberShape)
    if (v5 && s.name !== 'faber' && !writesOwn(d.reach)) return 'the seed program ' + s.name + ' could write keys that are not its own: every pattern it writes begins with ' + SELF;
    const c = compile(s.source, s.era);
    if (!c.ok) return 'the seed program ' + s.name + ' does not compile';
    let more = {};
    if (v5) {
      const why = declareShape(s, senders);
      if (why) return 'the seed program ' + s.name + ': ' + why;
      more = entriesAndInbox(s, d.reach, c.program, DECLARE_CODES);
      if (more.reason !== undefined) return 'the seed program ' + s.name + ': ' + more.text;
      const { era, every, name, reach, source, ...rest } = s;
      if (canon(rest) !== canon(declaredData(more))) return 'the seed program ' + s.name + ': the reach of its entries is canonical {read, write}' + (senders ? ', the from of its inbox in order' : '');
    }
    const id = programId(s.era, d.reach, s.source, more);
    if (ids.has(id)) return 'the seed program ' + s.name + ' has the id of another seed (the same source and reach)';
    ids.add(id);
  }
  return '';
}

/** A seed program as the genesis holds it: its reach canonical (more: {entries, inbox, links}, Era versions 5 and 6: declare.js; {copies: true}, chain version 7; {every: true}, version 8). */
export function seed(name, source, reach, era = 2, more = {}) {
  const d = declareReach(reach, era);
  if (!d.ok) throw new Error('the reach of the seed program ' + name + ': ' + d.text);
  const s = { era, name, reach: Object.freeze({ read: d.reach.read, write: d.reach.write }), source };
  if (more.entries || more.inbox || more.links || more.copies) {
    const why = declareShape(more, true), c = compile(source, era);
    const x = why ? { text: why } : c.ok ? entriesAndInbox(more, d.reach, c.program, DECLARE_CODES) : { text: c.text };
    if (x.text !== undefined) throw new Error('the seed program ' + name + ': ' + x.text);
    Object.assign(s, declaredData(x));
  }
  if (more.every !== undefined) s.every = more.every;
  return Object.freeze(s);
}
/** The chain's reasons for the declarations beside the reach (declare.js entriesAndInbox). */
export const DECLARE_CODES = Object.freeze({ entries: CHAIN_REASON.entryReach, inbox: CHAIN_REASON.badInbox, links: CHAIN_REASON.badLinks, slots: CHAIN_REASON.badSlots, names: sendersNamed });

/** What a program declares beside its reach, as a reader sees it: {entries?, inbox?, links?, copies?} of a record of the registry or of a seed. */
export const besideOf = (rec) => { const x = {}; for (const k of ['entries', 'inbox', 'links', 'copies']) if (rec[k] !== undefined) x[k] = rec[k]; return x; };
/** The id of a seed program (seedsShape or seed() made it canonical). */
export const seedId = (s) => programId(s.era, s.reach, s.source, besideOf(s));

/** The fuel of an install, its fixed part and its source (the work of compiling it). */
export const installFuel = (base, perChar, source) => base + perChar * (typeof source === 'string' ? source.length : 0);

/** The states of a program under its name ("home only": a thing in force for its author only). */
export const IN_FORCE = 'in force', REPLACED = 'replaced', RETIRED = 'retired', HOME_ONLY = 'home only';
/**
 * The name a version of a thing home only runs as (caller() of the programs it calls, the
 * allowances it may consume): "home.<author>.<name>", a form no program of the registry can have
 * (parseName refuses it), so it never acts as "thing.<name>", whose approved version others trust.
 */
export const homeName = (author, name) => 'home.' + author + '.' + name;

const refusedInstall = (reason) => ({ ending: ENDING.refused, reason, result: '', writes: [] });

export class Registry {
  /**
   * state: the chain's store (get and scan); eras: the language versions the chain runs (erasOf its version). faber: does
   * the chain have $FABER (chain version 5: chain.faber's own keys are faber/). copies: does it run rules of which each
   * participant has a copy (chain version 7 on)?
   */
  constructor(state, eras = ERAS, { faber = false, copies = false, compiled = new Map() } = {}) {
    this.state = state;
    this.eras = eras;
    this.compiled = compiled; // id -> {program, reach, entries, inbox, links, slots, copies}: one for a rule and all its copies
    this.meet = meets(eras); // chain version 5 on: programs that meet by reading and by message
    this.linked = eras.includes(6); // chain version 6 on: and by live links, in groups
    this.faber = faber;
    this.copies = copies;
    // chain version 5: the registry as the last block left it, which a run finds every other program in (state-store.js previous)
    this.last = this.meet && state.previous !== undefined ? new Registry(state.previous, eras, { faber, copies, compiled }) : this;
    // chain version 7: the rules put in force at the start of the block being made (rules.js blockStart). A rule comes into
    // force before anything runs, so its new version is the one answer for the whole block: `last` asks this registry for
    // it, and no run of the block meets the text before, in an order, a message, an ask or a call between programs
    this.risen = new Set();
    this.now = null;
    if (copies && this.last !== this) this.last.now = this;
  }

  /** parseName for this chain; the name of a copy only when the rule it names has copies (chain version 7). */
  #parse(full) {
    const n = parseName(full, this.copies);
    return n === null || n.copy === undefined || this.hasCopies(n.name) ? n : null;
  }
  /** Has every participant a copy of the rule "chain.<name>"? null when there is no such rule. Every version of a name says the same (381). */
  hasCopies(name) { const rec = this.name(SEED_OWNER, name); return rec === null ? null : this.ready(SEED_OWNER, rec.id).copies === true; }

  /**
   * Chain version 5: the checks of a declaration (an install's, a proposal's) before its source is read, 0 or the
   * reason; and after it was compiled, {entries, inbox, links} or {reason, text}. An older chain: nothing more is declared.
   */
  notOwn(reach) { return this.meet && !writesOwn(reach) ? CHAIN_REASON.writesOthers : 0; }
  beside(o, reach, program) { return this.meet ? entriesAndInbox(o, reach, program, DECLARE_CODES) : { entries: null, inbox: null, links: null }; }

  #get(key) { const t = this.state.get(key); return t === undefined ? null : parseCanon(t); }
  /** A name's record {id, versions}, or null. */
  name(owner, name) { return this.#get(KEY.name(owner, name)); }
  /** The id of version n of a name, or null. */
  version(owner, name, n) { return this.#get(KEY.version(owner, name, n)); }
  /** Every id installed under a name, in order (version 1 first): for tests and readers, not for runs. */
  ids(owner, name) {
    const r = this.name(owner, name);
    if (r === null) return null;
    const out = [];
    for (let n = 1; n <= r.versions; n++) out.push(this.version(owner, name, n));
    return out;
  }
  record(owner, id) { return this.#get(KEY.program(owner, id)); }
  /** {name, state} of an owner's program, or null. */
  stateOf(owner, id) { return this.#get(KEY.state(owner, id)); }

  /**
   * The compiled program and reach of an owner's id (compiled once a node, as it was when
   * installed). home: the author of a thing home only, which runs as a program of that author's:
   * only the patterns of its reach that a program of mine of the author may declare are kept.
   */
  ready(owner, id, home = null) {
    const key = home === null ? id : id + '/' + home;
    let c = this.compiled.get(key);
    if (c === undefined) {
      const rec = this.record(owner, id);
      const p = compile(rec.source, rec.era);
      if (!p.ok) throw new Error('chain defect: a program of the registry does not compile');
      let reach = rec.reach;
      // chain version 5: a thing home only writes its own keys, "home.<author>.<name>/...", as any program does
      if (home !== null && !this.meet) reach = { read: reach.read.filter((x) => isMinePattern(x, home)), write: reach.write.filter((x) => isMinePattern(x, home)) };
      c = { program: p.program, reach: declareReach(reach, rec.era).reach, entries: null, inbox: rec.inbox === undefined ? null : rec.inbox, links: rec.links === undefined ? null : rec.links, slots: null, copies: rec.copies === true };
      if (rec.entries !== undefined) { c.entries = {}; for (const k of Object.keys(rec.entries)) c.entries[k] = declareReach(rec.entries[k], rec.era, true).reach; }
      if (rec.era >= 6) c.slots = slotsOf(c.entries, LIMITS_V6.slots);
      this.compiled.set(key, c);
    }
    return c;
  }

  /**
   * The program a call names: full name, and a fixed id or a version (0: the one in force), for an
   * order signed by `signer` (null: none, a view without a caller). {owner, name, as, id, program,
   * reach, numbers?} or {reason} (304, 305; 217 for a fixed version that is retired: the caller
   * gets the version it asked for or nothing, never another; 218 for a thing home only of another
   * author). `as` is the name the run is known by (caller() of its callees, its allowances). A
   * thing gives the text of its approved numbers; one home only runs with its author as its owner,
   * within its author's part only (ready()), and as homeName(author, name). acting: for a run that
   * may write (an order, a rule at every block, a case of a same-behaviour check): a version a jury
   * put in force as a change of the view alone (upgrade.js; its state has `base`) runs as the code of
   * `base`, the last version that did not come in so (its writing code is the same; its views are
   * those judged with what it does). A view change changes what is drawn (a node's read of a view,
   * acting false), never what any order writes, though another program's entry may call that view.
   * A copy of a rule (chain version 7) is found as its rule is, the same version and the same compiled program, and runs
   * as itself: `as` is its full name, its owner the participant. Asked of the registry of the last block (`last`), a rule
   * that came into force at this block's start is this block's (chain version 7: `risen`).
   */
  find(full, id, version, signer = null, acting = false) {
    if (this.now !== null && this.now.risen.size > 0) {
      const r = parseName(full, true);
      if (r !== null && r.owner === SEED_OWNER && this.now.risen.has(r.name)) return this.now.find(full, id, version, signer, acting);
    }
    const n = this.#parse(full);
    if (n === null) return { reason: CHAIN_REASON.noName };
    const rec = this.name(n.owner, n.name);
    if (rec === null) return { reason: CHAIN_REASON.noName };
    let at, st = null;
    if (id !== undefined && id !== null) {
      st = typeof id === 'string' && /^[0-9a-f]{64}$/.test(id) ? this.stateOf(n.owner, id) : null;
      if (st === null || st.name !== n.name) return { reason: CHAIN_REASON.noId };
      if (st.state === RETIRED || (st.state === REPLACED && n.owner === SEED_OWNER)) return { reason: REASON_V2.retired };
      at = id;
    } else if (version) {
      if (version > rec.versions) return { reason: CHAIN_REASON.noId };
      at = this.version(n.owner, n.name, version);
      // a rule's version a view change replaced (upgrade.js) is called by nothing, as a retired one, until a review puts it back
      const s = at !== rec.id ? this.stateOf(n.owner, at).state : null;
      if (s === RETIRED || (s === REPLACED && n.owner === SEED_OWNER)) return { reason: REASON_V2.retired };
    } else at = rec.id;
    const full2 = fullName(n.owner, n.name);
    if (n.owner !== THING_OWNER) {
      const s = acting ? this.stateOf(n.owner, at) : null;
      const c = this.ready(n.owner, s !== null && s.base !== undefined ? s.base : at);
      const f = { owner: n.copy === undefined ? n.owner : n.copy, name: n.name, as: n.copy === undefined ? full2 : full, id: at, program: c.program, reach: c.reach, entries: c.entries, inbox: c.inbox, links: c.links, slots: c.slots, copies: c.copies === true };
      // the one exception to "a key begins with its writer's name" (declare.js): the currency's keys, faber/..., which
      // the chain's own code (faber.js Purse) writes too
      if (this.meet && this.faber && n.owner === SEED_OWNER && n.name === 'faber') f.own = 'faber/';
      return f;
    }
    if (st === null) st = this.stateOf(n.owner, at);
    // a thing a review retired stays the name's last version until another is approved: a call gets nothing
    if (st.state === RETIRED) return { reason: REASON_V2.retired };
    const home = st.state === HOME_ONLY ? st.author : null;
    if (home !== null && signer !== home) return { reason: REASON_V2.homeOnly };
    const c = this.ready(n.owner, acting && st.base !== undefined ? st.base : at, home);
    // a thing's {owner} is its full name, "thing.<name>" (its own keys, a participant's never); home
    // only, its author; and it runs as homeName(), never as "thing.<name>" (as: the name it runs as)
    return { owner: home === null ? full2 : home, name: n.name, as: home === null ? full2 : homeName(home, n.name), id: at, program: c.program, reach: c.reach, entries: c.entries, inbox: home === null ? c.inbox : null, links: home === null ? c.links : null, slots: c.slots, numbers: canon(st.numbers) };
  }

  /** The table calls between programs resolve through (box.js tableOf): the registry as it is now, for an order of `signer` (acting: see find). */
  resolver(signer = null, acting = false) {
    return {
      resolve: (name, version) => {
        const f = this.find(name, null, version, signer, acting);
        if (f.reason === REASON_V2.retired) return { retired: true };
        if (f.reason === REASON_V2.homeOnly) return { home: true };
        if (f.reason !== undefined) return null;
        const r = { program: f.program, reach: f.reach, owner: f.owner, numbers: f.numbers, as: f.as, entries: f.entries, own: f.own, inbox: f.inbox };
        // where its slots are is what the version in force says, whichever version is called (state.js open)
        if (this.linked) { r.links = f.links; r.slots = f.slots; r.places = version === 0 ? placesIn(f) : this.placesOf(name, signer, acting); }
        return r;
      },
    };
  }

  /**
   * Where a program keeps its slots (chain version 6): where the version in force says, for every run of any version of it
   * ([] when none is in force for `signer`). Asked of the registry the last block left (messages.js hostOf, resolver), it
   * is one answer for a whole block: a slot is written by its caller's group alone, and read by nobody else live.
   */
  placesOf(full, signer, acting) { return placesIn(this.find(full, null, 0, signer, acting)); }

  /**
   * Every version of a name, for a reader: [{version, id, state, source}] (a thing's also with
   * its author and its numbers), version 1 first; null when the name is not there. A copy's are its rule's.
   */
  versions(full) {
    const n = this.#parse(full);
    if (n === null) return null;
    const ids = this.ids(n.owner, n.name);
    if (ids === null) return null;
    return ids.map((id, i) => {
      const st = this.stateOf(n.owner, id), rec = this.record(n.owner, id);
      const v = { version: i + 1, id, state: st.state, source: rec.source, reach: rec.reach, ...besideOf(rec) };
      if (n.owner === THING_OWNER) { v.author = st.author; v.numbers = st.numbers; }
      else if (st.author !== undefined) v.author = st.author; // a rule's proposer (a chain with $FABER; a seed's is "chain")
      if (st.every === true) v.every = true; // a rule of all that runs at every block
      return v;
    });
  }

  /**
   * The inventor of a name: the participant whose proposal first put it in force ("chain" for a seed), kept on a
   * chain with $FABER and never changed by a later version; null when none is kept (no version was ever in force
   * for everyone, or a chain without $FABER, which keeps none). A copy's is its rule's.
   */
  inventor(full) {
    const n = this.#parse(full);
    return n === null ? null : this.#get(KEY.inventor(n.owner, n.name));
  }

  // ---------------------------------------------------------------- things (judge.js)

  /**
   * May a thing's program `id` be placed under `name` for `author` (in force, or home only)? 0, or
   * the reason it may not: it is under another name or in force already (307), retired (217), or
   * home only for another author (307). Home only for the same author, it may: proposed again.
   */
  thingCheck(id, name, author) {
    const st = this.stateOf(THING_OWNER, id);
    if (st === null) return 0;
    if (st.name !== name || st.state === IN_FORCE) return CHAIN_REASON.alreadyInstalled;
    if (st.state === RETIRED) return REASON_V2.retired;
    return st.author === author ? 0 : CHAIN_REASON.alreadyInstalled;
  }

  /** Is the thing's program `id` in force for everyone, and the version in force under `name`? */
  inForceAs(id, name) {
    const st = this.stateOf(THING_OWNER, id), named = this.name(THING_OWNER, name);
    return st !== null && st.state === IN_FORCE && named !== null && named.id === id;
  }

  /** The record of a thing's program, written by the first proposal of it and never again: its content only. */
  thingRecordWrites(id, era, reach, source, beside = {}) {
    if (this.record(THING_OWNER, id) !== null) return [];
    return [[KEY.program(THING_OWNER, id), canon({ era, owner: THING_OWNER, reach: { read: reach.read, write: reach.write }, size: 'thing', source, ...declaredData(beside) })]];
  }

  /**
   * The writes that place a thing's program `id` (its record written) under `name`, with its
   * author and its numbers (a record): in force for everyone (the version in force before is
   * retired: a thing keeps none) or, home, in force for its author only (taken by a call by name
   * only when no version is in force for everyone). thingCheck() said it may. inventor (a chain with
   * $FABER): the first placement in force for everyone keeps its author as the name's inventor.
   */
  placeThing(id, name, author, numbers, home, inventor = false) {
    const T = THING_OWNER, named = this.name(T, name), st = this.stateOf(T, id), writes = [];
    // a retired version is never brought back: a caller that gets here is a defect of the chain
    if (st !== null && st.state === RETIRED) throw new Error('placeThing: the thing ' + id + ' is retired and is never placed again');
    let versions = named === null ? 0 : named.versions, current = named === null ? null : named.id;
    if (st === null) { versions++; writes.push([KEY.version(T, name, versions), canon(id)]); }
    if (home) { if (current === null || this.stateOf(T, current).state !== IN_FORCE) current = id; } else {
      if (current !== null && current !== id) {
        const old = this.stateOf(T, current);
        if (old.state === IN_FORCE) writes.push([KEY.state(T, current), canon({ ...old, state: RETIRED })]);
      }
      current = id;
    }
    writes.push([KEY.state(T, id), canon({ author, name, numbers, state: home ? HOME_ONLY : IN_FORCE })]);
    writes.push([KEY.name(T, name), canon({ id: current, versions })]);
    if (inventor && !home && this.state.get(KEY.inventor(T, name)) === undefined) writes.push([KEY.inventor(T, name), canon(author)]);
    writes.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return writes;
  }

  // ---------------------------------------------------------------- rules of all (rules.js)

  /**
   * May the rule program `id` be proposed under the chain's name `name`? 0, or why not: it is in
   * force already, or the chain's under another name (307), or retired (217).
   */
  ruleCheck(id, name) {
    const st = this.stateOf(SEED_OWNER, id);
    if (st === null) return 0;
    if (st.name !== name || st.state === IN_FORCE) return CHAIN_REASON.alreadyInstalled;
    return st.state === RETIRED ? REASON_V2.retired : 0;
  }

  /** The record of a rule's program, written by the first proposal of it and never again: its content only. */
  ruleRecordWrites(id, era, reach, source, beside = {}) {
    if (this.record(SEED_OWNER, id) !== null) return [];
    return [[KEY.program(SEED_OWNER, id), canon({ era, owner: SEED_OWNER, reach: { read: reach.read, write: reach.write }, size: 'rule', source, ...declaredData(beside) })]];
  }

  /**
   * The writes that put the rule program `id` in force under the chain's name `name` (a vote of all
   * approved it and its day has come): a new version of the name; the version in force before is
   * retired (a rule keeps none). every: it runs by itself at every block (kept in its state). author (a chain
   * with $FABER): its proposer, kept in its state, and the name's inventor when it has none yet.
   */
  placeRule(id, name, every, author = null) {
    const O = SEED_OWNER, named = this.name(O, name), writes = [];
    const st = this.stateOf(O, id);
    if (st !== null && st.state === RETIRED) throw new Error('placeRule: the rule ' + id + ' is retired and is never placed again');
    const versions = (named === null ? 0 : named.versions) + 1;
    if (named !== null && named.id !== id) {
      const old = this.stateOf(O, named.id);
      if (old.state === IN_FORCE) writes.push([KEY.state(O, named.id), canon({ ...old, state: RETIRED })]);
    }
    const rec = { name, state: IN_FORCE };
    if (every) rec.every = true;
    if (author !== null) {
      rec.author = author;
      if (this.state.get(KEY.inventor(O, name)) === undefined) writes.push([KEY.inventor(O, name), canon(author)]);
    }
    writes.push([KEY.state(O, id), canon(rec)], [KEY.name(O, name), canon({ id, versions })], [KEY.version(O, name, versions), canon(id)]);
    writes.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return writes;
  }

  /**
   * An install by `signer` (the fields of chain.js's install order): {ending, reason, result,
   * writes}. Refused (and nothing written) when the size is not mine, the language version is not
   * one the chain runs, the name is not valid, the reach is not valid or not mine, the source does
   * not compile or breaks a limit, or the program is already there or retired; otherwise the
   * program goes in force under the name, and the one in force before is retired, or kept
   * ("replaced": still callable by id or name@N) when the order says keep: true.
   */
  install(signer, o) {
    if (o.size !== 'mine') return refusedInstall(CHAIN_REASON.sizeNotBuilt);
    if (!this.eras.includes(o.era)) return refusedInstall(CHAIN_REASON.eraUnknown);
    if (!isLocalName(o.name)) return refusedInstall(CHAIN_REASON.badName);
    const d = declareReach(o.reach, o.era);
    if (!d.ok) return refusedInstall(REASON_V2.reachInvalid);
    if (namesHidden(d.reach)) return refusedInstall(REASON_V2.hiddenKey);
    // chain version 5: its own keys are its name's, not its owner's, and it reads what every program may
    if (this.meet ? this.notOwn(d.reach) !== 0 : !isMine(d.reach, signer)) return refusedInstall(this.meet ? CHAIN_REASON.writesOthers : CHAIN_REASON.reachNotMine);
    if (o.source.length > LIMITS_V2.source) return refusedInstall(REASON_V2.sourceTooLong);
    const c = compile(o.source, o.era);
    if (!c.ok) return refusedInstall(c.reason);
    const beside = this.beside(o, d.reach, c.program);
    if (beside.reason !== undefined) return refusedInstall(beside.reason);
    const id = programId(o.era, d.reach, o.source, beside);
    const named = this.name(signer, o.name);
    if (named !== null && named.id === id) return refusedInstall(CHAIN_REASON.alreadyInstalled);
    const mine = this.stateOf(signer, id);
    if (mine !== null && mine.name !== o.name) return refusedInstall(CHAIN_REASON.alreadyInstalled);
    if (mine !== null && mine.state === RETIRED) return refusedInstall(REASON_V2.retired); // never brought back
    const versions = named === null ? 1 : named.versions + 1;
    const writes = [];
    if (named !== null) writes.push([KEY.state(signer, named.id), canon({ name: o.name, state: o.keep === true ? REPLACED : RETIRED })]);
    // the program's own record is written once: installed again under its name later, only its state changes
    if (mine === null) writes.push([KEY.program(signer, id), canon({ era: o.era, name: o.name, owner: signer, reach: { read: d.reach.read, write: d.reach.write }, size: 'mine', source: o.source, ...declaredData(beside) })]);
    writes.push([KEY.state(signer, id), canon({ name: o.name, state: IN_FORCE })]);
    writes.push([KEY.name(signer, o.name), canon({ id, versions })]);
    writes.push([KEY.version(signer, o.name, versions), canon(id)]);
    if (!this.compiled.has(id)) this.compiled.set(id, { program: c.program, reach: d.reach, entries: beside.entries, inbox: beside.inbox, links: beside.links, slots: o.era >= 6 ? slotsOf(beside.entries, LIMITS_V6.slots) : null });
    // the writes in key order, as the box hands a run's writes
    writes.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return { ending: ENDING.ok, reason: 0, result: canon({ id, name: fullName(signer, o.name), version: versions }), writes };
  }

  /**
   * A retire order by `signer` of version o.version of its name o.name: {ending, reason, result,
   * writes}. Refused when the name is not valid (302) or not the signer's (304), the version is
   * not one of the name's (305), is retired already (217) or is the version in force (308);
   * otherwise its state becomes retired, for ever. Its record and source stay.
   */
  retire(signer, o) {
    if (!isLocalName(o.name)) return refusedInstall(CHAIN_REASON.badName);
    const named = this.name(signer, o.name);
    if (named === null) return refusedInstall(CHAIN_REASON.noName);
    if (o.version > named.versions) return refusedInstall(CHAIN_REASON.noId);
    const id = this.version(signer, o.name, o.version);
    if (id === named.id) return refusedInstall(CHAIN_REASON.notKept);
    if (this.stateOf(signer, id).state === RETIRED) return refusedInstall(REASON_V2.retired);
    const writes = [[KEY.state(signer, id), canon({ name: o.name, state: RETIRED })]];
    return { ending: ENDING.ok, reason: 0, result: canon({ id, name: fullName(signer, o.name), version: o.version }), writes };
  }

  /**
   * The writes that install the genesis's seed programs at block 0 (seedsShape checked them): each
   * owned by SEED_OWNER, of the size "rule", version 1 of its name, in force. faber (a chain with $FABER): each
   * with its author and inventor, the chain itself.
   */
  seedWrites(seeds, faber = false) {
    const writes = [];
    for (const s of seeds) {
      const d = declareReach(s.reach, s.era), beside = besideOf(s);
      const id = seedId(s);
      writes.push([KEY.program(SEED_OWNER, id), canon({ era: s.era, name: s.name, owner: SEED_OWNER, reach: { read: d.reach.read, write: d.reach.write }, size: 'rule', source: s.source, ...beside })]);
      writes.push([KEY.state(SEED_OWNER, id), canon({ ...(faber ? { author: SEED_OWNER } : {}), name: s.name, state: IN_FORCE, ...(s.every === true ? { every: true } : {}) })]);
      if (faber) writes.push([KEY.inventor(SEED_OWNER, s.name), canon(SEED_OWNER)]);
      writes.push([KEY.name(SEED_OWNER, s.name), canon({ id, versions: 1 })]);
      writes.push([KEY.version(SEED_OWNER, s.name, 1), canon(id)]);
    }
    writes.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return writes;
  }
}

export { isHash };
