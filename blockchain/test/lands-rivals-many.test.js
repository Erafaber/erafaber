// Several settlers of each of two lands at one node that holds less than they all dig in a block (blockchain/CONTRACT.md row 9e2): both dig the same items before either
// can see it, so the draw parts them, and neither the lower name nor the keeper, whose own node it is, has them all. At a node of a land whose own units dig there, of
// another land and of nobody (chain.wild); then a grove, every tree of a ground with four items. match (lands-rivals.js) counts every item in every block.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holderOf } from '../game/lands.js';
import { match } from './lands-rivals.js';

const J = JSON.stringify, sides = (a, b, n) => [{ plot: a, n }, { plot: b, n }];
const PLACES = [["the keeper's own", { keeper: 6 }, 6, 7], ["another land's", { keeper: 6 }, 7, 1], ["nobody's", { keeper: 3, wild: true }, 7, 1]];
/** [settlers of each land, items of the tree] */
const CASES = [[2, 2], [2, 3], [3, 3], [3, 4], [6, 8], [12, 4], [12, 8]];
/** Blocks each case begins at, not the same for two cases: the draw goes by the block. */
const startsOf = (i) => [1, 2, 3, 4].map((k) => 4 * i + k);
const lowOf = (a, b, flip) => ((holderOf(a) < holderOf(b)) !== flip ? a : b);

for (const [where, o, a, b] of PLACES) test(`${where}: 2 to 12 settlers of each of two lands at a tree of 2 to 8 items: no item lost or made, the same shares with the names the other way round, and neither land has them all`, { timeout: 60000 }, (t) => {
  const all = { [a]: 0, [b]: 0 }, names = { lower: 0, higher: 0 }, said = [];
  for (const [i, [n, amount]] of CASES.entries()) {
    const won = { [a]: 0, [b]: 0 };
    for (const start of startsOf(i)) {
      const run = (flip) => match({ ...o, kind: 'tree', amount, sides: sides(a, b, n), start, flip, blocks: 8, game: false });
      for (const flip of start % 4 === 1 ? [false, true] : [false]) {
        const r = run(flip), say = `${n} a side at ${amount}, from block ${start}${flip ? ', names turned' : ''}`;
        assert.deepEqual([r.bad, r.left, r.land[a] + r.land[b]], [[], 0, amount], say);
        if (flip) { assert.deepEqual(r.land, won.last, say); } else { won.last = r.land; for (const p of [a, b]) { won[p] += r.land[p]; all[p] += r.land[p]; } }
        if (start % 4 === 1) { const low = lowOf(a, b, flip); names.lower += r.land[low]; names.higher += r.land[low === a ? b : a]; }
      }
    }
    const part = won[a] / (won[a] + won[b]);
    said.push(`${n} at ${amount}: ${won[a]}/${won[b]}`);
    assert.ok(part >= 0.25 && part <= 0.75, `${n} a side at ${amount}: ${won[a]} and ${won[b]}`);
  }
  t.diagnostic(J({ all, names, said }));
  assert.equal(names.lower, names.higher);
  assert.ok(Math.abs(all[a] / (all[a] + all[b]) - 0.5) <= 0.1, J(all));
});

test('a grove, every tree of a ground with four items, 3 to 12 settlers of each land: nothing lost or made, the same with either name, and a visitor beside the keeper has four tenths at least', { timeout: 60000 }, (t) => {
  const said = [];
  for (const [where, o, a, b] of PLACES) {
    const sum = { [a]: 0, [b]: 0 };
    for (const [start, n] of [[1, 3], [2, 6], [3, 12]]) {
      const [r, f] = [false, true].map((flip) => match({ ...o, kind: 'tree', amount: 4, more: true, sides: sides(a, b, n), start, flip, blocks: 12, game: false }));
      assert.deepEqual([r.bad, f.bad], [[], []], `${where}, ${n} a side`);
      assert.deepEqual(f.land, r.land, `${where}, ${n} a side: the names`);
      for (const p of [a, b]) sum[p] += r.land[p];
    }
    said.push(`${where}: ${sum[a]}/${sum[b]}`);
    // units of both go on to the next tree when the draw is known, a visitor's with its ask out (README.md, "Rivals at one node")
    assert.ok(Math.min(sum[a], sum[b]) >= 0.42 * (sum[a] + sum[b]), said.at(-1));
  }
  t.diagnostic(said.join('; '));
});

// The game gives a visitor 47 to 48 % here with three a side and more, and 32 % with one. Before row 11c: 36, 37 and 26 %, and 29 with one.
test('a grove of full trees, the keeper\'s own units there too: of 3, 6 and 12 a side a visitor has more than four tenths, as in the game; of one, 29 %', { timeout: 60000 }, (t) => {
  const said = [];
  let late = 0;
  for (const [n, least] of [[1, 0.29], [3, 0.45], [6, 0.43], [12, 0.45]]) {
    const sum = [0, 0];
    for (const [a, b] of [[6, 7], [8, 7], [3, 1]]) for (const [start, seed] of [[1, 0], [2, 2], [3, 4]]) {
      const r = match({ keeper: a, kind: 'tree', amount: 8, seed, more: true, sides: sides(a, b, n), start, blocks: 30, game: false });
      assert.deepEqual(r.bad, [], `${n} a side, land ${b} on land ${a}'s ground`);
      sum[0] += r.land[a]; sum[1] += r.land[b]; late += r.late;
    }
    said.push(`${n} a side: ${sum[0]}/${sum[1]}`);
    assert.ok(sum[1] >= least * (sum[0] + sum[1]), said.at(-1));
  }
  t.diagnostic(said.join('; ') + '; turns cut short: ' + late);
  // (46 of 2,520 before)
  assert.ok(late <= 12, 'turns cut short: ' + late);
});

test('a node of the wild that a land keeps, off its ground: its own settlers see who digs there too, and three a side share four items', { timeout: 60000 }, (t) => {
  const won = { 6: 0, 7: 0 };
  for (const start of [1, 2, 3, 4, 5, 6]) {
    const r = match({ keeper: 6, strip: true, kind: 'tree', amount: 4, sides: sides(6, 7, 3), start, blocks: 8, game: false });
    assert.deepEqual([r.bad, r.left, r.land[6] + r.land[7]], [[], 0, 4]);
    for (const p of [6, 7]) won[p] += r.land[p];
  }
  t.diagnostic(J(won));
  assert.ok(Math.min(won[6], won[7]) >= 6, J(won));
});

test('a match that wants more settlers than a land has does not run', () => {
  assert.throws(() => match({ keeper: 6, kind: 'tree', amount: 8, sides: sides(6, 7, 13), blocks: 1, game: false }), /land 6 has 12 settlers, not 13/);
});
