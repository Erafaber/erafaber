// Constantes compartilhadas do Mundo IA (contrato em SPEC.md).

export const CONFIG = {
  GRID: 5,            // 5x5 terrenos
  PLOT_SIZE: 24,      // lado do terreno, em tiles (1 tile = 1 unidade)
  ROAD: 6,            // largura das ruas (área pública) entre terrenos e na borda
  MAX_HEIGHT: 12,     // y válido dos blocos: 0..11
  MAX_BLOCKS: 6000,   // por terreno
  MAX_NPCS: 12,       // por terreno
  MAX_TRIGGERS: 16,   // por terreno
  TICK_HZ: 20,
  PLAYER: { RADIUS: 0.4, SPEED: 7, MAX_HP: 100, RESPAWN_S: 3, INVULN_S: 2 },
  SHOT:   { SPEED: 22, DAMAGE: 20, COOLDOWN_S: 0.35, RANGE: 18, RADIUS: 0.2 },
  NPC:    { RESPAWN_S: 15, MAX_HP: 500, MAX_DAMAGE: 40, MAX_SPEED: 8 },
  BLOCK_TYPES: { grass:'#5a9e4b', dirt:'#8a5a3c', stone:'#8d9199', wood:'#a9773f',
                 brick:'#b5523f', sand:'#e3d39a', water:'#3f8fd8', glass:'#bfe6f2',
                 gold:'#f2c230', lava:'#f25c1f', snow:'#f4f7fb', metal:'#5c6570',
                 leaves:'#3f7d3a', neon:'#39f0c8' },
};

// GRID*PLOT_SIZE + (GRID+1)*ROAD = 156
export const WORLD_SIZE = CONFIG.GRID * CONFIG.PLOT_SIZE + (CONFIG.GRID + 1) * CONFIG.ROAD;

// Canto de menor x/z do terreno `index` (index = row*GRID + col), em coordenadas do mundo.
export function plotOrigin(index) {
  const col = index % CONFIG.GRID;
  const row = Math.floor(index / CONFIG.GRID);
  const step = CONFIG.PLOT_SIZE + CONFIG.ROAD;
  return { x: CONFIG.ROAD + col * step, z: CONFIG.ROAD + row * step };
}
