// node blockchain/study/scale/regions/6-cost.mjs [--engines node,chromium,firefox] [--per 10] [--reps 3] [--out FILE]
// The measurement that decides (REPORT.md, "6"): ONE region of 1, 4 and 9 lands (and the whole test World, 24) of
// `per` settlers a land, all working (the working plan of blockchain/game/measure-core.js on its world w(b), cut down
// to the region's lands), at 10 ticks a block for 200 ticks: the fuel a block, the share the region needs (the
// smallest on which every block ends its 10 ticks: Node, the same in every engine), the milliseconds of a block as its
// producer runs it and as a juror that starts from the state handed to it re-executes it, in each engine.
import fs from 'node:fs';
import path from 'node:path';
import { regionCase, holds } from './core.js';
import { here, GAME, regionSetup, median, worst, f0, f2, arg, machine, inBrowsers } from './lib.mjs';

const engines = arg('--engines', 'node,chromium,firefox').split(',');
const per = Number(arg('--per', '10')), reps = Number(arg('--reps', '3'));
const sizes = arg('--lands', '1,4,9,24').split(',').map(Number);
const N = 10, TICKS = 200;

// the share each region needs, in steps of about 2 % (Node)
const needFile = path.join(here, 'results', `need-${per}.json`);
const need = fs.existsSync(needFile) && !process.argv.includes('--search') ? JSON.parse(fs.readFileSync(needFile, 'utf8')) : {};
for (const lands of sizes) {
  if (need[lands]) { console.log(`region of ${lands} lands of ${per}: share needed ${f0(need[lands].share)}, worst fuel a block ${f0(need[lands].spent)} (kept in results/need-${per}.json; --search finds it again, about 2 minutes)`); continue; }
  const setup = regionSetup(per, lands);
  const big = regionCase({ name: 'x', game: GAME, setup, n: N, ticks: TICKS, plan: 'working', share: 10000000 });
  const spent = worst(big.runs.map((r) => r.fuel));
  const step = Math.max(10000, Math.round(spent / 50 / 10000) * 10000);
  let share = null;
  if (holds(big)) for (let s = Math.ceil(spent / step) * step; s <= 10000000; s += step) { if (holds(regionCase({ name: 'x', game: GAME, setup, n: N, ticks: TICKS, plan: 'working', share: s }))) { share = s; break; } }
  need[lands] = { spent, share, step, floorText: null, big: holds(big) };
  console.log(`region of ${lands} lands of ${per}: worst fuel a block on 10,000,000: ${f0(spent)}; share needed ${share === null ? 'more than 10,000,000' : f0(share)} (steps of ${f0(step)})`);
}
fs.writeFileSync(needFile, JSON.stringify(need, null, 1));
const cases = [];
for (const lands of sizes) for (let i = 0; i < reps; i++) cases.push({ name: `${lands}`, setup: regionSetup(per, lands), n: N, ticks: TICKS, plan: 'working', share: need[lands].share || 10000000, sample: 5 });

