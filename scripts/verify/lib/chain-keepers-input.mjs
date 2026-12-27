// What chain-keepers.mjs gives lib/chain-keepers-probe.mjs, in Node and in Chromium's workers: plain data, built in Node from the programs' texts, the charter and the game's numbers. No code of the game goes to a browser.
//
//   keepersInputs() -> {charter, lands, num, seed, texts}
//   lands     the lands' numbers with a claim in every block (blockchain/test/lands-claims.js claimNumbers), so that the World has its lands within a minute
//   seed      the World's; texts: the nine programs, chain.terrain's as its file is (a template); num: blockchain/game/numbers.json
import fs from 'node:fs';
import { claimNumbers } from '../../../blockchain/test/lands-claims.js';
import { ALL_TEXTS, LAND_NUMBERS, NUM, seedOf } from '../../../blockchain/test/lands-terrain.js';

export function keepersInputs() {
  return { charter: fs.readFileSync(new URL('../../../blockchain/CHARTER.md', import.meta.url), 'utf8'), lands: { ...LAND_NUMBERS, ...claimNumbers({ every: 1 }) }, num: NUM, seed: seedOf(41), texts: ALL_TEXTS };
}
