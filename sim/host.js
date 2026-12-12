// GameHost: everything between a client connection and the World (contract: docs/plan/stage2.md
// "GameHost"). One implementation serves the Node development host (server/index.js), the in-tab
// worker and remote peers. It speaks the WebSocket protocol of SPEC.md plus {t:'hello'} with a
// join nonce, signed joins, {t:'tool'} → {t:'toolResult'} and welcome.you.aiSecret.
//
// Portable: no Node, no DOM, no clock. Time limits (message rate, chat pace, join timeout, join
// and tool rates) are measured in game time (world.time), which the caller advances in real time
// through advance(). Join nonces come from an injected random source (default WebCrypto's
// getRandomValues, present in Node and browsers). Per-address limits that need the socket
// (connections and new players per IP) stay with the caller, through the optional `gate`.
import { RULES } from './rules.js';
import { CONFIG } from './config.js';
import { StateEncoder } from './state-delta.js';
import { callTool } from './tools.js';
import { isHostId } from './auth.js';

export const DEFAULT_LIMITS = {
  maxMsgPerSecond: 60,       // above this, a connection's messages are dropped
  floodPerSecond: 200,       // above this, the connection is closed (1008)
  maxMessageChars: 8192,     // a longer raw message closes the connection (1009) ...
  maxToolMessageChars: 131072, // ... except a {t:'tool'} call, up to this: the largest valid tool
                             // arguments (place_parts with 200 parts, remove_parts with 600 ids) fit
  chatGapS: 0.7,             // at most one chat line per this many seconds
  joinTimeoutS: 10,          // a connection that has not joined by then is closed (1008)
  joinsPerMinutePerKey: 5,   // joins (reconnects included) per public key per minute: each sends the whole world
  toolBurst: 20,             // tool calls per player: bucket size ...
  toolsPerSecond: 10,        // ... and refill rate
  keyframeS: 10,             // a full state frame every this many seconds
};

/** Error message for the player: world and market errors are already written for players. */
export const playerMessage = (e) => String(e?.message || 'Something went wrong.');

const str = (v, max = 64) => (typeof v === 'string' && v.length <= max ? v : null);
const need = (v, what) => { if (v == null) throw new Error(`Invalid field: ${what}.`); return v; };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const cleanText = (s, max) => s.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

/** The WebSocket commands (SPEC.md "WebSocket protocol"): shape checks here, values in the World. */
const COMMANDS = {
  order: (world, p, m) => {
    if (!Array.isArray(m.unitIds) || m.unitIds.length > 100 || !m.unitIds.every((x) => typeof x === 'string' || typeof x === 'number')) throw new Error('Invalid field: unitIds.');
    if (!isObj(m.order)) throw new Error('Invalid field: order.');
    world.orderUnits(p.id, m.unitIds, m.order);
  },
  craft: (world, p, m) => {
    const times = m.times === undefined ? 1 : m.times;
    if (!Number.isInteger(times) || times < 1 || times > 1000) throw new Error('Invalid quantity.');
    world.craft(p.id, need(str(m.recipe), 'recipe'), times);
  },
  recruit: (world, p, m) => { world.recruit(p.id, need(str(m.kind), 'kind')); },
  equip: (world, p, m) => {
    if (m.weapon !== null && str(m.weapon) === null) throw new Error('Invalid field: weapon.');
    world.equipUnit(p.id, need(m.unitId, 'unitId'), m.weapon);
  },
  station: (world, p, m) => {
    if (!Number.isFinite(m.x) || !Number.isFinite(m.z)) throw new Error('Invalid position.');
    const o = { type: need(str(m.type), 'type'), x: m.x, z: m.z, rot: Number.isFinite(m.rot) ? m.rot : 0 };
    if (typeof m.text === 'string') o.text = m.text.slice(0, 200);
    world.buildStation(p.id, o);
  },
  removeStation: (world, p, m) => { world.removeStation(p.id, need(m.id, 'id')); },
  dismiss: (world, p, m) => { world.dismissUnit(p.id, need(m.unitId, 'unitId')); },
  market: (world, p, m) => {
    if (m.op === 'offer') {
      if (!isObj(m.give) && !isObj(m.want)) throw new Error('The offer is empty.');
      const o = { give: isObj(m.give) ? m.give : {}, want: isObj(m.want) ? m.want : {} };
      if (typeof m.to === 'string' && m.to) o.to = m.to.slice(0, 40);
      world.market.createOffer(p.id, o);
    } else if (m.op === 'accept') world.market.acceptOffer(p.id, need(str(m.offerId ?? m.id), 'offerId'));
    else if (m.op === 'cancel') world.market.cancelOffer(p.id, need(str(m.offerId ?? m.id), 'offerId'));
    else throw new Error('Invalid market operation.');
  },
};

