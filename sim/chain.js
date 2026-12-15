// The chain: the world as a sequence of blocks of signed commands, re-run by every node
// (docs/DESIGN.md "The test phase of the World"; contract: docs/plan/stage2.md "The chain";
// formats: SPEC.md "Chain"). Portable: no Node, no DOM, no wall clock (the caller passes now()).
// Hashes are SHA-256 and signatures Ed25519, both through WebCrypto (globalThis.crypto.subtle,
// present in Node and in browsers).
//
// - Genesis: constants {seed, t0, rules, name}. genesisId() = SHA-256 of their canonical JSON. The
//   site carries seed, t0 and rules (client/site-config.js); `name` says which chain: 'world' for
//   the one World, 'solo:<worldId>' for a world of one browser, so nothing signed for one chain
//   is valid in another.
// - Command: {v, g, land, seq, tk, k, a} signed by the land's key over "erafaber-command:v1\n" +
//   canonical JSON. g binds it to one genesis, seq (strictly increasing per land) stops replays,
//   tk (the tick the signer saw) makes it expire after EXPIRY_TICKS.
// - Block: {v, g, h, prev, from, to, rules, keeper, cmds, state, hash, sig}: ticks [from, to) (at
//   most BLOCK_TICKS = one second of world time), each entry {at, c, s} (a land command applied
//   when the world was at tick `at`, i.e. before tick at+1 ran) or {at, i: {k, a}} (a keeper
//   input), the state digest after `to`, signed by the keeper over "erafaber-block:v1\n" +
//   canonical JSON of the body. hash = SHA-256 of the same text.
// - The state digest commits to the world (snapshot without secrets), the per-land sequence
//   numbers and the rules version: a snapshot whose digest a block names is a valid place to start.
//   A node that computes another digest than the block raises an alarm and stays on the chain
//   (in the test phase the hash is an alarm, not a vote).
// - The World (genesis name 'world') runs with a POLICY (sim/world-chain.js worldPolicy): who may
//   sign a block (the keeper rotation), the World's own commands (claim: a new land by lot; beat: a
//   heartbeat), an end-of-block rule (terms, presence) and the World's chain state, which rides in
//   the sequence map under keys no land key can take. A claim entry carries `d`, the keeper's
//   signature over the claim's signature ("erafaber-draw:v1\n"): the land's plot is drawn from it.
import { CONFIG } from './config.js';
import { canonicalJson } from './world.js';
import { Emitter } from './emitter.js';
import { toHex, fromHex, isPublicKeyHex } from './auth.js';
import { applyLandCommand, applyKeeperInput, LAND_KINDS, KEEPER_KINDS } from './commands.js';
import { RULE_VERSIONS, RULES_DOMAIN, rulesFingerprint, rulesVersion, setRulesVersion, upgradeWorld, versionById, versionEntry } from './rule-versions.js';

export const CHAIN_FORMAT = 1;
export const BLOCK_TICKS = CONFIG.TICK_HZ;            // one block per second of world time
export const EXPIRY_TICKS = 60 * CONFIG.TICK_HZ;      // a command must be included within 60 s of tk
export const SNAPSHOT_EVERY = 600;                    // a checkpoint every 600 blocks (10 min)
export const KEEP_CHECKPOINTS = 3;                    // history kept: the last 3 checkpoints and the blocks after the oldest
export const CLOCK_SKEW_MS = 5000;                    // a block may end this far past now - t0 (clocks differ)
export const MAX_COMMAND_CHARS = 160 * 1024;          // a tool call may carry 128 KiB of arguments
export const MAX_BLOCK_ENTRIES = 4000;
export const MAX_BLOCK_CHARS = 8 * 1024 * 1024;
// What a keeper puts in one block, so that every block it cuts passes checkBlock: land commands
// leave room for keeper inputs and for the block's other fields; one land may not fill a block.
export const KEEPER_INPUT_RESERVE = 256;              // entries kept for keeper inputs (offline)
export const BLOCK_CHARS_BUDGET = MAX_BLOCK_CHARS - 64 * 1024;
export const MAX_LAND_ENTRIES = 300;                  // per land per block (a solo player stays far below: 2 connections x 60 msg/s)
export const MAX_LAND_CHARS = 4 * 1024 * 1024;        // per land per block (20 tool calls of 128 KiB fit)

export const DOMAIN = Object.freeze({
  genesis: 'erafaber-genesis:v1\n',
  anchor: 'erafaber-anchor:v1\n',
  command: 'erafaber-command:v1\n',
  block: 'erafaber-block:v1\n',
  state: 'erafaber-state:v1\n',
  draw: 'erafaber-draw:v1\n',
});

/** What a keeper signs to draw a claim's plot: the claim's own signature, for this genesis. */
export const drawText = (gid, s) => `${DOMAIN.draw}${gid}\n${s}`;

const HEX64 = /^[0-9a-f]{64}$/;
const UNSET = '0'.repeat(64);   // a hash not known yet (a draft's prev and state): same length as a real one
const HEX128 = /^[0-9a-f]{128}$/;
const NAME_RE = /^[\x21-\x7e]{1,80}$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v) => Number.isSafeInteger(v);
const enc = new TextEncoder();
const subtle = () => globalThis.crypto.subtle;
const ED = { name: 'Ed25519' };

// ---------- hashing and signatures ----------

/** SHA-256 of a string (UTF-8) or bytes, as 64 lowercase hex characters. */
export async function sha256Hex(data) {
  const bytes = typeof data === 'string' ? enc.encode(data) : data;
  return toHex(new Uint8Array(await subtle().digest('SHA-256', bytes)));
}

const keyCache = new Map();   // pub -> Promise<CryptoKey> (bounded)
function verifyKey(pub) {
  let k = keyCache.get(pub);
  if (!k) {
    if (keyCache.size > 2000) keyCache.clear();
    k = subtle().importKey('raw', fromHex(pub), ED, false, ['verify']);
    k.catch(() => keyCache.delete(pub));
    keyCache.set(pub, k);
  }
  return k;
}

/** Ed25519 check of `sig` (hex) by `pub` (hex) over the UTF-8 text. Never throws. */
export async function verifySig(pub, sig, text) {
  try {
    if (!isPublicKeyHex(pub) || typeof sig !== 'string' || !HEX128.test(sig)) return false;
    return (await subtle().verify(ED, await verifyKey(pub), fromHex(sig), enc.encode(text))) === true;
  } catch {
    return false;
  }
}

/** A signer from a WebCrypto Ed25519 key pair: { pub, sign(bytes) → hex }. */
export async function keySigner(pair) {
  const pub = toHex(new Uint8Array(await subtle().exportKey('raw', pair.publicKey)));
  return { pub, sign: async (bytes) => toHex(new Uint8Array(await subtle().sign(ED, pair.privateKey, bytes))) };
}

/** JSON data in its canonical form (keys sorted, no undefined, non-finite numbers as null). */
export const normalize = (v) => JSON.parse(canonicalJson(v));

// ---------- genesis ----------

