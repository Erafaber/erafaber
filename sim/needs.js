// Hunger, thirst and tiredness (SPEC "Needs"), mixed into World.prototype (see world.js).
// Every unit kind listed in NEED_KINDS has `needs: {need: 0..100}`. Needs decay (faster while
// working); when one gets low the unit looks after itself through a *care* overlay
// (`u._care`) that runs instead of its order and leaves `u.order` untouched, so the unit
// resumes exactly the same order afterwards. Coordinates are world coordinates.
import { CRATER_PLOT, plotAt } from './config.js';
import { NEEDS, NEED_KINDS, NODES, STATIONS, RAID, bagSub, bagTotal } from './rules.js';
import { stationBox, closestOnBox, dist } from './world-geom.js';
import { datan2 } from './dmath.js';

// Order in which low needs are looked after (thirst kills fastest).
const CARE_ORDER = ['thirst', 'hunger', 'energy'];
const WORK_STATES = new Set(['harvesting', 'hauling', 'fighting']);
const EAT_UNTIL = 90;              // SPEC: eat until >= 90
const CARE_MAX_S = 120;            // a care trip that has not reached its goal by then is given up...
const CARE_RETRY_S = 20;           // ... and that need is not looked after again for this long
const CARE_STUCK_S = 10;           // same when the way there is blocked (walled in) this long
const NO_FOOD_RETRY_S = 15;        // no food in stock: back to work, check again after this
const BED_REACH = 1.2;             // distance from a bed's footprint to sleep in it
const GROUND_REACH = RAID.REACH + 1;   // sleeping on the ground near the stockpile
const NOTICE_S = 60;               // cooldown of the land-wide needs notices
const DYING_NOTICE_S = 30;         // cooldown of the per-unit "starving / dying of thirst" notice
export const ORDER_HOLD_S = 25;    // a player's order interrupts a care trip; needs above 0 wait this long

export const isWaterNode = (n) => !!NODES[n.type]?.water;
export const isWaterStation = (st) => !!STATIONS[st.type]?.water;
/** Water outside every land: wild strips and the crater. */
export const isPublicWater = (n) => isWaterNode(n) && (n.plotId === null || n.plotId === CRATER_PLOT);

/** Fresh needs for a unit kind, all at `value`. */
export function freshNeeds(kind, value = NEEDS.START) {
  const out = {};
  for (const k of NEED_KINDS[kind] || []) out[k] = value;
  return out;
}

/** Needs as sent to clients: integers, rounded up (0 means really empty). Saves keep the exact values. */
export function needsView(needs) {
  const out = {};
  for (const k in needs) out[k] = Math.ceil(needs[k]);
  return out;
}