/** Sliding window of one minute (game time) per key. */
function rateWindow(maxPerMinute) {
  const hits = new Map();   // key -> [times in the last minute]
  const recent = (key, now) => {
    const list = (hits.get(key) || []).filter((t) => now - t < 60);
    if (list.length) hits.set(key, list); else hits.delete(key);
    return list;
  };
  return {
    hits,
    allow(key, now) {
      const list = recent(key, now);
      if (list.length >= maxPerMinute) return false;
      list.push(now);
      hits.set(key, list);
      return true;
    },
    sweep(now) { for (const k of [...hits.keys()]) recent(k, now); },
  };
}

const defaultRandom = (buf) => globalThis.crypto.getRandomValues(buf);

export class GameHost {
  /**
   * world: a World. auth: createAuth() from sim/auth.js (null = accept any join, for tests: the
   *   join's `pub`, if any, is taken as given).
   * limits: overrides of DEFAULT_LIMITS. log(...args): internal errors (default console.error).
   * gate: optional per-address limits of the caller, { check({remote, pub, isNew}) → null |
   *   {message, code, reason} (refuses the join), joined({remote, playerId, isNew}) }.
   * random(Uint8Array): fills bytes for join nonces (default crypto.getRandomValues).
   * hostIds: required with auth. The names this host answers to, as clients sign them (see
   *   sim/auth.js: the WebSocket URL's host for the Node server, the host key for a peer world):
   *   an array of strings or a function returning one (read at every join).
   */
  constructor({ world, auth = null, limits = {}, log = null, gate = null, random = null, hostIds = null }) {
    if (!world) throw new Error('GameHost needs a world');
    if (auth && !(Array.isArray(hostIds) || typeof hostIds === 'function')) throw new Error('GameHost: auth needs hostIds (the names this host answers to)');
    this.hostIds = hostIds;
    this.world = world;
    this.auth = auth;
    this.limits = { ...DEFAULT_LIMITS, ...limits };
    this.log = typeof log === 'function' ? log : (...a) => console.error(...a);
    this.gate = gate;
    this.random = random || defaultRandom;
    this.conns = new Map();        // connId -> connection record
    this.byPlayer = new Map();     // playerId -> connection record (one connection per player)
    this._nextConn = 0;
    this._nonceN = 0;
    this._keyJoins = rateWindow(this.limits.joinsPerMinutePerKey);
    this._toolBuckets = new Map(); // playerId -> { tokens, at }
    this._sweepAt = 0;
    this.encoder = new StateEncoder({ keyframeTicks: Math.max(1, Math.round(CONFIG.TICK_HZ * this.limits.keyframeS)) });

    const w = world;
    this._listeners = [
      ['plot', (plot) => this._broadcast({ t: 'plot', plot })],
      // a hit that only lowers HP: [[plotId, partOrStationId, hp], ...] once per tick instead of the whole plot
      ['hp', (hp) => this._broadcast({ t: 'hp', hp })],
      ['nodes', (nodes) => this._broadcast({ t: 'nodes', nodes })],
      ['land', (playerId) => {   // owner only
        const c = this.byPlayer.get(playerId);
        if (c) { try { this._send(c, { t: 'land', land: w.landState(playerId) }); } catch (e) { this.log('Land error:', e); } }
      }],
      ['market', () => this._broadcast({ t: 'market', offers: w.market.listOffers() })],
      ['event', (evt) => {
        if (evt.kind === 'notice') {   // notices go to their player only
          const c = this.byPlayer.get(evt.playerId);
          if (c) this._send(c, { t: 'event', ...evt });
        } else this._broadcast({ t: 'event', ...evt });
      }],
    ];
    for (const [ev, fn] of this._listeners) w.on(ev, fn);
  }

