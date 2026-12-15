// node run.mjs --out DIR [--parts attacks,trade,worker,instances,speed] [--heavy] [--engines node,chromium,firefox]
// Runs suite.js in Node, Chromium and Firefox (the browsers playwright-core already has cached;
// nothing is downloaded) and writes DIR/<engine>.json. Serves blockchain/study/ read-only on a
// port the system picks (never 3000) and closes the server at the end.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { suite } from './suite.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const study = path.join(here, '..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const outDir = arg('--out');
if (!outDir) throw new Error('--out DIR is required');
fs.mkdirSync(outDir, { recursive: true });
const parts = arg('--parts', 'attacks,trade,worker,instances,speed').split(',');
const engines = arg('--engines', 'node,chromium,firefox').split(',');
const heavy = process.argv.includes('--heavy');
const suffix = heavy ? '-heavy' : '';
const save = (name, data) => fs.writeFileSync(path.join(outDir, name + suffix + '.json'), JSON.stringify(data, null, 1) + '\n');
const load = () => os.loadavg().map((x) => x.toFixed(2)).join(' ');

const ALLOWED = /^\/(compare|own-language|wasm|js-subset)\/[A-Za-z0-9._\/-]+\.(js|era|txt)$/;
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (rel === '/compare/page.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><meta charset="utf-8"><title>box comparison</title>'); return; }
  const file = path.join(study, rel);
  if (!ALLOWED.test(rel) || rel.includes('..') || !file.startsWith(study + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': rel.endsWith('.js') ? 'text/javascript' : 'text/plain; charset=utf-8' });
  res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
if (port === 3000) throw new Error('port 3000 is not ours');
const base = `http://127.0.0.1:${port}`;

try {
  if (engines.includes('node')) {
    const before = load();
    const r = await suite({
      parts, heavy,
      load: async (name) => fs.readFileSync(path.join(here, name), 'utf8'),
      worker: () => new Promise((resolve, reject) => { const w = new Worker(new URL('./stack-worker.js', import.meta.url)); w.once('message', resolve); w.once('error', reject); }),
    });
    r.engine = 'Node ' + process.version; r.load = before + ' -> ' + load();
    save('node', r);
    console.log('node done');
  }
  const pw = await import('playwright-core');
  for (const engine of ['chromium', 'firefox']) {
    if (!engines.includes(engine)) continue;
    let browser;
    try { browser = await pw[engine].launch({ headless: true }); } catch (e) { console.log(`${engine}: SKIPPED (${String(e.message).split('\n')[0]})`); continue; }
    const before = load();
    let r;
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(900000);
      await page.goto(base + '/compare/page.html');
      r = await page.evaluate(async ({ parts, heavy }) => {
        const m = await import('/compare/suite.js');
        return m.suite({
          parts, heavy,
          load: async (name) => (await fetch('/compare/' + name)).text(),
          worker: () => new Promise((resolve, reject) => { const w = new Worker('/compare/stack-worker.js', { type: 'module' }); w.onmessage = (e) => resolve(e.data); w.onerror = (e) => reject(new Error(e.message || 'worker failed')); }),
        });
      }, { parts, heavy });
    } catch (e) {
      r = { failed: String(e && e.message).split('\n')[0] };
    }
    r.engine = engine + ' ' + browser.version(); r.load = before + ' -> ' + load();
    save(engine, r);
    console.log(engine + ' ' + browser.version() + (r.failed ? ' FAILED: ' + r.failed : ' done'));
    await browser.close().catch(() => {});
  }
} finally { server.close(); }
