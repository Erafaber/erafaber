// The relay link: how tabs reach each other (docs/plan/stage2.md "Transports", RelayLink;
// docs/DESIGN.md "The network"; decisions and the protocol subset: NOTES.md "Relay link").
//
// Tabs never connect to each other. A link joins ROOMS (by name; relays only ever see a hash) and
// publishes and receives MESSAGES through relays. The interface has no notion of a direct link, a
// peer address or a peer connection: only rooms, senders identified by key, and messages.
//
//   const link = new RelayLink({ provider, genesis, land, transport, accept, onMessage, ... })
//   await link.join('some room name')            // several rooms at once
//   await link.join('hello room', { open: true }) // also hears keys it does not know (first contact)
//   await link.prepare('hello room')             // the proof of work for an open room (send does it too)
//   await link.send('some room name', text)      // any size up to RELAY_PROTO.MAX_PAYLOAD_BYTES
//   onMessage({ room, roomId, land, transport, seq, parts, data, relay, stranger })
//   link.setAccepted([{ land, transport }, ...]) // whom the link listens to
//   link.stats() / link.close()
//
// What travels: a Nostr event (sim/relay-proto.js) of one ephemeral kind, tagged with the room
// id, signed by the sender's TRANSPORT key (secp256k1, per world, client/relay-crypto.js); its
// content is sealed with the room key and holds a header signed by the sender's LAND key
// (Ed25519, sim/auth.js relayMessageBytes: genesis, room, transport key, sequence number, time,
// piece numbers, payload hash) followed by up to RELAY_PROTO.PIECE_BYTES of the payload. In an
// open room, every event also carries a proof of work (sim/relay-work.js) at the site's fixed
// difficulty, which receivers require of every key they do not know before they spend anything on
// its event but one hash.
//
// Providers (one interface):
//   provider = { name, start({event(ev, relayUrl)}), setFilter(filters | null), publish(ev),
//                relays() → [per-relay report], usingReserve() → bool, close() }
//   broadcastProvider(): BroadcastChannel between tabs of one browser (tests, the verification
//     suite; no network). relayProvider({own, reserve}): WebSocket to relays that speak the subset.
import { RELAY_PROTO, isHex64, isRoomId, matchAny, tagValue, eventShapeProblem, eventIdBytes, toHex as toHexId, bucket, take, waitFor, sha256Hex, plainEvent } from '../sim/relay-proto.js';
import { relayMessageBytes, relayHeaderProblem, verifyRelayMessage } from '../sim/auth.js';
import { WORK, checkStamp, stampTag, landCommit, workWindow, solveWork } from '../sim/relay-work.js';
import { newTransportKey, roomFromName, signEvent, transportKeyFrom, verifyEventSig, seal, unseal } from './relay-crypto.js';

/**
 * The relays a page uses when site-config.js names none, as on the Node development host
 * (scripts/build-site.mjs writes the site's list into dist/site-config.js, the project's relay
 * "/relay" on the site's own origin first, and the CSP's connect-src from it). own: none here (the
 * Node host runs no relay function; the static site's is cloud/worker.js). reserve: public Nostr
 * relays, used only while no own relay answers; their operators then see the player's IP address
 * (the page says so).
 * Chosen by scripts/measure-relays.mjs (NOTES.md "Relay link").
 */
export const DEFAULT_RELAYS = Object.freeze({
  own: Object.freeze([]),
  // measured 2026-12-13 (NOTES.md "Relay link"): each took 4 commands and a 4 KB block a second
  // and a 1.4 MB snapshot with no refusal; relay.damus.io, relay.nostr.net and offchain.pub refused
  // (rate limits, web of trust), relay.nostr.band did not answer
  reserve: Object.freeze([
    'wss://relay.primal.net',
    'wss://nos.lol',
    'wss://relay.snort.social',
    'wss://nostr.mom',
  ]),
});

/** What one link accepts from one sender (land), and how fast it sends itself. */
export const LINK_LIMITS = Object.freeze({
  // receiving, per sender land: events and content characters (token buckets)
  eventsBurst: 200, eventsPerSecond: 40,
  charsBurst: 6 * 1024 * 1024, charsPerSecond: 1024 * 1024,
  // receiving, per relay, before any signature is checked (every sender of the room together); each
  // relay has its own queue of events waiting to be checked, so one relay's backlog never delays
  // what the others deliver
  relayEventsBurst: 400, relayEventsPerSecond: 200, relayQueue: 1000,
  // the transport (Schnorr, pure JavaScript, ~2.3 ms) signature of incoming events: relays check
  // it; the link need not (the land signature binds the transport key) and by default does not
  verifyTransport: false,
  // open rooms (join(name, {open: true})): keys the link does not know (strangers), in the order of
  // the checks (NOTES.md "Proof of work"). Per relay, before anything that costs (at most one
  // SHA-256 each, about 3 µs): all strangers' events together
  strangerPrecheckBurst: 2000, strangerPrecheckPerSecond: 1000,
  // the proof of work (sim/relay-work.js): the difficulty, fixed by the site (siteWork(SITE)) and the
  // same for every sender and receiver, and how long the search may take before it gives up
  workBits: WORK.BITS, workMaxMs: 600000,
  // once the land signature verified: per stranger land key, a short session (a claim, its retries
  // and follow-ups: 12 at once, then one every 30 s; so one stamp buys at most about 45 events in its
  // life, and filling the shared cap for long takes many live stamps); keys kept, least recently
  // used evicted ...
  strangerKeyBurst: 12, strangerKeyPerSecond: 1 / 30, strangerKeys: 1024,
  // ... and all strangers together, on what is delivered
  strangerEventsBurst: 60, strangerEventsPerSecond: 20,
  strangerMaxParts: 4,              // 64 KiB
  strangerAssemblies: 4,            // strangers' split payloads being reassembled, in all
  strangerWindows: 1024,            // replay windows kept for strangers (least recently used evicted)
  // sending: the link paces itself below what receivers and relays accept
  sendEventsBurst: 40, sendEventsPerSecond: 25,
  sendCharsBurst: 1024 * 1024, sendCharsPerSecond: 640 * 1024,
  // reassembly of split payloads
  assembleTimeoutMs: 15000,         // no new piece for this long: the payload is reported incomplete
  assembliesPerSender: 2,
  assemblyChars: 32 * 1024 * 1024,  // all payloads being reassembled, in all
  // replay window per (room, sender)
  window: 4096,
  seenIds: 8192,                    // event ids remembered for de-duplication
});

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });
const nowMs = () => Date.now();
const sleep = (ms) => new Promise((r) => { const t = setTimeout(r, ms); t.unref?.(); });
const later = (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); return t; };
const every = (fn, ms) => { const t = setInterval(fn, ms); t.unref?.(); return t; };
const randomHex = (n) => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');

