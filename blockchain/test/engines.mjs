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
// review (review-scenario.js), of improving what exists (upgrade-scenario.js) of messages between programs
// (messages-scenario.js, chain version 5), of live links (links-scenario.js, chain version 6), of a rule with copies
// (copies-scenario.js, chain version 7) and of an inbox that names its senders (inbox-scenario.js, chain version 8) and fails unless each head is the one recorded in chain-head.json, judge-head.json,
// rules-head.json, faber-head.json, review-head.json, upgrade-head.json, messages-head.json, links-head.json, copies-head.json and inbox-head.json (--no-chain: not; --chain-only: only that; --chain-speed: also
// the blocks a second a node authors and checks with 24 and 1,000 calls a block, chain-speed.js).
// In three steps. First what is the same under any load, every engine together: the vectors, the signature cases and
// the recorded scenarios (Node: threads, engines-jobs.mjs; a browser: workers). Then what is a speed (--speed,
// --chain-speed), one engine at a time with nothing else running. Then the price test of every engine together: each
// takes one core, and the test keeps the smallest time of several rounds because load only ever adds time.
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
import { ed25519 } from '../src/crypto.js';
import { BLOCKS } from './chain-scenario.js';
import { chainSpeed } from './chain-speed.js';
import { runJobs } from './job-pool.mjs';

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
const MESSAGES_RECORD = JSON.parse(fs.readFileSync(path.join(here, 'messages-head.json'), 'utf8')); // row 9a
const LINKS_RECORD = JSON.parse(fs.readFileSync(path.join(here, 'links-head.json'), 'utf8')); // row 9b
const COPIES_RECORD = JSON.parse(fs.readFileSync(path.join(here, 'copies-head.json'), 'utf8')); // row 9b2
const INBOX_RECORD = JSON.parse(fs.readFileSync(path.join(here, 'inbox-head.json'), 'utf8')); // row 9d2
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

/** The recorded scenarios of the chain, the longest first, and how many run at once in an engine. */
const SCENARIOS = ['judge', 'head', 'rules', 'review', 'faber', 'upgrade', 'messages', 'links', 'copies', 'inbox'];
const AT_ONCE = 3;

/** What the page does for the chain: every scenario in a chain-worker.js of its own, `atOnce` at a time. */
async function chainInPage({ blocks, scenarios, atOnce }) {
  const ask = (m) => new Promise((resolve) => {
    const w = new Worker('/test/chain-worker.js', { type: 'module' });
    w.onmessage = (e) => { w.terminate(); resolve(e.data); };
    w.onerror = (e) => { w.terminate(); resolve({ ok: false, error: 'worker error: ' + (e.message || 'unknown') }); };
    w.postMessage(m);
  });
  const { ed25519 } = await import('/src/crypto.js');
  const { signatureFailures } = await import('/test/signature-cases.js');
  const out = { signatures: await signatureFailures(ed25519), speed: [] }, queue = [...scenarios];
  const next = async () => { while (queue.length) { const op = queue.shift(); out[op] = await ask({ op, blocks }); } };
  await Promise.all(Array.from({ length: atOnce }, next));
  return out;
}
/** What the page does for --chain-speed: each case in a worker of its own, one after the other. */
async function chainSpeedInPage(cases) {
  const speed = [];
  for (const [calls, blocks] of cases) speed.push(await new Promise((resolve) => {
    const w = new Worker('/test/chain-worker.js', { type: 'module' });
    w.onmessage = (e) => { w.terminate(); resolve(e.data); };
    w.onerror = (e) => { w.terminate(); resolve({ ok: false, error: 'worker error: ' + (e.message || 'unknown') }); };
    w.postMessage({ op: 'speed', calls, blocks });
  }));
  return speed;
}

/** What the page does for the box: the vectors through box-worker.js, in both orders. */
async function vectorsInPage({ files }) {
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
  return { forward, backward, vectorMs };
}
/** The price test's worker in the page, started once and answering (its files are read: from there on it needs nothing
 * of this process, which Node's own test holds). The speed of the samples is asked before the test runs other programs in it. */
