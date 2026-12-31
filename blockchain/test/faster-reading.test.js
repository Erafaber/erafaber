// What a text of the store reads as is kept (src/values.js reading(), blockchain/CONTRACT.md row 12d): no result depends on it. The same programs on values read for the first time, read before, and let go since,
// on every budget; what a run does to a value it read reaches nobody else; what is refused is never kept; and what is kept is bounded, whatever a program does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, run, MemoryStore } from '../src/box.js';
import { ENDING } from '../src/codes.js';
import { LIMITS, READINGS } from '../src/limits.js';
import { Rec, Stop, copyValue, forgetReadings, measureResult, readInput, reading, readingsKept, writeResult } from '../src/values.js';
import { many } from './faster-cases.js';

const rep = (s, n) => s.repeat(n), ALL = { read: ['*'], write: ['*'] };
/** Everything kept is thrown out by others: strings that would fill what may be kept once and a half, so that they throw one another out too. */
const OTHERS = Array.from({ length: 12 }, (_, i) => Buffer.from('"' + rep('w', 65000) + (100 + i) + '"').toString('latin1')), throwOut = () => { for (const t of OTHERS) reading(t); };
/** The run two or three times over: its values read for the first time, read before, and let go since. */
const ways = (go) => { forgetReadings(); const first = go(), second = go(); throwOut(); return [first, second, go()]; };

const DEEP = '{"list":[1,{"in":[{"a":1,"b":[2,3]},[]],"z":null},"text of some length"],"n":7,"who":"x"}';
const CHANGE = `fn main(input) {
  let v = read("a");
  v.n = 8; v.aa = [1]; v.zz = {}; v.list[0] = "other"; push(v.list, v.n);
  let r = v.list[1]; r["in"][0].b[1] = 99; push(r["in"][0].b, "more"); r["in"][0].c = true; r["new"] = 1; push(r["in"][1], 5); r.z = 0;
  return [v, read("a")];
}`;
const store = { a: DEEP, b: DEEP, c: '[' + rep('{"k":[1,2,3],"name":"a longer name than that"},', 6) + '0]', d: '-12', e: '"a \\u0101 text \\"quoted\\""', f: 'true', g: '[]', h: '{}' };
const grid = '{key: "g/", cols: 8, rows: 4, tile: 4, per: 4, bits: 5}', ask = '{from: [5, 5], to: [75, 35], unit: 10, win: [0, 0, 7, 3], max: 200}';
/** Small programs, on every budget from nothing to what they need. */
const SMALL = [
  ['reads of every kind', 'fn main(input) { return [read("d"), read("e"), read("f"), read("g"), read("h"), read("none")]; }', { version: 2 }],
  ['one value read, changed and read again', CHANGE, { version: 2 }],
  ['two keys of one text', 'fn main(input) { let x = read("a"); x.n = 1; let y = read("b"); return [x.n, y.n]; }', { version: 2 }],
  ['a value written and read in the same run', 'fn main(input) { let x = read("a"); x.n = 1; write("a", x); let y = read("a"); y.n = 2; write("a", y); delete("b"); return [read("a").n, read("b")]; }', { version: 2 }],
  ['a call that is given a value and changes it', 'fn main(input) { let x = read("a"); let y = call("p", x); return [x.list[0], y.list[0], len(y.list)]; }', { programs: { p: { source: 'fn main(input) { input.list[0] = "p"; push(input.list, read("a").n); return input; }', reach: { read: ['a'] } } }, version: 2 }],
  ['attempts that end in a fault after a read', 'fn main(input) { let x = attempt("p", 1); let y = read("a"); return [x.reason, y.n]; }', { programs: { p: { source: 'fn main(input) { let x = read("a"); x.n = 3; write("a", x); return x.none; }', reach: ALL } }, version: 2 }],
  ['its numbers', 'fn main(input) { let n = numbers(); n.x = 9; return [n.x, numbers().x]; }', { numbers: '{"x":1,"y":2}', version: 2 }],
  ['a path over tiles of the store', `fn main(input) { return path(${grid}, ${ask}); }`, { store: { 'g/2': '[1024]', 'g/3': '[33]', 'g/5': '[1]' }, version: 3 }],
  ['the World as the last block left it', 'fn main(input) { let x = read("o/a"); x.n = 1; let y = read("me/a"); y.n = 2; write("me/a", y); return [read("o/a").n, read("me/a").n]; }', { before: { 'me/a': '{"n":5}', 'o/a': DEEP }, name: 'me', store: { 'me/a': DEEP, 'o/a': '{"n":4}' }, version: 5 }],
];
const optionsOf = (o, fuel, memory) => { const { store: s = store, before, ...more } = o; return { fuel, memory, reach: ALL, ...more, store: new MemoryStore(s), ...(before ? { before: new MemoryStore(before) } : {}) }; };

