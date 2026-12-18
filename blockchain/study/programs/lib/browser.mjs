// The study's way into Chromium: the cached Playwright browser (nothing is downloaded), a server of blockchain/
// (read-only, a port the system picks, never 3000) and a call of one function of one module, in a worker of its own
// (as the box runs in a page) or on the page's main thread (the only thread the DevTools protocol's CPU throttle slows).
//
//   await withChromium({ flags, throttle }, async (call, version) => { const r = await call(module, fn, arg, { main }); })
//   module: a path under blockchain/ ('/study/fuel/lib/bench.js'); fn: an exported function of one argument (JSON in,
//   JSON out, may be async). throttle: Emulation.setCPUThrottlingRate's rate (main thread only). flags: V8 flags
//   (['--no-opt']), given to the browser as --js-flags.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { CHAIN } from './make-box.mjs';

const ALLOWED = /^\/(src|game|test|study\/programs)\/[A-Za-z0-9._/-]+\.(js|mjs|json|era)$/;
function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (rel === '/page.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><meta charset="utf-8"><title>programs study</title>'); return; }
    const file = path.join(CHAIN, rel);
    if (!ALLOWED.test(rel) || rel.includes('..') || !file.startsWith(CHAIN + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': /\.m?js$/.test(rel) ? 'text/javascript' : rel.endsWith('.json') ? 'application/json' : 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    res.end(fs.readFileSync(file));
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}
function executables() {
  const cache = path.join(os.homedir(), '.cache/ms-playwright'), tries = [];
  if (process.env.ERAFABER_CHROMIUM) tries.push({ executablePath: process.env.ERAFABER_CHROMIUM });
  for (const d of (fs.existsSync(cache) ? fs.readdirSync(cache) : []).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
    const exe = path.join(cache, d, 'chrome-linux64/chrome');
    if (fs.existsSync(exe)) tries.push({ executablePath: exe });
  }
  return tries.concat([{}]);
}
async function inWorker(j) {
  return new Promise((resolve) => {
    const w = new Worker('/study/programs/lib/worker.js', { type: 'module' });
    w.onmessage = (e) => { w.terminate(); resolve(e.data); };
    w.onerror = (e) => { w.terminate(); resolve({ failed: 'worker error: ' + (e.message || 'unknown') }); };
    w.postMessage(j);
  });
}
async function onMain(j) {
  try { const m = await import(j.module); return { ok: await m[j.fn](j.arg) }; } catch (e) { return { failed: String(e && e.stack || e) }; }
}

export async function withChromium({ flags = [], throttle = 0 } = {}, body) {
  const pw = await import('playwright-core');
  const server = await serve();
  const port = server.address().port;
  if (port === 3000) { server.close(); throw new Error('port 3000 is not ours'); }
  let browser = null, last = null;
  const args = flags.length ? ['--js-flags=' + flags.join(' ')] : [];
  for (const t of executables()) { try { browser = await pw.chromium.launch({ headless: true, args, ...t }); break; } catch (e) { last = e; } }
  if (!browser) { server.close(); throw new Error('chromium did not launch: ' + String(last && last.message).split('\n')[0]); }
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(1800000);
    await page.goto(`http://127.0.0.1:${port}/page.html`);
    if (throttle > 1) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle }); }
    const call = async (module, fn, arg, { main = throttle > 1 } = {}) => {
      const r = await page.evaluate(main ? onMain : inWorker, { module, fn, arg });
      if (r.failed) throw new Error('chromium: ' + r.failed);
      return r.ok;
    };
    return await body(call, browser.version());
  } finally { await browser.close().catch(() => {}); server.close(); }
}

/** The machine a measurement ran on, for a report's line. */
export const machine = () => `${os.cpus()[0].model.trim()}, ${os.cpus().length} threads, load ${os.loadavg().map((x) => x.toFixed(2)).join(' ')}`;
export const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
export const flag = (n) => process.argv.includes(n);
