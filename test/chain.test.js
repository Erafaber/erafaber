// The chain (sim/chain.js): genesis, signed commands with domain separation, blocks, re-execution
// by other nodes, the alarm, the one-chain rule, rule changes at an agreed height, checkpoints,
// pruning and start-up from a snapshot. Contract: docs/plan/stage2.md "The chain".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../sim/world.js';
import { GameHost } from '../sim/host.js';
import { createAuth, joinText, toHex } from '../sim/auth.js';
import { CONFIG } from '../sim/config.js';
import * as chain from '../sim/chain.js';
import { RULE_VERSIONS, LATEST_RULES, rulesVersion, rulesFingerprint } from '../sim/rule-versions.js';
import { SITE } from '../client/site-config.js';

const ED = { name: 'Ed25519' };
const enc = new TextEncoder();
const HZ = CONFIG.TICK_HZ;
const T0 = Date.UTC(2026, 0, 1);
const NOW = () => T0 + 365 * 24 * 3600 * 1000;    // a year after T0: the clock never limits these tests
const site = { seed: 1, t0: T0, rules: RULE_VERSIONS[0].id };
const genesisOf = (name = 'solo:test') => ({ ...site, name });

async function newKey() {
  const pair = await crypto.subtle.generateKey(ED, false, ['sign', 'verify']);
  return chain.keySigner(pair);
}

/** A keeper node on a fresh world; lands: signers whose commands this node signs. */
async function keeperNode({ genesis = genesisOf(), keeper = null, lands = [], versions, now = NOW } = {}) {
  keeper = keeper || await newKey();
  const signers = new Map(lands.map((l) => [l.pub, l]));
  const world = new World({ seed: genesis.seed });
  const node = await chain.ChainNode.create({
    world, genesis, keeper, versions, now,
    landSigner: (pub, bytes) => signers.get(pub).sign(bytes),
    makeWorld: () => new World({ seed: genesis.seed }),
  });
  node.signers = signers;
  return node;
}

const makeWorld = () => new World({ seed: 1 });

/** Runs n ticks on a keeper node. */
function run(node, n) { for (let i = 0; i < n; i++) node.step(); }

/** A short scripted game through a keeper node: joins, orders, crafting, building, market, tools. */
async function scriptedGame(node, A, B) {
  const w = node.world;
  await node.submit(A.pub, 'join', { name: 'Ana' });
  run(node, 3);
  await node.submit(B.pub, 'join', { name: 'Beto' });
  const pa = w.getPlayerByPub(A.pub), pb = w.getPlayerByPub(B.pub);
  const unitsOf = (p) => [...w.units.values()].filter((u) => u.ownerId === p.id).map((u) => u.id);
  const treeOf = (p) => [...w.nodes.values()].find((n) => n.plotId === p.plotId && n.type === 'tree');
  run(node, 7);
  await node.submit(A.pub, 'cmd', { t: 'order', unitIds: unitsOf(pa), order: { type: 'gather', nodeId: treeOf(pa).id } });
  await node.submit(B.pub, 'tool', { name: 'order_units', args: { unit_ids: unitsOf(pb), order: { type: 'gather', node_id: treeOf(pb).id } } });
  run(node, 15);
  await node.submit(A.pub, 'cmd', { t: 'craft', recipe: 'stone_tools', times: 1 }).catch(() => {});
  await node.submit(B.pub, 'tool', { name: 'place_parts', args: { parts: [{ shape: 'box', material: 'wood', x: 3, y: 0, z: 3, sx: 1, sy: 0.3, sz: 1 }] } }).catch(() => {});
  await node.submit(B.pub, 'touch', {});
  run(node, 40);
  await node.submit(A.pub, 'cmd', { t: 'market', op: 'offer', give: { wood: 2 }, want: { stone: 1 } }).catch(() => {});
  run(node, 2);
  const offer = w.market.listOffers()[0];
  if (offer) await node.submit(B.pub, 'tool', { name: 'market_accept', args: { offer_id: offer.id } }).catch(() => {});
  await node.submit(A.pub, 'cmd', { t: 'craft', recipe: 'nope' }).catch(() => {});   // fails the same way everywhere
  node.input('offline', { id: pb.id });
  run(node, 500);
  await node.submit(A.pub, 'tool', { name: 'set_land_info', args: { name: 'Ana Hill', color: '#336699' } });
  run(node, 1200 - (node.world.tickCount % HZ));
  await node.sealed();
}

test('genesis id: derived from every constant; solo worlds and the World differ; site rules are the code\'s', async () => {
  const id = await chain.genesisId(genesisOf('world'));
  assert.match(id, /^[0-9a-f]{64}$/);
  assert.equal(await chain.genesisId(genesisOf('world')), id, 'deterministic');
  for (const g of [{ ...genesisOf('world'), seed: 2 }, { ...genesisOf('world'), t0: T0 + 1 }, genesisOf('solo:abcd'),
    { ...genesisOf('world'), rules: 'f'.repeat(64) }]) assert.notEqual(await chain.genesisId(g), id);
  assert.throws(() => chain.checkGenesis({ ...site, name: 'bad name' }));
  assert.throws(() => chain.checkGenesis({ ...site, t0: 1.5, name: 'world' }));
  // the site's constants name a known rules version; the newest version matches this code's rule data
  assert.ok(Number.isInteger(SITE.genesis.seed) && Number.isInteger(SITE.genesis.t0));
  assert.equal(SITE.genesis.rules, RULE_VERSIONS[0].id, 'the World starts with the first rules version');
  const latest = RULE_VERSIONS.at(-1);
  assert.equal(await chain.rulesIdOf(latest.v, rulesFingerprint()), latest.id,
    'the rule data changed: add a rules version (sim/rule-versions.js, NOTES.md "The chain")');
  assert.equal(LATEST_RULES, latest.v);
});