for (const [name, source, o] of SMALL) test(`the same on every budget, whether the texts were read before or not: ${name}`, () => {
  const p = compile(source, o.version); assert.ok(p.ok, p.text);
  const go = (fuel, memory) => ways(() => run(p.program, 'null', optionsOf(o, fuel, memory))), whole = go(1000000, 1000000);
  assert.equal(whole[0].ending, ENDING.ok, whole[0].text); assert.deepEqual(whole[1], whole[0]); assert.deepEqual(whole[2], whole[0]);
  const { fuel, memory } = whole[0], seen = new Set();
  for (let f = 0; f <= fuel; f++) { const [a, b, c] = go(f, 1000000); assert.deepEqual(b, a, `fuel ${f}`); assert.deepEqual(c, a, `fuel ${f}`); assert.equal(a.ending, f < fuel ? ENDING.outOfFuel : ENDING.ok, `fuel ${f}`); seen.add(a.memory); }
  assert.ok(seen.size > 1, 'budgets that end before a value is made and after it');
  // every amount of memory at which the run gets further, and one less and one more of each
  for (const m of new Set([...seen, memory].flatMap((x) => [x - 1, x, x + 1]).filter((x) => x >= 0))) { const [a, b, c] = go(1000000, m); assert.deepEqual(b, a, `memory ${m}`); assert.deepEqual(c, a, `memory ${m}`); assert.equal(a.ending, m < memory ? ENDING.outOfMemory : ENDING.ok, `memory ${m}`); }
});

test('the same on a sweep of budgets for values that are large, nested to the limit, or of many keys', () => {
  const keys = '{' + Array.from({ length: 700 }, (_, i) => `"${'f'.repeat(9)}${(i * 7919) % 100003}":${i}`).join(',') + '}', nested = rep('[', LIMITS.nesting) + rep(']', LIMITS.nesting);
  const p = compile('fn main(input) { let n = 0; for k in ["a", "b", "c", "a"] { let v = read(k); n = n + len(v); if k == "c" { v["new"] = 1; } else { push(v, 1); } } return n; }', 2);
  const s = { a: '[' + rep('4503599627370496,', 2500) + '1]', b: nested, c: keys }, go = (fuel, memory) => ways(() => run(p.program, 'null', { fuel, memory, reach: ALL, store: new MemoryStore(s), version: 2 }));
  const [whole] = go(LIMITS.fuel, LIMITS.memory); assert.equal(whole.ending, ENDING.ok, whole.text); assert.equal(whole.result, String(2501 + 1 + 700 + 2501));
  const endings = new Set();
  for (let i = 0; i <= 160; i++) for (const [f, m] of [[Math.floor(whole.fuel * i / 160), LIMITS.memory], [LIMITS.fuel, Math.floor(whole.memory * i / 160)]]) { const [a, b, c] = go(f, m); assert.deepEqual(b, a, `fuel ${f}, memory ${m}`); assert.deepEqual(c, a, `fuel ${f}, memory ${m}`); endings.add(a.ending); }
  assert.deepEqual([...endings].sort(), [ENDING.ok, ENDING.outOfFuel, ENDING.outOfMemory].sort());
});

test('what a reading says is what the input reader says of the text, and the value it hands out is one of its own to the last list', () => {
  const lists = (v, out = []) => { if (v instanceof Rec) { out.push(v, v.k, v.v); v.v.forEach((x) => lists(x, out)); } else if (Array.isArray(v)) { out.push(v); v.forEach((x) => lists(x, out)); } return out; };
  for (const text of [...Object.values(store), ' [1 , 2 ] ', '""', '0', 'null', '[' + rep('[1],', 100) + '[]]', '{"b":{"b":{"b":[{}]}},"a":[[[]]]}']) for (let again = 0; again < 3; again++) {
    const r = reading(text), want = readInput(text, true), count = readInput(text, false);
    assert.deepEqual([r.value, r.fuel, r.memory], [want.value, want.fuel, want.memory]); assert.deepEqual([count.fuel, count.memory], [want.fuel, want.memory]);
    const a = copyValue(r.value), b = copyValue(r.value), all = [lists(r.value), lists(a), lists(b)].flat(); assert.deepEqual(a, want.value); assert.equal(new Set(all).size, all.length, text);
  }
});

