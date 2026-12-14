// One node of the World in a Node process (sim/world-node.js), for tests and experiments: it
// finds the World through the given relays (or, with no pin, writes its block 1), keeps or follows
// it, claims a land, and keeps its chain in a directory. Contract: docs/plan/stage2.md "The World's
// node" and "Block 1 is pinned".
//
//   node scripts/world-node.mjs --relay ws://127.0.0.1:7777 [--relay URL]... [--reserve URL]...
//        [--dir DIR] [--name NAME] [--seconds S] [--work-bits N] [--pin HASH | --pin-from DIR]
//        [--test-term-blocks N] [--test-land-interval-ticks N] [--test-find-wait-ms N]
//        [--test-beat-ms N] [--test-beacon-ms N] [--test-wait-hello-ms N] [--test-history-blocks N]
//        [--test-recent-ms N] [--test-back-wait-ms N] [--test-seed N]
//
// The pin (the hash of the World's block 1; with it the node never writes block 1, waits when
// nobody holds the World and refuses any other block 1): on the site's World, SITE.worldBlock1 of
// client/site-config.js (null until the maintainer founds the World: then this runner founds and
// prints the hash to write there); --pin HASH gives it (on the site's World it must equal
// SITE.worldBlock1 when that is set); --pin-from DIR reads it from a founded node's directory. A test
// World (--test-*) has no pin unless one is given. When this node writes block 1 it prints
// {"event":"founded","block1":HASH,...} on stdout and the hash on stderr.
//
// --dir: the node's storage directory; it MUST be inside the OS temp directory (default: a new
// one there). The node's keys (land key and transport key) are kept in DIR/world-node-key.json,
// made on first use: a throwaway identity for experiments, never a player's identity file.
// --test-*: speed-ups for tests ONLY (a shorter keeper term, a shorter land interval, shorter waits).
// They change the chain's rules, so a node given any of them runs a World of ANOTHER genesis
// (seed --test-seed, default 7, never the site's), and the site configuration cannot set them.
// Output: one JSON line per event (started, founded, status, role, waiting, setAside, tooFarBehind,
// claim, branch, deepFork, alarm, stopped) on stdout.
//
// As a module: dirChainStore(dir) (the chain store of sim/world-node.js on a directory) and
// nodeKeys(file) (the throwaway keys).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WorldNode, WORLD_NODE, worldGenesis, savedBlock1 } from '../sim/world-node.js';
import { keySigner } from '../sim/chain.js';
import { SITE } from '../client/site-config.js';
import { RelayLink, relayProvider, siteWork } from '../client/relay-link.js';
import { newTransportKey, transportKeyFrom } from '../client/relay-crypto.js';

const pad = (h) => String(h).padStart(12, '0');

