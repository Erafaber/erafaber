// Unit simulation, mixed into World.prototype (see world.js): recruiting, orders, pathing,
// gathering and hauling, raids, combat, shots, death and loot. All coordinates are world
// coordinates. Internal per-unit fields start with `_` and are never sent to clients.
import { CONFIG, WORLD_SIZE, plotAt } from './config.js';
import { MATERIALS, NODES, HARVEST, UNITS, RAID, STATIONS, WEAPONS, toolTier, bagTotal, bagMissing, bagAdd, bagSub, bagScale, bagText } from './rules.js';
import { partBox, stationBox, closestOnBox, pointInBox, dist, strCmp } from './world-geom.js';
import { dsin, dcos, datan2, dhypot, TAU } from './dmath.js';
import { freshNeeds, needsView } from './needs.js';

const PLOT_COUNT = CONFIG.GRID * CONFIG.GRID;
const PS = CONFIG.PLOT_SIZE;
const PATHS_PER_TICK = 16;        // A* searches per tick; the rest wait in a queue
// ... and the searches of one tick may expand at most this many cells in total (the first
// search of a tick always runs). A count, not a time budget, so every machine plans the same
// paths at the same tick.
export const PATH_EXPAND_BUDGET = 40000;   // about the old 8 ms on a desktop (~5000 expansions per ms)
const PATH_MAX_EXPAND = 40000;
const REPATH_S = 1;               // min seconds between re-plans for a moving goal
const STUCK_RETRY_S = 3;          // a blocked unit tries a new path this often
const GOAL_SLACK = 0.75;
const RETALIATE_S = 5;
const SHOT_STEP = 0.25;
const LOOT_PICK_R = 1;
const REPLACE_NODE_R = 14;
const ORDER_TYPES = ['idle', 'move', 'gather', 'guard', 'attack', 'raid', 'home'];
// Internal per-unit simulation fields. Every one of them influences later ticks, so all are
// saved (World.save → units[].sim) and restored exactly by load().
const SIM_FIELDS = ['_cd', '_retId', '_retT', '_trapCd', '_harvestT', '_phase', '_goal', '_path', '_pathIdx', '_pathReached',
  '_pathQueued', '_repathCd', '_stuckT', '_care', '_careCd', '_careHold'];
const SETTLER_NAMES = ['Ada', 'Ben', 'Cora', 'Dan', 'Elsa', 'Finn', 'Gwen', 'Hugo', 'Iris', 'Jack', 'Kira', 'Luke',
  'Mara', 'Noah', 'Olga', 'Paul', 'Rita', 'Seth', 'Tess', 'Victor', 'Yara', 'Zane', 'Lia', 'Cole', 'Bea', 'Tom', 'Nina', 'Ray'];
const DOG_NAMES = ['Rex', 'Buddy', 'Thor', 'Max', 'Popcorn', 'Spark', 'Wolf', 'Pip', 'Smoky', 'Biscuit'];

function fail(msg) { throw new Error(msg); }
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const given = (v) => v !== undefined && v !== null;
const r2 = (v) => Math.round(v * 100) / 100;
const lowerFirst = (t) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);
/** "10 iron, 2 iron ore": material display names, lowercase mid-sentence. */
export const bagNames = (bag) => Object.keys(bag).map((k) => `${bag[k]} ${lowerFirst(MATERIALS[k]?.name) || k}`).join(', ');
/** Item keys, most valuable (highest tier) first, then largest amount. */
const byValue = (bag) => Object.keys(bag).sort((a, b) => (MATERIALS[b].tier - MATERIALS[a].tier) || (bag[b] - bag[a]) || strCmp(a, b));

export function takeUpTo(from, room) {
  const out = {};
  for (const k of byValue(from)) {
    if (room <= 0) break;
    const n = Math.min(room, from[k]);
    if (n > 0) { out[k] = n; room -= n; }
  }
  return out;
}

