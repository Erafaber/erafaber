// The World's node (docs/DESIGN.md "One world, one continuous map", "The network", "The test
// phase of the World"; contract: docs/plan/stage2.md "The World's node"; decisions and residuals:
// NOTES.md "The World's node"). Several players' tabs keep ONE World on one chain (sim/chain.js
// with the World's policy, sim/world-chain.js) through the relay link (client/relay-link.js). No
// page and no DOM: it runs unchanged in Node, in a page and in a Web Worker. The relay link, the
// storage and the keys are given by the caller (sim/ imports nothing from client/).
//
//   const node = new WorldNode({ genesis, land, transport, name, relays, net, store })
//   await node.start()            // finds the World (or, with no pin, writes its block 1), then keeps or follows it
//   await node.submit(k, a)       // a command of this node's land (sim/commands.js kinds)
//   await node.call(k, a)         // ... and the result or error recorded for it in the block that holds it (the page's AI, its orders)
//   node.info()                   // everything the page shows (role, relays, lands, next land, branch, ...)
//   await node.startOver()        // the page's "start over": the chain is set aside, the land key kept, the node syncs as a new one
//   node.on('status' | 'role' | 'block' | 'branch' | 'claim' | 'deepFork' | 'alarm' | 'waiting' | 'setAside' | 'founded' | 'tooFarBehind', fn)
//
// A node that holds a chain moves only by re-running blocks that connect to it, or by the branch rule
// from a block it holds; never by a snapshot (docs/plan/stage2.md "Returning to the World"). Too far
// behind every land's kept history, it starts over as a new node, explicitly ('tooFarBehind'), when lands
// of its own chain say so; when only keys its chain does not know say so, it reports and the player
// decides (tooFarBehind.playerMayStartOver, startOver()).
//
// Block 1 is pinned (docs/plan/stage2.md "Block 1 is pinned"): with `pin` (SITE.worldBlock1, the hash of
// the World's block 1 written into the site configuration once the maintainer founded it) a node never
// writes block 1, waits when nobody holds the World, refuses every roster, block, page of blocks and
// snapshot that states another block 1, and does not continue a saved chain of another block 1. With no
// pin (null: before the World is founded, and test Worlds) a node founds when nobody is there.
//   await node.stop()             // a keeper seals and publishes what it ran, everything is saved
import { CONFIG } from './config.js';
import { World } from './world.js';
import { Emitter } from './emitter.js';
import { isPublicKeyHex } from './auth.js';
import { retryWait } from './host.js';
import {
  ChainNode, checkGenesis, genesisId, blockHash, blockBody, blockText, verifySig, stateDigest, chooseBranch, normalize, withoutSecrets,
  BLOCK_TICKS, EXPIRY_TICKS, MAX_COMMAND_CHARS,
} from './chain.js';
import { setRulesVersion } from './rule-versions.js';
import { worldPolicy, worldBlock1, WORLD_RULES } from './world-chain.js';

const HZ = CONFIG.TICK_HZ;
const HEX64 = /^[0-9a-f]{64}$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v) => Number.isSafeInteger(v);
const isHex64 = (v) => typeof v === 'string' && HEX64.test(v);
const MiB = 1024 * 1024;
/** call()'s refusals and answers that are not the command's own: an Error with `code` and `retryMs` (ms, null: do not retry by itself). */
const callError = ({ code, message, retryMs = null }) => Object.assign(new Error(message), { code, retryMs });

/** The node's numbers (wall-clock milliseconds). testOnly options of WorldNode replace some for tests. */
export const WORLD_NODE = Object.freeze({
  FIND_WAIT_MS: 8000,          // "nobody is there": no answer for this long while a relay serves the link (own or reserve), then as long on the reserve (the probe)
  PROBE_GIVE_UP_MS: 10000,     // the probe's reserve relays not serving for this long after its wait: the reserve is down, the own relays decided
  FIND_JITTER_MS: 2000,        // a random extra wait, so nodes that start together rarely found together
  HELLO_GAPS_MS: [2000, 2000], // hellos at 0, 2 and 4 s, then at most one per 30 s (receivers' budget per stranger key)
  SLOW_RESEND_MS: 30000,
  CLAIM_GAPS_MS: [3000, 3000], // a claim is sent at 0, 3, 6 s, then at most once per 30 s (docs/plan/stage2.md)
  SILENCE_MS: 3000,            // no block for 3 s: the keeper is silent; the first in the lot's order takes over
  RANK_STEP_MS: 1000,          // each later candidate waits one second more
  BEAT_MS: 10000,              // a land's heartbeat (a `beat` command) every 10 s
  BEACON_MS: 30000,            // the keeper's roster in the open room (strangers and other branches see the World)
  RESEND_MS: 3000,             // a command not in a block after 3 s is sent again (to the keeper of the moment)
  SAVE_EVERY_MS: 5000,         // the chain is written to the store every 5 s and when the node stops
  REQUEST_TIMEOUT_MS: 4000,    // an unanswered request for blocks is given up (another may be made)
  GAP_WAIT_MS: 2500,           // a keeper holds a land's command whose sequence number skips one, this long, for the missing one
  SYNC_TIMEOUT_MS: 10000,      // a newcomer whose snapshot does not come asks another land that answered
  ROSTER_COLLECT_MS: 700,      // a newcomer collects the rosters of this long before it picks whom to ask
  ROSTER_ANSWERS: 3,           // a hello gets at most about 3 rosters (the keeper's and two others')
  SNAP_EVERY_MS: 15000,        // a node serves at most one snapshot per 15 s ...
  SNAP_PER_ASKER_MS: 60000,    // ... and one per asker per minute
  BLOCKS_PER_ASKER_MS: 300,    // pages of blocks: one per asker per 0.3 s ...
  DEFER_MS: 1000,              // ... a request that comes too early waits up to 1 s for its page (else `busy`)
  SERVE_CHARS_PER_S: 256 * 1024, // ... and at most 256 KiB of pages a second in all (a token bucket of PAGE_CHARS)
  KEEPER_PAGE_CHARS: 64 * 1024, // the keeper's pages are small: a page queued on its link delays its next block
  HISTORY_BLOCKS: 21600,       // the history a node keeps and serves: 6 hours of the World awake ...
  HISTORY_CHARS: 48 * MiB,     // ... and at most 48 MiB of blocks (NOTES.md "Returning to the World": the numbers)
  ROSTER_PER_ASKER_MS: 10000,  // a hello is answered at most once per 10 s per asker
  ROSTER_ASK_MS: 10000,        // a roster makes a node ask its sender for blocks at most once per 10 s per sender
  RETRY_MIN_MS: 250,           // a `busy` answer's retry time is taken within [0.25, 30] s
  RETRY_MAX_MS: 30000,
  PROVISIONAL_MS: 120000,      // keys heard in a roster are listened to for 2 min unless the chain registers them
  RESERVE_FOLLOW_MS: 60000,    // the reserve link stays open while the World's blocks came only through it in the last minute
  PRIMARY_QUIET_MS: 10000,     // ... "only": no block of the World on the primary link for this long
  WHOLE_SWITCH_TICKS: 10 * 60 * HZ, // NO PIN only: a chain is given up WHOLE (a World founded apart) only while it has run at most 10 min
  WAIT_HELLO_MS: 30000,        // PIN: a node that found nobody waits, saying hello at most once per 30 s (the receivers' stranger budget)
  MAX_FORK_BLOCKS: 1200,       // a fork deeper than 20 min (or than the kept history) is not followed: 'deepFork'
  // returning to the World (docs/plan/stage2.md "Returning to the World")
  EVIDENCE_MS: 60000,          // a roster, block or answer of the World running without this node counts this long (two beacons)
  BACK_HOLD_MS: 150000,        // ... but evidence the node cannot check holds a returner for at most 2.5 min in all per return
                               // (longer than BACK_BUSY_MAX_MS, so an honest "too far behind" is decided before it would take over)
  BACK_WAIT_MS: 10000,         // a node is found too far behind no sooner than this after the first such evidence ...
  BACK_BUSY_MAX_MS: 120000,    // ... `busy` answers keep it waiting, for at most 2 min in all
  BACK_LANDS: 16,              // lands a returning node keeps to ask (from rosters and blocks)
  BACK_PARALLEL: 3,            // ... asking at most 3 at once
  BACK_RETRY_MS: 10000,        // a land that did not answer is asked again 10 s later, 3 times at most
  BACK_HELLO_MS: 10000,        // a returning node says hello (for rosters) at most once per 10 s
  RECENT_MS: 10 * 60000,       // a node that ran a block of the World this recently is never found too far behind
  ASIDE_MAX: 3,                // chains kept aside (of another block 1, too far behind, started over, given up whole): the newest 3
  HEARD_BLOCK_MS: 4 * 60000,   // NO PIN: rosters stop a node from founding for at most 4 min unless a snapshot held together
  MAX_CANDIDATES: 8,           // a newcomer keeps at most 8 lands to ask for a snapshot (strangers with many keys)
  CLOSE_TICKS: 60 * HZ,        // chooseBranch closeTicks: equal activity and heads within a minute: the first blocks decide
  PAGE_BLOCKS: 300,            // blocks per answer
  PAGE_CHARS: 1 * MiB,         // characters of blocks per answer
  BUFFER_BLOCKS: 2000,         // blocks kept while a snapshot downloads
  // the largest message of each type (characters of the JSON); anything larger is refused unread
  MAX_CHARS: Object.freeze({
    hello: 512, roster: 16384, claim: MAX_COMMAND_CHARS + 1024, syncReq: 4096, need: 4096,
    cmd: MAX_COMMAND_CHARS + 1024, block: 4 * MiB, blocks: 4 * MiB, snap: 4 * MiB, nack: 4 * MiB,
  }),
  PULSE_MS: 50,
  FROZEN_MS: 30000,            // no pulse for 30 s: the tab was frozen (asleep); it comes back like a returning node
  PAUSED_MS: 10000,            // a node in the World that is not keeper and heard no block this long: the World is paused (info().paused)
  // call(): a command whose caller waits for its recorded result (delivery ai-in-world; NOTES.md "The AI in the World")
  ANSWER_MS: 20000,            // no block of this node's chain held it this long: the caller is told it may still be applied
  MAX_CALLS: 2000,             // calls waiting at once (beyond: answered at once that the tab is busy)
  // the AI's share of its land's budget (kind 'tool': only the AI sends tool calls; read-only tools send nothing):
  // well under what the relay link sends for one tab (client/relay-link.js LINK_LIMITS: 25 events and 640 KiB a
  // second; a call is about one event per 16 KiB) and under the chain's per-land budget (MAX_LAND_ENTRIES,
  // MAX_LAND_CHARS per block), so the player's own orders always find room
  AI_SHARE: Object.freeze({ callsBurst: 8, callsPerSecond: 4, charsBurst: 256 * 1024, charsPerSecond: 128 * 1024 }),
});

/**
 * What the page must tell the player about the World's test phase (docs/DESIGN.md "The test phase of the
 * World"), in plain words: shown on the join screen and under "About the World" (delivery live-cleanup).
 */
export const TEST_PHASE_FACTS = Object.freeze([
  'This is the World\'s test phase: one World of 24 lands, kept by the players\' own tabs.',
  'One person can take many lands.',
  'The players\' tabs with a land take turns running the World, 60 s each. The tab whose turn it is can hold back or reorder your orders, and can influence whose turn comes later and which free plot a new land gets.',
  'A new tab can be shown a false World by whoever sends it its first copy.',
  'After a very long absence (longer than the history the World\'s tabs keep: about 6 hours of the World running), your tab starts over like a new one (when none of the lands it knew is there, it asks you first): your land comes back with your key, your old copy is kept in this browser.',
  'While your tab waits for the World, public relay servers run by other people can see your internet address.',
  'Orders take effect about a second late.',
  'If the World splits (relays down), the smaller side loses its last minutes when it heals.',
  'The World lives only in its players\' tabs: when every player who holds it is away, a newcomer waits until one returns.',
]);
/** Two of the facts above in their exact, technical terms: shown only under "About the World". */
export const TEST_PHASE_DETAILS = Object.freeze([
  'The tab that runs the World at the moment (the keeper of a 60 s term) can leave out or delay commands, and sway the lot that picks the keeper after the next one and the plot drawn for a new land.',
  'While a tab waits for the World, it also listens on the public reserve relays (Nostr relays run by third parties), whose operators see its IP address.',
]);

/**
 * The page's notice of a move to another branch (info().lastBranch), in plain words. The two numbers are
 * counted over one set (_decide): `lostOrders`, the player's and the AI's orders of the discarded part that
 * the winning branch does not hold; `resentOrders`, those of them sent again (the rest were too old).
 */
export function branchNotice(br) {
  if (!br || typeof br !== 'object') return '';
  if (br.whole) return 'This tab moved to an older World started apart: everything it played before was lost.';
  const s = Math.round(br.lostSeconds ?? 0);
  let t = `Two versions of the World met and this tab took the other one: its last ${s} s of play were undone.`;
  const lost = Number.isInteger(br.lostOrders) ? br.lostOrders : 0;
  const resent = Math.min(lost, Number.isInteger(br.resentOrders) ? br.resentOrders : 0);
  if (lost && resent === lost) t += lost === 1 ? ' Your order from that time was sent again.' : ` Your ${lost} orders from that time were sent again.`;
  else if (lost) {
    const old = lost - resent;
    t += ` ${lost === 1 ? 'One of your orders was' : `${lost} of your orders were`} undone with it: ${resent ? `${resent} sent again, ` : ''}${old === lost ? (lost === 1 ? 'it was' : 'they were') : `${old} ${old === 1 ? 'was' : 'were'}`} too old to send again (give ${old === 1 ? 'it' : 'them'} again if needed).`;
  }
  return t;
}

/** Why a node with a pin waits (info().waiting.why). */
export const WAITING_WHY = 'the World is asleep: waiting for a player who holds it';
/** Why a node with no pin and `founding: 'never'` waits (the page before the World is founded). */
export const NOT_FOUNDED_WHY = 'nobody holds a World here: it has not been founded yet, or every player who holds it is away';

/**
 * Why this tab cannot act for its land right now, in words an AI can act on (what the state is, whether
 * and when to try again), from what info() says: {phase, behind?: {held}, land, spectator?}. null when it
 * can. The node refuses call() with it; the page answers its AI with it while no game connection exists
 * (looking, waiting, syncing) and while it watches (no land).
 */
export function callRefusal(i) {
  if (!i || typeof i !== 'object') return { code: 'stopped', retryMs: null, message: 'The World is not running in this game tab yet: nothing was sent. Try again once the tab shows the World.' };
  switch (i.phase) {
    case 'looking': return { code: 'looking', retryMs: 10000, message: 'This game tab is still looking for the World (it asks the relays who holds it): nothing was sent. Try again in about 10 seconds.' };
    case 'syncing': return { code: 'syncing', retryMs: 10000, message: 'This game tab is downloading the World from another player\'s tab: nothing was sent. Try again in about 10 seconds.' };
    case 'waiting': return { code: 'waiting', retryMs: 60000, message: 'The World is asleep: nobody who holds it is online, so this game tab waits for one of them (it may take minutes or longer). Nothing was sent; try again later and tell the player.' };
    case 'live': break;
    default: return { code: 'stopped', retryMs: null, message: 'The World is not running in this game tab (it stopped or is starting): nothing was sent. If it does not come back, the player should reload the game tab.' };
  }
  if (i.behind && i.behind.held) return { code: 'catchingUp', retryMs: 10000, message: 'This tab is catching up with the World (it re-runs what it missed while it was closed): nothing was sent, and what it shows is old. Try again in about 10 seconds.' };
  if (!i.land) {
    const sp = i.spectator;
    const why = !sp ? 'it claims one by itself as soon as the World allows'
      : sp.code === 'full' ? `the World is full (${WORLD_RULES.MAX_LANDS} lands); it claims one when a land is free`
        : sp.code === 'wait' ? `new lands open one at a time, the next in about ${Math.max(1, Math.round((sp.inMs ?? 0) / 60000))} min; the tab claims it by itself`
          : 'its claim for a land is on its way (the plot is drawn by lot)';
    const retryMs = sp && sp.code === 'wait' ? Math.max(10000, sp.inMs ?? 0) : sp && sp.code === 'full' ? 600000 : 10000;
    return { code: 'noLand', retryMs, message: `This player has no land in the World yet (${why}): nothing was sent, the tab only watches the World. Try again once the player has a land.` };
  }
  return null;
}

/**
 * The hash of block 1 a saved chain (a store's `loaded`) descends from, from everything the save
 * holds: the head's chain state ('~b1', committed by its digest), the head's `first`, a saved block 1.
 * null when none says it or they disagree (then it cannot be tied to a pin).
 */
export function savedBlock1(loaded) {
  const hd = loaded && loaded.head;
  if (!isObj(hd)) return null;
  const vals = [];
  const s = isObj(hd.chain) && isObj(hd.chain.seqs) ? worldBlock1(hd.chain.seqs) : null;
  if (s) vals.push(s);
  if (isObj(hd.first) && hd.first.h === 1 && isHex64(hd.first.hash)) vals.push(hd.first.hash);
  const b = Array.isArray(loaded.blocks) ? loaded.blocks.find((x) => isObj(x) && x.h === 1) : null;
  if (b && isHex64(b.hash)) vals.push(b.hash);
  return vals.length && vals.every((v) => v === vals[0]) ? vals[0] : null;
}

/** The World's genesis from the site's constants (client/site-config.js SITE.genesis). */
export const worldGenesis = (siteGenesis) => checkGenesis({ seed: siteGenesis.seed, t0: siteGenesis.t0, rules: siteGenesis.rules, name: 'world' });

/** The World's rooms. SITE.relayOpenRooms names the open one with "{genesis}" (OPEN_ROOM). */
export const OPEN_ROOM = 'erafaber:world:{genesis}:open';
export function worldRooms(gid) {
  return {
    main: `erafaber:world:${gid}`,                       // closed: blocks, commands, requests among registered lands
    open: OPEN_ROOM.split('{genesis}').join(gid),        // open: first contact (hello, roster, claim, requests)
    sync: (land) => `erafaber:world:${gid}:sync:${land}`, // closed: answers (snapshots, pages of blocks) to one node
  };
}

const ROOM_TYPES = {
  main: new Set(['block', 'cmd', 'need']),
  open: new Set(['hello', 'roster', 'claim', 'syncReq']),
  sync: new Set(['snap', 'blocks', 'nack']),
};

/**
 * A chain store in memory, with the interface of client/idb-storage.js openChainStore (without the
 * keeper key): {loaded: {head, blocks, checkpoints}, commit(op), flush(), close()}. head = {text,
 * chain}: the world at the end of a sealed block and its chain state (ChainNode.headData()).
 * commit({head?, blocks?, checkpoints?, pruneBelow?, blocksBelow?}): checkpoints below pruneBelow and
 * blocks at or below blocksBelow (default pruneBelow) are dropped (the World node keeps blocks older
 * than its chain's base: the history it serves).
 */
export function memoryChainStore() {
  const data = { head: null, blocks: new Map(), checkpoints: new Map() };
  const store = {
    get loaded() { return { head: data.head, blocks: [...data.blocks.values()], checkpoints: [...data.checkpoints.values()] }; },
    async commit({ head, blocks = [], checkpoints = [], pruneBelow = -1, blocksBelow = pruneBelow } = {}) {
      if (blocksBelow >= 0) for (const h of [...data.blocks.keys()]) if (h <= blocksBelow) data.blocks.delete(h);
      if (pruneBelow >= 0) for (const h of [...data.checkpoints.keys()]) if (h < pruneBelow) data.checkpoints.delete(h);
      for (const b of blocks) if (b.h > blocksBelow) data.blocks.set(b.h, b);
      for (const c of checkpoints) if (c.height >= pruneBelow) data.checkpoints.set(c.height, c);
      if (head) data.head = head;
    },
    async flush() {},
    close() {},
    /**
     * A saved chain the node does not continue (another block 1 than the pin, too far behind, started
     * over, given up whole): kept aside (the newest WORLD_NODE.ASIDE_MAX), the store emptied.
     */
    async setAside(why) {
      store.aside.push({ why, head: data.head, blocks: [...data.blocks.values()], checkpoints: [...data.checkpoints.values()] });
      while (store.aside.length > WORLD_NODE.ASIDE_MAX) store.aside.shift();
      data.head = null; data.blocks.clear(); data.checkpoints.clear();
    },
    aside: [],
  };
  return store;
}

