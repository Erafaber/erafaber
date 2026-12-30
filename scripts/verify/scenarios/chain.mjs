// (11) The chain (stage 2 "chain-core", sim/chain.js; formats in SPEC.md "Chain").
//   1. The scripted game of lib/det-script.mjs played through a keeper ChainNode: every player
//      action of the script (orders, crafting, stations, parts, market, joins and renames, tool-only
//      actions, presence) becomes a command signed by that land's Ed25519 key; going offline is a
//      keeper input. The scaffolding no player can do (`give`, `setReclaimRules`) is left out. The
//      same translated inputs are also applied directly to a World without a chain (applyLandCommand,
//      as GameHost does without a ledger): the state hash must be equal after every block, and every
//      command result too.
//      A second, fresh node re-executes the exported chain: no block rejected, no alarm, and its
//      world's stateHash() equals the keeper's after every block.
//   2. The same chain re-executed in Chromium and in Firefox (when cached), from sim/ served raw:
//      the hash after every block equals Node's.
//   3. Rejections at the right block: a tampered command signature, a reordered pair of commands
//      (as relayed, and re-signed by the keeper), a wrong previous hash, a block beyond real time.
//      A tampered state hash (re-signed and re-linked) raises the alarm at that block and the node
//      follows the chain to its end.
//   4. Start from the keeper's checkpoint snapshot plus the later blocks = start from genesis; a
//      forged snapshot raises the alarm.
//   5. A rule change at height H (a v2 that lowers the reclaim threshold): replays from genesis
//      see the old rule before H and the new one from H (an offline land is reclaimed only after
//      H), with identical hashes; code that does not know v2 refuses block H.
//   6. Crafted branches from a common block: chooseBranch picks the one the rule names (clock,
//      activity of pre-fork lands, then tick, then hash) and a node that moves replays to the
//      winner's exact state and reports the discarded ticks.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Report } from '../lib/check.mjs';
import { inputs, handles, NAMES, SEED, MINUTES } from '../lib/det-script.mjs';
import { World } from '../../../sim/world.js';
import { CONFIG, plotOrigin } from '../../../sim/config.js';
import * as chain from '../../../sim/chain.js';
import { applyLandCommand, applyKeeperInput } from '../../../sim/commands.js';
import { RULE_VERSIONS } from '../../../sim/rule-versions.js';
import { launch } from './browser.mjs';

export const name = 'chain';
export const description = 'Chain: det-script as signed commands, re-execution in Node/Chromium/Firefox, rejections, alarm, snapshot start, rule change at H, one-chain rule';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const HZ = CONFIG.TICK_HZ;
const TICKS = MINUTES * 60 * HZ;
const BLOCKS = TICKS / chain.BLOCK_TICKS;
const T0 = Math.floor((Date.now() - 24 * 3600 * 1000) / 1000) * 1000;   // a day ago: the clock never limits the scripted game
const NOW = () => Date.now();
const ED = { name: 'Ed25519' };
const enc = new TextEncoder();
const MIN_OK_COMMANDS = 40;        // the translated script must really play (commands that succeeded)
const RULE_H = 100;                // height of the rule change (tick 1000; the reclaim sweep runs every 600 ticks)
const RULE_EMPTY_MS = 60 * 1000;   // v2: an empty land offline for 1 game minute is reclaimed

const newKey = async () => chain.keySigner(await crypto.subtle.generateKey(ED, false, ['sign', 'verify']));
const clone = (v) => JSON.parse(JSON.stringify(v));

// ---------- the det-script as signed commands ----------

/**
 * A view of `world` for det-script's inputs(): reads go to the world; each player action is
 * recorded (in call order) instead of applied, as the command a player or their AI would send.
 * give() writes into a throwaway copy of the stock (not an action). Unknown methods are recorded
 * in `untranslated` so a new kind of input in det-script cannot slip past the chain.
 */
