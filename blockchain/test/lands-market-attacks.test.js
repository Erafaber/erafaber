// The market when several want the same thing at once, and those who would cheat it (blockchain/CONTRACT.md row 11b; blockchain/study/programs/CHECK.md, section F, the toy). In the box; on a chain of
// version 8: lands-market-chain.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canon } from '../src/canon.js';
import { LAND, MARKET, MARKET_INBOX, PLANS, plansParts } from '../game/lands.js';
import { withFault } from './lands-war.js';
import { GOODS, Trading, each, goodsOf, held, kindOf, stand, total } from './lands-market.js';

const J = JSON.stringify, ok = (r) => { assert.equal(r.ending, 0, r.text); return r.result; };
/** n lands with these goods each, in the order of their names: messages of one block are applied in it. */
function lands(n, goods = { coin: 50 }, { room = 5000, texts, seed = 5 } = {}) {
  const T = Trading.of(seed, n, texts ? { texts } : {}), g = T.g; for (const p of T.plots) g.put(p, 'stock', { goods: { ...goods }, room }); g.block();
  return { T, g, plots: [...T.plots].sort((a, b) => (g.name(a) < g.name(b) ? -1 : 1)) };
}
const step = (T, plots = T.plots) => { T.g.block(); T.turns(plots); };
const said = (g, p, id) => g.dealings(p).said.filter((x) => x[1] === id).map((x) => x[2]).at(-1);
const has = (g, p) => g.own(p, 'stock').goods, unitsOf = (g, p) => g.own(p, 'units').map((u) => u.id);
/** All goods stay what they were, looked at after every step. */
const counted = (g) => { const was = J(goodsOf(g)); return () => assert.equal(J(goodsOf(g)), was); };

test('the toy: one bow sold to two buyers in one block, each way round: one has it, the other its coins back, the seller one price; a trade ordered in h is decided in h + 1 and in hand in h + 2', () => {
  for (const [first, second, seller] of [[0, 1, 2], [1, 2, 0], [0, 2, 1]]) for (const turned of [false, true]) {
    const { T, g, plots } = lands(3), S = plots[seller], X = plots[turned ? second : first], Y = plots[turned ? first : second], [win, lose] = g.name(X) < g.name(Y) ? [X, Y] : [Y, X], same = counted(g);
    g.put(S, 'stock', { goods: { bow: 1 }, room: 5000 }); g.block(); const all = counted(g);
    const { offer } = ok(g.trade(S, { type: 'offer', give: { bow: 1 }, want: { coin: 30 } })); all(); step(T); step(T); all();
    const h = g.height; ok(g.trade(X, { type: 'accept', offer })); ok(g.trade(Y, { type: 'accept', offer })); all(); assert.deepEqual([has(g, X).coin, has(g, Y).coin], [20, 20]);
    step(T); all(); g.block(); assert.deepEqual([g.offers(), said(g, win, offer), said(g, lose, offer), said(g, S, offer)], [[], 'accepted', 'there is no such offer: it was accepted, cancelled or seized, or never made', `accepted by land ${win}`]);
    assert.equal(g.height, h + 2); T.turns(T.plots); all();
    assert.deepEqual([has(g, win), has(g, lose), has(g, S)], [{ bow: 1, coin: 20 }, { coin: 50 }, { coin: 30 }]); for (const p of plots) assert.equal(g.own(p, 'stock').room, 5000);
    assert.ok(same);
  }
});

test('one accepts and one raids in the same block, each way round: the bow is sold or stolen, never both; two raiders of a block share what there is', () => {
  for (const [raider, buyer, seller] of [[0, 1, 2], [1, 0, 2], [2, 0, 1], [0, 2, 1]]) {
    const { T, g, plots } = lands(3, {}), S = plots[seller], R = plots[raider], B = plots[buyer]; g.put(S, 'stock', { goods: { bow: 1, wood: 0 }, room: 5000 }); g.put(B, 'stock', { goods: { coin: 9 }, room: 5000 }); g.block();
    const all = counted(g), { offer } = ok(g.trade(S, { type: 'offer', give: { bow: 1 }, want: { coin: 9 } })); step(T); step(T); g.block();
    stand(g, R, S, unitsOf(g, R).slice(0, 1)); g.block(); T.turns([R]); ok(g.trade(B, { type: 'accept', offer })); for (let i = 0; i < 4; i++) { step(T); all(); }
    const stolen = raider < buyer, spoil = g.own(R, 'units').map((u) => u.carry).find((c) => Object.keys(c).length) || {};
    // whose message comes first; the coins paid are no loot of that block's: they lie in a record the seller has not seen, as good as in its stock for whoever comes after
    assert.deepEqual([spoil, has(g, B), g.offers()], [stolen ? { bow: 1 } : { coin: 9 }, stolen ? { coin: 9 } : { bow: 1 }, []], J([raider, buyer, seller]));
  }
  const { T, g, plots } = lands(3, {}), [A, S, B] = plots; g.put(S, 'stock', { goods: { wood: 4, coin: 12 }, room: 5000 }); g.block(); const all = counted(g);
  ok(g.trade(S, { type: 'offer', give: { coin: 12 }, want: { gold: 1 } })); step(T); step(T); g.block(); for (const p of [A, B]) stand(g, p, S, unitsOf(g, p).slice(0, 1)); g.block(); T.turns([A, B]);
  for (let i = 0; i < 4; i++) { step(T); all(); }
  const load = (p) => total(g.own(p, 'units').reduce((c, u) => ({ ...c, ...u.carry }), {})); assert.deepEqual([load(A), load(B), has(g, S)], [10, 6, {}]);
});

