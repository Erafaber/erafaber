// The World's node (sim/world-node.js) on SIMULATED time: real nodes, a virtual clock and an
// in-memory network of RelayCore relays (test/lib/sim-clock.js, sim-net.js, sim-world.js; NOTES.md
// "Simulated time for the World node's tests"). Tests of the former test/world-node.test.js with the same names and
// assertions (the other ports: world-sim-core, world-sim-liars, world-sim-return), and the harness's own
// tests (determinism, the fast WebCrypto path, the link copy, the virtual globals). No test waits
// wall-clock time: silences, holds and budgets cost nothing, so the node's time constants (WORLD_NODE)
// and the relays' timing (RELAY_TIMING) are the product's unless a test says why it shortens one; only
// the World's rules keep their test speed-ups (SIM_TEST: a term of 5 blocks, a land every second).
// Every key and random choice comes from the test's seed: a test is the same history on every run.
// The tests of a file run one after the other (one virtual clock per process: it replaces globals).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryChainStore, worldRooms, WORLD_NODE, TEST_PHASE_FACTS } from '../sim/world-node.js';
import { simWorld, simTest, SIM_TEST as TEST, FAST_RELAY_TIMING, live, hasLand, hashAt, keeperOf, seededLandKey } from './lib/sim-world.js';
import { SimClock } from './lib/sim-clock.js';
import { sendDrift } from './lib/sim-net.js';
import { strangerRosters, rndHex } from './lib/sim-fixtures.js';
import { roomFromName } from '../client/relay-crypto.js';

const ONE = { own: ['wss://own.sim'], reserve: [] };
const FAST = FAST_RELAY_TIMING;

simTest('no pin: start: nobody there writes block 1; three nodes that start together end on one chain, each with a land', async (W) => {
  const ns = [];
  for (const x of ['A', 'B', 'C']) ns.push(await W.node(x));
  for (const n of ns) n.on('block', (b) => { if (b.h === 1 && b.keeper === n.me && !n.firstFounded) n.firstFounded = b.hash; });
  await W.run(Promise.all(ns.map((n) => n.start())));
  await W.until(() => ns.every(hasLand), 60000, () => `three lands (${ns.map((n) => `${n.label}:${n.phase}/${n.first?.hash.slice(0, 6)} ${JSON.stringify(n.refused)}`).join(' ')})`);
  await W.oneChain(ns, { minHeight: 3 });
  await W.until(() => ns.every(hasLand) && new Set(ns.map((n) => n.first?.hash)).size === 1 && ns.every((n) => n.info().lands.taken === 3), 60000,
    () => `three lands in one World (${ns.map((n) => `${n.label}:${n.first?.hash.slice(0, 6)}/${n.info().lands.taken}`).join(' ')})`);
  await W.oneChain(ns, { minHeight: Math.max(...ns.map((n) => n.chain.head.height)) });
  const founders = ns.filter((n) => n.counts.founded > 0);
  assert.ok(founders.length >= 1);
  const final = ns[0].first.hash;
  const losers = founders.filter((n) => n.firstFounded !== final);
  assert.equal(losers.length, founders.length - 1, `one World won (founded ${founders.map((n) => n.label)})`);
  for (const n of losers) assert.ok(n.events.branch.some((b) => b.forkHeight === 0), `${n.label}: its World lost, and it was told`);
  for (const b of ns.flatMap((n) => n.events.branch.filter((x) => x.forkHeight === 0))) assert.ok(b.lostBlocks >= 1 && b.lostTicks >= 1);
  assert.equal(new Set(ns.map((n) => n.info().land.plotId)).size, 3, 'three different plots');
  assert.ok(ns.every((n) => n.info().lands.taken === 3));
  await W.sameWorld(...ns.filter((n) => !n.chain.isKeeper).slice(0, 2));
});

