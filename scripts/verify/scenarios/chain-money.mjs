// (chain-money) Review, the cut for a wrong vote and planted proposals (delivery "chain-review",
// blockchain/CONTRACT.md delivery 6, second half: "Review", "$FABER"), and improving what exists (delivery
// "chain-upgrades", "A new version"); no game code. The $FABER of the first half stays in chain-box (part 9),
// which runs it beside its other workers.
// Part 1, review:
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
//     (at the block it takes effect), of a review nobody decided (when it ends) and of a cancelled proposal;
//     it destroys the price of every proposal and review entering it; it cuts exactly the wrong votes: those
//     of the judgement that stands for the thing (the first jury, or the last review that kept or changed it)
//     that went the other way on keep or retire, each once, and a planted judgement answered the other way;
//   - what the World has earned (delivery chain-upgrades, 0a) is created - destroyed - cut - the starting
//     amounts created, after every block; a proposal or review costs nothing when it enters while that is
//     under `young`: earnedModel works it out order by order inside each block (the rewards of a judgement at
//     the vote that concludes it, the effects of reviews at the block's start, each price at its order);
//   - a cut takes the amount `cut` or what is there, from the deposit (a part asked back too); a key's lost
//     and cuts grow by its marks; a wrong vote no longer counts towards freeing the starting amount; a key
//     enrolled always has a weight above 0, and a deposit enrols a key the cut took off the list again;
//   - a planted judgement is a copy of a proposal a review confirmed (approve if kept or changed, refuse if
//     retired) given to one juror drawn in its block (never the copy's author), ends a day after, and none
//     is made once `plant` is 0;
//   - a thing retired by a review is refused 217 from the block after its decision and its name approved
//     again for another author; changed numbers are the thing's from then on.
//   A late node from a snapshot between a review's decision and its effect reaches the same end; a node
//   built with FIRST.young 40 refuses the first block whose proposal young decides.
// Part 2, improving what exists (chain-upgrades): the recorded scenario of blockchain/test/upgrade-scenario.js
//   (three nodes, the seeds faber and board, a day of 2 blocks; lib/chain-upgrade-probe.mjs, the same code in
//   Node and in a worker of each browser, lib/chain-upgrade-worker.mjs) ends on upgrade-head.json's head; a fresh
//   node replays every block and what it reads after each (supply with earned, balances, records with change,
//   replaces and the fuel of each version on each case, every version of each program with its author, the
//   inventors) agrees with what the block texts and the contract give: same-behaviour and view-only proposals
//   refused at once with their reasons at the proposer's cost only (the order's fuel within its bounds, no
//   record, nothing destroyed), the accepted ones checked (cheaper over their cases, each case within the fuel
//   bound), a thing's to a drawn jury, a rule's same behaviour to the vote of all, every view to a drawn jury,
//   put in force replacing the version they were checked against (a thing's numbers kept), callers by name
//   following it and a pinned caller refused 217; the inventor the first version's author, never changed; the
//   deciders' view of both kinds; a review nobody decided ended three days after with the price back and no
//   cut; earned as in part 1. A late node from the snapshot of block 5 (a same-behaviour version checked, not
//   decided); a node whose price measures the free $FABER in existence (the rule before) refuses the block where
//   a deposit from free comes before a paid proposal; a node with UPGRADE.caseFuel one more refuses the first
//   block whose same-behaviour proposal runs its cases. Every field equal to Node's in each browser. No speed
//   is checked here.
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
import { UPGRADE, REVIEW } from '../../../blockchain/src/limits.js';
import * as reviewScenarioMod from '../../../blockchain/test/review-scenario.js';
import * as upgradeScenarioMod from '../../../blockchain/test/upgrade-scenario.js';
import { reviewProbe, SNAP_AT, YOUNG_COPY } from '../lib/chain-review-probe.mjs';
import { upgradeProbe, SNAP_AT as U_SNAP_AT, BOUND, OLD_RULE } from '../lib/chain-upgrade-probe.mjs';
import { launch } from '../lib/chain-chromium.mjs';

export const name = 'chain-money';
export const description = 'Review, the cut and planted proposals (blockchain, delivery 6 second half), and improving what exists (chain-upgrades): the recorded review scenario on a short-day chain with no grant (free then paid proposals, reviews that keep, retire and change a number, juries of two, a refused review, cuts once, larger than a deposit and of a part asked back, planted judgements right, wrong and unanswered, plant 0 by a vote, a cancelled proposal) to the recorded head with the same balances, cuts and totals in Node and Chromium (Chromium-family only since chain-era-v4); created - destroyed - cut = every balance after every block, each block\'s creation, destruction and cuts against a model from the block texts; what the World has earned; a late node mid-review; a node with young changed refused; the recorded upgrade scenario (same-behaviour versions checked on their cases, refused at once for a differing result, key, ending, not cheaper, bounds, reach, a case outside; view-only changes of a thing, a rule and a seed judged by a jury, false ones refused; a review nobody decides) to its head with the same versions, fuel per case and balances in every engine; nodes with the old young rule and a bound changed refused';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BOX = path.join(ROOT, 'blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-review-probe.mjs', 'chain-review-worker.mjs', 'chain-upgrade-probe.mjs', 'chain-upgrade-worker.mjs'];
const RECORD = path.join(BOX, 'test', 'review-head.json');
const U_RECORD = path.join(BOX, 'test', 'upgrade-head.json');
const WORKER_MS = 60000;      // a browser worker's run of a scenario, its replay, the late node and the changed copies, at most
const MIN_CHECKS = 47;        // the review scenario's own checks: it must not silently lose some
const U_MIN_CHECKS = 43;      // the upgrade scenario's own checks
const BLOCKS = 46;            // blocks of the recorded review scenario
const U_BLOCKS = 14;          // blocks of the recorded upgrade scenario
const DAY = 2;                // both scenarios' genesis: a day of 2 blocks
// blockchain/CONTRACT.md delivery 6: the first amounts (cut 20, plant 1 in 10, young 1,000 of the second half)
const CONTRACT_AMOUNTS = { ceiling: 1000, cut: 20, deposit: 100, judgements: 10, plant: 10, seat: 10, start: 100, vote: 10, waitDays: 7, young: 1000 };
const ZERO_SUPPLY = { created: 0, destroyed: 0, cut: 0, total: 0, free: 0, locked: 0, deposit: 0, earned: 0 };
// what the review scenario must hold, from blockchain/test/review-scenario.js's inputs
const COVER = { kept: 1, retired: 3, changed: 2, stays: 1, reviewsOfTwo: 3, refused345: 1, plantedRight: 1, plantedWrong: 1, plantedUnanswered: 1, cancelled: 1, cancelRefused: [340, 341], judgedReview: 1, cutShort: 1, cutAskedBack: 1, reEnrolled: 1 };
// what the upgrade scenario must hold, from blockchain/test/upgrade-scenario.js's inputs: the reasons of the
// proposals refused at once (blockchain/src/chain.js CHAIN_REASON 348 to 357), sorted
const U_REFUSED = { same: [348, 349, 350, 351, 352, 353, 357, 357], view: [353, 354, 355, 355] };
// the versions of each program at the end, [state, author], from the contract's rules applied to the scenario
const U_END = {
  'thing.counter': [['retired', 'p0'], ['retired', 'p1'], ['in force', 'p4']],
  'chain.sky': [['retired', 'p0'], ['retired', 'p2'], ['in force', 'p3']],
  'chain.board': [['replaced', 'chain'], ['in force', 'p5']],
  'thing.pot': [['in force', 'p0']],
};
const short = (x) => { const s = JSON.stringify(x); return s && s.length > 500 ? s.slice(0, 497) + '...' : s; };
const WRONG = { retired: ['approve', 'correct', 'keep'], kept: ['refuse', 'retire'], changed: ['refuse', 'retire'] };
const isPlanted = (p) => p.planted !== null;
/** A record of a program of the chain's (a rule or a seed): its owner "chain", or a rule's vote of all. */
const ofChain = (p) => p.owner === 'chain' || p.size === 'rule';

