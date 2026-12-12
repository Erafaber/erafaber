// Compact {t:'state'} messages. Sending every unit in full at TICK_HZ costs ~190 bytes per unit
// per client per tick (a full world is ~550 KB/s per client). Instead each broadcast carries:
//   units: [unit]                      full objects, only for units that are new or whose
//                                      kind/name/owner/maxHp/weapon/carry/order changed
//   moves: [[id, x, z, angle, hp, state, needs?]]  units whose only change is position/angle/hp/
//                                      state/needs. `needs` (7th element) holds only the needs that
//                                      changed since they were last sent ({hunger?, thirst?, energy?}
//                                      integers; the client merges it). A change of needs alone makes
//                                      an entry only when it is a big one (NEEDS_STEP or more, or a
//                                      need reaching 0): the slow decay reaches clients with the
//                                      next keyframe (every KEYFRAME_S) or the unit's next move.
//   gone:  [id]                        units removed since the previous broadcast
//   shots, loot                        always complete (short lists)
// A message with `full: true` lists every unit in `units` and replaces the client's set. One is
// sent to a client when it joins and to everyone every KEYFRAME_S seconds.

const NEEDS_STEP = 5;
const sigOf = (u) => JSON.stringify([u.kind, u.plotId, u.ownerId, u.name, u.maxHp, u.weapon, u.carry, u.order]);

export class StateEncoder {
  constructor({ keyframeTicks = 100 } = {}) {
    this.keyframeTicks = keyframeTicks;
    this.ticks = 0;
    this.last = new Map();   // id -> { sig, x, z, angle, hp, state, needs (as last sent) }
  }

  /** Full message for one client (does not touch the delta baseline). */
  full(dyn) {
    return { t: 'state', full: true, units: dyn.units, shots: dyn.shots, loot: dyn.loot };
  }

  /** Message to broadcast for this tick, relative to the previous broadcast. */
  next(dyn) {
    const keyframe = this.ticks++ % this.keyframeTicks === 0;
    const units = [], moves = [], seen = new Set();
    for (const u of dyn.units) {
      seen.add(u.id);
      const sig = sigOf(u);
      const prev = this.last.get(u.id);
      const needs = u.needs ?? null;
      let sent = needs;
      if (keyframe || !prev || prev.sig !== sig) units.push(u);
      else {
        const changed = needsChanged(prev.needs, needs);
        const moved = prev.x !== u.x || prev.z !== u.z || prev.angle !== u.angle || prev.hp !== u.hp || prev.state !== u.state;
        if (moved || (changed && bigChange(prev.needs, changed))) {
          moves.push(changed ? [u.id, u.x, u.z, u.angle, u.hp, u.state, changed] : [u.id, u.x, u.z, u.angle, u.hp, u.state]);
        } else sent = prev.needs;   // not sent yet: compared again next tick
      }
      this.last.set(u.id, { sig, x: u.x, z: u.z, angle: u.angle, hp: u.hp, state: u.state, needs: sent && { ...sent } });
    }
    const gone = [];
    for (const id of this.last.keys()) if (!seen.has(id)) { gone.push(id); this.last.delete(id); }
    if (keyframe) return { t: 'state', full: true, units, shots: dyn.shots, loot: dyn.loot };
    return { t: 'state', units, moves, gone, shots: dyn.shots, loot: dyn.loot };
  }
}

/** The needs that differ from `prev` → {need: value} | null (nothing changed). */
function needsChanged(prev, cur) {
  if (!cur) return null;
  let out = null;
  for (const k in cur) if (!prev || prev[k] !== cur[k]) (out ||= {})[k] = cur[k];
  return out;
}

function bigChange(prev, changed) {
  for (const k in changed) if (changed[k] === 0 || !prev || !(k in prev) || Math.abs(changed[k] - prev[k]) >= NEEDS_STEP) return true;
  return false;
}

/** Client-side merge (also used by tests): previous Map(id → unit) + message → new Map. */
export function applyState(prev, msg) {
  const out = msg.full ? new Map() : new Map(prev);
  for (const id of msg.gone || []) out.delete(id);
  for (const u of msg.units || []) out.set(u.id, u);
  for (const [id, x, z, angle, hp, state, needs] of msg.moves || []) {
    const u = out.get(id);
    if (u) out.set(id, needs ? { ...u, x, z, angle, hp, state, needs: { ...u.needs, ...needs } } : { ...u, x, z, angle, hp, state });
  }
  return out;
}
