// The situations the game is recorded on (blockchain/game/README.md, "The reference"), built in the real game
// (sim/), headless, and what the Era programs are given to start from. A tool and the tests import this file
// (it reads the game); nothing in blockchain/src does.
//
//   situation(name)          {world, owners, ticks, snap, orders(world, tick) -> [{tick, plot, units, order}]}
//   setupOf(world, owners, n)  the input of the Era setup entry: the world as integers of the scale (README.md)
//   record(name)             runs the game: {name, ticks, setup digest, orders given, snapshots, kills, destroyed}
//   SITUATIONS               the names
import { World } from '../../sim/world.js';
import { CONFIG, plotOrigin, CRATER_PLOT } from '../../sim/config.js';
import { NODES } from '../../sim/rules.js';
import { createHash } from 'node:crypto';
import { GAME_FUEL } from './chain-game.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const NUM = JSON.parse(fs.readFileSync(path.join(here, 'numbers.json'), 'utf8'));
const D = NUM.scale.pos, H = NUM.scale.hp;
const PS = CONFIG.PLOT_SIZE;
export const LANDS = Array.from({ length: CONFIG.GRID * CONFIG.GRID }, (_, i) => i).filter((i) => i !== CRATER_PLOT);
/** The participant of a land in the replays (the tests' chains give each land a key of its own instead). */
export const ownerName = (plot) => 'land' + plot;

// ---------------------------------------------------------------- the world as the Era setup takes it

/** The rule's share of fuel a run on the game's test chain (chain-game.js GAME_FUEL), the default of setupOf. */
export const GAME_SHARE = GAME_FUEL.ruleShare;
const fx = (v) => Math.round(v * D);
const nodeBlocks = (world, n) => world._nodeBlocks(n);
/**
 * The input of the setup entry (game.era): the numbers, the land owners (plot -> participant, "" for none), the
 * stockpiles, the blocking nodes [x, z, r], the parts [id, x, z, sx, sz, y, sy, rot in thousandths of a degree, hp,
 * max hp, gate] and stations [id, type, x, z, rot, hp] of each plot (world coordinates), the units [id, number,
 * kind, plot, x, z, hp, weapon tier], the tick, the ticks a run (a block) makes and the rule's share of fuel a run
 * (from it the cells of path search a run may expand, game.era setup).
 */
export function setupOf(world, owners, n = 1, share = GAME_SHARE) {
  const plots = [];
  for (const plot of world.plots) {
    if (!plot.parts.length && !plot.stations.length) continue;
    const o = plotOrigin(plot.id);
    plots.push({
      p: plot.id,
      pa: plot.parts.map((p) => [p.id, fx(o.x + p.x), fx(o.z + p.z), fx(p.sx), fx(p.sz), fx(p.y), fx(p.sy), Math.round(p.rot * 1000), Math.round(p.hp * H), Math.round(p.maxHp * H), !!p.gate]),
      st: plot.stations.map((s) => [s.id, s.type, fx(o.x + s.x), fx(o.z + s.z), Math.round((s.rot || 0) * 1000), Math.round(s.hp * H)]),
    });
  }
  const units = [...world.units.values()].map((u) => [u.id, Number(u.id.slice(1)), u.kind, u.plotId, fx(u.x), fx(u.z), Math.round(u.hp * H), u.weapon === 'crossbow' ? 2 : u.weapon === 'bow' ? 1 : 0]);
  units.sort((a, b) => a[1] - b[1]);
  return {
    n, num: NUM, share,
    nodes: [...world.nodes.values()].filter((nd) => nodeBlocks(world, nd)).map((nd) => [fx(nd.x), fx(nd.z), fx(NODES[nd.type].radius)]),
    owners: world.plots.map((p) => (p.ownerId ? owners[p.id] : '')),
    plots,
    sp: world.plots.map((p) => { const o = plotOrigin(p.id); return [fx(o.x + p.stockpile.x), fx(o.z + p.stockpile.z)]; }),
    tick: world.tickCount,
    units,
  };
}
// the share is the chain's, not the world's: left out, so the recorded digests stand
export const setupDigest = ({ share, ...setup }) => createHash('sha256').update(JSON.stringify({ ...setup, num: null })).digest('hex');

/**
 * The worst case of path work (MEASURE.md, game.test.js): on the gate situation's setup, the settlers of `lands`
 * ordered into plot 8's walled enclosure, whose gate lets only land 8's units in, again every `every` ticks:
 * [{tick, plot, units, order}] for measure-core.js's replay plan.
 */
