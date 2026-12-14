// The World's node (sim/world-node.js) against liars and strangers, on SIMULATED time (test/lib/
// sim-clock.js, sim-net.js, sim-world.js, sim-fixtures.js; NOTES.md "Simulated time for the World node's
// tests"): the scenarios of the former test/world-node.test.js with the same names and assertions, real nodes on
// a virtual clock and an in-memory network of RelayCore relays. The node's time constants are the
// product's (WORLD_NODE) unless a test says why it keeps a shortened one; the relays' timing is the
// product's (RELAY_TIMING). Every key and random choice comes from the test's name: a test is the
// same history on every run (its diagnostics print the trace digest).
import assert from 'node:assert/strict';
import { memoryChainStore, worldRooms, savedBlock1, WORLD_NODE } from '../sim/world-node.js';
import * as chain from '../sim/chain.js';
import { simTest, SIM_TEST, live, hasLand, hashAt } from './lib/sim-world.js';
import { liarSnapshot, turnLiar, liesNotKept, strangerRosters, rndHex } from './lib/sim-fixtures.js';

const TEST = SIM_TEST;

/**
 * Waits for `cond` inside work the clock is already driving (a function run in a node's queue under
 * W.run): polls on the virtual clock, never drives it itself (a nested W.until would). → when true.
 */
function waitIn(W, cond, ms, what) {
  const end = W.now() + ms;
  return new Promise((resolve, reject) => {
    const iv = W.clock.timers.setInterval(() => {
      if (cond()) { W.clock.timers.clearInterval(iv); resolve(); } else if (W.now() > end) { W.clock.timers.clearInterval(iv); reject(new Error(`timed out after ${ms} ms waiting for ${what}`)); }
    }, 25);
  });
}

/**
 * n._enqueue(fn), but an assertion that fails inside fn fails the test (_enqueue logs and swallows
 * errors: in the former test/world-node.test.js such an assertion could not fail).
 */
async function inQueue(W, n, fn) {
  let error = null;
  await W.run(n._enqueue(async () => { try { await fn(); } catch (err) { error = err; } }));
  if (error) throw error;
}

/** Every 700 ms, the liars' rosters with a head 500 blocks above their own (the former test/world-node.test.js's beacon). */
function liarBeacon(W, liars) {
  const iv = W.clock.timers.setInterval(() => {
    for (const L of liars) {
      if (!L.chain) continue;
      const m = L._rosterMsg(null);
      m.head = { ...m.head, h: m.head.h + 500 };
      L.links.primary?.send(worldRooms(L.gid).open, JSON.stringify(m)).catch(() => {});
    }
  }, 700);
  return () => W.clock.timers.clearInterval(iv);
}

