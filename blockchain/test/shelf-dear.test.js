// The dearest blocks there may be are still taken by the relay's shelf (blockchain/CONTRACT.md, "Row 12c5a", "A block has a length"): as long as a block may be, of what hardly packs, and with orders that burn a block's fuel, 120 of them in one put. On Cloudflare's local engine: relay/measure.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KEEPERS } from '../src/limits.js';
import { chainParams } from '../src/chain.js';
import { SHELF } from '../relay/bounds.js';
import { Check } from '../relay/check.js';
import { forged, markOf, quickCrypto } from './keepers-bench.js';
import { Stand, codec, dearRow, putOf, row } from './shelf-lib.js';

test('a check whose node is begun again from its own state, after every block or now and then, gives the copy that one run whole gives, and refuses the same lie; it keeps no more than it may of what it ran', { timeout: 60000 }, async () => {
  const { W, node, texts } = await row(4, 180), make = async (past, last = texts[179]) => {
    const p = putOf(W, texts, 60, 180, { last }), rows = [], groups = []; for (let i = 0; i < 120; i += 40) { const t = p.texts.slice(i, i + 40).join('\n'), x = await codec.pack(t); rows.push(x); groups.push([40, t.length, x.length]); }
    const b = p.block, c = new Check({ codec, crypto: quickCrypto, genesis: W.genesis, groups: rows, head: { at: b.at, chars: groups.reduce((n, g) => n + g[1], 0), from: p.from, groups, hash: p.hash, height: 180, writer: b.author }, past }); while (!(await c.look()).done); assert.ok(await c.open(await node.copy(60))); let r; do r = await c.run(); while (!r.done && !r.bad); return { began: c.began, copy: r.bad ? null : await c.copy(), r };
  };
  const whole = await make(Infinity), now = await make(40000), each = await make(0); assert.deepEqual([whole.began, each.began], [0, 120]); assert.ok(now.began >= 2 && now.began < 60, String(now.began)); assert.deepEqual(now.copy, whole.copy); assert.deepEqual(each.copy, whole.copy); assert.equal(whole.copy.state, (await node.copy(180)).state);
  const last = await forged(texts[179], () => ({ state: 'e'.repeat(64) }), [...W.people, W.founder].find((p) => p.pub === JSON.parse(texts[179]).author)); for (const past of [Infinity, 0]) { const { r } = await make(past, last); assert.deepEqual([r.bad, r.fault, r.height], ['state digest', 'blocks', 180]); }
});

test('120 blocks, 95 of them of the greatest length and 20 of a whole block\'s fuel: taken in several pieces of work, each within its time and blocks, with others answered in between', { timeout: 60000 }, async (t) => {
  const { W, dear, sizes, texts } = await dearRow({ blocks: 120, fuel: 20, long: 95 }), whole = chainParams(W.genesis).orderFuel; assert.equal(sizes.filter((n) => n > 0.98 * KEEPERS.block && n <= KEEPERS.block).length, 95); assert.equal(dear.filter((n) => n > 0.95 * whole).length, 20);
  // (a block of simulated time takes 25 ms and one of the dearest 120, as measured)
  let ran = 0; const S = await new Stand(W, { at: 125, pace: () => (ran++ % 6 === 0 ? 120 : 25) }).open(), F = S.one(W.founder), other = S.one(W.people[1]), p = putOf(W, texts, 0, 120), m = await markOf(W.founder, W.gh, 120, p.hash); p.marks = [{ land: m.land, sig: m.sig }];
  let most = 0, packed = 0, steps = 0; const give = S.back.give.bind(S.back); S.back.give = (k, bytes) => { packed += bytes.length; return give(k, bytes); }; const step = S.back.step.bind(S.back); S.back.step = async (...a) => { const from = S.clock.now, r = await step(...a); most = Math.max(most, S.clock.now - from); steps++; return r; };
  let taken = null; F.give(p).then((r) => { taken = r; }); let answers = 0; while (taken === null && answers < 400) { const r = await S.wait(other.read(), 1000); assert.ok(r.value !== undefined && r.ms <= 100, 'a reading is answered at once'); answers++; await S.run(50); }
  t.diagnostic(JSON.stringify({ answers, chars: p.texts.reduce((n, x) => n + x.length, 0), most, packed, steps })); assert.deepEqual([taken?.why, taken?.line[0].height], [undefined, 120]); assert.ok(steps >= 4 && most <= SHELF.step + 200, steps + ' ' + most); assert.ok(packed <= SHELF.bytes && packed > 0.78 * 95 * KEEPERS.block, String(packed)); assert.equal(S.desk.held, 0);
});
