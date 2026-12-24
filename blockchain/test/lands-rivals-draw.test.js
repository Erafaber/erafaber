// The draw that says who has the last items when several lands dig the same in one block (blockchain/CONTRACT.md row 9e2): one item at a node of another land's, of nobody's (chain.wild) and
// of a keeper that digs there too; the draw itself. match (lands-rivals.js) counts every item in every block.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORLD } from '../game/lands.js';
import { TEXTS, besieged, withFault } from './lands-war.js';
import { match } from './lands-rivals.js';

const J = JSON.stringify, sum = (l) => l.reduce((a, b) => a + b, 0), two = (a, b) => [{ plot: a, n: 1 }, { plot: b, n: 1 }];

test('one item that several dig in the same block: it goes by a draw, to each about as often, and once', { timeout: 60000 }, (t) => {
  const TIMES = 24;
  for (const [say, keeper, plots, wild] of [["another land's", 6, [7, 1]], ["nobody's", 3, [7, 1], true], ["the keeper's own", 6, [6, 7]], ["another land's, three", 6, [7, 1, 5]]]) {
    const won = Object.fromEntries(plots.map((p) => [p, 0])), part = TIMES / plots.length;
    for (let start = 1; start <= TIMES; start++) {
      const r = match({ keeper, wild, kind: 'tree', amount: 1, seed: start % 4, start, blocks: 6, game: false, sides: plots.map((plot) => ({ plot, n: 1 })) });
      assert.deepEqual([r.bad, r.left, sum(Object.values(r.land))], [[], 0, 1]);
      for (const p of plots) won[p] += r.land[p];
    }
    t.diagnostic(`${say}: ${J(won)}`);
    // fair draws: twice the deviation either way (4.9 of 12 for two, 4.6 of 8 for three); 6,000 of the draw alone, below, say it closer
    for (const n of Object.values(won)) assert.ok(Math.abs(n - part) <= 2 * Math.sqrt(part * (1 - 1 / plots.length)), J(won));
  }
  // and the count sees an item given twice: a keeper that grants it and leaves it in its node
  const fault = withFault('      n.amount = n.amount - took;\n', '', 'world'), seen = [1, 2, 3, 4, 5, 6].flatMap((start) => match({ keeper: 6, kind: 'tree', amount: 1, start, blocks: 6, game: false, sides: two(7, 1), texts: fault }).bad);
  assert.ok(seen.some((s) => /of nobody/.test(s)), J(seen));
});

test('the draw favours no plot, no node and no block', { timeout: 60000 }, () => {
  const text = TEXTS.world.replace('\nfn draw(h, node, who) {', () => '\nview fn draws(x) { let out = []; for i in range(0, 200) { push(out, draw(x.h + i, x.node, x.a) < draw(x.h + i, x.node, x.b)); } return out; }\nview fn firsts(x) { let out = [0, 0, 0]; for i in range(0, 200) { let l = []; for w in x.who { push(l, draw(x.h + i, x.node, w)); } let j = 0; if l[1] < l[j] { j = 1; } if l[2] < l[j] { j = 2; } out[j] = out[j] + 1; } return out; }\nfn draw(h, node, who) {');
  const { g } = besieged({ n: 1, V: 6, some: [6], at: () => null, texts: { ...TEXTS, world: text } });
  let all = 0, first = 0;
  for (const [a, b] of [[1, 7], [7, 13], [0, 24], [85, 86], [12, 13]]) for (const node of [3, 622, 901]) for (const h of [10, 40000]) {
    const r = g.call(WORLD, 'draws', { a, b, h, node }, 'anyone');
    assert.equal(r.ending, 0, r.text);
    const n = r.result.filter(Boolean).length;
    // 200 fair draws: 100, and 7.1 either way; five times that is past any chance
    assert.ok(Math.abs(n - 100) < 36, `${a} before ${b} at node ${node}: ${n} of 200`);
    all += 200; first += n;
  }
  assert.ok(Math.abs(first / all - 0.5) < 0.02, `${first} of ${all}`);
  // of three
  const won = [0, 0, 0];
  for (const who of [[12, 60, 84], [0, 156, 300], [84, 85, 86]]) for (const node of [3, 622, 901]) for (const h of [10, 40000]) {
    const r = g.call(WORLD, 'firsts', { who, h, node }, 'anyone');
    assert.equal(r.ending, 0, r.text);
    for (const [i, n] of r.result.entries()) { assert.ok(Math.abs(n - 200 / 3) < 34, `${who} at node ${node}: ${r.result}`); won[i] += n; }
  }
  for (const n of won) assert.ok(Math.abs(n / 3600 - 1 / 3) < 0.03, won.join());
});
