// What a land's turn may use (blockchain/game/README.md, "What a turn may use"): a turn given little fuel ends ok, does fewer ticks, and the
// land goes through the same states as with plenty; a land of the largest sizes goes on; chain.world makes none that could not; and every
// piece of a turn stays within the most that land.era counts for it, in the worst cases found.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { crowd, setupOf } from '../game/situations.mjs';
import { toD } from '../game/numbers.mjs';
import { Lands, buildCalls, claimSteps, worldSteps, CLAIMS, WORLD } from '../game/lands.js';
import { withPieces } from '../game/lands-core.js';
import { settled } from './lands-programs.js';

const text = (name) => fs.readFileSync(new URL(`../game/${name}.era`, import.meta.url), 'utf8');
const TEXTS = { build: text('build'), claims: text('claims'), land: text('land'), market: text('market'), plans: text('plans'), wild: text('wild'), works: text('works'), world: text('world') };
const P = 0, LEAST = 240000, WHOLE = 365000; // what a turn has when messages took half of the budget; when nothing else ran
const worked = new Map();
const input = (n) => { if (!worked.has(n)) { const s = crowd(n, { work: true }), x = setupOf(s.world, s.owners, 1, undefined, { work: true }); worked.set(n, { ...x, owners: x.owners.map((o, p) => (p === P ? o : '')) }); } return worked.get(n); };
/** Land 0 of `n` settlers alone, begun; put(key, value) writes a key of it. */
function alone(n, ticks, texts = TEXTS) {
  const g = new Lands(texts), r = g.setup(input(n), { ticks });
  assert.equal(r.ending, 0, r.text);
  g.put = (k, v) => Lands.prototype.put.call(g, P, k, v);
  return g;
}
/** Its settlers sent to work, each to a node of its own ground. */
function toWork(g) {
  const nodes = Object.entries(g.own(P, 'nodes')).filter(([, n]) => ['tree', 'rock', 'bush', 'reeds'].includes(n.kind));
  g.own(P, 'units').forEach((u, i) => assert.equal(g.order(P, [u.id], { type: 'gather', nodeId: nodes[(5 * i) % nodes.length][0] }).ending, 0));
}
/**
 * Its bushes empty, and four settlers walking from its corner to the farthest of them, each to one that grows again on their way, while the
 * others harvest: a turn that ends then keeps the regrowth, whether or not a harvest of the same turn has changed the nodes too.
 */
function bare(g) {
  const nodes = g.own(P, 'nodes'), units = g.own(P, 'units'), t = g.own(P, 'turn').t, far = ([, n]) => n.x + n.z;
  const bushes = Object.entries(nodes).filter(([, n]) => n.kind === 'bush' && n.own).sort((a, b) => far(b) - far(a) || a[1].n - b[1].n);
  assert.ok(bushes.length > 0);
  bushes.forEach(([, n], i) => { n.amount = 0; n.regrow = t + 23 + 10 * i; });
  const full = [toD(90), toD(90), toD(90)], rocks = Object.entries(nodes).filter(([, n]) => n.kind === 'rock' || n.kind === 'tree');
  units.forEach((u, i) => {
    u.needs = full;
    if (i < 4) { u.x = 125000; u.z = 125000 + 3000 * i; } else { const [, n] = rocks[i - 4]; u.x = n.x + 11000; u.z = n.z; u.work = toD(0.1 * i); }
  });
  g.put('nodes', nodes); g.put('units', units);
  units.forEach((u, i) => assert.equal(g.order(P, [u.id], { type: 'gather', nodeId: i < 4 ? bushes[i % bushes.length][0] : rocks[i - 4][0] }).ending, 0));
}
/** A turn with `fuel` and no more: what it says it may use and what the box gives it are the same. */
const turn = (g, fuel) => { g.height++; const r = g.call(g.name(P), 'turn', { fuel }, g.owners.get(P), fuel); assert.equal(r.ending, 0, `${fuel}: ${r.text}`); assert.ok(r.fuel <= fuel, `${r.fuel} of ${fuel}`); return r; };
const sizesOf = (g) => { const l = g.own(P, 'land'); return { nodes: l.nodes, stations: l.stations, units: g.own(P, 'units').length, water: l.water.length }; };
const floorOf = (g, sizes) => { const r = g.call('chain.land', 'floor', sizes, 'anyone'); assert.equal(r.ending, 0, r.text); return r.result; };

