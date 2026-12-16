// (17) The box of the blockchain folder (delivery "chain-box", blockchain/CONTRACT.md delivery 1:
// blockchain/src/, Era version 1). No game code is involved; blockchain/ is served read-only.
//   1. Node: every conformance vector of blockchain/test/vectors/ runs, in its order and in reverse,
//      and agrees with the vector's expected ending, reason, fuel, result bytes and digest. The
//      three faults found in the study's candidate A (A1 to A3) are among them with their endings.
//   2. Node, a worker thread: the box is imported, then Map, Array.prototype.sort, JSON and the like
//      are replaced; every vector runs again and gives the same fingerprints (ending, reason, fuel,
//      result bytes, digest) as untampered.
//   3. Chromium and Firefox (cached, never downloaded), one page each: every vector through
//      blockchain/src/box-worker.js (the box in a worker of its own), in both orders, against the
//      vectors' expectations and against Node's fingerprints, call by call. Then the page imports
//      the box itself, replaces Map.prototype.get/set/has, Array.prototype.sort and JSON.stringify/
//      parse after the box was created, and runs every vector on the page and through the worker:
//      the fingerprints must not change; the same with the wider set of lib/box-probe.mjs LIKE.
//   4. Endless loops through the worker: 12 calls of programs that never end by themselves; each
//      ends "out of fuel" with the chain's whole fuel and Node's digest, while the page's main
//      thread keeps running (timer ticks inside every call, no long gap) and answers Playwright.
//   5. Era version 2 (delivery "chain-state", blockchain/CONTRACT.md delivery 2): the vectors of
//      state.json carry a store (before, and expected after), reach, a table of programs and an
//      entry; their fingerprints also cover the keys written and deleted with their value bytes.
//      All or nothing on a real store object (Node and each page): a run that did not end ok makes
//      no put or delete and leaves the store byte-identical; a run that ended ok leaves exactly
//      the vector's store after. Through each worker: no writes unless ok. The delivery's proof
//      vectors are present. Version 1 is untouched: every vector file of delivery 1 (VECTORS_REF)
//      is byte-identical in the working tree.
//   6. The chain of blocks (delivery "chain-blocks", blockchain/CONTRACT.md delivery 3): Node authors
//      the 1,000 blocks of blockchain/test/chain-scenario.js (24 participants with fixed test keys)
//      and its head must be the recorded one (blockchain/test/chain-head.json, hash and state digest).
//      Then in Node, and in a worker of Chromium and of Firefox (lib/chain-blocks-worker.mjs), a
//      fresh node replays those 1,000 block texts: every block is accepted, every block's hash and
//      state digest equal the author's, and the head equals the record. Before block TAMPER_AT it is
//      offered that block with one byte changed (an order, a receipt, the previous hash, the state
//      digest; as relayed, and re-signed by the author): each is refused for its reason and changes
//      nothing. A node built from a copy of blockchain/src with the price sortItem one more accepts
//      every block before the first that sorts (the first successful call of the ranker) and refuses
//      that one, naming the receipt of that call and the field fuel. Then, on a small chain of its
//      own (lib/chain-blocks-probe.mjs allowanceProbe), the review's attack: Mallory's game calls her
//      helper by name and she replaces the helper before Alice's calls are in a block; Alice ends with
//      all her coins but the allowance she wrote. An order whose allowances were changed after it was
//      signed is refused at the queue and, in a block re-signed by the author, by the checker.
//      The third run (blockchain/CONTRACT.md, the last two bullets of "What a program may do with what
//      is another's"): the 1,000 blocks hold installs that keep and that retire, retire orders and
//      calls of retired versions refused (217); and on small chains of their own (registryProbe) a
//      replaced version not kept is refused by id and through @1 and takes nothing, a kept one is still
//      callable until its owner retires it, and programs naming the chain's own records (~ keys,
//      seeds included, through a placeholder) end in fault 216 with the store unchanged.
// No speed is checked here: the price test is in npm run test:chain.
import fs from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { run as boxRun, sha256, ENDING, REASON, LIMITS, MemoryStore, PRICES_V2 } from '../../../blockchain/src/box.js';
import { VECTOR_FILES, sourceOf, inputOf, runVectors } from '../../../blockchain/test/vectors.js';
import { Node as ChainNode } from '../../../blockchain/src/node.js';
import * as chainMod from '../../../blockchain/src/chain.js';
import * as canonMod from '../../../blockchain/src/canon.js';
import * as cryptoMod from '../../../blockchain/src/crypto.js';
import * as scenarioMod from '../../../blockchain/test/chain-scenario.js';
import * as ledgerMod from '../../../blockchain/test/chain-ledger.js';
import * as registryMod from '../../../blockchain/src/registry.js';
import { fullName } from '../../../blockchain/src/registry.js';
import { calls, fingerprints, compare, storeChecks } from '../lib/box-probe.mjs';
import { replayProbe, priceProbe, allowanceProbe, registryProbe, headsDigest } from '../lib/chain-blocks-probe.mjs';
import { REASON_V2 } from '../../../blockchain/src/box.js';
import { launch } from './browser.mjs';

export const name = 'chain-box';
export const description = 'The box and the chain (blockchain/src, Era v1 and v2, delivery 3): every vector, stores included, in Node, Chromium and Firefox workers, all or nothing on a store, v1 vectors untouched, tampered host functions, endless loops; 1,000 recorded blocks replayed to the recorded head in each engine, tampered blocks refused, a changed price refused; Mallory\'s replaced helper costs Alice only her allowance, changed allowances refused; retired versions refused, kept ones callable until retired, programs naming the chain\'s own records fault with the store unchanged';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BOX = path.join(ROOT, 'blockchain');
const VDIR = path.join(BOX, 'test', 'vectors');
const PROBE = path.join(HERE, '..', 'lib', 'box-probe.mjs');
const CHAIN_PROBE = path.join(HERE, '..', 'lib', 'chain-blocks-probe.mjs');
const CHAIN_WORKER = path.join(HERE, '..', 'lib', 'chain-blocks-worker.mjs');
const CHAIN_RECORD = path.join(BOX, 'test', 'chain-head.json');

