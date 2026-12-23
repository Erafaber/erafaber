// The proof that groups of programs could run apart (blockchain/CONTRACT.md row 9b): the work of one block of chain
// version 6 done again from the state the last block left, whole (as every node does it) or a group at a time, each
// group alone in a state of its own where nothing of another's block is; the writes are joined, then the links change
// once. Plain ES module, the same in Node and in a browser.

import { StateStore } from '../src/state-store.js';
import { Registry } from '../src/registry.js';
import { chainParams, runOrder } from '../src/chain.js';
import { blockStart, everyOf, AKEY } from '../src/rules.js';
import { settle, MKEY } from '../src/messages.js';
import { LKEY } from '../src/links.js';
import { GKEY, membersOf } from '../src/groups.js';
import { canon } from '../src/canon.js';

/** The two sides of what waits for a program: the messages, the asks (with their counters). */
const waitingKeys = (state, name) => [MKEY.queue(name), LKEY.asks(name)].filter((k) => state.get(k) !== undefined)
  .concat(state.scan(MKEY.messagesOf(name), null, 100000), state.scan(LKEY.asksOf(name), null, 100000));
const receivers = (state) => [...new Set([...state.scan(MKEY.queues, null, 100000).map((k) => k.slice(MKEY.queues.length)), ...state.scan(LKEY.waiting, null, 100000).map((k) => k.slice(LKEY.waiting.length))])];

const LIVE = '~live/';

export class Apart {
  constructor(genesis) { this.params = chainParams(genesis); }

