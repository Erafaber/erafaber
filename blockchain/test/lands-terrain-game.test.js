// The ground a World makes of its seed beside the game's own kind of ground (blockchain/CONTRACT.md row 12c1; sim/world.js _generateWild): the same rules over as many Worlds of each, places as even as the
// game's, and the walk grid that of the game's nav on the same nodes. The places themselves are other ones: nothing here copies a World the game made.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NODES, WILD as RULES } from '../../sim/rules.js';
import { World } from '../../sim/world.js';
import { Lands } from '../game/lands.js';
import { frameOf, regionOf } from '../game/load.js';
import { NUM, WILD_NUMBERS, WORLD, groundOf, madeOf, seedOf, stripOf, textsOf } from './lands-terrain.js';

const J = JSON.stringify, W = NUM.world, STRIPS = 2 * W.grid * (W.grid + 1), WORLDS = 240, D = 1e4;
const ground = (i) => groundOf(new Lands(textsOf(seedOf(i))));
/** The nodes of a World the game made, as groundOf gives ours. */
const games = (i) => [...new World({ seed: 7000 + i }).nodes.values()].map((n) => ({ amount: n.amount, id: n.id, kind: n.type, max: n.max, own: n.plotId === W.crater, strip: stripOf(Math.round(n.x * D), Math.round(n.z * D)), x: Math.round(n.x * D), z: Math.round(n.z * D) }));
/** The corner and the sides of the rectangle in which strip i, or the crater, has its nodes. */
const rects = (() => {
  const w = new World({ seed: 1 }), all = [...w._wildStrips(), w._craterRect()]; return all.map((r) => ({ x: Math.round(r.x0 * D), z: Math.round(r.z0 * D), wide: Math.round((r.x1 - r.x0) * D), deep: Math.round((r.z1 - r.z0) * D) }));
})();
const count = (list, of) => { const out = {}; for (const x of list) { const k = of(x); out[k] = (out[k] || 0) + 1; } return out; };
let kept = null; const both = () => (kept ||= [Array.from({ length: WORLDS }, (_, i) => ground(i)), Array.from({ length: WORLDS }, (_, i) => games(i))]);

test('on every strip and in the crater: the game\'s kinds and counts, within its margins, no two nearer than the game allows, each full, each with the keeper its place gives', { timeout: 60000 }, (t) => {
  assert.equal(rects.length, STRIPS + 1); const least = [Infinity, Infinity], missing = [0, 0];
  for (const [who, worlds] of both().entries()) for (const [i, nodes] of worlds.entries()) {
    const strips = Array.from({ length: STRIPS + 1 }, () => []); for (const n of nodes) { assert.ok(n.strip >= 0, `World ${i}: ${J(n)}`); strips[n.strip].push(n); }
    for (const [s, list] of strips.entries()) {
      const want = s === STRIPS ? RULES.CRATER : RULES.PER_STRIP, r = rects[s], had = count(list, (n) => n.kind); for (const k of Object.keys(had)) assert.ok(k in want);
      for (const [k, n] of Object.entries(want)) { assert.ok((had[k] || 0) <= n); missing[who] += n - (had[k] || 0); }
      // (the game rounds a place to a thousandth, which may be the edge itself; here the edges are drawn too)
      for (const n of list) { assert.ok(n.x >= r.x && n.x <= r.x + r.wide && n.z >= r.z && n.z <= r.z + r.deep, `World ${i}: ${J(n)}`); assert.equal(n.amount, NODES[n.kind].amount); assert.equal(n.max, NODES[n.kind].amount); assert.equal(n.own, s === STRIPS); }
    }
    // (no strip comes near another: so the nearest two of a World are looked for among all)
    const by = nodes.slice().sort((a, b) => a.x - b.x); for (let a = 0; a < by.length; a++) for (let b = a + 1; b < by.length && by[b].x - by[a].x < 20000; b++) least[who] = Math.min(least[who], Math.hypot(by[a].x - by[b].x, by[a].z - by[b].z));
    if (who === 0) {
      assert.equal(new Set(nodes.map((n) => n.id)).size, nodes.length); const kept = new Map();
      for (const n of nodes) { assert.equal(n.plot, regionOf(NUM, n.x, n.z)); assert.equal(n.id, `n${n.plot}.${n.n}`); kept.set(n.plot, [...(kept.get(n.plot) || []), n.n]); }
      for (const [p, l] of kept) assert.deepEqual(l.sort((a, b) => a - b), l.map((_, k) => k + 1), 'the numbers of plot ' + p);
    }
  }
  t.diagnostic(J({ worlds: WORLDS, nodes: both().map((w) => w.flat().length), missing, least })); assert.deepEqual(missing, [0, 0]);
  assert.ok(least[0] >= WILD_NUMBERS.spacing && least[1] >= WILD_NUMBERS.spacing - 15, J(least));
});