const DROP_REASONS = ['malformed', 'tooBig', 'wrongKind', 'wrongRoom', 'wrongGenesis', 'unknown', 'wrongKey', 'tooFast', 'stale',
  'noWork', 'badId', 'badTransportSig', 'badLandSig', 'replay', 'badAssembly'];

/** Whether every bucket of `pairs` ([bucket, n]) has its n tokens now; if so they are all taken. */
function takeAll(pairs, t) {
  for (const [b, n] of pairs) if (n > b.burst || waitFor(b, n, t) > 0) return false;
  for (const [b, n] of pairs) take(b, n, t);
  return true;
}

const ACTIVE = new Set();   // open links of this page or worker (relayStatus)

/** Read-only state of this page's most recent open link (test hook, the page's reserve notice), or null. */
export function relayStatus() {
  let last = null;
  for (const l of ACTIVE) last = l;
  return last ? last.stats() : null;
}

// ---------- providers ----------

/** BroadcastChannel between tabs of one browser: the same events, no relay, no network. */
export function broadcastProvider({ Channel = globalThis.BroadcastChannel, channel = 'erafaber-relay:v1' } = {}) {
  let ch = null, h = null, filters = null;
  const r = { url: 'broadcast', role: 'own', state: 'off', connected: false, connectMs: 0, echoMs: null, echoMedianMs: null, echoWorstMs: null, echoSamples: 0,
    accepted: 0, refused: 0, rateLimited: 0, noAnswer: 0, received: 0, notices: 0, reconnects: 0, lastRefusal: null, lastNotice: null };
  return {
    name: 'broadcast',
    start(handlers) {
      if (typeof Channel !== 'function') throw new Error('This browser has no BroadcastChannel.');
      h = handlers;
      ch = new Channel(channel);
      r.state = 'open';
      r.connected = true;
      ch.onmessage = (e) => {
        const ev = e && e.data && e.data.ev;
        if (!ev || typeof ev !== 'object' || !filters || eventShapeProblem(ev)) return;
        if (!matchAny(ev, filters)) return;
        r.received++;
        h.event(plainEvent(ev), 'broadcast');
      };
    },
    setFilter(f) { filters = f; },
    publish(ev) {
      if (!ch) return;
      ch.postMessage({ ev });
      r.accepted++;
    },
    relays() { return [{ ...r }]; },
    usingReserve() { return false; },
    close() { if (ch) { ch.onmessage = null; ch.close(); ch = null; } r.state = 'off'; r.connected = false; },
  };
}

/** The defaults of relayProvider (milliseconds). */
export const RELAY_TIMING = Object.freeze({
  spreadMs: 150,          // each event goes to each relay after a random 0..spreadMs delay
  connectTimeoutMs: 8000,
  okTimeoutMs: 10000,     // an EVENT not answered by OK within this: counted as noAnswer
  backoffMs: 1000,        // reconnect after 1, 2, 4 ... s (+-25%), at most maxBackoffMs
  maxBackoffMs: 30000,
  resubscribeMs: 10000,   // a refused subscription (CLOSED) is asked again after this
  reserveAfterMs: 5000,   // no own relay serving for this long: the reserve is used
  ownSteadyMs: 30000,     // an own relay serving again for this long: the reserve is left
  queueMs: 5000,          // an event waiting for a relay (connecting, rate-limited) is dropped after this
  tickMs: 250,
  openAgainMs: 0,         // an open-room event the relay refused for its pace (many players behind one address) goes again when the relay says, for so long, and holds nothing else up; 0: it is dropped, and the relay is left alone meanwhile
});

/**
 * WebSocket to relays that speak the subset (sim/relay-proto.js). Publishes every event to every
 * relay in use (each after a small random delay), subscribes on each, reconnects with back-off,
 * and measures each relay: connected, connect time, the latency of our own events' echo, accepted
 * and refused events. `own` relays are used always; `reserve` relays only while no own relay is
 * serving (none listed, or none open and subscribed for `reserveAfterMs`), and left again once an
 * own relay has served for `ownSteadyMs`. usingReserve() says when the reserve is in use.
 */
