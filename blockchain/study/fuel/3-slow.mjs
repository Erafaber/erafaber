// node blockchain/study/fuel/3-slow.mjs [--box today|cand] [--lines throttle,engine,node,memory] [--out FILE]
// Section 4 of REPORT.md: does the worst time a unit stay the same number of times the ordinary time when the machine
// is slower? There is one machine, so each line is a stand-in, and says what it is:
//   Chromium, the DevTools protocol's CPU throttle at 2, 4 and 6 (Emulation.setCPUThrottlingRate; the box on the page's
//     main thread, the only thread it slows): the thread is stopped for a part of every stretch of time. Shows nothing
//     about caches, memory speed or a weaker processor's own balance of costs: every kind of work is stretched alike.
//   Chromium and Node without the optimizing compilers (--no-opt --no-maglev: the baseline compiler only) and with no
//     compiler at all (--jitless: V8's interpreter): the same machine with a weaker engine. This changes which work is
//     slow, as a phone's engine under memory pressure or a browser that forbids compiling does.
//   Node beside 20 processes that keep 256 MB of memory busy each (lib/thrash.mjs, stopped by PID at the end): a
//     machine whose caches and memory are shared and slower. It also heats the processor (its clock falls).
// Measured in each: the price test's ordinary time, the worst cases of the box under test that 2-prices.mjs found above
// 1.5 times the ordinary time in either engine (IDS, from results/prices-<box>.json; a fixed list when that file is not
// there), and, on today's box, the one-land case of the game. One at a time. --lines picks the parts: throttle
// (Chromium as it is and throttled 2, 4, 6: about 70 s), engine (Chromium without its compilers: about 4 minutes, the
// box is 10 to 30 times slower there), node (Node as it is and without its compilers: about 4 minutes), memory (Node
// beside the busy neighbours: about 40 s). All of them: about 9 minutes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { ensure } from './lib/variants.mjs';
import { urlOf, STUDY } from './lib/make-box.mjs';
import { samples } from './lib/samples.mjs';
import { cases, GAME, f1, f2 } from './lib/game-cases.mjs';
import { withChromium, machine, arg } from './lib/browser.mjs';
import { WORST, WORST_V2, WORST_V3, WORST_V4, REPRICED_IN_V4 } from '../../test/price-cases.js';

const box = arg('--box', 'today'), lines = arg('--lines', 'throttle,engine,node,memory').split(','), outFile = arg('--out', null);
const S = samples();
// the worst cases kept: those the full measurement of this box found above 1.5 times the ordinary time in either engine
const TODAY = path.join(STUDY, 'results', `prices-${box}.json`);
let IDS;
if (fs.existsSync(TODAY)) {
  const t = JSON.parse(fs.readFileSync(TODAY, 'utf8')), keep = new Set();
  for (const e of Object.values(t.engines)) for (const r of e.worst) if (!r.repriced && r.ratio > (box === 'today' ? 1.5 : 1.3)) keep.add(r.id);
  // another box is also measured on today's worst cases: what today's prices get wrong must stay right when the engine is weaker
  const T0 = path.join(STUDY, 'results', 'prices-today.json');
  if (box !== 'today' && fs.existsSync(T0)) for (const e of Object.values(JSON.parse(fs.readFileSync(T0, 'utf8')).engines)) for (const r of e.worst) if (!r.repriced && r.ratio > 1.5) keep.add(r.id);
  IDS = [...WORST, ...WORST_V2, ...WORST_V3, ...WORST_V4].filter((c) => keep.has(c.id)).map((c) => c.id);
} else IDS = [...WORST, ...WORST_V2, ...WORST_V3, ...WORST_V4].filter((c) => !REPRICED_IN_V4.includes(c.id) && /walled off|sliced key|outside ASCII, then ok|large quotients|crosses a binade|2,000 keys sharing|escaped characters/.test(c.id)).map((c) => c.id);
const one = cases({ blocks: 20 }).one;
const report = { box, ids: IDS, rows: [] };
ensure(box); ensure('plain');

