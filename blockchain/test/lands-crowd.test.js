// Building with the units of many lands on the ground (blockchain/CONTRACT.md row 11b; game/README.md, "What an order may use"): an order looks at the lands whose units stand near what is placed, and at none
// when nothing solid is; with 23 lands of 12 round the very spot it is decided rightly or refused for the true reason. And what a refusal for want of fuel says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGINS } from '../game/rules.js';
import { crowd } from '../game/situations.mjs';
import { refusal } from './tape.js';
import { frameOf } from '../game/load.js';
import { Pair, bare, dice } from './lands-build.js';
import { tell } from './lands-war.js';

const J = JSON.stringify, RICH = Object.fromEntries(['wood', 'plank', 'stone', 'brick', 'glass', 'fiber', 'clay', 'iron', 'gold', 'crystal', 'food', 'rope'].map((k) => [k, 9000]));
/** 24 lands of twelve; `scatter` puts the units of n of them on one land's ground, in `box`, but none within r of `hole`; each at work with goods in its hands and heaps of its own beside. */
function camp(seed) {
  const { world, owners } = crowd(12, { work: true }), P = new Pair({ world, owners }), g = P.g, plots = [...g.owners.keys()], p = plots[7], O = ORIGINS[p], at = dice(seed);
  for (const q of plots) assert.equal(g.turn(q).ending, 0); 
  // no trees where the walls go
  for (const nd of [...world.nodes.values()]) if (nd.plotId === p) world.nodes.delete(nd.id); world._rebuildNodeNav(); g.put(p, 'nodes', {}); g.block(); P.stock(p, RICH);
  const scatter = (n, [x0, x1, z0, z1], [hx, hz, r]) => {
    const some = plots.filter((q) => q !== p).slice(0, n), here = [];
    for (const q of plots.filter((k) => k !== p)) {
      const f = frameOf(g.num, q), own = ORIGINS[q], squares = new Set(), us = g.own(q, 'units').map((u, i) => {
        let x = own.x + 3 + i, z = own.z + 3; if (some.includes(q)) { do { x = x0 + at((x1 - x0) * 1000) / 1000; z = z0 + at((z1 - z0) * 1000) / 1000; } while (Math.hypot(x - hx, z - hz) < r); here.push([x, z]); x += O.x; z += O.z; }
        const X = Math.round(x * 1e4), Z = Math.round(z * 1e4); if (some.includes(q)) squares.add(Math.floor(Z / 120000) * 16 + Math.floor(X / 120000));
        const w = world.units.get(u.id); w.x = x; w.z = z; return { ...u, x: X - f.x, z: Z - f.z, carry: { gold: 3, crystal: 3, coin: 4 }, foe: { id: 'u1234567', plot: p, until: 99999 } };
      });
      g.put(q, 'units', us); g.put(q, 'out', squares.size ? { heaps: Array.from({ length: 24 }, (_, i) => ['u' + (900000 + i), 120000 + i * 1000, 130000]), units: [...squares] } : null);
    }
    g.put(p, 'pace', { ...g.own(p, 'pace'), awake: g.height, careful: 0 }); g.block(); return here;
  };
  return { P, g, p, plots, scatter };
}
const wall = (x, z, n = 1, y = 0) => ({ type: 'place', parts: Array.from({ length: n }, (_, i) => ({ shape: 'box', material: 'stone', x: x + (i % 8) * 0.4, y, z: z + Math.floor(i / 8) * 0.6, sx: 0.3, sy: 2, sz: 0.5, rot: 0 })) });

