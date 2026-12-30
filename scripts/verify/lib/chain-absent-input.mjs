// What chain-absent.mjs gives lib/chain-absent-probe.mjs, in Node and in Chromium's workers: plain data, built in Node from the old game's recordings (blockchain/test/tape.js, through
// blockchain/game/situations.mjs) and the programs' texts. No code of the game goes to a browser.
//
//   absentInputs() -> {texts, world, bare, few, next}
//   texts   {build, claims, land, market, plans, wild, works, world}: the programs
//   world   a World of the game with 23 lands: one plot is free, and is claimed
//   bare    the same World, on whose grounds nobody ever was
//   few     one with four lands
//   next    [{again, p, held, free}, ...]: a World of six lands, and the same without the one on plot p; again: is it the last holder who claims p, or another?
import fs from 'node:fs';
import { setupOf } from '../../../blockchain/game/situations.mjs';
import { gameWorld } from '../../../blockchain/test/lands-build.js';

const text = (name) => fs.readFileSync(new URL(`../../../blockchain/game/${name}.era`, import.meta.url), 'utf8');
/** A World of the game as the programs are given it; without: plots whose lands are taken out, with all that is on their ground. */
function worldOf(seed, n, without = () => false) {
  const { world, owners } = gameWorld(seed, n), out = (p) => Number.isInteger(p) && p >= 0 && owners[p] !== '' && without(p), left = (all) => new Map([...all].filter(([, x]) => !out(x.plotId)));
  const w = Object.assign(Object.create(world), { nodes: left(world.nodes), units: left(world.units), plots: world.plots.map((p, q) => (out(q) ? { ...p, ownerId: null } : p)) });
  return setupOf(w, owners.map((o, p) => (out(p) ? '' : o)), 1, undefined, { work: true, build: true });
}

/** changed: other texts of some programs, for a trial of the checks with a fault put into one. */
export function absentInputs(changed = {}) {
  const texts = { ...Object.fromEntries(['build', 'claims', 'land', 'market', 'plans', 'wild', 'works', 'world'].map((k) => [k, text(k)])), ...changed };
  const next = [[14, 2, false], [19, 4, true]].map(([seed, i, again]) => { const held = worldOf(seed, 6), p = held.owners.map((o, q) => (o ? q : -1)).filter((q) => q >= 0)[i]; return { again, p, held, free: worldOf(seed, 6, (q) => q === p) }; });
  return { texts, world: worldOf(8, 23), bare: worldOf(8, 23, () => true), few: worldOf(8, 4), next };
}
