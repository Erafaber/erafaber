// The World's chain rules (docs/DESIGN.md "The test phase of the World"; contract:
// docs/plan/stage2.md "The World's node"; decisions: NOTES.md "The World's node"). A policy that
// sim/chain.js ChainNode applies when its genesis is the World's: who may sign a block (the keeper
// rotation), what a claim does (the land draw), presence (heartbeats), and the World's own chain
// state. Pure and deterministic: no clock, no randomness, no I/O (synchronous SHA-256 from
// sim/relay-work.js). Every node runs the same function on the same blocks.
//
// The World's chain state rides in the chain's per-land sequence map (ChainNode.seqs), under keys
// no land key can take (land keys are 64 hex): so it is saved, checkpointed, committed by every
// block's state digest and restored exactly like the sequence numbers, with no new field anywhere.
//   '~w'          {keeper, term, seed, pool, lastClaim}: the current keeper, the height of the first
//                 block of its term, the seed of the next draw (the `prev` of that first block),
//                 the lands connected when the term began (sorted), the tick of the last new land
//   '~tp:<land>'  the land's transport key (client/relay-crypto.js): whom the links listen to
//   '~at:<land>'  the tick of the land's last applied command (its presence)
//   '~b1'         the hash of the World's block 1 (set at the end of block 2, from its prev): every
//                 later state digest commits to the block 1 the chain descends from, so a snapshot
//                 at any height >= 2 states its block 1 under its keeper's signature (the pin check,
//                 sim/world-node.js; docs/plan/stage2.md "The World's node", "Block 1 is pinned")
// A solo chain never has these keys, so its digests are unchanged.
import { CONFIG, CRATER_PLOT } from './config.js';
import { sha256Sync } from './relay-work.js';
import { applyLandCommand } from './commands.js';

const HZ = CONFIG.TICK_HZ;
const HEX64 = /^[0-9a-f]{64}$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** The World's rules. The test-only speed-ups of worldPolicy() replace TERM_BLOCKS and LAND_INTERVAL_TICKS. */
export const WORLD_RULES = Object.freeze({
  TERM_BLOCKS: 60,                      // one keeper orders 60 blocks (60 s), then the role passes by lot
  MAX_LANDS: CONFIG.MAX_PLAYERS,        // 24: every plot but the crater
  LAND_INTERVAL_TICKS: 600 * HZ,        // a new land at most every 10 minutes of world time
  CONNECTED_TICKS: 30 * HZ,             // a land with a command in the last 30 s is connected (the next draw)
  OFFLINE_TICKS: 60 * HZ,               // no command for 60 s: the land goes offline (truce TRUCE.OFFLINE_S later)
});

export const STATE_KEY = '~w';
export const BLOCK1_KEY = '~b1';
const TP = '~tp:';
const AT = '~at:';
export const DRAW_DOMAIN = 'erafaber-draw:v1\n';        // the keeper's signature over a claim (sim/chain.js drawText)
const PLOT_DOMAIN = 'erafaber-plot:v1\n';               // the plot from that signature
const LOT_DOMAIN = 'erafaber-keeper-lot:v1\n';          // the order of the next keepers

const EMPTY = Object.freeze({ keeper: null, term: 0, seed: null, pool: Object.freeze([]), lastClaim: null });

/** The World's chain state in a sequence map (EMPTY before block 1). */
export const worldState = (seqs) => seqs.get(STATE_KEY) || EMPTY;

/** The hash of the World's block 1 that a chain state commits to (null before block 2). */
export const worldBlock1 = (seqs) => { const v = seqs instanceof Map ? seqs.get(BLOCK1_KEY) : (isObj(seqs) ? seqs[BLOCK1_KEY] : undefined); return typeof v === 'string' && HEX64.test(v) ? v : null; };

/** The registered lands: [{land, tp, at}] sorted by land key. */
export function worldLands(seqs) {
  const out = [];
  for (const [k, v] of seqs) if (k.startsWith(TP)) { const land = k.slice(TP.length); out.push({ land, tp: v, at: seqs.get(AT + land) ?? null }); }
  return out.sort((a, b) => (a.land < b.land ? -1 : a.land > b.land ? 1 : 0));
}
export const landEntry = (seqs, pub) => (seqs.has(TP + pub) ? { land: pub, tp: seqs.get(TP + pub), at: seqs.get(AT + pub) ?? null } : null);

