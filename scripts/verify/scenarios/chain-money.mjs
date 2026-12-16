// (chain-money) Review, the cut for a wrong vote and planted proposals (delivery "chain-review",
// blockchain/CONTRACT.md delivery 6, second half: "Review", "$FABER"); no game code. The $FABER of the
// first half stays in chain-box (part 9), which runs it beside its other workers.
//   The recorded scenario of blockchain/test/review-scenario.js (three nodes in memory on a chain of version
//   2 with the seed faber, a day of 2 blocks and a genesis that grants nothing; lib/chain-review-probe.mjs,
//   the same code in Node and in a worker of Chromium and of Firefox, lib/chain-review-worker.mjs) ends on
//   the recorded head (review-head.json) with none of its own checks failing and its three nodes on the
//   same balances, supply, records and cuts. A fresh node replays every block, and what it reads after each
//   (every key's balance with its cuts, the supply with what was cut, the amounts, every proposal's record
//   with its votes and their cut marks) agrees with a model worked out here from the block texts and the
//   contract's rules:
//   - created - destroyed - cut is the sum of every key's free, locked and deposited $FABER after every
//     block, each kind's sum its total; block 0 holds nothing;
//   - each block creates the starting amount of every key whose first order it holds, the reward of every
//     vote counted in a judgement or a review it concludes (none for a cancelled proposal), the reward of a
//     planted judgement answered as its known outcome, the price back of a review that changes its thing
//     (at the block it takes effect) and of a cancelled proposal; it destroys the price of every proposal
//     and review entering it (nothing while the free $FABER in existence is under `young`; a review refused
//     345 costs nothing); it cuts exactly the wrong votes: those of the judgement that stands for the thing
//     (the first jury, or the last review that kept or changed it) that went the other way on keep or
//     retire, each once, and a planted judgement answered the other way;
//   - a cut takes the amount `cut` or what is there, from the deposit (a part asked back too); a key's lost
//     and cuts grow by its marks; a wrong vote no longer counts towards freeing the starting amount; a key
//     enrolled always has a weight above 0, and a deposit enrols a key the cut took off the list again;
//   - a planted judgement is a copy of a proposal a review confirmed (approve if kept or changed, refuse if
//     retired) given to one juror drawn in its block (never the copy's author), ends a day after, and none
//     is made once `plant` is 0;
//   - a thing retired by a review is refused 217 from the block after its decision and its name approved
//     again for another author; changed numbers are the thing's from then on.
//   A late node from a snapshot between a review's decision and its effect reaches the same end; a node
//   built with FIRST.young 40 refuses the first block whose proposal young decides. Every field equal to
//   Node's in each browser. No speed is checked here.
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Report, engineOn, stable } from '../lib/check.mjs';
import { Node as ChainNode, MemoryStorage } from '../../../blockchain/src/node.js';
import * as chainMod from '../../../blockchain/src/chain.js';
import * as canonMod from '../../../blockchain/src/canon.js';
import * as cryptoMod from '../../../blockchain/src/crypto.js';
import * as faberMod from '../../../blockchain/src/faber.js';
import { REASON_V2 } from '../../../blockchain/src/box.js';
import * as reviewScenarioMod from '../../../blockchain/test/review-scenario.js';
import { reviewProbe, SNAP_AT, YOUNG_COPY } from '../lib/chain-review-probe.mjs';
import { launch } from './browser.mjs';

