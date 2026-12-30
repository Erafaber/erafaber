// (12) The project's relay function on Cloudflare Workers, run locally (stage 2 "cloud-relay").
//
// Builds the static site into a temporary folder from a copy of the sources whose
// client/site-config.js names one OPEN room of the World (relayOpenRooms, "{genesis}" form, as
// delivery one-world will), with a local scripts/dev-relay.mjs as the site's reserve relay and a
// low proof-of-work difficulty (so Node can make valid stamps quickly; the relay must read that
// difficulty from the same site configuration). The build lists the same-origin relay "/relay"
// first. Then it starts the Worker (cloud/dev.mjs startCloudDev: `wrangler dev --local`, the
// PUBLISHED cloud/wrangler.jsonc with only the paths changed, no test controls) on that folder.
// If the local Worker does not start, the scenario fails saying why.
//
// Node part (always, also with --no-browser): the default build's relay list and CSP; the served
// headers of static files equal the build's _headers, _headers itself is not served, the Worker's
// own answers carry strict headers; the NIP-11 document; no test controls in the published config;
// the WebSocket endpoint refuses foreign Origins and what is not the protocol (not JSON, unknown
// type, too large, another kind); in the World's open room, junk without work (no stamp, a made-up
// stamp, too few bits) is refused by the relay itself ("pow: ...") and never delivered; the
// per-address open-room budget answers "rate-limited" after exactly the configured burst, for one
// IPv4 address, for two hosts of one IPv6 /64 (another /64 has its own budget) and for the
// IPv4-mapped form of the first address (addresses forwarded as CF-Connecting-IP, which wrangler's
// local mode takes from the client); the World-wide ceiling on new keys answers "rate-limited"
// after its configured burst for valid stamped events from several addresses, while a key already
// seen still passes; connections per address are bounded.
//
// Browser part (Chromium required, Firefox when cached; skipped by --no-browser): pages A and B
// (own contexts) load the game from the Worker (the document's security headers checked) and start
// a world in the tab; C (the newcomer) is a plain document of the same site. In each page a
// RelayLink of the site's modules (import('/relay-link.js')) with the site's relays
// (siteRelays(SITE): "/relay" becomes ws://<the Worker>/relay) and the World genesis. A and B
// exchange messages through the same-origin relay only and report they are NOT on the reserve
// (window.__game.relay); the Worker is stopped: the pages report the reserve and messages cross
// through it; the Worker is restarted on the same port: the pages reconnect to it and, after
// RELAY_TIMING.ownSteadyMs, leave the reserve. Meanwhile C's claim with its proof of work in the
// open room reaches a keeper link in A through the Worker, and the solo game in A keeps real time
// (ticks and blocks) across the Worker's stop and restart. Network log: only the Worker's origin
// and, from the stop on, the reserve relay. Zero console errors (except the browser's own
// WebSocket errors to the stopped Worker), page errors, failed requests, HTTP >= 400 and CSP
// violations.
//
// Not exercised here (local mode cannot show it; NOTES.md "Cloud relay"): eviction of the Durable
// Object by Cloudflare, the free-plan quotas, Cloudflare's handling of a client-sent
// CF-Connecting-IP, the memory and CPU limits.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocket as WsClient } from 'ws';
import { Report, sleep } from '../lib/check.mjs';
import { launch } from './browser.mjs';
import { startDevRelay } from '../../dev-relay.mjs';
import { startCloudDev } from '../../../cloud/dev.mjs';
import { RELAY_PATH, CLOUD, cloudLimits, WORKER_HEADERS } from '../../../cloud/relay-config.js';
import { RELAY_TIMING } from '../../../client/relay-link.js';
import { DEFAULT_RELAYS } from '../../../client/old-relays.js';
import { newTransportKey, signEvent, roomFromName } from '../../../client/relay-crypto.js';
import { RELAY_PROTO } from '../../../sim/relay-proto.js';
import { WORK, workWindow, workBits, landCommit, solveWork, stampTag } from '../../../sim/relay-work.js';
import { genesisId } from '../../../sim/chain.js';
import { CONFIG } from '../../../sim/config.js';
import { enterAndFound, enterWorld } from '../lib/world-page.mjs';

export const name = 'cloud';
export const description = 'Cloud relay: the Worker in wrangler local mode serves the site (headers) and /relay (RelayCore); work, per-address /64 and new-key limits answer rate-limited; two tabs talk via the same-origin relay, reserve while the Worker is down, back after; solo game plays; Chromium + Firefox';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const VIEWPORT = { width: 1100, height: 700 };
const TICK_HZ = CONFIG.TICK_HZ;
const BITS = 14;                // the scenario site's proof-of-work difficulty (--work-bits): Node mints stamps at it
const OPEN_ROOM = 'erafaber-verify-open:{genesis}';   // the open room the scenario's site configuration names
// thresholds
const START_MS = 60000;         // the local Worker answers within this
const LOAD_MS = 45000;          // a game page shows its join screen within this (start-up, not measured)
const ANSWER_MS = 5000;         // the relay answers a burst of frames within this
const SUB_MS = 8000;            // a page connected and subscribed on the Worker's relay within this
const DELIVER_MS = 5000;        // a burst of messages delivered within this
const LATENCY_WORST_MS = 2000;  // worst send → receive time of a message through the Worker
const RESERVE_MS = 12000;       // Worker stopped: the page is on the reserve within this (reserveAfterMs 5 s)
const RECONNECT_MS = 15000;     // Worker restarted: the page is connected and subscribed to it again within this
const LEAVE_RESERVE_MS = RELAY_TIMING.ownSteadyMs + 10000;   // ... and off the reserve within this of reconnecting
const CLAIM_MS = 5000;          // the newcomer's claim reaches the keeper within this
const WORK_MS = 30000;          // the newcomer's search at BITS ends within this
const RATE_TOL = 0.10;          // the solo game's ticks per wall second within ±10% of TICK_HZ
const BLOCK_RATE_TOL = 0.15;    // and its blocks per second within 1 ± 0.15
const N_MSGS = 10;
const NEW_KEYS_EXTRA = 5;       // valid new keys sent beyond the ceiling's burst

const visible = (page, id) => page.getByTestId(id).filter({ visible: true });
const inGame = (page, timeout = 20000) => page.waitForFunction(() => window.__game?.me?.id != null && !!window.__game?.land
  && !document.getElementById('hud')?.classList.contains('hidden'), null, { timeout }).then(() => true, () => false);
const connectSrc = (csp) => ((/(?:^|;)\s*connect-src\s+([^;]*)/.exec(csp || '') || [])[1] || '').trim().split(/\s+/).filter(Boolean);
const sameSet = (a, b) => a.length === b.length && [...a].sort().join(' ') === [...b].sort().join(' ');
const HELPER = ['ws://127.0.0.1:*', 'ws://localhost:*'];
const originOf = (u) => { const x = new URL(u); return `${x.protocol}//${x.host}`; };
const hex = (n) => crypto.randomBytes(n).toString('hex');

