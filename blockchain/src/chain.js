// The chain of delivery 3 (blockchain/CONTRACT.md): signed orders, their receipts, and blocks.
// Plain ES module, the same in Node and in a browser; deterministic (no clock, no chance).
//
// ORDERS. Three kinds, each signed by its participant with a sequence number that must be the
// participant's next one (the first is 1). Fields (canonical text, canon.js):
//   install  {kind: "install", signer, seq, name, size: "mine", era: 2, source, reach?, keep?, sig}
//   call     {kind: "call", signer, seq, program: "<owner>.<name>", id?, entry?, input, allow?, sig}
//   retire   {kind: "retire", signer, seq, name, version, sig}
// An install that replaces the version in force under its name retires it, unless keep: true
// (present only as true): a kept version may still be called by id or name@N, until its owner
// retires it with a retire order (version: N of the signer's own name; not the one in force, 308).
// A retired version is never called again (217) nor installed again; its record stays.
// A call by name runs the version in force when the block runs it; id fixes one (one of the name's
// ids, in force or kept). What a call can cost its signer is bounded by the order itself,
// not by trusting the program: no program reaches the signer's keys (a program of mine reaches its
// owner's only), and what a program takes of the signer's balances in a seed program goes through
// allow: [{program, thing, amount}, ...], at most CHAIN.allowances, each program a full name, thing
// 1 to CHAIN.thing characters, amount a whole number from 0, no (program, thing) twice, the list not
// empty when present (absent: none); on chain version 5 with $FABER, `thing` "$FABER" only for chain.faber, the one
// program that moves it (a shop that consumed it would believe it was paid). During this order's run, and only then, `program` may
// consume up to `amount` of `thing` (box.js). entry is main when absent; input is the JSON text of the
// input. sig: Ed25519 by signer of "erafaber-chain-order:v1\n" + the hash of the chain's genesis +
// "\n" + the canonical text of the order without sig: an order is of one chain only. An order that
// is not of this shape, not signed, longer than CHAIN.orderText, not the participant's next
// sequence number, or a call of a reading entry (a view: any node answers it locally, never in a
// block) is no order: it never enters a block, and a block that holds one is refused whole.
//
// RECEIPTS. Every order of a block has one: {ending, reason, fuel, digest}. A call runs in the box
// with the chain's fixed limits (CHAIN.callFuel, CHAIN.callMemory), signer and caller = the signer,
// owner = the program's owner, the order's allowances, calls between programs resolved through the
// registry (each callee within its own reach); its writes are applied if
// it ended ok. fuel = the order's own (orderFuelOf: CHAIN.orderFuel and a unit for 4 characters of
// its text) + the run's fuel; digest = the box's digest of the run. A call of a name or an id the
// registry does not have, or of a retired version, is refused (304, 305, 217) with the digest of a
// run that never started. Every run is given hidden: "~" (registry.js HIDDEN): no program reaches
// the chain's own keys (216). A retire order's fuel is the order's own; its digest is as an
// install's. An
// install's fuel is the order's own + CHAIN.installFuel + CHAIN.installChar a character of its
// source up to the box's limit of a source (a longer one is refused before it is read), whatever
// its ending; so no order's own fuel can pass a block's (maxOrderFuel); its digest is the box's digest form over its result
// ({id, name, version}) and the registry's keys it wrote. Every order, whatever its receipt, uses
// its sequence number.
//
// BLOCKS. {height, prev, author, orders, receipts, fuel, state, sig}: prev is the hash of the
// block before (of the genesis for block 1); fuel the sum of the receipts' fuel, at most
// CHAIN.blockFuel; state the state digest after the block (state-store.js). The hash of a block
// is SHA-256 of "erafaber-chain-block:v1\n" + the canonical text of the block without sig; sig is
// the author's Ed25519 signature of "erafaber-chain-block-sig:v1\n" + that hash. Who authors is
// behind an interface (node.js: authorOf(height)).
//
// GENESIS. {author, blockFuel, chain, era, name, seeds}: seeds are the programs installed at block 0,
// owned by the chain (registry.js SEED_OWNER), each {era, name, reach, source}; the genesis hash
// covers them, so two chains with other seed programs are two chains.
//
// PROPOSALS AND VALIDATORS (delivery 4, judge.js). Six more kinds of order:
//   enrol    {kind: "enrol", signer, seq, on: true | false, sig}       becomes (or stops being) an eligible validator
//   delegate {kind: "delegate", signer, seq, key, consent, sig}         key may sign the signer's votes, and only them;
//            consent: key's Ed25519 signature of consentText(chain, signer, seq) (no key is bound without its consent)
//   revoke   {kind: "revoke", signer, seq, sig}                         withdraws the delegated key
//   propose  {kind: "propose", signer, seq, name, era: 2, source, reach?, numbers?, depends?, sig}
//            numbers: 1 to JUDGE.numbers [{name, value, favours: "higher" | "lower"}] (which direction favours
//            the author), names unique; depends: 1 to JUDGE.depends full names of programs, unique
//   vote     {kind: "vote", signer, seq, proposal, verdict, numbers?, missing?, for?, sig}
//            verdict "approve" (nothing more), "correct" (numbers: 1 to JUDGE.numbers [{name, value}], names
//            unique) or "refuse" (missing: 1 to JUDGE.text characters); for: the validator, when signed by
//            its delegated key
//   replace  {kind: "replace", signer, seq, proposal, sig}               draws again the seats silent for a day
// A key delegated for votes signs votes for its participant and nothing else: any other order it signs is
// refused (312) with its receipt. A block that makes a draw carries `draw` (node.js; blockHash covers it).
//
// A RULE OF ALL (delivery 5, rules.js): chain version 2. Version 1 is deliveries 3 and 4, run as it
// was (the recorded proofs, every chain made before); a genesis says its version. Version 2 adds:
//   the genesis {author, blockFuel, chain: 2, charter, day, era, name, seeds}: the length of a day in
//            blocks (every length of time is days of it: chainParams) and the charter's text
//   propose  {kind: "propose", signer, seq, size: "rule", name, era: 2, source, reach?, every?, depends?, sig}
//            a rule "chain.<name>" (every: true, present only as true: it runs at every block)
//   propose  {kind: "propose", signer, seq, size: "charter", text, sig}   text: 1 to RULES.charter characters
//   ballot   {kind: "ballot", signer, seq, proposal, choice: "yes" | "no", for?, sig}
// Every order of a block records its participant's activity (rules.js activityWrites, beside the
// sequence number, outside the receipt's digest); a block starts with the chain's own work
// (rules.js blockStart) and holds `rules`, the record of the rules that ran by themselves, when one
// did. A block's orders hold at most blockFuel - RULES.fuel, the rules RULES.fuel.
//
// $FABER (delivery 6, faber.js): a chain of version 2 whose genesis lists the seed faber (FABER) has the
// currency; its genesis grants nothing (proposals are free while the World is young). It adds:
//   deposit  {kind: "deposit", signer, seq, amount, from: "free" | "locked", sig}   into the signer's deposit
//   withdraw {kind: "withdraw", signer, seq, amount, sig}                          part of it asked back
//   propose  {kind: "propose", signer, seq, size: "amounts", amounts, sig}          a vote of all on the amounts
//   review   {kind: "review", signer, seq, program: "thing.<name>", sig}           a new jury for a thing in force
//   cancel   {kind: "cancel", signer, seq, proposal, sig}                          a proposal nobody judged in a day
//   vote     verdicts of a review: "keep", "correct" (numbers) or "retire" (wrong: 1 to JUDGE.text characters)
// and the starting amount: when a key's first order enters a block (whatever its receipt, but never for
// an order with `for` or signed by a key delegated for votes: those are refused 312 or count for a
// participant who has its own), the chain creates it before that order runs (faber.js startWrites).
// Review, the cut and planted judgements: review.js.
// Improving what exists (upgrade.js), on a chain with $FABER: a proposal of a new version may carry
//   change   "same" with cases: [{entry, input, signer, caller, state}] (the same behaviour, checked by every node
//            on the cases), or "view" (only how it is drawn); with a change, no numbers and no every
//   propose  {kind: "propose", signer, seq, size: "rule", name, era, source, reach?, depends?, change: "view", sig}
//            a rule's or a seed's view, judged by a drawn jury as a thing (change "same" of a rule: a vote of all)
// A receipt's reason says why one is refused; the order's result ({case, differs}) is in the receipt's digest.
//
// PROGRAMS THAT MEET BY READING AND BY MESSAGE: chain version 5 (blockchain/CONTRACT.md row 9a). It is version 4 with:
//   the genesis {author, blockFuel, chain: 5, charter, day, era: 5, messageFuel, name, ruleFuel, ruleShare, seeds}: the
//            three fuels always named; every program, a seed too, of Era version 5 alone (306)
//   install, propose  may carry entries? and inbox? (declare.js); a program writes only its own keys, "{self}/..." (359)
//   a run    sees its program's keys live and every other key, and every program it calls, as the last block left them
//            (messages.js hostOf); a call that may write, from a program to another, is a fault (219); it may send
//   a block  first the chain's own work, then the waiting messages (at most messageFuel), then the rules that run by
//            themselves, then the orders, then the messages sent enter their queues or are refused. `messages`, present
//            when there is something to say: {lost, refused, runs} (messages.js), which every node checks as `rules`
//
// LIVE LINKS, GROUPS AND SLOTS: chain version 6 (row 9b). It is version 5 with:
//   the genesis {author, blockFuel, chain: 6, charter, day, era: 6, groupFuel, messageFuel, name, programFuel, ruleFuel,
//            ruleShare, seeds}: the budget each program brings to its group and the ceiling of a group's (groups.js);
//            every program of Era version 6 alone (306)
//   install, propose  may carry links? too (declare.js): the entry that decides who may link
//   unlink   {kind: "unlink", signer, seq, name, with, sig}   closes the link of the signer's own program `name` with "<owner>.<name>"
//   a run    is given what its program's group has left of its budget; a call that may write, of a program a link that
//            stands joins it with, runs live in the same run; a slot entry (reach.js {slot}) needs no link
//   a block  first the chain's own work, then the asks decided and the messages applied, a group at a time (messages.js
//            startMeeting), then the rules, then the orders; at its end the messages enter their queues and the links
//            change (links.js). `links`, present when there is something to say: {answers, closed, refused, stand, wait},
//            which every node checks. A block that holds an order past its group's budget is refused
//
// A RULE WITH COPIES: chain version 7 (row 9b2). It is version 6 (Era version 6 alone, every price and limit) with:
//   the genesis {..., chain: 7, era: 6, ...}, the fields of version 6; a seed may say copies: true
//   propose  of size "rule" may say copies: true (never with every): each participant has a copy of the rule, a program in
//            its own right, "chain.<rule>.<participant>" (registry.js copyName), whose text is the rule's and whose owner
//            is the participant. A new version of a rule says copies as the one in force does (381)
//   call, allow, unlink's with   may name a copy; a case of change "same" may run as one (upgrade.js: copy)
//   unlink   its name may be "chain.<rule>": the signer's own copy of the rule, so no order names another's
//
// AN INBOX THAT SAYS WHO MAY WRITE TO IT: chain version 8 (row 9d2). It is version 7 (Era version 6 alone, every price and limit) with:
//   the genesis {..., chain: 8, era: 6, ...}, the fields of version 6
//   install, propose, a seed   the inbox may say from: [names], the programs whose messages it takes, and draw: true, a lot for each (declare.js)
//   a seed   may say every: true (never with copies; at most RULES.every of them): from block 1 on it runs at every block, as a rule voted so
//   a block  a message of a program its receiver's inbox does not name is refused (382) before places are given, and paid
//            nothing for its applying; the places of a full inbox that names its senders come from the block's `draw`, so what
//            a program it does not name does moves nothing of it
//   messageFuel  has two parts (row 9d3; messages.js THE TWO PARTS): half goes first to the rules of all and their copies, the other half at
//            least to all other programs. A genesis names at least what holds the dearest message in each
//
// WHO WRITES THE BLOCKS: chain version 9 (row 12c2; keepers.js has the rules). It is version 8 (Era version 6 alone, every price and limit) with:
//   the genesis {..., chain: 9, era: 6, keepers, t0}, the fields of version 8 and: t0, milliseconds since 1970, from which the chain counts
//            its seconds; keepers, the beginning of the keys that name who holds a land (what follows it is the participant)
//   (from version 9 on a block's text is at most KEEPERS.block characters, unless it holds no order and no mark: what is left then is what its state asks for, nothing its writer chose, and a block nobody could write would stop the chain)
//   a block  {..., at, marks?}: at, whole seconds since t0, greater than the last block's; marks, a list of 1 to KEEPERS.lands [{land, sig}] in
//            the order of the lands: the last milestone signed (keepers.js markText) by lands that hold it. The hash covers both
//   its author   whose turn it is, by the state the last block left: a block out of turn is refused by every node

