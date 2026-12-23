// (chain-lands) A land as a program, one rule with a copy for each player (delivery "chain-lands", blockchain/CONTRACT.md row 9c:
// blockchain/game/land.era and world.era; on chain version 8 since row 9d2). What is run is in lib/chain-lands-probe.mjs (its header lists the
// parts), the same code in Node and in three workers of Chromium, which share the parts; its inputs are built in Node from the real
// game (lib/chain-lands-input.mjs) and no code of the game goes to the browser; what is asked, with its thresholds, is in
// lib/chain-lands-checks.mjs:
//   - the recorded scenario of blockchain/test/lands-programs.js ends on lands-head.json's head;
//   - 24 lands played by their participants' orders on two nodes, a turn of ten ticks a block, are after every block what the real
//     game holds at the same tick; three whose participants send nothing for ten blocks stand still and go on; a replay and a late node;
//   - strangers' orders, first in every block, take no turn; two turns asked in a block give one;
//   - no key of a land is written but by its own copy for its own participant; what a program, the same text, the rule itself try;
//   - the fuel of a turn of 10 settlers; turns on little fuel do fewer ticks through the same states;
//   - a vote changes every land's text in one block, at work;
//   - row 9's programs and fixtures, every vector file and every recorded head of the commit before the delivery are unchanged.
// Everything but the times is equal in Node and in Chromium. Firefox is no node of the World (chain-money.mjs).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { launch } from './browser.mjs';
import * as crypto from '../../../blockchain/src/crypto.js';
import { Node, MemoryStorage } from '../../../blockchain/src/node.js';
import * as lands from '../../../blockchain/game/lands.js';
import * as core from '../../../blockchain/game/lands-core.js';
import * as load from '../../../blockchain/game/load.js';
import * as programs from '../../../blockchain/test/lands-programs.js';
import * as links from '../../../blockchain/test/link-programs.js';
import * as rules from '../../../blockchain/test/rules-scenario.js';
import { landsInputs } from '../lib/chain-lands-input.mjs';
import { landsProbe } from '../lib/chain-lands-probe.mjs';
import { landsChecks } from '../lib/chain-lands-checks.mjs';

export const name = 'chain-lands';
export const description = 'A land as a program, a copy for each player (blockchain, row 9c: chain v8): the recorded head; 24 lands played by their participants\' orders on two nodes equal to the real game after every block, three silent for ten blocks standing still and going on, a replay and a late node; strangers first in every block taking no turn, one turn a block; no key of a land written but by its own copy; the fuel of a turn and turns on little fuel; a vote changing every land\'s text in one block; the same in Node and Chromium';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BOX = path.join(ROOT, 'blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-lands-probe.mjs', 'chain-lands-worker.mjs'];
const WORKER_MS = 60000;      // a browser worker's share of the parts, at most
const BEFORE = '041c52e';     // the commit before the delivery: what it recorded, and row 9's programs, stay byte for byte
const KEPT = /^blockchain\/(test\/(vectors\/.+|game\/.+|[a-z0-9-]+-head\.json)|game\/(game|move)\.era)$/;
const MIN_KEPT = 35;          // 15 vector files with their programs, 9 recorded heads, 9 fixtures, 2 programs of row 9
const SHARES = [['recorded'], ['day'], ['attack', 'writers', 'fuel', 'vote']]; // the parts each worker runs

