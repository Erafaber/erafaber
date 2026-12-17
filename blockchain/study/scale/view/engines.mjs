// Runs a measurement of core.js in Node and in the cached Chromium and Firefox (playwright-core, launched as
// blockchain/game/measure.mjs launches them; nothing is downloaded), each browser's box in a worker of its own.
// Serves blockchain/src and this folder read-only on a port the system picks (never 3000). One engine at a time.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { measureFrame, measureGround } from './core.js';

export const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..', '..'); // blockchain/
export const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
export const enginesAsked = () => arg('--engines', 'node,chromium,firefox').split(',');
export const machine = () => `${os.cpus()[0].model.trim()}, ${os.cpus().length} threads, ${os.platform()} ${os.release()}, load ${os.loadavg().map((x) => x.toFixed(2)).join(' ')}`;

const ALLOWED = /^\/(src|study\/scale\/view)\/[A-Za-z0-9._-]+\.(js|era)$/;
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
function inPage(msg) {
  return new Promise((resolve) => {
    const w = new Worker('/study/scale/view/worker.js', { type: 'module' });
    w.onmessage = (e) => { w.terminate(); resolve(e.data); };
    w.onerror = (e) => { w.terminate(); resolve({ failed: 'worker error: ' + (e.message || 'unknown') }); };
    w.postMessage(msg);
  });
}
/** {engine name with its version: result} for the engines asked; a failed engine gives {failed}. */
export async function inEngines(what, job, engines = enginesAsked()) {
  const out = {};
  if (engines.includes('node')) {
    const text = (f) => fs.readFileSync(path.join(here, f), 'utf8');
    out['Node ' + process.version] = what === 'frame' ? measureFrame({ ...job, views: text('views.era') }) : measureGround({ ...job, ground: text('ground.era') });
  }
  const want = ['chromium', 'firefox'].filter((e) => engines.includes(e));
  if (!want.length) return out;
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (rel === '/page.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><meta charset="utf-8"><title>view study</title>'); return; }
    const file = path.join(root, rel);
    if (!ALLOWED.test(rel) || rel.includes('..') || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': rel.endsWith('.js') ? 'text/javascript' : 'text/plain; charset=utf-8' });
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  if (port === 3000) throw new Error('port 3000 is not ours');
  try {
    const pw = await import('playwright-core');
    for (const engine of want) {
      let browser = null, last = null;
      for (const t of launchOptions(engine)) { try { browser = await pw[engine].launch({ headless: true, ...t }); break; } catch (e) { last = e; } }
      if (!browser) { out[engine] = { failed: 'did not launch: ' + String(last && last.message).split('\n')[0] }; continue; }
      const name = engine[0].toUpperCase() + engine.slice(1) + ' ' + browser.version();
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(600000);
        await page.goto(`http://127.0.0.1:${port}/page.html`);
        out[name] = await page.evaluate(inPage, { what, job });
      } catch (e) { out[name] = { failed: String(e && e.message).split('\n')[0] }; } finally { await browser.close().catch(() => {}); }
    }
  } finally { server.close(); }
  return out;
}
