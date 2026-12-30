// (11) The relay link (stage 2 "relay-link"): tabs exchange land-signed messages through relays,
// never directly, and WebRTC cannot be used.
//
// Starts three local relays (scripts/dev-relay.mjs): two as the site's OWN relays and one as its
// RESERVE. Builds the static site into temporary folders with scripts/build-site.mjs --own-relay /
// --reserve-relay (site A: own = the two, reserve = the third; site R: reserve only = the third; and
// a build with the default configuration), serves them with scripts/serve-site.mjs, and checks each
// build's CSP connect-src. Then a build check: a copy of the sources with the peer connection's name
// planted in a client module, and one with it planted in index.html, make the build fail.
//
// In Chromium (required) and Firefox (when cached), three browser contexts on site A (separate
// storage, so three land keys): pages A and B start a world in the tab (A's land key is its game
// land's), page C is a stranger. In each page the scenario opens a RelayLink of the site's modules
// (import('/relay-link.js'): the same module instance as the page's own, so `window.__game.relay`,
// the read-only hook, reports it) with the relays of the page's site-config.js and the page's land
// key (client/identity.js). A and B accept {A, B}; C accepts {A, B, C}. Then:
//   RTCPeerConnection and every RTC* global are gone in each page and in the host worker
//   (worker.evaluate and the worker's stats hook); A and B exchange messages in a room (exact
//   content, order, sender land key, each once though both relays carry it); B's second room is not
//   heard by A; C, not in the accepted set, is not heard (and the relays do not even deliver its
//   events to A); C hears A (control); one own relay killed: delivery goes on and the page reports it
//   down; restarted: the page reconnects; a 1.4 MB payload crosses in pieces and arrives intact; both
//   own relays killed: the page reports it is on the reserve and messages cross through it; on site R
//   (reserve only) the page reports the reserve at once and a WebSocket to an unlisted host is
//   blocked by the CSP. Every frame the page sent is a NIP-01 event of the ephemeral kind, tagged
//   with the room id only, signed by the transport key, its content sealed (no land key, no room
//   name). First contact under flood: in an OPEN room, the stranger page C (the newcomer) computes
//   the proof of work at the site's difficulty (sim/relay-work.js, in a worker) while anonymous
//   sockets flood the room through both own relays with junk (fresh transport keys, no work or
//   made-up work); the page's longest main-thread gap stays under a bound, and C's claim reaches a
//   keeper link in page A while the flood runs; the keeper dropped the junk at the work check
//   without unsealing it, and the relays limited the junk's address.
//   The network log of every page holds only the site and the relays. Zero console errors
//   (except the browser's own WebSocket failures to a relay the scenario killed), page errors,
//   failed requests, HTTP >= 400 and CSP violations.
// The public-relay measurement (scripts/measure-relays.mjs) is not part of this gate.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Report, sleep } from '../lib/check.mjs';
import { launch } from './browser.mjs';
import { WebSocket as WsClient } from 'ws';
import { startDevRelay } from '../../dev-relay.mjs';
import { DEFAULT_RELAYS } from '../../../client/old-relays.js';
import { newTransportKey, signEvent, roomFromName } from '../../../client/relay-crypto.js';
import { enterAndFound, enterWorld } from '../lib/world-page.mjs';
import { RELAY_PROTO } from '../../../sim/relay-proto.js';
import { WORK, workWindow } from '../../../sim/relay-work.js';

export const name = 'relay';
export const description = 'Relay link: 3 dev relays + static site; two tabs exchange land-signed messages via relays only, stranger unheard, relay down/up, 1.4 MB split, reserve, newcomer claim with proof of work under flood, no WebRTC, CSP; Chromium + Firefox';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const VIEWPORT = { width: 1100, height: 700 };
const PC_NAME = ['RTC', 'Peer', 'Connection'].join('');   // spelled out at run time only
// thresholds
const SUB_MS = 8000;          // every page connected and subscribed on every own relay within this
const DELIVER_MS = 5000;      // a burst of messages delivered within this after the last send
const LATENCY_WORST_MS = 2000;   // worst send → receive time of a single message (two relays up)
const QUIET_MS = 1500;        // extra wait before saying a message was NOT delivered
const DOWN_REPORT_MS = 4000;  // the page reports a killed relay as not connected within this
const RECONNECT_MS = 15000;   // the page is connected and subscribed again within this of the restart
const BIG_BYTES = 1400000;    // a newcomer's snapshot
const BIG_MS = 20000;         // the big payload arrives within this
const RESERVE_MS = 12000;     // both own relays down: the page is on the reserve within this (RELAY_TIMING.reserveAfterMs 5 s)
const N_MSGS = 10;
const WORK_GAP_MS = 100;      // the newcomer page's longest main-thread gap while it computes the proof of work
const WORK_MS = 30000;        // the search at the site's difficulty ends within this (average about 1 s: it is random)
const WORK_AVG_MS = 5000;     // the search's AVERAGE time at the site's difficulty, from the measured speed (catches a slow search, not a slow machine)
const CLAIM_MS = 5000;        // the newcomer's claim reaches the keeper within this of being sent, under the flood
const FLOOD_PER_RELAY = 50;   // junk events a second into the open room, through each own relay

const visible = (page, id) => page.getByTestId(id).filter({ visible: true });
const inGame = (page, timeout = 20000) => page.waitForFunction(() => window.__game?.me?.id != null && !!window.__game?.land
  && !document.getElementById('hud')?.classList.contains('hidden'), null, { timeout }).then(() => true, () => false);

/** scripts/build-site.mjs into `out` with extra arguments; → {status, stderr, stdout}. */
function build(out, args = [], root = ROOT) {
  const env = { ...process.env };
  delete env.ERAFABER_OWN_RELAYS;
  delete env.ERAFABER_RESERVE_RELAYS;
  delete env.ERAFABER_WORK_BITS;
  const res = spawnSync(process.execPath, [path.join(root, 'scripts/build-site.mjs'), '--old', '--out', out, ...args], { cwd: root, env, encoding: 'utf8' });
  return { status: res.status, stderr: res.stderr || '', stdout: res.stdout || '' };
}

