// (15) The World on the static site (stage 2 "one-world"): browser tabs of the site, served by the
// project's Worker in wrangler local mode (cloud/dev.mjs startCloudDev), keep ONE World through its
// same-origin relay, with a local scripts/dev-relay.mjs as the reserve.
//
// The scenario's site is built from a copy of the sources with two changes, both test scaffolding of
// the kind lib/world-proc.mjs adds to scripts/world-node.mjs: client/site-config.js has a test World's
// seed (test speed-ups never run on the site's World; the Worker checks the proof of work against the
// genesis it serves), and client/world-host.js passes `testOnly` to its WorldNode (TEST_ONLY below: a
// new land every 0.5 s of world time instead of 10 min, so three tabs get lands within the run; a
// shorter find wait, snapshot budget and returner hold, so the steps fit in minutes). Every other
// number and every path is the product's. A low proof-of-work difficulty (--work-bits).
//
// Node part (also with --no-browser): the founding build (--dev-founding) says worldFounding true, the
// pinned build false with the pin; the switch changes no header (the two _headers are equal); served
// connect-src = 'self' + the reserve + the helper; the default production build: worldFounding false,
// no pin, the public reserve and its CSP; a --dev-founding build without relays named drops the public
// reserve (and its hosts from the CSP); serve-site --relay serves a founding site-config.js.
//
// Browser part (Chromium required, Firefox when cached), each engine on a World of its own; every
// browser context is one player (its own key and IndexedDB) and shows the Worker its own address
// (CF-Connecting-IP, as lib/world-proc.mjs does for node processes):
//   1. Tab A on the founding site: the test-phase facts before joining; "Enter the World"; waiting,
//      "not founded", "found the World" → confirm → its result; A gets a land and keeps the World.
//   2. The site is rebuilt with that block 1 pinned and the Worker restarted on it (same origin); A
//      reloads: same land, its chain from IndexedDB, the pin.
//   3. Tabs B and C (other identities) join: syncing (with progress) then live, each a land by the draw
//      (the keeper's draw signature checked in Node, plot = drawPlot), distinct plots, every tab sees the
//      three lands owned.
//   4. An order given in B (the page's own connection) is seen in A and C and is in the chain, signed by
//      B's key; every tab has the same block (hash and state digest) at a common height, no alarm, and
//      each tab's exported chain re-runs in Node with the World's policy.
//   5. The keeper's tab closes: another takes over within the bound; the World goes on (an order of a
//      remaining tab in the chain, one chain).
//   6. A follower reloads: same land, the chain kept from IndexedDB (its block at the old head
//      unchanged), the missed blocks re-run (no snapshot), no set-aside.
//   7. Tab E sees only the reserve (its site-config.js routed with no own relay): the address notice
//      (world-relay reserve); the keeper's tab shows the bridge notice; E reaches the World.
//   8. Every tab closes (the keeper last); a fresh tab D waits ("asleep", no founding, no "not
//      founded"), its reserve notice; it founds nothing.
//   9. A stranger process (lib/world-stranger.mjs, through lib/world-proc.mjs) sends rosters of the
//      pinned World far ahead and answers `notKept`; the last holder's tab reopens: catching up (held),
//      then "too far behind" in the playerMayStartOver form next to "start over", and it does NOT start
//      over: after the hold it wakes the World from its chain (same block at its old head) and D joins.
//  10. "Start over" in that tab while D holds the World: cancel changes nothing; confirm → result, the
//      set-aside shown (kind startOver), the land back by a snapshot.
//  11. D closes; the tab starts over alone: it waits (nobody holds the World), "take my set-aside World
//      back" → confirm → result, it keeps the World again from that chain, same land.
//  Throughout: no WebRTC global in pages and workers, zero console errors (except the browser's
//  WebSocket errors to the Worker while the scenario restarts it), page errors, failed requests, HTTP
//  >= 400, CSP violations; network log: the Worker's origin, its /relay and the reserve relay only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Report, sleep, engineOn } from '../lib/check.mjs';
import { launch } from './browser.mjs';
import { startDevRelay } from '../../dev-relay.mjs';
import { startCloudDev } from '../../../cloud/dev.mjs';
import { RELAY_PATH } from '../../../cloud/relay-config.js';
import { DEFAULT_RELAYS } from '../../../client/relay-link.js';
import { SITE as SOURCE_SITE } from '../../../client/site-config.js';
import { TEST_PHASE_FACTS, WAITING_WHY, NOT_FOUNDED_WHY, WORLD_NODE, worldGenesis } from '../../../sim/world-node.js';
import { worldPolicy, drawPlot } from '../../../sim/world-chain.js';
import * as chainMod from '../../../sim/chain.js';
import { World } from '../../../sim/world.js';
import { plotOrigin } from '../../../sim/config.js';

export const name = 'one-world';
export const description = 'The World on the site (local Worker): found, pin, three tabs join by the draw, orders, one state, keeper closed, reload, reserve notice, sleep and wake, a stranger\'s notKept, start over, take back; Chromium + Firefox';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const PRELOAD = path.join(ROOT, 'scripts/verify/lib/world-proc.mjs');
const STRANGER = path.join(ROOT, 'scripts/verify/lib/world-stranger.mjs');
const VIEWPORT = { width: 1000, height: 640 };
const TEST_SEED = 7;            // a test World: never the site's
const BITS = 12;                // the scenario site's proof-of-work difficulty (--work-bits)
// the test speed-ups the copy's client/world-host.js gives its WorldNode (sim/world-node.js testOnly)
const TEST_ONLY = { landIntervalTicks: 5, findWaitMs: 3000, snapEveryMs: 2000, snapPerAskerMs: 8000, backWaitMs: 3000, holdMs: 12000 };
const HELPER = ['ws://127.0.0.1:*', 'ws://localhost:*'];
// thresholds
const START_MS = 60000;         // the local Worker answers within this
const LOAD_MS = 45000;          // a page shows its join screen within this (start-up, not measured)
const WAITING_MS = 30000;       // a tab that finds nobody is waiting within this (find wait 3 s, then as long on the reserve)
const FOUND_MS = 15000;         // "found the World": a land within this of the confirmation
const RESUME_MS = 30000;        // a reloaded or reopened tab plays its land again within this
const JOIN_MS = 60000;          // a newcomer syncs and holds a land within this
const ORDER_MS = 5000;          // an order is seen in the other tabs and in a block within this
const ONE_CHAIN_MS = 20000;     // every tab at a common height with one block within this
const TAKEOVER_SLACK_MS = 2500; // takeover within SILENCE_MS + rank x RANK_STEP_MS + this of the keeper closing
const NOTICE_MS = 25000;        // a notice the node's state calls for is shown within this
const QUIET_MS = 6000;          // a waiting tab is watched this long more: it founds nothing
const TOO_FAR_MS = 30000;       // the reopened holder reports "too far behind" (stranger only) within this
const WAKE_MS = TEST_ONLY.holdMs + 20000;   // ... and keeps the World again within this (the hold, then the takeover)

const visible = (page, id) => page.getByTestId(id).filter({ visible: true });
const shown = (page, id) => visible(page, id).count().then((n) => n > 0, () => false);
const attr = (page, id, a) => page.getByTestId(id).first().getAttribute(a).catch(() => null);
const connectSrc = (csp) => ((/(?:^|;)\s*connect-src\s+([^;]*)/.exec(csp || '') || [])[1] || '').trim().split(/\s+/).filter(Boolean);
const sameSet = (a, b) => a.length === b.length && [...a].sort().join(' ') === [...b].sort().join(' ');
const originOf = (u) => { const x = new URL(u); return `${x.protocol}//${x.host}`; };
const headersCsp = (dir) => (/Content-Security-Policy:\s*(.*)/.exec(fs.readFileSync(path.join(dir, '_headers'), 'utf8')) || [])[1];

/** scripts/build-site.mjs (of `root`) into `out`; → {status, stderr, stdout}. */
export function build(out, args = [], root = ROOT) {
  const env = { ...process.env };
  for (const k of ['ERAFABER_OWN_RELAYS', 'ERAFABER_RESERVE_RELAYS', 'ERAFABER_WORK_BITS', 'ERAFABER_DEV_FOUNDING']) delete env[k];
  const res = spawnSync(process.execPath, [path.join(root, 'scripts/build-site.mjs'), '--out', out, ...args], { cwd: root, env, encoding: 'utf8' });
  return { status: res.status, stderr: res.stderr || '', stdout: res.stdout || '' };
}
export const siteOf = async (dir) => (await import(`${pathToFileURL(path.join(dir, 'site-config.js')).href}?v=${Date.now()}`)).SITE;

// ---------- the page's World ----------

