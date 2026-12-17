// The loader of the game's programs (blockchain/game/README.md): the Era sources as the chain takes them, and a
// world that runs them in the box exactly as the chain runs a rule at every block (rules.js blockStart: the same
// options, the store of the chain's state with its digest) and as it runs a land's call. Plain ES module, the same
// in Node and in a browser; it imports nothing from the game (sim/) and nothing of it is imported by blockchain/src.
//
//   const g = new GameWorld({game, move})         game: the text of game.era; move: of move.era (optional)
//   g.setup(input)                                the setup entry (situations.mjs setupOf gives the input)
//   g.order(plot, units, order, caller)           a land's order: {ending, reason, text, fuel, result}
//   g.tick()                                      one run of the rule (game/cfg n ticks): {ending, fuel, ms, result, keys}
//   g.units()                                     every unit in the state, by id
//   g.digest()                                    the state digest (state-store.js), brought up to date
import { run, compile, ENDING, LIMITS_V2 } from '../src/box.js';
import { StateStore } from '../src/state-store.js';
import { RULES } from '../src/limits.js';
import { canon, parseCanon } from '../src/canon.js';

/** What the game's programs may read and write: game/ (move.era: move/ too, and reads game/). */
export const GAME_REACH = Object.freeze({ read: ['game/*'], write: ['game/*'] });
export const MOVE_REACH = Object.freeze({ read: ['game/*', 'move/*'], write: ['move/*'] });
export const GAME_NAME = 'game';
export const MOVE_NAME = 'move';
/** The chain's own keys (registry.js HIDDEN), hidden from every program. */
const HIDDEN = '~';
const SEED = 'chain';

/** The language versions of the programs: game.era calls the path search built into the box (Era version 3); move.era is of version 2. */
export const GAME_ERA = 3;
export const MOVE_ERA = 2;
/** The programs as a genesis lists them (registry.js seed shape): {era, name, reach, source}. */
export const gameSeed = (source) => ({ era: GAME_ERA, name: GAME_NAME, reach: GAME_REACH, source });
export const moveSeed = (source) => ({ era: MOVE_ERA, name: MOVE_NAME, reach: MOVE_REACH, source });

export class GameWorld {
  #state = new StateStore();
  #game; #move; #table; #share;
  constructor({ game, move = null, share = RULES.share } = {}) {
    const c = compile(game, GAME_ERA);
    if (!c.ok) throw new Error(`game.era is refused: ${c.reason} ${c.text} (line ${c.line})`);
    this.#game = c.program;
    if (move !== null) {
      const m = compile(move, MOVE_ERA);
      if (!m.ok) throw new Error(`move.era is refused: ${m.reason} ${m.text} (line ${m.line})`);
      this.#move = m.program;
    }
    this.#table = { ['chain.' + GAME_NAME]: { source: game, reach: GAME_REACH, owner: SEED, era: GAME_ERA } };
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
  setup(input, who = 'setup') { return this.#run(this.#game, GAME_NAME, GAME_REACH, 'setup', input, who, LIMITS_V2.fuel); }
  order(plot, units, order, who) { return this.#run(this.#game, GAME_NAME, GAME_REACH, 'order', { order, plot, units }, who, LIMITS_V2.fuel); }
  /** The rule at a block, as blockStart runs it: entry main, input {height}, signer and caller "chain", the rule's share of fuel. */
  tick(height = 1) { return this.#run(this.#game, GAME_NAME, GAME_REACH, 'main', { height }, SEED, this.#share); }
  /** The event form of movement (move.era): a land's order, the rule at a block, where a unit is. */
  moveOrder(input, who) { return this.#run(this.#move, MOVE_NAME, MOVE_REACH, 'order', input, who, LIMITS_V2.fuel); }
  moveSetup(input, who = 'setup') { return this.#run(this.#move, MOVE_NAME, MOVE_REACH, 'setup', input, who, LIMITS_V2.fuel); }
  moveTick(height) { return this.#run(this.#move, MOVE_NAME, MOVE_REACH, 'main', { height }, SEED, this.#share); }
  view(entry, input, which = 'game') {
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
