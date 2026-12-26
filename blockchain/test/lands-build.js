// Building beside the game (blockchain/CONTRACT.md row 11a), shared by the lands-build*.test.js: a World of the real game (sim/) and the same one as programs, orders given to both,
// ids mapped, and what stands on a land compared: goods, parts, stations, nodes, units, the walk grid. Node only: it reads the game.
import { World, isSolidPart, isSolidStation } from '../../sim/world.js';
import { closestOnBox, partBox, stationBox, toLocal } from '../../sim/world-geom.js';
import { CONFIG, plotOrigin } from '../../sim/config.js';
import { PART, SHAPES, MAX_TOP, STATIONS, NODES, UNITS, STORAGE } from '../../sim/rules.js';
import { setupOf, eraOrder } from '../game/situations.mjs';
import { Lands, tickOf } from '../game/lands.js';
import { frameOf, doubleOf } from '../game/load.js';
import { POSITION_ERROR } from './game-lockstep.js';
import { TEXTS, dice, goodsOf, tell } from './lands-war.js';

export const BUILD_TEXTS = TEXTS;
/** The width of a tie, in units: cosines and sines are kept to 1e-8, and a cell's centre is at most 17 units from the centre of what covers it. */
export const TIE = 3e-7;
const fx = (v) => Math.round(v * 1e4);

/** The game's World with `n` lands held, their owners at play, as it begins; stock: what each holds. plots: which. */
export function gameWorld(seed, n, { stock = null } = {}) {
  const world = new World({ seed }), owners = Array(CONFIG.GRID ** 2).fill('');
  const plots = Array.from({ length: n }, (_, i) => { const p = world.join('Land ' + i, 'key-of-land-' + i); world.setOnline(p.id, true); if (stock) p.stock = { ...stock }; owners[p.plotId] = 'land' + p.plotId; return p.plotId; });
  return { world, owners, plots };
}

/** A World and its lands as programs, side by side: every order to both. */
export class Pair {
  constructor({ world, owners, ticks = 1, texts = BUILD_TEXTS, lands = {} }) {
    this.world = world; this.map = new Map();   // the game's id -> the land's, of what was made since
    this.ties = new Map();                    // cells of the walk grid that fell to the other side of an edge they lie on: [how far from it]
    this.g = new Lands(texts);
    const r = this.g.setup(setupOf(world, owners, 1, undefined, { work: true, build: true }), { lands, ticks });
    if (r.ending !== 0) throw new Error(`setup: ${r.reason} ${r.text} (line ${r.line})`);
    this.g.block();
  }
  owner(p) { return this.world.plots[p].ownerId; }
  id(id) { return this.map.get(id) || id; }
  /** A part of a land as [place, id], by the game's id. */
  spot(p, id) { const i = this.g.own(p, 'parts').findIndex((a) => a[0] === this.id(id) && a[7] > 0); return [i, this.id(id)]; }
  /** Both stockpiles of land p hold this, from the next block on: a reading sees what the last one left. */
  stock(p, goods) { this.world.players.get(this.owner(p)).stock = { ...goods }; this.g.put(p, 'stock', { ...this.g.own(p, 'stock'), goods: { ...goods } }); }
  /** Gives plot p the order of the game's tools; {here, game}: what each answered, or the reason it was refused. here.made: what the run was. */
  give(p, o) {
    const W = this.world, who = this.owner(p), plot = W.plots[p], O = plotOrigin(p);
    let order = o, game, gone = null;
    if (o.type === 'remove') order = { type: 'remove', parts: o.ids.map((id) => this.spot(p, id)) };
    if (o.type === 'unstation' || o.type === 'unplant' || o.type === 'dismiss') order = { ...o, id: this.id(o.id) };
    const before = new Set(plot.parts.map((x) => x.id));
    try {
      if (o.type === 'place') game = W.placeParts(who, o.parts.map(({ ...q }) => q));
      else if (o.type === 'remove') game = W.removeParts(who, { ids: o.ids });
      else if (o.type === 'station') game = W.buildStation(who, { type: o.kind, x: o.x, z: o.z, rot: o.rot || 0, ...(o.text === undefined ? {} : { text: o.text }) });
      else if (o.type === 'unstation') game = W.removeStation(who, o.id);
      else if (o.type === 'plant') game = o.kind === 'tree' ? W.plantTree(who, { x: o.x, z: o.z }) : W.plantBush(who, { x: o.x, z: o.z });
      else if (o.type === 'unplant') game = W.removeNode(who, o.id);
      else if (o.type === 'recruit') game = W.recruit(who, o.kind, o.x === undefined ? {} : { x: o.x, z: o.z });
      else if (o.type === 'dismiss') game = W.dismissUnit(who, o.id);
      else if (o.type === 'pile') game = W.setLandInfo(who, { stockpile: { x: o.x, z: o.z } }).stockpile;
    } catch (e) { if (e instanceof TypeError || e instanceof ReferenceError) throw e; game = { refused: e.message }; }
    if (o.type === 'remove' && !game.refused) { const now = new Set(plot.parts.map((x) => x.id)); gone = [...before].filter((x) => !now.has(x)).map((x) => this.id(x)); }
    const run = this.g.build(p, order), here = run.ending === 0 ? run.result : { refused: run.text };
    if (!here.refused && !game.refused) {
      if (o.type === 'place') game.ids.forEach((id, i) => this.map.set(id, here.ids[i]));
      if (o.type === 'station' || o.type === 'plant') this.map.set(game.id, here.id);
      if (o.type === 'recruit') this.map.set(game.id, here.id);
    }
    return { here, game, gone, run };
  }
  /** What of land p differs from the game's, [] nothing; units and nodes at the same tick. grid: the walk grid of its ground too. */
  differs(p, { grid = true, units = false } = {}) {
    const bad = [], W = this.world, g = this.g, plot = W.plots[p], O = plotOrigin(p), e = g.num.world.wild, pl = W.players.get(plot.ownerId);
    const eq = (what, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) bad.push(`${what}: ${x}, in the game ${y}`); };
    const bag = (b) => Object.entries(b).filter(([, v]) => v > 0).sort();
    eq('goods', bag(g.own(p, 'stock').goods), bag(pl.stock));
    const byId = (l) => new Map(l.map((x) => [x[0], x.slice(1)])), forms = g.own(p, 'parts').map((a, i) => [a, g.own(p, 'form/' + Math.floor(i / 5))[i % 5], g.own(p, 'rest/' + Math.floor(i / 100))[i % 100]]);
    const mine = byId(forms.filter(([a]) => a[7] > 0).map(([a, f]) => [a[0], a[1] - e, a[2] - e, a[3] * 2, a[4] * 2, f[0], f[1], f[2], f[3], f[4], f[5], a[7], a[8], a[9]]));
    const theirs = byId(plot.parts.map((q) => [this.id(q.id), fx(q.x), fx(q.z), fx(q.sx), fx(q.sz), fx(q.y), fx(q.sy), q.shape, q.material, Math.round(q.rot * 1000), q.color || '', Math.round(q.hp * 1000), Math.round(q.maxHp * 1000), !!q.gate]));
    for (const id of new Set([...mine.keys(), ...theirs.keys()])) eq('part ' + id, mine.get(id) ?? null, theirs.get(id) ?? null);
    eq('stations', g.own(p, 'stations').map((s) => [s.id, s.type, s.x - e, s.z - e, s.hp]).sort(), plot.stations.map((s) => [this.id(s.id), s.type, fx(s.x), fx(s.z), Math.round(s.hp * 1000)]).sort());
    eq('signs', Object.entries(g.own(p, 'signs') || {}).filter(([id]) => g.own(p, 'stations').some((s) => s.id === id)).sort(), plot.stations.filter((s) => s.type === 'sign').map((s) => [this.id(s.id), s.text]).sort());
const now = g.own(p, 'turn').t;
    const here = byId(Object.entries(g.own(p, 'nodes')).filter(([, n]) => n.own).map(([id, n]) => [id, n.kind, n.x - e, n.z - e, n.amount === 0 && n.regrow > 0 && now >= n.regrow ? n.max : n.amount]));
    const there = byId([...W.nodes.values()].filter((n) => n.plotId === p).map((n) => [this.id(n.id), n.type, fx(n.x - O.x), fx(n.z - O.z), n.amount]));
    for (const id of new Set([...here.keys(), ...there.keys()])) eq('node ' + id, here.get(id) ?? null, there.get(id) ?? null);
    eq('room', g.own(p, 'stock').room, STORAGE.BASE + STORAGE.PER_CRATE * plot.stations.filter((s) => s.type === 'crate').length);
    if (units) bad.push(...this.apart(p).map((x) => JSON.stringify(x)));
    if (grid) {
      const wrong = []; const C = CONFIG.NAV_CELL, from = CONFIG.WILD / C, n = CONFIG.PLOT_SIZE / C;
      for (let cz = 0; cz < n; cz++) {
        const row = g.own(p, 'grid/' + (cz + from)) || [0, 0, 0, 0];
        for (let cx = 0; cx < n; cx++) {
          const v = Math.floor(row[Math.floor((cx + from) / 24)] / 4 ** ((cx + from) % 24)) % 4, x = O.x + (cx + 0.5) * C, z = O.z + (cz + 0.5) * C;
          const want = W.nav.isBlocked(x, z, p) ? 1 : W.nav.isBlocked(x, z) ? 2 : 0;
          if (v !== want) { const tie = tieOf(W, p, cx, cz); if (tie <= TIE) this.ties.set(`${cx} ${cz}`, tie); else wrong.push([cx, cz, v, want, tie]); }
        }
      }
      if (wrong.length) bad.push(`${wrong.length} cells of the walk grid [x, z, here, in the game]: ${JSON.stringify(wrong.slice(0, 6))}`);
    }
    return bad;
  }
  /** The units of land p that are not as the game's: [id, what, here, in the game]; places within POSITION_ERROR, needs and health as doubles, exactly. */
  apart(p) {
    const f = frameOf(this.g.num, p), W = this.world, here = new Map(this.g.own(p, 'units').map((u) => [u.id, u])), out = [], bag = (b) => JSON.stringify(Object.entries(b).filter(([, v]) => v > 0).sort());
    for (const u of W.units.values()) {
      if (u.plotId !== p) continue;
      const id = this.id(u.id), e = here.get(id);
      if (!e) { out.push([id, 'not here']); continue; }
      here.delete(id);
      const is = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) out.push([id, what, a, b]); };
      const x = e.x + f.x, z = e.z + f.z;
      if (Math.hypot(x - fx(u.x), z - fx(u.z)) > POSITION_ERROR) out.push([id, 'place', [x, z], [fx(u.x), fx(u.z)]]);
      is('kind', e.kind, u.kind); is('state', e.state, u.state); is('order', e.order.type, u.order.type); is('care', e.care.kind || null, u._care ? u._care.kind : null);
      is('carry', bag(e.carry), bag(u.carry)); is('health', doubleOf(e.hp), u.hp); is('needs', e.needs.map(doubleOf), ['hunger', 'thirst', 'energy'].filter((k) => k in u.needs).map((k) => u.needs[k]));
    }
    for (const id of here.keys()) out.push([id, 'not in the game']);
    return out;
  }
  /** A new unit of both stands at the game's place: the game draws it by chance, a land by the unit's number (README.md). */
  align(p, gameId) { const u = this.world.units.get(gameId), f = frameOf(this.g.num, p); this.g.put(p, 'units', this.g.own(p, 'units').map((e) => (e.id === this.id(gameId) ? { ...e, x: fx(u.x) - f.x, z: fx(u.z) - f.z } : e))); }
  /** Why unit e of land p stands elsewhere than the game's u: 'path', it walks another way to the same goal; 'round', it left its bed for a place rounded the other way; '' neither. */
  why(p, u, e, before) {
    const f = frameOf(this.g.num, p), goal = u._goal ? [fx(u._goal.x) - f.x, fx(u._goal.z) - f.z] : [], way = (u._path || []).flatMap((q) => [fx(q.x) - f.x, fx(q.z) - f.z]), near = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= POSITION_ERROR);
    if (near(goal, e.goal) && !near(way, e.path.slice(2 * e.leg))) return 'path';
    if (near(goal, e.goal) && !near(way, e.path)) return 'path';
    // back from its bed, or out of the way of a wall, both to the nearest hundredth of a unit: of two places a hair apart one may round up and the other down
    if (Math.hypot(e.x - (fx(u.x) - f.x), e.z - (fx(u.z) - f.z)) <= 2 * POSITION_ERROR && before && before.care.kind === 'sleep') return 'round';
    return '';
  }
  tick(n = 1) { let r; for (let i = 0; i < n; i++) { this.world.tick(1); r = this.g.tick(); if (r.ending !== 0) throw new Error(`a turn: ${r.text} (line ${r.line})`); } return r; }
}

