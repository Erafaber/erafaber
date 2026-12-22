// The price of what the chain itself does with a message, outside the box (blockchain/CONTRACT.md row 9a): its keys
// written, hashed and taken out, its place in a queue, the block's record. A node checks blocks whose fuel is nearly all
// messages, of the cheapest kind (nothing asked to apply one): sent, applied, and refused; the time per unit of fuel
// stays within PRICE_FACTOR of the ordinary time per unit, as price.test.js asks of the box. The smallest time of several
// blocks counts, since load only adds time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRICE_FACTOR } from '../src/box.js';
import { MESSAGES } from '../src/limits.js';
import { ed25519 } from '../src/crypto.js';
import { SENDER, installMine, messageBench } from './message-programs.js';
import { ordinaryCases } from './price-cases.js';
import { perUnit, samplesOf } from './price-measure.js';
import { programFiles } from './build-vectors.mjs';

const ordinary = () => { const l = ordinaryCases(samplesOf(programFiles())).map((c) => perUnit(c).ns).sort((a, b) => a - b); return l[(l.length - 1) >> 1]; };

test('the block\'s fuel for messages counts their characters: a block of messages of 64,000, lost for want of fuel (an inbox of 1) or applied with just enough, takes at most the factor times the ordinary time per unit, and is within messageFuel', { timeout: 60000 }, async () => {
  const ns = ordinary(), LENGTH = 8000, chars = 8 * LENGTH + 1; // a list of LENGTH numbers of 7 digits
  const enough = 30 + 4 * (LENGTH + 1) + (chars >> 1) + 50;
  const B = await messageBench(ed25519, { people: 4, count: 2 });
  const BIG = { source: 'entry fn go(x) { let v = list(x.len, 1000000); let n = 0; for i in range(0, x.times) { n = send(x.to, v, null); } return n; }\nfn main(x) { return 0; }\n', reach: {} };
  for (const [name, fuel] of [['none', 1], ['enough', enough]]) await B.order(B.p(0), installMine(name, { source: 'entry fn take(x) { return 0; }\nfn main(x) { return ' + fuel + '; }\n', reach: {}, inbox: { entry: 'take', fuel, queue: MESSAGES.queue, sender: MESSAGES.sender } }));
  for (const i of [1, 2, 3]) await B.order(B.p(i), installMine('big', BIG));
  await B.block();
  for (const name of ['none', 'enough']) {
    const to = B.pub(0) + '.' + name;
    for (let k = 0; k < 3; k++) { for (const i of [1, 2, 3]) await B.call(i, B.pub(i) + '.big', 'go', { len: LENGTH, times: 15, to }); assert.deepEqual((await B.block()).reasons, [0, 0, 0]); }
    let best = Infinity, applied = 0, lost = 0;
    const count = (m) => {
      applied += m.runs.reduce((s, x) => s + x.count, 0); lost += m.lost.length;
      return m.runs.reduce((s, x) => s + x.fuel + (x.alone ? x.alone.fuel : 0) + x.count * (MESSAGES.each + (chars >> 1)), 0);
    };
    // the blocks above already applied some: only what waits still is measured
    const waited = (await B.a.messages(to)).count;
    assert.ok(waited > 20, waited + ' wait');
    while ((await B.a.messages(to)).count) {
      const r = await B.a.author(), t0 = performance.now(), ok = (await B.nodes[1].receive(r.text)).ok, ms = performance.now() - t0;
      assert.equal(ok, true);
      const fuel = count(JSON.parse(r.text).messages);
      assert.ok(fuel <= MESSAGES.fuel, 'counted ' + fuel);
      best = Math.min(best, ms * 1e6 / fuel);
    }
    assert.deepEqual([applied, lost], [waited, name === 'none' ? waited : 0], name);
    console.log(`messages of ${chars} characters, inbox fuel ${name}: ${(best / ns).toFixed(2)} times the ordinary time per unit`);
    assert.ok(best / ns <= PRICE_FACTOR, name + ': ' + (best / ns).toFixed(2) + ' times');
  }
});

test('what the chain does with a message is paid for: a block of messages sent, applied or refused takes at most the factor times the ordinary time per unit of fuel', { timeout: 60000 }, async () => {
  const ns = ordinary();
  const B = await messageBench(ed25519, { people: 9, count: 2 });
  const SINK = { source: 'entry fn take(x) { return 0; }\nfn main(x) { return 0; }\n', reach: {}, inbox: { entry: 'take', fuel: 120, queue: MESSAGES.queue, sender: MESSAGES.sender } };
  await B.order(B.p(0), installMine('sink', SINK));
  for (let i = 1; i < 9; i++) await B.order(B.p(i), installMine('s', SENDER));
  await B.block();
  const sink = B.pub(0) + '.sink', best = { sent: Infinity, applied: Infinity, refused: Infinity };
  /** One block, checked by the second node: the time per unit of the fuel of its orders and of its messages. */
  const block = async (what) => {
    const r = await B.a.author(), t0 = performance.now(), ok = (await B.nodes[1].receive(r.text)).ok, ms = performance.now() - t0;
    assert.equal(ok, true);
    const b = JSON.parse(r.text), m = b.messages || { lost: [], refused: [], runs: [] };
    assert.deepEqual([m.lost.length, b.receipts.filter((x) => x.reason !== 0).length], [0, 0]);
    const fuel = b.receipts.reduce((s, x) => s + x.fuel, 0) + m.runs.reduce((s, x) => s + x.fuel + MESSAGES.each * x.count, 0);
    if (what) best[what] = Math.min(best[what], ms * 1e6 / fuel);
    return m;
  };
  const send = async (to, times) => { for (let i = 1; i < 9; i++) await B.call(i, B.pub(i) + '.s', 'send_all', [[to, 1, times]]); };
  for (let k = 0; k < 4; k++) {
    await send(sink, 1200);
    await block('sent');
    assert.ok((await block('applied')).runs.length > 0);
    while ((await B.a.messages(sink)).count) await block(null);
    await send('chain.none', 2000);
    assert.equal((await block('refused')).refused.length, 16000);
  }
  const ratio = Object.fromEntries(Object.entries(best).map(([k, v]) => [k, v / ns]));
  console.log(`the chain's part of a message: ordinary ${ns.toFixed(2)} ns a unit; ${Object.entries(ratio).map(([k, v]) => k + ' ' + v.toFixed(2) + ' times').join(', ')}`);
  for (const [k, v] of Object.entries(ratio)) assert.ok(v <= PRICE_FACTOR, k + ': ' + v.toFixed(2) + ' times');
});
