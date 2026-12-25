// Building as programs beside the game (blockchain/CONTRACT.md row 11a): chain.build decides, chain.land writes, sim/world.js is asked the same. What stands, its health, what it cost
// and gave back, what fell, the walk grid and every unit are the game's; what differs is a tie of rounding, told apart by how near it was to the edge (lands-build.js `tieOf`, `orderTie`, `restTie`: TIE is its width).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from './job-pool.mjs';
import { BUILD_TEXTS, Pair, blows, combs, crowds, dice, drawnPart, gameWorld, shot, toppled, village } from './lands-build.js';
import { partCost, partMaxHp } from '../../sim/rules.js';
import { CONFIG } from '../../sim/config.js';

const J = JSON.stringify, JOBS = new URL('./lands-build-jobs.mjs', import.meta.url);
const runs = (run, list) => runJobs(JOBS, list.map((args) => ({ run, args })));
const sum = (l, k) => l.reduce((n, r) => n + r[k], 0), none = (l) => assert.deepEqual(l.flatMap((r) => r.bad), []);

test('24 lands build houses, towers, walls and stairs, beds, wells, crates, traps, plant, fell, recruit and dismiss while their settlers gather, eat, drink and sleep: every tick is the game\'s', { timeout: 120000 }, async (t) => {
  const l = await runs('working', Array.from({ length: 8 }, (_, i) => [2, { ticks: 600, only: [0, 1, 2].map((k) => k * 8 + i) }])), count = {};
  for (const r of l) for (const [k, [a, b]] of Object.entries(r.count)) { const c = (count[k] ??= [0, 0]); c[0] += a; c[1] += b; }
  t.diagnostic(J({ compared: sum(l, 'compared'), fell: sum(l, 'fell'), ties: sum(l, 'ties'), count, parted: l.flatMap((r) => r.parted), tied: l.flatMap((r) => r.ordersTied), most: Math.max(...l.map((r) => r.most)) }));
  none(l); assert.ok(sum(l, 'left') >= 20 && sum(l, 'compared') > 12000 && sum(l, 'fell') > 50, J(l).slice(0, 2000));
  for (const k of ['place', 'remove', 'station', 'unstation', 'plant', 'unplant', 'recruit', 'dismiss']) assert.ok(count[k][0] > 10, k + ' ' + J(count));
  const states = new Set(l.flatMap((r) => r.states)); for (const s of ['harvesting', 'hauling', 'eating', 'drinking', 'sleeping']) assert.ok(states.has(s), s);
});

test('lands that build while settlers of others raid them, a block a tick: what stands on the ground is the game\'s at every tick, and at the end as much was seized', { timeout: 120000 }, async (t) => {
  const l = await runs('raided', [1, 2, 3, 4, 5, 6].map((seed) => [seed, { lands: 8, ticks: 1000 }]));
  const goods = l.flatMap((r) => r.goods), taken = goods.reduce((n, [, [, b]]) => n + b, 0), apart = goods.reduce((n, [[a, b], [c, d]]) => n + Math.abs(a - b) + Math.abs(c - d), 0);
  t.diagnostic(J({ trips: l.map((r) => r.trips), crossed: l.flatMap((r) => r.crossed), seized: taken, apart, count: l[0].count }));
  none(l); assert.ok(taken > 1500, 'seized ' + taken); assert.ok(sum(l, 'blocked') > 0); assert.ok(l.flatMap((r) => r.crossed).length <= 4);
  // a trip here may end a few blocks later: at most the last load of some raiders is on its way
  assert.ok(apart <= taken / 10, `${apart} of ${taken}`);
});

