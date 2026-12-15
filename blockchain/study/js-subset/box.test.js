// node --test blockchain/study/js-subset/box.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile, runSource, canonical, BoxSyntaxError } from './box.js';
import { cases, digests, hostile, exactness, hostStackProbe, craftInput } from './samples.js';
import { HOSTILE } from './programs/p5-hostile.js';

const load = async (name) => fs.readFileSync(new URL('./programs/' + name, import.meta.url), 'utf8');
const run = (body, input = null, opts) => runSource(`function main(input) {\n${body}\n}`, input, opts);
const value = (body, input) => { const r = run(body, input); assert.equal(r.status, 'ok', r.error); return JSON.parse(r.output); };

test('P1 to P3 give what the same logic gives as plain JavaScript', async () => {
  for (const row of await digests(load)) if ('matchesPlain' in row) assert.equal(row.matchesPlain, true, row.name);
});

test('P1 craft: the three outcomes', async () => {
  const p = compile(await load('p1-craft.box.js'));
  assert.equal(p.run(craftInput()).output, '{"ok":true,"stock":{"clay":0,"fiber":5,"iron":2,"plank":15,"stone":12,"wood":32}}');
  const lack = craftInput(); lack.times = 30;
  assert.equal(p.run(lack).output, '{"missing":{"fiber":21,"wood":20},"ok":false,"reason":"missing"}');
  const over = craftInput(); over.cap = 50;
  assert.equal(p.run(over).output, '{"ok":false,"over":16,"reason":"over cap"}');
  const bad = craftInput(); bad.times = 0;
  assert.equal(JSON.parse(p.run(bad).output).ok, false);
});

test('P4 runaway stops at the budget, with exactly the budget charged', async () => {
  const p = compile(await load('p4-runaway.box.js'));
  for (const fuel of [0, 1, 2, 3, 12345, 1000000]) {
    const r = p.run(null, { fuel });
    assert.deepEqual([r.status, r.fuel, r.output], ['out of fuel', fuel, null]);
  }
});

test('fuel is exact: F ends, F - 1 is out of fuel; two runs charge the same', async () => {
  for (const row of await exactness(load)) { assert.equal(row.okAtF, true, row.name); assert.equal(row.outAtFminus1, true, row.name); }
  const c = cases()[3];
  const p = compile(await load(c.file));
  assert.deepEqual(p.run(c.input), p.run(c.input));
  assert.deepEqual(compile(await load(c.file)).run(c.input), p.run(c.input));
});

test('fuel: what one unit is', () => {
  assert.equal(run('return 1;').fuel, 2); // the return, and one value written out
  assert.equal(run('return 1 + 2;').fuel, 3); // + one operator
  assert.equal(run('let x = 1; x += 1; return x;').fuel, 4);
  assert.equal(run('return [1, 2, 3];').fuel, 1 + 4 + 4); // return; literal 1 + 3; written 1 + 3
  assert.equal(run('let n = 0; for (let i = 0; i < 10; i++) { n += i; } return n;').fuel, 1 + 1 + 11 + 11 + 10 + 10 + 1 + 1);
});

test('P5 hostile: every attempt ends as expected, and the host is untouched', async () => {
  const rows = await hostile();
  assert.equal(rows.length, HOSTILE.length + 1);
  for (const row of rows) assert.equal(row.status, row.expect, `${row.name}: ${row.detail}`);
  assert.equal({}.polluted, undefined);
  assert.equal(Object.keys(Object.prototype).length, 0);
});

test('the input is copied: a program cannot change the host value it was given', () => {
  const input = { stock: { wood: 1 }, list: [1, 2] };
  const r = run('input.stock.wood = 99; input.extra = 1; push(input.list, 3); return input;', input);
  assert.equal(r.output, '{"extra":1,"list":[1,2,3],"stock":{"wood":99}}');
  assert.deepEqual(input, { stock: { wood: 1 }, list: [1, 2] });
});

test('the result is text only, with sorted keys', () => {
  const r = run('return { b: 1, a: [true, null, "x\\n"], "10": -5, "9": 0 };');
  assert.equal(typeof r.output, 'string');
  assert.equal(r.output, '{"10":-5,"9":0,"a":[true,null,"x\\n"],"b":1}');
  assert.equal(canonical({ b: 1, a: [true, null, 'x\n'], 10: -5, 9: 0 }), r.output);
});

