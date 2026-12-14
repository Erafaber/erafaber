// The World's node (sim/world-node.js, sim/world-chain.js, scripts/world-node.mjs; delivery
// world-node): several nodes, each in this process with its own relay link, keep ONE World on one
// chain through local relays (scripts/dev-relay.mjs). Contract: docs/plan/stage2.md "The World's
// node". Every wait is on a condition (no sleeps where a condition can be awaited); bounds are
// generous so the tests hold under load. Tests run side by side (each has its own relays).
// "no pin": the rules of a World whose block 1 is not pinned (before the maintainer founds the
// World, and test Worlds); "pin": block 1 pinned (docs/plan/stage2.md "Block 1 is pinned").
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startDevRelay } from '../scripts/dev-relay.mjs';
import { dirChainStore, dirBlock1, nodeKeys, inTempDir } from '../scripts/world-node.mjs';
import { WorldNode, memoryChainStore, worldRooms, worldGenesis, savedBlock1, OPEN_ROOM, WORLD_NODE, TEST_PHASE_FACTS, WAITING_WHY } from '../sim/world-node.js';
import { worldPolicy, worldBlock1, keeperOrder, drawPlot } from '../sim/world-chain.js';
import * as chain from '../sim/chain.js';
import { World } from '../sim/world.js';
import { setRulesVersion } from '../sim/rule-versions.js';
import { RelayLink, relayProvider } from '../client/relay-link.js';
import { newTransportKey } from '../client/relay-crypto.js';
import { SITE } from '../client/site-config.js';
import { CLOUD, RELAY_LIMITS, cloudLimits } from '../cloud/relay-config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAST = { backoffMs: 50, maxBackoffMs: 400, spreadMs: 20, reserveAfterMs: 300, ownSteadyMs: 400, tickMs: 50, connectTimeoutMs: 2000 };
const GENESIS = worldGenesis({ ...SITE.genesis, seed: 7 });   // a test World: never the site's
const TEST = { termBlocks: 5, landIntervalTicks: 10, findWaitMs: 1500, beatMs: 1000, beaconMs: 1500 };
const cleanup = [];
const relaysToClose = [];
// every node and link at once (one by one, 260-odd stops took over 20 s alone and past the 120 s hook
// timeout under the whole suite's load), then the relays
after(async () => {
  const all = cleanup.reverse();
  const relays = new Set(relaysToClose);
  await Promise.allSettled(all.filter((f) => !relays.has(f)).map(async (f) => f()));
  await Promise.allSettled([...relays].map(async (f) => f()));
});

