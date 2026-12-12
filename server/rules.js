// Game rules shared by every module (world, market, MCP; the client receives RULES in `welcome`).
// Pure data and pure functions only: no state, no I/O. This file is part of the
// contract in SPEC.md; change numbers freely, change shapes of data carefully.

export const MATERIALS = {
  // id:      { name (pt),        tier, color }
  wood:     { name: 'Madeira',   tier: 0, color: '#8a5a33' },
  stone:    { name: 'Pedra',     tier: 0, color: '#8d9199' },
  fiber:    { name: 'Fibra',     tier: 0, color: '#b9b05a' },
  food:     { name: 'Comida',    tier: 0, color: '#c8473f' },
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
  // Tools are ordinary items kept in the land's stockpile: every settler of the land
  // works with the best tool in stock. They can be traded like anything else.
  stone_tools: { name: 'Ferramentas de pedra', tier: 1, color: '#8d9199', tool: 1 },
  iron_tools:  { name: 'Ferramentas de ferro', tier: 2, color: '#6d7783', tool: 2 },
  // Weapons are items too; a settler becomes a soldier when one is equipped on it.
  bow:         { name: 'Arco',   tier: 1, color: '#a9773f', weapon: 1 },
  crossbow:    { name: 'Besta',  tier: 2, color: '#6d7783', weapon: 2 },
};

// Weapon stats, indexed by weapon tier. Tier 0 = bare hands (no item).
// `vsParts` = damage multiplier against parts (walls, gates): arrows and bolts are made to kill
// people, not to break planks, so breaking a wall takes much longer than walking around it.
export const WEAPONS = [
  { tier: 0, id: null,       name: 'Mãos',  damage: 4,  range: 1.2, cooldownS: 0.9, speed: 0,  vsParts: 1 },   // melee
  { tier: 1, id: 'bow',      name: 'Arco',  damage: 14, range: 9,   cooldownS: 1.0, speed: 20, vsParts: 0.5 },
  { tier: 2, id: 'crossbow', name: 'Besta', damage: 24, range: 11,  cooldownS: 1.3, speed: 26, vsParts: 0.5 },
];
export function toolTier(...bags) { let t = 0; for (const b of bags) for (const k in b || {}) if (b[k] > 0) t = Math.max(t, MATERIALS[k]?.tool || 0); return t; }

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
  SOLID_MIN_Y: 0.25,        // a part blocks units and shots only if its vertical span
  SOLID_MAX_Y: 1.6,         // [y, y+sy] overlaps (SOLID_MIN_Y, SOLID_MAX_Y): floors and roofs do not block
  MAX_PER_CALL: 200,
  MAX_PER_PLOT: 600,        // technical cap, not a progression gate
  SUPPORT_GAP: 0.15,        // a part must start on the ground (y <= 0.05) or within this
                            // distance of the top of a part whose footprint it overlaps
  HP_MIN_THICKNESS: 1,      // thinner parts get an area-based HP floor that still grows with thickness (see partMaxHp)
  GATE_HP_MULT: 3,          // a gate (door) is reinforced: it has this many times the HP of a plain part of the
                            // same size AND costs this many times the material, so it is never a cheaper wall
};

// Hit points of a part = partMaxHp(part) (about cost * STRENGTH[material], with a floor for
// thin parts). Destroyed parts are removed (no refund) and whatever was resting only on them
// collapses too.
export const STRENGTH = { fiber: 4, clay: 6, wood: 8, plank: 8, glass: 3, crystal: 5, gold: 10, stone: 14, brick: 14, iron: 25 };

// Structural strength: the highest point (y + sy) a part of each material may reach.
// Building tall needs stronger materials, which need better stations and tools.
export const MAX_TOP = { fiber: 3, clay: 4, wood: 6, plank: 6, crystal: 6, glass: 8, stone: 10, brick: 10, gold: 10, iron: 16 };

/** Material units a part costs. */
export function partCost(part) {
  return plainCost(part) * (part.gate ? PART.GATE_HP_MULT : 1);
}
function plainCost(part) {
  const fill = SHAPES[part.shape]?.fill ?? 1;
  return Math.max(1, Math.ceil(part.sx * part.sy * part.sz * fill * PART.UNITS_PER_M3));
}

/**
 * Hit points of a part: STRENGTH[material] times the larger of its cost and an area floor.
 * The floor is what the part would cost across its largest face if it were
 * sqrt(thickness * PART.HP_MIN_THICKNESS) thick, so a thin wall is not paper (its HP grows with
 * its area) but thickness still counts: a 0.1 wall has about 45% of the HP of a 0.5 wall of the
 * same face, and parts at least HP_MIN_THICKNESS thick keep cost * STRENGTH. Gates get
 * PART.GATE_HP_MULT times that.
 */
