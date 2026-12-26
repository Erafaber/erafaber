// What the tests of lands that fight share (blockchain/CONTRACT.md row 9d): a recorded situation of the real game with the lands beside it, the ledger of
// the blows (each said once is applied once, for the health it is worth), the count of all goods of all lands, and a seeded generator.
import fs from 'node:fs';
import { crowd, situation, setupOf, eraOrder } from '../game/situations.mjs';
import { toD } from '../game/numbers.mjs';
import { canon } from '../src/canon.js';
import { Lands, LAND_INBOX, CLAIMS, MARKET, WORLD, WILD, buildCalls, claimSteps, worldSteps, wildSteps } from '../game/lands.js';
import { doubleOf, frameOf } from '../game/load.js';
import { plotOrigin } from '../../sim/config.js';

export const text = (name) => fs.readFileSync(new URL(`../game/${name}.era`, import.meta.url), 'utf8');
export const TEXTS = { build: text('build'), claims: text('claims'), land: text('land'), market: text('market'), plans: text('plans'), wild: text('wild'), works: text('works'), world: text('world') };
/** land.era, or another of the programs, with one line changed, for a fault put there on purpose. */
export const withFault = (a, b, of = 'land') => { if (TEXTS[of].split(a).length !== 2) throw new Error(of + '.era has changed: ' + a); return { ...TEXTS, [of]: TEXTS[of].replace(a, () => b) }; };
/** Numbers from 0 below n, the same for the same seed. */
export function dice(seed) { let a = seed >>> 0; return (n) => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; }; }

export const plus = (to, bag, times = 1) => { for (const [k, v] of Object.entries(bag)) to[k] = (to[k] || 0) + v * times; return to; };
/** What a unit has on it: its load and its weapon. */
export const bagOf = (g, u) => plus({ ...u.carry }, u.weapon > 0 ? { [g.num.wpn[u.weapon]]: 1 } : {});
/** All goods of all lands: stocks, loads, weapons held, heaps, and what is granted and not taken yet, each once. */
export function goodsOf(g) {
  const all = {};
  const begun = [...g.owners.keys()].filter((p) => g.begun(p));
  // a claimed land that has not begun has its stock where chain.claims wrote it
  for (const p of g.owners.keys()) if (!g.begun(p)) plus(all, g.read(`${CLAIMS}/land/${p}`).stock.goods);
  for (const p of begun) {
    plus(all, g.own(p, 'stock').goods);
    for (const u of g.own(p, 'units')) plus(all, bagOf(g, u));
    for (const h of g.own(p, 'loot') || []) plus(all, h.goods);
  }
  // what a keeper granted and the taker has not taken: a land, or chain.wild for the nodes of a plot nobody holds
  for (let p = 0; p < g.num.world.plots; p++) for (const q of begun) for (const o of (g.begun(p) ? g.own(p, 'owed/' + q) : g.read(`${WILD}/${p}/owed/${q}`)) || []) if (o[0] > ((g.own(q, 'got') || {})[p] || 0)) plus(all, o[2]);
  // what the keeper of the market has: requests it has not taken lie in the land's own key, offers and what is given back or paid in its own
  for (const p of g.owners.keys()) {
    const d = g.dealings(p), took = (g.own(p, 'got') || {})[g.num.world.plots] || 0;
    for (const a of d.asks) if (a[1] !== 'cancel') plus(all, a[1] === 'offer' ? a[2] : a[3]);
    // what raiders had of a request not taken yet is with them
    for (const [no, bag] of (g.read(`${MARKET}/at/${p}`) || {}).cut || []) if (d.asks.some((a) => a[0] === no)) plus(all, bag, -1);
    for (const r of d.came) plus(all, r[1]);
    for (const o of g.read(`${MARKET}/owed/${p}`) || []) if (o[0] > took) plus(all, o[2]);
  }
  for (const o of g.offers()) plus(all, o.give);
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== 0).sort());
}
/** What the game's death drop destroys of what these units had. */
export function destroyed(g, bags) { const out = {}; for (const b of bags) for (const [k, v] of Object.entries(b)) plus(out, { [k]: v - Math.floor((v * g.num.loot.drop) / 1000) }); return out; }
export const less = (a, b) => Object.fromEntries(Object.entries(plus({ ...a }, b, -1)).filter(([, v]) => v !== 0).sort());