test('a turn given little fuel ends ok with fewer ticks, and the land goes through the same states as with plenty', { timeout: 60000 }, () => {
  const TICKS = 120, plenty = alone(10, 1), states = new Map();
  bare(plenty);
  for (let t = 1; t <= TICKS + 10; t++) { assert.equal(turn(plenty, 490000).result.ticks, 1); states.set(t, settled(plenty.pairs(P))); }
  const floor = floorOf(plenty, sizesOf(plenty)), few = [];
  assert.ok(floor <= LEAST, 'the floor ' + floor);
  for (let i = 0; i <= 24; i++) {
    const fuel = i === 24 ? WHOLE : floor + Math.floor((i * (WHOLE - floor)) / 24) + i * 7, g = alone(10, 10);
    bare(g);
    let turns = 0, t = 0, middles = 0;
    while (t < TICKS) {
      const r = turn(g, fuel), last = g.own(P, 'turn');
      turns++;
      assert.ok(r.result.ticks > 0 || last.middle, 'it goes on');
      t += r.result.ticks;
      assert.equal(last.t, t);
      if (last.middle) middles++; else assert.equal(settled(g.pairs(P)), states.get(t), `fuel ${fuel}: tick ${t}`);
      assert.ok(turns < 4 * TICKS, 'it never stops');
    }
    few.push([turns, middles]);
  }
  assert.ok(Object.values(plenty.own(P, 'nodes')).some((n) => n.kind === 'bush' && n.amount > 0), 'bushes grew again');
  assert.ok(few[0][0] > few[24][0] && few[0][1] > 0, 'little fuel takes more turns, some of which end between two searches: ' + JSON.stringify(few));
});

test('no fuel a turn is told, however little, ends it for want of fuel; too little for the land to be read changes nothing and says so, a little more does a part of a tick', () => {
  const g = alone(12, 10);
  toWork(g);
  turn(g, WHOLE);
  const before = settled(g.pairs(P));
  for (const fuel of [-5, 0, 1, 20000, 40000]) {
    g.height++;
    const r = g.turn(P, { fuel });
    assert.equal(r.ending, 0);
    assert.deepEqual([r.result.ticks, r.result.why], [0, 'too little fuel for the next piece of a tick']);
    assert.equal(settled(g.pairs(P)), before);
  }
  // the least a land is ever left with: it goes on, a part of a tick at a time when it must
  let on = 0;
  for (let i = 0; i < 12; i++) { const r = turn(g, 119000), l = g.own(P, 'turn'); assert.ok(r.result.ticks > 0 || l.middle, JSON.stringify(r.result)); on += r.result.ticks; }
  assert.ok(on >= 12, on + ' ticks of 12 turns with 119,000');
  // messages took half of the block's budget, and the land knows it (they are counted in `spent`): it uses what is left, no more
  g.height++;
  g.put('spent', { block: g.height, fuel: 250000 });
  const r = g.call(g.name(P), 'turn', {}, g.owners.get(P), 250000);
  assert.deepEqual([r.ending, r.result.ticks > 0], [0, true], r.text);
  // its participant's own orders and crafts of the block are counted by the land itself
  g.height++;
  let used = 0;
  for (let i = 0; i < 6; i++) { const o = g.order(P, g.own(P, 'units').map((u) => u.id), { type: 'home' }); assert.equal(o.ending, 0); used += o.fuel; }
  const last = g.call(g.name(P), 'turn', {}, g.owners.get(P), 490000 - used);
  assert.deepEqual([last.ending, last.result.ticks > 0, g.own(P, 'spent').fuel >= used], [0, true, true], last.text);
  // and a caller that says more than a program has is not believed
  g.height++;
  assert.ok(g.turn(P, { fuel: 1e12 }).fuel < 490000);
});