import { run, digestOf2, LIMITS_V2, ENDING, REASON_TEXT_V2 } from './box.js';
import { canon, parseCanon, hasFields, isRecord } from './canon.js';
import { hash, isParticipant, isHash, isSignature } from './crypto.js';
import { Registry, KEY, CHAIN_REASON, CHAIN_REASON_TEXT, HIDDEN, SEED_OWNER, installFuel, parseName, copyName, seedsShape, isLocalName, erasOf } from './registry.js';
import { JUDGE, RULES, REVIEW, UPGRADE, MESSAGES, GROUPS, PARTS, KEEPERS } from './limits.js';
import { declareShape, besideFields } from './declare.js';
import { hostOf, collect, costOf, costOf6, isMessagesRecord } from './messages.js';
import { isLinksRecord, linkState } from './links.js';
import { Meter } from './groups.js';
import { PRICES_V6 } from './prices.js';
import { changeShape } from './upgrade.js';
import { JUDGE_FUEL, enrol, delegate, revoke, propose, vote, replace, deposit, withdraw, delegateOf } from './judge.js';
import { proposeAll, ballot, activityWrites, activeAt, actOf, isRuleRecord } from './rules.js';
import { hasFaber, faberShape, amountsShape, startWrites, FABER_NAME, FABER_THING } from './faber.js';
import { review, cancel, voteAny } from './review.js';
import { marksShape } from './keepers.js';

/** The fixed constants of the chain. A change of any of them is a new version of the chain. */
export const CHAIN = Object.freeze({
  version: 9, // the newest version; a genesis names the one its chain runs (versions)
  versions: Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9]),
  copies: 7, // the version from which a rule may have a copy for each participant
  senders: 8, // the version from which an inbox may name the programs whose messages it takes
  era: 2, // the language version a genesis of chain version 1 or 2 names
  era3: 3, // and one of version 3 (version 2 with Era version 3: the path search built into the box; registry.js erasOf)
  era4: 4, // and one of version 4 (version 2 with Era versions 3 and 4: fuel(), the decimals, the long-key price)
  era5: 5, // and one of version 5 (version 4 with Era version 5 alone: programs that meet by reading and by message)
  era6: 6, // and one of version 6 (version 5 with Era version 6 alone: live links, groups with a budget, slots), 7, 8 or 9
  blockFuel: 20000000, // the fuel of one block: two calls at the call's limit, about 0.3 to 0.6 s of ordinary work
  orderFuel: 1000, // every order: its signature, its sequence, its receipt
  orderShift: 2, // and its canonical text, a unit for 4 characters (read, hashed, checked, kept): so a block's size is bounded by its fuel
  installFuel: 1000, // an install: the registry's work
  installChar: 4, // an install: compiling, a character of the source (worst measured 3.6 times the ordinary unit)
  callFuel: LIMITS_V2.fuel, // the budget of a call, the box's limit
  callMemory: LIMITS_V2.memory,
  orderText: 8388608, // characters of an order's canonical text
  allowances: LIMITS_V2.allowances, // allowances an order may carry (16)
  thing: LIMITS_V2.thing, // characters of the name of a thing in an allowance (256)
  drawFuel: JUDGE_FUEL.draw, // a proposal or a replacement: its draw, or the finding that nobody can be drawn
  drawPer: JUDGE_FUEL.drawPer, // and every enrolled participant read for it
  drawPerDeposit: JUDGE_FUEL.drawPerDeposit, // on a chain with $FABER: every enrolled participant read and ranked
  decideFuel: JUDGE_FUEL.decide, // the vote that decides a proposal
  plantFuel: REVIEW.plantFuel, // on a chain with $FABER: a proposal whose draw may plant a judgement
});

