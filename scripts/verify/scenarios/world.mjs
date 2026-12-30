// (14) The World's node (stage 2 "world-node"): several nodes, each a separate Node process running
// scripts/world-node.mjs, keep ONE World on one chain through the project's relay function (the
// local Worker, cloud/dev.mjs: `wrangler dev --local`) as the own relay and a local
// scripts/dev-relay.mjs as the reserve. No browser (it runs with --no-browser).
//
// Set-up: a copy of the sources whose client/site-config.js has the test World's seed (the
// runner's --test-seed: test speed-ups never run on the site's World, so the Worker must serve the
// test World's genesis to check its proof of work), built with the local reserve and a low
// difficulty, and the Worker started on it with the published cloud/wrangler.jsonc (paths only
// changed). If the local Worker does not start, the scenario fails with wrangler's output.
//
// Every node is `node --import scripts/verify/lib/world-proc.mjs scripts/world-node.mjs ...`: the
// real runner (flags, directory store in the OS temp dir, throwaway keys) with a preload that
// answers the scenario's questions over IPC and, when asked, sends signed move orders of the
// node's land. Test speed-ups: the runner's --test-* flags and a faster relay-link timing.
//
//  1. Start: A finds nobody and writes block 1 (its own claim in it); B, C, D (one after the other)
//     find the World, sync from a snapshot and claim lands by the draw (each claim's draw signature by
//     its keeper verified, the plot held equals drawPlot of it, plots distinct, 4 of 24 taken). Every
//     node is served by the Worker; the keeper bridges to the reserve.
//  2. Orders: every node sends a signed move order every ORDER_MS while the keeper role passes at least
//     MIN_TERMS times. Then: every order whose submit resolved is in a block, no land command is in two
//     blocks; blocks at one a second and ticks at real time; no block beyond real time since t0; one
//     chain on every node (the same block hash at a common height) and the same world state hash at the
//     same height on every follower; no state hash alarm.
//  3. The keeper's process is killed (SIGKILL by PID): a replacement's first block within SILENCE_MS +
//     rank x RANK_STEP_MS + TAKEOVER_SLACK_MS of the killed keeper's last block, and the chain goes on
//     as one chain. The killed node is started again from its directory and catches up (no snapshot).
//  4. The Worker is stopped: the nodes report the reserve and the chain goes on as one chain through
//     it; the Worker is started again on the same port: the nodes are back on it (not on the reserve)
//     and the chain goes on, with no state hash alarm.
//  5. A node the own relay refuses (its own relay a dead address), once the World is older than
//     CLOSE_TICKS: E runs the product's join path unchanged (FIND_WAIT_MS, RELAY_TIMING): its hello
//     reaches a land of the World before it decides, and it writes no block 1 of its own (E is then
//     stopped). E2, the same with the scenario's speed-ups and a 3 s find wait, joins through the
//     keeper's bridge, its orders are in blocks once, and it follows the one chain.
//  6. Every node is stopped (SIGTERM, together): the World sleeps. The node with the highest saved head
//     is started again alone: it is restored at that head (same hash), founds nothing, takes over, and
//     its next block links to the saved head and starts at its tick.
//  7. A liar: another node, started again from its directory, serves snapshots whose world was altered
//     (state hash differs from its block). A fresh node with no storage asks it first (the liar answers
//     hellos at once, and a newcomer asks a non-keeper first; the honest node serves no snapshot until
//     the fresh node has refused the liar's: op 'snaps'): the snapshot is refused for its state
//     hash; the fresh node ends on the honest chain with the honest world state and writes no block 1
//     of its own.
//  8. Block 1 pinned (docs/plan/stage2.md "Block 1 is pinned"): the hash of block 1 is read from the
//     founder's output (its `founded` line, the same as its saved directory's block 1). Every node is
//     stopped; from now on every node runs with --pin HASH. A fresh node alone finds nobody and WAITS
//     (role 'waiting', founding nothing), saying hello at most once per its wait interval. The holder
//     with the highest saved head returns pinned: its chain is continued (not set aside), block head+1
//     links to its saved head; the waiting node joins (a snapshot, a land, the pinned block 1); a
//     second holder returns pinned and catches up: one chain on all three, no state hash alarm. The
//     three run with a test-shortened history (--test-history-blocks HIST_BLOCKS, --test-recent-ms).
//  9. Returning (docs/plan/stage2.md "Returning to the World"): a node stopped for less than the kept
//     history returns and re-runs blocks (no snapshot, nothing set aside, one chain); a node stopped
//     until no land keeps its head any more returns, finds itself too far behind (every land that
//     answered: `notKept`), sets its chain aside, syncs as a new node and holds its land again (the same
//     plot): one chain on all three, no state hash alarm.
//
// Each node shows the Worker its own client address (CF-Connecting-IP, as players on separate
// machines); the reserve's per-address open-room budget is raised for the same reason.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Report, sleep } from '../lib/check.mjs';
import { startDevRelay } from '../../dev-relay.mjs';
import { startCloudDev, freePort } from '../../../cloud/dev.mjs';
import { RELAY_PATH } from '../../../cloud/relay-config.js';
import { SITE } from '../../../client/site-config.js';
import { WORLD_NODE, OPEN_ROOM, WAITING_WHY } from '../../../sim/world-node.js';
import { dirBlock1 } from '../../world-node.mjs';
import { CONFIG } from '../../../sim/config.js';

export const name = 'world';
export const description = 'World node: 5 node processes (scripts/world-node.mjs) on the local Worker + a reserve: block 1, joins by snapshot, land draw, orders across >= 3 keeper terms each once, one chain and state, killed keeper replaced, Worker down/up via the reserve, reserve-only node, sleep and wake from storage, a liar\'s snapshot refused, block 1 pinned (a fresh node waits, a holder returns, one chain), returning within the kept history (blocks) and beyond it (start over) (no browser)';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const RUNNER = path.join(ROOT, 'scripts', 'world-node.mjs');
const PRELOAD = pathToFileURL(path.join(ROOT, 'scripts', 'verify', 'lib', 'world-proc.mjs')).href;
const HZ = CONFIG.TICK_HZ;
const TEST_SEED = 7;              // the runner's --test-seed (default): the scenario's World, never the site's
const BITS = 10;                  // proof-of-work difficulty of the scenario's site (the Worker checks it; the nodes search at it)
const TERM = 5;                   // --test-term-blocks: a keeper term of 5 blocks (5 s)
// The test speed-ups. The keeper's roster beacon keeps the product's 30 s (no --test-beacon-ms): a
// faster beacon would hide how a newcomer finds the World (it must find it by its own hellos).
const TEST_FLAGS = ['--test-term-blocks', String(TERM), '--test-land-interval-ticks', '10', '--test-beat-ms', '1000',
  '--test-seed', String(TEST_SEED), '--work-bits', String(BITS)];
