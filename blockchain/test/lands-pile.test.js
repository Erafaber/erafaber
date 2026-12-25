// Moving the stockpile (blockchain/CONTRACT.md row 11b; game/README.md, "Building"): {type: 'pile', x, z} beside the game's setLandInfo, with raiders near, blows, cooldowns and what stands in the way; and
// what follows it: its own walkers, raiders under way, a wall on the new spot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plotOrigin } from '../../sim/config.js';
import { Pair, dice, drawnOrder, gameWorld, orderTie, TIE } from './lands-build.js';
import { place, tell } from './lands-war.js';
import { frameOf } from '../game/load.js';
import { toD } from '../game/numbers.mjs';
import { MARKET } from '../game/lands.js';
import { Trading, stand } from './lands-market.js';

const J = JSON.stringify, RICH = Object.fromEntries(['wood', 'plank', 'stone', 'brick', 'glass', 'fiber', 'clay', 'iron', 'rope'].map((k) => [k, 9000]));
const KINDS = [['bounds', /must be (a number )?(between|from)|1\.5 to 22\.5|stockpile\.[xz]/], ['hit', /attacked or raided|raided or struck/], ['near', /while (foreign|settlers)/], ['wait', /was moved/], ['part', /by part/], ['station', /station/], ['node', /node/]];
const kind = (r) => (r.refused ? (KINDS.find(([, e]) => e.test(r.refused)) || ['?' + r.refused])[0] : 'moved');
const TEN = 10;
class Yard extends Pair {
  static of(seed, n = 3) { const w = gameWorld(seed, n, { stock: RICH }), P = new Yard({ ...w, ticks: TEN }); P.plots = w.plots; return P; }
  blocks(n) { for (let i = 0; i < n; i++) { this.world.tick(TEN); const r = this.g.tick(); assert.equal(r.ending, 0, r.text); } this.g.block(); }
  /** Units of q stand at these places of p's ground (units, from its corner), needing nothing, in both. */
  put(q, p, spots) {
    const g = this.g, f = frameOf(g.num, q), O = plotOrigin(p), own = plotOrigin(q), us = g.own(q, 'units');
    place(g, q, us.map((u, i) => { const s = spots[i], x = s ? O.x + s[0] : own.x + 5 + i, z = s ? O.z + s[1] : own.z + 5, e = this.world.units.get(u.id); e.x = x; e.z = z; e.order = { type: 'idle' }; for (const k of Object.keys(e.needs)) e.needs[k] = 100;
      return { ...u, x: Math.round(x * 1e4) - f.x, z: Math.round(z * 1e4) - f.z, order: { type: 'idle' }, state: 'idle', care: {}, needs: u.needs.map(() => toD(100)), path: [], goal: [] }; }));
    g.block();
  }
  pileOf(p) { const e = this.g.num.world.wild; return [this.g.own(p, 'land').stockpile.map((v) => (v - e) / 1e4), [this.world.plots[p].stockpile.x, this.world.plots[p].stockpile.z]]; }
}

test('500 orders to move it, drawn among buildings, nodes, raiders near and far, blows and short waits: moved or refused as the game does and for the same reason, asked first with the same answer', { timeout: 100000 }, (t) => {
  const count = {}, bad = [];
  for (const seed of [1, 2]) {
    const P = Yard.of(seed), g = P.g, W = P.world, [p, q] = P.plots, at = dice(seed * 9), num = (a, b) => (a * 1000 + at((b - a) * 1000 + 1)) / 1000; let last = 0;
    for (let i = 0; i < 250; i++) {
      const what = at(12);
      if (what < 2) { const o = drawnOrder(W, p, at); if (o && ['place', 'station', 'plant'].includes(o.type) && orderTie(W, p, o) > TIE) { P.give(p, o); g.block(); } }
      else if (what < 4) { const e = () => (at(3) ? num(0, 24) : at(2) ? num(-13, -11) : num(35, 37)); P.put(q, p, at(2) ? [[e(), e()]] : []); }
      else if (what === 4 && at(3) === 0) { const s = g.own(p, 'stations')[0]; if (s) { const r = tell(g, p, g.name(q), [[2, s.id, 'x', 0, 1, g.height, 0]], 1000 + i); assert.equal(r.ending, 0, r.text); const mine = W.plots[p].stations.find((x) => P.id(x.id) === s.id); mine.hp = g.own(p, 'stations').find((x) => x.id === s.id)?.hp / 1000 || 0; W._markAttacked(p); g.block(); } }
      else if (what < 9) P.blocks(at(3) ? 1 + at(6) : 20 + at(50));
      const o = { type: 'pile', x: at(20) ? num(1.5, 22.5) : num(0, 24), z: at(20) ? num(1.5, 22.5) : num(0, 24) }, ask = g.plan(p, o), r = P.give(p, o), k = [kind(r.here), kind(r.game)];
      if (k[0] !== k[1]) bad.push([seed, i, J(o), J(r.here), J(r.game)]); if ((ask.ending === 0) !== (r.run.ending === 0) || (ask.ending && ask.text !== r.run.text)) bad.push([seed, i, 'asked first', ask.text, r.run.text]);
      count[k[0]] = (count[k[0]] || 0) + 1; g.block(); const [a, b] = P.pileOf(p); if (J(a) !== J(b)) bad.push([seed, i, 'place', a, b]); last = Math.max(last, r.run.fuel); if (bad.length > 4) break;
    }
    count.fuel = Math.max(count.fuel || 0, last);
  }
  t.diagnostic(J(count)); assert.deepEqual(bad, []); for (const k of ['moved', 'hit', 'near', 'wait', 'part', 'station', 'node', 'bounds']) assert.ok(count[k] >= 3, k + ' ' + J(count));
});

