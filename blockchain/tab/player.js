// One player at a node of the World (blockchain/CONTRACT.md, "Row 12c4"): its Node, the driver that makes it live (src/keeper.js) and the seat that says what its key signs (game/seat.js), joined. The one whose tab it is
// (world.js) and, in the tests alone, those beside him (neighbours.js) are the same. Plain ES module: no DOM, no clock of its own, nothing of the page (client/).
//
//   const p = new Player({ node, me: {pub, sign}, link, shelf, clock, timers, random, storage, texts, memory, on })
//     texts: the World's nine programs by name (game/lands.js Lands); memory: what page.memory gave before
//     calls, keep(text) -> Promise: the calls of several orders that were under way when the page closed (what keep was given last, read), and the place that keeps them: written before the orders they are about are signed. Without
//       keep nothing outlives the page. They go on by themselves; their answers have ids that begin with 'again'
//     on: { said({states, messages}), answered([{id, ok, result | error}, ...]), told(event of the driver), made() }: each may be missing
//   p.watch()                             it only watches from here on, until p.start(): what others play is shown, and nothing is signed
//   p.start(), p.stop(), p.second()       second(): once a second, for calls that wait
//   p.open()                              everything the page must know, as messages (seat.open); null while the World is being made
//   p.call(id, what)                      a call of the player's; its answer comes to on.answered, once
//   p.seat, p.keeper, p.node              seat: null while the World is being made
import { canon } from '../src/canon.js';
import { Keeper } from '../src/keeper.js';
import { CLAIMS } from '../game/lands.js';
import { Seat } from '../game/seat.js';

/** Blocks within which the orders of the time before have entered, or something is wrong with them. */
const ENTER = 10;
/** What a land asks for by itself (game/seat.js). */
const AUTO = new Set(['again', 'collapse', 'take', 'turn']);
const STUCK = 'The last order of it has not entered the World and may still be applied. Look at get_land to see what stands before you ask for the rest.';

export class Player {
  #orders = new Set(); // hashes of the last orders of the player's calls
  #on; #clock; #texts; #memory; #signing = Promise.resolve(); #asked = false; #keep; #left; #kept; #by = null;
  seat = null; lastError = null;
  constructor({ node, me, link, shelf, clock, timers, random, storage = null, texts, memory = null, calls = [], keep = null, on = {} }) {
    this.node = node; this.me = me; this.#clock = clock; this.#texts = texts; this.#memory = memory; this.#on = on; this.#left = calls; this.#kept = JSON.stringify(calls); this.#keep = keep;
    this.keeper = new Keeper({ clock, land: me, link, node, random, shelf, storage, tell: (e) => this.#told(e), timers });
    node.listen((what) => this.#heard(what));
    this.#sit();
  }
  /** The World's own seconds do not matter to a call: only how long it waits. */
  get #now() { return Math.floor(this.#clock() / 1000); }
  start() { this.keeper.start(); }
  watch() { this.keeper.start(true); }
  stop() { this.keeper.stop(); }
  second() { if (this.seat !== null) this.#answer(this.seat.late(this.#now)); this.#sign(); }
  open() { return this.seat === null ? null : this.seat.open(this.#head); }
  get #head() { const { hash, height } = this.node.head; return { genesis: this.node.genesisHash, hash, height }; }
  /** The World is made when chain.claims says so: before that there is nothing to look at. */
  #sit() {
    if ((this.node.read(CLAIMS + '/sealed') ?? null) === null) return false;
    this.seat = new Seat({ get: (k) => this.node.read(k), memory: this.#memory, texts: this.#texts, who: this.me.pub }); this.seat.open(this.#head);
    return true;
  }
  /** What the node tells once a block is stored: from here on it may be shown. */
  #heard(what) {
    if (this.seat === null) { if (this.#sit()) this.#on.made?.(); return; }
    const { states, messages, answers } = this.seat.heard(what, this.#now);
    this.#on.said?.({ messages, states }); this.#answer(answers); this.#sign();
  }
  /** An order given up: whoever waits for it is answered. answered: it was one of a call's that had its answer already, so whoever asked thinks that it was done. */
  #told(e) {
    let answered = false; if (e.type === 'order' && e.what === 'lost' && this.seat !== null) { const list = this.seat.dropped(e.hash, this.#now); answered = this.#orders.has(e.hash) && !list.some((a) => !a.ok && /was dropped before a block held it/.test(a.error)); this.#answer(list); }
    this.#on.told?.(answered ? { ...e, answered } : e);
  }
  #answer(list) { if (list.length > 0) this.#on.answered?.(list); }
  call(id, what) { this.#answer(this.seat.call(id, what, this.#now)); this.#sign(); }
  /** The calls the page was closed on. Their last orders are kept by the driver and enter first: only then does the state say how far each came. */
  #goOn() {
    this.#by ??= this.node.head.height + ENTER; const waits = this.keeper.info.waiting > 0; if (waits && this.node.head.height < this.#by) return false;
    const list = this.#left; this.#left = []; this.#answer(waits ? list.map((_, i) => ({ error: STUCK, id: 'again ' + i, ok: false })) : this.seat.again(list, this.#now)); return true;
  }
  /** What of the calls must outlive the page is stored before their orders are signed; where it cannot be, they are not. */
  async #keeps(orders) {
    if (this.#keep === null) return true; const text = JSON.stringify(this.seat.kept()); if (text === this.#kept) return true;
    try { await this.#keep(text); this.#kept = text; return true; } catch { for (const { key } of orders) this.#answer(this.seat.dropped(key, this.#now)); return false; }
  }
  /** Signs what the seat gives, one order after another. While the driver does not live yet nothing is signed, and the calls wait. (A block that holds an order is heard after the driver answered it: src/keeper.js does one thing at a time.) */
  #sign() {
    if (this.#asked) return; this.#asked = true;
    this.#signing = this.#signing.then(async () => {
      this.#asked = false;
      if (this.seat === null || this.keeper.info.phase !== 'live') return;
      if (this.#left.length > 0 && !this.#goOn()) return;
      const { orders, answers } = this.seat.next(this.#now); this.#answer(answers); if (!await this.#keeps(orders)) return;
      for (const { key, program, entry, input } of orders) {
        const r = await this.keeper.order({ entry, input: canon(input), kind: 'call', program });
        if (r.ok) { if (AUTO.has(entry) === false) { this.#orders.add(r.hash); if (this.#orders.size > 256) this.#orders.delete(this.#orders.values().next().value); } this.seat.signed(key, r.hash); } else this.#answer(this.seat.dropped(key, this.#now));
      }
    }).catch((e) => { this.lastError = e; });
  }
}