const ORDER_HEAD = 'erafaber-chain-order:v1\n';
const BLOCK_HEAD = 'erafaber-chain-block:v1\n';
const SIG_HEAD = 'erafaber-chain-block-sig:v1\n';
const GENESIS_HEAD = 'erafaber-chain-genesis:v1\n';
const CONSENT_HEAD = 'erafaber-chain-consent:v1\n';
const DRAW_HEAD = 'erafaber-chain-draw:v1\n';

/** The text a key signs to consent to sign the votes of `participant`, for its delegate order of sequence `seq`, on the chain `chain`. */
export const consentText = (chain, participant, seq) => CONSENT_HEAD + chain + '\n' + participant + '\n' + seq;
/** The text the author of block `height` signs for the block's draw (chain: the genesis hash): nothing an order chooses is in it. */
export const drawText = (chain, height) => DRAW_HEAD + chain + '\n' + height;

export { CHAIN_REASON, CHAIN_REASON_TEXT };
/** The text of a reason code, the box's or the chain's. */
export const reasonText = (r) => CHAIN_REASON_TEXT[r] || REASON_TEXT_V2[r] || '';

// ---------------------------------------------------------------- genesis

/**
 * The genesis of a chain: its constants, its first author and its seed programs (registry.js seed()).
 * opts.chain: its version, 1 (deliveries 3 and 4, the default: every chain made before keeps its
 * genesis and its hash) or 2 (a rule of all), whose genesis also holds opts.day (the blocks of a day,
 * RULES.day by default: a test chain takes a short one) and opts.charter (the charter's text, required);
 * with the seed FABER (faber.js: the currency), which grants nothing (opts.grants is refused). Version 5: messageFuel
 * too, the fuel of a block for messages (MESSAGES.fuel by default), and by default a blockFuel that holds it besides. Version 9:
 * t0 (0 by default) and keepers, the beginning of the keys that name who holds a land, required.
 */
export function makeGenesis(name, author, seeds = [], { chain = 1, day = RULES.day, charter = null, grants = null, messageFuel = MESSAGES.fuel, ruleFuel = RULES.fuel, blockFuel = chain >= 5 ? CHAIN.blockFuel - RULES.fuel + ruleFuel + messageFuel : CHAIN.blockFuel, ruleShare = RULES.share, programFuel = GROUPS.own, groupFuel = GROUPS.fuel, t0 = 0, keepers = null } = {}) {
  const why = seedsShape(seeds, erasOf(chain), chain >= CHAIN.copies, chain >= CHAIN.senders);
  if (why) throw new Error('the genesis: ' + why);
  if (grants !== null) throw new Error('the genesis: a genesis grants nothing: proposals are free while the World is young');
  const fuelGiven = blockFuel !== CHAIN.blockFuel || ruleFuel !== RULES.fuel || ruleShare !== RULES.share;
  if (chain === 1) {
    if (fuelGiven) throw new Error('the genesis: the fuel of a block and of its rules are parameters of chain version 2 only');
    const g1 = Object.freeze({ author, blockFuel: CHAIN.blockFuel, chain: 1, era: CHAIN.era, name, seeds: Object.freeze([...seeds]) });
    const bad1 = faberShape(g1);
    if (bad1) throw new Error('the genesis: ' + bad1);
    return g1;
  }
  // the fuel of a block, of the rules that run at every block and of each one (delivery 7: what the game needs) are
  // written only when one of them is not the chain's constant, so every genesis made before keeps its text and hash
  if (chain < 5 && messageFuel !== MESSAGES.fuel) throw new Error('the genesis: the fuel for messages is a parameter of chain version 5');
  if (chain < 6 && (programFuel !== GROUPS.own || groupFuel !== GROUPS.fuel)) throw new Error('the genesis: the budgets of a program and of a group are parameters of chain version 6');
  if (chain < KEEPERS.chain && (t0 !== 0 || keepers !== null)) throw new Error('the genesis: t0 and keepers are parameters of chain version ' + KEEPERS.chain);
  const turns = chain >= KEEPERS.chain ? { keepers, t0 } : {};
  const fuel = chain >= 6 ? { groupFuel, messageFuel, programFuel, ruleFuel, ruleShare } : chain >= 5 ? { messageFuel, ruleFuel, ruleShare } : fuelGiven ? { ruleFuel, ruleShare } : {};
  const g = Object.freeze({ author, blockFuel, chain, charter, day, era: eraOf(chain), name, ...fuel, ...turns, seeds: Object.freeze([...seeds]) });
  const bad = genesisShape(g);
  if (bad) throw new Error('the genesis: ' + bad);
  return g;
}
/** The language version the genesis of a chain of `version` names (version 3: Era version 3, the path search). */
const eraOf = (version) => (version >= 6 ? CHAIN.era6 : version >= 5 ? CHAIN.era5 : version >= 4 ? CHAIN.era4 : version >= 3 ? CHAIN.era3 : CHAIN.era);
/** Is g a genesis this version of the chain runs? '' when it is, else why not. */
export function genesisShape(g) {
  const v6 = isRecord(g) && (g.chain === 6 || g.chain === 7 || g.chain === 8 || g.chain === 9), v5 = v6 || (isRecord(g) && g.chain === 5), v2 = isRecord(g) && (g.chain === 2 || g.chain === 3 || g.chain === 4 || v5);
  const fields = v2 ? ['author', 'blockFuel', 'chain', 'charter', 'day', 'era', 'name', 'seeds'] : ['author', 'blockFuel', 'chain', 'era', 'name', 'seeds'];
  if (v5) fields.push('messageFuel', 'ruleFuel', 'ruleShare');
  if (v6) fields.push('groupFuel', 'programFuel');
  if (v6 && g.chain >= KEEPERS.chain) fields.push('keepers', 't0');
  if (!isRecord(g) || !hasFields(g, fields, v2 && !v5 ? ['ruleFuel', 'ruleShare'] : [])) return 'a genesis has ' + fields.join(', ');
  if (!CHAIN.versions.includes(g.chain) || g.era !== eraOf(g.chain) || (!v2 && g.blockFuel !== CHAIN.blockFuel) || !isParticipant(g.author) || typeof g.name !== 'string') return 'a genesis of another version of the chain';
  if (v2) {
    if (typeof g.day !== 'number' || g.day % 1 !== 0 || g.day < 1 || g.day > RULES.maxDay) return 'a genesis\'s day is a whole number of blocks from 1 to ' + RULES.maxDay;
    if (!isCharterText(g.charter)) return 'a genesis\'s charter is a text of 1 to ' + RULES.charter + ' characters, with no control character but newline and tab';
    const why = fuelShape(g);
    if (why) return why;
  }
  if (g.chain >= KEEPERS.chain) {
    if (typeof g.t0 !== 'number' || g.t0 % 1 !== 0 || g.t0 < 0 || g.t0 > 9007199254740991) return 'a genesis\'s t0 is a whole number of milliseconds since 1970';
    if (typeof g.keepers !== 'string' || g.keepers.length < 1 || g.keepers.length > KEEPERS.prefix || !/^[ -}]+$/.test(g.keepers)) return 'a genesis\'s keepers is the beginning of the keys that name who holds a land: 1 to ' + KEEPERS.prefix + ' characters, none of them ' + HIDDEN;
  }
  return seedsShape(g.seeds, erasOf(g.chain), g.chain >= CHAIN.copies, g.chain >= CHAIN.senders) || faberShape(g);
}
/** The largest fuel of a block a genesis may name (CHAIN.blockFuel is the smallest). */
export const MAX_BLOCK_FUEL = 2147483647;
/**
 * The fuel parameters of a genesis of version 2: blockFuel from CHAIN.blockFuel (so an order the chain allows always
 * fits a block: maxOrderFuel) to MAX_BLOCK_FUEL; ruleFuel and ruleShare both present or both absent (absent: RULES.fuel
 * and RULES.share); a rule's share at most a run's budget (the box's limit, LIMITS_V2.fuel), the rules' fuel room for
 * RULES.every shares and below the block's, the block's orders keeping at least CHAIN.blockFuel - RULES.fuel. Version 5
 * names all three and messageFuel: room for the longest message at the most an inbox may ask (messages.js costOf), and from version 8 on
 * for one in each of its two parts, or one could wait for ever while the other part is full. Version
 * 6 names besides programFuel, what each program brings to its group's budget of a block, and groupFuel, that budget's
 * ceiling (groups.js).
 */
