// node blockchain/study/fuel/2-prices.mjs [--box today|cand|cand2|cand3] [--engines node,chromium|none] [--out FILE] [--all] [--game]
// Section 3 of REPORT.md: how accurate the prices are. For each kind of work the price list knows: the time a unit of
// fuel of ordinary cases of the game's own sizes (lib/kinds.js) and of the kind's worst cases in the price test
// (blockchain/test/price-cases.js, every one of them), in Node and in Chromium (a worker), on today's box or on the
// candidate price list (--box cand: candidate.mjs). --all prints every worst case, not only each kind's worst three.
// Each case keeps the smallest of 3 rounds of 30 ms (the price test's way; load only adds time); two runs of this script
// differed by up to 10 % on a case. One engine at a time. About 55 s an engine. --game (with --engines none: about 15 s)
// runs the game's cases on both price lists.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ensure } from './lib/variants.mjs';
import { urlOf } from './lib/make-box.mjs';
import { kindsRun, KINDS } from './lib/kinds.js';
import { samples } from './lib/samples.mjs';
import { withChromium, machine, arg, flag } from './lib/browser.mjs';
import { f1, f2 } from './lib/game-cases.mjs';

const engines = arg('--engines', 'node,chromium').split(','), box = arg('--box', 'today'), outFile = arg('--out', null), all = flag('--all');
const S = samples(), report = { box, engines: {} };
export function print(engine, r) {
  const ord = r.ordinary;
  const w4 = r.worst.filter((x) => !x.repriced);
  const top = w4.reduce((a, b) => (b.ratio > a.ratio ? b : a));
  console.log(`\n== ${engine}, box ${box}: ordinary ${f2(ord)} ns a unit (the price test's five samples: ${r.ordinaryRows.map((x) => f1(x.ns)).join(', ')}); the worst a program of version 4 can do: ${f2(top.ratio)} times (${f1(top.ns)} ns, ${top.of} "${top.id}")`);
  console.log('| kind of work | ordinary cases: ns a unit in a fresh engine, **after every worst case ran** (times the ordinary) | its worst cases: ns a unit (times the ordinary) |');
  console.log('|---|---|---|');
  for (const k of KINDS) {
    const o = r.rows.filter((x) => x.kind === k.kind).map((x) => `${x.id}: ${f1(x.fresh)} fresh, **${f1(x.ns)}** (${f2(x.ns / ord)})`);
    const w = w4.filter((x) => x.kind === k.kind).sort((a, b) => b.ratio - a.ratio);
    const ws = (all ? w : w.slice(0, 3)).map((x) => `${x.id}: **${f1(x.ns)}** (${f2(x.ratio)})`);
    const low = w.length > 3 && !all ? `; the cheapest: ${w[w.length - 1].id}: **${f1(w[w.length - 1].ns)}** (${f2(w[w.length - 1].ratio)})` : '';
    console.log(`| ${k.label} | ${o.join('; ')} | ${ws.join('; ')}${low} |`);
  }
}
if (engines.includes('node')) {
  const r = await kindsRun({ base: pathToFileURL(ensure(box)).href, samples: S });
  report.engines['node ' + process.version] = r;
  print('node ' + process.version, r);
}
if (engines.includes('chromium')) {
  await withChromium({}, async (call, version) => {
    ensure(box);
    const r = await call('/study/fuel/lib/kinds.js', 'kindsRun', { base: urlOf(box), samples: S });
    report.engines['chromium ' + version] = r;
    print('chromium ' + version, r);
  });
}
// --game: the game's working cases on today's prices and on the candidate's (Node; fuel is the same in every engine)
if (flag('--game')) {
  const { cases, GAME, spread, f0 } = await import('./lib/game-cases.mjs');
  const { runCase } = await import('./lib/game-run.js');
  console.log('\n== the game on the candidate price list (Node): the same programs, each case on the share it needs today and on the box\'s most');
  console.log('| case | share | fuel a block today: median, worst | on the candidate | the candidate against today | the worst run counted: today, candidate | ms a block (the runs): today, candidate | ns a unit: today, candidate | what the game holds at the end |');
  console.log('|---|---|---|---|---|---|---|---|---|');
  report.game = [];
  for (const share of [null, 10000000]) {
    const cs = cases({ blocks: 20, share });
    for (const k of ['one', 'wb', 'gr']) {
      const out = {};
      const cb = box === 'today' ? 'cand' : box; // the candidate the game is run on: --box cand2, cand3 name another
      for (const v of ['plain', cb]) {
        const r = await runCase({ base: pathToFileURL(ensure(v)).href, c: cs[k], game: GAME });
        const bl = r.blocks.slice(k === 'gr' ? 0 : 1), runs = bl.flatMap((b) => b.runs);
        out[v] = { fuel: spread(bl.map((b) => b.fuel)), counted: Math.max(...runs.map((x) => x.f / x.rs.length)), ms: spread(bl.map((b) => b.runs.reduce((n, x) => n + x.ms + x.msApply, 0))).median, holds: r.holds, ended: bl.every((b) => b.ok === cs[k].n) };
      }
      const a = out.plain, b = out[cb];
      report.game.push({ case: k, share: cs[k].share, today: a, cand: b });
      console.log(`| ${cs[k].name} | ${f0(cs[k].share)} | ${f0(a.fuel.median)}, ${f0(a.fuel.worst)} | ${f0(b.fuel.median)}, ${f0(b.fuel.worst)}${b.ended ? '' : ' (a tick did not end)'} | ${f2(b.fuel.median / a.fuel.median)} | ${f0(a.counted)}, ${f0(b.counted)} | ${f2(a.ms)}, ${f2(b.ms)} | ${f1(a.ms * 1e6 / a.fuel.median)}, ${f1(b.ms * 1e6 / b.fuel.median)} | ${a.holds === b.holds ? 'the same' : 'differs'} |`);
    }
  }
}
console.log('\nmachine: ' + machine());
if (outFile) fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
