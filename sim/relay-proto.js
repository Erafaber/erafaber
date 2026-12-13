// The relay protocol: the small subset of the Nostr relay protocol (NIP-01) that every message
// between tabs travels through (docs/plan/stage2.md "Transports", RelayLink; NOTES.md "Relay link").
// Portable: no Node, no DOM; SHA-256 through WebCrypto. Shared by the page's link
// (client/relay-link.js), the local relay (scripts/dev-relay.mjs, through RelayCore), the
// measurement (scripts/measure-relays.mjs), the tests and the relay function on Cloudflare (cloud/worker.js).
//
// The subset, checked against the NIP-01 text (nostr-protocol/nips, fetched 2026-12-13):
//   client → relay  ["EVENT", event]  ["REQ", subId, filter...]  ["CLOSE", subId]
//   relay → client  ["EVENT", subId, event]  ["OK", id, bool, "prefix: text"]  ["EOSE", subId]
//                   ["CLOSED", subId, "prefix: text"]  ["NOTICE", text]
//   event  {id, pubkey, created_at, kind, tags, content, sig}: id = SHA-256 of the UTF-8 text
//          [0, pubkey, created_at, kind, tags, content] with only \n \" \\ \r \t \b \f escaped,
//          sig = BIP-340 Schnorr over secp256k1 of the 32 id bytes by `pubkey` (x-only, 32 bytes).
//   filter {ids, authors, kinds, "#<letter>", since, until, limit}: lists are ORs, fields ANDs,
//          filters of one REQ ORs; an empty list matches nothing.
// What this game uses of it: one ephemeral kind (20000 <= kind < 30000: relays do not store the
// events), one single-letter tag holding the room id (single-letter tags are the ones relays
// index), subscriptions with `authors` (the transport keys the caller accepts), `kinds`, the room
// tag and `limit: 0` (nothing stored is asked for). Not used: AUTH (NIP-42; a relay that requires
// it refuses us and is counted as refusing), protected events (NIP-70), NIP-13 proof of work (the
// game's own proof of work, sim/relay-work.js, rides in a ["pow", ...] tag of open-room events and
// is not NIP-13's: relays that do not know it simply carry the tag), COUNT.

import { WORK, checkStamp } from './relay-work.js';

export const RELAY_PROTO = Object.freeze({
  VERSION: 1,
  // Ephemeral (NIP-01: 20000 <= n < 30000) and in no NIP's list of kinds (README, 2026-12-13:
  // 21059, 22242, 23194, 23195, 24133, 24242, 27235, 28934-28936 are taken).
  KIND: 25910,
  // The room tag: ["x", <room id>]. A single letter, so relays index it and `#x` filters work.
  TAG: 'x',
  // Payload bytes carried by one event. Sealed (+28 bytes), with its signed header (~560 bytes)
  // and base64 (x 4/3), one event is about 22.8 KB of content and 23.3 KB on the wire: under the
  // 32 KiB that the smallest common relay limits allow (NIP-11 max_message_length / content).
  PIECE_BYTES: 16384,
  // The largest payload one send() may carry, split in pieces and reassembled by the receiver
  // (4 MiB = 256 events; a newcomer's snapshot of the 24-land World is about 1.4 MB = 86 events).
  MAX_PAYLOAD_BYTES: 4 * 1024 * 1024,
  MAX_CONTENT_CHARS: 32768,         // an event's content the link accepts
  // created_at (and the signed time inside) may be this far in the past / future of our clock.
  MAX_AGE_S: 300,
  MAX_FUTURE_S: 120,
  MAX_PARTS: 256,                   // MAX_PAYLOAD_BYTES / PIECE_BYTES
});

