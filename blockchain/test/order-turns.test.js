// Which of the waiting orders an author takes on chain version 8 (blockchain/CONTRACT.md row 9d4; src/node.js THE TURNS): first
// in, first out while all that waits fits in a block, else the first order of every participant before the second of any.
// So however many orders one participant has waiting, they delay nobody's first; no order is lost, doubled or out of its
// signer's order; an author builds a block twice once in nine at most; and what others do with such a block is what they
// do with any. The lands under the messages of such an owner are in lands-inbox.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { ENDING } from '../src/box.js';
import { Node, MemoryStorage } from '../src/node.js';
import { orderHash } from '../src/chain.js';
import { linkBench, mine6 } from './link-programs.js';
import { landsBench } from './lands-programs.js';
import { warInput } from './lands-record.mjs';
import { crowdInput } from './lands-war.js';
import { lcg } from './samples.js';

/** It uses as much fuel as its order says. `note` makes another program of it. */
const work = (note) => ({ source: `// ${note}\nentry fn go(x) { let to = fuel() - x; while fuel() > to { } return 0; }\nfn main(x) { return 0; }\n`, reach: {} });
const HEAVY = 480000, FULL = 16000000;
const install = async (B, i, count, name = 'w') => { for (let k = 0; k < count; k++) await B.order(B.p(i), mine6(name + k, work(name + k))); };
const go = (B, i, name, fuel) => B.call(i, name, 'go', fuel);
/** `count` heavy orders of p_i, each to another of its programs. */
const heavy = async (B, i, count) => { for (let k = 0; k < count; k++) await go(B, i, B.pub(i) + '.w' + k, HEAVY); };
const settle = async (B) => { while (B.a.queueLength > 0) await B.block(); for (let n = 0; n < 9; n++) await B.block(); }; // and the turns are over
const signers = (B, b) => b.block.orders.map((o) => B.keys.people.findIndex((p) => p.pub === o.signer));

// ---------------------------------------------------------------- a fight beside orders that fill the blocks

const V = 6, A = 7, CROWD = 8;
/** Land 7 attacks the settlers of land 6 while flood(B, n) sends orders before the lands' turns of block n. What both hold after each block. */
async function fight(flood, blocks, { people = 5, installs = async () => {} } = {}) {
  const x = crowdInput(3, [V, A]), side = x.num.world.plot + x.num.world.wild, seen = new Map();
  const units = x.units.map((u) => {
    const p = u[3], i = seen.get(p) || 0, v = [...u];
    seen.set(p, i + 1); v[7] = 2;
    if (p === A) { v[4] = (V % 5) * side + x.num.world.wild + 60000 + i * 8000; v[5] = Math.floor(V / 5) * side + x.num.world.wild + 60000; }
    return v;
  });
  const B = await landsBench(ed25519, { texts: warInput().texts, input: { ...x, units }, people, count: 1, name: 'erafaber-order-turns' });
  await B.make(2);
  await installs(B);
  await settle(B);
  while (B.a.head.height < 30) await B.block(); // the lands keep heights: the same ones in every fight
  assert.equal(B.a.head.height, 30);
  const aim = () => B.ask(A, 'order', { units: B.reader.own(A, 'units').map((u) => u.id), order: { type: 'attack', target: { kind: 'unit', id: B.reader.own(V, 'units')[0].id, plotId: V } } });
  const lands = [], left = [], fuel = [], waits = [], mine = [];
  await aim();
  for (let n = 0; n < blocks; n++) {
    await flood(B, n);
    await B.turns();
    const b = await B.block(), was = left.length ? left.at(-1) : 3;
    lands.push([V, A].map((p) => B.pairs(p)));
    left.push(B.reader.own(V, 'units').length); fuel.push(b.block.fuel); waits.push(B.a.queueLength);
    mine.push(b.block.orders.filter((o) => [V, A].some((p) => o.signer === B.pub(B.of(p)))).length);
    if (left.at(-1) < was && left.at(-1) > 0) await aim();
  }
  assert.deepEqual(B.checks, []);
  return { lands, left, fuel, waits, mine, twice: B.a.stats.twice };
}
const crowd = async (B) => { for (const i of [3, 4]) await install(B, i, 40); };
const FLOODS = {
  '40 heavy orders a block of one key': [(B) => heavy(B, 3, 40), { installs: crowd }],
  '60 heavy orders a block of four keys': [async (B) => { for (let i = 3; i < 7; i++) await heavy(B, i, 15); }, { people: 7, installs: async (B) => { for (let i = 3; i < 7; i++) await install(B, i, 15); } }],
  'full blocks and light ones in turn, of one key': [(B, n) => heavy(B, 3, n % 2 ? 1 : 34), { installs: crowd }],
  // strangers never served before, whose orders to one program are more than it may spend on them, and an owner's orders that fill the block
  'orders held back by a group\'s budget and a full block together': [async (B, n) => { for (let k = 0; k < CROWD; k++) await go(B, 5 + n * CROWD + k, B.pub(4) + '.w0', 60000); await heavy(B, 3, 40); }, { people: 5 + 10 * CROWD, installs: crowd }],
};
test('orders sent before the lands\' turns, that fill every block or every other one, of one key or of four, with others held back by a budget or without, change no key of a land attacked nor of the one that attacks it', { timeout: 60000 }, async () => {
  const calm = await fight(async () => {}, 10);
  assert.ok(calm.left.at(-1) < 3 && calm.twice === 0 && calm.waits.every((n) => n === 0), 'without them the blows arrive: ' + calm.left);
  for (const [what, [flood, opts]] of Object.entries(FLOODS)) {
    const r = await fight(flood, 10, opts), every = what.startsWith('full') ? (_, n) => n % 2 === 0 : () => true;
    console.log(what + ': settlers left', r.left.join(''), '| orders of the lands', r.mine.join(' '), '| waiting', r.waits.at(-1), '| built twice', r.twice);
    assert.ok(r.fuel.filter(every).every((f) => f > FULL - HEAVY - 20000), what + ', the flood is real: ' + r.fuel);
    assert.ok(r.twice >= 1 && r.twice <= 2, what + ', built twice: ' + r.twice);
    assert.deepEqual([r.left, r.mine], [calm.left, calm.mine], what);
    for (let n = 0; n < 10; n++) assert.deepEqual(r.lands[n], calm.lands[n], what + ', block ' + n);
  }
});

