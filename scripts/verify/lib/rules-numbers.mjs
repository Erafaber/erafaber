// The numbers of the game as the scenarios of the rules read them (blockchain/game/rules.js), and what follows from them for a part and for a land, worked out here from the words of get_rules (NOTES.part_cost).
import { CONFIG, ERAS, HARVEST, MATERIALS, MAX_TOP, NODES, ORIGINS, PART, RECIPES, SHAPES, START, STATIONS, STRENGTH, UNITS } from '../../../blockchain/game/rules.js';

export { CONFIG, ERAS, HARVEST, MATERIALS, MAX_TOP, NODES, ORIGINS, PART, RECIPES, START, STATIONS, UNITS };
export const box = (x, y, z, sx, sy, sz, more = {}) => ({ material: 'wood', shape: 'box', sx, sy, sz, x, y, z, ...more });
const plain = (p) => Math.max(1, Math.ceil(p.sx * p.sy * p.sz * SHAPES[p.shape].fill * PART.UNITS_PER_M3)), gate = (p) => (p.gate ? PART.GATE_HP_MULT : 1);
export const partCost = (p) => plain(p) * gate(p);
export const partMaxHp = (p) => { const [thin, a, b] = [p.sx, p.sy, p.sz].sort((x, y) => x - y); return Math.max(plain(p), Math.ceil(a * b * Math.sqrt(thin * PART.HP_MIN_THICKNESS) * SHAPES[p.shape].fill * PART.UNITS_PER_M3)) * STRENGTH[p.material] * gate(p); };
/** What parts cost together: {material: units}. */
export const costOf = (parts) => { const out = {}; for (const p of parts) out[p.material] = (out[p.material] ?? 0) + partCost(p); return out; };
