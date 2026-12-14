// Test Worlds on simulated time (NOTES.md "Simulated time for the World node's tests"): real
// WorldNodes (sim/world-node.js) on a virtual clock (test/lib/sim-clock.js) and an in-memory network
// (test/lib/sim-net.js). Every key, every random choice and the clock's start come from the seed,
// so a test is the same history on every run.
//
//   const W = simWorld({ seed: 'my test', relays: { own: ['wss://own.sim'], reserve: [] } })
//   const A = await W.node('A', { testOnly, pin, founding, store, land, transport, ... })   // keys from the seed and the name
//   await W.run(A.start())                         // drive the clock until a promise settles ...
//   await W.until(() => hasLand(A), 20000, 'A founds')   // ... or a condition holds (virtual ms bound)
//   W.now()                                        // virtual ms since 1970
//   const S = await W.stranger('S1')               // a key outside the World, with its own link in its rooms
//   W.relay(url).down() / up(); W.net.cut('A') / restore('A')
//   await W.close()                                // stops every node and link, gives the clock back
//
// A promise that needs time (stop(), submit(), anything waiting for a block) settles only while
// something drives the clock: await it through W.run(), never bare.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WorldNode, memoryChainStore, worldRooms, worldGenesis, savedBlock1 } from '../../sim/world-node.js';
import { worldBlock1 } from '../../sim/world-chain.js';
import * as chain from '../../sim/chain.js';
import { transportKeyFrom } from '../../client/relay-crypto.js';
import { SITE } from '../../client/site-config.js';
import { sha256Sync } from '../../sim/relay-work.js';
import { SimClock, rng } from './sim-clock.js';
import { SimNet } from './sim-net.js';

/** The test World of the former test/world-node.test.js (never the site's). */
export const GENESIS = worldGenesis({ ...SITE.genesis, seed: 7 });
/** The former test/world-node.test.js's speed-ups (a short term, lands every second, faster looking, beats, beacons). */
export const TEST = Object.freeze({ termBlocks: 5, landIntervalTicks: 10, findWaitMs: 1500, beatMs: 1000, beaconMs: 1500 });
/**
 * The speed-ups simulated tests keep by default: only the World's rules (a term of 5 blocks, a land
 * every second), which cost simulated work, not waiting. Every time constant is the product's
 * (WORLD_NODE), free on the virtual clock, unless a test is about one.
 */
export const SIM_TEST = Object.freeze({ termBlocks: 5, landIntervalTicks: 10 });
/**
 * The former test/world-node.test.js's relay timing (client/relay-link.js RELAY_TIMING shortened). Simulated tests
 * use the product's unless a test needs this one, and say why.
 */
export const FAST_RELAY_TIMING = Object.freeze({ backoffMs: 50, maxBackoffMs: 400, spreadMs: 20, reserveAfterMs: 300, ownSteadyMs: 400, tickMs: 50, connectTimeoutMs: 2000 });

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const PKCS8_ED25519 = '302e020100300506032b657004220420';

/** An Ed25519 land key from a seed string: {pub, sign}. */
export async function seededLandKey(seed) {
  const s = sha256Sync(`land:${seed}`);
  const pkcs8 = new Uint8Array(16 + 32);
  pkcs8.set(PKCS8_ED25519.match(/../g).map((x) => parseInt(x, 16)), 0);
  pkcs8.set(s, 16);
  const subtle = globalThis.crypto.subtle;
  const privateKey = await subtle.importKey('pkcs8', pkcs8, { name: 'Ed25519' }, true, ['sign']);
  const jwk = await subtle.exportKey('jwk', privateKey);
  const publicKey = await subtle.importKey('jwk', { kty: jwk.kty, crv: jwk.crv, x: jwk.x }, { name: 'Ed25519' }, true, ['verify']);
  return chain.keySigner({ privateKey, publicKey });
}
/** A relay transport key from a seed string: {pub, secret}. */
export const seededTransportKey = (seed) => transportKeyFrom(hex(sha256Sync(`transport:${seed}`)));

export const live = (n) => n.phase === 'live' && !!n.chain;
export const hasLand = (n) => live(n) && !!n.chain.world.getPlayerByPub(n.me) && n.info().land !== null;
export const hashAt = (n, h) => n._hashAt(h);
export const keeperOf = (nodes) => nodes.find((n) => live(n) && n.chain.isKeeper);

