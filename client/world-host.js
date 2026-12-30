// The World in the tab (delivery one-world; contract: docs/plan/stage2.md "The World's node", "For the
// page"; decisions: NOTES.md "One World on the site"). A module Web Worker that runs this browser's
// node of the ONE World (sim/world-node.js) where the in-tab host of the solo game ran
// (client/host-worker.js, kept for reference and tests of solo saves; the static site no longer starts
// it), and a GameHost on the node's chain for the page's connections (client/transport.js WorldHost /
// LocalTransport), so the HUD and the scene show the World as they showed the solo world.
//
// - One node per land per browser: the worker holds the Web Lock "erafaber:world-node:<land key>" for
//   its whole life; another tab of this browser with the same key waits ('busy') and takes over when
//   this one closes (two links of one land key would make each other's messages replays everywhere).
// - Keys: the player's land key (client/identity.js signAs: it signs commands and, when this tab keeps
//   the World, blocks); the relay transport key is kept with the World (client/world-store.js).
// - The chain is kept in IndexedDB (client/world-store.js openWorldStore): written every 5 s, when the
//   page is hidden or closing, at once after a snapshot was followed; chains the node will not continue
//   are kept aside (the newest 3), and the player may take one back (below).
// - The pin (SITE.worldBlock1) is the node's `pin`. With none (before the World is founded, dev and
//   tests) the node never founds by itself (`founding: 'never'`): it waits, and the page offers "found
//   the World" only when the site says so (SITE.worldFounding, a dev/test switch of the site build,
//   serve-site and cloud dev; off in a production build).
// - Ticks and blocks are the node's: it keeps (runs ticks at real time, cuts a block a second) or
//   follows (re-runs the keeper's blocks). This worker only sends the page what changed (GameHost.advance
//   with a ledger that never steps) every PUMP_MS, and rebuilds the GameHost when the node's chain object
//   changes (a snapshot followed, a start over, a World taken back): the page's connections are then
//   closed with 4001 and reconnect.
// - A player with no land (looking, syncing, or a spectator of a full World or before its next land
//   opens) watches: a connection opened with `watch` gets the World's static state, state frames and
//   public events, never a player's land, and sends nothing.
// - The player's AI (client/ai-link.js, through the stdio helper) calls tools over the page's player
//   connection, as on the solo page; a call that changes the land is a command of the land and is
//   answered with the result or error recorded for it in the block that holds it (WorldNode.call),
//   keeper or follower alike; a read-only call answers from this tab's World as it is, with no command
//   (delivery ai-in-world; NOTES.md "The AI in the World").
//
// Page → worker: {k:'start', name, hostId} | {k:'open', c, watch?} | {k:'recv', c, data} | {k:'close', c}
//   | {k:'save', id} | {k:'leave', id} | {k:'stats', id} | {k:'chain', id} | {k:'stall', id, ms}
//   | {k:'startOver', id} | {k:'found', id} | {k:'takeBack', id}   (anything else: {k:'reply', id, value: null})
// Worker → page: {k:'busy'} | {k:'ready'} | {k:'error', message} | {k:'saveError', message}
//   | {k:'world', info, asides, canFound} (node.info() and what the page adds; on every change and each second)
//   | {k:'founded', block1} | {k:'msg', c, data} | {k:'close', c, code, reason} | {k:'reply', id, value}
import { REMOVED_RTC, noWebRTC } from './no-webrtc.js';   // first: no WebRTC in this worker either
import { CONFIG } from '../sim/config.js';
import { RULES } from '../sim/rules.js';
import { GameHost } from '../sim/host.js';
import { createAuth } from '../sim/auth.js';
import { Emitter } from '../sim/emitter.js';
import { StateEncoder } from '../sim/state-delta.js';
import { genesisId } from '../sim/chain.js';
import { WorldNode, worldGenesis, callRefusal } from '../sim/world-node.js';
import { RelayLink, relayProvider, siteWork } from './relay-link.js';
import { siteRelays } from './old-relays.js';
import { newTransportKey, transportKeyFrom } from './relay-crypto.js';
import { openWorldStore } from './world-store.js';
import { signAs, storedPublicKey } from './identity.js';
import { SITE } from './site-config.js';

