// The recorded situations of blockchain/game replayed for the study (Node only): the real game tick by tick (the
// reference: as it is recorded, through blockchain/game/situations.mjs) and the Era programs as the chain runs
// them (blockchain/game/load.js GameWorld), a tick a block or N ticks a block, with every state kept.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameWorld } from '../../../game/load.js';
import { situation, setupOf, eraOrder, NUM } from '../../../game/situations.mjs';
import { refusal } from '../../../test/tape.js';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const GAME = fs.readFileSync(path.join(here, '..', '..', '..', 'game', 'game.era'), 'utf8');
export const SHARE = 10000000; // the game test chain's share (chain-game.js GAME_FUEL), on which every block ends its ticks
export { NUM };
const D = NUM.scale.pos;

/** The game itself, tick by tick: {ticks, work, pos: Map(id -> [[x, z] | null a tick]), orders: [{tick, plot, units, order}]}. */
export function gameTicks(name) {
  const s = situation(name), { world } = s;
  const pos = new Map(), orders = [];
  for (let tick = 0; tick <= s.ticks; tick++) {
    if (tick > 0) world.tick(1);
    for (const u of world.units.values()) {
      if (!pos.has(u.id)) pos.set(u.id, new Array(s.ticks + 1).fill(null));
      pos.get(u.id)[tick] = [Math.round(u.x * D), Math.round(u.z * D)];
    }
    if (tick === s.ticks) break;
    for (const o of s.orders(world, tick)) {
      if (o.craft || o.equip) throw new Error('replay: only orders of units are replayed here');
      const owner = world.plots[o.plot].ownerId;
      let r;
      try { r = world.orderUnits(owner, o.units, o.order); } catch (e) { r = { error: refusal(e) }; }
      if (!r.error) orders.push({ tick, plot: o.plot, units: o.units, order: eraOrder(o.order) });
    }
  }
  return { ticks: s.ticks, work: !!s.work, pos, orders };
}

/**
 * The Era programs on the same situation, n ticks a block. onBlock(g, block, tick, before: Map(key -> text) of the
 * state before the block's orders and run) is called after every block. Returns {g, states: [Map(id -> unit) a block,
 * the first before any], setup}.
 */
export function eraBlocks(name, n, orders, ticks, onBlock = null) {
  const s = situation(name);
  const g = new GameWorld({ game: GAME, share: SHARE });
  const setup = setupOf(s.world, s.owners, n, SHARE, { work: !!s.work });
  const su = g.setup(setup);
  if (su.ending !== 0) throw new Error(`${name}: the setup ended ${su.ending} ${su.text}`);
  const byTick = new Map();
  for (const o of orders) {
    if (o.tick % n) throw new Error(`${name}: an order at tick ${o.tick} is not at a block of ${n} ticks`);
    if (!byTick.has(o.tick)) byTick.set(o.tick, []);
    byTick.get(o.tick).push(o);
  }
  const states = [g.units()];
  let fuel = 0;
  for (let tick = 0, b = 1; tick < ticks; tick += n, b++) {
    const before = onBlock ? new Map(g.state.pairs()) : null;
    for (const o of byTick.get(tick) || []) { const r = g.order(o.plot, o.units, o.order, setup.owners[o.plot]); if (r.ending !== 0) throw new Error(`${name}: an order was refused: ${r.text}`); }
    const r = g.tick(b);
    if (r.ending !== 0 || (r.result && r.result.ok !== undefined && r.result.ok !== n)) throw new Error(`${name}: block ${b} ended ${r.ending}, ${JSON.stringify(r.result && r.result.ok)} ticks`);
    fuel += r.fuel;
    states.push(g.units());
    if (onBlock) onBlock(g, b, tick + n, before, r);
  }
  return { g, states, setup, fuel };
}
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / D; // world units (a study's report, never a result of the chain)
export function stats(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p) => (s.length ? s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)] : 0);
  return { n: s.length, mean: s.reduce((a, b) => a + b, 0) / Math.max(1, s.length), median: q(0.5), p99: q(0.99), max: s.length ? s[s.length - 1] : 0 };
}