export function unreachableOrders(setup, lands, ticks = 200, every = 30) {
  const o = plotOrigin(8);
  const order = { type: 'move', x: fx(o.x + 12), z: fx(o.z + 9) };
  const out = [];
  for (let t = 0; t < ticks; t += every) for (const p of lands) {
    const units = setup.units.filter((u) => u[3] === p && u[2] === 'settler').map((u) => u[0]);
    if (units.length) out.push({ tick: t, plot: p, units, order });
  }
  return out;
}

/** An order of the game as the Era order entry takes it: world coordinates in the scale. */
export function eraOrder(o) {
  if (o.type === 'move' || o.type === 'guard') return { type: o.type, x: fx(o.x), z: fx(o.z) };
  if (o.type === 'raid') return { type: o.type, plotId: o.plotId };
  if (o.type === 'attack') return { type: o.type, target: { ...o.target } };
  return { type: o.type };
}

// ---------------------------------------------------------------- building the situations

/** A world of 24 lands, each claimed by a player whose needs are full (needs are not part of this delivery). */
function world24(seed) {
  const world = new World({ seed });
  const players = new Map();
  for (const plot of LANDS) {
    const p = world.join('Land ' + plot, 'key-of-land-' + plot);
    players.set(p.plotId, p);
  }
  for (const u of world.units.values()) for (const k of Object.keys(u.needs)) u.needs[k] = 100;
  const owners = {};
  for (const plot of LANDS) owners[plot] = ownerName(plot);
  return { world, players, owners };
}
const local = (plot, x, z) => { const o = plotOrigin(plot); return { x: o.x + x, z: o.z + z }; };
const unitsOf = (world, plot) => [...world.units.values()].filter((u) => u.plotId === plot).map((u) => u.id);
/** Gives a land what a step of the situation needs (the economy is not part of this delivery). */
const give = (world, players, plot, stock) => Object.assign(players.get(plot).stock, stock);
/** Removes the nodes of a land under a rectangle (local), so parts can stand there. */
function clear(world, players, plot, x0, z0, x1, z1) {
  const o = plotOrigin(plot), pid = players.get(plot).id;
  for (const n of [...world.nodes.values()]) {
    if (n.plotId !== plot) continue;
    const lx = n.x - o.x, lz = n.z - o.z;
    if (lx > x0 - 1.2 && lx < x1 + 1.2 && lz > z0 - 1.2 && lz < z1 + 1.2) world.removeNode(pid, n.id);
  }
}
const wall = (x, z, sx, sz, extra = {}) => ({ shape: 'box', material: 'plank', x, y: 0, z, sx, sy: 2, sz, ...extra });
function recruit(world, players, plot, kind, at) { give(world, players, plot, { food: 100, plank: 20, rope: 10, iron: 10 }); return world.recruit(players.get(plot).id, kind, at).id; }
function equip(world, players, plot, id, weapon) { give(world, players, plot, { [weapon]: 1 }); world.equipUnit(players.get(plot).id, id, weapon); }
const fullNeeds = (world) => { for (const u of world.units.values()) for (const k of Object.keys(u.needs)) u.needs[k] = 100; };

