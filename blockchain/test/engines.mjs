// node blockchain/test/engines.mjs [--engines node,chromium,firefox] [--no-price] [--speed] [--out FILE]
// Runs every conformance vector of blockchain/test/vectors/ in Node and in the cached Chromium and
// Firefox (playwright-core, as scripts/verify/ launches them; nothing is downloaded), in each
// browser through box-worker.js, the box in a worker of its own. Every vector runs twice, in its
// order and in reverse order, so that no result depends on what ran before. Fails on any
// difference of ending, reason, result bytes, fuel or digest: from the vectors' expectation, and
// so between engines. Then runs the price test in each engine (in a worker in the browsers) and
// fails if a price is over its factor (--speed: also the calls a second of the samples). Serves blockchain/ read-only on a port the system picks
// (never 3000) and closes it at the end.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { run } from '../src/box.js';
import { VECTOR_FILES, runVectors } from './vectors.js';
import { priceTest, samplesOf, speed } from './price-measure.js';
import { programFiles } from './build-vectors.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const engines = arg('--engines', 'node,chromium,firefox').split(',');
const withPrice = !process.argv.includes('--no-price');
const withSpeed = process.argv.includes('--speed');
const outFile = arg('--out', null);

const loadSets = () => VECTOR_FILES.map((f) => [f, JSON.parse(fs.readFileSync(path.join(here, 'vectors', f), 'utf8'))]);
const reversed = (sets) => sets.map(([f, vs]) => [f, [...vs].reverse()]).reverse();

