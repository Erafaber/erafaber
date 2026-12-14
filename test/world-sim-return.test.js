// Returning to the World on SIMULATED time (test/lib/sim-clock.js, sim-net.js, sim-world.js; NOTES.md
// "Simulated time for the World node's tests"): tests of the former test/world-node.test.js about returners,
// holds, starting over, strangers' `notKept`, takeovers and frozen tabs, with the same assertions, on
// real WorldNodes, a virtual clock and in-memory RelayCore relays. The node's time constants are the
// product's (WORLD_NODE: the hold, the back wait, the recent window, the freeze) unless a test says
// why it shortens one; the relays' timing is the product's (RELAY_TIMING).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { memoryChainStore, WORLD_NODE } from '../sim/world-node.js';
import { dirChainStore } from '../scripts/world-node.mjs';
import { simTest, SIM_TEST, live, hasLand, hashAt } from './lib/sim-world.js';
import { strangerRosters, rndHex } from './lib/sim-fixtures.js';

const TEST = SIM_TEST;

simTest('two returners beyond the World\'s kept history start together (no wait for any budget): both find themselves too far behind, start over, get their lands back, and nobody keeps a private branch', async (W, t) => {
  // recentMs 1500 kept: the leavers must be away longer than it while the World RUNS (four, then two
  // lands): the product's RECENT_MS (10 min) costs about 6 s of simulated blocks, not of waiting. The
  // old backWaitMs 2000: the product's BACK_WAIT_MS here
  const testOnly = { ...TEST, termBlocks: 1000, recentMs: 1500 };
  const P = await W.foundAndPin({ testOnly });
  const F = await W.node('F', { testOnly, pin: P.pin, store: P.store, land: P.land, transport: P.transport, owner: 'Founder' });
  await W.run(F.start());
  const st1 = memoryChainStore(), st2 = memoryChainStore();
  const R1 = await W.node('R1', { testOnly, pin: P.pin, store: st1 });
  const R2 = await W.node('R2', { testOnly, pin: P.pin, store: st2 });
  const C = await W.node('C', { testOnly, pin: P.pin });
  const D = await W.node('D', { testOnly, pin: P.pin });
  for (const n of [R1, R2, C, D]) { await W.run(n.start()); await W.until(() => hasLand(n), 40000, `${n.label} holds a land`); }
  await W.oneChain([F, R1, R2, C, D], { minHeight: 3 });
  const plots = new Map([R1, R2].map((n) => [n.label, n.info().land.plotId]));
  await W.run(R1.stop()); await W.run(R2.stop());
  const stoppedAt = W.now();
  const away = Math.max(R1.chain.head.height, R2.chain.head.height);
  await W.until(() => F.chain.head.height > away + 8, 30000, 'the World runs on');
  // C and D lose their storage and come back with their keys: their history starts beyond the leavers' heads
  const fresh = async (n) => {
    await W.run(n.stop({ save: false }));
    const m = await W.node(`${n.label}2`, { testOnly, pin: P.pin, land: n.land, transport: n.transport, owner: n.label });
    await W.run(m.start());
    await W.until(() => hasLand(m), 40000, `${n.label}2 back`);
    return m;
  };
  const C2 = await fresh(C), D2 = await fresh(D);
  assert.ok(C2.info().history.from > away && D2.info().history.from > away, 'nobody online keeps the leavers\' blocks once F leaves');
  await W.run(F.stop());
  await W.until(() => [C2, D2].some((n) => n.chain.isKeeper), 20000, 'C2 or D2 keeps');
  await W.oneChain([C2, D2], { minHeight: Math.max(C2.chain.head.height, D2.chain.head.height) + 2 });
  // both away longer than recentMs; they return at the same moment
  assert.ok(W.now() - stoppedAt > testOnly.recentMs);
  const R1b = await W.node('R1b', { testOnly, pin: P.pin, store: st1, land: R1.land, transport: R1.transport, owner: 'R1' });
  const R2b = await W.node('R2b', { testOnly, pin: P.pin, store: st2, land: R2.land, transport: R2.transport, owner: 'R2' });
  const seq = new Map([[R1b, []], [R2b, []]]);
  for (const [n, list] of seq) for (const k of ['role', 'tooFarBehind', 'setAside']) n.on(k, (x) => list.push(k === 'role' ? `role:${x}` : k));
  await W.run(Promise.all([R1b.start(), R2b.start()]));
  await W.until(() => [R1b, R2b].every(hasLand) && [R1b, R2b].every((n) => n.counts.startedOver === 1), 60000, () => `both back (${[R1b, R2b].map((n) => `${n.label}: ${n.phase} started over ${n.counts.startedOver} ${JSON.stringify(n.info().behind)}`).join('; ')})`);
  await W.oneChain([C2, D2, R1b, R2b], { minHeight: Math.max(...[C2, D2].map((n) => n.chain.head.height)) + 2 });
  for (const n of [R1b, R2b]) {
    const list = seq.get(n);
    t.diagnostic(`${n.label}: ${list.join(' ')}; heard ${JSON.stringify(n.tooFar.heard.map((x) => x.answer))}`);
    const before = list.slice(0, list.indexOf('setAside'));
    assert.ok(!before.includes('role:keeper'), `${n.label} kept nothing before it started over (${list.join(' ')})`);
    assert.ok(list.indexOf('tooFarBehind') >= 0 && list.indexOf('tooFarBehind') < list.indexOf('setAside'), `${n.label}: too far behind, then set aside`);
    assert.equal(n.tooFar.startedOver, true);
    assert.ok(n.tooFar.heard.some((x) => x.answer === 'notKept'));
    assert.equal(n.setAside.kind, 'tooFarBehind');
    assert.equal(n.counts.synced, 1, `${n.label} synced as a new node`);
    assert.equal(n.info().land.plotId, plots.get(n.label.slice(0, 2)), `${n.label}: its land is back`);
    assert.equal(n.info().block1, P.pin);
    assert.ok(n.info().role === 'follower' || n.info().role === 'keeper');
  }
  assert.equal(st1.aside.length, 1, 'R1\'s old chain is kept aside');
  assert.equal(st1.aside[0].head.chain.height, R1.chain.head.height);
  assert.equal(st2.aside.length, 1);
  // the World never moved off its chain
  for (const n of [C2, D2]) { assert.equal(n.lastBranch, null, `${n.label} kept its chain`); assert.equal(n.events.setAside.length, 0); }
});

