// Transports: what client/net.js talks to (docs/plan/stage2.md "Transports").
//
//   transport = { hostId, open(): Promise<void>, send(msg) → bool, close(), onMessage(msg), onClose(code, reason) }
//
// - hostId: the name of the host as THIS client knows it on its own (sim/auth.js): the join
//   signature names it, and the host refuses a name that is not one of its own.
// - open() resolves once messages can be sent. onClose fires exactly once when the transport
//   ends for any reason other than close() (a failed open included); open() then rejects too.
// - send(msg) takes a message object; false when it could not be sent.
// - onMessage receives parsed message objects.
//
// WebSocketTransport: the Node development host. LocalTransport: a GameHost in a Web Worker of
// this tab (client/host-worker.js), through a LocalHost that owns the worker.

/** The Node development host (or any WebSocket host speaking the SPEC.md protocol). */
export class WebSocketTransport {
  constructor(url) {
    this.url = new URL(url);
    this.hostId = this.url.host;   // e.g. "localhost:3000": the server we open, by our own account
    this.ws = null;
    this.onMessage = null;
    this.onClose = null;
    this._closed = false;
  }

  open() {
    return new Promise((resolve, reject) => {
      let ws;
      try { ws = new WebSocket(this.url); } catch (err) { this._end(1006, 'cannot connect'); reject(err); return; }
      this.ws = ws;
      let opened = false;
      ws.onopen = () => { opened = true; resolve(); };
      ws.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        this.onMessage?.(msg);
      };
      ws.onclose = (ev) => {
        if (!opened) reject(new Error('connection failed'));
        this._end(ev.code, ev.reason);
      };
      ws.onerror = () => { /* onclose follows */ };
    });
  }

  _end(code, reason) {
    if (this._closed) return;
    this._closed = true;
    this.onClose?.(code, reason || '');
  }

  send(msg) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  close() {
    this._closed = true;   // no onClose for a close we asked for
    try { this.ws?.close(); } catch { /* already closed */ }
  }
}

const randomHex = (bytes) => {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
};

/** A fresh id for a world hosted in this browser (16 hex characters). */
export const newLocalWorldId = () => randomHex(8);

/**
 * The in-tab host: one module Web Worker running a World and a GameHost, saved in IndexedDB.
 * One per page. Several LocalTransports (connections) may share it.
 *
 * status (onStatus(status, detail)): 'starting' → 'busy' (the world is open in another tab of
 * this browser; the worker waits for it to close) → 'ready' ({tick, created}); 'error'
 * (message; fatal). onSaveError(message): a save failed; the world keeps running and the next
 * save retries.
 */
export class LocalHost {
  constructor(worldId) {
    if (!/^[0-9a-f]{8,64}$/.test(worldId)) throw new Error('LocalHost: bad world id');
    this.worldId = worldId;
    this.hostId = `local:${worldId}`;   // what our joins sign; the worker answers only to it
    this.status = 'idle';
    this.onStatus = null;
    this.onSaveError = null;
    this.worker = null;
    this.conns = new Map();     // connection number -> LocalTransport
    this.requests = new Map();  // request id -> resolve
    this._n = 0;
    this.ready = new Promise((resolve, reject) => { this._ready = resolve; this._fail = reject; });
    this.ready.catch(() => {});   // observed through onStatus and the transports
  }

  start() {
    if (this.worker) return this.ready;
    this._set('starting');
    let w;
    try {
      w = new Worker(new URL('./host-worker.js', import.meta.url), { type: 'module', name: `erafaber-host-${this.worldId}` });
    } catch (err) {
      this._fatal(`This browser cannot run the world in a worker (${err.message || err}).`);
      return this.ready;
    }
    this.worker = w;
    w.onmessage = (ev) => this._onWorker(ev.data);
    w.onerror = (ev) => {
      ev.preventDefault?.();
      this._fatal(`The world stopped: ${ev.message || 'the host worker failed to load'}.`);
    };
    w.onmessageerror = () => {};
    w.postMessage({ k: 'start', worldId: this.worldId, hostId: this.hostId });
    return this.ready;
  }

  _set(status, detail) {
    this.status = status;
    try { this.onStatus?.(status, detail); } catch (err) { console.error('status handler failed', err); }
  }

  _fatal(message) {
    if (this.status === 'error') return;
    this._set('error', message);
    this._fail(new Error(message));
    for (const t of [...this.conns.values()]) t._ended(1011, message);
    this.conns.clear();
    try { this.worker?.terminate(); } catch { /* gone */ }
  }

  _onWorker(m) {
    if (!m || typeof m !== 'object') return;
    switch (m.k) {
      case 'msg': {
        const t = this.conns.get(m.c);
        if (!t) break;
        let msg;
        try { msg = JSON.parse(m.data); } catch { break; }
        t.onMessage?.(msg);
        break;
      }
      case 'close': {
        const t = this.conns.get(m.c);
        this.conns.delete(m.c);
        t?._ended(m.code, m.reason);
        break;
      }
      case 'busy': this._set('busy'); break;
      case 'ready': this._set('ready', { tick: m.tick, created: m.created }); this._ready(); break;
      case 'error': this._fatal(m.message || 'The world could not start.'); break;
      case 'saveError': try { this.onSaveError?.(m.message); } catch (err) { console.error(err); } break;
      case 'reply': { const r = this.requests.get(m.id); this.requests.delete(m.id); r?.(m.value); break; }
    }
  }

  _post(msg) { this.worker?.postMessage(msg); }

  _request(k, extra = {}) {
    if (!this.worker || this.status === 'error') return Promise.resolve(null);
    const id = ++this._n;
    return new Promise((resolve) => {
      this.requests.set(id, resolve);
      this._post({ k, id, ...extra });
    });
  }

  /** Saves now and resolves once the save is in IndexedDB (true) or failed (false). */
  save() { return this.status === 'ready' ? this._request('save') : Promise.resolve(false); }
  /** Timing and save figures of the worker (for tests and diagnostics). */
  stats() { return this._request('stats'); }
  /** Test hook: blocks the worker for `ms` (as a frozen or throttled tab would); resolves after. */
  stall(ms) { return this._request('stall', { ms }); }

  /** Opens a connection for a LocalTransport; → its number. */
  _connect(t) {
    const c = ++this._n;
    this.conns.set(c, t);
    this._post({ k: 'open', c });
    return c;
  }
}

/** A connection to the LocalHost of this tab. */
export class LocalTransport {
  constructor(local) {
    this.local = local;
    this.hostId = local.hostId;
    this.c = null;
    this.onMessage = null;
    this.onClose = null;
    this._closed = false;
  }

  async open() {
    this.local.start();
    try { await this.local.ready; } catch (err) {
      this._ended(1008, err.message);   // fatal: Net does not retry a 1008
      throw err;
    }
    if (this._closed) throw new Error('closed');
    this.c = this.local._connect(this);
  }

  _ended(code, reason) {
    if (this._closed) return;
    this._closed = true;
    this.c = null;
    this.onClose?.(code, reason || '');
  }

  send(msg) {
    if (this.c === null || this._closed) return false;
    // as text, like a WebSocket: the host applies the same size limit and parsing
    this.local._post({ k: 'recv', c: this.c, data: JSON.stringify(msg) });
    return true;
  }

  close() {
    if (this._closed) return;
    this._closed = true;
    if (this.c !== null) {
      this.local.conns.delete(this.c);
      this.local._post({ k: 'close', c: this.c });
      this.c = null;
    }
  }
}
