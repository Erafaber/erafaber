// A land under attack (blockchain/CONTRACT.md row 9d), in the box: whom it sees when all others come at once, what each piece of its turn uses then, a land
// that takes no turn at all, what is left where something was destroyed, the truce, the turn an enemy may ask for, and who may take goods.
// The same on a chain, with its budgets: lands-war.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENDING } from '../src/box.js';
import { doubleOf, frameOf } from '../game/load.js';
import { Lands, LAND_INBOX, WORLD } from '../game/lands.js';
import { withPieces } from '../game/lands-core.js';
import { toD } from '../game/numbers.mjs';
import { settled } from './lands-programs.js';
import { Ledger, TEXTS, besieged, goodsOf, place, sent, tell, walls } from './lands-war.js';

const ids = (g, p) => g.own(p, 'units').map((u) => u.id);
const attack = (id, plotId, kind = 'unit') => ({ type: 'attack', target: { id, kind, plotId } });
/** A block in which these lands take their turn. */
const block = (g, plots) => { g.block(); return new Map(plots.map((p) => { const r = g.turn(p); assert.equal(r.ending, 0, `land ${p}: ${r.text} (line ${r.line})`); return [p, r]; })); };

/** The most land.era counts for one effect in a turn (effectCost), with the ground a part leaves to clear: a row of cells at a time, and the cell it stands in. */
const mostOf = (e, parts) => {
  const row = (p) => 6000 + Math.floor((p[3] + p[4]) / 24), rows = (p) => 2 + Math.ceil((2 * Math.hypot(p[3], p[4]) + 10000) / 5000);
  if (e[0] === 1) return 3000 + row(parts[e[6]]) * rows(parts[e[6]]);
  return e[0] === 5 ? row(e[1]) * rows(e[1]) : { 0: 1500, 2: 12000, 3: 11000, 4: 8000 + 24 * 400, 6: 5000 }[e[0]];
};

test('23 lands of 12 settlers on the ground of one: it sees units of each of them within thirteen blocks, and every piece of a turn, theirs and its own, stays within what is counted', { timeout: 60000 }, () => {
  const turned = (k) => (k * 37000) % 360000, most = {};
  // two bundles of poles 12 units long, end to end, and everybody in a row beside them: a bolt along them meets none, and has all of them near it
  const poles = Array.from({ length: 600 }, (_, k) => ['p' + (1000000 + k), 240000 + (k % 5), 180000 + (k % 2) * 120000, 1000, 120000, 0, 20000, 0, 1234567, 1234567, false]), row = (p, i) => [242500, 130000 + ((p * 37 + i * 13) % 220) * 1000];
  for (const [what, parts, at] of [['no wall', []], ['600 poles, all beside the line', poles, row], ['600 small walls', walls(6000, 6000, turned, 9300)], ['600 posts, thick', walls(300, 300, turned, 400)], ['600 of the largest', walls(120000, 120000, () => 45000, 2500)]]) {
    const stations = parts.length ? Array.from({ length: 20 }, (_, i) => ['s' + (90000 + i), i < 10 ? 'bed' : i < 15 ? 'campfire' : 'spike_trap', 140000 + (i % 10) * 20000, 140000 + Math.floor(i / 10) * 50000, 0, 60000]) : [];
    const { g, V, plots } = besieged({ n: 12, parts, stations, texts: { ...TEXTS, land: withPieces(TEXTS.land, 'max') }, ...(at ? { at } : {}) }), theirs = ids(g, V), all = g.own(V, 'parts');
    const seen = new Set();
    if (!parts.length) for (let i = 0; i < 13; i++) {
      g.height++;
      const r = g.call(WORLD, 'look', { plot: V, posts: [] }, 'anyone');
      assert.equal(r.ending, 0, r.text);
      assert.ok(r.result.foes.length <= 24 && r.result.foes.length >= 12 && r.result.calm === false);
      for (const f of r.result.foes) seen.add(f.plot);
    }
    if (!parts.length) assert.equal(seen.size, 23, 'lands seen in thirteen blocks');
    for (const p of plots) ids(g, p).forEach((id, i) => {
      const r = sent(g, p, [id], i % 3 === 0 || !all.length ? attack(theirs[(p + i) % 12], V) : attack(all[(p * 41 + i * 17) % all.length][0], V, 'part'));
      assert.ok(r.fuel < 125000, 'an order: ' + r.fuel);
    });
    let ticks = 0;
    for (let b = 0; b < 5; b++) {
      const land = g.own(V, 'land'), count = (s) => g.call(WORLD.replace('world', 'land'), 'floor', s, 'anyone');
      assert.equal(count({ nodes: land.nodes, stations: land.stations, units: 12, water: land.water.length }).ending, 0);
      g.block();
      for (const p of [V, ...plots]) {
        // what waits for this turn, each effect at the most land.era counts for it; what breaks leaves its ground to clear
        const waits = (g.own(p, 'due') || []).reduce((n, [, e]) => n + mostOf(e, g.own(p, 'parts')), 0), r = g.turn(p);
        assert.equal(r.ending, 0, `land ${p}: ${r.text} (line ${r.line})`);
        const l = g.own(p, 'land'), s = { nodes: l.nodes, stations: l.stations, units: 12, water: l.water.length };
        // land.era's own counts, as its text has them
        const unit = 5000 + Math.max(s.nodes * 160 + s.stations * 50, s.stations * 230 + s.water * 130 + s.units * 100);
        const limits = { load: 34000 + s.units * 1000 + s.nodes * 90, end: 6000 + s.units * 1000 + s.nodes * 110, orders: s.units * 2500, search: 155000, unit, war: unit + 30000, shot: 30000, post: 55000, bear: 1000 + waits };
        for (const [k, v] of Object.entries(r.result.m || {})) { assert.ok(v <= limits[k], `${what}: land ${p}: ${k} used ${v} of ${limits[k]}`); most[k] = Math.max(most[k] || 0, v); }
        if (p === V) ticks += r.result.ticks;
      }
    }
    assert.ok(ticks >= (at ? 1 : 3), `${what}: ${ticks} ticks of the land in five blocks`);
  }
  console.log('the most each piece used: ' + JSON.stringify(most));
});