/** scripts/build-site.mjs (of `root`) into `out`; → {status, stderr, stdout}. */
function build(out, args = [], root = ROOT) {
  const env = { ...process.env };
  for (const k of ['ERAFABER_OWN_RELAYS', 'ERAFABER_RESERVE_RELAYS', 'ERAFABER_WORK_BITS']) delete env[k];
  const res = spawnSync(process.execPath, [path.join(root, 'scripts/build-site.mjs'), '--old', '--out', out, ...args], { cwd: root, env, encoding: 'utf8' });
  return { status: res.status, stderr: res.stderr || '', stdout: res.stdout || '' };
}

/** The rules of a _headers file: [{pattern, headers: {name: value}}]. */
function parseHeaders(text) {
  const rules = [];
  for (const line of text.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (/^\S/.test(line)) { rules.push({ pattern: line.trim(), headers: {} }); continue; }
    const m = /^\s+([^:]+):\s*(.*)$/.exec(line);
    if (m && rules.length) rules[rules.length - 1].headers[m[1].trim().toLowerCase()] = m[2].trim();
  }
  return rules;
}

/**
 * Accepted events of an in-process relay core per room (the event's room tag): the pages' World nodes
 * use the same relays (the keeper's bridge publishes on the reserve: one-world), so what the scenario's
 * own links did is counted by their rooms. → {of(roomIds)}
 */
function roomCounter(core) {
  const room = new Map();
  const counts = new Map();
  const handle = core._handle.bind(core);
  core._handle = (c, text) => {
    try { const m = JSON.parse(text); if (m[0] === 'EVENT' && m[1]?.id) room.set(m[1].id, (m[1].tags || []).find((t) => t[0] === RELAY_PROTO.TAG)?.[1] ?? null); } catch { /* not JSON */ }
    return handle(c, text);
  };
  const out = core._out.bind(core);
  core._out = (c, msg) => {
    if (Array.isArray(msg) && msg[0] === 'OK' && room.has(msg[1])) {
      if (msg[2] === true && !/^duplicate/.test(String(msg[3] || ''))) { const k = room.get(msg[1]); counts.set(k, (counts.get(k) || 0) + 1); }
      room.delete(msg[1]);
    }
    return out(c, msg);
  };
  return { of: (ids) => ids.reduce((s, id) => s + (counts.get(id) || 0), 0), counts };
}

// ---------- Node clients of the relay ----------

/** A WebSocket to the relay; address: sent as CF-Connecting-IP. → {ws, got, status, error, open} */
function sock(url, { address = null, origin = null } = {}) {
  return new Promise((resolve) => {
    const ws = new WsClient(url, { headers: address ? { 'CF-Connecting-IP': address } : {}, ...(origin ? { origin } : {}) });
    const s = { ws, got: [], status: null, error: null, open: false };
    let done = false;
    const end = () => { if (!done) { done = true; resolve(s); } };
    ws.on('message', (d) => { try { s.got.push(JSON.parse(String(d))); } catch { s.got.push(['(not json)', String(d).slice(0, 100)]); } });
    ws.once('open', () => { s.open = true; end(); });
    ws.once('unexpected-response', (req, res) => { s.status = res.statusCode; req.destroy(); end(); });
    ws.on('error', (e) => { s.error ||= String(e.message || e); end(); });
    setTimeout(() => { s.error ||= 'timeout'; end(); }, ANSWER_MS).unref();
  });
}
const closeSock = (s) => { try { s.ws.terminate(); } catch { /* gone */ } };
const until = async (cond, ms, step = 25) => { const end = Date.now() + ms; while (Date.now() < end) { if (cond()) return true; await sleep(step); } return cond(); };
/** The OK answers of `s` for these event ids (waits up to ANSWER_MS): → [[accepted, reason] | null] */
async function oks(s, ids) {
  const find = (id) => s.got.find((m) => m[0] === 'OK' && m[1] === id);
  await until(() => ids.every(find), ANSWER_MS);
  return ids.map((id) => { const m = find(id); return m ? [m[2], m[3]] : null; });
}
const sendEvents = (s, evs) => { for (const e of evs) s.ws.send(JSON.stringify(['EVENT', e])); };

// ---------- one engine ----------