simTest('pin: a keeper that turns liar (signed gap blocks, then a fabricated snapshot that states the pin) is silent: a follower takes over within the bound; chains, lands and stores are kept', async (W, t) => {
  const testOnly = { ...TEST, termBlocks: 1000 };
  const F = await W.foundAndPin({ testOnly });
  const A = await W.node('A', { testOnly, pin: F.pin, store: F.store, land: F.land, transport: F.transport });
  await W.run(A.start());
  const stB = memoryChainStore();
  const B = await W.node('B', { testOnly, pin: F.pin, store: stB });
  const V = await W.node('V', { testOnly, pin: F.pin });
  await W.run(Promise.all([B.start(), V.start()]));
  await W.until(() => [A, B, V].every(hasLand), 40000, 'three lands');
  await W.oneChain([A, B, V], { minHeight: 3 });
  assert.ok(A.chain.isKeeper, 'A keeps the World');
  const lands = new Map([B, V].map((n) => [n, n.info().land]));
  const liar = turnLiar(W, A, [B, V]);
  const t0 = W.now();
  // only a block a follower RAN shows the keeper is alive: the gap blocks postpone nothing
  await W.until(() => [B, V].some((n) => live(n) && n.chain.isKeeper), 20000, 'a follower takes over from the lying keeper');
  const took = W.now() - t0;
  t.diagnostic(`takeover ${took} ms after the keeper stopped cutting and started sending gap blocks`);
  assert.ok(took <= WORLD_NODE.SILENCE_MS + 2 * WORLD_NODE.RANK_STEP_MS + 3000, `within the bound (${took} ms)`);
  await W.until(() => liar.answered >= 2, 20000, 'the liar served its fabricated snapshot');
  const h0 = Math.max(B.chain.head.height, V.chain.head.height);
  await W.oneChain([B, V], { minHeight: h0 + 4 });
  for (const n of [B, V]) {
    assert.equal(n.counts.caughtUpBySnapshot || 0, 0, `${n.label}: its chain was not replaced`);
    assert.deepEqual(n.info().land, lands.get(n), `${n.label}: it keeps its land`);
    assert.equal(n.chain.world.getPlayerByPub(n.me).name, n.label);
    assert.equal(n.info().block1, F.pin);
    assert.equal(n.events.setAside.length, 0);
    assert.ok((n.refused.badBlock || 0) + (n.refused.busy || 0) + (n.refused.unasked || 0) + (n.refused['snap:notVouched'] || 0) + n.events.deepFork.length > 0, `${n.label} heard the liar`);
  }
  liar.stop();
  // the store holds the World's chain: a restart continues it, with its land
  await W.run(B.stop());
  assert.equal(savedBlock1(stB.loaded), F.pin);
  const B2 = await W.node('B2', { testOnly, pin: F.pin, store: stB, land: B.land, transport: B.transport });
  await W.run(B2.start());
  assert.equal(B2.events.setAside.length, 0);
  assert.equal(B2.chain.world.getPlayerByPub(B2.me).name, 'B');
  await W.oneChain([B2, V], { minHeight: V.chain.head.height + 2 });
  assert.deepEqual(B2.info().land, lands.get(B));
});