test('commands: signed by the land, bound to the genesis, never a join, never replayed', async () => {
  const A = await newKey();
  const node = await keeperNode({ lands: [A] });
  const gid = node.gid;
  const c = { v: 1, g: gid, land: A.pub, seq: 1, tk: 0, k: 'join', a: { name: 'Ana' } };
  const { s } = await chain.signCommand(c, A.sign);
  assert.equal(await chain.verifyCommand(c, s, gid), true);
  // another genesis (another solo world, or the World)
  const other = await chain.genesisId(genesisOf('world'));
  assert.equal(await chain.verifyCommand(c, s, other), false);
  assert.equal(await chain.verifyCommand({ ...c, g: other }, s, other), false, 'the signature covers g');
  assert.equal(await chain.verifyCommand({ ...c, a: { name: 'Eve' } }, s, gid), false, 'tampered arguments');
  assert.equal(await chain.verifyCommand({ ...c, extra: 1 }, s, gid), false, 'no unsigned fields');
  // a join signature offered as a command, and a command signature offered as a join
  const nonce = 'ab'.repeat(16);
  const joinSig = await A.sign(enc.encode(joinText('local:abcd', nonce)));
  assert.equal(await chain.verifyCommand(c, joinSig, gid), false);
  assert.equal(await createAuth().verifyJoin({ pub: A.pub, sig: s, nonce, hostId: 'local:abcd' }), false);
  assert.ok(chain.commandText(c).startsWith('erafaber-command:v1\n') && !chain.commandText(c).startsWith('erafaber-join:'));
  // the keeper takes the command once; the same sequence number again is a replay
  assert.equal(await node.receiveCommand({ c, s }), true);
  node.step();
  assert.ok(node.world.getPlayerByPub(A.pub), 'applied at the next tick');
  const players = node.world.players.size;
  assert.equal(await node.receiveCommand({ c, s }), true, 'well signed...');
  node.step();
  assert.equal(node.world.players.size, players, '...but not applied twice');
  assert.equal(node.open.entries.filter((e) => e.c).length + node.blocks.flatMap((b) => b.cmds).filter((e) => e.c).length, 1);
  assert.equal(await node.receiveCommand({ c: { ...c, g: other }, s }), false, 'another genesis is refused');
  // a block holding a replayed command is invalid
  run(node, 2 * HZ);
  await node.sealed();
  const follower = await chain.ChainNode.create({ world: makeWorld(), genesis: node.genesis, keepers: [node.keeper.pub] });
  assert.equal((await follower.receiveBlock(node.blocks[0])).ok, true);
  const k = node.keeper;
  const bad = await resign({ ...node.blocks[1], cmds: [{ at: node.blocks[1].from, c, s }] }, k);
  assert.equal((await follower.receiveBlock(bad)).error, 'replayed command');
});

/** Re-signs a block (after tampering) with the keeper's key: valid form, whatever it says. */
async function resign(b, keeper) {
  const body = chain.blockBody(b);
  const text = chain.blockText(body);
  return { ...body, hash: await chain.sha256Hex(text), sig: await keeper.sign(enc.encode(text)) };
}

test('the keeper applies its own commands at once and records the tick; outside commands take effect at a later tick', async () => {
  const A = await newKey(), B = await newKey();
  const node = await keeperNode({ lands: [A] });
  run(node, 4);
  const p = await node.submit(A.pub, 'join', { name: 'Ana' });
  assert.equal(p.name, 'Ana');
  assert.deepEqual(node.open.entries.map((e) => e.at), [4], 'recorded at the tick it was applied, no delay');
  // B's node is a follower: its command goes to the keeper as an 'outgoing' message
  const bNode = await chain.ChainNode.create({ world: makeWorld(), genesis: node.genesis, keepers: [node.keeper.pub], landSigner: (pub, bytes) => B.sign(bytes) });
  const out = [];
  bNode.on('outgoing', (m) => out.push(m));
  assert.deepEqual(await bNode.submit(B.pub, 'join', { name: 'Beto' }), { sent: true });
  assert.equal(out.length, 1);
  assert.equal(await node.receiveCommand(JSON.parse(JSON.stringify(out[0]))), true);
  assert.equal(node.world.getPlayerByPub(B.pub), null, 'not yet');
  node.step();
  assert.ok(node.world.getPlayerByPub(B.pub), 'applied at the start of the next tick');
  assert.equal(node.open.entries[1].at, 4, 'before tick 5 ran');
  run(node, 20);
  await node.cut();   // the open block too: the keeper's world is then exactly at the head
  await node.sealed();
  for (const b of node.blocks) assert.equal((await bNode.receiveBlock(b)).ok, true);
  assert.equal(bNode.head.hash, node.head.hash);
  assert.equal(bNode.world.stateHash(), node.world.stateHash());
  assert.equal(bNode.alarms.length, 0);
  // a command claiming a tick the keeper has not reached (it would make the block invalid) is left out
  const C = await newKey();
  const future = await chain.signCommand({ v: 1, g: node.gid, land: C.pub, seq: 1, tk: node.world.tickCount + 50, k: 'join', a: { name: 'Cleo' } }, C.sign);
  assert.equal(await node.receiveCommand(future), true);
  node.step();
  assert.equal(node.world.getPlayerByPub(C.pub), null);
  run(node, HZ - (node.world.tickCount % HZ));
  await node.sealed();
  for (const b of node.blocks.filter((x) => x.h > bNode.height)) assert.equal((await bNode.receiveBlock(b)).ok, true);
  // the keeper changes: B's node continues the chain from the head
  bNode.setKeeper(await newKey());
  bNode.keepers.add(bNode.keeper.pub);
  run(bNode, HZ);
  await bNode.sealed();
  assert.equal(bNode.height, node.height + 1);
  node.keepers.add(bNode.keeper.pub);
  node.setKeeper(null);
  assert.equal((await node.receiveBlock(bNode.blocks.at(-1))).ok, true, 'the old keeper follows the new one');
});

