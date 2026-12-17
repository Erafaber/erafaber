// Delivery chain-game-regions (blockchain/CONTRACT.md row 9; blockchain/game/README.md, "Regions"): the game's state by
// region. A region's digest is made from its keys alone and a change inside one region changes its digest and no
// other's; the regions joined while they meet give the one World's results unit by unit (the World run as one group, the
// reference): the regions checker's probe raid sent as a plain move, and, with the limit of path searches a tick lifted
// on both sides, busy and the first ticks of gathering; an order that would pass the ceiling waits and is taken when its
// group fits again; a group's run writes only its regions' keys; one chain (the rule's one run) gives the node's state.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { situation, setupOf, ownerName, eraOrder, NUM, LANDS } from '../game/situations.mjs';
import { fixtureFile } from '../game/record.mjs';
import { GameWorld, frameOf, digestOfPairs } from '../game/load.js';
import { canon } from '../src/canon.js';
import { RULES } from '../src/limits.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const GAME = fs.readFileSync(path.join(here, '..', 'game', 'game.era'), 'utf8');
const fixture = (name) => JSON.parse(fs.readFileSync(fixtureFile(name), 'utf8'));
/** The numbers with changes: one (the World one group), free (no limit of path searches a tick), ceiling. */
const numWith = ({ one = false, free = false, ceiling = NUM.region.ceiling } = {}) => ({
  ...NUM, region: { ...NUM.region, one, ceiling }, nav: free ? { ...NUM.nav, perTick: 100000, budget: 100000000 } : NUM.nav,
});
const world = (name, num, { work = false, n = 1 } = {}) => {
  const s = situation(name), g = new GameWorld({ game: GAME });
  const su = g.setup({ ...setupOf(s.world, s.owners, n, undefined, { work }), num });
  assert.equal(su.ending, 0, su.text);
  return g;
};

