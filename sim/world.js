// Authoritative world state (contract: SPEC.md, "sim/world.js"): players and their lands,
// parts, stations, stock, nodes, persistence. Unit simulation (orders, combat, shots, loot)
// lives in units.js and is mixed into World.prototype.
//
// Simulation module: deterministic and portable (NOTES.md "Determinism"). It imports nothing
// from Node, never reads the wall clock and draws randomness only from the seeded Rng. The
// world advances in whole ticks of 1/CONFIG.TICK_HZ s; storage and AI-secret generation are
// injected by the host (server/index.js, tests, the browser).
import { Emitter } from './emitter.js';
import { CONFIG, CRATER_PLOT, WORLD_SIZE, plotOrigin, plotAt } from './config.js';
import {
  MATERIALS, PART_MATERIALS, SHAPES, PART, MAX_TOP, partCost, partMaxHp, NODES, START, WILD, UNITS, TRUCE,
  STATIONS, storageCap, RECIPES, eraOf, toolTier, bagTotal, bagMissing, bagAdd, bagSub, bagScale, bagText,
  NEED_KINDS,
} from './rules.js';
import { NavGrid } from './nav.js';
import { Market } from './market.js';
import { partBox, stationBox, boxCorners, boxAabb, boxesOverlap, circleHitsBox, pointInBox, rotVec, Rng, round3, dist, strCmp,
  collapseWs, trimWs, trimEndWs, asciiLower } from './world-geom.js';
import { dhypot } from './dmath.js';
import { unitMethods, takeUpTo } from './units.js';
import { needMethods, isWaterNode, isWaterStation } from './needs.js';

export const GAME_NAME = 'Erafaber';

const PS = CONFIG.PLOT_SIZE;
const PLOT_COUNT = CONFIG.GRID * CONFIG.GRID;
const SAVE_VERSION = 2;
// Features added to version-2 saves after the first release; a save without one is migrated in load().
// 'tick': fixed ticks (`tick` count), exact unit state with internals, shots, path queue, notice
// cooldowns, presence in game time, market createdAt in game time.
const SAVE_FEATURES = ['needs', 'tick'];
/** Length of one tick in seconds: the only dt the simulation ever uses. */
export const TICK_DT = 1 / CONFIG.TICK_HZ;
const STOCKPILE_R = 1.5;          // free radius around the stockpile spot
const ONLINE_TOUCH_S = 300;       // an MCP call keeps the land online this long
const NODE_SPACING = 1.6;
const NODE_MIN_R = 0.3;           // even walkable nodes (reeds, clay) cannot be built over
/** Radius of ground a node occupies for building: its collision radius, or half its size (a pond). */
const nodeFootR = (type) => Math.max(NODE_MIN_R, NODES[type]?.radius || 0, (NODES[type]?.size || 0) / 2);
const GROUND_EPS = 0.05;
const SOLID_GRID = 2;             // cell size of the per-plot solid-part index (shots, rays)
const SOLID_CELLS = Math.ceil(PS / SOLID_GRID);
const MAX_Y = Math.max(...Object.values(MAX_TOP));
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const PART_FIELDS = ['shape', 'material', 'x', 'y', 'z', 'sx', 'sy', 'sz', 'rot', 'gate', 'color'];
// Banner colours: 24 saturated colours, 15 degrees of hue apart (no near-white: pale ones read as
// the grey of a free land). They are listed in land order (plot ids without the crater) and were
// arranged so that lands touching each other, diagonals included, are at least 60 degrees apart.
export const LAND_COLORS = ['#3e69ea', '#49dc18', '#2323e7', '#18dcab', '#bf3eea', '#ea3e69', '#dcab18', '#e72385',
  '#6bc115', '#e78523', '#18dc49', '#18abdc', '#2385e7', '#8523e7', '#ea693e', '#ea3ebf', '#abdc18', '#e72323',
  '#c1c115', '#15c115', '#693eea', '#15c16b', '#e723e7', '#15c1c1'];
export function landColor(plotId) { return LAND_COLORS[(plotId > CRATER_PLOT ? plotId - 1 : plotId) % LAND_COLORS.length]; }
const NOTICE_PRUNE_S = 5;         // how often expired notice cooldowns are dropped
// The stockpile is a pile of real goods: moving it is not a free dodge against raids.
export const STOCKPILE_MOVE = {
  COOLDOWN_S: 120,                // game seconds between two moves of the same land's stockpile
  FOREIGN_NEAR: 12,               // refused while a foreign unit is on the land or this close to it
  AFTER_ATTACK_S: 60,             // refused this long after the land was raided or attacked
};
// Land reclaim: a land with parts or stations is freed only after a long absence; when no land
// is free, a new player may take the land whose owner has been away longest (at least
// FULL_MIN_MS). Measured in game time (the simulation has no wall clock): it runs at real speed
// while the world runs and stops while nobody runs it.
// The periodic reclaim is a rule of the simulation: World._step runs it every EVERY_TICKS ticks
// with the thresholds in world.reclaimRules (state: saved and hashed; changed only by the
// setReclaimRules command), never from a host timer.
export const RECLAIM = {
  EMPTY_MS: 30 * 60 * 1000,
  BUILT_MS: 7 * 24 * 3600 * 1000,
  EVERY_TICKS: 60 * CONFIG.TICK_HZ,   // once per game minute
  FULL_MIN_MS: 24 * 3600 * 1000,
};
// Planted trees must keep this distance from every other blocking node, so a ring of trees can
// never close a gap: two blocked discs (radius + unit inflation 0.3) leave >= 1.5 to walk through.
export const PLANT_SPACING = 2 * (NODES.tree.radius + 0.3) + 1.5;
// A part resting on the tip of a cone/pyramid/sphere must be centred on it (within this distance).
const POINT_SUPPORT_R = 0.25;
// A wedge supports only along its high edge (a strip this deep at the -z edge, before rotation).
const WEDGE_RIDGE = 0.3;

// ---------- validation helpers ----------

function fail(msg) { throw new Error(msg); }
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const given = (v) => v !== undefined && v !== null;
// a player's public key as the host passes it (sim/auth.js: 64 hex chars; tests use short names)
const validPub = (v) => typeof v === 'string' && /^[\x21-\x7e]{1,200}$/.test(v);
// the token of a save made before public keys: proof of ownership until the player is claimed
const validLegacyToken = (v) => typeof v === 'string' && /^[\x21-\x7e]{8,200}$/.test(v);
function num(v, min, max, label) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) fail(`${label} must be a number from ${min} to ${max} (got ${JSON.stringify(v)})`);
  return v;
}
function str(v, maxLen, label) {
  if (typeof v !== 'string') fail(`${label} must be a string`);
  // eslint-disable-next-line no-control-regex
  const s = trimWs(v.replace(/[\u0000-\u001f\u007f]/g, ' '));
  if (s.length > maxLen) fail(`${label} is too long (${s.length} chars, max ${maxLen})`);
  return s;
}
function hex(v, label) {
  if (typeof v !== 'string' || !HEX_RE.test(v)) fail(`${label} must be a colour like "#ff8800" (got ${JSON.stringify(v)})`);
  return v.toLowerCase();
}
/** { emptyMs, builtMs }: finite numbers >= 0 (0 = never); a missing or invalid one keeps `d`'s. */
function validReclaimRules(r, d) {
  const ok = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  return { emptyMs: ok(r?.emptyMs) ? r.emptyMs : d.emptyMs, builtMs: ok(r?.builtMs) ? r.builtMs : d.builtMs };
}
const NAME_MAX = 20;
/**
 * The canonical form of a player name: no control characters, white space collapsed to single
 * spaces, no space at either end, at most NAME_MAX characters. Idempotent (cleanName(cleanName(x))
 * === cleanName(x)), so a saved name loads unchanged.
 */