export function relayProvider({ own = [], reserve = [], WebSocket: WS = globalThis.WebSocket, now = nowMs, random = Math.random, timing = {} } = {}) {
  const T = { ...RELAY_TIMING, ...timing };
  const list = [...own.map((url) => ({ url, role: 'own' })), ...reserve.map((url) => ({ url, role: 'reserve' }))];
  for (const { url } of list) if (!/^wss?:\/\/[^\s/]+(\/\S*)?$/.test(url)) throw new Error(`bad relay URL ${url}`);
  if (!list.length) throw new Error('relayProvider: no relays');
  let h = null, filters = null, tick = null, closed = false;
  let reserveOn = own.length === 0;
  const startedAt = now();
  let ownDownSince = startedAt, ownUpSince = null;
  const R = list.map(({ url, role }) => ({
    url, role, ws: null, state: 'off', wanted: false, subId: null, subscribed: false, attempts: 0, retry: null, openedAt: 0,
    connectStart: 0, connectMs: null, accepted: 0, refused: 0, rateLimited: 0, noAnswer: 0, received: 0, notices: 0, reconnects: 0,
    subRefused: 0, authAsked: false, lastRefusal: null, lastNotice: null, echo: [], sentAt: new Map(), pendingOk: new Map(),
    queue: [], opened: new Map(), pausedUntil: 0, everOpen: false, dropped: 0, nextAt: 0, spread: [], spreadT: null,
  }));

  const send = (r, msg) => { try { r.ws.send(JSON.stringify(msg)); return true; } catch { return false; } };
  const subscribe = (r) => {
    if (r.state !== 'open') return;
    if (!filters) { if (r.subId && r.subscribed) send(r, ['CLOSE', r.subId]); r.subscribed = false; return; }
    send(r, ['REQ', r.subId, ...filters]);
  };

  function connect(r) {
    if (closed || !r.wanted || r.state === 'connecting' || r.state === 'open') return;
    clearTimeout(r.retry);
    let ws;
    r.state = 'connecting';
    r.connectStart = now();
    try { ws = new WS(r.url); } catch { return failed(r, null); }
    r.ws = ws;
    r.subId = randomHex(8);   // per connection: nothing stable across connections or worlds
    r.subscribed = false;
    ws.onopen = () => {
      if (r.ws !== ws) return;
      r.state = 'open';
      r.everOpen = true;
      r.openedAt = now();
      r.connectMs = Math.round(r.openedAt - r.connectStart);
      subscribe(r);
      flush(r);
      h?.change?.();
    };
    ws.onmessage = (e) => { if (r.ws === ws) incoming(r, e.data); };
    ws.onclose = () => { if (r.ws === ws) failed(r, ws); };
    ws.onerror = () => { if (r.ws === ws) failed(r, ws); };
  }

  function failed(r, ws) {
    const wasOpen = r.state === 'open';
    r.ws = null;
    r.subscribed = false;
    try { ws?.close(); } catch { /* already closed */ }
    r.pendingOk.clear();
    for (const [id, x] of r.opened) if (!x.later) r.opened.delete(id);   // no answer to it comes any more
    if (!r.wanted || closed) { r.state = 'off'; h?.change?.(); return; }
    r.state = 'backoff';
    if (wasOpen && now() - r.openedAt > 10000) r.attempts = 0;   // it served a while: start the back-off again
    const delay = Math.min(T.maxBackoffMs, T.backoffMs * 2 ** r.attempts) * (0.75 + random() * 0.5);
    r.attempts = Math.min(r.attempts + 1, 16);
    r.reconnects++;
    r.retry = later(() => connect(r), delay);
    h?.change?.();
  }

  function incoming(r, data) {
    if (typeof data !== 'string' || data.length > 1024 * 1024) return;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!Array.isArray(m)) return;
    const t = now();
    switch (m[0]) {
      case 'EVENT': {
        if (m[1] !== r.subId) return;
        const ev = m[2];
        if (!ev || typeof ev !== 'object' || eventShapeProblem(ev)) return;
        r.received++;
        const sent = r.sentAt.get(ev.id);
        if (sent !== undefined) {   // our own event back: its echo latency through this relay
          r.sentAt.delete(ev.id);
          r.echo.push(t - sent);
          if (r.echo.length > 200) r.echo.shift();
        }
        h?.event(plainEvent(ev), r.url);
        return;
      }
      case 'OK': {
        const id = m[1];
        if (!r.pendingOk.delete(id)) return;
        const waits = r.opened.get(id);
        if (m[2] === true) { r.accepted++; r.opened.delete(id); return; }
        r.refused++;
        r.lastRefusal = String(m[3] ?? '').slice(0, 200);
        if (waits && /^rate-limited: too many (open-room events|new keys)/.test(r.lastRefusal) && t - waits.at < T.openAgainMs) {
          r.rateLimited++;
          const ms = Number.parseInt(m[4], 10);
          waits.refused = true;
          waits.later = true;
          later(() => { waits.later = false; if (r.state === 'open') sendEvent(r, waits.ev); else r.opened.delete(id); }, (ms > 0 ? Math.min(ms, 30000) : 1000) + random() * 500);
          return;
        }
        r.opened.delete(id);
        if (r.lastRefusal.startsWith('rate-limited')) {
          r.rateLimited++;
          const ms = Number.parseInt(m[4], 10);
          r.pausedUntil = t + (Number.isFinite(ms) && ms > 0 ? Math.min(ms, 60000) : 1000);
        }
        if (r.lastRefusal.startsWith('auth-required')) r.authAsked = true;
        r.sentAt.delete(id);
        return;
      }
      case 'EOSE': if (m[1] === r.subId) { r.subscribed = true; h?.change?.(); } return;
      case 'CLOSED':
        if (m[1] !== r.subId) return;
        r.subscribed = false;
        r.subRefused++;
        r.lastRefusal = String(m[2] ?? '').slice(0, 200);
        if (r.lastRefusal.startsWith('auth-required')) r.authAsked = true;
        later(() => { if (r.state === 'open' && !r.subscribed) subscribe(r); }, T.resubscribeMs);
        h?.change?.();
        return;
      case 'NOTICE': r.notices++; r.lastNotice = String(m[1] ?? '').slice(0, 200); return;
      case 'AUTH': r.authAsked = true; return;   // NIP-42 is not part of the subset: never answered
    }
  }

  function sendEvent(r, ev) {
    const t = now();
    if (send(r, ['EVENT', ev])) {
      r.sentAt.set(ev.id, t);
      r.pendingOk.set(ev.id, t);
      if (T.openAgainMs > 0 && tagValue(ev, WORK.TAG) !== undefined && !r.opened.has(ev.id)) {
        r.opened.set(ev.id, { at: t, ev });
        if (r.opened.size > 32) r.opened.delete(r.opened.keys().next().value);
      }
    }
  }
  function flush(r) {
    const t = now();
    while (r.queue.length && r.state === 'open' && t >= r.pausedUntil) sendEvent(r, r.queue.shift().ev);
  }
  function enqueue(r, ev) {
    if (!r.wanted) return;
    if (r.state === 'open' && now() >= r.pausedUntil && !r.queue.length) sendEvent(r, ev);
    else r.queue.push({ ev, at: now() });
  }

  function spreadTimer(r) {
    if (r.spreadT || !r.spread.length) return;
    r.spreadT = later(() => {
      r.spreadT = null;
      const t = now();
      while (r.spread.length && r.spread[0].at <= t + 0.5) enqueue(r, r.spread.shift().ev);
      spreadTimer(r);
    }, Math.max(0, r.spread[0].at - now()));
  }

  function want(r, on) {
    if (r.wanted === on) return;
    r.wanted = on;
    if (on) { r.attempts = 0; connect(r); return; }
    clearTimeout(r.retry);
    clearTimeout(r.spreadT);
    r.spreadT = null;
    r.spread = [];
    r.queue = [];
    const ws = r.ws;
    r.ws = null;
    r.state = 'off';
    r.subscribed = false;
    try { ws?.close(1000); } catch { /* gone */ }
  }

  function policy() {
    const t = now();
    const ownR = R.filter((r) => r.role === 'own');
    if (ownR.length) {
      const up = ownR.some((r) => r.state === 'open' && r.subscribed);
      if (up) { if (ownUpSince === null) ownUpSince = t; ownDownSince = null; } else { if (ownDownSince === null) ownDownSince = t; ownUpSince = null; }
      if (!reserveOn && !up && t - ownDownSince >= T.reserveAfterMs) reserveOn = true;
      else if (reserveOn && up && t - ownUpSince >= T.ownSteadyMs) reserveOn = false;
    }
    for (const r of R) want(r, r.role === 'own' || reserveOn);
  }

  function onTick() {
    if (closed) return;
    const t = now();
    for (const r of R) {
      if (r.state === 'connecting' && t - r.connectStart > T.connectTimeoutMs) failed(r, r.ws);
      for (const [id, at] of r.pendingOk) if (t - at > T.okTimeoutMs) { r.pendingOk.delete(id); r.opened.delete(id); r.noAnswer++; }
      for (const [id, at] of r.sentAt) if (t - at > 30000) r.sentAt.delete(id); else break;
      while (r.queue.length && t - r.queue[0].at > T.queueMs) { r.queue.shift(); r.dropped++; }
      flush(r);
    }
    const before = reserveOn;
    policy();
    if (before !== reserveOn) h?.change?.();
  }

  const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.floor(s.length / 2)]); };
  return {
    name: 'relay',
    start(handlers) {
      if (typeof WS !== 'function') throw new Error('No WebSocket in this environment.');
      h = handlers;
      policy();
      tick = every(onTick, T.tickMs);
    },
    setFilter(f) { filters = f; for (const r of R) subscribe(r); },
    publish(ev) {
      // a random delay per relay, never shorter than the previous event's: the order stays
      const t = now();
      for (const r of R) {
        if (!r.wanted) continue;
        r.nextAt = Math.max(r.nextAt, t + random() * T.spreadMs);
        r.spread.push({ ev, at: r.nextAt });
        spreadTimer(r);
      }
    },
    relays() {
      return R.map((r) => ({
        url: r.url, role: r.role, state: r.state, connected: r.state === 'open', subscribed: r.subscribed, connectMs: r.connectMs,
        echoMs: r.echo.length ? Math.round(r.echo[r.echo.length - 1]) : null, echoMedianMs: median(r.echo),
        echoWorstMs: r.echo.length ? Math.round(Math.max(...r.echo)) : null, echoSamples: r.echo.length,
        accepted: r.accepted, refused: r.refused, rateLimited: r.rateLimited, noAnswer: r.noAnswer, dropped: r.dropped,
        received: r.received, notices: r.notices, reconnects: r.reconnects, subRefused: r.subRefused, authAsked: r.authAsked,
        lastRefusal: r.lastRefusal, lastNotice: r.lastNotice,
        waiting: [...r.opened.values()].filter((x) => x.refused).length,   // refused for their pace, and going again (openAgainMs)
      }));
    },
    usingReserve() { return reserveOn; },
    close() {
      closed = true;
      clearInterval(tick);
      for (const r of R) want(r, false);
    },
  };
}