export const needMethods = {
  /** Speed and work-rate multipliers from low needs (each need below LOW_AT multiplies). */
  _needMult(u) {
    let speed = 1, work = 1;   // repeated products, not `**` (pow is not exactly specified)
    for (const k in u.needs) if (u.needs[k] < NEEDS.LOW_AT) { speed *= NEEDS.LOW_SPEED; work *= NEEDS.LOW_WORK; }
    return { speed, work };
  },

  /** Is hunger or thirst at zero (no healing then)? */
  _needEmpty(u) { return u.needs.hunger <= 0 || u.needs.thirst <= 0; },

  /** Own-land water sources (ponds and wells) of a plot. → [{kind, id, x, z, station?}] world coords */
  _landWater(plotId) {
    const out = [];
    for (const n of this.nodes.values()) if (n.plotId === plotId && isWaterNode(n)) out.push({ kind: 'pond', id: n.id, x: n.x, z: n.z });
    const o = this.origins[plotId];
    for (const st of this.plots[plotId].stations) {
      if (isWaterStation(st)) out.push({ kind: 'station', id: st.id, x: o.x + st.x, z: o.z + st.z, station: st });
    }
    return out;
  },

  /** Does the land have a water source (other than `exceptId`, a pond or well about to be removed)? */
  _hasWater(plotId, exceptId = null) { return this._landWater(plotId).some((w) => w.id !== exceptId); },

  _careEnd(u, retryS = 0) {
    if (retryS > 0 && u._care) u._careCd[u._care.need] = retryS;
    if (u._care) this._leaveBed(u, u._care);
    u._care = null;
    u._goal = null; u._path = null; u._pathIdx = 0; u._stuckT = 0; u._harvestT = 0;
  },

  /**
   * Decay, damage at zero and death. → true if the unit died. Frozen while the unit's land is
   * in truce (any care in progress is dropped; the unit goes back to its order).
   */
  _decayNeeds(u, dt) {
    const kinds = NEED_KINDS[u.kind];
    if (!kinds?.length) return false;
    if (this.plots[u.plotId].truce) {
      if (u._care) this._careEnd(u);
      return false;
    }
    for (const k in u._careCd) if (u._careCd[k] > 0) u._careCd[k] -= dt;
    if (u._careHold > 0) u._careHold -= dt;
    const mult = WORK_STATES.has(u.state) ? NEEDS.WORK_MULT : 1;
    const sleeping = u._care && (u._care.kind === 'collapse' || (u._care.kind === 'sleep' && u._care.acting));
    for (const k of kinds) {
      if (k === 'energy' && sleeping) continue;   // recovers instead (see _tickCare)
      u.needs[k] = Math.max(0, u.needs[k] - NEEDS[k].decayPerS * mult * dt);
    }
    if (u.needs.energy <= 0 && !sleeping) {
      // exhausted: collapses where it stands, whatever it was doing (a bed it was walking to is freed)
      this._careEnd(u);
      u._care = { need: 'energy', kind: 'collapse', t: 0, act: 0, acting: true };
      this._notice(u.ownerId, `collapse:${u.id}`, `${u.name} collapsed from tiredness and is sleeping where they fell.`, DYING_NOTICE_S);
    }
    let cause = null;
    for (const k of ['hunger', 'thirst']) {
      if (!(k in u.needs) || u.needs[k] > 0) continue;
      u.hp -= NEEDS[k].zeroDamagePerS * dt;
      cause = cause && NEEDS[cause].zeroDamagePerS >= NEEDS[k].zeroDamagePerS ? cause : k;
    }
    if (!cause) return false;
    if (u.hp <= 0) { this._killUnit(u, null, cause); return true; }
    this._notice(u.ownerId, `dying:${u.id}`, cause === 'thirst' ? `${u.name} is dying of thirst!` : `${u.name} is dying of hunger!`, DYING_NOTICE_S);
    return false;
  },

  /**
   * Self-care, called every tick before the order (after automatic combat unless the need being
   * looked after is at 0). → true when the unit spent this tick looking after itself.
   */
  _tickNeeds(u, dt, at) {
    if (!NEED_KINDS[u.kind]?.length || this.plots[u.plotId].truce) return false;
    if (!u._care) u._care = this._wantCare(u, at);
    else this._recheckCare(u, at);
    if (!u._care) return false;
    this._tickCare(u, dt);
    return true;
  },

  /**
   * Before automatic combat: a unit with hunger or thirst at 0 plans (or switches to) the care
   * of that need, so _careUrgent lets it leave the fight (SPEC: "finishes the fight first
   * unless a need is at 0").
   */
  _emptyNeedCare(u, at) {
    if (!NEED_KINDS[u.kind]?.length || this.plots[u.plotId].truce || !this._needEmpty(u)) return;
    if (!u._care) u._care = this._wantCare(u, at, true);
    else this._recheckCare(u, at);
  },

  /**
   * A care trip in progress gives way to a more urgent need: hunger or thirst at 0 (while the
   * need being looked after is not), a need earlier in CARE_ORDER that is low while the unit
   * only goes to sleep (a sleeper wakes up), and, when a trip planned abroad reaches home, a
   * need earlier in CARE_ORDER at the home seekAt. A collapse is never interrupted.
   */
  _recheckCare(u, at) {
    const c = u._care;
    if (!c || c.kind === 'collapse') return;
    const home = at === u.plotId;
    const arrived = c.abroad && home;
    if (arrived) c.abroad = false;
    const kinds = NEED_KINDS[u.kind];
    const rank = CARE_ORDER.indexOf(c.need);
    const thr = (k) => (home ? NEEDS[k].seekAt : NEEDS[k].abroadAt);
    const ownLow = u.needs[c.need] <= thr(c.need);
    for (const k of CARE_ORDER) {
      if (k === c.need || !kinds.includes(k) || u._careCd[k] > 0) continue;
      const v = u.needs[k];
      const earlier = CARE_ORDER.indexOf(k) < rank;
      if (!earlier && ownLow) continue;            // the need looked after now comes first anyway
      const empty = k !== 'energy' && v <= 0;
      const low = earlier && (c.kind === 'sleep' || arrived) && v <= thr(k) && !(u._careHold > 0);
      if (!empty && !low) continue;
      const plan = this._planNeed(u, k);
      if (!plan) continue;
      // just back home: an earlier need is looked after here, not by walking out again
      if (!empty && c.kind !== 'sleep' && plan.nodeId && this.nodes.get(plan.nodeId)?.plotId !== u.plotId) continue;
      this._careEnd(u);
      if (!home) plan.abroad = true;
      u._care = plan;
      return;
    }
  },

  /** Is the unit collapsed (asleep where it stands)? It cannot act or defend itself. */
  _collapsed(u) { return u._care?.kind === 'collapse'; },

  /** Must the unit drop a fight to look after a need (one at 0)? */
  _careUrgent(u) { return !!u._care && u.needs[u._care.need] <= 0; },

  /**
   * Decides whether a low need must be looked after now (`onlyEmpty`: only needs at 0).
   * → care plan | null
   */
  _wantCare(u, at, onlyEmpty = false) {
    const kinds = NEED_KINDS[u.kind];
    const home = at === u.plotId;
    const fighting = u.order.type === 'attack';
    const held = u._careHold > 0;                 // the player just gave an order
    for (const k of CARE_ORDER) {
      if (!kinds.includes(k)) continue;
      const v = u.needs[k];
      if (v > (home ? NEEDS[k].seekAt : NEEDS[k].abroadAt)) continue;
      if ((fighting || held || onlyEmpty) && v > 0) continue;   // finish the fight / the order first
      if (u._careCd[k] > 0) continue;
      const plan = this._planNeed(u, k);
      if (plan) {
        u._goal = null; u._path = null; u._stuckT = 0;
        if (!home) plan.abroad = true;            // home seekAt thresholds apply once it gets there
        return plan;
      }
    }
    return null;
  },

  _planNeed(u, k) { return k === 'hunger' ? this._planEat(u) : k === 'thirst' ? this._planDrink(u) : this._planSleep(u); },

  /** A player's order interrupts a care trip (not a collapse); then needs above 0 wait ORDER_HOLD_S. */
  _orderInterruptsCare(u) {
    if (!u._care || u._care.kind === 'collapse') return;
    u._careHold = ORDER_HOLD_S;
    this._careEnd(u);
  },

  /** A sleeper in a bed lies on it (beds are solid); it gets up where it stood before. */
  _enterBed(u, c) {
    const st = this.plots[c.plotId].stations.find((s) => s.id === c.bedId);
    if (!st) return;
    const o = this.origins[c.plotId];
    c.bedFrom = { x: u.x, z: u.z };
    u.x = o.x + st.x; u.z = o.z + st.z;
    u._path = null;
  },

  _leaveBed(u, c) {
    if (!c.bedFrom) return;
    const f = this.nav.nearestFree(c.bedFrom.x, c.bedFrom.z, u.plotId);
    u.x = Math.round(f.x * 100) / 100; u.z = Math.round(f.z * 100) / 100;
    c.bedFrom = null;
    u._path = null; u._goal = null;
  },

  _planEat(u) {
    const player = this.players.get(u.ownerId);
    if (!player) return null;
    if (!(player.stock.food > 0)) {
      u._careCd.hunger = NO_FOOD_RETRY_S;
      this._notice(u.ownerId, 'no-food', 'No food in the stockpile: your units are hungry. Pick fruit from the bushes or plant more bushes.', NOTICE_S);
      return null;
    }
    const sp = this._stockpileWorld(u.plotId);
    return { need: 'hunger', kind: 'eat', x: sp.x, z: sp.z, reach: RAID.REACH, t: 0, act: 0, acting: false };
  },

  _planDrink(u) {
    const own = this._landWater(u.plotId);
    if (!own.length) this._notice(u.ownerId, 'no-water', 'Your land has no water: thirsty units must walk to a wild pond. Build a well.', NOTICE_S);
    const sources = own.slice();
    if (u.kind !== 'animal') {   // a guard dog never leaves its land
      for (const n of this.nodes.values()) if (isPublicWater(n)) sources.push({ kind: 'pond', id: n.id, x: n.x, z: n.z });
    }
    let best = null, bestD = Infinity;
    for (const s of sources) {
      const d = dist(u.x, u.z, s.x, s.z);
      if (d < bestD) { bestD = d; best = s; }
    }
    if (!best) { u._careCd.thirst = CARE_RETRY_S; return null; }
    const plan = { need: 'thirst', kind: 'drink', reach: NEEDS.thirst.reach, t: 0, act: 0, acting: false };
    if (best.kind === 'station') { plan.stationId = best.id; plan.plotId = u.plotId; } else { plan.nodeId = best.id; plan.x = best.x; plan.z = best.z; }
    return plan;
  },

  _planSleep(u) {
    const plot = this.plots[u.plotId];
    const taken = new Set();
    for (const v of this.units.values()) if (v !== u && v.plotId === u.plotId && v._care?.bedId) taken.add(v._care.bedId);
    const o = this.origins[u.plotId];
    let best = null, bestD = Infinity;
    for (const st of plot.stations) {
      if (st.type !== 'bed' || taken.has(st.id)) continue;
      const d = dist(u.x, u.z, o.x + st.x, o.z + st.z);
      if (d < bestD) { bestD = d; best = st; }
    }
    if (best) return { need: 'energy', kind: 'sleep', stationId: best.id, bedId: best.id, plotId: u.plotId, reach: BED_REACH, t: 0, act: 0, acting: false };
    const sp = this._stockpileWorld(u.plotId);
    return { need: 'energy', kind: 'sleep', x: sp.x, z: sp.z, reach: GROUND_REACH, t: 0, act: 0, acting: false };
  },

  /** Where the care goal is right now. → {x, z, d} | null (its station or pond is gone). */
  _careGoal(u, c) {
    if (c.stationId) {
      const st = this.plots[c.plotId].stations.find((s) => s.id === c.stationId);
      if (!st) return null;
      const o = this.origins[c.plotId];
      const p = closestOnBox(u.x, u.z, stationBox(st, STATIONS[st.type].size, o.x, o.z));
      return { x: p.x, z: p.z, d: p.dist };
    }
    if (c.nodeId && !this.nodes.has(c.nodeId)) return null;
    return { x: c.x, z: c.z, d: dist(u.x, u.z, c.x, c.z) };
  },

  _tickCare(u, dt) {
    const c = u._care;
    c.t += dt;
    if (!c.acting) {
      const g = this._careGoal(u, c);
      if (!g) { this._careEnd(u); return; }               // its bed/well/pond is gone: plan again next tick
      if (g.d <= c.reach) {
        c.acting = true;
        u._path = null;
        u.angle = datan2(g.z - u.z, g.x - u.x);
        if (c.kind === 'eat' && bagTotal(u.carry) > 0) this._deliver(u);   // it is at the pile anyway
        if (c.kind === 'sleep' && c.bedId) this._enterBed(u, c);
      } else {
        if (c.t > CARE_MAX_S) { this._careEnd(u, CARE_RETRY_S); return; }
        const r = this._moveToward(u, g.x, g.z, Math.max(0, c.reach - 0.2), dt);
        u.state = r === 'stuck' ? 'blocked' : 'walking';
        c.stuckT = r === 'stuck' ? (c.stuckT || 0) + dt : 0;
        if (c.stuckT > CARE_STUCK_S) this._careEnd(u, CARE_RETRY_S);
        return;
      }
    }
    switch (c.kind) {
      case 'eat': {
        u.state = 'eating';
        c.act += dt;
        const def = NEEDS.hunger;
        while (c.act >= def.eatS) {
          c.act -= def.eatS;
          const player = this.players.get(u.ownerId);
          if (!player || !(player.stock.food > 0)) {
            this._notice(u.ownerId, 'no-food', 'No food in the stockpile: your units are hungry. Pick fruit from the bushes or plant more bushes.', NOTICE_S);
            this._careEnd(u, NO_FOOD_RETRY_S);
            return;
          }
          bagSub(player.stock, { food: 1 });
          this._landChanged(player.id);
          u.needs.hunger = Math.min(100, u.needs.hunger + def.perFood);
          if (u.needs.hunger >= EAT_UNTIL) { this._careEnd(u); return; }
        }
        return;
      }
      case 'drink':
        u.state = 'drinking';
        c.act += dt;
        if (c.act >= NEEDS.thirst.drinkS) { u.needs.thirst = 100; this._careEnd(u); }
        return;
      case 'sleep': {
        if (c.bedId && !this.plots[c.plotId].stations.some((st) => st.id === c.bedId)) { this._careEnd(u); return; }   // the bed was removed
        u.state = 'sleeping';
        const rate = c.bedId ? NEEDS.energy.bedRecoverPerS : NEEDS.energy.groundRecoverPerS;
        u.needs.energy = Math.min(100, u.needs.energy + rate * dt);
        if (u.needs.energy >= NEEDS.energy.wakeAt) this._careEnd(u);
        return;
      }
      case 'collapse':
        u.state = 'sleeping';
        u._path = null;
        c.act += dt;
        u.needs.energy = Math.min(100, u.needs.energy + NEEDS.energy.groundRecoverPerS * dt);
        if (c.act >= NEEDS.energy.zeroSleepS) {
          this._careEnd(u);
          // woke up away from home: goes home to finish its rest instead of walking on
          if (plotAt(u.x, u.z) !== u.plotId && u.needs.energy < NEEDS.energy.wakeAt && !this.plots[u.plotId].truce) {
            const plan = this._planSleep(u);
            plan.abroad = true;
            u._care = plan;
          }
        }
        return;
      default: this._careEnd(u);
    }
  },
};