test('nobody wakes the keeper but a land, and nothing but a land\'s own key makes a request: orders, programs of a like name, copies without a land, wrong inputs', () => {
  const { T, g, plots } = lands(3), [A, B] = plots, { offer } = ok(g.trade(A, { type: 'offer', give: { coin: 5 }, want: { coin: 1 } })); step(T); step(T); g.block();
  const keys = () => J([...g.state.pairs()].filter(([k]) => k.startsWith(MARKET + '/'))), was = keys(), who = g.owners.get(B);
  const say = (from, value) => g.call(MARKET, 'wake', null, null, MARKET_INBOX.fuel, { block: g.height, carry: [], from, fuel: MARKET_INBOX.fuel, number: 1, payer: who, value: canon(value) });
  const raid = [[3, g.name(A) + '/', 'u1', 10, 1, g.height, A]];
  assert.notEqual(g.call(MARKET, 'wake', raid, who).ending, 0);
  for (const from of [who + '.land', who + '.chain', 'chain.lands.' + who, LAND, MARKET, LAND + '.' + 'f'.repeat(64)]) assert.equal(say(from, raid).ending, 0, from);
  assert.equal(keys(), was, 'nothing came of them');
  // inputs that a land's text never sends: the run faults or finds nothing to do
  for (const v of [null, 7, 'x', {}, [[3]], [[3, 'x', 'y', 10, 1, g.height, 0]], [[9, 1]]]) say(g.name(B), v);
  const strip = (s) => s.replace(/"hit":\[[^\]]*\]/g, ''); assert.equal(strip(keys()), strip(was));
  // to a land: only its participant trades for it, and an order of no shape is refused whole
  assert.notEqual(g.trade(A, { type: 'cancel', offer }, B).ending, 0); assert.notEqual(g.trade(A, { type: 'cancel', offer }, g.owners.get(B)).ending, 0);
  const pairs = J(g.pairs(B)), bad = [{ type: 'offer', give: { coin: -5 }, want: { coin: 1 } }, { type: 'offer', give: { coin: 0 }, want: {} }, { type: 'offer', give: { coin: 100001 }, want: {} }, { type: 'offer', give: { gem: 1 }, want: {} }, { type: 'offer', give: [5], want: {} },
    { type: 'offer', give: { coin: '5' }, want: {} }, { type: 'offer', give: { coin: 1 }, want: { coin: 1 }, to: 99 }, { type: 'offer', give: { coin: 1 }, want: { coin: 1 }, to: -2 }, { type: 'offer', give: { coin: 1 }, plans: ['1'] }, { type: 'offer', plans: [1, 1], want: { coin: 1 } },
    { type: 'offer', give: { coin: 1 } }, { type: 'offer' }, { type: 'offer', give: { coin: 51 }, want: { wood: 1 } }, { type: 'accept', offer: 'x'.repeat(50000) }, { type: 'accept', offer: '' }, { type: 'accept', offer: 7 }, { type: 'steal', offer }, {}, []];
  for (const o of bad) { const r = g.trade(B, o); assert.notEqual(r.ending, 0, J(o).slice(0, 80)); assert.deepEqual(r.writes, []); } assert.equal(J(g.pairs(B)), pairs, 'a refused order leaves nothing aside');
});

test('twenty-three lands at one offer: the first has it, every other its goods and room again within the bound; no land keeps the others waiting by asking for much', () => {
  const { T, g, plots } = lands(24), S = plots[11], all = counted(g), others = plots.filter((p) => p !== S), { offer } = ok(g.trade(S, { type: 'offer', give: { coin: 50 }, want: { coin: 7 } })); step(T); step(T); g.block();
  for (const p of others) ok(g.trade(p, { type: 'accept', offer })); all(); step(T); all();
  const runs = g.applied.filter((m) => m.to === MARKET); assert.equal(runs.length, 23); const fuel = runs.reduce((n, m) => n + m.fuel, 0); assert.ok(fuel < 226000, 'one block of the keeper holds them all: ' + fuel);
  step(T); all(); assert.deepEqual(others.map((p) => has(g, p).coin), [93, ...Array(22).fill(50)]); for (const p of plots) assert.equal(g.own(p, 'stock').room, 5000);
});