test('20,000 random orders on crowded lands: taken or refused as the game does, at the same cost and refund, the same parts fallen, and as the plan asked before said', { timeout: 120000 }, async (t) => {
  const l = await runs('crowds', Array.from({ length: 40 }, (_, i) => [100 + i, { n: 500, parts: [300, 200, 450, 100][i % 4], kinds: i % 2 ? 'all' : 'parts' }])), others = {};
  for (const r of l) for (const [k, n] of Object.entries(r.others)) others[k] = (others[k] || 0) + n;
  const all = { orders: sum(l, 'orders'), taken: sum(l, 'taken'), reasons: sum(l, 'reasons'), fell: sum(l, 'fell'), later: sum(l, 'later'), tied: sum(l, 'tied'), dear: sum(l, 'dear'), dearer: sum(l, 'dearer'), ties: sum(l, 'ties'), most: Math.max(...l.map((r) => r.most)) };
  t.diagnostic(J({ ...all, others })); none(l);
  assert.ok(all.orders > 17000 && all.taken > 6000 && all.fell > 500 && all.reasons > 6000, J(all));
  // an order that ends the comparison of its land: a tie (narrower than TIE), or too much there to look through
  // sizes are in thousandths, and to overlap is to lie more than a thousandth deep: some lie just that deep
  assert.ok(all.tied + all.dear + all.dearer <= 12, J(all)); assert.ok(Object.entries(others).reduce((n, [k, v]) => n + (k.startsWith('most') ? 0 : v), 0) < all.reasons / 8, J(others));
});

test('cost and health are exact: where the game\'s doubles give another number, it is one more, for a volume that is a whole number of units', () => {
  const w = gameWorld(3, 1, { stock: Object.fromEntries(['wood', 'plank', 'stone', 'brick', 'glass', 'fiber', 'clay', 'iron', 'gold', 'crystal'].map((k) => [k, 1e9])) }), p = w.plots[0], P = new Pair(w), at = dice(9); let more = 0, n = 0;
  for (let i = 0; i < 1500; i++) {
    const q = { ...drawnPart(at), y: 0, rot: 0 }; if (at(2)) for (const k of ['sx', 'sy', 'sz']) q[k] = (1 + at(30)) / 10;
    const r = P.g.plan(p, { type: 'place', parts: [q] }); if (r.ending !== 0) continue;
    n++; const mine = r.result.cost[q.material], theirs = partCost(q); if (mine === theirs) continue;
    more++; assert.equal(theirs, mine + (q.gate ? partCost({ ...q, gate: true }) / partCost({ ...q, gate: false }) : 1), J(q));
  }
  assert.ok(n > 300 && more < n / 100, `${more} of ${n}`); assert.ok(partMaxHp({ shape: 'box', material: 'wood', sx: 1, sy: 1, sz: 1 }) > 0);
});

test('parts shot down one after the other: what rested on them falls with no refund, by turns within a few blocks, and by messages alone when the owner is gone', { timeout: 120000 }, async (t) => {
  const l = await runs('blows', [...Array.from({ length: 10 }, (_, i) => [50 + i, { n: 100 }]), ...Array.from({ length: 10 }, (_, i) => [30 + i, { n: 60, alone: true }])]);
  t.diagnostic(J({ blows: sum(l, 'blows'), fell: sum(l, 'fell'), turns: Math.max(...l.slice(0, 10).map((r) => r.blocks)), messages: Math.max(...l.slice(10).map((r) => r.blocks)), most: Math.max(...l.map((r) => r.most)), ties: sum(l, 'ties') }));
  none(l); assert.ok(sum(l, 'blows') === 1600 && sum(l, 'fell') > 400); assert.ok(l.every((r, i) => r.blocks <= (i < 10 ? 14 : 120) && r.most < 24000), J(l));
});

test('towers, houses, walls and pillars shot at by the ballistas and crossbows of the next land: the same parts are left as in the game, with the owner at play, with only the enemy asking for its turns, and with nobody', () => {
  for (const kind of ['ballista', 'crossbow']) for (const how of ['turns', 'foe', 'gone']) { const r = shot(3, kind, how); assert.deepEqual(r.bad, [], `${kind}, ${how}`); assert.equal(r.fell, 12, `${kind}, ${how}: ${J(r)}`); }
});

