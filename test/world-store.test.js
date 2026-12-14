// The World's chain store of the page (client/world-store.js, delivery one-world) over its in-memory
// backend (memoryKv: the same code as in the browser, where the backend is IndexedDB), against the
// store contract of docs/plan/stage2.md "The World's node" ("Store"): the same results as
// sim/world-node.js memoryChainStore for every commit, blocksBelow, setAside with ASIDE_MAX, a failed
// write reported and not lost, the player's take-back; then WorldNodes on it, on simulated time and an
// in-memory network (test/lib/sim-world.js): a node waits when it may not found (founding 'never') and
// founds when asked (found()), a stopped node continues its chain from this store, and the player's
// "start over" then "take my set-aside World back" brings the same chain back. The IndexedDB backend itself runs only in a browser: the
// verification suite checks it there (scripts/verify/README.md).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { openWorldStore, memoryKv } from '../client/world-store.js';
import { memoryChainStore, WORLD_NODE, NOT_FOUNDED_WHY } from '../sim/world-node.js';
import * as chain from '../sim/chain.js';
import { newTransportKey } from '../client/relay-crypto.js';
import { simTest, GENESIS } from './lib/sim-world.js';

const GID = 'ab'.repeat(32);
const blk = (h) => ({ h, hash: (h % 256).toString(16).padStart(2, '0').repeat(32), prev: null, cmds: [] });
const cp = (height) => ({ height, hash: 'cd'.repeat(32), tick: height * 10, snapshot: `{"t":${height}}` });
const head = (h) => ({ text: `{"h":${h}}`, chain: { height: h, hash: blk(h).hash, tick: h * 10 }, first: null, liveAt: 1000 + h });
const norm = (l) => ({ head: l.head, blocks: [...l.blocks].sort((a, b) => a.h - b.h), checkpoints: [...l.checkpoints].sort((a, b) => a.height - b.height) });