// (replaces the vouching-era test of the same window: a liar's snapshot to a node that holds a chain is
// now refused unread, and a node that ran the World a moment ago is never found too far behind)
simTest('pin: a registered non-keeper liar in the window after the keeper dies, and right after a victim\'s restart: its fabricated snapshot is never followed, and the restarted victim takes over nothing while the liar is heard', async (W, t) => {
  const testOnly = { ...TEST, termBlocks: 1000 };
  const F = await W.foundAndPin({ testOnly });
  const K = await W.node('K', { testOnly, pin: F.pin, store: F.store, land: F.land, transport: F.transport });
  await W.run(K.start());
  const stV = memoryChainStore();
  const L = await W.node('L', { testOnly, pin: F.pin });
  const V = await W.node('V', { testOnly, pin: F.pin, store: stV });
  const B = await W.node('B', { testOnly, pin: F.pin });
  for (const n of [L, V, B]) { await W.run(n.start()); await W.until(() => hasLand(n), 40000, `${n.label} holds a land`); }
  await W.oneChain([K, L, V, B], { minHeight: 3 });
  const lands = new Map([V, B].map((n) => [n, n.info().land]));
  // the window after a keeper dies, held open: nobody takes over (as when the liar's other keys rank first)
  for (const n of [V, B]) n._watch = () => {};
  const liar = turnLiar(W, L, [V, B]);
  await W.run(K.stop({ abrupt: true }));
  // the keeper's last published block may still be on its way: the heads once it arrived
  await W.until(() => [V, B].every((n) => n.chain.head.height >= K.chain.head.height), 5000, 'the keeper\'s last block').catch(() => {});
  const heads = new Map([V, B].map((n) => [n, n.chain.head.hash]));
  await W.until(() => liar.answered >= 2 && [V, B].every((n) => (n.refused.unasked || 0) >= 1), 30000, () => `both victims were sent the liar's snapshot (answered ${liar.answered}; ${[V, B].map((n) => JSON.stringify(n.refused)).join(' ')})`);
  for (const n of [V, B]) {
    assert.equal(n.counts.caughtUpBySnapshot || 0, 0);
    assert.equal(n.counts.synced, 1, `${n.label}: only its first snapshot (as a new node)`);
    assert.equal(n.chain.head.hash, heads.get(n), `${n.label}: its chain is kept`);
    assert.deepEqual(n.info().land, lands.get(n));
    assert.equal(n.events.setAside.length, 0);
    assert.equal(n.events.deepFork.length, 0, `${n.label}: a liar's snapshot raises no deepFork`);
  }
  // takeovers again: the World continues on the honest lands' chain
  for (const n of [V, B]) delete n._watch;
  await W.until(() => [V, B].some((n) => n.chain.isKeeper), 20000, 'an honest land takes over');
  await W.oneChain([V, B], { minHeight: V.chain.head.height + 3 });
  // right after a restart, with a live honest land online: the liar's snapshot is not followed
  await W.run(V.stop());
  const V2 = await W.node('V2', { testOnly, pin: F.pin, store: stV, land: V.land, transport: V.transport });
  turnLiar(W, L, [V2]);
  await W.run(V2.start());
  await W.oneChain([V2, B], { minHeight: B.chain.head.height + 3 });
  assert.equal(V2.counts.synced, 0);
  assert.equal(V2.chain.world.getPlayerByPub(V2.me).name, 'V');
  // right after a restart with ONLY the liar online (its signed gap blocks are heard): this node is a
  // returner that hears the World run beyond it, so it takes over nothing (R3), and it ran the World a
  // moment ago, so it is never found too far behind: it keeps its chain and waits
  await W.run(B.stop());
  await W.run(V2.stop());
  const V3 = await W.node('V3', { testOnly, pin: F.pin, store: stV, land: V.land, transport: V.transport });
  turnLiar(W, L, [V3]);
  await W.run(V3.start());
  const h3 = V3.chain.head.hash;
  await W.until(() => V3.info().behind && (V3.refused.unasked || 0) + (V3.refused.busy || 0) >= 1, 20000, () => `V3 hears the liar (${JSON.stringify(V3.refused)} ${JSON.stringify(V3.info().behind)})`);
  // (the former test/world-node.test.js: 3 * its findWaitMs; here the node's own FIND_WAIT_MS, the product's)
  const end = W.now() + 3 * V3.T.FIND_WAIT_MS + WORLD_NODE.SILENCE_MS;
  while (W.now() < end) { assert.equal(V3.chain.isKeeper, false, 'V3 takes over nothing while the World is heard without it'); await W.sleep(100); }
  t.diagnostic(`V3 waits: ${JSON.stringify(V3.info().behind)}`);
  assert.equal(V3.counts.takeovers, 0);
  assert.equal(V3.counts.synced, 0);
  assert.equal(V3.chain.head.hash, h3, 'its chain is kept');
  assert.equal(V3.chain.world.getPlayerByPub(V3.me).name, 'V');
  assert.ok(V3._registered(V3.me));
  assert.equal(stV.aside.length, 0, 'nothing was set aside');
  assert.equal(V3.counts.startedOver, 0);
});

