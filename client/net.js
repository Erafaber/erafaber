// Connection to a game host through a transport (client/transport.js: the
// host worker of this tab), with automatic reconnection. Protocol:
// SPEC.md "WebSocket protocol". Join handshake: the host sends {t:'hello', nonce}; we answer
// {t:'join', name, pub, sig, host} with the player's key pair (client/identity.js), sig signing
// "erafaber-join:" + host + ":" + nonce, where host is the transport's hostId: a name we know on
// our own, never a name the host
// sent (see net/auth.js).
import * as identity from './identity.js';
import { joinText } from '../net/auth.js';

const NAME_KEY = 'erafaber.name';
const JOINED_KEY = 'erafaber.joined';

export const storage = {
  /** True once this browser has joined a world (its identity has a land to return to). */
  get joined() { try { return localStorage.getItem(JOINED_KEY) === '1'; } catch { return false; } },
  set joined(v) { try { v ? localStorage.setItem(JOINED_KEY, '1') : localStorage.removeItem(JOINED_KEY); } catch {} },
  get name() { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } },
  set name(v) { try { localStorage.setItem(NAME_KEY, v); } catch {} },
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
   *   status(connected), closed(code), chain({height, hash, genesis?}) }
   * makeTransport(): a fresh transport for each connection attempt.
   */
  constructor(handlers, makeTransport) {
    this.h = handlers;
    this.makeTransport = makeTransport;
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
      // 4000: session opened in another tab; 1008: join refused (e.g. a bad signature). Do not retry,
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
    const join = { t: 'join', name: this.name, pub, sig, host: t.hostId };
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
