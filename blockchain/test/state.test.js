// Unit tests of Era version 2 (blockchain/CONTRACT.md, delivery 2): the store, declared reach,
// all or nothing, calls between programs, named entries, text and sort. The conformance vectors
// of state.json cover the same in every engine; these check what a vector cannot hold: a host's
// own store and table, what the box asks of them and when, and the digest's text.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile, run, digestOf, digestOf2, writesText, tableOf, declareReach, MemoryStore, Program, LIMITS, LIMITS_V2, REASON, REASON_V2, PRICES, PRICES_V2, VERSIONS } from '../src/box.js';
import { TRADE_REACH, TRADE_STORE } from './vector-defs.js';

const TRADE = fs.readFileSync(new URL('./vectors/programs/trade.era', import.meta.url), 'utf8');
const J = (v) => JSON.stringify(v);
const v2 = (source, input = 'null', options = {}) => run(source, input, { version: 2, ...options });
const ends = (r) => [r.name, r.reason];
const trade = (o) => J({ seller: 'alice', buyer: 'bob', item: 'wood', amount: 4, price: 20, ...o });

/** A store that records every call the box makes of it. */
function spyStore(data) {
  const inner = new MemoryStore(data), calls = [];
  return {
    calls, inner,
    get(k) { calls.push(['get', k]); return inner.get(k); },
    put(k, v) { calls.push(['put', k, v]); inner.put(k, v); },
    delete(k) { calls.push(['delete', k]); inner.delete(k); },
    scan(p, a, n) { calls.push(['scan', p, a, n]); return inner.scan(p, a, n); },
  };
}

test('version 1 is untouched: its results have no writes, its limits and prices are its own', () => {
  const r = run('fn main(input) { return [1]; }');
  assert.deepEqual(Object.keys(r).sort(), ['digest', 'ending', 'fuel', 'line', 'memory', 'name', 'reason', 'result', 'text']);
  assert.equal(r.digest, digestOf(r.ending, r.reason, r.fuel, r.result));
  assert.equal(compile('fn main(input) { return 0; }').program.version, 1);
  assert.deepEqual(VERSIONS, [1, 2]);
  assert.equal(LIMITS.version, 1); assert.equal(LIMITS_V2.version, 2);
  for (const k of Object.keys(LIMITS)) if (k !== 'version') assert.equal(LIMITS_V2[k], LIMITS[k], k);
  assert.equal(PRICES.version, 1); assert.equal(PRICES_V2.version, 2);
  // the same program in the two versions: the same fuel and result, each its own digest
  const a = run('fn main(input) { return {b: 2, a: 1}; }'), b = v2('fn main(input) { return {b: 2, a: 1}; }');
  assert.deepEqual([a.fuel, a.result], [b.fuel, b.result]);
  assert.notEqual(a.digest, b.digest);
  // a Program keeps its version: asking for another is refused
  const p1 = compile('fn main(input) { return 0; }').program;
  assert.deepEqual(ends(run(p1, 'null', { version: 2 })), ['refused', REASON_V2.versionUnknown]);
  assert.deepEqual(ends(run('fn main(input) { return 0; }', 'null', { version: 0 })), ['refused', REASON_V2.versionUnknown]);
});

test('the digest of version 2 covers the keys written and deleted with their value bytes', () => {
  const r = v2('fn main(input) { write("a/é", [1, "x"]); delete("a/b"); return 0; }', 'null', { reach: { write: ['a/*'] } });
  assert.equal(r.name, 'ok');
  assert.deepEqual(r.writes, [['a/b', null], ['a/é', '[1,"x"]']]);
  assert.equal(writesText(r.writes), '\n2\n"a/b" -\n"a/\\u00e9" [1,"x"]\n');
  assert.equal(r.digest, digestOf2(r.ending, r.reason, r.fuel, r.result, r.writes));
  // the same result and fuel with other writes: another digest
  assert.notEqual(digestOf2(r.ending, r.reason, r.fuel, r.result, [['a/b', null]]), r.digest);
  assert.notEqual(digestOf2(r.ending, r.reason, r.fuel, r.result, [['a/b', null], ['a/é', '[1,"y"]']]), r.digest);
  assert.notEqual(digestOf2(r.ending, r.reason, r.fuel, r.result, []), digestOf(r.ending, r.reason, r.fuel, r.result));
});