async function playCloud(r, engine, browser, x) {
  const P = (s) => `${engine}: ${s}`;
  const m = {};
  r.metric(engine, m);
  const shotDir = path.join(x.outDir, `cloud-${engine}`);
  fs.mkdirSync(shotDir, { recursive: true });
  const base = x.dev.url;
  const ownWs = `${base.replace(/^http/, 'ws')}${RELAY_PATH}`;
  const resUrl = x.reserve.url.replace(/\/$/, '');
  const ROOM = `verify-cloud-${hex(6)}`;
  x.scenarioRooms.push((await roomFromName(ROOM)).id);
  const problems = [];
  const ignored = [];
  const network = [];
  const contexts = [];
  let workerDown = false;     // the scenario stopped the Worker (its WebSocket errors are expected)
  let tStop = Infinity;

  async function openPage(label, at = '/') {
    const context = await browser.newContext({ viewport: VIEWPORT });
    contexts.push(context);
    if (at !== '/') await context.route('**/favicon.ico', (route) => route.fulfill({ status: 204, body: '' }));
    await context.addInitScript(() => {
      try { localStorage.setItem('erafaber.helpSeen', '1'); } catch {}
      window.__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    });
    context.on('request', (req) => network.push({ page: label, kind: 'http', url: req.url(), at: Date.now() }));
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('console', (msg) => {
      const t = msg.text();
      if (msg.type() === 'error') {
        if (workerDown && t.includes(ownWs) && /websocket|connection|establish|interrupted/i.test(t)) { ignored.push(`${label}: ${t.slice(0, 160)}`); return; }
        problems.push(`${label} console: ${t}`);
      } else if (/content[- ]security[- ]policy/i.test(t)) problems.push(`${label} csp: ${t}`);
    });
    page.on('pageerror', (e) => problems.push(`${label} pageerror: ${e.message}`));
    page.on('requestfailed', (req) => problems.push(`${label} requestfailed: ${req.url()} ${req.failure()?.errorText || ''}`));
    page.on('response', (res) => { if (res.status() >= 400) problems.push(`${label} HTTP ${res.status()}: ${res.url()}`); });
    page.on('worker', (w) => w.on?.('console', (msg) => { if (msg.type() === 'error') problems.push(`${label} worker console: ${msg.text()}`); }));
    page.on('websocket', (ws) => network.push({ page: label, kind: 'ws', url: ws.url(), at: Date.now() }));
    const resp = await page.goto(base + at, { waitUntil: 'load', timeout: 45000 });
    return { page, headers: resp ? resp.headers() : {} };
  }

  const prepare = (page) => page.evaluate(async (g) => {
    const rl = { ...(await import('/relay-link.js')), ...(await import('/old-relays.js')) };
    const rc = await import('/relay-crypto.js');
    const id = await import('/identity.js');
    const { SITE } = await import('/site-config.js');
    const pub = await id.publicKeyHex();
    const transport = await rc.newTransportKey();
    window.__v = { rl, rc, id, SITE, pub, transport, genesis: g, msgs: [], open: { msgs: [] } };
    return { land: pub, transport: transport.pub, siteRelays: SITE.relays, relays: rl.siteRelays(SITE), accountPub: window.__game?.account?.pub ?? null };
  }, x.gid);
  const openLink = (page, accept, room) => page.evaluate(async ({ accept, room }) => {
    const v = window.__v;
    v.link = new v.rl.RelayLink({
      provider: v.rl.relayProvider(v.rl.siteRelays(v.SITE)), genesis: v.genesis, land: { pub: v.pub, sign: v.id.sign }, transport: v.transport, accept,
      onMessage: (msg) => v.msgs.push({ room: msg.room, land: msg.land, relay: msg.relay, data: msg.data, at: Date.now() }),
    });
    await v.link.join(room);
    return true;
  }, { accept, room });
  const send = (page, tag, n) => page.evaluate(async ({ room, tag, n }) => {
    for (let i = 0; i < n; i++) await window.__v.link.send(room, JSON.stringify({ tag, i, sentAt: Date.now() }));
  }, { room: ROOM, tag, n });
  const msgs = (page, tag) => page.evaluate((tag) => window.__v.msgs.map((x) => ({ ...x, body: JSON.parse(x.data) })).filter((x) => x.body.tag === tag), tag);
  const got = (page, tag, n, timeout = DELIVER_MS) => page.waitForFunction(({ tag, n }) => window.__v.msgs.filter((x) => JSON.parse(x.data).tag === tag).length >= n, { tag, n }, { timeout, polling: 50 }).then(() => true, () => false);
  // window.__game.relay: the page's report of its latest open link
  const hook = (page) => page.evaluate(() => (window.__game?.relay ? JSON.parse(JSON.stringify(window.__game.relay)) : null));
  const waitHook = (page, kind, timeout) => page.waitForFunction(({ kind, ownWs, resUrl }) => {
    const s = window.__game?.relay;
    if (!s) return false;
    const own = s.relays.find((y) => y.url === ownWs);
    const res = s.relays.find((y) => y.url.replace(/\/$/, '') === resUrl);
    if (kind === 'own') return !s.usingReserve && own && own.role === 'own' && own.connected && own.subscribed && s.relays.filter((y) => y.role === 'own').length === 1;
    if (kind === 'ownBack') return own && own.connected && own.subscribed;
    if (kind === 'reserve') return s.usingReserve === true && res && res.role === 'reserve' && res.connected && res.subscribed && own && !own.connected;
    if (kind === 'leftReserve') return s.usingReserve === false && own && own.connected && own.subscribed && res && !res.connected;
    return false;
  }, { kind, ownWs, resUrl }, { timeout, polling: 100 }).then(() => true, () => false);
  const relaysOf = async (page) => (await hook(page))?.relays?.map((y) => ({ url: y.url, role: y.role, state: y.state, connected: y.connected, subscribed: y.subscribed }));
  const gameClock = (page) => page.evaluate(async () => {
    const s = await window.__game?.local?.stats();
    const el = document.querySelector('[data-testid="chain-height"]');
    const shown = el && el.getClientRects().length > 0 ? Number((el.textContent.match(/\d+/) || [NaN])[0]) : null;
    const stock = window.__game?.land?.stock || {};
    return { t: Date.now(), tick: s?.tick ?? null, height: window.__game?.chain?.height ?? null, shown, alarms: window.__game?.chain?.alarms ?? null, stock: Object.values(stock).reduce((a, b) => a + (Number(b) || 0), 0) };
  });

  try {
    // ---- the game from the Worker ----
    const { page: A, headers: hA } = await openPage('A');
    const { page: B } = await openPage('B');
    const { page: C } = await openPage('C', '/site-config.js');
    const want = x.siteHeaders;
    m.documentHeaders = { csp: hA['content-security-policy']?.slice(0, 80) };
    r.ok(P('the game document from the Worker carries the security headers of _headers (CSP, nosniff, referrer, permissions)'),
      Object.entries(want).every(([k, v]) => hA[k] === v), { want, got: Object.fromEntries(Object.keys(want).map((k) => [k, hA[k]])) });
    // the site has only the World (one-world): on this dev site (--dev-founding) A founds it and plays its land;
    // B enters the same World (it watches until a new land opens: one every 10 minutes of world time)
    for (const page of [A, B]) await page.getByTestId('join-name').waitFor({ timeout: LOAD_MS });   // a software-WebGL page can take long: not a threshold
    const eA = await enterAndFound(A, `ClA${engine.slice(0, 2)}`);
    r.ok(P('page A: in game after start-local-world and world-found (served by the Worker): A founds the World and plays its land'), eA.ok && await inGame(A, 30000), eA);
    const eB = await enterWorld(B, `ClB${engine.slice(0, 2)}`);
    r.ok(P('page B: in the same World after start-local-world (served by the Worker): live, block 1 = A\'s'), eB.ok
      && await B.evaluate(() => window.__game.world.info.block1) === await A.evaluate(() => window.__game.world.info.block1), eB);
    // the World's own traffic on the reserve: only A's bridge while it keeps the World, and the page says so
    const bridgeA = await A.waitForFunction(() => { const e = document.querySelector('[data-testid="world-relay"]'); return !!e && e.getClientRects().length > 0 && e.dataset.kind === 'bridge'; }, null, { timeout: 10000 }).then(() => true, () => false);
    r.ok(P('page A keeps the World and shows the bridge notice (world-relay bridge: its World node also publishes on the reserve, by design)'), bridgeA && await A.evaluate(() => window.__game.world.info.role) === 'keeper');
    r.ok(P('page A: chain-height shown'), await visible(A, 'chain-height').waitFor({ timeout: 5000 }).then(() => true, () => false));
    const clock0 = await gameClock(A);

    // ---- links with the site's relays: the same-origin relay first ----
    const kA = await prepare(A), kB = await prepare(B), kC = await prepare(C);
    r.equal(P('site-config.js lists the same-origin relay first'), kA.siteRelays, { own: [RELAY_PATH], reserve: [x.reserve.url] });
    r.equal(P('the page turns it into a WebSocket URL on its own origin'), kA.relays, { own: [ownWs], reserve: [x.reserve.url] });
    r.equal(P('page A: the link signs with the game\'s land key'), kA.land, kA.accountPub);
    const AB = [{ land: kA.land, transport: kA.transport }, { land: kB.land, transport: kB.transport }];
    await openLink(A, AB, ROOM);
    await openLink(B, AB, ROOM);
    const subs = await Promise.all([A, B].map((p) => waitHook(p, 'own', SUB_MS)));
    r.ok(P(`A and B connected and subscribed on the Worker's relay within ${SUB_MS / 1000} s, NOT on the reserve (__game.relay)`), subs.every(Boolean), await relaysOf(A));
    const h0 = await hook(A);
    r.ok(P('__game.relay: usingReserve false, the reserve relay off'), h0 && h0.usingReserve === false && h0.relays.find((y) => y.role === 'reserve')?.state === 'off', h0?.relays);
    const resAccepted0 = x.reserveRooms.of(x.scenarioRooms);

    // ---- A ↔ B through the Worker ----
    await Promise.all([send(A, 'a1', N_MSGS), send(B, 'b1', N_MSGS)]);
    const okAB = (await got(B, 'a1', N_MSGS)) && (await got(A, 'b1', N_MSGS));
    await sleep(500);
    const bGot = await msgs(B, 'a1'), aGot = await msgs(A, 'b1');
    r.ok(P(`A and B receive each other's ${N_MSGS} messages within ${DELIVER_MS / 1000} s`), okAB, { b: bGot.length, a: aGot.length });
    r.equal(P('each message once, in order, from the sender\'s land key'), { b: bGot.map((y) => y.body.i), a: aGot.map((y) => y.body.i), lands: [...new Set([...bGot.map((y) => y.land === kA.land), ...aGot.map((y) => y.land === kB.land)])] },
      { b: [...Array(N_MSGS).keys()], a: [...Array(N_MSGS).keys()], lands: [true] });
    r.equal(P('every message came through the same-origin relay'), [...new Set([...bGot, ...aGot].map((y) => y.relay))], [ownWs]);
    const lat = [...bGot, ...aGot].map((y) => y.at - y.body.sentAt).sort((a, b) => a - b);
    m.latencyMs = { median: lat[Math.floor(lat.length / 2)], worst: lat[lat.length - 1] };
    r.atMost(P('worst send → receive time through the Worker (ms)'), m.latencyMs.worst ?? NaN, LATENCY_WORST_MS);
    r.equal(P('the reserve relay accepted nothing of the pages\' links while the Worker served (the scenario\'s rooms; the World\'s bridge apart)'), x.reserveRooms.of(x.scenarioRooms) - resAccepted0, 0);
    // the reserve's WebSocket is allowed for the World's worker (the keeper's bridge, shown above), not for the pages' links (checked by the reserve's counts per room)
    const before = network.filter((n) => !(n.kind === 'http' ? originOf(n.url) === base || /^(data|blob):/.test(n.url) : n.url === ownWs || (bridgeA && n.url.replace(/\/$/, '') === resUrl)));
    r.equal(P('network log while the Worker serves: every request to the Worker\'s origin, every WebSocket to its /relay (or the reserve for the World\'s bridge)'), before.map((n) => `${n.page} ${n.kind} ${n.url}`), []);

    // ---- the Worker stops: the reserve ----
    workerDown = true;
    tStop = Date.now();
    await x.stopWorker();
    const stopped = await fetch(`${base}/site-config.js`).then(() => false, () => true);
    r.ok(P('the local Worker is stopped (its port refuses connections)'), stopped);
    const resv = await Promise.all([A, B].map((p) => waitHook(p, 'reserve', RESERVE_MS)));
    m.reserveMs = Date.now() - tStop;
    r.ok(P(`Worker stopped: A and B report usingReserve with the reserve connected and subscribed within ${RESERVE_MS / 1000} s`), resv.every(Boolean), { ms: m.reserveMs, A: await relaysOf(A) });
    await send(A, 'a2', 3);
    const okRes = await got(B, 'a2', 3);
    const bGot2 = await msgs(B, 'a2');
    r.ok(P('on the reserve: B receives A\'s messages through the reserve relay'), okRes && bGot2.length === 3 && bGot2.every((y) => String(y.relay).replace(/\/$/, '') === resUrl), bGot2.map((y) => y.relay));

    // ---- the Worker restarts on the same port: back on it ----
    const tRestart = Date.now();
    try { await x.startWorker(); } catch (e) { r.ok(P('the local Worker restarts on the same port'), false, e.message); return; }
    m.restartMs = Date.now() - tRestart;
    const back = await Promise.all([A, B].map((p) => waitHook(p, 'ownBack', RECONNECT_MS)));
    const tBack = Date.now();
    m.reconnectMs = tBack - tRestart;
    r.ok(P(`Worker restarted: A and B connected and subscribed to it again within ${RECONNECT_MS / 1000} s`), back.every(Boolean), { ms: m.reconnectMs, A: await relaysOf(A) });
    await sleep(500);
    workerDown = false;

    // ---- meanwhile (the reserve is left after ownSteadyMs): a newcomer's claim through the Worker ----
    const openName = OPEN_ROOM.split('{genesis}').join(x.gid);
    const openLinkIn = (page) => page.evaluate(async (name) => {
      const v = window.__v;
      v.okLink = new v.rl.RelayLink({
        provider: v.rl.relayProvider(v.rl.siteRelays(v.SITE)), genesis: v.genesis, land: { pub: v.pub, sign: v.id.sign },
        transport: await v.rc.newTransportKey(), accept: [], limits: v.rl.siteWork(v.SITE),
        onMessage: (msg) => v.open.msgs.push({ land: msg.land, stranger: msg.stranger, relay: msg.relay, at: Date.now() }),
      });
      await v.okLink.join(name, { open: true });
      return { bits: v.okLink.stats().work.bits };
    }, openName);
    const keeper = await openLinkIn(A);
    const newcomer = await openLinkIn(C);
    r.equal(P('keeper and newcomer require the site\'s difficulty (site-config.js relayWork)'), [keeper.bits, newcomer.bits], [BITS, BITS]);
    const okSub = (page) => page.waitForFunction((u) => window.__v.okLink.stats().relays.some((y) => y.url === u && y.connected && y.subscribed), ownWs, { timeout: SUB_MS, polling: 100 }).then(() => true, () => false);
    r.ok(P('keeper (A) and newcomer (C) subscribed to the open room on the Worker'), (await okSub(A)) && (await okSub(C)));
    const work = await C.evaluate(async ({ name, maxMs }) => {
      try {
        const st = await Promise.race([window.__v.okLink.prepare(name), new Promise((_, j) => setTimeout(() => j(new Error('timeout')), maxMs))]);
        return { bits: st.bits, ms: st.ms };
      } catch (e) { return { error: String(e.message || e) }; }
    }, { name: openName, maxMs: WORK_MS });
    m.work = work;
    r.ok(P(`the newcomer computed its proof of work (${BITS} bits) within ${WORK_MS / 1000} s`), !work.error && work.bits >= BITS, work);
    const tClaim = Date.now();
    await C.evaluate(async (name) => { await window.__v.okLink.send(name, JSON.stringify({ t: 'claim', land: window.__v.pub })); }, openName);
    const claimed = await A.waitForFunction((land) => window.__v.open.msgs.some((y) => y.land === land && y.stranger === true), kC.land, { timeout: CLAIM_MS, polling: 50 }).then(() => true, () => false);
    m.claimMs = Date.now() - tClaim;
    r.ok(P(`the newcomer's claim reaches the keeper within ${CLAIM_MS / 1000} s, flagged stranger, from C's land key`), claimed, m.claimMs);
    const claimRec = await A.evaluate(() => window.__v.open.msgs.slice(0, 3));
    r.ok(P('the claim came through the Worker\'s relay'), claimRec.length > 0 && claimRec.every((y) => y.relay === ownWs), claimRec);
    const cs = await C.evaluate(() => JSON.parse(JSON.stringify(window.__v.okLink.stats())));
    const cOwn = cs.relays.find((y) => y.url === ownWs);
    m.newcomerRelay = cOwn && { accepted: cOwn.accepted, refused: cOwn.refused, rateLimited: cOwn.rateLimited };
    r.ok(P('the Worker\'s relay accepted the stamped claim (accepted >= 1, refused 0)'), cOwn && cOwn.accepted >= 1 && cOwn.refused === 0, m.newcomerRelay);
    for (const p of [A, C]) await p.evaluate(() => window.__v.okLink.close());

    // ---- the solo game played on through the Worker's stop and restart ----
    const clock1 = await gameClock(A);
    const secs = (clock1.t - clock0.t) / 1000;
    const ratio = (clock1.tick - clock0.tick) / secs / TICK_HZ;
    const blocks = (clock1.height - clock0.height) / secs;
    m.game = { seconds: +secs.toFixed(1), tickRatio: +ratio.toFixed(3), blocksPerS: +blocks.toFixed(3), shown: clock1.shown, height: clock1.height, alarms: clock1.alarms, stock: [clock0.stock, clock1.stock] };
    r.ok(P(`the World's game in A (its keeper) ticks at real time across the Worker's stop and restart (ratio within 1 ± ${RATE_TOL})`), Number.isFinite(ratio) && Math.abs(ratio - 1) <= RATE_TOL, m.game);
    r.ok(P(`its block height rises about one per second (within 1 ± ${BLOCK_RATE_TOL})`), Number.isFinite(blocks) && Math.abs(blocks - 1) <= BLOCK_RATE_TOL, m.game);
    r.ok(P('chain-height shows the chain\'s height (within 1), no chain alarm'), Math.abs(clock1.shown - clock1.height) <= 1 && clock1.alarms === 0, m.game);

    // ---- the reserve is left once the Worker has served for ownSteadyMs ----
    const left = await Promise.all([A, B].map((p) => waitHook(p, 'leftReserve', Math.max(1000, LEAVE_RESERVE_MS - (Date.now() - tBack)))));
    m.leftReserveMs = Date.now() - tBack;
    r.ok(P(`A and B leave the reserve within ${LEAVE_RESERVE_MS / 1000} s of reconnecting (ownSteadyMs ${RELAY_TIMING.ownSteadyMs / 1000} s): usingReserve false, reserve closed`), left.every(Boolean), { ms: m.leftReserveMs, A: await relaysOf(A) });
    const resAccepted1 = x.reserveRooms.of(x.scenarioRooms);
    await send(A, 'a3', 5);
    const ok3 = await got(B, 'a3', 5);
    await sleep(300);
    const bGot3 = await msgs(B, 'a3');
    r.ok(P('back on the Worker: B receives A\'s messages through the same-origin relay only'), ok3 && bGot3.length === 5 && bGot3.every((y) => y.relay === ownWs), bGot3.map((y) => y.relay));
    r.equal(P('the reserve relay accepted nothing of the pages\' links once the page left it (the scenario\'s rooms)'), x.reserveRooms.of(x.scenarioRooms) - resAccepted1, 0);
    await A.screenshot({ path: path.join(shotDir, 'page-A.png') }).catch(() => {});

    // ---- network log, console, CSP ----
    const foreign = network.filter((n) => {
      if (n.kind === 'http') return !(originOf(n.url) === base || /^(data|blob):/.test(n.url));
      if (n.url === ownWs) return false;
      return !(n.url.replace(/\/$/, '') === resUrl && (n.at >= tStop || bridgeA));
    });
    m.network = { requests: network.filter((n) => n.kind === 'http').length, websockets: [...new Set(network.filter((n) => n.kind === 'ws').map((n) => n.url))] };
    r.equal(P('network log: only the Worker\'s origin, and the reserve relay only after the Worker stopped'), foreign.map((n) => `${n.page} ${n.kind} ${n.url}`), []);
    const csp = [];
    for (const [label, page] of [['A', A], ['B', B], ['C', C]]) csp.push(...(await page.evaluate(() => window.__csp || []).catch(() => ['(could not read)'])).map((y) => `${label}: ${y}`));
    m.ignoredConsole = ignored.slice(0, 6);
    m.problems = problems.slice(0, 15);
    if (csp.length) m.csp = csp.slice(0, 10);
    r.equal(P('console errors, page errors, failed requests, HTTP >= 400'), problems.length, 0);
    r.equal(P('CSP violations'), csp.length + problems.filter((p) => / csp: /.test(p)).length, 0);
  } finally {
    workerDown = false;
    for (const c of contexts) await c.close().catch(() => {});
  }
}

