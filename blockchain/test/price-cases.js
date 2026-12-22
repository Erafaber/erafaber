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

// ---------------------------------------------------------------- Era version 2
//
// Each case runs with version 2 and the options its `options` makes once (a store, a reach, a table
// of programs); a run that does not end ok leaves the store as it was, so the same options serve
// every run of the case. Keys are long and share long prefixes, values are large, prefixes hold
// many keys: the worst for the store; the reach has the most patterns the limits allow.

const K1000 = (i) => 'k/' + rep('q', 1000) + String(100000 + i).slice(1); // keys of 1,007 characters sharing 1,002
const manyKeys = (n, value) => { const o = {}; for (let i = 0; i < n; i++) o[K1000(i)] = value; return o; };
const bigString = '"' + rep('v', 65534) + '"';
const intList = (n) => { const out = []; for (let i = 0; i < n; i++) out[i] = String(4503599627370496 + i); return '[' + out.join(',') + ']'; };
const smallRecord = (n) => { const out = []; for (let i = 0; i < n; i++) out[i] = '"' + rep('f', 20) + String(10000 + (i * 7919) % 10000) + '":0'; return '{' + out.join(',') + '}'; };
/** A reach of 32 read and 32 write patterns that share 1,002 characters with the keys of K1000 and differ after them; the last holds them. */
const wideReach = () => {
  const read = [], write = [];
  const p = 'k/' + rep('q', 1000);
  for (let i = 0; i < 32; i++) { read[i] = p + 'r' + i + '/*'; write[i] = p + 'w' + i + '/*'; }
  write[31] = p + '*';
  return { read, write };
};
/** 32 read and 32 write patterns with placeholders, of about 300 characters. */
const placeholderReach = () => {
  const read = [], write = [];
  for (let i = 0; i < 32; i++) { read[i] = 'r/' + rep('p', 300) + i + '/{input.who}/{owner}/*'; write[i] = 'w/' + rep('p', 300) + i + '/{input.who}/{owner}/*'; }
  return { read, write };
};
/** 32 read and 32 write patterns `{input.a}/rNN/*`: filled with a party, each as long as the party and 5. */
const partyReach = () => {
  const read = [], write = [];
  for (let i = 0; i < 32; i++) { read[i] = '{input.a}/r' + String(100 + i).slice(1) + '/*'; write[i] = '{input.a}/w' + String(100 + i).slice(1) + '/*'; }
  return { read, write };
};
/** An input whose field a is a party of n characters. */
const partyInput = (n) => () => JSON.stringify({ a: rep('w', n) });
const v2case = (c) => ({ version: 2, ...c });
/** n keys under "~" (the host keeps them: options.hidden) between three that a scan shows. */
const hiddenKeys = (n) => { const o = { 'a': '1', 'b/c': '2', '\u007f': '3' }; for (let i = 0; i < n; i++) o['~k/' + String(100000 + i)] = '0'; return o; };
/** The text of 16 numbers of names of 64 characters, values near the largest integer. */
const manyNumbers = () => { const parts = []; for (let i = 0; i < 16; i++) parts[i] = '"' + rep('n', 62) + String(10 + i) + '":' + (i % 2 ? '-' : '') + '9007199254740991'; return '{' + parts.join(',') + '}'; };
/**
 * 16 allowances (the limit) to the program the run is named after, its name and every thing of 256
 * characters sharing 254 or 255 with the others: each lookup compares long equal names, then things
 * that differ at their end. Strings made apart, so that no comparison is of one string with itself.
 */
const longAllowances = () => {
  const name = rep('n', 256), allowances = [];
  for (let i = 0; i < 16; i++) allowances[i] = { program: rep('n', 255) + 'n', thing: rep('t', 254) + String(10 + i).slice(-2), amount: 9007199254740991 };
  return { name, allowances };
};
const ALL = { write: ['*'] };
const SPIN = 'fn main(input) { return 0; }';

