// What the tests of a World that several people share have in common (blockchain/CONTRACT.md, "Row 12c5b"), in simulated time: the place that joins them (the relay's own desk and shelf, and the players' rooms as client/relay-link.js and the relay's limits have them), and any
// number of browsers, each with a clock, a storage and a key of its own. The rooms with their real seals, signatures and stamps are the matter of test/real/chain-world.test.js.
//   const G = await Group.make({ data, seed }); const A = await G.open(0); await G.settle(A, 'Ada'); await G.run(5000); G.place.stop(); await G.place.start(); A.close(); await A.open()
import assert from 'node:assert/strict';
import { sha256 } from '../src/sha256.js';
import { Back } from '../relay/back.js';
import { codec } from '../relay/codec-node.js';
import { Desk } from '../relay/desk.js';
import { begun, firstCopy, founding } from '../relay/found.mjs';
import { SocketShelf } from '../relay/client.js';
import { isAsked, roomsOf } from '../relay/wire.js';
import { hereText } from '../tab/players.js';
import { many } from './lands-seat.js';
import { person, quickCrypto, quickSig } from './keepers-bench.js';
import { Clock, Store, dice, settle } from './keepers-sim.js';
import { Browser, DATA, MortalStorage, QUICK, RICH } from './tab-lib.js';

export { DATA, QUICK, RICH, settle };
/** So many at once and so many a second. */
class Bucket { constructor(most, rate, now) { Object.assign(this, { at: now, left: most, most, rate }); } take(n, now) { this.left = Math.min(this.most, this.left + ((now - this.at) * this.rate) / 1000); this.at = now; if (this.left < n) return false; this.left -= n; return true; } }

