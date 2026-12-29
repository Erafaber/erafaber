// The longest a block may be on chain version 9 (blockchain/CONTRACT.md, "Row 12c5a", "A block has a length"): every node refuses a longer one, every writer keeps to it, and nothing stops a writer for good.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canon } from '../src/canon.js';
import { readBlock } from '../src/chain.js';
import { KEEPERS, LIVE } from '../src/limits.js';
import { Node } from '../src/node.js';
import { Lands9, forged, markOf, order, person, quickCrypto } from './keepers-bench.js';

const { block: MOST } = KEEPERS, text = (n) => 'x'.repeat(n);
const world = async (n) => { const W = await Lands9.make(n), seqs = W.people.map(() => 2); return { W, a: W.nodes[0], give: async (i, x) => { const o = await order(W.people[i], W.gh, seqs[i], 'add', x), r = await W.nodes[0].submit(o); if (r.ok) { seqs[i]++; for (const k of W.nodes.slice(1)) await k.submit(o); } return r; } }; };

test('a block at the bound is taken, one character more is refused by its length; one without orders and marks may be longer, so that a chain cannot be left without a block that may be written', async () => {
  const { W, a, give } = await world(2), w = W.next(), node = W.nodes[w]; for (const k of [0, 1]) for (let i = 0; i < 3; i++) assert.ok((await give(k, text(40000))).ok);
  const r = await node.author(); assert.ok(r.ok && r.text.length <= MOST); const b = readBlock(r.text, 9).block, pad = MOST - r.text.length;
  // (the hash of a longer one is another: only the length is looked at here)
  const longer = (n) => forged(r.text, (x) => ({ orders: x.orders.map((o, i) => (i === 0 ? { ...o, input: o.input + text(n) } : o)) }), W.people[w]);
  const at = await longer(pad), over = await longer(pad + 1); assert.equal(at.length, MOST); assert.equal(readBlock(at, 9).bad, undefined); assert.match(readBlock(over, 9).bad, /at most 262144 characters/);
  const other = W.nodes[1 - w], refused = await other.receive(over); assert.deepEqual([refused.ok, refused.why], [false, 'text']); assert.ok((await other.receive(r.text)).ok); assert.equal(b.orders.length, 6);
  // (an earlier version has no such bound: what was recorded reads as it did)
  const runs = Array.from({ length: 1500 }, (_, i) => ({ from: 'chain.' + i + text(80), number: 1, reason: 1, to: text(80) })), bare = await forged(r.text, () => ({ fuel: 0, messages: { lost: runs, refused: [], runs: [] }, orders: [], receipts: [] }), W.people[w]); assert.ok(bare.length > MOST); assert.equal(readBlock(bare, 9).bad, undefined);
  const marked = await forged(bare, () => ({ marks: [{ land: W.pub(0), sig: 'a'.repeat(128) }] }), W.people[w]); assert.match(readBlock(marked, 9).bad, /at most/); assert.ok(a.head.height >= 1);
});

test('a writer with more waiting than fits writes several blocks, none longer than the bound, and loses no order; with its marks beside them', async () => {
  const { W, a, give } = await world(3), sizes = []; let given = 0; for (let k = 0; k < 40; k++) { const n = [100, 60000, 9000, 150000, 30000][k % 5]; assert.ok((await give(k % 3, text(n))).ok); given++; }
  let held = 0; while (a.queueLength > 0) { const i = W.next(), r = await W.nodes[i].author({ chars: LIVE.orders }); assert.ok(r.ok && r.dropped.length === 0 && r.orders > 0, JSON.stringify([r.ok, r.dropped, r.orders])); for (const n of W.nodes) if (n !== W.nodes[i]) assert.ok((await n.receive(r.text)).ok); held += r.orders; sizes.push(r.text.length); }
  assert.equal(held, given); assert.ok(sizes.every((n) => n <= MOST), sizes.join()); assert.ok(sizes.some((n) => n > 0.7 * MOST), sizes.join());
  // 256 lands may mark: marks take a fifth of a block, and an order of the greatest length still goes in, with them or one block later
  while (a.head.height < 30) await W.write(W.next()); for (const p of W.people) for (const n of W.nodes) assert.ok((await n.hear(await markOf(p, W.gh, 30, a.hashAt(30)))).ok);
  const empty = canon(await order(W.people[0], W.gh, 99, 'add', '')).length, most = await give(0, text(KEEPERS.order - empty)); assert.ok(most.ok, JSON.stringify(most)); assert.ok((await give(1, text(KEEPERS.order - empty))).ok); const r = await W.write(W.next()); assert.deepEqual([r.ok, r.orders, r.left], [true, 1, 1]); assert.ok(readBlock(r.text, 9).block.marks.length === 3);
  assert.equal((await give(0, text(KEEPERS.order - empty + 3))).why, 'too long');
});

test('an order of the greatest length that sends all the messages it can pay for, each refused and named in the block, still fits one', async () => {
  const { seed } = await import('../src/registry.js'), { registerSeed, registerGenesis } = await import('./keepers-bench.js');
  // a program that sends another more messages than it lets wait: the block's record names every one that is refused
  const name = 'deaf_' + 'x'.repeat(50), loud = seed('loud_' + 'y'.repeat(50), 'entry fn cry(x) { let n = x[0]; for i in range(0, n) { send("chain.' + name + '", i, null); } return n; }\nfn main(x) { return 0; }\n', {}, 6), deaf = seed(name, 'entry fn take(m) { return 0; }\nfn main(x) { return 0; }\n', {}, 6, { inbox: { entry: 'take', fuel: 100, queue: 1, sender: 1 } });
  const founder = await person('founder'), genesis = registerGenesis(founder.pub, { seeds: [deaf, loud, registerSeed()] }), node = await Node.create({ crypto: quickCrypto, genesis, signer: founder }), { signOrder } = await import('../src/chain.js'), cry = (seq, n, pad = 0) => signOrder(founder, node.genesisHash, seq, { entry: 'cry', input: canon([n, text(pad)]), kind: 'call', program: 'chain.' + loud.name });
  assert.ok((await node.submit(await cry(1, 10))).ok); const one = await node.author(), said = readBlock(one.text, 9).block; assert.equal(one.orders, 1);
  if (said.messages === undefined || said.messages.refused.length !== 9) assert.fail(JSON.stringify(said.receipts) + JSON.stringify(said.messages));
  assert.ok((await node.submit(await cry(2, 210, 196200))).ok); const p = await person(3); await node.submit(await order(p, node.genesisHash, 1, 'claim')); const r = await node.author(); assert.ok(r.ok && r.text.length <= MOST);
  const { messages, receipts } = readBlock(r.text, 9).block; assert.deepEqual([r.orders, receipts[0].ending, messages.refused.length], [2, 0, 209]); assert.ok(receipts[0].fuel > 480000 && r.text.length > 230000, r.text.length + ' ' + receipts[0].fuel); assert.ok(node.last.holders.includes(p.pub));
});