test('a land that takes no turn escapes nothing: its units are hurt and die, its wall falls and lets pass, its stock is carried off', { timeout: 60000 }, () => {
  // a ring of wall around the stockpile, and the raiders outside it
  const W = 60000, ring = [[240000, 240000 - W, 2 * W, 3000], [240000, 240000 + W, 2 * W, 3000], [240000 - W, 240000, 3000, 2 * W], [240000 + W, 240000, 3000, 2 * W]].map(([x, z, sx, sz], i) => ['p' + (i + 1), x, z, sx, sz, 0, 20000, 0, 40000, 40000, false]);
  const { g, V } = besieged({ some: [6, 7], parts: ring, at: (p, i) => [330000, 230000 + i * 8000] }), us = ids(g, 7), before = g.own(V, 'turn').t, all = goodsOf(g);
  place(g, V, g.own(V, 'units').map((u, i) => ({ ...u, x: 240000 + i * 5000, z: 340000 }))); g.block();
  const [first] = ids(g, V);
  sent(g, 7, us, attack(first, V));
  let b = 0;
  for (; b < 40 && ids(g, V).includes(first); b++) block(g, [7]);
  assert.ok(!ids(g, V).includes(first), 'a unit of a land without a turn dies');
  assert.deepEqual(g.own(V, 'dead').filter((d) => d[1] === first).map((d) => [d[2], us.includes(d[3]), d[4]]), [['', true, 7]], 'and who did it is known');
  // the raiders cannot reach the stock before a wall is gone
  const cell = (x, z) => { const v = g.own(V, 'grid/' + Math.floor(z / 5000)); return v === null ? 0 : Math.floor(v[Math.floor(x / 5000 / 24)] / 4 ** (Math.floor(x / 5000) % 24)) % 4; };
  assert.equal(cell(300000, 240000), 1);
  sent(g, 7, us, attack('p4', V, 'part'));
  for (b = 0; b < 60 && (g.own(V, 'parts')[3][7] > 0 || g.own(V, 'due') !== null); b++) block(g, [7]);
  assert.deepEqual([g.own(V, 'parts')[3][7], g.own(V, 'due'), cell(300000, 240000)], [0, null, 0], 'the wall is off the ground');
  sent(g, 7, us, { type: 'raid', plotId: V });
  const had = Object.values(g.own(V, 'stock').goods).reduce((a, n) => a + n, 0);
  for (b = 0; b < 60 && g.own(7, 'units').some((u) => u.order.type !== 'idle'); b++) block(g, [7]);
  assert.equal(Object.values(g.own(V, 'stock').goods).reduce((a, n) => a + n, 0), had - 10 * us.length, 'each took what it can carry');
  assert.deepEqual([g.own(V, 'turn').t, goodsOf(g)], [before, all], 'and the land had no turn; no goods were made or lost');
});

