// The player's AI in the World (delivery ai-in-world; docs/plan/stage2.md "The AI helper", "The World on
// the site"; NOTES.md "The AI in the World"), on SIMULATED time (test/lib/sim-world.js): real WorldNodes
// on a virtual clock and an in-memory network of RelayCore relays, each with the page's GameHost on its
// chain through client/world-host.js WorldLedger, exactly as the tab's worker runs them. What an AI's
// tool call answers on the keeper and on a follower (the result recorded for it in the block that holds
// it, equal to the Node host's for the same call), across a keeper change and a move to another branch
// (resent, answered once), bounded (timeout), refused at once with a reason (catching up, no land, no
// World here), the AI's share of the land's budget (a rate error with the time to wait; the player's own
// orders are not limited), the largest call the schemas allow (200 parts: sizes measured), and the page's
// AI link (client/ai-link.js) across a GameHost made again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../sim/world.js';
import { GameHost } from '../sim/host.js';
import { callTool } from '../sim/tools.js';
import { PART, PART_MATERIALS, SHAPES, START } from '../sim/rules.js';
import { CONFIG } from '../sim/config.js';
import { MAX_COMMAND_CHARS, MAX_BLOCK_CHARS, MAX_LAND_CHARS, blockText, blockBody, commandText } from '../sim/chain.js';
import { WORLD_NODE, callRefusal, memoryChainStore } from '../sim/world-node.js';
import { WorldLedger, watchAnswer, receiveFromPage } from '../client/world-host.js';
import { AiLink, HOST_MAX_CHARS, REST_AFTER_MS, FIRST_PORT_WAIT_MS } from '../client/ai-link.js';
import { LINK_PROTOCOL, randomB64, startPake } from '../client/link-crypto.js';
import { RELAY_PROTO } from '../sim/relay-proto.js';
import { simTest, SIM_TEST, GENESIS, live, hasLand, keeperOf } from './lib/sim-world.js';
import { MemPorts } from './lib/mem-ws.js';
import { strangerRosters } from './lib/sim-fixtures.js';

const KEEP = { ...SIM_TEST, termBlocks: 1000 };   // one keeper for the whole test unless it says otherwise
const TWO = 'wss://two.sim';
const on = (url) => ({ own: [url], reserve: [] });

/**
 * The page of node `n`: a GameHost on its chain through WorldLedger, its rate windows on the (virtual) real
 * clock, and the worker's receiveFromPage in front of it (as client/world-host.js syncHost and its 'recv'
 * make them), one connection joined as the node's land. call(name, args) sends a tool call and waits
 * (virtual time) for its toolResult; fire() sends one without waiting. results/counts: every toolResult by
 * id; at: when each was answered.
 */
async function pageOf(W, n) {
  const ledger = new WorldLedger(n, n.chain);
  const host = new GameHost({ world: n.chain.world, ledger, log: () => {}, clock: () => W.now() / 1000 });
  const P = { n, ledger, host, chain: n.chain, results: new Map(), counts: new Map(), at: new Map(), errors: [], n2: 0 };
  const take = (x) => {
    if (x.t === 'toolResult') { P.results.set(x.id, x); P.counts.set(x.id, (P.counts.get(x.id) || 0) + 1); P.at.set(x.id, W.now()); }
    if (x.t === 'error') P.errors.push(x.message);
  };
  P.conn = host.open({
    send: (m) => take(JSON.parse(JSON.stringify(m))),   // as the page receives it (JSON text)
    close: () => {},
  });
  await W.run(host.receive(P.conn, { t: 'join', name: n.label, pub: n.me }));
  assert.equal(host.playerCount, 1, `${n.label}'s page joined its land`);
  const send = (text) => receiveFromPage(host, P.conn, text, n, (out) => take(JSON.parse(out)));
  P.fire = (name, args = {}) => { const id = `ai:${++P.n2}`; send(JSON.stringify({ t: 'tool', id, name, args })); return id; };
  P.wait = async (id, ms = 30000) => { await W.until(() => P.results.has(id), ms, `${n.label}: answer to ${id}`); return P.results.get(id); };
  P.call = async (name, args = {}, ms) => P.wait(P.fire(name, args), ms);
  P.order = (msg) => send(JSON.stringify(msg));
  P.dispose = () => { host.dispose(); ledger.dispose(); };
  return P;
}

/** What the Node host answers for the same call on a copy of the node's World as it is now (callTool, as GameHost does without a ledger). */
function nodeHost(n, name, args) {
  const w = new World({ seed: GENESIS.seed });
  w.loadState(JSON.parse(JSON.stringify(n.chain.world.snapshot())));
  const p = w.getPlayerByPub(n.me);
  try { return { ok: true, result: JSON.parse(JSON.stringify(callTool(w, p.id, name, args))) }; } catch (e) { return { ok: false, error: e.message }; }
}
const answerOf = (m) => (m.ok ? { ok: true, result: m.result } : { ok: false, error: m.error });

/** Small parts on the land's free corner (each costs 1 wood: the start stock has 10). */
const smallWall = (i = 0) => ({ parts: [0, 1].map((k) => ({ shape: 'box', material: 'wood', x: 2 + i * 0.5 + k * 0.2, y: 0, z: 22.5, sx: 0.1, sy: 0.1, sz: 0.1 })) });

/** The commands of `land` in `n`'s kept blocks whose tool call matches. */
const toolEntries = (n, land, pred) => n.chain.blocks.flatMap((b) => b.cmds.filter((e) => e.c && e.c.land === land && e.c.k === 'tool' && pred(e.c.a)).map((e) => ({ h: b.h, e })));
const partsOf = (n, land) => { const w = n.chain.world; const p = w.getPlayerByPub(land); return w.getPlot(p.plotId).parts.length; };

/** A World of `names` nodes on one relay: the first founds and keeps, the others claim and follow. */
async function world(W, names, { testOnly = KEEP, relays } = {}) {
  const ns = [];
  for (const x of names) {
    const n = await W.node(x, { testOnly, ...(relays ? { relays } : {}) });
    await W.run(n.start());
    await W.until(() => hasLand(n), 40000, `${x} has a land`);
    ns.push(n);
  }
  await W.oneChain(ns, { minHeight: 3 });
  return ns;
}

// ---------- answers ----------

