// Delivery 7, first part (blockchain/CONTRACT.md; blockchain/game/README.md): movement and combat of today's game as
// Era programs, since delivery chain-game-regions run by region (every land a region of its own, joined while they
// meet). The numbers they read are the game's; their integer maths stays within the stated error of the game's
// floats; replayed on the recorded situations they give the game's results (fixtures in test/game/, recorded by
// blockchain/game/record.mjs from the real game; busy against its regions' reference, test/game/busy-regions.json); three
// nodes agree on every block of a recorded battle; a unit obeys only its own land; a tick of the 24-land start stays under
// a fuel bound. The measurement is a tool, not a test (npm run chain:measure; blockchain/game/MEASURE.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dhypot } from '../../sim/dmath.js';
import { cosSinDeg } from '../../sim/world-geom.js';
import { UNITS, WEAPONS, STATIONS, RAID } from '../../sim/rules.js';
import { CONFIG, WORLD_SIZE, plotOrigin } from '../../sim/config.js';
import { gameNumbers, privateNumbers, countDown } from '../game/numbers.mjs';
import { situation, setupOf, record, SITUATIONS, LANDS, ownerName } from '../game/situations.mjs';
import { fixtureText, fixtureFile } from '../game/record.mjs';
import { REGIONED, regionsFile } from '../game/record-regions.mjs';
import { GameWorld, doubleOf } from '../game/load.js';
import { GameChain, GAME_FUEL } from '../game/chain-game.js';
import { ed25519, hash } from '../src/crypto.js';
import { makeGenesis, genesisShape, chainParams, CHAIN } from '../src/chain.js';
import { RULES } from '../src/limits.js';
import { canon } from '../src/canon.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const GAME = fs.readFileSync(path.join(here, '..', 'game', 'game.era'), 'utf8');
const MOVE = fs.readFileSync(path.join(here, '..', 'game', 'move.era'), 'utf8');
const NUM = JSON.parse(fs.readFileSync(path.join(here, '..', 'game', 'numbers.json'), 'utf8'));
const fixture = (name) => JSON.parse(fs.readFileSync(fixtureFile(name), 'utf8'));
const D = NUM.scale.pos;

/** The stated errors (README.md, "The scale"): a unit's position against the game's, at any snapshot. */
export const POSITION_ERROR = 100; // 0.01 of a world unit, in the scale (measured at most 0.0043)
export const HP_ERROR = 1; // 1/1000 of a health point (the game's floats of healing)
/**
 * The fuel bounds of a tick of the 24-land start (every group's run of the tick summed). Measured with the Era search
 * (delivery chain-game-move): median 45,945, worst 1,983,243; with the box's search (chain-box-paths): median 54,997,
 * worst 169,999; since the needs (chain-game-work): 137,790 and 241,536; since Era version 4 (chain-era-v4): 148,914
 * and 264,333 (bounds 173,000 and 373,000). Since the World is run by region (chain-game-regions: 24 runs a tick, each
 * reading its region's numbers, frame, units one key each, and writing back its units and summary; start against its
 * regions' reference, the 72 searches of tick 1 at once): median 458,040, worst 872,192 (456,936 and 870,760 before
 * the fixes of its review: a copied window's price, a group's fixed share), the bounds restated with the margins of
 * before (about 1.16 and 1.41 times what they bound).
 */
export const START_TICK_FUEL = 531000;
export const START_WORST_FUEL = 1228000;
/**
 * The region's share each recorded situation is replayed on: the chain's default (RULES.share, 500,000), but for
 * guard-raid, whose raiders' searches cross a land's edge on windows no frame holds: a copied window of a pair's run
 * is paid from its 2 shares, and from tick 60 one needs more than 2 x 700,000 gives (MEASURE.md "By region": below
 * 800,000 the search is cut to a frame and 36 of 1,468 unit-snaps differ).
 */
export const REPLAY_SHARE = Object.freeze({ 'guard-raid': 800000 });

/** Every group's run of a block ended ok, within its count and its share; no read left its group. */
export function ranWithin(r, where) {
  assert.equal(r.ending, 0, `${where}: ${r.text} (line ${r.line})`);
  for (const x of r.runs) assert.ok(x.ending === 0 && x.fuel <= x.f && x.f <= x.share, `${where}: a run of ${x.rs} ended ${x.ending} ${x.text || ''}: ${x.fuel} fuel, counted ${x.f}, share ${x.share}`);
  assert.equal(r.result.miss, 0, `${where}: a run read outside its group`);
}