test('where walls and stations were destroyed the ground is what it would be had they never stood: the walk grid, the solid parts, the storage, the water, the beds, the traps', { timeout: 60000 }, () => {
  const parts = walls(9000, 6000, (k) => (k * 37000) % 360000, 9300).filter((_, k) => k % 5 === 0).map((p, i) => { p = [...p]; p[8] = p[9] = 10000; p[10] = i % 4 === 0; return p; });
  const kinds = ['bed', 'crate', 'well', 'spike_trap', 'campfire', 'bed', 'crate'], stations = kinds.map((k, i) => ['s' + (90000 + i), k, 150000 + i * 25000, 200000 + (i % 3) * 30000, i * 20000, 60000]);
  const goneP = parts.filter((_, i) => i % 3 !== 1), goneS = stations.filter((_, i) => i !== 5 && i !== 6);
  const { g, V } = besieged({ some: [6, 7], parts, stations, at: () => null });
  const bare = besieged({ some: [6, 7], parts: parts.filter((p) => !goneP.includes(p)), stations: stations.filter((s) => !goneS.includes(s)), at: () => null }).g;
  const by = ids(g, 7)[0], all = g.own(V, 'parts');
  let n = 1, worst = 0;
  const say = (effects) => { g.height++; const r = tell(g, V, g.name(7), effects, n++); assert.equal(r.ending, 0, r.text); worst = Math.max(worst, r.fuel); };
  // a sleeper in the first bed, and a load of more than the storage holds without its crate
  place(g, V, g.own(V, 'units').map((u, i) => (i ? u : { ...u, x: 150000, z: 200000, needs: u.needs.map((v, k) => (k === 2 ? [2 ** 52, -48] : v)), care: { away: false, bed: true, bite: [0, 0], blocked: 0, doing: 3, from: [160000, 215000], kind: 'sleep', need: 2, on: true, station: 's90000', time: 3, wild: false, x: 0, z: 0 } })));
  const room = g.own(V, 'stock').room;
  // a land keeps 24 effects at most that wait (what comes beyond them is not kept, README.md): so much is not broken at once
  goneP.forEach((p) => { while ((g.own(V, 'due') || []).length > 20) say([]); say([[1, p[0], by, 0, 100000, g.height, all.findIndex((q) => q[0] === p[0])]]); });
  goneS.forEach((s) => { while ((g.own(V, 'due') || []).length > 20) say([]); say([[2, s[0], by, 0, 100000, g.height, -1]]); });
  for (let i = 0; i < 200 && g.own(V, 'due') !== null; i++) say([]);
  assert.equal(g.own(V, 'due'), null);
  assert.ok(worst <= LAND_INBOX.fuel, 'a message: ' + worst);
  const same = (what) => { for (let i = 0; i < 96; i++) assert.deepEqual(g.own(V, what + i) || (what === 'grid/' ? [0, 0, 0, 0] : {}), bare.own(V, what + i) || (what === 'grid/' ? [0, 0, 0, 0] : {}), what + i); };
  same('grid/');
  assert.deepEqual(g.own(V, 'parts').filter((p) => p[7] > 0).map((p) => p[0]), bare.own(V, 'parts').map((p) => p[0]));
  assert.deepEqual([g.own(V, 'stations'), g.own(V, 'stock').room, g.own(V, 'traps')], [bare.own(V, 'stations'), bare.own(V, 'stock').room, []]);
  assert.ok(g.own(V, 'stock').room < room);
  // the sleeper is up, and nobody drinks where the well was
  block(g, [V]);
  const u = g.own(V, 'units')[0];
  assert.notEqual(u.care.station, 's90000');
  place(g, V, g.own(V, 'units').map((v, i) => ({ ...v, care: {}, needs: v.needs.map((d, k) => (k === 1 ? [0, 0] : d)) }))); g.block();
  block(g, [V]);
  assert.ok(g.own(V, 'units').every((v) => v.care.station !== 's90002'));
});

/** Blocks in which a land that takes no turn hears one message: each must end ok, within what it brings. `say` gives the fuel used. */
const teller = (g, V, from = 7) => { let n = 1; return (effects) => { g.height++; const r = tell(g, V, g.name(from), effects, n++); assert.equal(r.ending, 0, `message ${n - 1}: ${r.text}`); assert.ok(r.fuel <= LAND_INBOX.fuel); return r.fuel; }; };

