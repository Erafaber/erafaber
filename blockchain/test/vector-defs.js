// What the conformance vectors are: each definition is a call (program, input, budget) and what
// its ending must be (`expect`, the ending's name, and `reason` when it matters). build-vectors.mjs
// runs them, checks `expect`, and writes the exact codes, fuel, result and digest into
// blockchain/test/vectors/*.json; from then on those files are the contract, run in every engine.
// Plain ES module (the batch of integer edges uses BigInt).

import { P1_INPUT, P1_MISSING, P1_CAP, p2Input, p3Input, lcg, hostileSections, HOSTILE_ENDING } from './samples.js';
import { LIMITS, REASON, REASON_V2 } from '../src/box.js';

const J = (v) => JSON.stringify(v);
const rep = (s, n) => { let out = ''; for (let i = 0; i < n; i++) out += s; return out; };

// ---------------------------------------------------------------- the study's five samples

export function sampleDefs(files) {
  const defs = [
    { id: 'P1 craft', sourceFile: 'programs/p1-craft.era', input: J(P1_INPUT), expect: 'ok' },
    { id: 'P1 craft, missing', sourceFile: 'programs/p1-craft.era', input: J(P1_MISSING), expect: 'ok' },
    { id: 'P1 craft, over cap', sourceFile: 'programs/p1-craft.era', input: J(P1_CAP), expect: 'ok' },
    { id: 'P1 craft, times 0', sourceFile: 'programs/p1-craft.era', input: J({ ...P1_INPUT, times: 0 }), expect: 'ok' },
    { id: 'P1 craft, fuel 300', sourceFile: 'programs/p1-craft.era', input: J(P1_INPUT), budget: { fuel: 300 }, expect: 'out of fuel' },
    { id: 'P2 needs, N=0', sourceFile: 'programs/p2-needs.era', input: J(p2Input(0)), expect: 'ok' },
    { id: 'P2 needs, N=12', sourceFile: 'programs/p2-needs.era', input: J(p2Input(12)), expect: 'ok' },
    { id: 'P2 needs, N=1000', sourceFile: 'programs/p2-needs.era', input: J(p2Input(1000)), expect: 'ok' },
    { id: 'P3 path', sourceFile: 'programs/p3-path.era', input: J(p3Input(false)), expect: 'ok' },
    { id: 'P3 path, blocked', sourceFile: 'programs/p3-path.era', input: J(p3Input(true)), expect: 'ok' },
    { id: 'P3 path, fuel 50000', sourceFile: 'programs/p3-path.era', input: J(p3Input(false)), budget: { fuel: 50000 }, expect: 'out of fuel' },
    { id: 'P3 path, memory 100000', sourceFile: 'programs/p3-path.era', input: J(p3Input(false)), budget: { memory: 100000 }, expect: 'out of memory' },
    { id: 'P4 runaway', sourceFile: 'programs/p4-runaway.era', input: '{}', expect: 'out of fuel' },
    { id: 'P4 runaway, fuel 1000000', sourceFile: 'programs/p4-runaway.era', input: '{}', budget: { fuel: 1000000 }, expect: 'out of fuel' },
    { id: 'P4 runaway, fuel 777', sourceFile: 'programs/p4-runaway.era', input: '{}', budget: { fuel: 777 }, expect: 'out of fuel' },
    { id: 'P4 runaway, fuel 0', sourceFile: 'programs/p4-runaway.era', input: '{}', budget: { fuel: 0 }, expect: 'out of fuel' },
  ];
  for (const s of hostileSections(files['programs/p5-hostile.era'])) {
    defs.push({ id: 'P5 ' + s.name, source: s.source, input: '{"seed":7}', expect: HOSTILE_ENDING[s.name] });
  }
  return defs;
}

// ---------------------------------------------------------------- the attacks on candidate A

const bomb = (levels) => { // 03: a 60,000-character string shared by lists of lists (as source parts)
  let src = '";\n  let a = [' + Array(10).fill('s').join(', ') + '];\n';
  let prev = 'a';
  for (let i = 1; i < levels; i++) { const n = String.fromCharCode(97 + i); src += '  let ' + n + ' = [' + Array(10).fill(prev).join(', ') + '];\n'; prev = n; }
  return [['fn main(input) {\n  let s = "', 1], ['x', 60000], [src + '  return ' + prev + ';\n}', 1]];
};
const twoStrings = (n) => [['{"a":"', 1], ['x', n], ['","b":"', 1], ['x', n], ['"}', 1]];
const LADDER = [50, 100, 150, 500, 1000, 2000, 3000, 4000, 6000, 8000, 10000, 14000, 20000, 30000];
const SUM = 'fn main(input) { let n = 0; for x in input.l { n = n + x; } return n; }';
const upTo = (n) => J({ l: Array.from({ length: n }, (_, i) => i) });
const AWKWARD = ['b', 'a', 'B', '10', '9', '', '\u00e9', 'e\u0301', '\u{1F600}', '￿', '\uD83D', '\uDE00', ' ', '\u0000', '\u007F', 'ǆ', 'ß', 'ss', 'İ', 'i', '__proto__', 'constructor', 'toString', 'length', '0', '00', '-1', '1e3'];

export function attackDefs(files) {
  const p1 = files['programs/p1-craft.era'];
  const defs = [
    // 01: equal long strings compared in a loop. The study sent two strings of 4,000,000 characters,
    // over the input limit now; the same attack at the largest input the box takes.
    { id: '01 two input strings of 4,000,000 characters', source: 'fn main(input) { return 0; }', inputParts: twoStrings(4000000), expect: 'refused', reason: REASON.inputTooLong },
    { id: '01 baseline loop, two strings of 500,000 characters, fuel 20000', source: 'fn main(input) { let a = input.a; let b = input.b; let n = 0; while true { if n == -1 { n = n + 1; } } return n; }', inputParts: twoStrings(500000), budget: { fuel: 20000 }, expect: 'out of fuel' },
    { id: '01 two equal strings of 500,000 characters compared in a loop, fuel 20000', source: 'fn main(input) { let a = input.a; let b = input.b; let n = 0; while true { if a == b { n = n + 1; } } return n; }', inputParts: twoStrings(500000), budget: { fuel: 20000 }, expect: 'out of fuel' },
    // 02: the cheapest statements, repeated
    { id: '02 loop body of 15,000 statements `n;`', sourceParts: [['fn main(input) { let n = 0; while true { ', 1], ['n;', 15000], [' } return 0; }', 1]], expect: 'refused', reason: REASON.syntax },
    { id: '02 loop body of 15,000 calls `abs(n);`', sourceParts: [['fn main(input) { let n = 0; while true { ', 1], ['abs(n);', 9000], [' } return 0; }', 1]], expect: 'out of fuel' },
    // 03: a tiny program, an enormous result
    { id: '03 result of 100 x 60,000 characters (6 MB of text)', sourceParts: bomb(2), expect: 'fault', reason: REASON.resultTooLarge },
    { id: '03 result of 1,000 x 60,000 characters (60 MB of text)', sourceParts: bomb(3), expect: 'fault', reason: REASON.resultTooLarge },
    // 04: memory per cell
    { id: '04 baseline: return 0', source: 'fn main(input) { return 0; }', expect: 'ok' },
    { id: '04 endless push of empty records, default budgets', source: 'fn main(input) { let l = []; while true { push(l, {}); } return 0; }', expect: 'out of memory' },
    // 06: recursion with wide frames
    { id: '06 recursion 150 deep, 60 operands kept per frame', source: 'fn f(n) { if n < 1 { return 0; } return ' + rep('n + (', 60) + 'f(n - 1)' + rep(')', 60) + '; }\nfn main(input) { return f(150); }', expect: 'ok' },
    { id: '06 recursion 150 deep, 70 operands kept per frame', source: 'fn f(n) { if n < 1 { return 0; } return ' + rep('n + (', 70) + 'f(n - 1)' + rep(')', 70) + '; }\nfn main(input) { return f(150); }', expect: 'refused', reason: REASON.sourceTooNested },
    // 08: a call after another call (the runner also runs every vector in two orders)
    { id: '08 a normal call (X: ok)', source: SUM, input: upTo(10), budget: { fuel: 5000 }, expect: 'ok' },
    { id: '08 a normal call (Y)', source: SUM, input: upTo(20), budget: { fuel: 5000 }, expect: 'ok' },
    { id: '08 a call out of fuel (X)', source: SUM, input: upTo(1000), budget: { fuel: 1500 }, expect: 'out of fuel' },
    { id: '08 a normal call after one out of fuel (Y)', source: SUM, input: upTo(20), budget: { fuel: 5000 }, expect: 'ok' },
    { id: '08 an input over the memory budget, after an ok call', source: SUM, input: upTo(1000), budget: { fuel: 50000, memory: 512 }, expect: 'out of memory' },
    // 10: awkward strings and keys
    { id: '10 28 awkward keys: order, text, equality', input: J({ r: Object.fromEntries(AWKWARD.map((k, i) => [k, i])), l: AWKWARD }),
      source: 'fn main(input) { let same = 0; for x in input.l { for y in input.l { if x == y { same = same + 1; } } } return {keys: keys(input.r), rec: input.r, lit: "é\u{1F600} ß", same: same}; }', expect: 'ok' },
    // 11: names and indexes that mean something to the host
    { id: '11 list[-1]', source: 'fn main(input) { let l = [1, 2, 3]; return l[-1]; }', expect: 'fault', reason: REASON.indexRange },
    { id: '11 list[4294967296]', source: 'fn main(input) { let l = [1, 2, 3]; return l[4294967296]; }', expect: 'fault', reason: REASON.indexRange },
    { id: '11 list["length"]', source: 'fn main(input) { let l = [1, 2, 3]; return l["length"]; }', expect: 'fault', reason: REASON.wrongKind },
    { id: '11 record.size, a field of a host Map', source: 'fn main(input) { let r = {a: 1}; return r.size; }', expect: 'fault', reason: REASON.noField },
    { id: '11 string.length', source: 'fn main(input) { let s = "abc"; return s.length; }', expect: 'fault', reason: REASON.wrongKind },
    { id: '11 a function name as a value', source: 'fn main(input) { return main; }', expect: 'refused', reason: REASON.unknownName },
    { id: '11 a built-in name as a value', source: 'fn main(input) { let f = len; return 1; }', expect: 'refused', reason: REASON.unknownName },
    { id: '11 input with own __proto__ and constructor keys', input: '{"__proto__": {"x": 1}, "constructor": 5, "a": null}',
      source: 'fn main(input) { let r = input; r.toString = 1; return {has: has(r, "__proto__"), k: keys(r), p: get(r, "valueOf", 7)}; }', expect: 'ok' },
    { id: '11 negative length of a list', source: 'fn main(input) { return list(-1, 0); }', expect: 'fault', reason: REASON.badArgument },
    { id: '11 a record that holds itself, not returned', source: 'fn main(input) { let r = {}; r.me = r; return len(r); }', expect: 'ok' },
    // 12: budgets above the host's limits
    { id: '12 list(4294967296, 0) with fuel and memory 5,000,000,000', source: 'fn main(input) { return len(list(4294967296, 0)); }', budget: { fuel: 5000000000, memory: 5000000000 }, expect: 'refused', reason: REASON.budget },
    { id: '12 list(4294967296, 0) with the chain\'s own limits', source: 'fn main(input) { return len(list(4294967296, 0)); }', expect: 'out of fuel' },
    // 13: the largest sources
    { id: '13 largest source: 5,950 statements in one function', sourceParts: [['fn main(input) { let n = 0;\n', 1], ['n = n + 1;\n', 5950], ['return n; }', 1]], expect: 'ok' },
    { id: '13 largest source: 2,400 one-line functions', source: Array.from({ length: 2400 }, (_, i) => `fn f${i}(a) { return a; }`).join('\n') + '\nfn main(input) { return 1; }', expect: 'ok' },
    // 14: the craft sample read as a validator
    { id: '14 P1 with a negative recipe amount (wood: -100)', source: p1, input: J({ stock: { wood: 5, plank: 0 }, recipe: { in: { wood: -100 }, out: { plank: 1 } }, times: 1, cap: 1000 }), expect: 'ok' },
    { id: '14 P1 with amount 2^40 and times 2^23 (product 2^63)', source: p1, input: J({ stock: { wood: 1, plank: 0 }, recipe: { in: { wood: 1099511627776 }, out: { plank: 1 } }, times: 8388608, cap: 9007199254740991 }), expect: 'fault', reason: REASON.overflow },
  ];
  // 05: deep sources, decided by the box's own rule at every depth
  for (const [shape, make] of [['minus signs', (n) => [['fn main(input) { return ', 1], ['-', n], ['1; }', 1]]], ['parentheses', (n) => [['fn main(input) { return ', 1], ['(', n], ['1', 1], [')', n], ['; }', 1]]]]) {
    for (const n of LADDER) defs.push({ id: `05 expression of ${n} nested ${shape}`, sourceParts: make(n), expect: n <= 60 ? 'ok' : 'refused', ...(n > 60 ? { reason: REASON.sourceTooNested } : {}) });
  }
  // 09: 2,000 pairs at the edges of the range, five operations each, one call each
  defs.push(integerEdges());
  return defs;
}

const MAX = 9007199254740991n;
const EDGES = [0n, 1n, 2n, 3n, 7n, 67108863n, 67108864n, 67108865n, 94906265n, 94906266n, 94906267n, 2147483647n, 2147483648n,
  4294967295n, 4294967296n, 4294967297n, 4503599627370495n, 4503599627370496n, 4503599627370497n, MAX - 2n, MAX - 1n, MAX];

/** The study's 2,000 pairs (the same generator and seed), as the inputs of one batch vector. */
export function edgePairs() {
  const next = lcg(20261215);
  const rnd = () => { let v = 0n; for (let i = 0; i < 3; i++) v = (v << 24n) | BigInt(next()); return v & ((1n << 53n) - 1n); };
  const pick = () => { const k = next() % 4; const v = k === 0 ? rnd() : k === 1 ? rnd() >> BigInt(next() % 53) : EDGES[next() % EDGES.length]; return next() % 2 ? -v : v; };
  const out = [];
  for (let i = 0; i < 2000; i++) out.push([pick(), pick()]);
  return out;
}
export const EDGE_PROGRAM = 'fn main(input) { let a = input.a; let b = input.b; let op = input.op; if op == 0 { return a + b; } if op == 1 { return a - b; } if op == 2 { return a * b; } if op == 3 { return a / b; } return a % b; }';

function integerEdges() {
  const inputs = [];
  for (const [a, b] of edgePairs()) for (let op = 0; op < 5; op++) inputs.push('{"a":' + a + ',"b":' + b + ',"op":' + op + '}');
  return { id: '09 2,000 pairs x 5 operations at the edges of the integer range', batch: true, source: EDGE_PROGRAM, inputs, budget: { fuel: 1000 } };
}

// ---------------------------------------------------------------- the three faults of candidate A

