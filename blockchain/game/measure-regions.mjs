// node blockchain/game/measure-regions.mjs [--engines node,chromium] [--quick] [--out FILE]
// The measurement of delivery chain-game-regions (blockchain/game/MEASURE.md, "Regions"): the World run by region in one
// node (load.js GameWorld 'regions': each tick planned, then every group's tick a run of its own on k shares of a region).
// The working worlds of MEASURE.md cut down to one land of 10 (as the scale study's region), w(a) and w(b) whole, at 10
// ticks a block; guard-raid a tick a block (the worst tick of a pair of regions joined by the raid). For each: the fuel
// of a block (every run summed), the worst run, the share a region needs (Node: the smallest, in steps of 10,000, on
// which every run of every block ends its tick), the reads and writes of land 0's runs in a block, land 0's state (raw
// and deflated, its own things apart from its walk grid), and the time to take that state in and hash it as a juror
// handed it would. In Node and in the cached Chromium (playwright-core, as measure.mjs launches it), each in a worker.
// Serves blockchain/ read-only on a port the system picks (never 3000).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { regionCase, spread } from './measure-core.js';
import { situation, setupOf, crowd } from './situations.mjs';
import { fixtureFile } from './record.mjs';
import { regionOf } from './load.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const quick = process.argv.includes('--quick');
const engines = arg('--engines', quick ? 'node' : 'node,chromium').split(',');
const outFile = arg('--out', null);
const GAME = fs.readFileSync(path.join(here, 'game.era'), 'utf8');
const SHARE = 10000000;

// the inputs, from the game: w(a), w(b) (MEASURE.md), one land of 10 (w(b) cut down to land 0 and its nodes)
const work = (n) => { const s = crowd(n, { work: true }); return setupOf(s.world, s.owners, 1, SHARE, { work: true }); };
const wa = work(3), wb = work(10);
function cutTo(setup, lands) {
  const keep = new Set(lands), out = { ...setup };
  out.owners = setup.owners.map((o, p) => (keep.has(p) ? o : ''));
  out.units = setup.units.filter((u) => keep.has(u[3]));
  out.plots = setup.plots.filter((pl) => keep.has(pl.p));
  out.nodes = setup.nodes.filter((n) => keep.has(regionOf(setup.num, n[0], n[1])));
  out.rs = setup.rs.filter((r) => keep.has(regionOf(setup.num, r[3], r[4])));
  out.stock = setup.stock.map((s, p) => (keep.has(p) ? s : {}));
  return out;
}
const one = cutTo(wb, [0]);
const gr = situation('guard-raid'), grFx = JSON.parse(fs.readFileSync(fixtureFile('guard-raid'), 'utf8'));
const blocks = quick ? 3 : 20;
const cases = [
  { name: 'one land of 10, working', setup: one, n: 10, blocks, share: SHARE, plan: 'working', focus: 0 },
  { name: 'w(a): 24 lands of 3, working', setup: wa, n: 10, blocks, share: SHARE, plan: 'working', focus: 0 },
  { name: 'w(b): 24 lands of 10, working', setup: wb, n: 10, blocks, share: SHARE, plan: 'working', focus: 0 },
];
if (!quick) cases.push({ name: 'guard-raid, a tick a block', setup: setupOf(gr.world, gr.owners, 1, SHARE), n: 1, blocks: grFx.ticks, share: SHARE, plan: 'replay', orders: grFx.orders, focus: 7 });

/** The smallest share of a region (steps of 10,000) on which every run of every block ends its tick (Node). */
function shareNeeded(c, top) {
  const holds = (share) => { const r = regionCase({ ...c, share, game: GAME, focus: undefined }); return !r.refused && r.blocks.every((b) => b.ending === 0 && b.ok === c.n); };
  let lo = 0, hi = Math.ceil(top / 10000) * 10000;
  while (!holds(hi)) hi *= 2;
  while (hi - lo > 10000) { const mid = Math.round((lo + hi) / 20000) * 10000; if (holds(mid)) hi = mid; else lo = mid; }
  return hi;
}

const ALLOWED = /^\/(src|game)\/[A-Za-z0-9._/-]+\.(js|json|era)$/;
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (rel === '/page.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><meta charset="utf-8"><title>regions measure</title>'); return; }
  const file = path.join(root, rel);
  if (!ALLOWED.test(rel) || rel.includes('..') || !file.startsWith(root + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': rel.endsWith('.js') ? 'text/javascript' : rel.endsWith('.json') ? 'application/json' : 'text/plain; charset=utf-8' });
  res.end(fs.readFileSync(file));
});
function chromium() {
  const cache = path.join(os.homedir(), '.cache/ms-playwright'), tries = [];
  if (process.env.ERAFABER_CHROMIUM) tries.push({ executablePath: process.env.ERAFABER_CHROMIUM });
  for (const d of (fs.existsSync(cache) ? fs.readdirSync(cache) : []).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
    const exe = path.join(cache, d, 'chrome-linux64/chrome');
    if (fs.existsSync(exe)) tries.push({ executablePath: exe });
  }
  return tries.concat([{}]);
}
async function inPage(j) {
  return new Promise((resolve) => {
    const w = new Worker('/game/measure-worker.js', { type: 'module' });
    w.onmessage = (e) => { w.terminate(); resolve(e.data); };
    w.onerror = (e) => { w.terminate(); resolve({ failed: 'worker error: ' + (e.message || 'unknown') }); };
    w.postMessage(j);
  });
}

