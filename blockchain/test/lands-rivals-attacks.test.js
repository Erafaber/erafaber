// What units of several lands at one node let nobody do (blockchain/CONTRACT.md row 9e2). A rival ordered anew in every block, or that comes and goes, has no more than one that works;
// one that stops its turns keeps from the others what it dug for twenty blocks at most, and what it never takes is the node's again; 23 lands at one vein have an item each as the draw says, for no
// more fuel than their turns have; and allies who camp at an owner's nodes make its turns dearer by what is written here, and no blow or order of it later.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TURN_FUEL, holderOf } from '../game/lands.js';
import { toD } from '../game/numbers.mjs';
import { besieged, sent } from './lands-war.js';
import { match } from './lands-rivals.js';

const J = JSON.stringify, two = (a, b) => [{ plot: a, n: 1 }, { plot: b, n: 1 }], sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
/** [keeper, kind, items, the one who works, the one who tries]: at nobody's node, another's, and a keeper's own, tried by the visitor and by the keeper. */
const PLACES = [[12, 'gold_vein', 6, 7, 13], [6, 'tree', 8, 7, 1], [6, 'tree', 8, 6, 7], [6, 'tree', 8, 7, 6]];

test('a unit ordered anew in every block, or sent off and back, has no more of a shared node than one that works', { timeout: 60000 }, (t) => {
  for (const [keeper, kind, amount, a, b] of PLACES) {
    const run = (types) => {
      const r = match({ keeper, kind, amount, sides: two(a, b), game: false, each: (g, W, n, id) => {
        if (n < 0 || !types) return;
        const type = types[n % types.length], o = g.order(b, [g.own(b, 'units')[0].id], type === 'gather' ? { type, nodeId: id, plotId: keeper } : type === 'raid' ? { type, plotId: a } : { type });
        assert.equal(o.ending, 0, o.text);
      } });
      assert.deepEqual(r.bad, []);
      assert.equal(sum(r.land) + r.left, amount);
      return r.land;
    };
    const steady = run(null), had = {};
    for (const types of [['gather'], ['gather', 'idle'], ['gather', 'gather', 'home'], ['gather', 'gather', 'gather', 'gather', 'idle'], ['gather', 'gather', 'raid']]) {
      const r = had[types.join()] = run(types);
      assert.ok(r[b] <= steady[b] && r[a] >= steady[a], `${types} at ${keeper}: ${J(r)}, steady ${J(steady)}`);
    }
    t.diagnostic(J({ keeper, steady, had }));
  }
});

test('one that stops its turns: what it asked for is its own, what it dug and did not ask for keeps the others off for twenty blocks, and then is whose digs it', { timeout: 60000 }, (t) => {
  const unit = (g, p) => g.own(p, 'units')[0], dug = (u) => u.dug.reduce((n, d) => n + (d[3] ? 0 : d[2]), 0);
  for (const [keeper, kind, amount, a, b] of PLACES) for (const [say, stops, back] of [['after it asked', (u) => u.dug.some((d) => d[3] > 0), 30], ['with two items dug', (u) => dug(u) >= 2, 30], ['the same, for ever', (u) => dug(u) >= 2, 1e9]]) {
    // at its own node a keeper asks nobody
    if (b === keeper && say === 'after it asked') continue;
    let from = null, kept = null;
    const r = match({ keeper, kind, amount, sides: two(a, b), blocks: 60, game: false, turn: (p, n, g) => {
      if (p !== b || n < 0) return true;
      if (from === null && stops(unit(g, p))) from = n;
      return from === null || n > from + back;
    }, each: (g, W, n, id) => {
      if (from === null) return;
      if (n === from + 15) kept = g.kept(keeper)[id].amount;
      // the other is sent there again when the twenty blocks are over
      if (n === from + 24) assert.equal(g.order(a, [unit(g, a).id], { type: 'gather', nodeId: id, plotId: keeper }).ending, 0);
    } });
    t.diagnostic(`${keeper}, ${b} stops ${say}: ${J(r.land)}, held ${kept}`);
    assert.deepEqual([r.bad, r.left, sum(r.land)], [[], 0, amount], 'nothing is lost');
    const half = amount / 2;
    if (say === 'after it asked') assert.deepEqual([r.land[a], r.land[b], kept], [half, half, 0]);
    else { assert.ok(kept > 0 && kept <= 3, 'held: ' + kept); assert.ok(r.land[a] >= half && r.land[b] <= half, J(r.land)); if (back > 60) assert.ok(r.land[b] <= (b === keeper ? 2 : 0), 'only what its own node gave it before'); }
  }
});

