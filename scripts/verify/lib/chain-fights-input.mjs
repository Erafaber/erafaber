// What chain-fights.mjs gives lib/chain-fights-probe.mjs, in Node and in Chromium's workers: plain data, built in Node from the
// old game's recordings (blockchain/test/tape.js, through blockchain/game/situations.mjs) and the programs' texts. No code of the game goes to a browser.
//
//   fightsInputs() -> {texts, war, busy, situations, crowds}
//   texts       the programs by name, each blockchain/game/<name>.era (LAND_TEXTS of lands-record.mjs)
//   war         the input of the recorded scenario (blockchain/test/lands-record.mjs warInput)
//   busy        what the game does in the situation `busy`: {kills}
//   situations  {name: {plots, setup, ticks, orders, kills, broken, seized, end}}: a fight of two lands in the real game, those two alone
//               kept. orders[tick]: [{plot, units?, order?, craft?, equip?, ok}], ok: whether the game took it; kills: [unit, killer's plot, tick];
//               broken: [plot, "part" or "station", id, tick]; seized: [taker, giver, goods, tick]; end[plot]: {units, stock, stations, parts} at
//               the last tick (units: those alive; stations and parts: health by id)
//   crowds      {3, 10, 12}: the setup of 24 lands of that many settlers (situations.mjs crowd), every need full
import fs from 'node:fs';
import { situation, setupOf, crowd, eraOrder } from '../../../blockchain/game/situations.mjs';
import { refusal } from '../../../blockchain/test/tape.js';
import { toD } from '../../../blockchain/game/numbers.mjs';
import { warInput } from '../../../blockchain/test/lands-record.mjs';

const text = (name) => fs.readFileSync(new URL(`../../../blockchain/game/${name}.era`, import.meta.url), 'utf8');
/** The situations of two lands that fight, and those lands (blockchain/game/situations.mjs). */
const PAIRS = { gate: [8, 9], dying: [16, 17], ballista: [6, 7], ruin: [13, 14], 'guard-raid': [2, 7], 'raid-work': [13, 14] };
const clean = (bag) => Object.fromEntries(Object.entries(bag).filter(([, v]) => v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)));

/** A situation played in the real game to its end. plots: the lands kept (absent: all). */
function played(name, plots = null) {
  const s = situation(name), W = s.world, all = setupOf(W, s.owners, 1, undefined, { work: true });
  const setup = plots === null ? all : { ...all, owners: all.owners.map((o, p) => (plots.includes(p) ? o : '')) };
  const out = { plots, setup, ticks: s.ticks, orders: {}, kills: [], broken: [], seized: [], end: {} };
  W.on('event', (e) => {
    if (e.kind === 'kill') out.kills.push([e.unitId, e.byPlotId, W.tickCount]);
    if (e.kind === 'raid') out.seized.push([e.fromPlotId, e.toPlotId, clean(e.items), W.tickCount]);
  });
  const stands = () => new Map(W.plots.flatMap((p) => [...p.parts.map((x) => [x.id, [p.id, 'part']]), ...p.stations.map((x) => [x.id, [p.id, 'station']])]));
  let before = stands();
  for (let t = 0; t < s.ticks; t++) {
    const list = s.orders(W, t).map((o) => {
      const owner = W.plots[o.plot].ownerId;
      let ok = true;
      try { if (o.craft) W.craft(owner, o.craft.recipe, o.craft.times); else if (o.equip) W.equipUnit(owner, o.equip.unit, o.equip.weapon); else W.orderUnits(owner, o.units, o.order); } catch (e) { refusal(e); ok = false; }
      return { plot: o.plot, ok, ...(o.craft ? { craft: o.craft } : o.equip ? { equip: o.equip } : { units: o.units, order: eraOrder(o.order) }) };
    }).filter((o) => plots === null || plots.includes(o.plot));
    if (list.length && t % 10 !== 0) throw new Error(`${name}: an order at tick ${t} is not at a block's border`);
    if (list.length) out.orders[t] = list;
    W.tick(1);
    const now = stands();
    for (const [id, [p, what]] of before) if (!now.has(id)) out.broken.push([p, what, id, W.tickCount]);
    before = now;
  }
  for (const p of plots || []) {
    const hp = (l) => Object.fromEntries(l.map((x) => [x.id, Math.round(x.hp * 1000)]));
    out.end[p] = { units: [...W.units.values()].filter((u) => u.plotId === p).map((u) => u.id).sort(), stock: clean([...W.players.values()].find((x) => x.plotId === p).stock), stations: hp(W.plots[p].stations), parts: hp(W.plots[p].parts) };
  }
  return out;
}

export function fightsInputs() {
  const crowds = {};
  for (const n of [3, 10, 12]) {
    const c = crowd(n, { work: true }), x = setupOf(c.world, c.owners, 1, undefined, { work: true });
    crowds[n] = { ...x, units: x.units.map((u) => u.map((v, i) => (i === 9 ? v.map(() => toD(100)) : v))) };
  }
  return {
    texts: { build: text('build'), claims: text('claims'), land: text('land'), market: text('market'), plans: text('plans'), wild: text('wild'), works: text('works'), world: text('world') }, war: warInput().given, busy: { kills: played('busy').kills },
    situations: Object.fromEntries(Object.entries(PAIRS).map(([name, plots]) => [name, played(name, plots)])), crowds,
  };
}