function recorder(world, keyOf) {
  const actions = [], untranslated = [];
  const pubOf = (pid) => world.players.get(pid)?.pub;
  const cmd = (pid, a, label) => actions.push({ pub: pubOf(pid), k: 'cmd', a, label });
  const tool = (pid, name, args, label) => actions.push({ pub: pubOf(pid), k: 'tool', a: { name, args }, label });
  const ret = { name: '(recorded)' };
  const methods = {
    orderUnits: (pid, unitIds, order) => { cmd(pid, { t: 'order', unitIds, order }, `order ${order?.type}`); return ret; },
    craft: (pid, recipe, times) => { cmd(pid, { t: 'craft', recipe, times }, `craft ${recipe}`); return ret; },
    equipUnit: (pid, unitId, weapon) => { cmd(pid, { t: 'equip', unitId, weapon }, `equip ${weapon}`); return ret; },
    buildStation: (pid, o) => { cmd(pid, { t: 'station', ...o }, `station ${o.type}`); return ret; },
    recruit: (pid, kind) => { cmd(pid, { t: 'recruit', kind }, `recruit ${kind}`); return ret; },
    placeParts: (pid, parts) => { tool(pid, 'place_parts', { parts }, 'place_parts'); return ret; },
    removeParts: (pid, a) => { tool(pid, 'remove_parts', a, 'remove_parts'); return ret; },
    removeNode: (pid, nodeId) => { tool(pid, 'remove_node', { node_id: nodeId }, 'remove_node'); return ret; },
    plantTree: (pid, at) => { tool(pid, 'plant_tree', at, 'plant_tree'); return ret; },
    setLandInfo: (pid, info) => { tool(pid, 'set_land_info', info, 'set_land_info'); return ret; },
    touch: (pid) => { actions.push({ pub: pubOf(pid), k: 'touch', a: {}, label: 'touch' }); },
    setOnline: (pid, on) => {
      if (on) actions.push({ pub: pubOf(pid), k: 'touch', a: {}, label: 'present' });   // an open connection: presence
      else actions.push({ input: 'offline', a: { id: pid }, label: 'offline' });
    },
    join: (name, pub) => { actions.push({ pub: keyOf(pub), k: 'join', a: { name }, label: 'join' }); return ret; },
    setReclaimRules: () => { untranslated.push('setReclaimRules (host scaffolding: skipped)'); return ret; },
  };
  const READS = new Set(['getPlot', 'getPlayerByPub', 'stateHash', 'snapshot', 'on']);
  const market = {
    createOffer: (pid, o) => { cmd(pid, { t: 'market', op: 'offer', ...o }, 'market offer'); return ret; },
    acceptOffer: (pid, id) => { cmd(pid, { t: 'market', op: 'accept', offerId: id }, 'market accept'); return ret; },
    listOffers: (...a) => world.market.listOffers(...a),
  };
  const players = new Proxy(world.players, {
    get(m, p) {
      if (p === 'get') return (id) => { const q = m.get(id); return q && { ...q, stock: { ...q.stock } }; };
      const v = Reflect.get(m, p, m);
      return typeof v === 'function' ? v.bind(m) : v;
    },
  });
  const proxy = new Proxy(world, {
    get(w, p) {
      if (p === 'players') return players;
      if (p === 'market') return market;
      if (Object.hasOwn(methods, p)) return methods[p];
      const v = Reflect.get(w, p, w);
      if (typeof v === 'function') {
        if (READS.has(p)) return v.bind(w);
        return () => { untranslated.push(String(p)); return ret; };
      }
      return v;
    },
  });
  return { proxy, actions, untranslated };
}

/** Joins of A, B, C (play() does them when it creates the world) as the first actions. */
const initialJoins = (keys) => NAMES.map((n, i) => ({ pub: keys['ABC'[i]].pub, k: 'join', a: { name: n }, label: 'join' }));

// ---------- tampering helpers ----------

/** Re-hashes and re-signs blocks[from..to] with the keeper key, re-linking each to the previous. */
async function resign(blocks, from, to, keeper) {
  for (let i = from; i <= to && i < blocks.length; i++) {
    const b = blocks[i];
    if (i > from) b.prev = blocks[i - 1].hash;
    const text = chain.blockText(chain.blockBody(b));
    b.hash = await chain.sha256Hex(text);
    b.sig = await keeper.sign(enc.encode(text));
  }
}

/** Replays exp; → { okUntil (last accepted height), rejected: {h, error} | null, alarms, node } */
async function replay(exp, opts = {}) {
  const { node, results, alarms } = await chain.replayChain(exp, { makeWorld: () => new World({ seed: exp.genesis.seed }), ...opts });
  const bad = results.find((x) => !x.ok) || null;
  const okUntil = results.filter((x) => x.ok).reduce((m, x) => Math.max(m, x.h), exp.base.height);
  return { okUntil, rejected: bad && { h: bad.h, error: bad.error }, alarms, node, results };
}

// ---------- the browser part ----------

