// (chain-keepers) Who writes the blocks (delivery "chain-keepers", blockchain/CONTRACT.md row 12c2: blockchain/src/keepers.js, branches.js, past.js, shelf.js, keeper.js, and worldGenesis of game/world-genesis.js; chain
// version 9). What is run is in lib/chain-keepers-probe.mjs (its header lists the parts), in simulated time on the simulation of blockchain/test/keepers-sim.js with seeds of its own, the same code in Node
// (threads) and in workers of Chromium, which share the parts; its inputs are built in Node (lib/chain-keepers-input.mjs) and no code of the game goes to the browser; what is asked, with its thresholds, is in
// lib/chain-keepers-checks.mjs:
//   - turns through several terms against a lot worked out from the blocks alone; a silent writer replaced after 3 s; a cut healed into one chain, that of the side that reached the shelf;
//   - a branch kept secret with copies of all orders; a return by blocks, one by the last copy, a newcomer; blocks out of turn and of the future, forged marks;
//   - two who played alone at different times, all who hold a land away, a newcomer beside a founder long alone;
//   - two groups parted for longer than a branch goes back, with newcomers on one side; the relay away for all; a newcomer who waits; false copies put by a key without a land, the shelf emptied;
//   - several false copies one on the other after everybody was away; a writer who marks nothing; a shelf away just after the beginning; a page stopped while it takes the last copy;
//   - a World of the real lands: its ground, claims, turns of play, its lands writing the blocks.
// Chromium gives the digests Node gives: heads, writers, orders and every event the players are told. Firefox is no node of the World (chain-money.mjs).
// In Node alone: the recorded heads (but the lands' two, which chain-lands and chain-fights replay) and vectors of versions 1 to 8 are byte for byte those of the commit before the delivery.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Worker as NodeWorker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { launch } from '../lib/chain-chromium.mjs';
import { keepersInputs } from '../lib/chain-keepers-input.mjs';
import { keepersChecks } from '../lib/chain-keepers-checks.mjs';

export const name = 'chain-keepers';
export const description = 'Who writes the blocks (blockchain, row 12c2: chain v9), in simulated time: six terms against a lot worked out from the blocks alone, a silent writer replaced after 3 s, cuts healed into the one chain whose copies the shelf holds, with no order lost without a word; a branch kept secret with copies of all orders; a return by blocks and by the last copy, a newcomer; false copies, also one on the other after a pause; copies nobody marked; a page stopped half way; blocks out of turn, of the future and forged marks refused; a World of the real lands that makes its ground, takes claims and plays while its lands write; the same heads, writers and events in Node and Chromium; the recorded heads of versions 1 to 8 untouched';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BOX = path.join(ROOT, 'blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-keepers-probe.mjs', 'chain-keepers-worker.mjs'];
const WORKER_MS = 60000;      // a worker's share of the parts, at most
const SHARES = [['away', 'shelf'], ['secret'], ['world', 'signed', 'lies'], ['paused'], ['parted', 'alone'], ['turns', 'cut']];   // the parts each worker runs
const BEFORE = '011c3ba';     // the commit before the delivery
const KEPT = /^blockchain\/test\/(vectors\/.+|[a-z0-9-]+-head\.json)$/, LANDS = /\/lands-(war-)?head\.json$/;   // the lands' two are recorded again with every delivery of their texts
const MIN_KEPT = 20;

/** Serves blockchain/src, blockchain/test and four modules of blockchain/game read-only, the probe, the worker, the inputs and an empty page; `refused`: what else was asked for. */
async function staticServer(inputs) {
  const allowed = /^\/((src|test)\/[A-Za-z0-9._/-]+\.(js|json)|game\/(lands|lands-numbers|load|world-genesis)\.js)$/, refused = [], body = JSON.stringify(inputs);
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, text) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(text); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-keepers</title>');
    if (rel === '/inputs.json') return send('application/json', body);
    if (SERVED.includes(rel.slice(1))) return send('text/javascript', fs.readFileSync(path.join(LIB, rel.slice(1))));
    const file = path.join(BOX, rel);
    if (!allowed.test(rel) || rel.includes('..') || !file.startsWith(BOX + path.sep) || !fs.existsSync(file)) { refused.push(rel); res.writeHead(404); res.end(); return; }
    send(rel.endsWith('.json') ? 'application/json' : 'text/javascript', fs.readFileSync(file));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { srv, base: `http://127.0.0.1:${srv.address().port}`, refused };
}

/** In the page: a module worker of its own given `message`, at most `ms`. */
function pageWorker({ url, message, ms }) {
  return new Promise((resolve) => {
    const w = new Worker(url, { type: 'module' });
    const done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); };
    const timer = setTimeout(() => done({ ok: false, error: `no answer within ${ms} ms` }), ms);
    w.onmessage = (e) => done(e.data);
    w.onerror = (e) => done({ ok: false, error: 'worker error: ' + (e.message || 'unknown') });
    w.postMessage(message);
  });
}