const info = (page) => page.evaluate(() => { const i = window.__game?.world?.info; return i ? JSON.parse(JSON.stringify(i)) : null; }).catch(() => null);
const wait = (page, fn, arg, timeout) => page.waitForFunction(fn, arg, { timeout, polling: 150 }).then(() => true, () => false);
/** The tab plays its land: the World holds one for its key, the HUD is up, the page is connected as that player. */
const playing = (page, timeout) => wait(page, () => {
  const g = window.__game, i = g?.world?.info;
  return !!i && i.phase === 'live' && !!i.land && g.me.id != null && !!g.land && !g.world.watching && !document.getElementById('hud')?.classList.contains('hidden');
}, null, timeout);
const phaseIs = (page, phase, timeout) => wait(page, (p) => window.__game?.world?.info?.phase === p, phase, timeout);
const roleIs = (page, role, timeout) => wait(page, (r) => window.__game?.world?.info?.role === r, role, timeout);
const exportChain = (page) => page.evaluate(() => window.__game.chain.exportBlocks()).catch(() => null);
const me = (page) => page.evaluate(() => ({ id: window.__game.me.id, plotId: window.__game.me.plotId, pub: window.__game.account?.pub ?? null })).catch(() => null);
const blockAt = (exp, h) => (exp?.blocks || []).find((b) => b.h === h) || null;
const factsOf = (page) => page.evaluate(() => {
  const el = [...document.querySelectorAll('[data-testid="world-facts"]')].filter((e) => e.getClientRects().length > 0);
  return el.map((e) => [...e.querySelectorAll('li')].map((li) => li.textContent.trim()));
}).catch(() => []);
const dismissKeyWarning = async (page) => { if (await shown(page, 'key-later')) await visible(page, 'key-later').first().click().catch(() => {}); };
/** Opens "About the World" (world-more) when it is closed. */
const openMore = async (page) => {
  const open = await page.evaluate(() => document.querySelector('[data-testid="world-more"]')?.parentElement?.open === true).catch(() => false);
  if (!open) await visible(page, 'world-more').first().click();
};
/** Clicks a choice of the World panel and answers its confirmation (ok or cancel). */
async function choose(page, id, answer = 'ok') {
  if (!(await shown(page, id))) await openMore(page).catch(() => {});
  await visible(page, id).first().click();
  const asked = await visible(page, `confirm-${answer}`).first().waitFor({ timeout: 5000 }).then(() => true, () => false);
  if (asked) await visible(page, `confirm-${answer}`).first().click();
  return asked;
}
/** The result element of a choice once it says done or not: → {ok: 'true' | 'false' | null} */
const resultOf = async (page, id, timeout = 20000) => {
  await wait(page, (t) => { const e = document.querySelector(`[data-testid="${t}"]`); return !!e && e.getClientRects().length > 0 && (e.dataset.ok === 'true' || e.dataset.ok === 'false'); }, id, timeout);
  return attr(page, id, 'data-ok');
};

/** Claims in an exported World chain, in order: the keeper's draw signature checked and the plot drawn. */
async function claimsIn(exp, gid, seed, ownedBefore) {
  const plots = new World({ seed }).plots.map((p) => ({ id: p.id, ownerId: ownedBefore.includes(p.id) ? 'x' : null }));
  const out = [];
  for (const b of exp?.blocks || []) {
    for (const e of b.cmds) {
      if (!e.c || e.c.k !== 'claim') continue;
      const sigOk = typeof e.d === 'string' && await chainMod.verifySig(b.keeper, e.d, chainMod.drawText(gid, e.s));
      const drawn = typeof e.d === 'string' ? drawPlot({ plots }, e.d) : null;
      if (Number.isInteger(drawn) && drawn >= 0) plots.find((p) => p.id === drawn).ownerId = 'x';
      out.push({ land: e.c.land, h: b.h, keeper: b.keeper, sigOk, drawn });
    }
  }
  return out;
}

/** An exported World chain re-run in Node (the World's policy with the scenario's test numbers). */
async function replays(exp, seed) {
  if (!exp) return { ok: false, detail: 'no export' };
  try {
    const { node, results, alarms } = await chainMod.replayChain(exp, { makeWorld: () => new World({ seed }), now: () => Date.now(), policy: worldPolicy({ testOnly: { landIntervalTicks: TEST_ONLY.landIntervalTicks } }) });
    const bad = results.find((x) => !x.ok) || null;
    const last = exp.blocks[exp.blocks.length - 1];
    return { ok: !bad && alarms.length === 0 && (!last || node.head.hash === last.hash), detail: { base: exp.base.height, blocks: exp.blocks.length, bad, alarms: alarms.length } };
  } catch (e) { return { ok: false, detail: String(e.message || e) }; }
}

// ---------- the stranger process ----------

function startStranger(x, { pin }) {
  const env = { ...process.env,
    ERAFABER_VERIFY_WORLD: JSON.stringify({ address: '10.66.6.6', workerOrigin: x.ownWs.replace(/\/relay$/, '') }),
    ERAFABER_VERIFY_STRANGER: JSON.stringify({ relay: x.ownWs, genesis: x.site.genesis, pin, bits: BITS, everyMs: 1000 }) };
  const proc = spawn(process.execPath, ['--import', PRELOAD, STRANGER], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  const s = { proc, lines: [], err: '', calls: new Map(), seq: 0, exited: false };
  let buf = '';
  proc.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); try { s.lines.push(JSON.parse(l)); } catch { /* not JSON */ } } });
  proc.stderr.on('data', (d) => { s.err = (s.err + d).slice(-4000); });
  proc.on('message', (m) => { const c = s.calls.get(m?.id); if (c) { s.calls.delete(m.id); c(m.value); } });
  s.exit = new Promise((resolve) => proc.on('exit', () => { s.exited = true; resolve(); }));
  s.ask = (op) => new Promise((resolve) => {
    if (s.exited) { resolve(null); return; }
    const id = ++s.seq;
    const t = setTimeout(() => { s.calls.delete(id); resolve(null); }, 5000);
    s.calls.set(id, (v) => { clearTimeout(t); resolve(v); });
    try { proc.send({ id, op }); } catch { clearTimeout(t); resolve(null); }
  });
  s.ready = async (ms) => { for (const end = Date.now() + ms; Date.now() < end && !s.exited; await sleep(100)) if (s.lines.some((l) => l.ready)) return s.lines.find((l) => l.ready); return null; };
  s.stop = async () => { if (s.exited) return; try { proc.kill('SIGTERM'); } catch { /* gone */ } await Promise.race([s.exit, sleep(5000)]); if (!s.exited) { try { proc.kill('SIGKILL'); } catch { /* gone */ } } };
  x.procs.push(s);
  return s;
}

// ---------- one engine ----------