/**
 * The relays of this site: SITE.relays (dist/site-config.js) when it lists any, else DEFAULT_RELAYS.
 * An entry that is a path ("/relay": the project's relay function on the site's own origin,
 * cloud/worker.js) becomes a WebSocket URL on `base` (the page's own address: wss:// on an https
 * page, ws:// on http); without a base (Node) such entries are left out.
 */
export function siteRelays(site, base = globalThis.location?.href) {
  const s = site && site.relays;
  const ok = (a) => Array.isArray(a) && a.every((u) => typeof u === 'string');
  if (s && ok(s.own) && ok(s.reserve) && s.own.length + s.reserve.length > 0) {
    const abs = (list) => list.flatMap((u) => {
      if (!u.startsWith('/') || u.startsWith('//')) return [u];
      if (!base) return [];
      const url = new URL(u, base);
      return url.protocol === 'https:' || url.protocol === 'http:' ? [`${url.protocol === 'https:' ? 'wss' : 'ws'}://${url.host}${url.pathname}`] : [];
    });
    const own = abs(s.own), reserve = abs(s.reserve);
    if (own.length + reserve.length > 0) return { own, reserve };
  }
  return { own: [...DEFAULT_RELAYS.own], reserve: [...DEFAULT_RELAYS.reserve] };
}

/** The link limits of this site's proof of work: SITE.relayWork {bits} when given, else none (the default, WORK.BITS). */
export function siteWork(site) {
  const w = site && site.relayWork;
  if (!w || !Number.isInteger(w.bits) || w.bits < 1 || w.bits > 40) return {};
  return { workBits: w.bits };
}

// ---------- the proof-of-work search ----------

const yieldNow = typeof setImmediate === 'function' ? () => new Promise((r) => setImmediate(r)) : () => new Promise((r) => setTimeout(r, 0));

/** The search on this thread, in slices of `sliceMs` (Node; a worker; a page without workers). */
export function inThreadSolver({ sliceMs = 8 } = {}) {
  return (params) => solveWork({ ...params, sliceMs, pause: yieldNow });
}

/** The search in a module worker of its own (client/work-worker.js), one per search: the page's thread is never blocked. */
export function workerSolver() {
  return (params) => new Promise((resolve, reject) => {
    let w;
    try { w = new Worker(new URL('./work-worker.js', import.meta.url), { type: 'module' }); } catch (err) { reject(err); return; }
    w.onmessage = (e) => { w.terminate(); if (e.data && e.data.error) reject(new Error(e.data.error)); else resolve(e.data ? e.data.result : null); };
    w.onerror = (e) => { w.terminate(); reject(new Error(`proof-of-work worker failed: ${e && e.message || 'error'}`)); };
    w.postMessage(params);
  });
}

/** A page: the worker; anywhere else (Node, inside a worker): this thread in slices. */
export const defaultSolver = () => (typeof document !== 'undefined' && typeof Worker === 'function' ? workerSolver() : inThreadSolver());

// ---------- the link ----------

/**
 * genesis: the world's genesis id (64 hex). land: { pub, sign(bytes) → Promise<hex> } (Ed25519).
 * transport: { pub, secret } (client/relay-crypto.js newTransportKey / transportKeyFrom).
 * accept: [{ land, transport }]: the only senders listened to (the chain says who they are).
 * onMessage(msg), onIncomplete({room, roomId, land, first, count, missing}), onDrop({reason, relay,
 * transport, land}), onChange(): optional. limits: LINK_LIMITS overrides (siteWork(SITE) gives the
 * site's difficulty). now(): wall clock (ms). solveWork(params) → Promise<{nonce, bits, tries, ms} |
 * null>: the proof-of-work search (defaultSolver()).
 * A message from a key outside `accept` (only in an open room) has `stranger: true`; its `land` is
 * the key that signed it, which is all the link knows about it.
 */