test('the host\'s store: read and scan while the run goes, put and delete only after it ended ok, in key order', () => {
  const s = spyStore({ 'a/1': '1', 'a/2': '2' });
  const src = 'fn main(input) { let x = read("a/1"); write("a/9", x); write("a/0", 0); delete("a/2"); let l = scan("a/", null, 10); return [x, l]; }';
  const r = v2(src, 'null', { store: s, reach: { write: ['a/*'] } });
  assert.equal(r.result, '[1,["a/0","a/1","a/9"]]');
  const kinds = s.calls.map((c) => c[0]);
  assert.deepEqual(kinds.slice(0, 2), ['get', 'scan']);
  assert.deepEqual(s.calls.slice(2), [['put', 'a/0', '0'], ['delete', 'a/2'], ['put', 'a/9', '1']]);
  assert.deepEqual(s.inner.data(), { 'a/0': '0', 'a/1': '1', 'a/9': '1' });
  // a read of a key the run wrote never reaches the host
  const t = spyStore({});
  v2('fn main(input) { write("k", 5); return read("k"); }', 'null', { store: t, reach: { write: ['*'] } });
  assert.deepEqual(t.calls, [['put', 'k', '5']]);
});

test('all or nothing: a run that does not end ok leaves the store byte-identical, whatever its ending', () => {
  const make = () => new MemoryStore(TRADE_STORE);
  const before = J(make().data());
  const cases = [
    ['fn main(input) { write("a", 1); return [][0]; }', {}, 'fault'],
    ['fn main(input) { write("a", 1); while true { } return 0; }', { fuel: 5000 }, 'out of fuel'],
    ['fn main(input) { write("a", 1); let l = []; while true { push(l, {}); } return 0; }', { memory: 50000 }, 'out of memory'],
    ['fn d(n) { return d(n); }\nfn main(input) { write("a", 1); return d(0); }', {}, 'too deep'],
    ['fn main(input) { write("a", 1); return list(70000, "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"); }', {}, 'fault'],
    ['fn main(input) { write("a", 1); return ; ; }', {}, 'refused'],
  ];
  for (const [src, budget, ending] of cases) {
    const s = make();
    const r = v2(src, 'null', { store: s, reach: { write: ['*'] }, ...budget });
    assert.equal(r.name, ending, src);
    assert.deepEqual(r.writes, []);
    assert.equal(J(s.data()), before, src);
  }
  // the trade in both directions of failure, and a write outside reach
  for (const [input, reason, reach] of [[trade({ amount: 11 }), REASON_V2.failed, TRADE_REACH], [trade({ price: 31 }), REASON_V2.failed, TRADE_REACH],
    [trade(), REASON_V2.outsideReach, { write: TRADE_REACH.write.slice(0, 3) }]]) {
    const s = make();
    assert.deepEqual(ends(v2(TRADE, input, { store: s, reach })), ['fault', reason]);
    assert.equal(J(s.data()), before);
  }
});

test('trades one after another on one store: each ok trade is applied, a failed one changes nothing', () => {
  const s = new MemoryStore(TRADE_STORE);
  const p = compile(TRADE, 2).program;
  const go = (o) => run(p, trade(o), { store: s, reach: TRADE_REACH });
  assert.equal(go({ amount: 2, price: 10 }).name, 'ok');
  assert.equal(go({ seller: 'bob', buyer: 'alice', amount: 1, price: 5 }).name, 'ok');
  const mid = J(s.data());
  assert.deepEqual(ends(go({ amount: 100 })), ['fault', REASON_V2.failed]);
  assert.equal(J(s.data()), mid);
  const d = s.data();
  assert.deepEqual([d['goods/alice/wood'], d['goods/bob/wood'], d['coins/alice'], d['coins/bob']], ['9', '3', '55', '25']);
  // goods and coins are only moved: their totals stay
  assert.equal(Number(d['goods/alice/wood']) + Number(d['goods/bob/wood']), 12);
  assert.equal(Number(d['coins/alice']) + Number(d['coins/bob']), 80);
});