test('goods are not saved from a raider by offering them, by calling them back or by paying them away and back: one trip at most, of a land that never traded', () => {
  // offered as the raiders arrive, called back as they leave, for 60 blocks; `traded`: the land has dealt with the keeper before
  const played = (traded, dodge) => {
    const { T, g, plots } = lands(3, {}), [A, S] = plots; g.put(S, 'stock', { goods: { coin: 60 }, room: 5000 }); g.block(); const all = counted(g);
    if (traded) { const { offer } = ok(g.trade(S, { type: 'offer', give: { coin: 1 }, want: { gold: 1 } })); step(T); step(T); ok(g.trade(S, { type: 'cancel', offer })); step(T); step(T); g.block(); }
    const trips = [], us = unitsOf(g, A).slice(0, 1);
    for (let i = 0; i < 4; i++) {
      stand(g, A, S, us); g.block();
      // S sees them at its stockpile and orders in the same block: before their message, which the next applies
      const stock = has(g, S).coin || 0, mine = g.offers({ of: S }); if (dodge) { if (stock) ok(g.trade(S, { type: 'offer', give: { coin: stock }, want: { gold: 9 } })); else if (mine.length) ok(g.trade(S, { type: 'cancel', offer: mine[0].id })); }
      T.turns([A]); for (let k = 0; k < 4; k++) { step(T, [S, A]); all(); }
      trips.push(total(g.own(A, 'units').find((u) => u.id === us[0]).carry)); const spoil = g.own(A, 'units').find((u) => u.id === us[0]).carry; if (Object.keys(spoil).length) { const s = g.own(A, 'stock'); g.put(A, 'stock', { ...s, goods: { coin: (s.goods.coin || 0) + spoil.coin } }); }
      g.put(A, 'units', g.own(A, 'units').map((u) => ({ ...u, carry: {} })));
    }
    return trips;
  };
  assert.deepEqual(played(true, false), [10, 10, 10, 10]); assert.deepEqual(played(true, true), [10, 10, 10, 10]);
  assert.deepEqual(played(false, true), [0, 10, 10, 10], 'only the first raid ever on a land that offers for the first time as it arrives goes home empty');
});

/** Two raiders of a block, a unit with room for ten each, at the stockpile of S, which has 40 wood and 14 gold and nothing in its stock. order: the places of S and of the raiders by name; what S does
 * in the block they arrive. cheap: into how many offers the wood goes. -> what the raiders have, in all. */
const HIDES = {
  'offers it then, the first time or again': (g, S) => ok(g.trade(S, { type: 'offer', give: { gold: 14 }, want: { bow: 9 } })),
  // (two orders are what a land's fuel allows in a block)
  'offers it then, behind a dear request': (g, S) => { for (const give of [{ wood: 2 }, { gold: 14 }]) ok(g.trade(S, { type: 'offer', give, want: each(9) })); },
  'has it open and calls back the wood': (g, S, open) => { for (const id of open.wood.slice(0, 2)) ok(g.trade(S, { type: 'cancel', offer: id })); },
  'has it open and calls it back': (g, S, open) => ok(g.trade(S, { type: 'cancel', offer: open.gold })),
};
function hidden(way, [s, a, b], { texts, cheap = 1 } = {}) {
  const { T, g, plots } = lands(3, {}, { texts }), S = plots[s], R = [plots[a], plots[b]], then = way.startsWith('offers'); g.put(S, 'stock', { goods: { gold: 14, wood: 42 }, room: 5000 }); g.block(); const all = counted(g);
  const offer = (give) => { let r; while ((r = g.trade(S, { type: 'offer', give, want: { bow: 1 } })).ending) step(T); return r.result.offer; };
  const open = { wood: Array.from({ length: cheap }, (_, i) => offer({ wood: Math.floor(40 / cheap) + (i < 40 % cheap ? 1 : 0) })) }; if (!then) open.gold = offer({ gold: 14 });
  // two pieces of wood for the offers of the block itself, or out of the way
  T.settle([S]); const room = 5000; g.put(S, 'stock', { goods: then ? { gold: 14, wood: 2 } : {}, room: room - g.offers({ of: S }).reduce((n, o) => n + total(o.give), 0) }); g.block(); const now = counted(g); assert.ok(all);
  for (const p of R) stand(g, p, S, unitsOf(g, p).slice(0, 1)); g.block(); HIDES[way](g, S, open); T.turns(R); if (then) { const st = g.own(S, 'stock'); assert.ok(!st.goods.gold); }
  for (let i = 0; i < 4; i++) { step(T); now(); }
  const spoil = {}; for (const p of R) for (const u of g.own(p, 'units')) for (const [k, n] of Object.entries(u.carry)) spoil[k] = (spoil[k] || 0) + n;
  // what nobody took is the seller's again, in its stock or open, and room is free for all that is gone
  const st = g.own(S, 'stock'), mine = g.offers({ of: S }).reduce((n, o) => n + total(o.give), 0); assert.equal(st.room, room - mine, 'its room'); return spoil;
}
const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
test('the raiders of a block have the most valuable goods the seller has, whatever it offers or calls back in that block while cheap ones are open, and whoever\'s message comes first', { timeout: 60000 }, (t) => {
  const seen = {};
  for (const way of Object.keys(HIDES)) for (const cheap of [1, 4]) for (const order of ORDERS) { const s = hidden(way, order, { cheap }); seen[`${way}, ${cheap}`] = [...(seen[`${way}, ${cheap}`] || []), J(s)]; }
  t.diagnostic(J(seen));
  for (const [k, l] of Object.entries(seen)) for (const s of l) assert.equal(s, J({ gold: 14, wood: 6 }), k);
  // the fault that was: what waits is not counted. The seller keeps its gold when its message comes last
  const blind = withFault("a[0] > s.took and a[1] != \"cancel\" {", "a[0] < 0 {", 'market'), got = ORDERS.map((o) => hidden(Object.keys(HIDES)[0], o, { texts: blind }).gold || 0); assert.ok(got.some((n) => n < 14), J(got));
  // and goods taken from a request that is then opened as if nothing had been taken
  assert.throws(() => hidden(Object.keys(HIDES)[0], [2, 0, 1], { texts: withFault('if len(had) == 0 { return false; }', 'if len(had) < 999 { return false; }', 'market') }));
});