const MIN_VECTORS = 196;          // the delivery's count: the suite must not silently lose vectors
const MIN_V1_VECTORS = 196;       // version 1 (delivery chain-box): samples, attacks, faults, language
const MIN_V2_VECTORS = 130;       // version 2 (deliveries chain-state and chain-blocks): state.json
const MIN_V2_RUNS = 127;          // of them, those run in version 2 (the others test version 1 and an unknown version)
const MIN_V2_NOT_OK = 70;         // version 2 runs that do not end ok, each checked for all or nothing
const VECTORS_REF = '9492732';    // the commit of delivery 1 (the box): its vector files must stay byte-identical
const V1_FILES = ['samples.json', 'attacks.json', 'faults.json', 'language.json'];
// the delivery's proof (blockchain/CONTRACT.md, delivery 2): [id prefix, ending, reason]
const PROOF = [
  ['trade: 4 wood for 20 coins, both sides change', ENDING.ok, REASON.none],
  ['trade fails: the seller lacks the goods, the store is unchanged', ENDING.fault, 214],
  ['trade fails: the buyer lacks the coins', ENDING.fault, 214],
  ['trade with a reach that lacks the buyer\'s coins: a write outside reach is a fault', ENDING.fault, 209],
  ['reach: a write where only reading is declared is a fault', ENDING.fault, 209],
  // corrected by delivery 3 (blockchain/CONTRACT.md, "What a program may do with what is another's"): a callee acts within its own reach
  ['a market that may write only goods calls trade: trade writes the coins within its own reach', ENDING.ok, REASON.none],
  ['reach: refused, {caller} is not a placeholder', ENDING.refused, 114],
  ['a program that may write all coins gains nothing by calling trade', ENDING.fault, 209],
  ['fuel passes through calls: a callee that loops for ever', ENDING.outOfFuel, REASON.none],
  ['depth passes through calls: 201 calls between programs inside one another end too deep', ENDING.tooDeep, REASON.none],
  ['call: a name that does not resolve is a fault', ENDING.fault, 211],
  ['call: recursion between programs is a fault', ENDING.fault, 212],
  ['entries: a reading entry that writes is refused', ENDING.refused, 112],
  ['entries: a reading entry calling a writing entry is a fault', ENDING.fault, 210],
  // delivery 3: who signed and who called, and allowances
  ['signer() and caller(): the signer at every depth; a callee\'s caller is the calling program\'s name', ENDING.ok, REASON.none],
  ['allowances: two programs given allowances of the same thing each consume their own', ENDING.ok, REASON.none],
  ['allowances: consume of more than is left is a fault (215)', ENDING.fault, 215],
  ['allowances: consumed once: the second consume finds what is left', ENDING.ok, REASON.none],
  ['allowances: a program with none consumes nothing', ENDING.ok, REASON.none],
  ['allowances: a call that consumed and failed under attempt gives it back', ENDING.ok, REASON.none],
  ['allowances: a reading entry that consumes is refused', ENDING.refused, 112],
];
// part 6, the chain of blocks (delivery 3's proof: blockchain/CONTRACT.md)
const CHAIN_BLOCKS = 1000;        // blocks authored and replayed in each engine
const MIN_CHAIN_SIGNERS = 20;     // participants that signed orders in the blocks
const MIN_CHAIN_ORDERS = 10000;   // orders in the 1,000 blocks
const CHAIN_ENDINGS = [ENDING.ok, ENDING.fault, ENDING.outOfFuel, ENDING.refused];   // each among the receipts
const TAMPER_AT = 500;            // the block offered with one byte changed before it is taken
const TAMPER_VARIANTS = 8;        // 4 changes, as relayed and re-signed by the author
// allowanceProbe (lib/chain-blocks-probe.mjs): Alice's coins from the ledger, what she allows the ledger
// while Mallory's helper takes every coin, the queue's changed copies of her order, her later allowance
const ALLOWANCE = { coins: 1000, allowed: 5, queueChanges: 5, later: 3 };
// registryProbe (lib/chain-blocks-probe.mjs): till holds 800 coins, safe 100; Mallory's calls of the kept safe
// take 10 by id and 20 through @1, then 5 through @1 before Bob retires it
const REGISTRY = { till: 800, safe: 100, keptTaken: 30, beforeRetire: 5, hiddenTries: 7 };
const CHAIN_WORKER_MS = 120000;   // a browser worker's replay, tampering and price node, at most
const LOOP_CALLS = 12;           // endless-loop calls through the worker (two programs, 6 each)
const TICK_INSIDE_MS = 20;        // a call that long must see a main-thread timer tick while it runs
const MAX_GAP_MS = 150;           // longest pause of the page's main thread while the loops run
const RTT_MS = 1000;              // a Playwright round trip while the loops run
const ENDLESS = [   // neither allocates, so both can only end out of fuel
  'fn main(input) {\n  let n = 0;\n  while true {\n    n = n + 1;\n  }\n  return n;\n}\n',
  'fn step(x, k) {\n  return (x + k) % 1000;\n}\n\nfn main(input) {\n  let n = 0;\n  while true {\n    n = step(n, 7);\n  }\n  return n;\n}\n',
];
// the three faults of candidate A (blockchain/study/REPORT.md): the ending and reason each vector must expect
const FAULTS = [
  ['A1 ', ENDING.outOfFuel, REASON.none],
  ['A2 ', ENDING.outOfMemory, REASON.none],
  ['A3 ', ENDING.refused, REASON.budget],
];

const programFiles = () => {
  const files = {};
  for (const f of fs.readdirSync(path.join(VDIR, 'programs')).sort()) files['programs/' + f] = fs.readFileSync(path.join(VDIR, 'programs', f), 'utf8');
  return files;
};
const short = (x) => { const s = JSON.stringify(x); return s && s.length > 400 ? s.slice(0, 397) + '...' : s; };

