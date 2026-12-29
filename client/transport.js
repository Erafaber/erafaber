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
// this tab, through the host that owns the worker: a WorldHost (client/world-host.js: this browser's
// node of the ONE World, the static site since delivery one-world), a TabHost (client/tab-host.js: a World
// this browser keeps alone, site mode 'chain') or a LocalHost
// (client/host-worker.js: a solo world, no longer started by the site; kept for its tests and saves).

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
    if (worldId !== null) {
      if (!/^[0-9a-f]{8,64}$/.test(worldId)) throw new Error('LocalHost: bad world id');
      this.worldId = worldId;
      this.hostId = `local:${worldId}`;   // what our joins sign; the worker answers only to it
    }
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
  // each worker's URL is written out literally in _spawn: the site build finds worker entries that way
  _spawn() { return new Worker(new URL('./host-worker.js', import.meta.url), { type: 'module', name: `erafaber-host-${this.worldId}` }); }
  _startMessage() { return { k: 'start', worldId: this.worldId, hostId: this.hostId }; }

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
      case 'world': this.info = m.info; this.asides = m.asides || []; this.canFound = !!m.canFound; try { this.onWorld?.(m); } catch (err) { console.error('world handler failed', err); } break;
      case 'founded': try { this.onFounded?.(m.block1); } catch (err) { console.error(err); } break;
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

  /** Opens a connection for a LocalTransport (watch: a watcher of the World, no land); → its number. */
  _connect(t, watch = false) {
    const c = ++this._n;
    this.conns.set(c, t);
    this._post(watch ? { k: 'open', c, watch: true } : { k: 'open', c });
    return c;
  }
}

/** What the page's joins sign for the World in this tab (client/world-host.js WORLD_HOST_ID). */
export const WORLD_HOST_ID = 'local:world';

/**
 * This browser's node of the ONE World (client/world-host.js), in a module Web Worker; one per page.
 * start(name) starts it (the name of a new land). onWorld({info, asides, canFound}): what the World
 * panel shows (WorldNode.info() and more), on every change and each second; `info`, `asides`, `canFound`
 * keep the latest. onFounded(block1). The player's choices: startOver(), found(), takeBack() → {ok, why}.
 * save() writes the chain now; leave() stops the node (a keeper seals and publishes its last block).
 * LocalTransport(worldHost, {watch: true}) watches the World without a land.
 */
export class WorldHost extends LocalHost {
  constructor() {
    super(null);
    this.worldId = 'world';
    this.hostId = WORLD_HOST_ID;
    this.name = '';
    this.info = null;
    this.asides = [];
    this.canFound = false;
    this.onWorld = null;
    this.onFounded = null;
  }
  start(name = '') {
    if (!this.worker) this.name = String(name || '').slice(0, 20);
    return super.start();
  }
  _spawn() { return new Worker(new URL('./world-host.js', import.meta.url), { type: 'module', name: 'erafaber-world' }); }
  _startMessage() { return { k: 'start', name: this.name, hostId: this.hostId }; }
  startOver() { return this._request('startOver'); }
  found() { return this._request('found'); }
  takeBack() { return this._request('takeBack'); }
  leave() { return this.status === 'ready' ? this._request('leave') : Promise.resolve(false); }
}

/** What the page's joins sign for the World this browser keeps alone (client/tab-host.js). */
export const TAB_HOST_ID = 'local:tab';

/**
 * The World this browser keeps alone (site mode 'chain'; client/tab-host.js), in a module Web Worker; one per page.
 * onWorld({info}): how far it is made and what the player must know; `info` keeps the latest. There is nothing to save
 * when the page goes: every block is saved before the page hears of it.
 */
export class TabHost extends LocalHost {
  constructor() {
    super(null);
    this.up = new Promise((resolve) => { this._up = resolve; setTimeout(resolve, 1000); });   // its worker runs (or takes long: nobody waits more)
    this.worldId = 'tab';
    this.hostId = TAB_HOST_ID;
    this.info = null;
    this.onWorld = null;
  }
  /** A shared World: this page takes the land back from another computer that plays it with the same key. */
  again() { return this._request('again'); }
  /** `detail` is kept: the page may start its host before it listens (client/main.js). */
  _set(status, detail) { this.detail = detail; super._set(status, detail); }
  _spawn() { return new Worker(new URL('./tab-host.js', import.meta.url), { type: 'module', name: 'erafaber-tab' }); }
  _startMessage() { return { k: 'start', hostId: this.hostId }; }
  _onWorker(m) { if (m?.k === 'up') this._up(); else super._onWorker(m); }
  save() { return Promise.resolve(true); }
  leave() { return Promise.resolve(true); }
}

/** A connection to the LocalHost of this tab. */
export class LocalTransport {
  constructor(local, { watch = false } = {}) {
    this.local = local;
    this.watch = watch;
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
    this.c = this.local._connect(this, this.watch);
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