describe('the World store of the page (client/world-store.js)', () => {
  test('commits give what memoryChainStore gives: pruneBelow, blocksBelow (older history kept), heads; a reopened store reads the same', async () => {
    const kv = memoryKv();
    const s = await openWorldStore(GID, { kv });
    const m = memoryChainStore();
    assert.deepEqual(s.loaded, { head: null, blocks: [], checkpoints: [] });
    const ops = [
      { head: head(3), blocks: [1, 2, 3].map(blk), checkpoints: [cp(0)], pruneBelow: 0 },
      { blocks: [4, 5, 6].map(blk), checkpoints: [cp(5)] },
      { head: head(8), blocks: [7, 8].map(blk), checkpoints: [cp(8)], pruneBelow: 5, blocksBelow: 1 },   // history kept below the base
      { blocks: [9].map(blk), pruneBelow: 8, blocksBelow: 4 },
      { head: head(9) },
      { blocks: [10, 11].map(blk), checkpoints: [cp(3), cp(10)], pruneBelow: 8, blocksBelow: 6 },       // a checkpoint below pruneBelow is not written
    ];
    for (const op of ops) { await s.commit(op); await m.commit(op); assert.deepEqual(norm(await s.reload()), norm(m.loaded)); }
    assert.deepEqual(norm(s.loaded).blocks.map((b) => b.h), [7, 8, 9, 10, 11]);
    assert.deepEqual(norm(s.loaded).checkpoints.map((c) => c.height), [8, 10]);
    const again = await openWorldStore(GID, { kv });
    assert.deepEqual(norm(again.loaded), norm(m.loaded), 'a reopened store reads the same chain');
    const other = await openWorldStore('cd'.repeat(32), { kv });
    assert.equal(other.loaded.head, null, 'another genesis is another World: nothing shared');
    assert.equal(s.stats().commits, ops.length);
  });

  test('a failed write is reported and not lost: it is written again, first, with the next commit; nothing half-written', async () => {
    const kv = memoryKv();
    const errors = [];
    const s = await openWorldStore(GID, { kv, onError: (e) => errors.push(e.message) });
    await s.commit({ head: head(2), blocks: [1, 2].map(blk) });
    kv.fail = () => true;
    await assert.rejects(s.commit({ head: head(4), blocks: [3, 4].map(blk) }), /could not be saved/);
    assert.equal(errors.length, 1, 'reported');
    assert.equal(s.stats().waiting, 1, 'kept to be written again');
    assert.deepEqual((await s.reload().catch(() => null)), null, 'reload flushes first: it fails too while writes fail');
    kv.fail = null;
    await s.commit({ blocks: [5].map(blk) });
    const l = norm(await s.reload());
    assert.equal(l.head.chain.height, 4, 'the failed commit was written');
    assert.deepEqual(l.blocks.map((b) => b.h), [1, 2, 3, 4, 5], 'in order, nothing lost');
    assert.equal(s.stats().waiting, 0);
    assert.equal(s.stats().lastError, null);
  });

  test('setAside moves the chain whole, empties the store, keeps the newest ASIDE_MAX; a failing one rejects and changes nothing; take back', async () => {
    const kv = memoryKv();
    let t = 1767225600000;
    const s = await openWorldStore(GID, { kv, now: () => t });
    const fill = async (h) => s.commit({ head: head(h), blocks: [h - 1, h].map(blk), checkpoints: [cp(h - 1)], pruneBelow: 0 });
    // a failing set-aside: nothing changes
    await fill(5);
    kv.fail = (mode) => mode === 'readwrite';
    await assert.rejects(s.setAside({ at: t, kind: 'startOver', why: 'asked by the player', height: 5, block1: null }));
    kv.fail = null;
    assert.equal((await s.reload()).head.chain.height, 5, 'the chain is still saved');
    assert.deepEqual(await s.asides(), []);
    // set aside more than ASIDE_MAX: the newest are kept
    const kinds = ['otherBlock1', 'tooFarBehind', 'startOver', 'startOver'];
    for (let i = 0; i < kinds.length; i++) {
      if (i) await fill(5 + i);
      t += 1000;
      const id = await s.setAside({ at: t, kind: kinds[i], why: `why ${i}`, height: 5 + i, block1: 'ef'.repeat(32) });
      assert.match(id, /^\d{13}-\d{4}$/);
      assert.deepEqual(s.loaded, { head: null, blocks: [], checkpoints: [] }, 'the store is emptied');
      assert.deepEqual(norm(await s.reload()), { head: null, blocks: [], checkpoints: [] });
    }
    const list = await s.asides();
    assert.equal(list.length, WORLD_NODE.ASIDE_MAX, 'the newest ASIDE_MAX are kept');
    assert.deepEqual(list.map((a) => a.kind), kinds.slice(-WORLD_NODE.ASIDE_MAX));
    assert.deepEqual(list.map((a) => a.height), [6, 7, 8]);
    // two set aside in the same millisecond get two ids
    await fill(20); await s.setAside({ kind: 'startOver', height: 20 });
    await fill(21); await s.setAside({ kind: 'startOver', height: 21 });
    const ids = (await s.asides()).map((a) => a.id);
    assert.equal(new Set(ids).size, ids.length);
    // take back: refused while the store holds a chain; else the newest comes back whole
    const newest = (await s.asides()).at(-1);
    await fill(30);
    assert.equal((await s.takeBack(newest.id)).ok, false, 'not while the store holds a chain');
    await s.setAside({ kind: 'startOver', height: 30 });
    const back = (await s.asides()).find((a) => a.height === 21);
    const r = await s.takeBack(back.id);
    assert.equal(r.ok, true, r.why);
    assert.equal(s.loaded.head.chain.height, 21);
    assert.deepEqual(norm(s.loaded).blocks.map((b) => b.h), [20, 21]);
    assert.ok(!(await s.asides()).some((a) => a.id === back.id), 'no longer kept aside');
    assert.equal((await s.takeBack('0000000000000-0000')).ok, false);
  });

  test('the transport key is kept with the World', async () => {
    const kv = memoryKv();
    const s = await openWorldStore(GID, { kv });
    let made = 0;
    const make = async () => { made++; return newTransportKey(); };
    const a = await s.transportKey('11'.repeat(32), make);
    const b = await (await openWorldStore(GID, { kv })).transportKey('11'.repeat(32), make);
    assert.equal(a.secret, b.secret);
    assert.equal(made, 1);
    assert.notEqual((await s.transportKey('22'.repeat(32), make)).secret, a.secret);
  });
});

// ---------- World nodes on this store ----------