const pick = (at, list) => list[at(list.length)];
/** A part drawn for a crowded land: heights that meet, sizes in thousandths, any shape and turn. */
export function drawnPart(at, { flat = 3 } = {}) {
  const shape = at(flat) ? 'box' : pick(at, Object.keys(SHAPES)), size = (a, b) => (at(3) ? Math.round((a + at((b - a) * 10 + 1) / 10) * 1000) / 1000 : (a * 1000 + at((b - a) * 1000 + 1)) / 1000);
  const material = pick(at, Object.keys(MAX_TOP)), sy = at(2) ? 0.3 : size(0.1, 2.5);
  return { shape, material, x: at(24001) / 1000, z: at(24001) / 1000, y: at(3) ? 0 : pick(at, [0.3, 0.6, 1, 2, 2.4, 2.5, 0.05, 0.051, at(6000) / 1000]), sx: size(0.1, 4), sy, sz: size(0.1, 4), rot: at(2) ? 90 * at(4) : at(360000) / 1000, gate: at(6) === 0, color: at(4) ? null : '#12ab9F' };
}
export { PART, STATIONS, NODES, UNITS, dice, tickOf };

/**
 * How near a cell of the walk grid is to a tie: the least distance, in units, between its centre and the edge of what a solid part or station of the land covers (its box grown by a unit's girth), as
 * the game's doubles have it. The game compares doubles, the lands integers of 1/10,000: a centre that lies on the edge falls to one side or the other.
 */
export function tieOf(world, p, cx, cz) {
  const x = (cx + 0.5) * CONFIG.NAV_CELL, z = (cz + 0.5) * CONFIG.NAV_CELL;
  let best = Infinity;
  const plot = world.plots[p];
  for (const b of [...plot.parts.filter(isSolidPart).map((q) => partBox(q)), ...plot.stations.filter((q) => isSolidStation(q)).map((q) => stationBox(q, STATIONS[q.type].size))]) {
    const l = toLocal(x, z, b), ax = b.hx + 0.3, az = b.hz + 0.3, dx = Math.abs(l.x) - ax, dz = Math.abs(l.z) - az;
    // on one edge, and within the other or on it
    if (dz <= 1e-6) best = Math.min(best, Math.abs(dx)); if (dx <= 1e-6) best = Math.min(best, Math.abs(dz));
  }
  return best;
}

