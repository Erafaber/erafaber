// node blockchain/test/memory-child.mjs CASE: one case of the memory test (memory.test.js), alone
// in its process, so that its peak is its own. Runs the case's program with the chain's budgets
// and prints {name, ending, memory, peakBytes}: peakBytes is the largest resident set the
// process had (process.resourceUsage().maxRSS).
import { run } from '../src/box.js';

const rep = (s, n) => { let out = ''; for (let i = 0; i < n; i++) out += s; return out; };
const manyKeys = () => { const p = []; for (let i = 0; i < 55000; i++) p.push('"k' + (1000000 + i * 7) + '":' + i); return '{' + p.join(',') + '}'; };

// A result of 1,004,181 characters made of one empty list shared 32,768 times, nearly free in memory.
const SHARED = 'let a = []; let b = [' + Array(32).fill('a').join(',') + ']; let c = [' + Array(32).fill('b').join(',') + ']; let d = [' + Array(32).fill('c').join(',') + ']; let e = [' + Array(10).fill('d').join(',') + '];';
const FILL = (n) => `let l = []; let x = 4503599627370496; for i in range(0, ${n}) { x = x + 1; push(l, {a: x}); }`;
const WIDE = () => '"' + 'é'.repeat(1048500) + '"';

/**
 * Programs that make memory as fast as the prices let them, each in another shape, and programs
 * that write the largest results (the result writer's memory is not in the budget: RESULT_BYTES).
 * `ending` is the ending each must have (out of memory when absent), `budget` its budget.
 */
export const CASES = {
  baseline: { source: 'fn main(input) { return 0; }' },
  'empty records': { source: 'fn main(input) { let l = []; while true { push(l, {}); } return 0; }' },
  'distinct large integers': { source: 'fn main(input) { let l = []; let x = 4503599627370496; while true { x = x + 1; push(l, x); } return 0; }' },
  'records of one field': { source: 'fn main(input) { let l = []; let x = 4503599627370496; while true { x = x + 1; push(l, {a: x}); } return 0; }' },
  'lists of one element': { source: 'fn main(input) { let l = []; while true { l = [l]; } return 0; }' },
  'fields added one by one': { source: 'fn main(input) { let l = []; let x = 4503599627370496; while true { let r = {}; for k, v in input { x = x + 1; r[k] = x; } push(l, r); } return 0; }', input: manyKeys },
  'copies of the keys': { source: 'fn main(input) { let l = []; while true { push(l, keys(input)); } return 0; }', input: manyKeys },
  'long lists': { source: 'fn main(input) { let l = []; let x = 4503599627370496; while true { push(l, list(100000, x)); } return 0; }' },
  'a result of 1,004,181 characters of shared lists': { source: `fn main(input) { ${SHARED} return e; }`, ending: 'ok', budget: { memory: 1000000 } },
  'a result of 1,044,002 characters of escapes': { source: 'fn main(input) { return input; }', input: () => '"' + 'é'.repeat(174000) + '"', ending: 'ok', budget: { memory: 400000 } },
  'a string too long to write, with a small budget': { source: 'fn main(input) { return input; }', input: WIDE, ending: 'fault', budget: { memory: 2100000 } },
  'the budget nearly full, then a result of 1,004,181 characters': { source: `fn main(input) { ${FILL(95000)} ${SHARED} return e; }`, ending: 'ok' },
  'the budget nearly full, then a string too long to write': { source: `fn main(input) { ${FILL(88000)} return input; }`, input: WIDE, ending: 'fault' },
  'the largest input, kept': { source: 'fn main(input) { let l = [input]; let x = 4503599627370496; while true { x = x + 1; push(l, x); } return 0; }', input: () => '[' + rep('{"a":[1]},', 49999) + '{"a":[1]}]' },
  // Era version 2: what the store, calls, text and sort make (`options`: the options of the run)
  'values kept for the store': { v2: () => ({ reach: { write: ['*'] } }), source: 'fn main(input) { let v = list(30, 4503599627370496); let i = 1000000; while true { i = i + 1; write(join(["k/", i], ""), v); } return 0; }' },
  'keys deleted, kept in the overlay': { v2: () => ({ reach: { write: ['*'] } }), source: 'fn main(input) { let i = 1000000; while true { i = i + 1; delete(join(["k/", i], "")); } return 0; }' },
  'strings joined': { v2: () => ({}), source: `fn main(input) { let s = "${rep('s', 1000)}"; let l = []; let i = 0; while true { i = i + 1; push(l, join([s, i], "")); } return 0; }` },
  'short strings joined': { v2: () => ({}), source: 'fn main(input) { let l = []; let i = 0; while true { i = i + 1; push(l, join(["a", i], "")); } return 0; }' },
  'slices kept': { v2: () => ({}), source: 'fn main(input) { let l = []; let i = 0; while true { i = (i + 1) % 1000; push(l, slice(input, i, i + 20)); } return 0; }', input: () => '"' + rep('x', 2000) + '"' },
  'values read from the store': { v2: () => ({ store: { k: '{' + Array.from({ length: 1000 }, (_, i) => '"f' + i + '":' + i).join(',') + '}' }, reach: { read: ['k'] } }), source: 'fn main(input) { let l = []; while true { push(l, read("k")); } return 0; }' },
  'keys listed by scan': { v2: () => ({ store: Object.fromEntries(Array.from({ length: 1000 }, (_, i) => ['k/' + rep('q', 100) + (10000 + i), '1'])), reach: { read: ['k/*'] } }), source: 'fn main(input) { let l = []; while true { push(l, scan("k/", null, 1000)); } return 0; }' },
  'values passed through calls': { v2: () => ({ programs: { id: { source: 'fn main(input) { return input; }' } } }), source: 'fn main(input) { let l = []; while true { push(l, call("id", input)); } return 0; }', input: () => '[' + rep('{"a":[1]},', 999) + '{"a":[1]}]' },
  'sorted lists': { v2: () => ({}), source: 'fn main(input) { let a = []; for i in range(0, 1000) { push(a, 4503599627370496 - i); } let l = []; while true { push(l, sort(a)); } return 0; }' },
};

if (process.argv[2]) {
  const name = process.argv[2], c = CASES[name];
  const input = c.input ? c.input() : 'null';
  const r = run(c.source, input, c.v2 ? { version: 2, ...c.budget, ...c.v2() } : c.budget);
  console.log(JSON.stringify({ name, ending: r.name, reason: r.reason, memory: r.memory, fuel: r.fuel, inputLength: input.length, resultLength: r.result.length, peakBytes: process.resourceUsage().maxRSS * 1024 }));
}