test('a region\'s digest is made from its keys alone; a change inside one region changes its digest and no other\'s', () => {
  const g = world('craft', NUM, { work: true });
  const before = Array.from({ length: 25 }, (_, r) => g.regionDigest(r)), w0 = g.worldDigest();
  // the digest a juror would check: computed again from the region's pairs alone, handed over apart
  for (const r of [0, 13, 24]) assert.equal(digestOfPairs('erafaber-region:v1\n' + r, g.regionPairs(r)), before[r]);
  assert.equal(new Set(before).size, 25, 'every region\'s digest is its own');
  // a craft of land 13 changes its stock, a key of region 13
  assert.equal(g.craft(13, 'plank', 1, ownerName(13)).ending, 0);
  const after = Array.from({ length: 25 }, (_, r) => g.regionDigest(r));
  assert.deepEqual(after.map((d, r) => (d === before[r] ? '' : r)).filter((x) => x !== ''), [13], 'only region 13\'s digest changed');
  assert.notEqual(g.worldDigest(), w0, 'and the World\'s, made from the regions\' digests');
  // a tick of the World: each region whose things changed has a new digest; one where nothing is has the same
  const r = g.tick(1);
  assert.equal(r.ending, 0);
  const ticked = Array.from({ length: 25 }, (_, q) => g.regionDigest(q));
  assert.equal(ticked[12], after[12], 'the crater, where nothing is, kept its digest');
  assert.notEqual(ticked[13], after[13]);
  // every key of the state is a region's or the World's own (the numbers, the largest sizes, the progress, the index)
  const own = g.commonPairs().map(([k]) => k).sort();
  assert.deepEqual(own, ['game/cfg', 'game/fl', 'game/lim', 'game/ni', 'game/num', 'game/ready', 'game/tn', 'game/w']);
  // positions are local: no unit, node, part or station of a region lies outside its frame's range of the 1-coords bounds
  const W = NUM.world;
  for (let q = 0; q < 25; q++) for (const [k, v] of g.regionPairs(q)) {
    if (!/\/(u|d|t)\//.test(k)) continue;
    const e = JSON.parse(v);
    assert.ok(e.x >= -W.step && e.x <= W.plot + 2 * W.wild + W.step && e.z >= -W.step && e.z <= W.plot + 2 * W.wild + W.step, `${k} at ${e.x}, ${e.z}: in its region's frame`);
  }
});

/** Runs the same orders by region and as one group; true when every unit and every region's state is the same at every
 * tick. `orders`: [{tick, plot, units, order}] (world coordinates). */
function sameAsOne(name, orders, ticks, { free = false, work = false, ceiling = NUM.region.ceiling } = {}) {
  const A = world(name, numWith({ free, ceiling }), { work }), B = world(name, numWith({ free, ceiling, one: true }), { work });
  let largest = 0, compared = 0;
  for (let t = 0; t <= ticks; t++) {
    if (t > 0) {
      const ra = A.tick(t), rb = B.tick(t);
      assert.equal(ra.ending, 0, `${name} tick ${t}: ${ra.text}`);
      assert.equal(rb.ending, 0, `${name} tick ${t}: ${rb.text}`);
      assert.equal(ra.result.miss, 0, `${name} tick ${t}: no read outside a group`);
      largest = Math.max(largest, ...ra.runs.map((x) => x.rs.length));
      assert.deepEqual(ra.result.ev, rb.result.ev, `${name} tick ${t}: the same events in the World's order`);
      const ua = A.units(), ub = B.units();
      assert.equal(ua.size, ub.size, `${name} tick ${t}: the same units`);
      for (const [id, u] of ub) { assert.equal(canon(ua.get(id)), canon(u), `${name} tick ${t}: unit ${id}`); compared++; }
      if (t % 25 === 0 || t === ticks) for (let r = 0; r < 25; r++) {
        // a region's things equal, its summary aside (one group's summaries join everything); the progress's group
        const strip = (pairs) => pairs.filter(([k]) => !/\/(j|c)$/.test(k)).map((p) => p.join(' ')).join('\n');
        assert.equal(strip(A.regionPairs(r)), strip(B.regionPairs(r)), `${name} tick ${t}: region ${r}'s state`);
      }
    }
    for (const o of orders.filter((x) => x.tick === t)) {
      const a = A.order(o.plot, o.units, o.order, ownerName(o.plot)), b = B.order(o.plot, o.units, o.order, ownerName(o.plot));
      assert.equal(a.ending, b.ending, `${name} order at ${t}`);
    }
  }
  return { largest, compared };
}

test('the regions checker\'s probe raid (guards near their land\'s edge, the raiders sent by a plain move) gives the one World\'s', () => {
  // blockchain/study/scale/regions/CHECK.md "C": land 7's guard posts 2.5 units nearer its north edge, land 2's raid
  // sent as a move to land 7's stockpile; with the joining of the study it differed from tick 42
  const fx = fixture('guard-raid'), s = situation('guard-raid'), sp = setupOf(s.world, s.owners, 1).sp[7];
  const orders = fx.orders.map((o) => {
    if (o.order.type === 'guard' && o.plot === 7) return { ...o, order: { ...o.order, z: o.order.z - 25000 } };
    if (o.order.type === 'raid') return { ...o, order: { type: 'move', x: sp[0], z: sp[1] } };
    return o;
  });
  const r = sameAsOne('guard-raid', orders, 200);
  assert.ok(r.largest >= 2, 'the raiders\' walk joins land 2 and land 7');
  // and the plain raid of the recording, joined by its order
  assert.ok(sameAsOne('guard-raid', fx.orders, 160).largest >= 2);
});

test('busy, with the limit of path searches a tick lifted on both sides and no ceiling, gives the one World\'s', () => {
  // the cause of busy's new reference (test/game/busy-regions.json): the limit of 16 searches a tick is a group's, and
  // an order that would pass the ceiling waits; lifted, the regions give the one World's unit by unit, as the study
  // measured (19,600 of 19,600 unit-ticks, blockchain/study/scale/regions/REPORT.md "3")
  const r = sameAsOne('busy', fixture('busy').orders, 300, { free: true, ceiling: 25 });
  assert.ok(r.largest >= 5 && r.compared > 19000, `the battle joins up to ${r.largest} lands; ${r.compared} unit-ticks compared`);
});

test('the first 200 ticks of 24 lands gathering, with the limit lifted on both sides, give the one World\'s', () => {
  // gather and long are compared with the game as one group (game-work.test.js, game-long.test.js): 72 gatherers ask
  // for a path at tick 1; by region, with that limit lifted, the same results unit by unit
  const s = situation('gather'), orders = s.orders(s.world, 0).map((o) => ({ tick: 0, plot: o.plot, units: o.units, order: eraOrder(o.order) }));
  const r = sameAsOne('gather', orders, 200, { free: true, work: true });
  assert.ok(r.compared >= 72 * 200);
});

test('an order that would pass the ceiling waits, and is taken at the start of the tick its group fits again', () => {
  // a ceiling of 2 lands: land 0 raids land 1, so land 2's raid on land 1 would join three
  const g = world('gather', numWith({ ceiling: 2 }), { work: true });
  const us = [...g.units().values()];
  const of = (p) => us.filter((u) => u.p === p && u.k === 'settler').map((u) => u.id);
  assert.equal(g.order(0, of(0), { type: 'raid', plotId: 1 }, ownerName(0)).result.waits, 0);
  const w = g.order(2, of(2), { type: 'raid', plotId: 1 }, ownerName(2));
  assert.equal(w.ending, 0, 'an order that waits is taken by the land: it is not refused');
  assert.deepEqual([w.result.ordered, w.result.waits], [of(2).length, of(2).length]);
  for (let t = 1; t <= 5; t++) {
    const r = g.tick(t);
    assert.equal(r.ending, 0);
    // (the raiders' searches join the regions their windows reach, as a fight's do: the ceiling bounds the orders)
    assert.ok(r.runs.every((x) => !(x.rs.includes(1) && x.rs.includes(2))), `tick ${t}: land 2 is not joined to land 1`);
    for (const id of of(2)) { const u = g.units().get(id); assert.equal(u.o.t, 'idle', `tick ${t}: ${id} waits`); assert.equal(u.wo.t, 'raid'); }
    assert.ok(r.runs.some((x) => x.rs.includes(0) && x.rs.includes(1)), `tick ${t}: land 0's raid joins it to land 1`);
  }
  // land 0 calls its raiders back before they leave home: its group parts, and land 2's raid is taken at the next tick
  assert.equal(g.order(0, of(0), { type: 'idle' }, ownerName(0)).ending, 0);
  const r = g.tick(6);
  assert.equal(r.ending, 0);
  for (const id of of(2)) { const u = g.units().get(id); assert.equal(u.o.t, 'raid', `${id} took the raid`); assert.equal(u.wo.t, undefined); }
  assert.ok(r.runs.some((x) => x.rs.includes(1) && x.rs.includes(2)), 'land 2\'s raid joins it to land 1');
});

test('a weapon equipped between two ticks joins, in the next tick, the regions its retaliation reaches', () => {
  // a settler of land 13 last hit by a unit of land 14 that stands 9.5 units away across the strip; given a crossbow
  // after tick 3, it shoots back at tick 4, as in the one World (equip writes its needs and its region's summary)
  const mk = (one) => world('craft', numWith({ one }), { work: true });
  const A = mk(false), B = mk(true);
  const u0 = [...A.units().values()].find((u) => u.p === 13 && u.k === 'settler'), x0 = [...A.units().values()].find((u) => u.p === 14 && u.k === 'settler');
  for (const g of [A, B]) {
    const U = g.read(`game/13/u/${u0.id}`), X = g.read(`game/14/u/${x0.id}`), k = g.read('game/13/k');
    U.x = 350000; U.z = 240000; U.ri = x0.id; U.rt = 40;
    X.x = 87000; X.z = 240000;
    k.s.crossbow = 1;
    g.state.apply([[`game/13/u/${u0.id}`, canon(U)], [`game/14/u/${x0.id}`, canon(X)], ['game/13/k', canon(k)]]);
  }
  let shots = 0;
  for (let t = 1; t <= 7; t++) {
    if (t === 4) for (const g of [A, B]) assert.equal(g.equip(13, u0.id, 'crossbow', ownerName(13)).ending, 0);
    if (t === 4) assert.ok(A.read('game/13/j').n.includes(14), 'region 13\'s summary names region 14 after equip');
    const ra = A.tick(t), rb = B.tick(t);
    assert.equal(ra.ending, 0);
    assert.equal(rb.ending, 0);
    assert.equal(ra.result.miss, 0, `tick ${t}: no read outside a group`);
    const ua = A.units(), ub = B.units();
    for (const [id, u] of ub) assert.equal(canon({ ...ua.get(id), nr: 0 }), canon({ ...u, nr: 0 }), `tick ${t}: unit ${id}`);
    assert.equal(A.shots().length, B.shots().length, `tick ${t}: the same shots`);
    shots += A.shots().length;
  }
  assert.ok(shots > 0, 'the settler shot back');
});

test('settlers sent across the World on a region\'s floor walk: a copied window the run cannot pay is cut to a frame', () => {
  // land 0's settlers to the far corner: the window of that search is held by no frame and its copy (384 rows) is more
  // than the World's group of 25 floors can pay; the search is cut to the frame nearest the goal, the unit walks
  const s = situation('guard-raid'), probe = new GameWorld({ game: GAME });
  const floor = Number(/may need (\d+)/.exec(probe.setup(setupOf(s.world, s.owners, 1, 1)).text)[1]);
  const g = new GameWorld({ game: GAME });
  assert.equal(g.setup(setupOf(s.world, s.owners, 1, floor)).ending, 0);
  const ids = [...g.units().values()].filter((u) => u.p === 0 && u.k === 'settler').map((u) => u.id);
  const at = new Map(ids.map((id) => [id, g.units().get(id)]));
  assert.equal(g.order(0, ids, { type: 'move', x: 1900000, z: 1900000 }, ownerName(0)).ending, 0);
  for (let t = 1; t <= 40; t++) { const r = g.tick(t); assert.equal(r.ending, 0); assert.equal(r.result.ok, 1, `tick ${t} ended`); }
  for (const id of ids) {
    const u = g.units().get(id), a = at.get(id), d = Math.hypot(u.x - a.x, u.z - a.z) / NUM.scale.pos;
    assert.ok(d >= 8, `${id} walked ${d.toFixed(1)} units towards the corner`);
  }
});

test('on one chain at 10 ticks a block the rule\'s one run gives the state of runs apart, searches across frames among them', () => {
  // the rule at 10 ticks a block on a region's share of the chain's default, its groups' shares and copies' memory fixed
  // numbers (chain.game shareOf, num.region.grid): beside the battle, six lands send their settlers across the World,
  // searches on copied windows and on windows cut to a frame; a region that stands at the same tick on both has the same
  // state (a region inside a tick on the chain is compared when it ended it)
  const fx = fixture('guard-raid'), s = situation('guard-raid');
  const C = new GameWorld({ game: GAME, mode: 'chain', share: 10000000 }), A2 = new GameWorld({ game: GAME });
  assert.equal(A2.setup(setupOf(s.world, s.owners, 1, 500000)).ending, 0);
  assert.equal(C.setup(setupOf(s.world, s.owners, 10, 500000)).ending, 0);
  const strip = (pairs) => pairs.filter(([k]) => !k.endsWith('/j')).map(([k, v]) => k + ' ' + (k.endsWith('/c') ? v.replace(/"wk":\d+/, '') : v)).join('\n');
  const both = (f) => { f(A2); f(C); };
  for (const o of fx.orders.filter((x) => x.tick === 0)) both((g) => g.order(o.plot, o.units, o.order, ownerName(o.plot)));
  for (const [p, x, z] of [[0, 1900000, 1900000], [4, 20000, 1900000], [20, 1900000, 20000], [24, 20000, 20000], [2, 960000, 1900000], [22, 960000, 20000]]) {
    both((g) => { const ids = [...g.units().values()].filter((u) => u.p === p && u.k === 'settler').map((u) => u.id); assert.equal(g.order(p, ids, { type: 'move', x, z }, ownerName(p)).ending, 0); });
  }
  let tA = 0, compared = 0, b = 0, most = 0;
  while (tA < 60) {
    b++;
    const rc = C.tick(b);
    assert.equal(rc.ending, 0, `block ${b}: ${rc.text}`);
    const tC = C.read('game/w').t;
    most = Math.max(most, rc.result.ok);
    while (tA < tC) {
      tA++;
      const ra = A2.tick(tA);
      assert.ok(ra.ending === 0 && ra.result.ok === 1 && ra.runs.every((x) => x.miss === 0), `tick ${tA} on the node`);
    }
    for (let q = 0; q < 25; q++) {
      const c = C.read(`game/${q}/c`);
      if (c.t > tC || c.ph !== 0) continue;
      assert.equal(strip(C.regionPairs(q)), strip(A2.regionPairs(q)), `block ${b}, tick ${tC}: region ${q} on the chain and on the node`);
      compared++;
    }
  }
  assert.ok(most >= 2 && compared >= 25 * b / 2, `the chain ran up to ${most} ticks a block; ${compared} regions compared in ${b} blocks`);
});

test('a group\'s run writes only its regions\' keys; on one chain the rule\'s one run gives the same state as runs apart', () => {
  const fx = fixture('guard-raid'), s = situation('guard-raid');
  // (a region's share of the chain's default: the rule begins a group only when its fuel left holds the group's share)
  const A = new GameWorld({ game: GAME }), C = new GameWorld({ game: GAME, mode: 'chain', share: 10000000 });
  assert.equal(A.setup(setupOf(s.world, s.owners, 1, RULES.share)).ending, 0);
  assert.equal(C.setup(setupOf(s.world, s.owners, 1, RULES.share)).ending, 0);
  for (let t = 0; t <= 120; t++) {
    if (t > 0) {
      const ra = A.tick(t), rc = C.tick(t);
      assert.equal(rc.ending, 0, `tick ${t}: ${rc.text}`);
      assert.ok(ra.runs.every((x) => x.ending === 0 && x.miss === 0));
      // every region's state and the World's progress the same (game/cfg names the rule's share only on one chain; a
      // region's wk, the fuel its last tick spent, is the same work counted in a run whose writes so far are more)
      const strip = (pairs) => pairs.map(([k, v]) => k + ' ' + (k.endsWith('/c') ? v.replace(/"wk":\d+/, '') : v)).join('\n');
      for (let q = 0; q < 25; q++) assert.equal(strip(C.regionPairs(q)), strip(A.regionPairs(q)), `tick ${t}: region ${q} on the chain and on the node`);
      assert.equal(canon(C.read('game/w')), canon(A.read('game/w')), `tick ${t}: the World's progress`);
      assert.deepEqual(rc.result.ev, ra.result.ev, `tick ${t}: the same events`);
    }
    for (const o of fx.orders.filter((x) => x.tick === t)) { A.order(o.plot, o.units, o.order, ownerName(o.plot)); C.order(o.plot, o.units, o.order, ownerName(o.plot)); }
  }
  // a group's writes: every key under one of its regions
  const g = world('guard-raid', NUM);
  for (const o of fx.orders.filter((x) => x.tick === 0)) g.order(o.plot, o.units, o.order, ownerName(o.plot));
  g.tick(1);
  const r = g.groupTick([2, 7], 2);
  assert.equal(r.ending, 0, r.text);
  assert.ok(r.writes.length > 0 && r.writes.every(([k]) => k.startsWith('game/2/') || k.startsWith('game/7/')), 'only regions 2 and 7');
  // frames: a region's frame begins a wild strip before its land
  assert.deepEqual(frameOf(NUM, 7), { x: 2 * NUM.world.step, z: NUM.world.step, w: NUM.world.plot + 2 * NUM.world.wild });
  assert.ok(LANDS.length === 24);
});
