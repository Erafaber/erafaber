// node --test blockchain/study/own-language/box.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, run, receipt, LIMITS } from './box.js';
import { loadSources } from './run-node.mjs';
import { P1_INPUT, P1_MISSING, P1_CAP, p2Input, p3Input, jsCraft, jsNeeds, jsPath, canonicalJs, hostileSections,
  HOSTILE_EXPECT, HOSTILE_LIMITS } from './samples.js';

const sources = loadSources();
const prog = (f) => { const c = compile(sources[f]); assert.equal(c.ok, true, c.detail); return c.program; };
const src = (text) => { const c = compile(text); assert.equal(c.ok, true, c.detail); return c.program; };
const value = (text, input = {}) => { const r = run(src(text), input); assert.equal(r.ok, true, r.detail); return JSON.parse(r.out); };

test('P1, P2 and P3 give what the same logic gives in plain JavaScript', () => {
  for (const input of [P1_INPUT, P1_MISSING, P1_CAP, { ...P1_INPUT, times: 0 }]) {
    assert.equal(run(prog('p1-craft.era'), input).out, canonicalJs(jsCraft(input)));
  }
  for (const n of [0, 1, 12, 1000]) assert.equal(run(prog('p2-needs.era'), p2Input(n)).out, canonicalJs(jsNeeds(p2Input(n))));
  for (const b of [false, true]) assert.equal(run(prog('p3-path.era'), p3Input(b)).out, canonicalJs(jsPath(p3Input(b))));
  assert.equal(run(prog('p3-path.era'), p3Input(false)).out, '126');
  assert.equal(run(prog('p3-path.era'), p3Input(true)).out, '-1');
});

test('P1 refuses naming what is missing, and leaves its input as it was', () => {
  const input = JSON.parse(JSON.stringify(P1_MISSING));
  const r = run(prog('p1-craft.era'), input);
  assert.deepEqual(JSON.parse(r.out), { ok: false, reason: 'missing', missing: { wood: 20, fiber: 21 } });
  assert.deepEqual(input, P1_MISSING);
});

test('P4 stops with out of fuel at exactly the budget, whatever the budget', () => {
  for (const fuel of [0, 1, 2, 3, 777, 1000000]) {
    const r = run(prog('p4-runaway.era'), {}, { fuel });
    assert.equal(r.ok, false); assert.equal(r.error, 'out of fuel'); assert.equal(r.fuel, fuel);
  }
});

test('fuel is exact: a run that uses F units passes with F and is out of fuel with F - 1', () => {
  for (const [f, input] of [['p1-craft.era', P1_INPUT], ['p2-needs.era', p2Input(12)], ['p3-path.era', p3Input(false)]]) {
    const full = run(prog(f), input);
    assert.equal(full.ok, true);
    const same = run(prog(f), input, { fuel: full.fuel });
    assert.equal(receipt(same), receipt(full));
    const less = run(prog(f), input, { fuel: full.fuel - 1 });
    assert.equal(less.error, 'out of fuel'); assert.equal(less.fuel, full.fuel - 1);
  }
});

test('P5: every hostile attempt ends as expected and the host is untouched', () => {
  const sections = hostileSections(sources['p5-hostile.era']);
  assert.deepEqual(sections.map((s) => s.name).sort(), Object.keys(HOSTILE_EXPECT).sort());
  const before = Object.getOwnPropertyNames(Object.prototype).sort().join();
  for (const s of sections) {
    const c = compile(s.source);
    const got = c.ok ? (() => { const r = run(c.program, { seed: 7 }, HOSTILE_LIMITS[s.name]); return r.ok ? 'ok' : r.error; })() : 'compile';
    assert.equal(got, HOSTILE_EXPECT[s.name], s.name);
  }
  assert.equal(Object.getOwnPropertyNames(Object.prototype).sort().join(), before);
  assert.equal({}.polluted, undefined);
  assert.equal([].polluted, undefined);
});