simTest('a tool call answers with the result recorded in its block, on the keeper and on a follower, equal to the Node host\'s', async (W, t) => {
  const [A, B] = await world(W, ['A', 'B']);
  assert.ok(A.chain.isKeeper && !B.chain.isKeeper);
  const PA = await pageOf(W, A), PB = await pageOf(W, B);
  const calls = [
    ['place_parts', smallWall(0)],
    ['craft', { recipe: 'no_such_recipe' }],
    ['set_land_info', { name: 'Field of tests' }],
    ['order_units', { unit_ids: ['nobody'], order: { type: 'idle' } }],
    ['place_parts', { parts: [{ shape: 'box', material: 'wood', x: 40, y: 0, z: 1, sx: 1, sy: 1, sz: 1 }] }],   // outside the land: an error
  ];
  for (const P of [PA, PB]) {
    for (const [name, args] of calls) {
      const want = nodeHost(P.n, name, args);
      const t0 = W.now();
      const got = await P.call(name, args);
      const ms = W.now() - t0;
      assert.deepEqual(answerOf(got), want, `${P.n.label} (${P.n.chain.isKeeper ? 'keeper' : 'follower'}) ${name}: the Node host's answer`);
      assert.ok(ms <= 2500, `${P.n.label} ${name} answered within one block or two (${ms} ms)`);
      t.diagnostic(`${P.n.label} ${P.n.chain.isKeeper ? 'keeper' : 'follower'} ${name}: ${got.ok ? 'ok' : `error "${got.error.slice(0, 50)}"`} in ${ms} ms`);
    }
  }
  // it is the chain's: the follower's place_parts is a tool command of its land in a block, applied once
  const held = toolEntries(A, B.me, (a) => a.name === 'place_parts');
  assert.equal(held.length, 2, 'both of B\'s place_parts calls are commands of B\'s land in A\'s blocks');
  await W.oneChain([A, B], { minHeight: A.chain.head.height });
  assert.equal(partsOf(A, B.me), 2, 'two parts on B\'s land (the second call failed and placed nothing)');
  // read-only calls answer at once from the tab's World, with no command
  const seq0 = B.chain.issued.get(B.me) || 0;
  const t1 = W.now();
  const land = await PB.call('get_land');
  assert.ok(land.ok && land.result.land.id === B.chain.world.getPlayerByPub(B.me).plotId);
  assert.ok(W.now() - t1 < 50, 'a read-only call answers at once');
  assert.equal(B.chain.issued.get(B.me) || 0, seq0, 'and sends no command');
  assert.equal([...PA.counts.values(), ...PB.counts.values()].filter((x) => x !== 1).length, 0, 'every call answered exactly once');
  PA.dispose(); PB.dispose();
});

simTest('the largest call the schemas allow (place_parts, 200 parts of the longest numbers) fits a command and a block; it is answered as on the Node host', async (W, t) => {
  const [A, B] = await world(W, ['A', 'B']);
  const PB = await pageOf(W, B);
  const shape = Object.keys(SHAPES).sort((x, y) => y.length - x.length)[0];
  const material = [...PART_MATERIALS].sort((x, y) => y.length - x.length)[0];
  const S = CONFIG.PLOT_SIZE;
  const long = (v) => Number(v.toPrecision(17));
  const parts = Array.from({ length: PART.MAX_PER_CALL }, (_, i) => ({
    shape, material, x: long(S - 1 - (i % 20) * 0.0123456789), y: long(29.1234567890123), z: long(S - 1 - Math.floor(i / 20) * 0.0123456789),
    sx: long(PART.MAX_SIZE - 0.0123456789), sy: long(PART.MAX_SIZE - 0.0234567891), sz: long(PART.MAX_SIZE - 0.0345678912), rot: long(-359.123456789012), gate: true, color: '#abcdef',
  }));
  const args = { parts, dry_run: false };
  const msgChars = JSON.stringify({ t: 'tool', id: 'ai:99999999', name: 'place_parts', args }).length;
  assert.ok(msgChars <= HOST_MAX_CHARS, `the tool message (${msgChars} characters) fits the page's connection (${HOST_MAX_CHARS})`);
  const want = nodeHost(B, 'place_parts', args);
  const got = await PB.call('place_parts', args);
  assert.deepEqual(answerOf(got), want, 'the Node host\'s answer');
  const [{ e, h }] = toolEntries(A, B.me, (a) => a.name === 'place_parts');
  const cmdChars = commandText(e.c).length;
  const block = A.chain.blocks.find((b) => b.h === h);
  const blockChars = blockText(blockBody(block)).length;
  const cmdMsg = JSON.stringify({ t: 'cmd', c: e.c, s: e.s }).length;
  assert.ok(cmdChars < MAX_COMMAND_CHARS && cmdMsg < WORLD_NODE.MAX_CHARS.cmd, `the command (${cmdChars}) and its message (${cmdMsg}) fit their limits (${MAX_COMMAND_CHARS}, ${WORLD_NODE.MAX_CHARS.cmd})`);
  assert.ok(blockChars < MAX_BLOCK_CHARS && cmdChars < MAX_LAND_CHARS, `its block (${blockChars}) fits MAX_BLOCK_CHARS and the land's share`);
  t.diagnostic(`200 parts: tool message ${msgChars}, args ${JSON.stringify(args).length}, command ${cmdChars}, cmd message ${cmdMsg} (about ${Math.ceil(cmdMsg / RELAY_PROTO.PIECE_BYTES)} relay pieces), block ${blockChars} characters; answer ${got.ok ? 'ok' : got.error.slice(0, 60)}`);
  // a call over the command's limit (only a future schema could make one) is refused before anything is signed
  const seq0 = B.chain.issued.get(B.me) || 0;
  await assert.rejects(B.call('tool', { name: 'place_parts', args: { parts, pad: 'x'.repeat(MAX_COMMAND_CHARS) } }), (err) => err.code === 'tooBig' && /too large for one command/.test(err.message));
  assert.equal(B.chain.issued.get(B.me) || 0, seq0, 'nothing was signed');
  PB.dispose();
});

simTest('a call in flight when the keeper goes silent is resent to the next keeper and answered once', async (W, t) => {
  const ns = await world(W, ['A', 'B', 'C']);
  const K = keeperOf(ns);
  const [F, G] = ns.filter((n) => n !== K);
  const PF = await pageOf(W, F);
  const p0 = partsOf(F, F.me);
  // the keeper's connection goes away first: F's command reaches nobody who keeps; then it is killed
  W.net.cut(K.label);
  const id = PF.fire('place_parts', smallWall(1));
  await W.sleep(500);
  assert.equal(PF.results.has(id), false, 'not answered while nobody keeps');
  await W.run(K.stop({ abrupt: true }));
  const got = await PF.wait(id, 30000);
  assert.equal(got.ok, true, got.error);
  assert.equal(got.result.placed, 2);
  const by = keeperOf([F, G]);
  assert.ok(by, 'a new keeper');
  await W.oneChain([F, G], { minHeight: F.chain.head.height });
  assert.equal(toolEntries(F, F.me, (a) => a.name === 'place_parts').length, 1, 'the call is in the chain once');
  assert.equal(partsOf(F, F.me), p0 + 2, 'its parts were placed once');
  await W.sleep(4000);
  assert.equal(PF.counts.get(id), 1, 'answered exactly once');
  t.diagnostic(`answered by ${by === F ? 'F itself (it took over)' : 'the other follower, the new keeper'}; F resent ${F.counts.cmdsOut} commands in all`);
  PF.dispose();
});