export const WORST_V2 = [
  // the store: read
  v2case({ of: 'READ', id: 'a value of 65,536 characters', options: () => ({ store: { 'k/a': bigString }, reach: ALL }), source: loop('x = read("k/a");', 'let x = 0;') }),
  v2case({ of: 'READ', id: 'a value of 8,000 large integers', options: () => ({ store: { 'k/a': intList(3640) }, reach: ALL }), source: loop('x = read("k/a");', 'let x = 0;') }),
  v2case({ of: 'READ', id: 'a record of 2,000 keys sharing 20 characters', options: () => ({ store: { 'k/a': smallRecord(2000) }, reach: ALL }), source: loop('x = read("k/a");', 'let x = 0;') }),
  v2case({ of: 'READ', id: 'a missing key of 1,007 characters, 2,000 keys sharing 1,002 written in the run', options: () => ({ reach: ALL }), source: `fn main(input) { let p = "k/${rep('q', 1000)}"; for i in range(0, 2000) { write(join([p, i + 10000], ""), 1); } let k = join([p, "zzzzz"], ""); while true { let x = read(k); } return 0; }`, fuel: 10000000 }),
  v2case({ of: 'READ', id: 'a key of 1,007 characters against 64 patterns of 1,000', options: () => ({ store: { [K1000(5)]: '1' }, reach: wideReach() }), input: () => JSON.stringify(K1000(5)), source: loop('x = read(input);', 'let x = 0;') }),
  v2case({ of: 'READ', id: 'a key of the host store, of 1,007 characters, 10,000 keys sharing 1,002', options: () => ({ store: manyKeys(10000, '1'), reach: ALL }), input: () => JSON.stringify(K1000(5000)), source: loop('x = read(input);', 'let x = 0;') }),
  v2case({ of: 'READ', id: 'a key that is not there, the cheapest read', options: () => ({ reach: ALL }), source: loop('x = read("a");', 'let x = 0;') }),
  // write and delete
  v2case({ of: 'WRITE', id: 'a value of 65,536 characters to one key', options: () => ({ reach: ALL }), input: () => bigString, source: loop('write("k/a", input);') }),
  v2case({ of: 'WRITE', id: 'a value of 8,000 large integers to one key', options: () => ({ reach: ALL }), input: () => intList(3640), source: loop('write("k/a", input);') }),
  v2case({ of: 'WRITE', id: 'new keys of 1,007 characters, each first in the overlay', options: () => ({ reach: ALL }), source: `fn main(input) { let p = "k/${rep('q', 1000)}"; let i = 900000; while true { write(join([p, i], ""), 1); i = i - 1; } return 0; }` }),
  v2case({ of: 'WRITE', id: 'a key of 1,007 characters against 32 write patterns of 1,000', options: () => ({ reach: wideReach() }), input: () => JSON.stringify(K1000(5)), source: loop('write(input, 1);') }),
  v2case({ of: 'WRITE', id: 'one small value to one key, again and again', options: () => ({ reach: ALL }), source: loop('write("a", 1);') }),
  v2case({ of: 'WRITE', id: '1,000 keys of 1,007 characters, then ok (the digest of the writes, applied to the store)', options: () => ({ reach: ALL }), source: `fn main(input) { let p = "k/${rep('q', 1000)}"; for i in range(0, 1000) { write(join([p, i + 10000], ""), i); } return 0; }`, fuel: 10000000 }),
  v2case({ of: 'WRITE', id: '1,000 keys of 1,007 characters outside ASCII, then ok', options: () => ({ reach: ALL }), source: `fn main(input) { let p = "k/${rep('ā', 1000)}"; for i in range(0, 1000) { write(join([p, i + 10000], ""), i); } return 0; }`, fuel: 10000000 }),
  v2case({ of: 'DELETE', id: '1,000 keys of 1,007 characters outside ASCII, then ok', options: () => ({ reach: ALL }), source: `fn main(input) { let p = "k/${rep('ā', 1000)}"; for i in range(0, 1000) { delete(join([p, i + 10000], "")); } return 0; }`, fuel: 10000000 }),
  v2case({ of: 'DELETE', id: 'new keys of 1,007 characters, each first in the overlay', options: () => ({ reach: ALL }), source: `fn main(input) { let p = "k/${rep('q', 1000)}"; let i = 900000; while true { delete(join([p, i], "")); i = i - 1; } return 0; }` }),
  v2case({ of: 'DELETE', id: 'one key, again and again', options: () => ({ reach: ALL }), source: loop('delete("a");') }),
  // scan
  v2case({ of: 'SCAN', id: '10,000 keys of 1,007 characters of the host store', options: () => ({ store: manyKeys(10000, '1'), reach: ALL }), source: loop('l = scan("k/", null, 10000);', 'let l = [];') }),
  v2case({ of: 'SCAN', id: '10,000 keys of the host store, all deleted in the run', options: () => ({ store: manyKeys(10000, '1'), reach: ALL }), source: `fn main(input) { for k in scan("k/", null, 10000) { delete(k); } while true { let l = scan("k/", null, 10000); } return 0; }` }),
  v2case({ of: 'SCAN', id: 'pages of one key after a key of 1,007 characters', options: () => ({ store: manyKeys(10000, '1'), reach: ALL }), input: () => JSON.stringify(K1000(5000)), source: loop('l = scan("k/", input, 1);', 'let l = [];') }),
  v2case({ of: 'SCAN', id: 'an empty prefix, the cheapest scan', options: () => ({ reach: ALL }), source: loop('l = scan("z/", null, 10);', 'let l = [];') }),
  // the host's own keys (hidden, the chain's "~"): never fetched, so a scan of "" over many of them costs what a store without them does
  v2case({ of: 'SCAN', id: 'scan("") of a reach of * over 10,000 keys the host keeps (~) and 3 others', options: () => ({ store: hiddenKeys(10000), reach: { read: ['*'] }, hidden: '~' }), source: loop('l = scan("", null, 1024);', 'let l = [];') }),
  v2case({ of: 'SCAN', id: 'scan("") of one key at a time across 10,000 keys the host keeps', options: () => ({ store: hiddenKeys(10000), reach: { read: ['*'] }, hidden: '~' }), source: loop('l = scan("", null, 1); l = scan("", l[0], 1); l = scan("", l[0], 1);', 'let l = [];') }),
  // calls between programs
  v2case({ of: 'XCALL', id: 'calls of a program that returns at once', options: () => ({ programs: { p: { source: SPIN } } }), source: loop('x = call("p", 1);', 'let x = 0;') }),
  v2case({ of: 'XCALL', id: 'calls with an input of 8,000 large integers', options: () => ({ programs: { p: { source: SPIN } } }), input: () => intList(3640), source: loop('x = call("p", input);', 'let x = 0;') }),
  v2case({ of: 'XCALL', id: 'calls returning a record of 2,700 keys', options: () => ({ programs: { p: { source: 'fn main(input) { return input; }' } } }), input: () => smallRecord(2700), source: loop('x = call("p", input);', 'let x = 0;') }),
  v2case({ of: 'XCALL', id: 'a callee of 64 patterns with placeholders under a caller of 64', options: () => ({ caller: 'c' + rep('c', 200), owner: 'o', reach: placeholderReach(), programs: { p: { source: SPIN, reach: placeholderReach(), owner: 'o' + rep('o', 200) } } }), input: () => JSON.stringify({ who: rep('w', 200) }), source: loop('x = call("p", input);', 'let x = 0;') }),
  v2case({ of: 'XCALL', id: 'a chain of 200 programs, again and again', options: () => ({ programs: (() => { const t = {}; for (let i = 0; i < 199; i++) t['p' + i] = { source: `fn main(input) { return call("p${i + 1}", input); }` }; t.p199 = { source: SPIN }; return t; })() }), source: loop('x = call("p0", 1);', 'let x = 0;') }),
  v2case({ of: 'XCALL', id: 'a name of 256 characters that does not resolve, under attempt', options: () => ({ programs: {} }), input: () => JSON.stringify(rep('n', 256)), source: loop('x = attempt(input, 1);', 'let x = 0;') }),
  v2case({ of: 'XTRY', id: 'attempt of a program that writes 100 keys of 1,007 characters and faults', options: () => ({ reach: ALL, programs: { p: { source: `fn main(input) { let p = "k/${rep('q', 1000)}"; for i in range(0, 100) { write(join([p, 99999 - i], ""), 1); } return 1 / 0; }`, reach: ALL } } }), source: loop('x = attempt("p", 1);', 'let x = 0;') }),
  v2case({ of: 'XTRY', id: 'attempt of a program that returns at once', options: () => ({ programs: { p: { source: SPIN } } }), source: loop('x = attempt("p", 1);', 'let x = 0;') }),
  v2case({ of: 'FAIL', id: 'a program that fails at once', source: 'fn main(input) { fail("no"); }' }),
  // who the program is dealing with, and the signer's allowances
  v2case({ of: 'SIGNER', id: 'signer() of 256 characters, again and again', options: () => ({ signer: rep('s', 256) }), source: loop('x = signer();', 'let x = 0;') }),
  v2case({ of: 'SIGNER', id: 'signer() of 64 hex digits, again and again', options: () => ({ signer: rep('a1', 32) }), source: loop('x = signer();', 'let x = 0;') }),
  v2case({ of: 'CALLER', id: 'caller() of 256 characters, again and again', options: () => ({ signer: 's', caller: rep('c', 256) }), source: loop('x = caller();', 'let x = 0;') }),
  v2case({ of: 'CALLER', id: 'caller() in a callee: the name of 256 characters of the program that called it', options: () => ({ name: rep('n', 256), programs: { p: { source: loop('x = caller();', 'let x = 0;') } } }), source: 'fn main(input) { return call("p", 0); }' }),
  v2case({ of: 'ALLOWANCE', id: '16 allowances of names of 256 characters sharing 255, to the program asking, the thing not among them', options: () => longAllowances(), source: loop(`x = allowance("${rep('t', 255)}z");`, 'let x = 0;') }),
  v2case({ of: 'ALLOWANCE', id: 'allowance() with none given', options: () => ({ name: 'p' }), source: loop('x = allowance("coin");', 'let x = 0;') }),
  v2case({ of: 'CONSUME', id: 'consume(thing, 1) of the last of 16 allowances of names of 256 characters', options: () => longAllowances(), source: loop(`x = consume("${rep('t', 254)}25", 1);`, 'let x = 0;'), fuel: 10000000 }),
  v2case({ of: 'CONSUME', id: 'consume(thing, 1) of one allowance, the cheapest', options: () => ({ name: 'p', allowances: [{ program: 'p', thing: 'coin', amount: 9007199254740991 }] }), source: loop('x = consume("coin", 1);', 'let x = 0;'), fuel: 10000000 }),
  // the numbers approved for a thing (16, the most a proposal declares, of names of 64 characters)
  v2case({ of: 'NUMBERS', id: 'numbers() of 16 numbers of names of 64 characters, large values', options: () => ({ numbers: manyNumbers() }), source: loop('x = numbers();', 'let x = 0;') }),
  v2case({ of: 'NUMBERS', id: 'numbers() of none', source: loop('x = numbers();', 'let x = 0;') }),
  v2case({ of: 'resolve', id: 'a program of 64 patterns with placeholders, returning at once', options: () => ({ caller: 'c' + rep('c', 200), owner: 'o', reach: placeholderReach() }), input: () => JSON.stringify({ who: rep('w', 200) }), source: SPIN }),
  v2case({ of: 'resolve', id: '64 patterns filled with a party of 1,019 characters (each 1,024 once filled), returning at once', options: () => ({ reach: partyReach() }), input: partyInput(1019), source: SPIN }),
  v2case({ of: 'resolve', id: '64 patterns and a party of 1,048,568 characters (longer than a key: left out), returning at once', options: () => ({ reach: partyReach() }), input: partyInput(1048568), source: SPIN }),
  v2case({ of: 'resolve', id: 'calls of a program of 64 patterns filled with a party of 1,019 characters', options: () => ({ programs: { p: { source: SPIN, reach: partyReach() } } }), input: partyInput(1019), source: loop('x = call("p", input);', 'let x = 0;') }),
  v2case({ of: 'resolve', id: 'calls of a program of 64 patterns, a party of 200,000 characters (left out)', options: () => ({ programs: { p: { source: SPIN, reach: partyReach() } } }), input: partyInput(200000), source: loop('x = call("p", input);', 'let x = 0;'), fuel: 10000000 }),
  // text and sort
  v2case({ of: 'LENS', id: 'len of a string', source: loop('x = len(s);', `let s = "${rep('s', 1000)}"; let x = 0;`) }),
  v2case({ of: 'JOIN', id: 'join of 16 strings of 65,536 characters', input: () => bigString, source: loop('x = join(l, "");', 'let l = list(16, input); let x = "";'), fuel: 10000000 }),
  v2case({ of: 'JOIN', id: 'join of 1,000 one-character strings', source: loop('x = join(l, ",");', 'let l = list(1000, "a"); let x = "";') }),
  v2case({ of: 'JOIN', id: 'join of 1,000 large integers', source: loop('x = join(l, "");', 'let l = list(1000, -4503599627370496); let x = "";') }),
  v2case({ of: 'JOIN', id: 'join of two strings outside Latin-1', source: loop('x = join(l, "");', `let l = ["${rep('ā', 30000)}", "${rep('é', 30000)}"]; let x = "";`) }),
  v2case({ of: 'SLICE', id: 'slices of 60,000 characters', input: () => bigString, source: loop('x = slice(input, 1, 60001);', 'let x = "";') }),
  v2case({ of: 'SLICE', id: 'slices of one character', input: () => bigString, source: loop('x = slice(input, 7, 8);', 'let x = "";') }),
  v2case({ of: 'COMPARE', id: 'two equal input strings of 500,000 characters', input: () => longPair(500000, 'x'), source: loop('x = compare(s, t);', 'let s = input.a; let t = input.b; let x = 0;') }),
  v2case({ of: 'COMPARE', id: 'two equal strings of 31 characters (no extra fuel)', input: () => longPair(31, 'x'), source: loop('x = compare(s, t); x = compare(1, 2);', 'let s = input.a; let t = input.b; let x = 0;') }),
  v2case({ of: 'SORT', id: '100,000 large integers in reverse', source: loop('x = sort(l);', 'let l = []; for i in range(0, 100000) { push(l, 4503599627370496 - i); } let x = [];'), fuel: 10000000 }),
  v2case({ of: 'SORT', id: '100,000 integers already sorted', source: loop('x = sort(l);', 'let l = []; for i in range(0, 100000) { push(l, i); } let x = [];'), fuel: 10000000 }),
  v2case({ of: 'SORT', id: '1,500 strings of 506 characters sharing 500', input: () => prefixRecord(1500, P500), source: loop('x = sort(k);', 'let k = keys(input.r); let x = [];'), fuel: 10000000 }),
  v2case({ of: 'SORT', id: '20,000 short strings', input: () => prefixRecord(20000, ''), source: loop('x = sort(k);', 'let k = keys(input.r); let x = [];'), fuel: 10000000 }),
  v2case({ of: 'SORT', id: '500 strings of 1,000 characters outside Latin-1 sharing 990', source: `fn main(input) { let p = "${rep('ā', 990)}"; let l = []; for i in range(0, 500) { push(l, join([p, 1000000000 - i * 7], "")); } let x = []; while true { x = sort(l); } return 0; }`, fuel: 10000000 }),
];

