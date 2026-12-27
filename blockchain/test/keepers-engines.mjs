// node blockchain/test/keepers-engines.mjs
// The same live World (keepers-sim.js: eight minutes of six lands with a fall, a cut, noise and a comeback) in Node and in a worker of the cached Chromium (playwright-core; nothing is
// downloaded): every head and every event the players are told must be the same. Serves blockchain/src and blockchain/test read-only on a port the system picks and closes it at the end.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ACT = `async function act(sim) {
  const S = await sim.world(6, { ms: 90000, seed: 'engines' }); S.leave(1); await S.run(40000); S.cut([[0, 2], [3, 4, 5]]); await S.run(70000); S.heal(); S.loss = 0.1; await S.run(60000); S.loss = 0;
  const kept = S.leave(4).storage; await S.run(90000); await S.join(4, { storage: kept }); const r = await sim.settled(S); const x = S.live.get(0);
  return JSON.stringify({ faults: r.faults, head: x.node.head, heads: S.heads().map((h) => h.hash).join(' '), told: [...S.live.values()].map((y) => y.tells.map((e) => e.when + e.type + e.text).join('|').length), moved: [...S.live.values()].map((y) => y.keeper.stats.moved), traffic: S.traffic.messages });
}`;
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = `import * as sim from '/test/keepers-sim.js'; ${ACT} act(sim).then((v) => postMessage(v), (e) => postMessage('ERROR ' + (e.stack || e)));`;
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname), js = { 'content-type': 'text/javascript' };
  if (rel === '/page.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>keepers</title>'); return; }
  if (rel === '/act.js') { res.writeHead(200, js); res.end(worker); return; }
  const file = path.join(root, rel);
  if (!/^\/(src|test)\/[A-Za-z0-9._-]+\.js$/.test(rel) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, js); res.end(fs.readFileSync(file));
});
const act = new Function('return ' + ACT)(), mine = await act(await import('./keepers-sim.js'));
await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
let browser = null;
try {
  const { chromium } = await import('playwright-core'), cache = path.join(os.homedir(), '.cache/ms-playwright'), tries = [];
  if (process.env.ERAFABER_CHROMIUM) tries.push({ executablePath: process.env.ERAFABER_CHROMIUM });
  for (const d of (fs.existsSync(cache) ? fs.readdirSync(cache) : []).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) { const exe = path.join(cache, d, 'chrome-linux64/chrome'); if (fs.existsSync(exe)) tries.push({ executablePath: exe }); }
  for (const t of [...tries, {}]) { try { browser = await chromium.launch({ headless: true, ...t }); break; } catch (e) { if (t === undefined) throw e; } }
  if (browser === null) throw new Error('no Chromium could be started');
  const page = await browser.newPage(); await page.goto(`http://127.0.0.1:${server.address().port}/page.html`);
  const theirs = await page.evaluate(() => new Promise((r) => { const w = new Worker('/act.js', { type: 'module' }); w.onmessage = (e) => r(e.data); w.onerror = (e) => r('ERROR ' + (e.message || 'the worker does not load')); }));
  console.log('node:     ' + mine); console.log('chromium: ' + theirs); console.log(mine === theirs && JSON.parse(mine).faults.length === 0 ? 'the same' : 'DIFFERENT'); if (mine !== theirs) process.exitCode = 1;
} finally { if (browser !== null) await browser.close(); server.close(); }
