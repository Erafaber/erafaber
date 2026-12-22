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
    // what scan gave, apart from the calls (`before`, the fourth argument, is passed on)
    gave: [],
    scan(p, a, n, b = null) { calls.push(['scan', p, a, n]); const out = inner.scan(p, a, n, b); this.gave.push(...out); return out; },
  };
}

test('version 1 is untouched: its results have no writes, its limits and prices are its own', () => {
  const r = run('fn main(input) { return [1]; }');
  assert.deepEqual(Object.keys(r).sort(), ['digest', 'ending', 'fuel', 'line', 'memory', 'name', 'reason', 'result', 'text']);
  assert.equal(r.digest, digestOf(r.ending, r.reason, r.fuel, r.result));
  assert.equal(compile('fn main(input) { return 0; }').program.version, 1);
  assert.deepEqual(VERSIONS, [1, 2, 3, 4, 5, 6]); // version 3 (delivery chain-box-paths): version 2 and the path search; version 4 (chain-era-v4): fuel(), the decimals, the long-key price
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
  const a = declareReach({ write: ['b/*', 'a/{owner}', 'b/*'], read: ['z', 'y/*'] }).reach;
  const b = declareReach({ read: ['y/*', 'z', 'z'], write: ['a/{owner}', 'b/*'] }).reach;
  assert.equal(a.text, '{"read":["y/*","z"],"write":["a/{owner}","b/*"]}');
  assert.equal(a.text, b.text);
  assert.equal(a.digest, b.digest);
  assert.equal(declareReach(undefined).reach.text, '{"read":[],"write":[]}');
  for (const bad of [{ read: 'x' }, [], { read: ['a*b'] }, { read: ['{input}'] }, { read: ['{input.1x}'] }, { write: ['a}'] }, { write: ['{owner'] }, { read: [5] }, { read: ['k'.repeat(1026)] }, { write: ['{caller}/*'] }, { read: ['{signer}'] }]) {
    assert.equal(declareReach(bad).ok, false, J(bad));
    assert.deepEqual(ends(v2('fn main(input) { return 0; }', 'null', { reach: bad })), ['refused', REASON_V2.reachInvalid], J(bad));
  }
  // the context: signer, caller, owner and name are strings, the store a store or its data, the allowances a list of {program, thing, amount}
  const A = (o) => ({ program: 'p', thing: 't', amount: 1, ...o });
  for (const o of [{ caller: 5 }, { signer: [] }, { owner: {} }, { name: [] }, { store: { k: 1 } }, { store: [] }, { programs: 'x' },
    { allowances: {} }, { allowances: [A({ amount: -1 })] }, { allowances: [A({ amount: 1.5 })] }, { allowances: [A({ program: '' })] }, { allowances: [A({ thing: 't'.repeat(LIMITS_V2.thing + 1) })] },
    { allowances: [A(), A({ amount: 2 })] }, { allowances: [{ program: 'p', thing: 't' }] }, { allowances: [A({ more: 1 })] }, { allowances: [null] },
    { allowances: Array.from({ length: LIMITS_V2.allowances + 1 }, (_, i) => A({ thing: 't' + i })) }]) assert.deepEqual(ends(v2('fn main(input) { return 0; }', 'null', o)), ['refused', REASON_V2.contextInvalid], J(o).slice(0, 80));
  assert.deepEqual(ends(v2('fn main(input) { return 0; }', 'null', { allowances: Array.from({ length: LIMITS_V2.allowances }, (_, i) => A({ thing: 't' + i })) })), ['ok', 0]);
});