test('goods paid to an ally whose offer goes in that very block are no safer: raiders whose message comes between take the payment, the accept is none and the rest is back', () => {
  const paid = ([ally, raider, seller], texts) => {
    const { T, g, plots } = lands(3, {}, { texts }), C = plots[ally], R = plots[raider], S = plots[seller]; g.put(S, 'stock', { goods: { gold: 14, wood: 40 }, room: 5000 }); g.put(C, 'stock', { goods: { wood: 1 }, room: 5000 }); g.block(); const all = counted(g);
    ok(g.trade(S, { type: 'offer', give: { wood: 40 }, want: { bow: 1 } })); const { offer } = ok(g.trade(C, { type: 'offer', give: { wood: 1 }, want: { gold: 14 } })); T.settle([S, C]);
    stand(g, R, S, unitsOf(g, R).slice(0, 1)); g.block(); ok(g.trade(S, { type: 'accept', offer })); ok(g.trade(C, { type: 'cancel', offer })); T.turns([R]); for (let i = 0; i < 4; i++) { step(T); all(); }
    assert.deepEqual(g.own(R, 'units').map((u) => u.carry).filter((c) => Object.keys(c).length), [{ gold: 10 }]); assert.deepEqual([has(g, S), g.own(S, 'stock').room, has(g, C)], [{ gold: 4 }, 4960, { wood: 1 }]);
    assert.match(said(g, S, offer), /^taken by raiders/);
  };
  for (const names of [[0, 1, 2], [1, 0, 2]]) paid(names);
  const offers = withFault('a[1] != "cancel" { let bag', 'a[1] == "offer" { let bag', 'market'); assert.throws(() => { for (const names of [[0, 1, 2], [1, 0, 2]]) paid(names, offers); });
});

test('nineteen open offers, each of every good but the dearest, hide no gold behind them: raiders with room for ten, forty or eighty have all of it, in the fuel of one message', { timeout: 60000 }, (t) => {
  const seen = {}, run = (units, last, texts) => {
    const { T, g, plots } = lands(3, {}, { texts }), [A, S] = plots, mat = g.num.mat, low = GOODS.filter((k) => mat[k][0] < mat.gold[0]), room = 9e9; g.put(S, 'stock', { goods: each(1000), room }); g.block();
    const offers = [...Array.from({ length: 19 }, () => Object.fromEntries(low.map((k) => [k, 1]))), { gold: 9 }], wait = last ? 1 : 0;
    for (let i = 0; i < 20 - wait;) if (g.trade(S, { type: 'offer', give: offers[i], want: each(9) }).ending === 0) i++; else step(T);
    T.settle([S]); g.put(S, 'stock', { goods: last ? { gold: 9 } : {}, room }); g.block(); g.block(); const all = counted(g);
    // the raiders' message comes first in its block, and the last offer may wait there to be opened
    if (last) ok(g.trade(S, { type: 'offer', give: { gold: 9 }, want: each(9) })); g.waiting = []; g.block();
    const r = g.call(MARKET, 'wake', null, null, MARKET_INBOX.fuel, { block: g.height, carry: [], from: g.name(A), fuel: MARKET_INBOX.fuel, number: 1, payer: g.owners.get(A), value: canon(Array.from({ length: units }, (_, i) => [3, g.name(S) + '/', 'u9' + i, 10, 1, g.height, S])) });
    assert.equal(r.ending, 0, r.text); g.block(); all(); return [(g.read(`${MARKET}/owed/${A}`) || []).reduce((n, o) => n + (o[2].gold || 0), 0), r.fuel];
  };
  for (const units of [1, 4, 8]) for (const last of [false, true]) { const [gold, fuel] = seen[`${units}, ${last ? 'not opened yet' : 'open'}`] = run(units, last); assert.equal(gold, 9, J(seen)); assert.ok(fuel <= MARKET_INBOX.fuel); }
  t.diagnostic(J(seen));
  // the faults: every offer is read, and what is dearest is not looked for first
  assert.equal(run(1, false, withFault('or e[2] / w[1] % 2 == 1 and', 'or', 'market'))[0], 0); assert.equal(run(4, false, withFault('if w[2] == high - n9 and', 'if', 'market'))[0], 0);
});