simTest('a land that lies `notKept` (and sends a fabricated snapshot) while an honest land holds the blocks: the returner re-runs the honest blocks, chain and land kept', async (W) => {
  // recentMs: the returner must NOT be "recent" (the product's 10 min would protect it from any
  // `notKept` and the test would prove nothing); backWaitMs: the too-far decision comes as early as it
  // can, before the honest pages, and the honest blocks must still win
  const testOnly = { ...TEST, termBlocks: 1000, recentMs: 1500, backWaitMs: 1500 };
  const F = await W.foundAndPin({ testOnly });
  const K = await W.node('K', { testOnly, pin: F.pin, store: F.store, land: F.land, transport: F.transport });
  await W.run(K.start());
  const stR = memoryChainStore();
  const L = await W.node('L', { testOnly, pin: F.pin });
  const H = await W.node('H', { testOnly, pin: F.pin });
  const Rn = await W.node('R', { testOnly, pin: F.pin, store: stR });
  for (const n of [L, H, Rn]) { await W.run(n.start()); await W.until(() => hasLand(n), 40000, `${n.label} holds a land`); }
  await W.oneChain([K, L, H, Rn], { minHeight: 3 });
  const land = Rn.info().land;
  await W.run(Rn.stop());
  const saved = Rn.chain.head.height;
  await W.until(() => K.chain.head.height > saved + 12, 30000, 'the World runs on');
  // the keeper is busy; the liar answers hellos first and says it keeps none of the returner's blocks
  K._serveTokens = () => 0;
  L.random = () => 0;
  const lies = liesNotKept(L);
  const R2 = await W.node('R2', { testOnly, pin: F.pin, store: stR, land: Rn.land, transport: Rn.transport });
  await W.run(R2.start());
  await W.oneChain([K, L, H, R2], { minHeight: K.chain.head.height + 2 });
  assert.ok(lies.notKept >= 1, 'the liar was asked and lied');
  assert.ok(H.counts.pagesOut >= 1, 'the honest land served the blocks');
  assert.ok(lies.snaps === 0 || (R2.refused.unasked || 0) >= 1, 'the liar\'s snapshot to a node that holds a chain was refused unread');
  assert.equal(R2.counts.synced, 0);
  assert.equal(R2.counts.startedOver, 0);
  assert.equal(R2.tooFar, null, 'not found too far behind: a land offered blocks that connect');
  assert.equal(R2.events.setAside.length, 0);
  assert.equal(stR.aside.length, 0);
  assert.deepEqual(R2.info().land, land);
  assert.equal(R2.chain.world.getPlayerByPub(R2.me).name, 'R');
  assert.ok(R2.chain.head.height > saved);
});

simTest('a liar with two lands against a live node that hears no other honest land: the live node never gives up its chain (it takes over and keeps the World)', async (W, t) => {
  // backWaitMs: the too-far decision falls inside the 8 blocks the test watches V keep the World (with
  // the product's 10 s it could come after them, and the test would prove nothing)
  const testOnly = { ...TEST, termBlocks: 1000, backWaitMs: 1500 };
  const F = await W.foundAndPin({ testOnly });
  const K = await W.node('K', { testOnly, pin: F.pin, store: F.store, land: F.land, transport: F.transport });
  await W.run(K.start());
  const stV = memoryChainStore();
  const V = await W.node('V', { testOnly, pin: F.pin, store: stV });
  const L1 = await W.node('L1', { testOnly, pin: F.pin }), L2 = await W.node('L2', { testOnly, pin: F.pin });
  for (const n of [V, L1, L2]) { await W.run(n.start()); await W.until(() => hasLand(n), 40000, `${n.label} holds a land`); }
  await W.oneChain([K, V, L1, L2], { minHeight: 3 });
  const land = V.info().land;
  // one person's two lands lie: signed gap blocks, rosters, `notKept` to every request with a
  // fabricated snapshot after it; the honest keeper dies
  const liars = [L1, L2].map((L) => { const g = turnLiar(W, L, [V]); const n = liesNotKept(L); return { g, n }; });
  const stopBeacon = liarBeacon(W, [L1, L2]);
  await W.run(K.stop({ abrupt: true }));
  await W.until(() => V.chain.isKeeper, 20000, 'V takes over');
  await W.until(() => liars.some((x) => x.n.notKept >= 1), 20000, 'V asked a liar');
  const h0 = V.chain.head.height;
  await W.until(() => V.chain.head.height >= h0 + 8, 30000, 'V keeps the World');
  stopBeacon();
  t.diagnostic(`V: ${JSON.stringify(V.info().behind)} tooFar ${JSON.stringify(V.tooFar && { startedOver: V.tooFar.startedOver, heard: V.tooFar.heard.length })}`);
  assert.equal(V.counts.startedOver, 0, 'it never starts over: it ran the World a moment ago');
  assert.equal(V.events.setAside.length, 0);
  assert.equal(stV.aside.length, 0);
  assert.ok(V.tooFar === null || V.tooFar.startedOver === false);
  assert.equal(V.info().block1, F.pin);
  assert.deepEqual(V.info().land, land);
  assert.equal(V.chain.world.getPlayerByPub(V.me).name, 'V');
  assert.equal(V.counts.synced, 1, 'only its first snapshot');
  assert.ok(V.chain.isKeeper, 'it keeps the World');
});