simTest('a move to another branch: a call in flight is resent on the winning branch and answered once; a call answered on the losing branch is resent, applied once, and not answered again', async (W, t) => {
  W.net.relay(TWO);
  const ns = await world(W, ['A', 'B', 'C', 'D', 'E'], { relays: on('wss://own.sim') });
  const K = keeperOf(ns);
  const far = ns.filter((n) => n !== K).slice(-2);
  const h0 = Math.min(...ns.map((n) => n.chain.head.height));
  for (const n of far) await W.run(n.setRelays(on(TWO)));
  await W.until(() => far.some((n) => n.chain.isKeeper) && far.every((n) => n.chain.head.height > h0 + 4), 30000, 'the far side keeps its own branch');
  const FK = far.find((n) => n.chain.isKeeper), FF = far.find((n) => n !== FK);
  const PK = await pageOf(W, FK), PF = await pageOf(W, FF);
  // answered on the far branch, from its own block
  const idK = PK.fire('place_parts', smallWall(2));
  const first = await PK.wait(idK);
  assert.equal(first.ok, true, first.error);
  assert.equal(toolEntries(FK, FK.me, (a) => a.name === 'place_parts').length, 1, 'in the far branch');
  // the far keeper's connection goes away: FF's call has nobody to keep it, and is in flight when FF moves
  W.net.cut(FK.label);
  const idF = PF.fire('place_parts', smallWall(3));
  await W.sleep(1000);
  assert.equal(PF.results.has(idF), false, 'in flight');
  const pF0 = partsOf(ns[0], FF.me);
  await W.run(FF.setRelays(on('wss://own.sim')));
  await W.until(() => FF.events.branch.length > 0, 40000, 'FF moves to the near branch');
  const br = FF.events.branch[0];
  assert.ok(br.resentOwnCommands >= 1, `FF sent its commands again (${br.resentOwnCommands})`);
  const got = await PF.wait(idF, 30000);
  assert.equal(got.ok, true, got.error);
  assert.equal(got.result.placed, 2, 'answered from the winning branch');
  assert.equal(toolEntries(FF, FF.me, (a) => a.name === 'place_parts').length, 1, 'once on the winning branch');
  // the far keeper comes back: its call (answered on the losing branch) is sent again, applied once, not answered again
  const pK0 = partsOf(ns[0], FK.me);
  W.net.restore(FK.label);
  await W.run(FK.setRelays(on('wss://own.sim')));
  await W.until(() => FK.events.branch.length > 0, 40000, 'FK moves to the near branch');
  await W.until(() => toolEntries(ns[0], FK.me, (a) => a.name === 'place_parts').length === 1, 20000, 'FK\'s call applied on the winning branch');
  await W.oneChain(ns, { minHeight: Math.max(...ns.map((n) => n.chain.head.height)) });
  assert.equal(partsOf(ns[0], FK.me), pK0 + 2, 'FK\'s parts placed once on the winning branch');
  assert.equal(partsOf(ns[0], FF.me), pF0 + 2, 'FF\'s parts placed once');
  await W.sleep(3000);
  assert.equal(PK.counts.get(idK), 1, 'FK\'s call answered once (on the branch it was on then)');
  assert.equal(PF.counts.get(idF), 1, 'FF\'s call answered once');
  t.diagnostic(`FF: lost ${br.lostBlocks} blocks, resent ${br.resentOwnCommands}; FK: lost ${FK.events.branch[0].lostBlocks} blocks, resent ${FK.events.branch[0].resentOwnCommands}`);
  PK.dispose(); PF.dispose();
});

simTest('a frozen keeper\'s own commands of its dropped open block are sent again and their calls answered once', async (W) => {
  // a freeze shorter than the call's bound (the product's FROZEN_MS, 30 s, is longer than ANSWER_MS: such a
  // call is answered with the timeout, and its command is still resent)
  const ns = await world(W, ['A', 'B', 'C'], { testOnly: { ...KEEP, frozenMs: 4500 } });
  const K = keeperOf(ns);
  const PK = await pageOf(W, K);
  // the keeper applies its call in its open block, then its timers stop (a frozen tab) and its messages are held
  W.net.cut(K.label);
  const id = PK.fire('place_parts', smallWall(4));
  await W.until(() => K.chain.open.entries.some((e) => e.c && e.c.k === 'tool'), 2000, 'applied in the open block');
  const pulse = K.pulse;
  K.timers.clearInterval(pulse);
  await W.sleep(5000);
  K.pulse = K.timers.setInterval(() => K._pulse(), K.T.PULSE_MS);
  W.net.restore(K.label);
  const got = await PK.wait(id, 40000);
  assert.equal(got.ok, true, got.error);
  const rest = ns.filter((n) => n !== K);
  await W.oneChain(ns, { minHeight: Math.max(...rest.map((n) => n.chain.head.height)) + 2, ms: 60000 });
  assert.equal(toolEntries(rest[0], K.me, (a) => a.name === 'place_parts').length, 1, 'the call is in the World\'s chain once');
  await W.sleep(2000);
  assert.equal(PK.counts.get(id), 1);
  PK.dispose();
});

// ---------- bounds and refusals ----------

simTest('a call no block holds in time is answered with a timeout that says it may still be applied', async (W) => {
  const [, B] = await world(W, ['A', 'B']);
  W.net.cut(B.label);
  const t0 = W.now();
  await assert.rejects(W.run(B.call('tool', { name: 'place_parts', args: smallWall(5) }, { timeoutMs: 1500 })), (err) => err.code === 'timeout' && /may still be applied/.test(err.message));
  assert.ok(W.now() - t0 >= 1500 && W.now() - t0 < 2000);
  // quiet (the page's own orders): no error, nothing to toast
  assert.equal(await W.run(B.call('cmd', { t: 'recruit', kind: 'settler' }, { timeoutMs: 1000, quiet: true })), undefined);
  W.net.restore(B.label);
  // the GameHost answers with the node's default bound, before the page's own (client/ai-link.js HOST_TIMEOUT_MS)
  assert.ok(WORLD_NODE.ANSWER_MS < 30000);
});