const FAST_FIND = ['--test-find-wait-ms', '1500'];
// the relay link's timing for the test (client/relay-link.js RELAY_TIMING: 5 s to the reserve, 30 s steady to leave it)
const TIMING = { backoffMs: 200, maxBackoffMs: 1500, reserveAfterMs: 400, ownSteadyMs: 3000, spreadMs: 30, tickMs: 100, connectTimeoutMs: 3000 };
// thresholds
const START_MS = 60000;           // the local Worker answers within this
const FOUND_MS = 15000;           // A writes block 1 and holds its land within this
const JOIN_MS = 30000;            // each of B, C, D synced and hold a land within this
const ORDER_MS = 250;             // each node sends an order every 250 ms
const MIN_TERMS = 3;              // the keeper role passes over at least 3 terms ...
const MIN_KEEPERS = 2;            // ... held by at least 2 different lands
const TERMS_MS = 45000;           // ... within this
const SETTLE_MS = 15000;          // every resolved order is in a block within this after the pump stops
const BLOCK_RATE = [0.8, 1.3];    // blocks per wall second while the World runs (a new keeper's first block is short)
const TICK_RATE = [0.9, 1.05];    // world ticks per wall second / TICK_HZ
const TAKEOVER_SLACK_MS = 2500;   // propagation and pulse allowance on top of SILENCE_MS + rank x RANK_STEP_MS (docs/plan/stage2.md)
const CONTINUE_BLOCKS = 4;        // "the chain goes on": this many blocks past the event, one chain
const RESERVE_MS = 12000;         // Worker stopped: every node on the reserve, the chain going on, within this
const BACK_MS = 20000;            // Worker restarted: every node back on it within this
const ONE_CHAIN_MS = 20000;
const WAKE_MS = 15000;            // a node started alone on a sleeping World continues it within this
const E_DECIDE_MS = 15000;        // the reserve-only node with the product's timing (5 s to the reserve, 8 to 10 s find wait) has found the World or founded within this
const E2_FIND_MS = 3000;          // E2's find wait (the scenario's speed-ups otherwise)
const E_JOIN_MS = 30000;          // E2 holds a land in the World within this
const E_ORDERS = 8;               // orders E sends once it is in
const LIAR_MS = 45000;            // the fresh node refused the liar's snapshot and follows the honest chain within this
const WAIT_HELLO_MS = 2000;       // step 8: the waiting node's hello interval (--test-wait-hello-ms; the product's is WORLD_NODE.WAIT_HELLO_MS)
const WAIT_WATCH_MS = 8000;       // step 8: how long the waiting node's hellos are counted
const PIN_JOIN_MS = 40000;        // step 8: the waiting node holds a land in the pinned World within this after a holder returns
const HIST_BLOCKS = 40;           // steps 8-9: the history each node keeps (--test-history-blocks; the product's is WORLD_NODE.HISTORY_BLOCKS)
const HIST_FLAGS = ['--test-history-blocks', String(HIST_BLOCKS), '--test-recent-ms', '8000', '--test-back-wait-ms', '2000'];
const SHORT_AWAY_MS = 5000;       // step 9: a node stopped this long returns by re-running blocks
const BEYOND_MS = 120000;         // step 9: the World's lands keep none of the long-stopped node's blocks within this
const RETURN_MS = 45000;          // step 9: a returning node is back in the one chain within this

/** scripts/build-site.mjs of `root` into `out`. */
function build(root, out, args) {
  const env = { ...process.env };
  for (const k of ['ERAFABER_OWN_RELAYS', 'ERAFABER_RESERVE_RELAYS', 'ERAFABER_WORK_BITS']) delete env[k];
  const res = spawnSync(process.execPath, [path.join(root, 'scripts/build-site.mjs'), '--old', '--out', out, ...args], { cwd: root, env, encoding: 'utf8' });
  return { status: res.status, stderr: res.stderr || '', stdout: res.stdout || '' };
}

async function until(fn, ms, every = 150) {
  const end = Date.now() + ms;
  for (;;) {
    let v;
    try { v = await fn(); } catch { v = null; }
    if (v) return v;
    if (Date.now() > end) return null;
    await sleep(every);
  }
}

/** One node process: the runner with the scenario's preload. */
function spawnNode(x, label, { own, reserve, dir, liar = false, product = false, find = null, extra = [] }) {
  const base = label.split('-')[0];
  if (!x.addresses.has(base)) x.addresses.set(base, `10.77.0.${x.addresses.size + 1}`);
  fs.mkdirSync(dir, { recursive: true });
  // product: the product's find wait (FIND_WAIT_MS) and relay timing (RELAY_TIMING) on the join path
  const args = ['--import', PRELOAD, RUNNER, '--dir', dir, '--name', label, ...TEST_FLAGS, ...(product ? [] : find ? ['--test-find-wait-ms', String(find)] : FAST_FIND)];
  for (const u of own) args.push('--relay', u);
  for (const u of reserve) args.push('--reserve', u);
  args.push(...extra);
  const env = { ...process.env, ERAFABER_VERIFY_WORLD: JSON.stringify({ timing: product ? null : TIMING, liar, address: x.addresses.get(base), workerOrigin: x.workerOrigin }) };
  const proc = spawn(process.execPath, args, { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  const n = { label, dir, own, reserve, proc, pid: proc.pid, lines: [], err: '', calls: new Map(), seq: 0, exited: false, liar };
  let buf = '';
  proc.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); try { n.lines.push(JSON.parse(line)); } catch { /* not JSON */ } }
  });
  proc.stderr.on('data', (d) => { n.err = (n.err + d).slice(-20000); });
  proc.on('message', (m) => { const c = n.calls.get(m?.id); if (c) { n.calls.delete(m.id); if (m.ok) c.resolve(m.value); else c.reject(new Error(m.error)); } });
  n.exit = new Promise((resolve) => proc.on('exit', (code, signal) => { n.exited = true; for (const c of n.calls.values()) c.reject(new Error('exited')); n.calls.clear(); resolve({ code, signal }); }));
  n.ask = (op, a = {}, ms = 5000) => {
    if (n.exited) return Promise.reject(new Error(`${label} exited`));
    const id = ++n.seq;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { n.calls.delete(id); reject(new Error(`${label}: no answer to ${op}`)); }, ms);
      n.calls.set(id, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
      try { proc.send({ id, op, ...a }); } catch (e) { clearTimeout(t); n.calls.delete(id); reject(e); }
    });
  };
  n.state = () => n.ask('state');
  x.procs.push(n);
  return n;
}
async function stopNode(n, signal = 'SIGTERM', ms = 15000) {
  if (n.exited) return true;
  try { process.kill(n.pid, signal); } catch { return true; }
  const done = await Promise.race([n.exit.then(() => true), sleep(ms).then(() => false)]);
  if (!done) { try { process.kill(n.pid, 'SIGKILL'); } catch { /* gone */ } await n.exit; }
  return done;
}
const states = (ns) => Promise.all(ns.map((n) => n.state()));
const hasLand = (s) => s && s.info && s.info.phase === 'live' && s.info.land !== null;
/** One chain: every node live, the same block hash at the lowest head among them (>= minHeight). → that height. */
async function oneChain(ns, minHeight, ms = ONE_CHAIN_MS) {
  let last = null;
  const h = await until(async () => {
    const ss = await states(ns);
    last = ss.map((s, i) => `${ns[i].label}:${s.height}`).join(' ');
    if (!ss.every((s) => s.info.phase === 'live' && s.height !== null)) return null;
    const low = Math.min(...ss.map((s) => s.height));
    if (low < minHeight) return null;
    // the lowest head, or the highest height every node keeps the hash of
    for (let hh = low; hh >= Math.max(minHeight, low - 5); hh--) {
      const hs = ss.map((s) => s.hashes[hh]);
      if (hs.every((x) => x && x === hs[0])) return hh;
    }
    return null;
  }, ms);
  return { h, heights: last };
}