/** Serves blockchain/src, blockchain/test and four modules of blockchain/game read-only (lands.js imports lands-numbers.js since row 9d), the probe, the worker and an empty page; `refused`: what else was asked for. */
async function staticServer() {
  const allowed = /^\/((src|test)\/[A-Za-z0-9._/-]+\.(js|json)|game\/(lands|lands-core|lands-numbers|load)\.js)$/, refused = [];
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-lands</title>');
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

/** What Chromium's workers give, all parts in one answer: {version, lands, pageErrors, refused} or {error}. */
async function inChromium(inputs) {
  let pw;
  try { pw = await import('playwright-core'); } catch (e) { return { error: 'playwright-core is not installed: ' + e.message }; }
  const { srv, base, refused } = await staticServer();
  let browser = null;
  try {
    browser = (await launch(pw.chromium)).browser;
    const page = await browser.newPage(), pageErrors = [];
    page.setDefaultTimeout(WORKER_MS + 10000);
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(`console: ${m.text()}`); });
    await page.goto(`${base}/page.html`);
    const got = await Promise.all(SHARES.map((parts) => page.evaluate(pageWorker, { url: '/chain-lands-worker.mjs', message: { parts, inputs }, ms: WORKER_MS })));
    const bad = got.find((x) => !x.ok);
    if (bad) return { error: String(bad.error).split('\n').slice(0, 3).join(' | ') };
    const all = Object.assign({}, ...got.map((x) => x.lands));
    for (const k of ['ms', 'errors']) all[k] = Object.assign({}, ...got.map((x) => x.lands[k]));
    return { version: browser.version(), lands: all, pageErrors, refused };
  } catch (e) {
    return { error: String(e?.message || e).split('\n')[0] };
  } finally {
    if (browser) await browser.close().catch(() => {});
    await new Promise((res) => srv.close(res));
  }
}

/** The files of BEFORE that KEPT names and are not byte for byte the same now: {kept, changed}. */
function recordedBefore() {
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 1 << 28 });
  const list = git('ls-tree', '-r', '--name-only', BEFORE, '--', 'blockchain/test', 'blockchain/game').toString().split('\n').filter((f) => KEPT.test(f));
  const changed = list.filter((f) => { const p = path.join(ROOT, f); return !fs.existsSync(p) || !fs.readFileSync(p).equals(git('show', `${BEFORE}:${f}`)); });
  return { kept: list.length, changed };
}

export async function run(ctx) {
  const r = new Report();
  const log = ctx?.log || console.log;
  const t0 = performance.now();
  const record = JSON.parse(fs.readFileSync(path.join(BOX, 'test', 'lands-head.json'), 'utf8'));
  try {
    const { kept, changed } = recordedBefore();
    r.atLeast(`row 9's programs and fixtures, vector files and recorded heads of ${BEFORE}, the commit before the delivery`, kept, MIN_KEPT);
    r.equal('those that are no longer byte for byte the same', changed, []);
  } catch (e) { r.ok(`git gives what ${BEFORE} recorded`, false, String(e?.message || e).split('\n')[0]); }

  const inputs = landsInputs();
  for (const s of ['harvesting', 'hauling', 'eating', 'drinking', 'sleeping']) r.ok(`the day of the real game holds a settler ${s}`, inputs.day.seen.includes(s), inputs.day.seen);
  // Chromium's workers beside Node's thread: nothing here measures time
  const chromium = ctx?.browser === false ? 'skipped (--no-browser)' : !engineOn('chromium') ? 'not run (--engine)' : null;
  const other = chromium === null ? inChromium(inputs) : null;
  const node = await landsProbe({ crypto, Node, MemoryStorage, lands, core, load, programs, links, rules }, inputs);
  r.metric('nodeMs', node.ms);
  if (node.fuel) r.metric('turnFuel', { median: node.fuel.median, worst: node.fuel.worst, floor: node.fuel.floor, onAChain: node.attack?.worstTurn });
  landsChecks(r, 'Node', node, null, record);
  if (node.day && node.fuel) log(`lands: ${node.day.count.units} units and ${node.day.count.nodes} nodes beside the game, the farthest ${(node.day.count.worst / 10000).toFixed(4)}; a turn of 10 settlers ${node.fuel.median} fuel, worst ${node.fuel.worst}`);

  if (other === null) r.metric('engines', chromium);
  else {
    const c = await other;
    r.metric('engines', { chromium: c.version || c.error });
    if (c.error) r.ok('Chromium: the workers ran to the end', false, c.error);
    else {
      r.metric('chromiumMs', c.lands.ms);
      landsChecks(r, 'Chromium', c.lands, node, record);
      r.equal('Chromium: no page errors; files asked for that are not the chain\'s, its tests\' or the lands\' (none of the game)', [c.pageErrors, c.refused], [[], []]);
    }
  }
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}
