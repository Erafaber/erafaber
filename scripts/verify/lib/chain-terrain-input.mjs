// What chain-terrain.mjs gives lib/chain-terrain-probe.mjs, in Node and in Chromium's workers: plain data, built in Node from the programs' texts, the game's numbers and, for the
// strangers' orders, a World the old game made (recorded: blockchain/test/tape.js, through blockchain/game/situations.mjs). No code of the game goes to a browser.
//
//   terrainInputs() -> {texts, num, foreign}
//   texts     {build, claims, land, market, plans, terrain, wild, works, world}: the nine programs, chain.terrain's as its file is (a template)
//   num       blockchain/game/numbers.json
//   foreign   a World of the game in which nobody has joined (situations.mjs setupOf): another ground, which strangers try to make
import fs from 'node:fs';
import { setupOf } from '../../../blockchain/game/situations.mjs';
import { gameWorld } from '../../../blockchain/test/lands-build.js';

const read = (name) => fs.readFileSync(new URL(`../../../blockchain/game/${name}`, import.meta.url), 'utf8');

/** changed: other texts of some programs, for a trial of the checks with a fault put into one. */
export function terrainInputs(changed = {}) {
  const { world, owners } = gameWorld(8, 0);
  const texts = { ...Object.fromEntries(['build', 'claims', 'land', 'market', 'plans', 'terrain', 'wild', 'works', 'world'].map((k) => [k, read(k + '.era')])), ...changed };
  return { texts, num: JSON.parse(read('numbers.json')), foreign: setupOf(world, owners, 1, undefined, { work: true, build: true }) };
}
