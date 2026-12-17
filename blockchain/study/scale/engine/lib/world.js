// blockchain/game/load.js GameWorld and measure-core.js's working plan, with the box as a parameter (an engine of
// engines.js): the game's rule run as the chain runs it at every block (entry main, input {height}, signer and caller
// "chain", the rule's share, the chain's state store with its digest), the lands' orders and crafts between blocks.
// The same file in Node and in a browser's worker. Nothing here is the game's: the setup comes as data.
import { ENDING, LIMITS_V2 } from '../../../../src/box.js';
import { StateStore } from '../../../../src/state-store.js';
import { canon, parseCanon } from '../../../../src/canon.js';
import { programsOf, GAME_REACH, LAND_REACH, GAME_NAME, LAND_NAME, GAME_ERA, LAND_ERA } from '../../../../game/load.js';

const HIDDEN = '~', SEED = 'chain';
const now = () => performance.now();

export class World {
  constructor(box, { game: text, land: landText, share, era = GAME_ERA }) {
    const { game, land } = landText === undefined ? programsOf(text) : { game: text, land: landText };
    this.box = box; this.state = new StateStore(); this.share = share;
    const c = (t, e, what) => { const r = box.compile(t, e); if (!r.ok) throw new Error(`${what} is refused: ${r.reason} ${r.text} (line ${r.line})`); return r.program; };
    this.game = c(game, era, 'the tick'); this.land = c(land, LAND_ERA, 'the land');
    this.table = { ['chain.' + GAME_NAME]: { source: game, reach: GAME_REACH, owner: SEED, era }, ['chain.' + LAND_NAME]: { source: land, reach: LAND_REACH, owner: SEED, era: LAND_ERA } };
  }
  run(program, name, reach, entry, input, who, fuel) {
    const t0 = now();
    const r = this.box.run(program, canon(input), {
      version: program.version, fuel, memory: LIMITS_V2.memory,
      store: { get: (k) => this.state.get(k), scan: (p, a, n, b) => this.state.scan(p, a, n, b) },
      reach, programs: this.table, signer: who, caller: who, owner: SEED, name: 'chain.' + name, entry, hidden: HIDDEN,
    });
    const ms = now() - t0;
    if (r.ending === ENDING.ok) this.state.apply(r.writes);
    return { ending: r.ending, reason: r.reason, text: r.text, fuel: r.fuel, memory: r.memory, ms, digest: r.digest, result: r.result ? parseCanon(r.result) : null };
  }
  setup(input) { return this.run(this.land, LAND_NAME, LAND_REACH, 'setup', input, 'setup', LIMITS_V2.fuel); }
  order(plot, units, order, who) { return this.run(this.land, LAND_NAME, LAND_REACH, 'order', { order, plot, units }, who, LIMITS_V2.fuel); }
  craft(plot, recipe, times, who) { return this.run(this.land, LAND_NAME, LAND_REACH, 'craft', { plot, recipe, times }, who, LIMITS_V2.fuel); }
  tick(height) { return this.run(this.game, GAME_NAME, GAME_REACH, 'main', { height }, SEED, this.share); }
  view(entry, input) { return this.run(this.game, GAME_NAME, GAME_REACH, entry, input, 'viewer', LIMITS_V2.fuel); }
  read(key) { const v = this.state.get(key); return v === undefined || v === null ? null : parseCanon(v); }
  digest() { return this.state.digest(); }
}

/** measure-core.js workIdle: each land sends its idle settlers to gather and crafts stone tools every 50 ticks. */
function workIdle(g, setup, block, tick, out) {
  const kinds = ['tree', 'rock', 'bush', 'reeds'];
  const lands = setup.owners.map((o, p) => (o ? p : -1)).filter((p) => p >= 0);
  for (const p of lands) {
    const nodes = (setup.rs || []).filter((r) => r[7] === p && kinds.includes(r[2]));
    const idle = (g.read('game/u/' + p) || []).filter((u) => u.o.t === 'idle' && u.k === 'settler' && u.hp[0] > 0);
    idle.forEach((u, i) => {
      if (!nodes.length) return;
      const r = g.order(p, [u.id], { type: 'gather', nodeId: nodes[(i * 5 + block) % nodes.length][0] }, setup.owners[p]);
      out.count++; out.fuel += r.fuel; out.ms += r.ms; out.digests += r.digest;
    });
    if (tick % 50 === 0) { const r = g.craft(p, 'stone_tools', 1, setup.owners[p]); out.count++; out.fuel += r.fuel; out.ms += r.ms; out.digests += r.digest; }
  }
}

/**
 * A working case (MEASURE.md w(a), w(b)): {box, game, setup, n ticks a block, ticks, share, plan: 'working' | 'idle'}.
 * Returns {runs: [{fuel, ms, ending, done}], orders, trace}: trace is one text of every run's digest and the state
 * digest after every block, the same for two engines exactly when every ending, result, fuel and write is the same.
 */
export function workCase({ box, game, land, setup, n, ticks, share, plan = 'working', era, cfg = null, keep = null }) {
  const g = new World(box, { game, land, share, era });
  const su = g.setup({ ...setup, n, share });
  if (su.ending !== 0) throw new Error('the setup ended ' + su.ending + ' ' + su.text);
  if (cfg !== null) g.state.apply([['game/cfg', canon({ ...parseCanon(g.state.get('game/cfg')), ...cfg })]]);
  g.digest();
  const runs = [], orders = { count: 0, fuel: 0, ms: 0, digests: '' };
  let tick = 0, trace = '';
  for (let b = 1; b <= Math.ceil(ticks / n); b++) {
    if (plan === 'working') workIdle(g, setup, b, tick, orders);
    const r = g.tick(b);
    const t1 = now();
    const d = g.digest();
    trace += r.digest + d + '\n';
    runs.push({ ending: r.ending, fuel: r.fuel, ms: r.ms, msDigest: now() - t1, memory: r.memory, done: r.result && r.result.ok !== undefined ? r.result.ok : -1 });
    if (keep !== null) keep(g, b, r);
    tick += n;
  }
  return { runs, orders: { count: orders.count, fuel: orders.fuel, ms: orders.ms }, trace: orders.digests + trace, units: su.result.units };
}
export const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
