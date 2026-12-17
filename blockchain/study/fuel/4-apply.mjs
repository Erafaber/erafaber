// node blockchain/study/fuel/4-apply.mjs [--part a,b,c,d] [--engines node,chromium] [--out FILE]
// Section 5 of REPORT.md: better ways to apply the limit, each as far as it was prototyped.
//   a  the box's checkpoint (soft.mjs, commit()): a toy tick in today's form (the most of an item kept back) and in the
//      checkpoint's form, on shares from small to large; the same digests in Node and Chromium; the time of a commit.
//      Then, from the game's own runs (variant count: the fuel left at every fuel() of a group's tick), what each
//      form would need: derived, the game's programs were not rewritten.
//   b  carry-over by the box (resume.mjs): the game's own group ticks, unchanged, given their share a slice at a
//      time, against the same ticks in one run; what a suspended run holds; what the resumable machine costs in time.
//   c  the pool: a block's budget charged what its runs spend (lib/game-run.js schedule), against today's reading
//      (every run charged its whole share): the game's speed on a node's own region and a jury of 3, and on w(b).
//   d  a limit by the time measured on the machine: the same blocks twice in Node and once in Chromium.
// Fuel and counts are the same on every run; the timings of b and d are single runs (they move by 10 to 20 %).
// About 100 s in all; a part alone under 40 s.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ensure } from './lib/variants.mjs';
import { urlOf } from './lib/make-box.mjs';
import { cases, GAME, NEED, spread, f0, f1, f2 } from './lib/game-cases.mjs';
import { runCase, schedule, timeLimited, sliced } from './lib/game-run.js';
import './soft.mjs';
import { toyTable } from './lib/toy.js';
import { perUnit } from './lib/bench.js';
import { withChromium, machine, arg } from './lib/browser.mjs';

const parts = arg('--part', 'a,b,c,d').split(','), engines = arg('--engines', 'node,chromium').split(','), outFile = arg('--out', null);
const report = {};
const fileBase = (v) => pathToFileURL(ensure(v)).href;
const chromium = engines.includes('chromium');

// ---------------------------------------------------------------- a: the checkpoint
/**
 * What a group's tick would need without keeping anything back, from the fuel left at each fuel() of its run: the
 * pieces between two readings are what the run did there. Derived: on a share S a run does pieces until one does not
 * fit; that piece's fuel is lost and the next run reads the regions again (the first piece) and goes on.
 */
function fromTrace(trace, S, perPiece) {
  // trace: [-1 - budget, m0, m1, ..., ] of one run and `spent`
  const { budget, marks, spent } = trace;
  const pieces = [];
  for (let i = 0; i + 1 < marks.length; i++) pieces.push(marks[i] - marks[i + 1]);
  const head = budget - marks[0] + (pieces.length ? pieces[0] : 0); // the input, the reach, the regions read
  const tail = (budget - spent) < marks[marks.length - 1] ? marks[marks.length - 1] - (budget - spent) : 0; // the writing back and the result
  const work = pieces.slice(1), sum = work.reduce((a, b) => a + b, 0) || 1;
  const cost = work.map((d) => d + Math.round(tail * d / sum) + perPiece); // the writing back spread over the pieces, a commit each
  let runs = 0, fuel = 0, i = 0;
  if (work.length === 0) return { runs: 1, fuel: head + tail, stuck: head + tail > S };
  while (i < cost.length) {
    runs++;
    let used = head;
    if (used + cost[i] > S) return { runs, fuel, stuck: true };
    while (i < cost.length && used + cost[i] <= S) { used += cost[i]; i++; }
    fuel += i < cost.length ? S : used; // a run that is cut used its whole share
  }
  return { runs, fuel, stuck: false, most: head + Math.max(...cost) };
}
function runsOf(traceBlocks) {
  // the trace of a block: -1 - budget begins a run; the runs of the plan (the whole budget, no reading) are left out
  const runs = [];
  for (const t of traceBlocks) {
    let cur = null;
    for (const x of t) { if (x < 0) { if (cur && cur.marks.length) runs.push(cur); cur = { budget: -1 - x, marks: [] }; } else cur.marks.push(x); }
    if (cur && cur.marks.length) runs.push(cur);
  }
  return runs;
}

