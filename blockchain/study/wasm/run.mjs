// Runs bench.js in Node, Chromium and Firefox and prints the tables of REPORT.md.
//   node blockchain/study/wasm/run.mjs [--ms 600] [--json FILE]
// Browsers: the ones playwright already has cached; the page is served from a local port chosen by the OS.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runAll } from './bench.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : dflt; };
const ms = Number(arg('--ms', 600));
const results = {};
const load = { before: os.loadavg().map((x) => x.toFixed(2)).join(' '), cpus: os.cpus().length, cpu: os.cpus()[0].model };

results[`Node ${process.version}`] = await runAll(ms);

const files = new Set(['box.js', 'programs.js', 'bench.js']);
const server = http.createServer((req, res) => {
  const name = req.url.slice(1);
  if (name === '') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><script type="module">import { runAll } from "./bench.js"; window.runAll = runAll;</script>'); return; }
  if (!files.has(name)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/javascript' });
  res.end(fs.readFileSync(path.join(here, name)));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
try {
  const pw = await import('playwright-core');
  for (const engine of ['chromium', 'firefox']) {
    let browser;
    try { browser = await pw[engine].launch({ headless: true }); } catch (e) { console.log(`${engine}: SKIPPED (${String(e.message).split('\n')[0]})`); continue; }
    try {
      const page = await browser.newPage();
      await page.goto(base);
      await page.waitForFunction(() => typeof window.runAll === 'function');
      results[`${engine[0].toUpperCase()}${engine.slice(1)} ${browser.version()}`] = await page.evaluate((m) => window.runAll(m), ms);
    } finally { await browser.close(); }
  }
} finally { server.close(); }
load.after = os.loadavg().map((x) => x.toFixed(2)).join(' ');

const engines = Object.keys(results);
const k = (x) => (x >= 1e6 ? (x / 1e6).toFixed(1) + ' M' : x >= 1e4 ? Math.round(x / 1e3) + ' k' : x >= 100 ? String(Math.round(x)) : x.toFixed(1));
console.log(`machine: ${load.cpu}, ${load.cpus} logical CPUs; load average before ${load.before}, after ${load.after}; ${ms} ms per measurement\n`);
console.log('| measure | ' + engines.join(' | ') + ' |\n|---|' + engines.map(() => '---:|').join(''));
const row = (label, f) => console.log(`| ${label} | ` + engines.map((e) => f(results[e].perf)).join(' | ') + ' |');
for (const [key, label] of [['p1', 'P1 craft'], ['p2_12', 'P2 needs N=12'], ['p2_1000', 'P2 needs N=1000'], ['p3', 'P3 path 64x64']]) {
  row(`${label}: box calls/s`, (p) => k(p[key].box));
  row(`${label}: plain JS calls/s (objects out)`, (p) => k(p[key].plain));
  row(`${label}: plain JS + JSON.stringify calls/s`, (p) => k(p[key].plainText));
  row(`${label}: box slower than plain JS by`, (p) => `${(p[key].plain / p[key].box).toFixed(1)}x (${(p[key].plainText / p[key].box).toFixed(1)}x with text)`);
  row(`${label}: fuel per call`, (p) => p[key].fuel);
  row(`${label}: fuel units/s`, (p) => k(p[key].fuelPerSec));
}
row('P4 runaway (10 M fuel): fuel units/s', (p) => k(p.p4.fuelPerSec));
row('compile P1 source to wasm, ms', (p) => p.compileMs.toFixed(2));
row('instantiate P1, ms', (p) => p.instantiateMs.toFixed(2));

console.log('\n| sample | result | fuel | SHA-256 (first 16 hex) | same in all |\n|---|---|---:|---|---|');
const first = results[engines[0]].digests;
let allSame = true;
first.forEach((d, i) => {
  const same = engines.every((e) => results[e].digests[i].digest === d.digest && results[e].digests[i].fuel === d.fuel);
  allSame &&= same;
  console.log(`| ${d.name} | \`${d.result}\` | ${d.fuel} | ${d.digest.slice(0, 16)} | ${same ? 'yes' : 'NO: ' + engines.map((e) => results[e].digests[i].digest.slice(0, 8)).join(' / ')} |`);
});
console.log(`\ndigests identical in ${engines.length} engines (${engines.join(', ')}): ${allSame ? 'YES' : 'NO'}`);
if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify({ load, results }, null, 1));
process.exit(allSame && engines.length === 3 ? 0 : 1);