export function faultDefs() {
  return [
    { id: 'A1 equal long strings are not compared for 1 unit', note: 'two equal strings of 500,000 characters compared 1,000 times within 1,000,000 fuel: the prototype charges 1 unit a comparison and ends ok; here a comparison costs its length and the run ends out of fuel',
      source: 'fn main(input) { let a = input.a; let b = input.b; let n = 0; for i in range(0, 1000) { if a == b { n = n + 1; } } return n; }', inputParts: twoStrings(500000), budget: { fuel: 1000000 }, expect: 'out of fuel' },
    { id: 'A2 a cell is not a byte', note: '400,000 empty records within the memory budget of the chain: 800,000 cells, under the prototype\'s budget in cells; here they need about 115,000,000 units and the run ends out of memory',
      source: 'fn main(input) { let l = []; for i in range(0, 400000) { push(l, {}); } return len(l); }', expect: 'out of memory' },
    { id: 'A3 budgets above the host\'s limits are refused with a code', note: 'fuel and memory of 5,000,000,000: the prototype ends "box defect" with the engine\'s own sentence; here the budget is refused before anything runs',
      source: 'fn main(input) { return len(list(4294967296, 0)); }', budget: { fuel: 5000000000, memory: 5000000000 }, expect: 'refused', reason: REASON.budget },
  ];
}

// ---------------------------------------------------------------- the language, every ending and every limit

const ID = 'fn main(input) { return input; }';
const nested = (n, open, close) => [[open, n], ['0', 1], [close, n]];

export function languageDefs() {
  const L = LIMITS;
  return [
    // every reason of a refusal
    { id: 'refused: source too long', sourceParts: [['fn main(input) { return 0; }', 1], [' ', L.source - 27]], expect: 'refused', reason: REASON.sourceTooLong },
    { id: 'ok: source of exactly the limit', sourceParts: [['fn main(input) { return 0; }', 1], [' ', L.source - 28]], expect: 'ok' },
    { id: 'refused: source nested 65 deep', sourceParts: [['fn main(input) { return ', 1], ['[', 63], ['0', 1], [']', 63], ['; }', 1]], expect: 'refused', reason: REASON.sourceTooNested },
    { id: 'ok: source nested 64 deep', sourceParts: [['fn main(input) { return ', 1], ['[', 62], ['0', 1], [']', 62], ['; }', 1]], expect: 'ok' },
    { id: 'refused: a character the language does not have', source: 'fn main(input) { return 1 & 2; }', expect: 'refused', reason: REASON.syntax },
    { id: 'refused: comparisons do not chain', source: 'fn main(input) { return 1 < 2 < 3; }', expect: 'refused', reason: REASON.syntax },
    { id: 'refused: an expression is not a statement', source: 'fn main(input) { 1 + 2; return 0; }', expect: 'refused', reason: REASON.syntax },
    { id: 'refused: break outside a loop', source: 'fn main(input) { break; }', expect: 'refused', reason: REASON.syntax },
    { id: 'refused: a fraction', source: 'fn main(input) { return 1.5; }', expect: 'refused', reason: REASON.syntax },
    { id: 'refused: a number above the range', source: 'fn main(input) { return 9007199254740992; }', expect: 'refused', reason: REASON.numberTooLarge },
    { id: 'ok: the largest and the smallest integer', source: 'fn main(input) { return [9007199254740991, -9007199254740991]; }', expect: 'ok' },
    { id: 'refused: an unknown variable', source: 'fn main(input) { return x; }', expect: 'refused', reason: REASON.unknownName },
    { id: 'refused: an unknown function', source: 'fn main(input) { return f(1); }', expect: 'refused', reason: REASON.unknownName },
    { id: 'refused: a name defined twice', source: 'fn main(input) { let a = 1; let a = 2; return a; }', expect: 'refused', reason: REASON.nameTaken },
    { id: 'refused: a variable named like a function', source: 'fn f(x) { return x; }\nfn main(input) { let f = 1; return f; }', expect: 'refused', reason: REASON.nameTaken },
    { id: 'refused: a function defined twice', source: 'fn f(x) { return x; }\nfn f(y) { return y; }\nfn main(input) { return 0; }', expect: 'refused', reason: REASON.nameTaken },
    { id: 'refused: a field twice in one record literal', source: 'fn main(input) { return {a: 1, "a": 2}; }', expect: 'refused', reason: REASON.nameTaken },
    { id: 'refused: a built-in with the wrong number of arguments', source: 'fn main(input) { return len(1, 2); }', expect: 'refused', reason: REASON.argumentCount },
    { id: 'refused: a function with the wrong number of arguments', source: 'fn f(a, b) { return a; }\nfn main(input) { return f(1); }', expect: 'refused', reason: REASON.argumentCount },
    { id: 'refused: no main', source: 'fn start(input) { return 0; }', expect: 'refused', reason: REASON.noMain },
    { id: 'refused: main with two parameters', source: 'fn main(a, b) { return 0; }', expect: 'refused', reason: REASON.noMain },
    { id: 'refused: 17 parameters', source: 'fn f(' + Array.from({ length: 17 }, (_, i) => 'p' + i).join(', ') + ') { return 0; }\nfn main(input) { return 0; }', expect: 'refused', reason: REASON.functionTooLarge },
    { id: 'refused: a function that needs more than 256 registers', source: 'fn main(input) {\n' + Array.from({ length: 257 }, (_, i) => `let v${i} = ${i};`).join('\n') + '\nreturn 0; }', expect: 'refused', reason: REASON.functionTooLarge },
    { id: 'refused: an input that is not JSON', source: ID, input: '{a: 1}', expect: 'refused', reason: REASON.inputInvalid },
    { id: 'refused: an input with a key twice', source: ID, input: '{"a": 1, "a": 2}', expect: 'refused', reason: REASON.inputInvalid },
    { id: 'refused: an input with a fraction', source: ID, input: '[1, 2.5]', expect: 'refused', reason: REASON.inputNumber },
    { id: 'refused: an input with a number above the range', source: ID, input: '9007199254740992', expect: 'refused', reason: REASON.inputNumber },
    { id: 'refused: an input nested 65 deep', source: ID, inputParts: nested(65, '[', ']'), expect: 'refused', reason: REASON.inputTooNested },
    { id: 'ok: an input nested 64 deep', source: ID, inputParts: nested(64, '[', ']'), expect: 'ok' },
    { id: 'refused: an input over the limit', source: 'fn main(input) { return len(input); }', inputParts: [['"', 1], ['x', L.input - 1], ['"', 1]], expect: 'refused', reason: REASON.inputTooLong },
    { id: 'ok: an input of exactly the limit', source: 'fn main(input) { return 0; }', inputParts: [['"', 1], ['x', L.input - 2], ['"', 1]], expect: 'ok' },
    { id: 'refused: fuel above the limit', source: ID, budget: { fuel: L.fuel + 1 }, expect: 'refused', reason: REASON.budget },
    { id: 'refused: memory above the limit', source: ID, budget: { memory: L.memory + 1 }, expect: 'refused', reason: REASON.budget },
    { id: 'refused: a budget that is not a whole number', source: ID, budget: { fuel: 1.5 }, expect: 'refused', reason: REASON.budget },
    { id: 'refused: a negative budget', source: ID, budget: { memory: -1 }, expect: 'refused', reason: REASON.budget },
    { id: 'ok: the budgets of the limits, given', source: ID, budget: { fuel: L.fuel, memory: L.memory }, expect: 'ok' },
    // every reason of a fault
    { id: 'fault: no field', source: 'fn main(input) { let r = {a: 1}; return r.b; }', expect: 'fault', reason: REASON.noField },
    { id: 'fault: no field (another name, the same digest)', source: 'fn main(input) { let r = {a: 1}; return r.c; }', expect: 'fault', reason: REASON.noField },
    { id: 'fault: an index out of range', source: 'fn main(input) { let l = [1]; l[1] = 2; return l; }', expect: 'fault', reason: REASON.indexRange },
    { id: 'fault: division by zero', source: 'fn main(input) { return 7 % 0; }', expect: 'fault', reason: REASON.divisionByZero },
    { id: 'fault: overflow of a product', source: 'fn main(input) { return 94906266 * 94906266; }', expect: 'fault', reason: REASON.overflow },
    { id: 'fault: overflow of a difference', source: 'fn main(input) { return -9007199254740991 - 1; }', expect: 'fault', reason: REASON.overflow },
    { id: 'fault: a condition that is not a boolean', source: 'fn main(input) { while 1 { } return 0; }', expect: 'fault', reason: REASON.wrongKind },
    { id: 'fault: and on an integer', source: 'fn main(input) { let b = true and 1; return b; }', expect: 'fault', reason: REASON.wrongKind },
    { id: 'fault: == on lists', source: 'fn main(input) { return [1] == [1]; }', expect: 'fault', reason: REASON.wrongKind },
    { id: 'fault: < on strings', source: 'fn main(input) { return "a" < "b"; }', expect: 'fault', reason: REASON.wrongKind },
    { id: 'fault: a range of strings', source: 'fn main(input) { for i in range(0, "9") { } return 0; }', expect: 'fault', reason: REASON.wrongKind },
    { id: 'fault: one name over a record', source: 'fn main(input) { for x in {a: 1} { } return 0; }', expect: 'fault', reason: REASON.wrongKind },
    { id: 'fault: two names over a list', source: 'fn main(input) { for k, v in [1] { } return 0; }', expect: 'fault', reason: REASON.wrongKind },
    { id: 'fault: list(n, v) of a list', source: 'fn main(input) { return list(2, []); }', expect: 'fault', reason: REASON.badArgument },
    { id: 'fault: a result nested 65 deep', source: 'fn main(input) { let v = 0; for i in range(0, 65) { v = [v]; } return v; }', expect: 'fault', reason: REASON.resultTooDeep },
    { id: 'ok: a result nested 64 deep', source: 'fn main(input) { let v = 0; for i in range(0, 64) { v = [v]; } return v; }', expect: 'ok' },
    { id: 'fault: a result one character over the limit', source: 'fn main(input) { return [input, input, 100]; }', inputParts: [['"', 1], ['x', (L.result - 10) / 2], ['"', 1]], expect: 'fault', reason: REASON.resultTooLarge },
    { id: 'ok: a result of exactly the limit', source: 'fn main(input) { return [input, input, 10]; }', inputParts: [['"', 1], ['x', (L.result - 10) / 2], ['"', 1]], expect: 'ok' },
    // too deep, out of memory
    { id: 'too deep: 201 calls inside one another', source: 'fn d(n) { if n == 0 { return 0; } return d(n - 1); }\nfn main(input) { return d(200); }', expect: 'too deep' },
    { id: 'ok: 200 calls inside one another', source: 'fn d(n) { if n == 0 { return 0; } return d(n - 1); }\nfn main(input) { return d(199); }', expect: 'ok' },
    { id: 'out of memory: list(n, v) over the budget', source: 'fn main(input) { return len(list(2000000, 0)); }', expect: 'out of memory' },
    { id: 'out of memory: the input copied in', source: ID, input: '[[],[],[],[]]', budget: { memory: 900 }, expect: 'out of memory' },
    { id: 'out of fuel: the price of the call', source: ID, budget: { fuel: 99 }, expect: 'out of fuel' },
    // the language
    { id: 'records come out in code-unit order', source: 'fn main(input) { let r = {zebra: 1, "10": 2, apple: 3, "9": 4, Zed: 5}; r.mango = 6; r["2"] = 7; let o = []; for k, v in r { push(o, k); } return {r: r, o: o, k: keys(r)}; }', expect: 'ok' },
    { id: 'the input\'s key order never shows', source: 'fn main(input) { let o = []; for k, v in input { push(o, [k, v]); } return o; }', input: '{"b": 1, "a": 2, "c": 3, "B": 4, "": 5}', expect: 'ok' },
    { id: 'lists and records are held by reference', source: 'fn add(l) { push(l, 9); }\nfn main(input) { let a = [1]; let b = a; push(b, 2); add(a); let r = {x: a}; r.x[0] = 5; return [a, b, r]; }', expect: 'ok' },
    { id: 'integer division and remainder truncate', source: 'fn main(input) { return [7 / 2, -7 / 2, 7 / -2, -7 / -2, 7 % 3, -7 % 3, 7 % -3, -7 % -3, 0 / -4, -3 % 3]; }', expect: 'ok' },
    { id: 'and / or skip the right side', source: 'fn main(input) { let l = []; let a = false and l[5] == 1; let b = true or l[5] == 1; return [a, b, not a]; }', expect: 'ok' },
    { id: 'for over a range, a list and a record', source: 'fn main(input) { let n = 0; for i in range(2, 5) { n = n + i; } for x in [10, 20] { n = n + x; } for k, v in {a: 100, b: 200} { n = n + v; } for i in range(5, 2) { n = 0; } return n; }', expect: 'ok' },
    { id: 'break and continue', source: 'fn main(input) { let o = []; for i in range(0, 10) { if i == 2 { continue; } if i == 5 { break; } push(o, i); } let j = 0; while true { j = j + 1; if j > 3 { break; } } push(o, j); return o; }', expect: 'ok' },
    { id: 'a loop over a list sees the elements, not later ones', source: 'fn main(input) { let l = [1, 2]; let n = 0; for x in l { push(l, x); l[1] = 7; n = n + x; } return [n, l]; }', expect: 'ok' },
    { id: 'a loop over a record sees its keys, values read when the turn comes', source: 'fn main(input) { let r = {a: 1, c: 3}; let o = []; for k, v in r { r.b = 2; r.c = 30; push(o, [k, v]); } return [o, r]; }', expect: 'ok' },
    { id: 'get, has, keys, len, min, max, abs', source: 'fn main(input) { let r = {a: 1}; return [get(r, "a", 0), get(r, "z", -1), has(r, "a"), has(r, "z"), keys({b: 1, a: 2}), len(r), len([1, 2, 3]), min(3, -4), max(3, -4), abs(-9007199254740991)]; }', expect: 'ok' },
    { id: 'a function that ends without return gives null', source: 'fn f(x) { if x { return 1; } }\nfn main(input) { return [f(true), f(false)]; }', expect: 'ok' },
    { id: 'a literal of 100 elements and of 70 fields', source: 'fn main(input) { let l = [' + Array.from({ length: 100 }, (_, i) => i).join(', ') + ']; let r = {' + Array.from({ length: 70 }, (_, i) => 'k' + (69 - i) + ': ' + i).join(', ') + '}; return [len(l), l[99], r.k0, r.k69, keys(r)]; }', expect: 'ok' },
    { id: 'a sum of 1,000 terms and an else-if chain of 500', source: 'fn main(input) { let x = input; let s = ' + Array.from({ length: 1000 }, (_, i) => 'x').join(' + ') + '; ' + Array.from({ length: 500 }, (_, i) => `if x == ${i} { s = s + ${i}; }`).join(' else ') + ' return s; }', input: '7', expect: 'ok' },
    { id: 'strings: escapes in and out', source: 'fn main(input) { return [input, "a\\"b\\\\c\\nd", input == "x"]; }', input: '"\\u0000\\u00e9\\ud83d\\ude00\\/\\b\\f\\n\\r\\t"', expect: 'ok' },
    { id: 'a missing input is null', source: ID, expect: 'ok' },
  ];
}

