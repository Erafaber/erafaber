// A chain of version 8 whose genesis is that of a World which makes itself (game/world-genesis.js worldSeeds): shared by lands-terrain-chain.test.js and lands-terrain-attacks.test.js.
import { ed25519 } from '../src/crypto.js';
import { LandsReader } from '../game/lands.js';
import { worldSeeds } from '../game/world-genesis.js';
import { claimNumbers } from './lands-claims.js';
import { LinkBench, linkBench } from './link-programs.js';
import { ALL_TEXTS, LAND_NUMBERS, NUM, keysOf } from './lands-terrain.js';

/** The nine programs of a World as its genesis lists them. claim: other numbers of a claim. */
export const seedsOf = (seed, { claim = {}, texts = ALL_TEXTS } = {}) => worldSeeds({ texts, seed, num: NUM, lands: { ...LAND_NUMBERS, ...claimNumbers(claim) } });
/** name: the chain's, from which its author's key comes; seeds: programs beside the World's; opts: linkBench's. */
export async function terrainBench(seed, { name = 'erafaber-terrain', people = 3, count = 1, claim = {}, seeds = [], texts = ALL_TEXTS, ...opts } = {}) {
  const B = await linkBench(ed25519, { name, people, count, seeds: [...seedsOf(seed, { claim, texts }), ...seeds], chain: 8, bench: LinkBench, ...opts });
  B.reader = new LandsReader(NUM, (k) => B.a.read(k), new Map()); return B;
}
/** The keys of the World's four programs on the first node, or on another. */
export const keysAt = (B, node = B.a, of = undefined) => keysOf(JSON.parse(node.snapshotText()).pairs, of);
export const plotAt = (B, i) => B.reader.read('chain.claims/of/' + B.pub(i));
