// The track (blockchain/CONTRACT.md row 10; game/README.md, "The track"): who knows the keys of a land before and after a block draws every unit at each of its ten ticks
// within 0.0045 of a unit of where it was: beside a run of a tick a block, beside the game's own places, and beside the places of every tick of the turn itself where lands
// fight (a blow is felt a block later, so a run of a tick a block is another fight). The count sees a bend left out on purpose; a track that had no fuel says so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Lands, drawn } from '../game/lands.js';
import { LANDS, eraOrder, setupOf, situation } from '../game/situations.mjs';
import { toD } from '../game/numbers.mjs';
import { TEXTS, besieged, dice, place, sent, withFault } from './lands-war.js';

const J = JSON.stringify, D = 10000, ERROR = 0.0045 * D, T = 10;
const inText = (texts, a, b) => { assert.equal(texts.land.split(a).length, 2, a); return { ...texts, land: texts.land.replace(a, () => b) }; };
/** The text whose turn says where each unit was at each of its ticks, and with what health. */
const told = (texts) => inText(inText(inText(texts, '      tickUnit(w, u);\n', '      tickUnit(w, u); push(w.each, [u.id, w.t, u.x, u.z, u.hp[0]]);\n'), 'track: {}, knots: 0', 'track: {}, knots: 0, each: []'),
  'return {dead: w.dead, hits: w.hits, t: last.t + done, ticks: done};', 'return {dead: w.dead, hits: w.hits, t: last.t + done, ticks: done, each: w.each};');
const seen = () => ({ places: 0, off: [], worst: 0, bends: 0, still: 0, cut: 0, dead: 0, chars: 0, jumps: 0 });
/** Counts a unit's place at tick t beside where it was; null: the track has none. */
function one(out, d, id, t, x, z) {
  const u = d.units.get(id), q = u ? u.at(t) : null, e = q ? Math.hypot(q[0] - x, q[1] - z) : Infinity;
  out.places++; out.worst = Math.max(out.worst, e);
  if (e > ERROR) out.off.push([id, t, e]);
}
function shape(out, d, after, height) {
  if (d.cut) out.cut++;
  for (const u of d.units.values()) { out.bends += u.bends.length; if (!u.bends.length) out.still++; for (let t = d.from + 1; t <= d.to; t++) { const [a, b] = [u.at(t - 1), u.at(t)]; if (a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) > 8000) out.jumps++; } }
  if (after.track && after.track.at === height) out.chars += J(after.track).length;
}

/** Lands of a situation where none touches another, ten ticks a block, orders at the start of a block: beside the same lands at a tick a block and beside the game. */
function alone(name, blocks, only, texts = TEXTS) {
  const s = situation(name), W = s.world, input = setupOf(W, s.owners, 1, undefined, { work: true }); input.owners = input.owners.map((o, p) => (only.includes(p) ? o : ''));
  const [ten, tick] = [T, 1].map((ticks) => { const g = new Lands(ticks === T ? texts : TEXTS), r = g.setup(input, { ticks }); assert.equal(r.ending, 0, r.text); return g; });
  const paths = W._processPaths; W._processPaths = function () { do paths.call(this); while (this._pathQueue.length); };
  const out = { tick: seen(), game: seen(), states: new Set() };
  for (let b = 0; b < blocks; b++) {
    const orders = Array.from({ length: T }, (_, i) => s.orders(W, b * T + i)).flat().filter((o) => only.includes(o.plot));
    // an order is taken with the first tick of a later block
    for (const o of orders) {
      const owner = W.plots[o.plot].ownerId; try { if (o.craft) W.craft(owner, o.craft.recipe, o.craft.times); else if (o.equip) W.equipUnit(owner, o.equip.unit, o.equip.weapon); else W.orderUnits(owner, o.units, o.order); } catch { /* the lands refuse it too */ }
      for (const g of [ten, tick]) { if (o.craft) g.craft(o.plot, o.craft.recipe, o.craft.times); else if (o.equip) g.equip(o.plot, o.equip.unit, o.equip.weapon); else g.order(o.plot, o.units, eraOrder(o.order)); }
    }
    ten.block(); tick.block();
    const d = new Map();
    for (const p of only) { const before = ten.scene(p), r = ten.turn(p); assert.equal(r.ending, 0, r.text); assert.equal(r.result.ticks, T); const after = ten.scene(p); d.set(p, drawn({ before, after, height: ten.height })); shape(out.tick, d.get(p), after, ten.height); }
    for (let i = 1; i <= T; i++) {
      W.tick(1); if (i > 1) tick.block();
      for (const p of only) {
        assert.equal(tick.turn(p).ending, 0);
        const f = { x: (p % 5) * input.num.world.step, z: Math.floor(p / 5) * input.num.world.step };
        for (const u of tick.own(p, 'units')) {
          one(out.tick, d.get(p), u.id, b * T + i, u.x, u.z); out.states.add(u.state);
          const w = W.units.get(u.id); if (w) one(out.game, d.get(p), u.id, b * T + i, w.x * D - f.x, w.z * D - f.z);
        }
      }
    }
  }
  return { ...out, states: [...out.states].sort().join(' ') };
}