// ---------------------------------------------------------------- Era version 2: state and calls
//
// Every definition runs with budget.version 2; its store (budget.store, the content before) and the
// content after (storeAfter, written by build-vectors.mjs) are part of the vector.

export const TRADE_REACH = { write: ['goods/{input.seller}/*', 'goods/{input.buyer}/*', 'coins/{input.seller}', 'coins/{input.buyer}'] };
/** Alice has 10 wood and 50 coins, Bob 2 wood and 30 coins; Carol's keys are beside them. */
export const TRADE_STORE = { 'goods/alice/wood': '10', 'goods/bob/wood': '2', 'coins/alice': '50', 'coins/bob': '30', 'goods/carol/wood': '7', 'coins/carol': '9', 'coins/alice2': '1' };
const trade = (o) => J({ seller: 'alice', buyer: 'bob', item: 'wood', amount: 4, price: 20, ...o });

export function stateDefs(files) {
  const T = files['programs/trade.era'];
  const v2 = (budget = {}) => ({ version: 2, ...budget });
  const W = (patterns) => ({ write: patterns });
  const R = (patterns) => ({ read: patterns });
  const S = { 'a/1': '1', 'a/2': '[2,"two"]', 'a/3': '{"x":3}', 'b/1': '"b"' };
  const table = (o) => o;
  // programs for calls
  const BANK1 = 'fn main(input) { return "version 1"; }';
  const BANK2 = 'fn main(input) { let k = join(["coins/", input.who], ""); let b = read(k); if b == null { b = 0; } write(k, b + input.n); return b + input.n; }\n'
    + 'view fn balance(input) { let b = read(join(["coins/", input.who], "")); if b == null { return 0; } return b; }\n'
    + 'entry fn reset(input) { delete(join(["coins/", input.who], "")); return 0; }';
  const bank = { inForce: 2, versions: { 1: { source: BANK1 }, 2: { source: BANK2, reach: W(['coins/{input.who}']), owner: 'treasury' } } };
  const chain = (n, last) => { const t = {}; for (let i = 0; i < n; i++) t['p' + i] = { source: `fn main(input) { return call("p${i + 1}", input + 1); }` }; t['p' + n] = { source: last }; return t; };
  const deep = 'fn down(n) { if n == 0 { return call("p0", 0); } return down(n - 1); }\nfn main(input) { return down(input); }';
  const MARKET = 'fn main(input) { let fee = read("market/fees"); if fee == null { fee = 0; } write("market/fees", fee + 1); return call("trade", input); }';
  const MARKET_TRY = 'fn main(input) { let r = attempt("trade", input); write("market/last", r); return r; }';
  const SKIM = 'fn main(input) { let t = call("trade", input); write("coins/bank", 1); return t; }';
  const A = { source: 'fn main(input) { return call("b", input); }' }, B = { source: 'fn main(input) { return call("a", input); }' };
  const WHO = { who: { source: 'fn main(input) { return [signer(), caller()]; }' }, via: { source: 'fn main(input) { return [caller(), call("who", 0)]; }' } };
  const ALLOW = [{ program: 'p1', thing: 'coin', amount: 3 }, { program: 'p2', thing: 'coin', amount: 4 }, { program: 'spend', thing: 'coin', amount: 3 }];
  const takeSrc = 'fn main(input) { return [allowance("coin"), consume("coin", input), allowance("coin")]; }';
  const TAKE = { p1: { source: takeSrc }, p2: { source: takeSrc }, p3: { source: takeSrc }, spend: { source: 'fn main(input) { consume("coin", input); fail("changed my mind"); }' } };
  return [
    // ---- the delivery's proof: a trade moves goods and coins only through the keys it declared
    { id: 'trade: 4 wood for 20 coins, both sides change', sourceFile: 'programs/trade.era', input: trade(), budget: v2({ store: TRADE_STORE, reach: TRADE_REACH }), expect: 'ok' },
    { id: 'trade: the seller gives all its wood (the key is deleted)', sourceFile: 'programs/trade.era', input: trade({ amount: 10 }), budget: v2({ store: TRADE_STORE, reach: TRADE_REACH }), expect: 'ok' },
    { id: 'trade: to a buyer with no keys yet', sourceFile: 'programs/trade.era', input: trade({ seller: 'bob', buyer: 'dave', amount: 1, price: 0 }), budget: v2({ store: TRADE_STORE, reach: TRADE_REACH }), expect: 'ok' },
    { id: 'trade fails: the seller lacks the goods, the store is unchanged', sourceFile: 'programs/trade.era', input: trade({ amount: 11 }), budget: v2({ store: TRADE_STORE, reach: TRADE_REACH }), expect: 'fault', reason: REASON_V2.failed },
    { id: 'trade fails: the buyer lacks the coins after the goods were written, the store is unchanged', sourceFile: 'programs/trade.era', input: trade({ price: 31 }), budget: v2({ store: TRADE_STORE, reach: TRADE_REACH }), expect: 'fault', reason: REASON_V2.failed },
    { id: 'trade fails: one party on both sides', sourceFile: 'programs/trade.era', input: trade({ buyer: 'alice' }), budget: v2({ store: TRADE_STORE, reach: TRADE_REACH }), expect: 'fault', reason: REASON_V2.failed },
    { id: 'trade with a reach that lacks the buyer\'s coins: a write outside reach is a fault, nothing kept', sourceFile: 'programs/trade.era', input: trade(), budget: v2({ store: TRADE_STORE, reach: W(['goods/{input.seller}/*', 'goods/{input.buyer}/*', 'coins/{input.seller}']) }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'trade with no declared reach: the first read is a fault', sourceFile: 'programs/trade.era', input: trade(), budget: v2({ store: TRADE_STORE }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'trade named "alice2" as coins/{input.seller} reaches coins/alice2 only, never coins/alice', source: 'fn main(input) { return [read("coins/alice2"), read("coins/alice")]; }', input: J({ seller: 'alice2' }), budget: v2({ store: TRADE_STORE, reach: R(['coins/{input.seller}']) }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'a market calls trade: the trade acts within its own reach', source: MARKET, input: trade(), budget: v2({ store: TRADE_STORE, reach: W(['goods/*', 'coins/*', 'market/*']), programs: table({ trade: { source: T, reach: TRADE_REACH } }), name: 'market' }), expect: 'ok' },
    { id: 'a market that may write only goods calls trade: trade writes the coins within its own reach (a call neither narrows nor widens it)', source: MARKET, input: trade(), budget: v2({ store: TRADE_STORE, reach: W(['goods/*', 'market/*']), programs: table({ trade: { source: T, reach: TRADE_REACH } }) }), expect: 'ok' },
    { id: 'a market that may write nothing calls trade: trade acts within its own reach', source: 'fn main(input) { return call("trade", input); }', input: trade(), budget: v2({ store: TRADE_STORE, programs: table({ trade: { source: T, reach: TRADE_REACH } }) }), expect: 'ok' },
    { id: 'a program that may write all coins gains nothing by calling trade: trade still cannot touch carol', source: 'fn main(input) { return call("trade", input); }', input: trade({ buyer: 'carol', price: 10 }), budget: v2({ store: TRADE_STORE, reach: W(['*']), programs: table({ trade: { source: T, reach: { write: ['goods/{input.seller}/*', 'goods/{input.buyer}/*', 'coins/{input.seller}'] } } }) }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'a skimming caller writes a key it did not declare after a good trade: fault, nothing kept', source: SKIM, input: trade(), budget: v2({ store: TRADE_STORE, reach: W(['goods/*', 'coins/alice', 'coins/bob']), programs: table({ trade: { source: T, reach: TRADE_REACH } }) }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'attempt(trade) that fails: the market continues, the trade\'s writes are discarded, the market\'s kept', source: MARKET_TRY, input: trade({ price: 31 }), budget: v2({ store: TRADE_STORE, reach: W(['goods/*', 'coins/*', 'market/*']), programs: table({ trade: { source: T, reach: TRADE_REACH } }) }), expect: 'ok' },
    { id: 'attempt(trade) that succeeds: {ok: true, value}', source: MARKET_TRY, input: trade(), budget: v2({ store: TRADE_STORE, reach: W(['goods/*', 'coins/*', 'market/*']), programs: table({ trade: { source: T, reach: TRADE_REACH } }) }), expect: 'ok' },
    { id: 'call(trade) that fails ends the whole run with its fault: the market\'s fee is not kept', source: MARKET, input: trade({ amount: 99 }), budget: v2({ store: TRADE_STORE, reach: W(['goods/*', 'coins/*', 'market/*']), programs: table({ trade: { source: T, reach: TRADE_REACH } }) }), expect: 'fault', reason: REASON_V2.failed },

    // ---- the store
    { id: 'store: a key that is not there reads null', source: 'fn main(input) { return [read("a/9"), read("a/1")]; }', budget: v2({ store: S, reach: R(['a/*']) }), expect: 'ok' },
    { id: 'store: a write is seen by later reads of the same run, and kept', source: 'fn main(input) { write("a/1", read("a/1") + 1); write("a/4", {z: 1, a: [true, null, "é"]}); return [read("a/1"), read("a/4")]; }', budget: v2({ store: S, reach: W(['a/*']) }), expect: 'ok' },
    { id: 'store: values are kept in their canonical bytes (keys sorted, ASCII)', source: 'fn main(input) { write("a/1", input); return 0; }', input: '{"b": [1, 2], "a": "é\\u0001\\"", "c": {}}', budget: v2({ store: S, reach: W(['a/*']) }), expect: 'ok' },
    { id: 'store: a value given with spaces is read as the same value', source: 'fn main(input) { return read("a/1"); }', budget: v2({ store: { 'a/1': ' { "b" : [ 1 , 2 ] , "a" : null } ' }, reach: R(['a/*']) }), expect: 'ok' },
    { id: 'store: delete removes a key; deleting a key that is not there is written too', source: 'fn main(input) { delete("a/2"); delete("a/9"); return [read("a/2"), read("a/1")]; }', budget: v2({ store: S, reach: W(['a/*']) }), expect: 'ok' },
    { id: 'store: write, delete, write again: the last stays', source: 'fn main(input) { write("a/5", 1); delete("a/5"); write("a/5", 2); delete("a/1"); write("a/1", 3); return 0; }', budget: v2({ store: S, reach: W(['a/*']) }), expect: 'ok' },
    { id: 'store: scan with the run\'s writes and deletes', source: 'fn main(input) { let before = scan("a/", null, 100); write("a/0", 0); delete("a/2"); write("a/22", 1); return [before, scan("a/", null, 100), scan("", null, 100)]; }', budget: v2({ store: S, reach: W(['*']) }), expect: 'ok' },
    { id: 'store: scan pages: after a key, at most n', source: 'fn main(input) { let out = []; let after = null; while true { let page = scan("k/", after, 3); if len(page) == 0 { break; } push(out, page); after = page[len(page) - 1]; } return [out, scan("k/", "k/05", 2), scan("k/", "a", 1), scan("k/", "z", 5), scan("k/", null, 0)]; }', budget: v2({ store: Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['k/' + String(i).padStart(2, '0'), String(i)])), reach: R(['k/*']) }), expect: 'ok' },
    { id: 'store: scan of a prefix wider than the reach is a fault', source: 'fn main(input) { return scan("a", null, 10); }', budget: v2({ store: S, reach: R(['a/*']) }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'store: scan of an exact key\'s prefix is a fault (an exact key reaches one key)', source: 'fn main(input) { return scan("a/1", null, 10); }', budget: v2({ store: S, reach: R(['a/1']) }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'store: scan with n below 0 is a fault', source: 'fn main(input) { return scan("a/", null, -1); }', budget: v2({ store: S, reach: R(['a/*']) }), expect: 'fault', reason: REASON.badArgument },
    { id: 'store: a key of 1,025 characters is a fault', source: 'fn main(input) { return read(input); }', input: J('a/' + rep('k', 1023)), budget: v2({ store: S, reach: R(['a/*']) }), expect: 'fault', reason: REASON.badArgument },
    { id: 'store: a key of 1,024 characters', source: 'fn main(input) { write(input, 1); return read(input); }', input: J('a/' + rep('k', 1022)), budget: v2({ store: S, reach: W(['a/*']) }), expect: 'ok' },
    { id: 'store: a key that is not a string is a fault', source: 'fn main(input) { return read(1); }', budget: v2({ store: S, reach: R(['*']) }), expect: 'fault', reason: REASON.wrongKind },
    { id: 'store: write of null is a fault (the store keeps no null)', source: 'fn main(input) { write("a/1", null); return 0; }', budget: v2({ store: S, reach: W(['a/*']) }), expect: 'fault', reason: REASON.badArgument },
    { id: 'store: a value of 65,537 characters is a fault', source: 'fn main(input) { write("a/1", input); return 0; }', input: J(rep('v', 65535)), budget: v2({ store: S, reach: W(['a/*']) }), expect: 'fault', reason: REASON.resultTooLarge },
    { id: 'store: a value of 65,536 characters', source: 'fn main(input) { write("a/1", input); return len(read("a/1")); }', input: J(rep('v', 65534)), budget: v2({ store: S, reach: W(['a/*']) }), expect: 'ok' },
    { id: 'store: a value nested 65 deep is a fault', source: 'fn main(input) { let v = 0; for i in range(0, 65) { v = [v]; } write("a/1", v); return 0; }', budget: v2({ store: S, reach: W(['a/*']) }), expect: 'fault', reason: REASON.resultTooDeep },
    { id: 'store: a value in the store that is not an Era value is a fault', source: 'fn main(input) { return read("a/1"); }', budget: v2({ store: { 'a/1': '{"x": 1.5}' }, reach: R(['a/*']) }), expect: 'fault', reason: REASON_V2.storeValue },
    { id: 'all or nothing: writes, then a fault: the store is unchanged', source: 'fn main(input) { write("a/1", 100); delete("a/2"); write("a/9", 9); let l = [1]; return l[5]; }', budget: v2({ store: S, reach: W(['a/*']) }), expect: 'fault', reason: REASON.indexRange },
    { id: 'all or nothing: writes, then out of fuel: the store is unchanged', source: 'fn main(input) { write("a/1", 100); delete("a/2"); while true { } return 0; }', budget: v2({ store: S, reach: W(['a/*']), fuel: 5000 }), expect: 'out of fuel' },
    { id: 'all or nothing: writes, then out of memory: the store is unchanged', source: 'fn main(input) { write("a/1", 100); let l = []; while true { push(l, {}); } return 0; }', budget: v2({ store: S, reach: W(['a/*']), memory: 100000 }), expect: 'out of memory' },
    { id: 'all or nothing: writes, then a result too large: the store is unchanged', source: 'fn main(input) { write("a/1", 100); return [input, input, input]; }', inputParts: [['"', 1], ['x', 400000], ['"', 1]], budget: v2({ store: S, reach: W(['a/*']) }), expect: 'fault', reason: REASON.resultTooLarge },
    { id: 'all or nothing: writes, then fail(): the store is unchanged', source: 'fn main(input) { write("a/1", 100); fail("changed my mind"); }', budget: v2({ store: S, reach: W(['a/*']) }), expect: 'fault', reason: REASON_V2.failed },
    { id: 'fail needs a string', source: 'fn main(input) { fail(1); }', budget: v2(), expect: 'fault', reason: REASON.wrongKind },

    // ---- declared reach
    { id: 'reach: a read outside it is a fault', source: 'fn main(input) { return read("b/1"); }', budget: v2({ store: S, reach: R(['a/*']) }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'reach: a write where only reading is declared is a fault', source: 'fn main(input) { write("a/1", 2); return 0; }', budget: v2({ store: S, reach: R(['a/*']) }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'reach: a delete outside it is a fault', source: 'fn main(input) { delete("b/1"); return 0; }', budget: v2({ store: S, reach: W(['a/*']) }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'reach: what may be written may be read', source: 'fn main(input) { return read("a/3"); }', budget: v2({ store: S, reach: W(['a/3']) }), expect: 'ok' },
    { id: 'reach: p/o/{owner}/* reaches the keys under p/o/olga/, not p/o/olga itself', source: 'fn main(input) { write("p/o/olga", 2); write("p/i/ivan", 3); return read("p/x"); }', input: J({ who: 'ivan' }), budget: v2({ store: { 'p/x': '0' }, reach: { read: ['p/x'], write: ['p/o/{owner}/*', 'p/i/{input.who}'] }, owner: 'olga' }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'reach: {owner} and {input.NAME} filled', source: 'fn main(input) { write("p/o/olga/x", 2); write("p/i/ivan", 3); return read("p/x"); }', input: J({ who: 'ivan' }), budget: v2({ store: { 'p/x': '0' }, reach: { read: ['p/x'], write: ['p/o/{owner}/*', 'p/i/{input.who}'] }, owner: 'olga' }), expect: 'ok' },
    { id: 'reach: refused, {caller} is not a placeholder (reach does not follow who calls)', source: 'fn main(input) { return 0; }', budget: v2({ reach: W(['p/c/{caller}']), caller: 'carol' }), expect: 'refused', reason: REASON_V2.reachInvalid },
    { id: 'reach: a party of 1,020 characters fills p/i/{input.who} to a key of 1,024, charged by its characters', source: 'fn main(input) { write(join(["p/i/", input.who], ""), 1); return 0; }', input: J({ who: 'w'.repeat(1020) }), budget: v2({ reach: W(['p/i/{input.who}', 'q/{input.who}/*']) }), expect: 'ok' },
    { id: 'reach: a party of 1,021 characters makes p/i/{input.who} longer than a key: left out, filling costs nothing', source: 'fn main(input) { return read("x"); }', input: J({ who: 'w'.repeat(1021) }), budget: v2({ reach: { read: ['x'], write: ['p/i/{input.who}', 'q/{input.who}/*'] } }), expect: 'ok' },
    { id: 'reach: a party of 1,048,568 characters in 64 patterns is never filled', source: 'fn main(input) { return 0; }', inputParts: [['{"a":"', 1], ['w', 1048568], ['"}', 1]], budget: v2({ reach: (() => { const read = [], write = []; for (let i = 0; i < 32; i++) { read[i] = '{input.a}/r' + i + '/*'; write[i] = '{input.a}/w' + i + '/*'; } return { read, write }; })() }), expect: 'ok' },
    { id: 'reach: an owner longer than a key leaves its patterns out', source: 'fn main(input) { write("p/c/x", 1); return 0; }', budget: v2({ reach: W(['p/c/*', '{owner}/*', 'q/{owner}']), owner: 'o'.repeat(1025) }), expect: 'ok' },
    { id: 'reach: a party with a / in it leaves the pattern out', source: 'fn main(input) { write("p/i/a/b", 1); return 0; }', input: J({ who: 'a/b' }), budget: v2({ reach: W(['p/i/{input.who}']) }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'reach: an input field that is not a string leaves the pattern out', source: 'fn main(input) { write("p/i/7", 1); return 0; }', input: J({ who: 7 }), budget: v2({ reach: W(['p/i/{input.who}']) }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'reach: no owner given leaves {owner} out', source: 'fn main(input) { write("p/o/", 1); return 0; }', budget: v2({ reach: W(['p/o/{owner}']) }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'reach: refused, a * inside a pattern', source: 'fn main(input) { return 0; }', budget: v2({ reach: R(['a/*/b']) }), expect: 'refused', reason: REASON_V2.reachInvalid },
    { id: 'reach: refused, a placeholder followed directly by *', source: 'fn main(input) { return 0; }', budget: v2({ reach: W(['goods/{input.seller}*']) }), expect: 'refused', reason: REASON_V2.reachInvalid },
    // a placeholder is a whole segment of the key (delivery 3's fix of version 2: these were accepted before)
    { id: 'reach: refused, {caller}_* (a placeholder not followed by the end or a /)', source: 'fn main(input) { return 0; }', budget: v2({ reach: W(['{caller}_*']), caller: 'al' }), expect: 'refused', reason: REASON_V2.reachInvalid },
    { id: 'reach: refused, two placeholders side by side', source: 'fn main(input) { return 0; }', input: J({ a: 'a', b: 'bc' }), budget: v2({ reach: W(['k/{input.a}{input.b}']) }), expect: 'refused', reason: REASON_V2.reachInvalid },
    { id: 'reach: refused, a placeholder after other characters of its segment', source: 'fn main(input) { return 0; }', budget: v2({ reach: R(['coins-{owner}']), owner: 'olga' }), expect: 'refused', reason: REASON_V2.reachInvalid },
    { id: 'reach: a placeholder between two / and at the end of a key', source: 'fn main(input) { write("p/olga/x", 1); write("q/carol", 2); return 0; }', input: J({ c: 'carol' }), budget: v2({ reach: W(['p/{owner}/x', 'q/{input.c}']), owner: 'olga' }), expect: 'ok' },
    { id: 'reach: refused, a placeholder the box does not have', source: 'fn main(input) { return 0; }', budget: v2({ reach: W(['x/{block}']) }), expect: 'refused', reason: REASON_V2.reachInvalid },
    { id: 'reach: refused, a field other than read and write', source: 'fn main(input) { return 0; }', budget: v2({ reach: { read: [], call: ['x'] } }), expect: 'refused', reason: REASON_V2.reachInvalid },
    { id: 'reach: refused, 33 patterns in one list', source: 'fn main(input) { return 0; }', budget: v2({ reach: R(Array.from({ length: 33 }, (_, i) => 'k' + i)) }), expect: 'refused', reason: REASON_V2.reachInvalid },
    { id: 'reach: 32 patterns in each list, repeats counted once', source: 'fn main(input) { return [read("r31"), read("w0/x")]; }', budget: v2({ store: { r31: '1', 'w0/x': '2' }, reach: { read: Array.from({ length: 32 }, (_, i) => 'r' + (i % 16 + 16)), write: Array.from({ length: 32 }, (_, i) => 'w' + i + '/*') } }), expect: 'ok' },

    // ---- calls between programs
    { id: 'call: the version in force, a fixed version, and another entry', source: 'fn main(input) { let a = call("bank", {who: "ann", n: 5}); let b = call("bank@1", 0); let c = call("bank:balance", {who: "ann"}); let d = call("bank@2:balance", {who: "zed"}); return [a, b, c, d]; }', budget: v2({ store: { 'coins/ann': '10' }, reach: W(['coins/*']), programs: { bank } }), expect: 'ok' },
    { id: 'call: an entry beside main that writes', source: 'fn main(input) { return call("bank:reset", {who: "ann"}); }', budget: v2({ store: { 'coins/ann': '10' }, reach: W(['coins/*']), programs: { bank } }), expect: 'ok' },
    { id: 'call: a name that does not resolve is a fault', source: 'fn main(input) { return call("nobody", 0); }', budget: v2({ programs: { bank } }), expect: 'fault', reason: REASON_V2.noProgram },
    { id: 'call: with no table of programs, a fault', source: 'fn main(input) { return call("bank", 0); }', budget: v2(), expect: 'fault', reason: REASON_V2.noProgram },
    { id: 'call: a version that does not exist is a fault', source: 'fn main(input) { return call("bank@3", 0); }', budget: v2({ programs: { bank } }), expect: 'fault', reason: REASON_V2.noProgram },
    { id: 'call: an entry that does not exist is a fault', source: 'fn main(input) { return call("bank:steal", 0); }', budget: v2({ programs: { bank } }), expect: 'fault', reason: REASON_V2.noProgram },
    { id: 'call: a function that is not an entry cannot be called', source: 'fn main(input) { return call("lib:helper", 0); }', budget: v2({ programs: { lib: { source: 'fn helper(x) { return 1; }\nfn main(input) { return 0; }' } } }), expect: 'fault', reason: REASON_V2.noProgram },
    { id: 'call: names that are not names are a fault', source: 'fn main(input) { let r = []; for n in ["", "bank@", "bank@0", "bank@01", "bank:", "bank:1x", "ba nk", "bank@2:balance:x"] { push(r, attempt(n, 0)); } return r; }', budget: v2({ programs: { bank } }), expect: 'ok' },
    { id: 'call: a callee whose source does not compile is a fault', source: 'fn main(input) { return call("broken", 0); }', budget: v2({ programs: { broken: { source: 'fn main(input) { return ; ; }' } } }), expect: 'fault', reason: REASON_V2.noProgram },
    { id: 'call: a callee whose reach is not valid is a fault', source: 'fn main(input) { return call("odd", 0); }', budget: v2({ programs: { odd: { source: 'fn main(input) { return 0; }', reach: R(['a*b']) } } }), expect: 'fault', reason: REASON_V2.noProgram },
    { id: 'call: a program of Era version 1 in the table', source: 'fn main(input) { return call("old", [3, 4]); }', budget: v2({ programs: { old: { source: 'fn read(x) { return x[0] * x[1]; }\nfn main(input) { return read(input); }', era: 1 } } }), expect: 'ok' },
    { id: 'call: the input and the result are copies', source: 'fn main(input) { let l = [1, 2]; let r = call("mut", l); push(r, 9); return [l, r]; }', budget: v2({ programs: { mut: { source: 'fn main(input) { push(input, 3); input[0] = 0; return input; }' } } }), expect: 'ok' },
    { id: 'attempt: a name that does not resolve gives {ok: false} and the run goes on', source: 'fn main(input) { write("a/1", 5); let r = attempt("nobody", 0); return r; }', budget: v2({ store: S, reach: W(['a/*']) }), expect: 'ok' },
    { id: 'attempt: a callee\'s fault deep inside nested calls is given back; all their writes discarded', source: 'fn main(input) { write("a/0", 1); let r = attempt("x", 0); write("a/after", r); return r; }', budget: v2({ store: S, reach: W(['a/*']), programs: { x: { source: 'fn main(input) { write("a/x", 1); return call("y", 0); }', reach: W(['a/*']) }, y: { source: 'fn main(input) { write("a/y", 2); let n = 1 / 0; return n; }', reach: W(['a/*']) } } }), expect: 'ok' },
    { id: 'attempt inside attempt: the inner failure is given to the inner caller only', source: 'fn main(input) { return attempt("x", 0); }', budget: v2({ store: S, reach: W(['a/*']), programs: { x: { source: 'fn main(input) { write("a/x", 1); let r = attempt("y", 0); write("a/r", r); return r; }', reach: W(['a/*']) }, y: { source: 'fn main(input) { write("a/y", 2); fail("no"); }', reach: W(['a/*']) } } }), expect: 'ok' },
    { id: 'call: recursion between programs is a fault (a program already running cannot be called)', source: 'fn main(input) { return call("b", 0); }', budget: v2({ name: 'a', programs: { a: A, b: B } }), expect: 'fault', reason: REASON_V2.reentry },
    { id: 'attempt: recursion between programs gives {ok: false, reason: 212}', source: 'fn main(input) { return attempt("b", 0); }', budget: v2({ name: 'a', programs: { a: A, b: B } }), expect: 'ok' },
    { id: 'call: a program called twice in a row is not a re-entry', source: 'fn main(input) { return [call("bank@1", 0), call("bank@1", 0)]; }', budget: v2({ programs: { bank } }), expect: 'ok' },
    { id: 'fuel passes through calls: a callee that loops for ever ends the run out of fuel at the budget', source: 'fn main(input) { return call("spin", 0); }', budget: v2({ fuel: 100000, programs: { spin: { source: 'fn main(input) { let n = 0; while true { n = n + 1; } return n; }' } } }), expect: 'out of fuel' },
    { id: 'fuel passes through calls: under attempt too (out of fuel is never given back)', source: 'fn main(input) { let r = attempt("spin", 0); return r; }', budget: v2({ fuel: 200000, programs: { spin: { source: 'fn main(input) { while true { } return 0; }' } } }), expect: 'out of fuel' },
    { id: 'memory passes through calls: a callee that makes memory ends the run out of memory, under attempt too', source: 'fn main(input) { return attempt("hog", 0); }', budget: v2({ memory: 200000, programs: { hog: { source: 'fn main(input) { let l = []; while true { push(l, {}); } return 0; }' } } }), expect: 'out of memory' },
    { id: 'depth passes through calls: 200 calls between programs inside one another end ok', source: 'fn main(input) { return call("p0", 0); }', budget: v2({ programs: chain(199, 'fn main(input) { return input; }') }), expect: 'ok' },
    { id: 'depth passes through calls: 201 calls between programs inside one another end too deep', source: 'fn main(input) { return call("p0", 0); }', budget: v2({ programs: chain(200, 'fn main(input) { return input; }') }), expect: 'too deep' },
    { id: 'depth passes through calls: 150 calls inside main, then 51 programs, too deep', source: deep, input: '150', budget: v2({ programs: chain(50, 'fn main(input) { return input; }') }), expect: 'too deep' },
    { id: 'depth passes through calls: under attempt too (too deep is never given back)', source: 'fn main(input) { return attempt("p0", 0); }', budget: v2({ programs: chain(200, 'fn main(input) { return input; }') }), expect: 'too deep' },

    // ---- entries
    { id: 'entries: the host runs a reading entry', source: 'view fn view(state) { return {coins: read(join(["coins/", state.who], "")), drawn: "a coin"}; }\nfn main(input) { return 0; }', input: J({ who: 'ann' }), budget: v2({ entry: 'view', store: { 'coins/ann': '7' }, reach: W(['coins/*']) }), expect: 'ok' },
    { id: 'entries: the host runs another writing entry', source: 'entry fn deposit(input) { write("a/1", input); return 1; }\nfn main(input) { return 0; }', input: '5', budget: v2({ entry: 'deposit', store: S, reach: W(['a/*']) }), expect: 'ok' },
    { id: 'entries: a reading entry that writes is refused', source: 'view fn view(state) { write("a/1", 1); return 0; }\nfn main(input) { return 0; }', budget: v2({ entry: 'view' }), expect: 'refused', reason: REASON_V2.viewWrites },
    { id: 'entries: a reading entry that reaches delete through a function is refused', source: 'fn tidy(k) { delete(k); }\nfn step(k) { tidy(k); }\nview fn view(state) { step("a/1"); return 0; }\nfn main(input) { return 0; }', budget: v2(), expect: 'refused', reason: REASON_V2.viewWrites },
    { id: 'entries: main may be a reading entry', source: 'view fn main(input) { return read("a/1"); }', budget: v2({ store: S, reach: W(['a/*']) }), expect: 'ok' },
    { id: 'entries: a reading entry may call another program\'s reading entry', source: 'view fn view(state) { return call("bank:balance", {who: "ann"}); }\nfn main(input) { return 0; }', budget: v2({ entry: 'view', store: { 'coins/ann': '10' }, reach: W(['coins/*']), programs: { bank } }), expect: 'ok' },
    { id: 'entries: a reading entry calling a writing entry is a fault', source: 'view fn view(state) { return call("bank", {who: "ann", n: 1}); }\nfn main(input) { return 0; }', budget: v2({ entry: 'view', store: { 'coins/ann': '10' }, reach: W(['coins/*']), programs: { bank } }), expect: 'fault', reason: REASON_V2.readOnly },
    { id: 'entries: the host asks for an entry the program does not have', source: 'fn helper(x) { return x; }\nfn main(input) { return 0; }', budget: v2({ entry: 'helper' }), expect: 'refused', reason: REASON_V2.noEntry },
    { id: 'entries: an entry beside main takes exactly one parameter', source: 'entry fn two(a, b) { return 0; }\nfn main(input) { return 0; }', budget: v2(), expect: 'refused', reason: REASON_V2.entryShape },
    { id: 'entries: in version 1, entry and view do not mark entries', source: 'view fn view(state) { return 0; }\nfn main(input) { return 0; }', expect: 'refused', reason: REASON.syntax },
    { id: 'version 1 keeps its names: fn read compiles', source: 'fn read(x) { return x; }\nfn main(input) { return read(1); }', expect: 'ok' },
    { id: 'version 2: read is a built-in, fn read is refused', source: 'fn read(x) { return x; }\nfn main(input) { return read(1); }', budget: v2(), expect: 'refused', reason: REASON.nameTaken },
    // asked version 3 until Era version 3 existed (delivery chain-box-paths): the same ending, fuel and digest for a version the box still does not have
    { id: 'version 2: a language version the box does not have is refused', source: 'fn main(input) { return 0; }', budget: { version: 99 }, expect: 'refused', reason: REASON_V2.versionUnknown },
    { id: 'version 2: the same program and input as version 1, its own digest', source: 'fn main(input) { return [1, {b: 2, a: 3}]; }', budget: v2(), expect: 'ok' },

    // ---- who a program is dealing with, and the signer's allowances (delivery 3: the maintainer's decision)
    { id: 'signer() and caller(): the signer at every depth; a callee\'s caller is the calling program\'s name', source: 'fn main(input) { return [signer(), caller(), call("who", 0), call("via", 0)]; }', budget: v2({ signer: 'ann', name: 'top', programs: WHO }), expect: 'ok' },
    { id: 'caller() of the outermost program: the host\'s caller when given', source: 'fn main(input) { return [signer(), caller()]; }', budget: v2({ signer: 'ann', caller: 'gate' }), expect: 'ok' },
    { id: 'signer() and caller() with no signer given: null', source: 'fn main(input) { return [signer(), caller()]; }', budget: v2(), expect: 'ok' },
    { id: 'allowances: two programs given allowances of the same thing each consume their own', source: 'fn main(input) { return [call("p1", 3), call("p2", 4), allowance("coin")]; }', budget: v2({ name: 'top', allowances: ALLOW, programs: TAKE }), expect: 'ok' },
    { id: 'allowances: consume of more than is left is a fault (215), nothing kept', source: 'fn main(input) { write("k", 1); return call("p1", 4); }', budget: v2({ name: 'top', reach: W(['k']), allowances: ALLOW, programs: TAKE }), expect: 'fault', reason: REASON_V2.beyondAllowance },
    { id: 'allowances: consumed once: the second consume finds what is left', source: 'fn main(input) { return [call("p1", 2), call("p1", 1), attempt("p1", 1)]; }', budget: v2({ name: 'top', allowances: ALLOW, programs: TAKE }), expect: 'ok' },
    { id: 'allowances: a program with none consumes nothing', source: 'fn main(input) { return [allowance("coin"), attempt("p3", 1), consume("coin", 0)]; }', budget: v2({ name: 'top', allowances: ALLOW, programs: TAKE }), expect: 'ok' },
    { id: 'allowances: a call that consumed and failed under attempt gives it back', source: 'fn main(input) { let r = attempt("spend", 3); let s = attempt("spend", 3); return [r, s, call("p1", 3)]; }', budget: v2({ name: 'top', allowances: ALLOW, programs: TAKE }), expect: 'ok' },
    { id: 'allowances: a reading entry that consumes is refused', source: 'view fn main(input) { return consume("coin", 1); }', budget: v2({ name: 'p1', allowances: ALLOW }), expect: 'refused', reason: REASON_V2.viewWrites },
    { id: 'allowances: a reading entry reads its allowance', source: 'view fn main(input) { return allowance("coin"); }', budget: v2({ name: 'p2', allowances: ALLOW }), expect: 'ok' },
    { id: 'allowances: a negative amount is a fault', source: 'fn main(input) { return consume("coin", -1); }', budget: v2({ name: 'p1', allowances: ALLOW }), expect: 'fault', reason: REASON.badArgument },
    { id: 'allowances: refused when not of their shape (an amount twice for one program and thing)', source: 'fn main(input) { return 0; }', budget: v2({ allowances: [...ALLOW, ALLOW[0]] }), expect: 'refused', reason: REASON_V2.contextInvalid },

    // ---- text and sort
    { id: 'text: len, join, slice, compare', source: 'fn main(input) { let s = "héllo"; return [len(s), len(""), join(["a", 1, "b", -20], "/"), join([], ","), join(["x"], ","), slice(s, 1, 3), slice(s, 0, 0), slice(s, 5, 5), compare("b", "ab"), compare("ab", "ab"), compare("Z", "a"), compare("é", "z"), compare(2, 10), compare("10", "9")]; }', budget: v2(), expect: 'ok' },
    { id: 'text: compare is by UTF-16 code unit', source: 'fn main(input) { let r = []; for a in input { let row = []; for b in input { push(row, compare(a, b)); } push(r, row); } return r; }', input: J(['', 'a', 'B', '\u{1F600}', '￿', 'ab', 'é']), budget: v2(), expect: 'ok' },
    { id: 'text: slice out of range is a fault', source: 'fn main(input) { return slice("abc", 2, 4); }', budget: v2(), expect: 'fault', reason: REASON.indexRange },
    { id: 'text: slice with from after to is a fault', source: 'fn main(input) { return slice("abc", 2, 1); }', budget: v2(), expect: 'fault', reason: REASON.indexRange },
    { id: 'text: join of a list holding a list is a fault', source: 'fn main(input) { return join(["a", []], ""); }', budget: v2(), expect: 'fault', reason: REASON.wrongKind },
    { id: 'text: join that would pass 1,048,576 characters is a fault', source: 'fn main(input) { let l = list(17, input); return len(join(l, "")); }', inputParts: [['"', 1], ['x', 65536], ['"', 1]], budget: v2(), expect: 'fault', reason: REASON.resultTooLarge },
    { id: 'text: join of exactly 1,048,576 characters', source: 'fn main(input) { let l = list(16, input); return len(join(l, "")); }', inputParts: [['"', 1], ['x', 65536], ['"', 1]], budget: v2(), expect: 'ok' },
    { id: 'text: compare of a string and an integer is a fault', source: 'fn main(input) { return compare("1", 1); }', budget: v2(), expect: 'fault', reason: REASON.wrongKind },
    { id: 'text: len of an integer is a fault', source: 'fn main(input) { return len(5); }', budget: v2(), expect: 'fault', reason: REASON.wrongKind },
    { id: 'sort: integers and strings, a new list', source: 'fn main(input) { let l = [5, -3, 9007199254740991, 0, -9007199254740991, 5]; let s = sort(l); return [s, l, sort(input), sort([]), sort(["b"])]; }', input: J(['b', 'a', 'B', '10', '9', '', 'é', '\u{1F600}', '￿', 'ab', 'a']), budget: v2(), expect: 'ok' },
    { id: 'sort: integers and strings together is a fault', source: 'fn main(input) { return sort([1, "1"]); }', budget: v2(), expect: 'fault', reason: REASON.wrongKind },
    { id: 'sort: a list of lists is a fault', source: 'fn main(input) { return sort([[1], [0]]); }', budget: v2(), expect: 'fault', reason: REASON.wrongKind },
    { id: 'sort: 10,000 integers', source: 'fn main(input) { let l = []; let x = 7; for i in range(0, 10000) { x = (x * 75 + 74) % 65537; push(l, x); } let s = sort(l); let ok = true; for i in range(1, len(s)) { if s[i - 1] > s[i] { ok = false; } } return [ok, s[0], s[9999], len(s)]; }', budget: v2(), expect: 'ok' },
  ];
}

// ---------------------------------------------------------------- Era version 3: the path search built into the box

import { gridStore } from './price-cases.js';

/** A grid of 32 x 32 cells, tiles of 16 (8 cells an integer, 5 bits a cell), as Era writes it. */
const G32 = '{key: "g/", cols: 32, rows: 32, tile: 16, per: 8, bits: 5}';
const g32 = (cell, all = false) => gridStore({ cols: 32, rows: 32, tile: 16, per: 8, bits: 5, cell, all });
/** A wall on column 16 with a gap at row 20 (value 1), a gate of walker 3 (value 5) at row 4. */
const wall = (x, z) => (x !== 16 ? 0 : z === 20 ? 0 : z === 4 ? 5 : 1);
const ringAround = (cx, cz) => (x, z) => (Math.max(Math.abs(x - cx), Math.abs(z - cz)) === 2 ? 1 : 0);
const v3 = (store, extra = {}) => ({ version: 3, store, reach: { read: ['g/*'] }, ...extra });
const ask = (fields) => 'fn main(input) { return path(' + G32 + ', {' + fields + '}); }';

export function pathDefs() {
  return [
    { id: 'path: an open field, the straight line holds', source: ask('from: [15, 15], to: [615, 405], unit: 20, win: [0, 0, 31, 31], max: 1000, line: true'), budget: v3({}), expect: 'ok' },
    { id: 'path: round a wall through its gap, smoothed 12 ahead', source: ask('from: [110, 210], to: [510, 210], unit: 20, win: [0, 0, 31, 31], max: 1000, line: true, smooth: 12'), budget: v3(g32(wall)), expect: 'ok' },
    { id: 'path: round a wall, not smoothed (every cell centre)', source: ask('from: [110, 210], to: [510, 210], unit: 20, win: [0, 0, 31, 31], max: 1000'), budget: v3(g32(wall)), expect: 'ok' },
    { id: 'path: through the gate its walker passes (pass [0, 5])', source: ask('from: [290, 90], to: [370, 90], unit: 20, win: [0, 0, 31, 31], max: 1000, pass: [0, 5], line: true'), budget: v3(g32(wall)), expect: 'ok' },
    { id: 'path: the same gate shut to another walker: round by the gap', source: ask('from: [290, 90], to: [370, 90], unit: 20, win: [0, 0, 31, 31], max: 1000, pass: [0, 6], line: true, smooth: 12'), budget: v3(g32(wall)), expect: 'ok' },
    { id: 'path: the goal walled off: every cell of the window expanded, the path to the nearest', source: ask('from: [30, 30], to: [500, 500], unit: 20, win: [0, 0, 31, 31], max: 2000'), budget: v3(g32(ringAround(25, 25))), expect: 'ok' },
    { id: 'path: cut at its most cells (max 10)', source: ask('from: [30, 30], to: [500, 500], unit: 20, win: [0, 0, 31, 31], max: 10'), budget: v3(g32(ringAround(25, 25))), expect: 'ok' },
    { id: 'path: cut at its own fuel (fuel 150)', source: ask('from: [30, 30], to: [500, 500], unit: 20, win: [0, 0, 31, 31], max: 2000, fuel: 150'), budget: v3(g32(ringAround(25, 25))), expect: 'ok' },
    { id: 'path: its own fuel 0, nothing paid beyond its fixed price', source: ask('from: [30, 30], to: [500, 500], unit: 20, win: [0, 0, 31, 31], max: 2000, fuel: 0, line: true'), budget: v3({}), expect: 'ok' },
    { id: 'path: the run out of fuel in the middle of a search', source: ask('from: [30, 30], to: [500, 500], unit: 20, win: [0, 0, 31, 31], max: 2000'), budget: v3(g32(ringAround(25, 25)), { fuel: 3000 }), expect: 'out of fuel' },
    { id: 'path: the run out of memory (the window)', source: ask('from: [30, 30], to: [500, 500], unit: 20, win: [0, 0, 31, 31], max: 2000'), budget: v3({}, { memory: 50000 }), expect: 'out of memory' },
    { id: 'path: a search by cost alone (weight 0), the window a part of the grid', source: ask('cost: [1000, 1414, 0], from: [30, 30], to: [610, 30], unit: 20, win: [0, 0, 31, 12], max: 2000'), budget: v3(g32(wall)), expect: 'ok' },
    { id: 'path: start and goal cells given, beside from and to', source: ask('from: [30, 30], to: [610, 610], start: [2, 2], goal: [28, 28], unit: 20, win: [0, 0, 31, 31], max: 2000, smooth: 4'), budget: v3(g32(wall)), expect: 'ok' },
    { id: 'path: the run\'s own write of a tile is what it searches', source: 'fn main(input) { write("g/40", [1, 1]); write("g/42", [1, 1]); return path(' + G32 + ', {from: [30, 410], to: [610, 410], unit: 20, win: [0, 0, 31, 31], max: 1000, line: true}); }', budget: { version: 3, reach: { write: ['g/*'] } }, expect: 'ok' },
    { id: 'path: a key a cell (tile 1, per 1, bits 1)', source: 'fn main(input) { return path({key: "c/", cols: 8, rows: 8, tile: 1, per: 1, bits: 1}, {from: [1, 1], to: [15, 1], unit: 2, win: [0, 0, 7, 7], max: 64, smooth: 8}); }', budget: { version: 3, store: gridStore({ key: 'c/', cols: 8, rows: 8, tile: 1, per: 1, bits: 1, cell: (x, z) => (x === 4 && z < 6 ? 1 : 0) }), reach: { read: ['c/*'] } }, expect: 'ok' },
    { id: 'path: a tile not of its shape is a fault (208)', source: ask('from: [30, 30], to: [610, 30], unit: 20, win: [0, 0, 31, 31], max: 100'), budget: v3({ 'g/0': '[1, 2, 3]' }), expect: 'fault', reason: REASON.badArgument },
    { id: 'path: a cell value above its bits is a fault (208)', source: ask('from: [30, 30], to: [610, 30], unit: 20, win: [0, 0, 31, 31], max: 100'), budget: v3({ 'g/0': '[1099511627776, 0]' }), expect: 'fault', reason: REASON.badArgument },
    { id: 'path: a tile outside the declared reach is a fault (209)', source: ask('from: [30, 30], to: [610, 30], unit: 20, win: [0, 0, 31, 31], max: 100'), budget: { version: 3, reach: { read: ['h/*'] } }, expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'path: a tile the host keeps for itself is a fault (216)', source: 'fn main(input) { return path({key: "~g/", cols: 8, rows: 8, tile: 8, per: 8, bits: 5}, {from: [1, 1], to: [15, 1], unit: 2, win: [0, 0, 7, 7], max: 64}); }', budget: { version: 3, reach: { read: ['*'] }, hidden: '~' }, expect: 'fault', reason: REASON_V2.hiddenKey },
    { id: 'path: the grid is a record (205)', source: 'fn main(input) { return path([1], {from: [1, 1], to: [1, 1], unit: 2, win: [0, 0, 0, 0], max: 0}); }', budget: v3({}), expect: 'fault', reason: REASON.wrongKind },
    { id: 'path: a field the question does not have (208)', source: ask('from: [30, 30], to: [610, 30], unit: 20, win: [0, 0, 31, 31], max: 100, maxx: 1'), budget: v3({}), expect: 'fault', reason: REASON.badArgument },
    { id: 'path: a window outside the grid (208)', source: ask('from: [30, 30], to: [610, 30], unit: 20, win: [0, 0, 32, 31], max: 100'), budget: v3({}), expect: 'fault', reason: REASON.badArgument },
    { id: 'path: a point outside the grid (208)', source: ask('from: [30, 30], to: [640, 30], unit: 20, win: [0, 0, 31, 31], max: 100'), budget: v3({}), expect: 'fault', reason: REASON.badArgument },
    { id: 'path: the start outside the window (208)', source: ask('from: [30, 30], to: [610, 30], unit: 20, win: [5, 0, 31, 31], max: 100'), budget: v3({}), expect: 'fault', reason: REASON.badArgument },
    { id: 'path: a tile that does not divide the columns (208)', source: 'fn main(input) { return path({key: "g/", cols: 30, rows: 8, tile: 16, per: 8, bits: 5}, {from: [1, 1], to: [1, 1], unit: 2, win: [0, 0, 0, 0], max: 0}); }', budget: v3({}), expect: 'fault', reason: REASON.badArgument },
    { id: 'path: from is a list of two integers (205)', source: ask('from: [30], to: [610, 30], unit: 20, win: [0, 0, 31, 31], max: 100'), budget: v3({}), expect: 'fault', reason: REASON.wrongKind },
    { id: 'path: version 2 has no path (106)', source: ask('from: [30, 30], to: [610, 30], unit: 20, win: [0, 0, 31, 31], max: 100'), budget: { version: 2, reach: { read: ['g/*'] } }, expect: 'refused', reason: REASON.unknownName },
    { id: 'path: version 3 keeps the programs of version 2 (the same result and fuel, its own digest)', source: 'fn main(input) { let l = [3, 1, 2]; return [sort(l), join(["a", 1], "-")]; }', budget: { version: 3 }, expect: 'ok' },
    { id: 'path: cut at its own fuel in the middle of the search (fuel 1500): the best path so far', source: ask('from: [30, 30], to: [500, 500], unit: 20, win: [0, 0, 31, 31], max: 2000, fuel: 1500, smooth: 12'), budget: v3(g32(ringAround(25, 25))), expect: 'ok' },
    { id: 'path: a program of version 3 may not name a function path (107)', source: 'fn path(a, b) { return 0; }\nfn main(input) { return path(1, 2); }', budget: { version: 3 }, expect: 'refused', reason: REASON.nameTaken },
  ];
}

// ---------------------------------------------------------------- Era version 4 (delivery chain-era-v4)
//
// fuel(): what the run has left, this instruction paid; part of the language's meaning at every point of a run, so a
// `sweep` vector runs its program on EVERY fuel budget from..to and keeps one digest of all the runs (vectors.js): any
// engine must give the interpreter's fuel inside a run, not only at its end. The decimals fcmp, fadd, fsub on their
// edges and outside their domain. The long-key price of version 4, and a program's own version's price through calls.

const D52 = 4503599627370496, DMX = 9007199254740991;
const v4 = (budget = {}) => ({ version: 4, ...budget });
const dd = (a, b) => `[${a[0]}, ${a[1]}], [${b[0]}, ${b[1]}]`;
const LONG = rep('q', 2000);
export function era4Defs() {
  const op = (name, a, b) => `fn main(input) { return ${name}(${dd(a, b)}); }`;
  const decimals = [
    ['1 + 1', 'fadd', [D52, 52], [D52, 52]], ['1 + 0.5', 'fadd', [D52, 52], [D52, 53]], ['0 + x', 'fadd', [0, 0], [D52 + 3, 40]],
    ['x + 0', 'fadd', [D52 + 3, 40], [0, 7]], ['a tie to even, one exponent', 'fadd', [D52 + 1, 52], [D52 + 2, 52]],
    ['the largest mantissas, shift 1 (a binade crossed)', 'fadd', [DMX, 52], [DMX, 53]], ['shift 53, a tie, even kept', 'fadd', [D52, 0], [D52, 53]],
    ['shift 53, a tie, odd rounded up', 'fadd', [D52 + 1, 0], [D52, 53]], ['shift 53, above the tie', 'fadd', [D52, 0], [D52 + 1, 53]],
    ['shift 54: the smaller lost', 'fadd', [D52, 0], [DMX, 54]], ['the carry into the next binade', 'fadd', [DMX, 52], [D52 + 1, 104]],
    ['1 - 1 = 0', 'fsub', [D52, 52], [D52, 52]], ['0.5 - 1 = 0 (never below)', 'fsub', [D52, 53], [D52, 52]], ['x - 0', 'fsub', [D52 + 9, 30], [0, 0]],
    ['one exponent, normalized again', 'fsub', [D52 + 1, 52], [D52, 52]], ['shift 1, normalized by every step', 'fsub', [D52, 52], [DMX, 53]],
    ['shift 53, the mantissa at its smallest', 'fsub', [D52, 0], [3 * 2 ** 51, 53]], ['shift 53, below three quarters', 'fsub', [D52, 0], [D52 + 1, 53]],
    ['shift 54, a mantissa above its smallest', 'fsub', [D52 + 1, 0], [D52, 54]], ['shift 55: the smaller lost', 'fsub', [D52 + 1, 0], [D52, 55]],
    ['a borrow across the binade, rounded', 'fsub', [D52, 10], [D52 + 12345, 70]],
    ['zero and zero', 'fcmp', [0, 0], [0, 99]], ['zero and a decimal', 'fcmp', [0, 0], [D52, -1099511627776]], ['the exponents decide', 'fcmp', [DMX, 53], [D52, 52]],
    ['the mantissas decide', 'fcmp', [D52 + 2, 52], [D52 + 1, 52]], ['equal', 'fcmp', [D52 + 2, 52], [D52 + 2, 52]],
  ];
  const callee = (source, era = 4) => ({ source, era });
  const sweep = (id, source, extra = {}, top = null) => ({ id: 'sweep: ' + id, sweep: true, top, source, budget: v4(extra) });
  return [
    // fuel()
    { id: 'version 4: fuel() is what the run has left, the instruction paid', source: 'fn main(input) { let a = fuel(); let b = fuel(); return [a, b, a - b]; }', budget: v4({ fuel: 1000 }), expect: 'ok' },
    { id: 'version 4: fuel() on the limit\'s budget', source: 'fn main(input) { return fuel(); }', budget: v4(), expect: 'ok' },
    { id: 'version 4: fuel() after the input is copied in (an input of 1,000 integers)', source: 'fn main(input) { return fuel(); }', input: J(Array.from({ length: 1000 }, (_, i) => i)), budget: v4({ fuel: 100000 }), expect: 'ok' },
    { id: 'version 4: fuel() in a callee is the caller\'s fuel, less the call', source: 'fn main(input) { let a = fuel(); let b = call("p", [1, 2, 3]); return [a, b, fuel()]; }', budget: v4({ fuel: 5000, programs: { p: callee('fn main(input) { return fuel(); }') } }), expect: 'ok' },
    { id: 'version 4: what a faulted callee spent under attempt stays spent', source: 'fn main(input) { let a = fuel(); let r = attempt("q", 0); return [a, r, fuel()]; }', budget: v4({ fuel: 5000, programs: { q: callee('fn main(input) { let s = 0; for i in range(0, 50) { s = s + i; } return s / 0; }') } }), expect: 'ok' },
    { id: 'version 4: a callee of version 4 reads fuel() under a caller of version 3', source: 'fn main(input) { return call("p", 0); }', budget: { version: 3, fuel: 5000, programs: { p: callee('fn main(input) { return [fuel(), fadd([4503599627370496, 52], [4503599627370496, 52])]; }') } }, expect: 'ok' },
    { id: 'version 4: a loop stopped by fuel(), what returning costs kept', source: 'fn main(input) { let x = 0; while fuel() > 12 { x = x + 1; } return x; }', budget: v4({ fuel: 500 }), expect: 'ok' },
    { id: 'version 3 has no fuel() (106)', source: 'fn main(input) { return fuel(); }', budget: { version: 3 }, expect: 'refused', reason: REASON.unknownName },
    { id: 'version 3 has no fadd (106)', source: op('fadd', [D52, 52], [D52, 52]), budget: { version: 3 }, expect: 'refused', reason: REASON.unknownName },
    { id: 'version 4: a function may not be named fuel (107)', source: 'fn fuel() { return 0; }\nfn main(input) { return 0; }', budget: v4(), expect: 'refused', reason: REASON.nameTaken },
    { id: 'version 4: a function may not be named fcmp (107)', source: 'fn fcmp(a, b) { return 0; }\nfn main(input) { return 0; }', budget: v4(), expect: 'refused', reason: REASON.nameTaken },
    { id: 'version 4: fuel() takes no argument (108)', source: 'fn main(input) { return fuel(1); }', budget: v4(), expect: 'refused', reason: REASON.argumentCount },
    { id: 'version 4 keeps the programs of version 3 (the same result and fuel, its own digest)', source: 'fn main(input) { let l = [3, 1, 2]; return [sort(l), join(["a", 1], "-"), has({a: 1}, "a")]; }', budget: v4(), expect: 'ok' },
    { id: 'version 4: a path search as in version 3', source: 'fn main(input) { return path({key: "g/", cols: 8, rows: 8, tile: 8, per: 8, bits: 5}, {from: [1, 1], to: [15, 9], unit: 2, win: [0, 0, 7, 7], max: 64, line: true}); }', budget: v4({ reach: { read: ['g/*'] } }), expect: 'ok' },
    // the decimals
    ...decimals.map(([what, name, a, b]) => ({ id: `version 4: ${name} ${what}`, source: op(name, a, b), budget: v4(), expect: 'ok' })),
    { id: 'version 4: fadd gives a new list (changing it changes neither argument)', source: `fn main(input) { let a = [0, 0]; let b = [${D52}, 52]; let c = fadd(a, b); c[0] = 5; let d = fsub(b, a); d[1] = 7; return [a, b, c, d]; }`, budget: v4(), expect: 'ok' },
    { id: 'version 4: a decimal that is not a list is a fault (205)', source: `fn main(input) { return fadd(1, [${D52}, 52]); }`, budget: v4(), expect: 'fault', reason: REASON.wrongKind },
    { id: 'version 4: a decimal of three integers is a fault (205)', source: `fn main(input) { return fcmp([${D52}, 52, 0], [${D52}, 52]); }`, budget: v4(), expect: 'fault', reason: REASON.wrongKind },
    { id: 'version 4: a decimal of a string is a fault (205)', source: `fn main(input) { return fsub([${D52}, "52"], [${D52}, 52]); }`, budget: v4(), expect: 'fault', reason: REASON.wrongKind },
    { id: 'version 4: a mantissa below 2^52 is a fault (208)', source: `fn main(input) { return fadd([${D52 - 1}, 52], [${D52}, 52]); }`, budget: v4(), expect: 'fault', reason: REASON.badArgument },
    { id: 'version 4: a negative mantissa is a fault (208)', source: `fn main(input) { return fcmp([-${D52}, 52], [${D52}, 52]); }`, budget: v4(), expect: 'fault', reason: REASON.badArgument },
    { id: 'version 4: an exponent beyond 2^40 is a fault (208)', source: `fn main(input) { return fsub([${D52}, 1099511627777], [${D52}, 52]); }`, budget: v4(), expect: 'fault', reason: REASON.badArgument },
    { id: 'version 4: a decimal made with no memory left (out of memory)', source: `fn main(input) { let x = []; while true { x = fadd([${D52}, 52], [${D52}, 60]); } return 0; }`, budget: v4({ memory: 20000 }), expect: 'out of memory' },
    { id: 'version 4: fadd with less fuel than its price (out of fuel)', source: `fn main(input) { let a = [${D52}, 52]; return fadd(a, a); }`, budget: v4({ fuel: 109 }), expect: 'out of fuel' },
    // the long-key price, and each program at its own version's price
    { id: 'version 4: has of a key of 2,000 characters costs more than in version 3 (version 3)', source: `fn main(input) { return has(input, "${LONG}"); }`, input: J({ [LONG]: 1 }), budget: { version: 3 }, expect: 'ok' },
    { id: 'version 4: has of a key of 2,000 characters costs more than in version 3 (version 4)', source: `fn main(input) { return has(input, "${LONG}"); }`, input: J({ [LONG]: 1 }), budget: v4(), expect: 'ok' },
    { id: 'version 4: r[k], get, an assignment and a loop over a record of keys of 2,000 characters', source: `fn main(input) { let r = input; let k = keys(r)[0]; let a = r[k]; let b = get(r, k, 0); r[k] = 3; let n = 0; for key, v in r { n = n + v; } return [a, b, n]; }`, input: J({ [LONG + 'a']: 1, [LONG + 'b']: 2 }), budget: v4(), expect: 'ok' },
    { id: 'version 4: a callee of version 3 pays version 3\'s price for its long keys', source: `fn main(input) { let a = fuel(); let r = call("p", input); return [r, a - fuel()]; }`, input: J({ [LONG]: 1 }), budget: v4({ programs: { p: callee(`fn main(input) { return has(input, "${LONG}"); }`, 3) } }), expect: 'ok' },
    { id: 'version 4: a callee of version 4 pays version 4\'s price for its long keys', source: `fn main(input) { let a = fuel(); let r = call("p", input); return [r, a - fuel()]; }`, input: J({ [LONG]: 1 }), budget: v4({ programs: { p: callee(`fn main(input) { return has(input, "${LONG}"); }`, 4) } }), expect: 'ok' },
    { id: 'version 4: after a callee of version 3 faults under attempt, the caller pays version 4\'s price again', source: `fn main(input) { let r = attempt("p", input); let a = fuel(); let b = has(input, "${LONG}"); return [r, a - fuel(), b]; }`, input: J({ [LONG]: 1 }), budget: v4({ programs: { p: callee(`fn main(input) { let b = has(input, "${LONG}"); return 1 / 0; }`, 3) } }), expect: 'ok' },
    // every budget
    sweep('fuel() read at every turn of a loop', 'fn main(input) { let l = []; for i in range(0, 20) { push(l, fuel()); } return l; }'),
    sweep('work begun only while fuel() holds it, the result written', 'fn main(input) { let n = 0; let s = 0; while fuel() > 120 { s = s + n * n; n = n + 1; } return [n, s, fuel()]; }', {}, 2500),
    sweep('fuel() in a callee and after a callee that faults under attempt', 'fn main(input) { let a = fuel(); let b = call("p", [1, 2]); let c = attempt("q", 0); return [a, b, c, fuel()]; }', { programs: { p: callee('fn main(input) { return [fuel(), len(input)]; }'), q: callee('fn main(input) { let x = fuel(); let s = 0; for i in range(0, 30) { s = s + i; } return s / 0; }') } }),
    sweep('fuel() between store reads, writes and a scan', 'fn main(input) { write("k/a", [1, 2, 3]); let a = fuel(); let v = read("k/a"); let b = fuel(); let l = scan("k/", null, 10); delete("k/b"); return [a, b, v, l, fuel()]; }', { store: { 'k/b': '{"x":1}' }, reach: { write: ['k/*'] } }),
    sweep('decimals summed while fuel() holds the next', `fn main(input) { let d = [${D52}, 52]; let n = 0; while fuel() > 150 { d = fadd(d, [${D52 + 1}, 60]); d = fsub(d, [${D52}, 63]); n = n + 1; } return [n, d, fcmp(d, [${D52}, 51])]; }`, {}, 3000),
    sweep('fuel() 150 calls deep', 'fn down(n) { if n == 0 { return fuel(); } return down(n - 1); }\nfn main(input) { return [down(150), fuel()]; }'),
    sweep('a decimal fault after work', `fn main(input) { let s = 0; for i in range(0, 40) { s = s + fuel() % 7; } return fadd([${D52}, 52], [s, 1]); }`),
    sweep('a key of 2,000 characters looked up, fuel() read around it', `fn main(input) { let a = fuel(); let b = has(input, "${LONG}"); let c = fuel(); let r = input; r["${LONG}"] = 2; return [a - c, b, fuel()]; }`, {}, null),
  ].map((d) => (d.sweep && d.id.includes('2,000') ? { ...d, input: J({ [LONG]: 1 }) } : d));
}

// ---------------------------------------------------------------- Era version 5 (row 9a): the program's own name, a key that is there, its own keys live and every other as the last block left them, messages

/** The options of a version 5 run: the program is "a.p", its keys "a.p/..."; it may read any key. */
const v5 = (extra = {}) => ({ version: 5, name: 'a.p', signer: 'ann', reach: { read: ['*'], write: ['{self}/*'] }, ...extra });
/** A keeper, "b.keep": it takes messages of 300 fuel, answers a pure call from its own keys, and has an entry that may write. */
const KEEP = { era: 5, reach: { read: ['*'], write: ['{self}/*'] }, inbox: { fuel: 300 }, source: `view fn price(x) { return read("b.keep/price"); }
view fn seen(x) { return [self(), caller(), signer(), stamp(), read("a.p/n"), sent(1), scan("", null, 100)]; }
view fn deep(x) { return call("c.far:who", x); }
entry fn put(x) { write("b.keep/price", x); return x; }
fn main(x) { return 0; }` };
const FAR = { era: 5, reach: { read: ['*'] }, source: 'view fn who(x) { return [self(), caller(), read("a.p/n"), x]; } fn main(x) { return 0; }' };
const msg = (value, number, extra = {}) => ({ block: 7, carry: [], from: 'b.keep', fuel: 1000, number, payer: null, value, ...extra });

export function era5Defs() {
  const main = (body) => `fn main(input) { ${body} }`;
  const APPLY = `entry fn take(x) {
  let k = join([self(), "/sum"], "");
  let v = 0;
  if exists(k) { v = read(k); }
  if x == "bad" { fail("a bad one"); }
  if x == "spin" { while true { } }
  if x == "ask" { let s = stamp(); write(join([self(), "/stamp"], ""), [s.block, s.from, s.number, s.payer, caller(), signer(), allowance("gold")]); return 0; }
  if x == "pay" { consume("gold", 3); return 0; }
  if x == "back" { send(caller(), {echo: stamp().number}, null); return 0; }
  write(k, v + x);
  return "never written out";
}
fn main(x) { return stamp(); }`;
  const deliver = (id, list, expect, reason, extra = {}) => ({ id: 'version 5: applying: ' + id, source: APPLY, budget: v5({ entry: 'take', deliver: list, programs: { 'b.keep': KEEP }, ...extra }), expect, reason });
  const store = { 'a.p/n': '2', 'b.keep/price': '20', 'b.keep/new': '1', 'z/last': '9' }, before = { 'a.p/n': '1', 'a.p/old': '5', 'b.keep/price': '10', 'z/first': '8' };
  const programs = { 'b.keep': KEEP, 'c.far': FAR };
  return [
    // the program's own name, and a key that is there
    { id: 'version 5: self() is the name the program runs as', source: main('return self();'), budget: v5(), expect: 'ok' },
    { id: 'version 5: self() is null when the host gives no name', source: main('return self();'), budget: { version: 5 }, expect: 'ok' },
    { id: 'version 5: self() of a callee is its own', source: main('return call("c.far:who", 7);'), budget: v5({ programs }), expect: 'ok' },
    { id: 'version 5: exists of a key that holds a list, a record, an integer, and of none', source: main('return [exists("l"), exists("r"), exists("i"), exists("none")];'), budget: v5({ store: { l: '[1]', r: '{"a":1}', i: '0' } }), expect: 'ok' },
    { id: 'version 5: exists sees what the run wrote and deleted', source: main('let k = join([self(), "/a"], ""); let a = exists(k); write(k, [1]); let b = exists(k); delete(k); return [a, b, exists(k)];'), budget: v5(), expect: 'ok' },
    { id: 'version 5: exists outside the reach is a fault (209)', source: main('return exists("x");'), budget: v5({ reach: { read: ['y'] } }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'version 5: exists of a number is a fault (205)', source: main('return exists(1);'), budget: v5(), expect: 'fault', reason: REASON.wrongKind },
    ...['self()', 'exists("a")', 'send("b.keep", 1, null)', 'sent(1)', 'stamp()'].map((c) => ({ id: `version 4 has no ${c.split('(')[0]} (106)`, source: main(`return ${c};`), budget: { version: 4 }, expect: 'refused', reason: REASON.unknownName })),
    { id: 'version 5 keeps the programs of version 4 (the same result and fuel, its own digest)', source: 'fn main(input) { let l = [3, 1, 2]; return [sort(l), join(["a", 1], "-"), fuel() > 0, fadd([4503599627370496, 52], [4503599627370496, 52])]; }', budget: { version: 5 }, expect: 'ok' },
    // one writer a key
    { id: 'version 5: a write under the program\'s own name', source: main('write("a.p/x", 1); return 0;'), budget: v5(), expect: 'ok' },
    { id: 'version 5: a write under another name is a fault whatever the reach says (209)', source: main('write("b.keep/price", 1); return 0;'), budget: v5({ reach: { write: ['*'] } }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'version 5: a delete of a key that begins with another name that begins with its own (209)', source: main('delete("a.pp/x"); return 0;'), budget: v5({ reach: { write: ['*'] } }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'version 5: {self} in a reach is the name the program runs as', source: main('return read("a.p/n");'), budget: v5({ reach: { read: ['{self}/n'] }, store }), expect: 'ok' },
    { id: 'version 4 has no placeholder {self} (114)', source: main('return 0;'), budget: { version: 4, reach: { read: ['{self}/n'] } }, expect: 'refused', reason: REASON_V2.reachInvalid },
    { id: 'version 5: the reach of an entry, narrower than the program\'s (209)', source: 'entry fn e(x) { write("a.p/b", 1); return 0; } fn main(x) { write("a.p/b", 1); return 0; }', budget: v5({ entry: 'e', entries: { e: { write: ['{self}/a'] } } }), expect: 'fault', reason: REASON_V2.outsideReach },
    { id: 'version 5: the entry beside it keeps the program\'s reach', source: 'entry fn e(x) { write("a.p/b", 1); return 0; } fn main(x) { write("a.p/b", 1); return 0; }', budget: v5({ entries: { e: { write: ['{self}/a'] } } }), expect: 'ok' },
    // its own keys live, every other as the last block left them
    { id: 'version 5: its own keys as they are now, another\'s as the last block left them', source: main('return [read("a.p/n"), read("a.p/old"), read("b.keep/price"), read("b.keep/new"), read("z/first"), read("z/last"), exists("b.keep/new"), exists("z/first")];'), budget: v5({ store, before }), expect: 'ok' },
    { id: 'version 5: a scan across both', source: main('write("a.p/m", 1); delete("a.p/n"); return [scan("", null, 100), scan("a", null, 100), scan("a.p/", null, 100), scan("b", null, 100), scan("", "a.p/m", 2), scan("", "a.p", 1), scan("", null, 2)];'), budget: v5({ store, before }), expect: 'ok' },
    { id: 'version 5: a scan across both, the host\'s own keys between', source: main('return [scan("", null, 100), scan("", "~", 3)];'), budget: v5({ hidden: '~', store: { ...store, '~h': '1' }, before: { ...before, '~h': '1', '~~i': '1', '\u007f': '2' } }), expect: 'ok' },
    { id: 'version 5: a pure call runs whole on what the last block left, the caller\'s own keys too', source: main('write("a.p/n", 3); return [read("a.p/n"), call("b.keep:price", 0), call("b.keep:seen", 0), call("b.keep:deep", 4)];'), budget: v5({ store, before, programs }), expect: 'ok' },
    { id: 'version 5: path() reads another program\'s tiles as the last block left them', source: main('return path({key: "g/", cols: 8, rows: 8, tile: 8, per: 8, bits: 5}, {from: [1, 1], to: [15, 9], unit: 2, win: [0, 0, 7, 7], max: 64, line: true}).found;'), budget: v5({ store: { 'g/0': '[34636833,34636833,34636833,34636833,34636833,34636833,34636833,34636833]' }, before: {} }), expect: 'ok' },
    // a call that may write
    { id: 'version 5: a call that may write, of another program, is a fault of its own (219)', source: main('return call("b.keep:put", 1);'), budget: v5({ programs }), expect: 'fault', reason: REASON_V2.noLink },
    { id: 'version 5: attempt() sees it, and a message goes instead', source: main('let r = attempt("b.keep:put", 1); if not r.ok and r.reason == 219 { return send("b.keep", 1, null); } return null;'), budget: v5({ programs }), expect: 'ok' },
    { id: 'version 5: from a reading entry such a call is refused as before (210)', source: 'view fn v(x) { return call("b.keep:put", 1); } fn main(x) { return 0; }', budget: v5({ entry: 'v', programs }), expect: 'fault', reason: REASON_V2.readOnly },
    { id: 'version 5 does not call a program of version 4 (211)', source: main('return call("old", 1);'), budget: v5({ programs: { old: { era: 4, source: 'view fn main(x) { return x; }' } } }), expect: 'fault', reason: REASON_V2.noProgram },
    { id: 'version 4 does not call a program of version 5 (211)', source: main('return attempt("c.far:who", 1);'), budget: { version: 4, programs }, expect: 'ok' },
    // sending
    { id: 'version 5: messages are numbered from the last one sent before', source: main('return [send("b.keep", {a: [1, 2]}, null), send("c.far", "x", null), send("a.p", 0, null), send("nobody", 0, null)];'), budget: v5({ programs, sent: { last: 41 } }), expect: 'ok' },
    { id: 'version 5: a run that faults sends nothing', source: main('send("b.keep", 1, null); fail("no");'), budget: v5({ programs }), expect: 'fault', reason: REASON_V2.failed },
    { id: 'version 5: a reading entry cannot send (112)', source: 'fn s() { return send("b.keep", 1, null); } view fn v(x) { return s(); } fn main(x) { return 0; }', budget: v5(), expect: 'refused', reason: REASON_V2.viewWrites },
    { id: 'version 5: send where a write is asked of a version and an entry (211)', source: main('return send("b.keep:put", 1, null);'), budget: v5({ programs }), expect: 'fault', reason: REASON_V2.noProgram },
    { id: 'version 5: send to a name with a version (211)', source: main('return send("b.keep@1", 1, null);'), budget: v5({ programs }), expect: 'fault', reason: REASON_V2.noProgram },
    { id: 'version 5: send to a number (205)', source: main('return send(1, 1, null);'), budget: v5(), expect: 'fault', reason: REASON.wrongKind },
    { id: 'version 5: a message longer than 65,536 characters (207)', source: main('return send("b.keep", list(20000, 1000), null);'), budget: v5({ programs }), expect: 'fault', reason: REASON.resultTooLarge },
    { id: 'version 5: a message carries a part of what the signer allowed its receiver', source: main('let a = allowance("gold"); return [a, send("b.keep", 1, {gold: 4, "a b": 0}), send("b.keep", 2, {gold: 6})];'), budget: v5({ programs, allowances: [{ program: 'b.keep', thing: 'gold', amount: 10 }, { program: 'a.p', thing: 'gold', amount: 2 }] }), expect: 'ok' },
    { id: 'version 5: a message cannot carry more than is left (215)', source: main('send("b.keep", 1, {gold: 6}); return send("b.keep", 2, {gold: 5});'), budget: v5({ programs, allowances: [{ program: 'b.keep', thing: 'gold', amount: 10 }] }), expect: 'fault', reason: REASON_V2.beyondAllowance },
    { id: 'version 5: what was allowed to another program is not carried (215)', source: main('return send("b.keep", 1, {gold: 1});'), budget: v5({ programs, allowances: [{ program: 'a.p', thing: 'gold', amount: 10 }] }), expect: 'fault', reason: REASON_V2.beyondAllowance },
    { id: 'version 5: an amount below 0 is a fault (208)', source: main('return send("b.keep", 1, {gold: 0 - 1});'), budget: v5({ programs, allowances: [{ program: 'b.keep', thing: 'gold', amount: 10 }] }), expect: 'fault', reason: REASON.badArgument },
    { id: 'version 5: sent(n): sent now, waiting, refused, lost, applied, never sent', source: main('let n = send("b.keep", 1, null); return [n, sent(n), sent(6), sent(1), sent(2), sent(3), sent(9), sent(0)];'), budget: v5({ programs, sent: { last: 6, known: 5, fate: { 1: { reason: 365, state: 'refused' }, 2: { reason: 214, state: 'lost' }, 3: { reason: 0, state: 'applied' } } } }), expect: 'ok' },
    { id: 'version 5: stamp() when no message is applied says so', source: APPLY, budget: v5(), expect: 'ok' },
    // applying
    deliver('three messages in one run', [msg('1', 1), msg('2', 2), msg('30', 3)], 'ok'),
    deliver('none', [], 'ok'),
    deliver('the stamp, the sender as caller, no signer, what it carries', [msg('"ask"', 12, { carry: [{ amount: 9, thing: 'gold' }], payer: 'ann' })], 'ok'),
    deliver('one that faults ends the run, nothing kept', [msg('1', 1), msg('"bad"', 2), msg('3', 3)], 'fault', REASON_V2.failed),
    deliver('one that spins stops at the fuel it brought', [msg('1', 1), msg('"spin"', 2), msg('3', 3)], 'out of fuel'),
    deliver('one that brought too little for its value', [msg('1', 1, { fuel: 20 })], 'out of fuel'),
    deliver('consume within what it carries', [msg('"pay"', 1, { carry: [{ amount: 3, thing: 'gold' }], payer: 'ann' })], 'ok'),
    deliver('consume beyond what it carries, though the one before carried enough (215)', [msg('1', 1, { carry: [{ amount: 9, thing: 'gold' }], payer: 'ann' }), msg('"pay"', 2, { carry: [{ amount: 2, thing: 'gold' }], payer: 'ann' })], 'fault', REASON_V2.beyondAllowance),
    deliver('a message answered by a message', [msg('"back"', 5, { fuel: 3000 }), msg('4', 6)], 'ok'),
    deliver('a value that is not Era (213)', [msg('{', 1)], 'fault', REASON_V2.storeValue),
    deliver('a message without a sender is no message (116)', [{ block: 1, carry: [], fuel: 10, number: 1, payer: null, value: '1' }], 'refused', REASON_V2.contextInvalid),
    { id: 'version 5: applying needs an entry that may write (116)', source: 'view fn take(x) { return x; } fn main(x) { return 0; }', budget: v5({ entry: 'take', deliver: [msg('1', 1)] }), expect: 'refused', reason: REASON_V2.contextInvalid },
  ];
}

// ---------------------------------------------------------------- Era version 6 (row 9b): live links, calls along them, who sends, slots, the block's number

/** The options of a version 6 run: the program is "a.p"; a link that stands joins it with "b.mate" and "b.mate" with "c.next". */
const LINKED6 = { 'a.p b.mate': 'stands', 'b.mate c.next': 'stands', 'a.p d.full': 'waits', 'a.p e.new': 'asked' };
const v6 = (extra = {}) => ({ version: 6, name: 'a.p', signer: 'ann', reach: { read: ['*'], write: ['{self}/*'] }, links: LINKED6, programs: TABLE6, height: 41, ...extra });
/** A mate: writing entries, one that goes on along its own link, one that sends, one that faults after both. */
const MATE6 = `entry fn put(x) { let k = join([self(), "/n"], ""); let o = 0; if exists(k) { o = read(k); } write(k, x); return [o, caller(), self(), signer()]; }
entry fn far(x) { write(join([self(), "/far"], ""), x); return [call("c.next:put", x + 1), caller()]; }
entry fn tell(x) { let n = send("a.p", x, null); return [n, sent(n), link("e.new"), unlink("d.full")]; }
entry fn bad(x) { write(join([self(), "/n"], ""), 99); send("a.p", x, null); fail("no"); }
entry fn both(x) { attempt(join([self(), ":put"], ""), 1); return call("a.p:main", x); }
entry fn back(x) { return attempt("a.p:main", x); }
entry fn spin(x) { while true { } }
entry fn spend(x) { return consume("gold", x); }
entry fn pay(x) { return send("chain.till", 1, {gold: x}); }
view fn look(x) { let k = join([self(), "/n"], ""); if exists(k) { return read(k); } return null; }
view fn state(x) { return [linked("a.p"), linked("c.next"), linked("d.full"), height()]; }
fn main(x) { return 0; }`;
/** A program meant for many: slots in two places; put writes its caller's in one, sum() reads all of them. */
const BOX6 = `entry fn put(x) { let k = join([self(), "/box/", caller(), "/x"], ""); let o = null; if exists(k) { o = read(k); } write(k, x); return [o, read(k)]; }
entry fn other(x) { write(join([self(), "/box/", x, "/x"], ""), 1); return 0; }
entry fn all(x) { return [scan(join([self(), "/"], ""), null, 100), exists(join([self(), "/box/c.next/x"], "")), read(join([self(), "/free"], ""))]; }
entry fn tells(x) { return send("b.mate", x, null); }
entry fn calls(x) { return call("b.mate:put", x); }
entry fn own(x) { write(join([self(), "/box/", caller(), "/x"], ""), 1); return 0; }
view fn see(x) { return scan(join([self(), "/box/"], ""), null, 100); }
fn main(x) { write(join([self(), "/free"], ""), x); return [scan(join([self(), "/"], ""), null, 100), exists(join([self(), "/box/a.p/x"], ""))]; }`;
const SLOT6 = { read: ['{self}/*'], write: ['{self}/box/{slot}/*'] };
const BOX_ENTRIES = { put: SLOT6, other: SLOT6, all: { read: ['{self}/*'], write: ['{self}/box/{slot}/*', '{self}/desk/{slot}/*'] }, tells: SLOT6, calls: SLOT6 };
const REACH6 = { read: ['*'], write: ['{self}/*'] };
const TABLE6 = {
  'b.mate': { era: 6, reach: REACH6, inbox: { fuel: 300 }, links: { fuel: 900 }, source: MATE6 },
  'c.next': { era: 6, reach: REACH6, source: MATE6 }, 'd.full': { era: 6, reach: REACH6, source: MATE6 },
  'e.new': { era: 6, reach: REACH6, links: { fuel: 500 }, source: MATE6 },
  'f.box': { era: 6, reach: REACH6, entries: BOX_ENTRIES, source: BOX6 },
  'a.p': { era: 6, reach: REACH6, inbox: { fuel: 100 }, source: 'fn main(x) { return x; }' },
  'chain.till': { era: 6, reach: {}, inbox: { fuel: 100 }, source: 'entry fn take(x) { return 0; } fn main(x) { return 0; }' },
  old: { era: 5, source: 'view fn main(x) { return x; }' },
};

export function era6Defs() {
  const main = (body) => `fn main(input) { ${body} }`;
  const six = (id, source, expect, reason, extra = {}) => ({ id: 'version 6: ' + id, source, budget: v6(extra), expect, ...(reason === undefined ? {} : { reason }) });
  const F = REASON_V2;
  const kept = { 'a.p/n': '1', 'b.mate/n': '7', 'c.next/n': '8' }, was = { 'a.p/n': '0', 'b.mate/n': '5', 'c.next/n': '6' };
  const boxes = { 'f.box/a': '1', 'f.box/box/a.p/x': '2', 'f.box/box/c.next/x': '3', 'f.box/desk/a.p/y': '4', 'f.box/free': '5', 'f.box/z': '6' };
  const boxesWere = { 'f.box/a': '1', 'f.box/box/a.p/x': '9', 'f.box/box/a.p/w': '9', 'f.box/free': '4' };
  return [
    // what a program asks of its links
    six('linked() says none, asked, waits, stands, and of itself none', main('return [linked("nobody"), linked("e.new"), linked("d.full"), linked("b.mate"), linked("a.p")];'), 'ok'),
    six('linked() of a callee is of its own links', main('return [call("b.mate:state", 0), call("c.next:state", 0)];'), 'ok'),
    six('linked() of a name with an entry (211)', main('return linked("b.mate:put");'), 'fault', F.noProgram),
    six('linked() of a number (205)', main('return linked(3);'), 'fault', REASON.wrongKind),
    six('height() is the block\'s', main('return height();'), 'ok'),
    { id: 'version 6: height() is 0 when the host gives none', source: main('return height();'), budget: { version: 6 }, expect: 'ok' },
    ...['link("b.mate")', 'unlink("b.mate")', 'linked("b.mate")', 'height()'].map((c) => ({ id: `version 5 has no ${c.split('(')[0]} (106)`, source: main(`return ${c};`), budget: { version: 5 }, expect: 'refused', reason: REASON.unknownName })),
    six('link and unlink are numbered with what the program sends', main('return [send("b.mate", 1, null), link("b.mate"), unlink("d.full"), link("nobody"), sent(8)];'), 'ok', undefined, { sent: { last: 6 } }),
    six('a run that faults asks and closes nothing', main('link("b.mate"); unlink("d.full"); fail("no");'), 'fault', F.failed),
    six('an ask undone under attempt gives its number back', main('attempt("b.mate:bad", 1); return [link("b.mate"), attempt("b.mate:bad", 2), link("e.new")];'), 'ok'),
    six('a reading entry cannot ask (112)', 'view fn v(x) { return link("b.mate"); } fn main(x) { return 0; }', 'refused', F.viewWrites),
    six('a reading entry cannot close (112)', 'view fn v(x) { return unlink("b.mate"); } fn main(x) { return 0; }', 'refused', F.viewWrites),
    six('link with a version (211)', main('return link("b.mate@1");'), 'fault', F.noProgram),
    // calls along a link
    six('a writing call along a link that stands writes the callee\'s own keys, live, and gives its value back', main('write("a.p/n", 3); let a = call("b.mate:put", 11); return [a, call("b.mate:put", 12), read("b.mate/n"), call("b.mate:look", 0), read("a.p/n")];'), 'ok', undefined, { store: kept, before: was }),
    six('a chain of calls along links: three programs in one run', main('return [call("b.mate:far", 20), attempt("c.next:put", 1).reason];'), 'ok', undefined, { store: kept, before: was }),
    six('a link that waits does not serve (219)', main('return call("d.full:put", 1);'), 'fault', F.noLink),
    six('one that is asked does not serve (219), and attempt() goes on by message', main('let r = attempt("e.new:put", 1); return [r, send("b.mate", 1, null)];'), 'ok'),
    six('no link, no call (219)', main('return call("c.next:put", 1);'), 'fault', F.noLink),
    six('what a callee that faults wrote and sent is undone', main('let r = attempt("b.mate:bad", 1); return [r, call("b.mate:put", 2)];'), 'ok', undefined, { store: kept, before: was }),
    six('a program that runs is not entered again along a link (212)', main('return [call("b.mate:back", 1), attempt("b.mate:both", 1)];'), 'ok'),
    six('a callee that never ends spends its caller\'s fuel', main('return attempt("b.mate:spin", 1);'), 'out of fuel', undefined, { fuel: 5000 }),
    six('a reading entry reaches no entry that may write along a link (210)', 'view fn v(x) { return call("b.mate:put", 1); } fn main(x) { return 0; }', 'fault', F.readOnly, { entry: 'v' }),
    six('a program of version 5 is not called (211)', main('return call("old", 1);'), 'fault', F.noProgram),
    { id: 'version 5 does not call a program of version 6 (211)', source: main('return call("b.mate:look", 1);'), budget: v5({ programs: { 'b.mate': TABLE6['b.mate'] } }), expect: 'fault', reason: F.noProgram },
    // who sends, and what is allowed
    six('what a callee sends, asks and closes is its own: its name, its numbers', main('let a = send("b.mate", 1, null); let b = call("b.mate:tell", 5); return [a, b, call("b.mate:tell", 6), send("b.mate", 2, null)];'), 'ok', undefined, { sent: { last: 10, programs: { 'b.mate': { last: 30 } } } }),
    six('a callee takes what the signer allowed it, and only that', main('return [call("b.mate:spend", 3), attempt("b.mate:spend", 3)];'), 'ok', undefined, { allowances: [{ program: 'b.mate', thing: 'gold', amount: 5 }] }),
    six('a callee cannot send on what the signer allowed another (215)', main('return call("b.mate:pay", 3);'), 'fault', F.beyondAllowance, { allowances: [{ program: 'chain.till', thing: 'gold', amount: 5 }] }),
    six('the program the signer called can', main('return send("chain.till", 1, {gold: 3});'), 'ok', undefined, { allowances: [{ program: 'chain.till', thing: 'gold', amount: 5 }] }),
    // slots
    six('a slot entry needs no link and writes its caller\'s slot, which later calls of the run see', main('return [call("f.box:put", 1), call("f.box:put", 2), call("f.box:see", 0)];'), 'ok', undefined, { store: boxes, before: boxesWere }),
    six('inside a slot entry all but the caller\'s slot is the last block\'s', main('call("f.box:put", 1); return call("f.box:all", 0);'), 'ok', undefined, { store: boxes, before: boxesWere }),
    six('it writes no other caller\'s slot (209)', main('return call("f.box:other", "c.next");'), 'fault', F.outsideReach),
    six('it sends nothing (220)', main('return call("f.box:tells", 1);'), 'fault', F.slotOnly),
    six('it calls nothing that may write (220)', main('return call("f.box:calls", 1);'), 'fault', F.slotOnly),
    six('an entry of the same program that is no slot entry needs a link (219)', main('return call("f.box:own", 1);'), 'fault', F.noLink),
    { ...six('the program itself sees slots as the last block left them', BOX6, 'ok', undefined, { store: boxes, before: boxesWere }), budget: v6({ name: 'f.box', entries: BOX_ENTRIES, store: boxes, before: boxesWere }), input: '7' },
    { ...six('the program itself writes no slot (209)', BOX6, 'fault', F.outsideReach), budget: v6({ name: 'f.box', entries: { ...BOX_ENTRIES }, entry: 'own', caller: 'ann' }) },
    { ...six('a participant has a slot too', BOX6, 'ok'), budget: v6({ name: 'f.box', entries: BOX_ENTRIES, entry: 'put' }), input: '7' },
    { ...six('an entry that writes a slot and a key all callers share is no declaration (114)', BOX6, 'refused', F.reachInvalid), budget: v6({ name: 'f.box', entries: { put: { write: ['{self}/box/{slot}/*', '{self}/free'] } } }) },
    { ...six('a place inside another (114)', BOX6, 'refused', F.reachInvalid), budget: v6({ name: 'f.box', entries: { put: { write: ['{self}/box/{slot}/*', '{self}/box/in/{slot}/*'] } } }) },
    { ...six('{slot} is no placeholder of a program\'s reach (114)', BOX6, 'refused', F.reachInvalid), budget: v6({ name: 'f.box', reach: { write: ['{self}/box/{slot}/*'] } }) },
    { id: 'version 5 has no {slot} (114)', source: BOX6, budget: v5({ name: 'f.box', entries: { put: SLOT6 } }), expect: 'refused', reason: F.reachInvalid },
    // applying, and what fuel() says
    six('a message applied calls along a link', 'entry fn take(x) { return call("b.mate:put", x); } fn main(x) { return 0; }', 'ok', undefined, { entry: 'take', deliver: [msg('1', 1, { from: 'c.next' }), msg('2', 2, { from: 'c.next' })] }),
    six('fuel() tells the limit of the chain, not what a group had left', main('return fuel();'), 'ok', undefined, { fuel: 3000, shown: 10000 }),
    { id: 'version 6 keeps the programs of version 5 (the same result and fuel, its own digest)', source: main('write("a.p/x", [1, 2]); return [self(), exists("a.p/x"), stamp(), sent(1), scan("a.", null, 5)];'), budget: v6({ store: kept }), expect: 'ok' },
  ];
}