test('what follows it: walkers with a load, raiders on their way and a building on the spot; a move to where it lies is none; a land that stands still waits longer, never less', () => {
  const P = Yard.of(4), g = P.g, [p, q] = P.plots, e = g.num.world.wild; 
  const free = () => { for (let x = 3; x < 22; x += 0.5) for (let z = 3; z < 22; z += 0.5) if (Math.hypot(x - 12, z - 12) > 6 && g.plan(p, { type: 'pile', x, z }).ending === 0) return [x, z]; return null; };
  const [x, z] = free(), us = g.own(p, 'units'), carry = { wood: 3 };
  g.put(p, 'units', us.map((u, i) => ({ ...u, x: e + 20000, z: e + 20000 + 9000 * i, carry: i ? {} : carry, order: { type: i ? 'idle' : 'home' }, needs: u.needs.map(() => toD(100)) })));
  g.put(p, 'stock', { goods: { wood: 50 }, room: 190 }); g.block(); const wood = 50, r = g.build(p, { type: 'pile', x, z }); assert.equal(r.ending, 0, r.text);
  for (let i = 0; i < 30; i++) g.tick(); assert.equal(g.own(p, 'stock').goods.wood, wood + 3, 'brought to the new place');
  assert.equal(g.build(p, { type: 'pile', x, z }).ending, 0, 'where it lies already: no move, no wait'); g.block();
  assert.match(g.build(p, { type: 'pile', x: 12, z: 12 }).text, /was moved \d+ ticks ago/);
  const wall = { shape: 'box', material: 'wood', x, y: 0, z, sx: 1, sy: 1, sz: 1, rot: 0 }; assert.match(g.build(p, { type: 'place', parts: [wall] }).text, /would cover the stockpile/);
  // a raider finds it there and not where it was
  stand(g, q, p, [g.own(q, 'units')[0].id]); g.block(); assert.equal(g.turn(q).ending, 0); for (let i = 0; i < 3; i++) g.tick(); assert.ok(Object.keys(g.own(q, 'units')[0].carry).length); g.put(q, 'units', g.own(q, 'units').map((u) => ({ ...u, x: 200000, z: 200000 + 9000, order: { type: 'idle' }, carry: {} }))); g.block();
  assert.match(g.build(p, { type: 'pile', x: 12, z: 12 }).text, /raided or struck: its stockpile stays for \d+ ticks more/);
  // it stands still for 130 blocks: its ticks are what they were, and so is the wait
  const left = () => Number(/for (\d+) ticks/.exec(g.plan(p, { type: 'pile', x: 12, z: 12 }).text)[1]), was = left(); for (let i = 0; i < 130; i++) { g.block(); g.turn(q); } assert.equal(left(), was);
});

test('raiders that find the goods at the market strike the land as well: its stockpile stays for the same 600 ticks, whoever took the rest back, a turn or an order to trade of its owner', () => {
  for (const by of ['turn', 'trade']) {
    const T = Trading.of(5, 3), g = T.g, [V, A] = T.plots; for (const p of T.plots) g.put(p, 'stock', { goods: p === V ? { gold: 30 } : {}, room: 900 }); g.block();
    assert.equal(g.trade(V, { type: 'offer', give: { gold: 30 }, want: { wood: 1 } }).ending, 0); T.settle([V]); for (let i = 0; i < 3; i++) { g.block(); T.turns([V]); }
    const free = () => { for (let x = 3; x < 22; x++) for (let z = 3; z < 22; z++) if (Math.hypot(x - 12, z - 12) > 6 && g.plan(V, { type: 'pile', x, z }).ending === 0) return { type: 'pile', x, z }; return null; }, spot = free(); assert.ok(spot);
    stand(g, A, V, [g.own(A, 'units')[0].id]); g.block(); T.turns([A]); g.block(); assert.ok((g.read(`${MARKET}/owed/${A}`) || []).length > 0, 'nothing seized');
    g.put(A, 'units', g.own(A, 'units').map((u) => ({ ...u, x: 200000, z: 209000, order: { type: 'idle' }, carry: {} }))); g.block();
    if (by === 'trade') assert.equal(g.trade(V, { type: 'offer', give: { gold: 1 }, want: { wood: 1 } }).ending, 0); T.turns([V]); g.block();
    for (let i = 0; i < 8; i++) { T.turns([V]); g.block(); } assert.match(g.plan(V, spot).text, /raided or struck: its stockpile stays for 5\d\d ticks more/, by);
    // (a tick a block here: the land's clock is put on by what is left)
    const left = Number(/for (\d+) ticks/.exec(g.plan(V, spot).text)[1]), on = (n) => { const t = g.own(V, 'turn'); g.put(V, 'turn', { ...t, rest: [], t: t.t + n }); g.block(); };
    on(left - 1); assert.match(g.plan(V, spot).text, /for 1 ticks more/); on(1); assert.equal(g.plan(V, spot).text || '', '', by);
  }
});