test('a declaration of reach is canonical: order and repeats do not change its text or digest', () => {
  const a = declareReach({ write: ['b/*', 'a/{caller}', 'b/*'], read: ['z', 'y/*'] }).reach;
  const b = declareReach({ read: ['y/*', 'z', 'z'], write: ['a/{caller}', 'b/*'] }).reach;
  assert.equal(a.text, '{"read":["y/*","z"],"write":["a/{caller}","b/*"]}');
  assert.equal(a.text, b.text);
  assert.equal(a.digest, b.digest);
  assert.equal(declareReach(undefined).reach.text, '{"read":[],"write":[]}');
  for (const bad of [{ read: 'x' }, [], { read: ['a*b'] }, { read: ['{input}'] }, { read: ['{input.1x}'] }, { write: ['a}'] }, { write: ['{caller'] }, { read: [5] }, { read: ['k'.repeat(1026)] }]) {
    assert.equal(declareReach(bad).ok, false, J(bad));
    assert.deepEqual(ends(v2('fn main(input) { return 0; }', 'null', { reach: bad })), ['refused', REASON_V2.reachInvalid], J(bad));
  }
  // the context: caller, owner and name are strings, the store a store or its data
  for (const o of [{ caller: 5 }, { owner: {} }, { name: [] }, { store: { k: 1 } }, { store: [] }, { programs: 'x' }]) assert.deepEqual(ends(v2('fn main(input) { return 0; }', 'null', o)), ['refused', REASON_V2.contextInvalid], J(o));
});

test('reach through calls: never gained, never lent', () => {
  const table = { t: { source: 'fn main(input) { write("x/1", 1); write("y/1", 1); return 0; }', reach: { write: ['x/*', 'y/*'] } } };
  const call = (reach) => v2('fn main(input) { return call("t", 0); }', 'null', { reach, programs: table });
  assert.equal(call({ write: ['*'] }).name, 'ok');
  assert.deepEqual(ends(call({ write: ['x/*'] })), ['fault', REASON_V2.outsideReach]); // the caller cannot lend y/
  assert.deepEqual(ends(call({ read: ['*'] })), ['fault', REASON_V2.outsideReach]); // reading lends no writing
  assert.deepEqual(ends(call({ write: ['x/1', 'y/1'] })), ['ok', 0]); // exact keys inside the callee's prefixes
  const wide = { t: { source: 'fn main(input) { write("z/1", 1); return 0; }', reach: { write: ['x/*'] } } };
  assert.deepEqual(ends(v2('fn main(input) { return call("t", 0); }', 'null', { reach: { write: ['*'] }, programs: wide })), ['fault', REASON_V2.outsideReach]); // the callee keeps to its own
});

test('a host\'s table: resolve(name, version) is asked once a name a run, with 0 for the version in force', () => {
  const asked = [];
  const p = compile('fn main(input) { return input + 1; }', 2).program;
  const host = { resolve(name, version) { asked.push([name, version]); return name === 'inc' ? { program: p } : null; } };
  const r = v2('fn main(input) { return [call("inc", 1), call("inc", 2), call("inc@4", 3), attempt("zzz", 0)]; }', 'null', { programs: host });
  assert.equal(r.result, '[2,3,4,{"ending":1,"ok":false,"reason":211}]');
  assert.deepEqual(asked, [['inc', 0], ['inc', 4], ['zzz', 0]]);
  // the same as data
  const lookup = tableOf({ inc: { inForce: 4, versions: { 4: { program: p } } } });
  assert.equal(lookup('inc', 0).parts !== undefined, true);
  assert.equal(lookup('inc', 3), null);
  assert.equal(lookup('constructor', 0), null);
  assert.equal(lookup('__proto__', 0), null);
  // resolve() is asked while the program runs: it gives compiled programs, never a source to compile then
  const lazy = { resolve: () => ({ source: 'fn main(input) { return 1; }' }) };
  assert.equal(v2('fn main(input) { return attempt("x", 0); }', 'null', { programs: lazy }).result, '{"ending":1,"ok":false,"reason":211}');
  // a table given as data is compiled before the run: a broken entry is found only when called
  assert.equal(v2('fn main(input) { return 5; }', 'null', { programs: { broken: { source: 'fn (' } } }).result, '5');
});