/** Checks genesis constants. → {seed, t0, rules, name}; throws on a malformed one. */
export function checkGenesis(g) {
  if (!isObj(g)) throw new Error('genesis: not an object');
  const { seed, t0, rules, name } = g;
  if (!isInt(seed)) throw new Error('genesis: seed must be an integer');
  if (!isInt(t0) || t0 < 0) throw new Error('genesis: t0 must be milliseconds since 1970');
  if (typeof rules !== 'string' || !HEX64.test(rules)) throw new Error('genesis: rules must be a rules version id');
  if (typeof name !== 'string' || !NAME_RE.test(name)) throw new Error('genesis: bad chain name');
  return { seed, t0, rules, name };
}

export const genesisText = (g) => DOMAIN.genesis + canonicalJson({ v: CHAIN_FORMAT, ...checkGenesis(g) });
/** The id of a chain: SHA-256 of its genesis constants. */
export const genesisId = (g) => sha256Hex(genesisText(g));
/** The genesis of the world of one browser, from the site's constants. */
export const soloGenesis = (site, worldId) => checkGenesis({ ...site, name: `solo:${worldId}` });

/** Id of rules version v with the rule data of the running code (sim/rule-versions.js). */
export const rulesIdOf = (v, fingerprint = rulesFingerprint()) => sha256Hex(`${RULES_DOMAIN}${v}\n${fingerprint}`);

/** The last tick a block may reach at wall-clock time nowMs: real time elapsed since t0. */
export const maxTickAt = (nowMs, t0) => Math.floor(((nowMs - t0) * CONFIG.TICK_HZ) / 1000);

// ---------- commands ----------

export const commandText = (c) => DOMAIN.command + canonicalJson(c);
const COMMAND_KEYS = ['a', 'g', 'k', 'land', 'seq', 'tk', 'v'];

/** Shape of a land command. → null when well formed, else the reason. */
export function commandProblem(c, gid) {
  if (!isObj(c)) return 'not an object';
  const keys = Object.keys(c).sort();
  if (keys.length !== COMMAND_KEYS.length || keys.some((k, i) => k !== COMMAND_KEYS[i])) return 'unexpected fields';
  if (c.v !== CHAIN_FORMAT) return 'unknown command version';
  if (c.g !== gid) return 'command for another genesis';
  if (!isPublicKeyHex(c.land)) return 'bad land key';
  if (!isInt(c.seq) || c.seq < 1) return 'bad sequence number';
  if (!isInt(c.tk) || c.tk < 0) return 'bad tick';
  if (!LAND_KINDS.includes(c.k)) return 'unknown command kind';
  if (!isObj(c.a)) return 'bad arguments';
  if (commandText(c).length > MAX_COMMAND_CHARS) return 'command too big';
  return null;
}

/** Signature check of a land command (shape included). → true when valid for this genesis. */
export async function verifyCommand(c, s, gid) {
  if (commandProblem(c, gid)) return false;
  return verifySig(c.land, s, commandText(c));
}

/** Signs a land command with sign(bytes) → hex. → {c, s} */
export async function signCommand(c, sign) {
  return { c, s: await sign(enc.encode(commandText(c))) };
}

// ---------- blocks ----------

const BLOCK_BODY = ['cmds', 'from', 'g', 'h', 'keeper', 'prev', 'rules', 'state', 'to', 'v'];
export const blockBody = (b) => Object.fromEntries(BLOCK_BODY.map((k) => [k, b[k]]));
export const blockText = (body) => DOMAIN.block + canonicalJson(body);
export const blockHash = (b) => sha256Hex(blockText(blockBody(b)));

/** The state text a block's digest is the hash of: world (no secrets), sequence numbers, rules. */
export function stateText(world, seqs) {
  return DOMAIN.state + canonicalJson({ rules: rulesVersion(world), seq: Object.fromEntries(seqs), world: world.snapshot({ secrets: false }) });
}
export const stateDigest = (world, seqs) => sha256Hex(stateText(world, seqs));

/** The hash block 1 links to when a chain starts from a snapshot instead of the genesis world. */
export const anchorHash = (gid, tick, state) => sha256Hex(DOMAIN.anchor + canonicalJson({ g: gid, state, tick }));

// ---------- rules schedule ----------

/**
 * The schedule of a chain: [{v, height}] sorted by height. The first entry is the version the
 * genesis names, at height 0. The World's later versions come from RULE_VERSIONS (heights.world);
 * a solo chain's from its own `upgrades` (recorded by its keeper).
 */
export function makeSchedule(genesis, upgrades = [], versions = RULE_VERSIONS) {
  const start = versionById(genesis.rules, versions);
  if (!start) throw new Error('the genesis names rules this code does not know');
  const list = [{ v: start.v, height: 0 }];
  const extra = genesis.name === 'world'
    ? versions.filter((e) => e.v > start.v && isInt(e.heights?.world)).map((e) => ({ v: e.v, height: e.heights.world }))
    : upgrades;
  for (const u of [...extra].sort((a, b) => a.height - b.height || a.v - b.v)) {
    const last = list[list.length - 1];
    if (!isInt(u.v) || !isInt(u.height) || u.v <= last.v || u.height < last.height) throw new Error('bad rules schedule');
    list.push({ v: u.v, height: u.height });
  }
  return list;
}
export const versionAtHeight = (schedule, h) => { let v = schedule[0].v; for (const e of schedule) if (e.height <= h) v = e.v; return v; };

// ---------- re-execution ----------

/** Applies one block entry to the world (errors of a command are part of the result: ignored). policy: the World's. */
function applyEntry(world, e, seqs, policy = null) {
  if (e.c) {
    seqs.set(e.c.land, e.c.seq);
    try {
      const a = normalize(e.c.a);
      return { ok: true, result: policy ? policy.applyCommand(world, seqs, e, a) : applyLandCommand(world, e.c.land, e.c.k, a) };
    } catch (err) { return { ok: false, error: err }; }
  }
  try { applyKeeperInput(world, e.i.k, normalize(e.i.a)); } catch { /* deterministic either way */ }
  return { ok: true };
}

/**
 * Tells `onApplied` (a node's listener, ChainNode.onApplied) what a land command entry gave: how a
 * node learns the recorded result of its own commands (sim/world-node.js call()). It only reads: what
 * is applied, and every state, is the same with or without it; its errors are swallowed.
 */
function tell(onApplied, e, r) {
  if (!onApplied || !e.c) return;
  try { onApplied(e, r); } catch { /* a listener never changes the chain */ }
}

/** Runs the ticks of a block on the world, applying its entries at their ticks, then the policy's end of block. */
function runBlock(world, block, seqs, policy = null, onApplied = null) {
  const cmds = block.cmds;
  let i = 0;
  for (let t = block.from; t < block.to; t++) {
    while (i < cmds.length && cmds[i].at === t) { const e = cmds[i++]; tell(onApplied, e, applyEntry(world, e, seqs, policy)); }
    world.tick();
  }
  policy?.endBlock(world, seqs, { h: block.h, keeper: block.keeper, prev: block.prev, from: block.from, to: block.to });
}

// ---------- one chain ----------