async function playWorld(r, engine, browser, x) {
  const P = (s) => `${engine}: ${s}`;
  const m = {};
  r.metric(engine, m);
  const shotDir = path.join(x.outDir, `one-world-${engine}`);
  fs.mkdirSync(shotDir, { recursive: true });
  const base = x.dev.url;
  const ownWs = x.ownWs;
  const resUrl = x.reserve.url.replace(/\/$/, '');
  const problems = [];
  const ignored = [];
  const network = [];
  const cspSeen = [];
  const rtc = [];
  const contexts = new Map();   // player -> {context, page, label}
  let workerDown = false;
  let n = 0;
  const shot = (page, label) => page.screenshot({ path: path.join(shotDir, `${String(++n).padStart(2, '0')}-${label}.png`) }).catch(() => {});
  const T0 = Date.now();
  const timings = {};
  m.timingsS = timings;
  const mark = (k) => { timings[k] = +((Date.now() - T0) / 1000).toFixed(1); };
  const addr = (k) => `10.${engine === 'chromium' ? 41 : 42}.${k.charCodeAt(0)}.1`;

  const onConsole = (label, where) => (msg) => {
    const t = msg.text();
    if (msg.type() === 'error') {
      if (workerDown && t.includes(ownWs.replace(/^ws/, '')) ) { ignored.push(`${label}${where}: ${t.slice(0, 160)}`); return; }
      problems.push(`${label}${where} console: ${t.slice(0, 300)}`);
    } else if (/content[- ]security[- ]policy/i.test(t)) problems.push(`${label}${where} csp: ${t.slice(0, 300)}`);
  };
  /** The tab of player `k` (its own context: key, IndexedDB, address), a new page on the site. */
  async function tab(k, { routeConfig = null } = {}) {
    let c = contexts.get(k);
    if (!c) {
      const context = await browser.newContext({ viewport: VIEWPORT, extraHTTPHeaders: { 'CF-Connecting-IP': addr(k) } });
      await context.addInitScript(() => {
        try { localStorage.setItem('erafaber.helpSeen', '1'); } catch {}
        // the scene draws about one frame a second: up to five software-WebGL pages share one machine
        // (at full rate a third Chromium page took 30 s to load); nothing of the World runs on frames
        const raf = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = (cb) => setTimeout(() => raf(cb), 1000);
        window.__csp = [];
        document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
        // the phases and roles the World panel showed, and whether the progress line was up meanwhile
        window.__phases = [];
        const watch = () => {
          const el = document.querySelector('[data-testid="world-phase"]');
          if (!el) { setTimeout(watch, 50); return; }
          const note = () => {
            const pr = document.querySelector('[data-testid="world-progress"]');
            const last = window.__phases[window.__phases.length - 1];
            const cur = { phase: el.dataset.phase || '', role: el.dataset.role || '', progress: !!pr && pr.getClientRects().length > 0 && pr.textContent.length > 0 };
            if (!last || last.phase !== cur.phase || last.role !== cur.role || last.progress !== cur.progress) window.__phases.push(cur);
          };
          new MutationObserver(note).observe(el, { attributes: true });
          const pr = document.querySelector('[data-testid="world-progress"]');
          if (pr) new MutationObserver(note).observe(pr, { attributes: true, childList: true, characterData: true, subtree: true });
          note();
          // every time the catching-up notice is drawn (shown or hidden, held or not): read later, so a check
          // does not depend on polling while a short notice is up
          const bh = document.querySelector('[data-testid="world-behind"]');
          if (bh) {
            const noteB = () => {
              const last = window.__behind[window.__behind.length - 1];
              const cur = { shown: bh.getClientRects().length > 0, held: bh.dataset.held ?? null };
              if (!last || last.shown !== cur.shown || last.held !== cur.held) window.__behind.push({ ...cur, at: Date.now() });
            };
            new MutationObserver(noteB).observe(bh, { attributes: true, childList: true, characterData: true, subtree: true });
            noteB();
          }
        };
        window.__behind = [];
        // the heights the page reached, with the time each arrived (read when an order check fails)
        window.__heights = [];
        setInterval(() => {
          const h = window.__game?.chain?.height;
          const last = window.__heights[window.__heights.length - 1];
          if (typeof h === 'number' && (!last || last.h !== h)) { window.__heights.push({ h, at: Date.now() }); if (window.__heights.length > 400) window.__heights.shift(); }
        }, 50);
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
      });
      if (routeConfig) await context.route('**/site-config.js', routeConfig);
      context.on('request', (req) => network.push({ page: k, kind: 'http', url: req.url(), at: Date.now() }));
      c = { context, page: null, label: k };
      contexts.set(k, c);
    }
    const page = await c.context.newPage();
    page.setDefaultTimeout(10000);
    page.on('console', onConsole(k, ''));
    page.on('pageerror', (e) => problems.push(`${k} pageerror: ${e.message}`));
    page.on('requestfailed', (req) => { if (!/^(blob|data):/.test(req.url())) problems.push(`${k} requestfailed: ${req.url()} ${req.failure()?.errorText || ''}`); });
    page.on('response', (res) => { if (res.status() >= 400) problems.push(`${k} HTTP ${res.status()}: ${res.url()}`); });
    page.on('worker', (w) => w.on?.('console', onConsole(k, ' worker')));
    page.on('websocket', (ws) => network.push({ page: k, kind: 'ws', url: ws.url(), at: Date.now() }));
    const t0 = Date.now();
    await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: LOAD_MS });
    await page.getByTestId('join-name').waitFor({ state: 'attached', timeout: LOAD_MS });
    (m.loadMs ||= {})[k] = Date.now() - t0;
    c.page = page;
    return page;
  }
  const enter = async (page, label) => {
    await page.getByTestId('join-name').fill(`${label}${engine.slice(0, 2)}`);
    // visible first, then force (as ai-world): Chromium's actionability wait on a page that draws one frame
    // a second sometimes did not end within the 10 s default on a loaded machine (the button was there)
    await visible(page, 'start-local-world').first().waitFor({ timeout: LOAD_MS });
    await visible(page, 'start-local-world').first().click({ force: true });
  };
  /** What every check at the end reads from a page before it closes. */
  async function collect(k) {
    const c = contexts.get(k);
    const page = c?.page;
    if (!page || page.isClosed()) return;
    cspSeen.push(...(await page.evaluate(() => window.__csp || []).catch(() => [])).map((y) => `${k}: ${y}`));
    const w = await page.evaluate(async () => ({ page: window.__game?.webrtc?.gone ?? null, removed: window.__game?.webrtc?.removed ?? [], worker: (await window.__game?.local?.stats())?.webrtc?.gone ?? null })).catch(() => null);
    const rtcNames = await page.evaluate(() => Object.getOwnPropertyNames(globalThis).filter((g) => /^(webkit|moz)?RTC[A-Z]/.test(g))).catch(() => ['(could not read)']);
    rtc.push({ tab: k, ...w, names: rtcNames });
  }
  async function close(k, { save = true } = {}) {
    const c = contexts.get(k);
    const page = c?.page;
    if (!page || page.isClosed()) return;
    await collect(k);
    if (save) await page.evaluate(() => window.__game?.local?.save()).catch(() => {});
    await page.close({ runBeforeUnload: true }).catch(() => {});
    c.page = null;
  }
  const pageOf = (k) => contexts.get(k)?.page;
  const live = () => [...contexts.keys()].filter((k) => pageOf(k) && !pageOf(k).isClosed());

  try {
    // ======== 1. the founding site: tab A founds the World ========
    const A = await tab('A');
    const facts0 = await factsOf(A);
    r.ok(P('the test-phase facts are on the join screen before joining (world-facts, one visible: TEST_PHASE_FACTS)'), facts0.length === 1 && JSON.stringify(facts0[0]) === JSON.stringify(TEST_PHASE_FACTS), facts0);
    r.equal(P('join-button hidden on the static site'), await visible(A, 'join-button').count(), 0);
    await enter(A, 'Ann');
    const waitedA = await phaseIs(A, 'waiting', WAITING_MS);
    const iA0 = await info(A);
    m.founding = { phase: iA0?.phase, role: iA0?.role, founding: iA0?.founding, pin: iA0?.pin, why: iA0?.waiting?.why, canFound: await A.evaluate(() => window.__game.world.canFound) };
    r.ok(P(`no pin, founding site: tab A waits (world-phase data-phase/role waiting) within ${WAITING_MS / 1000} s, why = NOT_FOUNDED_WHY, founding 'never'`),
      waitedA && iA0?.role === 'waiting' && iA0?.pin === null && iA0?.founding === 'never' && iA0?.waiting?.why === NOT_FOUNDED_WHY
      && await attr(A, 'world-phase', 'data-phase') === 'waiting' && await attr(A, 'world-phase', 'data-role') === 'waiting', m.founding);
    r.ok(P('world-not-founded and world-found shown (worldFounding true)'), (await shown(A, 'world-not-founded')) && (await shown(A, 'world-found')) && m.founding.canFound === true);
    await shot(A, 'not-founded');
    const askedF = await choose(A, 'world-found');
    const tFound = Date.now();
    const foundOk = await resultOf(A, 'world-found-result', FOUND_MS);
    const landA = await playing(A, FOUND_MS) && await wait(A, () => /^[0-9a-f]{64}$/.test(window.__game.world.info.block1 || ''), null, FOUND_MS);
    m.founding.ms = Date.now() - tFound;
    const iA1 = await info(A);
    const block1 = iA1?.block1 || null;
    m.block1 = block1;
    r.ok(P('"found the World" asks for a confirmation; world-found-result data-ok true'), askedF && foundOk === 'true', { askedF, foundOk });
    r.ok(P(`A holds a land and keeps the World within ${FOUND_MS / 1000} s of the confirmation (world-phase live/keeper)`), landA && iA1?.role === 'keeper'
      && await attr(A, 'world-phase', 'data-role') === 'keeper' && /^[0-9a-f]{64}$/.test(block1 || ''), { ms: m.founding.ms, role: iA1?.role, block1 });
    r.ok(P('after founding: world-found and world-not-founded hidden'), !(await shown(A, 'world-found')) && !(await shown(A, 'world-not-founded')));
    if (!landA || !block1) { await shot(A, 'found-failed'); return; }
    await dismissKeyWarning(A);
    mark('founded');

    // ======== 2. the site rebuilt with block 1 pinned; A reloads ========
    const siteP = path.join(x.tmp, `site-pinned-${engine}`);
    const cfgFile = path.join(x.copy, 'client/site-config.js');
    const cfgSrc = fs.readFileSync(cfgFile, 'utf8');
    fs.writeFileSync(cfgFile, cfgSrc.replace(/worldBlock1:\s*(null|'[0-9a-f]{64}')/, `worldBlock1: '${block1}'`));
    const bP = build(siteP, ['--reserve-relay', x.reserve.url, '--work-bits', String(BITS)], x.copy);
    fs.writeFileSync(cfgFile, cfgSrc);
    const sP = bP.status === 0 ? await siteOf(siteP) : null;
    r.ok(P('the site rebuilt with that block 1 pinned (SITE.worldBlock1 = A\'s block 1, worldFounding false)'), bP.status === 0 && sP?.worldBlock1 === block1 && sP?.worldFounding === false, bP.stderr.slice(0, 300) || { pin: sP?.worldBlock1, founding: sP?.worldFounding });
    r.equal(P('the pinned build\'s _headers equal the founding build\'s (CSP unchanged)'), fs.readFileSync(path.join(siteP, '_headers'), 'utf8'), fs.readFileSync(path.join(x.siteF, '_headers'), 'utf8'));
    if (bP.status !== 0) return;
    const metaA = await me(A);
    const expA0 = await exportChain(A);
    const hA0 = expA0?.blocks?.length ? expA0.blocks[expA0.blocks.length - 1] : null;
    await A.evaluate(() => window.__game.local.save());
    workerDown = true;
    await x.stopWorker();
    try { await x.startWorker(siteP); } catch (e) { r.ok(P('the Worker restarts on the pinned site'), false, e.message); return; }
    await sleep(500);
    workerDown = false;
    await A.reload({ waitUntil: 'load', timeout: LOAD_MS });
    const backA = await playing(A, RESUME_MS);
    const iA2 = await info(A);
    const metaA2 = await me(A);
    const expA1 = await exportChain(A);
    m.pinned = { pin: iA2?.pin, block1: iA2?.block1, height: iA2?.height, before: hA0?.h, counts: iA2?.diag?.counts };
    r.ok(P(`A reloads on the pinned site and plays its land again within ${RESUME_MS / 1000} s (same player, plot, key)`), backA && metaA2?.id === metaA.id && metaA2?.plotId === metaA.plotId && metaA2?.pub === metaA.pub, { metaA, metaA2 });
    r.ok(P('A: info().pin = block1 = the pin; its chain from IndexedDB (same block at its saved head, no snapshot, nothing set aside)'),
      iA2?.pin === block1 && iA2?.block1 === block1 && !!hA0 && blockAt(expA1, hA0.h)?.hash === hA0.hash && iA2?.diag?.counts?.synced === 0 && iA2?.setAside === null, m.pinned);
    await dismissKeyWarning(A);
    mark('pinned');

    // ======== 3. B and C join, lands by the draw ========
    const B = await tab('B');
    const C = await tab('C');
    const tJoin = Date.now();
    await enter(B, 'Bob');
    await enter(C, 'Cid');
    const [landB, landC] = await Promise.all([playing(B, JOIN_MS), playing(C, JOIN_MS)]);
    m.join = { ms: Date.now() - tJoin };
    r.ok(P(`B and C (other identities) sync and hold a land within ${JOIN_MS / 1000} s`), landB && landC, m.join);
    if (!landB || !landC) { await shot(B, 'join-B'); await shot(C, 'join-C'); return; }
    await dismissKeyWarning(B); await dismissKeyWarning(C);
    const phasesB = await B.evaluate(() => window.__phases);
    m.join.phasesB = phasesB;
    r.ok(P('B\'s World panel went through syncing with its progress shown, then live'), phasesB.some((p) => p.phase === 'syncing' && p.progress) && phasesB.some((p) => p.phase === 'live'), phasesB);
    const metas = { A: await me(A), B: await me(B), C: await me(C) };
    m.join.plots = Object.fromEntries(Object.entries(metas).map(([k, v]) => [k, v?.plotId]));
    r.ok(P('three different lands (player ids, plots, keys)'), new Set(Object.values(metas).map((v) => v.plotId)).size === 3 && new Set(Object.values(metas).map((v) => v.pub)).size === 3, metas);
    const iB = await info(B);
    r.ok(P('B and C: the pinned World (block1 = pin), joined by a snapshot (counts.synced 1)'), iB?.block1 === block1 && iB?.diag?.counts?.synced === 1 && (await info(C))?.diag?.counts?.synced === 1, { b1: iB?.block1, synced: iB?.diag?.counts?.synced });
    // the draw: the keeper signed drawText over each claim's signature; the plot is drawPlot of that signature
    await sleep(1500);
    const expAj = await exportChain(A);
    const claims = await claimsIn(expAj, x.gid, TEST_SEED, []);
    m.join.claims = claims.map((c) => ({ land: c.land.slice(0, 8), h: c.h, sigOk: c.sigOk, drawn: c.drawn }));
    m.join.landPlots = Object.fromEntries(await Promise.all(Object.entries({ A, B, C }).map(async ([k, p]) => [k, (await info(p))?.land?.plotId])));
    const cB = claims.find((c) => c.land === metas.B.pub), cC = claims.find((c) => c.land === metas.C.pub);
    r.ok(P('B\'s and C\'s claims are in the chain with the keeper\'s draw signature (checked in Node), each plot = drawPlot of it'),
      !!cB && !!cC && cB.sigOk && cC.sigOk && cB.drawn === metas.B.plotId && cC.drawn === metas.C.plotId, m.join.claims);
    // every tab sees the three lands owned (the scene's plots) and the count
    const owned = [[metas.A.plotId, metas.A.id], [metas.B.plotId, metas.B.id], [metas.C.plotId, metas.C.id]];
    const seeAll = async (page) => wait(page, (list) => list.every(([p, id]) => window.__game.lands.lands.get(p)?.plot?.ownerId === id), owned, 8000);
    const sees = await Promise.all([A, B, C].map(seeAll));
    r.ok(P('every tab sees the three lands owned by their players (the scene\'s plots)'), sees.every(Boolean), sees);
    const taken = await Promise.all([A, B, C].map((p) => attr(p, 'world-lands', 'data-taken')));
    r.ok(P('world-lands: 3 taken of 24 on every tab'), taken.every((t) => Number(t) >= 3) && (await attr(A, 'world-lands', 'data-max')) === '24', taken);
    await shot(B, 'joined-B');
    mark('joined');

    // ======== 4. an order in B, seen everywhere; one state ========
    const unitB = await B.evaluate(() => [...window.__game.units.latest.units.values()].find((u) => u.ownerId === window.__game.me.id && u.kind === 'settler')?.id ?? null);
    const o = plotOrigin(metas.B.plotId);
    const target = { x: o.x + 7, z: o.z + 9 };
    const tOrder = Date.now();
    const sent = unitB !== null && await B.evaluate(({ u, t }) => window.__game.net.send({ t: 'order', unitIds: [u], order: { type: 'move', x: t.x, z: t.z } }), { u: unitB, t: target });
    const seenAt = {};
    const seenOrder = (page, k) => wait(page, ({ u, t }) => { const x = [...window.__game.units.latest.units.values()].find((y) => y.id === u); return x?.order?.type === 'move' && Math.abs(x.order.x - t.x) < 0.01 && Math.abs(x.order.z - t.z) < 0.01; }, { u: unitB, t: target }, ORDER_MS)
      .then((ok) => { if (ok) seenAt[k] = Date.now() - tOrder; return ok; });
    const seen = await Promise.all([[A, 'A'], [B, 'B'], [C, 'C']].map(([p, k]) => seenOrder(p, k)));
    m.order = { unit: unitB, sent, seen, ms: Date.now() - tOrder, seenMs: seenAt };
    // what each tab went through meanwhile (BACKLOG "B's move order ... within 5 s"): branch moves, lost and
    // resent commands, refusals, its role, and when each block arrived (ms after the order was sent)
    m.order.diag = Object.fromEntries(await Promise.all([[A, 'A'], [B, 'B'], [C, 'C']].map(async ([p, k]) => [k, await p.evaluate((t0) => {
      const i = window.__game?.world?.info, c = i?.diag?.counts || {};
      return { role: i?.role, height: i?.height, reorgs: c.reorgs, lostCommands: c.lostCommands, resentCommands: c.resentCommands, lastBranch: i?.lastBranch ?? null, refused: i?.diag?.refused ?? null, out: i?.diag?.out ?? null,
        blocks: (window.__heights || []).filter((y) => y.at >= t0 - 2000).map((y) => [y.h, y.at - t0]) };
    }, tOrder).catch((e) => String(e))])));
    r.ok(P(`B's move order (the page's own connection) is seen on the unit in A, B and C within ${ORDER_MS / 1000} s`), !!sent && seen.every(Boolean), m.order);
    let orderCmd = null;
    for (const t0 = Date.now(); !orderCmd && Date.now() - t0 < ORDER_MS + 3000; await sleep(400)) {
      const exp = await exportChain(B);
      for (const b of exp?.blocks || []) for (const e of b.cmds) {
        if (!orderCmd && e.c && e.c.land === metas.B.pub && e.c.k === 'cmd' && e.c.a?.t === 'order' && (e.c.a.unitIds || []).includes(unitB) && e.c.a.order?.x === target.x) {
          orderCmd = { h: b.h, seq: e.c.seq, sigOk: await chainMod.verifyCommand(e.c, e.s, exp.id) };
        }
      }
    }
    m.order.cmd = orderCmd;
    // when each tab reached the block holding the order (ms after it was sent)
    if (orderCmd) for (const [p, k] of [[A, 'A'], [B, 'B'], [C, 'C']]) {
      const at = await p.evaluate((h) => (window.__heights || []).find((y) => y.h >= h)?.at ?? null, orderCmd.h).catch(() => null);
      if (m.order.diag[k] && typeof m.order.diag[k] === 'object') m.order.diag[k].reachedOrderBlockMs = at === null ? null : at - tOrder;
    }
    r.ok(P('the order is a command of B\'s land in a block, signed by B\'s key (checked in Node)'), !!orderCmd && orderCmd.sigOk, orderCmd);
    // one chain, one state: the same block (hash, state digest) at a common height on every tab, no alarm
    const sameBlock = async (pages, minH) => {
      let got = null;
      for (const t0 = Date.now(); Date.now() - t0 < ONE_CHAIN_MS; await sleep(500)) {
        const exps = await Promise.all(pages.map(exportChain));
        if (exps.some((e) => !e?.blocks?.length)) continue;
        const h = Math.min(...exps.map((e) => e.blocks[e.blocks.length - 1].h));
        if (h < minH) continue;
        const bs = exps.map((e) => blockAt(e, h));
        got = { h, hashes: bs.map((b) => b?.hash?.slice(0, 12)), states: bs.map((b) => b?.state?.slice(0, 12)), exps };
        if (bs.every((b) => b && b.hash === bs[0].hash && b.state === bs[0].state)) return { ...got, ok: true };
      }
      return { ...(got || {}), ok: false };
    };
    const one = await sameBlock([A, B, C], (orderCmd?.h || 0) + 1);
    const alarms = await Promise.all([A, B, C].map((p) => info(p).then((i) => i?.alarms)));
    m.oneState = { h: one.h, hashes: one.hashes, states: one.states, alarms };
    r.ok(P(`one chain and one state: A, B and C hold the same block (hash and state digest) at a common height within ${ONE_CHAIN_MS / 1000} s; no state alarm on any tab`), one.ok && alarms.every((a) => a === 0), m.oneState);
    const rep = await Promise.all((one.exps || []).map((e) => replays(e, TEST_SEED)));
    m.oneState.replays = rep.map((y) => y.detail);
    r.ok(P('each tab\'s exported chain re-runs in Node with the World\'s policy: no rejection, no alarm, the same head'), rep.length === 3 && rep.every((y) => y.ok), m.oneState.replays);
    mark('oneState');

    // ---- a follower draws a walking unit smoothly between blocks (one frame of state a block) ----
    {
      const rolesNow = Object.fromEntries(await Promise.all([['A', A], ['B', B], ['C', C]].map(async ([k, p]) => [k, (await info(p))?.role])));
      const fk = ['C', 'B'].find((k) => rolesNow[k] === 'follower');
      const kk = Object.keys(rolesNow).find((k) => rolesNow[k] === 'keeper');
      const fp = fk && pageOf(fk), kp = kk && pageOf(kk);
      // a long walk across B's land (about 18 units: some 5 s at a settler's speed)
      const far = { x: o.x + 21, z: o.z + 21 };
      const from = await B.evaluate((u) => { const y = window.__game.units.latest.units.get(u); return y ? { x: y.x, z: y.z } : null; }, unitB);
      await B.evaluate(({ u, t }) => window.__game.net.send({ t: 'order', unitIds: [u], order: { type: 'move', x: t.x, z: t.z } }), { u: unitB, t: far });
      // the follower's state has the walk under way (the order on the unit, a unit or more from where it stood)
      const walking = fp && from ? await wait(fp, ({ u, t, f }) => { const y = window.__game.units.latest.units.get(u); return y?.order?.type === 'move' && Math.abs(y.order.x - t.x) < 0.01 && Math.hypot(y.x - f.x, y.z - f.z) > 1; }, { u: unitB, t: far, f: from }, ORDER_MS + 3000) : false;
      // the scene of these pages draws one frame a second (the init script), so the scenario runs the unit
      // layer's own per-frame step (UnitLayer.update, what each frame of the page does) every 50 ms and reads
      // the drawn position: once it moves, for one second
      const STEP_MS = 50, SAMPLES = 20;
      const drawn = fp && walking ? await fp.evaluate(async ({ u, step, n, ms, t }) => {
        const g = window.__game, L = g.units;
        const trace = [];
        const frame = () => {
          L.update(step / 1000, performance.now() / 1000, g.w3d);
          const v = L.units.get(u), sn = L.snaps, now = performance.now();
          trace.push([Math.round(now), Math.round(L.viewAt?.[1] ?? 0), sn.map((q) => [Math.round(q.time), q.units.get(u) ? +q.units.get(u).x.toFixed(2) : null, q.units.get(u) ? +q.units.get(u).z.toFixed(2) : null])]);
          if (trace.length > 60) trace.shift();
          return v ? [v.bx, v.bz] : null;
        };
        const p0 = frame();
        const tick = () => new Promise((res) => setTimeout(res, step));
        const toT = (p) => Math.hypot(p[0] - t.x, p[1] - t.z);
        let start = null;
        // the drawing is behind the state: wait until it draws the unit walking toward the far target
        for (const end = Date.now() + ms; Date.now() < end && !start; await tick()) {
          const p = frame();
          if (p && p0 && toT(p) < toT(p0) - 0.05) start = p;
        }
        if (!start) return { started: false, delay: L.delay, gap: L.gap ?? null };
        const pts = [start];
        const t0 = performance.now();
        for (let i = 0; i < n; i++) { await tick(); pts.push(frame()); }
        return { started: true, pts, trace: trace.filter((_, i) => i % 4 === 0), spanMs: Math.round(performance.now() - t0), delay: Math.round(L.delay), gap: L.gap === undefined ? null : Math.round(L.gap) };
      }, { u: unitB, step: STEP_MS, n: SAMPLES, ms: 8000, t: far }).catch((e) => ({ error: String(e) })) : null;
      const pts = (drawn?.pts || []).filter(Boolean);
      const steps = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
      const changes = steps.filter((d) => d > 0.01).length;
      const total = steps.reduce((a, b) => a + b, 0);
      const maxStep = steps.length ? Math.max(...steps) : 0;
      m.smooth = { follower: fk, keeper: kk, walking, started: drawn?.started ?? null, error: drawn?.error, spanMs: drawn?.spanMs, delay: drawn?.delay, gap: drawn?.gap, samples: pts.length, changes, total: +total.toFixed(2), maxStep: +maxStep.toFixed(2), steps: steps.map((d) => +d.toFixed(2)), trace: drawn?.trace };
      // thresholds: at least 10 of 20 frames (50 ms apart, about one second) draw the unit somewhere new, it
      // walks at least half a unit in that second, and no frame carries more than a third of that second's
      // walk (one jump a block would carry nearly all of it)
      r.ok(P(`a follower (${fk}) draws B's walking settler smoothly: within one second (${SAMPLES} frames ${STEP_MS} ms apart) the drawn position changes at least 10 times, covers at least 0.5 unit, and no frame carries more than a third of it`),
        !!fp && walking && drawn?.started === true && changes >= 10 && total >= 0.5 && maxStep <= total / 3, m.smooth);
      // the state stays the chain's: at the next block the follower holds the keeper's block (hash and state digest), no alarm
      const hNow = (await info(fp))?.height ?? 0;
      const same = fp && kp ? await sameBlock([kp, fp], hNow + 1) : { ok: false };
      const al = fp ? (await info(fp))?.alarms : null;
      m.smooth.next = { h: same.h, hashes: same.hashes, states: same.states, alarms: al };
      r.ok(P('... and at the next block the follower holds the keeper\'s block (the same hash and state digest), no state alarm'), same.ok && same.h >= hNow + 1 && al === 0, m.smooth.next);
    }

    // ======== 5. the keeper's tab closes: another takes over ========
    const roles = Object.fromEntries(await Promise.all(['A', 'B', 'C'].map(async (k) => [k, (await info(pageOf(k)))?.role])));
    const kKeeper = Object.keys(roles).find((k) => roles[k] === 'keeper');
    m.takeover = { roles, keeper: kKeeper };
    r.ok(P('exactly one tab keeps the World, the others follow'), !!kKeeper && Object.values(roles).filter((y) => y === 'keeper').length === 1 && Object.values(roles).filter((y) => y === 'follower').length === 2, roles);
    if (!kKeeper) return;
    const rest = ['A', 'B', 'C'].filter((k) => k !== kKeeper);
    const hBefore = (await info(pageOf(rest[0])))?.height;
    await close(kKeeper);
    const tClose = Date.now();
    const took = await Promise.race(rest.map((k) => roleIs(pageOf(k), 'keeper', 20000).then((ok) => (ok ? k : null))));
    m.takeover.ms = Date.now() - tClose;
    m.takeover.by = took;
    const bound = WORLD_NODE.SILENCE_MS + (rest.length - 1) * WORLD_NODE.RANK_STEP_MS + TAKEOVER_SLACK_MS;
    r.ok(P(`the keeper's tab closed: another tab keeps the World within ${bound / 1000} s (SILENCE_MS + rank x RANK_STEP_MS + ${TAKEOVER_SLACK_MS / 1000} s)`), !!took && m.takeover.ms <= bound, m.takeover);
    const follower = rest.find((k) => k !== took) || rest[0];
    // play continues: an order of the remaining follower in a block, one chain above the old height
    const fp = pageOf(follower);
    const fMeta = await me(fp);
    const fUnit = await fp.evaluate(() => [...window.__game.units.latest.units.values()].find((u) => u.ownerId === window.__game.me.id)?.id ?? null);
    const fo = plotOrigin(fMeta.plotId);
    await fp.evaluate(({ u, t }) => window.__game.net.send({ t: 'order', unitIds: [u], order: { type: 'move', x: t.x, z: t.z } }), { u: fUnit, t: { x: fo.x + 5, z: fo.z + 5 } });
    const seenF = await Promise.all(rest.map((k) => wait(pageOf(k), ({ u, x: tx }) => [...window.__game.units.latest.units.values()].find((y) => y.id === u)?.order?.x === tx, { u: fUnit, x: fo.x + 5 }, ORDER_MS + 3000)));
    const one2 = await sameBlock(rest.map(pageOf), (hBefore || 0) + 4);
    m.takeover.after = { seen: seenF, h: one2.h, hashes: one2.hashes };
    r.ok(P('play goes on: a follower\'s order is seen in both remaining tabs; one chain at least 4 blocks above'), seenF.every(Boolean) && one2.ok, m.takeover.after);
    mark('takeover');

    // ======== 6. a follower reloads: same land, its chain from IndexedDB, blocks re-run ========
    const rk = follower;
    const rp = pageOf(rk);
    const pre = await me(rp);
    await rp.evaluate(() => window.__game.local.save());
    const expR0 = await exportChain(rp);
    const lastR0 = expR0?.blocks?.[expR0.blocks.length - 1] || null;
    await rp.reload({ waitUntil: 'load', timeout: LOAD_MS });
    const backR = await playing(rp, RESUME_MS);
    await wait(rp, (h) => (window.__game?.world?.info?.height ?? 0) > h + 2, lastR0?.h ?? 0, 15000);
    const iR = await info(rp);
    const post = await me(rp);
    const expR1 = await exportChain(rp);
    m.reload = { tab: rk, savedHead: lastR0?.h, height: iR?.height, base: expR1?.base?.height, counts: iR?.diag?.counts && { synced: iR.diag.counts.synced, blocksIn: iR.diag.counts.blocksIn, startedOver: iR.diag.counts.startedOver } };
    r.ok(P(`a follower's reload plays the same land again within ${RESUME_MS / 1000} s (player id, plot, key)`), backR && post?.id === pre?.id && post?.plotId === pre?.plotId && post?.pub === pre?.pub, { pre, post });
    r.ok(P('reload: the chain is the one kept in IndexedDB (its base at or below the saved head, the saved head\'s block unchanged and the next one linked to it), the missed blocks re-run (no snapshot: counts.synced 0), nothing set aside'),
      !!lastR0 && blockAt(expR1, lastR0.h)?.hash === lastR0.hash && blockAt(expR1, lastR0.h + 1)?.prev === lastR0.hash && (expR1?.base?.height ?? Infinity) <= lastR0.h
      && iR?.diag?.counts?.synced === 0 && iR?.diag?.counts?.startedOver === 0 && iR?.setAside === null && iR?.height > lastR0.h, m.reload);
    await dismissKeyWarning(rp);
    mark('reload');

    // ======== 7. tab E reaches only the reserve: the address notice; the keeper's bridge ========
    const E = await tab('E', { routeConfig: async (route) => {
      const res = await route.fetch();
      const body = (await res.text()).replace(/"own":\[[^\]]*\]/, '"own":[]');
      await route.fulfill({ response: res, body });
    } });
    await enter(E, 'Eve');
    const eNotice = await wait(E, () => { const e = document.querySelector('[data-testid="world-relay"]'); return !!e && e.getClientRects().length > 0 && e.dataset.kind === 'reserve'; }, null, NOTICE_MS);
    const iE = await info(E);
    m.reserve = { notice: eNotice, via: iE?.via };
    r.ok(P(`a tab that reaches only the reserve shows the address notice (world-relay data-kind reserve) within ${NOTICE_MS / 1000} s; info().via.primary reserve`), eNotice && iE?.via?.primary === 'reserve', m.reserve);
    const kp = pageOf(took);
    const bridge = await wait(kp, () => { const e = document.querySelector('[data-testid="world-relay"]'); return !!e && e.getClientRects().length > 0 && e.dataset.kind === 'bridge'; }, null, NOTICE_MS);
    r.ok(P('the keeper\'s tab shows the bridge notice (world-relay data-kind bridge: its address seen by the reserve\'s operators)'), bridge, (await info(kp))?.via);
    const eIn = await playing(E, JOIN_MS);
    m.reserve.joined = eIn;
    m.reserve.via2 = (await info(E))?.via;
    r.ok(P(`the reserve-only tab reaches the World through the keeper's bridge and holds a land within ${JOIN_MS / 1000} s`), eIn, m.reserve);
    await shot(E, 'reserve-E');
    mark('reserve');

    // ======== 8. every tab closes (the keeper last); a fresh tab with the pin waits ========
    const order = live().map((k) => ({ k, role: null }));
    for (const t of order) t.role = (await info(pageOf(t.k)))?.role;
    order.sort((a, b) => (a.role === 'keeper') - (b.role === 'keeper'));
    for (const t of order.slice(0, -1)) await close(t.k);
    const H = order[order.length - 1].k;   // the last holder: the newest saved head
    const hp = pageOf(H);
    await sleep(1500);   // the last block of the others is in
    const metaH = await me(hp);
    await hp.evaluate(() => window.__game.local.save());
    const expH0 = await exportChain(hp);
    const lastH0 = expH0?.blocks?.[expH0.blocks.length - 1] || null;
    await close(H);
    m.sleep = { closed: order.map((t) => t.k), holder: H, head: lastH0?.h };
    const D = await tab('D');
    const factsD = await factsOf(D);
    await enter(D, 'Dan');
    const waitedD = await phaseIs(D, 'waiting', WAITING_MS);
    const iD = await info(D);
    m.sleep.waiting = { phase: iD?.phase, role: iD?.role, why: iD?.waiting?.why, via: iD?.via };
    r.ok(P(`every tab closed: a fresh tab with the pin waits within ${WAITING_MS / 1000} s (world-phase waiting, "asleep" why)`), waitedD && iD?.role === 'waiting' && iD?.waiting?.why === WAITING_WHY && await attr(D, 'world-phase', 'data-phase') === 'waiting', m.sleep.waiting);
    r.ok(P('with a pin: neither world-found nor world-not-founded'), !(await shown(D, 'world-found')) && !(await shown(D, 'world-not-founded')));
    const waitNotice = await wait(D, () => { const e = document.querySelector('[data-testid="world-relay"]'); return !!e && e.getClientRects().length > 0 && e.dataset.kind === 'waiting'; }, null, 10000);
    r.ok(P('the waiting tab listens on the reserve and says so (world-relay data-kind waiting)'), waitNotice && !!iD?.via?.reserveLink, iD?.via);
    await sleep(QUIET_MS);
    const iD2 = await info(D);
    m.sleep.quiet = { phase: iD2?.phase, height: iD2?.height, block1: iD2?.block1, founded: iD2?.diag?.counts?.founded };
    r.ok(P(`${QUIET_MS / 1000} s later it still waits and founds nothing (no chain, no block 1, counts.founded 0)`), iD2?.phase === 'waiting' && iD2?.height === null && iD2?.block1 === null && iD2?.diag?.counts?.founded === 0, m.sleep.quiet);
    // the facts: before joining and in the panel ("About the World"); block 1 pinned; diagnostics only in the details
    await openMore(D).catch(() => {});
    const factsP = await factsOf(D);
    r.ok(P('the test-phase facts before joining and in the World panel (world-more → world-facts)'), factsD.length === 1 && JSON.stringify(factsD[0]) === JSON.stringify(TEST_PHASE_FACTS) && factsP.length === 1 && JSON.stringify(factsP[0]) === JSON.stringify(TEST_PHASE_FACTS), { before: factsD.length, panel: factsP.length });
    r.ok(P('world-block1 names the pinned block 1'), ((await visible(D, 'world-block1').first().textContent().catch(() => '')) || '').includes(block1));
    const diagHidden = !(await shown(D, 'world-diagnostics'));
    await visible(D, 'world-details').first().locator('summary').click().catch(() => {});
    let diagText = '', diag = null;
    for (const end = Date.now() + 4000; !diag && Date.now() < end; await sleep(200)) {   // filled at the panel's next render (each second)
      diagText = await visible(D, 'world-diagnostics').first().textContent({ timeout: 1000 }).catch(() => '');
      try { diag = JSON.parse(diagText); } catch { /* not yet */ }
    }
    r.ok(P('the refused counters are only in the details (world-diagnostics hidden until world-details opens, then JSON with refused)'), diagHidden && !!diag && typeof diag.refused === 'object', diagText.slice(0, 120));
    await shot(D, 'waiting-D');
    mark('asleep');

    // ======== 9. a stranger says notKept; the holder returns, is told, does not start over, wakes the World ========
    const S = startStranger(x, { pin: block1 });
    const ready = await S.ready(20000);
    r.ok(P('the stranger process is subscribed on the Worker\'s relay and sends rosters of the pinned World'), !!ready?.subscribed, ready || S.err.slice(-300));
    await sleep(1500);
    const hp2 = await tab(H);   // reopened: the page resumes the World by itself
    let behindSeen = null;
    const tReopen = Date.now();
    const tooFar = await (async () => {
      for (const end = Date.now() + TOO_FAR_MS; Date.now() < end; await sleep(150)) {
        if (!behindSeen && await shown(hp2, 'world-behind')) behindSeen = await attr(hp2, 'world-behind', 'data-held');
        const f = await attr(hp2, 'world-too-far', 'data-form');
        if (f && await shown(hp2, 'world-too-far')) return f;
      }
      return null;
    })();
    const iH = await info(hp2);
    // what the notice showed, as drawn (the page's MutationObserver), not only what the 150 ms poll caught
    const behindLog = await hp2.evaluate(() => window.__behind || []).catch(() => []);
    const behindDrawn = behindLog.find((y) => y.shown && y.held === 'true') || null;
    if (!behindSeen && behindDrawn) behindSeen = behindDrawn.held;
    const strangerStats = await S.ask('stats');
    m.stranger = { form: tooFar, ms: Date.now() - tReopen, behindHeld: behindSeen, behindLog: behindLog.slice(0, 8).map((y) => ({ ...y, at: y.at - tReopen })), tooFar: iH?.tooFarBehind && { startedOver: iH.tooFarBehind.startedOver, playerMayStartOver: iH.tooFarBehind.playerMayStartOver, heard: iH.tooFarBehind.heard }, stranger: strangerStats && { sent: strangerStats.sent, asked: strangerStats.asked, nacks: strangerStats.nacks } };
    r.ok(P('the reopened holder is catching up while it hears the stranger (world-behind, data-held true)'), behindSeen === 'true', m.stranger);
    r.ok(P(`only the stranger says notKept: world-too-far data-form playerMayStartOver within ${TOO_FAR_MS / 1000} s, the stranger heard as not a land of its chain`),
      tooFar === 'playerMayStartOver' && iH?.tooFarBehind?.playerMayStartOver === true && iH?.tooFarBehind?.startedOver === false
      && (iH.tooFarBehind.heard || []).some((h) => h.land === strangerStats?.land && h.answer === 'notKept' && h.registered === false), m.stranger);
    r.ok(P('world-start-over offered next to that notice'), await shown(hp2, 'world-start-over'));
    await shot(hp2, 'too-far');
    const woke = await playing(hp2, WAKE_MS) && await roleIs(hp2, 'keeper', WAKE_MS) && await wait(hp2, (h) => window.__game.world.info.height > h + 2, lastH0?.h ?? 0, 10000);
    const iH2 = await info(hp2);
    const expH1 = await exportChain(hp2);
    const metaH2 = await me(hp2);
    m.stranger.wake = { role: iH2?.role, height: iH2?.height, savedHead: lastH0?.h, startedOver: iH2?.diag?.counts?.startedOver, setAside: iH2?.setAside, synced: iH2?.diag?.counts?.synced };
    r.ok(P(`it does not start over: after the hold it keeps the World again within ${WAKE_MS / 1000} s, from its own chain (same block at its saved head, block 1 the pin), the same land, nothing set aside`),
      woke && !!lastH0 && blockAt(expH1, lastH0.h)?.hash === lastH0.hash && iH2?.height > lastH0.h && iH2?.block1 === block1 && iH2?.diag?.counts?.startedOver === 0
      && iH2?.diag?.counts?.synced === 0 && iH2?.setAside === null && metaH2?.plotId === metaH.plotId && metaH2?.pub === metaH.pub, m.stranger.wake);
    r.ok(P('the stranger was asked and answered notKept'), (strangerStats?.asked ?? 0) >= 1 && (strangerStats?.nacks ?? 0) >= 1, m.stranger.stranger);
    const dIn = await playing(D, JOIN_MS);
    const iD3 = await info(D);
    m.stranger.D = { in: dIn, b1: iD3?.block1, founded: iD3?.diag?.counts?.founded };
    r.ok(P('the waiting tab joins the woken World (block 1 the pin), founding nothing'), dIn && iD3?.block1 === block1 && iD3?.diag?.counts?.founded === 0, m.stranger.D);
    await S.stop();
    await dismissKeyWarning(hp2); await dismissKeyWarning(D);
    mark('woke');

    // ======== 10. start over while D holds the World ========
    await wait(hp2, () => !document.querySelector('[data-testid="world-too-far"]') || document.querySelector('[data-testid="world-too-far"]').getClientRects().length === 0, null, 10000);
    const preSO = await info(hp2);
    const askedCancel = await choose(hp2, 'world-start-over', 'cancel');
    await sleep(800);
    const afterCancel = await info(hp2);
    r.ok(P('"start over" asks for a confirmation; cancel changes nothing (no result, nothing set aside, same chain)'), askedCancel && !(await shown(hp2, 'world-start-over-result')) && afterCancel?.setAside === null && afterCancel?.phase === 'live' && afterCancel?.block1 === preSO?.block1, { askedCancel, setAside: afterCancel?.setAside });
    const askedSO = await choose(hp2, 'world-start-over', 'ok');
    const soOk = await resultOf(hp2, 'world-start-over-result', 20000);
    const asideShown = await wait(hp2, () => { const e = document.querySelector('[data-testid="world-set-aside"]'); return !!e && e.getClientRects().length > 0 && e.dataset.kind === 'startOver' && e.dataset.failed === 'false'; }, null, 10000);
    const soLand = await playing(hp2, JOIN_MS);
    const iSO = await info(hp2);
    const metaSO = await me(hp2);
    m.startOver = { result: soOk, asideShown, setAside: iSO?.setAside && { kind: iSO.setAside.kind, height: iSO.setAside.height }, synced: iSO?.diag?.counts?.synced, plot: [metaH.plotId, metaSO?.plotId], asides: (await hp2.evaluate(() => window.__game.world.asides)).map((a) => a.kind) };
    r.ok(P('confirmed: world-start-over-result data-ok true; world-set-aside data-kind startOver'), askedSO && soOk === 'true' && asideShown && iSO?.setAside?.kind === 'startOver', m.startOver);
    r.ok(P(`after the start over the land comes back with the key (same plot) by a snapshot within ${JOIN_MS / 1000} s`), soLand && metaSO?.plotId === metaH.plotId && metaSO?.pub === metaH.pub && iSO?.diag?.counts?.synced >= 1 && iSO?.block1 === block1, m.startOver);
    r.ok(P('world-take-back is not offered while the tab is in the World'), !(await shown(hp2, 'world-take-back')));
    await shot(hp2, 'start-over');
    mark('startOver');

    // ======== 11. take the set-aside World back when nobody holds the World ========
    await close('D');
    const held = await roleIs(hp2, 'keeper', 20000);
    r.ok(P('D closed: the tab keeps the World alone'), held);
    const askedSO2 = await choose(hp2, 'world-start-over', 'ok');
    const so2 = await resultOf(hp2, 'world-start-over-result', 20000);
    const waitedH = await phaseIs(hp2, 'waiting', WAITING_MS);
    const asides = await hp2.evaluate(() => window.__game.world.asides);
    const newest = [...asides].reverse().find((a) => a.kind === 'startOver');
    const offer = await wait(hp2, () => { const e = document.querySelector('[data-testid="world-take-back"]'); return !!e && e.getClientRects().length > 0; }, null, 10000);
    m.takeBack = { so2, waited: waitedH, offer, aside: newest && { id: newest.id, height: newest.height, hash: newest.hash?.slice(0, 12) } };
    r.ok(P('alone, a start over finds nobody holding the World: the tab waits and offers world-take-back'), askedSO2 && so2 === 'true' && waitedH && offer && !!newest, m.takeBack);
    const askedTB = await choose(hp2, 'world-take-back', 'ok');
    const tbOk = await resultOf(hp2, 'world-take-back-result', 20000);
    const tbLand = await playing(hp2, RESUME_MS) && await roleIs(hp2, 'keeper', RESUME_MS) && await wait(hp2, (h) => window.__game.world.info.height > h + 2, newest?.height ?? 0, 10000);
    const iTB = await info(hp2);
    const expTB = await exportChain(hp2);
    const metaTB = await me(hp2);
    const asides2 = await hp2.evaluate(() => window.__game.world.asides);
    m.takeBack.after = { result: tbOk, role: iTB?.role, height: iTB?.height, block1: iTB?.block1, plot: metaTB?.plotId, asides: asides2.map((a) => a.id) };
    r.ok(P('"take my set-aside World back" asks for a confirmation; world-take-back-result data-ok true'), askedTB && tbOk === 'true', m.takeBack.after);
    r.ok(P(`the tab keeps the World again from the chain it set aside (its block at that height unchanged, height above), same land, within ${RESUME_MS / 1000} s`),
      tbLand && !!newest && blockAt(expTB, newest.height)?.hash === newest.hash && iTB?.height > newest.height && iTB?.block1 === block1 && metaTB?.plotId === metaH.plotId && !asides2.some((a) => a.id === newest.id), m.takeBack.after);
    await shot(hp2, 'taken-back');
    mark('takeBack');
  } finally {
    for (const k of live()) await close(k, { save: false }).catch(() => {});
    for (const c of contexts.values()) await c.context.close().catch(() => {});
    workerDown = false;
    // ---- no WebRTC, console, CSP, network ----
    m.rtc = rtc;
    if (rtc.length) r.ok(P('no RTC global in any page or its World worker (__game.webrtc.gone, local.stats().webrtc.gone)'), rtc.every((y) => y.page === true && y.worker === true && y.names.length === 0), rtc.filter((y) => !(y.page === true && y.worker === true && y.names.length === 0)));
    const allowedWs = (u) => u === ownWs || u.replace(/\/$/, '') === resUrl;
    const foreign = network.filter((y) => (y.kind === 'http' ? !(originOf(y.url) === base || /^(data|blob):/.test(y.url)) : !allowedWs(y.url)));
    m.network = { requests: network.filter((y) => y.kind === 'http').length, websockets: [...new Set(network.filter((y) => y.kind === 'ws').map((y) => y.url))] };
    r.equal(P('network log: the Worker\'s origin, its /relay and the reserve relay only'), foreign.map((y) => `${y.page} ${y.kind} ${y.url}`).slice(0, 10), []);
    m.ignoredConsole = ignored.slice(0, 6);
    m.problems = problems.slice(0, 15);
    m.csp = cspSeen.slice(0, 10);
    r.equal(P('console errors, page errors, failed requests, HTTP >= 400 (pages and workers)'), problems.length, 0);
    r.equal(P('CSP violations'), cspSeen.length + problems.filter((y) => / csp: /.test(y)).length, 0);
  }
}