test('block validation: links, ticks, keeper, signatures, clock, fields', async () => {
  const A = await newKey();
  const node = await keeperNode({ lands: [A] });
  await node.submit(A.pub, 'join', { name: 'Ana' });
  run(node, 3 * HZ);
  await node.sealed();
  const [b1, b2] = node.blocks;
  const k = node.keeper;
  const fresh = () => chain.ChainNode.create({ world: makeWorld(), genesis: node.genesis, keepers: [k.pub], now: NOW });
  const f = await fresh();
  assert.equal(await f.checkBlock(b1), null);
  assert.equal(await f.checkBlock(b2), 'wrong height');
  assert.equal(await f.checkBlock({ ...b1, sig: b2.sig }), 'bad keeper signature');
  assert.equal(await f.checkBlock({ ...b1, state: 'f'.repeat(64) }), 'wrong hash');
  assert.equal(await f.checkBlock(await resign({ ...b1, prev: 'e'.repeat(64) }, k)), 'does not follow the head');
  assert.equal(await f.checkBlock(await resign({ ...b1, to: b1.from + HZ + 1 }, k)), 'bad tick range');
  assert.equal(await f.checkBlock(await resign({ ...b1, rules: 2 }, k)), 'needs rules version 2: update the game');
  assert.equal(await f.checkBlock({ ...b1, extra: 1 }), 'unexpected fields');
  const stranger = await newKey();
  assert.equal(await f.checkBlock(await resign({ ...b1, keeper: stranger.pub }, stranger)), 'not signed by a keeper');
  const tamperedCmd = { ...b1.cmds[0], c: { ...b1.cmds[0].c, a: { name: 'Eve' } } };
  assert.equal(await f.checkBlock(await resign({ ...b1, cmds: [tamperedCmd] }, k)), 'bad command signature');
  assert.equal(await f.checkBlock(await resign({ ...b1, cmds: [{ ...b1.cmds[0], at: b1.to }] }, k)), 'bad command tick');
  // a block that claims more ticks than the real time since t0
  const early = await chain.ChainNode.create({ world: makeWorld(), genesis: node.genesis, keepers: [k.pub], now: () => T0 - chain.CLOCK_SKEW_MS });
  assert.equal(await early.checkBlock(b1), 'claims ticks beyond the real time since the start');
  assert.equal(chain.maxTickAt(T0 + 2500, T0), 25);
  // a rejected block changes nothing
  const r = await f.receiveBlock(await resign({ ...b1, cmds: [tamperedCmd] }, k));
  assert.equal(r.ok, false);
  assert.equal(f.height, 0);
  assert.equal(f.world.players.size, 0);
  assert.equal((await f.receiveBlock(b1)).ok, true);
});

test('re-execution: another node reproduces the scripted game exactly, block by block, from the genesis', async () => {
  const A = await newKey(), B = await newKey();
  const node = await keeperNode({ lands: [A, B] });
  const digests = [];
  node.on('block', ({ block }) => digests.push(block.state));
  await scriptedGame(node, A, B);
  assert.ok(node.height >= 120, `blocks: ${node.height}`);
  assert.ok(node.blocks.every((b) => b.to - b.from === HZ), 'a block per second of world time');
  const kinds = new Set(node.blocks.flatMap((b) => b.cmds.map((e) => e.c?.k ?? e.i.k)));
  for (const k of ['join', 'cmd', 'tool', 'touch', 'offline']) assert.ok(kinds.has(k), `the game used ${k}`);
  // exported, sent as JSON text, re-run elsewhere
  const exp = JSON.parse(JSON.stringify(node.exportChain()));
  const seen = [];
  const r = await chain.replayChain(exp, { makeWorld, now: NOW });
  r.node.on('block', ({ block }) => seen.push(block.state));
  assert.ok(r.results.every((x) => x.ok), JSON.stringify(r.results.find((x) => !x.ok)));
  assert.deepEqual(r.alarms, []);
  assert.equal(r.node.head.hash, node.head.hash);
  assert.equal(r.world.stateHash(), node.world.stateHash());
  assert.equal(await chain.stateDigest(r.world, r.node.seqs), node.head.state);
  assert.equal(r.results.length, digests.length);
  // and a third node, twice the same
  const r2 = await chain.replayChain(exp, { makeWorld });
  assert.equal(r2.world.stateHash(), r.world.stateHash());
});

test('a GameHost with a ledger: joins, WebSocket commands and tool calls become signed commands; re-run equal', async () => {
  const A = await newKey();
  const keeper = await newKey();
  const world = new World({ seed: 1 });
  const node = await chain.ChainNode.create({ world, genesis: genesisOf(), keeper, landSigner: (pub, bytes) => A.sign(bytes), now: NOW });
  const host = new GameHost({ world, auth: createAuth(), hostIds: ['local:test'], ledger: node, log: () => {} });
  const msgs = [];
  const conn = host.open({ send: (m) => msgs.push(JSON.parse(JSON.stringify(m))), close: () => {} });
  const nonce = msgs[0].nonce;
  await host.receive(conn, { t: 'join', name: 'Ana', pub: A.pub, host: 'local:test', sig: await A.sign(enc.encode(joinText('local:test', nonce))) });
  const welcome = msgs.find((m) => m.t === 'welcome');
  assert.ok(welcome);
  assert.equal(msgs.find((m) => m.t === 'chain').genesis, node.gid, 'the page learns where the chain is');
  const me = world.getPlayerByPub(A.pub);
  host.advance(5);
  const units = [...world.units.values()].filter((u) => u.ownerId === me.id).map((u) => u.id);
  await host.receive(conn, JSON.stringify({ t: 'order', unitIds: units, order: { type: 'move', x: 50, z: 50 }, junk: 'x'.repeat(100) }));
  await host.receive(conn, { t: 'craft', recipe: 'nope' });
  assert.ok(msgs.some((m) => m.t === 'error' && /recipe/i.test(m.message)), 'errors still reach the player');
  await host.receive(conn, { t: 'tool', id: 1, name: 'get_land', args: {} });
  await host.receive(conn, { t: 'tool', id: 2, name: 'get_land', args: {} });   // same tick: no second touch
  await host.receive(conn, { t: 'tool', id: 3, name: 'set_land_info', args: { description: 'hello' } });
  await host.receive(conn, { t: 'tool', id: 4, name: 'nope', args: {} });
  const results = msgs.filter((m) => m.t === 'toolResult');
  assert.deepEqual(results.map((m) => [m.id, m.ok]), [[1, true], [2, true], [3, true], [4, false]]);
  assert.equal(world.plots[me.plotId].description, 'hello');
  const kinds = node.open.entries.concat(node.blocks.flatMap((b) => b.cmds)).map((e) => e.c?.k ?? e.i.k);
  assert.deepEqual(kinds.filter((k) => k === 'touch').length, 1);
  const order = node.blocks.flatMap((b) => b.cmds).concat(node.open.entries).find((e) => e.c?.a?.t === 'order');
  assert.equal(order.c.a.junk, undefined, 'only the command\'s own fields are signed');
  host.advance(25);
  await node.sealed();
  assert.ok(msgs.some((m) => m.t === 'chain' && m.height >= 1), 'block heights reach the page');
  host.closed(conn);
  assert.equal(me.online, false);
  host.advance(25);
  await node.sealed();
  assert.ok(node.open.entries.length === 0 || node.open.entries.every((e) => e.at >= node.head.tick));
  assert.ok(node.blocks.flatMap((b) => b.cmds).some((e) => e.i?.k === 'offline'), 'going offline is a keeper input');
  await node.cut();
  await node.sealed();
  const r = await chain.replayChain(JSON.parse(JSON.stringify(node.exportChain())), { makeWorld });
  assert.deepEqual(r.alarms, []);
  assert.equal(r.world.stateHash(), world.stateHash());
});

