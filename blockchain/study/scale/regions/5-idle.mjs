// node blockchain/study/scale/regions/5-idle.mjs [--engines node,chromium,firefox] [--lands 4] [--cases 3000]
// Time without ticks, prototyped for one family, the needs (REPORT.md, "5"):
//   1. the jump (lazy.era): n ticks of decay in one computation, against the same n subtractions done one at a time
//      by JavaScript's own doubles (which is what the game does), on `cases` random needs, rates and counts;
//   2. a region of idle settlers run beside the game's own tick (game.era, a tick a block): at every 97th tick every
//      unit's needs read from the lazy state against the tick's, bit for bit; and the tick at which each unit first
//      looks after a need in the game's tick against the tick the lazy rule says it will;
//   3. the same region both ways at 10 ticks a block for 1,000 ticks (before the first care): fuel and milliseconds a
//      block, in each engine.
import fs from 'node:fs';
import path from 'node:path';
import { toD } from '../../../game/numbers.mjs';
import { GameWorld, doubleOf } from '../../../game/load.js';
import { canon } from '../../../src/canon.js';
import { LazyWorld, lazySetup, idleCase } from './idle-core.js';
import { here, GAME, regionSetup, median, f0, f2, arg, machine, inBrowsers } from './lib.mjs';

const LAZY = fs.readFileSync(path.join(here, 'lazy.era'), 'utf8');
const engines = arg('--engines', 'node,chromium,firefox').split(',');
const lands = Number(arg('--lands', '4'));
console.log(machine());

// ---------------------------------------------------------------- 1. the jump against JavaScript's doubles
{
  const base = regionSetup(10, 1);
  const z = new LazyWorld({ game: GAME, lazy: LAZY });
  z.setup(lazySetup(base, 10));
  let s = 12345;
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const rates = base.num.need.dec.flat().concat(base.num.need.zero);
  const cases = Number(arg('--cases', '3000'));
  let bad = 0, steps = 0, fuelJump = 0, viaZero = 0;
  const t0 = performance.now();
  for (let i = 0; i < cases; i++) {
    const x = i % 7 === 0 ? rnd() * 100 : Math.round(rnd() * 10000) / 100; // any double, or one written with two decimals
    const c = i % 5 === 4 ? toD(rnd() * 0.2 + 1e-9) : rates[i % rates.length];
    const n = i % 3 === 0 ? Math.floor(rnd() * 30) : Math.floor(rnd() * 20000);
    let v = x;
    const cv = doubleOf(c);
    for (let k = 0; k < n; k++) { v = v - cv; if (!(v > 0)) { v = 0; break; } }
    // lazy.era's jump, in the box (the view `check` with n = 0 steps one at a time: only the jump is asked)
    const r = z.view('check', { c, n: 0, x: toD(x) });
    const j = z.view('jumpOnly', { c, n, x: toD(x) });
    if (r.ending !== 0 || j.ending !== 0) throw new Error('the box ended ' + j.ending + ' ' + j.text);
    if (doubleOf(j.result) !== v) { bad++; if (bad < 5) console.log(`  DIFFERENT: x ${x}, rate ${cv}, n ${n}: the jump ${doubleOf(j.result)}, one at a time ${v}`); }
    if (v === 0) viaZero++;
    steps += n; fuelJump += j.fuel;
  }
  console.log(`\n1. the jump against JavaScript's own doubles: ${f0(cases)} cases (${f0(steps)} ticks of decay in all, ${f0(viaZero)} reaching 0), ${bad === 0 ? 'every result equal, bit for bit' : bad + ' DIFFERENT'}; a jump costs ${f0(fuelJump / cases)} fuel on average, its view's fixed cost included (${Math.round(performance.now() - t0)} ms)`);
  if (bad) process.exitCode = 1;
}

// ---------------------------------------------------------------- the idle region: needs high, no order
function idleSetup(nLands) {
  const setup = regionSetup(10, nLands);
  const per = new Map();
  const units = setup.units.map((u) => {
    const i = per.get(u[3]) || 0;
    per.set(u[3], i + 1);
    const row = u.slice();
    row[9] = [toD(70 + ((i * 7) % 25)), toD(75 + ((i * 5) % 23)), toD(60 + ((i * 3) % 31))];
    return row;
  });
  return { ...setup, units };
}

