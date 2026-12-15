// (17) The box of the blockchain folder (delivery "chain-box", blockchain/CONTRACT.md delivery 1:
// blockchain/src/, Era version 1). No game code is involved; blockchain/ is served read-only.
//   1. Node: every conformance vector of blockchain/test/vectors/ runs, in its order and in reverse,
//      and agrees with the vector's expected ending, reason, fuel, result bytes and digest. The
//      three faults found in the study's candidate A (A1 to A3) are among them with their endings.
//   2. Node, a worker thread: the box is imported, then Map, Array.prototype.sort, JSON and the like
//      are replaced; every vector runs again and gives the same fingerprints (ending, reason, fuel,
//      result bytes, digest) as untampered.
//   3. Chromium and Firefox (cached, never downloaded), one page each: every vector through
//      blockchain/src/box-worker.js (the box in a worker of its own), in both orders, against the
//      vectors' expectations and against Node's fingerprints, call by call. Then the page imports
//      the box itself, replaces Map.prototype.get/set/has, Array.prototype.sort and JSON.stringify/
//      parse after the box was created, and runs every vector on the page and through the worker:
//      the fingerprints must not change; the same with the wider set of lib/box-probe.mjs LIKE.
//   4. Endless loops through the worker: 12 calls of programs that never end by themselves; each
//      ends "out of fuel" with the chain's whole fuel and Node's digest, while the page's main
//      thread keeps running (timer ticks inside every call, no long gap) and answers Playwright.
// No speed is checked here: the price test is in npm run test:chain.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { run as boxRun, sha256, ENDING, REASON, LIMITS } from '../../../blockchain/src/box.js';
import { VECTOR_FILES, sourceOf, inputOf, runVectors } from '../../../blockchain/test/vectors.js';
import { calls, fingerprints, compare } from '../lib/box-probe.mjs';
import { launch } from './browser.mjs';

export const name = 'chain-box';
export const description = 'The box (blockchain/src, Era v1): every vector in Node, Chromium and Firefox workers, tampered host functions, endless loops';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BOX = path.join(ROOT, 'blockchain');
const VDIR = path.join(BOX, 'test', 'vectors');
const PROBE = path.join(HERE, '..', 'lib', 'box-probe.mjs');

const MIN_VECTORS = 196;          // the delivery's count: the suite must not silently lose vectors
const LOOP_CALLS = 12;            // endless-loop calls through the worker (two programs, 6 each)
const TICK_INSIDE_MS = 20;        // a call that long must see a main-thread timer tick while it runs
const MAX_GAP_MS = 150;           // longest pause of the page's main thread while the loops run
const RTT_MS = 1000;              // a Playwright round trip while the loops run
const ENDLESS = [   // neither allocates, so both can only end out of fuel
  'fn main(input) {\n  let n = 0;\n  while true {\n    n = n + 1;\n  }\n  return n;\n}\n',
  'fn step(x, k) {\n  return (x + k) % 1000;\n}\n\nfn main(input) {\n  let n = 0;\n  while true {\n    n = step(n, 7);\n  }\n  return n;\n}\n',
];
// the three faults of candidate A (blockchain/study/REPORT.md): the ending and reason each vector must expect
const FAULTS = [
  ['A1 ', ENDING.outOfFuel, REASON.none],
  ['A2 ', ENDING.outOfMemory, REASON.none],
  ['A3 ', ENDING.refused, REASON.budget],
];

const programFiles = () => {
  const files = {};
  for (const f of fs.readdirSync(path.join(VDIR, 'programs')).sort()) files['programs/' + f] = fs.readFileSync(path.join(VDIR, 'programs', f), 'utf8');
  return files;
};
const short = (x) => { const s = JSON.stringify(x); return s && s.length > 400 ? s.slice(0, 397) + '...' : s; };