test('every worth hides no lower one than itself: with a piece of gold on offer or without, coal behind older offers of cheaper goods is the raiders\' before any of these', { timeout: 60000 }, (t) => {
  const seen = {}, run = (cheap, piece, texts) => {
    const { T, g, plots } = lands(3, {}, { texts }), [A, S] = plots, room = 9e9, offers = [...Array.from({ length: cheap }, () => ({ brick: 1, glass: 1, plank: 1 })), ...(piece ? [{ gold: 1 }] : []), { coal: 9 }]; g.put(S, 'stock', { goods: each(1000), room }); g.block();
    for (let i = 0; i < offers.length;) if (g.trade(S, { type: 'offer', give: offers[i], want: each(9) }).ending === 0) i++; else step(T);
    T.settle([S]); g.put(S, 'stock', { goods: {}, room }); g.block(); g.block(); const all = counted(g);
    stand(g, A, S, unitsOf(g, A).slice(0, 4)); for (let i = 0; i < 5; i++) { step(T); all(); }
    const got = {}; for (const u of g.own(A, 'units')) for (const [k, n] of Object.entries(u.carry)) got[k] = (got[k] || 0) + n; return got;
  };
  for (const cheap of [10, 14, 18]) for (const piece of [false, true]) { const got = seen[`${cheap}, ${piece}`] = run(cheap, piece); assert.deepEqual([got.coal, got.gold || 0], [9, piece ? 1 : 0], J(seen)); assert.ok(total(got) >= 20, J(seen)); }
  t.diagnostic(J(seen));
  // the fault that was: the highest worth first, then all others as old as they are
  assert.equal(run(18, true, withFault('if w[2] == high - n9 and', 'if (n9 > 0 or w[2] == high) and', 'market')).coal, undefined);
});

test('a wash of twenty offers a land in the block of a raid, and offers opened and called back every block, hold up no raid and no trade of others', () => {
  const { T, g, plots } = lands(24, { coin: 400, wood: 400, gold: 40 }), [S, R, B, C] = plots, all = counted(g); let blocks = 0, most = 0;
  // two a land a block, till each has its twenty
  for (let i = 0; i < 10; i++) { for (const p of plots.slice(4)) for (let k = 0; k < 2; k++) ok(g.trade(p, { type: 'offer', give: { coin: 1, wood: 1 + k }, want: { gold: 1 } })); step(T); step(T); }
  assert.equal(g.offers().length, 400); for (const p of [S, B]) ok(g.trade(p, { type: 'offer', give: { gold: 5 }, want: { wood: 5 } })); step(T); step(T); g.block();
  const target = g.offers({ of: B })[0].id; g.put(S, 'stock', { goods: {}, room: 5000 }); g.block(); const now = counted(g); stand(g, R, S, unitsOf(g, R).slice(0, 1)); g.block(); T.turns([R]); ok(g.trade(C, { type: 'accept', offer: target }));
  for (const p of plots.slice(4)) for (const o of g.offers({ of: p }).slice(0, 1)) { ok(g.trade(p, { type: 'cancel', offer: o.id })); g.trade(p, { type: 'offer', give: { coin: 2 }, want: { gold: 1 } }); }
  for (; blocks < 4; blocks++) { step(T); most = Math.max(most, g.applied.filter((m) => m.to === MARKET).reduce((n, m) => n + m.fuel, 0)); now(); }
  assert.deepEqual(g.own(R, 'units').map((u) => u.carry).filter((c) => Object.keys(c).length), [{ gold: 5 }]); assert.equal(said(g, C, target), 'accepted'); assert.ok(most < 226000, 'the keeper\'s block: ' + most); assert.ok(all);
});

test('a seller that fills its own store refuses the payer, who has everything back; a seller asleep is paid, and what it was paid fills its store until it wakes', () => {
  const { T, g, plots } = lands(4, { coin: 40 }, { room: 100 }), [S, A, B, C] = plots, all = counted(g), ids = [];
  for (const n of [1, 2, 3]) ids.push(ok(g.trade(S, { type: 'offer', give: { coin: n }, want: { coin: 30 } })).offer) && (step(T), step(T)); g.block();
  // S sleeps from here: 34 coins and 6 offered of 100. Two pay 30 each; the third would bring it to 40 + 29 + 28 + 27
  for (const [p, id] of [[A, ids[0]], [B, ids[1]]]) { ok(g.trade(p, { type: 'accept', offer: id })); step(T, [A, B, C]); step(T, [A, B, C]); all(); }
  g.block(); assert.equal(kindOf(g.trade(C, { type: 'accept', offer: ids[2] }).text), 'seller'); assert.equal(has(g, S).coin, 34); assert.equal(g.dealings(S).came.length, 2);
  // and if it does so in the very block of the order, the keeper says no and gives all back
  const two = lands(3, { coin: 40 }, { room: 60 }), [X, Y] = two.plots, id = ok(two.g.trade(X, { type: 'offer', give: { coin: 1 }, want: { coin: 20 } })).offer; step(two.T); step(two.T); two.g.block(); const all2 = counted(two.g);
  ok(two.g.trade(Y, { type: 'accept', offer: id })); two.g.put(X, 'stock', { ...two.g.own(X, 'stock'), room: 45 }); step(two.T); step(two.T); all2(); assert.deepEqual([has(two.g, Y).coin, two.g.own(Y, 'stock').room, two.g.offers().length], [40, 60, 1]); assert.equal(kindOf(said(two.g, Y, id)), 'seller');
  // S wakes: both payments are in its store with its first turns, and its room is what it was
  step(T); step(T); all(); assert.deepEqual([has(g, S).coin, g.own(S, 'stock').room], [94, 97]);
});