simTest('the only land heard says it keeps none of the returner\'s blocks (a liar): the returner starts over and reports that one land; its old chain is kept aside (the stated residual)', async (W, t) => {
  // recentMs: the product's 10 min would make the returner "recent" for 10 min of the World running
  // (minutes of simulated blocks, seconds of CPU) before it may start over; backWaitMs is the product's
  const testOnly = { ...TEST, termBlocks: 1000, recentMs: 1500 };
  const F = await W.foundAndPin({ testOnly });
  const K = await W.node('K', { testOnly, pin: F.pin, store: F.store, land: F.land, transport: F.transport });
  await W.run(K.start());
  const stR = memoryChainStore();
  const L = await W.node('L', { testOnly, pin: F.pin });
  const Rn = await W.node('R', { testOnly, pin: F.pin, store: stR });
  for (const n of [L, Rn]) { await W.run(n.start()); await W.until(() => hasLand(n), 40000, `${n.label} holds a land`); }
  await W.oneChain([K, L, Rn], { minHeight: 3 });
  await W.run(Rn.stop());
  const saved = Rn.chain.head.height;
  await W.run(K.stop());
  await W.until(() => L.chain.isKeeper && L.chain.head.height > saved + 4, 30000, 'L keeps the World alone');
  // L holds every block of R's chain, and says it keeps none (its unasked fabricated snapshot is the
  // other liar test's; here L then serves the new node its real snapshot)
  const lies = liesNotKept(L, { snapshot: false });
  const R2 = await W.node('R2', { testOnly, pin: F.pin, store: stR, land: Rn.land, transport: Rn.transport });
  await W.run(R2.start());
  await W.until(() => R2.counts.startedOver === 1, 40000, () => `R2 starts over (${R2.phase} ${JSON.stringify(R2.info().behind)})`);
  // (a land serves one snapshot per asker per minute: R's first one may be that recent)
  await W.until(() => hasLand(R2), WORLD_NODE.SNAP_PER_ASKER_MS + 30000, () => `R2 back (${R2.phase})`);
  t.diagnostic(`reported: ${JSON.stringify(R2.tooFar.heard)}`);
  assert.ok(lies.notKept >= 1);
  assert.equal(R2.tooFar.heard.length, 1, 'the report names the one land heard');
  assert.equal(R2.tooFar.heard[0].land, L.me);
  assert.equal(R2.tooFar.heard[0].answer, 'notKept');
  assert.equal(R2.tooFar.startedOver, true);
  assert.equal(R2.setAside.kind, 'tooFarBehind');
  assert.equal(stR.aside.length, 1, 'the old chain is kept aside');
  assert.equal(stR.aside[0].head.chain.height, saved);
  assert.equal(R2.info().block1, F.pin);
  await W.oneChain([L, R2], { minHeight: L.chain.head.height + 2 });
});

