// An in-memory network on virtual time (test/lib/sim-clock.js) that stands in for relays and
// sockets under the World's node (NOTES.md "Simulated time for the World node's tests").
//
//   const net = new SimNet(clock, { seed, latencyMs })
//   const own = net.relay('wss://own-1.sim', { limits, latencyMs, refuse })   // RelayCore behind in-memory sockets
//   own.down() / own.up()                         // every socket closes and new ones fail / it serves again
//   own.refuse = 'blocked: ...'                   // answers every EVENT with OK false (scripts/dev-relay.mjs refuse)
//   own.delayMs = 400                             // holds every frame to a client that long more (dev-relay delayMs)
//   own.dropClients()                             // closes every socket (they reconnect)
//   net.cut(owner) / net.restore(owner)           // a player's connection goes away / comes back
//   const ep = net.endpoint('A', { source })      // the `net` option of one WorldNode:
//                                                 // {RelayLink, relayProvider, linkLimits, timing}
//   new ep.RelayLink({ provider: ep.relayProvider({ own: [...] }), genesis, land, transport, ... })
//                                                 // a link outside a node (a stranger in a test)
//
// What is real here (the project's own code, unchanged):
//  - the relay: RelayCore (sim/relay-proto.js) per relay URL: REQ/EOSE/CLOSE, filters (authors for
//    closed rooms, anyone in open rooms), size, rate and open-room budgets (RELAY_LIMITS, charged per
//    source: each endpoint is its own address unless a test gives several one), duplicate ids, the
//    event id check (SHA-256);
//  - the provider: client/relay-link.js relayProvider itself, given a WebSocket class that opens
//    in-memory sockets (SimSocket below), the clock's now and a seeded random; its timers (spread,
//    back-off, tick, the own/reserve policy) are the global timers, virtual while the clock is open;
//  - the link: SimLink IS client/relay-link.js RelayLink (a subclass): rooms and room keys, sealing
//    (AES-GCM), the land signature of every piece (Ed25519), splitting and reassembly, the proof of
//    work (at linkLimits.workBits, SIM_WORK_BITS by default as in the former test/world-node.test.js), the replay
//    windows, the per-sender, per-relay and stranger budgets, pacing, `accept`, `stranger`, shared
//    sequence counters, stats().
// What is NOT exercised (the real-relay tests and the `world` verification scenario keep it):
//  - the transport (Schnorr, secp256k1) signature of events: it costs about 3 ms per event in pure
//    JavaScript, more than everything else a test does. SimLink._send is RelayLink._send with the one
//    line that signs replaced (an event with its real id and a zero signature; the test 'SimLink._send
//    is RelayLink._send but for the transport signature' fails if the two drift apart); the relays
//    accept any signature (schnorrVerify -> true). Receivers lose nothing: the link does not check it
//    by default (LINK_LIMITS.verifyTransport false: the land signature, which is checked, binds the
//    transport key); what a relay does with a bad signature is RelayCore's own test (test/relay.test.js);
//  - the proof of work's real difficulty: SIM_WORK_BITS (the search and the check are the real ones);
//  - WebSockets, TCP, the ws server, real latency jitter and loss: a frame takes its relay's
//    latencyMs (+ delayMs), in order, and is never lost while both ends are up.
import { RelayLink, relayProvider, RELAY_TIMING, LINK_LIMITS } from '../../client/relay-link.js';
import { RelayCore, RELAY_PROTO, eventIdBytes, toHex, sha256Hex } from '../../sim/relay-proto.js';
import { relayMessageBytes } from '../../sim/auth.js';
import { workWindow, stampTag, solveWork } from '../../sim/relay-work.js';
import { seal } from '../../client/relay-crypto.js';
import { rng } from './sim-clock.js';

const enc = new TextEncoder();
/** The proof of work's difficulty in simulated links unless a test sets linkLimits (as the former test/world-node.test.js). */
export const SIM_WORK_BITS = 8;
const ZERO_SIG = '0'.repeat(128);

// ---------- relays and sockets ----------