function staticServer(chainJson) {
  const srv = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url === '/' || url === '/chain.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><meta charset="utf-8"><title>erafaber chain</title><body>chain</body>');
      return;
    }
    if (url === '/chain.json') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(chainJson); return; }
    const m = /^\/(sim|net)\/([\w-]+\.js)$/.exec(url);   // (what sim/ passes on lies in net/)
    const file = m && path.join(ROOT, m[1], m[2]);
    if (!file || !fs.existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
    res.end(fs.readFileSync(file));
  });
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` })));
}

/** In the page: re-executes /chain.json block by block. → { hashes, bad, alarms, head } */
const pageReplay = (page) => page.evaluate(async () => {
  const C = await import('/sim/chain.js');
  const W = await import('/sim/world.js');
  const exp = await (await fetch('/chain.json')).json();
  const world = new W.World({ seed: exp.genesis.seed });
  const node = await C.ChainNode.create({ world, genesis: exp.genesis, keepers: exp.keepers });
  const hashes = [];
  let bad = null;
  const t0 = performance.now();
  for (const b of exp.blocks) {
    const r = await node.receiveBlock(b);
    if (!r.ok) { bad = { h: b.h, error: r.error }; break; }
    hashes.push(world.stateHash());
  }
  return { hashes, bad, alarms: node.alarms.length, head: node.head, gid: node.gid, ms: Math.round(performance.now() - t0) };
});

// ---------- the scenario ----------

export async function run(ctx) {
  const r = new Report();
  const log = ctx?.log || (() => {});
  const v1 = RULE_VERSIONS[0];
  r.equal('the code\'s rules id equals the pinned v1 id', await chain.rulesIdOf(v1.v), v1.id);

  // ---- 1. the scripted game through the chain, and directly ----
  const keys = {};
  for (const k of 'ABCDEFG') keys[k] = await newKey();
  const byPub = new Map(Object.values(keys).map((s) => [s.pub, s]));
  const keyOf = (pub) => { const m = /^pub-([A-Z])$/.exec(pub); return m ? keys[m[1]].pub : pub; };
  const keeper = await newKey();
  const genesis = { seed: SEED, t0: T0, rules: v1.id, name: 'solo:verify-chain' };
  const kWorld = new World({ seed: SEED });
  const K = await chain.ChainNode.create({
    world: kWorld, genesis, keeper, now: NOW,
    landSigner: (pub, bytes) => byPub.get(pub).sign(bytes),
    makeWorld: () => new World({ seed: SEED }),
  });
  const kAlarms = [];
  K.on('alarm', (a) => kAlarms.push(a));
  const keeperHashes = [];
  let t1 = performance.now();
  const viaChain = await playTwoPhase(kWorld, keyOf, keys, {
    apply: (a) => (a.input ? (K.input(a.input, a.a), undefined) : K.submit(a.pub, a.k, a.a)),
    tick: () => K.step(),
    // a keeper yields between blocks (the worker does between slices) so each cut block is sealed
    onBlockEnd: (h) => { keeperHashes[h] = kWorld.stateHash(); return K.sealed(); },
  });
  await K.sealed();
  r.metric('keeperRunMs', Math.round(performance.now() - t1));

  const dWorld = new World({ seed: SEED });
  const directHashes = [];
  t1 = performance.now();
  const direct = await playTwoPhase(dWorld, keyOf, keys, {
    apply: async (a) => (a.input ? applyKeeperInput(dWorld, a.input, chain.normalize(a.a)) : applyLandCommand(dWorld, a.pub, a.k, chain.normalize(a.a))),
    tick: () => dWorld.tick(),
    onBlockEnd: (h) => { directHashes[h] = dWorld.stateHash(); },
  });
  r.metric('directRunMs', Math.round(performance.now() - t1));
  r.metric('commands', { ok: viaChain.ok, total: viaChain.log.length, kinds: viaChain.kinds, tried: viaChain.tried });
  r.metric('leftOut', viaChain.untranslated);
  r.ok('every input of det-script except host scaffolding is a signed command', viaChain.untranslated.every((u) => /scaffolding/.test(u)), viaChain.untranslated);
  r.atLeast('commands of the translated script that succeeded', viaChain.ok, MIN_OK_COMMANDS);
  // without the scripted gifts some commands fail (equip: no bow in stock); failures are recorded and re-run too
  const kindsNeeded = ['join', 'cmd order', 'cmd craft', 'cmd recruit', 'cmd station', 'cmd market', 'tool place_parts', 'tool remove_parts', 'tool remove_node', 'tool plant_tree', 'tool set_land_info', 'touch', 'offline'];
  r.ok('commands that succeeded through the chain: joins, orders, crafting, recruiting, stations, market, five tools, touches, keeper inputs', kindsNeeded.every((k) => viaChain.kinds[k] > 0), { need: kindsNeeded, kinds: viaChain.kinds });
  r.equal('adversarial names arrive through join commands in canonical form', viaChain.log.filter((l) => /^1[56]0 join: ok/.test(l)),
    ['150 join: ok "aaaaaaaaaaaaaaaa bbb"', '150 join: ok "AAAAAAAAAAAAAAAA 2"', '150 join: ok "ɤ"', '150 join: ok "Ɤ"', '160 join: ok "ddddddddddddddddddd"']);
  r.equal('chain height after the scripted game', K.height, BLOCKS);
  r.equal('keeper world tick', kWorld.tickCount, TICKS);
  r.equal('no alarm on the keeper', kAlarms.length, 0);
  r.equal('chain play vs direct play: same result for every command', viaChain.log, direct.log);
  const firstDiff = keeperHashes.findIndex((x, i) => i > 0 && x !== directHashes[i]);
  r.ok(`chain play vs direct play (no chain): equal stateHash after all ${BLOCKS} blocks`, firstDiff < 0 && keeperHashes.length === BLOCKS + 1, firstDiff < 0 ? '' : `first differing block ${firstDiff}`);
  r.metric('finalHash', kWorld.stateHash());

  const exp = K.exportChain();
  r.equal('the export holds every block from the genesis', [exp.base.height, exp.blocks.length], [0, BLOCKS]);
  const allCmds = exp.blocks.flatMap((b) => b.cmds.filter((e) => e.c));
  const sigOk = (await Promise.all(allCmds.map((e) => chain.verifyCommand(e.c, e.s, exp.id)))).every(Boolean);
  const triedLand = Object.entries(viaChain.tried).filter(([k]) => k !== 'offline').reduce((a, [, n]) => a + n, 0);
  const inputsInChain = exp.blocks.reduce((a, b) => a + b.cmds.filter((e) => e.i).length, 0);
  r.ok(`every one of ${allCmds.length} recorded commands is signed by its land for this genesis`, sigOk);
  r.equal('every command tried is in the chain, failed ones too (equip without a bow): [land commands, keeper inputs]', [allCmds.length, inputsInChain], [triedLand, viaChain.tried.offline]);
  r.ok('some commands of the script failed (and are re-run as failures)', viaChain.tried['cmd equip'] > 0 && viaChain.ok < viaChain.log.length, viaChain.tried);
  r.ok('every land command is signed by one of the seven land keys', allCmds.every((e) => byPub.has(e.c.land)));

  // a second, fresh node re-executes the chain
  t1 = performance.now();
  const fWorld = new World({ seed: SEED });
  const F = await chain.ChainNode.create({ world: fWorld, genesis, keepers: [keeper.pub], now: NOW, makeWorld: () => new World({ seed: SEED }) });
  const followerHashes = [];
  let fBad = null;
  for (const b of exp.blocks) {
    const x = await F.receiveBlock(b);
    if (!x.ok) { fBad = { h: b.h, error: x.error }; break; }
    followerHashes[b.h] = fWorld.stateHash();
  }
  r.metric('followerRunMs', Math.round(performance.now() - t1));
  r.equal('fresh node: no block rejected', fBad, null);
  r.equal('fresh node: no alarm (state digest equal after every block)', F.alarms.length, 0);
  const fDiff = keeperHashes.findIndex((x, i) => i > 0 && x !== followerHashes[i]);
  r.ok(`fresh node: equal stateHash after all ${BLOCKS} blocks`, fDiff < 0 && followerHashes.length === BLOCKS + 1, fDiff < 0 ? '' : `first differing block ${fDiff}`);
  r.equal('fresh node: same head', F.head, K.head);

  // ---- 3. rejections at the right block ----
  const withCmds = exp.blocks.filter((b) => b.cmds.some((e) => e.c));
  const sameLandPair = exp.blocks.find((b) => b.h > 1 && b.cmds.filter((e) => e.c).some((e, i, l) => l.some((f, j) => j > i && f.c.land === e.c.land && f.at === e.at)));
  const target = (min) => withCmds.find((b) => b.h >= min);
  const cases = [];
  {
    const e2 = clone(exp); const b = target(20); const i = b.h - 1;
    const e = e2.blocks[i].cmds.find((x) => x.c);
    e.s = (e.s[0] === '0' ? '1' : '0') + e.s.slice(1);
    await resign(e2.blocks, i, i, keeper);
    e2.blocks = e2.blocks.slice(0, i + 3);
    cases.push({ what: 'a tampered command signature', h: b.h, want: /bad command signature/, res: await replay(e2, { now: NOW }) });
  }
  {
    // two lands' joins at tick 0 swapped by whoever relays the block: the keeper's signature no longer holds
    const e2 = clone(exp); const blk = e2.blocks[0];
    const js = blk.cmds.map((e, j) => j).filter((j) => blk.cmds[j].c?.k === 'join');
    [blk.cmds[js[0]], blk.cmds[js[1]]] = [blk.cmds[js[1]], blk.cmds[js[0]]];
    e2.blocks = e2.blocks.slice(0, 3);
    cases.push({ what: 'two lands\' commands reordered (as relayed)', h: 1, want: /wrong hash|bad keeper signature/, res: await replay(e2, { now: NOW }) });
  }
  if (sameLandPair) {
    const i = sameLandPair.h - 1;
    const swap = (blk) => {
      const idx = blk.cmds.map((e, j) => j).filter((j) => blk.cmds[j].c);
      const [a1, a2] = idx.flatMap((x) => idx.filter((y) => y > x && blk.cmds[y].c.land === blk.cmds[x].c.land && blk.cmds[y].at === blk.cmds[x].at).map((y) => [x, y]))[0];
      [blk.cmds[a1], blk.cmds[a2]] = [blk.cmds[a2], blk.cmds[a1]];
    };
    const e3 = clone(exp); swap(e3.blocks[i]); await resign(e3.blocks, i, i, keeper); e3.blocks = e3.blocks.slice(0, i + 3);
    cases.push({ what: 'one land\'s two commands reordered (re-signed by the keeper)', h: sameLandPair.h, want: /replayed command/, res: await replay(e3, { now: NOW }) });
  } else r.ok('a block with two commands of one land at one tick exists (for the reorder case)', false);
  {
    const e2 = clone(exp); const i = 40;
    e2.blocks[i].prev = 'ab'.repeat(32);
    await resign(e2.blocks, i, i, keeper);
    e2.blocks = e2.blocks.slice(0, i + 3);
    cases.push({ what: 'a wrong previous hash', h: i + 1, want: /does not follow the head/, res: await replay(e2, { now: NOW }) });
  }
  {
    const H = 60;
    const e2 = clone(exp); e2.blocks = e2.blocks.slice(0, H + 2);
    const toH = exp.blocks[H - 1].to;
    // real time since t0 ends one tick before block H's end (clock skew included): H is beyond it
    const fake = () => T0 + ((toH - 1) * 1000) / HZ - chain.CLOCK_SKEW_MS;
    cases.push({ what: 'a block beyond real time since t0', h: H, want: /beyond the real time/, res: await replay(e2, { now: fake }) });
  }
  for (const c of cases) {
    const got = c.res.rejected;
    r.ok(`${c.what}: blocks before ${c.h} accepted, block ${c.h} rejected (${c.want.source})`,
      c.res.okUntil === c.h - 1 && got?.h === c.h && c.want.test(got.error || ''), { okUntil: c.res.okUntil, rejected: got });
  }
  {
    // a different order of two lands' commands, re-signed: well formed, so accepted, but the state
    // the keeper names is not what this node computes: the alarm
    const b1 = exp.blocks[0];
    const e2 = clone(exp); const blk = e2.blocks[0];
    const joins = blk.cmds.map((e, j) => j).filter((j) => blk.cmds[j].c?.k === 'join');
    [blk.cmds[joins[0]], blk.cmds[joins[1]]] = [blk.cmds[joins[1]], blk.cmds[joins[0]]];
    await resign(e2.blocks, 0, 0, keeper);
    e2.blocks = e2.blocks.slice(0, 1);
    const x = await replay(e2, { now: NOW });
    r.ok('two lands\' joins swapped and re-signed: accepted, and the state alarm fires at block 1', b1.cmds.filter((e) => e.c?.k === 'join').length >= 2 && x.okUntil === 1 && x.alarms.length === 1 && x.alarms[0].height === 1, { okUntil: x.okUntil, alarms: x.alarms });
  }
  {
    const H = 30, END = 80;
    const e2 = clone(exp); e2.blocks = e2.blocks.slice(0, END);
    const s = e2.blocks[H - 1].state;
    e2.blocks[H - 1].state = (s[0] === '0' ? '1' : '0') + s.slice(1);
    await resign(e2.blocks, H - 1, END - 1, keeper);
    const x = await replay(e2, { now: NOW });
    r.ok(`a tampered state hash at block ${H}: one alarm at ${H}, the node stays on the chain to ${END}`,
      !x.rejected && x.okUntil === END && x.alarms.length === 1 && x.alarms[0].height === H && x.node.height === END,
      { okUntil: x.okUntil, rejected: x.rejected, alarms: x.alarms.map((a) => a.height) });
    r.equal(`after the alarm the world is still the keeper's (stateHash at ${END})`, x.node.world.stateHash(), keeperHashes[END]);
  }

  // ---- 4. start from a snapshot ----
  const cp = K.checkpoints.find((c) => c.height > 0 && c.height < BLOCKS);
  r.ok('the keeper made a checkpoint snapshot mid-game', !!cp && !!cp.snapshot, K.checkpoints.map((c) => c.height));
  if (cp) {
    r.equal('checkpoint state = the state its block commits to', cp.state, exp.blocks[cp.height - 1].state);
    const e2 = clone(exp);
    e2.base = { height: cp.height, hash: cp.hash, tick: cp.tick, state: cp.state, seqs: cp.seqs, rules: cp.rules, snapshot: chain.withoutSecrets(cp.snapshot) };
    e2.blocks = exp.blocks.filter((b) => b.h > cp.height);
    t1 = performance.now();
    const x = await replay(e2, { now: NOW });
    r.metric('fromSnapshotMs', Math.round(performance.now() - t1));
    r.ok(`snapshot at ${cp.height} + ${e2.blocks.length} later blocks: all accepted, no alarm`, !x.rejected && x.alarms.length === 0 && x.okUntil === BLOCKS, { rejected: x.rejected, alarms: x.alarms });
    r.equal('snapshot start: same head as the start from genesis', x.node.head, K.head);
    r.equal('snapshot start: same final stateHash as the start from genesis', x.node.world.stateHash(), keeperHashes[BLOCKS]);
    const forged = clone(e2);
    const snap = JSON.parse(forged.base.snapshot);
    const pl = snap.players.find((p) => p.stock && Object.keys(p.stock).length);
    pl.stock[Object.keys(pl.stock)[0]] += 1;
    forged.base.snapshot = JSON.stringify(snap);
    forged.blocks = forged.blocks.slice(0, 2);
    const y = await replay(forged, { now: NOW });
    r.ok('a forged snapshot (one stock +1) raises the alarm at its height', y.alarms.some((a) => a.height === cp.height), y.alarms);
  }

  // ---- 5. a rule change at height H ----
  await ruleChange(r);

  // ---- 6. one chain ----
  await branches(r);

  // ---- 2. cross-engine ----
  if (ctx?.browser === false) { r.metric('engines', 'skipped (--no-browser)'); return r.result(); }
  let pw;
  try { pw = await import('playwright-core'); } catch (e) { r.ok('playwright-core is installed', false, e.message); return r.result(); }
  const { srv, base } = await staticServer(JSON.stringify(exp));
  const engines = {};
  r.metric('engines', engines);
  try {
    for (const engine of ['chromium', 'firefox']) {
      let browser = null;
      try { browser = engine === 'chromium' ? (await launch(pw.chromium)).browser : await pw.firefox.launch({ headless: true }); } catch (e) {
        engines[engine] = `not run: ${String(e.message).split('\n')[0]}`;
        if (engine === 'chromium') r.ok('a cached Chromium starts', false, e.message);
        continue;
      }
      engines[engine] = `${engine} ${browser.version()}`;
      log(engines[engine]);
      try {
        const page = await browser.newPage();
        const errs = [];
        page.on('pageerror', (e) => errs.push(e.message));
        await page.goto(`${base}/chain.html`);
        const p = await pageReplay(page);
        r.metric(`${engine}ReplayMs`, p.ms);
        r.equal(`${engine}: same genesis id`, p.gid, exp.id);
        r.equal(`${engine}: no block rejected`, p.bad, null);
        r.equal(`${engine}: no alarm`, p.alarms, 0);
        const d = p.hashes.findIndex((x, i) => x !== keeperHashes[i + 1]);
        r.ok(`${engine} vs Node: equal stateHash after all ${BLOCKS} blocks`, d < 0 && p.hashes.length === BLOCKS, d < 0 ? `${p.hashes.length} blocks` : `first differing block ${d + 1}`);
        r.equal(`${engine}: same head`, p.head, K.head);
        r.equal(`${engine}: no page errors`, errs, []);
      } finally { await browser.close(); }
    }
  } finally { await new Promise((res) => srv.close(res)); }
  return r.result();
}

