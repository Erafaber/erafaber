// Game rules shared by every module (world, market, MCP, client via /api/rules).
// Pure data and pure functions only: no state, no I/O. This file is part of the
// contract in SPEC.md; change numbers freely, change shapes of data carefully.

export const MATERIALS = {
  // id:      { name (pt),        tier, color }
  wood:     { name: 'Madeira',   tier: 0, color: '#8a5a33' },
  stone:    { name: 'Pedra',     tier: 0, color: '#8d9199' },
  fiber:    { name: 'Fibra',     tier: 0, color: '#b9b05a' },
  clay:     { name: 'Argila',    tier: 0, color: '#b0735a' },
  sand:     { name: 'Areia',     tier: 0, color: '#e3d39a' },
  plank:    { name: 'Tábua',     tier: 1, color: '#c59a5b' },
  rope:     { name: 'Corda',     tier: 1, color: '#cdbb84' },
  brick:    { name: 'Tijolo',    tier: 1, color: '#b5523f' },
  glass:    { name: 'Vidro',     tier: 1, color: '#bfe6f2' },
  coal:     { name: 'Carvão',    tier: 2, color: '#2b2d33' },
  iron_ore: { name: 'Minério de ferro', tier: 2, color: '#9a6b55' },
  iron:     { name: 'Ferro',     tier: 2, color: '#6d7783' },
  gold:     { name: 'Ouro',      tier: 3, color: '#f2c230' },
  crystal:  { name: 'Cristal',   tier: 3, color: '#7df0e0' },   // quartz: decorative and valuable
  coin:     { name: 'Moeda',     tier: 3, color: '#ffd75e' },
  // Tools are ordinary items; a player's tool tier is the best tool they own
  // (stockpile or backpack). They can be traded like anything else.
  stone_tools: { name: 'Ferramentas de pedra', tier: 1, color: '#8d9199', tool: 1 },
  iron_tools:  { name: 'Ferramentas de ferro', tier: 2, color: '#6d7783', tool: 2 },
  // Weapons work the same way: the player shoots with the best weapon they own.
  bow:         { name: 'Arco',   tier: 1, color: '#a9773f', weapon: 1 },
  crossbow:    { name: 'Besta',  tier: 2, color: '#6d7783', weapon: 2 },
};

// Weapon stats by weapon tier. Tier 0 (a sling with pebbles) needs no item.
export const WEAPONS = [
  { tier: 0, id: 'sling',    name: 'Estilingue', damage: 8,  range: 10, cooldownS: 0.6, speed: 16 },
  { tier: 1, id: 'bow',      name: 'Arco',       damage: 16, range: 16, cooldownS: 0.5, speed: 22 },
  { tier: 2, id: 'crossbow', name: 'Besta',      damage: 28, range: 20, cooldownS: 0.7, speed: 28 },
];
export function toolTier(...bags) { let t = 0; for (const b of bags) for (const k in b || {}) if (b[k] > 0) t = Math.max(t, MATERIALS[k]?.tool || 0); return t; }
export function weaponTier(...bags) { let t = 0; for (const b of bags) for (const k in b || {}) if (b[k] > 0) t = Math.max(t, MATERIALS[k]?.weapon || 0); return t; }

// Materials a part can be made of (others are ingredients only).
export const PART_MATERIALS = ['wood', 'plank', 'stone', 'brick', 'glass', 'fiber', 'clay', 'iron', 'gold', 'crystal'];

// Part shapes. `fill` = fraction of the bounding box volume that is material.
// Every part is defined by a bounding box (sx, sy, sz), a bottom-centre
// position (x, y, z) and a yaw rotation in degrees.
export const SHAPES = {
  box:      { fill: 1.0 },
  cylinder: { fill: 0.785 },   // axis along y; footprint is an ellipse
  cone:     { fill: 0.262 },   // tip up
  sphere:   { fill: 0.524 },
  wedge:    { fill: 0.5 },     // ramp: full height at -z edge, zero at +z edge (before rotation)
  pyramid:  { fill: 0.333 },
};

export const PART = {
  MIN_SIZE: 0.1, MAX_SIZE: 12,
  UNITS_PER_M3: 2,          // material units per cubic unit of filled volume
  REFUND: 0.5,              // fraction refunded when a part/station is removed
  SOLID_MIN_Y: 0.25,        // a solid part blocks movement and shots only if its
  SOLID_MAX_Y: 1.6,         // vertical span [y, y+sy] overlaps (SOLID_MIN_Y, SOLID_MAX_Y)
  MAX_PER_CALL: 200,
  MAX_PER_PLOT: 600,        // technical cap, not a progression gate
  SUPPORT_GAP: 0.15,        // a part must start on the ground (y <= 0.05) or within this
                            // distance of the top of a part whose footprint it overlaps
};