/** Whether `p` is inside the OS temp directory (resolved, symlinks followed where they exist). */
export function inTempDir(p) {
  const real = (x) => { try { return fs.realpathSync(x); } catch { return path.resolve(x); } };
  const tmp = real(os.tmpdir());
  let dir = path.resolve(p);
  while (!fs.existsSync(dir) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  const r = real(dir) + path.resolve(p).slice(dir.length);
  return r === tmp || r.startsWith(tmp + path.sep);
}

/**
 * The chain store of sim/world-node.js in a directory: head.json ({text, chain}: the world at the
 * end of a sealed block), b/<height>.json (blocks), s/<height>.json (checkpoints). Every file is
 * written whole to a temporary name and renamed (atomic on POSIX). commit({..., pruneBelow, blocksBelow}):
 * checkpoints below pruneBelow and blocks at or below blocksBelow (default pruneBelow) are removed.
 * setAside(why): a saved chain the node does not continue (another block 1 than the pin, too far
 * behind, started over, given up whole) is moved whole into aside-<ms>-<n>/ (with why.json); the
 * newest WORLD_NODE.ASIDE_MAX are kept.
 */
export function dirChainStore(dir) {
  fs.mkdirSync(path.join(dir, 'b'), { recursive: true });
  fs.mkdirSync(path.join(dir, 's'), { recursive: true });
  const put = (file, value) => { const tmp = `${file}.tmp-${process.pid}`; fs.writeFileSync(tmp, JSON.stringify(value)); fs.renameSync(tmp, file); };
  const readAll = (sub) => fs.readdirSync(path.join(dir, sub)).filter((f) => /^\d{12}\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(dir, sub, f), 'utf8')));
  const headFile = path.join(dir, 'head.json');
  let chainQ = Promise.resolve();
  return {
    get loaded() {
      let head = null;
      try { head = JSON.parse(fs.readFileSync(headFile, 'utf8')); } catch { head = null; }
      return { head, blocks: readAll('b'), checkpoints: readAll('s') };
    },
    commit({ head, blocks = [], checkpoints = [], pruneBelow = -1, blocksBelow = pruneBelow } = {}) {
      const p = chainQ.then(() => {
        // blocks: one file per height, so only the ones below the bound are listed and removed (names sort by height)
        if (blocksBelow >= 0) {
          for (const f of fs.readdirSync(path.join(dir, 'b'))) {
            if (!/^\d{12}\.json$/.test(f) || Number(f.slice(0, 12)) > blocksBelow) continue;
            fs.rmSync(path.join(dir, 'b', f), { force: true });
          }
        }
        if (pruneBelow >= 0) for (const f of fs.readdirSync(path.join(dir, 's'))) if (/^\d{12}\.json$/.test(f) && Number(f.slice(0, 12)) < pruneBelow) fs.rmSync(path.join(dir, 's', f), { force: true });
        for (const b of blocks) if (b.h > blocksBelow) put(path.join(dir, 'b', `${pad(b.h)}.json`), b);
        for (const c of checkpoints) if (c.height >= pruneBelow) put(path.join(dir, 's', `${pad(c.height)}.json`), c);
        if (head) put(headFile, head);
      });
      chainQ = p.catch(() => {});
      return p;
    },
    flush() { return chainQ; },
    close() {},
    setAside(why) {
      const p = chainQ.then(() => {
        // aside-<ms>-<n>: names sort by age; only the newest WORLD_NODE.ASIDE_MAX are kept
        const taken = new Set(fs.readdirSync(dir));
        const ms = Date.now();
        let n = 0;
        while (taken.has(`aside-${ms}-${String(n).padStart(4, '0')}`)) n++;
        const to = path.join(dir, `aside-${ms}-${String(n).padStart(4, '0')}`);
        fs.mkdirSync(to, { recursive: true });
        for (const f of ['head.json', 'b', 's']) if (fs.existsSync(path.join(dir, f))) fs.renameSync(path.join(dir, f), path.join(to, f));
        fs.writeFileSync(path.join(to, 'why.json'), JSON.stringify(why));
        fs.mkdirSync(path.join(dir, 'b'), { recursive: true });
        fs.mkdirSync(path.join(dir, 's'), { recursive: true });
        const asides = fs.readdirSync(dir).filter((f) => /^aside-\d+(-\d+)?$/.test(f)).sort();
        for (const old of asides.slice(0, Math.max(0, asides.length - WORLD_NODE.ASIDE_MAX))) fs.rmSync(path.join(dir, old), { recursive: true, force: true });
        return to;
      });
      chainQ = p.catch(() => {});
      return p;
    },
  };
}

/** The hash of block 1 of the chain saved in a node's directory (null when it says none). */
export function dirBlock1(dir) {
  if (!fs.existsSync(path.join(dir, 'head.json'))) return null;
  return savedBlock1(dirChainStore(dir).loaded);
}

/** Throwaway keys of a node in `file` (made on first use): {land: {pub, sign}, transport: {pub, secret}}. */
export async function nodeKeys(file) {
  let saved = null;
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { saved = null; }
  let pkcs8, tsecret;
  if (saved && typeof saved.land === 'string' && typeof saved.transport === 'string') {
    pkcs8 = Buffer.from(saved.land, 'hex');
    tsecret = saved.transport;
  } else {
    const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    pkcs8 = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
    tsecret = (await newTransportKey()).secret;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ note: 'throwaway keys of scripts/world-node.mjs (not a player identity)', land: pkcs8.toString('hex'), transport: tsecret }), { mode: 0o600 });
  }
  const priv = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'Ed25519' }, true, ['sign']);
  const jwk = await crypto.subtle.exportKey('jwk', priv);
  const pubKey = await crypto.subtle.importKey('jwk', { kty: jwk.kty, crv: jwk.crv, x: jwk.x }, { name: 'Ed25519' }, true, ['verify']);
  return { land: await keySigner({ privateKey: priv, publicKey: pubKey }), transport: await transportKeyFrom(tsecret) };
}