test('LANGUAGE.md is one description an AI can hold: at most 110 lines, every built-in and reason in it', () => {
  const text = fs.readFileSync(new URL('../LANGUAGE.md', import.meta.url), 'utf8');
  assert.ok(text.split('\n').length - 1 <= 110, text.split('\n').length - 1 + ' lines');
  for (const name of ['len', 'push', 'has', 'get', 'keys', 'list', 'min', 'max', 'abs', 'join', 'slice', 'compare', 'sort', 'read', 'write', 'delete', 'scan', 'call', 'attempt', 'fail']) assert.ok(text.includes(name + '('), name);
  for (const [k, n] of Object.entries(REASON_V2)) if (n) assert.ok(new RegExp('\\b' + n + '\\b').test(text) || (n >= 121 && n <= 125 && text.includes('121-125')), k + ' ' + n);
  for (const w of ['entry fn', 'view fn', '{caller}', '{owner}', '{input.NAME}', '@3', ':view']) assert.ok(text.includes(w), w);
});

test('entries: a Program lists them; the host chooses; a view never writes', () => {
  const c = compile('fn helper(x) { return x; }\nentry fn deposit(input) { return 1; }\nview fn view(state) { return 2; }\nview fn map(state) { return 3; }\nfn main(input) { return 0; }', 2);
  assert.ok(c.ok);
  assert.deepEqual([c.program.entries, c.program.views], [['deposit', 'main'], ['map', 'view']]);
  assert.equal(run(c.program, 'null', { entry: 'map' }).result, '3');
  assert.deepEqual(ends(run(c.program, 'null', { entry: 'helper' })), ['refused', REASON_V2.noEntry]);
  assert.deepEqual(ends(run(c.program, 'null', { entry: 7 })), ['refused', REASON_V2.noEntry]);
  const refused = compile('fn a(k) { if false { write(k, 1); } }\nview fn view(state) { a("x"); return 0; }\nfn main(input) { return 0; }', 2);
  assert.deepEqual([refused.ok, refused.reason, refused.line], [false, REASON_V2.viewWrites, 1]);
  // a writing helper reached only from main is fine
  assert.ok(compile('fn a(k) { write(k, 1); }\nview fn view(state) { return 0; }\nfn main(input) { a("x"); return 0; }', 2).ok);
  // in version 1 a program has main only
  assert.deepEqual([compile('fn main(input) { return 0; }').program.entries, compile('fn main(input) { return 0; }').program.views], [['main'], []]);
});

test('scan pages through a host store in batches it is asked for, never more than the fuel allows', () => {
  const data = {};
  for (let i = 0; i < 3000; i++) data['k/' + String(i).padStart(5, '0')] = '1';
  const s = spyStore(data);
  const r = v2('fn main(input) { return len(scan("k/", null, 2500)); }', 'null', { store: s, reach: { read: ['k/*'] } });
  assert.equal(r.result, '2500');
  const asked = s.calls.filter((c) => c[0] === 'scan').map((c) => c[3]);
  assert.ok(asked.every((n) => n <= 1024) && asked.reduce((a, b) => a + b, 0) >= 2500, J(asked));
  // with little fuel, the host is asked for little
  const t = spyStore(data);
  const small = v2('fn main(input) { return len(scan("k/", null, 3000)); }', 'null', { store: t, reach: { read: ['k/*'] }, fuel: 400 });
  assert.equal(small.name, 'out of fuel');
  assert.ok(t.calls.filter((c) => c[0] === 'scan').every((c) => c[3] <= 100), J(t.calls));
  // the same as an in-memory store
  assert.equal(v2('fn main(input) { return scan("k/", "k/01000", 3); }', 'null', { store: s, reach: { read: ['k/*'] } }).result, '["k/01001","k/01002","k/01003"]');
});

test('fuel is exact through calls and the store: a run that uses F passes with F and is out of fuel with F - 1', () => {
  const options = { store: TRADE_STORE, reach: { write: ['goods/*', 'coins/*', 'market/*'] }, programs: { trade: { source: TRADE, reach: TRADE_REACH } } };
  for (const [src, input] of [[TRADE, trade()], ['fn main(input) { return call("trade", input); }', trade()], ['fn main(input) { return attempt("trade", input); }', trade({ price: 99 })],
    ['fn main(input) { return [sort(["b", "a"]), join(["x", 1], "-"), slice("abc", 1, 2), scan("goods/", null, 9)]; }', 'null']]) {
    const full = v2(src, input, options);
    assert.equal(full.name, 'ok', full.text);
    assert.equal(v2(src, input, { ...options, fuel: full.fuel }).digest, full.digest);
    const less = v2(src, input, { ...options, fuel: full.fuel - 1 });
    assert.deepEqual([less.name, less.fuel], ['out of fuel', full.fuel - 1]);
  }
});

