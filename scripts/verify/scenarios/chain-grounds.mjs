// (chain-grounds) Units gather on another's ground and on the ground of nobody (delivery "chain-grounds", blockchain/CONTRACT.md row 9e:
// blockchain/game/land.era, world.era and wild.era, on chain version 8). What is run is in lib/chain-grounds-probe.mjs (its header lists the
// parts), the same code in Node (threads) and in workers of Chromium, which share the parts alike; its inputs are built in Node from the real
// game (lib/chain-grounds-input.mjs) and no code of the game goes to the browser; what is asked, with its thresholds, is in
// lib/chain-grounds-checks.mjs:
//   - settlers of 24 lands bring goods home from another land's ground, the crater, and the wild of either kind of keeper, all goods counted at every
//     block; a block with a grant changed is refused; a replay, and a late node from a snapshot between a grant and its taking;
//   - two made situations beside the real game: the same loads, later by the blocks the README says;
//   - two lands at the last items of a node share them as in the game (until chain-rivals one had all);
//   - a truce covers the nodes of the owner's ground, not those of the wild it keeps;
//   - goods, nodes and grants with messages refused, lost and late on purpose, among raids and blows;
//   - no ask is given up without having been said;
//   - asks of 22 lands and of strangers' programs delay no blow at a land; strangers' orders and messages delay no ask at chain.wild.
// And of delivery "chain-rivals" (row 9e2):
//   - units of two lands at one node have what the real game gives them within an item, whoever keeps the node, with the names both ways round; a bush over 900 blocks within a
//     tenth; over many nodes neither the lower name nor the higher has more; a block with one's share given to the other is refused; a late node from a snapshot
//     between two rivals' asks and their answers;
//   - who has a node alone goes through the same states, block by block, as with the lands of the commit before that delivery (BEFORE); abroad until a land's first ask, and from
//     there on, since chain-fair, its settlers bring home the same loads, sooner.
// And of delivery "chain-fair" (row 11c):
//   - in a grove of full trees on a keeper's ground, 1, 3, 6 and 12 units a side, a visitor has nearly the part the real game gives it, and has not with the programs of the commit before;
//   - all goods, and every ask against its answer, with units that have asks out at several nodes and of several keepers.
// In Node alone: the two recorded scenarios of the lands end, land by land, as the lands of BEFORE end them on today's chain (lib/chain-lands-old.mjs), whose two
// heads are reached again; and every other recorded head, vector file and fixture of that commit is byte for byte the same. Everything but the times is equal in Node and in Chromium. Firefox is no node of the World (chain-money.mjs).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Worker as NodeWorker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { launch } from '../lib/chain-chromium.mjs';
import { groundsInputs, BEFORE } from '../lib/chain-grounds-input.mjs';
import { groundsChecks } from '../lib/chain-grounds-checks.mjs';

export const name = 'chain-grounds';
export const description = 'Units gather on another\'s ground and on the ground of nobody by message (blockchain, row 9e: chain v8): 24 lands bring goods home from another land\'s nodes, the crater and the wild of either keeper; two situations as in the real game; two lands at one node each with what the game gives it, whatever their names (row 9e2); a visitor in a grove with about the game\'s part (row 11c); a land alone as before; a truce that covers the owner\'s ground alone; all goods at every step with messages refused, lost and late; no ask given up unsaid; asks that delay no blow, strangers that delay no ask; a grant changed refused, a replay, a late node between a grant and its taking; the recorded scenarios of the lands ending as before the delivery; the same in Node and Chromium';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BOX = path.join(ROOT, 'blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-grounds-probe.mjs', 'chain-grounds-worker.mjs'];
const WORKER_MS = 75000;     // a worker's share of the parts, at most
const KEPT = /^blockchain\/(test\/(vectors\/.+|game\/.+|[a-z0-9-]+-head\.json)|game\/(game|move)\.era)$/;
const MOVED = ['blockchain/test/lands-head.json', 'blockchain/test/lands-war-head.json'];   // recorded again by the delivery: the lands' text is in them
const MIN_KEPT = 36;          // the files of BEFORE that KEPT names, but those of MOVED
const ENDS = 24 * 7 + 1;      // units, nodes, stock, stations, parts, heaps and grid of each land, and the World's grids
const SHARES = [['wide'], ['beside'], ['last', 'truce', 'goods'], ['turns'], ['besieged'], ['vein', 'bushes'], ['rivals', 'pairs'], ['grove', 'alone']]; // the parts each worker runs

/** Serves blockchain/src, blockchain/test and three modules of blockchain/game read-only, the probe, the worker and an empty page; `refused`: what else was asked for. */
async function staticServer() {
  const allowed = /^\/((src|test)\/[A-Za-z0-9._/-]+\.(js|json)|game\/(lands|lands-numbers|load)\.js)$/, refused = [];
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-grounds</title>');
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
/** The answers of the shares as one: {grounds} or {error}. */
function joined(got) {
  const bad = got.find((x) => !x.ok);
  if (bad) return { error: firstLines(bad.error) };
  const all = Object.assign({}, ...got.map((x) => x.grounds));
  for (const k of ['ms', 'errors']) all[k] = Object.assign({}, ...got.map((x) => x.grounds[k]));
  return { grounds: all };
}

/** What a thread of lib/chain-grounds-node.mjs answers: {ok: true, ...} or {ok: false, error}. */
function inThread(data) {
  return new Promise((resolve) => {
    const w = new NodeWorker(new URL('../lib/chain-grounds-node.mjs', import.meta.url), { workerData: data });
    const done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); };
    const timer = setTimeout(() => done({ ok: false, error: `no answer within ${WORKER_MS} ms` }), WORKER_MS);
    w.once('message', done);
    w.once('error', (e) => done({ ok: false, error: String((e && e.stack) || e) }));
    w.once('exit', (code) => done({ ok: false, error: `the thread ended (${code}) without an answer` }));
  });
}

