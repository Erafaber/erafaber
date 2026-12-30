// The old game's transports (client/transport.js says what a transport is), loaded with client/old-page.js alone: the WebSocket to the Node development host, and the hosts in a worker of this tab: a WorldHost (client/world-host.js: this
// browser's node of the old World) and a LocalHost (client/host-worker.js: a solo world, no longer started by the site; kept for its tests and saves).
import { WorkerHost } from './transport.js';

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

/** A solo world in a worker of this tab. */
export class LocalHost extends WorkerHost {
  constructor(worldId) {
    if (!/^[0-9a-f]{8,64}$/.test(worldId)) throw new Error('LocalHost: bad world id');
    super(worldId, `local:${worldId}`);
  }
  _spawn() { return new Worker(new URL('./host-worker.js', import.meta.url), { type: 'module', name: `erafaber-host-${this.worldId}` }); }
  _startMessage() { return { k: 'start', worldId: this.worldId, hostId: this.hostId }; }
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
export class WorldHost extends WorkerHost {
  constructor() {
    super('world', WORLD_HOST_ID);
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
  _onWorker(m) {
    if (m?.k === 'world') { this.asides = m.asides || []; this.canFound = !!m.canFound; }
    if (m?.k === 'founded') { try { this.onFounded?.(m.block1); } catch (err) { console.error(err); } return; }
    super._onWorker(m);
  }
  startOver() { return this._request('startOver'); }
  found() { return this._request('found'); }
  takeBack() { return this._request('takeBack'); }
  leave() { return this.status === 'ready' ? this._request('leave') : Promise.resolve(false); }
}
