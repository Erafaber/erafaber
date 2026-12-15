// Unit tests of the box, Era version 1 (blockchain/CONTRACT.md, "The box (version 1)").
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile, run, digestOf, sha256, Program, LIMITS, ENDING, ENDING_NAMES, REASON, PRICES } from '../src/box.js';
import { P1_INPUT, P1_MISSING, P1_CAP, p2Input, p3Input, jsCraft, jsNeeds, jsPath, canonical, hostileSections, HOSTILE_ENDING, lcg } from './samples.js';
import { edgePairs, EDGE_PROGRAM } from './vector-defs.js';

const file = (f) => fs.readFileSync(new URL('./vectors/programs/' + f, import.meta.url), 'utf8');
const P = { p1: file('p1-craft.era'), p2: file('p2-needs.era'), p3: file('p3-path.era'), p4: file('p4-runaway.era'), p5: file('p5-hostile.era') };
const J = (v) => JSON.stringify(v);
const value = (source, input = 'null') => { const r = run(source, input); assert.equal(r.name, 'ok', r.text + ' (line ' + r.line + ')'); return JSON.parse(r.result); };
const ends = (source, input = 'null', budget) => { const r = run(source, input, budget); return [r.name, r.reason]; };

test('the samples give what the same logic gives in plain JavaScript', () => {
  for (const input of [P1_INPUT, P1_MISSING, P1_CAP, { ...P1_INPUT, times: 0 }]) assert.equal(run(P.p1, J(input)).result, canonical(jsCraft(input)));
  for (const n of [0, 1, 12, 1000]) assert.equal(run(P.p2, J(p2Input(n))).result, canonical(jsNeeds(p2Input(n))));
  for (const b of [false, true]) assert.equal(run(P.p3, J(p3Input(b))).result, canonical(jsPath(p3Input(b))));
  assert.equal(run(P.p3, J(p3Input(false))).result, '126');
});

test('every run ends in exactly one of six endings, each with its number', () => {
  assert.deepEqual(ENDING, { ok: 0, fault: 1, outOfFuel: 2, outOfMemory: 3, tooDeep: 4, refused: 5 });
  assert.deepEqual(ENDING_NAMES, ['ok', 'fault', 'out of fuel', 'out of memory', 'too deep', 'refused']);
  const seen = new Set([
    run(P.p1, J(P1_INPUT)), run(P.p4, '{}', { fuel: 1000 }), run('fn main(input) { return 1 / 0; }'),
    run('fn main(input) { return len(list(2000000, 0)); }'), run('fn f(n) { return f(n); }\nfn main(input) { return f(0); }'), run('fn main(i) { return 0.5; }'),
  ].map((r) => r.ending));
  assert.equal(seen.size, 6);
  const r = run('fn main(input) { return [1]; }');
  assert.deepEqual(Object.keys(r).sort(), ['digest', 'ending', 'fuel', 'line', 'memory', 'name', 'reason', 'result', 'text']);
  assert.ok(Object.isFrozen(r));
});

test('P4 stops out of fuel at exactly its budget, whatever the budget', () => {
  for (const fuel of [0, 1, 99, 100, 101, 777, 1000000, LIMITS.fuel]) {
    const r = run(P.p4, '{}', { fuel });
    assert.deepEqual([r.name, r.fuel, r.result], ['out of fuel', fuel, '']);
  }
});

test('fuel is exact: a run that uses F passes with F and is out of fuel with F - 1', () => {
  for (const [source, input] of [[P.p1, J(P1_INPUT)], [P.p2, J(p2Input(12))], [P.p3, J(p3Input(false))], ['fn main(input) { return keys(input); }', J({ b: 1, a: 2 })]]) {
    const full = run(source, input);
    assert.equal(full.name, 'ok');
    assert.equal(run(source, input, { fuel: full.fuel }).digest, full.digest);
    const less = run(source, input, { fuel: full.fuel - 1 });
    assert.deepEqual([less.name, less.fuel], ['out of fuel', full.fuel - 1]);
  }
});

test('the hostile sample: every section ends as it must, and the host is untouched', () => {
  const before = Object.getOwnPropertyNames(Object.prototype).sort().join();
  const sections = hostileSections(P.p5);
  assert.deepEqual(sections.map((s) => s.name).sort(), Object.keys(HOSTILE_ENDING).sort());
  for (const s of sections) assert.equal(run(s.source, '{"seed":7}').name, HOSTILE_ENDING[s.name], s.name);
  assert.equal(Object.getOwnPropertyNames(Object.prototype).sort().join(), before);
  assert.equal({}.polluted, undefined);
});