// ---------------------------------------------------------------- Era version 3: the path search (paths.js)
//
// Grids kept in the store as paths.js reads them, built here: the largest window (262,144 cells), the goal walled
// off so that every cell is expanded, a maze whose path is the longest, every tile present or none, a key a cell,
// whole rows of large integers a key; smoothing that looks 64 ahead along a long straight path, the straight line
// across the window, the smallest call. Each case calls path again and again until its fuel or memory runs out.

/** The store of a grid: every tile that is not all zero, as paths.js keeps it; cell(x, z) its value. */
export function gridStore({ key = 'g/', cols, rows, tile, per, bits, cell, all = false }) {
  const out = {}, n = tile / per;
  for (let z = 0; z < rows; z++) {
    for (let tc = 0; tc < cols / tile; tc++) {
      const ints = [];
      let any = false;
      for (let i = 0; i < n; i++) {
        let v = 0;
        for (let j = per - 1; j >= 0; j--) { const c = cell(tc * tile + i * per + j, z); v = v * 2 ** bits + c; if (c) any = true; }
        ints.push(v);
      }
      if (any || all) out[key + (z * (cols / tile) + tc)] = '[' + ints.join(',') + ']';
    }
  }
  return out;
}
const v3case = (c) => ({ version: 3, fuel: 2000000, ...c });
const G512 = '{key: "g/", cols: 512, rows: 512, tile: 64, per: 8, bits: 5}';
const READ_G = { read: ['g/*'] };
/** The goal cell (500, 500) walled off by a ring of solid cells two cells around it. */
const walledGoal = (x, z) => (Math.max(Math.abs(x - 500), Math.abs(z - 500)) === 2 ? 1 : 0);
/** Walls on every odd row, open at one end, the other end at the next wall: the longest path there is. */
const maze = (x, z) => (z % 2 === 1 && x !== (z % 4 === 1 ? 511 : 0) ? 1 : 0);
const pathLoop = (grid, ask, pre = '') => `fn main(input) { ${pre} let g = ${grid}; while true { let r = path(g, ${ask}); } return 0; }`;