/** The distinct lands of `lands` (a Set or a list) that signed at least one command in a branch. */
export function branchActivity(br, lands) {
  const older = lands instanceof Set ? lands : new Set(lands);
  const seen = new Set();
  for (const bl of br) for (const e of bl.cmds || []) if (e.c && older.has(e.c.land)) seen.add(e.c.land);
  return seen.size;
}

/**
 * Picks one of two branches that leave the same block (docs/DESIGN.md "The test phase of the
 * World"). a, b: the blocks after the common block, in height order (a = the branch this node is
 * on). ctx: { nowMs, t0, lands, closeTicks? } where lands = the land keys that existed at the common block.
 * 1. A branch with a block beyond now - t0 (plus CLOCK_SKEW_MS) is out.
 * 2. The branch with commands from more of those lands wins (activity since the fork).
 * 3. Then the higher last tick, then the lower last hash. → 'a' | 'b'
 * rankOf (optional, keeper key → number): when the activity ties, the branch whose first block's
 * keeper ranks lower wins (the World: the keeper's own term first, then the lot's order).
 * closeTicks (default 0: off): when the activity ties and the last ticks differ by at most this,
 * step 3 compares the FIRST blocks of the branches instead (their last tick, then their hash): two
 * live branches compared by each side at a different moment would otherwise each see its own as
 * the longer; their first blocks never change, so both sides reach the same answer (the World's
 * node passes one minute: docs/plan/stage2.md "The World's node").
 */
export function chooseBranch(a, b, { nowMs, t0, lands, skewMs = CLOCK_SKEW_MS, closeTicks = 0, rankOf = null }) {
  const limit = maxTickAt(nowMs + skewMs, t0);
  const valid = (br) => Array.isArray(br) && br.length > 0 && br.every((bl) => isInt(bl.to) && bl.to <= limit);
  const va = valid(a), vb = valid(b);
  if (!vb) return 'a';
  if (!va) return 'b';
  const older = new Set(lands);
  const da = branchActivity(a, older) - branchActivity(b, older);
  if (da !== 0) return da > 0 ? 'a' : 'b';
  if (rankOf) {
    const ra = rankOf(a[0].keeper), rb = rankOf(b[0].keeper);
    if (ra !== rb) return ra < rb ? 'a' : 'b';
  }
  let x = a[a.length - 1], y = b[b.length - 1];
  if (closeTicks > 0 && Math.abs(x.to - y.to) <= closeTicks) { x = a[0]; y = b[0]; }
  if (x.to !== y.to) return x.to > y.to ? 'a' : 'b';
  return x.hash <= y.hash ? 'a' : 'b';
}

/** A saved snapshot (JSON text) without the players' AI secrets and old tokens (for exports). */
export function withoutSecrets(text) {
  if (typeof text !== 'string') return text ?? null;
  const data = JSON.parse(text);
  for (const p of Array.isArray(data.players) ? data.players : []) { delete p.aiSecret; delete p.legacyToken; }
  return JSON.stringify(data);
}

// ---------- the node ----------

/**
 * A node of a chain: keeper (orders commands into blocks) or follower (re-runs blocks).
 * Events: 'block' ({block, snapshot}) once a block is sealed or accepted (snapshot: the world at
 * its end when one was asked for: {text, seqs, rules}); 'alarm' ({height, expected, got, why});
 * 'reorg' ({forkHeight, discardedTicks, discardedBlocks}); 'outgoing' ({c, s}) a command for the
 * keeper when this node is not the keeper; 'error' (Error) a block could not be sealed.
 */
export class ChainNode extends Emitter {
  /**
   * Use ChainNode.create(). Options:
   *  world        the World, at `head` (a fresh world at tick 0 for a new chain)
   *  genesis      {seed, t0, rules, name}
   *  keeper       {pub, sign(bytes) → Promise<hex>} when this node orders blocks, else null
   *  landSigner   (pub, bytes) → Promise<hex>: signs this node's own land commands
   *  keeperOk     (pub, height) → bool: who may sign block `height` (default: pub in `keepers`)
   *  keepers      the keys allowed by the default keeperOk
   *  upgrades     [{v, height}] rules switches of a solo chain (see makeSchedule)
   *  makeWorld    () → a World like `world` at genesis (for re-runs: reorg)
   *  now          () → wall-clock ms (blocks may not claim ticks beyond now - t0); null: no check
   *  policy       the World's rules (sim/world-chain.js worldPolicy()); only with the World's genesis
   *  base, head, blocks, checkpoints: a restored chain (see restore data in SPEC.md "Chain")
   */
  static async create(opts) {
    const node = new ChainNode(opts);
    await node._init(opts);
    return node;
  }

  constructor({ world, genesis, keeper = null, landSigner = null, keeperOk = null, keepers = [], upgrades = [], makeWorld = null, now = null, versions = RULE_VERSIONS, policy = null }) {
    super();
    this.world = world;
    this.genesis = checkGenesis(genesis);
    this.versions = versions;
    this.upgrades = upgrades.map((u) => ({ v: u.v, height: u.height }));
    this.schedule = makeSchedule(this.genesis, this.upgrades, versions);
    this.keeper = keeper;
    this.landSigner = landSigner;
    this.keepers = new Set(keepers);
    if (keeper) this.keepers.add(keeper.pub);
    // the World's rules (sim/world-chain.js); null for a solo chain
    if (policy && this.genesis.name !== 'world') throw new Error('a chain policy is for the World only');
    this.policy = policy;
    // keeperOk(pub, height, seqs): seqs = the chain state at the end of block height-1
    this.keeperOk = keeperOk || (policy ? (pub, h, seqs) => policy.keeperOk(pub, h, seqs) : (pub) => this.keepers.has(pub));
    this.makeWorld = makeWorld;
    this.now = now;
    this.seqs = new Map();       // land -> last sequence number applied (chain state, in the digest)
    this.issued = new Map();     // land -> last sequence number this node signed
    this.blocks = [];            // kept blocks, base.height+1 .. head.height
    this.checkpoints = [];       // [{height, hash, tick, state, seqs, rules, snapshot}] oldest = base
    this.alarms = [];
    this._inbox = [];            // verified commands from outside, applied at the next tick (keeper)
    this._inboxLands = new Map(); // land -> commands of it in _inbox
    this._local = Promise.resolve();
    this._unsealed = [];         // cut blocks waiting for their hashes and signature (keeper)
    this._sealing = null;
    this._followQ = Promise.resolve();
    this._epoch = 0;             // bumped by a reorg: work started before it is dropped
    this.wantSnapshot = false;   // capture the world at the end of the next block cut (then reset)
    // (entry, {ok, result | error}) after each land command entry this node applies, as keeper or
    // when it re-runs a block: a node's own commands' recorded results (sim/world-node.js call()).
    // Read only: nothing it does reaches the chain.
    this.onApplied = null;
    this.onSigned = null;        // ({c, s}): one of this node's own commands (submit) is signed, before it is sent or applied
  }

