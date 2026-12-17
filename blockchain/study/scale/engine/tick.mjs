// node blockchain/study/scale/engine/tick.mjs [--engines today,js,...] [--lands 3,10] [--n 1,10] [--reps 3] [--ticks 200]
// The game's tick (game.era, the working cases w(a) and w(b) of blockchain/game/MEASURE.md) on each engine, in Node:
// the fuel of every block and the state after it must be the same as today's machine gives (the trace), then the
// time of a unit of fuel: the median of the repetitions, with the smallest and the largest.
import crypto from 'node:crypto';
import { GAME, workSetup } from './setups.mjs';
import { engines, tuned } from './lib/engines.js';
import { workCase, median } from './lib/world.js';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const names = arg('--engines', 'today,js').split(','), lands = arg('--lands', '3,10').split(',').map(Number), ns = arg('--n', '1,10').split(',').map(Number);
const reps = +arg('--reps', 3), ticks = +arg('--ticks', 200);
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex').slice(0, 16);
for (const per of lands) {
  const setup = workSetup(per);
  for (const n of ns) {
    let first = null;
    for (const name of names) {
      const box = name.includes(':') ? tuned(name) : engines[name]();
      const ns_ = [], med = [];
      let r;
      for (let i = 0; i < reps; i++) {
        r = workCase({ box, game: GAME, setup, n, ticks, share: 10000000 });
        const fuel = r.runs.reduce((a, x) => a + x.fuel, 0), ms = r.runs.reduce((a, x) => a + x.ms, 0);
        ns_.push(ms * 1e6 / fuel); med.push(median(r.runs.map((x) => x.ms)));
      }
      const t = sha(r.trace);
      if (first === null) first = t;
      const s = [...ns_].sort((a, b) => a - b);
      console.log(`w ${per} a land, ${n} tick(s) a block, ${name}: fuel a block (median) ${median(r.runs.map((x) => x.fuel))}, ms a block ${median(med).toFixed(2)}, ns a unit ${median(ns_).toFixed(2)} (${s[0].toFixed(2)} .. ${s[s.length - 1].toFixed(2)}), trace ${t} ${t === first ? 'same' : 'DIFFERS'}`);
    }
  }
}