function fuelShape(g) {
  const whole = (x, lo, hi) => typeof x === 'number' && x % 1 === 0 && x >= lo && x <= hi;
  if (!whole(g.blockFuel, CHAIN.blockFuel, MAX_BLOCK_FUEL)) return 'a genesis\'s blockFuel is a whole number from ' + CHAIN.blockFuel + ' to ' + MAX_BLOCK_FUEL;
  const least = CHAIN.blockFuel - RULES.fuel;
  if (g.chain >= 5) {
    if (!whole(g.ruleShare, 1, LIMITS_V2.fuel)) return 'a genesis\'s ruleShare is a whole number from 1 to ' + LIMITS_V2.fuel + ' (the budget of a run)';
    if (!whole(g.ruleFuel, g.ruleShare * RULES.every, g.blockFuel)) return 'a genesis\'s ruleFuel holds ' + RULES.every + ' shares';
    const one = (g.chain >= 6 ? costOf6 : costOf)(MESSAGES.most, MESSAGES.record);
    if (g.chain >= 6) {
      const least1 = GROUPS.mail * (PRICES_V6.call + MESSAGES.most);
      if (!whole(g.programFuel, least1, LIMITS_V2.fuel)) return 'a genesis\'s programFuel is a whole number from ' + least1 + ' (half of it applies the largest message an inbox may ask for) to ' + LIMITS_V2.fuel;
      if (!whole(g.groupFuel, g.programFuel, LIMITS_V2.fuel)) return 'a genesis\'s groupFuel is a whole number from its programFuel to ' + LIMITS_V2.fuel + ' (the budget of a run)';
    }
    // chain version 8: the rules' part and the others' each hold that message (messages.js, THE TWO PARTS); the smaller of the two is the rules', rounded down
    if (g.chain >= PARTS.chain && !whole(g.messageFuel, PARTS.rules * one, g.blockFuel)) return 'a genesis\'s messageFuel is a whole number from ' + PARTS.rules * one + ' (each of its two parts holds one message, the longest, at the most an inbox may ask)';
    if (!whole(g.messageFuel, one, g.blockFuel)) return 'a genesis\'s messageFuel is a whole number from ' + one + ' (one message, the longest, at the most an inbox may ask)';
    return g.blockFuel - g.ruleFuel - g.messageFuel >= least ? '' : 'a genesis\'s ruleFuel and messageFuel leave a block\'s orders at least ' + least;
  }
  if ((g.ruleFuel === undefined) !== (g.ruleShare === undefined)) return 'a genesis names ruleFuel and ruleShare together, or neither';
  if (g.ruleFuel === undefined) return g.blockFuel === CHAIN.blockFuel ? '' : 'a genesis with another blockFuel names ruleFuel and ruleShare';
  if (g.ruleFuel === RULES.fuel && g.ruleShare === RULES.share && g.blockFuel === CHAIN.blockFuel) return 'a genesis names ruleFuel and ruleShare only when the fuel is not the chain\'s constants';
  if (!whole(g.ruleShare, 1, LIMITS_V2.fuel)) return 'a genesis\'s ruleShare is a whole number from 1 to ' + LIMITS_V2.fuel + ' (the budget of a run)';
  if (!whole(g.ruleFuel, g.ruleShare * RULES.every, g.blockFuel - (CHAIN.blockFuel - RULES.fuel))) return 'a genesis\'s ruleFuel holds ' + RULES.every + ' shares and leaves a block\'s orders at least ' + (CHAIN.blockFuel - RULES.fuel);
  return '';
}
export const genesisHash = (g) => hash(GENESIS_HEAD + canon(g));

/**
 * What a chain's genesis fixes of time and of its version: {version, rules (does it run delivery 5),
 * day, window (a participant is active for it), vote (a vote's length), delay (before an approved rule
 * comes into force), orderFuel (a block's fuel for its orders)}, every length in blocks. Version 1: the
 * day is JUDGE.day (a replacement's) and there are no rules of all.
 */
export function chainParams(g) {
  const v2 = g.chain >= 2, day = v2 ? g.day : JUDGE.day;
  const more = g.chain >= 5 ? { messageFuel: g.messageFuel } : {}; // of a block, for applying messages
  if (g.chain >= 6) { more.programFuel = g.programFuel; more.groupFuel = g.groupFuel; } // what a program brings to its group's budget; the ceiling of that
  if (g.chain >= CHAIN.copies) more.copies = true; // a rule may have a copy for each participant
  if (g.chain >= KEEPERS.chain) { more.author = g.author; more.keepers = g.keepers; more.t0 = g.t0; } // who writes the blocks (keepers.js)
  return Object.freeze({
    ...more,
    version: g.chain, rules: v2, day, window: RULES.activeDays * day, vote: RULES.voteDays * day, delay: RULES.delayDays * day,
    orderFuel: v2 ? g.blockFuel - (g.ruleFuel === undefined ? RULES.fuel : g.ruleFuel) - (g.chain >= 5 ? g.messageFuel : 0) : g.blockFuel,
    share: g.ruleShare === undefined ? RULES.share : g.ruleShare, // each rule that runs at every block (genesis parameter, delivery 7)
    faber: hasFaber(g), // the currency (faber.js)
    eras: erasOf(g.chain), // the language versions its programs may be written in (version 3: Era version 3 too)
  });
}
/** The params of a chain of version 1 (runOrder given no params). */
export const V1_PARAMS = chainParams({ chain: 1, blockFuel: CHAIN.blockFuel });

// ---------------------------------------------------------------- orders

const unsigned = (o) => { const u = {}; for (const k of Object.keys(o)) if (k !== 'sig') u[k] = o[k]; return u; };
/** The text a participant signs for an order of the chain whose genesis hash is `chain`. */
export const orderSigText = (o, chain) => ORDER_HEAD + chain + '\n' + canon(unsigned(o));
/** The hash of an order (with its signature): how a node knows it again. */
export const orderHash = (o) => hash(canon(o));

/** Makes and signs an order of the chain `chain` (its genesis hash): fields without signer, seq and sig; signer: {pub, sign}. */
export async function signOrder(signer, chain, seq, fields) {
  if (!isHash(chain)) throw new Error('an order is signed for a chain: its genesis hash');
  const o = { ...fields, signer: signer.pub, seq };
  o.sig = await signer.sign(orderSigText(o, chain));
  return o;
}

const isSeq = (n) => typeof n === 'number' && n >= 1 && n % 1 === 0 && n <= 9007199254740991;
const isText = (x) => typeof x === 'string';
// the charter is put word for word in front of every validator's AI (agent/, even on a command line):
// no control character but newline and tab, no lone surrogate
const CHARTER_BAD = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
/** Is x a charter's text: 1 to RULES.charter characters, no control character but newline and tab, no lone surrogate? */
export const isCharterText = (x) => typeof x === 'string' && x.length >= 1 && x.length <= RULES.charter && !CHARTER_BAD.test(x);
const isStringList = (l) => Array.isArray(l) && l.every(isText);