const f0 = (x) => Math.round(x).toLocaleString('en-US');
const f2 = (x) => (x < 10 ? x.toFixed(2) : x.toFixed(1));
const report = {};
function print(engine, results) {
  console.log(`\n== ${engine}`);
  console.log('| case | units | fuel a block: median / worst | the worst run (counted) | groups, largest | ms a block: median / worst | memory of a run, worst |');
  console.log('|---|---|---|---|---|---|---|');
  for (const r of results) {
    if (r.refused) { console.log(`| ${r.name} | refused: ${r.refused} |`); continue; }
    const b = r.blocks.slice(r.n === 1 ? 0 : 1), fuel = spread(b.map((x) => x.fuel)), ms = spread(b.map((x) => x.ms));
    console.log(`| ${r.name} | ${r.units} | ${f0(fuel.median)} / ${f0(fuel.worst)} | ${f0(Math.max(...b.map((x) => x.worst)))} (${f0(Math.max(...b.map((x) => x.counted)))}) | ${Math.max(...b.map((x) => x.groups))} | ${f2(ms.median)} / ${f2(ms.worst)} | ${f0(Math.max(...b.map((x) => x.memory)))} |`);
  }
  console.log('\nland 0 (region 0) | its runs a block: fuel median / worst (counted) | reads: keys, characters median / worst | writes: keys, characters median / worst | its state: keys, characters (its own; the walk grid\'s keys) | deflated | taken in and hashed (ms)');
  for (const r of results) {
    if (r.refused || !r.region) continue;
    const b = r.blocks.slice(r.n === 1 ? 0 : 1), fo = b.map((x) => x.focus);
    const rk = spread(fo.map((x) => x.readKeys)), rc = spread(fo.map((x) => x.readChars)), wk = spread(fo.map((x) => x.writeKeys)), wc = spread(fo.map((x) => x.writeChars)), fu = spread(fo.map((x) => x.fuel));
    const deflated = zlib.deflateRawSync(Buffer.from(r.region.text)).length;
    console.log(`| ${r.name} | ${f0(fu.median)} / ${f0(fu.worst)} (${f0(Math.max(...fo.map((x) => x.counted)))}) | ${f0(rk.median)}, ${f0(rc.median)} / ${f0(rc.worst)} | ${f0(wk.median)}, ${f0(wc.median)} / ${f0(wc.worst)} | ${f0(r.region.keys)}, ${f0(r.region.chars)} (${f0(r.region.own)}; ${f0(r.region.grid)}) | ${f0(deflated)} | ${f2(r.region.loadMs)} |`);
  }
  const g = results.find((r) => r.pair && r.pair.rs);
  if (g) console.log(`\nthe worst run of a pair of regions joined: ${f0(g.pair.fuel)} fuel (counted ${f0(g.pair.f)}), regions ${g.pair.rs.join(' + ')} (${g.name})`);
  report[engine] = results.map(({ region, ...r }) => ({ ...r, region: region ? { ...region, text: undefined } : undefined }));
}

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
if (port === 3000) throw new Error('port 3000 is not ours');
let failed = false;
try {
  if (engines.includes('node')) {
    const results = cases.map((c) => regionCase({ ...c, game: GAME }));
    print('node ' + process.version, results);
    if (!quick) {
      console.log('\nthe share a region needs (a group of k regions is given k), the smallest in steps of 10,000 on which every run of every block ends its tick (fuel is the same in every engine):');
      for (const c of cases.slice(0, 3)) {
        const r = results.find((x) => x.name === c.name), top = Math.max(...r.blocks.map((b) => b.counted));
        const need = shareNeeded(c, top);
        console.log(`| ${c.name} | ${c.n} ticks a block | the worst run counted ${f0(top)} | share needed ${f0(need)} (a block: ${c.n} runs) |`);
        report.need = { ...(report.need || {}), [c.name]: need };
      }
    }
  }
  if (engines.includes('chromium')) {
    const pw = await import('playwright-core');
    let browser = null, last = null;
    for (const t of chromium()) { try { browser = await pw.chromium.launch({ headless: true, ...t }); break; } catch (e) { last = e; } }
    if (!browser) { console.log(`chromium: FAILED to launch (${String(last && last.message).split('\n')[0]})`); failed = true; } else {
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(1800000);
        await page.goto(`http://127.0.0.1:${port}/page.html`);
        const r = await page.evaluate(inPage, { regions: cases });
        if (r.failed) { console.log('chromium: FAILED ' + r.failed.split('\n')[0]); failed = true; } else print(`chromium ${browser.version()}`, r.regions);
      } catch (e) { console.log(`chromium: FAILED ${String(e && e.message).split('\n')[0]}`); failed = true; } finally { await browser.close().catch(() => {}); }
    }
  }
} finally { server.close(); }
console.log(`\nmachine: ${os.cpus()[0].model.trim()}, ${os.cpus().length} threads, load ${os.loadavg().map((x) => x.toFixed(2)).join(' ')}`);
if (outFile) fs.writeFileSync(outFile, JSON.stringify(report));
process.exitCode = failed ? 1 : 0;