simTest('a killed keeper is replaced within the bound: 3 s of silence, plus a second per rank', async (W, t) => {
  const testOnly = { ...TEST, termBlocks: 1000 };
  const A = await W.node('A', { testOnly });
  await W.run(A.start());
  await W.until(() => hasLand(A), 20000, 'A founds');
  const B = await W.node('B', { testOnly }), C = await W.node('C', { testOnly });
  await W.run(Promise.all([B.start(), C.start()]));
  await W.until(() => [A, B, C].every(hasLand), 40000, 'three lands');
  const K = keeperOf([A, B, C]);
  const rest = [A, B, C].filter((n) => n !== K);
  await W.oneChain([A, B, C], { minHeight: 3 });
  let lastSeen = 0;
  const offs = rest.map((n) => { const f = (b) => { if (b.keeper === K.me) lastSeen = W.now(); }; n.on('block', f); return () => n.off('block', f); });
  await W.until(() => lastSeen > 0, 5000, 'a block of the keeper');
  const before = rest[0].policy.state(rest[0].chain.seqs);
  await W.run(K.stop({ abrupt: true }));
  const killedAt = W.now();
  const first = await W.until(() => {
    for (const n of rest) for (const b of n.chain.blocks.slice(-5)) if (b.keeper !== K.me) return { b, at: W.now(), by: b.keeper };
    return null;
  }, 20000, 'a new keeper');
  offs.forEach((f) => f());
  const silent = first.at - lastSeen;
  const rank = rest.find((n) => n.me === first.by)._rank(before, K.me);
  assert.ok(rank >= 0 && rank < 3);
  assert.ok(silent >= WORLD_NODE.SILENCE_MS - 300, `taken over after ${silent} ms of silence, not before 3 s`);
  assert.ok(silent <= WORLD_NODE.SILENCE_MS + rank * WORLD_NODE.RANK_STEP_MS + 2500, `taken over ${silent} ms after the keeper's last block (rank ${rank})`);
  assert.ok(first.at - killedAt < 10000);
  t.diagnostic(`takeover: ${silent} ms after the silent keeper's last block, rank ${rank}`);
  await W.oneChain(rest, { minHeight: first.b.h + 2 });
});

simTest('a newcomer downloads a snapshot from any land, follows, and claims while others play; spectators are told why and when', async (W) => {
  const A = await W.node('A');
  await W.run(A.start());
  await W.until(() => hasLand(A), 20000, 'A founds');
  const B = await W.node('B');
  await W.run(B.start());
  await W.until(() => hasLand(B), 30000, 'B claims');
  let go = true;
  const pumps = [A, B].map(async (n) => { while (go) { if (live(n)) await n.submit('touch', {}).catch(() => {}); await W.clock.sleep(150); } });
  const N = await W.node('N');
  await W.run(N.start());
  await W.until(() => N.phase === 'live', 30000, 'the newcomer synced');
  assert.equal(N.counts.synced, 1);
  assert.ok(N.chain.base.height >= 1, 'it started from a snapshot, not from block 1');
  await W.until(() => hasLand(N), 30000, 'the newcomer claims a land');
  go = false;
  await W.run(Promise.all(pumps));
  await W.oneChain([A, B, N], { minHeight: N.chain.base.height + 3 });
  const followers = [A, B, N].filter((n) => !n.chain.isKeeper);
  await W.sameWorld(followers[0], followers[1]);
  // a World whose next land opens later (on another relay): a newcomer watches and is told when
  W.net.relay('wss://other.sim');
  const other = { own: ['wss://other.sim'], reserve: [] };
  const slow = { ...TEST, landIntervalTicks: 6000 };
  const P = await W.node('P', { relays: other, testOnly: slow });
  await W.run(P.start());
  await W.until(() => hasLand(P), 20000, 'P founds');
  const Q = await W.node('Q', { relays: other, testOnly: slow });
  await W.run(Q.start());
  await W.until(() => live(Q) && Q.info().spectator?.code === 'wait', 30000, 'a spectator that waits');
  const i = Q.info();
  assert.equal(i.role, 'spectator');
  assert.equal(i.spectator.nextAt, 6000);
  assert.ok(i.spectator.inMs > 0 && i.nextLand.tick === 6000);
  assert.equal(i.land, null);
});

simTest('a returner within the kept history re-runs blocks served by a land that is not the keeper while the keeper answers busy', async (W, t) => {
  const testOnly = { ...TEST, termBlocks: 1000 };
  const F = await W.foundAndPin({ testOnly });
  const K = await W.node('K', { testOnly, pin: F.pin, store: F.store, land: F.land, transport: F.transport });
  await W.run(K.start());
  const stR = memoryChainStore();
  const H = await W.node('H', { testOnly, pin: F.pin });
  const Rn = await W.node('R', { testOnly, pin: F.pin, store: stR });
  for (const n of [H, Rn]) { await W.run(n.start()); await W.until(() => hasLand(n), 40000, `${n.label} holds a land`); }
  await W.oneChain([K, H, Rn], { minHeight: 3 });
  assert.ok(K.chain.isKeeper);
  await W.run(Rn.stop());
  const saved = Rn.chain.head.height;
  await W.until(() => K.chain.head.height > saved + 12, 30000, 'the World runs on');
  const kNacks = K.counts.nacksOut, kPages = K.counts.pagesOut, hPages = H.counts.pagesOut;
  K._serveTokens = () => 0;
  const R2 = await W.node('R2', { testOnly, pin: F.pin, store: stR, land: Rn.land, transport: Rn.transport, owner: 'R' });
  await W.run(R2.start());
  await W.oneChain([K, H, R2], { minHeight: K.chain.head.height + 2 });
  t.diagnostic(`keeper nacks ${K.counts.nacksOut - kNacks}, pages: keeper ${K.counts.pagesOut - kPages}, other land ${H.counts.pagesOut - hPages}`);
  assert.ok(K.counts.nacksOut - kNacks >= 1, 'the keeper answered busy');
  assert.equal(K.counts.pagesOut - kPages, 0, 'the keeper served no page to the returner');
  assert.ok(H.counts.pagesOut - hPages >= 1, 'the other land served the blocks');
  assert.equal(R2.counts.synced, 0, 'from its own chain: no snapshot');
  assert.equal(R2.counts.takeovers, 0);
  assert.equal(R2.events.setAside.length, 0);
  assert.equal(R2.returner, false, 'back in the World (a block heard live was run)');
  assert.equal(R2.chain.world.getPlayerByPub(R2.me).name, 'R');
});

