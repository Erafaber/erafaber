// Connection to a game host through a transport (client/transport.js: the Node development
// host over a WebSocket, or the in-tab host worker), with automatic reconnection. Protocol:
// SPEC.md "WebSocket protocol". Join handshake: the host sends {t:'hello', nonce}; we answer
// {t:'join', name, pub, sig, host} with the player's key pair (client/identity.js), sig signing
// "erafaber-join:" + host + ":" + nonce, where host is the transport's hostId: a name we know on
// our own (the host part of the URL we opened, or our local world's id), never a name the host
// sent (see net/auth.js).
import * as identity from './identity.js';
import { joinText } from '../net/auth.js';

const NAME_KEY = 'erafaber.name';
const JOINED_KEY = 'erafaber.joined';
const LOCAL_WORLD_KEY = 'erafaber.localWorld';
// The token a stage 1 server gave this browser. It proves ownership of a land from an old save:
// sent once in the join to the page's own server (the only server that issued it), dropped after
// the welcome.
const LEGACY_TOKEN_KEY = 'erafaber.token';

export const storage = {
  /** True once this browser has joined a world (its identity has a land to return to). */
  get joined() { try { return localStorage.getItem(JOINED_KEY) === '1'; } catch { return false; } },
  set joined(v) { try { v ? localStorage.setItem(JOINED_KEY, '1') : localStorage.removeItem(JOINED_KEY); } catch {} },
  get name() { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } },
  set name(v) { try { localStorage.setItem(NAME_KEY, v); } catch {} },
  /** Id of the solo world of an earlier version of the game in this browser, or ''. */
  get localWorld() { try { return localStorage.getItem(LOCAL_WORLD_KEY) || ''; } catch { return ''; } },
  set localWorld(v) { try { v ? localStorage.setItem(LOCAL_WORLD_KEY, v) : localStorage.removeItem(LOCAL_WORLD_KEY); } catch {} },
  flag(key, v) {
    try {
      if (v === undefined) return localStorage.getItem('erafaber.' + key) === '1';
      localStorage.setItem('erafaber.' + key, v ? '1' : '0');
    } catch {}
    return false;
  },
};

export class Net {
  /**
   * handlers: { welcome, state, plot, hp, nodes, land, market, event, toolResult, error(message),
   *   status(connected), closed(code), chain({height, hash, genesis?, alarms?, alarm?, reorg?}) }
   * makeTransport(): a fresh transport for each connection attempt; useLegacyToken: send the
   * stage 1 token (only to the page's own server, which issued it).
   */
  constructor(handlers, makeTransport, { useLegacyToken = false } = {}) {
    this.h = handlers;
    this.makeTransport = makeTransport;
    this.useLegacyToken = useLegacyToken;
    this.t = null;
    this.name = '';
    this.wanted = false;
    this.retry = 0;
    this.joined = false;
  }

  connect(name) {
    this.name = name;
    this.wanted = true;
    if (this.t) { const old = this.t; this.t = null; old.close(); }
    this._open();
  }

  /** Stops for good (no reconnection). */
  disconnect() {
    this.wanted = false;
    this.joined = false;
    if (this.t) { const old = this.t; this.t = null; old.close(); }
  }

  _open() {
    const t = this.makeTransport();
    this.t = t;
    // retry is reset only by a welcome: a join refused for rate (close 1013) keeps backing off
    t.onMessage = (msg) => {
      if (this.t !== t || !msg || typeof msg !== 'object') return;
      try {
        switch (msg.t) {
          case 'hello': this._answerHello(t, msg.nonce); break;
          case 'welcome':
            this.joined = true;
            this.retry = 0;
            storage.joined = true;
            if (this.useLegacyToken) { try { localStorage.removeItem(LEGACY_TOKEN_KEY); } catch {} }
            this.h.status?.(true);
            this.h.welcome?.(msg);
            break;
          case 'state': this.h.state?.(msg); break;
          case 'plot': this.h.plot?.(msg.plot); break;
          case 'hp': this.h.hp?.(msg.hp); break;
          case 'nodes': this.h.nodes?.(msg.nodes); break;
          case 'land': this.h.land?.(msg.land); break;
          case 'market': this.h.market?.(msg.offers); break;
          case 'event': this.h.event?.(msg); break;
          case 'toolResult': this.h.toolResult?.(msg); break;
          case 'chain': this.h.chain?.(msg); break;
          case 'error': this.h.error?.(msg.message || 'Unknown error'); break;
        }
      } catch (err) {
        console.error('handler failed for', msg.t, err);
      }
    };
    t.onClose = (code, reason) => {
      if (this.t !== t) return;
      this.t = null;
      const wasJoined = this.joined;
      this.joined = false;
      // 4000: session opened in another tab; 1008: join refused (e.g. world full). Do not retry,
      // except a join timeout (a page too busy to answer the hello in time, e.g. still loading).
      if (code === 4000 || (code === 1008 && reason !== 'join timeout')) {
        this.wanted = false;
        this.h.closed?.(code, wasJoined);
        return;
      }
      if (wasJoined) this.h.status?.(false);
      if (!this.wanted) return;
      const delay = Math.min(5000, 500 * 2 ** this.retry++);
      setTimeout(() => { if (this.wanted && !this.t) this._open(); }, delay);
    };
    t.open().catch(() => { /* onClose handles it */ });
  }

  /** Proves the identity: signs the host's nonce with the player's key. */
  async _answerHello(t, nonce) {
    if (typeof nonce !== 'string') return;
    let pub, sig;
    try {
      pub = await identity.loadOrCreate();
      sig = await identity.sign(joinText(t.hostId, nonce));
    } catch (err) {
      console.error('identity failed', err);
      if (this.t !== t) return;
      this.wanted = false;
      this.t = null;
      t.close();
      this.h.error?.('This browser could not create or read your player identity (it needs WebCrypto Ed25519 and IndexedDB).');
      this.h.closed?.(1008, false);
      return;
    }
    let legacyToken = null;
    if (this.useLegacyToken) { try { legacyToken = localStorage.getItem(LEGACY_TOKEN_KEY); } catch {} }
    const join = { t: 'join', name: this.name, pub, sig, host: t.hostId, ...(legacyToken ? { legacyToken } : {}) };
    if (this.t === t) t.send(join);
  }

  send(obj) {
    return !!(this.t && this.joined && this.t.send(obj));
  }

  sendChat(text) {
    text = String(text).trim().slice(0, 200);
    if (text) this.send({ t: 'chat', text });
  }
}
