// node blockchain/test/engines.mjs [--engines node,chromium] [--no-price] [--speed] [--no-chain] [--chain-only] [--chain-speed] [--out FILE]
// Runs every conformance vector of blockchain/test/vectors/ in Node and in the cached Chromium
// (playwright-core, as scripts/verify/ launches them; nothing is downloaded), in each
// browser through box-worker.js. The World on the chain supports the Chromium family only (the maintainer, 2026-12-17,
// blockchain/study/scale/DECISIONS.md D10): Firefox is not a node of it and is not run unless named (--engines
// firefox, not a supported engine: nothing is planned on its figures), in each
// browser through box-worker.js, the box in a worker of its own. Every vector runs twice, in its
// order and in reverse order, so that no result depends on what ran before. Fails on any
// difference of ending, reason, result bytes, fuel or digest: from the vectors' expectation, and
// so between engines. Then runs the price test in each engine (in a worker in the browsers) and
// fails if a price is over its factor (--speed: also the calls a second of the samples). Then runs
// the chain's signature cases (signature-cases.js: every engine must give the chain's answer) and its
// 1,000 blocks (chain-scenario.js, in a worker in the browsers) and the scenario of proposals and
// validators (judge-scenario.js, three nodes, a day in blocks) and the scenario of a rule of all
// (rules-scenario.js, chain version 2, a short day) and the scenarios of $FABER (faber-scenario.js) and of
// review (review-scenario.js) and of improving what exists (upgrade-scenario.js) and fails unless each head is the one recorded in chain-head.json,
// judge-head.json, rules-head.json, faber-head.json, review-head.json and upgrade-head.json (--no-chain: not; --chain-only: only that; --chain-speed: also
// the blocks a second a node authors and checks with 24 and 1,000 calls a block, chain-speed.js).
// Serves blockchain/ read-only on a port the system picks (never 3000) and closes it at the end.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { run } from '../src/box.js';
import { VECTOR_FILES, runVectors } from './vectors.js';
import { priceTest, samplesOf, speed } from './price-measure.js';
import { programFiles } from './build-vectors.mjs';
import { Node } from '../src/node.js';
import { ed25519 } from '../src/crypto.js';
import { chainHead, BLOCKS } from './chain-scenario.js';
import { chainSpeed } from './chain-speed.js';
import { signatureFailures } from './signature-cases.js';
import { judgeSummary } from './judge-scenario.js';
import { rulesSummary } from './rules-scenario.js';
import { faberSummary } from './faber-scenario.js';
import { reviewSummary } from './review-scenario.js';
import { upgradeSummary } from './upgrade-scenario.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const engines = arg('--engines', 'node,chromium').split(',');
const withPrice = !process.argv.includes('--no-price');
const withSpeed = process.argv.includes('--speed');
const chainOnly = process.argv.includes('--chain-only');
const withChain = chainOnly || !process.argv.includes('--no-chain');
const withChainSpeed = process.argv.includes('--chain-speed');
const outFile = arg('--out', null);
const RECORD = JSON.parse(fs.readFileSync(path.join(here, 'chain-head.json'), 'utf8'));
const JUDGE_RECORD = JSON.parse(fs.readFileSync(path.join(here, 'judge-head.json'), 'utf8'));
const RULES_RECORD = JSON.parse(fs.readFileSync(path.join(here, 'rules-head.json'), 'utf8'));
const FABER_RECORD = JSON.parse(fs.readFileSync(path.join(here, 'faber-head.json'), 'utf8'));
const REVIEW_RECORD = JSON.parse(fs.readFileSync(path.join(here, 'review-head.json'), 'utf8'));
const UPGRADE_RECORD = JSON.parse(fs.readFileSync(path.join(here, 'upgrade-head.json'), 'utf8')); // delivery chain-upgrades
/** The cases of --chain-speed: [calls a block, blocks measured]. */
const SPEED_CASES = [[24, 40], [1000, 4]];

const loadSets = () => VECTOR_FILES.map((f) => [f, JSON.parse(fs.readFileSync(path.join(here, 'vectors', f), 'utf8'))]);
const reversed = (sets) => sets.map(([f, vs]) => [f, [...vs].reverse()]).reverse();

