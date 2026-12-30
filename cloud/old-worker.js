// The Worker of the OLD game (cloud/wrangler.old.jsonc), for its scenarios and tests, and for the way back
// (cloud/README.md): the old static site plus the relay function (relay.js), until the old game goes.
import { DurableObject } from 'cloudflare:workers';
import { genesisId } from '../sim/chain.js';
// the SAME configuration the page loads (dist/site-config.js, written by scripts/build-old-site.mjs; an
// alias of cloud/wrangler.old.jsonc): the genesis constants, the proof-of-work difficulty and the open
// rooms come from it, so the relay and the page agree
import { SITE } from 'erafaber-site-config';
import { cloudLimits, siteBits, worldOpenRooms } from './relay-config.js';
import { RelayObject, relayWorker } from './relay.js';

// dist/ as `npm run build:site` left it is the new World's page: over this relay nobody could enter. Thrown when the
// Worker starts, so that wrangler refuses to publish it (cloud/README.md, "The way back")
if (SITE.mode !== 'static') throw new Error('dist/ is not the old game\'s site: npm run build:site -- --old');

let worldConfig = null;
/** {gid, limits} of the World, from the site configuration (computed once per isolate). */
function world() {
  if (!worldConfig) {
    worldConfig = (async () => {
      const gid = await genesisId({ ...SITE.genesis, name: 'world' });
      const limits = cloudLimits({ genesis: gid, bits: siteBits(SITE), openRooms: await worldOpenRooms(SITE, gid) });
      return { gid, limits };
    })();
    worldConfig.catch(() => { worldConfig = null; });
  }
  return worldConfig;
}

export default relayWorker(world);

export class WorldRelay extends RelayObject {
  _world() { return world(); }
}

/** The new World's shelf while the old game is published again: it answers nothing and touches nothing, so what the class keeps is still there afterwards (cloud/README.md, "The way back"). */
export class ChainShelf extends DurableObject {}
