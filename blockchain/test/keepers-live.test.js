// Lands that live (src/keeper.js) in simulated time (keepers-sim.js): the turns through many terms, writers that fall silent, a World asleep, a
// page opened again (keepers-return.test.js: a longer absence, a newcomer). At the end of each: one chain, the turns kept (worked out again in keepers-sim.js), no order lost without a word and none applied twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KEEPERS } from '../src/limits.js';
import { pauses, settled, told, turnFaults, world } from './keepers-sim.js';
import './shelf-sim.js';

const MIN = 60000;
const good = async (S, most) => { const r = await settled(S, most); assert.deepEqual(r.faults, []); return r; };

test('six lands for 20 minutes: a block a second, 20 terms, every writer the one of the lot; marks of all in the blocks; what it costs in messages', async (t) => {
  const S = await world(6, { ms: 20 * MIN, seed: 'terms' }), a = S.live.get(0), h = a.node.head.height; assert.ok(h >= 1185 && h <= 1200, String(h));
  const { blocks } = await good(S); assert.deepEqual(pauses(blocks).filter(([x]) => x > 2), []);
  const by = new Set(blocks.map((b) => b.author)); assert.ok(by.size >= 5); assert.equal(a.node.marksHeld.length, 6);
  assert.deepEqual([...S.live.values()].map((x) => x.keeper.stats.moved), [0, 0, 0, 0, 0, 0]);
  const per = Object.fromEntries(Object.entries(S.traffic.kinds).map(([k, v]) => [k, Math.round(v.n / 21)])); t.diagnostic(JSON.stringify({ messagesAMinute: per }));
});

test('a writer falls silent: the next in line writes after 3 s; two that fall together: the one after them after 4 or 5; whoever takes over keeps the term', async () => {
  const S = await world(6, { ms: 100000, seed: 'silent' }), writer = () => { for (const x of S.live.values()) return S.index(x.node.last.author); }, first = S.live.get(0).node.head.height;
  S.leave(writer()); await S.run(30000);
  const x = [...S.live.values()][0].node, line = x.last.turns.lot.map((p) => S.index(p)).filter((i) => S.live.has(i) && i !== writer()).sort((p, q) => x.waitOf(S.W.pub(p)) - x.waitOf(S.W.pub(q)));
  S.leave(writer()); S.leave(line[0]); const { blocks } = await good(S);
  const p = pauses(blocks).filter(([h]) => h > first); assert.equal(p.length >= 2, true, JSON.stringify(p)); assert.deepEqual([p[0][1] >= 3 && p[0][1] <= 4, p[1][1] >= 4 && p[1][1] <= 6], [true, true], JSON.stringify(p));
});

test('nobody is there: no block; one wakes the World alone in a few seconds and it goes on, whether it slept two hours or two days; others find it', async () => {
  for (const [hours, seed] of [[2, 'sleep'], [48, 'long sleep']]) {
    const S = await world(5, { ms: 100000, seed }), kept = [0, 1, 2, 3, 4].map((i) => S.leave(i).storage), h = 1; await S.run(hours * 60 * MIN);
    const x = await S.join(3, { storage: kept[3] }), was = x.node.head.height; assert.ok(was > h); await S.run(20000);
    assert.ok(x.node.head.height >= was + 8, 'it wrote ' + (x.node.head.height - was)); assert.match(told(x, 'live')[0].text, /Nobody else/); await S.run(40000);
    for (const i of [0, 1, 2, 4]) await S.join(i, { storage: kept[i] });
    const { blocks } = await good(S); assert.ok(blocks !== null && pauses(blocks).some(([, s]) => s > hours * 3600));
  }
});

test('all wake at once: one of them writes first, no branch of more than a block or two', async () => {
  const S = await world(5, { ms: 100000, seed: 'all at once' }), kept = [0, 1, 2, 3, 4].map((i) => S.leave(i).storage); await S.run(120 * MIN);
  for (const i of [0, 1, 2, 3, 4]) await S.join(i, { storage: kept[i] }); await S.run(MIN);
  assert.ok([...S.live.values()].every((x) => told(x, 'branch').every((e) => e.blocks <= 2))); assert.ok((await good(S)).took === 0);
});

test('a page that closes with an order no block holds yet sends it again when it opens; a computer that stood still for a minute listens before it writes', async () => {
  const S = await world(4, { ms: 60000, orders: false, seed: 'closed' }), x = S.live.get(1); S.cut([[1], [0, 2, 3]]);
  const r = await x.keeper.order({ entry: 'note', input: '7', kind: 'call', program: 'chain.register' }); assert.ok(r.ok); S.leave(1); S.heal(); await S.run(20000);
  const y = await S.join(1, { storage: x.storage }); await S.run(20000); assert.ok(told(y, 'order').some((e) => e.hash === r.hash && e.what === 'held')); assert.equal(S.live.get(0).node.read('chain.register/note/' + S.W.pub(1)), '7');
  // the timers of land 2 stop for 40 s, as those of a page in the background: it is out of its turn, then back
  const z = S.live.get(2); z.keeper.stop(); await S.run(40000); z.keeper.start(); assert.equal(z.keeper.info.phase, 'listening'); await S.run(20000); assert.equal(z.keeper.info.phase, 'live');
  await good(S); assert.deepEqual(turnFaults(await S.blocks(S.live.get(0)), S.live.get(0).node.last.holders), []);
  assert.equal((await (async () => { const n = await S.join(0, { storage: S.leave(0).storage }); return n.keeper.order({ entry: 'note', input: '1', kind: 'call', program: 'chain.register' }); })()).why, 'behind');
  assert.equal(KEEPERS.term, 60);
});