/**
 * One node of the World. Options:
 *  genesis    the World's genesis (worldGenesis(SITE.genesis))
 *  land       {pub, sign(bytes) → Promise<hex>}: the player's land key (Ed25519); it also signs the
 *             blocks this node keeps (in the World the keeper is a land)
 *  transport  {pub, secret}: the relay transport key (client/relay-crypto.js), kept by the caller
 *  name       the land's name in a claim
 *  relays     {own: [urls], reserve: [urls]}
 *  net        {RelayLink, relayProvider, linkLimits?, timing?} from client/relay-link.js
 *  store      a chain store (memoryChainStore(); scripts/world-node.mjs dirChainStore(dir) in Node);
 *             optional store.setAside(why): keeps a saved chain the node will not continue apart
 *  pin        the hash of the World's block 1 pinned in the site (SITE.worldBlock1), or null (no pin:
 *             the World before it is founded, and test Worlds)
 *  bridge     'keeper' (default): while it keeps the World, a node on the own relays also listens
 *             and publishes on the reserve, so tabs that the own relay refused stay in the World;
 *             'never': it does not (then such tabs fork off and lose their minutes when they return)
 *  autoClaim  claim a land as soon as the World allows (default true)
 *  founding   NO PIN only: 'auto' (default: a node that finds nobody writes block 1) or 'never' (it waits
 *             as with a pin; found() writes block 1 when the player asks: the page of a dev or test site)
 *  now, timers, random   wall clock (ms), {setInterval, clearInterval, setTimeout, clearTimeout}, () → [0, 1)
 *  testOnly   speed-ups for tests ONLY (never read from the site): {termBlocks, landIntervalTicks,
 *             findWaitMs, beatMs, beaconMs, silenceMs, closeTicks, reserveFollowMs, wholeSwitchTicks, waitHelloMs,
 *             recentMs, heardBlockMs, historyBlocks, backWaitMs, holdMs, snapEveryMs, snapPerAskerMs, frozenMs, pausedMs}.
 *             Every node of a test uses the same.
 *  log(text)  optional
 */
export class WorldNode extends Emitter {
  constructor({ genesis, land, transport, name = '', relays, net, store = null, bridge = 'keeper', autoClaim = true, pin = null, founding = 'auto',
    now = () => globalThis.Date.now(), timers = globalThis, random = null, testOnly = null, log = null }) {
    super();
    if (!land || !isPublicKeyHex(land.pub) || typeof land.sign !== 'function') throw new Error('WorldNode: land must be {pub, sign}');
    if (!transport || !isHex64(transport.pub) || !isHex64(transport.secret)) throw new Error('WorldNode: transport must be {pub, secret}');
    if (!net || typeof net.RelayLink !== 'function' || typeof net.relayProvider !== 'function') throw new Error('WorldNode: net must give RelayLink and relayProvider');
    if (!relays || !Array.isArray(relays.own) || !Array.isArray(relays.reserve) || relays.own.length + relays.reserve.length === 0) throw new Error('WorldNode: relays {own, reserve}');
    if (!['keeper', 'never'].includes(bridge)) throw new Error('WorldNode: bridge is \'keeper\' or \'never\'');
    if (pin !== null && !isHex64(pin)) throw new Error('WorldNode: pin is the hash of block 1 (64 hex) or null');
    if (!['auto', 'never'].includes(founding)) throw new Error('WorldNode: founding is \'auto\' or \'never\'');
    this.pin = pin;
    this.founding = founding;
    this.genesis = worldGenesis(genesis);
    this.land = land;
    this.me = land.pub;
    this.transport = transport;
    this.name = typeof name === 'string' ? name.slice(0, 40) : '';
    this.relays = { own: [...relays.own], reserve: [...relays.reserve] };
    this.net = net;
    this.store = store;
    this.bridgeMode = bridge;
    this.autoClaim = autoClaim;
    this.now = now;
    this.timers = timers;
    this.random = random || (() => globalThis.Math.random());
    this.log = log;
    const t = testOnly || {};
    this.policy = worldPolicy({ testOnly: testOnly ? { termBlocks: t.termBlocks, landIntervalTicks: t.landIntervalTicks } : null });
    this.T = {
      ...WORLD_NODE,
      FIND_WAIT_MS: t.findWaitMs ?? WORLD_NODE.FIND_WAIT_MS,
      FIND_JITTER_MS: t.findWaitMs !== undefined ? Math.min(WORLD_NODE.FIND_JITTER_MS, t.findWaitMs / 4) : WORLD_NODE.FIND_JITTER_MS,
      BEAT_MS: t.beatMs ?? WORLD_NODE.BEAT_MS,
      BEACON_MS: t.beaconMs ?? WORLD_NODE.BEACON_MS,
      SILENCE_MS: t.silenceMs ?? WORLD_NODE.SILENCE_MS,
      CLOSE_TICKS: t.closeTicks ?? WORLD_NODE.CLOSE_TICKS,
      RESERVE_FOLLOW_MS: t.reserveFollowMs ?? WORLD_NODE.RESERVE_FOLLOW_MS,
      WHOLE_SWITCH_TICKS: t.wholeSwitchTicks ?? WORLD_NODE.WHOLE_SWITCH_TICKS,
      WAIT_HELLO_MS: t.waitHelloMs ?? WORLD_NODE.WAIT_HELLO_MS,
      RECENT_MS: t.recentMs ?? WORLD_NODE.RECENT_MS,
      HEARD_BLOCK_MS: t.heardBlockMs ?? WORLD_NODE.HEARD_BLOCK_MS,
      HISTORY_BLOCKS: t.historyBlocks ?? WORLD_NODE.HISTORY_BLOCKS,
      BACK_WAIT_MS: t.backWaitMs ?? WORLD_NODE.BACK_WAIT_MS,
      BACK_HOLD_MS: t.holdMs ?? WORLD_NODE.BACK_HOLD_MS,
      SNAP_EVERY_MS: t.snapEveryMs ?? WORLD_NODE.SNAP_EVERY_MS,
      SNAP_PER_ASKER_MS: t.snapPerAskerMs ?? WORLD_NODE.SNAP_PER_ASKER_MS,
      FROZEN_MS: t.frozenMs ?? WORLD_NODE.FROZEN_MS,
      PAUSED_MS: t.pausedMs ?? WORLD_NODE.PAUSED_MS,
    };
    if (!(Number.isInteger(this.T.HISTORY_BLOCKS) && this.T.HISTORY_BLOCKS >= 1)) throw new Error('WorldNode: testOnly.historyBlocks is a whole number >= 1');
    this.testOnly = testOnly ? { ...testOnly } : null;
    this.signer = { pub: land.pub, sign: (bytes) => land.sign(bytes) };
    this.chain = null;
    this.phase = 'stopped';           // stopped, looking, waiting (pin: nobody holds the World), syncing, live
    this.waiting = null;              // {why, since, hellos, nextAt} while waiting
    this.setAside = null;             // {at, block1, height, hash?, why, kind}: the last chain this node kept aside
    this.back = null;                 // returning to the World: evidence, the lands asked and their answers (_backPulse)
    this.returner = false;            // ran no block of the World since it started (R3: no takeover while the World is heard)
    this.blockSinceStart = false;     // ran or heard a block of the World since it started (info(): the page's "getting back in step")
    this.tooFar = null;               // the last "too far behind" finding: {at, height, hash, heard, startedOver, recent, playerMayStartOver, why}
    this.links = { primary: null, reserve: null };
    this.peers = new Map();           // provisional: land -> {tp, until}
    this.out = new Map();             // own commands not yet in a block: seq -> {c, s, room, nextAt, sends}
    this.calls = new Map();           // call(): own commands whose caller waits for the block that holds them: seq -> {seq, chain, s, timer, done}
    this.applied = new Map();         // ... what applying them gave on this node (chain onApplied), until a block holds them: seq -> {s, ok, result, error}
    this.aiBudget = null;             // the AI's share of the land's budget (AI_SHARE), a token bucket of calls and characters
    this.served = new Map();          // asker land -> {roster, snap, blocks} (last answer times)
    this.rosterSeen = new Map();      // asker land -> when someone answered it
    this.asks = new Map();            // outstanding requests: peer land (or '*': whoever keeps) -> {peer, at, why, kind, branch?}
    this.rosterAskAt = new Map();     // sender land -> when its roster last made this node ask it
    this.hist = [];                   // the history this node keeps and serves: [{h, hash, prev, json}], contiguous, up to its head
    this.histChars = 0;
    this.serveBucket = { tokens: WORLD_NODE.PAGE_CHARS, at: null };
    this.buffer = new Map();          // h -> block, while syncing
    this.lastBranch = null;
    this.deepFork = null;
    this.spectator = null;            // {code, why, nextAt?, inMs?} when this node has no land
    this.claimState = null;           // {seq, at}
    this.refused = {};
    this.counts = { blocksIn: 0, blocksOut: 0, cmdsIn: 0, cmdsOut: 0, rostersOut: 0, snapsOut: 0, pagesOut: 0, nacksOut: 0, takeovers: 0, handovers: 0, founded: 0, synced: 0, reorgs: 0, lostCommands: 0, resentCommands: 0, hellosOut: 0, startedOver: 0, calls: 0, answered: 0, callsRefused: 0, callTimeouts: 0, aiRateLimited: 0 };
    this.keeperLog = [];              // [{h, keeper}] of the keeper changes seen (for the page and tests)
    this._q = Promise.resolve();      // chain operations, one after the other
    this._busy = false;
  }

  // ---------- public ----------

  get role() {
    if (this.phase !== 'live' || !this.chain) return ['stopped', 'looking', 'waiting'].includes(this.phase) ? this.phase : 'syncing';
    if (this.chain.isKeeper) return 'keeper';
    return this._registered(this.me) ? 'follower' : 'spectator';
  }

  async start() {
    if (this.phase !== 'stopped') throw new Error('already started');
    this.gid = await genesisId(this.genesis);
    this.rooms = worldRooms(this.gid);
    this.rooms.mine = this.rooms.sync(this.me);
    this.startedAt = this.now();
    this.lastBlockAt = this.startedAt;
    this.blockSinceStart = false;
    this.phase = 'looking';
    const saved = this.store?.loaded;
    if (saved && saved.head) {
      // with a pin, a saved chain is continued only when it descends from the pinned block 1 (checked
      // on what the save says before anything is re-run); else it is kept aside and the node starts fresh
      const b1 = this.pin ? savedBlock1(saved) : null;
      if (this.pin && b1 !== this.pin) await this._setAside(saved, b1);
      else {
        try { await this._restore(saved); } catch (err) {
          // never dropped in silence: kept aside (nothing prunes it), reported to the page
          this._log(`the saved World could not be loaded: ${err.message}`);
          this.chain = null;
          let b1 = null;
          try { b1 = savedBlock1(saved); } catch { /* unknown */ }
          await this._setAside(saved, b1, { kind: 'unreadable', why: `the saved chain could not be loaded (${String(err.message || err).slice(0, 160)})` });
        }
      }
    }
    this.links.primary = await this._openLink('primary', this.relays);
    if (this.chain) {
      this.phase = 'live';
      // a returner: until it runs a block of the World it does not take over its old chain while the
      // World is heard running without it (_watch), and asks the lands it hears for blocks (_backPulse)
      this.returner = true;
      this._backStart('start');
      this._announceStatus();
      this._ask(null, 'start');    // whoever keeps the World sends what this node missed
    } else {
      this.look = this._newLook(this.random() * this.T.FIND_JITTER_MS);
      this._announceStatus();
    }
    this.pulse = this.timers.setInterval(() => this._pulse(), this.T.PULSE_MS);
    this.pulse?.unref?.();
  }

  /**
   * Leaves the World: a keeper first cuts, seals and publishes what it ran (the next node continues
   * from it); then everything is saved and the links are closed.
   */
  async stop({ save = true, abrupt = false } = {}) {
    if (this.phase === 'stopped') return;
    this.timers.clearInterval(this.pulse);
    this.stopping = true;
    await this._q.catch(() => {});
    const c = this.chain;
    if (c && c.isKeeper && !abrupt) {
      try {
        await this._sealOpen(c);
        await this._flushSends();
      } catch (err) { this._log(`stop: ${err.message}`); }
    }
    // a node that has just handed over: the block it cut last is sealed before the final save (_save
    // writes a world only when it stands at the chain's head)
    if (c && !abrupt) await c.sealed().catch(() => {});
    if (save && !abrupt) await this._save(true).catch((err) => this._log(`save failed: ${err.message}`));
    for (const k of ['primary', 'reserve']) { try { this.links[k]?.close(); } catch { /* closed */ } this.links[k] = null; }
    this._failCalls('The World stopped in this game tab while this call was in flight: whether it was applied is not known. Check (get_land) once the tab is back, then send it again if needed.', 'stopped');
    this.phase = 'stopped';
    this._announceStatus();
  }

  /** A command of this node's land (sim/commands.js kinds: cmd, tool, touch, join, beat). → Promise of its result or {sent: true}. */
  submit(k, a = {}) {
    if (!this.chain || this.phase !== 'live') return Promise.reject(new Error('The World is not running here yet.'));
    if (this._catchingUp()) return Promise.reject(new Error('This tab is catching up with the World: send it again in a moment.'));
    if (k === 'claim') return Promise.reject(new Error('Claims are made by the node (autoClaim) or claim().'));
    return this.chain.submit(this.me, k, a);
  }

  /**
   * A command of this node's land whose caller waits for its answer (delivery ai-in-world: the page's AI
   * through the helper, and the page's orders): resolves with the result, or rejects with the error,
   * recorded for it in the first block of this node's chain that holds it, as this node computed it by
   * running that block (keeper or follower alike: ChainNode.onApplied; nothing is added to the chain). A
   * command lost on the way (a keeper change, a move to another branch, a frozen keeper's dropped block)
   * is resent by the node and still answered once; a block that holds another command under its number,
   * or a later command of the land first, answers that it was not applied. Bounded: after `timeoutMs`
   * (ANSWER_MS) it rejects saying the command may still be applied (quiet: resolves undefined instead).
   * Refused at once (an Error with `code` and `retryMs`) when callProblem says so. kinds: cmd, tool, touch, beat.
   */
  call(k, a = {}, { timeoutMs = this.T.ANSWER_MS, quiet = false } = {}) {
    const refused = this.callProblem(k, a);
    if (refused) { this.counts.callsRefused++; return Promise.reject(callError(refused)); }
    const c = this.chain;
    const p = c.submit(this.me, k, a);
    const seq = c.issued.get(this.me);
    this.counts.calls++;
    return new Promise((resolve, reject) => {
      const w = { seq, k, chain: c, s: null, done: false, quiet, resolve, reject, timer: null };
      this.calls.set(seq, w);
      w.timer = this.timers.setTimeout(() => {
        if (w.done) return;
        this.counts.callTimeouts++;
        this._settle(w, quiet ? { value: undefined } : callError({ code: 'timeout', retryMs: null,
          message: `No block of the World held this call within ${Math.round(timeoutMs / 1000)} s (the World may be busy, changing keeper or paused). It may still be applied within the next minute: check (get_land) before sending it again.` }));
      }, timeoutMs);
      w.timer?.unref?.();
      // refused before anything was recorded (never signed, the keeper's block full this second, the world
      // moved to another branch while signing): answered now; recorded with an error: answered with its block
      p.catch((err) => { if (!w.done && !this.applied.has(seq)) this._settle(w, err instanceof Error ? err : new Error(String(err))); });
    });
  }

  /**
   * Why call(k, a) would be refused now: null, or {code, message, retryMs} (callRefusal: no World here,
   * catching up, no land; 'tooBig'; 'rate': the AI's share of the land's budget (k 'tool') is used, retryMs
   * the time to wait; 'busy': too many calls waiting). Takes the AI's share when it allows the call.
   */
  callProblem(k, a = {}) {
    const i = this.chain && this.phase === 'live'
      ? { phase: 'live', behind: { held: this._catchingUp() }, land: this._registered(this.me) ? {} : null, spectator: this.spectator }
      : { phase: this.phase };
    const r = callRefusal(i);
    if (r) return r;
    if (k === 'touch') return null;
    if (this.calls.size >= this.T.MAX_CALLS) return { code: 'busy', retryMs: 2000, message: `This game tab has too many calls waiting for the World (${this.T.MAX_CALLS}): nothing was sent. Wait ${retryWait(2000).text} (for some answers), then send it again.` };
    let chars = 0;
    try { chars = JSON.stringify(normalize(a ?? {})).length; } catch { return { code: 'invalid', retryMs: null, message: 'Invalid call.' }; }
    // the command's other fields: version, genesis, land key, sequence number, tick, kind (about 220 characters)
    if (chars + 512 > MAX_COMMAND_CHARS) return { code: 'tooBig', retryMs: null, message: `This call is too large for one command of the World (${chars} characters of arguments; at most ${MAX_COMMAND_CHARS - 512}): split it into smaller calls.` };
    if (k === 'tool') {
      const wait = this._aiTake(chars);
      if (wait > 0) {
        this.counts.aiRateLimited++;
        const S = this.T.AI_SHARE;
        // rounded up to a tenth of a second, at least 0.1 s: the wait printed is one the AI can obey and is retryMs
        const w = retryWait(wait);
        return { code: 'rate', retryMs: w.ms, message: `Rate limit: in the World your AI may send at most ${S.callsPerSecond} calls that change things a second (${S.callsBurst} at once) and ${Math.round(S.charsPerSecond / 1024)} KiB of arguments a second, so the player's own orders always get through. Nothing was sent: wait ${w.text}, then send it again (fewer, larger calls are better; read-only tools do not count).` };
      }
    }
    return null;
  }

  /** The AI's share (AI_SHARE): → 0 and the share taken, or the ms to wait. */
  _aiTake(chars) {
    const S = this.T.AI_SHARE, t = this.now();
    const b = this.aiBudget || (this.aiBudget = { calls: S.callsBurst, chars: S.charsBurst, at: t });
    const dt = Math.max(0, t - b.at) / 1000;
    b.at = t;
    b.calls = Math.min(S.callsBurst, b.calls + dt * S.callsPerSecond);
    b.chars = Math.min(S.charsBurst, b.chars + dt * S.charsPerSecond);
    const need = Math.min(chars, S.charsBurst);
    if (b.calls >= 1 && b.chars >= need) { b.calls -= 1; b.chars -= need; return 0; }
    const wait = Math.max(b.calls >= 1 ? 0 : (1 - b.calls) / S.callsPerSecond, b.chars >= need ? 0 : (need - b.chars) / S.charsPerSecond);
    return Math.max(1, Math.ceil(wait * 1000));
  }

  /** A call is answered: outcome {value} resolves; an Error rejects. Once. */
  _settle(w, outcome) {
    if (w.done) return;
    w.done = true;
    if (w.timer) this.timers.clearTimeout(w.timer);
    if (this.calls.get(w.seq) === w) this.calls.delete(w.seq);
    if (outcome instanceof Error) w.reject(outcome);
    else { this.counts.answered++; w.resolve(outcome.value); }
  }

  /** Every call waiting is answered with this error (the chain it waits on is gone, or the node stops). */
  _failCalls(message, code) {
    for (const w of [...this.calls.values()]) this._settle(w, callError({ code, retryMs: null, message }));
    this.applied.clear();
  }

  /** chain onApplied: what one of our own commands gave on this node, kept until a block holds it. */
  _applied(e, r) {
    const w = this.calls.get(e.c.seq);
    if (!w || w.done || w.s !== e.s) return;   // another command under its number (or one whose signature it does not know yet): not its result
    let result = r.result;
    if (r.ok && result !== undefined) { try { result = JSON.parse(JSON.stringify(result)); } catch { /* sent as it is */ } }   // as it was when applied
    this.applied.set(e.c.seq, { s: e.s, ok: r.ok, result: r.ok ? result : undefined, error: r.ok ? null : r.error });
  }

  /** A block of this node's chain (sealed by it, re-run, or adopted with a branch): the calls it holds are answered. */
  _answerBlock(block) {
    if (!this.calls.size && !this.applied.size) return;
    let top = 0;
    for (const e of block.cmds) {
      if (!e.c || e.c.land !== this.me) continue;
      const seq = e.c.seq;
      if (seq > top) top = seq;
      const r = this.applied.get(seq);
      this.applied.delete(seq);
      const w = this.calls.get(seq);
      if (!w || w.done) continue;
      if (!w.s || w.s !== e.s || !r || r.s !== e.s) {
        // another command under its number (signed before this node knew it had moved on, or by a second tab
        // of the same land key), or one held before this call's own command was even signed: never applied
        this._settle(w, callError({ code: 'lost', retryMs: 0, message: 'This call was lost on the way (the World moved to another branch) and was not applied. Send it again if it is still needed.' }));
        continue;
      }
      this._settle(w, r.ok ? { value: r.result } : (r.error instanceof Error ? r.error : new Error(String(r.error?.message || r.error || 'The call failed.'))));
    }
    if (!top) return;
    // a later command of ours is in a block: an earlier one not answered by now can never be applied
    for (const w of [...this.calls.values()]) {
      if (w.seq < top) this._settle(w, callError({ code: 'skipped', retryMs: 0, message: 'This call was not applied: it was lost on the way (a keeper change or a move to another branch) and a later command of your land went first. Send it again if it is still needed.' }));
    }
    for (const seq of [...this.applied.keys()]) if (seq <= top) this.applied.delete(seq);
  }