/** Each situation: its world after setup, the ticks it runs, the ticks between snapshots, and its orders. */
const BUILD = {
  // 24 lands with their starting settlers walking across their land around trees and rocks, twice
  start() {
    const { world, players, owners } = world24(11);
    const corners = [[2.5, 2.5], [21.5, 21.5], [2.5, 21.5], [21.5, 2.5], [12, 2], [12, 22]];
    const orders = (w, t) => {
      if (t !== 0 && t !== 150) return [];
      const out = [];
      for (const plot of LANDS) {
        unitsOf(w, plot).forEach((id, i) => {
          const c = corners[(plot + i * 2 + (t ? 3 : 0)) % corners.length];
          const q = local(plot, c[0], c[1]);
          out.push({ tick: t, plot, units: [id], order: { type: 'move', x: q.x, z: q.z } });
        });
      }
      return out;
    };
    return { world, owners, ticks: 300, snap: 25, orders };
  },
  // a guard line of archers and a dog attacked by a raid of three from the land north of it
  'guard-raid'() {
    const { world, players, owners } = world24(12);
    const D0 = 7, R = 2;
    const def = unitsOf(world, D0), raid = unitsOf(world, R);
    def.forEach((id) => equip(world, players, D0, id, 'bow'));
    const dog = recruit(world, players, D0, 'animal', { x: 12, z: 6 });
    equip(world, players, R, raid[0], 'crossbow'); equip(world, players, R, raid[1], 'crossbow');
    fullNeeds(world);
    const orders = (w, t) => {
      if (t === 0) {
        return [
          ...def.map((id, i) => { const q = local(D0, 8 + 4 * i, 3); return { tick: t, plot: D0, units: [id], order: { type: 'guard', x: q.x, z: q.z } }; }),
          { tick: t, plot: R, units: raid, order: { type: 'raid', plotId: D0 } },
        ];
      }
      if (t === 120) return [{ tick: t, plot: D0, units: [dog], order: { type: 'idle' } }];
      return [];
    };
    return { world, owners, ticks: 400, snap: 20, orders };
  },
  // archers of the land east break a wall of the land west, whose ballista shoots them in its land and in the wild
  ballista() {
    const { world, players, owners } = world24(13);
    const A = 6, B = 7;
    clear(world, players, A, 14, 6, 24, 18);
    give(world, players, A, { plank: 200 });
    world.placeParts(players.get(A).id, [wall(22, 12, 0.3, 6), wall(19, 9, 6, 0.3)]);
    const ballista = recruit(world, players, A, 'ballista', { x: 17, z: 13 });
    const archers = unitsOf(world, B);
    equip(world, players, B, archers[0], 'bow'); equip(world, players, B, archers[1], 'bow'); equip(world, players, B, archers[2], 'crossbow');
    fullNeeds(world);
    const wallId = world.plots[A].parts[0].id;
    const into = local(A, 19, 13), wild = local(A, 27, 16);
    const orders = (w, t) => {
      if (t === 0) return [{ tick: t, plot: B, units: archers, order: { type: 'attack', target: { kind: 'part', id: wallId, plotId: A } } }];
      if (t === 120) return [
        { tick: t, plot: B, units: archers.slice(0, 2), order: { type: 'move', x: into.x, z: into.z } },
        { tick: t, plot: B, units: [archers[2]], order: { type: 'move', x: wild.x, z: wild.z } },
      ];
      if (t === 200) return [{ tick: t, plot: A, units: [ballista], order: { type: 'attack', target: { kind: 'unit', id: archers[2], plotId: B } } }];
      return [];
    };
    return { world, owners, ticks: 320, snap: 20, orders };
  },
  // an enclosure with a gate: the land's own settler walks the long way round and in, a neighbour's cannot
  gate() {
    const { world, players, owners } = world24(14);
    const A = 8, B = 9;
    clear(world, players, A, 5, 5, 19, 19);
    give(world, players, A, { plank: 400 });
    world.placeParts(players.get(A).id, [
      wall(12, 6, 12, 0.3), wall(6, 12, 0.3, 12), wall(18, 12, 0.3, 12),
      wall(8.5, 18, 5, 0.3), wall(15.5, 18, 5, 0.3), wall(12, 18, 2, 0.3, { gate: true }),
    ]);
    const a = unitsOf(world, A), b = unitsOf(world, B);
    const inside = local(A, 12, 9), beyond = local(A, 12, 22), out = local(A, 3, 3);
    const orders = (w, t) => {
      if (t === 0) return [
        { tick: t, plot: A, units: [a[0]], order: { type: 'move', x: inside.x, z: inside.z } },
        { tick: t, plot: B, units: [b[0]], order: { type: 'move', x: inside.x, z: inside.z } },
        { tick: t, plot: A, units: [a[1]], order: { type: 'move', x: out.x, z: out.z } },
      ];
      if (t === 260) return [{ tick: t, plot: A, units: [a[0]], order: { type: 'move', x: beyond.x, z: beyond.z } }];
      return [];
    };
    return { world, owners, ticks: 500, snap: 25, orders };
  },
  // settlers walking across their land are hunted by armed settlers of the land west of them, and die walking
  dying() {
    const { world, players, owners } = world24(15);
    const A = 17, B = 16;
    const prey = unitsOf(world, A), hunters = unitsOf(world, B);
    hunters.forEach((id, i) => equip(world, players, B, id, i === 2 ? 'bow' : 'crossbow'));
    fullNeeds(world);
    const orders = (w, t) => {
      if (t === 0) return [
        ...prey.map((id, i) => { const q = local(A, 2 + 9 * i, 21); return { tick: t, plot: A, units: [id], order: { type: 'move', x: q.x, z: q.z } }; }),
        ...hunters.map((id, i) => ({ tick: t, plot: B, units: [id], order: { type: 'attack', target: { kind: 'unit', id: prey[i], plotId: A } } })),
      ];
      return [];
    };
    return { world, owners, ticks: 300, snap: 20, orders };
  },
  // every land busy at once: walks, guards, raids of a neighbour, attacks on a neighbour's units
  busy() {
    const { world, players, owners } = world24(16);
    for (const plot of LANDS) {
      const us = unitsOf(world, plot);
      if (plot % 3 !== 2) equip(world, players, plot, us[0], plot % 2 ? 'bow' : 'crossbow');
    }
    fullNeeds(world);
    const east = (p) => (p % 5 < 4 && LANDS.includes(p + 1) ? p + 1 : p - 1);
    const orders = (w, t) => {
      if (t !== 0 && t !== 140) return [];
      const out = [];
      for (const plot of LANDS) {
        const us = unitsOf(w, plot);
        if (!us.length) continue;
        const kind = (plot + (t ? 1 : 0)) % 4;
        if (kind === 0) out.push({ tick: t, plot, units: us, order: { type: 'raid', plotId: east(plot) } });
        else if (kind === 1) { const q = local(plot, 12, 2 + (plot % 3) * 9); out.push({ tick: t, plot, units: us, order: { type: 'guard', x: q.x, z: q.z } }); }
        else if (kind === 2) {
          const foes = unitsOf(w, east(plot));
          if (foes.length) out.push({ tick: t, plot, units: [us[0]], order: { type: 'attack', target: { kind: 'unit', id: foes[0], plotId: east(plot) } } });
          us.slice(1).forEach((id, i) => { const q = local(plot, 3 + i * 17, 20); out.push({ tick: t, plot, units: [id], order: { type: 'move', x: q.x, z: q.z } }); });
        } else us.forEach((id, i) => { const q = local(plot, 21 - i * 8, 3 + i * 8); out.push({ tick: t, plot, units: [id], order: { type: 'move', x: q.x, z: q.z } }); });
      }
      return out;
    };
    return { world, owners, ticks: 300, snap: 25, orders };
  },
};
export const SITUATIONS = Object.keys(BUILD);