/** The order of the next keepers: the pool sorted by SHA-256(LOT_DOMAIN | seed | land), ties by key. */
export function keeperOrder(pool, seed) {
  const keyed = pool.map((land) => ({ land, k: toHex(sha256Sync(`${LOT_DOMAIN}${seed}\n${land}`)) }));
  keyed.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.land < b.land ? -1 : a.land > b.land ? 1 : 0));
  return keyed.map((x) => x.land);
}

/** The plot a claim gets: SHA-256(PLOT_DOMAIN | draw signature), its first 6 bytes modulo the free plots (ascending ids). */
export function drawPlot(world, draw) {
  const free = world.plots.filter((p) => !p.ownerId && p.id !== CRATER_PLOT).map((p) => p.id).sort((a, b) => a - b);
  if (!free.length) return -1;
  const h = sha256Sync(PLOT_DOMAIN + draw);
  let n = 0;
  for (let i = 0; i < 6; i++) n = n * 256 + h[i];
  return free[n % free.length];
}

/** World.join() on a given plot: the plot choice is shadowed for this one call (sim/world.js is not this delivery's). */
function joinOnPlot(world, name, pub, plotId) {
  world._freePlotId = () => plotId;
  try { return world.join(name, pub); } finally { delete world._freePlotId; }
}

/**
 * The World's policy for sim/chain.js. testOnly: {termBlocks, landIntervalTicks} replace the rules'
 * numbers for tests (every node of a test must use the same; never set by the site).
 */