export const WORLD_HOST_ID = 'local:world';   // what the page's joins sign; the GameHost answers to it only
const PUMP_MS = 100;           // what changed is sent to the page this often
const INFO_EVERY_MS = 1000;    // info() at least this often (heights, catch-up progress, next land)

const post = (m) => self.postMessage(m);
let started = false;
let node = null, store = null, land = null, transport = null, name = '', gid = null;
let host = null, ledger = null, watchers = null, hostChain = null, lastTick = -1;
const conns = new Map();       // page connection number -> {kind: 'player' | 'watch', id?}
let asides = [];
let infoAt = 0, infoDirty = true;
const logLines = [];
const stats = { rebuilds: 0, maxPumpMs: 0 };

// a module Web Worker; imported elsewhere (Node's tests of WorldLedger) it only exports
const IN_WORKER = typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' && self instanceof WorkerGlobalScope;
if (IN_WORKER) self.onmessage = (ev) => {
  const m = ev.data;
  if (!m || typeof m !== 'object') return;
  try {
    switch (m.k) {
      case 'start': if (!started) { started = true; start(m).catch(fatal); } break;
      case 'open': openConn(m.c, !!m.watch); break;
      case 'recv': {
        const x = conns.get(m.c);
        if (x?.kind === 'watch') { watchMessage(m.c, m.data); return; }
        if (!x || x.kind !== 'player' || !host) return;
        const p = receiveFromPage(host, x.id, typeof m.data === 'string' ? m.data : '', node, (out) => post({ k: 'msg', c: m.c, data: out }));
        if (p) p.catch((err) => log(`message: ${err && err.message}`));
        break;
      }
      case 'close': {
        const x = conns.get(m.c);
        conns.delete(m.c);
        if (x?.kind === 'player') host?.closed(x.id);
        else if (x?.kind === 'watch') watchers?.close(m.c);
        break;
      }
      case 'save': answer(m.id, node ? node.save() : false); break;
      case 'leave': answer(m.id, node ? node.stop().then(() => true, () => false) : false); break;
      case 'stats': answer(m.id, statsNow()); break;
      case 'chain': answer(m.id, node?.chain ? node.chain.exportChain() : null); break;
      case 'stall': {
        // test hook: blocks this worker like a frozen or heavily throttled tab would, up to 2 min
        const until = performance.now() + Math.min(120000, Math.max(0, Number(m.ms) || 0));
        while (performance.now() < until) { /* busy */ }
        answer(m.id, true);
        break;
      }
      case 'startOver': answer(m.id, startOver()); break;
      case 'found': answer(m.id, found()); break;
      case 'takeBack': answer(m.id, takeBack()); break;
      default: if (m.id !== undefined) answer(m.id, null);
    }
  } catch (err) {
    log(`worker: ${err && err.stack || err}`);
  }
};

function answer(id, v) {
  Promise.resolve(v).then((value) => post({ k: 'reply', id, value }), (err) => post({ k: 'reply', id, value: { ok: false, why: String(err?.message || err) } }));
}
function fatal(err) { post({ k: 'error', message: String(err?.message || err) }); }
function log(text) {
  logLines.push(`${new Date().toISOString().slice(11, 19)} ${text}`);
  if (logLines.length > 200) logLines.shift();
  console.debug('[world]', text);
}

// ---------- one node per land per browser ----------