  /** The chain before a block: its pairs, the store and registry a node has, its journal open. */
  #open(pairs) {
    const state = StateStore.fromPairs(pairs);
    state.keepPrevious();
    const registry = new Registry(state, this.params.eras, { faber: this.params.faber, copies: this.params.copies });
    state.begin();
    return { state, registry };
  }
  /** The start of block h and its orders, in their order: {start, receipts, late}. */
  #run({ state, registry }, h, orders) {
    const start = blockStart(state, registry, this.params, h), receipts = [];
    const ctx = { height: h, params: this.params, active: start.active, meter: start.meter, uses: 0, seed() { throw new Error('no order here draws'); } };
    for (const o of orders) {
      const r = runOrder(state, registry, o, ctx);
      if (r.late) throw new Error('an order past its group\'s budget: ' + r.text);
      state.apply(r.writes);
      if (r.take) r.take();
      if (r.messages) start.mail.outbox.push(...r.messages);
      receipts.push(r.receipt);
    }
    return { start, receipts };
  }

  /** Block h whole: {state (its digest), ends (its records), receipts, rules, spent (by group), read (a key after it)}. */
  whole(pairs, h, orders) {
    const c = this.#open(pairs), { start, receipts } = this.#run(c, h, orders);
    const ends = settle(c.state, c.registry, h, start.mail);
    return { state: c.state.digest(), ends, receipts, rules: start.ran, spent: start.meter.spent(), read: (k) => c.state.get(k) };
  }

  /**
   * Block h with each group's work done apart, the groups in the order `turn` sorts them. orders: calls of programs and
   * installs (of the group of the name installed) only, each group's signers its own. Gives what whole() gives, and
   * groups: how many there were with work, two: the keys two groups wrote (none may be).
   */
  apart(pairs, h, orders, turn = (a, b) => (a < b ? -1 : 1)) {
    const first = this.#open(pairs).state, idOf = (name) => membersOf(first, name)[0];
    const work = new Map(), of = (name) => { const id = idOf(name); if (!work.has(id)) work.set(id, { orders: [], names: [], rules: [] }); return work.get(id); };
    orders.forEach((o, i) => { if (o.kind !== 'call' && o.kind !== 'install') throw new Error('only calls and installs'); of(o.kind === 'install' ? o.signer + '.' + o.name : o.program).orders.push([o, i]); });
    for (const name of receivers(first)) of(name).names.push(name);
    for (const name of everyOf(first)) of('chain.' + name).rules.push(name);
    const before = new Map(pairs), hidden = new Set(), all = [...work.values()].flatMap((w) => w.names.flatMap((n) => waitingKeys(first, n)));
    /** What a block that holds only one group's work leaves: the others' waiting things and rules are not there. */
    const alone = (w) => {
      const c = this.#open(pairs), mine = new Set(w.names.flatMap((n) => waitingKeys(first, n)));
      c.state.apply(all.filter((k) => !mine.has(k)).map((k) => [k, null]));
      c.state.apply([[AKEY.every, w.rules.length ? canon(w.rules) : null]]);
      const r = this.#run(c, h, w.orders.map(([o]) => o));
      return { ...r, after: new Map(c.state.pairs()), mine };
    };
    for (const k of all) hidden.add(k);
    hidden.add(AKEY.every);
    // what the chain itself does at the start of a block, once
    const none = alone({ orders: [], names: [], rules: [] }), joined = new Map(), by = new Map(), two = [];
    for (const k of new Set([...before.keys(), ...none.after.keys()])) if (!hidden.has(k) && before.get(k) !== none.after.get(k)) joined.set(k, none.after.get(k));
    const mail = { runs: [], lost: [], answers: [], outbox: [] }, receipts = [], ran = [], spent = [];
    for (const id of [...work.keys()].sort(turn)) {
      const w = work.get(id), r = alone(w);
      for (const k of new Set([...none.after.keys(), ...r.after.keys(), ...r.mine])) {
        if (k === AKEY.every || (hidden.has(k) && !r.mine.has(k))) continue;
        const was = r.mine.has(k) ? before.get(k) : none.after.get(k);
        if (was === r.after.get(k)) continue;
        if (by.has(k)) two.push([k, by.get(k), id]);
        by.set(k, id);
        joined.set(k, r.after.get(k));
      }
      for (const f of Object.keys(mail)) mail[f].push(...r.start.mail[f]);
      ran.push(...r.start.ran);
      spent.push(...r.start.meter.spent());
      w.orders.forEach(([, i], n) => { receipts[i] = r.receipts[n]; });
    }
    // the joined writes on the state of the last block; then the links change, once
    const c = this.#open(pairs);
    c.state.apply([...joined].map(([k, v]) => [k, v === undefined ? null : v]));
    const text = (a, b) => (a < b ? -1 : a > b ? 1 : 0), order = new Map(mail.runs.map((r, i) => [r, i]));
    mail.runs.sort((a, b) => text(a.to, b.to) || order.get(a) - order.get(b));
    for (const f of ['lost', 'answers']) mail[f].sort((a, b) => text(a.from, b.from) || a.number - b.number);
    const ends = settle(c.state, c.registry, h, mail);
    return { state: c.state.digest(), ends, receipts, rules: ran, spent: spent.filter(([, f]) => f > 0).sort((a, b) => text(a[0], b[0])), groups: work.size, two };
  }
}

/** The groups of a state, by asking every link that stands: [[programs...], ...]; and whether the state's own books agree. */
export function groupsOf(state) {
  const all = new Map(), up = (x) => { while (all.get(x) !== x) x = all.get(x); return x; };
  const live = state.scan(LIVE, null, 1000000).map((k) => k.slice(LIVE.length).split('/'));
  for (const [a, b] of live) for (const x of [a, b]) if (!all.has(x)) all.set(x, x);
  for (const [a, b] of live) { const [x, y] = [up(a), up(b)]; if (x !== y) all.set(x < y ? y : x, x < y ? x : y); }
  const groups = new Map();
  for (const x of all.keys()) { const id = up(x); if (!groups.has(id)) groups.set(id, []); groups.get(id).push(x); }
  const list = [...groups.values()].map((g) => g.sort());
  for (const g of list) for (const m of g) if (canon(membersOf(state, m)) !== canon(g)) throw new Error('the state says ' + m + ' is in ' + membersOf(state, m) + ', its links say ' + g);
  if (state.scan(GKEY.in(''), null, 1000000).length !== all.size) throw new Error('the state holds groups of programs that no link joins');
  return list;
}