  async _init({ base = null, head = null, blocks = [], checkpoints = [], pending = null }) {
    this.gid = await genesisId(this.genesis);
    const w = this.world;
    if (!base) {
      // a new chain from the genesis world
      if (w.tickCount !== 0 || w.players.size !== 0) throw new Error('a new chain needs a fresh world');
      if (w.seed !== this.genesis.seed) throw new Error('the world was not made from the genesis seed');
      setRulesVersion(w, this.schedule[0].v);
      const state = await stateDigest(w, this.seqs);
      base = { height: 0, hash: this.gid, tick: 0, state, seqs: {}, rules: this.schedule[0].v, snapshot: null };
      head = base;
    } else if (!head) {
      head = base;
    }
    this.checkpoints = [base, ...checkpoints.filter((c) => c.height > base.height && c.height <= head.height)].map((c) => ({ ...c }));
    this.blocks = blocks.filter((b) => b.h > base.height && b.h <= head.height).sort((x, y) => x.h - y.h);
    this.head = { height: head.height, hash: head.hash, tick: head.tick, state: head.state };
    this.seqs = new Map(Object.entries(head.seqs || {}));
    setRulesVersion(w, head.rules);
    // a World node saves only worlds at the end of a sealed block (sim/world-node.js)
    if (pending && pending.length && this.policy) throw new Error('a World chain does not restore unsealed blocks');
    if (pending && pending.length) await this._sealPending(pending);
    if (w.tickCount !== this.head.tick) throw new Error('the world is not at the head of its chain');
    const got = await stateDigest(w, this.seqs);
    if (got !== this.head.state) this._alarm({ height: this.head.height, expected: this.head.state, got, why: 'the saved world does not match its chain' });
    this.cutHeight = this.head.height;
    this.open = this._newOpen();
    this._beginBlock(this.cutHeight + 1);
  }

  /**
   * Blocks not sealed when the world was saved (saveState()): sealed now with this node's keeper
   * key, so the world, saved at the end of the last one, is at the head. The saved head carries the
   * chain state at the head; each draft's command sequence numbers and rules version follow it.
   * The last draft (the open block of the save) has no state text: it is computed here from the
   * loaded world, after the tick it may still need (a command recorded at the saved tick is applied
   * before the next tick runs, so its block ends after that tick: saveState). Every draft passes the
   * form checks a follower applies before anything runs, and every sealed block the full checkBlock:
   * an invalid draft is refused (throws), never signed.
   */
  async _sealPending(drafts) {
    if (!this.keeper) throw new Error('only a keeper can seal pending blocks');
    const w = this.world, saved = w.tickCount;
    const refuse = (why) => { throw new Error(`the pending blocks of the save are invalid: ${why}`); };
    for (let i = 0; i < drafts.length; i++) {
      const d = drafts[i];
      const last = i === drafts.length - 1;
      if (!isObj(d) || !Array.isArray(d.cmds)) refuse('not a draft');
      const open = last && d.stateText === null;
      if (!open && typeof d.stateText !== 'string') refuse('no state');
      // the loaded world is at the end of the last draft, or one tick before it when that draft's
      // last entry was recorded at the saved tick (entries after the saved tick were never applied)
      if (last && !(open ? d.to >= saved && d.to <= saved + 1 && d.cmds.every((e) => isObj(e) && e.at <= saved) : d.to === saved)) refuse('they do not end at the saved world');
      const seqs0 = new Map(this.seqs);
      const draft = { h: d.h, from: d.from, to: d.to, rules: d.rules, keeper: this.keeper.pub, cmds: d.cmds };
      const problem = this._draftProblem(draft, this.head, seqs0, { clock: true });
      if (problem) refuse(`block ${d.h}: ${problem}`);
      for (const e of d.cmds) if (e.c) this.seqs.set(e.c.land, e.c.seq);
      setRulesVersion(w, d.rules);   // its switch already ran on the saved world
      if (open) while (w.tickCount < d.to) w.tick();
      let snapshot = d.checkpoint && d.snapshot ? d.snapshot : null;
      if (last && d.checkpoint && !snapshot) snapshot = { text: JSON.stringify(w.snapshot()), seqs: Object.fromEntries(this.seqs), rules: rulesVersion(w) };
      const block = await this._seal({ ...draft, stateText: open ? stateText(w, this.seqs) : d.stateText, signer: this.keeper });
      const error = await this.checkBlock(block, { seqs: seqs0 });
      if (error) refuse(`block ${d.h}: ${error}`);
      this._accept(block, snapshot, !!snapshot);
    }
  }

  /**
   * What a save made right now holds, without cutting, hashing or signing anything (a closing
   * tab has no time for that): the chain state at the head (sequence numbers and rules version of
   * the last sealed block), and the blocks not sealed yet as drafts, the open block last whenever
   * anything happened in it (ticks, entries, its rules switch). The open block's draft ends at the
   * world's tick, or one tick later when its last entry was recorded at the current tick (applied
   * before the next tick runs, so its block holds that tick: every entry has at < to); its state
   * text is left to the start-up that loads the snapshot, which runs that tick first
   * (_sealPending). The draft passes the form checks of a follower (_draftProblem), as every block
   * cut() makes does. → {head, pending} (pending null when the world is at the head).
   */
  saveState() {
    const w = this.world, o = this.open;
    const pending = this.pendingDrafts();
    const first = this._unsealed.find((d) => d.epoch === this._epoch);
    const atHead = first ? first.seqs0 : o.seqs;
    if (w.tickCount > o.from || o.entries.length || rulesVersion(w) !== this.versionAt(this.cutHeight)) {
      const h = this.cutHeight + 1;
      const lastAt = o.entries.length ? o.entries[o.entries.length - 1].at : -1;
      const d = { h, from: o.from, to: Math.max(w.tickCount, lastAt + 1, o.from + 1), rules: rulesVersion(w), cmds: o.entries.slice(), stateText: null, checkpoint: h % SNAPSHOT_EVERY === 0, snapshot: null };
      const problem = this._draftProblem({ ...d, keeper: this.keeper?.pub }, { height: this.cutHeight, hash: UNSET, tick: o.from }, o.seqs, { clock: true });
      if (problem) throw new Error(`the open block cannot be saved: ${problem}`);
      pending.push(d);
    }
    return { head: { ...this.head, seqs: Object.fromEntries(atHead), rules: this.versionAt(this.head.height) }, pending: pending.length ? pending : null };
  }

  /**
   * The blocks cut and not sealed yet, in a form that can be stored (no keys): what a save made
   * before they are sealed writes next to the world at the end of the last one (see _sealPending).
   */
  pendingDrafts() {
    return this._unsealed.filter((d) => d.epoch === this._epoch).map((d) => ({
      h: d.h, from: d.from, to: d.to, rules: d.rules, cmds: d.cmds, stateText: d.stateText,
      checkpoint: d.checkpoint, snapshot: d.checkpoint ? d.snapshot : null,
    }));
  }

  /** A new open block at the world's tick, with the keeper's budget counters and the sequence numbers at its start. */
  _newOpen() {
    return { from: this.world.tickCount, entries: [], chars: 0, lands: new Map(), seqs: new Map(this.seqs) };
  }