// ---------------------------------------------------------------- every order, whatever waits

/** The queue in turns, said again: the first order of every signer in the order they arrived, then the second of each. */
const inTurns = (queue) => {
  const seen = new Map();
  return queue.map((q, i) => { const n = seen.get(q.signer) || 0; seen.set(q.signer, n + 1); return [n, i, q]; }).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
};
/**
 * Queues drawn from a seed: 7 participants, now many heavy orders of a few, now light ones, now none; held: also orders of p0, p1 and p2 to p6's
 * program `w0`, more than its budget lets in. Every order submitted, and the orders of every block, each {hash, signer, seq, held, fuel}.
 */
async function drawn(seed, blocks, held) {
  const B = await linkBench(ed25519, { name: 'erafaber-order-turns-' + seed, people: 7, count: 2, chain: 8 }), next = lcg(seed), rand = (n) => next() % n;
  const sent = [], made = [], used = new Map();
  for (let i = 0; i < 7; i++) await install(B, i, 64);
  await settle(B);
  const send = async (i, name, fuel, toShared = false) => { const r = await go(B, i, name, fuel); sent.push({ hash: r.hash, signer: i, at: sent.length, held: toShared, block: made.length }); };
  const own = async (i, fuel) => { const n = used.get(i) || 0; used.set(i, n + 1); await send(i, B.pub(i) + '.w' + (1 + n % 63), fuel); };
  for (let n = 0; n < blocks || B.a.queueLength > 0; n++) {
    if (n < blocks) {
      const kind = rand(4), batch = [];
      for (let k = kind === 0 ? 0 : kind === 1 ? rand(8) : 20 + rand(60); k > 0; k--) batch.push(kind === 3 ? 3 + rand(2) : rand(7));
      for (const i of batch) {
        if (held && i < 3 && rand(5) === 0) await send(i, B.pub(6) + '.w0', 70000, true);
        else await own(i, kind === 1 || rand(5) === 0 ? 1000 + rand(2000) : 260000 + rand(220000));
      }
    }
    const waiting = B.a.queueLength, twice = B.a.stats.twice, b = await B.block();
    made.push({ orders: b.block.orders.map((o, k) => ({ hash: orderHash(o), signer: B.keys.people.findIndex((p) => p.pub === o.signer), seq: o.seq, fuel: b.block.receipts[k].fuel, ending: b.block.receipts[k].ending })), fuel: b.block.fuel, waiting, twice: B.a.stats.twice - twice });
    assert.ok(n < 400, 'the queue empties');
  }
  assert.deepEqual([B.checks, B.a.stats.dropped], [[], 0]);
  // what each used, known once it is taken
  const by = new Map(made.flatMap((b) => b.orders.map((o) => [o.hash, o])));
  for (const q of sent) q.fuel = by.get(q.hash)?.fuel;
  return { sent, made };
}
/** No order lost, doubled or out of its signer's order; and the promise in every block: a first order left out has a full block of others' first orders, sent before it, ahead. */
function promised({ sent, made }) {
  const all = made.flatMap((b) => b.orders);
  assert.equal(new Set(all.map((o) => o.hash)).size, all.length, 'none twice');
  assert.deepEqual(all.map((o) => o.hash).sort(), sent.map((o) => o.hash).sort(), 'every order once');
  assert.ok(all.every((o) => o.ending === ENDING.ok));
  const last = new Map();
  for (const o of all) { if (last.has(o.signer)) assert.equal(o.seq, last.get(o.signer) + 1, 'seq by seq'); last.set(o.signer, o.seq); }
  const taken = new Set();
  made.forEach((b, n) => {
    const firsts = new Map(), now = new Set(b.orders.map((o) => o.hash));
    for (const q of sent) if (q.block <= n && !taken.has(q.hash) && !firsts.has(q.signer)) firsts.set(q.signer, q);
    for (const q of firsts.values()) {
      if (q.held && !now.has(q.hash)) b.held = true;
      if (now.has(q.hash) || q.held) continue;
      const before = [...firsts.values()].filter((o) => o.at < q.at).reduce((s, o) => s + o.fuel, 0);
      assert.ok(before + q.fuel > FULL, `block ${n}: the first order of ${q.signer} waits behind ${before}`);
    }
    for (const h of now) taken.add(h);
  });
}

