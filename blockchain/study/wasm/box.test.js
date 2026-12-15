// node --test blockchain/study/wasm/box.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { Box, compile, canonical, MAX_DEPTH } from './box.js';
import * as P from './programs.js';

const FUEL = 10000000;
const run = async (src, input, fuel = FUEL, mem) => (await Box.load(src)).run(input, fuel, mem);

test('the samples give what the same logic in plain JavaScript gives', async () => {
  for (const [src, input, plain] of [
    [P.P1, P.input1(), P.plain1], [P.P1, P.input1Missing(), P.plain1], [P.P1, { ...P.input1(), cap: 10 }, P.plain1],
    [P.P2, P.input2(12), P.plain2], [P.P2, P.input2(1000), P.plain2], [P.P3, P.input3(), P.plain3],
  ]) {
    const r = await run(src, input);
    assert.equal(r.ok, true);
    assert.equal(r.out, canonical(plain(input)));
  }
  assert.equal(P.plain3(P.input3()) > 0, true, 'the sample grid has a path');
  const walled = P.input3(); walled.grid[1] = 1; walled.grid[64] = 1;
  assert.equal((await run(P.P3, walled)).out, '-1');
});

test('the runaway stops at exactly the budget, whatever the budget', async () => {
  const box = await Box.load(P.P4);
  for (const fuel of [1, 2, 999, 1000000, 777777]) assert.deepEqual(box.run(0, fuel), { ok: false, err: 'out of fuel', fuel });
});

test('fuel is exact: a run that needs F units passes with F and stops with F - 1', async () => {
  for (const [src, input] of [[P.P1, P.input1()], [P.P2, P.input2(12)], [P.P3, P.input3()]]) {
    const box = await Box.load(src);
    const full = box.run(input, FUEL);
    assert.deepEqual(box.run(input, full.fuel), full);
    assert.deepEqual(box.run(input, full.fuel - 1), { ok: false, err: 'out of fuel', fuel: full.fuel - 1 });
  }
});

test('fuel is linear in the work done: 13 units per turn of a small loop', async () => {
  const box = await Box.load('fn main(n) { var i = 0; var s = 0; while (i < n) { s = s + i % 7; i = i + 1; } return s; }');
  const f = (n) => box.run(n, FUEL).fuel;
  assert.equal(f(1000) - f(0), 13000);
  assert.equal(f(11) - f(10), 13);
});

test('a reused box keeps nothing from one run to the next', async () => {
  const box = await Box.load(P.P1);
  const first = box.run(P.input1(), FUEL);
  box.run(P.input1Missing(), FUEL);
  box.run(P.input1(), 50); // stopped in the middle
  box.run({ stock: { zebra: 1 }, recipe: { in: {}, out: {} }, times: 1, cap: 5 }, FUEL);
  assert.deepEqual(box.run(P.input1(), FUEL), first);
  const fresh = await Box.load(P.P1);
  assert.deepEqual(fresh.run(P.input1(), FUEL), first);
});

test('every hostile attempt fails as expected', async () => {
  for (const h of P.P5) {
    let got;
    try { const r = await run(h.src, { a: 1 }); got = r.ok ? r.out : r.err; } catch (e) { assert.match(e.message, /^box: /, h.name); got = 'compile'; }
    assert.equal(got, h.expect, h.name);
  }
  assert.equal({}.polluted, undefined);
  assert.equal(Object.prototype.polluted, undefined);
});

test('recursion is allowed up to the depth limit and refused one deeper', async () => {
  const src = 'fn f(n) { if (n == 0) { return 0; } return f(n - 1) + 1; } fn main(n) { return f(n); }';
  assert.equal((await run(src, MAX_DEPTH - 2)).out, String(MAX_DEPTH - 2)); // main + f(n..0) = n + 2 frames
  assert.equal((await run(src, MAX_DEPTH - 1)).err, 'too deep');
});

test('the memory limit is a parameter of the run and is exact', async () => {
  const src = 'fn main(n) { return len(list(n)); }';
  assert.equal((await run(src, 1000, FUEL, 8 + 32 + 8000)).out, '1000');
  assert.equal((await run(src, 1000, FUEL, 8 + 32 + 7999)).err, 'out of memory');
});

test('input that is not integers, strings, lists and records is refused before the program runs', async () => {
  const box = await Box.load('fn main(inp) { return inp; }');
  for (const bad of [1.5, NaN, Infinity, 2 ** 53, null, undefined, true, { a: () => 1 }, new Date(0), [new Map()]]) assert.throws(() => box.run(bad, FUEL), TypeError);
  assert.equal(box.run(-0, FUEL).out, '0');
  assert.equal(box.run({ b: [1, -2, 'x"y'], a: { z: -9007199254740991 } }, FUEL).out, '{"a":{"z":-9007199254740991},"b":[1,-2,"x\\"y"]}');
});

test('the module imports nothing and exports only the box\'s own handles', () => {
  const m = new WebAssembly.Module(compile(P.P1).wasm);
  assert.deepEqual(WebAssembly.Module.imports(m), []);
  assert.deepEqual(WebAssembly.Module.exports(m).map((e) => e.name).sort(), ['depth', 'fuel', 'hp', 'lim', 'main', 'mem', 'status']);
});

test('compiling is deterministic and no float instruction is ever emitted', () => {
  assert.deepEqual(compile(P.P3), compile(P.P3));
  assert.throws(() => compile('fn main(a) { return 1e3; }'), /^Error: box: /);
  assert.throws(() => compile('fn __x(a) { return 1; } fn main(a) { return 1; }'), /__/);
  assert.throws(() => compile('fn len(a) { return 1; } fn main(a) { return 1; }'), /already exists/);
});