// Structural strength: the highest point (y + sy) a part of each material may reach.
// Building tall needs stronger materials, which need better stations and tools.
export const MAX_TOP = { fiber: 3, clay: 4, wood: 6, plank: 6, crystal: 6, glass: 8, stone: 10, brick: 10, gold: 10, iron: 16 };

/** Material units a part costs. */
export function partCost(part) {
  const fill = SHAPES[part.shape]?.fill ?? 1;
  return Math.max(1, Math.ceil(part.sx * part.sy * part.sz * fill * PART.UNITS_PER_M3));
}

// Resource nodes. `tool` = minimum tool tier; `regrowS` = seconds to refill once
// depleted (0 = never: the node disappears); `radius` = collision radius (0 = walkable).
export const NODES = {
  tree:         { name: 'Árvore',           gives: 'wood',     amount: 8,  tool: 0, regrowS: 150, radius: 0.45 },
  rock:         { name: 'Rocha',            gives: 'stone',    amount: 10, tool: 0, regrowS: 240, radius: 0.6 },
  bush:         { name: 'Arbusto',          gives: 'fiber',    amount: 5,  tool: 0, regrowS: 90,  radius: 0.35 },
  clay_pit:     { name: 'Barreiro',         gives: 'clay',     amount: 12, tool: 0, regrowS: 200, radius: 0 },
  sand_patch:   { name: 'Banco de areia',   gives: 'sand',     amount: 12, tool: 0, regrowS: 200, radius: 0 },
  coal_vein:    { name: 'Veio de carvão',   gives: 'coal',     amount: 10, tool: 1, regrowS: 300, radius: 0.6 },
  iron_vein:    { name: 'Veio de ferro',    gives: 'iron_ore', amount: 10, tool: 1, regrowS: 300, radius: 0.6 },
  gold_vein:    { name: 'Veio de ouro',     gives: 'gold',     amount: 6,  tool: 2, regrowS: 420, radius: 0.6 },
  crystal_node: { name: 'Cristal',          gives: 'crystal',  amount: 4,  tool: 2, regrowS: 420, radius: 0.5 },
};

export const HARVEST = {
  REACH: 1.9,                 // max distance from player centre to node centre
  BASE_INTERVAL_S: 1.2,       // seconds per unit with the minimum tool
  intervalS(toolTier, nodeTool) { return this.BASE_INTERVAL_S / (1 + 0.6 * Math.max(0, toolTier - nodeTool)); },
};

// What a freshly claimed plot starts with.
export const START = {
  NODES: { tree: 8, rock: 5, bush: 4, clay_pit: 1, sand_patch: 1 },
  STOCK: { wood: 10, stone: 6, fiber: 4 },
  MAX_NODES_PER_PLOT: 24,     // natural + planted
  PLANT_TREE_COST: { wood: 2, fiber: 1 },
};

export const BACKPACK = { CAPACITY: 30, DEATH_DROP: 0.5, LOOT_TTL_S: 120 };

// Stations: fixed-size objects. `max` = how many a plot may have.
// There is no level system: what you can make depends only on what you have built.
export const STATIONS = {
  workbench: { name: 'Bancada',  size: [2, 1, 1],     max: 1, cost: { wood: 10, stone: 4 } },
  kiln:      { name: 'Olaria',   size: [2, 2, 2],     max: 1, cost: { stone: 20, clay: 10, wood: 5 } },
  furnace:   { name: 'Fornalha', size: [2, 2.5, 2],   max: 1, cost: { brick: 30, stone: 10 } },
  crate:     { name: 'Caixote',  size: [1.5, 1.2, 1.5], max: 8, cost: { plank: 8 } },          // +STORAGE.PER_CRATE
  bed:       { name: 'Cama',     size: [1, 0.6, 2],   max: 6, cost: { plank: 6, fiber: 6 } },  // houses one person NPC
};

// Stockpile capacity (total units): a pile on the ground plus crates.
export const STORAGE = { BASE: 150, PER_CRATE: 250 };
export function storageCap(stations) { return STORAGE.BASE + STORAGE.PER_CRATE * (stations || []).filter((s) => s.type === 'crate').length; }

// Recipes. `station: null` = by hand, anywhere.
export const RECIPES = {
  stone_tools: { station: null,        in: { wood: 3, stone: 3, fiber: 2 },      out: { stone_tools: 1 } },
  plank:       { station: 'workbench', in: { wood: 2 },                          out: { plank: 3 } },
  rope:        { station: 'workbench', in: { fiber: 3 },                         out: { rope: 1 } },
  bow:         { station: 'workbench', in: { wood: 3, rope: 2 },                 out: { bow: 1 } },
  iron_tools:  { station: 'workbench', in: { iron: 4, plank: 2, rope: 2 },       out: { iron_tools: 1 } },
  crossbow:    { station: 'workbench', in: { iron: 3, plank: 2, rope: 2 },       out: { crossbow: 1 } },
  brick:       { station: 'kiln',      in: { clay: 2, wood: 1 },                 out: { brick: 2 } },
  charcoal:    { station: 'kiln',      in: { wood: 3 },                          out: { coal: 1 } },
  glass:       { station: 'furnace',   in: { sand: 2, coal: 1 },                 out: { glass: 2 } },
  iron:        { station: 'furnace',   in: { iron_ore: 2, coal: 1 },             out: { iron: 1 } },
  coin:        { station: 'furnace',   in: { gold: 1 },                          out: { coin: 5 } },
};

