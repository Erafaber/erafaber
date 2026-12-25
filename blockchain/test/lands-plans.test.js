// Blueprints (blockchain/CONTRACT.md row 11b; game/README.md, "Blueprints"): saved from what stands on a land beside the game's save_blueprint, and placed in orders of up to 40 parts beside its
// place_blueprint: the same parts at the same places for the same price, the first refusal known before anything is signed; how many blocks 600 parts take.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAND, Lands, LandsReader, heldFirst, landOrder, placing, plansParts, turnedParts } from '../game/lands.js';
import { TIE, Pair, crowded, dice, drawnPart, gameWorld, orderTie, reasonOf } from './lands-build.js';
import { TEXTS } from './lands-war.js';

const J = JSON.stringify, RICH = Object.fromEntries(['wood', 'plank', 'stone', 'brick', 'glass', 'fiber', 'clay', 'iron', 'gold', 'crystal', 'food', 'rope'].map((k) => [k, 90000]));
/** Two lands without trees, side by side with the game. */
function yard(seed = 5) { const w = gameWorld(seed, 2, { stock: RICH }), W = w.world; for (const e of [...W.nodes.values()]) if (w.plots.includes(e.plotId)) W.nodes.delete(e.id); W._rebuildNodeNav(); const P = new Pair(w); for (const p of w.plots) P.g.turn(p); P.g.block(); return { P, g: P.g, W, p: w.plots[0], q: w.plots[1] }; }
/** A Lands of its own on a copy of g's state: what a player's AI makes of a node's snapshot. */
export function scratch(g) { const s = new Lands(TEXTS); s.state.apply([...g.state.pairs()]); s.num = g.num; s.owners = new Map(g.owners); s.height = g.height; s.block(); return s; }

