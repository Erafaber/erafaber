// (9) The static site plays a whole game with no server (stage 2, "solo-in-browser" and
// "identity"; since "one-world" the site has only the World: the tab founds it on this dev site and
// keeps it alone). Builds the site into a temporary folder (scripts/build-site.mjs --out --dev-founding),
// serves it with scripts/serve-site.mjs --relay (same headers and CSP as Cloudflare Workers static
// assets, the same-origin relay) on a free port, and in Chromium (required) and Firefox (when cached):
//   enter the World and found it (world-found, confirm-ok), select a settler and give a gather order by canvas clicks, the stock
//   rises; the worker keeps real time and needs change; a blocked worker (local.stall) catches up
//   without freezing the page; a reload resumes the same land; a second tab shows single-host and
//   takes over when the first closes; Connect my AI shows ai-local; the key flow through the UI
//   (key-warning, key-later, export-key, forget-key + confirm-ok, import-key) resumes the SAME
//   land; zero console errors, page errors, failed requests and CSP violations.
// Also runs lib/identity-browser.mjs checkIdentity in each engine.
//
// There is no server World here: units, nodes, orders and stock are read from the page
// (window.__game: units.latest, nodes, me, land, local.stats()). Elements only by data-testid.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { launch } from './browser.mjs';
import { checkIdentity, staticServer } from '../lib/identity-browser.mjs';
import * as chainMod from '../../../sim/chain.js';
import { World } from '../../../sim/world.js';
import { SITE } from '../../../client/site-config.js';
import { worldPolicy } from '../../../sim/world-chain.js';
import { enterAndFound } from '../lib/world-page.mjs';
import { RANGE as HELPER_PORTS } from '../lib/ai-helper.mjs';

export const name = 'site';
export const description = 'Static site (build + serve-site --relay), the World in the tab (a tab founds it): gather, real time, catch-up, reload, single host, key flow, ai-local, a solo save kept; Chromium + Firefox';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const VIEWPORT = { width: 1400, height: 860 };
const TICK_HZ = 10;
// thresholds
const RATE_TOL = 0.10;          // worker ticks per wall second within ±10% of TICK_HZ
const RATE_WINDOW_MS = 10000;   // measured over at least this long
const STALL_MS = 4000;          // worker blocked this long (a frozen tab): within the World keeper's bounded catch-up of 5 s
                                // (sim/world-node.js _keep, NOTES.md "The World's node"; a longer backlog is dropped by design)
const CATCHUP_MAX_MS = 2000;    // back on time within this after the stall
const PAGE_GAP_MAX_MS = 250;    // longest main-thread gap of the page during the stall and catch-up
const STOCK_RISE_MS = 30000;    // the gathered item rises within this
const TAKEOVER_MS = 10000;      // the second tab hosts the world within this after the first closes
const BLOCK_RATE_TOL = 0.15;
const SAVE_HELD_MAX_MS = 1500;  // a save is written within this    // chain height rises one block per second of play within ±15%
// The last commit of the site before chains (stage 2 chain-core): a world saved by it must still open.
export const PRE_CHAIN_REF = 'aeda605';

const visible = (page, id) => page.getByTestId(id).filter({ visible: true });
const isVisible = (page, id, timeout = 8000) => visible(page, id).first().waitFor({ state: 'visible', timeout }).then(() => true, () => false);

// args: more build-site flags (the scenarios that play: --dev-founding, a site where a tab may found the World)
export function buildSite(dir, args = []) {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-site.mjs'), '--old', '--out', dir, ...args], { cwd: ROOT, stdio: 'pipe' });
}

// args: more serve-site flags (--relay: the same-origin relay /relay and a local test World's site-config.js)
export function serveSite(dir, port = 0, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'scripts/serve-site.mjs'), '--port', String(port), '--dir', dir, ...args], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const t = setTimeout(() => { child.kill(); reject(new Error(`serve-site did not start: ${out}`)); }, 10000);
    const on = (d) => {
      out += d;
      const m = /http:\/\/127\.0\.0\.1:(\d+)\//.exec(out);
      if (m) { clearTimeout(t); resolve({ child, base: `http://127.0.0.1:${m[1]}` }); }
    };
    child.stdout.on('data', on);
    child.stderr.on('data', on);
    child.on('exit', (code) => { clearTimeout(t); reject(new Error(`serve-site exited (${code}): ${out}`)); });
  });
}

/** What the page knows of my land: id, plot, my units, trees of my land, stock, key. */
const readState = (page) => page.evaluate(() => {
  const g = window.__game;
  if (!g || g.me.id == null) return null;
  const units = [...g.units.latest.units.values()].filter((u) => u.ownerId === g.me.id)
    .map((u) => ({ id: u.id, kind: u.kind, x: u.x, z: u.z, order: u.order || null, needs: u.needs ? { ...u.needs } : null }));
  const trees = [...g.nodes.nodes.values()].filter((n) => n.plotId === g.me.plotId && n.type === 'tree' && n.amount > 0)
    .map((n) => ({ id: n.id, x: n.x, z: n.z }));
  return { id: g.me.id, plotId: g.me.plotId, units, trees, stock: { ...(g.land?.stock || {}) }, pub: g.account?.pub || null, mode: g.mode };
});
const stats = (page) => page.evaluate(() => window.__game?.local?.stats() ?? null);
const inGame = (page, timeout = 20000) => page.waitForFunction(() => window.__game?.me?.id != null && !!window.__game?.land
  && !document.getElementById('hud')?.classList.contains('hidden'), null, { timeout }).then(() => true, () => false);