test('a block whose state hash differs raises an alarm; the node stays on the chain', async () => {
  const A = await newKey();
  const node = await keeperNode({ lands: [A] });
  await node.submit(A.pub, 'join', { name: 'Ana' });
  run(node, 6 * HZ);
  await node.sealed();
  const k = node.keeper;
  // the keeper lies about the state of block 3 (and re-links what follows)
  const blocks = [];
  let prev = null;
  for (const b of node.blocks) {
    let x = { ...b };
    if (prev) x.prev = prev.hash;
    if (b.h === 3) x.state = '0'.repeat(64);
    x = await resign(x, k);
    blocks.push(x);
    prev = x;
  }
  const f = await chain.ChainNode.create({ world: makeWorld(), genesis: node.genesis, keepers: [k.pub] });
  const alarms = [];
  f.on('alarm', (a) => alarms.push(a));
  const results = [];
  for (const b of blocks) results.push(await f.receiveBlock(b));
  assert.ok(results.every((r) => r.ok), 'all accepted: the hash is an alarm, not a vote');
  assert.equal(alarms.length, 1);
  assert.equal(alarms[0].height, 3);
  assert.equal(alarms[0].expected, '0'.repeat(64));
  assert.equal(alarms[0].got, node.blocks[2].state);
  assert.equal(f.height, node.height, 'still on the chain');
  assert.equal(f.world.stateHash(), node.world.stateHash());
});

test('one chain: the branch with more of the older lands active wins, then the later tick, then the lower hash', () => {
  const L = ['a'.repeat(64), 'b'.repeat(64), 'c'.repeat(64)];
  const NEW = 'd'.repeat(64);
  const blk = (to, lands, hash = 'f'.repeat(64)) => ({ to, hash, cmds: lands.map((land) => ({ at: to - 1, c: { land } })) });
  const ctx = { nowMs: T0 + 1000 * 1000, t0: T0, lands: L };
  assert.equal(chain.chooseBranch([blk(100, [L[0]])], [blk(90, [L[1]]), blk(95, [L[2]])], ctx), 'b', 'two older lands beat one');
  assert.equal(chain.chooseBranch([blk(90, [L[0], L[0], L[0]])], [blk(100, [L[1]])], ctx), 'b', 'lands are counted, not commands');
  assert.equal(chain.chooseBranch([blk(100, [L[0], NEW])], [blk(90, [L[1], L[2]])], ctx), 'b', 'a land born after the fork does not count');
  assert.equal(chain.chooseBranch([blk(100, [L[0]])], [blk(120, [L[1]])], ctx), 'b', 'tie: the higher tick');
  assert.equal(chain.chooseBranch([blk(100, [L[0]], '9'.repeat(64))], [blk(100, [L[1]], '1'.repeat(64))], ctx), 'b', 'tie: the lower hash');
  assert.equal(chain.chooseBranch([blk(100, [L[0]], '1'.repeat(64))], [blk(100, [L[1]], '9'.repeat(64))], ctx), 'a');
  // a branch claiming ticks beyond now - t0 is out, however active
  const future = (1000 + 10) * HZ;
  assert.equal(chain.chooseBranch([blk(100, [L[0]])], [blk(future, L)], ctx), 'a');
  assert.equal(chain.chooseBranch([blk(future, L)], [blk(100, [])], ctx), 'b');
});

