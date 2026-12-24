// Units of several lands at one node (blockchain/CONTRACT.md row 9e2), each match beside the same one in the real game: who works there and how long says what each land
// has, as in the game within one item, whoever keeps the node and whichever land has the lower name (a public key, which its holder chooses).
// match (lands-rivals.js) counts in every block that the node gave what the lands were granted, no more and no less. Many settlers a side: lands-rivals-many.test.js; the draw for the last
// item: lands-rivals-draw.test.js; 40 nodes with both names: lands-rivals-names.test.js; a bush for 900 blocks: lands-rivals-bush.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { match } from './lands-rivals.js';

const J = JSON.stringify, sum = (l) => l.reduce((a, b) => a + b, 0);
const two = (a, b, x = {}, y = {}) => [{ plot: a, n: 1, ...x }, { plot: b, n: 1, ...y }];
/** Land 6 keeps the nodes of its ground, chain.wild those of plot 12; 6 is a side where the keeper digs too. */
const TABLE = {
  "nobody's node": {
    'two equal rivals': { keeper: 12, kind: 'gold_vein', amount: 6, sides: two(7, 13) },
    'an odd number of items': { keeper: 12, kind: 'gold_vein', amount: 5, sides: two(7, 13) },
    'one unit against three': { keeper: 12, kind: 'gold_vein', amount: 6, sides: [{ plot: 7, n: 1 }, { plot: 13, n: 3 }] },
    'one that comes 20 ticks later': { keeper: 12, kind: 'gold_vein', amount: 6, sides: two(7, 13, {}, { at: 20 }) },
    'one that comes 50 ticks later': { keeper: 12, kind: 'gold_vein', amount: 6, sides: two(7, 13, {}, { at: 50 }) },
    'three lands': { keeper: 12, kind: 'gold_vein', amount: 6, sides: [...two(7, 13), { plot: 11, n: 1 }] },
    'better tools': { keeper: 12, kind: 'iron_vein', amount: 10, sides: two(7, 13, {}, { tools: 'stone_tools' }) },
  },
  "another land's node": {
    'two equal rivals': { keeper: 6, kind: 'tree', amount: 8, sides: two(7, 1) },
    'an odd number of items': { keeper: 6, kind: 'tree', amount: 7, sides: two(7, 1) },
    'one unit against three': { keeper: 6, kind: 'tree', amount: 8, sides: [{ plot: 7, n: 1 }, { plot: 1, n: 3 }] },
    'one that comes 20 ticks later': { keeper: 6, kind: 'tree', amount: 8, sides: two(7, 1, {}, { at: 20 }) },
    'one that comes 50 ticks later': { keeper: 6, kind: 'tree', amount: 8, sides: two(7, 1, {}, { at: 50 }) },
    'three lands': { keeper: 6, kind: 'tree', amount: 8, sides: [...two(7, 1), { plot: 5, n: 1 }] },
    'better tools': { keeper: 6, kind: 'rock', amount: 10, sides: two(7, 1, {}, { tools: 'stone_tools' }) },
  },
  "a node whose keeper's own units dig there": {
    'the keeper and a visitor': { keeper: 6, kind: 'tree', amount: 8, sides: two(6, 7) },
    'an odd number of items': { keeper: 6, kind: 'tree', amount: 7, sides: two(6, 7) },
    'one of the keeper\'s against three': { keeper: 6, kind: 'tree', amount: 8, sides: [{ plot: 6, n: 1 }, { plot: 7, n: 3 }] },
    'three of the keeper\'s against one': { keeper: 6, kind: 'tree', amount: 8, sides: [{ plot: 6, n: 3 }, { plot: 7, n: 1 }] },
    'a visitor 20 ticks later': { keeper: 6, kind: 'tree', amount: 8, sides: two(6, 7, {}, { at: 20 }) },
    'a visitor 50 ticks later': { keeper: 6, kind: 'tree', amount: 8, sides: two(6, 7, {}, { at: 50 }) },
    'the keeper 20 ticks later': { keeper: 6, kind: 'tree', amount: 8, sides: two(6, 7, { at: 20 }) },
    'the keeper 50 ticks later': { keeper: 6, kind: 'tree', amount: 8, sides: two(6, 7, { at: 50 }) },
    'better tools': { keeper: 6, kind: 'rock', amount: 10, sides: two(6, 7, {}, { tools: 'stone_tools' }) },
    'a rock, with stone tools': { keeper: 6, kind: 'rock', amount: 10, sides: two(6, 7, { tools: 'stone_tools' }, { tools: 'stone_tools' }) },
  },
};
for (const [where, cases] of Object.entries(TABLE)) test(`${where}: each land has what the game gives it, within one item, with either name and in another block`, { timeout: 60000 }, (t) => {
  for (const [say, x] of Object.entries(cases)) {
    const had = [];
    for (const start of [1, 4]) for (const flip of [false, true]) {
      const r = match({ ...x, start, flip, blocks: 14 }), of = (o) => x.sides.map((s) => o[s.plot]);
      assert.deepEqual([r.bad, r.late, r.left, r.gameLeft], [[], 0, 0, 0], say);
      assert.equal(sum(of(r.land)), x.amount, say);
      for (const [i, n] of of(r.game).entries()) assert.ok(Math.abs(of(r.land)[i] - n) <= 1, `${say}: ${J(of(r.land))}, in the game ${J(of(r.game))}`);
      // a load, one ask: rivals ask no more often than who is alone
      assert.ok(r.asks <= sum(x.sides.filter((s) => s.plot !== x.keeper).map((s) => s.n)), `${say}: ${r.asks} asks`);
      if (!had.length) had.push('game ' + of(r.game).join(' '));
      had.push(of(r.land).join(' '));
    }
    t.diagnostic(`${say}: ${had.join(', ')}`);
  }
});