/** What a relay that speaks the subset enforces (RelayCore defaults, scripts/dev-relay.mjs). */
export const RELAY_LIMITS = Object.freeze({
  maxMessageBytes: 65536,           // one client message (NIP-11 max_message_length)
  maxContentChars: 32768,           // NIP-11 max_content_length
  maxEventTags: 16,
  maxSubscriptions: 20,             // per connection
  maxFilters: 10,                   // per REQ
  maxFilterValues: 1000,            // per list in a filter (authors, kinds, #x, ids)
  maxSubIdLength: 64,
  createdAtPastS: 600,              // NIP-11 created_at_lower_limit
  createdAtFutureS: 300,            // NIP-11 created_at_upper_limit
  msgBurst: 400, msgPerSecond: 100,                  // every message, per connection
  // EVENTs and their bytes, per author (transport key): charged only once the signature verified,
  // so nobody can spend another key's budget by naming it in unsigned junk
  eventBurst: 300, eventPerSecond: 60,
  bytesBurst: 8 * 1024 * 1024, bytesPerSecond: 2 * 1024 * 1024,
  // EVENTs and their bytes, per connection, charged BEFORE the signature check: bounds the work a
  // connection can cause (sourceEvent* below: the same per address, set by the cloud relay)
  connEventBurst: 300, connEventPerSecond: 60,
  connBytesBurst: 8 * 1024 * 1024, connBytesPerSecond: 2 * 1024 * 1024,
  // the same per SOURCE (every connection of one address together), charged with the connection's:
  // a relay that lets one address open several connections bounds the checking that address can
  // cause (the cloud relay, cloud/relay-config.js). null: off (the dev relay: one bucket per connection)
  sourceEventBurst: null, sourceEventPerSecond: null,
  sourceBytesBurst: null, sourceBytesPerSecond: null,
  // a connection whose events fail the signature check this often is told why and closed
  maxBadEvents: 20,
  maxAuthors: 50000,                // author buckets kept (least recently used evicted)
  ephemeralOnly: true,              // only kinds 20000-29999
  kinds: null,                      // null: every ephemeral kind; or a list (the project's relay: [KIND])
  recentIds: 20000,                 // ids remembered for 'duplicate'
  // OPEN-ROOM events (they carry the game's proof of work, a ["pow", ...] tag, or are tagged with a
  // room listed in openRooms), per SOURCE: the caller of open() names the source (the dev relay: the
  // socket's address; the cloud relay: the client's address, delivery cloud-relay), so several
  // connections from one address share one budget. Charged before the signature check.
  openBurst: 20, openPerSecond: 2,
  maxSources: 50000,                // source buckets kept (least recently used evicted)
  openRooms: null,                  // null, or room ids whose events must carry valid work
  // null, or {genesis, bits}: the relay checks the work of open-room events itself (one hash) and
  // refuses it below `bits` ("pow: ..."), as the receiving tabs do; null: the tabs check it alone
  work: null,
  // A WORLD-WIDE ceiling on open-room events from transport keys not seen in an open room of this
  // World before (one RelayCore = one World: the cloud relay runs one per World), whatever their
  // sources: a per-source limit alone does not stop someone holding many addresses from bringing in
  // key after key. It REQUIRES `work`: a stamp is bound to its transport key (sim/relay-work.js
  // checkStamp hashes ev.pubkey, and the signature check below proves that key signed), so each unit
  // of this ceiling costs an attacker one search; without the relay checking work a new key costs
  // nothing and the ceiling would let anyone lock newcomers out for free, so the constructor refuses
  // it. Charged only for events whose work and signature verified, so junk cannot spend it.
  // There is deliberately NO per-event World ceiling: the relay has no per-stranger-key budget like
  // the tabs, so one key with one stamp could spend such a ceiling from many addresses and lock every
  // newcomer out (docs/plan/stage2.md, cloud-relay). null: off. {burst, perSecond}:
  worldNewKeys: null,
  openKeys: 50000,                  // transport keys remembered as seen in open rooms (least recently used evicted)
});

const HEX64 = /^[0-9a-f]{64}$/;
const HEX128 = /^[0-9a-f]{128}$/;
const enc = new TextEncoder();

export const isHex64 = (s) => typeof s === 'string' && HEX64.test(s);
export const isRoomId = isHex64;
export const isEphemeralKind = (k) => Number.isInteger(k) && k >= 20000 && k < 30000;