simTest('a node that ran the World a moment ago is never found too far behind: it keeps its chain and reports', async (W, t) => {
  // historyBlocks 5: the World's lands keep a short history (it shapes the chain); recentMs was the
  // product's RECENT_MS already; the old backWaitMs 1500 is the product's BACK_WAIT_MS here
  const testOnly = { ...TEST, termBlocks: 1000, historyBlocks: 5 };
  const P = await W.foundAndPin({ testOnly });
  const K = await W.node('K', { testOnly, pin: P.pin, store: P.store, land: P.land, transport: P.transport, owner: 'Founder' });
  await W.run(K.start());
  const stR = memoryChainStore();
  const H = await W.node('H', { testOnly, pin: P.pin });
  const Rn = await W.node('R', { testOnly, pin: P.pin, store: stR });
  for (const n of [H, Rn]) { await W.run(n.start()); await W.until(() => hasLand(n), 40000, `${n.label} holds a land`); }
  await W.oneChain([K, H, Rn], { minHeight: 3 });
  await W.run(Rn.stop());
  const saved = Rn.chain.head;
  await W.until(() => [K, H].every((n) => n.info().history.from > saved.height + 1), 40000, 'beyond the kept history');
  const R2 = await W.node('R2', { testOnly, pin: P.pin, store: stR, land: Rn.land, transport: Rn.transport, owner: 'R' });
  await W.run(R2.start());
  await W.until(() => R2.tooFar, 30000, () => `R2 weighs the answers (${JSON.stringify(R2.info().behind)})`);
  t.diagnostic(JSON.stringify(R2.tooFar.why));
  assert.equal(R2.tooFar.startedOver, false);
  assert.equal(R2.tooFar.recent, true);
  assert.equal(R2.events.tooFarBehind?.length ?? 1, 1);
  const end = W.now() + 4000;
  while (W.now() < end) {
    assert.equal(R2.chain.isKeeper, false, 'no takeover while the World is heard');
    await W.sleep(100);
  }
  assert.equal(R2.counts.startedOver, 0);
  assert.equal(R2.events.setAside.length, 0);
  assert.equal(stR.aside.length, 0);
  assert.equal(R2.chain.head.hash, saved.hash, 'its chain is kept');
  assert.ok(R2._registered(R2.me));
  // the page's button: start over by hand (the land key kept)
  const r = await W.run(R2.startOver());
  assert.equal(r.ok, true, r.why);
  await W.until(() => hasLand(R2), WORLD_NODE.SNAP_PER_ASKER_MS + 30000, 'R2 back after starting over by hand');
  assert.equal(R2.setAside.kind, 'startOver');
  assert.equal(stR.aside.length, 1);
  await W.oneChain([K, H, R2], { minHeight: K.chain.head.height + 2 });
});