function table(engine, rs) {
  console.log(`\n${engine}`);
  console.log('| lands | units | share | fuel a block, median / worst | counted, worst | producer ms a block, median / worst (median of runs; spread of the medians) | ns a unit of fuel | juror from nothing: load + check the state, run, digest (ms, medians) | juror = producer? | state: keys / characters | written a block: keys / characters (median) |');
  console.log('|---|---|---|---|---|---|---|---|---|---|---|');
  const out = {};
  for (const lands of sizes) {
    const mine = rs.filter((r) => r.name === String(lands));
    if (!mine.length || mine[0].refused) { console.log(`| ${lands} | refused: ${mine[0] && mine[0].refused} |`); continue; }
    const tot = (r) => r.ms + r.msApply + r.msDigest + r.orders.ms;
    const meds = mine.map((m) => median(m.runs.map(tot))), worsts = mine.map((m) => worst(m.runs.map(tot)));
    const ns = mine.map((m) => m.runs.reduce((a, r) => a + r.ms, 0) * 1e6 / m.runs.reduce((a, r) => a + r.fuel, 0));
    const a = mine[0];
    const j = mine.flatMap((m) => m.jury);
    const row = {
      lands, units: a.units, share: a.share, fuelMedian: median(a.runs.map((r) => r.fuel)), fuelWorst: worst(a.runs.map((r) => r.fuel)), counted: worst(a.runs.map((r) => r.counted)),
      orderFuel: a.runs.reduce((s, r) => s + r.orders.fuel, 0) / a.runs.length, orderChars: a.runs.reduce((s, r) => s + r.orders.chars, 0) / a.runs.length,
      ms: median(meds), msLo: Math.min(...meds), msHi: Math.max(...meds), msWorst: median(worsts), ns: median(ns), nsLo: Math.min(...ns), nsHi: Math.max(...ns),
      jLoad: median(j.map((x) => x.msLoad + x.msPreDigest)), jRun: median(j.map((x) => x.msRun)), jDigest: median(j.map((x) => x.msDigest)),
      jSame: j.every((x) => x.same && x.samePre && x.sameFuel), jCount: j.length, keys: a.state.keys, chars: a.state.chars,
      wKeys: median(a.runs.map((r) => r.keys)), wChars: median(a.runs.map((r) => r.chars)), fam: a.fam, done: holds(a),
    };
    out[lands] = row;
    console.log(`| ${lands} | ${row.units} | ${f0(row.share)} | ${f0(row.fuelMedian)} / ${f0(row.fuelWorst)} | ${f0(row.counted)} | ${f2(row.ms)} / ${f2(row.msWorst)} (${f2(row.msLo)} to ${f2(row.msHi)}) | ${row.ns.toFixed(1)} (${row.nsLo.toFixed(1)} to ${row.nsHi.toFixed(1)}) | ${f2(row.jLoad)} + ${f2(row.jRun)} + ${f2(row.jDigest)} | ${row.jSame ? `yes, ${row.jCount} blocks` : 'NO'} | ${f0(row.keys)} / ${f0(row.chars)} | ${f0(row.wKeys)} / ${f0(row.wChars)} |`);
  }
  return out;
}
const report = { machine: machine(), per, need, engines: {} };
console.log(machine());
if (engines.includes('node')) report.engines['node ' + process.version] = table('node ' + process.version, cases.map((c) => regionCase({ ...c, game: GAME })));
const br = await inBrowsers(engines.filter((e) => e !== 'node'), { cases });
for (const [e, r] of Object.entries(br)) { if (r.failed) { console.log(`${e}: FAILED ${r.failed}`); continue; } report.engines[e] = table(e, r.cases); }

// the regions a node holds within the price test's margin: a block a second, the share filled with the worst work
// the price test allows (PRICE_FACTOR times the ordinary time of a unit, measured here on the region of 9)
const { PRICE_FACTOR } = await import('../../../src/prices.js');
console.log(`\nwithin the margin (a block of 10 ticks a second; the share at ${PRICE_FACTOR} times the measured time of a unit of fuel):`);
console.log('| engine | ns a unit (region of 9) | fuel a second within the margin | regions of 1 / 4 / 9 lands a node runs or checks | by the time measured (2 x median ms): regions of 1 / 4 / 9 |');
console.log('|---|---|---|---|---|');
for (const [e, t] of Object.entries(report.engines)) {
  const ref = t[9] || t[sizes[sizes.length - 1]];
  const budget = 1e9 / (ref.ns * PRICE_FACTOR);
  const by = (l) => (t[l] ? Math.floor(budget / t[l].share) : '-');
  const byMs = (l) => (t[l] ? Math.floor(1000 / (2 * t[l].ms)) : '-');
  t.margin = { budget, regions: { 1: by(1), 4: by(4), 9: by(9) }, byMs: { 1: byMs(1), 4: byMs(4), 9: byMs(9) } };
  console.log(`| ${e} | ${ref.ns.toFixed(1)} | ${f0(budget)} | ${by(1)} / ${by(4)} / ${by(9)} | ${byMs(1)} / ${byMs(4)} / ${byMs(9)} |`);
}
const out = arg('--out', null);
if (out) fs.writeFileSync(out, JSON.stringify(report, null, 1));
