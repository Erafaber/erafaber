// node blockchain/game/measure-lands.mjs [--engines node,chromium] [--quick]
// The measurement of delivery chain-lands (blockchain/game/MEASURE.md, "A land as a program"): 24 lands of 3, 10 and 12 settlers working, each a
// copy of chain.land in the box, 20 blocks of 10 ticks: fuel of a turn and what it goes to, keys and characters read and written, a land's
// state, and with a whole run the time of a turn and of the block of 24 lands, in Node and in the cached Chromium, each in a worker and one
// after the other; then the recorded scenario on the chain (test/lands-head.json) in both. --quick: fuel alone, on threads, in seconds.
// Serves blockchain/ read-only on a port the system picks (never 3000).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { runJobs } from '../test/job-pool.mjs';
import { landsInput, HEAD } from '../test/lands-record.mjs';
import { landsSummary } from '../test/lands-programs.js';
import { ed25519 } from '../src/crypto.js';
import { landsCase, withPieces } from './lands-core.js';
import { setupOf, crowd } from './situations.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const quick = process.argv.includes('--quick'), at = process.argv.indexOf('--engines');
const engines = quick ? [] : (at > 0 ? process.argv[at + 1] : 'node,chromium').split(',');
const { texts, given } = landsInput();
const cases = [3, 10, 12].map((n) => { const s = crowd(n, { work: true }); return { name: `24 lands of ${n}`, ...texts, setup: setupOf(s.world, s.owners, 1, undefined, { work: true }), ticks: 10, blocks: 20 }; });

const f0 = (x) => Math.round(x).toLocaleString('en-US'), f2 = (x) => (x < 10 ? x.toFixed(2) : x.toFixed(1));
const median = (l) => l.slice().sort((a, b) => a - b)[l.length >> 1], both = (l, f = f0) => `${f(median(l))} / ${f(Math.max(...l))}`;
const of = (r, k) => r.turns.map((t) => t[k]);
function printFuel(results, pieces) {
  console.log('| case | fuel of a turn: median / worst | the block of 24 lands: median / worst | read: keys, characters (median) | written: keys, characters | land 0: keys, characters (of its walk grid) | an order: mean / worst | a craft | a land\'s first turn | turns of fewer ticks |');
  console.log('|---|---|---|---|---|---|---|---|---|---|');
  for (const r of results) {
    const blocks = Array.from({ length: r.turns.length / 24 }, (_, b) => r.turns.slice(24 * b, 24 * b + 24).reduce((n, t) => n + t.fuel, 0));
    console.log(`| ${r.name} | ${both(of(r, 'fuel'))} | ${both(blocks)} | ${median(of(r, 'readKeys'))}, ${f0(median(of(r, 'readChars')))} | ${median(of(r, 'keys'))}, ${f0(median(of(r, 'chars')))} | ${r.state.keys}, ${f0(r.state.chars)} (${r.state.gridKeys}, ${f0(r.state.gridChars)}) | ${f0(r.orders.fuel / r.orders.count)} / ${f0(r.orders.worst)} | ${f0(r.crafts.fuel / r.crafts.count)} | ${f0(r.begin)} | ${r.late} of ${r.turns.length} |`);
  }
  console.log('\nwhat a turn\'s fuel goes to, the mean of all turns: | reading the land | taking orders | path searches | the units\' ticks | writing it |\n|---|---|---|---|---|---|');
  for (const r of pieces) console.log(`| ${r.name} | ${['load', 'orders', 'search', 'tick', 'end'].map((k) => f0(r.turns.reduce((n, t) => n + t.m[k], 0) / r.turns.length)).join(' | ')} |`);
}
function printTimes(engine, results) {
  console.log(`\n== ${engine}\n| case | ms of a turn: median / worst | ms of the block of 24 lands on one computer: median / worst |\n|---|---|---|`);
  // the first block, where the code is still cold, is left out
  for (const r of results) console.log(`| ${r.name} | ${both(of({ turns: r.turns.slice(24) }, 'ms'), f2)} | ${both(r.blocks.slice(1), f2)} |`);
}
let failed = false;
function printScenario(engine, r) {
  const old = JSON.parse(fs.readFileSync(HEAD, 'utf8')), same = r.failed.length === 0 && ['height', 'hash', 'state', 'heads'].every((k) => r[k] === old[k]);
  console.log(`the recorded scenario in ${engine}: ${same ? 'the recorded head' : 'DIFFERENT: ' + JSON.stringify(r).slice(0, 600)}`);
  if (!same) failed = true;
}

