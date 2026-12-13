// The in-tab host: a module Web Worker that runs a World and a GameHost for the page that
// started it (client/transport.js LocalHost / LocalTransport). docs/plan/stage2.md "Transports".
//
// - One tab hosts a given world at a time: the worker holds the Web Lock
//   "erafaber:world:<id>" for its whole life (released by the browser when the tab or worker
//   goes away). If another tab holds it, the worker reports 'busy' and waits in the lock queue:
//   when that tab closes, this one takes over by itself. Without the Web Locks API it falls
//   back to a BroadcastChannel handshake.
// - Time: the worker owns real time. A timer measures real elapsed time and runs the ticks that
//   are due, as many as the elapsed time asks for (bounded: at most MAX_BACKLOG_TICKS are kept;
//   a longer stop, such as a sleeping laptop, counts as a pause). A hidden or throttled tab
//   falls behind and catches up: the work is cut into slices of at most SLICE_MS, with a yield
//   between slices so page messages (orders, saves) are handled in between. The world only
//   ever sees whole fixed ticks (GameHost.advance).
// - The chain (sim/chain.js, docs/plan/stage2.md "The chain"): the world runs on its own chain of
//   signed commands, and this tab is always its keeper. Every change a player or their AI makes
//   is a command signed with the player's key (client/identity.js signAs) and recorded in a block
//   with the tick at which it took effect; a block per second of world time, signed by this
//   world's keeper key (kept with the world in IndexedDB). No tick may run beyond the real time
//   elapsed since the genesis t0 (client/site-config.js).
// - Saves: client/idb-storage.js openChainStore. A save is a snapshot of the world, the blocks
//   since the last save, checkpoints and pruning, in one transaction. Every SAVE_EVERY_MS (at the
//   end of the next block), and at once when the page asks (hidden, closing, reload): then the
//   world as it is, with the blocks not sealed yet (the open block included) as drafts that the
//   next start-up seals (ChainNode.saveState). Start-up loads the last snapshot: no replay from the genesis.
//   A save from before chains becomes the starting snapshot (anchor) of a new chain.
//
// Page → worker: {k:'start', worldId, hostId} | {k:'open', c} | {k:'recv', c, data} | {k:'close', c}
//   | {k:'save', id} | {k:'stats', id} | {k:'stall', id, ms} (test hook: blocks the worker for ms)
//   | {k:'chain', id} (test hook: the exported chain, see ChainNode.exportChain)
//   | {k:'holdSeals', id, ms} (test hook: blocks are signed no sooner than ms from now, as on a
//     slow or overloaded device; a save must not wait for them)
//   | {k:'pause', id, on} (test hook: no tick runs while on, so an order is applied at a tick that a
//     save then catches before the next tick runs; stats.chain.open counts the open block's entries)
// Worker → page: {k:'busy'} | {k:'ready', tick, created} | {k:'error', message} | {k:'saveError', message}
//   | {k:'msg', c, data (JSON text)} | {k:'close', c, code, reason} | {k:'reply', id, value}
import { REMOVED_RTC, noWebRTC } from './no-webrtc.js';   // first: no WebRTC in this worker either
import { CONFIG } from '../sim/config.js';
import { World } from '../sim/world.js';
import { GameHost } from '../sim/host.js';
import { createAuth } from '../sim/auth.js';
import { memoryStorage } from '../sim/storage.js';
import { ChainNode, soloGenesis, keySigner } from '../sim/chain.js';
import { LATEST_RULES } from '../sim/rule-versions.js';
import { openChainStore } from './idb-storage.js';
import { signAs } from './identity.js';
import { SITE } from './site-config.js';

const TICK_MS = 1000 / CONFIG.TICK_HZ;
const MAX_BACKLOG_TICKS = 10 * 60 * CONFIG.TICK_HZ;   // 10 game minutes of catch-up at most
const SLICE_MS = 12;            // work per slice while catching up, then yield
const CATCHUP_CHUNK = CONFIG.TICK_HZ;   // ticks per advance() while behind (one state frame per game second)
const SAVE_EVERY_MS = 5000;