/** The World of land 0 with more in it: extra(land's input) changes it, builds: calls of build, each with a program's fuel of a block. */
function made(n, extra, builds, texts = TEXTS) {
  const g = new Lands(texts), x = input(n);
  g.num = x.num;
  let r = null;
  for (const [entry, y] of worldSteps(x)) { r = g.call(WORLD, entry, y, 'maker'); if (r.ending !== 0) return { g, r }; }
  for (const [entry, y] of claimSteps(x)) {
    if (entry === 'seal') for (const b of builds) { r = g.call(CLAIMS, 'build', { own: true, plot: P, parts: [], stations: [], ...b }, 'maker', 500000); if (r.ending !== 0) return { g, r }; }
    if (entry === 'land') { extra(y); g.owners.set(P, y.owner); }
    r = g.call(CLAIMS, entry, y, 'maker');
    if (r.ending !== 0) return { g, r };
  }
  // many walls take a turn of their own
  let most = 0;
  for (let i = 0; i < 2; i++) { g.height++; r = g.turn(P); most = Math.max(most, r.fuel); if (r.ending !== 0 || r.result.begun) break; }
  return { g, r, most };
}
/** 600 parts, the game's most, in the forms that weigh most: each within the land's ground, up to 12 units a side (../game/rules.js). */
const walls = (sx, sz, angle, room) => Array.from({ length: 600 }, (_, k) => ['p' + (1000000 + k), 240000 + ((k % 25) - 12) * room, 240000 + (Math.floor(k / 25) - 12) * room, sx, sz, 0, 20000, angle(k), 1234567, 1234567, k % 9 === 0]);
const WALLS = {
  'thick with small ones': walls(6000, 6000, (k) => (k * 37000) % 360000, 9300),
  'long, straight': walls(120000, 3000, () => 0, 4900),
  'long, turned': walls(120000, 3000, (k) => (k % 2 ? 45000 : 30000), 2500),
  'the largest, turned': walls(120000, 120000, () => 45000, 2500),
};
test('a land holds 600 parts of any size and angle: each call that makes it and each turn of its beginning fits, and a point is found solid exactly when a part covers it', { timeout: 60000 }, () => {
  const texts = { ...TEXTS, land: TEXTS.land + '\nentry fn solids(x) { let w = open(); let out = []; for p in x { push(out, solidAt(w, p[0], p[1], [-1, -1])); } return out; }\n' };
  const rdiv = (a, b) => (a >= 0 ? Math.floor((a + b / 2) / b) : -Math.floor((b / 2 - a) / b));
  for (const [what, parts] of Object.entries(WALLS)) {
    const { g, r, most } = made(12, () => {}, buildCalls(parts, input(12).num).map((p) => ({ parts: p })), texts);
    assert.deepEqual([r.ending, r.result && r.result.begun], [0, true], what + ': ' + r.text);
    assert.ok(most < LEAST, `${what}: its beginning ${most}`);
    const kept = g.own(P, 'parts');
    assert.equal(kept.length, 600);
    const points = Array.from({ length: 400 }, (_, i) => [121000 + (i % 20) * 12407, 121000 + Math.floor(i / 20) * 12301]);
    const covered = points.map(([x, z]) => kept.some(([, px, pz, hx, hz, c, s]) => Math.abs(rdiv(c * (x - px) - s * (z - pz), 1e8)) <= hx && Math.abs(rdiv(s * (x - px) + c * (z - pz), 1e8)) <= hz));
    assert.ok(covered.includes(true), what);
    const got = [0, 200].flatMap((i) => { const x = g.call(g.name(P), 'solids', points.slice(i, i + 200), g.owners.get(P), 5000000); assert.equal(x.ending, 0, x.text); return x.result; });
    assert.deepEqual(got, covered, what);
  }
});
test('a land of the largest sizes goes on with the least a turn ever has; a larger one is refused where it is made', { timeout: 60000 }, () => {
  for (const what of ['thick with small ones', 'the largest, turned']) {
    // 600 parts, the game's most, 37 stations of which 30 beds, wells among them; 12 settlers with every need low
    const stations = Array.from({ length: 37 }, (_, i) => ['s' + (90000 + i), i < 30 ? 'bed' : i < 34 ? 'campfire' : 'well', 140000 + (i % 10) * 20000, 140000 + Math.floor(i / 10) * 50000, 0, 60000]);
    const builds = buildCalls(WALLS[what], input(12).num).map((p) => ({ parts: p })).concat({ stations });
    const { g, r, most } = made(12, () => {}, builds);
    assert.deepEqual([r.ending, r.result && r.result.begun], [0, true], r.text);
    assert.ok(most < LEAST, 'its beginning: ' + most);
    assert.equal(g.own(P, 'parts').length, 600);
    g.put = (k, v) => Lands.prototype.put.call(g, P, k, v);
    g.put('units', g.own(P, 'units').map((u, i) => ({ ...u, needs: [toD(20 - i), toD(15 + i), toD(10 + i)] })));
    const floor = floorOf(g, sizesOf(g));
    assert.ok(floor <= LEAST, 'its floor: ' + floor);
    let t = 0, turns = 0;
    for (; t < 100 && turns < 500; turns++) {
      if (turns % 20 === 0) toWork(g);
      const x = turn(g, LEAST);
      assert.ok(x.result.ticks > 0 || g.own(P, 'turn').middle, 'it goes on: ' + JSON.stringify(x.result));
      t += x.result.ticks;
    }
    assert.ok(t >= 100, `${t} ticks in ${turns} turns`);
  }
  // one that could not is never made
  const row = (i) => ['n' + (500000 + i), 500000 + i, 'tree', 130000 + (i % 20) * 10000, 130000 + Math.floor(i / 20) * 10000, 5, 5, true, 0];
  const big = made(12, (y) => { y.nodes = Array.from({ length: 100 }, (_, i) => row(i)); }, []);
  assert.deepEqual([big.r.ending, big.r.text], [1, 'so large a land could not go on in half a program\'s budget']);
  assert.notEqual(made(12, (y) => { y.units = Array.from({ length: 13 }, (_, i) => ['u' + (700000 + i), 700000 + i, ...y.units[0].slice(2)]); }, []).r.ending, 0, 'nor one of more units than the game allows');
});

