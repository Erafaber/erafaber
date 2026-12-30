// The situations of blockchain/game/MEASURE.md the study runs: w(a) and w(b), 24 lands of 3 and of 10 settlers
// working. Node only (situations.mjs builds them from the recordings of the old game); the browsers get them as data.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupOf, crowd } from '../../../game/situations.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const GAME = fs.readFileSync(path.join(here, '../../../game/game.era'), 'utf8');
export function workSetup(perLand) { const s = crowd(perLand, { work: true }); return setupOf(s.world, s.owners, 1, undefined, { work: true }); }
/** A case of measure-core.js: the working plan, n ticks a block. */
export const workCase = (perLand, n, ticks = 200, share = 10000000) => ({ name: `w ${perLand} a land, working`, way: 'tick', n, ticks, plan: 'working', setup: workSetup(perLand), seed: 7, share, game: GAME });