simTest('every land honestly keeps none of a returner\'s blocks: too far behind, its chain set aside, it syncs as a new node, its land is back, one chain', async (W, t) => {
  const testOnly = { ...TEST, termBlocks: 1000, historyBlocks: 8, recentMs: 1500, backWaitMs: 2000 };
  const F = await W.foundAndPin({ testOnly });
  const K = await W.node('K', { testOnly, pin: F.pin, store: F.store, land: F.land, transport: F.transport });
  await W.run(K.start());
  const stR = memoryChainStore();
  const H = await W.node('H', { testOnly, pin: F.pin });
  const Rn = await W.node('R', { testOnly, pin: F.pin, store: stR });
  for (const n of [H, Rn]) { await W.run(n.start()); await W.until(() => hasLand(n), 40000, `${n.label} holds a land`); }
  await W.oneChain([K, H, Rn], { minHeight: 3 });
  const plot = Rn.info().land.plotId;
  await W.run(Rn.stop());
  const saved = Rn.chain.head.height;
  await W.until(() => [K, H].every((n) => n.info().history.from > saved + 1), 40000, 'the World\'s lands keep none of the returner\'s blocks');
  assert.ok(K.info().history.to - K.info().history.from + 1 <= testOnly.historyBlocks, 'the kept history is bounded');
  const R2 = await W.node('R2', { testOnly, pin: F.pin, store: stR, land: Rn.land, transport: Rn.transport, owner: 'R' });
  const order = [];
  for (const k of ['tooFarBehind', 'setAside', 'role']) R2.on(k, (x) => order.push(k === 'role' ? `role:${x}` : k));
  await W.run(R2.start());
  await W.until(() => hasLand(R2) && R2.counts.startedOver === 1, 40000, () => `R2 starts over and is back (${R2.phase} ${JSON.stringify(R2.info().behind)} ${JSON.stringify(R2.tooFar)})`);
  await W.oneChain([K, H, R2], { minHeight: K.chain.head.height + 2 });
  t.diagnostic(`${order.join(' ')}; heard ${JSON.stringify(R2.tooFar.heard.map((x) => `${x.answer} from ${x.kept}`))}`);
  const info = R2.info();
  assert.equal(info.tooFarBehind.startedOver, true);
  assert.equal(info.tooFarBehind.height, saved, 'the report names the old head');
  assert.ok(info.tooFarBehind.heard.length >= 1 && info.tooFarBehind.heard.every((x) => x.answer === 'notKept' && x.registered && x.kept > saved));
  assert.ok(order.indexOf('tooFarBehind') < order.indexOf('setAside') && !order.slice(0, order.indexOf('setAside')).includes('role:keeper'), order.join(' '));
  assert.equal(info.setAside.kind, 'tooFarBehind');
  assert.equal(info.setAside.height, saved);
  assert.equal(stR.aside.length, 1, 'the old chain is kept aside');
  assert.equal(stR.aside[0].head.chain.height, saved);
  assert.equal(R2.counts.synced, 1, 'it synced as a new node');
  assert.equal(info.land.plotId, plot, 'its land is back (its key)');
  assert.equal(info.block1, F.pin);
  assert.ok(R2._tpOk(), 'with its transport key');
  assert.ok(stR.loaded.head && stR.loaded.head.chain.height > saved);
  assert.ok(TEST_PHASE_FACTS.some((f) => /starts over like a new one/.test(f)));
});

/**
 * The sole holder of a sleeping pinned World returns while `keys` stranger keys send rosters above its head
 * every second: they hold it for BACK_HOLD_MS after the first evidence at most (the PRODUCT's constant:
 * no holdMs here), then it takes over, signs, and a newcomer syncs and gets a land.
 */
