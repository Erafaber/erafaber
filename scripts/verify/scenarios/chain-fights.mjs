// (chain-fights) Lands that fight and raid by message (delivery "chain-fights", blockchain/CONTRACT.md row 9d:
// blockchain/game/land.era and world.era; on chain version 8 since row 9d2, a land hearing lands alone). What is run is in lib/chain-fights-probe.mjs (its header lists the
// parts), the same code in Node (threads) and in workers of Chromium, which share the parts alike; its inputs are built in Node from the
// real game (lib/chain-fights-input.mjs) and no code of the game goes to the browser; what is asked, with its thresholds, is in
// lib/chain-fights-checks.mjs:
//   - the recorded war of 24 lands ends on lands-war-head.json's head; a replay and a late node reach it;
//   - six fights of two lands on a chain end as in the real game: the same dead, buildings destroyed and goods seized, no later than the README says;
//   - all goods of all lands at every step, with messages refused, lost and late on purpose; every blow applied once at most;
//   - a land whose participant stops asking for turns is hurt and raided as one that goes on, until the 120th block and not after;
//   - an enemy in the fight may ask for a land's turn, a stranger and a land that is not there may not, and the participant keeps every turn;
//   - forged blows, seizures and grants of programs are refused by the chain, and change nothing where an inbox lets them in;
//   - a fight under a flood of 62 owners' programs is, block by block, the fight without it; when the lands' inbox names nobody it is not (control);
//   - (delivery "chain-mail-share", row 9d3) nor does it change while 96 programs, of one owner or of 96, that write to themselves fill the block's fuel for
//     messages in every block; on chain version 7 the same programs hold the blows back (control);
//   - (delivery "chain-order-turns", row 9d4) nor while one owner has more orders waiting than the blocks hold, sent before the lands' own: 192 programs told to write
//     to themselves, or 40 orders of 480,000 fuel a block; other nodes, a replay and a late node take those blocks; on chain version 7 the lands are shut out (control);
//   - the worst attack at once leaves the largest land two ticks a block and its participant's turn, its inbox's places all to lands; one at peace, under few
//     programs and strangers, 95 % of its ticks, no message of theirs reaching it;
//   - a vote changes the lands' text with blows and goods on their way;
//   - no key of a land is written by a run that is not its own copy's;
//   - row 9's programs and fixtures, every vector file and every recorded head but lands-head.json are those of the commit before the delivery; and those
//     of the commit before chain-order-turns but the lands' two heads, which chain-grounds recorded again (chain-grounds.mjs compares what they end on).
// Everything but the times is equal in Node and in Chromium. Firefox is no node of the World (chain-money.mjs).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Worker as NodeWorker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { launch } from '../lib/chain-chromium.mjs';
import { fightsInputs } from '../lib/chain-fights-input.mjs';
import { fightsChecks } from '../lib/chain-fights-checks.mjs';

export const name = 'chain-fights';
export const description = 'Lands that fight and raid by message (blockchain, row 9d: chain v8): the recorded war of 24 lands; six fights as in the real game; all goods at every step with messages refused, lost and late; a land that stands still hurt and raided until the truce of the 120th block; an enemy\'s turn; forged messages; a fight under a flood of 62 owners\' programs the same block by block, and under 96 programs that write to themselves and fill the block\'s fuel for messages, and under one owner\'s orders that fill the blocks; the worst attack on the largest land; a vote with blows on their way; no key of a land written but by its own copy; the same in Node and Chromium';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BOX = path.join(ROOT, 'blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-fights-probe.mjs', 'chain-fights-worker.mjs'];
const WORKER_MS = 75000;      // a worker's share of the parts, at most
const BEFORE = '6057a62';     // the commit before the delivery: what it recorded, and row 9's programs, stay byte for byte
const KEPT = /^blockchain\/(test\/(vectors\/.+|game\/.+|[a-z0-9-]+-head\.json)|game\/(game|move)\.era)$/;
const MOVED = 'blockchain/test/lands-head.json';   // the one record the delivery may make again: the lands' text is in it
const MIN_KEPT = 35;          // as chain-lands counts them at the commit before it
const AGAIN = [MOVED, 'blockchain/test/lands-war-head.json'];   // recorded again by delivery chain-grounds, whose scenario compares the ends
const TURNS_BEFORE = '41f6163', MIN_TURNS = 36; // the commit before delivery chain-order-turns, which moved no record at all, and how many there are but those of AGAIN
const SHARES = [['recorded', 'flood'], ['beside'], ['siege'], ['still', 'goods', 'asks', 'forged', 'vote'], ['filled'], ['orders'], ['orders7']]; // the parts each worker runs

