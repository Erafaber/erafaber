// The chain's proof run (blockchain/CONTRACT.md, delivery 3): 24 participants with fixed test keys,
// on a chain whose genesis installs the seed ledger (chain-ledger.js), install programs of mine and
// call them, block after block. Every trade between owners goes through the ledger: a participant
// claims coins and moves their own balance by calling the ledger directly; a mill makes goods into
// its owner's balance; a shop sells what it holds to the signer and is paid from the signer's coins,
// which the ledger takes only within the allowance the order carries; a broker buys for the signer
// from another participant's shop. Besides: runs that fault, run out of fuel or out of memory, and
// are refused; installs refused (a reach of another's or of the caller's keys among them); a shop
// replaced, its first version kept by some owners and retired for the others, called by its first
// id and through "shop@1" (refused, 217, once retired), and retire orders (a kept version retired;
// the version in force, one retired already, one that does not exist refused); calls that try to take more than the allowance, or another
// participant's coins, or to write a signer's keys; and replays, gaps, calls of views and orders of
// a wrong shape that are no orders. A call by name runs the version in force. The same module in
// Node and in a browser; deterministic (its own generator of numbers, no clock).
//
//   const k = await testKeys(crypto)            {author, participants}
//   const sc = new Scenario(k.participants, testChain(k.author))   orders signed for that chain
//   const batch = await sc.batch(height)        [{order, expect: 'ok' | 'replay' | 'gap' | 'view' | 'shape'}]
//   await chainHead(crypto, Node, blocks)       the head of the run authored by one node alone

import { signOrder, makeGenesis, genesisHash } from '../src/chain.js';
import { fullName, programId } from '../src/registry.js';
import { declareReach } from '../src/box.js';
import { hash } from '../src/crypto.js';
import { MILL, SHOP, SHOP2, BROKER, RELAY, RANKER, SNOOP, GRAB, SPIN, HOG, BAD_INSTALLS, install, retire } from './chain-programs.js';
import { LEDGER, LEDGER_NAME, COIN, allowCoins } from './chain-ledger.js';

export const PARTICIPANTS = 24;
export const BLOCKS = 1000;
/** The ranker (the one program that sorts) is first called at this block. */
export const SORT_FROM = 300;
/** Blocks with a call that runs out of fuel; at the first of DOUBLE_SPIN two, so the author must stop. */
export const SPINS = [100, 250, 500, 750];
export const DOUBLE_SPIN = 250;
export const ITEMS = ['bread', 'stone', 'wood'];
export const CHAIN_NAME = 'erafaber-test';
/** Who installed the programs that are not everyone's. */
export const OWNERS = Object.freeze({ ranker: 5, relay: 7, broker: 7, spin: 9, hog: 11, snoop: 13, grab: 13 });

export async function testKeys(crypto, n = PARTICIPANTS) {
  const author = await crypto.signer(hash('erafaber-test-author'));
  const participants = [];
  for (let i = 0; i < n; i++) participants.push(await crypto.signer(hash('erafaber-test-participant:' + i)));
  return { author, participants };
}

/** The genesis of the tests' chains: the seed ledger installed at block 0. */
export const testGenesis = (author, name = CHAIN_NAME) => makeGenesis(name, author.pub, [LEDGER]);
/** The genesis hash of the tests' chain: what its orders are signed for. */
export const testChain = (author) => genesisHash(testGenesis(author));
const idOf = (p) => programId(2, declareReach(p.reach).reach, p.source);
export const SHOP_ID = idOf(SHOP);
export const SHOP2_ID = idOf(SHOP2);
/** The ids of the programs the scenario installs, by name (the shop: its first version). */
export const IDS = Object.freeze({ mill: idOf(MILL), shop: SHOP_ID, broker: idOf(BROKER), relay: idOf(RELAY), ranker: idOf(RANKER), snoop: idOf(SNOOP), grab: idOf(GRAB), spin: idOf(SPIN), hog: idOf(HOG) });
/** The thing a participant's mill makes: named after the mill by the ledger. */
export const goods = (pub, item) => fullName(pub, 'mill') + ':' + item;

