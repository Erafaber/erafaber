// node blockchain/study/scale/view/far.mjs [gather raid-work busy]
// Part 4 of REPORT.md: one level of the far view, prototyped on the recorded world. far.era's reading entry turns a
// region's state into a summary (36 cells and its units' cells); this runs it for every region at every block of a
// replay at 10 ticks a block and measures its fuel, time, size, how often it changes, and the level above it (one
// record a region, made from the summary by whoever looks).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { gameTicks, eraBlocks, stats, here } from './replay.mjs';
import { compiled, runView, median } from './core.js';
import { canon, parseCanon } from '../../../src/canon.js';
import { machine } from './engines.mjs';

const N = 10;
const names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const far = compiled(fs.readFileSync(path.join(here, 'far.era'), 'utf8'), 'far.era');
const z = (t) => zlib.deflateSync(Buffer.from(t), { level: 6 }).length;
const f0 = (x) => Math.round(x).toLocaleString('en-US');
/** The level above: one record a region from its summary: [dominant kind, built cells, units, owned]. */
const above = (s) => { const n = [0, 0, 0, 0, 0, 0]; for (const c of s.g) n[Math.floor(c / 10)]++; let k = 1; for (let i = 2; i < 6; i++) if (n[i] > n[k]) k = i; let u = 0; for (let i = 1; i < s.u.length; i += 2) u += s.u[i]; return [n[k] ? k : 0, n[5], u, s.o]; };
console.log(`machine: ${machine()}; Node ${process.version}`);
for (const name of names.length ? names : ['gather']) {
  const game = gameTicks(name);
  const last = new Map(), last2 = new Map(), lastStatic = new Map();
  const fuel = [], ms = [], size = [], sizeZ = [], changed = [], changed2 = [], changedStatic = [], full = [];
  let sample = null;
  const run = eraBlocks(name, N, game.orders, game.ticks, (g, b) => {
    const store = { get: (k) => g.state.get(k), scan: (p, a, n, x) => g.state.scan(p, a, n, x) };
    let c = 0, c2 = 0, cs = 0;
    for (let p = 0; p < 25; p++) {
      const t0 = performance.now();
      const r = runView(far, 'far', canon({ p }), { store, reach: { read: ['game/*'], write: [] }, name: 'chain.far' });
      ms.push(performance.now() - t0);
      fuel.push(r.fuel); size.push(r.result.length); sizeZ.push(z(r.result));
      const v = parseCanon(r.result), up = canon(above(v)), still = canon({ g: v.g, o: v.o });
      if (last.get(p) !== r.result) c++;
      if (last2.get(p) !== up) c2++;
      if (lastStatic.get(p) !== still) cs++;
      last.set(p, r.result); last2.set(p, up); lastStatic.set(p, still);
      if (b === 1) full.push(['u', 'b', 's', 'r'].map((x) => { const k = `game/${x}/${p}`, t = g.state.get(k); return t ? k.length + t.length : 0; }).reduce((a, x) => a + x, 0));
      if (p === 13) sample = r.result;
    }
    if (b > 1) { changed.push(c); changed2.push(c2); changedStatic.push(cs); }
  });
  const all = [...last.values()].join(''), all2 = [...last2.values()].join('');
  const sf = stats(fuel), sm = stats(ms), ss = stats(size);
  console.log(`\n${name}: ${run.states.length - 1} blocks of ${N} ticks, 25 regions, ${fuel.length} runs of far.era`);
  console.log(`a region's summary: fuel median ${f0(sf.median)}, most ${f0(sf.max)}; ms median ${sm.median.toFixed(3)}, p99 ${sm.p99.toFixed(3)}; ${f0(ss.median)} characters (most ${f0(ss.max)}), deflated alone ${f0(stats(sizeZ).median)}; the 25 together ${f0(all.length)} characters, deflated ${f0(z(all))} (${f0(z(all) / 25)} a region)`);
  console.log(`against the region's own state (units, parts, stock, nodes): ${f0(stats(full).median)} characters the median, so the summary is ${(ss.median / stats(full).median * 100).toFixed(1)} % of it`);
  console.log(`regions whose summary changed a block (of 25): mean ${stats(changed).mean.toFixed(2)}, most ${stats(changed).max}; without the units' cells (ground and buildings only): mean ${stats(changedStatic).mean.toFixed(3)}, most ${stats(changedStatic).max}`);
  console.log(`the level above (one record a region: [kind, built cells, units, owned]): ${f0(all2.length / 25)} characters a region, the 25 deflated ${f0(z(all2))}; regions whose record changed a block: mean ${stats(changed2).mean.toFixed(3)}, most ${stats(changed2).max}`);
  console.log(`land 13's summary at the end: ${sample}`);
}
