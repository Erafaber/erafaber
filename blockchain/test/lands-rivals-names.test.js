// The name of a land, a public key which its holder chooses, gives it nothing at a node where another land digs too (blockchain/CONTRACT.md row 9e2): 40 nodes, each with both names both ways round.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holderOf } from '../game/lands.js';
import { match } from './lands-rivals.js';

const J = JSON.stringify, two = (a, b) => [{ plot: a, n: 1 }, { plot: b, n: 1 }];

test('40 nodes of 1 to 8 items, each with both names both ways round: the two names have the same in all, within 5 %', { timeout: 60000 }, (t) => {
  const by = { lower: 0, higher: 0 };
  let nodes = 0;
  for (const [keeper, a, b, wild] of [[6, 7, 1], [3, 7, 1, true], [8, 7, 13], [16, 11, 17]]) for (const kind of ['tree', 'rock']) for (let seed = 0; seed < 5; seed++) {
    const amount = [7, 5, 1, 8, 3][seed]; nodes++;
    for (const flip of [false, true]) {
      const r = match({ keeper, wild, kind, seed, amount, start: nodes, flip, blocks: 10, game: false, sides: two(a, b) }), low = (holderOf(a) < holderOf(b)) !== flip ? a : b;
      assert.deepEqual([r.bad, r.left, r.land[a] + r.land[b]], [[], 0, amount]);
      by.lower += r.land[low]; by.higher += r.land[low === a ? b : a];
    }
  }
  t.diagnostic(J({ nodes, ...by }));
  assert.ok(nodes >= 40 && Math.abs(by.lower - by.higher) <= 0.05 * (by.lower + by.higher), J(by));
});
