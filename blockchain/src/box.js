// The box, Era version 1: compile a program, run it on one value with fuel and memory, and say
// how it ended. Plain ES module, no imports from outside this folder, the same file in Node and in
// a browser (where it runs in a worker of its own: box-worker.js).
//
//   compile(source)               -> {ok: true, program} or {ok: false, ending (refused), reason, text, line}
//   run(program | source, input, {fuel, memory})
//                                 -> {ending, name, reason, fuel, memory, result, digest, text, line}
//
// The input is JSON text (integers only). The result is the canonical text of the value main
// returned (sorted keys, no spaces, ASCII only), '' when the run did not end ok. The digest is
// SHA-256 of the box's version, the ending code, the reason code, the fuel used and the exact
// bytes of the result: never the reader's text or the line, which travel beside it.

import { LIMITS } from './limits.js';
import { ENDING, ENDING_NAMES, REASON, REASON_TEXT } from './codes.js';
import { PRICES, PRICE_FACTOR } from './prices.js';
import { compileSource, CompileError } from './compile.js';
import { readInput, writeResult, Stop } from './values.js';
import { execute } from './machine.js';
import { sha256 } from './sha256.js';
import { freeze } from './capture.js';

export { LIMITS, ENDING, ENDING_NAMES, REASON, REASON_TEXT, PRICES, PRICE_FACTOR, sha256 };

/** The version of the box: the language, the compiler, the prices and the limits together. */
export const VERSION = 1;
const HEADER = 'era ' + VERSION + ' prices ' + PRICES.version + ' limits ' + LIMITS.version + '\n';

/** A compiled program. Only compile() makes one; its parts cannot be reached or forged. */
export class Program {
  #parts;
  constructor(parts, key) {
    if (key !== SECRET) throw new Error('a Program is made by compile()');
    this.#parts = parts;
    freeze(this);
  }
  /** Always ends (no while, no recursion): reported by the compiler, for a judge. */
  get bounded() { return this.#parts.bounded; }
  /** Number of instructions of the compiled program. */
  get instructions() { return this.#parts.instructions; }
  static parts(p) { return p !== null && typeof p === 'object' && #parts in p ? p.#parts : null; }
}
const SECRET = freeze({});

/** The digest of an ending: SHA-256 of the version, the codes, the fuel and the result bytes. */
export function digestOf(ending, reason, fuel, result) {
  return sha256(result, HEADER + ending + '\n' + reason + '\n' + fuel + '\n');
}

function ended(ending, reason, fuel, memory, result, text, line) {
  return freeze({
    ending, name: ENDING_NAMES[ending], reason, fuel, memory, result,
    digest: digestOf(ending, reason, fuel, result),
    text: text || (reason ? REASON_TEXT[reason] : ''), line: line || 0,
  });
}

/** Compiles a source text: {ok: true, program} or {ok: false, ending, reason, text, line}. */
export function compile(source) {
  try {
    return freeze({ ok: true, program: new Program(compileSource(source), SECRET) });
  } catch (e) {
    if (!(e instanceof CompileError)) throw e; // a defect of the box itself
    return freeze({ ok: false, ending: ENDING.refused, reason: e.reason, text: e.text, line: e.line });
  }
}

const isBudget = (n, limit) => typeof n === 'number' && n >= 0 && n <= limit && n % 1 === 0;

/**
 * Runs a program (a Program, or a source text compiled first) on the input text, within a budget
 * of fuel and memory no larger than the chain's limits (the limits when not given). Never throws
 * for anything a program, an input or a budget does; ends in exactly one of the six endings.
 */
export function run(program, input = 'null', budget = undefined) {
  const fuelBudget = budget && budget.fuel !== undefined ? budget.fuel : LIMITS.fuel;
  const memoryBudget = budget && budget.memory !== undefined ? budget.memory : LIMITS.memory;
  if (!isBudget(fuelBudget, LIMITS.fuel) || !isBudget(memoryBudget, LIMITS.memory)) {
    return ended(ENDING.refused, REASON.budget, 0, 0, '', 'a budget must be a whole number from 0 to the limit (fuel ' + LIMITS.fuel + ', memory ' + LIMITS.memory + ')');
  }
  let parts;
  if (typeof program === 'string') {
    const c = compile(program);
    if (!c.ok) return ended(c.ending, c.reason, 0, 0, '', c.text, c.line);
    parts = Program.parts(c.program);
  } else {
    parts = Program.parts(program);
    if (parts === null) return ended(ENDING.refused, REASON.sourceNotText, 0, 0, '', 'not a program: give a source text or what compile() made');
  }
  if (typeof input !== 'string') return ended(ENDING.refused, REASON.inputNotText, 0, 0, '');
  if (input.length > LIMITS.input) return ended(ENDING.refused, REASON.inputTooLong, 0, 0, '', 'the input is longer than ' + LIMITS.input + ' characters');
  let read;
  try { read = readInput(input, false); } catch (e) {
    if (!(e instanceof Stop)) throw e;
    return ended(e.ending, e.reason, 0, 0, '', e.text);
  }
  // the price of the call, then copying the input in: fuel first, then memory
  const inFuel = PRICES.call + read.fuel;
  if (inFuel > fuelBudget) return ended(ENDING.outOfFuel, REASON.none, fuelBudget, 0, '', 'out of fuel before the program starts');
  if (read.memory > memoryBudget) return ended(ENDING.outOfMemory, REASON.none, inFuel, 0, '', 'out of memory while copying the input in');
  const r = execute(parts, readInput(input, true).value, fuelBudget - inFuel, read.memory, memoryBudget);
  if (r.ending !== ENDING.ok) return ended(r.ending, r.reason, fuelBudget - r.fuelLeft, r.memory, '', r.text, r.line);
  try {
    const w = writeResult(r.value, r.fuelLeft);
    return ended(ENDING.ok, REASON.none, fuelBudget - w.fuelLeft, r.memory, w.text, '', 0);
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    return ended(e.ending, e.reason, fuelBudget - e.fuelLeft, r.memory, '', e.text, 0);
  }
}
