// (chain-lands) A land as a program, one rule with a copy for each player (delivery "chain-lands", blockchain/CONTRACT.md row 9c:
// blockchain/game/land.era and world.era; on chain version 8 since row 9d2). What is run is in lib/chain-lands-probe.mjs (its header lists the
// parts; those of delivery chain-needs, row 10, are in lib/chain-lands-needs-probe.mjs), the same code in five threads of Node (lib/chain-lands-node.mjs) and in five workers of Chromium, which share the parts; its inputs are built in Node from the real
// game (lib/chain-lands-input.mjs) and no code of the game goes to the browser; what is asked, with its thresholds, is in
// lib/chain-lands-checks.mjs:
//   - the recorded scenario of blockchain/test/lands-programs.js ends on lands-head.json's head;
//   - 24 lands played by their participants' orders on two nodes, a turn of ten ticks a block, are after every block what the real
//     game holds at the same tick; three whose participants send nothing for ten blocks stand still and go on; a replay and a late node;
//   - of that day every unit's needs at every tick between two blocks, read through chain.world's view, are the game's to the last bit, no need is due later than
//     the game's unit looks after it, and every unit drawn from the keys of two blocks is within 0.0045 of a unit of the game's;
//   - a land of 12 idle settlers beside the same land with the text of the commit before chain-needs: the same keys once read, what a quiet turn costs, woken at the
//     same block by hunger, an order and raiders; a late node from a snapshot of a quiet stretch; a block whose needs or due tick was changed is refused;
//   - units that walk, turn, work, fight, sleep in a bed and die, drawn from the keys of two blocks;
//   - the lands' two recorded scenarios after every block as the lands of the commit before chain-needs leave them, needs read at the tick (their run: Node alone);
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
import { Worker as NodeWorker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { launch } from '../lib/chain-chromium.mjs';
import { landsInputs, OLD } from '../lib/chain-lands-input.mjs';
import { landsChecks } from '../lib/chain-lands-checks.mjs';

export const name = 'chain-lands';
export const description = 'A land as a program, a copy for each player (blockchain, rows 9c and 10: chain v8): the recorded head; 24 lands played by their participants\' orders on two nodes equal to the real game after every block, three silent for ten blocks standing still and going on, a replay and a late node; strangers first in every block taking no turn, one turn a block; no key of a land written but by its own copy; the fuel of a turn and turns on little fuel; a vote changing every land\'s text in one block; needs read at every tick as the game\'s, a quiet land beside the text before, units drawn from the keys of two blocks, the recorded scenarios block by block as before row 10; the same in Node and Chromium';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BOX = path.join(ROOT, 'blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-lands-probe.mjs', 'chain-lands-needs-probe.mjs', 'chain-lands-worker.mjs'];
const WORKER_MS = 75000;      // a worker's share of the parts, at most
const BEFORE = '041c52e';     // the commit before the delivery: what it recorded, and row 9's programs, stay byte for byte
const KEPT = /^blockchain\/(test\/(vectors\/.+|game\/.+|[a-z0-9-]+-head\.json)|game\/(game|move)\.era)$/;
const MIN_KEPT = 35;          // 15 vector files with their programs, 9 recorded heads, 9 fixtures, 2 programs of row 9
const SHARES = [['recorded'], ['day'], ['attack', 'writers', 'fuel', 'vote'], ['war', 'track'], ['quiet']]; // the parts each worker runs
const MIN_READ = 750;         // a land after a block, of a recorded scenario: 31 blocks or more of 24 lands and chain.wild

/** Serves blockchain/src, blockchain/test and four modules of blockchain/game read-only (lands.js imports lands-numbers.js since row 9d), the probe, the worker, its inputs and an empty page; `refused`: what else was asked for. */
async function staticServer(inputs) {
  const allowed = /^\/((src|test)\/[A-Za-z0-9._/-]+\.(js|json)|game\/(lands|lands-core|lands-numbers|load)\.js)$/, refused = [];
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-lands</title>');
    if (rel === '/inputs.json') return send('application/json', inputs);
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

/** The answers of the shares as one: {lands} or {error}. */
function joined(got) {
  const bad = got.find((x) => !x.ok);
  if (bad) return { error: String(bad.error).split('\n').slice(0, 3).join(' | ') };
  const all = Object.assign({}, ...got.map((x) => x.lands));
  for (const k of ['ms', 'errors']) all[k] = Object.assign({}, ...got.map((x) => x.lands[k]));
  return { lands: all };
}

/** What a thread of lib/chain-lands-node.mjs answers: {ok: true, ...} or {ok: false, error}. */
function inThread(data) {
  return new Promise((resolve) => {
    const w = new NodeWorker(new URL('../lib/chain-lands-node.mjs', import.meta.url), { workerData: data });
    const done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); };
    const timer = setTimeout(() => done({ ok: false, error: `no answer within ${WORKER_MS} ms` }), WORKER_MS);
    w.once('message', done);
    w.once('error', (e) => done({ ok: false, error: String((e && e.stack) || e) }));
    w.once('exit', (code) => done({ ok: false, error: `the thread ended (${code}) without an answer` }));
  });
}

