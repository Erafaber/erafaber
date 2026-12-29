// Lands that lie (blockchain/CONTRACT.md, "Row 12c2"), in simulated time (keepers-sim.js, keepers-liars.js), and how much of the last minutes each lie can undo at most: the honest lands
// come to one chain, keep the turns, and no order of theirs is lost without a word. keepers-secret.test.js has the branches kept secret.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Gang, claimSilence, copyOf, earlyBlock, outOfTurn, poison, say, twoFaces, undone, wrongBlock } from './keepers-liars.js';
import { settled, told, world } from './keepers-sim.js';
import './shelf-sim.js';

/** `n` honest lands and `k` that lie; twins: the liars' lands also live as anybody. After 100 s. */
async function liars(n, k, seed, { alive = true, twins = false, ...opts } = {}) {
  const S = await world(n + (twins ? k : 0), { seed, ...opts, lands: n + k }), G = await Gang.make(S, Array.from({ length: k }, (_, i) => n + i), { alive: alive && !twins }); await S.run(100000); return { G, S, now: () => Math.floor((S.now - S.W.genesis.t0) / 1000), since: S.now - S.W.genesis.t0 };
}
const good = async (S, most) => { S.liars.clear(); const r = await settled(S, most); assert.deepEqual(r.faults, []); return r; };
const honest = (S) => [...S.live.values()], heights = (S) => Math.min(...S.heads().map((h) => h.height));

test('a block out of its turn, one with a turn\'s second but another place, and one of somebody without a land: refused by all, and the World does not wait', async () => {
  const { G, S, now } = await liars(4, 1, 'turn', { alive: false }), was = heights(S);
  // most are good in all but their turn: their state, their fuel, their signature
  const early = async (who, at) => { const x = await earlyBlock(G, who, at); S.send(4, null, say('block', x.line, x.text)); return x; }, lies = new Set(), me = S.W.people[4];
  for (let k = 0; k < 30; k++) { if (k % 3 === 0) { await outOfTurn(S, G); await outOfTurn(S, G, 0, G.node.last.at + 2); } else if (G.node.waitOf(me.pub) > 2) lies.add((await early(me, G.node.last.at + (k % 3))).line.hash); await S.run(k % 2 ? 700 : 1300); }
  const end = heights(S); assert.ok(lies.size >= 15, lies.size + ' of them'); const same = async () => { for (let k = 0; k < 100 && !(honest(S).every((h) => h.node.head.hash === G.node.head.hash) && G.node.waitOf(me.pub) > 2); k++) await S.run(50); }; await same();
  for (const [who, at] of [[me, 1], [me, 2], [S.W.founder, 1], [S.W.founder, 5]]) { const x = await earlyBlock(G, who, G.node.last.at + at); for (const h of honest(S)) { const r = await h.node.receive(x.text); assert.deepEqual([r.ok, r.why], [false, 'turn']); } }
  for (const h of honest(S)) for (let b = was + 1; b <= h.node.head.height; b++) assert.ok(!lies.has(h.node.hashAt(b)), 'block ' + b); assert.ok(now() > 0);
  // (a block for every second, as without the liar)
  const b = await S.blocks(honest(S)[0]), after = b.filter((x) => x.height > was && x.height <= end); assert.ok(after.length >= 28); for (const x of after) assert.equal(x.at - b.find((y) => y.height === x.height - 1).at, 1, 'block ' + x.height); assert.ok(honest(S).every((h) => told(h, 'branch').length === 0 && h.keeper.stats.failed > 0)); await good(S);
});

test('a block from the future: beyond 60 s it is not looked at; within them it is valid in a writer\'s own term, and what follows it goes on at a block every two seconds until the clocks meet', async () => {
  const { G, S, now } = await liars(4, 1, 'future'), was = heights(S);
  for (let k = 0; k < 20; k++) { const x = await wrongBlock(G, 0, { at: now() + 300 }); S.send(4, null, say('block', x.line, x.text)); await S.run(1000); }
  assert.ok(heights(S) >= was + 19);
  // the liar's own term: 5 blocks, each at the last second the others take
  let t = 0; while (G.node.waitOf(S.W.pub(4)) !== 1 && t++ < 9000) await S.run(200);
  for (let k = 0; k < 5; k++) { const prev = G.node.last, r = await G.node.author({ at: Math.max(prev.at + 1, now() + 55) }); S.send(4, null, say('block', { at: G.node.last.at, by: S.W.pub(4), hash: r.hash, height: r.height, prev: prev.hash }, r.text)); await S.run(1000); }
  assert.ok(t < 9000); const ahead = honest(S)[0].node.last.at - now(); assert.ok(ahead > 40, String(ahead)); const h0 = heights(S); await S.run(60000); assert.ok(heights(S) - h0 >= 22, 'blocks go on: ' + (heights(S) - h0)); await S.run(60000); assert.ok(honest(S)[0].node.last.at - now() < 2); await good(S);
});