function priceStart() {
  const w = window.priceWorker = new Worker('/test/price-worker.js', { type: 'module' });
  window.askPrice = (m) => new Promise((resolve) => { w.onmessage = (e) => resolve(e.data); w.onerror = (e) => resolve({ failed: e.message || 'price worker error' }); w.postMessage(m); });
  return window.askPrice({ price: false }).then((m) => { if (m.failed) throw new Error(m.failed); });
}
const askSpeed = (files) => window.askPrice({ files, speed: true, price: false });
/** Starts the test and returns at once. */
const beginPrice = (files) => { window.priceDone = window.askPrice({ files }); };
const endPrice = () => window.priceDone.then((m) => { window.priceWorker.terminate(); return m.failed ? { failed: m.failed } : m.price; });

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
  // row 9a: the recorded scenario of programs that meet by reading and by message (messages-scenario.js, chain version 5)
  if (!r.messages.ok) { console.log(`${engine}: messages FAILED ${r.messages.error.split('\n')[0]}`); failed = true; } else {
    const j = r.messages.value, same6 = ['height', 'hash', 'state', 'heads'].every((k) => j[k] === MESSAGES_RECORD[k]) && j.failed.length === 0;
    console.log(`${engine}: messages, ${j.height} blocks on three nodes, ${j.checks} checks${j.failed.length ? ', FAILED: ' + j.failed.join('; ') : ''}, head ${j.hash.slice(0, 16)}: ${same6 ? 'the recorded head' : 'DIFFERENT from the record ' + MESSAGES_RECORD.hash.slice(0, 16)} (${(r.messages.ms / 1000).toFixed(1)} s)`);
    if (!same6) failed = true;
  }
  // row 9b: the recorded scenario of live links, groups and slots (links-scenario.js, chain version 6)
  if (!r.links.ok) { console.log(`${engine}: links FAILED ${r.links.error.split('\n')[0]}`); failed = true; } else {
    const j = r.links.value, same7 = ['height', 'hash', 'state', 'heads'].every((k) => j[k] === LINKS_RECORD[k]) && j.failed.length === 0;
    console.log(`${engine}: links, ${j.height} blocks on three nodes, ${j.checks} checks${j.failed.length ? ', FAILED: ' + j.failed.join('; ') : ''}, head ${j.hash.slice(0, 16)}: ${same7 ? 'the recorded head' : 'DIFFERENT from the record ' + LINKS_RECORD.hash.slice(0, 16)} (${(r.links.ms / 1000).toFixed(1)} s)`);
    if (!same7) failed = true;
  }
  // row 9b2: the recorded scenario of a rule of all with a copy for each participant (copies-scenario.js, chain version 7)
  if (!r.copies.ok) { console.log(`${engine}: copies FAILED ${r.copies.error.split('\n')[0]}`); failed = true; } else {
    const j = r.copies.value, same8 = ['height', 'hash', 'state', 'heads'].every((k) => j[k] === COPIES_RECORD[k]) && j.failed.length === 0;
    console.log(`${engine}: copies, ${j.height} blocks on three nodes, ${j.checks} checks${j.failed.length ? ', FAILED: ' + j.failed.join('; ') : ''}, head ${j.hash.slice(0, 16)}: ${same8 ? 'the recorded head' : 'DIFFERENT from the record ' + COPIES_RECORD.hash.slice(0, 16)} (${(r.copies.ms / 1000).toFixed(1)} s)`);
    if (!same8) failed = true;
  }
  // row 9d2: the recorded scenario of an inbox that names the programs whose messages it takes (inbox-scenario.js, chain version 8)
  if (!r.inbox.ok) { console.log(`${engine}: inbox FAILED ${r.inbox.error.split('\n')[0]}`); failed = true; } else {
    const j = r.inbox.value, same9 = ['height', 'hash', 'state', 'heads'].every((k) => j[k] === INBOX_RECORD[k]) && j.failed.length === 0;
    console.log(`${engine}: inbox, ${j.height} blocks on three nodes, ${j.checks} checks${j.failed.length ? ', FAILED: ' + j.failed.join('; ') : ''}, head ${j.hash.slice(0, 16)}: ${same9 ? 'the recorded head' : 'DIFFERENT from the record ' + INBOX_RECORD.hash.slice(0, 16)} (${(r.inbox.ms / 1000).toFixed(1)} s)`);
    if (!same9) failed = true;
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
const files = programFiles();
const withNode = engines.includes('node');
const results = {}; // engine -> {name, box: {forward, backward, vectorMs, price, speed}, chain}
const browsers = []; // {engine, browser, page, errors}: those that run
/** A browser's part: what fails there is that engine's failure, and the others go on. */
const inBrowser = async (b, what) => {
  if (b.dead) return;
  try { await what(b.page, results[b.engine]); } catch (e) { console.log(`${b.engine}: FAILED ${String(e && e.message).split('\n')[0]}`); failed = true; b.dead = true; }
};
async function launch(pw, engine) {
  let browser = null, last = null;
  for (const t of launchOptions(engine)) { try { browser = await pw[engine].launch({ headless: true, ...t }); break; } catch (e) { last = e; } }
  if (!browser) { console.log(`${engine}: FAILED to launch (${String(last && last.message).split('\n')[0]})`); failed = true; return; }
  const b = { engine, browser, page: null, errors: [], dead: false };
  browsers.push(b);
  results[engine] = { name: `${engine} ${browser.version()}`, box: null, chain: null };
  await inBrowser(b, async () => {
    b.page = await browser.newPage();
    b.page.setDefaultTimeout(600000);
    b.page.on('pageerror', (e) => b.errors.push(String(e)));
    await b.page.goto(base + '/page.html');
  });
}
try {
  if (withNode) results.node = { name: 'node ' + process.version, box: null, chain: null };

  // 1. the same under any load: every engine together. Node's vectors hold this thread, which serves the browsers' files:
  // they run once the threads of the chain have their work and before a page is open.
  const nodeVectors = async () => {
    const runOne = async (source, input, budget) => run(source, input, budget);
    const sets = loadSets(), t0 = performance.now();
    const forward = await runVectors(sets, files, runOne);
    const backward = await runVectors(reversed(sets), files, runOne);
    results.node.box = { forward, backward, vectorMs: performance.now() - t0, price: null, speed: null };
  };
  const nodeChain = async () => {
    const [signatures, ...heads] = await runJobs(new URL('./engines-jobs.mjs', import.meta.url), [{ op: 'signatures' }, ...SCENARIOS.map((op) => ({ op, blocks: BLOCKS }))], { threads: AT_ONCE });
    results.node.chain = { ...Object.fromEntries(SCENARIOS.map((op, i) => [op, heads[i]])), signatures: signatures.value, speed: [] };
  };
  const parts = [];
  if (withNode && withChain) parts.push(nodeChain());
  if (withNode && !chainOnly) await nodeVectors();
  const named = ['chromium', 'firefox'].filter((e) => engines.includes(e));
  if (named.length) { const pw = await import('playwright-core'); for (const engine of named) await launch(pw, engine); }
  for (const b of browsers) {
    if (!chainOnly) parts.push(inBrowser(b, async (page, r) => { r.box = { ...(await page.evaluate(vectorsInPage, { files })), price: null, speed: null }; }));
    if (withChain) parts.push(inBrowser(b, async (page, r) => { r.chain = await page.evaluate(chainInPage, { blocks: BLOCKS, scenarios: SCENARIOS, atOnce: AT_ONCE }); }));
  }
  await Promise.all(parts);

  // 2. the speeds, one engine at a time, alone
  if (!chainOnly && withPrice) for (const b of browsers) await inBrowser(b, (page) => page.evaluate(priceStart));
  if (!chainOnly && withPrice && withSpeed) {
    if (withNode) results.node.box.speed = speed(files); // before the price test runs other programs
    for (const b of browsers) await inBrowser(b, async (page, r) => { const m = await page.evaluate(askSpeed, files); if (m.failed) throw new Error(m.failed); r.box.speed = m.speed; });
  }
  if (withChain && withChainSpeed) {
    if (withNode) for (const [calls, n] of SPEED_CASES) results.node.chain.speed.push({ ok: true, value: await chainSpeed(ed25519, calls, n) });
    for (const b of browsers) await inBrowser(b, async (page, r) => { r.chain.speed = await page.evaluate(chainSpeedInPage, SPEED_CASES); });
  }

  // 3. the price test, every engine together
  if (!chainOnly && withPrice) {
    for (const b of browsers) await inBrowser(b, (page) => page.evaluate(beginPrice, files));
    if (withNode) results.node.box.price = priceTest(samplesOf(files));
    for (const b of browsers) await inBrowser(b, async (page, r) => { r.box.price = await page.evaluate(endPrice); });
  }

  for (const r of Object.values(results)) {
    if (r.box) summarize(r.name, r.box);
    if (r.chain) chainReport(r.name, r.chain);
    const b = browsers.find((x) => results[x.engine] === r);
    if (b && b.errors.length) { console.log(`  page errors: ${b.errors.join('; ')}`); failed = true; }
  }
} finally { server.close(); await Promise.all(browsers.map((b) => b.browser.close().catch(() => {}))); }
if (outFile) fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
console.log(failed ? 'engines: FAILED' : 'engines: ' + (chainOnly ? '' : 'every vector gives the same ending, fuel, result and digest in ' + Object.keys(report).join(', ') + (withPrice ? '; the price test holds in each' : '') + '; ') + (withChain ? 'every signature case, the chain\'s 1,000 blocks and the scenarios of proposals and validators, of a rule of all and of $FABER give the recorded heads in each' : ''));
process.exitCode = failed ? 1 : 0;
