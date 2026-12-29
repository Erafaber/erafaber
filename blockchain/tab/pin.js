// The beginning of a World of the chain from the build's own programs, and the pin of a World that several people share (blockchain/CONTRACT.md, "Row 12c5b"). Pure, the same in Node and in a browser.
//
//   THE PIN  {build, founder, genesis, seed, t0}: what blockchain/relay/found.mjs wrote when the World was founded, and what a page of that World carries. Nothing in it is secret. genesis: the hash of the World's genesis; build: whose numbers it was founded
//            with: 'game', or for tests alone 'test' (a land opens at every block) and 'rich' (and each begins with goods for a town): tab/data.mjs
//   begins({data, founder, seed, t0})   {genesis, texts}: the genesis these programs, this seed and this moment give, and the programs' texts by name as game/lands.js takes them
//   pinned(pin, data)                   the same for a pin, or null when these programs do not give the genesis that is pinned: then this version of the game and that World do not belong together
import { hasFields } from '../src/canon.js';
import { genesisHash } from '../src/chain.js';
import { isHash } from '../src/crypto.js';
import { LAND_NUMBERS } from '../game/lands-numbers.js';
import { terrainText, worldGenesis } from '../game/world-genesis.js';

export const BUILDS = Object.freeze(['game', 'test', 'rich']);
export const isPin = (x) => hasFields(x, ['build', 'founder', 'genesis', 'seed', 't0']) && BUILDS.includes(x.build) && isHash(x.founder) && isHash(x.genesis) && isHash(x.seed) && Number.isSafeInteger(x.t0) && x.t0 > 0;

export function begins({ data, founder, seed, t0 }) {
  const { charter, num, texts } = data, lands = { ...LAND_NUMBERS, ...data.lands };
  return { genesis: worldGenesis({ charter, founder, lands, num, seed, t0, texts }), texts: { ...texts, terrain: terrainText({ lands, num, seed, text: texts.terrain }) } };
}

export function pinned(pin, data) { if (!isPin(pin)) return null; const b = begins({ data, founder: pin.founder, seed: pin.seed, t0: pin.t0 }); return genesisHash(b.genesis) === pin.genesis ? b : null; }
