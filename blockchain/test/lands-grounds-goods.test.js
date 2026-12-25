// The goods of lands that gather everywhere (blockchain/CONTRACT.md row 9e): from their own nodes, from other lands', in the crater and in the wild whoever keeps
// it, while some raid and strike each other, messages are refused, lost or late and lands stand still. After the messages of every block and after its
// turns: what nodes gave is in stocks, hands, heaps or granted and not taken, but for what the death drop destroys; no node is below nothing or above its
// most, or grown before its time; nobody holds more than a load; no unit was granted more than it worked for, or twice for the same work. So too where all
// go to the same two nodes of each plot (row 9e2): units of several lands share them, the keeper's own among them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partCost, STATIONS, UNITS } from '../../sim/rules.js';
import { DESIGNS } from './lands-build.js';
import { situation, setupOf } from '../game/situations.mjs';
import { toD } from '../game/numbers.mjs';
import { Lands, WILD } from '../game/lands.js';
import { TEXTS, bagOf, destroyed, dice, goodsOf, less, plus, withFault } from './lands-war.js';
import { heldBy, nodesOf, NodeCount } from './lands-grounds.js';

const J = JSON.stringify;
/** fate: [refused, lost, late] of ten messages; blocks: how many; some: the plots held (all); rivals: all go to two nodes of each plot; build: the owners build,
 * remove, plant, recruit and dismiss while all that goes on (row 11a), and what that costs and gives back is counted with the game's own prices; trade: they offer, accept and cancel (row 11b), with
 * so little in stock that raiders reach what is offered. -> {bad: the first thing wrong, seen, g} */