export const WORST_V3 = [
  v3case({ of: 'PATH', id: 'the goal walled off: every cell of a window of 262,144 expanded, no tile present', options: () => ({ store: gridStore({ cols: 512, rows: 512, tile: 64, per: 8, bits: 5, cell: walledGoal }), reach: READ_G }),
    source: pathLoop(G512, '{from: [5, 5], to: [1001, 1001], unit: 2, win: [0, 0, 511, 511], max: 262144}') }),
  v3case({ of: 'PATH', id: 'the goal walled off: every cell of a window of 262,144 expanded, every tile present', options: () => ({ store: gridStore({ cols: 512, rows: 512, tile: 64, per: 8, bits: 5, cell: walledGoal, all: true }), reach: READ_G }),
    source: pathLoop(G512, '{from: [5, 5], to: [1001, 1001], unit: 2, win: [0, 0, 511, 511], max: 262144}') }),
  v3case({ of: 'PATH', id: 'the goal walled off, every estimate weighed 0 (equal f everywhere: a search by cost alone)', options: () => ({ store: gridStore({ cols: 512, rows: 512, tile: 64, per: 8, bits: 5, cell: walledGoal }), reach: READ_G }),
    source: pathLoop(G512, '{cost: [1000000, 1414214, 0], from: [5, 5], to: [1001, 1001], unit: 2, win: [0, 0, 511, 511], max: 262144}') }),
  v3case({ of: 'PATH', id: 'a maze of 512 x 256: a path of 65,000 waypoints, smoothed 64 ahead', fuel: 10000000, options: () => ({ store: gridStore({ cols: 512, rows: 256, tile: 64, per: 8, bits: 5, cell: maze }), reach: READ_G }),
    source: pathLoop('{key: "g/", cols: 512, rows: 256, tile: 64, per: 8, bits: 5}', '{from: [1, 1], to: [1023, 509], unit: 2, win: [0, 0, 511, 255], max: 262144, smooth: 64}') }),
  v3case({ of: 'PATH', id: 'an open field: a path of 511 waypoints, smoothed 64 ahead (every line clear)', options: () => ({ reach: READ_G }), source: pathLoop(G512, '{cost: [1000, 1000, 1000], from: [1, 1], to: [1023, 601], unit: 2, win: [0, 0, 511, 511], max: 262144, smooth: 64}') }),
  v3case({ of: 'PATH', id: 'the straight line across a window of 262,144, every tile present', options: () => ({ store: gridStore({ cols: 512, rows: 512, tile: 64, per: 8, bits: 5, cell: () => 0, all: true }), reach: READ_G }),
    source: pathLoop(G512, '{from: [1, 1], to: [1023, 1021], unit: 2, win: [0, 0, 511, 511], max: 0, line: true}') }),
  v3case({ of: 'PATH', id: 'a key a cell: a window of 64 x 64, every cell a store read', options: () => ({ store: gridStore({ cols: 64, rows: 64, tile: 1, per: 1, bits: 1, cell: (x, z) => (x === 40 && z > 0 ? 1 : 0), all: true }), reach: READ_G }),
    source: pathLoop('{key: "g/", cols: 64, rows: 64, tile: 1, per: 1, bits: 1}', '{from: [1, 1], to: [127, 1], unit: 2, win: [0, 0, 63, 63], max: 4096, line: true, smooth: 64}') }),
  v3case({ of: 'PATH', id: 'whole rows a key: 64 rows of 4,096 cells, 512 large integers a tile', options: () => ({ store: gridStore({ cols: 4096, rows: 64, tile: 4096, per: 8, bits: 5, cell: (x, z) => (x === 2000 && z < 63 ? 1 : (x * 7 + z) % 5 === 0 ? 3 : 0), all: true }), reach: READ_G }),
    source: pathLoop('{key: "g/", cols: 4096, rows: 64, tile: 4096, per: 8, bits: 5}', '{from: [1, 1], to: [8189, 1], unit: 2, win: [0, 0, 4095, 63], max: 262144, pass: [0, 3]}') }),
  v3case({ of: 'PATH', id: 'the smallest call: from and to in one cell, the line first', options: () => ({ reach: READ_G }), source: pathLoop('{key: "g/", cols: 8, rows: 8, tile: 8, per: 8, bits: 5}', '{from: [1, 1], to: [1, 1], unit: 2, win: [0, 0, 0, 0], max: 0, line: true}') }),
  v3case({ of: 'PATH', id: 'the largest question: every field, 16 values passed, nothing paid beyond the fixed price', source: pathLoop('{key: "g/", cols: 8, rows: 8, tile: 8, per: 8, bits: 5}', '{cost: [1000, 1414, 1000], from: [1, 1], fuel: 0, goal: [7, 7], line: true, max: 64, pass: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], smooth: 64, start: [0, 0], to: [15, 15], unit: 2, win: [0, 0, 7, 7]}') }),
];