test('a large part destroyed on a land that takes no turn leaves it no safer: every message after it ends ok, its ground is cleared by messages alone, and a blow and a seizure sent afterwards are felt', { timeout: 60000 }, () => {
  const large = (id, x) => [id, x, 240000, 120000, 120000, 0, 20000, 45000, 10000, 10000, false], posts = walls(6000, 6000, (k) => (k * 37000) % 360000, 9300).slice(250, 350).map((p, i) => ['q' + i, ...p.slice(1, 10), false]);
  const most = {};
  for (const n of [3, 12]) for (const [what, parts] of [['the largest over 100 posts', [large('p1', 240000), ...posts]], ['four of the largest, one on another', [0, 1, 2, 3].map((i) => large('p' + (i + 1), 240000 + i * 2500))], ['600 of the largest', walls(120000, 120000, () => 45000, 2500).map((p, i) => [i === 300 ? 'p1' : p[0], ...p.slice(1, 8), 10000, 10000, false])]]) {
    const { g, V } = besieged({ n, some: [6, 7], parts, at: () => null }), by = ids(g, 7), [hurt] = ids(g, V), say = teller(g, V), t = g.own(V, 'turn').t, at = g.own(V, 'parts').findIndex((p) => p[0] === 'p1');
    const hp = () => doubleOf(g.own(V, 'units').find((u) => u.id === hurt).hp), full = hp(), stock = Object.values(g.own(V, 'stock').goods).reduce((a, k) => a + k, 0);
    let used = say([[1, 'p1', by[0], 0, 100000, g.height, at]]);
    assert.equal(g.own(V, 'parts')[at][7], 0, what);
    assert.notEqual(g.own(V, 'due'), null, 'its ground is more than one message clears');
    used = Math.max(used, say([[0, hurt, by[0], 2, 1, g.height, 0], [3, '', by[0], 10, 1, g.height, 0]]));
    let more = 0;
    for (; more < 60 && g.own(V, 'due') !== null; more++) used = Math.max(used, say([]));
    assert.equal(g.own(V, 'due'), null, `${what}: still ${JSON.stringify(g.own(V, 'due'))}`);
    assert.ok(hp() < full, what + ': the blow is felt');
    assert.deepEqual([g.own(V, 'owed/7').map((o) => o[1]), Object.values(g.own(V, 'stock').goods).reduce((a, k) => a + k, 0), g.own(V, 'turn').t], [[by[0]], stock - 10, t], what + ': the goods are granted, and it took no turn');
    most[`${n} settlers, ${what}`] = [used, more];
  }
  console.log('the most fuel of one message, and the messages after the blow until all is cleared: ' + JSON.stringify(most));
});

test('whatever waits and however much a land holds, the first effect finds room in a message, and no message runs out of fuel: 12 settlers with full loads, 24 heaps, 37 stations, goods granted and not taken', { timeout: 60000 }, () => {
  const kinds = ['spike_trap', 'crate', 'bed'], stations = Array.from({ length: 37 }, (_, i) => ['s' + (90000 + i), kinds[i % 3], 140000 + (i % 10) * 20000, 140000 + Math.floor(i / 10) * 50000, 0, 60000]);
  const parts = walls(120000, 120000, () => 45000, 2500).map((p) => [...p.slice(0, 7), 1, 10000, 10000, false]);
  const { g, V } = besieged({ n: 12, some: [6, 7], parts, stations, texts: { ...TEXTS, land: withPieces(TEXTS.land, 'max') }, at: () => null }), by = ids(g, 7), names = Object.keys(g.num.mat), some = (k, n) => Object.fromEntries(names.slice(0, k).map((m) => [m, n]));
  const heaps = (n, id) => Array.from({ length: n }, (_, i) => ({ goods: some(11, 1), id: id + (90000 + i), until: 999999, x: 200000 + i * 100, z: 200000 }));
  const units = g.own(V, 'units').map((u) => ({ ...u, carry: some(10, 1), foe: { id: by[0], plot: 7, until: 12345678 }, hp: toD(1 / 3) })), all = g.own(V, 'parts'), held = Object.fromEntries(['stations', 'traps'].map((k) => [k, g.own(V, k)]));
  const h = 0, cases = {
    'a kill': (us) => [[0, us[0], by[0], 2, 1, h, 0]], 'four seizures and eight kills': (us) => [...by.slice(0, 4).map((b) => [3, '', b, 10, 1, h, 0]), ...us.slice(0, 8).map((u) => [0, u, by[0], 2, 1, h, 0])],
    'four asks of heaps and eight kills': (us) => [...by.slice(0, 4).map((b, i) => [4, 'u' + (90000 + i), b, 10, 1, h, 0]), ...us.slice(0, 8).map((u) => [0, u, by[0], 2, 1, h, 0])],
    'twelve parts': () => Array.from({ length: 12 }, (_, i) => [1, all[300 + i * 5][0], by[0], 0, 100, h, 300 + i * 5]), 'twelve stations': () => held.stations.slice(0, 12).map((s) => [2, s.id, by[0], 2, 900, h, 0]),
    'ground to clear': () => [[5, [...all[300].slice(0, 7)], 1, 50, true]], 'a trap to take away': () => [[6, held.traps[0].id]],
  };
  const waits = { nothing: () => null, 'blows at nobody': () => [0, 'u999999', by[0], 2, 1, g.height, 0], 'ground to clear': (i) => [5, [...all[100 + i].slice(0, 7)], 1, 50, true], 'asks of heaps': (i) => (i % 3 ? [0, 'u999999', by[0], 2, 1, g.height, 0] : [4, 'u90001', by[0], 10, 1, g.height, 0]) };
  const most = {};
  for (const alive of [1, 6, 12]) for (const [what, f] of Object.entries(cases)) for (const [other, w] of Object.entries(waits)) {
    place(g, V, units.slice(0, alive));
    g.put(V, 'loot', heaps(24, 'u')); g.put(V, 'fell', alive < 12 ? heaps(12 - alive, 'v') : null);
    g.put(V, 'out', { heaps: [...heaps(24, 'u'), ...heaps(12 - alive, 'v')].map((x) => [x.id, x.x, x.z]), units: [1, 2, 3, 4] });
    g.put(V, 'owed/7', Array.from({ length: 4 }, (_, i) => [i + 1, by[0], some(10, 1), 240000, 240000])); g.put(V, 'dead', Array.from({ length: 8 }, () => [123456, 'u123456', '', by[0], 7]));
    g.put(V, 'stock', { goods: some(names.length, 50), room: 5000 }); for (const [k, v] of Object.entries(held)) g.put(V, k, v);
    for (let i = 0; i < 120; i++) g.put(V, 'parts/' + i, all.slice(i * 5, i * 5 + 5));
    // what another effect left waits before the message's own; the land's own two kinds (5, 6) can only wait
    const effects = f(units.slice(0, alive).map((u) => u.id)).map((e) => (e[0] < 5 ? [...e.slice(0, 5), g.height + 1, e[6]] : e)), first = w(0), queue = [...effects.map((e) => [7, e]), ...(first ? Array.from({ length: 24 }, (_, i) => [7, w(i)]) : [])].slice(0, 24);
    const waiting = first !== null || effects[0][0] >= 5;
    g.put(V, 'due', waiting ? queue : null); g.block();
    const before = JSON.stringify(g.own(V, 'due')), r = tell(g, V, g.name(7), waiting ? Array.from({ length: 12 }, () => [0, 'u999999', by[0], 2, 1, g.height, 0]) : effects), left = g.own(V, 'due') || [];
    const name = `${alive} alive, ${what}, then ${other}`;
    assert.equal(r.ending, 0, `${name}: ${r.text}`);
    assert.ok(left.length <= 26, `${name}: ${left.length} wait`);
    // all but the asks of 24 heaps, which wait for a turn: they let the rest pass
    if (effects[0][0] !== 4) assert.notEqual(JSON.stringify(left[0]), JSON.stringify([7, effects[0]]), `${name}: the first has no room`);
    else if (waiting) assert.notEqual(JSON.stringify(left), before, `${name}: nothing was done`);
    most[what] = Math.max(most[what] || 0, r.fuel);
  }
  console.log('the most fuel of one message: ' + JSON.stringify(most));
  // the asks a message had no room for are answered by the land's own turn, within what is counted
  place(g, V, units); g.put(V, 'loot', heaps(24, 'u')); g.put(V, 'fell', null); g.put(V, 'owed/7', null); for (let i = 0; i < 120; i++) g.put(V, 'parts/' + i, all.slice(i * 5, i * 5 + 5));
  g.put(V, 'due', by.slice(0, 4).map((b, i) => [7, [4, 'u' + (90000 + i), b, 10, 1, g.height, 0]])); g.block();
  const r = g.turn(V);
  assert.equal(r.ending, 0, r.text);
  assert.deepEqual([g.own(V, 'due'), g.own(V, 'owed/7').length], [null, 4]);
  assert.ok(r.result.m.bear <= 1000 + 4 * mostOf([4], all), 'asks of heaps: ' + r.result.m.bear);
});