// On simulated time (test/lib/sim-world.js: real WorldNodes on a virtual clock and an in-memory network
// of RelayCore relays; NOTES.md "Simulated time for the World node's tests"), with the product's time
// constants and the World's speed-ups SIM_TEST. The test once ran on a dev relay in real time with
// shortened constants (TEST below: findWaitMs 1000); each wait that the time a lone node looks
// around bounds (2 * FIND_WAIT_MS + FIND_JITTER_MS: then it founds, or with founding 'never' waits)
// keeps that test's margin beyond it.
const TEST = { findWaitMs: 1000 };
const LOOK_MS = 2 * WORLD_NODE.FIND_WAIT_MS + WORLD_NODE.FIND_JITTER_MS;
const OLD_LOOK_MS = 2 * TEST.findWaitMs + WORLD_NODE.FIND_JITTER_MS;
const lookBound = (oldMs) => oldMs - OLD_LOOK_MS + LOOK_MS;

describe('World nodes on the page\'s store', () => {
  simTest('founding \'never\' waits (not founded) and founds only when asked; the chain continues from the store after a stop; start over, then take the set-aside World back', async (W) => {
    const kv = memoryKv();
    const { land, transport } = await W.keys('A');
    const node = (name, { store, founding }) => W.node(name, { store, land, transport, founding });
    const gid = await chain.genesisId(GENESIS);
    // 1. no pin, founding 'never': nobody there, the node waits and says why
    let store = await W.run(openWorldStore(gid, { kv }));
    let A = await node('A', { store, founding: 'never' });
    await W.run(A.start());
    await W.until(() => A.phase === 'waiting', lookBound(15000), () => `A waits (${A.phase})`);
    assert.equal(A.info().waiting.why, NOT_FOUNDED_WHY);
    assert.equal(A.info().founding, 'never');
    assert.equal(A.chain, null, 'it wrote no block 1 by itself');
    // 2. the player founds
    const f = await W.run(A.found());
    assert.equal(f.ok, true, f.why);
    await W.until(() => A.phase === 'live' && A.info().land && A.chain.head.height >= 4, 15000, 'A keeps its World with a land');
    assert.equal((await W.run(A.found())).ok, false, 'founding twice is refused');
    const b1 = A.info().block1;
    assert.match(b1, /^[0-9a-f]{64}$/);
    // the world has run past its last block before the stop, as it always had when the real-time test
    // stopped it: a keeper stopped at the very moment it cut a block makes no final block, and its
    // store's head stays its last snapshot (NOTES.md "Tests split: pure and real", finding 2)
    await W.until(() => A.chain.world.tickCount > A.chain.open.from, 5000, 'a tick after the last block');
    await W.run(A.stop());
    const saved = { h: A.chain.head.height, hash: A.chain.head.hash };
    // 3. back from the store: the same chain continues
    store = await W.run(openWorldStore(gid, { kv }));
    assert.equal(store.loaded.head.chain.height, saved.h, 'the head is the stopped node\'s');
    A = await node('A', { store, founding: 'never' });
    await W.run(A.start());
    await W.until(() => A.chain?.isKeeper && A.chain.head.height > saved.h + 2, lookBound(20000), () => `A continues (${A.phase} ${A.chain?.head.height})`);
    assert.equal(A._hashAt(saved.h), saved.hash, 'the same chain');
    assert.equal(A.info().block1, b1);
    assert.equal(A.counts.founded, 0);
    // 4. the player starts over: kept aside in this store; nobody holds the World: it waits
    const r = await W.run(A.startOver());
    assert.equal(r.ok, true, r.why);
    assert.equal(A.setAside.kind, 'startOver');
    const asides = await W.run(store.asides());
    assert.equal(asides.length, 1);
    assert.equal(asides[0].kind, 'startOver');
    assert.equal(asides[0].block1, b1);
    await W.until(() => A.phase === 'waiting', lookBound(20000), () => `A waits after its start over (${A.phase})`);
    assert.equal(store.loaded.head, null);
    // 5. take it back (the page: node stopped, the store's takeBack, a node started on it): a returner that takes over its chain
    const atAside = asides[0].height;
    await W.run(A.stop());
    const tb = await W.run(store.takeBack(asides[0].id));
    assert.equal(tb.ok, true, tb.why);
    const B = await node('A', { store, founding: 'never' });
    await W.run(B.start());
    assert.equal(B.returner, true, 'it comes back as a returning node');
    await W.until(() => B.chain?.isKeeper && B.chain.head.height > atAside + 2, lookBound(25000), () => `the taken-back World runs (${B.phase} ${B.chain?.head.height})`);
    assert.equal(B.info().block1, b1);
    assert.equal(B._hashAt(saved.h), saved.hash, 'the chain set aside, continued');
    assert.ok(B.info().land, 'its land is there');
    assert.deepEqual(await W.run(store.asides()), []);
    await W.run(B.stop());
  });
});