test('a silence claimed that nobody saw: the block waits until the clock of whoever reads it has seen it, so the writer\'s own next block comes first; nothing is undone', async (t) => {
  const { G, S, since } = await liars(4, 1, 'silence', { every: 2000 }), was = heights(S);
  // (a copy of its node tells the lie: the gang's own goes on with the World)
  for (let k = 0; k < 40; k++) { if (G.node.waitOf(S.W.pub(4)) > 2) await claimSilence(S, { nodes: [await copyOf(G, 0)], who: G.who }); await S.run(1500); }
  assert.ok(heights(S) >= was + 57, 'a block a second: ' + (heights(S) - was)); const u = undone(S, since); t.diagnostic(JSON.stringify(u)); assert.ok(u.seconds <= 3); await good(S);
});

test('two blocks for every height of its term, one to each half: the halves are one again at the next milestone at the latest, and nothing older than its term is undone', { timeout: 60000 }, async (t) => {
  const { G, S, now, since } = await liars(4, 1, 'two faces'); let k = 0; while (!(G.node.waitOf(S.W.pub(4)) === 1 && G.node.last.author !== S.W.pub(4)) && k++ < 4000) await S.run(200);
  const at = now(), u0 = S.now - S.W.genesis.t0; await twoFaces(S, G, [[0, 1], [2, 3]], 58); await S.run(3000); const r = await S.until(() => S.one(), 60000); assert.ok(r >= 0 && r < 40000, 'one again after ' + r); const u = undone(S, Math.max(since, u0)); t.diagnostic(JSON.stringify({ at, r, ...u })); assert.ok(u.seconds <= 31, JSON.stringify(u)); await good(S);
});

test('a writer that keeps the blocks of its own term back for 10, 20 and 40 s and then shows them all: another took over after 3 s, and at most what was written since its term began is undone', { timeout: 60000 }, async (t) => {
  for (const ms of [10000, 20000, 40000]) {
    const { G, S, now } = await liars(4, 1, 'kept back ' + ms); let k = 0; while (!(G.node.waitOf(S.W.pub(4)) === 1 && G.node.last.author !== S.W.pub(4)) && k++ < 9000) await S.run(200); assert.ok(k < 9000);
    const at = S.now - S.W.genesis.t0; G.part(); await S.run(ms); await G.build(now()); await G.show(); await S.run(15000); const u = undone(S, at); t.diagnostic(JSON.stringify({ ms, ...u })); assert.ok(u.seconds <= Math.min(31, ms / 1000)); if (ms === 40000) assert.equal(u.blocks, 0); await good(S);
  }
});

test('marks forged, repeated, of another block, of somebody without a land: none is kept, none enters a block, and the marks of the honest are all there', async () => {
  const { G, S } = await liars(4, 1, 'marks', { twins: true }), a = honest(S)[0].node; S.liars.clear();
  for (let k = 0; k < 90; k++) {
    const h = 30 * Math.floor(a.head.height / 30), hash = a.hashAt(h), me = S.W.pub(4), sig = 'a'.repeat(128);
    for (const m of [{ hash, height: h, land: me, sig }, { hash, height: h, land: S.W.pub(1), sig }, { hash: '1'.repeat(64), height: h, land: me, sig }, { hash, height: h, land: 'e'.repeat(64), sig }, { hash, height: h - 1, land: me, sig }]) S.send(4, null, say('mark', m));
    await S.run(1000);
  }
  for (const x of honest(S)) for (const i of [0, 1, 2, 3]) assert.ok(x.node.marksHeld.includes(S.W.pub(i)) || x.node.marksOf(30 * Math.floor((x.node.head.height - 1) / 30)).includes(S.W.pub(i)));
  for (const b of await S.blocks(honest(S)[0])) for (const m of b.marks ?? []) assert.ok(S.W.people.some((p) => p.pub === m.land)); assert.ok(Object.keys(a.stats).length > 0); G.S.live.get(4); await good(S);
});

test('a branch that would win and fails when it is run, offered by two lands again and again for five minutes: each asks for it a few times and runs the block that fails once; the World goes on; what is undone is what the good blocks before it are worth, once', async (t) => {
  // whether it would win hangs on where in a term it begins, so several beginnings; each beside the same World in which it is not shown
  let won = 0;
  for (const wait of [0, 16, 44]) {
    const grew = [];
    for (const show of [false, true]) {
      const { G, S, since } = await liars(4, 2, 'poison ' + wait); await S.run(20000 + 1000 * wait); G.part(); await S.run(8000); await G.build(Math.floor((S.now - S.W.genesis.t0) / 1000) + 30); const p = await poison(G), was = heights(S);
      for (let k = 0; k < 300; k++) { if (show) p.show(); await S.run(1000); }
      grew.push(heights(S) - was); if (!show) continue;
      const ran = honest(S).some((x) => x.keeper.stats.failed > 0); if (ran) won++;
      t.diagnostic(JSON.stringify({ gave: G.gave, grew, ran, wait, ...undone(S, since) })); assert.ok(grew[1] >= grew[0] - 15, grew.join()); assert.ok(G.gave <= 4 * (ran ? 8 : 30), G.gave + ' answers of its own were asked for'); assert.ok(undone(S, since).seconds <= 35 && honest(S).every((x) => told(x, 'branch').length <= 2)); await good(S);
    }
  }
  assert.ok(won >= 2);
});