/**
 * THE LEDGER OF BLOWS, kept beside a bench: said() takes what the turns of a block did, heard() what its messages did. A blow is known by who gave
 * it, to whom and in which block. wrong: every one applied that was not said, or more often than it was, and every unit hurt for another health
 * than its blows are worth. open(): the blows said and not applied.
 */
export class Ledger {
  constructor(g) { this.g = g; this.book = new Map(); this.wrong = []; this.said_ = 0; this.applied = 0; this.gone = 0; }
  said(r) { for (const x of r.runs) for (const h of x.result.hits) { const k = [h.by, h.unit, this.g.height].join(' '); this.book.set(k, (this.book.get(k) || 0) + 1); this.said_++; } }
  /** Runs g.block() and looks at it. */
  heard(block) {
    const g = this.g, all = () => new Map([...g.owners.keys()].flatMap((p) => g.own(p, 'units').map((u) => [u.id, { ...u, p }]))), was = all(), hurt = new Map();
    // what a land heard and had no room for waits in `due`, in order; asks of heaps (4) let the rest pass, and 5 and 6 are the land's own (ground to clear)
    const due = (p) => (g.own(p, 'due') || []).map((d) => d[1]).filter((e) => e[0] < 4), waits = new Map([...g.owners.keys()].map((p) => [p, due(p)]));
    block();
    const now = all();
    for (const m of g.applied) if (m.ending === 0) for (const e of m.value) if (e[0] === 3) { for (const [p, l] of waits) if (g.name(p) === m.to) l.push(e); } else if (e[0] < 3) {
      const [, id, by, , times, height] = e, k = [by, id, height].join(' '), left = (this.book.get(k) || 0) - times;
      if (left < 0) this.wrong.push(`${by} hit ${id} in block ${height} more often than it struck`);
      if (left) this.book.set(k, left); else this.book.delete(k);
      this.applied += times;
      for (const [p, l] of waits) if (g.name(p) === m.to) l.push(e);
    }
    for (const [p, l] of waits) for (const [what, id, , atk, times] of l.slice(0, l.length - due(p).length)) if (what === 0) {
      const u = was.get(id);
      if (!u || this.safe(p, u)) this.gone += times; else hurt.set(id, (hurt.get(id) || 0) + times * doubleOf(g.num.atk[atk].dd));
    }
    for (const [id, u] of was) {
      const hp = doubleOf(u.hp), e = now.get(id), want = Math.max(0, hp - (hurt.get(id) || 0));
      if (Math.abs((e ? doubleOf(e.hp) : 0) - want) > 1e-9) this.wrong.push(`${id} had ${hp}, was hit for ${hurt.get(id) || 0} and has ${e ? doubleOf(e.hp) : 'died'}`);
    }
  }
  /** Is the unit at home in a land in truce? */
  safe(p, u) { const g = this.g, l = g.own(p, 'land'), on = (v) => v >= l.edge && v < l.edge + l.plot; return on(u.x) && on(u.z) && g.height - g.own(p, 'pace').awake >= g.read(WORLD + '/num').truce; }
  open() { return [...this.book.entries()]; }
}

/** The kinds of cause that may part a unit from the game's, each with how it is checked (see \`causeOf\`). */
export const CAUSES = ['blow', 'other', 'way', 'queue', 'foe'];

