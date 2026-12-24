// The quiet turn (blockchain/CONTRACT.md row 10; game/README.md, "A quiet turn"): a land in which nobody does anything, for thousands of ticks, beside the same land that
// is ticked: the same keys after every block, woken by each cause there is at the same tick. The comparison sees a fault put in the quiet turn on purpose.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toD } from '../game/numbers.mjs';
import { settled } from './lands-programs.js';
import { TEXTS, besieged, dice, place, sent, withFault } from './lands-war.js';

const J = JSON.stringify, V = 6, A = 7, FULL = [toD(100), toD(100), toD(100)];
/** The text whose lands are never quiet: every turn ticks. */
const ticked = (texts = TEXTS) => withFaultOf(texts, 'len(get(last, "rest", [])) > 0', 'len(get(last, "rest", [])) > 99');
/** The text that besides passes no unit over that rests: each acts at every tick. */
const stepped = (texts = TEXTS) => withFaultOf(ticked(texts), 'if u.rest and u.due > w.t and ', 'if false and ');
const withFaultOf = (texts, a, b) => { assert.equal(texts.land.split(a).length, 2, a); return { ...texts, land: texts.land.replace(a, () => b) }; };
/** Was the land's last turn a quiet one? It says no pieces and writes two keys. */
const quietly = (r) => r.writes.length === 2;

/**
 * Lands of n settlers in twins, one with `texts` and one whose units all act at every tick (`other`: stepped, or ticked), for `blocks` blocks; act(g, b) does the same to both before the turns of block b, silent(b, p): plot p takes no turn then.
 * -> {parted: the first block after which a land's keys differ, null none; asked: how many turns of V another asked for; quiet: how many turns of V were, by block; fuel: a turn's of V, median: quiet and ticked}
 */
function twins({ texts = TEXTS, other = stepped, n = 3, blocks, act = () => {}, silent = () => false, needs = null, weapon = 2 }) {
  const both = [texts, other(texts)].map((x) => besieged({ n, V, some: [V, A], texts: x, at: () => null, weapon }).g), quiet = [], fuel = [[], []]; let asked = 0;
  if (needs) for (const g of both) place(g, V, g.own(V, 'units').map((u, i) => ({ ...u, needs: needs(i).map(toD) })));
  for (let b = 1; b <= blocks; b++) {
    const [one, two] = both.map((g) => { g.block(); return act(g, b); });
    assert.equal(one, two); if (one === 0) asked++;
    for (const p of [V, A]) {
      if (silent(b, p)) continue;
      const r = both.map((g) => g.turn(p));
      for (const x of r) assert.equal(x.ending, 0, x.text);
      if (r[0].result.t !== r[1].result.t || r[0].result.ticks !== r[1].result.ticks) return { parted: b, quiet, asked };
      if (p === V) { if (quietly(r[0])) quiet.push(b); assert.ok(!quietly(r[1])); r.forEach((x, i) => fuel[i].push(x.fuel)); }
    }
    for (const p of [V, A]) { const [x, y] = both.map((g) => settled(g.pairs(p))); if (x !== y) return { parted: b, quiet, asked }; }
  }
  const mid = (l) => l.sort((a, b) => a - b)[l.length >> 1];
  return { parted: null, quiet, fuel: fuel.map(mid), asked };
}
const ids = (g, p) => g.own(p, 'units').map((u) => u.id);
/** A place on V's ground in A's frame: A is a step to the right of V. */
const onV = (g, x, z) => ({ x: x - g.num.world.step, z });

const CAUSES = {
  'an order': { act: (g, b) => { if (b === 20) sent(g, V, ids(g, V).slice(0, 1), { type: 'move', x: 250000, z: 200000 }); if (b === 40) sent(g, V, ids(g, V), { type: 'guard', x: 200000, z: 260000 }); if (b === 60) sent(g, V, ids(g, V), { type: 'gather', nodeId: Object.keys(g.own(V, 'nodes'))[2] }); if (b === 75) sent(g, V, ids(g, V), { type: 'home' }); }, blocks: 100, wakes: [20, 40, 60] },
  'an enemy at the edge, who comes to one that guards there and goes': { act: (g, b) => { if (b === 2) sent(g, V, ids(g, V), { type: 'guard', x: 350000, z: 200000 }); if (b === 30) sent(g, A, ids(g, A), { type: 'move', ...onV(g, 385000, 200000) }); if (b === 60 && ids(g, A).length) sent(g, A, ids(g, A), { type: 'home' }); }, blocks: 90, wakes: [2] },
  'a blow': { act: (g, b) => { if (b === 20) sent(g, A, ids(g, A), { type: 'raid', plotId: V }); }, blocks: 70, wakes: [] },
  'a grant, of what it gathered on another\'s ground': { act: (g, b) => { if (b === 20) { const node = Object.entries(g.own(A, 'nodes')).find(([, x]) => x.kind === 'tree' && x.amount > 0)[0]; sent(g, V, ids(g, V).slice(0, 2), { type: 'gather', nodeId: node, plotId: A }); } if (b === 60) sent(g, V, ids(g, V), { type: 'home' }); }, blocks: 110, wakes: [20], weapon: 0 },
  'the truce of one that stayed away': { act: (g, b) => { if (b === 5) sent(g, V, ids(g, V), { type: 'guard', x: 200000, z: 260000 }); if (b === 180) sent(g, A, ids(g, A), { type: 'raid', plotId: V }); }, silent: (b, p) => p === V && b > 30 && b <= 165, blocks: 215, wakes: [166] },
};

