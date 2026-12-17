// node blockchain/study/scale/view/ground.mjs [--engines node,chromium,firefox] [--reps 5]
// Part 5 of REPORT.md: the ground as a program (ground.era, a stand-in of plausible cost): the fuel and the time of
// one run that answers a region's whole grid, in each engine, beside the same function in plain JavaScript on
// integers (the same values, checked), and of a point a run.
import { inEngines, arg, machine } from './engines.mjs';
import { median } from './core.js';
import { LIMITS_V3 } from '../../../src/box.js';

const reps = Number(arg('--reps', 5));
// a region of 36 units: the data's own 17 x 17; a mesh of 33 x 33; the walk grid's cells of 0.5 (73 x 73); 97 x 97
const grids = [[17, 22500], [33, 11250], [73, 5000], [97, 3750]];
const f2 = (x) => (x < 10 ? x.toFixed(2) : x < 100 ? x.toFixed(1) : Math.round(x).toLocaleString('en-US'));
const spread = (xs) => `${f2(median(xs))} (${f2(Math.min(...xs))} to ${f2(Math.max(...xs))})`;
console.log(`machine: ${machine()}; ${reps} repetitions, the median (least to most); a call's fuel limit is ${LIMITS_V3.fuel.toLocaleString('en-US')}`);
const all = await inEngines('ground', { grids, reps, points: 1000 });
let failed = false;
for (const [engine, r] of Object.entries(all)) {
  if (r.failed) { console.log(`\n${engine}: FAILED ${r.failed.split('\n')[0]}`); failed = true; continue; }
  console.log(`\n${engine}`);
  console.log('| grid of a region | points | fuel of the run | fuel a point | characters out | Era ms | microseconds a point | plain JavaScript ms | Era / JavaScript | the same values |');
  console.log('|---|---|---|---|---|---|---|---|---|---|');
  for (const x of r.rows) {
    const pts = x.n * x.n, ms = median(x.ms), nat = median(x.msNative);
    console.log(`| ${x.n} x ${x.n} (a point every ${x.step / 10000} units) | ${pts.toLocaleString('en-US')} | ${x.fuel.toLocaleString('en-US')} | ${Math.round(x.fuel / pts)} | ${x.out.toLocaleString('en-US')} | ${spread(x.ms)} | ${(ms * 1000 / pts).toFixed(2)} | ${spread(x.msNative)} | ${nat > 0 ? Math.round(ms / nat) : 'n/a (the clock counts whole ms)'} | ${x.same} |`);
  }
  console.log(`a point a run (at): ${r.point.n} runs ${spread(r.point.ms)} ms, ${Math.round(r.point.fuel)} fuel a point, ${(median(r.point.ms) * 1000 / r.point.n).toFixed(1)} microseconds a point`);
}
process.exitCode = failed ? 1 : 0;
