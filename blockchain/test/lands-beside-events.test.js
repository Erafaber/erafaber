// What the server tells a page while units walk, strike, raid and die, and what the chain's page tells in the same recorded situations (blockchain/CONTRACT.md, "Row 12c3"): the events by kind and content, the
// notices, the ways within a block tick by tick.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SITUATIONS, WORK_SITUATIONS, groundSituation, situation } from '../game/situations.mjs';
import { Mirror } from '../game/page.js';
import { Beside, atHand } from './lands-beside.js';

const count = (l) => { const m = {}; for (const k of l) m[k] = (m[k] || 0) + 1; return m; }, total = (m) => Object.values(m).reduce((n, v) => n + v, 0);
/** What one event says, without the name of a unit, which is another (differences.js "names"); each notice with its player. */
const says = (e, p) => ({ destroyed: () => `${e.plotId} loses a ${e.what} to ${e.byPlotId}`, hit: () => 'hit', join: () => 'join', kill: () => `${e.unitId} of ${e.plotId} dies of ${e.byPlotId ?? e.cause}`, leave: () => 'leave', notice: () => `${p} reads ${e.text.replace(/^(Settler|Guard dog) \w+/, '$1').replace(/\b[A-Z][a-z]+ (?=dropped|is )/, '')}`, raid: () => `${e.toPlotId} raided by ${e.fromPlotId}: ${JSON.stringify(e.items)}`, truce: () => `truce of ${e.plotId} ${e.on}` })[e.kind]();
/** A recorded situation played by both: {here, game}: what the pages of all lands were told, each event of the World once. */
async function told(name, ticks = 700) {
  const s = [...SITUATIONS, ...WORK_SITUATIONS].includes(name) ? situation(name) : groundSituation(name), W = s.world, B = await Beside.of(W), out = { game: [], here: [] };
  for (let t = 0; t < Math.min(s.ticks, ticks); t += 10) {
    for (let k = t; k < t + 10; k++) for (const o of s.orders(W, k)) B.ask(o.plot, o.order ? { order: B.mapped(o.order), t: 'order', unitIds: o.units.map((x) => B.map.get(x) || x) } : o.craft ? { t: 'craft', ...o.craft } : { t: 'equip', unitId: o.equip.unit, weapon: o.equip.weapon });
    B.block(true); for (const p of B.plots) { const e = B.events(p); for (const side of ['game', 'here']) for (const x of e[side]) if (x.kind === 'notice' || p === B.plots[0]) out[side].push(says(x, p)); }
  }
  return { ...out, B };
}
// (which of two fighters strikes first differs where many meet, README.md "Beside the game": guard-raid ends otherwise for one unit)
const FIGHTS = [['gate', 0], ['dying', 0], ['ballista', 1], ['ruin', 0], ['raid-work', 0], ['struck', 0], ['guard-raid', 5]];
for (const [name, most] of FIGHTS) test(`the events of "${name}"${{ ballista: ' (lines: alarm, hits)', 'guard-raid': ' (line: fights)' }[name] || ''}`, async (t) => {
  const { here, game, B } = await told(name), [a, b] = [count(here), count(game)], hits = [a.hit || 0, b.hit || 0]; delete a.hit; delete b.hit;
  const apart = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => (a[k] || 0) !== (b[k] || 0)); t.diagnostic(`${total(b)} events and ${hits[1]} blows in the game, here ${total(a)} and ${hits[0]}; not the same: ${apart.join('; ')}`);
  assert.ok(apart.length <= most, apart.join('; ')); assert.ok(hits[0] <= hits[1] && (hits[1] === 0) === (hits[0] === 0), 'one blow a block for each that was struck'); if (name === 'ballista') assert.ok(hits[0] < hits[1]); if (most > 0) assert.ok(apart.length > 0, 'the line of the list is shown');
  // the counts of every land's player: kills, losses, goods taken and lost
  if (most === 0) for (const p of B.plots) assert.deepEqual(B.side(p).chain.land.stats, B.W.landState(B.W.plots[p].ownerId).stats, `the counts of ${p}`);
});
test('arrows and bolts on their way, and nodes that others keep (lines: shots, wild)', async (t) => {
  for (const name of ['ballista', 'struck', 'abroad']) {
    const s = SITUATIONS.includes(name) ? situation(name) : groundSituation(name), W = s.world, B = await Beside.of(W), n = { game: 0, here: 0, nodes: 0, within: 0 };
    for (let at = 0; at < 500; at += 10) {
      for (let k = at; k < at + 10; k++) for (const o of s.orders(W, k)) B.ask(o.plot, o.order ? { order: B.mapped(o.order), t: 'order', unitIds: o.units.map((x) => B.map.get(x) || x) } : { t: 'equip', unitId: o.equip.unit, weapon: o.equip.weapon });
      const v = B.side(B.plots[0]); v.got = []; B.block(true); for (const m of v.got) if (m.t === 'state') n.game += m.shots.length; v.told.states.forEach((m, i) => { if (m) { n.here += m.shots.length; if (i < 9) n.within += m.shots.length; } });
      for (const [id, x] of v.game.nodes) { const y = v.chain.nodes.get(B.map.get(id) || id); if (y && y.amount !== x.amount) n.nodes++; }
    }
    t.diagnostic(name + ' ' + JSON.stringify(n)); if (name === 'abroad') assert.ok(n.nodes > 0); else assert.ok(n.within > 0 && n.game > 0); if (name === 'ballista') assert.ok(n.here < n.game);
  }
});
test('the ways within a block, tick by tick', async (t) => {
  let ticks = 0, moved = 0;
  for (let seed = 21; seed < 33; seed++) {
    const B = await Beside.of(atHand(seed, 2)), [p] = B.plots, s = B.side(p), o = s.seat.page.world.origin(p), units = s.seat.page.world.units(p);
    B.ask(p, { order: { type: 'move', x: o.x + 4 + (seed % 7), z: o.z + 5 }, t: 'order', unitIds: [units[0].id] }); B.ask(p, { order: { type: 'guard', x: o.x + 18, z: o.z + 9 + (seed % 9) }, t: 'order', unitIds: [units[1].id] });
    const one = new Mirror().take([{ full: true, loot: [], shots: [], t: 'state', units: [...s.chain.units.values()] }]), two = new Mirror().take([{ full: true, loot: [], shots: [], t: 'state', units: [...B.W.dynamicState().units] }]);
    for (let i = 0; i < 6 && !B.parted(); i++) { s.got = []; B.block(true); if (B.parted()) break; const states = s.got.filter((m) => m.t === 'state'); assert.equal(states.length, 10); assert.equal(s.told.states.length, 10); states.forEach((m, k) => { two.take([m]); one.take([s.told.states[k]]); ticks++; for (const [id, u] of one.units) { const v = two.units.get(id); assert.ok(Math.abs(u.x - v.x) <= 0.03 && Math.abs(u.z - v.z) <= 0.03, `${seed} block ${i} tick ${k}: ${id} at ${u.x}, ${u.z}, in the game ${v.x}, ${v.z}`); if (u.x !== units.find((w) => w.id === id)?.x) moved++; } }); }
  }
  t.diagnostic(`${ticks} ticks, ${moved} places of units on their way`); assert.ok(ticks > 400 && moved > 400);
});