/**
 * playTranslated with tick 0 done in two phases: the joins of A, B, C, then inputs(0) (which needs
 * their handles), then the tick.
 */
async function playTwoPhase(world, keyOf, keys, { apply, tick, onBlockEnd }) {
  const log = [], kinds = {}, tried = {}, untranslated = new Set();
  let ok = 0, h = null;
  const kindOf = (a) => a.input || `${a.k}${a.k === 'tool' ? ` ${a.a.name}` : a.k === 'cmd' ? ` ${a.a.t}` : ''}`;
  const runActions = async (t, list) => {
    for (const a of list) {
      tried[kindOf(a)] = (tried[kindOf(a)] || 0) + 1;
      try {
        const res = await apply(a);
        ok++;
        kinds[kindOf(a)] = (kinds[kindOf(a)] || 0) + 1;
        log.push(`${t} ${a.label}: ok${a.k === 'join' ? ` ${JSON.stringify(res?.name)}` : ''}`);
      } catch (e) { log.push(`${t} ${a.label}: ${e.message}`); }
    }
  };
  for (let t = 0; t < TICKS; t++) {
    if (t === 0) { await runActions(0, initialJoins(keys)); h = handles(world); }
    const rec = recorder(world, keyOf);
    inputs(rec.proxy, t, h, [], plotOrigin, HZ);
    for (const u of rec.untranslated) untranslated.add(u);
    await runActions(t, rec.actions);
    tick();
    if (world.tickCount % chain.BLOCK_TICKS === 0) await onBlockEnd(world.tickCount / chain.BLOCK_TICKS);
  }
  return { log, ok, kinds, tried, untranslated: [...untranslated] };
}