test('one chain: a node moves to the winning branch, re-run from the fork, and is told what it lost', async () => {
  const A = await newKey(), B = await newKey(), C = await newKey();
  const k1 = await newKey(), k2 = await newKey();
  const n1 = await keeperNode({ keeper: k1, lands: [A, B, C] });
  for (const l of [A, B, C]) await n1.submit(l.pub, 'join', { name: l.pub.slice(0, 4) });
  run(n1, 5 * HZ);
  await n1.sealed();
  const fork = n1.height;
  // n2: a copy of the chain up to the fork that becomes a keeper of its own (a network split)
  const r = await chain.replayChain(n1.exportChain(), { makeWorld });
  const n2 = r.node;
  n2.landSigner = (pub, bytes) => n1.signers.get(pub).sign(bytes);
  n2.makeWorld = makeWorld;
  n2.setKeeper(k2);
  n1.keepers.add(k2.pub);
  n2.keepers.add(k1.pub);
  // side 1: only A plays, for longer; side 2: B and C play
  const pa = n1.world.getPlayerByPub(A.pub);
  await n1.submit(A.pub, 'tool', { name: 'set_land_info', args: { description: 'side 1' } });
  run(n1, 8 * HZ);
  await n2.submit(B.pub, 'tool', { name: 'set_land_info', args: { description: 'side 2 B' } });
  await n2.submit(C.pub, 'tool', { name: 'set_land_info', args: { description: 'side 2 C' } });
  run(n2, 4 * HZ);
  await n1.sealed(); await n2.sealed();
  const a = n1.blocks.filter((b) => b.h > fork), b = n2.blocks.filter((x) => x.h > fork);
  const lands = [A.pub, B.pub, C.pub];
  assert.equal(chain.chooseBranch(a, b, { nowMs: NOW(), t0: T0, lands }), 'b');
  assert.equal(chain.chooseBranch(b, a, { nowMs: NOW(), t0: T0, lands }), 'a', 'symmetric: n2 keeps its branch');
  const reorgs = [];
  n1.on('reorg', (x) => reorgs.push(x));
  const res = await n1.adoptBranch(fork, b);
  assert.equal(res.ok, true, res.error);
  assert.equal(reorgs.length, 1);
  assert.equal(reorgs[0].discardedTicks, 8 * HZ);
  assert.equal(reorgs[0].discardedBlocks, 8);
  assert.equal(n1.head.hash, n2.head.hash);
  assert.equal(n1.world.stateHash(), n2.world.stateHash());
  assert.equal(n1.world.plots[pa.plotId].description, '', 'side 1 was discarded');
  assert.deepEqual(n1.blocks.map((x) => x.h), Array.from({ length: n1.height }, (_, i) => i + 1), 'the kept blocks are the new branch, each once');
  assert.deepEqual(n1.exportChain().blocks.map((x) => x.hash), n2.exportChain().blocks.map((x) => x.hash));
  // n1 keeps working as a keeper on the new branch, and n2 accepts what it makes after a keeper change
  n1.setKeeper(k1);
  run(n1, HZ);
  await n1.sealed();
  n2.setKeeper(null);
  assert.equal((await n2.receiveBlock(n1.blocks.at(-1))).ok, true);
  // a branch with a bad block is refused and changes nothing
  const before = n1.world.stateHash();
  const bad = await n2.adoptBranch(fork, [{ ...b[0], sig: b[1].sig }, ...b.slice(1)]);
  assert.equal(bad.ok, false);
  assert.equal(n1.world.stateHash(), before);
});

test('a rule changes at height H without a reset: old rule before H, new after, same hashes on every node', async () => {
  const H = 4;
  const EMPTY_MS_V2 = 60 * 1000;
  const versions = [RULE_VERSIONS[0], {
    v: 2, id: 'a'.repeat(64), heights: { world: H }, note: 'test: lands left empty are reclaimed after 1 minute',
    upgrade: (w) => w.setReclaimRules({ emptyMs: EMPTY_MS_V2 }),
  }];
  const A = await newKey(), B = await newKey();
  const node = await keeperNode({ genesis: genesisOf('world'), lands: [A, B], versions });
  await node.submit(A.pub, 'join', { name: 'Ana' });
  await node.submit(B.pub, 'join', { name: 'Beto' });
  const pb = node.world.getPlayerByPub(B.pub);
  node.input('offline', { id: pb.id });
  const oldMs = node.world.reclaimRules.emptyMs;
  // in the middle of each block: the rule in force
  const during = [];
  for (let h = 1; h <= H + 1; h++) {
    run(node, HZ / 2);
    during.push({ h, emptyMs: node.world.reclaimRules.emptyMs, v: rulesVersion(node.world) });
    run(node, HZ / 2);
  }
  assert.deepEqual(during.map((d) => d.v), [1, 1, 1, 2, 2]);
  assert.equal(during[H - 2].emptyMs, oldMs, 'old rule before H');
  assert.equal(during[H - 1].emptyMs, EMPTY_MS_V2, 'new rule from H');
  run(node, 3 * 60 * HZ);   // three game minutes
  await node.sealed();
  assert.deepEqual(node.blocks.slice(0, H + 1).map((b) => b.rules), [1, 1, 1, 2, 2]);
  assert.equal(rulesVersion(node.world), 2);
  assert.equal(node.world.plots[pb.plotId].ownerId, null, 'the new rule acted: B\'s empty land was reclaimed after a minute');
  // a node with the same code re-runs from the genesis: same hashes, no alarm
  const exp = JSON.parse(JSON.stringify(node.exportChain()));
  const r = await chain.replayChain(exp, { makeWorld, versions });
  assert.ok(r.results.every((x) => x.ok));
  assert.deepEqual(r.alarms, []);
  assert.equal(r.node.head.hash, node.head.hash);
  assert.equal(r.world.reclaimRules.emptyMs, EMPTY_MS_V2);
  // a node still running the old code stops at H and says why
  const old = await chain.replayChain(exp, { makeWorld });
  assert.equal(old.node.height, H - 1);
  assert.equal(old.results.at(-1).error, 'needs rules version 2: update the game');
  // a solo chain switches at the block after its keeper started with the new code, and records it
  const solo = await keeperNode({ lands: [A], versions });
  await solo.submit(A.pub, 'join', { name: 'Ana' });
  run(solo, 2 * HZ);
  assert.equal(solo.scheduleUpgrade(2), true);
  run(solo, 2 * HZ);
  await solo.sealed();
  assert.deepEqual(solo.blocks.map((b) => b.rules), [1, 1, 2, 2]);
  assert.deepEqual(solo.exportChain().upgrades, [{ v: 2, height: 3 }]);
  const rs = await chain.replayChain(JSON.parse(JSON.stringify(solo.exportChain())), { makeWorld, versions });
  assert.deepEqual(rs.alarms, []);
  assert.equal(rs.node.head.hash, solo.head.hash);
});

test('checkpoints and pruning: history is bounded, an export starts at the oldest checkpoint and re-runs', async () => {
  const A = await newKey();
  const node = await keeperNode({ lands: [A] });
  await node.submit(A.pub, 'join', { name: 'Ana' });
  const total = chain.SNAPSHOT_EVERY * (chain.KEEP_CHECKPOINTS + 1) + 7;
  run(node, total * HZ);
  await node.sealed();
  assert.equal(node.height, total);
  assert.equal(node.checkpoints.length, chain.KEEP_CHECKPOINTS);
  const base = node.base;
  assert.equal(base.height, chain.SNAPSHOT_EVERY * 2);
  assert.equal(node.blocks[0].h, base.height + 1, 'blocks behind the oldest checkpoint are pruned');
  assert.equal(node.blocks.length, total - base.height);
  const exp = JSON.parse(JSON.stringify(node.exportChain()));
  assert.ok(exp.base.snapshot && !/aiSecret/.test(exp.base.snapshot), 'the base snapshot travels without secrets');
  const r = await chain.replayChain(exp, { makeWorld });
  assert.ok(r.results.every((x) => x.ok));
  assert.deepEqual(r.alarms, []);
  assert.equal(r.node.head.hash, node.head.hash);
  // a snapshot whose hash a block does not commit to is refused as a base
  const forged = JSON.parse(exp.base.snapshot);
  forged.players[0].stock.wood = 999;
  const bad = await chain.replayChain({ ...exp, base: { ...exp.base, snapshot: JSON.stringify(forged) }, blocks: exp.blocks.slice(0, 3) }, { makeWorld });
  assert.equal(bad.alarms[0]?.why, 'the saved world does not match its chain');
  assert.equal(bad.alarms[0]?.height, exp.base.height);
});