function gathering(seed, { texts = TEXTS, fate = [0, 0, 0], blocks = 90, some = null, rivals = false, build = false, trade = false } = {}) {
  const roll = dice(seed), s = situation('busy'), g = new Lands(texts), all = setupOf(s.world, s.owners, 1, undefined, { work: true, build });
  // food and wood grow again within the test, and every node holds little
  const num = { ...all.num, nt: Object.fromEntries(Object.entries(all.num.nt).map(([k, n]) => [k, n.rg > 0 ? { ...n, rg: 151 } : n])) };
  const input = { ...(some ? heldBy(all, some) : all), num };
  assert.equal(g.setup(input, { ticks: 10 }).ending, 0);
  const plots = [...g.owners.keys()], asleep = new Map(), seen = { refused: 0, lost: 0, late: 0, applied: 0, dead: 0, slept: 0, granted: 0, wild: 0, grown: 0, orders: 0, shared: 0, own: 0, built: {}, parts: 0, no: 0, traded: {} }, sold = new Map();
  for (const p of plots) {
    g.put(p, 'stock', { goods: { iron_tools: 1, ...(build ? { wood: 300, plank: 300, stone: 300, iron: 60, clay: 60, fiber: 100, rope: 20, food: 60 } : {}), ...(trade ? { coin: 12, bow: 2, gold: 6 } : {}) }, room: trade && !build ? 60 : 5000 });
    g.put(p, 'units', g.own(p, 'units').map((u) => ({ ...u, needs: u.needs.map(() => toD(100)), weapon: roll(3) ? 0 : 1, carry: {} })));
  }
  for (let p = 0; p < num.world.plots; p++) {
    const few = (nodes) => Object.fromEntries(Object.entries(nodes).map(([id, n]) => [id, n.amount > 0 ? { ...n, amount: Math.min(n.max, 1 + roll(5)) } : n]));
    if (g.owners.has(p)) g.put(p, 'nodes', few(g.own(p, 'nodes'))); else if (g.kept(p)) g.state.apply([[`${WILD}/${p}/nodes`, J(few(g.kept(p)))]]);
  }
  g.block();
  if (fate.some((n) => n > 0)) g.fate = () => { const n = roll(10), [a, b, c] = fate, what = n < a ? 'refused' : n < a + b ? 'lost' : n < a + b + c ? 'late' : 'applied'; seen[what]++; return what; };
  const count = new NodeCount(g), most = (u) => num.units[u.kind].carry, asks = new Map(), paid = new Set();
  let want = goodsOf(g);
  const units = () => new Map(plots.flatMap((p) => g.own(p, 'units').map((u) => [u.id, bagOf(g, u)])));
  const changed = new Set(), sent = new Set();
  const step = (f) => {
    const was = units();
    f();
    const now = units(), dead = [...was.keys()].filter((id) => !now.has(id) && !sent.has(id)), { given, bad } = count.next(changed);
    changed.clear(); sent.clear();
    seen.dead += dead.length;
    want = less(plus({ ...want }, given), destroyed(g, dead.map((id) => was.get(id))));
    const have = goodsOf(g);
    if (J(have) !== J(want)) bad.push(J({ more: less(have, want) }));
    for (const p of plots) for (const u of g.own(p, 'units')) {
      const load = Object.values(u.carry).reduce((n, v) => n + v, 0), dug = u.dug.length ? u.dug[2] : 0;
      if (load + dug > most(u)) bad.push(`${u.id} holds ${load} and dug ${dug}`);
    }
    return bad.length ? J({ block: g.height, bad }) : null;
  };
  const near = (p) => { const x = p % 5, z = Math.floor(p / 5), l = Array.from({ length: num.world.plots }, (_, q) => q).filter((q) => Math.abs((q % 5) - x) + Math.abs(Math.floor(q / 5) - z) <= 1); return l[roll(l.length)]; };
  /** An order of building of land p: what it must cost and give back is taken from `want`, by the prices of sim/rules.js; '' or what is wrong. */
  const builds = (p) => {
    const at = () => 1 + roll(22001) / 1000, name = (l) => l[roll(l.length)], here = () => g.own(p, 'parts').map((a, i) => ({ a, i, f: g.own(p, 'form/' + Math.floor(i / 5))[i % 5] })).filter(({ a }) => a[7] > 0), parts = here(), stations = g.own(p, 'stations'), nodes = Object.entries(g.own(p, 'nodes')).filter(([, n]) => n.own), us = g.own(p, 'units'), k = roll(12);
    let o = { type: 'place', parts: name(Object.values(DESIGNS))(at(), at()) };
    if (k < 3 && parts.length) { const q = name(parts); o = { type: 'remove', parts: [[q.i, q.a[0]]] }; }
    if (k === 3 || k === 4) o = { type: 'station', kind: name(['bed', 'crate', 'campfire', 'well', 'spike_trap', 'sign']), x: at(), z: at(), rot: 90 * roll(4) };
    if (k === 5 && stations.length) o = { type: 'unstation', id: name(stations).id };
    if (k === 6) o = { type: 'plant', kind: name(['tree', 'bush']), x: at(), z: at() };
    if (k === 7 && nodes.length) o = { type: 'unplant', id: name(nodes)[0] };
    if (k === 8) o = { type: 'recruit', kind: name(['settler', 'animal']) };
    if (k === 9 && us.length > 2) o = { type: 'dismiss', id: name(us).id };
    const r = g.build(p, o), bill = {}; if (r.ending !== 0) { seen.no++; return ''; } seen.built[o.type] = (seen.built[o.type] || 0) + 1;
    if (o.type === 'place') for (const q of o.parts) plus(bill, { [q.material]: partCost(q) }, -1);
    if (o.type === 'station') plus(bill, STATIONS[o.kind].cost, -1);
    if (o.type === 'plant') { plus(bill, r.result.cost, -1); changed.add(r.result.id); }
    if (o.type === 'recruit') plus(bill, UNITS[o.kind].cost, -1);
    if (o.type === 'unplant') changed.add(o.id); if (o.type === 'dismiss') sent.add(o.id);
    const half = (cost) => { for (const [i, n] of Object.entries(cost)) plus(bill, { [i]: Math.floor(n / 2) }); };
    if (o.type === 'unstation') half(STATIONS[stations.find((s) => s.id === o.id).type].cost);
    if (o.type === 'remove') {
      const left = new Set(here().map((q) => q.a[0])), cost = {}; if (!r.result.settled) return 'a fall that one order did not settle: ' + J(o);
      for (const { a, f } of parts) if (!left.has(a[0])) { seen.parts++; plus(cost, { [f[3]]: partCost({ shape: f[2], sx: a[3] * 2 / 1e4, sz: a[4] * 2 / 1e4, sy: f[1] / 1e4, gate: a[9] }) }); }
      half(cost);
    }
    want = Object.fromEntries(Object.entries(plus({ ...want }, bill)).filter(([, v]) => v !== 0).sort()); return '';
  };
  /** An order to trade of land p: goods change hands, none are made. */
  const trades = (p) => {
    const have = Object.entries(g.own(p, 'stock').goods), some = (l) => Object.fromEntries(Array.from({ length: 1 + roll(2) }, () => l[roll(l.length)]).filter(Boolean).map(([k, n]) => [k, 1 + roll(Math.min(n, 9))])), all = g.offers(), k = roll(8);
    let o = { type: 'offer', give: some(have), want: roll(4) ? some([['coin', 9], ['gold', 5], ['wood', 9], ['stone', 9]]) : {}, to: roll(3) ? -1 : plots[roll(plots.length)] };
    if (k > 3 && all.length) o = { type: k === 7 ? 'cancel' : 'accept', offer: (k === 7 ? all.find((x) => x.by === p) || all[0] : all[roll(all.length)]).id };
    if (g.trade(p, o).ending === 0) seen.traded[o.type] = (seen.traded[o.type] || 0) + 1; else seen.no++;
  };
  /** What became of offers: each is accepted, cancelled or taken once and no more. */
  const fates = () => {
    for (const p of plots) for (const [h, id, text] of g.dealings(p).said) if (h === g.height && id.startsWith(p + '.') && /^(accepted by|cancelled|declined by|taken by)/.test(text)) {
      if (sold.has(id) && sold.get(id) !== h + text) return `offer ${id}: ${sold.get(id)} and ${text}`; sold.set(id, h + text); const w = text.split(' ')[0]; seen.traded[w] = (seen.traded[w] || 0) + 1; }
    return '';
  };
  for (let b = 0; b < blocks; b++) {
    for (const p of plots) {
      if (roll(50) === 0) asleep.set(p, b + 3 + roll(20));
      for (const u of g.own(p, 'units')) if ((u.order.type === 'idle' && roll(2)) || roll(40) === 0) {
        const q = near(p), foes = q !== p && g.owners.has(q) ? g.own(q, 'units') : [], n = roll(12);
        const list = Object.entries(g.kept(q) || {}).filter(([, x]) => x.kind !== 'pond');
        const order = n === 0 && foes.length ? { type: 'raid', plotId: q } : n === 1 && foes.length ? { type: 'attack', target: { kind: 'unit', id: foes[roll(foes.length)].id, plotId: q } } : n === 2 || !list.length ? { type: 'home' } : { type: 'gather', nodeId: list[roll(rivals ? Math.min(2, list.length) : list.length)][0], plotId: q };
        if (g.call(g.name(p), 'order', { units: [u.id], order }, g.owners.get(p)).ending === 0) seen.orders++; // one refused (a truce) is as good as none
      }
    }
    let bad = step(() => g.block());
    if (bad) return { bad, seen, g };
    bad = step(() => { for (const p of plots) { if ((asleep.get(p) || 0) > b) { seen.slept++; continue; } const r = g.turn(p); assert.equal(r.ending, 0, r.text + ' ' + r.line); } });
    if (bad) return { bad, seen, g };
    if (build) for (const p of plots) if ((asleep.get(p) || 0) <= b && roll(6) === 0) { let no = ''; bad = step(() => { no = builds(p); }) || no; if (bad) return { bad, seen, g }; }
    if (trade) { bad = fates() || step(() => { for (const p of plots) if ((asleep.get(p) || 0) <= b && roll(2)) trades(p); }); if (bad) return { bad, seen, g }; }
    // nodes where several lands say what they dug, a keeper among them
    const by = new Map();
    for (const p of plots) for (const id of Object.keys((g.own(p, 'digs') || { by: {} }).by)) by.set(id, [...(by.get(id) || []), p]);
    for (const [id, l] of by) if (l.length > 1) { seen.shared++; if (l.some((p) => g.own(p, 'nodes')[id])) seen.own++; }
    // what is granted to a unit answers the one ask it has out: once, and no more than it said it dug
    for (let p = 0; p < num.world.plots; p++) for (const q of plots) for (const o of (g.owners.has(p) ? g.own(p, 'owed/' + q) : g.read(`${WILD}/${p}/owed/${q}`)) || []) {
      const k = [p, q, ...o.slice(0, 2)].join(' '), ask = asks.get(o[1]);
      if (paid.has(k)) continue;
      paid.add(k); seen.granted++; if (!g.owners.has(p)) seen.wild++;
      if (ask[0] !== 7) continue;
      const n = Object.values(o[2]).reduce((x, v) => x + v, 0);
      if (ask.paid || n > ask[3] || ask[6] !== p) return { bad: `${k}: granted ${n} for ${J(ask)}`, seen, g };
      ask.paid = true;
    }
    for (const m of g.waiting) if (m.block === g.height) for (const e of JSON.parse(m.value)) if (e[0] === 3 || e[0] === 4 || e[0] === 7) { const o = asks.get(e[2]); if (!o || o[5] !== e[5] || o[0] !== e[0]) asks.set(e[2], e); }
  }
  seen.grown = count.grown;
  return { bad: null, seen, g, taken: count.taken };
}