async function wakesDespiteStrangers(W, t, keys) {
  const holdMs = WORLD_NODE.BACK_HOLD_MS;
  const F = await W.foundAndPin({ testOnly: TEST });
  const spam = await strangerRosters(W, F.pin, keys, 1000);
  await W.until(() => spam.sent >= keys, 5000, 'the strangers send');
  const A = await W.node('A', { testOnly: TEST, pin: F.pin, store: F.store, land: F.land, transport: F.transport, owner: 'Founder' });
  await W.run(A.start());
  await W.until(() => A.info().behind, 10000, 'A hears the strangers');
  const first = A.back.firstEvidenceAt;
  assert.equal(A._catchingUp(), true, 'held at first: the rosters are evidence');
  await assert.rejects(W.run(A.submit('beat', {})), /catching up/);
  await W.until(() => A.chain.isKeeper, holdMs + 20000, () => `A takes over (${JSON.stringify(A.info().behind)})`);
  const took = W.now() - first;
  const sentBy = spam.sent;
  t.diagnostic(`${keys} stranger key(s): takeover ${took} ms after the first evidence (hold ${holdMs} ms); ${sentBy} rosters sent`);
  assert.ok(took >= holdMs, `held for the hold (${took} ms)`);
  assert.ok(took <= holdMs + 3 * WORLD_NODE.SILENCE_MS, `within the bound: ${took} ms`);
  assert.ok(sentBy >= keys * Math.floor(holdMs / 1000), 'the strangers kept sending all along');
  assert.equal(A._catchingUp(), false);
  await W.run(A.submit('beat', {}));
  const N = await W.node('N', { testOnly: TEST, pin: F.pin });
  await W.run(N.start());
  await W.until(() => hasLand(N), 60000, () => `the newcomer syncs and claims (${N.phase} ${JSON.stringify(N.refused)})`);
  await W.oneChain([A, N], { minHeight: A.chain.head.height + 2 });
  assert.ok(spam.sent > sentBy, 'still under the strangers\' rosters');
  assert.equal(N.info().block1, F.pin);
  assert.equal(N.counts.synced, 1);
  assert.equal(hashAt(A, F.head.h), F.head.hash, 'the World continues from the holder\'s chain');
  assert.equal(A.counts.startedOver, 0);
  assert.equal(A.events.setAside.length, 0);
  assert.equal(A.returner, false, 'back in the World: another land acts in the World it keeps');
  spam.stop();
}

simTest('pin: a stranger\'s rosters (a higher head, the public pin) hold the returning sole holder of a sleeping World for BACK_HOLD_MS at most: it takes over, signs, and a newcomer syncs and gets a land', async (W, t) => {
  await wakesDespiteStrangers(W, t, 1);
});

simTest('pin: several stranger keys sending rosters in turn renew nothing: the sleeping World wakes within the same bound', async (W, t) => {
  await wakesDespiteStrangers(W, t, 5);
});

simTest('the own relay goes down and comes back: the keeper\'s two links (primary and bridge) share one numbering, so nothing is dropped as a replay and nobody takes over', async (W) => {
  const on = { own: ['wss://own.sim'], reserve: ['wss://reserve.sim'] };
  W.net.relay('wss://reserve.sim');
  const testOnly = { ...TEST, termBlocks: 1000 };
  // the former test/world-node.test.js's relay timing (FAST: the reserve after 300 ms): with the product's (5 s,
  // longer than SILENCE_MS) the followers take over while no relay serves them (NOTES.md, the finding)
  const ns = [];
  for (const x of ['A', 'B', 'C']) {
    const n = await W.node(x, { relays: on, testOnly, net: { timing: FAST } });
    await W.run(n.start());
    await W.until(() => hasLand(n) && (x !== 'A' || n.links.reserve), 30000, `${x} holds a land`);
    ns.push(n);
  }
  const [A] = ns;
  // the own relay goes away: every link moves to the reserve, where the keeper's bridge publishes too
  W.relay('wss://own.sim').down();
  await W.until(() => ns.every((n) => n.info().via.primary === 'reserve'), 15000, 'every node on the reserve');
  await W.oneChain(ns, { minHeight: A.chain.head.height + 3 });
  // it comes back: every node returns to it, and keeps hearing the same keeper
  W.relay('wss://own.sim').up();
  await W.until(() => ns.every((n) => n.info().via.primary === 'own'), 20000, 'every node back on the own relay');
  await W.oneChain(ns, { minHeight: A.chain.head.height + 6 });
  assert.ok(A.chain.isKeeper, 'A still keeps the World');
  for (const n of ns) {
    assert.equal(n.counts.takeovers, 0, `${n.label}: no takeover`);
    assert.equal(n.counts.reorgs, 0, `${n.label}: no branch`);
    assert.equal(n.links.primary.stats().dropped.replay, 0, `${n.label}: nothing dropped as a replay`);
  }
});