const post = (m) => self.postMessage(m);
let started = false;
let world = null, host = null, store = null, node = null;
const conns = new Map();   // page connection number -> GameHost connection id
const stats = { behind: 0, dropped: 0, maxSliceMs: 0, slices: 0, catchUpTicks: 0, saves: 0, saveErrors: 0, lastSaveMs: 0, clockWaits: 0 };

self.onmessage = (ev) => {
  const m = ev.data;
  if (!m || typeof m !== 'object') return;
  try {
    switch (m.k) {
      case 'start': if (!started) { started = true; start(m).catch(fatal); } break;
      case 'open': openConn(m.c); break;
      case 'recv': {
        const id = conns.get(m.c);
        if (id === undefined || !host) return;
        const p = host.receive(id, typeof m.data === 'string' ? m.data : '');
        if (p) p.catch((err) => console.error('join error', err));
        break;
      }
      case 'close': {
        const id = conns.get(m.c);
        conns.delete(m.c);
        if (id !== undefined) host?.closed(id);
        break;
      }
      case 'save': saveNow(true).then((ok) => post({ k: 'reply', id: m.id, value: ok })); break;
      case 'stall': {
        // test hook: blocks this worker like a frozen or heavily throttled tab would, up to 2 min
        const until = performance.now() + Math.min(120000, Math.max(0, Number(m.ms) || 0));
        while (performance.now() < until) { /* busy */ }
        post({ k: 'reply', id: m.id, value: true });
        break;
      }
      case 'stats': post({ k: 'reply', id: m.id, value: { tick: world?.tickCount ?? null, time: world?.time ?? null, ...stats, players: host?.playerCount ?? 0, chain: chainStats(), webrtc: { removed: REMOVED_RTC, gone: noWebRTC() } } }); break;
      case 'chain': post({ k: 'reply', id: m.id, value: node ? node.exportChain() : null }); break;
      case 'pause': paused = !!m.on; post({ k: 'reply', id: m.id, value: { paused, tick: world?.tickCount ?? null } }); break;
      case 'holdSeals': {
        const ms = Math.min(60000, Math.max(0, Number(m.ms) || 0));
        sealHold = new Promise((resolve) => setTimeout(resolve, ms));
        post({ k: 'reply', id: m.id, value: true });
        break;
      }
    }
  } catch (err) {
    console.error('host worker:', err);
  }
};

function fatal(err) {
  post({ k: 'error', message: String(err?.message || err) });
}

// Messages go to the page as JSON text, exactly what a WebSocket carries (a structured clone
// would fail on the functions in RULES and keep fields JSON drops). A broadcast hands the same
// object to every connection: serialize it once.
const wire = new WeakMap();
const encode = (msg) => {
  let data = wire.get(msg);
  if (data === undefined) { data = JSON.stringify(msg); wire.set(msg, data); }
  return data;
};

function openConn(c) {
  if (!host) return;   // the page opens connections only after 'ready'
  let id = null;
  id = host.open({
    send: (msg) => post({ k: 'msg', c, data: encode(msg) }),
    close: (code, reason) => {
      post({ k: 'close', c, code, reason });
      conns.delete(c);
      queueMicrotask(() => host.closed(id));
    },
  });
  conns.set(c, id);
}

// ---------- one host per world ----------

/** Resolves once this worker is the only host of the world (waits while another tab is). */
function holdWorld(worldId) {
  const name = `erafaber:world:${worldId}`;
  if (self.navigator?.locks?.request) {
    return new Promise((resolve, reject) => {
      let waiting = false;
      const hold = () => { resolve(); return new Promise(() => {}); };   // held until the worker ends
      navigator.locks.request(name, { ifAvailable: true }, (lock) => {
        if (lock) return hold();
        waiting = true;
        post({ k: 'busy' });
        navigator.locks.request(name, hold).catch(reject);
        return undefined;
      }).catch((err) => { if (!waiting) reject(err); });
    });
  }
  // fallback: ask on a BroadcastChannel whether another tab hosts it; ask again until nobody answers
  return new Promise((resolve) => {
    const ch = new BroadcastChannel(name);
    let answered = false, hosting = false;
    ch.onmessage = (e) => {
      if (e.data === 'who' && hosting) ch.postMessage('here');
      else if (e.data === 'here') answered = true;
    };
    const ask = () => {
      answered = false;
      ch.postMessage('who');
      setTimeout(() => {
        if (answered) { post({ k: 'busy' }); setTimeout(ask, 1000); return; }
        hosting = true;
        resolve();
      }, 300);
    };
    ask();
  });
}