  /** Stops listening to the world (the host is not used any more). */
  dispose() {
    for (const [ev, fn] of this._listeners) this.world.off(ev, fn);
    this._listeners = [];
  }

  /** Number of joined connections. */
  get playerCount() { return this.byPlayer.size; }

  // ---------- connections ----------

  /**
   * A new client connection. send(msg) delivers a message object to that client; close(code,
   * reason) drops it (the caller then calls closed(connId)). remote: an opaque address string
   * handed to the gate. Sends {t:'hello', nonce} at once. → connection id
   */
  open({ send, close, remote = null }) {
    const id = `c${++this._nextConn}`;
    const now = this.world.time;
    const c = {
      id, sendFn: send, closeFn: close, remote,
      player: null, joining: false, closing: false, gone: false,
      nonce: this._newNonce(), openedAt: now,
      winStart: now, winCount: 0, lastChat: -Infinity,
    };
    this.conns.set(id, c);
    this._send(c, { t: 'hello', nonce: c.nonce });
    return id;
  }

  /**
   * A message from that client: an object, or a raw JSON string (parsed here, so malformed input
   * still counts against the rate limit). Returns a Promise for a join (identity check), else
   * undefined.
   */
  receive(connId, msg) {
    const c = this.conns.get(connId);
    if (!c || c.closing) return undefined;
    const L = this.limits;
    const now = this.world.time;
    if (now - c.winStart >= 1) { c.winStart = now; c.winCount = 0; }   // fixed 1 s window: O(1) per message
    c.winCount++;
    if (c.winCount > L.floodPerSecond) {
      // far above the limit: close the connection without processing anything else
      this._close(c, 1008, 'too many messages');
      return undefined;
    }
    if (c.winCount > L.maxMsgPerSecond) return undefined;   // above the limit: dropped
    let long = false;
    if (typeof msg === 'string') {
      if (msg.length > L.maxMessageChars) {
        // only a tool call may be longer (an AI's place_parts through the page, client/ai-link.js);
        // the prefix test keeps other long text from being parsed at all
        if (msg.length > L.maxToolMessageChars || !msg.startsWith('{"t":"tool"')) { this._close(c, 1009, 'message too big'); return undefined; }
        long = true;
      }
      try { msg = JSON.parse(msg); } catch { this._send(c, { t: 'error', message: 'Invalid message.' }); return undefined; }
    }
    if (!isObj(msg)) return undefined;
    if (long && msg.t !== 'tool') { this._close(c, 1009, 'message too big'); return undefined; }
    try {
      if (msg.t === 'join') return this._join(c, msg);
      if (!c.player) {
        if (!c.joining) this._send(c, { t: 'error', message: 'Send join first.' });
      } else if (msg.t === 'tool') {
        this._tool(c, msg);
      } else if (typeof msg.t === 'string' && Object.hasOwn(COMMANDS, msg.t)) {   // never inherited names (constructor, __proto__...)
        try { COMMANDS[msg.t](this.world, c.player, msg); } catch (e) { this._send(c, { t: 'error', message: playerMessage(e) }); }
      } else if (msg.t === 'chat') {
        if (typeof msg.text !== 'string') return undefined;
        const text = cleanText(msg.text, 200);
        if (!text) return undefined;
        if (now - c.lastChat < L.chatGapS) { this._send(c, { t: 'error', message: 'Slow down with the chat.' }); return undefined; }
        c.lastChat = now;
        this._broadcast({ t: 'event', kind: 'chat', name: c.player.name, text });
      }
    } catch (err) {
      this.log('Error handling message:', err);
      this._send(c, { t: 'error', message: 'Internal error.' });
    }
    return undefined;
  }