/**
 * Are these the allowances of a call: a list of 1 to CHAIN.allowances {amount, program, thing}? '' when they are, else why
 * not. money: the chain has $FABER and is of version 5 or later, where an order allows $FABER to chain.faber only. copies:
 * the chain is of version 7 or later, where a program may be a participant's copy of a rule.
 */
export function allowShape(allow, money = false, copies = false) {
  if (!Array.isArray(allow) || allow.length < 1 || allow.length > CHAIN.allowances) return 'allow is a list of 1 to ' + CHAIN.allowances + ' allowances';
  const seen = new Set();
  for (const a of allow) {
    if (!isRecord(a) || !hasFields(a, ['amount', 'program', 'thing'])) return 'an allowance is {program, thing, amount}';
    if (parseName(a.program, copies) === null) return 'an allowance names a program: "<owner>.<name>"';
    if (!isText(a.thing) || a.thing.length < 1 || a.thing.length > CHAIN.thing) return 'an allowance\'s thing is 1 to ' + CHAIN.thing + ' characters';
    if (!isSeq(a.amount) && a.amount !== 0) return 'an allowance\'s amount is a whole number from 0';
    if (money && a.thing === FABER_THING && a.program !== FABER_NAME) return 'only chain.faber moves $FABER: an order allows it to no other program';
    const k = a.program + '\n' + a.thing;
    if (seen.has(k)) return 'an allowance is given once for one program and one thing';
    seen.add(k);
  }
  return '';
}

/**
 * Are these the numbers of a proposal (declared: [{favours, name, value}]) or of a correction
 * ([{name, value}])? 1 to JUDGE.numbers, names of 1 to 64 of A-Z a-z 0-9 _ - each once, safe
 * integers. '' when they are, else why not.
 */
export function numbersShape(list, declared) {
  if (!Array.isArray(list) || list.length < 1 || list.length > JUDGE.numbers) return 'numbers are a list of 1 to ' + JUDGE.numbers;
  const seen = new Set();
  for (const x of list) {
    if (!(declared ? hasFields(x, ['favours', 'name', 'value']) : hasFields(x, ['name', 'value']))) return declared ? 'a number declared is {name, value, favours}' : 'a corrected number is {name, value}';
    if (!isLocalName(x.name) || seen.has(x.name)) return 'a number\'s name is 1 to 64 of A-Z a-z 0-9 _ -, each once';
    if (typeof x.value !== 'number' || x.value % 1 !== 0 || x.value > 9007199254740991 || x.value < -9007199254740991) return 'a number\'s value is a safe integer';
    if (declared && x.favours !== 'higher' && x.favours !== 'lower') return 'favours is higher or lower: which direction favours the author';
    seen.add(x.name);
  }
  return '';
}

/** The signatures an order carries, to check: [[key, signature, text], ...] (its signer's; a delegation's consent too). */
export function orderSignatures(o, chain) {
  const out = [[o.signer, o.sig, orderSigText(o, chain)]];
  if (o.kind === 'delegate') out.push([o.key, o.consent, consentText(chain, o.signer, o.seq)]);
  return out;
}

const isReach = (r) => isRecord(r) && hasFields(r, [], ['read', 'write']) && (r.read === undefined || isStringList(r.read)) && (r.write === undefined || isStringList(r.write));
const dependsShape = (d) => {
  if (!Array.isArray(d) || d.length < 1 || d.length > JUDGE.depends) return 'depends is a list of 1 to ' + JUDGE.depends + ' names of programs';
  const seen = new Set();
  for (const x of d) {
    if (parseName(x) === null || seen.has(x)) return 'depends names each program once: "<owner>.<name>"';
    seen.add(x);
  }
  return '';
};

/** The shape of a proposal of a vote of all and of a ballot (chain version 2; faber: the chain has $FABER): '' or why not. */
function allShape(o, faber, version) {
  if (faber && o.kind === 'propose' && o.size === 'amounts') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'size', 'amounts', 'sig'])) return 'a proposal of the amounts has kind, signer, seq, size, amounts and sig';
    return amountsShape(o.amounts);
  }
  if (o.kind === 'ballot') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'proposal', 'choice', 'sig'], ['for'])) return 'a ballot has kind, signer, seq, proposal, choice, sig and perhaps for';
    if (!isSeq(o.proposal)) return 'a ballot\'s proposal is a whole number from 1';
    if (o.choice !== 'yes' && o.choice !== 'no') return 'a ballot\'s choice is yes or no';
    if (o.for !== undefined && (!isParticipant(o.for) || o.for === o.signer)) return 'for names the participant a delegated key votes for';
    return '';
  }
  if (o.size === 'rule') {
    // with $FABER, a new version marked change: same (with cases) or view (upgrade.js)
    const more = version >= CHAIN.copies ? ['copies'] : [];
    if (!hasFields(o, ['kind', 'signer', 'seq', 'size', 'name', 'era', 'source', 'sig'], faber ? ['reach', 'every', 'depends', 'change', 'cases', ...more] : ['reach', 'every', 'depends', ...more])) return 'a proposal of a rule has kind, signer, seq, size, name, era, source, sig and perhaps reach, every and depends' + (faber ? ', or change and cases' : '');
    if (!isText(o.name) || typeof o.era !== 'number' || !isText(o.source)) return 'a proposal\'s name and source are strings, its era an integer';
    if (o.reach !== undefined && !isReach(o.reach)) return 'a reach is {read: [...], write: [...]} of strings';
    if (o.every !== undefined && o.every !== true) return 'every is true, or absent (the rule runs when it is called)';
    if (o.copies !== undefined && o.copies !== true) return 'copies is true, or absent (the rule is one program)';
    // no work of a block may grow with the number of participants: a copy's turn is given by an order
    if (o.copies === true && o.every === true) return 'a rule with copies does not run at every block: a copy\'s turn is given by whoever calls it';
    const why = changeShape(o, version);
    if (why) return why;
    return o.depends === undefined ? '' : dependsShape(o.depends);
  }
  if (o.size === 'charter') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'size', 'text', 'sig'])) return 'a proposal of the charter has kind, signer, seq, size, text and sig';
    if (!isCharterText(o.text)) return 'the charter is a text of 1 to ' + RULES.charter + ' characters, with no control character but newline and tab';
    return '';
  }
  return 'a proposal\'s size is rule or charter' + (faber ? ' or amounts' : '') + ', or absent (a new thing)';
}

/**
 * Is o an order of the right shape (not its signature or sequence) on a chain of `version` (1 when
 * not said: ballots and proposals of a size are of version 2), with $FABER or not (deposit, withdraw and a
 * proposal of the amounts are of a chain with it)? '' when it is, else why not.
 */
