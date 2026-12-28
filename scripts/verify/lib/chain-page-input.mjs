// What chain-page.mjs gives lib/chain-page-probe.mjs, in Node and in Chromium's workers: plain data, built in Node from the programs' texts, the charter and the game's numbers. No code of the game goes to a browser.
//
//   pageInputs() -> {charter, lands, num, seed, texts}
//   lands     the lands' numbers with, so that a play takes minutes and not hours: a claim in every block, names that may change every RENAME blocks, a truce after TRUCE blocks, and STOCK as what a land begins with
//   seed      the World's; texts: the nine programs, chain.terrain's as its file is (a template); num: blockchain/game/numbers.json
import fs from 'node:fs';
import { claimNumbers } from '../../../blockchain/test/lands-claims.js';
import { ALL_TEXTS, LAND_NUMBERS, NUM, seedOf } from '../../../blockchain/test/lands-terrain.js';

export const RENAME = 12, TRUCE = 40;
/** The goods each land begins with, on the chain and in the game beside it: enough to try everything. */
export const STOCK = { bow: 3, brick: 10, clay: 10, crossbow: 1, fiber: 40, food: 80, gold: 3, iron: 20, plank: 80, rope: 20, stone: 60, wood: 180 };
export function pageInputs(seed = 71) {
  return { charter: fs.readFileSync(new URL('../../../blockchain/CHARTER.md', import.meta.url), 'utf8'), lands: { ...LAND_NUMBERS, truce: TRUCE, ...claimNumbers({ every: 1, rename: RENAME, stock: STOCK }) }, num: NUM, seed: seedOf(seed), texts: ALL_TEXTS };
}
