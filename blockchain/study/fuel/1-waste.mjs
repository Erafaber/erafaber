// node blockchain/study/fuel/1-waste.mjs [--engines node,chromium] [--reps 3] [--blocks 20] [--out FILE]
// Section 2 of REPORT.md: where today's use of the limit leaves room unused. The game's working cases by region
// (lib/game-cases.mjs), each on the share MEASURE.md found it needs: for every run of a group's tick the fuel
// reserved (its share), the fuel it counted as needed (spent and what it kept back), the fuel spent and the time; the
// same a block (a second). Then, Node only, the fuel and time of each kind of work a run does (variant count).
// Timings: the median over the blocks of the median of --reps repetitions; the spread between repetitions is printed.
// One engine at a time; fuel is the same in both. About 2 minutes (--reps 1: under one).
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { CHAIN } from './lib/make-box.mjs';
import { ensure } from './lib/variants.mjs';
import { urlOf } from './lib/make-box.mjs';
import { cases, GAME, spread, f0, f1, f2 } from './lib/game-cases.mjs';
import { runCase } from './lib/game-run.js';
import { ordinary, boxOf } from './lib/bench.js';
import { samples } from './lib/samples.mjs';
import { withChromium, machine, arg } from './lib/browser.mjs';
import { before } from './lib/before.mjs';

const engines = arg('--engines', 'node,chromium').split(','), reps = Number(arg('--reps', 3)), blocks = Number(arg('--blocks', 20)), outFile = arg('--out', null);
const cs = cases({ blocks });
// one land alone is 10 short runs a block: the host's code is still warming for its first blocks (23.8 ns a unit over
// blocks 1 to 20, 16 to 18 from block 21 on, t7 of the study's notes), so it runs 3 times the blocks and its times are
// taken from block 21 on; its fuel from block 2 on, as MEASURE.md does
cs.one.blocks = Math.max(blocks, 60);
const WARM = { one: 20, wb: 1, gr: 0 };
const KEYS = ['one', 'wb', 'gr'];
const S = samples();
const report = { engines: {} };

/** One engine's rows for a case, from `reps` repetitions: fuel is taken from the first, times are medians. */
function rowsOf(c, runs) {
  const first = runs[0], skip = c.n === 1 ? 0 : 1; // the first block of 10 ticks orders every settler: left out, as in MEASURE.md
  const bl = first.blocks.slice(skip);
  const all = bl.flatMap((b) => b.runs);
  const warm = WARM[c.key];
  const msRun = (rep) => rep.blocks.slice(warm).map((b) => b.runs.reduce((n, x) => n + x.ms + x.msApply, 0));
  const msWall = (rep) => rep.blocks.slice(warm).map((b) => b.ms);
  const wb = first.blocks.slice(warm);
  const warmFuel = spread(wb.map((b) => b.fuel)).median;
  // the same blocks' reservation and count, for the table that adds up (6-steps.mjs)
  const warmReserved = spread(wb.map((b) => b.runs.reduce((n, x) => n + x.share, 0))).median, warmCounted = spread(wb.map((b) => b.runs.reduce((n, x) => n + x.f, 0))).median;
  const med = (f) => spread(runs.map((rep) => spread(f(rep)).median));
  const worstMs = (f) => Math.max(...runs.map((rep) => spread(f(rep)).worst));
  const perRegion = (x) => x.share / x.rs.length;
  return {
    name: c.name, share: c.share, units: first.units, runsABlock: spread(bl.map((b) => b.runs.length)).median,
    spentRun: spread(all.map((x) => x.fuel / x.rs.length)), countedRun: spread(all.map((x) => x.f / x.rs.length)), reservedRun: spread(all.map(perRegion)),
    spentBlock: spread(bl.map((b) => b.fuel)), reservedBlock: spread(bl.map((b) => b.runs.reduce((n, x) => n + x.share, 0))), countedBlock: spread(bl.map((b) => b.runs.reduce((n, x) => n + x.f, 0))),
    planBlock: spread(bl.map((b) => b.planFuel)), orderBlock: spread(bl.map((b) => b.orderFuel)),
    worstRun: Math.max(...all.map((x) => x.fuel)), worstCounted: Math.max(...all.map((x) => x.f)), largestGroup: Math.max(...all.map((x) => x.rs.length)),
    msRuns: med(msRun), msWall: med(msWall), msRunsWorst: worstMs(msRun), msWallWorst: worstMs(msWall),
    memory: Math.max(...all.map((x) => x.memory || 0)), warmFuel, warmReserved, warmCounted,
  };
}
function print(engine, e) {
  console.log(`\n== ${engine}: the price test's ordinary time ${f2(e.ordinary)} ns a unit of fuel (median of its five samples)`);
  console.log('| case | runs a block | a run of a region: reserved / counted (median, worst) / spent (median, worst) | a block: reserved / counted / spent (median, worst) | ms a block, the runs: median (between repetitions) / worst | ns a unit spent |');
  console.log('|---|---|---|---|---|---|');
  for (const k of KEYS) {
    const r = e.rows[k];
    console.log(`| ${r.name} | ${r.runsABlock} | ${f0(r.reservedRun.median)} / ${f0(r.countedRun.median)}, ${f0(r.countedRun.worst)} / ${f0(r.spentRun.median)}, ${f0(r.spentRun.worst)} | ${f0(r.reservedBlock.median)} / ${f0(r.countedBlock.median)} / ${f0(r.spentBlock.median)}, ${f0(r.spentBlock.worst)} | ${f2(r.msRuns.median)} (${f2(r.msRuns.best)} to ${f2(r.msRuns.worst)}) / ${f2(r.msRunsWorst)} | ${f1(r.msRuns.median * 1e6 / r.warmFuel)} |`);
  }
}