if (parts.includes('a')) {
  const node = await toyTable({ base: fileBase('soft') });
  report.toy = { node };
  console.log('\n== a. the checkpoint, a toy tick of 64 items (48 to 129 light, every 16th heavy; the heaviest costs 4,655; its stated most 13,000)');
  console.log(`one run that holds the whole tick: ${f0(node.wholeReserve)} fuel in today's form, ${f0(node.whole)} with a commit an item (${f1(100 * (node.whole / node.wholeReserve - 1))} % more: where it stands written an item, the commits)`);
  console.log('| the share of a run | today\'s form (begin an item only when its most fits): runs, fuel | the checkpoint\'s form (commit an item): runs, fuel |');
  console.log('|---|---|---|');
  for (const r of node.rows) console.log(`| ${f0(r.share)} | ${r.reserve ? r.reserve.runs + ', ' + f0(r.reserve.fuel) : 'never ends: no item may begin'} | ${r.commit ? r.commit.runs + ', ' + f0(r.commit.fuel) + (r.commit.same ? '' : ' DIFFERENT STATE') : 'never ends: the heaviest item does not fit'} |`);
  if (chromium) {
    ensure('soft');
    const ch = await withChromium({}, (call) => call('/study/fuel/lib/toy.js', 'toyTable', { base: urlOf('soft') }));
    report.toy.chromium = ch.digest;
    console.log(`every run's digest, Node against Chromium: ${ch.digest === node.digest ? 'the same' : 'DIFFERENT'} (${node.digest.slice(0, 16)})`);
  }
  // the time of a commit: a write and a commit against a write alone
  const box = await import(fileBase('soft') + '/src/box.js');
  const loop = (body) => `fn main(input) { while true { ${body} } return 0; }`;
  const w = perUnit(box, { id: 'write', version: 4, source: loop('write("a", 1);'), options: () => ({ reach: { write: ['*'] } }) });
  const wc = perUnit(box, { id: 'write and commit', version: 4, source: loop('write("a", 1); commit();'), options: () => ({ reach: { write: ['*'] } }) });
  report.commit = { nsWrite: w.ns, nsBoth: wc.ns };
  console.log(`a commit: priced 11 fuel here (a store access and its instruction); a loop of write and commit runs at ${f1(wc.ns)} ns a unit, of write alone ${f1(w.ns)} (Node; the commit itself is a mark)`);

  // the game's own runs
  const cs = cases({ blocks: 20 });
  console.log('\nthe game\'s own ticks (derived from the fuel left at each fuel() of every run, variant count; the programs were not rewritten):');
  console.log('| case | runs traced | today: the share a region needs (measured) | a run\'s spending: median, worst | the checkpoint: the share on which every tick ends in one run (derived) | the smallest share on which every tick still ends (derived) | on that share: runs a tick, fuel against today\'s spending |');
  console.log('|---|---|---|---|---|---|---|');
  report.trace = {};
  for (const k of ['one', 'wb', 'gr']) {
    const r = await runCase({ base: fileBase('count'), c: cs[k], collect: { trace: true }, game: GAME });
    const traces = runsOf(r.trace.slice(k === 'gr' ? 0 : 1)), spentOf = r.blocks.slice(k === 'gr' ? 0 : 1).flatMap((b) => b.runs);
    if (traces.length !== spentOf.length) throw new Error(`trace: ${traces.length} runs traced, ${spentOf.length} made`);
    traces.forEach((t, i) => { t.spent = spentOf[i].fuel; t.k = spentOf[i].rs.length; });
    const PER = 80; // a commit (11) and where the tick stands written (about 70: the progress key of 40 characters)
    const whole = traces.map((t) => fromTrace(t, 1e12, PER));
    const oneRun = Math.max(...traces.map((t, i) => whole[i].fuel / t.k)); // a region's share
    const least = Math.max(...traces.map((t, i) => (whole[i].most || whole[i].fuel) / t.k));
    const S = Math.ceil(least / 1000) * 1000;
    const at = traces.map((t) => fromTrace(t, S * t.k, PER));
    const sp = spread(traces.map((t) => t.spent / t.k));
    report.trace[k] = { runs: traces.length, need: cs[k].share, spent: sp, oneRun, least: S, runsATick: spread(at.map((x) => x.runs)), fuelRatio: at.reduce((n, x) => n + x.fuel, 0) / traces.reduce((n, t) => n + t.spent, 0), stuck: at.filter((x) => x.stuck).length };
    const e = report.trace[k];
    console.log(`| ${cs[k].name} | ${f0(e.runs)} | ${f0(e.need)} | ${f0(sp.median)}, ${f0(sp.worst)} | ${f0(oneRun)} | ${f0(S)} | ${f2(e.runsATick.mean)} (at most ${e.runsATick.worst}), ${f2(e.fuelRatio)} times${e.stuck ? ' STUCK ' + e.stuck : ''} |`);
  }
}