test('the numbers the programs read are generated from the game, and equal its own', () => {
  assert.deepEqual(gameNumbers(), NUM, 'numbers.json is what blockchain/game/numbers.mjs makes from sim/ now');
  const P = privateNumbers();
  for (const k of ['settler', 'animal', 'ballista']) {
    assert.equal(NUM.units[k].hp, UNITS[k].hp * NUM.scale.hp);
    assert.equal(NUM.units[k].step * CONFIG.TICK_HZ, UNITS[k].speed * D);
    assert.equal(NUM.units[k].r, UNITS[k].radius * D);
    assert.equal(NUM.units[k].carry, UNITS[k].carry);
  }
  WEAPONS.forEach((w, i) => {
    assert.equal(NUM.atk[i].dmg, w.damage * NUM.scale.hp);
    assert.equal(NUM.atk[i].rng, w.range * D);
    assert.equal(NUM.atk[i].spd * CONFIG.TICK_HZ, w.speed * D);
    assert.equal(NUM.atk[i].cd, countDown(w.cooldownS));
  });
  assert.equal(NUM.atk[4].dmg, UNITS.ballista.attack.damage * NUM.scale.hp);
  assert.equal(NUM.atk[3].cd, countDown(UNITS.animal.attack.cooldownS));
  // the ticks are the game's own float sequence: a cooldown of 1.0 s lasts 11 ticks of 0.1 s, not 10
  assert.equal(NUM.atk[1].cd, 11);
  assert.equal(NUM.world.size, WORLD_SIZE * D);
  assert.equal(NUM.nav.cell, CONFIG.NAV_CELL * D);
  assert.equal(NUM.near.reach, RAID.REACH * D);
  assert.equal(NUM.aggro, UNITS.AGGRO * D);
  assert.equal(NUM.nav.perTick, P.pathsPerTick);
  for (const [t, s] of Object.entries(STATIONS)) assert.equal(NUM.stations[t].hp, s.hp * NUM.scale.hp);
  // the radii of the joining hold the game's: a guard's watch, the longest reach, a node's replacement
  assert.ok(NUM.region.guard > UNITS.AGGRO * D && NUM.region.reach > NUM.ballistaExtra + UNITS.ballista.radius * D && NUM.region.node > NUM.repl);
  // the Era text holds no number of the game: every one comes from game/num
  for (const n of [3500, 60000, 110000, 120000, 80000, 15000, 13000, 7500, 40000, 240000, 480000]) assert.ok(!new RegExp('\\b' + n + '\\b').test(GAME), `game.era does not write ${n}`);
});

test('the integer maths against the game\'s floats (dmath.js), within the stated error', () => {
  const g = new GameWorld({ game: GAME });
  // floor of the square root: exact (inputs up to the square of the world's diagonal)
  const ns = [];
  for (let i = 0; i < 2000; i++) ns.push(i);
  let x = 12345;
  for (let i = 0; i < 3000; i++) { x = (x * 1103515245 + 12345) % 2147483648; ns.push((x * 3469) % 7372800000000); }
  for (const k of [1, 2, 3, 99, 100, 101, 9999, 10000, 2715290]) ns.push(k * k - 1, k * k, k * k + 1);
  const r = g.view('math', { op: 'isqrt', args: ns });
  assert.equal(r.ending, 0, r.text);
  const exact = (n) => { let s = Math.floor(Math.sqrt(n)); while (s * s > n) s--; while ((s + 1) * (s + 1) <= n) s++; return s; };
  r.result.forEach((v, i) => assert.equal(v, exact(ns[i]), 'isqrt ' + ns[i]));
  // a distance: below the game's dhypot by less than one unit of the scale (1/10,000)
  let worstD = 0;
  for (let i = 0; i < ns.length; i += 7) {
    const dx = (ns[i] % 1920000) - 960000, dz = (ns[(i + 3) % ns.length] % 1920000) - 960000;
    const era = exact(dx * dx + dz * dz), game = dhypot(dx / D, dz / D) * D;
    worstD = Math.max(worstD, game - era);
    assert.ok(game - era >= -1e-6 && game - era < 1, `distance ${dx}, ${dz}`);
  }
  // cos and sin of a part's rotation (thousandths of a degree), against cosSinDeg: within 3e-8, exact at 90 degrees
  const md = [];
  for (let a = -720000; a <= 720000; a += 997) md.push(a);
  for (const a of [0, 90000, 180000, 270000, 360000, -90000, 44999, 45000, 45001, 89999, 1, 359999, 12345]) md.push(a);
  const s = g.view('math', { op: 'sincos', args: md });
  assert.equal(s.ending, 0, s.text);
  let worst = 0;
  s.result.forEach(([c, sn], i) => {
    const e = cosSinDeg(md[i] / 1000);
    worst = Math.max(worst, Math.abs(c / 1e8 - e.c), Math.abs(sn / 1e8 - e.s));
    if (md[i] % 90000 === 0) assert.deepEqual([c / 1e8, sn / 1e8], [e.c, e.s], 'exact at ' + md[i]);
  });
  assert.ok(worst < 3e-8, 'cos and sin within 3e-8, worst ' + worst);
  // the division that rounds to the nearest (half away from zero), as Math.round of the quotient does for positives
  const ds = [[7, 2], [-7, 2], [5, 3], [-5, 3], [1, 2], [-1, 2], [0, 5], [123456789, 1000], [-123456789, 1000]];
  const q = g.view('math', { op: 'rdiv', args: ds });
  assert.deepEqual(q.result, ds.map(([a, b]) => Math.sign(a) * Math.round(Math.abs(a) / b)));
});