test('the truce: after so many blocks without its participant\'s turn nothing at home can be hurt, taken or ordered against, and nobody else may ask for its turn; abroad its units can; its next turn ends it and they go home', { timeout: 60000 }, () => {
  const TRUCE = 12, { g, V } = besieged({ some: [6, 7, 8], lands: { truce: TRUCE }, at: (p, i) => (p === 7 ? [250000 + i * 9000, 300000] : null) }), us = ids(g, 7), [a, c, d] = ids(g, V);
  // one of its three is out on land 8's side when its participant goes away
  place(g, V, g.own(V, 'units').map((u) => (u.id === d ? { ...u, x: 460000, z: 240000, order: { type: 'guard', x: 460000, z: 240000 } } : { ...u, x: u.id === a ? 250000 : 262000, z: 290000 }))); g.block();
  const gone = g.own(V, 'pace').awake, stock = JSON.stringify(g.own(V, 'stock'));
  let owed = null, last = 0, i = 0;
  sent(g, 7, us, attack(a, V));
  while (g.height - gone < TRUCE - 1) { block(g, [7]); if (g.applied.length) last = g.height; }
  assert.ok(last > 0 && !ids(g, V).includes(a), 'before it, blows are felt');
  // an enemy's turn is not its participant's: the truce comes all the same
  const asked = g.turn(V, {}, g.owners.get(7));
  assert.equal(asked.ending, 0, asked.text);
  assert.equal(g.own(V, 'pace').awake, gone);
  sent(g, 7, us, attack(c, V));
  block(g, [7]);
  assert.equal(g.height - gone, TRUCE);
  const hp = () => doubleOf(g.own(V, 'units').find((u) => u.id === c).hp), then = hp();
  assert.match(g.call(g.name(7), 'order', { units: us, order: attack(d, V) }, g.owners.get(7)).text, /in truce/);
  assert.match(g.call(g.name(7), 'order', { units: us, order: { type: 'raid', plotId: V } }, g.owners.get(7)).text, /in truce/);
  assert.match(g.turn(V, {}, g.owners.get(7)).text, /only its participant/);
  for (i = 0; i < 6; i++) block(g, [7]);
  // a blow and a seizure on their way when it began do nothing
  owed = JSON.stringify(g.own(V, 'owed/7'));
  assert.equal(tell(g, V, g.name(7), [[0, c, us[0], 2, 1, g.height, 0], [3, '', us[0], 10, 1, g.height, 0]], 900).ending, 0);
  assert.deepEqual([hp(), JSON.stringify(g.own(V, 'stock')), JSON.stringify(g.own(V, 'owed/7'))], [then, stock, owed]);
  assert.ok(g.own(7, 'units').every((u) => u.order.type === 'idle'), 'who was sent against it has nothing to do');
  assert.equal(tell(g, V, g.name(7), [[0, d, us[0], 2, 1, g.height, 0]], 901).ending, 0);
  assert.ok(doubleOf(g.own(V, 'units').find((u) => u.id === d).hp) < 60, 'but its unit abroad is hurt');
  block(g, [V, 7]);
  assert.equal(g.own(V, 'pace').awake, g.height);
  assert.equal(g.own(V, 'units').find((u) => u.id === d).order.type, 'home');
  g.block();
  sent(g, 7, us, attack(c, V));
});

