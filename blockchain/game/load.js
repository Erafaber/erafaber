// The loader of the game's programs (blockchain/game/README.md): the Era sources as the chain takes them, and a
// world that runs them in the box exactly as the chain runs a rule at every block (rules.js blockStart: the same
// options, the store of the chain's state with its digest) and as it runs a land's call. Plain ES module, the same
// in Node and in a browser; it imports nothing from the game (sim/) and nothing of it is imported by blockchain/src.
//
//   const g = new GameWorld({game, move})         game: the text of game.era (its two programs: the tick, and the
//                                                 setup with a land's orders, programsOf); move: of move.era (optional)
//   g.setup(input)                                the setup entry (situations.mjs setupOf gives the input)
//   g.order(plot, units, order, caller)           a land's order: {ending, reason, text, fuel, result}
//   g.craft(plot, recipe, times, caller)          a land's craft
//   g.equip(plot, unit, weapon, caller)           a land's weapon given or put back
//   g.tick()                                      one run of the rule (game/cfg n ticks): {ending, fuel, ms, result, keys}
//   g.units()                                     every unit in the state, by id
//   g.digest()                                    the state digest (state-store.js), brought up to date
import { run, compile, ENDING, LIMITS_V2 } from '../src/box.js';
import { StateStore } from '../src/state-store.js';
import { RULES } from '../src/limits.js';
import { canon, parseCanon } from '../src/canon.js';

/** What the game's programs may read and write: game/ (move.era: move/ too, and reads game/). */
export const GAME_REACH = Object.freeze({ read: ['game/*'], write: ['game/*'] });
export const LAND_REACH = GAME_REACH;
export const MOVE_REACH = Object.freeze({ read: ['game/*', 'move/*'], write: ['move/*'] });
export const GAME_NAME = 'game';
export const LAND_NAME = 'land';
export const MOVE_NAME = 'move';
/** The chain's own keys (registry.js HIDDEN), hidden from every program. */
const HIDDEN = '~';
const SEED = 'chain';

/** The language versions of the programs: game.era calls the path search built into the box (Era version 3), reads
 * the fuel it has left and keeps the game's doubles as the box's decimals (Era version 4), and land.era is of the
 * same version; move.era is of version 2. */
export const GAME_ERA = 4;
export const LAND_ERA = 4;
export const MOVE_ERA = 2;
/** The programs as a genesis lists them (registry.js seed shape): {era, name, reach, source}. */
export const gameSeed = (source) => ({ era: GAME_ERA, name: GAME_NAME, reach: GAME_REACH, source });
export const landSeed = (source) => ({ era: LAND_ERA, name: LAND_NAME, reach: LAND_REACH, source });
export const moveSeed = (source) => ({ era: MOVE_ERA, name: MOVE_NAME, reach: MOVE_REACH, source });

/** game.era holds two programs, the tick (chain.game) and then a land's entries and the setup (chain.land), from the
 * line that begins with LAND_MARK: a source holds at most 65,536 characters, and the two together do not fit one. */
export const LAND_MARK = '// ==== chain.land';
export function programsOf(text) {
  const i = text.indexOf('\n' + LAND_MARK);
  if (i < 0) throw new Error('game.era: no line ' + LAND_MARK);
  return { game: text.slice(0, i + 1), land: text.slice(i + 1) };
}
const compiled = (text, era, what) => {
  const c = compile(text, era);
  if (!c.ok) throw new Error(`${what} is refused: ${c.reason} ${c.text} (line ${c.line})`);
  return c.program;
};