  /** A chain that starts from a world loaded from an old save (no blocks before it). → base */
  static async anchorFrom(world, genesis, versions = RULE_VERSIONS) {
    const g = checkGenesis(genesis);
    const gid = await genesisId(g);
    const start = makeSchedule(g, [], versions)[0].v;
    setRulesVersion(world, start);
    const state = await stateDigest(world, new Map());
    return { height: 0, hash: await anchorHash(gid, world.tickCount, state), tick: world.tickCount, state, seqs: {}, rules: start, snapshot: JSON.stringify(world.snapshot()) };
  }

  // ---------- reading ----------

  get height() { return this.head.height; }
  get isKeeper() { return !!this.keeper; }
  versionAt(h) { return versionAtHeight(this.schedule, h); }
  /** The last tick a block may reach now (Infinity without a clock). */
  maxTick() { return this.now ? maxTickAt(this.now(), this.genesis.t0) : Infinity; }
  get base() { return this.checkpoints[0]; }

  /** Everything another node needs to re-run the kept part of the chain (SPEC.md "Chain"). */
  exportChain() {
    const b = this.base;
    return {
      format: 'erafaber-chain', v: CHAIN_FORMAT, genesis: { ...this.genesis }, id: this.gid,
      keepers: [...this.keepers], upgrades: this.upgrades.map((u) => ({ ...u })),
      base: { height: b.height, hash: b.hash, tick: b.tick, state: b.state, seqs: { ...b.seqs }, rules: b.rules, snapshot: withoutSecrets(b.snapshot) },
      blocks: this.blocks.slice(),
    };
  }

  /** The chain state at the head, saved next to a snapshot of the world. */
  headData() {
    return { ...this.head, seqs: Object.fromEntries(this.seqs), rules: rulesVersion(this.world) };
  }

  // ---------- roles ----------

  /**
   * Becomes the keeper (keeper = {pub, sign}) or a follower (null). A keeper that hands over
   * first cuts its open block (it is still sealed with its key: await sealed()); a new keeper
   * continues from the head. Throws if the open block holds commands recorded at the current tick
   * (run a tick first): their block must hold the tick after them (see cut).
   */
  setKeeper(keeper) {
    if (this.keeper) {
      this.cut();
      if (this.open.entries.length) throw new Error('the open block has commands at this tick: run a tick first');
    }
    this.keeper = keeper || null;
    if (keeper) this.keepers.add(keeper.pub);
    this._inbox = [];
    this._inboxLands = new Map();
    this.open = this._newOpen();
  }

  /** Records a rules switch of a solo chain at the next block (its keeper runs newer code). */
  scheduleUpgrade(v) {
    if (this.genesis.name === 'world') throw new Error('the World switches rules at the heights in sim/rule-versions.js');
    if (!versionEntry(v, this.versions)) throw new Error(`unknown rules version ${v}`);
    if (v <= this.versionAt(Infinity)) return false;
    // a switch happens before the first tick and command of a block: the next one if the open
    // block is still empty, else the one after it
    const empty = this.world.tickCount === this.open.from && this.open.entries.length === 0;
    const height = this.cutHeight + (empty ? 1 : 2);
    this.upgrades.push({ v, height });
    this.schedule = makeSchedule(this.genesis, this.upgrades, this.versions);
    if (empty) this._beginBlock(height);
    return true;
  }

  /** Runs the rules switch due at the start of block h (before its first command). */
  _beginBlock(h) {
    const v = this.versionAt(h);
    if (v !== rulesVersion(this.world)) upgradeWorld(this.world, v, this.versions);
  }

  // ---------- commands ----------

  /**
   * A command of a land whose key this node holds (landSigner). Keeper: signed, then applied at
   * the current tick (no added delay) and recorded with it; → the result (the player for a join),
   * or rejects with the command's Error. Not the keeper: signed and emitted as 'outgoing' for the
   * keeper; → {sent: true}.
   */
  submit(pub, k, a) {
    if (!this.landSigner) return Promise.reject(new Error('This node cannot sign commands.'));
    const seq = Math.max(this.issued.get(pub) || 0, this.seqs.get(pub) || 0) + 1;
    this.issued.set(pub, seq);
    const c = { v: CHAIN_FORMAT, g: this.gid, land: pub, seq, tk: this.world.tickCount, k, a: normalize(a ?? {}) };
    const problem = commandProblem(c, this.gid);
    if (problem) return Promise.reject(new Error(problem === 'command too big' ? 'The command is too big.' : 'Invalid command.'));
    const signed = this.landSigner(pub, enc.encode(commandText(c)));
    const epoch = this._epoch;
    // applied in the order submitted (sequence numbers), each as soon as its signature is ready
    const p = this._local.then(() => signed).then(async (s) => {
      if (epoch !== this._epoch) throw new Error('The world moved to another branch; send it again.');
      // the node learns the signature of its own command before it is sent or applied (onSigned)
      if (this.onSigned) { try { this.onSigned({ c, s }); } catch { /* a listener never changes the chain */ } }
      if (!this.keeper) { this.emit('outgoing', { c, s }); return { sent: true }; }
      // a World keeper's own claim (the founder's): its draw signature first
      const d = this.policy && k === 'claim' ? await this.keeper.sign(enc.encode(drawText(this.gid, s))) : undefined;
      if (epoch !== this._epoch) throw new Error('The world moved to another branch; send it again.');
      if (!this.keeper) { this.emit('outgoing', { c, s }); return { sent: true }; }
      return this._applyRecorded({ c, s, d });
    });
    this._local = p.catch(() => {});
    return p;
  }

  /**
   * Whether a land command of `size` characters still fits in the open block (MAX_BLOCK_ENTRIES
   * and MAX_BLOCK_CHARS, minus room for keeper inputs and the other fields; MAX_LAND_ENTRIES and
   * MAX_LAND_CHARS per land). → null, or 'block' (the block is full) or 'land' (this land's share is).
   */
  _budget(land, size) {
    const o = this.open;
    if (o.entries.length >= MAX_BLOCK_ENTRIES - KEEPER_INPUT_RESERVE || o.chars + size > BLOCK_CHARS_BUDGET) return 'block';
    const l = o.lands.get(land);
    if (l && (l.n >= MAX_LAND_ENTRIES || l.chars + size > MAX_LAND_CHARS)) return 'land';
    return null;
  }

  /** Applies a signed land command at the current tick and records it in the open block. */
  _applyRecorded(e) {
    const { c } = e;
    if (c.seq <= (this.seqs.get(c.land) || 0)) throw new Error('This command was already applied.');
    if (this.world.tickCount - c.tk >= EXPIRY_TICKS) throw new Error('The command expired.');
    const entry = e.d ? { at: this.world.tickCount, c, s: e.s, d: e.d } : { at: this.world.tickCount, c, s: e.s };
    const size = canonicalJson(entry).length + 1;
    if (this._budget(c.land, size)) throw Object.assign(new Error('The world is busy this second; try again.'), { full: true });
    const o = this.open;
    o.chars += size;
    const l = o.lands.get(c.land) || { n: 0, chars: 0 };
    l.n++; l.chars += size;
    o.lands.set(c.land, l);
    o.entries.push(entry);
    const r = applyEntry(this.world, entry, this.seqs, this.policy);
    tell(this.onApplied, entry, r);
    if (!r.ok) throw r.error;
    return r.result;
  }