test('90 to 130 blocks of gathering, raiding and striking: what every node gave is there, when every message arrives and when many are refused, lost or late', { timeout: 100000 }, (t) => {
  const all = {};
  for (const [seed, fate, some, blocks] of [[1, [0, 0, 0], null], [2, [2, 2, 3], null], [3, [0, 0, 7], [1, 6, 7, 8, 13, 17]], [4, [3, 3, 0], [6, 7, 8, 11, 13, 16, 17, 18], 130]]) {
    const { bad, seen } = gathering(seed, { fate, some, blocks });
    t.diagnostic(`seed ${seed}: ${J(seen)}`);
    assert.equal(bad, null, 'seed ' + seed);
    assert.ok(seen.granted > 30 && seen.wild > (some ? 10 : 1) && seen.grown > 5 && seen.slept > 10, J(seen));
    plus(all, seen);
    for (const [i, k] of ['refused', 'lost', 'late'].entries()) assert.equal(seen[k] > 5, fate[i] > 0, k + ' ' + J(seen));
  }
  assert.ok(all.dead > 15 && all.wild > 60 && all.granted > 300, J(all));
});

test('the same with rivals everywhere, all of a neighbourhood at two nodes of each plot: no share is made or lost, whatever becomes of the messages', { timeout: 100000 }, (t) => {
  const all = {};
  for (const [seed, fate, some] of [[5, [0, 0, 0], null], [6, [2, 2, 3], null], [7, [3, 3, 0], null]]) {
    const { bad, seen } = gathering(seed, { fate, some, rivals: true });
    t.diagnostic(`seed ${seed}: ${J(seen)}`);
    assert.equal(bad, null, 'seed ' + seed);
    assert.ok(seen.shared > 50 && seen.own > 10 && seen.granted > 20 && seen.slept > 10, J(seen));
    plus(all, seen);
  }
  assert.ok(all.refused > 5 && all.lost > 5 && all.late > 5, J(all));
});