export function toHex(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0');
  return s;
}
export function fromHex(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
export async function sha256(bytes) {
  return new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', typeof bytes === 'string' ? enc.encode(bytes) : bytes));
}
export const sha256Hex = async (data) => toHex(await sha256(data));
export const utf8Length = (s) => enc.encode(s).length;

// ---------- rate buckets ----------

/** A token bucket: `burst` tokens, refilled at `perSecond`. now() in ms. */
export function bucket(burst, perSecond, now) {
  return { tokens: burst, burst, perSecond, at: now };
}
/** Takes n tokens if there are; false (and nothing taken) otherwise. */
export function take(b, n, now) {
  b.tokens = Math.min(b.burst, b.tokens + (Math.max(0, now - b.at) / 1000) * b.perSecond);
  b.at = now;
  if (b.tokens < n) return false;
  b.tokens -= n;
  return true;
}
/** Milliseconds until n tokens are there (0: now). n larger than the burst waits for a full bucket. */
export function waitFor(b, n, now) {
  const have = Math.min(b.burst, b.tokens + (Math.max(0, now - b.at) / 1000) * b.perSecond);
  const need = Math.min(n, b.burst) - have;
  return need <= 0 ? 0 : Math.ceil((need / b.perSecond) * 1000);
}

// ---------- events ----------

// NIP-01: "The following characters in the content field must be escaped as shown, and all other
// characters must be included verbatim". JSON.stringify would also escape other control
// characters (\u0001...) and lone surrogates, so the serialization is written out here.
const ESC = { '\n': '\\n', '"': '\\"', '\\': '\\\\', '\r': '\\r', '\t': '\\t', '\b': '\\b', '\f': '\\f' };
const nostrString = (s) => `"${s.replace(/[\n"\\\r\t\b\f]/g, (c) => ESC[c])}"`;

/** The text whose SHA-256 is the event id (NIP-01). */
export function eventSerialization(ev) {
  const tags = `[${ev.tags.map((t) => `[${t.map(nostrString).join(',')}]`).join(',')}]`;
  return `[0,${nostrString(ev.pubkey)},${ev.created_at},${ev.kind},${tags},${nostrString(ev.content)}]`;
}
export const eventIdBytes = (ev) => sha256(eventSerialization(ev));

const wellFormed = (s) => (typeof s.isWellFormed === 'function' ? s.isWellFormed() : !/[\ud800-\udfff]/.test(s.replace(/[\ud800-\udbff][\udc00-\udfff]/g, '')));

/** null when `ev` has the shape of a NIP-01 event (signature and id not checked), else the problem. */
export function eventShapeProblem(ev, { maxContentChars = Infinity, maxTags = Infinity } = {}) {
  if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return 'not an object';
  if (!isHex64(ev.id)) return 'bad id';
  if (!isHex64(ev.pubkey)) return 'bad pubkey';
  if (!Number.isSafeInteger(ev.created_at) || ev.created_at < 0) return 'bad created_at';
  if (!Number.isInteger(ev.kind) || ev.kind < 0 || ev.kind > 65535) return 'bad kind';
  if (typeof ev.sig !== 'string' || !HEX128.test(ev.sig)) return 'bad sig';
  if (typeof ev.content !== 'string' || !wellFormed(ev.content)) return 'bad content';
  if (ev.content.length > maxContentChars) return 'content too large';
  if (!Array.isArray(ev.tags) || ev.tags.length > maxTags) return 'bad tags';
  for (const t of ev.tags) {
    if (!Array.isArray(t) || t.length === 0 || t.length > 16) return 'bad tag';
    for (const v of t) if (typeof v !== 'string' || v.length > 1024 || !wellFormed(v)) return 'bad tag';
  }
  return null;
}
/** The seven NIP-01 fields only (anything else a relay or client added is dropped). */
export const plainEvent = (ev) => ({ id: ev.id, pubkey: ev.pubkey, created_at: ev.created_at, kind: ev.kind, tags: ev.tags, content: ev.content, sig: ev.sig });

/** The first value of the first `name` tag, or null. */
export function tagValue(ev, name) {
  for (const t of ev.tags) if (t[0] === name && typeof t[1] === 'string') return t[1];
  return null;
}

/**
 * Full check of an event: shape, id = hash of its serialization, Schnorr signature.
 * schnorrVerify(sigBytes, idBytes, pubBytes) → Promise<boolean> (client/relay-crypto.js gives one).
 */
export async function verifyEvent(ev, schnorrVerify, opts) {
  if (eventShapeProblem(ev, opts)) return false;
  try {
    const id = await eventIdBytes(ev);
    if (toHex(id) !== ev.id) return false;
    return (await schnorrVerify(fromHex(ev.sig), id, fromHex(ev.pubkey))) === true;
  } catch {
    return false;
  }
}

// ---------- filters ----------

const FILTER_KEYS = new Set(['ids', 'authors', 'kinds', 'since', 'until', 'limit']);

/** null when `f` is a filter of the subset (NIP-01), else the problem (for a CLOSED message). */
export function filterProblem(f, { maxValues = RELAY_LIMITS.maxFilterValues } = {}) {
  if (!f || typeof f !== 'object' || Array.isArray(f)) return 'invalid: a filter must be an object';
  for (const [k, v] of Object.entries(f)) {
    if (/^#[a-zA-Z]$/.test(k)) {
      if (!Array.isArray(v) || v.length > maxValues || v.some((x) => typeof x !== 'string' || x.length > 1024)) return `invalid: bad ${k}`;
      if ((k === '#e' || k === '#p') && !v.every(isHex64)) return `invalid: bad ${k}`;
      continue;
    }
    if (!FILTER_KEYS.has(k)) return 'unsupported: filter contains unknown elements';
    if (k === 'ids' || k === 'authors') {
      if (!Array.isArray(v) || v.length > maxValues || !v.every(isHex64)) return `invalid: bad ${k}`;
    } else if (k === 'kinds') {
      if (!Array.isArray(v) || v.length > maxValues || !v.every((x) => Number.isInteger(x) && x >= 0 && x <= 65535)) return 'invalid: bad kinds';
    } else if (!Number.isSafeInteger(v) || v < 0) return `invalid: bad ${k}`;
  }
  return null;
}

/** Whether the event passes the filter (NIP-01). */
export function matchFilter(ev, f) {
  if (f.ids && !f.ids.includes(ev.id)) return false;
  if (f.authors && !f.authors.includes(ev.pubkey)) return false;
  if (f.kinds && !f.kinds.includes(ev.kind)) return false;
  if (f.since !== undefined && ev.created_at < f.since) return false;
  if (f.until !== undefined && ev.created_at > f.until) return false;
  for (const k in f) {
    if (k[0] !== '#' || k.length !== 2) continue;
    const want = f[k];
    if (!ev.tags.some((t) => t[0] === k[1] && want.includes(t[1]))) return false;
  }
  return true;
}
export const matchAny = (ev, filters) => filters.some((f) => matchFilter(ev, f));

// ---------- a relay ----------

/**
 * The relay side of the subset, without the socket: scripts/dev-relay.mjs puts it behind a
 * WebSocket server, the relay function on Cloudflare (cloud/worker.js) behind a Durable Object.
 * Ephemeral: nothing is stored, a REQ is answered with EOSE at once and then gets the matching
 * events that arrive while it is open, the sender's own subscriptions included (so a client sees
 * its echo). Every EVENT is answered with OK.
 *
 * One RelayCore is one World: its limits.worldNewKeys ceiling counts every connection and source of
 * it together (it needs limits.work: the constructor refuses it without).
 *
 *   const core = new RelayCore({ schnorrVerify, now, limits })   // now(): ms, from the caller
 *   const c = core.open(send(text), close?, {source?}) // a connection; send delivers a text frame
 *                                          // to it, close() ends it (an abusive connection); source
 *                                          // names where it comes from (its address)
 *   await core.receive(c, text)            // a text frame from it (frames of one connection are
 *                                          // handled in order)
 *   core.closed(c)
 */
export class RelayCore {
  constructor({ schnorrVerify, now, limits = {}, log = null }) {
    if (typeof schnorrVerify !== 'function') throw new Error('RelayCore: schnorrVerify is required');
    if (typeof now !== 'function') throw new Error('RelayCore: now() is required (no wall clock under sim/)');
    this.verify = schnorrVerify;
    this.now = now;
    this.L = { ...RELAY_LIMITS, ...limits };
    if (this.L.worldNewKeys && !this.L.work) throw new Error('RelayCore: limits.worldNewKeys needs limits.work (without the relay checking work a new key costs nothing)');
    this.log = log;
    this.conns = new Map();
    this.next = 1;
    this.recent = new Map();      // event id -> true (insertion order: oldest first)
    this.authors = new Map();     // pubkey -> {events, bytes} buckets
    this.sources = new Map();     // source -> open-room events bucket (least recently used first)
    this.sourceChecks = new Map(); // source -> {events, bytes} buckets of every event (limits.sourceEvent*; least recently used first)
    this.openKeys = new Map();    // transport keys seen in open rooms (least recently used first)
    const t = now();
    this.newKeys = this.L.worldNewKeys ? bucket(this.L.worldNewKeys.burst, this.L.worldNewKeys.perSecond, t) : null;
    this.counts = { events: 0, accepted: 0, refused: 0, duplicates: 0, delivered: 0, reqs: 0, closedSubs: 0, notices: 0, badSig: 0, kicked: 0, open: 0, noWork: 0, openLimited: 0,
      newKeysLimited: 0 };
  }

  /**
   * A connection. source: who it comes from, for the per-source budget of open-room events (the
   * client's address; connections with the same source share it). Default: the connection alone.
   */
  open(send, close = null, { source = null } = {}) {
    const id = this.next++;
    const now = this.now();
    this.conns.set(id, {
      id, send, close, subs: new Map(), source: typeof source === 'string' && source ? source : `conn:${id}`, msgs: bucket(this.L.msgBurst, this.L.msgPerSecond, now), chain: Promise.resolve(),
      events: bucket(this.L.connEventBurst, this.L.connEventPerSecond, now), bytes: bucket(this.L.connBytesBurst, this.L.connBytesPerSecond, now), bad: 0,
    });
    return id;
  }

  closed(id) { this.conns.delete(id); }

  /** What a host needs to know of a connection to reclaim idle places: {subscriptions, lastAccepted (ms or null)}, or null. */
  activity(id) {
    const c = this.conns.get(id);
    return c ? { subscriptions: c.subs.size, lastAccepted: c.lastAccepted ?? null } : null;
  }

  /** Handles one text frame; the returned promise settles when it is handled. */
  receive(id, text) {
    const c = this.conns.get(id);
    if (!c) return Promise.resolve();
    c.chain = c.chain.then(() => this._handle(c, text)).catch((err) => this.log?.(`relay: ${err?.message || err}`));
    return c.chain;
  }

  _out(c, msg) {
    if (!this.conns.has(c.id)) return;
    try { c.send(JSON.stringify(msg)); } catch { /* the socket went away */ }
  }
  _notice(c, text) { this.counts.notices++; this._out(c, ['NOTICE', text]); }
  _kick(c, text) {
    this._notice(c, text);
    this.counts.kicked++;
    this.conns.delete(c.id);
    try { c.close?.(); } catch { /* gone */ }
  }

  async _handle(c, text) {
    if (!this.conns.has(c.id)) return;   // closed (kicked) while frames were waiting
    if (typeof text !== 'string') return this._notice(c, 'invalid: binary frames are not supported');
    const now = this.now();
    if (utf8Length(text) > this.L.maxMessageBytes) return this._notice(c, `invalid: message larger than ${this.L.maxMessageBytes} bytes`);
    if (!take(c.msgs, 1, now)) return this._notice(c, 'rate-limited: too many messages');
    let m;
    try { m = JSON.parse(text); } catch { return this._notice(c, 'invalid: not JSON'); }
    if (!Array.isArray(m) || typeof m[0] !== 'string') return this._notice(c, 'invalid: not a relay message');
    switch (m[0]) {
      case 'EVENT': return this._event(c, m[1], text.length);
      case 'REQ': return this._req(c, m);
      case 'CLOSE': if (typeof m[1] === 'string') c.subs.delete(m[1]); return;
      default: return this._notice(c, `invalid: unknown message type ${String(m[0]).slice(0, 16)}`);
    }
  }

  async _event(c, ev, bytes) {
    this.counts.events++;
    const id = ev && typeof ev === 'object' && isHex64(ev.id) ? ev.id : '';
    const refuse = (reason, params) => {
      this.counts.refused++;
      this._out(c, params === undefined ? ['OK', id, false, reason] : ['OK', id, false, reason, params]);
    };
    const shape = eventShapeProblem(ev, { maxContentChars: this.L.maxContentChars, maxTags: this.L.maxEventTags });
    if (shape) return refuse(`invalid: ${shape}`);
    if (this.L.ephemeralOnly && !isEphemeralKind(ev.kind)) return refuse('blocked: only ephemeral events (kinds 20000-29999) are relayed');
    if (this.L.kinds && !this.L.kinds.includes(ev.kind)) return refuse('blocked: kind not relayed here');
    const nowS = Math.floor(this.now() / 1000);
    if (ev.created_at < nowS - this.L.createdAtPastS || ev.created_at > nowS + this.L.createdAtFutureS) return refuse('invalid: created_at too far from the current time');
    if (this.recent.has(ev.id)) { this.counts.duplicates++; return this._out(c, ['OK', id, true, 'duplicate: already have this event']); }
    const now = this.now();
    // the connection pays for the check before it runs (whatever key the event names)
    if (!take(c.events, 1, now)) return refuse('rate-limited: too many events on this connection', String(Math.max(100, waitFor(c.events, 1, now))));
    if (!take(c.bytes, bytes, now)) return refuse('rate-limited: too many bytes on this connection', String(Math.max(100, waitFor(c.bytes, bytes, now))));
    // and so does its source, all its connections together, when the relay sets a budget for it
    if (this.L.sourceEventBurst) {
      const s = this._lru(this.sourceChecks, c.source, () => ({
        events: bucket(this.L.sourceEventBurst, this.L.sourceEventPerSecond, now),
        bytes: bucket(this.L.sourceBytesBurst ?? Infinity, this.L.sourceBytesPerSecond ?? Infinity, now),
      }));
      if (!take(s.events, 1, now)) return refuse('rate-limited: too many events from this address', String(Math.max(100, waitFor(s.events, 1, now))));
      if (!take(s.bytes, bytes, now)) return refuse('rate-limited: too many bytes from this address', String(Math.max(100, waitFor(s.bytes, bytes, now))));
    }
    // an open-room event: the source's budget (a newcomer's claim, its answers), then the work
    const room = tagValue(ev, RELAY_PROTO.TAG);
    const open = ev.tags.some((t) => t[0] === WORK.TAG) || !!(this.L.openRooms && this.L.openRooms.includes(room));
    if (open) {
      this.counts.open++;
      let s = this.sources.get(c.source);
      if (s) this.sources.delete(c.source);
      else {
        s = bucket(this.L.openBurst, this.L.openPerSecond, now);
        if (this.sources.size >= this.L.maxSources) this.sources.delete(this.sources.keys().next().value);
      }
      this.sources.set(c.source, s);
      if (!take(s, 1, now)) { this.counts.openLimited++; return refuse('rate-limited: too many open-room events from this address', String(Math.max(100, waitFor(s, 1, now)))); }
      if (this.L.work) {
        const st = isHex64(room) ? checkStamp(ev, this.L.work.genesis, room) : { problem: 'no room' };
        if (st.problem || st.bits < this.L.work.bits) { this.counts.noWork++; return refuse(`pow: ${st.problem || `${st.bits} bits of work, ${this.L.work.bits} needed`}`); }
      }
    }
    if (!(await verifyEvent(ev, this.verify, { maxContentChars: this.L.maxContentChars, maxTags: this.L.maxEventTags }))) {
      this.counts.badSig++;
      refuse('invalid: bad id or signature');
      if (++c.bad >= this.L.maxBadEvents) this._kick(c, 'blocked: too many invalid events');
      return;
    }
    // the author pays only for events it really signed (least recently used buckets evicted)
    let a = this.authors.get(ev.pubkey);
    if (a) this.authors.delete(ev.pubkey);
    else {
      a = { events: bucket(this.L.eventBurst, this.L.eventPerSecond, now), bytes: bucket(this.L.bytesBurst, this.L.bytesPerSecond, now) };
      if (this.authors.size >= this.L.maxAuthors) this.authors.delete(this.authors.keys().next().value);
    }
    this.authors.set(ev.pubkey, a);
    if (!take(a.events, 1, now)) return refuse('rate-limited: too many events from this key', String(Math.max(100, waitFor(a.events, 1, now))));
    if (!take(a.bytes, bytes, now)) return refuse('rate-limited: too many bytes from this key', String(Math.max(100, waitFor(a.bytes, bytes, now))));
    if (this.recent.has(ev.id)) { this.counts.duplicates++; return this._out(c, ['OK', id, true, 'duplicate: already have this event']); }
    // an open-room event really signed: the World-wide ceiling on new keys (all sources together)
    if (open && !this._openKey(ev.pubkey, now, refuse)) return;
    this.recent.set(ev.id, true);
    if (this.recent.size > this.L.recentIds) this.recent.delete(this.recent.keys().next().value);
    this.counts.accepted++;
    c.lastAccepted = now;   // when this connection last brought an accepted event (lastAccepted(id))
    this._out(c, ['OK', id, true, '']);
    const plain = plainEvent(ev);
    for (const other of this.conns.values()) {
      for (const [subId, filters] of other.subs) {
        if (matchAny(plain, filters)) { this.counts.delivered++; this._out(other, ['EVENT', subId, plain]); }
      }
    }
  }

  /** The entry of `key` in a least-recently-used map of at most limits.maxSources, made by make() when missing. */
  _lru(map, key, make) {
    let v = map.get(key);
    if (v) map.delete(key);
    else {
      v = make();
      if (map.size >= this.L.maxSources) map.delete(map.keys().next().value);
    }
    map.set(key, v);
    return v;
  }

  /**
   * One verified open-room event: the World-wide ceiling on keys new to its open rooms, then the key
   * remembered as seen. → true (accepted) or false (refused).
   */
  _openKey(pubkey, now, refuse) {
    const isNew = !this.openKeys.has(pubkey);
    if (this.newKeys && isNew && !take(this.newKeys, 1, now)) {
      this.counts.newKeysLimited++;
      refuse('rate-limited: too many new keys in open rooms of this World', String(Math.max(100, waitFor(this.newKeys, 1, now))));
      return false;
    }
    if (!isNew) this.openKeys.delete(pubkey);
    else if (this.openKeys.size >= this.L.openKeys) this.openKeys.delete(this.openKeys.keys().next().value);
    this.openKeys.set(pubkey, true);
    return true;
  }

  _req(c, m) {
    const subId = m[1];
    if (typeof subId !== 'string' || subId.length === 0 || subId.length > this.L.maxSubIdLength) return this._notice(c, 'invalid: bad subscription id');
    this.counts.reqs++;
    const filters = m.slice(2);
    const closed = (reason) => { this.counts.closedSubs++; c.subs.delete(subId); this._out(c, ['CLOSED', subId, reason]); };
    if (filters.length === 0 || filters.length > this.L.maxFilters) return closed(`invalid: between 1 and ${this.L.maxFilters} filters`);
    for (const f of filters) {
      const p = filterProblem(f, { maxValues: this.L.maxFilterValues });
      if (p) return closed(p);
    }
    if (!c.subs.has(subId) && c.subs.size >= this.L.maxSubscriptions) return closed('blocked: too many subscriptions');
    c.subs.set(subId, filters);
    this._out(c, ['EOSE', subId]);   // ephemeral only: nothing stored to send first
  }

  /** NIP-11 relay information document (what scripts/dev-relay.mjs answers on HTTP). */
  info(name = 'erafaber relay') {
    return {
      name, description: 'Relays ephemeral events only; stores nothing.', supported_nips: [1, 11],
      software: 'erafaber', version: String(RELAY_PROTO.VERSION),
      limitation: {
        max_message_length: this.L.maxMessageBytes, max_subscriptions: this.L.maxSubscriptions, max_limit: 0,
        max_subid_length: this.L.maxSubIdLength, max_event_tags: this.L.maxEventTags, max_content_length: this.L.maxContentChars,
        auth_required: false, payment_required: false, restricted_writes: !!this.L.kinds,
        created_at_lower_limit: this.L.createdAtPastS, created_at_upper_limit: this.L.createdAtFutureS,
      },
    };
  }
}