simTest('refused at once, with what the state is and when to try again: no land (watching), catching up, no World here', async (W) => {
  const slow = { ...KEEP, landIntervalTicks: 6000 };
  const [A] = await world(W, ['A'], { testOnly: slow });
  const Q = await W.node('Q', { testOnly: slow });
  await W.run(Q.start());
  await W.until(() => live(Q) && Q.info().spectator?.code === 'wait', 30000, 'Q watches until the next land');
  const t0 = W.now();
  await assert.rejects(W.run(Q.call('tool', { name: 'place_parts', args: smallWall(0) })), (err) => err.code === 'noLand' && /no land in the World yet/.test(err.message) && /min/.test(err.message) && err.retryMs >= 10000);
  assert.equal(W.now(), t0, 'at once');
  // the watcher's connection answers the AI the same way (client/world-host.js watchAnswer)
  const w = JSON.parse(watchAnswer(JSON.stringify({ t: 'tool', id: 'ai:1', name: 'get_land', args: {} }), Q.info()));
  assert.deepEqual([w.t, w.id, w.ok], ['toolResult', 'ai:1', false]);
  assert.match(w.error, /no land in the World yet/);
  assert.equal(watchAnswer('{"t":"order"}', Q.info()), null, 'a watcher\'s other messages get nothing');
  // a read-only call is refused too through the ledger (no land to read)
  const ledger = new WorldLedger(Q, Q.chain);
  await assert.rejects(ledger.submit(Q.me, 'touch', {}), /no land/);
  ledger.dispose();
  // no World here: what the page tells its AI while it has no game connection
  for (const [phase, re] of [['looking', /looking for the World/], ['waiting', /asleep/], ['syncing', /downloading/], ['stopped', /not running/]]) {
    const r = callRefusal({ phase });
    assert.match(r.message, re);
    assert.equal(r.code, phase);
  }
  assert.equal(callRefusal({ phase: 'live', land: { id: 'p1' } }), null);
  assert.match(callRefusal({ phase: 'live', behind: { held: true }, land: { id: 'p1' } }).message, /catching up/);
  void A;
});

simTest('a returning tab held by the World it hears refuses its AI\'s calls at once (catching up), read-only ones too', async (W) => {
  const F = await W.foundAndPin({ testOnly: KEEP });
  // rosters above its head (here a stranger's): the returner is held while it hears them (Returning to the World, R3)
  const spam = await strangerRosters(W, F.pin, 1, 1000);
  await W.until(() => spam.sent >= 1, 5000, 'the stranger sends');
  const R = await W.node('F2', { testOnly: KEEP, pin: F.pin, store: F.store, land: F.land, transport: F.transport, owner: 'Founder' });
  await W.run(R.start());
  await W.until(() => R.info().behind?.held, 20000, 'R is held while it catches up');
  const P = await pageOf(W, R);
  const got = await P.call('place_parts', smallWall(0), 1000);
  assert.equal(got.ok, false);
  assert.match(got.error, /catching up/);
  const ro = await P.call('get_land', {}, 1000);
  assert.equal(ro.ok, false, 'read-only too: what the tab shows is old');
  assert.match(ro.error, /catching up/);
  P.dispose();
});

simTest('the AI\'s share of its land\'s budget: a rate error with the time to wait; the player\'s own orders are not limited', async (W) => {
  const [A, B] = await world(W, ['A', 'B']);
  const PB = await pageOf(W, B);
  const S = WORLD_NODE.AI_SHARE;
  // a burst of changing calls: the share's burst passes, the next is refused with the time to wait, nothing sent
  const ids = Array.from({ length: S.callsBurst + 2 }, (_, i) => PB.fire('set_land_info', { description: `call ${i}` }));
  await W.run(Promise.resolve());
  await W.until(() => ids.every((id) => PB.results.has(id)), 20000, 'every call answered');
  const res = ids.map((id) => PB.results.get(id));
  const refused = res.filter((r) => !r.ok);
  assert.equal(res.filter((r) => r.ok).length, S.callsBurst, `${S.callsBurst} calls at once`);
  assert.equal(refused.length, 2);
  for (const r of refused) assert.match(r.error, /Rate limit: .* wait \d+\.\d s/);
  const wait = Number(/wait (\d+\.\d) s/.exec(refused[0].error)[1]) * 1000;
  assert.ok(wait > 0 && wait <= 1000 / S.callsPerSecond + 100, `the wait (${wait} ms) is one call's refill`);
  // the player's own orders meanwhile: never limited by the AI's calls
  const before = B.counts.calls;
  for (let i = 0; i < 6; i++) PB.order({ t: 'craft', recipe: 'no_such_recipe' });
  await W.until(() => B.counts.calls === before + 6, 2000, 'the six orders were sent');
  assert.equal(B.counts.aiRateLimited, 2);
  // after the wait it goes through again
  await W.sleep(wait);
  assert.equal((await PB.call('set_land_info', { description: 'again' })).ok, true);
  // by size: a few large calls use up the characters of the share
  const big = { parts: Array.from({ length: PART.MAX_PER_CALL }, (_, i) => ({ shape: 'box', material: 'wood', x: 1 + (i % 20), y: 0.123456789, z: 1 + Math.floor(i / 20), sx: 0.1234567, sy: 0.1234567, sz: 0.1234567, rot: 0.1234567, gate: false, color: '#abcdef' })) };
  const one = JSON.stringify(big).length;
  await W.sleep(10000);   // a full share again
  const fit = Math.floor(S.charsBurst / one);
  const bigIds = Array.from({ length: Math.min(fit + 1, S.callsBurst) }, () => PB.fire('place_parts', { ...big, dry_run: false }));
  await W.until(() => bigIds.every((id) => PB.results.has(id)), 30000, 'the large calls answered');
  const sizeRefused = bigIds.map((id) => PB.results.get(id)).filter((r) => /Rate limit/.test(r.error || ''));
  assert.ok(fit + 1 > S.callsBurst || sizeRefused.length === 1, `${fit} calls of ${one} characters fit the share's ${S.charsBurst}; the next is refused`);
  void A;
  PB.dispose();
});

simTest('every rate error of the AI\'s share names a wait the AI can obey: rounded up, at least 0.1 s, equal to retryMs', async (W) => {
  const [, B] = await world(W, ['A', 'B']);
  const S = WORLD_NODE.AI_SHARE;
  const args = { description: 'x' };
  // use up the share's calls (callProblem takes the share when it allows a call)
  for (let i = 0; i < S.callsBurst; i++) assert.equal(B.callProblem('tool', args), null, `call ${i} of the burst`);
  // then ask every millisecond until the share has refilled one call: the last refusals come 1 ms before it
  const waits = [];
  for (let ms = 0; ms <= 1000 / S.callsPerSecond + 10; ms++) {
    const r = B.callProblem('tool', args);
    if (!r) break;
    assert.equal(r.code, 'rate');
    const m = /wait (\d+\.\d) s/.exec(r.message);
    assert.ok(m, `the message names the wait: ${r.message}`);
    const said = Number(m[1]) * 1000;
    assert.ok(said >= 100, `a wait the AI can obey, not ${m[1]} s`);
    assert.equal(r.retryMs, said, 'retryMs is the wait the message says');
    waits.push(said);
    await W.sleep(1);
  }
  assert.ok(waits.length > 1 && waits.at(-1) === 100, `refused until the refill, the last one told 0.1 s (${waits.slice(-3)})`);
});

// ---------- the page's AI link ----------