export async function run(ctx) {
  const r = new Report();
  const m = r.metrics;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-world-'));
  const x = { procs: [], dev: null, reserve: null, addresses: new Map(), workerOrigin: null };
  const tRun = Date.now();
  m.phaseS = {};
  const mark = (k) => { m.phaseS[k] = +((Date.now() - tRun) / 1000).toFixed(1); };
  try {
    // ---- the reserve, the scenario's site, the Worker ----
    // the reserve stands for public relays, where each player has its own address: its per-address
    // open-room budget is raised (every node here connects from 127.0.0.1), as in test/world-sim*.test.js
    x.reserve = await startDevRelay({ port: 0, limits: { openBurst: 10000, openPerSecond: 1000 } });
    const copy = path.join(tmp, 'src');
    for (const d of ['client', 'net', 'sim', 'scripts']) fs.cpSync(path.join(ROOT, d), path.join(copy, d), { recursive: true, filter: (s) => !s.includes(`${path.sep}verify${path.sep}`) });
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(copy, 'node_modules'), 'dir');
    const cfgFile = path.join(copy, 'client/site-config.js');
    const cfgSrc = fs.readFileSync(cfgFile, 'utf8');
    const seeded = cfgSrc.replace(/(genesis:\s*\{\s*seed:\s*)\d+/, `$1${TEST_SEED}`);
    r.ok('the scenario\'s site configuration has the test World\'s seed', seeded !== cfgSrc && TEST_SEED !== SITE.genesis.seed, { site: SITE.genesis.seed, test: TEST_SEED });
    fs.writeFileSync(cfgFile, seeded);
    const siteDir = path.join(tmp, 'site');
    const b = build(copy, siteDir, ['--reserve-relay', x.reserve.url, '--work-bits', String(BITS)]);
    r.ok(`build-site of the scenario's site (test seed, the local reserve, difficulty ${BITS})`, b.status === 0, b.stderr.slice(0, 400));
    if (b.status !== 0) return r.result();
    const { SITE: S } = await import(pathToFileURL(path.join(siteDir, 'site-config.js')).href);
    r.equal('the built site: own relay /relay, the local reserve, the World\'s open room, the difficulty, the test seed',
      { relays: S.relays, open: S.relayOpenRooms, work: S.relayWork, seed: S.genesis.seed },
      { relays: { own: [RELAY_PATH], reserve: [x.reserve.url] }, open: [OPEN_ROOM], work: { bits: BITS }, seed: TEST_SEED });
    let port = await freePort();
    x.startWorker = async () => { x.dev = await startCloudDev({ old: true, port, build: false, siteDir, readyMs: START_MS }); port = x.dev.port; };
    const t0 = Date.now();
    try { await x.startWorker(); } catch (e) {
      r.ok('the local Worker starts (cloud/dev.mjs: wrangler dev --local on the published cloud/wrangler.jsonc)', false, String(e.message || e).slice(0, 1500));
      return r.result();
    }
    r.ok('the local Worker starts (cloud/dev.mjs: wrangler dev --local on the published cloud/wrangler.jsonc)', true);
    const OWN = `${x.dev.url.replace('http:', 'ws:')}${RELAY_PATH}`;
    x.workerOrigin = x.dev.url.replace('http:', 'ws:');
    const RES = x.reserve.url;
    const dead = `ws://127.0.0.1:${await freePort()}${RELAY_PATH}`;
    m.worker = { url: x.dev.url, startMs: Date.now() - t0, reserve: RES };
    const on = { own: [OWN], reserve: [RES] };
    const dirOf = (l) => path.join(tmp, `node-${l}`);

    mark('setup');
    // ---- 1. start ----
    const A = spawnNode(x, 'A', { ...on, dir: dirOf('A') });
    const sA = await until(async () => { const s = await A.state(); return hasLand(s) && s.height >= 1 ? s : null; }, FOUND_MS);
    r.ok('A finds nobody, writes block 1 and holds a land in it', sA && sA.counts.founded === 1 && sA.isKeeper && sA.first, sA ? { founded: sA.counts.founded, role: sA.info.role, first: sA.first } : A.err.slice(-600));
    if (!sA) return r.result();
    m.genesis = sA.info.genesis.slice(0, 16);
    // one after the other (a land serves at most one snapshot per 15 s, so newcomers that start
    // together wait SYNC_TIMEOUT_MS for one another; test/world-sim*.test.js covers that case)
    const tJoin = Date.now();
    m.joinEachMs = [];
    const joiners = [];
    for (const l of ['B', 'C', 'D']) {
      const n = spawnNode(x, l, { ...on, dir: dirOf(l) });
      joiners.push(n);
      const t = Date.now();
      if (!await until(async () => hasLand(await n.state()), JOIN_MS)) break;
      m.joinEachMs.push(Date.now() - t);
    }
    const [B, C, D] = joiners;
    let all = [A, ...joiners];
    const joined = await until(async () => { const ss = await states(all); return ss.every(hasLand) ? ss : null; }, JOIN_MS);
    const ss0 = joined || await states(all).catch(() => []);
    m.joinMs = joined ? Date.now() - tJoin : null;
    r.ok('B, C and D find the World and each holds a land', !!joined, ss0.map((s, i) => `${all[i].label}:${s?.info?.role}/${s?.info?.phase}`).join(' '));
    if (!joined) {
      m.joinState = ss0.map((s, i) => s && { node: all[i].label, role: s.info.role, spectator: s.info.spectator, refused: s.refused, counts: s.counts, height: s.height });
      return r.result();
    }
    r.ok('the joiners founded nothing and started from a snapshot', joined.slice(1).every((s) => s.counts.founded === 0 && s.counts.synced >= 1),
      joined.map((s, i) => `${all[i].label}: founded ${s.counts.founded} synced ${s.counts.synced} base ${s.baseHeight}`).join(', '));
    r.ok('every node has the same block 1 (A\'s)', joined.every((s) => s.first === sA.first), joined.map((s) => s.first?.slice(0, 8)));
    r.ok('every node is served by the own relay (the Worker), and the keeper bridges to the reserve', joined.every((s) => s.info.via.primary === 'own') && joined.some((s) => s.isKeeper && s.reserveLink),
      { via: joined.map((s) => s.info.via.primary), keeperBridge: joined.filter((s) => s.isKeeper).map((s) => s.reserveLink) });
    r.equal('four different plots', new Set(joined.map((s) => s.info.land.plotId)).size, 4);
    r.ok('every node counts 4 lands taken of 24', joined.every((s) => s.info.lands.taken === 4 && s.info.lands.max === 24), joined.map((s) => s.info.lands));
    const claims = await A.ask('claims');
    const cl = claims?.list || [];
    m.claims = cl.map((c) => ({ h: c.h, drawn: c.drawn, held: c.held, sigOk: c.sigOk }));
    r.ok('the four claims are in A\'s chain from block 1, each with its keeper\'s draw signature (verified), the plot held = drawPlot(that signature)',
      claims?.fromBlock1 && cl.length === 4 && cl.every((c) => c.sigOk && c.drawn === c.held && c.drawn >= 0), m.claims);

    mark('start');
    // ---- 2. orders over several keeper terms ----
    const pubs = new Map(joined.map((s, i) => [all[i], s.me]));
    const label = new Map(joined.map((s, i) => [s.me, all[i].label]));
    const s1 = await states(all);
    const fromH = Math.max(...s1.map((s) => s.height));
    const w0 = { at: Date.now(), h: s1[1].height, tick: s1[1].tick };
    for (const n of all) await n.ask('orders', { on: true, everyMs: ORDER_MS });
    const terms = await until(async () => {
      const s = await B.state();
      const ks = s.blockLog.filter((bl) => bl.h > fromH);
      const keepers = new Set(ks.map((bl) => bl.keeper));
      const changes = ks.filter((bl, i) => i > 0 && bl.keeper !== ks[i - 1].keeper).length;
      return changes >= MIN_TERMS && keepers.size >= MIN_KEEPERS ? { changes, keepers: keepers.size } : null;
    }, TERMS_MS);
    const s2 = await states(all);
    const w1 = { at: Date.now(), h: s2[1].height, tick: s2[1].tick };
    for (const n of all) await n.ask('orders', { on: false });
    {
      const bl = s2[1].blockLog.filter((q) => q.h > fromH);
      const seq = bl.map((q) => label.get(q.keeper));
      m.keepers = seq.filter((k, i) => i === 0 || k !== seq[i - 1]);
    }
    r.ok(`the keeper role passes at least ${MIN_TERMS} times among at least ${MIN_KEEPERS} lands while orders flow`, !!terms, { order: m.keepers });
    const secs = (w1.at - w0.at) / 1000;
    m.rates = { seconds: +secs.toFixed(1), blocksPerS: +((w1.h - w0.h) / secs).toFixed(2), ticksPerS: +((w1.tick - w0.tick) / secs).toFixed(1) };
    r.ok(`blocks at one a second in real time (${BLOCK_RATE[0]}..${BLOCK_RATE[1]} blocks per wall second at a follower)`, m.rates.blocksPerS >= BLOCK_RATE[0] && m.rates.blocksPerS <= BLOCK_RATE[1], m.rates);
    r.ok(`world time at real time (${TICK_RATE[0]}..${TICK_RATE[1]} x TICK_HZ)`, m.rates.ticksPerS >= TICK_RATE[0] * HZ && m.rates.ticksPerS <= TICK_RATE[1] * HZ, m.rates);
    const realTicks = Math.floor((Date.now() - S.genesis.t0) / 1000 * HZ);
    r.ok('no block beyond real time since t0', s2.every((s) => s.tick <= realTicks), { heads: s2.map((s) => s.tick), realTicks });
    // the orders `nodes` sent (since each started), looked up in `reader`'s chain above height `from`
    const ordersOnce = async (nodes, from, what, reader = nodes[0]) => {
      let last = null;
      const settled = await until(async () => {
        const sent = await Promise.all(nodes.map((n) => n.ask('sent')));
        const cmds = await reader.ask('cmds', { fromH: from });
        const got = new Map();
        for (const [land, seq] of cmds) got.set(`${land}:${seq}`, (got.get(`${land}:${seq}`) || 0) + 1);
        last = { sent, got, cmds };
        return nodes.every((n, i) => sent[i].sent.every((q) => got.has(`${pubs.get(n)}:${q}`))) ? last : null;
      }, SETTLE_MS, 300);
      const L = settled || last;
      if (!L) { r.ok(`${what}: the nodes answered`, false, 'no answer'); return null; }
      const total = L.sent.reduce((k, s) => k + s.sent.length, 0);
      const missing = nodes.flatMap((n, i) => L.sent[i].sent.filter((q) => !L.got.has(`${pubs.get(n)}:${q}`)).map((q) => `${n.label}:${q}`));
      const twice = [...L.got].filter(([, k]) => k > 1).map(([key]) => key);
      const res = { sent: total, perNode: L.sent.map((s) => s.sent.length), failedCount: L.sent.reduce((k, s) => k + s.failed.length, 0), failed: L.sent.flatMap((s) => s.failed).slice(0, 5), inBlocks: L.cmds.filter((c) => c[2] === 'cmd').length };
      r.ok(`${what}: every order whose submit resolved is in a block (none lost)`, !!settled && total > 0, { missing: missing.slice(0, 10), missingCount: missing.length, total });
      r.equal(`${what}: no land command is in two blocks (none applied twice)`, twice.slice(0, 10), []);
      return res;
    };
    m.orders = await ordersOnce(all, fromH, 'orders across the rotations');
    r.atLeast('orders sent and recorded (all nodes, signed by their lands)', m.orders?.sent, Math.floor(secs * 1000 / ORDER_MS) * 2);
    // one chain, one world state
    const oc = await oneChain(all, w1.h);
    r.ok('one chain: every node holds the same block at a common height', oc.h !== null, oc.heights);
    {
      const ss = await states(all);
      const byH = new Map();
      for (const s of ss) for (const [h, v] of Object.entries(s.stateAt)) { if (!byH.has(h)) byH.set(h, []); byH.get(h).push(v); }
      const differ = [...byH].filter(([, v]) => new Set(v).size > 1).map(([h]) => h);
      const full = [...byH].filter(([, v]) => v.length >= all.length - 1).map(([h]) => Number(h));
      m.stateHeights = { compared: [...byH].filter(([, v]) => v.length >= 2).length, everyFollower: full.length };
      r.ok('the same world state hash at the same height on every node that recorded it (followers), at least one height recorded by all but the keeper', differ.length === 0 && full.length >= 1, { differ: differ.slice(0, 5), ...m.stateHeights });
      r.equal('no state hash alarm on any node', ss.map((s) => s.alarms), all.map(() => 0));
    }

    mark('orders');
    // ---- 3. the keeper is killed ----
    const s3 = await states(all);
    const ki = s3.findIndex((s) => s.isKeeper);
    r.ok('one keeper among the nodes', ki >= 0 && s3.filter((s) => s.isKeeper).length === 1, s3.map((s) => s.info.role));
    if (ki < 0) return r.result();
    const K = all[ki], kpub = s3[ki].me;
    const rest = all.filter((n) => n !== K);
    const ranks = new Map();
    for (const n of rest) ranks.set(pubs.get(n), await n.ask('rank', { skip: kpub }));
    const tKill = Date.now();
    process.kill(K.pid, 'SIGKILL');
    await K.exit;
    const take = await until(async () => {
      const ss = await states(rest);
      let first = null, lastK = 0, lastKh = 0;
      for (const s of ss) for (const bl of s.blockLog) if (bl.keeper === kpub) { lastK = Math.max(lastK, bl.at); lastKh = Math.max(lastKh, bl.h); }
      for (const s of ss) for (const bl of s.blockLog) if (bl.keeper !== kpub && bl.h > lastKh && bl.at >= tKill - 1000 && (!first || bl.at < first.at)) first = bl;
      return first ? { first, lastK } : null;
    }, 20000);
    if (take) {
      const rank = ranks.get(take.first.keeper);
      const silent = take.first.at - take.lastK;
      const bound = WORLD_NODE.SILENCE_MS + (rank ?? 0) * WORLD_NODE.RANK_STEP_MS + TAKEOVER_SLACK_MS;
      m.takeover = { killed: K.label, by: label.get(take.first.keeper), rank, silentMs: silent, boundMs: bound, afterKillMs: take.first.at - tKill };
      r.ok(`a replacement keeper within SILENCE_MS + rank x RANK_STEP_MS + ${TAKEOVER_SLACK_MS} ms of the killed keeper's last block`, rank !== null && rank >= 0 && silent <= bound && silent >= WORLD_NODE.SILENCE_MS - 500, m.takeover);
    } else r.ok('a replacement keeper after the keeper was killed', false, 'no block by another keeper within 20 s');
    const s4 = await states(rest);
    const oc2 = await oneChain(rest, Math.max(...s4.map((s) => s.height)) + CONTINUE_BLOCKS);
    r.ok(`the chain goes on after the takeover: ${CONTINUE_BLOCKS} more blocks, one chain`, oc2.h !== null, oc2.heights);
    // the killed node returns from its directory and catches up
    const K2 = spawnNode(x, K.label, { own: K.own, reserve: K.reserve, dir: K.dir });
    all = all.map((n) => (n === K ? K2 : n));
    pubs.set(K2, kpub);
    const back = await until(async () => { const s = await K2.state(); return hasLand(s) ? s : null; }, 20000);
    const oc3 = await oneChain(all, (back?.height || 0) + 2);
    const sK2 = await K2.state().catch(() => null);
    r.ok(`the killed node (${K.label}) started again from its directory catches up: same land, no snapshot, one chain`, back && back.me === kpub && oc3.h !== null && sK2.counts.synced === 0 && sK2.counts.founded === 0,
      { heights: oc3.heights, synced: sK2?.counts.synced, founded: sK2?.counts.founded, caughtUpBySnapshot: sK2?.counts.caughtUpBySnapshot, branch: sK2?.info.lastBranch });

    mark('killed');
    // ---- 4. the Worker goes down and comes back ----
    const ownNodes = all.filter((n) => n.own[0] === OWN);
    const s5 = await states(all);
    const hStop = Math.max(...s5.map((s) => s.height));
    const tStop = Date.now();
    await x.dev.close();
    x.dev = null;
    const onRes = await until(async () => { const ss = await states(ownNodes); return ss.every((s) => s.info.via.primary === 'reserve') ? ss : null; }, RESERVE_MS);
    m.reserve = { ms: onRes ? Date.now() - tStop : null };
    r.ok(`Worker stopped: every node reports the reserve within ${RESERVE_MS} ms`, !!onRes, (await states(ownNodes)).map((s, i) => `${ownNodes[i].label}:${s.info.via.primary}`).join(' '));
    const oc4 = await oneChain(all, hStop + CONTINUE_BLOCKS + 2);
    r.ok('the chain goes on through the reserve: one chain on every node', oc4.h !== null, oc4.heights);
    const tUp = Date.now();
    try { await x.startWorker(); } catch (e) { r.ok('the Worker starts again on the same port', false, String(e.message || e).slice(0, 800)); return r.result(); }
    r.ok('the Worker starts again on the same port', true);
    const onOwn = await until(async () => { const ss = await states(ownNodes); return ss.every((s) => s.info.via.primary === 'own' && !s.usingReserve) ? ss : null; }, BACK_MS);
    m.back = { ms: onOwn ? Date.now() - tUp : null };
    r.ok(`Worker back: every node of the own relay is on it again within ${BACK_MS} ms`, !!onOwn, (await states(ownNodes)).map((s, i) => `${ownNodes[i].label}:${s.info.via.primary}`).join(' '));
    const s6 = await states(all);
    const oc5 = await oneChain(all, Math.max(...s6.map((s) => s.height)) + CONTINUE_BLOCKS);
    r.ok('the chain goes on after the Worker is back: one chain on every node', oc5.h !== null, oc5.heights);
    {
      const ss = await states(all);
      r.equal('no state hash alarm on any node after the Worker\'s stop and start', ss.map((s) => s.alarms), all.map(() => 0));
      m.branches = ss.map((s, i) => (s.info.lastBranch ? `${all[i].label}: lost ${s.info.lastBranch.lostBlocks} blocks${s.info.lastBranch.whole ? ' (whole)' : ''}` : null)).filter(Boolean);
      const kr = ss.find((s) => s.isKeeper);
      m.bridge = kr ? { keeper: label.get(kr.me), reserveLink: kr.reserveLink, sent: kr.reserveCounts ? { events: kr.reserveCounts.sentEvents, chars: kr.reserveCounts.sentChars } : null } : null;
    }

    mark('workerDownUp');
    // ---- 5. a node the own relay refuses: on the reserve only ----
    // E's own relay is a dead address (as for a tab the Worker refused) and it runs the product's join
    // path unchanged: FIND_WAIT_MS and RELAY_TIMING (5 s before the reserve is used). It must find the
    // World through the keeper's bridge, not write a block 1 of its own. The World is first made older
    // than CLOSE_TICKS (plus a margin), so that a block 1 of E's own, if E wrote one, could never win the
    // branch rule against it; E is stopped as soon as it decided.
    // (B may be the keeper killed in step 3: read a node that runs now)
    const liveNode = () => all.find((n) => !n.exited);
    await until(async () => { const s = await liveNode().state(); return s.tick >= WORLD_NODE.CLOSE_TICKS + 15 * HZ; }, 90000, 500);
    const E = spawnNode(x, 'E', { own: [dead], reserve: [RES], dir: dirOf('E'), product: true });
    const tE = Date.now();
    const eDecided = await until(async () => { const s = await E.state(); return s.counts.founded > 0 || (s.info.phase === 'syncing' || s.info.phase === 'live') ? s : null; }, E_DECIDE_MS, 200);
    const sE = eDecided || await E.state();
    const tDecided = Date.now();
    const heard = (await states(all)).flatMap((s, i) => s.hellos.filter((h) => h.land === sE.me && h.at <= tDecided).map((h) => `${all[i].label}/${h.which} +${h.at - tE} ms`));
    m.reserveProduct = { decidedMs: eDecided ? tDecided - tE : null, phase: sE.info.phase, founded: sE.counts.founded, via: sE.info.via.primary, eventsSent: sE.links?.primary?.counts?.sentEvents ?? null, helloHeardBy: heard };
    r.ok('E\'s first contact works: a hello of E reaches a land of the World before E decides (FIND_WAIT_MS)', heard.length > 0, m.reserveProduct);
    // (without a hello delivered, E can only find the World by a keeper's roster beacon that happens to
    // reach it in the seconds it listens on the reserve: with the scenario's 5 s terms, each new keeper's
    // first beacon makes that likely; with the product's 60 s terms and 30 s beacon it is unlikely)
    r.ok('E (refused by the own relay; the product\'s find wait and relay timing) finds the existing World: it writes no block 1 of its own', !!eDecided && sE.counts.founded === 0, m.reserveProduct);
    await stopNode(E, 'SIGKILL');
    // E2: the same situation with the scenario's speed-ups (the reserve after 0.4 s) and a find wait of
    // 3 s, longer than the 2 s to the second hello (the first one is published before the link uses the
    // reserve): it joins through the keeper's bridge, follows, and sends orders.
    const E2 = spawnNode(x, 'E2', { own: [dead], reserve: [RES], dir: dirOf('E2'), find: E2_FIND_MS });
    const tE2 = Date.now();
    const eIn = await until(async () => { const s = await E2.state(); return hasLand(s) && s.first === sA.first ? s : null; }, E_JOIN_MS, 300);
    const sE2 = eIn || await E2.state();
    m.reserveOnly = { joinMs: eIn ? Date.now() - tE2 : null, founded: sE2.counts.founded, inWorld: sE2.first === sA.first, synced: sE2.counts.synced, via: sE2.info.via };
    r.ok(`E2 (on the reserve only, find wait ${E2_FIND_MS} ms) ends in the World (its block 1) holding a land within ${E_JOIN_MS} ms, on the reserve, founding nothing`, !!eIn && sE2.info.via.primary === 'reserve' && sE2.counts.founded === 0, m.reserveOnly);
    if (eIn) {
      pubs.set(E2, sE2.me);
      label.set(sE2.me, 'E2');
      all = [...all, E2];
      const sF = await states(all);
      const fromE = Math.max(...sF.map((s) => s.height));
      await E2.ask('orders', { on: true, everyMs: ORDER_MS });
      await until(async () => (await E2.ask('sent')).sent.length >= E_ORDERS, 20000, 300);
      await E2.ask('orders', { on: false });
      m.reserveOnly.orders = await ordersOnce([E2], fromE, 'E2\'s orders through the reserve (read in another node\'s chain)', all.find((n) => n !== E2 && !n.exited));
      r.atLeast('E2 sent orders', m.reserveOnly.orders?.sent, E_ORDERS);
      const oce = await oneChain(all, fromE + 2);
      r.ok('E2 follows: one chain with every node', oce.h !== null, oce.heights);
    }

    mark('reserveOnly');
    // ---- 6. everyone leaves; one returns ----
    await Promise.all(all.map((n) => stopNode(n, 'SIGTERM')));
    const saved = all.map((n) => ({ n, info: [...n.lines].reverse().find((l) => l.event === 'stopped')?.info || null }));
    r.ok('every node stops and reports what it saved', saved.every((s) => s.info && s.info.height > 0), saved.map((s) => `${s.n.label}:${s.info?.height}`).join(' '));
    const top = saved.filter((s) => s.info).sort((p, q) => q.info.height - p.info.height)[0];
    if (!top) return r.result();
    m.sleep = { savedBy: top.n.label, height: top.info.height, hash: top.info.hash.slice(0, 16) };
    const W = spawnNode(x, top.n.label, { own: top.n.own, reserve: top.n.reserve, dir: top.n.dir });
    const w0s = await until(async () => { const s = await W.state(); return s.info.phase === 'live' ? s : null; }, 10000);
    r.ok('started again alone, it is restored at the saved head (same height, same hash), founding nothing', w0s && w0s.height === top.info.height && w0s.hash === top.info.hash && w0s.counts.founded === 0 && w0s.counts.synced === 0,
      { got: w0s && { h: w0s.height, hash: w0s.hash?.slice(0, 16), founded: w0s.counts.founded }, saved: m.sleep });
    const wk = await until(async () => { const s = await W.state(); return s.isKeeper && s.height >= top.info.height + 3 ? s : null; }, WAKE_MS);
    const next = wk ? await W.ask('block', { h: top.info.height + 1 }) : null;
    const savedTick = w0s?.tick;
    m.sleep.next = next && { prev: next.prev.slice(0, 16), from: next.from, savedTick };
    r.ok('the World continues from the saved head: it keeps it, block head+1 links to the saved hash and starts at its tick', !!wk && next && next.prev === top.info.hash && next.from === savedTick, m.sleep);

    mark('sleepWake');
    // ---- 7. a liar's snapshot ----
    const liarOf = saved.find((s) => s.n !== top.n && s.n.own[0] === OWN);
    const Lr = spawnNode(x, `${liarOf.n.label}-liar`, { own: liarOf.n.own, reserve: liarOf.n.reserve, dir: liarOf.n.dir, liar: true });
    const lj = await until(async () => { const s = await Lr.state(); return hasLand(s) ? s : null; }, 20000);
    const ocl = await oneChain([W, Lr], (lj?.height || 0) + 1);
    r.ok('the liar (a land, started again from its directory) follows the honest chain', !!lj && ocl.h !== null, ocl.heights);
    // the step is about the liar's snapshot: the honest node serves none until the fresh node has refused
    // the liar's (it answers busy, as with none to give), so which node answers first no longer decides it
    const snapsOff = await W.ask('snaps', { on: false });
    const F = spawnNode(x, 'F', { ...on, dir: dirOf('F') });
    let snapsBackAt = null;
    const tF = Date.now();
    const fl = await until(async () => {
      const [sf, sw, sl] = await states([F, W, Lr]);
      if (snapsBackAt === null && (sf.refused['snap:the state hash differs from its block'] || 0) >= 1) { await W.ask('snaps', { on: true }); snapsBackAt = Date.now() - tF; }
      if (sf.info.phase !== 'live' || sf.height === null) return null;
      return sw.hashes[sf.height] === sf.hash || sl.hashes[sf.height] === sf.hash ? { sf, sw, sl } : null;
    }, LIAR_MS, 300);
    if (snapsBackAt === null) await W.ask('snaps', { on: true });
    const [sf, sw, sl] = fl ? [fl.sf, fl.sw, fl.sl] : await states([F, W, Lr]);
    m.liar = { honestSnapsOff: snapsOff?.on === false, snapsBackMs: snapsBackAt, refused: sf.refused, liarSnaps: sl.counts.snapsOut, honestSnaps: sw.counts.snapsOut, founded: sf.counts.founded, synced: sf.counts.synced, branch: sf.info.lastBranch && { lostBlocks: sf.info.lastBranch.lostBlocks, whole: sf.info.lastBranch.whole } };
    r.ok('the liar served the fresh node a snapshot', sl.counts.snapsOut >= 1, m.liar);
    r.ok('the fresh node refused it: its state hash differs from its block', (sf.refused['snap:the state hash differs from its block'] || 0) >= 1, m.liar);
    r.ok(`the fresh node follows the honest chain within ${LIAR_MS} ms (the honest keeper's block at its head), no state hash alarm`, !!fl && sf.alarms === 0, { F: sf.height, W: sw.height });
    const same = await until(async () => {
      const [a, c] = await states([F, Lr]);
      const hs = Object.keys(a.stateAt).filter((h) => c.stateAt[h] !== undefined);
      return hs.length && hs.every((h) => a.stateAt[h] === c.stateAt[h]) ? hs.length : null;
    }, 15000);
    r.ok('the fresh node\'s world state hash equals the honest world\'s at the same heights (the liar\'s own world is the honest one)', !!same, { heights: same });
    r.ok('after refusing the lie the fresh node asks the honest land: it writes no block 1 of its own', sf.counts.founded === 0, m.liar);
    mark('liar');

    // ---- 8. block 1 pinned ----
    const foundedLine = A.lines.find((l) => l.event === 'founded');
    const pin = foundedLine?.block1 ?? null;
    r.ok('the founder printed the hash of the block 1 it wrote (the one every node holds)', !!pin && pin === sA.first && A.err.includes(`block 1 = ${pin}`), { printed: pin?.slice(0, 16), first: sA.first?.slice(0, 16) });
    if (!pin) return r.result();
    const stopping = [W, Lr, F];
    await Promise.all(stopping.map((n) => stopNode(n, 'SIGTERM')));
    const held = stopping.map((n) => ({ n, info: [...n.lines].reverse().find((l) => l.event === 'stopped')?.info || null })).filter((h) => h.info && h.info.height > 0);
    r.ok('every holder\'s saved directory holds the pinned block 1', held.length >= 2 && held.every((h) => dirBlock1(h.n.dir) === pin), held.map((h) => `${h.n.label}:${dirBlock1(h.n.dir)?.slice(0, 8)}`));
    const PIN = ['--pin', pin, ...HIST_FLAGS];
    // a fresh node alone, pinned: it waits
    const P = spawnNode(x, 'P', { ...on, dir: dirOf('P'), extra: [...PIN, '--test-wait-hello-ms', String(WAIT_HELLO_MS)] });
    const pw = await until(async () => { const s = await P.state(); return s.info.phase === 'waiting' ? s : null; }, FOUND_MS + 15000, 300);
    r.ok('a fresh node alone with the pin finds nobody and waits ("the World is asleep"), founding nothing', !!pw && pw.info.role === 'waiting' && pw.info.waiting?.why === WAITING_WHY && pw.counts.founded === 0 && pw.height === null && pw.info.pin === pin,
      pw ? { role: pw.info.role, waiting: pw.info.waiting, founded: pw.counts.founded } : P.err.slice(-600));
    if (pw) {
      const h0 = pw.counts.hellosOut, e0 = pw.links?.primary?.counts?.sentEvents ?? 0, r0 = pw.reserveCounts?.sentEvents ?? 0, t0w = Date.now();
      await sleep(WAIT_WATCH_MS);
      const pw2 = await P.state();
      const secs = (Date.now() - t0w) / 1000;
      m.waiting = { seconds: +secs.toFixed(1), hellos: pw2.counts.hellosOut - h0, events: (pw2.links?.primary?.counts?.sentEvents ?? 0) - e0, reserveEvents: (pw2.reserveCounts?.sentEvents ?? 0) - r0, bound: Math.floor(secs * 1000 / WAIT_HELLO_MS) + 1, phase: pw2.info.phase, reserveLink: pw2.reserveLink };
      // the waiting node also keeps a link to the reserve and says hello there (a holder that the own
      // relay refused lives on the reserve only): one hello per link per WAIT_HELLO_MS, nothing else
      r.ok(`while waiting: at most one hello per ${WAIT_HELLO_MS} ms on each link (own and reserve), nothing else published, still waiting`, m.waiting.hellos >= 1 && m.waiting.hellos <= m.waiting.bound && m.waiting.events <= m.waiting.hellos && pw2.reserveLink && m.waiting.reserveEvents >= 1 && m.waiting.reserveEvents <= m.waiting.hellos && pw2.info.phase === 'waiting' && pw2.counts.founded === 0, m.waiting);
    }
    // the holder with the highest saved head returns, pinned
    const top2 = held.sort((p, q) => q.info.height - p.info.height)[0];
    const H = spawnNode(x, top2.n.label, { own: top2.n.own, reserve: top2.n.reserve, dir: top2.n.dir, extra: PIN });
    const hk = await until(async () => { const s = await H.state(); return s.isKeeper && s.height >= top2.info.height + 2 ? s : null; }, WAKE_MS);
    const hNext = hk ? await H.ask('block', { h: top2.info.height + 1 }) : null;
    r.ok('the holder returns with the pin: its chain is continued (not set aside), block head+1 links to its saved head', !!hk && hk.info.setAside === null && hk.counts.founded === 0 && hNext?.prev === top2.info.hash && hk.info.block1 === pin,
      { holder: top2.n.label, saved: top2.info.height, got: hk && { h: hk.height, setAside: hk.info.setAside, block1: hk.info.block1?.slice(0, 8) } });
    const pj = await until(async () => { const s = await P.state(); return hasLand(s) ? s : null; }, PIN_JOIN_MS, 300);
    m.pinJoin = pj ? { founded: pj.counts.founded, synced: pj.counts.synced, block1: pj.info.block1?.slice(0, 8) } : null;
    r.ok(`the waiting node joins the pinned World within ${PIN_JOIN_MS} ms: a snapshot, a land, block 1 = the pin, nothing founded`, !!pj && pj.counts.founded === 0 && pj.counts.synced >= 1 && pj.info.block1 === pin, m.pinJoin ?? (await P.state().catch(() => null))?.info);
    // a second holder returns, pinned, and catches up
    const other = held.find((h) => h !== top2);
    const H2 = spawnNode(x, other.n.label, { own: other.n.own, reserve: other.n.reserve, dir: other.n.dir, extra: PIN });
    const h2 = await until(async () => { const s = await H2.state(); return s.info.phase === 'live' ? s : null; }, 20000);
    const trio = [H, P, H2];
    const sT = await states(trio).catch(() => []);
    const ocp = await oneChain(trio, Math.max(0, ...sT.map((s) => s.height || 0)) + CONTINUE_BLOCKS);
    const sT2 = await states(trio).catch(() => []);
    r.ok('the second holder returns pinned, continues its own chain (not set aside) and catches up: one chain on all three, block 1 = the pin, no state hash alarm',
      !!h2 && h2.info.setAside === null && ocp.h !== null && sT2.every((s) => s.info.block1 === pin && s.alarms === 0 && s.counts.founded === 0),
      { heights: ocp.heights, block1: sT2.map((s) => s.info.block1?.slice(0, 8)), setAside: h2?.info.setAside });
    mark('pinned');

    // ---- 9. returning: within the kept history, and beyond it ----
    // sampled until one keeper is seen: a single sample can fall on a term's hand-over (no keeper for a moment)
    const s9 = await until(async () => { const ss = await states(trio).catch(() => []); return ss.length === 3 && ss.filter((s) => s.isKeeper).length === 1 ? ss : null; }, 15000, 300)
      || await states(trio).catch(() => []);
    const kIdx = s9.findIndex((s) => s.isKeeper);
    const others = trio.filter((_, i) => i !== kIdx);
    if (s9.length === 3 && kIdx >= 0 && others.length === 2) {
      const [shortN, longN] = others;
      const stayer = trio[kIdx];
      // within the kept history: stopped for SHORT_AWAY_MS, it returns and re-runs blocks
      await stopNode(shortN, 'SIGTERM');
      const shortSaved = [...shortN.lines].reverse().find((l) => l.event === 'stopped')?.info;
      await sleep(SHORT_AWAY_MS);
      const S2 = spawnNode(x, shortN.label, { own: shortN.own, reserve: shortN.reserve, dir: shortN.dir, extra: PIN });
      const sBack = await until(async () => { const s = await S2.state(); return hasLand(s) && s.height > (shortSaved?.height ?? 0) + 2 && !s.info.behind ? s : null; }, RETURN_MS, 300);
      const ocs = await oneChain([stayer, longN, S2], (sBack?.height ?? 0) + 2);
      m.returnShort = { awayMs: SHORT_AWAY_MS, saved: shortSaved?.height, synced: sBack?.counts.synced, startedOver: sBack?.counts.startedOver, setAside: sBack?.info.setAside, heights: ocs.heights };
      r.ok(`a node stopped for ${SHORT_AWAY_MS} ms (within the kept history of ${HIST_BLOCKS} blocks) returns by re-running blocks: no snapshot, nothing set aside, its land, one chain`,
        !!sBack && sBack.counts.synced === 0 && sBack.counts.startedOver === 0 && sBack.info.setAside === null && sBack.info.tooFarBehind === null && sBack.info.land?.plotId === shortSaved?.land?.plotId && ocs.h !== null, m.returnShort);
      // beyond it: stopped until no land keeps its head, it returns too far behind and starts over
      await stopNode(longN, 'SIGTERM');
      const longSaved = [...longN.lines].reverse().find((l) => l.event === 'stopped')?.info;
      const beyond = await until(async () => {
        const ss = await states([stayer, S2]);
        return ss.every((s) => s.info.history && s.info.history.from > (longSaved?.height ?? Infinity) + 1) ? ss : null;
      }, BEYOND_MS, 1000);
      r.ok(`the World's lands keep at most ${HIST_BLOCKS} blocks: none keeps the stopped node's head within ${BEYOND_MS} ms`, !!beyond && beyond.every((s) => s.info.history.to - s.info.history.from + 1 <= HIST_BLOCKS),
        beyond ? beyond.map((s) => s.info.history) : null);
      const L2 = spawnNode(x, longN.label, { own: longN.own, reserve: longN.reserve, dir: longN.dir, extra: PIN });
      const lBack = await until(async () => { const s = await L2.state(); return hasLand(s) && s.counts.startedOver === 1 ? s : null; }, RETURN_MS, 300);
      const lStates = lBack || await L2.state().catch(() => null);
      const tfb = L2.lines.find((l) => l.event === 'tooFarBehind');
      const aside = L2.lines.find((l) => l.event === 'setAside');
      const ocl2 = await oneChain([stayer, S2, L2], (lBack?.height ?? 0) + 2);
      const sEnd = await states([stayer, S2, L2]).catch(() => []);
      m.returnLong = {
        saved: longSaved?.height, kept: beyond?.map((s) => s.info.history.from), tooFarBehind: tfb && { startedOver: tfb.startedOver, heard: tfb.heard?.map((h) => `${h.answer}${h.kept !== null ? ` from ${h.kept}` : ''}${h.registered ? '' : ' (not a land of its chain)'}`) },
        setAside: aside && { kind: aside.kind, height: aside.height }, synced: lStates?.counts.synced, plot: lStates?.info.land?.plotId, savedPlot: longSaved?.land?.plotId, heights: ocl2.heights,
      };
      r.ok('a node stopped beyond the kept history returns too far behind (every land that answered: notKept), reports it, sets its chain aside (its old head), syncs as a new node',
        !!tfb && tfb.startedOver === true && tfb.heard?.length >= 1 && tfb.heard.every((h) => h.answer !== 'offered') && tfb.heard.some((h) => h.answer === 'notKept') && !!aside && aside.kind === 'tooFarBehind' && aside.height === longSaved?.height && lStates?.counts.synced === 1,
        m.returnLong);
      r.ok('...and holds its land again (the same plot, by its key), on the one chain with every node, block 1 = the pin, no state hash alarm',
        !!lBack && lBack.info.land?.plotId === longSaved?.land?.plotId && ocl2.h !== null && sEnd.length === 3 && sEnd.every((s) => s.info.block1 === pin && s.alarms === 0 && s.counts.founded === 0),
        m.returnLong);
    } else {
      r.ok('step 9 needs the three pinned nodes live with one keeper', false, s9.map((s) => ({ h: s.height, keeper: s.isKeeper })));
    }
    mark('returning');
  } catch (e) {
    r.ok('scenario ran without exceptions', false, e?.stack?.split('\n').slice(0, 4).join(' | '));
  } finally {
    await Promise.all(x.procs.map((n) => stopNode(n, 'SIGKILL', 5000)));
    if (x.dev) await x.dev.close().catch(() => {});
    if (x.reserve) await x.reserve.close().catch(() => {});
    if (ctx?.outDir) {
      try {
        const logs = Object.fromEntries(x.procs.map((n, i) => [`${i}-${n.label}`, { err: n.err.slice(-4000), events: n.lines.filter((l) => l.event !== 'status').slice(-40) }]));
        fs.writeFileSync(path.join(ctx.outDir, 'world-nodes.json'), JSON.stringify(logs, null, 1));
      } catch { /* best effort */ }
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return r.result();
}
