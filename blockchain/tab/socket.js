// One WebSocket for two (blockchain/CONTRACT.md, "Row 12c5b", "One connection"): the players' link and the relay's shelf each open and close a socket of their own as they always do, and both are one. What comes goes to the one it is for (relay/wire.js isAsked).
//   const s = new SharedSocket({ WebSocket, clock, url })     s.Players, s.Shelf: classes that behave as WebSocket does, for a url of any kind: it is always the one said here
//   s.open: is it open; s.heard: when something last came (clock); s.drop(): closed, and opened again by whoever wants it; s.stats: {opened, players: {in, out}, shelf: {in, out}} in characters
import { isAsked } from '../relay/wire.js';

const KINDS = ['open', 'message', 'close', 'error'];
class End {
  readyState = 0; onopen = null; onmessage = null; onclose = null; onerror = null; #ears = new Map(KINDS.map((k) => [k, []])); #leave; #say;
  constructor(leave, say) { this.#leave = leave; this.#say = say; }
  addEventListener(kind, fn) { this.#ears.get(kind)?.push(fn); }
  tell(kind, event) { for (const fn of [this['on' + kind], ...this.#ears.get(kind)]) if (typeof fn === 'function') fn(event); }
  send(text) { if (this.readyState !== 1) throw new Error('the socket is not open'); this.#say(text); }
  close() { if (this.readyState < 2) { this.readyState = 3; this.#leave(); } }
}

export class SharedSocket {
  #o; #real = null; #ends = { players: null, shelf: null }; heard = -Infinity; stats = { opened: 0, players: { in: 0, out: 0 }, shelf: { in: 0, out: 0 } };
  constructor(o) { this.#o = o; const of = (which) => { const socket = this; return class { constructor() { return socket.#end(which); } }; }; this.Players = of('players'); this.Shelf = of('shelf'); }
  get open() { return this.#real?.readyState === 1; }
  /** Settles when it is open; one waits at a time, and one before it fails: so what is asked while it is closed goes out once, as soon as it is open. */
  ready() { if (this.open) return Promise.resolve(); this.#waits?.(new Error('asked again')); return new Promise((done, fail) => { this.#waits = (e) => { this.#waits = null; if (e === undefined) done(); else fail(e); }; }); }
  #waits = null;
  #end(which) {
    const E = new End(() => { if (this.#ends[which] === E) { this.#ends[which] = null; if (this.#ends.players === null && this.#ends.shelf === null) this.drop(); } }, (text) => { this.stats[which].out += text.length; this.#real.send(text); });
    this.#ends[which] = E;
    if (this.#real === null) this.#connect(); else if (this.open) queueMicrotask(() => this.#opened(E));
    return E;
  }
  #opened(E) { if (E !== null && E.readyState === 0 && this.open) { E.readyState = 1; E.tell('open', {}); } }
  #connect() {
    const ws = new this.#o.WebSocket(this.#o.url); this.#real = ws; let over = false;
    const end = () => { if (over) return; over = true; if (this.#real === ws) this.#real = null; for (const k of ['players', 'shelf']) { const E = this.#ends[k]; this.#ends[k] = null; if (E !== null && E.readyState < 2) { E.readyState = 3; E.tell('close', {}); } } };
    ws.addEventListener('open', () => { if (this.#real !== ws) return; this.stats.opened++; this.heard = this.#o.clock(); for (const k of ['shelf', 'players']) this.#opened(this.#ends[k]); this.#waits?.(); });
    ws.addEventListener('message', (e) => { if (this.#real !== ws || typeof e.data !== 'string') return; this.heard = this.#o.clock(); const which = isAsked(e.data) ? 'shelf' : 'players', E = this.#ends[which]; this.stats[which].in += e.data.length; if (E !== null && E.readyState === 1) E.tell('message', { data: e.data }); });
    ws.addEventListener('close', end); ws.addEventListener('error', end); this.#ending = end;
  }
  #ending = null;
  /** The connection is given up: those on it are told that it closed, now and not when the browser says so. */
  drop() { const ws = this.#real, end = this.#ending; if (ws === null) return; try { ws.close(); } catch { /* it was never open */ } end(); }
}