test('with queues drawn from a seed every block holds exactly the orders the rule says, in its order: the queue as it came while it fits, else in turns and for eight blocks more; none is lost, doubled or out of its signer\'s order', { timeout: 60000 }, async () => {
  for (const seed of [1, 2]) {
    const r = await drawn(seed, 45, false), queue = [];
    promised(r);
    let turnsTo = -1, full = 0, waited = 0;
    r.made.forEach((b, n) => {
      queue.push(...r.sent.filter((q) => q.block === n));
      assert.equal(b.waiting, queue.length);
      const take = (line) => { let sum = 0, k = 0; while (k < line.length && sum + line[k].fuel <= FULL) sum += line[k++].fuel; return line.slice(0, k); };
      let line = take(n <= turnsTo ? inTurns(queue) : queue), twice = 0;
      const over = line.length < queue.length;
      if (over && n > turnsTo) { const again = take(inTurns(queue)); if (again.some((q, i) => q !== line[i])) twice = 1; line = again; }
      if (over) { turnsTo = n + 8; full++; }
      assert.deepEqual([b.orders.map((o) => o.hash), b.twice], [line.map((q) => q.hash), twice], 'seed ' + seed + ', block ' + n);
      for (const q of line) queue.splice(queue.indexOf(q), 1);
      waited += queue.length;
    });
    const twice = r.made.reduce((s, b) => s + b.twice, 0);
    console.log(`seed ${seed}: ${r.sent.length} orders in ${r.made.length} blocks, ${full} full, ${twice} built twice`);
    assert.ok(full >= 8 && twice >= 1 && waited > 0 && r.made.length - full >= 5, 'both kinds of block came');
  }
});

test('the same with orders held back by a budget among them: none is lost, doubled or out of order, and what a group holds back delays the first order of nobody outside it', { timeout: 60000 }, async () => {
  for (const seed of [3, 4]) {
    const r = await drawn(seed, 45, true);
    promised(r);
    const shared = r.sent.filter((q) => q.held).length, late = r.made.filter((b) => b.held && b.fuel < FULL - 500000).length, both = r.made.filter((b) => b.held && b.fuel >= FULL - 500000).length;
    console.log(`seed ${seed}: ${r.sent.length} orders, ${shared} to the program of a stranger, in ${r.made.length} blocks, ${late} with room and ${both} full while the first order of somebody was for that program and waited`);
    assert.ok(late >= 3 && both >= 3, 'budgets did hold orders back, in full blocks too');
  }
});

test('after a block that held an order back, who was served longest ago goes first among those that spend one part of one group\'s budget, and nobody else moves: on version 7 a stranger never served before goes ahead of all', { timeout: 60000 }, async () => {
  const lines = {};
  for (const chain of [7, 8]) {
    const B = await linkBench(ed25519, { name: 'erafaber-order-lanes', people: 8, count: 2, chain });
    await install(B, 0, 1); await install(B, 1, 1); await install(B, 2, 1);
    await B.block();
    const to = B.pub(0) + '.w0', stranger = (i) => go(B, i, to, 60000), mine = (i) => go(B, i, B.pub(i) + '.w0', 1000);
    for (const i of [1, 2, 3, 4, 5]) await (i < 3 ? mine(i) : stranger(i)); // two strangers fit in a quarter of 500,000: p5 waits
    const b = await B.block();
    assert.deepEqual([signers(B, b), B.a.queueLength], [[1, 2, 3, 4], 1]);
    // p1 with its own, p3 again, p2 with its own, and p6, never served
    await mine(1); await stranger(3); await mine(2); await stranger(6);
    lines[chain] = [signers(B, await B.block()), B.a.queueLength];
    assert.deepEqual(B.checks, []);
  }
  assert.deepEqual(lines, { 7: [[5, 6, 1, 2], 1], 8: [[5, 1, 6, 2], 1] }, 'p6 has the place of p3, which waits');
});

