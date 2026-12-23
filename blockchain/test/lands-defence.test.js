// The defence of a land (blockchain/game/land.era): its armed settlers, its dog and its ballista against a unit of another land that stands on
// its ground, beside the real game at every tick: where each unit is, what it does, every shot in the air and every blow, in its tick.
// Who stands there comes from another land, which is row 9d: land.era's foes() gives none. Here it reads them from a key the test writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { situation, setupOf, eraOrder } from '../game/situations.mjs';
import { Lands } from '../game/lands.js';
import { doubleOf, frameOf } from '../game/load.js';
import { canon } from '../src/canon.js';
import { plotOrigin } from '../../sim/config.js';
import { scaled } from './game-lockstep.js';

const text = (name) => fs.readFileSync(new URL(`../game/${name}.era`, import.meta.url), 'utf8');
const NONE = 'fn foes(w) { return []; }', KEPT = 'fn foes(w) { if exists(part(w, "foes")) { return read(part(w, "foes")); } return []; }';

test('settlers with bow and crossbow, a dog and a ballista defend their land as the game\'s do, behind walls too', { timeout: 60000 }, () => {
  const land = text('land');
  assert.equal(land.split(NONE).length, 2, 'the one place where a land learns who stands on it');
  const s = situation('ballista'), W = s.world, A = 6, owner = W.plots[A].ownerId, stock = W.players.get(owner).stock, o = plotOrigin(A);
  const at = (x, z) => ({ x: o.x + x, z: o.z + z }), mine = () => [...W.units.values()].filter((u) => u.plotId === A), ids = mine().filter((u) => u.kind === 'settler').map((u) => u.id);
  Object.assign(stock, { food: 100, plank: 20, rope: 10, iron: 10, bow: 1, crossbow: 1 });
  W.recruit(owner, 'animal', { x: 10, z: 20 });
  W.equipUnit(owner, ids[0], 'bow'); W.equipUnit(owner, ids[1], 'crossbow');
  // the foe: a settler of the land east, unarmed, that stands where it is put, never strikes back and never dies
  const foe = [...W.units.values()].find((u) => u.plotId === A + 1);
  const g = new Lands({ land: land.replace(NONE, KEPT), world: text('world') });
  assert.equal(g.setup(setupOf(W, s.owners, 1, undefined, { work: true })).ending, 0);
  const f = frameOf(g.num, A), key = g.name(A) + '/foes', seen = new Set(), blows = { game: 0, land: 0 };
  const home = { x: foe.x, z: foe.z };
  let place = null, hits = [];
  const put = (p) => { place = p; g.state.apply([[key, p === null ? null : canon([{ id: foe.id, kind: 'settler', x: scaled(p.x) - f.x, z: scaled(p.z) - f.z }])]]); };
  W.on('event', (e) => { if (e.kind === 'hit') hits.push(e.amount); });
  const order = (units, x) => { W.orderUnits(owner, units, x); assert.equal(g.order(A, units, eraOrder(x)).ending, 0); };
  for (let t = 0; t <= 600; t++) {
    if (t === 0) { put(at(12, 16)); order([ids[0]], { type: 'guard', ...at(12, 20) }); }
    if (t === 150) put(at(20.5, 14)); // behind the wall the ballista stands before
    if (t === 300) put(at(3, 3));
    if (t === 450) put(null);
    Object.assign(foe, place || home, { hp: 60, _retId: null, _retT: 0, _goal: null, _path: null });
    hits = [];
    W.tick(1);
    const r = (g.height++, g.turn(A));
    assert.equal(r.ending, 0, r.text);
    assert.deepEqual(r.result.hits.map((h) => doubleOf(h.damage)), hits, 'tick ' + t + ': the blows');
    blows.game += hits.length; blows.land += r.result.hits.length;
    const units = new Map(g.unitsOf(A).map((u) => [u.id, u]));
    for (const u of mine()) {
      const e = units.get(u.id);
      seen.add(u.kind + ' ' + u.state);
      assert.ok(Math.hypot(e.x - scaled(u.x), e.z - scaled(u.z)) <= 100, `tick ${t}: ${u.kind} ${u.id} at ${e.x},${e.z}, the game ${scaled(u.x)},${scaled(u.z)}`);
      assert.deepEqual([e.s, e.o.t, doubleOf(e.hp)], [u.state, u.order.type, u.hp], `tick ${t}: ${u.kind} ${u.id}`);
    }
    const shots = g.own(A, 'shots') || [];
    assert.deepEqual(shots.map((x) => x.by), W.shots.map((x) => x._from), 'tick ' + t + ': the shots in the air');
  }
  assert.ok(blows.land > 20, 'blows: ' + blows.land);
  for (const x of ['settler fighting', 'settler guarding', 'animal fighting', 'animal walking', 'ballista fighting']) assert.ok(seen.has(x), x + ' of ' + [...seen]);
});