simTest('a keeper cut off from the network: the others take over within the bound; back, it follows the World\'s chain and is told what it lost', async (W, t) => {
  const testOnly = { ...TEST, termBlocks: 1000 };
  const ns = [];
  for (const x of ['A', 'B', 'C']) {
    const n = await W.node(x, { testOnly });
    await W.run(n.start());
    await W.until(() => hasLand(n), 30000, `${x} holds a land`);
    ns.push(n);
  }
  await W.oneChain(ns, { minHeight: 3 });
  const K = keeperOf(ns);
  const rest = ns.filter((n) => n !== K);
  const cutAt = W.now();
  W.net.cut(K.label);
  const first = await W.until(() => {
    for (const n of rest) for (const b of n.chain.blocks.slice(-5)) if (b.keeper !== K.me) return { b, at: W.now() };
    return null;
  }, 20000, 'a new keeper');
  t.diagnostic(`a new keeper ${first.at - cutAt} ms after the cut`);
  assert.ok(first.at - cutAt <= WORLD_NODE.SILENCE_MS + 2 * WORLD_NODE.RANK_STEP_MS + 2500, `within the bound (${first.at - cutAt} ms)`);
  // the two lands play on their side (the branch rule weighs lands by their commands since the fork:
  // with no command on either side, the cut keeper's branch wins on rank, NOTES.md "Simulated time ...")
  for (const n of rest) await W.run(n.submit('touch', {}));
  await W.until(() => rest.every((n) => n.chain.head.height >= first.b.h + 5) && K.chain.head.height >= first.b.h + 5, 30000, 'both sides run on');
  W.net.restore(K.label);
  await W.until(() => K.events.branch.length > 0, 60000, 'the cut keeper moves to the World\'s branch');
  const b = K.events.branch[0];
  assert.equal(b.whole, false);
  assert.ok(b.lostBlocks > 0 && b.lostTicks > 0, 'it lost its lone blocks');
  assert.ok(rest.every((n) => n.events.branch.length === 0), 'the side with more lands keeps its chain');
  await W.oneChain(ns, { minHeight: Math.max(...ns.map((n) => n.chain.head.height)) });
});

simTest('pin: a waiting node meets a holder that reaches only the reserve (it says hello on the reserve too)', async (W) => {
  const dead = 'wss://dead.sim';
  const testOnly = { ...TEST, termBlocks: 1000 };
  const F = await W.foundAndPin({ testOnly });
  const N = await W.node('N', { testOnly, pin: F.pin });
  await W.run(N.start());
  await W.until(() => N.phase === 'waiting', 30000, 'N waits');
  await W.until(() => N.links.reserve && N._servingUrls(N.links.reserve).length, 10000, 'N keeps a reserve link while waiting');
  assert.equal(N.info().via.reserveWhy, 'waiting');
  const H = await W.node('H', { relays: { own: [dead], reserve: ['wss://reserve.sim'] }, testOnly, pin: F.pin, store: F.store, land: F.land, transport: F.transport, owner: 'Founder' });
  await W.run(H.start());
  // (the old test shortened WAIT_HELLO_MS to 1 s; with the product's 30 s the bound holds as well)
  await W.until(() => hasLand(N), 40000, () => `N joins the World held on the reserve only (N ${N.phase}, H ${H.role} via ${H.info().via.primary})`);
  assert.equal(N.counts.founded, 0);
  assert.equal(N.info().block1, F.pin);
  await W.oneChain([H, N], { minHeight: N.chain.head.height + 2 });
}, { relays: { own: ['wss://own.sim'], reserve: ['wss://reserve.sim'] } });

simTest('no pin: rosters from a stranger that never serves a snapshot hold a node back from founding only for a bounded time', async (W, t) => {
  const S = await W.node('S', { pin: 'ee'.repeat(32), autoClaim: false });
  await W.run(S.start());
  const rooms = worldRooms(S.gid);
  const timer = W.clock.timers.setInterval(() => S.links.primary?.send(rooms.open, JSON.stringify({ t: 'roster', to: null, head: { h: 5, hash: rndHex(), tick: 50 }, b1: rndHex(), keeper: null, lands: [] })).catch(() => {}), 300);
  // the product's HEARD_BLOCK_MS (4 min; the old test shortened it to 4 s): the bound under test, with the
  // old test's 36 s beyond it
  const V = await W.node('V');
  const startedAt = W.now();
  await W.run(V.start());
  await W.until(() => hasLand(V), WORLD_NODE.HEARD_BLOCK_MS + 36000, () => `V founds despite the stranger (${V.phase}, ${JSON.stringify(V.refused)})`);
  t.diagnostic(`V founded ${W.now() - startedAt} ms after it started (HEARD_BLOCK_MS ${WORLD_NODE.HEARD_BLOCK_MS})`);
  assert.equal(V.counts.founded, 1);
  W.clock.timers.clearInterval(timer);
});