/** What land.era counts for each piece, by the land's sizes, read from its text by calling it. */
function counted(g, sizes) {
  const probe = TEXTS.land.replace(/^\s*\/\/.*\n/gm, '').replace('view fn floor(s) { ', 'view fn floor(s) { return {bear: 100, end: endCost(s), load: loadCost(s), orders: ordersCost(s), post: 0, search: searchCost(), shot: 0, unit: unitCost(s), war: unitCost(s) + fightCost()}; ');
  const h = new Lands({ ...TEXTS, land: probe });
  const r = h.call('chain.land', 'floor', sizes, 'anyone');
  assert.equal(r.ending, 0, r.text);
  return r.result;
}
test('no piece of a turn uses more than land.era counts for it: work, every need at once, beds and nodes in numbers, heaps, walls of every kind', { timeout: 60000 }, () => {
  const g = alone(12, 1, { ...TEXTS, land: withPieces(TEXTS.land, 'max') }), most = { bear: 0, end: 0, load: 0, orders: 0, post: 0, search: 0, shot: 0, unit: 0, war: 0 }, start = g.pairs(P);
  const settle = (f) => g.put('units', g.own(P, 'units').map((u, i) => ({ ...u, x: 180000 + (i % 4) * 1000, z: 180000 + (i >> 2) * 1000, needs: [toD(90), toD(90), toD(90)], care: {}, wait: [0, 0, 0], ...f(i) })));
  const reset = () => { for (const [k] of g.pairs(P)) g.state.apply([[g.name(P) + '/' + k, null]]); g.state.apply(start.map(([k, v]) => [g.name(P) + '/' + k, v])); };
  const go = (what, turns = 1) => {
    const land = g.own(P, 'land');
    g.put('land', { ...land, nodes: Object.keys(g.own(P, 'nodes')).length, stations: g.own(P, 'stations').length });
    for (let i = 0; i < turns; i++) {
      const limits = counted(g, sizesOf(g));
      g.height++;
      const r = g.turn(P, { fuel: 490000 });
      assert.equal(r.ending, 0, r.text);
      assert.ok(r.result.m, what + ': ' + r.result.why);
      for (const [k, v] of Object.entries(r.result.m)) { assert.ok(v <= limits[k], `${what}: ${k} used ${v}, counted ${limits[k]}`); most[k] = Math.max(most[k], v); }
    }
  };
  const beds = (n) => Array.from({ length: n }, (_, i) => ({ c: 70710678, hp: 60000, hx: 5000, hz: 10000, id: 's' + (9000 + i), s: 70710678, type: 'bed', warms: 30000, x: 200000 + i * 1000, z: 200000 }));
  const water = (n) => g.put('land', { ...g.own(P, 'land'), water: Array.from({ length: n }, (_, i) => ({ own: true, station: '', x: 190000 + i, z: 190000 })) });
  toWork(g); go('working', 60);
  for (const n of [1, 30, 50]) { // every node near and with goods but the one all of them gather at
    g.put('nodes', Object.fromEntries(Array.from({ length: n }, (_, i) => ['n' + (1000 + i), { amount: i ? 5 : 0, kind: 'rock', max: 10, n: i, own: true, regrow: 1e6, x: 185000 + (i % 10) * 2000, z: 185000 + Math.floor(i / 10) * 2000 }])));
    settle(() => ({ order: { type: 'gather', node: 'n1000' } }));
    go(n + ' nodes');
  }
  reset();
  for (const [n, wet] of [[1, 1], [37, 5], [37, 30], [1, 30]]) {
    g.put('stations', beds(n)); water(wet);
    g.put('stock', { goods: {}, room: 900 });
    settle(() => ({ hp: toD(30), needs: [toD(0), toD(30), toD(10)] })); go(`${n} beds, ${wet} waters, starving`);
    settle(() => ({ hp: toD(30), needs: [toD(20), toD(80), toD(10)] })); go(`${n} beds, ${wet} waters, tired`, 4);
    settle(() => ({ hp: toD(0.001), needs: [toD(0), toD(0), toD(0)], carry: { stone: 3, wood: 3 }, weapon: 2 })); go(`${n} beds, dying`);
    reset();
  }
  const kinds = Object.keys(g.num.mat);
  g.put('loot', Array.from({ length: 12 }, (_, i) => ({ goods: Object.fromEntries(kinds.slice(i % 8, (i % 8) + 11).map((k) => [k, 1])), id: 'h' + i, until: 100000, x: 180000, z: 180000 })));
  settle(() => ({})); go('12 heaps');
  // every unit wakes in its bed by an order: it leaves the bed and takes two
  reset(); g.put('stations', beds(12));
  settle((i) => ({ care: { away: false, bed: true, bite: [0, 0], blocked: 0, doing: 3, from: [180000 + i, 180000], kind: 'sleep', need: 2, on: true, station: 's' + (9000 + i), time: 3, wild: false, x: 0, z: 0 } }));
  g.height++; g.order(P, g.own(P, 'units').map((u) => u.id), { type: 'home' });
  g.height++; g.order(P, g.own(P, 'units').map((u) => u.id), { type: 'move', x: 200000, z: 200000 }); go('orders to all asleep');
  // searches: shut in, deep in a solid, a maze, a cup, dots, everything shut
  const S = 96, cells = (f) => { for (let z = 0; z < S; z++) { const row = [0, 0, 0, 0]; for (let x = 0; x < S; x++) if (f(x, z)) row[Math.floor(x / 24)] += 4 ** (x % 24); g.put('grid/' + z, row); } };
  for (const [what, f, x, z] of [
    ['shut in', (a, b) => (Math.abs(a - 60) === 6 && Math.abs(b - 60) <= 6) || (Math.abs(b - 60) === 6 && Math.abs(a - 60) <= 6), 302500, 302500],
    ['deep in a solid', (a, b) => a > 30 && a < 90 && b > 30 && b < 90 && !(a === 60 && b === 45), 302500, 302500],
    ['a maze', (a, b) => b % 4 === 2 && a !== (b % 8 === 2 ? 2 : 93), 450000, 450000],
    ['a cup', (a, b) => (a > 20 && a < 90 && b === 88) || (a === 89 && b > 20 && b < 89) || (a === 21 && b > 40 && b < 88), 460000, 460000],
    ['dots', (a, b) => (a * 7 + b * 13) % 11 === 0, 460000, 460000],
    ['a narrow maze', (a, b) => b % 2 === 1 && a !== (b % 4 === 1 ? 1 : 94), 450000, 450000],
    ['all solid', () => true, 302500, 302500],
  ]) {
    cells(f);
    settle((i) => ({ x: 130000 + i * 500, z: 130000, goal: [x, z], path: [], asked: i === 0 ? 5 : 0, order: { type: 'move', x, z } }));
    go(what);
  }
  for (const k of ['end', 'orders', 'search', 'unit', 'load']) assert.ok(most[k] > 0, k);
  console.log('the most each piece used: ' + JSON.stringify(most));
});