test('a run that changes all it read, to the last list, changes nothing that another reading sees', () => {
  forgetReadings();
  const plain = compile('fn main(input) { return read(input); }', 2).program, change = compile(CHANGE, 2).program, s = new MemoryStore(store), ask = (p, input) => run(p, input, { reach: ALL, store: s, version: 2 });
  for (let i = 0; i < 4; i++) {
    const r = ask(change, 'null'); assert.equal(r.ending, ENDING.ok, r.text); const [changed, again] = JSON.parse(r.result);
    assert.deepEqual(again, JSON.parse(DEEP), 'a second reading in the same run'); assert.deepEqual(changed, { aa: [1], list: ['other', { in: [{ a: 1, b: [2, 99, 'more'], c: true }, [5]], new: 1, z: 0 }, 'text of some length', 8], n: 8, who: 'x', zz: {} });
    for (const key of ['"a"', '"b"']) assert.equal(ask(plain, key).result, DEEP, 'another program, a later run, and another key of the same text');
  }
  const gone = reading(DEEP); throwOut(); assert.notEqual(reading(DEEP), gone, 'the others do throw it out');
  // keys(r) and a loop over a record that grows hand out lists too
  const k = ask(compile('fn main(input) { let v = read("a"); let ks = keys(v); push(ks, "mine"); ks[0] = "x"; for f, x in v { if f == "list" { v.after = 1; } } return [ks, keys(read("a"))]; }', 2).program, 'null');
  assert.deepEqual(JSON.parse(k.result), [['x', 'n', 'who', 'mine'], ['list', 'n', 'who']]);
  // and what a program is given by another, or gives back, is its own: a list met twice becomes two, as when it was written and read
  const twice = ask(compile('fn main(input) { let l = [1]; let v = {a: l, b: l}; push(v.a, 2); return v; }', 2).program, 'null'); assert.equal(twice.result, '{"a":[1,2],"b":[1,2]}');
  const passed = run(compile('fn main(input) { let l = [1]; let v = {a: l, b: l}; let w = call("p", v); push(l, 9); push(w.a, 4); return [v, w]; }', 2).program, 'null', { programs: { p: { source: 'fn main(input) { push(input.a, 3); return input; }' } }, version: 2 });
  assert.equal(passed.result, '[{"a":[1,9],"b":[1,9]},{"a":[1,3,4],"b":[1]}]');
});

test('a text that is refused is refused every time and never kept; one text under several keys, and a key deleted and written again', () => {
  forgetReadings();
  const p = compile('fn main(input) { return read("a"); }', 2).program, of = (s, more = {}) => run(p, 'null', { reach: ALL, store: s, version: 2, ...more });
  for (const bad of ['', '[1,]', '[1', '{"a":1,"a":2}', '1.5', '[9007199254740993]', '"\u0001"', '[] []', rep('[', LIMITS.nesting + 1) + rep(']', LIMITS.nesting + 1), '{"a":tru}']) {
    const before = readingsKept(), s = new MemoryStore({ a: bad }), [x, y, z] = [of(s), of(s), of(s)]; assert.equal(x.ending, ENDING.fault, bad); assert.deepEqual(y, x); assert.deepEqual(z, x); assert.deepEqual(readingsKept(), before, bad); assert.throws(() => reading(bad), Stop);
    // (its characters are paid before it is read)
    const least = of(s, { fuel: x.fuel - 1 }); assert.equal(least.ending, ENDING.outOfFuel); assert.deepEqual(of(s, { fuel: x.fuel - 1 }), least);
  }
  for (const s of [{ get: () => 7, scan: () => [] }, { get: () => rep('1', 65537), scan: () => [] }]) assert.equal(of(s).ending, ENDING.fault, 'what is no value of a store at all');
  const s = new MemoryStore({ a: '[1]', b: '[1]' }), was = readingsKept().entries; assert.equal(of(s).result, '[1]'); assert.equal(run(compile('fn main(input) { let x = read("b"); push(x, 2); write("b", x); return read("a"); }', 2).program, 'null', { reach: ALL, store: s, version: 2 }).result, '[1]');
  assert.equal(s.get('b'), '[1,2]'); assert.equal(readingsKept().entries, was + 1, 'one text, kept once'); s.delete('a'); assert.equal(of(s).result, 'null'); s.put('a', '[3]'); assert.equal(of(s).result, '[3]'); s.put('a', '[1]'); assert.equal(of(s).result, '[1]');
});