test('drawn from the keys of two blocks: walkers, workers and sleepers beside a run of a tick a block and beside the game\'s own places', { timeout: 60000 }, (t) => {
  for (const [name, blocks, only] of [['gather', 60, LANDS.slice(0, 4)], ['hunger', 110, LANDS.slice(5, 9)]]) {
    const r = alone(name, blocks, only);
    t.diagnostic(J({ name, ...r, tick: { ...r.tick, off: r.tick.off.slice(0, 3) }, game: { ...r.game, off: r.game.off.slice(0, 3) } }));
    assert.deepEqual([r.tick.off, r.game.off, r.tick.cut], [[], [], 0]);
    assert.ok(r.tick.bends > 40 && r.tick.places > 5000 && r.game.places > r.tick.places * 0.8, name);
    if (name === 'hunger') assert.match(r.states, /sleeping/);
  }
});

/** A war of three lands at V's, whose units each turn tells: some turns asked for by an enemy (two in a block), some given little fuel, some units killed by blows. */
function war(texts, seed, blocks = 40) {
  const roll = dice(seed), { g, V, plots } = besieged({ n: 5, some: [6, 7, 11], texts: told(texts), weapon: 2, at: (p, i) => [208000 + p * 2000 + i * 3000, 245000 + p * 1000 + i * 2000] }), out = seen(), was = new Map();
  for (const p of [V, ...plots]) place(g, p, g.own(p, 'units').map((u, i) => ({ ...u, needs: [i === 2 ? 0 : 90, 90, i === 1 ? 0.4 : 90].map(toD), hp: toD(i === 2 ? 1 + seed : 8 + 14 * i) })));
  for (const p of [V, ...plots]) sent(g, p, g.own(p, 'units').slice(3).map((u) => u.id), { type: 'raid', plotId: p === V ? plots[0] : V });
  for (let b = 0; b < blocks; b++) {
    const all = [V, ...plots], before = new Map(all.map((p) => [p, g.scene(p)]));
    g.block();
    if (roll(6) === 0) { const p = all[roll(3)], units = g.own(p, 'units').map((u) => u.id); if (units.length) sent(g, p, units, [{ type: 'home' }, { type: 'raid', plotId: V === p ? plots[0] : V }, { type: 'move', x: 200000 + roll(9) * 9000, z: 250000 }][roll(3)]); }
    for (const p of all) {
      const each = [], dead = [];
      if (roll(3) === 0) { const r = g.call(g.name(p), 'turn', {}, g.owners.get(all[(all.indexOf(p) + 1) % 3]), 125000); if (r.ending === 0) { each.push(...r.result.each || []); dead.push(...r.result.dead); } if (r.ending === 0) was.set('asked', (was.get('asked') || 0) + 1); }
      const fuel = roll(4) === 0 ? 75000 + roll(50000) : 365000, r = g.turn(p, { fuel }); assert.equal(r.ending, 0, r.text);
      each.push(...r.result.each || []); dead.push(...r.result.dead);
      const after = g.scene(p), d = drawn({ before: before.get(p), after, height: g.height });
      shape(out, d, after, g.height); if (after.turn.middle) was.set('middle', (was.get('middle') || 0) + 1);
      // those of the block's messages, before its turns, are in the land's key alone
      for (const row of (after.dead || [])) if (row[0] >= d.from && !dead.some((x) => x[1] === row[1]) && before.get(p).seen.some((u) => u.id === row[1])) dead.push(row);
      for (const [tick, id] of dead) { const u = d.units.get(id); out.dead++; if (tick === d.from) out.blows = (out.blows || 0) + 1; assert.deepEqual([u.died, u.at(tick + 1)], [tick, null], id + ' died then'); assert.notEqual(u.at(tick), null); }
      if (d.cut) continue;
      for (const [id, t, x, z] of each) one(out, d, id, t, x, z);
    }
  }
  return { ...out, asked: was.get('asked') || 0, middle: was.get('middle') || 0 };
}

test('fighters and the dead, turns that an enemy asked for and turns cut in the middle of a tick: every place the turn went through', { timeout: 60000 }, (t) => {
  const all = [1, 2, 3, 4].map((seed) => war(TEXTS, seed)), sum = (k) => all.reduce((n, x) => n + x[k], 0);
  t.diagnostic(J(all.map((x) => ({ ...x, off: x.off.slice(0, 3) }))));
  assert.deepEqual(all.flatMap((x) => x.off), []);
  assert.ok(sum('places') > 3000 && sum('bends') > 100 && sum('blows') > 5 && sum('dead') > sum('blows') && sum('asked') > 5 && sum('middle') > 0, J(all.map((x) => [x.places, x.bends, x.dead, x.blows, x.asked, x.middle])));
});

test('the count sees a bend that is left out and a death at another tick; a turn that has no fuel for the track does its ticks and says so', { timeout: 60000 }, () => {
  const line = '(len(all) == 0 or all[len(all) - 1][0] < k)';
  assert.ok(alone('gather', 12, LANDS.slice(0, 2), withFault(line, line + ' and k % 3 > 0')).tick.off.length > 0);
  const none = alone('gather', 12, LANDS.slice(0, 2), withFault('if fuel() - w.stop > 3000 + 60 * w.knots {', 'if fuel() - w.stop > 3000000 {'));
  assert.ok(none.tick.cut > 5 && none.tick.off.length > 0, J([none.tick.cut, none.tick.off.length]));
});