// ---------- Node part ----------

async function nodePart(r, x) {
  const base = x.dev.url;
  const relayUrl = `${base.replace(/^http/, 'ws')}${RELAY_PATH}`;
  const L = cloudLimits({ genesis: x.gid, bits: BITS, openRooms: [x.openId] });
  const m = {};
  r.metric('node', m);

  // ---- HTTP: static headers, _headers not served, the Worker's own answers, NIP-11, no test controls ----
  const want = x.siteHeaders;
  const mism = [];
  for (const p of ['/', '/index.html', '/site-config.js', '/relay-link.js', '/sim/relay-proto.js', x.vendorFile].filter(Boolean)) {
    const res = await fetch(base + p);
    await res.arrayBuffer();
    if (res.status !== 200) { mism.push(`${p}: HTTP ${res.status}`); continue; }
    for (const [k, v] of Object.entries(want)) if (res.headers.get(k) !== v) mism.push(`${p}: ${k} = ${res.headers.get(k)}`);
  }
  r.equal('static files from the Worker carry the headers of _headers (/* rule: CSP, nosniff, referrer, permissions)', mism, []);
  const servedCsp = (await fetch(base + '/')).headers.get('content-security-policy');
  r.ok('served connect-src = \'self\' + the reserve relay + the helper: the same-origin relay needs no host, no blanket ws:/wss:', sameSet(connectSrc(servedCsp), ["'self'", originOf(x.reserve.url), ...HELPER]), connectSrc(servedCsp));
  const hdrFile = await fetch(base + '/_headers');
  const hdrBody = await hdrFile.text();
  r.ok('_headers itself is not served', hdrFile.status === 404 && !hdrBody.includes('Content-Security-Policy:'), hdrFile.status);
  const plain = await fetch(base + RELAY_PATH);
  await plain.text();
  r.ok(`GET ${RELAY_PATH} without Upgrade: 426, with the Worker's strict headers`, plain.status === 426 && Object.entries(WORKER_HEADERS).every(([k, v]) => plain.headers.get(k) === v), { status: plain.status, csp: plain.headers.get('content-security-policy') });
  const info = await fetch(base + RELAY_PATH, { headers: { Accept: 'application/nostr+json' } }).then((y) => y.json()).catch((e) => ({ error: e.message }));
  m.nip11 = info.limitation;
  r.ok('NIP-11: the World relay\'s configured message size and subscriptions', info.limitation?.max_message_length === L.maxMessageBytes && info.limitation?.max_subscriptions === L.maxSubscriptions, info.limitation);
  const testCtl = await fetch(base + '/__test/world/world/state');
  await testCtl.text();
  r.equal('the published configuration has no test controls (/__test/... 404)', testCtl.status, 404);

  // ---- the WebSocket endpoint: Origins, non-protocol messages ----
  const foreign = await sock(relayUrl, { origin: 'https://evil.example', address: '192.0.2.1' });
  r.equal('upgrade from another site\'s Origin: HTTP 403', foreign.status, 403);
  closeSock(foreign);
  const same = await sock(relayUrl, { origin: base, address: '192.0.2.2' });
  const noOrigin = await sock(relayUrl, { address: '192.0.2.3' });
  r.ok('upgrade from the site\'s own Origin and from a program without Origin: open', same.open && noOrigin.open, { same: same.status || same.error, none: noOrigin.status || noOrigin.error });
  closeSock(noOrigin);
  if (same.open) {
    const k1 = await newTransportKey();
    const other = await signEvent({ created_at: Math.floor(Date.now() / 1000), tags: [[RELAY_PROTO.TAG, hex(32)]], content: 'x', kind: 1 }, k1);
    same.ws.send('hello');
    same.ws.send(JSON.stringify(['AUTH', 'x']));
    same.ws.send(JSON.stringify(['EVENT', { ...other, content: 'y'.repeat(L.maxMessageBytes) }]));
    const otherKind = RELAY_PROTO.KIND === 20001 ? 20002 : 20001;
    const ephOther = await signEvent({ created_at: Math.floor(Date.now() / 1000), tags: [[RELAY_PROTO.TAG, hex(32)]], content: 'x', kind: otherKind }, k1);
    sendEvents(same, [other, ephOther]);
    const [o, o2] = await oks(same, [other.id, ephOther.id]);
    const notices = same.got.filter((y) => y[0] === 'NOTICE').map((y) => y[1]);
    m.notices = notices;
    r.ok('not JSON, an unknown message type, a frame over maxMessageBytes: each answered by a NOTICE "invalid: ..."',
      notices.some((n) => /^invalid: not JSON/.test(n)) && notices.some((n) => /^invalid: unknown message type AUTH/.test(n)) && notices.some((n) => new RegExp(`^invalid: message larger than ${L.maxMessageBytes} bytes`).test(n)), notices);
    r.ok('a stored (non-ephemeral) kind: refused "blocked: only ephemeral events ..."', o && o[0] === false && /^blocked: only ephemeral/.test(o[1]), o);
    r.ok('another ephemeral kind than the game\'s: refused "blocked: kind not relayed here"', o2 && o2[0] === false && /^blocked: kind not relayed here/.test(o2[1]), o2);
  }
  closeSock(same);

  // ---- the open room: a subscriber (it must get only what the relay accepted) ----
  const sub = await sock(relayUrl, { address: '192.0.2.50' });
  sub.ws.send(JSON.stringify(['REQ', 'watch', { kinds: [RELAY_PROTO.KIND], ['#' + RELAY_PROTO.TAG]: [x.openId], limit: 0 }]));
  r.ok('a subscriber of the open room gets EOSE', await until(() => sub.got.some((y) => y[0] === 'EOSE'), ANSWER_MS), sub.got.slice(0, 3));

  const nowS = () => Math.floor(Date.now() / 1000);
  // junk: no stamp in the named open room, or a made-up stamp with fewer bits than the site's
  async function junk(kind) {
    const key = await newTransportKey();
    const tags = [[RELAY_PROTO.TAG, x.openId]];
    if (kind === 'madeUp') {
      let s;
      do s = { lc: hex(32), window: workWindow(nowS()), nonce: hex(8) }; while (workBits(x.gid, x.openId, key.pub, s.lc, s.window, s.nonce) >= BITS);
      tags.push(stampTag(s));
    }
    return signEvent({ created_at: nowS(), tags, content: `junk ${hex(8)}` }, key);
  }
  // a stamped event: work of at least `bits` (low: a real search whose result has fewer than the site's)
  async function stamped(key = null, { low = false } = {}) {
    key ||= await newTransportKey();
    const lc = landCommit(x.gid, x.openId, hex(32));
    const window = workWindow(nowS());
    let s;
    do s = await solveWork({ genesis: x.gid, roomId: x.openId, tp: key.pub, lc, window, bits: low ? BITS - 5 : BITS, sliceMs: 1e9 });
    while (low && s.bits >= BITS);
    return { key, ev: await signEvent({ created_at: nowS(), tags: [[RELAY_PROTO.TAG, x.openId], stampTag({ lc, window, nonce: s.nonce })], content: `stamped ${hex(8)}` }, key) };
  }
  const reasons = (list) => list.map((y) => (y ? (y[0] ? 'accepted' : y[1].split(':')[0] === 'pow' ? 'pow' : y[1]) : 'no answer'));
  const count = (list, what) => list.filter((y) => y === what).length;
  const OPEN_LIMITED = 'rate-limited: too many open-room events from this address';

  // ---- junk without work and the per-address open-room budget (IPv4) ----
  const j1 = await sock(relayUrl, { address: '203.0.113.10' });
  const jEvents = [];
  for (let i = 0; i < L.openBurst + 2; i++) jEvents.push(await junk(i % 2 ? 'madeUp' : 'none'));
  const t0 = Date.now();
  sendEvents(j1, jEvents);
  const jr = reasons(await oks(j1, jEvents.map((e) => e.id)));
  m.ipv4 = { answers: jr, ms: Date.now() - t0 };
  r.ok('junk without work (no stamp in the named open room, made-up stamps) is refused by the relay itself: none accepted, the checked ones answered "pow: ..."', count(jr, 'accepted') === 0 && count(jr, 'pow') > 0, jr);
  r.equal(`one IPv4 address, ${L.openBurst + 2} open-room events at once: ${L.openBurst} checked, then "${OPEN_LIMITED}"`, { pow: count(jr, 'pow'), limited: count(jr, OPEN_LIMITED), other: jr.length - count(jr, 'pow') - count(jr, OPEN_LIMITED) }, { pow: L.openBurst, limited: 2, other: 0 });
  const low = await stamped(null, { low: true });
  const lowSock = await sock(relayUrl, { address: '203.0.113.11' });
  sendEvents(lowSock, [low.ev]);
  const [lowAns] = await oks(lowSock, [low.ev.id]);
  r.ok(`a real stamp with fewer bits than the site's ${BITS}: refused "pow: N bits of work, ${BITS} needed" (the relay reads the difficulty from site-config.js)`, lowAns && lowAns[0] === false && new RegExp(`^pow: \\d+ bits of work, ${BITS} needed`).test(lowAns[1]), lowAns);
  closeSock(lowSock);
  // a closed room needs no work and is not charged to the open-room budget (that address has none left)
  const closedEv = await signEvent({ created_at: nowS(), tags: [[RELAY_PROTO.TAG, hex(32)]], content: 'closed room' }, await newTransportKey());
  sendEvents(j1, [closedEv]);
  const [closedAns] = await oks(j1, [closedEv.id]);
  r.ok('control: the same address\'s event in a closed room (no stamp) is accepted', closedAns && closedAns[0] === true, closedAns);
  const mapped = await sock(relayUrl, { address: '::ffff:203.0.113.10' });
  const mEv = await junk('none');
  sendEvents(mapped, [mEv]);
  const mr = reasons(await oks(mapped, [mEv.id]));
  r.equal('the IPv4-mapped IPv6 form of that address shares its budget', mr, [OPEN_LIMITED]);
  closeSock(mapped);
  closeSock(j1);

  // ---- IPv6: grouped by /64 ----
  const v6a = await sock(relayUrl, { address: '2001:db8:aa:1::1' });
  const v6Events = [];
  for (let i = 0; i < L.openBurst; i++) v6Events.push(await junk('none'));
  sendEvents(v6a, v6Events);
  const v6ar = reasons(await oks(v6a, v6Events.map((e) => e.id)));
  const v6b = await sock(relayUrl, { address: '2001:db8:aa:1:ffff:ffff:ffff:2' });
  const v6c = await sock(relayUrl, { address: '2001:db8:aa:2::1' });
  const eb = await junk('none'), ec = await junk('none');
  sendEvents(v6b, [eb]);
  sendEvents(v6c, [ec]);
  const [rb] = reasons(await oks(v6b, [eb.id]));
  const [rc] = reasons(await oks(v6c, [ec.id]));
  m.ipv6 = { first: v6ar, sameSlash64: rb, otherSlash64: rc };
  r.equal(`IPv6: ${L.openBurst} events from one host checked; another host of the same /64 gets "${OPEN_LIMITED}"; a host of another /64 is checked`,
    { first: count(v6ar, 'pow'), sameSlash64: rb, otherSlash64: rc }, { first: L.openBurst, sameSlash64: OPEN_LIMITED, otherSlash64: 'pow' });
  for (const s of [v6a, v6b, v6c]) closeSock(s);

  // ---- the World-wide ceiling on new keys in open rooms ----
  const n = L.worldNewKeys.burst + NEW_KEYS_EXTRA;
  const perAddr = Math.min(L.openBurst - 1, 5);
  const addrs = Array.from({ length: Math.ceil(n / perAddr) }, (_, i) => `198.51.100.${i + 1}`);
  const items = [];
  for (let i = 0; i < n; i++) items.push(await stamped());
  const socks = await Promise.all(addrs.map((a) => sock(relayUrl, { address: a })));
  const tSend = Date.now();
  items.forEach((it, i) => sendEvents(socks[Math.floor(i / perAddr)], [it.ev]));
  const ans = (await Promise.all(socks.map((s, k) => oks(s, items.slice(k * perAddr, (k + 1) * perAddr).map((it) => it.ev.id))))).flat();
  const elapsedS = (Date.now() - tSend) / 1000;
  const nr = reasons(ans);
  const accepted = count(nr, 'accepted');
  const CEILING = 'rate-limited: too many new keys in open rooms of this World';
  m.newKeys = { sent: n, accepted, limited: count(nr, CEILING), other: nr.filter((y) => y !== 'accepted' && y !== CEILING), elapsedS };
  r.ok(`${n} valid stamped events with new keys from ${addrs.length} addresses: ${L.worldNewKeys.burst} (worldNewKeys burst) accepted, up to the refill of ${L.worldNewKeys.perSecond}/s more, the rest "${CEILING}"`,
    accepted >= L.worldNewKeys.burst && accepted <= L.worldNewKeys.burst + 1 + Math.floor(elapsedS * L.worldNewKeys.perSecond) && count(nr, CEILING) === n - accepted && count(nr, CEILING) > 0, m.newKeys);
  // a key already seen in the open rooms is not new: it passes while the ceiling is spent
  const seenIdx = nr.indexOf('accepted');
  if (seenIdx >= 0) {
    const again = await stamped(items[seenIdx].key);
    const s = socks[Math.floor(seenIdx / perAddr)];
    sendEvents(s, [again.ev]);
    const [ar] = reasons(await oks(s, [again.ev.id]));
    r.equal('a key already seen sends again while the ceiling is spent: accepted', ar, 'accepted');
    if (ar === 'accepted') items.push({ ev: again.ev, accepted: true });
  }
  for (const s of socks) closeSock(s);
  await sleep(300);
  const delivered = new Set(sub.got.filter((y) => y[0] === 'EVENT' && y[1] === 'watch').map((y) => y[2].id));
  const acceptedIds = new Set([...items.filter((it, i) => nr[i] === 'accepted' || it.accepted).map((it) => it.ev.id)]);
  r.ok('the subscriber got exactly the accepted stamped events: no junk, nothing refused', delivered.size === acceptedIds.size && [...acceptedIds].every((id) => delivered.has(id)), { delivered: delivered.size, accepted: acceptedIds.size });
  closeSock(sub);

  // ---- connections per address ----
  const many = [];
  for (let i = 0; i <= CLOUD.maxConnectionsPerSource; i++) many.push(await sock(relayUrl, { address: '198.51.100.200' }));
  m.perAddress = { open: many.filter((s) => s.open).length, refused: many.filter((s) => !s.open).map((s) => s.status || s.error) };
  r.equal(`${CLOUD.maxConnectionsPerSource + 1} sockets from one address: ${CLOUD.maxConnectionsPerSource} (maxConnectionsPerSource) open, the next refused HTTP 429`, m.perAddress, { open: CLOUD.maxConnectionsPerSource, refused: [429] });
  for (const s of many) closeSock(s);
  await sleep(200);
}