export function orderShape(o, version = 1, faber = false) {
  if (!isRecord(o)) return 'an order is a record';
  // chain version 5: a declaration may hold the reach of its entries and its inbox, on version 6 its rule for links too
  // (declare.js); the rest is as before
  if (version >= 5 && besideFields(version).some((k) => o[k] !== undefined) && (o.kind === 'install' || (o.kind === 'propose' && (o.size === undefined || o.size === 'rule')))) {
    const rest = { ...o };
    for (const k of besideFields(version)) delete rest[k];
    return declareShape(o, version >= CHAIN.senders) || orderShape(rest, version, faber);
  }
  const signed = () => (isParticipant(o.signer) ? isSeq(o.seq) ? isSignature(o.sig) ? '' : 'the signature is 128 hex digits' : 'the sequence number is a whole number from 1' : 'the signer is a public key (64 hex digits, canonical, not of small order)');
  if (version >= 2 && (o.kind === 'ballot' || (o.kind === 'propose' && o.size !== undefined))) {
    const why = allShape(o, faber, version);
    return why || signed();
  }
  if (faber && o.kind === 'deposit') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'amount', 'from', 'sig']) || !isSeq(o.amount) || (o.from !== 'free' && o.from !== 'locked')) return 'a deposit has kind, signer, seq, amount (a whole number from 1), from ("free" or "locked") and sig';
    return signed();
  }
  if (faber && o.kind === 'withdraw') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'amount', 'sig']) || !isSeq(o.amount)) return 'a withdraw order has kind, signer, seq, amount (a whole number from 1) and sig';
    return signed();
  }
  if (faber && o.kind === 'review') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'program', 'sig']) || parseName(o.program) === null) return 'a review has kind, signer, seq, program ("thing.<name>") and sig';
    return signed();
  }
  if (faber && o.kind === 'cancel') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'proposal', 'sig']) || !isSeq(o.proposal)) return 'a cancel order has kind, signer, seq, proposal (a whole number from 1) and sig';
    return signed();
  }
  if (version >= 6 && o.kind === 'unlink') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'name', 'with', 'sig']) || !isText(o.name) || parseName(o.with, version >= CHAIN.copies) === null) return 'an unlink order has kind, signer, seq, name (the signer\'s own program), with ("<owner>.<name>") and sig';
    return signed();
  }
  if (o.kind === 'install') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'name', 'size', 'era', 'source', 'sig'], ['reach', 'keep'])) return 'an install has kind, signer, seq, name, size, era, source, sig and perhaps reach and keep';
    if (!isText(o.name) || !isText(o.size) || typeof o.era !== 'number' || !isText(o.source)) return 'an install\'s name, size and source are strings, its era an integer';
    if (o.keep !== undefined && o.keep !== true) return 'keep is true, or absent (the version replaced is retired)';
    if (o.reach !== undefined && !(isRecord(o.reach) && hasFields(o.reach, [], ['read', 'write']) && (o.reach.read === undefined || isStringList(o.reach.read)) && (o.reach.write === undefined || isStringList(o.reach.write)))) return 'a reach is {read: [...], write: [...]} of strings';
  } else if (o.kind === 'call') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'program', 'input', 'sig'], ['id', 'entry', 'allow'])) return 'a call has kind, signer, seq, program, input, sig and perhaps id, entry and allow';
    if (!isText(o.program) || !isText(o.input) || (o.entry !== undefined && !isText(o.entry)) || (o.id !== undefined && !isHash(o.id))) return 'a call\'s program, entry and input are strings, its id a hash';
    if (o.allow !== undefined) { const why = allowShape(o.allow, faber && version >= 5, version >= CHAIN.copies); if (why) return why; }
  } else if (o.kind === 'retire') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'name', 'version', 'sig'])) return 'a retire order has kind, signer, seq, name, version and sig';
    if (!isText(o.name) || !isSeq(o.version)) return 'a retire order\'s name is a string, its version a whole number from 1';
  } else if (o.kind === 'enrol') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'on', 'sig']) || typeof o.on !== 'boolean') return 'an enrol order has kind, signer, seq, on (true or false) and sig';
  } else if (o.kind === 'delegate') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'key', 'consent', 'sig'])) return 'a delegate order has kind, signer, seq, key, consent and sig';
    if (!isParticipant(o.key) || !isSignature(o.consent)) return 'a delegate order\'s key is a participant and its consent a signature';
  } else if (o.kind === 'revoke') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'sig'])) return 'a revoke order has kind, signer, seq and sig';
  } else if (o.kind === 'propose') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'name', 'era', 'source', 'sig'], faber ? ['reach', 'numbers', 'depends', 'change', 'cases'] : ['reach', 'numbers', 'depends'])) return 'a proposal has kind, signer, seq, name, era, source, sig and perhaps reach, numbers and depends' + (faber ? ', or change and cases' : '');
    if (!isText(o.name) || typeof o.era !== 'number' || !isText(o.source)) return 'a proposal\'s name and source are strings, its era an integer';
    { const why = changeShape(o, version); if (why) return why; }
    if (o.reach !== undefined && !(isRecord(o.reach) && hasFields(o.reach, [], ['read', 'write']) && (o.reach.read === undefined || isStringList(o.reach.read)) && (o.reach.write === undefined || isStringList(o.reach.write)))) return 'a reach is {read: [...], write: [...]} of strings';
    if (o.numbers !== undefined) { const why = numbersShape(o.numbers, true); if (why) return why; }
    if (o.depends !== undefined) {
      if (!Array.isArray(o.depends) || o.depends.length < 1 || o.depends.length > JUDGE.depends) return 'depends is a list of 1 to ' + JUDGE.depends + ' names of programs';
      const seen = new Set();
      for (const d of o.depends) {
        if (parseName(d) === null || seen.has(d)) return 'depends names each program once: "<owner>.<name>"';
        seen.add(d);
      }
    }
  } else if (o.kind === 'vote') {
    // with $FABER, the verdicts of a review too: keep (as approve) and retire with what is wrong (as refuse)
    if (!hasFields(o, ['kind', 'signer', 'seq', 'proposal', 'verdict', 'sig'], faber ? ['numbers', 'missing', 'wrong', 'for'] : ['numbers', 'missing', 'for'])) return 'a vote has kind, signer, seq, proposal, verdict, sig and perhaps numbers, missing' + (faber ? ', wrong' : '') + ' and for';
    if (!isSeq(o.proposal)) return 'a vote\'s proposal is a whole number from 1';
    const text = (t) => isText(t) && t.length >= 1 && t.length <= JUDGE.text;
    if (o.verdict === 'approve' || (faber && o.verdict === 'keep')) { if (o.numbers !== undefined || o.missing !== undefined || o.wrong !== undefined) return 'an approval carries no numbers and no text'; }
    else if (o.verdict === 'correct') { if (o.numbers === undefined || o.missing !== undefined || o.wrong !== undefined) return 'a correction carries its numbers and no text'; const why = numbersShape(o.numbers, false); if (why) return why; }
    else if (o.verdict === 'refuse') { if (o.numbers !== undefined || o.wrong !== undefined || !text(o.missing)) return 'a refusal carries what is missing, 1 to ' + JUDGE.text + ' characters, and no numbers'; }
    else if (faber && o.verdict === 'retire') { if (o.numbers !== undefined || o.missing !== undefined || !text(o.wrong)) return 'a retire carries what is wrong, 1 to ' + JUDGE.text + ' characters, and no numbers'; }
    else return 'a verdict is approve, correct or refuse' + (faber ? '; of a review keep, correct or retire' : '');
    if (o.for !== undefined && (!isParticipant(o.for) || o.for === o.signer)) return 'for names the validator a delegated key votes for';
  } else if (o.kind === 'replace') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'proposal', 'sig']) || !isSeq(o.proposal)) return 'a replace order has kind, signer, seq, proposal (a whole number from 1) and sig';
  } else return 'the kinds of order are install, call, retire, enrol, delegate, revoke, propose, vote and replace' + (version >= 2 ? ', and ballot' : '') + (version >= 6 ? ', unlink' : '') + (faber ? ', deposit, withdraw, review and cancel' : '');
  if (!isParticipant(o.signer)) return 'the signer is a public key (64 hex digits, canonical, not of small order)';
  if (!isSeq(o.seq)) return 'the sequence number is a whole number from 1';
  if (!isSignature(o.sig)) return 'the signature is 128 hex digits';
  return '';
}