/** 5. v2 lowers the reclaim threshold at height RULE_H on the World's chain. */
async function ruleChange(r) {
  const v1 = RULE_VERSIONS[0];
  const v2 = { v: 2, id: 'cd'.repeat(32), heights: { world: RULE_H }, upgrade: (w) => w.setReclaimRules({ emptyMs: RULE_EMPTY_MS }) };
  const versions = [v1, v2];
  const genesis = { seed: 3, t0: T0, rules: v1.id, name: 'world' };
  const keeper = await newKey();
  const [stay, away] = [await newKey(), await newKey()];
  const signers = new Map([[stay.pub, stay], [away.pub, away]]);
  const K = await chain.ChainNode.create({ world: new World({ seed: 3 }), genesis, keeper, versions, now: NOW, landSigner: (pub, b) => signers.get(pub).sign(b) });
  await K.submit(stay.pub, 'join', { name: 'Stay' });
  const awayP = await K.submit(away.pub, 'join', { name: 'Away' });
  K.input('offline', { id: awayP.id });
  const END = RULE_H + 40;   // tick 1400: the sweep at 1200 runs under v2
  while (K.height < END || K.world.tickCount % chain.BLOCK_TICKS) {
    if (K.world.tickCount % 100 === 0) await K.submit(stay.pub, 'touch', {});
    K.step();
    if (K.world.tickCount % chain.BLOCK_TICKS === 0) await K.sealed();
  }
  await K.sealed();
  const exp = K.exportChain();
  const rulesOf = exp.blocks.map((b) => b.rules);
  r.ok(`rule change: blocks before ${RULE_H} name rules 1, from ${RULE_H} rules 2`, rulesOf.slice(0, RULE_H - 1).every((v) => v === 1) && rulesOf.slice(RULE_H - 1).every((v) => v === 2), { at: rulesOf.indexOf(2) + 1 });

  // a node replaying from genesis with the new code: per block, the rule in force and the lands
  const W = new World({ seed: 3 });
  const F = await chain.ChainNode.create({ world: W, genesis, keepers: [keeper.pub], versions, now: NOW });
  const seen = [];
  let bad = null;
  for (const b of exp.blocks) {
    const x = await F.receiveBlock(b);
    if (!x.ok) { bad = { h: b.h, error: x.error }; break; }
    seen[b.h] = { emptyMs: W.reclaimRules.emptyMs, players: W.players.size };
  }
  r.ok('rule change: the new code replays from genesis with no rejection and no alarm', !bad && F.alarms.length === 0 && F.head.hash === K.head.hash, { bad, alarms: F.alarms });
  r.equal('rule change: world equal to the keeper\'s after the last block', W.stateHash(), K.world.stateHash());
  // seen[h] is read once block h is run, i.e. with the rules in force for block h + 1 (the switch
  // happens before the first tick of block H)
  r.ok(`rule change: the old threshold in force through block ${RULE_H - 1}, the new one from block ${RULE_H}`,
    seen[1]?.emptyMs === 30 * 60 * 1000 && seen[RULE_H - 2]?.emptyMs === 30 * 60 * 1000 && seen[RULE_H - 1]?.emptyMs === RULE_EMPTY_MS && seen[END]?.emptyMs === RULE_EMPTY_MS,
    { first: seen[1], beforeH: seen[RULE_H - 2], forH: seen[RULE_H - 1] });
  const reclaimedAt = seen.findIndex((x) => x && x.players === 1);
  r.ok(`rule change: the offline land survives the sweep at tick 600 (old rule) and is reclaimed by the first sweep after ${RULE_H} (tick 1200, new rule)`,
    seen[RULE_H - 2]?.players === 2 && reclaimedAt === 1200 / chain.BLOCK_TICKS, { reclaimedAt });
  // code that does not know v2
  const old = await chain.ChainNode.create({ world: new World({ seed: 3 }), genesis, keepers: [keeper.pub], now: NOW });
  let oldBad = null;
  for (const b of exp.blocks) { const x = await old.receiveBlock(b); if (!x.ok) { oldBad = { h: b.h, error: x.error }; break; } }
  r.ok(`rule change: code without v2 accepts blocks before ${RULE_H} and refuses block ${RULE_H} asking for an update`, oldBad?.h === RULE_H && /update the game/.test(oldBad.error), oldBad);
}