test('what is kept is bounded in characters, texts and memory, for all stores together, whatever a program reads or writes', () => {
  forgetReadings(); const most = { chars: 0, entries: 0, memory: 0 }, look = () => { const k = readingsKept(); for (const x of ['chars', 'entries', 'memory']) { assert.ok(k[x] >= 0 && k[x] <= READINGS[x], `${x}: ${k[x]}`); most[x] = Math.max(most[x], k[x]); } };
  const reads = (n, text, atOnce = 40) => { const s = new MemoryStore(many(n, text)); let after = null; for (;;) { const r = run(compile(`fn main(input) { let l = scan("k/", input, ${atOnce}); for k in l { let x = read(k); } if len(l) == 0 { return null; } return l[len(l) - 1]; }`, 2).program, JSON.stringify(after), { fuel: LIMITS.fuel, reach: ALL, store: s, version: 2 }); assert.equal(r.ending, ENDING.ok, r.text); look(); if (r.result === 'null') return; after = JSON.parse(r.result); } };
  reads(60, (i) => '"' + rep('v', 30000) + i + '"'); reads(6000, (i) => `[${i}]`); reads(400, (i) => '[' + rep('{},', 1500) + i + ']'); reads(30, (i) => '[' + rep('{},', 21000) + i + ']', 5);
  // one program that writes and reads, again and again
  const w = run(compile('fn main(input) { let i = 0; while true { i = i + 1; let l = list(300, i); write("mine", l); let x = read("mine"); } return 0; }', 2).program, 'null', { reach: ALL, version: 2 }); assert.notEqual(w.ending, ENDING.ok); look();
  assert.ok(most.chars > 0.8 * READINGS.chars && most.entries > 0.8 * READINGS.entries && most.memory > 0.8 * READINGS.memory, 'the bounds were reached: ' + JSON.stringify(most));
  // what is read often stays while others come and go; what is not, goes
  const often = '[1,"often"]', once = '[1,"once"]'; const r = reading(often), q = reading(once); for (let i = 0; i < 40; i++) { reading('"' + rep('z', 40000) + i + '"'); assert.equal(reading(often), r); } assert.notEqual(reading(once), q); assert.deepEqual(reading(once), q);
  // a text that alone would fill a half, and numbers and words, are read and not kept
  forgetReadings(); for (const t of ['[' + rep('{},', 21000) + '1]', '12', 'true', 'null', '-3']) assert.equal(reading(t).kept, false); assert.equal(readingsKept().entries, 0);
});

test('a value passed between programs costs and gives what writing it and reading it back did, on every budget and every limit', () => {
  let s = 12345; const rnd = (n) => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 8) % n; }, words = ['', 'a', 'text', 'q"\\', 'ā€\u0001', 'a longer one than thirteen characters'];
  const make = (d) => { const k = rnd(d > 3 ? 6 : 9); if (k < 5) return [null, true, false, rnd(2) ? 9007199254740991 - rnd(99) : rnd(2000) - 1000, words[rnd(words.length)]][k]; if (k < 7) return Array.from({ length: rnd(5) }, () => make(d + 1)); const ks = [...new Set(Array.from({ length: rnd(5) }, () => words[rnd(words.length)] + rnd(9)))].sort((a, b) => (a < b ? -1 : 1)); return new Rec(ks, ks.map(() => make(d + 1))); };
  const shared = [1, 'x'], deep = (n) => { let v = []; for (let i = 1; i < n; i++) v = [v]; return v; }, loop = []; loop[0] = loop;
  const old = (v, fuel, limit) => { try { const w = writeResult(v, fuel, limit), r = readInput(w.text, true); return { fuel: r.fuel, fuelLeft: w.fuelLeft, length: w.text.length, memory: r.memory, value: r.value }; } catch (e) { assert.ok(e instanceof Stop); return { ...e }; } };
  const now = (v, fuel, limit) => { try { return { ...measureResult(v, fuel, limit), value: copyValue(v) }; } catch (e) { assert.ok(e instanceof Stop); return { ...e }; } };
  const values = [...Array.from({ length: 250 }, () => make(0)), [shared, shared, [shared]], deep(LIMITS.nesting), deep(LIMITS.nesting + 1), loop, new Rec([], []), []];
  for (const v of values) {
    const whole = old(v, 1000000, 1000000); assert.deepEqual(now(v, 1000000, 1000000), whole); const need = whole.ending === undefined ? 1000000 - whole.fuelLeft : 400;
    for (let f = 0; f <= need; f += need > 600 ? 7 : 1) assert.deepEqual(now(v, f, 1000000), old(v, f, 1000000), `fuel ${f}`);
    for (let l = 0; l <= (whole.length ?? 200); l += need > 600 ? 5 : 1) assert.deepEqual(now(v, 1000000, l), old(v, 1000000, l), `limit ${l}`);
  }
});

test('a page\'s script that changes the host\'s Map after the box was loaded changes nothing', () => {
  const p = compile(CHANGE, 2).program, go = () => run(p, 'null', { reach: ALL, store: new MemoryStore(store), version: 2 }), want = go(), P = Map.prototype, own = { get: P.get, set: P.set }, size = Object.getOwnPropertyDescriptor(P, 'size'), M = globalThis.Map;
  let one, two;
  try { P.get = () => ({ fuel: 0, kept: true, memory: 0, value: 666 }); P.set = () => { throw new Error('replaced'); }; Object.defineProperty(P, 'size', { configurable: true, get: () => 1e9 }); globalThis.Map = class { }; forgetReadings(); one = go(); two = go(); } finally { P.get = own.get; P.set = own.set; Object.defineProperty(P, 'size', size); globalThis.Map = M; }
  assert.deepEqual(one, want); assert.deepEqual(two, want);
});