export function worldPolicy({ testOnly = null } = {}) {
  const R = { ...WORLD_RULES };
  if (testOnly) {
    if (testOnly.termBlocks !== undefined) { if (!(Number.isInteger(testOnly.termBlocks) && testOnly.termBlocks >= 2)) throw new Error('testOnly.termBlocks: an integer >= 2'); R.TERM_BLOCKS = testOnly.termBlocks; }
    if (testOnly.landIntervalTicks !== undefined) { if (!(Number.isInteger(testOnly.landIntervalTicks) && testOnly.landIntervalTicks >= 1)) throw new Error('testOnly.landIntervalTicks: an integer >= 1'); R.LAND_INTERVAL_TICKS = testOnly.landIntervalTicks; }
  }
  Object.freeze(R);

  const successor = (st) => (st.pool.length ? keeperOrder(st.pool, st.seed)[0] : st.keeper);
  const anyLand = (seqs) => { for (const k of seqs.keys()) if (k.startsWith(TP)) return true; return false; };

  /**
   * Who may sign block h, from the chain state at the end of block h-1: in an empty World (block 1,
   * or every land reclaimed) anyone, the founder's block holding its own claim; otherwise any
   * registered land. The chain cannot enforce the rotation in this phase: a keeper's silence cannot
   * be proven, so a takeover is always valid, and so is a keeper that goes on past its term (it may
   * be the only one there, as when it wakes a sleeping World). The lot is enforced by the honest
   * nodes (they hand over at the end of a term and follow the drawn successor) and by the branch
   * rule: at equal activity, the branch whose first keeper ranks first wins (rank()).
   */
  function keeperOk(pub, h, seqs) {
    if (!anyLand(seqs)) return true;
    return seqs.has(TP + pub);
  }

  /**
   * The place of `pub` as the keeper of block h, for the branch rule's tie-break (lower first): the
   * keeper within its term -1; then the lot's order of the term's pool (the drawn successor 0); then
   * the other lands; the keeper past its term last.
   */
  function rank(st, pub, h) {
    if (pub === st.keeper && h - st.term < R.TERM_BLOCKS) return -1;
    const i = keeperOrder(st.pool, st.seed).indexOf(pub);
    if (i === 0) return 0;                       // the drawn successor (the keeper itself when the lot drew it again)
    if (pub === st.keeper) return 1e6;           // a keeper going on past its term without the lot
    return i > 0 ? i : st.pool.length;
  }

  /** Why `pub` cannot claim a land now (tick `at`), or null. → {code: 'bad'|'have'|'full'|'wait', why, nextAt?} */
  function claimProblem(world, seqs, pub, a, at) {
    if (!isObj(a) || typeof a.tp !== 'string' || !HEX64.test(a.tp)) return { code: 'bad', why: 'A claim names the land\'s transport key.' };
    if (a.name !== undefined && (typeof a.name !== 'string' || a.name.length > 40)) return { code: 'bad', why: 'Invalid name.' };
    if (world.getPlayerByPub(pub)) return { code: 'have', why: 'This key already has a land.' };
    let lands = 0;
    for (const p of world.players.values()) if (p.pub) lands++;
    if (lands >= R.MAX_LANDS || drawPlot(world, '0') < 0) return { code: 'full', why: `The World is full (${R.MAX_LANDS} lands): you can watch it and claim when a land is free.` };
    const st = worldState(seqs);
    if (st.lastClaim !== null && at < st.lastClaim + R.LAND_INTERVAL_TICKS) {
      const nextAt = st.lastClaim + R.LAND_INTERVAL_TICKS;
      return { code: 'wait', nextAt, why: `A new land opens every ${R.LAND_INTERVAL_TICKS / HZ} s of world time; the next at tick ${nextAt}.` };
    }
    return null;
  }

  /**
   * A land command of the World (chain.js applyEntry; the sequence number is already recorded).
   * Every command records the land's presence. claim {name, tp}: a new land on the plot drawn from
   * the keeper's signature over the claim (e.d); join {name, tp?}: an existing land comes back
   * (rename, online, a new transport key); beat {}: a heartbeat (online). Others: sim/commands.js.
   */
  function applyCommand(world, seqs, e, a) {
    const { land, k } = e.c;
    if (seqs.has(TP + land)) seqs.set(AT + land, e.at);
    if (k === 'claim') {
      const p = claimProblem(world, seqs, land, a, e.at);
      if (p) throw new Error(p.why);
      const plotId = drawPlot(world, e.d);
      const player = joinOnPlot(world, typeof a.name === 'string' ? a.name : '', land, plotId);
      seqs.set(TP + land, a.tp);
      seqs.set(AT + land, e.at);
      seqs.set(STATE_KEY, Object.freeze({ ...worldState(seqs), lastClaim: e.at }));
      return player;
    }
    if (k === 'join') {
      if (!world.getPlayerByPub(land)) throw new Error('This key has no land in the World: claim one.');
      if (a.tp !== undefined) {
        if (typeof a.tp !== 'string' || !HEX64.test(a.tp)) throw new Error('Invalid transport key.');
        seqs.set(TP + land, a.tp);
      }
      return world.join(typeof a.name === 'string' ? a.name : '', land);
    }
    if (k === 'beat') {
      const p = world.getPlayerByPub(land);
      if (!p) throw new Error('This key has no land in this world.');
      if (!p.online) world.setOnline(p.id, true);
      return undefined;
    }
    return applyLandCommand(world, land, k, a);
  }

  /**
   * After the last tick of block h, before its state digest (keeper and followers alike): at block 2
   * the hash of block 1 (its prev) is recorded under '~b1'; a new
   * term when the keeper changed or the term ran out (its pool: the lands connected now, plus the
   * keeper; its seed: the block's prev hash); lands silent for OFFLINE_TICKS go offline; a land the
   * world reclaimed leaves the registry.
   */
  function endBlock(world, seqs, { h, keeper, prev, to }) {
    if (h === 2) seqs.set(BLOCK1_KEY, prev);   // block 1's hash, committed by every later digest
    let st = worldState(seqs);
    const lands = worldLands(seqs);
    if (st.keeper !== keeper || h - st.term >= R.TERM_BLOCKS) {
      const pool = lands.filter((l) => l.at !== null && l.at >= to - R.CONNECTED_TICKS).map((l) => l.land);
      if (seqs.has(TP + keeper) && !pool.includes(keeper)) pool.push(keeper);
      pool.sort();
      st = Object.freeze({ keeper, term: h, seed: prev, pool: Object.freeze(pool), lastClaim: st.lastClaim });
      seqs.set(STATE_KEY, st);
    }
    for (const l of lands) {
      const p = world.getPlayerByPub(l.land);
      if (!p) { seqs.delete(TP + l.land); seqs.delete(AT + l.land); continue; }
      if (p.online && (l.at === null || l.at < to - R.OFFLINE_TICKS)) world.setOnline(p.id, false);
    }
  }

  return { name: 'world', rules: R, keeperOk, rank, claimProblem, applyCommand, endBlock, successor, order: keeperOrder, state: worldState, lands: worldLands, land: landEntry, block1: worldBlock1 };
}