/**
 * A situation (game/situations.mjs) in the game and in lands that do T ticks a block, side by side: {kills: [game's, lands'] each [unit, killer plot, tick],
 * broken: [game's, lands'] each [plot, "part" or "station", tick], seized: [game's, lands'] each [taker, giver, goods, tick], stock, stations, parts: the plots
 * where they differ at the end, parted: the first tick and the cause of each unit that parts from the game's, refused, worst: a turn's fuel, late: turns
 * of fewer ticks, ledger, g, W}.
 */
export function beside(name, { T = 1, texts = TEXTS, ticks = null, moreFor = 0 } = {}) {
  const s = situation(name), W = s.world, g = new Lands(texts), out = { name, kills: [[], []], broken: [[], []], seized: [[], []], parted: new Map(), refused: [], late: 0, worst: 0, g, W };
  const su = g.setup(setupOf(W, s.owners, 1, undefined, { work: true }), { ticks: T });
  if (su.ending !== 0) throw new Error(su.text);
  const ledger = new Ledger(g), hits = [], hurt = W._damageUnit, waited = new Map(), end = ticks || s.ticks;
  W._damageUnit = function (t, amount, by, p) { hits.push([W.tickCount, t.id, amount]); return hurt.call(this, t, amount, by, p); };
  W.on('event', (e) => {
    if (e.kind === 'kill') out.kills[0].push([e.unitId, e.byPlotId, W.tickCount]);
    if (e.kind === 'destroyed') out.broken[0].push([e.plotId, e.what, W.tickCount]);
    if (e.kind === 'raid') out.seized[0].push([e.fromPlotId, e.toPlotId, e.items, W.tickCount]);
  });
  const block = g.block.bind(g), plots = [...g.owners.keys()], had = new Map();
  /** What stands on the land of plot p, and what it granted to whom. */
  const stands = (p) => ({ station: g.stations(p).length, part: g.own(p, 'parts').filter((x) => x[7] > 0).length });
  let at = 0;
  g.block = () => {
    for (const m of g.waiting) { const p = plots.find((q) => g.name(q) === m.to); if (!had.has(p)) had.set(p, stands(p)); }
    ledger.heard(block);
    for (const m of g.applied) {
      const p = plots.find((q) => g.name(q) === m.to), taker = plots.find((q) => g.name(q) === m.from), was = had.get(p), now = stands(p);
      for (const o of (g.own(p, 'owed/' + taker) || []).filter((x) => x[0] === g.height && m.value.some((e) => e[0] === 3 && e[2] === x[1]))) out.seized[1].push([taker, p, o[2], at]);
      for (const k of ['station', 'part']) for (let i = now[k]; i < was[k]; i++) out.broken[1].push([p, k, at]);
      had.set(p, now);
    }
  };
  for (let t = 0; t < end; t += T) {
    for (let k = t; k < t + T; k++) {
      for (const o of s.orders(W, k)) {
        const owner = W.plots[o.plot].ownerId;
        let why = null, r;
        try { if (o.craft) W.craft(owner, o.craft.recipe, o.craft.times); else if (o.equip) W.equipUnit(owner, o.equip.unit, o.equip.weapon); else W.orderUnits(owner, o.units, o.order); } catch (e) { why = e.message; }
        if (o.craft) r = g.craft(o.plot, o.craft.recipe, o.craft.times); else if (o.equip) r = g.equip(o.plot, o.equip.unit, o.equip.weapon); else r = g.order(o.plot, o.units, eraOrder(o.order));
        if ((why === null) !== (r.ending === 0)) out.refused.push([k, o.plot, o.order.type, why, r.text]);
      }
      for (const u of W.units.values()) waited.set(u.id, [u.x, u.z]);
      W.tick(1);
    }
    at = t + T;
    const r = g.tick();
    if (r.ending !== 0) throw new Error(`${name} tick ${t}: ${r.text} (line ${r.line})`);
    ledger.said(r);
    for (const x of r.runs) { out.worst = Math.max(out.worst, x.fuel); if (x.ticks < T) out.late++; }
    for (const e of r.result.ev) out.kills[1].push([e[1], e[2], t + T]);
    if (T === 1) compare(out, t + 1, hits, waited);
  }
  // a block more for what is said to be heard
  for (let i = 0; i < moreFor; i++) ledger.said(g.tick());
  const clean = (b) => JSON.stringify(Object.entries(b).filter(([, v]) => v > 0).sort());
  out.stock = [...g.owners.keys()].filter((p) => clean(g.stock(p).s) !== clean([...W.players.values()].find((x) => x.plotId === p).stock));
  out.stations = [...g.owners.keys()].filter((p) => clean(Object.fromEntries(g.stations(p).map((x) => [x.id, x.hp]))) !== clean(Object.fromEntries(W.plots[p].stations.map((x) => [x.id, Math.round(x.hp * 1000)]))));
  out.parts = [...g.owners.keys()].filter((p) => clean(Object.fromEntries(g.own(p, 'parts').filter((x) => x[7] > 0).map((x) => [x[0], x[7]]))) !== clean(Object.fromEntries(W.plots[p].parts.map((x) => [x.id, Math.round(x.hp * 1000)]))));
  return Object.assign(out, { ledger });
}
/** The first tick at which each unit is not where the game has it, or not as it was, and why. */
function compare(out, t, hits, waited) {
  const { g, W, parted } = out, E = g.units();
  for (const u of W.units.values()) {
    if (parted.has(u.id)) continue;
    const e = E.get(u.id), far = e ? Math.hypot(e.x / 1e4 - u.x, e.z / 1e4 - u.z) : 0, hp = e ? doubleOf(e.hp) : 0;
    if (!e || far > 0.02 || Math.abs(hp - u.hp) > 1e-9 || e.s !== u.state) parted.set(u.id, [t, causeOf(out, u, e, far, hp, t, hits, waited)]);
  }
  for (const id of E.keys()) if (!W.units.has(id) && !parted.has(id)) parted.set(id, [t, hits.some(([k, i]) => i === id && k >= t - 1) ? 'blow' : 'none']);
}
/**
 * WHY A UNIT PARTS FROM THE GAME'S, each cause seen in the state itself, 'none' when there is none (then something is wrong):
 *   blow   only its health differs, by what the game's hits of this very tick took: the land hears of them a block later
 *   other  only its health and what it does about it differ, by a blow of a unit that has parted before
 *   queue  the game's has not moved yet: it waits for a path in the one queue of the whole World; a land has a queue of its own
 *   way    it walks to a place beyond its land's frame, or after a unit of another's: in legs, or to where the unit was a block ago
 *   foe    a unit of another land within sight or on its ground has parted before, or moved in this tick: it is seen where it was a block ago
 */
