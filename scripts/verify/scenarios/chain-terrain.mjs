// (chain-terrain) A World that makes itself (delivery "chain-terrain", blockchain/CONTRACT.md row 12c1: blockchain/game/terrain.era, world-genesis.js, and `main` of world.era, wild.era and claims.era; chain
// version 8). Not chain-grounds, which is gathering on the ground of others and of nobody (row 9e). What is run is in lib/chain-terrain-probe.mjs (its header lists the parts), the same code in Node (threads) and
// in workers of Chromium, which share the parts; its inputs are built in Node (lib/chain-terrain-input.mjs) and no code of the game goes to the browser; what is asked, with its thresholds, is in
// lib/chain-terrain-checks.mjs:
//   - no order at all: chains of two authors come to the same World at every block and seal it at the blocks the documents say; another seed is another genesis and another ground;
//   - the ground of six seeds beside the rules (blockchain/game/rules.js WILD): counts, margins, least distances; the walk grids and ponds beside those worked out from the nodes;
//   - strangers call setup, ground, seal and main in every block of the making and after it: refused, and no key is another; a claim before the seal refused with its reason, the first after it given a plot;
//   - participants on three nodes claim, begin, and gather in the wild nearest them and in the crater; a replay, and a node from a snapshot of the middle of the making;
//   - random play of Worlds that made themselves (Node alone);
//   - a block computed faster (delivery "chain-faster", row 12d; lib/chain-faster.mjs, its probe in lib/chain-faster-probe.mjs): blocks of Worlds of several lands replayed with nothing read before, on what is kept and after it was thrown out, programs that
//     change what they read, SHA-256 beside node:crypto's, and the genesis that cloud/world.json pins, in Node and, on the files of a built site, in Chromium.
// Chromium gives the digests Node gives. Firefox is no node of the World (chain-money.mjs).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Worker as NodeWorker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { launch } from '../lib/chain-chromium.mjs';
import { faster } from '../lib/chain-faster.mjs';
import { terrainInputs } from '../lib/chain-terrain-input.mjs';
import { playChecks, terrainChecks } from '../lib/chain-terrain-checks.mjs';

export const name = 'chain-terrain';
export const description = 'A World that makes itself from its genesis (blockchain, row 12c1: chain v8): chains of two authors come to the same World with no order at all, sealed at the blocks the documents say; the ground of six seeds beside the game\'s counts, margins and least distances, the walk grids beside those worked out from the nodes; strangers\' orders to make it refused in every block, no key changed; a claim refused before the seal, taken after it; participants gather in the wild and in the crater; another seed, another genesis and ground; a replay, a node from the middle of the making; random play; the same digests in Node and Chromium. And a block computed faster (row 12d): the blocks of Worlds of several lands give their writer\'s heads whether the texts of the store were read before, or not, or thrown out since; programs that change what they read; SHA-256 beside node:crypto\'s; the genesis cloud/world.json pins; in Node and in Chromium on a built site\'s own files';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BOX = path.resolve(HERE, '../../../blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-terrain-probe.mjs', 'chain-terrain-worker.mjs'];
const WORKER_MS = 75000;      // a worker's share of the parts, at most
const SHARES = [['play'], ['made', 'strangers', 'many']];   // the parts each worker runs
// random play, [lands-claims.js claiming or lands-absent.js absences (blockchain/test/), seed, options], a thread for each row. Other seeds than that folder's tests; fate: messages refused, lost and late of ten; miss: of ten
// blocks those in which the rule of a land given up has no room
const PLAYS = [[['claims', 231, { lands: 6, blocks: 80, fate: [2, 2, 3] }], ['claims', 234, { lands: 0, blocks: 80 }]], [['absent', 232, { lands: 8, people: 8, blocks: 100, siege: true }], ['absent', 233, { lands: 0, people: 14, blocks: 100, fate: [1, 1, 1], miss: 2 }]]];

