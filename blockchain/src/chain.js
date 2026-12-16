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
// empty when present (absent: none). During this order's run, and only then, `program` may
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

import { run, digestOf2, LIMITS_V2, ENDING, REASON_TEXT_V2 } from './box.js';
import { canon, parseCanon, hasFields, isRecord } from './canon.js';
import { hash, isParticipant, isHash, isSignature } from './crypto.js';
import { Registry, KEY, CHAIN_REASON, CHAIN_REASON_TEXT, HIDDEN, installFuel, parseName, seedsShape } from './registry.js';

/** The fixed constants of the chain. A change of any of them is a new version of the chain. */
export const CHAIN = Object.freeze({
  version: 1,
  era: 2,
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
});

const ORDER_HEAD = 'erafaber-chain-order:v1\n';
const BLOCK_HEAD = 'erafaber-chain-block:v1\n';
const SIG_HEAD = 'erafaber-chain-block-sig:v1\n';
const GENESIS_HEAD = 'erafaber-chain-genesis:v1\n';

export { CHAIN_REASON, CHAIN_REASON_TEXT };
/** The text of a reason code, the box's or the chain's. */
export const reasonText = (r) => CHAIN_REASON_TEXT[r] || REASON_TEXT_V2[r] || '';

// ---------------------------------------------------------------- genesis

/** The genesis of a chain: its constants, its first author and its seed programs (registry.js seed()). */
export function makeGenesis(name, author, seeds = []) {
  const why = seedsShape(seeds);
  if (why) throw new Error('the genesis: ' + why);
  return Object.freeze({ author, blockFuel: CHAIN.blockFuel, chain: CHAIN.version, era: CHAIN.era, name, seeds: Object.freeze([...seeds]) });
}
/** Is g a genesis this version of the chain runs? '' when it is, else why not. */
export function genesisShape(g) {
  if (!isRecord(g) || !hasFields(g, ['author', 'blockFuel', 'chain', 'era', 'name', 'seeds'])) return 'a genesis has author, blockFuel, chain, era, name and seeds';
  if (g.chain !== CHAIN.version || g.era !== CHAIN.era || g.blockFuel !== CHAIN.blockFuel || !isParticipant(g.author) || typeof g.name !== 'string') return 'a genesis of another version of the chain';
  return seedsShape(g.seeds);
}
export const genesisHash = (g) => hash(GENESIS_HEAD + canon(g));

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
const isStringList = (l) => Array.isArray(l) && l.every(isText);

/** Are these the allowances of a call: a list of 1 to CHAIN.allowances {amount, program, thing}? '' when they are, else why not. */
export function allowShape(allow) {
  if (!Array.isArray(allow) || allow.length < 1 || allow.length > CHAIN.allowances) return 'allow is a list of 1 to ' + CHAIN.allowances + ' allowances';
  const seen = new Set();
  for (const a of allow) {
    if (!isRecord(a) || !hasFields(a, ['amount', 'program', 'thing'])) return 'an allowance is {program, thing, amount}';
    if (parseName(a.program) === null) return 'an allowance names a program: "<owner>.<name>"';
    if (!isText(a.thing) || a.thing.length < 1 || a.thing.length > CHAIN.thing) return 'an allowance\'s thing is 1 to ' + CHAIN.thing + ' characters';
    if (!isSeq(a.amount) && a.amount !== 0) return 'an allowance\'s amount is a whole number from 0';
    const k = a.program + '\n' + a.thing;
    if (seen.has(k)) return 'an allowance is given once for one program and one thing';
    seen.add(k);
  }
  return '';
}

/** Is o an order of the right shape (not its signature or sequence)? '' when it is, else why not. */
export function orderShape(o) {
  if (!isRecord(o)) return 'an order is a record';
  if (o.kind === 'install') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'name', 'size', 'era', 'source', 'sig'], ['reach', 'keep'])) return 'an install has kind, signer, seq, name, size, era, source, sig and perhaps reach and keep';
    if (!isText(o.name) || !isText(o.size) || typeof o.era !== 'number' || !isText(o.source)) return 'an install\'s name, size and source are strings, its era an integer';
    if (o.keep !== undefined && o.keep !== true) return 'keep is true, or absent (the version replaced is retired)';
    if (o.reach !== undefined && !(isRecord(o.reach) && hasFields(o.reach, [], ['read', 'write']) && (o.reach.read === undefined || isStringList(o.reach.read)) && (o.reach.write === undefined || isStringList(o.reach.write)))) return 'a reach is {read: [...], write: [...]} of strings';
  } else if (o.kind === 'call') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'program', 'input', 'sig'], ['id', 'entry', 'allow'])) return 'a call has kind, signer, seq, program, input, sig and perhaps id, entry and allow';
    if (!isText(o.program) || !isText(o.input) || (o.entry !== undefined && !isText(o.entry)) || (o.id !== undefined && !isHash(o.id))) return 'a call\'s program, entry and input are strings, its id a hash';
    if (o.allow !== undefined) { const why = allowShape(o.allow); if (why) return why; }
  } else if (o.kind === 'retire') {
    if (!hasFields(o, ['kind', 'signer', 'seq', 'name', 'version', 'sig'])) return 'a retire order has kind, signer, seq, name, version and sig';
    if (!isText(o.name) || !isSeq(o.version)) return 'a retire order\'s name is a string, its version a whole number from 1';
  } else return 'the kinds of order are install, call and retire';
  if (!isParticipant(o.signer)) return 'the signer is a public key (64 hex digits, canonical, not of small order)';
  if (!isSeq(o.seq)) return 'the sequence number is a whole number from 1';
  if (!isSignature(o.sig)) return 'the signature is 128 hex digits';
  return '';
}