/** Serves blockchain/src and blockchain/test read-only, the probes, the workers, the changed copies and an empty page, on a port the system picks. */
async function staticServer(copies) {
  const allowed = /^\/(src|test)\/[A-Za-z0-9._/-]+\.(js|mjs|json)$/;
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-money</title>');
    if (SERVED.includes(rel.slice(1))) return send('text/javascript', fs.readFileSync(path.join(LIB, rel.slice(1))));
    const cm = /^\/src-(young|old|bound)\/([A-Za-z0-9_-]+\.js)$/.exec(rel);
    if (cm && copies[cm[1]]) {
      const f = path.join(copies[cm[1]], cm[2]);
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

/** A copy of blockchain/src in the OS temp dir with `was` replaced once by `now` in `file`: {dir, once}. */
function copySrc(prefix, file, was, now) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const src = path.join(BOX, 'src');
  for (const f of fs.readdirSync(src)) if (f.endsWith('.js')) fs.copyFileSync(path.join(src, f), path.join(dir, f));
  const text = fs.readFileSync(path.join(dir, file), 'utf8'), changed = text.replace(was, now);
  fs.writeFileSync(path.join(dir, file), changed);
  return { dir, once: changed !== text && text.split(was).length === 2 };
}

export async function run(ctx) {
  const r = new Report();
  const log = ctx?.log || console.log;
  const t0 = performance.now();
  let node = null, record = null, model = null, unode = null, urecord = null;
  const copies = {};
  try {
    record = JSON.parse(fs.readFileSync(RECORD, 'utf8'));
    r.equal(`the recorded head of the review (blockchain/test/review-head.json) is of ${BLOCKS} blocks`, record.height, BLOCKS);
    const F = faberMod.FIRST;
    r.equal('the first amounts of blockchain/src/faber.js are the contract\'s (a cut 20, planting 1 in 10, young 1,000 among them)', { ...F }, CONTRACT_AMOUNTS);
    // a copy of blockchain/src with FIRST.young YOUNG_COPY
    const was = 'young: ' + F.young + ' }', now = 'young: ' + YOUNG_COPY + ' }';
    const y = copySrc('erafaber-verify-money-young-', 'faber.js', was, now);
    copies.young = y.dir;
    r.ok(`the copy of blockchain/src has "${now}" (once) instead of "${was}" in faber.js`, y.once);
    const YoungNode = (await import(pathToFileURL(path.join(y.dir, 'node.js')).href)).Node;
    r.equal('the changed copy\'s first young', (await import(pathToFileURL(path.join(y.dir, 'faber.js')).href)).FIRST.young, YOUNG_COPY);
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
  try {
    urecord = JSON.parse(fs.readFileSync(U_RECORD, 'utf8'));
    r.equal(`the recorded head of the upgrades (blockchain/test/upgrade-head.json) is of ${U_BLOCKS} blocks`, urecord.height, U_BLOCKS);
    const o = copySrc('erafaber-verify-money-old-', OLD_RULE.file, OLD_RULE.was, OLD_RULE.now);
    copies.old = o.dir;
    r.ok(`the copy of blockchain/src whose price measures the free $FABER in existence (the rule before chain-upgrades) changes ${OLD_RULE.file} once`, o.once);
    const b = copySrc('erafaber-verify-money-bound-', BOUND.file, BOUND.was, BOUND.now);
    copies.bound = b.dir;
    r.ok(`the copy of blockchain/src has "${BOUND.now}" (once) instead of "${BOUND.was}" in ${BOUND.file}`, b.once);
    const OldNode = (await import(pathToFileURL(path.join(o.dir, 'node.js')).href)).Node, BoundNode = (await import(pathToFileURL(path.join(b.dir, 'node.js')).href)).Node;
    r.equal('the bound copy\'s UPGRADE.caseFuel', (await import(pathToFileURL(path.join(b.dir, 'limits.js')).href)).UPGRADE.caseFuel, UPGRADE.caseFuel + 1);
    const x = await upgradeProbe({ Node: ChainNode, MemoryStorage, canon: canonMod, crypto: cryptoMod, chain: chainMod, scenario: upgradeScenarioMod, OldNode, BoundNode });
    r.metric('nodeUpgrade', { ms: x.ms, scenarioMs: x.scenarioMs, replayMs: x.replayMs, height: x.head.height, checks: x.checks });
    upgradeChecks(r, 'Node', x, null, urecord);
    log(`upgrades: ${x.head.height} blocks, head ${x.head.hash.slice(0, 16)}, supply ${JSON.stringify(x.series.at(-1).supply)}`);
    unode = x;
  } catch (e) {
    r.ok('Node: the upgrade part ran to the end', false, String(e?.stack || e).split('\n').slice(0, 3).join(' | '));
  }
  const cleanup = () => { for (const d of Object.values(copies)) fs.rmSync(d, { recursive: true, force: true }); };

  if (ctx?.browser === false) { cleanup(); r.metric('engines', 'skipped (--no-browser)'); r.metric('seconds', Math.round((performance.now() - t0) / 1000)); return r.result(); }
  let pw;
  try { pw = await import('playwright-core'); } catch (e) { cleanup(); r.ok('playwright-core is installed', false, e.message); return r.result(); }
  const { srv, base } = await staticServer(copies);
  const engines = {};
  r.metric('engines', engines);
  try {
    // the chain's engines: Chromium-family only since delivery chain-era-v4 (blockchain/CONTRACT.md, "The World in
    // regions": Firefox is not a node of the World), so the workers run in Chromium, never Firefox
    for (const engine of ['chromium']) {
      if (!engineOn(engine)) { engines[engine] = 'not run (--engine)'; continue; }
      let browser;
      try { browser = (await launch(pw[engine])).browser; } catch (e) {
        r.ok(`a cached ${engine} starts`, false, String(e.message).split('\n')[0]);
        continue;
      }
      engines[engine] = `${engine} ${browser.version()}`;
      log(engines[engine]);
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(2 * WORKER_MS + 10000);
        const errs = [];
        page.on('pageerror', (e) => errs.push(e.message));
        page.on('console', (m) => { if (m.type() === 'error') errs.push(`console: ${m.text()}`); });
        await page.goto(`${base}/page.html`);
        // both workers at once: each runs its scenario in a thread of its own
        const t1 = performance.now();
        const [w, u] = await Promise.all([
          page.evaluate(pageWorker, { url: '/chain-review-worker.mjs', message: {}, ms: WORKER_MS }),
          page.evaluate(pageWorker, { url: '/chain-upgrade-worker.mjs', message: {}, ms: WORKER_MS }),
        ]);
        const totalMs = Math.round(performance.now() - t1);
        r.metric(`${engine}Review`, w.ok ? { ms: w.review.ms, scenarioMs: w.review.scenarioMs, replayMs: w.review.replayMs, totalMs } : w.error);
        if (!w.ok) r.ok(`${engine} review worker ran to the end`, false, String(w.error).split('\n').slice(0, 3).join(' | '));
        else if (!node) r.ok(`${engine}: Node ran the review scenario to compare with`, false, 'Node did not');
        else reviewChecks(r, `${engine} worker`, w.review, node, record, model);
        r.metric(`${engine}Upgrade`, u.ok ? { ms: u.upgrade.ms, scenarioMs: u.upgrade.scenarioMs, replayMs: u.upgrade.replayMs, totalMs } : u.error);
        if (!u.ok) r.ok(`${engine} upgrade worker ran to the end`, false, String(u.error).split('\n').slice(0, 3).join(' | '));
        else if (!unode) r.ok(`${engine}: Node ran the upgrade scenario to compare with`, false, 'Node did not');
        else upgradeChecks(r, `${engine} worker`, u.upgrade, unode, urecord);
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
 * with their index, program, proposal and reason; the keys whose starting amount each block must create (a
 * key's first order with no `for`, not a key delegated for votes).
 */
function moneyModel(x) {
  const roleOf = (p) => (p === undefined ? null : x.who[p] || (p === x.authorPub ? 'author' : 'other'));
  const seen = new Set(), delegated = new Set(), starters = [[]], flat = [];
  x.blockTexts.forEach((t, i) => {
    const b = chainMod.readBlock(t).block, st = [];
    b.orders.forEach((o, j) => {
      const s = roleOf(o.signer);
      flat.push({ h: i + 1, i: j, kind: o.kind, signer: s, program: o.program === undefined ? null : o.program, entry: o.entry === undefined ? null : o.entry, proposal: o.proposal === undefined ? null : o.proposal, from: o.from === undefined ? null : o.from, reason: b.receipts[j].reason });
      if (o.for === undefined && !delegated.has(s) && !seen.has(s)) { seen.add(s); st.push(s); }
      if (o.kind === 'delegate' && b.receipts[j].reason === 0) delegated.add(roleOf(o.key));
    });
    starters.push(st);
  });
  return { starters, delegated: [...delegated], flat };
}

/** The cut marks (a vote's cut) of a series entry: 'n/j' -> {n, j, key, amount}. */
const marksAt = (s) => { const m = new Map(); s.props.forEach((p, n) => { if (p && p.jury) p.jury.forEach((seat, j) => { if (seat[4] !== null) m.set((n + 1) + '/' + j, { n: n + 1, j, key: seat[0], amount: seat[4] }); }); }); return m; };

/**
 * What the World has earned (blockchain/CONTRACT.md, delivery chain-upgrades, 0a) at the entry of every proposal
 * and review, worked out from the records and the orders of each block, in order: from the earned after the block
 * before; at the block's start (index -1) the price back of every review taking effect that retires or changes its
 * thing, or that ends with nobody deciding it, the cuts of the reviews taking effect, the rewards of judgements
 * decided by time; at the order that concludes a judgement (its last accepted vote of the block) the reward of
 * every vote counted, a planted judgement's reward or cut; at a cancel the price back; at each proposal's or
 * review's order its price (the records entering the block, by number, are the accepted propose and review orders,
 * in order). S: the series (props as the probes show them, with `ended` or not), flat: the orders {h, i, kind,
 * proposal, reason}, starters: the keys whose starting amount each block creates (they move nothing earned).
 * -> {entries: [{n, h, i, before, price, full, young}], bad: [why...]}
 */
function earnedModel(S, flat, marks) {
  const entries = [], bad = [];
  for (let h = 1; h < S.length; h++) {
    const cur = S[h], prev = S[h - 1], ev = [];
    const ps = cur.props.map((p, i) => p && { ...p, n: i + 1 }).filter(Boolean);
    const orders = flat.filter((o) => o.h === h);
    const lastVote = (n) => { const v = orders.filter((o) => o.kind === 'vote' && o.proposal === n && o.reason === 0); return v.length ? v[v.length - 1].i : -1; };
    const fresh = [...marks[h].keys()].filter((k) => !marks[h - 1].has(k)).map((k) => marks[h].get(k));
    for (const q of ps) {
      if (q.review && q.applied === h && ['retired', 'changed'].includes(q.state)) ev.push([-1, q.price, 'refund ' + q.n]);
      if (q.state === 'ended' && q.ended === h) ev.push([-1, q.price, 'ended ' + q.n]);
      if (q.state === 'cancelled' && q.decided === h) { const c = orders.find((o) => o.kind === 'cancel' && o.proposal === q.n && o.reason === 0); ev.push([c ? c.i : -1, q.price, 'cancel ' + q.n]); }
      const voted = q.jury ? q.jury.filter((s) => s[2] !== null).length : 0;
      if (q.jury && !isPlanted(q) && q.decided === h && !['cancelled', 'ended'].includes(q.state) && q.size === 'thing') ev.push([lastVote(q.n), voted * q.reward, 'rewards ' + q.n]);
      if (isPlanted(q) && q.decided === h && q.right === true) ev.push([lastVote(q.n), q.reward, 'planted ' + q.n]);
    }
    for (const m of fresh) { const q = cur.props[m.n - 1]; ev.push([q && isPlanted(q) ? lastVote(m.n) : -1, -m.amount, 'cut ' + m.n + '/' + m.j]); }
    const entering = ps.filter((p) => p.block === h && !isPlanted(p)).sort((a, b) => a.n - b.n);
    const accepted = orders.filter((o) => (o.kind === 'propose' || o.kind === 'review') && o.reason === 0);
    if (entering.length !== accepted.length) bad.push([h, 'records entering', entering.map((p) => p.n), 'accepted orders', accepted.map((o) => o.i)]);
    entering.forEach((p, k) => {
      const o = accepted[k];
      if (!o) return;
      if (p.price !== null) ev.push([o.i, -p.price, 'price ' + p.n]);
      const before = prev.supply.earned + ev.filter((e) => e[0] < o.i).reduce((a, e) => a + e[1], 0);
      const A = cur.amounts, seats = p.jury ? p.jury.filter((s) => s[1] === p.block).length : 0;
      const full = p.size !== 'thing' ? 3 * A.seat : p.state === 'home only' ? 0 : seats * A.seat;
      entries.push({ n: p.n, h, i: o.i, name: p.name, change: p.change === undefined ? null : p.change, review: p.review, before, price: p.price, full, young: A.young, size: p.size });
    });
    const sum = ev.reduce((a, e) => a + e[1], 0);
    if (prev.supply.earned + sum !== cur.supply.earned) bad.push([h, 'earned', prev.supply.earned, '+', sum, '=', prev.supply.earned + sum, 'got', cur.supply.earned, ev]);
  }
  return { entries, bad };
}

/** After every block: earned = created - destroyed - cut - the starting amounts created (the amount in force at each key's first order). */
function earnedFormula(S, starters) {
  const bad = [];
  let starts = 0;
  for (let h = 0; h < S.length; h++) {
    if (h > 0) starts += S[h].amounts.start * starters[h].length;
    const t = S[h].supply;
    if (t.earned !== t.created - t.destroyed - t.cut - starts) bad.push({ h, supply: t, starts });
  }
  return bad;
}

/** Every proposal's price from earnedModel: nothing when what the World has earned at its entry is under young, else the full price. */
const priceBad = (entries) => entries.filter((e) => e.price !== (e.before < e.young ? 0 : e.full));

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
  r.equal(`${E}: at block 0 no $FABER exists (no grant), nothing is earned, and the amounts are the first ones`, [S[0].supply, S[0].amounts], [ZERO_SUPPLY, { ...CONTRACT_AMOUNTS, version: 0 }]);
  if (model) r.equal(`${E}: after every block what the World has earned (node.supply().earned) is created - destroyed - cut - the starting amounts created (delivery chain-upgrades, 0a)`, earnedFormula(S, model.starters).slice(0, 3), []);
  const neg = [];
  S.forEach((s) => s.bal.forEach((b, i) => { for (const k of ['free', 'locked', 'deposit', 'depositLocked', 'withdrawing', 'cuts', 'lost']) if (!Number.isSafeInteger(b[k]) || b[k] < 0) neg.push([s.h, K[i], k, b[k]]); if (b.depositLocked > b.deposit || b.withdrawing > b.deposit) neg.push([s.h, K[i], 'deposit below its parts']); }));
  r.equal(`${E}: every amount of every key after every block a whole number, none below 0, a deposit never less than its locked part or what is asked back`, neg.slice(0, 3), []);

  // the marks (a vote's cut) that appear at each block, and those that change
  const marks = S.map(marksAt);
  const moved = [];
  for (let h = 1; h < S.length; h++) for (const [k, v] of marks[h - 1]) { const w = marks[h].get(k); if (!w || w.amount !== v.amount) moved.push([h, k]); }
  r.equal(`${E}: a vote is cut once: a cut mark, once made, never changes or goes`, moved.slice(0, 3), []);

  // the amounts in force, and young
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
    const ended = ps.filter((p) => p.state === 'ended' && p.ended === h);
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
      created: A.start * (model ? model.starters[h].length : 0) + concluded.reduce((a, p) => a + voted(p) * p.reward, 0) + plantedRight.reduce((a, p) => a + p.reward, 0) + refunds.reduce((a, p) => a + p.price, 0) + cancelled.reduce((a, p) => a + p.price, 0) + ended.reduce((a, p) => a + p.price, 0),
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
  if (model) r.equal(`${E}: each block creates the starting amounts of the keys whose first order it holds, the reward of every vote counted in a judgement or review it concludes (none for a cancelled proposal), a planted judgement's reward when answered as its known outcome, the price back of a review that retires or changes its thing (at the block it takes effect), of a review nobody decided and of a cancelled proposal; destroys the price of every proposal and review entering it; cuts what the marks of that block say; nothing else`, flows.slice(0, 3), []);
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

  // prices: a seat's price for each seat drawn at entry (three for a vote of all, nothing at home), nothing while what the World has earned is under young
  if (model) {
    const em = earnedModel(S, model.flat, marks);
    r.equal(`${E}: what the World has earned, worked out order by order inside each block from the records (the price back of reviews at the block's start, the rewards at the vote that concludes a judgement, each price at its order), ends each block on node.supply().earned`, em.bad.slice(0, 2), []);
    r.equal(`${E}: every proposal's and review's price is a seat's price in force at its block for each seat drawn (three for a vote of all), nothing when what the World has earned at its entry is under young (a deposit, a withdrawal or a transfer moves nothing of it); the record keeps what was paid`, priceBad(em.entries).slice(0, 3), []);
    const paid = em.entries.filter((e) => e.price > 0), firstPaid = Math.min(...paid.map((e) => e.h));
    r.ok(`${E}: proposals free while the World is young (earned under young), paid once what the World has earned reaches young`, em.entries.some((e) => e.price === 0 && e.full > 0 && e.h < firstPaid) && paid.length > 0, short([firstPaid, em.entries.map((e) => [e.n, e.h, e.before, e.price])]));
    // a node with young changed: the first block, under the first amounts, where a proposal enters with what the World has earned at or above YOUNG_COPY
    const yf = em.entries.find((e) => S[e.h].amounts.version === 0 && e.full > 0 && e.before >= YOUNG_COPY);
    const youngFirst = yf ? yf.h : null;
    const c = x.changed || {};
    r.ok(`${E}: under the first amounts a proposal enters with what the World has earned at or above ${YOUNG_COPY} (block ${youngFirst})`, youngFirst !== null);
    r.equal(`${E}: a node with FIRST.young ${YOUNG_COPY} takes the blocks before ${youngFirst} and refuses that block on its receipt`, c.young && [c.young.refused && c.young.refused.height, c.young.refused && c.young.refused.why, c.young.headHeight], [youngFirst, 'receipt', youngFirst === null ? null : youngFirst - 1]);
  }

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

  if (node) {
    const pick = (y) => JSON.stringify([y.head, y.heads, y.params, y.genesis, y.series, y.cuts, y.replay, y.late, y.changed, y.versions, y.texts]);
    r.equal(`${E}: block texts, every key's balance and cuts after every block, the supply, the amounts, prices, rewards, juries, votes and their cut marks, versions, field by field, as in Node`, pick(x), pick(node));
  }
}

/** The checks of upgradeProbe (lib/chain-upgrade-probe.mjs), the same for every engine; node: Node's run, to agree with (null in Node). */
function upgradeChecks(r, E, x, node, record) {
  const S = x.series, K = x.roles, last = S.at(-1), P = last.props, F = x.flat;
  const R = chainMod.CHAIN_REASON, A0 = S[0].amounts;
  r.equal(`${E}: the upgrade scenario's own checks (at least ${U_MIN_CHECKS}) that fail`, { checks: x.checks >= U_MIN_CHECKS ? 'enough' : x.checks, failed: x.failed }, { checks: 'enough', failed: [] });
  r.equal(`${E}: the upgrade scenario ends on the recorded head (upgrade-head.json: height, hash, state digest, every block's hash and state)`, [x.head.height, x.head.hash, x.head.state, x.heads], [record.height, record.hash, record.state, record.heads]);
  r.ok(`${E}: its three nodes end on the same head, balances, supply, records, versions and inventors`, x.nodesAgree === true);
  r.equal(`${E}: the scenario's bench checked the invariant on its three nodes after each of the ${U_BLOCKS} blocks`, x.invariants, 3 * U_BLOCKS);
  r.equal(`${E}: the genesis: chain version 2, a day of ${DAY} blocks, the seeds faber and board, no grants; the node's params have $FABER`,
    [x.genesis.chain, x.genesis.day, x.genesis.seeds, x.genesis.grants, x.params.faber, x.params.day], [2, DAY, ['faber', 'board'], null, true, DAY]);
  r.equal(`${E}: a fresh node replays the ${U_BLOCKS} blocks, at each the author's hash and state digest, ending on the same balances, supply, records, versions and inventors`, [x.replay, S.length], [{ refused: null, differs: null, end: true }, U_BLOCKS + 1]);
  r.equal(`${E}: a late node loaded from the snapshot of block ${U_SNAP_AT} (the counter's same-behaviour version checked, its jury not yet decided) and the blocks after reaches the same end`, x.late, { from: U_SNAP_AT, loadedAt: U_SNAP_AT, refused: null, same: true });

  // $FABER: the invariant, what the World has earned, each block's flows
  const sum = (s, k) => s.bal.reduce((a, b) => a + b[k], 0);
  const inv = S.filter((s) => { const t = s.supply; return t.total !== t.created - t.destroyed - t.cut || sum(s, 'free') + sum(s, 'locked') + sum(s, 'deposit') !== t.total || sum(s, 'free') !== t.free || sum(s, 'locked') !== t.locked || sum(s, 'deposit') !== t.deposit; }).map((s) => s.h);
  r.equal(`${E}: after every block created - destroyed - cut is the sum of every key's free, locked and deposited $FABER, each kind's sum the chain's total`, inv, []);
  r.equal(`${E}: block 0 holds nothing, nothing earned`, S[0].supply, ZERO_SUPPLY);
  r.equal(`${E}: after every block what the World has earned is created - destroyed - cut - the starting amounts created (0a)`, earnedFormula(S, x.starters).slice(0, 3), []);
  const marks = S.map(marksAt);
  const em = earnedModel(S, F, marks);
  r.equal(`${E}: what the World has earned, worked out order by order inside each block from the records, ends each block on node.supply().earned: a deposit from free and a transfer move nothing of it`, em.bad.slice(0, 2), []);
  r.equal(`${E}: every proposal's and review's price (changes of both kinds among them) is a jury's or a vote of all's, nothing when what the World has earned at its entry is under young`, priceBad(em.entries).slice(0, 3), []);
  const voted = (p) => p.jury.filter((s) => s[2] !== null).length;
  const flows = [], keyBad = [];
  for (let h = 1; h < S.length; h++) {
    const cur = S[h], prev = S[h - 1], A = cur.amounts;
    const ps = cur.props.map((p, i) => p && { ...p, n: i + 1 }).filter(Boolean);
    const concluded = ps.filter((p) => p.jury && !isPlanted(p) && p.decided === h && !['cancelled', 'ended'].includes(p.state) && p.size === 'thing');
    const plantedRight = ps.filter((p) => isPlanted(p) && p.decided === h && p.right === true);
    const back = ps.filter((p) => (p.review && p.applied === h && ['retired', 'changed'].includes(p.state)) || (p.state === 'cancelled' && p.decided === h) || (p.state === 'ended' && p.ended === h));
    const fresh = [...marks[h].keys()].filter((k) => !marks[h - 1].has(k)).map((k) => marks[h].get(k));
    const want = {
      created: A.start * x.starters[h].length + concluded.reduce((a, p) => a + voted(p) * p.reward, 0) + plantedRight.reduce((a, p) => a + p.reward, 0) + back.reduce((a, p) => a + p.price, 0),
      destroyed: ps.filter((p) => p.block === h && p.price !== null).reduce((a, p) => a + p.price, 0), cut: fresh.reduce((a, m) => a + m.amount, 0),
    };
    const got = { created: cur.supply.created - prev.supply.created, destroyed: cur.supply.destroyed - prev.supply.destroyed, cut: cur.supply.cut - prev.supply.cut };
    if (stable(got) !== stable(want)) flows.push({ h, got, want });
    K.forEach((k, i) => {
      const b = cur.bal[i], a = prev.bal[i];
      const seats = concluded.flatMap((p) => p.jury.filter((s) => s[0] === k && s[2] !== null).map(() => p.reward)).concat(plantedRight.filter((p) => p.jury[0][0] === k).map((p) => p.reward));
      const wrong = fresh.filter((m) => m.key === k && !isPlanted(cur.props[m.n - 1])).length;
      if (b.earned - a.earned !== seats.reduce((s, y) => s + y, 0) || b.judged - a.judged !== seats.length - wrong) keyBad.push([h, k, b.earned - a.earned, b.judged - a.judged, seats, wrong]);
    });
  }
  r.equal(`${E}: each block creates the starting amounts of the keys whose first order it holds, the reward of every vote counted in a judgement it concludes (a jury's of a change included; none for a vote of all, a cancelled proposal or a review that ended undecided), a planted judgement's reward, the price back of a review that retires, of a review nobody decided and of a cancelled proposal; destroys the price of every record entering it (nothing for a change refused at once); cuts what its new marks say`, flows.slice(0, 3), []);
  r.equal(`${E}: after every block every key's earnings and counted votes grow by its rewarded votes (less its wrong votes cut), and by nothing else`, keyBad.slice(0, 3), []);
  const paid = em.entries.filter((e) => e.price > 0), firstPaid = paid.length ? Math.min(...paid.map((e) => e.h)) : null;
  r.ok(`${E}: free while young, paid once what the World has earned reaches young, free again when a price brings it back under young (a view of a rule), paid again`, firstPaid !== null && em.entries.some((e) => e.price === 0 && e.full > 0 && e.h < firstPaid) && em.entries.some((e) => e.price === 0 && e.full > 0 && e.h >= firstPaid && e.before < e.young) && paid.some((e) => e.h > firstPaid), short(em.entries.map((e) => [e.n, e.h, e.before, e.young, e.price])));
  // depositing no longer makes a proposal free: a paid proposal after a deposit from free in its block, with the free $FABER in existence then under young
  const depositThenPaid = em.entries.filter((e) => e.price > 0).map((e) => {
    const deps = F.filter((o) => o.h === e.h && o.i < e.i && o.kind === 'deposit' && o.from === 'free' && o.reason === 0);
    const before = em.entries.filter((q) => q.h === e.h && q.i < e.i).reduce((a, q) => a + q.price, 0);
    return { ...e, free: S[e.h - 1].supply.free - deps.reduce((a, o) => a + o.amount, 0) - before, deps: deps.length };
  }).filter((e) => e.deps > 0 && e.free < e.young);
  r.ok(`${E}: a deposit from free in a block no longer makes a later proposal of it free: proposal ${depositThenPaid.map((e) => e.n + ' at block ' + e.h).join(', ')} paid with the free $FABER in existence then under young (the rule before would have made it free)`, depositThenPaid.length >= 1, short(em.entries));
  const old = (x.changed || {}).old, firstDep = depositThenPaid[0] || null;
  r.equal(`${E}: a node whose price measures the free $FABER in existence (the rule before) takes the blocks before ${firstDep && firstDep.h} and refuses that block on the receipt of that proposal`, old && [old.refused && old.refused.height, old.refused && old.refused.why, old.refused && old.refused.index, old.headHeight], firstDep && [firstDep.h, 'receipt', firstDep.i, firstDep.h - 1]);
  // a node with a bound changed: the first same-behaviour proposal that runs its cases (not refused before: 352 by count, 353, 357)
  const runs = F.find((o) => o.change === 'same' && ![R.casesBound, R.reachDiffers, R.caseOutside, R.entriesDiffer].includes(o.reason));
  const bd = (x.changed || {}).bound;
  r.equal(`${E}: a node with UPGRADE.caseFuel one more takes every block before the first same-behaviour proposal that runs its cases (block ${runs && runs.h}) and refuses that block on its receipt's fuel at that order`, bd && [bd.refused && bd.refused.height, bd.refused && bd.refused.why, bd.refused && bd.refused.index, bd.refused && bd.refused.field, bd.headHeight], runs && [runs.h, 'receipt', runs.i, 'fuel', runs.h - 1]);

  // the proposals marked change, as ordered
  const ups = F.filter((o) => o.change !== null);
  const refused = { same: ups.filter((o) => o.change === 'same' && o.reason !== 0).map((o) => o.reason).sort(), view: ups.filter((o) => o.change === 'view' && o.reason !== 0).map((o) => o.reason).sort() };
  r.equal(`${E}: refused at once: same-behaviour proposals that differ in an ending (${R.differsEnding}), a result (${R.differsResult}), a written key (${R.differsWrites}), are not cheaper (${R.notCheaper}), exceed the bounds (${R.casesBound}), declare another reach (${R.reachDiffers}), start from a key outside the reach or of the chain's (${R.caseOutside}); view-only proposals that change the reach (${R.reachDiffers}), add an entry (${R.entriesDiffer}), change an entry or a helper an entry uses (${R.codeDiffers})`, refused, U_REFUSED);
  const verAt = (h, name) => (S[h].versions[name] || []);
  const inForce = (h, name) => verAt(h, name).find((v) => v.state === 'in force') || null;
  const costBad = [];
  for (const o of ups.filter((u) => u.reason !== 0)) {
    const oldLen = inForce(o.h - 1, (o.size === 'rule' ? 'chain.' : 'thing.') + o.name);
    let least = o.base + UPGRADE.checkFuel;
    if (o.reason === R.codeDiffers) least += UPGRADE.sourceChar * ((oldLen ? oldLen.sourceLength : 0) + o.sourceLength);
    if ([R.differsEnding, R.differsResult, R.differsWrites, R.notCheaper].includes(o.reason)) least += UPGRADE.sourceChar * (oldLen ? oldLen.sourceLength : 0) + o.casesText + 2 * UPGRADE.caseFuel;
    if (!(o.fuel >= least && o.fuel <= chainMod.maxOrderFuel()) || o.ending === 0) costBad.push({ ...o, least });
  }
  r.equal(`${E}: each refused at its proposer's cost only: its order's fuel at least the order's own, the check's ${UPGRADE.checkFuel}, ${UPGRADE.sourceChar} a character of the sources it compiled or compared and, for those that ran cases, the cases' text and one case on both versions; at most the largest order's fuel`, costBad.slice(0, 3), []);
  const accepted = ups.filter((o) => o.reason === 0);
  const recOf = (o) => P.findIndex((p, i) => p && !p.review && !isPlanted(p) && p.block === o.h && p.change === o.change && p.name === o.name && p.author === o.signer && !accepted.some((a) => a !== o && a.h === o.h && a.name === o.name && a.signer === o.signer && a.change === o.change));
  const changes = P.map((p, i) => p && { ...p, n: i + 1 }).filter((p) => p && p.change !== null);
  r.equal(`${E}: one record for each accepted proposal marked change, none for the refused ones`, [changes.length, accepted.length, accepted.every((o) => recOf(o) >= 0)], [accepted.length, accepted.length, true]);

  // same behaviour: checked on its cases; a thing's to its drawn jury, a rule's to the vote of all
  const sameBad = [];
  for (const p of changes.filter((q) => q.change === 'same')) {
    const o = accepted.find((a) => recOf(a) === p.n - 1);
    const c = p.checked || [], oldT = c.reduce((a, y) => a + y[0], 0), newT = c.reduce((a, y) => a + y[1], 0);
    if (!o || c.length !== o.cases || c.some((y) => !(y[0] > 0 && y[1] > 0 && y[0] <= UPGRADE.fuel && y[1] <= UPGRADE.fuel)) || newT >= oldT) sameBad.push([p.n, 'checked', c, o && o.cases]);
    if (ofChain(p) ? p.size !== 'rule' || p.jury !== null : p.size !== 'thing' || !p.jury || p.jury.filter((s) => s[1] === p.block).length < 2) sameBad.push([p.n, 'deciders', p.size, p.jury && p.jury.length]);
  }
  r.equal(`${E}: every accepted same-behaviour proposal keeps the fuel of each version on each of its cases (each above 0, within ${UPGRADE.fuel}), the new version cheaper in total; a thing's goes to its drawn jury, a rule's to the vote of all`, sameBad, []);
  const viewBad = changes.filter((p) => p.change === 'view' && (p.size !== 'thing' || !p.jury || ![2, 3].includes(p.jury.filter((s) => s[1] === p.block).length))).map((p) => [p.n, p.name, p.size, p.jury && p.jury.length]);
  r.equal(`${E}: every view-only proposal, of a thing, a rule of all or a seed alike, goes to a drawn jury of three (two while only two are eligible), never to a vote of all`, viewBad, []);
  const kinds = (ch, owner) => changes.filter((p) => p.change === ch && (owner === 'chain' ? ofChain(p) : !ofChain(p)) && ['approved', 'in force'].includes(p.state)).map((p) => p.name).sort();
  r.equal(`${E}: the scenario holds, approved, a same-behaviour version of a thing and of a rule, and view-only changes of a thing and of a rule of all and of a seed (approved: [same things], [same rules], [view things], [view rules and seeds])`, [kinds('same', 'thing'), kinds('same', 'chain'), kinds('view', 'thing'), kinds('view', 'chain')], [['counter'], ['sky'], ['counter'], ['board', 'sky']]);

  // put in force: the version it was checked against replaced by it; a thing's numbers kept
  const placeBad = [];
  for (const p of changes.filter((q) => ['approved', 'in force'].includes(q.state))) {
    const full = (ofChain(p) ? 'chain.' : 'thing.') + p.name, at = p.size === 'rule' ? p.at : p.decided;
    const before = inForce(at - 1, full), now = inForce(at, full), was = verAt(at, full).find((v) => v.id === p.replaces);
    const wantWas = ofChain(p) && p.change === 'view' ? 'replaced' : 'retired';
    if (!before || before.id !== p.replaces || !now || now.id !== p.id || now.author !== p.author || !was || was.state !== wantWas || stable(now.numbers) !== stable(before.numbers)) placeBad.push({ n: p.n, at, before, now, was });
  }
  r.equal(`${E}: each approved change is in force from its decision (a rule's same behaviour one day after its vote), replacing the version it was checked against, which is retired (a rule's or seed's view: "replaced"); its author the proposer; a thing's numbers as before`, placeBad.slice(0, 2), []);
  const nSame = changes.find((p) => p.change === 'same' && !ofChain(p));
  const callBad = [], calls = { before: 0, after: 0, pinned: 0 };
  if (nSame) {
    // the decision: the last vote on it in its deciding block; the calls after it in that block and later
    const d = nSame.decided, dv = F.filter((o) => o.h === d && o.kind === 'vote' && o.proposal === nSame.n && o.reason === 0).reduce((a, o) => Math.max(a, o.i), -1);
    const after = (o) => o.h > d || (o.h === d && o.i > dv);
    const byName = F.filter((o) => o.kind === 'call' && o.program === 'thing.counter');
    const pre = byName.filter((o) => !after(o)), post = byName.filter(after);
    calls.before = pre.length; calls.after = post.length;
    for (const o of post) if (o.reason !== 0 || pre.some((q) => q.fuel <= o.fuel)) callBad.push(o);
    const pinned = F.filter((o) => o.kind === 'call' && /\.pinned$/.test(o.program || '') && after(o));
    calls.pinned = pinned.length;
    for (const o of pinned) if (o.reason !== REASON_V2.retired) callBad.push(o);
  }
  r.ok(`${E}: after the counter's same version is in force, a call by name follows it with less fuel than every call before it, and a caller pinned to version 1 is refused ${REASON_V2.retired}`, nSame && callBad.length === 0 && calls.before >= 1 && calls.after >= 1 && calls.pinned >= 1, short([calls, callBad]));

  // the inventor and the proposers
  const invBad = [];
  for (const name of Object.keys(U_END)) {
    let first = null;
    S.forEach((s) => { const i = s.inventors[name]; if (first === null && i !== null) first = i; else if (first !== null && i !== first) invBad.push([s.h, name, i, first]); const v1 = (s.versions[name] || [])[0]; if (v1 && v1.author !== i) invBad.push([s.h, name, 'inventor', i, 'version 1', v1.author]); });
    const owner = name.startsWith('chain.') ? 'chain' : 'thing', short_ = name.slice(name.indexOf('.') + 1);
    const ins = P.map((p, i) => p && { ...p, n: i + 1 }).filter((p) => p && !p.review && !isPlanted(p) && p.name === short_ && (owner === 'chain' ? ofChain(p) || p.size === 'rule' : !ofChain(p) && p.size === 'thing') && ['approved', 'in force'].includes(p.state))
      .map((p) => ({ at: p.size === 'rule' ? p.at : p.decided, n: p.n, author: p.author })).sort((a, b) => a.at - b.at || a.n - b.n).map((p) => p.author);
    const seed = x.genesis.seeds.includes(short_) ? ['chain'] : [];
    const got = (last.versions[name] || []).map((v) => [v.state, v.author]);
    if (stable(got.map((v) => v[1])) !== stable([...seed, ...ins])) invBad.push([name, 'authors', got, [...seed, ...ins]]);
  }
  r.equal(`${E}: the inventor of each program is its first version's author ("chain" for a seed), read after every block and never changed by later versions; each version's author is the proposer whose approved proposal put it in force, in order`, invBad.slice(0, 3), []);
  r.equal(`${E}: the versions at the end, [state, author] (U_END)`, Object.fromEntries(Object.keys(U_END).map((n) => [n, (last.versions[n] || []).map((v) => [v.state, v.author])])), U_END);
  r.equal(`${E}: the inventors at the end: counter p0, sky p0, board chain, pot p0`, last.inventors, { 'thing.counter': 'p0', 'chain.sky': 'p0', 'chain.board': 'chain', 'thing.pot': 'p0' });
  r.ok(`${E}: a thing's numbers stay as they were through its same and view versions`, (last.versions['thing.counter'] || []).every((v) => stable(v.numbers) === stable({ cap: 9 })), short(last.versions['thing.counter']));

  // what the deciders see
  const sv = x.seen || {}, src = x.sources;
  const nSameRec = nSame ? P[nSame.n - 1] : null;
  r.equal(`${E}: a juror's waiting() of a view-only proposal gives the kind and the version it would replace with its source, and no cases`, sv.view && [sv.view.change, sv.view.replaces && sv.view.replaces.version, sv.view.replaces && sv.view.replaces.source === src['chain.board'][0], sv.view.cases === undefined], ['view', 1, true, true]);
  r.equal(`${E}: a juror's waiting() of a same-behaviour proposal gives the version it would replace with its source and every case with both versions' fuel (the record's checked)`, sv.same && [sv.same.change, sv.same.replaces && sv.same.replaces.source === src['thing.counter'][0], sv.same.cases && sv.same.cases.map((c) => [c.fuel.old, c.fuel.new])], ['same', true, nSameRec && nSameRec.checked]);
  const ballotRec = changes.find((p) => p.change === 'same' && p.size === 'rule');
  r.equal(`${E}: every ballot of a rule's same-behaviour version shows its cases with both versions' fuel and the version it replaces`, sv.ballot && [sv.ballot.change, sv.ballot.replaces && sv.ballot.replaces.source === src['chain.sky'][0], sv.ballot.cases && sv.ballot.cases.map((c) => [c.fuel.old, c.fuel.new])], ['same', true, ballotRec && ballotRec.checked]);

  // a review nobody decides (0b)
  const endedBad = [], endedOnes = P.map((p, i) => p && { ...p, n: i + 1 }).filter((p) => p && p.review && p.state === 'ended');
  for (const q of endedOnes) {
    const full = 'thing.' + q.name;
    if (q.ended !== q.block + REVIEW.days * DAY) endedBad.push([q.n, 'ended', q.ended, q.block + REVIEW.days * DAY]);
    if (q.jury.some((s) => s[4] !== null)) endedBad.push([q.n, 'a vote cut']);
    if (!q.jury.some((s) => s[2] !== null)) endedBad.push([q.n, 'no vote cast: nothing shows that a vote earns nothing']);
    if (stable(S[q.ended].versions[full]) !== stable(S[q.ended - 1].versions[full])) endedBad.push([q.n, 'the thing changed']);
    if (!F.some((o) => o.kind === 'review' && o.program === full && o.h >= q.ended && o.reason === 0)) endedBad.push([q.n, 'not reviewed again']);
  }
  r.ok(`${E}: a review nobody decides ends by itself at the start of the block ${REVIEW.days} days after it was asked: a vote cast, none cut, the thing as it was, the price back and nothing earned (the flows above), the thing reviewed again after`, endedOnes.length >= 1 && endedBad.length === 0, short([endedOnes.map((q) => q.n), endedBad]));

  if (node) {
    const pick = (y) => JSON.stringify([y.head, y.heads, y.params, y.genesis, y.series, y.replay, y.late, y.changed, y.flat, y.starters, y.seen, y.sources, y.texts]);
    r.equal(`${E}: block texts, receipts (fuel per refused change), every key's balance, the supply with earned, records with the fuel of each version on each case, versions, inventors and what the deciders see, after every block, as in Node`, pick(x), pick(node));
  }
}
