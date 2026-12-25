// The situations the game is recorded on (blockchain/game/README.md, "The reference"), built in the real game
// (sim/), headless, and what the Era programs are given to start from. A tool and the tests import this file
// (it reads the game); nothing in blockchain/src does.
//
//   situation(name)          {world, owners, ticks, snap, orders(world, tick) -> [{tick, plot, units, order}], work?}
//   setupOf(world, owners, n, share, {work, build})  the input of the Era setup entry: the world as integers of the scale
//   record(name)             runs the game: {name, ticks, setup digest, orders given, snapshots, kills, destroyed}
//   SITUATIONS               the first part's six (movement and combat), recorded into fixtures
//   WORK_SITUATIONS          the second part's six (work and needs), recorded when the tests run (record.mjs)
import { World } from '../../sim/world.js';
import { CONFIG, plotOrigin, CRATER_PLOT } from '../../sim/config.js';
import { NODES } from '../../sim/rules.js';
import { partBox } from '../../sim/world-geom.js';
import { createHash } from 'node:crypto';
import { GAME_FUEL } from './chain-game.js';
import { toD, countDown } from './numbers.mjs';
import { regionOf } from './load.js';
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
const NEED = ['hunger', 'thirst', 'energy'];
/**
 * The input of the setup entry (game.era): the numbers, the land owners (plot -> participant, "" for none), the
 * stockpiles, the blocking nodes [x, z, r], the parts [id, x, z, sx, sz, y, sy, rot in thousandths of a degree, hp,
 * max hp, gate] and stations [id, type, x, z, rot, hp] of each plot (world coordinates), the units [id, number,
 * kind, plot, x, z, hp, weapon tier], the tick, the ticks a run (a block) makes and the rule's share of fuel a run
 * (from it the cells of path search a run may expand, game.era setup). With `work` (the second part's situations)
 * also every node [id, number, type, x, z, amount, max, plot (-1 none), the tick it grows again (0 none)], each
 * plot's stock, and each unit's health and needs as the game's doubles ([m, k], numbers.mjs toD) and what it
 * carries; without it (the first part's six, whose digests stand) no stock and no node is given, health is the
 * thousandths above and needs are full. With `build` (the lands' own, row 11a) each part has besides its shape, material, colour and what it rests on (0 the
 * ground, else 1 + the place of a part of its plot by which a way leads down), a planted node 1 (a sapling or a stump) or 2 (grown), and `signs` the texts, {id: text}.
 */