/** Replays a fixture's orders on the Era programs: the snapshots compared, the fuel of each tick. `exact`: a reference
 * recorded from the programs themselves (busy-regions.json), compared to the unit of the scale. */
export function replay(name, { n = 1, fx = fixture(name), exact = false, num = NUM, share = undefined } = {}) {
  const s = situation(name);
  const g = new GameWorld({ game: GAME });
  const su = g.setup({ ...setupOf(s.world, s.owners, n, share), num });
  assert.equal(su.ending, 0, su.text);
  const byTick = new Map();
  for (const o of fx.orders) { if (!byTick.has(o.tick)) byTick.set(o.tick, []); byTick.get(o.tick).push(o); }
  const out = { fuel: [], kills: [], destroyed: [], worst: 0, states: new Set(), mismatches: [], groups: 0, waits: 0 };
  for (let t = 0; t <= fx.ticks; t++) {
    if (t > 0) {
      const r = g.tick(t);
      ranWithin(r, `${name} tick ${t}`);
      assert.equal(r.result.ok, n, `${name} tick ${t}: every tick of the run ended`);
      out.fuel.push(r.fuel);
      out.groups = Math.max(out.groups, ...r.runs.map((x) => x.rs.length));
      for (const e of r.result.ev) (e[0] === 'kill' ? out.kills : out.destroyed).push([t, e[1], e[2]]);
    }
    const snap = fx.snaps.find((x) => x.tick === t);
    if (snap) {
      const us = g.units();
      // (since delivery chain-game-work a unit's health is the game's double, [m, k]: here in thousandths, as recorded)
      const alive = [...us.values()].filter((u) => u.hp[0] > 0).map((u) => u.id).sort();
      assert.deepEqual(alive, snap.units.map((u) => u[0]).sort(), `${name} tick ${t}: the same units alive`);
      for (const [id, x, z, hp, state, order, ret] of snap.units) {
        const u = us.get(id);
        const d = Math.hypot(u.x - x, u.z - z);
        out.worst = Math.max(out.worst, d);
        assert.ok(d <= (exact ? 0 : POSITION_ERROR), `${name} tick ${t}: ${id} at ${u.x}, ${u.z}, the reference ${x}, ${z}`);
        const uhp = Math.round(doubleOf(u.hp) * NUM.scale.hp);
        assert.ok(Math.abs(uhp - hp) <= HP_ERROR, `${name} tick ${t}: ${id} health ${uhp}, the reference ${hp}`);
        assert.equal(u.o.t, order, `${name} tick ${t}: ${id} order`);
        assert.equal(u.ri, ret, `${name} tick ${t}: ${id} was last hit by the same unit`);
        // the one difference of state: a raider bringing goods home is "hauling" in the game; goods are not in this part
        if (u.s !== state) { assert.equal(`${state}/${u.s}`, 'hauling/walking', `${name} tick ${t}: ${id} state`); out.mismatches.push([t, id]); }
        out.states.add(state);
      }
    }
    for (const o of byTick.get(t) || []) {
      const r = g.order(o.plot, o.units, o.order, ownerName(o.plot));
      if (o.ordered === 0) assert.equal(r.ending, 1, `${name} order at ${t}: refused, as the game refused it`);
      else {
        assert.equal(r.ending, 0, `${name} order at ${t}: ${r.text}`);
        assert.equal(r.result.ordered, o.ordered, `${name} order at ${t}: as many units took it`);
        out.waits += r.result.waits;
      }
    }
  }
  assert.deepEqual(out.kills, fx.kills, `${name}: the same units killed at the same ticks by the same lands`);
  assert.deepEqual(out.destroyed, fx.destroyed, `${name}: the same parts and stations destroyed at the same ticks`);
  return { ...out, g };
}

