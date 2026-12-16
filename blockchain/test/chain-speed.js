// How fast a node authors and checks blocks (NOTES.md, "Blockchain: registry and blocks"): blocks
// of `calls` calls from 24 participants (sales between owners through their shops, the buyer
// paying through the seed ledger within the allowance of the order; gifts of coins, a participant
// calling the ledger directly; goods made), every one ending ok (notOk counts those that did not). Authoring is taking
// the orders into the queue (each signature checked) and making the block; checking is a second
// node receiving it (the block's and every order's signature, every run, the state digest). The
// orders are signed before the clock starts. Also: what the state digest costs a block, against
// hashing the whole store again. The same module in Node and in a browser's worker.

import { Node } from '../src/node.js';
import { StateStore } from '../src/state-store.js';
import { parseCanon } from '../src/canon.js';
import { signOrder } from '../src/chain.js';
import { fullName } from '../src/registry.js';
import { testKeys, testGenesis, testChain, ITEMS, goods } from './chain-scenario.js';
import { MILL, SHOP, install } from './chain-programs.js';
import { LEDGER_NAME, COIN, allowCoins } from './chain-ledger.js';

const now = () => performance.now();

export async function chainSpeed(crypto, calls, blocks) {
  const k = await testKeys(crypto), ps = k.participants, n = ps.length, genesis = testGenesis(k.author);
  const a = await Node.create({ genesis, signer: k.author, crypto }), b = await Node.create({ genesis, crypto });
  const seq = ps.map(() => 1);
  let x = 99;
  const rand = (m) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % m; };
  const chain = testChain(k.author);
  const order = (i, f) => signOrder(ps[i], chain, seq[i]++, f);
  // a call by name (the version in force), with the allowances of the order when given
  const call = (i, owner, name, entry, input, allow) => order(i, { kind: 'call', program: fullName(ps[owner].pub, name), ...(entry === 'main' ? {} : { entry }), input: JSON.stringify(input), ...(allow ? { allow } : {}) });
  const ledger = (i, entry, input) => order(i, { kind: 'call', program: LEDGER_NAME, entry, input: JSON.stringify(input) });
  const step = async (list) => {
    for (const o of list) { const r = await a.submit(o); if (!r.ok) throw new Error('setup order refused: ' + r.why); }
    while (a.queueLength) { const r = await a.author(); const c = await b.receive(r.text); if (!c.ok) throw new Error('setup block refused: ' + c.why); }
  };
  // setup: programs, coins, prices, a large stock in every shop
  let setup = [];
  for (let i = 0; i < n; i++) { for (const [name, p] of [['mill', MILL], ['shop', SHOP]]) setup.push(await order(i, install(name, p))); setup.push(await ledger(i, 'claim', {})); }
  await step(setup);
  setup = [];
  for (let i = 0; i < n; i++) {
    for (const item of ITEMS) {
      setup.push(await call(i, i, 'shop', 'setprice', { me: ps[i].pub, item, price: 1 + rand(5) }));
      for (let r = 0; r < 20; r++) setup.push(await call(i, i, 'mill', 'main', { owner: ps[i].pub, item, amount: 100 }));
      setup.push(await ledger(i, 'move', { to: fullName(ps[i].pub, 'shop'), thing: goods(ps[i].pub, item), amount: 1900 }));
    }
  }
  await step(setup);
  // the measured blocks: orders signed first
  const batches = [];
  for (let blk = 0; blk < blocks; blk++) {
    const list = [];
    for (let c = 0; c < calls; c++) {
      const i = rand(n), r = rand(10), item = ITEMS[rand(3)];
      if (r < 5) { const s = (i + 1 + rand(n - 1)) % n; list.push(await call(i, s, 'shop', 'sell', { seller: ps[s].pub, item, amount: 1 + rand(3) }, allowCoins(15))); }
      else if (r < 8) list.push(await ledger(i, 'move', { to: ps[rand(n)].pub, thing: COIN, amount: 1 + rand(10) }));
      else list.push(await call(i, i, 'mill', 'main', { owner: ps[i].pub, item, amount: 1 + rand(10) }));
    }
    batches.push(list);
  }
  let authorMs = 0, checkMs = 0, chars = 0, fuel = 0, bad = 0;
  const w0 = a.digestWork;
  for (const list of batches) {
    let t = now();
    for (const o of list) { const r = await a.submit(o); if (!r.ok) throw new Error('order refused: ' + r.why); }
    const r = await a.author();
    authorMs += now() - t;
    if (r.orders !== calls) throw new Error('a block of ' + r.orders + ' orders, not ' + calls);
    t = now();
    const c = await b.receive(r.text);
    checkMs += now() - t;
    if (!c.ok) throw new Error('block refused: ' + c.why);
    const blk = parseCanon(r.text);
    bad += blk.receipts.filter((q) => q.ending !== 0).length;
    chars += r.text.length; fuel += r.fuel;
  }
  const w1 = a.digestWork;
  const perBlock = { leaves: (w1.leaves - w0.leaves) / blocks, buckets: (w1.buckets - w0.buckets) / blocks, nodes: (w1.nodes - w0.nodes) / blocks };
  // the state digest of a block of the same size, alone: so many keys changed in a store like this one, against all of it hashed again
  const pairs = parseCanon(a.snapshotText()).pairs;
  const s = StateStore.fromPairs(pairs);
  s.digest();
  const touched = Math.round(perBlock.leaves);
  let digestMs = 0, rounds = 0;
  for (; rounds < 20 || digestMs < 50; rounds++) {
    const writes = [];
    for (let j = 0; j < touched; j++) { const p = pairs[rand(pairs.length)]; writes.push([p[0], '' + (rounds * 1000 + j)]); }
    s.apply(writes);
    const t = now();
    s.digest();
    digestMs += now() - t;
  }
  let t = now();
  StateStore.fromPairs(pairs).digest();
  const wholeMs = now() - t;
  // the same in a store of 100,000 keys (a larger World than this run's): the digest grows with the keys a block changes, not with the store
  const big = new StateStore(), bigPairs = [];
  for (let j = 0; j < 100000; j++) bigPairs.push([ps[j % n].pub + '/data/' + j, '' + j]);
  big.apply(bigPairs);
  t = now();
  big.digest();
  const bigWholeMs = now() - t;
  let bigMs = 0, bigRounds = 0;
  for (; bigRounds < 10 || bigMs < 50; bigRounds++) {
    const writes = [];
    for (let j = 0; j < touched; j++) writes.push([bigPairs[rand(bigPairs.length)][0], 'v' + bigRounds]);
    big.apply(writes);
    const t1 = now();
    big.digest();
    bigMs += now() - t1;
  }
  return {
    calls, blocks, notOk: bad, keys: pairs.length,
    authorPerSecond: blocks / (authorMs / 1000), checkPerSecond: blocks / (checkMs / 1000),
    blockChars: Math.round(chars / blocks), blockFuel: Math.round(fuel / blocks),
    digestPerBlock: perBlock, digestMs: digestMs / rounds, wholeDigestMs: wholeMs, snapshotChars: a.snapshotText().length,
    bigDigestMs: bigMs / bigRounds, bigWholeDigestMs: bigWholeMs,
  };
}
