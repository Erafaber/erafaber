// Who comes into a World in which nobody holds a land yet, while somebody without one writes its blocks (blockchain/CONTRACT.md, "Row 12c5b"), in simulated time: the block that takes his claim reaches him at once, and the land he is shown is the one he keeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, RICH } from './shared-lib.js';

test('the founder\'s page writes and claims nothing: a newcomer has the block with his claim within seconds of its writing, writes none beside it, and keeps the plot he was shown', async (t) => {
  const took = [];
  for (const seed of ['writer 1', 'writer 2', 'writer 3', 'writer 4']) {
    const G = await Group.make({ data: RICH, seed }), f = await G.open('founder'); await G.until(() => f.live && f.node.head.height > 62, 60); await G.run(3000);
    const a = await G.open(1); a.world.join('Ada'); await G.until(() => f.node.last.holders.length === 1, 60); const { height } = f.node.head, hash = f.node.head.hash, s = await G.until(() => a.plot !== null, 30); took.push(s);
    assert.ok(s <= 4, `${seed}: ${s} s after the block was written`); assert.equal(a.node.hashAt(height), hash, seed + ': the block that the founder wrote'); const { plot } = a; await G.run(20000); assert.equal(a.plot, plot); assert.equal(new Set(a.of('welcome').map((m) => m.you.plotId).filter((p) => p !== null)).size, 1); await G.same(); G.close();
  }
  t.diagnostic('the land shown after ' + took.join(', ') + ' s');
});