// ---------- builds (Node part) ----------

async function builds(r, x) {
  // the default production build: no founding, no pin, the public reserve
  const dirD = path.join(x.tmp, 'site-default');
  const bD = build(dirD);
  const sD = bD.status === 0 ? await siteOf(dirD) : null;
  r.ok('default build (production): worldFounding false, worldBlock1 = client/site-config.js\'s (the published World\'s pin, or null before the founding), the public reserve', bD.status === 0 && sD.worldFounding === false && sD.worldBlock1 === (SOURCE_SITE.worldBlock1 ?? null)
    && JSON.stringify(sD.relays) === JSON.stringify({ own: [RELAY_PATH], reserve: [...DEFAULT_RELAYS.reserve] }), bD.stderr.slice(0, 300) || { founding: sD?.worldFounding, relays: sD?.relays });
  if (bD.status === 0) r.ok('default build: connect-src = \'self\' + the reserve hosts + the helper (unchanged)', sameSet(connectSrc(headersCsp(dirD)), ["'self'", ...DEFAULT_RELAYS.reserve.map(originOf), ...HELPER]), connectSrc(headersCsp(dirD)));
  // --dev-founding with no relay named: the public reserve left out (and its hosts from the CSP)
  const dirDev = path.join(x.tmp, 'site-dev');
  const bDev = build(dirDev, ['--dev-founding']);
  const sDev = bDev.status === 0 ? await siteOf(dirDev) : null;
  r.ok('--dev-founding build: worldFounding true, no public reserve, connect-src = \'self\' + the helper', bDev.status === 0 && sDev.worldFounding === true && sDev.relays.reserve.length === 0
    && sameSet(connectSrc(headersCsp(dirDev)), ["'self'", ...HELPER]), bDev.stderr.slice(0, 300) || { founding: sDev?.worldFounding, relays: sDev?.relays, csp: connectSrc(headersCsp(dirDev)) });
  // serve-site --relay serves a founding site-config.js (the public reserve left out)
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts/serve-site.mjs'), '--port', '0', '--dir', dirD, '--relay'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const baseS = await new Promise((resolve) => {
      let out = '';
      const t = setTimeout(() => resolve(null), 10000);
      const on = (d) => { out += d; const mm = /http:\/\/127\.0\.0\.1:(\d+)\//.exec(out); if (mm) { clearTimeout(t); resolve(`http://127.0.0.1:${mm[1]}`); } };
      child.stdout.on('data', on); child.stderr.on('data', on);
    });
    const text = baseS ? await fetch(`${baseS}/site-config.js`).then((y) => y.text()).catch(() => '') : '';
    const dataUrl = `data:text/javascript;base64,${Buffer.from(text).toString('base64')}`;
    const sS = text ? (await import(dataUrl).catch(() => ({}))).SITE : null;
    r.ok('serve-site --relay serves site-config.js with worldFounding true and no public reserve', !!sS && sS.worldFounding === true && sS.relays.reserve.length === 0 && sS.worldBlock1 === null, sS ? { founding: sS.worldFounding, relays: sS.relays } : 'not served');
  } finally { child.kill(); }
}