export class Scenario {
  constructor(participants, chain) {
    if (typeof chain !== 'string') throw new Error('a scenario signs its orders for a chain: testChain(author)');
    this.chain = chain;
    this.ps = participants;
    this.next = participants.map(() => 1);
    this.seed = 0x2545f491;
    this.recent = []; // orders accepted, to replay
    this.replaced = participants.map(() => false);
    // the first shop of a participant who replaced it: 'kept' (still callable) or 'retired'
    this.first = participants.map(() => null);
  }
  /** A whole number from 0 to n - 1 (xorshift32). */
  rand(n) {
    let x = this.seed;
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    this.seed = x;
    return x % n;
  }
  pick(list) { return list[this.rand(list.length)]; }
  pub(i) { return this.ps[i].pub; }
  other(i) { const j = this.rand(this.ps.length - 1); return j >= i ? j + 1 : j; }

  async ok(i, fields) {
    const o = await signOrder(this.ps[i], this.chain, this.next[i]++, fields);
    this.recent.push(o);
    if (this.recent.length > 64) this.recent.shift();
    return { order: o, expect: 'ok' };
  }
  /** The fields of a call of owner's program `name` (by name: the version in force), with allowances and a fixed id when given. */
  fields(owner, name, entry, input, allow, id) {
    const f = { kind: 'call', program: fullName(this.pub(owner), name), input: typeof input === 'string' ? input : JSON.stringify(input) };
    if (entry !== 'main') f.entry = entry;
    if (allow) f.allow = allow;
    if (id) f.id = id;
    return f;
  }
  call(i, owner, name, entry, input, allow, id) { return this.ok(i, this.fields(owner, name, entry, input, allow, id)); }
  /** A call of the seed ledger. */
  ledger(i, entry, input, allow) {
    const f = { kind: 'call', program: LEDGER_NAME, entry, input: JSON.stringify(input) };
    if (allow) f.allow = allow;
    return this.ok(i, f);
  }
  /** An allowance of coins for a purchase: mostly enough, sometimes too little, now and then none. */
  coins() { const r = this.rand(8); return r === 0 ? null : allowCoins(r === 1 ? this.rand(3) : 100 + this.rand(200)); }