function causeOf(out, u, e, far, hp, t, hits, waited) {
  const { g, W, parted } = out;
  if (!e) return 'none';
  const took = hits.filter(([k, i]) => i === u.id && k === t).reduce((n, h) => n + h[2], 0), sight = g.num.aggro / 1e4 + 1;
  if (far <= 0.02 && took > 0 && Math.abs(hp - Math.max(0, u.hp + took)) < 1e-6) return 'blow';
  if (Math.abs(hp - u.hp) > 1e-9) return g.applied.some((m) => m.value.some((x) => x[0] === 0 && x[1] === u.id && parted.has(x[2]))) ? 'other' : 'none';
  const was = waited.get(u.id), f = frameOf(g.num, u.plotId), side = g.num.world.plot + 2 * g.num.world.wild, order = u.order;
  if (far > 0.02 && was && was[0] === u.x && was[1] === u.z && t < 20) return 'queue';
  const beyond = (x, z) => x < f.x || z < f.z || x >= f.x + side || z >= f.z + side;
  if (e.g.length && (beyond(...e.g) || beyond(e.x, e.z))) return 'way';
  if (order.type === 'attack' && order.target.kind === 'unit') return 'way';
  const home = plotOrigin(u.plotId), size = g.num.world.plot / 1e4;
  const near = [...W.units.values()].filter((v) => v.plotId !== u.plotId && (Math.hypot(v.x - u.x, v.z - u.z) <= sight || (v.x >= home.x && v.z >= home.z && v.x < home.x + size && v.z < home.z + size)));
  if (near.some((v) => parted.has(v.id) || waited.get(v.id)?.[0] !== v.x || waited.get(v.id)?.[1] !== v.z)) return 'foe';
  return 'none';
}