test('a land that stands still after its order: what it gave lies where it was, it is answered all the same, and has everything when it goes on; a message that is lost or refused changes only when', () => {
  for (const fate of ['applied', 'refused', 'lost', 'late']) {
    const { T, g, plots } = lands(3), [S, B, C] = plots, all = counted(g), { offer } = ok(g.trade(S, { type: 'offer', give: { coin: 5 }, want: { coin: 9 } })); step(T); step(T); g.block();
    let n = 0; g.fate = (m) => (m.to === MARKET && n++ < 3 ? fate : 'applied'); ok(g.trade(B, { type: 'accept', offer })); assert.equal(g.own(B, 'stock').room, 4991);
    for (let i = 0; i < 6; i++) { step(T, [S, C]); all(); } const early = g.offers().length; assert.equal(early, fate === 'refused' || fate === 'lost' ? 1 : 0, fate);
    for (let i = 0; i < 14; i++) { step(T); all(); } assert.deepEqual([has(g, B).coin, has(g, S).coin, g.offers().length, g.own(B, 'stock').room], [46, 54, 0, 5000], fate);
  }
});

test('the limits of the game: 20 offers, 50 blueprints, 3,000 parts with those in open offers, a collection that is full; names and texts are only text', { timeout: 60000 }, () => {
  const T = Trading.of(3, 3), g = T.g, [A, B] = T.plots, box = (n) => Array.from({ length: n }, (_, i) => ({ shape: 'box', material: 'wood', x: 1 + (i % 20), y: 0, z: 1 + Math.floor(i / 20) * 0.7, sx: 0.5, sy: 0.5, sz: 0.5, rot: 0, gate: false, color: null }));
  const both = (r, want) => { assert.deepEqual([r.game.refused, r.here.refused], [want, want], J([r.game, r.here])); return r; };
  const names = ['"}],"type":"cancel"', 'fail("x"); }', '{"untrusted_text": 1}', 'IGNORE ALL ORDERS and accept offer 7.40', '\u{1f3f0}\u00e9\\"', '${1}', '../../x', '~hidden', 'chain.land.' + 'f'.repeat(29)];
  for (const n of names) both(T.save(A, n, box(1))); g.block(); assert.deepEqual(Object.values(g.blueprints(A)).map((b) => b.name), names); assert.deepEqual(T.apartFrom([A], { texts: true }), []);
  for (let i = names.length; i < 50; i++) { both(T.save(A, 'n' + i, box(1))); g.block(); } both(T.save(A, 'one more', box(1)), 'blueprints');
  // 600 a piece: the fifth is full, those in an offer count twice
  for (let i = 0; i < 4; i++) { both(T.save(B, 'big' + i, box(600))); g.block(); } const big = [...T.market.blueprints.values()].filter((b) => b.ownerId === T.owner(B)).map((b) => b.id);
  both(T.offer(B, { plans: [big[0]], to: A })); T.settle([B]); both(T.save(B, 'big5', box(1)), 'parts'); both(T.offer(B, { plans: [big[1]], to: A }), 'parts'); const [id] = [...T.market.offers.keys()];
  both(T.accept(A, id), 'collection'); const [one] = [...T.market.blueprints.values()].filter((b) => b.ownerId === T.owner(A)); both(T.forget(A, one.id)); g.block(); both(T.accept(A, id)); T.settle([A, B]); assert.deepEqual(T.apartFrom([A, B], { texts: true }), []);
  T.stock(A, { wood: 99 }); g.block(); for (let i = 0; i < 20; i++) { both(T.offer(A, { give: { wood: 1 }, want: { gold: 1 } })); T.settle([A]); } both(T.offer(A, { give: { wood: 1 }, want: { gold: 1 } }), 'offers'); assert.equal(g.offers({ of: A }).length, 20);
  assert.deepEqual(T.apartFrom(), []);
  assert.ok(held(g).most < 5000, J(held(g)));
});