export class RelayLink {
  constructor({ provider, genesis, land, transport, accept = [], limits = {}, now = nowMs, onMessage = null, onIncomplete = null,
    onDrop = null, onChange = null, solveWork: solver = null, seqs = null, windowPerTransport = false }) {
    if (!provider || typeof provider.publish !== 'function') throw new Error('RelayLink: provider required');
    if (!isHex64(genesis)) throw new Error('RelayLink: bad genesis id');
    if (!land || !isHex64(land.pub) || typeof land.sign !== 'function') throw new Error('RelayLink: bad land signer');
    if (!transport || !isHex64(transport.pub) || !isHex64(transport.secret)) throw new Error('RelayLink: bad transport key');
    this.provider = provider;
    this.genesis = genesis;
    this.land = land;
    this.transport = transport;
    this.L = { ...LINK_LIMITS, ...limits };
    this.now = now;
    this.onMessage = onMessage;
    this.onIncomplete = onIncomplete;
    this.onDrop = onDrop;
    this.onChange = onChange;
    this.solver = solver || defaultSolver();
    // seqs (optional): a Map shared by several links of ONE land key in this realm (room id -> {v}), so
    // that their events in a room are numbered from one counter. Without it each link numbers from its
    // own start time, and a receiver that heard the newer link drops every later event of the older
    // one as a replay (the World's node: its primary link and the keeper's bridge to the reserve).
    if (seqs !== null && !(seqs instanceof Map)) throw new Error('RelayLink: seqs must be a Map');
    this.seqShared = seqs;
    // windowPerTransport (optional): a replay window for each (land, transport) and not for each land: where
    // one land key may be open on two computers, whose clocks (and so whose numbers) differ, the messages of
    // the one whose clock is behind are not taken for replays of the other's
    this.windowPerTransport = windowPerTransport === true;
    this.rooms = new Map();       // room id -> {id, name, key, seq}
    this.names = new Map();       // name -> room id
    this.accepted = new Map();    // transport key -> land key
    this.senders = new Map();     // land key -> {events, chars} buckets
    this.relayBuckets = new Map(); // relay url -> events bucket (accepted senders)
    this.strangerPre = new Map();  // relay url -> events bucket (strangers, before the proof of work)
    this.strangerKeys = new Map(); // stranger land key -> events bucket (least recently used first)
    this.windows = new Map();     // `${room}:${land}` -> {max, set} (accepted senders)
    this.strangerWindows = new Map(); // the same for strangers (bounded)
    this.strangerBucket = bucket(this.L.strangerEventsBurst, this.L.strangerEventsPerSecond, now());
    this.assemblies = new Map();  // `${room}:${land}:${m}` -> payload being reassembled
    this.assemblyChars = 0;
    this.seen = new Map();        // verified event ids (insertion order)
    this.inflight = new Set();    // event ids being checked
    const t = now();
    this.sendBuckets = { events: bucket(this.L.sendEventsBurst, this.L.sendEventsPerSecond, t), chars: bucket(this.L.sendCharsBurst, this.L.sendCharsPerSecond, t) };
    this.sendChain = Promise.resolve();
    this.counts = { sentMessages: 0, sentEvents: 0, sentChars: 0, received: 0, delivered: 0, duplicates: 0, reordered: 0, gaps: 0, incomplete: 0, own: 0, strangers: 0,
      unsealed: 0, workChecked: 0, workSolved: 0 };
    this.lastWork = null;          // the last search: {bits, tries, ms}
    this.dropped = Object.fromEntries(DROP_REASONS.map((r) => [r, 0]));
    this.closed = false;
    this.setAccepted(accept);
    // incoming events of one relay are checked one after the other, in the order they arrive (the
    // checks are asynchronous: run side by side they would finish, and count as reordered, in
    // another order); each relay has its own queue
    this.inQueues = new Map();    // relay url -> {chain, queued}
    provider.start({ event: (ev, url) => this._queue(ev, url), change: () => this.onChange?.() });
    this.sweep = every(() => this._sweep(), 1000);
    ACTIVE.add(this);
  }

  /** Whom the link listens to: [{land, transport}] (64 hex each). Replaces the previous set. */
  setAccepted(list) {
    this.accepted.clear();
    for (const e of list || []) {
      if (!e || !isHex64(e.land) || !isHex64(e.transport)) throw new Error('RelayLink: accept entries are {land, transport} keys');
      this.accepted.set(e.transport, e.land);
    }
    this._resubscribe();
  }

  /**
   * Joins a room by name (only its hash leaves the tab). Resolves to the room id. open: the room
   * also hears keys outside `accept` (first contact: a newcomer's claim, the answer to it), under the
   * stranger limits (LINK_LIMITS.stranger*); its messages from them have `stranger: true`.
   * listen: false: the room is only sent to, and no relay is asked for what others say in it.
   */
  async join(name, { listen = true, open = false } = {}) {
    if (this.names.has(name)) return this.names.get(name);
    const room = await roomFromName(name);
    if (this.closed) throw new Error('link closed');
    if (this.names.has(name)) return this.names.get(name);
    room.open = !!open;
    room.listen = listen !== false;
    if (room.open) {
      room.lc = landCommit(this.genesis, room.id, this.land.pub);
      room.stamp = null;
      room.solving = null;
    }
    // sequence numbers: milliseconds of the clock x 1024, so a reloaded tab starts above anything it
    // sent before (it never sends 1024 events in a millisecond) without storing a counter
    room.name = name;
    room.seq = Math.floor(this.now()) * 1024;
    if (this.seqShared) {
      let ctr = this.seqShared.get(room.id);
      if (!ctr) { ctr = { v: room.seq }; this.seqShared.set(room.id, ctr); }
      ctr.v = Math.max(ctr.v, room.seq);
      room.ctr = ctr;
    }
    this.rooms.set(room.id, room);
    this.names.set(name, room.id);
    this._resubscribe();
    return room.id;
  }

  /**
   * The proof of work for an open room (sim/relay-work.js) at the site's difficulty, searched now if
   * the link holds none that is still valid: a newcomer calls it once it has joined (send() does it
   * anyway). Every send to the room, a retry included, reuses it while its window is valid.
   * → {lc, window, nonce, bits, ms, tries}.
   */
  prepare(name) {
    const room = this.rooms.get(this.names.get(name));
    if (!room || !room.open) return Promise.reject(new Error('not in that open room'));
    return this._stampFor(room, Math.floor(this.now() / 1000));
  }

  _stampFor(room, tS) {
    const w = workWindow(tS);
    const s = room.stamp;
    if (s && (s.window === w || s.window === w - 1)) {
      // in its last window: the next one is searched in the background, so sends do not wait
      if (s.window < w && !room.solving) this._solve(room, w).catch(() => {});
      return Promise.resolve(s);
    }
    return this._solve(room, w);
  }

  _solve(room, w) {
    if (room.solving && room.solving.window === w) return room.solving.p;
    const p = (async () => {
      const r = await this.solver({ genesis: this.genesis, roomId: room.id, tp: this.transport.pub, lc: room.lc, window: w, bits: this.L.workBits, maxMs: this.L.workMaxMs });
      if (!r || typeof r.nonce !== 'string') throw new Error('proof of work: the search gave up');
      const st = { lc: room.lc, window: w, nonce: r.nonce, bits: r.bits, ms: r.ms, tries: r.tries };
      this.counts.workSolved++;
      this.lastWork = { bits: r.bits, tries: r.tries, ms: r.ms };
      if (!room.stamp || room.stamp.window < w) room.stamp = st;
      return st;
    })();
    const entry = { window: w, p };
    room.solving = entry;
    p.then(() => { if (room.solving === entry) room.solving = null; }, () => { if (room.solving === entry) room.solving = null; });
    return p;
  }

  leave(name) {
    const id = this.names.get(name);
    if (id === undefined) return;
    this.names.delete(name);
    this.rooms.delete(id);
    for (const [k, a] of this.assemblies) if (a.roomId === id) this._dropAssembly(k);
    this._resubscribe();
  }

