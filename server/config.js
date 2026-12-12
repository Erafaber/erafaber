// World constants (contract in SPEC.md). Gameplay numbers live in rules.js.

export const CONFIG = {
  GRID: 5,            // 5x5 plots; the central one (CRATER_PLOT) is public and unclaimable
  PLOT_SIZE: 24,      // side of a land, in world units
  WILD: 12,           // width of the wild strips between lands and around the map
  TICK_HZ: 10,        // simulation and state broadcast rate
  NAV_CELL: 0.5,      // pathfinding grid cell
  MAX_PLAYERS: 24,
};

export const CRATER_PLOT = Math.floor((CONFIG.GRID * CONFIG.GRID) / 2);   // 12

// GRID*PLOT_SIZE + (GRID+1)*WILD = 192
export const WORLD_SIZE = CONFIG.GRID * CONFIG.PLOT_SIZE + (CONFIG.GRID + 1) * CONFIG.WILD;

// Lowest x/z corner of plot `index` (index = row*GRID + col), in world coordinates.
export function plotOrigin(index) {
  const col = index % CONFIG.GRID;
  const row = Math.floor(index / CONFIG.GRID);
  const step = CONFIG.PLOT_SIZE + CONFIG.WILD;
  return { x: CONFIG.WILD + col * step, z: CONFIG.WILD + row * step };
}

// Plot index containing world point (x, z), or -1 in the wild.
export function plotAt(x, z) {
  const step = CONFIG.PLOT_SIZE + CONFIG.WILD;
  const cx = x - CONFIG.WILD, cz = z - CONFIG.WILD;
  if (cx < 0 || cz < 0) return -1;
  const col = Math.floor(cx / step), row = Math.floor(cz / step);
  if (col >= CONFIG.GRID || row >= CONFIG.GRID) return -1;
  if (cx - col * step >= CONFIG.PLOT_SIZE || cz - row * step >= CONFIG.PLOT_SIZE) return -1;
  return row * CONFIG.GRID + col;
}
