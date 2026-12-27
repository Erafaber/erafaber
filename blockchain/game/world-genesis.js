// How a World begins by itself (blockchain/game/README.md, "A World makes itself"): the nine programs as a genesis lists them, with chain.terrain made from its file, the World's seed and the game's numbers.
// Plain ES module, the same in Node and in a browser: it reads no file and imports nothing of the game (sim/); who calls it gives the texts and numbers.json.
//
//   worldSeeds({texts, seed, num})             the nine programs for makeGenesis(name, author, [faberSeed(8), ...worldSeeds(...)], {chain: 8, charter}). texts: {build, claims, land, market, plans, terrain,
//                                              wild, works, world}, the .era files as they are; seed: 64 hexadecimal digits in small letters; num: numbers.json
//   worldGenesis({texts, seed, num, t0, founder, charter})   the genesis of a World on chain version 9, whose lands write its blocks by turns (src/keepers.js): $FABER, the charter and those nine
//                                              programs. t0: milliseconds since 1970, the moment its seconds are counted from; founder: a public key, who writes while nobody holds a land;
//                                              charter: blockchain/CHARTER.md. The same arguments give the same genesis, to the character
//   terrainText({text, seed, num, lands, wild, ticks})   the source of chain.terrain: the same for the same seed and numbers, whatever the order of their fields
import { seed as seedOf } from '../src/registry.js';
import { makeGenesis } from '../src/chain.js';
import { faberSeed } from '../src/faber.js';
import { sortStrings } from '../src/canon.js';
import { LAND_NUMBERS, WILD_NUMBERS } from './lands-numbers.js';
import * as L from './lands.js';

/** The ticks of a block: ten a second, a block a second. */
export const TICKS = 10;
/** The blocks of a day, one a second: what the chain counts its votes, reviews and absences by. */
export const DAY = 86400;
/** The beginning of the keys that name who holds a land: chain.claims writes one for each (claims.era), and the chain reads them to know who writes its blocks. */
export const KEEPERS_AT = L.CLAIMS + '/of/';

/** A value as the language writes it: fields in order, a string's `"`, `\` and end of line escaped and every other character as it is (Era has no other escape). */
export function literal(v) {
  if (typeof v === 'string') return '"' + v.replace(/["\\]/g, (c) => '\\' + c).replace(/\n/g, '\\n') + '"';
  if (typeof v === 'boolean' || (typeof v === 'number' && Number.isSafeInteger(v))) return String(v);
  if (Array.isArray(v)) return '[' + v.map(literal).join(', ') + ']';
  if (v === null || typeof v !== 'object') throw new Error('a World\'s numbers are integers, texts, lists and records: ' + v);
  return '{' + sortStrings(Object.keys(v)).map((k) => (/^[a-z]\w*$/i.test(k) && !WORDS.has(k) ? k : literal(k)) + ': ' + literal(v[k])).join(', ') + '}';
}
/** The words of the language, which a field's name may be only in quotes. */
const WORDS = new Set(['and', 'break', 'continue', 'else', 'entry', 'false', 'fn', 'for', 'if', 'in', 'let', 'not', 'null', 'or', 'range', 'return', 'true', 'view', 'while']);

export function terrainText({ text, seed, num, lands = LAND_NUMBERS, wild = WILD_NUMBERS, ticks = TICKS }) {
  if (typeof seed !== 'string' || !/^[0-9a-f]{64}$/.test(seed)) throw new Error('a World\'s seed is 64 hexadecimal digits in small letters');
  if (!Number.isSafeInteger(ticks) || ticks < 1) throw new Error('a turn has at least a tick');
  const values = { lands, num, seed: Array.from({ length: 8 }, (_, i) => parseInt(seed.slice(8 * i, 8 * i + 8), 16)), ticks, wild: { ...wild, world: num.world } };
  const parts = text.split(/@([a-z]+)@/), named = parts.filter((_, i) => i % 2 === 1);
  if (named.slice().sort().join() !== Object.keys(values).join()) throw new Error('terrain.era has a place for each of ' + Object.keys(values).join(', ') + ', once: ' + named.join(', '));
  return parts.map((p, i) => (i % 2 === 1 ? literal(values[p]) : p)).join('');
}

/** The World's programs as makeGenesis takes them, in the order of their names. */
export function worldSeeds({ texts, seed, num, lands, wild, ticks }) {
  const made = { ...texts, terrain: terrainText({ text: texts.terrain, seed, num, lands, wild, ticks }) };
  return Object.entries(PROGRAMS).map(([name, [reach, more]]) => seedOf(name, made[name], reach, L.ERA, more));
}
/** The genesis of a World. name, day, lands and wild: others than the game's, for tests. */
export function worldGenesis({ texts, seed, num, t0, founder, charter, name = 'erafaber', day = DAY, lands, wild }) {
  return makeGenesis(name, founder, [faberSeed(9), ...worldSeeds({ texts, seed, num, lands, wild })], { chain: 9, charter, day, keepers: KEEPERS_AT, t0 });
}
/** What each declares beside its text. `every`: the chain runs it at the start of every block; until its part of the World is made that is what makes it. */
const PROGRAMS = Object.freeze({
  [L.BUILD_NAME]: [L.BUILD_REACH, {}], [L.CLAIMS_NAME]: [L.CLAIMS_REACH, { every: true, inbox: L.CLAIMS_INBOX }], [L.LANDS_NAME]: [L.LAND_REACH, { copies: true, inbox: L.LAND_INBOX }], [L.MARKET_NAME]: [L.MARKET_REACH, { inbox: L.MARKET_INBOX }],
  [L.PLANS_NAME]: [L.PLANS_REACH, { copies: true, inbox: L.PLANS_INBOX }], [L.TERRAIN_NAME]: [L.TERRAIN_REACH, {}], [L.WILD_NAME]: [L.WILD_REACH, { every: true, inbox: L.WILD_INBOX }], [L.WORKS_NAME]: [L.WORKS_REACH, {}], [L.WORLD_NAME]: [L.WORLD_REACH, { every: true }],
});
