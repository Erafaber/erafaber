// What a build of the World puts beside its modules (tab/build.mjs, world.json), read from this folder: the programs' texts, the game's numbers and the charter; and the genesis of the World a pin names (tab/pin.js). For Node: the build, the relay's commands, the tests.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LAND_NUMBERS } from '../game/lands-numbers.js';
import { isPin, pinned } from './pin.js';

const read = (name) => fs.readFileSync(fileURLToPath(new URL('../' + name, import.meta.url)), 'utf8');
/** Goods for a town, for tests. */
const RICH = { brick: 60, coin: 40, fiber: 80, food: 150, glass: 40, gold: 30, iron: 60, plank: 200, rope: 40, stone: 300, wood: 900 };

/** {charter, lands, num, texts}. build: 'game'; for tests 'test' (a land opens at every block) and 'rich' (and each land begins with goods for a town and the room for them). */
export function worldData(build = 'game') {
  const texts = Object.fromEntries(['build', 'claims', 'land', 'market', 'plans', 'terrain', 'wild', 'works', 'world'].map((k) => [k, read(`game/${k}.era`)])), num = JSON.parse(read('game/numbers.json')), rich = build === 'rich'; if (rich) num.store.base = 3000;
  return { charter: read('CHARTER.md'), lands: build === 'game' ? {} : { claim: { ...LAND_NUMBERS.claim, every: 1, ...(rich ? { stock: RICH } : {}) } }, num, texts };
}
/** The genesis in FILE: a pin's (found.mjs), made again from the programs of this folder, or a genesis written whole. An error in plain words when it is neither, or when these programs give another. */
export function genesisIn(file) {
  let x; try { x = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error('no World can be read in ' + file + ': ' + e.message); }
  if (!isPin(x)) { if (x?.programs === undefined && x?.seeds === undefined && x?.author === undefined) throw new Error(file + ' names no World'); return x; }
  const b = pinned(x, worldData(x.build)); if (b === null) throw new Error('the programs of this folder are not those of the World in ' + file + ' (' + x.genesis.slice(0, 12) + '): it was founded with another version of the game');
  return b.genesis;
}
