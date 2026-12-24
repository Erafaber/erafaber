// Units of two lands at one bush for 900 blocks (blockchain/CONTRACT.md row 9e2), beside the same in the real game: at nobody's, which chain.wild keeps, another land's and a keeper's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { match } from './lands-rivals.js';

const J = JSON.stringify, two = (a, b) => [{ plot: a, n: 1 }, { plot: b, n: 1 }];

for (const [say, keeper, a, b, flip, wild] of [["nobody's", 3, 7, 1, true, true],["another land's", 6, 7, 1, false], ["the keeper's own", 6, 6, 7, false]]) test(`a bush for 900 blocks, ${say}: of all its growths each land has its part of the game's, within a tenth`, { timeout: 60000 }, (t) => {
  const r = match({ keeper, wild, kind: 'bush', amount: 6, food: 20, sides: two(a, b), blocks: 900, flip }), part = (o) => o[a] / (o[a] + o[b]), all = (o) => o[a] + o[b];
  t.diagnostic(J({ game: r.game, land: r.land, asks: r.asks }));
  assert.deepEqual([r.bad, r.late], [[], 0]);
  assert.ok(all(r.game) >= 54 && all(r.land) >= all(r.game) - 6 && all(r.land) <= all(r.game), 'as many growths, but for the last');
  assert.ok(Math.abs(part(r.land) - part(r.game)) <= 0.1, J([part(r.land), part(r.game)]));
});
