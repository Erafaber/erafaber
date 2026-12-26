// What the market costs (blockchain/CONTRACT.md row 11b): the dearest request of each kind and the dearest raid against the bounds game/README.md states ("The market"), what a land pays for its being there,
// and the limits of the game's market.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canon } from '../src/canon.js';
import { MARKET, MARKET_INBOX, plansParts } from '../game/lands.js';
import { withFault } from './lands-war.js';
import { GOODS, Trading, crammed, dice, each, held, kindOf, total } from './lands-market.js';

const J = JSON.stringify, all = each;
/** Lands that hold more than enough of everything. */
function rich(n = 24) { const T = Trading.of(7, n); assert.deepEqual(Object.keys(T.g.num.mat).sort(), GOODS); for (const p of T.plots) T.g.put(p, 'stock', { goods: all(2e8), room: 9e9 }); T.g.block(); return T; }
const ok = (r) => { assert.equal(r.ending, 0, r.text); return r; };
/** The message as the chain would bring it, in the fuel the inbox gives. */
const wake = (g, p, value, fuel = MARKET_INBOX.fuel) => g.call(MARKET, 'wake', null, null, fuel, { block: g.height, carry: [], from: g.name(p), fuel, number: 1, payer: g.owners.get(p), value: canon(value) });
/** Orders of land p, as many a block as it can give, each settled before the block after the next. */
function give(T, p, orders) {
  const g = T.g, fuel = []; let most = 0;
  for (let i = 0, still = 0; i < orders.length;) { const r = g.trade(p, orders[i]); if (r.ending === 0) { fuel.push(r.fuel); i++; still = 0; continue; } assert.match(r.text, /order again in the next/); assert.ok(still++ < 9, r.text); g.block(); for (const m of g.applied) { ok(m); if (m.to === MARKET) most = Math.max(most, m.fuel); } T.turns([p]); }
  T.settle([p]); return { fuel, most };
}
const PART = { shape: 'cylinder', material: 'crystal', x: 1, y: 0, z: 1, sx: 1, sy: 1, sz: 1, rot: 12.345, color: '#ffffff' };

test('the dearest request of each kind: an order fits a block beside the message it sends, one run of the keeper answers it with fuel to spare, whatever a silent seller has let lie there', { timeout: 60000 }, (t) => {
  const T = rich(), g = T.g, [V, A, B] = T.plots, seen = {};
  // the seller: twenty offers, each of every good for every good, three blueprints in some
  for (let i = 0; i < 4; i++) { ok(g.plans(V, 'save', { name: 'x'.repeat(40), parts: plansParts([PART]) })); g.block(); }
  const first = give(T, V, Array.from({ length: 20 }, (_, i) => ({ type: 'offer', give: all(99999), want: all(99990 + (i % 9)), plans: i > 14 ? [1, 2, 3] : [], to: A })));
  seen.offer = [Math.max(...first.fuel), first.most];
  assert.equal(kindOf(g.trade(V, { type: 'offer', give: { wood: 1 }, want: { wood: 2 } }).text), 'offers');
  // it falls silent: a record a block of what it is paid and given back lies there, nineteen of them
  const ids = g.offers({ of: V }).map((o) => o.id); let accept = [0, 0];
  for (const id of ids.slice(0, 19)) {
    const r = ok(g.trade(A, { type: 'accept', offer: id })); g.block(); const m = g.applied.find((x) => x.to === MARKET); ok(m); accept = [Math.max(accept[0], r.fuel), Math.max(accept[1], m.fuel)]; T.turns([A]); g.block(); T.turns([A]); g.block();
    if (g.bought(A).length > 3) { ok(g.plans(A, 'take')); g.block(); }
  }
  seen.accept = accept; assert.equal(g.dealings(V).came.length, 19);
  // the last: declined by whom it is addressed to
  const r = ok(g.trade(A, { type: 'cancel', offer: ids[19] })); g.block(); seen.cancel = [r.fuel, ok(g.applied[0]).fuel];
  // and its first order takes six of the records, its turns the rest
  const o = ok(g.trade(V, { type: 'offer', give: all(9), want: all(9) })); seen.back = [o.fuel, 0]; assert.equal(g.dealings(V).came.length, 14); g.block(); T.turns([V]); g.block(); T.turns([V]); g.block(); T.turns([V]); T.settle([V]);
  const free = (p) => g.own(p, 'stock').room - total(g.own(p, 'stock').goods), more = Array.from({ length: 19 }, (_, i) => 20 * (99999 - 99990 - (i % 9))).reduce((a, b) => a + b);
  assert.deepEqual([g.dealings(V).came, free(V)], [[], free(B) + more]);
  t.diagnostic(J({ ...seen, held: held(g) }));
  for (const [k, [order, run]] of Object.entries(seen)) assert.ok(order <= 74500 && run <= 13000, `${k}: ${order} ${run}`);
});

