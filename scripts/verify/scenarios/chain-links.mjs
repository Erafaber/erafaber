// (chain-links) Live links between programs, the groups they make, a group's budget and slots (delivery "chain-links",
// blockchain/CONTRACT.md row 9b): Era version 6 and chain version 6. No game code. What is run is in
// lib/chain-links-probe.mjs (its header lists the parts), the same code in Node and in three workers of Chromium, which
// share the parts; what is asked of it, with its thresholds, is in lib/chain-links-checks.mjs:
//   - the recorded scenario of blockchain/test/links-scenario.js ends on links-head.json's head; a node that replays
//     every block, and one loaded from the snapshot of every height, end on it too;
//   - groups could run apart: on populations of this suite's own, each group's work alone gives, joined, the block run
//     whole; no key is written by two groups; the order of different groups' orders changes nothing (inside one it does);
//   - neither ceiling is passed on graphs that try to; the study's stranger changes none of 105 mates;
//   - a heavy member, by orders or by messages, slows its own group alone; a run larger than a budget ends;
//   - a slot is written by its caller alone, against a model; a block with another record of the links, or with work past
//     a budget, is refused;
//   - era6.json's vectors; and every vector file and recorded head of the commit before the delivery is unchanged.
// Everything but the times is equal in Node and in Chromium. Firefox is no node of the World (chain-money.mjs).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { launch } from '../lib/chain-chromium.mjs';
import * as box from '../../../blockchain/src/box.js';
import * as chain from '../../../blockchain/src/chain.js';
import * as canon from '../../../blockchain/src/canon.js';
import * as crypto from '../../../blockchain/src/crypto.js';
import * as limits from '../../../blockchain/src/limits.js';
import { Node, MemoryStorage } from '../../../blockchain/src/node.js';
import * as scenario from '../../../blockchain/test/links-scenario.js';
import * as programs from '../../../blockchain/test/link-programs.js';
import * as apart from '../../../blockchain/test/apart.js';
import * as vectors from '../../../blockchain/test/vectors.js';
import { programFiles } from '../../../blockchain/test/build-vectors.mjs';
import { linksProbe, PARTS } from '../lib/chain-links-probe.mjs';
import { linksChecks, speedOf } from '../lib/chain-links-checks.mjs';

export const name = 'chain-links';
export const description = 'Live links, groups, their budget and slots (blockchain, row 9b: Era v6, chain v6): the recorded scenario\'s head, late nodes from every snapshot, each group of a population run alone equal to the block run whole with no key written by two, neither ceiling passed on graphs that try to, the study\'s stranger changing 0 of 105 mates, a heavy member slowing its own group alone, a slot written by its caller alone, forged records and work past a budget refused, the vectors of Era 6; the same in Node and Chromium';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BOX = path.join(ROOT, 'blockchain'), TEST = path.join(BOX, 'test');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-links-probe.mjs', 'chain-links-worker.mjs'];
const WORKER_MS = 90000;      // a browser worker's share of the parts, at most
const BEFORE = '491efea';     // the commit before the delivery: what it recorded stays byte for byte
const MIN_KEPT = 21;          // its vector files, the programs they name and its recorded heads
const ALONE = [['apart', 'vectors'], ['apart2', 'control', 'slots', 'refused']];
const SHARES = [...ALONE, PARTS.filter((p) => !ALONE.flat().includes(p))];   // the parts each worker runs, about as long

