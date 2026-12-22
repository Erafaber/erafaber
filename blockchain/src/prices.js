// The price list of the box, Era version 1: what every operation costs in fuel and in memory.
// A change of any number or formula here is a new version (PRICES.version), never an edit.
//
// FUEL. One unit for every instruction of the machine (machine.js), charged when the instruction
// starts, plus the charges below for every operation whose work grows with its data. Inside one
// instruction the order is always: the unit of the instruction, the checks of kind and range
// (a fault), the extra fuel (out of fuel), the memory (out of memory), then the work. A charge
// larger than the fuel left ends the run "out of fuel" with all of the budget used.
//
// MEMORY. One unit bounds one byte of the host. Every value the box makes is charged, when it is
// made, at least what it takes in V8 (the engine with the larger values) with the room arrays
// keep to grow and a boxed number in every slot. Memory is counted as it is made, never given
// back during a run, so the count is the same on every machine and needs nothing from the
// garbage collector. On top of the budget, writing the result costs the host at most RESULT_BYTES
// (the writer's buffer, the result text and the digest's reading of it), whatever the value. The
// proof is blockchain/test/memory.test.js.
//
// The price test (blockchain/test/price.test.js) holds every instruction and built-in, in its
// worst case, within PRICE_FACTOR of the ordinary time per unit.

import { clz32 } from './capture.js';
import { LIMITS } from './limits.js';

export const PRICES = Object.freeze({
  version: 1,
  // a call that runs: what a node spends on every call whatever it does (setting up, the digest)
  call: 100,
  instruction: 1,
  // == and != of two strings of the same length: (length >> stringShift) more
  stringShift: 5,
  // finding a key in a record of n fields (r.f, r[k], has, get, assignment; every turn of
  // `for k, v in r` after the first, with the key of that turn and n the record's fields now):
  // (bits(n) * (length of the key + lookupPad)) >> lookupShift more
  lookupPad: 32,
  lookupShift: 7,
  // a new field moves the fields after it in the record's sorted order: (moved >> moveShift) more
  moveShift: 3,
  // keys(r), the start of `for k, v in r`, list(n, v), the later chunks of a record literal:
  // (n >> copyShift) more
  copyShift: 1,
  // copying the input in: inputValue units per value, plus (characters >> inputShift), plus the
  // sort of each record's keys: (bits(n) * (n + characters of its keys)) >> sortShift
  inputValue: 4,
  inputShift: 1,
  sortShift: 4,
  // writing the result out and its digest: outputValue units per value, plus (characters written
  // >> outputShift)
  outputValue: 3,
  outputShift: 0,
  // memory, in units that bound bytes
  list: 192, // a list, empty, with the room an array takes when it first grows
  item: 32, // one element of a list
  record: 256, // a record, empty, with the room its two arrays take when they first grow
  field: 48, // one field of a record
  string: 32, // a string of the input (and every key of the input)
  stringChar: 2, // per character of such a string
});

/** Bytes of the host that writing a result may take on top of the memory budget (8 a character of LIMITS.result). */
export const RESULT_BYTES = 8 * LIMITS.result;

/** The factor of the price test: worst time per unit / ordinary time per unit, at most. */
export const PRICE_FACTOR = 10;

/** Number of binary digits of an integer n from 0 to 2^31 - 1: 0 for 0, 1 for 1, 2 for 2 and 3, ... */
export const bits = (n) => 32 - clz32(n);

const P = PRICES;
/** n >> s for any safe integer n >= 0 (n may be above 2^31: list(n, v) is checked before its size). */
const shift = (n, s) => (n < 2147483648 ? n >> s : (n - n % (1 << s)) / (1 << s));

