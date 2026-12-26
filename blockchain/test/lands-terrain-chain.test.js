// A World from its genesis alone on a chain of version 8 (blockchain/CONTRACT.md row 12c1): no order makes it, whoever is the author; 24 participants claim, begin and play on three nodes, one node replays all, and one goes on
// from a snapshot of the middle of the making; another seed is another genesis and another ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { CLAIMS, LAND, WILD, WORLD } from '../game/lands.js';
import { lateNodes } from './lands-programs.js';
import { keysOf, madeOf, seedOf, unlike } from './lands-terrain.js';
import { keysAt, plotAt, terrainBench } from './lands-terrain-bench.js';

const J = JSON.stringify;

test('no order at all: two chains of other authors and the box come to the same keys at every block; another seed is another genesis and another ground', { timeout: 60000 }, async (t) => {
  const A = await terrainBench(seedOf(1), { name: 'erafaber-terrain-a' }), B = await terrainBench(seedOf(1), { name: 'erafaber-terrain-b' }), C = await terrainBench(seedOf(2), { name: 'erafaber-terrain-a' }); assert.notEqual(A.keys.author.pub, B.keys.author.pub);
  assert.equal(A.keys.author.pub, C.keys.author.pub); assert.notEqual(A.gh, C.gh); let made = 0;
  for (let h = 1; h <= 8; h++) {
    for (const X of [A, B, C]) { const b = await X.block(); assert.deepEqual(b.block.rules.map((r) => [r.name, r.ending]), [['claims', 0], ['wild', 0], ['world', 0]]); assert.ok(b.block.rules.every((r) => r.fuel <= 440000)); }
    assert.deepEqual(unlike(keysAt(A), keysAt(B)), []); if (made === 0 && A.reader.read(CLAIMS + '/sealed')) made = h;
  }
  const g = madeOf(seedOf(1)); assert.equal(g.height, made); assert.equal(made, 5); assert.deepEqual(unlike(keysAt(A), keysOf(g.state.pairs())), []);
  const other = unlike(keysAt(A), keysAt(C)); for (const re of [/^chain\.world\/grid\//, /^chain\.world\/water\//, /^chain\.wild\/\d+\/nodes$/]) assert.ok(other.some((k) => re.test(k))); assert.ok(other.every((k) => /^chain\.(world\/(grid|water)|wild)\//.test(k)), J(other.slice(0, 5)));
  t.diagnostic(J({ made, keys: keysAt(A).size, other: other.length })); for (const X of [A, B, C]) assert.deepEqual(X.checks.filter((c) => !c.ok), []);
});

test('24 participants claim, begin and play a World that made itself; three nodes agree, and so do one that replays it and one from a snapshot of the middle of the making', { timeout: 110000 }, async (t) => {
  const N = 24, B = await terrainBench(seedOf(3), { count: 3, people: N, claim: { every: 1 } }), who = (i) => B.pub(i); let snapshot = null, orders = 0, failed = [];
  for (let n = 0; n < 62; n++) {
    if (B.reader.read(CLAIMS + '/sealed')) B.reader.known();
    if (n > 2) for (let i = 0; i < N; i++) {
      const p = plotAt(B, i), name = `${LAND}.${who(i)}`; if (p === null) { if (B.reader.claims().waits === null && [...Array(i).keys()].every((k) => plotAt(B, k) !== null)) await B.call(i, CLAIMS, 'claim', { name: 'N' + i }); continue; }
      await B.call(i, name, 'turn', {});
      if (B.reader.begun(p) && n % 6 === i % 6) for (const u of B.reader.own(p, 'units')) if (u.order.type === 'idle') { const l = Object.entries(B.reader.kept(p)).filter(([, x]) => ['berry_bush', 'tree', 'rock'].includes(x.kind) && x.amount > 0); await B.call(i, name, 'order', { units: [u.id], order: { type: 'gather', nodeId: l[(i + n) % l.length][0] } }); orders++; }
    }
    const b = await B.block(); for (const [k, r] of b.reasons.entries()) if (r !== 0) failed.push([b.height, b.block.orders[k].entry]); if (b.height === 2) snapshot = B.a.snapshotText();
  }
  B.reader.known(); const plots = [...B.reader.owners.keys()], gathered = plots.filter((p) => B.reader.own(p, 'units')?.some((u) => Object.keys(u.carry).length > 0));
  t.diagnostic(J({ height: B.a.head.height, lands: plots.length, orders, gathered: gathered.length, failed: failed.length, first: failed.slice(0, 5) }));
  assert.equal(plots.length, N); const ticks = plots.map((p) => B.reader.own(p, 'turn').t); assert.ok(ticks.every((n) => n >= 20) && ticks.filter((n) => n >= 200).length >= 12, J(ticks)); assert.ok(orders > 60 && gathered.length > 10); assert.deepEqual(failed.filter(([h]) => h > 5), []);
  // (the snapshot was taken with the World half made)
  const half = new Map(JSON.parse(snapshot).pairs); assert.ok(half.has(WORLD + '/by') && !half.has(WORLD + '/sealed') && !half.has(WILD + '/sealed'));
  await lateNodes(ed25519, B, snapshot, 2); assert.deepEqual(B.checks.filter((c) => !c.ok), []); assert.equal(new Set(B.nodes.map((n) => n.head.hash)).size, 1);
});
