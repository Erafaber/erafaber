// (chain-inbox) An inbox that says who may write to it (delivery "chain-inbox", blockchain/CONTRACT.md row 9d2): chain version 8.
// What is run is in lib/chain-inbox-probe.mjs (its header lists the parts), the same code in Node and in a worker of Chromium;
// what is asked of it, with its thresholds, is in lib/chain-inbox-checks.mjs:
//   - the recorded scenario of blockchain/test/inbox-scenario.js ends on inbox-head.json's head; a node that replays every block, and
//     one loaded from the snapshot of every height, end on it too;
//   - what a list of senders may hold, every refusal, and chain versions 5 to 7, which know no such field;
//   - an inbox that names its senders is, block by block, under hundreds of messages of 61 owners what it is without them; without
//     its list it is not (control);
//   - names that look like a named one, and values that say they are one's, are refused; the sender reads why, and paid its send alone;
//   - a vote changes the list while messages wait, in every copy alike;
//   - blocks whose record of the refused or whose draw was changed are refused.
// In Node alone, what existed before stays: every vector file, fixture, program of the game and recorded head of the commit before the
// delivery byte for byte, but the lands' two heads, recorded again on version 8; those two are reached again on version 7.
// Everything but the times is equal in Node and in Chromium. Firefox is no node of the World (chain-money.mjs).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Worker as NodeWorker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { launch } from './browser.mjs';
import * as chain from '../../../blockchain/src/chain.js';
import * as crypto from '../../../blockchain/src/crypto.js';
import { Node, MemoryStorage } from '../../../blockchain/src/node.js';
import * as scenario from '../../../blockchain/test/inbox-scenario.js';
import * as programs from '../../../blockchain/test/link-programs.js';
import * as copies from '../../../blockchain/test/copy-programs.js';
import * as senders from '../../../blockchain/test/message-programs.js';
import * as rules from '../../../blockchain/test/rules-scenario.js';
import { inboxProbe, PARTS } from '../lib/chain-inbox-probe.mjs';
import { inboxChecks } from '../lib/chain-inbox-checks.mjs';

export const name = 'chain-inbox';
export const description = 'An inbox that says who may write to it (blockchain, row 9d2: chain v8): the recorded head, a replay and late nodes from every snapshot; every refusal of a bad list, and versions 5 to 7 that know none; an inbox under 366 strangers\' messages a block the same, block by block, as without them; names that imitate a named one refused; what the refused sender reads and pays; a vote that changes the list while messages wait; forged blocks refused; the heads and vectors of versions 1 to 7 as they were; the same in Node and Chromium';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BOX = path.join(ROOT, 'blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-inbox-probe.mjs', 'chain-inbox-worker.mjs'];
const WORKER_MS = 60000;      // the browser's worker, and each of Node's threads, at most
const BEFORE = '30a62ca';     // the commit before the delivery
const KEPT = /^blockchain\/(test\/(vectors\/.+|game\/.+|[a-z0-9-]+-head\.json)|game\/(game|move|land|world)\.era)$/;
const LANDS = { work: 'blockchain/test/lands-head.json', war: 'blockchain/test/lands-war-head.json' };   // recorded again, on version 8
const MIN_KEPT = 37;          // the files of BEFORE that KEPT names, but the two of LANDS

/** Serves blockchain/src and blockchain/test read-only, the probe, the worker and an empty page, on a port the system picks. */
async function staticServer() {
  const allowed = /^\/(src|test)\/[A-Za-z0-9._/-]+\.(js|json)$/;
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-inbox</title>');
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

/** What Chromium's worker gives: {version, inbox, pageErrors} or {error}. */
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
    const got = await page.evaluate(pageWorker, { url: '/chain-inbox-worker.mjs', message: { parts: PARTS }, ms: WORKER_MS });
    if (!got.ok) return { error: String(got.error).split('\n').slice(0, 3).join(' | ') };
    return { version: browser.version(), inbox: got.inbox, pageErrors };
  } catch (e) {
    return { error: String(e?.message || e).split('\n')[0] };
  } finally {
    if (browser) await browser.close().catch(() => {});
    await new Promise((res) => srv.close(res));
  }
}