/** How deep box b reaches into box a, in units (sim/world-geom.js boxesOverlap: they overlap when it is more than a thousandth). */
function depth(a, b) {
  let least = Infinity;
  for (const deg of [a.rot, a.rot + 90, b.rot, b.rot + 90]) {
    const t = (deg * Math.PI) / 180, x = Math.cos(t), z = -Math.sin(t), half = (q) => { const u = (q.rot * Math.PI) / 180; return q.hx * Math.abs(Math.cos(u) * x - Math.sin(u) * z) + q.hz * Math.abs(Math.sin(u) * x + Math.cos(u) * z); };
    least = Math.min(least, half(a) + half(b) - Math.abs((a.x - b.x) * x + (a.z - b.z) * z));
  }
  return least;
}
const TOUCH = 1e-3;   // boxesOverlap's own margin
/** How near a part is to a tie about resting on one of `others`: one that is just deep enough under it, or just near enough to its foot. */
export const restTie = (q, others) => Math.min(Infinity, ...others.filter((s) => s !== q && Math.abs(s.y + s.sy - q.y) <= PART.SUPPORT_GAP + TIE).map((s) => Math.min(Math.abs(depth(partBox(s), partBox(q)) - TOUCH), Math.abs(Math.abs(s.y + s.sy - q.y) - PART.SUPPORT_GAP))));
/**
 * How near an order of parts or of a station is to a tie, in units: the least that divides one of its boxes from touching a node, the stockpile or a unit just so (the game asks distance < radius of
 * doubles: 0.35 may be a hair less than 0.35), from overlapping what stands by just a thousandth, or a part from resting on what is under it.
 */
export function orderTie(world, p, o) {
  const plot = world.plots[p], O = plotOrigin(p), boxes = o.type === 'place' ? o.parts.filter(isSolidPart).map((q) => partBox({ rot: 0, ...q })) : o.type === 'station' ? [stationBox(o, STATIONS[o.kind].size)] : o.type === 'plant' ? [{ x: o.x, z: o.z, hx: NODES[o.kind].radius, hz: NODES[o.kind].radius, rot: 0 }] : [];
  const round = [[plot.stockpile.x, plot.stockpile.z, 1.5], ...[...world.nodes.values()].filter((n) => n.plotId === p).map((n) => [n.x - O.x, n.z - O.z, Math.max(0.35, NODES[n.type].radius || 0, (NODES[n.type].size || 0) / 2)]), ...[...world.units.values()].map((u) => [u.x - O.x, u.z - O.z, UNITS[u.kind].radius])];
  let best = Infinity;
  for (const b of boxes) for (const [x, z, q] of round) best = Math.min(best, Math.abs(closestOnBox(x, z, b).dist - q));
  const solid = [...plot.stations.map((q) => stationBox(q, STATIONS[q.type].size)), ...(o.type === 'station' ? plot.parts.filter(isSolidPart).map((q) => partBox(q)) : [])];
  for (const b of boxes) for (const c of o.type === 'plant' ? [] : solid) best = Math.min(best, Math.abs(depth(b, c) - TOUCH));
  if (o.type === 'place') { const all = o.parts.map((q) => ({ rot: 0, ...q })); for (const a of all) if (a.y > 0.05) best = Math.min(best, restTie(a, [...plot.parts, ...all])); }
  return best;
}

const box = (x, y, z, sx, sy, sz, material, more = {}) => ({ shape: 'box', material, x, y, z, sx, sy, sz, ...more });
/** What the players' AIs build, at (x, z): a house of four walls, a gate and a roof, a tower of thin floors on a pillar, a wall with a wedge on it, a stair of slabs. */
export const DESIGNS = {
  house: (x, z, m = 'wood') => [box(x, 0, z - 1.5, 3, 2, 0.3, m), box(x - 1.5, 0, z, 0.3, 2, 3.3, m), box(x + 1.5, 0, z, 0.3, 2, 3.3, m), box(x, 0, z + 1.5, 2.7, 2, 0.3, m, { gate: true }), box(x, 2, z, 3.4, 0.2, 3.4, 'plank'), { ...box(x, 2.2, z, 3.2, 1, 3.2, 'fiber'), shape: 'pyramid', sy: 0.8 }],
  tower: (x, z) => [box(x, 0, z, 0.8, 2.5, 0.8, 'stone', { shape: 'cylinder' }), ...[0, 1, 2, 3].flatMap((k) => [box(x, 2.5 + k * 1.2, z, 2, 0.2, 2, 'stone'), box(x - 0.5, 2.7 + k * 1.2, z, 0.4, 1, 0.4, 'stone', { rot: 30 })])],
  wall: (x, z) => [box(x, 0, z, 6, 1.2, 0.4, 'brick', { rot: 15 }), { ...box(x, 1.2, z, 1, 0.5, 0.4, 'brick', { rot: 15 }), shape: 'wedge' }],
  stair: (x, z) => [0, 1, 2, 3, 4].map((k) => box(x + k * 0.45, k * 0.3, z, 0.5, 0.3, 1, 'plank')),
};
/** An order such an AI may give next on land p, by chance; null when nothing of the kind is there. */
export function drawnOrder(W, p, at) {
  const plot = W.plots[p], mine = [...W.units.values()].filter((u) => u.plotId === p), nodes = [...W.nodes.values()].filter((n) => n.plotId === p), place = () => 2 + at(20001) / 1000, k = at(20);
  if (k < 5) return { type: 'place', parts: pick(at, Object.values(DESIGNS))(place(), place()) };
  if (k < 7) return { type: 'place', parts: [drawnPart(at)] };
  if (k < 9 && plot.parts.length) return { type: 'remove', ids: [pick(at, plot.parts).id] };
  if (k < 14) return { type: 'station', kind: pick(at, ['bed', 'bed', 'crate', 'well', 'campfire', 'spike_trap', 'sign', 'workbench', 'kiln']), x: place(), z: place(), rot: 90 * at(4) };
  if (k < 15 && plot.stations.length) return { type: 'unstation', id: pick(at, plot.stations).id };
  if (k < 17) return { type: 'plant', kind: at(3) ? 'tree' : 'bush', x: place(), z: place() };
  if (k < 18 && nodes.length) return { type: 'unplant', id: pick(at, nodes).id };
  if (k < 19) return { type: 'recruit', kind: pick(at, ['settler', 'animal']) };
  return mine.length > 2 ? { type: 'dismiss', id: pick(at, mine).id } : null;
}

/**
 * Lands that build while their settlers work, eat and sleep, beside the game at every tick: every few ticks each gives an order of `drawnOrder`, whoever is idle goes to gather, and
 * a tick later stock, parts, health, stations, nodes, walk grid and every unit are the game's. A land parts from the comparison at the first unit that walks another way of the
 * same cost, or leaves its bed for a place rounded the other way. -> {parted: [[tick, plot, why]], bad: [what differed for no such cause],
 * only: which of the lands, the World beside them has all, make: how the pair of Worlds begins, count: {order: [taken, refused]}, compared, ...}
 */