/** 6. Crafted branches from a common block; the one-chain rule and the move to the winner. */
async function branches(r) {
  const genesis = { seed: 5, t0: T0, rules: RULE_VERSIONS[0].id, name: 'solo:verify-branches' };
  const keeper = await newKey();
  const lands = [await newKey(), await newKey(), await newKey()];
  const late = await newKey();
  const signers = new Map([...lands, late].map((s) => [s.pub, s]));
  const make = () => chain.ChainNode.create({ world: new World({ seed: 5 }), genesis, keeper, now: NOW,
    landSigner: (pub, b) => signers.get(pub).sign(b), makeWorld: () => new World({ seed: 5 }) });
  const units = (node, pub) => { const p = node.world.getPlayerByPub(pub); return [...node.world.units.values()].filter((u) => u.plotId === p.plotId).map((u) => u.id); };
  const FORK = 6;
  const blocksOf = async (node, n, acts) => {
    for (let i = 0; node.height < n || node.world.tickCount % chain.BLOCK_TICKS; i++) {
      if (node.world.tickCount % chain.BLOCK_TICKS === 5) await acts(node);
      node.step();
      if (node.world.tickCount % chain.BLOCK_TICKS === 0) await node.sealed();
    }
    await node.sealed();
  };
  // the common prefix: three lands join and move (deterministic, so every node makes the same blocks)
  const nodes = {};
  for (const k of ['a', 'b', 'c', 'd', 'e']) {
    const n = await make();
    for (const [i, s] of lands.entries()) await n.submit(s.pub, 'join', { name: `L${i}` });
    await blocksOf(n, FORK, async () => {});
    nodes[k] = n;
  }
  const forkHash = nodes.a.head.hash;
  r.ok(`branches: five nodes share block ${FORK}`, Object.values(nodes).every((n) => n.head.hash === forkHash && n.height === FORK));
  const move = (who, dx) => async (node) => { const p = node.world.getPlayerByPub(who.pub); const o = plotOrigin(p.plotId); await node.submit(who.pub, 'cmd', { t: 'order', unitIds: units(node, who.pub).slice(0, 1), order: { type: 'move', x: o.x + 10 + dx, z: o.z + 10 } }); };
  const both = (f, g) => async (n) => { await f(n); await g(n); };
  await blocksOf(nodes.a, FORK + 10, move(lands[0], 1));                      // a: one pre-fork land active
  await blocksOf(nodes.b, FORK + 8, both(move(lands[0], 2), move(lands[1], 2)));   // b: two pre-fork lands, fewer ticks
  await blocksOf(nodes.c, FORK + 14, move(lands[0], 3));                      // c: one pre-fork land, more ticks than a
  await blocksOf(nodes.d, FORK + 10, move(lands[0], 4));                      // d: like a, same length, other command
  let joined = false;
  await blocksOf(nodes.e, FORK + 9, async (n) => {                            // e: one pre-fork land + a land born after the fork
    if (!joined) { joined = true; await n.submit(late.pub, 'join', { name: 'Late' }); }
    await move(lands[0], 5)(n); await n.submit(late.pub, 'touch', {});
  });
  const after = (n) => n.blocks.filter((b) => b.h > FORK);
  const [A, B, C, D, E] = ['a', 'b', 'c', 'd', 'e'].map((k) => after(nodes[k]));
  const pre = lands.map((s) => s.pub);
  const far = T0 + 365 * 24 * 3600 * 1000;
  const pick = (x, y, nowMs = far) => chain.chooseBranch(x, y, { nowMs, t0: T0, lands: pre });
  r.equal('one chain: more active pre-fork lands win over a longer branch (a vs b)', [pick(A, B), pick(B, A)], ['b', 'a']);
  const bEnd = B[B.length - 1].to, aEnd = A[A.length - 1].to;
  const tight = T0 + ((bEnd - 1) * 1000) / HZ - chain.CLOCK_SKEW_MS;   // b's last block is beyond now - t0
  // a must fit: make a shorter than the clock by comparing with its own end
  const aShort = A.filter((b) => b.to <= bEnd - 1);
  r.equal('one chain: a branch beyond now - t0 is out, whatever its activity', pick(aShort, B, tight), 'a');
  r.equal('one chain: same activity, the higher tick wins (a vs c)', [pick(A, C), pick(C, A)], ['b', 'a']);
  const lowerIsA = A[A.length - 1].hash < D[D.length - 1].hash;
  r.equal('one chain: same activity and tick, the lower hash wins (a vs d)', [pick(A, D), pick(D, A)], lowerIsA ? ['a', 'b'] : ['b', 'a']);
  r.equal('one chain: a land born after the fork does not count (e vs a: a has more ticks)', pick(E, A), 'b');
  r.metric('branches', { fork: FORK, a: [A.length, aEnd], b: [B.length, bEnd], c: C.length, d: D.length, e: E.length });

  // the node on a moves to b: replays from the fork to b's exact state, and says what it discarded
  const a = nodes.a;
  const tickBefore = a.world.tickCount;
  let reorg = null;
  a.on('reorg', (x) => { reorg = x; });
  const res = await a.adoptBranch(FORK, B);
  r.ok('the node on branch a moves to branch b', res.ok, res.error);
  r.equal('after the move: same head as b', a.head, nodes.b.head);
  r.equal('after the move: same stateHash as b', a.world.stateHash(), nodes.b.world.stateHash());
  r.ok('after the move: the page is told what was discarded (reorg event: ticks after the fork)', reorg && reorg.forkHeight === FORK && reorg.discardedTicks === tickBefore - FORK * chain.BLOCK_TICKS && reorg.discardedBlocks === A.length, reorg);
  // and keeps running as keeper from b's head
  a.step(); a.step();
  r.ok('after the move: the node keeps running (as keeper)', a.world.tickCount === nodes.b.world.tickCount + 2);
}