function line(name, r, base) {
  const w = [...r.rows].sort((a, b) => b.ratio - a.ratio);
  const row = { name, ordinary: r.ordinary, slow: base ? r.ordinary / base.ordinary : 1, worst: w[0], top: w.slice(0, 5), game: r.game, rows: r.rows };
  report.rows.push(row);
  const med = w[w.length >> 1];
  // a run of a few hundred units of fuel is the host's cold code (FAIL, a program that fails at once: 108 fuel): listed apart
  const big = w.filter((x) => x.fuel >= 10000), small = w.filter((x) => x.fuel < 10000);
  row.worstBig = big[0];
  console.log(`| ${name} | ${f1(r.ordinary)} | ${f2(row.slow)} | ${f2(big[0].ratio)} (${big[0].of}: ${big[0].id.slice(0, 48)}) | ${big.slice(1, 4).map((x) => f2(x.ratio) + ' ' + x.of.split(' ')[0]).join(', ')} | ${f2(med.ratio)} | ${small.map((x) => f2(x.ratio) + ' ' + x.of.split(' ')[0]).join(', ')} | ${r.game ? f1(r.game.ns) + ' (' + f2(r.game.ns / r.ordinary) + ')' : ''} |`);
  return row;
}
const head = () => { console.log('| the machine | ordinary ns a unit | times slower | the worst case: times the ordinary | the next three | the median of the ' + IDS.length + ' | runs of under 10,000 fuel (cold code) | the game, one land: ns a unit (times the ordinary) |'); console.log('|---|---|---|---|---|---|---|---|'); };

if (lines.includes('throttle') || lines.includes('engine')) {
  console.log(`\n== Chromium, box ${box}: the box on the page's main thread`);
  head();
  let base = null;
  const set = [['as it is', {}]];
  if (lines.includes('throttle')) set.push(['CPU throttle 2', { throttle: 2 }], ['CPU throttle 4', { throttle: 4 }], ['CPU throttle 6', { throttle: 6 }]);
  if (lines.includes('engine')) set.push(['no optimizing compiler (--no-opt --no-maglev)', { flags: ['--no-opt', '--no-maglev'] }], ['no compiler (--jitless)', { flags: ['--jitless'] }]);
  for (const [name, o] of set) {
    const r = await withChromium(o, (call) => call('/study/fuel/lib/bench.js', 'slowRun', { base: urlOf(box), gameBase: urlOf('plain'), samples: S, ids: IDS, game: box === 'today' ? { c: one } : null }, { main: true }));
    const row = line(name, r, base);
    if (!base) base = row;
  }
}
if (lines.includes('node') || lines.includes('memory')) {
  console.log(`\n== Node ${process.version}, box ${box}: a process of its own for each line`);
  head();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fuel-slow-')), reqFile = path.join(tmp, 'req.json');
  fs.writeFileSync(reqFile, JSON.stringify({ base: pathToFileURL(ensure(box)).href, gameBase: pathToFileURL(ensure('plain')).href, samples: S, ids: IDS, game: box === 'today' ? { c: one, text: GAME } : null }));
  const child = path.join(fileURLToPath(new URL('./lib/', import.meta.url)), 'slow-child.mjs');
  const runChild = (flags) => {
    const r = spawnSync(process.execPath, [...flags, child, reqFile], { encoding: 'utf8', maxBuffer: 1 << 28 });
    if (r.status !== 0) throw new Error('child failed: ' + r.stderr.slice(0, 400));
    return JSON.parse(r.stdout.trim().split('\n').pop());
  };
  let base = null;
  for (const [name, flags] of [['as it is', []], ...(lines.includes('node') ? [['no optimizing compiler (--no-opt --no-maglev)', ['--no-opt', '--no-maglev']], ['no compiler (--jitless)', ['--jitless']]] : [])]) {
    const row = line(name, runChild(flags), base);
    if (!base) base = row;
  }
  // beside neighbours that keep the memory busy: started here, stopped here by PID
  if (lines.includes('memory')) {
    const thrash = path.join(fileURLToPath(new URL('./lib/', import.meta.url)), 'thrash.mjs'), kids = [];
    for (let i = 0; i < 20; i++) kids.push(spawn(process.execPath, [thrash], { stdio: 'ignore' }));
    try {
      await new Promise((r) => setTimeout(r, 3000));
      line('beside 20 processes keeping 256 MB busy each', runChild([]), base);
    } finally { for (const k of kids) { try { process.kill(k.pid); } catch { /* already gone */ } } }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('\nmachine: ' + machine());
if (outFile) fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
