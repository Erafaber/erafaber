// node blockchain/study/scale/view/frame.mjs [--engines node,chromium,firefox] [--reps 5] [--quick]
// Part 1 of REPORT.md: the milliseconds to run the views of 100, 500, 2,000 and 10,000 items on today's box, in each
// engine, every frame and on change, against a frame of 16 ms; the floor of a run, the native twin, the cache.
import { inEngines, arg, machine } from './engines.mjs';
import { median } from './core.js';

const quick = process.argv.includes('--quick');
const sizes = quick ? [100, 500] : [100, 500, 2000, 10000];
const reps = Number(arg('--reps', quick ? 3 : 5));
const FRAME = 1000 / 60;
const f2 = (x) => (x < 10 ? x.toFixed(2) : x < 100 ? x.toFixed(1) : Math.round(x).toLocaleString('en-US'));
const spread = (xs) => `${f2(median(xs))} (${f2(Math.min(...xs))} to ${f2(Math.max(...xs))})`;
console.log(`machine: ${machine()}; ${reps} repetitions, the median (least to most)`);
const all = await inEngines('frame', { sizes, reps });
let failed = false;
for (const [engine, r] of Object.entries(all)) {
  if (r.failed) { console.log(`\n${engine}: FAILED ${r.failed.split('\n')[0]}`); failed = true; continue; }
  console.log(`\n${engine}  (the native twin gives the box's values: ${r.same})`);
  console.log(`| view | runs | fuel an item | characters in / out | records | ${sizes.map((n) => `${n.toLocaleString('en-US')} items, ms`).join(' | ')} | microseconds an item | items in a 16.7 ms frame | speed-up for 10,000 in half a frame |`);
  console.log(`|---|---|---|---|---|${sizes.map(() => '---').join('|')}|---|---|---|`);
  for (const [kind, entry, when] of [...new Set(r.rows.map((x) => x.kind + ' ' + x.entry))].map((k) => { const x = r.rows.find((y) => y.kind + ' ' + y.entry === k); return [x.kind, x.entry, x.when]; })) {
    const rows = r.rows.filter((x) => x.kind === kind && x.entry === entry);
    const big = rows[rows.length - 1], us = median(big.ms) * 1000 / big.n;
    console.log(`| ${kind}:${entry} | ${when} | ${Math.round(big.fuel)} | ${Math.round(big.in)} / ${Math.round(big.out)} | ${big.records.toFixed(1)} | ${rows.map((x) => spread(x.ms)).join(' | ')} | ${us.toFixed(1)} | ${Math.floor(FRAME * 1000 / us).toLocaleString('en-US')} | ${(10000 * us / 1000 / (FRAME / 2)).toFixed(1)} |`);
  }
  const N = r.native.n;
  console.log(`settler:view written in plain JavaScript, ${N.toLocaleString('en-US')} items: ${spread(r.native.msText)} ms with the state's canonical text in and the scene's out (blockchain/src/canon.js); ${spread(r.native.msJson)} ms with the engine's own JSON.parse and JSON.stringify; ${spread(r.native.msValue)} ms on values`);
  console.log(`settler:many, 100 units a run, ${N.toLocaleString('en-US')} items: ${spread(r.batch.ms)} ms, ${Math.round(r.batch.fuel)} fuel an item`);
  console.log(`playing the scenes made on change (the screen moves the parts that carry an animation, in plain JavaScript): ${r.play.n.toLocaleString('en-US')} settlers, ${r.play.parts.toLocaleString('en-US')} parts: ${spread(r.play.ms)} ms a frame`);
  console.log(`the cache: ${r.cache.n.toLocaleString('en-US')} items looked up by id and their state's text compared: ${spread(r.cache.ms)} ms`);
}
process.exitCode = failed ? 1 : 0;
