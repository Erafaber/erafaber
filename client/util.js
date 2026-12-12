// Shared client helpers: world geometry, item bags, names, formatting.
// Game numbers come from RULES (sent in `welcome`); nothing here duplicates them.

export const GAME_NAME = 'Mundo IA';

// ---------- world geometry (SPEC "Map") ----------
// The server does not send CONFIG; GRID is derived from the number of plots and WILD
// from worldSize, so only the plot side (24, SPEC "Map") is assumed here.
export const GEO = { GRID: 5, PLOT_SIZE: 24, WILD: 12, SIZE: 192, CRATER: 12 };

export function setWorldGeometry(worldSize, plotCount) {
  const grid = Math.max(1, Math.round(Math.sqrt(plotCount || 25)));
  GEO.GRID = grid;
  GEO.SIZE = worldSize || GEO.SIZE;
  GEO.WILD = (GEO.SIZE - grid * GEO.PLOT_SIZE) / (grid + 1);
  GEO.CRATER = Math.floor((grid * grid) / 2);
}

export function plotOrigin(index) {
  const col = index % GEO.GRID, row = Math.floor(index / GEO.GRID);
  const step = GEO.PLOT_SIZE + GEO.WILD;
  return { x: GEO.WILD + col * step, z: GEO.WILD + row * step };
}

export function plotAt(x, z) {
  const step = GEO.PLOT_SIZE + GEO.WILD;
  const cx = x - GEO.WILD, cz = z - GEO.WILD;
  if (cx < 0 || cz < 0) return -1;
  const col = Math.floor(cx / step), row = Math.floor(cz / step);
  if (col >= GEO.GRID || row >= GEO.GRID) return -1;
  if (cx - col * step >= GEO.PLOT_SIZE || cz - row * step >= GEO.PLOT_SIZE) return -1;
  return row * GEO.GRID + col;
}

// Rotation convention (NOTES.md, same as world.js/nav.js): `rot` is a three.js yaw in
// degrees, local +x maps to world (cos r, -sin r).
export const yawFromRot = (rotDeg) => ((rotDeg || 0) * Math.PI) / 180;
// Unit angle: direction = (cos(angle), sin(angle)) on x/z. Models face +z locally.
export const yawFromAngle = (angle) => Math.PI / 2 - (angle || 0);

// ---------- bags ----------
export function bagTotal(bag) { let n = 0; for (const k in bag || {}) n += bag[k]; return n; }
export function bagMissing(bag, cost) {
  const out = {};
  for (const k in cost || {}) { const m = cost[k] - ((bag || {})[k] || 0); if (m > 0) out[k] = m; }
  return out;
}
export function bagHas(bag, cost) { return Object.keys(bagMissing(bag, cost)).length === 0; }
export function bagTimes(bag, cost) {   // how many times `cost` fits in `bag`
  let n = Infinity;
  for (const k in cost) n = Math.min(n, Math.floor(((bag || {})[k] || 0) / cost[k]));
  return n === Infinity ? 0 : n;
}

// ---------- text ----------
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (id) => document.getElementById(id);

let R = null;   // RULES
export function setRules(rules) { R = rules; }
export function rules() { return R; }

export const itemName = (id) => R?.MATERIALS?.[id]?.name || id;
export const itemColor = (id) => R?.MATERIALS?.[id]?.color || '#999999';
export const stationName = (id) => R?.STATIONS?.[id]?.name || id;
export const nodeName = (id) => R?.NODES?.[id]?.name || id;
export const unitKindName = (id) => R?.UNITS?.[id]?.name || id;
export function recipeName(id) {
  const out = R?.RECIPES?.[id]?.out;
  const k = out ? Object.keys(out)[0] : id;
  return itemName(k);
}

/** "5 Madeira, 2 Pedra" as HTML chips. `have` colours each chip (enough / missing). */
export function bagChips(bag, have = null) {
  const keys = Object.keys(bag || {});
  if (!keys.length) return '<span class="muted">nada</span>';
  return keys.map((k) => {
    const need = bag[k];
    const h = have ? (have[k] || 0) : null;
    const cls = have ? (h >= need ? 'ok' : 'miss') : '';
    const label = have && h < need ? `${h}/${need}` : `${need}`;
    return `<span class="chip ${cls}" title="${esc(itemName(k))}"><i style="background:${esc(itemColor(k))}"></i>${label} ${esc(itemName(k))}</span>`;
  }).join('');
}
export function bagPlain(bag) {
  const keys = Object.keys(bag || {});
  return keys.length ? keys.map((k) => `${bag[k]} ${itemName(k)}`).join(', ') : 'nada';
}

export const STATE_PT = {
  idle: 'parado', walking: 'andando', moving: 'andando', harvesting: 'coletando', gathering: 'coletando',
  hauling: 'levando ao estoque', delivering: 'entregando', fighting: 'lutando', attacking: 'atacando',
  raiding: 'saqueando', blocked: 'caminho bloqueado', full: 'estoque cheio', guarding: 'vigiando',
  returning: 'voltando', home: 'voltando para casa', fleeing: 'fugindo', dead: 'morto', waiting: 'esperando',
};
export const statePt = (s) => STATE_PT[s] || s || 'parado';

export const ORDER_PT = {
  idle: 'Parado', move: 'Mover', gather: 'Coletar', guard: 'Vigiar', attack: 'Atacar', raid: 'Saquear', home: 'Voltar para casa',
};

export function hash01(n) { const h = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return h - Math.floor(h); }
export function strHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