export function setupOf(world, owners, n = 1, share = GAME_SHARE, { work = false, build = false } = {}) {
  const plots = [];
  for (const plot of world.plots) {
    if (!plot.parts.length && !plot.stations.length) continue;
    const o = plotOrigin(plot.id), on = build ? restingOn(world, plot.parts) : [];
    plots.push({
      p: plot.id,
      pa: plot.parts.map((p, i) => [p.id, fx(o.x + p.x), fx(o.z + p.z), fx(p.sx), fx(p.sz), fx(p.y), fx(p.sy), Math.round(p.rot * 1000), Math.round(p.hp * H), Math.round(p.maxHp * H), !!p.gate, ...(build ? [p.shape, p.material, p.color || '', on[i]] : [])]),
      st: plot.stations.map((s) => [s.id, s.type, fx(o.x + s.x), fx(o.z + s.z), Math.round((s.rot || 0) * 1000), Math.round(s.hp * H)]),
    });
  }
  const units = [...world.units.values()].map((u) => {
    const row = [u.id, Number(u.id.slice(1)), u.kind, u.plotId, fx(u.x), fx(u.z), Math.round(u.hp * H), u.weapon === 'crossbow' ? 2 : u.weapon === 'bow' ? 1 : 0];
    if (work) {
      if (u._care || u._careHold > 0 || Object.keys(u._careCd).length || u._phase || u._harvestT) throw new Error('setupOf: a unit is set up fresh (no care, timer, phase or harvest under way)');
      row.push(toD(u.hp), NEED.filter((k) => k in u.needs).map((k) => toD(u.needs[k])), { ...u.carry });
    }
    return row;
  });
  units.sort((a, b) => a[1] - b[1]);
  const out = {
    n, num: NUM, share,
    nodes: [...world.nodes.values()].filter((nd) => nodeBlocks(world, nd)).map((nd) => [fx(nd.x), fx(nd.z), fx(NODES[nd.type].radius)]),
    owners: world.plots.map((p) => (p.ownerId ? owners[p.id] : '')),
    plots,
    sp: world.plots.map((p) => { const o = plotOrigin(p.id); return [fx(o.x + p.stockpile.x), fx(o.z + p.stockpile.z)]; }),
    tick: world.tickCount,
    units,
  };
  if (work) {
    for (const nd of world.nodes.values()) if (nd.planted && !build) throw new Error('setupOf: planted nodes are building, a later part');
    out.rs = [...world.nodes.values()].map((nd) => {
      const left = world.regrow.get(nd.id);
      return [nd.id, Number(nd.id.slice(1)), nd.type, fx(nd.x), fx(nd.z), nd.amount, nd.max, nd.plotId === null ? -1 : nd.plotId, left === undefined ? 0 : world.tickCount + countDown(left), ...(build && nd.planted ? [nd.amount > 0 ? 2 : 1] : [])];
    });
    out.stock = world.plots.map((p) => { const pl = p.ownerId ? world.players.get(p.ownerId) : null; return pl ? { ...pl.stock } : {}; });
  }
  if (build) out.signs = Object.fromEntries(world.plots.flatMap((p) => p.stations.filter((s) => s.type === 'sign').map((s) => [s.id, s.text])));
  return out;
}
/** What each part rests on, as the game finds what stands (sim/world.js _unsupported): 0 the ground, else 1 + the place of the part that was found to hold it. */
function restingOn(world, parts) {
  const boxes = parts.map((p) => partBox(p)), on = parts.map((p) => (p.y <= 0.05 ? 0 : -1)), queue = on.flatMap((v, i) => (v === 0 ? [i] : []));
  for (let k = 0; k < queue.length; k++) { const j = queue[k]; for (let i = 0; i < parts.length; i++) if (on[i] < 0 && world._restsOn(parts[i], boxes[i], parts[j], boxes[j])) { on[i] = j + 1; queue.push(i); } }
  if (on.includes(-1)) throw new Error('setupOf: a part hangs in the air');
  return on;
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

/** The plot whose land, or chain.wild when nobody holds it, keeps a node: that of its ground, or in the wild the nearest. */
export const keeperOf = (node) => regionOf(NUM, fx(node.x), fx(node.z));
/** An order of the game as the Era order entry takes it: world coordinates in the scale. With the game's `world` an order to gather names the plot that keeps the node, as an AI must when it is not its own. */
export function eraOrder(o, world = null) {
  if (o.type === 'gather' && world && world.nodes.has(o.nodeId)) return { type: o.type, nodeId: o.nodeId, plotId: keeperOf(world.nodes.get(o.nodeId)) };
  if (o.type === 'move' || o.type === 'guard') return { type: o.type, x: fx(o.x), z: fx(o.z) };
  if (o.type === 'raid') return { type: o.type, plotId: o.plotId };
  if (o.type === 'attack') return { type: o.type, target: { ...o.target } };
  if (o.type === 'gather') return { type: o.type, nodeId: o.nodeId };
  return { type: o.type };
}

// ---------------------------------------------------------------- building the situations

/** A world of 24 lands, each claimed by a player; `full`: needs at 100 (the first part's six: needs were out of it). */
function world24(seed, { full = true, online = false } = {}) {
  const world = new World({ seed });
  const players = new Map();
  for (const plot of LANDS) {
    const p = world.join('Land ' + plot, 'key-of-land-' + plot);
    players.set(p.plotId, p);
    // a land whose owner is away enters truce after a minute: the long situations keep every owner online
    if (online) world.setOnline(p.id, true);
  }
  if (full) for (const u of world.units.values()) for (const k of Object.keys(u.needs)) u.needs[k] = 100;
  const owners = {};
  for (const plot of LANDS) owners[plot] = ownerName(plot);
  return { world, players, owners };
}
const local = (plot, x, z) => { const o = plotOrigin(plot); return { x: o.x + x, z: o.z + z }; };
const unitsOf = (world, plot) => [...world.units.values()].filter((u) => u.plotId === plot).map((u) => u.id);
/** Gives a land what a step of the situation needs (the economy is not part of this delivery). */
const give = (world, players, plot, stock) => Object.assign(players.get(plot).stock, stock);
/** Removes the nodes of a land under a rectangle (local), so parts can stand there (`keepWater`: ponds stay). */
function clear(world, players, plot, x0, z0, x1, z1, keepWater = false) {
  const o = plotOrigin(plot), pid = players.get(plot).id;
  for (const n of [...world.nodes.values()]) {
    if (n.plotId !== plot || (keepWater && NODES[n.type].water)) continue;
    const lx = n.x - o.x, lz = n.z - o.z;
    if (lx > x0 - 1.2 && lx < x1 + 1.2 && lz > z0 - 1.2 && lz < z1 + 1.2) world.removeNode(pid, n.id);
  }
}
const wall = (x, z, sx, sz, extra = {}) => ({ shape: 'box', material: 'plank', x, y: 0, z, sx, sy: 2, sz, ...extra });
function recruit(world, players, plot, kind, at) { give(world, players, plot, { food: 100, plank: 20, rope: 10, iron: 10 }); return world.recruit(players.get(plot).id, kind, at).id; }
function equip(world, players, plot, id, weapon) { give(world, players, plot, { [weapon]: 1 }); world.equipUnit(players.get(plot).id, id, weapon); }
const fullNeeds = (world) => { for (const u of world.units.values()) for (const k of Object.keys(u.needs)) u.needs[k] = 100; };
/** The node of `type` on a land nearest its stockpile with goods left (null: none). */
function nearestOf(world, plot, type, skip = 0) {
  const sp = world._stockpileWorld(plot);
  const list = [...world.nodes.values()].filter((n) => n.plotId === plot && n.type === type && n.amount > 0);
  list.sort((a, b) => (Math.hypot(a.x - sp.x, a.z - sp.z) - Math.hypot(b.x - sp.x, b.z - sp.z)) || (Number(a.id.slice(1)) - Number(b.id.slice(1))));
  return list[Math.min(skip, list.length - 1)] || null;
}
const gatherAt = (tick, plot, id, node) => ({ tick, plot, units: [id], order: { type: 'gather', nodeId: node.id } });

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

// ---------------------------------------------------------------- the second part: work and needs
const TYPES = ['tree', 'rock', 'bush'];
/** Every land's settlers to the nearest tree, rock and bush (one each) of their land. */
function gatherAll(w, t, kinds = TYPES, shift = 0) {
  const out = [];
  for (const plot of LANDS) {
    unitsOf(w, plot).forEach((id, i) => {
      const u = w.units.get(id);
      if (u.kind !== 'settler' || u.order.type !== 'idle') return;
      const n = nearestOf(w, plot, kinds[(i + shift) % kinds.length], (plot + shift) % 2);
      if (n) out.push(gatherAt(t, plot, id, n));
    });
  }
  return out;
}
const WORK = {
  // 24 lands gathering wood, stone and food and hauling it home: one settler a tree, one a rock, one a bush
  gather() {
    const { world, owners } = world24(21, { full: false, online: true });
    const orders = (w, t) => (t === 0 || t === 450 ? gatherAll(w, t, TYPES, t ? 1 : 0) : []);
    return { world, owners, ticks: 900, snap: 50, orders, work: true };
  },
  // a land with a workbench, a kiln and a furnace crafting a chain of recipes, its tools speeding its gathering,
  // a bow crafted and equipped; crafts refused for a missing station, missing goods and a full stockpile
  craft() {
    const { world, players, owners } = world24(22, { full: false, online: true });
    const A = 13, B = 14, pid = players.get(A).id;
    clear(world, players, A, 2, 15, 23, 23, true);
    give(world, players, A, { wood: 100, stone: 60, clay: 20, brick: 30, plank: 20, fiber: 10, rope: 2 });
    world.buildStation(pid, { type: 'workbench', x: 5, z: 19 });
    world.buildStation(pid, { type: 'kiln', x: 10, z: 19 });
    world.buildStation(pid, { type: 'furnace', x: 15, z: 19 });
    const stock = players.get(A).stock;
    for (const k of Object.keys(stock)) delete stock[k];
    Object.assign(stock, { wood: 40, stone: 12, fiber: 20, clay: 6, sand: 4, iron_ore: 12, gold: 1, food: 30 });
    // the land east: a stockpile nearly full, so a craft that adds goods is refused for storage
    Object.assign(players.get(B).stock, { wood: 122, stone: 50, fiber: 10, food: 8 });
    const [s0, s1, s2] = unitsOf(world, A);
    const C = (tick, plot, recipe, times = 1) => ({ tick, plot, craft: { recipe, times } });
    const orders = (w, t) => {
      const out = [];
      if (t === 0) {
        const rock = nearestOf(w, A, 'rock'), tree = nearestOf(w, A, 'tree');
        out.push(gatherAt(t, A, s1, rock), gatherAt(t, A, s2, tree), C(t, A, 'plank', 2), C(t, A, 'glass'));
      }
      if (t === 20) out.push(C(t, A, 'stone_tools'), C(t, A, 'rope', 5), C(t, B, 'plank'), C(t, B, 'charcoal'), C(t, B, 'stone_tools'));
      if (t === 40) out.push(C(t, A, 'charcoal', 4), C(t, A, 'bow'));
      if (t === 60) out.push(C(t, A, 'brick', 2), C(t, A, 'iron', 4), C(t, A, 'coin'));
      if (t === 80) out.push(C(t, A, 'glass'), C(t, A, 'iron_tools'), C(t, A, 'crossbow'), C(t, A, 'plank', 1000));
      if (t === 100) out.push({ tick: t, plot: A, equip: { unit: s0, weapon: 'bow' } }, { tick: t, plot: B, equip: { unit: unitsOf(w, B)[0], weapon: 'bow' } });
      if (t === 120) out.push({ tick: t, plot: A, equip: { unit: s0, weapon: null } }, C(t, A, 'bow'), { tick: t, plot: A, equip: { unit: s0, weapon: 'bow' } });
      if (t === 300) out.push(...gatherAll(w, t, ['rock', 'tree', 'reeds']).filter((o) => o.plot === A));
      return out;
    };
    return { world, owners, ticks: 600, snap: 25, orders, work: true };
  },
  // a land left without food: its settlers weaken (slower, slower work) and die of hunger; a land whose settlers eat
  // and drink at its pond; one that sleeps on the ground and one in a bed; one that collapses away from home
  hunger() {
    const { world, players, owners } = world24(23, { full: false, online: true });
    const A = 6, B = 7, C = 8, E = 9;
    const set = (plot, i, needs, hp) => { const u = world.units.get(unitsOf(world, plot)[i]); Object.assign(u.needs, needs); if (hp !== undefined) u.hp = hp; return u.id; };
    players.get(A).stock.food = 0;
    const starving = [set(A, 0, { hunger: 3 }, 20), set(A, 1, { hunger: 1, thirst: 40 }, 12), set(A, 2, { hunger: 6 }, 35)];
    set(B, 0, { hunger: 30 }); set(B, 1, { thirst: 33 }); set(B, 2, { hunger: 36, thirst: 36, energy: 22 });
    give(world, players, C, { plank: 20, fiber: 20 });
    clear(world, players, C, 14, 14, 22, 22, true);
    world.buildStation(players.get(C).id, { type: 'bed', x: 17, z: 17 });
    set(C, 0, { energy: 19 }); set(C, 1, { energy: 15 });
    const tired = set(E, 0, { energy: 1.2 });
    const orders = (w, t) => {
      if (t === 0) {
        // one of the starving gathers far, slower and slower; the two others wait at home
        const far = nearestOf(w, A, 'rock', 2);
        return [gatherAt(t, A, starving[0], far), gatherAt(t, B, unitsOf(w, B)[1], nearestOf(w, B, 'tree'))];
      }
      if (t === 3) { const q = local(E, -4, 12); return [{ tick: t, plot: E, units: [tired], order: { type: 'move', x: q.x, z: q.z } }]; }
      if (t === 200) { const q = local(E, 3, 3); return [{ tick: t, plot: E, units: [unitsOf(w, E)[1]], order: { type: 'move', x: q.x, z: q.z } }]; }
      return [];
    };
    return { world, owners, ticks: 1100, snap: 25, orders, work: true };
  },
  // gathering interrupted by a raid: a land gathers; its east neighbour's settlers raid its stockpile and carry the
  // goods home, and one of them, armed, hunts a gatherer, whose load is dropped where it dies
  'raid-work'() {
    const { world, players, owners } = world24(24, { full: false, online: true });
    const A = 13, B = 14;
    const [h0, h1, h2] = unitsOf(world, B);
    equip(world, players, B, h0, 'crossbow');
    const [g0, g1, g2] = unitsOf(world, A);
    equip(world, players, A, g2, 'bow');
    const orders = (w, t) => {
      if (t === 0) return [gatherAt(t, A, g0, nearestOf(w, A, 'tree')), gatherAt(t, A, g1, nearestOf(w, A, 'bush')), gatherAt(t, A, g2, nearestOf(w, A, 'rock'))];
      if (t === 120) return [{ tick: t, plot: B, units: [h1, h2], order: { type: 'raid', plotId: A } }, { tick: t, plot: B, units: [h0], order: { type: 'attack', target: { kind: 'unit', id: g0, plotId: A } } }];
      if (t === 400) return [{ tick: t, plot: B, units: [h1], order: { type: 'raid', plotId: A } }];
      return [];
    };
    return { world, owners, ticks: 700, snap: 25, orders, work: true };
  },
  // a land's crates and well destroyed by its neighbour while it gathers, drinks and crafts: its storage falls with
  // its crates (deliveries and a craft that adds goods then stop at the smaller storage) and its thirsty settlers
  // drink elsewhere once the well is gone
  ruin() {
    const { world, players, owners } = world24(26, { full: false, online: true });
    const A = 13, B = 14, pid = players.get(A).id;
    clear(world, players, A, 6, 13, 18, 18, true);
    give(world, players, A, { plank: 30, stone: 30, rope: 4, wood: 10 });
    const c0 = world.buildStation(pid, { type: 'crate', x: 8, z: 15 }).id;
    const c1 = world.buildStation(pid, { type: 'crate', x: 16, z: 15 }).id;
    const well = world.buildStation(pid, { type: 'well', x: 12, z: 16 }).id;
    world.buildStation(pid, { type: 'workbench', x: 12, z: 18 });
    const stock = players.get(A).stock;
    for (const k of Object.keys(stock)) delete stock[k];
    // 2 crates: room for 690; after both are gone, 190, and the stock passes it with the first loads delivered
    Object.assign(stock, { wood: 80, stone: 50, fiber: 20, food: 30, plank: 5 });
    const [g0, g1, g2] = unitsOf(world, A);
    Object.assign(world.units.get(g0).needs, { thirst: 37 });
    Object.assign(world.units.get(g1).needs, { thirst: 52 });
    Object.assign(world.units.get(g2).needs, { thirst: 46 });
    const hs = unitsOf(world, B);
    for (const h of hs) equip(world, players, B, h, 'crossbow');
    const at = (t, units, id) => ({ tick: t, plot: B, units, order: { type: 'attack', target: { kind: 'station', id, plotId: A } } });
    const orders = (w, t) => {
      // g2 stays at home, by the well, until it is thirsty after the well is gone
      if (t === 0) return [gatherAt(t, A, g0, nearestOf(w, A, 'tree')), gatherAt(t, A, g1, nearestOf(w, A, 'rock'))];
      if (t === 10) return [at(t, [hs[0]], c0), at(t, [hs[1], hs[2]], well)];
      if (t === 200) return [at(t, hs, c1), { tick: t, plot: A, craft: { recipe: 'plank', times: 5 } }];
      if (t === 400) return [{ tick: t, plot: A, craft: { recipe: 'plank', times: 5 } }, { tick: t, plot: A, craft: { recipe: 'stone_tools', times: 1 } }];
      return [];
    };
    return { world, owners, ticks: 700, snap: 25, orders, work: true };
  },
  // 24 lands all working at once for a long run: gathering wood, stone, food and fiber, eating, drinking, sleeping,
  // crafting stone tools now and then; the idle ordered back to work every 200 ticks
  long() {
    const { world, owners } = world24(25, { full: false, online: true });
    const kinds = ['tree', 'rock', 'bush', 'reeds'];
    const orders = (w, t) => {
      const out = t % 200 === 0 ? gatherAll(w, t, kinds, t / 200) : [];
      if (t % 800 === 400) for (const plot of LANDS) out.push({ tick: t, plot, craft: { recipe: 'stone_tools', times: 1 } });
      return out;
    };
    return { world, owners, ticks: 3000, snap: 250, orders, work: true };
  },
};
export const WORK_SITUATIONS = Object.keys(WORK);

// ---------------------------------------------------------------- row 9e: gathering abroad and on the ground of nobody
/** The nodes of `type` with goods left that `fits` lets by, nearest (x, z) of plot's frame first. */
function nodesBy(world, plot, x, z, type, fits) {
  const at = local(plot, x, z), far = (n) => Math.hypot(n.x - at.x, n.z - at.z);
  const list = [...world.nodes.values()].filter((n) => n.type === type && n.amount > 0 && fits(n)).sort((a, b) => far(a) - far(b) || Number(a.id.slice(1)) - Number(b.id.slice(1)));
  if (!list.length) throw new Error('no such node: ' + type);
  return list;
}
/** Leaves `amount` items in node n and none in the others of its kind on the same ground, for longer than a situation. */
function lone(world, n, amount) {
  for (const m of world.nodes.values()) if (m.type === n.type && m.plotId === n.plotId && m.id !== n.id) { m.amount = 0; world.regrow.set(m.id, 5000); }
  n.amount = amount;
  return n;
}
/** Few lands of the 24 held, so that most ground is nobody's: `lands` are those the Era programs are given an owner for; in the game the others only stand still. */
const GROUND = {
  // two settlers at another land's trees, a third at a rock of its own
  abroad() {
    const { world, owners } = world24(31, { online: true }), A = 8, B = 7, [a, b, c] = unitsOf(world, A);
    const [n1, n2] = nodesBy(world, B, 24, 12, 'tree', (n) => n.plotId === B);
    return { world, owners, lands: [A, B], ticks: 700, orders: (w, t) => (t === 0 ? [gatherAt(t, A, a, n1), gatherAt(t, A, b, n2), gatherAt(t, A, c, nearestOf(w, A, 'rock'))] : []) };
  },
  // in the crater, at gold and crystal, with iron tools; another land's settler at iron there with stone tools
  crater() {
    const { world, players, owners } = world24(32, { online: true }), A = 7, B = 13, [a, b] = unitsOf(world, A), [c] = unitsOf(world, B);
    give(world, players, A, { iron_tools: 1 }); give(world, players, B, { stone_tools: 1 });
    const inIt = (n) => n.plotId === CRATER_PLOT;
    const gold = nodesBy(world, A, 12, 24, 'gold_vein', inIt)[0], gem = nodesBy(world, A, 12, 24, 'crystal_node', inIt)[0], ore = nodesBy(world, B, 0, 12, 'iron_vein', inIt)[0];
    return { world, owners, lands: [A, B], ticks: 1100, orders: (w, t) => (t === 0 ? [gatherAt(t, A, a, gold), gatherAt(t, A, b, gem), gatherAt(t, B, c, ore)] : []) };
  },
  // in the wild between two lands, kept by the other; in the wild beside a plot nobody holds; and in the wild a land keeps itself
  wilds() {
    const { world, owners } = world24(33, { online: true }), A = 8, B = 7, NOBODY = 3, [a, b, c] = unitsOf(world, A);
    const wild = (keeper) => (n) => n.plotId === null && keeperOf(n) === keeper;
    const n1 = nodesBy(world, A, 0, 12, 'tree', wild(B))[0], n2 = nodesBy(world, A, 12, 0, 'tree', wild(NOBODY))[0], n3 = nodesBy(world, A, 12, 12, 'tree', wild(A))[0];
    return { world, owners, lands: [A, B], ticks: 700, orders: (w, t) => (t === 0 ? [gatherAt(t, A, a, n1), gatherAt(t, A, b, n2), gatherAt(t, A, c, n3)] : []) };
  },
  // two lands at the last five items of one node of the crater, and two at those of a tree of a third land's; no other of the kind has any left there
  last() {
    const { world, owners } = world24(34, { online: true }), A = 7, B = 13, C = 8;
    const n1 = lone(world, nodesBy(world, 12, 12, 6, 'gold_vein', (n) => n.plotId === CRATER_PLOT)[0], 5), n2 = lone(world, nodesBy(world, C, 12, 24, 'tree', (n) => n.plotId === C)[0], 5);
    for (const p of [A, B]) world.players.get(world.plots[p].ownerId).stock.iron_tools = 1;
    return { world, owners, lands: [A, B, C], ticks: 600, orders: (w, t) => (t === 0 ? [A, B].flatMap((p) => [gatherAt(t, p, unitsOf(w, p)[0], n1), gatherAt(t, p, unitsOf(w, p)[1], n2)]) : []) };
  },
  // the only bush with food left on a plot nobody holds: its gatherer brings home what there is, comes back, and waits by it until it grows again
  bush() {
    const { world, owners } = world24(35, { online: true }), A = 7, [a] = unitsOf(world, A);
    const n = lone(world, nodesBy(world, A, 0, 12, 'bush', (x) => x.plotId === 6)[0], 6);
    return { world, owners, lands: [A], ticks: 1500, orders: (w, t) => (t === 0 ? [gatherAt(t, A, a, n)] : []) };
  },
  // two gatherers on another's ground: an armed settler of that land strikes one, which has dug and holds its load, until it dies
  struck() {
    const { world, players, owners } = world24(36, { online: true }), A = 8, B = 7, [a, b] = unitsOf(world, A), [h] = unitsOf(world, B);
    equip(world, players, B, h, 'crossbow');
    const [n1, n2] = nodesBy(world, B, 24, 12, 'tree', (n) => n.plotId === B);
    return { world, owners, lands: [A, B], ticks: 700, orders: (w, t) => (t === 0 ? [gatherAt(t, A, a, n1), gatherAt(t, A, b, n2), gatherAt(t, B, h, nearestOf(w, B, 'rock'))] : t === 170 ? [{ tick: t, plot: B, units: [h], order: { type: 'attack', target: { kind: 'unit', id: a, plotId: A } } }] : []) };
  },
  // a truce begins on the ground where one settler digs, while another digs in the wild that land keeps
  truce() {
    const { world, owners } = world24(37, { online: true }), A = 8, B = 7, [a, b] = unitsOf(world, A);
    const n1 = nodesBy(world, B, 24, 12, 'tree', (n) => n.plotId === B)[0], n2 = nodesBy(world, A, 0, 12, 'tree', (n) => n.plotId === null && keeperOf(n) === B)[0];
    return { world, owners, lands: [A, B], ticks: 700, truce: { plot: B, from: 150 }, orders: (w, t) => (t === 0 ? [gatherAt(t, A, a, n1), gatherAt(t, A, b, n2)] : []) };
  },
};
export const GROUND_SITUATIONS = Object.keys(GROUND);
export const groundSituation = (name) => GROUND[name]();

/**
 * The measurement's crowds (MEASURE.md): the world of `start` with `perLand` settlers on every land, the starting
 * three and more placed on a grid of the land at the free spot nearest each point (the game's own walk grid). The game
 * holds at most 12 units a land (UNITS.MAX_PER_LAND): a crowd of 30 is for the measurement only, never replayed.
 * `work`: the world of the second part (owners online, the stock and the nodes), its needs spread so that some of
 * every land's settlers eat, drink and sleep within the measurement's 200 ticks (hunger, thirst and tiredness from
 * just below to above the point where a settler looks after them).
 */
export function crowd(perLand, { work = false } = {}) {
  const { world, owners } = work ? world24(21, { full: false, online: true }) : world24(11);
  for (const plot of LANDS) {
    const have = unitsOf(world, plot).length, o = plotOrigin(plot);
    for (let i = have; i < perLand; i++) {
      const f = world.nav.nearestFree(o.x + 2 + (i % 8) * 2.8, o.z + 2 + Math.floor(i / 8) * 2.8, plot);
      const u = world._makeUnit('settler', plot, Math.round(f.x * 100) / 100, Math.round(f.z * 100) / 100, 'Crowd ' + i);
      world.units.set(u.id, u);
    }
    if (work) unitsOf(world, plot).forEach((id, i) => Object.assign(world.units.get(id).needs, { hunger: 31 + ((i * 7) % 15), thirst: 33 + ((i * 5) % 13), energy: 17 + ((i * 3) % 11) }));
  }
  return { world, owners };
}
export function situation(name) {
  if (BUILD[name]) return BUILD[name]();
  if (WORK[name]) return WORK[name]();
  throw new Error('no situation ' + name);
}

// ---------------------------------------------------------------- recording

const r4 = (v) => Math.round(v * D);
/** A unit at a snapshot: [id, x, z, hp, state, order type, the unit that hit it last] (x, z, hp in the scale). */
const unitSnap = (u) => [u.id, r4(u.x), r4(u.z), Math.round(u.hp * H), u.state, u.order.type, u._retId];
/** The same in the second part, and: its health and needs as the game's doubles, what it carries, its care. */
const workSnap = (u) => [u.id, r4(u.x), r4(u.z), u.hp, u.state, u.order.type, u._retId, NEED.filter((k) => k in u.needs).map((k) => u.needs[k]), { ...u.carry }, u._care ? u._care.kind : null];
const clean = (bag) => Object.fromEntries(Object.entries(bag).filter(([, v]) => v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)));