// the blocks the README states: how long 441 slabs on one pillar and a tower of 159 take to fall
for (const [name, blocks] of [['floor', { order: 8, turns: 10, alone: 91, asked: 11 }], ['tower', { order: 4, turns: 6, alone: 56, asked: 7 }]]) test(`a ${name} that one part holds comes down whole: by an order, by a blow and turns, by a blow and messages alone, by a blow and whoever asks for it 150 blocks later`, (t) => {
  for (const how of ['order', 'turns', 'alone', 'asked']) { const r = toppled(name, how); t.diagnostic(`${how}: ${J(r)}`); assert.deepEqual(r.bad, []); assert.ok(r.blocks <= blocks[how], `${how}: ${r.blocks} blocks`); assert.ok(r.most <= (how === 'order' ? 255000 : how === 'turns' ? 240000 : how === 'asked' ? 100000 : 24000)); }
});

test('a line over a village meets the wall it meets in the game: in 1,080 of a crossbow\'s, over 60 to 560 parts, from nothing known, hardly one passes a wall, and none ends where there is none', { timeout: 60000 }, (t) => {
  // land.era `inLine`: the same points, and the same fuel for the looks at walls
  const add = '\nview fn lines(x) { let w = open(); let out = []; for q in x { w.left = fuel() - 20000; let n = q[4]; let r = 0; for i in range(1, n) { if solidAt(w, q[0] + rdiv((q[2] - q[0]) * i, n), q[1] + rdiv((q[3] - q[1]) * i, n), [-1, -1]) { r = i; break; } } push(out, r); } return out; }\n';
  const texts = { ...BUILD_TEXTS, land: BUILD_TEXTS.land + add }, seen = { lines: 0, met: 0, passed: 0 }, bad = [];
  for (const [seed, n] of [[1, 60], [1, 120], [2, 120], [1, 250], [2, 250], [3, 560]]) {
    const { w, P: p } = village(seed, n), g = new Pair({ ...w, texts }).g, W = w.world, o = W.origins[p], at = dice(9), side = CONFIG.PLOT_SIZE * 10000, e = g.own(p, 'land').edge; g.block();
    for (let k = 0; k < 30; k++) {
      const asked = [], want = [];
      while (asked.length < 6) {
        const x1 = 5000 + at(side - 10000), z1 = 5000 + at(side - 10000), x2 = x1 - 80000 + at(160001), z2 = z1 - 80000 + at(160001), d = Math.sqrt((x2 - x1) ** 2 + (z2 - z1) ** 2) / 10000, m = Math.ceil(d / 0.25);
        if (d < 3 || d > 11 || Math.min(x2, z2) < 0 || Math.max(x2, z2) > side) continue;
        let hit = 0; for (let i = 1; i < m && !hit; i++) if (W._solidPartAt(o.x + (x1 + ((x2 - x1) * i) / m) / 10000, o.z + (z1 + ((z2 - z1) * i) / m) / 10000)) hit = i;
        want.push(hit); asked.push([x1 + e, z1 + e, x2 + e, z2 + e, m]);
      }
      const r = g.call(g.name(p), 'lines', asked, g.owners.get(p)); assert.equal(r.ending, 0, r.text);
      r.result.forEach((v, j) => { seen.lines++; if (want[j]) seen.met++; if (v !== want[j]) { if (v === 0 || (want[j] && v > want[j])) seen.passed++; else bad.push([seed, n, v, want[j]]); } });
    }
  }
  assert.deepEqual([bad, seen.lines], [[], 1080]); assert.ok(seen.met > 300 && seen.passed <= 11, J(seen));
  t.diagnostic(J(seen));
});

test('the slowest fall found, 285 poles beside 285 others whose bounds they all overlap: it ends within the blocks stated, the land does a tick in every turn, and more may fall than in the game, never less', { timeout: 60000 }, (t) => {
  for (const [how, two, blocks] of [['turns', false, 24], ['alone', false, 300], ['turns', true, 24]]) {
    const r = combs(how, two); t.diagnostic(J({ how, two, ...r })); assert.deepEqual(r.bad, []);
    assert.ok(r.blocks <= blocks && r.few >= 1, J(r)); assert.ok(two ? r.here <= r.left && r.here >= 286 : r.here === r.left && r.here === 286, J(r));
  }
});