/** What Chromium's workers give, all parts in one answer: {version, lands, pageErrors, refused} or {error}. */
async function inChromium(inputs) {
  let pw;
  try { pw = await import('playwright-core'); } catch (e) { return { error: 'playwright-core is not installed: ' + e.message }; }
  const { srv, base, refused } = await staticServer(JSON.stringify(inputs));
  let browser = null;
  try {
    browser = (await launch(pw.chromium)).browser;
    const page = await browser.newPage(), pageErrors = [];
    page.setDefaultTimeout(WORKER_MS + 10000);
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(`console: ${m.text()}`); });
    await page.goto(`${base}/page.html`);
    const all = joined(await Promise.all(SHARES.map((parts) => page.evaluate(pageWorker, { url: '/chain-lands-worker.mjs', message: { parts }, ms: WORKER_MS }))));
    return all.error ? all : { version: browser.version(), ...all, pageErrors, refused };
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
  const head = (name) => JSON.parse(fs.readFileSync(path.join(BOX, 'test', name), 'utf8')), records = { work: head('lands-head.json'), war: head('lands-war-head.json') };
  try {
    const { kept, changed } = recordedBefore();
    r.atLeast(`row 9's programs and fixtures, vector files and recorded heads of ${BEFORE}, the commit before the delivery`, kept, MIN_KEPT);
    r.equal('those that are no longer byte for byte the same', changed, []);
  } catch (e) { r.ok(`git gives what ${BEFORE} recorded`, false, String(e?.message || e).split('\n')[0]); }

  const inputs = landsInputs();
  for (const s of ['harvesting', 'hauling', 'eating', 'drinking', 'sleeping']) r.ok(`the day of the real game holds a settler ${s}`, inputs.day.seen.includes(s), inputs.day.seen);
  // Chromium's workers beside Node's threads: nothing here measures time
  const chromium = ctx?.browser === false ? 'skipped (--no-browser)' : !engineOn('chromium') ? 'not run (--engine)' : null;
  const other = chromium === null ? inChromium(inputs) : null;
  const before = ['work', 'war'].map((which) => [which, inThread({ which, commit: OLD })]);
  const threads = joined(await Promise.all(SHARES.map((parts) => inThread({ parts, inputs })))), node = threads.lands || { ms: {}, errors: { threads: threads.error } };
  r.metric('nodeMs', node.ms);
  if (node.fuel) r.metric('turnFuel', { median: node.fuel.median, worst: node.fuel.worst, floor: node.fuel.floor, onAChain: node.attack?.worstTurn });
  landsChecks(r, 'Node', node, null, records);
  if (node.quiet) r.metric('quietFuel', node.quiet.fuel);
  for (const [which, run] of before) {
    const was = await run, now = node[which === 'work' ? 'recorded' : 'war'], T = `the recorded scenario of the lands' ${which}`;
    if (!was.ok || !now) { r.ok(`${T}, with the lands of ${OLD} and with today's: it ran`, false, was.ok ? 'today\'s did not' : String(was.error).split('\n').slice(0, 3).join(' | ')); continue; }
    r.equal(`${T}: with the lands of ${OLD}, on today's chain, the head they recorded; its checks that failed`, [was.head, was.failed], [[was.record.height, was.record.hash, was.record.state, was.record.heads], []]);
    r.atLeast(`${T}: lands compared after a block, chain.wild one of them`, was.read.length, MIN_READ);
    r.equal(`${T}: how many today's lands give, and those that hold anything else than with the lands of ${OLD}, needs and timers read at the tick (block, land)`, [now.read.length, was.read.filter((z, i) => z !== now.read[i]).map((z) => z.replace(/ \w+$/, '')).slice(0, 8)], [was.read.length, []]);
  }
  if (node.day && node.fuel) log(`lands: ${node.day.count.units} units and ${node.day.count.nodes} nodes beside the game, the farthest ${(node.day.count.worst / 10000).toFixed(4)}; a turn of 10 settlers ${node.fuel.median} fuel, worst ${node.fuel.worst}`);

  if (other === null) r.metric('engines', chromium);
  else {
    const c = await other;
    r.metric('engines', { chromium: c.version || c.error });
    if (c.error) r.ok('Chromium: the workers ran to the end', false, c.error);
    else {
      r.metric('chromiumMs', c.lands.ms);
      landsChecks(r, 'Chromium', c.lands, node, records);
      r.equal('Chromium: no page errors; files asked for that are not the chain\'s, its tests\' or the lands\' (none of the game)', [c.pageErrors, c.refused], [[], []]);
    }
  }
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}