/** Extra fuel of == or != on two strings of the same length. */
export const stringFuel = (length) => length >> P.stringShift;
/** Extra fuel of finding a key of `length` characters in a record of n fields. */
export const lookupFuel = (n, length) => (bits(n) * (length + P.lookupPad)) >> P.lookupShift;
/** Extra fuel of a new field that moves `moved` fields. */
export const moveFuel = (moved) => moved >> P.moveShift;
/** Extra fuel of copying or making n elements (keys, the start of a loop over a record, list). */
export const copyFuel = (n) => shift(n, P.copyShift);
/** Extra fuel of the sort of a record of the input: n keys of `chars` characters in all. */
export const sortFuel = (n, chars) => shift(bits(n) * (n + chars), P.sortShift);
/** Memory of a list of n elements. */
export const listMemory = (n) => P.list + n * P.item;
/** Memory of a record of n fields. */
export const recordMemory = (n) => P.record + n * P.field;
/** Memory of a string of the input. */
export const stringMemory = (length) => P.string + length * P.stringChar;

/**
 * The price list of Era version 2: every price of version 1, unchanged, and those of the store,
 * of reach, of calls between programs, of text and of sort. Version 1 programs keep PRICES.
 * The measurement behind each number: NOTES.md, "Blockchain: state and calls".
 */
export const PRICES_V2 = Object.freeze({
  ...PRICES,
  version: 2,
  // every access to the store (read, write, delete, scan): the host's lookup and the box's checks
  store: 20,
  // the key of an access: (characters >> keyShift) more; a write or a delete also pays the key's
  // characters once more (it is kept, hashed in the digest and applied to the store at the end)
  keyShift: 2,
  // a read pays its value as an input: inputValue a value + (characters >> inputShift) + the sort
  // of its records' keys; a write pays its value as a result: outputValue a value + its characters
  // checking a key against a reach of n patterns of `chars` characters: n + (chars >> reachShift)
  reachShift: 4,
  // scan: every key listed or passed over (a key deleted in this run): scanKey + (characters >> keyShift)
  scanKey: 4,
  // a call of another program: its fixed cost (resolving the name, the frame, the declaration);
  // the input and the result are copied (paid as a result written and an input read)
  programCall: 120,
  // resolving a declaration's patterns: n * (bits(n) + 2) + its characters + the characters filled
  // (reach.js resolveWork); a callee acts within its own reach, so nothing is intersected
  // signer() and caller(): store + inputValue + (characters >> inputShift), as a small read of a value
  // allowance(thing) and consume(thing, n): store + the allowances of the run + (characters of thing >> keyShift)
  // join: every part, joinInteger more for every integer written in decimal, and the characters
  // of the new string >> joinShift
  joinInteger: 16,
  joinShift: 2,
  // slice: the characters of the new string >> sliceShift
  sliceShift: 3,
  // compare: (the shorter length >> stringShift), as == of strings
  // sort of n elements: n, plus (bits(n) * (n * sortItem + (characters of strings >> sortCharShift))) >> sortShift2
  sortItem: 2,
  sortCharShift: 4,
  sortShift2: 3,
  // memory
  entry: 128, // a key written or deleted in this run (its place in the overlay and its undo record)
  writer: 768, // a value written out (to keep it, or to pass it to or back from a call): the writer's working objects
  // strings the box makes (join, slice, keys listed by scan, values kept for the store): string + stringChar a character
});

const P2 = PRICES_V2;
/** Extra fuel of the key of a store access. */
export const keyFuel = (length) => length >> P2.keyShift;
/** Extra fuel of checking a key against a reach of n patterns of `chars` characters in all. */
export const reachFuel = (n, chars) => n + (chars >> P2.reachShift);
/** Extra fuel of signer() or caller(): a string of `length` characters, as a small value read. */
export const whoFuel = (length) => P2.store + P2.inputValue + (length >> P2.inputShift);
/** Extra fuel of allowance(thing) or consume(thing, n): n allowances, a thing of `length` characters. */
export const allowFuel = (n, length) => P2.store + n + shift(length, P2.keyShift);
/** Extra fuel of one key listed or passed over by scan. */
export const scanFuel = (length) => P2.scanKey + (length >> P2.keyShift);
/** Extra fuel of join: n parts, `ints` of them integers, making a string of `chars` characters. */
export const joinFuel = (n, ints, chars) => n + ints * P2.joinInteger + shift(chars, P2.joinShift);
/** Extra fuel of slice: a new string of `chars` characters. */
export const sliceFuel = (chars) => chars >> P2.sliceShift;
/** Extra fuel of sorting n elements; `chars`: the characters of the strings among them. */
export const sortFuelOf = (n, chars) => n + shift(bits(n) * (n * P2.sortItem + shift(chars, P2.sortCharShift)), P2.sortShift2);