/** The fuel every order pays whatever it does: CHAIN.orderFuel and its canonical text (a unit for 4 characters). */
export const orderFuelOf = (o) => CHAIN.orderFuel + (canon(o).length >> CHAIN.orderShift);
/** The fuel of an install's own work: CHAIN.installFuel and CHAIN.installChar a character of its source, up to the source's limit. */
export const installFuelOf = (source) => installFuel(CHAIN.installFuel, CHAIN.installChar, typeof source === 'string' && source.length > LIMITS_V2.source ? LIMITS_V2.source : source);
/** The most fuel one order can use (a call at the call's limit, or an install or a proposal and its draw, of the longest text): below a block's fuel. */
export const maxOrderFuel = () => CHAIN.orderFuel + (CHAIN.orderText >> CHAIN.orderShift) + Math.max(CHAIN.callFuel, CHAIN.installFuel + CHAIN.installChar * LIMITS_V2.source + CHAIN.drawFuel + Math.max(CHAIN.drawPer, CHAIN.drawPerDeposit) * JUDGE.validators + CHAIN.plantFuel + upgradeFuelMax());
/** The most fuel the check of a change can use (upgrade.js): a view's, or a same behaviour's on its most cases at their bounds. */
export const upgradeFuelMax = () => UPGRADE.checkFuel + Math.max(UPGRADE.sourceChar * 2 * LIMITS_V2.source, UPGRADE.sourceChar * LIMITS_V2.source + UPGRADE.text + UPGRADE.cases * 2 * (UPGRADE.caseFuel + UPGRADE.fuel));

/** The participant's last sequence number in the state (0 before their first order). */
export const lastSeq = (state, pub) => { const t = state.get(KEY.seq(pub)); return t === undefined ? 0 : parseCanon(t); };

// ---------------------------------------------------------------- running an order

/** The receipt of a run that never started (a chain refusal): the box's digest of it. */
const refusedRun = (reason) => ({ ending: ENDING.refused, reason, fuel: 0, digest: digestOf2(ENDING.refused, reason, 0, '', []), writes: [] });

/**
 * Is a call to a reading entry (a view, which is no order)? Given the registry as it is now. A
 * call of a name that is not there is an order (it will be refused with a receipt).
 */
export function isViewCall(registry, o) {
  if (o.kind !== 'call') return false;
  const f = registry.find(o.program, o.id, 0, o.signer);
  return f.reason === undefined && f.program.views.includes(o.entry === undefined ? 'main' : o.entry);
}

/** The orders of deliveries 4 and 5 and what runs them (judge.js, rules.js). */
const JUDGED = Object.freeze({
  enrol: (state, registry, o, ctx) => enrol(state, o, ctx),
  delegate: (state, registry, o, ctx) => {
    // version 2: a key that is active is not bound (its own orders would count it in every electorate it can never vote in)
    const P = (ctx && ctx.params) || V1_PARAMS;
    // active at this block, or by an earlier order of this very block (its record's last is this block)
    if (P.rules && (activeAt(state, o.key, ctx.height, P.window) || (actOf(state, o.key) || { last: -1 }).last === ctx.height)) return { ending: ENDING.refused, reason: CHAIN_REASON.badDelegate, result: '', writes: [], fuel: 0 };
    return delegate(state, o);
  },
  revoke: (state, registry, o) => revoke(state, o),
  // a rule's or a seed's view alone goes to a jury, as a thing (upgrade.js)
  propose: (state, registry, o, ctx) => (o.size === undefined || (o.size === 'rule' && o.change === 'view') ? propose(state, registry, o, ctx) : proposeAll(state, registry, o, ctx)),
  // with $FABER a vote may be of a review or of a planted judgement (review.js)
  vote: (state, registry, o, ctx) => (ctx && ctx.params && ctx.params.faber ? voteAny(state, registry, o, ctx) : vote(state, registry, o, ctx)),
  replace, ballot,
  deposit: (state, registry, o, ctx) => deposit(state, o, ctx),
  withdraw: (state, registry, o, ctx) => withdraw(state, o, ctx),
  review, cancel,
});

/**
 * Runs one order on the state as it is (its sequence already checked, and that it is no view):
 * {receipt: {ending, reason, fuel, digest}, writes, result, text}. Nothing is applied here: the
 * block applies the writes (the run's, the order's sequence number and, on version 2, its
 * participant's activity) when it takes the order.
 * ctx: {height, seed(), params?, active?} of the block (node.js): seed() gives the block's draw, or
 * throws NoDraw (judge.js) when the block carries none; an order that draws asks for it. params:
 * chainParams of the chain (version 1 when absent); active: the count of the participants active at
 * this block (version 2).
 * On a chain with $FABER the starting amount of a key's first order is applied to the state here, before
 * the order runs; `undo` (then present) gives the writes that take it back, for an author that does not
 * take the order into its block after all.
 * On chain version 6 a call is given what its group has left (ctx.meter: the block's Meter, groups.js; `take`, when present,
 * is called by who takes the order into the block: it charges the group); `late`: the group has no room for it in this
 * block, which cannot hold it; `cut`: it ended for want of what others spent before it.
 */
export function runOrder(state, registry, o, ctx = null) {
  const P = (ctx && ctx.params) || V1_PARAMS;
  let undo = null;
  if (P.faber && o.for === undefined && delegateOf(state, o.signer) === null) {
    const pre = startWrites(state, o.signer);
    if (pre.length) { undo = pre.map(([k]) => { const t = state.get(k); return [k, t === undefined ? null : t]; }); state.apply(pre); }
  }
  const r = runOne(state, registry, o, ctx);
  if (undo !== null) r.undo = undo;
  // every order counts for its participant's activity but one the signer may not sign at all (312: a
  // delegated key's other orders, or a vote for someone whose key it is not): it counts for no one, so
  // a withdrawn vote-only key that still sends votes never becomes active (and can be delegated again)
  if (P.rules && r.late !== true && r.receipt.reason !== CHAIN_REASON.votesOnly) r.writes.push(...activityWrites(state, o, ctx.height, P.window));
  return r;
}

function runOne(state, registry, o, ctx) {
  const seqWrite = [KEY.seq(o.signer), canon(o.seq)];
  const base = orderFuelOf(o);
  // a key delegated for votes signs votes for its participant only
  if (delegateOf(state, o.signer) !== null && !((o.kind === 'vote' || o.kind === 'ballot') && o.for !== undefined)) {
    const r = refusedRun(CHAIN_REASON.votesOnly);
    return { receipt: { digest: r.digest, ending: r.ending, fuel: base, reason: r.reason }, writes: [seqWrite], result: '', text: reasonText(r.reason) };
  }
  const judged = JUDGED[o.kind];
  if (judged !== undefined) {
    const r = judged(state, registry, o, ctx);
    const fuel = (o.kind === 'propose' && o.size !== 'charter' && o.size !== 'amounts' ? installFuelOf(o.source) : 0) + r.fuel;
    const receipt = { digest: digestOf2(r.ending, r.reason, fuel, r.result, r.writes), ending: r.ending, fuel: base + fuel, reason: r.reason };
    return { receipt, writes: [...r.writes, seqWrite], result: r.result, text: r.text || reasonText(r.reason) };
  }
  if (o.kind === 'install') {
    const r = registry.install(o.signer, o);
    const fuel = installFuelOf(o.source);
    const receipt = { digest: digestOf2(r.ending, r.reason, fuel, r.result, r.writes), ending: r.ending, fuel: base + fuel, reason: r.reason };
    return { receipt, writes: [...r.writes, seqWrite], result: r.result, text: reasonText(r.reason) };
  }
  if (o.kind === 'retire') {
    const r = registry.retire(o.signer, o);
    const receipt = { digest: digestOf2(r.ending, r.reason, 0, r.result, r.writes), ending: r.ending, fuel: base, reason: r.reason };
    return { receipt, writes: [...r.writes, seqWrite], result: r.result, text: reasonText(r.reason) };
  }
  if (o.kind === 'unlink') return unlinkOrder(state, registry, o, base, seqWrite);
  // acting: a version that came in as a change of the view alone runs, in an order, as the code it changed the view of (registry.find)
  const f = registry.find(o.program, o.id, 0, o.signer, true);
  // chain version 6: what its group has left, in its lane, and the limit it is told, the same for every order (groups.js)
  const P = (ctx && ctx.params) || V1_PARAMS, meter = !registry.linked || f.reason !== undefined ? null : ctx.meter || new Meter(state, P);
  const told = meter === null ? CHAIN.callFuel : Math.min(CHAIN.callFuel, P.groupFuel);
  const g = meter === null ? null : meter.of(f.as), lane = g === null ? null : meter.laneOf(g, o.signer), fuel = g === null ? told : Math.min(told, meter.room(g, lane));
  const host = f.reason !== undefined ? null : hostOf(state, registry, f, o.signer, true, false, ctx === null ? 0 : ctx.height);
  if (g !== null) host.shown = told;
  const r = f.reason !== undefined ? refusedRun(f.reason) : run(f.program, o.input, {
    ...host, fuel, memory: CHAIN.callMemory,
    signer: o.signer, caller: o.signer, entry: o.entry === undefined ? 'main' : o.entry, allowances: o.allow,
  });
  const receipt = { digest: r.digest, ending: r.ending, fuel: base + r.fuel, reason: r.reason };
  let cut = false;
  if (g !== null) {
    // cut: it ended for want of fuel with less than its group's whole budget of a block. After another order of the group
    // it is no order of this block (late: it waits for the next); as the first it may end so, since nothing says that a
    // later block will have more, but an author waits for one (node.js)
    cut = r.ending === ENDING.outOfFuel && fuel < Math.min(told, meter.whole(g, lane));
    if (cut && g.orders > 0) return { late: true, receipt, writes: [], result: '', text: 'the group ' + g.id + ' has spent its budget of the block' };
  }
  const spend = () => { if (g !== null) { meter.spend(g, lane, r.fuel); g.orders++; } };
  const out = { receipt, writes: r.ending === ENDING.ok ? [...r.writes, seqWrite] : [seqWrite], result: r.result || '', text: r.text || reasonText(r.reason) };
  // chain version 5: what it sent, which the block keeps when it takes the order (messages.js)
  const sent = collect(f.as, r);
  if (sent.messages.length) { out.writes.push(...sent.writes); out.messages = sent.messages; }
  if (g !== null) { out.group = g.id; out.take = spend; if (cut) out.cut = true; }
  return out;
}