test('integers: + - * / % are exact or a fault, as BigInt says, at the edges of the range', () => {
  const MAX = 9007199254740991n;
  const p = compile(EDGE_PROGRAM).program;
  let faults = 0;
  for (const [a, b] of edgePairs()) {
    for (let op = 0; op < 5; op++) {
      const r = run(p, '{"a":' + a + ',"b":' + b + ',"op":' + op + '}');
      let want;
      if (op >= 3 && b === 0n) want = 'fault'; else {
        const v = op === 0 ? a + b : op === 1 ? a - b : op === 2 ? a * b : op === 3 ? a / b : a % b;
        want = v > MAX || v < -MAX ? 'fault' : String(v);
      }
      const got = r.name === 'ok' ? r.result : r.name;
      assert.equal(got, want, `${a} op${op} ${b}`);
      if (got === 'fault') { faults++; assert.ok(r.reason === REASON.overflow || r.reason === REASON.divisionByZero); }
    }
  }
  assert.ok(faults > 1000);
  assert.deepEqual(value('fn main(input) { return [0 * -5, -0, -3 % 3, 0 / -4, 0 - 0]; }'), [0, 0, 0, 0, 0]);
  assert.equal(run('fn main(input) { return [0 * -5, -3 % 3, 0 / -4]; }').result, '[0,0,0]'); // never -0
});

test('records: sorted by UTF-16 code unit, and the input\'s order never shows', () => {
  const order = ['', '10', '2', '9', 'Zed', 'apple', 'é', '😀', '￿'];
  const src = 'fn main(input) { let o = []; for k, v in input { push(o, k); } return [o, keys(input), input]; }';
  const next = lcg(5);
  const results = new Set();
  for (let t = 0; t < 10; t++) {
    const shuffled = [...order].sort(() => (next() % 3) - 1);
    const r = run(src, '{' + shuffled.map((k, i) => J(k) + ':' + i * 0).join(',') + '}');
    results.add(r.result);
    assert.deepEqual(JSON.parse(r.result)[0], order);
  }
  assert.equal(results.size, 1);
});

test('lists and records are held by reference', () => {
  assert.deepEqual(value('fn add(l) { push(l, 3); }\nfn main(input) { let a = [1]; let b = a; push(b, 2); add(a); return a; }'), [1, 2, 3]);
  assert.deepEqual(value('fn main(input) { let r = {n: 1}; let s = r; s.n = 2; return r; }'), { n: 2 });
});

test('the language refuses what it does not have, each with its reason', () => {
  const cases = [
    ['fn main(input) { return 1 === 1; }', REASON.syntax], ['fn main(input) { n; }', REASON.syntax], ['fn main(input) { let x = 1; x += 1; }', REASON.syntax],
    ['fn main(input) { return "a\\t"; }', REASON.syntax], ['fn main(input) { return 010; }', REASON.syntax], ['fn main(input) { return 1 < 2 == true; }', REASON.syntax],
    ['fn main(input) { let x = 1; if true { let x = 2; } return x; }', REASON.nameTaken], ['fn main(input) { let while = 1; }', REASON.nameTaken],
    ['fn main(input) { let push = 1; }', REASON.nameTaken], ['fn main(input) { return main; }', REASON.unknownName], ['fn main(input) { return g(); }', REASON.unknownName],
    ['fn main() { return 0; }', REASON.noMain], ['', REASON.noMain], [42, REASON.sourceNotText],
  ];
  for (const [source, reason] of cases) assert.deepEqual(ends(source), ['refused', reason], String(source));
  const c = compile('fn main(input) {\n  return x;\n}');
  assert.deepEqual([c.ok, c.reason, c.line], [false, REASON.unknownName, 2]);
});

test('what reads as many levels in other languages is flat here: long sums, else-if chains, literals', () => {
  const sum = Array.from({ length: 3000 }, (_, i) => String(i)).join(' + ');
  assert.equal(value('fn main(input) { return ' + sum + '; }'), 4498500);
  const chain = Array.from({ length: 1000 }, (_, i) => `if input == ${i} { return ${i * 2}; }`).join(' else ');
  assert.equal(value('fn main(input) { ' + chain + ' return -1; }', '999'), 1998);
  assert.equal(value('fn main(input) { return len([' + Array(5000).fill('1').join(',') + ']); }'), 5000);
  const r = value('fn main(input) { return {' + Array.from({ length: 300 }, (_, i) => `k${299 - i}: ${i}`).join(', ') + '}; }');
  assert.equal(Object.keys(r).length, 300);
  assert.equal(r.k0, 299);
});