/** A helper on an in-memory port that knows the code the page shows (test/helper.test.js fakeHelper + helperProve). */
function memHelper(ports, port) {
  const H = { conn: null, opened: [], chan: null };
  ports.listen(port, (ws) => {
    const c = { ws, msgs: [], nonce: randomB64() };
    H.conn = c;
    ws.on('message', async (d) => {
      const m = JSON.parse(String(d));
      if (m.t === 's' && H.chan) { H.opened.push(await H.chan.open(m)); return; }
      c.msgs.push(m);
    });
    ws.send(JSON.stringify({ t: 'hello', v: LINK_PROTOCOL, app: 'erafaber-helper', version: 'x', nonce: c.nonce }));
  });
  H.pair = async (code) => {
    const offer = H.conn.msgs.filter((m) => m.t === 'offer').at(-1);
    const pake = await startPake('helper', code, H.conn.nonce, offer.salt);
    const keys = await pake.finish(offer.y);
    H.conn.ws.send(JSON.stringify({ t: 'prove', salt: offer.salt, y: pake.y, mac: keys.helperMac }));
    H.keys = keys;
  };
  H.confirm = async () => { H.chan = H.keys.channel('helper'); H.conn.ws.send(await H.chan.seal({ t: 'paired', client: 'Test AI' })); };
  H.tool = async (id, name, args = {}) => H.conn.ws.send(await H.chan.seal({ t: 'tool', id, name, args }));
  H.result = (id) => H.opened.find((m) => m.t === 'result' && m.id === id);
  return H;
}

simTest('the page\'s AI link stays paired when the GameHost is made again: a call in flight fails with a retryable error, later calls work', async (W) => {
  const [A, B] = await world(W, ['A', 'B']);
  const ports = new MemPorts(W.clock);
  const H = memHelper(ports, 47950);
  // the page: its game connection is a GameHost on B's chain; `connected` is Net's joined state
  let P = await pageOf(W, B);
  let connected = true;
  const page = new AiLink({
    send: (m) => { if (!connected) return false; P.host.receive(P.conn, JSON.stringify(m)); return true; },
    unavailable: () => (connected ? null : callRefusal(B.info())?.message || null),
    ports: () => [47950], makeSocket: (url) => ports.socket(url), now: W.clock.now,
  });
  const forward = () => { for (const m of P.results.values()) if (!m.fwd) { m.fwd = true; page.onToolResult(m); } };
  const pump = W.clock.timers.setInterval(forward, 10);
  page.start();
  await W.until(() => page.state === 'waiting' && H.conn?.msgs.some((m) => m.t === 'offer'), 5000, 'the page offers its code');
  await H.pair(page.code);
  await W.until(() => H.conn.msgs.some((m) => m.t === 'proof'), 5000, 'the page proves back');
  await H.confirm();
  await W.until(() => page.state === 'linked', 5000, 'linked');
  await H.tool('h1', 'place_parts', smallWall(6));
  await W.until(() => H.result('h1'), 10000, 'answered through the link');
  assert.equal(H.result('h1').ok, true, H.result('h1').error);
  // the GameHost is made again (a snapshot followed, a start over, a World taken back): the page's
  // connection closes (4001), Net reconnects; main.js tells the link (hostDown) and the AI stays paired
  W.net.cut(A.label);   // the keeper does not answer meanwhile: the call is in flight
  await H.tool('h2', 'place_parts', smallWall(7));
  await W.sleep(200);
  assert.equal(H.result('h2'), undefined, 'in flight');
  P.dispose();
  connected = false;
  page.hostDown();
  await W.until(() => H.result('h2'), 2000, 'the call in flight is answered');
  assert.equal(H.result('h2').ok, false);
  assert.match(H.result('h2').error, /being made again .* may still be applied/);
  await H.tool('h3', 'get_land');
  await W.until(() => H.result('h3'), 2000, 'a call while reconnecting is answered at once');
  assert.match(H.result('h3').error, /not connected .* Try again/);
  assert.equal(page.state, 'linked', 'still paired');
  W.net.restore(A.label);
  P = await pageOf(W, B);
  connected = true;
  await H.tool('h4', 'get_land');
  await W.until(() => H.result('h4'), 5000, 'answered on the new GameHost');
  assert.equal(H.result('h4').ok, true, H.result('h4').error);
  assert.equal(page.state, 'linked');
  W.clock.timers.clearInterval(pump);
  page.unlink();
  P.dispose();
});

simTest('a start over fails the calls waiting on the chain it set aside (they cannot be answered there)', async (W) => {
  const [, B] = await world(W, ['A', 'B']);
  W.net.cut(B.label);
  const p = B.call('tool', { name: 'place_parts', args: smallWall(8) });
  const settled = p.then(() => 'resolved', (err) => err);
  await W.sleep(200);
  W.net.restore(B.label);
  const r = await W.run(B.startOver());
  assert.equal(r.ok, true);
  const err = await W.run(settled);
  assert.ok(err instanceof Error && err.code === 'changed' && /whether it was applied is not known/.test(err.message), String(err?.message || err));
  assert.equal(B.calls.size, 0);
});

simTest('a keeper left alone under an AI flood at its share: the player\'s order is applied at once and is in a sealed block within two blocks', async (W, t) => {
  // as the ai-world scenario's steps 5 and 6: the keeper's tab closes with a call of the other in flight,
  // the other takes over alone, its AI floods (one call every 150 ms, 8 in flight) while the player orders
  const [K, A] = await world(W, ['K', 'A']);
  assert.ok(K.chain.isKeeper);
  const PA = await pageOf(W, A);
  const mid = PA.fire('set_land_info', { name: 'Mid' });
  await W.sleep(150);
  await W.run(K.stop({ abrupt: true }));
  assert.equal((await PA.wait(mid, 40000)).ok, true);
  await W.until(() => A.chain.isKeeper, 20000, 'A keeps the World');
  const land = nodeHost(A, 'get_land', {}).result;
  const settler = land.units.find((u) => u.kind === 'settler');
  const tree = land.nodes.filter((x) => x.type === 'tree' && x.amount > 0)[0];
  let sent = 0, i = 0, order = null;
  const ids = [];
  const t0 = W.now();
  while (W.now() - t0 < 6000) {
    if (ids.filter((id) => !PA.results.has(id)).length < 8) { ids.push(PA.fire('set_land_info', { description: `flood ${++i}` })); sent++; }
    if (!order && W.now() - t0 >= 2500) {
      const before = A.chain.seqs.get(A.me) || 0;
      PA.order({ t: 'order', unitIds: [settler.id], order: { type: 'gather', nodeId: tree.id } });
      order = { at: W.now(), h: A.chain.head.height, before };
    }
    await W.sleep(150);
  }
  await W.until(() => ids.every((id) => PA.results.has(id)), 30000, 'every flood call answered');
  const res = ids.map((id) => PA.results.get(id));
  assert.ok(res.filter((r) => r.ok).length >= WORLD_NODE.AI_SHARE.callsBurst && res.some((r) => /Rate limit/.test(r.error || '')), 'the share is used up: rate errors');
  const held = () => A.chain.blocks.filter((b) => b.h > order.h).flatMap((b) => b.cmds.filter((e) => e.c && e.c.land === A.me && e.c.k === 'cmd' && e.c.a.t === 'order' && e.c.a.order?.nodeId === tree.id).map(() => b.h));
  await W.until(() => held().length > 0, 3000, 'the order in a sealed block');
  assert.equal(held().length, 1, 'once');
  assert.ok(held()[0] <= order.h + 2, `in one of the two blocks after it was sent (block ${held()[0]}, head at the order ${order.h})`);
  assert.equal(A.chain.world.units.get(settler.id).order?.nodeId, tree.id);
  t.diagnostic(`flood: ${sent} sent, ${res.filter((r) => r.ok).length} ok; the order in block ${held()[0]} (head ${order.h} when sent)`);
  PA.dispose();
});