test('23 lands of 12 on the ground: elsewhere they stop nothing; round the very spot one part and one station are decided as the game does, a unit in the way or none', { timeout: 60000 }, (t) => {
  const { P, g, p, scatter } = camp(3), fuel = {}, note = (k, r) => { fuel[k] = Math.max(fuel[k] || 0, r.fuel); return r; };
  const none = note('none', g.plan(p, wall(5, 4.6))).fuel;
  // all 276 in the far half of the ground: no land is looked at, however many stand there
  scatter(23, [12.5, 24, 12.5, 24], [0, 0, 0]); const far = note('far', g.plan(p, wall(5, 4.6))); assert.equal(far.ending, 0, far.text); assert.ok(far.fuel < none + 20000, J([none, far.fuel])); // what each says of its squares and heaps
  // crowded round the spot, the spot itself free
  let taken = 0, refused = 0;
  for (let i = 0; i < 12; i++) {
    const spots = scatter(23, [0, 12, 0, 12], [5, 4.6, 0.9]); assert.equal(spots.length, 276);
    for (const o of [wall(5, 4.6), { type: 'station', kind: 'campfire', x: 5, z: 4.6, rot: 0 }, wall(1 + i * 0.6, 8.2)]) {
      const r = note(o.type, g.plan(p, o)); if (/not the 240000|no fuel/.test(r.text || '')) assert.fail(r.text);
      let game = ''; try { if (o.type === 'place') P.world._checkParts(P.world.plots[p], [{ ...o.parts[0], gate: false, color: null }]); else P.world.buildStation(P.owner(p), { type: o.kind, x: o.x, z: o.z, rot: 0 }); } catch (e) { game = refusal(e); }
      if (o.type === 'station' && !game) { const w = P.world.plots[p]; w.stations.pop(); P.world._plotChanged(p); P.world._rebuildNav?.(p); }
      const unit = /unit/.test(game); if (!game || unit) { assert.equal(r.ending !== 0, unit, J([i, o.type, r.text, game])); if (unit) refused++; else taken++; }
    }
  }
  t.diagnostic(J({ fuel, taken, refused })); assert.ok(taken > 12 && refused > 3, J([taken, refused])); assert.ok(fuel.place < 114000 && fuel.station < 114000, J(fuel));
});

test('how many parts fit beside how many lands: the bounds README.md states; more are refused with the reason, and what is no wall asks nobody', { timeout: 60000 }, (t) => {
  const { g, p, scatter } = camp(5), most = {};
  for (const n of [0, 4, 8, 16, 23]) {
    scatter(n, [0, 24, 0, 24], [6.5, 6.5, 3.2]); most[n] = 0;
    for (const k of [1, 3, 5, 8, 10, 12, 15, 20, 27, 40]) { const r = g.plan(p, wall(5, 5, k)); if (r.ending === 0) { most[n] = k; continue; } assert.match(r.text, /^this order has 114000 fuel, not the 240000 of an order alone on a land at peace, as units of other lands are on its ground or beside it: place fewer parts at once/); break; }
    // a floor above the heads of all of them: nothing solid, nobody is looked at
    const roof = { type: 'place', parts: [{ shape: 'box', material: 'wood', x: 6, y: 0, z: 6, sx: 4, sy: 0.1, sz: 4, rot: 0 }] }, f = g.plan(p, roof); assert.equal(f.ending, 0, f.text); assert.ok(f.fuel < 40000, String(f.fuel));
  }
  t.diagnostic(J(most)); assert.ok(most[0] === 40 && most[4] >= 15 && most[8] >= 10 && most[16] >= 5 && most[23] >= 1, J(most));
});

test('what a refusal for want of fuel names: the orders before it in the block, or a land in a fight, where 27 flat parts or 20 posts fit on an empty land', () => {
  const { g, p, q } = bare(2), plots = [q];
  // a blow of this block: 118,000 instead of 240,000
  const blow = (n) => assert.equal(tell(g, p, g.name(plots[0]), [[0, g.own(p, 'units')[0].id, 'x', 0, 1, g.height, 0]], n).ending, 0);
  const fits = (k, sy) => { g.block(); g.block(); blow(g.height); const o = wall(3, 14, k); for (const x of o.parts) x.sy = sy; return g.build(p, o).text || ''; };
  assert.match(fits(40, 0.2), /as others struck or asked this land in this block: place fewer/); assert.match(fits(27, 2), /as others struck or asked/); assert.equal(fits(27, 0.2), '');
  { const B = bare(2); B.g.block(); assert.equal(tell(B.g, B.p, B.g.name(B.q), [[0, B.g.own(B.p, 'units')[0].id, 'x', 0, 1, B.g.height, 0]], 1).ending, 0); const r = B.g.build(B.p, wall(3, 14, 20)); assert.equal(r.ending, 0, r.text); }
  g.block(); g.turn(p); g.block(); const first = g.build(p, wall(3, 18, 20)); assert.equal(first.ending, 0, first.text); const second = g.build(p, wall(12, 18, 40)); assert.notEqual(second.ending, 0); assert.match(second.text, /\d+ fuel went to what the land did before in this block|used what they may/);
});