test('numbers: integers only, exact, never -0, never past the safe range', () => {
  assert.deepEqual(value('return [7 % 3, -7 % 3, 7 % -3, div(7, 2), div(-7, 2), div(7, -2), div(-7, -2)];'), [1, -1, 1, 3, -3, -3, 3]);
  const zeros = run('return [0 * -1, -0, -4 % 2, div(0, -5), 0 - 0, abs(0), min(0, 0 * -1)];');
  assert.equal(zeros.output, '[0,0,0,0,0,0,0]');
  assert.equal(value('return 9007199254740990 + 1;'), 9007199254740991);
  assert.equal(run('return 9007199254740991 + 1;').status, 'error');
  assert.equal(run('return 0 - 9007199254740991 - 1;').status, 'error');
  assert.equal(run('return 94906266 * 94906266;').status, 'error'); // 9007199326062756 > 2^53
  assert.equal(value('return 94906265 * 94906265;'), 9007199136250225);
  // div against BigInt on awkward values
  const pairs = [[9007199254740991, 3], [9007199254740991, 94906265], [-9007199254740991, 7], [9007199254740989, 9007199254740991], [9007199254740991, 9007199254740990], [123456789012345, -997]];
  for (const [a, b] of pairs) {
    const got = value('return [div(input.a, input.b), input.a % input.b];', { a, b });
    assert.deepEqual(got, [Number(BigInt(a) / BigInt(b)), Number(BigInt(a) % BigInt(b))], `${a} / ${b}`);
  }
  for (const src of ['return 1.5;', 'return 1e3;', 'return 0x1F;', 'return 1 / 2;', 'return 2 ** 3;', 'return 1 | 0;', 'return 007;', 'return +1;'])
    assert.equal(run(src).status, 'refused', src);
  assert.equal(run('return input;', 0.5).status, 'error');
  assert.equal(run('return input;', NaN).status, 'error');
  assert.equal(run('return input;', -0).output, '0');
  assert.equal(run('return input;', { a: undefined }).status, 'error');
});

test('types are strict: no truthiness, no silent conversion', () => {
  for (const src of ['if (0) { return 1; } return 2;', 'return !0;', 'return 1 && true;', 'return null + 1;', 'return "a" - 1;', 'return 1 < "2";', 'return true + 1;', 'return [1] + [2];', 'let x = 1; while (x) { x -= 1; } return x;', 'return input.x.y;', 'return len(5);', 'return keys([1]);', 'const a = [1]; a[5] = 1; return a;', 'const a = [1]; a[-1] = 1; return a;', 'const r = {}; r[1] = 2; return r;'])
    assert.equal(run(src, {}).status, 'error', src);
  assert.deepEqual(value('const a = [1]; const r = {}; return [a[5], a[-1], r.none, "abc"[1], "abc"[9], "n" + 1, 1 + "n", 1 === "1", null === null];'), [null, null, null, 'b', null, 'n1', '1n', false, true]);
});

test('what is not in the language is refused before anything runs', () => {
  const srcs = ['var x = 1; return x;', 'let x; return x;', 'x = 1; return x;', 'const x = 1; x = 2; return x;', 'let x = 1; let x = 2; return x;', 'function g() { return 1; } return g();', 'const f = function () { return 1; }; return f();',
    'return input?.x;', 'return input ?? 1;', 'for (const k in input) { return k; } return 0;', 'do { } while (false); return 0;', 'switch (1) { } return 0;', 'label: while (true) { break label; } return 0;', 'return undefined;',
    'while (true) return 1;', 'if (true) return 1; return 0;', 'break; return 0;', '1 + 2; return 0;', 'return delete input.x;', 'return input instanceof Object;', 'return "\\x41";', 'return "\\u0041";', 'let input = 1; return input;', 'return [1,2,3].length();',
    'return main(input);1'];
  for (const src of srcs) assert.equal(run(src, {}).status, 'refused', src);
  assert.throws(() => compile('function f() { return 1; }'), BoxSyntaxError);
  assert.throws(() => compile('function main(a, b) { return 1; }'), BoxSyntaxError);
  assert.throws(() => compile('const A = f(); function f() { return 1; } function main(i) { return A; }'), BoxSyntaxError);
  assert.throws(() => compile('function main(i) { return f(1, 2); } function f(a) { return a; }'), BoxSyntaxError);
  assert.throws(() => compile('let x = 1; function main(i) { return x; }'), BoxSyntaxError);
});