simTest('a crash-restart keeps the start wait: blocks re-run from the store above the saved head move no takeover clock', async (W, t) => {
  // the old test's findWaitMs 6000 (longer than SILENCE_MS): the product's FIND_WAIT_MS (8 s) is longer too
  const st = memoryChainStore();
  const A = await W.node('A', { store: st });
  await W.run(A.start());
  await W.until(() => hasLand(A) && A.chain.head.height >= 4, 20000, 'A founds');
  // a save holds blocks above its head (the keeper's head is the world at its last snapshot)
  await W.until(() => st.loaded.head && st.loaded.blocks.some((b) => b.h > st.loaded.head.chain.height + 1), 20000, 'blocks saved above the saved head');
  await W.run(A.stop({ abrupt: true }));
  const above = st.loaded.blocks.filter((b) => b.h > st.loaded.head.chain.height).length;
  const findWaitMs = WORLD_NODE.FIND_WAIT_MS;
  assert.ok(findWaitMs > WORLD_NODE.SILENCE_MS, 'a takeover clock moved by the re-run would fire before the start wait ends');
  const A2 = await W.node('A2', { store: st, land: A.land, transport: A.transport, owner: 'A' });
  let firstOwn = null;
  A2.on('block', (b) => { if (b.keeper === A2.me && firstOwn === null && A2.chain.isKeeper) firstOwn = W.now(); });
  await W.run(A2.start());
  assert.ok(A2.chain.head.height > st.loaded.head.chain.height || above === 0, 'the blocks above the saved head were re-run');
  await W.until(() => firstOwn !== null, 30000, 'A2 keeps the World');
  const waited = firstOwn - A2.startedAt;
  t.diagnostic(`${above} blocks re-run from the store; first own block ${waited} ms after the start`);
  assert.ok(above >= 1);
  assert.ok(waited >= findWaitMs - 100, `the start wait was kept (${waited} ms)`);
});

simTest('a failing set-aside abandons the move: the chain is kept; a working one lets the player start over by hand', async (W) => {
  const testOnly = { ...TEST, termBlocks: 1000 };
  const K = await W.node('K', { testOnly });
  await W.run(K.start());
  await W.until(() => hasLand(K), 20000, 'K founds');
  const st = memoryChainStore();
  const V = await W.node('V', { testOnly, store: st });
  await W.run(V.start());
  await W.until(() => hasLand(V), 30000, 'V holds a land');
  await W.oneChain([K, V], { minHeight: 3 });
  const land = V.info().land;
  const setAside = st.setAside;
  st.setAside = async () => { throw new Error('disk full'); };
  const r = await W.run(V.startOver());
  assert.equal(r.ok, false);
  assert.match(r.why, /could not be set aside/);
  assert.equal(V.phase, 'live');
  assert.ok(V.chain, 'the chain is kept');
  assert.equal(V.setAside, null);
  assert.equal(V.counts.startedOver, 0);
  await W.oneChain([K, V], { minHeight: V.chain.head.height + 2 });
  // the store works again: the page's button starts over (the land key kept)
  st.setAside = setAside;
  const r2 = await W.run(V.startOver());
  assert.equal(r2.ok, true);
  assert.equal(V.setAside.kind, 'startOver');
  assert.equal(st.aside.length, 1);
  // (a land serves one snapshot per asker per minute: V's first one may be that recent)
  await W.until(() => hasLand(V), WORLD_NODE.SNAP_PER_ASKER_MS + 30000, 'V back as a new node');
  assert.deepEqual(V.info().land, land);
  assert.equal(V.counts.synced, 2);
  await W.oneChain([K, V], { minHeight: K.chain.head.height + 2 });
});

