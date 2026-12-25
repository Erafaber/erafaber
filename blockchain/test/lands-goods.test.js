// The goods of lands that raid each other (blockchain/CONTRACT.md row 9d): neither made nor lost, whatever becomes of the messages. 24 lands, stocks of every
// material, orders drawn by a seeded generator; messages are refused, lost or late, lands stand still for a while, raiders die on their way. After every block's
// messages and again after its turns all goods are counted (stocks, loads, weapons, heaps, what is granted and not taken): as many as at the beginning,
// less what the game's death drop destroys of what the dead had on them. Then the fights of the recorded situations at ten ticks a block.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { situation, setupOf } from '../game/situations.mjs';
import { toD } from '../game/numbers.mjs';
import { Lands } from '../game/lands.js';
import { TEXTS, Ledger, against, bagOf, beside, besieged, destroyed, dice, goodsOf, less, sent, withFault } from './lands-war.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Blocks of raids: {bad: the first block whose goods are not what they were, seen: what happened, g}. fate: [refused, lost, late] of ten messages. */
function raids(seed, { texts = TEXTS, fate = [0, 0, 0], blocks = 90 } = {}) {
  const roll = dice(seed), s = situation('busy'), g = new Lands(texts), input = setupOf(s.world, s.owners, 1, undefined, { work: true });
  assert.equal(g.setup(input, { ticks: 10 }).ending, 0);
  const plots = [...g.owners.keys()], kinds = Object.keys(g.num.mat), asleep = new Map(), seen = { refused: 0, lost: 0, late: 0, applied: 0, taken: 0, dead: 0, slept: 0, granted: 0 };
  for (const p of plots) {
    g.put(p, 'stock', { goods: Object.fromEntries(kinds.map((k) => [k, 1 + roll(40)])), room: 900 });
    g.put(p, 'units', g.own(p, 'units').map((u) => ({ ...u, needs: u.needs.map(() => toD(100)), weapon: roll(3), carry: roll(2) ? { wood: 1 + roll(9) } : {} })));
  }
  if (fate.some((n) => n > 0)) g.fate = () => { const n = roll(10), [a, b, c] = fate, what = n < a ? 'refused' : n < a + b ? 'lost' : n < a + b + c ? 'late' : 'applied'; seen[what]++; return what; };
  let want = goodsOf(g);
  const ledger = new Ledger(g), units = () => new Map(plots.flatMap((p) => g.own(p, 'units').map((u) => [u.id, bagOf(g, u)])));
  /** The goods after a step, against those before less what the death drop took. */
  const step = (f) => {
    const was = units();
    f();
    const now = units(), dead = [...was.keys()].filter((id) => !now.has(id));
    seen.dead += dead.length;
    want = less(want, destroyed(g, dead.map((id) => was.get(id))));
    const have = goodsOf(g);
    return same(have, want) ? null : JSON.stringify({ block: g.height, more: less(have, want) });
  };
  const near = (p) => { const x = p % 5, z = Math.floor(p / 5), l = plots.filter((q) => q !== p && Math.abs((q % 5) - x) <= 1 && Math.abs(Math.floor(q / 5) - z) <= 1); return l[roll(l.length)]; };
  for (let b = 0; b < blocks; b++) {
    for (const p of plots) {
      if (roll(40) === 0) asleep.set(p, b + 3 + roll(20));
      for (const u of g.own(p, 'units')) if ((u.order.type === 'idle' || roll(12) === 0) && roll(3)) {
        const q = near(p), theirs = g.own(q, 'units'), heap = (g.own(q, 'loot') || [])[0], f = (a) => (a % 5) * g.num.world.step, h = (a) => Math.floor(a / 5) * g.num.world.step, n = roll(8);
        const order = n < 5 || !theirs.length ? { type: 'raid', plotId: q } : n === 5 && heap ? { type: 'move', x: heap.x + f(q) - f(p), z: heap.z + h(q) - h(p) } : n < 7 ? { type: 'attack', target: { kind: 'unit', id: theirs[roll(theirs.length)].id, plotId: q } } : { type: 'home' };
        g.call(g.name(p), 'order', { units: [u.id], order }, g.owners.get(p)); // one refused (a truce) is as good as none
      }
    }
    let bad = step(() => ledger.heard(() => g.block()));
    if (bad) return { bad, seen, g };
    bad = step(() => {
      const runs = [];
      for (const p of plots) {
        if ((asleep.get(p) || 0) > b) { seen.slept++; continue; }
        const had = canonGot(g, p), r = g.turn(p);
        assert.equal(r.ending, 0, r.text + ' ' + r.line);
        if (canonGot(g, p) !== had) seen.taken++;
        runs.push({ result: r.result });
      }
      ledger.said({ runs });
    });
    if (bad) return { bad, seen, g };
  }
  seen.granted = plots.reduce((n, p) => n + Object.values(g.own(p, 'got') || {}).length, 0);
  return { bad: null, seen, g, wrong: ledger.wrong };
}
const canonGot = (g, p) => JSON.stringify(g.own(p, 'got'));

