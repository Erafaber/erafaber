// In-process helpers: a World without persistence, advanced one fixed tick (1/TICK_HZ s) at a time.
import { World } from '../../../server/world.js';
import { CONFIG, plotOrigin } from '../../../server/config.js';

/** Game seconds per tick. world.tick() takes no dt: it always advances whole ticks of this length. */
export const DT = 1 / CONFIG.TICK_HZ;

/** Advances the world `seconds` of game time. `each(time)` runs after every tick; returning true stops early. */
export function advance(w, seconds, each = null) {
  for (let i = 0, n = Math.round(seconds / DT); i < n; i++) {
    w.tick();
    if (each && each(w.time) === true) return true;
  }
  return false;
}

/** A fresh world with one claimed land per name; every player online. */
export function newWorld(seed, names = ['Alice']) {
  const w = new World({ seed });
  const players = names.map((n) => w.join(n));
  for (const p of players) w.setOnline(p.id, true);
  const events = [];
  w.on('event', (e) => events.push({ t: +w.time.toFixed(1), ...e }));
  return { w, players, events };
}

export const origin = (p) => plotOrigin(p.plotId);
export const playerOf = (w, p) => w.players.get(p.id);
export const stockOf = (w, p) => w.players.get(p.id).stock;
export const unitsOf = (w, p, kind = 'settler') => [...w.units.values()].filter((u) => u.plotId === p.plotId && (!kind || u.kind === kind));
export const nodesOn = (w, plotId, type = null) => [...w.nodes.values()].filter((n) => n.plotId === plotId && (!type || n.type === type));
export const box = (x, y, z, sx, sy, sz, extra = {}) => ({ shape: 'box', material: 'wood', x, y, z, sx, sy, sz, ...extra });

/** Adds items to a player's stock. */
export function give(w, p, bag) {
  const s = stockOf(w, p);
  for (const k in bag) s[k] = (s[k] || 0) + bag[k];
}

/** Removes every node of a land (the pond directly: the rules allow removing it only with a well). */
export function clearNodes(w, p) {
  for (const n of [...w.nodes.values()]) {
    if (n.plotId !== p.plotId) continue;
    if (n.type === 'pond') w.nodes.delete(n.id); else w.removeNode(p.id, n.id);
  }
  w._rebuildNodeNav?.();
}

/** Keeps every need of every unit at 100 (scenarios about combat or building, not survival). */
export function fillNeeds(w) {
  for (const u of w.units.values()) for (const k in u.needs || {}) u.needs[k] = 100;
}

export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