export class GameWorld {
  #state = new StateStore();
  #game; #land; #move; #table; #share;
  constructor({ game: text, land: landText, move = null, share = RULES.share } = {}) {
    // the text of game.era, both programs (or the tick alone and land apart)
    const { game, land } = landText === undefined ? programsOf(text) : { game: text, land: landText };
    this.#game = compiled(game, GAME_ERA, 'game.era');
    this.#land = compiled(land, LAND_ERA, 'land.era');
    if (move !== null) this.#move = compiled(move, MOVE_ERA, 'move.era');
    this.#table = {
      ['chain.' + GAME_NAME]: { source: game, reach: GAME_REACH, owner: SEED, era: GAME_ERA },
      ['chain.' + LAND_NAME]: { source: land, reach: LAND_REACH, owner: SEED, era: LAND_ERA },
    };
    if (move !== null) this.#table['chain.' + MOVE_NAME] = { source: move, reach: MOVE_REACH, owner: SEED, era: MOVE_ERA };
    this.#share = share;
  }
  get state() { return this.#state; }
  get size() { return this.#state.size; }
  /** A run of program p (entry, input value, who signs and calls), its writes applied when it ends ok. */
  #run(program, name, reach, entry, input, who, fuel) {
    const t0 = performance.now();
    const r = run(program, canon(input), {
      version: program.version, fuel, memory: LIMITS_V2.memory,
      store: { get: (k) => this.#state.get(k), scan: (p, a, n, b) => this.#state.scan(p, a, n, b) },
      reach, programs: this.#table, signer: who, caller: who, owner: SEED, name: 'chain.' + name, entry, hidden: HIDDEN,
    });
    const t1 = performance.now();
    if (r.ending === ENDING.ok) this.#state.apply(r.writes);
    const ms = t1 - t0, msApply = performance.now() - t1;
    return { ending: r.ending, reason: r.reason, text: r.text, line: r.line, fuel: r.fuel, memory: r.memory, ms, msApply, keys: r.writes ? r.writes.length : 0, chars: r.writes ? r.writes.reduce((n, [k, v]) => n + k.length + (v === null ? 0 : v.length), 0) : 0, result: r.result ? parseCanon(r.result) : null };
  }
  #landRun(entry, input, who) { return this.#run(this.#land, LAND_NAME, LAND_REACH, entry, input, who, LIMITS_V2.fuel); }
  setup(input, who = 'setup') { return this.#landRun('setup', input, who); }
  order(plot, units, order, who) { return this.#landRun('order', { order, plot, units }, who); }
  craft(plot, recipe, times, who) { return this.#landRun('craft', { plot, recipe, times }, who); }
  equip(plot, unit, weapon, who) { return this.#landRun('equip', { plot, unit, weapon }, who); }
  /** The rule at a block, as blockStart runs it: entry main, input {height}, signer and caller "chain", the rule's share of fuel. */
  tick(height = 1) { return this.#run(this.#game, GAME_NAME, GAME_REACH, 'main', { height }, SEED, this.#share); }
  /** The event form of movement (move.era): a land's order, the rule at a block, where a unit is. */
  moveOrder(input, who) { return this.#run(this.#move, MOVE_NAME, MOVE_REACH, 'order', input, who, LIMITS_V2.fuel); }
  moveSetup(input, who = 'setup') { return this.#run(this.#move, MOVE_NAME, MOVE_REACH, 'setup', input, who, LIMITS_V2.fuel); }
  moveTick(height) { return this.#run(this.#move, MOVE_NAME, MOVE_REACH, 'main', { height }, SEED, this.#share); }
  view(entry, input, which = 'game') {
    if (which === 'land') return this.#landRun(entry, input, 'viewer');
    return which === 'game' ? this.#run(this.#game, GAME_NAME, GAME_REACH, entry, input, 'viewer', LIMITS_V2.fuel) : this.#run(this.#move, MOVE_NAME, MOVE_REACH, entry, input, 'viewer', LIMITS_V2.fuel);
  }
  read(key) { const v = this.#state.get(key); return v === undefined || v === null ? null : parseCanon(v); }
  /** Every unit in the state: id -> unit (as game.era keeps it). */
  units() {
    const out = new Map();
    for (let p = 0; p < 25; p++) { const us = this.read('game/u/' + p); if (us) for (const u of us) out.set(u.id, u); }
    return out;
  }
  digest() { return this.#state.digest(); }
  /** Characters of the state's keys and values under a prefix (its size as the chain keeps it). */
  sizeOf(prefix = '') {
    let keys = 0, chars = 0;
    for (const [k, v] of this.#state.pairs()) if (k.startsWith(prefix)) { keys++; chars += k.length + v.length; }
    return { keys, chars };
  }
}

/** A unit's health or need as the game's double ([m, k], game.era): the number it stands for, exact. */
export const doubleOf = (d) => (d[0] === 0 ? 0 : d[0] * 2 ** -d[1]);
