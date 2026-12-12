// Compact {t:'state'} messages. Sending every unit in full at TICK_HZ costs ~190 bytes per unit
// per client per tick (a full world is ~550 KB/s per client). Instead each broadcast carries:
//   units: [unit]                      full objects, only for units that are new or whose
//                                      kind/name/owner/maxHp/weapon/carry/order changed
//   moves: [[id, x, z, angle, hp, state]]   units whose only change is position/angle/hp/state
//   gone:  [id]                        units removed since the previous broadcast
//   shots, loot                        always complete (short lists)
// A message with `full: true` lists every unit in `units` and replaces the client's set. One is
// sent to a client when it joins and to everyone every KEYFRAME_S seconds.

const sigOf = (u) => JSON.stringify([u.kind, u.plotId, u.ownerId, u.name, u.maxHp, u.weapon, u.carry, u.order]);

export class StateEncoder {
  constructor({ keyframeTicks = 100 } = {}) {
    this.keyframeTicks = keyframeTicks;
    this.ticks = 0;
    this.last = new Map();   // id -> { sig, x, z, angle, hp, state }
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
      if (keyframe || !prev || prev.sig !== sig) units.push(u);
      else if (prev.x !== u.x || prev.z !== u.z || prev.angle !== u.angle || prev.hp !== u.hp || prev.state !== u.state) {
        moves.push([u.id, u.x, u.z, u.angle, u.hp, u.state]);
      }
      this.last.set(u.id, { sig, x: u.x, z: u.z, angle: u.angle, hp: u.hp, state: u.state });
    }
    const gone = [];
    for (const id of this.last.keys()) if (!seen.has(id)) { gone.push(id); this.last.delete(id); }
    if (keyframe) return { t: 'state', full: true, units, shots: dyn.shots, loot: dyn.loot };
    return { t: 'state', units, moves, gone, shots: dyn.shots, loot: dyn.loot };
  }
}

/** Client-side merge (also used by tests): previous Map(id → unit) + message → new Map. */
export function applyState(prev, msg) {
  const out = msg.full ? new Map() : new Map(prev);
  for (const id of msg.gone || []) out.delete(id);
  for (const u of msg.units || []) out.set(u.id, u);
  for (const [id, x, z, angle, hp, state] of msg.moves || []) {
    const u = out.get(id);
    if (u) out.set(id, { ...u, x, z, angle, hp, state });
  }
  return out;
}