  /** A keeper input (no land signs it; the block signature covers it): offline {id}. */
  input(k, a) {
    if (!this.keeper) throw new Error('only the keeper records keeper inputs');
    if (!KEEPER_KINDS.includes(k)) throw new Error('unknown keeper input');
    const entry = { at: this.world.tickCount, i: { k, a: normalize(a) } };
    if (this.open.entries.length >= MAX_BLOCK_ENTRIES) throw new Error('the open block is full');
    this.open.chars += canonicalJson(entry).length + 1;
    this.open.entries.push(entry);
    applyEntry(this.world, entry, this.seqs, this.policy);
  }

  /**
   * A signed command from outside (another node's land). Keeper: checked, then applied at the
   * start of the next tick. → true when accepted for inclusion.
   */
  async receiveCommand(msg) {
    if (!isObj(msg) || !this.keeper) return false;
    const { c, s } = msg;
    // waiting commands are bounded: in all, and per land (one land cannot crowd out the others)
    if (this._inbox.length >= MAX_BLOCK_ENTRIES) return false;
    if (!isObj(c) || (this._inboxLands.get(c.land) || 0) >= MAX_LAND_ENTRIES) return false;
    if (!(await verifyCommand(c, s, this.gid))) return false;
    // a World claim gets the keeper's draw signature now (the plot is drawn from it when applied)
    const keeper = this.keeper;
    const d = this.policy && c.k === 'claim' && keeper ? await keeper.sign(enc.encode(drawText(this.gid, s))) : undefined;
    if (!this.keeper || this.keeper !== keeper || this._inbox.length >= MAX_BLOCK_ENTRIES || (this._inboxLands.get(c.land) || 0) >= MAX_LAND_ENTRIES) return false;
    this._inbox.push(d ? { c, s, d } : { c, s });
    this._inboxLands.set(c.land, (this._inboxLands.get(c.land) || 0) + 1);
    return true;
  }

  /**
   * Applies the commands from outside at the start of a tick, as many as the open block can hold;
   * the rest wait for a later tick (the next block once this one is full), in sequence order.
   */
  _drainInbox() {
    const list = this._inbox;
    this._inbox = [];
    this._inboxLands = new Map();
    list.sort((x, y) => (x.c.land < y.c.land ? -1 : x.c.land > y.c.land ? 1 : x.c.seq - y.c.seq));
    const later = [];
    const deferred = new Set();   // lands whose next command waits: their later ones wait too
    let full = false;
    for (const e of list) {
      if (e.c.seq <= (this.seqs.get(e.c.land) || 0)) continue;   // a replay or a duplicate
      // a command from the future (tk beyond this tick) or too old would make the block invalid
      if (e.c.tk > this.world.tickCount || this.world.tickCount - e.c.tk >= EXPIRY_TICKS) continue;
      if (full || deferred.has(e.c.land)) { later.push(e); continue; }
      try { this._applyRecorded(e); } catch (err) {
        if (!err?.full) continue;   // recorded; the error is the land's
        later.push(e);
        deferred.add(e.c.land);
        if (this._budget(e.c.land, 0) === 'block') full = true;
      }
    }
    for (const e of later) {
      this._inbox.push(e);
      this._inboxLands.set(e.c.land, (this._inboxLands.get(e.c.land) || 0) + 1);
    }
  }

  // ---------- keeper: ticks and blocks ----------

  /**
   * Keeper: one tick (commands from outside first). Cuts a block at every whole second of world
   * time (tick multiple of BLOCK_TICKS), so a block never holds more than BLOCK_TICKS ticks.
   */
  step() {
    if (!this.keeper) throw new Error('only the keeper advances the chain');
    this._drainInbox();
    this.world.tick();
    const t = this.world.tickCount;
    if (t % BLOCK_TICKS === 0 || t - this.open.from >= BLOCK_TICKS) this.cut();
  }

  /**
   * Keeper: closes the open block now (if at least one tick ran in it) and seals it in the
   * background. snapshot: also capture the world at its end ('block' event). → a Promise of the
   * sealed block, or null when there was nothing to cut. Not now (null) either when an entry was
   * recorded at the current tick: it is applied before the next tick runs, so its block ends after
   * that tick (the next step() cuts it). The draft passes the form checks of a follower
   * (_draftProblem) before it is kept; the clock is reported as an alarm, its tick having run.
   */
  cut({ snapshot = false } = {}) {
    const w = this.world, o = this.open;
    if (!this.keeper || w.tickCount === o.from) return null;   // nothing to cut (callers: await sealed())
    if (o.entries.length && o.entries[o.entries.length - 1].at >= w.tickCount) return null;
    const h = this.cutHeight + 1;
    // the World's end of block needs the hash of the block before (a new term's seed): a World
    // keeper waits for every block it cut to be sealed before it runs the tick that cuts the next
    if (this.policy) {
      if (this.cutHeight !== this.head.height) throw new Error('a World keeper cuts a block only once the one before is sealed');
      this.policy.endBlock(w, this.seqs, { h, keeper: this.keeper.pub, prev: this.head.hash, from: o.from, to: w.tickCount });
    }
    const checkpoint = h % SNAPSHOT_EVERY === 0;
    snapshot = snapshot || this.wantSnapshot;
    this.wantSnapshot = false;
    const draft = {
      h, from: o.from, to: w.tickCount, rules: rulesVersion(w), keeper: this.keeper.pub, signer: this.keeper, cmds: o.entries,
      stateText: stateText(w, this.seqs), epoch: this._epoch, seqs0: o.seqs,
      snapshot: snapshot || checkpoint ? { text: JSON.stringify(w.snapshot()), seqs: Object.fromEntries(this.seqs), rules: rulesVersion(w) } : null,
      checkpoint,
    };
    const problem = this._draftProblem(draft, { height: this.cutHeight, hash: UNSET, tick: o.from }, o.seqs, { clock: false });
    if (problem) throw new Error(`the keeper would cut an invalid block ${h}: ${problem}`);
    if (draft.to > this.maxTick()) this._alarm({ height: h, why: 'this block ends beyond the real time since the start of the world' });
    this.cutHeight = h;
    this.open = this._newOpen();
    this._beginBlock(h + 1);
    this._unsealed.push(draft);
    return this._sealAll().then(() => draft.block || null);
  }

  /** Resolves once every block cut so far is sealed (or failed). */
  sealed() { return this._sealing || Promise.resolve(); }

  _sealAll() {
    if (!this._sealing) {
      this._sealing = (async () => {
        try {
          while (this._unsealed.length) {
            const d = this._unsealed[0];
            if (d.epoch !== this._epoch) { this._unsealed.shift(); continue; }
            let block;
            try { block = await this._seal(d); } catch (err) { this.emit('error', err); return; }   // retried at the next cut
            const i = this._unsealed.indexOf(d);   // by identity: a reorg may have replaced the list meanwhile
            if (i >= 0) this._unsealed.splice(i, 1);
            if (d.epoch !== this._epoch) continue;
            d.block = block;
            this._accept(block, d.snapshot, d.checkpoint);
          }
        } finally { this._sealing = null; }
      })();
    }
    return this._sealing;
  }