/**
 * seed: any string (keys, random choices). relays: the URLs every node uses by default (each becomes a
 * SimRelay). latencyMs: one way, client to relay. epoch: the virtual start. fastCrypto: see
 * test/lib/sim-clock.js (SIM_CRYPTO=webcrypto in the environment turns it off: the same histories, slower).
 */
export function simWorld({ seed = 'world', relays = { own: ['wss://own.sim'], reserve: [] }, latencyMs = 20, epoch, fastCrypto = process.env.SIM_CRYPTO !== 'webcrypto' } = {}) {
  const clock = new SimClock({ seed, fastCrypto, ...(epoch === undefined ? {} : { epoch }) });
  const net = new SimNet(clock, { seed, latencyMs });
  for (const url of [...relays.own, ...relays.reserve]) net.relay(url);
  const nodes = [];
  const links = [];
  const W = {
    clock, net, seed, relays,
    now: () => clock.now(),
    relay: (url) => net.relays.get(url),
    /** Drives the clock until `target` (a promise, or a function whose truthy value is returned). */
    run: (target, opts) => clock.run(target, opts),
    /** the former test/world-node.test.js's until(): a condition within `ms` of VIRTUAL time. */
    until: (fn, ms, what) => clock.run(fn, { maxMs: ms, what }),
    advance: (ms) => clock.advance(ms),
    sleep: (ms) => clock.run(clock.sleep(ms)),
    keys: async (name) => ({ land: await seededLandKey(`${seed}:${name}`), transport: await seededTransportKey(`${seed}:${name}`) }),
    rooms: async () => worldRooms(await chain.genesisId(GENESIS)),

    /** A WorldNode named `name` (also its network owner): the former test/world-node.test.js's node(). */
    async node(name, { relays: r = relays, store = memoryChainStore(), land = null, transport = null, testOnly = SIM_TEST, bridge = 'keeper', autoClaim = true, pin = null, founding = 'auto', net: netOpts = {}, owner = name } = {}) {
      const k = land && transport ? { land, transport } : await W.keys(name);
      const n = new WorldNode({
        genesis: GENESIS, land: land || k.land, transport: transport || k.transport, name, relays: r, store, bridge, autoClaim, pin, founding,
        net: net.endpoint(owner, netOpts), testOnly, now: clock.now, timers: clock.timers, random: rng(`${seed}:${owner}:node:${nodes.length}`),
      });
      n.label = name;
      n.events = { branch: [], claim: [], deepFork: [], role: [], waiting: [], setAside: [], founded: [], tooFarBehind: [] };
      for (const e of Object.keys(n.events)) n.on(e, (x) => n.events[e].push(x));
      n.on('role', (x) => clock.note(`role ${name} ${x}`));
      nodes.push(n);
      return n;
    },

    /**
     * A key never registered on any chain, with its own link joined to the World's main and open rooms
     * (onMessage(m, S) hears what it is sent; hears: false, nothing). → {land, transport, link, rooms, send(room, obj)}
     */
    async stranger(name, { relays: r = relays, onMessage = null, linkLimits = {}, hears = true } = {}) {
      const k = await W.keys(name);
      const gid = await chain.genesisId(GENESIS);
      const rooms = worldRooms(gid);
      const ep = net.endpoint(name, { linkLimits });
      const S = { ...k, rooms, gid };
      S.link = new ep.RelayLink({
        provider: ep.relayProvider({ own: r.own, reserve: r.reserve }), genesis: gid, land: k.land, transport: k.transport,
        accept: [], limits: ep.linkLimits, onMessage: (m) => onMessage?.(m, S),
      });
      // hears: false: a key that only talks drops what it is sent unread (it costs the test nothing)
      if (!hears) S.link._queue = () => {};
      links.push(S.link);
      await S.link.join(rooms.main);
      await S.link.join(rooms.open, { open: true });
      S.send = (room, obj) => S.link.send(room, typeof obj === 'string' ? obj : JSON.stringify(obj)).catch(() => {});
      return S;
    },

    /** Every node at the same block at a common height >= minHeight, no state alarm; → that height. */
    async oneChain(list, { ms = 40000, minHeight = 1, what = 'one chain' } = {}) {
      let h = 0;
      await W.until(() => {
        if (!list.every(live)) return false;
        h = Math.min(...list.map((n) => n.chain.head.height));
        if (h < minHeight) return false;
        const x = hashAt(list[0], h);
        return x && list.every((n) => hashAt(n, h) === x);
      }, ms, () => `${what} (heights ${list.map((n) => `${n.label}:${n.chain?.head.height}`).join(' ')})`);
      for (const n of list) assert.equal(n.chain.alarms.length, 0, `${n.label}: no state hash alarm`);
      return h;
    },

    /** Two followers at one height with one world state. */
    async sameWorld(a, b, ms = 20000) {
      await W.until(() => {
        if (!live(a) || !live(b) || a.chain.isKeeper || b.chain.isKeeper) return false;
        if (a.chain.head.height !== b.chain.head.height) return false;
        return a.chain.world.stateHash() === b.chain.world.stateHash() && a.chain.world.tickCount === b.chain.head.tick;
      }, ms, `${a.label} and ${b.label} at one height with one state`);
    },

    /**
     * The founding ceremony of a test World (the former test/world-node.test.js foundAndPin): a node with no pin
     * founds, runs to minHeight and stops. → {store, land, transport, pin, head}
     */
    async foundAndPin({ label = 'Founder', store = memoryChainStore(), minHeight = 4, testOnly = SIM_TEST } = {}) {
      const F = await W.node(label, { store, testOnly });
      await W.run(F.start());
      await W.until(() => hasLand(F) && F.chain.head.height >= minHeight, 30000, `${label} founds`);
      assert.equal(F.events.founded.length, 1, 'the founder is told it founded, with the hash of block 1');
      const pin = F.events.founded[0].block1;
      assert.equal(pin, F.first.hash);
      assert.equal(F.info().block1, pin);
      assert.equal(worldBlock1(F.chain.seqs), pin, 'the chain state commits to block 1 from block 2 on');
      const head = { h: F.chain.head.height, hash: F.chain.head.hash, tick: F.chain.head.tick };
      await W.run(F.stop());
      assert.equal(savedBlock1(store.loaded), pin);
      return { store, land: F.land, transport: F.transport, pin, head };
    },

    /**
     * A store whose methods do real I/O (scripts/world-node.mjs dirChainStore): every promise it returns
     * is tracked, so the clock settles only once the files are written (test/lib/sim-clock.js).
     */
    trackedStore(store) {
      return new Proxy(store, {
        get(target, key) {
          const v = Reflect.get(target, key, target);
          if (typeof v !== 'function') return v;
          return (...args) => { const r = v.apply(target, args); return r && typeof r.then === 'function' ? clock.track(r) : r; };
        },
      });
    },

    /** The nodes made so far. */
    nodes,

    /** Stops every node (abruptly: nothing more is published) and link, then closes the clock. */
    async close() {
      try {
        for (const n of nodes) if (n.phase !== 'stopped') await clock.run(n.stop({ save: false, abrupt: true }), { maxMs: 60000, what: `${n.label} stops` }).catch(() => {});
        for (const l of links) { try { l.close(); } catch { /* closed */ } }
      } finally { clock.close(); }
    },
  };
  return W;
}

