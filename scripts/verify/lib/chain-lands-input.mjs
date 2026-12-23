// What chain-lands.mjs gives lib/chain-lands-probe.mjs, in Node and in Chromium's workers: plain data, built in Node from the
// real game (sim/, through blockchain/game/situations.mjs) and the programs' texts. No code of the game goes to a browser.
//
//   landsInputs() -> {texts, recorded, day, crowd}
//   texts      {land, world, wild}: land.era, world.era and wild.era
//   recorded   the input of the recorded scenario (blockchain/test/lands-record.mjs landsInput)
//   day        {setup, base, orders, ref}: a working day of 24 lands. orders[tick]: [{plot, units?, order?, craft?, equip?, ok}],
//              each after that tick, ok: whether the game took it. ref[tick / 10][plot]: what the game holds after the tick and its
//              crafts and weapons, before its orders to units: {units, stock, room, nodes}
//   crowd      the setup of 24 lands of 10 settlers (situations.mjs crowd)
import fs from 'node:fs';
import { situation, setupOf, crowd, eraOrder, LANDS, NUM } from '../../../blockchain/game/situations.mjs';
import { countDown } from '../../../blockchain/game/numbers.mjs';
import { landsInput } from '../../../blockchain/test/lands-record.mjs';
import { storageCap, NEEDS } from '../../../sim/rules.js';
import { plotOrigin } from '../../../sim/config.js';

const text = (name) => fs.readFileSync(new URL(`../../../blockchain/game/${name}.era`, import.meta.url), 'utf8');
const NEED = ['hunger', 'thirst', 'energy'], D = NUM.scale.pos;
export const DAY_TICKS = 400, TURN = 10;
const CRAFTS = 13;   // the land of the situation `craft` that has stations and orders of its own
const SECOND = [6, 15, 17];   // the lands that work at the second nearest nodes: day()
const clean = (bag) => Object.fromEntries(Object.entries(bag).filter(([, v]) => v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)));

/** The nearest node of a kind to a land's stockpile with goods left, on its own ground (skip: the one after). */
function nearest(W, plot, kind, skip = 0) {
  const sp = W._stockpileWorld(plot), d = (n) => (n.x - sp.x) ** 2 + (n.z - sp.z) ** 2;
  return [...W.nodes.values()].filter((n) => n.plotId === plot && n.type === kind && n.amount > 0).sort((a, b) => d(a) - d(b) || Number(a.id.slice(1)) - Number(b.id.slice(1)))[skip];
}

/**
 * The day: the world of `craft`, every land's settlers at work, some hungry, thirsty or tired, some called home and sent across their land.
 * Three lands (SECOND) work at the second nearest nodes: at the nearest they part from the game for the two causes of blockchain/game/README.md
 * "Beside the game" (measured tick by tick): 6 (tick 195) and 15 (208) take another path to the same goal, 17 (307) stands within the
 * position's rounding of the stockpile's reach. In 6 and 17 row 9's programs part at the same tick and place. So no land may part here.
 */
function day() {
  const s = situation('craft'), W = s.world, of = (p) => [...W.units.values()].filter((u) => u.plotId === p);
  for (const p of LANDS) {
    const need = NEED[p % 3], u = of(p)[p % 2];
    u.needs[need] = NEEDS[need].seekAt + 0.5;   // it looks after itself some seconds into the day
  }
  // the game's limit of 16 path searches a tick is one of all lands together; a land as a program has its own: lifted here, as
  // blockchain/test/game-lockstep.js does
  const paths = W._processPaths;
  W._processPaths = function () { do paths.call(this); while (this._pathQueue.length); };
  const setup = setupOf(W, s.owners, 1, undefined, { work: true }), base = setup.tick;
  const given = (t) => {
    const out = [...s.orders(W, t)];
    for (const plot of LANDS) {
      const us = of(plot);
      if (t === 0 && plot !== CRAFTS) ['tree', 'rock', 'bush'].forEach((k, i) => { const n = nearest(W, plot, k, SECOND.includes(plot) ? 1 : 0); if (us[i] && n) out.push({ plot, units: [us[i].id], order: { type: 'gather', nodeId: n.id } }); });
      if (t === 150 && plot % 2 === 0 && us[0]) out.push({ plot, units: [us[0].id], order: { type: 'home' } });
      if (t === 200 && plot % 3 === 0 && us[1]) { const o = plotOrigin(plot); out.push({ plot, units: [us[1].id], order: { type: 'move', x: o.x + 4, z: o.z + 20 } }); }
    }
    return out;
  };
  const orders = {}, ref = [], seen = new Set();
  const look = () => {
    const at = {};
    for (const plot of LANDS) {
      const pl = [...W.players.values()].find((x) => x.plotId === plot);
      at[plot] = {
        units: Object.fromEntries(of(plot).map((u) => [u.id, [Math.round(u.x * D), Math.round(u.z * D), u.hp, NEED.filter((k) => k in u.needs).map((k) => u.needs[k]), clean(u.carry), u._care ? u._care.kind : null, u.state, u.weapon || null, u.order.type]])),
        stock: clean(pl.stock), room: storageCap(W.plots[plot].stations),
      };
    }
    // goods left, and the tick a node run out grows again
    at.nodes = Object.fromEntries([...W.nodes.values()].map((n) => { const left = W.regrow.get(n.id); return [n.id, [n.amount, left === undefined ? 0 : W.tickCount + countDown(left)]]; }));
    ref.push(at);
  };
  for (let t = 0; t <= DAY_TICKS; t++) {
    if (t > 0) W.tick(1);
    for (const u of W.units.values()) { seen.add(u.state); if (u._care) seen.add('care ' + u._care.kind); }
    const list = given(t);
    if (list.length && t % TURN !== 0) throw new Error('an order of the day at tick ' + t + ' is not at a block\'s border');
    const give = (o) => {
      const owner = W.plots[o.plot].ownerId;
      try { if (o.craft) W.craft(owner, o.craft.recipe, o.craft.times); else if (o.equip) W.equipUnit(owner, o.equip.unit, o.equip.weapon); else W.orderUnits(owner, o.units, o.order); return true; } catch { return false; }
    };
    const now = list.filter((o) => !o.units).map((o) => ({ ...o, ok: give(o) }));
    if (t % TURN === 0) look();
    const later = list.filter((o) => o.units).map((o) => ({ plot: o.plot, units: o.units, order: eraOrder(o.order), ok: give(o) }));
    if (list.length) orders[t] = [...now, ...later];
  }
  return { setup, base, orders, ref, seen: [...seen].sort() };
}

export function landsInputs() {
  const { given } = landsInput(), c = crowd(10, { work: true });
  return { texts: { land: text('land'), world: text('world'), wild: text('wild') }, recorded: given, day: day(), crowd: setupOf(c.world, c.owners, 1, undefined, { work: true }) };
}
