// node run-browsers.mjs [--out DIR]: the same digests and measurements in Node, Chromium and
// Firefox (Playwright's cached browsers; nothing is downloaded), then the comparison.
// Serves this folder only, on a free port chosen by the system, and closes it at the end.
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { all } from './bench.js';
import { loadSources } from './run-node.mjs';
import { SAMPLE_FILES } from './samples.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const outArg = process.argv.indexOf('--out');
const outDir = outArg > 0 ? process.argv[outArg + 1] : fs.mkdtempSync(path.join(os.tmpdir(), 'era-box-'));
const SERVED = new Set(['box.js', 'samples.js', 'bench.js', ...SAMPLE_FILES.map((f) => 'programs/' + f)]);
const PAGE = `<!doctype html><meta charset="utf-8"><title>box</title><script type="module">
import { all } from './bench.js';
import { SAMPLE_FILES } from './samples.js';
try {
  const sources = {};
  for (const f of SAMPLE_FILES) sources[f] = await (await fetch('./programs/' + f)).text();
  window.__result = await all(sources);
} catch (e) { window.__result = { failed: String(e && e.stack || e) }; }
</script>`;

const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1);
  if (name === '') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PAGE); return; }
  if (!SERVED.has(name)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': name.endsWith('.js') ? 'text/javascript' : 'text/plain; charset=utf-8' });
  res.end(fs.readFileSync(path.join(here, name)));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const results = {};
const load = () => os.loadavg().map((x) => x.toFixed(2)).join(' ');
try {
  results.node = { engine: 'Node ' + process.version + ' (V8 ' + process.versions.v8 + ')', load: load(), ...(await all(loadSources())) };
  const pw = await import('playwright-core');
  for (const kind of ['chromium', 'firefox']) {
    let browser;
    try {
      browser = await pw[kind].launch({ headless: true });
      const page = await browser.newPage();
      const before = load();
      await page.goto(url);
      await page.waitForFunction(() => window.__result !== undefined, null, { timeout: 180000 });
      const r = await page.evaluate(() => window.__result);
      if (r.failed) throw new Error(r.failed);
      results[kind] = { engine: kind + ' ' + browser.version(), load: before, ...r };
    } catch (e) {
      results[kind] = { engine: kind, failed: String(e && e.message).split('\n')[0] };
    } finally { if (browser) await browser.close(); }
  }
} finally { server.close(); }

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(results, null, 1));

const engines = Object.keys(results).filter((k) => !results[k].failed);
for (const k of Object.keys(results)) console.log(k + ':', results[k].engine, results[k].failed ? 'FAILED ' + results[k].failed : 'load ' + results[k].load);
console.log('\n| run | outcome | fuel | digest (first 16) | ' + engines.join(' / ') + ' |\n|---|---|---|---|---|');
let same = 0;
const rows = results.node.digests;
rows.forEach((d, i) => {
  const eq = engines.every((e) => results[e].digests[i].digest === d.digest && results[e].digests[i].fuel === d.fuel);
  if (eq) same++;
  console.log(`| ${d.id} | ${d.outcome} | ${d.fuel} | ${d.digest.slice(0, 16)} | ${eq ? 'identical' : 'DIFFERENT: ' + engines.map((e) => results[e].digests[i].digest.slice(0, 16)).join(' ')} |`);
});
console.log(`\n${same} of ${rows.length} runs identical in ${engines.length} engines (${engines.join(', ')})`);
const f = (x) => (x === undefined ? '' : x >= 100 ? Math.round(x).toLocaleString('en-US') : x.toFixed(1));
console.log('\n| measure | ' + engines.map((e) => `${e}: box calls/s | plain JS calls/s (canonical text) | plain JS calls/s (JSON) | fuel units/s | overhead`).join(' | ') + ' |');
for (const m of Object.keys(results.node.measures)) {
  console.log(`| ${m} (fuel ${results.node.measures[m].fuel ?? '-'}) | ` + engines.map((e) => { const x = results[e].measures[m]; return `${f(x.box)} | ${f(x.jsCanon)} | ${f(x.jsJson)} | ${f(x.stepsPerSecond)} | ${x.overCanon ? f(x.overCanon) + 'x / ' + f(x.overJson) + 'x' : ''}`; }).join(' | ') + ' |');
}
console.log('\nresults:', path.join(outDir, 'results.json'));
if (same !== rows.length || engines.length < 3) process.exitCode = 1;