test('control flow, scopes, functions and built-ins', () => {
  const src = `
    const LIMIT = 5;
    const NAMES = ["a", "b"];
    function fib(n) { if (n < 2) { return n; } return fib(n - 1) + fib(n - 2); }
    function isEven(n) { if (n === 0) { return true; } return isOdd(n - 1); }
    function isOdd(n) { if (n === 0) { return false; } return isEven(n - 1); }
    function nothing() { let x = 1; x += 1; }
    function main(input) {
      const out = [];
      for (let i = 0; i < 10; i++) {
        if (i === 2) { continue; }
        if (i > LIMIT) { break; }
        push(out, i);
      }
      let j = 3;
      while (j > 0) { j--; if (j === 1) { break; } }
      const r = { ...input, [NAMES[0] + "x"]: 1, j, "quoted key": true };
      const copy = [...out, 99];
      del(r, "gone");
      let s = "";
      for (const ch of ["x", "y"]) { s += ch; }
      for (const i of [1, 2]) { s += i; }
      return { out: out, copy: slice(copy, 1, 3), r: r, fib: fib(15), even: isEven(10), none: nothing(), s: s,
        t: [type(null), type(1), type("s"), type(true), type([]), type({})], tern: 1 < 2 ? "yes" : "no",
        logic: [true && false, false || true, !true, 1 === 1 && 2 !== 3], popped: pop(copy), empty: pop([]),
        lens: [len("abc"), len([1, 2]), len({ a: 1 }), "abc".length, [1].length], mm: [min(1, 2), max(1, 2), abs(-3), str(42) + "!"],
        sl: slice("hello", 1, 3), has: [has(r, "j"), has(r, "gone")] };
    }`;
  const r = compile(src).run({ gone: 1, kept: 2 });
  assert.equal(r.status, 'ok', r.error);
  assert.deepEqual(JSON.parse(r.output), { out: [0, 1, 3, 4, 5], copy: [1, 3], r: { ax: 1, j: 1, kept: 2, 'quoted key': true }, fib: 610, even: true, none: null, s: 'xy12',
    t: ['null', 'int', 'string', 'bool', 'array', 'record'], tern: 'yes', logic: [false, true, false, true], popped: 99, empty: null,
    lens: [3, 2, 1, 3, 1], mm: [1, 2, 3, '42!'], sl: 'el', has: [true, false] });
});

test('memory is bounded and charged the same way every time', () => {
  const a = run('const a = []; while (true) { push(a, 1); } return a;', null, { fuel: 100000000, mem: 5000 });
  assert.deepEqual([a.status, a.mem], ['out of memory', 5000]);
  assert.deepEqual(run('const a = []; while (true) { push(a, 1); } return a;', null, { fuel: 100000000, mem: 5000 }), a);
  assert.equal(run('return fill(4000000000000, 0);', null, { fuel: 9007199254740991 }).status, 'out of memory');
  assert.equal(run('let s = "ab"; while (true) { s += s; } return s;', null, { fuel: 100000000 }).status, 'out of memory');
  assert.equal(run('return slice(fill(10, "x"), 0, 10);', null, { mem: 15 }).status, 'out of memory');
});

test('depth: recursion ends as "too deep" at the same count, far below what the host stack holds', () => {
  for (const p of hostStackProbe()) {
    assert.equal(p.withLimit, 'too deep', p.name);
    assert.ok(p.hostUnitsReached > 2500 * 2, `${p.name}: host reached only ${p.hostUnitsReached} units`);
  }
  const src = 'function f(n) { return f(n + 1); }\nfunction main(input) { return f(0); }';
  assert.deepEqual(runSource(src, null), runSource(src, null));
  assert.equal(runSource(src, null).fuel, 1247);
  assert.equal(runSource(src, null, { depth: 60 }).fuel, 29);
});

test('a result that holds itself, or is too large, is an error and not a hang', () => {
  assert.equal(run('const a = []; push(a, a); return a;').status, 'error');
  assert.equal(run('const r = {}; r.me = r; return r;').status, 'error');
  // 2^50 values to write: whichever bound comes first ends it (the 1 MiB output bound with the
  // default fuel, the fuel with a small budget), always the same one for the same budget
  const big = 'let a = [1]; for (let i = 0; i < 50; i++) { a = [a, a]; } return a;';
  assert.deepEqual([run(big).status, run(big).error], ['error', 'result too large']);
  assert.equal(run(big, null, { fuel: 100000 }).status, 'out of fuel');
  assert.equal(run('let s = "0123456789abcdef"; for (let i = 0; i < 15; i++) { s += s; } return fill(100, s);', null, { fuel: 10000000, mem: 2000000 }).status, 'error');
});

test('the box source itself uses no eval, no Function and no host global but the ones listed', () => {
  const src = fs.readFileSync(new URL('./box.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '').replace(/'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, "''");
  assert.equal(/\beval\b|\bnew Function\b|\bFunction\(|\bimport\(|\bDate\b|\bMath\b|\bperformance\b|\bglobalThis\b|\bsetTimeout\b|\bfetch\b|\bcrypto\b|\brequire\b|\bprocess\b/.test(src), false);
});