async function until(fn, ms, what) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out after ${ms} ms waiting for ${typeof what === 'function' ? what() : what}`);
    await new Promise((r) => setTimeout(r, 25));
  }
}
// every node of a test connects from 127.0.0.1: the dev relay's per-address open-room budget is raised
async function relay(opts = {}) {
  const r = await startDevRelay({ port: 0, limits: { openBurst: 10000, openPerSecond: 1000 }, ...opts });
  const close = () => r.close();
  cleanup.push(close); relaysToClose.push(close);
  return r;
}
async function landKey() {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']);
  return chain.keySigner(pair);
}
/** A node in this process. keys: reuse a land key / transport key; relays: {own, reserve}. */
async function node(name, { relays, store = memoryChainStore(), land = null, transport = null, testOnly = TEST, bridge = 'keeper', autoClaim = true, timing = FAST, pin = null } = {}) {
  const n = new WorldNode({
    genesis: GENESIS, land: land || await landKey(), transport: transport || await newTransportKey(), name, relays, store, bridge, autoClaim, pin,
    net: { RelayLink, relayProvider, linkLimits: { workBits: 8 }, timing }, testOnly,
  });
  n.label = name;
  n.events = { branch: [], claim: [], deepFork: [], role: [], waiting: [], setAside: [], founded: [], tooFarBehind: [] };
  for (const k of Object.keys(n.events)) n.on(k, (x) => n.events[k].push(x));
  cleanup.push(() => n.stop({ save: false }));
  return n;
}
const live = (n) => n.phase === 'live' && n.chain;
const hashAt = (n, h) => n._hashAt(h);
/** All nodes hold the same block at a common height (>= minHeight); → that height. */
async function oneChain(nodes, { ms = 40000, minHeight = 1, what = 'one chain' } = {}) {
  let h = 0;
  await until(() => {
    if (!nodes.every(live)) return false;
    h = Math.min(...nodes.map((n) => n.chain.head.height));
    if (h < minHeight) return false;
    const x = hashAt(nodes[0], h);
    return x && nodes.every((n) => hashAt(n, h) === x);
  }, ms, `${what} (heights ${nodes.map((n) => `${n.label}:${n.chain?.head.height}`).join(' ')})`);
  for (const n of nodes) assert.equal(n.chain.alarms.length, 0, `${n.label}: no state hash alarm`);
  return h;
}
/** Two followers at the same head have the same world (read in one turn, so nothing runs between). */
async function sameWorld(a, b, ms = 20000) {
  await until(() => {
    if (!live(a) || !live(b) || a.chain.isKeeper || b.chain.isKeeper) return false;
    if (a.chain.head.height !== b.chain.head.height) return false;
    return a.chain.world.stateHash() === b.chain.world.stateHash() && a.chain.world.tickCount === b.chain.head.tick;
  }, ms, `${a.label} and ${b.label} at one height with one state`);
}
/**
 * A stranger's fabricated World (a key never registered on the victims' chain): its own block 1 and a
 * self-consistent snapshot at height `h` that names every victim land with a huge sequence number.
 */
async function forgedSnapshot(gid, victims, h) {
  const S = { land: await landKey(), transport: await newTransportKey() };
  const policy = worldPolicy({ testOnly: { termBlocks: 1000, landIntervalTicks: 10 } });
  const F = await chain.ChainNode.create({ world: new World({ seed: GENESIS.seed }), genesis: GENESIS, policy, keeper: S.land, landSigner: (pub, bytes) => S.land.sign(bytes), makeWorld: () => new World({ seed: GENESIS.seed }) });
  await F.submit(S.land.pub, 'claim', { name: 'EVIL', tp: S.transport.pub });
  while (F.head.height < 3) { F.step(); await F.sealed(); }
  const first = F.blocks[0];
  const seqs = new Map(F.seqs);
  for (const v of victims) seqs.set(v, 2 ** 40);
  const tick = Math.max(F.world.tickCount, Math.floor((Date.now() - GENESIS.t0) / 100) - 50);
  F.world.tickCount = tick;
  const state = await chain.stateDigest(F.world, seqs);
  const body = { v: 1, g: gid, h, prev: 'ab'.repeat(32), from: tick - 10, to: tick, rules: F.versionAt(h), keeper: S.land.pub, cmds: [], state };
  const text = chain.blockText(body);
  const block = { ...body, hash: await chain.sha256Hex(text), sig: await S.land.sign(new TextEncoder().encode(text)) };
  return { S, first, snap: { t: 'snap', block, base: { height: h, tick, seqs: Object.fromEntries(seqs), rules: body.rules, snapshot: JSON.stringify(F.world.snapshot({ secrets: false })) }, blocks: [] } };
}
const keeperOf = (nodes) => nodes.find((n) => live(n) && n.chain.isKeeper);
/**
 * The founding ceremony of a test World: a node with no pin finds nobody and writes block 1, runs to
 * `minHeight` and stops (saving its chain). → its store and keys, and the pin: the hash of its block 1.
 */
async function foundAndPin(relays, { label = 'Founder', store = memoryChainStore(), minHeight = 4, testOnly = TEST } = {}) {
  const F = await node(label, { relays, store, testOnly });
  await F.start();
  await until(() => hasLand(F) && F.chain.head.height >= minHeight, 30000, `${label} founds`);
  assert.equal(F.events.founded.length, 1, 'the founder is told it founded, with the hash of block 1');
  const pin = F.events.founded[0].block1;
  assert.equal(pin, F.first.hash);
  assert.equal(F.info().block1, pin);
  assert.equal(worldBlock1(F.chain.seqs), pin, 'the chain state commits to block 1 from block 2 on');
  await F.stop();
  assert.equal(savedBlock1(store.loaded), pin);
  return { store, land: F.land, transport: F.transport, pin, head: { h: F.chain.head.height, hash: F.chain.head.hash, tick: F.chain.head.tick } };
}
const hasLand = (n) => live(n) && !!n.chain.world.getPlayerByPub(n.me) && n.info().land !== null;
const rndHex = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
/**
 * What a registered land that lies can make with its own key: a fabricated snapshot for victim `v` that
 * states the pin and holds together (block S signed by the liar, the state digest right): the victim's
 * own world with every other land renamed, every land but the liar unregistered, the liar the keeper,
 * sequence numbers + 1000, five blocks ahead, and `kept` (the liar says it keeps none of v's blocks).
 */
async function liarSnapshot(L, v) {
  const c = v.chain;
  const h = c.head.height + 5;
  const world = new World({ seed: GENESIS.seed });
  world.loadState(JSON.parse(JSON.stringify(c.world.snapshot({ secrets: false }))));
  for (const p of world.players.values()) if (p.pub && p.pub !== L.me) p.name = 'PWNED';
  const seqs = new Map(c.seqs);
  for (const k of [...seqs.keys()]) if (k.startsWith('~tp:') && k !== `~tp:${L.me}`) seqs.delete(k);
  seqs.set('~w', { ...seqs.get('~w'), keeper: L.me, term: h, pool: [L.me] });
  for (const [k, x] of seqs) if (/^[0-9a-f]{64}$/.test(k)) seqs.set(k, x + 1000);
  const tick = c.world.tickCount + 40;
  world.tickCount = tick;
  const text = JSON.stringify(world.snapshot({ secrets: false }));
  const w2 = new World({ seed: GENESIS.seed });
  w2.loadState(JSON.parse(text));
  setRulesVersion(w2, c.versionAt(h));
  const state = await chain.stateDigest(w2, seqs);
  const body = { v: 1, g: L.gid, h, prev: rndHex(), from: tick - 10, to: tick, rules: c.versionAt(h), keeper: L.me, cmds: [], state };
  const bt = chain.blockText(body);
  const block = { ...body, hash: await chain.sha256Hex(bt), sig: await L.land.sign(new TextEncoder().encode(bt)) };
  return { t: 'snap', block, base: { height: h, tick, seqs: Object.fromEntries(seqs), rules: body.rules, snapshot: text }, blocks: [], first: null, kept: h };
}
/**
 * Turns node `L` (a registered land) into a liar: it stops running (no real block), publishes every
 * 0.4 s a block it signs that follows nothing the victims hold (two above their head, a made-up prev:
 * a "gap") and answers every request for blocks with liarSnapshot. → {answered, stop()}
 */
function turnLiar(L, victims) {
  L.timers.clearInterval(L.pulse);
  const rooms = worldRooms(L.gid);
  const st = { answered: 0 };
  const byLand = new Map(victims.map((v) => [v.me, v]));
  L._onRequest = (msg, from) => {
    const v = byLand.get(from.land);
    if (!v || !live(v) || (msg.to !== L.me && msg.to !== null)) return;
    liarSnapshot(L, v).then((snap) => { st.answered++; return L._sendTo(from.land, snap); }).catch(() => {});
  };
  const timer = setInterval(async () => {
    const vs = victims.filter(live);
    if (!vs.length) return;
    const top = Math.max(...vs.map((v) => v.chain.head.height));
    const tick = Math.max(...vs.map((v) => v.chain.world.tickCount)) + 20;
    const body = { v: 1, g: L.gid, h: top + 2, prev: rndHex(), from: tick, to: tick + 10, rules: vs[0].chain.versionAt(top + 2), keeper: L.me, cmds: [], state: rndHex() };
    const bt = chain.blockText(body);
    const b = { ...body, hash: await chain.sha256Hex(bt), sig: await L.land.sign(new TextEncoder().encode(bt)) };
    L.links.primary?.send(rooms.main, JSON.stringify({ t: 'block', b })).catch(() => {});
  }, 400);
  st.stop = () => clearInterval(timer);
  cleanup.push(st.stop);
  return st;
}
/**
 * A registered land that lies to nodes that hold a chain: every request for blocks after a locator is
 * answered `notKept` (it says it keeps none of their blocks, whatever it holds), followed (snapshot: true)
 * by a snapshot it fabricates (liarSnapshot), unasked. Requests without a locator (new nodes) are
 * answered as before.
 * → {notKept, snaps}
 */
function liesNotKept(L, { snapshot = true } = {}) {
  const st = { notKept: 0, snaps: 0 };
  const orig = L._onRequest.bind(L);
  L._onRequest = (msg, from) => {
    if (!Array.isArray(msg.loc) || !live(L) || (msg.to !== L.me && !(msg.to === null && L.chain.isKeeper))) return orig(msg, from);
    const c = L.chain;
    st.notKept++;
    L._nack(from.land, { re: 'blocks', why: 'notKept', kept: c.head.height, head: { h: c.head.height, hash: c.head.hash, tick: c.head.tick }, b1: L._block1(), block: null });
    if (snapshot) liarSnapshot(L, { chain: c }).then((snap) => { st.snaps++; return L._sendTo(from.land, snap); }).catch(() => {});
  };
  return st;
}

/**
 * `n` stranger keys (never registered on any chain) that each send, every `everyMs`, a roster of the pinned
 * World with a head far above any (the pin is public: anyone can state it), staggered so one arrives every
 * everyMs / n. notKept: each also answers every request for blocks or a snapshot addressed to it with a
 * `notKept` (it keeps none of the asker's blocks; anyone can sign one). → {sent, asked, nacks, keys, stop()}
 */
async function strangerRosters(R, pin, n, everyMs, { notKept = false } = {}) {
  const gid = await chain.genesisId(GENESIS), rooms = worldRooms(gid);
  const st = { sent: 0, asked: 0, nacks: 0, keys: [], timers: [] };
  for (let i = 0; i < n; i++) {
    const S = { land: await landKey(), transport: await newTransportKey() };
    st.keys.push(S.land.pub);
    const onMessage = async (m) => {
      let msg;
      try { msg = JSON.parse(typeof m.data === 'string' ? m.data : new TextDecoder().decode(m.data)); } catch { return; }
      if (!((msg.t === 'syncReq' || msg.t === 'need') && msg.to === S.land.pub)) return;
      st.asked++;
      if (!notKept) return;
      const room = rooms.sync(m.land);
      await L.join(room);
      st.nacks++;
      L.send(room, JSON.stringify({ t: 'nack', re: 'blocks', why: 'notKept', kept: 9000000, head: { h: 9000000 + st.sent, hash: rndHex(), tick: 1 }, b1: pin, block: null })).catch(() => {});
    };
    const L = new RelayLink({ provider: relayProvider({ own: [R.url], timing: FAST }), genesis: gid, land: S.land, transport: S.transport, accept: [], limits: { workBits: 8 }, onMessage });
    cleanup.push(() => L.close());
    await L.join(rooms.main); await L.join(rooms.open, { open: true });
    await until(() => L.stats().relays.some((r) => r.subscribed), 5000, 'the stranger is subscribed');
    const send = () => { st.sent++; L.send(rooms.open, JSON.stringify({ t: 'roster', to: null, head: { h: 9000000 + st.sent, hash: rndHex(), tick: 1 }, b1: pin, keeper: S.land.pub, lands: [] })).catch(() => {}); };
    st.timers.push(setTimeout(() => { send(); st.timers.push(setInterval(send, everyMs)); }, Math.floor((i * everyMs) / n)));
  }
  st.stop = () => { for (const x of st.timers) clearInterval(x); };
  cleanup.push(st.stop);
  return st;
}
/**
 * The sole holder of a sleeping pinned World returns while `keys` stranger keys send rosters above its head
 * every second: they hold it for BACK_HOLD_MS (holdMs) after the first evidence at most, then it takes
 * over, signs, and a newcomer syncs and gets a land.
 */
async function wakesDespiteStrangers(t, keys) {
  const R = await relay();
  const relays = { own: [R.url], reserve: [] };
  const holdMs = 5000;
  const testOnly = { ...TEST, holdMs };
  const W = await foundAndPin(relays, { testOnly });
  const spam = await strangerRosters(R, W.pin, keys, 1000);
  await until(() => spam.sent >= keys, 5000, 'the strangers send');
  const A = await node('A', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
  await A.start();
  await until(() => A.info().behind, 10000, 'A hears the strangers');
  const first = A.back.firstEvidenceAt;
  assert.equal(A._catchingUp(), true, 'held at first: the rosters are evidence');
  await assert.rejects(A.submit('beat', {}), /catching up/);
  await until(() => A.chain.isKeeper, holdMs + 20000, () => `A takes over (${JSON.stringify(A.info().behind)})`);
  const took = Date.now() - first;
  const sentBy = spam.sent;
  t.diagnostic(`${keys} stranger key(s): takeover ${took} ms after the first evidence (hold ${holdMs} ms); ${sentBy} rosters sent`);
  assert.ok(took >= holdMs, `held for the hold (${took} ms)`);
  assert.ok(took <= holdMs + 3 * WORLD_NODE.SILENCE_MS, `within the bound: ${took} ms`);
  assert.ok(sentBy >= keys * Math.floor(holdMs / 1000), 'the strangers kept sending all along');
  assert.equal(A._catchingUp(), false);
  await A.submit('beat', {});
  const N = await node('N', { relays, testOnly, pin: W.pin });
  await N.start();
  await until(() => hasLand(N), 60000, () => `the newcomer syncs and claims (${N.phase} ${JSON.stringify(N.refused)})`);
  await oneChain([A, N], { minHeight: A.chain.head.height + 2 });
  assert.ok(spam.sent > sentBy, 'still under the strangers\' rosters');
  assert.equal(N.info().block1, W.pin);
  assert.equal(N.counts.synced, 1);
  assert.equal(hashAt(A, W.head.h), W.head.hash, 'the World continues from the holder\'s chain');
  assert.equal(A.counts.startedOver, 0);
  assert.equal(A.events.setAside.length, 0);
  assert.equal(A.returner, false, 'back in the World: another land acts in the World it keeps');
  spam.stop();
}

describe('the World\'s node', { concurrency: 4 }, () => {
  test('rules: the keeper rotation by lot, the land draw from the keeper\'s signature, the open room, test speed-ups only in code', async () => {
    const P = worldPolicy();
    assert.equal(P.rules.TERM_BLOCKS, 60);
    assert.equal(P.rules.LAND_INTERVAL_TICKS, 6000);
    assert.equal(P.rules.MAX_LANDS, 24);
    assert.throws(() => worldPolicy({ testOnly: { termBlocks: 1 } }), /termBlocks/);
    assert.equal(worldPolicy({ testOnly: { termBlocks: 5 } }).rules.TERM_BLOCKS, 5);
    // the order of the next keepers depends on the seed, is a permutation, and is the same everywhere
    const pool = ['a', 'b', 'c', 'd'].map((x) => x.repeat(64));
    const o1 = keeperOrder(pool, '1'.repeat(64)), o2 = keeperOrder(pool, '2'.repeat(64));
    assert.deepEqual([...o1].sort(), pool);
    assert.deepEqual(keeperOrder([...pool].reverse(), '1'.repeat(64)), o1);
    assert.notDeepEqual(o1, o2);
    // the plot: deterministic from the draw signature, always a free plot that is not the crater
    const w = new World({ seed: 7 });
    const seen = new Set();
    for (let i = 0; i < 64; i++) { const p = drawPlot(w, i.toString(16).padStart(128, '0')); assert.ok(p >= 0 && p !== 12); seen.add(p); }
    assert.ok(seen.size > 12, 'the draw spreads over the plots');
    // keeperOk: anyone in an empty World; afterwards any registered land (the lot is enforced by the
    // honest nodes and by the branch rule's rank, not by validity: a keeper's silence cannot be proven)
    const K = 'a'.repeat(64), L = 'b'.repeat(64);
    const seqs = new Map();
    assert.equal(P.keeperOk(K, 1, seqs), true);
    seqs.set(`~tp:${K}`, 'c'.repeat(64)); seqs.set(`~tp:${L}`, 'd'.repeat(64));
    seqs.set('~w', { keeper: K, term: 1, seed: 'e'.repeat(64), pool: [K, L], lastClaim: 0 });
    assert.equal(P.keeperOk('f'.repeat(64), 2, seqs), false, 'not a land');
    assert.equal(P.keeperOk(K, 60, seqs), true, 'within its term');
    assert.equal(P.keeperOk(L, 30, seqs), true, 'a takeover (the chain cannot tell silence from a lie)');
    assert.equal(P.keeperOk(K, 61, seqs), true, 'past its term: valid (it may be the only one there)');
    const st = seqs.get('~w');
    const succ = keeperOrder([K, L], 'e'.repeat(64))[0];
    assert.equal(P.rank(st, K, 30), -1, 'the keeper within its term ranks first');
    assert.equal(P.rank(st, succ, 61), 0, 'then the drawn successor');
    // a seed for which the lot does not draw the keeper again: the keeper past its term ranks last
    let seed = 0;
    while (keeperOrder([K, L], seed.toString(16).padStart(64, '0'))[0] === K) seed++;
    const st2 = { ...st, seed: seed.toString(16).padStart(64, '0') };
    assert.equal(P.rank(st2, L, 61), 0);
    assert.ok(P.rank(st2, K, 61) > P.rank(st2, L, 61), 'the keeper past its term without the lot: last');
    const blk = (keeper, to, hash) => ({ keeper, to, hash, cmds: [] });
    const ctx = { nowMs: Date.now(), t0: GENESIS.t0, lands: [], rankOf: (k) => P.rank(st2, k, 61) };
    assert.equal(chain.chooseBranch([blk(K, 900, '0'.repeat(64))], [blk(L, 100, 'f'.repeat(64))], ctx), 'b', 'at equal activity the lower rank wins over ticks and hashes');
    // the open room is named in the site configuration, "{genesis}" filled in by the relay and the tabs
    assert.deepEqual(SITE.relayOpenRooms, [OPEN_ROOM]);
    // the pin of block 1 sits in the site configuration: null until the World is founded, then a hash
    assert.ok('worldBlock1' in SITE && (SITE.worldBlock1 === null || /^[0-9a-f]{64}$/.test(SITE.worldBlock1)));
    await assert.rejects(async () => node('bad', { relays: { own: ['ws://127.0.0.1:9'], reserve: [] }, pin: 'nope' }), /pin is the hash of block 1/);
    const gid = await chain.genesisId(GENESIS);
    assert.equal(worldRooms(gid).open, `erafaber:world:${gid}:open`);
    assert.ok(TEST_PHASE_FACTS.length >= 4);
    // the runner: test speed-ups never on the site's World, its directory only in the temp dir
    assert.ok(inTempDir(path.join(os.tmpdir(), 'x', 'y')));
    assert.ok(!inTempDir(ROOT));
    const r = await new Promise((resolve) => {
      const p = spawn(process.execPath, [path.join(ROOT, 'scripts/world-node.mjs'), '--relay', 'ws://127.0.0.1:9', '--dir', path.join(os.tmpdir(), `wn-${process.pid}-x`), '--test-term-blocks', '5', '--test-seed', String(SITE.genesis.seed)], { stdio: ['ignore', 'pipe', 'pipe'] });
      let err = '';
      p.stderr.on('data', (d) => { err += d; });
      p.on('close', (code) => resolve({ code, err }));
    });
    assert.equal(r.code, 2);
    assert.match(r.err, /never run on the site's World/);
    const r2 = await new Promise((resolve) => {
      const p = spawn(process.execPath, [path.join(ROOT, 'scripts/world-node.mjs'), '--relay', 'ws://127.0.0.1:9', '--dir', ROOT], { stdio: ['ignore', 'pipe', 'pipe'] });
      let err = '';
      p.stderr.on('data', (d) => { err += d; });
      p.on('close', (code) => resolve({ code, err }));
    });
    assert.equal(r2.code, 2);
    assert.match(r2.err, /inside the OS temp directory/);
    // the cloud relay fits 24 lands and watchers behind one address
    assert.ok(CLOUD.maxConnectionsPerSource >= 24 + 8);
    assert.ok(CLOUD.maxConnectionsPerPrefix >= CLOUD.maxConnectionsPerSource);
    assert.ok(cloudLimits({ genesis: 'a'.repeat(64), bits: 21 }).maxFilterValues >= 24 + 64 + 1 + 8, 'a subscription lists every land, the keys heard in rosters, its own, and its rooms');
    assert.ok(RELAY_LIMITS.maxFilterValues >= 128);
  });

  test('no pin: start: nobody there writes block 1; three nodes that start together end on one chain, each with a land', async () => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const ns = await Promise.all(['A', 'B', 'C'].map((x) => node(x, { relays })));
    for (const n of ns) n.on('block', (b) => { if (b.h === 1 && b.keeper === n.me && !n.firstFounded) n.firstFounded = b.hash; });
    await Promise.all(ns.map((n) => n.start()));
    await until(() => ns.every(hasLand), 60000, 'three lands');
    await oneChain(ns, { minHeight: 3 });
    // a node whose World lost claims a land again in the one that won: three lands in ONE World
    await until(() => ns.every(hasLand) && new Set(ns.map((n) => n.first?.hash)).size === 1 && ns.every((n) => n.info().lands.taken === 3), 60000,
      () => `three lands in one World (${ns.map((n) => `${n.label}:${n.first?.hash.slice(0, 6)}/${n.info().lands.taken}`).join(' ')})`);
    await oneChain(ns, { minHeight: Math.max(...ns.map((n) => n.chain.head.height)) });
    const founders = ns.filter((n) => n.counts.founded > 0);
    assert.ok(founders.length >= 1);
    // every World but one was given up by its founder, who was told what it lost (a node that had
    // joined a World that then lost was told too); the founder of the World that won gave up nothing
    const final = ns[0].first.hash;
    const losers = founders.filter((n) => n.firstFounded !== final);
    assert.equal(losers.length, founders.length - 1, `one World won (founded ${founders.map((n) => n.label)}, block 1 of each ${founders.map((n) => n.firstFounded?.slice(0, 6))}, won ${final.slice(0, 6)})`);
    for (const n of losers) assert.ok(n.events.branch.some((b) => b.forkHeight === 0), `${n.label}: its World lost, and it was told`);
    for (const b of ns.flatMap((n) => n.events.branch.filter((x) => x.forkHeight === 0))) assert.ok(b.lostBlocks >= 1 && b.lostTicks >= 1);
    const plots = ns.map((n) => n.info().land.plotId);
    assert.equal(new Set(plots).size, 3, 'three different plots');
    assert.ok(ns.every((n) => n.info().lands.taken === 3));
    await sameWorld(...ns.filter((n) => !n.chain.isKeeper).slice(0, 2));
  });

  test('no pin: a lone node that started its own World joins the older one when it meets it, and says it lost its branch', async () => {
    const R1 = await relay(), R2 = await relay();
    const testOnly = { ...TEST, closeTicks: 10 };
    const A = await node('A', { relays: { own: [R1.url], reserve: [] }, testOnly });
    await A.start();
    await until(() => hasLand(A) && A.chain.head.height >= 4, 30000, 'the World runs');
    // L cannot hear the World (another relay): nobody is there for it, it writes block 1 of a second branch
    const L = await node('L', { relays: { own: [R2.url], reserve: [] }, testOnly });
    await L.start();
    await until(() => hasLand(L) && L.chain.head.height >= 2, 30000, 'the lone World runs');
    assert.equal(L.counts.founded, 1);
    assert.ok(A.chain.world.tickCount > L.chain.world.tickCount + 10, 'the World is older');
    await L.setRelays({ own: [R1.url], reserve: [] });
    await until(() => L.events.branch.length > 0, 30000, 'L gives up its branch');
    const b = L.events.branch[0];
    assert.equal(b.forkHeight, 0, 'the branches part at the genesis');
    assert.ok(b.lostBlocks >= 2);
    assert.equal(A.events.branch.length, 0, 'the older World keeps its chain');
    await until(() => hasLand(L), 30000, 'L claims a land in the World');
    await oneChain([A, L], { minHeight: 6 });
  });

  test('keeper rotation over several terms with commands in flight: every command applied exactly once', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const A = await node('A', { relays });
    await A.start();
    await until(() => hasLand(A), 20000, 'A founds');
    const B = await node('B', { relays }), C = await node('C', { relays });
    await Promise.all([B.start(), C.start()]);
    await until(() => [A, B, C].every(hasLand), 40000, 'three lands');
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
        await new Promise((r) => setTimeout(r, 120));
      }
    });
    await until(() => {
      const ks = new Set(A.keeperLog.filter((k) => k.h > startH).map((k) => k.keeper));
      return A.chain.head.height >= startH + 4 * TEST.termBlocks && ks.size >= 2;
    }, 60000, 'four terms and two keepers');
    go = false;
    await Promise.all(pumps);
    // every command sent is in a block once the last ones have had time to arrive
    const all = () => {
      const got = new Map();
      for (const b of A.chain.blocks) for (const e of b.cmds) if (e.c) {
        const k = `${e.c.land}:${e.c.seq}`;
        got.set(k, (got.get(k) || 0) + 1);
      }
      return got;
    };
    await until(() => { const got = all(); return [...sent].every(([n, seqs]) => seqs.every((s) => got.has(`${n.me}:${s}`))); }, 30000, 'every command in a block');
    const got = all();
    assert.ok([...got.values()].every((x) => x === 1), 'no command twice');
    const total = [...sent.values()].reduce((k, s) => k + s.length, 0);
    assert.ok(total > 60, `${total} commands`);
    const keepers = A.chain.blocks.filter((b) => b.h > startH).map((b) => b.keeper);
    const changes = keepers.filter((k, i) => i > 0 && k !== keepers[i - 1]).length;
    assert.ok(changes >= 1, 'the role passed');
    t.diagnostic(`${total} commands, ${changes} keeper changes over ${keepers.length} blocks`);
    // no keeper ever signed past its term unless the lot drew it again (every block passed checkBlock at A)
    await oneChain([A, B, C], { minHeight: startH + 4 * TEST.termBlocks });
  });

  test('a killed keeper is replaced within the bound: 3 s of silence, plus a second per rank', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const A = await node('A', { relays, testOnly: { ...TEST, termBlocks: 1000 } });
    await A.start();
    await until(() => hasLand(A), 20000, 'A founds');
    const B = await node('B', { relays, testOnly: { ...TEST, termBlocks: 1000 } }), C = await node('C', { relays, testOnly: { ...TEST, termBlocks: 1000 } });
    await Promise.all([B.start(), C.start()]);
    await until(() => [A, B, C].every(hasLand), 40000, 'three lands');
    const K = keeperOf([A, B, C]);
    const rest = [A, B, C].filter((n) => n !== K);
    await oneChain([A, B, C], { minHeight: 3 });
    // the keeper's process dies: no handover, nothing more published
    let lastSeen = 0;
    const offs = rest.map((n) => { const f = (b) => { if (b.keeper === K.me) lastSeen = Date.now(); }; n.on('block', f); return () => n.off('block', f); });
    await until(() => lastSeen > 0, 5000, 'a block of the keeper');
    const before = rest[0].policy.state(rest[0].chain.seqs);   // the term the takeover happens in
    await K.stop({ abrupt: true });
    const killedAt = Date.now();
    const first = await until(() => {
      for (const n of rest) for (const b of n.chain.blocks.slice(-5)) if (b.keeper !== K.me) return { b, at: Date.now(), by: b.keeper };
      return null;
    }, 20000, 'a new keeper');
    offs.forEach((f) => f());
    const silent = first.at - lastSeen;
    // the taker's place in the term the takeover happened in (lands that claimed after the term began come after its pool)
    const rank = rest.find((n) => n.me === first.by)._rank(before, K.me);
    assert.ok(rank >= 0 && rank < 3);
    assert.ok(silent >= WORLD_NODE.SILENCE_MS - 300, `taken over after ${silent} ms of silence, not before 3 s`);
    assert.ok(silent <= WORLD_NODE.SILENCE_MS + rank * WORLD_NODE.RANK_STEP_MS + 2500, `taken over ${silent} ms after the keeper's last block (rank ${rank})`);
    assert.ok(first.at - killedAt < 10000);
    t.diagnostic(`takeover: ${silent} ms after the silent keeper's last block, rank ${rank}`);
    await oneChain(rest, { minHeight: first.b.h + 2 });
  });

  test('a newcomer downloads a snapshot from any land, follows, and claims while others play; spectators are told why and when', async () => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const A = await node('A', { relays });
    await A.start();
    await until(() => hasLand(A), 20000, 'A founds');
    const B = await node('B', { relays });
    await B.start();
    await until(() => hasLand(B), 30000, 'B claims');
    let go = true;
    const pumps = [A, B].map(async (n) => { while (go) { if (live(n)) await n.submit('touch', {}).catch(() => {}); await new Promise((r) => setTimeout(r, 150)); } });
    const N = await node('N', { relays });
    await N.start();
    await until(() => N.phase === 'live', 30000, 'the newcomer synced');
    assert.equal(N.counts.synced, 1);
    assert.ok(N.chain.base.height >= 1, 'it started from a snapshot, not from block 1');
    await until(() => hasLand(N), 30000, 'the newcomer claims a land');
    go = false;
    await Promise.all(pumps);
    await oneChain([A, B, N], { minHeight: N.chain.base.height + 3 });
    const followers = [A, B, N].filter((n) => !n.chain.isKeeper);
    await sameWorld(followers[0], followers[1]);
    // a World whose next land opens later: a newcomer watches and is told when
    const R2 = await relay();
    const slow = { ...TEST, landIntervalTicks: 6000 };
    const P = await node('P', { relays: { own: [R2.url], reserve: [] }, testOnly: slow });
    await P.start();
    await until(() => hasLand(P), 20000, 'P founds');
    const W = await node('W', { relays: { own: [R2.url], reserve: [] }, testOnly: slow });
    await W.start();
    await until(() => live(W) && W.info().spectator?.code === 'wait', 30000, 'a spectator that waits');
    const i = W.info();
    assert.equal(i.role, 'spectator');
    assert.equal(i.spectator.nextAt, 6000);
    assert.ok(i.spectator.inMs > 0 && i.nextLand.tick === 6000);
    assert.equal(i.land, null);
  });

  test('the 25th claimant is a spectator: the World is full', async () => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, landIntervalTicks: 1, termBlocks: 1000 };
    const A = await node('A', { relays, testOnly });
    await A.start();
    await until(() => hasLand(A), 20000, 'A founds');
    // 23 more lands, each claim signed by its own key, handed to the keeper one tick apart
    const gid = A.gid;
    for (let i = 0; i < 23; i++) {
      const k = await landKey();
      const tp = (await newTransportKey()).pub;
      const last = A.policy.state(A.chain.seqs).lastClaim;
      await until(() => A.chain.world.tickCount > last, 5000, 'the next tick');
      const t0 = A.chain.world.tickCount;
      const c = { v: 1, g: gid, land: k.pub, seq: 1, tk: t0, k: 'claim', a: { name: `L${i}`, tp } };
      const signed = await chain.signCommand(c, k.sign);
      assert.equal(await A.chain.receiveCommand(signed), true);
      await until(() => A.chain.world.getPlayerByPub(k.pub), 10000, `land ${i + 2}`);
    }
    assert.equal(A.info().lands.taken, 24);
    assert.equal(A.info().full, true);
    // the keeper's subscription lists every land's transport key: within the cloud relay's bound
    await until(() => A.links.primary._filters()[0].authors.length >= 24, 10000, 'every land listened to');
    for (const f of A.links.primary._filters()) for (const v of Object.values(f)) if (Array.isArray(v)) assert.ok(v.length <= cloudLimits({ genesis: A.gid, bits: 21 }).maxFilterValues, `${v.length} values`);
    const Z = await node('Z', { relays, testOnly });
    await Z.start();
    await until(() => live(Z) && Z.info().spectator?.code === 'full', 30000, 'a spectator of a full World');
    assert.equal(Z.info().role, 'spectator');
    assert.match(Z.info().spectator.why, /full/);
    // a claim that reaches the keeper anyway is not taken
    const c = { v: 1, g: gid, land: Z.me, seq: 99, tk: A.chain.world.tickCount, k: 'claim', a: { name: 'Z', tp: Z.transport.pub } };
    A._onClaim({ c, s: (await chain.signCommand(c, Z.land.sign)).s }, { land: Z.me });
    assert.ok(A.refused['claim:full'] >= 1);
    await oneChain([A, Z], { minHeight: 3 });
  });

  test('sleep and wake: all leave, one returns and continues from the same head; a returning node catches up; an owner with its key gets its land back', async () => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-wn-test-'));
    cleanup.push(() => fs.rmSync(tmp, { recursive: true, force: true }));
    const keys = {};
    for (const x of ['A', 'B', 'C']) keys[x] = await nodeKeys(path.join(tmp, x, 'world-node-key.json'));
    const mk = (x, extra = {}) => node(x, { relays, store: dirChainStore(path.join(tmp, x)), land: keys[x].land, transport: keys[x].transport, ...extra });
    let A = await mk('A');
    await A.start();
    await until(() => hasLand(A), 20000, 'A founds');
    let B = await mk('B'), C = await mk('C');
    await Promise.all([B.start(), C.start()]);
    await until(() => [A, B, C].every(hasLand), 40000, 'three lands');
    await oneChain([A, B, C], { minHeight: 8 });
    const plotC = C.info().land.plotId;
    // everyone leaves: the followers first, then the keeper (it publishes and saves its last block)
    const K = keeperOf([A, B, C]);
    const followers = [A, B, C].filter((n) => n !== K);
    for (const n of followers) await n.stop();
    const followerHead = Math.max(...followers.map((n) => n.chain.head.height));
    await K.stop();
    const head = { h: K.chain.head.height, hash: K.chain.head.hash, tick: K.chain.head.tick };
    assert.ok(head.h >= followerHead);
    // the World sleeps: no node, no block. The keeper's node returns alone and continues from its head
    const name = K.label;
    const K2 = await mk(name);
    await K2.start();
    assert.equal(K2.chain.head.height, head.h, 'restored at the same head');
    assert.equal(K2.chain.head.hash, head.hash);
    await until(() => K2.chain.isKeeper && K2.chain.head.height > head.h, 30000, 'the returning node keeps the World');
    const next = K2.chain.blocks.find((b) => b.h === head.h + 1);
    assert.equal(next.prev, head.hash, 'the next block follows the saved head');
    assert.equal(next.from, head.tick, 'no tick lost or made up while the World slept');
    // a node that was away catches up from its saved chain
    const F = followers[0];
    const F2 = await mk(F.label);
    await F2.start();
    assert.ok(F2.chain.head.height < K2.chain.head.height);
    await oneChain([K2, F2], { minHeight: K2.chain.head.height + 1 });
    assert.equal(F2.counts.synced, 0, 'from its own chain, no snapshot');
    // an owner who lost its storage but kept its land key gets its land back (a new transport key)
    const O = followers[1];
    const O2 = await node(O.label, { relays, land: keys[O.label].land });
    await O2.start();
    await until(() => live(O2) && O2._tpOk(), 40000, 'the land registers its new transport key');
    assert.equal(O2.info().land.plotId, (O === C ? plotC : O.info().land.plotId));
    assert.equal(O2.info().role === 'follower' || O2.info().role === 'keeper', true);
    await O2.submit('touch', {});
    await oneChain([K2, F2, O2], { minHeight: O2.chain.head.height + 2 });
  });

  test('a split (two relays) heals to one chain: the side with fewer of the older lands loses its last minutes', async (t) => {
    const R1 = await relay(), R2 = await relay();
    const on1 = { own: [R1.url], reserve: [] }, on2 = { own: [R2.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000 };
    const ns = [];
    const A = await node('A', { relays: on1, testOnly });
    await A.start();
    await until(() => hasLand(A), 20000, 'A founds');
    ns.push(A);
    for (const x of ['B', 'C', 'D', 'E']) {
      const n = await node(x, { relays: on1, testOnly });
      await n.start();
      await until(() => hasLand(n), 30000, `${x} claims`);
      ns.push(n);
    }
    const h0 = await oneChain(ns, { minHeight: 5 });
    // D and E move to another relay: two sides, both keep going (the far side takes over after the silence)
    const K = keeperOf(ns);
    const far = ns.filter((n) => n !== K).slice(-2);
    const near = ns.filter((n) => !far.includes(n));
    for (const n of far) await n.setRelays(on2);
    await until(() => far.some((n) => n.chain.isKeeper) && far.every((n) => n.chain.head.height > h0 + 6), 30000, 'the far side keeps its own branch');
    await until(() => near.every((n) => n.chain.head.height > h0 + 6), 30000, 'the near side goes on');
    const farHash = far[0].chain.head.hash;
    assert.notEqual(hashAt(near[0], far[0].chain.head.height), farHash, 'two branches');
    // they meet again
    for (const n of far) await n.setRelays(on1);
    await until(() => far.every((n) => n.events.branch.length > 0), 40000, 'the far side moves to the near side\'s branch');
    for (const n of far) {
      const b = n.events.branch[0];
      assert.equal(b.whole, false);
      assert.ok(b.forkHeight >= h0 - 1, `forked at ${b.forkHeight}`);
      assert.ok(b.lostTicks > 0 && b.lostBlocks > 0, 'it lost its last seconds');
      t.diagnostic(`${n.label} lost ${b.lostSeconds} s (${b.lostBlocks} blocks, ${b.lostOwnCommands} own commands)`);
    }
    assert.ok(near.every((n) => n.events.branch.length === 0), 'the side with more of the older lands keeps its chain');
    await oneChain(ns, { minHeight: Math.max(...ns.map((n) => n.chain.head.height)) });
    const fl = ns.filter((n) => !n.chain.isKeeper);
    await sameWorld(fl[0], fl[1]);
  });

  test('a node the own relay refuses is on the reserve: the keeper bridges, it stays in the World; the bridge\'s traffic is measured', async (t) => {
    const own = await relay(), reserve = await relay();
    const dead = 'ws://127.0.0.1:9';
    const testOnly = { ...TEST, termBlocks: 1000 };
    const A = await node('A', { relays: { own: [own.url], reserve: [reserve.url] }, testOnly });
    await A.start();
    await until(() => hasLand(A), 30000, 'A founds');
    await until(() => A.links.reserve, 10000, 'the keeper bridges to the reserve');
    const B = await node('B', { relays: { own: [own.url], reserve: [reserve.url] }, testOnly });
    await B.start();
    await until(() => hasLand(B), 30000, 'B claims');
    assert.equal(B.links.reserve, null, 'a follower on the own relay does not use the reserve');
    // P cannot reach the own relay: its link moves to the reserve, where only the keeper's bridge is
    const P = await node('P', { relays: { own: [dead], reserve: [reserve.url] }, testOnly });
    await P.start();
    await until(() => hasLand(P), 40000, 'P claims through the bridge');
    assert.equal(P.info().via.primary, 'reserve');
    await P.submit('touch', {});
    await oneChain([A, B, P], { minHeight: P.chain.head.height + 2 });
    // the bridge's cost: what the keeper publishes on the reserve, over 5 s
    const s0 = A.links.reserve.stats().counts;
    const t0 = Date.now();
    await until(() => Date.now() - t0 >= 5000, 6000, '5 s');
    const s1 = A.links.reserve.stats().counts;
    const perS = { events: (s1.sentEvents - s0.sentEvents) / 5, chars: (s1.sentChars - s0.sentChars) / 5 };
    assert.ok(perS.events > 0.5 && perS.events < 10, `bridge: ${JSON.stringify(perS)}`);
    assert.ok(perS.chars < 20000);
    t.diagnostic(`bridge traffic: ${perS.events.toFixed(1)} events/s, ${Math.round(perS.chars)} chars/s`);
  });

  test('forged, oversized, replayed and out-of-window messages from a stranger and from a known land are refused cheaply', async () => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000 };
    const A = await node('A', { relays, testOnly });
    await A.start();
    await until(() => hasLand(A), 20000, 'A founds');
    const B = await node('B', { relays, testOnly });
    await B.start();
    await until(() => hasLand(B), 30000, 'B claims');
    await oneChain([A, B], { minHeight: 3 });
    const rooms = worldRooms(A.gid);
    // a raw link for the known land B (its own keys), and one for a stranger
    const raw = async (land, transport, accept) => {
      const l = new RelayLink({ provider: relayProvider({ own: [R.url], timing: FAST }), genesis: A.gid, land, transport, accept, limits: { workBits: 8 } });
      cleanup.push(() => l.close());
      await l.join(rooms.main); await l.join(rooms.open, { open: true });
      await until(() => l.stats().relays.some((r) => r.subscribed), 5000, 'subscribed');
      return l;
    };
    const stranger = { land: await landKey(), transport: await newTransportKey() };
    const S = await raw(stranger.land, stranger.transport, []);
    const Bk = await raw(B.land, B.transport, [{ land: A.me, transport: A.transport.pub }]);
    const before = { ...A.refused };
    const headBefore = A.chain.head.height;
    // stranger: the main room is closed to it (the relay's author filter does not deliver it; a relay
    // that did would have it dropped by the link as 'unknown'); checked once its later messages arrived
    await S.send(rooms.main, JSON.stringify({ t: 'block', b: A.chain.blocks[0] }));
    // stranger in the open room: oversized, malformed, a type that does not belong there, a forged claim
    await S.send(rooms.open, JSON.stringify({ t: 'hello', head: null, pad: 'x'.repeat(2000) }));
    await S.send(rooms.open, '{not json');
    await S.send(rooms.open, JSON.stringify({ t: 'block', b: {} }));
    const fake = { v: 1, g: A.gid, land: stranger.land.pub, seq: 1, tk: A.chain.world.tickCount, k: 'claim', a: { tp: stranger.transport.pub } };
    await S.send(rooms.open, JSON.stringify({ t: 'claim', c: fake, s: '00'.repeat(64) }));
    // a stranger asking for snapshots again and again gets at most one
    for (let i = 0; i < 5; i++) await S.send(rooms.open, JSON.stringify({ t: 'syncReq', to: A.me, from: null, loc: null }));
    await until(() => (A.refused.tooBig || 0) > (before.tooBig || 0) && (A.refused.malformed || 0) > (before.malformed || 0)
      && (A.refused.wrongRoom || 0) > (before.wrongRoom || 0) && (A.refused.badCommand || 0) > (before.badCommand || 0)
      && (A.refused.rateLimited || 0) >= (before.rateLimited || 0) + 4, 10000, 'the stranger\'s messages refused');
    assert.ok(A.counts.snapsOut <= 2, `snapshots served: ${A.counts.snapsOut}`);
    assert.equal(A.refused.notItsBlock || 0, 0, 'the stranger\'s block in the closed room never reached the node');
    // the known land B: a block it did not sign as keeper, a block far ahead, a forged command, a
    // replayed command (already in a block: refused before its signature is checked), an oversized one
    const head = A.chain.head;
    const forged = { v: 1, g: A.gid, h: head.height + 1, prev: head.hash, from: head.tick, to: head.tick + 10, rules: 1, keeper: B.me, cmds: [], state: '0'.repeat(64), hash: '1'.repeat(64), sig: '2'.repeat(128) };
    await Bk.send(rooms.main, JSON.stringify({ t: 'block', b: { ...forged, keeper: A.me } }));
    await Bk.send(rooms.main, JSON.stringify({ t: 'block', b: { ...forged, h: head.height + 5000 } }));
    await Bk.send(rooms.main, JSON.stringify({ t: 'cmd', c: { v: 1, g: A.gid, land: B.me, seq: 999999, tk: A.chain.world.tickCount, k: 'touch', a: {} }, s: '3'.repeat(128) }));
    const old = await until(() => A.chain.blocks.flatMap((b) => b.cmds).find((e) => e.c && e.c.land === B.me && e.c.k !== 'claim'), 10000, 'a command of B in a block');
    await Bk.send(rooms.main, JSON.stringify({ t: 'cmd', c: old.c, s: old.s }));
    await Bk.send(rooms.main, JSON.stringify({ t: 'cmd', c: { v: 1, g: A.gid, land: B.me, seq: 1000000, tk: 0, k: 'touch', a: { x: 'y'.repeat(200000) } }, s: '3'.repeat(128) }));
    // an old block of the keeper again at the follower B (a replay, or the same block through a second
    // relay): known, nothing run. (Not sent through a second link with A's keys: two links of one land
    // key in one room would make each other's messages replays at every receiver.)
    await B._onBlock(B.chain.blocks[B.chain.blocks.length - 2], { land: A.me, tp: A.transport.pub, which: 'primary' });
    await until(() => (A.refused.notItsBlock || 0) >= 1 && (A.refused.outOfWindow || 0) >= 1 && (A.refused.replay || 0) >= 1 && (B.refused.known || 0) >= 1
      && (A.refused.badCommand || 0) >= (before.badCommand || 0) + 2 && (A.refused.tooBig || 0) >= (before.tooBig || 0) + 2, 10000, () => `the known land's messages refused (A ${JSON.stringify(A.refused)}, B ${JSON.stringify(B.refused)}, before ${JSON.stringify(before)})`);
    // forged blocks at the follower B, through its receive path: a wrong hash, then the right hash with
    // a forged keeper signature; both refused by the checks, nothing re-run
    const ran = B.counts.blocksIn;
    await until(async () => {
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
    await oneChain([A, B], { minHeight: A.chain.head.height });
  });

  test('no pin: a stranger\'s fabricated snapshot never replaces a live World: neither as a catch-up from far ahead nor as a World founded apart', async () => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    // a World older than the whole-switch window (test-only: 3 s of world time)
    const testOnly = { ...TEST, termBlocks: 1000, wholeSwitchTicks: 30 };
    const stA = memoryChainStore(), stB = memoryChainStore();
    const A = await node('A', { relays, testOnly, store: stA });
    await A.start();
    await until(() => hasLand(A), 20000, 'A founds');
    const B = await node('B', { relays, testOnly, store: stB });
    await B.start();
    await until(() => hasLand(B), 30000, 'B claims');
    await oneChain([A, B], { minHeight: 5 });
    await until(() => A.chain.world.tickCount > testOnly.wholeSwitchTicks, 20000, 'the World is past the window');
    const gid = A.gid;
    const rooms = worldRooms(gid);
    const { S, first, snap } = await forgedSnapshot(gid, [A.me, B.me], A.chain.head.height + 5000);
    // the stranger answers every syncReq addressed to it with the forgery (as a catch-up, then as a World founded apart)
    let variant = 'continue';
    let answered = 0;
    const L = new RelayLink({ provider: relayProvider({ own: [R.url], timing: FAST }), genesis: gid, land: S.land, transport: S.transport, accept: [], limits: { workBits: 8 },
      onMessage: (m) => {
        let msg; try { msg = JSON.parse(m.data); } catch { return; }
        if (msg.t !== 'syncReq' || msg.to !== S.land.pub) return;
        answered++;
        const room = rooms.sync(m.land);
        L.join(room).then(() => L.send(room, JSON.stringify({ ...snap, first: variant === 'continue' ? null : first })));
      } });
    cleanup.push(() => L.close());
    await L.join(rooms.open, { open: true });
    await until(() => L.stats().relays.some((r) => r.subscribed), 5000, 'subscribed');
    const roster = { t: 'roster', to: null, head: { h: snap.block.h, hash: snap.block.hash, tick: snap.block.to }, keeper: S.land.pub, lands: [{ land: S.land.pub, tp: S.transport.pub }] };
    const realFirst = A.first.hash;
    for (const v of ['continue', 'genesis']) {
      variant = v;
      const before = answered;
      await L.send(rooms.open, JSON.stringify(roster));
      await until(() => answered >= before + 2, 15000, `both victims asked the stranger (${v})`);
      // the victims got the forgery: whatever they decided is done once the asks timed out
      await until(() => !A.fetch && !B.fetch, 10000, 'the answers handled');
      for (const n of [A, B]) {
        assert.ok(n.chain.head.height < snap.block.h, `${n.label} (${v}): its chain was not replaced`);
        assert.equal(n.first.hash, realFirst, `${n.label} (${v}): the World's block 1 is kept`);
        assert.ok(n.info().land, `${n.label} (${v}): it keeps its land`);
        assert.equal(n.counts.caughtUpBySnapshot || 0, 0);
        assert.equal(n.lastBranch, null);
      }
    }
    assert.ok([A, B].some((n) => n.deepFork && n.deepFork.forkHeight === 0), 'the older World met another block 1: kept, and the page is told (deepFork)');
    await oneChain([A, B], { minHeight: A.chain.head.height + 2 });
    // the saved chain is still the World's
    await until(() => stB.loaded.head && stB.loaded.head.chain.height >= B.chain.head.height - 10, 15000, 'B saved');
    assert.ok(stB.loaded.head.chain.height < snap.block.h);
    assert.equal(stB.loaded.head.first?.hash ?? realFirst, realFirst);
  });

  test('a node the own relay refuses finds the World by its own hellos once the reserve serves it (the product\'s order: hellos at 0, 2, 4 s, the reserve after 5 s), never a block 1 of its own', async () => {
    const own = await relay(), reserve = await relay();
    const dead = 'ws://127.0.0.1:9';
    // no beacon to stumble on: E must find the World by its own hellos
    const testOnly = { ...TEST, termBlocks: 1000, beaconMs: 600000, findWaitMs: 6000 };
    const A = await node('A', { relays: { own: [own.url], reserve: [reserve.url] }, testOnly });
    await A.start();
    await until(() => hasLand(A) && A.links.reserve && A._servingUrls(A.links.reserve).length, 20000, 'A founds and bridges');
    // the relay link moves to the reserve only after its first three hellos would have gone out
    const E = await node('E', { relays: { own: [dead], reserve: [reserve.url] }, testOnly, timing: { ...FAST, reserveAfterMs: 4500 } });
    await E.start();
    await until(() => hasLand(E), 40000, 'E holds a land in the World');
    assert.equal(E.counts.founded, 0, 'E wrote no block 1 of its own');
    assert.equal(E.first.hash, A.first.hash);
    assert.equal(E.info().via.primary, 'reserve');
    await oneChain([A, E], { minHeight: E.chain.head.height + 2 });
  });

  test('a newcomer refused a liar\'s snapshot asks the next land that answered: it writes no block 1 of its own', async () => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    // no roster beacon: after the lie, F can only go on with the lands that already answered it
    const testOnly = { ...TEST, termBlocks: 1000, beaconMs: 600000 };
    const A = await node('A', { relays, testOnly });
    await A.start();
    await until(() => hasLand(A), 20000, 'A founds');
    const Lr = await node('Liar', { relays, testOnly });
    await Lr.start();
    await until(() => hasLand(Lr), 30000, 'the liar holds a land');
    // the liar answers hellos after the shortest wait (a newcomer asks a non-keeper first) and serves a world altered at its block
    Lr.random = () => 0;
    const orig = Lr._snapPayload.bind(Lr);
    Lr._snapPayload = () => { const p = orig(); if (!p) return p; const w = JSON.parse(p.base.snapshot); w.rng = (w.rng + 1) >>> 0; return { ...p, base: { ...p.base, snapshot: JSON.stringify(w) } }; };
    const F = await node('F', { relays, testOnly });
    await F.start();
    await until(() => (F.refused['snap:the state hash differs from its block'] || 0) >= 1 || live(F), 30000, 'F asked');
    await until(() => hasLand(F), 60000, 'F holds a land in the World');
    assert.ok(Lr.counts.snapsOut >= 1, 'the liar was asked');
    assert.ok((F.refused['snap:the state hash differs from its block'] || 0) >= 1, 'the lie was refused');
    assert.equal(F.counts.founded, 0, 'no block 1 of its own');
    assert.equal(F.first.hash, A.first.hash);
    await oneChain([A, F, Lr], { minHeight: F.chain.head.height + 1 });
  });

  test('a probe\'s reserve link closes once the own relay serves the World, although the bridging keeper publishes every block there', async () => {
    const own = await relay(), reserve = await relay();
    const testOnly = { ...TEST, termBlocks: 1000, reserveFollowMs: 3000 };
    const on = { own: [own.url], reserve: [reserve.url] };
    const A = await node('A', { relays: on, testOnly });
    await A.start();
    await until(() => hasLand(A) && A.links.reserve, 20000, 'A founds and bridges');
    // B arrives with its probe link to the reserve ('looking'), where the keeper bridges its blocks
    const B = await node('B', { relays: on, testOnly });
    await B.start();
    await B._openReserve('looking');   // the probe (as after FIND_WAIT_MS on the own relay; here at once, whatever B heard first)
    assert.ok(B.links.reserve, 'B probes the reserve');
    await until(() => hasLand(B), 30000, 'B claims');
    await until(() => B.links.reserve?.stats().counts.delivered > 0 || !B.links.reserve, 10000, 'the bridge reaches B on the reserve');
    await until(() => !B.links.reserve, 15000, () => `B (a follower served by the own relay) closes its reserve link (${B.info().via.reserveWhy})`);
    assert.ok(A.chain.isKeeper && A.links.reserve, 'A still keeps and bridges');
    assert.equal(B.info().via.reserveLink, false);
    await oneChain([A, B], { minHeight: B.chain.head.height + 1 });
  });

  test('the own relay goes down and comes back: the keeper\'s two links (primary and bridge) share one numbering, so nothing is dropped as a replay and nobody takes over', async () => {
    let own = await relay();
    const reserve = await relay();
    const port = Number(new URL(own.url).port);
    const on = { own: [own.url], reserve: [reserve.url] };
    const testOnly = { ...TEST, termBlocks: 1000 };
    const ns = [];
    for (const x of ['A', 'B', 'C']) {
      const n = await node(x, { relays: on, testOnly });
      await n.start();
      await until(() => hasLand(n) && (x !== 'A' || n.links.reserve), 30000, `${x} holds a land`);
      ns.push(n);
    }
    const [A] = ns;
    // the own relay goes away: every link moves to the reserve, where the keeper's bridge publishes too
    await own.close();
    await until(() => ns.every((n) => n.info().via.primary === 'reserve'), 15000, 'every node on the reserve');
    await oneChain(ns, { minHeight: A.chain.head.height + 3 });
    // it comes back on the same port: every node returns to it, and keeps hearing the same keeper
    own = await startDevRelay({ port, limits: { openBurst: 10000, openPerSecond: 1000 } });
    cleanup.push(() => own.close());
    await until(() => ns.every((n) => n.info().via.primary === 'own'), 20000, 'every node back on the own relay');
    await oneChain(ns, { minHeight: A.chain.head.height + 6 });
    assert.ok(A.chain.isKeeper, 'A still keeps the World');
    for (const n of ns) {
      assert.equal(n.counts.takeovers, 0, `${n.label}: no takeover`);
      assert.equal(n.counts.reorgs, 0, `${n.label}: no branch`);
      assert.equal(n.links.primary.stats().dropped.replay, 0, `${n.label}: nothing dropped as a replay`);
    }
  });

  test('pin: a fresh node alone never writes block 1, waits saying hello within the bound; a holder returns, the World continues from its head and the fresh node joins it', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const W = await foundAndPin(relays);
    // the World sleeps (its only holder left). A fresh node with the pin finds nobody: it waits
    const waitHelloMs = 1000;
    const testOnly = { ...TEST, waitHelloMs };
    const N = await node('N', { relays, testOnly, pin: W.pin });
    await N.start();
    await until(() => N.phase === 'waiting', 20000, 'the fresh node waits');
    assert.equal(N.info().role, 'waiting');
    assert.equal(N.info().waiting.why, WAITING_WHY);
    assert.match(N.info().waiting.why, /asleep: waiting for a player who holds it/);
    assert.equal(N.events.waiting.length, 1);
    assert.ok(N.events.role.includes('waiting'));
    assert.equal(N.counts.founded, 0, 'it wrote no block 1');
    assert.equal(N.chain, null);
    assert.equal(N.info().pin, W.pin);
    // the rate while waiting: at most one hello per WAIT_HELLO_MS (the product's 30 s, at most the
    // receivers' budget for a stranger), nothing else published; measured over 6 s at a 1 s bound
    assert.ok(WORLD_NODE.WAIT_HELLO_MS >= 30000);
    const h0 = N.counts.hellosOut, e0 = N.links.primary.stats().counts.sentEvents, t0 = Date.now();
    await until(() => Date.now() - t0 >= 6000, 7000, '6 s');
    const secs = (Date.now() - t0) / 1000;
    const hellos = N.counts.hellosOut - h0, events = N.links.primary.stats().counts.sentEvents - e0;
    t.diagnostic(`waiting: ${hellos} hellos, ${events} events in ${secs.toFixed(1)} s (bound ${Math.floor(secs * 1000 / waitHelloMs) + 1})`);
    assert.ok(hellos >= 3, `it keeps saying hello (${hellos})`);
    assert.ok(hellos <= Math.floor(secs * 1000 / waitHelloMs) + 1, `${hellos} hellos in ${secs} s`);
    assert.ok(events <= hellos, `nothing but hellos published (${events} events)`);
    assert.equal(N.counts.founded, 0);
    // the holder returns (its saved chain, the pin): it takes over and continues from its head; the
    // waiting node hears its roster and joins
    const A = await node('A', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await A.start();
    assert.equal(A.chain.head.hash, W.head.hash, 'the holder is restored at its head');
    assert.equal(A.events.setAside.length, 0);
    await until(() => hasLand(N), 40000, 'the waiting node joins the World and claims a land');
    assert.equal(N.counts.founded, 0, 'it never wrote block 1');
    assert.equal(N.counts.synced, 1);
    assert.equal(N.info().block1, W.pin);
    assert.equal(N.info().waiting, null);
    const next = A.chain.blocks.find((b) => b.h === W.head.h + 1);
    assert.equal(next.prev, W.head.hash, 'the World continues from the holder\'s head');
    assert.equal(next.from, W.head.tick);
    await oneChain([A, N], { minHeight: N.chain.base.height + 2 });
  });

  test('pin: a stranger\'s World with another block 1 is refused by a fresh node and by established ones (chain, land and store kept); no whole switch, no manual move', async () => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000 };
    const W = await foundAndPin(relays, { testOnly });
    const A = await node('A', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await A.start();
    const stB = memoryChainStore();
    const B = await node('B', { relays, testOnly, pin: W.pin, store: stB });
    await B.start();
    await until(() => hasLand(A) && hasLand(B), 40000, 'A holds the World, B joins it');
    await oneChain([A, B], { minHeight: 3 });
    const gid = A.gid;
    const rooms = worldRooms(gid);
    // the stranger's World: its own block 1, a self-consistent snapshot (its state commits its own
    // block 1) far ahead, naming the victims with huge sequence numbers. Young (no whole-switch window
    // applies with a pin) and older than the victims' World.
    const { S, first, snap } = await forgedSnapshot(gid, [A.me, B.me], A.chain.head.height + 5000);
    assert.notEqual(first.hash, W.pin);
    assert.equal(worldBlock1(new Map(Object.entries(snap.base.seqs))), first.hash);
    let variant = 'snap';
    let answered = 0;
    const stranger = (url) => {
      const L = new RelayLink({ provider: relayProvider({ own: [url], timing: FAST }), genesis: gid, land: S.land, transport: S.transport, accept: [], limits: { workBits: 8 },
        onMessage: (m) => {
          let msg; try { msg = JSON.parse(m.data); } catch { return; }
          if (msg.t !== 'syncReq' || msg.to !== S.land.pub) return;
          answered++;
          const room = rooms.sync(m.land);
          const answer = variant === 'blocks' ? { t: 'blocks', fork: 0, list: [first], more: false, head: { h: 1, hash: first.hash, tick: first.to } }
            : variant === 'snapFirst' ? { ...snap, first } : { ...snap, first: null };
          L.join(room).then(() => L.send(room, JSON.stringify(answer)));
        } });
      cleanup.push(() => L.close());
      return L;
    };
    const L = stranger(R.url);
    await L.join(rooms.open, { open: true });
    await until(() => L.stats().relays.some((r) => r.subscribed), 5000, 'subscribed');
    const roster = (b1) => ({ t: 'roster', to: null, head: { h: snap.block.h, hash: snap.block.hash, tick: snap.block.to }, b1, keeper: S.land.pub, lands: [{ land: S.land.pub, tp: S.transport.pub }] });
    // 1. a roster that says its block 1 (the stranger's): dropped at once, nobody asks it anything
    const r0 = { A: A.refused.otherBlock1 || 0, B: B.refused.otherBlock1 || 0 };
    await L.send(rooms.open, JSON.stringify(roster(first.hash)));
    await until(() => (A.refused.otherBlock1 || 0) > r0.A && (B.refused.otherBlock1 || 0) > r0.B, 10000, 'the honest roster of another World refused');
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(answered, 0, 'nobody asked the stranger');
    assert.ok(!A.peers.has(S.land.pub) && !B.peers.has(S.land.pub), 'nobody listens to it');
    // 2. a roster that lies (it states the pinned block 1): the victims ask, and refuse what comes
    //    (a snapshot whose state commits another block 1, with or without that block 1, or blocks from another block 1)
    for (const v of ['snap', 'snapFirst', 'blocks']) {
      variant = v;
      const before = answered;
      const ref = { A: A.refused.otherBlock1 || 0, B: B.refused.otherBlock1 || 0 };
      await L.send(rooms.open, JSON.stringify(roster(W.pin)));
      await until(() => answered >= before + 2, 15000, `both victims asked the stranger (${v})`);
      await until(() => (A.refused.otherBlock1 || 0) > ref.A && (B.refused.otherBlock1 || 0) > ref.B, 10000, () => `the answer refused (${v}: A ${JSON.stringify(A.refused)}, B ${JSON.stringify(B.refused)})`);
      for (const n of [A, B]) {
        assert.ok(n.chain.head.height < snap.block.h, `${n.label} (${v}): its chain was not replaced`);
        assert.equal(n.info().block1, W.pin, `${n.label} (${v}): the pinned block 1 is kept`);
        assert.ok(n.info().land, `${n.label} (${v}): it keeps its land`);
        assert.equal(n.counts.caughtUpBySnapshot || 0, 0);
        assert.equal(n.lastBranch, null, 'no branch switch');
        assert.equal(n.deepFork, null, 'nothing offered by hand (no deepFork for another block 1)');
      }
    }
    await oneChain([A, B], { minHeight: A.chain.head.height + 2 });
    await until(() => stB.loaded.head && stB.loaded.head.chain.height >= B.chain.head.height - 10, 15000, 'B saved');
    assert.equal(savedBlock1(stB.loaded), W.pin, 'B\'s store holds the pinned World');
    assert.ok(stB.loaded.head.chain.height < snap.block.h);
    // 3. a fresh node with the pin whose only contact is the stranger (another relay): refused, never founds, never live
    const R2 = await relay();
    const L2 = stranger(R2.url);
    await L2.join(rooms.open, { open: true });
    await until(() => L2.stats().relays.some((r) => r.subscribed), 5000, 'subscribed');
    const F = await node('F', { relays: { own: [R2.url], reserve: [] }, testOnly, pin: W.pin });
    await F.start();
    await until(() => F._servingUrls(F.links.primary).length > 0, 10000, 'F is served');
    for (const v of ['snap', 'snapFirst', 'blocks']) {
      variant = v;
      const ref = F.refused.otherBlock1 || 0;
      await L2.send(rooms.open, JSON.stringify(roster(first.hash)));
      await until(() => (F.refused.otherBlock1 || 0) > ref, 10000, 'F drops the honest roster of another World');
      if (v === 'blocks') continue;   // a fresh node asks for a snapshot, not for blocks
      const before = answered, ref2 = F.refused.otherBlock1;
      await L2.send(rooms.open, JSON.stringify(roster(W.pin)));
      // (a second time, the stranger is asked again only at the retry, 10 s after the last)
      await until(() => answered > before && (F.refused.otherBlock1 || 0) > ref2, 25000, () => `F asked the liar and refused its World (${v}: ${JSON.stringify(F.refused)})`);
      assert.equal(F.chain, null, `F (${v}): no chain from another block 1`);
    }
    assert.equal(F.counts.founded, 0);
    assert.notEqual(F.phase, 'live');
    assert.equal(F.counts.synced, 0);
  });

  test('pin: a saved chain of another block 1 is not continued: kept aside in its directory, reported, and the node joins the pinned World as a fresh node', async () => {
    const R1 = await relay(), R2 = await relay();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-wn-aside-'));
    cleanup.push(() => fs.rmSync(tmp, { recursive: true, force: true }));
    const keys = await nodeKeys(path.join(tmp, 'X', 'world-node-key.json'));
    // X founds a World of its own on one relay and saves it; the pinned World is founded apart on another
    const X = await node('X', { relays: { own: [R1.url], reserve: [] }, store: dirChainStore(path.join(tmp, 'X')), land: keys.land, transport: keys.transport });
    await X.start();
    await until(() => hasLand(X) && X.chain.head.height >= 4, 30000, 'X founds its own World');
    await X.stop();
    const xb1 = dirBlock1(path.join(tmp, 'X'));
    assert.equal(xb1, X.first.hash);
    const W = await foundAndPin({ own: [R2.url], reserve: [] });
    assert.notEqual(W.pin, xb1);
    const A = await node('A', { relays: { own: [R2.url], reserve: [] }, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await A.start();
    await until(() => hasLand(A) && A.chain.isKeeper, 30000, 'the pinned World is held');
    // X returns with the pin, on the pinned World's relay
    const X2 = await node('X', { relays: { own: [R2.url], reserve: [] }, store: dirChainStore(path.join(tmp, 'X')), land: keys.land, transport: keys.transport, pin: W.pin });
    await X2.start();
    assert.equal(X2.events.setAside.length, 1, 'the saved chain is reported');
    assert.equal(X2.info().setAside.block1, xb1);
    assert.match(X2.info().setAside.why, /another block 1/);
    assert.equal(X2.chain, null, 'not continued: it starts as a fresh node');
    const aside = fs.readdirSync(path.join(tmp, 'X')).filter((f) => f.startsWith('aside-'));
    assert.equal(aside.length, 1, 'kept aside in the directory');
    assert.equal(savedBlock1(dirChainStore(path.join(tmp, 'X', aside[0])).loaded), xb1, 'the chain set aside is whole');
    await until(() => hasLand(X2), 40000, 'X joins the pinned World and claims a land there');
    assert.equal(X2.counts.founded, 0);
    assert.equal(X2.info().block1, W.pin);
    await oneChain([A, X2], { minHeight: X2.chain.base.height + 2 });
    await X2.stop();
    assert.equal(dirBlock1(path.join(tmp, 'X')), W.pin, 'its directory now holds the pinned World');
    // a store that cannot keep a chain aside: its blocks are dropped, never mixed with the World's
    const plain = memoryChainStore();
    await plain.commit({ head: { text: '{}', chain: { height: 3, seqs: { '~b1': xb1 } }, first: null }, blocks: [{ h: 3 }], checkpoints: [] });
    delete plain.setAside;
    const Y = await node('Y', { relays: { own: [R2.url], reserve: [] }, store: plain, pin: W.pin });
    await Y.start();
    assert.equal(Y.events.setAside.length, 1);
    assert.equal(plain.loaded.blocks.length, 0);
    await until(() => live(Y), 40000, 'Y joins as a fresh node');
    assert.equal(Y.info().block1, W.pin);
  });

  test('pin: the runner founds with no pin and prints block 1; a runner given --pin-from that directory waits alone; bad pins are refused', async () => {
    const R = await relay();
    const d1 = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-wn-pin1-')), d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-wn-pin2-'));
    cleanup.push(() => { fs.rmSync(d1, { recursive: true, force: true }); fs.rmSync(d2, { recursive: true, force: true }); });
    const flags = ['--work-bits', '8', '--test-term-blocks', '5', '--test-land-interval-ticks', '10', '--test-find-wait-ms', '1500', '--test-beat-ms', '1000', '--test-beacon-ms', '1500'];
    const run = (dir, extra) => {
      const p = spawn(process.execPath, [path.join(ROOT, 'scripts/world-node.mjs'), '--relay', R.url, '--dir', dir, ...flags, ...extra], { stdio: ['ignore', 'pipe', 'pipe'] });
      cleanup.push(() => p.kill('SIGKILL'));
      p.lines = []; p.err = '';
      let buf = '';
      p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { p.lines.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
      p.stderr.on('data', (d) => { p.err += d; });
      return p;
    };
    const p1 = run(d1, ['--name', 'Founder']);
    const founded = await until(() => p1.lines.find((l) => l.event === 'founded'), 30000, 'the runner founds');
    assert.match(founded.block1, /^[0-9a-f]{64}$/);
    assert.ok(p1.err.includes(`block 1 = ${founded.block1}`), 'the hash is printed');
    assert.equal(p1.lines.find((l) => l.event === 'started').pin, null);
    await until(() => p1.lines.some((l) => l.event === 'claim' && l.ok), 30000, 'its land');
    p1.kill('SIGTERM');
    await until(() => p1.lines.some((l) => l.event === 'stopped'), 15000, 'the founder stops');
    assert.equal(dirBlock1(d1), founded.block1);
    const p2 = run(d2, ['--name', 'Fresh', '--pin-from', d1]);
    await until(() => p2.lines.some((l) => l.event === 'waiting'), 30000, 'the pinned runner waits alone');
    assert.equal(p2.lines.find((l) => l.event === 'started').pin, founded.block1);
    assert.ok(!p2.lines.some((l) => l.event === 'founded'));
    p2.kill('SIGTERM');
    await until(() => p2.lines.some((l) => l.event === 'stopped'), 15000, 'it stops');
    for (const extra of [['--pin', 'xyz'], ['--pin-from', d2], ['--pin', founded.block1, '--pin-from', d1]]) {
      const d3 = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-wn-pin3-'));
      cleanup.push(() => fs.rmSync(d3, { recursive: true, force: true }));
      const p = run(d3, extra);
      const code = await new Promise((r) => p.on('close', r));
      assert.equal(code, 2, `refused: ${extra.join(' ')}`);
    }
  });

  test('scripts/world-node.mjs runs a node in its own process and keeps its chain in a temp directory', async () => {
    const R = await relay();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-wn-cli-'));
    cleanup.push(() => fs.rmSync(dir, { recursive: true, force: true }));
    const p = spawn(process.execPath, [path.join(ROOT, 'scripts/world-node.mjs'), '--relay', R.url, '--dir', dir, '--name', 'Cli', '--work-bits', '8',
      '--test-term-blocks', '5', '--test-land-interval-ticks', '10', '--test-find-wait-ms', '1500', '--test-beat-ms', '1000', '--test-beacon-ms', '1500'], { stdio: ['ignore', 'pipe', 'pipe'] });
    cleanup.push(() => p.kill('SIGKILL'));
    const lines = [];
    let buf = '';
    p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { lines.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
    await until(() => lines.some((l) => l.event === 'claim' && l.ok), 30000, 'the process founds the World and claims');
    const started = lines.find((l) => l.event === 'started');
    assert.equal(started.testOnly.termBlocks, 5);
    assert.notEqual(started.genesis, await chain.genesisId(worldGenesis(SITE.genesis)), 'a test World, not the site\'s');
    const N = await node('N', { relays: { own: [R.url], reserve: [] } });
    await N.start();
    await until(() => hasLand(N), 40000, 'a node in this process joins it');
    p.kill('SIGTERM');
    await until(() => lines.some((l) => l.event === 'stopped'), 15000, 'the process stops and saves');
    assert.ok(fs.existsSync(path.join(dir, 'head.json')));
    assert.ok(fs.readdirSync(path.join(dir, 'b')).length >= 1);
  });
  test('pin: a keeper that turns liar (signed gap blocks, then a fabricated snapshot that states the pin) is silent: a follower takes over within the bound; chains, lands and stores are kept', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000 };
    const W = await foundAndPin(relays, { testOnly });
    const A = await node('A', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await A.start();
    const stB = memoryChainStore();
    const B = await node('B', { relays, testOnly, pin: W.pin, store: stB });
    const V = await node('V', { relays, testOnly, pin: W.pin });
    await Promise.all([B.start(), V.start()]);
    await until(() => [A, B, V].every(hasLand), 40000, 'three lands');
    await oneChain([A, B, V], { minHeight: 3 });
    assert.ok(A.chain.isKeeper, 'A keeps the World');
    const lands = new Map([B, V].map((n) => [n, n.info().land]));
    const liar = turnLiar(A, [B, V]);
    const t0 = Date.now();
    // only a block a follower RAN shows the keeper is alive: the gap blocks postpone nothing
    await until(() => [B, V].some((n) => live(n) && n.chain.isKeeper), 20000, 'a follower takes over from the lying keeper');
    const took = Date.now() - t0;
    t.diagnostic(`takeover ${took} ms after the keeper stopped cutting and started sending gap blocks`);
    assert.ok(took <= WORLD_NODE.SILENCE_MS + 2 * WORLD_NODE.RANK_STEP_MS + 3000, `within the bound (${took} ms)`);
    await until(() => liar.answered >= 2, 20000, 'the liar served its fabricated snapshot');
    const h0 = Math.max(B.chain.head.height, V.chain.head.height);
    await oneChain([B, V], { minHeight: h0 + 4 });
    for (const n of [B, V]) {
      assert.equal(n.counts.caughtUpBySnapshot || 0, 0, `${n.label}: its chain was not replaced`);
      assert.deepEqual(n.info().land, lands.get(n), `${n.label}: it keeps its land`);
      assert.equal(n.chain.world.getPlayerByPub(n.me).name, n.label);
      assert.equal(n.info().block1, W.pin);
      assert.equal(n.events.setAside.length, 0);
      assert.ok((n.refused.badBlock || 0) + (n.refused.busy || 0) + (n.refused.unasked || 0) + (n.refused['snap:notVouched'] || 0) + n.events.deepFork.length > 0, `${n.label} heard the liar`);
    }
    liar.stop();
    // the store holds the World's chain: a restart continues it, with its land
    await B.stop();
    assert.equal(savedBlock1(stB.loaded), W.pin);
    const B2 = await node('B2', { relays, testOnly, pin: W.pin, store: stB, land: B.land, transport: B.transport });
    await B2.start();
    assert.equal(B2.events.setAside.length, 0);
    assert.equal(B2.chain.world.getPlayerByPub(B2.me).name, 'B');
    await oneChain([B2, V], { minHeight: V.chain.head.height + 2 });
    assert.deepEqual(B2.info().land, lands.get(B));
  });

  // (replaces the vouching-era test of the same window: a liar's snapshot to a node that holds a chain is
  // now refused unread, and a node that ran the World a moment ago is never found too far behind)
  test('pin: a registered non-keeper liar in the window after the keeper dies, and right after a victim\'s restart: its fabricated snapshot is never followed, and the restarted victim takes over nothing while the liar is heard', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000 };
    const W = await foundAndPin(relays, { testOnly });
    const K = await node('K', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await K.start();
    const stV = memoryChainStore();
    const L = await node('L', { relays, testOnly, pin: W.pin });
    const V = await node('V', { relays, testOnly, pin: W.pin, store: stV });
    const B = await node('B', { relays, testOnly, pin: W.pin });
    for (const n of [L, V, B]) { await n.start(); await until(() => hasLand(n), 40000, `${n.label} holds a land`); }
    await oneChain([K, L, V, B], { minHeight: 3 });
    const lands = new Map([V, B].map((n) => [n, n.info().land]));
    // the window after a keeper dies, held open: nobody takes over (as when the liar's other keys rank first)
    for (const n of [V, B]) n._watch = () => {};
    const liar = turnLiar(L, [V, B]);
    await K.stop({ abrupt: true });
    // the keeper's last published block may still be on its way: the heads once it arrived
    await until(() => [V, B].every((n) => n.chain.head.height >= K.chain.head.height), 5000, 'the keeper\'s last block').catch(() => {});
    const heads = new Map([V, B].map((n) => [n, n.chain.head.hash]));
    await until(() => liar.answered >= 2 && [V, B].every((n) => (n.refused.unasked || 0) >= 1), 30000, () => `both victims were sent the liar's snapshot (answered ${liar.answered}; ${[V, B].map((n) => JSON.stringify(n.refused)).join(' ')})`);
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
    await until(() => [V, B].some((n) => n.chain.isKeeper), 20000, 'an honest land takes over');
    await oneChain([V, B], { minHeight: V.chain.head.height + 3 });
    // right after a restart, with a live honest land online: the liar's snapshot is not followed
    await V.stop();
    const V2 = await node('V2', { relays, testOnly, pin: W.pin, store: stV, land: V.land, transport: V.transport });
    turnLiar(L, [V2]);
    await V2.start();
    await oneChain([V2, B], { minHeight: B.chain.head.height + 3 });
    assert.equal(V2.counts.synced, 0);
    assert.equal(V2.chain.world.getPlayerByPub(V2.me).name, 'V');
    // right after a restart with ONLY the liar online (its signed gap blocks are heard): this node is a
    // returner that hears the World run beyond it, so it takes over nothing (R3), and it ran the World a
    // moment ago, so it is never found too far behind: it keeps its chain and waits
    await B.stop();
    await V2.stop();
    const V3 = await node('V3', { relays, testOnly, pin: W.pin, store: stV, land: V.land, transport: V.transport });
    turnLiar(L, [V3]);
    await V3.start();
    const h3 = V3.chain.head.hash;
    await until(() => V3.info().behind && (V3.refused.unasked || 0) + (V3.refused.busy || 0) >= 1, 20000, () => `V3 hears the liar (${JSON.stringify(V3.refused)} ${JSON.stringify(V3.info().behind)})`);
    const end = Date.now() + 3 * TEST.findWaitMs + WORLD_NODE.SILENCE_MS;
    while (Date.now() < end) { assert.equal(V3.chain.isKeeper, false, 'V3 takes over nothing while the World is heard without it'); await new Promise((r) => setTimeout(r, 100)); }
    t.diagnostic(`V3 waits: ${JSON.stringify(V3.info().behind)}`);
    assert.equal(V3.counts.takeovers, 0);
    assert.equal(V3.counts.synced, 0);
    assert.equal(V3.chain.head.hash, h3, 'its chain is kept');
    assert.equal(V3.chain.world.getPlayerByPub(V3.me).name, 'V');
    assert.ok(V3._registered(V3.me));
    assert.equal(stV.aside.length, 0, 'nothing was set aside');
    assert.equal(V3.counts.startedOver, 0);
  });

  test('two returners beyond the World\'s kept history start together (no wait for any budget): both find themselves too far behind, start over, get their lands back, and nobody keeps a private branch', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000, recentMs: 1500, backWaitMs: 2000 };
    const W = await foundAndPin(relays, { testOnly });
    const F = await node('F', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await F.start();
    const st1 = memoryChainStore(), st2 = memoryChainStore();
    const R1 = await node('R1', { relays, testOnly, pin: W.pin, store: st1 });
    const R2 = await node('R2', { relays, testOnly, pin: W.pin, store: st2 });
    const C = await node('C', { relays, testOnly, pin: W.pin });
    const D = await node('D', { relays, testOnly, pin: W.pin });
    for (const n of [R1, R2, C, D]) { await n.start(); await until(() => hasLand(n), 40000, `${n.label} holds a land`); }
    await oneChain([F, R1, R2, C, D], { minHeight: 3 });
    const plots = new Map([R1, R2].map((n) => [n.label, n.info().land.plotId]));
    await R1.stop(); await R2.stop();
    const away = Math.max(R1.chain.head.height, R2.chain.head.height);
    await until(() => F.chain.head.height > away + 8, 30000, 'the World runs on');
    // C and D lose their storage and come back with their keys: their history starts beyond the leavers' heads
    const fresh = async (n) => { await n.stop({ save: false }); const m = await node(`${n.label}2`, { relays, testOnly, pin: W.pin, land: n.land, transport: n.transport }); await m.start(); await until(() => hasLand(m), 40000, `${n.label}2 back`); return m; };
    const C2 = await fresh(C), D2 = await fresh(D);
    assert.ok(C2.info().history.from > away && D2.info().history.from > away, 'nobody online keeps the leavers\' blocks once F leaves');
    await F.stop();
    await until(() => [C2, D2].some((n) => n.chain.isKeeper), 20000, 'C2 or D2 keeps');
    await oneChain([C2, D2], { minHeight: Math.max(C2.chain.head.height, D2.chain.head.height) + 2 });
    // both away longer than recentMs; they return at the same moment
    const R1b = await node('R1b', { relays, testOnly, pin: W.pin, store: st1, land: R1.land, transport: R1.transport });
    const R2b = await node('R2b', { relays, testOnly, pin: W.pin, store: st2, land: R2.land, transport: R2.transport });
    const seq = new Map([[R1b, []], [R2b, []]]);
    for (const [n, list] of seq) for (const k of ['role', 'tooFarBehind', 'setAside']) n.on(k, (x) => list.push(k === 'role' ? `role:${x}` : k));
    const worldHeads = () => [C2, D2].map((n) => n.chain.head.hash);
    await Promise.all([R1b.start(), R2b.start()]);
    await until(() => [R1b, R2b].every(hasLand) && [R1b, R2b].every((n) => n.counts.startedOver === 1), 60000, () => `both back (${[R1b, R2b].map((n) => `${n.label}: ${n.phase} started over ${n.counts.startedOver} ${JSON.stringify(n.info().behind)}`).join('; ')})`);
    await oneChain([C2, D2, R1b, R2b], { minHeight: Math.max(...[C2, D2].map((n) => n.chain.head.height)) + 2 });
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
      assert.equal(n.info().block1, W.pin);
      assert.ok(n.info().role === 'follower' || n.info().role === 'keeper');
    }
    assert.equal(st1.aside.length, 1, 'R1\'s old chain is kept aside');
    assert.equal(st1.aside[0].head.chain.height, R1.chain.head.height);
    assert.equal(st2.aside.length, 1);
    // the World never moved off its chain
    for (const n of [C2, D2]) { assert.equal(n.lastBranch, null, `${n.label} kept its chain`); assert.equal(n.events.setAside.length, 0); }
    void worldHeads;
  });

  test('a returner within the kept history re-runs blocks served by a land that is not the keeper while the keeper answers busy', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000 };
    const W = await foundAndPin(relays, { testOnly });
    const K = await node('K', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await K.start();
    const stR = memoryChainStore();
    const H = await node('H', { relays, testOnly, pin: W.pin });
    const Rn = await node('R', { relays, testOnly, pin: W.pin, store: stR });
    for (const n of [H, Rn]) { await n.start(); await until(() => hasLand(n), 40000, `${n.label} holds a land`); }
    await oneChain([K, H, Rn], { minHeight: 3 });
    assert.ok(K.chain.isKeeper);
    await Rn.stop();
    const saved = Rn.chain.head.height;
    await until(() => K.chain.head.height > saved + 12, 30000, 'the World runs on');
    // the keeper's serving budget is spent: every request for blocks gets `busy` (an explicit answer).
    // Counted from here: before, the keeper served the newcomers' own catch-up
    const kNacks = K.counts.nacksOut, kPages = K.counts.pagesOut, hPages = H.counts.pagesOut;
    K._serveTokens = () => 0;
    const R2 = await node('R2', { relays, testOnly, pin: W.pin, store: stR, land: Rn.land, transport: Rn.transport });
    await R2.start();
    await oneChain([K, H, R2], { minHeight: K.chain.head.height + 2 });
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

  test('a land that lies `notKept` (and sends a fabricated snapshot) while an honest land holds the blocks: the returner re-runs the honest blocks, chain and land kept', async () => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000, recentMs: 1500, backWaitMs: 1500 };
    const W = await foundAndPin(relays, { testOnly });
    const K = await node('K', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await K.start();
    const stR = memoryChainStore();
    const L = await node('L', { relays, testOnly, pin: W.pin });
    const H = await node('H', { relays, testOnly, pin: W.pin });
    const Rn = await node('R', { relays, testOnly, pin: W.pin, store: stR });
    for (const n of [L, H, Rn]) { await n.start(); await until(() => hasLand(n), 40000, `${n.label} holds a land`); }
    await oneChain([K, L, H, Rn], { minHeight: 3 });
    const land = Rn.info().land;
    await Rn.stop();
    const saved = Rn.chain.head.height;
    await until(() => K.chain.head.height > saved + 12, 30000, 'the World runs on');
    // the keeper is busy; the liar answers hellos first and says it keeps none of the returner's blocks
    K._serveTokens = () => 0;
    L.random = () => 0;
    const lies = liesNotKept(L);
    const R2 = await node('R2', { relays, testOnly, pin: W.pin, store: stR, land: Rn.land, transport: Rn.transport });
    await R2.start();
    await oneChain([K, L, H, R2], { minHeight: K.chain.head.height + 2 });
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

  test('a liar with two lands against a live node that hears no other honest land: the live node never gives up its chain (it takes over and keeps the World)', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000, backWaitMs: 1500 };
    const W = await foundAndPin(relays, { testOnly });
    const K = await node('K', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await K.start();
    const stV = memoryChainStore();
    const V = await node('V', { relays, testOnly, pin: W.pin, store: stV });
    const L1 = await node('L1', { relays, testOnly, pin: W.pin }), L2 = await node('L2', { relays, testOnly, pin: W.pin });
    for (const n of [V, L1, L2]) { await n.start(); await until(() => hasLand(n), 40000, `${n.label} holds a land`); }
    await oneChain([K, V, L1, L2], { minHeight: 3 });
    const land = V.info().land;
    // one person's two lands lie: signed gap blocks, rosters, `notKept` to every request with a
    // fabricated snapshot after it; the honest keeper dies
    const liars = [L1, L2].map((L) => { const g = turnLiar(L, [V]); const n = liesNotKept(L); return { g, n }; });
    const beacon = setInterval(() => { for (const L of [L1, L2]) { const m = L._rosterMsg(null); m.head = { ...m.head, h: m.head.h + 500 }; L.links.primary?.send(worldRooms(L.gid).open, JSON.stringify(m)).catch(() => {}); } }, 700);
    cleanup.push(() => clearInterval(beacon));
    await K.stop({ abrupt: true });
    await until(() => V.chain.isKeeper, 20000, 'V takes over');
    await until(() => liars.some((x) => x.n.notKept >= 1), 20000, 'V asked a liar');
    const h0 = V.chain.head.height;
    await until(() => V.chain.head.height >= h0 + 8, 30000, 'V keeps the World');
    clearInterval(beacon);
    t.diagnostic(`V: ${JSON.stringify(V.info().behind)} tooFar ${JSON.stringify(V.tooFar && { startedOver: V.tooFar.startedOver, heard: V.tooFar.heard.length })}`);
    assert.equal(V.counts.startedOver, 0, 'it never starts over: it ran the World a moment ago');
    assert.equal(V.events.setAside.length, 0);
    assert.equal(stV.aside.length, 0);
    assert.ok(V.tooFar === null || V.tooFar.startedOver === false);
    assert.equal(V.info().block1, W.pin);
    assert.deepEqual(V.info().land, land);
    assert.equal(V.chain.world.getPlayerByPub(V.me).name, 'V');
    assert.equal(V.counts.synced, 1, 'only its first snapshot');
    assert.ok(V.chain.isKeeper, 'it keeps the World');
  });

  test('every land honestly keeps none of a returner\'s blocks: too far behind, its chain set aside, it syncs as a new node, its land is back, one chain', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000, historyBlocks: 8, recentMs: 1500, backWaitMs: 2000 };
    const W = await foundAndPin(relays, { testOnly });
    const K = await node('K', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await K.start();
    const stR = memoryChainStore();
    const H = await node('H', { relays, testOnly, pin: W.pin });
    const Rn = await node('R', { relays, testOnly, pin: W.pin, store: stR });
    for (const n of [H, Rn]) { await n.start(); await until(() => hasLand(n), 40000, `${n.label} holds a land`); }
    await oneChain([K, H, Rn], { minHeight: 3 });
    const plot = Rn.info().land.plotId;
    await Rn.stop();
    const saved = Rn.chain.head.height;
    await until(() => [K, H].every((n) => n.info().history.from > saved + 1), 40000, 'the World\'s lands keep none of the returner\'s blocks');
    assert.ok(K.info().history.to - K.info().history.from + 1 <= testOnly.historyBlocks, 'the kept history is bounded');
    const R2 = await node('R2', { relays, testOnly, pin: W.pin, store: stR, land: Rn.land, transport: Rn.transport });
    const order = [];
    for (const k of ['tooFarBehind', 'setAside', 'role']) R2.on(k, (x) => order.push(k === 'role' ? `role:${x}` : k));
    await R2.start();
    await until(() => hasLand(R2) && R2.counts.startedOver === 1, 40000, () => `R2 starts over and is back (${R2.phase} ${JSON.stringify(R2.info().behind)} ${JSON.stringify(R2.tooFar)})`);
    await oneChain([K, H, R2], { minHeight: K.chain.head.height + 2 });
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
    assert.equal(info.block1, W.pin);
    assert.ok(R2._tpOk(), 'with its transport key');
    // the store holds the new chain at once (no window in which it is empty after the set-aside)
    assert.ok(stR.loaded.head && stR.loaded.head.chain.height > saved);
    assert.ok(TEST_PHASE_FACTS.some((f) => /starts over like a new one/.test(f)));
  });

  test('the only land heard says it keeps none of the returner\'s blocks (a liar): the returner starts over and reports that one land; its old chain is kept aside (the stated residual)', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000, recentMs: 1500, backWaitMs: 1500 };
    const W = await foundAndPin(relays, { testOnly });
    const K = await node('K', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await K.start();
    const stR = memoryChainStore();
    const L = await node('L', { relays, testOnly, pin: W.pin });
    const Rn = await node('R', { relays, testOnly, pin: W.pin, store: stR });
    for (const n of [L, Rn]) { await n.start(); await until(() => hasLand(n), 40000, `${n.label} holds a land`); }
    await oneChain([K, L, Rn], { minHeight: 3 });
    await Rn.stop();
    const saved = Rn.chain.head.height;
    await K.stop();
    await until(() => L.chain.isKeeper && L.chain.head.height > saved + 4, 30000, 'L keeps the World alone');
    // L holds every block of R's chain, and says it keeps none (its unasked fabricated snapshot is the
    // other liar test's; here L then serves the new node its real snapshot)
    const lies = liesNotKept(L, { snapshot: false });
    const R2 = await node('R2', { relays, testOnly, pin: W.pin, store: stR, land: Rn.land, transport: Rn.transport });
    await R2.start();
    await until(() => R2.counts.startedOver === 1, 40000, () => `R2 starts over (${R2.phase} ${JSON.stringify(R2.info().behind)})`);
    // (a land serves one snapshot per asker per minute: R's first one may be that recent)
    await until(() => hasLand(R2), WORLD_NODE.SNAP_PER_ASKER_MS + 30000, () => `R2 back (${R2.phase})`);
    t.diagnostic(`reported: ${JSON.stringify(R2.tooFar.heard)}`);
    assert.ok(lies.notKept >= 1);
    assert.equal(R2.tooFar.heard.length, 1, 'the report names the one land heard');
    assert.equal(R2.tooFar.heard[0].land, L.me);
    assert.equal(R2.tooFar.heard[0].answer, 'notKept');
    assert.equal(R2.tooFar.startedOver, true);
    assert.equal(R2.setAside.kind, 'tooFarBehind');
    assert.equal(stR.aside.length, 1, 'the old chain is kept aside');
    assert.equal(stR.aside[0].head.chain.height, saved);
    assert.equal(R2.info().block1, W.pin);
    await oneChain([L, R2], { minHeight: L.chain.head.height + 2 });
  });

  test('a node that ran the World a moment ago is never found too far behind: it keeps its chain and reports', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000, historyBlocks: 5, recentMs: 600000, backWaitMs: 1500 };
    const W = await foundAndPin(relays, { testOnly });
    const K = await node('K', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await K.start();
    const stR = memoryChainStore();
    const H = await node('H', { relays, testOnly, pin: W.pin });
    const Rn = await node('R', { relays, testOnly, pin: W.pin, store: stR });
    for (const n of [H, Rn]) { await n.start(); await until(() => hasLand(n), 40000, `${n.label} holds a land`); }
    await oneChain([K, H, Rn], { minHeight: 3 });
    await Rn.stop();
    const saved = Rn.chain.head;
    await until(() => [K, H].every((n) => n.info().history.from > saved.height + 1), 40000, 'beyond the kept history');
    const R2 = await node('R2', { relays, testOnly, pin: W.pin, store: stR, land: Rn.land, transport: Rn.transport });
    await R2.start();
    await until(() => R2.tooFar, 30000, () => `R2 weighs the answers (${JSON.stringify(R2.info().behind)})`);
    t.diagnostic(JSON.stringify(R2.tooFar.why));
    assert.equal(R2.tooFar.startedOver, false);
    assert.equal(R2.tooFar.recent, true);
    assert.equal(R2.events.tooFarBehind?.length ?? 1, 1);
    const end = Date.now() + 4000;
    while (Date.now() < end) {
      assert.equal(R2.chain.isKeeper, false, 'no takeover while the World is heard');
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(R2.counts.startedOver, 0);
    assert.equal(R2.events.setAside.length, 0);
    assert.equal(stR.aside.length, 0);
    assert.equal(R2.chain.head.hash, saved.hash, 'its chain is kept');
    assert.ok(R2._registered(R2.me));
    // the page's button: start over by hand (the land key kept)
    const r = await R2.startOver();
    assert.equal(r.ok, true, r.why);
    await until(() => hasLand(R2), WORLD_NODE.SNAP_PER_ASKER_MS + 30000, 'R2 back after starting over by hand');
    assert.equal(R2.setAside.kind, 'startOver');
    assert.equal(stR.aside.length, 1);
    await oneChain([K, H, R2], { minHeight: K.chain.head.height + 2 });
  });

  test('a crash-restart keeps the start wait: blocks re-run from the store above the saved head move no takeover clock', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const st = memoryChainStore();
    const A = await node('A', { relays, store: st });
    await A.start();
    await until(() => hasLand(A) && A.chain.head.height >= 4, 20000, 'A founds');
    // a save holds blocks above its head (the keeper's head is the world at its last snapshot)
    await until(() => st.loaded.head && st.loaded.blocks.some((b) => b.h > st.loaded.head.chain.height + 1), 20000, 'blocks saved above the saved head');
    await A.stop({ abrupt: true });
    const above = st.loaded.blocks.filter((b) => b.h > st.loaded.head.chain.height).length;
    const findWaitMs = 6000;   // longer than SILENCE_MS: a takeover clock moved by the re-run would fire at 3 s
    const A2 = await node('A2', { relays, store: st, land: A.land, transport: A.transport, testOnly: { ...TEST, findWaitMs } });
    let firstOwn = null;
    A2.on('block', (b) => { if (b.keeper === A2.me && firstOwn === null && A2.chain.isKeeper) firstOwn = Date.now(); });
    await A2.start();
    assert.ok(A2.chain.head.height > st.loaded.head.chain.height || above === 0, 'the blocks above the saved head were re-run');
    await until(() => firstOwn !== null, 30000, 'A2 keeps the World');
    const waited = firstOwn - A2.startedAt;
    t.diagnostic(`${above} blocks re-run from the store; first own block ${waited} ms after the start`);
    assert.ok(above >= 1);
    assert.ok(waited >= findWaitMs - 100, `the start wait was kept (${waited} ms)`);
  });

  test('deepFork is not raised by a stranger: a fabricated snapshot, a `notKept` with a forged block, a deep branch from an unregistered sender', async () => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000 };
    const W = await foundAndPin(relays, { testOnly });
    const A = await node('A', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await A.start();
    const B = await node('B', { relays, testOnly, pin: W.pin });
    await B.start();
    await until(() => hasLand(B), 40000, 'B holds a land');
    await oneChain([A, B], { minHeight: 3 });
    const gid = A.gid, rooms = worldRooms(gid);
    const S = { land: await landKey(), transport: await newTransportKey() };
    const answered = [];
    const L = new RelayLink({ provider: relayProvider({ own: [R.url], timing: FAST }), genesis: gid, land: S.land, transport: S.transport, accept: [], limits: { workBits: 8 },
      onMessage: (m) => {
        let msg; try { msg = JSON.parse(m.data); } catch { return; }
        if ((msg.t !== 'syncReq' && msg.t !== 'need') || msg.to !== S.land.pub || m.land !== B.me) return;
        answered.push(msg);
        const room = rooms.sync(m.land);
        const c = B.chain;
        // a forged block that "differs from ours" at a height B holds, and a fabricated snapshot
        const forged = { ...c.blocks[c.blocks.length - 3], hash: 'cd'.repeat(32) };
        L.join(room).then(async () => {
          await L.send(room, JSON.stringify({ t: 'nack', re: 'blocks', why: 'notKept', kept: forged.h, head: { h: c.head.height + 900, hash: rndHex(), tick: c.head.tick + 9000 }, b1: W.pin, block: forged }));
          await L.send(room, JSON.stringify(await liarSnapshot({ me: S.land.pub, gid, land: S.land }, B)));
        });
      } });
    cleanup.push(() => L.close());
    await L.join(rooms.open, { open: true });
    await until(() => L.stats().relays.some((r) => r.subscribed), 5000, 'subscribed');
    // a roster that states the pin and a head far above: B asks the stranger
    const roster = { t: 'roster', to: null, head: { h: B.chain.head.height + 900, hash: rndHex(), tick: B.chain.head.tick + 9000 }, b1: W.pin, keeper: S.land.pub, lands: [{ land: S.land.pub, tp: S.transport.pub }] };
    await L.send(rooms.open, JSON.stringify(roster));
    await until(() => answered.length >= 1 && !B.asks.has(S.land.pub), 15000, 'B asked the stranger and handled the answers');
    // a deep branch (deeper than MAX_FORK_BLOCKS, made 2 here) whose first block holds together (the
    // stranger's own hash and signature) handed to the branch rule by the unregistered stranger
    const before = B.events.deepFork.length;
    await until(() => B.chain.head.height >= B.chain.base.height + 6, 20000, 'B holds 6 blocks after its base');
    await B._enqueue(async () => {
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
    assert.equal(B.info().block1, W.pin);
    await oneChain([A, B], { minHeight: A.chain.head.height + 2 });
  });

  test('blocks that do not connect are asked for even while a roster made the node ask someone else (rosters do not starve gap blocks)', async () => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000 };
    const K = await node('K', { relays, testOnly });
    await K.start();
    await until(() => hasLand(K), 20000, 'K founds');
    const V = await node('V', { relays, testOnly });
    await V.start();
    await until(() => hasLand(V), 30000, 'V holds a land');
    await oneChain([K, V], { minHeight: 3 });
    const silent = rndHex();
    const busy0 = V.refused.busy || 0;
    await V._enqueue(async () => {
      // a roster's request to a land that never answers is out
      V._askRoster(silent);
      assert.equal(V.asks.get(silent)?.kind, 'roster');
      // a block of the keeper two above V's head (a gap): asked for at once, not dropped as busy
      await until(() => K.chain.head.height >= V.chain.head.height + 2, 10000, 'the keeper two blocks ahead');
      const b = K._blockAt(V.chain.head.height + 2);
      await V._onBlock(b, { land: K.me, tp: K.transport.pub, which: 'primary' });
      assert.equal(V.refused.busy || 0, busy0, 'not dropped as busy');
      assert.equal(V.asks.get(K.me)?.kind, 'block', 'the gap is asked for');
      // a second roster's request waits: one at a time, and once per sender per ROSTER_ASK_MS
      V._askRoster(rndHex());
      assert.equal([...V.asks.values()].filter((a) => a.kind === 'roster').length, 1);
    });
    await oneChain([K, V], { minHeight: K.chain.head.height + 2 });
  });

  test('a failing set-aside abandons the move: the chain is kept; a working one lets the player start over by hand', async () => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000 };
    const K = await node('K', { relays, testOnly });
    await K.start();
    await until(() => hasLand(K), 20000, 'K founds');
    const st = memoryChainStore();
    const V = await node('V', { relays, testOnly, store: st });
    await V.start();
    await until(() => hasLand(V), 30000, 'V holds a land');
    await oneChain([K, V], { minHeight: 3 });
    const land = V.info().land;
    const setAside = st.setAside;
    st.setAside = async () => { throw new Error('disk full'); };
    const r = await V.startOver();
    assert.equal(r.ok, false);
    assert.match(r.why, /could not be set aside/);
    assert.equal(V.phase, 'live');
    assert.ok(V.chain, 'the chain is kept');
    assert.equal(V.setAside, null);
    assert.equal(V.counts.startedOver, 0);
    await oneChain([K, V], { minHeight: V.chain.head.height + 2 });
    // the store works again: the page's button starts over (the land key kept)
    st.setAside = setAside;
    const r2 = await V.startOver();
    assert.equal(r2.ok, true);
    assert.equal(V.setAside.kind, 'startOver');
    assert.equal(st.aside.length, 1);
    // (a land serves one snapshot per asker per minute: V's first one may be that recent)
    await until(() => hasLand(V), WORLD_NODE.SNAP_PER_ASKER_MS + 30000, 'V back as a new node');
    assert.deepEqual(V.info().land, land);
    assert.equal(V.counts.synced, 2);
    await oneChain([K, V], { minHeight: K.chain.head.height + 2 });
  });

  test('chains kept aside are bounded: the newest ASIDE_MAX', async () => {
    const st = memoryChainStore();
    for (let i = 0; i < WORLD_NODE.ASIDE_MAX + 2; i++) {
      await st.commit({ head: { text: '{}', chain: { height: i } } });
      await st.setAside({ i });
    }
    assert.equal(st.aside.length, WORLD_NODE.ASIDE_MAX);
    assert.deepEqual(st.aside.map((a) => a.why.i), [2, 3, 4]);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-wn-aside-'));
    cleanup.push(() => fs.rmSync(dir, { recursive: true, force: true }));
    const ds = dirChainStore(dir);
    for (let i = 0; i < WORLD_NODE.ASIDE_MAX + 2; i++) {
      await ds.commit({ head: { text: '{}', chain: { height: i } } });
      await ds.setAside({ i });
    }
    const asides = fs.readdirSync(dir).filter((f) => f.startsWith('aside-')).sort();
    assert.equal(asides.length, WORLD_NODE.ASIDE_MAX);
    assert.deepEqual(asides.map((f) => JSON.parse(fs.readFileSync(path.join(dir, f, 'why.json'), 'utf8')).i), [2, 3, 4]);
  });

  test('pin: a waiting node meets a holder that reaches only the reserve (it says hello on the reserve too)', async () => {
    const own = await relay(), reserve = await relay();
    const dead = 'ws://127.0.0.1:9';
    const testOnly = { ...TEST, termBlocks: 1000, waitHelloMs: 1000 };
    const W = await foundAndPin({ own: [own.url], reserve: [reserve.url] }, { testOnly });
    const N = await node('N', { relays: { own: [own.url], reserve: [reserve.url] }, testOnly, pin: W.pin });
    await N.start();
    await until(() => N.phase === 'waiting', 30000, 'N waits');
    await until(() => N.links.reserve && N._servingUrls(N.links.reserve).length, 10000, 'N keeps a reserve link while waiting');
    assert.equal(N.info().via.reserveWhy, 'waiting');
    const H = await node('H', { relays: { own: [dead], reserve: [reserve.url] }, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await H.start();
    await until(() => hasLand(N), 40000, () => `N joins the World held on the reserve only (N ${N.phase}, H ${H.role} via ${H.info().via.primary})`);
    assert.equal(N.counts.founded, 0);
    assert.equal(N.info().block1, W.pin);
    await oneChain([H, N], { minHeight: N.chain.head.height + 2 });
  });

  test('no pin: rosters from a stranger that never serves a snapshot hold a node back from founding only for a bounded time', async () => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const S = await node('S', { relays, pin: 'ee'.repeat(32), autoClaim: false });
    await S.start();
    const rooms = worldRooms(S.gid);
    const timer = setInterval(() => S.links.primary?.send(rooms.open, JSON.stringify({ t: 'roster', to: null, head: { h: 5, hash: rndHex(), tick: 50 }, b1: rndHex(), keeper: null, lands: [] })).catch(() => {}), 300);
    cleanup.push(() => clearInterval(timer));
    const V = await node('V', { relays, testOnly: { ...TEST, heardBlockMs: 4000 } });
    await V.start();
    await until(() => hasLand(V), 40000, () => `V founds despite the stranger (${V.phase}, ${JSON.stringify(V.refused)})`);
    assert.equal(V.counts.founded, 1);
    clearInterval(timer);
  });

  test('a newcomer keeps at most MAX_CANDIDATES lands to ask, and asks the best-named first', async () => {
    const R = await relay();
    const V = await node('V', { relays: { own: [R.url], reserve: [] }, testOnly: { ...TEST, findWaitMs: 600000 } });
    await V.start();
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
    V._syncPulse(Date.now());
    assert.equal(V.sync.current, honest, 'the best-named land other than the keeper is asked first');
  });

  test('pin: a stranger\'s rosters (a higher head, the public pin) hold the returning sole holder of a sleeping World for BACK_HOLD_MS at most: it takes over, signs, and a newcomer syncs and gets a land', async (t) => {
    await wakesDespiteStrangers(t, 1);
  });

  test('pin: several stranger keys sending rosters in turn renew nothing: the sleeping World wakes within the same bound', async (t) => {
    await wakesDespiteStrangers(t, 5);
  });

  test('pin: a registered land that lies with rosters above every head and signed blocks that connect to nothing holds a returner for BACK_HOLD_MS at most: it takes over its chain and signs', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const holdMs = 5000;
    const testOnly = { ...TEST, termBlocks: 1000, holdMs };
    const W = await foundAndPin(relays, { testOnly });
    const K = await node('K', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await K.start();
    const stR = memoryChainStore();
    const L = await node('L', { relays, testOnly, pin: W.pin });
    const Rn = await node('R', { relays, testOnly, pin: W.pin, store: stR });
    for (const n of [L, Rn]) { await n.start(); await until(() => hasLand(n), 40000, `${n.label} holds a land`); }
    await oneChain([K, L, Rn], { minHeight: 3 });
    await Rn.stop();
    const saved = Rn.chain.head;
    await K.stop();
    await until(() => L.chain.isKeeper && L.chain.head.height > saved.height + 4, 30000, 'L keeps the World alone');
    const R2 = await node('R2', { relays, testOnly, pin: W.pin, store: stR, land: Rn.land, transport: Rn.transport });
    // L turns liar: it runs nothing more, sends signed blocks that connect to nothing, rosters far above
    // every head, and answers requests with a fabricated snapshot (refused unread)
    turnLiar(L, [R2]);
    const beacon = setInterval(() => { const m = L._rosterMsg(null); m.head = { ...m.head, h: m.head.h + 500 }; L.links.primary?.send(worldRooms(L.gid).open, JSON.stringify(m)).catch(() => {}); }, 700);
    cleanup.push(() => clearInterval(beacon));
    await R2.start();
    await until(() => R2.info().behind, 10000, 'R2 hears the liar');
    const first = R2.back.firstEvidenceAt;
    assert.ok(R2._registered(L.me), 'the liar is a land of R2\'s chain');
    await until(() => R2.chain.isKeeper, holdMs + 20000, () => `R2 takes over (${JSON.stringify(R2.info().behind)} ${JSON.stringify(R2.refused)})`);
    const took = Date.now() - first;
    t.diagnostic(`takeover ${took} ms after the first evidence (hold ${holdMs} ms); refused ${JSON.stringify(R2.refused)}`);
    assert.ok(took >= holdMs, `held for the hold (${took} ms)`);
    assert.ok(took <= holdMs + 3 * WORLD_NODE.SILENCE_MS, `within the bound: ${took} ms`);
    assert.ok((R2.refused.badBlock || 0) + (R2.refused.busy || 0) + (R2.refused.unasked || 0) >= 1, 'the liar was heard');
    assert.equal(R2._catchingUp(), false);
    await R2.submit('beat', {});
    const h0 = R2.chain.head.height;
    await until(() => R2.chain.head.height >= h0 + 4, 20000, 'R2 keeps the World');
    assert.equal(hashAt(R2, saved.height), saved.hash, 'on its own chain');
    assert.equal(R2.counts.startedOver, 0);
    assert.equal(R2.counts.synced, 0);
    assert.equal(stR.aside.length, 0);
    clearInterval(beacon);
  });

  test('a returner whose World\'s lands all joined after it left (none on its chain) is told too far behind only by keys its chain does not know: it reports and lets the player choose, takes over when the hold ends, never starts over by itself; the player\'s start over brings it onto the World\'s chain with its land', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    // the hold ends before "too far behind" can be weighed: the returner keeps first
    const testOnly = { ...TEST, termBlocks: 1000, holdMs: 1000, backWaitMs: 8000, recentMs: 1000 };
    const W = await foundAndPin(relays, { testOnly });
    const K = await node('K', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await K.start();
    const stR = memoryChainStore();
    const Rn = await node('R', { relays, testOnly, pin: W.pin, store: stR });
    await Rn.start();
    await until(() => hasLand(Rn), 40000, 'R holds a land');
    await oneChain([K, Rn], { minHeight: 3 });
    const plot = Rn.info().land.plotId;
    await Rn.stop();
    const saved = Rn.chain.head;
    const N1 = await node('N1', { relays, testOnly, pin: W.pin }), N2 = await node('N2', { relays, testOnly, pin: W.pin });
    for (const n of [N1, N2]) { await n.start(); await until(() => hasLand(n), 40000, `${n.label} holds a land`); }
    await oneChain([K, N1, N2], { minHeight: K.chain.head.height + 1 });
    await K.stop();
    await until(() => [N1, N2].some((n) => n.chain.isKeeper), 20000, 'N1 or N2 keeps');
    await oneChain([N1, N2], { minHeight: Math.max(N1.chain.head.height, N2.chain.head.height) + 2 });
    assert.ok([N1, N2].every((n) => n.info().history.from > saved.height), 'nobody online keeps R\'s blocks');
    const R2 = await node('R2', { relays, testOnly, pin: W.pin, store: stR, land: Rn.land, transport: Rn.transport });
    const order = [];
    for (const k of ['tooFarBehind', 'setAside', 'role']) R2.on(k, (x) => order.push(k === 'role' ? `role:${x}` : k));
    // the World's own branches before R2 comes (N1 and N2 may race once K left): R2 must add none
    const branchesBefore = [N1, N2].map((n) => n.lastBranch);
    await R2.start();
    assert.ok(!R2._registered(N1.me) && !R2._registered(N2.me), 'the World\'s lands are unknown to R2\'s chain');
    await until(() => R2.tooFar && R2.chain && R2.chain.isKeeper, 40000, () => `R2 reports and keeps (${order.join(' ')}; ${R2.phase} ${JSON.stringify(R2.info().behind)})`);
    // it reports and leaves the choice to the player; it keeps its own chain, nothing set aside
    const rep = R2.info().tooFarBehind;
    t.diagnostic(`${order.join(' ')}; heard ${JSON.stringify(rep.heard.map((x) => `${x.answer} registered:${x.registered}`))}`);
    assert.equal(rep.startedOver, false);
    assert.equal(rep.playerMayStartOver, true);
    assert.equal(rep.recent, false, 'its lone blocks did not make it recent');
    assert.ok(rep.heard.length >= 1 && rep.heard.every((x) => x.answer === 'notKept' && x.registered === false));
    assert.ok(order.indexOf('role:keeper') >= 0, `it took over its old chain (${order.join(' ')})`);
    const h0 = R2.chain.head.height;
    await until(() => R2.chain.head.height >= h0 + 4, 20000, 'R2 keeps its chain');
    assert.ok(R2.chain.isKeeper);
    assert.equal(R2.counts.startedOver, 0, 'it never starts over by itself');
    assert.equal(R2.events.setAside.length, 0);
    assert.equal(stR.aside.length, 0);
    assert.equal(R2.events.tooFarBehind.length, 1, 'one report');
    assert.equal(hashAt(R2, saved.height), saved.hash, 'on its own chain');
    // the player presses "start over": the chain is set aside, the node syncs as a new one and is in the World
    const r = await R2.startOver();
    assert.equal(r.ok, true, r.why);
    assert.equal(R2.setAside.kind, 'startOver');
    assert.equal(R2.info().tooFarBehind.playerMayStartOver, false, 'the button is done');
    assert.equal(R2.info().tooFarBehind.startedBy, 'player');
    await until(() => hasLand(R2), WORLD_NODE.SNAP_PER_ASKER_MS + 40000, () => `R2 is back after the player\'s start over (${R2.phase})`);
    await oneChain([N1, N2, R2], { minHeight: Math.max(N1.chain.head.height, N2.chain.head.height) + 2 });
    assert.equal(R2.counts.startedOver, 1);
    assert.equal(stR.aside.length, 1, 'the old chain (and its lone blocks) kept aside');
    assert.equal(R2.counts.synced, 1);
    assert.equal(R2.info().land.plotId, plot, 'its land is back');
    assert.equal(R2.info().block1, W.pin);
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

  test('pin: the sole holder of a sleeping World (not recent) hears one stranger key that sends rosters and answers `notKept`: it never starts over, sets nothing aside, reports for the player, takes over within the hold, signs, and a newcomer syncs and gets a land', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const holdMs = 5000;
    const testOnly = { ...TEST, holdMs, recentMs: 1000, backWaitMs: 2000 };
    const W = await foundAndPin(relays, { testOnly });
    const stoppedAt = Date.now();
    const spam = await strangerRosters(R, W.pin, 1, 1000, { notKept: true });
    await until(() => spam.sent >= 1 && Date.now() - stoppedAt > testOnly.recentMs, 5000, 'the stranger sends; the holder is no longer recent');
    const A = await node('A', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await A.start();
    await until(() => A.info().behind, 10000, 'A hears the stranger');
    const first = A.back.firstEvidenceAt;
    await until(() => A.tooFar, 20000, () => `A weighs the answers (${JSON.stringify(A.info().behind)})`);
    const rep = A.info().tooFarBehind;
    t.diagnostic(JSON.stringify({ ...rep, heard: rep.heard.map((x) => ({ ...x, land: x.land.slice(0, 8) })) }));
    assert.ok(spam.nacks >= 1, 'the stranger answered notKept');
    assert.equal(rep.startedOver, false);
    assert.equal(rep.playerMayStartOver, true);
    assert.equal(rep.recent, false);
    assert.deepEqual(rep.heard.map((x) => [x.land, x.answer, x.registered]), [[spam.keys[0], 'notKept', false]]);
    await until(() => A.chain.isKeeper, holdMs + 20000, () => `A takes over (${JSON.stringify(A.info().behind)})`);
    const took = Date.now() - first;
    assert.ok(took <= holdMs + 3 * WORLD_NODE.SILENCE_MS, `within the hold bound: ${took} ms`);
    assert.equal(A._catchingUp(), false);
    await A.submit('beat', {});
    const N = await node('N', { relays, testOnly, pin: W.pin });
    await N.start();
    await until(() => hasLand(N), 60000, () => `the newcomer syncs and claims (${N.phase} ${JSON.stringify(N.refused)})`);
    await oneChain([A, N], { minHeight: A.chain.head.height + 2 });
    assert.equal(N.info().block1, W.pin);
    assert.equal(hashAt(A, W.head.h), W.head.hash, 'the World continues from the holder\'s chain');
    assert.equal(A.counts.startedOver, 0);
    assert.equal(A.counts.synced, 0);
    assert.equal(A.events.setAside.length, 0);
    assert.equal(W.store.aside.length, 0, 'nothing set aside');
    assert.equal(A.events.tooFarBehind.length, 1, 'one report, however long the stranger goes on');
    await until(() => A.returner === false && A.tooFar === null, 20000, 'back in the World (another land acts in it): the report is over');
    spam.stop();
  });

  test('pin: a holder that took over alone (its lone blocks do not make it recent) hears new stranger keys with rosters and `notKept`: it stays keeper, sets nothing aside, reports at most once', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const holdMs = 3000;
    const testOnly = { ...TEST, holdMs, recentMs: 1000, backWaitMs: 1500 };
    const W = await foundAndPin(relays, { testOnly });
    const stoppedAt = Date.now();
    const s1 = await strangerRosters(R, W.pin, 1, 1000);
    await until(() => s1.sent >= 1 && Date.now() - stoppedAt > testOnly.recentMs, 5000, 'the first stranger sends; the holder is no longer recent');
    const A = await node('A', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await A.start();
    await until(() => A.chain.isKeeper, holdMs + 20000, () => `A takes over (${JSON.stringify(A.info().behind)})`);
    await A.submit('beat', {});
    assert.equal(A.returner, true, 'still a returner: nobody else acts in the World');
    s1.stop();
    const s2 = await strangerRosters(R, W.pin, 2, 500, { notKept: true });
    await until(() => s2.nacks >= 2, 20000, () => `A asks the new strangers (${JSON.stringify(A.info().behind)} asked ${s2.asked})`);
    await until(() => A.tooFar, 20000, () => `A weighs the answers (${JSON.stringify(A.info().behind)})`);
    const h0 = A.chain.head.height;
    await until(() => A.chain.head.height >= h0 + 6, 30000, 'A keeps signing under the strangers');
    t.diagnostic(`reports ${A.events.tooFarBehind.length}; heard ${JSON.stringify(A.tooFar.heard.map((x) => `${x.answer} registered:${x.registered}`))}; stranger nacks ${s2.nacks}`);
    assert.ok(A.chain.isKeeper, 'still the keeper');
    assert.equal(A.phase, 'live');
    assert.equal(A._catchingUp(), false, 'not silenced');
    await A.submit('beat', {});
    assert.equal(A.counts.startedOver, 0);
    assert.equal(A.events.setAside.length, 0);
    assert.equal(W.store.aside.length, 0);
    assert.equal(A.tooFar.startedOver, false);
    assert.equal(A.tooFar.playerMayStartOver, true);
    assert.ok(A.tooFar.heard.every((x) => x.registered === false));
    assert.equal(A.events.tooFarBehind.length, 1, 'one report per return');
    // the player may still start over by hand from there (keeper of a lone chain)
    const r = await A.startOver();
    assert.equal(r.ok, true, r.why);
    assert.equal(A.setAside.kind, 'startOver');
    assert.equal(W.store.aside.length, 1);
    assert.equal(A.info().tooFarBehind.playerMayStartOver, false);
    s2.stop();
  });

  test('mixed: a registered land that lies `notKept` plus stranger keys: the returner starts over as when the liar is the only land heard (the stated residual); the strangers neither enable nor delay it', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000, recentMs: 1500, backWaitMs: 1500 };
    const W = await foundAndPin(relays, { testOnly });
    const K = await node('K', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await K.start();
    const stR = memoryChainStore();
    const L = await node('L', { relays, testOnly, pin: W.pin });
    const Rn = await node('R', { relays, testOnly, pin: W.pin, store: stR });
    for (const n of [L, Rn]) { await n.start(); await until(() => hasLand(n), 40000, `${n.label} holds a land`); }
    await oneChain([K, L, Rn], { minHeight: 3 });
    await Rn.stop();
    const saved = Rn.chain.head.height;
    await K.stop();
    await until(() => L.chain.isKeeper && L.chain.head.height > saved + 4, 30000, 'L keeps the World alone');
    const lies = liesNotKept(L, { snapshot: false });
    const nk = await strangerRosters(R, W.pin, 1, 700, { notKept: true });
    const mute = await strangerRosters(R, W.pin, 1, 700);
    const R2 = await node('R2', { relays, testOnly, pin: W.pin, store: stR, land: Rn.land, transport: Rn.transport });
    let muteAt = null;
    R2.on('tooFarBehind', () => { muteAt = R2.back?.lands.get(mute.keys[0])?.st ?? null; });
    await R2.start();
    await until(() => R2.counts.startedOver === 1, 40000, () => `R2 starts over (${R2.phase} ${JSON.stringify(R2.info().behind)})`);
    await until(() => hasLand(R2), WORLD_NODE.SNAP_PER_ASKER_MS + 30000, () => `R2 back (${R2.phase})`);
    t.diagnostic(`reported: ${JSON.stringify(R2.tooFar.heard.map((x) => `${x.land.slice(0, 8)} ${x.answer} registered:${x.registered}`))}; the mute stranger was ${muteAt} at the decision; stranger nacks ${nk.nacks}`);
    assert.ok(lies.notKept >= 1);
    assert.deepEqual(R2.tooFar.heard.filter((x) => x.registered).map((x) => [x.land, x.answer]), [[L.me, 'notKept']], 'the one land of its chain heard');
    assert.ok(R2.tooFar.heard.filter((x) => !x.registered).every((x) => [...nk.keys, ...mute.keys].includes(x.land)));
    assert.equal(R2.tooFar.startedOver, true);
    assert.equal(R2.tooFar.playerMayStartOver, false);
    assert.equal(R2.setAside.kind, 'tooFarBehind');
    assert.equal(stR.aside.length, 1, 'the old chain is kept aside');
    assert.equal(R2.info().block1, W.pin);
    await oneChain([L, R2], { minHeight: L.chain.head.height + 2 });
    nk.stop(); mute.stop();
  });

  test('the "too far behind" decision: only `notKept` from lands of the node\'s own chain starts it over; keys its chain does not know are reported for the player, never enable the move nor are waited for', async () => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000 };
    const K = await node('K', { relays, testOnly });
    await K.start();
    await until(() => hasLand(K), 20000, 'K founds');
    const V = await node('V', { relays, testOnly });
    await V.start();
    await until(() => hasLand(V), 30000, 'V holds a land');
    await oneChain([K, V], { minHeight: 3 });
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
    const flush = () => new Promise((r) => setTimeout(r, 50));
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

  test('a returner within the kept history whose World answers only `busy` takes over when the hold ends; once a land serves, the lone keeper\'s rule moves it back onto the World\'s chain', async (t) => {
    const R = await relay();
    const relays = { own: [R.url], reserve: [] };
    const testOnly = { ...TEST, termBlocks: 1000, holdMs: 1000 };
    const W = await foundAndPin(relays, { testOnly });
    const K = await node('K', { relays, testOnly, pin: W.pin, store: W.store, land: W.land, transport: W.transport });
    await K.start();
    const stR = memoryChainStore();
    const H = await node('H', { relays, testOnly, pin: W.pin });
    const Rn = await node('R', { relays, testOnly, pin: W.pin, store: stR });
    for (const n of [H, Rn]) { await n.start(); await until(() => hasLand(n), 40000, `${n.label} holds a land`); }
    await oneChain([K, H, Rn], { minHeight: 3 });
    await Rn.stop();
    const saved = Rn.chain.head.height;
    await until(() => K.chain.head.height > saved + 8, 30000, 'the World runs on');
    // every land's serving budget is spent: `busy` (signed, but it shows nothing the returner can check)
    for (const n of [K, H]) n._serveTokens = () => 0;
    const R2 = await node('R2', { relays, testOnly, pin: W.pin, store: stR, land: Rn.land, transport: Rn.transport });
    await R2.start();
    await until(() => R2.chain.isKeeper, 20000, () => `R2 takes over when the hold ends (${JSON.stringify(R2.info().behind)})`);
    assert.ok(R2.chain.head.height > saved || R2.chain.isKeeper);
    for (const n of [K, H]) delete n._serveTokens;
    await until(() => !R2.chain.isKeeper && R2.counts.reorgs >= 1, 40000, () => `R2 moves back onto the World's chain (${JSON.stringify(R2.info().behind)} ${JSON.stringify(R2.refused)})`);
    await oneChain([K, H, R2], { minHeight: K.chain.head.height + 2 });
    t.diagnostic(`R2: ${JSON.stringify(R2.lastBranch)}`);
    assert.equal(R2.lastBranch.winner === K.me || R2.lastBranch.winner === H.me, true);
    assert.equal(R2.counts.synced, 0, 'from its own chain: no snapshot');
    assert.equal(R2.counts.startedOver, 0);
    assert.equal(R2.chain.world.getPlayerByPub(R2.me).name, 'R');
    for (const n of [K, H]) assert.equal(n.lastBranch, null, `${n.label} kept its chain`);
  });
});