// ---------------------------------------------------------------- b: carry-over by the box
if (parts.includes('b')) {
  const cs = cases({ blocks: 10 });
  cs.gr.blocks = 120; // the raid: lands 2 and 7 joined from tick 49
  console.log('\n== b. carry-over by the box: the game\'s own group ticks (unchanged programs), a share given a slice at a time');
  console.log('| case | slice | runs | the same fuel and result as in one run | suspensions | the two worlds\' states | a suspended run holds: characters median / worst, lists and records, of them reached twice | its writes so far (characters, worst) |');
  console.log('|---|---|---|---|---|---|---|---|');
  report.sliced = [];
  for (const [k, q] of [['one', 1000], ['one', 7000], ['one', 50000], ['gr', 5000], ['wb', 20000]]) {
    if (k === 'wb') cs.wb.blocks = 3;
    const r = await sliced({ base: fileBase('resume'), c: cs[k], q, game: GAME });
    report.sliced.push({ case: k, ...r });
    console.log(`| ${cs[k].name} | ${f0(q)} | ${f0(r.runs)} | ${f0(r.same)} | ${f0(r.slices - r.runs)} | ${r.equal ? 'equal' : 'DIFFERENT'} | ${f0(r.chars.median)} / ${f0(r.chars.worst)}, ${f0(r.objects)}, ${f0(r.shared)} | ${f0(r.writeChars)} |`);
  }
  if (chromium) {
    ensure('resume');
    const r = await withChromium({}, (call) => call('/study/fuel/lib/game-run.js', 'sliced', { base: urlOf('resume'), c: cs.one, q: 1000 }));
    report.slicedChromium = r;
    console.log(`Chromium, one land, slices of 1,000: ${f0(r.same)} of ${f0(r.runs)} runs the same as in one run, the states ${r.equal ? 'equal' : 'DIFFERENT'}`);
  }
  // what the resumable machine costs: the same case, one run a tick, on today's machine and on the variant's (Node)
  const long = cases({ blocks: 60 }).one;
  const ms = [];
  for (const v of ['plain', 'resume', 'plain', 'resume']) {
    const r = await runCase({ base: fileBase(v), c: long, game: GAME });
    ms.push(spread(r.blocks.slice(20).map((b) => b.runs.reduce((n, x) => n + x.ms + x.msApply, 0))).median);
  }
  report.resumeCost = { plain: [ms[0], ms[2]], resume: [ms[1], ms[3]] };
  console.log(`the machine that can be suspended (it keeps the fuel and memory each instruction began with): one land, ms a block ${f2(ms[1])} and ${f2(ms[3])}, today's machine ${f2(ms[0])} and ${f2(ms[2])} (Node, two runs each, in turn)`);
}