/** The default relays of simTest: one own relay. */
export const ONE_RELAY = Object.freeze({ own: Object.freeze(['wss://own.sim']), reserve: Object.freeze([]) });

/**
 * A node:test test on its own simulated World (seeded with the test's name), closed (nodes, links,
 * clock) whatever happens; its diagnostics give the virtual time, the wall time and the trace digest.
 * fn(W, t). opts: relays (default ONE_RELAY), latencyMs, and node:test options (todo, skip).
 * SIM_SEED=k in the environment adds k to every seed: another history of each test, as deterministic
 * (a sweep over k explores keeper orders, spreads and choices the default seed does not).
 */
export function simTest(name, fn, { relays = ONE_RELAY, latencyMs, ...opts } = {}) {
  const seed = process.env.SIM_SEED ? `${name}#${process.env.SIM_SEED}` : name;
  return test(name, opts, async (t) => {
    const W = simWorld({ seed, relays: { own: [...relays.own], reserve: [...relays.reserve] }, ...(latencyMs === undefined ? {} : { latencyMs }) });
    const wall = performance.now();
    try { await fn(W, t); } finally {
      await W.close();
      t.diagnostic(`virtual ${(W.clock.elapsed / 1000).toFixed(1)} s in ${Math.round(performance.now() - wall)} ms of wall time; ${W.clock.stats.fired} timers, ${W.clock.stats.cryptoOps} WebCrypto calls (${W.clock.stats.fastOps} fast); trace ${W.clock.digest().slice(0, 16)}`);
    }
  });
}