  /** Our own commands of `blocks`, of the blocks cut and not sealed yet, of the open block and on their way: [{c, s}]. */
  _ownSince(c, blocks) {
    const list = [];
    const add = (e) => { if (e && e.c && e.c.land === this.me) list.push({ c: e.c, s: e.s }); };
    for (const b of blocks) for (const e of b.cmds) add(e);
    for (const d of c._unsealed || []) if (d.epoch === c._epoch) for (const e of d.cmds) add(e);
    for (const e of c.open?.entries || []) add(e);
    for (const o of this.out.values()) add(o);
    return list;
  }

  /**
   * Own commands that no block of the chain kept (a move to another branch, a frozen keeper's dropped open
   * block): sent again to the keeper of the moment, in order, unless the chain already holds their number
   * or they are claims (the node claims again by itself). Our next command is numbered after them.
   */
  _resendOwn(entries) {
    const c = this.chain;
    if (!c) return 0;
    const mine = c.seqs.get(this.me) || 0;
    let n = 0, top = mine;
    for (const x of [...entries].sort((p, q) => p.c.seq - q.c.seq)) {
      if (x.c.land !== this.me || x.c.seq <= mine || x.c.k === 'claim') continue;
      // no later command reuses its number, even when it is not sent again (expired): a call may wait for it
      if (x.c.seq > top) top = x.c.seq;
      if (this.out.has(x.c.seq)) continue;
      if (c.world.tickCount - x.c.tk >= EXPIRY_TICKS) continue;
      this.out.set(x.c.seq, { c: x.c, s: x.s, room: x.c.k === 'join' && !this._tpOk() ? 'open' : 'main', sends: 0, nextAt: 0 });
      n++;
    }
    for (const seq of this.out.keys()) if (seq > top) top = seq;
    if (top > (c.issued.get(this.me) || 0)) c.issued.set(this.me, top);
    this.counts.resentCommands += n;
    return n;
  }

  /** Claims a land now if the World allows it (autoClaim does it by itself). */
  claim() { return this._claimNow(); }

  /**
   * The page's "start over" (docs/plan/stage2.md "Returning to the World"): this node's chain is saved
   * and set aside (the store's setAside; nothing happens when that fails), the land key is kept, and the
   * node syncs as a new node does (the same path and checks). The land comes back with the key: the
   * World's chain knows it. → Promise of {ok, why}.
   */
  startOver() {
    if (this.phase !== 'live' || !this.chain) return Promise.resolve({ ok: false, why: 'This node holds no chain.' });
    return this._enqueue(() => this._startOver('startOver', 'asked by the player'));
  }

  /**
   * NO PIN, `founding: 'never'` (the page of a dev or test site whose configuration allows founding): the
   * player asks to found the World. Only a node that waits, having found nobody, writes block 1 (its own
   * claim in it, itself the keeper), as a node with `founding: 'auto'` does by itself. → Promise of {ok, why, block1?}.
   */
  found() {
    if (this.pin) return Promise.resolve({ ok: false, why: 'Block 1 is pinned in the site: nobody founds the World.' });
    if (this.chain || this.phase !== 'waiting') return Promise.resolve({ ok: false, why: 'Only a tab that found nobody holding a World, and waits, can found one.' });
    if (this.now() - (this.worldHeardAt ?? -Infinity) < this.T.PROVISIONAL_MS) return Promise.resolve({ ok: false, why: 'A World was heard a moment ago: this tab joins it instead.' });
    return this._enqueue(async () => {
      if (this.chain || this.phase !== 'waiting') return { ok: false, why: 'This tab is no longer waiting.' };
      this.phase = 'looking';
      this.waiting = null;
      await this._found(true);
      if (!this.chain) { if (this.phase === 'looking') this._wait(this.now()); return { ok: false, why: 'The World could not be founded.' }; }
      return { ok: true, why: 'founded by the player', block1: this._block1() };
    }).then((r) => r || { ok: false, why: 'The node stopped.' });
  }

  /**
   * Writes what is not saved yet to the store now (the page is hidden or closing). A keeper first cuts,
   * seals and publishes its open block (the ticks and orders it ran since its last block are then in
   * the saved chain: a reload loses none of them); it keeps the World afterwards. Runs in the node's
   * queue, so the saved world is always at the head of its chain. → Promise of true / false (never rejects).
   */
  save() {
    if (this.phase === 'stopped' || this.stopping) return Promise.resolve(false);
    return this._enqueue(async () => {
      const c = this.chain;
      if (c && c.isKeeper) await this._sealOpen(c);
      else if (c) await c.sealed().catch(() => {});
      await this._save(true);
      return true;
    }).then((ok) => ok === true, (err) => { this._log(`save failed: ${err && err.message}`); return false; });
  }

  /**
   * A keeper's open block, cut, sealed and published now (stop, save). An order recorded at the current
   * tick needs the next tick in its block: that tick runs first (when this node may still sign that
   * block; when the step cut a block that ends its term, it hands over instead).
   */
  async _sealOpen(c) {
    await c.sealed();
    if (!c.isKeeper || this.chain !== c) return;
    const before = c.cutHeight;
    if (c.open.entries.length && c.open.entries[c.open.entries.length - 1].at >= c.world.tickCount && this._mayKeep(c.cutHeight + 1)) c.step();
    if (c.cutHeight !== before && !this._mayKeep(c.cutHeight + 1)) { this._handOver(); await c.sealed(); return; }
    await c.sealed();
    if (c.isKeeper && c.world.tickCount > c.open.from) { c.cut({ snapshot: true }); await c.sealed(); }
  }

  /** The outstanding request for blocks or a snapshot, if any (for tests and the page's details). */
  get fetch() { for (const a of this.asks.values()) return a; return null; }

  /** Moves the node to other relays (a relay that went away; tests make a split this way). */
  async setRelays(relays) {
    this.relays = { own: [...relays.own], reserve: [...relays.reserve] };
    for (const k of ['primary', 'reserve']) { try { this.links[k]?.close(); } catch { /* closed */ } this.links[k] = null; }
    this.links.primary = await this._openLink('primary', this.relays);
    this.lastBlockAt = this.now();
    this._ask(null, 'moved');
  }

  /** Everything the page shows (contract: docs/plan/stage2.md "The World's node"). Plain data. */
  info() {
    const c = this.chain;
    const R = this.policy.rules;
    const primary = this.links.primary?.stats();
    const out = {
      phase: this.phase, role: this.role, genesis: this.gid ?? null,
      via: {
        primary: primary ? (primary.usingReserve ? 'reserve' : 'own') : null,
        serving: this._servingUrls(this.links.primary).length > 0,
        reserveLink: !!this.links.reserve,
        reserveWhy: this.links.reserve ? this.reserveWhy || null : null,
      },
      height: c ? c.head.height : null, hash: c ? c.head.hash : null, tick: c ? c.world.tickCount : null,
      land: null, lands: { taken: 0, max: R.MAX_LANDS }, nextLand: null, full: false,
      spectator: this.spectator, keeper: null, lastBranch: this.lastBranch, deepFork: this.deepFork,
      alarms: c ? c.alarms.length : 0, testPhase: TEST_PHASE_FACTS,
      pin: this.pin, block1: this._block1(),
      waiting: this.phase === 'waiting' && this.waiting ? { why: this.waiting.why, since: this.waiting.since, hellos: this.waiting.hellos } : null,
      founding: this.pin ? 'pinned' : this.founding,
      // a newcomer's progress (the page's "syncing"): lands that answered, tried, one being asked now, blocks heard meanwhile
      sync: this.phase === 'syncing' && this.sync ? { since: this.sync.firstAt, lands: this.sync.candidates.size, tried: this.sync.tried.size, asking: !!this.sync.current, buffered: this.buffer.size } : null,
      setAside: this.setAside,
      behind: this._behindInfo(),
      tooFarBehind: this.tooFar,
      history: c && this.hist.length ? { from: this.hist[0].h, to: this.hist[this.hist.length - 1].h, chars: this.histChars } : null,
      // the World runs only while a tab with a land keeps it: a node in it that keeps nothing and heard no
      // block for PAUSED_MS says so (the page: "paused"; the World's clock and the next land wait meanwhile)
      quietMs: c && this.phase === 'live' ? Math.max(0, this.now() - this.lastBlockAt) : null,
      // whether this node ran or heard a block of the World since it started (or came back from a freeze):
      // until then a returning tab says it is getting back in step, not who runs the World (live-cleanup)
      blockSinceStart: !!this.blockSinceStart,
      paused: false,
    };
    out.paused = !!c && this.phase === 'live' && !c.isKeeper && out.quietMs >= this.T.PAUSED_MS;
    if (c) {
      const p = c.world.getPlayerByPub(this.me);
      if (p) out.land = { id: p.id, plotId: p.plotId, name: p.name };
      for (const pl of c.world.players.values()) if (pl.pub) out.lands.taken++;
      out.full = out.lands.taken >= R.MAX_LANDS;
      const st = this.policy.state(c.seqs);
      if (st.lastClaim !== null) {
        const tick = st.lastClaim + R.LAND_INTERVAL_TICKS;
        out.nextLand = { tick, inMs: Math.max(0, (tick - c.world.tickCount) * (1000 / HZ)) };
      }
      out.keeper = { pub: st.keeper, termStart: st.term, termEnd: st.term + R.TERM_BLOCKS - 1, next: st.keeper ? this.policy.successor(st) : null };
    }
    return out;
  }

  /** Counters for tests and the page's details. */
  stats() {
    const link = (l) => (l ? (({ counts, dropped, usingReserve, relays }) => ({ counts, dropped, usingReserve, relays: relays.map((r) => ({ url: r.url, role: r.role, state: r.state, subscribed: r.subscribed })) }))(l.stats()) : null);
    return { counts: { ...this.counts }, refused: { ...this.refused }, out: this.out.size, calls: this.calls.size, links: { primary: link(this.links.primary), reserve: link(this.links.reserve) }, keepers: this.keeperLog.slice() };
  }

  // ---------- links ----------

  async _openLink(which, relays) {
    const provider = this.net.relayProvider({ own: relays.own, reserve: relays.reserve, timing: this.net.timing });
    const link = new this.net.RelayLink({
      provider, genesis: this.gid, land: this.land, transport: this.transport, accept: this._acceptList(), limits: this.net.linkLimits || {},
      now: this.now, onMessage: (m) => this._onLinkMessage(which, m),
      // one sequence counter per room for all of this node's links (primary, bridge, probe, a link after
      // setRelays): a receiver that hears two of them must not drop one as replays of the other
      seqs: (this.linkSeqs = this.linkSeqs || new Map()),
    });
    link.which = which;
    await link.join(this.rooms.main);
    await link.join(this.rooms.open, { open: true });
    await link.join(this.rooms.mine);
    return link;
  }

  /** The reserve link: listens and publishes on the reserve relays only (bridge, probe, a World found there). */
  async _openReserve(why) {
    this.reserveWhy = why;
    if (this.links.reserve || this._openingReserve || !this.relays.reserve.length || !this.relays.own.length) return;
    this._openingReserve = true;
    try {
      const l = await this._openLink('reserve', { own: [], reserve: this.relays.reserve });
      if (this.phase === 'stopped' || this.stopping) { l.close(); return; }
      this.links.reserve = l;
      this.reserveOpenedAt = this.now();
    } finally { this._openingReserve = false; }
  }
  _closeReserve() {
    if (!this.links.reserve) return;
    try { this.links.reserve.close(); } catch { /* closed */ }
    this.links.reserve = null;
    this.reserveWhy = null;
  }

  _acceptList() {
    const m = new Map();
    if (this.chain) for (const l of this.policy.lands(this.chain.seqs)) m.set(l.tp, l.land);
    const t = this.now();
    for (const [land, p] of this.peers) if (p.until > t && !m.has(p.tp)) m.set(p.tp, land);
    return [...m].map(([transport, land]) => ({ land, transport })).sort((a, b) => (a.transport < b.transport ? -1 : 1));
  }
  _refreshAccept() {
    const list = this._acceptList();
    const key = list.map((e) => e.transport + e.land).join();
    if (key === this._acceptKey) return;
    this._acceptKey = key;
    for (const l of Object.values(this.links)) l?.setAccepted(list);
  }
  _provisional(land, tp) {
    if (!isHex64(land) || !isHex64(tp) || land === this.me) return;
    if (this.peers.size > 64 && !this.peers.has(land)) return;
    this.peers.set(land, { tp, until: this.now() + this.T.PROVISIONAL_MS });
    this._refreshAccept();
  }

  /** Publishes on every open link (the bridge included). */
  _send(room, obj) {
    const text = JSON.stringify(obj);
    for (const l of Object.values(this.links)) if (l) l.send(room, text).catch((err) => this._log(`send: ${err.message}`));
  }
  /** Publishes in another node's sync room (joined for the answer, left a minute later). obj: a message, or its JSON text. */
  async _sendTo(land, obj) {
    const name = this.rooms.sync(land);
    const text = typeof obj === 'string' ? obj : JSON.stringify(obj);
    for (const l of Object.values(this.links)) {
      if (!l) continue;
      try {
        await l.join(name);
        l.send(name, text).catch(() => {});
        const prev = this._leaves?.get(name);
        if (prev) this.timers.clearTimeout(prev);
        this._leaves = this._leaves || new Map();
        const t = this.timers.setTimeout(() => { this._leaves.delete(name); for (const x of Object.values(this.links)) x?.leave(name); }, 60000);
        t?.unref?.();
        this._leaves.set(name, t);
      } catch { /* link closed */ }
    }
  }
  async _flushSends() {
    for (const l of Object.values(this.links)) if (l) await l.sendChain.catch(() => {});
    // the provider spreads each event over up to 150 ms per relay
    await new Promise((r) => { const t = this.timers.setTimeout(r, 400); t?.unref?.(); });
  }

  _refuse(reason) { this.refused[reason] = (this.refused[reason] || 0) + 1; }
  _log(text) { try { this.log?.(text); } catch { /* ignore */ } }

  // ---------- incoming ----------

  /** Every receive path: room, size, shape, type, before anything costs (the link checked keys, genesis, signature, replay). */
  _onLinkMessage(which, m) {
    if (this.phase === 'stopped' || this.stopping) return;
    const kind = m.room === this.rooms.main ? 'main' : m.room === this.rooms.open ? 'open' : m.room === this.rooms.mine ? 'sync' : null;
    if (!kind) return;   // another node's sync room, joined to answer it
    if (typeof m.data !== 'string' || m.data.length > 4 * MiB) return this._refuse('tooBig');
    let msg;
    try { msg = JSON.parse(m.data); } catch { return this._refuse('malformed'); }
    if (!isObj(msg) || typeof msg.t !== 'string') return this._refuse('malformed');
    if (!ROOM_TYPES[kind].has(msg.t)) return this._refuse('wrongRoom');
    if (m.data.length > this.T.MAX_CHARS[msg.t]) return this._refuse('tooBig');
    if (msg.t === 'block') this._blockTraffic(which);
    const from = { land: m.land, tp: m.transport, stranger: !!m.stranger, which };
    switch (msg.t) {
      case 'hello': return this._onHello(msg, from);
      case 'roster': return this._onRoster(msg, from);
      case 'claim': return this._onClaim(msg, from);
      case 'syncReq': case 'need': return this._onRequest(msg, from);
      case 'cmd': return this._onCmd(msg, from);
      case 'block': return this._enqueue(() => this._onBlock(msg.b, from));
      case 'blocks': return this._enqueue(() => this._onBlocks(msg, from));
      case 'snap': return this._enqueue(() => this._onSnap(msg, from));
      case 'nack': return this._enqueue(() => this._onNack(msg, from));
    }
  }

  /** Chain operations, one after the other. → a Promise of fn's result that never rejects (errors are logged; → undefined). */
  _enqueue(fn) {
    const p = this._q.then(async () => {
      if (this.stopping) return undefined;
      this._busy = true;
      try { return await fn(); } finally { this._busy = false; }
    });
    const safe = p.catch((err) => { this._log(`world node: ${err && err.stack || err}`); return undefined; });
    this._q = safe;
    return safe;
  }

  _onHello(msg, from) {
    if (!this.chain || this.phase !== 'live' || !this._registered(this.me)) return;
    // a returning node that heard the World run beyond it does not present its old head as the World's
    if (this._catchingUp()) return;
    if (msg.head !== null && msg.head !== undefined && !(isObj(msg.head) && isInt(msg.head.h) && isHex64(msg.head.hash))) return this._refuse('malformed');
    const t = this.now();
    const log = this._servedFor(from.land);
    if (t - log.roster < this.T.ROSTER_PER_ASKER_MS) return this._refuse('rateLimited');
    log.roster = t;
    // the keeper answers at once; any other land answers after a random wait unless someone did
    const delay = this.chain.isKeeper ? 0 : 200 + this.random() * 1300;
    const asked = t;
    const answer = () => {
      if (this.stopping || !this.chain) return;
      const seen = this.rosterSeen.get(from.land);
      if (!this.chain.isKeeper && seen && seen.at >= asked && seen.n >= this.T.ROSTER_ANSWERS - 1) return;
      this._sendRoster(from.land);
    };
    if (delay === 0) answer(); else { const tm = this.timers.setTimeout(answer, delay); tm?.unref?.(); }
  }

  _rosterMsg(to) {
    const c = this.chain;
    const st = this.policy.state(c.seqs);
    return { t: 'roster', to, head: { h: c.head.height, hash: c.head.hash, tick: c.head.tick }, b1: this._block1(), keeper: st.keeper, lands: this.policy.lands(c.seqs).map((l) => ({ land: l.land, tp: l.tp })) };
  }
  _sendRoster(to) {
    this.counts.rostersOut++;
    this._send(this.rooms.open, this._rosterMsg(to));
  }

  _onRoster(msg, from) {
    const h = msg.head;
    if (!isObj(h) || !isInt(h.h) || h.h < 0 || !isHex64(h.hash) || !isInt(h.tick) || !Array.isArray(msg.lands) || msg.lands.length > 64) return this._refuse('malformed');
    if (!msg.lands.every((l) => isObj(l) && isHex64(l.land) && isHex64(l.tp))) return this._refuse('malformed');
    // pin: a roster of a World with another (or no stated) block 1 is dropped before it counts as an
    // answer, before anyone it names is listened to and before anything is asked of its sender
    if (this.pin && msg.b1 !== this.pin) return this._refuse('otherBlock1');
    if (isHex64(msg.to)) {
      const t = this.now();
      const seen = this.rosterSeen.get(msg.to);
      this.rosterSeen.set(msg.to, seen && t - seen.at < this.T.ROSTER_PER_ASKER_MS ? { at: t, n: seen.n + 1 } : { at: t, n: 1 });
      if (this.rosterSeen.size > 4096) this.rosterSeen.delete(this.rosterSeen.keys().next().value);
    }
    if (msg.to !== null && msg.to !== undefined && msg.to !== this.me) return;   // an answer to someone else
    if (!this.chain) {
      if (this.phase !== 'looking' && this.phase !== 'syncing' && this.phase !== 'waiting') return;
      // NO PIN: rosters hold a node back from founding for at most HEARD_BLOCK_MS in all (a stranger
      // that sends rosters and never a snapshot that holds together cannot stop the founding for ever);
      // after that a looking node does not go back to syncing for a roster (it founds; a real World
      // met later settles by the young-chain rule)
      if (!this._neverFounds() && this.heardSince !== undefined && this.now() - this.heardSince >= this.T.HEARD_BLOCK_MS) {
        if (this.phase === 'looking') return;
      }
      this.worldHeardAt = this.now();
      if (this.heardSince === undefined) this.heardSince = this.worldHeardAt;
      // someone is there: listen to the lands it names (checked against the chain once it is here)
      for (const l of msg.lands) this._provisional(l.land, l.tp);
      this._provisional(from.land, from.tp);
      if (this.phase === 'looking' || this.phase === 'waiting') {
        // heard before this node said hello (a keeper's beacon): one hello now, so that other lands answer
        // too (a newcomer asks a land other than the keeper first, and the next one if the first fails)
        if (this.look && this.look.sends === 0) this._send(this.rooms.open, { t: 'hello', head: null });
        this.phase = 'syncing';
        this.sync = { candidates: new Map(), tried: new Set(), current: null, at: 0, firstAt: this.now() };
        this._announceStatus();
      }
      this._candidate(from.land, msg);
      return;
    }
    const c = this.chain;
    const B = this.back;
    if (B) this._backRoster(msg, from);
    // a roster of a World at a head this node does not hold: behind, or another branch (one or two
    // blocks ahead of a follower is only the latency: those blocks are on their way)
    if (this._hashAt(h.h) === h.hash) return;
    if (h.h > c.head.height) {
      // evidence that the World runs beyond this node (R3): a roster of OUR World (with a pin its b1 is
      // the pin, checked above; with none, the same block 1 as ours, or one of them unknown). Anyone can
      // send one: it holds a returner only within BACK_HOLD_MS of this return (_held)
      const ours = this._block1();
      if (B && (this.pin || !msg.b1 || !ours || msg.b1 === ours)) this._evidence(h.h);
    }
    if (B) return;   // a returning node asks the lands it heard from its own pulse (_backPulse)
    if (h.h > c.head.height && h.h <= c.head.height + 2 && this.peers.has(from.land) === false && this._registered(from.land)) return;
    this._provisional(from.land, from.tp);
    this._askRoster(from.land);
  }

