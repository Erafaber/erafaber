// The relay's shelf as src/keeper.js asks for it (blockchain/CONTRACT.md, "Row 12c5a"), over any socket: read(part, stated), who(), get(hash), put(copy). It takes the blocks a put needs from the player's node, packs them and sends them in the pieces the desk asks for (wire.js).
//   const shelf = new SocketShelf({codec, node: () => the node, send: (text) => ..., signer: {pub, sign}, bounds})     shelf.hear(text): what came; shelf.lost(): the socket closed: what was asked fails
//   apart: true    the shelf last said that it is of another World than the node: every question fails, and nothing it says is given to anybody
//   runs: true     the state of a copy need not be made for it: put({block, marks, state: null})
//   what put answers is the line, as read(), and `why` when the desk said no. await shelf.fill(statement, sig, body): THE STATEMENT; await shelf.last(): the last copy as it is kept, {body, hash, marks}
import { isRecord } from '../src/canon.js';
import { blockHash, readBlock } from '../src/chain.js';
import { SHELF } from './bounds.js';
import { Gathered, fromBase64, isAsked, pieceAt, putText, thereText, toBase64 } from './wire.js';

/** A shelf over a WebSocket that is opened again when it closes, 1, 2, 4 ... 30 s later; players' messages may use the same connection (other(text)). {close(), send(text), shelf}. */
export function connected({ codec, node, other = () => {}, signer, slowest = 30000, timers = globalThis, url, WebSocket = globalThis.WebSocket, ...more }) {
  let ws = null, tries = 0, over = false, timer = null; const send = (text) => { if (ws?.readyState !== 1) throw new Error('not connected'); ws.send(text); }, shelf = new SocketShelf({ codec, node, send, signer, ...more });
  const open = () => {
    const mine = new WebSocket(url); ws = mine; let done = false;
    const end = () => { if (done) return; done = true; shelf.lost(); if (!over) timer = timers.setTimeout(open, Math.min(slowest, 1000 * 2 ** tries++)); };
    mine.addEventListener('open', () => { tries = 0; }); mine.addEventListener('message', (e) => { if (typeof e.data !== 'string') return; if (isAsked(e.data)) shelf.hear(e.data); else other(e.data); });
    mine.addEventListener('close', end); mine.addEventListener('error', end);
  };
  open();
  return { close: () => { over = true; timers.clearTimeout(timer); ws.close(); shelf.lost(); }, send, shelf };
}