export const name = 'chain-money';
export const description = 'Review, the cut and planted proposals (blockchain, delivery 6 second half): the recorded review scenario on a short-day chain with no grant (free then paid proposals, reviews that keep, retire and change a number, juries of two, a refused review, cuts once, larger than a deposit and of a part asked back, planted judgements right, wrong and unanswered, plant 0 by a vote, a cancelled proposal) to the recorded head with the same balances, cuts and totals in Node, Chromium and Firefox; created - destroyed - cut = every balance after every block, each block\'s creation, destruction and cuts against a model from the block texts; a late node mid-review; a node with young changed refused';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BOX = path.join(ROOT, 'blockchain');
const PROBE = path.join(HERE, '..', 'lib', 'chain-review-probe.mjs');
const WORKER = path.join(HERE, '..', 'lib', 'chain-review-worker.mjs');
const RECORD = path.join(BOX, 'test', 'review-head.json');
const WORKER_MS = 60000;      // a browser worker's run of the scenario, its replay, the late node and the changed copy, at most
const MIN_CHECKS = 47;        // the scenario's own checks: it must not silently lose some
const BLOCKS = 46;            // blocks of the recorded scenario
const DAY = 2;                // the scenario's genesis: a day of 2 blocks
const PEOPLE = 10;            // p0..p9 (d0, d1 the delegated keys of the bench)
// blockchain/CONTRACT.md delivery 6: the first amounts (cut 20, plant 1 in 10, young 1,000 of the second half)
const CONTRACT_AMOUNTS = { ceiling: 1000, cut: 20, deposit: 100, judgements: 10, plant: 10, seat: 10, start: 100, vote: 10, waitDays: 7, young: 1000 };
// what the scenario must hold, from blockchain/test/review-scenario.js's inputs
const COVER = { kept: 1, retired: 3, changed: 2, stays: 1, reviewsOfTwo: 3, refused345: 1, plantedRight: 1, plantedWrong: 1, plantedUnanswered: 1, cancelled: 1, cancelRefused: [340, 341], judgedReview: 1, cutShort: 1, cutAskedBack: 1, reEnrolled: 1 };
const short = (x) => { const s = JSON.stringify(x); return s && s.length > 500 ? s.slice(0, 497) + '...' : s; };
const WRONG = { retired: ['approve', 'correct', 'keep'], kept: ['refuse', 'retire'], changed: ['refuse', 'retire'] };