  _filters() {
    if (![...this.rooms.values()].some((r) => r.listen)) return null;
    const authors = [...new Set([...this.accepted.keys(), this.transport.pub])].sort();
    const closed = [...this.rooms.values()].filter((r) => !r.open && r.listen).map((r) => r.id).sort();
    const open = [...this.rooms.values()].filter((r) => r.open && r.listen).map((r) => r.id).sort();
    const f = [];
    if (closed.length) f.push({ kinds: [RELAY_PROTO.KIND], [`#${RELAY_PROTO.TAG}`]: closed, authors, limit: 0 });
    if (open.length) f.push({ kinds: [RELAY_PROTO.KIND], [`#${RELAY_PROTO.TAG}`]: open, limit: 0 });   // no authors: anyone
    return f;
  }
  _resubscribe() { if (!this.closed) this.provider.setFilter(this._filters()); }

  /**
   * Publishes `data` (a string, or bytes) to a joined room. Large payloads are split into pieces of
   * RELAY_PROTO.PIECE_BYTES, each its own signed event. Sends are queued in order and paced
   * (sendEventsPerSecond, sendCharsPerSecond). Resolves to {seq, parts, ids} once every piece is
   * handed to the provider.
   */
  send(name, data) {
    const p = this.sendChain.then(() => this._send(name, data));
    this.sendChain = p.catch(() => {});
    return p;
  }

  async _send(name, data) {
    if (this.closed) throw new Error('link closed');
    const room = this.rooms.get(this.names.get(name));
    if (!room) throw new Error('not in that room');
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    if (!(bytes instanceof Uint8Array)) throw new Error('data must be a string or bytes');
    if (bytes.length > RELAY_PROTO.MAX_PAYLOAD_BYTES) throw new Error(`payload over ${RELAY_PROTO.MAX_PAYLOAD_BYTES} bytes`);
    const P = RELAY_PROTO.PIECE_BYTES;
    const n = Math.max(1, Math.ceil(bytes.length / P));
    const h = await sha256Hex(bytes);
    if (room.ctr) room.seq = room.ctr.v;
    const m = room.seq + 1;
    room.seq += n;
    if (room.ctr) room.ctr.v = room.seq;
    const ids = [];
    for (let i = 0; i < n; i++) {
      const piece = bytes.subarray(i * P, Math.min(bytes.length, (i + 1) * P));
      let t = Math.floor(this.now() / 1000);
      // an open room: the proof of work goes with every event (in the clear, checked first)
      let stamp = null;
      if (room.open) {
        stamp = await this._stampFor(room, t);
        t = Math.floor(this.now() / 1000);
        if (stamp.window !== workWindow(t) && stamp.window !== workWindow(t) - 1) stamp = await this._stampFor(room, t);
      }
      const head = { v: 1, g: this.genesis, room: room.id, tp: this.transport.pub, land: this.land.pub, seq: m + i, t, m, i, n, len: bytes.length, h };
      const sig = await this.land.sign(relayMessageBytes(head, piece));
      const headText = enc.encode(JSON.stringify({ ...head, sig }) + '\n');
      const plain = new Uint8Array(headText.length + piece.length);
      plain.set(headText, 0);
      plain.set(piece, headText.length);
      const content = await seal(room, plain);
      const tags = stamp ? [[RELAY_PROTO.TAG, room.id], stampTag(stamp)] : [[RELAY_PROTO.TAG, room.id]];
      const ev = await signEvent({ created_at: t, tags, content }, this.transport);
      await this._pace(content.length);
      if (this.closed) throw new Error('link closed');
      this.provider.publish(ev);
      ids.push(ev.id);
      this.counts.sentEvents++;
      this.counts.sentChars += content.length;
    }
    this.counts.sentMessages++;
    return { seq: m, parts: n, ids };
  }

  async _pace(chars) {
    const B = this.sendBuckets;
    for (;;) {
      const t = this.now();
      const wait = Math.max(waitFor(B.events, 1, t), waitFor(B.chars, chars, t));
      if (wait <= 0) {
        take(B.events, 1, t);
        if (!take(B.chars, chars, t)) B.chars.tokens = 0;   // a piece larger than the burst: take what is there
        return;
      }
      await sleep(wait);
    }
  }

  _drop(reason, ev, url, landKey = null) {
    this.dropped[reason]++;
    try { this.onDrop?.({ reason, relay: url, transport: ev && typeof ev.pubkey === 'string' ? ev.pubkey : null, land: landKey }); } catch (err) { console.error('relay drop handler failed', err); }
  }

  _queue(ev, url) {
    if (this.closed) return;
    this.counts.received++;
    const pre = this._precheck(ev, url);
    if (!pre) return;
    let q = this.inQueues.get(url);
    if (!q) { q = { chain: Promise.resolve(), queued: 0 }; this.inQueues.set(url, q); }
    if (q.queued >= this.L.relayQueue) return this._drop('tooFast', ev, url, pre.known);
    q.queued++;
    q.chain = q.chain.then(() => this._incoming(ev, url, pre)).catch((err) => console.error('relay link', err)).then(() => { q.queued--; });
  }

  // The checks, cheapest first (NOTES.md "Relay link", "Proof of work"). What a relay or an anonymous
  // publisher can make the tab do per event is bounded before anything costs: synchronous checks and
  // at most one SHA-256 here, before the event is queued; then only native cryptography (SHA-256,
  // AES-GCM, Ed25519 through WebCrypto) until a land signature has verified; budgets are charged only
  // for events a land key really signed, so nobody can spend another's.
  //
  // A stranger's event in an open room: per-relay pre-check bucket, age, proof of work (ONE hash
  // against the site's fixed difficulty, and nothing else: no state that grows with traffic), then
  // (queued) id, unseal, header, the work's land commitment, land signature, replay, then the
  // per-key and the shared delivery budgets. Junk without the work costs the pre-check token and one
  // hash, and never reaches a budget a real newcomer needs.
  /** Synchronous checks: → {room, known, stamp} to go on, or null (dropped or ignored). */
  _precheck(ev, url) {
    if (ev.pubkey === this.transport.pub) { this.counts.own++; return null; }   // our own echo (measured by the provider)
    if (this.seen.has(ev.id) || this.inflight.has(ev.id)) { this.counts.duplicates++; return null; }
    if (eventShapeProblem(ev)) { this._drop('malformed', ev, url); return null; }
    if (ev.content.length > RELAY_PROTO.MAX_CONTENT_CHARS) { this._drop('tooBig', ev, url); return null; }
    if (ev.kind !== RELAY_PROTO.KIND) { this._drop('wrongKind', ev, url); return null; }
    const room = this.rooms.get(tagValue(ev, RELAY_PROTO.TAG));
    if (!room) { this._drop('wrongRoom', ev, url); return null; }
    const known = this.accepted.get(ev.pubkey) || null;
    if (!known && !room.open) { this._drop('unknown', ev, url); return null; }
    const t = this.now();
    // before any check that costs: a bound per relay, so a relay cannot make this tab work without
    // end; accepted senders and strangers each have their own, so strangers' junk never delays them
    const buckets = known ? this.relayBuckets : this.strangerPre;
    let rb = buckets.get(url);
    if (!rb) {
      rb = known ? bucket(this.L.relayEventsBurst, this.L.relayEventsPerSecond, t) : bucket(this.L.strangerPrecheckBurst, this.L.strangerPrecheckPerSecond, t);
      buckets.set(url, rb);
    }
    if (!take(rb, 1, t)) { this._drop('tooFast', ev, url, known); return null; }
    const nowS = Math.floor(t / 1000);
    if (ev.created_at < nowS - RELAY_PROTO.MAX_AGE_S || ev.created_at > nowS + RELAY_PROTO.MAX_FUTURE_S) { this._drop('stale', ev, url, known); return null; }
    if (known) return { room, known, stamp: null };
    // a stranger: the proof of work for this world, room, transport key and a recent window (one hash)
    this.counts.workChecked++;
    const st = checkStamp(ev, this.genesis, room.id);
    if (st.problem || st.bits < this.L.workBits) { this._drop('noWork', ev, url); return null; }
    return { room, known: null, stamp: st };
  }