export class SocketShelf {
  runs = true; apart = false; #codec; #node; #send; #signer; #bounds; #n = 0; #asked = new Map(); #line = null; #puts = new Map(); #shown = '';
  constructor({ bounds = SHELF, codec, node, send, signer }) { this.#bounds = bounds; this.#codec = codec; this.#node = node; this.#send = send; this.#signer = signer; }
  /** more: {body, bad, sizes}: what is sent when it is asked for, or is being got. */
  #ask(what, x, more = {}) { const id = ++this.#n; return new Promise((done, fail) => { this.#asked.set(id, { done, fail, id, ...more }); try { this.#send(JSON.stringify([what, id, ...x])); } catch (e) { this.#asked.delete(id); fail(e); } }); }
  lost() { this.#line = null; const all = [...this.#asked.values()]; this.#asked.clear(); this.#puts.clear(); for (const a of all) a.fail(new Error('the shelf does not answer')); }
  hear(text) {
    let m; try { m = JSON.parse(text); } catch { return; }
    if (!Array.isArray(m)) return;
    const [what, id, x, y, z, marks] = m, a = this.#asked.get(id);
    if (a === undefined) return;
    const end = (value) => { this.#asked.delete(id); a.done(value); }, L = what === 'line' ? x : what === 'no' && isRecord(y) ? y : null;
    if (L !== null) { this.apart = L?.genesis !== this.#node()?.genesisHash; if (this.apart) { this.#line = null; this.#asked.delete(id); a.fail(new Error('the shelf is of another World')); return; } }
    if (what === 'line') { this.#line = x; end(x); } else if (what === 'no' && !isRecord(y)) { this.#asked.delete(id); a.fail(new Error('the shelf says: ' + x)); } else if (what === 'no') { if (y?.line !== undefined) this.#line = y; end({ ...y, why: x }); } else if (what === 'gone') end(null); else if (what === 'who') end(Array.isArray(x) ? x : []);
    else if (what === 'go' && a.body !== undefined) { for (let i = x; i < x + y && i * this.#bounds.piece < a.body.length; i++) this.#send(JSON.stringify(['piece', id, i, toBase64(pieceAt(a.body, i))])); } else if (what === 'part' && a.parts !== undefined) {
      const b = fromBase64(z);
      if (b === null || x !== a.parts.length || !(y > 0) || y * this.#bounds.piece > this.#bounds.copyChars) { end(null); return; }
      if (x === 0) a.marks = marks;
      a.parts.push(b);
      if (a.parts.length === y) { const g = new Gathered([a.parts.reduce((n, p) => n + p.length, 0)]); end(a.parts.every((p, i) => g.put(i, p) === '') ? { body: g.take(0), marks: a.marks } : null); } else if (a.parts.length % this.#bounds.gets === 0) this.#send(JSON.stringify(['get', id, a.hash, a.parts.length, this.#bounds.gets]));
    }
  }
  /** part: the player takes part with a land, or is about to: the relay is shown once that this connection is that land's, and tells the others that it is there and where they hear it (stated: wire.js `here`). */
  async read(part = false, stated = null) {
    const L = await this.#ask('read', [part ? 1 : 0]), what = L.you + ' ' + stated; if (!part || typeof L.you !== 'string' || what === this.#shown) return L;
    const r = await this.#ask('here', [this.#signer.pub, await this.#signer.sign(thereText(this.#node().genesisHash, L.you)), stated]); this.#shown = what; return r;
  }
  /** The others that take part, as they said where they are heard: [[key, transport key, since, signature], ...]. */
  who() { return this.#ask('who', []); }
  #body(hash) { return this.#ask('get', [hash, 0, this.#bounds.gets], { hash, parts: [] }); }
  async last() { const { line } = await this.read(); if (line.length === 0) return null; const x = await this.#body(line[0].hash); return x === null ? null : { ...x, hash: line[0].hash }; }
  async get(hash) {
    const x = await this.#body(hash), text = x === null ? null : await this.#codec.unpack(x.body, this.#bounds.copyChars), cut = text === null ? -1 : text.indexOf('\n');
    return cut < 0 ? null : { block: text.slice(0, cut), marks: x.marks, state: text.slice(cut + 1) };
  }
  fill(statement, sig, body) { return this.#ask('fill', [statement, sig, { bytes: body.length }], { body }); }

  /** The same copy put again while it is on its way is one put. */
  put(copy) {
    const r = readBlock(copy.block, 9);
    if (r.bad) return Promise.reject(new Error(r.bad));
    const hash = blockHash(r.block), key = hash + ' ' + copy.marks.length, was = this.#puts.get(key);
    if (was !== undefined) return was;
    const p = this.#putting(copy, r.block, hash).finally(() => this.#puts.delete(key)); this.#puts.set(key, p);
    return p;
  }
  async #putting(copy, b, hash) {
    const L = this.#line ?? await this.read(), N = this.#node();
    if (L.line.some((e) => e.hash === hash)) return this.#ask('marks', [hash, copy.marks]);
    const from = L.line.length === 0 ? [0, N.genesisHash] : L.line.filter((e) => e.height < b.height && N.hashAt(e.height) === e.hash).map((e) => [e.height, e.hash])[0];
    if (from === undefined || b.height - from[0] > this.#bounds.blocks) return this.read();
    const texts = []; for (let h = from[0] + 1; h < b.height; h++) { const t = await N.block(h); if (t === undefined) return this.read(); texts.push(t); }
    texts.push(copy.block);
    if (N.hashAt(b.height) !== hash) return this.read(); // it went to another branch meanwhile
    return this.give({ block: b, from, hash, marks: copy.marks, texts });
  }
  /** Puts what it is given, whatever that is. */
  async give({ block: b, from, hash, marks, texts }) {
    const groups = [], rows = [];
    for (let i = 0; i < texts.length;) { const list = []; let n = 0; do { n += texts[i].length + (list.length > 0 ? 1 : 0); list.push(texts[i++]); } while (i < texts.length && n + texts[i].length < this.#bounds.groupAim); const x = await this.#codec.pack(list.join('\n')); groups.push([list.length, n, x.length]); rows.push(x); }
    const body = new Uint8Array(rows.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of rows) { body.set(x, at); at += x.length; }
    let nonce = this.#line?.nonce ?? (await this.read()).nonce;
    for (let k = 0; ; k++) {
      const head = { at: b.at, by: this.#signer.pub, chars: groups.reduce((n, g) => n + g[1], 0), from, groups, hash, height: b.height, marks, nonce, writer: b.author, written: b.sig };
      if (this.#line !== null) this.#line = { ...this.#line, nonce: undefined };
      const r = await this.#ask('put', [head, await this.#signer.sign(putText(this.#node().genesisHash, head))], { body });
      if (r.why !== 'nonce' || k > 0) return r;
      nonce = r.nonce;
    }
  }
}