  async _seal(d) {
    const state = await sha256Hex(d.stateText);
    const body = { v: CHAIN_FORMAT, g: this.gid, h: d.h, prev: this.head.hash, from: d.from, to: d.to, rules: d.rules, keeper: d.keeper, cmds: d.cmds, state };
    const text = blockText(body);
    const hash = await sha256Hex(text);
    const sig = await d.signer.sign(enc.encode(text));
    return { ...body, hash, sig };
  }

  /** A sealed or verified block becomes the head; checkpoints and pruning. */
  _accept(block, snapshot, checkpoint) {
    this.blocks.push(block);
    this.head = { height: block.h, hash: block.hash, tick: block.to, state: block.state };
    if (checkpoint && snapshot) {
      this.checkpoints.push({ ...this.head, seqs: snapshot.seqs, rules: snapshot.rules, snapshot: snapshot.text });
      while (this.checkpoints.length > KEEP_CHECKPOINTS) this.checkpoints.shift();
      const keepFrom = this.checkpoints[0].height;
      const drop = this.blocks.findIndex((b) => b.h > keepFrom);
      if (drop > 0) this.blocks.splice(0, drop);
      else if (drop < 0) this.blocks = [];
    }
    this.emit('block', { block, snapshot, checkpoint: checkpoint && snapshot ? this.checkpoints[this.checkpoints.length - 1] : null });
  }

  _alarm(a) {
    this.alarms.push(a);
    if (this.alarms.length > 100) this.alarms.shift();
    this.emit('alarm', a);
  }

  // ---------- follower: blocks from the keeper ----------

  /**
   * The checks of a block that need no hashing and no signature: form, height, link, ticks, rules
   * version, keeper, clock (unless clock is false), entries (ticks, shapes, sequence numbers after
   * `seqs`, expiry) and size. One function for every block a follower accepts (checkBlock) and every
   * block or draft a keeper makes (cut, saveState, _sealPending: _draftProblem), so a keeper never
   * makes what its followers refuse. → {error} or {text} (the block text, for the hash).
   */
  _form(b, { head = this.head, seqs = this.seqs, clock = true } = {}) {
    const fail = (error) => ({ error });
    if (!isObj(b)) return fail('not a block');
    for (const k of Object.keys(b)) if (!BLOCK_BODY.includes(k) && k !== 'hash' && k !== 'sig') return fail('unexpected fields');
    if (b.v !== CHAIN_FORMAT) return fail('unknown block version');
    if (b.g !== this.gid) return fail('block of another genesis');
    if (b.h !== head.height + 1) return fail('wrong height');
    if (b.prev !== head.hash) return fail('does not follow the head');
    if (b.from !== head.tick || !isInt(b.to) || b.to <= b.from || b.to - b.from > BLOCK_TICKS) return fail('bad tick range');
    if (b.rules !== this.versionAt(b.h)) return fail(versionEntry(b.rules, this.versions) ? 'wrong rules version' : `needs rules version ${b.rules}: update the game`);
    if (!isPublicKeyHex(b.keeper) || !this.keeperOk(b.keeper, b.h, seqs)) return fail('not signed by a keeper');
    if (typeof b.state !== 'string' || !HEX64.test(b.state)) return fail('bad state hash');
    if (clock && this.now && b.to > maxTickAt(this.now() + CLOCK_SKEW_MS, this.genesis.t0)) return fail('claims ticks beyond the real time since the start');
    if (!Array.isArray(b.cmds) || b.cmds.length > MAX_BLOCK_ENTRIES) return fail('bad commands');
    const seen = new Map(seqs);
    let at = b.from;
    for (const e of b.cmds) {
      if (!isObj(e) || !isInt(e.at) || e.at < at || e.at >= b.to) return fail('bad command tick');
      at = e.at;
      if (e.c !== undefined) {
        // a World claim carries the keeper's draw signature `d`
        const claim = !!this.policy && isObj(e.c) && e.c.k === 'claim';
        if (Object.keys(e).some((k) => !(k === 'at' || k === 'c' || k === 's' || (claim && k === 'd')))) return fail('bad entry');
        if (claim && (typeof e.d !== 'string' || !HEX128.test(e.d))) return fail('a claim without its draw');
        const p = commandProblem(e.c, this.gid);
        if (p) return fail(`bad command: ${p}`);
        if (e.c.seq <= (seen.get(e.c.land) || 0)) return fail('replayed command');
        if (e.at < e.c.tk || e.at - e.c.tk >= EXPIRY_TICKS) return fail('expired command');
        seen.set(e.c.land, e.c.seq);
      } else {
        if (Object.keys(e).some((k) => !['at', 'i'].includes(k))) return fail('bad entry');
        if (!isObj(e.i) || !KEEPER_KINDS.includes(e.i.k) || !isObj(e.i.a)) return fail('bad keeper input');
      }
    }
    const text = blockText(blockBody(b));
    if (text.length > MAX_BLOCK_CHARS) return fail('block too big');
    return { text };
  }

  /**
   * _form for a block a keeper is making (d: {h, from, to, rules, keeper, cmds}) whose link and
   * state hash may not be known yet. head: {height, hash, tick} it follows (hash UNSET when that
   * block is not sealed yet); seqs: the sequence numbers at its start. → null or the reason.
   */
  _draftProblem(d, head, seqs, { clock = true } = {}) {
    const body = { v: CHAIN_FORMAT, g: this.gid, h: d.h, prev: head.hash, from: d.from, to: d.to, rules: d.rules, keeper: d.keeper, cmds: d.cmds, state: UNSET };
    return this._form(body, { head, seqs, clock }).error || null;
  }

  /**
   * Checks a block against the head: form, height, link, ticks, rules version, keeper, clock,
   * every signature and sequence number. → null when valid, else the reason. Does not run it.
   */
  async checkBlock(b, { head = this.head, seqs = this.seqs } = {}) {
    const { error, text } = this._form(b, { head, seqs });
    if (error) return error;
    if (b.hash !== undefined && b.hash !== (await sha256Hex(text))) return 'wrong hash';
    if (!(await verifySig(b.keeper, b.sig, text))) return 'bad keeper signature';
    const sigs = await Promise.all(b.cmds.filter((e) => e.c).map((e) => verifySig(e.c.land, e.s, commandText(e.c))));
    if (sigs.some((ok) => !ok)) return 'bad command signature';
    const draws = await Promise.all(b.cmds.filter((e) => e.d !== undefined).map((e) => verifySig(b.keeper, e.d, drawText(this.gid, e.s))));
    if (draws.some((ok) => !ok)) return 'bad draw signature';
    return null;
  }