test('an enemy may ask for the turn of a land its fight is with, once a block, with no choice of fuel, and its participant is never behind for it: the same ticks and the same state as its own turn alone, or more ticks', { timeout: 60000 }, () => {
  for (const n of [3, 10, 12]) {
    const make = () => besieged({ n, some: [6, 7, 8], at: (p, i) => (p === 7 ? [150000 + i * 9000, 330000] : null) }), one = make(), two = make(), V = 6, enemy = one.g.owners.get(7), third = one.g.owners.get(8);
    assert.ok(third, 'land 8 has an owner');
    // the blocks `besieged` let pass without a turn are no reason to be careful (land.era mayUse)
    for (const { g } of [one, two]) for (const p of [V, 7]) g.put(p, 'pace', { ...g.own(p, 'pace'), awake: g.height, careful: 0, size: 0 });
    for (const { g } of [one, two]) { sent(g, 7, ids(g, 7), attack(ids(g, V)[0], V)); ids(g, V).forEach((id, i) => sent(g, V, [id], i % 2 ? { type: 'guard', x: 200000 + i * 8000, z: 300000 } : { type: 'gather', nodeId: Object.entries(g.own(V, 'nodes')).filter(([, k]) => k.kind === 'tree' || k.kind === 'rock')[i][0] })); }
    const did = [], used = [];
    let ahead = false, same = 0;
    for (let b = 0; b < 12; b++) {
      one.g.block(); two.g.block();
      // land 8 is in no fight with it, nor is a stranger
      for (const x of [third, 'f'.repeat(64), 'nobody', null]) assert.notEqual(one.g.call(one.g.name(V), 'turn', {}, x).ending, 0);
      const r = one.g.call(one.g.name(V), 'turn', { fuel: 1 }, enemy, 125000);
      assert.equal(r.ending, 0, r.text);
      did.push(r.result.ticks); used.push(r.fuel);
      assert.match(one.g.turn(V, {}, enemy).text, /one turn a block/);
      const own = one.g.turn(V);
      assert.equal(own.ending, 0, own.text);
      assert.equal(two.g.turn(V).ending, 0);
      assert.match(one.g.turn(V, {}, enemy).text, /one turn a block/); assert.match(one.g.turn(V).text, /one turn a block/);
      for (const g of [one.g, two.g]) assert.equal(g.turn(7).ending, 0);
      // what the turn says to others may go in two messages instead of one
      const state = (g) => settled(g.pairs(V).filter(([k]) => k !== 'mail')).replace(/"mail":(true|false)/, '');
      const [t1, t2] = [one.g, two.g].map((g) => { const l = g.own(V, 'turn'); return l.t * 1e7 + (l.middle ? l.after : 0); });
      assert.ok(t1 >= t2, `${n} settlers, block ${b}: ${t1} after ${t2}`);
      ahead ||= t1 > t2;
      // once it is ahead, the same tick meets another block
      if (!ahead) { same++; assert.equal(state(one.g), state(two.g), `${n} settlers, block ${b}`); }
    }
    console.log(`an enemy's turn of a land of ${n}: ticks ${did.join(' ')}; fuel at most ${Math.max(...used)} of 125000; ahead: ${ahead}, the same: ${same}`);
    assert.ok(Math.max(...used) <= 110000 && same >= 1, 'blocks with the same state: ' + same);
  }
});