  async _incoming(ev, url, { room, known, stamp }) {
    if (this.closed) return;
    // the id is the hash of the event (SHA-256): checked before it is used to de-duplicate, so a
    // forged event carrying a real event's id cannot shadow it
    let idOk = false;
    try { idOk = toHexId(await eventIdBytes(ev)) === ev.id; } catch { idOk = false; }
    if (!idOk) return this._drop('badId', ev, url, known);
    if (this.seen.has(ev.id) || this.inflight.has(ev.id)) { this.counts.duplicates++; return; }
    this.inflight.add(ev.id);
    try {
      this.counts.unsealed++;
      const plain = await unseal(room, ev.content);
      if (!plain) return this._drop('wrongRoom', ev, url, known);
      const nl = plain.indexOf(10);
      if (nl < 0) return this._drop('malformed', ev, url, known);
      let head;
      try { head = JSON.parse(dec.decode(plain.subarray(0, nl))); } catch { return this._drop('malformed', ev, url, known); }
      const piece = plain.subarray(nl + 1);
      if (relayHeaderProblem(head) || typeof head.sig !== 'string' || head.t !== ev.created_at) return this._drop('malformed', ev, url, known);
      if (head.room !== room.id) return this._drop('wrongRoom', ev, url, known);
      if (head.g !== this.genesis) return this._drop('wrongGenesis', ev, url, known);
      // a known transport key speaks for its accepted land only; a stranger for the land it names
      const landKey = known || head.land;
      if (head.tp !== ev.pubkey || head.land !== landKey) return this._drop('wrongKey', ev, url, known);
      // a stranger's work must be for the land key that signs (work done for another key is refused)
      if (!known && landCommit(this.genesis, room.id, head.land) !== stamp.lc) return this._drop('noWork', ev, url, landKey);
      const P = RELAY_PROTO.PIECE_BYTES;
      if (head.len > RELAY_PROTO.MAX_PAYLOAD_BYTES || head.n > RELAY_PROTO.MAX_PARTS) return this._drop('tooBig', ev, url, landKey);
      if (!known && head.n > this.L.strangerMaxParts) return this._drop('tooBig', ev, url, landKey);
      const want = head.i < head.n - 1 ? P : head.len - P * (head.n - 1);
      if (head.n !== Math.max(1, Math.ceil(head.len / P)) || piece.length !== want) return this._drop('malformed', ev, url, landKey);
      if (!(await verifyRelayMessage(head, piece, head.sig))) return this._drop('badLandSig', ev, url, landKey);
      // optional: the transport signature too (relays already check it; see verifyTransport)
      if (this.L.verifyTransport && !(await verifyEventSig(ev))) return this._drop('badTransportSig', ev, url, landKey);
      if (this.closed || !this.rooms.has(room.id)) return;
      // a replay costs nobody's budget
      const sender = this.windowPerTransport ? `${landKey}:${ev.pubkey}` : landKey;
      if (this._replayed(room.id, sender, head.seq, !known)) return this._drop('replay', ev, url, landKey);
      // budgets, only for events the land key really signed (nobody else can spend a sender's)
      const t = this.now();
      if (known) {
        let s = this.senders.get(landKey);
        if (!s) {
          s = { events: bucket(this.L.eventsBurst, this.L.eventsPerSecond, t), chars: bucket(this.L.charsBurst, this.L.charsPerSecond, t) };
          this.senders.set(landKey, s);
        }
        if (!takeAll([[s.events, 1], [s.chars, ev.content.length]], t)) return this._drop('tooFast', ev, url, landKey);
      } else {
        // its own bucket per stranger land key, then all strangers together on what is delivered
        let kb = this.strangerKeys.get(landKey);
        if (kb) this.strangerKeys.delete(landKey);
        else {
          kb = bucket(this.L.strangerKeyBurst, this.L.strangerKeyPerSecond, t);
          if (this.strangerKeys.size >= this.L.strangerKeys) this.strangerKeys.delete(this.strangerKeys.keys().next().value);
        }
        this.strangerKeys.set(landKey, kb);
        if (!takeAll([[kb, 1], [this.strangerBucket, 1]], t)) return this._drop('tooFast', ev, url, landKey);
      }
      this._fresh(room.id, sender, head.seq, !known);
      this._remember(ev.id);
      if (head.n === 1) return this._deliver(room, landKey, ev.pubkey, head.seq, 1, piece, url, !known);
      this._piece(room, landKey, ev.pubkey, head, piece, url, ev, !known);
    } finally {
      this.inflight.delete(ev.id);
    }
  }

  _remember(id) {
    this.seen.set(id, true);
    if (this.seen.size > this.L.seenIds) this.seen.delete(this.seen.keys().next().value);
  }

  /** Whether (room, sender, seq) was seen or is below the window (nothing recorded). */
  _replayed(roomId, landKey, seq, stranger = false) {
    const w = (stranger ? this.strangerWindows : this.windows).get(`${roomId}:${landKey}`);
    if (!w || seq > w.max) return false;
    return seq <= w.max - this.L.window || w.set.has(seq);
  }

  /** Replay window per (room, sender): a sequence number is accepted once, in any order within the window. */
  _fresh(roomId, landKey, seq, stranger = false) {
    const k = `${roomId}:${landKey}`;
    const W = this.L.window;
    const map = stranger ? this.strangerWindows : this.windows;
    const w = map.get(k);
    if (stranger && w) { map.delete(k); map.set(k, w); }   // least recently used first
    if (!w) {
      if (stranger && map.size >= this.L.strangerWindows) map.delete(map.keys().next().value);
      map.set(k, { max: seq, set: new Set([seq]) });
      return true;
    }
    if (seq > w.max) {
      if (seq > w.max + 1 && seq - w.max - 1 < W) this.counts.gaps++;   // a larger jump is the sender's new session
      w.max = seq;
      w.set.add(seq);
      if (w.set.size > 2 * W) for (const s of w.set) if (s <= w.max - W) w.set.delete(s);
      return true;
    }
    if (seq <= w.max - W || w.set.has(seq)) return false;
    w.set.add(seq);
    this.counts.reordered++;
    return true;
  }

