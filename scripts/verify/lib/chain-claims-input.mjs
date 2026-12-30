// What chain-claims.mjs gives lib/chain-claims-probe.mjs, in Node and in Chromium's workers: plain data, built in Node from the old game's recordings (blockchain/test/tape.js, through
// blockchain/game/situations.mjs) and the programs' texts. No code of the game goes to a browser.
//
//   await claimsInputs() -> {texts, setup, soon, names}
//   texts   {build, claims, land, market, plans, wild, works, world}: the programs
//   setup   a World of the game in which nobody has joined (situations.mjs setupOf): 24 plots to claim, and the nodes of the wild
//   soon    RAID.hunger as the programs keep a need
//   names   {world, raid}: the names of the two chains. A chain's lots come from its genesis, which holds its name and the programs' texts: the first name is taken with which the
//           second land drawn has the first beside it, whatever the texts are
import fs from 'node:fs';
import { drawText } from '../../../blockchain/src/chain.js';
import { ed25519 } from '../../../blockchain/src/crypto.js';
import { lotOf } from '../../../blockchain/src/messages.js';
import { CLAIMS } from '../../../blockchain/game/lands.js';
import { LAND_NUMBERS } from '../../../blockchain/game/lands-numbers.js';
import { toD } from '../../../blockchain/game/numbers.mjs';
import { setupOf } from '../../../blockchain/game/situations.mjs';
import { gameWorld } from '../../../blockchain/test/lands-build.js';
import { landsBench } from '../../../blockchain/test/lands-programs.js';
import { PEOPLE, RAID, WORLD } from './chain-claims-probe.mjs';

const text = (name) => fs.readFileSync(new URL(`../../../blockchain/game/${name}.era`, import.meta.url), 'utf8');

/** The first of `what` 1, 2, ... whose lots of the blocks `lots` draw two plots beside each other (claims.era lot: the draw's first twelve digits, among the free plots). */
async function neighbours(what, { texts, setup, people, lots }) {
  for (let i = 1; i <= 200; i++) {
    const name = `${what} ${i}`, B = await landsBench(ed25519, { texts, input: setup, name, people, count: 1 }), held = [];
    for (const [k, h] of lots.entries()) {
      const free = Array.from({ length: setup.num.world.plots }, (_, p) => p).filter((p) => p !== LAND_NUMBERS.claim.crater && !held.includes(p));
      held.push(free[parseInt(lotOf(await B.keys.author.sign(drawText(B.gh, h)), CLAIMS, { from: CLAIMS, number: k + 1 }).slice(0, 12), 16) % free.length]);
    }
    const [a, b] = held; if (Math.abs((a % 5) - (b % 5)) + Math.abs(Math.floor(a / 5) - Math.floor(b / 5)) === 1) return name;
  }
  throw new Error('no name whose first two lands lie beside each other');
}

/** changed: other texts of some programs, for a trial of the checks with a fault put into one. */
export async function claimsInputs(changed = {}) {
  const { world, owners } = gameWorld(8, 0), setup = setupOf(world, owners, 1, undefined, { work: true, build: true });
  const texts = { ...Object.fromEntries(['build', 'claims', 'land', 'market', 'plans', 'wild', 'works', 'world'].map((k) => [k, text(k)])), ...changed };
  return { texts, setup, soon: toD(RAID.hunger), names: { world: await neighbours('verify claims', { texts, setup, people: PEOPLE.maker + 1, lots: WORLD.lots }), raid: await neighbours('verify claims raid', { texts, setup, people: 4, lots: RAID.lots }) } };
}
