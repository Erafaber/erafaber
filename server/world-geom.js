// Geometry helpers for the World: oriented boxes on the ground plane, a seeded RNG.
// Rotation follows three.js `rotation.y` in degrees (same as nav.js and the client):
// the local +x axis maps to world (cos, -sin) and local +z to world (sin, cos).
// Simulation module: deterministic math only (dmath.js, see NOTES.md "Determinism").
import { dsin, dcos, dhypot, PI } from './dmath.js';

const DEG = PI / 180;

/**
 * cos and sin of an angle in degrees. Multiples of 90 are exact (0, 1, -1), so stations,
 * blueprints and axis-aligned parts never pick up rounding noise; other angles use dmath.
 */
export function cosSinDeg(deg) {
  let r = deg % 360;
  if (r < 0) r += 360;
  if (r === 0) return { c: 1, s: 0 };
  if (r === 90) return { c: 0, s: 1 };
  if (r === 180) return { c: -1, s: 0 };
  if (r === 270) return { c: 0, s: -1 };
  const a = r * DEG;
  return { c: dcos(a), s: dsin(a) };
}

/** Local offset (lx, lz) of a box rotated by `rot` degrees → world offset. */
export function rotVec(lx, lz, rot) {
  const { c, s } = cosSinDeg(rot);
  return { x: lx * c + lz * s, z: -lx * s + lz * c };
}

/** Footprint of a part: {x, z, hx, hz, rot}. */
export function partBox(p, ox = 0, oz = 0) {
  return { x: p.x + ox, z: p.z + oz, hx: p.sx / 2, hz: p.sz / 2, rot: p.rot || 0 };
}

/** Footprint of a station of size [sx, sy, sz] (rot is a multiple of 90). */
export function stationBox(st, size, ox = 0, oz = 0) {
  return { x: st.x + ox, z: st.z + oz, hx: size[0] / 2, hz: size[2] / 2, rot: st.rot || 0 };
}

/** World point → box-local coordinates. */
export function toLocal(px, pz, b) {
  const { c, s } = cosSinDeg(b.rot);
  const dx = px - b.x, dz = pz - b.z;
  return { x: c * dx - s * dz, z: s * dx + c * dz };
}

export function boxCorners(b) {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => {
    const v = rotVec(sx * b.hx, sz * b.hz, b.rot);
    return { x: b.x + v.x, z: b.z + v.z };
  });
}

/** Axis-aligned extent of a box: {minX, maxX, minZ, maxZ}. */
export function boxAabb(b) {
  const cs = cosSinDeg(b.rot), c = Math.abs(cs.c), s = Math.abs(cs.s);
  const ex = c * b.hx + s * b.hz, ez = s * b.hx + c * b.hz;
  return { minX: b.x - ex, maxX: b.x + ex, minZ: b.z - ez, maxZ: b.z + ez };
}

export function pointInBox(px, pz, b, pad = 0) {
  const l = toLocal(px, pz, b);
  return Math.abs(l.x) <= b.hx + pad && Math.abs(l.z) <= b.hz + pad;
}

/** Closest point of the box to (px, pz), in world coordinates, and its distance. */
export function closestOnBox(px, pz, b) {
  const l = toLocal(px, pz, b);
  const cx = Math.max(-b.hx, Math.min(b.hx, l.x)), cz = Math.max(-b.hz, Math.min(b.hz, l.z));
  const v = rotVec(cx, cz, b.rot);
  const x = b.x + v.x, z = b.z + v.z;
  return { x, z, dist: dhypot(px - x, pz - z) };
}

/** True when a circle of radius r strictly overlaps the box. */
export function circleHitsBox(cx, cz, r, b) {
  return closestOnBox(cx, cz, b).dist < r;
}

/** Separating-axis test: true when the two boxes overlap by more than `eps`. */
export function boxesOverlap(a, b, eps = 1e-3) {
  const dx = b.x - a.x, dz = b.z - a.z;
  // quick reject with bounding circles
  const ra = dhypot(a.hx, a.hz), rb = dhypot(b.hx, b.hz);
  if (dx * dx + dz * dz >= (ra + rb) * (ra + rb)) return false;
  const axes = [];
  for (const box of [a, b]) {
    const u = rotVec(1, 0, box.rot), v = rotVec(0, 1, box.rot);
    axes.push(u, v);
  }
  const ua = rotVec(1, 0, a.rot), va = rotVec(0, 1, a.rot);
  const ub = rotVec(1, 0, b.rot), vb = rotVec(0, 1, b.rot);
  for (const n of axes) {
    const dist = Math.abs(dx * n.x + dz * n.z);
    const pa = a.hx * Math.abs(ua.x * n.x + ua.z * n.z) + a.hz * Math.abs(va.x * n.x + va.z * n.z);
    const pb = b.hx * Math.abs(ub.x * n.x + ub.z * n.z) + b.hz * Math.abs(vb.x * n.x + vb.z * n.z);
    if (dist >= pa + pb - eps) return false;
  }
  return true;
}

/** Deterministic PRNG (mulberry32). `state` is a plain integer kept by the caller for persistence. */
export class Rng {
  constructor(seed = 1) { this.state = (seed >>> 0) || 1; }
  next() {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(n) { return Math.floor(this.next() * n); }
}

export const round3 = (v) => Math.round(v * 1000) / 1000;
export const dist = (ax, az, bx, bz) => dhypot(ax - bx, az - bz);

/**
 * Total order on generated ids ('u12', 'offer7', ...): by the numeric part, then as strings.
 * Use it as the last tie-break of every sort so the order never depends on insertion order.
 */
export function idCmp(a, b) {
  const na = parseInt(String(a).replace(/^\D+/, ''), 10), nb = parseInt(String(b).replace(/^\D+/, ''), 10);
  if (na !== nb && Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Total order on plain strings (item keys): code-unit order, never locale-dependent. */
export const strCmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Engine-independent text helpers. `\s`, trim() and toLowerCase() follow the engine's Unicode
// tables, which differ between engine versions; the simulation uses fixed character sets instead.
// White space: what `\s` and trim() match (ECMAScript WhiteSpace + LineTerminator, Unicode 6.3+),
// listed explicitly.
const WS = ' \\t\\n\\v\\f\\r\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff';
const WS_RUN = new RegExp(`[${WS}]+`, 'g');
const WS_CHAR = new RegExp(`^[${WS}]$`);
const isWs = (s, i) => WS_CHAR.test(s[i]);   // every listed character is a single code unit
/** Collapses every run of white space to one ASCII space. */
export const collapseWs = (s) => s.replace(WS_RUN, ' ');
/** trimEnd() with a fixed white-space set (linear, no regex backtracking). */
export function trimEndWs(s) {
  let e = s.length;
  while (e > 0 && isWs(s, e - 1)) e--;
  return s.slice(0, e);
}
/** trim() with a fixed white-space set. */
export function trimWs(s) {
  let b = 0;
  while (b < s.length && isWs(s, b)) b++;
  return trimEndWs(s.slice(b));
}
/** Lowercases ASCII A-Z only (the same result on every engine and Unicode version). */
export const asciiLower = (s) => s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