  _piece(room, landKey, tp, head, piece, url, ev, stranger = false) {
    const k = `${room.id}:${landKey}:${head.m}`;
    let a = this.assemblies.get(k);
    if (!a) {
      const mine = [...this.assemblies.entries()].filter(([, x]) => x.land === landKey);
      if (mine.length >= this.L.assembliesPerSender) this._expire(mine[0][0]);
      if (stranger) {
        const theirs = [...this.assemblies.entries()].filter(([, x]) => x.stranger);
        if (theirs.length >= this.L.strangerAssemblies) this._expire(theirs[0][0]);
      }
      a = { roomId: room.id, room: room.name, land: landKey, tp, stranger, m: head.m, n: head.n, len: head.len, h: head.h, parts: new Array(head.n), have: 0, chars: 0, at: this.now(), url };
      this.assemblies.set(k, a);
    }
    if (a.n !== head.n || a.len !== head.len || a.h !== head.h || a.tp !== tp) { this._expire(k); return this._drop('badAssembly', ev, url, landKey); }
    if (a.parts[head.i]) return;
    a.parts[head.i] = piece.slice();
    a.have++;
    a.chars += piece.length;
    a.at = this.now();
    this.assemblyChars += piece.length;
    while (this.assemblyChars > this.L.assemblyChars && this.assemblies.size) this._expire(this.assemblies.keys().next().value);
    if (a.have < a.n) return;
    this._dropAssembly(k);
    const all = new Uint8Array(a.len);
    let off = 0;
    for (const p of a.parts) { all.set(p, off); off += p.length; }
    sha256Hex(all).then((h) => {
      if (h !== a.h) return this._drop('badAssembly', ev, url, landKey);
      if (this.rooms.has(a.roomId)) this._deliver(room, landKey, tp, a.m, a.n, all, a.url, a.stranger);
    });
  }

  _dropAssembly(k) {
    const a = this.assemblies.get(k);
    if (!a) return null;
    this.assemblies.delete(k);
    this.assemblyChars -= a.chars;
    return a;
  }
  /** A payload that cannot be completed: reported with the missing piece indexes. */
  _expire(k) {
    const a = this._dropAssembly(k);
    if (!a) return;
    this.counts.incomplete++;
    const missing = [];
    for (let i = 0; i < a.n; i++) if (!a.parts[i]) missing.push(i);
    try { this.onIncomplete?.({ room: a.room, roomId: a.roomId, land: a.land, first: a.m, count: a.n, missing }); } catch (err) { console.error('relay incomplete handler failed', err); }
  }

  _sweep() {
    const t = this.now();
    for (const [k, a] of [...this.assemblies]) if (t - a.at > this.L.assembleTimeoutMs) this._expire(k);
  }

  _deliver(room, landKey, tp, seq, parts, bytes, url, stranger = false) {
    let data;
    try { data = dec.decode(bytes); } catch { this.dropped.malformed++; return; }
    this.counts.delivered++;
    if (stranger) this.counts.strangers++;
    try {
      this.onMessage?.({ room: room.name, roomId: room.id, land: landKey, transport: tp, seq, parts, data, relay: url, stranger });
    } catch (err) { console.error('relay message handler failed', err); }
  }

  /** Read-only report: keys, rooms (ids only), relays, counts, drops, the proof of work. */
  stats() {
    const open = [...this.rooms.values()].filter((r) => r.open);
    return {
      provider: this.provider.name,
      usingReserve: this.provider.usingReserve(),
      relays: this.provider.relays(),
      land: this.land.pub, transport: this.transport.pub,
      rooms: [...this.rooms.keys()],
      openRooms: [...this.rooms.values()].filter((r) => r.open).map((r) => r.id),
      accepted: this.accepted.size,
      counts: { ...this.counts },
      dropped: { ...this.dropped },
      assembling: this.assemblies.size,
      // the site's difficulty, and per open room id the bits of the stamp this link holds
      work: {
        bits: this.L.workBits,
        held: Object.fromEntries(open.map((r) => [r.id, r.stamp ? r.stamp.bits : null])),
        last: this.lastWork ? { ...this.lastWork } : null,
      },
    };
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.sweep);
    ACTIVE.delete(this);
    this.provider.setFilter(null);
    this.provider.close();
  }
}

/**
 * The players' rooms of a World that several people share (client/tab-host.js), as that
 * World's module asks for them: → async ({WebSocket, genesis, me: {pub}, onChange, onMessage({data, land, stranger, transport}),
 * secret, url}) → {transport, secret, up, stats, join, leave, send, setAccepted, close}. One relay, the one at `url`, over a
 * socket of the class handed in, and no other. secret: this computer's transport key as it was kept, or null: a new one.
 * sign(pub, bytes): the player's signature; limits: siteWork(SITE).
 */
export function sharedRooms({ limits = {}, sign, solveWork: solver = null }) {
  return async ({ WebSocket, genesis, me, onChange, onMessage, secret, url }) => {
    const transport = secret === null ? await newTransportKey() : await transportKeyFrom(secret);
    const provider = relayProvider({ own: [url], reserve: [], WebSocket, timing: { openAgainMs: 45000, spreadMs: 0 } });
    const link = new RelayLink({ provider, genesis, land: { pub: me.pub, sign: (bytes) => sign(me.pub, bytes) }, transport, limits, windowPerTransport: true, solveWork: solver, onChange,
      onMessage: (m) => onMessage({ data: m.data, land: m.land, stranger: m.stranger, transport: m.transport }) });
    // joined to the others: the relay said so on this connection, and at most a moment ago (whom it is to pass on is said to it anew at each change)
    let heardAt = -Infinity;
    return {
      transport: transport.pub, secret: transport.secret,
      get up() { const r = provider.relays()[0]; if (r.state !== 'open') heardAt = -Infinity; else if (r.subscribed) heardAt = nowMs(); return nowMs() - heardAt < 5000; },
      get stats() { return link.stats(); },
      // messages for an open room that the relay refused for its pace, and that go again
      get waiting() { return provider.relays()[0].waiting; },
      join: (name, o) => link.join(name, o), leave: (name) => link.leave(name), send: (name, data) => link.send(name, data), setAccepted: (list) => link.setAccepted(list), close: () => link.close(),
    };
  };
}

export { isRoomId, RELAY_PROTO, WORK };
