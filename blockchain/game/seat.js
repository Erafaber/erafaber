// THE SEAT (README.md, "The page and the player's AI"): what the key of a land signs for each block, and what its player is answered. A pure module: it is given the blocks and the seconds; whoever has it signs,
// sends and stores. The same in Node and in a browser's worker.
//
//   const seat = new Seat({ get: (k) => node.read(k), who: pub, texts, memory });   get: a node's read, or a bench's; texts: the programs' by name (lands.js Lands); a bench gives `fate` too (its fateOf): what became of a message, which a node keeps in its state
//   seat.open({ height, hash, genesis })     -> messages for the page (page.js open)
//   seat.call(id, what, now)                 a call: a command of SPEC.md {t, ...} or a tool {tool, args}. -> answers: [{id, ok: true, result} | {id, ok: false, error}]: at once where nothing is to be signed, else []
//   seat.next(now)                           -> {orders: [{key, program, entry, input}, ...] to sign in this order, answers}. After every block, and whenever a call came: what was given is not given again
//   seat.signed(key, hash)                   the order was signed and sent: under this hash (chain.js orderHash) a block brings its answer
//   seat.heard(what, now)                    what node.listen told -> {states, messages (page.js block), answers}
//   seat.dropped(hash, now), seat.late(now)  an order that no node will take any more; the time that goes by without a block -> answers
//   seat.kept()                              what of the calls under way must outlive the page, as data: to be stored after next() and before its orders are signed. One order stands or does not; a call of several could be cut in between
//   seat.again(kept, now)                    such calls go on after the page was opened anew, once no order signed before waits any more -> answers, now and later, with ids 'again 0', 'again 1', ...; a result is {text}
//   seat.page                                the Page: its memory, its world
//
// EVERY CALL IS ANSWERED ONCE, by one of these. An order that was signed can be taken until its number in the row is used, so after GAME.wait seconds the answer says that it may still be applied.
import { CLAIMS, PLANS, WORLD, Asking } from './lands.js';
import { fateOf } from '../src/messages.js';
import { GAME } from './game-rules.js';
import { Page } from './page.js';
import { Refused, again, command } from './orders.js';
import { callTool } from './tools.js';
import { wordsOf } from './words.js';

/** Fuel of a land's orders after its turn in a block: what is left of a program's 500,000 in the dearest block of a turn (README.md, "What an order may use"). The first order of a block may use more. */
const FUEL = 118000;
/** Turns under way at once: one a block, and one more while a block did not hold the last. A land whose owner missed so many blocks is silent. Calls that may wait. */
const TURNS = 2, SILENT = 3, CALLS = 200, FORGET = 120;
const LOOK = 'Look at get_land before you ask for it again.', LEFT = `The World went on from an older block, and what was done of this since then is undone. It may still be applied. ${LOOK}`, COPIED = `The World was taken over from a copy, which does not say what became of this order: it may have been applied. ${LOOK}`;
/** What a call that went on after the page was opened anew came to, in words. */
const DONE = { info: () => 'your land has the names and the stockpile you gave it', place: (r) => `${r.placed} parts were placed`, remove: (r) => `${r.removed} parts were removed` };