test('P5 results that are values: key order, division, minus zero', () => {
  const by = Object.fromEntries(hostileSections(sources['p5-hostile.era']).map((s) => [s.name, s.source]));
  const out = (n) => run(src(by[n]), { seed: 7 }).out;
  assert.equal(out('key-order'), '{"keys":["10","2","9","Zed","apple","mango","zebra"],"order":["10","2","9","Zed","apple","mango","zebra"],"record":{"10":2,"2":7,"9":4,"Zed":5,"apple":3,"mango":6,"zebra":1}}');
  assert.equal(out('division-result'), '[3,-3,1,-1,-3,0]');
  assert.equal(out('minus-zero'), '[0,0,0,0,true,0]');
  assert.equal(out('growing-loop'), '2');
  assert.equal(out('loop-variable-reset'), '10');
});

test('the result does not depend on the key order of the input', () => {
  const a = run(prog('p1-craft.era'), P1_INPUT);
  const shuffled = { cap: 200, times: 4, recipe: { out: { plank: 3 }, in: { fiber: 1, wood: 2 } }, stock: { brick: 5, clay: 0, plank: 3, fiber: 9, stone: 12, wood: 40 } };
  assert.equal(receipt(run(prog('p1-craft.era'), shuffled)), receipt(a));
});

test('integers: division and remainder are exact against BigInt over the whole safe range', () => {
  const p = src('fn main(i) { return [i.a / i.b, i.a % i.b, i.a - i.b, i.a + i.b]; }');
  let s = 12345n;
  const next = () => { s = (s * 6364136223846793005n + 1442695040888963407n) & ((1n << 64n) - 1n); return s; };
  const M = BigInt(Number.MAX_SAFE_INTEGER);
  for (let i = 0; i < 20000; i++) {
    const a = (next() % (2n * M + 1n)) - M;
    let b = (next() % (2n * M + 1n)) - M;
    if (i % 3 === 0) b = (next() % 2000001n) - 1000000n; // small divisors too
    if (i % 7 === 0) b = a - (next() % 5n) + 2n; // quotients near 1
    if (b === 0n) continue;
    const r = run(p, { a: Number(a), b: Number(b) });
    const safe = (x) => x <= M && x >= -M;
    if (safe(a - b) && safe(a + b)) assert.equal(r.out, `[${a / b},${a % b},${a - b},${a + b}]`);
    else assert.equal(r.detail, 'integer overflow');
  }
});

test('integers: multiplication is exact or an overflow, never a rounded number', () => {
  const p = src('fn main(i) { return i.a * i.b; }');
  const M = BigInt(Number.MAX_SAFE_INTEGER);
  let s = 99n;
  const next = () => { s = (s * 6364136223846793005n + 1442695040888963407n) & ((1n << 64n) - 1n); return s; };
  for (let i = 0; i < 20000; i++) {
    const bits = BigInt(1 + i % 52);
    const a = (next() % (1n << bits)) - (1n << (bits - 1n));
    const b = (next() % (1n << (54n - bits))) - (1n << (53n - bits));
    const r = run(p, { a: Number(a), b: Number(b) });
    const t = a * b;
    if (t <= M && t >= -M) assert.equal(r.out, String(t)); else assert.equal(r.detail, 'integer overflow');
  }
});

test('the input must be data made of integers', () => {
  const p = src('fn main(i) { return i; }');
  for (const bad of [0.5, NaN, Infinity, 2 ** 53, { a: 1.5 }, [undefined], { f() {} }, 10n]) {
    assert.equal(run(p, bad).error, 'fault');
  }
  assert.equal(run(p, -0).out, '0');
  assert.equal(run(p, { b: [1, 'x', null, true], a: {} }).out, '{"a":{},"b":[1,"x",null,true]}');
});

test('memory: allocation without limit ends as out of memory, at the same count', () => {
  const p = src('fn main(i) { let l = []; while true { push(l, 0); } return l; }');
  const r = run(p, {}, { fuel: 1e9, memory: 5000 });
  assert.equal(r.error, 'out of memory');
  assert.equal(receipt(run(p, {}, { fuel: 1e9, memory: 5000 })), receipt(r));
  assert.equal(run(src('fn main(i) { return len(list(5000, 0)); }'), {}, { memory: 5000 }).error, 'out of memory');
});