export function working(seed, { lands = 24, only = null, ticks = 1500, every = 12, texts = BUILD_TEXTS, needs = true, grid = 5, make = (input) => new Pair(input) } = {}) {
  const stock = Object.fromEntries(['wood', 'plank', 'stone', 'brick', 'glass', 'fiber', 'clay', 'iron', 'gold', 'crystal', 'rope'].map((k) => [k, 60])), w = gameWorld(seed, lands, { stock: { ...stock, wood: 90, plank: 90, stone: 90, food: 25 } }), W = w.world;
  const paths = W._processPaths; W._processPaths = function () { do paths.call(this); while (this._pathQueue.length); };
  const first = dice(seed * 7 + 1); for (const u of W.units.values()) { u._wanderT = 0; if (needs) for (const k of Object.keys(u.needs)) u.needs[k] = 22 + first(700) / 10; }
  const plots = only ? w.plots.filter((_, i) => only.includes(i)) : w.plots, input = { ...w, owners: w.owners.map((o, p) => (plots.includes(p) ? o : '')), texts };
  const P = make(input), out = { parted: [], bad: [], ordersTied: [], count: {}, compared: 0, states: new Set(), cares: new Set(), wanderers: 0, falling: 0, fell: 0, most: 0, grown: 0 }, dies = new Map(plots.map((p) => [p, dice(seed * 1000 + p)])), left = new Set(plots);
  const was = new Map();
  for (let t = 0; t < ticks && left.size; t++) {
    P.tick(1);
    for (const p of [...left]) {
      // who came by itself: the same settler in both, at the place the game drew
      const known = new Set(P.g.own(p, 'units').map((u) => u.id)), ours = [...W.units.values()].filter((u) => u.plotId === p);
      for (const u of ours) if (!known.has(P.id(u.id))) { const e = [...known].find((id) => !ours.some((v) => P.id(v.id) === id)); if (e) { P.map.set(u.id, e); P.align(p, u.id); out.wanderers++; } }
      const apart = P.apart(p), falling = Object.keys(P.g.own(p, 'fall') || {}).length > 0, rest = P.differs(p, { grid: t % grid === 0 && !falling }); if (falling) out.falling++; out.compared++;
      for (const u of ours) { out.states.add(u.state); if (u._care) out.cares.add(u._care.kind); }
      if (apart.length || rest.length) {
        left.delete(p);
        const why = apart.map(([id]) => { const u = ours.find((v) => P.id(v.id) === id), e = P.g.own(p, 'units').find((v) => v.id === id); return u && e ? P.why(p, u, e, was.get(id)) : ''; }).filter(Boolean);
        if (why.length) out.parted.push([t, p, why[0]]); else out.bad.push([t, p, ...apart.slice(0, 2).map((x) => JSON.stringify(x)), ...rest.slice(0, 2)]);
        continue;
      }
      for (const u of P.g.own(p, 'units')) was.set(u.id, u);
      const at = dies.get(p);
      for (const u of ours) if (u.order.type === 'idle' && u.kind === 'settler' && at(4) === 0) {
        const all = [...W.nodes.values()].filter((n) => n.plotId === p && NODES[n.type].gives && n.amount > 0); if (!all.length) continue; const n = pick(at, all);
        let ok = true; try { W.orderUnits(P.owner(p), [u.id], { type: 'gather', nodeId: n.id }); } catch { ok = false; }
        const r = P.g.order(p, [P.id(u.id)], eraOrder({ type: 'gather', nodeId: P.id(n.id) })); if (ok !== (r.ending === 0)) out.bad.push([t, p, 'gather', r.text]);
      }
      if (at(every) === 0) {
        const o = drawnOrder(W, p, at); if (!o) continue;
        const tie = orderTie(W, p, o), r = P.give(p, o), c = (out.count[o.type] ??= [0, 0]); out.most = Math.max(out.most, r.run.fuel);
        if (!r.here.refused !== !r.game.refused) { left.delete(p); if (tie <= TIE) { out.ordersTied.push([t, p, o.type, tie]); continue; } out.bad.push([t, p, JSON.stringify(o), JSON.stringify(r.here).slice(0, 200), JSON.stringify(r.game).slice(0, 200)]); continue; }
        c[r.here.refused ? 1 : 0]++; if (r.gone) out.fell += r.gone.length - 1;
        if (o.type === 'recruit' && !r.here.refused) P.align(p, r.game.id);
      }
    }
  }
  for (const p of plots) out.grown += Object.values(P.g.own(p, 'nodes')).filter((n) => n.sown === 2).length;
  return { ...out, states: [...out.states].sort(), cares: [...out.cares].sort(), ties: P.ties.size, left: left.size };
}

/**
 * Lands that build while settlers of others raid them, a tick a block, beside the game: every second land sends its three to the stockpile of the nearest that builds, again and again. A raider
 * sees what the last block left and seizes by message, so units and stock are not the game's tick by tick; what stands on the ground is, at every tick, and at the end, all raiders home, the stock.
 * -> {bad, count, trips, blocked: raiders that found a wall across their way, crossed: orders decided otherwise for a raider seen elsewhere, whose lands leave the comparison, goods}
 */
export function raided(seed, { lands = 12, ticks = 900, every = 15, texts = BUILD_TEXTS } = {}) {
  const w = gameWorld(seed, lands, { stock: Object.fromEntries(['wood', 'plank', 'stone', 'brick', 'fiber', 'clay', 'iron', 'rope', 'food'].map((k) => [k, 5000])) }), W = w.world, at = dice(seed * 31), paths = W._processPaths;
  W._processPaths = function () { do paths.call(this); while (this._pathQueue.length); };
  const far = (a, b) => Math.hypot(a % CONFIG.GRID - b % CONFIG.GRID, Math.floor(a / CONFIG.GRID) - Math.floor(b / CONFIG.GRID)), pairs = [], free = [...w.plots];
  while (free.length > 1) { const p = free.shift(), q = free.reduce((a, b) => (far(p, b) < far(p, a) ? b : a)); free.splice(free.indexOf(q), 1); pairs.push([p, q]); }
  // a full stockpile takes nothing: whoever raids begins with none, and brings its spoil home again and again
  for (const [p] of pairs) { const own = [...W.players.values()].find((x) => x.plotId === p); own.stock = Object.fromEntries(Object.keys(own.stock).map((k) => [k, 0])); }
  const P = new Pair({ ...w, texts });
  const out = { bad: [], count: {}, trips: [0, 0], blocked: 0, tied: 0, crossed: [] }, units = (p) => [...W.units.values()].filter((u) => u.plotId === p), last = ticks - 500;
  for (let t = 0; t < ticks && !out.bad.length; t++) {
    P.tick(1);
    for (const [p, q] of pairs) {
      const d = P.differs(q, { grid: t % 5 === 0, units: false }).filter((x) => !x.startsWith('goods')); if (d.length) out.bad.push([t, q, ...d.slice(0, 2)]);
      if (t > last) continue;
      const mine = P.g.own(p, 'units'); out.blocked += mine.filter((u) => u.state === 'blocked').length;
      const go = units(p).filter((u) => u.order.type === 'idle'), here = mine.filter((u) => u.order.type === 'idle');
      if (go.length) { W.orderUnits(P.owner(p), go.map((u) => u.id), { type: 'raid', plotId: q }); out.trips[1] += go.length; }
      if (here.length) { const r = P.g.order(p, here.map((u) => u.id), { type: 'raid', plotId: q }); if (r.ending) out.bad.push([t, p, r.text]); out.trips[0] += here.length; }
      if (at(every)) continue;
      const o = drawnOrder(W, q, at); if (!o || o.kind === 'spike_trap' || ['recruit', 'dismiss'].includes(o.type)) continue;
      const tie = orderTie(W, q, o), r = P.give(q, o), c = (out.count[o.type] ??= [0, 0]); c[r.here.refused ? 1 : 0]++;
      // a unit that is not its own refuses both, but each sees it where it has it: a land a block behind, and a raider's trip here may be some ticks apart from the game's
      if (!r.here.refused !== !r.game.refused && /not yours|another land/.test(r.here.refused || r.game.refused) && P.g.own(p, 'units').some((u) => u.order.type === 'raid')) { out.crossed.push([t, q, o.type]); pairs.splice(pairs.findIndex((x) => x[1] === q), 1); break; }
      if (!r.here.refused !== !r.game.refused && tie <= TIE) { out.tied++; pairs.splice(pairs.findIndex((x) => x[1] === q), 1); break; }
      if (!r.here.refused !== !r.game.refused) out.bad.push([t, q, JSON.stringify(o).slice(0, 200), JSON.stringify(r.here).slice(0, 200), JSON.stringify(r.game).slice(0, 200)]);
    }
  }
  out.goods = pairs.map(([p, q]) => [q, p].map((k) => [Object.values(P.g.own(k, 'stock').goods).reduce((a, b) => a + b, 0), Object.values(W.players.get(P.owner(k)).stock).reduce((a, b) => a + b, 0)]));
  return out;
}

const PLENTY = Object.fromEntries(['wood', 'plank', 'stone', 'brick', 'glass', 'fiber', 'clay', 'iron', 'gold', 'crystal', 'food', 'rope'].map((k) => [k, 30000]));
/** One land with up to `n` parts drawn by chance, as the game took them, and no node but its water. -> {w, P, at: the dice} */
export function crowded(seed, n, { flat = 3, tries = 20000 } = {}) {
  const at = dice(seed), w = gameWorld(3, 1, { stock: PLENTY }), P = w.plots[0], W = w.world, who = W.plots[P].ownerId;
  for (const nd of [...W.nodes.values()]) if (nd.plotId === P && nd.type !== 'pond') W.nodes.delete(nd.id);
  W._rebuildNodeNav();
  for (let i = 0; i < tries && W.plots[P].parts.length < n; i++) { try { W.placeParts(who, [drawnPart(at, { flat })]); } catch { /* the game refuses this one */ } }
  return { w, P, at };
}

