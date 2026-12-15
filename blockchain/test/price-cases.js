// The cases of the price test: for every instruction and built-in of the machine, and for the two
// walls (the input copied in, the result written out), a program that does that one thing in its
// worst case, over and over. Each case runs until it ends (most end out of fuel, with a budget of
// 2,000,000 or the `fuel` it names, or out of memory), again and again for long enough to time; its time per unit of fuel is
// compared with the ordinary time per unit (the samples). Plain ES module, the same file in Node
// and in a browser: inputs are made by code, deterministically, and stay within the input limit.

const rep = (s, n) => { let out = ''; for (let i = 0; i < n; i++) out += s; return out; };
const loop = (body, pre = '') => `fn main(input) { ${pre} while true { ${body} } return 0; }`;

/** A record of n keys that share a long prefix and differ only at the end (the worst for a sorted search). */
function prefixRecord(n, prefix) {
  const parts = [];
  for (let i = 0; i < n; i++) parts[i] = '"' + prefix + String(100000 + i) + '":' + i;
  return '{"r":{' + parts.join(',') + '},"k":"' + prefix + String(100000 + n - 1) + '","z":"' + prefix + '0"}';
}
const P500 = rep('p', 500);
const longPair = (n, c) => { const s = rep(c, n); return '{"a":"' + s + '","b":"' + s + '"}'; };
const fields = (n) => { const out = []; for (let i = 0; i < n; i++) out[i] = 'f' + i + ': x'; return out.join(', '); };
/** n fields whose quoted keys share a prefix of `length` characters `c`. */
const prefixFields = (n, length, c) => { const p = rep(c, length), out = []; for (let i = 0; i < n; i++) out[i] = '"' + p + String(1000 + i) + '": x'; return out.join(', '); };
const WIDE = rep('é', 65000);
const items = (n) => { const out = []; for (let i = 0; i < n; i++) out[i] = 'x'; return out.join(', '); };

/** The ordinary cases: the samples. `input` gives the input text. */
export function ordinaryCases(samples) {
  return [
    { id: 'P1 craft', source: samples.p1, input: () => samples.p1Input, fuel: 10000000 },
    { id: 'P2 needs, 12 units', source: samples.p2, input: () => samples.p2Input12, fuel: 10000000 },
    { id: 'P2 needs, 1000 units', source: samples.p2, input: () => samples.p2Input1000, fuel: 10000000 },
    { id: 'P3 path', source: samples.p3, input: () => samples.p3Input, fuel: 10000000 },
    { id: 'P4 runaway', source: samples.p4, input: () => '{}', fuel: 2000000 },
  ];
}