/** The chain as the page shows it: the number in chain-height (when visible) and window.__game.chain. */
const chainView = (page) => page.evaluate(() => {
  const el = document.querySelector('[data-testid="chain-height"]');
  const vis = !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const c = window.__game?.chain;
  return { shown: vis ? Number((el.textContent.match(/\d+/) || [NaN])[0]) : null, height: c?.height ?? null, hash: c?.hash ?? null, genesis: c?.genesis ?? null, alarms: c?.alarms ?? null };
});
const exportChain = (page) => page.evaluate(() => window.__game.chain.exportBlocks());

/**
 * Checks an exported chain in Node: its genesis is the site's (seed, t0, rules) with the World's name
 * ('world': the site has only the World since one-world; a solo world was 'solo:<id>'), its id is the
 * hash of that genesis and the page's, and it re-runs from its base (the World's policy) with no
 * rejected block and no alarm. → { ok, detail }
 */
async function checkExported(exp, pageGenesis) {
  if (!exp || exp.format !== 'erafaber-chain') return { ok: false, detail: 'no chain exported' };
  const g = exp.genesis;
  const id = await chainMod.genesisId(g);
  const site = SITE.genesis;
  const genesisOk = g.seed === site.seed && g.t0 === site.t0 && g.rules === site.rules && g.name === 'world' && id === exp.id && exp.id === pageGenesis;
  const { node, results, alarms } = await chainMod.replayChain(exp, { makeWorld: () => new World({ seed: g.seed }), now: () => Date.now(), policy: worldPolicy() });
  const bad = results.find((x) => !x.ok) || null;
  const last = exp.blocks[exp.blocks.length - 1];
  const ok = genesisOk && !bad && alarms.length === 0 && (!last || node.head.hash === last.hash);
  return { ok, detail: { genesisOk, blocks: exp.blocks.length, base: exp.base.height, bad, alarms: alarms.slice(0, 3) } };
}

/** The entry of an exported chain matching pred(entry), with its signature checked in Node. */
async function findCommand(exp, pred) {
  for (const b of exp?.blocks || []) {
    for (const e of b.cmds) {
      if (e.c && pred(e.c)) return { h: b.h, at: e.at, c: e.c, sigOk: await chainMod.verifyCommand(e.c, e.s, exp.id) };
    }
  }
  return null;
}

/** Screen points of world points that land on the game canvas (no HUD above them). */
const project = (page, pts) => page.evaluate((list) => {
  const g = window.__game, gc = document.querySelector('[data-testid="game-canvas"]');
  return list.map((p) => {
    const s = g.w3d.toScreen(p.x, p.y, p.z);
    const el = s.front !== false && s.x > 5 && s.y > 5 && s.x < innerWidth - 5 && s.y < innerHeight - 5 ? document.elementFromPoint(s.x, s.y) : null;
    return { id: p.id, x: s.x, y: s.y, ok: !!el && !!gc && (el === gc || gc.contains(el)) };
  });
}, pts);