// ---------------------------------------------------------------- Era version 4: fuel(), the decimals, the long-key price
//
// fuel() alone; the decimals on their longest ways (a binade crossed by a sum, a difference normalized by every step of
// the shift, the exact rounding of a tie, zeros); and the lookups of a long key that version 4 prices by its length:
// the case the scale study found (has with a literal key of 60,000 characters against a key of an input outside
// Latin-1) and the two its checker added (blockchain/study/scale/engine/CHECK.md, "Long keys in other operations": a key
// that the host keeps two characters wide although every character is Latin-1, a slice of a wider string, looked up by
// has and by r[x] in a record of one key of one-byte characters), each at version 2 (the price before, within the
// factor) and at version 4 (the price of version 4), and the same key read by get and set again.

const T52 = 4503599627370496, MX53 = 9007199254740991;
const v4case = (c) => ({ version: 4, ...c });
const K60 = rep('k', 60000);
/** The checker's input: a of 60,000 characters and one outside Latin-1 (so slices of it are two-byte strings), r a record of one key of K60. */
const twoByteInput = () => JSON.stringify({ a: K60 + 'ā', r: { [K60]: 1 } });
const SLICED = 'let r = input.r; let x = slice(input.a, 0, 60000);';
/** r: n one-byte keys of L characters sharing their first L - 6; a: the last of them and one character outside Latin-1. */
const prefixInput = (n, L) => () => {
  const p = rep('k', L - 6), r = {};
  for (let i = 0; i < n; i++) r[p + (100000 + i)] = i;
  return JSON.stringify({ r, a: p + (100000 + n - 1) + 'ā' });
};
export const WORST_V4 = [
  v4case({ of: 'FUEL', id: 'fuel() again and again', source: loop('x = fuel();', 'let x = 0;') }),
  v4case({ of: 'FCMP', id: 'fcmp of two decimals of one exponent, the mantissas compared', source: loop('c = fcmp(a, b); c = fcmp(b, a);', `let a = [${T52 + 1}, 52]; let b = [${T52 + 2}, 52]; let c = 0;`) }),
  v4case({ of: 'FCMP', id: 'fcmp of zero and a decimal', source: loop('c = fcmp(a, b); c = fcmp(b, a);', `let a = [0, 0]; let b = [${MX53}, -1099511627776]; let c = 0;`) }),
  v4case({ of: 'FADD', id: 'fadd that crosses a binade (shift 1, the mantissas at their largest)', source: loop('x = fadd(a, b);', `let a = [${MX53}, 52]; let b = [${MX53}, 53]; let x = a;`), fuel: 10000000 }),
  v4case({ of: 'FADD', id: 'fadd of one exponent, a tie rounded to even', source: loop('x = fadd(a, b);', `let a = [${T52 + 1}, 52]; let b = [${T52 + 2}, 52]; let x = a;`), fuel: 10000000 }),
  v4case({ of: 'FADD', id: 'fadd shifted 53 (the tie of the last bit)', source: loop('x = fadd(a, b);', `let a = [${T52 + 1}, 0]; let b = [${T52}, 53]; let x = a;`), fuel: 10000000 }),
  v4case({ of: 'FSUB', id: 'fsub shifted 1 that leaves 1, normalized by every step', source: loop('x = fsub(a, b);', `let a = [${T52}, 52]; let b = [${MX53}, 53]; let x = a;`), fuel: 10000000 }),
  v4case({ of: 'FSUB', id: 'fsub of one exponent that leaves 1, normalized by every step', source: loop('x = fsub(a, b);', `let a = [${T52 + 1}, 52]; let b = [${T52}, 52]; let x = a;`), fuel: 10000000 }),
  v4case({ of: 'FSUB', id: 'fsub shifted 53, the mantissa at its smallest', source: loop('x = fsub(a, b);', `let a = [${T52}, 0]; let b = [${3 * 2 ** 51}, 53]; let x = a;`), fuel: 10000000 }),
  v4case({ of: 'FADD FSUB', id: 'fadd and fsub until memory runs out', source: loop('x = fadd(a, b); x = fsub(a, b);', `let a = [${T52 + 7}, 40]; let b = [${T52 + 3}, 47]; let x = a;`) }),
  // the long keys: version 2 (the earlier price) and version 4 (the new one)
  v2case({ of: 'HAS', id: 'has(r, x): a key of 60,000 that the host keeps two-byte, against a one-byte key (version 2)', input: twoByteInput, source: loop('b = has(r, x);', SLICED + ' let b = true;') }),
  v2case({ of: 'GETI', id: 'r[x]: a key of 60,000 that the host keeps two-byte, against a one-byte key (version 2)', input: twoByteInput, source: loop('v = r[x];', SLICED + ' let v = 0;') }),
  v4case({ of: 'HAS', id: 'has(r, x): a key of 60,000 that the host keeps two-byte, against a one-byte key (version 4)', input: twoByteInput, source: loop('b = has(r, x);', SLICED + ' let b = true;') }),
  v4case({ of: 'GETI', id: 'r[x]: a key of 60,000 that the host keeps two-byte, against a one-byte key (version 4)', input: twoByteInput, source: loop('v = r[x];', SLICED + ' let v = 0;') }),
  v4case({ of: 'GET', id: 'get(r, x, 0): a key of 60,000 that the host keeps two-byte (version 4)', input: twoByteInput, source: loop('v = get(r, x, 0);', SLICED + ' let v = 0;') }),
  v4case({ of: 'SETI', id: 'r[x] = 1: a key of 60,000 that the host keeps two-byte, set again (version 4)', input: twoByteInput, source: loop('r[x] = 1;', SLICED) }),
  v4case({ of: 'HAS', id: 'a literal key of 60,000 characters against a key of an input outside Latin-1 (version 4)', input: () => '{"r":{"' + K60 + '":1},"z":"ā"}', source: loop(`b = has(r, "${K60}");`, 'let r = input.r; let b = true;') }),
  // the fix pass's cases: a short key that the host keeps as a slice of a two-byte string (13 characters or more), in a
  // record of many one-byte keys sharing its prefix (every compare of the search goes the host's slow way, whatever its
  // length): 5.3 times the ordinary unit at version 3's price in a record of 30,000 (8,000 here: the same 13 compares,
  // a smaller input to read)
  ...[[13, 'HAS', 'b = has(r, x); ', 'let b = true;'], [16, 'GETI', 'v = r[x]; ', 'let v = 0;'], [64, 'HAS', 'b = has(r, x); ', 'let b = true;']].map(([L, of, body, pre]) =>
    v4case({ of, id: `${of === 'HAS' ? 'has(r, x)' : 'r[x]'}: a sliced key of ${L} two-byte characters in a record of 8,000 one-byte keys sharing its prefix`, fuel: 4000000, input: prefixInput(8000, L), source: loop(rep(body, 8), `let r = input.r; let x = slice(input.a, 0, ${L}); ${pre}`) })),
  v4case({ of: 'SETI', id: 'r[x] = 1: a sliced key of 13 two-byte characters in a record of 8,000 one-byte keys sharing its prefix, set again', fuel: 4000000, input: prefixInput(8000, 13), source: loop(rep('r[x] = 1; ', 8), 'let r = input.r; let x = slice(input.a, 0, 13);') }),
  v4case({ of: 'HAS', id: 'has(r, x): a sliced key of 16 two-byte characters in a record of 100 one-byte keys sharing its prefix', input: prefixInput(100, 16), source: loop(rep('b = has(r, x); ', 8), 'let r = input.r; let x = slice(input.a, 0, 16); let b = true;') }),
];
/**
 * The cases of earlier versions whose work version 4 prices otherwise (the long keys): left out of the worst of
 * version 4 (price-measure.js worstV4), each with its version 4 case in WORST_V4. They stay in the test at their own
 * version's price, within the factor.
 */
