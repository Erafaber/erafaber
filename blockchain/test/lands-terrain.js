// What the tests of a World that makes itself share (blockchain/CONTRACT.md row 12c1): the World from a seed in the box, what chain.terrain says of its ground in the game's own coordinates, and the same places as a
// setup by orders. Plain data: nothing here reads the game (sim/) but through lands-war.js and situations.mjs.
import fs from 'node:fs';
import { sha256 } from '../src/sha256.js';
import { frameOf } from '../game/load.js';
import { Lands, TERRAIN, WILD, WORLD } from '../game/lands.js';
import { LAND_NUMBERS, WILD_NUMBERS } from '../game/lands-numbers.js';
import { NUM } from '../game/situations.mjs';
import { terrainText } from '../game/world-genesis.js';
import { claimNumbers, newcomer } from './lands-claims.js';
import { TEXTS } from './lands-war.js';

export { LAND_NUMBERS, NUM, TERRAIN, TEXTS, WILD, WILD_NUMBERS, WORLD };
/** chain.terrain as its file is. */
export const TEMPLATE = fs.readFileSync(new URL('../game/terrain.era', import.meta.url), 'utf8');
/** The i-th seed of a World. */
export const seedOf = (i) => sha256('a World of the tests ' + i);
/** All nine texts as worldSeeds takes them, and with chain.terrain made for a seed as `Lands` does. more: other numbers. */
export const ALL_TEXTS = Object.freeze({ ...TEXTS, terrain: TEMPLATE });
export const textsOf = (seed, more = {}, texts = ALL_TEXTS) => ({ ...texts, terrain: terrainText({ text: texts.terrain, seed, num: NUM, ...more }) });
/** A World that made itself, in the box. each(run, name, height): every run of a rule on the way; miss: Lands.miss. */
export function madeOf(seed, { more = {}, texts = ALL_TEXTS, each = null, miss = null } = {}) {
  const g = new Lands(textsOf(seed, more, texts)), call = g.call.bind(g); g.miss = miss;
  if (each) g.call = (name, entry, ...rest) => { const r = call(name, entry, ...rest); if (entry === 'main') each(r, name, g.height); return r; };
  g.begin(); delete g.call; return g;
}
/** A World that made itself, in which n participants claimed a land each and all have begun: what the random plays (lands-claims.js claiming, lands-absent.js absences) take in the place of worldOf. */
export function madeWorld(seed, n, { texts = TEXTS, claim = {}, num = (x) => x } = {}) {
  const g = madeOf(seedOf(seed), { more: { lands: { ...LAND_NUMBERS, ...claimNumbers(claim) }, num: num(NUM) }, texts: { terrain: TEMPLATE, ...texts } }), ok = (r) => { if (r.ending !== 0) throw new Error(`${r.text} (line ${r.line})`); return r; };
  const block = () => { if (g.height > 40 * n + 40) throw new Error('the lands do not begin'); g.block(); for (const p of g.owners.keys()) ok(g.turn(p)); };
  for (let i = 0; i < n; i++) { while (g.claim(newcomer(500 + i)).ending !== 0) block(); block(); }
  while (g.owners.size < n || [...g.owners.keys()].some((p) => !g.begun(p))) block();
  return { g };
}

/** What a reading of chain.terrain answers. */
export function says(g, entry, x) { const r = g.call(TERRAIN, entry, x, null); if (r.ending !== 0) throw new Error(`${entry} ${x}: ${r.text}`); return r.result; }
/** The strip of the wild or the crater (the last) in which a place of the World lies, by the game's own count (sim/world.js _wildStrips); -1: in none. */
export function stripOf(x, z, W = NUM.world) {
  const at = (v) => [Math.floor(v / W.step), v % W.step < W.wild], [a, wx] = at(x), [b, wz] = at(z);
  if (!wx && !wz) return b * W.grid + a === W.crater ? 2 * W.grid * (W.grid + 1) : -1;
  return wx && wz ? -1 : wx ? 2 * (a * W.grid + b) : 2 * (b * W.grid + a) + 1;
}
/** Every node of the wild and of the crater as chain.terrain gives them to their keepers: [{amount, id, kind, max, n, own, plot: its keeper's, strip, x, z}], places of the World, strip by strip. */
export function groundOf(g) {
  const out = [];
  for (let p = 0; p < NUM.world.plots; p++) { const f = frameOf(NUM, p); for (const [id, n, kind, x, z, amount, max, own] of says(g, 'nodes', p)) out.push({ amount, id, kind, max, n, own, plot: p, strip: stripOf(x + f.x, z + f.z), x: x + f.x, z: z + f.z }); }
  return out.sort((a, b) => a.strip - b.strip || a.plot - b.plot || a.n - b.n);
}
/** The same places as the input of a World by orders in which nobody holds a plot (situations.mjs setupOf). */
export function setupFrom(nodes, num = NUM) {
  const W = num.world, mid = W.wild + W.plot / 2, rad = new Map([...WILD_NUMBERS.strip.nodes, ...WILD_NUMBERS.crater.nodes].map((k) => [k[0], k[3]])), all = Array.from({ length: W.plots }, (_, p) => p);
  return {
    n: 1, num, nodes: nodes.filter((n) => rad.get(n.kind) > 0).map((n) => [n.x, n.z, rad.get(n.kind)]), owners: all.map(() => ''), plots: [], sp: all.map((p) => [frameOf(num, p).x + mid, frameOf(num, p).z + mid]), stock: all.map(() => ({})), tick: 0, units: [],
    rs: nodes.map((n) => [n.id, n.n, n.kind, n.x, n.z, n.amount, n.max, n.own ? n.plot : -1, 0]),
  };
}
/** The keys of some programs, name -> value, sorted. */
export const keysOf = (pairs, of = /^chain\.(claims|terrain|wild|world)\//) => new Map([...pairs].filter(([k]) => of.test(k)).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
/** The keys that are not the same in two, but those `not` names: []. */
export const unlike = (a, b, not = () => false) => [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k) && !not(k));
/** The World of these places, made by orders (lands.js worldSteps, wildSteps, claimSteps): at the same block as `like`, opened when it was. */
export function byOrders(nodes, like, { lands = {}, num = NUM, texts = TEXTS } = {}) {
  const g = new Lands(texts), r = g.setup(setupFrom(nodes, num), { lands, ticks: 10 }); if (r.ending !== 0) throw new Error(`${r.text} (line ${r.line})`);
  g.begunAt(like.height, like.read('chain.claims/open')); g.known(); return g;
}