function serve(dir) {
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

/** The connect-src tokens of a CSP header. */
const connectSrc = (csp) => ((/(?:^|;)\s*connect-src\s+([^;]*)/.exec(csp || '') || [])[1] || '').trim().split(/\s+/).filter(Boolean);
const sameSet = (a, b) => a.length === b.length && [...a].sort().join(' ') === [...b].sort().join(' ');
const HELPER = ['ws://127.0.0.1:*', 'ws://localhost:*'];   // the AI helper on this computer (client/ai-link.js)
const originOf = (u) => { const x = new URL(u); return `${x.protocol}//${x.host}`; };

/** A local relay that can be killed and restarted on the same port. */
async function relaySlot(label) {
  const slot = { label, srv: await startDevRelay({ port: 0 }), killed: false };
  slot.port = slot.srv.port;
  slot.url = slot.srv.url;
  slot.kill = async () => { if (slot.srv) { const s = slot.srv; slot.srv = null; slot.killed = true; await s.close(); } };
  slot.start = async () => { if (!slot.srv) { slot.srv = await startDevRelay({ port: slot.port }); slot.rooms.wrap(slot.srv.core); } };
  slot.rooms = roomCounter();
  slot.rooms.wrap(slot.srv.core);
  return slot;
}

/**
 * Accepted events of the relay cores a slot ran, per room (the event's room tag): the pages' World
 * nodes use the same relays (one-world), so what the scenario's own links did is counted by their rooms.
 */
function roomCounter() {
  const counts = new Map();
  return {
    counts,
    of: (ids) => ids.reduce((s, id) => s + (counts.get(id) || 0), 0),
    wrap(core) {
      const room = new Map();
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
    },
  };
}

/**
 * Junk into an open room from Node: anonymous sockets bound to 127.0.0.2 (another address for the
 * relays' per-address budget), fresh transport keys, correctly signed events with the room tag and
 * junk content; two in three without a stamp, one in three with a made-up one (no work).
 * → {start(), stop(), sent}
 */
async function junkFlood(urls, roomId, perRelay) {
  const keys = await Promise.all(Array.from({ length: 50 }, () => newTransportKey()));
  const now = Math.floor(Date.now() / 1000);
  const n = perRelay * 12;   // enough for 12 s
  const pools = [];
  for (let r = 0; r < urls.length; r++) {
    const pool = [];
    for (let i = 0; i < n; i++) {
      const tags = [[RELAY_PROTO.TAG, roomId]];
      if (i % 3 === 2) tags.push([WORK.TAG, crypto.randomBytes(32).toString('hex'), String(workWindow(now)), crypto.randomBytes(8).toString('hex')]);
      pool.push(JSON.stringify(['EVENT', await signEvent({ created_at: now, tags, content: `junk ${r} ${i} ${'J'.repeat(200)}` }, keys[i % keys.length])]));
    }
    pools.push(pool);
  }
  // two sockets per relay (each under the relay's 60 events a second per connection)
  const socks = await Promise.all(urls.flatMap((u) => [0, 1].map(() => new Promise((res, rej) => {
    const ws = new WsClient(u, { localAddress: '127.0.0.2' });
    ws.on('message', () => {});
    ws.once('open', () => res({ ws, url: u }));
    ws.once('error', rej);
  }))));
  const f = { sent: 0, timer: null, socks };
  const next = urls.map(() => 0);
  f.start = () => {
    f.timer = setInterval(() => {
      for (let r = 0; r < urls.length; r++) {
        for (let j = 0; j < perRelay / 10 && next[r] < pools[r].length; j++, next[r]++, f.sent++) socks[r * 2 + (next[r] % 2)].ws.send(pools[r][next[r]]);
      }
    }, 100);
  };
  f.stop = () => { clearInterval(f.timer); for (const s of socks) s.ws.terminate(); };
  return f;
}

// ---------- in the page ----------

/** Loads the link modules and the land key; makes a transport key. → {land, transport, relays, accountPub} */
const pagePrepare = (page, genesis) => page.evaluate(async (g) => {
  const rl = { ...(await import('/relay-link.js')), ...(await import('/old-relays.js')) };
  const rc = await import('/relay-crypto.js');
  const id = await import('/identity.js');
  const { SITE } = await import('/site-config.js');
  const pub = await id.publicKeyHex();
  const transport = await rc.newTransportKey();
  const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  window.__v = { rl, rc, id, SITE, pub, transport, genesis: g, msgs: [], incomplete: [], drops: [], hex, sent: {} };
  return { land: pub, transport: transport.pub, relays: rl.siteRelays(SITE), accountPub: window.__game?.account?.pub ?? null };
}, genesis);

/** Opens the link with the site's relays, accepting `accept`, and joins `rooms`. */
const pageOpen = (page, accept, rooms) => page.evaluate(async ({ accept, rooms }) => {
  const v = window.__v;
  const provider = v.rl.relayProvider(v.rl.siteRelays(v.SITE));
  v.link = new v.rl.RelayLink({
    provider, genesis: v.genesis, land: { pub: v.pub, sign: v.id.sign }, transport: v.transport, accept,
    onMessage: (m) => {
      const rec = { room: m.room, land: m.land, transport: m.transport, seq: m.seq, parts: m.parts, relay: m.relay, len: m.data.length, at: Date.now() };
      if (m.data.length <= 4096) { rec.data = m.data; v.msgs.push(rec); return; }
      v.msgs.push(rec);
      crypto.subtle.digest('SHA-256', new TextEncoder().encode(m.data)).then((h) => { rec.hash = v.hex(h); });
    },
    onIncomplete: (x) => v.incomplete.push(x),
    onDrop: (d) => v.drops.push(d),
  });
  for (const r of rooms) await v.link.join(r);
  return true;
}, { accept, rooms });

/** Sends messages `${tag}-${i}` (each with its send time) to a room. */
const pageSend = (page, room, tag, n) => page.evaluate(async ({ room, tag, n }) => {
  const v = window.__v;
  for (let i = 0; i < n; i++) await v.link.send(room, JSON.stringify({ tag, i, sentAt: Date.now() }));
  return true;
}, { room, tag, n });

/** Sends a big deterministic payload; → its SHA-256. */
const pageSendBig = (page, room, bytes) => page.evaluate(async ({ room, bytes }) => {
  const v = window.__v;
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let x = 12345;
  const a = new Array(bytes);
  for (let i = 0; i < bytes; i++) { x = (x * 1103515245 + 12345) >>> 0; a[i] = chars[x % 62]; }
  const text = a.join('');
  const h = v.hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  v.sent.big = { h, at: Date.now() };
  const res = await v.link.send(room, text);
  return { h, parts: res.parts };
}, { room, bytes });

const pageMsgs = (page, filter = {}) => page.evaluate((f) => window.__v.msgs
  .filter((m) => (!f.tag || (m.data && JSON.parse(m.data).tag === f.tag)))
  .map((m) => ({ ...m, body: m.data ? JSON.parse(m.data) : null })), filter);

/** window.__game.relay (the read-only hook). */
const hook = (page) => page.evaluate(() => {
  const s = window.__game ? window.__game.relay : window.__v?.rl?.relayStatus();
  return s ? JSON.parse(JSON.stringify(s)) : null;
});

/**
 * Waits until window.__game.relay (the read-only hook) satisfies the named condition. → true, or
 * false on timeout (an error other than the timeout is recorded in `errors`).
 */
const HOOK_WAIT_ERRORS = [];
const waitHook = (page, kind, arg, timeout) => page.waitForFunction(({ kind, arg }) => {
  const s = window.__game ? window.__game.relay : window.__v?.rl?.relayStatus();
  if (!s) return false;
  const own = s.relays.filter((x) => x.role === 'own');
  switch (kind) {
    case 'ownUp': return !s.usingReserve && own.length === 2 && own.every((x) => x.connected && x.subscribed);
    case 'down': return s.relays.some((x) => x.url === arg && !x.connected);
    case 'up': return s.relays.some((x) => x.url === arg && x.connected && x.subscribed);
    case 'reserve': return s.usingReserve === true && s.relays.some((x) => x.url === arg && x.role === 'reserve' && x.connected && x.subscribed);
    case 'echo': return s.relays.some((x) => x.echoSamples > 0);
    default: throw new Error(`unknown condition ${kind}`);
  }
}, { kind, arg }, { timeout, polling: 100 }).then(() => true, (e) => {
  if (!/Timeout/i.test(String(e?.message))) HOOK_WAIT_ERRORS.push(`${kind}: ${String(e?.message).split('\n')[0].slice(0, 200)}`);
  return false;
});

/** RTC globals of the page: names still defined, typeof the peer connection and aliases, the hook. */
const pageRtc = (page, pc) => page.evaluate((pc) => ({
  left: Object.getOwnPropertyNames(window).filter((n) => /^(?:webkit|moz)?RTC[A-Z]/.test(n) && window[n] !== undefined),
  types: [pc, `webkit${pc}`, `moz${pc}`].map((n) => typeof window[n]),
  hook: window.__game?.webrtc ? { removed: [...window.__game.webrtc.removed], gone: window.__game.webrtc.gone } : null,
}), pc);

// ---------- one engine ----------

async function playRelay(r, engine, browser, ctx) {
  const P = (s) => `${engine}: ${s}`;
  const m = {};
  r.metric(engine, m);
  const { siteA, siteR, slots, outDir } = ctx;
  const [own1, own2, res] = slots;
  const relayUrls = new Set(slots.map((s) => s.url.replace(/\/$/, '')));
  const genesis = crypto.createHash('sha256').update(`erafaber verify relay ${engine} ${Date.now()}`).digest('hex');
  const ROOM = `verify-room-${crypto.randomBytes(6).toString('hex')}`;
  const ROOM2 = `${ROOM}-second`;
  const shotDir = path.join(outDir, `relay-${engine}`);
  fs.mkdirSync(shotDir, { recursive: true });

  const problems = [];
  const ignored = [];
  const network = [];     // every request and WebSocket URL of every page
  const framesA = { sent: [], received: [] };
  const killedPorts = () => slots.filter((s) => s.killed).map((s) => s.port);
  const contexts = [];

  async function openPage(label, base, at = '/') {
    const context = await browser.newContext({ viewport: VIEWPORT });
    contexts.push(context);
    // a plain document makes the browser ask for /favicon.ico, which the site does not have
    if (at !== '/') await context.route('**/favicon.ico', (route) => route.fulfill({ status: 204, body: '' }));
    await context.addInitScript(() => {
      try { localStorage.setItem('erafaber.helpSeen', '1'); } catch {}
      window.__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    });
    context.on('request', (req) => network.push({ page: label, kind: 'http', url: req.url() }));
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('console', (msg) => {
      const t = msg.text();
      if (msg.type() === 'error') {
        // the browser's own report of a WebSocket to a relay this scenario killed
        const port = Number(/ws:\/\/127\.0\.0\.1:(\d+)/.exec(t)?.[1]);
        if (port && killedPorts().includes(port) && /websocket|connection|establish|interrupted/i.test(t)) { ignored.push(`${label}: ${t.slice(0, 160)}`); return; }
        problems.push(`${label} console: ${t}`);
      } else if (/content[- ]security[- ]policy/i.test(t)) problems.push(`${label} csp: ${t}`);
    });
    page.on('pageerror', (e) => problems.push(`${label} pageerror: ${e.message}`));
    page.on('requestfailed', (req) => problems.push(`${label} requestfailed: ${req.url()} ${req.failure()?.errorText || ''}`));
    page.on('response', (res2) => { if (res2.status() >= 400) problems.push(`${label} HTTP ${res2.status()}: ${res2.url()}`); });
    page.on('worker', (w) => w.on?.('console', (msg) => { if (msg.type() === 'error') problems.push(`${label} worker console: ${msg.text()}`); }));
    page.on('websocket', (ws) => {
      network.push({ page: label, kind: 'ws', url: ws.url() });
      if (label === 'A') {
        ws.on('framesent', (f) => framesA.sent.push({ url: ws.url(), text: String(f.payload) }));
        ws.on('framereceived', (f) => framesA.received.push({ url: ws.url(), text: String(f.payload) }));
      }
    });
    const tLoad = Date.now();
    await page.goto(base + at, { waitUntil: 'load', timeout: 45000 });
    (m.loadMs ||= {})[label] = Date.now() - tLoad;
    return page;
  }

  // the site has only the World (one-world): on site A (a dev site, --dev-founding) page A founds it and plays
  // its land; page B enters the same World (it watches until a new land opens: one per 10 minutes of world time)
  async function startWorld(page, label) {
    if (label === 'A') {
      const e = await enterAndFound(page, `Rl${label}${engine.slice(0, 2)}`);
      const ok = e.ok && await inGame(page);
      r.ok(P(`page ${label}: in game after start-local-world and world-found (it founds the World)`), ok, e);
      return ok;
    }
    const e = await enterWorld(page, `Rl${label}${engine.slice(0, 2)}`);
    r.ok(P(`page ${label}: in the World after start-local-world (live, the same block 1 as A)`), e.ok && await page.evaluate(() => window.__game.world.info.block1) === await pageA.evaluate(() => window.__game.world.info.block1), e);
    return e.ok;
  }
  let pageA = null;

  try {
    // ---- three contexts on site A ----
    const A = await openPage('A', siteA.base);
    pageA = A;
    const B = await openPage('B', siteA.base);
    // the stranger: a plain document of the same site (its modules, its CSP, its own storage), not a
    // third game page, so this scenario does not run three WebGL pages at once
    const C = await openPage('C', siteA.base, '/site-config.js');
    if (!(await startWorld(A, 'A')) || !(await startWorld(B, 'B'))) { await A.screenshot({ path: path.join(shotDir, 'join-failed.png') }).catch(() => {}); return; }

    // ---- no WebRTC: page and host worker ----
    // (C is a plain document, not the game page: the guard belongs to the page and its workers)
    for (const [label, page] of [['A', A], ['B', B]]) {
      const rtc = await pageRtc(page, PC_NAME);
      m[`rtc${label}`] = { left: rtc.left, removed: rtc.hook?.removed.length ?? null };
      r.equal(P(`page ${label}: no RTC* global left (peer connection and aliases undefined)`), { left: rtc.left, types: rtc.types }, { left: [], types: ['undefined', 'undefined', 'undefined'] });
      if (label === 'A') {
        r.ok(P('page A: __game.webrtc reports the peer connection removed and nothing left'), rtc.hook && rtc.hook.gone === true && rtc.hook.removed.includes(PC_NAME), rtc.hook);
      }
    }
    // not a gate: a same-origin frame has its own globals, which the guard does not reach (client/no-webrtc.js says so)
    m.iframeRtc = await A.evaluate((pc) => {
      const f = document.createElement('iframe');
      document.body.appendChild(f);
      const t = typeof f.contentWindow[pc];
      f.remove();
      return t;
    }, PC_NAME).catch((e) => String(e.message || e).slice(0, 120));
    const hostWorker = A.workers().find((w) => /world-host\.js/.test(w.url())) || null;
    r.ok(P('page A: the host worker runs (the World\'s node, world-host.js)'), !!hostWorker, A.workers().map((w) => w.url()));
    if (hostWorker) {
      const wr = await hostWorker.evaluate((pc) => ({
        left: Object.getOwnPropertyNames(self).filter((n) => /^(?:webkit|moz)?RTC[A-Z]/.test(n) && self[n] !== undefined),
        types: [pc, `webkit${pc}`, `moz${pc}`].map((n) => typeof self[n]),
      }), PC_NAME).catch((e) => ({ error: String(e.message || e).slice(0, 200) }));
      m.rtcWorker = wr;
      r.equal(P('host worker: no RTC* global left (peer connection and aliases undefined)'), wr, { left: [], types: ['undefined', 'undefined', 'undefined'] });
    }
    const ws = await A.evaluate(() => window.__game.local?.stats().then((s) => s?.webrtc ?? null));
    m.rtcWorkerHook = ws;
    r.ok(P('host worker stats hook: webrtc.gone'), ws && ws.gone === true, ws);

    // ---- keys and links ----
    // the relays outlive one engine; the pages' World nodes use them too (the keeper bridges onto the reserve:
    // one-world), so the reserve's count is of the scenario's rooms (roomCounter)
    const scenarioRooms = [(await roomFromName(ROOM)).id, (await roomFromName(ROOM2)).id];
    const accepted0 = slots.map((s, i) => (i === 2 ? s.rooms.of(scenarioRooms) : s.srv?.core.counts.accepted ?? 0));
    const kA = await pagePrepare(A, genesis);
    const kB = await pagePrepare(B, genesis);
    const kC = await pagePrepare(C, genesis);
    m.keys = { A: kA.land.slice(0, 12), B: kB.land.slice(0, 12), C: kC.land.slice(0, 12) };
    r.equal(P('page A: the link signs with the land key of the game (identity = __game.account.pub)'), kA.land, kA.accountPub);
    r.ok(P('three contexts, three different land keys and transport keys'), new Set([kA.land, kB.land, kC.land]).size === 3 && new Set([kA.transport, kB.transport, kC.transport]).size === 3);
    r.ok(P('transport keys differ from land keys'), ![kA, kB, kC].some((k) => k.transport === k.land));
    r.equal(P('the page reads its relays from site-config.js'), kA.relays, { own: [own1.url, own2.url], reserve: [res.url] });
    const entry = (k) => ({ land: k.land, transport: k.transport });
    const AB = [entry(kA), entry(kB)];
    r.equal(P('__game.relay is null before any link is open'), await hook(A), null);
    await pageOpen(A, AB, [ROOM]);
    await pageOpen(B, AB, [ROOM, ROOM2]);
    await pageOpen(C, [...AB, entry(kC)], [ROOM]);
    const t0 = Date.now();
    const subs = await Promise.all([A, B, C].map((p) => waitHook(p, 'ownUp', null, SUB_MS)));
    m.subscribeMs = Date.now() - t0;
    r.ok(P(`every page connected and subscribed on both own relays within ${SUB_MS / 1000} s (read from __game.relay)`), subs.every(Boolean), { subs, A: (await hook(A))?.relays });
    const hA = await hook(A);
    m.hookA = { provider: hA?.provider, usingReserve: hA?.usingReserve, relays: hA?.relays?.map((x) => ({ url: x.url, role: x.role, state: x.state })) };
    r.ok(P('__game.relay reports provider relay, land and transport keys, the room id, not the reserve'),
      hA && hA.provider === 'relay' && hA.land === kA.land && hA.transport === kA.transport && hA.rooms.length === 1 && /^[0-9a-f]{64}$/.test(hA.rooms[0]) && hA.usingReserve === false, m.hookA);
    r.equal(P('the reserve relay is not used while the own relays serve'), hA?.relays?.find((x) => x.url === res.url)?.state, 'off');

    // ---- A ↔ B in the room, B's second room, the stranger C ----
    const tSend = Date.now();
    await Promise.all([pageSend(A, ROOM, 'a1', N_MSGS), pageSend(B, ROOM, 'b1', N_MSGS), pageSend(C, ROOM, 'c1', 5), pageSend(B, ROOM2, 'b2', 3)]);
    const got = (page, tag, n) => page.waitForFunction(({ tag, n }) => window.__v.msgs.filter((x) => x.data && JSON.parse(x.data).tag === tag).length >= n, { tag, n }, { timeout: DELIVER_MS, polling: 50 }).then(() => true, () => false);
    const okB = await got(B, 'a1', N_MSGS);
    const okA = await got(A, 'b1', N_MSGS);
    const okC = await got(C, 'a1', N_MSGS);
    m.firstBurstMs = Date.now() - tSend;
    await sleep(QUIET_MS);
    const bGotA = await pageMsgs(B, { tag: 'a1' });
    const aGotB = await pageMsgs(A, { tag: 'b1' });
    r.ok(P(`B receives A's ${N_MSGS} messages within ${DELIVER_MS / 1000} s`), okB, bGotA.length);
    r.ok(P(`A receives B's ${N_MSGS} messages within ${DELIVER_MS / 1000} s`), okA, aGotB.length);
    r.equal(P('B: each of A\'s messages once, in order, intact'), bGotA.map((x) => x.body.i), [...Array(N_MSGS).keys()]);
    r.equal(P('A: each of B\'s messages once, in order, intact'), aGotB.map((x) => x.body.i), [...Array(N_MSGS).keys()]);
    r.ok(P('B: the sender is A\'s land and transport key, in the room by name'), bGotA.every((x) => x.land === kA.land && x.transport === kA.transport && x.room === ROOM), bGotA[0]);
    const lat = [...bGotA, ...aGotB].map((x) => x.at - x.body.sentAt).sort((a, b) => a - b);
    m.latencyMs = { median: lat[Math.floor(lat.length / 2)], worst: lat[lat.length - 1] };
    r.atMost(P('worst send → receive time of a message (ms)'), m.latencyMs.worst, LATENCY_WORST_MS);
    r.ok(P('messages came through the relays (not another path)'), [...bGotA, ...aGotB].every((x) => relayUrls.has(String(x.relay).replace(/\/$/, ''))), [...new Set([...bGotA, ...aGotB].map((x) => x.relay))]);
    const sB = await hook(B);
    m.dupB = sB?.counts?.duplicates;
    r.atLeast(P('B: copies from the second relay counted as duplicates (delivered once)'), sB?.counts?.duplicates ?? NaN, N_MSGS);
    const aAll = await pageMsgs(A);
    const bAll = await pageMsgs(B);
    r.equal(P('A hears nothing from the stranger C'), aAll.filter((x) => x.land === kC.land || x.body?.tag === 'c1').length, 0);
    r.equal(P('B hears nothing from the stranger C'), bAll.filter((x) => x.land === kC.land || x.body?.tag === 'c1').length, 0);
    r.ok(P(`C (accepting A) hears A's messages: the stranger was in the room (control)`), okC);
    const cEvents = framesA.received.filter((f) => f.text.includes(kC.transport)).length;
    r.equal(P('the relays did not even deliver C\'s events to A (authors filter)'), cEvents, 0);
    r.equal(P('A hears nothing of B\'s second room'), aAll.filter((x) => x.body?.tag === 'b2' || x.room === ROOM2).length, 0);
    r.equal(P('B\'s own messages are not delivered back to it'), bAll.filter((x) => x.body?.tag === 'b2' || x.body?.tag === 'b1').length, 0);
    const relCounts = slots.map((s, i) => (i === 2 ? s.rooms.of(scenarioRooms) : s.srv?.core.counts.accepted ?? NaN) - accepted0[i]);
    m.relayAccepted = relCounts;
    r.ok(P('both own relays accepted the events, the reserve none of the scenario\'s rooms'), relCounts[0] >= N_MSGS && relCounts[1] >= N_MSGS && relCounts[2] === 0, relCounts);
    const sA = await hook(A);
    const ownA = sA?.relays?.filter((x) => x.role === 'own') || [];
    m.relaysA = ownA.map((x) => ({ url: x.url, accepted: x.accepted, refused: x.refused, echoMedianMs: x.echoMedianMs, echoWorstMs: x.echoWorstMs }));
    r.ok(P('__game.relay reports per own relay: accepted >= sent, 0 refused, an echo latency'), ownA.length === 2 && ownA.every((x) => x.accepted >= N_MSGS && x.refused === 0 && Number.isFinite(x.echoMedianMs) && x.echoSamples > 0), m.relaysA);

    // ---- what A put on the wire ----
    // the frames of A's link: its events (signed by its transport key, or naming its room) and its REQs
    // (naming its room or its accepted keys); A's World node (one-world, in the page's worker) has its own
    // link, keys and rooms on the same relays, and its frames are seen here too
    const roomId = hA?.rooms?.[0];
    const allSent = framesA.sent.map((f) => { try { return JSON.parse(f.text); } catch { return null; } }).filter(Array.isArray);
    const ofLink = (e) => e?.pubkey === kA.transport || (e?.tags || []).some((t) => t[1] === roomId);
    const evFrames = allSent.filter((x) => x[0] === 'EVENT').map((x) => x[1]).filter(ofLink);
    const reqFrames = allSent.filter((x) => x[0] === 'REQ' && x.slice(2).some((f) => (f['#' + RELAY_PROTO.TAG] || []).includes(roomId) || (f.authors || []).some((k) => k === kA.transport || k === kB.transport)));
    m.framesWorld = { events: allSent.filter((x) => x[0] === 'EVENT').length - evFrames.length };
    const evProblems = evFrames.filter((e) => !(e && sameSet(Object.keys(e), ['id', 'pubkey', 'created_at', 'kind', 'tags', 'content', 'sig'])
      && e.kind === RELAY_PROTO.KIND && e.kind >= 20000 && e.kind < 30000 && e.pubkey === kA.transport
      && JSON.stringify(e.tags) === JSON.stringify([[RELAY_PROTO.TAG, roomId]])
      && !e.content.includes(kA.land) && !e.content.includes(ROOM)));
    m.framesA = { events: evFrames.length, reqs: reqFrames.length };
    r.atLeast(P('A sent its messages as EVENT frames (to both relays)'), evFrames.length, 2 * N_MSGS);
    r.equal(P('every EVENT: NIP-01 fields only, ephemeral kind, room tag only, signed by the transport key, content sealed (no land key or room name)'), evProblems.length, 0);
    const reqOk = reqFrames.length > 0 && reqFrames.every((q) => q.length === 3 && sameSet(q[2].authors || [], [kA.transport, kB.transport]) && q[2].limit === 0
      && JSON.stringify(q[2]['#' + RELAY_PROTO.TAG]) === JSON.stringify([roomId]) && JSON.stringify(q[2].kinds) === JSON.stringify([RELAY_PROTO.KIND]));
    r.ok(P('every REQ: authors = the accepted transport keys, the room tag, the kind, limit 0'), reqOk, reqFrames.slice(0, 2));

    // ---- one own relay killed: delivery goes on, the page reports it; restarted: reconnects ----
    await own1.kill();
    const down = await waitHook(A, 'down', own1.url, DOWN_REPORT_MS);
    r.ok(P(`page A reports the killed relay as not connected within ${DOWN_REPORT_MS / 1000} s`), down, (await hook(A))?.relays?.map((x) => [x.url, x.state]));
    await pageSend(A, ROOM, 'a2', N_MSGS);
    const okDown = await got(B, 'a2', N_MSGS);
    const bGotA2 = await pageMsgs(B, { tag: 'a2' });
    r.ok(P(`one relay of two down: B still receives A's ${N_MSGS} messages within ${DELIVER_MS / 1000} s`), okDown && bGotA2.length === N_MSGS, bGotA2.length);
    r.ok(P('those came through the relay still up'), bGotA2.every((x) => String(x.relay).startsWith(own2.url)), [...new Set(bGotA2.map((x) => x.relay))]);
    r.equal(P('the page stays off the reserve while one own relay serves'), (await hook(A))?.usingReserve, false);
    await sleep(1500);   // the relay stays down a moment (back-off grows)
    await own1.start();
    const tUp = Date.now();
    const up = await Promise.all([A, B].map((p) => waitHook(p, 'up', own1.url, RECONNECT_MS)));
    m.reconnectMs = Date.now() - tUp;
    r.ok(P(`after the restart A and B are connected and subscribed again within ${RECONNECT_MS / 1000} s`), up.every(Boolean), { ms: m.reconnectMs, A: (await hook(A))?.relays?.find((x) => x.url === own1.url) });
    const before1 = (await hook(A))?.relays?.find((x) => x.url === own1.url);
    await pageSend(A, ROOM, 'a3', 5);
    const okUp = await got(B, 'a3', 5);
    await sleep(500);
    const after1 = (await hook(A))?.relays?.find((x) => x.url === own1.url);
    m.restarted = { reconnects: after1?.reconnects, accepted: [before1?.accepted, after1?.accepted], core: own1.srv?.core.counts };
    r.ok(P('after the restart: B receives, and the restarted relay accepts A\'s events again and echoes them'), okUp && after1 && after1.accepted >= before1.accepted + 5 && after1.reconnects >= 1 && (own1.srv?.core.counts.delivered ?? 0) >= 5, m.restarted);

    // ---- a 1.4 MB payload crosses in pieces ----
    const tBig = Date.now();
    const big = await pageSendBig(A, ROOM, BIG_BYTES);
    const bigOk = await B.waitForFunction((h) => window.__v.msgs.some((x) => x.hash === h), big.h, { timeout: BIG_MS, polling: 100 }).then(() => true, () => false);
    m.bigMs = Date.now() - tBig;
    const bigRec = (await pageMsgs(B)).find((x) => x.len >= BIG_BYTES) || null;
    m.big = { parts: big.parts, received: bigRec && { parts: bigRec.parts, len: bigRec.len, hashOk: bigRec.hash === big.h }, ms: m.bigMs };
    r.equal(P(`the ${BIG_BYTES}-byte payload is sent in ceil(${BIG_BYTES}/${RELAY_PROTO.PIECE_BYTES}) pieces`), big.parts, Math.ceil(BIG_BYTES / RELAY_PROTO.PIECE_BYTES));
    r.ok(P(`B receives it intact (same SHA-256, same length, all pieces) within ${BIG_MS / 1000} s`), bigOk && bigRec && bigRec.len === BIG_BYTES && bigRec.parts === big.parts, m.big);
    r.equal(P('no incomplete payload reported'), await B.evaluate(() => window.__v.incomplete.length), 0);

    // ---- both own relays down: the reserve ----
    await own1.kill();
    await own2.kill();
    const tRes = Date.now();
    const resv = await Promise.all([A, B].map((p) => waitHook(p, 'reserve', res.url, RESERVE_MS)));
    m.reserveMs = Date.now() - tRes;
    r.ok(P(`both own relays down: __game.relay reports usingReserve and the reserve relay connected within ${RESERVE_MS / 1000} s`), resv.every(Boolean), { ms: m.reserveMs, A: (await hook(A))?.relays?.map((x) => [x.url, x.role, x.state]) });
    await pageSend(A, ROOM, 'a4', 3);
    const okRes = await got(B, 'a4', 3);
    const bGotA4 = await pageMsgs(B, { tag: 'a4' });
    r.ok(P('on the reserve: B receives A\'s messages through the reserve relay'), okRes && bGotA4.length === 3 && bGotA4.every((x) => String(x.relay).startsWith(res.url)), bGotA4.map((x) => x.relay));
    await A.screenshot({ path: path.join(shotDir, 'page-A.png') }).catch(() => {});
    await own1.start();
    await own2.start();

    // ---- drops at A and B ----
    const dA = (await hook(A))?.dropped || {};
    const dB = (await hook(B))?.dropped || {};
    m.dropped = { A: dA, B: dB };
    const nonzero = (d) => Object.entries(d).filter(([, v]) => v > 0);
    r.equal(P('nothing dropped by A or B in honest traffic (no forgery, replay, wrong room...)'), [...nonzero(dA), ...nonzero(dB)], []);

    // ---- first contact under flood: an open room, the proof of work, a newcomer's claim ----
    // A keeps (a second link of page A, accepting nobody yet); C is the newcomer (knows nobody).
    // Both own relays are up again; the links use them only.
    const HELLO = `${ROOM}-hello`;
    const helloId = (await roomFromName(HELLO)).id;
    const openLink = (page) => page.evaluate(async ({ own, name }) => {
      const v = window.__v;
      v.open = { msgs: [] };
      v.okLink = new v.rl.RelayLink({
        provider: v.rl.relayProvider({ own, reserve: [] }), genesis: v.genesis, land: { pub: v.pub, sign: v.id.sign },
        transport: await v.rc.newTransportKey(), accept: [], limits: v.rl.siteWork(v.SITE),
        onMessage: (m) => v.open.msgs.push({ land: m.land, transport: m.transport, stranger: m.stranger, data: m.data.slice(0, 200), at: Date.now() }),
      });
      await v.okLink.join(name, { open: true });
      return { transport: v.okLink.transport.pub, bits: v.okLink.stats().work.bits, siteWork: v.SITE.relayWork ?? null };
    }, { own: [own1.url, own2.url], name: HELLO });
    const openSubscribed = (page) => page.waitForFunction(() => window.__v.okLink.stats().relays.every((x) => x.connected && x.subscribed), null, { timeout: SUB_MS, polling: 100 }).then(() => true, () => false);
    const keeper = await openLink(A);
    const newcomer = await openLink(C);
    m.work = { siteWork: newcomer.siteWork, bits: newcomer.bits };
    r.equal(P('the page reads the fixed proof-of-work difficulty from site-config.js (relayWork); keeper and newcomer require the same'), { site: newcomer.siteWork, newcomer: newcomer.bits, keeper: keeper.bits }, { site: { bits: WORK.BITS }, newcomer: WORK.BITS, keeper: WORK.BITS });
    r.ok(P('keeper (A) and newcomer (C) links subscribed to the open room on both own relays'), (await openSubscribed(A)) && (await openSubscribed(C)));
    const coreBefore = [own1, own2].map((s) => ({ ...s.srv.core.counts }));
    const flood = await junkFlood([own1.url, own2.url], helloId, FLOOD_PER_RELAY);
    flood.start();
    try {
      await sleep(500);
      // the newcomer computes the work (a worker) while a timer on its page measures the main thread
      const work = await C.evaluate(async ({ name, maxMs }) => {
        const v = window.__v;
        let last = performance.now(), worst = 0, ticks = 0;
        const timer = setInterval(() => { const t = performance.now(); worst = Math.max(worst, t - last); last = t; ticks++; }, 5);
        const t0 = performance.now();
        try {
          const st = await Promise.race([v.okLink.prepare(name), new Promise((_, j) => setTimeout(() => j(new Error('timeout')), maxMs))]);
          worst = Math.max(worst, performance.now() - last);
          return { ms: Math.round(performance.now() - t0), searchMs: st.ms, bits: st.bits, tries: st.tries, worstGapMs: Math.round(worst), ticks };
        } catch (e) { return { error: String(e.message || e) }; } finally { clearInterval(timer); }
      }, { name: HELLO, maxMs: WORK_MS });
      m.work.newcomer = { ...work, ratePerMs: work.tries && work.searchMs ? Math.round(work.tries / Math.max(1, work.searchMs)) : null };
      r.ok(P(`the newcomer's page computed the proof of work (${WORK.BITS} bits) within ${WORK_MS / 1000} s`), !work.error && work.bits >= WORK.BITS, m.work.newcomer);
      r.atMost(P('the newcomer page\'s longest main-thread gap while it computed the work (ms)'), work.worstGapMs ?? Infinity, WORK_GAP_MS);
      // the speed of the search in this engine's worker, averaged (one search is random): 12 searches
      // of 18 bits; the time each search measured inside the worker (no worker start-up)
      const speed = await C.evaluate(async () => {
        const v = window.__v;
        const solve = v.rl.workerSolver();
        let tries = 0, ms = 0;
        for (let i = 0; i < 12; i++) {
          const x = await solve({ genesis: v.genesis, roomId: 'ab'.repeat(32), tp: v.transport.pub, lc: 'cd'.repeat(32), window: i, bits: 18, maxMs: 60000 });
          tries += x.tries; ms += x.ms;
        }
        return { tries, ms };
      });
      m.work.attemptsPerSecond = Math.round(speed.tries / Math.max(1, speed.ms) * 1000);
      m.work.averageMsAtSiteBits = Math.round(2 ** WORK.BITS / m.work.attemptsPerSecond * 1000);
      r.atMost(P(`average time of the search at the site's ${WORK.BITS} bits in this engine's worker, from its measured speed (ms; about 1 s on the reference desktop)`), m.work.averageMsAtSiteBits, WORK_AVG_MS);
      const tClaim = Date.now();
      await C.evaluate(async (name) => { await window.__v.okLink.send(name, JSON.stringify({ t: 'claim', land: window.__v.pub })); }, HELLO);
      const claimed = await A.waitForFunction((land) => window.__v.open.msgs.some((x) => x.land === land && x.stranger === true), kC.land, { timeout: CLAIM_MS, polling: 50 }).then(() => true, () => false);
      m.work.claimMs = Date.now() - tClaim;
      m.work.floodSentAtClaim = flood.sent;
      r.ok(P(`under the flood, the newcomer's claim reaches the keeper within ${CLAIM_MS / 1000} s, flagged stranger, from C's land key`), claimed, m.work);
      await sleep(1000);   // the flood goes on a moment after the claim
    } finally { flood.stop(); }
    const ks = await A.evaluate(() => JSON.parse(JSON.stringify(window.__v.okLink.stats())));
    const cs = await C.evaluate(() => JSON.parse(JSON.stringify(window.__v.okLink.stats())));
    m.work.keeper = { dropped: Object.fromEntries(Object.entries(ks.dropped).filter(([, x]) => x)), counts: { received: ks.counts.received, workChecked: ks.counts.workChecked, unsealed: ks.counts.unsealed, strangers: ks.counts.strangers } };
    m.work.floodSent = flood.sent;
    m.work.relays = [own1, own2].map((s, i) => ({ open: s.srv.core.counts.open - coreBefore[i].open, openLimited: s.srv.core.counts.openLimited - coreBefore[i].openLimited }));
    r.atLeast(P('the flood reached the keeper page and was dropped at the work check'), ks.dropped.noWork, 50);
    r.ok(P('the keeper unsealed only the newcomer\'s claim, once or once per relay (junk costs one hash, never the land check)'), ks.counts.unsealed >= 1 && ks.counts.unsealed <= 2, ks.counts);
    r.equal(P('no budget of the keeper ran out (nothing tooFast)'), ks.dropped.tooFast, 0);
    r.ok(P('the keeper checked the work of each stranger event at most once (one hash each, before queueing)'), ks.counts.workChecked <= ks.counts.received, ks.counts);
    r.equal(P('the newcomer searched once, at the site\'s difficulty, and sent its claim with that stamp'), { solved: cs.counts.workSolved, bits: cs.work.bits }, { solved: 1, bits: WORK.BITS });
    r.ok(P('the relays limited open-room events from the junk address (per-address budget)'), m.work.relays.every((x) => x.openLimited > 0), m.work.relays);
    const claimFrame = framesA.received.map((f) => { try { return JSON.parse(f.text); } catch { return null; } })
      .find((x) => Array.isArray(x) && x[0] === 'EVENT' && x[2] && x[2].pubkey === newcomer.transport);
    const powTag = claimFrame ? claimFrame[2].tags.find((t) => t[0] === WORK.TAG) : null;
    r.ok(P('the claim event carries the room tag and the proof of work in the clear (["pow", lc, window, nonce])'), !!(powTag && powTag.length === 4 && /^[0-9a-f]{64}$/.test(powTag[1]) && /^[0-9a-f]{16}$/.test(powTag[3])
      && claimFrame[2].tags.length === 2 && !claimFrame[2].content.includes(kC.land)), claimFrame && claimFrame[2].tags);
    for (const p of [A, C]) await p.evaluate(() => window.__v.okLink.close());

    // ---- CSP violations seen so far; then A, B, C are closed (fewer pages at once) ----
    const csp = [];
    for (const [label, page] of [['A', A], ['B', B], ['C', C]]) {
      const v = await page.evaluate(() => window.__csp || []).catch(() => ['(could not read)']);
      csp.push(...v.map((x) => `${label}: ${x}`));
    }
    for (const c of contexts.splice(0)) await c.close().catch(() => {});

    // ---- site R: reserve only ----
    const R = await openPage('R', siteR.base);
    const kR = await pagePrepare(R, genesis);
    r.equal(P('site R: site-config.js lists the reserve relay only'), kR.relays, { own: [], reserve: [res.url] });
    await pageOpen(R, [entry(kR)], [ROOM]);
    const rRes = await waitHook(R, 'reserve', res.url, SUB_MS);
    const hR = await hook(R);
    r.ok(P(`site R: __game.relay reports usingReserve at once, connected and subscribed within ${SUB_MS / 1000} s`), rRes && hR.usingReserve === true, hR?.relays);
    await pageSend(R, ROOM, 'r1', 2);
    const echoR = await waitHook(R, 'echo', null, DELIVER_MS);
    r.ok(P('site R: its events echo back through the reserve relay'), echoR, (await hook(R))?.relays);
    // a WebSocket to a host outside connect-src is blocked by the CSP (127.0.0.2 is not 127.0.0.1)
    const blockedUrl = `ws://127.0.0.2:${res.port}/`;
    await R.evaluate((u) => { try { const s = new WebSocket(u); s.onerror = () => {}; } catch { /* blocked synchronously */ } }, blockedUrl);
    const blocked = await R.waitForFunction(() => window.__csp.some((v) => /connect-src/.test(v) && /127\.0\.0\.2/.test(v)), null, { timeout: 3000 }).then(() => true, () => false);
    r.ok(P('site R: a WebSocket to a host not in connect-src is blocked (securitypolicyviolation)'), blocked, await R.evaluate(() => window.__csp));
    // that one violation and its console messages are expected; drop them from the counts
    for (let i = problems.length - 1; i >= 0; i--) if (problems[i].startsWith('R ') && /127\.0\.0\.2/.test(problems[i])) { ignored.push(problems[i].slice(0, 160)); problems.splice(i, 1); }

    // ---- network log, console, CSP ----
    const siteOrigins = new Set([siteA.base, siteR.base]);
    const foreignNet = network.filter((n) => {
      if (n.kind === 'ws') return !(relayUrls.has(n.url.replace(/\/$/, '')) || (n.page === 'R' && n.url === blockedUrl));
      if (/^(data|blob):/.test(n.url)) return false;
      try { return !siteOrigins.has(new URL(n.url).origin); } catch { return true; }
    });
    m.network = { requests: network.filter((n) => n.kind === 'http').length, websockets: network.filter((n) => n.kind === 'ws').map((n) => `${n.page} ${n.url}`) };
    r.equal(P('network log: every request goes to the site, every WebSocket to a configured relay'), foreignNet.map((n) => `${n.page} ${n.kind} ${n.url}`), []);
    r.ok(P('network log: the pages opened WebSockets to the relays'), network.some((n) => n.kind === 'ws' && n.page === 'A') && network.some((n) => n.kind === 'ws' && n.page === 'B'));
    {
      const v = await R.evaluate(() => window.__csp || []).catch(() => ['(could not read)']);
      csp.push(...v.filter((x) => !/127\.0\.0\.2/.test(x)).map((x) => `R: ${x}`));
    }
    if (HOOK_WAIT_ERRORS.length) m.hookWaitErrors = HOOK_WAIT_ERRORS.splice(0);
    m.ignoredConsole = ignored.slice(0, 10);
    m.problems = problems.slice(0, 15);
    r.equal(P('console errors, page errors, failed requests, HTTP >= 400'), problems.length, 0);
    r.equal(P('CSP violations'), csp.length + problems.filter((p) => / csp: /.test(p)).length, 0);
    if (csp.length) m.csp = csp.slice(0, 10);
  } finally {
    for (const c of contexts) await c.close().catch(() => {});
    for (const s of slots) await s.start().catch(() => {});
  }
}

export async function run(ctx) {
  const r = new Report();
  const outDir = ctx?.outDir || path.join(os.tmpdir(), 'erafaber-verify');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-relay-'));
  const slots = [];
  const servers = [];
  try {
    for (const l of ['own1', 'own2', 'reserve']) slots.push(await relaySlot(l));
    const [own1, own2, res] = slots;
    r.metric('relays', slots.map((s) => `${s.label} ${s.url}`));

    // ---- builds: site A (own x2 + reserve), site R (reserve only), default configuration ----
    const dirA = path.join(tmp, 'site-a'), dirR = path.join(tmp, 'site-r'), dirD = path.join(tmp, 'site-default');
    const bA = build(dirA, ['--dev-founding', '--own-relay', own1.url, '--own-relay', own2.url, '--reserve-relay', res.url]);   // a dev site: a tab founds the World (one-world)
    const bR = build(dirR, ['--no-own-relay', '--reserve-relay', res.url]);   // the build lists the same-origin relay first by default (cloud-relay)
    const bD = build(dirD);
    r.ok('build-site with own and reserve relays', bA.status === 0, bA.stderr.slice(0, 300));
    r.ok('build-site with reserve relays only', bR.status === 0, bR.stderr.slice(0, 300));
    r.ok('build-site with the default configuration', bD.status === 0, bD.stderr.slice(0, 300));
    if (bA.status !== 0 || bR.status !== 0) return r.result();
    const nameRe = new RegExp(PC_NAME, 'i');
    const named = [dirA, dirR, dirD].flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }) : []).map((f) => path.join(d, String(f))))
      .filter((f) => fs.statSync(f).isFile() && nameRe.test(fs.readFileSync(f, 'latin1')));
    r.equal('no file of the built sites names the peer connection', named.map((f) => path.relative(tmp, f)), []);
    const csp = (d) => (/Content-Security-Policy:\s*(.*)/.exec(fs.readFileSync(path.join(d, '_headers'), 'utf8')) || [])[1] || '';
    const cA = connectSrc(csp(dirA)), cR = connectSrc(csp(dirR)), cD = fs.existsSync(dirD) ? connectSrc(csp(dirD)) : [];
    r.metric('connectSrc', { A: cA, R: cR, default: cD });
    r.ok('site A connect-src = self + its three relays + the helper (no blanket wss:)', sameSet(cA, ["'self'", originOf(own1.url), originOf(own2.url), originOf(res.url), ...HELPER]), cA);
    r.ok('site R connect-src = self + its reserve relay + the helper', sameSet(cR, ["'self'", originOf(res.url), ...HELPER]), cR);
    r.ok('default connect-src = self + DEFAULT_RELAYS hosts + the helper (no blanket wss:)', sameSet(cD, ["'self'", ...[...DEFAULT_RELAYS.own, ...DEFAULT_RELAYS.reserve].map(originOf), ...HELPER]), cD);

    // ---- the build fails when the peer connection's name is planted (a client module; index.html) ----
    const copy = path.join(tmp, 'src');
    for (const d of ['client', 'net', 'sim', 'scripts']) fs.cpSync(path.join(ROOT, d), path.join(copy, d), { recursive: true, filter: (s) => !s.includes(`${path.sep}verify${path.sep}`) });
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(copy, 'node_modules'), 'dir');
    const control = build(path.join(tmp, 'control'), [], copy);
    r.ok('build check: the unchanged copy of the sources builds', control.status === 0, control.stderr.slice(0, 300));
    fs.appendFileSync(path.join(copy, 'client/util.js'), `\n// const pc = new ${PC_NAME}();\n`);
    const planted = build(path.join(tmp, 'planted'), [], copy);
    r.ok('build check: the name planted in a client module makes build-site fail, naming the file', planted.status !== 0 && /util\.js/.test(planted.stderr) && /WebRTC/.test(planted.stderr), { status: planted.status, stderr: planted.stderr.slice(0, 200) });
    fs.writeFileSync(path.join(copy, 'client/util.js'), fs.readFileSync(path.join(ROOT, 'client/util.js')));
    fs.appendFileSync(path.join(copy, 'client/index.html'), `\n<!-- webkit${PC_NAME} -->\n`);
    const planted2 = build(path.join(tmp, 'planted2'), [], copy);
    r.ok('build check: an alias planted in index.html makes build-site fail, naming the file', planted2.status !== 0 && /index\.html/.test(planted2.stderr), { status: planted2.status, stderr: planted2.stderr.slice(0, 200) });

    if (ctx && ctx.browser === false) { r.metric('browser', 'skipped (--no-browser)'); return r.result(); }
    let pw;
    try { pw = await import('playwright-core'); } catch (e) { r.ok('playwright-core is installed (npm install)', false, e.message); return r.result(); }
    const siteA = await serve(dirA); servers.push(siteA);
    const siteR = await serve(dirR); servers.push(siteR);
    r.metric('sites', { A: siteA.base, R: siteR.base });
    const head = await fetch(siteA.base + '/').then((x) => x.headers.get('content-security-policy')).catch(() => null);
    r.ok('the served site A carries that connect-src', sameSet(connectSrc(head), cA), head);

    const engines = [];
    r.metric('engines', engines);
    const pctx = { siteA, siteR, slots, outDir };
    let chromium = null;
    try { chromium = await launch(pw.chromium); } catch (e) { r.ok('a cached Chromium starts', false, e.message); }
    if (chromium) {
      engines.push(`chromium ${chromium.browser.version()}`);
      const t = Date.now();
      try { await playRelay(r, 'chromium', chromium.browser, pctx); } catch (e) { r.ok('chromium: ran to the end', false, e?.stack?.split('\n').slice(0, 4).join(' | ')); } finally { await chromium.browser.close(); }
      r.metric('chromiumSeconds', +((Date.now() - t) / 1000).toFixed(1));
    }
    for (const s of slots) s.killed = false;
    let firefox = null;
    try { firefox = await pw.firefox.launch({ headless: true }); } catch (e) { r.metric('firefox', `skipped: ${String(e.message).split('\n')[0]}`); }
    if (firefox) {
      engines.push(`firefox ${firefox.version()}`);
      const t = Date.now();
      try { await playRelay(r, 'firefox', firefox, pctx); } catch (e) { r.ok('firefox: ran to the end', false, e?.stack?.split('\n').slice(0, 4).join(' | ')); } finally { await firefox.close(); }
      r.metric('firefoxSeconds', +((Date.now() - t) / 1000).toFixed(1));
    }
  } finally {
    for (const s of servers) s.child.kill();
    for (const s of slots) await s.kill().catch(() => {});
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return r.result();
}
