// The old game (sim/) as tape.js asks it: what a World of it shows, told as rows; what a call changes; and what is asked of it that is no call. record-game.mjs makes the recordings with it. It is the only
// file beside that one and rules-old.test.js that reads the game, and goes with sim/ (blockchain/CONTRACT.md, "Row 12c6", 12c6d).
import fs from 'node:fs';
import path from 'node:path';
import { threadId } from 'node:worker_threads';
import { World, isSolidPart, isSolidStation } from '../../sim/world.js';
import { GameHost } from '../../sim/host.js';
import { closestOnBox, cosSinDeg, partBox, stationBox, toLocal } from '../../sim/world-geom.js';
import { CONFIG, plotOrigin } from '../../sim/config.js';
import { NODES, PART, RULES, STATIONS, UNITS, partCost, partMaxHp } from '../../sim/rules.js';
import { bagNames } from '../../sim/units.js';
import { COMMANDS } from '../../sim/commands.js';
import { dhypot } from '../../sim/dmath.js';
import { inputSchema } from '../../server/tool-schemas.js';
import { NOTICE_TEXTS } from '../game/rules.js';
import { FINE, PARTED } from './tape.js';

const isObj = (v) => v !== null && typeof v === 'object', copy = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
const fine = (v) => Math.round(v * FINE) / FINE, spot = (q) => (q ? { x: fine(q.x), z: fine(q.z) } : null);
const same = (a, b) => { if (a === b) return true; if (!isObj(a) || !isObj(b) || Array.isArray(a) !== Array.isArray(b)) return false; const k = Object.keys(a); return k.length === Object.keys(b).length && k.every((x) => Object.hasOwn(b, x) && same(a[x], b[x])); };

// ---------------------------------------------------------------- what is shown
const unitRow = (W, u) => ({
  id: u.id, kind: u.kind, plotId: u.plotId, ownerId: u.ownerId, name: u.name, x: fine(u.x), z: fine(u.z), hp: u.hp, maxHp: u.maxHp, weapon: u.weapon, carry: { ...u.carry }, order: copy(u.order), state: u.state, needs: { ...u.needs },
  _retId: u._retId, _goal: spot(u._goal), _path: u._path ? u._path.map(spot) : null, _pathIdx: u._pathIdx, _care: u._care ? { acting: !!u._care.acting, bedId: u._care.bedId ?? null, kind: u._care.kind, need: u._care.need } : null, _careAt: u._care ? spot(W._careGoal(u, u._care)) : null,
  // is nothing under way: no care, no timer of one, no harvest?
  fresh: !(u._care || u._careHold > 0 || Object.keys(u._careCd).length || u._phase || u._harvestT),
});
const VIEW = {
  W: (W) => [{ id: 'W', reclaimRules: { ...W.reclaimRules } }],
  plots: (W) => W.plots.map(({ parts, stations, ...p }) => ({ ...p, stockpile: { ...p.stockpile } })),
  players: (W) => [...W.players.values()].map((p) => ({ id: p.id, name: p.name, pub: p.pub, plotId: p.plotId, stock: { ...p.stock }, stats: { ...p.stats }, online: p.online, offlineAt: p.offlineAt, attackedAt: p.attackedAt === -Infinity ? null : p.attackedAt, cap: W.players.has(p.id) && W.plots[p.plotId]?.ownerId === p.id ? W._cap(p.id) : null })),
  nodes: (W) => [...W.nodes.values()].map((n) => ({ ...n, blocks: W._nodeBlocks(n) })),
  regrow: (W) => [...W.regrow].map(([id, left]) => ({ id, left })),
  units: (W) => [...W.units.values()].map((u) => unitRow(W, u)),
  loot: (W) => W.loot.map((l) => ({ id: l.id, x: fine(l.x), z: fine(l.z), items: { ...l.items } })),
  shots: (W) => W.shots.map((s) => ({ id: s.id, ownerPlotId: s.ownerPlotId, _from: s._from })),
  offers: (W) => [...W.market.offers.values()].map((o) => ({ id: o.id, ...copy(o) })),
  blueprints: (W) => [...W.market.blueprints.values()].map((b) => ({ id: b.id, ...copy(b) })),
};
for (let p = 0; p < CONFIG.GRID ** 2; p++) for (const t of ['parts', 'stations']) VIEW[`${t}:${p}`] = (W) => W.plots[p][t].map((x) => ({ ...x, ...(x.size ? { size: [...x.size] } : {}) }));

