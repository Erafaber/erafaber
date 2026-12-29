// The project on Cloudflare Workers: the static site (dist/, served by Cloudflare's static assets
// with dist/_headers, without running this script) plus one relay function at RELAY_PATH ("/relay"),
// on the same origin. The relay only passes messages between players: it RUNS RelayCore
// (sim/relay-proto.js, the same code as scripts/dev-relay.mjs), stores nothing (ephemeral events),
// decides nothing about the game and logs nothing. Decisions and sources: NOTES.md "Cloud relay";
// how to run, publish and roll back: cloud/README.md.
//
// Where connections meet: ONE Durable Object for the World (WorldRelay, named from the World's
// genesis id), so every socket of the World shares its rooms, its per-address budgets and the
// World-wide new-key ceiling. It accepts sockets with the STANDARD WebSocket API (ws.accept()), not
// the hibernation API: the object then stays in memory, with RelayCore's state (subscriptions,
// buckets, keys seen, recent ids), for as long as any socket is connected, and a quiet moment cannot
// reset the limits. What can still reset them (all from Cloudflare's side, none cheap to trigger):
// NOTES.md "Cloud relay".
//
// Requests the Worker sees (assets.run_worker_first lists RELAY_PATH; any other path reaches it only
// when no static file matches):
//   GET RELAY_PATH, Upgrade: websocket  -> the World's object (refused when the Origin is another site)
//   GET RELAY_PATH, Accept: application/nostr+json -> the NIP-11 document
//   anything else -> 404 / 426, with the headers of WORKER_HEADERS
// With the variable ERAFABER_TEST = "1" (only `wrangler dev --var ERAFABER_TEST:1`, never in
// cloud/wrangler.jsonc), also /__test/... : relays with given limits for test/cloud.test.js.
import { DurableObject } from 'cloudflare:workers';
import { schnorr } from '@noble/secp256k1';
import { RelayCore, RELAY_LIMITS, bucket, take } from '../sim/relay-proto.js';
import { genesisId } from '../sim/chain.js';
// the SAME configuration the page loads (dist/site-config.js, written by scripts/build-site.mjs; an
// alias of cloud/wrangler.jsonc): the genesis constants, the proof-of-work difficulty and the open
// rooms come from it, so the relay and the page agree
import { SITE } from 'erafaber-site-config';
import { RELAY_PATH, CLOUD, cloudLimits, worldOpenRooms, siteBits, sourceOf, prefixOf, clientAddress, WORKER_HEADERS } from './relay-config.js';

const schnorrVerify = async (sig, msg, pub) => {
  try { return (await schnorr.verifyAsync(sig, msg, pub)) === true; } catch { return false; }
};

let worldConfig = null;
/** {gid, limits} of the World, from the site configuration (computed once per isolate). */
function world() {
  if (!worldConfig) {
    worldConfig = (async () => {
      const gid = await genesisId({ ...SITE.genesis, name: 'world' });
      const limits = cloudLimits({ genesis: gid, bits: siteBits(SITE), openRooms: await worldOpenRooms(SITE, gid) });
      return { gid, limits };
    })();
    worldConfig.catch(() => { worldConfig = null; });
  }
  return worldConfig;
}

const text = (status, body, extra = {}) => new Response(body, { status, headers: { ...WORKER_HEADERS, 'Content-Type': 'text/plain; charset=utf-8', ...extra } });
const json = (status, body, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...WORKER_HEADERS, 'Content-Type': 'application/json', ...extra } });
const testMode = (env) => env.ERAFABER_TEST === '1';
const TEST_NAME = /^[A-Za-z0-9_-]{1,64}$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === RELAY_PATH) return relayRequest(request, env, url, 'world', null);
    if (testMode(env) && url.pathname.startsWith('/__test/')) return testRequest(request, env, url);
    return text(404, 'not found\n');
  },
};

