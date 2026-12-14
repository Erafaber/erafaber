// The World's node (sim/world-node.js) on SIMULATED time, part 2: founding races, rotation, sleep and
// wake, splits, the reserve and the bridge, forged and fabricated messages, the pin (tests of
// the former test/world-node.test.js ported to test/lib/sim-world.js: real nodes, a virtual clock, RelayCore relays
// in memory; NOTES.md "Simulated time for the World node's tests"). Same names, same assertions; the
// node's time constants and the relays' timing are the product's unless a test says why not.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { memoryChainStore, worldRooms, savedBlock1, WORLD_NODE, WAITING_WHY } from '../sim/world-node.js';
import { worldBlock1 } from '../sim/world-chain.js';
import * as chain from '../sim/chain.js';
import { dirChainStore, dirBlock1 } from '../scripts/world-node.mjs';
import { cloudLimits } from '../cloud/relay-config.js';
import { simTest, SIM_TEST, GENESIS, live, hasLand, hashAt, keeperOf } from './lib/sim-world.js';
import { forgedSnapshot } from './lib/sim-fixtures.js';

const OWN = 'wss://own.sim';
const TWO = 'wss://two.sim';
const RESERVE = 'wss://reserve.sim';
const DEAD = 'wss://dead.sim';   // no relay there: the connection fails (the old file's ws://127.0.0.1:9)
const WITH_RESERVE = { own: [OWN], reserve: [RESERVE] };
// A lone node with a reserve founds after FIND_WAIT_MS (+ up to FIND_JITTER_MS) on the own relay and as
// long again on the reserve (the probe): with the product's constants 16.5 to 20.1 s over ten seeds.
// The bounds keep the old tests' margins over 2 * find wait + jitter: the old 20 s with findWaitMs 1500
// (a probe's reserve link closes: about 16.6 s, here 10 s) and with findWaitMs 6000 (finds the World by
// its own hellos: 20 - 13.5 = 6.5 s).
const FOUND_WITH_PROBE_MS = 2 * WORLD_NODE.FIND_WAIT_MS + WORLD_NODE.FIND_JITTER_MS + 10000;
const FOUND_WITH_PROBE_TIGHT_MS = 2 * WORLD_NODE.FIND_WAIT_MS + WORLD_NODE.FIND_JITTER_MS + 6500;
const on = (url) => ({ own: [url], reserve: [] });