test('the recorded fixtures are what the game gives now', () => {
  for (const name of SITUATIONS) assert.equal(fixtureText(record(name)), fs.readFileSync(fixtureFile(name), 'utf8'), name + ': record it again (blockchain/game/record.mjs) only when the game changed on purpose');
});

for (const name of SITUATIONS) {
  test(`the game's ${name} replayed on the Era programs by region gives the game's results`, () => {
    // busy and start (72 units asking for a path in one tick): the limit of path searches a tick is a group's since
    // chain-game-regions (game-regions.test.js shows that, with it lifted on both sides, the regions give the one World's
    // results); they are compared with their regions' references, exactly
    // on a region's share of the chain's default, or the one stated for the situation (REPLAY_SHARE)
    const regioned = REGIONED.includes(name), share = REPLAY_SHARE[name] || RULES.share;
    const r = regioned ? replay(name, { fx: JSON.parse(fs.readFileSync(regionsFile(name), 'utf8')), exact: true, share }) : replay(name, { share });
    assert.equal(r.g.read('game/cfg').sh, share);
    if (name === 'start') {
      const f = [...r.fuel].sort((a, b) => a - b);
      assert.ok(f[f.length >> 1] <= START_TICK_FUEL, `a tick of the 24-land start: median ${f[f.length >> 1]} fuel, bound ${START_TICK_FUEL}`);
      assert.ok(f[f.length - 1] <= START_WORST_FUEL, `the worst tick of the 24-land start: ${f[f.length - 1]} fuel, bound ${START_WORST_FUEL}`);
      assert.ok(r.states.has('walking') && r.states.has('blocked'), 'the settlers walk and meet what blocks the way');
    }
    if (name === 'guard-raid') assert.ok(r.states.has('guarding') && r.states.has('raiding') && r.states.has('fighting') && r.groups >= 2, 'the raid joins two lands');
    if (name === 'ballista') assert.equal(r.destroyed.length, 1, 'the wall falls to the archers\' shots');
    if (name === 'busy') assert.ok(r.groups >= 2, 'busy joins lands');
    assert.equal(r.mismatches.length, 0);
  });
}

const differing = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; };
/** The game's own grid (sim/nav.js), coded the same way. */
function gameGrid(world) {
  const nav = world.nav, out = new Uint8Array(nav.n * nav.n);
  for (let i = 0; i < out.length; i++) {
    if (nav.solid[i]) out[i] = 1;
    else if (nav.gate[i]) for (const [k, by] of nav.gateBy) if (by[i]) out[i] = 2 + Number(k);
  }
  return out;
}

test('the walk grid the regions make is the game\'s, cell for cell, at setup and after a wall falls', () => {
  for (const name of SITUATIONS) {
    const s = situation(name), g = new GameWorld({ game: GAME });
    g.setup(setupOf(s.world, s.owners, 1));
    assert.equal(differing(g.grid(), gameGrid(s.world)), 0, name + ': every one of the 147,456 cells');
  }
  // the ballista situation run side by side to tick 120: the wall fell at tick 98 in both, its cells free again, in the
  // frame of its region and in the copies its neighbours' frames hold of its strips
  const s = situation('ballista'), fx = fixture('ballista'), g = new GameWorld({ game: GAME });
  g.setup(setupOf(s.world, s.owners, 1));
  // every cell of every region's frame (its own and its copies of its neighbours' half strips) against the World's grid
  const N = NUM.nav.cells, C = NUM.nav.cell, T = NUM.nav.tile, FC = (NUM.world.plot + 2 * NUM.world.wild) / C, FT = FC / T;
  const frames = (world) => {
    let bad = 0;
    for (let r = 0; r < 25; r++) {
      const ox = (r % 5) * NUM.world.step / C, oz = Math.floor(r / 5) * NUM.world.step / C, tiles = new Map(g.under(`game/${r}/n/`));
      for (let fz = 0; fz < FC; fz++) for (let fx = 0; fx < FC; fx++) {
        const cx = ox + fx, cz = oz + fz;
        if (cx >= N || cz >= N) continue;
        const t = tiles.get(`game/${r}/n/${fz * FT + Math.floor(fx / T)}`), i = fx % T;
        if ((t ? Math.floor(t[Math.floor(i / NUM.nav.per)] / 32 ** (i % NUM.nav.per)) % 32 : 0) !== world[cz * N + cx]) bad++;
      }
    }
    return bad;
  };
  assert.equal(frames(gameGrid(s.world)), 0, 'every frame holds the game\'s cells at setup');
  for (let t = 0; t < 120; t++) {
    for (const o of s.orders(s.world, t)) s.world.orderUnits(s.world.plots[o.plot].ownerId, o.units, o.order);
    for (const o of fx.orders.filter((x) => x.tick === t)) g.order(o.plot, o.units, o.order, ownerName(o.plot));
    s.world.tick(1);
    g.tick(t + 1);
  }
  const before = gameGrid(situation('ballista').world), after = gameGrid(s.world);
  assert.ok(differing(before, after) > 0, 'the wall\'s cells changed in the game');
  assert.equal(differing(g.grid(), after), 0, 'and in the programs, the same cells');
  assert.equal(frames(after), 0, 'and every frame that copies the wall\'s cells changed them in the same tick');
});

