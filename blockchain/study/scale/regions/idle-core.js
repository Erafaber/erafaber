// The idle region both ways (REPORT.md, "5"), the same in Node and in a browser's worker: the game's own tick
// (blockchain/game/game.era through load.js GameWorld, no order given: every unit's needs decay and are written back
// every tick) and the study's lazy.era (the needs kept as a value at a tick, computed when read or when a unit
// needs care), on the same settlers with the same needs. Nothing of the game is changed.
//
//   LazyWorld({game, lazy})   lazy.era in the chain's box, as load.js runs the game's rule; dnorm, dcmp and dsub are
//                             cut out of game.era's text, so the arithmetic is the game's own
//   idleCase(c)               c: {name, game, lazy, setup (a region's, its needs set high), n, ticks, share}
import { run, compile, ENDING, LIMITS_V2 } from '../../../src/box.js';
import { StateStore } from '../../../src/state-store.js';
import { canon, parseCanon } from '../../../src/canon.js';
import { GameWorld } from '../../../game/load.js';

const REACH = Object.freeze({ read: ['lz/*'], write: ['lz/*'] });
/** The game's doubles as game.era writes them: dnorm and dcmp, and dsub, cut out of its text. */
export function doublesOf(game) {
  const a = game.indexOf('// m * 2^t into'), b = game.indexOf('fn dmin('), c = game.indexOf('// max(0, a - b)'), d = game.indexOf('// ----', c);
  if (a < 0 || b < a || c < b || d < c) throw new Error('game.era no longer has dnorm, dcmp and dsub where the study cuts them');
  return game.slice(a, b) + game.slice(c, d);
}
export class LazyWorld {
  #state = new StateStore(); #program; #table; #share;
  constructor({ game, lazy, share = 500000 }) {
    const source = doublesOf(game) + lazy;
    const c = compile(source, 2);
    if (!c.ok) throw new Error(`lazy.era is refused: ${c.reason} ${c.text} (line ${c.line})`);
    this.#program = c.program;
    this.#table = { 'chain.lazy': { source, reach: REACH, owner: 'chain', era: 2 } };
    this.#share = share;
    this.sourceLength = source.length;
  }
  get state() { return this.#state; }
  #run(entry, input, who, fuel) {
    const t0 = performance.now();
    const r = run(this.#program, canon(input), {
      version: this.#program.version, fuel, memory: LIMITS_V2.memory,
      store: { get: (k) => this.#state.get(k), scan: (p, a, n, b) => this.#state.scan(p, a, n, b) },
      reach: REACH, programs: this.#table, signer: who, caller: who, owner: 'chain', name: 'chain.lazy', entry, hidden: '~',
    });
    const t1 = performance.now();
    if (r.ending === ENDING.ok) this.#state.apply(r.writes);
    return { ending: r.ending, reason: r.reason, text: r.text, line: r.line, fuel: r.fuel, ms: t1 - t0, msApply: performance.now() - t1, keys: r.writes ? r.writes.length : 0, chars: r.writes ? r.writes.reduce((n, [k, v]) => n + k.length + (v === null ? 0 : v.length), 0) : 0, result: r.result ? parseCanon(r.result) : null };
  }
  setup(input) { return this.#run('setup', input, 'setup', LIMITS_V2.fuel); }
  tick(height) { return this.#run('main', { height }, 'chain', this.#share); }
  view(entry, input) { return this.#run(entry, input, 'viewer', LIMITS_V2.fuel); }
  digest() { return this.#state.digest(); }
}
/** The input of lazy.era's setup from a game setup (situations.mjs setupOf with work: a unit's row holds its needs at 9). */
export function lazySetup(setup, n, cap = 1000000) {
  const lands = [];
  setup.owners.forEach((o, p) => { if (o) lands.push([p, setup.units.filter((u) => u[3] === p).map((u) => ({ id: u[0], nd: u[9] }))]); });
  const N = setup.num.need;
  return { cap, lands, n, num: { P: setup.num.dbl.p2, dec: N.dec.map((d) => d[0]), seek: N.seek }, t: setup.tick };
}
const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);
const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

export function idleCase(c) {
  const blocks = Math.ceil(c.ticks / c.n);
  // the game's tick, no order
  const g = new GameWorld({ game: c.game, share: c.share });
  const su = g.setup({ ...c.setup, n: c.n, share: c.share });
  if (su.ending !== 0) return { name: c.name, refused: su.text };
  g.digest();
  const real = [];
  for (let b = 1; b <= blocks; b++) {
    const r = g.tick(b);
    const t1 = performance.now();
    g.digest();
    real.push({ fuel: r.fuel, ms: r.ms + r.msApply + (performance.now() - t1), box: r.ms, chars: r.chars, done: r.result ? r.result.ok : 0, ending: r.ending });
  }
  // the lazy rule on the same settlers
  const z = new LazyWorld({ game: c.game, lazy: c.lazy });
  const zs = z.setup(lazySetup(c.setup, c.n));
  if (zs.ending !== 0) return { name: c.name, refused: 'lazy setup: ' + zs.text };
  z.digest();
  const lazy = [];
  for (let b = 1; b <= blocks; b++) {
    const r = z.tick(b);
    const t1 = performance.now();
    z.digest();
    lazy.push({ fuel: r.fuel, ms: r.ms + r.msApply + (performance.now() - t1), box: r.ms, chars: r.chars, asleep: !!(r.result && r.result.asleep), ending: r.ending });
  }
  const asleep = lazy.filter((x) => x.asleep), awake = lazy.filter((x) => !x.asleep);
  return {
    name: c.name, n: c.n, blocks, units: su.result.units,
    real: { fuel: med(real.map((x) => x.fuel)), fuelAll: sum(real, (x) => x.fuel), ms: med(real.map((x) => x.ms)), msAll: sum(real, (x) => x.ms), chars: med(real.map((x) => x.chars)), ok: real.every((x) => x.ending === 0 && x.done === c.n) },
    lazy: { asleep: asleep.length, awake: awake.length, fuelAsleep: med(asleep.map((x) => x.fuel)), fuelAwake: med(awake.map((x) => x.fuel)), fuelAll: sum(lazy, (x) => x.fuel), msAsleep: med(asleep.map((x) => x.ms)), msAwake: med(awake.map((x) => x.ms)), msAll: sum(lazy, (x) => x.ms), charsAll: sum(lazy, (x) => x.chars), ok: lazy.every((x) => x.ending === 0), setupFuel: zs.fuel, firstWake: zs.result.wake },
  };
}
