// node blockchain/study/fuel/5-calls.mjs [--engines node,chromium] [--out FILE]
// Section 6 of REPORT.md: what a call from one program to another costs today, in fuel and in time (lib/calls.js), on
// today's box and on the variant `door` (door.mjs: the value copied as a value, without the canonical text); and what
// the game's calls are today: the rule's one run on one chain (blockchain/game/load.js mode 'chain': a call a group a
// tick), its fuel by kind of work (variant count) and what stops it. One engine at a time; times are the best of 3
// rounds of 40 ms, a call's time the difference of two loops (it moves by about 10 %). About 40 s.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ensure } from './lib/variants.mjs';
import { urlOf } from './lib/make-box.mjs';
import { callsRun } from './lib/calls.js';
import { ordinary, boxOf } from './lib/bench.js';
import { samples } from './lib/samples.mjs';
import { cases, GAME, f0, f1, f2 } from './lib/game-cases.mjs';
import { runCase } from './lib/game-run.js';
import { withChromium, machine, arg } from './lib/browser.mjs';
import { LIMITS_V4 } from '../../src/limits.js';

const engines = arg('--engines', 'node,chromium').split(','), outFile = arg('--out', null);
const report = { engines: {} };
function print(engine, today, door, ord) {
  console.log(`\n== ${engine}: one call of another program (ordinary time ${f2(ord)} ns a unit)`);
  console.log('| the call | fuel today | time today (µs) | ns a unit | the same work as a function of the caller\'s program: fuel, µs | the value copied without the text (variant door): µs | the fuel that time is worth at the ordinary unit |');
  console.log('|---|---|---|---|---|---|---|');
  today.forEach((t, i) => {
    const d = door[i];
    console.log(`| ${t.id} | ${f0(t.fuel)} | ${f2(t.ns / 1000)} | ${f1(t.ns / t.fuel)} | ${t.fuelFn === null ? '' : f0(t.fuelFn) + ', ' + f2(t.nsFn / 1000)} | ${f2(d.ns / 1000)} | ${f0(d.ns / ord)} |`);
  });
}
const S = samples();
if (engines.includes('node')) {
  const today = await callsRun({ base: pathToFileURL(ensure('today')).href }), door = await callsRun({ base: pathToFileURL(ensure('door')).href });
  const ord = ordinary(await boxOf(pathToFileURL(ensure('today')).href), S).ns;
  report.engines['node ' + process.version] = { today, door, ordinary: ord };
  print('node ' + process.version, today, door, ord);
}
if (engines.includes('chromium')) {
  ensure('door');
  await withChromium({}, async (call, version) => {
    const today = await call('/study/fuel/lib/calls.js', 'callsRun', { base: '' }), door = await call('/study/fuel/lib/calls.js', 'callsRun', { base: urlOf('door') });
    const ord = (await call('/study/fuel/lib/bench.js', 'ordinaryRun', { base: '', samples: S })).ns;
    report.engines['chromium ' + version] = { today, door, ordinary: ord };
    print('chromium ' + version, today, door, ord);
  });
}

// the game's own calls: the rule's one run on one chain (a call of chain.region a group a tick)
console.log('\n== the game\'s calls today: the rule\'s one run on one chain (mode chain), a share of the box\'s most (10,000,000), 10 ticks a block wanted');
console.log('| case | ticks a block the run ends: median (least) | fuel of a block\'s run: median, worst | of it the calls themselves (the door: names, reach, copies): fuel, share | calls a block | memory of the run, worst (limit 33,554,432) |');
console.log('|---|---|---|---|---|---|');
report.chain = {};
for (const k of ['one', 'wb']) {
  const c = { ...cases({ blocks: 8 })[k], mode: 'chain', ruleShare: LIMITS_V4.fuel };
  const r = await runCase({ base: pathToFileURL(ensure('count')).href, c, collect: { split: true }, game: GAME });
  const bl = r.blocks.slice(1), med = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
  const fuel = bl.map((b) => b.fuel), mem = Math.max(...r.blocks.map((b) => b.memory || 0));
  const e = { ok: bl.map((b) => b.ok), fuel: med(fuel), worst: Math.max(...fuel), callFuel: r.split.fuel.call || 0, calls: (r.split.n.call || 0) / 2 / bl.length, all: (r.split.fuel.in || 0) + (r.split.fuel.exec || 0) + (r.split.fuel.out || 0), memory: mem, endings: [...new Set(r.blocks.map((b) => b.ending))] };
  report.chain[k] = e;
  console.log(`| ${c.name} | ${med(e.ok)} (${Math.min(...e.ok)}) | ${f0(e.fuel)}, ${f0(e.worst)} | ${f0(e.callFuel / bl.length)}, ${f2(100 * e.callFuel / e.all)} % | ${f1(e.calls)} | ${f0(e.memory)} |`);
}
console.log('\nmachine: ' + machine());
if (outFile) fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