/** A recorded scenario of the lands on chain version 7, in a thread: its summary or {error}. */
function landsOnSeven(which) {
  return new Promise((resolve) => {
    const w = new NodeWorker(new URL('../lib/chain-inbox-node.mjs', import.meta.url), { workerData: { which } });
    const done = (x) => { clearTimeout(timer); w.terminate(); resolve(x.ok ? x.summary : { error: String(x.error).split('\n').slice(0, 3).join(' | ') }); };
    const timer = setTimeout(() => done({ ok: false, error: `no answer within ${WORKER_MS} ms` }), WORKER_MS);
    w.once('message', done);
    w.once('error', (e) => done({ ok: false, error: String((e && e.stack) || e) }));
    w.once('exit', (code) => done({ ok: false, error: `the thread ended (${code}) without an answer` }));
  });
}

const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 1 << 28 });
/** The files of BEFORE that KEPT names, but the lands' heads, and are not byte for byte the same now: {kept, changed}. */
function recordedBefore() {
  const list = git('ls-tree', '-r', '--name-only', BEFORE, '--', 'blockchain/test', 'blockchain/game').toString().split('\n').filter((f) => KEPT.test(f) && !Object.values(LANDS).includes(f));
  const changed = list.filter((f) => { const p = path.join(ROOT, f); return !fs.existsSync(p) || !fs.readFileSync(p).equals(git('show', `${BEFORE}:${f}`)); });
  return { kept: list.length, changed };
}

export async function run(ctx) {
  const r = new Report();
  const log = ctx?.log || console.log;
  const t0 = performance.now();
  const record = JSON.parse(fs.readFileSync(path.join(BOX, 'test', 'inbox-head.json'), 'utf8'));

  // Chromium's worker and the threads beside Node's own: nothing here measures time
  const chromium = ctx?.browser === false ? 'skipped (--no-browser)' : !engineOn('chromium') ? 'not run (--engine)' : null;
  const other = chromium === null ? inChromium() : null, seven = Object.keys(LANDS).map((which) => [which, landsOnSeven(which)]);
  try {
    const { kept, changed } = recordedBefore();
    r.atLeast(`programs of the game, fixtures, vector files and recorded heads (but the lands' two) of ${BEFORE}, the commit before the delivery`, kept, MIN_KEPT);
    r.equal('those that are no longer byte for byte the same', changed, []);
  } catch (e) { r.ok(`git gives what ${BEFORE} recorded`, false, String(e?.message || e).split('\n')[0]); }
  const node = await inboxProbe({ chain, crypto, Node, MemoryStorage, scenario, programs, copies, senders, rules });
  r.metric('nodeMs', node.ms);
  inboxChecks(r, 'Node', node, null, record);
  if (node.recorded) log(`inboxes that name their senders: ${node.recorded.head.height} blocks, head ${node.recorded.head.hash.slice(0, 16)}`);

  for (const [which, answer] of seven) {
    const s = await answer, T = `the recorded scenario of the lands' ${which} on chain version 7, their inbox without a list`;
    try {
      const was = JSON.parse(git('show', `${BEFORE}:${LANDS[which]}`).toString());
      r.equal(`${T}: the head ${BEFORE} recorded (height, hash, state digest, every block's head); its checks that failed`, s.error || [s.height, s.hash, s.state, s.heads, s.failed], [was.height, was.hash, was.state, was.heads, []]);
    } catch (e) { r.ok(`${T}: git gives the head of ${BEFORE}`, false, String(e?.message || e).split('\n')[0]); }
  }

  if (other === null) r.metric('engines', chromium);
  else {
    const c = await other;
    r.metric('engines', { chromium: c.version || c.error });
    if (c.error) r.ok('Chromium: the worker ran to the end', false, c.error);
    else {
      r.metric('chromiumMs', c.inbox.ms);
      inboxChecks(r, 'Chromium', c.inbox, node, record);
      r.equal('Chromium: no page errors', c.pageErrors, []);
    }
  }
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}