test('the box captured its host functions: version 2 runs give the same digests while a page has changed them', () => {
  const options = { store: TRADE_STORE, reach: { write: ['goods/*', 'coins/*', 'market/*'] }, programs: { trade: { source: TRADE, reach: TRADE_REACH } }, name: 'market' };
  const calls = [[TRADE, trade(), { store: TRADE_STORE, reach: TRADE_REACH }], ['fn main(input) { return attempt("trade", input); }', trade({ price: 99 }), options],
    ['fn main(input) { write("market/x", sort(["b", "é", "a"])); return [join(["x", 1], "-"), slice("abcé", 1, 4), compare("a", "b"), scan("goods/", null, 9), call("trade", input)]; }', trade(), options]];
  const before = calls.map(([s, i, o]) => v2(s, i, o).digest);
  const saved = [];
  const patch = (obj, name, fn) => { saved[saved.length] = [obj, name, Object.getOwnPropertyDescriptor(obj, name)]; Object.defineProperty(obj, name, { value: fn, configurable: true, writable: true }); };
  const bad = () => { throw new Error('a patched host function was called'); };
  const after = [];
  try {
    const sp = ['slice', 'charCodeAt', 'concat', 'indexOf', 'split', 'startsWith', 'localeCompare'];
    for (let i = 0; i < sp.length; i++) patch(String.prototype, sp[i], bad);
    const ap = ['push', 'pop', 'sort', 'join', 'slice', 'map', 'forEach', 'fill', 'splice', 'indexOf', 'concat', Symbol.iterator];
    for (let i = 0; i < ap.length; i++) patch(Array.prototype, ap[i], bad);
    patch(Array, 'isArray', bad); patch(Array, 'from', bad);
    patch(Function.prototype, 'call', bad); patch(Function.prototype, 'apply', bad); patch(Function.prototype, 'bind', bad);
    patch(Object, 'keys', bad); patch(Object, 'freeze', bad); patch(Object, 'create', bad); patch(Object, 'entries', bad);
    patch(Object.prototype, 'hasOwnProperty', bad);
    patch(JSON, 'stringify', bad); patch(JSON, 'parse', bad);
    patch(Math, 'clz32', bad); patch(String, 'fromCharCode', bad);
    patch(Map.prototype, 'get', bad); patch(Map.prototype, 'set', bad);
    patch(globalThis, 'Map', function () { throw new Error('Map'); });
    for (let i = 0; i < calls.length; i++) {
      let d;
      try { d = v2(calls[i][0], calls[i][1], calls[i][2]).digest; } catch (e) { d = 'threw ' + e.message; }
      after[after.length] = d;
    }
  } finally {
    for (let i = saved.length - 1; i >= 0; i--) { const obj = saved[i][0], name = saved[i][1], d = saved[i][2]; if (d) Object.defineProperty(obj, name, d); else delete obj[name]; }
  }
  assert.deepEqual(after, before);
});

test('memory is counted for what version 2 makes: kept values, strings, copies, listed keys', () => {
  const m = (src, o = {}) => v2(src, 'null', o).memory;
  const base = m('fn main(input) { return 0; }');
  assert.equal(base, 0);
  assert.equal(m('fn main(input) { let s = join(["ab", "c"], ""); return 0; }'), PRICES.list + 2 * PRICES.item + PRICES.string + 3 * PRICES.stringChar);
  assert.equal(m('fn main(input) { let s = slice("abcd", 1, 3); return 0; }'), PRICES.string + 2 * PRICES.stringChar);
  assert.equal(m('fn main(input) { delete("k"); return 0; }', { reach: { write: ['*'] } }), PRICES_V2.entry);
  assert.equal(m('fn main(input) { write("k", 12); return 0; }', { reach: { write: ['*'] } }), PRICES_V2.writer + PRICES_V2.entry + PRICES.string + 2 * PRICES.stringChar);
  assert.equal(m('fn main(input) { return scan("k/", null, 5); }', { store: { 'k/ab': '1' }, reach: { read: ['k/*'] } }), PRICES.list + PRICES.item + PRICES.string + 4 * PRICES.stringChar);
});