test('a building saved from a land and placed elsewhere, turned each way: the parts, their places and the price are the game\'s, or both refuse; the price and the first refusal are known before', { timeout: 100000 }, (t) => {
  const seen = { placed: 0, refused: 0, reasons: {}, orders: 0, tied: 0, halves: 0 }, at = dice(77);
  for (const seed of [1, 2, 3]) {
    const { P, g, W, p, q } = yard(seed), parts = [];
    // what stands is drawn part by part, each on the ground or on another, in a corner of p
    for (let i = 0; i < 400 && parts.length < 45; i++) { const d = drawnPart(at), o = { type: 'place', parts: [{ ...d, x: 1 + d.x / 3, z: 1 + d.z / 3 }] }; if (orderTie(W, p, o) <= TIE) continue; const r = P.give(p, o); assert.equal(!r.here.refused, !r.game.refused, J([o, r.here, r.game])); if (!r.here.refused) parts.push(r.here.ids[0]); g.block(); }
    const all = W.saveBlueprint(P.owner(p), 'all'), r = g.plans(p, 'save', { name: 'all' }); assert.equal(r.ending, 0, r.text); assert.deepEqual([r.result.parts, r.result.cost], [all.partCount, Object.fromEntries(Object.entries(all.cost).sort())]);
    // some of them by their places, with one that is not there
    const own = g.own(p, 'parts').map((a, i) => [i, a[0]]), few = own.slice(3, 9), gone = g.plans(p, 'save', { name: 'x', places: [[2, 'p9.99']] }); assert.match(gone.text, /p9\.99 is not on your land/);
    const back = new Map([...P.map].map(([a, b]) => [b, a])), some = W.saveBlueprint(P.owner(p), 'few', few.map(([, id]) => back.get(id))), r2 = g.plans(p, 'save', { name: 'few', places: few }); assert.equal(r2.ending, 0, r2.text); assert.deepEqual([r2.result.parts, r2.result.cost], [6, Object.fromEntries(Object.entries(some.cost).sort())]); g.block();
    for (const [id, theirs] of [[r.result.id, all], [r2.result.id, some]]) for (const rot of [0, 90, 180, 270]) {
      const bp = g.blueprint(p, id), [x, z] = [at(16001) / 1000, at(16001) / 1000], mine = turnedParts(bp, { x, z, rot }), stood = W.plots[p].parts.length, before = new Set(W.plots[p].parts.map((e) => e.id)); let game, error = '';
      // the game's own list, as it gives it to place_parts
      const place = W.placeParts; W.placeParts = function (who, list, more) { game = list; return place.call(this, who, list, more); }; try { W.placeBlueprint(P.owner(p), theirs.id, { x, z, rot }); } catch (e) { error = e.message; } W.placeParts = place;
      // (a place exactly between two thousandths falls to either in the game's doubles: 0.001 at most, and only in x and z)
      if (game) { const A = plansParts(mine), B = plansParts(game), rest = (e) => [e[0], e[1], e[3], ...e.slice(5, 8), e[8] % 360000, ...e.slice(9)]; assert.deepEqual(A.map(rest), B.map(rest)); for (const [i, e] of A.entries()) for (const k of [2, 4]) { const d = Math.abs(e[k] - B[i][k]); assert.ok(d === 0 || d === 10, J([e, B[i]])); if (d) seen.halves++; } }
      // for what the land lets stand, as one by one the parts were drawn on ties: that one is left out
      const tie = orderTie(W, p, { type: 'place', parts: mine }), ask = placing(scratch(g), p, bp, { x, z, rot }), names = J(ask.refused); assert.deepEqual(ask.cost, bp.cost); assert.deepEqual(ask.missing, {});
      if (!ask.refused !== !error) { if (tie <= TIE || /at once|used what/.test(names)) { seen.tied++; } else assert.fail(J([seed, id, rot, names, error, stood])); for (const e of [...W.plots[p].parts]) if (!before.has(e.id)) W.plots[p].parts = W.plots[p].parts.filter((y) => y !== e); W._plotChanged(p); continue; }
      if (error) { seen.refused++; const k = reasonOf(ask.refused.text).replace(/^\d+ /, ''); seen.reasons[k] = (seen.reasons[k] || 0) + 1; continue; }
      seen.placed++; seen.orders += ask.orders.length; const born = [];
      g.turn(p); g.block(); for (const o of ask.orders) { const b = g.build(p, o); assert.equal(b.ending, 0, b.text); born.push(...b.result.ids); g.turn(p); g.block(); }
      // all is there, as in the game: and taken away again in both
      const form = (e) => J([e.shape, e.material, e.y, e.sx, e.sy, e.sz, Math.floor(e.x / 2), Math.floor(e.z / 2)]), here = heldFirst(mine).map(form).sort(), there = W.plots[p].parts.filter((e) => !before.has(e.id)).map(form).sort(); assert.deepEqual(here, there); assert.equal(born.length, here.length);
      const now = new Map(g.own(p, 'parts').map((a, i) => [a[0], i])); for (let i = born.length; i > 0; i -= 20) { const l = born.slice(Math.max(0, i - 20), i).map((b) => [now.get(b), b]); const b = g.build(p, { type: 'remove', parts: l }); assert.equal(b.ending, 0, b.text); for (let k = 0; k < 4; k++) { g.turn(p); g.block(); } }
      W.removeParts(P.owner(p), { ids: W.plots[p].parts.filter((e) => !before.has(e.id)).map((e) => e.id) }); P.stock(p, RICH); g.block();
    }
    assert.ok(q !== p);
  }
  t.diagnostic(J(seen)); assert.ok(seen.placed >= 6 && seen.refused >= 6, J(seen));
});

test('as README.md says it: a box with a node\'s pairs learns the World by `known`, a blueprint of it is placed by the orders as the land\'s entry takes them; what is not there is said', () => {
  const { g, p } = yard(4), house = [[2, 0], [4, 0], [3, 2]].map(([x, y]) => ({ shape: 'box', material: 'wood', x, y, z: 2, sx: y ? 3 : 0.5, sy: y ? 0.3 : 2, sz: 1, rot: 0 })), r = g.plans(p, 'save', { name: 'hut', parts: plansParts(house) }); assert.equal(r.ending, 0, r.text); g.block();
  const made = () => { const box = new Lands(TEXTS); box.state.apply([...g.state.pairs()]); box.height = g.height; return box; }, box = made().known(); assert.deepEqual([[...box.owners], box.num.world], [[...g.owners], g.num.world]);
  const { orders, refused, cost } = placing(box, p, box.blueprint(p, r.result.id), { x: 4, z: 16, rot: 90 }); assert.equal(refused, null, J(refused)); assert.deepEqual(cost, r.result.cost);
  // signed as they are to be: the input of chain.land.<participant> `build`
  const me = g.owners.get(p); for (const o of orders) { const b = g.call(LAND + '.' + me, 'build', landOrder(g.num, o), me); assert.equal(b.ending, 0, b.text); g.turn(p); g.block(); } assert.equal(g.own(p, 'parts').length, 3);
  // a box that was not told learns it by itself; no such blueprint, no such land, no World
  assert.equal(placing(made(), p, g.blueprint(p, r.result.id), { x: 14, z: 16 }).refused, null);
  assert.match(placing(made().known(), p, box.blueprint(p, 9), { x: 1, z: 1 }).refused.text, /no such blueprint/); assert.match(placing(made(), 99, g.blueprint(p, 1), { x: 1, z: 1 }).refused.text, /nobody holds that plot/);
  assert.throws(() => placing(new Lands(TEXTS), p, g.blueprint(p, 1), { x: 1, z: 1 }), /no World of lands/);
  const reader = new LandsReader(null, (k) => g.state.get(k) ?? null, new Map()).known(); assert.deepEqual(reader.blueprints(p), g.blueprints(p));
});