// ---------- pre-publish-fixes ----------

simTest('eight changing calls sent at once from a follower are answered together, from one block (the keeper does not hold a burst behind its first command)', async (W, t) => {
  // was: the first answered in about 1 s, the seven others two blocks later: the keeper counted only what it
  // had APPLIED of the land's commands, so the second, arriving while the first was still being checked,
  // looked like a gap and waited GAP_WAIT_MS (NOTES.md "The AI in the World", parallel calls)
  const [A, B] = await world(W, ['A', 'B']);
  const PB = await pageOf(W, B);
  await W.sleep(1500);
  for (const [label, P, keeper] of [['follower', PB, A]]) {
    const t0 = W.now();
    const ids = Array.from({ length: WORLD_NODE.AI_SHARE.callsBurst }, (_, i) => P.fire('set_land_info', { description: `parallel ${i}` }));
    await W.until(() => ids.every((id) => P.results.has(id)), 20000, 'every call answered');
    const ms = ids.map((id) => P.at.get(id) - t0);
    assert.ok(ids.every((id) => P.results.get(id).ok), 'all applied');
    const hs = new Set(toolEntries(keeper, P.n.me, (a) => a.name === 'set_land_info' && /^parallel /.test(a.args.description || '')).map((x) => x.h));
    assert.equal(hs.size, 1, `all in one block (${[...hs]})`);
    assert.ok(Math.max(...ms) <= 2000 && Math.max(...ms) - Math.min(...ms) <= 100, `answered together within about a block (${ms.join(', ')} ms)`);
    t.diagnostic(`${label}: ${ms.join(', ')} ms`);
  }
  PB.dispose();
});

simTest('a valid 200-part call (the largest the schemas allow: on the ground, inside the land, paid from the land\'s stock) through a follower: 200 ids, the Node host\'s answer, 200 parts on keeper and follower, no alarm', async (W, t) => {
  // every part costs at least one unit: the land's start stock is raised for this test, in every node alike (the
  // rules module is shared in this process), so the cost is paid from what the chain's claim gave the land
  const wood0 = START.STOCK.wood;
  START.STOCK.wood = PART.MAX_PER_CALL + 10;
  try {
    const [A, B] = await world(W, ['A', 'B']);
    const PB = await pageOf(W, B);
    const S = CONFIG.PLOT_SIZE;
    // floor tiles (0.1 tall: not solid, so nodes, stations and units on the land are not in the way), one wood each
    const parts = Array.from({ length: PART.MAX_PER_CALL }, (_, i) => ({
      shape: 'box', material: 'wood', x: 0.6 + (i % 20) * ((S - 1.2) / 19), y: 0, z: 0.6 + Math.floor(i / 20) * ((S - 1.2) / 9), sx: 0.5, sy: 0.1, sz: 0.5, rot: 0, gate: false, color: '#abcdef',
    }));
    const args = { parts, dry_run: false };
    const p0 = partsOf(B, B.me);
    const want = nodeHost(B, 'place_parts', args);
    assert.equal(want.ok, true, `the Node host places them: ${want.error}`);
    const got = await PB.call('place_parts', args);
    assert.equal(got.ok, true, got.error);
    assert.equal(got.result.ids.length, PART.MAX_PER_CALL, '200 ids');
    assert.deepEqual(answerOf(got), want, 'the Node host\'s answer');
    await W.oneChain([A, B], { minHeight: A.chain.head.height });   // no state hash alarm on either
    assert.equal(partsOf(A, B.me), p0 + PART.MAX_PER_CALL, '200 parts on the keeper');
    assert.equal(partsOf(B, B.me), p0 + PART.MAX_PER_CALL, '200 parts on the follower');
    const [{ e }] = toolEntries(A, B.me, (a) => a.name === 'place_parts');
    t.diagnostic(`200 valid parts: command ${commandText(e.c).length} characters, cost ${JSON.stringify(got.result.cost)}`);
    PB.dispose();
  } finally { START.STOCK.wood = wood0; }
});

/**
 * Makes the next adoptBranch of `n`'s chain run with a call of its page made while it is awaited: the call is
 * fired and signed (a follower's is on its way, cut off from the relays; a keeper's is applied in the open
 * block the move discards), then the move goes on. → {id, seq} of that call, once it was made.
 */
function callDuringMove(W, n, P, args) {
  const x = { id: null, seq: null };
  const c = n.chain;
  const orig = c.adoptBranch.bind(c);
  c.adoptBranch = async (...a) => {
    c.adoptBranch = orig;
    const cut = !c.isKeeper;
    if (cut) W.net.cut(n.label);   // the follower's command reaches nobody before the move
    x.id = P.fire('place_parts', args);
    x.seq = c.issued.get(n.me);
    await c._local;                // signed: in `out` (follower) or applied in the open block (keeper)
    x.applied = c.open.entries.some((e) => e.c && e.c.land === n.me && e.c.seq === x.seq);
    try { return await orig(...a); } finally { if (cut) W.net.restore(n.label); }
  };
  return x;
}

