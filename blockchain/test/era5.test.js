// Era version 5 (blockchain/CONTRACT.md row 9a, "Versions of the box"; LANGUAGE.md) in the box alone: which of the two
// stores a run asks for a key (its own keys live, every other as the last block left them); that a pure call is told
// nothing of the block; that versions 1 to 4 have none of it; what a read, a pure call, a message and the applying of
// one cost; and what era5.json holds. The vectors run in Node here (vectors.test.js) and in Chromium by engines.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile, run, ENDING, MemoryStore, REASON, REASON_V2, VERSIONS, VERSION } from '../src/box.js';
import { World } from '../src/state.js';
import { PRICES_V4, PRICES_V5, applyFuel, sendFuel } from '../src/prices.js';

const OWN = { read: ['*'], write: ['{self}/*'] };
const five = (source, input = 'null', o = {}) => run(source, input, { version: 5, name: 'a.p', reach: OWN, ...o });
/** A store that records the keys and prefixes it is asked for. */
function spy(data) {
  const inner = new MemoryStore(data), asked = [];
  return { asked, get(k) { asked.push(k); return inner.get(k); }, put(k, v) { inner.put(k, v); }, delete(k) { inner.delete(k); }, scan(p, a, n, b = null) { asked.push(p + '*'); return inner.scan(p, a, n, b); } };
}

test('version 5 stands beside the newer ones (version 6: era6.test.js); versions 1 to 4 have none of its built-ins, and it keeps every price of version 4', () => {
  assert.deepEqual([VERSION, VERSIONS.slice(0, 5)], [6, [1, 2, 3, 4, 5]]);
  for (const call of ['self()', 'exists("a")', 'send("b.q", 1, null)', 'sent(1)', 'stamp()']) {
    for (const v of [1, 2, 3, 4]) assert.equal(compile(`fn main(x) { return ${call}; }`, v).reason, REASON.unknownName, call + ' in version ' + v);
    assert.equal(compile(`fn main(x) { return ${call}; }`, 5).ok, true, call);
  }
  for (const k of Object.keys(PRICES_V4)) if (k !== 'version') assert.equal(PRICES_V5[k], PRICES_V4[k], k);
});

test('a program\'s own keys are asked of the live store, every other key of the last block\'s; a pure call asks the last block\'s alone', () => {
  const store = spy({ 'a.p/n': '2', 'b.q/n': '20', 'z': '9' }), before = spy({ 'a.p/n': '1', 'b.q/n': '10', 'z': '8' });
  const programs = { 'b.q': { era: 5, reach: { read: ['*'] }, source: 'view fn sees(x) { return [read("a.p/n"), read("b.q/n"), read("z"), scan("a.p/", null, 9), scan("b.q/", null, 9)]; } fn main(x) { return 0; }' } };
  const r = five('fn main(x) { write("a.p/m", 5); return [read("a.p/n"), read("b.q/n"), exists("z"), exists("a.p/m"), scan("a.p/", null, 9)]; }', 'null', { store, before, programs });
  assert.equal(r.result, '[2,10,true,true,["a.p/m","a.p/n"]]');
  assert.deepEqual([store.asked, before.asked], [['a.p/n', 'a.p/*'], ['b.q/n', 'z']]);
  store.asked.length = 0; before.asked.length = 0;
  const c = five('fn main(x) { write("a.p/m", 5); return call("b.q:sees", 0); }', 'null', { store, before, programs });
  assert.equal(c.result, '[1,10,8,["a.p/n"],["b.q/n"]]');
  assert.deepEqual([store.asked, before.asked], [[], ['a.p/n', 'b.q/n', 'z', 'a.p/*', 'b.q/*']]);
  // without `before` one store is both (a test case, a view at the head)
  assert.equal(five('fn main(x) { return [read("a.p/n"), read("b.q/n")]; }', 'null', { store: { 'a.p/n': '2', 'b.q/n': '20' } }).result, '[2,20]');
});