export function partMaxHp(part) {
  const fill = SHAPES[part.shape]?.fill ?? 1;
  const face = Math.max(part.sx * part.sy, part.sy * part.sz, part.sx * part.sz);
  const thickness = (part.sx * part.sy * part.sz) / face;   // the smallest dimension
  const byArea = Math.ceil(face * Math.sqrt(thickness * PART.HP_MIN_THICKNESS) * fill * PART.UNITS_PER_M3);
  return Math.max(plainCost(part), byArea) * (STRENGTH[part.material] ?? 1) * (part.gate ? PART.GATE_HP_MULT : 1);
}

// Resource nodes. `tool` = minimum tool tier of the harvesting land; `regrowS` = seconds to
// refill once depleted; `radius` = collision radius (0 = walkable).
export const NODES = {
  tree:         { name: 'Árvore',           gives: 'wood',     amount: 8,  tool: 0, regrowS: 150, radius: 0.45 },
  rock:         { name: 'Rocha',            gives: 'stone',    amount: 10, tool: 0, regrowS: 240, radius: 0.6 },
  bush:         { name: 'Arbusto de frutas', gives: 'food',    amount: 6,  tool: 0, regrowS: 90,  radius: 0.35 },
  reeds:        { name: 'Capim',            gives: 'fiber',    amount: 6,  tool: 0, regrowS: 90,  radius: 0 },
  clay_pit:     { name: 'Barreiro',         gives: 'clay',     amount: 12, tool: 0, regrowS: 200, radius: 0 },
  sand_patch:   { name: 'Banco de areia',   gives: 'sand',     amount: 12, tool: 0, regrowS: 200, radius: 0 },
  coal_vein:    { name: 'Veio de carvão',   gives: 'coal',     amount: 10, tool: 1, regrowS: 300, radius: 0.6 },
  iron_vein:    { name: 'Veio de ferro',    gives: 'iron_ore', amount: 10, tool: 1, regrowS: 300, radius: 0.6 },
  gold_vein:    { name: 'Veio de ouro',     gives: 'gold',     amount: 6,  tool: 2, regrowS: 420, radius: 0.6 },
  crystal_node: { name: 'Cristal',          gives: 'crystal',  amount: 4,  tool: 2, regrowS: 420, radius: 0.5 },
  // Water: gives no material and never runs dry. Units drink standing next to it (NEEDS).
  // Walkable, cannot be harvested; the owner may remove it only if the land has a well.
  pond:         { name: 'Lagoa',            gives: null,       amount: 1,  tool: 0, regrowS: 0,   radius: 0, water: true, size: 1.6 },
};

export const HARVEST = {
  REACH: 1.6,                 // max distance from unit centre to node centre
  BASE_INTERVAL_S: 1.5,       // seconds per unit of material with the minimum tool
  intervalS(toolTier, nodeTool) { return this.BASE_INTERVAL_S / (1 + 0.6 * Math.max(0, toolTier - nodeTool)); },
};

// What a freshly claimed land starts with.
export const START = {
  NODES: { tree: 8, rock: 5, bush: 4, reeds: 3, clay_pit: 1, sand_patch: 1, pond: 1 },
  STOCK: { wood: 10, stone: 6, fiber: 4, food: 50 },   // food: 3 settlers live on it for about an hour before anyone must pick fruit
  SETTLERS: 3,
  MAX_NODES_PER_PLOT: 24,     // natural + planted
  PLANT_TREE_COST: { wood: 2, food: 1 },
  PLANT_BUSH_COST: { food: 3, fiber: 1 },   // a fruit bush: the renewable source of food
};
// Nodes outside lands (generated once with the world).
export const WILD = { PER_STRIP: { coal_vein: 2, iron_vein: 2, tree: 2, rock: 1, pond: 1 },   // per wild strip segment next to a land
                      CRATER: { gold_vein: 8, crystal_node: 6, iron_vein: 4, pond: 1 } };      // the central, unclaimable plot

// Units. `carry` = units of material a unit can haul. Dead units do not come back:
// recruit new ones. A land with no settler left receives one wanderer after WANDERER_S.
export const UNITS = {
  settler: { name: 'Colono',  hp: 60,  speed: 3.5, carry: 10, radius: 0.3, cost: { food: 15 } },   // + one free bed
  animal:  { name: 'Cão de guarda', hp: 45, speed: 5, carry: 0, radius: 0.3, cost: { food: 10 },
             attack: { damage: 8, range: 1.2, cooldownS: 0.8 } },                                  // never leaves its land
  ballista:{ name: 'Balista', hp: 150, speed: 0,   carry: 0,  radius: 0.6, cost: { plank: 10, rope: 6, iron: 8 },
             attack: { damage: 30, range: 12, cooldownS: 2.0, speed: 26, vsParts: 1 } },            // never moves; two bolts kill a settler
  MAX_PER_LAND: 12,
  BASE_HOUSING: 3,            // settlers a land houses without beds (the starting camp)
  WANDERER_S: 60,
  HOME_REGEN: 1,              // hp/s for a land's own units standing on it
  AGGRO: 8,                   // distance at which guards notice enemies
  DEATH_DROP: 1.0,            // fraction of carried items dropped as loot (weapon included)
  LOOT_TTL_S: 180,
};