  /**
   * A roster made this node ask its sender (behind, or another branch). It does not take the request
   * slot of blocks that did not connect (those are asked first: a gap or a fork is the keeper's word, a
   * roster anyone's): one roster request at a time, and a sender that did not answer is asked again
   * no sooner than ROSTER_ASK_MS later (_reqFor clears the limit on an answer).
   */
  _askRoster(land) {
    const t = this.now();
    if (this.asks.has(land) || [...this.asks.values()].some((a) => a.kind === 'roster')) return;
    if (t - (this.rosterAskAt.get(land) ?? -Infinity) < this.T.ROSTER_ASK_MS) return this._refuse('rosterAskLimited');
    this.rosterAskAt.set(land, t);
    if (this.rosterAskAt.size > 256) this.rosterAskAt.delete(this.rosterAskAt.keys().next().value);
    this._request(land, 'roster', 'roster');
  }

  /**
   * A land that answered a newcomer: kept as a candidate to ask for a snapshot, at most MAX_CANDIDATES
   * (a stranger with many keys cannot make the list long). Each counts the other senders whose rosters
   * name it (a land of the World is named by the keeper's roster and by the others'): when the list is
   * full, a better-named land replaces the least-named one not asked yet.
   */
  _candidate(land, msg) {
    const S = this.sync;
    S.named = S.named || new Map();
    S.heads = S.heads || new Map();
    if (S.heads.size < 512 || S.heads.has(land)) S.heads.set(land, msg.head);
    for (const l of msg.lands) {
      if (l.land === land) continue;
      let set = S.named.get(l.land);
      if (!set) { if (S.named.size >= 512) continue; set = new Set(); S.named.set(l.land, set); }
      if (set.size < 64) set.add(land);
    }
    const score = (x) => S.named.get(x)?.size || 0;
    // lands that answered while the list was full: reconsidered whenever a roster names someone
    S.overflow = S.overflow || new Map();
    const add = (x, entry) => {
      if (S.candidates.has(x)) { if (entry.keeper) S.candidates.get(x).keeper = true; return true; }
      if (S.candidates.size >= this.T.MAX_CANDIDATES) {
        const worst = [...S.candidates.keys()].filter((y) => !S.tried.has(y) && y !== S.current).sort((a, b) => score(a) - score(b) || (a < b ? -1 : 1))[0];
        if (!worst || score(worst) >= score(x)) return false;
        if (S.overflow.size < 64) S.overflow.set(worst, S.candidates.get(worst));
        S.candidates.delete(worst);
      }
      S.candidates.set(x, { keeper: !!entry.keeper });
      S.overflow.delete(x);
      return true;
    };
    if (!add(land, { keeper: msg.keeper === land })) {
      this._refuse('tooMany');
      if (S.overflow.size < 64 || S.overflow.has(land)) S.overflow.set(land, { keeper: msg.keeper === land || !!S.overflow.get(land)?.keeper });
    }
    for (const [x, entry] of [...S.overflow]) if (x !== land) add(x, entry);
  }

  /** NO PIN: whether rosters heard hold this node back from founding (a moment ago, and for at most HEARD_BLOCK_MS in all). */
  _heardWorld(t) {
    if (t - (this.worldHeardAt ?? -Infinity) >= this.T.PROVISIONAL_MS) return false;
    return this._neverFounds() || t - this.heardSince < this.T.HEARD_BLOCK_MS;
  }
  /** A node that never writes block 1 by itself: a pin, or (no pin) `founding: 'never'` (it waits instead). */
  _neverFounds() { return !!this.pin || this.founding === 'never'; }

  _onClaim(msg, from) {
    const c = this.chain;
    if (!c || !c.isKeeper) return;
    if (!isObj(msg.c) || typeof msg.s !== 'string' || msg.c.land !== from.land) return this._refuse('malformed');
    const k = msg.c.k;
    if (isInt(msg.c.seq) && msg.c.seq <= (c.seqs.get(msg.c.land) || 0)) return this._refuse('replay');
    if (k === 'claim') {
      const p = this.policy.claimProblem(c.world, c.seqs, msg.c.land, isObj(msg.c.a) ? normalize(msg.c.a) : null, c.world.tickCount);
      if (p) return this._refuse(`claim:${p.code}`);
    } else if (k === 'join') {
      if (!this._registered(msg.c.land)) return this._refuse('claim:unknown');
    } else return this._refuse('wrongRoom');
    this._admit({ c: msg.c, s: msg.s });
  }

  _onCmd(msg, from) {
    const c = this.chain;
    if (!c || !c.isKeeper) return;
    if (!isObj(msg.c) || typeof msg.s !== 'string' || msg.c.land !== from.land) return this._refuse('malformed');
    if (msg.c.k === 'claim') return this._refuse('wrongRoom');
    if (isInt(msg.c.seq) && msg.c.seq <= (c.seqs.get(msg.c.land) || 0)) return this._refuse('replay');   // before any signature check
    this._admit({ c: msg.c, s: msg.s });
  }

  /**
   * The keeper hands a land's commands to the chain in sequence order: one whose number skips one
   * waits up to GAP_WAIT_MS for the missing one (sent to the keeper before, it may come again from
   * its land after the role passed), so a command in flight across a rotation is not overtaken by a
   * later one and then refused as old. Bounded per land.
   */
  _admit(cmd) {
    const c = this.chain;
    const land = cmd.c.land, seq = cmd.c.seq;
    if (!isInt(seq)) return this._refuse('malformed');
    this.held = this.held || new Map();
    let q = this.held.get(land);
    if (!q) {
      if (this.held.size >= 256) return this._refuse('tooMany');
      q = { next: 0, items: new Map(), since: null };
      this.held.set(land, q);
    }
    q.next = Math.max(q.next, this._nextFor(land));
    // a duplicate (an ordinary resend of a command being checked or waiting in the chain's inbox) is
    // ignored as before, and leaves no empty entry behind: an entry exists only while it holds a command
    // (one left behind counted toward the 256 lands until this node's next term; live-cleanup, BACKLOG A6)
    if (seq < q.next || q.items.has(seq)) { if (!q.items.size) this.held.delete(land); return; }
    if (q.items.size >= 300) return this._refuse('tooMany');
    q.items.set(seq, cmd);
    this._release(land, false);
  }
  /**
   * The land's next sequence number the keeper waits for: after what it applied AND what it already handed
   * to the chain (its signature being checked, or waiting in the chain's inbox for the next tick). Counting
   * only what was applied held every command sent in a burst behind the first one for GAP_WAIT_MS: eight
   * calls of an AI sent at once were answered one block, then the seven others two blocks later (BACKLOG
   * "parallel AI calls are answered 3 to 4 blocks apart"; NOTES.md "The AI in the World").
   */
  _nextFor(land) {
    const c = this.chain;
    let top = c.seqs.get(land) || 0;
    for (const e of c._inbox) if (e.c.land === land && e.c.seq > top) top = e.c.seq;
    const v = this.verifying && this.verifying.get(land);
    if (v) for (const s of v) if (s > top) top = s;
    return top + 1;
  }
  _release(land, force) {
    const c = this.chain;
    const q = this.held.get(land);
    if (!q) return;
    q.next = Math.max(q.next, this._nextFor(land));
    for (const k of [...q.items.keys()]) if (k < q.next) q.items.delete(k);
    if (force && q.items.size && !q.items.has(q.next)) q.next = Math.min(...q.items.keys());
    this.verifying = this.verifying || new Map();
    while (q.items.has(q.next)) {
      const cmd = q.items.get(q.next);
      const seq = q.next;
      q.items.delete(q.next);
      q.next++;
      let v = this.verifying.get(land);
      if (!v) { v = new Set(); this.verifying.set(land, v); }
      v.add(seq);
      // the check's end, whatever it gives: its number leaves the set it was added to (a start over or
      // a new term may have replaced the map meanwhile: `_detach` sets it to null, `_keeperStart` anew),
      // and a check that throws (the keeper's draw signature of a claim failed) counts as one that failed,
      // so a resend of that command is admitted again (live-cleanup, BACKLOG A6)
      const done = (ok) => {
        v.delete(seq);
        if (!v.size && this.verifying?.get(land) === v) this.verifying.delete(land);
        if (!ok) this._refuse('badCommand'); else this.counts.cmdsIn++;
        // a later command of the land that came while this one was checked may follow it now
        if (this.chain === c && c.isKeeper && this.held && this.held.has(land)) this._release(land, false);
      };
      c.receiveCommand(cmd).then(done, (err) => { this._log(`command check failed: ${err?.message || err}`); done(false); });
    }
    q.since = q.items.size ? (q.since ?? this.now()) : null;
    if (!q.items.size) this.held.delete(land);
  }

  _servedFor(land) {
    let s = this.served.get(land);
    if (!s) {
      if (this.served.size > 4096) this.served.delete(this.served.keys().next().value);
      s = { roster: -Infinity, snap: -Infinity, blocks: -Infinity };
      this.served.set(land, s);
    }
    return s;
  }

  /**
   * need (main room, registered lands) / syncReq (open room). With a locator (a node that holds a
   * chain): the blocks after the newest block of it this node keeps (any node answers when asked by
   * name, the keeper when asked as whoever keeps), else an explicit `nack`: `notKept` (none of its blocks
   * is in this node's history: where that history starts, with its oldest block), `noMore` (it holds the
   * newest of them and nothing after), `busy` (over the budget: retry after retryMs). Without one (a new
   * node): a snapshot, or `nack busy`. Budgets: a page per asker per BLOCKS_PER_ASKER_MS and
   * SERVE_CHARS_PER_S of pages in all; a snapshot per SNAP_EVERY_MS in all and per asker per minute.
   */
  _onRequest(msg, from, deferred = false) {
    const c = this.chain;
    if (!c || this.phase !== 'live') return;
    const to = msg.to ?? null;
    if (to !== this.me && !(to === null && c.isKeeper)) return;
    if (msg.from !== null && !isInt(msg.from)) return this._refuse('malformed');
    if (msg.loc !== null && msg.loc !== undefined && !(Array.isArray(msg.loc) && msg.loc.length <= 64 && msg.loc.every((x) => Array.isArray(x) && isInt(x[0]) && isHex64(x[1])))) return this._refuse('malformed');
    const t = this.now();
    const log = this._servedFor(from.land);
    // `busy` answers: at most one per asker per BLOCKS_PER_ASKER_MS (an asker that asks faster is not told again)
    const busy = (re, ms) => {
      if (t - (log.busy ?? -Infinity) >= this.T.BLOCKS_PER_ASKER_MS) {
        log.busy = t;
        this._nack(from.land, { re, why: 'busy', retryMs: Math.max(this.T.RETRY_MIN_MS, Math.min(this.T.RETRY_MAX_MS, Math.ceil(ms))) });
      }
      return this._refuse('rateLimited');
    };
    if (Array.isArray(msg.loc)) {
      let f = null;
      for (const [h, hash] of msg.loc) if (this._hashAt(h) === hash) { f = h; break; }
      if (f === null) {
        // none of the asker's blocks is kept here: where this node's history starts, with its oldest block
        // (the asker checks it before it reports a deep fork)
        const first = this.hist.length ? this.hist[0] : null;
        this._nack(from.land, { re: 'blocks', why: 'notKept', kept: first ? first.h : c.head.height, head: { h: c.head.height, hash: c.head.hash, tick: c.head.tick }, b1: this._block1(), block: first ? JSON.parse(first.json) : null });
        return;
      }
      if (f >= c.head.height) { this._nack(from.land, { re: 'blocks', why: 'noMore', head: { h: c.head.height, hash: c.head.hash, tick: c.head.tick } }); return; }
      const cap = c.isKeeper ? this.T.KEEPER_PAGE_CHARS : this.T.PAGE_CHARS;
      const tokens = this._serveTokens(t);
      const firstChars = Math.min(cap, Math.max(this._histAt(f + 1)?.json.length ?? 0, 1));
      // over a budget: the page is sent when it allows, if that is within DEFER_MS (one deferred page per
      // asker: an asker that asks for the next page as soon as one arrives is served at the budgets' pace);
      // else `busy` with the time to wait
      const wait = Math.max(this.T.BLOCKS_PER_ASKER_MS - (t - log.blocks), ((firstChars - tokens) / this.T.SERVE_CHARS_PER_S) * 1000);
      if (wait > 0) {
        if (!deferred && wait <= this.T.DEFER_MS && !log.deferred) {
          log.deferred = true;
          const tm = this.timers.setTimeout(() => { log.deferred = false; if (!this.stopping) this._onRequest(msg, from, true); }, Math.ceil(wait));
          tm?.unref?.();
          return;
        }
        return busy('blocks', wait);
      }
      const page = this._page(f, Math.min(cap, Math.max(tokens, firstChars)));
      if (!page.list.length) {
        const first = this.hist.length ? this.hist[0] : null;
        this._nack(from.land, { re: 'blocks', why: 'notKept', kept: first ? first.h : c.head.height, head: { h: c.head.height, hash: c.head.hash, tick: c.head.tick }, b1: this._block1(), block: first ? JSON.parse(first.json) : null });
        return;
      }
      log.blocks = t;
      this.serveBucket.tokens -= page.chars;
      this.counts.pagesOut++;
      const last = page.list[page.list.length - 1];
      const head = JSON.stringify({ h: c.head.height, hash: c.head.hash, tick: c.head.tick });
      this._sendTo(from.land, `{"t":"blocks","fork":${f},"list":[${page.list.map((e) => e.json).join(',')}],"more":${last.h < c.head.height},"head":${head}}`);
      return;
    }
    // no locator (a new node): a snapshot, at most one per SNAP_EVERY_MS and per asker per minute (not
    // from a returning node that heard the World run beyond it: its world is an old one)
    if (this._catchingUp()) return busy('snap', this.T.BACK_RETRY_MS);
    const wait = Math.max(this.T.SNAP_EVERY_MS - (t - (this.lastSnapAt ?? -Infinity)), this.T.SNAP_PER_ASKER_MS - (t - log.snap));
    if (wait > 0) return busy('snap', wait);
    const snap = this._snapPayload();
    if (!snap) return busy('snap', 1000);
    this.lastSnapAt = t;
    log.snap = t;
    this.counts.snapsOut++;
    this._sendTo(from.land, { t: 'snap', ...snap });
  }

  /** An explicit answer that is not blocks or a snapshot (in the asker's sync room). */
  _nack(land, body) {
    this.counts.nacksOut++;
    this._sendTo(land, { t: 'nack', ...body });
  }

  /** The serving budget's tokens now (characters of pages; a bucket of PAGE_CHARS refilled at SERVE_CHARS_PER_S). */
  _serveTokens(t) {
    const b = this.serveBucket;
    if (b.at === null) b.at = t;
    b.tokens = Math.min(this.T.PAGE_CHARS, b.tokens + ((t - b.at) / 1000) * this.T.SERVE_CHARS_PER_S);
    b.at = t;
    return b.tokens;
  }

  /** The kept blocks after height f, at most PAGE_BLOCKS and `chars` characters (at least one). → {list: [hist entries], chars} */
  _page(f, chars) {
    const list = [];
    let n = 0;
    const h0 = this.hist.length ? this.hist[0].h : null;
    if (h0 === null || f + 1 < h0) return { list, chars: 0 };
    for (let i = f + 1 - h0; i < this.hist.length && list.length < this.T.PAGE_BLOCKS; i++) {
      const e = this.hist[i];
      if (list.length && n + e.json.length > chars) break;
      list.push(e);
      n += e.json.length;
    }
    return { list, chars: n };
  }

  /** The world at the end of a sealed block, that block (its state hash and keeper signature) and the blocks after it. */
  _snapPayload() {
    const c = this.chain;
    let base = null;
    if (!c.isKeeper && c.head.height > 0) {
      base = { height: c.head.height, tick: c.head.tick, seqs: Object.fromEntries(c.seqs), rules: c.versionAt(c.head.height), text: JSON.stringify(c.world.snapshot({ secrets: false })) };
    } else if (this.headSnap && this.headSnap.chain.height > 0) {
      const hs = this.headSnap;
      base = { height: hs.chain.height, tick: hs.chain.tick, seqs: hs.chain.seqs, rules: hs.chain.rules, text: withoutSecrets(hs.text) };
    }
    if (!base) return null;
    const block = this._blockAt(base.height);
    if (!block) return null;
    const blocks = [];
    let chars = 0;
    for (const b of c.blocks) {
      if (b.h <= base.height) continue;
      chars += JSON.stringify(b).length;
      if (chars > this.T.PAGE_CHARS) break;
      blocks.push(b);
    }
    const first = this.first || (c.base.height === 0 ? this._blockAt(1) : null);
    return { block, base: { height: base.height, tick: base.tick, seqs: base.seqs, rules: base.rules, snapshot: base.text }, blocks, first };
  }