test('what a run sent is given only when it ends ok; what a failed attempt() sent is undone with it, its numbers taken again', () => {
  const programs = { 'b.q': { era: 5, reach: OWN, inbox: { fuel: 50 }, source: 'fn main(x) { return 0; }' }, 'a.r': { era: 5, reach: {}, source: 'fn main(x) { return 0; }' } };
  const ok = five('fn main(x) { return [send("b.q", {v: 1}, null), send("b.q", [2], null)]; }', 'null', { programs, sent: { last: 7 } });
  assert.deepEqual([ok.result, ok.messages.map((m) => [m.to, m.number, m.value, m.fuel, m.payer, m.carry])], ['[8,9]', [['b.q', 8, '{"v":1}', 50, null, []], ['b.q', 9, '[2]', 50, null, []]]]);
  for (const end of ['fail("no");', 'let y = 1 / 0;', 'while true { }']) assert.deepEqual(five(`fn main(x) { send("b.q", 1, null); ${end} return 0; }`, 'null', { programs, fuel: 5000 }).messages, [], end);
  // the call that may write is refused, so nothing is sent inside it
  const r = five('fn main(x) { let n = send("b.q", 1, null); let r = attempt("a.r", 0); return [n, r.reason, send("b.q", 2, null)]; }', 'null', { programs });
  assert.deepEqual([r.result, r.messages.map((m) => m.number)], ['[1,219,2]', [1, 2]]);
  // with a link (row 9b: World.linked is where it plugs in) such a call runs, live, and what it sent goes with its failure
  const linked = World.prototype.linked;
  World.prototype.linked = () => true;
  try {
    const both = { ...programs, 'a.r': { era: 5, reach: OWN, source: 'fn main(x) { write("a.r/n", x); send("b.q", x, null); if x == 2 { fail("no"); } return self(); }' } };
    const l = five('fn main(x) { send("b.q", 0, null); let a = attempt("a.r", 1); let b = attempt("a.r", 2); let c = attempt("a.r", 3); return [a.value, b.reason, c.ok, sent(3).state, sent(4).state, send("b.q", 4, null)]; }', 'null', { programs: both });
    assert.deepEqual([l.result, l.messages.map((m) => m.value), l.writes.map((w) => w.join())], ['["a.r",214,true,"waiting","unknown",4]', ['0', '1', '3', '4'], ['a.r/n,3']]);
  } finally { World.prototype.linked = linked; }
});

test('the digest covers what a run sent and where a run of messages stopped', () => {
  const programs = { 'b.q': { era: 5, reach: OWN, inbox: { fuel: 50 }, source: 'fn main(x) { return 0; }' } };
  const a = five('fn main(x) { send("b.q", 1, null); return 0; }', 'null', { programs }), b = five('fn main(x) { send("b.q", 2, null); return 0; }', 'null', { programs });
  assert.deepEqual([a.ending, a.fuel, a.result], [b.ending, b.fuel, b.result]);
  assert.notEqual(a.digest, b.digest);
});

test('the fuel of a read, a pure call, a message, and the applying of one of many in a shared run (the study\'s box: 91, 376, 515 and 204)', () => {
  // each as one more of the same in a program that does it already; names as short as the study's
  const programs = { 'ownr.q': { era: 5, reach: OWN, inbox: { fuel: 0 }, source: 'view fn price(x) { let s = read("ownr.q/state"); return s.stock * 2 + x; } fn main(x) { return 0; }' } };
  const o = { name: 'ownr.p', programs, before: { 'ownr.q/state': '{"level":3,"stock":12}' } };
  const fuel = (body) => { const r = five(`fn main(x) { ${body} return 0; }`, 'null', o); assert.equal(r.ending, ENDING.ok, r.text); return r.fuel; };
  const more = (body) => fuel(body + body) - fuel(body);
  const letters = (n) => Array.from({ length: n }, (_, i) => ({ block: 1, carry: [], from: 'ownr.p', fuel: 1000, number: i + 1, payer: null, value: '{"amount":3,"item":"wood"}' }));
  const take = 'entry fn take(x) { let k = join([self(), "/", x.item], ""); let n = 0; if exists(k) { n = read(k); } write(k, n + x.amount); return 0; } fn main(x) { return 0; }';
  const apply = (n) => { const r = five(take, '', { name: 'ownr.q', entry: 'take', deliver: letters(n) }); assert.equal(r.ending, ENDING.ok); return r.fuel; };
  const got = { read: more('read("ownr.q/state");'), call: more('call("ownr.q:price", 1);'), message: more('send("ownr.q", {amount: 3, item: "wood"}, null);'), apply: apply(101) - apply(100) };
  assert.deepEqual(got, { read: 50, call: 223, message: 463, apply: 220 });
  assert.equal(apply(100) - 99 * got.apply < apply(1) + 1, true, 'a shared run saves the call of each');
  // and what the sender pays besides for the applying, twice, when the inbox asks 300
  assert.deepEqual([applyFuel(0), applyFuel(300), sendFuel(6)], [0, 800, 401]);
  console.log('fuel: a read ' + got.read + ', a pure call ' + got.call + ', a message ' + got.message + ' (and 2 * (100 + what the inbox asks)), one of many applied ' + got.apply);
});

test('era5.json holds what version 5 adds: names, keys, one writer, the last block\'s data, the refused call, messages sent and applied', () => {
  const era5 = JSON.parse(fs.readFileSync(new URL('./vectors/era5.json', import.meta.url), 'utf8'));
  assert.ok(era5.length >= 50, era5.length + ' vectors');
  for (const w of ['self()', 'exists', 'one that spins', 'a scan across both', 'runs whole on what the last block left', 'attempt() sees it', 'sent(n)', 'carries', 'stamp()', 'narrower', 'version 4 has no send']) assert.ok(era5.some((v) => v.id.includes(w)), w);
  const reasons = new Set(era5.map((v) => v.reason));
  for (const r of [REASON_V2.noLink, REASON_V2.outsideReach, REASON_V2.beyondAllowance, REASON_V2.viewWrites]) assert.ok(reasons.has(r), 'reason ' + r);
  assert.ok(era5.some((v) => v.messages && v.messages.length) && era5.some((v) => v.budget.deliver));
});