/** Serves blockchain/src and blockchain/test read-only, the probe, the worker and an empty page, on a port the system picks. */
async function staticServer(files) {
  const allowed = /^\/(src|test)\/[A-Za-z0-9._/-]+\.(js|json)$/;
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-links</title>');
    if (rel === '/programs.json') return send('application/json', JSON.stringify(files));
    if (SERVED.includes(rel.slice(1))) return send('text/javascript', fs.readFileSync(path.join(LIB, rel.slice(1))));
    const file = path.join(BOX, rel);
    if (!allowed.test(rel) || rel.includes('..') || !file.startsWith(BOX + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    send(rel.endsWith('.json') ? 'application/json' : 'text/javascript', fs.readFileSync(file));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { srv, base: `http://127.0.0.1:${srv.address().port}` };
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

/** What Chromium's workers give, all parts in one answer: {version, links, pageErrors} or {error}. */
async function inChromium(files) {
  let pw;
  try { pw = await import('playwright-core'); } catch (e) { return { error: 'playwright-core is not installed: ' + e.message }; }
  const { srv, base } = await staticServer(files);
  let browser = null;
  try {
    browser = (await launch(pw.chromium)).browser;
    const page = await browser.newPage(), pageErrors = [];
    page.setDefaultTimeout(WORKER_MS + 10000);
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(`console: ${m.text()}`); });
    await page.goto(`${base}/page.html`);
    const got = await Promise.all(SHARES.map((parts) => page.evaluate(pageWorker, { url: '/chain-links-worker.mjs', message: { parts }, ms: WORKER_MS })));
    const bad = got.find((x) => !x.ok);
    if (bad) return { error: String(bad.error).split('\n').slice(0, 3).join(' | ') };
    const links = Object.assign({}, ...got.map((x) => x.links));
    for (const k of ['ms', 'errors']) links[k] = Object.assign({}, ...got.map((x) => x.links[k]));
    return { version: browser.version(), links, pageErrors };
  } catch (e) {
    return { error: String(e?.message || e).split('\n')[0] };
  } finally {
    if (browser) await browser.close().catch(() => {});
    await new Promise((res) => srv.close(res));
  }
}

/** The vector files and recorded heads of BEFORE that are not byte for byte the same now: {kept, changed}. */
function recordedBefore() {
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 1 << 28 });
  const list = git('ls-tree', '-r', '--name-only', BEFORE, '--', 'blockchain/test').toString().split('\n').filter((f) => /^blockchain\/test\/(vectors\/.+|[a-z]+-head\.json)$/.test(f));
  const changed = list.filter((f) => { const p = path.join(ROOT, f); return !fs.existsSync(p) || !fs.readFileSync(p).equals(git('show', `${BEFORE}:${f}`)); });
  return { kept: list.length, changed };
}

export async function run(ctx) {
  const r = new Report();
  const log = ctx?.log || console.log;
  const t0 = performance.now();
  const record = JSON.parse(fs.readFileSync(path.join(TEST, 'links-head.json'), 'utf8'));
  const era6 = JSON.parse(fs.readFileSync(path.join(TEST, 'vectors', 'era6.json'), 'utf8')), files = programFiles();
  try {
    const { kept, changed } = recordedBefore();
    r.atLeast(`vector files and recorded heads of ${BEFORE}, the commit before the delivery`, kept, MIN_KEPT);
    r.equal('those that are no longer byte for byte the same', changed, []);
  } catch (e) { r.ok(`git gives what ${BEFORE} recorded`, false, String(e?.message || e).split('\n')[0]); }

  // Chromium's workers beside Node's thread: nothing here measures time
  const chromium = ctx?.browser === false ? 'skipped (--no-browser)' : !engineOn('chromium') ? 'not run (--engine)' : null;
  const other = chromium === null ? inChromium(files) : null;
  const node = await linksProbe({ box, chain, crypto, canon, limits, Node, MemoryStorage, scenario, programs, apart, vectors, files, era6 });
  r.metric('nodeMs', node.ms);
  r.metric('speed', speedOf(node));
  linksChecks(r, 'Node', node, null, record);
  if (node.recorded) log(`links: ${node.recorded.head.height} blocks, head ${node.recorded.head.hash.slice(0, 16)}; the work done in a crowded group, % ${JSON.stringify(speedOf(node))}`);

  if (other === null) r.metric('engines', chromium);
  else {
    const c = await other;
    r.metric('engines', { chromium: c.version || c.error });
    if (c.error) r.ok('Chromium: the workers ran to the end', false, c.error);
    else {
      r.metric('chromiumMs', c.links.ms);
      linksChecks(r, 'Chromium', c.links, node, record);
      r.equal('Chromium: no page errors', c.pageErrors, []);
    }
  }
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}