simTest('deepFork is not raised by a stranger: a fabricated snapshot, a `notKept` with a forged block, a deep branch from an unregistered sender', async (W) => {
  const testOnly = { ...TEST, termBlocks: 1000 };
  const F = await W.foundAndPin({ testOnly });
  const A = await W.node('A', { testOnly, pin: F.pin, store: F.store, land: F.land, transport: F.transport });
  await W.run(A.start());
  const B = await W.node('B', { testOnly, pin: F.pin });
  await W.run(B.start());
  await W.until(() => hasLand(B), 40000, 'B holds a land');
  await W.oneChain([A, B], { minHeight: 3 });
  const gid = A.gid, rooms = worldRooms(gid);
  const answered = [];
  const S = await W.stranger('S', {
    onMessage: (m, St) => {
      let msg; try { msg = JSON.parse(m.data); } catch { return; }
      if ((msg.t !== 'syncReq' && msg.t !== 'need') || msg.to !== St.land.pub || m.land !== B.me) return;
      answered.push(msg);
      const room = rooms.sync(m.land);
      const c = B.chain;
      // a forged block that "differs from ours" at a height B holds, and a fabricated snapshot
      const forged = { ...c.blocks[c.blocks.length - 3], hash: 'cd'.repeat(32) };
      St.link.join(room).then(async () => {
        await St.link.send(room, JSON.stringify({ t: 'nack', re: 'blocks', why: 'notKept', kept: forged.h, head: { h: c.head.height + 900, hash: rndHex(), tick: c.head.tick + 9000 }, b1: F.pin, block: forged }));
        await St.link.send(room, JSON.stringify(await liarSnapshot({ me: St.land.pub, gid, land: St.land }, B)));
      }).catch(() => {});
    },
  });
  await W.until(() => S.link.stats().relays.some((r) => r.subscribed), 5000, 'subscribed');
  // a roster that states the pin and a head far above: B asks the stranger
  const roster = { t: 'roster', to: null, head: { h: B.chain.head.height + 900, hash: rndHex(), tick: B.chain.head.tick + 9000 }, b1: F.pin, keeper: S.land.pub, lands: [{ land: S.land.pub, tp: S.transport.pub }] };
  await W.run(S.link.send(rooms.open, JSON.stringify(roster)));
  await W.until(() => answered.length >= 1 && !B.asks.has(S.land.pub), 15000, 'B asked the stranger and handled the answers');
  // a deep branch (deeper than MAX_FORK_BLOCKS, made 2 here) whose first block holds together (the
  // stranger's own hash and signature) handed to the branch rule by the unregistered stranger
  const before = B.events.deepFork.length;
  await W.until(() => B.chain.head.height >= B.chain.base.height + 6, 20000, 'B holds 6 blocks after its base');
  await inQueue(W, B, async () => {
    const c = B.chain;
    const f = c.head.height - 4;
    const ob = B._blockAt(f + 1);
    const body = { v: 1, g: gid, h: f + 1, prev: B._hashAt(f), from: ob.from, to: ob.to, rules: c.versionAt(f + 1), keeper: S.land.pub, cmds: [], state: rndHex() };
    const bt = chain.blockText(body);
    const b = { ...body, hash: await chain.sha256Hex(bt), sig: await S.land.sign(new TextEncoder().encode(bt)) };
    assert.ok(await B._blockHolds(b), 'the block holds together');
    const T0 = B.T;
    B.T = { ...T0, MAX_FORK_BLOCKS: 2 };
    try { await B._decide(f, [b], S.land.pub); } finally { B.T = T0; }
  });
  assert.ok((B.refused.badBranch || 0) >= 1, 'refused');
  assert.equal(B.events.deepFork.length, before);
  assert.equal(B.deepFork, null, 'no deepFork from a stranger');
  assert.equal(B.events.setAside.length, 0);
  assert.equal(B.counts.startedOver, 0);
  assert.equal(B.info().block1, F.pin);
  await W.oneChain([A, B], { minHeight: A.chain.head.height + 2 });
});