/**
 * The price list of Era version 3: every price of version 2, unchanged, and those of the path search
 * built into the box (path(grid, ask), paths.js). Each is charged before the work it pays, and a
 * search that its own budget (ask.fuel) cannot pay stops there (cut). A tile of the grid is read as
 * read() reads a key: its price is read()'s, the key, the reach and the value. The measurement behind
 * each number: NOTES.md, "Blockchain: a path search built into the box".
 */
export const PRICES_V3 = Object.freeze({
  ...PRICES_V2,
  version: 3,
  path: 200, // a call: the grid and the question checked, the walkable values set, the answer made
  pathGrowShift: 2, // the run's largest window grown by n cells: n >> pathGrowShift (its buffers made larger)
  pathPop: 1, // a cell taken from the open set (the heap's work)
  pathCell: 6, // a cell expanded: its eight neighbours looked at, each pushed into the open set at most once
  pathLine: 4, // a line of sight begun (the straight line first, each look of the smoothing)
  pathStep: 2, // a cell a line of sight steps into (at most three cells looked at)
  pathPoint: 2, // a waypoint of the path returned
  // memory
  pathCellMem: 80, // a cell the run's largest window grows by: its cost, parent, marks, code and tile (buffers kept and grown by doubling)
  pathHeapMem: 32, // an entry the run's largest open set grows by
});

/**
 * The price list of Era version 4: every price of version 3, unchanged, but one formula, and the prices of fuel() and
 * of the decimal built-ins (doubles.js). The formula: finding a key in a record (r.f, r[k], has, get, an assignment,
 * a turn of `for k, v in r`) charges a larger fixed part for each key compared (lookupPad 80, not 32) and a key's
 * characters beyond the first lookupLong lookupLongMul times more, since a key compared with keys the host keeps in
 * another width of characters (or as a slice of a wider string) costs about four times as much: each compare a fixed
 * cost of its own, whatever the key's length, and each character about four times (the scale study's checker,
 * blockchain/study/scale/engine/CHECK.md: has(r, x) and r[x] with a key of 60,000 characters 7.7 times the ordinary
 * unit at version 3's price; the fix pass of chain-era-v4: a sliced key of 13 to 64 characters in a record of 30,000
 * keys 5.3 times). The store's own lookups (keys of at most 1,024) keep version 2's.
 * fuel() is its instruction's unit only. The measurement behind each number: NOTES.md, "Blockchain: Era version 4".
 */
export const PRICES_V4 = Object.freeze({
  ...PRICES_V3,
  version: 4,
  lookupPad: 80, // the fixed part of a key compared, in characters (version 3: 32)
  lookupLong: 32, // characters of a key at the fixed part's price
  lookupLongMul: 3, // each character beyond them counts this many times more
  fcmp: 2, // fcmp(a, b): two decimals checked and compared
  fadd: 5, // fadd(a, b) and fsub(a, b): checked, added or subtracted with IEEE 754's rounding; and the memory of a list of two
});

const P4 = PRICES_V4;
/** Extra fuel of finding a key of `length` characters in a record of n fields, in Era version 4. */
export const lookupFuel4 = (n, length) => (bits(n) * (length + P4.lookupPad + (length > P4.lookupLong ? (length - P4.lookupLong) * P4.lookupLongMul : 0))) >> P4.lookupShift;