export async function run(ctx) {
  const r = new Report();
  const outDir = ctx?.outDir || path.join(os.tmpdir(), 'erafaber-verify');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-one-world-'));
  const x = { outDir, tmp, dev: null, reserve: null, procs: [] };
  try {
    x.reserve = { srv: await startDevRelay({ port: 0 }) };
    x.reserve.url = x.reserve.srv.url;
    await builds(r, x);

    // ---- the scenario's site: a copy of the sources with a test World's seed and test speed-ups ----
    x.copy = path.join(tmp, 'src');
    for (const d of ['client', 'sim', 'scripts']) fs.cpSync(path.join(ROOT, d), path.join(x.copy, d), { recursive: true, filter: (s) => !s.includes(`${path.sep}verify${path.sep}`) });
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(x.copy, 'node_modules'), 'dir');
    const cfgFile = path.join(x.copy, 'client/site-config.js');
    const cfg = fs.readFileSync(cfgFile, 'utf8');
    const cfg2 = cfg.replace(/(genesis:\s*\{\s*seed:\s*)\d+/, `$1${TEST_SEED}`)
      .replace(/worldBlock1:\s*'[0-9a-f]{64}'/, 'worldBlock1: null');   // a test World has no pin until this scenario founds it (the source holds the published World's)
    const hostFile = path.join(x.copy, 'client/world-host.js');
    const host = fs.readFileSync(hostFile, 'utf8');
    const host2 = host.replace(/founding: 'never',/, `founding: 'never', testOnly: ${JSON.stringify(TEST_ONLY)},`);
    r.ok('the scenario\'s copy: client/site-config.js gets the test seed and client/world-host.js the test speed-ups (one place each)', cfg2 !== cfg && host2 !== host && host2.split('testOnly:').length === 2 && /worldBlock1:\s*null/.test(cfg2));
    fs.writeFileSync(cfgFile, cfg2);
    fs.writeFileSync(hostFile, host2);
    x.siteF = path.join(tmp, 'site-founding');
    const bF = build(x.siteF, ['--dev-founding', '--reserve-relay', x.reserve.url, '--work-bits', String(BITS)], x.copy);
    const sF = bF.status === 0 ? await siteOf(x.siteF) : null;
    r.ok('the founding site (--dev-founding, the local reserve): worldFounding true, no pin, the test seed', bF.status === 0 && sF.worldFounding === true && sF.worldBlock1 === null && sF.genesis.seed === TEST_SEED
      && JSON.stringify(sF.relays) === JSON.stringify({ own: [RELAY_PATH], reserve: [x.reserve.url] }), bF.stderr.slice(0, 300) || { founding: sF?.worldFounding, relays: sF?.relays });
    if (bF.status !== 0) return r.result();
    // the switch changes no header: a build of the same copy without it has the same _headers
    const dirNo = path.join(tmp, 'site-no-founding');
    const bNo = build(dirNo, ['--reserve-relay', x.reserve.url, '--work-bits', String(BITS)], x.copy);
    r.ok('the founding switch changes no header: the same build without --dev-founding has the same _headers, worldFounding false', bNo.status === 0 && fs.readFileSync(path.join(dirNo, '_headers'), 'utf8') === fs.readFileSync(path.join(x.siteF, '_headers'), 'utf8') && (await siteOf(dirNo)).worldFounding === false);
    x.site = sF;
    x.gid = await chainMod.genesisId(worldGenesis(sF.genesis));

    // ---- the Worker, local mode, on the founding site ----
    let port = 0;
    x.startWorker = async (siteDir) => { x.dev = await startCloudDev({ port, build: false, siteDir, readyMs: START_MS }); port = x.dev.port; x.ownWs = `${x.dev.url.replace(/^http/, 'ws')}${RELAY_PATH}`; };
    x.stopWorker = async () => { const d = x.dev; await d.close(); x.dev = { ...d, stopped: true }; };
    try { await x.startWorker(x.siteF); } catch (e) {
      r.ok('the local Worker starts (cloud/dev.mjs on the published cloud/wrangler.jsonc)', false, String(e.message || e).slice(0, 1500));
      return r.result();
    }
    r.ok('the local Worker starts (cloud/dev.mjs on the published cloud/wrangler.jsonc)', true);
    const servedCsp = (await fetch(x.dev.url + '/')).headers.get('content-security-policy');
    r.ok('served connect-src = \'self\' + the reserve relay + the helper (no WebRTC, no blanket ws:/wss:)', sameSet(connectSrc(servedCsp), ["'self'", originOf(x.reserve.url), ...HELPER]), connectSrc(servedCsp));
    r.metric('worker', { url: x.dev.url, reserve: x.reserve.url, genesis: x.gid.slice(0, 16), testOnly: TEST_ONLY });

    if (ctx && ctx.browser === false) { r.metric('browser', 'skipped (--no-browser)'); return r.result(); }
    let pw;
    try { pw = await import('playwright-core'); } catch (e) { r.ok('playwright-core is installed (npm install)', false, e.message); return r.result(); }
    const engines = [];
    r.metric('engines', engines);
    let chromium = null;
    if (engineOn('chromium')) try { chromium = await launch(pw.chromium); } catch (e) { r.ok('a cached Chromium starts', false, e.message); }
    if (chromium) {
      engines.push(`chromium ${chromium.browser.version()}`);
      const t1 = Date.now();
      try { await playWorld(r, 'chromium', chromium.browser, x); } catch (e) { r.ok('chromium: ran to the end', false, e?.stack?.split('\n').slice(0, 4).join(' | ')); } finally { await chromium.browser.close(); }
      r.metric('chromiumSeconds', +((Date.now() - t1) / 1000).toFixed(1));
    }
    let firefox = null;
    if (engineOn('firefox')) try { firefox = await pw.firefox.launch({ headless: true }); } catch (e) { r.metric('firefox', `skipped: ${String(e.message).split('\n')[0]}`); }
    if (firefox) {
      // a World of its own: the Worker serves the founding site again (the chromium World's tabs are gone)
      try { if (!x.dev.stopped) await x.stopWorker(); await x.startWorker(x.siteF); } catch (e) { r.ok('the local Worker restarts on the founding site for Firefox', false, e.message); await firefox.close(); return r.result(); }
      engines.push(`firefox ${firefox.version()}`);
      const t1 = Date.now();
      try { await playWorld(r, 'firefox', firefox, x); } catch (e) { r.ok('firefox: ran to the end', false, e?.stack?.split('\n').slice(0, 4).join(' | ')); } finally { await firefox.close(); }
      r.metric('firefoxSeconds', +((Date.now() - t1) / 1000).toFixed(1));
    }
  } finally {
    for (const p of x.procs) await p.stop().catch(() => {});
    if (x.dev && !x.dev.stopped) await x.dev.close().catch(() => {});
    if (x.reserve?.srv) await x.reserve.srv.close().catch(() => {});
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return r.result();
}
