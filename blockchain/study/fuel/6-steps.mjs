// node blockchain/study/fuel/6-steps.mjs
// The derived tables of REPORT.md, from the measurements the other scripts wrote under results/ (run them first, each
// with --out results/<name>.json as REPORT.md's "How to run it again" lists): no measurement is made here.
//   1. what today's numbers mean in time on this machine (section 1);
//   2. the table that adds up: from "fits the second by time" to "fits by the margin" (section 2);
//   3. each step of the recommendation on "own region and a jury of 3" and on w(b) (section 7).
import fs from 'node:fs';
import path from 'node:path';
import { STUDY } from './lib/make-box.mjs';
import { f0, f1, f2 } from './lib/game-cases.mjs';
import { LIMITS_V4, RULES } from '../../src/limits.js';
import { CHAIN } from '../../src/chain.js';
import { PRICE_FACTOR } from '../../src/prices.js';
import { GAME_FUEL } from '../../game/chain-game.js';

const load = (n) => JSON.parse(fs.readFileSync(path.join(STUDY, 'results', n + '.json'), 'utf8'));
const waste = load('waste'), today = load('prices-today'), cand = load('prices-cand'), apply = load('apply');
const pct = (x) => f0(100 * x) + ' %';

// ---------------------------------------------------------------- 1
console.log('== 1. today\'s numbers in time (derived: fuel x the measured time of a unit)');
console.log('| engine | ordinary ns a unit | worst measured, times the ordinary (a program of version 4; of versions 1 to 3) | a call of 10,000,000: ordinary / at the worst measured / at the factor 10 | a block of 20,000,000 | the rules\' 4,000,000 | a share of 500,000 | the game test chain\'s block of 100,000,000 |');
console.log('|---|---|---|---|---|---|---|---|');
for (const [e, r] of Object.entries(today.engines)) {
  const ord = r.ordinary, w4 = Math.max(...r.worst.filter((x) => !x.repriced).map((x) => x.ratio)), wOld = Math.max(...r.worst.map((x) => x.ratio));
  const s = (fuel) => `${f2(fuel * ord / 1e9)} / ${f2(fuel * ord * w4 / 1e9)} / ${f2(fuel * ord * PRICE_FACTOR / 1e9)} s`;
  console.log(`| ${e} | ${f1(ord)} | ${f2(w4)}; ${f2(wOld)} | ${s(LIMITS_V4.fuel)} | ${s(CHAIN.blockFuel)} | ${s(RULES.fuel)} | ${s(RULES.share)} | ${s(GAME_FUEL.blockFuel)} |`);
}
for (const [e, r] of Object.entries(today.engines)) console.log(`${e}: the fuel a second holds at the factor ${PRICE_FACTOR} on the ordinary unit: ${f0(1e9 / (PRICE_FACTOR * r.ordinary))}; at the worst measured (version 4): ${f0(1e9 / (r.ordinary * Math.max(...r.worst.filter((x) => !x.repriced).map((x) => x.ratio))))}`);