test('goods granted are taken once, by the land they were granted to: a message that says so from no land, a second claim, two units, a raider dead or sent elsewhere, the giver or the taker asleep', { timeout: 60000 }, () => {
  const { g, V } = besieged({ some: [6, 7], at: (p, i) => [240000 + i * 3000, 240000] }), us = ids(g, 7), all = goodsOf(g), begun = JSON.stringify(g.pairs(V));
  // who is no land: a program of the same participant, one that calls itself land, a rule, a copy without a plot
  const o = g.owners.get(7);
  for (const from of [o + '.land', o + '.x', 'thing.land', 'chain.land', 'chain.faber', 'chain.land.' + '0'.repeat(64), 'chain.lands.' + o]) {
    const r = tell(g, V, from, [[3, '', us[0], 10, 1, g.height, 0], [0, ids(g, V)[0], us[0], 2, 9, g.height, 0]]);
    assert.ok(r.fuel < 3000, `${from}: ${r.fuel}`);
  }
  assert.equal(JSON.stringify(g.pairs(V)), begun, 'nothing of it is believed');
  // nor may anybody, its participant neither, call the inbox
  for (const w of [o, g.owners.get(V), g.name(7)]) assert.notEqual(g.call(g.name(V), 'hits', [[3, '', us[0], 10, 1, 1, 0]], w).ending, ENDING.ok);
  // two units ask, by two messages: each is granted its own; the taker's turns take each once, however many they are
  const load = (id) => Object.values(g.own(7, 'units').find((u) => u.id === id).carry).reduce((a, n) => a + n, 0);
  g.last.set(g.name(7), 5);
  const mail = (list) => { g.put(7, 'mail', { 6: { e: [], f: list, plot: V } }); g.put(7, 'turn', { ...g.own(7, 'turn'), mail: true }); };
  for (const [i, n] of [[0, 4], [1, 5]]) { assert.equal(tell(g, V, g.name(7), [[3, '', us[i], 10, 1, g.height, 0]], n).ending, 0); g.fates.set(g.name(7) + ' ' + n, { block: g.height, what: { reason: 0, state: 'applied' } }); }
  assert.deepEqual(goodsOf(g), all);
  const when = g.height;
  assert.deepEqual(g.own(V, 'owed/7').map((o) => [o[0], o[1]]), [[when, us[0]], [when, us[1]]]);
  mail([[4, [[3, '', us[0], 10, 1, g.height, 0]]], [5, [[3, '', us[1], 10, 1, g.height, 0]]]]);
  block(g, [7]);
  assert.deepEqual([load(us[0]), load(us[1]), g.own(7, 'got')], [10, 10, { 6: when }]);
  // claimed again: the same messages kept as unanswered
  mail([[4, [[3, '', us[0], 10, 1, g.height, 0]]], [5, [[3, '', us[2], 10, 1, g.height, 0]]]]);
  block(g, [7]);
  assert.deepEqual([load(us[2]), goodsOf(g)], [0, all]);
  // the raider is dead when its grant is read: the goods lie where they were; one with no room left has them at its feet
  g.last.set(g.name(7), 7);
  for (const [id, n] of [['u999', 6], [us[0], 7]]) { tell(g, V, g.name(7), [[3, '', id, 6, 1, g.height, 0]], n); g.fates.set(g.name(7) + ' ' + n, { block: g.height, what: { reason: 0, state: 'applied' } }); }
  // both lands stand still for a while: what is granted waits
  for (let i = 0; i < 30; i++) g.block();
  assert.deepEqual(goodsOf(g), all);
  mail([[6, [[3, '', 'u999', 6, 1, g.height, 0]]], [7, [[3, '', us[0], 6, 1, g.height, 0]]]]);
  block(g, [7]);
  assert.deepEqual([goodsOf(g), (g.own(7, 'loot') || []).length >= 1], [all, true]);
  // nine that nobody takes: the ninth is granted nothing
  g.put(V, 'stock', { goods: { stone: 100 }, room: 300 });
  const more = goodsOf(g);
  for (let n = 10; n < 40; n++, g.height++) tell(g, V, g.name(7), [[3, '', us[2], 1, 1, g.height, 0]], n);
  assert.deepEqual([g.own(V, 'owed/7').length, goodsOf(g)], [8, more]);
});