/** The relay: one address, /relay, for the shelf and the players' rooms. delay: ms each way; pace: ms a block takes to run there; cut: addresses that cannot reach it (or 'all'); mute: those whose rooms' messages it does not pass on; drop: what becomes of one message of the rooms, true: lost, a number: passed on so many ms later; again: a word for the open room that it refuses for its pace goes again for 45 s, as client/relay-link.js has it (else it is lost, which is worse). */
export class Place {
  delay = 30; pace = 10; cut = new Set(); mute = new Set(); sockets = new Set(); up = false; took = []; refused = {}; passed = 0; chars = 0; #tokens = 0; #open = new Map(); drop = null; again = false; waiting = new Map();
  constructor({ clock, genesis, seed = 'place', storage = new Store() }) { Object.assign(this, { clock, genesis, rnd: dice(seed), storage }); }
  async start() {
    const clock = () => this.clock.now, back = new Back({ clock, codec, crypto: quickCrypto, genesis: this.genesis, pause: () => (this.pace > 0 ? new Promise((r) => this.clock.add(r, this.pace)) : null), storage: this.storage });
    this.back = back; this.desk = await new Desk({ back, clock, crypto: quickCrypto, genesis: this.genesis, note: (e) => { if (e.type === 'took') this.took.push({ ...e, when: this.clock.now }); if (e.type === 'refused') this.refused[e.why] = (this.refused[e.why] || 0) + 1; }, random: this.rnd, timers: this.clock.timers, token: () => 'token ' + ++this.#tokens }).open();
    this.up = true; return this;
  }
  /** Killed: whoever was connected hears that it closed. */
  stop() { this.up = false; for (const s of [...this.sockets]) s.end(); this.desk?.stop(); }
  /** One of the genesis's author brings the first copy, as found.mjs does. */
  async first(signer) { const node = await begun({ clock: () => this.clock.now, crypto: quickCrypto, genesis: this.genesis, signer }); let guest = null; const c = new SocketShelf({ codec, node: () => node, send: (t) => guest.hear(t), signer }); guest = this.desk.guest((t) => c.hear(t)); const p = firstCopy({ node, shelf: c }); let done = false; p.finally(() => { done = true; }).catch(() => {}); while (!done) { await this.clock.run(50); await settle(); } return p; }
  gone(who) { return !this.up || this.cut.has(who) || this.cut.has('all'); }
  /** The WebSocket of the browser at address `who`. */
  WebSocket(who) {
    const place = this;
    return class {
      readyState = 0; #ears = { close: [], error: [], message: [], open: [] }; rooms = new Map();
      constructor(url) { this.who = who; this.url = url; place.clock.add(() => { if (this.readyState !== 0) return; if (place.gone(who)) { this.end(); return; } this.readyState = 1; place.sockets.add(this); this.guest = place.desk.guest((t) => this.in(t), () => this.end()); this.#tell('open', {}); }, 2 * place.delay); }
      addEventListener(kind, fn) { this.#ears[kind].push(fn); }
      #tell(kind, e) { for (const fn of this.#ears[kind]) fn(e); }
      in(text) { place.clock.add(() => { if (this.readyState === 1 && !place.gone(who)) this.#tell('message', { data: text }); }, place.delay); }
      send(text) { if (this.readyState !== 1) throw new Error('not open'); place.clock.add(() => { if (!place.sockets.has(this) || place.gone(who)) return; if (isAsked(text)) this.guest.hear(text); else place.#pass(this, text); }, place.delay); }
      close() { this.end(); }
      end() { if (this.readyState === 3) return; this.readyState = 3; place.sockets.delete(this); this.guest?.gone(); place.clock.add(() => this.#tell('close', {}), 1); }
    };
  }
  #pass(from, text, since = this.clock.now) {
    const [what, room, m] = JSON.parse(text);
    if (what === 'JOIN') { from.rooms.set(room, true); return; }
    if (what === 'LEAVE') { from.rooms.delete(room); return; }
    // the published relay's: ten messages of an open room at once from one address, and one in six seconds
    if (m.open) { const address = from.who.split('/')[0], b = this.#open.get(address) ?? new Bucket(10, 1 / 6, this.clock.now); this.#open.set(address, b); if (!b.take(m.parts, this.clock.now)) { this.refused.open = (this.refused.open || 0) + 1; if (this.again && this.clock.now - since < 45000) { const n = (by) => this.waiting.set(from.who, (this.waiting.get(from.who) ?? 0) + by); n(1); this.clock.add(() => { n(-1); if (this.sockets.has(from) && !this.gone(from.who)) this.#pass(from, text, since); }, 1000 * m.parts * 6 + this.rnd() * 500); } return; } }
    this.passed++; this.chars += text.length; const drop = this.drop?.(m, room, from.who); if (this.mute.has(from.who) || drop === true) return;
    const on = () => { for (const s of this.sockets) if (s !== from && s.rooms.has(room)) s.in(text); }; if (typeof drop === 'number') this.clock.add(on, drop); else on();
  }
  /** What a page hands in as `shared.rooms`: the rooms over its socket; the limits for keys that hold no land are those of client/relay-link.js. */
  rooms(who) {
    const place = this;
    return ({ WebSocket, genesis, me, onChange, onMessage, secret, url }) => {
      const mine = secret ?? sha256('transport ' + who + ' ' + this.rnd()), transport = sha256('public ' + mine), names = new Map(); let ws = null, over = false, accepted = new Map(), tries = 0; const keys = new Map(), all = new Bucket(60, 20, this.clock.now);
      const R = { transport, secret: mine, up: false, stats: { strangers: 0, tooFast: 0, unknown: 0 }, get waiting() { return place.waiting.get(who) ?? 0; },
        close() { over = true; ws?.close(); }, async join(name, { listen = true, open = false } = {}) { names.set(name, { listen, open }); if (listen && R.up) ws.send(JSON.stringify(['JOIN', name])); }, leave(name) { names.delete(name); if (R.up) ws.send(JSON.stringify(['LEAVE', name])); },
        async send(name, data) { const r = names.get(name); assert.ok(r !== undefined, 'joined first'); assert.ok(data.length <= 4 * 1024 * 1024 - 1, 'too long for the link'); if (!R.up) throw new Error('not up'); ws.send(JSON.stringify(['SAY', name, { data, genesis, land: me.pub, open: r.open, parts: Math.ceil(data.length / 16384), sig: quickSig(me.pub, transport), transport }])); },
        setAccepted(list) { accepted = new Map(list.map((e) => [e.transport, e.land])); } };
      const hear = (e) => {
        const [, name, m] = JSON.parse(e.data), r = names.get(name), now = this.clock.now; if (r?.listen !== true || m.genesis !== genesis || m.sig !== quickSig(m.land, m.transport)) return;
        const known = accepted.get(m.transport) === m.land;
        if (!known) { if (!r.open) { R.stats.unknown++; return; } const b = keys.get(m.land) ?? new Bucket(12, 1 / 30, now); keys.set(m.land, b); if (m.parts > 4 || !b.take(m.parts, now) || !all.take(m.parts, now)) { R.stats.tooFast++; return; } R.stats.strangers++; }
        onMessage({ data: m.data, land: m.land, stranger: !known, transport: m.transport });
      };
      const open = () => { if (over) return; const s = new WebSocket(url); ws = s; let done = false; const end = () => { if (done) return; done = true; if (R.up) { R.up = false; onChange(); } if (!over) this.clock.add(open, Math.min(30000, 1000 * 2 ** tries++)); }; s.addEventListener('open', () => { tries = 0; for (const [name, r] of names) if (r.listen) s.send(JSON.stringify(['JOIN', name])); R.up = true; onChange(); }); s.addEventListener('message', hear); s.addEventListener('close', end); s.addEventListener('error', end); };
      queueMicrotask(open); return R;
    };
  }
}

/** A browser of a World that several share. address: 'house/1' and 'house/2' are two browsers behind one address. */
export class Page extends Browser {
  constructor(G, key, { address = 'address ' + key, ...more } = {}) { super({ data: G.data, key, seed: G.seed + ' browser ' + address, ...more }); this.G = G; this.address = address; this.clock = G.clock; }
  async open(more = {}) {
    const { G } = this; let w = null, bad = null; super.open({ codec, shared: { pin: this.pin ?? G.pin, rooms: G.place.rooms(this.address), socket: { WebSocket: G.place.WebSocket(this.address), url: 'ws://place/relay' } }, ...more }).then((x) => { w = x; }, (e) => { bad = e; });
    while (w === null && bad === null) await settle(); if (bad !== null) throw bad; return w;
  }
  get node() { return this.world.node; }
  get info() { return this.world.player.keeper.info; }
  get shared() { return this.told.filter((e) => e.type === 'shared').at(-1); }
  get live() { return this.world !== null && this.info.phase === 'live' && this.shared?.coming === ''; }
  get plot() { return this.world?.player.seat?.page.plot ?? null; }
  /** The lines of what happened that the page was told. */
  get lines() { return this.of('event').filter((m) => m.kind === 'notice').map((m) => m.text); }
  get warned() { return this.told.filter((e) => e.type === 'warn').at(-1)?.text ?? ''; }
  /** The parts of land p as this page shows them. */
  parts(p) { return this.mirror.plots[p]?.parts ?? []; }
  /** Puts `n` small parts on its own land: the tool's answer. */
  build(n = 1, most = 30) { return this.tool('place_parts', { parts: many({ seat: this.world.player.seat }, n) }, most); }
}
/** A key that holds no land and writes what it likes into the rooms, over a socket of its own. */
export class Stranger {
  heard = 0; #n = 0;
  constructor(G, key, address = 'stranger ' + key) { Object.assign(this, { G, address, key }); }
  async open() { this.me = await person(this.key); this.R = this.G.place.rooms(this.address)({ WebSocket: this.G.place.WebSocket(this.address), genesis: this.G.pin.genesis, me: this.me, onChange() {}, onMessage: () => { this.heard++; }, secret: null, url: '' }); this.names = roomsOf(this.G.pin.genesis); await this.R.join(this.names.open, { open: true }); await this.R.join(this.names.all, {}); await this.G.run(500); return this; }
  async here(since = this.G.clock.now) { return [this.R.transport, since, await this.me.sign(hereText(this.G.pin.genesis, this.me.pub, this.R.transport, since))]; }
  async say(x, room = this.names.open) { if (!this.R.up) return; if (room !== this.names.open) await this.R.join(room, { listen: false }); await this.R.send(room, typeof x === 'string' ? x : 'a' + JSON.stringify(x)); }
  close() { this.R.close(); }
}

export class Group {
  pages = []; #marks = new Map(); two = [];
  static async make({ at = null, data = QUICK, seed = 'group', first = true } = {}) {
    const G = new Group(); G.seed = seed; G.data = data; G.clock = new Clock(); G.founder = await person('founder'); const { pin, genesis } = founding({ data, founder: G.founder.pub, now: at ?? G.clock.now, seed: sha256('seed of ' + seed) }); G.pin = pin; G.genesis = genesis; G.place = await new Place({ clock: G.clock, genesis, seed }).start();
    if (first) await G.place.first(G.founder); return G;
  }
  page(key, more) { const p = new Page(this, key, more); this.pages.push(p); return p; }
  async open(key, more) { const p = this.page(key, more); await p.open(); return p; }
  /** The clock goes on; every second the living are looked at: two that are on chains of their own are remembered. */
  async run(ms) { for (let left = ms; left > 0; left -= 1000) { await this.clock.run(Math.min(1000, left)); this.look(); } }
  look() { for (const p of this.pages) if (p.world !== null && p.live) { const { height, hash } = p.node.head; if (!this.#marks.has(height)) this.#marks.set(height, new Map()); this.#marks.get(height).set(hash, [...(this.#marks.get(height).get(hash) ?? []), p.key]); } }
  async until(is, most = 60) { const from = this.clock.now; while (!is()) { if (this.clock.now - from > 1000 * most) throw new Error('not within ' + most + ' s: ' + is); await this.clock.run(100); this.look(); } return (this.clock.now - from) / 1000; }
  /** Joined, with a land that has begun, and shown. */
  async settle(p, name, most = 60) { p.world.join(name); return this.until(() => p.live && p.plot !== null && p.world.player.seat.page.world.reader.begun(p.plot) && p.of('welcome').some((m) => m.you.plotId !== null), most); }
  get there() { return this.pages.filter((p) => p.world !== null); }
  /** Every open page holds the same block and the same state at the highest height all have; those of `list` only. */
  async same(list = this.there) { const h = Math.min(...list.map((p) => p.node.head.height)), hashes = new Set(list.map((p) => p.node.hashAt(h))); assert.equal(hashes.size, 1, 'one block at ' + h + ': ' + list.map((p) => p.key + ' ' + String(p.node.hashAt(h)).slice(0, 8)).join(', ')); assert.ok(!hashes.has(undefined)); return h; }
  close() { for (const p of this.there) p.close(); this.place.stop(); }
}
/** `n` people in one house, each with a land. */
export async function house(n, o) { const G = await Group.make({ data: RICH, ...o }), pages = []; for (let k = 1; k <= n; k++) { const p = await G.open(k, { address: 'house/' + k }); await G.settle(p, 'P' + k, 200); pages.push(p); } return { G, pages }; }
/** Are these pages on one chain, as far as all of them have come? */
export const one = (list) => { const h = Math.min(...list.map((p) => p.node.head.height)); return new Set(list.map((p) => p.node.hashAt(h))).size === 1; };
export { MortalStorage };