simTest('a newcomer keeps at most MAX_CANDIDATES lands to ask, and asks the best-named first', async (W) => {
  // (the old test's findWaitMs 600000 kept V looking while it ran: here no virtual time passes between the calls)
  const V = await W.node('V');
  await W.run(V.start());
  const honest = rndHex(), keeper = rndHex(), named = [honest, keeper];
  const roster = (keeperOf, lands) => ({ t: 'roster', to: null, head: { h: 9, hash: rndHex(), tick: 90 }, b1: rndHex(), keeper: keeperOf, lands: lands.map((l) => ({ land: l, tp: rndHex() })) });
  const from = (land) => ({ land, tp: rndHex(), stranger: true, which: 'primary' });
  // twenty strangers' keys first, each naming only itself
  for (let i = 0; i < 20; i++) { const k = rndHex(); V._onRoster(roster(null, [k]), from(k)); }
  // then the World: the keeper's roster names the honest land; the honest land's names the keeper
  V._onRoster(roster(keeper, named), from(keeper));
  V._onRoster(roster(keeper, named), from(honest));
  assert.ok(V.sync.candidates.size <= WORLD_NODE.MAX_CANDIDATES, `${V.sync.candidates.size} candidates`);
  assert.ok(V.sync.candidates.has(honest) && V.sync.candidates.has(keeper), 'the World\'s lands are kept');
  V.timers.clearInterval(V.pulse);
  V.sync.firstAt = 0;
  V._syncPulse(W.now());
  assert.equal(V.sync.current, honest, 'the best-named land other than the keeper is asked first');
});

const savedTick = (st) => JSON.parse(st.loaded.head.text).tick;

simTest('a keeper\'s save() cuts, seals and saves its open block: the ticks and its own order just before are in the saved chain', async (W) => {
  const st = memoryChainStore();
  const testOnly = { ...TEST, termBlocks: 1000 };
  const A = await W.node('A', { store: st, testOnly });
  await W.run(A.start());
  await W.until(() => hasLand(A) && A.chain.isKeeper && A.chain.head.height >= 3, 20000, 'A founds and keeps');
  for (let round = 0; round < 3; round++) {
    await W.run(A.submit('beat', {}));
    const seq = A.chain.seqs.get(A.me);
    const tick = A.chain.world.tickCount;
    assert.equal(await W.run(A.save()), true);
    const saved = st.loaded;
    const top = Math.max(...saved.blocks.map((b) => b.to));
    assert.ok(top >= tick, `round ${round}: the saved blocks reach the tick of the save (${top} >= ${tick})`);
    assert.ok(saved.blocks.some((b) => b.cmds.some((e) => e.c && e.c.land === A.me && e.c.seq === seq)), `round ${round}: the order given just before the save is in a saved block`);
    assert.equal(savedTick(st), saved.head.chain.tick, 'the saved world stands at its saved head');
    assert.equal(A.chain.isKeeper, true, 'it keeps the World afterwards');
  }
  await W.run(A.stop({ abrupt: true }));
  const A2 = await W.node('A2', { store: st, land: A.land, transport: A.transport, testOnly, owner: 'A' });
  await W.run(A2.start());
  assert.ok(A2.chain && A2.chain.world.tickCount >= Math.max(...st.loaded.blocks.map((b) => b.to)), 'a restart runs every saved block');
  assert.equal(A2.setAside, null);
});

simTest('save() and stop() right after a hand-over (the last block cut, not sealed yet): the saved world stands at its head, a restart continues the chain', async (W) => {
  const stores = { A: memoryChainStore(), B: memoryChainStore() };
  const A = await W.node('A', { store: stores.A });
  await W.run(A.start());
  await W.until(() => hasLand(A) && A.chain.isKeeper, 20000, 'A founds');
  const B = await W.node('B', { store: stores.B });
  await W.run(B.start());
  await W.until(() => hasLand(B), 40000, 'B has a land');
  const events = [];
  for (const n of [A, B]) {
    const orig = n._handOver.bind(n);
    n._handOver = () => {
      orig();
      const c = n.chain;
      const ahead = c.cutHeight !== c.head.height;
      // what the page does: beforeunload / hidden -> save(); pagehide -> stop()
      if (events.length === 0) events.push({ n, kind: 'save', ahead, p: n.save() });
      else if (events.length === 1 && events[0].n !== n) events.push({ n, kind: 'stop', ahead, p: n.stop() });
    };
  }
  await W.until(() => events.length >= 1, 60000, 'a hand-over');
  const e1 = events[0];
  assert.equal(await W.run(e1.p), true, 'the save succeeded');
  const st1 = stores[e1.n.label];
  assert.equal(savedTick(st1), st1.loaded.head.chain.tick, `${e1.n.label}: the world saved at the hand-over stands at its saved head (ahead of the head when saved: ${e1.ahead})`);
  await W.until(() => events.length >= 2, 90000, 'a hand-over by the other node');
  const e2 = events[1];
  await W.run(e2.p);
  const st2 = stores[e2.n.label];
  assert.equal(savedTick(st2), st2.loaded.head.chain.tick, `${e2.n.label}: the world saved by stop() at the hand-over stands at its saved head`);
  const savedHeight = st2.loaded.head.chain.height;
  const back = await W.node(`${e2.n.label}2`, { store: st2, land: e2.n.land, transport: e2.n.transport, owner: e2.n.label });
  await W.run(back.start());
  assert.ok(back.chain, 'the restart loads the saved chain');
  assert.ok(back.chain.head.height >= savedHeight);
  assert.equal(back.setAside, null, 'nothing set aside');
  await W.oneChain([back, e1.n], { minHeight: back.chain.head.height + 1, what: 'the restarted node is in the World' });
});