simTest('blocks that do not connect are asked for even while a roster made the node ask someone else (rosters do not starve gap blocks)', async (W) => {
  const testOnly = { ...TEST, termBlocks: 1000 };
  const K = await W.node('K', { testOnly });
  await W.run(K.start());
  await W.until(() => hasLand(K), 20000, 'K founds');
  const V = await W.node('V', { testOnly });
  await W.run(V.start());
  await W.until(() => hasLand(V), 30000, 'V holds a land');
  await W.oneChain([K, V], { minHeight: 3 });
  const silent = rndHex();
  const busy0 = V.refused.busy || 0;
  await inQueue(W, V, async () => {
    // a roster's request to a land that never answers is out
    V._askRoster(silent);
    assert.equal(V.asks.get(silent)?.kind, 'roster');
    // a block of the keeper two above V's head (a gap): asked for at once, not dropped as busy
    await waitIn(W, () => K.chain.head.height >= V.chain.head.height + 2, 10000, 'the keeper two blocks ahead');
    const b = K._blockAt(V.chain.head.height + 2);
    await V._onBlock(b, { land: K.me, tp: K.transport.pub, which: 'primary' });
    assert.equal(V.refused.busy || 0, busy0, 'not dropped as busy');
    assert.equal(V.asks.get(K.me)?.kind, 'block', 'the gap is asked for');
    // a second roster's request waits: one at a time, and once per sender per ROSTER_ASK_MS
    V._askRoster(rndHex());
    assert.equal([...V.asks.values()].filter((a) => a.kind === 'roster').length, 1);
  });
  await W.oneChain([K, V], { minHeight: K.chain.head.height + 2 });
});

simTest('pin: a registered land that lies with rosters above every head and signed blocks that connect to nothing holds a returner for BACK_HOLD_MS at most: it takes over its chain and signs', async (W, t) => {
  // the product's hold (the former test/world-node.test.js: holdMs 5000)
  const holdMs = WORLD_NODE.BACK_HOLD_MS;
  const testOnly = { ...TEST, termBlocks: 1000 };
  const F = await W.foundAndPin({ testOnly });
  const K = await W.node('K', { testOnly, pin: F.pin, store: F.store, land: F.land, transport: F.transport });
  await W.run(K.start());
  const stR = memoryChainStore();
  const L = await W.node('L', { testOnly, pin: F.pin });
  const Rn = await W.node('R', { testOnly, pin: F.pin, store: stR });
  for (const n of [L, Rn]) { await W.run(n.start()); await W.until(() => hasLand(n), 40000, `${n.label} holds a land`); }
  await W.oneChain([K, L, Rn], { minHeight: 3 });
  await W.run(Rn.stop());
  const saved = Rn.chain.head;
  await W.run(K.stop());
  await W.until(() => L.chain.isKeeper && L.chain.head.height > saved.height + 4, 30000, 'L keeps the World alone');
  const R2 = await W.node('R2', { testOnly, pin: F.pin, store: stR, land: Rn.land, transport: Rn.transport });
  // L turns liar: it runs nothing more, sends signed blocks that connect to nothing, rosters far above
  // every head, and answers requests with a fabricated snapshot (refused unread)
  turnLiar(W, L, [R2]);
  const stopBeacon = liarBeacon(W, [L]);
  await W.run(R2.start());
  await W.until(() => R2.info().behind, 10000, 'R2 hears the liar');
  const first = R2.back.firstEvidenceAt;
  assert.ok(R2._registered(L.me), 'the liar is a land of R2\'s chain');
  await W.until(() => R2.chain.isKeeper, holdMs + 20000, () => `R2 takes over (${JSON.stringify(R2.info().behind)} ${JSON.stringify(R2.refused)})`);
  const took = W.now() - first;
  t.diagnostic(`takeover ${took} ms after the first evidence (hold ${holdMs} ms); refused ${JSON.stringify(R2.refused)}`);
  assert.ok(took >= holdMs, `held for the hold (${took} ms)`);
  assert.ok(took <= holdMs + 3 * WORLD_NODE.SILENCE_MS, `within the bound: ${took} ms`);
  assert.ok((R2.refused.badBlock || 0) + (R2.refused.busy || 0) + (R2.refused.unasked || 0) >= 1, 'the liar was heard');
  assert.equal(R2._catchingUp(), false);
  await W.run(R2.submit('beat', {}));
  const h0 = R2.chain.head.height;
  await W.until(() => R2.chain.head.height >= h0 + 4, 20000, 'R2 keeps the World');
  assert.equal(hashAt(R2, saved.height), saved.hash, 'on its own chain');
  assert.equal(R2.counts.startedOver, 0);
  assert.equal(R2.counts.synced, 0);
  assert.equal(stR.aside.length, 0);
  stopBeacon();
});