test('limits are the chain\'s: a budget above them is refused, and so is a program or an input over them', () => {
  const id = 'fn main(input) { return input; }';
  assert.deepEqual(ends(id, 'null', { fuel: LIMITS.fuel + 1 }), ['refused', REASON.budget]);
  assert.deepEqual(ends(id, 'null', { memory: LIMITS.memory + 1 }), ['refused', REASON.budget]);
  assert.deepEqual(ends(id, 'null', { fuel: 5000000000, memory: 5000000000 }), ['refused', REASON.budget]);
  for (const fuel of [-1, 0.5, NaN, Infinity, '10', null]) assert.deepEqual(ends(id, 'null', { fuel }), ['refused', REASON.budget], String(fuel));
  assert.deepEqual(ends(id + ' '.repeat(LIMITS.source)), ['refused', REASON.sourceTooLong]);
  assert.deepEqual(ends(id, '"' + 'x'.repeat(LIMITS.input) + '"'), ['refused', REASON.inputTooLong]);
  assert.deepEqual(ends(id, '['.repeat(65) + ']'.repeat(65)), ['refused', REASON.inputTooNested]);
  assert.deepEqual(ends(id, '['.repeat(64) + ']'.repeat(64)), ['ok', 0]);
  assert.deepEqual(ends(id, { a: 1 }), ['refused', REASON.inputNotText]);
  assert.deepEqual(ends(id, '[1,]'), ['refused', REASON.inputInvalid]);
  assert.deepEqual(ends(id, '1e3'), ['refused', REASON.inputNumber]);
  assert.deepEqual(ends({ code: [1, 2, 3] }), ['refused', REASON.sourceNotText]);
  // a refusal costs nothing and runs nothing
  assert.deepEqual([run(id, '[1,]').fuel, run(id, '[1,]').memory], [0, 0]);
  assert.deepEqual(Object.keys(LIMITS).sort(), ['depth', 'fuel', 'input', 'memory', 'nesting', 'params', 'result', 'slots', 'source', 'version']);
  assert.ok(Object.isFrozen(LIMITS) && Object.isFrozen(PRICES));
});

test('no budget reaches a host limit', () => {
  // the largest list the memory limit allows is far below the host's longest array
  assert.ok((LIMITS.memory - PRICES.list) / PRICES.item < 4294967295 / 1000);
  assert.deepEqual(ends('fn main(input) { return len(list(4294967296, 0)); }'), ['out of fuel', 0]);
  assert.deepEqual(ends('fn main(input) { return len(list(9007199254740991, 0)); }'), ['out of fuel', 0]);
  assert.deepEqual(ends('fn main(input) { return len(list(2000000, 0)); }'), ['out of memory', 0]);
  // calls: the box's own stack, the same answer at the limit
  assert.equal(value('fn d(n) { if n == 0 { return 0; } return 1 + d(n - 1); }\nfn main(input) { return d(199); }'), 199);
  assert.deepEqual(ends('fn d(n) { if n == 0 { return 0; } return 1 + d(n - 1); }\nfn main(input) { return d(200); }'), ['too deep', 0]);
});