  _blockAt(h) {
    const c = this.chain;
    if (this.baseBlock && this.baseBlock.h === h) return this.baseBlock;
    const bl = c.blocks;
    let lo = 0, hi = bl.length - 1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (bl[mid].h === h) return bl[mid]; if (bl[mid].h < h) lo = mid + 1; else hi = mid - 1; }
    const e = this._histAt(h);
    return e ? JSON.parse(e.json) : null;
  }
  _hashAt(h) {
    const c = this.chain;
    if (!c || !isInt(h)) return null;
    if (h === c.head.height) return c.head.hash;
    if (h === c.base.height) return c.base.hash;
    const e = this._histAt(h);
    if (e) return e.hash;
    // the block before the oldest kept one: its hash is that block's prev (the genesis id at height 0)
    if (this.hist.length && h === this.hist[0].h - 1) return this.hist[0].prev;
    let lo = 0, hi = c.blocks.length - 1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; const b = c.blocks[mid]; if (b.h === h) return b.hash; if (b.h < h) lo = mid + 1; else hi = mid - 1; }
    return null;
  }

  // ---------- the history this node keeps and serves ----------

  _histAt(h) {
    if (!this.hist.length || !isInt(h)) return null;
    const i = h - this.hist[0].h;
    return i >= 0 && i < this.hist.length ? this.hist[i] : null;
  }
  /** A block that extends the kept history (one that does not link to its end replaces what it does not follow). */
  _histPush(b) {
    const json = JSON.stringify(b);
    let last = this.hist.length ? this.hist[this.hist.length - 1] : null;
    if (last && (b.h !== last.h + 1 || b.prev !== last.hash)) {
      this._histTruncate(b.h - 1);
      last = this.hist.length ? this.hist[this.hist.length - 1] : null;
      if (last && b.prev !== last.hash) this._histTruncate(-1);
    }
    this.hist.push({ h: b.h, hash: b.hash, prev: b.prev, json });
    this.histChars += json.length;
    while (this.hist.length > 1 && (this.hist.length > this.T.HISTORY_BLOCKS || this.histChars > this.T.HISTORY_CHARS)) this.histChars -= this.hist.shift().json.length;
  }
  /** Drops the kept blocks above height h. */
  _histTruncate(h) {
    while (this.hist.length && this.hist[this.hist.length - 1].h > h) this.histChars -= this.hist.pop().json.length;
  }
  _histReset() { this.hist = []; this.histChars = 0; }

  /**
   * Our block hashes: the head and the 15 blocks before it, then 2, 4, 8 ... apart, down to the oldest
   * block kept, and the one before it. The other side answers from the newest it holds (a common block
   * at or below the fork).
   */
  _locator() {
    const c = this.chain;
    const out = [];
    const low = Math.min(c.base.height, this.hist.length ? this.hist[0].h - 1 : c.base.height);
    let step = 1;
    for (let h = c.head.height; h > low && out.length < 48; h -= step) {
      const hash = this._hashAt(h);
      if (hash) out.push([h, hash]);
      if (out.length >= 16) step *= 2;
    }
    const lowHash = this._hashAt(low);
    if (lowHash && !out.some(([h]) => h === low)) out.push([low, lowHash]);
    if (low !== c.base.height && !out.some(([h]) => h === c.base.height)) out.push([c.base.height, c.base.hash]);
    return out.sort((x, y) => y[0] - x[0]);
  }

  /**
   * Asks `peer` (null: whoever keeps the World) for what follows our head, or the branch it is on:
   * the request slot of blocks that do not connect (one at a time; rosters and a returning node's asks
   * have their own: _askRoster, _backPulse).
   */
  _ask(peer, why) {
    if (!this.chain || this.stopping) return;
    if ([...this.asks.values()].some((a) => a.kind === 'block')) return;
    this._request(peer, why, 'block');
  }

  /** Sends a request for the blocks after our locator to `peer` (null: whoever keeps) and records it. */
  _request(peer, why, kind) {
    const key = peer ?? '*';
    if (this.asks.has(key)) return false;
    const viaMain = this._registered(this.me) && this._tpOk() && (peer === null || this._registered(peer));
    this.asks.set(key, { peer, at: this.now(), why, kind });
    this._send(viaMain ? this.rooms.main : this.rooms.open, { t: viaMain ? 'need' : 'syncReq', to: peer, from: this.chain.head.height + 1, loc: this._locator() });
    return true;
  }

  /** The outstanding request (of one of `kinds`) an answer from `land` belongs to: one to it by name, else one to whoever keeps. */
  _reqFor(land, kinds) {
    let a = this.asks.get(land);
    if (a && !kinds.includes(a.kind)) return null;
    if (!a) {
      const any = this.asks.get('*');
      if (!any || !kinds.includes(any.kind)) return null;
      this.asks.delete('*');
      any.peer = land;
      this.asks.set(land, any);
      a = any;
    }
    // a sender that answered may be asked again at its next roster (the per-sender limit is for senders that do not answer)
    if (a.kind === 'roster') this.rosterAskAt.delete(land);
    return a;
  }
  _dropReq(req) { if (req && this.asks.get(req.peer ?? '*') === req) this.asks.delete(req.peer ?? '*'); }


  // ---------- blocks ----------

  async _onBlock(b, from) {
    if (!isObj(b) || b.g !== this.gid || !isInt(b.h) || !isHex64(b.prev) || !isHex64(b.keeper) || !isInt(b.to) || !isHex64(b.hash)) return this._refuse('malformed');
    if (b.keeper !== from.land) return this._refuse('notItsBlock');
    if (this.pin && b.h === 1 && b.hash !== this.pin) return this._refuse('otherBlock1');   // (the hash is checked before the block is used)
    if (!this.chain) {
      if (this.phase !== 'syncing') return;
      if (this.buffer.size >= this.T.BUFFER_BLOCKS) return this._refuse('outOfWindow');
      this.buffer.set(b.h, b);
      return;
    }
    const c = this.chain;
    if (b.h <= c.base.height) return this._refuse('outOfWindow');
    // Only a block this node RAN shows that the keeper is not silent (lastBlockAt is set by
    // _onChainBlock alone): a block that merely arrives (a gap, garbage, a block that fails its checks)
    // postpones no takeover, so a keeper that sends only blocks nobody can run is silent and replaced.
    if (this._hashAt(b.h) === b.hash) return this._refuse('known');   // a block we hold (a replay or a second relay)
    if (b.h === c.head.height + 1 && b.prev === c.head.hash && !c.isKeeper) {
      this.counts.blocksIn++;
      const r = await c.receiveBlock(b);
      // a block heard live and run: this node is in the World (a returning node is back)
      if (r.ok) { if (this.back || this.returner) this._backInWorld(); return; }
      if (r.error === 'the chain moved') return;
      return this._refuse(`block:${r.error}`);
    }
    const B = this.back;
    if (B) {
      // returning: a block of the World that does not connect yet is evidence that the World runs without
      // this node (its hash and its keeper's signature checked, at most one per REQUEST_TIMEOUT_MS); its
      // keeper is a land to ask (_backPulse asks). Not checkable beyond the signature (any registered land
      // can sign a block at any height): it holds a returner only within BACK_HOLD_MS (_held)
      const t = this.now();
      if (t - (B.blockCheckAt ?? -Infinity) < this.T.REQUEST_TIMEOUT_MS) return this._refuse('busy');
      B.blockCheckAt = t;
      if (!(await this._blockHolds(b))) return this._refuse('badBlock');
      if (b.h > c.head.height) this._evidence(b.h);
      this._backLand(from.land, from.tp);
      return;
    }
    if (b.h > c.head.height + this.T.MAX_FORK_BLOCKS) return this._refuse('outOfWindow');
    // a gap, a competing keeper, or another branch: ask the sender what it holds. Once per request
    // window (nothing is checked while such an ask is out; roster asks do not count), and only for a
    // block that holds together (its hash and its keeper's signature): garbage costs a parse, and at
    // most one hash and one signature check per REQUEST_TIMEOUT_MS
    if ([...this.asks.values()].some((a) => a.kind === 'block')) return this._refuse('busy');
    if (!(await this._blockHolds(b))) return this._refuse('badBlock');
    this._ask(from.land, b.h > c.head.height + 1 ? 'gap' : 'fork');
  }

  /** A block's hash is the hash of its body and its keeper signed it (no re-run). */
  async _blockHolds(b) {
    try {
      if (!isObj(b) || (await blockHash(b)) !== b.hash) return false;
      return await verifySig(b.keeper, b.sig, blockText(blockBody(b)));
    } catch { return false; }
  }

  /** A request for the next page: its locator is the last block of the page just received. */
  _sendNeed(land, tail) {
    const viaMain = this._registered(this.me) && this._tpOk() && this._registered(land);
    this._send(viaMain ? this.rooms.main : this.rooms.open, { t: viaMain ? 'need' : 'syncReq', to: land, from: tail.h + 1, loc: [[tail.h, tail.hash]] });
  }

  async _onBlocks(msg, from) {
    const req = this.chain ? this._reqFor(from.land, ['block', 'roster', 'back']) : null;
    if (!req) return this._refuse('unasked');
    if (!isInt(msg.fork) || !Array.isArray(msg.list) || msg.list.length > 2000 || !msg.list.every(isObj)) return this._refuse('malformed');
    const c = this.chain;
    // consecutive blocks, each with its hash (checked against its body before any is run or compared)
    for (let i = 0; i < msg.list.length; i++) if (msg.list[i].h !== msg.fork + 1 + i || !isHex64(msg.list[i].hash) || (i > 0 && msg.list[i].prev !== msg.list[i - 1].hash)) return this._refuse('malformed');
    // pin: a page that starts at another block 1 (each hash is checked against its body before use)
    if (this.pin && msg.fork === 0 && msg.list.length && msg.list[0].hash !== this.pin) { this._dropReq(req); this._backAnswer(from.land, 'bad'); return this._refuse('otherBlock1'); }
    if (!msg.list.length) { this._dropReq(req); return; }
    req.at = this.now();
    if (this.back) {
      this._backAnswer(from.land, 'paging');
      if (isObj(msg.head) && isInt(msg.head.h) && msg.head.h > c.head.height) this._evidence(msg.head.h);
    }
    if (!req.branch && msg.fork === c.head.height) {
      // what follows our head: the next page is asked for first (from this page's last block), then this
      // one is run. One land's pages at a time: a second land that answered too is not asked to go on,
      // unless the first is the keeper (its pages are small, and its link carries the World's blocks)
      if (c.isKeeper) { this._dropReq(req); return; }   // a keeper compares once it has a block of its own after f
      const t = this.now();
      const keeper = this.policy.state(c.seqs).keeper;
      const other = this.stream && this.stream.land !== from.land && t - this.stream.at < this.T.REQUEST_TIMEOUT_MS
        && !(this.stream.land === keeper && from.land !== keeper);
      if (msg.more && !other) { this.stream = { land: from.land, at: t }; this._sendNeed(from.land, msg.list[msg.list.length - 1]); }
      else { this._dropReq(req); if (this.stream?.land === from.land) this.stream = null; }
      for (const b of msg.list) {
        const r = await c.receiveBlock(b);
        if (!r.ok) { this._refuse(`block:${r.error}`); this._dropReq(req); this._backAnswer(from.land, 'bad'); return; }
      }
      req.at = this.now();
      if (!msg.more) this._backAnswer(from.land, 'offered');
      return;
    }
    if (!req.branch) {
      if (msg.fork > c.head.height) { this._dropReq(req); return; }
      req.branch = { f: msg.fork, list: [] };
    }
    const br = req.branch;
    const last = br.list.length ? br.list[br.list.length - 1] : null;
    if (msg.fork !== (last ? last.h : br.f)) return this._refuse('unasked');
    for (const b of msg.list) if ((await blockHash(b).catch(() => null)) !== b.hash) return this._refuse('malformed');
    br.list.push(...msg.list);
    if (msg.more && br.list.length < this.T.MAX_FORK_BLOCKS) { this._sendNeed(from.land, br.list[br.list.length - 1]); return; }
    this._dropReq(req);
    const moved = await this._decide(br.f, br.list, from.land);
    // a land whose branch this node moved to offers blocks (asked again); one whose branch lost is neutral
    this._backAnswer(from.land, moved ? 'offered' : 'noMore', moved ? {} : { retryAt: this.now() + this.T.BACK_RETRY_MS });
  }

  /**
   * Lands that existed at height f: the registry now, without lands whose claim is in our blocks after f
   * or in the keeper's open block (the registry, chain.seqs, already holds the claims it applied there:
   * a land that claimed a moment ago is no land of the fork; NOTES.md "Lands at the fork").
   */
  _landsAt(f) {
    const later = new Set();
    const claims = (entries) => { for (const e of entries) if (e.c && e.c.k === 'claim') later.add(e.c.land); };
    for (const b of this.chain.blocks) if (b.h > f) claims(b.cmds);
    claims(this.chain.open?.entries || []);
    return this.policy.lands(this.chain.seqs).map((l) => l.land).filter((l) => !later.has(l));
  }

  /**
   * Whether a deep fork may be reported (the page offers "start over" on it): the sender is a land of
   * this node's chain, and the first block of its branch holds together (its hash, its keeper's signature)
   * and was signed by a land that existed at the fork.
   */
  async _deepForkHolds(peer, b, f) {
    if (!this._registered(peer) || !(await this._blockHolds(b))) return false;
    return this._landsAt(f).includes(b.keeper);
  }
  _reportDeepFork(d) {
    this.deepFork = { at: this.now(), ...d, peerIsLand: !!d.peer && this._registered(d.peer) };
    this.emit('deepFork', this.deepFork);
  }

  /**
   * The lone keeper's branch (R3): a branch whose every block was signed by one land and holds only that
   * land's commands loses to a longer branch that is not such (a returner that took over its old chain
   * alone, and the World that ran on without it); symmetric, so both sides decide alike. null: undecided.
   */
  _lonelyChoice(ours, theirs) {
    const lim = this.chain.maxTick();
    if (ours.some((b) => b.to > lim) || theirs.some((b) => b.to > lim)) return null;
    const lonely = (br) => br.length > 0 && br.every((b) => b.keeper === br[0].keeper && b.cmds.every((e) => !e.c || e.c.land === br[0].keeper));
    const la = lonely(ours), lb = lonely(theirs);
    if (la && !lb && theirs.length > ours.length) return 'b';
    if (lb && !la && ours.length > theirs.length) return 'a';
    return null;
  }

  /** The one-chain rule between our blocks after f and theirs (sim/chain.js chooseBranch). → whether this node moved. */
  async _decide(f, theirs, peer) {
    const c = this.chain;
    // the blocks both sides hold are not part of the fork
    let i = 0;
    while (i < theirs.length && this._hashAt(theirs[i].h) === theirs[i].hash) i++;
    if (i > 0) { f = theirs[i - 1].h; theirs = theirs.slice(i); }
    if (!theirs.length) return false;   // they hold a part of our chain: nothing to decide
    // NO PIN: their branch starts at another block 1 (a World founded apart) and this node holds no block of
    // its chain below its snapshot (it joined by one): nothing here can be weighed block by block (refused,
    // it stayed alone on a World its founder gave up). That land's snapshot is asked for and the young-chain
    // rule decides (_onSnap), as on a `notKept` of another block 1
    const ours1 = this._block1();
    if (f === 0 && !this.pin && c.base.height > 0 && theirs[0].h === 1 && ours1 && theirs[0].hash !== ours1) {
      this._askSnap(peer, 'another block 1');
      return false;
    }
    if (theirs[0].prev !== this._hashAt(f)) { this._refuse('badBranch'); return false; }
    // pin: our chain holds the pinned block 1, so a fork at the genesis is another block 1: never followed
    if (f === 0 && this.pin) { this._refuse('otherBlock1'); return false; }
    if (f === c.head.height) {
      // they extend our head: follow (a keeper compares once it has blocks of its own after f)
      if (c.isKeeper) return false;
      let ran = 0;
      for (const b of theirs) { const r = await c.receiveBlock(b); if (!r.ok) { this._refuse(`block:${r.error}`); break; } ran++; }
      return ran > 0;
    }
    if (c.head.height - f > this.T.MAX_FORK_BLOCKS || f < c.base.height) {
      // reported only from a land of this node's chain, its branch's first block checked (_deepForkHolds)
      if (!(await this._deepForkHolds(peer, theirs[0], f))) { this._refuse('badBranch'); return false; }
      this._reportDeepFork({ forkHeight: f, ourHeight: c.head.height, peer, why: 'the other branch left ours before the history this node keeps' });
      return false;
    }
    // NO PIN only (the World before it is founded, test Worlds): a fork at the genesis (another block 1:
    // no land existed, nothing to weigh but ticks and first blocks, all of which a stranger can make
    // up): only a young chain is given up (as in _onSnap)
    if (f === 0 && c.world.tickCount > this.T.WHOLE_SWITCH_TICKS) {
      if (!(await this._blockHolds(theirs[0]))) { this._refuse('badBranch'); return false; }
      this._reportDeepFork({ forkHeight: 0, ourHeight: c.head.height, peer, why: 'another World with another block 1, met after this one ran more than 10 minutes: this node keeps its own' });
      return false;
    }
    const ours = c.blocks.filter((b) => b.h > f);
    if (!ours.length) return false;
    const stF = this.wAt?.get(f);
    const rankOf = stF ? (k) => this.policy.rank(stF, k, f + 1) : null;
    const choice = (f >= 1 ? this._lonelyChoice(ours, theirs) : null)
      || chooseBranch(ours, theirs, { nowMs: this.now(), t0: this.genesis.t0, lands: this._landsAt(f), closeTicks: this.T.CLOSE_TICKS, rankOf });
    if (choice === 'a') return false;
    const wasKeeper = c.isKeeper;
    // our own commands the move discards (in our blocks after the fork, cut or open, or still on their
    // way): sent again on the winning branch unless it holds them (_resendOwn). The move is awaited, and
    // the page's calls go on meanwhile: what a keeper applies in the open block it discards is caught
    // (this.moving, from chain.onApplied), and what a follower signs meanwhile is in `out`, read after
    const ownLost = this._ownSince(c, ours);
    const states = new Map();
    const heard = [];
    const moving = this.moving = { chain: c, list: [] };
    let r;
    try {
      r = await c.adoptBranch(f, theirs, {
        onBlock: (b, seqs) => states.set(b.h, this.policy.state(seqs)),
        onApplied: (e, x) => { if (e.c.land === this.me) heard.push([e, x]); },
      });
    } finally { if (this.moving === moving) this.moving = null; }
    for (const x of [...moving.list, ...this.out.values()]) if (!ownLost.some((y) => y.c.seq === x.c.seq)) ownLost.push({ c: x.c, s: x.s });
    if (!r.ok) { this._refuse('badBranch'); this._log(`branch refused: ${r.error}`); return false; }
    // the chain state after each block is the adopted branch's from now on (the branch rule's rank at a
    // later fork must be computed alike by every node: a state kept from the abandoned branch would not)
    if (this.wAt) for (const h of [...this.wAt.keys()]) if (h > f) this.wAt.delete(h);
    this.wAt = this.wAt || new Map();
    for (const [h, st] of states) this.wAt.set(h, st);
    this._histTruncate(f);
    for (const b of theirs) this._histPush(b);
    if (f === 0) this.first = theirs[0];   // another block 1: how this node recognises the World from now on
    if (c.isKeeper) c.setKeeper(null);
    if (wasKeeper) this._closeReserveUnlessNeeded();
    this.counts.reorgs++;
    // the calls the winning branch holds are answered with what it recorded; the rest are sent again
    // (what this node had applied of them on the branch it left is forgotten)
    this.applied.clear();
    for (const [e, x] of heard) this._applied(e, x);
    for (const b of theirs) this._answerBlock(b);
    this.out.clear();
    // the notice's numbers, over ONE set (live-cleanup; before, "undone" counted only the discarded sealed
    // blocks and "sent again" also the open block and `out`, so more could be sent again than undone): own
    // commands the move discarded that the winning branch does not hold, claims excepted (the node claims
    // again by itself), one per number; `out` now holds exactly those of them sent again (the rest expired)
    const mine = c.seqs.get(this.me) || 0;
    const undone = new Map();
    for (const x of ownLost) if (x.c.land === this.me && x.c.k !== 'claim' && x.c.seq > mine) undone.set(x.c.seq, x);
    const resent = this._resendOwn(ownLost);
    const isOrder = (x) => x.c.k === 'cmd' || x.c.k === 'tool';
    const lostOrders = [...undone.values()].filter(isOrder).length;
    const resentOrders = [...this.out.values()].filter((o) => undone.has(o.c.seq) && isOrder(o)).length;
    this.counts.lostCommands += Math.max(0, undone.size - resent);
    this.claimState = null;
    this.lastBlockAt = this.now();
    this.blockSinceStart = true;
    this._resaveAll();
    // lostOwnCommands / resentOwnCommands: every kind (beats and joins too); lostOrders / resentOrders: the
    // player's and the AI's orders only (kinds cmd and tool), what the page says (branchNotice)
    this.lastBranch = { at: this.now(), forkHeight: f, lostBlocks: r.discardedBlocks, lostTicks: r.discardedTicks, lostSeconds: r.discardedTicks / HZ, lostOwnCommands: undone.size, resentOwnCommands: resent, lostOrders, resentOrders, winner: peer, whole: false };
    this._afterChange();
    this.emit('branch', this.lastBranch);
    return true;
  }

  /**
   * A snapshot: a newcomer's (or a node's that started over) first one. A node that holds a chain never
   * moves to a snapshot, with one exception that exists only with NO pin: a World founded apart (another
   * block 1) met while this one is young (the young-chain rule); otherwise it reports deepFork. With a pin
   * a snapshot to a node with a chain is refused unread ('unasked').
   */
  async _onSnap(msg, from) {
    const req = this._reqFor(from.land, this.chain ? ['block', 'roster', 'back', 'snap'] : ['sync']);
    if (!req) return this._refuse('unasked');
    if (!isObj(msg.block) || !isObj(msg.base) || !Array.isArray(msg.blocks) || msg.blocks.length > 2000) return this._refuse('malformed');
    this._dropReq(req);
    // pin: a snapshot that states another block 1 (or none) is refused before anything is hashed or
    // loaded; what it states is checked later (block S's hash, or the state digest that commits '~b1')
    const pinProblem = this._pinProblem(msg);
    if (pinProblem) {
      if (!this.chain && this.sync && this.phase === 'syncing') { this.sync.tried.add(from.land); if (this.sync.current === from.land) this.sync.current = null; }
      this._log(`snapshot refused: ${pinProblem}`);
      return this._refuse('otherBlock1');
    }
    // pin: a node that holds a chain never moves to a snapshot (nothing of it is hashed or loaded)
    if (this.chain && this.pin) return this._refuse('unasked');
    if (!this.chain) {
      if (this.phase !== 'syncing') return this._refuse('unasked');
      const ok = await this._installSnap(msg);
      // refused (a liar, or a snapshot that does not hold together): the next land that answered is
      // asked at once (_syncPulse); the World was heard, so this node does not write a block 1 of its own
      if (!ok && this.sync && this.phase === 'syncing') { this.sync.tried.add(from.land); if (this.sync.current === from.land) this.sync.current = null; }
      return;
    }
    // NO PIN: a snapshot that shares no block we hold: a World founded apart, or another branch
    const c = this.chain;
    const prep = await this._checkSnap(msg);
    if (!prep || this.chain !== c) return;
    const first = isObj(msg.first) && msg.first.h === 1 && isHex64(msg.first.hash) ? msg.first : null;
    const ourFirst = this.first || (c.base.height === 0 && c.blocks.length && c.blocks[0].h === 1 ? c.blocks[0] : null);
    // the fork is at the genesis (where no land existed) when the two first blocks differ, or when
    // they no longer hold theirs while we hold ours from block 1 (they are far older)
    const genesisFork = ourFirst && (first ? first.hash !== ourFirst.hash : c.base.height === 0);
    // Nothing of the other side can be checked against our chain here (it may be a stranger's
    // fabrication): a chain is given up whole only while it is young (a World founded apart minutes
    // ago, or nodes that founded together); an older one is kept and the page is told (deepFork).
    const young = c.world.tickCount <= this.T.WHOLE_SWITCH_TICKS;
    if (!genesisFork || !young) {
      this._reportDeepFork({ forkHeight: genesisFork ? 0 : null, ourHeight: c.head.height, peer: from.land,
        why: genesisFork ? 'another World with another block 1, met after this one ran more than 10 minutes: this node keeps its own' : 'another branch of the World shares no block this node keeps' });
      return;
    }
    const ours = [ourFirst, ...c.blocks.filter((b) => b.h > 1)];
    const theirs = first && first.hash !== msg.block.hash ? [first, msg.block] : [msg.block];
    const choice = chooseBranch(ours, theirs, { nowMs: this.now(), t0: this.genesis.t0, lands: [], closeTicks: this.T.CLOSE_TICKS });
    if (choice === 'a') return;
    const lost = { forkHeight: 0, lostBlocks: c.head.height, lostTicks: c.world.tickCount, lostOwnCommands: c.blocks.reduce((n, b) => n + b.cmds.filter((e) => e.c && e.c.land === this.me).length, 0) };
    if (c.isKeeper) { try { c.setKeeper(null); } catch { /* replaced anyway */ } await c.sealed().catch(() => {}); }
    this._closeReserveUnlessNeeded();
    // the chain given up whole is kept aside, never destroyed: when that fails, nothing is given up
    if (!(await this._asideChain('given up whole for a World founded apart (no pin, a young chain)', 'replaced'))) return;
    const ok = await this._useSnap(prep, msg, { replace: true });
    if (!ok) { this.chain = c; return; }
    this.counts.reorgs++;
    this.counts.lostCommands += this.out.size;
    this.out.clear();
    this.claimState = null;
    this.lastBranch = { at: this.now(), ...lost, lostSeconds: lost.lostTicks / HZ, winner: from.land, whole: true };
    this.emit('branch', this.lastBranch);
  }

  /**
   * An explicit refusal to our request: `busy` (retry after retryMs), `notKept` (the sender keeps none
   * of our locator's blocks: its history starts at `kept`, its oldest block `block`), `noMore` (it holds
   * our newest block it knows and nothing after it).
   */
  async _onNack(msg, from) {
    const req = this._reqFor(from.land, this.chain ? ['block', 'roster', 'back', 'snap'] : ['sync']);
    if (!req) return this._refuse('unasked');
    if (!['busy', 'notKept', 'noMore'].includes(msg.why)) return this._refuse('malformed');
    if (msg.why === 'busy' && !isInt(msg.retryMs)) return this._refuse('malformed');
    if (msg.why !== 'busy' && !(isObj(msg.head) && isInt(msg.head.h) && isHex64(msg.head.hash))) return this._refuse('malformed');
    if (msg.why === 'notKept' && !(isInt(msg.kept) && (msg.b1 === null || msg.b1 === undefined || isHex64(msg.b1)) && (msg.block === null || msg.block === undefined || isObj(msg.block)))) return this._refuse('malformed');
    this._dropReq(req);
    const t = this.now();
    const retryAt = msg.why === 'busy' ? t + Math.max(this.T.RETRY_MIN_MS, Math.min(this.T.RETRY_MAX_MS, msg.retryMs)) : null;
    if (!this.chain) {
      // a new node's snapshot request: the next land is asked at once; a busy one again at its retry time
      const S = this.sync;
      if (S && this.phase === 'syncing') {
        S.tried.add(from.land);
        if (S.current === from.land) S.current = null;
        if (retryAt !== null) { S.busyUntil = S.busyUntil || new Map(); S.busyUntil.set(from.land, retryAt); }
      }
      return;
    }
    const c = this.chain;
    if (msg.why === 'busy') {
      // a land that answers is running: evidence for a returning node, which keeps waiting for it
      if (this.back) { this._evidence(null); this._backAnswer(from.land, 'busy', { retryAt: Math.max(retryAt, t + 1000) }); }
      return;
    }
    if (msg.why === 'noMore') { if (this.back) this._backAnswer(from.land, 'noMore', { head: msg.head, retryAt: t + this.T.BACK_RETRY_MS }); return; }
    // notKept. NO PIN: a land of another block 1 (a World founded apart): its snapshot, for the young-chain rule
    const ours = this._block1();
    if (!this.pin && isHex64(msg.b1) && ours && msg.b1 !== ours) return this._askSnap(from.land, 'another block 1');
    // a land of our chain that keeps the heights of our head but none of our blocks: a deep fork (its
    // oldest kept block checked first: it holds together, its keeper a land at the fork, it differs from ours)
    if (msg.kept <= c.head.height && isObj(msg.block) && msg.block.h === msg.kept && this._hashAt(msg.kept) !== msg.block.hash
      && (await this._deepForkHolds(from.land, msg.block, msg.kept - 1))) {
      this._reportDeepFork({ forkHeight: null, ourHeight: c.head.height, peer: from.land, why: 'the World\'s chain left this node\'s before the history its lands keep' });
    }
    this._backStart('notKept');
    // signed by a land of our chain: firm; by another key (a land that joined after this node left, or a
    // stranger): held by BACK_HOLD_MS like a roster
    if (msg.head.h > c.head.height) this._evidence(msg.head.h, this._registered(from.land));
    this._backAnswer(from.land, 'notKept', { kept: msg.kept, head: msg.head });
  }

  /**
   * With a pin: why a snapshot cannot be of the pinned World, from what it STATES (cheap, nothing
   * hashed): block S is block 1 with another hash, or the chain state at S commits another block 1
   * ('~b1') or none, or the block 1 it carries is another. null when it states the pinned block 1 (or
   * there is no pin). Whether the statement is true is checked by _installSnap (block S's hash; the
   * state digest that commits '~b1', signed by block S's keeper).
   */
  _pinProblem(msg) {
    if (!this.pin) return null;
    const b = msg.block, base = msg.base;
    const b1 = b.h === 1 ? b.hash : (isObj(base.seqs) ? worldBlock1(base.seqs) : null);
    if (b1 !== this.pin) return b1 ? 'it states another block 1' : 'it states no block 1';
    if (msg.first !== null && msg.first !== undefined && !(isObj(msg.first) && msg.first.hash === this.pin)) return 'it carries another block 1';
    return null;
  }

  /** NO PIN: asks `land` for its snapshot (a World founded apart: the young-chain rule decides, _onSnap); one ask per land at a time. */
  _askSnap(land, why) {
    if (this.asks.has(land)) return;
    this.asks.set(land, { peer: land, at: this.now(), why, kind: 'snap' });
    this._send(this.rooms.open, { t: 'syncReq', to: land, from: null, loc: null });
  }

  /** The hash of the block 1 this node's chain descends from, as far as it knows (null without a chain). */
  _block1() {
    const c = this.chain;
    if (!c) return null;
    return this.policy.block1(c.seqs) ?? this.first?.hash ?? (c.base.height === 0 && c.blocks[0]?.h === 1 ? c.blocks[0].hash : null);
  }

  /**
   * Pin: a saved chain of another (or an unknown) block 1 is not continued: kept aside, reported; the
   * node starts fresh. When the store cannot set it aside, this node does not write to that store in this
   * session (its blocks would mix with the World's): reported in setAside.failed.
   */
  async _setAside(saved, b1, as = null) {
    this.setAside = {
      at: this.now(), block1: b1, height: isObj(saved.head?.chain) && isInt(saved.head.chain.height) ? saved.head.chain.height : null,
      why: b1 ? 'the saved chain descends from another block 1 than the one the site pins' : 'the saved chain does not say which block 1 it descends from',
      kind: 'otherBlock1',
      ...(as || {}),
    };
    this._log(`saved chain not continued: ${this.setAside.why}`);
    try {
      if (typeof this.store.setAside === 'function') await this.store.setAside(this.setAside);
      // a store that cannot keep it aside: a chain of another block 1 is dropped (its blocks never mix with
      // the World's); one that could not be loaded is left where it is, and this session writes nothing
      else if (this.setAside.kind === 'unreadable') this.storeOff = true;
      else await this.store.commit({ pruneBelow: Number.MAX_SAFE_INTEGER });
    } catch (err) {
      this._log(`set aside failed: ${err.message}; the store is not written in this session`);
      this.setAside = { ...this.setAside, failed: String(err.message || err).slice(0, 200) };
      this.storeOff = true;
    }
    this.emit('setAside', this.setAside);
  }

  // ---------- returning to the World (docs/plan/stage2.md "Returning to the World") ----------

  /** Whether this node ran a block of the World less than RECENT_MS ago (in this session, or before its save). */
  _recent(t = this.now()) {
    const at = this.liveAt ?? this.restoredLiveAt ?? null;
    return at !== null && t - at < this.T.RECENT_MS;
  }

  /** Starts the returning machinery (a node started from its saved chain, or one told `notKept`). */
  _backStart(why) {
    if (this.back || !this.chain) return;
    this.back = { since: this.now(), why, evidenceAt: null, firstEvidenceAt: null, firmAt: null, target: null, lands: new Map(), rosters: new Map(), helloAt: -Infinity, blockCheckAt: null, reported: null, failedAt: null };
  }

  /**
   * The World was heard running without this node (a roster above our head, a block we cannot connect, an
   * answer). firm: evidence the node checked (blocks of another land run on its chain, a `notKept` signed by
   * a land of its chain); anything else (anyone can send it, the pin is public) holds a returner for at most
   * BACK_HOLD_MS after the first evidence of this return in all (_held).
   */
  _evidence(h, firm = false) {
    const B = this.back;
    if (!B) return;
    const t = this.now();
    B.evidenceAt = t;
    if (firm) B.firmAt = t;
    if (B.firstEvidenceAt === null) { B.firstEvidenceAt = t; this._announceStatus(); }
    if (isInt(h)) B.target = Math.max(B.target ?? 0, h);
  }

  /**
   * A land to ask: one heard (it sent a roster, a block or an answer), or one a roster names (only about
   * 3 lands answer a hello: the others are asked by name too). Lands registered on our chain always, at
   * most BACK_LANDS others (a land that joined after this node left is not on its chain; a stranger with
   * many keys cannot crowd them out). tp: its transport key, listened to provisionally.
   */
  _backLand(land, tp = null, heard = true) {
    const B = this.back;
    if (!B || !isHex64(land) || land === this.me) return null;
    let e = B.lands.get(land);
    if (!e) {
      const registered = this._registered(land);
      if (!registered && [...B.lands.values()].filter((x) => !x.registered).length >= this.T.BACK_LANDS) return null;
      e = { land, registered, heard, st: 'new', at: null, retryAt: 0, tries: 0, kept: null, head: null };
      B.lands.set(land, e);
    }
    if (heard) e.heard = true;
    if (tp && !this._registered(land)) this._provisional(land, tp);
    return e;
  }
  _backAnswer(land, st, extra = {}) {
    const e = this._backLand(land);
    if (!e) return;
    e.st = st;
    e.at = this.now();
    Object.assign(e, extra);
    if (st === 'offered') e.retryAt = this.now() + 1000;
  }
  _backRoster(msg, from) {
    const B = this.back;
    if (B.rosters.size < this.T.BACK_LANDS || B.rosters.has(from.land)) B.rosters.set(from.land, { msg, from });
    const e = this._backLand(from.land, from.tp);
    if (e) e.head = msg.head;
    // the lands it names are asked too (after the ones heard), and listened to (their answers come from
    // keys our chain may not know)
    for (const l of msg.lands) this._backLand(l.land, l.tp, false);
  }

  /** A block of the World was run live (or other lands act in the World this node keeps): back in the World. */
  _backInWorld() {
    const was = !!this.back || this.returner;
    this.returner = false;
    this.back = null;
    this.liveAt = this.now();
    // a report that left the choice to the player is over: the node runs the World with other lands
    const cleared = !!(this.tooFar && this.tooFar.playerMayStartOver);
    if (cleared) this.tooFar = null;
    if (was || cleared) this._announceStatus();
  }

  /**
   * The returning machinery, each pulse: hellos (rosters say who is there and how far the World is),
   * requests by name to the lands heard (at most BACK_PARALLEL at once), then the decision.
   */
  _backPulse(t) {
    const B = this.back, c = this.chain;
    if (!c.isKeeper && t - B.helloAt >= this.T.BACK_HELLO_MS && this._servingUrls(this.links.primary).length) {
      B.helloAt = t;
      this.counts.hellosOut++;
      this._send(this.rooms.open, { t: 'hello', head: { h: c.head.height, hash: c.head.hash } });
    }
    let out = 0;
    for (const e of B.lands.values()) {
      if ((e.st === 'asked' || e.st === 'paging') && !this.asks.has(e.land)) {
        // no answer in REQUEST_TIMEOUT_MS: asked again later, 3 times at most
        e.st = e.tries >= 3 ? 'gone' : 'silent';
        e.retryAt = t + this.T.BACK_RETRY_MS;
      }
      if (e.st === 'asked' || e.st === 'paging') out++;
    }
    // the lands heard first, then the ones only named; lands of our chain first; the least asked first
    const due = [...B.lands.values()].filter((e) => e.st === 'new' || (['busy', 'silent', 'offered', 'noMore'].includes(e.st) && t >= e.retryAt))
      .sort((a, b) => (b.heard - a.heard) || (b.registered - a.registered) || (a.tries - b.tries) || (a.land < b.land ? -1 : 1));
    for (const e of due) {
      if (out >= this.T.BACK_PARALLEL) break;
      if (this.asks.has(e.land)) continue;
      if (this._request(e.land, 'back', 'back')) { e.st = 'asked'; e.tries++; e.at = t; out++; }
    }
    this._backDecide(t);
  }

  /**
   * Too far behind (R4). Only lands registered on this node's own chain can make it start over by itself:
   * once the World was heard (at least BACK_WAIT_MS ago), no land offers blocks that connect (checked:
   * they were run), every land of our chain heard was asked and is not busy (busy answers keep it waiting,
   * BACK_BUSY_MAX_MS at most), and at least one land of our chain keeps none of our blocks. Keys our chain
   * does not know (a land that joined after this node left, or a stranger: anyone can sign a `notKept`)
   * neither enable that move nor are waited for. A node that ran the World in the last RECENT_MS cannot
   * honestly be beyond everyone's history: it keeps its chain and reports.
   * When only keys unknown to our chain keep none of our blocks (every land heard asked, none of our chain
   * keeps our blocks or says so), the node REPORTS and the player decides (`playerMayStartOver`: the page's
   * "start over" button, startOver()); it starts over by itself never. One such report per return (a
   * stranger's further messages emit nothing); it clears when the node is back in the World (_backInWorld)
   * and is marked done when the player starts over.
   */
  _backDecide(t) {
    const B = this.back, c = this.chain;
    if (B.firstEvidenceAt === null || t - B.firstEvidenceAt < this.T.BACK_WAIT_MS) return;
    if (B.failedAt !== null && t - B.failedAt < this.T.EVIDENCE_MS) return;
    const ls = [...B.lands.values()];
    if (ls.some((e) => e.st === 'offered')) return;
    const busyWait = t - B.firstEvidenceAt < this.T.BACK_BUSY_MAX_MS;
    const open = (xs) => xs.some((e) => ['new', 'asked', 'paging'].includes(e.st) || (busyWait && e.st === 'busy'));
    const ours = ls.filter((e) => this._registered(e.land));
    let auto;
    if (ours.some((e) => e.st === 'notKept')) {
      if (open(ours)) return;
      auto = true;
    } else {
      // only keys unknown to our chain say it: a report for the player, once per return
      if (!ls.some((e) => e.st === 'notKept') || open(ls) || ours.some((e) => e.st === 'noMore')) return;
      if (B.reported) return;
      auto = false;
    }
    const recent = this._recent(t);
    if (recent && B.reported) return;
    // the lands that answered (the ones that never did are only counted)
    const heard = ls.filter((e) => ['notKept', 'noMore', 'busy', 'bad'].includes(e.st)).map((e) => ({ land: e.land, answer: e.st, kept: e.kept, head: e.head ? e.head.h : null, registered: this._registered(e.land) }));
    const startsOver = auto && !recent;
    const report = {
      at: t, height: c.head.height, hash: c.head.hash, heard, unanswered: ls.filter((e) => e.st === 'silent' || e.st === 'gone').length, startedOver: startsOver, recent,
      playerMayStartOver: !auto,
      why: !auto ? 'only keys this node\'s chain does not know say they keep none of its blocks (lands that joined after it left, or strangers): it keeps its chain; the player may start over'
        : recent ? 'every land that answered keeps none of this node\'s blocks, but this node ran the World a moment ago: it keeps its chain'
          : 'the lands of this node\'s chain that answered keep none of its blocks: it starts over as a new node (its chain kept aside)',
    };
    B.reported = report;
    this.tooFar = report;
    this._log(`too far behind: ${report.why} (${heard.map((x) => `${x.land.slice(0, 8)} ${x.answer}${x.kept !== null ? ` from ${x.kept}` : ''}${x.registered ? '' : ' unknown'}`).join(', ')})`);
    this.emit('tooFarBehind', report);
    this._announceStatus();
    if (startsOver) {
      B.failedAt = t;   // one attempt at a time (the start over runs in the chain queue)
      this._enqueue(() => this._startOver('tooFarBehind', report.why));
    }
  }

  _behindInfo() {
    const B = this.back;
    if (!B || B.firstEvidenceAt === null) return null;
    const ls = [...B.lands.values()];
    const n = (...sts) => ls.filter((e) => sts.includes(e.st)).length;
    return { since: B.firstEvidenceAt, returner: this.returner, held: this._held(), holdUntil: B.firstEvidenceAt + this.T.BACK_HOLD_MS, target: B.target, heard: ls.length, asking: n('asked', 'paging'), offering: n('paging', 'offered'), busy: n('busy'), notKept: n('notKept'), noMore: n('noMore'), silent: n('silent', 'gone'), recent: this._recent() };
  }

  /**
   * Start over (R4, and the page's button): the chain is saved and set aside (when that fails nothing
   * changes), the node forgets it and syncs as a new node does, through the same path and checks (the
   * rosters it heard are handled again as a new node's). The land key is kept: the World's chain knows it.
   */
  async _startOver(kind, why) {
    const c = this.chain;
    if (!c || this.phase !== 'live') return { ok: false, why: 'This node holds no chain.' };
    if (c.isKeeper) {
      try { c.setKeeper(null); } catch { /* it follows from now on */ }
      await c.sealed().catch(() => {});
      this._closeReserveUnlessNeeded();
    }
    if (this.chain !== c) return { ok: false, why: 'The chain changed meanwhile.' };
    if (!(await this._asideChain(why, kind))) {
      if (this.tooFar && kind === 'tooFarBehind') this.tooFar = { ...this.tooFar, startedOver: false, failed: 'the chain could not be set aside: it is kept, nothing changed' };
      this._announceStatus();
      return { ok: false, why: 'The chain could not be set aside: nothing was changed.' };
    }
    const rosters = this.back ? [...this.back.rosters.values()] : [];
    // the player chose: the report's button is done
    if (kind === 'startOver' && this.tooFar && this.tooFar.playerMayStartOver) this.tooFar = { ...this.tooFar, playerMayStartOver: false, startedOver: true, startedBy: 'player' };
    this._detach();
    this.counts.startedOver++;
    this.phase = 'looking';
    this.look = this._newLook(0);
    this.lastRole = 'looking';
    this.emit('role', 'looking');
    for (const { msg, from } of rosters) this._onRoster(msg, from);
    this._announceStatus();
    return { ok: true, why };
  }

  /** Forgets the chain (it was set aside) and everything tied to it. */
  _detach() {
    this._failCalls('The World changed in this game tab (it started over) while this call was in flight: whether it was applied is not known. Check (get_land) once the tab is back in the World, then send it again if needed.', 'changed');
    this.chain = null;
    this.wAt = null; this.first = null; this.baseBlock = null;
    this.headSnap = null; this.headSnapAt = 0; this.savedHeadHeight = null; this.unsaved = []; this.newCheckpoints = [];
    this.out.clear(); this.claimState = null; this.held = null; this.verifying = null; this.asks.clear(); this.buffer.clear();
    this._histReset();
    this.lastKeeper = undefined; this.hadLand = false; this.publishedH = 0;
    this.back = null; this.returner = false; this.liveAt = undefined; this.restoredLiveAt = null;
    this.spectator = null; this.deepFork = null; this.sync = null;
    this._refreshAccept();
  }

  /**
   * An established node gives up its chain (start over, or with no pin the whole switch): it is saved,
   * then kept aside in the store (setAside: the newest ASIDE_MAX are kept), and the page is told
   * (info().setAside, event 'setAside'). → false when saving or setting aside failed: then nothing is
   * given up (the caller abandons).
   */
  async _asideChain(why, kind) {
    const c = this.chain;
    const info = { at: this.now(), block1: this._block1(), height: c.head.height, hash: c.head.hash, why, kind };
    if (this.store && !this.storeOff) {
      try {
        await this._save(true);
        if (typeof this.store.setAside === 'function') await this.store.setAside(info);
        else { this._log('the store cannot keep a chain aside: its blocks are dropped'); await this.store.commit({ pruneBelow: Number.MAX_SAFE_INTEGER }); }
      } catch (err) {
        this._log(`set aside failed, the chain is kept: ${err && err.message}`);
        return false;
      }
    }
    this.setAside = info;
    this.emit('setAside', info);
    return true;
  }

  /**
   * Checks a snapshot as far as this phase can and starts following from it: the block it names
   * (hash, keeper signature), the snapshot's state hash against that block, then every block after
   * it in full (signatures, keepers under the rotation, re-run). Not checkable here: that the
   * snapshot's block and its history are the real World's (docs/plan/stage2.md "The World's node").
   */
  async _installSnap(msg, { replace = false } = {}) {
    const prep = await this._checkSnap(msg);
    return prep ? this._useSnap(prep, msg, { replace }) : false;
  }

  /** The checks of _installSnap, with nothing attached: → {chain, seqs} (a chain at block S) or false. */
  async _checkSnap(msg) {
    const { block, base } = msg;
    const bad = (why) => { this._refuse(`snap:${why}`); this._log(`snapshot refused: ${why}`); return false; };
    if (block.g !== this.gid || !isInt(block.h) || block.h < 1 || block.h !== base.height || block.to !== base.tick) return bad('does not match its block');
    if (typeof base.snapshot !== 'string' || !isObj(base.seqs) || !isInt(base.rules)) return bad('malformed');
    let hash;
    try { hash = await blockHash(block); } catch { return bad('malformed block'); }
    if (hash !== block.hash) return bad('wrong block hash');
    if (!(await verifySig(block.keeper, block.sig, blockText(blockBody(block))))) return bad('bad keeper signature');
    const seqs = new Map(Object.entries(base.seqs));
    // pin: block S is block 1 itself, or its state (checked against block S's digest below) commits to block 1
    if (this.pin && (block.h === 1 ? hash !== this.pin : worldBlock1(seqs) !== this.pin)) return bad('another block 1');
    const st = this.policy.state(seqs);
    if (st.keeper !== block.keeper) return bad('its block is not signed by the keeper it names');
    let world;
    try {
      world = this._makeWorld();
      world.loadState(JSON.parse(base.snapshot));
      setRulesVersion(world, base.rules);
    } catch (err) { return bad(`unreadable world (${err.message})`); }
    if (world.tickCount !== base.tick) return bad('the world is not at its block');
    if ((await stateDigest(world, seqs)) !== block.state) return bad('the state hash differs from its block');
    let chain;
    try {
      chain = await ChainNode.create({
        world, genesis: this.genesis, policy: this.policy, landSigner: (pub, bytes) => this.land.sign(bytes), makeWorld: () => this._makeWorld(), now: this.now,
        base: { height: base.height, hash: block.hash, tick: base.tick, state: block.state, seqs: base.seqs, rules: base.rules, snapshot: base.snapshot },
      });
    } catch (err) { return bad(err.message); }
    return { chain, seqs };
  }

  /** Follows a checked snapshot (_checkSnap): the chain at block S, then the blocks after it. */
  async _useSnap({ chain, seqs }, msg, { replace = false } = {}) {
    const { block, base } = msg;
    if (this.chain && !replace) return false;
    // the chain state after each kept block starts again at the snapshot's block (a replaced chain's would mislead the rank)
    this.wAt = new Map([[base.height, this.policy.state(seqs)]]);
    // the history this node keeps and serves starts again at block S (nothing of a chain given up is consulted)
    this._histReset();
    this._histPush(block);
    this._attach(chain);
    this.baseBlock = block;
    // the World's block 1, as the sender holds it (null when it does not keep it any more): how this
    // node recognises later a branch that parted at the genesis (checked: its form and keeper signature)
    this.first = block.h === 1 ? block : (isObj(msg.first) && msg.first.h === 1 && msg.first.g === this.gid && isHex64(msg.first.hash) && (!this.pin || msg.first.hash === this.pin)
      && (await blockHash(msg.first).catch(() => null)) === msg.first.hash && await verifySig(msg.first.keeper, msg.first.sig, blockText(blockBody(msg.first))) ? msg.first : null);
    const later = [...msg.blocks.filter(isObj), ...[...this.buffer.values()]].sort((x, y) => x.h - y.h);
    this.buffer.clear();
    for (const b of later) {
      if (b.h !== chain.head.height + 1) continue;
      const r = await chain.receiveBlock(b);
      if (!r.ok) break;
    }
    this.counts.synced++;
    this.phase = 'live';
    this.lastBlockAt = this.now();
    this.blockSinceStart = true;
    // in the World now (a snapshot of it): not a returner, and saved at once (a store just emptied by a
    // set-aside holds the new chain right away)
    this.returner = false;
    this.back = null;
    this.liveAt = this.lastBlockAt;
    if (replace) this.out.clear();
    this._resaveAll();
    this._afterChange();
    this._save(true).catch((err) => this._log(`save: ${err.message}`));
    this._ask(null, 'after-snapshot');
    return true;
  }

  // ---------- the chain ----------

  _makeWorld() { return new World({ seed: this.genesis.seed }); }

  _attach(chain) {
    // calls waiting on another chain object (a start over, a snapshot followed): that chain is gone
    if (this.calls.size && this.calls.values().next().value.chain !== chain) {
      this._failCalls('The World changed in this game tab (it started over, followed another copy of the World, or took a World back) while this call was in flight: whether it was applied is not known. Check (get_land), then send it again if needed.', 'changed');
    }
    this.chain = chain;
    chain.onApplied = (e, r) => {
      if (this.chain !== chain || e.c.land !== this.me) return;
      // a move to another branch is being awaited (_decide): this command was applied in the open block it discards
      if (this.moving && this.moving.chain === chain) this.moving.list.push({ c: e.c, s: e.s });
      this._applied(e, r);
    };
    // our own command is signed (before it is sent or applied): a waiting call knows its signature from now on,
    // so only a block entry with that very signature answers it (_answerBlock)
    chain.onSigned = ({ c, s }) => {
      if (this.chain !== chain || c.land !== this.me) return;
      const w = this.calls.get(c.seq);
      if (w && w.chain === chain && !w.done && !w.s) w.s = s;
    };
    this.unsaved = this.unsaved || [];
    this.newCheckpoints = [];
    chain.on('block', (ev) => { if (this.chain === chain) this._onChainBlock(ev); });
    chain.on('outgoing', (x) => { if (this.chain === chain) this._outgoing(x); });
    chain.on('alarm', (a) => { if (this.chain === chain) this.emit('alarm', a); });
    chain.on('error', (err) => { if (this.chain === chain) this._log(`chain: ${err.message}`); });
    chain.on('reorg', () => {});
  }

  async _restore(saved) {
    const head = saved.head;
    const hd = head.chain;
    const world = this._makeWorld();
    world.loadState(JSON.parse(head.text));
    const blocks = [...saved.blocks].sort((a, b) => a.h - b.h);
    const have = new Set(blocks.map((b) => b.h));
    const cps = [...saved.checkpoints].sort((a, b) => a.height - b.height);
    const connects = (from, to) => { for (let h = from + 1; h <= to; h++) if (!have.has(h)) return false; return true; };
    // the oldest start the kept blocks lead from: a checkpoint (the chain's re-run base), else the
    // genesis (a young chain), else the saved head itself; older blocks are the history it serves (below)
    const g0 = (await ChainNode.create({ world: this._makeWorld(), genesis: this.genesis, policy: this.policy })).base;
    const base = [...cps, g0].find((cp) => cp.height <= hd.height && connects(cp.height, hd.height)) || { ...hd, snapshot: head.text };
    const chain = await ChainNode.create({
      world, genesis: this.genesis, policy: this.policy, landSigner: (pub, bytes) => this.land.sign(bytes), makeWorld: () => this._makeWorld(), now: this.now,
      base, head: hd, blocks: blocks.filter((b) => b.h <= hd.height), checkpoints: cps,
    });
    this.wAt = new Map([[hd.height, this.policy.state(chain.seqs)]]);
    // the history: the saved blocks that lead to the saved head, newest first, as far as they link
    const byH = new Map(blocks.map((b) => [b.h, b]));
    const kept = [];
    for (let h = hd.height, hash = hd.hash; h >= 1; h--) {
      const b = byH.get(h);
      if (!b || b.hash !== hash) break;
      kept.push(b);
      hash = b.prev;
    }
    this._histReset();
    for (const b of kept.reverse()) this._histPush(b);
    this._attach(chain);
    if (base.height === hd.height) this.baseBlock = blocks.find((b) => b.h === hd.height) || null;
    // blocks saved above the saved head are re-run: they are not blocks run live (no takeover clock, no
    // presence in the World: _onChainBlock skips both while restoring)
    this._restoring = true;
    try {
      for (const b of blocks.filter((x) => x.h > hd.height)) {
        if (b.h !== chain.head.height + 1) break;
        const r = await chain.receiveBlock(b);
        if (!r.ok) break;
      }
    } finally { this._restoring = false; }
    this.headSnap = { text: head.text, chain: hd };
    this.savedHeadHeight = hd.height;
    this.restoredLiveAt = isInt(head.liveAt) ? head.liveAt : null;
    // the start wait counts from the start (_watch): nothing re-run from the store moved the keeper's clock
    this.lastBlockAt = this.startedAt;
    this.first = isObj(head.first) ? head.first : (blocks.find((b) => b.h === 1) || null);
    this._afterChange();
  }

  _onChainBlock({ block, snapshot, checkpoint }) {
    const c = this.chain;
    this._histPush(block);
    if (!this._restoring) {
      this.lastBlockAt = this.now();
      this.blockSinceStart = true;
      // liveAt: when this node last ran a block of the World (saved: after a restart it knows whether it
      // is recent). A returner's own blocks after a lone takeover do not count until another land acts
      // in the World it keeps (then it is the World: back in it)
      if (!this.returner) this.liveAt = this.lastBlockAt;
      // a returner that runs another land's block (a page that connects, a branch it moved to) checked
      // that the World ran beyond it: firm evidence (_held)
      else if (this.back && block.keeper !== this.me) this._evidence(null, true);
      if ((this.returner || this.back) && block.keeper === this.me && block.cmds.some((e) => e.c && e.c.land !== this.me)) this._backInWorld();
    }
    if (block.keeper === this.me && block.h > (this.publishedH || 0) && (c.isKeeper || this.stopping || this._handingOver)) {
      this.publishedH = block.h;
      this.counts.blocksOut++;
      this._send(this.rooms.main, { t: 'block', b: block });
    }
    (this.unsaved = this.unsaved || []).push(block);
    // the World's chain state after each kept block (the branch rule's tie-break at a fork)
    this.wAt = this.wAt || new Map();
    this.wAt.set(block.h, this.policy.state(c.seqs));
    if (this.wAt.size > this.T.MAX_FORK_BLOCKS + 16) this.wAt.delete(this.wAt.keys().next().value);
    if (block.h === 1) {
      this.first = block;
      if (block.keeper === this.me && this.counts.founded > 0) this.emit('founded', { block1: block.hash, genesis: this.gid });
    }
    if (checkpoint) this.newCheckpoints.push(checkpoint);
    if (snapshot) this.headSnap = { text: snapshot.text, chain: { height: block.h, hash: block.hash, tick: block.to, state: block.state, seqs: snapshot.seqs, rules: snapshot.rules } };
    else if (!c.isKeeper && this.now() - (this.headSnapAt || 0) >= this.T.SAVE_EVERY_MS) {
      // a follower's world is at the end of this block while the event runs
      this.headSnap = { text: JSON.stringify(c.world.snapshot()), chain: c.headData() };
      this.headSnapAt = this.now();
    }
    this._answerBlock(block);
    this._afterChange(block);
    this.emit('block', block);
  }

  /** After the chain changed (a block, a snapshot, a branch): whom to listen to, own commands, role, keeper changes. */
  _afterChange(block = null) {
    const c = this.chain;
    if (!c) return;
    this._refreshAccept();
    const mine = c.seqs.get(this.me) || 0;
    for (const [seq] of this.out) if (seq <= mine) this.out.delete(seq);
    const st = this.policy.state(c.seqs);
    if (st.keeper !== this.lastKeeper) {
      if (this.lastKeeper !== undefined) for (const o of this.out.values()) o.nextAt = 0;   // resend to the new keeper
      this.lastKeeper = st.keeper;
      this.keeperLog.push({ h: c.head.height, keeper: st.keeper });
      if (this.keeperLog.length > 200) this.keeperLog.shift();
    }
    const has = this._registered(this.me);
    if (has && !this.hadLand) {
      const p = c.world.getPlayerByPub(this.me);
      this.claimState = null;
      this.spectator = null;
      this.emit('claim', { ok: true, plotId: p?.plotId ?? null, id: p?.id ?? null, height: c.head.height });
    }
    this.hadLand = has;
    const role = this.role;
    if (role !== this.lastRole) {
      this.lastRole = role;
      this.emit('role', role);
      this._announceStatus();
    }
    void block;
  }

  _announceStatus() { this.emit('status', this.info()); }

  _registered(land) { return !!(this.chain && this.policy.land(this.chain.seqs, land)); }
  _tpOk() { const e = this.chain && this.policy.land(this.chain.seqs, this.me); return !!e && e.tp === this.transport.pub; }

  /** A command of ours for the keeper: claims, and anything while our transport key is not registered, go to the open room. */
  _outgoing({ c, s }) {
    const room = c.k === 'claim' || (c.k === 'join' && !this._tpOk()) ? 'open' : 'main';
    const o = { c, s, room, sends: 0, nextAt: 0 };
    this.out.set(c.seq, o);
    this._sendOut(o, this.now());
  }
  _sendOut(o, t) {
    if (o.room === 'main' && !this._tpOk()) { o.nextAt = t + this.T.RESEND_MS; return; }   // nobody would listen yet
    o.sends++;
    this.counts.cmdsOut++;
    this._send(o.room === 'open' ? this.rooms.open : this.rooms.main, { t: o.room === 'open' ? 'claim' : 'cmd', c: o.c, s: o.s });
    const gaps = this.T.CLAIM_GAPS_MS;
    o.nextAt = t + (o.room === 'open' ? (o.sends <= gaps.length ? gaps[o.sends - 1] : this.T.SLOW_RESEND_MS) : this.T.RESEND_MS);
  }

  // ---------- the pulse ----------

  _pulse() {
    if (this.phase === 'stopped' || this.stopping) return;
    const t = this.now();
    // a gap between pulses (every PULSE_MS) of FROZEN_MS: the tab was frozen (_frozen)
    if (this.pulseAt !== undefined && t - this.pulseAt >= this.T.FROZEN_MS) this.frozenGap = t - this.pulseAt;
    this.pulseAt = t;
    try {
      if (this.phase === 'looking') this._lookPulse(t);
      if (this.phase === 'syncing') this._syncPulse(t);
      if (this.phase === 'waiting') this._waitPulse(t);
      for (const [land, p] of this.peers) if (p.until <= t) { this.peers.delete(land); this._refreshAccept(); }
      const c = this.chain;
      if (!c || this.phase !== 'live' || this._busy) return;
      // requests unanswered for REQUEST_TIMEOUT_MS are given up (not while a page is being run: the queue is busy then)
      for (const [k, a] of this.asks) if (a.kind !== 'sync' && t - a.at > this.T.REQUEST_TIMEOUT_MS) this.asks.delete(k);
      if (this.frozenGap) { const gap = this.frozenGap; this.frozenGap = 0; this._frozen(t, gap); }
      if (this.back) this._backPulse(t);
      if (!this.chain || this.phase !== 'live') return;
      if (c.isKeeper) this._keep(t); else this._watch(t);
      if (!this.chain) return;
      this._ownPulse(t);
      if (c.isKeeper && t - (this.beaconAt || 0) >= this.T.BEACON_MS) { this.beaconAt = t; this._sendRoster(null); }
      this._reservePulse(t);
      if (t - (this.savedAt || 0) >= this.T.SAVE_EVERY_MS) { this.savedAt = t; if (c.isKeeper) c.wantSnapshot = true; this._save(false).catch((err) => this._log(`save: ${err.message}`)); }
    } catch (err) {
      this._log(`pulse: ${err && err.stack || err}`);
    }
  }

  /**
   * A tab whose timers did not run for FROZEN_MS (a sleeping laptop, a frozen tab) comes
   * back like a node that starts from its saved chain: a returner (no takeover while the World is heard
   * running without it; it re-runs blocks or, too far behind, starts over), with the start wait again.
   * A keeper so frozen was silent: others kept the World; it follows from now on.
   */
  _frozen(t, gap) {
    const c = this.chain;
    this._log(`no pulse for ${Math.round(gap / 1000)} s: back like a returning node`);
    if (c.isKeeper) {
      // it steps down WITHOUT cutting its open block: that block was never published and others kept the
      // World meanwhile, so cut now it would be a block of its own beside theirs (a fork), and
      // ChainNode.setKeeper(null) refuses to cut it at all while it holds a command at the current tick
      // (found by the frozen-tab test: the keeper stayed keeper). The open block is dropped and the world
      // rewound to the head (re-run from a checkpoint) before anything else of the chain runs; blocks
      // already cut are still sealed and published. The others' commands in that block come back (their
      // nodes resend what no block holds); its own go back to its resend list (ai-in-world: a call made
      // then is still answered once, from the block of whoever keeps the World now).
      const dropped = c.open.entries.filter((e) => e.c && e.c.land === this.me).map((e) => ({ c: e.c, s: e.s }));
      c.keeper = null;
      c.open = c._newOpen();
      this._enqueue(async () => {
        await c.sealed().catch(() => {});
        // always: the dropped block's commands may have been applied at the head's own tick
        if (this.chain === c && !c.isKeeper) {
          const r = await c.adoptBranch(c.head.height, []);
          if (!r.ok) this._log(`frozen: the open block could not be dropped: ${r.error}`);
          else { this.applied.clear(); this._resendOwn(dropped); }
        }
        this._afterChange();
      });
      this._closeReserveUnlessNeeded();
    }
    this.returner = true;
    this.startedAt = t;
    this.lastBlockAt = t;
    this.blockSinceStart = false;
    this.asks.clear();
    this.back = null;
    this._backStart('frozen');
    this._ask(null, 'frozen');
    this._afterChange();
  }

  _newLook(jitter = 0) {
    return { waited: 0, lastT: null, sends: 0, nextAt: 0, served: new Set(), resets: 0, probeAt: null, probeWaited: 0, jitter };
  }

  /** The relays that serve a link now (open and subscribed): only there does a published event go out. */
  _servingUrls(link) {
    if (!link || link.closed) return [];
    try { return link.provider.relays().filter((r) => r.state === 'open' && r.subscribed).map((r) => r.url); } catch { return []; }
  }

  /**
   * No chain yet: hellos; nobody for FIND_WAIT_MS on the primary link, then nobody on the reserve
   * (the probe): write block 1. Only time while a relay serves the link counts, and a relay that
   * starts serving gets a hello at once: a hello published while the link reaches no relay (the own
   * relay refused it, the reserve not yet in use) is dropped by the provider, so a node that counted
   * that time would decide that nobody is there without having asked anyone.
   */
  _lookPulse(t) {
    const L = this.look;
    const dt = L.lastT === null ? 0 : Math.max(0, Math.min(t - L.lastT, 1000));
    L.lastT = t;
    const probing = L.probeAt !== null && L.probeAt !== -Infinity;
    const link = probing ? this.links.reserve : this.links.primary;
    const urls = this._servingUrls(link);
    const fresh = urls.filter((u) => !L.served.has(u));
    for (const u of fresh) L.served.add(u);
    // a relay newly serving: hellos there again at 0, 2, 4 s (a flapping relay: at most 4 times)
    if (fresh.length && L.resets < 4) { L.resets++; L.sends = 0; L.nextAt = t; }
    if (urls.length && t >= L.nextAt && link) {
      L.sends++;
      this.counts.hellosOut++;
      link.send(this.rooms.open, JSON.stringify({ t: 'hello', head: null })).catch((err) => this._log(`hello: ${err.message}`));
      const gaps = this.T.HELLO_GAPS_MS;
      L.nextAt = t + (L.sends <= gaps.length ? gaps[L.sends - 1] : this.T.SLOW_RESEND_MS);
    }
    const wait = this.T.FIND_WAIT_MS + L.jitter;
    if (!probing && L.probeAt === null) {
      if (urls.length && L.sends > 0) L.waited += dt;
      if (L.waited < wait) return;
      const onOwn = this.relays.own.length > 0 && !this.links.primary?.stats().usingReserve;
      if (onOwn && this.relays.reserve.length) {
        L.probeAt = t;
        this._openReserve('looking');
        return;
      }
      L.probeAt = -Infinity;   // the primary link was on the reserve (or there is none): it decided
    }
    if (probing) {
      if (urls.length && L.sends > 0) L.probeWaited += dt;
      const gaveUp = t - L.probeAt >= wait + this.T.PROBE_GIVE_UP_MS;   // the reserve did not serve long enough: it is down
      if (L.probeWaited < wait && !gaveUp) return;
    }
    // pin (or founding 'never'): this node never writes block 1 by itself; nobody holds the World here: it waits
    if (this._neverFounds()) return this._wait(t);
    // the World was heard a moment ago (its lands were asked, or refused a lie): not nobody
    if (this._heardWorld(t)) return;
    if (!this._founding) this._enqueue(() => this._found());
  }

  /**
   * Pin: nobody holds the World (no roster after the looking hellos, on the own relays and on the
   * reserve). The node waits: it keeps its primary link AND, when it has own relays, a link to the
   * reserve (the probe's, or a new one), and says hello on both at most once per WAIT_HELLO_MS (one
   * small event per link; a holder that returns takes over and sends its roster in the open room at
   * once, which this node hears). A holder that the own relay refused lives on the reserve only (it
   * bridges only while the own relays serve it): without the reserve link the two would never meet.
   * The cost: one more open connection while waiting, and the reserve's operators see the waiting
   * tab's address (the page of one-world says so). A roster moves it to syncing.
   */
  _wait(t, { helloNow = false } = {}) {
    this.phase = 'waiting';
    const why = this.pin ? WAITING_WHY : NOT_FOUNDED_WHY;
    this.waiting = { why, since: t, hellos: 0, nextAt: helloNow ? t : t + this.T.WAIT_HELLO_MS };
    if (this.relays.own.length && this.relays.reserve.length) this._openReserve('waiting').catch((err) => this._log(`reserve: ${err.message}`));
    this.lastRole = 'waiting';
    this.emit('role', 'waiting');
    this.emit('waiting', { why, since: t });
    this._announceStatus();
  }
  _waitPulse(t) {
    const W = this.waiting;
    if (t < W.nextAt) return;
    const links = [this.links.primary, this.links.reserve].filter((l) => l && this._servingUrls(l).length);
    if (!links.length) return;
    W.nextAt = t + this.T.WAIT_HELLO_MS;
    W.hellos++;
    this.counts.hellosOut++;
    for (const link of links) link.send(this.rooms.open, JSON.stringify({ t: 'hello', head: null })).catch((err) => this._log(`hello: ${err.message}`));
  }

  /**
   * A newcomer heard rosters: it asks one land that answered (at random, the keeper last: it is the
   * busiest) for a snapshot, and another when none comes within SYNC_TIMEOUT_MS or it answers `busy`
   * (asked again at its retry time); when every one was tried, it looks again.
   */
  _syncPulse(t) {
    const S = this.sync;
    if (S.current && t - S.at < this.T.SYNC_TIMEOUT_MS) return;
    if (S.current) { S.tried.add(S.current); this.asks.delete(S.current); S.current = null; }
    if (t - S.firstAt < this.T.ROSTER_COLLECT_MS) return;
    if (S.busyUntil) for (const [land, until] of [...S.busyUntil]) if (t >= until) { S.busyUntil.delete(land); S.tried.delete(land); }
    const left = [...S.candidates].filter(([land]) => !S.tried.has(land));
    if (!left.length && S.busyUntil?.size) return;   // a land said it is busy: asked again at its retry time
    if (!left.length) {
      if (this._heardWorld(t)) {
        // the World was heard: every land that answered is asked again (one that was busy may serve
        // now), at most once per ROSTER_PER_ASKER_MS, with a hello for fresh rosters
        if (t - (S.retryAt ?? -Infinity) >= this.T.ROSTER_PER_ASKER_MS) {
          S.retryAt = t;
          S.tried.clear();
          this.counts.hellosOut++;
          this._send(this.rooms.open, { t: 'hello', head: null });
        }
        return;
      }
      if (this._neverFounds() && this.look && this.look.probeAt !== null) { this._wait(t, { helloNow: true }); return; }   // it looked already: wait
      this.phase = 'looking';
      this.look = this._newLook(0);
      this._announceStatus();
      return;
    }
    // the best-named lands first (at random among equals), the keeper last (it is the busiest). R5: a
    // land whose roster head is on the chain whose live blocks this node is receiving (a block heard
    // while syncing, or the prev of one) counts one more: against a liar with one key among honest lands
    // it favours the World's chain; a liar with as many keys (rosters, live blocks) is not told apart
    const others = left.filter(([, x]) => !x.keeper);
    let pool = others.length ? others : left;
    const liveHashes = new Set();
    for (const b of this.buffer.values()) { liveHashes.add(b.hash); liveHashes.add(b.prev); }
    const score = (x) => (S.named?.get(x)?.size || 0) + (liveHashes.has(S.heads?.get(x)?.hash) ? 1 : 0);
    const top = Math.max(...pool.map(([x]) => score(x)));
    pool = pool.filter(([x]) => score(x) === top);
    const [land] = pool[Math.floor(this.random() * pool.length)];
    S.current = land;
    S.at = t;
    this.asks.set(land, { peer: land, at: t, why: 'sync', kind: 'sync' });
    this._send(this.rooms.open, { t: 'syncReq', to: land, from: null, loc: null });
  }

  /** No pin, nobody is there and nothing is saved: this node writes block 1 of the World (its own claim in it). */
  async _found(asked = false) {
    if (this.pin || this.chain || this.phase !== 'looking' || (this.founding === 'never' && !asked)) return;
    if (asked ? this.now() - (this.worldHeardAt ?? -Infinity) < this.T.PROVISIONAL_MS : this._heardWorld(this.now())) return;
    this._founding = true;
    try {
      const world = this._makeWorld();
      const chain = await ChainNode.create({
        world, genesis: this.genesis, policy: this.policy, keeper: this.signer, landSigner: (pub, bytes) => this.land.sign(bytes),
        makeWorld: () => this._makeWorld(), now: this.now,
      });
      this._attach(chain);
      this.counts.founded++;
      this.phase = 'live';
      this._keeperStart('found');
      await chain.submit(this.me, 'claim', { name: this.name, tp: this.transport.pub });
      this.claimState = { seq: chain.seqs.get(this.me) || 0, at: this.now() };
      this._afterChange();
    } finally { this._founding = false; }
  }

  _keeperStart(why) {
    const c = this.chain;
    if (!c.isKeeper) c.setKeeper(this.signer);
    this.keepTick0 = c.world.tickCount;
    this.keepAt0 = this.now();
    c.wantSnapshot = true;
    this.beaconAt = 0;
    if (why !== 'found') this.counts.takeovers++;
    // own commands not in a block yet: applied now, in their order, before any newer one of ours
    for (const seq of [...this.out.keys()].sort((x, y) => x - y)) {
      const o = this.out.get(seq);
      try { c._applyRecorded({ c: o.c, s: o.s }); } catch { /* applied already, expired, or its error is recorded */ }
    }
    this.held = new Map();
    // what an earlier term handed to the chain is not this term's: its checks end in the sets they added
    // to (_release), and a stale number no longer makes this term skip a land's command (BACKLOG A6)
    this.verifying = new Map();
    this.fastCut = true;
    if (this.bridgeMode === 'keeper' && this.relays.own.length && this.relays.reserve.length) this._openReserve('keeper');
    this._afterChange();
  }

  /** The keeper runs ticks at real time (bounded catch-up), cuts a block a second, hands over at the end of its term. */
  _keep(t) {
    const c = this.chain;
    const msPerTick = 1000 / HZ;
    let target = this.keepTick0 + Math.floor((t - this.keepAt0) / msPerTick);
    if (target - c.world.tickCount > 5 * HZ) { this.keepTick0 = c.world.tickCount; this.keepAt0 = t; target = c.world.tickCount; }
    if (this.held) for (const [land, q] of [...this.held]) if (q.since !== null && t - q.since >= this.T.GAP_WAIT_MS) this._release(land, true);
    let n = 0;
    while (c.isKeeper && c.world.tickCount < target && n < 2 * HZ) {
      const next = c.world.tickCount + 1;
      const cuts = next % BLOCK_TICKS === 0 || next - c.open.from >= BLOCK_TICKS || this.fastCut;
      if (cuts && c.cutHeight !== c.head.height) { this._enqueue(() => c.sealed()); return; }
      const before = c.cutHeight;
      c.step();
      n++;
      // a new keeper's first block is cut after one tick: the others hear at once that the role is taken
      if (this.fastCut && c.cutHeight === before && c.cut()) this.fastCut = false;
      if (c.cutHeight !== before && !this._mayKeep(c.cutHeight + 1)) { this._handOver(); return; }
    }
  }

  /** The honest rule: this node signs block h while its term lasts, or when the lot drew it for the next term. */
  _mayKeep(h) {
    const st = this.policy.state(this.chain.seqs);
    if (st.keeper !== this.me) return true;   // our first block of a takeover is not cut yet
    if (h - st.term < this.policy.rules.TERM_BLOCKS) return true;
    return this.policy.successor(st) === this.me;
  }

  /** The term is over and the lot drew another land: follow (the block just cut is still sealed and published with our key). */
  _handOver() {
    const c = this.chain;
    this._handingOver = true;
    c.sealed().catch((err) => this._log(`hand-over: ${err && err.message}`)).then(() => { this._handingOver = false; });
    c.setKeeper(null);
    this.counts.handovers++;
    this.lastBlockAt = this.now();
    this._closeReserveUnlessNeeded();
    this._afterChange();
  }

  /** A follower: the keeper's silence (no block for SILENCE_MS, plus a second per rank) makes the next in the lot's order take over. */
  _watch(t) {
    const c = this.chain;
    if (!this._registered(this.me) || !this._tpOk()) return;
    // just started from a saved chain: give whoever keeps the World time to be heard
    if (t - this.startedAt < this.T.FIND_WAIT_MS && this.lastBlockAt === this.startedAt) return;
    // R3: a node that ran no block of the World since it started never takes over its old chain while
    // it has evidence that the World runs without it (a roster above its head, a block it cannot connect,
    // an answer of a land), heard in the last EVIDENCE_MS, within the bounds of _held; with none (the World
    // asleep, or only evidence it cannot check past BACK_HOLD_MS) it takes over
    if (this._held(t)) return;
    const next = c.head.height + 1;
    if (!this.policy.keeperOk(this.me, next, c.seqs)) return;
    const st = this.policy.state(c.seqs);
    const R = this.policy.rules;
    // a node that the own relays do not serve (it is on the reserve) waits behind every other land:
    // its blocks would reach only the nodes on the reserve and the keeper's bridge
    const behind = this.relays.own.length > 0 && this.links.primary?.stats().usingReserve ? this.policy.lands(c.seqs).length + 1 : 0;
    let delay;
    if (st.keeper === this.me && next - st.term < R.TERM_BLOCKS) {
      delay = this.T.SILENCE_MS + behind * this.T.RANK_STEP_MS;   // our own term (a node that comes back)
    } else if (next - st.term >= R.TERM_BLOCKS) {
      const succ = this.policy.successor(st);
      delay = succ === this.me && !behind ? 0 : this.T.SILENCE_MS + (this._rank(st, succ) + behind) * this.T.RANK_STEP_MS;
    } else {
      delay = this.T.SILENCE_MS + (this._rank(st, st.keeper) + behind) * this.T.RANK_STEP_MS;
    }
    if (t - this.lastBlockAt >= delay) this._keeperStart(delay === 0 ? 'rotation' : 'takeover');
  }

  /** Our place among the candidates other than `skip`: the term's pool in the lot's order, then the other lands. */
  _rank(st, skip) {
    const order = this.policy.order(st.pool, st.seed).filter((l) => l !== skip);
    const i = order.indexOf(this.me);
    if (i >= 0) return i;
    const rest = this.policy.order(this.policy.lands(this.chain.seqs).map((l) => l.land).filter((l) => !st.pool.includes(l) && l !== skip), st.seed);
    return order.length + Math.max(0, rest.indexOf(this.me));
  }

  /**
   * R3: a returner is held (takes over nothing, signs nothing, answers no hello) while it has evidence that
   * the World runs without it, heard in the last EVIDENCE_MS: firm evidence (blocks of another land it ran
   * on its chain, a `notKept` of a land of its chain) for as long as it comes; anything else (rosters,
   * blocks it cannot connect, `busy`, answers of keys its chain does not know: a stranger can send them all)
   * only until BACK_HOLD_MS after the first evidence of this return, however often it comes and from however
   * many keys. After that a returner that still hears only such evidence takes over (a sleeping World always
   * wakes); if the World was real it gets back by the lone keeper's rule or, too far behind, by starting
   * over (its lone blocks do not make it recent).
   */
  _held(t = this.now()) {
    const B = this.back;
    if (!this.returner || !B || B.evidenceAt === null) return false;
    if (B.firmAt !== null && t - B.firmAt < this.T.EVIDENCE_MS) return true;
    return t - B.evidenceAt < this.T.EVIDENCE_MS && t - B.firstEvidenceAt < this.T.BACK_HOLD_MS;
  }

  /** A returning node held by the World it heard: its chain is an old one (no commands are signed on it). */
  _catchingUp() { return this._held(); }

  /** Heartbeats, a transport key to register, claims, resends of commands not in a block yet. */
  _ownPulse(t) {
    const c = this.chain;
    if (this._catchingUp()) return;
    const reg = this._registered(this.me);
    if (reg && !this._tpOk() && t - (this.tpAskedAt || 0) >= this.T.SLOW_RESEND_MS / 3) {
      this.tpAskedAt = t;
      c.submit(this.me, 'join', { name: this.name, tp: this.transport.pub }).catch(() => {});
    }
    if (reg && this._tpOk() && t - (this.beatAt || 0) >= this.T.BEAT_MS) {
      this.beatAt = t;
      c.submit(this.me, 'beat', {}).catch(() => {});
    }
    if (!reg) this._claimPulse(t);
    const mine = c.seqs.get(this.me) || 0;
    for (const [seq, o] of this.out) {
      if (seq <= mine) { this.out.delete(seq); continue; }
      if (c.world.tickCount - o.c.tk >= EXPIRY_TICKS) {
        this.out.delete(seq);
        this.counts.lostCommands++;
        const w = this.calls.get(seq);
        if (w) this._settle(w, callError({ code: 'expired', retryMs: 0, message: 'This call was not applied: no block held it within 60 s of the World\'s time (it expired on the way). Send it again if it is still needed.' }));
        continue;
      }
      if (t >= o.nextAt) {
        if (c.isKeeper) { c.receiveCommand({ c: o.c, s: o.s }); o.nextAt = t + this.T.RESEND_MS; } else this._sendOut(o, t);
      }
    }
  }

  _claimPulse(t) {
    const c = this.chain;
    const p = this.policy.claimProblem(c.world, c.seqs, this.me, { tp: this.transport.pub, name: this.name }, c.world.tickCount);
    if (p) {
      const sp = { code: p.code, why: p.why, nextAt: p.nextAt ?? null, inMs: p.nextAt !== undefined ? Math.max(0, (p.nextAt - c.world.tickCount) * (1000 / HZ)) : null };
      if (!this.spectator || this.spectator.code !== sp.code || this.spectator.nextAt !== sp.nextAt) { this.spectator = sp; this._announceStatus(); } else this.spectator = sp;
      return;
    }
    if (this.spectator && this.spectator.code !== 'claiming') { this.spectator = null; }
    if (!this.autoClaim) return;
    this._claimNow(t);
  }

  _claimNow(t = this.now()) {
    const c = this.chain;
    if (!c || this._registered(this.me)) return Promise.resolve(null);
    // one claim in flight; a new one once it is in a block (and failed) or expired
    const cs = this.claimState;
    if (cs && (c.seqs.get(this.me) || 0) < cs.seq && this.out.has(cs.seq)) return Promise.resolve(null);
    if (cs && t - cs.at < 1000) return Promise.resolve(null);
    const p = c.submit(this.me, 'claim', { name: this.name, tp: this.transport.pub });
    this.claimState = { seq: (c.issued.get(this.me) || 0), at: t };
    this.spectator = { code: 'claiming', why: 'Your claim is on its way to the keeper.', nextAt: null, inMs: null };
    this._announceStatus();
    return p.catch((err) => { this._log(`claim: ${err.message}`); return null; });
  }

  /** The reserve link is kept while keeping (bridge), while looking, or while the World's blocks come only through it. */
  _reservePulse(t) {
    if (!this.links.reserve) return;
    const c = this.chain;
    if (c && c.isKeeper && this.bridgeMode === 'keeper') return;
    if (t - (this.reserveOpenedAt || 0) < this.T.RESERVE_FOLLOW_MS) return;
    if (t - (this.reserveTrafficAt || 0) < this.T.RESERVE_FOLLOW_MS) return;
    this._closeReserve();
  }
  /**
   * A block of the World on a link. The reserve link counts as needed only while the World's blocks
   * reach this node through it and NOT through the primary link (a keeper that bridges publishes every
   * block on the reserve too: counting those would keep every reserve link open for ever).
   */
  _blockTraffic(which) {
    const t = this.now();
    if (which === 'primary') { this.primaryBlockAt = t; return; }
    if (this.chain && t - (this.primaryBlockAt ?? -Infinity) >= this.T.PRIMARY_QUIET_MS) this.reserveTrafficAt = t;
  }
  _closeReserveUnlessNeeded() {
    if (this.now() - (this.reserveTrafficAt || 0) < this.T.RESERVE_FOLLOW_MS) return;
    this._closeReserve();
  }

  // ---------- storage ----------

  /** After a move to another branch: every kept block and the world at the head are written again. */
  _resaveAll() {
    const c = this.chain;
    this.unsaved = c.blocks.slice();
    this.newCheckpoints = c.checkpoints.filter((cp) => cp.height > 0 && cp.snapshot);
    this.headSnap = { text: JSON.stringify(c.world.snapshot()), chain: c.headData() };
    this.savedHeadHeight = null;
  }

  /** Writes the new blocks, checkpoints and the newest world at a block end to the store. */
  async _save(final) {
    if (!this.store || !this.chain || this.storeOff) return;
    const c = this.chain;
    // a follower's world at its head (a final save): written as the head. Not while the world runs ahead
    // of the chain's head (a hand-over whose last block is still being sealed, a frozen keeper's dropped
    // block before the rewind): that world is not the head's, and a restart could not load it
    if (final && !c.isKeeper && c.cutHeight === c.head.height && c.world.tickCount === c.head.tick) this.headSnap = { text: JSON.stringify(c.world.snapshot()), chain: c.headData() };
    // liveAt: when this node last ran a block of the World (wall clock), so that after a restart it knows
    // whether it ran the World a moment ago (_recent)
    const head = this.headSnap && this.headSnap.chain.height !== this.savedHeadHeight ? { ...this.headSnap, first: this.first || null, liveAt: this.liveAt ?? this.restoredLiveAt ?? null } : null;
    const blocks = this.unsaved || [];
    this.unsaved = [];
    const checkpoints = this.newCheckpoints || [];
    this.newCheckpoints = [];
    if (!head && !blocks.length && !checkpoints.length) return;
    // checkpoints older than the chain's base are dropped; blocks are kept as far back as the history
    // this node serves (blocksBelow: the height below its oldest kept block)
    const blocksBelow = Math.min(c.base.height, this.hist.length ? this.hist[0].h - 1 : c.base.height);
    await this.store.commit({ head, blocks, checkpoints, pruneBelow: c.base.height, blocksBelow });
    if (head) this.savedHeadHeight = head.chain.height;
    if (final) await this.store.flush?.();
  }
}

export { WORLD_RULES };