simTest('a saved chain that cannot be loaded is never dropped in silence: kept aside (kind unreadable), reported, never pruned', async (W) => {
  const st = memoryChainStore();
  const A = await W.node('A', { store: st });
  await W.run(A.start());
  await W.until(() => hasLand(A) && A.chain.head.height >= 3, 20000, 'A founds');
  await W.run(A.stop());
  const before = st.loaded;
  // the world of the saved head is not at its chain head (what a racing save once wrote)
  const w = JSON.parse(before.head.text);
  w.tick += 10;
  before.head.text = JSON.stringify(w);
  const blocks = before.blocks.length;
  const A2 = await W.node('A2', { store: st, land: A.land, transport: A.transport, pin: A.info().block1, owner: 'A' });
  await W.run(A2.start());
  assert.equal(A2.chain, null, 'not continued');
  assert.equal(A2.setAside?.kind, 'unreadable', 'reported to the page');
  assert.equal(A2.events.setAside.length, 1);
  assert.equal(st.aside.length, 1, 'kept aside');
  assert.equal(st.aside[0].blocks.length, blocks, 'with all its blocks');
  assert.equal(st.aside[0].why.kind, 'unreadable');
});

simTest('a World nobody keeps is paused: a spectator says so (info().paused) after PAUSED_MS without a block; a keeper never', async (W) => {
  // the product's PAUSED_MS (10 s; the old test shortened it to 3 s): the bound under test
  const pausedMs = WORLD_NODE.PAUSED_MS;
  const testOnly = { ...TEST, termBlocks: 1000 };
  const A = await W.node('A', { testOnly });
  await W.run(A.start());
  await W.until(() => hasLand(A) && A.chain.isKeeper && A.chain.head.height >= 3, 20000, 'A founds and keeps');
  const S = await W.node('S', { testOnly, autoClaim: false });
  await W.run(S.start());
  await W.until(() => live(S) && S.role === 'spectator', 40000, 'S watches the World');
  const h0 = S.chain.head.height;
  await W.until(() => S.chain.head.height >= h0 + 2 && S.info().quietMs < 1000, 30000, 'S hears new blocks');
  assert.equal(S.info().paused, false, 'not paused while blocks come');
  assert.equal(A.info().paused, false, 'the keeper is never paused');
  await W.run(A.stop());
  const stoppedAt = W.now();
  await W.until(() => S.info().paused, pausedMs + 10000, 'S says the World is paused');
  assert.ok(W.now() - stoppedAt >= pausedMs - 1100, 'not before PAUSED_MS without a block');
  assert.ok(S.info().quietMs >= pausedMs);
  assert.equal(S.role, 'spectator');
});

test('determinism: the same seed gives the same history (every delivery, role change and block) twice in one process', async (t) => {
  const once = async () => {
    const W = simWorld({ seed: 'determinism', relays: ONE });
    try {
      const testOnly = { ...TEST, termBlocks: 3 };
      const ns = [];
      for (const x of ['A', 'B', 'C']) ns.push(await W.node(x, { testOnly }));
      await W.run(Promise.all(ns.map((n) => n.start())));
      await W.until(() => ns.every(hasLand), 60000, 'three lands');
      await W.oneChain(ns, { minHeight: 12 });
      await W.advance(30000);
      return { digest: W.clock.digest(), lines: W.clock.trace.length, heads: ns.map((n) => `${n.chain.head.height}:${n.chain.head.hash}`), keepers: ns[0].keeperLog.map((k) => `${k.h}:${String(k.keeper).slice(0, 8)}`) };
    } finally { await W.close(); }
  };
  const a = await once();
  const b = await once();
  t.diagnostic(`trace ${a.lines} lines, digest ${a.digest.slice(0, 16)}; heads ${a.heads.map((h) => h.slice(0, 12)).join(' ')}; keepers ${a.keepers.join(' ')}`);
  assert.ok(a.lines > 100);
  assert.deepEqual(b.heads, a.heads, 'the same blocks');
  assert.deepEqual(b.keepers, a.keepers, 'the same keepers');
  assert.equal(b.digest, a.digest, 'the same deliveries in the same order at the same virtual times');
});

