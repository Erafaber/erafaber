// What a real player reads and meets in the published World (delivery live-cleanup; NOTES.md "What a
// real player reads (delivery live-cleanup)"), on SIMULATED time (test/lib/sim-world.js): the branch
// notice counts its two numbers over one set (a keeper that stalled and returned), `info().blockSinceStart`
// (a returning tab says "getting back in step" until it has run or heard a block), the plain test-phase
// facts, and the three hardening gaps of the keeper's per-land queue (BACKLOG A6): no empty entry left by
// a duplicate, a check still pending when the chain is dropped, a check that throws. Nothing here changes
// what a node accepts, refuses or sends: the World's messages, blocks and state are as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEST_PHASE_FACTS, TEST_PHASE_DETAILS, branchNotice, memoryChainStore } from '../sim/world-node.js';
import { simTest, SIM_TEST, hasLand, keeperOf, live } from './lib/sim-world.js';

const KEEP = { ...SIM_TEST, termBlocks: 1000 };   // one keeper for the whole test unless it says otherwise

/** A World of `names` nodes on one relay: the first founds and keeps, the others claim and follow. */
async function world(W, names, { testOnly = KEEP } = {}) {
  const ns = [];
  for (const x of names) {
    const n = await W.node(x, { testOnly });
    await W.run(n.start());
    await W.until(() => hasLand(n), 40000, `${x} has a land`);
    ns.push(n);
  }
  await W.oneChain(ns, { minHeight: 3 });
  return ns;
}

const info = (n, text) => ({ name: 'set_land_info', args: { description: text } });
/** The tool commands of `land` in `n`'s kept blocks whose description starts with `prefix`. */
const described = (n, land, prefix) => n.chain.blocks.flatMap((b) => b.cmds.filter((e) => e.c && e.c.land === land && e.c.k === 'tool'
  && e.c.a?.name === 'set_land_info' && String(e.c.a.args?.description || '').startsWith(prefix)));

/** Unhandled promise rejections while `fn` runs (a TypeError in a `.then` callback, a rejection with no handler). */
async function unhandledDuring(fn) {
  const seen = [];
  const on = (err) => seen.push(err);
  process.on('unhandledRejection', on);
  try { await fn(); } finally {
    await new Promise((r) => setImmediate(r));
    process.off('unhandledRejection', on);
  }
  return seen;
}

// ---------- plain words ----------

test('the test-phase facts are plain words; the technical wording is kept apart for "About the World"', () => {
  const plain = TEST_PHASE_FACTS.join(' ');
  for (const w of [/\bsway\b/i, /reserve relays/i, /\bkeeper\b/i, /\bblock\b/i, /\bbranch\b/i, /\boperators?\b/i]) assert.doesNotMatch(plain, w, `no "${w.source}" in the join screen's facts`);
  assert.ok(TEST_PHASE_FACTS.some((f) => /hold back or reorder your orders/.test(f)), 'the keeper\'s power over orders, plainly');
  assert.ok(TEST_PHASE_FACTS.some((f) => /relay servers .* can see your internet address/.test(f)), 'the reserve relays, plainly');
  assert.ok(TEST_PHASE_FACTS.some((f) => /starts over like a new one/.test(f)), 'the starting-over fact is kept');
  assert.equal(TEST_PHASE_DETAILS.length, 2);
  assert.match(TEST_PHASE_DETAILS[0], /sway/);
  assert.match(TEST_PHASE_DETAILS[1], /reserve relays.*operators see its IP address/);
});

test('the branch notice says one number when every undone order was sent again, two over the same set otherwise', () => {
  assert.equal(branchNotice(null), '');
  assert.match(branchNotice({ whole: true }), /everything it played before was lost/);
  const base = { whole: false, lostSeconds: 12.4 };
  assert.equal(branchNotice({ ...base, lostOrders: 0, resentOrders: 0 }), 'Two versions of the World met and this tab took the other one: its last 12 s of play were undone.');
  assert.match(branchNotice({ ...base, lostOrders: 1, resentOrders: 1 }), /undone\. Your order from that time was sent again\.$/);
  assert.match(branchNotice({ ...base, lostOrders: 11, resentOrders: 11 }), /undone\. Your 11 orders from that time were sent again\.$/);
  assert.match(branchNotice({ ...base, lostOrders: 3, resentOrders: 2 }), /3 of your orders were undone with it: 2 sent again, 1 was too old to send again \(give it again if needed\)\.$/);
  assert.match(branchNotice({ ...base, lostOrders: 2, resentOrders: 0 }), /2 of your orders were undone with it: they were too old to send again \(give them again if needed\)\.$/);
  // never more sent again than undone, whatever a caller passes
  assert.match(branchNotice({ ...base, lostOrders: 11, resentOrders: 12 }), /Your 11 orders from that time were sent again/);
  for (const t of [branchNotice({ ...base, lostOrders: 3, resentOrders: 2 }), branchNotice({ ...base, lostOrders: 4, resentOrders: 4 })]) assert.doesNotMatch(t, /\bblock|\bbranch/i);
});