/** Pearson's chi square of two samples counted in the same bins, against the number of bins: how many standard deviations above what chance gives. */
function apart(a, b, bins) {
  const A = Array(bins).fill(0), B = Array(bins).fill(0); for (const k of a) A[k]++; for (const k of b) B[k]++;
  const r = Math.sqrt(b.length / a.length); let x = 0, df = -1; for (let k = 0; k < bins; k++) if (A[k] + B[k] > 0) { df++; x += (A[k] * r - B[k] / r) ** 2 / (A[k] + B[k]); }
  return (x - df) / Math.sqrt(2 * df);
}
test('the places are as even as the game\'s: kind by kind over the strips and the crater, and how near the nearest node stands', { timeout: 60000 }, (t) => {
  const [ours, theirs] = both(), out = {}, cell = (v, wide, n) => Math.min(n - 1, Math.floor((v * n) / wide));
  const placed = (worlds, kind, crater) => worlds.flat().filter((n) => n.kind === kind && (n.strip === STRIPS) === crater).map((n) => { const r = rects[n.strip], u = n.x - r.x, v = n.z - r.z, up = r.deep > r.wide; return crater ? cell(u, r.wide, 6) * 6 + cell(v, r.deep, 6) : cell(up ? u : v, Math.min(r.wide, r.deep), 5) * 10 + cell(up ? v : u, Math.max(r.wide, r.deep), 10); });
  for (const [set, crater] of [[RULES.PER_STRIP, false], [RULES.CRATER, true]]) for (const k of Object.keys(set)) out[(crater ? 'crater ' : '') + k] = apart(placed(ours, k, crater), placed(theirs, k, crater), crater ? 36 : 50);
  const nearest = (worlds) => worlds.flatMap((w) => { const by = Array.from({ length: STRIPS + 1 }, () => []); for (const n of w) by[n.strip].push(n); return by.flatMap((l) => l.map((n) => Math.min(29, Math.floor(Math.min(...l.filter((m) => m !== n).map((m) => Math.hypot(m.x - n.x, m.z - n.z))) / 2500)))); });
  out.nearest = apart(nearest(ours), nearest(theirs), 30); t.diagnostic(J(out)); for (const [k, v] of Object.entries(out)) assert.ok(v < 4, `${k}: ${v}`);
});
test('no seed gives two strips one layout: zeros, ones, and parts at the moduli of the generator', () => {
  for (const seed of ['0'.repeat(64), 'f'.repeat(64), '0'.repeat(63) + '1', '1' + '0'.repeat(63), '7fffffab'.repeat(4) + '7fffff07'.repeat(4)]) {
    const g = new Lands(textsOf(seed)), at = new Map(); for (const n of groundOf(g)) { const r = rects[n.strip]; at.set(n.strip, [...(at.get(n.strip) || [r.deep > r.wide]), n.x - r.x, n.z - r.z]); }
    assert.equal(at.size, STRIPS + 1); assert.equal(new Set([...at.values()].map(J)).size, at.size, seed);
  }
});
test('each strip is drawn apart from the others, and from the same strip of another World', { timeout: 60000 }, (t) => {
  // where the first vein of a strip stands along it, in quarters, beside that of another: every pair as often as another
  const first = both()[0].map((w) => { const out = []; for (const n of w) if (n.kind === 'coal_vein' && out[n.strip] === undefined) { const r = rects[n.strip], up = r.deep > r.wide; out[n.strip] = Math.min(3, Math.floor(4 * (up ? (n.z - r.z) / r.deep : (n.x - r.x) / r.wide))); } return out; }), out = {};
  const even = (pairs) => { const c = Array(16).fill(0); for (const [a, b] of pairs) c[4 * a + b]++; const e = pairs.length / 16; return (c.reduce((n, x) => n + (x - e) ** 2 / e, 0) - 15) / Math.sqrt(30); };
  for (const d of [1, 2, 3, 10, 11, 30]) out['strips ' + d + ' apart'] = even(first.flatMap((w) => Array.from({ length: STRIPS - d }, (_, s) => [w[s], w[s + d]])));
  out['two Worlds'] = even(first.slice(1).flatMap((w, i) => w.map((x, s) => [first[i][s], x]))); t.diagnostic(J(out)); for (const [k, v] of Object.entries(out)) assert.ok(v < 4, `${k}: ${v}`);
});

test('the walk grid of every plot\'s frame is that of the game\'s nav on the same nodes, and its ponds are those of the wild there', { timeout: 60000 }, (t) => {
  const C = NUM.nav.cell, side = (W.plot + 2 * W.wild) / C, reach = NUM.nav.inflate; let shut = 0, ties = 0;
  for (let i = 0; i < 24; i++) {
    const g = madeOf(seedOf(i)), nodes = groundOf(g), w = new World({ seed: 1 }); w.nodes = new Map(nodes.map((n) => [n.id, { amount: n.amount, id: n.id, max: n.max, planted: false, plotId: n.own ? W.crater : null, type: n.kind, x: n.x / D, z: n.z / D }])); w._rebuildNodeNav();
    for (let p = 0; p < W.plots; p++) {
      const f = frameOf(NUM, p);
      for (let cz = 0; cz < side; cz++) { const row = g.read(`${WORLD}/grid/${p}/${cz}`) || [0, 0, 0, 0]; for (let cx = 0; cx < side; cx++) {
        const here = Math.floor(row[Math.floor(cx / 24)] / 4 ** (cx % 24)) % 4, x = f.x + cx * C + C / 2, z = f.z + cz * C + C / 2, want = w.nav.isBlocked(x / D, z / D) ? 1 : 0; shut += want; if (here === want) continue;
        // (a centre that lies on the very edge of a circle: the game reckons with fractions)
        assert.ok(nodes.some((n) => (n.x - x) ** 2 + (n.z - z) ** 2 === (Math.round(NODES[n.kind].radius * D) + reach) ** 2), `World ${i}, plot ${p}, cell ${cx} ${cz}: ${here} for ${want}`); ties++;
      } }
      assert.deepEqual((g.read(`${WORLD}/water/${p}`) || []).map(([x, z]) => [x + f.x, z + f.z]).sort(), nodes.filter((n) => n.kind === 'pond' && !n.own && n.x >= f.x && n.z >= f.z && n.x < f.x + f.w && n.z < f.z + f.w).map((n) => [n.x, n.z]).sort());
    }
  }
  t.diagnostic(J({ shut, ties })); assert.ok(shut > 100000);
});