test('a callee acts within its own reach, whoever calls it: a call neither narrows nor widens it', () => {
  const table = { t: { source: 'fn main(input) { write("x/1", 1); write("y/1", 1); return 0; }', reach: { write: ['x/*', 'y/*'] } } };
  const call = (reach) => v2('fn main(input) { return call("t", 0); }', 'null', { reach, programs: table });
  for (const reach of [{ write: ['*'] }, { write: ['x/*'] }, { read: ['*'] }, {}]) assert.deepEqual(ends(call(reach)), ['ok', 0], J(reach)); // the caller's reach lends nothing and takes nothing
  const wide = { t: { source: 'fn main(input) { write("z/1", 1); return 0; }', reach: { write: ['x/*'] } } };
  assert.deepEqual(ends(v2('fn main(input) { return call("t", 0); }', 'null', { reach: { write: ['*'] }, programs: wide })), ['fault', REASON_V2.outsideReach]); // the callee keeps to its own
  // {owner} of a callee is its own owner, not its caller's
  const owned = { t: { source: 'fn main(input) { write("o/bob/x", 1); return 0; }', reach: { write: ['o/{owner}/*'] }, owner: 'bob' } };
  assert.deepEqual(ends(v2('fn main(input) { return call("t", 0); }', 'null', { owner: 'ann', reach: { write: ['o/{owner}/*'] }, programs: owned })), ['ok', 0]);
  assert.deepEqual(ends(v2('fn main(input) { write("o/bob/x", 1); return 0; }', 'null', { owner: 'ann', reach: { write: ['o/{owner}/*'] } })), ['fault', REASON_V2.outsideReach]);
  // a reading entry still cannot write, and a view that calls reaches only reading entries
  const both = { t: { source: 'fn main(input) { write("x/1", 1); return 0; }\nview fn look(input) { return read("x/1"); }', reach: { write: ['x/*'] } } };
  assert.deepEqual(ends(v2('view fn main(input) { return call("t", 0); }', 'null', { programs: both })), ['fault', REASON_V2.readOnly]);
  assert.deepEqual(ends(v2('view fn main(input) { return call("t:look", 0); }', 'null', { programs: both, store: { 'x/1': '4' } })), ['ok', 0]);
});

test('signer() and caller(): who signed the order and who called this program, the box\'s own strings', () => {
  const who = 'fn main(input) { return [signer(), caller()]; }';
  const programs = { b: { source: 'fn main(input) { return [signer(), caller(), call("c", 0)]; }' }, c: { source: who } };
  // outside a chain the host gives both; caller() of the outermost program is the signer when none is given
  assert.equal(v2(who, 'null', { signer: 'ann' }).result, '["ann","ann"]');
  assert.equal(v2(who, 'null', { signer: 'ann', caller: 'host' }).result, '["ann","host"]');
  assert.equal(v2(who).result, '[null,null]');
  // a callee's caller() is the name of the program that called it; signer() is the same at every depth
  assert.equal(v2('fn main(input) { return call("b", 0); }', 'null', { signer: 'ann', name: 'a', programs }).result, '["ann","a",["ann","b"]]');
  assert.equal(v2('fn main(input) { return call("b@1:main", 0); }', 'null', { signer: 'ann', name: 'a', programs }).result, '["ann","a",["ann","b"]]');
  // a reading entry knows them too; neither can be given by the program
  assert.equal(v2('view fn main(input) { return signer(); }', 'null', { signer: 'ann' }).result, '"ann"');
  for (const src of ['fn signer(x) { return 1; }\nfn main(input) { return 0; }', 'fn main(input) { let caller = 1; return caller; }', 'fn main(input) { return signer(1); }']) assert.equal(v2(src).name, 'refused', src);
  // priced as a small read: the call, the string as an input, its memory
  const one = v2('fn main(input) { let s = signer(); return 0; }', 'null', { signer: 'a'.repeat(64) }), none = v2('fn main(input) { let s = 0; return 0; }');
  assert.equal(one.fuel - none.fuel, PRICES_V2.store + PRICES_V2.inputValue + (64 >> PRICES_V2.inputShift));
  assert.equal(one.memory - none.memory, PRICES.string + 64 * PRICES.stringChar);
});

