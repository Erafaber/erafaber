// What the conformance vectors are: each definition is a call (program, input, budget) and what
// its ending must be (`expect`, the ending's name, and `reason` when it matters). build-vectors.mjs
// runs them, checks `expect`, and writes the exact codes, fuel, result and digest into
// blockchain/test/vectors/*.json; from then on those files are the contract, run in every engine.
// Plain ES module (the batch of integer edges uses BigInt).

import { P1_INPUT, P1_MISSING, P1_CAP, p2Input, p3Input, lcg, hostileSections, HOSTILE_ENDING } from './samples.js';
import { LIMITS, REASON } from '../src/box.js';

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