/** Serves blockchain/src and blockchain/test read-only, the probe, the worker and an empty page, on a port the system picks. */
async function staticServer(youngDir) {
  const allowed = /^\/(src|test)\/[A-Za-z0-9._/-]+\.(js|mjs|json)$/;
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-money</title>');
    if (rel === '/chain-review-probe.mjs') return send('text/javascript', fs.readFileSync(PROBE));
    if (rel === '/chain-review-worker.mjs') return send('text/javascript', fs.readFileSync(WORKER));
    const ym = /^\/src-young\/([A-Za-z0-9_-]+\.js)$/.exec(rel);
    if (ym && youngDir) {
      const f = path.join(youngDir, ym[1]);
      if (!fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
      return send('text/javascript', fs.readFileSync(f));
    }
    const file = path.join(BOX, rel);
    if (!allowed.test(rel) || rel.includes('..') || !file.startsWith(BOX + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    send(rel.endsWith('.json') ? 'application/json' : 'text/javascript', fs.readFileSync(file));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { srv, base: `http://127.0.0.1:${srv.address().port}` };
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

export async function run(ctx) {
  const r = new Report();
  const log = ctx?.log || console.log;
  const t0 = performance.now();
  let node = null, record = null, model = null, youngDir = null;
  try {
    record = JSON.parse(fs.readFileSync(RECORD, 'utf8'));
    r.equal(`the recorded head of the review (blockchain/test/review-head.json) is of ${BLOCKS} blocks`, record.height, BLOCKS);
    const F = faberMod.FIRST;
    r.equal('the first amounts of blockchain/src/faber.js are the contract\'s (a cut 20, planting 1 in 10, young 1,000 among them)', { ...F }, CONTRACT_AMOUNTS);
    // a copy of blockchain/src with FIRST.young YOUNG_COPY
    youngDir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-verify-money-young-'));
    const src = path.join(BOX, 'src');
    for (const f of fs.readdirSync(src)) if (f.endsWith('.js')) fs.copyFileSync(path.join(src, f), path.join(youngDir, f));
    const was = 'young: ' + F.young + ' }', now = 'young: ' + YOUNG_COPY + ' }';
    const text = fs.readFileSync(path.join(youngDir, 'faber.js'), 'utf8'), changed = text.replace(was, now);
    r.ok(`the copy of blockchain/src has "${now}" (once) instead of "${was}" in faber.js`, changed !== text && text.split(was).length === 2);
    fs.writeFileSync(path.join(youngDir, 'faber.js'), changed);
    const YoungNode = (await import(pathToFileURL(path.join(youngDir, 'node.js')).href)).Node;
    r.equal('the changed copy\'s first young', (await import(pathToFileURL(path.join(youngDir, 'faber.js')).href)).FIRST.young, YOUNG_COPY);
    const x = await reviewProbe({ Node: ChainNode, MemoryStorage, canon: canonMod, crypto: cryptoMod, scenario: reviewScenarioMod, YoungNode });
    r.metric('nodeReview', { ms: x.ms, scenarioMs: x.scenarioMs, replayMs: x.replayMs, height: x.head.height, checks: x.checks });
    model = moneyModel(x);
    r.metric('moneyModel', { starts: model.starters.flat().length, orders: model.flat.length });
    reviewChecks(r, 'Node', x, null, record, model);
    log(`review: ${x.head.height} blocks, head ${x.head.hash.slice(0, 16)}, supply ${JSON.stringify(x.series.at(-1).supply)}`);
    delete x.blockTexts; delete x.who;
    node = x;
  } catch (e) {
    r.ok('Node: the review part ran to the end', false, String(e?.stack || e).split('\n').slice(0, 3).join(' | '));
  }
  const cleanup = () => { if (youngDir) fs.rmSync(youngDir, { recursive: true, force: true }); };

  if (ctx?.browser === false) { cleanup(); r.metric('engines', 'skipped (--no-browser)'); r.metric('seconds', Math.round((performance.now() - t0) / 1000)); return r.result(); }
  let pw;
  try { pw = await import('playwright-core'); } catch (e) { cleanup(); r.ok('playwright-core is installed', false, e.message); return r.result(); }
  const { srv, base } = await staticServer(youngDir);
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
        page.setDefaultTimeout(WORKER_MS + 10000);
        const errs = [];
        page.on('pageerror', (e) => errs.push(e.message));
        page.on('console', (m) => { if (m.type() === 'error') errs.push(`console: ${m.text()}`); });
        await page.goto(`${base}/page.html`);
        const t1 = performance.now();
        const w = await page.evaluate(pageWorker, { url: '/chain-review-worker.mjs', message: {}, ms: WORKER_MS });
        r.metric(`${engine}Review`, w.ok ? { ms: w.review.ms, scenarioMs: w.review.scenarioMs, replayMs: w.review.replayMs, totalMs: Math.round(performance.now() - t1) } : w.error);
        if (!w.ok) r.ok(`${engine} review worker ran to the end`, false, String(w.error).split('\n').slice(0, 3).join(' | '));
        else if (!node) r.ok(`${engine}: Node ran the review scenario to compare with`, false, 'Node did not');
        else reviewChecks(r, `${engine} worker`, w.review, node, record, model);
        r.equal(`${engine}: no page errors`, errs, []);
      } catch (e) {
        r.ok(`${engine} part ran to the end`, false, String(e?.message || e).split('\n')[0]);
      } finally { await browser.close().catch(() => {}); }
    }
  } finally { await new Promise((res) => srv.close(res)); cleanup(); }
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}

/**
 * What the block texts give (Node's run, which has the texts and the keys): every block's orders by role
 * with their program and reason; the keys whose starting amount each block must create (a key's first
 * order with no `for`, not a key delegated for votes).
 */
function moneyModel(x) {
  const roleOf = (p) => (p === undefined ? null : x.who[p] || (p === x.authorPub ? 'author' : 'other'));
  const seen = new Set(), delegated = new Set(), starters = [[]], flat = [];
  x.blockTexts.forEach((t, i) => {
    const b = chainMod.readBlock(t).block, st = [];
    b.orders.forEach((o, j) => {
      const s = roleOf(o.signer);
      flat.push({ h: i + 1, kind: o.kind, signer: s, program: o.program === undefined ? null : o.program, entry: o.entry === undefined ? null : o.entry, proposal: o.proposal === undefined ? null : o.proposal, reason: b.receipts[j].reason });
      if (o.for === undefined && !delegated.has(s) && !seen.has(s)) { seen.add(s); st.push(s); }
      if (o.kind === 'delegate' && b.receipts[j].reason === 0) delegated.add(roleOf(o.key));
    });
    starters.push(st);
  });
  return { starters, delegated: [...delegated], flat };
}

/** The checks of reviewProbe (lib/chain-review-probe.mjs), the same for every engine; node: Node's run, to agree with (null in Node); model: moneyModel of Node's blocks. */
function reviewChecks(r, E, x, node, record, model) {
  const S = x.series, K = x.roles, ix = (k) => K.indexOf(k), last = S.at(-1), P = last.props;
  const R = chainMod.CHAIN_REASON;
  r.equal(`${E}: the review scenario's own checks (at least ${MIN_CHECKS}) that fail`, { checks: x.checks >= MIN_CHECKS ? 'enough' : x.checks, failed: x.failed }, { checks: 'enough', failed: [] });
  r.equal(`${E}: the review scenario ends on the recorded head (review-head.json: height, hash, state digest, every block's hash and state)`, [x.head.height, x.head.hash, x.head.state, x.heads], [record.height, record.hash, record.state, record.heads]);
  r.ok(`${E}: its three nodes end on the same head, balances of every key, supply, amounts, records and cuts`, x.nodesAgree === true);
  r.equal(`${E}: the scenario's bench checked the invariant on its three nodes after each of the ${BLOCKS} blocks`, x.invariants, 3 * BLOCKS);
  r.equal(`${E}: the genesis: chain version 2, a day of ${DAY} blocks, the seed faber, no grants; the node's params have $FABER`,
    [x.genesis.chain, x.genesis.day, x.genesis.seeds.includes('faber'), x.genesis.grants, x.params.faber, x.params.day], [2, DAY, true, null, true, DAY]);
  r.equal(`${E}: a fresh node replays the ${BLOCKS} blocks, at each the author's hash and state digest, ending on the same balances, supply, records and cuts`, [x.replay, S.length], [{ refused: null, differs: null, end: true }, BLOCKS + 1]);
  r.equal(`${E}: a late node loaded from the snapshot of block ${SNAP_AT} (the jar's review decided retire, not yet in effect) and the blocks after reaches the same end`, x.late, { from: SNAP_AT, loadedAt: SNAP_AT, refused: null, same: true });

  // the invariant, on the fresh node's reads, after every block
  const sum = (s, k) => s.bal.reduce((a, b) => a + b[k], 0);
  const inv = S.filter((s) => { const f = sum(s, 'free'), l = sum(s, 'locked'), d = sum(s, 'deposit'), t = s.supply; return t.total !== t.created - t.destroyed - t.cut || f + l + d !== t.total || f !== t.free || l !== t.locked || d !== t.deposit; })
    .map((s) => ({ h: s.h, supply: s.supply, free: sum(s, 'free'), locked: sum(s, 'locked'), deposit: sum(s, 'deposit') }));
  r.equal(`${E}: after every block (0 to ${BLOCKS}) created - destroyed - cut is the sum of every key's free, locked and deposited $FABER (node.balance), and each kind's sum is the chain's total of it`, inv.slice(0, 3), []);
  r.equal(`${E}: at block 0 no $FABER exists (no grant) and the amounts are the first ones`, [S[0].supply, S[0].amounts], [{ created: 0, destroyed: 0, cut: 0, total: 0, free: 0, locked: 0, deposit: 0 }, { ...CONTRACT_AMOUNTS, version: 0 }]);
  const neg = [];
  S.forEach((s) => s.bal.forEach((b, i) => { for (const k of ['free', 'locked', 'deposit', 'depositLocked', 'withdrawing', 'cuts', 'lost']) if (!Number.isSafeInteger(b[k]) || b[k] < 0) neg.push([s.h, K[i], k, b[k]]); if (b.depositLocked > b.deposit || b.withdrawing > b.deposit) neg.push([s.h, K[i], 'deposit below its parts']); }));
  r.equal(`${E}: every amount of every key after every block a whole number, none below 0, a deposit never less than its locked part or what is asked back`, neg.slice(0, 3), []);

  // the marks (a vote's cut) that appear at each block, and those that change
  const marksAt = (s) => { const m = new Map(); s.props.forEach((p, n) => { if (p && p.jury) p.jury.forEach((seat, j) => { if (seat[4] !== null) m.set((n + 1) + '/' + j, { n: n + 1, j, key: seat[0], amount: seat[4] }); }); }); return m; };
  const marks = S.map(marksAt);
  const moved = [];
  for (let h = 1; h < S.length; h++) for (const [k, v] of marks[h - 1]) { const w = marks[h].get(k); if (!w || w.amount !== v.amount) moved.push([h, k]); }
  r.equal(`${E}: a vote is cut once: a cut mark, once made, never changes or goes`, moved.slice(0, 3), []);

  // the amounts in force, and young
  const isPlanted = (p) => p.planted !== null;
  const confirmed = (n, h) => { // the outcome a review confirmed for proposal n before block h
    let out = null;
    P.forEach((q) => { if (q && q.review && q.origin === n && q.applied !== null && q.applied < h && ['kept', 'changed', 'retired'].includes(q.state)) out = q.state === 'retired' ? 'refuse' : 'approve'; });
    return out;
  };

  // what each block creates, destroys and cuts
  const voted = (p) => p.jury.filter((s) => s[2] !== null).length;
  const flows = [], markBad = [], keyBad = [];
  for (let h = 1; h < S.length; h++) {
    const cur = S[h], prev = S[h - 1], A = cur.amounts;
    const ps = cur.props.map((p, i) => p && { ...p, n: i + 1 }).filter(Boolean);
    const concluded = ps.filter((p) => p.jury && !isPlanted(p) && p.decided === h && p.state !== 'cancelled' && p.size === 'thing');
    const plantedRight = ps.filter((p) => isPlanted(p) && p.decided === h && p.right === true);
    const refunds = ps.filter((p) => p.review && p.applied === h && ['retired', 'changed'].includes(p.state));
    const cancelled = ps.filter((p) => p.state === 'cancelled' && p.decided === h);
    const entered = ps.filter((p) => p.block === h && p.price !== null);
    // the wrong votes the model expects cut at h
    const expect = [];
    for (const q of ps.filter((p) => p.review && p.applied === h && WRONG[p.state])) {
      const J = cur.props[q.judges - 1];
      if (!J || !J.jury) { markBad.push([h, 'review ' + q.n + ' judges no record', q.judges]); continue; }
      J.jury.forEach((seat, j) => { if (seat[3] !== null && WRONG[q.state].includes(seat[3]) && !marks[h - 1].has(q.judges + '/' + j)) expect.push(q.judges + '/' + j); });
    }
    for (const q of ps.filter((p) => isPlanted(p) && p.decided === h && p.right === false)) expect.push(q.n + '/0');
    const fresh = [...marks[h].keys()].filter((k) => !marks[h - 1].has(k)).sort();
    if (stable(fresh) !== stable(expect.slice().sort())) markBad.push([h, 'marks', fresh, expect.sort()]);
    for (const k of fresh) {
      const m = marks[h].get(k), b = cur.bal[ix(m.key)];
      if (!(m.amount > 0 && m.amount <= A.cut) || (m.amount < A.cut && b.deposit !== 0)) markBad.push([h, 'amount', k, m.amount, A.cut, b.deposit]);
    }
    const cutNow = fresh.reduce((a, k) => a + marks[h].get(k).amount, 0);
    const want = {
      created: A.start * (model ? model.starters[h].length : 0) + concluded.reduce((a, p) => a + voted(p) * p.reward, 0) + plantedRight.reduce((a, p) => a + p.reward, 0) + refunds.reduce((a, p) => a + p.price, 0) + cancelled.reduce((a, p) => a + p.price, 0),
      destroyed: entered.reduce((a, p) => a + p.price, 0), cut: cutNow,
    };
    const got = { created: cur.supply.created - prev.supply.created, destroyed: cur.supply.destroyed - prev.supply.destroyed, cut: cur.supply.cut - prev.supply.cut };
    if (model && (got.created !== want.created || got.destroyed !== want.destroyed || got.cut !== want.cut)) flows.push({ h, got, want, starters: model.starters[h] });
    // each key: earnings, counted votes, its cuts
    K.forEach((k, i) => {
      const b = cur.bal[i], a = prev.bal[i];
      const seats = concluded.flatMap((p) => p.jury.filter((s) => s[0] === k && s[2] !== null).map(() => p.reward)).concat(plantedRight.filter((p) => p.jury[0][0] === k).map((p) => p.reward));
      const mine = fresh.map((f) => marks[h].get(f)).filter((m) => m.key === k);
      const wrongCounted = mine.filter((m) => !isPlanted(cur.props[m.n - 1])).length;
      if (b.earned - a.earned !== seats.reduce((s, y) => s + y, 0)) keyBad.push([h, k, 'earned', b.earned - a.earned, seats]);
      if (b.judged - a.judged !== seats.length - wrongCounted) keyBad.push([h, k, 'judged', b.judged - a.judged, seats.length, wrongCounted]);
      if (b.lost - a.lost !== mine.reduce((s, m) => s + m.amount, 0) || b.cuts - a.cuts !== mine.length) keyBad.push([h, k, 'lost', b.lost - a.lost, b.cuts - a.cuts, mine]);
      if (a.freed && !b.freed) keyBad.push([h, k, 'freed undone']);
      const w = b.deposit - b.withdrawing, weight = w < A.deposit ? 0 : Math.min(w, A.ceiling);
      if (b.weight !== weight) keyBad.push([h, k, 'weight', b.weight, weight]);
      if (cur.enrolled[i] && b.weight === 0) keyBad.push([h, k, 'enrolled at weight 0']);
    });
  }
  if (model) r.equal(`${E}: each block creates the starting amounts of the keys whose first order it holds, the reward of every vote counted in a judgement or review it concludes (none for a cancelled proposal), a planted judgement's reward when answered as its known outcome, the price back of a review that retires or changes its thing (at the block it takes effect) and of a cancelled proposal; destroys the price of every proposal and review entering it; cuts what the marks of that block say; nothing else`, flows.slice(0, 3), []);
  r.equal(`${E}: the marks of each block are exactly the wrong votes: of the judgement the concluded review judges (the first jury, or the last review that kept or changed the thing), the votes that went the other way on keep or retire and were not cut before, and every planted judgement answered the other way; each the amount cut in force, or less only when it emptied the deposit`, markBad.slice(0, 3), []);
  r.equal(`${E}: after every block, every key: its earnings grow by its rewarded votes, its counted votes by them less its wrong votes cut (a planted wrong vote never counted), its lost and cuts by its marks; a freed starting amount stays free; its weight is the deposit less what is asked back, 0 below the smallest deposit; never enrolled at weight 0`, keyBad.slice(0, 4), []);

  // the judgement each review judges
  const judgesBad = [];
  P.forEach((q, i) => {
    if (!q || !q.review) return;
    let want = q.origin;
    P.forEach((o, j) => { if (o && o.review && o.origin === q.origin && j < i && ['kept', 'changed'].includes(o.state) && o.applied !== null && o.applied <= q.block) want = j + 1; });
    if (q.judges !== want) judgesBad.push([i + 1, q.name, q.judges, want]);
    if (q.thingAuthor === null || q.jury.some((s) => s[0] === q.thingAuthor || s[0] === q.author)) judgesBad.push([i + 1, 'a juror is the thing\'s author or the asker']);
    if (q.applied !== null && q.applied !== q.decided + 1) judgesBad.push([i + 1, 'applied', q.applied, q.decided]);
  });
  r.equal(`${E}: every review judges the votes of the judgement that stands for its thing (the first jury, or the last review that kept or changed it) and takes effect at the block after its decision; no juror is the thing's author or the asker`, judgesBad, []);

  // prices: a seat's price for each seat drawn at entry (three for a vote of all, nothing at home), nothing while young
  const priced = [];
  P.forEach((p, i) => {
    if (!p || isPlanted(p)) return;
    const A = S[p.block].amounts, seats = p.jury ? p.jury.filter((s) => s[1] === p.block).length : 0;
    const full = p.size !== 'thing' ? 3 * A.seat : p.state === 'home only' ? 0 : seats * A.seat;
    const fb = S[p.block - 1].supply.free, fa = S[p.block].supply.free, young = fb < A.young && fa < A.young, old = fb >= A.young && fa >= A.young;
    const ok = young ? p.price === 0 : old ? p.price === full : p.price === 0 || p.price === full;
    if (!ok || S[p.block].props[i].price !== p.price) priced.push({ n: i + 1, name: p.name, review: p.review, free: [fb, fa], young: A.young, got: p.price, full });
  });
  r.equal(`${E}: every proposal's and review's price is a seat's price in force at its block for each seat drawn (three for a vote of all), nothing while the free $FABER in existence is under young before and after its block, one of the two when it crosses young inside the block; the record keeps what was paid`, priced, []);
  const paid = P.filter((p) => p && !isPlanted(p) && p.price > 0), freeY = P.filter((p) => p && !isPlanted(p) && p.price === 0 && p.state !== 'home only');
  const firstPaid = Math.min(...paid.map((p) => p.block));
  r.ok(`${E}: proposals free while the World is young, paid once the free $FABER in existence reaches young, and free again after falling back under it`, freeY.some((p) => p.block < firstPaid) && paid.length > 0 && freeY.some((p) => p.block >= firstPaid && S[p.block].supply.free < S[p.block].amounts.young), short([firstPaid, freeY.map((p) => [p.name, p.block])]));

  // planted judgements
  const plantBad = [];
  const plantOff = S.findIndex((s) => s.amounts.plant === 0);
  P.forEach((p, i) => {
    if (!p || !isPlanted(p)) return;
    const v = p.jury && p.jury.length === 1 ? p.jury[0] : null;
    if (!v) { plantBad.push([i + 1, 'not one seat']); return; }
    const drawnWith = P.some((q) => q && !isPlanted(q) && !q.review && q.block === p.block && q.jury && q.jury.some((s) => s[0] === v[0] && s[1] === p.block));
    if (!drawnWith) plantBad.push([i + 1, 'its validator not drawn for a proposal of its block', v]);
    if (v[0] === p.author) plantBad.push([i + 1, 'given to the copy\'s author']);
    if (p.outcome !== confirmed(p.planted, p.block)) plantBad.push([i + 1, 'outcome', p.outcome, confirmed(p.planted, p.block)]);
    if (p.ends !== p.block + DAY) plantBad.push([i + 1, 'ends', p.ends, p.block + DAY]);
    if (v[3] !== null && p.right !== ((v[3] === 'approve') === (p.outcome === 'approve'))) plantBad.push([i + 1, 'right', p.right, v[3], p.outcome]);
    if (v[3] === null && (p.state !== 'unanswered' || p.decided !== p.ends)) plantBad.push([i + 1, 'unanswered', p.state, p.decided]);
    if (plantOff > 0 && p.block >= plantOff) plantBad.push([i + 1, 'planted with plant 0']);
    if (S[p.block].amounts.plant === 0) plantBad.push([i + 1, 'plant 0 at its block']);
  });
  r.equal(`${E}: every planted judgement: one seat, a juror drawn for a proposal of its block (never the copy's author), a copy of a proposal a review confirmed with that outcome (approve if kept or changed, refuse if retired), ending a day after, right when its vote matches; none once plant is 0 (from block ${plantOff})`, plantBad, []);
  const planted = P.filter((p) => p && isPlanted(p));

  // retired things: refused 217 from the block they take effect, until their name is approved again
  const callBad = [], callSeen = { before: 0, after: 0 };
  if (model) {
    for (const q of P.filter((p) => p && p.review && p.state === 'retired')) {
      const again = P.find((o) => o && !o.review && !isPlanted(o) && o.name === q.name && o.block > q.applied && o.state === 'approved');
      const until = again ? again.decided : Infinity;
      for (const o of model.flat.filter((f) => f.kind === 'call' && f.program === 'thing.' + q.name)) {
        if (o.h >= q.applied && o.h <= until) { callSeen.after++; if (o.reason !== REASON_V2.retired) callBad.push([q.name, o.h, o.reason, 'after']); }
        if (o.h < q.applied) { callSeen.before++; if (o.reason === REASON_V2.retired) callBad.push([q.name, o.h, o.reason, 'before']); }
      }
    }
    r.ok(`${E}: a call of a thing a review retired is refused ${REASON_V2.retired} from the block after the decision (its deciding block still runs it), until its name is approved again`, callBad.length === 0 && callSeen.before >= 1 && callSeen.after >= 1, short([callSeen, callBad]));
  }
  const V = x.versions, numbersOf = (q) => Object.fromEntries((q.approved || []).map((n) => [n.name, n.value]));
  const verBad = [];
  for (const q of P.filter((p) => p && p.review && ['retired', 'changed'].includes(p.state))) {
    const v = (V[q.name] || [])[0];
    if (!v) { verBad.push([q.name, 'no version']); continue; }
    if (q.state === 'retired' && v.state !== 'retired') verBad.push([q.name, v.state]);
    if (q.state === 'changed') { const lastChange = P.filter((o) => o && o.review && o.name === q.name && o.state === 'changed').at(-1); if (lastChange === q && stable(v.numbers) !== stable(numbersOf(q))) verBad.push([q.name, v.numbers, numbersOf(q)]); }
  }
  const again = P.filter((p) => p && !p.review && !isPlanted(p) && P.some((q) => q && q.review && q.state === 'retired' && q.name === p.name && q.applied <= p.block) && p.state === 'approved');
  r.ok(`${E}: every thing a review retired has its version retired (its records kept), every changed thing carries the review's numbers; a retired name approved again for another author (${again.map((p) => p.name + ' by ' + p.author).join(', ')})`, verBad.length === 0 && again.length >= 1 && again.every((p) => (V[p.name] || []).some((v) => v.state === 'in force' && v.author === p.author && v.author !== 'p0')), short([verBad, V]));

  // what the scenario must have held for the checks above to mean something
  const reviews = P.filter((p) => p && p.review);
  const flat = model ? model.flat : [];
  const lostShort = S.some((s, h) => h > 0 && [...marks[h].keys()].some((k) => !marks[h - 1].has(k) && marks[h].get(k).amount < s.amounts.cut));
  const askedBack = S.some((s, h) => h > 0 && [...marks[h].keys()].some((k) => { if (marks[h - 1].has(k)) return false; const i = ix(marks[h].get(k).key); return S[h - 1].bal[i].withdrawing > 0 && s.bal[i].withdrawing < S[h - 1].bal[i].withdrawing; }));
  let reEnrolled = 0;
  for (let h = 1; h < S.length; h++) K.forEach((k, i) => { if (!S[h - 1].enrolled[i] && S[h].enrolled[i] && S.slice(0, h).some((s) => s.bal[i].cuts > 0) && !flat.some((o) => o.h === h && o.signer === k && o.kind === 'enrol')) reEnrolled++; });
  const cover = {
    kept: reviews.filter((p) => p.state === 'kept').length, retired: reviews.filter((p) => p.state === 'retired').length, changed: reviews.filter((p) => p.state === 'changed').length, stays: reviews.filter((p) => p.state === 'stays').length,
    reviewsOfTwo: reviews.filter((p) => p.jury.filter((s) => s[1] === p.block).length === 2).length,
    refused345: model ? flat.filter((o) => o.kind === 'review' && o.reason === R.tooFewToReview).length : COVER.refused345,
    plantedRight: planted.filter((p) => p.right === true).length, plantedWrong: planted.filter((p) => p.right === false).length, plantedUnanswered: planted.filter((p) => p.state === 'unanswered').length,
    cancelled: P.filter((p) => p && p.state === 'cancelled').length,
    cancelRefused: model ? [...new Set(flat.filter((o) => o.kind === 'cancel' && o.reason !== 0).map((o) => o.reason))].sort() : COVER.cancelRefused,
    judgedReview: reviews.filter((p) => P[p.judges - 1] && P[p.judges - 1].review).length,
    cutShort: lostShort ? 1 : 0, cutAskedBack: askedBack ? 1 : 0, reEnrolled: model ? Math.min(reEnrolled, 1) : COVER.reEnrolled,
  };
  r.equal(`${E}: the scenario holds a review that keeps, three that retire, two that change a number, one that leaves its thing as it stays, three juries of two, a review refused ${R.tooFewToReview}, planted judgements answered right, wrong and left, a cancelled proposal and cancels refused ${R.notAsker} and ${R.tooSoon}, a review judging a review's votes, a cut larger than a deposit, a cut of a part asked back, and a key the cut took off the list enrolled again by a deposit`, cover, COVER);
  r.ok(`${E}: plant was 1 while confirmed proposals existed, then 0 by a vote of all: planted judgements before, none after`, plantOff > 0 && planted.length >= 3 && planted.every((p) => p.block < plantOff) && S.slice(1, plantOff).some((s) => s.amounts.plant === 1), short([plantOff, planted.map((p) => p.block)]));
  const sup = last.supply;
  r.ok(`${E}: the total of $FABER is what the chain created minus what it destroyed and cut (${sup.created} - ${sup.destroyed} - ${sup.cut} = ${sup.total}); cuts happened`, sup.total === sup.created - sup.destroyed - sup.cut && sup.cut > 0 && sup.destroyed > 0, short(sup));
  const partBad = x.cuts.map((c, i) => [K[i], c && c.count, c && c.amount, last.bal[i].cuts, last.bal[i].lost]).filter(([, n, a, bc, bl]) => n !== bc || a !== bl);
  r.equal(`${E}: the node's participation of every participant gives its cuts (count and amount) as its balance does`, partBad, []);

  // a node with young changed
  let youngFirst = null;
  for (let h = 1; h < S.length && youngFirst === null; h++) if (S[h].amounts.version === 0 && S[h - 1].supply.free >= YOUNG_COPY && S[h].props.some((p) => p && p.block === h && !isPlanted(p) && p.state !== 'home only')) youngFirst = h;
  const c = x.changed || {};
  r.ok(`${E}: under the first amounts a proposal enters with the free $FABER in existence at or above ${YOUNG_COPY} (block ${youngFirst})`, youngFirst !== null);
  r.equal(`${E}: a node with FIRST.young ${YOUNG_COPY} takes the blocks before ${youngFirst} and refuses that block on its receipt`, c.young && [c.young.refused && c.young.refused.height, c.young.refused && c.young.refused.why, c.young.headHeight], [youngFirst, 'receipt', youngFirst === null ? null : youngFirst - 1]);

  if (node) {
    const pick = (y) => JSON.stringify([y.head, y.heads, y.params, y.genesis, y.series, y.cuts, y.replay, y.late, y.changed, y.versions, y.texts]);
    r.equal(`${E}: block texts, every key's balance and cuts after every block, the supply, the amounts, prices, rewards, juries, votes and their cut marks, versions, field by field, as in Node`, pick(x), pick(node));
  }
}
