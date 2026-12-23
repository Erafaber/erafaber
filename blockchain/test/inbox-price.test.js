// The price of a message whose receiver's inbox does not name its sender (blockchain/CONTRACT.md row 9d2): it pays the send
// alone, whatever its applying would ask, and what the chain does for it (looking for the sender in the longest list there may
// be, twice, its refusal in the block and in the state) stays within PRICE_FACTOR of the ordinary time per unit of fuel
// when a block's orders are nearly nothing else. As messages-price.test.js: the smallest time of several blocks counts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRICE_FACTOR } from '../src/box.js';
import { CHAIN_REASON as R } from '../src/chain.js';
import { MESSAGES, SENDERS } from '../src/limits.js';
import { ed25519 } from '../src/crypto.js';
import { SENDER } from './message-programs.js';
import { linkBench, mine6 } from './link-programs.js';
import { ordinaryCases } from './price-cases.js';
import { perUnit, samplesOf } from './price-measure.js';
import { programFiles } from './build-vectors.mjs';

const SENDS = 8;
/** An inbox that takes all it may, of the longest names there are, each like the sender's own but for its last characters. */
const inbox = (fuel, from) => ({ source: `entry fn take(x) { return 0; }\nfn main(x) { return ${fuel}; }\n`, reach: {}, inbox: { entry: 'take', fuel, queue: MESSAGES.queue, sender: MESSAGES.sender, ...(from ? { from } : {}) } });

test('a refused message pays its send and nothing for its applying, the same to an inbox that asks much and to one that asks little; one that is named pays both', async () => {
  const B = await linkBench(ed25519, { people: 2, chain: 8 }), s = B.name(1, 's'), to = (n) => B.name(0, n);
  await B.order(B.p(1), mine6('s', SENDER));
  for (const [n, fuel, from] of [['little', 1000, ['thing.*']], ['costly', 240000, ['thing.*']], ['listen', 1000, [s]]]) await B.order(B.p(0), mine6(n, inbox(fuel, from)));
  await B.block();
  const fuel = {};
  for (const n of ['little', 'costly', 'listen']) { await B.call(1, s, 'send_all', [[to(n), 1, 1]]); fuel[n] = (await B.block()).block.receipts[0].fuel; }
  await B.call(1, s, 'send_all', [['chain.' + 'n'.repeat(to('little').length - 6), 1, 1]]);
  fuel.none = (await B.block()).block.receipts[0].fuel;
  assert.deepEqual([fuel.little, fuel.costly, fuel.listen], [fuel.none, fuel.none, fuel.none + 2 * (100 + 1000)]);
  assert.deepEqual(B.checks, []);
});

test('a block full of messages to inboxes that do not name their sender, the lists as long as they may be, takes at most the factor times the ordinary time per unit of fuel', { timeout: 60000 }, async () => {
  const l = ordinaryCases(samplesOf(programFiles())).map((c) => perUnit(c).ns).sort((a, b) => a - b), ns = l[(l.length - 1) >> 1];
  const B = await linkBench(ed25519, { people: SENDS + 1, count: 2, chain: 8 }), long = 's'.repeat(64);
  // the senders' names, but for the last of 129 characters: each item is compared to its end
  const near = (i) => Array.from({ length: SENDERS.from }, (_, k) => B.pub(i) + '.' + 's'.repeat(63) + String.fromCharCode(97 + k));
  for (let i = 1; i <= SENDS; i++) { await B.order(B.p(i), mine6(long, SENDER)); await B.order(B.p(0), mine6('sink' + i, inbox(120, near(i)))); }
  assert.ok((await B.block()).reasons.every((r) => r === 0));
  let best = Infinity, count = 0;
  for (let k = 0; k < 5; k++) {
    for (let i = 1; i <= SENDS; i++) await B.call(i, B.name(i, long), 'send_all', [[B.name(0, 'sink' + i), 1, 300]]);
    const r = await B.a.author(), t0 = performance.now(), ok = (await B.nodes[1].receive(r.text)).ok, ms = performance.now() - t0, b = JSON.parse(r.text);
    assert.equal(ok, true);
    count = b.messages.refused.length;
    assert.ok(b.receipts.every((x) => x.reason === 0) && b.messages.refused.every((x) => x.reason === R.notNamed));
    best = Math.min(best, ms * 1e6 / b.receipts.reduce((s, x) => s + x.fuel, 0));
  }
  assert.equal(count, 300 * SENDS);
  console.log(`a message refused by the list of its receiver's inbox, ${SENDERS.from} names of 129 characters: ${(best / ns).toFixed(2)} times the ordinary time per unit (${ns.toFixed(2)} ns)`);
  assert.ok(best / ns <= PRICE_FACTOR, (best / ns).toFixed(2) + ' times');
});
