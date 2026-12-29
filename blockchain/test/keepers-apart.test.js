// Players who are not there together (blockchain/CONTRACT.md, "Row 12c2"), in simulated time (keepers-sim.js, keepers-apart.mjs): who comes in while the founder writes; two who played alone at different times; a World
// where all are there and nobody orders anything; one where nobody holds a land yet; and one whose lands are all away. Lands that lie about it: keepers-strangers.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';
import { person } from './keepers-bench.js';
import { Sim, settled, told, world } from './keepers-sim.js';
import './shelf-sim.js';

const MIN = 60000, good = async (S, most) => { const r = await settled(S, most); assert.deepEqual(r.faults, []); return r; };
const call = (entry, x = 0) => ({ entry, input: JSON.stringify(x), kind: 'call', program: 'chain.register' });

test('players who come in while the founder writes and nobody holds a land: they are in its World once a copy of it is kept, write no block beside the founder\'s, and nothing is undone', async () => {
  for (const n of [1, 4]) {
    const S = await new Sim({ boot: true, guard: true, orders: false, seed: 'come in ' + n }).found(0); S.W.first = []; const f = await S.join(9, { who: S.W.founder }); await S.run(14000); const was = f.node.head.height; assert.ok(was >= 10);
    const xs = []; for (let i = 0; i < n; i++) xs.push(await S.join(20 + i, { fresh: true, who: await person(60 + i) })); await S.run(75000);
    for (const x of xs) { assert.match(told(x, 'live')[0].text, /You are in the World with others/); assert.equal(told(x, 'branch').length, 0); assert.equal(x.keeper.stats.written, 0); }
    assert.ok(S.one()); assert.ok(f.node.head.height >= was + 74); for (const b of await S.blocks(f)) assert.equal(b.author, S.W.founder.pub);
  }
});

test('two who played alone at different times, for minutes or for hours, one land or two: whoever comes takes the World as the other left it, the first runs what it missed when it returns, and only what the last copy did not hold yet is gone', { timeout: 110000 }, async (t) => {
  const jobs = [...[[75, 3], [30, 3], [10, 3], [3, 75], [3, 30], [30, 30]].map((min) => ({ min, sides: [[0], [1]] })), { min: [75, 3], sides: [[0], [1, 2]] }, { min: [30, 5], sides: [[2], [0, 1]] }, { min: [5, 30], sides: [[0, 1], [2]] }], r = await runJobs(new URL('./keepers-apart.mjs', import.meta.url), jobs);
  for (const [i, x] of r.entries()) {
    const { min, sides } = jobs[i], what = JSON.stringify([jobs[i], x]); t.diagnostic(JSON.stringify({ first: x.first, last: x.last, left: x.worst.left, min, sides, tookSeconds: x.took / 1000 }));
    assert.deepEqual([x.faults, x.went], [[], true], what); assert.ok(x.took >= 0 && x.took <= 30000, what); assert.ok(x.worst.left <= 70 && x.first - x.last <= 70, what);
    // the state is taken only by who has been away for more than the hour whose blocks are kept, or finds nobody to give them; no others are told of a World not run here
    assert.ok(x.missed[1].some((n) => n === 1) && x.missed[0].every((n) => n === (min[1] > 60 ? 1 : 0)), what);
  }
});

test('an order told lost when its land went to the last copy, of which another computer kept a copy: when that one enters its player is told, and it counts once', { timeout: 60000 }, async () => {
  const S = await world(3, { guard: true, ms: 70000, orders: false, seed: 'copies' }), at = [0, 1, 2].map((i) => S.leave(i).storage), alone = await S.join(0, { storage: at[0] }), note = (y, x) => y.keeper.order(call('note', x)); await S.run(20000);
  // its orders are in blocks after the last copy when the page closes (as when more orders were given since than are kept: the first of them is gone, so none after it can be sent)
  const given = []; for (let k = 0; k < 5; k++) { const r = await note(alone, 'old ' + k); assert.ok(r.ok, r.text); given.push(r); await S.run(3000); } assert.deepEqual(S.shelf.line.map((e) => e.height), [60, 0]); const { storage } = S.leave(0), texts = [], name = (r) => 'own/' + String(r.seq).padStart(12, '0'); for (const r of given) texts.push(await storage.get(name(r)));
  await storage.delete(name(given[0])); await S.join(1, { storage: at[1] }); await S.join(2, { storage: at[2] }); await S.run(65 * MIN);
  const y = await S.join(0, { storage }); await S.run(20000); assert.ok(S.one()); assert.equal(y.keeper.stats.moved, 1); assert.deepEqual(told(y, 'order').map((e) => [e.seq, e.what]), given.slice(1).map((r) => [r.seq, 'lost']));
  const again = await note(y, 'new'); assert.equal(again.seq, given[0].seq); await S.run(5000); for (const i of [1, 2]) S.send(i, null, 'order\n' + texts[1]); await S.run(5000);
  const last = told(y, 'order').at(-1); assert.deepEqual([last.hash, last.what, last.late], [given[1].hash, 'held', true]); assert.match(last.text, /after all/); assert.equal(S.live.get(1).node.read('chain.register/note/' + y.pub), '"old 1"');
  assert.equal(told(y, 'order').filter((e) => e.hash === given[1].hash && e.what === 'held').length, 1); assert.equal((await note(y, 'next')).seq, given[2].seq); await good(S);
});