test('start-up from a snapshot (no replay from the genesis), and an old save as the anchor of a new chain', async () => {
  const A = await newKey();
  const keeper = await newKey();
  const node = await keeperNode({ keeper, lands: [A] });
  await node.submit(A.pub, 'join', { name: 'Ana' });
  run(node, 25);
  let saved = null;
  node.on('block', ({ snapshot }) => { if (snapshot) saved = { snapshot, head: node.headData(), blocks: node.blocks.slice(), base: node.base }; });
  await node.cut({ snapshot: true });   // what the tab does when it saves: a short block, then the world at its end
  assert.ok(saved);
  assert.equal(saved.head.tick, 25);
  // a new tab: the world from the snapshot, the chain from its head
  const world = new World({ seed: 1 });
  world.loadState(JSON.parse(saved.snapshot.text));
  const n2 = await chain.ChainNode.create({
    world, genesis: node.genesis, keeper, landSigner: (pub, b) => A.sign(b), base: saved.base, head: saved.head, blocks: saved.blocks, now: NOW,
  });
  assert.deepEqual(n2.alarms, []);
  assert.equal(n2.head.hash, node.head.hash);
  await n2.submit(A.pub, 'touch', {});
  assert.equal(n2.open.entries[0].c.seq, 2, 'sequence numbers continue from the snapshot');
  run(n2, 2 * HZ);
  await n2.cut();
  await n2.sealed();
  const r = await chain.replayChain(JSON.parse(JSON.stringify(n2.exportChain())), { makeWorld });
  assert.ok(r.results.every((x) => x.ok));
  assert.deepEqual(r.alarms, []);
  assert.equal(r.world.stateHash(), n2.world.stateHash());
  // a damaged snapshot raises the alarm at start-up
  const w3 = new World({ seed: 1 });
  const data = JSON.parse(saved.snapshot.text);
  data.players[0].stock.food = 1;
  w3.loadState(data);
  const n3 = await chain.ChainNode.create({ world: w3, genesis: node.genesis, keeper, base: saved.base, head: saved.head });
  assert.equal(n3.alarms.length, 1);
  // a world saved before chains: it becomes the anchor (height 0) of a chain, nothing is lost
  const old = new World({ seed: 1 });
  old.join('Old', A.pub);
  old.tick(77);
  const text = JSON.stringify(old.snapshot());
  const w4 = new World({ seed: 1 });
  w4.loadState(JSON.parse(text));
  const base = await chain.ChainNode.anchorFrom(w4, node.genesis);
  assert.equal(base.tick, 77);
  assert.notEqual(base.hash, node.gid);
  const n4 = await chain.ChainNode.create({ world: w4, genesis: node.genesis, keeper, landSigner: (pub, b) => A.sign(b), base, now: NOW });
  assert.equal(w4.getPlayerByPub(A.pub).name, 'Old');
  await n4.submit(A.pub, 'tool', { name: 'set_land_info', args: { description: 'kept' } });
  run(n4, 2 * HZ);
  await n4.cut();
  await n4.sealed();
  assert.equal(n4.blocks[0].prev, base.hash);
  assert.deepEqual(n4.blocks.map((b) => [b.from, b.to]), [[77, 80], [80, 90], [90, 97]], 'blocks end at whole seconds of world time');
  const r4 = await chain.replayChain(JSON.parse(JSON.stringify(n4.exportChain())), { makeWorld });
  assert.ok(r4.results.every((x) => x.ok));
  assert.deepEqual(r4.alarms, []);
  assert.equal(r4.world.stateHash(), w4.stateHash());
});

test('the keeper key signs blocks only; a land key signs commands only (hex formats)', async () => {
  const A = await newKey();
  const node = await keeperNode({ lands: [A] });
  await node.submit(A.pub, 'join', { name: 'Ana' });
  run(node, HZ);
  await node.sealed();
  const b = node.blocks[0];
  assert.match(b.hash, /^[0-9a-f]{64}$/);
  assert.match(b.sig, /^[0-9a-f]{128}$/);
  assert.equal(b.hash, await chain.blockHash(b));
  assert.equal(await chain.verifySig(A.pub, b.sig, chain.blockText(chain.blockBody(b))), false);
  assert.equal(await chain.verifySig(node.keeper.pub, b.cmds[0].s, chain.commandText(b.cmds[0].c)), false);
  assert.equal(toHex(new Uint8Array([1, 255])), '01ff');
});