test('90 blocks of raids between 24 lands: all goods are there at every block, when every message arrives and when many are refused, lost or late', { timeout: 100000 }, () => {
  for (const [seed, fate] of [[1, [0, 0, 0]], [2, [2, 2, 3]], [3, [0, 0, 7]], [4, [4, 3, 0]]]) {
    const { bad, seen, wrong } = raids(seed, { fate });
    assert.equal(bad, null, 'seed ' + seed);
    assert.deepEqual(wrong, [], 'and every blow once, seed ' + seed);
    assert.ok(seen.taken > 20 && seen.dead > 10 && seen.slept > 50, JSON.stringify(seen));
    for (const [i, k] of ['refused', 'lost', 'late'].entries()) assert.equal(seen[k] > 20, fate[i] > 0, k + ' ' + JSON.stringify(seen));
  }
});
test('the count sees a fault: a grant taken twice, one that is dropped, one that is not taken out of the stock', { timeout: 60000 }, () => {
  for (const [what, a, b, sign, of] of [
    ['taken twice', 'if r[0] > had {', 'if r[0] >= had {', 1, 'world'], ['dropped', '  put(w, k, r.owed);\n', '  if height() % 3 != 0 { put(w, k, r.owed); }\n', -1], ['not taken out', '  if has(x, "goods") { setStock(w, r.goods); hurt(w); }\n', '  if has(x, "goods") { hurt(w); }\n', 1],
  ]) {
    const { bad } = raids(1, { texts: withFault(a, b, of), blocks: 60 });
    assert.ok(bad && Object.values(JSON.parse(bad).more).every((n) => Math.sign(n) === sign), what + ': ' + bad);
  }
});

/** A raider killed by a blow that waits at its land, in the very turn that brings what it took: {want, have: all goods, but what its death destroys; heaps: of its land; at: where it stood}. */
function killedAsItsLoadComes(texts = TEXTS) {
  const V = 6, R = 7, { g } = besieged({ n: 1, V, some: [V, R], texts, at: () => [240000, 215000] }), [u] = g.own(R, 'units'), turns = (l) => { g.block(); for (const p of l) { const r = g.turn(p); assert.equal(r.ending, 0, r.text); } };
  sent(g, R, [u.id], { type: 'raid', plotId: V });
  for (let b = 0; b < 40 && !(g.own(V, 'owed/' + R) || []).length; b++) turns([R]);
  assert.equal(g.own(V, 'owed/' + R).length, 1, 'the goods are granted, and not taken yet'); g.block();
  const all = goodsOf(g), one = g.own(R, 'units')[0], by = g.own(V, 'units')[0].id; assert.deepEqual([one.carry, one.ask], [{}, true]);
  g.put(R, 'due', [[V, [0, one.id, by, 2, 1000, g.height, 0]]]);
  const r = g.turn(R); assert.equal(r.ending, 0, r.text); assert.ok(!(g.own(R, 'units') || []).some((x) => x.id === one.id), 'the blow kills it');
  for (let b = 0; b < 3; b++) turns([R, V]);
  return { want: less(all, destroyed(g, [bagOf(g, one)])), have: less(goodsOf(g), {}), heaps: [R, V].flatMap((p) => g.own(p, 'loot') || []), at: [one.x, one.z] };
}
test('what a raider took lies where it fell when a blow that waited kills it in the very turn that brings its load; and the count sees goods given to the dead', () => {
  const r = killedAsItsLoadComes(); assert.deepEqual(r.have, r.want); assert.ok(r.heaps.some((h) => Object.values(h.goods).reduce((a, n) => a + n, 0) >= 10 && Math.abs(h.x - r.at[0]) <= 50 && Math.abs(h.z - r.at[1]) <= 50), JSON.stringify([r.heaps, r.at]));
  const old = killedAsItsLoadComes(withFault('let n = 0; if u.hp[0] > 0 { n = max(0, space(w, u)); }', 'let n = max(0, space(w, u));'));
  assert.equal(Object.values(less(old.want, old.have)).reduce((a, n) => a + n, 0), 10, 'ten goods are gone: ' + JSON.stringify(old));
});

test('ten ticks a block, as on the chain: the same fights end alike, what differs is said, no blow is lost or doubled', { timeout: 60000 }, () => {
  // what is seen is up to ten ticks old, and what is done is heard in the next block: up to twenty ticks between a blow and what it does
  const T = 10, want = {
    'guard-raid': { off: 52 }, dying: { off: 20 }, ballista: { off: 87 }, ruin: { off: 16 }, gate: { off: 0 }, 'raid-work': { off: 17 },
  };
  for (const [name, w] of Object.entries(want)) { const r = beside(name, { T, moreFor: 2 }); assert.deepEqual([name, r.late, r.refused, against(r, w)], [name, 0, [], []]); }
  const r = beside('busy', { T, moreFor: 2 });
  assert.equal(r.late, 0, 'every turn of 24 lands at war did its ten ticks');
  assert.deepEqual([r.ledger.wrong, r.ledger.open()], [[], []]);
  // of the game's 24 deaths 17 are the same, of the same land
  const game = new Map(r.kills[0].map((k) => [k[0], k[1]])), same = r.kills[1].filter((k) => game.get(k[0]) === k[1]);
  assert.ok(same.length >= 15, same.length + ' deaths as in the game');
});