/** Runs the situation in the game: what the replays compare with. */
export function record(name) {
  const s = situation(name);
  const { world } = s;
  const work = !!s.work;
  const setup = setupOf(world, s.owners, 1, GAME_SHARE, { work });
  const given = [], snaps = [], kills = [], destroyed = [];
  let tick = 0;
  world.on('event', (e) => { if (e.kind === 'kill') kills.push(work ? [tick, e.unitId, e.byPlotId, e.cause] : [tick, e.unitId, e.byPlotId]); });
  const partsOf = () => new Map(world.plots.map((p) => [p.id, new Set([...p.parts.map((x) => x.id), ...p.stations.map((x) => x.id)])]));
  const ids = new Set(world.units.keys());
  let before = partsOf();
  for (tick = 0; tick <= s.ticks; tick++) {
    if (tick > 0) {
      world.tick(1);
      const now = partsOf();
      for (const [p, ids2] of before) for (const id of ids2) if (!now.get(p).has(id)) destroyed.push([tick, p, id]);
      before = now;
      if (!work) for (const u of world.units.values()) if (u._care) throw new Error(`record ${name}: unit ${u.id} looks after a need at tick ${tick} (needs are not part of this delivery)`);
      for (const id of world.units.keys()) if (!ids.has(id)) throw new Error(`record ${name}: a unit came at tick ${tick} (a wanderer or a recruit: not in this part)`);
      for (const p of world.plots) if (p.truce) throw new Error(`record ${name}: land ${p.id} entered truce at tick ${tick} (not in this part)`);
    }
    if (tick % s.snap === 0) {
      const snap = { tick, units: [...world.units.values()].map(work ? workSnap : unitSnap) };
      if (work) {
        snap.stock = {};
        for (const p of world.players.values()) snap.stock[p.plotId] = clean(p.stock);
        snap.nodes = [...world.nodes.values()].filter((n) => n.amount !== n.max).map((n) => [n.id, n.amount]);
        snap.loot = world.loot.map((l) => [r4(l.x), r4(l.z), clean(l.items)]);
      }
      snaps.push(snap);
    }
    if (tick === s.ticks) break;
    for (const o of s.orders(world, tick)) {
      const owner = world.plots[o.plot].ownerId;
      if (o.craft) {
        let ok = 1;
        try { world.craft(owner, o.craft.recipe, o.craft.times); } catch { ok = 0; }
        given.push({ ...o, ok });
      } else if (o.equip) {
        let ok = 1;
        try { world.equipUnit(owner, o.equip.unit, o.equip.weapon); } catch { ok = 0; }
        given.push({ ...o, ok });
      } else {
        let r;
        try { r = world.orderUnits(owner, o.units, o.order); } catch (e) { r = { error: e.message }; }
        given.push({ ...o, order: eraOrder(o.order), ordered: r.error ? 0 : r.ordered });
      }
    }
  }
  return { name, ticks: s.ticks, setup: setupDigest(setup), orders: given, snaps, kills, destroyed };
}
