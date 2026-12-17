// node blockchain/study/scale/engine/split.mjs [--lands 10] [--n 10] [--engines today,js]
// The parts of the rule's time on w(a) / w(b), per engine: instructions, the World (store, paths, text), the walls.
import { GAME, workSetup } from './setups.mjs';
import { execute as today } from '../../../src/machine.js';
import { makeExecute } from './lib/jsgen.js';
import { timedBox, clock, reset } from './lib/split.js';
import { workCase } from './lib/world.js';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const per = +arg('--lands', 10), n = +arg('--n', 10);
const ex = { today, js: makeExecute() };
for (const name of arg('--engines', 'today,js').split(',')) {
  const box = timedBox(ex[name]);
  workCase({ box, game: GAME, setup: workSetup(per), n, ticks: 100, share: 10000000 }); // warm
  let best = null;
  for (let i = 0; i < 3; i++) {
    const setup = workSetup(per);
    let rule = null;
    const g = workCase({ box, game: GAME, setup, n, ticks: 200, share: 10000000, keep: () => {} });
    // the rule's runs only: run the case again with the clock reset around each tick is not possible from here, so
    // the lands' orders are in the clock too; their share is printed
    const ms = g.runs.reduce((a, x) => a + x.ms, 0), fuel = g.runs.reduce((a, x) => a + x.fuel, 0);
    rule = { ms, fuel, orders: g.orders.ms, execute: clock.execute, world: clock.world, calls: clock.calls, by: { ...clock.by } };
    reset();
    if (best === null || rule.ms < best.ms) best = rule;
  }
  const all = best.ms + best.orders, instr = best.execute - best.world, walls = all - best.execute;
  console.log(`w ${per} a land, ${n} tick(s) a block, ${name}: rule ${best.ms.toFixed(0)} ms + lands' orders ${best.orders.toFixed(0)} ms; of both: instructions ${instr.toFixed(0)} ms (${(100 * instr / all).toFixed(0)} %), World ${best.world.toFixed(0)} ms (${(100 * best.world / all).toFixed(0)} %, ${best.calls} calls), walls and digest ${walls.toFixed(0)} ms (${(100 * walls / all).toFixed(0)} %)`);
  console.log('   World by method (ms): ' + Object.entries(best.by).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + v.toFixed(0)).join(', '));
}