test('a unit obeys only its own land', () => {
  const s = situation('guard-raid');
  const g = new GameWorld({ game: GAME });
  g.setup(setupOf(s.world, s.owners, 1));
  const of7 = [...g.units().values()].filter((u) => u.p === 7).map((u) => u.id);
  const move = { type: 'move', x: 1000000, z: 600000 };
  const other = g.order(7, of7, move, ownerName(2));
  assert.equal(other.ending, 1, 'another land\'s participant ordering land 7');
  assert.equal(other.reason, 214);
  assert.match(other.text, /obeys only its own land/);
  const stolen = g.order(2, of7, move, ownerName(2));
  assert.equal(stolen.ending, 1, 'land 2 ordering land 7\'s units as its own');
  assert.match(stolen.text, /not one of your units/);
  const own = g.order(7, of7, move, ownerName(7));
  assert.equal(own.ending, 0);
  assert.equal(own.result.ordered, of7.length);
  const tick = g.order(7, of7, move, 'chain');
  assert.equal(tick.ending, 1, 'the chain itself gives no order');
  const notChain = g.view('main', { height: 1 });
  assert.equal(notChain.ending, 1, 'only the chain runs the tick');
  const setupAgain = g.setup(setupOf(s.world, s.owners, 1));
  assert.match(setupAgain.text, /set up already/);
});

/** A point inside plot 8's walled enclosure in the gate situation: no other land's unit can reach it. */
const enclosed = () => { const o = plotOrigin(8); return { x: Math.round((o.x + 12) * D), z: Math.round((o.z + 9) * D) }; };

/**
 * The share of a region's run in the recorded worlds with walls (ballista, gate): since delivery chain-game-regions a
 * region's share (a group of k regions is given k), here as before the share the walled worlds needed whole.
 */
export const WORK_SHARE = 1000000;