/**
 * The order unlink (chain version 6): the owner of a program closes its link with another, or takes back its ask, from the
 * next block on. It runs no program and takes nothing of a group's budget: a partner that spends all of it does not
 * keep its group. On chain version 7 the name "chain.<rule>" is the signer's own copy of that rule.
 */
function unlinkOrder(state, registry, o, base, seqWrite) {
  const rule = registry.copies && o.name.startsWith(SEED_OWNER + '.') ? o.name.slice(SEED_OWNER.length + 1) : null;
  const full = rule === null ? o.signer + '.' + o.name : copyName(rule, o.signer), was = registry.last.state;
  const there = () => (rule === null ? registry.name(o.signer, o.name) !== null : registry.hasCopies(rule) === true);
  const reason = !isLocalName(rule === null ? o.name : rule) ? CHAIN_REASON.badName : !there() ? CHAIN_REASON.noName : linkState(was, full, o.with) === 'none' ? CHAIN_REASON.nothingToClose : 0;
  const ending = reason === 0 ? ENDING.ok : ENDING.refused, result = reason === 0 ? canon({ name: full, with: o.with }) : '', fuel = PRICES_V6.unlink;
  const out = { receipt: { digest: digestOf2(ending, reason, fuel, result, []), ending, fuel: base + fuel, reason }, writes: [seqWrite], result, text: reasonText(reason) };
  if (reason === 0) out.messages = [{ from: full, kind: 'close', number: 0, to: o.with }];
  return out;
}

// ---------------------------------------------------------------- blocks

const BLOCK_FIELDS = ['author', 'fuel', 'height', 'orders', 'prev', 'receipts', 'sig', 'state'];
// draw: present exactly when an order of the block draws (judge.js) or, on chain version 8, the places of a full inbox that
// names its senders do or a message is applied that is given a lot (messages.js admit, lotOf): the author's signature of drawText(chain, height)
const unsignedBlock = (b) => {
  const u = { author: b.author, fuel: b.fuel, height: b.height, orders: b.orders, prev: b.prev, receipts: b.receipts, state: b.state };
  if (b.draw !== undefined) u.draw = b.draw;
  if (b.rules !== undefined) u.rules = b.rules; // version 2: the rules that ran by themselves at its start
  if (b.messages !== undefined) u.messages = b.messages; // version 5: the messages applied, lost and refused (messages.js)
  if (b.links !== undefined) u.links = b.links; // version 6: the asks decided, the links closed, refused, begun and waiting (links.js)
  if (b.at !== undefined) u.at = b.at; // version 9: its second since t0 (keepers.js)
  if (b.marks !== undefined) u.marks = b.marks; // version 9: the last milestone's marks (keepers.js)
  return u;
};
/** The hash of a block: SHA-256 of its canonical text without the signature. */
export const blockHash = (b) => hash(BLOCK_HEAD + canon(unsignedBlock(b)));
/** The text the author signs for a block of hash h. */
export const blockSigText = (h) => SIG_HEAD + h;
/** The canonical text of a block (what nodes exchange and keep). */
export const blockText = (b) => canon(b);

/** A block read from its text: the block, or {bad: why}. Only a canonical text is a block. version: the chain's (from 9 on a block has `at` and perhaps `marks`). */
export function readBlock(text, version = 1) {
  if (typeof text !== 'string') return { bad: 'a block is a text' };
  const b = parseCanon(text);
  if (b === null) return { bad: 'not the canonical text of a block' };
  const turns = version >= KEEPERS.chain;
  if (turns) {
    if (!hasFields(b, ['at', ...BLOCK_FIELDS], ['draw', 'links', 'marks', 'messages', 'rules'])) return { bad: 'a block has at, ' + BLOCK_FIELDS.join(', ') + ' and perhaps draw, links, marks, messages and rules' };
    if (!isSeq(b.at)) return { bad: 'at is a whole number of seconds from 1' };
    const why = b.marks === undefined ? '' : marksShape(b.marks);
    if (why) return { bad: why };
    if (text.length > KEEPERS.block && (b.marks !== undefined || (Array.isArray(b.orders) && b.orders.length > 0))) return { bad: 'a block is at most ' + KEEPERS.block + ' characters' };
  } else if (!hasFields(b, BLOCK_FIELDS, ['draw', 'links', 'messages', 'rules'])) return { bad: 'a block has ' + BLOCK_FIELDS.join(', ') + ' and perhaps draw, links, messages and rules' };
  if (b.links !== undefined && !isLinksRecord(b.links)) return { bad: 'links is {answers, closed, refused, stand, wait}: what became of the block\'s links' };
  if (b.messages !== undefined && !isMessagesRecord(b.messages)) return { bad: 'messages is {lost, refused, runs}: what became of the block\'s messages' };
  if (b.rules !== undefined && !(Array.isArray(b.rules) && b.rules.length >= 1 && b.rules.length <= RULES.every && b.rules.every((x) => isRuleRecord(x) && isHash(x.digest)))) return { bad: 'rules is a list of 1 to ' + RULES.every + ' {name, ending, reason, fuel, digest}' };
  if (!isSeq(b.height) || !isHash(b.prev) || !isParticipant(b.author) || !isHash(b.state) || !isSignature(b.sig) || (b.draw !== undefined && !isSignature(b.draw))) return { bad: 'height, prev, author, state, sig or draw is not of its shape' };
  if (typeof b.fuel !== 'number' || b.fuel < 0 || b.fuel % 1 !== 0) return { bad: 'fuel is a whole number' };
  if (!Array.isArray(b.orders) || !Array.isArray(b.receipts) || b.orders.length !== b.receipts.length) return { bad: 'a block has one receipt for every order' };
  for (let i = 0; i < b.receipts.length; i++) {
    const r = b.receipts[i];
    if (!hasFields(r, ['digest', 'ending', 'fuel', 'reason']) || !isHash(r.digest) || ![r.ending, r.reason, r.fuel].every((n) => typeof n === 'number' && n >= 0 && n % 1 === 0)) return { bad: 'receipt ' + i + ' is not {ending, reason, fuel, digest}' };
  }
  return { block: b };
}

export const RECEIPT_FIELDS = Object.freeze(['ending', 'reason', 'fuel', 'digest']);

export { Registry, KEY };
