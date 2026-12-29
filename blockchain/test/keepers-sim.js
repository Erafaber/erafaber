// Lands that live (src/keeper.js) in simulated time, on the cheap World of keepers-bench.js: a clock that only moves when it is told, a network that delays,
// loses, repeats and cuts, computers whose clocks are wrong, players who give orders. No test waits: an hour of a World passes in as long as its blocks take to run.
//   const S = new Sim({seed}); await S.found(count); await S.join(i, {off, storage}); await S.run(ms); S.cut([[0, 1], [2, 3]]); S.heal()
//   S.shelf: the place that keeps the last copy of the World (src/shelf.js), which can be away for some or all, slow, lose answers, give an old line, and is given false copies by liars
// The same seed gives the same run. Signatures are quickCrypto's: every piece of work is a microtask, so a turn of the event loop between two timers settles all of it.
import { hash } from '../src/crypto.js';
import { Node, MemoryStorage } from '../src/node.js';
import { Keeper } from '../src/keeper.js';
import { canon, isRecord, parseCanon } from '../src/canon.js';
import { blockHash, chainParams, orderHash } from '../src/chain.js';
import { EMPTY, shelfTakes } from '../src/shelf.js';
import { Lands9, T0, order, quickCrypto } from './keepers-bench.js';

export function dice(seed) {
  let s = parseInt(hash('dice ' + seed).slice(0, 12), 16) % 2147483647 || 1;
  return () => { s = (s * 48271) % 2147483647; return (s - 1) / 2147483646; };
}
// a turn of the event loop: in a browser, a message to oneself
const port = typeof setImmediate === 'function' ? null : new MessageChannel();
export const settle = () => new Promise((r) => { if (port === null) setImmediate(r); else { port.port1.onmessage = r; port.port2.postMessage(0); } });

export class Clock {
  now = T0; #heap = []; #n = 0;
  add(fn, ms) {
    const x = { at: this.now + Math.max(1, Math.trunc(ms)), fn, n: this.#n++ }, h = this.#heap;
    let i = h.push(x) - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (!less(x, h[p])) break; h[i] = h[p]; i = p; }
    h[i] = x;
    return x;
  }
  #pop() {
    const h = this.#heap, top = h[0], x = h.pop();
    if (h.length > 0) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && less(h[c + 1], h[c])) c++; if (!less(h[c], x)) break; h[i] = h[c]; i = c; } h[i] = x; }
    return top;
  }
  async run(ms) {
    const end = this.now + ms;
    while (this.#heap.length > 0 && this.#heap[0].at <= end) { const x = this.#pop(); if (x.off) continue; this.now = Math.max(this.now, x.at); x.fn(); await settle(); }
    this.now = end;
  }
  /** The timers of a computer whose clock is `off` ms wrong: they run at the same pace. */
  get timers() { return { clearTimeout: (x) => { if (x) x.off = true; }, setTimeout: (fn, ms) => this.add(fn, ms) }; }
}
const less = (a, b) => a.at < b.at || (a.at === b.at && a.n < b.n);

/**
 * The shelf in simulated time. away: the lands that do not reach it ('all': nobody); delay: ms each way; lose: how often an answer is lost, after what was asked is done (its promise never settles); old: how often
 * a reading gives a line of before. log: every copy it took, {by, hash, height, when, why, line}.
 */