export const REPRICED_IN_V4 = [
  'a literal key of 60,000 characters against a key of an input outside Latin-1',
  'has(r, x): a key of 60,000 that the host keeps two-byte, against a one-byte key (version 2)',
  'r[x]: a key of 60,000 that the host keeps two-byte, against a one-byte key (version 2)',
];

// ---------------------------------------------------------------- Era version 5: the program's own name, a key that is there, messages
//
// Each case is a program "a.p" with a store (its own keys) and `before` (every other key, as the last block left it).
// What the chain does with a message outside the box (the queue, its keys written and hashed) is measured on a chain by
// messages-price.test.js; here, what the box does.

const V5_NAME = 'a.p', LONG_NAME = 'a.' + rep('n', 62);
const V5_REACH = { read: ['*'], write: ['{self}/*'] };
const v5case = ({ options = () => ({}), ...c }) => ({ version: 5, ...c, options: () => ({ name: V5_NAME, reach: V5_REACH, ...options() }) });
const TAKER5 = 'fn main(x) { return 0; }', FREE_INBOX = { fuel: 0 };
const taker = (inbox = FREE_INBOX) => ({ [LONG_NAME]: { era: 5, reach: V5_REACH, inbox, source: TAKER5 }, k: { era: 5, reach: V5_REACH, inbox, source: 'view fn v(x) { return x; } entry fn e(x) { return x; } fn main(x) { return 0; }' } });
const manyThings = (n) => { const out = []; for (let i = 0; i < n; i++) out.push({ program: 'k', thing: 't' + (1000 + i), amount: 1000000 }); return out; };
const letters = (n, value, extra = {}) => { const out = []; for (let i = 0; i < n; i++) out.push({ block: 1, carry: [], from: LONG_NAME, fuel: 100000, number: i + 1, payer: null, value, ...extra }); return out; };
const twoStores = () => {
  const store = {}, before = {};
  for (let i = 0; i < 2000; i++) { store['a.p/' + (10000 + i)] = '1'; before['a.p/' + (10000 + i)] = '0'; before['a.o/' + (10000 + i)] = '1'; before['a.q/' + (10000 + i)] = '1'; }
  return { store, before };
};
export const WORST_V5 = [
  v5case({ of: 'SELF', id: 'self() of a name of 256 characters', source: loop('x = self();', 'let x = 0;'), options: () => ({ name: rep('n', 256) }) }),
  v5case({ of: 'SELF', id: 'self() of a short name', source: loop('x = self();', 'let x = 0;') }),
  v5case({ of: 'EXISTS', id: 'exists of a key of 1,024 characters that is not there', source: loop(`x = exists("${rep('k', 1024)}");`, 'let x = 0;') }),
  v5case({ of: 'EXISTS', id: 'exists of a short key of another program', source: loop('x = exists("b");', 'let x = 0;'), options: () => ({ before: { b: '[1]' } }) }),
  v5case({ of: 'READ', id: 'read of another program\'s key, as the last block left it', source: loop('x = read("b");', 'let x = 0;'), options: () => ({ before: { b: '1' } }) }),
  v5case({ of: 'SCAN', id: 'scan across the program\'s own keys and the others\' (two stores), one key a time', source: loop('a = scan("a.", "a.o/11999", 1); a = scan("a.", "a.p/11999", 1);', 'let a = 0;'), options: twoStores }),
  v5case({ of: 'SCAN', id: 'scan across the program\'s own keys and the others\' (two stores), 3,000 keys a time', source: loop('a = scan("a.", "a.o/11500", 3000);', 'let a = 0;'), options: twoStores }),
  v5case({ of: 'SEND', id: 'send of a small value to a program that asks nothing to take it', source: loop('send("k", 1, null);'), options: () => ({ programs: taker() }) }),
  v5case({ of: 'SEND', id: 'send to a long name', source: loop(`send("${LONG_NAME}", 1, null);`), options: () => ({ programs: taker() }) }),
  v5case({ of: 'SEND', id: 'send to a name that no program has', source: loop('send("nobody", 1, null);') }),
  v5case({ of: 'SEND', id: 'send of a text of 60,000 characters', source: loop('send("k", t, null);', `let t = "${rep('é', 60000)}";`), options: () => ({ programs: taker() }) }),
  v5case({ of: 'SEND', id: 'send of a list of 20,000 integers', source: loop('send("k", l, null);', 'let l = list(20000, 7);'), options: () => ({ programs: taker() }) }),
  v5case({ of: 'SEND', id: 'send that carries 16 things', source: loop('send("k", 1, c);', 'let c = {}; for i in range(1000, 1016) { c[join(["t", i], "")] = 1; }'), options: () => ({ programs: taker(), allowances: manyThings(16) }) }),
  v5case({ of: 'SEND', id: 'a send that fails under attempt is undone, again and again', source: `fn s(x) { send("k", 1, null); fail("no"); } fn main(input) { let r = 0; while true { r = attempt("s", 1); } return r; }` }),
  v5case({ of: 'SENT', id: 'sent(n) of a message the last blocks left', source: loop('x = sent(3);', 'let x = 0;'), options: () => ({ sent: { last: 6, known: 5, fate: { 3: { reason: 365, state: 'refused' } } } }) }),
  v5case({ of: 'SENT', id: 'sent(n) of a program with a name of 256 characters', source: loop('x = sent(3);', 'let x = 0;'), options: () => ({ name: rep('n', 256), sent: { last: 6 } }) }),
  v5case({ of: 'STAMP', id: 'stamp() while a message is applied', source: `entry fn take(x) { let s = 0; while true { s = stamp(); } return 0; } ${TAKER5}`, options: () => ({ entry: 'take', deliver: letters(1, '1', { fuel: 2000000 }) }) }),
  v5case({ of: 'STAMP', id: 'stamp() of a sender and a payer of long names', source: `entry fn take(x) { let s = 0; while true { s = stamp(); } return 0; } ${TAKER5}`, options: () => ({ entry: 'take', deliver: letters(1, '1', { fuel: 2000000, from: rep('s', 256), payer: rep('p', 256) }) }) }),
  v5case({ of: 'deliver', id: '4,096 messages of one integer applied in one run, each doing nothing', source: `entry fn take(x) { return 0; } ${TAKER5}`, options: () => ({ entry: 'take', deliver: letters(4096, '1', { fuel: 2000 }) }) }),
  v5case({ of: 'deliver', id: '4,096 messages applied in one run by an entry whose reach has 32 patterns with {self}', source: `entry fn take(x) { return 0; } ${TAKER5}`, options: () => { const read = []; for (let i = 0; i < 32; i++) read.push('{self}/' + i + '/*'); return { reach: { read, write: ['{self}/*'] }, entry: 'take', deliver: letters(4096, '1', { fuel: 2000 }) }; } }),
  v5case({ of: 'deliver', id: '16 messages of 60,000 characters applied in one run', source: `entry fn take(x) { return 0; } ${TAKER5}`, options: () => ({ entry: 'take', deliver: letters(16, JSON.stringify(rep('é', 60000)), { fuel: 600000 }) }) }),
  v5case({ of: 'XCALL', id: 'a pure call of another program, again and again', source: loop('x = call("k:v", 1);', 'let x = 0;'), options: () => ({ programs: taker() }) }),
  v5case({ of: 'XTRY', id: 'attempt of a call that may write, refused (219), again and again', source: loop('x = attempt("k:e", 1);', 'let x = 0;'), options: () => ({ programs: taker() }) }),
];