async function main() {
  const argv = process.argv.slice(2);
  const all = (name) => argv.flatMap((a, i) => (a === name && argv[i + 1] !== undefined ? [argv[i + 1]] : []));
  const one = (name, dflt = null) => { const v = all(name); return v.length ? v[v.length - 1] : dflt; };
  const num = (name) => { const v = one(name); if (v === null) return undefined; const n = Number(v); if (!Number.isInteger(n) || n < 0) { console.error(`world-node: ${name} is a whole number`); process.exit(2); } return n; };
  const own = all('--relay'), reserve = all('--reserve');
  if (!own.length && !reserve.length) { console.error('world-node: give at least one --relay (or --reserve) URL'); process.exit(2); }
  const dir = path.resolve(one('--dir') || fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-world-node-')));
  if (!inTempDir(dir)) { console.error(`world-node: --dir must be inside the OS temp directory (${os.tmpdir()})`); process.exit(2); }
  const testOnly = {};
  for (const [flag, key] of [['--test-term-blocks', 'termBlocks'], ['--test-land-interval-ticks', 'landIntervalTicks'], ['--test-find-wait-ms', 'findWaitMs'], ['--test-beat-ms', 'beatMs'], ['--test-beacon-ms', 'beaconMs'], ['--test-wait-hello-ms', 'waitHelloMs'],
    ['--test-history-blocks', 'historyBlocks'], ['--test-recent-ms', 'recentMs'], ['--test-back-wait-ms', 'backWaitMs']]) {
    const v = num(flag);
    if (v !== undefined) testOnly[key] = v;
  }
  const testing = Object.keys(testOnly).length > 0;
  let genesis = worldGenesis(SITE.genesis);
  if (testing) {
    const seed = num('--test-seed') ?? 7;
    if (seed === SITE.genesis.seed) { console.error('world-node: test speed-ups never run on the site\'s World: --test-seed must differ from SITE.genesis.seed'); process.exit(2); }
    genesis = { ...genesis, seed };
  }
  // the pin: the hash of the World's block 1
  let pin = testing ? null : (SITE.worldBlock1 ?? null);
  const pinArg = one('--pin'), pinFrom = one('--pin-from');
  if (pinArg !== null && pinFrom !== null) { console.error('world-node: --pin and --pin-from exclude each other'); process.exit(2); }
  if (pinArg !== null || pinFrom !== null) {
    const p = pinArg !== null ? pinArg : dirBlock1(path.resolve(pinFrom));
    if (typeof p !== 'string' || !/^[0-9a-f]{64}$/.test(p)) { console.error(pinArg !== null ? 'world-node: --pin is the hash of block 1 (64 hex)' : `world-node: --pin-from ${pinFrom}: no saved chain that says its block 1`); process.exit(2); }
    if (!testing && SITE.worldBlock1 && p !== SITE.worldBlock1) { console.error('world-node: the site\'s World is pinned to SITE.worldBlock1: another pin would be another World'); process.exit(2); }
    pin = p;
  }
  const bits = num('--work-bits');
  const keys = await nodeKeys(path.join(dir, 'world-node-key.json'));
  const node = new WorldNode({
    genesis, land: keys.land, transport: keys.transport, name: one('--name', 'Node'), relays: { own, reserve },
    net: { RelayLink, relayProvider, linkLimits: bits !== undefined ? { workBits: bits } : siteWork(SITE) },
    store: dirChainStore(dir), testOnly: testing ? testOnly : null, pin,
    log: (line) => process.stderr.write(`world-node: ${line}\n`),
  });
  const out = (event, data) => process.stdout.write(`${JSON.stringify({ event, at: Date.now(), ...data })}\n`);
  node.on('role', (role) => out('role', { role, info: node.info() }));
  node.on('claim', (c) => out('claim', c));
  node.on('branch', (b) => out('branch', b));
  node.on('deepFork', (d) => out('deepFork', d));
  node.on('alarm', (a) => out('alarm', a));
  node.on('waiting', (w) => out('waiting', w));
  node.on('setAside', (a) => out('setAside', a));
  node.on('tooFarBehind', (r) => out('tooFarBehind', r));
  node.on('founded', (f) => {
    out('founded', f);
    process.stderr.write(`world-node: this node founded the World; block 1 = ${f.block1}${testing ? '' : ' (the deploy delivery writes it into client/site-config.js SITE.worldBlock1)'}\n`);
  });
  await node.start();
  out('started', { dir, land: keys.land.pub, genesis: node.gid, pin, testOnly: testing ? testOnly : null });
  const status = setInterval(() => out('status', { info: node.info() }), 5000);
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    clearInterval(status);
    await node.stop();
    out('stopped', { info: node.info() });
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  const seconds = num('--seconds');
  if (seconds) setTimeout(stop, seconds * 1000);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => { console.error(`world-node: ${err && err.stack || err}`); process.exit(1); });
}