test('the bounded class: no while and no recursion', () => {
  assert.equal(prog('p1-craft.era').bounded, true);
  assert.equal(prog('p2-needs.era').bounded, true);
  assert.equal(prog('p3-path.era').bounded, false);
  assert.equal(prog('p4-runaway.era').bounded, false);
  assert.equal(src('fn f(n) { return g(n); } fn g(n) { return f(n); } fn main(i) { return 1; }').bounded, false);
  assert.equal(src('fn f(n) { return n; } fn main(i) { return f(f(1)); }').bounded, true);
});

test('language: scopes, loops, break and continue, references, short circuit', () => {
  assert.equal(value('fn main(i) { let s = 0; for k in range(0, 10) { if k == 3 { continue; } if k == 6 { break; } s = s + k; } return s; }'), 12);
  assert.equal(value('fn main(i) { let s = 0; let k = 0; while true { k = k + 1; if k > 5 { break; } if k % 2 == 0 { continue; } s = s + k; } return s; }'), 9);
  assert.deepEqual(value('fn main(i) { let a = [1]; let b = a; push(b, 2); a[0] = 9; return a; }'), [9, 2]);
  assert.equal(value('fn main(i) { return false and 1 / 0 == 1 or true; }'), true);
  assert.deepEqual(value('fn main(i) { let r = {a: {b: [1, 2]}}; r.a.b[1] = 5; r.a.c = 1; return r; }'), { a: { b: [1, 5], c: 1 } });
  assert.equal(value('fn f(a, b) { return a - b; } fn main(i) { return f(10, 4) * -2; }'), -12);
  assert.equal(value('fn main(i) { if i.x > 1 { return "a"; } else if i.x == 1 { return "b"; } else { return "c"; } }', { x: 1 }), 'b');
  for (const bad of ['fn main(i) { return y; }', 'fn main(i) { let i = 1; }', 'fn main() { }', 'fn f(i) { }', 'fn main(i) { break; }',
    'fn main(i) { 1 = 2; }', 'fn main(i) { return 1 < 2 < 3; }', 'fn main(i) { let len = 1; }', 'fn main(i) { x += 1; }', 'fn main(i) { return {a: 1, a: 2}; }']) {
    assert.equal(compile(bad).ok, false, bad);
  }
});

test('nothing a source or an input does makes the box throw or report a defect (mutation fuzz)', () => {
  let s = 2024;
  const next = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s >>> 8) % n; };
  const bits = ['{', '}', '(', ')', '[', ']', ';', ',', '=', '.', ' and ', ' not ', '-', '/', '%', '0', '"', ' while true ', 'x', ' main(input) ', 'input', 'null', '[input]', ' return ', ' 9007199254740991 '];
  const texts = Object.values(sources).concat(hostileSections(sources['p5-hostile.era']).map((x) => x.source));
  const inputs = [P1_INPUT, p2Input(3), p3Input(false), {}, [], null, 7, 'x'];
  let compiled = 0, ran = 0;
  for (let i = 0; i < 30000; i++) {
    let t = texts[next(texts.length)];
    for (let k = 1 + next(3); k > 0; k--) {
      const at = next(t.length), kind = next(3);
      if (kind === 0) t = t.slice(0, at) + t.slice(at + 1 + next(6));
      else if (kind === 1) t = t.slice(0, at) + bits[next(bits.length)] + t.slice(at);
      else { const from = next(t.length); t = t.slice(0, at) + t.slice(from, from + next(30)) + t.slice(at); }
    }
    const c = compile(t);
    if (!c.ok) { assert.equal(c.error, 'compile error'); continue; }
    compiled++;
    const r = run(c.program, inputs[next(inputs.length)], { fuel: 20000, memory: 20000 });
    assert.notEqual(r.error, 'box defect', t + '\n' + r.detail);
    assert.ok(r.fuel >= 0 && r.fuel <= 20000);
    if (r.ok) ran++;
  }
  assert.ok(compiled > 1000 && ran > 200, `compiled ${compiled}, ran ${ran}`);
});

test('limits are fixed numbers of the box', () => {
  assert.equal(LIMITS.depth, 200);
  const deep = src('fn f(n) { if n == 0 { return 0; } return f(n - 1) + 1; } fn main(i) { return f(i.n); }');
  assert.equal(run(deep, { n: 199 }).out, '199'); // main plus 200 calls inside one another
  assert.equal(run(deep, { n: 200 }).error, 'too deep');
});