test('a save made before its blocks are sealed: the world as it is and the drafts; the next start-up seals them', async () => {
  const A = await newKey();
  const keeper = await newKey();
  const node = await keeperNode({ keeper, lands: [A] });
  await node.submit(A.pub, 'join', { name: 'Ana' });
  run(node, 23);
  await node.submit(A.pub, 'touch', {});
  run(node, 2);
  // what the tab writes when it closes, before anything is cut, hashed or signed (no await here)
  const st = node.saveState();
  const text = JSON.stringify(node.world.snapshot());
  assert.equal(node.height, 0, 'nothing sealed yet');
  assert.deepEqual(st.pending.map((d) => [d.h, d.from, d.to, d.stateText === null]), [[1, 0, 10, false], [2, 10, 20, false], [3, 20, 25, true]]);
  const saved = JSON.parse(JSON.stringify({ text, ...st, base: node.base }));
  // the tab is gone; a new one starts from that save and seals the drafts with the keeper key
  const start = async (pending) => {
    const world = new World({ seed: 1 });
    world.loadState(JSON.parse(saved.text));
    return chain.ChainNode.create({ world, genesis: node.genesis, keeper, landSigner: (pub, b) => A.sign(b), base: saved.base, head: saved.head, blocks: [], pending, now: NOW });
  };
  const n2 = await start(saved.pending);
  assert.deepEqual(n2.alarms, []);
  assert.equal(n2.height, 3);
  assert.equal(n2.head.tick, 25);
  // the same blocks as the closing tab would have sealed had it cut there
  await node.cut();
  await node.sealed();
  assert.equal(n2.head.hash, node.head.hash);
  await n2.submit(A.pub, 'touch', {});
  run(n2, HZ);
  await n2.cut();
  await n2.sealed();
  const r = await chain.replayChain(JSON.parse(JSON.stringify(n2.exportChain())), { makeWorld });
  assert.ok(r.results.every((x) => x.ok), JSON.stringify(r.results.find((x) => !x.ok)));
  assert.deepEqual(r.alarms, []);
  assert.equal(r.world.stateHash(), n2.world.stateHash());
  // drafts that do not follow the saved head are refused
  await assert.rejects(start(saved.pending.slice(1)));
  // a command recorded before any tick ran in the open block is saved too: its block holds the next tick
  await n2.submit(A.pub, 'touch', {});
  const st2 = n2.saveState();
  assert.deepEqual(st2.pending.map((d) => [d.from, d.to, d.cmds.map((e) => e.at)]), [[n2.world.tickCount, n2.world.tickCount + 1, [n2.world.tickCount]]]);
  n2.step();
  assert.ok(n2.saveState());
  // at the head: no drafts
  const n3 = await keeperNode({ lands: [A] });
  assert.deepEqual(n3.saveState(), { head: n3.headData(), pending: null });
});

/** What a closing tab writes (ChainNode.saveState and the world as it is), through JSON. */
function closeSave(node) {
  const st = node.saveState();
  return JSON.parse(JSON.stringify({ text: JSON.stringify(node.world.snapshot()), ...st, base: node.base, blocks: node.blocks }));
}

/** A new tab started from such a save: it seals the drafts with the keeper key. */
function startFrom(saved, { genesis, keeper, lands }) {
  const world = new World({ seed: genesis.seed });
  world.loadState(JSON.parse(saved.text));
  const signers = new Map(lands.map((l) => [l.pub, l]));
  return chain.ChainNode.create({
    world, genesis, keeper, now: NOW, landSigner: (pub, b) => signers.get(pub).sign(b), makeWorld,
    base: saved.base, head: saved.head, blocks: saved.blocks, pending: saved.pending,
  });
}

/** Every block of a node passes a follower's receiveBlock and the export replays without alarm. */
async function assertFollowersAccept(node) {
  const f = await chain.ChainNode.create({ world: makeWorld(), genesis: node.genesis, keepers: [node.keeper.pub], now: NOW });
  for (const b of node.blocks) {
    const r = await f.receiveBlock(JSON.parse(JSON.stringify(b)));
    assert.equal(r.ok, true, `block ${b.h} [${b.from}, ${b.to}) entries at ${b.cmds.map((e) => e.at)}: ${r.error}`);
    assert.equal(r.alarm, null, `block ${b.h}: state alarm`);
  }
  const r = await chain.replayChain(JSON.parse(JSON.stringify(node.exportChain())), { makeWorld, now: NOW });
  assert.ok(r.results.every((x) => x.ok), JSON.stringify(r.results.find((x) => !x.ok)));
  assert.deepEqual(r.alarms, []);
  return r;
}

test('an order recorded after the last tick of the open block, then a save and a restart: the sealed chain replays', async () => {
  const A = await newKey();
  const keeper = await newKey();
  const genesis = genesisOf();
  for (const kind of ['command', 'keeper input', 'command at the first tick of the block']) {
    const node = await keeperNode({ keeper, lands: [A], genesis });
    await node.submit(A.pub, 'join', { name: 'Ana' });
    run(node, kind === 'command at the first tick of the block' ? HZ : HZ + 3);
    await node.sealed();
    const tick = node.world.tickCount;
    // the player clicks (or the AI calls) and the tab closes before the next tick runs
    if (kind === 'keeper input') node.input('offline', { id: node.world.getPlayerByPub(A.pub).id });
    else await node.submit(A.pub, 'touch', {});
    const saved = closeSave(node);
    const open = saved.pending.at(-1);
    assert.deepEqual([open.from, open.to, open.cmds.map((e) => e.at)], [HZ * Math.floor(tick / HZ), tick + 1, [tick]], `${kind}: the open block holds the tick after its last entry`);
    for (const d of saved.pending) assert.ok(d.cmds.every((e) => e.at >= d.from && e.at < d.to), `${kind}: every entry inside its draft`);
    assert.equal(saved.head.seqs[A.pub], 1, `${kind}: the saved head carries the sequence numbers at the head`);
    const n2 = await startFrom(saved, { genesis, keeper, lands: [A] });
    assert.deepEqual(n2.alarms, [], kind);
    assert.equal(n2.head.tick, tick + 1, `${kind}: start-up ran the tick the order needed`);
    assert.equal(n2.world.tickCount, tick + 1);
    const r = await assertFollowersAccept(n2);
    assert.equal(r.world.stateHash(), n2.world.stateHash(), `${kind}: the replay applies the order`);
    if (kind !== 'keeper input') assert.equal(r.node.seqs.get(A.pub), 2, `${kind}: the replay applies the order`);
    // the same chain as the tab would have made had it lived one more tick
    node.step();
    await node.cut();
    await node.sealed();
    assert.equal(n2.head.hash, node.head.hash, kind);
    // the restarted tab goes on: its next blocks follow
    await n2.submit(A.pub, 'touch', {});
    run(n2, 2 * HZ);
    await n2.sealed();
    await assertFollowersAccept(n2);
  }
});