/** One land built up as players build, to `n` parts at the most: houses, towers, walls and stairs, one through the other. -> {w, P, at, more: parts of the same kinds the game takes in one order} */
export function village(seed, n, more = 25) {
  const at = dice(seed), w = gameWorld(3, 1, { stock: PLENTY }), P = w.plots[0], W = w.world, who = W.plots[P].ownerId, one = () => pick(at, Object.values(DESIGNS))(2 + at(20001) / 1000, 2 + at(20001) / 1000), parts = [];
  for (const nd of [...W.nodes.values()]) if (nd.plotId === P && nd.type !== 'pond') W.nodes.delete(nd.id);
  W._rebuildNodeNav();
  for (let i = 0; i < 30000 && W.plots[P].parts.length < n; i++) { const d = one(); if (W.plots[P].parts.length + d.length > n) continue; try { W.placeParts(who, d); } catch { /* no room there */ } }
  for (let i = 0; i < 9000 && parts.length < more; i++) { const d = one().slice(0, more - parts.length); try { W.placeParts(who, [...parts, ...d], { dryRun: true }); parts.push(...d); } catch { /* no room there */ } }
  return { w, P, at, more: parts };
}

/** What a refusal is about, in both languages of refusal: the part named first and one word. */
export function reasonOf(text) {
  const n = /^parts?\[? ?(\d+)/.exec(text), kinds = [['stockpile', /stockpile/], ['station', /station s|on station|overlaps station/], ['node', /node/], ['unit', /unit u|on unit/], ['tall', /too tall|can reach at most|may reach|higher than/], ['out', /sticks out|within the land|outside|off the land|stands on the land/], ['support', /not supported|rests on nothing|nothing holds|hold/], ['part', /overlaps part|on part/], ['water', /water/], ['goods', /[Nn]ot enough/], ['housing', /ousing/], ['spot', /is blocked/], ['most', /already has|has \d+|the most|limit/]];
  return (n ? n[1] + ' ' : '') + (kinds.find(([, r]) => r.test(text)) || ['?' + text])[0];
}

/** The plan of an order beside what the order then did, '' when they say the same. order: with the land's own ids. */
export function planApart(plan, r) {
  const missing = plan.ending === 0 && Object.keys(plan.result.missing).length > 0, no = r.here.refused;
  if (plan.ending !== 0) return plan.text === no ? '' : `the plan: ${plan.text}, the order: ${no || 'taken'}`;
  if (missing) return no && /not enough goods/.test(no) ? '' : `the plan misses ${JSON.stringify(plan.result.missing)}, the order: ${no || 'taken'}`;
  if (no) return `the plan takes it, the order: ${no}`;
  if (JSON.stringify(plan.result.cost) !== JSON.stringify(r.here.cost)) return `cost ${JSON.stringify(plan.result.cost)}, the order ${JSON.stringify(r.here.cost)}`;
  return '';
}
const orderOf = (P, p, o) => (o.type === 'remove' ? { type: 'remove', parts: o.ids.map((id) => P.spot(p, id)) } : ['unstation', 'unplant', 'dismiss'].includes(o.type) ? { ...o, id: P.id(o.id) } : o);

/**
 * `n` orders by chance on one crowded land that does nothing else, each to the land and to the game, asked of `plan` first (every third), falls waited for by whole turns.
 * kinds: 'parts' placed and removed, 'all' of building. -> {bad, orders, taken, fell, later: orders whose fall took more than a turn, most: fuel, tied, ties, dear: refused because the land could not
 * pay for looking through all that stands there, dearer: one unit more in the game's doubles (the land leaves the comparison then, as after a tie),
 * reasons: refused for the same reason as in the game, others: for another that holds as well (an order with several faults: the lands look at what is cheap first)}
 */
export function crowds(seed, { n = 400, parts = 300, kinds = 'parts', texts = BUILD_TEXTS } = {}) {
  const { w, P: p, at } = crowded(seed, parts), P = new Pair({ ...w, texts }), W = w.world, plot = W.plots[p], out = { bad: [], orders: 0, taken: 0, fell: 0, later: 0, most: 0, tied: 0, dear: 0, dearer: 0, ties: 0, reasons: 0, others: {} };
  const x = () => at(24001) / 1000, all = Object.keys(STATIONS), mine = () => [...W.units.values()].filter((u) => u.plotId === p), nodes = () => [...W.nodes.values()].filter((e) => e.plotId === p);
  for (let i = 0; i < n && out.bad.length < 3; i++) {
    const k = at(kinds === 'all' ? 10 : 3); let o = { type: 'place', parts: at(5) ? Array.from({ length: 1 + at(3) }, () => drawnPart(at)) : pick(at, Object.values(DESIGNS))(2 + at(20001) / 1000, 2 + at(20001) / 1000) };
    if (k === 0 && plot.parts.length && (kinds === 'all' || at(2))) o = { type: 'remove', ids: [...new Set(Array.from({ length: 1 + at(4) }, () => pick(at, plot.parts).id))] };
    if (k > 2 && k < 6) o = { type: 'station', kind: pick(at, all), x: x(), z: x(), rot: 90 * at(4) }; if (o.kind === 'sign' && at(2)) o.text = `Room "${i}"`;
    if (k === 6) o = plot.stations.length && at(2) ? { type: 'unstation', id: pick(at, plot.stations).id } : { type: 'plant', kind: at(2) ? 'tree' : 'bush', x: 0.5 + at(23001) / 1000, z: 0.5 + at(23001) / 1000 };
    if (k === 7 && nodes().length) o = { type: 'unplant', id: pick(at, nodes()).id };
    if (k === 8) o = { type: 'recruit', kind: pick(at, ['settler', 'animal', 'ballista']), ...(at(2) ? {} : { x: at(24000) / 1000, z: at(24000) / 1000 }) };
    if (k === 9 && mine().length > 1) o = { type: 'dismiss', id: pick(at, mine()).id };
    // a refund goes as far as the stockpile has room: often into one that is nearly empty
    P.stock(p, ['remove', 'unstation', 'dismiss'].includes(o.type) && at(4) ? { wood: at(150), food: 9 } : PLENTY); P.g.put(p, 'pace', { ...P.g.own(p, 'pace'), awake: P.g.height, careful: 0 }); P.g.block();
    const stood = [...plot.parts], was = out.bad.length, plan = i % 3 === 0 ? P.g.plan(p, orderOf(P, p, o)) : null, tie = orderTie(W, p, o), r = P.give(p, o); out.orders++; out.most = Math.max(out.most, r.run.fuel);
    const say = (what) => out.bad.push([seed, i, what, JSON.stringify(o).slice(0, 300), JSON.stringify(r.here).slice(0, 200), JSON.stringify(r.game).slice(0, 200)]);
    if (!r.here.refused !== !r.game.refused) { if (tie <= TIE) { out.tied++; break; } if (/cannot look through it all/.test(r.here.refused)) { out.dear++; break; } say('decided otherwise'); break; }
    if (r.here.refused) { const a = reasonOf(r.here.refused), b = reasonOf(r.game.refused); if (a.includes('?')) say('a reason of no kind'); if (a === b) out.reasons++; else { const k = `${b} -> ${a}`.replace(/\d+ /g, 'part '); out.others[k] = (out.others[k] || 0) + 1; } } else {
      out.taken++; if (o.type === 'recruit') P.align(p, r.game.id);
      if (r.gone) out.fell += r.gone.length - o.ids.length;
      if (r.game.cost && JSON.stringify(Object.entries(r.here.cost).sort()) !== JSON.stringify(Object.entries(r.game.cost).sort())) {
        // a volume that is a whole number of units, which the game's doubles have a hair above it
        if (o.type === 'place' && o.parts.some((q) => { const v = q.sx * q.sy * q.sz * SHAPES[q.shape].fill * PART.UNITS_PER_M3; return v > Math.round(v) && v - Math.round(v) < 1e-9; })) { out.dearer++; break; }
        say('another cost');
      }
      const back = r.game.refund; if (back && !undecided(P.g, p) && JSON.stringify(Object.entries(r.here.goods || {}).sort()) !== JSON.stringify(Object.entries(back).filter(([, v]) => v > 0).sort())) say('another refund: ' + JSON.stringify(back));
    }
    if (plan) { const d = planApart(plan, r); if (d) say(d); else if (r.gone) { const falls = plan.result.falls.map((f) => f[1]).sort().join(), gone = r.gone.filter((id) => !o.ids.some((q) => P.id(q) === id)).sort().join(); if (falls !== gone) say(`would fall: ${falls}, fell: ${gone}`); else if (!undecided(P.g, p) && JSON.stringify(plan.result.goods) !== JSON.stringify(r.here.goods || {})) say(`would give ${JSON.stringify(plan.result.goods)}, gave ${JSON.stringify(r.here.goods || {})}`); } }
    let turns = 0; while (Object.keys(P.g.own(p, 'fall') || {}).length) { P.g.block(); const t = kinds === 'all' ? P.tick(1) : P.g.turn(p); if (t.ending || ++turns > 20) { say(t.text || 'a fall that does not end'); break; } } if (turns) out.later++;
    // what the rest of a fall gives back comes with it
    if (r.gone && turns) { const d = P.differs(p, { grid: false }).filter((x) => x.startsWith('goods')); if (d.length) say(d); }
    // a part that fell in one and not in the other, for it lay a thousandth deep on what held it
    if (r.gone) { const mine = new Set(P.g.own(p, 'parts').filter((a) => a[7] > 0).map((a) => a[0])), odd = [...stood].filter((q) => !mine.has(P.id(q.id)) !== r.gone.includes(P.id(q.id))); if (odd.length && odd.some((q) => restTie(q, stood) <= TIE)) { out.tied++; out.bad.splice(was); break; } }
    if (kinds === 'all' && at(3) === 0) P.tick(1);
    if (i % 10 === 0 || i === n - 1) { const d = P.differs(p, { units: kinds === 'all' }); if (d.length) say(d.slice(0, 3)); }
  }
  return { ...out, ties: P.ties.size, parts: plot.parts.length };
}

/** One land with a floor of 441 slabs that one pillar holds (each slab only by its neighbours), or a tower of 159 slabs, and another land beside it. */
export function tall(name) {
  const slabs = []; for (let i = 0; i < 21; i++) for (let j = 0; j < 21; j++) slabs.push([1.4 + i, 1.4 + j]);
  slabs.sort((a, b) => Math.hypot(a[0] - 4.4, a[1] - 4.4) - Math.hypot(b[0] - 4.4, b[1] - 4.4));
  const parts = name === 'floor' ? [box(4.4, 0, 4.4, 0.5, 3, 0.5, 'iron'), ...slabs.map(([x, z]) => box(x, 3, z, 1.1, 0.1, 1.1, 'plank'))] : Array.from({ length: 159 }, (_, i) => box(4.4, +(i * 0.1).toFixed(3), 4.4, 1, 0.1, 1, 'iron'));
  const w = gameWorld(5, 2, { stock: PLENTY }), [P, Q] = w.plots, W = w.world; for (const n of [...W.nodes.values()]) if (n.plotId === P && n.type !== 'pond') W.nodes.delete(n.id);
  for (const u of W.units.values()) { const o = W.origins[u.plotId]; u.x = o.x + 1; u.z = o.z + 1; } W._rebuildNodeNav();
  for (let i = 0; i < parts.length; i += 200) W.placeParts(W.plots[P].ownerId, parts.slice(i, i + 200));
  return { w, P, Q };
}
/** Is anything of what fell on land p still to be settled? */
export const falling = (g, p) => Object.keys(g.own(p, 'fall') || {}).length > 0;
/** Is a part of land p still to fall, or a cell of the walk grid to be cleared? Without the owner's turns only the lists its orders look through stay as they were. */
export const settling = (g, p) => { const F = g.own(p, 'fall') || {}; if ((g.own(p, 'due') || []).length) return true; return Object.keys(F).length > 0 && (F.at === undefined || F.at > 0 || [F.hit, F.pull, F.clear, F.batch].some((l) => l && l.length > 0)); };
/** Is it still open what else falls on land p (and so what an owner's removal gives back)? Else only ground is to be cleared. */
export const undecided = (g, p) => { const F = g.own(p, 'fall') || {}; return F.at > 0 || [F.hit, F.pull].some((l) => l && l.length > 0); };
/**
 * The first part of `tall(name)` goes: how 'order' of the owner, 'turns' (a blow, then the owner's turns), 'alone' (a blow, then only messages of other lands) or 'asked' (a blow, 150 blocks
 * in which nobody does anything, then the other land's owner calls `collapse` in every block).
 * -> {blocks: until all is settled, gone: until nothing stands that should not, most: fuel of a turn or message, bad}
 */
export function toppled(name, how, { texts = BUILD_TEXTS } = {}) {
  const { w, P, Q } = tall(name), p = new Pair({ ...w, texts }), g = p.g, plot = w.world.plots[P], id = g.own(P, 'parts')[0][0], out = { blocks: 0, gone: 0, most: 0, bad: [] }, stands = () => g.own(P, 'parts').some((a) => a[7] > 0);
  if (how === 'order') { const r = p.give(P, { type: 'remove', ids: [plot.parts[0].id] }); if (r.here.refused) out.bad.push(r.here.refused); out.most = r.run.fuel; } else { tell(g, P, g.name(Q), [[1, id, 'x', 4, 1000, g.height, 0]]); w.world._damagePart(P, plot.parts[0], 1e9, Q); }
  if (how === 'asked') { for (let i = 0; i < 150; i++) g.block(); if (!stands()) out.bad.push('nothing was left to fall'); }
  while ((how === 'alone' ? settling : falling)(g, P) && out.blocks < 200 && !out.bad.length) {
    g.block(); const r = how === 'asked' ? g.collapse(P, g.owners.get(Q)) : how === 'alone' ? tell(g, P, g.name(Q), [[4, '', 'x', 0, 1, g.height, 0]], 2 + out.blocks) : g.turn(P);
    if (r.ending) out.bad.push(r.text); out.most = Math.max(out.most, r.fuel); out.blocks++; if (stands()) out.gone = out.blocks + 1;
  }
  out.bad.push(...p.differs(P)); return out;
}

/** `n` parts of a crowded land destroyed by a blow one after the other, by chance, beside the game; each fall waited for with the owner's turns, or by messages alone. */
export function blows(seed, { n = 120, parts = 300, alone = false, texts = BUILD_TEXTS } = {}) {
  const { w, P: p, at } = crowded(seed, parts), W = w.world, who = W.plots[p].ownerId, plot = W.plots[p], out = { bad: [], blows: 0, fell: 0, blocks: 0, most: 0, ties: 0 };
  for (let i = 0; i < 40 && plot.parts.length < 540; i++) try { W.placeParts(who, pick(at, Object.values(DESIGNS))(2 + at(20001) / 1000, 2 + at(20001) / 1000)); } catch { /* no room for this one */ }
  const P = new Pair({ ...w, texts }), g = P.g, from = 'chain.land.' + 'ab'.repeat(32); g.state.apply([['chain.claims/of/' + 'ab'.repeat(32), '0']]); let num = 0;
  for (let i = 0; i < n && plot.parts.length && !out.bad.length; i++) {
    g.block(); g.put(p, 'pace', { ...g.own(p, 'pace'), awake: g.height });
    const q = pick(at, plot.parts), [place, id] = P.spot(p, q.id), before = plot.parts.length, r = tell(g, p, from, [[1, id, 'x', 4, 1000, g.height, place]], ++num);
    if (r.ending) out.bad.push([seed, i, r.text]); out.most = Math.max(out.most, r.fuel); W._damagePart(p, q, 1e9, 0); out.fell += before - plot.parts.length - 1; out.blows++;
    let k = 0; for (; (alone ? settling : falling)(g, p) && k < 200; k++) { g.block(); const t = alone ? tell(g, p, from, [[4, '', 'x', 0, 1, g.height, 0]], ++num) : g.turn(p); if (t.ending) { out.bad.push([seed, i, t.text]); break; } if (alone) out.most = Math.max(out.most, t.fuel); }
    out.blocks = Math.max(out.blocks, k); const d = P.differs(p); if (d.length) out.bad.push([seed, i, q.id, ...d.slice(0, 3)]);
  }
  // back at play, the owner's turns clear what is left, and its places are free again
  let k = 0; for (; falling(g, p) && k < 60; k++) { g.block(); const t = g.turn(p); if (t.ending) { out.bad.push([seed, t.text]); break; } } if (falling(g, p)) out.bad.push([seed, 'what fell is never cleared away']);
  return { ...out, after: k, ties: P.ties.size };
}

/**
 * A tower, a house and a wall of land P shot at by three units of its neighbour, 'ballista' or 'crossbow', first at the foot of each, beside the game, a tick a block. how: 'turns' the
 * owner is at play, 'foe' only the shooters' owner asks for the turns, 'gone' nobody does. -> {bad: what differs once all have done and all is settled, fell, left}
 */
export function shot(seed, kind, how, { texts = BUILD_TEXTS, ticks = 900 } = {}) {
  const w = gameWorld(seed, 6, { stock: PLENTY }), W = w.world, [P, Q] = w.plots.flatMap((p) => w.plots.filter((q) => q === p + 1 && p % CONFIG.GRID < CONFIG.GRID - 1).map((q) => [p, q]))[0], who = W.plots[P].ownerId, paths = W._processPaths;
  W._processPaths = function () { do paths.call(this); while (this._pathQueue.length); };
  for (const n of [...W.nodes.values()]) if ((n.plotId === P || n.plotId === Q) && n.type !== 'pond') W.nodes.delete(n.id); W._rebuildNodeNav();
  // a ballista never moves, and its bolt goes as far as the strip between two lands is wide: a pillar at the very edge, floors on it, one on the other
  const pillar = (x, z) => [box(23.5, 0, z, 1, 2, 1, 'stone'), box(22.5, 2, z, 3, 0.2, 2, 'plank'), box(21.5, 2.2, z, 1, 1, 1, 'plank'), box(20.6, 2.1, z, 1.5, 0.2, 2, 'plank')], far = kind === 'ballista';
  const list = [[far ? pillar : DESIGNS.tower, 20, 5], [far ? pillar : DESIGNS.house, 19, 20], [far ? pillar : DESIGNS.wall, 18, 12]].map(([d, x, z]) => W.placeParts(who, d(x, z)).ids);
  // little health left at their feet: all are down before a land whose owner is gone is in truce
  for (const [first] of list) { const q = W.plots[P].parts.find((e) => e.id === first); q.hp = Math.min(q.hp, 60); }
  const o = W.origins[Q], shooters = []; for (const [i, z] of [5, 20, 12].entries()) { if (kind === 'ballista') shooters.push(W.recruit(W.plots[Q].ownerId, 'ballista', { x: 0, z }).id); else { const u = [...W.units.values()].filter((v) => v.plotId === Q && v.kind === 'settler')[i]; u.weapon = kind; u.x = o.x - 11; u.z = o.z + z; shooters.push(u.id); } }
  const T = new Pair({ ...w, texts }), g = T.g, out = { bad: [], fell: 0, left: 0 }, n0 = W.plots[P].parts.length, foe = g.owners.get(Q), stood = () => g.own(P, 'parts').filter((a) => a[7] > 0).length; let last = n0, since = 0;
  const aim = shooters.map((id, i) => ({ id, i, order: { type: 'attack', target: { kind: 'part', id: list[i][0], plotId: P } } }));
  for (const { id, order } of aim) { W.orderUnits(T.owner(Q), [id], order); const r = g.order(Q, [id], order); if (r.ending) out.bad.push(r.text); }
  for (let t = 0; t < ticks && !out.bad.length; t++) {
    W.tick(1); g.block(); for (const p of g.owners.keys()) { if (p === P && how === 'gone') continue; const r = g.turn(p, {}, p === P && how === 'foe' && g.height % 2 ? foe : undefined); if (r.ending && !(p === P && how === 'foe')) out.bad.push(`${p}: ${r.text}`); }
    const n = stood(); if (n !== last) { last = n; since = t; } if (t - since > 120 && aim.every(({ id }) => g.own(Q, 'units').find((u) => u.id === id)?.order.type !== 'attack') && aim.every(({ id }) => W.units.get(id)?.order.type !== 'attack') && !settling(g, P)) break;
  }
  const mine = g.own(P, 'parts').filter((a) => a[7] > 0).map((a) => a[0]).sort(), theirs = W.plots[P].parts.map((q) => q.id).sort(); if (JSON.stringify(mine) !== JSON.stringify(theirs)) out.bad.push([mine.join(), theirs.join()]);
  out.bad.push(...T.differs(P).filter((x) => x.includes('grid'))); out.fell = n0 - mine.length; out.left = mine.length; return out;
}

/**
 * The slowest fall found: two combs of 285 thin poles each, turned by 45 degrees, side by side a hair apart, every pole held by the next, each comb on a pillar of its own; the bounds of nearly
 * every two poles overlap, so that nearly all must be looked at to say that none holds another. The first pillar goes by a blow. two: that comb has a second pillar near its other end, and stands in the
 * game. how: 'turns' or 'alone' -> {blocks, few: the fewest ticks of a turn, left: what stands in the game, here: what stands on the land, bad}
 */
export function combs(how, two = false) {
  const w = gameWorld(3, 2, { stock: PLENTY }), [P, Q] = w.plots, W = w.world, who = W.plots[P].ownerId, N = 285, at = (k) => 5 + k * 0.02 * Math.SQRT1_2, out = { blocks: 0, few: 10, bad: [] };
  const pillar = (k) => ({ ...box(at(k), 0, at(k), 0.12, 2, 0.12, 'plank'), rot: 45 }), pole = (k) => ({ ...box(at(k), 2, at(k), 8, 0.1, 0.1, 'plank'), rot: 45 }), comb = (from) => Array.from({ length: N }, (_, k) => pole(from + k));
  for (const n of [...W.nodes.values()]) if (n.plotId === P && n.type !== 'pond') W.nodes.delete(n.id); W._rebuildNodeNav();
  const parts = [pillar(0), ...(two ? [pillar(N - 8)] : []), ...comb(0), pillar(N + 12), ...comb(N + 12)]; for (let i = 0; i < parts.length; i += 100) W.placeParts(who, parts.slice(i, i + 100));
  const g = new Pair(w).g; g.block(); g.put(P, 'pace', { ...g.own(P, 'pace'), awake: g.height });
  tell(g, P, g.name(Q), [[1, g.own(P, 'parts')[0][0], 'x', 4, 1000, g.height, 0]]); W._damagePart(P, W.plots[P].parts[0], 1e9, Q);
  while ((how === 'alone' ? settling : falling)(g, P) && out.blocks < 900 && !out.bad.length) {
    g.block(); const r = how === 'alone' ? tell(g, P, g.name(Q), [[4, '', 'x', 0, 1, g.height, 0]], 2 + out.blocks) : g.turn(P);
    if (r.ending) out.bad.push(r.text); if (how !== 'alone') out.few = Math.min(out.few, r.result.ticks); out.blocks++;
  }
  return { ...out, left: W.plots[P].parts.length, here: g.own(P, 'parts').filter((a) => a[7] > 0).length };
}

/** One land with nothing but its pond and its units on it, and `n - 1` others beside it, after a turn of each. -> {P, g, W, p, q} */
export function bare(n = 2, { stock = PLENTY, texts = BUILD_TEXTS } = {}) {
  const w = gameWorld(5, n, { stock }), W = w.world, [p, q] = w.plots; for (const e of [...W.nodes.values()]) if (w.plots.includes(e.plotId) && e.type !== 'pond') W.nodes.delete(e.id); W._rebuildNodeNav();
  const P = new Pair({ ...w, texts }), g = P.g; for (const k of w.plots) g.turn(k); g.block(); return { P, g, W, p, q };
}
/**
 * Houses, towers and random parts of a silent land under blows by chance, most at what stands lowest: one or two in a message, a message a block, most of them the end of what they hit, so
 * that new blows and what still falls meet in the same messages. -> {bad: messages that ended ill, most: the fuel of the dearest, fell: messages that left something to fall, lost: those that
 * left something to fall and nothing that asks for it, still: the most in a row in which what falls got no further, total}
 */
export function pelted(seed, { blocks = 40, texts = BUILD_TEXTS } = {}) {
  const at = dice(seed), { g, p, q } = bare(2, { texts }), out = { bad: [], most: 0, fell: 0, lost: 0, still: 0, total: 0 }, alive = () => g.own(p, 'parts').map((a, i) => [i, a[0], a[7]]).filter((a) => a[2] > 0);
  for (let i = 0; i < 12; i++) { const l = Object.values(DESIGNS), d = at(5); g.build(p, { type: 'place', parts: d === 4 ? Array.from({ length: 1 + at(12) }, () => drawnPart(at)) : l[d](4 + at(17000) / 1000, 4 + at(17000) / 1000) }); g.turn(p); g.block(); }
  const pieces = () => JSON.stringify({ ...(g.own(p, 'fall') || {}), hit: 0 });
  for (let i = 0, row = 0; i < blocks; i++) {
    g.block(); const l = alive(); if (!l.length) break; const low = l.slice(0, Math.max(1, l.length >> 1)), [place, id] = low[at(low.length)], hits = [[1, id, 'x', 4, at(3) ? 1000 : 1, g.height, place]]; if (at(3) === 0) { const s = l[at(l.length)]; hits.push([1, s[1], 'x', 4, 1, g.height, s[0]]); }
    const was = pieces(), r = tell(g, p, g.name(q), hits, i + 1), F = g.own(p, 'fall') || {}, falls = F.at > 0 || [F.hit, F.pull].some((k) => k && k.length > 0); out.total++; out.most = Math.max(out.most, r.fuel); if (r.ending) out.bad.push([seed, i, r.text]);
    if (falls) { out.fell++; if (!(g.own(p, 'due') || []).some((d) => d[1][0] === 8)) out.lost++; } row = falls && was === pieces() ? row + 1 : 0; out.still = Math.max(out.still, row);
  }
  return out;
}
/**
 * What costs most to take out of the walk grid, `n` long parts one through the other. how: 'order' 40 and more gates on one spot removed by their owner in one order, 'alone' a wall of `n` courses or
 * (wide) of floors 8 by 8 turned by 45 degrees, its lowest shot away and only messages after it. -> {bad: what differs from the game once all is settled, blocks, still: the most pieces
 * in a row that got no further, most: fuel}
 */
export function overlapped(how, n, { wide = false, texts = BUILD_TEXTS } = {}) {
  const { P, g, W, p, q } = bare(2, { texts }), out = { bad: [], blocks: 0, still: 0, most: 0 }, plot = W.plots[p], gates = how === 'order', turn = () => { const r = g.turn(p); if (r.ending) out.bad.push(r.text); g.block(); return r; };
  const part = (k) => (gates ? box(6, 0, 4, 11, 1, 0.2, 'stone', { gate: true }) : wide ? box(6, +(k * 0.3).toFixed(1), 6, 8, 0.3, 8, 'stone', { rot: 45 }) : box(7, +(k * 0.3).toFixed(1), 5, 10, 0.3, 0.4, 'stone'));
  for (let k = 0; k < n; k += gates ? 10 : 1) { const r = P.give(p, { type: 'place', parts: Array.from({ length: gates ? Math.min(10, n - k) : 1 }, (_, i) => part(k + i)) }); if (r.here.refused || r.game.refused) out.bad.push([r.here, r.game]); turn(); }
  let last = '', same = 0; const further = () => { const now = JSON.stringify([g.own(p, 'fall'), g.own(p, 'due')]); same = now === last ? same + 1 : 0; last = now; out.still = Math.max(out.still, same); };
  if (gates) { const r = P.give(p, { type: 'remove', ids: plot.parts.map((e) => e.id) }); if (r.here.refused) out.bad.push(r.here.refused); if (r.here.settled && settling(g, p)) out.bad.push('said to be settled, and is not'); } else { const [place, id] = P.spot(p, plot.parts[0].id); tell(g, p, g.name(q), [[1, id, 'x', 4, 1000, g.height, place]]); W._damagePart(p, plot.parts[0], 1e9, q); }
  while ((gates ? falling : settling)(g, p) && out.blocks < 150) { out.blocks++; g.block(); const r = gates ? g.turn(p) : tell(g, p, g.name(q), [[4, '', 'x', 0, 1, g.height, 0]], 1 + out.blocks); if (r.ending) out.bad.push(r.text); out.most = Math.max(out.most, r.fuel); further(); }
  if (settling(g, p)) out.bad.push('never settled'); if (g.own(p, 'due')) out.bad.push('something waits for ever: ' + JSON.stringify(g.own(p, 'due'))); out.bad.push(...P.differs(p)); return out;
}
/**
 * One unit of land p, with a load and a crossbow, hurt or killed by a message, and in the same block, before the land's turn, an order that writes the units: 'recruit', 'dismiss' that very unit,
 * or 'place' a part on another, which steps aside. -> {bad, before, after: the goods of both lands, with what the orders took and gave}
 */
export function struck(order, kills, { texts = BUILD_TEXTS } = {}) {
  const { P, g, W, p, q } = bare(2, { stock: { food: 100, wood: 100, plank: 20 }, texts }), out = { bad: [] }, all = () => goodsOf(g);
  g.put(p, 'units', g.own(p, 'units').map((u, i) => (i ? u : { ...u, carry: { wood: 8 }, weapon: 2 }))); g.block();
  const [u, v] = g.own(p, 'units'), before = all(), seen = () => g.read(g.name(p) + '/seen').find((e) => e.id === u.id), e = g.num.world.wild, drop = (n) => Math.floor((n * g.num.loot.drop) / 1000);
  const r = tell(g, p, g.name(q), [[0, u.id, 'x', 4, kills ? 60 : 1, g.height, 0]]), hurt = JSON.stringify(seen() ?? null); if (r.ending) out.bad.push(r.text); if (hurt === JSON.stringify(u)) out.bad.push('it was not hit');
  const o = order === 'recruit' ? { type: 'recruit', kind: 'animal' } : order === 'dismiss' ? { type: 'dismiss', id: u.id } : { type: 'place', parts: [box((v.x - e) / 1e4, 0, (v.z - e) / 1e4, 0.5, 0.3, 0.5, 'wood')] }, b = g.build(p, o), gone = order === 'dismiss';
  if (gone && kills ? b.ending === 0 : b.ending !== 0) out.bad.push(`${order}: ${b.ending ? b.text : 'taken'}`);
  if (!gone && JSON.stringify(seen() ?? null) !== hurt) out.bad.push(`after the order: ${JSON.stringify(seen() ?? null)}, before it: ${hurt}`); if (gone && seen()) out.bad.push('it is still there');
  const want = { ...before }; if (b.ending === 0) for (const [k, n] of Object.entries(b.result.cost)) want[k] -= n; if (kills) { want.wood -= 8 - drop(8); want.crossbow = drop(1); }
  const now = all(); for (const k of new Set([...Object.keys(want), ...Object.keys(now)])) if ((want[k] || 0) !== (now[k] || 0)) out.bad.push(`${k}: ${now[k] || 0}, should be ${want[k] || 0}`);
  const t = g.turn(p); if (t.ending) out.bad.push(t.text); if (kills && g.own(p, 'units').some((x) => x.id === u.id)) out.bad.push('it lives after the turn'); void W; void P; return out;
}