/** Serves blockchain/src and blockchain/test read-only, the probe module and an empty page, on a port the system picks. */
async function staticServer(files) {
  const allowed = /^\/(src|test)\/[A-Za-z0-9._/-]+\.(js|mjs|json|era)$/;
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-box</title>');
    if (rel === '/probe.mjs') return send('text/javascript', fs.readFileSync(PROBE));
    if (rel === '/programs.json') return send('application/json', JSON.stringify(files));
    const file = path.join(BOX, rel);
    if (!allowed.test(rel) || rel.includes('..') || !file.startsWith(BOX + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    send(rel.endsWith('.json') ? 'application/json' : rel.endsWith('.era') ? 'text/plain; charset=utf-8' : 'text/javascript', fs.readFileSync(file));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { srv, base: `http://127.0.0.1:${srv.address().port}` };
}

/** In the page: the vectors through the worker, then the box on the page with host functions replaced. */
async function pageVectors({ nodeFp }) {
  const box = await import('/src/box.js');          // the box is created here, before any tampering
  const probe = await import('/probe.mjs');
  const V = await import('/test/vectors.js');
  const files = await (await fetch('/programs.json')).json();
  const sets = [];
  for (const f of V.VECTOR_FILES) sets.push([f, await (await fetch('/test/vectors/' + f)).json()]);
  const list = probe.calls(sets, files, V.sourceOf, V.inputOf);
  const worker = new Worker('/src/box-worker.js', { type: 'module' });
  let pending = null, next = 0;
  worker.onmessage = (e) => { const p = pending; pending = null; if (p) p(e.data); };
  worker.onerror = (e) => { const p = pending; pending = null; if (p) p({ defect: 'worker error: ' + (e.message || 'unknown') }); };
  const runOne = (source, input, budget) => new Promise((resolve, reject) => {
    const id = ++next;
    pending = (m) => (m.defect ? reject(new Error(m.defect)) : m.id !== id ? reject(new Error('reply ' + m.id + ' to call ' + id)) : resolve(m));
    worker.postMessage({ id, op: 'run', source, input, budget });
  });
  window.__boxRunOne = runOne;   // the loops of pageLoops use the same worker
  const out = { calls: list.length };
  const t0 = performance.now();
  const exp = await V.runVectors(sets, files, runOne);
  out.expectation = { count: exp.count, failing: exp.failures.length, first: exp.failures.slice(0, 3) };
  const reversed = [];
  for (let i = list.length - 1; i >= 0; i--) reversed.push(list[i]);
  const rev = await probe.fingerprintsAsync(reversed, runOne, box.sha256);
  rev.reverse();
  out.workerReverse = probe.compare(rev, nodeFp);
  out.workerForward = probe.compare(await probe.fingerprintsAsync(list, runOne, box.sha256), nodeFp);
  out.workerMs = Math.round(performance.now() - t0);
  out.mainClean = probe.compare(probe.fingerprints(list, box.run, box.sha256), nodeFp);

  let fp, inForce, restore = probe.tamper(probe.STATED);
  try { inForce = probe.statedInForce(); fp = probe.fingerprints(list, box.run, box.sha256); } finally { restore(); }
  out.mainStated = { ...probe.compare(fp, nodeFp), inForce };
  restore = probe.tamper([...probe.STATED, ...probe.LIKE]);
  try { inForce = probe.likeInForce(); fp = probe.fingerprints(list, box.run, box.sha256); } finally { restore(); }
  out.mainLike = { ...probe.compare(fp, nodeFp), inForce };
  restore = probe.tamper(probe.STATED);
  try { inForce = probe.statedInForce(); fp = await probe.fingerprintsAsync(list, runOne, box.sha256); } finally { restore(); }
  out.workerStated = { ...probe.compare(fp, nodeFp), inForce };
  out.restored = !probe.statedInForce() && !probe.likeInForce();
  return out;
}

/** In the page: starts the endless loops through the worker and keeps a main-thread timer ticking. */
function pageLoopsStart({ sources, n }) {
  window.__loopsDone = false;
  window.__loops = (async () => {
    const ticks = [];
    let running = true;
    const tick = () => { ticks.push(performance.now()); if (running) setTimeout(tick, 0); };
    tick();
    const runs = [];
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      const src = sources[i % sources.length];
      const a = performance.now(), k = ticks.length;
      let r;
      try { r = await window.__boxRunOne(src, 'null', undefined); } catch (e) { r = { defect: String(e.message) }; }
      const b = performance.now();
      const inside = ticks.filter((t) => t > a && t < b).length;
      runs.push({ program: i % sources.length, ms: Math.round(b - a), ticksInside: inside, ticksSeen: ticks.length - k, ending: r.ending, reason: r.reason, fuel: r.fuel, digest: r.digest, defect: r.defect });
    }
    const t1 = performance.now();
    running = false;
    let maxGap = 0;
    const within = ticks.filter((t) => t >= t0 && t <= t1);
    for (let i = 1; i < within.length; i++) maxGap = Math.max(maxGap, within[i] - within[i - 1]);
    if (within.length) maxGap = Math.max(maxGap, within[0] - t0, t1 - within[within.length - 1]);
    window.__loopsDone = true;
    return { runs, totalMs: Math.round(t1 - t0), ticks: within.length, maxGapMs: Math.round(maxGap) };
  })();
  return true;
}

export async function run(ctx) {
  const r = new Report();
  const log = ctx?.log || console.log;

  // ---- 1. Node: the vectors against their expectations, both orders ----
  const files = programFiles();
  const sets = VECTOR_FILES.map((f) => [f, JSON.parse(fs.readFileSync(path.join(VDIR, f), 'utf8'))]);
  const vectorCount = sets.reduce((s, [, vs]) => s + vs.length, 0);
  r.metric('vectors', Object.fromEntries(sets.map(([f, vs]) => [f, vs.length])));
  r.atLeast('conformance vectors in blockchain/test/vectors', vectorCount, MIN_VECTORS);
  const faults = Object.fromEntries(sets)['faults.json'] || [];
  for (const [prefix, ending, reason] of FAULTS) {
    const v = faults.find((x) => x.id.startsWith(prefix));
    r.ok(`faults.json has ${prefix.trim()} expecting ending ${ending} reason ${reason}`, v && v.ending === ending && v.reason === reason, v ? `${v.id}: ending ${v.ending} reason ${v.reason}` : 'missing');
  }
  const runOne = async (s, i, b) => boxRun(s, i, b);
  let t0 = performance.now();
  const fwd = await runVectors(sets, files, runOne);
  const bwd = await runVectors(sets.map(([f, vs]) => [f, [...vs].reverse()]).reverse(), files, runOne);
  r.metric('nodeVectorMs', Math.round(performance.now() - t0));
  r.metric('runsPerOrder', fwd.count);
  r.equal('Node: vectors that differ from their expectation (in order)', fwd.failures.length, 0);
  if (fwd.failures.length) r.metric('nodeFailures', fwd.failures.slice(0, 5));
  r.equal('Node: vectors that differ from their expectation (reverse order)', bwd.failures.length, 0);
  const list = calls(sets, files, sourceOf, inputOf);
  const nodeFp = fingerprints(list, boxRun, sha256);
  r.equal('every run of the vectors has a fingerprint', nodeFp.length, fwd.count);

  // ---- 2. Node: host functions replaced after the box was created ----
  const tampered = await new Promise((resolve) => {
    const w = new Worker(path.join(HERE, '..', 'lib', 'box-probe-node.mjs'), { workerData: { vectorsDir: VDIR } });
    w.once('message', (m) => { resolve(m); w.terminate(); });
    w.once('error', (e) => resolve({ error: String(e?.stack || e) }));
  });
  if (tampered.error) r.ok('Node tamper worker ran', false, tampered.error);
  else {
    r.ok('Node: Map.prototype.get, Array.prototype.sort, JSON.stringify... replaced while the tampered runs ran', tampered.statedInForce);
    r.ok('Node: the wider set (slice, join, push, call, clz32...) replaced while its runs ran', tampered.likeInForce);
    for (const k of ['clean', 'stated', 'like']) {
      const c = compare(tampered[k], nodeFp);
      r.ok(`Node worker thread, ${k === 'clean' ? 'untampered' : `${k} host functions replaced`}: same fingerprints for all ${nodeFp.length} runs`, c.differing === 0 && c.count === nodeFp.length, c);
    }
  }

  // the endless loops in Node: what the browsers must give
  const loopNode = ENDLESS.map((s) => boxRun(s, 'null'));
  loopNode.forEach((x, i) => r.ok(`Node: endless loop ${i + 1} ends out of fuel with the whole fuel`, x.ending === ENDING.outOfFuel && x.reason === REASON.none && x.fuel === LIMITS.fuel, `${x.name} ${x.reason} fuel ${x.fuel}`));

  // ---- 3 and 4. Chromium and Firefox ----
  if (ctx?.browser === false) { r.metric('engines', 'skipped (--no-browser)'); return r.result(); }
  let pw;
  try { pw = await import('playwright-core'); } catch (e) { r.ok('playwright-core is installed', false, e.message); return r.result(); }
  const { srv, base } = await staticServer(files);
  const engines = {};
  r.metric('engines', engines);
  try {
    for (const engine of ['chromium', 'firefox']) {
      if (!engineOn(engine)) { engines[engine] = 'not run (--engine)'; continue; }
      let browser;
      try { browser = engine === 'chromium' ? (await launch(pw.chromium)).browser : await pw.firefox.launch({ headless: true }); } catch (e) {
        r.ok(`a cached ${engine} starts`, false, String(e.message).split('\n')[0]);
        continue;
      }
      engines[engine] = `${engine} ${browser.version()}`;
      log(engines[engine]);
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(60000);
        const errs = [];
        page.on('pageerror', (e) => errs.push(e.message));
        page.on('console', (m) => { if (m.type() === 'error') errs.push(`console: ${m.text()}`); });
        await page.goto(`${base}/page.html`);
        t0 = performance.now();
        const p = await page.evaluate(pageVectors, { nodeFp });
        r.metric(`${engine}VectorsMs`, Math.round(performance.now() - t0));
        r.metric(`${engine}WorkerMs`, p.workerMs);
        const E = engine;
        r.ok(`${E} worker: every vector agrees with its expectation (ending, reason, fuel, result, digest)`, p.expectation.failing === 0 && p.expectation.count === fwd.count, p.expectation);
        r.ok(`${E} worker: fingerprints equal Node's, call by call (in order)`, p.workerForward.differing === 0 && p.workerForward.count === nodeFp.length, p.workerForward);
        r.ok(`${E} worker: fingerprints equal Node's, call by call (reverse order)`, p.workerReverse.differing === 0 && p.workerReverse.count === nodeFp.length, p.workerReverse);
        r.ok(`${E} page, box imported directly: fingerprints equal Node's`, p.mainClean.differing === 0 && p.mainClean.count === nodeFp.length, p.mainClean);
        r.ok(`${E} page: Map.prototype.get, Array.prototype.sort, JSON.stringify replaced after the box was created`, p.mainStated.inForce && p.workerStated.inForce);
        r.ok(`${E} page, those replaced: the box on the page gives the same fingerprints (no digest changes)`, p.mainStated.differing === 0 && p.mainStated.count === nodeFp.length, p.mainStated);
        r.ok(`${E} page, those replaced: the box in its worker gives the same fingerprints`, p.workerStated.differing === 0 && p.workerStated.count === nodeFp.length, p.workerStated);
        r.ok(`${E} page: the wider set (slice, join, push, call, clz32...) replaced too`, p.mainLike.inForce);
        r.ok(`${E} page, the wider set replaced: the box on the page gives the same fingerprints`, p.mainLike.differing === 0 && p.mainLike.count === nodeFp.length, p.mainLike);
        r.ok(`${E} page: the host functions were put back`, p.restored);

        // ---- 4. endless loops through the worker ----
        await page.evaluate(pageLoopsStart, { sources: ENDLESS, n: LOOP_CALLS });
        const a = performance.now();
        const during = await page.evaluate(() => ({ done: window.__loopsDone, x: 1 + 1 }));
        const rtt = performance.now() - a;
        const L = await page.evaluate(() => window.__loops);
        r.metric(`${engine}Loops`, { totalMs: L.totalMs, ticks: L.ticks, maxGapMs: L.maxGapMs, callMs: L.runs.map((x) => x.ms), ticksInside: L.runs.map((x) => x.ticksInside) });
        r.equal(`${E}: endless-loop calls made`, L.runs.length, LOOP_CALLS);
        const bad = L.runs.filter((x) => x.defect || x.ending !== ENDING.outOfFuel || x.reason !== REASON.none || x.fuel !== LIMITS.fuel || x.digest !== loopNode[x.program].digest);
        r.ok(`${E} worker: every endless loop ends out of fuel (code ${ENDING.outOfFuel}) with fuel ${LIMITS.fuel} and Node's digest`, bad.length === 0, short(bad.slice(0, 3)));
        r.ok(`${E}: Playwright's round trip answered while the loops ran (within ${RTT_MS} ms)`, during.done === false && during.x === 2 && rtt <= RTT_MS, `done ${during.done}, ${Math.round(rtt)} ms`);
        const blind = L.runs.filter((x) => x.ms >= TICK_INSIDE_MS && x.ticksInside < 1);
        r.ok(`${E}: every endless-loop call of ${TICK_INSIDE_MS} ms or more saw the page's timer tick while it ran`, blind.length === 0 && L.runs.some((x) => x.ms >= TICK_INSIDE_MS), short(L.runs.map((x) => `${x.ms} ms ${x.ticksInside} ticks`)));
        r.atMost(`${E}: longest pause of the page's main thread during the loops (ms)`, L.maxGapMs, MAX_GAP_MS);
        r.equal(`${E}: no page errors`, errs, []);
      } catch (e) {
        r.ok(`${engine} part ran to the end`, false, String(e?.message || e).split('\n')[0]);
      } finally { await browser.close().catch(() => {}); }
    }
  } finally { await new Promise((res) => srv.close(res)); }
  return r.result();
}
