// The price cases the check added (CHECK.md P1, P2 and the calls of its "found nothing" list): work the price
// test's cases (blockchain/test/price-cases.js) do not have. Plain module: Node and a browser worker.
//   attackRun({ base, samples, sets })  -> {o1, o2 (the ordinary unit before and after, ns), rows: [{id, set, ns, fuel, ending}]}
//   sets: 'names' (a field name of 13 characters or more: the compiler keeps it as a slice of the source),
//         'text' (compare, == and sort of slices of a wide input against one-byte strings),
//         'calls' (large and wide values across a call, and through the store)
import { boxOf, perUnit, ordinary } from './bench.js';
const rep = (s, n) => s.repeat(n);
const loop = (body, pre = '') => `fn main(input) { ${pre} while true { ${body} } return 0; }`;
const U8 = (s) => rep(s, 8);
const letters = (n, seed = 1) => { let s = '', x = seed; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) % 2147483648; s += String.fromCharCode(97 + (x >> 16) % 26); } return s; };
const rec = (n, pre, wide) => () => { const r = {}; for (let i = 0; i < n; i++) r[pre + String(100000 + i)] = i; return JSON.stringify(wide ? { r, z: '\u0101' } : { r }); };
const CALLEE = 'entry fn echo(x) { return x; } fn main(input) { return 0; }';

export function cases(box) {
  const out = [];
  const add = (set, c) => out.push({ version: 4, set, ...c });
  for (const n of [100, 8000]) {
    const key = 'kkkkkkkkkk' + String(100000 + (n >> 1));
    add('names', { id: `r.f x8: a name of 16, a record of ${n} keys from a one-byte input`, input: rec(n, 'kkkkkkkkkk', false), source: loop(U8(`x = r.${key}; `), 'let r = input.r; let x = 0;'), fuel: 4000000 });
    add('names', { id: `r.f x8: a name of 16, a record of ${n} keys from an input with a wide character`, input: rec(n, 'kkkkkkkkkk', true), source: loop(U8(`x = r.${key}; `), 'let r = input.r; let x = 0;'), fuel: 4000000 });
    add('names', { id: `r.f x8: a name of 16, a record of ${n} keys built by the program (joined keys)`, input: () => 'null', source: loop(U8(`x = r.${key}; `), `let r = {}; for i in range(0, ${n}) { r[join(["kkkkkkkkkk", 100000 + i], "")] = i; } let x = 0;`), fuel: 4000000 });
    add('names', { id: `r["..."] x8: a string literal of 16, a record of ${n} keys from a one-byte input`, input: rec(n, 'kkkkkkkkkk', false), source: loop(U8(`x = r["${key}"]; `), 'let r = input.r; let x = 0;'), fuel: 4000000 });
    add('names', { id: `r.f x8: a name of 12 (below the host's slice length), a record of ${n} keys from a one-byte input`, input: rec(n, 'kkkkkk', false), source: loop(U8(`x = r.kkkkkk${100000 + (n >> 1)}; `), 'let r = input.r; let x = 0;'), fuel: 4000000 });
    add('names', { id: `has(r, x) x8: x a joined key of 16, a record of ${n} keys from an input with a wide character`, input: rec(n, 'kkkkkkkkkk', true), source: loop(U8('b = has(r, x); '), `let r = input.r; let x = join(["kkkkkkkkkk", ${100000 + (n >> 1)}], ""); let b = true;`), fuel: 4000000 });
  }
  for (const L of [13, 20, 31]) add('text', { id: `compare x8: a slice of ${L} of a wide input against a one-byte string of the same text`, input: () => JSON.stringify({ a: rep('k', 40) + '\u0101', b: rep('k', 40) }), source: loop(U8('x = compare(s, t); '), `let s = slice(input.a, 0, ${L}); let t = slice(input.b, 0, ${L}); let x = 0;`) });
  add('text', { id: 'compare x8: two slices of 31 of two wide inputs, equal', input: () => JSON.stringify({ a: rep('k', 40) + '\u0101', b: rep('k', 40) + '\u0102' }), source: loop(U8('x = compare(s, t); '), 'let s = slice(input.a, 0, 31); let t = slice(input.b, 0, 31); let x = 0;') });
  add('text', { id: '== x8: a slice of 31 of a wide input against a one-byte string of the same text', input: () => JSON.stringify({ a: rep('k', 40) + '\u0101', b: rep('k', 40) }), source: loop(U8('x = s == t; '), 'let s = slice(input.a, 0, 31); let t = slice(input.b, 0, 31); let x = true;') });
  for (const L of [13, 16, 31]) add('text', { id: `sort: 4,000 slices of ${L} of a wide input (letters a to z), again and again`, input: () => JSON.stringify({ a: letters(4100) + '\u0101' }), source: `fn main(input) { let l = []; for i in range(0, 4000) { push(l, slice(input.a, i, i + ${L})); } let x = []; while true { x = sort(l); } return 0; }`, fuel: 10000000 });
  add('text', { id: 'sort: 4,000 slices of 16, half of a wide input, half of a one-byte input', input: () => { const t = letters(2100); return JSON.stringify({ a: t + '\u0101', b: t }); }, source: 'fn main(input) { let l = []; for i in range(0, 2000) { push(l, slice(input.a, i, i + 16)); push(l, slice(input.b, i, i + 16)); } let x = []; while true { x = sort(l); } return 0; }', fuel: 10000000 });
  const cal = box.compile(CALLEE, 4);
  const progs = () => ({ name: 'top', programs: { callee: { program: cal.program, reach: { read: [], write: [] }, owner: 'bob' } } });
  add('calls', { id: 'call: 200 strings of 50 characters outside Latin-1, there and back', input: () => JSON.stringify({ l: Array.from({ length: 200 }, (_, i) => rep('\u0101', 49) + String.fromCharCode(0x100 + i)) }), options: progs, source: loop('x = call("callee:echo", l);', 'let l = input.l; let x = [];'), fuel: 4000000 });
  add('calls', { id: 'call: a record of 500 keys of 60 sharing 54, from a wide input, there and back', input: () => { const r = {}; for (let i = 0; i < 500; i++) r[rep('k', 54) + String(100000 + i)] = i; return JSON.stringify({ r, z: '\u0101' }); }, options: progs, source: loop('x = call("callee:echo", r);', 'let r = input.r; let x = {};'), fuel: 4000000 });
  add('calls', { id: 'call: a list nested 63 deep, there and back', input: () => 'null', options: progs, source: loop('x = call("callee:echo", l);', 'let l = [1]; for i in range(0, 62) { l = [l, i]; } let x = [];'), fuel: 4000000 });
  add('calls', { id: 'write and read: a record of 300 keys of 200 characters outside Latin-1 sharing 190', input: () => 'null', options: () => ({ reach: { read: ['*'], write: ['*'] } }), source: loop('write("v", r); x = read("v");', `let r = {}; for i in range(0, 300) { r[join(["${rep('\u0101', 190)}", 1000000000 + i], "")] = i; } let x = {};`), fuel: 4000000 });
  return out;
}
export async function attackRun({ base = '', samples, sets = ['names', 'text'] }) {
  const box = await boxOf(base);
  const o1 = ordinary(box, samples);
  const rows = cases(box).filter((c) => sets.includes(c.set)).map((c) => ({ set: c.set, ...perUnit(box, c) }));
  const o2 = ordinary(box, samples);
  return { o1: o1.ns, o2: o2.ns, rows };
}