/** Resolves once this worker is the only node of this land in this browser (waits while another tab is). */
function holdLand(pub) {
  const name = `erafaber:world-node:${pub}`;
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
  // fallback: ask on a BroadcastChannel whether another tab runs this land; ask again until nobody answers
  return new Promise((resolve) => {
    const ch = new BroadcastChannel(name);
    let answered = false, running = false;
    ch.onmessage = (e) => {
      if (e.data === 'who' && running) ch.postMessage('here');
      else if (e.data === 'here') answered = true;
    };
    const ask = () => {
      answered = false;
      ch.postMessage('who');
      setTimeout(() => {
        if (answered) { post({ k: 'busy' }); setTimeout(ask, 1000); return; }
        running = true;
        resolve();
      }, 300);
    };
    ask();
  });
}

// ---------- start ----------

async function start({ name: playerName, hostId }) {
  if (hostId !== WORLD_HOST_ID) throw new Error('bad host id');
  if (!globalThis.indexedDB) throw new Error('This browser does not offer IndexedDB here, so the World cannot be kept in it (private windows of some browsers do this).');
  if (!SITE.genesis) throw new Error('This site has no genesis constants (site-config.js).');
  name = typeof playerName === 'string' ? playerName.slice(0, 20) : '';
  const pub = await storedPublicKey();
  if (!pub) throw new Error('This browser has no player key yet. Reload the page.');
  await holdLand(pub);
  gid = await genesisId(worldGenesis(SITE.genesis));
  store = await openWorldStore(gid, { onError: (err) => post({ k: 'saveError', message: String(err?.message || err) }) });
  const t = await store.transportKey(pub, newTransportKey);
  transport = await transportKeyFrom(t.secret);
  land = { pub, sign: (bytes) => signAs(pub, bytes) };
  await startNode();
  post({ k: 'ready' });
  setInterval(pump, PUMP_MS);
}

async function startNode() {
  const n = new WorldNode({
    genesis: SITE.genesis, land, transport, name,
    relays: siteRelays(SITE, self.location.href),
    net: { RelayLink, relayProvider, linkLimits: siteWork(SITE) },
    store, pin: SITE.worldBlock1 ?? null, founding: 'never',
    log,
  });
  node = n;
  n.on('status', () => { if (node === n) infoDirty = true; });
  n.on('role', () => { if (node === n) infoDirty = true; });
  n.on('setAside', () => { if (node === n) { infoDirty = true; refreshAsides(); } });
  n.on('tooFarBehind', () => { if (node === n) infoDirty = true; });
  n.on('deepFork', () => { if (node === n) infoDirty = true; });
  n.on('branch', () => { if (node === n) infoDirty = true; });
  n.on('claim', () => { if (node === n) infoDirty = true; });
  n.on('founded', (f) => { if (node === n) post({ k: 'founded', block1: f.block1 }); });
  n.on('alarm', (a) => log(`state hash alarm at block ${a?.height}: ${a?.why}`));
  await n.start();
  store.forgetLoaded();   // the node holds what it needs
  await refreshAsides();
  infoDirty = true;
}

async function refreshAsides() {
  try { asides = await store.asides(); } catch (err) { log(`asides: ${err.message}`); }
  infoDirty = true;
}

// ---------- the page's connections ----------

/**
 * The GameHost's ledger: the node's chain, seen from the page's connections. It never steps the chain:
 * the node does.
 * - 'tool' (the AI's calls that change the land) and 'cmd' (the page's orders): WorldNode.call, a
 *   command of this tab's land signed with its key, answered with the result or error recorded for it in
 *   the block that holds it, whether this tab keeps the World or follows it (GameHost answers the AI with
 *   it, as the Node host answers at once). A tool call within the AI's share of the land's budget
 *   (WORLD_NODE.AI_SHARE) or it is refused with the time to wait; an order of the page is never limited
 *   by the AI's calls (they take only that share), and a late order times out quietly (no toast).
 * - 'touch' (a read-only tool): no command (the land's heartbeat keeps it present, and the call costs
 *   none of the land's budget); the tool answers from this tab's World as it is, unless the tab has no
 *   World, no land or is catching up (callRefusal: the AI is told why and when to try again).
 * - 'join': the land the World already holds for the key (the node registers its transport key and keeps
 *   it present); other kinds go to node.submit.
 */