  /**
   * Follower: a block from the keeper. Rejected (→ {ok: false, error}) when its form or a
   * signature is wrong; otherwise run, and when the state digest differs from the block's, an
   * alarm is raised and the node stays on the chain (→ {ok: true, alarm}).
   */
  receiveBlock(b) {
    const p = this._followQ.then(async () => {
      if (this.keeper) return { ok: false, error: 'this node is the keeper' };
      const epoch = this._epoch;
      const error = await this.checkBlock(b);
      if (error) return { ok: false, error };
      const block = { ...blockBody(b), hash: b.hash ?? await blockHash(b), sig: b.sig };
      // while the checks ran, this node may have become the keeper (and ticked) or moved to
      // another branch: the block must still follow the head and the world must be at its start
      if (epoch !== this._epoch) return { ok: false, error: 'the chain moved' };
      if (this.keeper) return { ok: false, error: 'this node is the keeper' };
      if (b.prev !== this.head.hash || b.h !== this.head.height + 1 || this.world.tickCount !== b.from || this.open.entries.length) {
        return { ok: false, error: 'the chain moved' };
      }
      const r = await this._runVerified(block);
      return { ok: true, alarm: r.alarm || null };
    });
    this._followQ = p.catch(() => {});
    return p;
  }

  async _runVerified(block) {
    this._beginBlock(block.h);
    runBlock(this.world, block, this.seqs, this.policy, this.onApplied);
    const text = stateText(this.world, this.seqs);
    const checkpoint = block.h % SNAPSHOT_EVERY === 0;
    const snapshot = checkpoint ? { text: JSON.stringify(this.world.snapshot()), seqs: Object.fromEntries(this.seqs), rules: rulesVersion(this.world) } : null;
    this.cutHeight = block.h;
    this.open = this._newOpen();
    this._accept(block, snapshot, checkpoint);
    this._beginBlock(block.h + 1);
    const got = await sha256Hex(text);
    let alarm = null;
    if (got !== block.state) {
      alarm = { height: block.h, expected: block.state, got, why: 'this node computed another world state than the keeper' };
      this._alarm(alarm);
    }
    return { alarm };
  }

  // ---------- one chain: moving to another branch ----------

  /**
   * Moves this node to another branch that leaves block `forkHeight` (kept by this node): the
   * world is re-run from the newest checkpoint at or before the fork, through this node's own
   * blocks up to the fork, then through the branch (each block checked as a follower would).
   * The blocks of this node after the fork and its open block are discarded ('reorg' event).
   * onBlock (optional): (block, seqs) after each block of the branch is re-run (seqs: the sequence
   * map at its end; the World's node keeps its chain state per block from it). onApplied (optional):
   * as ChainNode.onApplied, for the entries of the branch's blocks as they are re-run (also when the
   * move then fails: the caller keeps what it heard until it succeeded).
   * → {ok, error?, discardedTicks, alarms}
   */
  async adoptBranch(forkHeight, branch, { onBlock = null, onApplied = null } = {}) {
    if (!this.makeWorld) return { ok: false, error: 'no world factory' };
    const cp = [...this.checkpoints].reverse().find((c) => c.height <= forkHeight);
    if (!cp || forkHeight > this.head.height) return { ok: false, error: 'the fork is not in the kept chain' };
    // a scratch node at the checkpoint
    const world = this.makeWorld();
    if (cp.snapshot) world.loadState(JSON.parse(cp.snapshot));
    const scratch = new ChainNode({ world, genesis: this.genesis, keeperOk: this.keeperOk, keepers: [...this.keepers], upgrades: this.upgrades, now: this.now, versions: this.versions, policy: this.policy });
    await scratch._init({ base: cp, head: cp, blocks: [], checkpoints: [] });
    const own = this.blocks.filter((b) => b.h > cp.height && b.h <= forkHeight);
    for (const b of own) await scratch._runVerified(b);
    scratch.onApplied = onApplied;   // the branch's blocks only: the ones up to the fork ran here before
    const alarms = [];
    for (const b of branch) {
      const error = await scratch.checkBlock(b);
      if (error) return { ok: false, error: `block ${b?.h}: ${error}` };
      const r = await scratch._runVerified({ ...blockBody(b), hash: b.hash ?? await blockHash(b), sig: b.sig });
      if (r.alarm) alarms.push(r.alarm);
      onBlock?.(b, new Map(scratch.seqs));
    }
    // switch: the live World object keeps its listeners and takes the scratch state
    const oldTick = this.world.tickCount;
    const forkTick = forkHeight === cp.height ? cp.tick : own[own.length - 1].to;
    const discardedBlocks = this.head.height - forkHeight;
    this._epoch++;
    this._inbox = [];
    this._inboxLands = new Map();
    this._unsealed = [];
    this.world.loadState(JSON.parse(JSON.stringify(scratch.world.snapshot())));
    setRulesVersion(this.world, rulesVersion(scratch.world));
    this.seqs = new Map(scratch.seqs);
    this.issued = new Map();
    // the scratch node re-ran (and holds) every block after the checkpoint
    this.blocks = [...this.blocks.filter((b) => b.h <= cp.height), ...scratch.blocks];
    this.checkpoints = [...this.checkpoints.filter((c) => c.height <= cp.height), ...scratch.checkpoints.filter((c) => c.height > cp.height)];
    while (this.checkpoints.length > KEEP_CHECKPOINTS) this.checkpoints.shift();
    this.blocks = this.blocks.filter((b) => b.h > this.checkpoints[0].height);
    this.head = { ...scratch.head };
    this.cutHeight = this.head.height;
    this.open = this._newOpen();
    this.alarms.push(...alarms);
    const info = { forkHeight, discardedBlocks, discardedTicks: Math.max(0, oldTick - forkTick), newHeight: this.head.height };
    this.emit('reorg', info);
    return { ok: true, ...info, alarms };
  }
}

/**
 * Re-runs an exported chain (ChainNode.exportChain()) from its base on a fresh world, checking
 * every block. → {node, world, results: [{h, ok, error?, alarm?}], alarms}
 * makeWorld(): a World built with the genesis seed. now(): wall clock (omit: no clock check).
 */
export async function replayChain(exp, { makeWorld, now = null, keeperOk = null, versions = RULE_VERSIONS, stopOnError = true, policy = null } = {}) {
  if (!isObj(exp) || exp.format !== 'erafaber-chain' || exp.v !== CHAIN_FORMAT) throw new Error('not an exported chain');
  const world = makeWorld();
  const base = exp.base;
  if (base.snapshot) world.loadState(JSON.parse(base.snapshot));
  const node = await ChainNode.create({
    world, genesis: exp.genesis, keepers: exp.keepers || [], keeperOk, upgrades: exp.upgrades || [], makeWorld, now, versions, policy,
    base: base.height === 0 && !base.snapshot ? null : base,
  });
  if (node.gid !== exp.id) throw new Error('the export names another genesis id');
  if (node.head.hash !== base.hash) throw new Error('the base does not match its hash');
  const results = [];
  for (const b of exp.blocks) {
    const r = await node.receiveBlock(b);
    results.push({ h: b?.h, ...r });
    if (!r.ok && stopOnError) break;
  }
  return { node, world, results, alarms: node.alarms.slice() };
}