// ---------------------------------------------------------------- 2. beside the game's own tick
{
  const setup = idleSetup(lands), T = 1600, share = 10000000;
  const g = new GameWorld({ game: GAME, share });
  if (g.setup({ ...setup, n: 1, share }).ending !== 0) throw new Error('setup');
  const z = new LazyWorld({ game: GAME, lazy: LAZY });
  const zs = z.setup(lazySetup(setup, 1));
  const owned = setup.owners.map((o, p) => (o ? p : -1)).filter((p) => p >= 0);
  const predicted = new Map();
  for (const p of owned) for (const u of z.view('at', { p, t: 0 }).result) predicted.set(u.id, u.wake);
  const first = new Map();
  let compared = 0, differ = 0, fuelReal = 0;
  for (let t = 1; t <= T; t++) {
    const r = g.tick(t);
    fuelReal += r.fuel;
    const us = g.units();
    for (const u of us.values()) if (u.cr && u.cr.k && !first.has(u.id)) first.set(u.id, t);
    if (t % 97 === 0) for (const p of owned) for (const v of z.view('at', { p, t }).result) {
      const u = us.get(v.id);
      if (first.has(v.id)) continue; // once a unit is in care the tick restores its needs: the lazy state is no longer its story
      compared++;
      if (canon(u.nd) !== canon(v.nd)) { differ++; if (differ < 4) console.log(`  DIFFERENT at tick ${t}, ${v.id}: tick ${canon(u.nd)}, lazy ${canon(v.nd)}`); }
    }
  }
  let same = 0, other = 0, beyond = 0;
  const off = [];
  for (const [id, w] of predicted) {
    if (first.has(id)) { if (first.get(id) === w) same++; else { other++; off.push(`${id}: the tick ${first.get(id)}, lazy ${w}`); } }
    else if (w > T) beyond++; else { other++; off.push(`${id}: the tick never, lazy ${w}`); }
  }
  console.log(`\n2. ${lands} lands of 10 idle settlers beside the game's own tick, ${f0(T)} ticks: needs read from the lazy state at every 97th tick, ${f0(compared)} units compared while not yet in care, ${differ === 0 ? 'all equal to the tick\'s, bit for bit' : differ + ' DIFFERENT'}`);
  console.log(`   the tick a unit first looks after a need: ${same} of ${predicted.size} units at the tick the lazy rule gave at setup, ${beyond} after the ${f0(T)} ticks in both, ${other} otherwise${off.length ? ' (' + off.slice(0, 6).join('; ') + ')' : ''}; the lazy rule's first wake: tick ${zs.result.wake}`);
  if (differ || other) process.exitCode = 1;
}

// ---------------------------------------------------------------- 3. both ways, fuel and milliseconds
const cases = [];
for (const l of [1, lands, 9]) for (let i = 0; i < 3; i++) cases.push({ name: String(l), setup: idleSetup(l), n: 10, ticks: 1000, share: 10000000, lazy: LAZY });
function table(engine, rs) {
  console.log(`\n3. ${engine}: idle settlers, 10 ticks a block, 100 blocks (the median of 3 runs)`);
  console.log('| lands | units | the game\'s tick: fuel a block | ms a block | written a block (characters) | lazy: fuel a block asleep | ms a block asleep | written in 100 blocks | blocks asleep | the tick / lazy: fuel, ms |');
  console.log('|---|---|---|---|---|---|---|---|---|---|');
  for (const l of [...new Set(rs.map((r) => r.name))]) {
    const m = rs.filter((r) => r.name === l);
    if (m[0].refused) { console.log(`| ${l} | refused ${m[0].refused} |`); continue; }
    if (!m.every((x) => x.real.ok && x.lazy.ok)) { console.log(`| ${l} | A RUN DID NOT END OK |`); process.exitCode = 1; continue; }
    const a = m[0], rms = median(m.map((x) => x.real.ms)), zms = median(m.map((x) => x.lazy.msAll / x.blocks));
    console.log(`| ${l} | ${a.units} | ${f0(a.real.fuel)} | ${f2(rms)} | ${f0(a.real.chars)} | ${f0(a.lazy.fuelAsleep)} | ${zms.toFixed(3)} | ${f0(a.lazy.charsAll)} | ${a.lazy.asleep} of ${a.blocks} | ${f0(a.real.fuelAll / a.lazy.fuelAll)} times, ${zms > 0 ? f0(rms / zms) + ' times' : 'below the clock'} |`);
  }
}
if (engines.includes('node')) table('node ' + process.version, cases.map((c) => idleCase({ ...c, game: GAME })));
const br = await inBrowsers(engines.filter((e) => e !== 'node'), { idle: cases });
for (const [e, r] of Object.entries(br)) { if (r.failed) console.log(`${e}: FAILED ${r.failed}`); else table(e, r.idle); }

// what waking costs: every unit of a land brought to now and its next wake found (the view `at`)
{
  const setup = idleSetup(1);
  const z = new LazyWorld({ game: GAME, lazy: LAZY });
  z.setup(lazySetup(setup, 10));
  const r = z.view('at', { p: 0, t: 900 });
  console.log(`\nwaking: the needs of a land's 10 settlers brought 900 ticks forward and each one's next care found: ${f0(r.fuel)} fuel, ${f2(r.ms)} ms (Node)`);
}