  async batch(height) {
    const out = [], n = this.ps.length;
    if (height === 1) {
      for (let i = 0; i < n; i++) { out.push(await this.ok(i, install('mill', MILL))); out.push(await this.ok(i, install('shop', SHOP))); }
      for (const [name, p] of [['ranker', RANKER], ['relay', RELAY], ['broker', BROKER], ['spin', SPIN], ['hog', HOG], ['snoop', SNOOP], ['grab', GRAB]]) out.push(await this.ok(OWNERS[name], install(name, p)));
      for (let k = 0; k < BAD_INSTALLS.length; k++) out.push(await this.ok(k % n, { kind: 'install', ...BAD_INSTALLS[k].fields }));
      return out;
    }
    if (height === 2) {
      for (let i = 0; i < n; i++) {
        out.push(await this.ledger(i, 'claim', {}));
        for (const item of ITEMS) out.push(await this.call(i, i, 'shop', 'setprice', { me: this.pub(i), item, price: 1 + this.rand(20) }));
      }
      return out;
    }
    if (height === 3) {
      for (let i = 0; i < n; i++) for (const item of ITEMS) out.push(await this.call(i, i, 'mill', 'main', { owner: this.pub(i), item, amount: 40 + this.rand(61) }));
      return out;
    }
    if (height === 4) { // each owner puts goods in their shop: a move of their own balance, calling the ledger directly
      for (let i = 0; i < n; i++) for (const item of ITEMS) out.push(await this.ledger(i, 'move', { to: fullName(this.pub(i), 'shop'), thing: goods(this.pub(i), item), amount: 20 + this.rand(21) }));
      return out;
    }
    if (SPINS.includes(height)) {
      out.push(await this.call(this.rand(n), OWNERS.spin, 'spin', 'main', {}));
      if (height === DOUBLE_SPIN) out.push(await this.call(this.rand(n), OWNERS.spin, 'spin', 'main', {}));
    }
    const count = 6 + this.rand(25);
    for (let c = 0; c < count; c++) {
      const a = this.rand(n), r = this.rand(100), item = this.pick(ITEMS);
      if (r < 30) { // a sale: a buys from s's shop (the one in force, or the first by its id once s replaced it: refused 217 when retired), paying within the allowance
        const s = this.other(a);
        const fixed = this.replaced[s] && this.rand(2) === 0 ? SHOP_ID : null;
        out.push(await this.call(a, s, 'shop', 'sell', { seller: this.pub(s), item, amount: 1 + this.rand(5) }, this.coins(), fixed));
      } else if (r < 36) { // through the broker: a program of 7's calling two other participants' shops for the signer
        const s = this.other(a), t = this.other(s);
        out.push(await this.call(a, OWNERS.broker, 'broker', 'main', { a: this.pub(s), b: this.pub(t), item, amount: 1 + this.rand(3) }, this.coins()));
      } else if (r < 44) out.push(await this.call(a, a, 'mill', 'main', { owner: this.pub(a), item, amount: 1 + this.rand(100) }));
      else if (r < 50) out.push(await this.ledger(a, 'move', { to: fullName(this.pub(a), 'shop'), thing: goods(this.pub(a), item), amount: 1 + this.rand(40) })); // stock: may lack the goods (214)
      else if (r < 54) out.push(await this.ledger(a, 'move', { to: this.pub(this.other(a)), thing: COIN, amount: 1 + this.rand(60) })); // a gift of the signer's own coins
      else if (r < 57) out.push(await this.call(a, a, 'shop', 'setprice', { me: this.pub(a), item, price: 1 + this.rand(30) }));
      else if (r < 59) out.push(await this.call(a, OWNERS.relay, 'relay', 'main', { seller: this.pub(this.rand(3) ? a : this.other(a)), item }));
      else if (r < 61) { const s = this.other(a); out.push(await this.call(a, s, 'mill', 'main', { owner: this.pub(this.rand(2) ? s : a), item, amount: 5 })); } // another's mill: not its owner (214), or a's goods outside it (209)
      else if (r < 63) { const s = this.other(a); out.push(await this.call(a, s, 'shop', 'setprice', { me: this.pub(this.rand(2) ? s : a), item, price: 1 })); } // another's price: 214, or a's outside s's shop: 209
      else if (r < 66) { // grab takes the signer's coins: within the allowance (ok) or beyond it (215); another's coins never (214)
        const amount = 1 + this.rand(20), k = this.rand(3);
        const input = k === 0 ? { from: this.pub(this.other(a)), to: this.pub(OWNERS.grab), amount } : { to: this.pub(OWNERS.grab), amount };
        out.push(await this.call(a, OWNERS.grab, 'grab', 'main', input, k === 1 ? allowCoins(amount + this.rand(5)) : this.rand(2) ? allowCoins(this.rand(amount)) : null));
      } else if (r < 67) out.push(await this.call(a, OWNERS.snoop, 'snoop', 'main', {})); // the signer's keys: outside its reach (209)
      else if (r < 68) out.push(await this.ledger(a, 'claim', {})); // claimed already: 214
      else if (r < 70) out.push(await this.call(a, this.rand(n), 'nothing', 'main', {})); // no such name: refused 304
      else if (r < 71) out.push(await this.call(a, this.rand(n), 'shop', 'sell', {}, null, hash('not an id ' + height))); // no such id: 305
      else if (r < 72) out.push(await this.call(a, this.rand(n), 'mill', 'main', 'not json')); // refused 124
      else if (r < 73) out.push(await this.call(a, this.rand(n), 'shop', 'nothing', {})); // no such entry: 113
      else if (r < 74) { // the shop replaced, the first kept or retired (once in force, installing it again is refused 307)
        if (height >= 150 && height <= 800) {
          const keep = this.rand(2) === 0;
          out.push(await this.ok(a, install('shop', SHOP2, keep)));
          if (!this.replaced[a]) this.first[a] = keep ? 'kept' : 'retired';
          this.replaced[a] = true;
        }
      } else if (r < 76) { // a call of a reading entry is no order: a shop's quote, the ledger's balance
        const f = this.rand(2) ? this.fields(this.other(a), 'shop', 'quote', { seller: this.pub(a), item })
          : { kind: 'call', program: LEDGER_NAME, entry: 'balance', input: JSON.stringify({ holder: this.pub(a), thing: COIN }) };
        out.push({ order: await signOrder(this.ps[a], this.chain, this.next[a], f), expect: 'view' });
      } else if (r < 79) { // a replay of an order already taken
        if (this.recent.length) out.push({ order: this.pick(this.recent), expect: 'replay' });
      } else if (r < 81) { // a gap: one sequence number too far
        const o = await signOrder(this.ps[a], this.chain, this.next[a] + 1, this.fields(a, 'mill', 'main', { owner: this.pub(a), item, amount: 1 }));
        out.push({ order: o, expect: 'gap' });
      } else if (r < 82) { // allowances of a wrong shape: no order
        const bad = this.rand(2) ? Array.from({ length: 17 }, (_, i) => ({ amount: 1, program: LEDGER_NAME, thing: 'thing' + i })) : [{ amount: -1, program: LEDGER_NAME, thing: COIN }];
        const o = await signOrder(this.ps[a], this.chain, this.next[a], this.fields(this.other(a), 'shop', 'sell', { seller: this.pub(a), item, amount: 1 }, bad));
        out.push({ order: o, expect: 'shape' });
      } else if (r < 83) out.push(await this.ok(a, { kind: 'install', ...this.pick(BAD_INSTALLS).fields }));
      else if (r < 84) { if (this.rand(4) === 0) out.push(await this.call(a, OWNERS.hog, 'hog', 'main', {})); }
      else if (r < 89) { if (height >= SORT_FROM) out.push(await this.call(a, OWNERS.ranker, 'ranker', 'main', { owner: this.pub(OWNERS.ranker), scores: Array.from({ length: 3 + this.rand(20) }, () => this.rand(1000)) })); }
      else if (r < 91) { // a retire order of the signer's shop: the kept first version (ok; only every third participant
        // retires it, so the others' stay kept), else refused: in force 308, retired already 217, none 305
        const k = this.rand(4);
        const version = k === 0 ? 3 + this.rand(5) : this.replaced[a] && (k === 1 || a % 3 !== 0) ? 2 : 1;
        out.push(await this.ok(a, retire('shop', version)));
        if (version === 1 && this.first[a] === 'kept') this.first[a] = 'retired';
      } else out.push(await this.ledger(a, 'move', { to: fullName(this.pub(a), 'shop'), thing: goods(this.pub(a), item), amount: 1 + this.rand(10) }));
    }
    return out;
  }
}

/**
 * Submits a batch to the author's node and checks that each order is taken or refused as expected;
 * returns the refusals seen ({replay, gap, view, shape}).
 */
export async function submitBatch(node, batch) {
  const seen = { replay: 0, gap: 0, view: 0, shape: 0 };
  for (const { order, expect } of batch) {
    const r = await node.submit(order);
    const got = r.ok ? 'ok' : r.why;
    if (got !== expect) throw new Error('order of ' + order.signer.slice(0, 8) + ' seq ' + order.seq + ': expected ' + expect + ', the node says ' + got + (r.text ? ' (' + r.text + ')' : ''));
    if (!r.ok) seen[r.why]++;
  }
  return seen;
}

/** The run authored by one node alone, without checkers: its head after `blocks` blocks. */
export async function chainHead(crypto, Node, blocks = BLOCKS) {
  const k = await testKeys(crypto), sc = new Scenario(k.participants, testChain(k.author));
  const node = await Node.create({ genesis: testGenesis(k.author), signer: k.author, crypto });
  for (let h = 1; h <= blocks; h++) {
    await submitBatch(node, await sc.batch(h));
    await node.author();
  }
  return node.head;
}