// Hunger, thirst and tiredness. Each need goes from 100 (satisfied) down to 0.
// Settlers have all three; guard dogs have hunger and thirst; ballistas have none.
// A unit looks after itself: when a need drops to `seekAt` it interrupts its order, satisfies
// the need and resumes. Abroad (off its own land) it only turns back at `abroadAt`.
// Needs do not change while the unit's land is in truce.
export const NEEDS = {
  hunger: { name: 'Fome',    decayPerS: 100 / 600, seekAt: 35, abroadAt: 15,
            perFood: 35, eatS: 2,                 // eats food from the land's stockpile, one unit at a time, until >= 90
            zeroDamagePerS: 0.5 },                // starving: loses health
  thirst: { name: 'Sede',    decayPerS: 100 / 300, seekAt: 35, abroadAt: 15,
            drinkS: 3, reach: 1.6,                // drinks at any pond or well (its own land's, or one in the wild): back to 100
            zeroDamagePerS: 1 },                  // dehydration kills faster than hunger
  energy: { name: 'Cansaço', decayPerS: 100 / 600, seekAt: 20, abroadAt: 10,
            bedRecoverPerS: 100 / 40,             // sleeping in a free bed on its land
            groundRecoverPerS: 100 / 100,         // no free bed: sleeps on the ground by the stockpile
            wakeAt: 95,
            zeroSleepS: 45 },                     // at 0 it collapses and sleeps where it stands, wherever that is
  WORK_MULT: 1.6,                                 // decay multiplier while harvesting, hauling a load or fighting
  // Penalties while a need is low (they multiply): movement speed and harvest/attack rate.
  LOW_AT: 15, LOW_SPEED: 0.7, LOW_WORK: 0.6,
  START: 80,                                      // value of every need for a new unit
};
export const NEED_KINDS = { settler: ['hunger', 'thirst', 'energy'], animal: ['hunger', 'thirst'], ballista: [] };

export const RAID = { REACH: 1.5 };          // distance to the stockpile to grab loot (up to the unit's carry)
export const TRUCE = { OFFLINE_S: 60 };      // seconds offline before a land enters truce

// Stations: fixed-size objects. `max` = how many a land may have; `solid: false` = walkable.
// There is no level system: what a land can make depends only on what is built on it.
export const STATIONS = {
  workbench: { name: 'Bancada',  size: [2, 1, 1],       max: 1, hp: 120, cost: { wood: 10, stone: 4 } },
  kiln:      { name: 'Olaria',   size: [2, 2, 2],       max: 1, hp: 200, cost: { stone: 20, clay: 10, wood: 5 } },
  furnace:   { name: 'Fornalha', size: [2, 2.5, 2],     max: 1, hp: 260, cost: { brick: 30, stone: 10 } },
  crate:     { name: 'Caixote',  size: [1.5, 1.2, 1.5], max: 8, hp: 80,  cost: { plank: 8 } },             // +STORAGE.PER_CRATE
  bed:       { name: 'Cama',     size: [1, 0.6, 2],     max: 6, hp: 60,  cost: { plank: 6, fiber: 6 } },   // houses one settler
  campfire:  { name: 'Fogueira', size: [1, 0.5, 1],     max: 2, hp: 60,  cost: { wood: 6, stone: 4 },
               heal: { radius: 3, perS: 3 } },                                                             // heals the land's own units
  spike_trap:{ name: 'Armadilha de espinhos', size: [1, 0.2, 1], max: 10, hp: 40, solid: false, cost: { iron: 3, plank: 2 },
               trap: { damage: 20, cooldownS: 2 } },                                                       // hurts foreign units on it
  sign:      { name: 'Placa',    size: [0.2, 1.4, 1],   max: 6, hp: 30,  cost: { plank: 2 } },             // shows `text` (<= 80 chars)
  well:      { name: 'Poço',     size: [1.4, 1.2, 1.4], max: 2, hp: 180, cost: { stone: 14, rope: 2, plank: 2 },
               water: true },                                                                              // units drink here
};

// Stockpile capacity (total units): a pile on the ground plus crates.
export const STORAGE = { BASE: 190, PER_CRATE: 250 };   // BASE leaves the starting stock (START.STOCK, 70) 120 units of room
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

export const RULES = { MATERIALS, PART_MATERIALS, SHAPES, PART, STRENGTH, MAX_TOP, NODES, HARVEST, START, WILD, UNITS,
  RAID, TRUCE, STATIONS, STORAGE, RECIPES, WEAPONS, NEEDS, NEED_KINDS };
