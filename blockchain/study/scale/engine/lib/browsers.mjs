// The cached Chromium and Firefox (playwright-core, as blockchain/game/measure.mjs launches them; nothing is
// downloaded), each running the study's tasks in a worker. Serves blockchain/ read-only on a port the system picks.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const ALLOWED = /^\/(src|game|test|study\/scale\/engine\/lib)\/[A-Za-z0-9._/-]+\.(js|json|era)$/;
/** The published site's policy (scripts/build-site.mjs), for the page /csp.html and the worker it starts. */
export const SITE_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const CSP_WORKER = `const out = {};
try { out.newFunction = new Function('return 7')() === 7 ? 'allowed' : 'wrong'; } catch (e) { out.newFunction = 'forbidden: ' + e.name; }
try { new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])); out.wasm = 'allowed'; } catch (e) { out.wasm = 'forbidden: ' + e.name; }
self.postMessage(out);`;

export async function withBrowsers(names, each) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x'), rel = decodeURIComponent(url.pathname);
    const csp = url.searchParams.get('csp');
    const policy = csp === 'site' ? { 'content-security-policy': SITE_CSP } : csp === 'wasm' ? { 'content-security-policy': SITE_CSP.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'") } : {};
    if (rel === '/page.html') { res.writeHead(200, { 'content-type': 'text/html', ...policy }); res.end('<!doctype html><meta charset="utf-8"><title>engine study</title>' + (csp ? '<script src="/csp-page.js"></script>' : '')); return; }
    // the page's own script (not one the test tool evaluates: a tool's evaluation is let through the policy)
    if (rel === '/csp-page.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(CSP_WORKER.replace('self.postMessage(out);', 'window.pageResult = out;')); return; }
    if (rel === '/csp-worker.js') { res.writeHead(200, { 'content-type': 'text/javascript', ...policy }); res.end(CSP_WORKER); return; }
    const file = path.join(root, rel);
    if (!ALLOWED.test(rel) || rel.includes('..') || !file.startsWith(root + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': rel.endsWith('.js') ? 'text/javascript' : rel.endsWith('.json') ? 'application/json' : 'text/plain; charset=utf-8' });
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const pw = names.length ? await import('playwright-core') : null;
  try {
    for (const engine of names) {
      const cache = path.join(os.homedir(), '.cache/ms-playwright'), tries = [];
      if (engine === 'chromium') for (const d of (fs.existsSync(cache) ? fs.readdirSync(cache) : []).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) { const exe = path.join(cache, d, 'chrome-linux64/chrome'); if (fs.existsSync(exe)) tries.push({ executablePath: exe }); }
      tries.push({});
      let browser = null, last = null;
      for (const t of tries) { try { browser = await pw[engine].launch({ headless: true, ...t }); break; } catch (e) { last = e; } }
      if (!browser) { console.log(`${engine}: FAILED to launch (${String(last && last.message).split('\n')[0]})`); continue; }
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(600000);
        await page.goto(`http://127.0.0.1:${port}/page.html`);
        const run = (task, args) => page.evaluate(({ task, args }) => new Promise((resolve) => {
          const w = new Worker('/study/scale/engine/lib/bench-worker.js', { type: 'module' });
          w.onmessage = (e) => { w.terminate(); resolve(e.data); };
          w.onerror = (e) => { w.terminate(); resolve({ failed: 'worker error: ' + (e.message || 'unknown') }); };
          w.postMessage({ task, args });
        }), { task, args }).then((r) => { if (r.failed) throw new Error(r.failed); return r.ok; });
        /** What the page and a worker may do under a policy: 'site' (today's), 'wasm' (with 'wasm-unsafe-eval'). */
        const policy = async (csp) => {
          const p2 = await browser.newPage();
          await p2.goto(`http://127.0.0.1:${port}/page.html?csp=${csp}`);
          const r = await p2.evaluate((csp) => new Promise((resolve) => {
            const out = { page: window.pageResult || { newFunction: 'the page script did not run', wasm: '' }, worker: null };
            const w = new Worker('/csp-worker.js?csp=' + csp);
            w.onmessage = (e) => { out.worker = e.data; w.terminate(); resolve(out); };
            w.onerror = (e) => { out.worker = 'worker error'; resolve(out); };
          }), csp);
          await p2.close();
          return r;
        };
        await each(`${engine} ${browser.version()}`, run, policy);
      } catch (e) { console.log(`${engine}: FAILED ${String(e && e.message).split('\n').slice(0, 3).join(' | ')}`); } finally { await browser.close().catch(() => {}); }
    }
  } finally { server.close(); }
}