/** Serves blockchain/src, blockchain/test and four modules of blockchain/game read-only, the probe, the worker, the inputs and an empty page; `refused`: what else was asked for. */
async function staticServer(inputs) {
  const allowed = /^\/((src|test)\/[A-Za-z0-9._/-]+\.(js|json)|game\/(lands|lands-numbers|load|world-genesis)\.js)$/, refused = [], body = JSON.stringify(inputs);
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, text) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(text); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-terrain</title>');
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
/** The answers of the shares as one: {terrain} or {error}. */
function joined(got) {
  const bad = got.find((x) => !x.ok);
  if (bad) return { error: firstLines(bad.error) };
  const all = Object.assign({}, ...got.map((x) => x.terrain));
  for (const k of ['digest', 'ms']) all[k] = Object.assign({}, ...got.map((x) => x.terrain[k]));
  return { terrain: all };
}

/** What a thread of lib/chain-terrain-node.mjs answers: {ok: true, terrain | plays} or {ok: false, error}. */
function inThread(data) {
  return new Promise((resolve) => {
    const w = new NodeWorker(new URL('../lib/chain-terrain-node.mjs', import.meta.url), { workerData: data });
    const done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); };
    const timer = setTimeout(() => done({ ok: false, error: `no answer within ${WORKER_MS} ms` }), WORKER_MS);
    w.once('message', done);
    w.once('error', (e) => done({ ok: false, error: String((e && e.stack) || e) }));
    w.once('exit', (code) => done({ ok: false, error: `the thread ended (${code}) without an answer` }));
  });
}

/** What Chromium's workers give, all parts in one answer: {version, terrain: {digest, ms}, pageErrors, refused} or {error}. */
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
    const all = joined(await Promise.all(SHARES.map((parts) => page.evaluate(pageWorker, { url: '/chain-terrain-worker.mjs', message: { parts, inputs: '/inputs.json' }, ms: WORKER_MS }))));
    return all.error ? all : { version: browser.version(), ...all, pageErrors, refused };
  } catch (e) {
    return { error: String(e?.message || e).split('\n')[0] };
  } finally {
    if (browser) await browser.close().catch(() => {});
    await new Promise((res) => srv.close(res));
  }
}

export async function run(ctx) {
  const r = new Report();
  const t0 = performance.now();
  const inputs = terrainInputs();
  // Chromium's workers beside Node's threads: nothing here measures time
  const chromium = ctx?.browser === false ? 'skipped (--no-browser)' : !engineOn('chromium') ? 'not run (--engine)' : null;
  const other = chromium === null ? inChromium(inputs) : null;
  const plays = PLAYS.map((list) => inThread({ plays: list })), fast = new Report(), block = faster(fast, { chromium: chromium === null });
  const node = joined(await Promise.all(SHARES.map((parts) => inThread({ parts, inputs }))));

  if (node.error) r.ok('Node: the threads ran to the end', false, node.error);
  else { r.metric('nodeMs', node.terrain.ms); try { terrainChecks(r, node.terrain); } catch (e) { r.ok('Node: what was found can be judged', false, firstLines(e?.stack || e)); } }
  const played = await Promise.all(plays), bad = played.find((p) => !p.ok);
  if (bad) r.ok('the random Worlds ran to the end', false, firstLines(bad.error)); else playChecks(r, played.flatMap((p) => p.plays));

  if (other === null) r.metric('engines', chromium);
  else {
    const c = await other;
    r.metric('engines', { chromium: c.version || c.error });
    if (c.error) r.ok('Chromium: the workers ran to the end', false, c.error);
    else {
      r.metric('chromiumMs', c.terrain.ms);
      if (!node.error) r.equal('Chromium: the digest of all that was found, part by part, as in Node', c.terrain.digest, node.terrain.digest);
      r.equal('Chromium: no page errors; files asked for that are not the chain\'s, its tests\' or the lands\' (none of the game)', [c.pageErrors, c.refused], [[], []]);
    }
  }
  await block; r.checks.push(...fast.checks); Object.assign(r.metrics, fast.metrics);
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}