// ---------- start ----------

const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
const ED = { name: 'Ed25519' };
let sealHold = null;   // test hook holdSeals: block signatures wait for this
let paused = false;    // test hook pause: no tick runs

function chainStats() {
  if (!node) return null;
  return {
    height: node.height, hash: node.head.hash, tick: node.head.tick, genesis: node.gid, name: node.genesis.name,
    keeper: node.keeper?.pub ?? null, base: node.base.height, blocks: node.blocks.length, checkpoints: node.checkpoints.length,
    alarms: node.alarms.length, savedHeight, rules: node.versionAt(node.height + 1),
    open: node.open.entries.length, openFrom: node.open.from,
  };
}

/** This world's keeper key: stored with the world (non-extractable), made on first use. */
async function keeperKey() {
  let pair = store.loaded.keeper;
  if (!pair || !pair.privateKey || !pair.publicKey) {
    pair = await crypto.subtle.generateKey(ED, false, ['sign', 'verify']);
    await store.putKeeper({ privateKey: pair.privateKey, publicKey: pair.publicKey });
  }
  return keySigner(pair);
}

async function start({ worldId, hostId }) {
  if (typeof worldId !== 'string' || !/^[0-9a-f]{8,64}$/.test(worldId)) throw new Error('bad world id');
  if (hostId !== `local:${worldId}`) throw new Error('bad host id');
  if (!globalThis.indexedDB) throw new Error('This browser does not offer IndexedDB here, so the world cannot be saved (private windows of some browsers do this).');
  if (!SITE.genesis) throw new Error('This site has no genesis constants (site-config.js).');
  await holdWorld(worldId);
  store = await openChainStore(worldId);
  const newSecret = () => hex(16);
  const key = await keeperKey();
  const keeper = { pub: key.pub, sign: async (bytes) => { if (sealHold) await sealHold; return key.sign(bytes); } };
  const common = {
    keeper,
    landSigner: (pub, bytes) => signAs(pub, bytes),
    now: () => Date.now(),
    keepers: [keeper.pub],
  };
  let head = store.loaded.head;
  let created = false;
  let sealedPending = false;
  let data = null;
  if (head && head.v === 2) {
    try { data = JSON.parse(head.text); } catch { data = null; }
    if (!data || !head.chain?.head || !head.chain.genesis) {
      // unreadable: moved aside (world:<id>.corrupt), a new world starts (as before chains)
      console.error('[chain] the saved world could not be read; moved aside with suffix .corrupt, starting fresh');
      await store.backupHead('.corrupt');
      head = null;
    }
  }
  if (head && head.v === 2) {
    // the world at the head of its chain: load the snapshot, no replay
    const meta = head.chain;
    const seed = meta.genesis.seed;
    world = new World({ seed, newSecret });
    world.loadState(data);
    const cps = store.loaded.checkpoints.slice().sort((a, b) => a.height - b.height);
    const blocks = store.loaded.blocks;
    const headCp = { ...meta.head, snapshot: head.text };
    // the kept history must lead from a checkpoint to the head without a gap; otherwise it starts at the head
    let base = cps.find((c) => c.height <= meta.head.height) || headCp;
    const have = new Set(blocks.map((b) => b.h));
    for (let h = base.height + 1; h <= meta.head.height; h++) if (!have.has(h)) { base = headCp; break; }
    // a save made while blocks were still being sealed (closing tab): they are sealed now
    const pending = Array.isArray(meta.pending) && meta.pending.length ? meta.pending : null;
    node = await ChainNode.create({
      ...common, world, genesis: meta.genesis, keepers: [...new Set([...(meta.keepers || []), keeper.pub])], upgrades: meta.upgrades || [],
      makeWorld: () => new World({ seed, newSecret }),
      base, head: meta.head, blocks, checkpoints: cps.filter((c) => c.height > base.height), pending,
    });
    if (node.gid !== meta.id) throw new Error('The saved chain names another genesis.');
    sealedPending = !!pending;
  } else {
    const genesis = soloGenesis(SITE.genesis, worldId);
    world = new World({ seed: genesis.seed, newSecret });
    let base = null;
    if (head && typeof head.text === 'string') {
      // a save from before chains: it becomes the starting snapshot (anchor) of the chain
      const old = memoryStorage(head.text);
      world.storage = old;
      const ok = world.load();
      world.storage = null;
      if (ok) base = await ChainNode.anchorFrom(world, genesis);
      else { await store.backupHead(old.read() === null ? '.corrupt' : '.old'); world = new World({ seed: genesis.seed, newSecret }); }
    }
    created = !base;
    node = await ChainNode.create({ ...common, world, genesis, base, makeWorld: () => new World({ seed: genesis.seed, newSecret }) });
  }
  // a new world, or an old save on its new chain, is saved at once (before anything changes it);
  // through saveState like every save, so the head and any draft pass the chain's checks
  if (head?.v !== 2 || sealedPending) {
    const s = node.saveState();
    await persist({ text: JSON.stringify(world.snapshot()), head: s.head, pending: s.pending, checkpoints: node.checkpoints, all: true });
  }
  // this code may know newer rules than the chain: a solo chain switches at its next block
  if (node.genesis.name !== 'world' && node.versionAt(Infinity) < LATEST_RULES) node.scheduleUpgrade(LATEST_RULES);
  // nobody is connected to a host that just started: players saved as online go offline now
  for (const p of [...world.players.values()]) if (p.online) node.input('offline', { id: p.id });
  host = new GameHost({
    world,
    auth: createAuth(),
    hostIds: [hostId],
    random: (buf) => crypto.getRandomValues(buf),
    log: (...a) => console.error('[host]', ...a),
    ledger: node,
  });
  node.on('block', onBlock);
  node.on('error', (err) => console.error('[chain] a block could not be sealed:', err));
  node.on('alarm', (a) => console.error('[chain] alarm:', a.why, a));
  startClock();
  setInterval(() => { saveNow(false); }, SAVE_EVERY_MS);
  post({ k: 'ready', tick: world.tickCount, created });
}

