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
//  Plain words (delivery live-cleanup): the join screen, the founding's toast and result (which goes away by
//  itself), the minimap, the branch-move notice, every toast and World panel line: no "block N" or "branch"; a
//  tab that returns alone never says another player's tab runs the World. Mixed versions (Node part, beside
//  the Chromium part): nodes of the published commit and of the working tree keep one World (mixedVersions).
//  Throughout: no WebRTC global in pages and workers, zero console errors (except the browser's
//  WebSocket errors to the Worker while the scenario restarts it), page errors, failed requests, HTTP
//  >= 400, CSP violations; network log: the Worker's origin, its /relay and the reserve relay only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Report, sleep, engineOn } from '../lib/check.mjs';
import { launch } from './browser.mjs';
import { startDevRelay } from '../../dev-relay.mjs';
import { startCloudDev } from '../../../cloud/dev.mjs';
import { RELAY_PATH } from '../../../cloud/relay-config.js';
import { DEFAULT_RELAYS } from '../../../client/old-relays.js';
import { SITE as SOURCE_SITE } from '../../../client/site-config.js';
import { TEST_PHASE_FACTS, TEST_PHASE_DETAILS, branchNotice, WAITING_WHY, NOT_FOUNDED_WHY, WORLD_NODE, worldGenesis } from '../../../sim/world-node.js';
import { worldPolicy, drawPlot } from '../../../sim/world-chain.js';
import * as chainMod from '../../../sim/chain.js';
import { World } from '../../../sim/world.js';
import { plotOrigin, CONFIG } from '../../../sim/config.js';
import { UNITS } from '../../../sim/rules.js';

export const name = 'one-world';
export const description = 'The World on the site (local Worker): found, pin, three tabs join by the draw, orders, one state, keeper closed, reload, reserve notice, sleep and wake, a stranger\'s notKept, start over, take back; plain words for a new player; the published code beside the working tree; Chromium + Firefox';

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
// live-cleanup, mixed versions: the published code beside the working tree (mixedVersions)
const PUBLISHED_REF = '029e92e';   // the commit the published site runs (NOTES.md "Published")
const MIXED_FLAGS = ['--test-term-blocks', '5', '--test-land-interval-ticks', '10', '--test-beat-ms', '1000', '--test-seed', String(TEST_SEED), '--work-bits', '10', '--test-find-wait-ms', '1500'];
const MIXED_TIMING = { backoffMs: 200, maxBackoffMs: 1500, reserveAfterMs: 400, ownSteadyMs: 3000, spreadMs: 30, tickMs: 100, connectTimeoutMs: 3000 };   // the world scenario's relay-link timing
const MIXED_FOUND_MS = 15000;   // the published node founds within this
const MIXED_JOIN_MS = 30000;    // each joiner holds a land within this
const MIXED_BLOCKS = 12;        // the three run at least this many blocks together (terms of 5: both codes keep)
const MIXED_RUN_MS = 40000;     // ... within this
const MIXED_SETTLE_MS = 3000;   // the orders' last blocks are sealed
const MIXED_ORDERS = 20;        // at least this many orders handed to the chain over the run
const FOUND_GONE_MS = 12000;    // live-cleanup: the founding result hides itself within this of being shown (FOUND_NOTICE_MS 8 s in client/world-panel.js)
const FOUND_SHOWN_MIN_MS = 3000;   // ... after being shown at least this long (long enough to read)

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
  const res = spawnSync(process.execPath, [path.join(root, 'scripts/build-site.mjs'), '--old', '--out', out, ...args], { cwd: root, env, encoding: 'utf8' });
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
// live-cleanup: the chain's words a new player must not meet (toasts, the founding result, the minimap, the
// branch-move notice, the World panel's line, the join screen): "Block 1", "block N", "branch"
const TECH_WORDS = /\bblocks?\s+(\d+|N)\b|\bbranch(es)?\b/i;
// the join screen also keeps the technical wording of the test-phase facts out (TEST_PHASE_DETAILS: only under About the World)
const JOIN_TECH = /\bblocks?\s+(\d+|N)\b|\bbranch(es)?\b|\bkeeper\b|\bNostr\b|\bIP address\b/i;
// the follower's line: another player's tab runs the World (wrong for a tab that returned alone)
const FOLLOWER_LINE = /another player'?s tab runs/i;
/** The join screen's visible text: the card that holds join-name and the test-phase facts. */
const joinText = (page) => page.evaluate(() => {
  let e = document.querySelector('[data-testid="join-name"]');
  while (e && !e.querySelector('[data-testid="world-facts"]')) e = e.parentElement;
  return e ? e.innerText : null;
}).catch(() => null);
const detailsOf = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid="world-facts-details"]')].filter((e) => e.getClientRects().length > 0)
  .map((e) => [...e.querySelectorAll('li')].map((li) => li.textContent.trim()))).catch(() => []);