test('23 lands at one vein of six: each item goes once, to six lands that the draw says and not the names; at a vein with plenty each has its load', { timeout: 60000 }, (t) => {
  const plots = Array.from({ length: 25 }, (_, p) => p).filter((p) => p !== 12 && p !== 24), sides = plots.map((plot) => ({ plot, n: 1 })), names = [...plots].sort((a, b) => (holderOf(a) < holderOf(b) ? -1 : 1)), low = new Set(names.slice(0, 11));
  const won = {};
  let lower = 0, all = 0;
  for (let start = 1; start <= 8; start++) {
    const r = match({ keeper: 12, kind: 'gold_vein', amount: 6, sides, start, blocks: 12, game: false });
    assert.deepEqual([r.bad, r.late, r.left, sum(r.land)], [[], 0, 0, 6]);
    for (const [p, n] of Object.entries(r.land)) if (n) { assert.equal(n, 1); won[p] = (won[p] || 0) + 1; all += n; if (low.has(+p)) lower += n; }
  }
  t.diagnostic(J({ lower, all, lands: Object.keys(won).length }));
  // 48 items, 11 of 23 names: 23 of them, 3.5 either way
  assert.ok(Math.abs(lower - all * 11 / 23) <= 11 && Object.keys(won).length >= 14, J(won));
  const r = match({ keeper: 12, kind: 'gold_vein', amount: 230, max: 230, sides, blocks: 30, game: false });
  assert.deepEqual([r.bad, r.late, r.left], [[], 0, 0]);
  for (const p of plots) assert.equal(r.land[p], 10);
});

/** Land V's 12 settlers at its own nodes, which never run out, and m of each land of `allies` beside them for 30 blocks. -> {median, worst: fuel of V's turns, ticks: fewest, short: turns of fewer than ten} */
function camp(allies, m) {
  const V = 6, { g } = besieged({ n: 12, V, some: [V, ...allies], weapon: 0, at: () => null }), at = (p) => [(p % 5) * g.num.world.step, Math.floor(p / 5) * g.num.world.step], jobs = [], fuel = [], ticks = [];
  g.put(V, 'nodes', Object.fromEntries(Object.entries(g.own(V, 'nodes')).map(([id, n]) => [id, n.amount > 0 && n.kind !== 'pond' ? { ...n, amount: 1000, max: 1000 } : n])));
  const list = Object.entries(g.own(V, 'nodes')).filter(([, n]) => ['tree', 'rock', 'bush', 'reeds'].includes(n.kind) && n.amount > 0), [fx, fz] = at(V);
  for (const p of [V, ...allies]) {
    const [x, z] = at(p);
    g.put(p, 'stock', { goods: { iron_tools: 1 }, room: 900 });
    g.put(p, 'units', g.own(p, 'units').map((u, i) => { const [id, n] = list[i % list.length]; if (p === V || i < m) jobs.push([p, u.id, id]); return { ...u, needs: u.needs.map(() => toD(100)), x: n.x + 13000 + fx - x, z: n.z + fz - z }; }));
  }
  g.block();
  for (const [p, u, nodeId] of jobs) sent(g, p, [u], { type: 'gather', nodeId, plotId: V });
  for (let b = 0; b < 30; b++) {
    g.block();
    for (const e of g.applied) assert.equal(e.ending, 0, e.text);
    for (const p of [V, ...allies]) { const r = g.turn(p); assert.equal(r.ending, 0, r.text); assert.ok(r.fuel <= TURN_FUEL); if (p === V && b > 2) { fuel.push(r.fuel); ticks.push(r.result.ticks); } }
  }
  fuel.sort((a, b) => a - b);
  return { median: fuel[fuel.length >> 1], worst: fuel.at(-1), ticks: Math.min(...ticks), short: ticks.filter((n) => n < 10).length };
}
test('allies that camp at an owner\'s nodes beside its twelve settlers make its turns dearer by a tenth, or by less than half when all 22 lands bring twelve each, and it goes on', { timeout: 100000 }, (t) => {
  const others = Array.from({ length: 25 }, (_, p) => p).filter((p) => p !== 6 && p !== 12).slice(0, 22), alone = camp([], 0), one = camp([7], 12), all = camp(others, 12);
  t.diagnostic(J({ alone, one, all }));
  assert.deepEqual([alone.ticks, one.ticks], [10, 10]);
  assert.ok(one.median < 1.1 * alone.median && all.median < 1.5 * alone.median, J([alone, one, all]));
  // its longest searches wait while 264 units stand there: nine turns of 27 stop short (before row 9e2, five)
  assert.ok(all.ticks >= 1 && all.short <= 10, J(all));
});