const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(root, rel);
  if (rel === '/page.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><meta charset="utf-8"><title>lands measure</title>'); return; }
  if (!/^\/(src|game|test)\/[A-Za-z0-9_-]+\.js$/.test(rel) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/javascript' });
  res.end(fs.readFileSync(file));
});
async function launch() {
  const pw = await import('playwright-core'), cache = path.join(os.homedir(), '.cache/ms-playwright'), tries = [];
  if (process.env.ERAFABER_CHROMIUM) tries.push({ executablePath: process.env.ERAFABER_CHROMIUM });
  for (const d of (fs.existsSync(cache) ? fs.readdirSync(cache) : []).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) tries.push({ executablePath: path.join(cache, d, 'chrome-linux64/chrome') });
  let last = null;
  for (const t of [...tries, {}]) { try { return await pw.chromium.launch({ headless: true, ...t }); } catch (e) { last = e; } }
  throw last;
}
const inPage = (job) => new Promise((resolve) => {
  const w = new Worker('/game/lands-worker.js', { type: 'module' });
  w.onmessage = (e) => { w.terminate(); resolve(e.data); };
  w.onerror = (e) => { w.terminate(); resolve({ failed: 'worker error: ' + (e.message || 'unknown') }); };
  w.postMessage(job);
});

const jobs = [...cases, ...cases.map((c) => ({ ...c, land: withPieces(c.land, '+') }))];
const fuel = await runJobs(new URL('./lands-measure-jobs.mjs', import.meta.url), jobs);
printFuel(fuel.slice(0, 3), fuel.slice(3));
const digest = (list) => JSON.stringify(list.map((r) => [r.turns.map((t) => [t.fuel, t.ticks, t.chars]), r.state]));
const check = (engine, results) => { if (digest(results) !== digest(fuel.slice(0, 3))) { console.log(engine + ': the fuel is NOT the same'); failed = true; } else console.log(engine + ': the same fuel, ticks and bytes in every turn'); };
if (engines.includes('node')) {
  const results = cases.map(landsCase);
  printTimes('node ' + process.version, results); check('node', results);
  printScenario('node', await landsSummary(ed25519, { texts, given }));
}
if (engines.includes('chromium')) {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  if (server.address().port === 3000) throw new Error('port 3000 is not ours');
  let browser = null;
  try {
    browser = await launch();
    const page = await browser.newPage();
    page.setDefaultTimeout(600000);
    await page.goto(`http://127.0.0.1:${server.address().port}/page.html`);
    const r = await page.evaluate(inPage, { cases });
    if (r.failed) throw new Error(r.failed);
    printTimes('chromium ' + browser.version(), r.cases); check('chromium', r.cases);
    const s = await page.evaluate(inPage, { scenario: { texts, given } });
    if (s.failed) throw new Error(s.failed);
    printScenario('chromium', s.summary);
  } catch (e) { console.log('chromium: FAILED ' + String(e && e.message).slice(0, 600)); failed = true; } finally { if (browser) await browser.close(); server.close(); }
}
console.log(`\nmachine: ${os.cpus()[0].model.trim()}, ${os.cpus().length} threads, load ${os.loadavg().map((x) => x.toFixed(2)).join(' ')}`);
process.exitCode = failed ? 1 : 0;
