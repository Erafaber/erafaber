// (chain-claims) A land is claimed, names and notices (delivery "chain-claims", blockchain/CONTRACT.md row 12a: blockchain/game/claims.era and notices.js, and the lot of a message,
// chain version 8). What is run is in lib/chain-claims-probe.mjs (its header lists the parts), the same code in Node (threads) and in workers of Chromium, which share the parts; its
// inputs are built in Node (lib/chain-claims-input.mjs) and no code of the game goes to the browser; what is asked, with its thresholds, is in lib/chain-claims-checks.mjs, which plays the
// old game (its recordings, blockchain/test/tape.js) beside it for names, refusals, the starting land and the texts of notices:
//   - three nodes, a World that begins with no land: seven participants claim, one land every five blocks (the game's 600, shortened by the World's number), each plot the one that the
//     block's draw gives; who is refused and why; a block with its draw taken out, another's, or one it does not need is refused; a replay and a node from a snapshot while a claim waits;
//   - how a land begins, by the game's rules; one that comes late for the nodes of the wild, and one that never comes; settlers of the land beside at those nodes while they change keeper;
//     after every block one keeper a node, and all goods counted;
//   - names canonical and unique, a land's name, description and colour, a change too soon;
//   - the notices of a land raided and of lands without food, with the game's texts;
//   - 24 claims fill a World, the 25th is refused; random Worlds with claims, messages lost and late (Node alone).
// Everything but the times is equal in Node and in Chromium. Firefox is no node of the World (chain-money.mjs).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Worker as NodeWorker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { launch } from '../lib/chain-chromium.mjs';
import { claimsInputs } from '../lib/chain-claims-input.mjs';
import { claimsChecks, gameSays, playChecks } from '../lib/chain-claims-checks.mjs';

export const name = 'chain-claims';
export const description = 'A land is claimed, names and notices (blockchain, row 12a: chain v8): a World of three nodes that begins with no land, seven plots drawn from the draws of its blocks, refusals with their reasons, a block without its draw or with another refused; lands that begin by the game\'s rules, late or never; nodes of the wild that change keeper while others dig there, one keeper a node and all goods counted at every block; names and texts as the game makes them; the notices of a raid and of hunger in the game\'s words; a World filled by 24; random Worlds with claims; a replay, a late node; the same in Node and Chromium';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BOX = path.resolve(HERE, '../../../blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-claims-probe.mjs', 'chain-claims-worker.mjs'];
const WORKER_MS = 75000;      // a worker's share of the parts, at most
const SHARES = [['world'], ['raid', 'full']];   // the parts each worker runs
// random Worlds, [seed, blockchain/test/lands-claims.js claiming's options], a thread for each row. Other seeds than that folder's tests; fate: messages refused, lost and late of ten; beside: a crowd of others at the nodes near
// a plot that is claimed (lib/chain-claims-node.mjs), at calls for them that find goods granted and not yet taken
const PLAYS = [[[214, { beside: { plot: 16, call: 14, n: 12 }, fate: [0, 0, 7] }], [208, { beside: { plot: 8, call: 8, n: 12 }, fate: [0, 0, 0] }], [211, { beside: { plot: 16, call: 11, n: 12 }, fate: [3, 3, 0] }], [217, { beside: { plot: 8, call: 17, n: 12 }, fate: [2, 2, 3] }]],
  [[101, { lands: 6, fate: [2, 2, 3] }], [102, { lands: 0, fate: [0, 0, 7] }]], [[103, { lands: 11, fate: [3, 3, 0] }], [104, { lands: 3, people: 16, every: 2, fate: [1, 0, 2] }]]];

/** Serves blockchain/src, blockchain/test and four modules of blockchain/game read-only, the probe, the worker, the inputs and an empty page; `refused`: what else was asked for. */
async function staticServer(inputs) {
  const allowed = /^\/((src|test)\/[A-Za-z0-9._/-]+\.(js|json)|game\/(lands|lands-numbers|load|notices)\.js)$/, refused = [], body = JSON.stringify(inputs);
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, text) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(text); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-claims</title>');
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
/** The answers of the shares as one: {claims} or {error}. */
function joined(got) {
  const bad = got.find((x) => !x.ok);
  if (bad) return { error: firstLines(bad.error) };
  const all = Object.assign({}, ...got.map((x) => x.claims));
  for (const k of ['ms', 'errors']) all[k] = Object.assign({}, ...got.map((x) => x.claims[k]));
  return { claims: all };
}

/** What a thread of lib/chain-claims-node.mjs answers: {ok: true, claims | plays} or {ok: false, error}. */
function inThread(data) {
  return new Promise((resolve) => {
    const w = new NodeWorker(new URL('../lib/chain-claims-node.mjs', import.meta.url), { workerData: data });
    const done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); };
    const timer = setTimeout(() => done({ ok: false, error: `no answer within ${WORKER_MS} ms` }), WORKER_MS);
    w.once('message', done);
    w.once('error', (e) => done({ ok: false, error: String((e && e.stack) || e) }));
    w.once('exit', (code) => done({ ok: false, error: `the thread ended (${code}) without an answer` }));
  });
}

/** What Chromium's workers give, all parts in one answer: {version, claims, pageErrors, refused} or {error}. */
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
    const all = joined(await Promise.all(SHARES.map((parts) => page.evaluate(pageWorker, { url: '/chain-claims-worker.mjs', message: { parts, inputs: '/inputs.json' }, ms: WORKER_MS }))));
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
  const inputs = await claimsInputs();
  // Chromium's workers beside Node's threads: nothing here measures time
  const chromium = ctx?.browser === false ? 'skipped (--no-browser)' : !engineOn('chromium') ? 'not run (--engine)' : null;
  const other = chromium === null ? inChromium(inputs) : null;
  const plays = PLAYS.map((list) => inThread({ plays: list }));
  const node = joined(await Promise.all(SHARES.map((parts) => inThread({ parts, inputs }))));
  let game = null;

  if (node.error) r.ok('Node: the threads ran to the end', false, node.error);
  else {
    const x = node.claims;
    r.metric('nodeMs', x.ms);
    if (x.world) { r.metric('plots', x.world.drawn.map((d) => [d.height, d.p])); r.metric('fuel', { lot: Math.max(...x.world.drawn.map((d) => d.fuel)), ...(x.full ? x.full.most : {}) }); }
    try { game = gameSays(x); } catch (e) { r.ok('the real game takes the same names and tells its notices', false, firstLines(e?.stack || e)); }
    if (game) claimsChecks(r, 'Node', x, null, inputs, game);
  }
  const played = await Promise.all(plays), bad = played.find((p) => !p.ok);
  if (bad) r.ok('the random Worlds ran to the end', false, firstLines(bad.error)); else playChecks(r, played.flatMap((p) => p.plays));

  if (other === null) r.metric('engines', chromium);
  else {
    const c = await other;
    r.metric('engines', { chromium: c.version || c.error });
    if (c.error) r.ok('Chromium: the workers ran to the end', false, c.error);
    else {
      r.metric('chromiumMs', c.claims.ms);
      if (game) claimsChecks(r, 'Chromium', c.claims, node.claims || {}, inputs, game);
      r.equal('Chromium: no page errors; files asked for that are not the chain\'s, its tests\' or the lands\' (none of the game)', [c.pageErrors, c.refused], [[], []]);
    }
  }
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}
