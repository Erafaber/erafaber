// What chain-lands.mjs gives lib/chain-lands-probe.mjs, in Node and in Chromium's workers: plain data, built in Node from the
// real game (sim/, through blockchain/game/situations.mjs) and the programs' texts. No code of the game goes to a browser.
//
//   landsInputs() -> {texts, old, recorded, war, day, crowd, quiet, track, fight}
//   texts      the programs by name, each blockchain/game/<name>.era (LAND_TEXTS of lands-record.mjs)
//   old        land, world and wild as commit OLD has them, the one before delivery chain-needs (no land built then)
//   recorded   the input of the recorded scenario (blockchain/test/lands-record.mjs landsInput)
//   war        the input of the recorded war (lands-record.mjs warInput)
//   day        {setup, base, orders, ref, ticks}: a working day of 24 lands. orders[tick]: [{plot, units?, order?, craft?, equip?, ok}],
//              each after that tick, ok: whether the game took it. ref[tick / 10][plot]: what the game holds after the tick and its
//              crafts and weapons, before its orders to units: {units, stock, room, nodes}
//              ticks[tick]: {unit: [x, z, needs, how they change with the next tick (0 at rest, 1 at work, 2 asleep on the ground, 3 in a bed), state, does it look after
//              a need?, how they would have changed but for the orders given after this tick]}
//   crowd      the setup of 24 lands of 10 settlers (situations.mjs crowd)
//   quiet      a land of 12 and two of 3 (chain-lands-needs-probe.mjs QUIET), needs full but one's hunger, which comes due after QUIET.hunger turns of ten ticks
//   track      {setup, orders: [{tick, plot, units, order}]}: the situation `hunger`; fight: two lands of 5 armed, some weak (TRACK)
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { situation, setupOf, crowd, eraOrder, LANDS, NUM } from '../../../blockchain/game/situations.mjs';
import { countDown, toD } from '../../../blockchain/game/numbers.mjs';
import { landsInput, warInput } from '../../../blockchain/test/lands-record.mjs';
import { storageCap, NEEDS } from '../../../sim/rules.js';
import { plotOrigin } from '../../../sim/config.js';
import { TICK_DT } from '../../../sim/world.js';
import { QUIET, TRACK } from './chain-lands-needs-probe.mjs';

const text = (name) => fs.readFileSync(new URL(`../../../blockchain/game/${name}.era`, import.meta.url), 'utf8');
export const OLD = '650a458';   // the commit before delivery chain-needs
const before = (name) => execFileSync('git', ['show', `${OLD}:blockchain/game/${name}.era`], { cwd: new URL('../../..', import.meta.url), encoding: 'utf8', maxBuffer: 1 << 26 });
const NEED = ['hunger', 'thirst', 'energy'], D = NUM.scale.pos;
export const DAY_TICKS = 400, TURN = 10;
const CRAFTS = 13;   // the land of the situation `craft` that has stations and orders of its own
const NEAR_ZERO = { 1: ['hunger', 0.4], 3: ['thirst', 1.3], 4: ['energy', 0.9], 9: ['hunger', 0.6], 10: ['thirst', 0.8], 16: ['energy', 0.5] };
const SECOND = [6, 15, 17];   // the lands that work at the second nearest nodes: day()
const NEEDS_WORK = ['harvesting', 'hauling', 'fighting'];   // sim/needs.js WORK_STATES, which it does not export: chain.world/num need.work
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
    // and some nearly at zero: there a need is so small that the last digit of what it falls by shows (at 80 it is rounded away)
    if (NEAR_ZERO[p]) of(p)[2].needs[NEAR_ZERO[p][0]] = NEAR_ZERO[p][1];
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
  const orders = {}, ref = [], ticks = [], seen = new Set();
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
    const how = () => new Map([...W.units.values()].map((u) => [u.id, u._care && (u._care.kind === 'collapse' || u._care.kind === 'sleep' && u._care.acting) ? (u._care.bedId ? 3 : 2) : NEEDS_WORK.includes(u.state) ? 1 : 0])), was = how();
    const give = (o) => {
      const owner = W.plots[o.plot].ownerId;
      try { if (o.craft) W.craft(owner, o.craft.recipe, o.craft.times); else if (o.equip) W.equipUnit(owner, o.equip.unit, o.equip.weapon); else W.orderUnits(owner, o.units, o.order); return true; } catch { return false; }
    };
    const now = list.filter((o) => !o.units).map((o) => ({ ...o, ok: give(o) }));
    if (t % TURN === 0) look();
    const later = list.filter((o) => o.units).map((o) => ({ plot: o.plot, units: o.units, order: eraOrder(o.order), ok: give(o) }));
    if (list.length) orders[t] = [...now, ...later];
    const next = how();
    ticks.push(Object.fromEntries([...W.units.values()].map((u) => [u.id, [u.x * D, u.z * D, NEED.filter((k) => k in u.needs).map((k) => u.needs[k]), next.get(u.id), u.state, !!u._care, was.get(u.id)]])));
  }
  return { setup, base, orders, ref, ticks, seen: [...seen].sort() };
}

