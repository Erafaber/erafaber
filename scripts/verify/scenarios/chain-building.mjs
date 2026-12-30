// (chain-building) Building as programs (delivery "chain-building", blockchain/CONTRACT.md row 11a: blockchain/game/build.era, land.era and world.era, on chain
// version 8). What is run is in lib/chain-building-probe.mjs (its header lists the parts), the same code in Node (threads) and in workers of Chromium, which share
// the parts alike; its inputs are built in Node from the real game (lib/chain-building-input.mjs) and no code of the game goes to the browser; what is asked, with
// its thresholds, is in lib/chain-building-checks.mjs:
//   - eight lands build a house with a gate and a roof, a tower, beds, a crate, a well, traps, a sign and a campfire, plant and remove, recruit up to the housing and
//     dismiss, while their settlers work: after every block stock, parts, health, stations, nodes, units and walk grid are the real game's;
//   - 288 orders, a third of them at an edge of what is taken: the dry run, what the order does, and the game agree;
//   - a floor of 441 slabs and a tower on one pillar, shot down by a neighbour, the owner at play and silent: the parts that fall are the game's, within the blocks
//     blockchain/game/README.md states, all goods counted at every block; a late node from a snapshot in the middle, a block with one part changed, a replay;
//   - orders at the limit on a land of 600 parts, in peace and under fire: none ends for want of fuel, and the land's turns do all their ticks;
//   - building orders of a stranger, a neighbour and a stranger's program change nothing;
//   - a land that sent all its units away has a settler again.
// Everything but the times is equal in Node and in Chromium. Firefox is no node of the World (chain-money.mjs).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Worker as NodeWorker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { launch } from '../lib/chain-chromium.mjs';
import { buildingInputs } from '../lib/chain-building-input.mjs';
import { buildingChecks } from '../lib/chain-building-checks.mjs';

export const name = 'chain-building';
export const description = 'Building as programs (blockchain, row 11a: chain v8): eight lands build, plant, recruit and take down beside the real game with the same stock, parts, health, stations, nodes, units and walk grid; 288 orders asked first, a third at a limit, that do what the dry run and the game say; a floor and a tower on one pillar shot down with the owner at play and silent, within the blocks stated and all goods counted; orders at the limit on 600 parts under fire; strangers\' orders that change nothing; a part changed refused, a replay, a late node in the middle of a fall; the same in Node and Chromium';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BOX = path.resolve(HERE, '../../../blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-building-probe.mjs', 'chain-building-worker.mjs'];
const WORKER_MS = 75000;      // a worker's share of the parts, at most
const SHARES = [['floor'], ['tower'], ['work'], ['asked', 'siege', 'lone']];   // the parts each worker runs

/** Serves blockchain/src, blockchain/test and three modules of blockchain/game read-only, the probe, the worker, the inputs and an empty page; `refused`: what else was asked for. */
async function staticServer(inputs) {
  const allowed = /^\/((src|test)\/[A-Za-z0-9._/-]+\.(js|json)|game\/(lands|lands-numbers|load)\.js)$/, refused = [], body = JSON.stringify(inputs);
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, text) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(text); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-building</title>');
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
/** The answers of the shares as one: {building} or {error}. */
function joined(got) {
  const bad = got.find((x) => !x.ok);
  if (bad) return { error: firstLines(bad.error) };
  const all = Object.assign({}, ...got.map((x) => x.building));
  for (const k of ['ms', 'errors']) all[k] = Object.assign({}, ...got.map((x) => x.building[k]));
  return { building: all };
}

/** What a thread of lib/chain-building-node.mjs answers: {ok: true, building} or {ok: false, error}. */
function inThread(data) {
  return new Promise((resolve) => {
    const w = new NodeWorker(new URL('../lib/chain-building-node.mjs', import.meta.url), { workerData: data });
    const done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); };
    const timer = setTimeout(() => done({ ok: false, error: `no answer within ${WORKER_MS} ms` }), WORKER_MS);
    w.once('message', done);
    w.once('error', (e) => done({ ok: false, error: String((e && e.stack) || e) }));
    w.once('exit', (code) => done({ ok: false, error: `the thread ended (${code}) without an answer` }));
  });
}

/** What Chromium's workers give, all parts in one answer: {version, building, pageErrors, refused} or {error}. */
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
    const all = joined(await Promise.all(SHARES.map((parts) => page.evaluate(pageWorker, { url: '/chain-building-worker.mjs', message: { parts, inputs: '/inputs.json' }, ms: WORKER_MS }))));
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
  const inputs = buildingInputs();
  // Chromium's workers beside Node's threads: nothing here measures time
  const chromium = ctx?.browser === false ? 'skipped (--no-browser)' : !engineOn('chromium') ? 'not run (--engine)' : null;
  const other = chromium === null ? inChromium(inputs) : null;
  const node = joined(await Promise.all(SHARES.map((parts) => inThread({ parts, inputs }))));

  if (node.error) r.ok('Node: the threads ran to the end', false, node.error);
  else {
    const x = node.building;
    r.metric('nodeMs', x.ms);
    // blocks from the blow until the last part is down and until all is settled, and how many messages the land heard in them
    for (const p of ['floor', 'tower']) if (x[p]) r.metric(p, x[p].sides.map((s) => ({ how: s.how, down: s.down - s.hit, settled: s.settled - s.hit, heard: s.heard })));
    if (x.asked) r.metric('asked', x.asked.verdicts);
    buildingChecks(r, 'Node', x, null, inputs);
  }

  if (other === null) r.metric('engines', chromium);
  else {
    const c = await other;
    r.metric('engines', { chromium: c.version || c.error });
    if (c.error) r.ok('Chromium: the workers ran to the end', false, c.error);
    else {
      r.metric('chromiumMs', c.building.ms);
      buildingChecks(r, 'Chromium', c.building, node.building || {}, inputs);
      r.equal('Chromium: no page errors; files asked for that are not the chain\'s, its tests\' or the lands\' (none of the game)', [c.pageErrors, c.refused], [[], []]);
    }
  }
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}