/** One relay: RelayCore behind in-memory sockets. */
export class SimRelay {
  constructor(net, url, { limits = {}, latencyMs = net.latencyMs, refuse = null, delayMs = 0 } = {}) {
    this.net = net;
    this.url = url;
    this.latencyMs = latencyMs;
    this.refuse = refuse;
    this.delayMs = delayMs;
    // the transport signature is not checked (see the top of this file); everything else is RelayCore's
    this.core = new RelayCore({ schnorrVerify: async () => true, now: net.clock.now, limits });
    this.isUp = true;
    this.sockets = new Set();
  }
  /** Every socket closes; new ones fail until up(). */
  down() { this.isUp = false; this.dropClients(); this.net.clock.note(`relay ${this.url} down`); }
  up() { this.isUp = true; this.net.clock.note(`relay ${this.url} up`); }
  /** Every socket closes (the clients reconnect). */
  dropClients() { for (const s of [...this.sockets]) s._drop(); }
  get connections() { return this.sockets.size; }
  accepts(owner) { return this.isUp && !this.net.isCut(owner); }
}

/** What relayProvider uses of a WebSocket: onopen, onmessage, onclose, onerror, send(text), close(). */
class SimSocket {
  constructor(net, owner, url, source) {
    this.net = net;
    this.owner = owner;
    this.url = url;
    this.source = source;
    this.open = false;
    this.done = false;
    this.onopen = this.onmessage = this.onclose = this.onerror = null;
    const relay = net.relays.get(url);
    // a URL no relay serves (a dead address), a relay down, an owner cut off: the connection fails
    net.clock.timers.setTimeout(() => {
      if (this.done) return;
      if (!relay || !relay.accepts(owner)) { this.done = true; this.onerror?.({}); this.onclose?.({}); return; }
      this.relay = relay;
      this.open = true;
      relay.sockets.add(this);
      this.conn = relay.core.open((text) => this._toClient(text), () => this._drop(), { source });
      this.onopen?.({});
    }, relay ? relay.latencyMs : net.latencyMs);
  }
  _toClient(text) {
    const r = this.relay;
    this.net.clock.timers.setTimeout(() => { if (this.open) this.onmessage?.({ data: text }); }, r.latencyMs + r.delayMs);
  }
  send(text) {
    if (!this.open) throw new Error('socket not open');
    const relay = this.relay, conn = this.conn;
    this.net.clock.timers.setTimeout(() => {
      if (!this.open || !relay.isUp) return;
      if (relay.refuse) {
        // scripts/dev-relay.mjs { refuse }: every EVENT answered with OK false
        let m = null;
        try { m = JSON.parse(text); } catch { /* the core answers */ }
        if (Array.isArray(m) && m[0] === 'EVENT') { this._toClient(JSON.stringify(['OK', m[1]?.id ?? '', false, relay.refuse])); return; }
      }
      relay.core.receive(conn, text);
    }, relay.latencyMs);
  }
  close() {
    if (this.done) return;
    this.done = true;
    if (this.open) { this.open = false; this.relay.sockets.delete(this); this.relay.core.closed(this.conn); }
  }
  /** The other end went away: the client hears onclose in a moment. */
  _drop() {
    if (this.done) return;
    this.done = true;
    const wasOpen = this.open;
    this.open = false;
    if (this.relay) { this.relay.sockets.delete(this); this.relay.core.closed(this.conn); }
    if (wasOpen) this.net.clock.timers.setTimeout(() => this.onclose?.({}), 0);
  }
}

// ---------- the link ----------

/** The event RelayLink._send publishes, with its real id and no transport signature (see the top of this file). */
async function unsignedEvent({ created_at, tags, content, kind = RELAY_PROTO.KIND }, key) {
  const ev = { pubkey: key.pub, created_at, kind, tags, content };
  return { id: toHex(await eventIdBytes(ev)), ...ev, sig: ZERO_SIG };
}