test('no order of any land makes a run of the tick end out of fuel: path work is bounded by the share', () => {
  for (const [n, share, runs] of [[1, GAME_FUEL.ruleShare, 12], [10, 2400000, 4], [1, WORK_SHARE, 30]]) {
    const s = situation('gate'), g = new GameWorld({ game: GAME });
    assert.equal(g.setup(setupOf(s.world, s.owners, n, share)).ending, 0);
    assert.equal(g.read('game/cfg').sh, share, 'a region\'s share; a group\'s run spends on paths at most pathPart of 100 of its k shares');
    const us = [...g.units().values()];
    // every land but 8 sends its settlers where they cannot go; land 8's walk to the far corner of the world (an order
    // whose regions would pass the ceiling waits)
    for (const p of LANDS) {
      const ids = us.filter((u) => u.p === p && u.k === 'settler').map((u) => u.id);
      if (ids.length) assert.equal(g.order(p, ids, { type: 'move', ...(p === 8 ? { x: 1, z: 1 } : enclosed()) }, ownerName(p)).ending, 0);
    }
    let searched = 0;
    for (let b = 1; b <= runs; b++) {
      const r = g.tick(b);
      ranWithin(r, `n ${n}, share ${share}, run ${b}`);
      searched += r.result.pn;
    }
    assert.equal(g.progress()[0], runs * n, 'the world went on');
    assert.ok(searched >= runs / 2, `n ${n}, share ${share}: the units kept searching (${searched} searches in ${runs} runs)`);
  }
  // the stated bounds (numbers.mjs ERA) bound the fuel of the costliest searches: unreachable, long, and cut, the
  // window's tiles from the other regions' frames copied in
  const s = situation('gate'), g = new GameWorld({ game: GAME });
  g.setup(setupOf(s.world, s.owners, 1));
  const base = g.route({ fx: 100000, fz: 100000, tx: 100000, tz: 100000, p: 0 }).fuel;
  let worst = 0;
  for (const u of [...g.units().values()].filter((x) => x.k === 'settler' && x.p !== 8 && x.n % 4 === 0)) {
    for (const to of [enclosed(), { x: 1919999 - u.x, z: 1919999 - u.z }]) {
      const r = g.route({ fx: u.x, fz: u.z, tx: to.x, tz: to.z, p: u.p });
      assert.equal(r.ending, 0, r.text);
      assert.ok(r.fuel - base <= r.result.work, `a search of ${r.result.exp} cells: ${r.fuel - base} fuel, counted ${r.result.work}`);
      worst = Math.max(worst, r.result.exp);
    }
  }
  assert.equal(g.digest(), (() => { const h = new GameWorld({ game: GAME }); h.setup(setupOf(s.world, s.owners, 1)); return h.digest(); })(), 'a route changes nothing: its copied tiles are deleted again');
  // since the box searches (Era version 3) the costliest search is far below the 1,000,000 fuel the Era search took:
  // the costliest are those that expand the most cells a search may, nav.cap (the game counts the one it stops at)
  assert.ok(worst > NUM.nav.cap, `the costliest searches were among them (${worst} cells expanded at most)`);
});

const after = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };

test('the whole run is bounded, not its paths only: long orders in the battles never stop the world', () => {
  // the recorded battles replayed with their orders; from tick 90 (the ballista's shots and the wall's fall), and
  // again every 30 ticks, every land orders its other settlers to a far corner of the world: searches that fill the
  // path work, beside the battle's movement, combat, shots and walk grid made again (an order whose regions would pass
  // the ceiling waits). A region's run on the chain's default share a tick a block (ballista on WORK_SHARE) and on
  // 2,400,000 at 10 ticks a block; and on one chain (the rule's one run, 'chain') at 10 ticks a block on the least share
  // setup lets it have, which cannot hold the block's work: its ticks go on across runs, some runs ending inside a tick
  const far = [{ x: 1900000, z: 20000 }, { x: 20000, z: 1900000 }, { x: 960000, z: 960000 }];
  const cases = [['ballista', 1, WORK_SHARE], ['busy', 1, RULES.share], ['guard-raid', 1, RULES.share], ['ballista', 10, 2400000], ['busy', 10, 2400000], ['guard-raid', 10, 2400000], ['guard-raid', 10, 0]];
  for (const [name, n, share0] of cases) {
    const fx = fixture(name), s = situation(name);
    let share = share0, mode = 'regions', rule = RULES.share;
    if (share === 0) {
      mode = 'chain';
      share = RULES.share;
      const probe = new GameWorld({ game: GAME, mode, share: 1 });
      rule = Number(/may need (\d+)/.exec(probe.setup(setupOf(s.world, s.owners, n, share)).text)[1]);
    }
    const g = new GameWorld({ game: GAME, mode, share: rule });
    const su = g.setup(setupOf(s.world, s.owners, n, share));
    assert.equal(su.ending, 0, `${name}, share ${share}: ${su.text}`);
    const given = new Set(fx.orders.flatMap((o) => o.units));
    const runs = Math.ceil(200 / n), t0 = g.progress()[0];
    let at = g.progress(), split = 0, searched = 0, inside = 0;
    for (let b = 1; b <= runs; b++) {
      const r = g.tick(b), where = `${name}, n ${n}, share ${share}, ${mode}, run ${b}`;
      if (mode === 'regions') ranWithin(r, where);
      else { assert.equal(r.ending, 0, `${where}: ${r.text} (line ${r.line})`); assert.ok(r.fuel <= rule && r.result.miss === 0, where); }
      // every run carries the tick on: a unit's or a shot's tick at least, or the paths of a new tick
      const now = g.progress();
      assert.ok(after(now, at), `${where}: the tick went on (${at} then ${now})`);
      at = now;
      if (now[1] !== 0 || now[2] !== 0) inside++;
      if (r.result.ok < n) split++;
      searched += r.result.pn;
      for (const o of fx.orders.filter((x) => Math.ceil(x.tick / n) === b)) g.order(o.plot, o.units, o.order, ownerName(o.plot));
      if (b * n >= 90 && (b * n - 90) % 30 < n) {
        const by = new Map();
        for (const u of g.units().values()) if (u.k === 'settler' && u.hp[0] > 0 && !given.has(u.id)) { if (!by.has(u.p)) by.set(u.p, []); by.get(u.p).push(u.id); }
        let i = 0;
        for (const [p, ids] of by) assert.equal(g.order(p, ids, { type: 'move', ...far[(i++ + b) % 3] }, ownerName(p)).ending, 0);
      }
    }
    const ticks = g.progress()[0] - t0;
    assert.ok(searched > 0, `${name}, share ${share}: the units searched`);
    if (mode === 'regions') assert.ok(ticks >= 0.9 * runs * n, `${name}, n ${n}, share ${share}: ${ticks} ticks in ${runs} runs (${split} runs ended fewer than ${n})`);
    // on the least rule's share: a whole tick of every region fits it, so every run ends at least one (ticks >= runs)
    else assert.ok(split > 0 && inside > 0 && ticks >= runs, `${name}, rule's share ${rule}: ticks go on across runs (${ticks} ticks in ${runs} runs, ${split} ended fewer than ${n}, ${inside} inside a tick)`);
  }
});