simTest('a call made while the node moves to another branch is not dropped: sent again, applied once, answered once, and its number is never used again (follower and keeper)', async (W, t) => {
  W.net.relay(TWO);
  const ns = await world(W, ['A', 'B', 'C', 'D', 'E'], { relays: on('wss://own.sim') });
  const K = keeperOf(ns);
  const far = ns.filter((n) => n !== K).slice(-2);
  const h0 = Math.min(...ns.map((n) => n.chain.head.height));
  for (const n of far) await W.run(n.setRelays(on(TWO)));
  await W.until(() => far.some((n) => n.chain.isKeeper) && far.every((n) => n.chain.head.height > h0 + 4), 30000, 'the far side keeps its own branch');
  const FK = far.find((n) => n.chain.isKeeper), FF = far.find((n) => n !== FK);
  const PK = await pageOf(W, FK), PF = await pageOf(W, FF);
  // the follower moves first; its page's call is made while the move is awaited
  const xF = callDuringMove(W, FF, PF, smallWall(9));
  await W.run(FF.setRelays(on('wss://own.sim')));
  await W.until(() => FF.events.branch.length > 0, 40000, 'FF moves to the near branch');
  assert.ok(xF.id, 'the call was made during the move');
  const gotF = await PF.wait(xF.id, 30000);
  assert.equal(gotF.ok, true, gotF.error);
  assert.equal(gotF.result.placed, 2);
  const nextF = PF.fire('set_land_info', { description: 'after the move' });
  assert.ok(FF.chain.issued.get(FF.me) > xF.seq, `the next command is numbered after it (${FF.chain.issued.get(FF.me)} > ${xF.seq})`);
  assert.equal((await PF.wait(nextF)).ok, true);
  // then the far keeper: its call is applied in the open block its move discards
  const xK = callDuringMove(W, FK, PK, smallWall(10));
  await W.run(FK.setRelays(on('wss://own.sim')));
  await W.until(() => FK.events.branch.length > 0, 40000, 'FK moves to the near branch');
  assert.ok(xK.id && xK.applied, 'the keeper\'s call was applied in the open block the move discards');
  const gotK = await PK.wait(xK.id, 30000);
  assert.equal(gotK.ok, true, gotK.error);
  assert.equal(gotK.result.placed, 2);
  const nextK = PK.fire('set_land_info', { description: 'after the move' });
  assert.ok(FK.chain.issued.get(FK.me) > xK.seq, `the next command is numbered after it (${FK.chain.issued.get(FK.me)} > ${xK.seq})`);
  assert.equal((await PK.wait(nextK)).ok, true);
  await W.oneChain(ns, { minHeight: Math.max(...ns.map((n) => n.chain.head.height)) });
  const near = ns[0];
  for (const [n, x] of [[FF, xF], [FK, xK]]) {
    const held = toolEntries(near, n.me, (a) => a.name === 'place_parts' && a.args.parts[0].x === smallWall(x === xF ? 9 : 10).parts[0].x);
    assert.equal(held.length, 1, `${n.label}'s call is in the World's chain once`);
    assert.equal(held[0].e.c.seq, x.seq, 'under its own number');
  }
  await W.sleep(3000);
  assert.equal(PF.counts.get(xF.id), 1, 'FF\'s call answered once');
  assert.equal(PK.counts.get(xK.id), 1, 'FK\'s call answered once');
  t.diagnostic(`FF: resent ${FF.events.branch[0].resentOwnCommands}; FK: resent ${FK.events.branch[0].resentOwnCommands}`);
  PK.dispose(); PF.dispose();
});

simTest('a call is answered only from a block entry with its own signature: another command under its number (a second tab of the same land key) answers "lost", also before its own is signed', async (W) => {
  const [, B] = await world(W, ['A', 'B']);
  W.net.cut(B.label);
  const other = (seq) => ({ at: B.chain.world.tickCount, c: { land: B.me, seq, k: 'tool', a: { name: 'set_land_info', args: { description: 'theirs' } } }, s: 'f'.repeat(128) });
  // before the call's own command is signed
  const p1 = B.call('tool', { name: 'set_land_info', args: { description: 'mine' } }).then((v) => ({ v }), (err) => ({ err }));
  const seq1 = B.chain.issued.get(B.me);
  assert.equal(B.calls.get(seq1).s, null, 'not signed yet');
  const e1 = other(seq1);
  B._applied(e1, { ok: true, result: { theirs: true } });
  B._answerBlock({ cmds: [e1] });
  const r1 = await W.run(p1);
  assert.equal(r1.err?.code, 'lost', `not the other command's result: ${JSON.stringify(r1.v ?? r1.err?.message)}`);
  // once signed: the same
  const p2 = B.call('tool', { name: 'set_land_info', args: { description: 'mine again' } }).then((v) => ({ v }), (err) => ({ err }));
  const seq2 = B.chain.issued.get(B.me);
  await W.until(() => !!B.calls.get(seq2)?.s, 2000, 'signed');
  const e2 = other(seq2);
  B._applied(e2, { ok: true, result: { theirs: true } });
  B._answerBlock({ cmds: [e2] });
  assert.equal((await W.run(p2)).err?.code, 'lost');
  W.net.restore(B.label);
});

simTest('a held tab answers each of its AI\'s tool calls at once with the refusal (40 s of polling twice a second), and the player\'s orders on the connection are not dropped', async (W, t) => {
  // its world stands still while it is held: GameHost's windows on game time never refilled (from the 20th
  // call "Rate limit", from the 60th message nothing at all, orders included)
  const F = await W.foundAndPin({ testOnly: KEEP });
  const spam = await strangerRosters(W, F.pin, 1, 1000);
  await W.until(() => spam.sent >= 1, 5000, 'the stranger sends');
  const R = await W.node('F2', { testOnly: KEEP, pin: F.pin, store: F.store, land: F.land, transport: F.transport, owner: 'Founder' });
  await W.run(R.start());
  await W.until(() => R.info().behind?.held, 20000, 'R is held while it catches up');
  const P = await pageOf(W, R);
  const time0 = R.chain.world.time;
  const sent = [];
  let orders = 0;
  const errors0 = P.errors.length;
  const t0 = W.now();
  while (W.now() - t0 < 40000) {
    sent.push([P.fire('get_land'), W.now()]);
    sent.push([P.fire('place_parts', smallWall(0)), W.now()]);
    P.order({ t: 'craft', recipe: 'stone_tools' });
    orders++;
    await W.sleep(1000);
  }
  assert.ok(R.info().behind?.held, 'still held after 40 s');
  assert.equal(R.chain.world.time, time0, 'its world stood still');
  const late = sent.filter(([id, at]) => !P.results.has(id) || P.at.get(id) !== at);
  assert.equal(late.length, 0, `every call answered at once (${late.length} of ${sent.length} not)`);
  assert.ok(sent.every(([id]) => /catching up/.test(P.results.get(id).error)), 'with the refusal');
  const orderErrors = P.errors.slice(errors0).filter((m) => /catching up/.test(m)).length;
  assert.equal(orderErrors, orders, `every order reached the World's node and was answered (${orderErrors} of ${orders})`);
  t.diagnostic(`${sent.length} calls, ${orders} orders, all answered`);
  P.dispose();
});

void memoryChainStore;

// ---------- the page's AI link: what the player sees, and the pairing scan (delivery live-cleanup) ----------

