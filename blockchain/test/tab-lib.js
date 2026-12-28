// What the tests of the World in the tab share (blockchain/CONTRACT.md, "Row 12c4"): a browser in simulated time. Its clock moves only when it is told, its storage is in memory and can stop at any write, its key is a test's.
//   const B = new Browser(); const w = await B.open(); w.join('Ada'); await B.run(12000); B.page: what the page was told; await B.close(); await B.open()
//   B.skew: ms by which this computer's clock is wrong; its timers and its stopwatch go on whatever is done to it
import fs from 'node:fs';
import { Mirror } from '../game/page.js';
import { sha256 } from '../src/sha256.js';
import { openWorld } from '../tab/world.js';
import { person, quickCrypto } from './keepers-bench.js';
import { Clock, dice } from './keepers-sim.js';
import { claimNumbers } from './lands-claims.js';
import { ALL_TEXTS, NUM } from './lands-terrain.js';

const charter = fs.readFileSync(new URL('../CHARTER.md', import.meta.url), 'utf8');
export const DATA = Object.freeze({ charter, lands: {}, num: NUM, texts: ALL_TEXTS });
/** A World in which a land opens at every block, as a build for tests has it (blockchain/tab/build.mjs --test). */
export const QUICK = Object.freeze({ ...DATA, lands: claimNumbers({ every: 1 }) });
/** The same, and each land begins with goods for a town and the room for them. */
export const RICH = Object.freeze({ ...DATA, lands: claimNumbers({ every: 1, stock: { brick: 60, coin: 40, fiber: 80, food: 100, glass: 40, gold: 30, iron: 60, plank: 200, rope: 40, stone: 300, wood: 2000 } }), num: { ...NUM, store: { ...NUM.store, base: 6000 } } });

/** A storage whose browser dies at write number `dies` (counted over puts and deletes): that one is done or not (`done`), nothing after it is, and nobody hears of it any more. */
export class MortalStorage {
  all = new Map(); writes = 0; dies = Infinity; done = false; dead = false; names = []; fails = null;
  async get(name) { return this.dead ? new Promise(() => {}) : this.all.get(name); }
  async list(prefix) { return [...this.all.keys()].filter((k) => k.startsWith(prefix)).sort(); }
  async #write(name, fn) {
    if (this.dead) return new Promise(() => {});
    this.writes++; this.names.push(name); if (this.fails !== null) throw this.fails;
    if (this.writes >= this.dies) { this.dead = true; if (this.done) fn(); return new Promise(() => {}); }
    return fn();
  }
  put(name, text) { return this.#write(name, () => { this.all.set(name, text); }); }
  delete(name) { return this.#write(name, () => { this.all.delete(name); }); }
  /** What a browser that opens anew finds. */
  again() { const s = new MortalStorage(); s.all = new Map(this.all); return s; }
}

export class Browser {
  opener = openWorld; clock = new Clock(); page = []; told = []; world = null; seeds = 0; skew = 0; #n = 0;
  constructor({ data = DATA, key = 1, seed = 'a browser', storage = new MortalStorage(), ...more } = {}) { this.data = data; this.key = key; this.rnd = dice(seed); this.storage = storage; this.more = more; }
  get timers() { return this.clock.timers; }
  async open(more = {}) {
    const me = await person(this.key), life = ++this.#n, mine = (fn) => (x) => { if (life === this.#n) fn(x); };
    this.mirror = new Mirror(); this.page = []; this.told = [];
    this.world = await this.opener({
      clock: () => this.clock.now + this.skew, stopwatch: () => this.clock.now, crypto: quickCrypto, data: this.data, me, post: mine((m) => { const c = JSON.parse(JSON.stringify(m)); this.page.push({ m: c, when: this.clock.now }); this.mirror.take([c]); }), random: this.rnd, seed: () => sha256('a World of the tab ' + this.key + ' ' + ++this.seeds), storage: this.storage, tell: mine((e) => this.told.push(e)), timers: this.timers, ...this.more, ...more,
    });
    return this.world;
  }
  run(ms) { return this.clock.run(ms); }
  /** The browser is closed: nothing of it goes on. */
  close() { this.#n++; this.world?.stop(); this.world = null; }
  /** Runs until `is` says so; the seconds it took. */
  async until(is, most = 60) { const from = this.clock.now; while (!is()) { if (this.clock.now - from > 1000 * most) throw new Error('not within ' + most + ' s: ' + is); await this.clock.run(100); } return (this.clock.now - from) / 1000; }
  of(t) { return this.page.filter((x) => x.m.t === t).map((x) => x.m); }
  /** Joins and plays until the land is there and begun. */
  async settle(name = 'Ada') { this.world.join(name); return this.until(() => { const s = this.world.player.seat; return s !== null && s.page.plot !== null && s.page.world.reader.begun(s.page.plot) && this.of('welcome').some((m) => m.you.plotId !== null); }); }
  #ids = 0;
  /** A tool asked as the page asks it, answered. */
  async tool(name, args = {}, most = 60) { const id = 't' + ++this.#ids; this.world.take({ args, id, name, t: 'tool' }); await this.until(() => this.page.some((x) => x.m.t === 'toolResult' && x.m.id === id), most); return this.page.find((x) => x.m.t === 'toolResult' && x.m.id === id).m; }
}