export const unitMethods = {
  // ---------- creation and views ----------

  _makeUnit(kind, plotId, x, z, name, id = null) {
    const def = UNITS[kind];
    return {
      id: id ?? this._id('u'), kind, plotId, ownerId: this.plots[plotId].ownerId, name,
      x, z, angle: 0, hp: def.hp, maxHp: def.hp, weapon: null, carry: {}, order: { type: 'idle' }, state: 'idle',
      _cd: 0, _retId: null, _retT: 0, _trapCd: 0, _harvestT: 0, _phase: null,
      _goal: null, _path: null, _pathIdx: 0, _pathReached: false, _pathQueued: false, _repathCd: 0, _stuckT: 0,
      needs: freshNeeds(kind), _care: null, _careCd: {}, _careHold: 0,
    };
  },

  _unitName(kind) {
    if (kind === 'settler') return SETTLER_NAMES[this.rng.int(SETTLER_NAMES.length)];
    if (kind === 'animal') return DOG_NAMES[this.rng.int(DOG_NAMES.length)];
    return UNITS[kind].name;
  },

  /** Creates a unit near the stockpile (or at local `at`) on a free spot of its land. */
  _spawnUnit(plotId, kind, at = null) {
    const plot = this.plots[plotId];
    const o = this.origins[plotId];
    let x, z;
    if (at) { x = o.x + at.x; z = o.z + at.z; } else {
      const a = this.rng.next() * TAU, r = 2 + this.rng.next();
      x = o.x + plot.stockpile.x + dcos(a) * r;
      z = o.z + plot.stockpile.z + dsin(a) * r;
    }
    const f = this.nav.nearestFree(x, z, plotId);
    if (plotAt(f.x, f.z) === plotId) { x = f.x; z = f.z; }
    const u = this._makeUnit(kind, plotId, r2(x), r2(z), this._unitName(kind));
    this.units.set(u.id, u);
    return u;
  },

  _unitView(u) {
    return { id: u.id, kind: u.kind, plotId: u.plotId, ownerId: u.ownerId, name: u.name, x: r2(u.x), z: r2(u.z),
      angle: r2(u.angle), hp: Math.ceil(u.hp), maxHp: u.maxHp, weapon: u.weapon, carry: { ...u.carry },
      order: structuredClone(u.order), state: u.state, needs: needsView(u.needs) };
  },

  /** Exact unit state for saves and state hashes (no rounding, internals under `sim`). */
  _unitSave(u) {
    const sim = {};
    for (const k of SIM_FIELDS) sim[k.slice(1)] = u[k] === undefined ? null : structuredClone(u[k]);
    return { id: u.id, kind: u.kind, plotId: u.plotId, ownerId: u.ownerId, name: u.name, x: u.x, z: u.z, angle: u.angle,
      hp: u.hp, maxHp: u.maxHp, weapon: u.weapon, carry: { ...u.carry }, order: structuredClone(u.order), state: u.state,
      needs: { ...u.needs }, sim };
  },

  /** Restores the saved internals of a unit (older saves have none: the defaults of _makeUnit stay). */
  _loadUnitSim(unit, sim) {
    if (!isObj(sim)) return;
    const num = (v) => typeof v === 'number' && Number.isFinite(v);
    const pt = (v) => isObj(v) && num(v.x) && num(v.z);
    for (const k of ['cd', 'retT', 'trapCd', 'harvestT', 'repathCd', 'stuckT', 'careHold']) if (num(sim[k])) unit[`_${k}`] = sim[k];
    if (Number.isInteger(sim.pathIdx) && sim.pathIdx >= 0) unit._pathIdx = sim.pathIdx;
    for (const k of ['pathReached', 'pathQueued']) if (typeof sim[k] === 'boolean') unit[`_${k}`] = sim[k];
    if (typeof sim.retId === 'string') unit._retId = sim.retId;
    if (sim.phase === 'deliver') unit._phase = sim.phase;
    if (pt(sim.goal)) unit._goal = { x: sim.goal.x, z: sim.goal.z };
    if (Array.isArray(sim.path) && sim.path.every(pt)) unit._path = sim.path.map((p) => ({ x: p.x, z: p.z }));
    if (isObj(sim.careCd)) for (const k of Object.keys(sim.careCd)) if (num(sim.careCd[k])) unit._careCd[k] = sim.careCd[k];
    if (isObj(sim.care) && typeof sim.care.need === 'string' && typeof sim.care.kind === 'string') unit._care = structuredClone(sim.care);
  },

  dynamicState() {
    return {
      units: [...this.units.values()].map((u) => this._unitView(u)),
      shots: this.shots.map((s) => ({ id: s.id, x: r2(s.x), z: r2(s.z), ownerPlotId: s.ownerPlotId })),
      loot: this.loot.map((l) => ({ id: l.id, x: r2(l.x), z: r2(l.z), items: { ...l.items } })),
    };
  },

  _myUnit(playerId, unitId) {
    const { plot } = this._ownLand(playerId);
    const u = this.units.get(String(unitId));
    if (!u || u.plotId !== plot.id) fail(`Unit "${unitId}" is not one of your units`);
    return u;
  },

  _stockpileWorld(plotId) {
    const o = this.origins[plotId], sp = this.plots[plotId].stockpile;
    return { x: o.x + sp.x, z: o.z + sp.z };
  },

  // ---------- commands ----------

  recruit(playerId, kind, { x, z } = {}) {
    const { player, plot } = this._ownLand(playerId);
    if (!['settler', 'animal', 'ballista'].includes(kind)) fail('kind must be settler, animal or ballista');
    const mine = [...this.units.values()].filter((u) => u.plotId === plot.id);
    if (mine.length >= UNITS.MAX_PER_LAND) fail(`Your land already has ${mine.length} units (max ${UNITS.MAX_PER_LAND})`);
    if (kind === 'settler') {
      const settlers = mine.filter((u) => u.kind === 'settler').length;
      const housing = this._housing(plot);
      if (settlers >= housing) fail(`No free housing: ${settlers} settlers for ${housing} places. Build a bed (cost ${bagText(STATIONS.bed.cost)}) to house one more`);
    }
    const cost = UNITS[kind].cost;
    const missing = bagMissing(player.stock, cost);
    if (Object.keys(missing).length) fail(`Not enough materials to recruit a ${kind}: missing ${bagText(missing)} (cost ${bagText(cost)})`);
    let at = null;
    if (given(x) || given(z)) {
      for (const [v, k] of [[x, 'x'], [z, 'z']]) if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > PS) fail(`${k} must be a number from 0 to ${PS}`);
      const o = this.origins[plot.id];
      if (this.nav.isBlocked(o.x + x, o.z + z, plot.id)) fail(`The spot (${x}, ${z}) is blocked; pick a free spot`);
      at = { x, z };
    }
    bagSub(player.stock, cost);
    const u = this._spawnUnit(plot.id, kind, at);
    this._landChanged(player.id);
    return this._unitView(u);
  },

  dismissUnit(playerId, unitId) {
    const u = this._myUnit(playerId, unitId);
    const player = this.players.get(playerId);
    let items = { ...u.carry };
    if (u.weapon) bagAdd(items, { [u.weapon]: 1 });
    if (Object.keys(items).length && plotAt(u.x, u.z) === u.plotId) {
      // into the stockpile as far as it has room; the rest is dropped where the unit stood
      items = this._addCapped(player, items).lost;
      this._landChanged(playerId);
    }
    if (Object.keys(items).length) this._dropLoot(u.x, u.z, items);
    this.units.delete(u.id);
    return { dismissed: u.id };
  },

  equipUnit(playerId, unitId, weapon) {
    const u = this._myUnit(playerId, unitId);
    const player = this.players.get(playerId);
    if (u.kind !== 'settler') fail('Only settlers can use weapons');
    if (weapon === undefined) weapon = null;
    if (weapon !== null && weapon !== 'bow' && weapon !== 'crossbow') fail('weapon must be "bow", "crossbow" or null');
    if (u.weapon === weapon) return this._unitView(u);
    if (plotAt(u.x, u.z) !== u.plotId) fail(`${u.name} must be on your land to change weapons (order it home first)`);
    if (weapon && !(player.stock[weapon] > 0)) fail(`No ${weapon} in stock (craft one: recipe "${weapon}")`);
    if (!weapon && this._room(playerId) < 1) fail(`Not enough storage to put the ${u.weapon} back in the stockpile; build crates or use materials first`);
    if (weapon) bagSub(player.stock, { [weapon]: 1 });
    if (u.weapon) bagAdd(player.stock, { [u.weapon]: 1 });
    u.weapon = weapon;
    this._landChanged(playerId);
    return this._unitView(u);
  },

  _validOrder(order) {
    if (!isObj(order)) fail('order must be an object like {"type": "idle"}');
    const t = order.type;
    if (!ORDER_TYPES.includes(t)) fail(`order.type must be one of: ${ORDER_TYPES.join(', ')}`);
    const coord = (v, k) => {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > WORLD_SIZE) fail(`order.${k} must be a world coordinate from 0 to ${WORLD_SIZE}`);
      return v;
    };
    switch (t) {
      case 'idle': case 'home': return { type: t };
      case 'move': case 'guard': return { type: t, x: coord(order.x, 'x'), z: coord(order.z, 'z') };
      case 'gather':
        if (typeof order.nodeId !== 'string') fail('order.nodeId must be a node id');
        return { type: t, nodeId: order.nodeId };
      case 'raid':
        if (!Number.isInteger(order.plotId) || order.plotId < 0 || order.plotId >= PLOT_COUNT) fail(`order.plotId must be a land id from 0 to ${PLOT_COUNT - 1}`);
        return { type: t, plotId: order.plotId };
      default: {
        const tg = order.target;
        if (!isObj(tg) || !['unit', 'part', 'station'].includes(tg.kind) || typeof tg.id !== 'string') {
          fail('order.target must be {kind: "unit"|"part"|"station", id, plotId?}');
        }
        const target = { kind: tg.kind, id: tg.id };
        if (given(tg.plotId)) {
          if (!Number.isInteger(tg.plotId)) fail('order.target.plotId must be an integer');
          target.plotId = tg.plotId;
        }
        return { type: t, target };
      }
    }
  },

  _cannotTake(u, o) {
    if (u.kind === 'ballista' && !['idle', 'guard', 'attack'].includes(o.type)) return 'a ballista never moves';
    if ((o.type === 'gather' || o.type === 'raid') && UNITS[u.kind].carry <= 0) return `a ${u.kind} cannot carry anything`;
    if (u.kind === 'animal' && (o.type === 'move' || o.type === 'guard') && plotAt(o.x, o.z) !== u.plotId) return 'a guard dog never leaves its land';
    return null;
  },

  _resetUnitPlan(u) {
    u._phase = null; u._goal = null; u._path = null; u._pathIdx = 0; u._repathCd = 0; u._stuckT = 0; u._harvestT = 0;
  },

  _setOrder(u, order) {
    u.order = order;
    this._resetUnitPlan(u);
  },

  orderUnits(playerId, unitIds, order) {
    const { player, plot } = this._ownLand(playerId);
    if (!Array.isArray(unitIds) || unitIds.length === 0) fail('unitIds must be a non-empty array');
    if (unitIds.length > 100) fail('Too many unit ids');
    const units = [...new Set(unitIds.map(String))].map((id) => this._myUnit(playerId, id));
    const o = this._validOrder(order);
    if (o.type === 'gather') {
      const node = this.nodes.get(o.nodeId);
      if (!node) fail(`Node "${o.nodeId}" not found`);
      if (!NODES[node.type].gives) fail(`Node "${node.id}" is a ${node.type} (water): it cannot be gathered. Units drink from ponds and wells by themselves when thirsty`);
      const need = NODES[node.type].tool;
      if (toolTier(player.stock) < need) fail(`Harvesting ${NODES[node.type].name.toLowerCase()} (${node.type}) needs tool tier ${need}; your land has ${toolTier(player.stock)}. Craft ${need >= 2 ? 'iron tools (iron_tools)' : 'stone tools (stone_tools)'} first`);
      if (node.plotId !== null && node.plotId !== plot.id && this.plots[node.plotId].truce) fail('That land is in truce: its nodes cannot be harvested now');
    } else if (o.type === 'attack') {
      const t = this._resolveTarget(o.target);
      if (!t) fail(`Target ${o.target.kind} "${o.target.id}" not found`);
      if (t.plotId === plot.id) fail('You cannot attack your own land or units');
      if (!this._canHurt(t)) fail('That target is protected by truce (its owner is offline)');
    } else if (o.type === 'raid') {
      const target = this.plots[o.plotId];
      if (o.plotId === plot.id) fail('You cannot raid your own land');
      if (!target.ownerId) fail(`Land ${o.plotId} has no owner`);
      if (target.truce) fail(`Land ${o.plotId} is in truce (its owner is offline) and cannot be raided now`);
    }
    let ordered = 0;
    const skipped = [];
    for (const u of units) {
      const why = this._cannotTake(u, o);
      if (why) { skipped.push({ id: u.id, reason: why }); continue; }
      const own = structuredClone(o);
      if (u.kind === 'ballista' && own.type === 'guard') { own.x = u.x; own.z = u.z; }
      this._setOrder(u, own);
      this._orderInterruptsCare(u);   // the order runs now, not after the meal / nap
      ordered++;
    }
    if (!ordered) fail(`No unit could take this order: ${skipped.map((s) => `${s.id}: ${s.reason}`).join('; ')}`);
    return { ordered, skipped };
  },

  // Owner went offline long enough: units finish their trip, go home and idle.
  _truceRecall(plotId) {
    for (const u of this.units.values()) {
      if (u.plotId !== plotId || (u.order.type === 'idle' && plotAt(u.x, u.z) === plotId)) continue;
      this._setOrder(u, u.kind === 'ballista' ? { type: 'idle' } : { type: 'home' });
    }
  },

  // ---------- targets and damage ----------

  _resolveTarget(t) {
    if (!t) return null;
    if (t.kind === 'unit') {
      const u = this.units.get(t.id);
      return u ? { kind: 'unit', unit: u, plotId: u.plotId } : null;
    }
    const e = t.kind === 'part' ? this._partById.get(t.id) : this._stationById.get(t.id);
    if (!e || (given(t.plotId) && e.plotId !== t.plotId)) return null;
    return t.kind === 'part' ? { kind: 'part', part: e.part, plotId: e.plotId } : { kind: 'station', station: e.station, plotId: e.plotId };
  },

  _targetBox(t) {
    const o = this.origins[t.plotId];
    return t.kind === 'part' ? partBox(t.part, o.x, o.z) : stationBox(t.station, STATIONS[t.station.type].size, o.x, o.z);
  },

  /** Units standing on their own land in truce cannot be hurt. */
  _canHurtUnit(u) { return !(this.plots[u.plotId].truce && plotAt(u.x, u.z) === u.plotId); },
  _canHurt(t) { return t.kind === 'unit' ? this._canHurtUnit(t.unit) : !this.plots[t.plotId].truce; },

  _weaponOf(u) {
    if (u.kind === 'settler') return WEAPONS[MATERIALS[u.weapon]?.weapon || 0];
    const a = UNITS[u.kind].attack;
    return { damage: a.damage, range: a.range, cooldownS: a.cooldownS, speed: a.speed || 0, vsParts: a.vsParts ?? 1 };
  },

  /** Aim point, distance to the target's edge, and the part to ignore in line-of-sight tests. */
  _aim(u, t) {
    if (t.kind === 'unit') {
      const v = t.unit;
      return { x: v.x, z: v.z, d: dist(u.x, u.z, v.x, v.z) - UNITS[v.kind].radius, ignore: null };
    }
    const c = closestOnBox(u.x, u.z, this._targetBox(t));
    return { x: c.x, z: c.z, d: c.dist, ignore: t.kind === 'part' ? t.part.id : null };
  },

  /** First solid part on the segment (end points excluded) → { part, plotId } | null. */
  _rayBlocker(x1, z1, x2, z2, ignoreId = null) {
    const n = Math.ceil(dist(x1, z1, x2, z2) / SHOT_STEP);
    for (let i = 1; i < n; i++) {
      const f = i / n;
      const hit = this._solidPartAt(x1 + (x2 - x1) * f, z1 + (z2 - z1) * f, ignoreId);
      if (hit) return hit;
    }
    return null;
  },

  // Can `u` hit `t` from where it stands? Ranged shots need a clear line, except that when
  // sieging a part/station a part of the same land in the way is fair game (the shot hits it).
  _canStrike(u, t, w = this._weaponOf(u), aim = this._aim(u, t)) {
    if (aim.d > w.range) return false;
    if (w.speed === 0) return true;
    const b = this._rayBlocker(u.x, u.z, aim.x, aim.z, aim.ignore);
    return !b || (t.kind !== 'unit' && b.plotId === t.plotId);
  },

  _damageUnit(t, amount, attacker, byPlotId) {
    if (!this.units.has(t.id) || !this._canHurtUnit(t)) return false;
    t.hp -= amount;
    this.emit('event', { kind: 'hit', x: r2(t.x), z: r2(t.z), amount });
    if (attacker) { t._retId = attacker.id; t._retT = RETALIATE_S; }
    if (plotAt(t.x, t.z) === t.plotId) {
      this._markAttacked(t.plotId);
      this._notice(t.ownerId, 'attacked', 'Your land is under attack!');
    }
    if (t.hp <= 0) this._killUnit(t, byPlotId);
    return true;
  },

  // `cause`: null (combat, trap) or the need that killed it ('hunger' | 'thirst').
  _killUnit(u, byPlotId, cause = null) {
    const items = { ...u.carry };
    if (u.weapon) bagAdd(items, { [u.weapon]: 1 });
    const drop = bagScale(items, UNITS.DEATH_DROP);
    if (Object.keys(drop).length) this._dropLoot(u.x, u.z, drop);
    this.units.delete(u.id);
    this.emit('event', { kind: 'kill', unitId: u.id, unitName: u.name, plotId: u.plotId, byPlotId: byPlotId ?? null, cause });
    const victim = this.players.get(u.ownerId);
    if (victim) { victim.stats.losses++; this._landChanged(victim.id); }
    const killerId = Number.isInteger(byPlotId) ? this.plots[byPlotId]?.ownerId : null;
    const killer = killerId ? this.players.get(killerId) : null;
    if (killer) { killer.stats.kills++; this._landChanged(killer.id); }
    const how = cause === 'hunger' ? ' of hunger' : cause === 'thirst' ? ' of thirst' : '';
    const advice = cause === 'hunger' ? ' Keep food in the stockpile.' : cause === 'thirst' ? ' Your land needs water (a pond or a well).' : '';
    this._notice(u.ownerId, `death:${u.id}`, `${UNITS[u.kind].name} ${u.name} died${how}.${advice}`);
  },

  _dropLoot(x, z, items) {
    this.loot.push({ id: this._id('l'), x: r2(x), z: r2(z), items, _ttl: UNITS.LOOT_TTL_S });
  },

  _hit(u, t, damage, vsParts = 1) {
    if (t.kind === 'unit') this._damageUnit(t.unit, damage, u, u.plotId);
    else if (t.kind === 'part') this._damagePart(t.plotId, t.part, damage * vsParts, u.plotId);
    else this._damageStation(t.plotId, t.station, damage, u.plotId);
  },

  _fire(u, aim, w, t) {
    const a = datan2(aim.z - u.z, aim.x - u.x);
    // a shot at a unit homes in on it (see _tickShots): give it the extra flight a fleeing target needs
    const flee = t.kind === 'unit' ? (UNITS[t.unit.kind].speed * (w.range + 1)) / w.speed : 0;
    this.shots.push({
      id: this._id('sh'), x: u.x, z: u.z, ownerPlotId: u.plotId,
      _vx: dcos(a) * w.speed, _vz: dsin(a) * w.speed, _speed: w.speed, _left: w.range + 1 + flee, _dmg: w.damage, _vsParts: w.vsParts ?? 1,
      _from: u.id, _tKind: t.kind, _tId: t.kind === 'unit' ? t.unit.id : t.kind === 'part' ? t.part.id : t.station.id, _tPlot: t.plotId,
    });
  },

  // Attack `t` if it is in reach, else (if allowed) walk towards it.
  _fight(u, t, dt, chase) {
    const w = this._weaponOf(u);
    const aim = this._aim(u, t);
    if (this._canStrike(u, t, w, aim)) {
      u.angle = datan2(aim.z - u.z, aim.x - u.x);
      u.state = 'fighting';
      if (u._cd <= 0) {
        u._cd = w.cooldownS / this._needMult(u).work;   // low needs slow the attack rate
        if (w.speed > 0) this._fire(u, aim, w, t); else this._hit(u, t, w.damage, w.vsParts ?? 1);
      }
      return;
    }
    if (!chase || UNITS[u.kind].speed <= 0) { u.state = u.kind === 'ballista' ? 'guarding' : 'fighting'; return; }
    const r = this._moveToward(u, aim.x, aim.z, 0, dt);
    u.state = r === 'stuck' ? 'blocked' : 'walking';
  },

  _nearestFoe(u, candidates, maxD, center = null) {
    let best = null, bestD = Infinity;
    const cx = center ? center.x : u.x, cz = center ? center.z : u.z;
    for (const c of candidates || []) {
      if (c.plotId === u.plotId || !this.units.has(c.id) || !this._canHurtUnit(c)) continue;
      if (dist(cx, cz, c.x, c.z) > maxD) continue;
      const d = dist(u.x, u.z, c.x, c.z);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  },

  // Automatic defence, guard duty and retaliation. → true when the unit acted this tick.
  _autoCombat(u, dt, ctx, at) {
    const o = u.order;
    if (o.type === 'attack') return false;
    let target = null, chase = UNITS[u.kind].speed > 0;
    if (!this.plots[u.plotId].truce) {
      const armed = u.kind !== 'settler' || !!u.weapon;
      if (armed && at === u.plotId && (u.kind !== 'settler' || o.type === 'idle' || o.type === 'guard')) {
        const reach = u.kind === 'ballista' ? this._weaponOf(u).range + 1 : Infinity;
        target = this._nearestFoe(u, ctx.foreignOn.get(u.plotId), reach, null);
      }
      if (!target && o.type === 'guard') target = this._nearestFoe(u, ctx.list, UNITS.AGGRO, { x: o.x, z: o.z });
    }
    if (!target && u._retId && u._retT > 0) {
      const a = this.units.get(u._retId);
      const t = a && { kind: 'unit', unit: a, plotId: a.plotId };
      if (a && a.plotId !== u.plotId && this._canHurtUnit(a) && this._canStrike(u, t)) { target = a; chase = false; }
    }
    if (!target) return false;
    this._fight(u, { kind: 'unit', unit: target, plotId: target.plotId }, dt, chase);
    return true;
  },

  // ---------- movement ----------

  _requestPath(u, x, z) {
    u._goal = { x, z };
    u._repathCd = REPATH_S;
    if (!u._pathQueued) { u._pathQueued = true; this._pathQueue.push(u.id); }
  },

  _processPaths() {
    let n = 0, used = 0;
    while (this._pathQueue.length && n < PATHS_PER_TICK && (n === 0 || used < PATH_EXPAND_BUDGET)) {
      const u = this.units.get(this._pathQueue.shift());
      if (!u || !u._pathQueued) continue;
      u._pathQueued = false;
      if (!u._goal) continue;
      n++;
      const r = this.nav.findPath({ x: u.x, z: u.z }, u._goal, { passGatesOf: u.plotId, maxExpand: PATH_MAX_EXPAND });
      used += r.expanded;
      u._path = r.points;
      u._pathIdx = 0;
      u._pathReached = r.reached;
      u._stuckT = 0;
    }
  },

  /** Walk towards (x, z). → 'arrived' | 'moving' | 'pending' (waiting for a path) | 'stuck' (cannot get closer). */
  _moveToward(u, x, z, near, dt) {
    const speed = UNITS[u.kind].speed * this._needMult(u).speed;
    if (speed <= 0) return 'stuck';
    if (dist(u.x, u.z, x, z) <= near) { u._path = null; u._stuckT = 0; return 'arrived'; }
    const g = u._goal;
    if (!g || (dist(g.x, g.z, x, z) > GOAL_SLACK && (!u._path || u._repathCd <= 0))) this._requestPath(u, x, z);
    if (!u._path) return 'pending';
    const pts = u._path;
    let step = speed * dt;
    while (step > 1e-6 && u._pathIdx < pts.length) {
      const p = pts[u._pathIdx];
      const dx = p.x - u.x, dz = p.z - u.z, dd = dhypot(dx, dz);
      if (dd < 1e-6) { u._pathIdx++; continue; }
      const s = Math.min(step, dd);
      const nx = u.x + (dx / dd) * s, nz = u.z + (dz / dd) * s;
      if (this.nav.isBlocked(nx, nz, u.plotId) && !this.nav.isBlocked(u.x, u.z, u.plotId)) {
        // something was built on the way: plan again
        u._path = null;
        this._requestPath(u, x, z);
        return 'pending';
      }
      if (u.kind === 'animal' && plotAt(nx, nz) !== u.plotId) { u._pathIdx = pts.length; u._pathReached = false; break; }
      u.x = nx; u.z = nz;
      u.angle = datan2(dz, dx);
      step -= s;
      if (s >= dd - 1e-9) u._pathIdx++;
    }
    if (u._pathIdx < pts.length) return 'moving';
    if (u._pathReached && dist(u._goal.x, u._goal.z, x, z) <= GOAL_SLACK) return 'arrived';
    u._stuckT += dt;
    if (u._stuckT > STUCK_RETRY_S) { u._stuckT = 0; this._requestPath(u, x, z); }
    return 'stuck';
  },

  // ---------- economy helpers ----------

  _deliver(u) {
    const player = this.players.get(u.ownerId);
    if (!player) return;
    const moved = takeUpTo(u.carry, this._room(player.id));   // escrow in market offers counts too
    if (!Object.keys(moved).length) return;
    bagSub(u.carry, moved);
    bagAdd(player.stock, moved);
    this._landChanged(player.id);
  },

  /** Walk to the own stockpile and unload. → 'done' | 'full' | 'walking' */
  _goDeliver(u, dt) {
    const sp = this._stockpileWorld(u.plotId);
    if (dist(u.x, u.z, sp.x, sp.z) <= RAID.REACH) {
      u._path = null;
      if (bagTotal(u.carry) > 0) this._deliver(u);
      if (bagTotal(u.carry) === 0) return 'done';
      u.state = 'full';
      this._notice(u.ownerId, 'full', 'Stockpile full: settlers are waiting at the stockpile. Build crates or spend materials.');
      return 'full';
    }
    const r = this._moveToward(u, sp.x, sp.z, RAID.REACH - 0.2, dt);
    u.state = r === 'stuck' ? 'blocked' : bagTotal(u.carry) > 0 ? 'hauling' : 'walking';
    return 'walking';
  },

  _nearestNode(from, ux, uz) {
    let best = null, bestD = Infinity;
    for (const n of this.nodes.values()) {
      if (n.type !== from.type || n.id === from.id || n.amount <= 0 || n.plotId !== from.plotId) continue;
      if (dist(n.x, n.z, from.x, from.z) > REPLACE_NODE_R) continue;
      const d = dist(n.x, n.z, ux, uz);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  },

  _steal(u, target) {
    const victim = this.players.get(target.ownerId);
    const thief = this.players.get(u.ownerId);
    if (!victim) return;
    const room = UNITS[u.kind].carry - bagTotal(u.carry);
    const items = takeUpTo(victim.stock, room);
    bagSub(victim.stock, items);
    // goods escrowed in market offers are kept at the same stockpile: raiders take them too
    // (the offers they come from are cancelled)
    const fromEscrow = room - bagTotal(items) > 0 ? this.market.seizeEscrow(victim.id, room - bagTotal(items)) : {};
    bagAdd(items, fromEscrow);
    const n = bagTotal(items);
    if (!n) return;
    bagAdd(u.carry, items);
    victim.stats.raided += n;
    this._markAttacked(target.id);
    if (thief) thief.stats.stolen += n;
    this.emit('event', { kind: 'raid', fromPlotId: u.plotId, toPlotId: target.id, items });
    this._notice(victim.id, 'raided', `Your land was raided: ${bagNames(items)}.`, 5);
    this._landChanged(victim.id);
  },

  _pickLoot(u) {
    let room = UNITS[u.kind].carry - bagTotal(u.carry);
    if (room <= 0) return;
    for (const l of this.loot) {
      if (dist(u.x, u.z, l.x, l.z) > LOOT_PICK_R) continue;
      const got = takeUpTo(l.items, room);
      bagSub(l.items, got);
      bagAdd(u.carry, got);
      room -= bagTotal(got);
      if (room <= 0) break;
    }
    this.loot = this.loot.filter((l) => Object.keys(l.items).length > 0);
  },

  // ---------- per-tick simulation ----------

  _tickUnits(dt) {
    this._processPaths();
    const list = [...this.units.values()];
    const foreignOn = new Map();
    const settlers = new Array(PLOT_COUNT).fill(0);
    const count = new Array(PLOT_COUNT).fill(0);
    for (const u of list) {
      const at = plotAt(u.x, u.z);
      if (at >= 0 && at !== u.plotId) {
        if (!foreignOn.has(at)) foreignOn.set(at, []);
        foreignOn.get(at).push(u);
      }
      count[u.plotId]++;
      if (u.kind === 'settler') settlers[u.plotId]++;
    }
    const ctx = { list, foreignOn };
    for (const u of list) if (this.units.has(u.id)) this._tickUnit(u, dt, ctx);
    for (const plot of this.plots) {
      if (!plot.ownerId || settlers[plot.id] > 0) { this._wanderT[plot.id] = 0; continue; }
      this._wanderT[plot.id] += dt;
      if (this._wanderT[plot.id] >= UNITS.WANDERER_S && count[plot.id] < UNITS.MAX_PER_LAND) {
        this._wanderT[plot.id] = 0;
        const u = this._spawnUnit(plot.id, 'settler');
        this._notice(plot.ownerId, `wanderer:${u.id}`, `A wanderer arrived on your land: ${u.name}.`);
      }
    }
  },

  _tickUnit(u, dt, ctx) {
    u._cd -= dt; u._retT -= dt; u._repathCd -= dt; u._trapCd -= dt;
    if (this._decayNeeds(u, dt)) return;   // died of hunger or thirst
    const home = this.plots[u.plotId];
    const at = plotAt(u.x, u.z);
    // no healing while starving or dying of thirst (else HOME_REGEN would cancel the damage)
    if (at === u.plotId && u.hp < u.maxHp && !this._needEmpty(u)) {
      let heal = UNITS.HOME_REGEN;
      const o = this.origins[u.plotId];
      for (const st of home.stations) {
        const h = STATIONS[st.type].heal;
        if (h && dist(u.x, u.z, o.x + st.x, o.z + st.z) <= h.radius) heal += h.perS;
      }
      u.hp = Math.min(u.maxHp, u.hp + heal * dt);
    }
    if (at >= 0 && at !== u.plotId && u._trapCd <= 0) {
      const o = this.origins[at];
      for (const st of this.plots[at].stations) {
        const trap = STATIONS[st.type].trap;
        if (!trap || !pointInBox(u.x - o.x, u.z - o.z, stationBox(st, STATIONS[st.type].size))) continue;
        u._trapCd = trap.cooldownS;
        this._damageUnit(u, trap.damage, null, at);
        if (!this.units.has(u.id)) return;
        break;
      }
    }
    if (this._collapsed(u)) { this._tickCare(u, dt); return; }   // asleep where it fell: cannot act
    if (UNITS[u.kind].carry > 0 && this.loot.length) this._pickLoot(u);
    // a unit looking after a need at 0 leaves the fight; otherwise fighting comes first
    this._emptyNeedCare(u, at);   // hunger or thirst at 0: plans that care now, even mid-fight
    if (!this._careUrgent(u) && this._autoCombat(u, dt, ctx, at)) {
      if (u._care) {   // woken up / interrupted: walks back to its bed, pile or water after the fight
        this._leaveBed(u, u._care);
        u._care.acting = false;
      }
      return;
    }
    if (this._tickNeeds(u, dt, at)) return;   // eating, drinking, sleeping (then the same order resumes)
    const o = u.order;
    switch (o.type) {
      case 'idle': u.state = 'idle'; u._path = null; break;
      case 'move': {
        const r = this._moveToward(u, o.x, o.z, 0.3, dt);
        if (r === 'arrived') { this._setOrder(u, { type: 'idle' }); u.state = 'idle'; } else u.state = r === 'stuck' ? 'blocked' : 'walking';
        break;
      }
      case 'guard': {
        if (dist(u.x, u.z, o.x, o.z) <= 0.6 || UNITS[u.kind].speed <= 0) { u.state = 'guarding'; u._path = null; break; }
        const r = this._moveToward(u, o.x, o.z, 0.4, dt);
        u.state = r === 'stuck' ? 'blocked' : r === 'arrived' ? 'guarding' : 'walking';
        break;
      }
      case 'home':
        if (this._goDeliver(u, dt) === 'done') { this._setOrder(u, { type: 'idle' }); u.state = 'idle'; }
        break;
      case 'gather': this._tickGather(u, dt); break;
      case 'raid': this._tickRaid(u, dt); break;
      case 'attack': {
        const t = this._resolveTarget(o.target);
        if (!t) { this._setOrder(u, { type: 'idle' }); u.state = 'idle'; break; }
        if (!this._canHurt(t)) {
          this._notice(u.ownerId, 'truce-target', 'The target is under truce (owner offline) and cannot be attacked.');
          this._setOrder(u, { type: 'idle' }); u.state = 'idle'; break;
        }
        let chase = UNITS[u.kind].speed > 0;
        if (u.kind === 'animal' && t.kind === 'unit' && plotAt(t.unit.x, t.unit.z) !== u.plotId) chase = false;
        this._fight(u, t, dt, chase);
        break;
      }
      default: this._setOrder(u, { type: 'idle' });
    }
  },

  _tickGather(u, dt) {
    if (u._phase === 'deliver') { if (this._goDeliver(u, dt) === 'done') { u._phase = null; u._goal = null; u._path = null; } return; }
    const node = this.nodes.get(u.order.nodeId);
    const cap = UNITS[u.kind].carry;
    const load = bagTotal(u.carry);
    const giveUp = (key, text) => {
      if (key) this._notice(u.ownerId, key, text);
      this._setOrder(u, load > 0 ? { type: 'home' } : { type: 'idle' });
      u.state = 'idle';
    };
    if (!node) return giveUp();
    if (load >= cap) { u._phase = 'deliver'; u._goal = null; u._path = null; return; }
    if (node.amount <= 0) {
      const alt = this._nearestNode(node, u.x, u.z);
      if (alt) { u.order = { type: 'gather', nodeId: alt.id }; u._goal = null; u._path = null; return; }
      if (load > 0) { u._phase = 'deliver'; u._goal = null; u._path = null; return; }
      // fruit regrows: a food gatherer waits by its bush instead of dropping the order, so food
      // stays renewable without re-ordering after every harvest (other materials: go idle)
      const def = NODES[node.type];
      if (def.gives === 'food' && def.regrowS > 0 && this.regrow.has(node.id)) {
        if (dist(u.x, u.z, node.x, node.z) <= HARVEST.REACH) { u._path = null; u._harvestT = 0; u.state = 'waiting'; return; }
        const r = this._moveToward(u, node.x, node.z, HARVEST.REACH - 0.2, dt);
        u.state = r === 'stuck' ? 'blocked' : 'walking';
        return;
      }
      return giveUp();
    }
    if (node.plotId !== null && node.plotId !== u.plotId && this.plots[node.plotId].truce) {
      return giveUp('truce-node', 'That land is under truce: its resources cannot be gathered right now.');
    }
    const def = NODES[node.type];
    if (!def.gives) return giveUp();   // water is not harvested
    const tier = toolTier(this.players.get(u.ownerId)?.stock);
    if (tier < def.tool) return giveUp(`tool:${node.type}`, `Your land needs better tools to gather ${def.name}.`);
    if (dist(u.x, u.z, node.x, node.z) <= HARVEST.REACH) {
      u._path = null;
      u.state = 'harvesting';
      u.angle = datan2(node.z - u.z, node.x - u.x);
      u._harvestT += dt * this._needMult(u).work;   // low needs slow the work
      const iv = HARVEST.intervalS(tier, def.tool);
      while (u._harvestT >= iv && node.amount > 0 && bagTotal(u.carry) < cap) {
        u._harvestT -= iv;
        node.amount--;
        bagAdd(u.carry, { [def.gives]: 1 });
        this._nodeChanged(node);
        if (node.amount === 0) {
          this.regrow.set(node.id, def.regrowS);
          if (node.planted) this._rebuildNodeNav();   // a felled planted tree leaves a walkable stump
        }
      }
      if (bagTotal(u.carry) >= cap) { u._phase = 'deliver'; u._harvestT = 0; u._goal = null; u._path = null; }
      return;
    }
    u._harvestT = 0;
    const r = this._moveToward(u, node.x, node.z, HARVEST.REACH - 0.2, dt);
    u.state = r === 'stuck' ? 'blocked' : 'walking';
  },

  _tickRaid(u, dt) {
    if (u._phase === 'deliver') {
      if (this._goDeliver(u, dt) === 'done') { this._setOrder(u, { type: 'idle' }); u.state = 'idle'; }
      return;
    }
    const target = this.plots[u.order.plotId];
    if (!target?.ownerId) { this._setOrder(u, { type: 'home' }); return; }
    if (target.truce) {
      this._notice(u.ownerId, 'truce-raid', 'That land entered truce: it cannot be raided right now.');
      this._setOrder(u, { type: 'home' });
      return;
    }
    const sp = this._stockpileWorld(target.id);
    if (dist(u.x, u.z, sp.x, sp.z) <= RAID.REACH) {
      this._steal(u, target);
      u._phase = 'deliver'; u._goal = null; u._path = null;
      return;
    }
    const r = this._moveToward(u, sp.x, sp.z, RAID.REACH - 0.2, dt);
    u.state = r === 'stuck' ? 'blocked' : 'raiding';
  },

  _tickShots(dt) {
    if (!this.shots.length) return;
    const keep = [];
    for (const s of this.shots) {
      const travel = s._speed * dt;
      const steps = Math.max(1, Math.ceil(travel / SHOT_STEP));
      const foes = [...this.units.values()].filter((u) => u.plotId === s._tPlot);
      let done = false;
      const homing = s._tKind === 'unit' ? this.units.get(s._tId) : null;
      for (let i = 0; i < steps && !done; i++) {
        // A shot at a unit follows it (a bolt aimed where a runner was would always miss); it
        // still flies sub-step by sub-step, so solid parts in the way stop it as before.
        if (homing && this.units.has(homing.id)) {
          const dx = homing.x - s.x, dz = homing.z - s.z, dd = dhypot(dx, dz);
          if (dd > 1e-6) { s._vx = (dx / dd) * s._speed; s._vz = (dz / dd) * s._speed; }
        }
        s.x += (s._vx * dt) / steps;
        s.z += (s._vz * dt) / steps;
        s._left -= travel / steps;
        if (s._left <= 0 || s.x < 0 || s.z < 0 || s.x >= WORLD_SIZE || s.z >= WORLD_SIZE) { done = true; break; }
        const shooter = this.units.get(s._from) || null;
        for (const f of foes) {
          if (this.units.has(f.id) && dist(s.x, s.z, f.x, f.z) <= UNITS[f.kind].radius + 0.15) {
            this._damageUnit(f, s._dmg, shooter, s.ownerPlotId);
            done = true;
            break;
          }
        }
        if (done) break;
        if (s._tKind !== 'unit') {
          const t = this._resolveTarget({ kind: s._tKind, id: s._tId });
          if (t && pointInBox(s.x, s.z, this._targetBox(t), 0.1)) {
            if (t.kind === 'part') this._damagePart(t.plotId, t.part, s._dmg * (s._vsParts ?? 1), s.ownerPlotId);
            else this._damageStation(t.plotId, t.station, s._dmg, s.ownerPlotId);
            done = true;
            break;
          }
        }
        const hit = this._solidPartAt(s.x, s.z);
        if (hit) {
          if (hit.plotId === s._tPlot) this._damagePart(hit.plotId, hit.part, s._dmg * (s._vsParts ?? 1), s.ownerPlotId);
          done = true;
        }
      }
      if (!done) keep.push(s);
    }
    this.shots = keep;
  },

  _tickLoot(dt) {
    if (!this.loot.length) return;
    for (const l of this.loot) l._ttl -= dt;
    this.loot = this.loot.filter((l) => l._ttl > 0 && Object.keys(l.items).length > 0);
  },
};