// ---------------------------------------------------------------- Era version 6: live links, slots, the block's number
//
// Each case is the program "a.p" with a link that stands with "k" and one that waits with LONG_NAME. What the chain does
// with an ask, a link and a group outside the box is measured on a chain by links-price.test.js.

const v6case = ({ options = () => ({}), ...c }) => ({ version: 6, ...c, options: () => ({ name: V5_NAME, reach: V5_REACH, links: { 'a.p k': 'stands', ['a.p ' + LONG_NAME]: 'waits' }, ...options() }) });
const MATE6 = 'view fn v(x) { return x; } entry fn e(x) { return x; } entry fn w(x) { write("k/x", 1); return x; } entry fn s(x) { return send("k", 1, null); } entry fn bad(x) { write("k/x", 1); fail("no"); } entry fn put(x) { return x; } entry fn putw(x) { write(join(["k/b/", caller(), "/x"], ""), 1); return x; } fn main(x) { return 0; }';
const mates = (extra = {}) => { const e = { era: 6, reach: V5_REACH, inbox: FREE_INBOX, source: MATE6, ...extra }; return { k: e, [LONG_NAME]: e }; };
const places = (n) => { const out = []; for (let i = 0; i < n; i++) out.push('{self}/' + (i === 0 ? 'b' : rep(String(i), 200)) + '/{slot}/*'); return out; };
const slotted = (n) => ({ entries: { put: { write: places(n) }, putw: { write: ['{self}/b/{slot}/*'] } } });
const v6programs = (extra) => () => ({ programs: mates(extra) });
/** The program's own keys with four places of slots among them, live and as the last block left them. */
const fourPlaces = () => {
  const store = {}, before = {};
  for (let i = 0; i < 400; i++) for (const p of ['b/', 'c', 'd/', 'e', 'f/', 'g']) { store['a.p/' + p + (10000 + i)] = '1'; before['a.p/' + p + (10000 + i)] = '0'; }
  return { store, before, entries: { put: { write: ['{self}/b/{slot}/*', '{self}/d/{slot}/*', '{self}/f/{slot}/*', '{self}/h/{slot}/*'] } } };
};
const PUT6 = 'entry fn put(x) { return 0; } ';
export const WORST_V6 = [
  v6case({ of: 'HEIGHT', id: 'height() again and again', source: loop('x = height();', 'let x = 0;') }),
  v6case({ of: 'LINKED', id: 'linked() of a short name', source: loop('x = linked("k");', 'let x = 0;') }),
  v6case({ of: 'LINKED', id: 'linked() of a name of 64 characters that no program has', source: loop(`x = linked("b.${rep('z', 62)}");`, 'let x = 0;') }),
  v6case({ of: 'LINK', id: 'link() with a program that asks nothing to decide', source: loop('link("k");'), options: v6programs({ links: { fuel: 0 } }) }),
  v6case({ of: 'LINK', id: 'link() with a name that no program has', source: loop('link("nobody");') }),
  v6case({ of: 'UNLINK', id: 'unlink() again and again', source: loop('unlink("k");') }),
  v6case({ of: 'UNLINK', id: 'unlink() of a long name', source: loop(`unlink("${LONG_NAME}");`) }),
  v6case({ of: 'SEND', id: 'send of a small value to a program that asks nothing to take it (version 6)', source: loop('send("k", 1, null);'), options: v6programs() }),
  v6case({ of: 'SEND', id: 'send that carries 16 things of names of 64 characters (version 6)', source: loop('send("k", 1, c);', `let c = {}; for i in range(1000, 1016) { c[join(["${rep('t', 60)}", i], "")] = 1; }`),
    options: () => ({ programs: mates(), allowances: manyThings(16).map((a) => ({ ...a, thing: rep('t', 60) + a.thing.slice(1) })) }) }),
  v6case({ of: 'XCALL', id: 'a writing call along a link, its callee doing nothing', source: loop('x = call("k:e", 1);', 'let x = 0;'), options: v6programs() }),
  v6case({ of: 'XCALL', id: 'a writing call along a link, its callee writing a key', source: loop('x = call("k:w", 1);', 'let x = 0;'), options: v6programs() }),
  v6case({ of: 'XCALL', id: 'a writing call along a link, its callee sending', source: loop('x = call("k:s", 1);', 'let x = 0;'), options: v6programs() }),
  v6case({ of: 'XTRY', id: 'attempt along a link, what the callee wrote undone', source: loop('x = attempt("k:bad", 1);', 'let x = 0;'), options: v6programs() }),
  v6case({ of: 'XTRY', id: 'attempt along a link that waits, refused (219)', source: loop(`x = attempt("${LONG_NAME}:e", 1);`, 'let x = 0;'), options: v6programs() }),
  v6case({ of: 'XCALL', id: 'a slot entry that does nothing, of a program with one place', source: loop('x = call("k:put", 1);', 'let x = 0;'), options: v6programs(slotted(1)) }),
  v6case({ of: 'XCALL', id: 'a slot entry of a program with four places of long names', source: loop('x = call("k:put", 1);', 'let x = 0;'), options: v6programs(slotted(4)) }),
  v6case({ of: 'XCALL', id: 'a slot entry that writes its caller\'s slot', source: loop('x = call("k:putw", 1);', 'let x = 0;'), options: v6programs(slotted(1)) }),
  v6case({ of: 'SCAN', id: 'scan across four places of slots, one key a time', source: PUT6 + loop('a = scan("a.p/", "a.p/g10398", 1); a = scan("a.p/", "a.p/b/10399", 1);', 'let a = 0;'), options: fourPlaces }),
  v6case({ of: 'SCAN', id: 'scan across four places of slots, 2,400 keys a time', source: PUT6 + loop('a = scan("a.p/", null, 3000);', 'let a = 0;'), options: fourPlaces }),
  v6case({ of: 'WRITE', id: 'a write beside four places of slots of long names', source: PUT6 + loop('write("a.p/x", 1);'), options: () => ({ entries: { put: { write: places(4) } } }) }),
];