  /** The client went away. */
  closed(connId) {
    const c = this.conns.get(connId);
    if (!c) return;
    this.conns.delete(connId);
    c.closing = true;
    c.gone = true;
    if (c.player && this.byPlayer.get(c.player.id) === c) {
      this.byPlayer.delete(c.player.id);
      try { this.world.setOnline(c.player.id, false); } catch (e) { this.log('Error going offline:', e); }
    }
  }

  // ---------- time ----------

  /** world.tick() `ticks` times, then sends the state delta. The caller owns real time. */
  advance(ticks = 1) {
    if (!(ticks >= 1)) return;
    for (let i = 0; i < ticks; i++) this.world.tick();   // the idle-land reclaim runs inside tick()
    const now = this.world.time;
    // connections that never joined
    for (const c of this.conns.values()) {
      if (!c.player && !c.joining && !c.closing && now - c.openedAt >= this.limits.joinTimeoutS) this._close(c, 1008, 'join timeout');
    }
    if (now - this._sweepAt >= 60) {
      this._sweepAt = now;
      this._keyJoins.sweep(now);
      for (const [pid, b] of this._toolBuckets) if (now - b.at > 10) this._toolBuckets.delete(pid);
    }
    if (this.byPlayer.size) this._broadcast(this.encoder.next(this.world.dynamicState()));
    else this.encoder.last.clear();   // nobody listening: the next one to join gets the full frame
  }

  // ---------- internals ----------

  _newNonce() {
    if (this.auth) return this.auth.newNonce(this.random);
    return `nonce-${++this._nonceN}`;   // no auth (tests): any join is accepted anyway
  }

  _send(c, msg) {
    if (c.gone) return;
    try { c.sendFn(msg); } catch (e) { this.log('Send failed:', e); }
  }

  _broadcast(msg) {
    for (const c of this.byPlayer.values()) this._send(c, msg);
  }

  _close(c, code, reason) {
    if (c.closing) return;
    c.closing = true;
    if (c.player && this.byPlayer.get(c.player.id) === c) {
      // gone for the world at once (a replaced connection is no longer in byPlayer)
      this.byPlayer.delete(c.player.id);
      try { this.world.setOnline(c.player.id, false); } catch (e) { this.log('Error going offline:', e); }
    }
    try { c.closeFn(code, reason); } catch (e) { this.log('Close failed:', e); }
  }

  /** Refuses a join: an error for the player, then the connection is closed with `code`. */
  _refuse(c, message, code, reason) {
    this._send(c, { t: 'error', message });
    this._close(c, code, reason);
  }