/** RelayLink on the virtual clock: everything is the real link's but the transport signature. */
function linkClass(net, owner) {
  const clock = net.clock;
  return class SimLink extends RelayLink {
    constructor(opts) {
      const random = rng(`${net.seed}:${owner}:work:${net.links++}`);
      super({
        now: clock.now,
        // the real search (sim/relay-work.js) in one go: no pauses between slices, no wall clock
        solveWork: (p) => solveWork({ ...p, sliceMs: Infinity, pause: null, now: () => 0, random }),
        ...opts,
      });
      this.owner = owner;
    }

    // RelayLink._send, word for word but for the line that signs (signEvent -> unsignedEvent)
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
        const ev = await unsignedEvent({ created_at: t, tags, content }, this.transport);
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

    _deliver(room, landKey, tp, seq, parts, bytes, url, stranger = false) {
      const p = room.name.split(':');
      const kind = p[3] === 'sync' ? `sync:${String(p[4]).slice(0, 8)}` : p[3] || 'main';
      clock.note(`deliver ${owner}<${landKey.slice(0, 8)}${stranger ? '?' : ''} ${kind} ${seq % 1000000} ${parts} ${url} ${bytes.length}`);
      return super._deliver(room, landKey, tp, seq, parts, bytes, url, stranger);
    }
  };
}

/**
 * Whether SimLink._send is RelayLink._send with only the signing line changed: null when it is, else
 * the first line where they differ (test/world-sim.test.js asserts null).
 */
export function sendDrift() {
  const norm = (f) => f.toString().split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//'));
  const real = norm(RelayLink.prototype._send).map((l) => l.replace('await signEvent(', 'await unsignedEvent('));
  const ours = norm(linkClass({ clock: null, seed: '', links: 0 }, 'x').prototype._send);
  for (let i = 0; i < Math.max(real.length, ours.length); i++) if (real[i] !== ours[i]) return { line: i, real: real[i] ?? null, sim: ours[i] ?? null };
  return null;
}

// ---------- the network ----------

export class SimNet {
  /** seed: any string (every random choice of the network derives from it). latencyMs: one way, client to relay or back. */
  constructor(clock, { seed = 'sim', latencyMs = 20 } = {}) {
    this.clock = clock;
    this.seed = String(seed);
    this.latencyMs = latencyMs;
    this.relays = new Map();
    this.cutOff = new Set();
    this.providers = 0;
    this.links = 0;
  }

  /** A relay at `url` (wss://name.sim). limits: RelayCore limits over RELAY_LIMITS (the dev relay's defaults). */
  relay(url, opts = {}) {
    if (this.relays.has(url)) throw new Error(`relay ${url} exists`);
    const r = new SimRelay(this, url, opts);
    this.relays.set(url, r);
    return r;
  }

  isCut(owner) { return this.cutOff.has(owner); }
  /** The owner's every socket closes and no new one opens until restore(owner). */
  cut(owner) {
    this.cutOff.add(owner);
    for (const r of this.relays.values()) for (const s of [...r.sockets]) if (s.owner === owner) s._drop();
    this.clock.note(`cut ${owner}`);
  }
  restore(owner) { this.cutOff.delete(owner); this.clock.note(`restore ${owner}`); }

  /**
   * The `net` option of a WorldNode for `owner` (a name: its sockets, its source address and its random
   * choices are its own). source: the address the relays see (default: one per owner). linkLimits and
   * timing as the node's net option (client/relay-link.js LINK_LIMITS, RELAY_TIMING; defaults: the
   * product's timing and SIM_WORK_BITS).
   */
  endpoint(owner, { source = `addr:${owner}`, linkLimits = {}, timing = undefined } = {}) {
    if (typeof owner !== 'string' || !owner) throw new Error('SimNet: an owner name');
    const net = this;
    class Socket extends SimSocket { constructor(url) { super(net, owner, url, source); } }
    return {
      RelayLink: linkClass(this, owner),
      relayProvider: (o = {}) => relayProvider({
        ...o, timing: o.timing ?? timing, WebSocket: Socket, now: this.clock.now, random: rng(`${this.seed}:${owner}:provider:${this.providers++}`),
      }),
      linkLimits: { workBits: SIM_WORK_BITS, ...linkLimits },
      timing,
    };
  }
}

export { LINK_LIMITS, RELAY_TIMING };