// ---- the page and the files it may read
const ALLOWED = /^\/(src|test)\/[A-Za-z0-9._\/-]+\.(js|json|era)$/;
const PAGE = '<!doctype html><meta charset="utf-8"><title>box engines</title>';
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (rel === '/page.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PAGE); return; }
  const file = path.join(root, rel);
  if (!ALLOWED.test(rel) || rel.includes('..') || !file.startsWith(root + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  const type = rel.endsWith('.js') ? 'text/javascript' : rel.endsWith('.json') ? 'application/json' : 'text/plain; charset=utf-8';
  res.writeHead(200, { 'content-type': type });
  res.end(fs.readFileSync(file));
});

/** What the page does: the vectors through box-worker.js, both orders, then the price test in its own worker. */
async function inPage({ files, names, withPrice, withSpeed }) {
  const { runVectors, VECTOR_FILES } = await import('/test/vectors.js');
  const sets = [];
  for (const f of VECTOR_FILES) sets.push([f, await (await fetch('/test/vectors/' + f)).json()]);
  const worker = new Worker('/src/box-worker.js', { type: 'module' });
  let next = 0;
  const waiting = new Map();
  worker.onmessage = (e) => { const w = waiting.get(e.data.id); waiting.delete(e.data.id); w(e.data); };
  worker.onerror = (e) => { for (const w of waiting.values()) w({ defect: 'worker error: ' + (e.message || 'unknown') }); };
  const runOne = (source, input, budget) => new Promise((resolve, reject) => {
    const id = ++next;
    waiting.set(id, (m) => (m.defect ? reject(new Error(m.defect)) : resolve(m)));
    worker.postMessage({ id, op: 'run', source, input, budget });
  });
  const t0 = performance.now();
  const forward = await runVectors(sets, files, runOne);
  const backward = await runVectors(sets.map(([f, vs]) => [f, [...vs].reverse()]).reverse(), files, runOne);
  const vectorMs = performance.now() - t0;
  worker.terminate();
  let price = null, speed = null;
  if (withPrice) {
    const pw = new Worker('/test/price-worker.js', { type: 'module' });
    const m = await new Promise((resolve) => { pw.onmessage = (e) => resolve(e.data); pw.onerror = (e) => resolve({ failed: e.message || 'price worker error' }); pw.postMessage({ files, speed: withSpeed }); });
    pw.terminate();
    price = m.failed ? { failed: m.failed } : m.price;
    speed = m.speed || null;
  }
  return { forward, backward, vectorMs, price, speed, names };
}

function launchOptions(engine) {
  const cache = path.join(os.homedir(), '.cache/ms-playwright');
  const dirs = fs.existsSync(cache) ? fs.readdirSync(cache) : [];
  const tries = [];
  if (engine === 'chromium') {
    if (process.env.ERAFABER_CHROMIUM) tries.push({ executablePath: process.env.ERAFABER_CHROMIUM });
    for (const d of dirs.filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
      const exe = path.join(cache, d, 'chrome-linux64/chrome');
      if (fs.existsSync(exe)) tries.push({ executablePath: exe });
    }
  }
  tries.push({});
  return tries;
}

const report = {};
let failed = false;
const load = () => os.loadavg().map((x) => x.toFixed(2)).join(' ');
const summarize = (engine, r) => {
  const bad = [...r.forward.failures, ...r.backward.failures.map((f) => ({ ...f, id: f.id + ' (reverse order)' }))];
  console.log(`${engine}: ${r.forward.count + r.backward.count} runs (${r.forward.count} in each order), ${bad.length} vectors differ, ${(r.vectorMs / 1000).toFixed(1)} s`);
  for (const f of bad.slice(0, 20)) console.log(`  DIFFERENT ${f.file} "${f.id}": ${f.differences.join('; ')}`);
  if (bad.length) failed = true;
  if (r.price) {
    if (r.price.failed) { console.log(`  price test FAILED to run: ${r.price.failed}`); failed = true; } else {
      const w = r.price.worst;
      console.log(`  price test: ordinary ${r.price.ordinary.toFixed(2)} ns a unit; worst ${w.of} "${w.id}" ${w.ns.toFixed(2)} ns, ${w.ratio.toFixed(2)} times (factor ${r.price.factor}): ${r.price.passed ? 'holds' : 'FAILS'}`);
      for (const row of r.price.rows) if (row.ratio > r.price.factor) console.log(`    over the factor: ${row.of} "${row.id}" ${row.ratio.toFixed(2)}`);
      if (!r.price.passed) failed = true;
    }
  }
  if (r.speed) console.log('  calls a second: ' + Object.entries(r.speed).map(([k, v]) => `${k} ${Math.round(v.callsPerSecond).toLocaleString('en-US')}`).join(', '));
  report[engine] = { ...r, load: load() };
};

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
if (port === 3000) throw new Error('port 3000 is not ours');
const base = `http://127.0.0.1:${port}`;
try {
  const files = programFiles();
  if (engines.includes('node')) {
    const runOne = async (source, input, budget) => run(source, input, budget);
    const sets = loadSets();
    const t0 = performance.now();
    const forward = await runVectors(sets, files, runOne);
    const backward = await runVectors(reversed(sets), files, runOne);
    const vectorMs = performance.now() - t0;
    const fast = withPrice && withSpeed ? speed(files) : null; // before the price test runs other programs
    summarize('node ' + process.version, { forward, backward, vectorMs, price: withPrice ? priceTest(samplesOf(files)) : null, speed: fast });
  }
  const pw = await import('playwright-core');
  for (const engine of ['chromium', 'firefox']) {
    if (!engines.includes(engine)) continue;
    let browser = null, last = null;
    for (const t of launchOptions(engine)) { try { browser = await pw[engine].launch({ headless: true, ...t }); break; } catch (e) { last = e; } }
    if (!browser) { console.log(`${engine}: FAILED to launch (${String(last && last.message).split('\n')[0]})`); failed = true; continue; }
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(600000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.goto(base + '/page.html');
      const r = await page.evaluate(inPage, { files, names: VECTOR_FILES, withPrice, withSpeed });
      summarize(`${engine} ${browser.version()}`, r);
      if (errors.length) { console.log(`  page errors: ${errors.join('; ')}`); failed = true; }
    } catch (e) {
      console.log(`${engine}: FAILED ${String(e && e.message).split('\n')[0]}`); failed = true;
    } finally { await browser.close().catch(() => {}); }
  }
} finally { server.close(); }
if (outFile) fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
console.log(failed ? 'engines: FAILED' : 'engines: every vector gives the same ending, fuel, result and digest in ' + Object.keys(report).join(', ') + (withPrice ? '; the price test holds in each' : ''));
process.exitCode = failed ? 1 : 0;