export class WorldLedger extends Emitter {
  constructor(n, chain) {
    super();
    this.node = n;
    this.chain = chain;
    this._fns = [['block', (e) => this.emit('block', e)], ['alarm', (a) => this.emit('alarm', a)], ['reorg', (r) => this.emit('reorg', r)]];
    for (const [e, f] of this._fns) chain.on(e, f);
  }
  dispose() { for (const [e, f] of this._fns) this.chain.off(e, f); }
  get isKeeper() { return false; }
  get height() { return this.chain.head.height; }
  get head() { return this.chain.head; }
  get gid() { return this.chain.gid; }
  get alarms() { return this.chain.alarms; }
  submit(pub, k, a) {
    if (pub !== this.node.me) return Promise.reject(new Error('Only this tab\'s land plays here.'));
    if (k === 'join') {
      const p = this.chain.world.getPlayerByPub(pub);
      return p ? Promise.resolve(p) : Promise.reject(new Error('You have no land in the World yet.'));
    }
    if (k === 'touch') {
      const why = this.node.callProblem('touch');
      return why ? Promise.reject(Object.assign(new Error(why.message), { code: why.code, retryMs: why.retryMs })) : Promise.resolve(undefined);
    }
    if (k === 'tool') return this.node.call('tool', a);
    if (k === 'cmd') return this.node.call('cmd', a, { quiet: true });
    return this.node.submit(k, a);
  }
  input() { /* going offline: the World's presence rule (heartbeats) does it */ }
}

/** Connections that watch the World (no land): its static state, state frames and public events. */
class Watchers {
  constructor(chain) {
    this.chain = chain;
    this.world = chain.world;
    this.conns = new Map();   // page connection number -> send(msg)
    this.encoder = new StateEncoder({ keyframeTicks: CONFIG.TICK_HZ * 10 });
    const w = this.world;
    this._fns = [
      ['plot', (plot) => this._all({ t: 'plot', plot })],
      ['hp', (hp) => this._all({ t: 'hp', hp })],
      ['nodes', (nodes) => this._all({ t: 'nodes', nodes })],
      ['market', () => this._all({ t: 'market', offers: w.market.listOffers() })],
      ['event', (evt) => { if (evt.kind !== 'notice') this._all({ t: 'event', ...evt }); }],
    ];
    for (const [e, f] of this._fns) w.on(e, f);
    this._chainFns = [
      ['block', ({ block }) => this._all({ t: 'chain', height: block.h, hash: block.hash })],
      ['reorg', () => { this.encoder.last.clear(); for (const [c, send] of this.conns) this._welcome(c, send); }],
    ];
    for (const [e, f] of this._chainFns) chain.on(e, f);
  }
  dispose() {
    for (const [e, f] of this._fns) this.world.off(e, f);
    for (const [e, f] of this._chainFns) this.chain.off(e, f);
    this.conns.clear();
  }
  _all(msg) { const text = JSON.stringify(msg); for (const send of this.conns.values()) send(text); }
  _welcome(c, send) {
    const w = this.world;
    send(JSON.stringify({ t: 'welcome', you: { id: null, plotId: null, aiSecret: null, watching: true }, rules: RULES, world: w.staticState(), land: null, offers: w.market.listOffers() }));
    send(JSON.stringify(this.encoder.full(w.dynamicState())));
    send(JSON.stringify({ t: 'chain', height: this.chain.head.height, hash: this.chain.head.hash, genesis: this.chain.gid, alarms: this.chain.alarms.length }));
  }
  open(c) {
    const send = (data) => post({ k: 'msg', c, data });
    this.conns.set(c, send);
    this._welcome(c, send);
  }
  close(c) { this.conns.delete(c); }
  advance() {
    if (this.conns.size) this._all(this.encoder.next(this.world.dynamicState()));
    else this.encoder.last.clear();
  }
}