  async _join(c, msg) {
    if (c.player || c.joining) return;
    const nonce = c.nonce;
    c.nonce = null;   // single use: one join attempt per connection
    c.joining = true;
    try {
      const rawName = typeof msg.name === 'string' ? msg.name : '';
      const name = rawName.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 20) || 'Player';
      let pub = null;
      if (this.auth) {
        // the signature names the host the client thinks it joins: it must be one of ours
        const hostId = msg.host;
        const ours = typeof this.hostIds === 'function' ? this.hostIds() : this.hostIds;
        if (!isHostId(hostId) || !Array.isArray(ours) || !ours.includes(hostId)) {
          return this._refuse(c, 'This world does not answer to the address you used. Open the game from its own address.', 1008, 'wrong host');
        }
        const ok = nonce !== null && await this.auth.verifyJoin({ pub: msg.pub, sig: msg.sig, nonce, hostId });
        if (c.closing) return;
        if (!ok) return this._refuse(c, 'Could not verify your identity. Reload the page to try again.', 1008, 'bad identity');
        pub = msg.pub;
      } else if (typeof msg.pub === 'string' && /^[\x21-\x7e]{1,200}$/.test(msg.pub)) {
        pub = msg.pub;
      }
      const world = this.world;
      const now = world.time;
      // an old save's player is claimed only with its old token (names are public), never by name
      const legacyToken = pub && typeof msg.legacyToken === 'string' && msg.legacyToken.length <= 200 ? msg.legacyToken : null;
      const isNew = !(pub && (world.getPlayerByPub(pub) || (legacyToken !== null && world.findClaimable(legacyToken))));
      let refused = null;
      try { refused = this.gate?.check?.({ remote: c.remote, pub, isNew }) || null; } catch (e) { this.log('Join gate error:', e); refused = { message: 'Could not join.', code: 1008 }; }
      if (refused) return this._refuse(c, refused.message || 'Could not join.', refused.code ?? 1008, refused.reason || 'join refused');
      if (!isNew && !this._keyJoins.allow(pub, now)) {
        // 1013 (try again later): the client retries with backoff, it does not give up
        return this._refuse(c, 'Too many connections in a row. Retrying shortly...', 1013, 'too many joins');
      }
      let p;
      try { p = world.join(name, pub, { legacyToken }); } catch (e) {
        return this._refuse(c, e.message === 'WORLD_FULL' ? 'The world is full: there are no free plots.' : 'Could not join.', 1008, 'join failed');
      }
      const old = this.byPlayer.get(p.id);
      c.player = p;
      this.byPlayer.set(p.id, c);
      if (old && old !== c) {
        old.player = null;   // it no longer speaks for the player
        this._send(old, { t: 'error', message: 'You joined from another tab; this connection was closed.' });
        this._close(old, 4000, 'replaced');
      }
      try { this.gate?.joined?.({ remote: c.remote, playerId: p.id, isNew }); } catch (e) { this.log('Join gate error:', e); }
      world.setOnline(p.id, true);
      this._send(c, {
        t: 'welcome', you: { id: p.id, plotId: p.plotId, aiSecret: p.aiSecret },
        rules: RULES, world: world.staticState(), land: world.landState(p.id), offers: world.market.listOffers(),
      });
      this._send(c, this.encoder.full(world.dynamicState()));   // the next 'state' messages are only differences
    } catch (err) {
      this.log('Error joining:', err);
      if (!c.closing) this._refuse(c, 'Could not join.', 1011, 'join error');
    } finally {
      c.joining = false;
    }
  }

  _takeTool(playerId, now) {
    const L = this.limits;
    let b = this._toolBuckets.get(playerId);
    if (!b) { b = { tokens: L.toolBurst, at: now }; this._toolBuckets.set(playerId, b); }
    b.tokens = Math.min(L.toolBurst, b.tokens + (now - b.at) * L.toolsPerSecond);
    b.at = now;
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  /** {t:'tool', id, name, args} → {t:'toolResult', id, ok, result | error} for the connection's player. */
  _tool(c, msg) {
    const id = (typeof msg.id === 'string' && msg.id.length <= 64) || Number.isFinite(msg.id) ? msg.id : null;
    const pid = c.player.id;
    if (!this._takeTool(pid, this.world.time)) {
      this._send(c, { t: 'toolResult', id, ok: false, error: `Rate limit: at most ${this.limits.toolsPerSecond} tool calls per second. Wait a moment, then use fewer, larger calls (place_parts takes up to 200 parts).` });
      return;
    }
    let out;
    try {
      out = { t: 'toolResult', id, ok: true, result: callTool(this.world, pid, msg.name, msg.args) };
    } catch (e) {
      out = { t: 'toolResult', id, ok: false, error: playerMessage(e) };
    }
    this._send(c, out);
  }
}