test('600 parts: how many orders and so how many blocks; what the stock lacks is said before, the first refusal with its part', { timeout: 100000 }, (t) => {
  const out = {}, wood = (o) => ({ shape: 'box', material: 'wood', rot: 0, gate: false, color: null, ...o });
  const kinds = {
    // 24 rows of posts, a floor of tiles on them, a fence: 600 of what builders draw most
    'posts and floors': Array.from({ length: 600 }, (_, i) => (i < 200 ? wood({ x: 0.5 + (i % 20) * 1.15, z: 0.5 + Math.floor(i / 20) * 1.15, y: 0, sx: 0.3, sy: 2, sz: 0.3 }) : wood({ x: 0.55 + ((i - 200) % 20) * 1.15, z: 0.5 + (Math.floor((i - 200) / 20) % 10) * 1.15, y: 2 + 0.2 * Math.floor((i - 200) / 200), sx: 1, sy: 0.2, sz: 1 }))),
    'low tiles': Array.from({ length: 600 }, (_, i) => wood({ x: 0.5 + (i % 25) * 0.6, z: 0.5 + Math.floor(i / 25) * 0.6, y: 0, sx: 0.5, sy: 0.2, sz: 0.5 })),
    'walls of 20 courses': Array.from({ length: 600 }, (_, i) => wood({ x: 1 + (i % 30) * 0.5, z: 1, y: +(Math.floor(i / 30) * 0.25).toFixed(2), sx: 0.5, sy: 0.25, sz: 0.4 })),
  };
  for (const [name, parts] of Object.entries(kinds)) {
    const { P, g, p } = yard(3); g.build(p, { type: 'pile', x: 22, z: 22 }); P.world.plots[p].stockpile = { x: 22, z: 22 }; g.block();
    const r = g.plans(p, 'save', { name, parts: plansParts(parts) }); assert.equal(r.ending, 0, r.text); g.block(); // a land that has not missed a block of late has the whole of its fuel for orders
    for (let i = 0; i < 6; i++) { g.turn(p); g.block(); } const bp = g.blueprint(p, r.result.id), s = scratch(g);
    const ask = placing(s, p, bp, { x: 0.2, z: 0.2 }); assert.equal(ask.refused, null, J(ask.refused)); assert.equal(ask.orders.reduce((n, o) => n + o.parts.length, 0), 600); out[name] = ask.blocks; assert.ok(ask.blocks >= 15 && ask.blocks <= 30, J(out));
    // the orders are what the land takes, one a block
    if (name === 'low tiles') { const from = g.height; for (const o of ask.orders) { const b = g.build(p, o); assert.equal(b.ending, 0, b.text); assert.equal(g.turn(p).ending, 0); g.block(); } assert.equal(g.height - from, ask.blocks); g.block(); assert.equal(g.own(p, 'parts').length, 600); assert.match(placing(scratch(g), p, bp, { x: 0.2, z: 0.2 }).refused.text, /too many parts/); }
    // with less in stock it says what is missing
    g.put(p, 'stock', { goods: { wood: 10 }, room: 190 }); g.block(); assert.deepEqual(placing(scratch(g), p, { ...bp, parts: bp.parts.slice(0, 1), cost: { wood: 25 } }, { x: 3, z: 18 }).missing, { wood: 15 });
  }
  t.diagnostic(J(out));
  const { g, p } = yard(4), one = [wood({ x: 1, y: 0, z: 1, sx: 1, sy: 1, sz: 1 }), wood({ x: 3, y: 5, z: 1, sx: 1, sy: 1, sz: 1 })], r = g.plans(p, 'save', { name: 'floating', parts: plansParts(one) }); assert.equal(r.ending, 0); g.block();
  const no = placing(scratch(g), p, g.blueprint(p, r.result.id), { x: 2, z: 2 }); assert.deepEqual([no.refused.part, no.blocks], [1, 0]); assert.match(no.refused.text, /not supported/); assert.ok(crowded);
});