async function engineRun(call) {
  const out = { rows: {} };
  for (const k of KEYS) {
    const runs = [];
    for (let i = 0; i < reps; i++) runs.push(await call(cs[k]));
    out.rows[k] = rowsOf(cs[k], runs);
  }
  return out;
}

if (engines.includes('node')) {
  const base = pathToFileURL(ensure('plain')).href;
  const e = await engineRun((c) => runCase({ base, c, game: GAME }));
  e.ordinary = ordinary(await boxOf(pathToFileURL(CHAIN).href), S).ns;
  report.engines['node ' + process.version] = e;
  print('node ' + process.version, e);
  // the same land and the same World before the regions: one run of the World a block (lib/before.mjs)
  const B = await before();
  report.before = {};
  console.log('\n== before the regions (commit d35b193, the same box): one run a block of 10 ticks, on the share MEASURE.md found it needs');
  console.log('| case | share (reserved a block) | spent a block: median, worst | ms a block: median (between repetitions) | ns a unit |');
  console.log('|---|---|---|---|---|');
  for (const [k, name, share, nb, warm] of [['oneLand', 'one land of 10, working', 400000, 60, 20], ['wb', 'w(b): 24 lands of 10, working', 5000000, 20, 1]]) {
    const rs = [];
    for (let i = 0; i < reps; i++) rs.push(await B[k](share, nb));
    const bl = rs[0].blocks.slice(1), fuel = spread(bl.map((x) => x.fuel)), ms = spread(rs.map((r) => spread(r.blocks.slice(warm).map((x) => x.ms)).median));
    const wf = spread(rs[0].blocks.slice(warm).map((x) => x.fuel)).median;
    if (!rs[0].blocks.every((x) => x.ending === 0 && x.done === 10)) throw new Error('before: a block did not end its ticks');
    report.before[k] = { name, share, spent: fuel, ms, warmFuel: wf };
    console.log(`| ${name} | ${f0(share)} | ${f0(fuel.median)}, ${f0(fuel.worst)} | ${f2(ms.median)} (${f2(ms.best)} to ${f2(ms.worst)}) | ${f1(ms.median * 1e6 / wf)} |`);
  }
  // the fuel and time of each kind of work, Node only (a browser's clock is too coarse for single calls)
  const cbase = pathToFileURL(ensure('count')).href;
  // what the count itself adds: two clock readings a call
  let t0 = performance.now(); for (let i = 0; i < 1000000; i++) performance.now(); const clock = (performance.now() - t0);
  report.split = {};
  console.log(`\n== the kinds of work of the runs, Node (variant count; a clock reading costs ${f0(clock)} ns, two a store access: taken off below)`);
  console.log('| case | kind | fuel | share of the fuel | ms | share of the time | ns a unit |');
  console.log('|---|---|---|---|---|---|---|');
  for (const k of KEYS) {
    const r = await runCase({ base: cbase, c: cs[k], collect: { split: true }, game: GAME });
    const s = r.split, per = clock; // ns a reading
    const cats = ['in', 'reach', 'read', 'scan', 'write', 'delete', 'call', 'path', 'text', 'who', 'out', 'digest'];
    const inner = ['reach', 'read', 'scan', 'write', 'delete', 'call', 'path', 'text', 'who'];
    const fuelAll = (s.fuel.in || 0) + (s.fuel.exec || 0) + (s.fuel.out || 0);
    const nsOf = (c) => Math.max(0, (s.ns[c] || 0) - (inner.includes(c) ? (s.n[c] || 0) * per : 0));
    const innerNs = inner.reduce((n, c) => n + (s.ns[c] || 0) + (s.n[c] || 0) * per, 0), innerFuel = inner.reduce((n, c) => n + (s.fuel[c] || 0), 0);
    const instr = { fuel: (s.fuel.exec || 0) - innerFuel - (s.fuel.lookup || 0), lookup: s.fuel.lookup || 0, ns: Math.max(0, (s.ns.exec || 0) - innerNs) };
    const nsAll = (s.ns.in || 0) + (s.ns.out || 0) + (s.ns.digest || 0) + instr.ns + inner.reduce((n, c) => n + nsOf(c), 0);
    const rows = [['instructions (a unit each)', instr.fuel, null], ['keys looked up in records: the extra fuel', instr.lookup, null], ['both together', instr.fuel + instr.lookup, instr.ns]];
    const label = { in: 'the run\'s input copied in, its call', reach: 'the reach filled', read: 'store: read', scan: 'store: scan', write: 'store: write', delete: 'store: delete', call: 'calls between programs', path: 'the path search', text: 'text and sort', who: 'caller()', out: 'the result written out', digest: 'the digest and the hand-over (no fuel)' };
    for (const c of cats) if ((s.fuel[c] || 0) + (s.ns[c] || 0) > 0) rows.push([label[c], s.fuel[c] || 0, nsOf(c)]);
    report.split[k] = { fuelAll, nsAll, rows };
    for (const [name, fuel, ns] of rows) console.log(`| ${cs[k].name} | ${name} | ${f0(fuel)} | ${f1(100 * fuel / fuelAll)} % | ${ns === null ? '' : f2(ns / 1e6)} | ${ns === null ? '' : f1(100 * ns / nsAll) + ' %'} | ${ns === null || !fuel ? '' : f1(ns / fuel)} |`);
    console.log(`| ${cs[k].name} | all | ${f0(fuelAll)} | 100 % | ${f2(nsAll / 1e6)} | 100 % | ${f1(nsAll / fuelAll)} |`);
  }
}
if (engines.includes('chromium')) {
  await withChromium({}, async (call, version) => {
    ensure('plain');
    const base = urlOf('plain');
    const e = await engineRun((c) => call('/study/fuel/lib/game-run.js', 'runCase', { base, c }));
    e.ordinary = (await call('/study/fuel/lib/bench.js', 'ordinaryRun', { base: '', samples: S })).ns;
    report.engines['chromium ' + version] = e;
    print('chromium ' + version, e);
  });
}
console.log('\nmachine: ' + machine());
if (outFile) fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