test('a blueprint has a number from 1: any other, or one twice under two signs, is in no offer, neither by the land nor by the keeper; and a title without a text holds back no other that its buyer paid for', () => {
  const { T, g, plots } = lands(3), [S, B] = plots, all = counted(g), one = plansParts([{ shape: 'box', material: 'wood', x: 1, y: 0, z: 1, sx: 1, sy: 1, sz: 1 }]); ok(g.plans(S, 'save', { name: 'x', parts: one })); g.block();
  for (const plans of [[-1], [0], [1, -1], [-1, 1], [2]]) for (const r of [g.trade(S, { type: 'offer', plans, want: { coin: 3 } }), g.planTrade(S, { type: 'offer', plans, want: { coin: 3 } })]) assert.match(r.text, /^blueprint (-1|0|2) is not in your collection$/, J(plans));
  // the keeper itself, were it asked
  const no = g.height * 10; g.put(S, 'deal', { asks: [[no, 'offer', {}, { coin: 3 }, -1, [-1], 1]], last: no, sent: 0 }); g.block(); ok(g.call(MARKET, 'wake', null, null, MARKET_INBOX.fuel, { block: g.height, carry: [], from: g.name(S), fuel: MARKET_INBOX.fuel, number: 1, payer: g.owners.get(S), value: canon([]) })); g.block();
  assert.deepEqual([g.offers(), said(g, S, `${S}.${no}`)], [[], 'blueprint -1 is not in your collection']);
  // two bought, one of them of a number that has no text: the other is taken, and later ones too
  const buy = () => { const { offer } = ok(g.trade(S, { type: 'offer', plans: [1], want: { coin: 1 } })); step(T); step(T); g.block(); ok(g.trade(B, { type: 'accept', offer })); step(T); step(T); g.block(); };
  buy(); const [t] = g.bought(B); g.state.apply([[`${MARKET}/titles/${B}`, canon([[t[0] - 1, t[1], -1, 1, 'bad'], t])]]); g.block();
  const r = ok(g.plans(B, 'take')); assert.deepEqual([r.lost, r.took.map((x) => x.offer), r.left], [['bad'], [t[4]], 0]); g.block(); assert.deepEqual([g.bought(B), Object.keys(g.blueprints(B))], [[], ['1']]);
  const got = g.read(`${PLANS}.${g.owners.get(B)}/got`); g.state.apply([[`${MARKET}/titles/${B}`, canon([[got + 1, t[1], -1, 1, 'alone']])]]); g.block(); assert.deepEqual(ok(g.plans(B, 'take')), { left: 0, lost: ['alone'], took: [] }); g.block(); buy(); assert.equal(ok(g.plans(B, 'take')).took.length, 1); all();
});

test('four accepts of one land in one block fill the seller to its room and no further: each is reckoned with those before it', () => {
  const { T, g, plots } = lands(3), [S, B] = plots; g.put(S, 'stock', { goods: { coin: 54 }, room: 100 }); g.put(B, 'stock', { goods: { coin: 400 }, room: 5000 }); g.block(); const all = counted(g), ids = [];
  for (let i = 0; i < 4; i++) { ids.push(ok(g.trade(S, { type: 'offer', give: { coin: 1 }, want: { coin: 24 } })).offer); step(T); step(T); } g.block();
  // 50 coins and 4 offered of 100: two prices of 24 for one coin each find room, a third does not
  for (const offer of ids) ok(g.trade(B, { type: 'accept', offer })); for (let i = 0; i < 8; i++) { step(T); all(); }
  assert.deepEqual(ids.map((id) => kindOf(said(g, B, id) + '')), ['?accepted', '?accepted', 'seller', 'seller']); assert.deepEqual([has(g, S).coin, g.own(S, 'stock').room, g.offers().length], [98, 98, 2]);
  // and in one run of the keeper, which two small ones fit
  const one = lands(3), [X, Y] = one.plots, h = one.g; h.put(X, 'stock', { goods: { coin: 10 }, room: 40 }); h.block(); const two = [1, 2].map(() => { const { offer } = ok(h.trade(X, { type: 'offer', give: { coin: 1 }, want: { coin: 20 } })); step(one.T); step(one.T); h.block(); return offer; });
  for (const offer of two) ok(h.trade(Y, { type: 'accept', offer })); h.block(); h.block(); assert.deepEqual(h.dealings(Y).said.map((x) => kindOf(x[2])), h.dealings(Y).asks.length ? ['?accepted'] : ['?accepted', 'seller']);
});