/**
 * The price list of Era version 5: every price of version 4, unchanged, and those of what only version 5 can do. The
 * measurement behind each number: NOTES.md, "Blockchain: programs that meet by reading and by message".
 *   self()          signer()'s price, for the characters of the name
 *   exists(key)     read()'s price of a key that is not there, whatever it holds: no value is read
 *   sent(n)         signer()'s price, for the characters of the program's name
 *   stamp()         signer()'s price, for the characters of the sender's and the payer's names
 *   send(name, value, carry)
 *                   send + (characters of the name >> keyShift), the value as a write pays it (as a result written, and
 *                   its characters once more: it is kept and hashed), consume()'s price for each thing carried, and
 *                   what applying it may cost, before it is ever applied: applied * (call + the fuel the receiver's
 *                   inbox asks), since a run of many messages that does not end ok is run again, each message alone
 *   a message applied   deliver + its value as an input is read + resolving the entry's reach, all of it out of the
 *                   fuel it brought; a run of messages pays `call` once
 */
export const PRICES_V5 = Object.freeze({
  ...PRICES_V4,
  version: 5,
  send: 400, // the receiver resolved (programCall), and the chain's own work: the queue, four keys written and hashed, the block's record
  applied: 2, // times a message may be applied: in a shared run, and alone when that one did not end ok
  deliver: 30, // a message applied: its frame, its stamp, its allowances
});

const P5 = PRICES_V5;
/** What a message pays for its applying when it is sent; `fuel`: what the receiver's inbox asks for one (0: it takes none). */
export const applyFuel = (fuel) => (fuel === 0 ? 0 : P5.applied * (P5.call + fuel));
/** The fixed part of send(name, ...): a name of `length` characters. */
export const sendFuel = (length) => P5.send + (length >> P5.keyShift);

/**
 * The price list of Era version 6: every price of version 5 but two of send()'s, and those of what only version 6 can do.
 * The measurement behind each number: NOTES.md, "Blockchain: live links, groups and slots".
 *   send(...)       its fixed part larger: a message may take a run and a record of the block's to itself (version 5
 *                   counted neither: 10.7 to 18.5 times the ordinary unit); and each thing carried pays for its name as
 *                   the record keeps it (carryFuel)
 *   link(name)      ask + (characters of the name >> keyShift); and, when the program asked has a rule, all that may
 *                   follow, whoever ends it: the fuel its deciding may use, and `open`
 *   unlink(name)    unlink + (characters of the name >> keyShift): a close by disuse was paid by who asked
 *   linked(name)    linked + (characters of the name >> keyShift)
 *   height()        its instruction's unit only
 *   a call that may write of another program: along, before the link is looked up, whether it stands or not
 *   a program that keeps slots, called: slot for each place it keeps them
 */
export const PRICES_V6 = Object.freeze({
  ...PRICES_V5,
  version: 6,
  send: 1200,
  carry: 40, // characters a thing carried takes in a message's record beside its name: read and kept as the value is
  ask: 1000, // an ask: as a message, its keys written, hashed and taken out, its record in the block
  open: 7000, // a link accepted, standing and closed: its keys, the groups of both sides found again twice
  unlink: 7000, // a closing: its keys, the group cut in two and named again, the links that wait at its edges looked at again
  linked: 60, // the state of a link: up to four keys looked up
  along: 150, // the link looked up, its use written down at the end of the block
  slot: 20, // a place of slots named for a call
});
const P6 = PRICES_V6;
/** The fixed part of send(name, ...), link(name), unlink(name) and linked(name) in Era version 6: `what` the price's name. */
export const nameFuel = (what, length) => P6[what] + (length >> P6.keyShift);
/** Era version 6: what a thing carried pays for the characters its name takes in the record, `written` as the chain writes it. */
export const carryFuel = (written) => (written + P6.carry) >> P6.inputShift;
