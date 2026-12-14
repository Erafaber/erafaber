// The World's node: its rules (sim/world-chain.js's policy, the site configuration, the runner's
// guards) and scripts/world-node.mjs, the node in a process of its own, on real local relays
// (scripts/dev-relay.mjs) and real time. Contract: docs/plan/stage2.md "The World's node". Every
// other test of the node runs on simulated time (test/world-sim*.test.js, test/lib/sim-world.js; NOTES.md
// "Simulated time for the World node's tests"). Every wait is on a condition; bounds are generous so the
// tests hold under load. Tests run side by side (each has its own relay).
import { test as nodeTest, describe, after } from 'node:test';
import { AsyncLocalStorage } from 'node:async_hooks';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startDevRelay } from '../scripts/dev-relay.mjs';
import { dirBlock1, inTempDir } from '../scripts/world-node.mjs';
import { WorldNode, memoryChainStore, worldRooms, worldGenesis, OPEN_ROOM, TEST_PHASE_FACTS } from '../sim/world-node.js';
import { worldPolicy, keeperOrder, drawPlot } from '../sim/world-chain.js';
import * as chain from '../sim/chain.js';
import { World } from '../sim/world.js';
import { RelayLink, relayProvider } from '../client/relay-link.js';
import { newTransportKey } from '../client/relay-crypto.js';
import { SITE } from '../client/site-config.js';
import { CLOUD, RELAY_LIMITS, cloudLimits } from '../cloud/relay-config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAST = { backoffMs: 50, maxBackoffMs: 400, spreadMs: 20, reserveAfterMs: 300, ownSteadyMs: 400, tickMs: 50, connectTimeoutMs: 2000 };
const GENESIS = worldGenesis({ ...SITE.genesis, seed: 7 });   // a test World: never the site's
const TEST = { termBlocks: 5, landIntervalTicks: 10, findWaitMs: 1500, beatMs: 1000, beaconMs: 1500 };
// Each test stops what it started (its nodes, relays, processes, directories) when it ends, passed or
// failed. cleanup.push registers in the running test's own list (the file's list outside any test).
const scope = new AsyncLocalStorage();
const fileCleanup = [];
const relaysToClose = new Set();
const cleanup = { push: (f) => { (scope.getStore() ?? fileCleanup).push(f); } };
// every node at once, then the relays
async function closeAll(list) {
  const all = list.splice(0).reverse();
  await Promise.allSettled(all.filter((f) => !relaysToClose.has(f)).map(async (f) => f()));
  await Promise.allSettled(all.filter((f) => relaysToClose.has(f)).map(async (f) => { relaysToClose.delete(f); return f(); }));
}
const test = (name, fn) => nodeTest(name, (t) => {
  const own = [];
  return scope.run(own, async () => { try { return await fn(t); } finally { await closeAll(own); } });
});
after(() => closeAll(fileCleanup));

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
  relaysToClose.add(close); cleanup.push(close);
  return r;
}
async function landKey() {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']);
  return chain.keySigner(pair);
}
/** A node in this process. relays: {own, reserve}. */
async function node(name, { relays, store = memoryChainStore(), testOnly = TEST, pin = null } = {}) {
  const n = new WorldNode({
    genesis: GENESIS, land: await landKey(), transport: await newTransportKey(), name, relays, store, bridge: 'keeper', autoClaim: true, pin,
    net: { RelayLink, relayProvider, linkLimits: { workBits: 8 }, timing: FAST }, testOnly,
  });
  n.label = name;
  cleanup.push(() => n.stop({ save: false }));
  return n;
}
const live = (n) => n.phase === 'live' && n.chain;
const hasLand = (n) => live(n) && !!n.chain.world.getPlayerByPub(n.me) && n.info().land !== null;

describe('the World\'s node: rules and the runner', { concurrency: 3 }, () => {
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
    // (stdout and stderr are two pipes: the stderr line may come after the stdout event)
    await until(() => p1.err.includes(`block 1 = ${founded.block1}`), 5000, () => `the hash is printed (stderr: ${JSON.stringify(p1.err.slice(-300))})`);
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
});