simTest('the pairing scan tries the port that last paired alone first; the rest of the range follows (at once when nothing answers there)', async (W) => {
  const ports = new MemPorts(W.clock);
  const range = [47960, 47961, 47962, 47963];
  const H = memHelper(ports, 47962);
  const store = (v) => ({ v, sets: [], get() { return this.v; }, set(p) { this.v = p; this.sets.push(p); } });
  const opened = [];
  const make = (lastPort) => new AiLink({
    send: () => true, ports: () => range, now: W.clock.now, lastPort,
    makeSocket: (url) => { opened.push({ port: Number(new URL(url).port), at: W.now() }); return ports.socket(url); },
  });
  // the helper is on the port that last paired: no other port is opened while the player pairs
  const last = store(47962);
  let page = make(last);
  const t0 = W.now();
  page.start();
  await W.until(() => page.state === 'waiting' && H.conn?.msgs.some((m) => m.t === 'offer'), 5000, 'the code is offered to the helper');
  assert.deepEqual(opened.map((o) => o.port), [47962], 'only the port that last paired');
  await W.sleep(REST_AFTER_MS - 1000 - (W.now() - t0));
  assert.deepEqual(opened.map((o) => o.port), [47962], `the rest waits ${REST_AFTER_MS} ms`);
  await W.until(() => opened.length === range.length, 3000, 'then the rest of the range is scanned too (a second helper is still found)');
  assert.deepEqual(opened.map((o) => o.port).sort(), [...range].sort(), 'every port once');
  await H.pair(page.code);
  await W.until(() => H.conn.msgs.some((m) => m.t === 'proof'), 5000, 'proof');
  await H.confirm();
  await W.until(() => page.state === 'linked', 5000, 'linked');
  assert.deepEqual(last.sets, [47962], 'the port is kept for the next search');
  page.unlink();
  // nothing on the port that last paired: the rest at once (within a few ms), and the helper is found
  opened.length = 0;
  const other = store(47960);
  page = make(other);
  const t1 = W.now();
  page.start();
  await W.until(() => page.state === 'waiting', 5000, 'the helper is found');
  assert.equal(opened[0].port, 47960, 'the remembered port first');
  assert.deepEqual(opened.slice(1).map((o) => o.port), [47961, 47962, 47963], 'then the rest, in the range\'s order');
  assert.ok(opened[1].at - t1 < 100, `the rest right after it failed (${opened[1].at - t1} ms)`);
  page.unlink();
  // no remembered port: the whole range at once, as before
  opened.length = 0;
  page = make(store(null));
  page.start();
  await W.until(() => page.state === 'waiting', 5000, 'found');
  assert.deepEqual(opened.map((o) => o.port), range);
  assert.ok(opened.every((o) => o.at === opened[0].at), 'in one scan');
  page.unlink();
  // a connect that stays pending on the remembered port does not hold the rest back
  opened.length = 0;
  page = new AiLink({
    send: () => true, ports: () => range, now: W.clock.now, lastPort: store(47961),
    makeSocket: (url) => { const port = Number(new URL(url).port); opened.push({ port, at: W.now() }); return port === 47961 ? { readyState: 0, close() {}, send() {} } : ports.socket(url); },
  });
  const t2 = W.now();
  page.start();
  await W.until(() => page.state === 'waiting', 5000, 'found past a pending connect');
  assert.ok(opened[1].at - t2 >= FIRST_PORT_WAIT_MS && opened[1].at - t2 < FIRST_PORT_WAIT_MS + 100, `the rest after ${FIRST_PORT_WAIT_MS} ms`);
  page.unlink();
});

simTest('the pairing scan: a helper on the port that last paired greets and goes away; one scan chain follows (the rest timer does not start a second)', async (W) => {
  const ports = new MemPorts(W.clock);
  const range = [47960, 47961, 47962, 47963];
  const srv = ports.listen(47962, (ws) => ws.send(JSON.stringify({ t: 'hello', v: LINK_PROTOCOL, app: 'erafaber-helper', version: 'x', nonce: randomB64() })));
  const opened = [];
  const page = new AiLink({
    send: () => true, ports: () => range, now: W.clock.now, lastPort: { get: () => 47962, set() {} },
    makeSocket: (url) => { opened.push({ port: Number(new URL(url).port), at: W.now() }); return ports.socket(url); },
  });
  const t0 = W.now();
  page.start();
  await W.until(() => page.state === 'waiting', 5000, 'the helper on the remembered port greets');
  await W.sleep(2000 - (W.now() - t0));
  srv.close();   // the helper quits
  await W.sleep(40000);
  const at = opened.filter((o) => o.port === 47960).map((o) => o.at - t0);
  const gaps = at.slice(1).map((v, i) => v - at[i]);
  assert.ok(at.length >= 3, `the search goes on (${at})`);
  assert.ok(gaps.every((g, i) => i === 0 || g >= gaps[i - 1]), `one chain, each wait as long as the one before or longer (scans at ${at.join(' ')} ms)`);
  page.unlink();
});

test('the AI indicator counts from the answer: a call in flight has no answeredAt; the answer, a timeout or a refusal sets it', () => {
  let now = 1000;
  const seen = [];
  const page = new AiLink({ send: () => true, makeSocket: () => { throw new Error('no sockets in this test'); }, ports: () => [], now: () => now, lastPort: { get: () => null, set() {} } });
  page.onCall = (c) => seen.push({ ...c });
  page._reply = () => {};
  page.state = 'linked';
  page._tool({}, { t: 'tool', id: 'a', name: 'order_units', args: {} });
  assert.deepEqual(page.view().lastCall, { name: 'order_units', at: 1000 }, 'in flight: no answer yet (the HUD shows "working…")');
  now = 2200;   // its block holds it about a second later
  assert.equal(page.onToolResult({ id: 'ai:1', ok: true, result: {} }), true);
  assert.deepEqual(page.view().lastCall, { name: 'order_units', at: 1000, answeredAt: 2200 }, 'the time counts from here');
  assert.deepEqual(seen.map((c) => c.answeredAt ?? null), [null, 2200], 'drawn at once on the answer too');
  // an older call's answer does not move the newer one's
  now = 3000;
  page._tool({}, { t: 'tool', id: 'b', name: 'get_land', args: {} });
  page._tool({}, { t: 'tool', id: 'c', name: 'craft', args: {} });
  now = 3500;
  page.onToolResult({ id: 'ai:2', ok: true, result: {} });
  assert.equal(page.view().lastCall.name, 'craft');
  assert.equal(page.view().lastCall.answeredAt, undefined, 'craft still in flight');
  // the game connection goes away: the calls in flight are answered (retryable), the indicator too
  now = 4000;
  page.hostDown();
  assert.equal(page.view().lastCall.answeredAt, 4000);
  // refused at once (no game connection): answered at once
  page.send = () => false;
  now = 5000;
  page._tool({}, { t: 'tool', id: 'd', name: 'get_rules', args: {} });
  assert.deepEqual(page.view().lastCall, { name: 'get_rules', at: 5000, answeredAt: 5000 });
  for (const p of page.pending.values()) clearTimeout(p.timer);
  page.pending.clear();
  page.unlink();
  assert.equal(page.view().lastCall, null);
});