// ---------------------------------------------------------------- what is asked
const none = (d) => (d > 1e-5 ? null : d); // (only what is near a tie is told: the tests ask no more)
/**
 * How near a cell of the walk grid is to a tie: the least distance, in units, between its centre and the edge of what a solid part or station of the land covers (its box grown by a unit's girth), as
 * the game's doubles have it. The game compares doubles, the lands integers of 1/10,000: a centre that lies on the edge falls to one side or the other.
 */
function tieOf(boxes, cx, cz) {
  const x = (cx + 0.5) * CONFIG.NAV_CELL, z = (cz + 0.5) * CONFIG.NAV_CELL; let best = Infinity;
  for (const b of boxes) {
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
const TIE = 3e-7, TOUCH = 1e-3;   // the width of a tie (lands-build.js), and boxesOverlap's own margin
const restTie = (q, others) => Math.min(Infinity, ...others.filter((s) => s !== q && Math.abs(s.y + s.sy - q.y) <= PART.SUPPORT_GAP + TIE).map((s) => Math.min(Math.abs(depth(partBox(s), partBox(q)) - TOUCH), Math.abs(Math.abs(s.y + s.sy - q.y) - PART.SUPPORT_GAP))));
const ASKS = {
  /** The walk grid of plot p, rows of cells: 0 free, 1 shut, 2 shut to others alone; and its cells that lie on an edge, [cx, cz, how near]. */
  grid(W, p) {
    const C = CONFIG.NAV_CELL, n = CONFIG.PLOT_SIZE / C, O = W.origins[p], plot = W.plots[p], boxes = [...plot.parts.filter(isSolidPart).map((q) => partBox(q)), ...plot.stations.filter((q) => isSolidStation(q)).map((q) => stationBox(q, STATIONS[q.type].size))], rows = [], ties = [];
    for (let cz = 0; cz < n; cz++) { let row = ''; for (let cx = 0; cx < n; cx++) { const x = O.x + (cx + 0.5) * C, z = O.z + (cz + 0.5) * C; row += W.nav.isBlocked(x, z, p) ? 1 : W.nav.isBlocked(x, z) ? 2 : 0; const d = boxes.length ? tieOf(boxes, cx, cz) : Infinity; if (d <= 1e-5) ties.push([cx, cz, d]); } rows.push(row); }
    return { rows, ties };
  },
  /** How near a part is to a tie about resting on one of `others`: one that is just deep enough under it, or just near enough to its foot. */
  restTie: (W, q, others) => none(restTie(q, others)),
  /**
   * How near an order of parts or of a station is to a tie, in units: the least that divides one of its boxes from touching a node, the stockpile or a unit just so (the game asks distance < radius of
   * doubles: 0.35 may be a hair less than 0.35), from overlapping what stands by just a thousandth, or a part from resting on what is under it.
   */
  orderTie(W, p, o) {
    const plot = W.plots[p], O = plotOrigin(p), boxes = o.type === 'place' ? o.parts.filter(isSolidPart).map((q) => partBox({ rot: 0, ...q })) : o.type === 'station' ? [stationBox(o, STATIONS[o.kind].size)] : o.type === 'plant' ? [{ x: o.x, z: o.z, hx: NODES[o.kind].radius, hz: NODES[o.kind].radius, rot: 0 }] : [];
    const round = [[plot.stockpile.x, plot.stockpile.z, 1.5], ...[...W.nodes.values()].filter((n) => n.plotId === p).map((n) => [n.x - O.x, n.z - O.z, Math.max(0.35, NODES[n.type].radius || 0, (NODES[n.type].size || 0) / 2)]), ...[...W.units.values()].map((u) => [u.x - O.x, u.z - O.z, UNITS[u.kind].radius])];
    let best = Infinity;
    for (const b of boxes) for (const [x, z, q] of round) best = Math.min(best, Math.abs(closestOnBox(x, z, b).dist - q));
    const solid = [...plot.stations.map((q) => stationBox(q, STATIONS[q.type].size)), ...(o.type === 'station' ? plot.parts.filter(isSolidPart).map((q) => partBox(q)) : [])];
    for (const b of boxes) for (const c of o.type === 'plant' ? [] : solid) best = Math.min(best, Math.abs(depth(b, c) - TOUCH));
    if (o.type === 'place') { const all = o.parts.map((q) => ({ rot: 0, ...q })); for (const a of all) if (a.y > 0.05) best = Math.min(best, restTie(a, [...plot.parts, ...all])); }
    return none(best);
  },
  /** The walk grid of the World, a row of cells a text, a cell a digit of base 36: 0 free, 1 shut, 2 + p shut to all but plot p. */
  cells(W) {
    const nav = W.nav, rows = [];
    for (let z = 0; z < nav.n; z++) { let row = ''; for (let i = z * nav.n; i < (z + 1) * nav.n; i++) { let v = nav.solid[i] ? 1 : 0; if (!v && nav.gate[i]) for (const [k, by] of nav.gateBy) if (by[i]) v = 2 + Number(k); row += v.toString(36); } rows.push(row); }
    return rows;
  },
  /** The first of the m - 1 points that cut a line over plot p in m, [x1, z1, x2, z2] from its corner in 1/10,000, that lies in a solid part; 0: none. */
  firstWall(W, p, [x1, z1, x2, z2], m) { const o = W.origins[p]; for (let i = 1; i < m; i++) if (W._solidPartAt(o.x + (x1 + ((x2 - x1) * i) / m) / 10000, o.z + (z1 + ((z2 - z1) * i) / m) / 10000)) return i; return 0; },
  /** What each part of plot p rests on, as the game finds what stands (sim/world.js _unsupported): 0 the ground, else 1 + the place of the part that was found to hold it; -1 nothing. */
  resting(W, p) {
    const parts = W.plots[p].parts, boxes = parts.map((q) => partBox(q)), on = parts.map((q) => (q.y <= 0.05 ? 0 : -1)), queue = on.flatMap((v, i) => (v === 0 ? [i] : []));
    for (let k = 0; k < queue.length; k++) { const j = queue[k]; for (let i = 0; i < parts.length; i++) if (on[i] < 0 && W._restsOn(parts[i], boxes[i], parts[j], boxes[j])) { on[i] = j + 1; queue.push(i); } }
    return on;
  },
};
const FUNCTIONS = {
  bagNames, partCost, partMaxHp,
  /** Of many at once: the length of each [x, z]; the cosine and the sine of each angle in degrees. */
  cosSinDeg: (list) => list.map((d) => ({ ...cosSinDeg(d) })), dhypot: (list) => list.map(([x, z]) => dhypot(x, z)),
  /** Would its server let these arguments of a tool by? */
  fits: (tool, args) => inputSchema(tool).safeParse(args).success,
  /** The walk grid of a World with these nodes and nothing else, [kind, x, z, plot]: rows of cells, 1 shut. */
  shutBy(nodes) {
    const w = new World({ seed: 1 }), C = CONFIG.NAV_CELL, n = w.nav.n; w.nodes = new Map(nodes.map(([type, x, z, plotId], i) => ['k' + i, { amount: NODES[type].amount, id: 'k' + i, max: NODES[type].amount, planted: false, plotId, type, x, z }])); w._rebuildNodeNav();
    return Array.from({ length: n }, (_, cz) => Array.from({ length: n }, (__, cx) => (w.nav.isBlocked((cx + 0.5) * C, (cz + 0.5) * C) ? 1 : 0)).join(''));
  },
};
const source = (f) => fs.readFileSync(new URL(`../../sim/${f}.js`, import.meta.url), 'utf8');
/** The text of an expression of literals from `at` (just after its opening bracket) to where the bracket closes, with \u0001 for whatever is worked out: 'Unit "\u0001" is not one of your units'. */
function textAt(src, at, era) {
  let out = '', depth = 0, any = false, i = at; const hole = () => { if (!out.endsWith('\u0001')) out += '\u0001'; };
  const literal = (q) => {
    any = true; i++;
    while (src[i] !== q) {
      if (src[i] === '\\') { out += src[i + 1] === 'n' ? '\n' : src[i + 1]; i += 2; continue; }
      if (q === '`' && src[i] === '$' && src[i + 1] === '{') { hole(); let d = 1; i += 2; while (d > 0) { const c = src[i]; if (c === '{') d++; else if (c === '}') d--; else if (c === '\'' || c === '`' || c === '"') { const kept = out; literal(c); out = kept; continue; } i++; } continue; }
      out += src[i++];
    }
    i++;
  };
  for (; i < src.length;) {
    const c = src[i]; if (depth === 0 && (c === ')' || (c === ',' && !era))) break;
    if (depth === 0 && (c === '`' || c === '"' || c === '\'')) { literal(c); continue; }
    if (c === '(' || c === '[' || c === '{') depth++; if (c === ')' || c === ']' || c === '}') depth--;
    if (c === '`' || c === '"' || c === '\'') { const kept = out; literal(c); out = kept; hole(); continue; }
    if (!/[\s+]/.test(c)) hole(); i++;
  }
  return any ? out : null;
}
function from(file, src, calls) { const out = []; for (const m of src.matchAll(calls)) { const text = textAt(src, m.index + m[0].length, false); if (text !== null) out.push({ file, line: src.slice(0, m.index).split('\n').length, text }); } return out; }
/** Data that is no answer to a call. */
const GIVEN = {
  commands: () => Object.keys(COMMANDS),
  /** The keys of the notices in its source, and those of the texts of ../game/rules.js that are in it. */
  notices() {
    const sim = ['needs', 'units', 'world'].map(source).join('\n'), keys = [/_notice\([\w.]+, (?:'([\w-]+)'|`([\w-]+):)/g, /giveUp\((?:'([\w-]+)'|`([\w-]+):)/g].flatMap((re) => [...sim.matchAll(re)].map((m) => m[1] || m[2]));
    return { keys, texts: Object.values(NOTICE_TEXTS).filter((t) => sim.includes(t)) };
  },
  /** The rules as its pages are told them. */
  rules: () => RULES,
  /** What it throws at a player: [{file, line, text}], \u0001 in a text for what is worked out. */
  throws: () => ['world', 'market', 'units', 'tools', 'commands', 'rules'].flatMap((f) => from(f + '.js', source(f), /(?<![\w.])(?:fail|new Error)\(/g)),
  /** Where the game scatters the nodes of the wild, strip by strip, and last of the crater. */
  strips() { const w = new World({ seed: 1 }); return [...w._wildStrips(), w._craterRect()].map((r) => ({ ...r })); },
};

// ---------------------------------------------------------------- one World
const diffRow = (a, b, out, table, id) => {
  for (const k of Object.keys(b)) {
    if (same(a[k], b[k])) continue;
    if (PARTED.has(k)) {
      const m = { ...a[k] }; for (const x of Object.keys(m)) if (!(x in b[k])) delete m[x]; for (const x of Object.keys(b[k])) m[x] = b[k][x];
      // (field by field where that gives the same order of the fields, else the whole)
      if (Object.keys(m).join() === Object.keys(b[k]).join()) { for (const x of new Set([...Object.keys(a[k]), ...Object.keys(b[k])])) if (a[k][x] !== b[k][x]) out.push([table, id, `${k}.${x}`, x in b[k] ? b[k][x] : null]); continue; }
    }
    out.push([table, id, k, b[k]]);
  }
};
export class Live {
  constructor(key) { const { scene, ...options } = JSON.parse(key.slice(6)); void scene; this.W = new World({ storage: null, ...options }); this.shown = new Map(); this.made = new Map(); this.ev = []; this.conns = []; this.W.on('event', (e) => { this.ev.push(['event', copy(e)]); }); }
  #real(table, id) {
    const W = this.W, [t, p] = table.split(':');
    const r = t === 'made' ? this.made.get(id) : p !== undefined ? W.plots[p][t].find((x) => x.id === id) : t === 'plots' ? W.plots[id] : t === 'loot' || t === 'shots' ? W[t].find((x) => x.id === id) : t === 'offers' || t === 'blueprints' ? W.market[t].get(id) : W[t].get(id);
    if (!r) throw new Error(`the old game: no ${id} in ${table}`); return r;
  }
  #plain(v) { if (!isObj(v)) return v; if ('$n' in v) return v.$n === '-0' ? -0 : v.$n === 'undefined' ? undefined : v.$n === 'function' ? () => {} : Number(v.$n); if ('$r' in v) return this.#real(...v.$r); if (Array.isArray(v)) return v.map((x) => this.#plain(x)); return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, this.#plain(x)])); }
  /** What a test wrote into the World itself. */
  #write(e) {
    const W = this.W;
    if (e[0] === '-') { const [, table, id] = e, [t, p] = table.split(':'); if (p !== undefined) W.plots[p][t] = W.plots[p][t].filter((x) => x.id !== id); else if (t === 'loot' || t === 'shots') W[t] = W[t].filter((x) => x.id !== id); else (t === 'offers' || t === 'blueprints' ? W.market : W)[t].delete(id); this.shown.get(table).delete(id); return; }
    if (e[0] === '+') { const [, table, id, row] = e; if (table === 'units') { const u = this.made.get(id); W.units.set(id, u); this.shown.get(table).set(id, unitRow(W, u)); for (const k of Object.keys(row)) if (!same(row[k], unitRow(W, u)[k])) this.#write([table, id, k, row[k]]); } else if (table === 'regrow') { W.regrow.set(id, row); this.shown.get(table).set(id, { id, left: row }); } else throw new Error('the old game: a test may not add to ' + table); return; }
    const [table, id, field, value] = e, v = this.#plain(value);
    if (table === 'regrow') { W.regrow.set(id, v); this.shown.get(table).get(id).left = v; return; }
    if (table === 'W') { W[field] = v; this.shown.get(table).get('W')[field] = copy(v); return; }
    if (['fresh', '_careAt', 'cap', 'blocks', '_care'].includes(field)) throw new Error(`the old game: a test may not write ${field}`);
    this.#real(table, id)[field] = isObj(v) ? structuredClone(v) : v; this.shown.get(table).get(id)[field] = copy(v);
  }
  #call(name, args) {
    const W = this.W, [on, what] = name.includes('.') ? name.split('.') : [null, name];
    if (name === 'begin') return undefined;
    if (name === 'lift') { const paths = W._processPaths; W._processPaths = function () { do paths.call(this); while (this._pathQueue.length); }; return undefined; }
    if (name === 'watch') { const [inner] = args, was = W[inner], me = this; W[inner] = function (...a) { me.ev.push([inner, inner === '_notice' ? { args: copy([a[0], a[1], a[2], a[3] ?? 20]), tick: W.tickCount, said: !(W._noticeAt.get(a[0] + ':' + a[1]) !== undefined && W.time < W._noticeAt.get(a[0] + ':' + a[1])) } : inner === 'placeParts' ? { args: copy([a[0], a[1]]), tick: W.tickCount } : { args: [a[0].id, a[1]], tick: W.tickCount }]); return was.apply(this, a); }; return undefined; }
    if (on === 'ask') return ASKS[what](W, ...args);
    if (on === 'host') {
      if (what === 'new') { this.host = new GameHost({ world: W, limits: args[0] }); return undefined; }
      if (what === 'open') { const c = this.conns.length; this.conns.push(this.host.open({ close() {}, send: (m) => this.ev.push(['to ' + c, copy(m)]) })); return undefined; }
      if (what === 'receive') { this.host.receive(this.conns[args[0]], args[1]); return undefined; }
      if (what === 'closed') { this.host.closed(this.conns[args[0]]); return undefined; }
      this.host.advance(args[0]); return undefined;
    }
    const at = on === 'market' ? W.market : on === 'nav' ? W.nav : W, r = at[what](...args);
    if (name === '_makeUnit') { this.made.set(r.id, r); return unitRow(W, r); }
    return r;
  }
  do(text) {
    const [name, args, edits = []] = JSON.parse(text), out = { adds: [], dels: [], dt: 0, events: this.ev = [], sets: [], value: null }, from = this.W.tickCount;
    for (const e of edits) this.#write(e);
    this.edited = edits; const given = args.map((a) => this.#plain(a));
    try { const r = this.#call(name, given), ref = isObj(r) && this.#rowOf(r); if (ref) out.ref = ref; else out.value = r instanceof Promise ? null : copy(r); } catch (e) { if (e instanceof ReferenceError || /^the old game: /.test(e.message)) throw e; out.error = e.message; if (e instanceof TypeError) out.type = 'TypeError'; }
    out.dt = this.W.tickCount - from; this.#look(out); return out;
  }
  #rowOf(r) { const W = this.W; if (W.players.get(r.id) === r) return ['players', r.id]; if (W.units.get(r.id) === r) return ['units', r.id]; if (W.nodes.get(r.id) === r) return ['nodes', r.id]; for (const p of W.plots) { if (p === r) return ['plots', p.id]; for (const t of ['parts', 'stations']) if (p[t].includes(r)) return [`${t}:${p.id}`, r.id]; } return null; }
  /** What is shown otherwise than after the last call. */
  #look(out) {
    for (const [table, view] of Object.entries(VIEW)) {
      const rows = view(this.W), was = this.shown.get(table) || new Map(), now = new Map(rows.map((r) => [r.id, r])), fresh = [];
      if (now.size !== rows.length) throw new Error('the old game: two rows of one id in ' + table);
      for (const id of was.keys()) if (!now.has(id)) out.dels.push([table, id]);
      for (const [id, r] of now) { const w = was.get(id); if (w) diffRow(w, r, out.sets, table, id); else if (table === 'W') out.sets.push(['W', 'W', 'reclaimRules', r.reclaimRules]); else fresh.push(r); }
      if (fresh.length) { if ([...now.keys()].slice(-fresh.length)[0] !== fresh[0].id) throw new Error('the old game: a row of ' + table + ' came between others'); out.adds.push([table, columns(fresh)]); }
      this.shown.set(table, now);
    }
    out.sets = out.sets.map(([t, id, f, v]) => (t === 'regrow' ? [t, id, 'left', v] : [t, id, f, v]));
  }
}
/** Rows told field by field, a field of one value once: tape.js rowsOf. */
function columns(rows) { const all = [...new Set(rows.flatMap((r) => Object.keys(r)))]; for (const r of rows) for (const k of all) if (!(k in r)) r[k] = null; return Object.fromEntries(all.map((k) => { const l = rows.map((r) => r[k]); return [k, k !== 'id' && l.every((v) => same(v, l[0])) ? { all: l[0] } : l]; })); }


export function askedOf(text) { const [name, args] = JSON.parse(text); return copy(FUNCTIONS[name](...args)); }
export function givenOf(name) { const [what, ...args] = name.split(' '); return copy(GIVEN[what](...args)); }

// Preloaded into a test (node --import) with ERAFABER_OLD_GAME=live, tape.js asks the live game; ERAFABER_OLD_LOG: the folder where what is asked is written down, World by World.
if (process.env.ERAFABER_OLD_GAME === 'live') {
  const dir = process.env.ERAFABER_OLD_LOG; let n = 0, others = null;
  const book = (first) => { const f = fs.openSync(path.join(dir, `${process.pid}-${threadId}-${n++}`), 'a'); fs.writeSync(f, JSON.stringify({ user: process.env.ERAFABER_OLD_USER, ...first }) + '\n'); return f; };
  const other = (key, text) => { if (dir) fs.writeSync(others ??= book({}), JSON.stringify([key, text]) + '\n'); };
  globalThis[Symbol.for('erafaber.old-game')] = {
    asked(text) { other('asked ' + JSON.parse(text)[0], text); return askedOf(text); }, given(name) { other('given ' + name, ''); return givenOf(name); },
    open(key) { const L = new Live(key), f = dir ? book({ key }) : null; return { do(text) { if (f !== null) fs.writeSync(f, text + '\n'); return L.do(text); } }; },
  };
}