/** The setup of `n` settlers a land, the plots of `some` alone held; change(row, i): each unit's row (situations.mjs setupOf), i its place in its land. */
function few(n, some, change) {
  const c = crowd(n, { work: true }), s = setupOf(c.world, c.owners, 1, undefined, { work: true }), at = {};
  for (const u of s.units) { at[u[3]] = (at[u[3]] ?? -1) + 1; if (some.includes(u[3])) change(u, at[u[3]]); }
  return { ...s, owners: s.owners.map((o, p) => (some.includes(p) ? o : '')), units: s.units.filter((u) => some.includes(u[3])) };
}
const FULL = [100, 100, 100].map(toD);
function quiet() {
  const fall = NEEDS.hunger.decayPerS * TICK_DT;
  const s = few(12, [QUIET.V, QUIET.W, QUIET.A], (u, i) => { u[7] = 2; u[8] = toD(100); u[9] = [...FULL]; if (u[3] === QUIET.V && i === 5) u[9][0] = toD(NEEDS.hunger.seekAt + (QUIET.hunger * TURN - 4) * fall); }), first = new Map();
  return { ...s, units: s.units.filter((u) => { const n = (first.get(u[3]) || 0) + 1; first.set(u[3], n); return u[3] === QUIET.V || n <= 3; }) };
}
function track() {
  const s = situation('hunger'), W = s.world, setup = setupOf(W, s.owners, 1, undefined, { work: true }), plots = [6, 7, 8, 9], orders = [];
  for (let t = 0; t < TRACK.blocks * TURN; t++) {
    for (const o of s.orders(W, t)) if (plots.includes(o.plot) && o.units) { const f = (p, v) => v - (p * NUM.world.step); const order = eraOrder(o.order); orders.push({ tick: t, plot: o.plot, units: o.units, order: 'x' in order ? { ...order, x: f(o.plot % 5, order.x), z: f(Math.floor(o.plot / 5), order.z) } : order }); }
    if (t < 210) W.tick(1);   // the last of its orders is at tick 200: what comes later asks for nothing of the game
  }
  return { setup: { ...setup, owners: setup.owners.map((o, p) => (plots.includes(p) ? o : '')) }, orders };
}
const fight = () => few(5, [TRACK.V, TRACK.A], (u, i) => { u[7] = 2; u[8] = toD(i === 2 ? 2 : 8 + 14 * i); u[9] = [90, 90, i === 1 ? 0.4 : 90].map(toD); });

export function landsInputs() {
  const { given } = landsInput(), c = crowd(10, { work: true });
  return {
    texts: { build: text('build'), claims: text('claims'), land: text('land'), market: text('market'), plans: text('plans'), wild: text('wild'), works: text('works'), world: text('world') }, old: { land: before('land'), world: before('world'), wild: before('wild') },
    recorded: given, war: warInput().given, day: day(), crowd: setupOf(c.world, c.owners, 1, undefined, { work: true }), quiet: quiet(), track: track(), fight: fight(),
  };
}