// No node, no relay, no time: the stores alone (it needs no clock).
test('chains kept aside are bounded: the newest ASIDE_MAX', async () => {
  const st = memoryChainStore();
  for (let i = 0; i < WORLD_NODE.ASIDE_MAX + 2; i++) {
    await st.commit({ head: { text: '{}', chain: { height: i } } });
    await st.setAside({ i });
  }
  assert.equal(st.aside.length, WORLD_NODE.ASIDE_MAX);
  assert.deepEqual(st.aside.map((a) => a.why.i), [2, 3, 4]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-wn-aside-'));
  try {
    const ds = dirChainStore(dir);
    for (let i = 0; i < WORLD_NODE.ASIDE_MAX + 2; i++) {
      await ds.commit({ head: { text: '{}', chain: { height: i } } });
      await ds.setAside({ i });
    }
    const asides = fs.readdirSync(dir).filter((f) => f.startsWith('aside-')).sort();
    assert.equal(asides.length, WORLD_NODE.ASIDE_MAX);
    assert.deepEqual(asides.map((f) => JSON.parse(fs.readFileSync(path.join(dir, f, 'why.json'), 'utf8')).i), [2, 3, 4]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

simTest('a returner whose World\'s lands all joined after it left (none on its chain) is told too far behind only by keys its chain does not know: it reports and lets the player choose, takes over when the hold ends, never starts over by itself; the player\'s start over brings it onto the World\'s chain with its land', async (W, t) => {
  // the hold ends before "too far behind" can be weighed: the returner keeps first (holdMs < backWaitMs,
  // the opposite of the product's order, which is what the test is about: kept). recentMs 1000 kept: R
  // must be away longer than it while the World RUNS (the product's 10 min cost about 5 s of simulated blocks)
  const testOnly = { ...TEST, termBlocks: 1000, holdMs: 1000, backWaitMs: 8000, recentMs: 1000 };
  const P = await W.foundAndPin({ testOnly });
  const K = await W.node('K', { testOnly, pin: P.pin, store: P.store, land: P.land, transport: P.transport, owner: 'Founder' });
  await W.run(K.start());
  const stR = memoryChainStore();
  const Rn = await W.node('R', { testOnly, pin: P.pin, store: stR });
  await W.run(Rn.start());
  await W.until(() => hasLand(Rn), 40000, 'R holds a land');
  await W.oneChain([K, Rn], { minHeight: 3 });
  const plot = Rn.info().land.plotId;
  await W.run(Rn.stop());
  const stoppedAt = W.now();
  const saved = Rn.chain.head;
  // the newcomers must hold none of R's blocks: the keeper serves the snapshot of its last save (every
  // SAVE_EVERY_MS), so they come once that is above R's head (the old test left it to timing; with
  // SIM_SEED=2 the keeper's snapshot was 2 blocks below R's head and the assertion below failed)
  await W.until(() => K.headSnap && K.headSnap.chain.height > saved.height, 20000, 'the keeper\'s snapshot is above R\'s head');
  const N1 = await W.node('N1', { testOnly, pin: P.pin }), N2 = await W.node('N2', { testOnly, pin: P.pin });
  for (const n of [N1, N2]) { await W.run(n.start()); await W.until(() => hasLand(n), 40000, `${n.label} holds a land`); }
  await W.oneChain([K, N1, N2], { minHeight: K.chain.head.height + 1 });
  await W.run(K.stop());
  await W.until(() => [N1, N2].some((n) => n.chain.isKeeper), 20000, 'N1 or N2 keeps');
  await W.oneChain([N1, N2], { minHeight: Math.max(N1.chain.head.height, N2.chain.head.height) + 2 });
  assert.ok([N1, N2].every((n) => n.info().history.from > saved.height), 'nobody online keeps R\'s blocks');
  assert.ok(W.now() - stoppedAt > testOnly.recentMs);
  const R2 = await W.node('R2', { testOnly, pin: P.pin, store: stR, land: Rn.land, transport: Rn.transport, owner: 'R' });
  const order = [];
  for (const k of ['tooFarBehind', 'setAside', 'role']) R2.on(k, (x) => order.push(k === 'role' ? `role:${x}` : k));
  // the World's own branches before R2 comes (N1 and N2 may race once K left): R2 must add none
  const branchesBefore = [N1, N2].map((n) => n.lastBranch);
  await W.run(R2.start());
  assert.ok(!R2._registered(N1.me) && !R2._registered(N2.me), 'the World\'s lands are unknown to R2\'s chain');
  await W.until(() => R2.tooFar && R2.chain && R2.chain.isKeeper, 40000, () => `R2 reports and keeps (${order.join(' ')}; ${R2.phase} ${JSON.stringify(R2.info().behind)})`);
  // it reports and leaves the choice to the player; it keeps its own chain, nothing set aside
  const rep = R2.info().tooFarBehind;
  t.diagnostic(`${order.join(' ')}; heard ${JSON.stringify(rep.heard.map((x) => `${x.answer} registered:${x.registered}`))}`);
  assert.equal(rep.startedOver, false);
  assert.equal(rep.playerMayStartOver, true);
  assert.equal(rep.recent, false, 'its lone blocks did not make it recent');
  assert.ok(rep.heard.length >= 1 && rep.heard.every((x) => x.answer === 'notKept' && x.registered === false));
  assert.ok(order.indexOf('role:keeper') >= 0, `it took over its old chain (${order.join(' ')})`);
  const h0 = R2.chain.head.height;
  await W.until(() => R2.chain.head.height >= h0 + 4, 20000, 'R2 keeps its chain');
  assert.ok(R2.chain.isKeeper);
  assert.equal(R2.counts.startedOver, 0, 'it never starts over by itself');
  assert.equal(R2.events.setAside.length, 0);
  assert.equal(stR.aside.length, 0);
  assert.equal(R2.events.tooFarBehind.length, 1, 'one report');
  assert.equal(hashAt(R2, saved.height), saved.hash, 'on its own chain');
  // the player presses "start over": the chain is set aside, the node syncs as a new one and is in the World
  const r = await W.run(R2.startOver());
  assert.equal(r.ok, true, r.why);
  assert.equal(R2.setAside.kind, 'startOver');
  assert.equal(R2.info().tooFarBehind.playerMayStartOver, false, 'the button is done');
  assert.equal(R2.info().tooFarBehind.startedBy, 'player');
  await W.until(() => hasLand(R2), WORLD_NODE.SNAP_PER_ASKER_MS + 40000, () => `R2 is back after the player's start over (${R2.phase})`);
  await W.oneChain([N1, N2, R2], { minHeight: Math.max(N1.chain.head.height, N2.chain.head.height) + 2 });
  assert.equal(R2.counts.startedOver, 1);
  assert.equal(stR.aside.length, 1, 'the old chain (and its lone blocks) kept aside');
  assert.equal(R2.counts.synced, 1);
  assert.equal(R2.info().land.plotId, plot, 'its land is back');
  assert.equal(R2.info().block1, P.pin);
  [N1, N2].forEach((n, i) => {
    const br = n.lastBranch;
    if (br !== branchesBefore[i]) {
      // a branch among the World's own lands after R2 came is theirs; R2's lone branch forks at or below its saved head
      assert.notEqual(br.winner, R2.me, `${n.label}: the World never moved onto R2's lone branch`);
      assert.ok(br.forkHeight > saved.height, `${n.label}: no branch from R2's old chain (${JSON.stringify(br)})`);
    }
    assert.equal(n.events.setAside.length, 0);
  });
});

simTest('pin: the sole holder of a sleeping World (not recent) hears one stranger key that sends rosters and answers `notKept`: it never starts over, sets nothing aside, reports for the player, takes over within the hold, signs, and a newcomer syncs and gets a land', async (W, t) => {
  // the product's hold, back wait and recent window (the old test: 5 s, 2 s, 1 s; the same order)
  const holdMs = WORLD_NODE.BACK_HOLD_MS;
  const P = await W.foundAndPin();
  const stoppedAt = W.now();
  const spam = await strangerRosters(W, P.pin, 1, 1000, { notKept: true });
  await W.until(() => spam.sent >= 1 && W.now() - stoppedAt > WORLD_NODE.RECENT_MS, WORLD_NODE.RECENT_MS + 5000, 'the stranger sends; the holder is no longer recent');
  const A = await W.node('A', { pin: P.pin, store: P.store, land: P.land, transport: P.transport, owner: 'Founder' });
  await W.run(A.start());
  await W.until(() => A.info().behind, 10000, 'A hears the stranger');
  const first = A.back.firstEvidenceAt;
  await W.until(() => A.tooFar, 20000, () => `A weighs the answers (${JSON.stringify(A.info().behind)})`);
  const rep = A.info().tooFarBehind;
  t.diagnostic(JSON.stringify({ ...rep, heard: rep.heard.map((x) => ({ ...x, land: x.land.slice(0, 8) })) }));
  assert.ok(spam.nacks >= 1, 'the stranger answered notKept');
  assert.equal(rep.startedOver, false);
  assert.equal(rep.playerMayStartOver, true);
  assert.equal(rep.recent, false);
  assert.deepEqual(rep.heard.map((x) => [x.land, x.answer, x.registered]), [[spam.keys[0], 'notKept', false]]);
  await W.until(() => A.chain.isKeeper, holdMs + 20000, () => `A takes over (${JSON.stringify(A.info().behind)})`);
  const took = W.now() - first;
  assert.ok(took <= holdMs + 3 * WORLD_NODE.SILENCE_MS, `within the hold bound: ${took} ms`);
  assert.equal(A._catchingUp(), false);
  await W.run(A.submit('beat', {}));
  const N = await W.node('N', { pin: P.pin });
  await W.run(N.start());
  await W.until(() => hasLand(N), 60000, () => `the newcomer syncs and claims (${N.phase} ${JSON.stringify(N.refused)})`);
  await W.oneChain([A, N], { minHeight: A.chain.head.height + 2 });
  assert.equal(N.info().block1, P.pin);
  assert.equal(hashAt(A, P.head.h), P.head.hash, 'the World continues from the holder\'s chain');
  assert.equal(A.counts.startedOver, 0);
  assert.equal(A.counts.synced, 0);
  assert.equal(A.events.setAside.length, 0);
  assert.equal(P.store.aside.length, 0, 'nothing set aside');
  assert.equal(A.events.tooFarBehind.length, 1, 'one report, however long the stranger goes on');
  await W.until(() => A.returner === false && A.tooFar === null, 20000, 'back in the World (another land acts in it): the report is over');
  spam.stop();
});

simTest('pin: a holder that took over alone (its lone blocks do not make it recent) hears new stranger keys with rosters and `notKept`: it stays keeper, sets nothing aside, reports at most once', async (W, t) => {
  // the product's hold, back wait and recent window (the old test: 3 s, 1.5 s, 1 s; the same order)
  const holdMs = WORLD_NODE.BACK_HOLD_MS;
  const P = await W.foundAndPin();
  const stoppedAt = W.now();
  const s1 = await strangerRosters(W, P.pin, 1, 1000, { prefix: 'first' });
  await W.until(() => s1.sent >= 1 && W.now() - stoppedAt > WORLD_NODE.RECENT_MS, WORLD_NODE.RECENT_MS + 5000, 'the first stranger sends; the holder is no longer recent');
  const A = await W.node('A', { pin: P.pin, store: P.store, land: P.land, transport: P.transport, owner: 'Founder' });
  await W.run(A.start());
  await W.until(() => A.chain.isKeeper, holdMs + 20000, () => `A takes over (${JSON.stringify(A.info().behind)})`);
  await W.run(A.submit('beat', {}));
  assert.equal(A.returner, true, 'still a returner: nobody else acts in the World');
  s1.stop();
  const s2 = await strangerRosters(W, P.pin, 2, 500, { notKept: true, prefix: 'second' });
  await W.until(() => s2.nacks >= 2, 20000, () => `A asks the new strangers (${JSON.stringify(A.info().behind)} asked ${s2.asked})`);
  await W.until(() => A.tooFar, 20000, () => `A weighs the answers (${JSON.stringify(A.info().behind)})`);
  const h0 = A.chain.head.height;
  await W.until(() => A.chain.head.height >= h0 + 6, 30000, 'A keeps signing under the strangers');
  t.diagnostic(`reports ${A.events.tooFarBehind.length}; heard ${JSON.stringify(A.tooFar.heard.map((x) => `${x.answer} registered:${x.registered}`))}; stranger nacks ${s2.nacks}`);
  assert.ok(A.chain.isKeeper, 'still the keeper');
  assert.equal(A.phase, 'live');
  assert.equal(A._catchingUp(), false, 'not silenced');
  await W.run(A.submit('beat', {}));
  assert.equal(A.counts.startedOver, 0);
  assert.equal(A.events.setAside.length, 0);
  assert.equal(P.store.aside.length, 0);
  assert.equal(A.tooFar.startedOver, false);
  assert.equal(A.tooFar.playerMayStartOver, true);
  assert.ok(A.tooFar.heard.every((x) => x.registered === false));
  assert.equal(A.events.tooFarBehind.length, 1, 'one report per return');
  // the player may still start over by hand from there (keeper of a lone chain)
  const r = await W.run(A.startOver());
  assert.equal(r.ok, true, r.why);
  assert.equal(A.setAside.kind, 'startOver');
  assert.equal(P.store.aside.length, 1);
  assert.equal(A.info().tooFarBehind.playerMayStartOver, false);
  s2.stop();
});

simTest('the "too far behind" decision: only `notKept` from lands of the node\'s own chain starts it over; keys its chain does not know are reported for the player, never enable the move nor are waited for', async (W) => {
  const testOnly = { ...TEST, termBlocks: 1000 };
  const K = await W.node('K', { testOnly });
  await W.run(K.start());
  await W.until(() => hasLand(K), 20000, 'K founds');
  const V = await W.node('V', { testOnly });
  await W.run(V.start());
  await W.until(() => hasLand(V), 30000, 'V holds a land');
  await W.oneChain([K, V], { minHeight: 3 });
  // the decision alone, on K's chain: V is a land of it; u1, u2 are keys it does not know
  K.timers.clearInterval(K.pulse);
  const u1 = rndHex(), u2 = rndHex();
  assert.ok(K._registered(V.me) && !K._registered(u1));
  let starts = 0;
  K._startOver = async () => { starts++; return { ok: true }; };
  K._recent = () => false;
  const decide = (lands) => {
    K.tooFar = null;
    starts = 0;
    K.back = null; K._backStart('test');
    const B = K.back, t = K.now();
    // heard long enough ago to decide, recently enough that busy answers are still waited for
    B.firstEvidenceAt = t - K.T.BACK_WAIT_MS - 1; B.evidenceAt = t;
    for (const [land, st] of lands) B.lands.set(land, { land, registered: K._registered(land), heard: true, st, at: 0, retryAt: 0, tries: 1, kept: st === 'notKept' ? 999 : null, head: { h: 999 } });
    K._backDecide(t);
    const rep = K.tooFar;
    K.back = null;
    return rep;
  };
  const flush = () => W.sleep(50);
  // only unknown keys say notKept: a report for the player, no start over
  let rep = decide([[u1, 'notKept'], [u2, 'notKept']]);
  await flush();
  assert.equal(starts, 0);
  assert.equal(rep.playerMayStartOver, true);
  assert.equal(rep.startedOver, false);
  assert.deepEqual(rep.heard.map((x) => x.registered), [false, false]);
  // a land of the chain says notKept, unknown keys still asked / busy / silent: it is not waited for
  for (const st of ['new', 'asked', 'paging', 'busy', 'silent']) {
    rep = decide([[V.me, 'notKept'], [u1, st]]);
    await flush();
    assert.equal(starts, 1, `an unknown key ${st} does not hold the move`);
    assert.equal(rep.playerMayStartOver, false);
    assert.equal(rep.startedOver, true);
  }
  // unknown keys say notKept, a land of the chain is still asked: nothing yet; then it says noMore: nothing
  for (const st of ['asked', 'noMore']) {
    rep = decide([[u1, 'notKept'], [V.me, st]]);
    await flush();
    assert.equal(starts, 0);
    assert.equal(rep, null, `a land of the chain ${st}: no report`);
  }
  // a land of the chain says notKept but another land of it is still asked, or busy: waited for
  for (const st of ['asked', 'busy']) {
    rep = decide([[V.me, 'notKept'], [K.me, st]]);
    await flush();
    assert.equal(starts, 0);
    assert.equal(rep, null, `a land of the chain ${st}: waited for`);
  }
  // checked blocks that connect (offered) win, from any land
  for (const who of [V.me, u1]) {
    rep = decide([[V.me, 'notKept'], [who === V.me ? u2 : u1, 'offered']]);
    await flush();
    assert.equal(starts, 0);
    assert.equal(rep, null);
  }
});

simTest('a returner within the kept history whose World answers only `busy` takes over when the hold ends; once a land serves, the lone keeper\'s rule moves it back onto the World\'s chain', async (W, t) => {
  // the product's hold (the old test: 1 s, and R2 kept within 20 s of its start: the hold + 19 s)
  const holdMs = WORLD_NODE.BACK_HOLD_MS;
  const testOnly = { ...TEST, termBlocks: 1000 };
  const P = await W.foundAndPin({ testOnly });
  const K = await W.node('K', { testOnly, pin: P.pin, store: P.store, land: P.land, transport: P.transport, owner: 'Founder' });
  await W.run(K.start());
  const stR = memoryChainStore();
  const H = await W.node('H', { testOnly, pin: P.pin });
  const Rn = await W.node('R', { testOnly, pin: P.pin, store: stR });
  for (const n of [H, Rn]) { await W.run(n.start()); await W.until(() => hasLand(n), 40000, `${n.label} holds a land`); }
  await W.oneChain([K, H, Rn], { minHeight: 3 });
  await W.run(Rn.stop());
  const saved = Rn.chain.head.height;
  await W.until(() => K.chain.head.height > saved + 8, 30000, 'the World runs on');
  // every land's serving budget is spent: `busy` (signed, but it shows nothing the returner can check)
  for (const n of [K, H]) n._serveTokens = () => 0;
  const R2 = await W.node('R2', { testOnly, pin: P.pin, store: stR, land: Rn.land, transport: Rn.transport, owner: 'R' });
  await W.run(R2.start());
  await W.until(() => R2.chain.isKeeper, holdMs + 19000, () => `R2 takes over when the hold ends (${JSON.stringify(R2.info().behind)})`);
  assert.ok(R2.chain.head.height > saved || R2.chain.isKeeper);
  for (const n of [K, H]) delete n._serveTokens;
  await W.until(() => !R2.chain.isKeeper && R2.counts.reorgs >= 1, 40000, () => `R2 moves back onto the World's chain (${JSON.stringify(R2.info().behind)} ${JSON.stringify(R2.refused)})`);
  await W.oneChain([K, H, R2], { minHeight: K.chain.head.height + 2 });
  t.diagnostic(`R2: ${JSON.stringify(R2.lastBranch)}`);
  assert.equal(R2.lastBranch.winner === K.me || R2.lastBranch.winner === H.me, true);
  assert.equal(R2.counts.synced, 0, 'from its own chain: no snapshot');
  assert.equal(R2.counts.startedOver, 0);
  assert.equal(R2.chain.world.getPlayerByPub(R2.me).name, 'R');
  for (const n of [K, H]) assert.equal(n.lastBranch, null, `${n.label} kept its chain`);
});

simTest('a frozen tab (its timers silent for FROZEN_MS: a sleeping laptop) comes back as a returning node: the frozen keeper steps down, takes over nothing of its old chain while the World runs, re-runs the new keeper\'s blocks; no branch, one chain', async (W, t) => {
  // the product's FROZEN_MS (the old test: 4.5 s); the node's pulse is silent that long in virtual time
  const frozenMs = WORLD_NODE.FROZEN_MS;
  const testOnly = { ...TEST, termBlocks: 1000 };
  const A = await W.node('A', { testOnly });
  await W.run(A.start());
  await W.until(() => hasLand(A) && A.chain.isKeeper && A.chain.head.height >= 3, 20000, 'A founds and keeps');
  const B = await W.node('B', { testOnly });
  await W.run(B.start());
  await W.until(() => hasLand(B), 40000, 'B joins with a land');
  await W.oneChain([A, B], { minHeight: A.chain.head.height });
  assert.equal(A.chain.isKeeper, true);
  // freeze A: no pulse (no tick, no block, no heartbeat) and the messages it receives held, as in a frozen tab
  const held = [];
  const onMsg = A._onLinkMessage;
  A._onLinkMessage = (which, m) => { held.push([which, m]); };
  A.timers.clearInterval(A.pulse);
  const frozeAt = W.now();
  const headAtFreeze = A.chain.head.height;
  // (bounds: SILENCE_MS plus a few blocks)
  await W.until(() => B.chain.isKeeper && B.chain.head.height >= headAtFreeze + 3, 20000, 'B takes over the silent keeper');
  await W.until(() => W.now() - frozeAt >= frozenMs + 500, frozenMs + 5000, 'the freeze lasts');
  const takeoversBefore = A.counts.takeovers;
  // the tab wakes: its first pulse sees the gap, then the messages it missed arrive
  A._pulse();
  t.diagnostic(`frozen ${W.now() - frozeAt} ms; A at ${A.chain.head.height}, B at ${B.chain.head.height}`);
  assert.equal(A.returner, true, 'back as a returning node');
  assert.equal(A.chain.isKeeper, false, 'the frozen keeper stepped down');
  A._onLinkMessage = onMsg;
  for (const [which, m] of held.splice(0)) A._onLinkMessage(which, m);
  A.pulse = A.timers.setInterval(() => A._pulse(), A.T.PULSE_MS);
  await W.oneChain([A, B], { minHeight: B.chain.head.height + 3, what: 'A re-runs B\'s blocks' });
  await W.until(() => A.returner === false, 20000, 'A is back in the World (it ran a live block of B)');
  assert.equal(A.counts.takeovers, takeoversBefore, 'A took over nothing of its old chain');
  assert.equal(A.chain.isKeeper, false);
  assert.equal(B.chain.isKeeper, true);
  assert.equal(A.lastBranch, null, 'no branch: A made no block of its own after it woke');
  assert.equal(B.lastBranch, null);
  assert.ok(A.info().land, 'A keeps its land');
  await W.run(A.submit('beat', {}));
});

void live;