// ---------- saves ----------

let savedHeight = -1;        // height of the head written to IndexedDB
let unsaved = [];            // sealed blocks not written yet
let unsavedCps = [];         // checkpoints not written yet
let waiters = [];            // save requests waiting for the next written snapshot

/** Every sealed block: kept for the next save; a snapshot at its end is written at once. */
function onBlock({ block, snapshot, checkpoint }) {
  unsaved.push(block);
  if (checkpoint) unsavedCps.push(checkpoint);
  if (snapshot) {
    const head = { height: block.h, hash: block.hash, tick: block.to, state: block.state, seqs: snapshot.seqs, rules: snapshot.rules };
    persist({ text: snapshot.text, head });
  }
}

function chainMeta(head, pending) {
  return { v: 1, genesis: node.genesis, id: node.gid, keepers: [...node.keepers], upgrades: node.upgrades, head, ...(pending ? { pending } : {}) };
}

let headTick = -1;           // tick the newest save handed to the store reaches (its last draft's end)

/**
 * One transaction: the blocks since the last save, new checkpoints, the head snapshot, pruning.
 * pending: blocks not sealed yet (ChainNode.saveState), the world `text` being at the end of the
 * last one, or one tick before it (an order at the saved tick); the next start-up seals them. The transaction is opened before this function first
 * waits, so a save on close does not depend on hashing and signing finishing. A snapshot older
 * than one already handed to the store is not written (its blocks are).
 */