/** The World's object (kind 'world'), or a test relay's (kind 'test', test mode only). */
async function stub(env, kind, name) {
  const id = kind === 'world' ? env.WORLD_RELAY.idFromName(`world:${(await world()).gid}`) : env.WORLD_RELAY.idFromName(`test:${name}`);
  return env.WORLD_RELAY.get(id);
}

async function relayRequest(request, env, url, kind, name) {
  if (request.method !== 'GET') return text(405, 'method not allowed\n', { Allow: 'GET' });
  if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
    if (/application\/nostr\+json/.test(request.headers.get('Accept') || '')) {
      const limits = kind === 'world' ? (await world()).limits : RELAY_LIMITS;
      const info = new RelayCore({ schnorrVerify, now: () => Date.now(), limits }).info('erafaber relay');
      return json(200, info, { 'Content-Type': 'application/nostr+json', 'Access-Control-Allow-Origin': '*' });
    }
    return text(426, 'This is a relay: connect with a WebSocket.\n', { Upgrade: 'websocket' });
  }
  // a browser on another site cannot use its visitors as our clients; other programs send no Origin
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return text(403, 'forbidden: another site\n');
  // only what the object needs crosses: the upgrade, which World, and the source (never the address itself)
  const address = clientAddress(request.headers);
  const headers = new Headers({ Upgrade: 'websocket', 'X-Erafaber-Source': sourceOf(address), 'X-Erafaber-Prefix': prefixOf(address) || '', 'X-Erafaber-Kind': kind });
  return (await stub(env, kind, name)).fetch(new Request('https://relay.internal/connect', { headers }));
}

/** Test controls (ERAFABER_TEST = "1" only): see cloud/test/relay-fixture.mjs. */
async function testRequest(request, env, url) {
  const parts = url.pathname.split('/').filter(Boolean);   // ['__test', what, name, action?]
  const [, what, name, action = ''] = parts;
  if (what === 'relay' && TEST_NAME.test(name || '') && parts.length === 3) return relayRequest(request, env, url, 'test', name);
  if (what === 'world' && TEST_NAME.test(name || '') && parts.length <= 4) {
    const kind = name === 'world' ? 'world' : 'test';
    if (kind === 'world' && action !== 'state') return text(403, 'the World relay is configured by the site, not by tests\n');
    const s = await stub(env, kind, name);
    return s.fetch(new Request(`https://relay.internal/control/${action}`, { method: request.method, body: request.method === 'POST' ? await request.text() : undefined, headers: { 'X-Erafaber-Kind': kind } }));
  }
  return text(404, 'not found\n');
}

/**
 * The relay of one World: RelayCore plus the Worker's own bounds (CLOUD): connections in total, per
 * source and per IPv6 /48, new connections per source, frames waiting per connection and in total,
 * frames sent and not yet read per connection; when full, idle places are reclaimed.
 */