test('a draft whose entry is not inside its ticks is refused at start-up, never signed; cut waits for the tick after an entry', async () => {
  const A = await newKey();
  const keeper = await newKey();
  const genesis = genesisOf();
  const node = await keeperNode({ keeper, lands: [A], genesis });
  await node.submit(A.pub, 'join', { name: 'Ana' });
  run(node, HZ + 3);
  await node.sealed();
  await node.submit(A.pub, 'touch', {});
  const saved = closeSave(node);
  // what the first version wrote: the open block ending at the saved tick, its entry at that tick
  const bad = JSON.parse(JSON.stringify(saved));
  bad.pending.at(-1).to = node.world.tickCount;
  await assert.rejects(startFrom(bad, { genesis, keeper, lands: [A] }), /bad command tick|do not end/);
  const bad2 = JSON.parse(JSON.stringify(saved));
  bad2.pending.at(-1).cmds[0].at = node.world.tickCount + 1;
  await assert.rejects(startFrom(bad2, { genesis, keeper, lands: [A] }), /invalid/);
  // the saved head's sequence numbers are those of the head: a draft replaying one is refused
  const bad3 = JSON.parse(JSON.stringify(saved));
  bad3.head.seqs[A.pub] = 2;
  await assert.rejects(startFrom(bad3, { genesis, keeper, lands: [A] }), /replayed command/);
  // the keeper does not cut a block that would end at an entry's own tick: the next step does
  assert.equal(node.cut(), null);
  const k2 = await newKey();
  assert.throws(() => node.setKeeper(k2), /run a tick first/);
  assert.equal(node.keeper.pub, keeper.pub);
  node.step();
  await node.cut();
  await node.sealed();
  assert.equal(node.open.entries.length, 0);
  await assertFollowersAccept(node);
});

test('a block still being checked when the node becomes keeper is refused; the world is unchanged', async () => {
  const A = await newKey();
  const node = await keeperNode({ lands: [A] });
  await node.submit(A.pub, 'join', { name: 'Ana' });
  run(node, 2 * HZ);
  await node.sealed();
  const f = await chain.ChainNode.create({ world: makeWorld(), genesis: node.genesis, keepers: [node.keeper.pub], now: NOW });
  assert.equal((await f.receiveBlock(node.blocks[0])).ok, true);
  const next = await newKey();
  const late = f.receiveBlock(node.blocks[1]);   // in signature checks...
  for (let i = 0; i < 3; i++) await Promise.resolve();
  f.setKeeper(next);                              // ...when this node takes over and ticks
  run(f, 3);
  const r = await late;
  assert.equal(r.ok, false);
  assert.equal(f.height, 1);
  assert.equal(f.world.tickCount, HZ + 3);
  run(f, HZ - 3);
  await f.sealed();
  assert.equal(f.height, 2);
  assert.equal(f.blocks.at(-1).from, f.blocks.at(-2).to, 'its own next block follows its head');
});

test('the keeper never cuts a block its own validator rejects: entries and size budgets, per land', async () => {
  const keeper = await newKey(), me = await newKey();
  const node = await keeperNode({ keeper, lands: [me] });
  await node.submit(me.pub, 'join', { name: 'Me' });
  node.step();
  const follower = await chain.ChainNode.create({ world: makeWorld(), genesis: node.genesis, keepers: [keeper.pub], now: NOW });
  const touch = (k, seq) => chain.signCommand({ v: 1, g: node.gid, land: k.pub, seq, tk: node.world.tickCount, k: 'touch', a: {} }, k.sign);
  // one land floods: it may not fill the waiting list
  const L = await newKey();
  let accepted = 0;
  for (let seq = 1; seq <= chain.MAX_LAND_ENTRIES + 20; seq++) if (await node.receiveCommand(await touch(L, seq))) accepted++;
  assert.equal(accepted, chain.MAX_LAND_ENTRIES, 'one land may not fill the waiting list');
  // twelve more lands: more entries than one block may hold
  const lands = await Promise.all(Array.from({ length: 12 }, () => newKey()));
  for (const k of lands) for (let seq = 1; seq <= chain.MAX_LAND_ENTRIES; seq++) assert.equal(await node.receiveCommand(await touch(k, seq)), true);
  node.step();
  assert.equal(node.open.entries.length, chain.MAX_BLOCK_ENTRIES - chain.KEEPER_INPUT_RESERVE, 'the open block is filled to its budget');
  // the keeper's own command in a full block is refused, not recorded beyond the budget
  await assert.rejects(node.submit(me.pub, 'touch', {}), /busy/);
  node.input('offline', { id: node.world.getPlayerByPub(me.pub).id });   // keeper inputs still fit
  run(node, HZ - (node.world.tickCount % HZ));
  // three lands send big tool calls: more characters than a block holds
  const big = 'x'.repeat(150 * 1024);
  const bigLands = await Promise.all(Array.from({ length: 3 }, () => newKey()));
  for (const k of bigLands) {
    for (let seq = 1; seq <= 20; seq++) {
      const m = await chain.signCommand({ v: 1, g: node.gid, land: k.pub, seq, tk: node.world.tickCount, k: 'tool', a: { name: 'set_land_info', args: { description: big } } }, k.sign);
      assert.equal(await node.receiveCommand(m), true);
    }
  }
  run(node, 4 * HZ);
  await node.sealed();
  for (const b of node.blocks) {
    assert.ok(b.cmds.length <= chain.MAX_BLOCK_ENTRIES);
    assert.ok(chain.blockText(chain.blockBody(b)).length <= chain.MAX_BLOCK_CHARS);
    const r = await follower.receiveBlock(b);
    assert.equal(r.ok, true, `block ${b.h}: ${r.error}`);
  }
  assert.equal(follower.head.hash, node.head.hash);
  const applied = node.blocks.flatMap((b) => b.cmds).filter((e) => e.c);
  assert.equal(applied.length, 1 + chain.MAX_LAND_ENTRIES * 13 + 60, 'every accepted command was applied, the rest in later blocks');
  const bigBlocks = new Set(node.blocks.filter((b) => b.cmds.some((e) => e.c?.k === 'tool')).map((b) => b.h));
  assert.ok(bigBlocks.size > 1, 'the big commands were spread over several blocks');
});