// ---------------------------------------------------------------- what it costs the author, and what others do with such a block

test('an owner that sends a full block whenever it can makes the author build one twice once in nine blocks, no more; participants with one order each never do', { timeout: 60000 }, async () => {
  const B = await linkBench(ed25519, { name: 'erafaber-order-twice', people: 40, count: 1, chain: 8 });
  await install(B, 0, 36);
  for (let i = 1; i < 40; i++) await install(B, i, 1);
  await settle(B);
  const times = {};
  for (const every of [1, 2, 8, 9]) {
    times[every] = [];
    for (let n = 0; n < 27; n++) {
      if (n % every === 0) { await heavy(B, 0, 34); await go(B, 1, B.pub(1) + '.w0', 1000); }
      const before = B.a.stats.twice;
      await B.block();
      if (B.a.stats.twice > before) times[every].push(n);
    }
    await settle(B);
  }
  assert.deepEqual(times, { 1: [0], 2: [0], 8: [0], 9: [0, 9, 18] }, 'the blocks built twice, by how often a full one is sent');
  const now = B.a.stats.twice;
  for (let i = 1; i < 40; i++) await go(B, i, B.pub(i) + '.w0', HEAVY);
  const b = await B.block();
  assert.ok(B.a.queueLength > 0 && b.block.fuel > FULL - HEAVY - 20000);
  assert.equal(B.a.stats.twice, now, 'in turns they are the queue as it came');
});

/** A chain whose fifth block or so is built twice, with an order in it held back by a budget; fail: its storage refuses that block once. */
async function builtTwice(fail) {
  const B = await linkBench(ed25519, { name: 'erafaber-order-stored', people: 8, count: 2, chain: 8 }), a = B.a, texts = [];
  await install(B, 0, 40); await install(B, 1, 1);
  await settle(B);
  const snapshot = a.snapshotText(), half = a.head.height;
  await heavy(B, 0, 40);
  for (const i of [2, 3, 4, 5]) await go(B, i, B.pub(1) + '.w0', 60000);
  await go(B, 1, B.pub(1) + '.w0', 1000);
  if (fail) {
    const look = async () => ({ head: a.head, state: a.snapshotText(), waiting: a.queueLength, stats: { ...a.stats }, queued: await Promise.all([0, 1, 2, 3, 4, 5].map((i) => a.queued(B.pub(i)))), next: await a.nextSeq(B.pub(0)) });
    const before = await look();
    B.storage.put = async () => { throw new Error('the disk is full'); };
    await assert.rejects(a.author(), /the disk is full/);
    assert.deepEqual(await look(), before);
    delete B.storage.put;
  }
  const twice = [], held = [];
  for (let n = 0; n < 6; n++) { const was = a.stats.twice, b = await B.block(); twice.push(a.stats.twice - was); held.push(signers(B, b)); texts.push(a.blockText(b.height)); }
  assert.deepEqual([twice, B.checks], [[1, 0, 0, 0, 0, 0], []]);
  assert.deepEqual(held[0].slice(0, 4), [0, 2, 3, 1], 'each one\'s first, two of the four strangers held back');
  return { B, texts, snapshot, half };
}
test('a block built twice is taken by the others, by a node that replays the chain and by one from a snapshot; a storage that fails while it is stored leaves the node as it was, and it makes the same blocks after', { timeout: 60000 }, async () => {
  const { B, texts, snapshot, half } = await builtTwice(false), a = B.a, storage = new MemoryStorage();
  assert.deepEqual(B.nodes[1].head, a.head);
  await storage.put('snapshot', snapshot);
  for (const [n, from] of [[await Node.create({ genesis: B.genesis, crypto: ed25519 }), 0], [await Node.load({ genesis: B.genesis, crypto: ed25519, storage }), half], [await Node.load({ genesis: B.genesis, crypto: ed25519, storage: B.storage }), a.head.height]]) {
    for (let h = from + 1; h <= a.head.height; h++) assert.equal((await n.receive(a.blockText(h))).ok, true);
    assert.deepEqual(n.head, a.head);
  }
  assert.deepEqual((await builtTwice(true)).texts, texts);
});