/** The fuel every order pays whatever it does: CHAIN.orderFuel and its canonical text (a unit for 4 characters). */
export const orderFuelOf = (o) => CHAIN.orderFuel + (canon(o).length >> CHAIN.orderShift);
/** The fuel of an install's own work: CHAIN.installFuel and CHAIN.installChar a character of its source, up to the source's limit. */
export const installFuelOf = (source) => installFuel(CHAIN.installFuel, CHAIN.installChar, typeof source === 'string' && source.length > LIMITS_V2.source ? LIMITS_V2.source : source);
/** The most fuel one order can use (a call at the call's limit, or an install, of the longest text): below a block's fuel. */
export const maxOrderFuel = () => CHAIN.orderFuel + (CHAIN.orderText >> CHAIN.orderShift) + Math.max(CHAIN.callFuel, CHAIN.installFuel + CHAIN.installChar * LIMITS_V2.source);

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
  const f = registry.find(o.program, o.id, 0);
  return f.reason === undefined && f.program.views.includes(o.entry === undefined ? 'main' : o.entry);
}

/**
 * Runs one order on the state as it is (its sequence already checked, and that it is no view):
 * {receipt: {ending, reason, fuel, digest}, writes, result, text}. Nothing is applied here: the
 * block applies the writes (the run's and the order's sequence number) when it takes the order.
 */
export function runOrder(state, registry, o) {
  const seqWrite = [KEY.seq(o.signer), canon(o.seq)];
  const base = orderFuelOf(o);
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
  const f = registry.find(o.program, o.id, 0);
  let r;
  if (f.reason !== undefined) r = refusedRun(f.reason);
  else {
    r = run(f.program, o.input, {
      version: CHAIN.era, fuel: CHAIN.callFuel, memory: CHAIN.callMemory,
      store: { get: (k) => state.get(k), scan: (p, a, n) => state.scan(p, a, n) }, // read only: the block applies the writes
      reach: f.reach, programs: registry.resolver(), signer: o.signer, caller: o.signer, owner: f.owner,
      name: o.program, entry: o.entry === undefined ? 'main' : o.entry, allowances: o.allow, hidden: HIDDEN,
    });
  }
  const receipt = { digest: r.digest, ending: r.ending, fuel: base + r.fuel, reason: r.reason };
  return { receipt, writes: r.ending === ENDING.ok ? [...r.writes, seqWrite] : [seqWrite], result: r.result || '', text: r.text || reasonText(r.reason) };
}

// ---------------------------------------------------------------- blocks

const BLOCK_FIELDS = ['author', 'fuel', 'height', 'orders', 'prev', 'receipts', 'sig', 'state'];
const unsignedBlock = (b) => ({ author: b.author, fuel: b.fuel, height: b.height, orders: b.orders, prev: b.prev, receipts: b.receipts, state: b.state });
/** The hash of a block: SHA-256 of its canonical text without the signature. */
export const blockHash = (b) => hash(BLOCK_HEAD + canon(unsignedBlock(b)));
/** The text the author signs for a block of hash h. */
export const blockSigText = (h) => SIG_HEAD + h;
/** The canonical text of a block (what nodes exchange and keep). */
export const blockText = (b) => canon(b);

/** A block read from its text: the block, or {bad: why}. Only a canonical text is a block. */
export function readBlock(text) {
  if (typeof text !== 'string') return { bad: 'a block is a text' };
  const b = parseCanon(text);
  if (b === null) return { bad: 'not the canonical text of a block' };
  if (!hasFields(b, BLOCK_FIELDS)) return { bad: 'a block has ' + BLOCK_FIELDS.join(', ') };
  if (!isSeq(b.height) || !isHash(b.prev) || !isParticipant(b.author) || !isHash(b.state) || !isSignature(b.sig)) return { bad: 'height, prev, author, state or sig is not of its shape' };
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