test('the same while the owners build, take down, plant, fell, recruit and dismiss: what building costs and gives back is all that is made or lost', { timeout: 100000 }, (t) => {
  const all = { built: {} };
  for (const [seed, fate, some] of [[11, [0, 0, 0], [6, 7, 8, 11, 13, 16, 17, 18]], [12, [2, 2, 3], [6, 7, 8, 11, 13, 16, 17, 18]], [13, [3, 3, 0], null]]) {
    const { bad, seen } = gathering(seed, { fate, some, build: true, rivals: seed === 12, blocks: some ? 110 : 60 });
    t.diagnostic(`seed ${seed}: ${J(seen)}`);
    assert.equal(bad, null, 'seed ' + seed);
    const { built, ...rest } = seen; plus(all, rest); plus(all.built, built);
  }
  for (const k of ['place', 'remove', 'station', 'unstation', 'plant', 'unplant', 'recruit', 'dismiss']) assert.ok(all.built[k] > 5, k + ' ' + J(all));
  assert.ok(all.parts > 20 && all.granted > 30, J(all));
});

test('the same while all of them trade: what is offered, asked for, paid, given back or taken by raiders is in one place at every moment, and an offer ends once', { timeout: 100000 }, (t) => {
  const all = {};
  for (const [seed, fate, some, build] of [[21, [0, 0, 0], null, false], [22, [2, 2, 3], null, false], [23, [3, 3, 0], [6, 7, 8, 11, 13, 16, 17, 18], true], [24, [0, 0, 7], null, false]]) {
    const { bad, seen } = gathering(seed, { fate, some, build, trade: true, blocks: 70 });
    t.diagnostic(`seed ${seed}: ${J(seen)}`);
    assert.equal(bad, null, 'seed ' + seed); plus(all, seen.traded);
  }
  for (const k of ['offer', 'accept', 'cancel', 'accepted', 'cancelled', 'taken']) assert.ok(all[k] > 12, k + ' ' + J(all));
});

test('the count sees a fault: a node that gives without losing, goods taken from a node and granted to nobody, what a unit of the keeper dug among rivals left in the node', { timeout: 60000 }, () => {
  const sees = (texts, more = {}) => { const { bad } = gathering(1, { texts, blocks: 60, ...more }); assert.ok(bad, 'nothing seen'); return bad; };
  assert.match(sees(withFault('  write(its, taken);\n', '', 'wild')), /more/);
  assert.match(sees(withFault('  write(ours, r.owed);\n', '', 'wild')), /more/);
  // among rivals the keeper's own unit has what it dug a block later (lands-grounds-rivals.test.js: a share given twice)
  assert.match(sees(withFault('{ n.amount = n.amount - got; gain(', '{ gain('), { rivals: true }), /more/);
});
