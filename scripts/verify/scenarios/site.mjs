// (9) The static site plays a whole solo game with no server (stage 2, "solo-in-browser" and
// "identity"). Builds the site into a temporary folder (scripts/build-site.mjs --out), serves it
// with scripts/serve-site.mjs (same headers and CSP as Cloudflare Pages) on a free port, and in
// Chromium (required) and Firefox (when cached):
//   start a world in the tab, select a settler and give a gather order by canvas clicks, the stock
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
import { Report } from '../lib/check.mjs';
import { launch } from './browser.mjs';
import { checkIdentity, staticServer } from '../lib/identity-browser.mjs';

export const name = 'site';
export const description = 'Static site (build + serve-site), world in the tab: gather, real time, catch-up, reload, single host, key flow, ai-local; Chromium + Firefox';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const VIEWPORT = { width: 1400, height: 860 };
const TICK_HZ = 10;
// thresholds
const RATE_TOL = 0.10;          // worker ticks per wall second within ±10% of TICK_HZ
const RATE_WINDOW_MS = 10000;   // measured over at least this long
const STALL_MS = 8000;          // worker blocked this long (a frozen tab)
const CATCHUP_MAX_MS = 2000;    // back on time within this after the stall
const PAGE_GAP_MAX_MS = 250;    // longest main-thread gap of the page during the stall and catch-up
const SLICE_MAX_MS = 50;        // longest worker slice while catching up (NOTES: 12 ms + one chunk)
const STOCK_RISE_MS = 30000;    // the gathered item rises within this
const TAKEOVER_MS = 10000;      // the second tab hosts the world within this after the first closes

const visible = (page, id) => page.getByTestId(id).filter({ visible: true });
const isVisible = (page, id, timeout = 8000) => visible(page, id).first().waitFor({ state: 'visible', timeout }).then(() => true, () => false);

export function buildSite(dir) {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-site.mjs'), '--out', dir], { cwd: ROOT, stdio: 'pipe' });
}