export class WorldRelay extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.test = testMode(env);
    this.core = null;
    this.bounds = { ...CLOUD };
    this.conns = new Map();         // live server socket -> {id, source, prefix, pending, openedAt, core, held}
    // sockets the relay closed itself that may still hold frames the client has not read: workerd
    // keeps those frames until the client reads them or the connection ends, and offers no way to
    // abort a socket (NOTES.md "Cloud relay"), so such a socket keeps its place (perSource, perPrefix,
    // maxConnections) until its close/error event arrives or its bufferedAmount is seen at 0
    this.closing = new Map();       // server socket -> the same record
    this.perSource = new Map();     // source -> places held (live and closing)
    this.perPrefix = new Map();     // IPv6 /48 -> places held (live and closing)
    this.unreadBytes = 0;           // sum of `held` (the last bufferedAmount read) over live and closing sockets
    this.stats = { reclaimed: 0, unread: 0, slow: 0, released: 0 };
    this.connects = new Map();      // source -> new-connection bucket (least recently used first)
    this.pendingTotal = 0;
    this.opts = { delayMs: 0, refuse: null };   // test relays only (as scripts/dev-relay.mjs)
    this.closedForTest = false;
  }

  async _core(kind) {
    if (!this.core) {
      const limits = kind === 'world' ? (await world()).limits : {};
      if (!this.core) this.core = new RelayCore({ schnorrVerify, now: () => Date.now(), limits });
    }
    return this.core;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const kind = request.headers.get('X-Erafaber-Kind') === 'test' ? 'test' : 'world';
    if (kind === 'test' && !this.test) return text(404, 'not found\n');
    if (url.pathname.startsWith('/control/')) return this.control(url.pathname.slice('/control/'.length), request, kind);
    if (url.pathname !== '/connect') return text(404, 'not found\n');
    if (this.closedForTest) return text(503, 'closed\n');
    const core = await this._core(kind);
    const source = request.headers.get('X-Erafaber-Source') || 'unknown';
    const prefix = request.headers.get('X-Erafaber-Prefix') || null;
    const now = Date.now();
    if (this.closing.size) this._refresh();   // closing sockets whose frames are gone give their places back
    if ((this.perSource.get(source) || 0) >= this.bounds.maxConnectionsPerSource) return text(429, 'too many connections from this address\n', { 'Retry-After': '30' });
    if (prefix && (this.perPrefix.get(prefix) || 0) >= this.bounds.maxConnectionsPerPrefix) return text(429, 'too many connections from this network\n', { 'Retry-After': '30' });
    let b = this.connects.get(source);
    if (b) this.connects.delete(source);
    else {
      b = bucket(this.bounds.connectBurst, this.bounds.connectPerSecond, now);
      if (this.connects.size >= this.bounds.maxSourceTracked) this.connects.delete(this.connects.keys().next().value);
    }
    this.connects.set(source, b);
    if (!take(b, 1, now)) return text(429, 'too many new connections from this address\n', { 'Retry-After': '10' });
    if (this._places() >= this.bounds.maxConnections && !this._reclaim(now)) return text(503, 'relay full\n', { 'Retry-After': '30' });

    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    const opts = this.opts;
    const c = { id: null, source, prefix, pending: 0, openedAt: now, core, held: 0 };
    // what the object has sent and the client has not read (bufferedAmount) is bounded per socket
    // (maxBufferedBytes) and over all sockets, live and closing (maxUnreadTotal): a socket always gets
    // a frame that leaves it at most unreadAlways unread, so one that reads keeps receiving whatever
    // the others hold; beyond that only while the total allows. A socket refused a frame is closed.
    const out = (t) => {
      if (!this.conns.has(server)) return;
      const len = this._bytes(t);
      const own = this._held(server, c);
      if (own + len > this.bounds.maxBufferedBytes) { this.stats.unread++; this._drop(server, 1008, 'not reading'); return; }
      if (own + len > this.bounds.unreadAlways && this.unreadBytes + len > this.bounds.maxUnreadTotal) {
        this._refresh();       // `held` of the others only ever overestimates (they drain); read them now
        if (this.unreadBytes + len > this.bounds.maxUnreadTotal) { this.stats.slow++; this._drop(server, 1008, 'not reading: relay busy'); return; }
      }
      try { server.send(t); } catch { /* gone */ }
      this._held(server, c);
    };
    const send = (t) => { if (opts.delayMs > 0) setTimeout(() => out(t), opts.delayMs); else out(t); };
    c.send = send;   // for an entry that extends this class: what it sends keeps the same bounds
    // RelayCore closes a connection that sends too many invalid events (after telling it why)
    c.id = core.open(send, () => this._drop(server, 1008, 'too many invalid events', opts.delayMs > 0 ? opts.delayMs + 50 : 0), { source });
    this.conns.set(server, c);
    this.perSource.set(source, (this.perSource.get(source) || 0) + 1);
    if (prefix) this.perPrefix.set(prefix, (this.perPrefix.get(prefix) || 0) + 1);
    server.addEventListener('message', (e) => this._message(server, c, e.data));
    server.addEventListener('close', () => this._release(server));
    server.addEventListener('error', () => this._release(server));
    return new Response(null, { status: 101, webSocket: client });
  }

  _message(server, c, data) {
    if (!this.conns.has(server)) return;
    if (typeof data !== 'string') { c.core.receive(c.id, data); return; }   // the core answers: binary frames are not supported
    const size = data.length;
    if (c.pending + size > this.bounds.maxPendingBytes || this.pendingTotal + size > this.bounds.maxPendingTotal) {
      // an honest link never gets here (it paces itself); the frames are not held
      try { server.send(JSON.stringify(['NOTICE', 'rate-limited: too many messages waiting on this connection'])); } catch { /* gone */ }
      this._drop(server, 1008, 'too many messages waiting');
      return;
    }
    if (this.opts.refuse && /^\s*\[\s*"EVENT"/.test(data)) {
      try {
        const m = JSON.parse(data);
        if (Array.isArray(m) && m[0] === 'EVENT') { server.send(JSON.stringify(['OK', m[1]?.id ?? '', false, this.opts.refuse])); return; }
      } catch { /* the core answers */ }
    }
    c.pending += size;
    this.pendingTotal += size;
    c.core.receive(c.id, data).finally(() => { c.pending -= size; this.pendingTotal -= size; });
  }

  /** Places held: live sockets and closing sockets that may still hold unread frames. */
  _places() { return this.conns.size + this.closing.size; }

  /** UTF-8 length of a frame (a broadcast sends the same string to every subscriber: computed once). */
  _bytes(t) {
    if (t !== this.lastFrame) { this.lastFrame = t; this.lastFrameBytes = typeof t === 'string' ? new TextEncoder().encode(t).length : (t.byteLength || 0); }
    return this.lastFrameBytes;
  }

  /** Reads a socket's bufferedAmount into its record and the total. → the amount. */
  _held(server, c) {
    let b = 0;
    try { b = server.bufferedAmount || 0; } catch { b = 0; }
    this.unreadBytes += b - c.held;
    c.held = b;
    return b;
  }

  /** Reads every socket's bufferedAmount; a closing socket with nothing left unread gives its place back. */
  _refresh() {
    for (const [server, c] of this.conns) this._held(server, c);
    for (const [server, c] of [...this.closing]) {
      if (this._held(server, c) === 0 && c.closeSent) { this.stats.released++; this._release(server); }
    }
  }

  /**
   * The relay closes a live socket: it gets nothing more and what it sends is ignored (RelayCore
   * forgets it now), but it keeps its place until what it holds unread is gone (_release).
   */
  _drop(server, code, reason, delayMs = 0) {
    const c = this.conns.get(server);
    if (!c) return;
    this.conns.delete(server);
    c.core.closed(c.id);
    this.closing.set(server, c);
    const go = () => {
      try { server.close(code, reason); } catch { /* gone */ }
      c.closeSent = true;
      if (this.closing.has(server) && this._held(server, c) === 0) this._release(server);
    };
    if (delayMs > 0) setTimeout(go, delayMs); else go();
  }

  /** A socket's place is free: its close/error event arrived, or nothing it was sent waits unread any more. */
  _release(server) {
    let c = this.conns.get(server);
    if (c) { this.conns.delete(server); c.core.closed(c.id); }
    else { c = this.closing.get(server); if (!c) return; this.closing.delete(server); }
    this.unreadBytes -= c.held;
    c.held = 0;
    const n = (this.perSource.get(c.source) || 1) - 1;
    if (n > 0) this.perSource.set(c.source, n); else this.perSource.delete(c.source);
    if (c.prefix) {
      const m = (this.perPrefix.get(c.prefix) || 1) - 1;
      if (m > 0) this.perPrefix.set(c.prefix, m); else this.perPrefix.delete(c.prefix);
    }
  }

  /**
   * The relay is full: frees the place of the connection that holds it for the least (CLOUD
   * reclaimUnsubscribedMs, reclaimIdleMs). → true when a place was freed. Holding a place therefore
   * costs an accepted event at least every reclaimIdleMs, not nothing.
   */
  _reclaim(now) {
    this._refresh();
    if (this._places() < this.bounds.maxConnections) return true;
    let best = null, bestRank = null;
    for (const [server, c] of this.conns) {
      const a = c.core.activity(c.id);
      if (!a) continue;
      if (c.held > 0) continue;   // closing it would not free its place (it keeps it while it holds unread frames)
      let rank;
      if (a.subscriptions === 0) {
        if (now - c.openedAt < this.bounds.reclaimUnsubscribedMs) continue;
        rank = [0, c.openedAt];
      } else {
        const last = Math.max(a.lastAccepted ?? 0, c.openedAt);
        if (now - last < this.bounds.reclaimIdleMs) continue;
        rank = [1, last];
      }
      if (!bestRank || rank[0] < bestRank[0] || (rank[0] === bestRank[0] && rank[1] < bestRank[1])) { best = server; bestRank = rank; }
    }
    if (!best) return false;
    this.stats.reclaimed++;
    this._drop(best, 1013, 'relay full: idle connection reclaimed');
    return this._places() < this.bounds.maxConnections;
  }

  _closeAll(code, reason) {
    for (const server of [...this.conns.keys()]) this._drop(server, code, reason);
  }

  /** Test controls (test relays; the World's object answers `state` only). */
  async control(action, request, kind) {
    if (!this.test) return text(404, 'not found\n');
    if (action === 'state') {
      this._refresh();
      const core = kind === 'world' ? await this._core(kind) : this.core;
      return json(200, {
        counts: core ? core.counts : null,
        authors: core ? [...core.authors.keys()] : [],
        sources: core ? [...core.sources.keys()] : [],
        sourceChecks: core ? [...core.sourceChecks.keys()] : [],
        openKeys: core ? core.openKeys.size : 0,
        connections: this.conns.size,
        closing: this.closing.size,
        places: this._places(),
        unreadBytes: this.unreadBytes,
        holders: [...[...this.conns.values()].map((c) => ({ source: c.source, held: c.held, closing: false })), ...[...this.closing.values()].map((c) => ({ source: c.source, held: c.held, closing: true }))],
        perSource: Object.fromEntries(this.perSource),
        perPrefix: Object.fromEntries(this.perPrefix),
        stats: this.stats,
        limits: core ? core.L : null,
        bounds: this.bounds,
      });
    }
    if (kind !== 'test' || request.method !== 'POST') return text(405, 'method not allowed\n');
    if (action === '') {           // (re)configure: a fresh relay with these limits
      let cfg;
      try { cfg = JSON.parse(await request.text() || '{}'); } catch { return text(400, 'bad json\n'); }
      this._closeAll(1012, 'relay restarted');
      try {
        this.core = new RelayCore({ schnorrVerify, now: () => Date.now(), limits: cfg.limits || {} });
      } catch (err) {
        this.core = null;
        return text(400, `${err.message}\n`);
      }
      this.bounds = { ...CLOUD, ...(cfg.bounds || {}) };
      this.connects.clear();
      this.opts.delayMs = Number(cfg.delayMs) || 0;
      this.opts.refuse = typeof cfg.refuse === 'string' ? cfg.refuse : null;
      this.closedForTest = false;
      return json(200, { ok: true });
    }
    if (action === 'drop') { this._closeAll(1012, 'dropped'); return json(200, { ok: true }); }
    if (action === 'close') { this._closeAll(1001, 'relay closed'); this.closedForTest = true; this.core = null; return json(200, { ok: true }); }
    return text(404, 'not found\n');
  }
}
