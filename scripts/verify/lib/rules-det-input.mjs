// What the play of scenarios/determinism.mjs is given, plain data built in Node: the programs' texts, the charter, the game's numbers, and the lands' own, with goods for a town, a claim in every block, a name that may change
// once a minute, and a land without buildings given up after IDLE seconds.
import { claimNumbers } from '../../../blockchain/test/lands-claims.js';
import { LAND_NUMBERS, seedOf } from '../../../blockchain/test/lands-terrain.js';
import { worldData } from '../../../blockchain/tab/data.mjs';
import { IDLE } from './rules-det-play.mjs';

const STOCK = { bow: 2, crossbow: 2, fiber: 12, food: 40, gold: 1, iron: 6, plank: 6, rope: 9, stone: 14, wood: 36 };
export function detInputs() { const { charter, num, texts } = worldData('test'); return { charter, lands: { ...LAND_NUMBERS, ...claimNumbers({ away: { ...LAND_NUMBERS.claim.away, empty: IDLE, every: 5 }, every: 1, rename: 60, stock: STOCK }) }, num, seed: seedOf(11), texts }; }