export function serveSite(dir) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'scripts/serve-site.mjs'), '--port', '0', '--dir', dir], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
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
  };
  const cspOf = async (page) => { try { return await page.evaluate(() => window.__csp || []); } catch { return []; } };
  const cspSeen = [];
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
    await page.goto(base + '/', { waitUntil: 'load' });
    r.ok(P('start-local-world shown on the static site'), await isVisible(page, 'start-local-world', 10000));
    r.equal(P('join-button hidden on the static site'), await visible(page, 'join-button').count(), 0);
    await page.getByTestId('join-name').fill(`Site${engine.slice(0, 2)}`);
    await visible(page, 'start-local-world').click();
    const joined = await inGame(page);
    r.ok(P('in game after start-local-world'), joined);
    mark('joined');
    if (!joined) { await shot(page, 'join-failed'); return; }
    r.ok(P('stock-panel visible'), await isVisible(page, 'stock-panel'));
    const first = await readState(page);
    r.equal(P('mode is static (from site-config.js)'), first.mode, 'static');
    const st0 = await stats(page);
    r.ok(P('worker hosts the world (local.stats)'), st0 && Number.isFinite(st0.tick), st0);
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
    const rate0 = { t: Date.now(), s: await stats(page), units: (await readState(page)).units };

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
    const rate1 = { t: Date.now(), s: await stats(page), units: (await readState(page)).units };
    const rate = (rate1.s.tick - rate0.s.tick) / ((rate1.t - rate0.t) / 1000) / TICK_HZ;
    m.realtime = { ticks: rate1.s.tick - rate0.s.tick, seconds: (rate1.t - rate0.t) / 1000, ratio: +rate.toFixed(3) };
    r.ok(P(`worker ticks at real time (ratio within 1 ± ${RATE_TOL})`), Math.abs(rate - 1) <= RATE_TOL, m.realtime);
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
    let sAfter = await stats(page), tCaught = Date.now();
    while (sAfter.behind >= 2 && Date.now() - tReply < 5000) { await page.waitForTimeout(50); sAfter = await stats(page); tCaught = Date.now(); }
    const gap = await page.evaluate(() => { clearInterval(window.__gapTimer); return window.__gap.max; });
    const expected = (tCaught - tStall) / 1000 * TICK_HZ;
    const got = sAfter.tick - sBefore.tick;
    m.stall = { stallMs: STALL_MS, replyMs: tReply - tStall, catchUpMs: tCaught - tReply, ticks: got, expected: Math.round(expected),
      behind: sAfter.behind, dropped: sAfter.dropped, maxSliceMs: sAfter.maxSliceMs, catchUpTicks: sAfter.catchUpTicks, pageGapMs: Math.round(gap) };
    r.ok(P(`worker back on time within ${CATCHUP_MAX_MS} ms after a ${STALL_MS} ms stall`), sAfter.behind < 2 && tCaught - tReply <= CATCHUP_MAX_MS, m.stall);
    r.ok(P('no game time lost in the catch-up (ticks within 10% of wall time, none dropped)'), Math.abs(got - expected) <= expected * 0.1 + 3 && sAfter.dropped === 0, m.stall);
    r.ok(P('catch-up ran as bulk ticks'), sAfter.catchUpTicks > (sBefore.catchUpTicks || 0), m.stall);
    r.atMost(P('longest worker slice ms'), sAfter.maxSliceMs, SLICE_MAX_MS);
    r.atMost(P('longest page main-thread gap during stall and catch-up ms'), Math.round(gap), PAGE_GAP_MAX_MS);
    mark('stall');

    // ---- reload: same land, stock not lower, same units, tick not lower ----
    const pre = await readState(page);
    const preTick = (await stats(page)).tick;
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
    }
    mark('reload');
    cspSeen.push(...await cspOf(page));

    // ---- a second tab on the same world: single-host, then takeover ----
    const page2 = await context.newPage();
    page2.setDefaultTimeout(8000);
    watch(page2, 'tab2');
    await page2.goto(base + '/', { waitUntil: 'load' });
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

    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), visible(page, 'import-key').first().click()]);
    await chooser.setFiles(keyFile);
    let importedPub = false;
    for (const t0 = Date.now(); !importedPub && Date.now() - t0 < 5000;) {
      importedPub = (await page.evaluate(async () => (await import('/identity.js')).storedPublicKey()).catch(() => null)) === beforeKey.pub;
      if (!importedPub) await page.waitForTimeout(200);
    }
    r.ok(P('import-key on the join screen restores the key'), importedPub);
    await visible(page, 'start-local-world').click();
    const back = await inGame(page);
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
  m.csp = cspSeen.slice(0, 10);
  r.equal(P('console errors, page errors, failed requests'), problems.length, 0);
  r.equal(P('CSP violations'), cspSeen.length + problems.filter((p) => / csp: /.test(p)).length, 0);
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
    try { buildSite(dist); r.ok('build:site into a temporary folder', true); } catch (e) {
      r.ok('build:site into a temporary folder', false, String(e.stderr || e.message).slice(0, 400));
      return r.result();
    }
    srv = await serveSite(dist);
    const health = await fetch(srv.base + '/api/health').then((x) => x.status, () => 0);
    r.equal('the static server has no /api/health', health, 404);
    const head = await fetch(srv.base + '/');
    r.ok('index served with a CSP header', /script-src 'self'/.test(head.headers.get('content-security-policy') || ''));
    r.metric('base', srv.base);
    const engines = [];
    r.metric('engines', engines);

    // Chromium: required
    let chromium = null;
    try { chromium = await launch(pw.chromium); } catch (e) { r.ok('a cached Chromium starts', false, e.message); }
    if (chromium) {
      engines.push(`chromium ${chromium.browser.version()}`);
      try { await playSite(r, 'chromium', chromium.browser, srv.base, outDir); } finally { await chromium.browser.close(); }
    }
    // Firefox: when cached
    let firefox = null;
    try { firefox = await pw.firefox.launch({ headless: true }); } catch (e) { r.metric('firefox', `skipped: ${String(e.message).split('\n')[0]}`); }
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
