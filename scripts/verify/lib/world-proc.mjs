// Preload for the `world` scenario: `node --import <this file> scripts/world-node.mjs ...` runs the
// REAL runner (its flags, its directory store, its throwaway keys, its WorldNode) and adds what the
// scenario needs to look inside and drive it, over the Node IPC channel (spawn with stdio 'ipc'):
//
//   {id, op: 'state'}                 → info(), counts, refused, head, first block, recent state hashes, block log
//   {id, op: 'orders', on, everyMs}   → a pump of signed move orders of this node's land (submit 'cmd')
//   {id, op: 'sent'}                  → the sequence numbers of the orders whose submit resolved, and failures
//   {id, op: 'cmds', fromH}           → [land, seq] of every land command in the kept blocks above fromH
//   {id, op: 'rank', skip}            → this node's place among the takeover candidates other than `skip`
//   {id, op: 'claims'}                → the claims in the kept blocks: draw signature verified, plot drawn vs held
//   {id, op: 'block', h}              → {h, hash, prev, from, to, keeper} of a kept block
//   {id, op: 'snaps', on}             → on false: this node serves no snapshot (answers busy, as with none to give)
//
// ERAFABER_VERIFY_WORLD (JSON) sets: address and workerOrigin (below), timing (relay link timing for the test, the scenario's
// speed-up like the --test-* flags), liar (true: this node serves snapshots whose world was altered,
// so their state hash differs from their block, and answers hellos at once, so a newcomer asks it).
// The node's object model is not changed otherwise: everything it does is the product's code.
import { WorldNode } from '../../../sim/world-node.js';
import { World } from '../../../sim/world.js';
import { verifySig, drawText } from '../../../sim/chain.js';
import { drawPlot } from '../../../sim/world-chain.js';
import { plotOrigin } from '../../../sim/config.js';

const opts = (() => { try { return JSON.parse(process.env.ERAFABER_VERIFY_WORLD || '{}'); } catch { return {}; } })();
// address: the client address this node shows the local Worker (CF-Connecting-IP, which wrangler's
// local mode takes from the client): each node is another player on another address
if (opts.address && opts.workerOrigin && typeof globalThis.WebSocket === 'function') {
  const Base = globalThis.WebSocket;
  globalThis.WebSocket = class extends Base {
    constructor(url, protocols) {
      if (String(url).startsWith(opts.workerOrigin)) super(url, { protocols, headers: { 'cf-connecting-ip': opts.address } });
      else super(url, protocols);
    }
  };
}
let node = null;
const blockLog = [];          // [{h, hash, keeper, at}] of the blocks this node took (wall ms)
const stateAt = new Map();    // height -> world.stateHash() at the end of that block (as a follower)
const sent = [];              // sequence numbers of orders that were handed to the chain
const failed = [];            // submit errors
const hellos = [];            // [{land, which, at}] hellos this node received (a newcomer's first contact)
let pump = null;
let noSnaps = false;          // op 'snaps' {on: false}: this node serves no snapshot (busy) until it is on again

const origStart = WorldNode.prototype.start;
WorldNode.prototype.start = async function start(...args) {
  node = this;
  if (opts.timing) this.net = { ...this.net, timing: { ...(this.net.timing || {}), ...opts.timing } };
  if (opts.liar) {
    this.random = () => 0;    // answers a hello after the shortest wait, so a newcomer has its roster
    const orig = this._snapPayload.bind(this);
    this._snapPayload = () => {
      const s = orig();
      if (!s) return s;
      const w = JSON.parse(s.base.snapshot);
      w.rng = (w.rng + 1) >>> 0;   // a different world at the same block: its state hash differs
      return { ...s, base: { ...s.base, snapshot: JSON.stringify(w) } };
    };
  }
  // the scenario may stop this node serving snapshots for a while (op 'snaps'): it answers a newcomer's
  // request as the product does when it has none to give (busy, try later), so the newcomer takes another's
  const snapPayload = this._snapPayload.bind(this);
  this._snapPayload = () => (noSnaps ? null : snapPayload());
  const onHello = this._onHello.bind(this);
  this._onHello = (msg, from) => {
    hellos.push({ land: from.land, which: from.which, at: Date.now() });
    if (hellos.length > 200) hellos.shift();
    return onHello(msg, from);
  };
  this.on('block', (b) => {
    blockLog.push({ h: b.h, hash: b.hash, keeper: b.keeper, at: Date.now() });
    if (blockLog.length > 600) blockLog.shift();
  });
  const watch = setInterval(() => {
    const c = this.chain;
    if (!c || this.phase !== 'live' || c.isKeeper) return;
    if (c.world.tickCount !== c.head.tick || stateAt.has(c.head.height)) return;
    stateAt.set(c.head.height, c.world.stateHash());
    if (stateAt.size > 400) stateAt.delete(stateAt.keys().next().value);
  }, 20);
  watch.unref();
  return origStart.apply(this, args);
};