function cleanName(name) {
  if (typeof name !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return trimEndWs(trimWs(collapseWs(name.replace(/[\u0000-\u001f\u007f]/g, ''))).slice(0, NAME_MAX));
}
export const isSolidPart = (p) => p.y < PART.SOLID_MAX_Y && p.y + p.sy > PART.SOLID_MIN_Y;
export const isSolidStation = (st) => STATIONS[st.type]?.solid !== false;
function costOfParts(parts) {
  const cost = {};
  for (const p of parts) cost[p.material] = (cost[p.material] || 0) + partCost(p);
  return cost;
}

// ---------- World ----------

export class World extends Emitter {
  // storage: { read() → string|null, write(text), backup(suffix) } (sim/storage.js), null = no persistence.
  // newSecret: () → fresh secret string for a new player's aiSecret (the bearer token of the
  // Node server's HTTP MCP endpoint; index.js uses node:crypto). The default is a deterministic
  // counter, fine for tests and never for a public server. A player is identified by its public
  // key (player.pub, checked by the host through sim/auth.js), which is not a secret.
  // reclaim: { emptyMs, builtMs } thresholds of the periodic land reclaim for a new world (a
  // loaded save keeps its own; see setReclaimRules).
  constructor({ storage = null, seed = 1, newSecret = null, reclaim = null, ...rest } = {}) {
    super();
    if ('dataFile' in rest) throw new Error('World: dataFile was replaced by storage (fileStorage(path) from server/storage.js)');
    if ('now' in rest) throw new Error('World: the wall clock was removed; presence and reclaim use game time');
    if ('newToken' in rest) throw new Error('World: tokens were replaced by public keys (join(name, pub)) and newSecret (the AI secret)');
    this.storage = storage;
    this.seed = seed;
    this._reclaimDefaults = validReclaimRules(reclaim ?? {}, { emptyMs: RECLAIM.EMPTY_MS, builtMs: RECLAIM.BUILT_MS });
    let secretN = 0;
    this._newSecret = typeof newSecret === 'function' ? newSecret : () => `secret-${seed}-${++secretN}`;
    this.origins = Array.from({ length: PLOT_COUNT }, (_, i) => plotOrigin(i));
    this.nav = new NavGrid({ size: WORLD_SIZE, cell: CONFIG.NAV_CELL });
    this.market = new Market({
      getStock: (pid) => this.players.get(pid)?.stock ?? {},
      getCap: (pid) => this._cap(pid),
      getName: (pid) => this.players.get(pid)?.name ?? '?',
      findPlayerByName: (name) => this.findPlayerByName(name)?.id ?? null,
      newId: (prefix) => this._id(prefix),
      stockChanged: (pid) => this._landChanged(pid),
      time: () => this.time,
    });
    this.market.on('change', () => this.emit('market'));
    this._reset();
    this._generateWild();
  }

  /** Game time in seconds, derived from the tick number (never accumulated). */
  get time() { return this.tickCount / CONFIG.TICK_HZ; }

  _reset() {
    this.tickCount = 0;
    this.reclaimRules = { ...this._reclaimDefaults };
    this.nextId = 1;
    this.rng = new Rng(this.seed);
    this.players = new Map();        // id -> player
    this.byPub = new Map();          // public key -> player
    this.bySecret = new Map();       // aiSecret -> player
    this.byLegacyToken = new Map();  // old save's token -> keyless player still to be claimed
    this.plots = Array.from({ length: PLOT_COUNT }, (_, i) => this._emptyPlot(i));
    this.nodes = new Map();          // id -> node (public object)
    this.regrow = new Map();         // nodeId -> seconds left
    this.units = new Map();          // id -> unit (public fields + _internals)
    this.shots = [];
    this.loot = [];
    this._solidGrid = this.plots.map(() => null);
    this._partById = new Map();      // partId -> { plotId, part }
    this._stationById = new Map();   // stationId -> { plotId, station }
    this._wanderT = new Array(PLOT_COUNT).fill(0);
    this._pathQueue = [];
    this._noticeAt = new Map();      // `${playerId}:${key}` -> game time until which it is muted
    this._noticePruneT = 0;
    // change notifications, emitted once at the end of every tick (outputs, not simulation state)
    this._plotDirty = new Set();
    this._landDirty = new Set();
    this._nodesDirty = new Map();
    this._hpDirty = new Map();       // part/station id -> [plotId, id, hp] (sent as a small 'hp' event)
    for (let i = 0; i < PLOT_COUNT; i++) this.nav.setGroup(`plot:${i}`, []);
    this.nav.setGroup('nodes', []);
  }

  _id(prefix) { return `${prefix}${this.nextId++}`; }

  _emptyPlot(id) {
    return { id, ownerId: null, ownerName: null, name: id === CRATER_PLOT ? 'Cratera' : '', description: '',
      color: '#7f7f7f', stockpile: { x: PS / 2, z: PS / 2 }, parts: [], stations: [], truce: false, era: eraOf({}),
      public: id === CRATER_PLOT };
  }

  // ---------- node generation ----------

  _newNode(type, x, z, plotId, { planted = false, amount } = {}) {
    const def = NODES[type];
    const node = { id: this._id('n'), type, x: round3(x), z: round3(z), amount: amount ?? def.amount, max: def.amount,
      plotId, planted };
    this.nodes.set(node.id, node);
    return node;
  }

  // Scatter `counts` nodes inside the world rectangle, away from other nodes and `avoid(x,z)`.
  _scatter(counts, rect, plotId, avoid = null) {
    const placed = [];
    const near = [...this.nodes.values()].filter((n) => n.x > rect.x0 - 2 && n.x < rect.x1 + 2 && n.z > rect.z0 - 2 && n.z < rect.z1 + 2);
    for (const [type, count] of Object.entries(counts)) {
      for (let k = 0; k < count; k++) {
        for (let attempt = 0; attempt < 80; attempt++) {
          const x = this.rng.range(rect.x0, rect.x1), z = this.rng.range(rect.z0, rect.z1);
          if (near.some((n) => dist(n.x, n.z, x, z) < NODE_SPACING)) continue;
          if (avoid && avoid(x, z)) continue;
          const node = this._newNode(type, x, z, plotId);
          near.push(node);
          placed.push(node);
          break;
        }
      }
    }
    return placed;
  }

  /** Rectangles (world coords) of the wild strip segments, in generation order. */
  _wildStrips() {
    const W = CONFIG.WILD, step = PS + W, m = 1.2, out = [];
    for (let a = 0; a <= CONFIG.GRID; a++) {
      for (let b = 0; b < CONFIG.GRID; b++) {
        // vertical strip segment (between columns) and horizontal strip segment (between rows)
        out.push({ x0: a * step + m, x1: a * step + W - m, z0: W + b * step + m, z1: W + b * step + PS - m });
        out.push({ x0: W + b * step + m, x1: W + b * step + PS - m, z0: a * step + m, z1: a * step + W - m });
      }
    }
    return out;
  }

  _craterRect() {
    const o = this.origins[CRATER_PLOT];
    return { x0: o.x + 2, x1: o.x + PS - 2, z0: o.z + 2, z1: o.z + PS - 2 };
  }

  _generateWild() {
    for (const r of this._wildStrips()) this._scatter(WILD.PER_STRIP, r, null);
    this._scatter(WILD.CRATER, this._craterRect(), CRATER_PLOT);
    this._rebuildNodeNav();
  }

  /** Does the node block movement? Solid types do, except a planted tree while it is a sapling/stump. */
  _nodeBlocks(n) {
    return (NODES[n.type]?.radius || 0) > 0 && !(n.planted && n.amount <= 0);
  }

  _rebuildNodeNav() {
    const shapes = [];
    for (const n of this.nodes.values()) {
      if (this._nodeBlocks(n)) shapes.push({ type: 'circle', x: n.x, z: n.z, r: NODES[n.type].radius });
    }
    this.nav.setGroup('nodes', shapes);
  }

  // ---------- persistence ----------

  load() {
    if (!this.storage) return false;
    const text = this.storage.read();
    if (text === null || text === undefined) return false;
    let data;
    try {
      data = JSON.parse(text);
    } catch (err) {
      try { this.storage.backup('.corrupt'); } catch { /* ignore */ }
      console.error(`[world] could not read the save (${err.message}); moved aside with suffix .corrupt, starting fresh`);
      return false;
    }
    if (!isObj(data) || data.version !== SAVE_VERSION) {
      try { this.storage.backup('.v1.bak'); } catch { /* ignore */ }
      console.error(`[world] the save is not a version ${SAVE_VERSION} save; moved aside with suffix .v1.bak, starting fresh`);
      return false;
    }
    this.loadState(data);
    return true;
  }

  /** Replaces the whole state with a snapshot (the object save() writes, see snapshot()). */
  loadState(data) {
    if (!isObj(data)) throw new Error('loadState: data must be an object');
    const features = Array.isArray(data.features) ? data.features : [];
    const exact = features.includes('tick');   // saves before fixed ticks: rounded units, real-time stamps
    this._reset();
    this.seed = Number.isFinite(data.seed) ? data.seed : this.seed;
    this.tickCount = Number.isInteger(data.tick) && data.tick >= 0 ? data.tick
      : Number.isFinite(data.time) && data.time > 0 ? Math.round(data.time * CONFIG.TICK_HZ) : 0;
    if (Number.isInteger(data.rng)) this.rng.state = data.rng >>> 0;
    if (isObj(data.reclaim)) this.reclaimRules = validReclaimRules(data.reclaim, this.reclaimRules);
    let maxId = 0;
    const seeId = (id) => { const n = parseInt(String(id).replace(/^\D+/, ''), 10); if (n > maxId) maxId = n; };
    const finite = (v, d = 0) => (Number.isFinite(v) ? v : d);
    const stamp = (v) => (Number.isFinite(v) ? v : -Infinity);   // saved as null when never
    const keepHp = (v, max) => (Number.isFinite(v) && v > 0 ? Math.min(max, v) : max);

    for (const p of Array.isArray(data.plots) ? data.plots : []) {
      if (!isObj(p) || !Number.isInteger(p.id) || p.id < 0 || p.id >= PLOT_COUNT) continue;
      const plot = this.plots[p.id];
      plot.ownerId = typeof p.ownerId === 'string' ? p.ownerId : null;
      plot.ownerName = typeof p.ownerName === 'string' ? p.ownerName : null;
      if (typeof p.name === 'string') plot.name = p.name.slice(0, 40);
      if (typeof p.description === 'string') plot.description = p.description.slice(0, 300);
      if (typeof p.color === 'string' && HEX_RE.test(p.color)) plot.color = p.color;
      if (isObj(p.stockpile)) plot.stockpile = { x: finite(p.stockpile.x, PS / 2), z: finite(p.stockpile.z, PS / 2) };
      plot.truce = !!p.truce;
      for (const raw of Array.isArray(p.parts) ? p.parts : []) {
        if (!isObj(raw) || typeof raw.id !== 'string') continue;
        try {
          const part = this._validPart(Object.fromEntries(PART_FIELDS.map((k) => [k, raw[k]])), 0);
          part.id = raw.id;
          part.maxHp = partMaxHp(part);
          part.hp = keepHp(raw.hp, part.maxHp);
          plot.parts.push(part);
          seeId(part.id);
        } catch { /* drop invalid part */ }
      }
      for (const s of Array.isArray(p.stations) ? p.stations : []) {
        if (!isObj(s) || typeof s.id !== 'string' || !Object.hasOwn(STATIONS, s.type)) continue;
        const st = { id: s.id, type: s.type, x: finite(s.x, 12), z: finite(s.z, 12), rot: [0, 90, 180, 270].includes(s.rot) ? s.rot : 0,
          hp: keepHp(s.hp, STATIONS[s.type].hp) };
        if (s.type === 'sign') st.text = typeof s.text === 'string' ? s.text.slice(0, 80) : '';
        plot.stations.push(st);
        seeId(st.id);
      }
    }
    for (const s of Array.isArray(data.players) ? data.players : []) {
      if (!isObj(s) || typeof s.id !== 'string') continue;
      if (!Number.isInteger(s.plotId) || s.plotId < 0 || s.plotId >= PLOT_COUNT || this.plots[s.plotId].ownerId !== s.id) continue;
      // a snapshot without secrets (stateHash input) gets fresh AI secrets. A save from before
      // public keys (it has `token`, no `pub`) loads with pub null and keeps that token as
      // `legacyToken` (a secret, saved until used): the next join with a key that also proves the
      // old token claims the player once (see join). Never by name alone.
      const pub = validPub(s.pub) && !this.byPub.has(s.pub) ? s.pub : null;
      const oldToken = s.legacyToken ?? s.token;
      const legacyToken = !pub && validLegacyToken(oldToken) && !this.byLegacyToken.has(oldToken) ? oldToken : null;
      const secret = typeof s.aiSecret === 'string' && s.aiSecret && !this.bySecret.has(s.aiSecret) ? s.aiSecret : this._freshSecret();
      // a canonical saved name is kept verbatim (it was made by cleanName/_uniqueName)
      const name = typeof s.name === 'string' && s.name && cleanName(s.name) === s.name ? s.name : cleanName(s.name) || 'Player';
      const player = this._newPlayer(s.id, pub, secret, name, s.plotId);
      player.legacyToken = legacyToken;
      for (const [k, v] of Object.entries(isObj(s.stock) ? s.stock : {})) if (Object.hasOwn(MATERIALS, k) && Number.isInteger(v) && v > 0) player.stock[k] = v;
      if (isObj(s.stats)) for (const k of Object.keys(player.stats)) player.stats[k] = finite(s.stats[k]);
      player.lastTouch = stamp(s.lastTouch);
      player.lastSeen = finite(s.lastSeen, this.time);
      if (exact) {
        player.online = !!s.online;
        player.offlineAt = Number.isFinite(s.offlineAt) ? s.offlineAt : null;
      }
      player.stockpileMovedAt = stamp(s.stockpileMovedAt);
      player.attackedAt = stamp(s.attackedAt);
      this.players.set(player.id, player);
      if (player.pub) this.byPub.set(player.pub, player);
      this.bySecret.set(player.aiSecret, player);
      if (player.legacyToken) this.byLegacyToken.set(player.legacyToken, player);
      this.plots[s.plotId].ownerName = player.name;
      seeId(player.id);
    }
    for (const plot of this.plots) {
      if (plot.ownerId && !this.players.has(plot.ownerId)) { plot.ownerId = null; plot.ownerName = null; }
    }
    if (Array.isArray(data.nodes)) {
      this.nodes.clear();
      for (const n of data.nodes) {
        if (!isObj(n) || typeof n.id !== 'string' || !Object.hasOwn(NODES, n.type) || !Number.isFinite(n.x) || !Number.isFinite(n.z)) continue;
        const max = NODES[n.type].amount;
        this.nodes.set(n.id, { id: n.id, type: n.type, x: n.x, z: n.z, amount: Math.max(0, Math.min(max, Math.floor(finite(n.amount, max)))),
          max, plotId: Number.isInteger(n.plotId) ? n.plotId : null, planted: !!n.planted });
        seeId(n.id);
      }
    }
    for (const [id, t] of Array.isArray(data.regrow) ? data.regrow : []) {
      if (this.nodes.has(id) && Number.isFinite(t)) this.regrow.set(id, t);
    }
    for (const n of this.nodes.values()) if (n.amount === 0 && !this.regrow.has(n.id)) this.regrow.set(n.id, NODES[n.type].regrowS);
    for (const u of Array.isArray(data.units) ? data.units : []) {
      if (!isObj(u) || typeof u.id !== 'string' || !Object.hasOwn(UNITS, u.kind) || !UNITS[u.kind]?.hp) continue;
      if (!Number.isInteger(u.plotId) || !this.plots[u.plotId]?.ownerId || !Number.isFinite(u.x) || !Number.isFinite(u.z)) continue;
      const unit = this._makeUnit(u.kind, u.plotId, u.x, u.z, typeof u.name === 'string' ? u.name.slice(0, 30) : 'Settler', u.id);
      unit.angle = finite(u.angle);
      unit.hp = keepHp(u.hp, unit.maxHp);
      if (u.kind === 'settler' && (u.weapon === 'bow' || u.weapon === 'crossbow')) unit.weapon = u.weapon;
      for (const [k, v] of Object.entries(isObj(u.carry) ? u.carry : {})) if (Object.hasOwn(MATERIALS, k) && Number.isInteger(v) && v > 0) unit.carry[k] = v;
      try { unit.order = this._validOrder(u.order); } catch { unit.order = { type: 'idle' }; }
      // units saved before needs existed start at NEEDS.START (set by _makeUnit)
      for (const k of NEED_KINDS[unit.kind] || []) if (isObj(u.needs) && Number.isFinite(u.needs[k])) unit.needs[k] = Math.max(0, Math.min(100, u.needs[k]));
      if (exact) {
        if (typeof u.state === 'string' && u.state.length <= 20) unit.state = u.state;
        this._loadUnitSim(unit, u.sim);
      }
      this.units.set(unit.id, unit);
      seeId(unit.id);
    }
    for (const id of Array.isArray(data.pathQueue) ? data.pathQueue : []) {
      const u = this.units.get(id);
      if (u?._pathQueued && !this._pathQueue.includes(id)) this._pathQueue.push(id);
    }
    for (const u of this.units.values()) if (u._pathQueued && !this._pathQueue.includes(u.id)) u._pathQueued = false;
    for (const l of Array.isArray(data.loot) ? data.loot : []) {
      if (!isObj(l) || typeof l.id !== 'string' || !isObj(l.items) || !Number.isFinite(l.x) || !Number.isFinite(l.z)) continue;
      const items = {};
      for (const [k, v] of Object.entries(l.items)) if (Object.hasOwn(MATERIALS, k) && Number.isInteger(v) && v > 0) items[k] = v;
      if (Object.keys(items).length) this.loot.push({ id: l.id, x: l.x, z: l.z, items, _ttl: finite(l.ttl, UNITS.LOOT_TTL_S) });
      seeId(l.id);
    }
    const SHOT_NUMS = ['x', 'z', '_vx', '_vz', '_speed', '_left', '_dmg', '_vsParts'];
    for (const s of Array.isArray(data.shots) ? data.shots : []) {
      if (!isObj(s) || typeof s.id !== 'string' || !SHOT_NUMS.every((k) => Number.isFinite(s[k]))) continue;
      if (!['unit', 'part', 'station'].includes(s._tKind) || typeof s._tId !== 'string') continue;
      this.shots.push({ id: s.id, x: s.x, z: s.z, ownerPlotId: Number.isInteger(s.ownerPlotId) ? s.ownerPlotId : null,
        _vx: s._vx, _vz: s._vz, _speed: s._speed, _left: s._left, _dmg: s._dmg, _vsParts: s._vsParts,
        _from: typeof s._from === 'string' ? s._from : null, _tKind: s._tKind, _tId: s._tId,
        _tPlot: Number.isInteger(s._tPlot) ? s._tPlot : null });
      seeId(s.id);
    }
    if (Array.isArray(data.wanderT)) for (let i = 0; i < PLOT_COUNT; i++) this._wanderT[i] = finite(data.wanderT[i]);
    for (const e of Array.isArray(data.notices) ? data.notices : []) {
      if (Array.isArray(e) && typeof e[0] === 'string' && Number.isFinite(e[1])) this._noticeAt.set(e[0], e[1]);
    }
    this._noticePruneT = finite(data.noticePruneT);
    if (isObj(data.market)) {
      try { this.market.load(data.market); } catch (e) { console.error('[world] market data ignored:', e.message); }
      for (const bp of data.market.blueprints || []) seeId(bp?.id);
      for (const o of data.market.offers || []) seeId(o?.id);
      // createdAt used to be epoch ms: older offers become "created at 0" (their ids keep their order)
      if (!exact) for (const o of this.market.offers.values()) o.createdAt = 0;
    }
    this.nextId = Math.max(Number.isInteger(data.nextId) ? data.nextId : 1, maxId + 1);
    for (let i = 0; i < PLOT_COUNT; i++) { this._rebuildPlotIndex(i); this._refreshEra(i); }
    if (!features.includes('needs')) this._migrateNeeds();
    this._rebuildNodeNav();
  }

  /**
   * A save from before hunger/thirst/tiredness: every land's food is topped up to START.STOCK.food,
   * every claimed land without water gets one pond
   * (units already got NEEDS.START in load()), and the wild strips and the crater get the ponds
   * WILD now lists, so units abroad can drink too.
   */
  _migrateNeeds() {
    // lands claimed before needs got less food (START.STOCK.food was 10): top it up to the current
    // starting food so their settlers do not start eating with almost nothing in stock
    for (const player of this.players.values()) {
      const short = (START.STOCK.food || 0) - (player.stock.food || 0);
      if (short > 0 && this.plots[player.plotId]?.ownerId === player.id) this._addCapped(player, { food: short });
    }
    for (const plot of this.plots) {
      if (!plot.ownerId || this._hasWater(plot.id)) continue;
      const o = this.origins[plot.id];
      const sp = { x: o.x + plot.stockpile.x, z: o.z + plot.stockpile.z };
      const r = nodeFootR('pond') + 0.5;   // keep it clear of what is built, so it can be reached
      const boxes = [...plot.parts.filter(isSolidPart).map((p) => partBox(p)), ...plot.stations.map((st) => stationBox(st, STATIONS[st.type].size))];
      const placed = this._scatter({ pond: 1 }, { x0: o.x + 1.5, x1: o.x + PS - 1.5, z0: o.z + 1.5, z1: o.z + PS - 1.5 }, plot.id,
        (x, z) => dist(x, z, sp.x, sp.z) < 4 || boxes.some((b) => circleHitsBox(x - o.x, z - o.z, r, b)));
      for (const n of placed) this._nodeChanged(n);
    }
    const has = (plotId) => [...this.nodes.values()].some((n) => n.plotId === plotId && isWaterNode(n));
    const wild = [];
    if (!has(null)) for (const r of this._wildStrips()) wild.push(...this._scatter({ pond: WILD.PER_STRIP.pond || 0 }, r, null));
    if (!has(CRATER_PLOT)) wild.push(...this._scatter({ pond: WILD.CRATER.pond || 0 }, this._craterRect(), CRATER_PLOT));
    for (const n of wild) this._nodeChanged(n);
  }

  save() {
    if (!this.storage) return;
    this.storage.write(JSON.stringify(this.snapshot()));
  }

  /**
   * The full simulation state as plain JSON data: everything that influences later ticks
   * (unit internals, shots, path queue, Rng, id counter, timers, notice cooldowns, market).
   * A world built with loadState(snapshot()) continues exactly like this one.
   * `secrets: false` leaves out the players' AI secrets (the stateHash input). Public keys are
   * not secrets and are part of the state.
   */
  snapshot({ secrets = true } = {}) {
    const stamp = (v) => (Number.isFinite(v) ? v : null);
    return {
      version: SAVE_VERSION,
      features: SAVE_FEATURES,
      seed: this.seed,
      tick: this.tickCount,
      time: this.time,                // derived from tick, kept for readers of the file
      nextId: this.nextId,
      rng: this.rng.state,
      reclaim: { ...this.reclaimRules },
      players: [...this.players.values()].map((p) => ({
        id: p.id, pub: p.pub, ...(secrets ? { aiSecret: p.aiSecret, legacyToken: p.legacyToken } : {}), name: p.name, plotId: p.plotId, stock: p.stock, stats: p.stats,
        online: p.online, offlineAt: p.offlineAt, lastTouch: stamp(p.lastTouch), lastSeen: p.lastSeen,
        stockpileMovedAt: stamp(p.stockpileMovedAt), attackedAt: stamp(p.attackedAt),
      })),
      plots: this.plots,
      nodes: [...this.nodes.values()],
      regrow: [...this.regrow.entries()],
      units: [...this.units.values()].map((u) => this._unitSave(u)),
      // ids of removed units may still sit in the queue: they are skipped without effect
      pathQueue: this._pathQueue.filter((id) => this.units.get(id)?._pathQueued),
      shots: this.shots.map((s) => ({ ...s })),
      loot: this.loot.map((l) => ({ id: l.id, x: l.x, z: l.z, items: l.items, ttl: l._ttl })),
      wanderT: [...this._wanderT],
      notices: [...this._noticeAt.entries()],
      noticePruneT: this._noticePruneT,
      market: this.market.toJSON(),
    };
  }

  /**
   * Hash of the whole simulation state (hex, 128 bits): the canonical JSON of snapshot() without
   * secrets, object keys sorted. Two worlds with equal hashes continue identically.
   */
  stateHash() {
    return hashHex(canonicalJson(this.snapshot({ secrets: false })));
  }

  // ---------- players and presence ----------

  // Presence stamps are game time in seconds: lastSeen (connect/disconnect), lastTouch (MCP call),
  // offlineAt (when the land stopped being online; truce after TRUCE.OFFLINE_S).
  _newPlayer(id, pub, aiSecret, name, plotId) {
    return { id, pub, aiSecret, legacyToken: null, name, plotId, stock: {}, stats: { kills: 0, losses: 0, raided: 0, stolen: 0 },
      online: false, lastTouch: -Infinity, lastSeen: this.time, offlineAt: null,
      stockpileMovedAt: -Infinity, attackedAt: -Infinity };
  }

  /** An AI secret no player has (the injected generator should never repeat; this makes sure). */
  _freshSecret() {
    for (let i = 0; i < 1000; i++) {
      const t = this._newSecret();
      if (typeof t === 'string' && t && !this.bySecret.has(t)) return t;
    }
    throw new Error('newSecret() keeps returning secrets that are taken');
  }

  findPlayerByName(name) {
    if (typeof name !== 'string') return null;
    // ASCII-only case folding: Unicode case mappings change between engine versions
    const key = asciiLower(trimWs(name));
    for (const p of this.players.values()) if (asciiLower(p.name) === key) return p;
    return null;
  }

  _uniqueName(base, exceptId = null) {
    let name = base, n = 2;
    for (;;) {
      const other = this.findPlayerByName(name);
      if (!other || other.id === exceptId) return name;
      // stays canonical (no space before the number, at most NAME_MAX characters)
      const suffix = ` ${n++}`;
      name = `${trimEndWs(base.slice(0, Math.min(17, NAME_MAX - suffix.length)))}${suffix}`;
    }
  }

  _freePlotId() {
    const c = (CONFIG.GRID - 1) / 2;
    let best = -1, bestD = Infinity;
    for (const plot of this.plots) {
      if (plot.ownerId || plot.id === CRATER_PLOT) continue;
      const col = plot.id % CONFIG.GRID, row = Math.floor(plot.id / CONFIG.GRID);
      const d = (col - c) * (col - c) + (row - c) * (row - c);
      if (d < bestD) { bestD = d; best = plot.id; }
    }
    return best;
  }

  /**
   * The keyless player from a save made before public keys whose old token this is (the token
   * the old client kept in localStorage), or null. Names never claim a player: they are public.
   */
  findClaimable(legacyToken) {
    if (!validLegacyToken(legacyToken)) return null;
    const p = this.byLegacyToken.get(legacyToken);
    return p && p.pub === null ? p : null;
  }

  /**
   * Joins with a public key (pub, checked by the host; null = a new player every time, for tests
   * and scripts). The same key returns the same player (and renames it); an unknown key that
   * also brings the old token of a keyless player from an old save (opts.legacyToken, see
   * findClaimable) claims that player once; otherwise it claims a free land.
   */
  join(name, pub = null, { legacyToken = null } = {}) {
    const clean = cleanName(name);
    if (pub !== null && !validPub(pub)) throw new Error('Invalid public key');
    let player = pub ? this.byPub.get(pub) : null;
    if (!player && pub && legacyToken !== null) {
      player = this.findClaimable(legacyToken);
      if (player) {
        player.pub = pub;
        this.byPub.set(pub, player);
        this.byLegacyToken.delete(player.legacyToken);
        player.legacyToken = null;   // used up: the key is the proof from now on
        // whatever AI secret the old player had stays with the old identity: a new one
        this.bySecret.delete(player.aiSecret);
        player.aiSecret = this._freshSecret();
        this.bySecret.set(player.aiSecret, player);
      }
    }
    if (player) {
      if (clean && clean !== player.name) {
        player.name = this._uniqueName(clean, player.id);
        this.plots[player.plotId].ownerName = player.name;
        this._plotChanged(player.plotId);
      }
    } else {
      let plotId = this._freePlotId();
      if (plotId < 0 && this._reclaimLongestAbsent()) plotId = this._freePlotId();
      if (plotId < 0) throw new Error('WORLD_FULL');
      const id = this._id('p');
      player = this._newPlayer(id, pub, this._freshSecret(), this._uniqueName(clean || `Player ${id.slice(1)}`), plotId);
      this.players.set(id, player);
      if (pub) this.byPub.set(pub, player);
      this.bySecret.set(player.aiSecret, player);
      this._claim(plotId, player);
    }
    this.setOnline(player.id, true);
    return player;
  }

  _claim(plotId, player) {
    const plot = this.plots[plotId];
    Object.assign(plot, this._emptyPlot(plotId), {
      ownerId: player.id, ownerName: player.name, name: `${player.name}'s land`.slice(0, 40),
      color: landColor(plotId),
    });
    player.stock = { ...START.STOCK };
    // remove leftovers of an earlier owner, then scatter the starting nodes
    for (const n of [...this.nodes.values()]) if (n.plotId === plotId) { this.nodes.delete(n.id); this.regrow.delete(n.id); this._nodeRemoved(n.id); }
    const o = this.origins[plotId];
    const sp = { x: o.x + plot.stockpile.x, z: o.z + plot.stockpile.z };
    const placed = this._scatter(START.NODES, { x0: o.x + 1.5, x1: o.x + PS - 1.5, z0: o.z + 1.5, z1: o.z + PS - 1.5 }, plotId,
      (x, z) => dist(x, z, sp.x, sp.z) < 4);
    for (const n of placed) this._nodeChanged(n);
    this._rebuildNodeNav();
    this._rebuildPlotIndex(plotId);
    for (let i = 0; i < START.SETTLERS; i++) this._spawnUnit(plotId, 'settler');
    this._refreshEra(plotId);
    this._plotChanged(plotId);
    this._landChanged(player.id);
  }

  getPlayerByPub(pub) {
    if (typeof pub !== 'string') return null;
    return this.byPub.get(pub) || null;
  }

  /** The player whose aiSecret this is (the HTTP MCP endpoint's bearer token). */
  getPlayerBySecret(secret) {
    if (typeof secret !== 'string' || !secret) return null;
    return this.bySecret.get(secret) || null;
  }

  setOnline(playerId, online) {
    const p = this.players.get(playerId);
    if (!p || p.online === !!online) return;
    p.online = !!online;
    p.lastSeen = this.time;
    this._presence(p);
    this.emit('event', { kind: p.online ? 'join' : 'leave', playerId: p.id, name: p.name });
  }

  touch(playerId) {
    const p = this.players.get(playerId);
    if (!p) return;
    p.lastTouch = this.time;
    this._presence(p);
  }

  _isOnline(p) { return p.online || this.time - p.lastTouch < ONLINE_TOUCH_S; }

  _presence(p) {
    const plot = this.plots[p.plotId];
    if (this._isOnline(p)) {
      p.offlineAt = null;
      if (plot.truce) this._setTruce(plot, false);
    } else {
      if (p.offlineAt === null) p.offlineAt = this.time;
      if (!plot.truce && this.time - p.offlineAt >= TRUCE.OFFLINE_S) this._setTruce(plot, true);
    }
  }

  _setTruce(plot, on) {
    plot.truce = on;
    this.emit('event', { kind: 'truce', plotId: plot.id, on });
    if (on) this._truceRecall(plot.id);
    this._plotChanged(plot.id);
  }

  /**
   * Frees the lands of players who have been away (no open WebSocket, no MCP call), in game time:
   * - an empty land (no parts, no stations) after `ms`;
   * - a built land after `builtMs` (RECLAIM.BUILT_MS by default; 0 = never), so a workbench or a
   *   single cube does not hold a land forever.
   * The player, its keys, units, nodes, offers (escrow is lost) and blueprints are deleted and
   * the land goes back to the pool. → [freed plot ids]
   */
  reclaimIdlePlots(ms, { builtMs = RECLAIM.BUILT_MS } = {}) {
    // also called by _step every RECLAIM.EVERY_TICKS with world.reclaimRules
    const freed = [];
    for (const p of [...this.players.values()]) {
      if (this._isOnline(p)) continue;
      const plot = this.plots[p.plotId];
      const built = plot.parts.length > 0 || plot.stations.length > 0;
      const limit = built ? builtMs : ms;
      if (!(limit > 0) || this._awayS(p) * 1000 <= limit) continue;
      this._dropPlayer(p);
      freed.push(plot.id);
    }
    return freed;
  }

  /**
   * Command (input at a tick boundary): changes the thresholds of the periodic reclaim run by
   * _step. They are part of the state (saved and hashed), so every node must receive this input.
   */
  setReclaimRules(rules) {
    if (!isObj(rules)) throw new Error('setReclaimRules: rules must be an object');
    this.reclaimRules = validReclaimRules(rules, this.reclaimRules);
    return { ...this.reclaimRules };
  }

  /** Game seconds since the player was last connected or made an MCP call. */
  _awayS(p) {
    const seen = Math.max(Number.isFinite(p.lastSeen) ? p.lastSeen : 0, Number.isFinite(p.lastTouch) ? p.lastTouch : -Infinity);
    return this.time - seen;
  }

  /**
   * World full: frees the land of the player who has been away longest (game time), if that is
   * at least RECLAIM.FULL_MIN_MS (a tie goes to the later player in join order). → freed plot id or null
   */
  _reclaimLongestAbsent() {
    let best = null, bestAway = RECLAIM.FULL_MIN_MS;
    for (const p of this.players.values()) {
      if (this._isOnline(p)) continue;
      const away = this._awayS(p) * 1000;
      if (away >= bestAway) { bestAway = away; best = p; }
    }
    if (!best) return null;
    const plotId = best.plotId;
    this._dropPlayer(best);
    return plotId;
  }

  /** The land was raided or something on it was hit: its stockpile cannot be moved for a while. */
  _markAttacked(plotId) {
    const owner = this.plots[plotId]?.ownerId ? this.players.get(this.plots[plotId].ownerId) : null;
    if (owner) owner.attackedAt = this.time;
  }

  _dropPlayer(p) {
    const plotId = p.plotId;
    this.players.delete(p.id);
    if (p.pub) this.byPub.delete(p.pub);
    this.bySecret.delete(p.aiSecret);
    if (p.legacyToken) this.byLegacyToken.delete(p.legacyToken);
    this._landDirty.delete(p.id);
    for (const k of [...this._noticeAt.keys()]) if (k.startsWith(`${p.id}:`)) this._noticeAt.delete(k);
    for (const u of [...this.units.values()]) if (u.plotId === plotId) this.units.delete(u.id);
    for (const n of [...this.nodes.values()]) {
      if (n.plotId === plotId) { this.nodes.delete(n.id); this.regrow.delete(n.id); this._nodeRemoved(n.id); }
    }
    this.market.dropPlayer(p.id);
    Object.assign(this.plots[plotId], this._emptyPlot(plotId));
    this._wanderT[plotId] = 0;
    this._rebuildPlotIndex(plotId);
    this._rebuildNodeNav();
    this._plotChanged(plotId);
  }

  // ---------- reads ----------

  staticState() {
    return { worldSize: WORLD_SIZE, plots: this.plots, nodes: [...this.nodes.values()] };
  }

  getPlot(plotId) {
    return Number.isInteger(plotId) && plotId >= 0 && plotId < PLOT_COUNT ? this.plots[plotId] : null;
  }

  _cap(playerId) {
    const p = this.players.get(playerId);
    return p ? storageCap(this.plots[p.plotId].stations) : 0;
  }

  /** Storage in use: the stock plus whatever sits in escrow in the player's open market offers. */
  _used(playerId) {
    const p = this.players.get(playerId);
    return p ? bagTotal(p.stock) + this.market.escrowTotal(playerId) : 0;
  }

  _room(playerId) { return Math.max(0, this._cap(playerId) - this._used(playerId)); }

  /** Adds `items` to the stock up to the storage cap (most valuable first). → { added, lost } */
  _addCapped(player, items) {
    const added = takeUpTo({ ...items }, this._room(player.id));
    bagAdd(player.stock, added);
    const lost = bagSub({ ...items }, added);
    return { added, lost };
  }

  _housing(plot) { return UNITS.BASE_HOUSING + plot.stations.filter((s) => s.type === 'bed').length; }

  landState(playerId) {
    const p = this.players.get(playerId);
    if (!p) return null;
    const plot = this.plots[p.plotId];
    const escrow = this.market.escrowOf(p.id);
    return {
      stock: { ...p.stock }, cap: storageCap(plot.stations), used: bagTotal(p.stock) + bagTotal(escrow), escrow,
      toolTier: toolTier(p.stock), housing: this._housing(plot),
      blueprints: this.market.listBlueprints(p.id).map((b) => ({ id: b.id, name: b.name, author: b.author, partCount: b.partCount, cost: b.cost })),
      stats: { ...p.stats },
    };
  }

  // ---------- change notifications ----------

  // Change notifications are collected and emitted once at the end of every tick (_flush): at most
  // one 'plot' per plot per tick, batched 'nodes', 'hp' and 'land'. No timers.
  _plotChanged(plotId) { this._plotDirty.add(plotId); }

  _refreshEra(plotId) {
    const plot = this.plots[plotId];
    const owner = plot.ownerId ? this.players.get(plot.ownerId) : null;
    const era = eraOf({ stations: plot.stations, tool: owner ? toolTier(owner.stock) : 0 });
    if (era !== plot.era) { plot.era = era; return true; }
    return false;
  }

  // The era follows the land's stations and tools at once (it is part of the plot state).
  _landChanged(playerId) {
    this._landDirty.add(playerId);
    const p = this.players.get(playerId);
    if (p && this._refreshEra(p.plotId)) this._plotChanged(p.plotId);
  }
  _nodeChanged(node) { this._nodesDirty.set(node.id, node); }
  _nodeRemoved(id) { this._nodesDirty.set(id, { id, removed: true }); }
  // A hit that only lowers the HP of a part or station: a tiny delta instead of the whole plot.
  _hpChanged(plotId, id, hp) { this._hpDirty.set(id, [plotId, id, round3(hp)]); }

  _flush() {
    if (this._hpDirty.size) {
      const list = [...this._hpDirty.values()];
      this._hpDirty.clear();
      this.emit('hp', list);
    }
    if (this._nodesDirty.size) {
      const list = [...this._nodesDirty.values()];
      this._nodesDirty.clear();
      this.emit('nodes', list);
    }
    if (this._landDirty.size) {
      const ids = [...this._landDirty];
      this._landDirty.clear();
      for (const id of ids) if (this.players.has(id)) this.emit('land', id);
    }
    if (this._plotDirty.size) {
      const ids = [...this._plotDirty].sort((a, b) => a - b);
      this._plotDirty.clear();
      for (const id of ids) this.emit('plot', this.plots[id]);
    }
  }

  _notice(playerId, key, text, cooldownS = 20) {
    if (!playerId) return;
    const k = `${playerId}:${key}`;
    const until = this._noticeAt.get(k);
    if (until !== undefined && this.time < until) return;
    this._noticeAt.set(k, this.time + cooldownS);
    this.emit('event', { kind: 'notice', playerId, text });
  }

  /** Drops notice cooldowns that have run out (keys like `death:<unitId>` are never reused). */
  _pruneNotices() {
    for (const [k, until] of this._noticeAt) if (this.time >= until) this._noticeAt.delete(k);
  }

  // ---------- plot indices (nav grid, solid-part grid, id maps) ----------

  _rebuildPlotIndex(plotId) {
    const plot = this.plots[plotId];
    const o = this.origins[plotId];
    for (const [id, e] of this._partById) if (e.plotId === plotId) this._partById.delete(id);
    for (const [id, e] of this._stationById) if (e.plotId === plotId) this._stationById.delete(id);
    const grid = Array.from({ length: SOLID_CELLS * SOLID_CELLS }, () => []);
    const shapes = [];
    for (const part of plot.parts) {
      this._partById.set(part.id, { plotId, part });
      if (!isSolidPart(part)) continue;
      const box = partBox(part);
      shapes.push({ type: 'obb', x: o.x + box.x, z: o.z + box.z, hx: box.hx, hz: box.hz, rot: box.rot, gateOf: part.gate ? plotId : null });
      const a = boxAabb(box);
      const cx0 = Math.max(0, Math.floor(a.minX / SOLID_GRID)), cx1 = Math.min(SOLID_CELLS - 1, Math.floor(a.maxX / SOLID_GRID));
      const cz0 = Math.max(0, Math.floor(a.minZ / SOLID_GRID)), cz1 = Math.min(SOLID_CELLS - 1, Math.floor(a.maxZ / SOLID_GRID));
      for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) grid[cz * SOLID_CELLS + cx].push({ part, box });
    }
    for (const st of plot.stations) {
      this._stationById.set(st.id, { plotId, station: st });
      if (!isSolidStation(st)) continue;
      const box = stationBox(st, STATIONS[st.type].size);
      shapes.push({ type: 'obb', x: o.x + box.x, z: o.z + box.z, hx: box.hx, hz: box.hz, rot: box.rot });
    }
    this._solidGrid[plotId] = grid;
    this.nav.setGroup(`plot:${plotId}`, shapes);
  }

  /** Solid part containing the world point, or null. → { part, plotId } */
  _solidPartAt(wx, wz, ignoreId = null) {
    const plotId = plotAt(wx, wz);
    if (plotId < 0) return null;
    const grid = this._solidGrid[plotId];
    if (!grid) return null;
    const o = this.origins[plotId];
    const lx = wx - o.x, lz = wz - o.z;
    const cx = Math.min(SOLID_CELLS - 1, Math.floor(lx / SOLID_GRID)), cz = Math.min(SOLID_CELLS - 1, Math.floor(lz / SOLID_GRID));
    for (const e of grid[cz * SOLID_CELLS + cx]) {
      if (e.part.id !== ignoreId && pointInBox(lx, lz, e.box)) return { part: e.part, plotId };
    }
    return null;
  }

  // ---------- land editing ----------

  _ownLand(playerId) {
    const player = this.players.get(playerId);
    if (!player) fail('Unknown player');
    return { player, plot: this.plots[player.plotId], o: this.origins[player.plotId] };
  }

  _validPart(raw, i) {
    const at = `parts[${i}]`;
    if (!isObj(raw)) fail(`${at} must be an object`);
    for (const k of Object.keys(raw)) {
      if (!PART_FIELDS.includes(k) && given(raw[k])) fail(`${at}: unknown field "${k}". Allowed: ${PART_FIELDS.join(', ')}`);
    }
    if (!Object.hasOwn(SHAPES, raw.shape)) fail(`${at}.shape must be one of: ${Object.keys(SHAPES).join(', ')} (got ${JSON.stringify(raw.shape)})`);
    if (!PART_MATERIALS.includes(raw.material)) fail(`${at}.material must be one of: ${PART_MATERIALS.join(', ')} (got ${JSON.stringify(raw.material)})`);
    const p = { shape: raw.shape, material: raw.material };
    p.x = round3(num(raw.x, 0, PS, `${at}.x`));
    p.y = round3(num(raw.y, 0, MAX_Y, `${at}.y`));
    p.z = round3(num(raw.z, 0, PS, `${at}.z`));
    for (const k of ['sx', 'sy', 'sz']) p[k] = round3(num(raw[k], PART.MIN_SIZE, PART.MAX_SIZE, `${at}.${k}`));
    const rot = given(raw.rot) ? num(raw.rot, -3600, 3600, `${at}.rot`) : 0;
    // round first, then wrap: a rot just below 360 (or just below 0) rounds to 360, which must
    // be stored as 0 so that a reload (which normalizes again) gives the same value
    let r = round3(((rot % 360) + 360) % 360);
    if (r >= 360) r -= 360;
    p.rot = r;
    if (given(raw.gate) && typeof raw.gate !== 'boolean') fail(`${at}.gate must be true or false`);
    p.gate = !!raw.gate;
    p.color = given(raw.color) ? hex(raw.color, `${at}.color`) : null;
    return p;
  }

  _unitsOnPlot(plotId) {
    const out = [];
    for (const u of this.units.values()) if (plotAt(u.x, u.z) === plotId) out.push(u);
    return out;
  }

  /**
   * Does part `p` (footprint `pb`) rest on part `s` (footprint `sb`)? Its bottom must be within
   * SUPPORT_GAP of the top of `s`, and it must sit on the part of `s` that is really up there:
   * the whole footprint of a box or cylinder, the high edge of a wedge, the tip of a cone,
   * pyramid or sphere (and then the resting part must be centred on that tip).
   */
  _restsOn(p, pb, s, sb) {
    if (Math.abs(p.y - (s.y + s.sy)) > PART.SUPPORT_GAP + 1e-9) return false;
    if (s.shape === 'cone' || s.shape === 'pyramid' || s.shape === 'sphere') {
      return dist(p.x, p.z, s.x, s.z) <= POINT_SUPPORT_R && pointInBox(s.x, s.z, pb);
    }
    if (s.shape === 'wedge') {
      const d = Math.min(s.sz, WEDGE_RIDGE);
      const v = rotVec(0, -s.sz / 2 + d / 2, sb.rot);
      return boxesOverlap(pb, { x: sb.x + v.x, z: sb.z + v.z, hx: sb.hx, hz: d / 2, rot: sb.rot });
    }
    return boxesOverlap(pb, sb);
  }

  // Validates geometry of new parts against the land (throws). `parts` are clean (see _validPart).
  // Units never make a dry run fail. On a real placement a foreign unit in the way blocks it;
  // the land's own units in the way are returned so the caller can step them aside.
  _checkParts(plot, parts, { dryRun = false } = {}) {
    const o = this.origins[plot.id];
    const sp = plot.stockpile;
    const nodes = [...this.nodes.values()].filter((n) => n.plotId === plot.id);
    const units = dryRun ? [] : this._unitsOnPlot(plot.id);
    const pushAside = new Set();
    const existing = plot.parts.map((p) => ({ p, box: partBox(p) }));
    const earlier = [];
    parts.forEach((p, i) => {
      const at = `parts[${i}]`;
      const box = partBox(p);
      for (const c of boxCorners(box)) {
        if (c.x < -1e-6 || c.x > PS + 1e-6 || c.z < -1e-6 || c.z > PS + 1e-6) {
          fail(`${at} sticks out of the land: its rotated footprint reaches (${round3(c.x)}, ${round3(c.z)}); everything must stay within 0..${PS}`);
        }
      }
      const top = p.y + p.sy;
      if (top > MAX_TOP[p.material] + 1e-9) {
        fail(`${at} is too tall for ${p.material}: its top would be at y=${round3(top)} but ${p.material} can reach at most y=${MAX_TOP[p.material]}. Use a stronger material (MAX_TOP: ${Object.entries(MAX_TOP).map(([k, v]) => `${k} ${v}`).join(', ')})`);
      }
      if (isSolidPart(p)) {
        if (circleHitsBox(sp.x, sp.z, STOCKPILE_R, box)) fail(`${at} would block the stockpile spot at (${sp.x}, ${sp.z}): keep a radius of ${STOCKPILE_R} around it free at ground level (or move the stockpile with set_land_info)`);
        for (const st of plot.stations) {
          if (boxesOverlap(box, stationBox(st, STATIONS[st.type].size))) fail(`${at} would be placed on top of station ${st.id} (${st.type}) at (${st.x}, ${st.z})`);
        }
        for (const n of nodes) {
          const r = nodeFootR(n.type);
          if (circleHitsBox(n.x - o.x, n.z - o.z, r, box)) fail(`${at} would be placed on top of node ${n.id} (${n.type}) at local (${round3(n.x - o.x)}, ${round3(n.z - o.z)}); remove the node first or move the part`);
        }
        for (const u of units) {
          if (!circleHitsBox(u.x - o.x, u.z - o.z, UNITS[u.kind].radius, box)) continue;
          if (u.plotId === plot.id && UNITS[u.kind].speed > 0) { pushAside.add(u); continue; }
          fail(`${at} would be placed on top of unit ${u.id} (${u.name}) standing at local (${round3(u.x - o.x)}, ${round3(u.z - o.z)}); ` +
            (u.plotId === plot.id ? 'a ballista never moves: build elsewhere or dismiss it' : 'it is not yours, wait until it moves'));
        }
      }
      if (p.y > GROUND_EPS) {
        const under = [...existing, ...earlier].filter((e) => boxesOverlap(box, e.box));
        if (!under.some((e) => this._restsOn(p, box, e.p, e.box))) {
          const level = under.filter((e) => Math.abs(p.y - (e.p.y + e.p.sy)) <= PART.SUPPORT_GAP + 1e-9);
          const tops = [...new Set(under.map((e) => round3(e.p.y + e.p.sy)))].slice(0, 8);
          fail(`${at} is not supported: y=${p.y} must be on the ground (y <= ${GROUND_EPS}) or within ${PART.SUPPORT_GAP} of the top of a part under its footprint` +
            (level.length ? ` (the part${level.length > 1 ? 's' : ''} at that height (${level.map((e) => `${e.p.id || 'new'} ${e.p.shape}`).slice(0, 4).join(', ')}) cannot hold it: ` +
              `the top of a cone, pyramid or sphere is a point, so centre the part on it (within ${POINT_SUPPORT_R}); a wedge holds only along its high edge)`
              : tops.length ? ` (tops under it: ${tops.join(', ')})` : ' (no part under its footprint)'));
        }
      }
      earlier.push({ p, box });
    });
    return [...pushAside];
  }

  /** Moves the land's own units off newly built ground to the nearest free spot. */
  _stepAside(units, plotId) {
    for (const u of units) {
      if (!this.units.has(u.id)) continue;
      const f = this.nav.nearestFree(u.x, u.z, plotId);
      u.x = Math.round(f.x * 100) / 100; u.z = Math.round(f.z * 100) / 100;
      u._path = null; u._goal = null;
    }
  }

  placeParts(playerId, parts, { dryRun = false } = {}) {
    const { player, plot } = this._ownLand(playerId);
    if (!Array.isArray(parts) || parts.length === 0) fail('parts must be a non-empty array');
    if (parts.length > PART.MAX_PER_CALL) fail(`At most ${PART.MAX_PER_CALL} parts per call (got ${parts.length})`);
    if (plot.parts.length + parts.length > PART.MAX_PER_PLOT) {
      fail(`Too many parts: the land has ${plot.parts.length} and the limit is ${PART.MAX_PER_PLOT} (${PART.MAX_PER_PLOT - plot.parts.length} left)`);
    }
    const clean = parts.map((p, i) => this._validPart(p, i));
    const inTheWay = this._checkParts(plot, clean, { dryRun });
    const cost = costOfParts(clean);
    const missing = bagMissing(player.stock, cost);
    if (dryRun) return { placed: 0, cost, missing, ids: [], dryRun: true, count: clean.length };
    if (Object.keys(missing).length) {
      fail(`Not enough materials: missing ${bagText(missing)} (total cost ${bagText(cost)}). Gather or craft the missing materials, or make the design thinner`);
    }
    bagSub(player.stock, cost);
    const ids = [];
    for (const p of clean) {
      p.id = this._id('pt');
      p.maxHp = partMaxHp(p);
      p.hp = p.maxHp;
      plot.parts.push(p);
      ids.push(p.id);
    }
    this._rebuildPlotIndex(plot.id);
    this._stepAside(inTheWay, plot.id);
    this._plotChanged(plot.id);
    this._landChanged(player.id);
    return { placed: ids.length, cost, missing: {}, ids };
  }

  /** Parts of `parts` that are no longer connected to the ground. */
  _unsupported(parts) {
    const n = parts.length;
    const ok = new Uint8Array(n);
    const boxes = parts.map((p) => partBox(p));
    const queue = [];
    for (let i = 0; i < n; i++) if (parts[i].y <= GROUND_EPS) { ok[i] = 1; queue.push(i); }
    while (queue.length) {
      const j = queue.pop();
      const top = parts[j].y + parts[j].sy;
      for (let i = 0; i < n; i++) {
        if (ok[i] || Math.abs(parts[i].y - top) > PART.SUPPORT_GAP + 1e-9) continue;
        if (this._restsOn(parts[i], boxes[i], parts[j], boxes[j])) { ok[i] = 1; queue.push(i); }
      }
    }
    return parts.filter((_, i) => !ok[i]);
  }

  removeParts(playerId, { ids, box } = {}) {
    const { player, plot } = this._ownLand(playerId);
    if (!given(ids) && !given(box)) fail('Give ids (array of part ids) and/or box {x1, z1, x2, z2, y1?, y2?}');
    const sel = new Set();
    if (given(ids)) {
      if (!Array.isArray(ids) || ids.length > PART.MAX_PER_PLOT) fail('ids must be an array of part ids');
      const mine = new Set(plot.parts.map((p) => p.id));
      for (const id of ids) {
        if (!mine.has(id)) fail(`Part "${id}" is not on your land`);
        sel.add(id);
      }
    }
    if (given(box)) {
      if (!isObj(box)) fail('box must be an object {x1, z1, x2, z2, y1?, y2?}');
      const x1 = num(box.x1, -1, PS + 1, 'box.x1'), x2 = num(box.x2, -1, PS + 1, 'box.x2');
      const z1 = num(box.z1, -1, PS + 1, 'box.z1'), z2 = num(box.z2, -1, PS + 1, 'box.z2');
      const y1 = given(box.y1) ? num(box.y1, -1, 100, 'box.y1') : -Infinity;
      const y2 = given(box.y2) ? num(box.y2, -1, 100, 'box.y2') : Infinity;
      const [ax, bx] = [Math.min(x1, x2), Math.max(x1, x2)], [az, bz] = [Math.min(z1, z2), Math.max(z1, z2)];
      const [ay, by] = [Math.min(y1, y2), Math.max(y1, y2)];
      for (const p of plot.parts) {
        const cy = p.y + p.sy / 2;
        if (p.x >= ax && p.x <= bx && p.z >= az && p.z <= bz && cy >= ay && cy <= by) sel.add(p.id);
      }
    }
    if (!sel.size) fail('No parts matched');
    const removed = plot.parts.filter((p) => sel.has(p.id));
    const rest = plot.parts.filter((p) => !sel.has(p.id));
    const collapsed = this._unsupported(rest);
    const gone = new Set(collapsed.map((p) => p.id));
    plot.parts = rest.filter((p) => !gone.has(p.id));
    const { added: refund, lost } = this._addCapped(player, bagScale(costOfParts([...removed, ...collapsed]), PART.REFUND));
    if (Object.keys(lost).length) this._notice(player.id, 'refund-full', 'Stockpile full: part of the refund was lost.', 5);
    this._rebuildPlotIndex(plot.id);
    this._plotChanged(plot.id);
    this._landChanged(player.id);
    const out = { removed: removed.length, collapsed: collapsed.length, refund, collapsedIds: collapsed.map((p) => p.id) };
    if (Object.keys(lost).length) out.lostNoStorage = lost;
    return out;
  }

  // Damage to a part (no refund when destroyed; unsupported parts collapse).
  _damagePart(plotId, part, amount, byPlotId) {
    const plot = this.plots[plotId];
    if (!plot || plot.truce || !this._partById.has(part.id)) return false;
    part.hp = Math.max(0, part.hp - amount);
    const o = this.origins[plotId];
    this.emit('event', { kind: 'hit', x: round3(o.x + part.x), z: round3(o.z + part.z), amount });
    this._markAttacked(plotId);
    this._notice(plot.ownerId, 'attacked', 'Your land is under attack!');
    if (part.hp <= 0) {
      const rest = plot.parts.filter((p) => p !== part);
      const collapsed = new Set(this._unsupported(rest));
      plot.parts = rest.filter((p) => !collapsed.has(p));
      this.emit('event', { kind: 'destroyed', plotId, what: 'part', byPlotId });
      this._rebuildPlotIndex(plotId);
      this._hpDirty.delete(part.id);
      this._plotChanged(plotId);
    } else this._hpChanged(plotId, part.id, part.hp);
    return true;
  }

  _damageStation(plotId, st, amount, byPlotId) {
    const plot = this.plots[plotId];
    if (!plot || plot.truce || !this._stationById.has(st.id)) return false;
    st.hp = Math.max(0, st.hp - amount);
    const o = this.origins[plotId];
    this.emit('event', { kind: 'hit', x: round3(o.x + st.x), z: round3(o.z + st.z), amount });
    this._markAttacked(plotId);
    this._notice(plot.ownerId, 'attacked', 'Your land is under attack!');
    if (st.hp <= 0) {
      plot.stations = plot.stations.filter((s) => s !== st);
      this.emit('event', { kind: 'destroyed', plotId, what: 'station', byPlotId });
      this._rebuildPlotIndex(plotId);
      if (plot.ownerId) this._landChanged(plot.ownerId);
      this._hpDirty.delete(st.id);
      this._plotChanged(plotId);
    } else this._hpChanged(plotId, st.id, st.hp);
    return true;
  }

  buildStation(playerId, { type, x, z, rot = 0, text } = {}) {
    const { player, plot } = this._ownLand(playerId);
    if (!Object.hasOwn(STATIONS, type)) fail(`type must be one of: ${Object.keys(STATIONS).join(', ')} (got ${JSON.stringify(type)})`);
    const def = STATIONS[type];
    num(x, 0, PS, 'x');
    num(z, 0, PS, 'z');
    if (!given(rot)) rot = 0;
    if (![0, 90, 180, 270].includes(rot)) fail('rot must be 0, 90, 180 or 270');
    if (given(text) && type !== 'sign') fail('Only a sign takes text');
    const have = plot.stations.filter((s) => s.type === type).length;
    if (have >= def.max) fail(`Your land already has ${have} ${type} (max ${def.max})`);
    const st = { id: null, type, x: round3(x), z: round3(z), rot, hp: def.hp };
    if (type === 'sign') st.text = given(text) ? str(text, 80, 'text') : '';
    const box = stationBox(st, def.size);
    for (const c of boxCorners(box)) {
      if (c.x < -1e-6 || c.x > PS + 1e-6 || c.z < -1e-6 || c.z > PS + 1e-6) fail(`The ${type} (footprint ${def.size[0]}x${def.size[2]}) sticks out of the land at (${st.x}, ${st.z})`);
    }
    const inTheWay = this._checkFootprint(plot, box, `The ${type}`, { units: isSolidStation(st) });
    const missing = bagMissing(player.stock, def.cost);
    if (Object.keys(missing).length) fail(`Not enough materials for a ${type}: missing ${bagText(missing)} (cost ${bagText(def.cost)})`);
    bagSub(player.stock, def.cost);
    st.id = this._id('st');
    plot.stations.push(st);
    this._rebuildPlotIndex(plot.id);
    this._stepAside(inTheWay, plot.id);
    this._plotChanged(plot.id);
    this._landChanged(player.id);
    return st;
  }

  // Ground under a station (or planted tree) must be free of solid parts, stations, nodes, the stockpile and units.
  _checkFootprint(plot, box, what, { units = true } = {}) {
    const o = this.origins[plot.id];
    const sp = plot.stockpile;
    if (circleHitsBox(sp.x, sp.z, STOCKPILE_R, box)) fail(`${what} would cover the stockpile spot at (${sp.x}, ${sp.z}); keep a radius of ${STOCKPILE_R} free`);
    for (const p of plot.parts) {
      if (isSolidPart(p) && boxesOverlap(box, partBox(p))) fail(`${what} overlaps part ${p.id} at (${p.x}, ${p.z})`);
    }
    for (const s of plot.stations) {
      if (boxesOverlap(box, stationBox(s, STATIONS[s.type].size))) fail(`${what} overlaps station ${s.id} (${s.type}) at (${s.x}, ${s.z})`);
    }
    for (const n of this.nodes.values()) {
      if (n.plotId !== plot.id) continue;
      if (circleHitsBox(n.x - o.x, n.z - o.z, nodeFootR(n.type), box)) {
        fail(`${what} overlaps node ${n.id} (${n.type}) at local (${round3(n.x - o.x)}, ${round3(n.z - o.z)})`);
      }
    }
    const pushAside = [];
    if (units) {
      for (const u of this._unitsOnPlot(plot.id)) {
        if (!circleHitsBox(u.x - o.x, u.z - o.z, UNITS[u.kind].radius, box)) continue;
        if (u.plotId === plot.id && UNITS[u.kind].speed > 0) { pushAside.push(u); continue; }
        fail(`${what} would be on top of unit ${u.id} (${u.name}); ${u.plotId === plot.id ? 'a ballista never moves: build elsewhere or dismiss it' : 'it is not yours, wait until it moves'}`);
      }
    }
    return pushAside;
  }

  removeStation(playerId, stationId) {
    const { player, plot } = this._ownLand(playerId);
    const st = plot.stations.find((s) => s.id === stationId);
    if (!st) fail(`Station "${stationId}" is not on your land`);
    if (isWaterStation(st) && !this._hasWater(plot.id, st.id)) {
      fail(`Your land needs a water source: build another well first (build_station type "well", cost ${bagText(STATIONS.well.cost)}) before removing the ${st.type} ${st.id}; the land has no pond`);
    }
    plot.stations = plot.stations.filter((s) => s !== st);
    const { added: refund, lost } = this._addCapped(player, bagScale(STATIONS[st.type].cost, PART.REFUND));
    if (Object.keys(lost).length) this._notice(player.id, 'refund-full', 'Stockpile full: part of the refund was lost.', 5);
    this._rebuildPlotIndex(plot.id);
    this._plotChanged(plot.id);
    this._landChanged(player.id);
    const out = { removed: st.id, refund };
    if (Object.keys(lost).length) out.lostNoStorage = lost;
    return out;
  }

  craft(playerId, recipe, times = 1) {
    const { player, plot } = this._ownLand(playerId);
    if (!Object.hasOwn(RECIPES, recipe)) fail(`Unknown recipe ${JSON.stringify(recipe)}. Valid: ${Object.keys(RECIPES).join(', ')}`);
    if (!given(times)) times = 1;
    if (!Number.isInteger(times) || times < 1 || times > 1000) fail('times must be an integer from 1 to 1000');
    const r = RECIPES[recipe];
    if (r.station && !plot.stations.some((s) => s.type === r.station)) fail(`${recipe} needs a ${r.station} on your land (build_station type "${r.station}")`);
    const need = bagAdd({}, r.in, times);
    const made = bagAdd({}, r.out, times);
    const missing = bagMissing(player.stock, need);
    if (Object.keys(missing).length) fail(`Not enough materials to craft ${recipe} x${times}: missing ${bagText(missing)} (needs ${bagText(need)})`);
    const cap = storageCap(plot.stations);
    const escrow = this.market.escrowTotal(player.id);
    const after = bagTotal(player.stock) + escrow - bagTotal(need) + bagTotal(made);
    if (after > cap && bagTotal(made) > bagTotal(need)) {
      fail(`Not enough storage: the stockpile would hold ${after} of ${cap}${escrow ? ` (${escrow} of it in escrow in your market offers)` : ''}. Build crates or use materials first`);
    }
    bagSub(player.stock, need);
    bagAdd(player.stock, made);
    this._landChanged(player.id);
    return { made };
  }

  plantTree(playerId, { x, z } = {}) { return this._plant(playerId, 'tree', START.PLANT_TREE_COST, { x, z }); }

  /** A fruit bush: the renewable source of food. Planted like a tree (starts bare, bears fruit after regrowS). */
  plantBush(playerId, { x, z } = {}) { return this._plant(playerId, 'bush', START.PLANT_BUSH_COST, { x, z }); }

  _plant(playerId, type, cost, { x, z } = {}) {
    const { player, plot, o } = this._ownLand(playerId);
    num(x, 0.5, PS - 0.5, 'x');
    num(z, 0.5, PS - 0.5, 'z');
    const count = [...this.nodes.values()].filter((n) => n.plotId === plot.id).length;
    if (count >= START.MAX_NODES_PER_PLOT) fail(`Your land already has ${count} nodes (max ${START.MAX_NODES_PER_PLOT}); remove one first`);
    const r = NODES[type].radius;
    const box = { x, z, hx: r, hz: r, rot: 0 };
    this._checkFootprint(plot, box, `The ${type}`, { units: false });   // a sapling does not block anyone
    for (const n of this.nodes.values()) {
      const d = dist(n.x - o.x, n.z - o.z, x, z);
      if (n.plotId === plot.id && d < Math.max(1.2, nodeFootR(n.type) + r)) fail(`Too close to node ${n.id} (${n.type}); keep ${round3(Math.max(1.2, nodeFootR(n.type) + r))} apart`);
      if ((NODES[n.type]?.radius || 0) > 0 && d < PLANT_SPACING) {
        fail(`Too close to node ${n.id} (${n.type}) at local (${round3(n.x - o.x)}, ${round3(n.z - o.z)}): a ${type} must be planted at least ${round3(PLANT_SPACING)} from trees, bushes, rocks and veins so people can walk between them`);
      }
    }
    const missing = bagMissing(player.stock, cost);
    if (Object.keys(missing).length) fail(`Not enough materials to plant a ${type}: missing ${bagText(missing)} (cost ${bagText(cost)})`);
    bagSub(player.stock, cost);
    // a sapling: grows into a full tree / fruiting bush after regrowS
    const node = this._newNode(type, o.x + x, o.z + z, plot.id, { planted: true, amount: 0 });
    this.regrow.set(node.id, NODES[type].regrowS);
    this._rebuildNodeNav();
    this._nodeChanged(node);
    this._landChanged(player.id);
    return node;
  }

  removeNode(playerId, nodeId) {
    const { plot } = this._ownLand(playerId);
    const node = this.nodes.get(nodeId);
    if (!node || node.plotId !== plot.id) fail(`Node "${nodeId}" is not on your land`);
    if (isWaterNode(node) && !plot.stations.some(isWaterStation)) {   // SPEC: a pond goes only if the land has a well
      fail(`Your land needs a water source: build a well (build_station type "well", cost ${bagText(STATIONS.well.cost)}) before removing the ${node.type} ${node.id}`);
    }
    this.nodes.delete(node.id);
    this.regrow.delete(node.id);
    this._rebuildNodeNav();
    this._nodeRemoved(node.id);
    return { removed: node.id };
  }

  setLandInfo(playerId, { name, description, color, stockpile } = {}) {
    const { player, plot } = this._ownLand(playerId);
    const next = {};
    if (given(name)) { next.name = str(name, 40, 'name'); if (!next.name) fail('name must not be empty'); }
    if (given(description)) next.description = str(description, 300, 'description');
    if (given(color)) next.color = hex(color, 'color');
    if (given(stockpile)) {
      if (!isObj(stockpile)) fail('stockpile must be {x, z} (local)');
      const sx = round3(num(stockpile.x, STOCKPILE_R, PS - STOCKPILE_R, 'stockpile.x'));
      const sz = round3(num(stockpile.z, STOCKPILE_R, PS - STOCKPILE_R, 'stockpile.z'));
      if (sx !== plot.stockpile.x || sz !== plot.stockpile.z) this._checkStockpileMove(player, plot);
      for (const p of plot.parts) if (isSolidPart(p) && circleHitsBox(sx, sz, STOCKPILE_R, partBox(p))) fail(`The stockpile spot would be blocked by part ${p.id}; keep a radius of ${STOCKPILE_R} free`);
      for (const s of plot.stations) if (circleHitsBox(sx, sz, STOCKPILE_R, stationBox(s, STATIONS[s.type].size))) fail(`The stockpile spot would overlap station ${s.id} (${s.type})`);
      const o = this.origins[plot.id];
      for (const n of this.nodes.values()) {
        if (n.plotId === plot.id && dist(n.x - o.x, n.z - o.z, sx, sz) < STOCKPILE_R + (NODES[n.type].water ? nodeFootR(n.type) : NODES[n.type].radius)) fail(`The stockpile spot would overlap node ${n.id} (${n.type}); remove it first or pick another spot`);
      }
      next.stockpile = { x: sx, z: sz };
    }
    if (next.stockpile && (next.stockpile.x !== plot.stockpile.x || next.stockpile.z !== plot.stockpile.z)) player.stockpileMovedAt = this.time;
    Object.assign(plot, next);
    this._plotChanged(plot.id);
    return plot;
  }

  // Moving the stockpile is a slow job (the goods are real): not under attack, not with foreign
  // units around, and not more often than STOCKPILE_MOVE.COOLDOWN_S.
  _checkStockpileMove(player, plot) {
    const sinceAttack = this.time - (Number.isFinite(player.attackedAt) ? player.attackedAt : -Infinity);
    if (sinceAttack < STOCKPILE_MOVE.AFTER_ATTACK_S) fail(`Your land was attacked or raided ${Math.floor(sinceAttack)} s ago: the stockpile cannot be moved for ${Math.ceil(STOCKPILE_MOVE.AFTER_ATTACK_S - sinceAttack)} s more`);
    const o = this.origins[plot.id];
    for (const u of this.units.values()) {
      // only settlers can raid; a neighbour's settlers at home (12 away across the strip) do not count
      if (u.plotId === plot.id || u.kind !== 'settler' || plotAt(u.x, u.z) === u.plotId) continue;
      const dx = Math.max(o.x - u.x, 0, u.x - (o.x + PS)), dz = Math.max(o.z - u.z, 0, u.z - (o.z + PS));
      if (dhypot(dx, dz) < STOCKPILE_MOVE.FOREIGN_NEAR) fail(`The stockpile cannot be moved while foreign units are on or within ${STOCKPILE_MOVE.FOREIGN_NEAR} of your land (unit ${u.id})`);
    }
    const since = this.time - (Number.isFinite(player.stockpileMovedAt) ? player.stockpileMovedAt : -Infinity);
    if (since < STOCKPILE_MOVE.COOLDOWN_S) fail(`The stockpile was moved ${Math.floor(since)} s ago: wait ${Math.ceil(STOCKPILE_MOVE.COOLDOWN_S - since)} s before moving it again`);
  }

  // ---------- blueprints ----------

  saveBlueprint(playerId, name, partIds = null) {
    const { plot } = this._ownLand(playerId);
    let parts = plot.parts;
    if (given(partIds)) {
      if (!Array.isArray(partIds) || !partIds.length) fail('part_ids must be a non-empty array');
      const byId = new Map(plot.parts.map((p) => [p.id, p]));
      parts = partIds.map((id) => byId.get(id) || fail(`Part "${id}" is not on your land`));
    }
    if (!parts.length) fail('Your land has no parts to save');
    const minY = Math.min(...parts.map((p) => p.y));
    const rel = parts.map((p) => ({ shape: p.shape, material: p.material, x: p.x, y: round3(p.y - minY), z: p.z,
      sx: p.sx, sy: p.sy, sz: p.sz, rot: p.rot, gate: p.gate, color: p.color }));
    const bp = this.market.saveBlueprint(playerId, typeof name === 'string' ? name : '', rel);
    this._landChanged(playerId);
    return { id: bp.id, name: bp.name, author: bp.author, partCount: bp.partCount, cost: bp.cost };
  }

  placeBlueprint(playerId, blueprintId, { x, z, rot = 0, dryRun = false } = {}) {
    this._ownLand(playerId);
    const bp = this.market.getBlueprint(playerId, blueprintId);
    num(x, 0, PS, 'x');
    num(z, 0, PS, 'z');
    if (!given(rot)) rot = 0;
    if (![0, 90, 180, 270].includes(rot)) fail('rot must be 0, 90, 180 or 270');
    const turned = bp.parts.map((p) => {
      const v = rotVec(p.x, p.z, rot);
      return { ...p, x: v.x, z: v.z, rot: ((p.rot || 0) + rot) % 360 };
    });
    let minX = Infinity, minZ = Infinity;
    for (const p of turned) { const a = boxAabb(partBox(p)); minX = Math.min(minX, a.minX); minZ = Math.min(minZ, a.minZ); }
    const parts = turned.map((p) => ({ ...p, x: round3(p.x - minX + x), z: round3(p.z - minZ + z) }));
    for (const [i, p] of parts.entries()) {
      if (p.x < 0 || p.x > PS || p.z < 0 || p.z > PS) fail(`The blueprint does not fit at (${x}, ${z}) with rot ${rot}: parts[${i}] would be at (${p.x}, ${p.z})`);
    }
    return this.placeParts(playerId, parts, { dryRun });
  }

  // ---------- simulation ----------

  /**
   * Advances the world by `count` whole ticks of TICK_DT (= 1/CONFIG.TICK_HZ) seconds. There is
   * no dt argument: the host (index.js) decides how many ticks are due; the simulation never
   * sees the wall clock.
   */
  tick(count = 1) {
    if (!Number.isInteger(count) || count < 0) {
      throw new TypeError(`tick(count): count must be a whole number of ticks (got ${count}); each tick is 1/${CONFIG.TICK_HZ} s`);
    }
    for (let i = 0; i < count; i++) this._step();
  }

  _step() {
    const dt = TICK_DT;
    this.tickCount++;
    for (const p of this.players.values()) this._presence(p);
    for (const [id, t] of this.regrow) {
      const left = t - dt;
      if (left > 0) { this.regrow.set(id, left); continue; }
      this.regrow.delete(id);
      const node = this.nodes.get(id);
      if (node) {
        const blocked = this._nodeBlocks(node);
        node.amount = node.max;
        this._nodeChanged(node);
        if (this._nodeBlocks(node) !== blocked) this._rebuildNodeNav();   // a sapling grew into a tree
      }
    }
    this._noticePruneT += dt;
    if (this._noticePruneT >= NOTICE_PRUNE_S) { this._noticePruneT = 0; this._pruneNotices(); }
    this._tickUnits(dt);
    this._tickShots(dt);
    this._tickLoot(dt);
    // idle-land reclaim is a rule of the simulation, at fixed ticks with thresholds from the state
    if (this.tickCount % RECLAIM.EVERY_TICKS === 0) {
      this.reclaimIdlePlots(this.reclaimRules.emptyMs, { builtMs: this.reclaimRules.builtMs });
    }
    this._flush();
  }
}

// ---------- state hash ----------

/**
 * Canonical JSON: object keys sorted (code-unit order), arrays in order, numbers as JSON writes
 * them (exact shortest form; -0 → 0, non-finite → null), undefined members skipped. Maps and Sets
 * are not expected (snapshot() converts them).
 */
export function canonicalJson(v) {
  if (v === null || typeof v !== 'object') {
    if (typeof v === 'number') return Number.isFinite(v) ? JSON.stringify(v) : 'null';
    return v === undefined ? 'null' : JSON.stringify(v);
  }
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined || typeof x === 'function' ? 'null' : canonicalJson(x))).join(',')}]`;
  const keys = Object.keys(v).filter((k) => v[k] !== undefined && typeof v[k] !== 'function').sort(strCmp);
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(v[k])}`).join(',')}}`;
}

/** 128-bit non-cryptographic hash of a string (cyrb128: four Math.imul lanes), as 32 hex chars. */
export function hashHex(str) {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4; h2 ^= h1; h3 ^= h1; h4 ^= h1;
  return [h1, h2, h3, h4].map((h) => (h >>> 0).toString(16).padStart(8, '0')).join('');
}

Object.assign(World.prototype, unitMethods, needMethods);