// Messages go to the page as JSON text, exactly what a WebSocket carries; a broadcast is serialized once.
const wire = new WeakMap();
const encode = (msg) => {
  let data = wire.get(msg);
  if (data === undefined) { data = JSON.stringify(msg); wire.set(msg, data); }
  return data;
};

function openConn(c, watch) {
  if (!host) { post({ k: 'close', c, code: 4002, reason: 'the World is not running in this tab yet' }); return; }
  if (watch) {
    conns.set(c, { kind: 'watch' });
    watchers.open(c);
    return;
  }
  let id = null;
  id = host.open({
    send: (msg) => post({ k: 'msg', c, data: encode(msg) }),
    close: (code, reason) => {
      post({ k: 'close', c, code, reason });
      conns.delete(c);
      queueMicrotask(() => host?.closed(id));
    },
  });
  conns.set(c, { kind: 'player', id });
}

/** A watcher sends nothing that acts; a tool call (the player's AI) is answered: why there is no land yet, and when to try again. */
function watchMessage(c, data) {
  const out = watchAnswer(data, node ? node.info() : null);
  if (out) post({ k: 'msg', c, data: out });
}

/** The answer to what a watcher sent (data: the raw text), from info(): a toolResult refusal for a tool call, else null. */
export function watchAnswer(data, info) {
  return refusalAnswer(data, callRefusal(info && info.land ? { ...info, land: null } : info));
}

/** A tool call (data: the raw text) refused with `why` ({message}): the toolResult text; null for any other message. */
function refusalAnswer(data, why) {
  if (!why || typeof data !== 'string' || data.length > 200000 || !data.startsWith('{"t":"tool"')) return null;
  let msg;
  try { msg = JSON.parse(data); } catch { return null; }
  if (!msg || typeof msg !== 'object') return null;
  const id = (typeof msg.id === 'string' && msg.id.length <= 64) || Number.isFinite(msg.id) ? msg.id : null;
  return JSON.stringify({ t: 'toolResult', id, ok: false, error: why.message });
}

/**
 * A message of the page's player connection (data: the raw text) to its GameHost. A tool call while the
 * node refuses every call (callRefusal: held while it catches up, or no World or no land here) is answered
 * at once with that reason (reply(text)) and never reaches the GameHost: its rate windows would count it,
 * and the AI polling a held tab would use them up (BACKLOG "a held tab's tool calls run into GameHost's
 * frozen rate windows"; the GameHost's windows also run on real time, `clock` in syncHost). → what
 * host.receive returns.
 */
export function receiveFromPage(h, id, data, n, reply) {
  if (typeof data === 'string' && data.startsWith('{"t":"tool"')) {
    const out = refusalAnswer(data, n ? n.callProblem('touch') : callRefusal(null));
    if (out) { reply(out); return undefined; }
  }
  return h.receive(id, data);
}

/** The node's chain object changed (or went): every page connection starts again on the new one. */
function syncHost() {
  const chain = node?.chain || null;
  if (chain === hostChain) return;
  for (const [c, x] of [...conns]) {
    conns.delete(c);
    if (x.kind === 'player') host?.closed(x.id);
    post({ k: 'close', c, code: 4001, reason: 'the World changed in this tab' });
  }
  host?.dispose(); ledger?.dispose(); watchers?.dispose();
  host = null; ledger = null; watchers = null;
  hostChain = chain;
  lastTick = -1;
  if (!chain) return;
  stats.rebuilds++;
  ledger = new WorldLedger(node, chain);
  host = new GameHost({
    world: chain.world,
    auth: createAuth(),
    hostIds: [WORLD_HOST_ID],
    random: (buf) => crypto.getRandomValues(buf),
    log: (...a) => log(`[host] ${a.map((x) => (x && x.message) || String(x)).join(' ')}`),
    ledger,
    // its rate windows on real time: the World's time stands still while this tab is held or hears no block
    clock: () => performance.now() / 1000,
  });
  watchers = new Watchers(chain);
}