/** Serves blockchain/src and blockchain/test read-only, the probe module and an empty page, on a port the system picks. */
async function staticServer(files, chain = {}) {
  const allowed = /^\/(src|test)\/[A-Za-z0-9._/-]+\.(js|mjs|json|era)$/;
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-box</title>');
    if (rel === '/probe.mjs') return send('text/javascript', fs.readFileSync(PROBE));
    if (rel === '/programs.json') return send('application/json', JSON.stringify(files));
    if (rel === '/chain-blocks-probe.mjs') return send('text/javascript', fs.readFileSync(CHAIN_PROBE));
    if (rel === '/chain-blocks-worker.mjs') return send('text/javascript', fs.readFileSync(CHAIN_WORKER));
    if (rel === '/blocks.json' && chain.blocksJson) return send('application/json', chain.blocksJson);
    const pm = /^\/src-price\/([A-Za-z0-9_-]+\.js)$/.exec(rel);   // the copy of blockchain/src with one price changed
    if (pm && chain.priceDir) {
      const f = path.join(chain.priceDir, pm[1]);
      if (!fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
      return send('text/javascript', fs.readFileSync(f));
    }
    const file = path.join(BOX, rel);
    if (!allowed.test(rel) || rel.includes('..') || !file.startsWith(BOX + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    send(rel.endsWith('.json') ? 'application/json' : rel.endsWith('.era') ? 'text/plain; charset=utf-8' : 'text/javascript', fs.readFileSync(file));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { srv, base: `http://127.0.0.1:${srv.address().port}` };
}

/** In the page: the vectors through the worker, then the box on the page with host functions replaced. */
async function pageVectors({ nodeFp }) {
  const box = await import('/src/box.js');          // the box is created here, before any tampering
  const probe = await import('/probe.mjs');
  const V = await import('/test/vectors.js');
  const files = await (await fetch('/programs.json')).json();
  const sets = [];
  for (const f of V.VECTOR_FILES) sets.push([f, await (await fetch('/test/vectors/' + f)).json()]);
  const list = probe.calls(sets, files, V.sourceOf, V.inputOf);
  const worker = new Worker('/src/box-worker.js', { type: 'module' });
  let pending = null, next = 0;
  worker.onmessage = (e) => { const p = pending; pending = null; if (p) p(e.data); };
  worker.onerror = (e) => { const p = pending; pending = null; if (p) p({ defect: 'worker error: ' + (e.message || 'unknown') }); };
  const runOne = (source, input, budget) => new Promise((resolve, reject) => {
    const id = ++next;
    pending = (m) => (m.defect ? reject(new Error(m.defect)) : m.id !== id ? reject(new Error('reply ' + m.id + ' to call ' + id)) : resolve(m));
    worker.postMessage({ id, op: 'run', source, input, budget });
  });
  window.__boxRunOne = runOne;   // the loops of pageLoops use the same worker
  const out = { calls: list.length };
  const t0 = performance.now();
  const exp = await V.runVectors(sets, files, runOne);
  out.expectation = { count: exp.count, failing: exp.failures.length, first: exp.failures.slice(0, 3) };
  const reversed = [];
  for (let i = list.length - 1; i >= 0; i--) reversed.push(list[i]);
  const rev = await probe.fingerprintsAsync(reversed, runOne, box.sha256);
  rev.reverse();
  out.workerReverse = probe.compare(rev, nodeFp);
  out.workerForward = probe.compare(await probe.fingerprintsAsync(list, runOne, box.sha256), nodeFp);
  out.workerMs = Math.round(performance.now() - t0);
  out.mainClean = probe.compare(probe.fingerprints(list, box.run, box.sha256), nodeFp);
  out.store = probe.storeChecks(list, box.run, box.MemoryStore);
  out.workerWrites = await probe.writesChecksAsync(list, runOne);

  let fp, inForce, restore = probe.tamper(probe.STATED);
  try { inForce = probe.statedInForce(); fp = probe.fingerprints(list, box.run, box.sha256); } finally { restore(); }
  out.mainStated = { ...probe.compare(fp, nodeFp), inForce };
  restore = probe.tamper([...probe.STATED, ...probe.LIKE]);
  try { inForce = probe.likeInForce(); fp = probe.fingerprints(list, box.run, box.sha256); } finally { restore(); }
  out.mainLike = { ...probe.compare(fp, nodeFp), inForce };
  restore = probe.tamper(probe.STATED);
  try { inForce = probe.statedInForce(); fp = await probe.fingerprintsAsync(list, runOne, box.sha256); } finally { restore(); }
  out.workerStated = { ...probe.compare(fp, nodeFp), inForce };
  out.restored = !probe.statedInForce() && !probe.likeInForce();
  return out;
}

/** In the page: starts the endless loops through the worker and keeps a main-thread timer ticking. */
function pageLoopsStart({ sources, n }) {
  window.__loopsDone = false;
  window.__loops = (async () => {
    const ticks = [];
    let running = true;
    const tick = () => { ticks.push(performance.now()); if (running) setTimeout(tick, 0); };
    tick();
    const runs = [];
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      const src = sources[i % sources.length];
      const a = performance.now(), k = ticks.length;
      let r;
      try { r = await window.__boxRunOne(src, 'null', undefined); } catch (e) { r = { defect: String(e.message) }; }
      const b = performance.now();
      const inside = ticks.filter((t) => t > a && t < b).length;
      runs.push({ program: i % sources.length, ms: Math.round(b - a), ticksInside: inside, ticksSeen: ticks.length - k, ending: r.ending, reason: r.reason, fuel: r.fuel, digest: r.digest, defect: r.defect });
    }
    const t1 = performance.now();
    running = false;
    let maxGap = 0;
    const within = ticks.filter((t) => t >= t0 && t <= t1);
    for (let i = 1; i < within.length; i++) maxGap = Math.max(maxGap, within[i] - within[i - 1]);
    if (within.length) maxGap = Math.max(maxGap, within[0] - t0, t1 - within[within.length - 1]);
    window.__loopsDone = true;
    return { runs, totalMs: Math.round(t1 - t0), ticks: within.length, maxGapMs: Math.round(maxGap) };
  })();
  return true;
}

export async function run(ctx) {
  const r = new Report();
  const log = ctx?.log || console.log;

  // ---- 1. Node: the vectors against their expectations, both orders ----
  const files = programFiles();
  const sets = VECTOR_FILES.map((f) => [f, JSON.parse(fs.readFileSync(path.join(VDIR, f), 'utf8'))]);
  const vectorCount = sets.reduce((s, [, vs]) => s + vs.length, 0);
  r.metric('vectors', Object.fromEntries(sets.map(([f, vs]) => [f, vs.length])));
  r.atLeast('conformance vectors in blockchain/test/vectors', vectorCount, MIN_VECTORS);
  const faults = Object.fromEntries(sets)['faults.json'] || [];
  for (const [prefix, ending, reason] of FAULTS) {
    const v = faults.find((x) => x.id.startsWith(prefix));
    r.ok(`faults.json has ${prefix.trim()} expecting ending ${ending} reason ${reason}`, v && v.ending === ending && v.reason === reason, v ? `${v.id}: ending ${v.ending} reason ${v.reason}` : 'missing');
  }
  const runOne = async (s, i, b) => boxRun(s, i, b);
  let t0 = performance.now();
  const fwd = await runVectors(sets, files, runOne);
  const bwd = await runVectors(sets.map(([f, vs]) => [f, [...vs].reverse()]).reverse(), files, runOne);
  r.metric('nodeVectorMs', Math.round(performance.now() - t0));
  r.metric('runsPerOrder', fwd.count);
  r.equal('Node: vectors that differ from their expectation (in order)', fwd.failures.length, 0);
  if (fwd.failures.length) r.metric('nodeFailures', fwd.failures.slice(0, 5));
  r.equal('Node: vectors that differ from their expectation (reverse order)', bwd.failures.length, 0);
  const list = calls(sets, files, sourceOf, inputOf);
  const nodeFp = fingerprints(list, boxRun, sha256);
  r.equal('every run of the vectors has a fingerprint', nodeFp.length, fwd.count);

  // ---- 5. Era version 2: the vectors of state.json, the proof, all or nothing, version 1 untouched ----
  const byFile = Object.fromEntries(sets);
  const v1Count = V1_FILES.reduce((n, f) => n + (byFile[f] || []).length, 0);
  const v2 = byFile['state.json'] || [];
  r.atLeast('version 1 vectors (samples, attacks, faults, language)', v1Count, MIN_V1_VECTORS);
  r.atLeast('version 2 vectors (state.json)', v2.length, MIN_V2_VECTORS);
  r.ok('every state.json vector run in version 2 that ends ok states its store after', v2.filter((v) => v.budget && v.budget.version === 2 && v.ending === ENDING.ok).every((v) => v.storeAfter !== undefined),
    short(v2.filter((v) => v.budget && v.budget.version === 2 && v.ending === ENDING.ok && v.storeAfter === undefined).map((v) => v.id)));
  for (const [prefix, ending, reason] of PROOF) {
    const v = v2.find((x) => x.id.startsWith(prefix));
    r.ok(`state.json has "${prefix}" expecting ending ${ending} reason ${reason}`, v && v.ending === ending && v.reason === reason, v ? `ending ${v.ending} reason ${v.reason}` : 'missing');
  }
  const tradeFails = v2.filter((v) => v.id.startsWith('trade fails: the seller lacks') || v.id.startsWith('trade fails: the buyer lacks'));
  r.ok('the two failing trades (no goods; no coins) expect the store after equal to the store before', tradeFails.length === 2 && tradeFails.every((v) => JSON.stringify(Object.entries(v.storeAfter || {}).sort()) === JSON.stringify(Object.entries(v.budget.store || {}).sort())), short(tradeFails.map((v) => v.id)));
  t0 = performance.now();
  const st = storeChecks(list, boxRun, MemoryStore);
  r.atLeast('Node: version 2 fingerprints that cover the keys written and deleted', nodeFp.filter((x) => x.includes(' writes ')).length, MIN_V2_RUNS);
  r.metric('nodeStore', { ...st, ms: Math.round(performance.now() - t0) });
  r.atLeast('Node: version 2 runs on a real store object', st.runs, MIN_V2_RUNS);
  r.atLeast('Node: version 2 runs that do not end ok (each checked for all or nothing)', st.notOk, MIN_V2_NOT_OK);
  r.equal('Node: runs that did not end ok and changed the store (a put, a delete, a write, or other bytes)', st.notOkChanged, 0);
  r.equal('Node: runs that ended ok whose store differs from storeAfter (or puts and deletes != writes)', st.okWrong, 0);
  if (st.first.length) r.metric('nodeStoreFirst', st.first);
  // version 1 untouched: every vector file of delivery 1, byte for byte, against git
  let refFiles = [];
  try {
    refFiles = execFileSync('git', ['ls-tree', '-r', '--name-only', VECTORS_REF, '--', 'blockchain/test/vectors'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  } catch (e) { r.ok(`git knows ${VECTORS_REF} (delivery 1)`, false, String(e.message).split('\n')[0]); }
  if (refFiles.length) {
    const changed = [];
    for (const f of refFiles) {
      const old = execFileSync('git', ['show', `${VECTORS_REF}:${f}`], { cwd: ROOT, maxBuffer: 1 << 28 });
      const now = path.join(ROOT, f);
      if (!fs.existsSync(now) || !fs.readFileSync(now).equals(old)) changed.push(f);
    }
    r.metric('v1VectorFiles', refFiles.length);
    r.ok(`every vector file of delivery 1 (${VECTORS_REF}) is there, byte-identical (${V1_FILES.join(', ')}, programs/)`, changed.length === 0 && V1_FILES.every((f) => refFiles.includes('blockchain/test/vectors/' + f)), short(changed));
  }

  // ---- 2. Node: host functions replaced after the box was created ----
  const tampered = await new Promise((resolve) => {
    const w = new Worker(path.join(HERE, '..', 'lib', 'box-probe-node.mjs'), { workerData: { vectorsDir: VDIR } });
    w.once('message', (m) => { resolve(m); w.terminate(); });
    w.once('error', (e) => resolve({ error: String(e?.stack || e) }));
  });
  if (tampered.error) r.ok('Node tamper worker ran', false, tampered.error);
  else {
    r.ok('Node: Map.prototype.get, Array.prototype.sort, JSON.stringify... replaced while the tampered runs ran', tampered.statedInForce);
    r.ok('Node: the wider set (slice, join, push, call, clz32...) replaced while its runs ran', tampered.likeInForce);
    for (const k of ['clean', 'stated', 'like']) {
      const c = compare(tampered[k], nodeFp);
      r.ok(`Node worker thread, ${k === 'clean' ? 'untampered' : `${k} host functions replaced`}: same fingerprints for all ${nodeFp.length} runs`, c.differing === 0 && c.count === nodeFp.length, c);
    }
  }

  // the endless loops in Node: what the browsers must give
  const loopNode = ENDLESS.map((s) => boxRun(s, 'null'));
  loopNode.forEach((x, i) => r.ok(`Node: endless loop ${i + 1} ends out of fuel with the whole fuel`, x.ending === ENDING.outOfFuel && x.reason === REASON.none && x.fuel === LIMITS.fuel, `${x.name} ${x.reason} fuel ${x.fuel}`));

  // ---- 6. the chain of blocks, in Node: authored, against the record, replayed, tampered, a changed price ----
  const chain = await chainNode(r, log);
  const cleanup = () => { if (chain.priceDir) fs.rmSync(chain.priceDir, { recursive: true, force: true }); };

  // ---- 3, 4 and 6. Chromium and Firefox ----
  if (ctx?.browser === false) { cleanup(); r.metric('engines', 'skipped (--no-browser)'); return r.result(); }
  let pw;
  try { pw = await import('playwright-core'); } catch (e) { cleanup(); r.ok('playwright-core is installed', false, e.message); return r.result(); }
  const { srv, base } = await staticServer(files, { blocksJson: chain.texts ? JSON.stringify(chain.texts) : null, priceDir: chain.priceDir });
  const engines = {};
  r.metric('engines', engines);
  try {
    for (const engine of ['chromium', 'firefox']) {
      if (!engineOn(engine)) { engines[engine] = 'not run (--engine)'; continue; }
      let browser;
      try { browser = engine === 'chromium' ? (await launch(pw.chromium)).browser : await pw.firefox.launch({ headless: true }); } catch (e) {
        r.ok(`a cached ${engine} starts`, false, String(e.message).split('\n')[0]);
        continue;
      }
      engines[engine] = `${engine} ${browser.version()}`;
      log(engines[engine]);
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(60000);
        const errs = [];
        page.on('pageerror', (e) => errs.push(e.message));
        page.on('console', (m) => { if (m.type() === 'error') errs.push(`console: ${m.text()}`); });
        await page.goto(`${base}/page.html`);
        t0 = performance.now();
        const p = await page.evaluate(pageVectors, { nodeFp });
        r.metric(`${engine}VectorsMs`, Math.round(performance.now() - t0));
        r.metric(`${engine}WorkerMs`, p.workerMs);
        const E = engine;
        r.ok(`${E} worker: every vector agrees with its expectation (ending, reason, fuel, result, digest)`, p.expectation.failing === 0 && p.expectation.count === fwd.count, p.expectation);
        r.ok(`${E} worker: fingerprints equal Node's, call by call (in order)`, p.workerForward.differing === 0 && p.workerForward.count === nodeFp.length, p.workerForward);
        r.ok(`${E} worker: fingerprints equal Node's, call by call (reverse order)`, p.workerReverse.differing === 0 && p.workerReverse.count === nodeFp.length, p.workerReverse);
        r.ok(`${E} page, box imported directly: fingerprints equal Node's`, p.mainClean.differing === 0 && p.mainClean.count === nodeFp.length, p.mainClean);
        r.ok(`${E} page, box imported directly, real store object: runs that did not end ok leave it byte-identical (no put, no delete, no writes)`, p.store.notOkChanged === 0 && p.store.notOk === st.notOk && p.store.runs === st.runs, short(p.store));
        r.ok(`${E} page, real store object: runs that ended ok leave exactly the vector's store after`, p.store.okWrong === 0 && p.store.ok === st.ok, short(p.store));
        r.ok(`${E} worker: every version 2 run gives its writes, and none unless it ended ok`, p.workerWrites.missing === 0 && p.workerWrites.notOkWithWrites === 0 && p.workerWrites.runs === st.runs && p.workerWrites.notOk === st.notOk, short(p.workerWrites));
        r.ok(`${E} page: Map.prototype.get, Array.prototype.sort, JSON.stringify replaced after the box was created`, p.mainStated.inForce && p.workerStated.inForce);
        r.ok(`${E} page, those replaced: the box on the page gives the same fingerprints (no digest changes)`, p.mainStated.differing === 0 && p.mainStated.count === nodeFp.length, p.mainStated);
        r.ok(`${E} page, those replaced: the box in its worker gives the same fingerprints`, p.workerStated.differing === 0 && p.workerStated.count === nodeFp.length, p.workerStated);
        r.ok(`${E} page: the wider set (slice, join, push, call, clz32...) replaced too`, p.mainLike.inForce);
        r.ok(`${E} page, the wider set replaced: the box on the page gives the same fingerprints`, p.mainLike.differing === 0 && p.mainLike.count === nodeFp.length, p.mainLike);
        r.ok(`${E} page: the host functions were put back`, p.restored);

        // ---- 4. endless loops through the worker ----
        await page.evaluate(pageLoopsStart, { sources: ENDLESS, n: LOOP_CALLS });
        const a = performance.now();
        const during = await page.evaluate(() => ({ done: window.__loopsDone, x: 1 + 1 }));
        const rtt = performance.now() - a;
        const L = await page.evaluate(() => window.__loops);
        r.metric(`${engine}Loops`, { totalMs: L.totalMs, ticks: L.ticks, maxGapMs: L.maxGapMs, callMs: L.runs.map((x) => x.ms), ticksInside: L.runs.map((x) => x.ticksInside) });
        r.equal(`${E}: endless-loop calls made`, L.runs.length, LOOP_CALLS);
        const bad = L.runs.filter((x) => x.defect || x.ending !== ENDING.outOfFuel || x.reason !== REASON.none || x.fuel !== LIMITS.fuel || x.digest !== loopNode[x.program].digest);
        r.ok(`${E} worker: every endless loop ends out of fuel (code ${ENDING.outOfFuel}) with fuel ${LIMITS.fuel} and Node's digest`, bad.length === 0, short(bad.slice(0, 3)));
        r.ok(`${E}: Playwright's round trip answered while the loops ran (within ${RTT_MS} ms)`, during.done === false && during.x === 2 && rtt <= RTT_MS, `done ${during.done}, ${Math.round(rtt)} ms`);
        const blind = L.runs.filter((x) => x.ms >= TICK_INSIDE_MS && x.ticksInside < 1);
        r.ok(`${E}: every endless-loop call of ${TICK_INSIDE_MS} ms or more saw the page's timer tick while it ran`, blind.length === 0 && L.runs.some((x) => x.ms >= TICK_INSIDE_MS), short(L.runs.map((x) => `${x.ms} ms ${x.ticksInside} ticks`)));
        r.atMost(`${E}: longest pause of the page's main thread during the loops (ms)`, L.maxGapMs, MAX_GAP_MS);

        // ---- 6. the chain of blocks in a worker of the page ----
        if (!chain.texts) r.ok(`${E}: the chain's blocks were authored in Node to replay here`, false, 'Node did not author them');
        else {
          t0 = performance.now();
          const w = await page.evaluate(pageChain, { tamperAt: TAMPER_AT, first: chain.first, ms: CHAIN_WORKER_MS, allowance: ALLOWANCE });
          r.metric(`${engine}Chain`, w.ok ? { fetchMs: w.fetchMs, replayMs: w.replay.ms, priceMs: w.price.ms, totalMs: Math.round(performance.now() - t0) } : w.error);
          if (!w.ok) r.ok(`${E} chain worker ran to the end`, false, String(w.error).split('\n').slice(0, 3).join(' | '));
          else {
            chainChecks(r, `${E} worker`, w.replay, w.price, chain);
            allowanceChecks(r, `${E} worker`, w.allowances, chain.allowances);
            registryChecks(r, `${E} worker`, w.registry, chain.registry);
          }
        }
        r.equal(`${E}: no page errors`, errs, []);
      } catch (e) {
        r.ok(`${engine} part ran to the end`, false, String(e?.message || e).split('\n')[0]);
      } finally { await browser.close().catch(() => {}); }
    }
  } finally { await new Promise((res) => srv.close(res)); cleanup(); }
  return r.result();
}

/** In the page: lib/chain-blocks-worker.mjs in a worker of its own, at most `ms`. */
function pageChain({ tamperAt, first, ms, allowance }) {
  return new Promise((resolve) => {
    const w = new Worker('/chain-blocks-worker.mjs', { type: 'module' });
    const done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); };
    const timer = setTimeout(() => done({ ok: false, error: `no answer within ${ms} ms` }), ms);
    w.onmessage = (e) => done(e.data);
    w.onerror = (e) => done({ ok: false, error: 'worker error: ' + (e.message || 'unknown') });
    w.postMessage({ tamperAt, first, allowance });
  });
}

/** The checks of a replay and of the node with a changed price, the same for every engine. */
function chainChecks(r, E, rep, price, chain) {
  r.equal(`${E}: a fresh node accepts every one of the ${CHAIN_BLOCKS} recorded blocks`, { accepted: rep.accepted, firstRefused: rep.firstRefused }, { accepted: CHAIN_BLOCKS, firstRefused: null });
  r.ok(`${E}: replayed, the hash and state digest of every block equal the author's`, rep.headsDigest === chain.headsDigest, `${rep.headsDigest} vs ${chain.headsDigest}`);
  r.equal(`${E}: replayed, the head (height, hash, state digest) is the recorded one`, [rep.head.height, rep.head.hash, rep.head.state], [chain.record.blocks, chain.record.hash, chain.record.state]);
  const bad = rep.tamper.filter((x) => !x.changed || x.ok || x.why !== x.expect);
  r.ok(`${E}: block ${TAMPER_AT} with one byte changed (an order, a receipt, the previous hash, the state digest; as relayed and re-signed) is refused, each for its reason`,
    rep.tamper.length === TAMPER_VARIANTS && bad.length === 0, short(bad.length ? bad : rep.tamper.map((x) => x.why)));
  r.ok(`${E}: the refused copies of block ${TAMPER_AT} changed nothing (the head kept), and the block itself was then taken`, rep.tamperHeadKept === true && rep.accepted >= TAMPER_AT, `head kept ${rep.tamperHeadKept}, accepted ${rep.accepted}`);
  const f = price.refused;
  r.ok(`${E}: a node with sortItem ${PRICES_V2.sortItem + 1} accepts the ${chain.first - 1} blocks before the first that sorts`, price.accepted === chain.first - 1 && price.head.hash === chain.heads[chain.first - 2].split(' ')[0], `accepted ${price.accepted}, head ${price.head.height}`);
  r.ok(`${E}: that node refuses block ${chain.first}, naming receipt ${chain.firstIndex} and its fuel (more than recorded)`,
    !!f && f.height === chain.first && f.why === 'receipt' && f.index === chain.firstIndex && f.field === 'fuel' && f.got > f.expected, short(f));
}

/** The checks of allowanceProbe (Mallory's game; allowances changed after signing), the same for every engine; node: Node's run, to agree with. */
function allowanceChecks(r, E, x, node) {
  const M = x.mallory, kept = ALLOWANCE.coins - ALLOWANCE.allowed;
  r.ok(`${E}: Mallory's game: every order was queued, and the checker node took every block`, M.submitRefused.length === 0 && x.checkerRefused === null && M.headsAgree, short({ refused: M.submitRefused, checker: x.checkerRefused }));
  r.equal(`${E}: Mallory's game: the helper replaced twice (3 versions), and the call with ${ALLOWANCE.allowed} allowed while the helper takes every coin ends fault 215 taking nothing`,
    [M.helperVersions, M.blocks[1] && M.blocks[1].receipts[1], M.blocks[1] && M.blocks[1].alice], [3, [ENDING.fault, 215], ALLOWANCE.coins]);
  r.equal(`${E}: Mallory's game: Alice ends with ${kept} of ${ALLOWANCE.coins} coins (all but the ${ALLOWANCE.allowed} she allowed; nothing without an allowance or with one to the helper), on the author and the checker`,
    [M.alice, M.aliceChecker, M.mallory], [kept, kept, ALLOWANCE.coins + ALLOWANCE.allowed]);
  const bad = x.tamper.filter((t) => t.ok || t.why !== t.expect || (t.expect === 'order' && (t.index !== x.goodIndex || t.text !== 'the signature')));
  r.ok(`${E}: an order whose allowances were changed after signing is refused (${ALLOWANCE.queueChanges} changes at the queue "signature"; in a block re-signed by the author "order", as relayed "signature")`,
    x.tamper.length === ALLOWANCE.queueChanges + 2 && bad.length === 0 && x.goodIndex >= 0, short(bad.length ? bad : x.tamper.map((t) => t.why)));
  r.ok(`${E}: the changed blocks changed nothing; the genuine one was then taken, and its ${ALLOWANCE.later} allowed cost Alice ${ALLOWANCE.later} more`,
    x.tamperHeadKept === true && x.genuineTaken === true && x.afterAlice === kept - ALLOWANCE.later, short({ kept: x.tamperHeadKept, taken: x.genuineTaken, alice: x.afterAlice, receipt: x.afterReceipt }));
  if (node && node !== x) r.equal(`${E}: Mallory's game, block by block, as in Node`, JSON.stringify(M.blocks), JSON.stringify(node.mallory.blocks));
}

/** The checks of registryProbe (retired and kept versions; the chain's own records), the same for every engine; node: Node's run. */
function registryChecks(r, E, x, node) {
  const R = x.retired, X = x.hidden, F = ENDING.fault, N = REASON_V2.retired, K = REASON_V2.hiddenKey;
  const allOk = (rs) => rs.every((c) => c[0] === ENDING.ok && c[1] === REASON.none);
  r.ok(`${E}: retired versions: every order queued, every block taken by the checker, the heads agree`, R.refusedAtQueue.length === 0 && R.checkerRefused === null && R.headsAgree && allOk(R.setup), short({ q: R.refusedAtQueue, c: R.checkerRefused, setup: R.setup }));
  r.equal(`${E}: a version replaced without keep is retired, one replaced with keep is kept ("replaced")`, R.states, ['retired', 'replaced']);
  r.equal(`${E}: Mallory's calls of the retired till: by id refused ${N}, through @1 from her program a fault ${N}; by name the version in force (refuses her, 214)`,
    R.retiredCalls, [[ENDING.refused, N], [F, N], [F, 214]]);
  r.ok(`${E}: those calls took nothing (till ${REGISTRY.till}, Mallory 0) and changed no key but Mallory's sequence number`,
    R.retiredCoins[0] === REGISTRY.till && R.retiredCoins[1] === 0 && R.retiredChanged.length === 1 && R.retiredChanged[0] === R.seqKey, short({ coins: R.retiredCoins, changed: R.retiredChanged }));
  r.ok(`${E}: the retired version's source stays in the registry, and a view of it by id is refused ${N}`, R.sourceKept === true && R.retiredView === N, short({ source: R.sourceKept, view: R.retiredView }));
  r.ok(`${E}: the kept safe is still callable by id and through @1 (Mallory takes ${REGISTRY.keptTaken})`, allOk(R.keptCalls) && R.keptCalls.length === 2 && R.keptCoins[0] === REGISTRY.safe - REGISTRY.keptTaken && R.keptCoins[1] === REGISTRY.keptTaken, short({ r: R.keptCalls, coins: R.keptCoins }));
  r.equal(`${E}: one block: a call through @1 runs, Bob retires the kept version, then the calls through @1 (fault ${N}) and by id (refused ${N})`,
    R.retireBlock, [[ENDING.ok, REASON.none], [ENDING.ok, REASON.none], [F, N], [ENDING.refused, N]]);
  const left = REGISTRY.safe - REGISTRY.keptTaken - REGISTRY.beforeRetire;
  r.ok(`${E}: after the retirement only the call before it took coins (safe ${left}) and the version is retired`, R.afterRetireCoins[0] === left && R.afterRetireCoins[1] === REGISTRY.keptTaken + REGISTRY.beforeRetire && R.keptState === 'retired', short({ coins: R.afterRetireCoins, state: R.keptState }));
  r.ok(`${E}: a retired version is never brought back: installing it again and retiring it again are refused ${N}; the name keeps version 2 in force`,
    JSON.stringify(R.again) === JSON.stringify([[ENDING.refused, N], [ENDING.refused, N]]) && R.byName.id === R.v2 && R.byName.versions === 2, short({ again: R.again, name: R.byName }));
  r.ok(`${E}: chain's own records: every order queued, every block taken by the checker, the heads agree`, X.refusedAtQueue.length === 0 && X.checkerRefused === null && X.headsAgree && allOk(X.setup), short({ q: X.refusedAtQueue, c: X.checkerRefused, setup: X.setup }));
  const bad = X.tries.filter((t) => t.receipt[0] !== F || t.receipt[1] !== K);
  r.ok(`${E}: a seed of reach {input.p}/* given "~seq" (write, read, delete, scan) and "~name/chain", and a seed of reach * writing "~seq/..." and reading "~prog": each a fault ${K}`, X.tries.length === REGISTRY.hiddenTries && bad.length === 0, short(bad.length ? bad : X.tries));
  r.ok(`${E}: those ${REGISTRY.hiddenTries} calls changed no key but the signer's sequence number; the victim's stays ${X.victimSeqBefore} and its old order is still a replay`,
    X.changed.length === 1 && X.changed[0] === X.signerSeqKey && X.victimSeqBefore === '3' && X.victimSeqAfter === '3' && X.replay === 'replay', short({ changed: X.changed, before: X.victimSeqBefore, after: X.victimSeqAfter, replay: X.replay }));
  r.ok(`${E}: the same probe on an ordinary prefix writes (the control)`, X.control.receipt[0] === ENDING.ok && X.control.value === '0', short(X.control));
  r.ok(`${E}: a view scanning every key shows none beginning with "~"; a scan of "~" is ${K}`, X.scanAll.ending === ENDING.ok && X.scanAll.count > 0 && X.scanAll.hidden === 0 && X.scanHidden === K, short({ all: X.scanAll, hidden: X.scanHidden }));
  if (node && node !== x) r.equal(`${E}: retired versions and the chain's own records, receipt by receipt, as in Node`, JSON.stringify([R.setup, R.retiredCalls, R.keptCalls, R.retireBlock, R.again, X.tries]), JSON.stringify([node.retired.setup, node.retired.retiredCalls, node.retired.keptCalls, node.retired.retireBlock, node.retired.again, node.hidden.tries]));
}

/** Part 6 in Node: authors the 1,000 blocks, checks them against the record, replays them, tampers, and the changed price. */
async function chainNode(r, log) {
  const out = { texts: null, priceDir: null };
  try {
    out.record = JSON.parse(fs.readFileSync(CHAIN_RECORD, 'utf8'));
    r.equal('the recorded chain head (blockchain/test/chain-head.json) is of 1,000 blocks', out.record.blocks, CHAIN_BLOCKS);
    // authored by one node, as chain-record.mjs does
    let t0 = performance.now();
    const k = await scenarioMod.testKeys(cryptoMod.ed25519), sc = new scenarioMod.Scenario(k.participants, scenarioMod.testChain(k.author));
    const author = await ChainNode.create({ genesis: scenarioMod.testGenesis(k.author), signer: k.author, crypto: cryptoMod.ed25519 });
    const texts = [], heads = [], seen = { replay: 0, gap: 0, view: 0, shape: 0 };
    for (let h = 1; h <= CHAIN_BLOCKS; h++) {
      const s = await scenarioMod.submitBatch(author, await sc.batch(h));
      for (const x in s) seen[x] += s[x];
      const b = await author.author();
      texts.push(b.text); heads.push(b.hash + ' ' + author.head.state);
    }
    r.metric('chainAuthorMs', Math.round(performance.now() - t0));
    r.equal('Node: the 1,000 blocks authored give the recorded head (height, hash, state digest)', [author.head.height, author.head.hash, author.head.state], [out.record.blocks, out.record.hash, out.record.state]);
    // what the blocks carry
    const signers = new Set(), endings = {}, third = { keep: 0, replaceRetire: 0, retire: {}, retiredCalls: 0 };
    const installed = new Set();
    let orders = 0, first = null, firstIndex = -1;
    const ranker = fullName(k.participants[5].pub, 'ranker');
    for (let h = 1; h <= texts.length; h++) {
      const blk = chainMod.readBlock(texts[h - 1]).block;
      blk.orders.forEach((o, i) => {
        orders++; signers.add(o.signer);
        endings[blk.receipts[i].ending] = (endings[blk.receipts[i].ending] || 0) + 1;
        if (first === null && o.kind === 'call' && o.program === ranker && blk.receipts[i].ending === ENDING.ok) { first = h; firstIndex = i; }
        const rc = blk.receipts[i];
        if (o.kind === 'install' && rc.ending === ENDING.ok) {
          const nm = o.signer + '.' + o.name;
          if (installed.has(nm)) { if (o.keep === true) third.keep++; else third.replaceRetire++; }
          installed.add(nm);
        }
        if (o.kind === 'retire') third.retire[rc.reason] = (third.retire[rc.reason] || 0) + 1;
        if (o.kind === 'call' && rc.reason === REASON_V2.retired && (rc.ending === ENDING.refused || rc.ending === ENDING.fault)) third.retiredCalls++;
      });
    }
    r.metric('chainBlocks', { orders, signers: signers.size, endings, refusedAtQueue: seen, bytes: texts.reduce((n, t) => n + t.length, 0), first, firstIndex });
    r.atLeast('Node: participants that signed orders in the blocks', signers.size, MIN_CHAIN_SIGNERS);
    r.atLeast('Node: orders in the 1,000 blocks', orders, MIN_CHAIN_ORDERS);
    r.ok(`Node: the receipts include the endings ${CHAIN_ENDINGS.join(', ')} (ok, fault, out of fuel, refused)`, CHAIN_ENDINGS.every((e) => endings[e] > 0), short(endings));
    r.ok('Node: replays, gaps and calls of views were refused at the queue', seen.replay > 0 && seen.gap > 0 && seen.view > 0, short(seen));
    r.metric('chainThirdRun', third);
    r.ok('Node: the 1,000 blocks hold replacing installs that keep the old version and that retire it', third.keep > 0 && third.replaceRetire > 0, short(third));
    r.ok(`Node: the 1,000 blocks hold retire orders that retire a kept version (ok) and ones refused (${REASON_V2.retired} retired already, 308 the version in force)`, third.retire[0] > 0 && third.retire[REASON_V2.retired] > 0 && third.retire[308] > 0, short(third.retire));
    r.ok(`Node: the 1,000 blocks hold calls of retired versions, refused or a fault ${REASON_V2.retired}`, third.retiredCalls > 0, short(third));
    r.ok(`Node: a block sorts (a call of the ranker that ends ok), first at or after block ${scenarioMod.SORT_FROM}`, first !== null && first >= scenarioMod.SORT_FROM, `first ${first}`);
    Object.assign(out, { texts, heads, headsDigest: headsDigest(cryptoMod.hash, heads), first, firstIndex });

    // the copy of blockchain/src with sortItem one more, for Node and for the browsers
    out.priceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-verify-chain-price-'));
    const src = path.join(BOX, 'src');
    for (const f of fs.readdirSync(src)) if (f.endsWith('.js')) fs.copyFileSync(path.join(src, f), path.join(out.priceDir, f));
    const prices = fs.readFileSync(path.join(out.priceDir, 'prices.js'), 'utf8');
    const changed = prices.replace('sortItem: ' + PRICES_V2.sortItem + ',', 'sortItem: ' + (PRICES_V2.sortItem + 1) + ',');
    r.ok(`the copy of blockchain/src has sortItem ${PRICES_V2.sortItem + 1} (once) instead of ${PRICES_V2.sortItem}`, changed !== prices && changed.split('sortItem: ').length === prices.split('sortItem: ').length);
    fs.writeFileSync(path.join(out.priceDir, 'prices.js'), changed);
    const PriceNode = (await import(pathToFileURL(path.join(out.priceDir, 'node.js')).href)).Node;
    const priceBox = await import(pathToFileURL(path.join(out.priceDir, 'box.js')).href);
    r.equal('the changed copy\'s box has the changed price', priceBox.PRICES_V2.sortItem, PRICES_V2.sortItem + 1);

    const m = { Node: ChainNode, chain: chainMod, canon: canonMod, crypto: cryptoMod, scenario: scenarioMod, ledger: ledgerMod, registry: registryMod };
    t0 = performance.now();
    const rep = await replayProbe(m, texts, { tamperAt: TAMPER_AT });
    const price = await priceProbe(PriceNode, m, texts, first);
    r.metric('nodeChain', { replayMs: rep.ms, priceMs: price.ms, totalMs: Math.round(performance.now() - t0) });
    chainChecks(r, 'Node', rep, price, out);
    out.allowances = await allowanceProbe(m, ALLOWANCE);
    r.metric('nodeAllowances', { ms: out.allowances.ms, alice: out.allowances.mallory.alice, blocks: out.allowances.mallory.blocks.map((b) => b.receipts) });
    allowanceChecks(r, 'Node', out.allowances, out.allowances);
    out.registry = await registryProbe(m);
    r.metric('nodeRegistry', { ms: out.registry.ms });
    registryChecks(r, 'Node', out.registry, out.registry);
    log(`chain: ${texts.length} blocks, ${orders} orders, head ${author.head.hash.slice(0, 16)}`);
  } catch (e) {
    r.ok('Node: the chain part ran to the end', false, String(e?.stack || e).split('\n').slice(0, 3).join(' | '));
  }
  return out;
}
