// Groups run apart and everything in one run give one World (blockchain/CONTRACT.md row 9b): populations of programs
// that read, purely call, message, link, call along links and use slots, on a chain of version 6. Every block is done
// again from the state the last one left: whole, whole with the orders of its groups taken in other orders, and each
// group alone (population.js, apart.js), its writes joined with the others'.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { canon } from '../src/canon.js';
import { GROUPS } from '../src/limits.js';
import { REASON_V2 } from '../src/box.js';
import { HAND, linkBench, mine6 } from './link-programs.js';
import { Apart } from './apart.js';
import { CELL, runPopulation } from './population.js';

const PROGRAMS = 100, BLOCKS = 9;
for (const seed of [1, 2, 3]) {
  test(`a population of ${PROGRAMS} programs, seed ${seed}: each of ${BLOCKS} blocks gives one digest whole, in other orders of its groups, and each group alone`, { timeout: 60000 }, async (t) => {
    const B = await linkBench(ed25519, { name: 'groups ' + seed, people: PROGRAMS, count: 1, seeds: [] });
    for (let i = 0; i < PROGRAMS; i++) await B.order(B.p(i), mine6('cell', CELL));
    for (let n = 0; n < PROGRAMS;) { const b = await B.block(); assert.ok(b.reasons.every((r) => r === 0), b.reasons.join()); n += b.reasons.length; }
    const said = await runPopulation(B, { count: PROGRAMS, blocks: BLOCKS, seed, name: (i) => B.pub(i) + '.cell' });
    t.diagnostic(JSON.stringify(said));
    assert.ok(said.largest <= GROUPS.programs && said.largest > 8 && said.grouped > 40 && said.work > 10, JSON.stringify(said));
    for (const k of ['applied', 'lost', 'accepted', 'refused', 'closed', 'stood', 'waited']) assert.ok(said[k] > 0, k + ': ' + JSON.stringify(said));
  });
}

test('versions of one program that keep their slots elsewhere, called in one block: kept ones by id and by name@N, one installed in the block; no slot has two writers, no run reads one live but its caller\'s, whatever the order of the groups', { timeout: 60000 }, async () => {
  const B = await linkBench(ed25519, { name: 'groups versions', people: 3, count: 2, seeds: [] });
  const P = B.name(0, 'p'), X = B.name(1, 'hand'), REACH = { write: ['{self}/*'] };
  const KEYS = 'fn at(place, who, k) { return join([self(), "/", place, "/", who, "/", k], ""); }\nfn main(x) { return 0; }\n';
  // the first keeps slots under was/ and writes box/ as its own keys; the second, in force, the other way round
  const FIRST = { source: KEYS + `entry fn old(v) { write(at("was", caller(), "k"), v); return 1; }
entry fn look(who) { let k = at("box", who, "k"); let saw = "nothing"; if exists(k) { saw = read(k); } write(join([self(), "/saw"], ""), [saw, len(scan(join([self(), "/box/"], ""), null, 9))]); return 1; }
entry fn take(who) { write(at("box", who, "k"), "by the first version"); return 1; }
`, reach: REACH, entries: { old: { write: ['{self}/was/{slot}/*'] } } };
  const SECOND = { source: KEYS + `entry fn put(x) { write(at("box", caller(), x.k), x.v); return 2; }
entry fn set(who) { write(at("was", who, "k"), "by the program"); return 2; }
`, reach: REACH, entries: { put: { write: ['{self}/box/{slot}/*'] } } };
  // the third keeps them inside what is one caller's slot of the second
  const THIRD = { source: KEYS + 'entry fn put(v) { write(at("box/' + X + '", caller(), "k"), v); return 3; }\n', reach: REACH, entries: { put: { write: ['{self}/box/' + X + '/{slot}/*'] } } };
  const byId = (i, id, entry, v) => B.order(B.p(i), { kind: 'call', program: P, id, entry, input: JSON.stringify(v) });
  await B.order(B.p(0), mine6('p', FIRST));
  await B.order(B.p(1), mine6('hand', HAND));
  assert.deepEqual((await B.block()).reasons, [0, 0]);
  await B.order(B.p(0), { ...mine6('p', SECOND), keep: true });
  assert.deepEqual((await B.block()).reasons, [0]);
  const first = (await B.a.versions(P))[0].id, box = P + '/box/' + X + '/k', nested = P + '/box/' + X + '/' + B.pub(0) + '/k';
  await B.call(1, X, 'go', [[P + ':put', { k: 'k', v: 'before' }]]);
  assert.deepEqual((await B.block()).reasons, [0]);

  /** The block of the orders waiting, done again: its groups the other way round, and apart; what each program's orders gave. */
  const again = async (pairs) => {
    const { block } = await B.block(), apart = new Apart(B.genesis), mine = (o) => o.program === X;
    assert.ok(block.orders.some(mine) && !block.orders.every(mine));
    for (const orders of [[...block.orders.filter(mine), ...block.orders.filter((o) => !mine(o))], [...block.orders.filter((o) => !mine(o)), ...block.orders.filter(mine)]]) {
      const w = apart.whole(pairs, block.height, orders);
      assert.deepEqual([w.state, orders.map((o) => canon(w.receipts[orders.indexOf(o)]))], [block.state, orders.map((o) => canon(block.receipts[block.orders.indexOf(o)]))]);
    }
    for (const turn of [undefined, (a, b) => (a < b ? 1 : -1)]) { const a = apart.apart(pairs, block.height, block.orders, turn); assert.deepEqual([a.groups, a.two, a.state], [2, [], block.state]); }
    return Object.fromEntries(block.orders.map((o, i) => [o.entry || o.kind, block.receipts[i].reason]));
  };
  const pairs = () => JSON.parse(B.a.snapshotText()).pairs;

  let was = pairs();
  await byId(0, first, 'look', X);
  await byId(0, first, 'take', X);
  await B.call(0, P, 'set', X);
  await byId(2, first, 'old', 'by a kept slot entry');
  await B.call(1, X, 'go', [[P + ':put', { k: 'k', v: 'now' }], [P + '@1:old', 'by a kept slot entry']]);
  assert.deepEqual(await again(was), { look: 0, take: REASON_V2.outsideReach, set: 0, old: REASON_V2.noLink, go: 0 });
  assert.deepEqual([B.json(P + '/saw'), B.json(box), B.json(P + '/was/' + X + '/k'), B.json(P + '/was/' + B.pub(2) + '/k')], [['before', 1], 'now', 'by the program', null]);

  was = pairs();
  await B.order(B.p(0), mine6('p', THIRD));
  await B.call(0, P, 'put', 'by the version of this block');
  await B.call(1, X, 'go', [[P + ':put', { k: B.pub(0) + '/k', v: 'its caller' }]]);
  assert.deepEqual(await again(was), { install: 0, put: REASON_V2.noLink, go: 0 });
  assert.equal(B.json(nested), 'its caller');
  // from the next block it is the version in force
  await B.call(0, P, 'put', 'by the version in force');
  assert.deepEqual([(await B.block()).reasons, B.json(nested)], [[0], 'by the version in force']);
  assert.deepEqual(B.checks, []);
});