test('the dearest raids: over twenty offers of every good one message still brings what fuel allows and never fails; over plain ones all that the raiders carry', { timeout: 60000 }, (t) => {
  const seen = {};
  for (const [name, give1, want] of [['every good', all(1), 8], ['one good', { crossbow: 1 }, 10], ['three goods', { crossbow: 4, wood: 90, stone: 7 }, 40]]) {
    const T = rich(4), g = T.g, [V, A] = T.plots; give(T, V, Array.from({ length: 20 }, () => ({ type: 'offer', give: give1, want: all(9) }))); g.put(V, 'stock', { goods: {}, room: 9e9 }); g.block(); g.block();
    const r = ok(wake(g, A, Array.from({ length: 4 }, (_, i) => [3, g.name(V) + '/', 'u' + i, 10, 1, g.height, V]))); g.block();
    const got = (g.read(`${MARKET}/owed/${A}`) || []).map((o) => total(o[2])); seen[name] = [r.fuel, got.join(' '), g.offers().length];
    assert.ok(total(got) >= want, name + ' ' + J(seen)); assert.ok(r.fuel < 24000, J(seen));
    // whatever it reached: goods are in one place, and what is left of an offer touched is back
    const back = g.dealings(V).came.reduce((n, x) => n + total(x[1]), 0); assert.equal(total(got) + back + g.offers().reduce((n, o) => n + total(o.give), 0), 20 * total(give1));
  }
  t.diagnostic(J(seen));
});

test('a run of the keeper never fails for want of fuel, however full the keys of both lands are: the dearest of each kind alone, a cheap request before the dearest, four at once, raids; what has no fuel waits, and the first is always answered', { timeout: 60000 }, (t) => {
  const K = crammed(), seen = {};
  assert.ok(K.run().fuel < 5000);
  // each alone, with records taken and still listed, and with as many that nobody has taken
  for (const full of [{}, { taken: 0, untaken: 24 }, { taken: 12, untaken: 12 }]) for (const [name, pick] of Object.entries({ offer: (w) => w.offer, accept: (w) => w.accept(1), gone: (w) => w.gone, cancel: (w) => w.cancel('A', 1), decline: (w) => w.cancel('V', 1) })) {
    const w = crammed(full); w.asks([pick(w)]); const r = ok(w.run()); w.g.block(); seen[name] = Math.max(seen[name] || 0, r.fuel); assert.equal(w.g.dealings(w.A).asks.length, 0, name); if (name === 'accept') assert.equal(w.g.dealings(w.A).said.at(-1)[2], 'accepted');
  }
  t.diagnostic(J(seen)); assert.ok(Object.values(seen).every((n) => n <= 22000), J(seen));
  // a dear one after others: every message answers one at least, and in the end all are answered
  for (const pick of [(w) => [w.cancel('B', 1), w.accept(1)], (w) => [w.offer, w.accept(1)], (w) => [w.accept(1), w.accept(2), w.accept(3), w.cancel('B', 1)], (w) => [w.cancel('B', 1), w.cancel('B', 2), w.cancel('V', 1), w.offer]]) {
    const w = crammed(), list = pick(w); w.asks(list); let left = list.length, runs = 0; while (left) { ok(w.run()); w.g.block(); const now = w.g.dealings(w.A).asks.length; assert.ok(now < left, `${left} wait`); left = now; runs++; } assert.ok(runs <= list.length);
  }
  // and at random, with raids before the requests and offers of the raided under way
  const at = dice(11); let most = 0, brought = 0, waited = 0;
  for (let i = 0; i < 160; i++) {
    const w = crammed({ open: at(2) ? 20 : 2 + at(19), kinds: at(2) ? 20 : 1 + at(20), n: [1, 7, 99999][at(3)], taken: at(2) ? 24 : at(14), untaken: at(2) ? 0 : at(11), line: at(2) ? 80 : at(81), owed: at(2) ? 0 : at(12) }), last = w.g.offers({ of: w.V }).length - 1;
    w.asks(Array.from({ length: 1 + at(4) }, () => [w.accept(at(last)), w.accept(at(last)), w.cancel('B', at(last)), w.cancel('V', at(last)), w.cancel('A', at(last)), w.offer, w.gone][at(7)])); if (at(3)) w.empty(); if (at(2)) w.asks([w.offer.with(3, w.B)], w.V);
    const raid = at(3) ? [...w.raid(w.V, 1 + at(8)), ...(at(2) ? w.raid(w.B, 1 + at(4)) : [])] : [], r = w.run(raid); assert.equal(r.ending, 0, J([i, r.text, raid.length])); most = Math.max(most, r.fuel); w.g.block();
    brought += (w.g.read(`${MARKET}/owed/${w.A}`) || []).filter((o) => o[1].startsWith('u98.')).length; if (!raid.length) assert.ok(w.g.read(`${MARKET}/at/${w.A}`).took > 0, 'the first is answered'); waited += w.g.dealings(w.A).asks.length;
  }
  t.diagnostic(J({ most, brought, waited })); assert.ok(brought > 60 && waited > 60, J({ brought, waited }));
});