/**
 * The measurement's crowds (MEASURE.md): the world of `start` with `perLand` settlers on every land, the starting
 * three and more placed on a grid of the land at the free spot nearest each point (the game's own walk grid). The game
 * holds at most 12 units a land (UNITS.MAX_PER_LAND): a crowd of 30 is for the measurement only, never replayed.
 */
export function crowd(perLand) {
  const { world, owners } = world24(11);
  for (const plot of LANDS) {
    const have = unitsOf(world, plot).length, o = plotOrigin(plot);
    for (let i = have; i < perLand; i++) {
      const f = world.nav.nearestFree(o.x + 2 + (i % 8) * 2.8, o.z + 2 + Math.floor(i / 8) * 2.8, plot);
      const u = world._makeUnit('settler', plot, Math.round(f.x * 100) / 100, Math.round(f.z * 100) / 100, 'Crowd ' + i);
      world.units.set(u.id, u);
    }
  }
  return { world, owners };
}
export function situation(name) {
  if (!BUILD[name]) throw new Error('no situation ' + name);
  return BUILD[name]();
}

// ---------------------------------------------------------------- recording

const r4 = (v) => Math.round(v * D);
/** A unit at a snapshot: [id, x, z, hp, state, order type, the unit that hit it last] (x, z, hp in the scale). */
const unitSnap = (u) => [u.id, r4(u.x), r4(u.z), Math.round(u.hp * H), u.state, u.order.type, u._retId];

/** Runs the situation in the game: what the replays compare with. */
export function record(name) {
  const s = situation(name);
  const { world } = s;
  const setup = setupOf(world, s.owners, 1);
  const given = [], snaps = [], kills = [], destroyed = [];
  let tick = 0;
  world.on('event', (e) => { if (e.kind === 'kill') kills.push([tick, e.unitId, e.byPlotId]); });
  const partsOf = () => new Map(world.plots.map((p) => [p.id, new Set([...p.parts.map((x) => x.id), ...p.stations.map((x) => x.id)])]));
  let before = partsOf();
  for (tick = 0; tick <= s.ticks; tick++) {
    if (tick > 0) {
      world.tick(1);
      const now = partsOf();
      for (const [p, ids] of before) for (const id of ids) if (!now.get(p).has(id)) destroyed.push([tick, p, id]);
      before = now;
      for (const u of world.units.values()) if (u._care) throw new Error(`record ${name}: unit ${u.id} looks after a need at tick ${tick} (needs are not part of this delivery)`);
    }
    if (tick % s.snap === 0) snaps.push({ tick, units: [...world.units.values()].map(unitSnap) });
    if (tick === s.ticks) break;
    for (const o of s.orders(world, tick)) {
      let r;
      try { r = world.orderUnits(world.plots[o.plot].ownerId, o.units, o.order); } catch (e) { r = { error: e.message }; }
      given.push({ ...o, order: eraOrder(o.order), ordered: r.error ? 0 : r.ordered });
    }
  }
  return { name, ticks: s.ticks, setup: setupDigest(setup), orders: given, snaps, kills, destroyed };
}