/**
 * What a run of beside() says against what is expected of it, [] when all is as said. want: {off: ticks between a death, a wall broken or a seizure here and
 * in the game, at most; not: units that die in the game alone; also: here alone; far: {unit: ticks} for one that dies further from its time; more, fewer:
 * seizures [taker, giver] here and not in the game, and the other way; stock: plots whose goods differ at the end}. Whoever dies otherwise, and
 * whoever parts at all, must have a cause (causeOf); every blow is in the ledger, once.
 */
export function against(r, want) {
  const bad = [], { off, not = [], also = [], far = {}, more = [], fewer = [], stock = [] } = want;
  const here = new Map(r.kills[1].map((k) => [k[0], k])), game = new Map(r.kills[0].map((k) => [k[0], k]));
  const eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
  eq('who dies in the game alone', [...game.keys()].filter((id) => !here.has(id)).sort(), [...not].sort());
  eq('who dies here alone', [...here.keys()].filter((id) => !game.has(id)).sort(), [...also].sort());
  for (const [id, by, t] of r.kills[1]) if (game.has(id)) {
    const [, by0, t0] = game.get(id), apart = Math.abs(t - t0);
    if (by !== by0) bad.push(`${id} is killed by land ${by}, in the game by ${by0}`);
    if (apart > (far[id] || off)) bad.push(`${id} dies at ${t}, in the game at ${t0}`);
  }
  // each wall and each seizure of the game with the nearest of the lands' that is like it
  const pairs = (what, a, b, like, only, extra) => {
    const left = [...b], alone = [];
    for (const x of a) { const i = left.findIndex((y) => like(x, y) && Math.abs(x.at(-1) - y.at(-1)) <= off); if (i < 0) alone.push(x.slice(0, 2)); else left.splice(i, 1); }
    eq(what + ' of the game alone', alone, only); eq(what + ' of the lands alone', left.map((x) => x.slice(0, 2)), extra);
  };
  pairs('broken', r.broken[0], r.broken[1], (x, y) => x[0] === y[0] && x[1] === y[1], [], []);
  pairs('seized', r.seized[0], r.seized[1], (x, y) => x[0] === y[0] && x[1] === y[1] && JSON.stringify(x[2]) === JSON.stringify(y[2]), fewer, more);
  eq('stocks that differ', r.stock, stock); eq('stations that differ', r.stations, []); eq('parts that differ', r.parts, []);
  if (r.parted.size) {
    for (const [id, [t, why]] of r.parted) if (!CAUSES.includes(why)) bad.push(`${id} parts from the game's at tick ${t} without a cause`);
    for (const id of [...not, ...also]) if (!r.parted.has(id)) bad.push(`${id} dies otherwise and never parted`);
  }
  eq('blows applied and not said, or for another health', r.ledger.wrong, []); eq('blows said and never applied', r.ledger.open(), []);
  return bad;
}

/** The World of `crowd` (n settlers a land) as chain.world's input, the plots of \`some\` alone owned (absent: all 24). */
const worked = new Map();
export function crowdInput(n, some = null) {
  if (!worked.has(n)) { const s = crowd(n, { work: true }); worked.set(n, setupOf(s.world, s.owners, 1, undefined, { work: true })); }
  const x = worked.get(n);
  return some === null ? x : { ...x, owners: x.owners.map((o, p) => (some.includes(p) ? o : '')) };
}
/**
 * A land under siege in the box: lands of n settlers, the land of plot V with these buildings, and the settlers of the others already on its ground, armed.
 * at(plot, i): where the i-th of a land stands on V's ground, in its frame (null: at home). {g, V, plots (the others)}; the last block shows it all.
 */