// NPCs (paid from the stockpile; REFUND applies on removal). Technical cap per plot: NPC_MAX.
// kind 'humanoid' is a person: each one needs its own bed on the plot.
export const NPC_MAX = 12;
export const NPC_COST = {
  animal:   { fiber: 8 },                       // tamed with food
  humanoid: { plank: 4, fiber: 4 },             // clothes and a meal; plus one free bed
  turret:   { plank: 10, rope: 6, iron: 8 },    // a ballista; never moves
  HOSTILE_EXTRA: { iron: 4 },                   // weapon, when hostile: true (animals: no extra)
  WORKER_EXTRA: { stone_tools: 1 },             // job: 'worker' — a person who harvests the
                                                // plot's own nodes into the stockpile
};

// Triggers are physical devices on the ground. Cost = BASE + each effect.
export const TRIGGER_MAX = 16;
export const TRIGGER_COST = {
  BASE: {},
  message: { plank: 2 },            // a sign
  heal:    { wood: 4, fiber: 4 },   // a campfire with food
  damage:  { iron: 3, plank: 2 },   // a spike trap
  reward:  { plank: 4 },            // a prize chest: pays coins out of the owner's stockpile
};

// Eras are display only (a label for the plot), derived from what exists on it.
export function eraOf({ stations = [], tool = 0 } = {}) {
  const has = (t) => stations.some((s) => s.type === t);
  if (has('furnace')) return 'Idade do Ferro';
  if (has('kiln')) return 'Idade da Cerâmica';
  if (has('workbench')) return 'Idade da Madeira';
  if (tool >= 1) return 'Idade da Pedra';
  return 'Coleta';
}

// ---- item bags: plain objects { materialId: positiveInteger } ----

export function bagTotal(bag) { let n = 0; for (const k in bag) n += bag[k]; return n; }
export function bagHas(bag, cost) { for (const k in cost) if ((bag[k] || 0) < cost[k]) return false; return true; }
/** → { materialId: missingAmount } (empty object when nothing is missing). */
export function bagMissing(bag, cost) {
  const out = {};
  for (const k in cost) { const m = cost[k] - (bag[k] || 0); if (m > 0) out[k] = m; }
  return out;
}
export function bagAdd(bag, items, times = 1) {
  for (const k in items) { const v = (bag[k] || 0) + items[k] * times; if (v > 0) bag[k] = v; else delete bag[k]; }
  return bag;
}
export function bagSub(bag, items, times = 1) { return bagAdd(bag, items, -times); }
export function bagSum(...bags) { const out = {}; for (const b of bags) bagAdd(out, b || {}); return out; }
export function bagScale(bag, f) {
  const out = {};
  for (const k in bag) { const v = Math.floor(bag[k] * f); if (v > 0) out[k] = v; }
  return out;
}
/** Validates an untrusted bag: known ids, positive integers ≤ max. Throws Error. Returns a clean copy. */
export function bagValidate(bag, { max = 100000, allowEmpty = false, label = 'items' } = {}) {
  if (!bag || typeof bag !== 'object' || Array.isArray(bag)) throw new Error(`${label} must be an object like {"wood": 5}`);
  const out = {};
  for (const k of Object.keys(bag)) {
    if (!Object.hasOwn(MATERIALS, k)) throw new Error(`${label}: unknown item "${k}". Valid: ${Object.keys(MATERIALS).join(', ')}`);
    const v = bag[k];
    if (!Number.isInteger(v) || v < 1 || v > max) throw new Error(`${label}: "${k}" must be an integer from 1 to ${max}`);
    out[k] = v;
  }
  if (!allowEmpty && Object.keys(out).length === 0) throw new Error(`${label} must not be empty`);
  return out;
}
/** Human/AI readable "5 wood, 2 stone". */
export function bagText(bag) {
  const keys = Object.keys(bag || {});
  return keys.length ? keys.map((k) => `${bag[k]} ${k}`).join(', ') : 'nothing';
}

export const RULES = { MATERIALS, PART_MATERIALS, SHAPES, PART, NODES, HARVEST, START, BACKPACK, STATIONS, RECIPES,
  NPC_COST, NPC_MAX, TRIGGER_COST, TRIGGER_MAX, WEAPONS, MAX_TOP, STORAGE };