export async function run(ctx) {
  const r = new Report();
  const outDir = ctx?.outDir || path.join(os.tmpdir(), 'erafaber-verify');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-cloud-'));
  const x = { outDir, dev: null, reserve: null };
  try {
    // ---- the reserve relay, the builds ----
    x.reserve = { srv: await startDevRelay({ port: 0 }) };
    x.reserve.url = x.reserve.srv.url;
    x.reserveRooms = roomCounter(x.reserve.srv.core);
    // the default build: the same-origin relay first, then the public reserve
    const dirD = path.join(tmp, 'site-default');
    const bD = build(dirD);
    r.ok('build-site with the default configuration', bD.status === 0, bD.stderr.slice(0, 300));
    if (bD.status === 0) {
      const { SITE: sd } = await import(pathToFileURL(path.join(dirD, 'site-config.js')).href);
      r.equal('default build: SITE.relays = the same-origin relay first, then DEFAULT_RELAYS.reserve', sd.relays, { own: [RELAY_PATH], reserve: [...DEFAULT_RELAYS.reserve] });
      const cD = connectSrc((/Content-Security-Policy:\s*(.*)/.exec(fs.readFileSync(path.join(dirD, '_headers'), 'utf8')) || [])[1]);
      r.ok('default build: connect-src = \'self\' + the reserve hosts + the helper (no host for /relay)', sameSet(cD, ["'self'", ...DEFAULT_RELAYS.reserve.map(originOf), ...HELPER]), cD);
    }
    // the scenario's site: a copy of the sources whose site-config.js names an open room
    const copy = path.join(tmp, 'src');
    for (const d of ['client', 'net', 'sim', 'scripts']) fs.cpSync(path.join(ROOT, d), path.join(copy, d), { recursive: true, filter: (s) => !s.includes(`${path.sep}verify${path.sep}`) });
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(copy, 'node_modules'), 'dir');
    const cfgFile = path.join(copy, 'client/site-config.js');
    const cfgSrc = fs.readFileSync(cfgFile, 'utf8');
    fs.writeFileSync(cfgFile, cfgSrc.replace(/relayOpenRooms:\s*\[[^\]]*\]/, `relayOpenRooms: [${JSON.stringify(OPEN_ROOM)}]`));
    const siteDir = path.join(tmp, 'site');
    const bS = build(siteDir, ['--dev-founding', '--reserve-relay', x.reserve.url, '--work-bits', String(BITS)], copy);
    r.ok('build-site of the scenario\'s site (an open room named, the local reserve, difficulty ' + BITS + ')', bS.status === 0, bS.stderr.slice(0, 300));
    if (bS.status !== 0) return r.result();
    const { SITE } = await import(pathToFileURL(path.join(siteDir, 'site-config.js')).href);
    r.equal('the site\'s configuration: own relay first, the reserve, the open room, the difficulty', { relays: SITE.relays, openRooms: SITE.relayOpenRooms, work: SITE.relayWork },
      { relays: { own: [RELAY_PATH], reserve: [x.reserve.url] }, openRooms: [OPEN_ROOM], work: { bits: BITS } });
    x.gid = await genesisId({ ...SITE.genesis, name: 'world' });
    x.openId = (await roomFromName(OPEN_ROOM.split('{genesis}').join(x.gid))).id;
    x.scenarioRooms = [x.openId];   // + each engine's message room (playCloud)
    const rules = parseHeaders(fs.readFileSync(path.join(siteDir, '_headers'), 'utf8'));
    x.siteHeaders = rules.find((y) => y.pattern === '/*')?.headers || {};
    r.ok('_headers has a /* rule with a Content-Security-Policy', !!x.siteHeaders['content-security-policy'], Object.keys(x.siteHeaders));
    const vendor = fs.existsSync(path.join(siteDir, 'vendor')) ? fs.readdirSync(path.join(siteDir, 'vendor'), { recursive: true }).map(String).find((f) => f.endsWith('.js')) : null;
    x.vendorFile = vendor ? `/vendor/${vendor.split(path.sep).join('/')}` : null;

    // ---- the Worker, local mode ----
    let port = 0;
    x.startWorker = async () => { x.dev = await startCloudDev({ old: true, port, build: false, siteDir, readyMs: START_MS }); port = x.dev.port; };
    x.stopWorker = async () => { const d = x.dev; x.dev = { ...d, url: d.url }; await d.close(); x.dev.stopped = true; };
    const t = Date.now();
    try { await x.startWorker(); } catch (e) {
      r.ok('the local Worker starts (cloud/dev.mjs: wrangler dev --local on the published cloud/wrangler.jsonc)', false, String(e.message || e).slice(0, 1500));
      return r.result();
    }
    r.ok('the local Worker starts (cloud/dev.mjs: wrangler dev --local on the published cloud/wrangler.jsonc)', true);
    r.metric('worker', { url: x.dev.url, startMs: Date.now() - t, reserve: x.reserve.url, genesis: x.gid.slice(0, 16), openRoom: x.openId.slice(0, 16) });

    await nodePart(r, x);

    if (ctx && ctx.browser === false) { r.metric('browser', 'skipped (--no-browser)'); return r.result(); }
    let pw;
    try { pw = await import('playwright-core'); } catch (e) { r.ok('playwright-core is installed (npm install)', false, e.message); return r.result(); }
    const engines = [];
    r.metric('engines', engines);
    let chromium = null;
    try { chromium = await launch(pw.chromium); } catch (e) { r.ok('a cached Chromium starts', false, e.message); }
    if (chromium) {
      engines.push(`chromium ${chromium.browser.version()}`);
      const t1 = Date.now();
      try { await playCloud(r, 'chromium', chromium.browser, x); } catch (e) { r.ok('chromium: ran to the end', false, e?.stack?.split('\n').slice(0, 4).join(' | ')); } finally { await chromium.browser.close(); }
      r.metric('chromiumSeconds', +((Date.now() - t1) / 1000).toFixed(1));
    }
    if (x.dev?.stopped) { try { await x.startWorker(); } catch (e) { r.ok('the local Worker restarts for the next engine', false, e.message); return r.result(); } }
    let firefox = null;
    try { firefox = await pw.firefox.launch({ headless: true }); } catch (e) { r.metric('firefox', `skipped: ${String(e.message).split('\n')[0]}`); }
    if (firefox) {
      engines.push(`firefox ${firefox.version()}`);
      const t1 = Date.now();
      try { await playCloud(r, 'firefox', firefox, x); } catch (e) { r.ok('firefox: ran to the end', false, e?.stack?.split('\n').slice(0, 4).join(' | ')); } finally { await firefox.close(); }
      r.metric('firefoxSeconds', +((Date.now() - t1) / 1000).toFixed(1));
    }
  } finally {
    if (x.dev && !x.dev.stopped) await x.dev.close().catch(() => {});
    if (x.reserve?.srv) await x.reserve.srv.close().catch(() => {});
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return r.result();
}