/** Serves blockchain/src, blockchain/test and three modules of blockchain/game read-only, the probe, the worker and an empty page; `refused`: what else was asked for. */
async function staticServer() {
  const allowed = /^\/((src|test)\/[A-Za-z0-9._/-]+\.(js|json)|game\/(lands|lands-numbers|load)\.js)$/, refused = [];
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-fights</title>');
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

/** The answers of the shares as one: {fights} or {error}. */
function joined(got) {
  const bad = got.find((x) => !x.ok);
  if (bad) return { error: String(bad.error).split('\n').slice(0, 3).join(' | ') };
  const all = Object.assign({}, ...got.map((x) => x.fights));
  for (const k of ['ms', 'errors']) all[k] = Object.assign({}, ...got.map((x) => x.fights[k]));
  return { fights: all };
}

/** What Node's threads give, a share each. */
async function inNode(inputs) {
  return joined(await Promise.all(SHARES.map((parts) => new Promise((resolve) => {
    const w = new NodeWorker(new URL('../lib/chain-fights-node.mjs', import.meta.url), { workerData: { parts, inputs } });
    const done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); };
    const timer = setTimeout(() => done({ ok: false, error: `no answer within ${WORKER_MS} ms` }), WORKER_MS);
    w.once('message', done);
    w.once('error', (e) => done({ ok: false, error: String((e && e.stack) || e) }));
    w.once('exit', (code) => done({ ok: false, error: `the thread ended (${code}) without an answer` }));
  }))));
}

/** What Chromium's workers give, all parts in one answer: {version, fights, pageErrors, refused} or {error}. */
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
    const all = joined(await Promise.all(SHARES.map((parts) => page.evaluate(pageWorker, { url: '/chain-fights-worker.mjs', message: { parts, inputs }, ms: WORKER_MS }))));
    return all.error ? all : { version: browser.version(), ...all, pageErrors, refused };
  } catch (e) {
    return { error: String(e?.message || e).split('\n')[0] };
  } finally {
    if (browser) await browser.close().catch(() => {});
    await new Promise((res) => srv.close(res));
  }
}

/** The files of a commit that KEPT names, but those of `moved`, and those that are not byte for byte the same now: {kept, changed}. */
function recordedBefore(commit, moved) {
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 1 << 28 });
  const list = git('ls-tree', '-r', '--name-only', commit, '--', 'blockchain/test', 'blockchain/game').toString().split('\n').filter((f) => KEPT.test(f) && !moved.includes(f));
  const changed = list.filter((f) => { const p = path.join(ROOT, f); return !fs.existsSync(p) || !fs.readFileSync(p).equals(git('show', `${commit}:${f}`)); });
  return { kept: list.length, changed };
}

export async function run(ctx) {
  const r = new Report();
  const log = ctx?.log || console.log;
  const t0 = performance.now();
  const record = JSON.parse(fs.readFileSync(path.join(BOX, 'test', 'lands-war-head.json'), 'utf8'));
  try {
    const { kept, changed } = recordedBefore(BEFORE, [MOVED]);
    r.atLeast(`row 9's programs and fixtures, vector files and recorded heads (but lands-head.json) of ${BEFORE}, the commit before the delivery`, kept, MIN_KEPT);
    r.equal('those that are no longer byte for byte the same', changed, []);
    const turns = recordedBefore(TURNS_BEFORE, AGAIN);
    r.atLeast(`row 9's programs and fixtures, vector files and recorded heads (but the lands' two) of ${TURNS_BEFORE}, the commit before the author's turns`, turns.kept, MIN_TURNS);
    r.equal(`those of ${TURNS_BEFORE} that are no longer byte for byte the same`, turns.changed, []);
  } catch (e) { r.ok(`git gives what ${BEFORE} and ${TURNS_BEFORE} recorded`, false, String(e?.message || e).split('\n')[0]); }

  const inputs = fightsInputs();
  // Chromium's workers beside Node's threads: nothing here measures time
  const chromium = ctx?.browser === false ? 'skipped (--no-browser)' : !engineOn('chromium') ? 'not run (--engine)' : null;
  const other = chromium === null ? inChromium(inputs) : null;
  const node = await inNode(inputs);
  if (node.error) r.ok('Node: the threads ran to the end', false, node.error);
  else {
    const x = node.fights;
    r.metric('nodeMs', x.ms);
    if (x.siege) r.metric('siegeTicks', Object.fromEntries(Object.entries(x.siege).filter(([, s]) => s && s.ticks).map(([k, s]) => [k, s.ticks])));
    fightsChecks(r, 'Node', x, null, record);
    if (x.recorded && x.siege) log(`lands at war: ${x.recorded.applied} messages applied and ${x.recorded.goods.dead} dead in the recorded war; under the worst attack ${x.siege.largest.ticks.join(' ')} ticks a block`);
  }

  if (other === null) r.metric('engines', chromium);
  else {
    const c = await other;
    r.metric('engines', { chromium: c.version || c.error });
    if (c.error) r.ok('Chromium: the workers ran to the end', false, c.error);
    else {
      r.metric('chromiumMs', c.fights.ms);
      fightsChecks(r, 'Chromium', c.fights, node.fights || {}, record);
      r.equal('Chromium: no page errors; files asked for that are not the chain\'s, its tests\' or the lands\' (none of the game)', [c.pageErrors, c.refused], [[], []]);
    }
  }
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}