/** A temp directory for a store on disk, removed by the returned function. */
function tempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  return { dir, remove: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

/** A raw link with a land's own keys (the old file's `new RelayLink({provider: relayProvider(...)})`), joined to main and open. */
async function rawLink(W, owner, { land, transport, accept = [], relays = on(OWN), onMessage = null, rooms = null }) {
  const ep = W.net.endpoint(owner);
  const gid = await W.run(chain.genesisId(GENESIS));
  const r = rooms || worldRooms(gid);
  const l = new ep.RelayLink({ provider: ep.relayProvider({ own: relays.own, reserve: relays.reserve }), genesis: gid, land, transport, accept, limits: ep.linkLimits, onMessage });
  await W.run(l.join(r.main));
  await W.run(l.join(r.open, { open: true }));
  await W.until(() => l.stats().relays.some((x) => x.subscribed), 5000, 'subscribed');
  return l;
}

simTest('no pin: a lone node that started its own World joins the older one when it meets it, and says it lost its branch', async (W) => {
  W.net.relay(TWO);
  // closeTicks shapes the branch rule (equal activity within 1 s of world time: the first blocks decide)
  const testOnly = { ...SIM_TEST, closeTicks: 10 };
  const A = await W.node('A', { relays: on(OWN), testOnly });
  await W.run(A.start());
  await W.until(() => hasLand(A) && A.chain.head.height >= 4, 30000, 'the World runs');
  // L cannot hear the World (another relay): nobody is there for it, it writes block 1 of a second branch
  const L = await W.node('L', { relays: on(TWO), testOnly });
  await W.run(L.start());
  await W.until(() => hasLand(L) && L.chain.head.height >= 2, 30000, 'the lone World runs');
  assert.equal(L.counts.founded, 1);
  assert.ok(A.chain.world.tickCount > L.chain.world.tickCount + 10, 'the World is older');
  await W.run(L.setRelays(on(OWN)));
  await W.until(() => L.events.branch.length > 0, 30000, 'L gives up its branch');
  const b = L.events.branch[0];
  assert.equal(b.forkHeight, 0, 'the branches part at the genesis');
  assert.ok(b.lostBlocks >= 2);
  assert.equal(A.events.branch.length, 0, 'the older World keeps its chain');
  await W.until(() => hasLand(L), 30000, 'L claims a land in the World');
  await W.oneChain([A, L], { minHeight: 6 });
});

// Found by "no pin: start" failing at random: C synced a snapshot of A's young World, then A gave it up
// whole for B's; every page of B's World C was sent parted at the genesis, below its snapshot, and was
// refused (badBranch): C stayed alone on a World nobody kept, never on one chain with A and B
// Simulated time then found a defect of the node here (NOTES.md "Lands at the fork"): A, which had run
// L's claim in its open block (not sealed yet), heard J's last block of the young World and weighed the
// fork at block 0 with L counted as a land of the fork; it gave up its older World for a branch nobody
// kept any more (three spectators, no keeper). Deterministic with the product's time constants.
simTest('no pin: a node that joined a young World by a snapshot follows when that World is given up for an older one (the branches part below its snapshot)', async (W) => {
  W.net.relay(TWO);
  // closeTicks shapes the branch rule (as above)
  const testOnly = { ...SIM_TEST, closeTicks: 10 };
  const A = await W.node('A', { relays: on(OWN), testOnly });
  await W.run(A.start());
  await W.until(() => hasLand(A) && A.chain.head.height >= 4, 30000, 'the older World runs');
  const L = await W.node('L', { relays: on(TWO), testOnly });
  await W.run(L.start());
  await W.until(() => hasLand(L) && L.chain.head.height >= 2, 30000, 'a second World runs apart');
  const J = await W.node('J', { relays: on(TWO), testOnly });
  await W.run(J.start());
  await W.until(() => hasLand(J), 30000, 'J joins the second World');
  assert.equal(J.counts.synced, 1, 'J joined it by a snapshot');
  assert.ok(J.chain.base.height > 0, 'J holds none of its blocks below the snapshot');
  const second = L.first.hash;
  assert.equal(J.first.hash, second);
  assert.notEqual(A.first.hash, second);
  assert.ok(A.chain.world.tickCount > L.chain.world.tickCount + 10, 'the first World is older');
  await W.run(Promise.all([L, J].map((n) => n.setRelays(on(OWN)))));
  // (the move sets `first` before the snapshot's later blocks are run; the 'branch' event comes after them)
  await W.until(() => [L, J].every((n) => n.first?.hash === A.first.hash && n.events.branch.some((b) => b.forkHeight === 0)), 40000,
    () => `both give up the second World and are told so (L ${L.first?.hash.slice(0, 6)} ${L.events.branch.length}, J ${J.first?.hash.slice(0, 6)} ${J.events.branch.length} ${JSON.stringify(J.refused)})`);
  for (const n of [L, J]) assert.equal(n.events.deepFork.length, 0);
  assert.equal(J.setAside?.kind, 'replaced', 'J\'s chain is kept aside');
  assert.equal(A.events.branch.length, 0, 'the older World keeps its chain');
  await W.until(() => hasLand(L) && hasLand(J), 40000, 'L and J claim lands in the older World');
  await W.oneChain([A, L, J], { minHeight: A.chain.head.height + 2 });
});

simTest('keeper rotation over several terms with commands in flight: every command applied exactly once', async (W, t) => {
  const A = await W.node('A');
  await W.run(A.start());
  await W.until(() => hasLand(A), 20000, 'A founds');
  const B = await W.node('B'), C = await W.node('C');
  await W.run(Promise.all([B.start(), C.start()]));
  await W.until(() => [A, B, C].every(hasLand), 40000, 'three lands');
  const sent = new Map([[A, []], [B, []], [C, []]]);
  const startH = A.chain.head.height;
  // every node sends a command every 120 ms while the role passes several times
  let go = true;
  const pumps = [A, B, C].map(async (n) => {
    while (go) {
      if (live(n)) {
        const c = n.chain;
        const p = n.submit('touch', {});
        sent.get(n).push(c.issued.get(n.me));
        await p.catch(() => {});
      }
      await W.clock.sleep(120);
    }
  });
  await W.until(() => {
    const ks = new Set(A.keeperLog.filter((k) => k.h > startH).map((k) => k.keeper));
    return A.chain.head.height >= startH + 4 * SIM_TEST.termBlocks && ks.size >= 2;
  }, 60000, 'four terms and two keepers');
  go = false;
  await W.run(Promise.all(pumps));
  // every command sent is in a block once the last ones have had time to arrive
  const all = () => {
    const got = new Map();
    for (const b of A.chain.blocks) for (const e of b.cmds) if (e.c) {
      const k = `${e.c.land}:${e.c.seq}`;
      got.set(k, (got.get(k) || 0) + 1);
    }
    return got;
  };
  await W.until(() => { const got = all(); return [...sent].every(([n, seqs]) => seqs.every((s) => got.has(`${n.me}:${s}`))); }, 30000, 'every command in a block');
  const got = all();
  assert.ok([...got.values()].every((x) => x === 1), 'no command twice');
  const total = [...sent.values()].reduce((k, s) => k + s.length, 0);
  assert.ok(total > 60, `${total} commands`);
  const keepers = A.chain.blocks.filter((b) => b.h > startH).map((b) => b.keeper);
  const changes = keepers.filter((k, i) => i > 0 && k !== keepers[i - 1]).length;
  assert.ok(changes >= 1, 'the role passed');
  t.diagnostic(`${total} commands, ${changes} keeper changes over ${keepers.length} blocks`);
  // no keeper ever signed past its term unless the lot drew it again (every block passed checkBlock at A)
  await W.oneChain([A, B, C], { minHeight: startH + 4 * SIM_TEST.termBlocks });
});

simTest('the 25th claimant is a spectator: the World is full', async (W) => {
  const testOnly = { ...SIM_TEST, landIntervalTicks: 1, termBlocks: 1000 };
  const A = await W.node('A', { testOnly });
  await W.run(A.start());
  await W.until(() => hasLand(A), 20000, 'A founds');
  // 23 more lands, each claim signed by its own key, handed to the keeper one tick apart
  const gid = A.gid;
  for (let i = 0; i < 23; i++) {
    const { land: k, transport } = await W.keys(`L${i}`);
    const tp = transport.pub;
    const last = A.policy.state(A.chain.seqs).lastClaim;
    await W.until(() => A.chain.world.tickCount > last, 5000, 'the next tick');
    const t0 = A.chain.world.tickCount;
    const c = { v: 1, g: gid, land: k.pub, seq: 1, tk: t0, k: 'claim', a: { name: `L${i}`, tp } };
    const signed = await W.run(chain.signCommand(c, k.sign));
    assert.equal(await W.run(A.chain.receiveCommand(signed)), true);
    await W.until(() => A.chain.world.getPlayerByPub(k.pub), 10000, `land ${i + 2}`);
  }
  assert.equal(A.info().lands.taken, 24);
  assert.equal(A.info().full, true);
  // the keeper's subscription lists every land's transport key: within the cloud relay's bound
  await W.until(() => A.links.primary._filters()[0].authors.length >= 24, 10000, 'every land listened to');
  for (const f of A.links.primary._filters()) for (const v of Object.values(f)) if (Array.isArray(v)) assert.ok(v.length <= cloudLimits({ genesis: A.gid, bits: 21 }).maxFilterValues, `${v.length} values`);
  const Z = await W.node('Z', { testOnly });
  await W.run(Z.start());
  await W.until(() => live(Z) && Z.info().spectator?.code === 'full', 30000, 'a spectator of a full World');
  assert.equal(Z.info().role, 'spectator');
  assert.match(Z.info().spectator.why, /full/);
  // a claim that reaches the keeper anyway is not taken
  const c = { v: 1, g: gid, land: Z.me, seq: 99, tk: A.chain.world.tickCount, k: 'claim', a: { name: 'Z', tp: Z.transport.pub } };
  const s = (await W.run(chain.signCommand(c, Z.land.sign))).s;
  await W.run(Promise.resolve(A._onClaim({ c, s }, { land: Z.me })));
  assert.ok(A.refused['claim:full'] >= 1);
  await W.oneChain([A, Z], { minHeight: 3 });
});

simTest('sleep and wake: all leave, one returns and continues from the same head; a returning node catches up; an owner with its key gets its land back', async (W) => {
  const tmp = tempDir('erafaber-wn-sim-');
  try {
    const keys = {};
    for (const x of ['A', 'B', 'C']) keys[x] = await W.keys(x);
    const mk = (x, extra = {}) => W.node(x, { store: W.trackedStore(dirChainStore(path.join(tmp.dir, x))), land: keys[x].land, transport: keys[x].transport, ...extra });
    const A = await mk('A');
    await W.run(A.start());
    await W.until(() => hasLand(A), 20000, 'A founds');
    const B = await mk('B'), C = await mk('C');
    await W.run(Promise.all([B.start(), C.start()]));
    await W.until(() => [A, B, C].every(hasLand), 40000, 'three lands');
    await W.oneChain([A, B, C], { minHeight: 8 });
    const plotC = C.info().land.plotId;
    // everyone leaves: the followers first, then the keeper (it publishes and saves its last block)
    const K = keeperOf([A, B, C]);
    const followers = [A, B, C].filter((n) => n !== K);
    for (const n of followers) await W.run(n.stop());
    const followerHead = Math.max(...followers.map((n) => n.chain.head.height));
    await W.run(K.stop());
    const head = { h: K.chain.head.height, hash: K.chain.head.hash, tick: K.chain.head.tick };
    assert.ok(head.h >= followerHead);
    // the World sleeps: no node, no block. The keeper's node returns alone and continues from its head
    const name = K.label;
    const K2 = await mk(name);
    await W.run(K2.start());
    assert.equal(K2.chain.head.height, head.h, 'restored at the same head');
    assert.equal(K2.chain.head.hash, head.hash);
    await W.until(() => K2.chain.isKeeper && K2.chain.head.height > head.h, 30000, 'the returning node keeps the World');
    const next = K2.chain.blocks.find((b) => b.h === head.h + 1);
    assert.equal(next.prev, head.hash, 'the next block follows the saved head');
    assert.equal(next.from, head.tick, 'no tick lost or made up while the World slept');
    // a node that was away catches up from its saved chain
    const F = followers[0];
    const F2 = await mk(F.label);
    await W.run(F2.start());
    assert.ok(F2.chain.head.height < K2.chain.head.height);
    await W.oneChain([K2, F2], { minHeight: K2.chain.head.height + 1 });
    assert.equal(F2.counts.synced, 0, 'from its own chain, no snapshot');
    // an owner who lost its storage but kept its land key gets its land back (a new transport key)
    const O = followers[1];
    const O2 = await W.node(O.label, { land: keys[O.label].land, transport: (await W.keys(`${O.label}:new transport`)).transport });
    await W.run(O2.start());
    await W.until(() => live(O2) && O2._tpOk(), 40000, 'the land registers its new transport key');
    assert.equal(O2.info().land.plotId, (O === C ? plotC : O.info().land.plotId));
    assert.equal(O2.info().role === 'follower' || O2.info().role === 'keeper', true);
    await W.run(O2.submit('touch', {}));
    await W.oneChain([K2, F2, O2], { minHeight: O2.chain.head.height + 2 });
  } finally { await W.close(); tmp.remove(); }
});

simTest('a split (two relays) heals to one chain: the side with fewer of the older lands loses its last minutes', async (W, t) => {
  W.net.relay(TWO);
  const on1 = on(OWN), on2 = on(TWO);
  const testOnly = { ...SIM_TEST, termBlocks: 1000 };
  const ns = [];
  const A = await W.node('A', { relays: on1, testOnly });
  await W.run(A.start());
  await W.until(() => hasLand(A), 20000, 'A founds');
  ns.push(A);
  for (const x of ['B', 'C', 'D', 'E']) {
    const n = await W.node(x, { relays: on1, testOnly });
    await W.run(n.start());
    await W.until(() => hasLand(n), 30000, `${x} claims`);
    ns.push(n);
  }
  const h0 = await W.oneChain(ns, { minHeight: 5 });
  // D and E move to another relay: two sides, both keep going (the far side takes over after the silence)
  const K = keeperOf(ns);
  const far = ns.filter((n) => n !== K).slice(-2);
  const near = ns.filter((n) => !far.includes(n));
  for (const n of far) await W.run(n.setRelays(on2));
  await W.until(() => far.some((n) => n.chain.isKeeper) && far.every((n) => n.chain.head.height > h0 + 6), 30000, 'the far side keeps its own branch');
  await W.until(() => near.every((n) => n.chain.head.height > h0 + 6), 30000, 'the near side goes on');
  const farHash = far[0].chain.head.hash;
  assert.notEqual(hashAt(near[0], far[0].chain.head.height), farHash, 'two branches');
  // they meet again
  for (const n of far) await W.run(n.setRelays(on1));
  await W.until(() => far.every((n) => n.events.branch.length > 0), 40000, 'the far side moves to the near side\'s branch');
  for (const n of far) {
    const b = n.events.branch[0];
    assert.equal(b.whole, false);
    assert.ok(b.forkHeight >= h0 - 1, `forked at ${b.forkHeight}`);
    assert.ok(b.lostTicks > 0 && b.lostBlocks > 0, 'it lost its last seconds');
    t.diagnostic(`${n.label} lost ${b.lostSeconds} s (${b.lostBlocks} blocks, ${b.lostOwnCommands} own commands)`);
  }
  assert.ok(near.every((n) => n.events.branch.length === 0), 'the side with more of the older lands keeps its chain');
  await W.oneChain(ns, { minHeight: Math.max(...ns.map((n) => n.chain.head.height)) });
  const fl = ns.filter((n) => !n.chain.isKeeper);
  await W.sameWorld(fl[0], fl[1]);
});

simTest('a node the own relay refuses is on the reserve: the keeper bridges, it stays in the World; the bridge\'s traffic is measured', async (W, t) => {
  const testOnly = { ...SIM_TEST, termBlocks: 1000 };
  const A = await W.node('A', { relays: WITH_RESERVE, testOnly });
  await W.run(A.start());
  await W.until(() => hasLand(A), 30000, 'A founds');
  await W.until(() => A.links.reserve, 10000, 'the keeper bridges to the reserve');
  const B = await W.node('B', { relays: WITH_RESERVE, testOnly });
  await W.run(B.start());
  await W.until(() => hasLand(B), 30000, 'B claims');
  assert.equal(B.links.reserve, null, 'a follower on the own relay does not use the reserve');
  // P cannot reach the own relay: its link moves to the reserve, where only the keeper's bridge is
  const P = await W.node('P', { relays: { own: [DEAD], reserve: [RESERVE] }, testOnly });
  await W.run(P.start());
  await W.until(() => hasLand(P), 40000, 'P claims through the bridge');
  assert.equal(P.info().via.primary, 'reserve');
  await W.run(P.submit('touch', {}));
  await W.oneChain([A, B, P], { minHeight: P.chain.head.height + 2 });
  // the bridge's cost: what the keeper publishes on the reserve, over 5 s (of virtual time)
  const s0 = A.links.reserve.stats().counts;
  await W.advance(5000);
  const s1 = A.links.reserve.stats().counts;
  const perS = { events: (s1.sentEvents - s0.sentEvents) / 5, chars: (s1.sentChars - s0.sentChars) / 5 };
  assert.ok(perS.events > 0.5 && perS.events < 10, `bridge: ${JSON.stringify(perS)}`);
  assert.ok(perS.chars < 20000);
  t.diagnostic(`bridge traffic: ${perS.events.toFixed(1)} events/s, ${Math.round(perS.chars)} chars/s`);
}, { relays: WITH_RESERVE });

simTest('forged, oversized, replayed and out-of-window messages from a stranger and from a known land are refused cheaply', async (W) => {
  const testOnly = { ...SIM_TEST, termBlocks: 1000 };
  const A = await W.node('A', { testOnly });
  await W.run(A.start());
  await W.until(() => hasLand(A), 20000, 'A founds');
  const B = await W.node('B', { testOnly });
  await W.run(B.start());
  await W.until(() => hasLand(B), 30000, 'B claims');
  await W.oneChain([A, B], { minHeight: 3 });
  const rooms = worldRooms(A.gid);
  // a raw link for the known land B (its own keys), and one for a stranger
  const stranger = await W.keys('stranger');
  const links = [];
  try {
    const S = await rawLink(W, 'stranger', { ...stranger, rooms });
    links.push(S);
    const Bk = await rawLink(W, 'B raw', { land: B.land, transport: B.transport, accept: [{ land: A.me, transport: A.transport.pub }], rooms });
    links.push(Bk);
    const send = (l, room, text) => W.run(l.send(room, text));
    const before = { ...A.refused };
    const headBefore = A.chain.head.height;
    // stranger: the main room is closed to it (the relay's author filter does not deliver it; a relay
    // that did would have it dropped by the link as 'unknown'); checked once its later messages arrived
    await send(S, rooms.main, JSON.stringify({ t: 'block', b: A.chain.blocks[0] }));
    // stranger in the open room: oversized, malformed, a type that does not belong there, a forged claim
    await send(S, rooms.open, JSON.stringify({ t: 'hello', head: null, pad: 'x'.repeat(2000) }));
    await send(S, rooms.open, '{not json');
    await send(S, rooms.open, JSON.stringify({ t: 'block', b: {} }));
    // (a land must be open for the forged claim to reach its signature check: else it is refused as
    // claim:wait first. The old test left it to timing; with SIM_SEED=4 B's claim was under 10 ticks old)
    await W.until(() => !A.info().nextLand || A.chain.world.tickCount >= A.info().nextLand.tick, 10000, 'a land is open');
    const fake = { v: 1, g: A.gid, land: stranger.land.pub, seq: 1, tk: A.chain.world.tickCount, k: 'claim', a: { tp: stranger.transport.pub } };
    await send(S, rooms.open, JSON.stringify({ t: 'claim', c: fake, s: '00'.repeat(64) }));
    // a stranger asking for snapshots again and again gets at most one
    for (let i = 0; i < 5; i++) await send(S, rooms.open, JSON.stringify({ t: 'syncReq', to: A.me, from: null, loc: null }));
    await W.until(() => (A.refused.tooBig || 0) > (before.tooBig || 0) && (A.refused.malformed || 0) > (before.malformed || 0)
      && (A.refused.wrongRoom || 0) > (before.wrongRoom || 0) && (A.refused.badCommand || 0) > (before.badCommand || 0)
      && (A.refused.rateLimited || 0) >= (before.rateLimited || 0) + 4, 10000, 'the stranger\'s messages refused');
    assert.ok(A.counts.snapsOut <= 2, `snapshots served: ${A.counts.snapsOut}`);
    assert.equal(A.refused.notItsBlock || 0, 0, 'the stranger\'s block in the closed room never reached the node');
    // the known land B: a block it did not sign as keeper, a block far ahead, a forged command, a
    // replayed command (already in a block: refused before its signature is checked), an oversized one
    const head = A.chain.head;
    const forged = { v: 1, g: A.gid, h: head.height + 1, prev: head.hash, from: head.tick, to: head.tick + 10, rules: 1, keeper: B.me, cmds: [], state: '0'.repeat(64), hash: '1'.repeat(64), sig: '2'.repeat(128) };
    await send(Bk, rooms.main, JSON.stringify({ t: 'block', b: { ...forged, keeper: A.me } }));
    await send(Bk, rooms.main, JSON.stringify({ t: 'block', b: { ...forged, h: head.height + 5000 } }));
    await send(Bk, rooms.main, JSON.stringify({ t: 'cmd', c: { v: 1, g: A.gid, land: B.me, seq: 999999, tk: A.chain.world.tickCount, k: 'touch', a: {} }, s: '3'.repeat(128) }));
    // (B's first command after its claim is its heartbeat: BEAT_MS, the product's 10 s, after it started;
    // the old test's 9 s beyond it)
    const old = await W.until(() => A.chain.blocks.flatMap((b) => b.cmds).find((e) => e.c && e.c.land === B.me && e.c.k !== 'claim'), WORLD_NODE.BEAT_MS + 9000, 'a command of B in a block');
    await send(Bk, rooms.main, JSON.stringify({ t: 'cmd', c: old.c, s: old.s }));
    await send(Bk, rooms.main, JSON.stringify({ t: 'cmd', c: { v: 1, g: A.gid, land: B.me, seq: 1000000, tk: 0, k: 'touch', a: { x: 'y'.repeat(200000) } }, s: '3'.repeat(128) }));
    // an old block of the keeper again at the follower B (a replay, or the same block through a second
    // relay): known, nothing run. (Not sent through a second link with A's keys: two links of one land
    // key in one room would make each other's messages replays at every receiver.)
    await W.run(B._onBlock(B.chain.blocks[B.chain.blocks.length - 2], { land: A.me, tp: A.transport.pub, which: 'primary' }));
    await W.until(() => (A.refused.notItsBlock || 0) >= 1 && (A.refused.outOfWindow || 0) >= 1 && (A.refused.replay || 0) >= 1 && (B.refused.known || 0) >= 1
      && (A.refused.badCommand || 0) >= (before.badCommand || 0) + 2 && (A.refused.tooBig || 0) >= (before.tooBig || 0) + 2, 10000, () => `the known land's messages refused (A ${JSON.stringify(A.refused)}, B ${JSON.stringify(B.refused)}, before ${JSON.stringify(before)})`);
    // forged blocks at the follower B, through its receive path: a wrong hash, then the right hash with
    // a forged keeper signature; both refused by the checks, nothing re-run
    const ran = B.counts.blocksIn;
    await W.until(async () => {
      const fh = B.chain.head;
      const wrong = { ...forged, h: fh.height + 1, prev: fh.hash, from: fh.tick, to: fh.tick + 10, keeper: A.me };
      await B._enqueue(() => B._onBlock(wrong, { land: A.me, tp: A.transport.pub, which: 'primary' }));
      const right = { ...wrong, hash: await chain.blockHash(wrong) };
      await B._enqueue(() => B._onBlock(right, { land: A.me, tp: A.transport.pub, which: 'primary' }));
      return B.refused['block:wrong hash'] >= 1 && B.refused['block:bad keeper signature'] >= 1;
    }, 15000, () => `the forged blocks refused at the follower (${JSON.stringify(B.refused)})`);
    assert.ok(B.counts.blocksIn >= ran);
    // (a replayed or re-sealed relay event is dropped by the link itself: test/relay.test.js)
    // nothing of it changed the World
    assert.ok(A.chain.head.height >= headBefore);
    assert.ok([A, B].every((n) => n.chain.alarms.length === 0));
    await W.oneChain([A, B], { minHeight: A.chain.head.height });
  } finally { for (const l of links) l.close(); }
});

simTest('no pin: a stranger\'s fabricated snapshot never replaces a live World: neither as a catch-up from far ahead nor as a World founded apart', async (W) => {
  // a World older than the whole-switch window (test-only: 3 s of world time; the product's 10 min of
  // world time would make the World run 10 min before the test can begin)
  const testOnly = { ...SIM_TEST, termBlocks: 1000, wholeSwitchTicks: 30 };
  const stA = memoryChainStore(), stB = memoryChainStore();
  const A = await W.node('A', { testOnly, store: stA });
  await W.run(A.start());
  await W.until(() => hasLand(A), 20000, 'A founds');
  const B = await W.node('B', { testOnly, store: stB });
  await W.run(B.start());
  await W.until(() => hasLand(B), 30000, 'B claims');
  await W.oneChain([A, B], { minHeight: 5 });
  await W.until(() => A.chain.world.tickCount > testOnly.wholeSwitchTicks, 20000, 'the World is past the window');
  const gid = A.gid;
  const rooms = worldRooms(gid);
  const { S, first, snap } = await forgedSnapshot(W, gid, [A.me, B.me], A.chain.head.height + 5000);
  // the stranger answers every syncReq addressed to it with the forgery (as a catch-up, then as a World founded apart)
  let variant = 'continue';
  let answered = 0;
  const St = await W.stranger('forger', {
    onMessage: (m, X) => {
      let msg; try { msg = JSON.parse(m.data); } catch { return; }
      if (msg.t !== 'syncReq' || msg.to !== S.land.pub) return;
      answered++;
      const room = rooms.sync(m.land);
      X.link.join(room).then(() => X.link.send(room, JSON.stringify({ ...snap, first: variant === 'continue' ? null : first })));
    },
  });
  assert.equal(St.land.pub, S.land.pub);
  const L = St.link;
  await W.until(() => L.stats().relays.some((r) => r.subscribed), 5000, 'subscribed');
  const roster = { t: 'roster', to: null, head: { h: snap.block.h, hash: snap.block.hash, tick: snap.block.to }, keeper: S.land.pub, lands: [{ land: S.land.pub, tp: S.transport.pub }] };
  const realFirst = A.first.hash;
  for (const v of ['continue', 'genesis']) {
    variant = v;
    const before = answered;
    await W.run(L.send(rooms.open, JSON.stringify(roster)));
    await W.until(() => answered >= before + 2, 15000, `both victims asked the stranger (${v})`);
    // the victims got the forgery: whatever they decided is done once the asks timed out
    await W.until(() => !A.fetch && !B.fetch, 10000, 'the answers handled');
    for (const n of [A, B]) {
      assert.ok(n.chain.head.height < snap.block.h, `${n.label} (${v}): its chain was not replaced`);
      assert.equal(n.first.hash, realFirst, `${n.label} (${v}): the World's block 1 is kept`);
      assert.ok(n.info().land, `${n.label} (${v}): it keeps its land`);
      assert.equal(n.counts.caughtUpBySnapshot || 0, 0);
      assert.equal(n.lastBranch, null);
    }
  }
  assert.ok([A, B].some((n) => n.deepFork && n.deepFork.forkHeight === 0), 'the older World met another block 1: kept, and the page is told (deepFork)');
  await W.oneChain([A, B], { minHeight: A.chain.head.height + 2 });
  // the saved chain is still the World's
  await W.until(() => stB.loaded.head && stB.loaded.head.chain.height >= B.chain.head.height - 10, 15000, 'B saved');
  assert.ok(stB.loaded.head.chain.height < snap.block.h);
  assert.equal(stB.loaded.head.first?.hash ?? realFirst, realFirst);
});

simTest('a node the own relay refuses finds the World by its own hellos once the reserve serves it (the product\'s order: hellos at 0, 2, 4 s, the reserve after 5 s), never a block 1 of its own', async (W) => {
  // no beacon to stumble on: E must find the World by its own hellos (beaconMs silences the beacon; the
  // rest is the product's: FIND_WAIT_MS, and the relays' reserveAfterMs 5 s after the hellos at 0, 2, 4 s)
  const testOnly = { ...SIM_TEST, termBlocks: 1000, beaconMs: 600000 };
  const A = await W.node('A', { relays: WITH_RESERVE, testOnly });
  await W.run(A.start());
  await W.until(() => hasLand(A) && A.links.reserve && A._servingUrls(A.links.reserve).length, FOUND_WITH_PROBE_TIGHT_MS, 'A founds and bridges');
  // the relay link moves to the reserve only after its first three hellos would have gone out
  const E = await W.node('E', { relays: { own: [DEAD], reserve: [RESERVE] }, testOnly });
  await W.run(E.start());
  await W.until(() => hasLand(E), 40000, 'E holds a land in the World');
  assert.equal(E.counts.founded, 0, 'E wrote no block 1 of its own');
  assert.equal(E.first.hash, A.first.hash);
  assert.equal(E.info().via.primary, 'reserve');
  await W.oneChain([A, E], { minHeight: E.chain.head.height + 2 });
}, { relays: WITH_RESERVE });

simTest('a newcomer refused a liar\'s snapshot asks the next land that answered: it writes no block 1 of its own', async (W) => {
  // no roster beacon: after the lie, F can only go on with the lands that already answered it
  const testOnly = { ...SIM_TEST, termBlocks: 1000, beaconMs: 600000 };
  const A = await W.node('A', { testOnly });
  await W.run(A.start());
  await W.until(() => hasLand(A), 20000, 'A founds');
  const Lr = await W.node('Liar', { testOnly });
  await W.run(Lr.start());
  await W.until(() => hasLand(Lr), 30000, 'the liar holds a land');
  // the liar answers hellos after the shortest wait (a newcomer asks a non-keeper first) and serves a world altered at its block
  Lr.random = () => 0;
  const orig = Lr._snapPayload.bind(Lr);
  Lr._snapPayload = () => { const p = orig(); if (!p) return p; const w = JSON.parse(p.base.snapshot); w.rng = (w.rng + 1) >>> 0; return { ...p, base: { ...p.base, snapshot: JSON.stringify(w) } }; };
  const F = await W.node('F', { testOnly });
  await W.run(F.start());
  await W.until(() => (F.refused['snap:the state hash differs from its block'] || 0) >= 1 || live(F), 30000, 'F asked');
  await W.until(() => hasLand(F), 60000, 'F holds a land in the World');
  assert.ok(Lr.counts.snapsOut >= 1, 'the liar was asked');
  assert.ok((F.refused['snap:the state hash differs from its block'] || 0) >= 1, 'the lie was refused');
  assert.equal(F.counts.founded, 0, 'no block 1 of its own');
  assert.equal(F.first.hash, A.first.hash);
  await W.oneChain([A, F, Lr], { minHeight: F.chain.head.height + 1 });
});

simTest('a probe\'s reserve link closes once the own relay serves the World, although the bridging keeper publishes every block there', async (W) => {
  // the product's RESERVE_FOLLOW_MS (60 s): the wait for the close is bounded by it
  const testOnly = { ...SIM_TEST, termBlocks: 1000 };
  const A = await W.node('A', { relays: WITH_RESERVE, testOnly });
  await W.run(A.start());
  await W.until(() => hasLand(A) && A.links.reserve, FOUND_WITH_PROBE_MS, 'A founds and bridges');
  // B arrives with its probe link to the reserve ('looking'), where the keeper bridges its blocks
  const B = await W.node('B', { relays: WITH_RESERVE, testOnly });
  await W.run(B.start());
  await W.run(B._openReserve('looking'));   // the probe (as after FIND_WAIT_MS on the own relay; here at once, whatever B heard first)
  assert.ok(B.links.reserve, 'B probes the reserve');
  await W.until(() => hasLand(B), 30000, 'B claims');
  await W.until(() => B.links.reserve?.stats().counts.delivered > 0 || !B.links.reserve, 10000, 'the bridge reaches B on the reserve');
  // (the old test's 12 s beyond the follow window)
  await W.until(() => !B.links.reserve, WORLD_NODE.RESERVE_FOLLOW_MS + 12000, () => `B (a follower served by the own relay) closes its reserve link (${B.info().via.reserveWhy})`);
  assert.ok(A.chain.isKeeper && A.links.reserve, 'A still keeps and bridges');
  assert.equal(B.info().via.reserveLink, false);
  await W.oneChain([A, B], { minHeight: B.chain.head.height + 1 });
}, { relays: WITH_RESERVE });

simTest('pin: a fresh node alone never writes block 1, waits saying hello within the bound; a holder returns, the World continues from its head and the fresh node joins it', async (W, t) => {
  const F0 = await W.foundAndPin();
  // the World sleeps (its only holder left). A fresh node with the pin finds nobody: it waits
  // (the product's WAIT_HELLO_MS: the rate is measured over six of its periods of virtual time)
  const waitHelloMs = WORLD_NODE.WAIT_HELLO_MS;
  const N = await W.node('N', { pin: F0.pin });
  await W.run(N.start());
  await W.until(() => N.phase === 'waiting', 20000, 'the fresh node waits');
  assert.equal(N.info().role, 'waiting');
  assert.equal(N.info().waiting.why, WAITING_WHY);
  assert.match(N.info().waiting.why, /asleep: waiting for a player who holds it/);
  assert.equal(N.events.waiting.length, 1);
  assert.ok(N.events.role.includes('waiting'));
  assert.equal(N.counts.founded, 0, 'it wrote no block 1');
  assert.equal(N.chain, null);
  assert.equal(N.info().pin, F0.pin);
  // the rate while waiting: at most one hello per WAIT_HELLO_MS (the product's 30 s, at most the
  // receivers' budget for a stranger), nothing else published
  assert.ok(WORLD_NODE.WAIT_HELLO_MS >= 30000);
  const h0 = N.counts.hellosOut, e0 = N.links.primary.stats().counts.sentEvents, t0 = W.now();
  await W.advance(6 * waitHelloMs);
  const secs = (W.now() - t0) / 1000;
  const hellos = N.counts.hellosOut - h0, events = N.links.primary.stats().counts.sentEvents - e0;
  t.diagnostic(`waiting: ${hellos} hellos, ${events} events in ${secs.toFixed(1)} s (bound ${Math.floor(secs * 1000 / waitHelloMs) + 1})`);
  assert.ok(hellos >= 3, `it keeps saying hello (${hellos})`);
  assert.ok(hellos <= Math.floor(secs * 1000 / waitHelloMs) + 1, `${hellos} hellos in ${secs} s`);
  assert.ok(events <= hellos, `nothing but hellos published (${events} events)`);
  assert.equal(N.counts.founded, 0);
  // the holder returns (its saved chain, the pin): it takes over and continues from its head; the
  // waiting node hears its roster and joins
  const A = await W.node('A', { pin: F0.pin, store: F0.store, land: F0.land, transport: F0.transport, owner: 'Founder' });
  await W.run(A.start());
  assert.equal(A.chain.head.hash, F0.head.hash, 'the holder is restored at its head');
  assert.equal(A.events.setAside.length, 0);
  await W.until(() => hasLand(N), 40000, 'the waiting node joins the World and claims a land');
  assert.equal(N.counts.founded, 0, 'it never wrote block 1');
  assert.equal(N.counts.synced, 1);
  assert.equal(N.info().block1, F0.pin);
  assert.equal(N.info().waiting, null);
  const next = A.chain.blocks.find((b) => b.h === F0.head.h + 1);
  assert.equal(next.prev, F0.head.hash, 'the World continues from the holder\'s head');
  assert.equal(next.from, F0.head.tick);
  await W.oneChain([A, N], { minHeight: N.chain.base.height + 2 });
});

simTest('pin: a stranger\'s World with another block 1 is refused by a fresh node and by established ones (chain, land and store kept); no whole switch, no manual move', async (W) => {
  const testOnly = { ...SIM_TEST, termBlocks: 1000 };
  const F0 = await W.foundAndPin({ testOnly });
  const A = await W.node('A', { testOnly, pin: F0.pin, store: F0.store, land: F0.land, transport: F0.transport, owner: 'Founder' });
  await W.run(A.start());
  const stB = memoryChainStore();
  const B = await W.node('B', { testOnly, pin: F0.pin, store: stB });
  await W.run(B.start());
  await W.until(() => hasLand(A) && hasLand(B), 40000, 'A holds the World, B joins it');
  await W.oneChain([A, B], { minHeight: 3 });
  const gid = A.gid;
  const rooms = worldRooms(gid);
  // the stranger's World: its own block 1, a self-consistent snapshot (its state commits its own
  // block 1) far ahead, naming the victims with huge sequence numbers. Young (no whole-switch window
  // applies with a pin) and older than the victims' World.
  const { S, first, snap } = await forgedSnapshot(W, gid, [A.me, B.me], A.chain.head.height + 5000);
  assert.notEqual(first.hash, F0.pin);
  assert.equal(worldBlock1(new Map(Object.entries(snap.base.seqs))), first.hash);
  let variant = 'snap';
  let answered = 0;
  const stranger = async (url) => {
    const X = await W.stranger('forger', {
      relays: on(url),
      onMessage: (m, Y) => {
        let msg; try { msg = JSON.parse(m.data); } catch { return; }
        if (msg.t !== 'syncReq' || msg.to !== S.land.pub) return;
        answered++;
        const room = rooms.sync(m.land);
        const answer = variant === 'blocks' ? { t: 'blocks', fork: 0, list: [first], more: false, head: { h: 1, hash: first.hash, tick: first.to } }
          : variant === 'snapFirst' ? { ...snap, first } : { ...snap, first: null };
        Y.link.join(room).then(() => Y.link.send(room, JSON.stringify(answer)));
      },
    });
    assert.equal(X.land.pub, S.land.pub);
    return X.link;
  };
  const L = await stranger(OWN);
  await W.until(() => L.stats().relays.some((r) => r.subscribed), 5000, 'subscribed');
  const roster = (b1) => ({ t: 'roster', to: null, head: { h: snap.block.h, hash: snap.block.hash, tick: snap.block.to }, b1, keeper: S.land.pub, lands: [{ land: S.land.pub, tp: S.transport.pub }] });
  // 1. a roster that says its block 1 (the stranger's): dropped at once, nobody asks it anything
  const r0 = { A: A.refused.otherBlock1 || 0, B: B.refused.otherBlock1 || 0 };
  await W.run(L.send(rooms.open, JSON.stringify(roster(first.hash))));
  await W.until(() => (A.refused.otherBlock1 || 0) > r0.A && (B.refused.otherBlock1 || 0) > r0.B, 10000, 'the honest roster of another World refused');
  await W.sleep(1500);
  assert.equal(answered, 0, 'nobody asked the stranger');
  assert.ok(!A.peers.has(S.land.pub) && !B.peers.has(S.land.pub), 'nobody listens to it');
  // 2. a roster that lies (it states the pinned block 1): the victims ask, and refuse what comes
  //    (a snapshot whose state commits another block 1, with or without that block 1, or blocks from another block 1)
  for (const v of ['snap', 'snapFirst', 'blocks']) {
    variant = v;
    const before = answered;
    const ref = { A: A.refused.otherBlock1 || 0, B: B.refused.otherBlock1 || 0 };
    await W.run(L.send(rooms.open, JSON.stringify(roster(F0.pin))));
    await W.until(() => answered >= before + 2, 15000, `both victims asked the stranger (${v})`);
    await W.until(() => (A.refused.otherBlock1 || 0) > ref.A && (B.refused.otherBlock1 || 0) > ref.B, 10000, () => `the answer refused (${v}: A ${JSON.stringify(A.refused)}, B ${JSON.stringify(B.refused)})`);
    for (const n of [A, B]) {
      assert.ok(n.chain.head.height < snap.block.h, `${n.label} (${v}): its chain was not replaced`);
      assert.equal(n.info().block1, F0.pin, `${n.label} (${v}): the pinned block 1 is kept`);
      assert.ok(n.info().land, `${n.label} (${v}): it keeps its land`);
      assert.equal(n.counts.caughtUpBySnapshot || 0, 0);
      assert.equal(n.lastBranch, null, 'no branch switch');
      assert.equal(n.deepFork, null, 'nothing offered by hand (no deepFork for another block 1)');
    }
  }
  await W.oneChain([A, B], { minHeight: A.chain.head.height + 2 });
  await W.until(() => stB.loaded.head && stB.loaded.head.chain.height >= B.chain.head.height - 10, 15000, 'B saved');
  assert.equal(savedBlock1(stB.loaded), F0.pin, 'B\'s store holds the pinned World');
  assert.ok(stB.loaded.head.chain.height < snap.block.h);
  // 3. a fresh node with the pin whose only contact is the stranger (another relay): refused, never founds, never live
  W.net.relay(TWO);
  const L2 = await stranger(TWO);
  await W.until(() => L2.stats().relays.some((r) => r.subscribed), 5000, 'subscribed');
  const F = await W.node('F', { relays: on(TWO), testOnly, pin: F0.pin });
  await W.run(F.start());
  await W.until(() => F._servingUrls(F.links.primary).length > 0, 10000, 'F is served');
  for (const v of ['snap', 'snapFirst', 'blocks']) {
    variant = v;
    const ref = F.refused.otherBlock1 || 0;
    await W.run(L2.send(rooms.open, JSON.stringify(roster(first.hash))));
    await W.until(() => (F.refused.otherBlock1 || 0) > ref, 10000, 'F drops the honest roster of another World');
    if (v === 'blocks') continue;   // a fresh node asks for a snapshot, not for blocks
    const before = answered, ref2 = F.refused.otherBlock1;
    await W.run(L2.send(rooms.open, JSON.stringify(roster(F0.pin))));
    // (a second time, the stranger is asked again only at the retry, 10 s after the last)
    await W.until(() => answered > before && (F.refused.otherBlock1 || 0) > ref2, 25000, () => `F asked the liar and refused its World (${v}: ${JSON.stringify(F.refused)})`);
    assert.equal(F.chain, null, `F (${v}): no chain from another block 1`);
  }
  assert.equal(F.counts.founded, 0);
  assert.notEqual(F.phase, 'live');
  assert.equal(F.counts.synced, 0);
});

simTest('pin: a saved chain of another block 1 is not continued: kept aside in its directory, reported, and the node joins the pinned World as a fresh node', async (W) => {
  const XR = 'wss://x.sim';
  W.net.relay(XR);
  const tmp = tempDir('erafaber-wn-sim-aside-');
  try {
    const keys = await W.keys('X');
    const xdir = path.join(tmp.dir, 'X');
    // X founds a World of its own on one relay and saves it; the pinned World is founded apart on another
    const X = await W.node('X', { relays: on(XR), store: W.trackedStore(dirChainStore(xdir)), land: keys.land, transport: keys.transport });
    await W.run(X.start());
    await W.until(() => hasLand(X) && X.chain.head.height >= 4, 30000, 'X founds its own World');
    await W.run(X.stop());
    const xb1 = dirBlock1(xdir);
    assert.equal(xb1, X.first.hash);
    const F0 = await W.foundAndPin();
    assert.notEqual(F0.pin, xb1);
    const A = await W.node('A', { pin: F0.pin, store: F0.store, land: F0.land, transport: F0.transport, owner: 'Founder' });
    await W.run(A.start());
    await W.until(() => hasLand(A) && A.chain.isKeeper, 30000, 'the pinned World is held');
    // X returns with the pin, on the pinned World's relay
    const X2 = await W.node('X', { store: W.trackedStore(dirChainStore(xdir)), land: keys.land, transport: keys.transport, pin: F0.pin });
    await W.run(X2.start());
    assert.equal(X2.events.setAside.length, 1, 'the saved chain is reported');
    assert.equal(X2.info().setAside.block1, xb1);
    assert.match(X2.info().setAside.why, /another block 1/);
    assert.equal(X2.chain, null, 'not continued: it starts as a fresh node');
    const aside = fs.readdirSync(xdir).filter((f) => f.startsWith('aside-'));
    assert.equal(aside.length, 1, 'kept aside in the directory');
    assert.equal(savedBlock1(dirChainStore(path.join(xdir, aside[0])).loaded), xb1, 'the chain set aside is whole');
    await W.until(() => hasLand(X2), 40000, 'X joins the pinned World and claims a land there');
    assert.equal(X2.counts.founded, 0);
    assert.equal(X2.info().block1, F0.pin);
    await W.oneChain([A, X2], { minHeight: X2.chain.base.height + 2 });
    await W.run(X2.stop());
    assert.equal(dirBlock1(xdir), F0.pin, 'its directory now holds the pinned World');
    // a store that cannot keep a chain aside: its blocks are dropped, never mixed with the World's
    const plain = memoryChainStore();
    await W.run(plain.commit({ head: { text: '{}', chain: { height: 3, seqs: { '~b1': xb1 } }, first: null }, blocks: [{ h: 3 }], checkpoints: [] }));
    delete plain.setAside;
    const Y = await W.node('Y', { store: plain, pin: F0.pin });
    await W.run(Y.start());
    assert.equal(Y.events.setAside.length, 1);
    assert.equal(plain.loaded.blocks.length, 0);
    await W.until(() => live(Y), 40000, 'Y joins as a fresh node');
    assert.equal(Y.info().block1, F0.pin);
  } finally { await W.close(); tmp.remove(); }
});