test('a land where nobody does anything, 4,000 ticks of it, beside one that is ticked: the same keys after every block, its needs seen to at the same tick', { timeout: 60000 }, (t) => {
  const r = twins({ blocks: 400, needs: (i) => [70 + 9 * i, 80 + 5 * i, 60 + 13 * i] });
  t.diagnostic(J({ quiet: r.quiet.length, fuel: r.fuel }));
  assert.equal(r.parted, null);
  assert.ok(r.quiet.length > 250 && r.quiet.length < 400, 'some turns saw to a need: ' + r.quiet.length);
  assert.ok(r.fuel[0] < 5000 && r.fuel[1] > 5 * r.fuel[0], J(r.fuel));
});

test('woken by each cause in turn, at the same tick: an order, an enemy at the edge, a blow, a grant, the truce of one that stayed away', { timeout: 60000 }, (t) => {
  for (const [what, x] of Object.entries(CAUSES)) {
    const r = twins(x), first = [...Array(x.blocks).keys()].map((b) => b + 1).filter((b) => !r.quiet.includes(b));
    t.diagnostic(`${what}: quiet ${r.quiet.length} of ${x.blocks}, not at ${first.slice(0, 40).join(' ')}`);
    assert.equal(r.parted, null, what);
    assert.ok(r.quiet.length > 10 && r.quiet.some((b) => b < 20 || what.startsWith('the truce')), what + ' ' + r.quiet.length);
    for (const b of x.wakes) assert.ok(!r.quiet.includes(b), `${what}: block ${b} is no quiet one`);
  }
});

test('at random: orders, raids, silences and turns that others ask for, twelve a land', { timeout: 60000 }, (t) => {
  const said = [];
  for (const seed of [1, 2]) {
    const roll = dice(seed), plan = Array.from({ length: 200 }, () => [roll(24), roll(5), roll(12), roll(6)]);
    const act = (g, b) => {
      const [what, k, i, far] = plan[b - 1], some = (p) => ids(g, p).slice(i, i + 1 + k);
      if (what === 0 && some(V).length) sent(g, V, some(V), k % 2 ? { type: 'move', x: 130000 + i * 15000, z: 200000 } : { type: 'home' });
      if (what === 1 && some(A).length) sent(g, A, some(A), far ? { type: 'move', ...onV(g, 340000 + far * 15000, 220000) } : { type: 'raid', plotId: V });
      if (what === 2 && ids(g, A).length) sent(g, A, ids(g, A), { type: 'home' });
      // only one whose units stand near may ask for another's turn: the same answer to both
      return [3, 4].includes(what) || b > 100 && b % 9 === 0 ? g.call(g.name(V), 'turn', {}, g.owners.get(A), 125000).ending : null;
    };
    // beside `ticked`: some turns stop for want of fuel, and one that passes nobody over stops at another unit
    const r = twins({ other: ticked, n: 12, blocks: 200, act, silent: (b, p) => p === V && plan[b - 1][0] === 4, needs: (i) => [40 + 5 * i, 45 + 4 * i, 30 + 5 * i] });
    said.push([r.asked, r.quiet.length]);
    assert.equal(r.parted, null, 'seed ' + seed);
  }
  t.diagnostic(J(said));
  assert.ok(said.some(([, q]) => q > 20) && said.some(([a]) => a > 3), J(said));
});