function pump() {
  const t0 = performance.now();
  try {
    syncHost();
    const w = hostChain?.world;
    if (host && w && w.tickCount !== lastTick) {
      lastTick = w.tickCount;
      host.advance(1);        // the ledger never steps: this sends the state frame and checks join timeouts
      watchers.advance();
    }
    const now = Date.now();
    if (node && (infoDirty || now - infoAt >= INFO_EVERY_MS)) {
      infoDirty = false;
      infoAt = now;
      post({ k: 'world', info: worldView(), asides, canFound: SITE.worldFounding === true });
    }
  } catch (err) {
    log(`pump: ${err && err.stack || err}`);
  }
  const ms = performance.now() - t0;
  if (ms > stats.maxPumpMs) stats.maxPumpMs = Math.round(ms * 10) / 10;
}

/** node.info() plus what only the details panel shows (refused counters, links, the store's writes). */
function worldView() {
  const info = node.info();
  const s = node.stats();
  info.diag = { refused: s.refused, counts: s.counts, links: s.links, store: store.stats(), out: s.out };
  return info;
}

function statsNow() {
  const w = node?.chain?.world;
  return {
    tick: w ? w.tickCount : null, time: w ? w.time : null, players: host?.playerCount ?? 0, watchers: watchers?.conns.size ?? 0,
    world: node ? worldView() : null, store: store ? store.stats() : null, rebuilds: stats.rebuilds, maxPumpMs: stats.maxPumpMs,
    chain: node?.chain ? { height: node.chain.head.height, hash: node.chain.head.hash, tick: node.chain.head.tick, genesis: node.chain.gid, name: 'world',
      keeper: node.chain.keeper?.pub ?? null, alarms: node.chain.alarms.length } : null,
    log: logLines.slice(-50), webrtc: { removed: REMOVED_RTC, gone: noWebRTC() },
  };
}

// ---------- the player's choices ----------

/** "Start over": the chain is set aside, the land key kept, the tab syncs as a new one. → {ok, why} */
async function startOver() {
  if (!node) return { ok: false, why: 'The World is not running in this tab.' };
  const r = await node.startOver();
  infoDirty = true;
  await refreshAsides();
  return r.ok ? { ok: true, why: 'this tab put its copy of the World aside (kept in this browser) and joins again like a new tab' } : r;
}

/** "Found the World" (no pin, a site whose configuration allows it). → {ok, why, block1?} */
async function found() {
  if (SITE.worldFounding !== true) return { ok: false, why: 'This site does not let a tab found the World.' };
  if (!node) return { ok: false, why: 'The World is not running in this tab.' };
  const r = await node.found();
  infoDirty = true;
  // plain words (live-cleanup): the World's fingerprint (block 1) is under "About the World"; the panel
  // shows this result for a moment only (client/world-panel.js FOUND_NOTICE_MS)
  return r.ok ? { ...r, why: 'the World is founded in this tab, which runs it now' } : r;
}

/**
 * "Take my set-aside World back" (only while the node waits, nobody holding the World being heard): the
 * newest chain this browser set aside by a start over becomes its chain again, and a node starts on it as
 * a returning tab (it takes over when nobody holds the World; it re-runs the World's blocks when they
 * connect). → {ok, why, height?}
 */
async function takeBack() {
  if (!node || node.phase !== 'waiting') return { ok: false, why: 'Only while this tab waits, with nobody holding the World online.' };
  const list = await store.asides();
  const a = [...list].reverse().find((x) => x.kind === 'startOver');
  if (!a) return { ok: false, why: 'No World was set aside here by a start over.' };
  const old = node;
  await old.stop({ save: false });
  let r;
  try { r = await store.takeBack(a.id); } catch (err) { r = { ok: false, why: `The World could not be taken back: ${err.message}` }; }
  await startNode();
  syncHost();
  return r.ok ? { ok: true, why: 'Your World is back: this tab goes on from it.', height: a.height } : r;
}