simTest('mixed: a registered land that lies `notKept` plus stranger keys: the returner starts over as when the liar is the only land heard (the stated residual); the strangers neither enable nor delay it', async (W, t) => {
  // recentMs: as in 'the only land heard says ...' (the product's 10 min = minutes of simulated World);
  // backWaitMs and snapPerAskerMs: the product's (the former test/world-node.test.js shortened both only for time)
  const testOnly = { ...TEST, termBlocks: 1000, recentMs: 1500 };
  const F = await W.foundAndPin({ testOnly });
  const K = await W.node('K', { testOnly, pin: F.pin, store: F.store, land: F.land, transport: F.transport });
  await W.run(K.start());
  const stR = memoryChainStore();
  const L = await W.node('L', { testOnly, pin: F.pin });
  const Rn = await W.node('R', { testOnly, pin: F.pin, store: stR });
  for (const n of [L, Rn]) { await W.run(n.start()); await W.until(() => hasLand(n), 40000, `${n.label} holds a land`); }
  await W.oneChain([K, L, Rn], { minHeight: 3 });
  await W.run(Rn.stop());
  const saved = Rn.chain.head.height;
  await W.run(K.stop());
  await W.until(() => L.chain.isKeeper && L.chain.head.height > saved + 4, 30000, 'L keeps the World alone');
  const lies = liesNotKept(L, { snapshot: false });
  const nk = await strangerRosters(W, F.pin, 1, 700, { notKept: true, prefix: 'notKept' });
  const mute = await strangerRosters(W, F.pin, 1, 700, { prefix: 'mute' });
  const R2 = await W.node('R2', { testOnly, pin: F.pin, store: stR, land: Rn.land, transport: Rn.transport });
  let muteAt = null;
  R2.on('tooFarBehind', () => { muteAt = R2.back?.lands.get(mute.keys[0])?.st ?? null; });
  await W.run(R2.start());
  await W.until(() => R2.counts.startedOver === 1, 40000, () => `R2 starts over (${R2.phase} ${JSON.stringify(R2.info().behind)})`);
  await W.until(() => hasLand(R2), WORLD_NODE.SNAP_PER_ASKER_MS + 30000, () => `R2 back (${R2.phase})`);
  t.diagnostic(`reported: ${JSON.stringify(R2.tooFar.heard.map((x) => `${x.land.slice(0, 8)} ${x.answer} registered:${x.registered}`))}; the mute stranger was ${muteAt} at the decision; stranger nacks ${nk.nacks}`);
  assert.ok(lies.notKept >= 1);
  assert.deepEqual(R2.tooFar.heard.filter((x) => x.registered).map((x) => [x.land, x.answer]), [[L.me, 'notKept']], 'the one land of its chain heard');
  assert.ok(R2.tooFar.heard.filter((x) => !x.registered).every((x) => [...nk.keys, ...mute.keys].includes(x.land)));
  assert.equal(R2.tooFar.startedOver, true);
  assert.equal(R2.tooFar.playerMayStartOver, false);
  assert.equal(R2.setAside.kind, 'tooFarBehind');
  assert.equal(stR.aside.length, 1, 'the old chain is kept aside');
  assert.equal(R2.info().block1, F.pin);
  await W.oneChain([L, R2], { minHeight: L.chain.head.height + 2 });
  nk.stop(); mute.stop();
});