// ---------------------------------------------------------------- 2
console.log('\n== 2. the table that adds up: how many regions like it a node holds in a second (derived from 1-waste.mjs)');
console.log('by time: 1,000 ms / (2 x the ms of its block). by the margin: the fuel a second holds at the factor 10 on the case\'s own time a unit, / the fuel its block reserves. Each line divides the line above.');
for (const [e, eng] of Object.entries(waste.engines)) {
  console.log(`\n${e}`);
  console.log('| step | one land of 10 | w(b), the 24 regions together | guard-raid, its 23 groups |');
  console.log('|---|---|---|---|');
  const col = (k) => {
    const r = eng.rows[k], ms = r.msRuns.median, g = ms * 1e6 / r.warmFuel;
    const byTime = 1000 / (2 * ms), cap = 1e9 / (PRICE_FACTOR * g), byMargin = cap / r.warmReserved;
    return { r, ms, g, byTime, cap, byMargin, f: PRICE_FACTOR / 2, floor: r.warmReserved / r.warmCounted, back: r.warmCounted / r.warmFuel };
  };
  const c = ['one', 'wb', 'gr'].map(col);
  const line = (name, f) => console.log(`| ${name} | ${c.map(f).join(' | ')} |`);
  line('the block\'s runs: ms; fuel spent; ns a unit', (x) => `${f2(x.ms)}; ${f0(x.r.warmFuel)}; ${f1(x.g)}`);
  line('by time, doubled for safety', (x) => f2(x.byTime));
  line(`(a) the factor ${PRICE_FACTOR} where the time test doubles: divide by ${PRICE_FACTOR / 2}`, (x) => f2(x.byTime / x.f));
  line('(b1) each run kept back what writing back and one item may cost at the most (counted / spent)', (x) => `divide by ${f2(x.back)}: ${f2(x.byTime / x.f / x.back)}`);
  line('(b2) the share is the floor of a whole tick, above what any run counted (reserved / counted)', (x) => `divide by ${f2(x.floor)}: ${f2(x.byTime / x.f / x.back / x.floor)}`);
  line('= by the margin (the second\'s fuel / the fuel reserved a block)', (x) => `${f2(x.byMargin)} (${f0(x.cap)} / ${f0(x.r.warmReserved)})`);
  line('(c) prices: the case\'s own unit against the ordinary unit (above 1: its work is undercharged)', (x) => f2(x.g / eng.ordinary));
}
if (waste.before) {
  const n = Object.keys(waste.engines).find((e) => e.startsWith('node')), eng = waste.engines[n];
  console.log('\n(d) ten runs a block instead of one (Node; before: commit d35b193, one run of the World a block):');
  console.log('| case | fuel spent a block: before, now (times) | fuel reserved a block: before, now (times) | ms a block: before, now (times) | by time: before, now | by the margin: before, now |');
  console.log('|---|---|---|---|---|---|');
  for (const [k, kb] of [['one', 'oneLand'], ['wb', 'wb']]) {
    const b = waste.before[kb], r = eng.rows[k], gb = b.ms.median * 1e6 / b.warmFuel, gn = r.msRuns.median * 1e6 / r.warmFuel;
    console.log(`| ${r.name} | ${f0(b.spent.median)}, ${f0(r.spentBlock.median)} (${f2(r.spentBlock.median / b.spent.median)}) | ${f0(b.share)}, ${f0(r.warmReserved)} (${f2(r.warmReserved / b.share)}) | ${f2(b.ms.median)}, ${f2(r.msRuns.median)} (${f2(r.msRuns.median / b.ms.median)}) | ${f2(1000 / (2 * b.ms.median))}, ${f2(1000 / (2 * r.msRuns.median))} | ${f2(1e9 / (PRICE_FACTOR * gb) / b.share)}, ${f2(1e9 / (PRICE_FACTOR * gn) / r.warmReserved)} |`);
  }
}