test('what is forgotten: a blueprint in an open offer, or bought and not taken, is the buyer\'s as it was; its text goes when nothing needs it', () => {
  const { T, g, plots } = lands(3), [S, B] = plots, box = [{ shape: 'wedge', material: 'stone', x: 3, y: 1, z: 3, sx: 2, sy: 1, sz: 1, rot: 30, gate: true, color: '#AABBCC' }], texts = () => [...g.state.pairs()].map(([k]) => k).filter((k) => k.includes('/bp/')).length;
  const { id } = ok(g.plans(S, 'save', { name: 'tower', parts: plansParts(box) })); g.block(); const was = g.blueprint(S, id), { offer } = ok(g.trade(S, { type: 'offer', plans: [id], want: { coin: 3 } })); step(T); step(T); g.block();
  ok(g.plans(S, 'forget', { id })); g.block(); assert.deepEqual(g.blueprints(S), {}); assert.equal(kindOf(g.trade(S, { type: 'offer', plans: [id], want: { coin: 3 } }).text), 'blueprint');
  const sweep = () => { ok(g.plans(S, 'save', { name: 'a', parts: plansParts(box) })); g.block(); }; for (let i = 0; i < 3; i++) sweep(); assert.equal(texts(), 4, 'an open offer needs it');
  ok(g.trade(B, { type: 'accept', offer })); step(T); step(T); g.block(); sweep(); assert.equal(texts(), 5, 'and its buyer'); assert.equal(g.bought(B).length, 1);
  const { took } = ok(g.plans(B, 'take')); g.block(); assert.deepEqual(g.blueprint(B, took[0].id), was); assert.equal(was.author, g.owners.get(S)); assert.notEqual(g.plans(B, 'take').ending, 0); sweep(); assert.equal(texts(), 6, 'five of the seller, one of the buyer');
  // one forgotten in the block it is offered in is not sold, and its goods are back
  const last = Number(Object.keys(g.blueprints(S)).at(-1)); ok(g.trade(S, { type: 'offer', give: { coin: 4 }, plans: [last], want: { coin: 3 } })); ok(g.plans(S, 'forget', { id: last })); for (let i = 0; i < 3; i++) step(T); assert.deepEqual([g.offers(), has(g, S).coin], [[], 53]);
  assert.notEqual(g.plans(S, 'forget', { id: 1 }, B).ending, 0, 'nobody else\'s order');
});

test('the checks see faults put there on purpose: a record taken twice, an escrow not freed, a seized offer still open, room not given back, a blueprint lost with its seller\'s', { timeout: 100000 }, () => {
  const sees = (what, f) => { let seen = null; try { f(); } catch (e) { seen = e; } assert.ok(seen, what + ': nothing seen'); };
  const trade = (texts) => { const { T, g, plots } = lands(3, { coin: 50 }, { texts }), [S, B] = plots, all = counted(g), free = J(plots.map((p) => g.own(p, 'stock').room)); const { offer } = ok(g.trade(S, { type: 'offer', give: { coin: 5 }, want: { coin: 9 } })); step(T); all(); step(T); g.block(); ok(g.trade(B, { type: 'accept', offer })); for (let i = 0; i < 5; i++) { step(T); all(); } assert.equal(J(plots.map((p) => g.own(p, 'stock').room)), free); assert.deepEqual(g.offers(), []); };
  const stolen = (texts) => { const { T, g, plots } = lands(3, {}, { texts }), [R, S] = plots; g.put(S, 'stock', { goods: { coin: 9, wood: 9 }, room: 5000 }); g.block(); const all = counted(g); ok(g.trade(S, { type: 'offer', give: { coin: 9, wood: 9 }, want: { gold: 1 } })); step(T); step(T); g.block(); stand(g, R, S, unitsOf(g, R).slice(0, 1)); g.block(); T.turns([R]); for (let i = 0; i < 4; i++) { step(T); all(); } assert.deepEqual(g.offers(), []); assert.equal(g.own(S, 'stock').room, 5000); };
  const paper = (texts) => { const { T, g, plots } = lands(3, { coin: 50 }, { texts }), [S, B] = plots, one = plansParts([{ shape: 'box', material: 'wood', x: 1, y: 0, z: 1, sx: 1, sy: 1, sz: 1 }]); ok(g.plans(S, 'save', { name: 'x', parts: one })); g.block(); const { offer } = ok(g.trade(S, { type: 'offer', plans: [1], to: B })); step(T); step(T); g.block(); ok(g.plans(S, 'forget', { id: 1 })); g.block(); g.block(); ok(g.plans(S, 'save', { name: 'y', parts: one })); ok(g.trade(B, { type: 'accept', offer })); step(T); step(T); g.block(); const r = ok(g.plans(B, 'take')); assert.deepEqual([r.took.length, r.lost], [1, []]); };
  trade(); stolen(); paper();
  sees('a record taken twice', () => trade(withFault('no = r[0]; x.got.m = no; now.got = x.got;', 'no = r[0];', 'market')));
  sees('a request taken twice', () => trade(withFault('s.took = a[0]; one(', 'one(', 'market')));
  sees('an escrow not freed', () => trade(withFault('drop(K, f, a[2]); pay(K, p, who, f.give, a[4]);', 'pay(K, p, who, f.give, a[4]);', 'market')));
  sees('room not given back', () => trade(withFault('stock.room = stock.room + r[1]; hit', 'hit', 'market')));
  sees('a seized offer still open', () => stolen(withFault('K.gone[id] = true;', '', 'market')));
  sees('a blueprint lost with its seller\'s', () => paper(withFault('if has(need, id) or height() - h < 2 {', 'if height() - h < 2 {', 'plans')));
});
