// What a land under attack and one that attacks use, and a message by what it does: for measure-lands.mjs (MEASURE.md, "Lands at war"). In the box, fuel
// alone. Node only: the Worlds are those of the tests (test/lands-war.js besieged, which reads the game).
import { TEXTS, besieged, sent, tell, walls } from '../test/lands-war.js';
import { canon } from '../src/canon.js';
import { LAND_INBOX, WILD, WILD_INBOX } from './lands.js';
import { toD } from './numbers.mjs';

const ids = (g, p) => g.own(p, 'units').map((u) => u.id);
/** The settlers' health: far more than blows take in the blocks measured, so that the fight stays as large as it began. */
const HEALTH = 1000000;

/**
 * case: {foes: how many lands attack one, n: settlers of each land, walled, blocks} -> {attacked, attacker: {fuel, ticks} of every turn, mail: {count, fuel} of every
 * block, heard: messages that reached the land and did not end well}: past the places of its inbox (lands.js LAND_INBOX) they are refused and said again. A third of the attackers' settlers strike walls when there are some, the rest settlers.
 */
export function siegeCase({ foes, n, walled = false, blocks = 20 }) {
  const V = 6, plots = Array.from({ length: 25 }, (_, p) => p).filter((p) => p !== 12 && p !== V).slice(0, foes), { g } = besieged({ n, V, some: [V, ...plots], parts: walled ? walls(6000, 6000, (k) => (k * 37000) % 360000, 9300) : [] });
  for (const p of [V, ...plots]) g.put(p, 'units', g.own(p, 'units').map((u) => ({ ...u, hp: toD(HEALTH) })));
  g.block();
  const theirs = ids(g, V), out = { attacked: { fuel: [], ticks: [] }, attacker: { fuel: [], ticks: [] }, mail: { count: [], fuel: [] }, heard: 0 };
  for (const p of plots) ids(g, p).forEach((id, i) => sent(g, p, [id], { type: 'attack', target: walled && i % 3 === 0 ? { kind: 'part', id: 'p' + (1000000 + ((p * 41 + i * 17) % 600)), plotId: V } : { kind: 'unit', id: theirs[(p + i) % n], plotId: V } }));
  ids(g, V).forEach((id, i) => sent(g, V, [id], { type: 'attack', target: { kind: 'unit', id: ids(g, plots[i % foes])[i % n], plotId: plots[i % foes] } }));
  for (let b = 0; b < blocks; b++) {
    g.block();
    const mine = g.applied.filter((m) => m.to === g.name(V));
    out.mail.count.push(mine.length); out.mail.fuel.push(mine.reduce((k, m) => k + m.fuel, 0)); out.heard += mine.filter((m) => m.ending !== 0).length;
    for (const p of [V, ...plots]) {
      const r = g.turn(p), to = p === V ? out.attacked : out.attacker;
      if (r.ending !== 0) throw new Error(`land ${p}: ${r.text} (line ${r.line})`);
      to.fuel.push(r.fuel); to.ticks.push(r.result.ticks);
    }
  }
  return out;
}

/** The fuel of one message to a land of 12 settlers, 600 walls and 37 stations, by its effects: [[what, fuel], ...]. */
export function messageCases() {
  const parts = walls(6000, 6000, (k) => (k * 37000) % 360000, 9300);
  const stations = Array.from({ length: 37 }, (_, i) => ['s' + (90000 + i), i < 20 ? 'bed' : i < 24 ? 'campfire' : i < 28 ? 'well' : i < 33 ? 'crate' : 'spike_trap', 140000 + (i % 10) * 20000, 140000 + Math.floor(i / 10) * 50000, 0, 60000]);
  const { g, V } = besieged({ n: 12, some: [6, 7], parts, stations, texts: TEXTS, at: () => null }), us = ids(g, V), by = ids(g, 7)[0], name = g.name(V) + '/', h = g.height, kept = g.pairs(V), out = [];
  const goods = Object.fromEntries(Object.keys(g.num.mat).map((k) => [k, 30]));
  const heap = (i) => ({ goods: { bow: 1, food: 3, wood: 3 }, id: 'u' + (200000 + i), until: 1e6, x: 240000, z: 240000 });
  let number = 1;
  const say = (what, effects, { from = g.name(7), full = false, more = 0 } = {}) => {
    if (full) { g.put(V, 'stock', { goods, room: 900 }); g.put(V, 'loot', Array.from({ length: 24 }, (_, i) => heap(i))); }
    const fuel = [];
    for (let i = 0; i <= more; i++) {
      g.height++;
      const r = tell(g, V, from, i ? [] : effects, number++);
      if (r.ending !== 0) throw new Error(what + ': ' + r.text);
      fuel.push(r.fuel);
      if (g.own(V, 'due') === null) break;
    }
    if (g.own(V, 'due') !== null) throw new Error(what + ': not done');
    out.push([what, fuel]);
    // the land as it was
    const now = new Set(g.pairs(V).map(([k]) => k));
    for (const [k] of kept) now.delete(k);
    g.state.apply([...[...now].map((k) => [name + k, null]), ...kept.map(([k, v]) => [name + k, v])]);
  };
  const blow = (id, times = 1) => [0, id, by, 2, times, h, 0], part = (i, times) => [1, parts[i][0], by, 4, times, h, i];
  say('of a program that is no land', [blow(us[0])], { from: g.owners.get(7) + '.x' });
  say('nothing', []);
  say('a blow', [blow(us[0])]); say('12 blows, each at another settler', us.map((id) => blow(id))); say('a settler killed, 24 heaps there', [blow(us[0], 9)], { full: true });
  say('a wall hit', [part(1, 1)]); say('a wall broken', [part(1, 90000)], { more: 20 }); say('a station hit', [[2, 's90030', by, 2, 1, h, 0]]); say('a bed broken', [[2, 's90000', by, 4, 900, h, 0]], { more: 20 });
  say('a seizure', [[3, '', by, 10, 1, h, 0]]); say('4 seizures, all kinds of goods in stock', [0, 1, 2, 3].map((i) => [3, '', 'u' + (i + 1), 10, 1, h, 0]), { full: true }); say('goods of a heap, 24 there', [[4, 'u200020', by, 10, 1, h, 0]], { full: true });
  const trees = Object.entries(g.own(V, 'nodes')).filter(([, n]) => n.kind === 'tree').map(([id]) => id), units = ids(g, 7);
  say('what a unit dug at a tree', [[7, trees[0], by, 8, 1, h, V]]); say('what four units dug at four trees', [0, 1, 2, 3].map((i) => [7, trees[i], units[i], 8, 1, h, V]));
  const vein = Object.entries(g.kept(12)).filter(([, n]) => n.own && n.kind !== 'pond').map(([id]) => id);
  for (const n of [1, 4]) {
    g.height++;
    const r = g.call(WILD, WILD_INBOX.entry, null, null, WILD_INBOX.fuel, { block: g.height, carry: [], from: g.name(7), fuel: WILD_INBOX.fuel, number: number++, payer: g.owners.get(7), value: canon(vein.slice(0, n).map((id, i) => [7, id, units[i], 6, 1, g.height, 12])) });
    if (r.ending !== 0) throw new Error(r.text);
    out.push([`to chain.wild: what ${n === 1 ? 'a unit' : 'four units'} dug in the crater`, [r.fuel]]);
  }
  return { bound: LAND_INBOX.fuel, list: out };
}
