// WebSocket connection with automatic reconnection. Protocol: SPEC.md "WebSocket protocol".
// Join handshake: the host sends {t:'hello', nonce}; we answer {t:'join', name, pub, sig, host}
// with the player's key pair (client/identity.js), sig signing "erafaber-join:" + host + ":" +
// nonce, where host is the host part of the URL we opened ourselves (never a name the host sent:
// see sim/auth.js).
import * as identity from './identity.js';
import { joinText } from '../sim/auth.js';

const NAME_KEY = 'erafaber.name';
const JOINED_KEY = 'erafaber.joined';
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
  flag(key, v) {
    try {
      if (v === undefined) return localStorage.getItem('erafaber.' + key) === '1';
      localStorage.setItem('erafaber.' + key, v ? '1' : '0');
    } catch {}
    return false;
  },
};

export class Net {
  constructor(handlers) {
    // handlers: { welcome, state, plot, hp, nodes, land, market, event, error(message), status(connected), closed(code) }
    this.h = handlers;
    this.ws = null;
    this.name = '';
    this.wanted = false;
    this.retry = 0;
    this.joined = false;
  }

  connect(name) {
    this.name = name;
    this.wanted = true;
    if (this.ws) { const old = this.ws; this.ws = null; try { old.close(); } catch {} }
    this._open();
  }

  _open() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = new URL(`${proto}//${location.host}/ws`);
    const ws = new WebSocket(url);
    ws.hostId = url.host;   // what the join signature names: the server we opened, by our own account
    this.ws = ws;
    // retry is reset only by a welcome: a join refused for rate (close 1013) keeps backing off
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      try {
        switch (msg.t) {
          case 'hello': this._answerHello(ws, msg.nonce); break;
          case 'welcome':
            this.joined = true;
            this.retry = 0;
            storage.joined = true;
            try { localStorage.removeItem(LEGACY_TOKEN_KEY); } catch {}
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
          case 'error': this.h.error?.(msg.message || 'Unknown error'); break;
        }
      } catch (err) {
        console.error('handler failed for', msg.t, err);
      }
    };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      const wasJoined = this.joined;
      this.joined = false;
      // 4000: session opened in another tab; 1008: join refused (e.g. world full). Do not retry.
      if (ev.code === 4000 || ev.code === 1008) {
        this.wanted = false;
        this.h.closed?.(ev.code, wasJoined);
        return;
      }
      if (wasJoined) this.h.status?.(false);
      if (!this.wanted) return;
      const delay = Math.min(5000, 500 * 2 ** this.retry++);
      setTimeout(() => { if (this.wanted && this.ws === ws) this._open(); }, delay);
    };
    ws.onerror = () => { /* onclose handles reconnection */ };
  }

  /** Proves the identity: signs the host's nonce with the player's key. */
  async _answerHello(ws, nonce) {
    if (typeof nonce !== 'string') return;
    let pub, sig;
    try {
      pub = await identity.loadOrCreate();
      sig = await identity.sign(joinText(ws.hostId, nonce));
    } catch (err) {
      console.error('identity failed', err);
      if (this.ws !== ws) return;
      this.wanted = false;
      this.h.error?.('This browser could not create or read your player identity (it needs WebCrypto Ed25519 and IndexedDB).');
      this.h.closed?.(1008, false);
      try { ws.close(); } catch {}
      return;
    }
    let legacyToken = null;
    try { legacyToken = localStorage.getItem(LEGACY_TOKEN_KEY); } catch {}
    const join = { t: 'join', name: this.name, pub, sig, host: ws.hostId, ...(legacyToken ? { legacyToken } : {}) };
    if (this.ws === ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(join));
  }

  send(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.joined) {
      this.ws.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  sendChat(text) {
    text = String(text).trim().slice(0, 200);
    if (text) this.send({ t: 'chat', text });
  }
}