/** Plays the whole flow in one engine; checks are prefixed with the engine name. */
async function playSite(r, engine, browser, base, outDir) {
  const P = (s) => `${engine}: ${s}`;
  const m = {};
  r.metric(engine, m);
  const problems = [];   // console errors, page errors, failed requests, CSP violations
  const helperSockets = [];   // sockets to the AI helper's ports: none, "Link my AI" is never clicked here
  const context = await browser.newContext({ viewport: VIEWPORT, acceptDownloads: true });
  await context.addInitScript(() => {
    try { localStorage.setItem('erafaber.helpSeen', '1'); } catch {}
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const watch = (page, label) => {
    page.on('console', (msg) => {
      const t = msg.text();
      if (msg.type() === 'error') problems.push(`${label} console: ${t}`);
      else if (/content[- ]security[- ]policy/i.test(t)) problems.push(`${label} csp: ${t}`);
    });
    page.on('pageerror', (e) => problems.push(`${label} pageerror: ${e.message}`));
    page.on('requestfailed', (req) => {
      if (/^(blob|data):/.test(req.url())) return;   // the key download (a blob URL) is not a network request
      problems.push(`${label} requestfailed: ${req.url()} ${req.failure()?.errorText || ''}`);
    });
    page.on('response', (res) => { if (res.status() >= 400) problems.push(`${label} HTTP ${res.status()}: ${res.url()}`); });
    page.on('worker', (w) => w.on?.('console', (msg) => { if (msg.type() === 'error') problems.push(`${label} worker console: ${msg.text()}`); }));
    page.on('websocket', (ws) => { const u = new URL(ws.url()); if (u.hostname === '127.0.0.1' && HELPER_PORTS.includes(Number(u.port))) helperSockets.push(`${label} ${ws.url()}`); });
  };
  const cspOf = async (page) => { try { return await page.evaluate(() => window.__csp || []); } catch { return []; } };
  const cspSeen = [];
  const chainNotices = [];
  const shotDir = path.join(outDir, `site-${engine}`);
  fs.mkdirSync(shotDir, { recursive: true });
  let n = 0;
  const shot = (page, label) => page.screenshot({ path: path.join(shotDir, `${String(++n).padStart(2, '0')}-${label}.png`) }).catch(() => {});
  const T0 = Date.now();
  const timings = {};
  m.timingsMs = timings;
  const mark = (k) => { timings[k] = Date.now() - T0; };

  let page = await context.newPage();
  page.setDefaultTimeout(8000);
  watch(page, 'tab1');
  try {
    // ---- join screen: static mode, start a world ----
    await page.goto(base + '/', { waitUntil: 'load', timeout: 30000 });
    r.ok(P('start-local-world shown on the static site'), await isVisible(page, 'start-local-world', 10000));
    r.equal(P('join-button hidden on the static site'), await visible(page, 'join-button').count(), 0);
    // the site has only the World (one-world): this dev site (--dev-founding, serve-site --relay) lets the tab found it
    const entered = await enterAndFound(page, `Site${engine.slice(0, 2)}`);
    const joined = entered.ok && await inGame(page);
    r.ok(P('in game after start-local-world and world-found (the tab founds the World and keeps it)'), joined, entered);
    mark('joined');
    if (!joined) { await shot(page, 'join-failed'); return; }
    r.ok(P('stock-panel visible'), await isVisible(page, 'stock-panel'));
    const first = await readState(page);
    r.equal(P('mode is static (from site-config.js)'), first.mode, 'static');
    const st0 = await stats(page);
    r.ok(P('worker hosts the world (local.stats)'), st0 && Number.isFinite(st0.tick), st0 && { tick: st0.tick, chain: st0.chain });
    m.player = { id: first.id, plotId: first.plotId, units: first.units.length };
    r.ok(P('a land with settlers'), first.units.filter((u) => u.kind === 'settler').length >= 1, first.units.length);
    await page.waitForTimeout(1500);   // first frames
    await shot(page, 'joined');

    // ---- key warning + snooze ----
    r.ok(P('key-warning shown once the land is claimed'), await isVisible(page, 'key-warning', 5000));
    await visible(page, 'key-later').click();
    r.ok(P('key-later hides the key-warning'), await page.getByTestId('key-warning').waitFor({ state: 'hidden', timeout: 3000 }).then(() => true, () => false));

    // ---- Connect my AI: ai-local ----
    await page.getByTestId('btn-connect-ai').click();
    r.ok(P('Connect my AI opens a panel'), await isVisible(page, 'panel', 3000));
    r.ok(P('ai-local shown in a local world'), await isVisible(page, 'ai-local', 3000));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    if (await visible(page, 'panel').count()) await page.getByTestId('btn-connect-ai').click().catch(() => {});
    r.equal(P('Connect my AI closes'), await visible(page, 'panel').count(), 0);

    // ---- real-time clock: start the window ----
    r.ok(P('chain-height shown under the minimap'), await isVisible(page, 'chain-height', 5000));
    const rate0 = { t: Date.now(), s: await stats(page), units: (await readState(page)).units, chain: await chainView(page) };

    // ---- select a settler, right-click a tree: gather ----
    const item = 'wood';
    const stockBefore = (await readState(page)).stock[item] || 0;
    let ordered = false;
    for (let attempt = 0; attempt < 3 && !ordered; attempt++) {
      const s = await readState(page);
      const settlers = s.units.filter((u) => u.kind === 'settler');
      const pts = await project(page, settlers.map((u) => ({ id: u.id, x: u.x, y: 0.6, z: u.z })));
      const target = pts.find((p) => p.ok);
      if (!target) { await page.waitForTimeout(500); continue; }
      await page.mouse.click(target.x, target.y);
      if (!(await isVisible(page, 'selection-panel', 3000))) continue;
      const treePts = await project(page, s.trees.map((t) => ({ id: t.id, x: t.x, y: 0.8, z: t.z })));
      const fresh = await project(page, (await readState(page)).units.map((u) => ({ id: u.id, x: u.x, y: 0.6, z: u.z })));
      const tree = treePts.find((p) => p.ok && fresh.every((u) => Math.hypot(u.x - p.x, u.y - p.y) > 40));
      if (!tree) continue;
      await page.mouse.click(tree.x, tree.y, { button: 'right' });
      const t0 = Date.now();
      let order = null;
      while (Date.now() - t0 < 4000) {
        order = (await readState(page)).units.find((u) => u.id === target.id)?.order;
        if (order?.type === 'gather' && order.nodeId === tree.id) break;
        await page.waitForTimeout(150);
      }
      m.order = { unit: target.id, tree: tree.id, got: order };
      ordered = order?.type === 'gather' && order.nodeId === tree.id;
    }
    r.ok(P('selected settler got a gather order on the clicked tree (read from the page)'), ordered, m.order || 'no settler/tree on screen');
    await shot(page, 'gather');
    await page.keyboard.press('Escape');
    mark('ordered');

    // ---- the order is a signed command of this land in the chain ----
    let orderCmd = null;
    const isOrder = (c) => c.k === 'cmd' && c.a?.t === 'order' && c.a.order?.type === 'gather' && c.a.order.nodeId === m.order?.tree && (c.a.unitIds || []).includes(m.order?.unit);
    for (const t0 = Date.now(); ordered && !orderCmd && Date.now() - t0 < 5000;) {   // in a block once the open one is cut (1 s)
      orderCmd = await findCommand(await exportChain(page), isOrder);
      if (!orderCmd) await page.waitForTimeout(400);
    }
    m.orderCommand = orderCmd && { h: orderCmd.h, at: orderCmd.at, seq: orderCmd.c.seq, sigOk: orderCmd.sigOk };
    r.ok(P('the page\'s gather order is in the exported blocks as a command signed by this land\'s key'), !!orderCmd && orderCmd.sigOk && orderCmd.c.land === first.pub, m.orderCommand || 'not found');
    {
      const cv = await chainView(page);
      const x = await checkExported(await exportChain(page), cv.genesis);
      m.export1 = x.detail;
      r.ok(P('the exported chain has the site\'s genesis and re-runs in Node with no rejection and no alarm'), x.ok, x.detail);
    }

    // ---- the stock rises ----
    let stockAfter = stockBefore;
    const tRise = Date.now();
    while (Date.now() - tRise < STOCK_RISE_MS) {
      stockAfter = (await readState(page)).stock[item] || 0;
      if (stockAfter > stockBefore) break;
      await page.waitForTimeout(500);
    }
    m.stock = { item, before: stockBefore, after: stockAfter, ms: Date.now() - tRise };
    r.ok(P(`${item} in the stockpile rises within ${STOCK_RISE_MS / 1000} s`), stockAfter > stockBefore, m.stock);
    mark('stockRose');

    // ---- real time + needs ----
    const left = RATE_WINDOW_MS - (Date.now() - rate0.t);
    if (left > 0) await page.waitForTimeout(left);
    const rate1 = { t: Date.now(), s: await stats(page), units: (await readState(page)).units, chain: await chainView(page) };
    const rate = (rate1.s.tick - rate0.s.tick) / ((rate1.t - rate0.t) / 1000) / TICK_HZ;
    m.realtime = { ticks: rate1.s.tick - rate0.s.tick, seconds: (rate1.t - rate0.t) / 1000, ratio: +rate.toFixed(3) };
    r.ok(P(`worker ticks at real time (ratio within 1 ± ${RATE_TOL})`), Math.abs(rate - 1) <= RATE_TOL, m.realtime);
    const blocksPerS = (rate1.chain.height - rate0.chain.height) / ((rate1.t - rate0.t) / 1000);
    m.chainRate = { from: rate0.chain, to: rate1.chain, seconds: (rate1.t - rate0.t) / 1000, blocksPerS: +blocksPerS.toFixed(3) };
    r.ok(P(`the block height rises about one per second of play (within 1 ± ${BLOCK_RATE_TOL})`), Number.isFinite(blocksPerS) && Math.abs(blocksPerS - 1) <= BLOCK_RATE_TOL, m.chainRate);
    r.ok(P('chain-height shows the height of window.__game.chain (within 1 block)'), Math.abs(rate1.chain.shown - rate1.chain.height) <= 1, rate1.chain);
    const needsOf = (list) => Object.fromEntries(list.filter((u) => u.needs).map((u) => [u.id, u.needs]));
    const n0 = needsOf(rate0.units), n1 = needsOf(rate1.units);
    const changed = Object.keys(n1).filter((id) => n0[id] && JSON.stringify(n0[id]) !== JSON.stringify(n1[id]));
    m.needs = { before: n0, after: n1 };
    r.ok(P('needs of the settlers change over the window'), Object.keys(n1).length > 0 && changed.length > 0, `${changed.length} of ${Object.keys(n1).length} changed`);

    // ---- stall: the worker is blocked, then catches up; the page keeps running ----
    await page.evaluate(() => {
      window.__gap = { max: 0, last: performance.now() };
      window.__gapTimer = setInterval(() => { const t = performance.now(); window.__gap.max = Math.max(window.__gap.max, t - window.__gap.last); window.__gap.last = t; }, 16);
    });
    const sBefore = await stats(page);
    const tStall = Date.now();
    await page.evaluate((ms) => window.__game.local.stall(ms), STALL_MS);
    const tReply = Date.now();
    // the World's keeper: behind = the ticks of wall time since the stall began not yet run (the worker's
    // stats have no catch-up counters of their own: the solo host's behind/dropped/slice/bulk counters are
    // gone with it, one-world); back on time when the ticks run match the wall time again
    const behindOf = (st, t) => Math.round((t - tStall) / 1000 * TICK_HZ) - (st.tick - sBefore.tick);
    let sAfter = await stats(page), tCaught = Date.now();
    while (behindOf(sAfter, tCaught) >= 2 && Date.now() - tReply < 5000) { await page.waitForTimeout(50); sAfter = await stats(page); tCaught = Date.now(); }
    const gap = await page.evaluate(() => { clearInterval(window.__gapTimer); return window.__gap.max; });
    const expected = (tCaught - tStall) / 1000 * TICK_HZ;
    const got = sAfter.tick - sBefore.tick;
    m.stall = { stallMs: STALL_MS, replyMs: tReply - tStall, catchUpMs: tCaught - tReply, ticks: got, expected: Math.round(expected),
      behind: behindOf(sAfter, tCaught), maxPumpMs: sAfter.maxPumpMs, pageGapMs: Math.round(gap) };
    r.ok(P(`worker back on time within ${CATCHUP_MAX_MS} ms after a ${STALL_MS} ms stall`), m.stall.behind < 2 && tCaught - tReply <= CATCHUP_MAX_MS, m.stall);
    r.ok(P('no game time lost in the catch-up (ticks within 10% of wall time)'), Math.abs(got - expected) <= expected * 0.1 + 3, m.stall);
    r.atMost(P('longest page main-thread gap during stall and catch-up ms'), Math.round(gap), PAGE_GAP_MAX_MS);
    mark('stall');

    // ---- an order given just before the tab reloads is not lost ----
    // (The solo host's hooks pause and holdSeals are gone with it, one-world: a World node never saves an
    // unsealed block; the keeper that leaves cuts, seals and publishes its open block. The World's
    // analogue: the gather order is sent again and the page reloads at once, without waiting for a block;
    // after the reload the chain holds it, signed by this land.)
    let lastOrder = null;
    if (ordered) {
      const before = (await stats(page)).chain;
      const sent = await page.evaluate((o) => window.__game.net.send({ t: 'order', unitIds: [o.unit], order: { type: 'gather', nodeId: o.tree } }), m.order);
      lastOrder = { sent, height: before?.height, tick: (await stats(page)).tick };
      m.orderAtReload = lastOrder;
    }
    // two saves back to back, as when beforeunload and pagehide both save
    const held = await page.evaluate(async () => {
      const t = performance.now();
      const at = [];
      const oks = await Promise.all([0, 1].map((i) => window.__game.local.save().then((ok) => { at[i] = Math.round(performance.now() - t); return ok; })));
      return { oks, ms: at };
    });
    m.heldSave = { ...held, chain: (await stats(page)).chain };
    r.ok(P(`two saves back to back are written within ${SAVE_HELD_MAX_MS} ms`), held.oks.every((ok) => ok !== false) && Math.max(...held.ms) <= SAVE_HELD_MAX_MS, m.heldSave);

    // ---- reload: same land, stock not lower, same units, tick not lower ----
    const pre = await readState(page);
    const preTick = (await stats(page)).tick;
    const preChain = await chainView(page);
    await page.reload({ waitUntil: 'load' });
    const resumed = await inGame(page);
    r.ok(P('reload resumes the world automatically (no click)'), resumed);
    if (resumed) {
      await page.waitForFunction((n) => window.__game.units.latest.units.size > 0 && [...window.__game.units.latest.units.values()].filter((u) => u.ownerId === window.__game.me.id).length >= n, pre.units.length, { timeout: 5000 }).catch(() => {});
      const post = await readState(page);
      const postTick = (await stats(page)).tick;
      m.reload = { preTick, postTick, pre: { id: pre.id, plotId: pre.plotId, stock: pre.stock[item] || 0, units: pre.units.length }, post: { id: post.id, plotId: post.plotId, stock: post.stock[item] || 0, units: post.units.length } };
      r.ok(P('reload: same land (player id, plot, key)'), post.id === pre.id && post.plotId === pre.plotId && post.pub === pre.pub, m.reload);
      r.ok(P(`reload: ${item} not lower`), (post.stock[item] || 0) >= (pre.stock[item] || 0), m.reload);
      r.equal(P('reload: same unit count'), post.units.length, pre.units.length);
      r.ok(P('reload: tick not lower'), postTick >= preTick, m.reload);
      await page.waitForFunction(() => Number.isInteger(window.__game?.chain?.height), null, { timeout: 5000 }).catch(() => {});
      const postChain = await chainView(page);
      m.reloadChain = { pre: preChain, post: postChain };
      r.ok(P('reload: same chain (genesis id), block height not lower'), postChain.genesis === preChain.genesis && postChain.height >= preChain.height, m.reloadChain);
      const exp2 = await exportChain(page);
      const again = orderCmd && await findCommand(exp2, (c) => c.land === orderCmd.c.land && c.seq === orderCmd.c.seq);
      r.ok(P('reload: the exported chain still holds the order command'), !!again && again.h === orderCmd.h && again.sigOk, again && { h: again.h });
      const x = await checkExported(exp2, postChain.genesis);
      m.export2 = x.detail;
      r.ok(P('reload: the chain re-runs in Node across the reload (no rejection, no alarm)'), x.ok, x.detail);
      if (lastOrder) {
        // the order sent just before the reload: in the chain, a later command of this land than the first order
        const seqs = [];
        for (const b of exp2.blocks) for (const e of b.cmds) if (e.c && e.c.land === orderCmd?.c.land && isOrder(e.c)) seqs.push({ h: b.h, at: e.at, seq: e.c.seq, sigOk: await chainMod.verifyCommand(e.c, e.s, exp2.id) });
        const late = seqs.find((e) => e.seq > (orderCmd?.c.seq ?? Infinity)) || null;
        m.orderAtReload.inChain = late;
        r.ok(P('reload: the order sent just before the reload is in the chain, signed by this land (not lost)'), !!late && late.sigOk && late.at >= lastOrder.tick - TICK_HZ, m.orderAtReload);
      }
    }
    mark('reload');
    cspSeen.push(...await cspOf(page));

    // ---- a second tab on the same world: single-host, then takeover ----
    const page2 = await context.newPage();
    page2.setDefaultTimeout(8000);
    watch(page2, 'tab2');
    await page2.goto(base + '/', { waitUntil: 'load', timeout: 30000 });
    r.ok(P('second tab shows single-host'), await isVisible(page2, 'single-host', 8000));
    r.ok(P('second tab is not in game while the first hosts'), !(await page2.evaluate(() => window.__game?.me?.id != null)));
    await shot(page2, 'single-host');
    const beforeClose = await readState(page);
    const tickClose = (await stats(page)).tick;
    cspSeen.push(...await cspOf(page));
    await page.close({ runBeforeUnload: true });
    const tClose = Date.now();
    const took = await inGame(page2, TAKEOVER_MS);
    m.takeover = { ms: Date.now() - tClose };
    r.ok(P(`second tab takes over within ${TAKEOVER_MS / 1000} s of the first closing`), took, m.takeover);
    page = page2;
    if (took) {
      r.equal(P('single-host gone after takeover'), await visible(page, 'single-host').count(), 0);
      const s2 = await readState(page);
      const t2 = (await stats(page)).tick;
      m.takeover = { ...m.takeover, tickClose, tick: t2, plotId: s2.plotId };
      r.ok(P('takeover: same land, tick not lower'), s2.id === beforeClose.id && s2.plotId === beforeClose.plotId && t2 >= tickClose, m.takeover);
    }
    mark('takeover');
    if (!took) return;

    // ---- key flow: export, forget, import → the SAME land ----
    const beforeKey = await readState(page);
    await page.getByTestId('btn-account').click();
    r.ok(P('btn-account opens the account panel'), await isVisible(page, 'account-panel', 3000) && await isVisible(page, 'panel', 3000));
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), visible(page, 'export-key').first().click()]);
    const keyFile = path.join(shotDir, 'erafaber-identity.json');
    await download.saveAs(keyFile);
    let file = null;
    try { file = JSON.parse(fs.readFileSync(keyFile, 'utf8')); } catch { /* checked below */ }
    r.ok(P('export-key downloads the key file of this land'), download.suggestedFilename() === 'erafaber-identity.json' && file?.publicKey === beforeKey.pub, { name: download.suggestedFilename(), pub: file?.publicKey, want: beforeKey.pub });
    await page.waitForFunction(() => window.__game.account.exported === true, null, { timeout: 3000 }).catch(() => {});
    await page.keyboard.press('Escape');
    r.ok(P('Escape closes the account panel'), await page.getByTestId('account-panel').waitFor({ state: 'hidden', timeout: 3000 }).then(() => true, () => false));
    r.equal(P('no key-warning once the key is exported'), await visible(page, 'key-warning').count(), 0);

    await page.getByTestId('btn-account').click();
    await isVisible(page, 'forget-key', 3000);
    await visible(page, 'forget-key').click();
    r.ok(P('forget-key asks for confirmation'), await isVisible(page, 'confirm-ok', 3000));
    await Promise.all([page.waitForEvent('load', { timeout: 15000 }), visible(page, 'confirm-ok').click()]);
    r.ok(P('after forget-key: the join screen offers start-local-world'), await isVisible(page, 'start-local-world', 10000));
    r.ok(P('after forget-key: not in game'), !(await page.evaluate(() => window.__game?.me?.id != null)));
    const keyless = await page.evaluate(async () => (await import('/identity.js')).storedPublicKey());
    r.ok(P('after forget-key: no key in this browser'), keyless == null, keyless);

    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), visible(page, 'import-key').first().click({ timeout: 5000 })]).catch(() => [null]);
    if (!chooser) await shot(page, 'no-import-key');
    await chooser?.setFiles(keyFile);
    let importedPub = false;
    for (const t0 = Date.now(); !importedPub && Date.now() - t0 < 5000;) {
      importedPub = (await page.evaluate(async () => (await import('/identity.js')).storedPublicKey()).catch(() => null)) === beforeKey.pub;
      if (!importedPub) await page.waitForTimeout(200);
    }
    r.ok(P('import-key on the join screen restores the key'), importedPub);
    await visible(page, 'start-local-world').click({ timeout: 5000 }).catch(() => {});
    const back = await inGame(page, 30000);
    r.ok(P('in game after importing the key'), back);
    if (back) {
      const after = await readState(page);
      m.keyFlow = { before: { id: beforeKey.id, plotId: beforeKey.plotId, pub: beforeKey.pub, units: beforeKey.units.length, stock: beforeKey.stock[item] || 0 },
        after: { id: after.id, plotId: after.plotId, pub: after.pub, units: after.units.length, stock: after.stock[item] || 0 } };
      r.ok(P('importing the key file resumes the SAME land (player id, plot, key)'), after.id === beforeKey.id && after.plotId === beforeKey.plotId && after.pub === beforeKey.pub, m.keyFlow);
      r.ok(P(`after import: ${item} not lower`), (after.stock[item] || 0) >= (beforeKey.stock[item] || 0), m.keyFlow);
      r.equal(P('after import: no key-warning (the imported key counts as saved)'), await visible(page, 'key-warning').count(), 0);
      await shot(page, 'imported');
    }
    mark('keyFlow');
    cspSeen.push(...await cspOf(page));
    for (const id of ['chain-alarm', 'chain-discarded']) if (await visible(page, id).count()) chainNotices.push(id);
    if ((await chainView(page)).alarms) chainNotices.push(`alarms ${(await chainView(page)).alarms}`);
  } finally {
    await context.close().catch(() => {});
  }
  // ---- identity module in this engine (lib/identity-browser.mjs) ----
  const { server, base: idBase } = await staticServer();
  try {
    const log = await checkIdentity(browser, idBase);
    r.ok(P(`identity.js checks (${log.length})`), true);
  } catch (e) {
    r.ok(P('identity.js checks'), false, e.message);
  } finally { server.close(); }
  mark('identity');

  m.problems = problems.slice(0, 15);
  m.chainAlarms = chainNotices;
  r.equal(P('no chain-alarm or chain-discarded notice in normal play (one tab keeping the World)'), chainNotices, []);
  m.csp = cspSeen.slice(0, 10);
  r.equal(P('console errors, page errors, failed requests'), problems.length, 0);
  r.equal(P('CSP violations'), cspSeen.length + problems.filter((p) => / csp: /.test(p)).length, 0);
  // also what lets this scenario run beside `helper` and `ai-world`, which hold those ports (run.mjs LOCKS)
  r.equal(P('the page opens no socket to the AI helper\'s ports: "Link my AI" was not clicked'), helperSockets, []);
}

