// Runs the samples (and the realm evidence) in the cached Chromium and Firefox of playwright-core,
// and in Node, and writes results/<engine>.json.   node browsers.mjs [--no-bench]
// The local server listens on a port the system picks (never 3000) and is closed at the end.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { runAll } from './samples.js';
import { realmEvidence } from './realm-evidence.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const noBench = process.argv.includes('--no-bench');
const ms = noBench ? 1 : 1000;
fs.mkdirSync(path.join(here, 'results'), { recursive: true });
const save = (name, data) => fs.writeFileSync(path.join(here, 'results', name + '.json'), JSON.stringify(data, null, 1) + '\n');

const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.join(here, rel);
  if (rel === '/page.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>box study</title>'); return; }
  if (!file.startsWith(here + path.sep) || !/^\/(box|samples|realm-evidence)\.js$|^\/programs\/[a-z0-9.-]+\.js$/.test(rel) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/javascript' });
  res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
if (port === 3000) throw new Error('port 3000 is not ours');
const base = `http://127.0.0.1:${port}`;

const load = async (name) => fs.readFileSync(path.join(here, 'programs', name), 'utf8');
const node = await runAll(load, ms);
node.engine = 'node ' + process.version + ' (v8 ' + process.versions.v8 + ')';
node.realm = realmEvidence();
node.load = os.loadavg();
save('node', node);
console.log('node done');

const pw = await import('playwright-core');
const cache = path.join(os.homedir(), '.cache/ms-playwright');
const dirs = fs.existsSync(cache) ? fs.readdirSync(cache) : [];
try {
  for (const engine of ['chromium', 'firefox']) {
    const tries = [];
    if (engine === 'chromium') {
      for (const d of dirs.filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
        const exe = path.join(cache, d, 'chrome-linux64/chrome');
        if (fs.existsSync(exe)) tries.push({ executablePath: exe });
      }
    }
    tries.push({});
    let browser = null, last = null;
    for (const t of tries) { try { browser = await pw[engine].launch({ headless: true, ...t }); break; } catch (e) { last = e; } }
    if (!browser) { console.log(`${engine}: SKIPPED (${String(last && last.message).split('\n')[0]})`); continue; }
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(300000);
      await page.goto(base + '/page.html');
      const result = await page.evaluate(async (benchMs) => {
        const m = await import('/samples.js');
        const e = await import('/realm-evidence.js');
        const load = async (name) => (await fetch('/programs/' + name)).text();
        const r = await m.runAll(load, benchMs);
        r.realm = e.realmEvidence();
        r.userAgent = navigator.userAgent;
        return r;
      }, ms);
      result.engine = engine + ' ' + browser.version();
      result.load = os.loadavg();
      save(engine, result);
      console.log(engine + ' ' + browser.version() + ' done');
    } finally { await browser.close(); }
  }
} finally { server.close(); }