export function besieged({ n = 3, V = 6, some = null, parts = [], stations = [], weapon = 2, texts = TEXTS, ticks = 10, lands = {}, at = (p, i) => [130000 + ((p * 37 + i * 13) % 220) * 1000, 130000 + ((p * 53 + i * 29) % 220) * 1000] } = {}) {
  const x = crowdInput(n, some), g = new Lands(texts), ok = (r) => { if (r.ending !== 0) throw new Error(r.text); };
  g.num = x.num;
  for (const [entry, y] of worldSteps(x, { ticks, lands })) ok(g.call(WORLD, entry, y, 'maker'));
  for (const [entry, y] of claimSteps(x)) {
    if (entry === 'seal') { for (const p of buildCalls(parts, x.num)) if (p.length) ok(g.call(CLAIMS, 'build', { own: true, plot: V, parts: p, stations: [] }, 'maker')); if (stations.length) ok(g.call(CLAIMS, 'build', { own: true, plot: V, parts: [], stations }, 'maker')); }
    if (entry === 'land') g.owners.set(y.plot, y.owner);
    ok(g.call(CLAIMS, entry, y, 'maker'));
  }
  if (g.wild) for (const [entry, y] of wildSteps(x, { ticks })) ok(g.call(WILD, entry, y, 'maker'));
  g.block();
  for (const p of g.owners.keys()) ok(g.turn(p));
  const f = frameOf(g.num, V), plots = [...g.owners.keys()].filter((p) => p !== V);
  for (const p of [V, ...plots]) {
    const q = frameOf(g.num, p);
    place(g, p, g.own(p, 'units').map((u, i) => { const o = p === V ? null : at(p, i); return { ...u, needs: u.needs.map(() => toD(100)), weapon, ...(o ? { x: f.x - q.x + o[0], z: f.z - q.z + o[1] } : {}) }; }));
  }
  g.block();
  return { g, V, plots };
}
/** The units of a land put where a test wants them, and what the land says of it to the others in \`out\` (land.era sayOut). */
export function place(g, p, units) {
  const q = frameOf(g.num, p), half = g.num.world.plot / 2, e = g.num.world.wild, on = (v) => v >= e && v < e + g.num.world.plot;
  g.put(p, 'units', units);
  const squares = [...new Set(units.filter((u) => !(on(u.x) && on(u.z))).map((u) => Math.floor((u.z + q.z) / half) * 16 + Math.floor((u.x + q.x) / half)))], heaps = (g.own(p, 'loot') || []).map((h) => [h.id, h.x, h.z]);
  g.put(p, 'out', squares.length + heaps.length ? { heaps, units: squares } : null);
  g.put(p, 'turn', { ...g.own(p, 'turn'), out: squares.length + heaps.length > 0 });
}
/** An order of a land's participant, which must be taken. */
export function sent(g, p, units, order) { const r = g.call(g.name(p), 'order', { units, order }, g.owners.get(p)); if (r.ending !== 0) throw new Error(r.text); return r; }
/** A message as another program's send() would bring it to a land, applied at once: what the box answers. */
export function tell(g, to, from, value, number = 1) {
  return g.call(g.name(to), LAND_INBOX.entry, null, null, LAND_INBOX.fuel, { block: g.height, carry: [], from, fuel: LAND_INBOX.fuel, number, payer: g.owners.get(to), value: canon(value) });
}
/** 600 parts, the game's most, over the whole ground of a land. */
export const walls = (sx, sz, angle, room) => Array.from({ length: 600 }, (_, k) => ['p' + (1000000 + k), 240000 + ((k % 25) - 12) * room, 240000 + (Math.floor(k / 25) - 12) * room, sx, sz, 0, 20000, angle(k), 1234567, 1234567, k % 9 === 0]);
