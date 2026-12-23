// What chain-grounds.mjs gives lib/chain-grounds-probe.mjs, in Node and in Chromium's workers: plain data, built in Node from the
// real game (sim/, through blockchain/game/situations.mjs) and the programs' texts. No code of the game goes to a browser.
//
//   groundsInputs() -> {texts, wide, situations, crowd, vein, busy}
//   texts       {land, world, wild}: land.era, world.era and wild.era
//   wide        {setup, orders: [{plot, units, order}]}: 24 lands of 3 settlers, all with iron tools and full needs, each beside a node of another keeper's
//   situations  {name: {lands, setup, ticks, orders, truce, brought, stock}}: a made situation of row 9e played in the real game, the plots `lands`
//               alone held in the setup. orders[tick]: [{plot, units, order}]; brought[unit]: [[goods, tick], ...], each load it put down;
//               stock[plot]: the goods at the last tick; truce: {plot, from: tick} or null: whose participant stops, and when
//   crowd       the setup of 24 lands of 3 settlers, every need full, iron tools in every stock
//   vein        {setup, orders}: as `wide`, every settler at one vein of the crater that holds two items
//   busy        the setup of the situation `busy`, 24 lands, whose trees and bushes grow again after REGROW ticks
import fs from 'node:fs';
import { groundSituation, situation, setupOf, eraOrder } from '../../../blockchain/game/situations.mjs';
import { regionOf } from '../../../blockchain/game/load.js';
import { toD } from '../../../blockchain/game/numbers.mjs';
import { crowdInput } from '../../../blockchain/test/lands-war.js';
import { abroadInput } from '../../../blockchain/test/lands-grounds.js';
import { TURN, TRUCE } from './chain-grounds-probe.mjs';

const text = (name) => fs.readFileSync(new URL(`../../../blockchain/game/${name}.era`, import.meta.url), 'utf8');
const REGROW = 151, FEW = 5;   // ticks; the most a node holds in `wide`
const clean = (bag) => Object.fromEntries(Object.entries(bag).filter(([, v]) => v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)));

/** A made situation played in the real game to its end, in truce as the lands are: TRUCE blocks after the participant's last turn. */
function played(name) {
  const s = groundSituation(name), W = s.world, all = setupOf(W, s.owners, 1, undefined, { work: true });
  const setup = { ...all, owners: all.owners.map((o, p) => (s.lands.includes(p) ? o : '')), units: all.units.filter((u) => s.lands.includes(u[3])) };
  const out = { lands: s.lands, setup, ticks: s.ticks, truce: s.truce || null, orders: {}, brought: {}, stock: {} }, held = new Map();
  for (let t = 0; t < s.ticks; t++) {
    const list = s.orders(W, t);
    if (list.length && t % TURN !== 0) throw new Error(`${name}: an order at tick ${t} is not at a block's border`);
    if (list.length) out.orders[t] = list.map((o) => ({ plot: o.plot, units: o.units, order: eraOrder(o.order, W) }));
    for (const o of list) W.orderUnits(W.plots[o.plot].ownerId, o.units, o.order);
    if (s.truce && t === s.truce.from + (TRUCE - 1) * TURN) { const p = W.players.get(W.plots[s.truce.plot].ownerId); W.setOnline(p.id, false); p.offlineAt = -1e6; }
    W.tick(1);
    for (const u of W.units.values()) if (s.lands.includes(u.plotId)) {
      const was = held.get(u.id) || {}, now = clean(u.carry);
      if (Object.keys(was).length && !Object.keys(now).length) (out.brought[u.id] ||= []).push([was, t + 1]);
      held.set(u.id, now);
    }
  }
  for (const p of s.lands) out.stock[p] = clean([...W.players.values()].find((x) => x.plotId === p).stock);
  return out;
}

/**
 * Every settler of `crowd` beside a node of its own that somebody else keeps, on a neighbour's side: the first of each land on another land's ground; of the
 * lands round the crater the second in the crater and the third in the wild nearest it, of the others on another's ground and in the wild another land keeps.
 */
function abroad(crowd) {
  const { crater } = crowd.num.world, at = (p) => [p % 5, Math.floor(p / 5)], beside = (p, q) => p !== q && at(p).every((v, i) => Math.abs(v - at(q)[i]) <= 1);
  const near = (r) => regionOf(crowd.num, r[3], r[4]), taken = new Set(), count = new Map(), orders = [];
  const units = crowd.units.map((u) => {
    const p = u[3], i = count.get(p) || 0, round = beside(p, crater);
    count.set(p, i + 1);
    const own = i < 2, nobody = round && i > 0;
    const r = crowd.rs.find((n) => { const q = near(n); return !taken.has(n[0]) && n[5] > 0 && crowd.num.nt[n[2]].g && beside(p, q) && (q === crater) === nobody && (n[7] === q) === own; });
    if (!r) throw new Error(`no node for settler ${i} of land ${p}`);
    taken.add(r[0]);
    orders.push({ plot: p, units: [u[0]], order: { type: 'gather', nodeId: r[0], plotId: near(r) } });
    const v = [...u];
    v[4] = r[3] + 13000; v[5] = r[4]; v[7] = 0;
    return v;
  });
  return { setup: { ...crowd, units, rs: crowd.rs.map((n) => (n[5] > FEW ? [...n.slice(0, 5), FEW, ...n.slice(6)] : n)) }, orders };
}

export function groundsInputs() {
  const s = situation('busy'), all = setupOf(s.world, s.owners, 1, undefined, { work: true }), full = [toD(100), toD(100), toD(100)], three = crowdInput(3);
  const crowd = { ...three, stock: three.stock.map((q) => ({ ...q, iron_tools: 1 })), units: three.units.map((u) => u.map((v, i) => (i === 9 ? full : i === 10 ? {} : v))) };
  const nt = Object.fromEntries(Object.entries(all.num.nt).map(([k, n]) => [k, n.rg > 0 ? { ...n, rg: REGROW } : n]));
  return {
    texts: { land: text('land'), world: text('world'), wild: text('wild') },
    wide: abroad(crowd),
    situations: Object.fromEntries(['wilds', 'crater', 'last', 'truce'].map((name) => [name, played(name)])),
    crowd,
    vein: abroadInput(3, { at: () => [12], kind: 'gold_vein', few: 2 }),
    busy: { ...all, num: { ...all.num, nt } },
  };
}