async function persist({ text, head, pending = null, checkpoints = [], all = false }) {
  const blocks = all ? node.blocks.slice() : unsaved.filter((b) => b.h <= head.height);
  unsaved = unsaved.filter((b) => b.h > head.height);
  const cps = [...checkpoints, ...unsavedCps];
  unsavedCps = [];
  const waiting = waiters;
  waiters = [];
  const tick = pending ? pending[pending.length - 1].to : head.tick;
  const writeHead = tick >= headTick;
  if (writeHead) headTick = tick;
  const t0 = performance.now();
  let ok = true;
  try {
    await store.commit({ head: writeHead ? { text, chain: chainMeta(head, pending) } : undefined, blocks, checkpoints: cps, pruneBelow: node.base.height });
    savedHeight = Math.max(savedHeight, head.height);
    stats.saves++;
    stats.lastSaveMs = Math.round(performance.now() - t0);
  } catch (err) {
    ok = false;
    stats.saveErrors++;
    post({ k: 'saveError', message: String(err?.message || err) });   // the store retries with the next commit
  }
  for (const w of waiting) w(ok);
}

/**
 * Saves the world. now = true (the page is hidden or closing): the open block is cut at once and
 * the world at its end written; otherwise the snapshot is taken at the end of the next block.
 * → Promise<true> once written.
 */
function saveNow(now = true) {
  if (!node) return Promise.resolve(false);
  if (!now) { node.wantSnapshot = true; return Promise.resolve(true); }
  const p = new Promise((resolve) => waiters.push(resolve));
  // Written at once, in this task, with no block cut, hashed or signed first (a closing tab's
  // worker is stopped within milliseconds): the world as it is, the blocks sealed so far, and the
  // blocks not sealed yet as drafts, the open block last (one tick longer when an order came in at
  // this very tick); the next start-up runs that tick and seals them (ChainNode.saveState checks
  // every draft as a follower would; it never makes one that start-up would have to refuse).
  let s = null;
  try { s = node.saveState(); } catch (err) { console.error('[chain] the world could not be saved now:', err); }
  if (s) persist({ text: JSON.stringify(world.snapshot()), head: s.head, pending: s.pending });
  else node.wantSnapshot = true;   // not savable (a bug, logged): at the end of the next block
  return p;
}

// ---------- the clock ----------

function startClock() {
  let last = performance.now();
  let behind = 0;   // ticks due and not run yet (fractional)
  const yieldNow = (() => {
    // a zero-delay continuation (setTimeout(0) is clamped after a few nested calls)
    const ch = new MessageChannel();
    let fn = null;
    ch.port1.onmessage = () => { const f = fn; fn = null; f?.(); };
    return (f) => { fn = f; ch.port2.postMessage(0); };
  })();
  let timer = null;

  const pump = () => {
    timer = null;
    const now = performance.now();
    behind += (now - last) / TICK_MS;
    last = now;
    if (behind > MAX_BACKLOG_TICKS) { stats.dropped += Math.floor(behind - MAX_BACKLOG_TICKS); behind = MAX_BACKLOG_TICKS; }
    const t0 = performance.now();
    // no tick beyond the real time elapsed since the genesis t0 (the chain's clock rule)
    try {
      if (paused) behind = 0;
      while (behind >= 1) {
        if (node.maxTick() - world.tickCount < 1) { stats.clockWaits++; behind = 0; break; }   // the world waits for real time
        // on time: one tick per advance (one state frame per tick); behind: bigger steps
        const n = Math.min(behind >= 2 ? Math.min(Math.floor(behind), CATCHUP_CHUNK) : 1, node.maxTick() - world.tickCount);
        host.advance(n);
        behind -= n;
        if (n > 1) stats.catchUpTicks += n;
        if (performance.now() - t0 >= SLICE_MS) break;
      }
    } catch (err) {
      console.error('tick error', err);
      behind = 0;
    }
    const spent = performance.now() - t0;
    stats.slices++;
    if (spent > stats.maxSliceMs) stats.maxSliceMs = Math.round(spent * 10) / 10;
    stats.behind = Math.floor(behind);
    if (behind >= 1) yieldNow(pump);   // still behind: continue right after pending messages
    else timer = setTimeout(pump, Math.max(1, (1 - behind) * TICK_MS));
  };
  timer = setTimeout(pump, TICK_MS);
}
