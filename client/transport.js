// Transports: what client/net.js talks to.
//
//   transport = { hostId, open(): Promise<void>, send(msg) → bool, close(), onMessage(msg), onClose(code, reason) }
//
// - hostId: the name of the host as THIS client knows it on its own (net/auth.js): the join
//   signature names it, and the host refuses a name that is not one of its own.
// - open() resolves once messages can be sent. onClose fires exactly once when the transport
//   ends for any reason other than close() (a failed open included); open() then rejects too.
// - send(msg) takes a message object; false when it could not be sent.
// - onMessage receives parsed message objects.
//
// LocalTransport: a host in a Web Worker of this tab, through the WorkerHost that owns the worker: a TabHost
// (client/tab-host.js: the World).

/**
 * The in-tab host: one module Web Worker that runs a World and saves it in IndexedDB. One per page.
 * Several LocalTransports (connections) may share it.
 *
 * status (onStatus(status, detail)): 'starting' → 'busy' (the world is open in another tab of
 * this browser; the worker waits for it to close) → 'ready' ({created}); 'error'
 * (message; fatal).
 */
export class WorkerHost {
  /** hostId: what our joins sign; the worker answers only to it. */
  constructor(hostId) {
    this.hostId = hostId;
    this.status = 'idle';
    this.onStatus = null;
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
      w = this._spawn();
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
    w.postMessage(this._startMessage());
    return this.ready;
  }
  // of TabHost: _spawn() → its Worker (the URL is written out literally: the site build finds worker entries that way), _startMessage()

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
      case 'ready': this._set('ready', { created: m.created }); this._ready(); break;
      case 'world': this.info = m.info; try { this.onWorld?.(m); } catch (err) { console.error('world handler failed', err); } break;
      case 'error': this._fatal(m.message || 'The world could not start.'); break;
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

  /** The worker's figures (for tests and diagnostics). */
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

/** What the page's joins sign for the World in this tab (client/tab-host.js). */
export const TAB_HOST_ID = 'local:tab';

/**
 * The World in this tab (client/tab-host.js), in a module Web Worker; one per page.
 * onWorld({info}): how far it is made and what the player must know; `info` keeps the latest. There is nothing to save
 * when the page goes: every block is saved before the page hears of it. What no block holds yet may be lost with the page:
 * `waiting` says whether there is any of that (a message the worker has not looked at, a call without its answer), and
 * onWaiting(waiting) when it changes.
 */
export class TabHost extends WorkerHost {
  constructor() {
    super(TAB_HOST_ID);
    this.up = new Promise((resolve) => { this._up = resolve; setTimeout(resolve, 1000); });   // its worker runs (or takes long: nobody waits more)
    this.info = null;
    this.onWorld = null;
    this.waiting = false;
    this.onWaiting = null;
    this._calls = 0;   // those without their answer, as the worker last said
  }
  _waits() {
    const waiting = this.status !== 'error' && (this._calls > 0 || [...this.conns.values()].some((t) => t.taken < t.sent));
    if (waiting !== this.waiting) { this.waiting = waiting; this.onWaiting?.(waiting); }
  }
  /** A shared World: this page takes the land back from another computer that plays it with the same key. */
  again() { return this._request('again'); }
  /** `detail` is kept: the page may start its host before it listens (client/main.js). */
  _set(status, detail) { this.detail = detail; super._set(status, detail); this._waits(); }
  _post(msg) { super._post(msg); const t = msg.k === 'recv' && this.conns.get(msg.c); if (t) t.sent++; this._waits(); }
  _spawn() { return new Worker(new URL('./tab-host.js', import.meta.url), { type: 'module', name: 'erafaber-tab' }); }
  _startMessage() { return { k: 'start', hostId: this.hostId }; }
  _onWorker(m) {
    if (m?.k === 'up') this._up();
    else if (m?.k === 'waiting') { this._calls = m.calls; const t = this.conns.get(m.c); if (t) t.taken = m.taken; }
    else super._onWorker(m);
    this._waits();
  }
}

/** A connection to the WorkerHost of this tab. */
export class LocalTransport {
  constructor(local) {
    this.local = local;
    this.hostId = local.hostId;
    this.c = null;
    this.sent = 0;    // messages given to the worker, and those it has looked at (TabHost)
    this.taken = 0;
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