test('a World of more than an hour in which nobody orders anything: a newcomer takes the last copy, one who comes back after 70 minutes too, and both live in it', { timeout: 60000 }, async () => {
  const S = await world(4, { guard: true, orders: false, ms: 100000, seed: 'calm' }), kept = S.leave(3).storage; await S.run(70 * MIN); const a = S.live.get(0).node; assert.ok(a.held.from > 1);
  const n = await S.join(20, { fresh: true, who: await person(60) }); await S.run(30000); const y = await S.join(3, { storage: kept }); await S.run(30000);
  for (const x of [n, y]) { assert.equal(told(x, 'missed').length, 1); assert.ok(x.node.last.holders.length === 4); } assert.ok(S.one()); assert.match(told(n, 'missed')[0].text, /took the World as it was last kept/);
  // the newcomer's claim makes it the only land with an order, so all the lot is it: copies are put all the same
  const r = await n.keeper.order(call('claim')); assert.ok(r.ok); await S.run(3 * MIN); assert.ok(S.shelf.line[0].height > a.head.height - 70); assert.equal(a.last.holders.length, 5); await good(S);
});

test('nobody holds a land and the founder has written alone for more than an hour: a newcomer takes that World, the founder keeps it, and the claim enters', { timeout: 60000 }, async () => {
  const S = await new Sim({ boot: true, guard: true, orders: false, seed: 'founder alone' }).found(0); S.W.first = []; const f = await S.join(9, { who: S.W.founder }); await S.run(66 * MIN); assert.ok(f.node.held.from > 1);
  const n = await S.join(20, { fresh: true, who: await person(60) }); await S.run(30000); assert.ok(S.one()); assert.equal(told(n, 'missed').length, 1); assert.equal(n.keeper.stats.written, 0);
  assert.ok((await n.keeper.order(call('claim'))).ok); await S.run(60000); assert.deepEqual(f.node.last.holders, [n.pub]); assert.ok(S.one()); assert.equal(f.keeper.stats.moved, 0); assert.ok(n.keeper.stats.written > 20);
});

test('all who hold a land are away: with the founder there or without, a visitor\'s claim enters within a minute and the World goes on at a block a second; a land that comes back is in it again', async () => {
  for (const founder of [true, false]) {
    const S = await world(3, { guard: true, ms: 60000, orders: false, seed: 'all away ' + founder }), v = await S.join(20, { who: await person(60) }); if (founder) await S.join(9, { who: S.W.founder }); await S.run(15000); assert.ok(S.one());
    const kept = [0, 1, 2].map((i) => S.leave(i).storage), was = v.node.head.height, r = await v.keeper.order(call('claim')); assert.ok(r.ok); await S.run(MIN);
    assert.deepEqual(told(v, 'order').map((e) => e.what), ['held']); assert.ok(v.node.last.holders.includes(v.pub)); await S.run(MIN); assert.ok(v.node.head.height >= was + 70, String(v.node.head.height - was)); assert.ok(S.one());
    const y = await S.join(1, { storage: kept[1] }); await S.run(30000); assert.ok(S.one()); assert.equal(y.keeper.stats.moved, 0); assert.ok(y.node.last.holders.includes(v.pub));
  }
});

test('lands that come back after 70 minutes in which only somebody they do not know played, with the founder there: they go into that World, are told who vouches for it, and undo nothing', { timeout: 60000 }, async () => {
  for (const n of [1, 2]) {
    const S = await world(n, { every: 9000, guard: true, ms: 60000, seed: 'strangers played ' + n }), f = await S.join(9, { who: S.W.founder }); f.quiet = true; await S.run(20000); const kept = Array.from({ length: n }, (_, i) => S.leave(i).storage);
    const v = await S.join(20, { fresh: true, who: await person(60) }); v.quiet = true; await S.run(20000); assert.ok((await v.keeper.order(call('claim'))).ok); v.quiet = false; await S.run(70 * MIN); const was = v.node.head, xs = [];
    for (let i = 0; i < n; i++) xs.push(await S.join(i, { storage: kept[i] })); await S.run(2 * MIN); assert.ok(S.one()); assert.equal(v.node.hashAt(was.height), was.hash); assert.deepEqual([v, f].map((x) => x.keeper.stats.moved), [0, 0]);
    for (const x of xs) { assert.equal(told(x, 'missed').length, 1); assert.match(told(x, 'live')[0].text, /with others/); }
    assert.ok(told(xs[0], 'missed')[0].vouched.includes(v.pub)); await good(S);
  }
});