const firstLines = (e) => String(e).split('\n').slice(0, 3).join(' | ');
/** The answers of the shares as one: {keepers} or {error}. */
function joined(got) {
  const bad = got.find((x) => !x.ok);
  if (bad) return { error: firstLines(bad.error) };
  const all = Object.assign({}, ...got.map((x) => x.keepers));
  for (const k of ['digest', 'ms']) all[k] = Object.assign({}, ...got.map((x) => x.keepers[k]));
  return { keepers: all };
}

/** What a thread of lib/chain-keepers-node.mjs answers: {ok: true, keepers} or {ok: false, error}. */
function inThread(data) {
  return new Promise((resolve) => {
    const w = new NodeWorker(new URL('../lib/chain-keepers-node.mjs', import.meta.url), { workerData: data });
    const done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); };
    const timer = setTimeout(() => done({ ok: false, error: `no answer within ${WORKER_MS} ms` }), WORKER_MS);
    w.once('message', done);
    w.once('error', (e) => done({ ok: false, error: String((e && e.stack) || e) }));
    w.once('exit', (code) => done({ ok: false, error: `the thread ended (${code}) without an answer` }));
  });
}

/** What Chromium's workers give, all parts in one answer: {version, keepers: {digest, ms}, pageErrors, refused} or {error}. */
async function inChromium(inputs) {
  let pw;
  try { pw = await import('playwright-core'); } catch (e) { return { error: 'playwright-core is not installed: ' + e.message }; }
  const { srv, base, refused } = await staticServer(inputs);
  let browser = null;
  try {
    browser = (await launch(pw.chromium)).browser;
    const page = await browser.newPage(), pageErrors = [];
    page.setDefaultTimeout(WORKER_MS + 10000);
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(`console: ${m.text()}`); });
    await page.goto(`${base}/page.html`);
    const all = joined(await Promise.all(SHARES.map((parts) => page.evaluate(pageWorker, { url: '/chain-keepers-worker.mjs', message: { parts, inputs: '/inputs.json' }, ms: WORKER_MS }))));
    return all.error ? all : { version: browser.version(), ...all, pageErrors, refused };
  } catch (e) {
    return { error: String(e?.message || e).split('\n')[0] };
  } finally {
    if (browser) await browser.close().catch(() => {});
    await new Promise((res) => srv.close(res));
  }
}

/** The recorded heads and vectors of the commit before the delivery: how many, and which are not byte for byte the same now. */
function recordedBefore() {
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 1 << 28 });
  const list = git('ls-tree', '-r', '--name-only', BEFORE, '--', 'blockchain/test').toString().split('\n').filter((f) => KEPT.test(f) && !LANDS.test(f));
  return { kept: list.length, changed: list.filter((f) => { const p = path.join(ROOT, f); return !fs.existsSync(p) || !fs.readFileSync(p).equals(git('show', `${BEFORE}:${f}`)); }) };
}

export async function run(ctx) {
  const r = new Report();
  const t0 = performance.now();
  const inputs = keepersInputs();
  // Chromium's workers beside Node's threads: nothing here measures time
  const chromium = ctx?.browser === false ? 'skipped (--no-browser)' : !engineOn('chromium') ? 'not run (--engine)' : null;
  const other = chromium === null ? inChromium(inputs) : null;
  const node = joined(await Promise.all(SHARES.map((parts) => inThread({ parts, inputs }))));

  if (node.error) r.ok('Node: the threads ran to the end', false, node.error);
  else {
    r.metric('nodeMs', node.keepers.ms); r.metric('undoneSeconds', node.keepers.secret.map((c) => c.undone.seconds));
    try { keepersChecks(r, node.keepers, inputs); } catch (e) { r.ok('Node: what was found can be judged', false, firstLines(e?.stack || e)); }
  }
  try {
    const { kept, changed } = recordedBefore();
    r.atLeast(`recorded heads (but the lands' two) and vectors of ${BEFORE}, the commit before the delivery`, kept, MIN_KEPT); r.equal('those that are no longer byte for byte the same', changed, []);
  } catch (e) { r.ok(`git gives what ${BEFORE} recorded`, false, String(e?.message || e).split('\n')[0]); }

  if (other === null) r.metric('engines', chromium);
  else {
    const c = await other;
    r.metric('engines', { chromium: c.version || c.error });
    if (c.error) r.ok('Chromium: the workers ran to the end', false, c.error);
    else {
      r.metric('chromiumMs', c.keepers.ms);
      if (!node.error) r.equal('Chromium: the digest of all that was found (heads, writers, orders, events), part by part, as in Node', c.keepers.digest, node.keepers.digest);
      r.equal('Chromium: no page errors; files asked for that are not the chain\'s, its tests\' or the lands\' (none of the game)', [c.pageErrors, c.refused], [[], []]);
    }
  }
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}
