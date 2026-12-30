// (chain-market) The market as programs (delivery "chain-market", blockchain/CONTRACT.md row 11b: blockchain/game/market.era, plans.era, works.era, build.era, land.era and
// world.era, on chain version 8). What is run is in lib/chain-market-probe.mjs (its header lists the parts), the same code in Node (threads) and in workers of Chromium, which
// share the parts alike; its inputs are built in Node from the real game (lib/chain-market-input.mjs) and no code of the game goes to the browser; what is asked, with its
// thresholds, is in lib/chain-market-checks.mjs:
//   - 24 lands offer, give, accept, cancel, decline, save and forget blueprints beside the real game's market: the same orders taken and refused for the same reasons, the same stocks,
//     storage, offers and blueprints two blocks later, all goods of lands and keeper counted after every block; a late node from a snapshot, a forged block, a replay;
//   - the same with messages to the keeper refused, its queue being full, and lost, its run failing: later, and nothing made or lost;
//   - two buyers of one offer in a block; a raider and a buyer in a block; raiders that reach what is offered; a seller that stands still;
//   - (delivery "chain-fair", row 11c) a seller that offers its valuable goods, or calls them back, in the block two raiders ask, while older offers of cheap goods are open: the raiders have what
//     the game's have, whoever's message comes first;
//   - a blueprint saved, sold, forgotten by its seller, placed by its buyer in several orders; the stockpile moved, and what keeps it in place; walls among the units of eight lands;
//   - orders and programs of others change nothing; and faults put into the programs on purpose are seen.
// Everything but the times is equal in Node and in Chromium. Firefox is no node of the World (chain-money.mjs).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Worker as NodeWorker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { launch } from '../lib/chain-chromium.mjs';
import { marketInputs } from '../lib/chain-market-input.mjs';
import { marketChecks } from '../lib/chain-market-checks.mjs';

export const name = 'chain-market';
export const description = 'The market as programs (blockchain, row 11b: chain v8): 24 lands offer, give, accept, cancel, decline and sell blueprints beside the real game\'s market, the same orders taken and refused, the same stocks and storage two blocks later, all goods of lands and keeper counted after every block, also with messages refused and lost; two buyers of one bow; a raid and an accept in one block; raiders that reach what is offered, also what is offered or called back as they arrive (row 11c); a seller asleep; a blueprint placed in several orders; the stockpile moved; walls among the units of eight lands; strangers that change nothing; faults put there on purpose seen; the same in Node and Chromium';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BOX = path.resolve(HERE, '../../../blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-market-probe.mjs', 'chain-market-worker.mjs'];
const WORKER_MS = 75000;      // a worker's share of the parts, at most
const SHARES = [['trade'], ['jam', 'crowd'], ['pile'], ['faults'], ['rivals', 'papers'], ['hides']];   // the parts each worker runs

/** Serves blockchain/src, blockchain/test and three modules of blockchain/game read-only, the probe, the worker, the inputs and an empty page; `refused`: what else was asked for. */
async function staticServer(inputs) {
  const allowed = /^\/((src|test)\/[A-Za-z0-9._/-]+\.(js|json)|game\/(lands|lands-numbers|load)\.js)$/, refused = [], body = JSON.stringify(inputs);
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, text) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(text); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-market</title>');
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
/** The answers of the shares as one: {market} or {error}. */
function joined(got) {
  const bad = got.find((x) => !x.ok);
  if (bad) return { error: firstLines(bad.error) };
  const all = Object.assign({}, ...got.map((x) => x.market));
  for (const k of ['ms', 'errors']) all[k] = Object.assign({}, ...got.map((x) => x.market[k]));
  return { market: all };
}

/** What a thread of lib/chain-market-node.mjs answers: {ok: true, market} or {ok: false, error}. */
function inThread(data) {
  return new Promise((resolve) => {
    const w = new NodeWorker(new URL('../lib/chain-market-node.mjs', import.meta.url), { workerData: data });
    const done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); };
    const timer = setTimeout(() => done({ ok: false, error: `no answer within ${WORKER_MS} ms` }), WORKER_MS);
    w.once('message', done);
    w.once('error', (e) => done({ ok: false, error: String((e && e.stack) || e) }));
    w.once('exit', (code) => done({ ok: false, error: `the thread ended (${code}) without an answer` }));
  });
}

/** What Chromium's workers give, all parts in one answer: {version, market, pageErrors, refused} or {error}. */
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
    const all = joined(await Promise.all(SHARES.map((parts) => page.evaluate(pageWorker, { url: '/chain-market-worker.mjs', message: { parts, inputs: '/inputs.json' }, ms: WORKER_MS }))));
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
  // as a browser is given them: plain data
  const inputs = JSON.parse(JSON.stringify(marketInputs()));
  // Chromium's workers beside Node's threads: nothing here measures time
  const chromium = ctx?.browser === false ? 'skipped (--no-browser)' : !engineOn('chromium') ? 'not run (--engine)' : null;
  const other = chromium === null ? inChromium(inputs) : null;
  const node = joined(await Promise.all(SHARES.map((parts) => inThread({ parts, inputs }))));

  if (node.error) r.ok('Node: the threads ran to the end', false, node.error);
  else {
    const x = node.market;
    r.metric('nodeMs', x.ms);
    if (x.trade) r.metric('trade', { orders: x.trade.orders.length, taken: x.trade.orders.filter((w) => w[3] === 0).length, keeperFuel: x.trade.fuel });
    if (x.jam) r.metric('jam', { refused: x.jam.refused, lost: x.jam.lost, blocks: x.jam.took });
    if (x.papers) r.metric('papers', { orders: x.papers.plan.orders });
    marketChecks(r, 'Node', x, null, inputs);
  }

  if (other === null) r.metric('engines', chromium);
  else {
    const c = await other;
    r.metric('engines', { chromium: c.version || c.error });
    if (c.error) r.ok('Chromium: the workers ran to the end', false, c.error);
    else {
      r.metric('chromiumMs', c.market.ms);
      marketChecks(r, 'Chromium', c.market, node.market || {}, inputs);
      r.equal('Chromium: no page errors; files asked for that are not the chain\'s, its tests\' or the lands\' (none of the game)', [c.pageErrors, c.refused], [[], []]);
    }
  }
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}