simTest('a keeper that stalled and returned: its branch notice counts the undone orders and those sent again over one set', async (W, t) => {
  const ns = await world(W, ['A', 'B', 'C']);
  const K = keeperOf(ns);
  const rest = ns.filter((n) => n !== K);
  // the keeper stalls: nothing it sends reaches anyone, and it goes on keeping a World of its own
  W.net.cut(K.label);
  for (let i = 0; i < 3; i++) {
    const r = await W.run(K.call('tool', info(K, `stalled ${i}`)));
    assert.ok(r && r.ok !== false, 'answered from its own block');
  }
  await W.until(() => keeperOf(rest), 30000, 'another tab takes over');
  for (const n of rest) await W.run(n.call('tool', info(n, `kept by ${n.label}`)));
  await W.sleep(5000);   // both sides run on: the other side with two lands, the stalled keeper alone
  // one more of its orders, applied in its open block (not cut yet) at the moment it returns
  const last = K.call('tool', info(K, 'stalled 3')).catch((e) => e);
  await W.until(() => K.chain.open.entries.some((e) => e.c && e.c.k === 'tool'), 2000, 'in the open block');
  W.net.restore(K.label);
  await W.until(() => K.events.branch.length > 0, 40000, 'the returning keeper moves to the other side');
  const br = K.events.branch[0];
  t.diagnostic(`lost ${br.lostSeconds} s, ${br.lostBlocks} blocks; own commands undone ${br.lostOwnCommands}, sent again ${br.resentOwnCommands}; orders undone ${br.lostOrders}, sent again ${br.resentOrders}`);
  assert.equal(br.whole, false);
  assert.ok(br.lostOrders >= 4, `its four orders were undone (${br.lostOrders})`);
  assert.equal(br.resentOrders, br.lostOrders, 'none too old: every undone order was sent again');
  assert.ok(br.resentOwnCommands <= br.lostOwnCommands, `never more sent again (${br.resentOwnCommands}) than undone (${br.lostOwnCommands})`);
  assert.ok(br.lostOrders <= br.lostOwnCommands && br.resentOrders <= br.resentOwnCommands);
  assert.equal(K.info().lastBranch, K.lastBranch);
  assert.equal(branchNotice(br), `Two versions of the World met and this tab took the other one: its last ${Math.round(br.lostSeconds)} s of play were undone. Your ${br.lostOrders} orders from that time were sent again.`);
  // and they were: each applied once on the World's chain
  await W.until(() => described(rest[0], K.me, 'stalled ').length === 4, 30000, 'the four orders applied on the winning side');
  await W.oneChain(ns, { minHeight: Math.max(...ns.map((n) => n.chain.head.height)) });
  for (let i = 0; i < 4; i++) assert.equal(described(rest[0], K.me, `stalled ${i}`).length, 1, `order ${i} once`);
  await W.run(last);
});

// ---------- a returning tab: getting back in step ----------

simTest('info().blockSinceStart: a returning tab alone says it has heard no block until it runs one', async (W) => {
  const P = await W.foundAndPin({ minHeight: 4 });
  const F = await W.node('F', { pin: P.pin, store: P.store, land: P.land, transport: P.transport, owner: 'Founder' });
  await W.run(F.start());
  assert.ok(live(F));
  assert.equal(F.info().role, 'follower', 'a returning tab first follows');
  assert.equal(F.info().blockSinceStart, false, 'no block run or heard yet: the page says it is getting back in step');
  await W.until(() => F.chain.isKeeper && F.chain.head.height > P.head.h, 30000, 'alone, it takes over and runs the World');
  assert.equal(F.info().blockSinceStart, true);
});