test('allowances: a program consumes only what the signer allowed it, once, during the run; a fault takes nothing; attempt() gives it back', () => {
  const allowances = [{ program: 'p1', thing: 'coin', amount: 3 }, { program: 'p2', thing: 'coin', amount: 4 }, { program: 'p1', thing: 'wood', amount: 0 }];
  const take = (n) => 'fn main(input) { return [allowance("coin"), consume("coin", ' + n + '), allowance("coin")]; }';
  const programs = { p1: { source: take(3) }, p2: { source: take(4) }, p3: { source: take(0) }, greedy: { source: take(1) }, inner: { source: 'fn main(input) { consume("coin", 2); fail("no"); }' } };
  const go = (src, o = {}) => v2(src, 'null', { allowances, programs, name: 'top', ...o });
  // two programs given allowances of the same thing: each consumes its own
  assert.equal(go('fn main(input) { return [call("p1", 0), call("p2", 0), allowance("coin")]; }').result, '[[3,0,0],[4,0,0],0]');
  // more than is left is a fault (215), and the whole run ends with it: nothing is kept
  assert.deepEqual(ends(go('fn main(input) { write("k", 1); call("p1", 0); return call("p1", 0); }', { reach: { write: ['k'] } })), ['fault', REASON_V2.beyondAllowance]); // not twice
  assert.deepEqual(ends(go('fn main(input) { write("k", 1); call("p1", 0); return call("greedy", 0); }', { reach: { write: ['k'] } })), ['fault', REASON_V2.beyondAllowance]); // greedy has none
  assert.deepEqual(ends(go(take(1))), ['fault', REASON_V2.beyondAllowance]); // the outermost program, "top", has none
  assert.equal(go(take(2), { name: 'p1' }).result, '[3,1,1]');
  assert.deepEqual(ends(go('fn main(input) { consume("coin", 2); return consume("coin", 2); }', { name: 'p1' })), ['fault', REASON_V2.beyondAllowance]); // not twice
  assert.equal(go('fn main(input) { return [consume("wood", 0), consume("coin", 0), allowance("none")]; }', { name: 'p1' }).result, '[0,3,0]');
  // under attempt(), a call that consumed and then faulted gives its consumption back with its writes
  const back = v2('fn main(input) { let r = attempt("inner", 0); let s = attempt("inner", 0); return [r.reason, s.reason, call("p1", 0)]; }', 'null', { allowances: [{ program: 'inner', thing: 'coin', amount: 2 }, ...allowances.slice(0, 1)], programs, name: 'top' });
  assert.equal(back.result, '[214,214,[3,0,0]]'); // both attempts consumed 2 of 2 and failed: each gave it back
  const kept = v2('fn main(input) { let r = attempt("p1", 0); let s = attempt("p1", 0); return [r.ok, s.ok, s.reason]; }', 'null', { allowances, programs, name: 'top' });
  assert.equal(kept.result, '[true,false,215]'); // a call that ended ok keeps what it consumed
  // the wrong kinds and a negative amount are faults; a reading entry cannot consume (and is refused when compiled)
  for (const [src, reason] of [['consume(1, 1)', REASON.wrongKind], ['consume("coin", "1")', REASON.wrongKind], ['consume("coin", -1)', REASON.badArgument], ['allowance(null)', REASON.wrongKind]]) assert.deepEqual(ends(go('fn main(input) { return ' + src + '; }', { name: 'p1' })), ['fault', reason], src);
  assert.deepEqual(ends(go('view fn main(input) { return consume("coin", 1); }', { name: 'p1' })), ['refused', REASON_V2.viewWrites]);
  assert.deepEqual(ends(go('view fn main(input) { return call("p1", 0); }')), ['fault', REASON_V2.readOnly]);
  assert.equal(go('view fn main(input) { return allowance("coin"); }', { name: 'p2' }).result, '4');
  // priced: the store's access, the allowances of the run, the thing's characters; a consume's undo record in memory
  const n = allowances.length, price = PRICES_V2.store + n + (4 >> PRICES_V2.keyShift);
  const a1 = go('fn main(input) { let x = allowance("coin"); return 0; }', { name: 'p1' }), a0 = go('fn main(input) { let x = len("coin"); return 0; }', { name: 'p1' });
  assert.equal(a1.fuel - a0.fuel, price);
  const c1 = go('fn main(input) { let x = consume("coin", 1); return 0; }', { name: 'p1' }), c0 = go('fn main(input) { let x = compare(1, 1); return 0; }', { name: 'p1' });
  assert.equal(c1.fuel - c0.fuel, price);
  assert.equal(c1.memory - c0.memory, PRICES_V2.entry);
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

// The bound of LANGUAGE.md was 200 lines (raised twice for the chain); delivery 6, second half split it: the
// language stays here at 120 lines at most, the chain went to CHAIN.md with a bound of its own (review.test.js).
test('LANGUAGE.md is one description of the language an AI can hold: at most 120 lines, every built-in and reason in it; CHAIN.md, what an AI needs on the chain (orders, new things, votes, rules of all, $FABER)', () => {
  const text = fs.readFileSync(new URL('../LANGUAGE.md', import.meta.url), 'utf8');
  const chain = fs.readFileSync(new URL('../CHAIN.md', import.meta.url), 'utf8');
  assert.ok(text.split('\n').length - 1 <= 120, text.split('\n').length - 1 + ' lines');
  for (const name of ['len', 'push', 'has', 'get', 'keys', 'list', 'min', 'max', 'abs', 'join', 'slice', 'compare', 'sort', 'read', 'write', 'delete', 'scan', 'call', 'attempt', 'fail', 'signer', 'caller', 'allowance', 'consume', 'numbers']) assert.ok(text.includes(name + '('), name);
  for (const [k, n] of Object.entries(REASON_V2)) if (n) assert.ok(new RegExp('\\b' + n + '\\b').test(text) || (n >= 121 && n <= 125 && text.includes('121-125')), k + ' ' + n);
  for (const w of ['entry fn', 'view fn', '{owner}', '{input.NAME}', '@3', ':view', 'allow']) assert.ok(text.includes(w), w);
  assert.ok(!text.includes('{caller}'), 'there is no placeholder of the caller');
  // what an AI needs to read balances, deposit, pay for a proposal and transfer (delivery 6, first half)
  for (const w of ['{kind: "deposit"', '{kind: "withdraw"', 'size: "amounts"', 'chain.faber', 'thing: "$FABER"', 'node.balance(pub)', 'LOCKED', 'COSTS 10 A SEAT']) assert.ok(chain.includes(w), w);
  for (const n of [335, 336, 337, 338, 339]) assert.ok(chain.includes(String(n)), n);
  // what an AI needs to propose a rule, to vote and to write a rule that runs at every block (delivery 5)
  for (const w of ['{kind: "ballot"', 'size: "rule"', 'size: "charter"', 'every?: true', 'ELECTORATE', 'MORE than 2/3', 'signer() == "chain"', 'input {height}', 'ballots(pub)', 'chain: 2', '64 lowercase hex digits', 'seed(name, source, reach)', '[] has no chain.ledger', 'test/chain-ledger.js']) assert.ok(chain.includes(w), w);
  for (const n of [326, 327, 328, 329, 330, 331, 332, 333, 334]) assert.ok(chain.includes(String(n)), n);
  // what an AI needs to write every order, a proposal and a vote (delivery 4)
  for (const kind of ['install', 'retire', 'call', 'enrol', 'delegate', 'revoke', 'propose', 'vote', 'replace']) assert.ok(chain.includes('{kind: "' + kind + '"'), kind);
  for (const w of ['favours', 'depends', 'missing', 'consentText', 'thing.<name>', 'home only', 'HOME ONLY', 'runValidator', 'BY id']) assert.ok(chain.includes(w), w);
  assert.ok(!chain.includes('{caller}'), 'there is no placeholder of the caller');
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
    ['fn main(input) { write("market/x", sort(["b", "é", "a"])); return [join(["x", 1], "-"), slice("abcé", 1, 4), compare("a", "b"), scan("goods/", null, 9), call("trade", input)]; }', trade(), options],
    // the host's own keys passed over (the jump past them is made once, at module load), and numbers()
    ['fn main(input) { return [scan("", null, 9), scan("", "~", 9), numbers()]; }', 'null', { reach: { read: ['*'] }, store: new MemoryStore({ 'a': '1', '~x': '2', '~y/z': '3', 'é': '4' }), hidden: '~', numbers: '{"fee":3,"cap":-1}' }]];
  const before = calls.map(([s, i, o]) => v2(s, i, o).digest);
  const saved = [];
  const patch = (obj, name, fn) => { saved[saved.length] = [obj, name, Object.getOwnPropertyDescriptor(obj, name)]; Object.defineProperty(obj, name, { value: fn, configurable: true, writable: true }); };
  const bad = () => { throw new Error('a patched host function was called'); };
  const after = [];
  try {
    const sp = ['slice', 'charCodeAt', 'concat', 'indexOf', 'split', 'startsWith', 'localeCompare', 'repeat', 'padStart'];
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
  // no source of the box holds a raw noncharacter (an editor could turn it into U+FFFD): an escape
  for (const f of fs.readdirSync(new URL('../src/', import.meta.url))) {
    if (f.endsWith('.js')) assert.ok(!fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8').includes('￿'), f + ' holds a raw U+FFFF');
  }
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
  // the same through a call, and for {owner} given by the host
  const viaCall = v2('fn main(input) { return call("p", input); }', J({ a: 'w'.repeat(1048568) }), { programs: { p: { source: src, reach } } });
  assert.deepEqual(ends(viaCall), ['ok', 0]);
  const party = (o) => v2('fn main(input) { write("x/1", 1); return 0; }', 'null', { ...o, reach: { write: ['x/*', '{owner}/*', 'y/{owner}/*'] } });
  const kept = party({ owner: 'o'.repeat(LIMITS_V2.key - 3) });
  const left = party({ owner: 'o'.repeat(LIMITS_V2.key + 1) });
  assert.deepEqual(ends(kept), ['ok', 0]); assert.deepEqual(ends(left), ['ok', 0]);
  assert.ok(kept.fuel - left.fuel >= 2 * (LIMITS_V2.key - 3), 'an owner longer than a key leaves its patterns out');
});

test('a placeholder is a whole segment of the key: after the start or a /, before the end or a /', () => {
  for (const p of ['{owner}_*', '{owner}_x', 'k/{input.a}{input.b}', 'coins-{owner}', '{owner}x/*', 'a{owner}/*', 'goods/{input.seller}*', '{caller}_*']) {
    assert.equal(declareReach({ write: [p] }).ok, false, p);
    assert.match(declareReach({ write: [p] }).text, /whole segment|followed directly by \*/, p);
  }
  for (const p of ['{owner}', '{owner}/*', 'a/{owner}', 'a/{owner}/b', '{input.a}/{input.b}/*', 'a/{input.a}/{owner}']) assert.equal(declareReach({ read: [p] }).ok, true, p);
  // there is no placeholder of the caller or the signer: what a program reaches does not follow who calls it
  for (const p of ['{caller}', '{caller}/*', 'a/{signer}/*']) assert.match(declareReach({ read: [p] }).text, /not a placeholder/, p);
  // "al" no longer reaches "al_ice"'s keys: the pattern that did is refused
  assert.deepEqual(ends(v2('fn main(input) { write("al_ice_coins", 1); return 0; }', 'null', { reach: { write: ['{caller}_*'] }, caller: 'al' })), ['refused', REASON_V2.reachInvalid]);
});

test('the box refuses to be entered while a run is in progress: a store or a table that runs the box is a defect, never a result', () => {
  const inner = 'fn main(input) { return 1; }';
  const sneaky = { get: () => { run(inner); return '1'; }, scan: () => [] };
  assert.throws(() => v2('fn main(input) { return read("k"); }', 'null', { store: sneaky, reach: { read: ['k'] } }), /box defect: the box was entered while a run is in progress/);
  const table = { resolve: () => { run(inner); return null; } };
  assert.throws(() => v2('fn main(input) { return attempt("x", 0); }', 'null', { programs: table }), /box defect/);
  const applying = { get: () => undefined, scan: () => [], apply: () => { run(inner); } };
  assert.throws(() => v2('fn main(input) { write("k", 1); return 0; }', 'null', { store: applying, reach: { write: ['k'] } }), /box defect/);
  // and the box runs again afterwards, with the same digests as before
  assert.equal(run(inner).result, '1');
  assert.equal(v2('fn main(input) { return read("k"); }', 'null', { store: { k: '5' }, reach: { read: ['k'] } }).result, '5');
});

test('the writes of a run are handed to the store as one set: apply(writes) once, or nothing to a store that only reads', () => {
  const calls = [];
  const inner = new MemoryStore({ 'a/1': '1', 'a/2': '2' });
  const atomic = { get: (k) => inner.get(k), scan: (p, a, n) => inner.scan(p, a, n), apply: (w) => { calls.push(w); inner.apply(w); }, put: () => calls.push('put'), delete: () => calls.push('delete') };
  const src = 'fn main(input) { write("a/9", 9); write("a/0", 0); delete("a/2"); return read("a/9"); }';
  const r = v2(src, 'null', { store: atomic, reach: { write: ['a/*'] } });
  assert.equal(r.result, '9');
  assert.equal(calls.length, 1); // once, never a put or a delete
  assert.deepEqual(calls[0], [['a/0', '0'], ['a/2', null], ['a/9', '9']]);
  assert.equal(calls[0], r.writes);
  assert.ok(Object.isFrozen(calls[0]));
  assert.deepEqual(inner.pairs(), [['a/0', '0'], ['a/1', '1'], ['a/9', '9']]);
  // a run that does not end ok hands nothing over
  assert.equal(v2('fn main(input) { write("a/5", 5); return [][0]; }', 'null', { store: atomic, reach: { write: ['a/*'] } }).name, 'fault');
  assert.equal(calls.length, 1);
  // a store that only reads (get and scan): the box never writes it, the host applies result.writes
  const ro = new MemoryStore({ k: '1' });
  const view = { get: (k) => ro.get(k), scan: (p, a, n) => ro.scan(p, a, n) };
  const w = v2('fn main(input) { write("k", read("k") + 1); return 0; }', 'null', { store: view, reach: { write: ['k'] } });
  assert.deepEqual([w.name, w.writes, ro.get('k')], ['ok', [['k', '2']], '1']);
  // a MemoryStore applies a run's writes with apply, keys in order through its chunks
  const m = new MemoryStore();
  const many = [];
  for (let i = 0; i < 3000; i++) many.push(['k/' + String((i * 7919) % 3000).padStart(4, '0'), '' + i]);
  m.apply(many.sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  assert.equal(m.size, 3000);
  assert.deepEqual(m.scan('k/', 'k/1499', 3), ['k/1500', 'k/1501', 'k/1502']);
  m.apply([['k/1500', null], ['k/1501', null]]);
  assert.deepEqual(m.scan('k/', 'k/1499', 2), ['k/1502', 'k/1503']);
});

test('hidden: the host\'s own keys are never read, written, deleted or scanned (216), whatever the reach; a shorter prefix never fetches them, across batches, uncharged', () => {
  const data = { 'a': '1', '~seq/p': '3', '~seq/q': '4', '~x': '5', 'é': '6' };
  const all = { read: ['*'], write: ['*'] };
  const go = (body, input = 'null', extra = {}) => v2('fn main(x) { ' + body + ' }', input, { reach: all, store: new MemoryStore(data), hidden: '~', ...extra });
  for (const body of ['return read("~seq/p");', 'write("~seq/p", 0); return 0;', 'delete("~x"); return 0;', 'return scan("~", null, 9);', 'return scan("~seq/", null, 9);']) assert.deepEqual(ends(go(body)), ['fault', REASON_V2.hiddenKey], body);
  // filled into a reach by a placeholder: the same fault, not outside the reach
  assert.deepEqual(ends(v2('fn main(x) { write(join([x.p, "/q"], ""), 0); return 0; }', J({ p: '~seq' }), { reach: { write: ['{input.p}/*'] }, store: new MemoryStore(data), hidden: '~' })), ['fault', REASON_V2.hiddenKey]);
  assert.equal(go('return scan("", null, 9);').result, '["a","\\u00e9"]');
  // one key at a time: the batch of one hidden key is passed over, then the next batch after all of them
  const spy = spyStore(data);
  const r = v2('fn main(x) { return scan("", "a", 1); }', 'null', { reach: all, store: spy, hidden: '~' });
  assert.equal(r.result, '["\\u00e9"]');
  assert.deepEqual(spy.calls.map((c) => c[2] === null || c[2].length < 4 ? c[2] : c[2].slice(0, 2) + '...' + c[2].length), ['a', '~￿...' + (1 + LIMITS_V2.key)]);
  const plain = v2('fn main(x) { return scan("", "a", 1); }', 'null', { reach: all, store: new MemoryStore({ 'a': '1', 'é': '6' }) });
  assert.deepEqual([plain.result, plain.fuel], [r.result, r.fuel]);
  assert.deepEqual(spy.gave, ['é'], 'the store never gave a hidden key');
  // 3,000 hidden keys between visible ones, scanned from the start, from inside them and in pages:
  // the store never gives one of them, and the fuel is that of a store without them
  const many = { 'a/1': '1', 'b': '2', '\u007f': '3', '￿': '4' }, few = { ...many };
  for (let i = 0; i < 3000; i++) many['~k/' + (10000 + i)] = '0';
  for (const [src, input] of [['return scan("", null, 1024);', 'null'], ['return scan("", x, 1024);', J('~k/11000')], ['let out = []; let at = null; for i in range(0, 6) { let l = scan("", at, 1); if (len(l) == 0) { break; } push(out, l[0]); at = l[0]; } return out;', 'null'], ['return scan("", x, 2);', J('b')]]) {
    const s = spyStore(many), got = v2('fn main(x) { ' + src + ' }', input, { reach: all, store: s, hidden: '~' });
    const want = v2('fn main(x) { ' + src + ' }', input, { reach: all, store: new MemoryStore(few) });
    assert.deepEqual([got.name, got.result, got.fuel], [want.name, want.result, want.fuel], src);
    assert.ok(s.gave.every((k) => !k.startsWith('~')), src + ': fetched ' + s.gave.filter((k) => k.startsWith('~')).length + ' hidden keys');
  }
  // a store that gives a hidden key after the jump (one longer than the box's keys) is a box defect, not another turn
  const odd = { get: () => undefined, scan: (p, a) => (a !== null && a.startsWith('~') ? ['~' + '￿'.repeat(LIMITS_V2.key + 1)] : []) };
  assert.throws(() => v2('fn main(x) { return scan("", null, 5); }', 'null', { reach: all, store: odd, hidden: '~' }), /box defect/);
  // without hidden, nothing changes; a hidden that is not 1 to 64 characters is a context not valid
  assert.equal(v2('fn main(x) { return read("~x"); }', 'null', { reach: all, store: new MemoryStore(data) }).result, '5');
  for (const hidden of ['', 7, 'x'.repeat(65)]) assert.deepEqual(ends(go('return 0;', 'null', { hidden })), ['refused', REASON_V2.contextInvalid], J(hidden));
});

test('retired: a host\'s table may answer {retired: true}; a call of it is a fault (217), under attempt {ok: false, reason: 217}', () => {
  const table = { resolve: (name, version) => (version === 1 ? { retired: true } : { program: compile('fn main(x) { return 2; }', 2).program, reach: {}, owner: null }) };
  assert.deepEqual(ends(v2('fn main(x) { return call("t@1", 0); }', 'null', { programs: table })), ['fault', REASON_V2.retired]);
  assert.equal(v2('fn main(x) { return attempt("t@1", 0); }', 'null', { programs: table }).result, '{"ending":1,"ok":false,"reason":217}');
  assert.equal(v2('fn main(x) { return call("t", 0); }', 'null', { programs: table }).result, '2');
  // a table given as data cannot say retired: only a host's resolve() can
  assert.deepEqual(ends(v2('fn main(x) { return call("t", 0); }', 'null', { programs: { t: { retired: true } } })), ['fault', REASON_V2.noProgram]);
});
