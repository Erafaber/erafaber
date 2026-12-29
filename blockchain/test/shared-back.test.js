// The relay goes away and comes back while several share a World (blockchain/CONTRACT.md, "Row 12c5b"), in simulated time: who comes then waits for those who were there, and they are on one chain at once. (Who comes while the relay is there: shared-wait.test.js.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { dice } from './keepers-sim.js';
import { house, one } from './shared-lib.js';

const BEFORE = /has just started again\. This page waits for those who were in the World before/;

test('the relay began again: lands that know each other say nothing in the open room, whose few words are left to who comes, and are on one chain at once; one whose own connection was lost asks who is there', async () => {
  const { G, pages } = await house(3, { seed: 'house 44' }); await G.run(39000); const said = () => pages.map((p) => p.world.stats().shared.link.open); let was = said(); G.place.stop(); await G.run(57000); assert.ok(!one(pages), 'while it was away each went on alone'); await G.place.start();
  await G.until(() => pages.every((p) => p.world.stats().shared.connected), 60); const s = await G.until(() => one(pages), 60); assert.ok(s <= 5, `on chains of their own for ${s} s more`); await G.run(15000); assert.deepEqual(said(), was); await G.same();
  const [a] = pages; was = said(); G.place.cut.add(a.address); for (const s of [...G.place.sockets]) if (s.who === a.address) s.end(); await G.run(12000); G.place.cut.clear(); await G.until(() => a.live, 60); await G.run(15000); assert.ok(said()[0] > was[0]); await G.same(); G.close();
});

test('the relay is back before those who were in the World have found it again: who comes first waits for them, and is told why; but not when the World had been left by everybody long ago, nor for ever', async () => {
  for (const back of [true, false]) {
    const { G, pages } = await house(2, { seed: 'first' }); await G.run(125000); G.place.stop(); await G.run(60000); G.place.cut.add('house/1'); G.place.cut.add('house/2'); await G.place.start(); const d = await G.open(9, { address: 'other' }); d.world.join('Dan');
    await G.run(15000); assert.equal(d.info.unmet, 'before'); assert.match(d.shared.coming + d.shared.away, BEFORE); assert.equal(d.plot, null); if (back) G.place.cut.clear(); const s = await G.until(() => d.live, 60); await G.run(1000); if (back) { await G.until(() => pages.every((p) => p.live), 60); await G.same(); } else assert.ok(s > 25 && s < 40, s + ' s'); G.close();
  }
  const { G, pages } = await house(2, { seed: 'long ago' }); await G.run(125000); for (const p of pages) p.close(); G.place.stop(); await G.run(1200000); await G.place.start(); const d = await G.open(9, { address: 'other' }); assert.ok(await G.until(() => d.live, 60) < 12); G.close();
});

test('the relay goes away while he waits, for longer than he would have waited: once it is back he waits anew for those who were there, who find it later than he does', async () => {
  for (const [n, away, late] of [[1, 230, 28], [3, 180, 10]]) {
    const { G, pages } = await house(n, { seed: 'away in the wait ' + n }); await G.run(130000); G.place.drop = (m) => m.open === true; const d = await G.open(9, { address: 'house/9' }); d.world.join('Dan'); await G.run(20000); assert.equal(d.info.unmet, 'there');
    G.place.stop(); await G.run(1000 * away); assert.equal(d.live, false); G.place.drop = null; for (const p of pages) G.place.cut.add(p.address); await G.place.start(); G.clock.add(() => G.place.cut.clear(), 1000 * late);
    let apart = 0, had = null, live = null; for (let i = 0; i < 200; i++) { await G.run(1000); if (!d.live) continue; live ??= i + 1; apart = one([pages[0], d]) ? 0 : apart + 1; assert.ok(apart <= 3, `${n} and he: apart since ${apart} s`); if (had !== null) assert.equal(d.plot, had, 'the land he had is his'); had = d.plot; }
    assert.notEqual(had, null); assert.ok(live <= 60, live + ' s'); await G.same(); G.close();
  }
});

test('just after the relay began again, in a house of several players (their words in the open room are few): a newcomer waits for those who were there, plays in no World of his own, and loses no land', async (t) => {
  // (lives of a search in which he had played alone for 27, 81 and 83 s, or lost his land; and one in which the relay had been away for long)
  const slow = []; for (const seed of [39, 41, 121, 307, 400]) {
    const rnd = dice('h' + seed), { G, pages } = await house(3, { seed: 'house ' + seed }); await G.run(125000 + 1000 * Math.floor(rnd() * 60)); G.place.stop(); await G.run(seed === 400 ? 480000 : 1000 * (15 + Math.floor(rnd() * 50))); await G.place.start(); await G.run(1000 * Math.floor(rnd() * 25));
    const d = await G.open(9, { address: 'house/9' }); d.world.join('Dan'); let apart = 0, had = null, live = null; for (let i = 0; i < 100; i++) { await G.run(1000); if (!d.live) continue; live ??= i + 1; apart = one([pages[0], d]) ? 0 : apart + 1; assert.ok(apart <= 3, `${seed}: apart since ${apart} s`); if (had !== null) assert.equal(d.plot, had, 'the land he had is his'); had = d.plot; }
    assert.notEqual(had, null, seed + ': no land'); assert.ok(live <= 60, `${seed}: ${live} s`); slow.push(live); await G.same(); G.close();
  }
  t.diagnostic('in it after ' + slow.join(', ') + ' s');
});