test('ten ticks in one run are ten runs of one, with foes on the ground and units abroad: shots, blows, paths in legs, a raid', { timeout: 60000 }, () => {
  const make = (ticks) => besieged({ n: 10, some: [6, 7, 11], ticks, stations: [['s90000', 'spike_trap', 300000, 300000, 0, 60000], ['s90001', 'campfire', 200000, 260000, 0, 60000]], at: (p, i) => (p === 7 ? [300000 + i * 4000, 300000 + (i % 3) * 9000] : null) });
  const one = make(10), ten = make(1), V = 6;
  let n = 0;
  for (const { g } of [one, ten]) for (const p of [V, 7]) ids(g, p).forEach((id, i) => {
    const other = p === V ? 7 : V, theirs = ids(g, other);
    sent(g, p, [id], [attack(theirs[i % theirs.length], other), { type: 'raid', plotId: other }, { type: 'guard', x: p === V ? 420000 : 200000, z: 240000 }, { type: 'move', x: -300000, z: 300000 + i * 1000 }][i % 4]);
  });
  // no block between: what others hold stays as it is, and what is said waits. Four rounds: past them ten runs of one have four messages on the way where
  // one run of ten has fewer, and an ask that waits behind four is given up sooner than one that is on its way
  for (let round = 0; round < 4; round++) for (const p of [V, 7]) {
    one.g.height += 10;
    const r = one.g.turn(p, { fuel: 490000 }), hits = [];
    assert.deepEqual([r.ending, r.result && r.result.ticks], [0, 10], r.text);
    for (let k = 0; k < 10; k++) { ten.g.height++; const t = ten.g.turn(p, { fuel: 490000 }); assert.deepEqual([t.ending, t.result && t.result.ticks], [0, 1], t.text); hits.push(...t.result.hits); }
    assert.deepEqual(r.result.hits, hits, `land ${p}, round ${round}: the blows`);
    n += hits.length;
    // what is said goes in one message or in ten
    const state = (g) => settled(g.pairs(p).filter(([k]) => k !== 'mail'));
    assert.equal(state(one.g), state(ten.g), `land ${p}, round ${round}`);
  }
  assert.ok(n >= 12, n + ' blows');
});

test('a land\'s own searches do not slow its clock: 12 settlers sent every block to a place walled in do their ten ticks a block', { timeout: 60000 }, () => {
  const W = 30000, ring = [[300000, 300000 - W, 2 * W, 6000], [300000, 300000 + W, 2 * W, 6000], [300000 - W, 300000, 6000, 2 * W], [300000 + W, 300000, 6000, 2 * W]].map(([x, z, sx, sz], i) => ['p' + (i + 1), x, z, sx, sz, 0, 20000, 0, 40000, 40000, false]);
  const { g, V } = besieged({ n: 12, some: [6], parts: ring }), t = g.own(V, 'turn').t;
  let most = 0;
  for (let b = 0; b < 40; b++) {
    g.block();
    const r = g.turn(V);
    assert.equal(r.ending, 0, r.text);
    most = Math.max(most, r.fuel);
    sent(g, V, ids(g, V), { type: 'move', x: 300000 + (b % 5) * 1000, z: 300000 });
  }
  const did = g.own(V, 'turn').t - t;
  console.log(`sent to a place walled in: ${did} ticks in 40 blocks, a turn at most ${most}`);
  assert.ok(did >= 380, 'ticks: ' + did);
});

test('a participant that stops and starts its turns dodges no blow and saves no loot: raiders with their hands full who stand still abroad die by messages alone, what falls is there for the other land, in the truce too', { timeout: 60000 }, () => {
  for (const every of [0, 4]) {
    const TRUCE = 14, { g, V } = besieged({ some: [6, 7], lands: { truce: TRUCE }, at: (p, i) => [300000 + i * 6000, 300000] }), raiders = ids(g, 7), ledger = new Ledger(g);
    place(g, 7, g.own(7, 'units').map((u) => ({ ...u, carry: { wood: 10 } })));
    place(g, V, g.own(V, 'units').map((u, i) => ({ ...u, x: 300000 + i * 6000, z: 280000 })));
    g.block();
    const all = goodsOf(g), wood = g.own(V, 'stock').goods.wood || 0;
    ids(g, V).forEach((id, i) => sent(g, V, [id], attack(raiders[i], 7)));
    let fell = null;
    for (let b = 1; b <= 60; b++) {
      ledger.heard(() => g.block());
      const r = g.turn(V);
      assert.equal(r.ending, 0, r.text);
      ledger.said({ runs: [r] });
      if (every && b % every === 0) { const o = g.turn(7); assert.equal(o.ending, 0, o.text); ledger.said({ runs: [o] }); }
      if (fell === null && !ids(g, 7).length) { fell = b; ids(g, V).forEach((id) => { const h = (g.own(7, 'loot') || [])[0], f = [6, 7].map((p) => frameOf(g.num, p)); if (h) sent(g, V, [id], { type: 'move', x: h.x + f[1].x - f[0].x, z: h.z + f[1].z - f[0].z }); }); }
    }
    assert.ok(fell !== null && fell < TRUCE + 10, `turns every ${every}: the raiders are dead at block ${fell}`);
    assert.ok(ledger.wrong.length === 0, String(ledger.wrong));
    const now = goodsOf(g), carried = g.own(V, 'units').reduce((n, u) => n + (u.carry.wood || 0), 0), got = (g.own(V, 'stock').goods.wood || 0) - wood + carried;
    assert.ok(got > 0, `turns every ${every}: wood taken up: ${got}`);
    assert.equal(all.wood - now.wood, 30 - 3 * Math.floor((10 * g.num.loot.drop) / 1000), 'all wood is there but what the drop destroys');
  }
});
