// (chain-absent) A land given up (delivery "chain-absent", blockchain/CONTRACT.md row 12b: blockchain/game/claims.era `main`, a seed that says `every`, and what the land, the wild, the market and the
// blueprints do when it tells them; chain version 8). What is run is in lib/chain-absent-probe.mjs (its header lists the parts), the same code in Node (threads) and in workers of Chromium, which share
// the parts; its inputs are built in Node (lib/chain-absent-input.mjs) and no code of the game goes to the browser; what is asked, with its thresholds, is in lib/chain-absent-checks.mjs, which gives the
// old game (its recordings, blockchain/test/tape.js) the same absences:
//   - three nodes, 23 lands and one that is claimed and never begins: an empty land and a built one given up at the block the rule says, one that comes back in time keeps all; what the land beside had
//     under way (digging, a load granted, a raid, an offer, a blueprint bought); the plots drawn again; the same participant refused with the reason, then claiming; one keeper a node and all goods counted
//     at every block; a replay, and a node from a snapshot in the middle of a closing;
//   - the game's own 30 minutes and 7 days, to the block;
//   - the next holder, or the same one, finds no key of before; a World of which all went away has the keys of one nobody was in;
//   - random Worlds with all of it at once (Node alone).
// Everything but the times is equal in Node and in Chromium. Firefox is no node of the World (chain-money.mjs).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Worker as NodeWorker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { launch } from '../lib/chain-chromium.mjs';
import { absentInputs } from '../lib/chain-absent-input.mjs';
import { absentChecks, gameSays, playChecks } from '../lib/chain-absent-checks.mjs';

export const name = 'chain-absent';
export const description = 'A land given up (blockchain, row 12b: chain v8): on three nodes an empty land and a built one lose their plots at the block the rule says, as in the real game, and one that comes back in time keeps all; what a neighbour had under way with them: digging, a load, a raid, an offer, a blueprint; the plots drawn again with nothing of before; the same participant refused with the reason, then claiming again; names free; one keeper a node and all goods counted at every block; the game\'s 30 minutes and 7 days; every land gone at once; random Worlds; a replay, a node from the middle of a closing; the same in Node and Chromium';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BOX = path.resolve(HERE, '../../../blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-absent-probe.mjs', 'chain-absent-worker.mjs'];
const WORKER_MS = 75000;      // a worker's share of the parts, at most
const SHARES = [['world'], ['times', 'next', 'all']];   // the parts each worker runs
// random Worlds, [seed, blockchain/test/lands-absent.js absences' options], a thread for each row. Other seeds than that folder's tests; fate: messages refused, lost and late of ten; miss: of ten blocks those in which the rule has no room
const PLAYS = [[[203, { blocks: 110, fate: [1, 1, 1], miss: 2 }], [206, { blocks: 110, fate: [0, 0, 6] }]], [[204, { blocks: 110, fate: [3, 0, 0] }], [205, { blocks: 110, fate: [0, 3, 0], miss: 4 }]], [[202, { blocks: 110 }]], [[207, { blocks: 70, lands: 24 }]]];

/** Serves blockchain/src, blockchain/test and three modules of blockchain/game read-only, the probe, the worker, the inputs and an empty page; `refused`: what else was asked for. */
async function staticServer(inputs) {
  const allowed = /^\/((src|test)\/[A-Za-z0-9._/-]+\.(js|json)|game\/(lands|lands-numbers|load)\.js)$/, refused = [], body = JSON.stringify(inputs);
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, text) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(text); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-absent</title>');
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
/** The answers of the shares as one: {absent} or {error}. */
function joined(got) {
  const bad = got.find((x) => !x.ok);
  if (bad) return { error: firstLines(bad.error) };
  const all = Object.assign({}, ...got.map((x) => x.absent));
  for (const k of ['ms', 'errors']) all[k] = Object.assign({}, ...got.map((x) => x.absent[k]));
  return { absent: all };
}

/** What a thread of lib/chain-absent-node.mjs answers: {ok: true, absent | plays} or {ok: false, error}. */
function inThread(data) {
  return new Promise((resolve) => {
    const w = new NodeWorker(new URL('../lib/chain-absent-node.mjs', import.meta.url), { workerData: data });
    const done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); };
    const timer = setTimeout(() => done({ ok: false, error: `no answer within ${WORKER_MS} ms` }), WORKER_MS);
    w.once('message', done);
    w.once('error', (e) => done({ ok: false, error: String((e && e.stack) || e) }));
    w.once('exit', (code) => done({ ok: false, error: `the thread ended (${code}) without an answer` }));
  });
}

/** What Chromium's workers give, all parts in one answer: {version, absent, pageErrors, refused} or {error}. */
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
    const all = joined(await Promise.all(SHARES.map((parts) => page.evaluate(pageWorker, { url: '/chain-absent-worker.mjs', message: { parts, inputs: '/inputs.json' }, ms: WORKER_MS }))));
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
  const inputs = absentInputs();
  // Chromium's workers beside Node's threads: nothing here measures time
  const chromium = ctx?.browser === false ? 'skipped (--no-browser)' : !engineOn('chromium') ? 'not run (--engine)' : null;
  const other = chromium === null ? inChromium(inputs) : null;
  const plays = PLAYS.map((list) => inThread({ plays: list }));
  const node = joined(await Promise.all(SHARES.map((parts) => inThread({ parts, inputs }))));
  let game = null;

  if (node.error) r.ok('Node: the threads ran to the end', false, node.error);
  else {
    const x = node.absent;
    r.metric('nodeMs', x.ms);
    if (x.world) { r.metric('fates', x.world.fates); r.metric('digging', x.world.digs.filter((d) => d[0] >= x.world.fates.EMPTY?.at - 2 && d[0] <= x.world.fates.EMPTY?.at + 14)); }
    if (x.all) r.metric('rounds', x.all.rounds.map((q) => [q.blocks, q.most, q.size]));
    try { game = gameSays(x); } catch (e) { r.ok('the real game plays the same absences', false, firstLines(e?.stack || e)); }
    if (game) absentChecks(r, 'Node', x, null, inputs, game);
  }
  const played = await Promise.all(plays), bad = played.find((p) => !p.ok);
  if (bad) r.ok('the random Worlds ran to the end', false, firstLines(bad.error)); else playChecks(r, played.flatMap((p) => p.plays));

  if (other === null) r.metric('engines', chromium);
  else {
    const c = await other;
    r.metric('engines', { chromium: c.version || c.error });
    if (c.error) r.ok('Chromium: the workers ran to the end', false, c.error);
    else {
      r.metric('chromiumMs', c.absent.ms);
      if (game) absentChecks(r, 'Chromium', c.absent, node.absent || {}, inputs, game);
      r.equal('Chromium: no page errors; files asked for that are not the chain\'s, its tests\' or the lands\' (none of the game)', [c.pageErrors, c.refused], [[], []]);
    }
  }
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}