test('a share below what one run of a region may need is refused at setup, with what a run may need', () => {
  const s = situation('ballista'), g = new GameWorld({ game: GAME });
  const r = g.setup(setupOf(s.world, s.owners, 1, 50000));
  assert.equal(r.ending, 1);
  assert.match(r.text, /cannot hold a tick of this world: one run may need \d+/);
  assert.equal(g.read('game/ready'), null, 'the World is not ready');
  const c = new GameWorld({ game: GAME, mode: 'chain', share: 1000000 });
  assert.match(c.setup(setupOf(s.world, s.owners, 1, RULES.share)).text, /the rule's share cannot hold a run of every region: it may need \d+/, 'on one chain, the rule\'s share below every region\'s floor');
  for (const name of SITUATIONS) {
    const t = situation(name), h = new GameWorld({ game: GAME });
    assert.equal(h.setup(setupOf(t.world, t.owners, 1, RULES.share)).ending, 0, `${name} on the chain's default share`);
  }
});

test('three nodes agree on every block of the recorded battle, run at every block as a rule of all', async () => {
  const name = 'guard-raid', fx = fixture(name), s = situation(name);
  const keys = new Map();
  for (const p of LANDS) keys.set(p, await ed25519.signer(hash('erafaber game land ' + p)));
  const owners = {};
  for (const p of LANDS) owners[p] = keys.get(p).pub;
  // (on the region's share the battle gives the game's results on: the rule begins a group only when its fuel left holds
  // the group's whole share, so a block of the chain's rule share holds a tick of every region on it)
  const setup = setupOf(s.world, owners, 1, REPLAY_SHARE[name]);
  const c = await GameChain.create({ crypto: ed25519, game: GAME, setup, people: [keys.get(7), keys.get(2)] });
  const [b1, b2] = await c.start();
  assert.ok(b1.agree && b2.agree);
  assert.ok(b1.receipts.every((r) => r.ending === 0), 'the setup: the World, its 25 regions, the seal');
  const byTick = new Map();
  for (const o of fx.orders) { if (!byTick.has(o.tick)) byTick.set(o.tick, []); byTick.get(o.tick).push(o); }
  for (const o of byTick.get(0)) await c.order(keys.get(o.plot), o.plot, o.units, o.order);
  // an order of land 2's key to land 7's units, refused by the program in its receipt
  await c.order(keys.get(2), 7, [fx.orders[0].units[0]], { type: 'idle' });
  const b3 = await c.block();
  assert.ok(b3.agree);
  assert.deepEqual(b3.receipts.slice(0, -1).map((r) => r.ending), [0, 0, 0, 0, 0], 'the ballot and the orders of tick 0');
  assert.deepEqual([b3.receipts.at(-1).ending, b3.receipts.at(-1).reason], [1, 214], 'a unit obeys only its own land, on the chain');
  assert.equal(b3.rules.length, 0, 'the rule is not in force yet');
  for (let t = 1; t <= fx.ticks; t++) {
    for (const o of byTick.get(t) || []) await c.order(keys.get(o.plot), o.plot, o.units, o.order);
    const b = await c.block();
    assert.ok(b.agree, `block ${b.height}: the three nodes agree`);
    assert.equal(b.rules.length, 1);
    assert.equal(b.rules[0].ending, 0, `block ${b.height}: the tick ran`);
    assert.ok(b.rules[0].fuel <= GAME_FUEL.ruleShare);
  }
  const rd = c.reader();
  assert.equal(rd.progress()[0], fx.ticks);
  const alive = [...rd.units().keys()];
  assert.deepEqual(alive.sort(), fx.snaps.at(-1).units.map((u) => u[0]).sort(), 'the units alive at the end are the game\'s');
  for (const k of fx.kills) assert.ok(!alive.includes(k[1]));
});

