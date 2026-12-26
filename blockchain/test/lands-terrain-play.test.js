// Worlds that made themselves are played (blockchain/CONTRACT.md row 12c1): one beside the World that orders make of the same places, with the same claims and lots, 1,000 ticks of work, gathering and building, every key the
// same; and random play of others, every node and every good counted at every block (lands-absent.js absences, lands-claims.js claiming).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLAIMS, WILD, WORLD } from '../game/lands.js';
import { absences } from './lands-absent.js';
import { claimNumbers, claiming, newcomer } from './lands-claims.js';
import { dice } from './lands-war.js';
import { LAND_NUMBERS, byOrders, groundOf, keysOf, madeOf, madeWorld, seedOf, unlike } from './lands-terrain.js';

const J = JSON.stringify, ALL = /./;

test('a World each way, the same claims and lots, 1,000 ticks: work, gathering in the wild and in the crater, building; every key is the same at every block', { timeout: 100000 }, (t) => {
  const lands = { ...LAND_NUMBERS, ...claimNumbers({ every: 1 }) }, a = madeOf(seedOf(8), { more: { lands } }), b = byOrders(groundOf(a), a, { lands }), both = [a, b], roll = dice(8), seen = { built: 0, crater: 0, orders: 0, refused: 0, wild: 0 }, N = 24, armed = new Set();
  const each = (f) => { const [x, y] = both.map(f); assert.deepEqual([x.ending, x.text, x.result], [y.ending, y.text, y.result]); if (x.ending !== 0) seen.refused++; return x; }, W = (k) => k === WORLD + '/by';
  assert.deepEqual(unlike(keysOf(a.state.pairs(), ALL), keysOf(b.state.pairs(), ALL)), [WORLD + '/by']);
  for (let n = 0, asked = 0; n < 150 && [...a.owners.keys()].filter((p) => a.begun(p)).length * 1000 !== [...a.owners.keys()].reduce((s, p) => s + Math.min(1000, a.begun(p) ? a.own(p, 'turn').t : 0), 0) || a.owners.size < N; n++) {
    if (asked < N && each((g) => g.claim(newcomer(asked), { name: 'N' + asked })).ending === 0) asked++;
    for (const g of both) g.block(); assert.equal(J(a.applied.map((m) => [m.to, m.number, m.ending])), J(b.applied.map((m) => [m.to, m.number, m.ending])));
    for (const p of [...a.owners.keys()]) {
      if (a.begun(p)) {
        // (the crater's nodes ask for tools of iron, which a land that begins has not)
        if (!armed.has(p)) { armed.add(p); for (const g of both) { const s = g.own(p, 'stock'); g.put(p, 'stock', { ...s, goods: { ...s.goods, iron_tools: 1 } }); } }
        for (const u of a.own(p, 'units')) if (u.order.type === 'idle' || roll(60) === 0) {
          const near = [p, p - 1, p + 1, p - 5, p + 5].filter((q) => q >= 0 && q < 25 && Math.abs((q % 5) - (p % 5)) <= 1), q = near.includes(12) && roll(2) ? 12 : near[roll(near.length)], l = Object.entries(a.kept(q) || {}).filter(([, x]) => x.kind !== 'pond' && x.amount > 0 && (q === p || !x.own || q === 12)); if (!l.length) continue;
          const [id, x] = l[roll(l.length)]; if (each((g) => g.call(g.name(p), 'order', { units: [u.id], order: { type: 'gather', nodeId: id, plotId: q } }, g.owners.get(p))).ending === 0) { seen.orders++; if (!x.own) seen.wild++; if (q === 12 && x.own) seen.crater++; }
        }
        if (roll(12) === 0) { const o = roll(3) ? { type: 'place', parts: [{ shape: 'box', material: 'wood', x: 2 + roll(20), y: 0, z: 2 + roll(20), sx: 1, sy: 1, sz: 1, rot: 0 }] } : { type: 'station', kind: ['campfire', 'bed'][roll(2)], x: 3 + roll(18), z: 3 + roll(18), rot: 0 }; if (each((g) => g.build(p, o)).ending === 0) seen.built++; }
      }
      const r = each((g) => g.turn(p)); assert.equal(r.ending, 0, r.text);
    }
    assert.deepEqual(unlike(keysOf(a.state.pairs(), ALL), keysOf(b.state.pairs(), ALL), W), [], 'block ' + a.height);
  }
  const ticks = [...a.owners.keys()].map((p) => a.own(p, 'turn').t); t.diagnostic(J({ ...seen, height: a.height, ticks: [Math.min(...ticks), Math.max(...ticks)], keys: [...a.state.pairs()].length }));
  const dug = Object.keys(a.read(WILD + '/12/taken') || {}).filter((id) => a.kept(12)[id]?.own); assert.ok(dug.length > 3, 'nodes of the crater were worked at: ' + dug);
  assert.equal(a.owners.size, N); assert.ok(Math.min(...ticks) >= 1000); assert.ok(seen.wild > 100 && seen.crater > 10 && seen.built > 60, J(seen));
});

const PLAYS = [['claims, lands lazy or lost', () => claiming(31, { lands: 5, blocks: 80, make: madeWorld })], ['trade, building, raids and lands given up', () => absences(32, { lands: 8, people: 8, blocks: 120, siege: true, make: madeWorld })],
  ['messages refused, lost and late from an empty World on', () => absences(33, { lands: 0, people: 14, blocks: 120, fate: [1, 1, 1], miss: 2, make: madeWorld })]];
for (const [name, play] of PLAYS) test('random play of a World that made itself, ' + name + ': one keeper a node, every good counted', { timeout: 60000 }, (t) => { const r = play(); t.diagnostic(J(r.seen)); assert.equal(r.bad, null); assert.ok(r.g.itself && r.g.read(CLAIMS + '/sealed')); assert.ok(r.seen.orders > 50 && r.seen.begun > 3); });