// ---- the page and the files it may read
const ALLOWED = /^\/(src|test)\/[A-Za-z0-9._\/-]+\.(js|json|era)$/;
const PAGE = '<!doctype html><meta charset="utf-8"><title>box engines</title>';
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (rel === '/page.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PAGE); return; }
  const file = path.join(root, rel);
  if (!ALLOWED.test(rel) || rel.includes('..') || !file.startsWith(root + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  const type = rel.endsWith('.js') ? 'text/javascript' : rel.endsWith('.json') ? 'application/json' : 'text/plain; charset=utf-8';
  res.writeHead(200, { 'content-type': type });
  res.end(fs.readFileSync(file));
});

/** What the page does: the vectors through box-worker.js, both orders, then the price test in its own worker. */
/** What the page does for the chain: chain-worker.js, the head of the 1,000 blocks, then the speed cases. */
async function chainInPage({ blocks, cases }) {
  const ask = (m) => new Promise((resolve) => {
    const w = new Worker('/test/chain-worker.js', { type: 'module' });
    w.onmessage = (e) => { w.terminate(); resolve(e.data); };
    w.onerror = (e) => { w.terminate(); resolve({ ok: false, error: 'worker error: ' + (e.message || 'unknown') }); };
    w.postMessage(m);
  });
  const { ed25519 } = await import('/src/crypto.js');
  const { signatureFailures } = await import('/test/signature-cases.js');
  const signatures = await signatureFailures(ed25519);
  const head = await ask({ op: 'head', blocks });
  const judge = await ask({ op: 'judge' });
  const rules = await ask({ op: 'rules' });
  const faber = await ask({ op: 'faber' });
  const review = await ask({ op: 'review' });
  const upgrade = await ask({ op: 'upgrade' });
  const speed = [];
  for (const [calls, n] of cases) speed.push(await ask({ op: 'speed', calls, blocks: n }));
  return { head, judge, rules, faber, review, upgrade, speed, signatures };
}

async function inPage({ files, names, withPrice, withSpeed }) {
  const { runVectors, VECTOR_FILES } = await import('/test/vectors.js');
  const sets = [];
  for (const f of VECTOR_FILES) sets.push([f, await (await fetch('/test/vectors/' + f)).json()]);
  const worker = new Worker('/src/box-worker.js', { type: 'module' });
  let next = 0;
  const waiting = new Map();
  worker.onmessage = (e) => { const w = waiting.get(e.data.id); waiting.delete(e.data.id); w(e.data); };
  worker.onerror = (e) => { for (const w of waiting.values()) w({ defect: 'worker error: ' + (e.message || 'unknown') }); };
  const runOne = (source, input, budget) => new Promise((resolve, reject) => {
    const id = ++next;
    waiting.set(id, (m) => (m.defect ? reject(new Error(m.defect)) : resolve(m)));
    worker.postMessage({ id, op: 'run', source, input, budget });
  });
  const t0 = performance.now();
  const forward = await runVectors(sets, files, runOne);
  const backward = await runVectors(sets.map(([f, vs]) => [f, [...vs].reverse()]).reverse(), files, runOne);
  const vectorMs = performance.now() - t0;
  worker.terminate();
  let price = null, speed = null;
  if (withPrice) {
    const pw = new Worker('/test/price-worker.js', { type: 'module' });
    const m = await new Promise((resolve) => { pw.onmessage = (e) => resolve(e.data); pw.onerror = (e) => resolve({ failed: e.message || 'price worker error' }); pw.postMessage({ files, speed: withSpeed }); });
    pw.terminate();
    price = m.failed ? { failed: m.failed } : m.price;
    speed = m.speed || null;
  }
  return { forward, backward, vectorMs, price, speed, names };
}

function launchOptions(engine) {
  const cache = path.join(os.homedir(), '.cache/ms-playwright');
  const dirs = fs.existsSync(cache) ? fs.readdirSync(cache) : [];
  const tries = [];
  if (engine === 'chromium') {
    if (process.env.ERAFABER_CHROMIUM) tries.push({ executablePath: process.env.ERAFABER_CHROMIUM });
    for (const d of dirs.filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
      const exe = path.join(cache, d, 'chrome-linux64/chrome');
      if (fs.existsSync(exe)) tries.push({ executablePath: exe });
    }
  }
  tries.push({});
  return tries;
}

const report = {};
let failed = false;
const chainReport = (engine, r) => {
  if (r.signatures.length) { console.log(`${engine}: signature cases FAILED: ${r.signatures.join('; ')}`); failed = true; } else console.log(`${engine}: every signature case gives the chain's answer`);
  if (!r.head.ok) { console.log(`${engine}: chain FAILED ${r.head.error.split('\n')[0]}`); failed = true; return; }
  const h = r.head.value, same = h.height === RECORD.blocks && h.hash === RECORD.hash && h.state === RECORD.state;
  console.log(`${engine}: chain of ${h.height} blocks, head ${h.hash.slice(0, 16)}, state ${h.state.slice(0, 16)}: ${same ? 'the recorded head' : 'DIFFERENT from the record ' + RECORD.hash.slice(0, 16)} (${(r.head.ms / 1000).toFixed(1)} s)`);
  if (!same) failed = true;
  // delivery 4: the recorded scenario of proposals and validators on three nodes (judge-scenario.js)
  if (!r.judge.ok) { console.log(`${engine}: proposals and validators FAILED ${r.judge.error.split('\n')[0]}`); failed = true; } else {
    const j = r.judge.value, jsame = ['height', 'hash', 'state', 'heads'].every((k) => j[k] === JUDGE_RECORD[k]) && j.failed.length === 0;
    console.log(`${engine}: proposals and validators, ${j.height} blocks on three nodes, ${j.checks} checks${j.failed.length ? ', FAILED: ' + j.failed.join('; ') : ''}, head ${j.hash.slice(0, 16)}: ${jsame ? 'the recorded head' : 'DIFFERENT from the record ' + JUDGE_RECORD.hash.slice(0, 16)} (${(r.judge.ms / 1000).toFixed(1)} s)`);
    if (!jsame) failed = true;
  }
  // delivery 5: the recorded scenario of a rule of all on three nodes (rules-scenario.js)
  if (!r.rules.ok) { console.log(`${engine}: a rule of all FAILED ${r.rules.error.split('\n')[0]}`); failed = true; } else {
    const j = r.rules.value, same2 = ['height', 'hash', 'state', 'heads'].every((k) => j[k] === RULES_RECORD[k]) && j.failed.length === 0;
    console.log(`${engine}: a rule of all, ${j.height} blocks on three nodes, ${j.checks} checks${j.failed.length ? ', FAILED: ' + j.failed.join('; ') : ''}, head ${j.hash.slice(0, 16)}: ${same2 ? 'the recorded head' : 'DIFFERENT from the record ' + RULES_RECORD.hash.slice(0, 16)} (${(r.rules.ms / 1000).toFixed(1)} s)`);
    if (!same2) failed = true;
  }
  // delivery 6, first half: the recorded scenario of $FABER on three nodes (faber-scenario.js)
  if (!r.faber.ok) { console.log(`${engine}: $FABER FAILED ${r.faber.error.split('\n')[0]}`); failed = true; } else {
    const j = r.faber.value, same3 = ['height', 'hash', 'state', 'heads'].every((k) => j[k] === FABER_RECORD[k]) && j.failed.length === 0;
    console.log(`${engine}: $FABER, ${j.height} blocks on three nodes, ${j.checks} checks${j.failed.length ? ', FAILED: ' + j.failed.join('; ') : ''}, head ${j.hash.slice(0, 16)}: ${same3 ? 'the recorded head' : 'DIFFERENT from the record ' + FABER_RECORD.hash.slice(0, 16)} (${(r.faber.ms / 1000).toFixed(1)} s)`);
    if (!same3) failed = true;
  }
  // delivery 6, second half: the recorded scenario of review, the cut and planted judgements (review-scenario.js)
  if (!r.review.ok) { console.log(`${engine}: review FAILED ${r.review.error.split('\n')[0]}`); failed = true; } else {
    const j = r.review.value, same4 = ['height', 'hash', 'state', 'heads'].every((k) => j[k] === REVIEW_RECORD[k]) && j.failed.length === 0;
    console.log(`${engine}: review, ${j.height} blocks on three nodes, ${j.checks} checks${j.failed.length ? ', FAILED: ' + j.failed.join('; ') : ''}, head ${j.hash.slice(0, 16)}: ${same4 ? 'the recorded head' : 'DIFFERENT from the record ' + REVIEW_RECORD.hash.slice(0, 16)} (${(r.review.ms / 1000).toFixed(1)} s)`);
    if (!same4) failed = true;
  }
  // delivery chain-upgrades: the recorded scenario of improving what exists (upgrade-scenario.js)
  if (!r.upgrade.ok) { console.log(`${engine}: upgrades FAILED ${r.upgrade.error.split('\n')[0]}`); failed = true; } else {
    const j = r.upgrade.value, same5 = ['height', 'hash', 'state', 'heads'].every((k) => j[k] === UPGRADE_RECORD[k]) && j.failed.length === 0;
    console.log(`${engine}: upgrades, ${j.height} blocks on three nodes, ${j.checks} checks${j.failed.length ? ', FAILED: ' + j.failed.join('; ') : ''}, head ${j.hash.slice(0, 16)}: ${same5 ? 'the recorded head' : 'DIFFERENT from the record ' + UPGRADE_RECORD.hash.slice(0, 16)} (${(r.upgrade.ms / 1000).toFixed(1)} s)`);
    if (!same5) failed = true;
  }
  for (const s of r.speed) {
    if (!s.ok) { console.log(`  chain speed FAILED ${s.error.split('\n')[0]}`); failed = true; continue; }
    const v = s.value;
    console.log(`  ${v.calls} calls a block: authors ${v.authorPerSecond.toFixed(1)} blocks a second, checks ${v.checkPerSecond.toFixed(1)}; ${v.blockChars} characters and ${v.blockFuel} fuel a block; state digest ${v.digestMs.toFixed(2)} ms a block (${Math.round(v.digestPerBlock.leaves)} keys, whole store of ${v.keys} keys ${v.wholeDigestMs.toFixed(1)} ms; of 100,000 keys ${v.bigDigestMs.toFixed(2)} ms against ${v.bigWholeDigestMs.toFixed(0)} ms)${v.notOk ? '; ' + v.notOk + ' runs not ok' : ''}`);
  }
  report[engine] = { ...(report[engine] || {}), chain: r, load: load() };
};
const load = () => os.loadavg().map((x) => x.toFixed(2)).join(' ');
const summarize = (engine, r) => {
  const bad = [...r.forward.failures, ...r.backward.failures.map((f) => ({ ...f, id: f.id + ' (reverse order)' }))];
  console.log(`${engine}: ${r.forward.count + r.backward.count} runs (${r.forward.count} in each order), ${bad.length} vectors differ, ${(r.vectorMs / 1000).toFixed(1)} s`);
  for (const f of bad.slice(0, 20)) console.log(`  DIFFERENT ${f.file} "${f.id}": ${f.differences.join('; ')}`);
  if (bad.length) failed = true;
  if (r.price) {
    if (r.price.failed) { console.log(`  price test FAILED to run: ${r.price.failed}`); failed = true; } else {
      const w = r.price.worst;
      console.log(`  price test: ordinary ${r.price.ordinary.toFixed(2)} ns a unit; worst ${w.of} "${w.id}" ${w.ns.toFixed(2)} ns, ${w.ratio.toFixed(2)} times (factor ${r.price.factor}): ${r.price.passed ? 'holds' : 'FAILS'}`);
      const w4 = r.price.worstV4;
      if (w4) console.log(`  the worst of Era version 4 (the cases it prices otherwise left out): ${w4.of} "${w4.id}" ${w4.ns.toFixed(2)} ns, ${w4.ratio.toFixed(2)} times`);
      for (const row of r.price.rows) if (row.ratio > r.price.factor) console.log(`    over the factor: ${row.of} "${row.id}" ${row.ratio.toFixed(2)}`);
      if (!r.price.passed) failed = true;
    }
  }
  if (r.speed) console.log('  calls a second: ' + Object.entries(r.speed).map(([k, v]) => `${k} ${Math.round(v.callsPerSecond).toLocaleString('en-US')}`).join(', '));
  report[engine] = { ...r, load: load() };
};

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
if (port === 3000) throw new Error('port 3000 is not ours');
const base = `http://127.0.0.1:${port}`;
try {
  const files = programFiles();
  if (engines.includes('node') && !chainOnly) {
    const runOne = async (source, input, budget) => run(source, input, budget);
    const sets = loadSets();
    const t0 = performance.now();
    const forward = await runVectors(sets, files, runOne);
    const backward = await runVectors(reversed(sets), files, runOne);
    const vectorMs = performance.now() - t0;
    const fast = withPrice && withSpeed ? speed(files) : null; // before the price test runs other programs
    summarize('node ' + process.version, { forward, backward, vectorMs, price: withPrice ? priceTest(samplesOf(files)) : null, speed: fast });
  }
  if (engines.includes('node') && withChain) {
    const t0 = performance.now();
    const head = { ok: true, value: await chainHead(ed25519, Node, BLOCKS) };
    head.ms = performance.now() - t0;
    const t1 = performance.now();
    const judge = { ok: true, value: await judgeSummary(ed25519) };
    judge.ms = performance.now() - t1;
    const t2 = performance.now();
    const rules = { ok: true, value: await rulesSummary(ed25519) };
    rules.ms = performance.now() - t2;
    const t3 = performance.now();
    const faber = { ok: true, value: await faberSummary(ed25519) };
    faber.ms = performance.now() - t3;
    const t4 = performance.now();
    const review = { ok: true, value: await reviewSummary(ed25519) };
    review.ms = performance.now() - t4;
    const t5 = performance.now();
    const upgrade = { ok: true, value: await upgradeSummary(ed25519) };
    upgrade.ms = performance.now() - t5;
    const speed = [];
    if (withChainSpeed) for (const [calls, n] of SPEED_CASES) speed.push({ ok: true, value: await chainSpeed(ed25519, calls, n) });
    chainReport('node ' + process.version, { head, judge, rules, faber, review, upgrade, speed, signatures: await signatureFailures(ed25519) });
  }
  const pw = await import('playwright-core');
  for (const engine of ['chromium', 'firefox']) {
    if (!engines.includes(engine)) continue;
    let browser = null, last = null;
    for (const t of launchOptions(engine)) { try { browser = await pw[engine].launch({ headless: true, ...t }); break; } catch (e) { last = e; } }
    if (!browser) { console.log(`${engine}: FAILED to launch (${String(last && last.message).split('\n')[0]})`); failed = true; continue; }
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(600000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.goto(base + '/page.html');
      if (!chainOnly) {
        const r = await page.evaluate(inPage, { files, names: VECTOR_FILES, withPrice, withSpeed });
        summarize(`${engine} ${browser.version()}`, r);
      }
      if (withChain) chainReport(`${engine} ${browser.version()}`, await page.evaluate(chainInPage, { blocks: BLOCKS, cases: withChainSpeed ? SPEED_CASES : [] }));
      if (errors.length) { console.log(`  page errors: ${errors.join('; ')}`); failed = true; }
    } catch (e) {
      console.log(`${engine}: FAILED ${String(e && e.message).split('\n')[0]}`); failed = true;
    } finally { await browser.close().catch(() => {}); }
  }
} finally { server.close(); }
if (outFile) fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
console.log(failed ? 'engines: FAILED' : 'engines: ' + (chainOnly ? '' : 'every vector gives the same ending, fuel, result and digest in ' + Object.keys(report).join(', ') + (withPrice ? '; the price test holds in each' : '') + '; ') + (withChain ? 'every signature case, the chain\'s 1,000 blocks and the scenarios of proposals and validators, of a rule of all and of $FABER give the recorded heads in each' : ''));
process.exitCode = failed ? 1 : 0;