test('the digest covers the version, the codes, the fuel and the exact result bytes', () => {
  const r = run('fn main(input) { return {b: [1, "x"], a: null}; }');
  assert.equal(r.result, '{"a":null,"b":[1,"x"]}');
  assert.equal(r.digest, digestOf(r.ending, r.reason, r.fuel, r.result));
  assert.equal(r.digest, sha256('era 1 prices 1 limits 1\n0\n0\n' + r.fuel + '\n' + r.result));
  assert.notEqual(digestOf(0, 0, r.fuel + 1, r.result), r.digest);
  assert.notEqual(digestOf(1, 201, r.fuel, ''), digestOf(1, 202, r.fuel, ''));
  assert.equal(sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  // the result is ASCII: every other character is written \uXXXX
  assert.equal(run('fn main(input) { return input; }', '"é\\n\\ud800"').result, '"\\u00e9\\u000a\\ud800"');
});

test('a run never changes what is passed in, and the same call gives the same ending whatever ran before', () => {
  const input = J(P1_MISSING);
  const a = run(P.p1, input);
  run(P.p3, J(p3Input(false)), { fuel: 1000 });
  run('fn main(input) { let l = []; while true { push(l, {}); } return 0; }');
  run('fn f(n) { return f(n); }\nfn main(input) { return f(0); }');
  const p = compile(P.p1).program;
  assert.equal(run(p, input).digest, a.digest);
  assert.equal(run(p, input).digest, a.digest);
});

test('a Program is made only by compile, and says whether it always ends', () => {
  const c = compile(P.p1);
  assert.ok(c.ok && c.program instanceof Program);
  assert.equal(c.program.bounded, true);
  assert.equal(compile(P.p2).program.bounded, true);
  assert.equal(compile(P.p3).program.bounded, false);
  assert.equal(compile('fn a(n) { return b(n); }\nfn b(n) { return a(n); }\nfn main(input) { return 0; }').program.bounded, false);
  assert.throws(() => new Program({}, {}));
  assert.deepEqual(ends(Object.create(Program.prototype)), ['refused', REASON.sourceNotText]);
});

test('the box captured its host functions: a page that changes them later changes no result', () => {
  const calls = [[P.p1, J(P1_INPUT)], [P.p2, J(p2Input(30))], ['fn main(input) { return [keys(input), input]; }', '{"b":"\\u00e9x","a":[1,{"c":true}]}'], [P.p5.split('--- key-order\n')[1].split('---')[0], '{}'], ['fn main(input) { return [input, input]; }', J('\u00e9"x'.repeat(4000))]];
  const before = calls.map(([s, i]) => run(s, i).digest);
  // while the host's functions are replaced, this test uses none of them: index loops only
  const saved = [];
  const patch = (obj, name, fn) => { saved[saved.length] = [obj, name, Object.getOwnPropertyDescriptor(obj, name)]; Object.defineProperty(obj, name, { value: fn, configurable: true, writable: true }); };
  const bad = () => { throw new Error('a patched host function was called'); };
  const after = [];
  try {
    const sp = ['slice', 'charCodeAt', 'concat', 'indexOf', 'split'];
    for (let i = 0; i < sp.length; i++) patch(String.prototype, sp[i], bad);
    const ap = ['push', 'pop', 'sort', 'join', 'slice', 'map', 'forEach', 'fill', 'splice', 'indexOf', Symbol.iterator];
    for (let i = 0; i < ap.length; i++) patch(Array.prototype, ap[i], bad);
    patch(Array, 'isArray', bad); patch(Array, 'from', bad);
    patch(Function.prototype, 'call', bad); patch(Function.prototype, 'apply', bad); patch(Function.prototype, 'bind', bad);
    patch(Object, 'keys', bad); patch(Object, 'freeze', bad); patch(Object, 'create', bad);
    patch(JSON, 'stringify', bad); patch(JSON, 'parse', bad);
    patch(Math, 'clz32', bad); patch(String, 'fromCharCode', bad);
    patch(Map.prototype, 'get', bad); patch(Map.prototype, 'set', bad);
    patch(globalThis, 'Map', function () { throw new Error('Map'); });
    patch(Object.getPrototypeOf(Uint8Array.prototype), 'subarray', bad); patch(TextDecoder.prototype, 'decode', bad);
    patch(globalThis, 'Uint8Array', bad); patch(globalThis, 'TextDecoder', bad);
    for (let i = 0; i < calls.length; i++) {
      let d;
      try { d = run(calls[i][0], calls[i][1]).digest; } catch (e) { d = 'threw'; }
      after[after.length] = d;
    }
  } finally {
    for (let i = saved.length - 1; i >= 0; i--) { const obj = saved[i][0], name = saved[i][1], d = saved[i][2]; if (d) Object.defineProperty(obj, name, d); else delete obj[name]; }
  }
  assert.deepEqual(after, before);
  assert.equal(run(P.p1, J(P1_INPUT)).digest, before[0]);
});

test('memory is counted in units that grow with what is made, the same on every machine', () => {
  const m = (s, input) => run(s, input).memory;
  assert.equal(m('fn main(input) { return 0; }'), 0);
  assert.equal(m('fn main(input) { let l = [1, 2, 3]; return 0; }'), PRICES.list + 3 * PRICES.item);
  assert.equal(m('fn main(input) { let r = {a: 1}; r.b = 2; return 0; }'), PRICES.record + 2 * PRICES.field);
  assert.equal(m('fn main(input) { return 0; }', '["ab"]'), PRICES.list + PRICES.item + PRICES.string + 2 * PRICES.stringChar);
  assert.equal(m('fn main(input) { let l = list(10, 0); push(l, 1); return 0; }'), PRICES.list + 11 * PRICES.item);
});

test('prices: comparing long strings, finding keys and copying grow with the data', () => {
  const f = (s, input, budget) => run(s, input, budget).fuel;
  const cmp = (n) => f('fn main(input) { return input.a == input.b; }', J({ a: 'x'.repeat(n), b: 'x'.repeat(n) }));
  assert.ok(cmp(320000) - cmp(32) >= (320000 >> PRICES.stringShift) - 1);
  const ks = (n) => f('fn main(input) { let k = keys(input); return 0; }', J(Object.fromEntries(Array.from({ length: n }, (_, i) => ['k' + i, 0]))));
  assert.ok(ks(4000) > ks(10) + 2000);
  assert.ok(f('fn main(input) { let l = list(100000, 0); return 0; }') > 50000);
});

test('the digest of a head and a text is the digest of the two joined, across block edges', () => {
  for (const [h, t] of [[0, 0], [0, 70], [5, 0], [55, 9], [63, 1], [64, 64], [70, 200], [119, 3]]) {
    const head = 'h'.repeat(h), text = 't'.repeat(t) + 'ÿ';
    assert.equal(sha256(text, head), sha256(head + text), h + ' + ' + t);
  }
});

test('the result writer: escapes, long results, the size limit exactly, and paying before the work', () => {
  const back = (s) => run('fn main(input) { return input; }', J(s));
  // past the writer's first buffer and past the length made by the decoder
  const wide = 'é\u0001"\\a'.repeat(3000);
  assert.equal(back(wide).result, J(wide).replace(/[\u0000-\u001f\u007f-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')));
  assert.equal(back(['x'.repeat(5000), { k: 'y'.repeat(9000) }]).result, J(['x'.repeat(5000), { k: 'y'.repeat(9000) }]));
  // exactly at the limit, then one character over
  const edge = 'a'.repeat(LIMITS.result - 9); // ["edge","ab"] is LIMITS.result characters
  const at = run('fn main(input) { return [input, "ab"]; }', J(edge)), over = run('fn main(input) { return [input, "abc"]; }', J(edge));
  assert.equal(at.result, '["' + edge + '","ab"]');
  assert.equal(at.result.length, LIMITS.result);
  assert.deepEqual([over.name, over.reason], ['fault', REASON.resultTooLarge]);
  // a string that does not fit faults with the fuel it paid, as when it was built first
  const huge = run('fn main(input) { return input; }', J('é'.repeat(200000)));
  assert.deepEqual([huge.name, huge.reason], ['fault', REASON.resultTooLarge]);
  // a budget that ends at a long string or key is out of fuel with the whole budget used
  const lit = 'é'.repeat(60000);
  for (const source of ['fn main(input) { return "' + lit + '"; }', 'fn main(input) { return {"' + lit + '": 1}; }']) {
    const full = run(source);
    assert.equal(full.name, 'ok');
    for (const fuel of [120, 1000, full.fuel - 1]) assert.deepEqual([run(source, 'null', { fuel }).name, run(source, 'null', { fuel }).fuel], ['out of fuel', fuel]);
    assert.equal(run(source, 'null', { fuel: full.fuel }).digest, full.digest);
  }
});

test('a record literal of many chunks interleaves its keys in sorted order without comparing them at run time', () => {
  const keys = [];
  for (let i = 0; i < 100; i++) keys.push('k' + String((i * 37) % 100).padStart(3, '0') + 'é'.repeat(i % 3));
  const source = 'fn main(input) { return {' + keys.map((k, i) => '"' + k + '": ' + i).join(', ') + '}; }';
  const expected = {};
  for (const i of keys.map((k, i) => i).sort((a, b) => (keys[a] < keys[b] ? -1 : 1))) expected[keys[i]] = i;
  const r = run(source);
  assert.equal(r.name, 'ok');
  assert.equal(r.result, J(expected).replace(/[\u007f-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')));
  // the fuel of a literal grows with its fields, not with its keys' length
  const long = (p) => 'fn main(input) { let r = {}; for i in range(0, 10) { r = {' + Array.from({ length: 40 }, (_, i) => '"' + p + i + '": i').join(', ') + '}; } return 0; }';
  assert.equal(run(long('k'.repeat(1500))).fuel, run(long('k')).fuel);
});