// ---------------------------------------------------------------- 3
console.log('\n== 3. the steps of the recommendation (derived; "measured" where a script ran it)');
const gameRows = cand.game || [];
const candRatio = (k) => { const g = gameRows.find((x) => x.case === k && x.share !== 10000000); return g ? g.cand.fuel.median / g.today.fuel.median : NaN; };
const wCand = Math.max(...Object.values(cand.engines).map((r) => Math.max(...r.worst.filter((x) => !x.repriced).map((x) => x.ratio))));
const wToday = Math.max(...Object.values(today.engines).map((r) => Math.max(...r.worst.filter((x) => !x.repriced).map((x) => x.ratio))));
for (const [e, eng] of Object.entries(waste.engines)) {
  const one = eng.rows.one, wb = eng.rows.wb;
  const gOne = one.msRuns.median * 1e6 / one.warmFuel, gWb = wb.msRuns.median * 1e6 / wb.warmFuel;
  console.log(`\n${e}: the fuel a second holds, on the game's own unit (one land ${f1(gOne)} ns, w(b) ${f1(gWb)} ns): at the factor 10 ${f0(1e9 / (10 * gOne))} and ${f0(1e9 / (10 * gWb))}; at 5 twice that`);
  console.log('| step | own region and a jury of 3: fuel a second that must fit (4 regions) | of the second at the factor 10 / at 5 | w(b) on one node: fuel a second that must fit | of the second at 10 / at 5 | the game\'s speed on w(b) at 10 / at 5 |');
  console.log('|---|---|---|---|---|---|');
  const c1 = (F) => 1e9 / (F * gOne), c2 = (F) => 1e9 / (F * gWb);
  const sp = (need, F) => pct(Math.min(1, c2(F) / need));
  const row = (name, n1, n2, speed) => console.log(`| ${name} | ${f0(n1)} | ${pct(n1 / c1(10))} / ${pct(n1 / c1(5))} | ${f0(n2)} | ${pct(n2 / c2(10))} / ${pct(n2 / c2(5))} | ${speed || sp(n2, 10) + ' / ' + sp(n2, 5)} |`);
  const pool = (k, budget, additive) => { const x = apply.pool.find((p) => p.case === k && p.budget === budget && !!p.additive === additive); return x ? (x.stuck ? 'stopped' : pct(x.speed)) : '?'; };
  row('0. today: every run charged its whole share', 4 * one.warmReserved, wb.warmReserved, `${pool('wb', 6000000, true)} / ${pool('wb', 12000000, true)} (measured on 6,000,000 and 12,000,000)`);
  const head = Math.min(8000000, 22 * wb.share);
  row('1. a budget a block, a run charged what it spent (one share of room kept)', 4 * apply.poolNeed, wb.spentBlock.worst + wb.share, `${pool('wb', 6000000, false)} / ${pool('wb', 12000000, false)} (measured; its first 10 ticks need ${f0(head)} of room, one group of 22)`);
  row('2. and no room kept: the box\'s carry-over (or its checkpoint)', 4 * one.spentBlock.worst, wb.spentBlock.worst);
  row('3. and the candidate price list (the game\'s fuel x ' + f2(candRatio('one')) + ' and x ' + f2(candRatio('wb')) + ')', 4 * one.spentBlock.worst * candRatio('one'), wb.spentBlock.worst * candRatio('wb'));
  if (waste.before && e.startsWith('node')) row('(the regions\' design, not this study) one run a block of 10 ticks, as before the regions', 4 * waste.before.oneLand.spent.worst, waste.before.wb.spent.worst);
}
console.log(`\nthe worst work measured, times the ordinary unit: today ${f2(wToday)} (a program of version 4), on the candidate ${f2(wCand)}`);

// ---------------------------------------------------------------- 4
console.log('\n== 4. the prices by kind of work, in short (from 2-prices.mjs; every case: results/prices-today.txt and prices-cand.txt)');
const { KINDS } = await import('./lib/kinds.js');
for (const [name, rep] of [['today', today], ['the candidate', cand]]) {
  const es = Object.entries(rep.engines);
  console.log(`\n${name}: ${es.map(([e, r]) => `${e} ordinary ${f1(r.ordinary)} ns`).join('; ')}`);
  console.log('| kind of work | ordinary cases, ns a unit: ' + es.map(([e]) => e.split(' ')[0]).join(' / ') + ' | its worst case, ns a unit (times the ordinary): ' + es.map(([e]) => e.split(' ')[0]).join(' / ') + ' | its cheapest case, ns a unit |');
  console.log('|---|---|---|---|');
  for (const k of KINDS) {
    const ord = es.map(([, r]) => { const xs = r.rows.filter((x) => x.kind === k.kind).map((x) => x.ns); return `${f1(Math.min(...xs))} to ${f1(Math.max(...xs))}`; }).join(' / ');
    const worst = es.map(([, r]) => { const w = r.worst.filter((x) => x.kind === k.kind && !x.repriced).sort((a, b) => b.ratio - a.ratio)[0]; return `${f1(w.ns)} (${f2(w.ratio)})`; }).join(' / ');
    const wname = es.map(([, r]) => r.worst.filter((x) => x.kind === k.kind && !x.repriced).sort((a, b) => b.ratio - a.ratio)[0].id.slice(0, 60))[0];
    const low = es.map(([, r]) => { const w = r.worst.filter((x) => x.kind === k.kind && !x.repriced && x.fuel >= 10000).sort((a, b) => a.ratio - b.ratio)[0]; return w ? f1(w.ns) : ''; }).join(' / ');
    console.log(`| ${k.label} | ${ord} | ${worst}: ${wname} | ${low} |`);
  }
}