simTest('info().blockSinceStart: a tab that returns while another keeps the World turns true at the first block it hears', async (W) => {
  const [A] = await world(W, ['A']);
  const st = memoryChainStore();
  const B = await W.node('B', { testOnly: KEEP, store: st });
  await W.run(B.start());
  await W.until(() => hasLand(B), 40000, 'B has a land');
  assert.equal(B.info().blockSinceStart, true, 'a newcomer that synced has heard the World');
  await W.run(B.stop());
  await W.sleep(3000);
  const B2 = await W.node('B2', { testOnly: KEEP, store: st, land: B.land, transport: B.transport, owner: 'B' });
  await W.run(B2.start());
  assert.equal(B2.info().role, 'follower');
  assert.equal(B2.info().blockSinceStart, false, 'just started: not in step yet');
  await W.until(() => B2.info().blockSinceStart, 10000, 'the first block from the keeper');
  assert.equal(B2.info().role, 'follower', 'another tab runs the World');
  assert.ok(A.chain.isKeeper);
});

// ---------- the keeper's per-land queue (BACKLOG A6) ----------

simTest('a duplicate of a command being checked leaves no empty entry in the keeper\'s queue', async (W) => {
  const [A, B] = await world(W, ['A', 'B']);
  const c = A.chain;
  const orig = c.receiveCommand.bind(c);
  let probe;
  c.receiveCommand = async (m) => {
    // an ordinary resend arrives while this command is checked: it is ignored, as before
    if (m?.c?.land === B.me && probe === undefined) { A._admit({ c: m.c, s: m.s }); probe = A.held.has(B.me) ? A.held.get(B.me).items.size : 'none'; }
    return orig(m);
  };
  const r = await W.run(B.call('tool', info(B, 'once')));
  assert.ok(r && r.ok !== false);
  assert.equal(probe, 'none', 'no entry is left for the land (one with no command counted toward the 256 lands)');
  assert.equal(described(A, B.me, 'once').length, 1, 'the command is applied once');
  c.receiveCommand = orig;
});

simTest('a command check still pending when the keeper\'s chain is dropped (a start over) ends quietly', async (W) => {
  const [A, B] = await world(W, ['A', 'B']);
  const c = A.chain;
  const orig = c.receiveCommand.bind(c);
  let release = null;
  c.receiveCommand = (m) => (m?.c?.land === B.me && !release ? new Promise((r) => { release = () => r(orig(m)); }) : orig(m));
  const bad = await unhandledDuring(async () => {
    B.call('tool', info(B, 'pending')).catch(() => {});
    await W.until(() => release && A.verifying?.get(B.me)?.size === 1, 5000, 'A checks B\'s command');
    const r = await W.run(A.startOver());
    assert.equal(r.ok, true, r.why);
    assert.equal(A.verifying, null, 'the chain and its queue were dropped');
    release();
    await W.sleep(500);
  });
  assert.deepEqual(bad.map((e) => String(e?.message || e)), [], 'no TypeError in the check\'s callback');
});

simTest('a command check that throws counts as failed and a resend of that command is admitted again', async (W) => {
  // no beat meanwhile: a later command of the land, forced in after GAP_WAIT_MS, would overtake the resend
  // (BACKLOG "an AI's answer from a branch that then lost", cause a); this test is about the resend alone
  const [A, B] = await world(W, ['A', 'B'], { testOnly: { ...KEEP, beatMs: 600000 } });
  await W.until(() => A.chain.blocks.some((b) => b.cmds.some((e) => e.c && e.c.land === B.me && e.c.k === 'beat')), 20000, 'B\'s first beat is in (the next is 10 min away)');
  const c = A.chain;
  const orig = c.receiveCommand.bind(c);
  let thrown = 0;
  c.receiveCommand = (m) => {
    if (m?.c?.land === B.me && m.c.k === 'tool' && !thrown) { thrown++; return Promise.reject(new Error('the keeper\'s draw signature failed')); }
    return orig(m);
  };
  let r;
  const bad = await unhandledDuring(async () => { r = await W.run(B.call('tool', info(B, 'retried'))); });
  assert.deepEqual(bad.map((e) => String(e?.message || e)), [], 'the rejection is handled');
  assert.equal(thrown, 1);
  assert.ok(r && r.ok !== false, 'answered: B\'s resend was admitted and applied');
  assert.equal(described(A, B.me, 'retried').length, 1, 'applied once');
  assert.ok(!A.verifying?.has(B.me), 'its number left the set of checks');
  assert.ok((A.refused.badCommand || 0) >= 1, 'counted as a failed check');
  // a new term starts with no check of an earlier one
  A._keeperStart('rotation');
  assert.equal(A.verifying.size, 0);
});