/**
 * A world saved by the site before chains (PRE_CHAIN_REF, built from git), seen by the new build on
 * the same origin. The site has only the World now (one-world, NOTES.md "One World on the site"): the
 * solo world is not opened; it is kept in this browser untouched and offered as a file (solo-kept,
 * solo-download): the file holds the same land and stock, the save is still in IndexedDB unchanged,
 * zero console errors on the new site.
 */
async function legacySave(r, browser, newDist) {
  const P = (s) => `legacy save: ${s}`;
  const m = {};
  r.metric('legacy', m);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-old-site-'));
  let srv = null;
  const context = await browser.newContext({ viewport: VIEWPORT, acceptDownloads: true });
  try {
    try {
      execFileSync('sh', ['-c', `git -C "${ROOT}" archive ${PRE_CHAIN_REF} client sim scripts/build-site.mjs | tar -x -C "${tmp}"`], { stdio: 'pipe' });
      fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'dir');
      execFileSync(process.execPath, [path.join(tmp, 'scripts/build-site.mjs'), '--out', path.join(tmp, 'dist')], { cwd: tmp, stdio: 'pipe' });
      r.ok(P(`the site of ${PRE_CHAIN_REF} (before chains) builds from git`), true);
    } catch (e) {
      r.ok(P(`the site of ${PRE_CHAIN_REF} (before chains) builds from git`), false, String(e.stderr || e.message).slice(0, 300));
      return;
    }
    await context.addInitScript(() => { try { localStorage.setItem('erafaber.helpSeen', '1'); } catch {} });
    srv = await serveSite(path.join(tmp, 'dist'));
    const base = srv.base;
    m.base = base;
    let page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(base + '/', { waitUntil: 'load', timeout: 30000 });
    await page.getByTestId('join-name').fill('Legacy');
    await visible(page, 'start-local-world').click();
    if (!r.ok(P('a world starts on the old site'), await inGame(page))) return;
    await page.waitForTimeout(3000);
    const old = await readState(page);
    r.ok(P('the old site has no chain hook'), await page.evaluate(() => window.__game.chain === undefined));
    await page.close({ runBeforeUnload: true });
    // what it left in IndexedDB (client/idb-storage.js of that commit: erafaber-worlds / saves / world:<id> = {v: 1, text})
    const reader = await context.newPage();
    await reader.goto(base + '/no-such-page', { timeout: 30000 }).catch(() => {});
    const saved = await reader.evaluate(() => new Promise((res, rej) => {
      const q = indexedDB.open('erafaber-worlds');
      q.onerror = () => rej(q.error);
      q.onsuccess = () => {
        const db = q.result, tx = db.transaction('saves', 'readonly'), st = tx.objectStore('saves');
        const keys = st.getAllKeys(), vals = st.getAll();
        tx.oncomplete = () => { res(keys.result.map((k, i) => ({ k: String(k), v: vals.result[i] }))); db.close(); };
      };
    }));
    await reader.close();
    const entry = saved.find((x) => /^world:[0-9a-f]+$/.test(x.k) && x.v?.v === 1 && typeof x.v.text === 'string');
    m.saved = saved.map((x) => x.k);
    if (!r.ok(P('the old site saved its world (a v1 save in IndexedDB)'), !!entry, m.saved)) return;
    const oldWorld = JSON.parse(entry.v.text);
    const oldP = oldWorld.players.find((p) => p.pub === old.pub);
    m.old = { id: old.id, plotId: old.plotId, tick: oldWorld.tick, stock: oldP?.stock, units: old.units.length };

    // the new build, same origin (same port): IndexedDB and the key are the old site's
    const port = Number(new URL(base).port);
    const exited = new Promise((res) => srv.child.once('exit', res));
    srv.child.kill();
    await exited;
    srv = await serveSite(newDist, port, ['--relay']);
    const problems = [];
    page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('console', (msg) => { if (msg.type() === 'error') problems.push(`console: ${msg.text()}`); });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('response', (res) => { if (res.status() >= 400) problems.push(`HTTP ${res.status()}: ${res.url()}`); });
    page.on('worker', (w) => w.on?.('console', (msg) => { if (msg.type() === 'error') problems.push(`worker console: ${msg.text()}`); }));
    await page.goto(base + '/', { waitUntil: 'load', timeout: 30000 });
    // the site has only the World now (one-world): the solo world is kept in this browser, untouched, and
    // offered as a file; the page does not open it and does not enter the World by itself
    r.ok(P('the new site says the solo world is kept (solo-kept) and does not open it or enter the World by itself'), await isVisible(page, 'solo-kept', 10000) && !(await inGame(page, 4000)));
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), visible(page, 'solo-download').first().click()]).catch((e) => [null, e]);
    let file = null;
    if (download) { const f = path.join(tmp, 'solo.json'); await download.saveAs(f); try { file = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* checked */ } }
    const fileWorld = (() => { try { return JSON.parse(file.head.text); } catch { return null; } })();
    const fp = fileWorld?.players?.find((p) => p.pub === old.pub);
    m.download = { name: download?.suggestedFilename?.(), format: file?.format, worldId: file?.worldId, tick: fileWorld?.tick, player: fp && { id: fp.id, plotId: fp.plotId } };
    r.ok(P('solo-download gives the saved solo world as a file: same land (player id, plot, key), the saved tick'), !!fp && fp.id === old.id && fp.plotId === old.plotId && fileWorld.tick >= oldWorld.tick && file.worldId === entry.k.slice('world:'.length), m.download);
    const items = new Set([...Object.keys(oldP?.stock || {}), ...Object.keys(fp?.stock || {})]);
    const off = [...items].filter((k) => Math.abs((fp?.stock?.[k] || 0) - (oldP?.stock?.[k] || 0)) > 3);
    r.ok(P('the file holds the saved stock (each item within 3)'), !!fp && !!oldP && off.length === 0, { off, saved: oldP?.stock, file: fp?.stock });
    await page.close();
    // the save itself is still in IndexedDB, unchanged
    const reader2 = await context.newPage();
    await reader2.goto(base + '/no-such-page', { timeout: 30000 }).catch(() => {});
    const still = await reader2.evaluate((k) => new Promise((res) => {
      const q = indexedDB.open('erafaber-worlds');
      q.onerror = () => res(null);
      q.onsuccess = () => { const db = q.result; const g = db.transaction('saves', 'readonly').objectStore('saves').get(k); g.onsuccess = () => { res(g.result ?? null); db.close(); }; g.onerror = () => res(null); };
    }), entry.k);
    await reader2.close();
    r.ok(P('the solo save is still in IndexedDB, unchanged (nothing deletes it)'), !!still && still.text === entry.v.text);
    m.problems = problems.filter((p) => !/HTTP 404: .*no-such-page/.test(p)).slice(0, 10);
    r.equal(P('console errors, page errors, HTTP >= 400 on the new site'), m.problems.length, 0);
  } finally {
    await context.close().catch(() => {});
    srv?.child.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export async function run(ctx) {
  const r = new Report();
  let pw;
  try { pw = await import('playwright-core'); } catch (e) {
    r.ok('playwright-core is installed (npm install)', false, e.message);
    return r.result();
  }
  const outDir = ctx?.outDir || path.join(os.tmpdir(), 'erafaber-verify');
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-site-'));
  let srv = null;
  try {
    try { buildSite(dist, ['--dev-founding']); r.ok('build:site into a temporary folder (--dev-founding: a tab may found the World)', true); } catch (e) {
      r.ok('build:site into a temporary folder', false, String(e.stderr || e.message).slice(0, 400));
      return r.result();
    }
    srv = await serveSite(dist, 0, ['--relay']);
    const health = await fetch(srv.base + '/api/health').then((x) => x.status, () => 0);
    r.equal('the static server has no /api/health', health, 404);
    const head = await fetch(srv.base + '/');
    r.ok('index served with a CSP header', /script-src 'self'/.test(head.headers.get('content-security-policy') || ''));
    r.metric('base', srv.base);
    const engines = [];
    r.metric('engines', engines);

    // Chromium: required
    let chromium = null;
    if (engineOn('chromium')) try { chromium = await launch(pw.chromium); } catch (e) { r.ok('a cached Chromium starts', false, e.message); }
    if (chromium) {
      engines.push(`chromium ${chromium.browser.version()}`);
      try {
        await playSite(r, 'chromium', chromium.browser, srv.base, outDir);
        await legacySave(r, chromium.browser, dist);
      } finally { await chromium.browser.close(); }
    }
    // Firefox: when cached
    let firefox = null;
    if (engineOn('firefox')) try { firefox = await pw.firefox.launch({ headless: true }); } catch (e) { r.metric('firefox', `skipped: ${String(e.message).split('\n')[0]}`); }
    if (firefox) {
      engines.push(`firefox ${firefox.version()}`);
      try { await playSite(r, 'firefox', firefox, srv.base, outDir); } finally { await firefox.close(); }
    }
  } finally {
    srv?.child.kill();
    fs.rmSync(dist, { recursive: true, force: true });
  }
  return r.result();
}