test('the fast WebCrypto path gives WebCrypto\'s bytes (digests, Ed25519 keys, signatures and checks, room keys, AES-GCM)', async () => {
  const hex = (b) => Buffer.from(b).toString('hex');
  const run = async (fastCrypto) => {
    const clock = new SimClock({ fastCrypto });
    try {
      const subtle = globalThis.crypto.subtle;
      const data = new TextEncoder().encode('erafaber: one World');
      const out = { digest: hex(await subtle.digest('SHA-256', data)) };
      const land = await seededLandKey('fast path');
      out.pub = land.pub;
      out.sig = await land.sign(data);
      const pub = await subtle.importKey('raw', Buffer.from(land.pub, 'hex'), { name: 'Ed25519' }, false, ['verify']);
      out.good = await subtle.verify({ name: 'Ed25519' }, pub, Buffer.from(out.sig, 'hex'), data);
      out.bad = await subtle.verify({ name: 'Ed25519' }, pub, Buffer.from(out.sig, 'hex'), new TextEncoder().encode('another text'));
      out.short = await subtle.verify({ name: 'Ed25519' }, pub, Buffer.from(out.sig.slice(0, 100), 'hex'), data);
      const room = await roomFromName('erafaber:world:test');
      out.room = room.id;
      const iv = new Uint8Array(12).fill(7);
      const ad = new TextEncoder().encode(room.id);
      const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: ad }, room.key, data));
      out.ct = hex(ct);
      out.pt = new TextDecoder().decode(await subtle.decrypt({ name: 'AES-GCM', iv, additionalData: ad }, room.key, ct));
      ct[3] ^= 1;
      out.tampered = await subtle.decrypt({ name: 'AES-GCM', iv, additionalData: ad }, room.key, ct).then(() => 'opened', (err) => err.name);
      out.ops = clock.stats;
      await clock.settle();
      out.fast = clock.stats.fastOps;
      return out;
    } finally { clock.close(); }
  };
  const slow = await run(false);
  const fast = await run(true);
  assert.equal(slow.fast, 0);
  assert.ok(fast.fast >= 8, `the fast path was taken (${fast.fast} calls)`);
  for (const o of [slow, fast]) { delete o.ops; delete o.fast; }
  assert.deepEqual(fast, slow);
  assert.equal(slow.good, true);
  assert.equal(slow.bad, false);
  assert.equal(slow.short, false);
  assert.equal(slow.tampered, 'OperationError');
});

test('SimLink._send is RelayLink._send but for the transport signature (the copy has not drifted)', () => {
  assert.equal(sendDrift(), null);
});

test('an open clock makes the global timers and random bytes virtual, and gives them back when closed', async () => {
  const real = { setTimeout: globalThis.setTimeout, setInterval: globalThis.setInterval, getRandomValues: globalThis.crypto.getRandomValues };
  const draw = async (seed) => {
    const clock = new SimClock({ seed });
    try {
      const fired = [];
      setTimeout(() => fired.push(`a@${clock.elapsed}`), 5000);
      const iv = setInterval(() => fired.push(`b@${clock.elapsed}`), 2000);
      setTimeout((x) => fired.push(`${x}@${clock.elapsed}`), 5000, 'c');
      await clock.advance(6000);
      clearInterval(iv);
      await clock.advance(10000);
      return { fired, bytes: Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(16))).toString('hex'), elapsed: clock.elapsed };
    } finally { clock.close(); }
  };
  const t0 = performance.now();
  const a = await draw('one'), b = await draw('one'), c = await draw('two');
  assert.ok(performance.now() - t0 < 2000, 'virtual seconds, not real ones');
  assert.deepEqual(a.fired, ['b@2000', 'b@4000', 'a@5000', 'c@5000', 'b@6000']);
  assert.equal(a.elapsed, 16000);
  assert.equal(a.bytes, b.bytes, 'the same seed, the same bytes');
  assert.notEqual(a.bytes, c.bytes);
  assert.equal(globalThis.setTimeout, real.setTimeout);
  assert.equal(globalThis.setInterval, real.setInterval);
  assert.equal(globalThis.crypto.getRandomValues, real.getRandomValues);
});