/** The worst cases, one or more per instruction and built-in. `of` names what each one measures. */
export const WORST = [
  { of: 'MOVE', id: 'x = y', source: loop('x = y; y = x;', 'let x = 1; let y = 2;') },
  { of: 'LOADK', id: 'x = a large constant', source: loop('x = 9007199254740991; x = -9007199254740991;', 'let x = 0;') },
  { of: 'ADD SUB', id: 'large integers (boxed by the host)', source: loop('x = y + z; x = y - z;', 'let x = 0; let y = 4503599627370496; let z = 1234567890123;') },
  { of: 'ADDK SUBK', id: 'large integers and a constant', source: loop('x = y + 1234567890123; x = y - 1234567890123;', 'let x = 0; let y = 4503599627370496;') },
  { of: 'MUL MULK', id: 'large products', source: loop('x = y * z; x = y * 94906265;', 'let x = 0; let y = 94906265; let z = 94906266;') },
  { of: 'DIV DIVK', id: 'large quotients', source: loop('x = y / z; x = y / 7;', 'let x = 0; let y = 9007199254740991; let z = -3;') },
  { of: 'MOD MODK', id: 'large remainders', source: loop('x = y % z; x = y % 7;', 'let x = 0; let y = 9007199254740991; let z = -1234567;') },
  { of: 'NEG NOT', id: 'negation and not', source: loop('x = -y; b = not c;', 'let x = 0; let y = 9007199254740991; let b = true; let c = false;') },
  { of: 'EQ NE EQK NEK', id: 'two equal strings of 63 characters (no extra fuel)', input: () => longPair(63, 'q'), source: loop('b = s == t; b = s != t; b = s == "qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq";', 'let s = input.a; let t = input.b; let b = true;') },
  { of: 'EQ NE', id: 'two equal input strings of 500,000 characters', input: () => longPair(500000, 'x'), source: loop('b = s == t; b = s != t;', 'let s = input.a; let t = input.b; let b = true;') },
  { of: 'EQ NE', id: 'two equal input strings of 200,000 characters outside Latin-1', input: () => longPair(200000, 'ā'), source: loop('b = s == t;', 'let s = input.a; let t = input.b; let b = true;') },
  { of: 'JEQ JNE JEQK JNEK', id: 'conditions on two equal strings of 500,000 characters', input: () => longPair(500000, 'y'), source: loop('if s == t { n = 1; } if s != t { n = 2; }', 'let s = input.a; let t = input.b; let n = 0;') },
  { of: 'LT LE GT GE (K)', id: 'comparisons as values', source: loop('b = x < y; b = x <= 5; b = x > y; b = x >= 5;', 'let x = 4503599627370496; let y = 3; let b = true;') },
  { of: 'JLT JLE JGT JGE (K)', id: 'comparisons as conditions', source: loop('if x < y { n = 1; } if x >= 5 { n = 2; }', 'let x = 4503599627370496; let y = 3; let n = 0;') },
  { of: 'JMP JT JF', id: 'a boolean condition', source: loop('if b { n = 1; } if not b { n = 2; }', 'let b = true; let n = 0;') },
  { of: 'JFV JTV CHKB', id: 'and / or as values', source: loop('c = a and b; c = a or b; c = b and a;', 'let a = true; let b = false; let c = true;') },
  { of: 'MKLIST', id: 'a literal of 32 elements', source: loop(`l = [${items(32)}];`, 'let x = 4503599627370496; let l = [];') },
  { of: 'APPEND', id: 'a literal of 320 elements', source: loop(`l = [${items(320)}];`, 'let x = 4503599627370496; let l = [];') },
  { of: 'MKREC', id: 'a literal of 32 fields', source: loop(`r = {${fields(32)}};`, 'let x = 1; let r = {};') },
  { of: 'MERGE', id: 'a literal of 320 fields', source: loop(`r = {${fields(320)}};`, 'let x = 1; let r = {};') },
  { of: 'MERGE', id: 'a literal of 33 fields whose keys share 1,900 characters', source: loop(`r = {${prefixFields(33, 1900, 'k')}};`, 'let x = 1; let r = {};') },
  { of: 'MERGE', id: 'a literal of 33 fields whose keys share 1,900 characters outside Latin-1', source: loop(`r = {${prefixFields(33, 1900, 'ā')}};`, 'let x = 1; let r = {};') },
  { of: 'GETF', id: 'a field of a record of 60,000 short keys', input: () => prefixRecord(60000, 'z'), source: loop('x = r.z100000; x = r.z159999;', 'let r = input.r; let x = 0;') },
  { of: 'GETI', id: 'a key of 506 characters in a record of 1,500 keys sharing 500', input: () => prefixRecord(1500, P500), source: loop('x = r[k];', 'let r = input.r; let k = input.k; let x = 0;') },
  { of: 'GETI', id: 'a key of 506 characters in a record of 2 keys sharing 500', input: () => prefixRecord(2, P500), source: loop('x = r[k];', 'let r = input.r; let k = input.k; let x = 0;') },
  { of: 'GETI', id: 'an element of a list', source: loop('x = l[5];', 'let l = list(10, 4503599627370496); let x = 0;') },
  { of: 'HAS', id: 'a missing key of 501 characters, 1,500 keys sharing 500', input: () => prefixRecord(1500, P500), source: loop('b = has(r, z);', 'let r = input.r; let z = input.z; let b = true;') },
  { of: 'HAS', id: 'a literal key of 60,000 characters against a key of an input outside Latin-1', input: () => '{"r":{"' + rep('k', 60000) + '":1},"z":"ā"}', source: loop(`b = has(r, "${rep('k', 60000)}");`, 'let r = input.r; let b = true;') },
  { of: 'GET', id: 'a key of 506 characters, 1,500 keys sharing 500', input: () => prefixRecord(1500, P500), source: loop('x = get(r, k, 0);', 'let r = input.r; let k = input.k; let x = 0;') },
  { of: 'SETF', id: 'a field set again in a record of 60,000 short keys', input: () => prefixRecord(60000, 'z'), source: loop('r.z100000 = x; r.z159999 = x;', 'let r = input.r; let x = 1;') },
  { of: 'SETI', id: 'new first fields of a record growing to 60,000', input: () => prefixRecord(60000, ''), source: 'fn main(input) { let r = {}; let ks = keys(input.r); let i = len(ks) - 1; while i >= 0 { r[ks[i]] = i; i = i - 1; } return 0; }' },
  { of: 'SETI', id: 'new first fields of 506 characters, 1,500 keys sharing 500', input: () => prefixRecord(1500, P500), source: 'fn main(input) { let r = {}; let ks = keys(input.r); let i = len(ks) - 1; while i >= 0 { r[ks[i]] = i; i = i - 1; } return 0; }' },
  { of: 'SETI', id: 'an element of a list', source: loop('l[5] = x;', 'let l = list(10, 0); let x = 4503599627370496;') },
  { of: 'CALL RET', id: 'calls of a function with 16 parameters', source: 'fn f(a, b, c, d, e, g, h, i, j, k, l, m, n, o, p, q) { return a; }\n' + loop('x = f(x, x, x, x, x, x, x, x, x, x, x, x, x, x, x, x);', 'let x = 1;') },
  { of: 'CALL RET', id: 'recursion 200 deep, again and again', source: 'fn down(n) { if n == 0 { return 0; } return down(n - 1); }\n' + loop('x = down(199);', 'let x = 0;') },
  { of: 'LEN', id: 'len of a list and a record', source: loop('x = len(l); x = len(r);', 'let l = list(1000, 0); let r = {a: 1, b: 2}; let x = 0;') },
  { of: 'PUSH', id: 'push until memory runs out', source: loop('push(l, x);', 'let l = []; let x = 4503599627370496;') },
  { of: 'KEYS', id: 'keys of a record of 20,000 fields', input: () => prefixRecord(20000, ''), source: loop('k = keys(r);', 'let r = input.r; let k = [];') },
  { of: 'LIST', id: 'list(100000, v)', source: loop('l = list(100000, x);', 'let x = 4503599627370496; let l = [];') },
  { of: 'LIST', id: 'list(0, v)', source: loop('l = list(0, x);', 'let x = 1; let l = [];') },
  { of: 'MIN MAX ABS', id: 'min, max, abs', source: loop('x = min(y, z); x = max(y, z); x = abs(z);', 'let x = 0; let y = 4503599627370496; let z = -4503599627370495;') },
  { of: 'FORPREP FORLOOP', id: 'empty range loops of one turn', source: loop('for i in range(0, 1) { }', '') },
  { of: 'FORPREP FORLOOP', id: 'a range loop with an empty body', source: 'fn main(input) { let n = 0; for i in range(0, 9007199254740991) { } return n; }' },
  { of: 'FORLPREP FORLLOOP', id: 'a list loop with an empty body', source: 'fn main(input) { let l = list(1000000, 0); while true { for x in l { } } return 0; }' },
  { of: 'FORRPREP FORRLOOP', id: 'a loop over a record of 1,500 keys of 506 characters', input: () => prefixRecord(1500, P500), source: loop('for k, v in r { }', 'let r = input.r;') },
  { of: 'FORRPREP FORRLOOP', id: 'a loop over a record that grows while it runs', input: () => prefixRecord(1500, P500), source: 'fn main(input) { let r = input.r; let first = true; while true { for k, v in r { if first { r["a"] = 0; first = false; } } } return 0; }' },
  { of: 'FORRPREP', id: 'loops over an empty record', source: loop('for k, v in r { }', 'let r = {};') },
  { of: 'input', id: '1,000,000 characters of small integers', input: () => '[' + rep('7,', 349999) + '7]', source: 'fn main(input) { return 0; }', fuel: 10000000 },
  { of: 'input', id: '1,000,000 characters of escaped characters', input: () => '"' + rep('\\u0000', 166000) + '"', source: 'fn main(input) { return 0; }', fuel: 10000000 },
  { of: 'input', id: 'records of 8 keys sharing 120 characters', input: () => { const one = '{' + [0, 1, 2, 3, 4, 5, 6, 7].map((i) => '"' + rep('k', 120) + (7 - i) + '":0').join(',') + '}'; return '[' + rep(one + ',', 900) + one + ']'; }, source: 'fn main(input) { return 0; }', fuel: 10000000 },
  { of: 'input', id: 'one record of 30,000 keys sharing 20 characters', input: () => { const p = []; for (let i = 0; i < 30000; i++) p[i] = '"' + rep('s', 20) + String(1000000 - i * 7) + '":0'; return '{' + p.join(',') + '}'; }, source: 'fn main(input) { return 0; }', fuel: 10000000 },
  { of: 'input', id: 'nested empty lists and records', input: () => '[' + rep('[{},[]],', 99999) + '[{},[]]]', source: 'fn main(input) { return 0; }', fuel: 10000000 },
  { of: 'result', id: 'a list of 300,000 zeros', source: 'fn main(input) { return list(300000, 0); }', fuel: 10000000 },
  { of: 'result', id: 'a string of 170,000 characters written \\uXXXX', input: () => '"' + rep('\\u0001', 170000) + '"', source: 'fn main(input) { return input; }', fuel: 10000000 },
  { of: 'result', id: 'a list of 50,000 times one record of one field', source: 'fn main(input) { let r = {a: null}; let l = []; for i in range(0, 50000) { push(l, r); } return l; }', fuel: 10000000 },
  { of: 'result', id: 'a string literal of 65,000 characters outside ASCII, with a budget of 1,000', source: 'fn main(input) { return "' + WIDE + '"; }', fuel: 1000 },
  { of: 'result', id: 'a record key of 65,000 characters outside ASCII, with a budget of 120', source: 'fn main(input) { return {"' + WIDE + '": 1}; }', fuel: 120 },
  { of: 'result', id: 'a list of 60,000 empty records', source: 'fn main(input) { let l = []; for i in range(0, 60000) { push(l, {}); } return l; }', fuel: 10000000 },
];