/** The World panel's lines (world-phase) the page drew up to the first one with role `role` (all when never). */
const linesUntil = async (page, role) => {
  const ph = await page.evaluate(() => window.__phases || []).catch(() => []);
  const i = ph.findIndex((p) => p.role === role);
  return { lines: (i < 0 ? ph : ph.slice(0, i)).map((p) => ({ role: p.role, text: p.text })), reached: i >= 0 };
};
const dismissKeyWarning = async (page) => { if (await shown(page, 'key-later')) await visible(page, 'key-later').first().click().catch(() => {}); };
/** Opens "About the World" (world-more) when it is closed. */
const openMore = async (page) => {
  const open = await page.evaluate(() => document.querySelector('[data-testid="world-more"]')?.parentElement?.open === true).catch(() => false);
  if (!open) await visible(page, 'world-more').first().click();
};
/** The question of the last confirmation each choice asked (`confirm-text`), by the choice's test id. */
const confirmTexts = new Map();
/** Clicks a choice of the World panel and answers its confirmation (ok or cancel). */
async function choose(page, id, answer = 'ok') {
  if (!(await shown(page, id))) await openMore(page).catch(() => {});
  await visible(page, id).first().click();
  const asked = await visible(page, `confirm-${answer}`).first().waitFor({ timeout: 5000 }).then(() => true, () => false);
  if (asked) {
    confirmTexts.set(id, await visible(page, 'confirm-text').first().textContent({ timeout: 2000 }).catch(() => null));
    await visible(page, `confirm-${answer}`).first().click();
  }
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
  const words = { toasts: [], lines: [] };   // live-cleanup: what every page said (noteWords)
  m.words = {};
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
        // every toast the page shows (live-cleanup: the words a new player reads), through the page's own
        // Hud instance (window.__game.hud.toast: the toasts box has no data-testid)
        window.__toasts = [];
        const wrapToast = () => {
          const h = window.__game?.hud;
          if (!h) { setTimeout(wrapToast, 20); return; }
          const orig = h.toast.bind(h);
          h.toast = (text, kind) => { window.__toasts.push({ text: String(text), at: Date.now() }); return orig(text, kind); };
        };
        wrapToast();
        // every draw of the founding result (shown or hidden, its text): it must go away by itself
        window.__foundLog = [];
        const watchFound = () => {
          const fr = document.querySelector('[data-testid="world-found-result"]');
          if (!fr) { setTimeout(watchFound, 50); return; }
          const noteF = () => {
            const last = window.__foundLog[window.__foundLog.length - 1];
            const cur = { shown: fr.getClientRects().length > 0, ok: fr.dataset.ok ?? null, text: fr.textContent };
            if (!last || last.shown !== cur.shown || last.text !== cur.text || last.ok !== cur.ok) window.__foundLog.push({ ...cur, at: Date.now() });
          };
          new MutationObserver(noteF).observe(fr, { attributes: true, childList: true, characterData: true, subtree: true });
          noteF();
        };
        // the phases, roles and lines the World panel showed, and whether the progress line was up meanwhile
        window.__phases = [];
        const watch = () => {
          const el = document.querySelector('[data-testid="world-phase"]');
          if (!el) { setTimeout(watch, 50); return; }
          watchFound();
          const note = () => {
            const pr = document.querySelector('[data-testid="world-progress"]');
            const last = window.__phases[window.__phases.length - 1];
            const cur = { phase: el.dataset.phase || '', role: el.dataset.role || '', progress: !!pr && pr.getClientRects().length > 0 && pr.textContent.length > 0, text: el.textContent, at: Date.now() };
            if (!last || last.phase !== cur.phase || last.role !== cur.role || last.progress !== cur.progress || last.text !== cur.text) window.__phases.push(cur);
          };
          new MutationObserver(note).observe(el, { attributes: true, childList: true, characterData: true, subtree: true });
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
    // the button shows when the join screen is ready: the old game's part of the page is fetched after the document
    await page.getByTestId('start-local-world').waitFor({ state: 'visible', timeout: LOAD_MS });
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
  /** live-cleanup: every toast and every line of the World panel the page drew (before it closes or reloads), for the words check at the end. */
  async function noteWords(k) {
    const page = contexts.get(k)?.page;
    if (!page || page.isClosed()) return;
    const said = await page.evaluate(() => ({ toasts: (window.__toasts || []).map((t) => t.text), lines: (window.__phases || []).map((p) => p.text) })).catch(() => ({ toasts: [], lines: [] }));
    for (const t of said.toasts) words.toasts.push(`${k}: ${t}`);
    for (const t of new Set(said.lines)) words.lines.push(`${k}: ${t}`);
  }
  /** What every check at the end reads from a page before it closes. */
  async function collect(k) {
    const c = contexts.get(k);
    const page = c?.page;
    if (!page || page.isClosed()) return;
    cspSeen.push(...(await page.evaluate(() => window.__csp || []).catch(() => [])).map((y) => `${k}: ${y}`));
    await noteWords(k);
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
    // live-cleanup: the join screen in plain words; the technical wording of two facts only under About the World
    const join0 = await joinText(A);
    const details0 = await detailsOf(A);
    m.words.join = { tech: (join0 || '').match(JOIN_TECH)?.[0] ?? null, details: details0.length };
    r.ok(P('the join screen says none of "block N", "branch", "keeper", "Nostr", "IP address" (its visible text), and world-facts-details is not shown there'), typeof join0 === 'string' && join0.length > 0 && !JOIN_TECH.test(join0) && details0.length === 0, m.words.join);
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
    // live-cleanup: the founding's toast and result in plain words; the result goes away by itself; the minimap
    {
      const gone = await wait(A, () => { const e = document.querySelector('[data-testid="world-found-result"]'); return !e || e.getClientRects().length === 0; }, null, FOUND_GONE_MS + 1000);
      const log = await A.evaluate(() => window.__foundLog || []).catch(() => []);
      const shownAt = log.find((y) => y.shown && y.ok === 'true')?.at ?? null;
      const hiddenAt = shownAt === null ? null : log.find((y) => y.at >= shownAt && !y.shown)?.at ?? null;
      const resultText = log.find((y) => y.shown && y.ok === 'true')?.text ?? '';
      const toasts = await A.evaluate((t0) => (window.__toasts || []).filter((y) => y.at >= t0).map((y) => y.text), tFound - 500).catch(() => []);
      const mini = await A.evaluate(() => { const e = document.querySelector('[data-testid="chain-height"]'); return e ? { text: e.textContent.trim(), title: e.title || '', shown: e.getClientRects().length > 0 } : null; }).catch(() => null);
      const hNow = (await info(A))?.height ?? null;
      m.words.founding = { result: resultText, upMs: shownAt !== null && hiddenAt !== null ? hiddenAt - shownAt : null, gone, toasts, minimap: mini, height: hNow };
      const askText = confirmTexts.get('world-found') ?? null;
      m.words.founding.confirm = askText;
      r.ok(P('the founding confirmation (confirm-text) says none of "block N", "Block 1", "branch"'), !!askText && !TECH_WORDS.test(askText), askText);
      r.ok(P('the founding result says none of "block N", "branch" (its text when shown)'), resultText.length > 0 && !TECH_WORDS.test(resultText), resultText);
      r.ok(P(`the founding result goes away by itself: shown at least ${FOUND_SHOWN_MIN_MS / 1000} s, hidden within ${FOUND_GONE_MS / 1000} s of being shown (the panel's FOUND_NOTICE_MS 8 s)`), gone && shownAt !== null && hiddenAt !== null && hiddenAt - shownAt >= FOUND_SHOWN_MIN_MS && hiddenAt - shownAt <= FOUND_GONE_MS, m.words.founding);
      r.ok(P('the toasts of the founding (and the welcome) say none of "block N", "branch", and at least one was shown'), toasts.length >= 1 && toasts.every((t) => !TECH_WORDS.test(t)), toasts);
      // "World time N s": the first number is the height (the page shows the height in plain words)
      const nums = (mini?.text || '').match(/\d+/g) || [];
      r.ok(P('the minimap line (chain-height) and its title say none of "block N", "branch"; its first number is the World\'s height (within 2)'), !!mini?.shown && !TECH_WORDS.test(mini.text) && !TECH_WORDS.test(mini.title) && nums.length >= 1 && hNow !== null && Math.abs(Number(nums[0]) - hNow) <= 2, m.words.founding.minimap);
    }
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
    await noteWords('A');
    await A.reload({ waitUntil: 'load', timeout: LOAD_MS });
    const backA = await playing(A, RESUME_MS);
    // live-cleanup: alone, the returning tab never says another player's tab runs the World before it keeps it
    {
      const kept = await roleIs(A, 'keeper', RESUME_MS);
      const seen = await linesUntil(A, 'keeper');
      m.words.returnA = { kept, lines: [...new Set(seen.lines.map((y) => `${y.role}: ${y.text}`))] };
      r.ok(P('A reloaded alone: until it keeps the World again its World panel never shows the follower line ("another player\'s tab runs it") (every draw of world-phase recorded)'), kept && seen.reached && !seen.lines.some((y) => FOLLOWER_LINE.test(y.text)), m.words.returnA);
    }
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
    const unitB0 = await B.evaluate(() => { const u = [...window.__game.units.latest.units.values()].find((y) => y.ownerId === window.__game.me.id && y.kind === 'settler'); return u ? { id: u.id, x: u.x, z: u.z } : null; });
    const unitB = unitB0?.id ?? null;
    const o = plotOrigin(metas.B.plotId);
    // A follower's page gets one state a block (the state at the block's end): a move that ends within the
    // rest of the block holding it is never on a follower's unit (the unit is idle at the target there).
    // The target is at least MIN_WALK from the unit, a walk longer than two blocks, so the order is still on
    // the unit at the end of its block. (7, 9) was 2.8 to 8.8 units from a new settler (spawned 2 to 3 units
    // around the stockpile): a near spawn reached it before the block ended (BACKLOG "B's move order")
    const MIN_WALK = UNITS.settler.speed * 2 * chainMod.BLOCK_TICKS / CONFIG.TICK_HZ;
    const target = [[7, 9], [3, 3], [3, 21], [21, 3]].map(([x, z]) => ({ x: o.x + x, z: o.z + z }))
      .find((t) => !unitB0 || Math.hypot(t.x - unitB0.x, t.z - unitB0.z) >= MIN_WALK) || { x: o.x + 3, z: o.z + 3 };
    const tOrder = Date.now();
    const sent = unitB !== null && await B.evaluate(({ u, t }) => window.__game.net.send({ t: 'order', unitIds: [u], order: { type: 'move', x: t.x, z: t.z } }), { u: unitB, t: target });
    const seenAt = {};
    const seenOrder = (page, k) => wait(page, ({ u, t }) => { const x = [...window.__game.units.latest.units.values()].find((y) => y.id === u); return x?.order?.type === 'move' && Math.abs(x.order.x - t.x) < 0.01 && Math.abs(x.order.z - t.z) < 0.01; }, { u: unitB, t: target }, ORDER_MS)
      .then((ok) => { if (ok) seenAt[k] = Date.now() - tOrder; return ok; });
    const seen = await Promise.all([[A, 'A'], [B, 'B'], [C, 'C']].map(([p, k]) => seenOrder(p, k)));
    m.order = { unit: unitB, from: unitB0, target, walk: unitB0 ? +Math.hypot(target.x - unitB0.x, target.z - unitB0.z).toFixed(2) : null, minWalk: MIN_WALK, sent, seen, ms: Date.now() - tOrder, seenMs: seenAt };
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
    await noteWords(rk);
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
    // live-cleanup: the branch-move notice in plain words. A move to another branch is not staged here: the
    // page's own chain handler (window.__game.net.h.chain, what the World worker's 'chain' message reaches) is
    // given a reorg of the worker's shape (sim/host.js: {discardedS, forkHeight}) on a tab about to close
    {
      const tp = pageOf(order[0].k);
      await tp.evaluate(() => window.__game.net.h.chain({ reorg: { discardedS: 7.4, forkHeight: 12 } })).catch(() => {});
      const ok = await wait(tp, () => { const e = document.querySelector('[data-testid="chain-discarded"]'); return !!e && e.getClientRects().length > 0; }, null, 3000);
      const text = ok ? ((await visible(tp, 'chain-discarded').first().innerText().catch(() => '')) || '') : '';
      m.words.branchToast = { tab: order[0].k, shown: ok, text };
      r.ok(P('the branch-move notice (chain-discarded) says none of "block N", "branch" and gives the seconds lost (7)'), ok && !TECH_WORDS.test(text) && /\b7 seconds\b/.test(text), m.words.branchToast);
    }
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
    const detailsP = await detailsOf(D);
    r.ok(P('About the World (world-more) shows world-facts-details: TEST_PHASE_DETAILS, the technical wording of two facts (only there: not on the join screen)'), detailsP.length === 1 && JSON.stringify(detailsP[0]) === JSON.stringify(TEST_PHASE_DETAILS), detailsP);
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
    {
      // live-cleanup: alone (D only waits, it has no land), the reopened holder never says another player's tab runs the World before it keeps it
      const seen = await linesUntil(hp2, 'keeper');
      m.words.returnH = { lines: [...new Set(seen.lines.map((y) => `${y.role}: ${y.text}`))] };
      r.ok(P('the reopened holder, alone: until it keeps the World its World panel never shows the follower line ("another player\'s tab runs it")'), woke && seen.reached && !seen.lines.some((y) => FOLLOWER_LINE.test(y.text)), m.words.returnH);
    }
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
    // live-cleanup: every toast and every World panel line any tab drew, in plain words
    const badToasts = words.toasts.filter((t) => TECH_WORDS.test(t));
    const badLines = [...new Set(words.lines)].filter((t) => TECH_WORDS.test(t));
    m.words.all = { toasts: words.toasts.length, lines: new Set(words.lines).size, badToasts: badToasts.slice(0, 5), badLines: badLines.slice(0, 5) };
    if (words.toasts.length || words.lines.length) r.ok(P('every toast and every line of the World panel (world-phase) any tab drew says none of "block N", "branch"'), badToasts.length === 0 && badLines.length === 0, m.words.all);
    m.ignoredConsole = ignored.slice(0, 6);
    m.problems = problems.slice(0, 15);
    m.csp = cspSeen.slice(0, 10);
    r.equal(P('console errors, page errors, failed requests, HTTP >= 400 (pages and workers)'), problems.length, 0);
    r.equal(P('CSP violations'), cspSeen.length + problems.filter((y) => / csp: /.test(y)).length, 0);
  }
}

// ---------- the published code beside the working tree (Node part; live-cleanup) ----------

/**
 * Nodes of the published code (PUBLISHED_REF, from git) and of this tree keep ONE World together: an old
 * node founds it, a new node joins it by the old one's snapshot, an old node joins by the new one's (the
 * founder serves none meanwhile: world-proc.mjs op 'snaps'); all three send signed move orders while the
 * keeper role passes between the two codes. Each node is `node --import <its tree>/scripts/verify/lib/
 * world-proc.mjs <its tree>/scripts/world-node.mjs` (the `world` scenario's runner and preload) on a
 * scripts/dev-relay.mjs of its own (a test World of its own: no Worker, nothing shared with the tabs).
 */
export async function mixedVersions(r, x) {
  const m = {};
  r.metric('mixed', m);
  const t0 = Date.now();
  const old = path.join(x.tmp, 'published');
  fs.mkdirSync(old, { recursive: true });
  try {
    execFileSync('sh', ['-c', `git -C "${ROOT}" archive ${PUBLISHED_REF} client sim scripts | tar -x -C "${old}"`], { stdio: 'pipe' });
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(old, 'node_modules'), 'dir');
  } catch (e) { r.ok(`mixed versions: the published code (${PUBLISHED_REF}) comes out of git`, false, String(e.stderr || e.message).slice(0, 300)); return; }
  const relay = await startDevRelay({ port: 0, limits: { openBurst: 10000, openPerSecond: 1000 } });
  const procs = [];
  const until = async (fn, ms, every = 200) => { for (const end = Date.now() + ms; ; await sleep(every)) { let v = null; try { v = await fn(); } catch { v = null; } if (v) return v; if (Date.now() > end) return null; } };
  const spawnNode = (label, root) => {
    const dir = path.join(x.tmp, `mixed-${label}`);
    fs.mkdirSync(dir, { recursive: true });
    const args = ['--import', pathToFileURL(path.join(root, 'scripts/verify/lib/world-proc.mjs')).href, path.join(root, 'scripts/world-node.mjs'),
      '--dir', dir, '--name', label, ...MIXED_FLAGS, '--relay', relay.url];
    const env = { ...process.env, ERAFABER_VERIFY_WORLD: JSON.stringify({ timing: MIXED_TIMING }) };
    const proc = spawn(process.execPath, args, { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    const n = { label, proc, err: '', calls: new Map(), seq: 0, exited: false };
    proc.stdout.on('data', () => {});
    proc.stderr.on('data', (d) => { n.err = (n.err + d).slice(-4000); });
    proc.on('message', (mm) => { const c = n.calls.get(mm?.id); if (c) { n.calls.delete(mm.id); if (mm.ok) c.resolve(mm.value); else c.reject(new Error(mm.error)); } });
    n.exit = new Promise((resolve) => proc.on('exit', () => { n.exited = true; for (const c of n.calls.values()) c.reject(new Error('exited')); n.calls.clear(); resolve(); }));
    n.ask = (op, a = {}) => new Promise((resolve, reject) => {
      if (n.exited) { reject(new Error(`${label} exited`)); return; }
      const id = ++n.seq;
      const t = setTimeout(() => { n.calls.delete(id); reject(new Error(`${label}: no answer to ${op}`)); }, 5000);
      n.calls.set(id, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
      try { proc.send({ id, op, ...a }); } catch (e) { clearTimeout(t); n.calls.delete(id); reject(e); }
    });
    n.state = () => n.ask('state');
    n.stop = async () => { if (n.exited) return; try { process.kill(proc.pid, 'SIGTERM'); } catch { return; } await Promise.race([n.exit, sleep(8000)]); if (!n.exited) { try { process.kill(proc.pid, 'SIGKILL'); } catch { /* gone */ } await n.exit; } };
    procs.push(n);
    return n;
  };
  const hasLand = (s) => s?.info?.phase === 'live' && s.info.land !== null && s.height !== null;
  try {
    // 1. the published code founds; the working tree joins by its snapshot; the published code joins by the working tree's
    const O = spawnNode('old1', old);
    const sO = await until(async () => { const s = await O.state(); return hasLand(s) && s.counts.founded === 1 ? s : null; }, MIXED_FOUND_MS);
    r.ok(`mixed versions: a node of the published code (${PUBLISHED_REF}) founds a test World and holds a land within ${MIXED_FOUND_MS / 1000} s`, !!sO, sO ? { h: sO.height } : O.err.slice(-400));
    if (!sO) return;
    const N = spawnNode('new1', ROOT);
    const sN = await until(async () => { const s = await N.state(); return hasLand(s) ? s : null; }, MIXED_JOIN_MS);
    r.ok(`mixed versions: a node of the working tree joins it (a snapshot of the published node, a land) within ${MIXED_JOIN_MS / 1000} s`, !!sN && sN.counts.synced === 1 && sN.counts.founded === 0, sN ? { synced: sN.counts.synced, founded: sN.counts.founded } : N.err.slice(-400));
    if (!sN) return;
    await O.ask('snaps', { on: false });
    const O2 = spawnNode('old2', old);
    const sO2 = await until(async () => { const s = await O2.state(); return hasLand(s) ? s : null; }, MIXED_JOIN_MS);
    await O.ask('snaps', { on: true });
    r.ok(`mixed versions: a second node of the published code joins by the working tree's snapshot (the founder serves none meanwhile) within ${MIXED_JOIN_MS / 1000} s`, !!sO2 && sO2.counts.synced === 1 && sO2.counts.founded === 0, sO2 ? { synced: sO2.counts.synced } : O2.err.slice(-400));
    if (!sO2) return;
    const all = [O, N, O2];
    m.joinedS = +((Date.now() - t0) / 1000).toFixed(1);
    // 2. orders on every node while the keeper role passes between the two codes
    const lands = { [sO.me]: 'old', [sN.me]: 'new', [sO2.me]: 'old' };
    const s0 = await Promise.all(all.map((n) => n.state()));
    const h0 = Math.max(...s0.map((s) => s.height));
    await Promise.all(all.map((n) => n.ask('orders', { on: true, everyMs: 250 })));
    const terms = await until(async () => {
      const s = await N.state();
      const ks = (s.blockLog || []).filter((b) => b.h > h0).map((b) => lands[b.keeper] || '?');
      return ks.includes('old') && ks.includes('new') && (s.height - h0) >= MIXED_BLOCKS ? ks : null;
    }, MIXED_RUN_MS, 500);
    await Promise.all(all.map((n) => n.ask('orders', { on: false }).catch(() => null)));
    m.keepers = terms ? [...new Set(terms)] : null;
    r.ok(`mixed versions: the keeper role passes between the two codes (blocks kept by the published code and by the working tree) over at least ${MIXED_BLOCKS} blocks within ${MIXED_RUN_MS / 1000} s`, !!terms, m.keepers || (await N.state().then((s) => (s.blockLog || []).slice(-8).map((b) => lands[b.keeper] || b.keeper?.slice(0, 8))).catch(() => null)));
    // 3. every order handed to the chain is in a block once; one chain; one state; no alarm, no branch move
    await sleep(MIXED_SETTLE_MS);
    const sent = await Promise.all(all.map((n) => n.ask('sent')));
    const ss = await Promise.all(all.map((n) => n.state()));
    const low = Math.min(...ss.map((s) => s.height));
    const cmds = await N.ask('cmds', { fromH: 0 });
    const inChain = new Map();
    for (const [land, seq] of cmds) { const k = `${land}:${seq}`; inChain.set(k, (inChain.get(k) || 0) + 1); }
    const missing = [], twice = [...inChain.entries()].filter(([, v]) => v > 1).map(([k]) => k.slice(0, 12));
    ss.forEach((s, i) => { for (const q of sent[i].sent) if (!inChain.has(`${s.me}:${q}`)) missing.push(`${all[i].label}:${q}`); });
    const orders = sent.reduce((a, y) => a + y.sent.length, 0);
    m.orders = { sent: sent.map((y) => y.sent.length), failed: sent.map((y) => y.failed.length), missing: missing.slice(0, 6), twice: twice.slice(0, 6) };
    r.ok(`mixed versions: every order handed to the chain on each node is in a block of the working tree's node, none twice (at least ${MIXED_ORDERS} orders)`, orders >= MIXED_ORDERS && missing.length === 0 && twice.length === 0, m.orders);
    // the same block hash at a common height on the three, and the same world state digest wherever two followers recorded one
    let common = null;
    for (let h = low; h >= Math.max(1, low - 5) && common === null; h--) { const hs = ss.map((s) => s.hashes[h]); if (hs.every((y) => y && y === hs[0])) common = h; }
    const stateHs = Object.keys(ss[0].stateAt).filter((h) => ss.slice(1).some((s) => s.stateAt[h] !== undefined));
    const stateDiff = stateHs.filter((h) => { const v = ss.map((s) => s.stateAt[h]).filter((y) => y !== undefined); return v.some((y) => y !== v[0]); });
    const crossStates = Object.keys(ss[1].stateAt).filter((h) => ss[0].stateAt[h] !== undefined || ss[2].stateAt[h] !== undefined).length;
    m.oneChain = { heights: ss.map((s) => s.height), common, crossStates, stateDiff: stateDiff.slice(0, 5), alarms: ss.map((s) => s.alarms), reorgs: ss.map((s) => s.counts.reorgs), refused: ss.map((s) => s.refused) };
    r.ok('mixed versions: one chain (the same block hash at a common height on the three nodes), the same world state digest at every height a published and a working-tree follower both recorded (at least 3), no state alarm, no branch move',
      common !== null && common >= h0 + MIXED_BLOCKS && crossStates >= 3 && stateDiff.length === 0 && ss.every((s) => s.alarms === 0 && (s.counts.reorgs || 0) === 0), m.oneChain);
    m.seconds = +((Date.now() - t0) / 1000).toFixed(1);
  } catch (e) {
    r.ok('mixed versions: ran to the end', false, String(e?.stack || e).split('\n').slice(0, 3).join(' | '));
  } finally {
    for (const n of procs) await n.stop().catch(() => {});
    m.stderr = procs.filter((n) => /error|refused|alarm/i.test(n.err)).map((n) => `${n.label}: ${n.err.slice(-300)}`).slice(0, 3);
    await relay.close().catch(() => {});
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
    for (const d of ['client', 'net', 'sim', 'scripts']) fs.cpSync(path.join(ROOT, d), path.join(x.copy, d), { recursive: true, filter: (s) => !s.includes(`${path.sep}verify${path.sep}`) });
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
    x.startWorker = async (siteDir) => { x.dev = await startCloudDev({ old: true, port, build: false, siteDir, readyMs: START_MS }); port = x.dev.port; x.ownWs = `${x.dev.url.replace(/^http/, 'ws')}${RELAY_PATH}`; };
    x.stopWorker = async () => { const d = x.dev; await d.close(); x.dev = { ...d, stopped: true }; };
    try { await x.startWorker(x.siteF); } catch (e) {
      r.ok('the local Worker starts (cloud/dev.mjs on the published cloud/wrangler.jsonc)', false, String(e.message || e).slice(0, 1500));
      return r.result();
    }
    r.ok('the local Worker starts (cloud/dev.mjs on the published cloud/wrangler.jsonc)', true);
    const servedCsp = (await fetch(x.dev.url + '/')).headers.get('content-security-policy');
    r.ok('served connect-src = \'self\' + the reserve relay + the helper (no WebRTC, no blanket ws:/wss:)', sameSet(connectSrc(servedCsp), ["'self'", originOf(x.reserve.url), ...HELPER]), connectSrc(servedCsp));
    r.metric('worker', { url: x.dev.url, reserve: x.reserve.url, genesis: x.gid.slice(0, 16), testOnly: TEST_ONLY });

    // live-cleanup: the plain words of the branch notice of the World panel (world-branch), for each form
    {
      const forms = [{ lostSeconds: 12.4, lostOrders: 3, resentOrders: 3 }, { lostSeconds: 12, lostOrders: 3, resentOrders: 1 }, { lostSeconds: 4, lostOrders: 1, resentOrders: 0 }, { lostSeconds: 4, lostOrders: 0, resentOrders: 0 }, { whole: true }];
      const texts = forms.map((f) => branchNotice(f));
      r.metric('branchNotice', texts);
      r.ok('the World panel\'s branch notice (sim/world-node.js branchNotice) says none of "block N", "branch" in each form, and never more orders sent again than undone', texts.every((t) => t.length > 0 && !TECH_WORDS.test(t)) && /Your 3 orders/.test(texts[0]) && /3 of your orders.*1 sent again.*2 were too old/.test(texts[1]), texts);
    }
    // live-cleanup: the published code and the working tree on one World (Node processes, beside the browsers)
    const mixed = mixedVersions(r, x);
    x.mixed = mixed;
    if (ctx && ctx.browser === false) { await mixed; r.metric('browser', 'skipped (--no-browser)'); return r.result(); }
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
    await mixed;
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
    if (x.mixed) await x.mixed.catch(() => {});
    for (const p of x.procs) await p.stop().catch(() => {});
    if (x.dev && !x.dev.stopped) await x.dev.close().catch(() => {});
    if (x.reserve?.srv) await x.reserve.srv.close().catch(() => {});
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return r.result();
}