test('a forged or foreign program in a table does not run', () => {
  const forged = Object.create(Program.prototype);
  const r = v2('fn main(input) { return attempt("x", 0); }', 'null', { programs: { x: { program: forged } } });
  assert.equal(r.result, '{"ending":1,"ok":false,"reason":211}');
  assert.equal(v2('fn main(input) { return attempt("x", 0); }', 'null', { programs: { x: { source: 'fn main(input) { return 0; }', owner: 5 } } }).result, '{"ending":1,"ok":false,"reason":211}');
  assert.equal(v2('fn main(input) { return attempt("x", 0); }', 'null', { programs: { x: 'not an entry' } }).result, '{"ending":1,"ok":false,"reason":211}');
  assert.equal(REASON.badArgument, 208);
});

test('a placeholder filled with a long party: charged by its filled characters, left out when longer than a key', () => {
  const reach = { read: [], write: [] };
  for (let i = 0; i < 32; i++) { reach.read[i] = '{input.a}/r' + i + '/*'; reach.write[i] = '{input.a}/w' + i + '/*'; }
  const src = 'fn main(input) { return 0; }';
  const at = (n) => v2(src, J({ a: 'w'.repeat(n) }), { reach });
  // the input alone, with no reach: what filling adds is measured against it
  const bare = (n) => v2(src, J({ a: 'w'.repeat(n) }));
  const short = at(10), shortBare = bare(10);
  const long = at(LIMITS_V2.key - 5), longBare = bare(LIMITS_V2.key - 5);
  assert.deepEqual(ends(short), ['ok', 0]); assert.deepEqual(ends(long), ['ok', 0]);
  // each kept pattern costs its filled characters, in fuel and in memory
  assert.ok(long.fuel - longBare.fuel - (short.fuel - shortBare.fuel) >= 64 * (LIMITS_V2.key - 5 - 10), 'fuel grows with the filled characters');
  assert.ok(long.memory - longBare.memory - (short.memory - shortBare.memory) >= 2 * 64 * (LIMITS_V2.key - 5 - 10), 'memory grows with the filled characters');
  // one character more than a key once filled: every pattern is left out, so nothing is reached and filling costs nothing
  const over = at(LIMITS_V2.key - 3), overBare = bare(LIMITS_V2.key - 3);
  assert.deepEqual(ends(over), ['ok', 0]);
  assert.ok(over.fuel - overBare.fuel < 64 * 40, 'patterns of 1,025 characters once filled are left out: ' + (over.fuel - overBare.fuel));
  const huge = at(1048568), hugeBare = bare(1048568);
  assert.deepEqual(ends(huge), ['ok', 0]);
  assert.ok(huge.fuel - hugeBare.fuel < 64 * 40, 'a party longer than a key is never filled: ' + (huge.fuel - hugeBare.fuel));
  assert.ok(huge.memory - hugeBare.memory < 64 * 40);
  // the same through a call, and for {caller} and {owner} given by the host
  const viaCall = v2('fn main(input) { return call("p", input); }', J({ a: 'w'.repeat(1048568) }), { programs: { p: { source: src, reach } } });
  assert.deepEqual(ends(viaCall), ['ok', 0]);
  const party = (o) => v2('fn main(input) { write("x/1", 1); return 0; }', 'null', { ...o, reach: { write: ['x/*', '{caller}/*', '{owner}/*'] } });
  const kept = party({ caller: 'c'.repeat(LIMITS_V2.key - 1), owner: 'o'.repeat(LIMITS_V2.key - 1) });
  const left = party({ caller: 'c'.repeat(LIMITS_V2.key + 1), owner: 'o'.repeat(LIMITS_V2.key + 1) });
  assert.deepEqual(ends(kept), ['ok', 0]); assert.deepEqual(ends(left), ['ok', 0]);
  assert.ok(kept.fuel - left.fuel >= 2 * (LIMITS_V2.key - 1), 'a caller and an owner longer than a key leave their patterns out');
});