export class Seat {
  #calls = []; #sent = new Map(); #keys = 0; #height = 0; #turned = 0; #used = 0; #count = 0; #asking;
  constructor({ get, who, texts, fate = (from, n) => fateOf({ get: (k) => get(k) ?? undefined }, from, n), memory = null }) { this.who = who; this.page = new Page({ get, who, memory }); this.#asking = new Asking(texts, get, { fate }); }
  lastError = null;
  get waiting() { return this.#calls.length; }
  open(head) { this.#height = head.height; return this.page.open(head); }
  /** What orders.js and tools.js are given: the World at the head, and the box that asks for the next block, with the orders under way in it: those whose call still waits. One that was answered, as after 20 s, may be lost, and the player was sent to get_land, which shows nothing of it. */
  #now() {
    const V = this.page.world.look(this.#height), A = this.#asking.clear(this.#height); for (const s of this.#sent.values()) if (s.kind === 'call' && this.#calls.includes(s.call)) A.call(s.order.program, s.order.entry, s.order.input, this.who);
    return { A, V, height: this.#height, p: V.reader.read(`${CLAIMS}/of/${this.who}`), stats: this.page.memory.stats, who: this.who };
  }
  call(id, what, now) {
    try {
      if (this.#calls.length >= CALLS) throw new Refused(`${CALLS} calls are waiting already: wait for their answers first`);
      const r = 'tool' in what ? callTool(this.#now(), what.tool, what.args) : command(this.#now(), what); if (!r.job) return [{ id, ok: true, result: r.answer }];
      this.#calls.push({ at: now, blocks: 0, hashes: [], id, job: r.job, last: 0, sent: null, view: r.view || ((v) => v), wait: '' }); return [];
    } catch (e) { return [{ id, ok: false, error: this.#said(e) }]; }
  }
  kept() { return this.#calls.filter((x) => x.sent !== null || x.blocks > 0).flatMap((x) => { const k = x.job.keep?.() ?? null; return k === null ? [] : [{ ...k, plot: this.page.plot, sent: x.sent !== null }]; }); }
  again(kept, now) {
    const c = this.#now(), taken = new Set();
    return kept.flatMap((k, i) => {
      const call = { at: now, blocks: 1, hashes: [], id: 'again ' + i, job: null, last: this.#height, sent: null, view: (r) => ({ text: DONE[k.do](r) }), wait: '' };
      try { if (c.p === null || c.p !== k.plot) throw new Refused('The land it was for is not yours any more.'); const { answer, job } = again(c, k, taken); if (answer !== undefined) return [this.#answer(call, answer)]; call.job = job; this.#calls.push(call); return []; } catch (e) { return [this.#refuse(call, this.#said(e))]; }
    });
  }
  #answer(call, result) { this.#calls = this.#calls.filter((x) => x !== call); return { id: call.id, ok: true, result: call.view(result) }; }
  #refuse(call, text) { this.#calls = this.#calls.filter((x) => x !== call); return { id: call.id, ok: false, error: text }; }
  /** What was thrown, in words. A fault of these modules is answered too, and kept in lastError for whoever looks. */
  #said(e) { if (e instanceof Refused) return e.message; this.lastError = e; return 'Something went wrong with this call and nothing more will be done of it. Look at get_land and try it another way.'; }
  /** One step of a call, whatever it does: {answers, r}. */
  #do(call, fn) { try { const r = fn(call.job); return r && 'answer' in r ? { answers: [this.#answer(call, r.answer)] } : { answers: [], r }; } catch (e) { return { answers: [this.#refuse(call, this.#said(e))] }; } }
  #sign(kind, order, more = {}) { const key = ++this.#keys; this.#sent.set(key, { hash: null, height: this.#height, key, kind, order, ...more }); return { key, ...order }; }
  #under(kind) { return [...this.#sent.values()].filter((s) => s.kind === kind).length; }

  next(now) {
    const answers = this.late(now), orders = [], c = this.#now(); if (this.#turned !== this.#height) { this.#used = 0; this.#count = 0; }
    if (c.p !== null && this.#turned !== this.#height && this.#under('turn') < TURNS) orders.push(this.#sign('turn', { program: c.A.name(c.p), entry: 'turn', input: {} }));
    // in the order they came; but a call that has had a block lets those go first that have had none, for two blocks
    const line = [...this.#calls].filter((x) => x.sent === null), after = (x) => (x.blocks > 0 && this.#height - x.last < 3 ? 1 : 0); line.sort((a, b) => after(a) - after(b));
    for (const call of line) {
      const back = c.A.mark(), done = this.#do(call, (job) => job.step(c)); answers.push(...done.answers); const r = done.r; if (!r) continue; if (!r.order) { call.wait = r.wait; continue; }
      // (each program has its own fuel: only the land's has a turn to leave room for)
      if (r.order.program === (c.p === null ? '' : c.A.name(c.p))) { if (this.#count > 0 && this.#used + r.fuel > FUEL) { back(); break; } this.#count++; this.#used += r.fuel; }
      const o = this.#sign('call', r.order, { call, lost: r.lost }); call.sent = o.key; call.wait = ''; orders.push(o);
    }
    if (this.#turned !== this.#height) orders.push(...this.#also(c)); this.#turned = this.#height; return { answers, orders };
  }
  /** What nobody asks for and somebody must (README.md): one of each at a time. */
  #also(c) {
    const R = c.V.reader, out = [], ask = (kind, program, entry) => { if (!this.#under(kind) && c.A.call(program, entry, {}, c.who).ending === 0) out.push(this.#sign(kind, { program, entry, input: {} })); }, w = R.read(CLAIMS + '/wait');
    if (w !== null && w.who === c.who) ask('again', CLAIMS, 'again');
    if (c.p === null || !R.begun(c.p)) return out;
    if (R.bought(c.p).length) ask('take', `${PLANS}.${c.who}`, 'take');
    const awake = (p) => this.#height - R.own(p, 'pace').awake, there = [...R.owners.keys()].filter((p) => R.begun(p)).sort((a, b) => a - b), present = there.filter((p) => awake(p) < SILENT), on = (u, q) => { const o = c.V.origin(q); return u.x >= o.x && u.z >= o.z && u.x < o.x + GAME.land && u.z < o.z + GAME.land; };
    for (const q of there) if (q !== c.p && awake(q) >= SILENT) {
      // a silent land that this one fights: its turn; one where something still falls, which moves only when somebody calls: one land of those present, by turns
      if ((c.V.units(c.p).some((u) => on(u, q)) || c.V.units(q).some((u) => on(u, c.p))) && c.A.call(WORLD, 'enemy', { land: R.owners.get(q), who: c.who }, null).result === true) { if (!this.#under('foe ' + q)) out.push(this.#sign('foe ' + q, { program: R.name(q), entry: 'turn', input: {} })); }
      else if (present[(this.#height + q) % present.length] === c.p && Object.keys(R.own(q, 'fall') || {}).length + (R.own(q, 'due') || []).length > 0) ask('fall ' + q, R.name(q), 'collapse');
    }
    return out;
  }
  signed(key, hash) { const s = this.#sent.get(key); if (!s) return; s.hash = hash; if (s.call) s.call.hashes.push(hash); }

  heard(what, now) {
    const { height, hash } = what.kind === 'branch' ? what.blocks.at(-1) || { height: what.fork, hash: '' } : what, answers = [], next = what.kind === 'block' && height === this.#height + 1, blocks = what.kind === 'block' ? [what] : what.kind === 'branch' ? what.blocks : [];
    const by = new Map([...this.#sent.values()].map((s) => [s.hash, s])), told = blocks.flatMap((b) => b.orders.filter((o) => by.has(o.hash)).map((o) => ({ height: b.height, o, s: by.get(o.hash) }))), read = (o) => (o.ending === 0 && o.result ? JSON.parse(o.result) : null);
    this.#height = height;
    const mine = told.map(({ o, s }) => ({ entry: s.order.entry, input: s.order.input, lost: s.lost, result: read(o) })), page = next ? this.page.block({ height, hash, mine, orders: what.orders }) : { states: [], messages: this.page.open({ height, hash }) };
    const c = this.#now();
    if (what.kind === 'branch') { const left = new Set(what.left); for (const call of [...this.#calls]) if (call.hashes.some((h) => left.has(h))) answers.push(this.#undone(call, LEFT, c)); }
    for (const [i, { height: at, o, s }] of told.entries()) {
      this.#sent.delete(s.key); const call = s.call; if (!call || !this.#calls.includes(call)) continue;
      call.sent = null; call.last = at; const d = { ...c, before: told.slice(0, i).filter((x) => x.height === at && x.o.ending === 0).map((x) => x.s.order), height: at }; if (o.ending === 0) { call.blocks++; call.at = now; }
      else call.wait = wordsOf(o, { height: at });
      answers.push(...this.#do(call, (job) => (o.ending === 0 ? job.took(read(o), d) : job.failed(o, d))).answers);
    }
    // a block that nobody told of, or a copy: what was signed before may stand in it
    if (!next && what.kind !== 'branch') {
      for (const s of [...this.#sent.values()]) if (s.hash !== null) { this.#sent.delete(s.key); if (s.call && this.#calls.includes(s.call)) answers.push(this.#undone(s.call, COPIED, c)); }
      // (between two of its orders: what the earlier ones did may not be there any more)
      for (const call of [...this.#calls]) if (call.blocks > 0 && call.sent === null && (c.p === null || !call.job.stands(c).same)) answers.push(this.#undone(call, COPIED, c));
    }
    for (const call of [...this.#calls]) if (call.sent === null) answers.push(...this.#do(call, (job) => job.look(c)).answers);
    for (const s of [...this.#sent.values()]) if (s.kind !== 'call' ? height - s.height > SILENT : !s.call || height - s.height > FORGET) this.#sent.delete(s.key);
    return { answers: [...answers, ...this.late(now)], messages: page.messages, states: page.states };
  }
  #gone(call, text) { const part = call.job.partly(); return this.#refuse(call, part ? `${part} ${text}` : text); }
  /** The same after a branch or a copy: what a call did before may be undone, so what stands of it is read from the state. */
  #undone(call, text, c) { const part = c.p === null || !call.blocks ? '' : call.job.stands(c).text; return this.#refuse(call, part ? `${part} ${text}` : text); }
  dropped(hash, now) { const s = [...this.#sent.values()].find((x) => x.hash === hash || x.key === hash); if (!s) return []; this.#sent.delete(s.key); return s.call && this.#calls.includes(s.call) ? [this.#gone(s.call, 'Your order was dropped before a block held it: it was not applied and will not be. Ask again.'), ...this.late(now)] : this.late(now); }
  /** Who has waited too long. */
  late(now) {
    return this.#calls.filter((x) => now - x.at >= GAME.wait).map((x) => {
      const part = x.job.partly(), text = x.sent !== null ? `No block has held your order for ${GAME.wait} s. It may still be applied. ${LOOK}` : x.job.at || x.job.waits ? `Nothing more was heard of it for ${GAME.wait} s. It may still be done. ${LOOK}` : `${part ? 'The rest' : 'It'} was not done within ${GAME.wait} s and will not be. ${x.wait || 'Your other calls were before it: ask again.'}`;
      return this.#refuse(x, part ? `${part} ${text}` : text);
    });
  }
}