/** What Chromium's workers give, all parts in one answer: {version, grounds, pageErrors, refused} or {error}. */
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
    const all = joined(await Promise.all(SHARES.map((parts) => page.evaluate(pageWorker, { url: '/chain-grounds-worker.mjs', message: { parts, inputs }, ms: WORKER_MS }))));
    return all.error ? all : { version: browser.version(), ...all, pageErrors, refused };
  } catch (e) {
    return { error: String(e?.message || e).split('\n')[0] };
  } finally {
    if (browser) await browser.close().catch(() => {});
    await new Promise((res) => srv.close(res));
  }
}

/** The files of BEFORE that KEPT names, but those of MOVED, and those that are not byte for byte the same now: {kept, changed}. */
function recordedBefore() {
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 1 << 28 });
  const list = git('ls-tree', '-r', '--name-only', BEFORE, '--', 'blockchain/test', 'blockchain/game').toString().split('\n').filter((f) => KEPT.test(f) && !MOVED.includes(f));
  const changed = list.filter((f) => { const p = path.join(ROOT, f); return !fs.existsSync(p) || !fs.readFileSync(p).equals(git('show', `${BEFORE}:${f}`)); });
  return { kept: list.length, changed };
}

export async function run(ctx) {
  const r = new Report();
  const log = ctx?.log || console.log;
  const t0 = performance.now();
  const inputs = groundsInputs();
  // Chromium's workers beside Node's threads: nothing here measures time
  const chromium = ctx?.browser === false ? 'skipped (--no-browser)' : !engineOn('chromium') ? 'not run (--engine)' : null;
  const other = chromium === null ? inChromium(inputs) : null;
  const ends = ['work', 'war'].map((which) => [which, Promise.all([inThread({ which, commit: BEFORE }), inThread({ which, commit: null })])]);
  const node = joined(await Promise.all(SHARES.map((parts) => inThread({ parts, inputs }))));
  try {
    const { kept, changed } = recordedBefore();
    r.atLeast(`row 9's programs and fixtures, vector files and recorded heads (but the lands' two) of ${BEFORE}, the commit before the delivery`, kept, MIN_KEPT);
    r.equal('those that are no longer byte for byte the same', changed, []);
  } catch (e) { r.ok(`git gives what ${BEFORE} recorded`, false, firstLines(e?.message || e)); }

  if (node.error) r.ok('Node: the threads ran to the end', false, node.error);
  else {
    const x = node.grounds;
    r.metric('nodeMs', x.ms);
    if (x.turns) r.metric('asks', x.turns.rows.map(({ at, asks, longest, over, unsaid }) => ({ at, asks, longest, over, unsaid: unsaid.length })));
    groundsChecks(r, 'Node', x, null, inputs);
    if (x.wide) log(`gathering abroad: ${x.wide.grants.granted} grants, ${x.wide.grants.abroad.nobody} of them on the ground of nobody; goods home ${Object.values(x.wide.home).reduce((a, h) => a + h.goods, 0)}`);
  }

  for (const [which, both] of ends) {
    const [was, now] = await both, T = `the recorded scenario of the lands' ${which}`, recorded = (x) => [x.record.height, x.record.hash, x.record.state, x.record.heads];
    if (!was.ok || !now.ok) { r.ok(`${T}, with the lands of ${BEFORE} and with today's: it ran`, false, firstLines(was.error || now.error)); continue; }
    r.equal(`${T}: with the lands of ${BEFORE}, on today's chain, the head they recorded; its checks that failed`, [was.head, was.failed], [recorded(was), []]);
    r.equal(`${T}: with today's lands, the head recorded now; its checks that failed`, [now.head, now.failed], [recorded(now), []]);
    r.equal(`${T}: things compared at its end (units, nodes, stock, stations, parts, heaps and walk grid of each land, and the World's grids and parts)`, [Object.keys(was.end).length, Object.keys(now.end).length], [ENDS, ENDS]);
    r.equal(`${T}: those that are not at the end what they are with the lands of ${BEFORE}`, Object.keys(was.end).filter((k) => was.end[k] !== now.end[k]), []);
  }

  if (other === null) r.metric('engines', chromium);
  else {
    const c = await other;
    r.metric('engines', { chromium: c.version || c.error });
    if (c.error) r.ok('Chromium: the workers ran to the end', false, c.error);
    else {
      r.metric('chromiumMs', c.grounds.ms);
      groundsChecks(r, 'Chromium', c.grounds, node.grounds || {}, inputs);
      r.equal('Chromium: no page errors; files asked for that are not the chain\'s, its tests\' or the lands\' (none of the game)', [c.pageErrors, c.refused], [[], []]);
    }
  }
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}