test('no raid costs its message, whatever number of each good the seller offers and whatever requests of its own wait: one land raided or two in a message', { timeout: 120000 }, (t) => {
  const run = (n, owed, units, waits, two, texts) => {
    const w = crammed({ n, owed, texts }); w.empty();
    // (one piece of each good in each request: raiders take some of them, and go on to the offers; or as much as there may be)
    const few = each(1); if (waits) w.asks([w.offer.with(1, few), w.accept(1).with(2, few), w.offer.with(1, few), w.accept(2)].slice(0, waits), w.V);
    const r = w.run([...w.raid(w.V, units), ...(two ? w.raid(w.B, units) : [])]); w.g.block(); return [r, (w.g.read(`${MARKET}/owed/${w.A}`) || []).filter((o) => o[1].startsWith('u98.')).reduce((k, o) => k + total(o[2]), 0)];
  };
  let most = [0], least = [1e9];
  for (const n of [1, 3, 5, 7, 12, 99999]) for (const owed of [0, 8, 11]) for (const units of [1, 2, 3, 4]) for (const [waits, two] of [[0, false], [3, false], [4, false], [3, true]]) {
    const say = J({ n, owed, units, waits, two }), [r, got] = run(n, owed, units, waits, two); assert.equal(r.ending, 0, `${say}: ${r.text}`); if (r.fuel > most[0]) most = [r.fuel, say]; if (got < least[0]) least = [got, say];
  }
  t.diagnostic(J({ most, least })); assert.ok(least[0] >= 1, 'no raid comes home with nothing: ' + J(least));
  // the fault that was: what is written after the last offer is not reckoned with
  const blind = withFault('let need = T.rest + T.gift + T.kind * (len(s.pool) + len(t)) + ending(K);', 'let need = T.rest;', 'market'); assert.ok([1, 3, 5, 7, 12, 99999].some((n) => [0, 8, 11].some((owed) => run(n, owed, 4, 0, false, blind)[0].ending !== 0)));
});

test('what a land pays for the market: nothing without a deal there, and with offers open its quiet turns stay quiet; it wakes when the keeper has something for it', { timeout: 60000 }, (t) => {
  const T = Trading.of(9, 4), g = T.g, [V, A, B] = T.plots; for (const p of T.plots) g.put(p, 'units', g.own(p, 'units').map((u) => ({ ...u, order: { type: 'idle' }, state: 'idle' })));
  const quiet = (r) => r.writes.length === 2, run = (n, who = [V, A, B]) => { const out = []; for (let i = 0; i < n; i++) { g.block(); out.push(who.map((p) => ok(g.turn(p)))); } return out; };
  run(5); const none = run(10); assert.ok(none.every((l) => l.every(quiet)), 'a land where nothing happens is quiet');
  const id = ok(g.trade(V, { type: 'offer', give: { gold: 1 }, want: { wood: 1 } })).result.offer; run(3);
  const open = run(10); assert.ok(open.every((l) => l.every(quiet)), 'offers open wake nobody');
  const fuel = [none.at(-1)[0].fuel, open.at(-1)[0].fuel, none.at(-1)[1].fuel, open.at(-1)[1].fuel]; assert.equal(fuel[2], fuel[3], 'another land pays nothing'); assert.ok(fuel[1] - fuel[0] < 1000, J(fuel));
  g.trade(A, { type: 'accept', offer: id }); g.block(); const same = ok(g.turn(V)); assert.ok(quiet(same)); g.block(); const next = ok(g.turn(V)); assert.ok(!quiet(next) && g.own(V, 'stock').goods.wood > 0); t.diagnostic(J({ fuel, woken: next.fuel }));
  // and is quiet again, as if there had been no market
  run(2); assert.ok(run(3).every((l) => l.slice(0, 1).every(quiet))); assert.equal(g.own(V, 'turn').deal, undefined);
});
