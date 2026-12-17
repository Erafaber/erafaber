// The study of regions (REPORT.md), the Node side: the setups of the game's measurement (blockchain/game
// situations.mjs: the real game, headless, read only to build the worlds) cut down to the lands of one region, the
// text of the game's programs, and small helpers. Nothing outside this folder is changed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { setupOf, crowd } from '../../../game/situations.mjs';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const chainRoot = path.join(here, '..', '..', '..');
export const GAME = fs.readFileSync(path.join(chainRoot, 'game', 'game.era'), 'utf8');

/** The program's own region of a point (game.era regionOf): the plot's cell with the wild strips after it. */
export function cellOf(num, x, z) {
  const W = num.world, ax = (v) => Math.min(W.grid - 1, Math.max(0, Math.floor((v - W.wild) / W.step)));
  return ax(z) * W.grid + ax(x);
}
/** A setup cut down to `lands`: their owners, units, parts, stations, stock and the nodes of their cells. */
export function cut(setup, lands) {
  const keep = new Set(lands);
  const out = { ...setup };
  out.owners = setup.owners.map((o, p) => (keep.has(p) ? o : ''));
  out.units = setup.units.filter((u) => keep.has(u[3]));
  out.plots = setup.plots.filter((pl) => keep.has(pl.p));
  out.nodes = setup.nodes.filter((n) => keep.has(cellOf(setup.num, n[0], n[1])));
  if (setup.rs) out.rs = setup.rs.filter((r) => keep.has(cellOf(setup.num, r[3], r[4])));
  if (setup.stock) out.stock = setup.stock.map((s, p) => (keep.has(p) ? s : {}));
  return out;
}
/** The regions measured: 1, 4 and 9 lands of the 5 x 5 test World (its centre plot, 12, is the crater: no 3 x 3 block
 * holds 9 lands, so the 9 are the two top rows without plot 4), and the whole World. */
export const REGIONS = { 1: [0], 4: [0, 1, 5, 6], 9: [0, 1, 2, 3, 5, 6, 7, 8, 9], 24: null };
const kept = new Map();
/** The working world of the measurement (MEASURE.md w(a), w(b), w(c)) with `perLand` settlers, whole. */
export function workSetup(perLand) {
  if (!kept.has(perLand)) { const s = crowd(perLand, { work: true }); kept.set(perLand, setupOf(s.world, s.owners, 1, undefined, { work: true })); }
  return kept.get(perLand);
}
export const regionSetup = (perLand, lands) => (REGIONS[lands] ? cut(workSetup(perLand), REGIONS[lands]) : workSetup(perLand));

export const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
export const worst = (xs) => xs.reduce((a, b) => Math.max(a, b), 0);
export const f0 = (x) => Math.round(x).toLocaleString('en-US');
export const f2 = (x) => (x < 10 ? x.toFixed(2) : x < 100 ? x.toFixed(1) : f0(x));
export const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
export const machine = () => `${os.cpus()[0].model.trim()}, ${os.cpus().length} threads, ${os.platform()} ${os.release()}, Node ${process.version}, load ${os.loadavg().map((x) => x.toFixed(2)).join(' ')}`;

// ---------------------------------------------------------------- the browsers (as blockchain/game/measure.mjs)
const ALLOWED = /^\/(src|game|study\/scale\/regions)\/[A-Za-z0-9._/-]+\.(js|json|era)$/;
function launchOptions(engine) {
  const cache = path.join(os.homedir(), '.cache/ms-playwright');
  const dirs = fs.existsSync(cache) ? fs.readdirSync(cache) : [];
  const tries = [];
  if (engine === 'chromium') for (const d of dirs.filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
    const exe = path.join(cache, d, 'chrome-linux64/chrome');
    if (fs.existsSync(exe)) tries.push({ executablePath: exe });
  }
  tries.push({});
  return tries;
}
/** Runs `job` in a worker (worker.js) of each engine named, one engine at a time: {engine name and version: result}. */
export async function inBrowsers(engines, job) {
  const out = {};
  if (!engines.length) return out;
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (rel === '/page.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><meta charset="utf-8"><title>regions</title>'); return; }
    const file = path.join(chainRoot, rel);
    if (!ALLOWED.test(rel) || rel.includes('..') || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': rel.endsWith('.js') ? 'text/javascript' : rel.endsWith('.json') ? 'application/json' : 'text/plain; charset=utf-8' });
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  if (port === 3000) throw new Error('port 3000 is not ours');
  try {
    const pw = await import('playwright-core');
    for (const engine of engines) {
      let browser = null, last = null;
      for (const t of launchOptions(engine)) { try { browser = await pw[engine].launch({ headless: true, ...t }); break; } catch (e) { last = e; } }
      if (!browser) { out[engine] = { failed: 'no launch: ' + String(last && last.message).split('\n')[0] }; continue; }
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(600000);
        await page.goto(`http://127.0.0.1:${port}/page.html`);
        out[`${engine} ${browser.version()}`] = await page.evaluate((j) => new Promise((resolve) => {
          const w = new Worker('/study/scale/regions/worker.js', { type: 'module' });
          w.onmessage = (e) => { w.terminate(); resolve(e.data); };
          w.onerror = (e) => { w.terminate(); resolve({ failed: 'worker error: ' + (e.message || 'unknown') }); };
          w.postMessage(j);
        }), job);
      } catch (e) { out[engine] = { failed: String(e && e.message).split('\n')[0] }; } finally { await browser.close().catch(() => {}); }
    }
  } finally { server.close(); }
  return out;
}