// ---------------------------------------------------------------- c: the pool
if (parts.includes('c')) {
  const base = fileBase('plain');
  const cs = cases({ blocks: 20 });
  report.pool = [];
  const row = async (label, c, o) => {
    const r = await schedule({ base, c, game: GAME, ...o });
    const bl = r.blocks.slice(c.key === 'wb' ? 10 : 1); // w(b): the last 10 blocks
    const per = spread(bl.map((b) => b.ticks.reduce((a, x) => a + x, 0) / o.worlds));
    const e = { label, case: c.key, ...o, speed: r.ticks.reduce((a, x) => a + x, 0) / (r.wanted * o.worlds), ticks: per, spent: spread(bl.map((b) => b.spent)), charged: spread(bl.map((b) => b.charged)), digest: r.digest };
    report.pool.push(e);
    const stuck = r.blocks.slice(-3).every((b) => b.runs === 0);
    e.stuck = stuck; e.largest = r.largest;
    console.log(`| ${label} | ${f0(o.budget)}${o.perRegion ? ' a region' : ''} | ${o.additive ? 'its whole share' : 'what it spent'} | ${stuck ? 'stopped: a group\'s share is above the budget' : `${f2(per.median)} (${f2(per.best)} to ${f2(per.worst)}) of ${c.n}`} | ${stuck ? '0' : f0(100 * e.speed)} % | ${f0(e.spent.median)}, ${f0(e.spent.worst)} |`);
    return e;
  };
  console.log('\n== c. the limit follows the work: a budget of fuel a block; a run begins only when its whole share still fits; a tick the budget cannot end goes on at the next block');
  console.log('| what is run | the budget of a block | a run is charged | ticks a block each region ends: median (least to most; w(b): over its last 10 blocks) | the game\'s speed over the whole run | fuel spent a block: median, worst |');
  console.log('|---|---|---|---|---|---|');
  // a region's own budget (a group of k regions has k of them): what a juror runs again is the group, nothing else
  const ONE = 'a region of one land of 10, a budget of its own';
  for (const budget of [1500000, 1000000, 800000, 600000, 450000]) await row(ONE, cs.one, { budget, worlds: 1, perRegion: true });
  for (const budget of [1500000, 4100000]) await row(ONE, cs.one, { budget, worlds: 1, perRegion: true, additive: true });
  // one node running the whole of w(b): one pool
  const few = { ...cs.wb, blocks: 20 }; // its first 10 ticks are one group of 18 to 22 regions (every settler ordered at once)
  const WB = 'w(b): 24 regions on one node, one pool';
  for (const budget of [6000000, 9000000, 12000000, 20000000]) {
    await row(WB, few, { budget, worlds: 1, additive: true });
    await row(WB, few, { budget, worlds: 1, additive: false });
  }
  // the smallest budget of a region's block on which the one-land region ends its 10 ticks every block (steps of 10,000)
  let lo = 400000, hi = 1500000;
  const holds = async (budget) => { const r = await schedule({ base, c: cs.one, game: GAME, budget, worlds: 1, perRegion: true }); return r.blocks.slice(1).every((b) => b.ticks[0] === cs.one.n); };
  while (hi - lo > 10000) { const mid = Math.round((lo + hi) / 20000) * 10000; if (await holds(mid)) hi = mid; else lo = mid; }
  report.poolNeed = hi;
  console.log(`\nthe smallest budget of a region's block on which one land of 10 ends its 10 ticks in every block but the first, a run charged what it spent: ${f0(hi)} (steps of 10,000; today's reading: 10 runs of ${f0(NEED.one)}, ${f0(10 * NEED.one)})`);
  // the same schedule again, and in Chromium: the same ticks and the same state
  const again = await schedule({ base, c: cs.one, game: GAME, budget: 600000, worlds: 1, perRegion: true });
  const first = report.pool.find((e) => e.case === 'one' && e.budget === 600000);
  let line = `the schedule on 600,000 a region run again: ${again.digest === first.digest ? 'the same state' : 'A DIFFERENT STATE'} (${again.ticks[0]} ticks of ${again.wanted})`;
  if (chromium) {
    ensure('plain');
    const ch = await withChromium({}, (call) => call('/study/fuel/lib/game-run.js', 'schedule', { base: urlOf('plain'), c: cs.one, budget: 600000, worlds: 1, perRegion: true }));
    line += `; in Chromium: ${ch.digest === first.digest ? 'the same state' : 'A DIFFERENT STATE'} (${ch.ticks[0]} ticks of ${ch.wanted})`;
    report.poolChromium = ch.digest === first.digest;
  }
  console.log(line);
  // slower, not different: 80 ticks on a budget that holds 4 a block (20 blocks) against 80 ticks at full speed (8 blocks)
  const fast = await schedule({ base, c: { ...cs.one, blocks: 8 }, game: GAME, budget: 1500000, worlds: 1, perRegion: true });
  report.slowerSame = { slow: again.ticks[0], fast: fast.ticks[0], same: again.game === fast.game };
  console.log(`the world after ${again.ticks[0]} ticks at 4 ticks a block (budget 600,000) and after ${fast.ticks[0]} ticks at 10 a block (budget 1,500,000): ${again.game === fast.game ? 'the same state, every key but the rule\'s note of the tick it has planned (game/w): the game is slower, not different' : 'DIFFERENT STATES'} (each land's orders given at the same ticks of its game time)`);
}

// ---------------------------------------------------------------- d: a limit by time
if (parts.includes('d')) {
  const base = fileBase('plain');
  const c = cases({ blocks: 20 }).one;
  const limitMs = 8;
  const a = await timeLimited({ base, c, limitMs, game: GAME }), b = await timeLimited({ base, c, limitMs, game: GAME });
  report.time = { limitMs, a, b };
  console.log(`\n== d. a limit of ${limitMs} ms a block on the machine's own clock, one land of 10, 20 blocks (each block: ticks until the time has passed, at most 10)`);
  console.log(`Node, first run:  ticks a block ${a.ticks.join(' ')} = ${a.total}; state ${a.digest.slice(0, 12)}`);
  console.log(`Node, second run: ticks a block ${b.ticks.join(' ')} = ${b.total}; state ${b.digest.slice(0, 12)}`);
  if (chromium) {
    const ch = await withChromium({}, (call) => call('/study/fuel/lib/game-run.js', 'timeLimited', { base: urlOf('plain'), c, limitMs }));
    report.time.chromium = ch;
    console.log(`Chromium:         ticks a block ${ch.ticks.join(' ')} = ${ch.total}; state ${ch.digest.slice(0, 12)}`);
  }
}
if (parts.length) console.log('\nmachine: ' + machine());
if (outFile) fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
