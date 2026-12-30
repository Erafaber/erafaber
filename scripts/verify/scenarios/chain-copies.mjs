// (chain-copies) One rule of all, a copy of it for each participant (delivery "chain-copies", blockchain/CONTRACT.md row
// 9b2): chain version 7. No game code. What is run is in lib/chain-copies-probe.mjs (its header lists the parts), the same
// code in Node and in two workers of Chromium, which share the parts; what is asked of it, with its thresholds, is in
// lib/chain-copies-checks.mjs:
//   - the recorded scenario of blockchain/test/copies-scenario.js ends on copies-head.json's head; a node that replays
//     every block, and one loaded from the snapshot of every height, end on it too;
//   - strangers whose refused orders come first take no turn from a copy's owner; from the player of a land that is one of
//     the chain's own programs, on chain version 6, they do (control);
//   - a vote changes the text of every copy in one block, a copy's owner alone never; a late node loaded with copies
//     linked, a message waiting and the vote open ends on the same head;
//   - a turn asked by one of a group's owners is every linked land's, at most one a block, against a model;
//   - each group run alone gives, joined, the block run whole; no copy writes under another's name;
//   - no order takes a copy's name and no name that imitates one is a program; blocks with a changed record are refused;
//   - every vector file and recorded head of the commit before the delivery is unchanged.
// Everything but the times is equal in Node and in Chromium. Firefox is no node of the World (chain-money.mjs).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { launch } from '../lib/chain-chromium.mjs';
import * as chain from '../../../blockchain/src/chain.js';
import * as canon from '../../../blockchain/src/canon.js';
import * as crypto from '../../../blockchain/src/crypto.js';
import * as registry from '../../../blockchain/src/registry.js';
import { Node, MemoryStorage } from '../../../blockchain/src/node.js';
import * as scenario from '../../../blockchain/test/copies-scenario.js';
import * as programs from '../../../blockchain/test/link-programs.js';
import * as copies from '../../../blockchain/test/copy-programs.js';
import * as rules from '../../../blockchain/test/rules-scenario.js';
import * as apart from '../../../blockchain/test/apart.js';
import { copiesProbe, PARTS } from '../lib/chain-copies-probe.mjs';
import { copiesChecks } from '../lib/chain-copies-checks.mjs';

export const name = 'chain-copies';
export const description = 'One rule of all, a copy for each participant (blockchain, row 9b2: chain v7): the recorded scenario\'s head, late nodes from every snapshot, strangers\' refused orders taking no turn from a copy\'s owner (and some from one program of the chain on v6), a vote changing every copy at the same block and its owner alone never, a turn asked by one owner given to every linked land and once a block, each group run alone equal to the block run whole, a copy\'s name neither taken nor imitated, forged blocks refused; the same in Node and Chromium';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BOX = path.join(ROOT, 'blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-copies-probe.mjs', 'chain-copies-worker.mjs'];
const WORKER_MS = 60000;      // a browser worker's share of the parts, at most
const BEFORE = 'b554596';     // the commit before the delivery: what it recorded stays byte for byte
const MIN_KEPT = 23;          // its vector files, the programs they name and its recorded heads
const SHARES = [['apart'], PARTS.filter((p) => p !== 'apart')]; // the parts each worker runs, about as long

/** Serves blockchain/src and blockchain/test read-only, the probe, the worker and an empty page, on a port the system picks. */
async function staticServer() {
  const allowed = /^\/(src|test)\/[A-Za-z0-9._/-]+\.(js|json)$/;
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-copies</title>');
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

/** What Chromium's workers give, all parts in one answer: {version, copies, pageErrors} or {error}. */
async function inChromium() {
  let pw;
  try { pw = await import('playwright-core'); } catch (e) { return { error: 'playwright-core is not installed: ' + e.message }; }
  const { srv, base } = await staticServer();
  let browser = null;
  try {
    browser = (await launch(pw.chromium)).browser;
    const page = await browser.newPage(), pageErrors = [];
    page.setDefaultTimeout(WORKER_MS + 10000);
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(`console: ${m.text()}`); });
    await page.goto(`${base}/page.html`);
    const got = await Promise.all(SHARES.map((parts) => page.evaluate(pageWorker, { url: '/chain-copies-worker.mjs', message: { parts }, ms: WORKER_MS })));
    const bad = got.find((x) => !x.ok);
    if (bad) return { error: String(bad.error).split('\n').slice(0, 3).join(' | ') };
    const all = Object.assign({}, ...got.map((x) => x.copies));
    for (const k of ['ms', 'errors']) all[k] = Object.assign({}, ...got.map((x) => x.copies[k]));
    return { version: browser.version(), copies: all, pageErrors };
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
  const list = git('ls-tree', '-r', '--name-only', BEFORE, '--', 'blockchain/test').toString().split('\n').filter((f) => /^blockchain\/test\/(vectors\/.+|[a-z0-9-]+-head\.json)$/.test(f));
  const changed = list.filter((f) => { const p = path.join(ROOT, f); return !fs.existsSync(p) || !fs.readFileSync(p).equals(git('show', `${BEFORE}:${f}`)); });
  return { kept: list.length, changed };
}

export async function run(ctx) {
  const r = new Report();
  const log = ctx?.log || console.log;
  const t0 = performance.now();
  const record = JSON.parse(fs.readFileSync(path.join(BOX, 'test', 'copies-head.json'), 'utf8'));
  try {
    const { kept, changed } = recordedBefore();
    r.atLeast(`vector files and recorded heads of ${BEFORE}, the commit before the delivery`, kept, MIN_KEPT);
    r.equal('those that are no longer byte for byte the same', changed, []);
  } catch (e) { r.ok(`git gives what ${BEFORE} recorded`, false, String(e?.message || e).split('\n')[0]); }

  // Chromium's workers beside Node's thread: nothing here measures time
  const chromium = ctx?.browser === false ? 'skipped (--no-browser)' : !engineOn('chromium') ? 'not run (--engine)' : null;
  const other = chromium === null ? inChromium() : null;
  const node = await copiesProbe({ chain, crypto, canon, registry, Node, MemoryStorage, scenario, programs, copies, rules, apart });
  r.metric('nodeMs', node.ms);
  if (node.attack) r.metric('turnsOf12', Object.fromEntries(node.attack.map((o) => [o.kind, o.turns.reduce((s, n) => s + n, 0)])));
  copiesChecks(r, 'Node', node, null, record);
  if (node.recorded && node.attack) log(`copies: ${node.recorded.head.height} blocks, head ${node.recorded.head.hash.slice(0, 16)}; turns kept under attack ${JSON.stringify(r.metrics.turnsOf12)}`);

  if (other === null) r.metric('engines', chromium);
  else {
    const c = await other;
    r.metric('engines', { chromium: c.version || c.error });
    if (c.error) r.ok('Chromium: the workers ran to the end', false, c.error);
    else {
      r.metric('chromiumMs', c.copies.ms);
      copiesChecks(r, 'Chromium', c.copies, node, record);
      r.equal('Chromium: no page errors', c.pageErrors, []);
    }
  }
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}
