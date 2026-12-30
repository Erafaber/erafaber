// (chain-page) The World of the chain in the shapes the page and the AI know (delivery "chain-page", blockchain/CONTRACT.md row 12c3: blockchain/game/page.js, seat.js, orders.js, tools.js, words.js, game-rules.js; chain
// version 9). What is played is in lib/chain-page-play.mjs (its header lists the steps), what is noted of it in lib/chain-page-probe.mjs, the same code in Node (a thread) and in a worker of Chromium; its inputs are built
// in Node (lib/chain-page-input.mjs) and no code of the game goes to the browser; what is asked, with its thresholds, is in lib/chain-page-checks.mjs:
//   - four players claim a land and play by the page's commands and the AI's tools alone, on two nodes with signed orders and blocks, one of which only takes the blocks;
//   - the same play on the old game (lib/chain-page-game.mjs, its recordings: blockchain/test/tape.js): the shapes of all messages and answers, what is taken, the words of the refusals;
//   - random Worlds of blockchain/test/'s own benches, with other seeds (Node alone).
// Chromium gives the digest Node gives. Firefox is no node of the World (chain-money.mjs).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Worker as NodeWorker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { launch } from '../lib/chain-chromium.mjs';
import { pageChecks, playChecks } from '../lib/chain-page-checks.mjs';
import { gamePlay } from '../lib/chain-page-game.mjs';
import { STOCK, pageInputs } from '../lib/chain-page-input.mjs';

export const name = 'chain-page';
export const description = 'The World of the chain in the shapes the page and the AI know (blockchain, row 12c3): four players claim a land and play through the page\'s commands and the AI\'s tools alone, every one of both; after each block the page made of the messages alone is the state read from the keys, at the writer\'s node and at one that only takes the blocks; the same play in the real game, fields, kinds, answers and the refusals\' words compared but for the stated list; other players\' words only marked; an order held, dropped, a block missed; random Worlds; the same digest in Node and Chromium';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BOX = path.resolve(HERE, '../../../blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-page-play.mjs', 'chain-page-probe.mjs', 'chain-page-worker.mjs'];
const WORKER_MS = 75000;      // a worker or a thread, at most
// random Worlds, [seats | beside, seed, options], a thread for each row: several seats with orders lost, late and dropped (lands-seat.js), random calls to the chain and the game (lands-beside.js). Other seeds than that
// folder's tests
const TROUBLE = { away: 1, branch: 3, drop: 2, late: 8, lose: 2, miss: 2 };
const PLAYS = [['seats', 930000, 8], ['seats', 930200, 8], ['beside', 930100, 20], ['beside', 930300, 20]].map(([kind, from, n]) => Array.from({ length: n }, (_, k) => [kind, from + k, kind === 'seats' && k % 2 ? { trouble: TROUBLE } : {}]));

/** Serves blockchain/src and the modules of blockchain/game a page needs read-only, the play, the probe, the worker, the inputs and an empty page; `refused`: what else was asked for. */
async function staticServer(inputs) {
  const allowed = /^\/(src\/[A-Za-z0-9._/-]+\.(js|json)|game\/(game-rules|lands|lands-numbers|load|notices|orders|page|seat|tools|words|world-genesis)\.js)$/, refused = [], body = JSON.stringify(inputs);
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, text) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(text); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-page</title>');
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
/** What a thread of lib/chain-page-node.mjs answers: {ok: true, page | plays} or {ok: false, error}. */
function inThread(data) {
  return new Promise((resolve) => {
    const w = new NodeWorker(new URL('../lib/chain-page-node.mjs', import.meta.url), { workerData: data });
    const done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); };
    const timer = setTimeout(() => done({ ok: false, error: `no answer within ${WORKER_MS} ms` }), WORKER_MS);
    w.once('message', done);
    w.once('error', (e) => done({ ok: false, error: String((e && e.stack) || e) }));
    w.once('exit', (code) => done({ ok: false, error: `the thread ended (${code}) without an answer` }));
  });
}

/** What Chromium's worker gives: {version, page: {digest, ms, stopped}, pageErrors, refused} or {error}. */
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
    const got = await page.evaluate(pageWorker, { url: '/chain-page-worker.mjs', message: { inputs: '/inputs.json' }, ms: WORKER_MS });
    return got.ok ? { version: browser.version(), page: got.page, pageErrors, refused } : { error: `${firstLines(got.error)} ${JSON.stringify([pageErrors, refused])}` };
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
  const inputs = pageInputs();
  // Chromium's worker beside Node's threads: nothing here measures time
  const chromium = ctx?.browser === false ? 'skipped (--no-browser)' : !engineOn('chromium') ? 'not run (--engine)' : null;
  const other = chromium === null ? inChromium(inputs) : null;
  const plays = PLAYS.map((list) => inThread({ plays: list })), thread = inThread({ inputs });
  let game = { log: [], marks: [], rules: { answer: { rules: {}, notes: {} } }, shapes: {}, stopped: '' };
  try { game = JSON.parse(JSON.stringify(await gamePlay(STOCK))); } catch (e) { game.stopped = firstLines(e?.stack || e); }
  const node = await thread;

  if (!node.ok) r.ok('Node: the thread ran to the end', false, firstLines(node.error));
  else {
    r.metric('nodeMs', node.page.ms); r.metric('blocks', node.page.blocks);
    r.metric('refusals', Object.fromEntries(node.page.log.filter((l) => !l.ok).map((l) => [l.step, l.error])));
    try { pageChecks(r, node.page, game); } catch (e) { r.ok('Node: what was found can be judged', false, firstLines(e?.stack || e)); }
  }
  const played = await Promise.all(plays), bad = played.find((p) => !p.ok);
  if (bad) r.ok('the random Worlds ran to the end', false, firstLines(bad.error)); else playChecks(r, played.flatMap((p) => p.plays));

  if (other === null) r.metric('engines', chromium);
  else {
    const c = await other;
    r.metric('engines', { chromium: c.version || c.error });
    if (c.error) r.ok('Chromium: the worker ran to the end', false, c.error);
    else {
      r.metric('chromiumMs', c.page.ms);
      r.equal('Chromium: the play goes to its end', c.page.stopped ?? null, null); r.equal('Chromium: one digest of all messages, answers and heads, as in Node', c.page.digest, node.ok ? node.page.digest : 'Node has none');
      r.equal('Chromium: no page errors; files asked for that are not the chain\'s or a page\'s (none of the game)', [c.pageErrors, c.refused], [[], []]);
    }
  }
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}