export class Shelf {
  away = new Set(); lose = 0; old = 0; log = []; refused = {}; seen = new Map(); lies = new Set(); // seen: land -> the newest line it was given; lies: the hashes of the copies a liar gave (`by` is a word, not a land's number)
  #was = []; #turn = Promise.resolve();
  /** boot: nothing is on it yet; else the line begins with the genesis, as if those whose claims are in block 1 had marked it. */
  constructor(S, boot = false) {
    const { W } = S, held = W.people.map((p) => p.pub).sort();
    this.S = S; this.delay = S.delay; this.on = { chain: W.gh, crypto: quickCrypto, params: chainParams(W.genesis) };
    this.now = boot ? EMPTY : { copy: null, line: [{ at: 0, hash: W.gh, height: 0, holders: held, marked: held, taken: 0 }], number: 0 };
  }
  get line() { return this.now.line; }
  get second() { return Math.floor((this.S.now - T0) / 1000); }
  gone(i) { return this.away.has(i) || this.away.has('all'); }
  /** A copy put on it, by whoever `by` is: what shelfTakes says. */
  give(copy, by) {
    const p = this.#turn.then(async () => {
      const r = await shelfTakes(this.now, copy, this.second, this.on);
      if (r.took) this.took(r.shelf, by, r.why); else this.refused[r.why] = (this.refused[r.why] || 0) + 1;
      this.now = r.shelf;
      return r;
    });
    this.#turn = p.then(() => {}, () => {});
    return p;
  }
  /** It took a copy: `now` is the shelf before, `next` after. */
  took(next, by, why) {
    const { line } = next, [e] = line;
    if (typeof by === 'string') { this.lies.add(e.hash); if (this.S.guard) this.S.guard.lied(line); }
    this.#was.push(this.now); if (this.#was.length > 4) this.#was.shift(); this.log.push({ by, hash: e.hash, height: e.height, line, when: this.S.now - T0, why });
  }
  /** Everything on it is lost. */
  empty() { this.now = { ...EMPTY, number: this.now.number + 1 }; this.#was = []; }
  ask(i, work, chars = 0) {
    const { S } = this, ms = (n) => this.delay[0] + S.rnd() * (this.delay[1] - this.delay[0]) + n / 2000, no = () => new Error('the shelf does not answer');
    return new Promise((done, fail) => {
      S.clock.add(async () => {
        if (this.gone(i)) { fail(no()); return; }
        const x = await work();
        if (this.lose > 0 && S.rnd() < this.lose) return;
        S.clock.add(() => { if (this.gone(i)) { fail(no()); return; } if (x !== null && x.line !== undefined && x.number >= (this.seen.get(i)?.number ?? -1)) this.seen.set(i, x); done(x); }, ms(x === null || x.state === undefined ? 0 : x.state.length));
      }, ms(chars));
    });
  }
  /** One of the last lines it had, now and then (`old`), or null. */
  before() { return this.old > 0 && this.#was.length > 0 && this.S.rnd() < this.old ? this.#was[Math.floor(this.S.rnd() * this.#was.length)] : null; }
  /** What the keeper of land i is given of it. */
  of(i) {
    const said = (x = this.now) => ({ line: x.line, number: x.number });
    return {
      get: (h) => this.ask(i, () => (this.now.copy !== null && this.line[0].hash === h ? this.now.copy : null)),
      put: (copy) => this.ask(i, async () => { await this.give(copy, i); return said(); }, copy.block.length + (copy.state ?? '').length),
      read: () => this.ask(i, () => said(this.before() ?? this.now)),
    };
  }
}

/** A storage of names in memory, for texts and bytes. */
export class Store { m = new Map(); async get(k) { return this.m.get(k); } async put(k, v) { this.m.set(k, v); } async delete(k) { this.m.delete(k); } async list(p) { return [...this.m.keys()].filter((k) => k.startsWith(p)).sort(); } }
/** The shelves a simulation may have, and the one of those that do not say which: the one that counts marks, until shelf-sim.js, which needs Node, is imported: then the relay's, which runs the blocks. */
export const SHELVES = { counts: Shelf }, SHELF = { kind: 'counts' };

/**
 * What must hold at every second of a life, of the honest lands (blockchain/CONTRACT.md, "Row 12c2", "What must hold"): what does not goes to S.wrong. Two that have reached the shelf and each other since then, with clocks that let them take part, are on one chain within
 * two minutes of the first copy that only one of their chains holds (a false one aside: whoever opened its page while it was the last took it, and comes back when it is gone); nobody leaves more than 240 blocks from the first with something of its own in it; nobody writes more than 120 blocks above the last copy it read and
 * holds; and with somebody there who reaches the shelf the World goes on. worst: the longest and the most of each.
 *   A false copy (lied) is settled when the shelf takes it, by who lives then: the honest lands that held one at the last true copy before it, whose chain holds that copy and who reach the shelf. When they are more than the lands
 * of its makers that held one there (none, for keys without a land), it is gone from the line within two minutes and moves none of them, as long as so many of them go on living: whoever closes its page, loses the shelf or
 * comes back from a sleep is none of them any more, for who comes back takes the last copy whatever it is. That one of them went to it is no such end: it is the fault looked for. open: a copy came that the contract leaves
 * open ("What it does not close"), or became so: what comes after it says nothing. What a land lost by a false copy counts like all else.
 */
export class Guard {
  worst = { apart: 0, above: 0, left: 0, lost: 0, still: 0, turned: 0 }; falsely = 0; open = false; blocks = new Map(); #heads = new Map(); #reached = new Map(); #apart = new Map(); #linked = new Map(); #wrote = 0; #turn = null; #turned = new Map(); #said = new Set(); #lies = new Map(); // of a false copy, by its hash: {base: the last true copy under it, by: the lands it may not move, entry, gang: how many lands of its makers held one at the copy before, open, when}
  constructor(S, { still = 150 } = {}) { this.S = S; this.still = still; for (const t of S.W.first) { const b = parseCanon(t); this.blocks.set(blockHash(b), { height: b.height, prev: b.prev, text: t }); } this.blocks.set(S.W.gh, { height: 0, prev: null, text: null }); }
  #fault(kind, text) { if (this.#said.has(kind)) return; this.#said.add(kind); this.S.wrong.push(Math.round((this.S.now - T0) / 1000) + ' s: ' + text); }
  /** A block somebody writes, x: the honest land that does. */
  wrote(x, { hash: h, height, prev }, text) {
    this.blocks.set(h, { height, prev, text });
    if (x === null) return;
    this.#wrote = this.S.now;
    const e = (this.S.shelf.seen.get(x.i)?.line ?? []).find((c) => (c.height === height ? c.hash === h : x.node.hashAt(c.height) === c.hash)), above = height - (e?.height ?? 0);
    this.worst.above = Math.max(this.worst.above, above);
    if (above > 120) this.#fault('above ' + x.i, 'land ' + x.i + ' writes block ' + height + ', ' + above + ' above the last copy it read and holds');
  }
  /** The shelf took a false copy: the newest of `line`. */
  lied(line) {
    const { S } = this, { lies } = S.shelf, [entry, under] = line, below = this.#lies.get(under?.hash), base = below === undefined ? line.find((e) => !lies.has(e.hash)) : below.base, liars = new Set([...S.liars.values(), ...[...S.live.values()].filter((x) => x.liar)].map((x) => x.pub)), when = S.now;
    // nobody has its block: it stands on the copy it says it goes on from
    if (!this.blocks.has(entry.hash)) this.blocks.set(entry.hash, { height: entry.height, prev: under?.hash ?? null, text: null });
    const by = new Set([...S.live.values()].filter((x) => base !== undefined && !liars.has(x.pub) && base.holders.includes(x.pub) && x.node.hashAt(base.height) === base.hash && ['behind', 'live'].includes(x.keeper.info.phase) && this.#there(x)));
    const lie = { base, by, entry, gang: base === undefined || !entry.marked.some((k) => base.holders.includes(k)) ? 0 : base.holders.filter((k) => liars.has(k)).length, open: false, when };
    this.#lies.set(entry.hash, lie); if (below?.open) by.clear(); this.#opens(lie);
  }
  /** Does it reach the shelf, with a clock that lets it take part? */
  #there(x) { return this.S.live.get(x.i) === x && !this.S.shelf.gone(x.i) && Math.abs(x.off) <= 55000; }
  #opens(lie) { if (lie.by.size <= lie.gang) { lie.open = true; this.open = true; } }
  /** Land x is told that it took the copy of block `height`. */
  moved(x, height) {
    const h = x.node.hashAt(height), lie = this.#lies.get(h);
    if (lie === undefined) return;
    this.falsely++;
    if (!lie.open && lie.by.has(x) && !(x.woke > lie.when)) this.#fault('moved ' + x.i, 'land ' + x.i + ', which lives, is moved by the false copy of block ' + height + ', taken at ' + (lie.when - T0) / 1000 + ' beside ' + lie.by.size + ' lands that live and ' + lie.gang + ' of its makers');
  }
  #left(x, was) {
    const of = (h) => this.blocks.get(h), mine = (p) => { if (p.text === null) return false; const t = parseCanon(p.text); return t.author === x.pub || t.orders.some((o) => o.signer === x.pub); };
    let a = was.hash, b = x.node.head.hash, own = null, under = was.height;
    // back along both; along blocks this guard was not shown (a liar gives them to whom it likes) by what the land's node says of its chain
    while (a !== b && of(a) !== undefined) {
      const p = of(a), q = b === null ? undefined : of(b); under = p.height;
      if (q === undefined && x.node.hashAt(p.height) === a) break;
      if (q === undefined || p.height >= q.height) { if (mine(p)) own = p.height; a = p.prev; } else b = q.prev;
    }
    if (of(a) !== undefined) under = of(a).height;
    const left = was.height - under, lost = own === null ? 0 : was.height - own + 1;
    this.worst.left = Math.max(this.worst.left, left); this.worst.lost = Math.max(this.worst.lost, lost);
    if (lost > 240) this.#fault('lost ' + x.i, 'land ' + x.i + ' loses ' + lost + ' blocks of play');
  }
  look() {
    const { S } = this, { now } = S, { lies, line } = S.shelf, xs = [...S.live.values()].filter((x) => !x.liar), top = line.find((e) => !lies.has(e.hash)), holds = (x) => top !== undefined && x.node.hashAt(top.height) === top.hash;
    for (const lie of this.#lies.values()) {
      if (lie.open || !line.some((e) => e.hash === lie.entry.hash)) continue;
      for (const x of lie.by) if (!this.#there(x) || x.woke > lie.when) lie.by.delete(x);
      this.#opens(lie);
      if (!lie.open && now - lie.when > 120000) this.#fault('stays', 'the false copy of block ' + lie.entry.height + ', taken at ' + (lie.when - T0) / 1000 + ', is in the line after ' + Math.round((now - lie.when) / 1000) + ' s, beside ' + [...lie.by].map((x) => x.i + ' ' + x.keeper.info.phase + ' ' + x.node.head.height));
    }
    let there = false;
    for (const x of xs) {
      if (S.shelf.gone(x.i) || !this.#reached.has(x) || Math.abs(x.off) > 55000) this.#reached.set(x, now);
      const head = x.node.head, was = this.#heads.get(x);
      if (was !== undefined && was.hash !== head.hash && x.node.hashAt(was.height) !== was.hash) this.#left(x, was);
      this.#heads.set(x, head); (x.heads ??= []).push({ head, when: now }); if (x.heads.length > 8) x.heads.shift();
      if (now - this.#reached.get(x) >= 1000 * this.still && (head.height > 0 || x.pub === S.W.founder.pub)) there = true; // (block 1 is the genesis's author's alone)
    }
    if (!there) this.#wrote = now;
    // the line turned: whoever goes to its last copy waits its LIVE.stay from here on ("none between showed otherwise", rule 5); how long the two are apart in all is told in worst.turned
    const e = S.shelf.log.at(-1); if (e?.why === 'contests' && e !== this.#turn) { this.#turn = e; for (const k of this.#apart.keys()) this.#turned.set(k, now); }
    const still = Math.round((now - this.#wrote) / 1000); this.worst.still = Math.max(this.worst.still, still);
    if (still > this.still) this.#fault('still', 'the World stands still for ' + still + ' s with ' + xs.map((x) => x.i + ' ' + x.keeper.info.phase + ' ' + x.node.head.height) + ' there, the shelf at ' + S.shelf.line.map((e) => e.height));
    for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
      const a = xs[i], b = xs[j], key = a.i + ' ' + b.i;
      if (!S.reach(a.i, b.i) || S.loss > 0) this.#linked.set(key, now);
      if (holds(a) === holds(b)) { this.#apart.delete(key); this.#turned.delete(key); continue; }
      if (!this.#apart.has(key)) this.#apart.set(key, now);
      const all = Math.round((now - Math.max(this.#apart.get(key), this.#linked.get(key) ?? 0, this.#reached.get(a), this.#reached.get(b))) / 1000), d = Math.min(all, Math.round((now - (this.#turned.get(key) ?? 0)) / 1000));
      this.worst.turned = Math.max(this.worst.turned, all);
      this.worst.apart = Math.max(this.worst.apart, d);
      if (d > 120) this.#fault('apart', 'lands ' + key + ' are on two chains ' + d + ' s after the shelf took a copy only one holds');
    }
  }
}

export class Sim {
  constructor({ seed = 'one', delay = [20, 120], loss = 0, twice = 0, every = 4000, orders = true, max = Infinity, boot = false, guard = false, shelf = SHELF.kind } = {}) {
    Object.assign(this, { boot, kind: shelf, delay, guard, every, loss, max, orders, twice }); this.clock = new Clock(); this.rnd = dice(seed); this.live = new Map(); this.sides = null; this.given = new Map(); this.told = new Map(); this.came = new Set(); this.traffic = { chars: 0, kinds: {}, messages: 0 }; this.liars = new Map(); this.left = new Map(); this.wrong = []; this.closed = [];
  }
  get now() { return this.clock.now; }
  /** The World's genesis and its first block, which holds the claims of `count` lands: nobody is in it yet. */
  async found(count, opts = {}) { this.count = count; return this.begin(await Lands9.make(count, { nodes: 0, ...opts })); }
  /** The same with a World made elsewhere: {first: [texts of its first blocks], founder, genesis, gh, index(pub), people, pub(i)}. */
  begin(W) { this.W = W; this.clock.now = T0 + 2000; this.shelf = new SHELVES[this.kind](this, this.boot); if (this.guard) this.guard = new Guard(this, this.guard === true ? {} : this.guard); return this; }
  index(pub) { return this.W.index(pub); }
  /** Land i comes in, with the storage it had if any. off: ms its clock is wrong by; fresh: it knows only the genesis. */
  async join(i, { off = 0, storage = new MemoryStorage(), fresh = false, start = true, who = this.W.people[i], crypto = quickCrypto } = {}) {
    const clock = () => this.clock.now + x.off, x = { i, off, pub: who.pub, storage, tells: [] };
    this.shelf.seen.delete(i);
    const known = (await storage.get('chain')) !== undefined || (await storage.list('block/')).length > 0;
    x.node = await (known ? Node.load : Node.create)({ clock, crypto, genesis: this.W.genesis, signer: who, storage });
    if (!known && !fresh) for (const t of this.W.first) {
      await x.node.receive(t);
      // the claim in it was given on this computer too: it can be sent again, should that block be left behind
      if (!this.came.has(i)) for (const o of parseCanon(t).orders) if (o.signer === who.pub) await storage.put('own/' + String(o.seq).padStart(12, '0'), canon(o));
    }
    x.keeper = new Keeper({ clock, land: who, link: { send: (to, text) => this.send(i, to, text, x) }, node: x.node, random: this.rnd, shelf: this.shelf.of(i, x, who), storage, tell: (e) => this.hearTell(x, e), timers: this.clock.timers });
    // (its own timers and what the shelf says call it too: from here on it comes back, as when its page is opened)
    x.keeper.wake = () => { x.woke = this.now; Keeper.prototype.wake.call(x.keeper); };
    this.live.set(i, x); this.came.add(i);
    if (start) x.keeper.start();
    if (this.orders && x.player === undefined) this.#play(x);
    return x;
  }
  /** The page closes: nothing is said, nothing more is done. */
  leave(i) { const x = this.live.get(i); x.keeper.stop(); x.gone = this.now; this.live.delete(i); this.closed.push(x); return x; }
  hearTell(x, e) {
    x.tells.push({ ...e, when: this.now - T0 }); if (e.type === 'missed' && /What only your computer had seen is gone/.test(e.text)) this.left.set(x.i, this.now - T0);
    if (e.type === 'missed' && this.guard) this.guard.moved(x, e.height);
    // nobody is told "with others" while no other is on its chain, or was when it was last heard: whoever closed its page, was cut off or left this chain in the last seconds may be told of still
    if (e.with === 'others') {
      const lately = (at) => at !== undefined && this.now - at <= 7000, on = (y, head) => (x.node.head.height < head.height ? y.node.hashAt(x.node.head.height) === x.node.head.hash : x.node.hashAt(head.height) === head.hash);
      const same = (y) => y !== x && x.node.head.height > 0 && (y.heads ?? []).concat(y.saidAt ?? [], { head: y.node.head, when: this.now }).some(({ head, when }) => lately(when) && head.height > 0 && on(y, head)); // (y.heads, y.saidAt: where it was in the last seconds, at each of them and whenever it said something, which is what others know of it)
      if (![...this.live.values(), ...this.liars.values(), ...this.closed.filter((y) => lately(y.gone))].some((y) => y.node !== undefined && same(y) && (this.reach(x.i, y.i) || lately(this.cutAt)))) this.wrong.push('land ' + x.i + ' is told at ' + (this.now - T0) / 1000 + ' that it is with others, and is alone on its chain');
    }
    if (e.type === 'order') { const o = this.given.get(e.hash); if (o !== undefined) o.told.push(e.what); }
  }
  #play(x) {
    const next = () => { if (x.gone) return; if (this.orders && !x.quiet) this.give(x); this.clock.add(next, this.every * (0.5 + this.rnd())); };
    this.clock.add(next, this.every * this.rnd());
  }
  give(x) {
    return x.keeper.order({ entry: 'add', input: '1', kind: 'call', program: 'chain.register' }).then((r) => { if (r.ok) this.given.set(r.hash, { by: x.i, seq: r.seq, told: [], when: this.now - T0 }); return r; });
  }
  // ------------------------------------------------------------ the network
  cut(groups) { this.cutAt = this.now; this.sides = new Map(); groups.forEach((g, k) => { for (const i of g) this.sides.set(i, k); }); }
  heal() { this.sides = null; }
  reach(a, b) { return this.sides === null || this.sides.get(a) === this.sides.get(b); }
  /** x: the land that lives there, when it is its keeper that sends. */
  send(from, to, text, x = null) {
    const kind = text.slice(0, text.indexOf('\n')), teller = this.live.get(from), pub = teller?.pub ?? this.liars.get(from)?.pub;
    if (teller?.node !== undefined) { const was = teller.saidAt?.at(-1), { head } = teller.node; if (was?.head.hash === head.hash) was.when = this.now; else { (teller.saidAt ??= []).push({ head, when: this.now }); if (teller.saidAt.length > 16) teller.saidAt.shift(); } }
    if (kind === 'block' && to === null && this.guard) { const [, line, block] = text.split('\n'), b = parseCanon(line); if (isRecord(b) && typeof block === 'string') this.guard.wrote(x !== null && !x.liar && b.by === x.pub ? x : null, b, block); }
    for (const [i, y] of [...this.live, ...this.liars]) {
      // a gang hears what the honest twin of one of its lands says
      if ((i === from && !(y === this.liars.get(i) && this.live.has(i))) || (to !== null && y.pub !== to) || !this.reach(from, i)) continue;
      if (this.watch && this.watch(from, i, kind, text) === false) continue;
      this.traffic.messages++; this.traffic.chars += text.length; const k = (this.traffic.kinds[kind] ||= { chars: 0, n: 0 }); k.n++; k.chars += text.length;
      for (let n = this.rnd() < this.twice ? 2 : 1; n > 0; n--) {
        if (this.rnd() < this.loss) continue;
        const ms = this.delay[0] + this.rnd() * (this.delay[1] - this.delay[0]) + text.length / 2000;
        this.clock.add(() => { if (this.live.get(i) === y || this.liars.get(i) === y) y.keeper.take(pub, text); }, ms);
      }
    }
  }
  async run(ms) {
    if (!this.guard) { await this.clock.run(ms); return; }
    for (let left = ms; left > 0; left -= 1000) { await this.clock.run(Math.min(1000, left)); this.guard.look(); }
  }

  // ------------------------------------------------------------ what must hold
  heads(list = [...this.live.values()]) { return list.map((x) => x.node.head); }
  /** Do all of these hold one chain? The lowest head is a block of everybody's, and no head is more than `apart` ahead of it. */
  one(list = [...this.live.values()], apart = 3) {
    const low = list.reduce((a, b) => (b.node.head.height < a.node.head.height ? b : a)).node.head;
    return list.every((x) => x.node.hashAt(low.height) === low.hash && x.node.head.height - low.height <= apart);
  }
  /** Runs until they do, in steps of a second; the ms it took, or -1 after `most`. */
  async until(cond, most) { for (let t = 0; t <= most; t += 1000) { if (cond()) return t; await this.run(1000); } return -1; }
  /** Every block of a node's chain it still holds, read. */
  async blocks(x) { const out = [], { from, to } = x.node.held; for (let h = Math.max(1, from); h <= to; h++) out.push(parseCanon(await x.node.block(h))); return out; }
  /**
   * No order a player gave is lost without a word, none is in the chain twice, and what the World counted is what the chain holds. [] when it is so. Orders given in the last `lately` ms may still be on their way.
   * left: not those of whoever took a state since and was told that what it alone had seen is gone (it may give the same numbers to other orders in one World and in another, and the state names no order).
   */
  async orderFaults(x, lately = 20000, left = false) {
    const seen = new Map(), faults = [], count = new Map();
    for (const b of await this.blocks(x)) for (const o of b.orders) { const h = orderHash(o); if (seen.has(h)) faults.push('twice ' + h); seen.set(h, b.height); if (o.entry === 'add') count.set(o.signer, (count.get(o.signer) || 0) + 1); }
    if (x.node.held.from <= 1) for (const [who, n] of count) if (x.node.read('chain.register/n/' + who) !== String(n)) faults.push('counted ' + x.node.read('chain.register/n/' + who) + ' of ' + n);
    for (const [h, o] of this.given) {
      const lost = o.told.at(-1) === 'lost', owner = this.live.get(o.by);
      if (seen.has(h)) { if (lost) faults.push('told lost and is there: ' + o.by + '/' + o.seq); continue; }
      if (lost || owner === undefined || o.when > this.now - T0 - lately || (left && this.left.get(o.by) > o.when)) continue;
      if (x.node.held.from <= 1) faults.push('lost: land ' + o.by + ' order ' + o.seq + ' of ' + o.when + ' told ' + o.told);
    }
    return faults;
  }
}

/** The lot worked out again from the blocks alone, by the words of the contract and nothing of src/keepers.js: the faults of a chain whose holders never change. blocks: from block 1 on; holders; founder: the genesis's author. */
export function turnFaults(blocks, holders, founder = null) {
  const faults = [], lastOrder = new Map(); let term = null, prev = null;
  const sorted = (lands, seed) => [...lands].map((x) => hash('erafaber-chain-lot:v1\n' + seed + '\n' + x) + x).sort().map((x) => x.slice(64));
  for (const b of blocks) {
    if (b.height > 1 && prev !== null) {
      const gap = b.at - prev.at, over = term === null || term.n === 60;
      if (gap < 1) faults.push(b.height + ': its second');
      if (term !== null && !over && b.author === term.by) term.n++;
      else {
        if (term !== null) {
          const lot = term.lot.filter((x) => x !== term.by), line = [...lot, ...(over ? [term.by] : []), ...sorted(holders.filter((x) => x !== term.by && !term.lot.includes(x)), term.seed)], place = line.indexOf(b.author);
          // who holds no land: when every land's place has passed and 10 s more the founder, then anybody
          if (gap < (place < 0 ? 3 + holders.length + (b.author === founder ? 10 : 20) : over && place === 0 ? 1 : 3 + place)) faults.push(b.height + ': written ' + gap + ' s after by place ' + place + (over ? ' of a term over' : ''));
        }
        term = { by: b.author, lot: sorted(holders.filter((x) => x === b.author || (lastOrder.get(x) || -1000) >= b.height - 90), b.prev), n: 1, seed: b.prev };
      }
    }
    for (const o of b.orders) lastOrder.set(o.signer, b.height);
    prev = b;
  }
  return faults;
}
export { order };

/** A simulation of `n` lands that are all in, after `ms`. opts: Sim's, clocks: {land: ms its clock is wrong by}, and lands: how many hold one, when not all come in. */
export async function world(n, { clocks = {}, lands = n, ms = 0, ...opts } = {}) {
  const S = await new Sim(opts).found(lands);
  for (let i = 0; i < n; i++) await S.join(i, { off: clocks[i] ?? 0 });
  await S.run(ms);
  return S;
}
/** What must hold once all is well again: within `most` ms one chain, that goes on; the turns kept; no order lost without a word, none twice. Gives {took, faults, blocks: of a land that holds them all, or null}. */
export async function settled(S, most = 60000) {
  const faults = [...S.wrong], took = await S.until(() => S.one(), most);
  if (took < 0) faults.push('no one chain: ' + S.heads().map((h) => h.height + ' ' + h.hash.slice(0, 6)).join(', '));
  S.orders = false; await S.run(30000);
  const xs = [...S.live.values()], from = xs[0].node.head.height; await S.run(10000);
  if (xs[0].node.head.height < from + 5) await S.run(1000 * xs[0].node.last.turns.lot.length); // a term that ends when some of the lot are gone waits a second more for each of them (keepers.js)
  if (!S.one()) faults.push('no longer one chain');
  if (xs[0].node.head.height < from + 5) faults.push('it stands still at ' + from);
  const whole = xs.find((x) => x.node.held.from <= 1) ?? null; faults.push(...await S.orderFaults(whole ?? xs[0]));
  const blocks = whole === null ? null : await S.blocks(whole); if (blocks !== null) faults.push(...turnFaults(blocks, whole.node.last.holders, S.W.founder.pub));
  for (const x of xs) if (x.keeper.stats.threw > 0) faults.push('a message threw: ' + x.keeper.lastError.stack);
  for (const x of xs) if (x.tells.some((e) => e.type === 'trouble')) faults.push('trouble: ' + x.tells.find((e) => e.type === 'trouble').text);
  return { blocks, faults: faults.slice(0, 8), took };
}
/** The silences of a chain: [[height, seconds], ...] of the blocks more than a second after the one before. */
export const pauses = (blocks) => blocks.slice(1).map((b, i) => [b.height, b.at - blocks[i].at]).filter(([, s]) => s > 1);
export const told = (x, type) => x.tells.filter((e) => e.type === type);