test('the fuel of a block and of its rules are parameters of a genesis; the defaults are the chain\'s constants', () => {
  const pub = 'a'.repeat(64);
  const plain = makeGenesis('x', pub, [], { chain: 2, day: 5, charter: 'c' });
  assert.deepEqual(Object.keys(plain).sort(), ['author', 'blockFuel', 'chain', 'charter', 'day', 'era', 'name', 'seeds'], 'a genesis that names no fuel keeps the text of every genesis made before');
  assert.equal(chainParams(plain).orderFuel, CHAIN.blockFuel - RULES.fuel);
  assert.equal(chainParams(plain).share, RULES.share);
  const game = makeGenesis('x', pub, [], { chain: 2, day: 5, charter: 'c', ...GAME_FUEL });
  assert.equal(genesisShape(game), '');
  assert.equal(chainParams(game).share, GAME_FUEL.ruleShare);
  assert.equal(chainParams(game).orderFuel, GAME_FUEL.blockFuel - GAME_FUEL.ruleFuel);
  const bad = [
    { ruleShare: 10000001, ruleFuel: 90000000, blockFuel: 200000000 }, // a share above a run's budget
    { ruleShare: 1000000, ruleFuel: 7000000, blockFuel: 30000000 }, // no room for 8 shares
    { ruleShare: 1000000, ruleFuel: 20000000, blockFuel: 20000000 }, // no room for the orders
    { blockFuel: 19999999 }, // below the chain's block
  ];
  for (const b of bad) assert.throws(() => makeGenesis('x', pub, [], { chain: 2, day: 5, charter: 'c', ...b }), canon(b));
  assert.throws(() => makeGenesis('x', pub, [], { ...GAME_FUEL }), /version 2 only/);
  assert.notEqual(genesisShape({ ...plain, ruleFuel: RULES.fuel, ruleShare: RULES.share }), '', 'the defaults are never written');
});

test('movement as an event: ordered, arriving at its block, asked where it is', () => {
  const s = situation('start');
  const g = new GameWorld({ game: GAME, move: MOVE });
  const setup = setupOf(s.world, s.owners, 1);
  assert.equal(g.setup(setup).ending, 0);
  assert.equal(g.moveSetup({ n: 1, tick: 0 }).ending, 0);
  // move.era keeps a unit in its land's region's frame, as the game's state does
  const u = [...g.units().values()].find((x) => x.p === 0);
  const sp = setup.sp[0];
  const to = { x: sp[0] + 80000, z: sp[1] - 70000 };
  const o = g.moveOrder({ plot: 0, units: [u.id], ...to }, ownerName(0));
  assert.equal(o.ending, 0, o.text);
  const me = g.read('move/u/0').find((x) => x.id === u.id);
  assert.ok(me.ta > 0 && me.pts.length >= 2);
  const half = Math.floor(me.ta / 2);
  for (let h = 1; h <= half; h++) { const r = g.moveTick(h); assert.equal(r.ending, 0); assert.ok(r.fuel < 400, `a block with no arrival costs little (${r.fuel})`); }
  const w = g.view('where', { plot: 0, id: u.id }, 'move');
  assert.ok(Math.hypot(w.result[0] - me.x, w.result[1] - me.z) > 0, 'half way, it has left');
  for (let h = half + 1; h <= me.ta; h++) g.moveTick(h);
  const end = g.read('move/u/0').find((x) => x.id === u.id);
  assert.deepEqual([end.x, end.z, end.pts.length], [me.pts.at(-2), me.pts.at(-1), 0], 'arrived at the end of its path at its tick');
  assert.deepEqual([end.x, end.z], [to.x, to.z], 'at the point ordered (region 0\'s frame is the world\'s)');
  assert.equal(g.moveOrder({ plot: 0, units: [u.id], ...to }, ownerName(1)).ending, 1, 'a unit obeys only its own land');
});
