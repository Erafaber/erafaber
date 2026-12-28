// NEIGHBOURS, FOR THE TESTS ALONE (blockchain/README.md, "The World in a tab"): other players in the same worker, so that a World of one tab has somebody to fight and to trade with. blockchain/tab/build.mjs --test, and no other
// build, holds this module and names it in the place of world.js: it opens the same World by the same function and puts its neighbours beside it. Each is a whole player: its own key, the same after a reload, its own node, driver and
// seat (player.js), joined to the others in memory and sharing the shelf. It does what a player does, by the commands and tools of SPEC.md, and nothing is written into a state by hand.
//
//   const world = await openWorld(options)      as in world.js; world.beside: what follows
//   beside.ask({ do: 'make', name })            a player more, who claims a land by itself -> {i, name, pub}. It takes the World from the shelf, so it lives some 15 s after the World's first copy is on it (block 60, a minute)
//   beside.ask({ do: 'list' })                  -> [{i, name, pub, plot, begun, phase, height, hash, away, wrong}]
//   beside.ask({ do: 'call', i, what })         what: {tool, args} or a command {t, ...} -> {ok: true, result} | {ok: false, error}
//   beside.ask({ do: 'away', i, on })           its computer is closed (on: true) or opened again
//   beside.ask({ do: 'world' })                 the World's own figures (world.js stats)
// In a worker the page asks the same by a message {k: 'beside', id, what}, answered {k: 'reply', id, value}, a refusal as {error}: window.__game.local._request('beside', { what }).
import { ed25519 } from '../src/crypto.js';
import { Node } from '../src/node.js';
import * as own from './world.js';
import { Player } from './player.js';
import { parsed } from './store.js';

/** Messages between players of one worker take a moment, as any. */
const WAY = 5;
/** Neighbours at most: each runs every block again. */
const MOST = 5;

class Beside {
  #o; #ears = new Map(); #list = []; #asked = new Map(); #ids = 0; #timer = null; #lived = false;
  constructor(o) { this.#o = o; }
  /** The link of one player: it reaches the others, or nobody while he is alone (src/keeper.js). When the page opens the player of the tab is the first there: he need not listen for those who come after him. */
  link(pub) {
    const all = this.#ears, { me, timers } = this.#o, first = () => pub === me.pub && !this.#lived;
    return { get nobody() { return first() || all.size === 0 || (all.size === 1 && all.has(pub)); }, send: (to, text) => { for (const [k, ear] of all) if (k !== pub && (to === null || to === k)) timers.setTimeout(() => { if (all.get(k) === ear) ear(pub, text); }, WAY); } };
  }
  hears(pub, keeper) { this.#ears.set(pub, (from, text) => keeper.take(from, text)); }
  async begin(world) {
    this.world = world; this.#name = 'beside/' + this.#o.me.pub; this.hears(this.#o.me.pub, world.player.keeper);
    for (const { name, seed } of parsed(await this.#o.storage.get(this.#name) ?? '[]') ?? []) await this.#add(name, seed);
    this.#tick();
  }
  #name = '';
  async #add(name, seed) {
    const { crypto = ed25519 } = this.#o, { clock } = this.world, me = await crypto.signer(seed), N = { asked: false, away: false, i: this.#list.length, me, name, seed, tried: 0 }; this.#list.push(N);
    await this.#live(N, await Node.create({ clock, crypto, genesis: this.world.genesis, signer: me })); return N;
  }
  async #live(N, node) {
    const { timers, random } = this.#o, { clock } = this.world, { pub } = N.me;
    N.player = new Player({ clock, link: this.link(pub), me: N.me, node, on: { answered: (list) => { for (const { id, ...a } of list) { const done = this.#asked.get(id); this.#asked.delete(id); done?.(a); } } }, random, shelf: this.world.shelf, texts: this.world.texts, timers });
    this.hears(pub, N.player.keeper); N.player.start();
  }
  #tick() { this.#timer = this.#o.timers.setTimeout(() => { if (this.world.player.keeper.info.phase === 'live') this.#lived = true; for (const N of this.#list) if (!N.away) { N.player.second(); this.#claims(N); } this.#tick(); }, 1000); }
  /** Who holds no land claims one, again and again, like the player of the tab. */
  #claims(N) {
    const { seat, keeper } = N.player; if (seat === null || seat.page.plot !== null || N.asked || keeper.info.phase !== 'live') return;
    N.asked = true; this.#call(N, { name: N.name, t: 'join' }).then(() => { N.asked = false; });
  }
  #call(N, what) { return new Promise((done) => { const id = ++this.#ids; this.#asked.set(id, done); N.player.call(id, what); }); }
  stop() { if (this.#timer !== null) this.#o.timers.clearTimeout(this.#timer); this.#timer = null; for (const N of this.#list) N.player.stop(); }

  async ask(q) {
    if (q.do === 'world') return this.world.stats();
    if (q.do === 'list') return this.#list.map(({ away, i, me, name, player }) => { const plot = player.seat?.page.plot ?? null; return { away, begun: plot !== null && player.seat.page.world.reader.begun(plot), hash: player.node.head.hash, height: player.node.head.height, i, name, phase: player.keeper.info.phase, plot, pub: me.pub, wrong: String(player.lastError ?? player.seat?.lastError ?? '') || null }; });
    if (q.do === 'make') {
      if (this.#list.length >= MOST) return { error: MOST + ' neighbours at most' };
      const N = await this.#add(String(q.name), this.#o.seed()); await this.#o.storage.put(this.#name, JSON.stringify(this.#list.map(({ name, seed }) => ({ name, seed })))); return { i: N.i, name: N.name, pub: N.me.pub };
    }
    const N = this.#list[q.i]; if (N === undefined) return { error: 'no such neighbour: ' + q.i };
    if (q.do === 'away') { if (q.on && !N.away) { N.away = true; N.player.stop(); this.#ears.delete(N.me.pub); } else if (!q.on && N.away) { N.away = false; this.hears(N.me.pub, N.player.keeper); N.player.start(); } return { away: N.away }; }
    if (q.do === 'call') return N.player.seat === null ? { error: 'This neighbour has no World yet.', ok: false } : this.#call(N, q.what);
    return { error: 'unknown: ' + q.do };
  }
}

export async function openWorld(o) {
  const beside = new Beside(o), world = await own.openWorld({ ...o, link: () => beside.link(o.me.pub) }), stop = world.stop.bind(world);
  await beside.begin(world); world.beside = beside; world.stop = () => { beside.stop(); stop(); };
  if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof document === 'undefined') self.addEventListener('message', ({ data: m }) => {
    if (m?.k === 'beside') beside.ask(m.what).catch((e) => ({ error: String(e.message ?? e) })).then((value) => self.postMessage({ id: m.id, k: 'reply', value }));
  });
  return world;
}