test('a heap of another land where a full settler delivers and comes to rest within the same turn: it asks for it in that block, as when every unit acts at every tick', { timeout: 60000 }, () => {
  const run = (texts) => {
    const asked = [];
    const act = (g, b) => {
      const { stockpile: [x, z] } = g.own(V, 'land');
      if (b === 1) {
        // the full one at the stockpile, the others out of the heap's reach
        place(g, V, g.own(V, 'units').map((u, i) => (i ? { ...u, x: x + 60000, z: z + i * 10000 } : { ...u, x, z, carry: { wood: u.kind === 'settler' ? g.num.units.settler.carry : 0 } })));
        g.put(V, 'turn', { ...g.own(V, 'turn'), rest: [] });
        g.put(A, 'loot', [{ goods: { stone: 4 }, id: 'u900000', until: g.own(A, 'turn').t + 1000, ...onV(g, x, z) }]);
        place(g, A, g.own(A, 'units'));
        g.put(A, 'turn', { ...g.own(A, 'turn'), rest: [] });
      }
      if (b === 5) sent(g, V, ids(g, V).slice(0, 1), { type: 'home' });
      // block 7: after the turn that took the order
      if (b === 7) asked.push(g.own(V, 'units')[0].ask);
      if (b === 20) asked.push(g.own(V, 'units')[0].carry.stone);
    };
    return { parted: twins({ texts, blocks: 20, act }).parted, asked };
  };
  assert.deepEqual(run(TEXTS), { parted: null, asked: [true, true, 4, 4] });
  assert.equal(run(withFault('len(w.loot) + len(w.heaps) == 0 {', 'len(w.loot) == 0 {')).parted, 6, 'the text that looked at its own heaps alone asked a block late');
});

test('the comparison sees a fault in the quiet turn: a need or an enemy it does not look for, a truce that does not come, a clock that stands', { timeout: 60000 }, () => {
  const world = (a, b) => withFault(a, b, 'world'), needy = { blocks: 400, needs: (i) => [70 + 9 * i, 80 + 5 * i, 60 + 13 * i] };
  assert.notEqual(twins({ ...needy, texts: world('if r[0] <= turn.t + r[1] or', 'if r[0] <= turn.t - 40 + r[1] or') }).parted, null, 'a need too late');
  assert.notEqual(twins({ ...needy, texts: world('turn.t = turn.t + r[1];', 'turn.t = turn.t + r[1] - 1;') }).parted, null, 'the clock');
  assert.notEqual(twins({ ...CAUSES['a blow'], texts: world('let near = len(l.foes) > 0;', 'let near = len(l.foes) > 99;') }).parted, null, 'an enemy');
  assert.notEqual(twins({ ...CAUSES['the truce of one that stayed away'], texts: world('or h - pace.awake >= r[2] {', '{') }).parted, null, 'the truce');
});

test('what a quiet turn costs, a land of 12 idle and one whose settlers all guard: with 23 lands of twelve at home, beyond its reach and at its edge', { timeout: 60000 }, (t) => {
  const used = {};
  const far = (p, i) => [450000 + i * 1000, 100000 + p * 5000];
  for (const [what, at, order, most] of [['idle, at home', () => null, { type: 'idle' }, 15000], ['idle, beyond its reach', far, { type: 'idle' }, 15000], ['guards inland', far, { type: 'guard', x: 200000, z: 260000 }, 15000],
    ['guards at the edge, the others at home', () => null, { type: 'guard', x: 345000, z: 200000 }, 25000], ['guards at the edge, the others there', (p, i) => [365000 + i * 100, 130000 + p * 5000], { type: 'guard', x: 345000, z: 200000 }, 25000]]) {
    const { g, plots } = besieged({ n: 12, V, weapon: 0, at }), quiet = [], not = [], look = [];
    assert.equal(plots.length, 23);
    g.turn(V); g.block(); sent(g, V, ids(g, V), order);
    for (let b = 0; b < 40; b++) {
      const r = g.turn(V); assert.deepEqual([r.ending, r.result.ticks], [0, 10], r.text); if (b > 9) (quietly(r) ? quiet : not).push(r.fuel);
      const { rest } = g.own(V, 'turn');
      if (rest.length) { const q = g.call(g.name(V).replace(/land\..*/, 'world'), 'quiet', { last: g.own(V, 'turn'), pace: { ...g.own(V, 'pace'), look: 0 } }, 'anyone'); assert.equal(q.ending, 0, q.text); look.push(q.fuel); }
      // the others stay awake and stand still
      for (const p of plots) { g.put(p, 'turn', { ...g.own(p, 'turn'), block: g.height }); g.put(p, 'pace', { ...g.own(p, 'pace'), awake: g.height }); }
      g.block();
    }
    used[what] = { quiet: [quiet.length, Math.max(0, ...quiet)], not: [not.length, Math.max(0, ...not)], look: Math.max(0, ...look) };
    // land.era tries a quiet turn with 60,000 left or more
    assert.ok(Math.max(0, ...quiet) < most && Math.max(0, ...look) < 50000, J(used));
  }
  t.diagnostic(J(used));
  assert.deepEqual(Object.values(used).map((x) => x.quiet[0]), [30, 30, 30, 30, 0], J(used));
});