function unitsOf(c, pub) {
  const p = c.world.getPlayerByPub(pub);
  if (!p) return [];
  return [...c.world.units.values()].filter((u) => u.plotId === p.plotId).map((u) => u.id);
}

function startOrders(everyMs) {
  if (pump) clearInterval(pump);
  let i = 0;
  pump = setInterval(() => {
    const n = node;
    const c = n?.chain;
    if (!c || n.phase !== 'live' || !n._registered(n.me) || !n._tpOk()) return;
    const p = c.world.getPlayerByPub(n.me);
    const u = unitsOf(c, n.me);
    if (!p || !u.length) return;
    const o = plotOrigin(p.plotId);
    i++;
    const pr = n.submit('cmd', { t: 'order', unitIds: [u[i % u.length]], order: { type: 'move', x: o.x + 6 + (i % 9), z: o.z + 8 + (i % 5) } });
    const seq = c.issued.get(n.me);
    pr.then(() => { sent.push(seq); }, (err) => { failed.push({ seq, error: String(err && err.message || err).slice(0, 120) }); });
  }, everyMs);
}

async function handle(m) {
  const n = node;
  const c = n?.chain;
  switch (m.op) {
    case 'state': {
      const info = n ? n.info() : null;
      return {
        pid: process.pid, me: n?.me ?? null, info, counts: n ? { ...n.counts } : null, refused: n ? { ...n.refused } : null,
        isKeeper: !!c?.isKeeper, height: c ? c.head.height : null, hash: c ? c.head.hash : null, tick: c ? c.head.tick : null,
        baseHeight: c ? c.base.height : null, first: n?.first ? n.first.hash : (c && c.base.height === 0 && c.blocks[0]?.h === 1 ? c.blocks[0].hash : null),
        alarms: c ? c.alarms.length : 0, usingReserve: !!n?.links.primary?.stats().usingReserve, reserveLink: !!n?.links.reserve,
        stateAt: Object.fromEntries(stateAt), blockLog: blockLog.slice(-200), keeperLog: n ? n.keeperLog.slice() : [],
        hashes: c ? Object.fromEntries(c.blocks.slice(-200).map((b) => [b.h, b.hash])) : {},
        reserveCounts: n?.links.reserve ? n.links.reserve.stats().counts : null,
        links: n ? n.stats().links : null, hellos: hellos.slice(),
      };
    }
    case 'snaps': noSnaps = !m.on; return { on: !noSnaps };
    case 'orders': if (m.on) startOrders(m.everyMs || 250); else { clearInterval(pump); pump = null; } return { on: !!pump };
    case 'sent': return { sent: sent.slice(), failed: failed.slice(), pending: n ? n.out.size : 0 };
    case 'cmds': {
      if (!c) return [];
      const out = [];
      for (const b of c.blocks) if (b.h > (m.fromH ?? 0)) for (const e of b.cmds) if (e.c) out.push([e.c.land, e.c.seq, e.c.k, b.h]);
      return out;
    }
    case 'rank': return c ? n._rank(n.policy.state(c.seqs), m.skip) : null;
    case 'block': { const b = c && n._blockAt(m.h); return b ? { h: b.h, hash: b.hash, prev: b.prev, from: b.from, to: b.to, keeper: b.keeper } : null; }
    case 'claims': {
      if (!c) return null;
      const plots = new World({ seed: n.genesis.seed }).plots.map((p) => ({ id: p.id, ownerId: null }));
      const out = [];
      for (const b of c.blocks) {
        for (const e of b.cmds) {
          if (!e.c || e.c.k !== 'claim') continue;
          const sigOk = typeof e.d === 'string' && await verifySig(b.keeper, e.d, drawText(n.gid, e.s));
          const drawn = typeof e.d === 'string' ? drawPlot({ plots }, e.d) : null;
          const held = c.world.getPlayerByPub(e.c.land)?.plotId ?? null;
          if (drawn !== null && drawn >= 0) plots.find((p) => p.id === drawn).ownerId = 'x';
          out.push({ land: e.c.land, h: b.h, sigOk, drawn, held });
        }
      }
      return { fromBlock1: c.base.height === 0, list: out };
    }
    default: throw new Error(`unknown op ${m.op}`);
  }
}

if (typeof process.send === 'function') {
  process.on('message', (m) => {
    if (!m || typeof m !== 'object' || m.id === undefined) return;
    Promise.resolve().then(() => handle(m)).then(
      (value) => { try { process.send({ id: m.id, ok: true, value }); } catch { /* channel closed */ } },
      (err) => { try { process.send({ id: m.id, ok: false, error: String(err && err.stack || err) }); } catch { /* channel closed */ } },
    );
  });
  process.channel?.unref?.();
}
