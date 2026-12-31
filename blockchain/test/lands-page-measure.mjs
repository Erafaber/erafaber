// node blockchain/test/lands-page-measure.mjs [--quick]
// What a page and a seat cost (blockchain/CONTRACT.md, "Row 12c3"): reading 24 lands after a block and making every message of one player, beside the turns of the block; the size of the messages; and what asking an order
// first costs. In Node, one thread, by wall clock. The figures are in game/MEASURE.md.
import { Lands } from '../game/lands.js';
import { LAND_NUMBERS } from '../game/lands-numbers.js';
import { Mirror, Page } from '../game/page.js';
import { crowd, eraOrder, setupOf, situation } from '../game/situations.mjs';
import { Seat } from '../game/seat.js';
import { claimNumbers, newcomer } from './lands-claims.js';
import { many, seated } from './lands-seat.js';
import { TEXTS } from './lands-war.js';

const BLOCKS = process.argv.includes('--quick') ? 12 : 60, ms = (v) => Math.round(v * 100) / 100, of = (l, q) => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))], line = (l, f = ms) => `${f(of(l, 0.5))} / ${f(l.reduce((a, b) => Math.max(a, b)))}`, kb = (v) => Math.round(v / 100) / 10;
/** The lands of a World in the box, each of a person of its own, ten ticks a block. */
function founded(world) {
  const plots = world.plots.filter((p) => p.ownerId).map((p) => p.id), g = new Lands(TEXTS);
  const r = g.setup(setupOf(world, world.plots.map((p) => (p.ownerId ? 'land' + p.id : '')), 1, undefined, { build: true, work: true }), { lands: { ...LAND_NUMBERS, truce: 100000, ...claimNumbers({ rename: 1 }) }, names: Object.fromEntries(plots.map((p) => [p, world.plots[p].ownerName])), owner: newcomer, ticks: 10 });
  if (r.ending !== 0) throw new Error(`setup: ${r.text} (line ${r.line})`); g.block(); return { g, plots };
}
console.log('| 24 lands | turns of the block, ms, median / worst | all messages of one player | all a seat does: the same messages, and what to sign | thousand characters of messages | who comes: ms, thousand characters |\n|---|---|---|---|---|---|');
for (const [name, make] of [['3 settlers each, at work', () => crowd(3, { work: true })], ['12 settlers each, at work', () => crowd(12, { work: true })], ['the recorded war `busy`', () => situation('busy')]]) {
  const s = make(), { g, plots } = founded(s.world), [p] = plots, who = g.owners.get(p), get = (k) => g.state.get(k), page = new Page({ get, who }), mirror = new Mirror(), seat = new Seat({ fate: (a, n) => g.fateOf(a, n), get, texts: g, who }), turns = [], pages = [], seats = [], chars = [];
  const given = () => { for (const q of plots) { const V = page.world, nodes = [...V.nodes(q).values()].filter((n) => n.amount > 0 && ['tree', 'rock', 'bush'].includes(n.type)); V.units(q).forEach((u, i) => { if (nodes.length && u.order.type !== 'gather') g.order(q, [u.id], { nodeId: nodes[i % nodes.length].id, type: 'gather' }); }); } };
  mirror.take(page.open({ genesis: 'g', hash: 'h', height: g.height })); seat.open({ genesis: 'g', hash: 'h', height: g.height });
  for (let i = 0; i < BLOCKS + 3; i++) {
    g.block(); if (s.orders) for (let k = i * 10; k < i * 10 + 10; k++) for (const o of s.orders(s.world, k)) if (o.order) g.order(o.plot, o.units, eraOrder(o.order)); let t = 0; for (const q of plots) t += g.turn(q).ms; if (!s.orders && i % 10 === 0) given();
    const a = performance.now(), r = page.block({ hash: 'h', height: g.height }), b = performance.now(); seat.heard({ hash: 'h', height: g.height, kind: 'block', orders: [] }, i); for (const o of seat.next(i).orders) seat.dropped(o.key, i); const c = performance.now(); if (i > 2) { turns.push(t); pages.push(b - a); seats.push(c - b); chars.push([...r.states, ...r.messages].reduce((n, m) => n + (m ? JSON.stringify(m).length : 0), 0)); }
  }
  const come = []; let size = 0; for (let i = 0; i < 9; i++) { const a = performance.now(), m = new Page({ get, who }).open({ genesis: 'g', hash: 'h', height: g.height }); come.push(performance.now() - a); size = JSON.stringify(m).length; }
  console.log(`| ${name} | ${line(turns)} | ${line(pages)} | ${line(seats)} | ${line(chars, kb)} | ${ms(of(come, 0.5))}, ${kb(size)} |`);
}
console.log('\n| Asking first, and what reads at once | ms, median / worst of 25 |\n|---|---|');
{
  const T = seated(5, 2), [a] = T.seats, tool = (name, args = {}) => ({ args, tool: name }); for (let i = 0; i < 3; i++) { T.given.clear(); T.call(a, tool('place_parts', { parts: many(a, 150) })); T.settle(); T.g.put(a.seat.page.plot, 'stock', { goods: { bow: 2, fiber: 90, food: 90, stone: 300, wood: 500 }, room: 2000 }); }
  T.block(); const V = a.seat.page.world, p = a.seat.page.plot, units = V.units(p).map((u) => u.id), free = many(a, 40), spot = free[0]; console.log(`(a land of ${V.parts(p).length} parts)`);
  for (const [name, what] of [['`get_land`', tool('get_land')], ['`get_world`', tool('get_world')], ['a dry run of one part', tool('place_parts', { dry_run: true, parts: [spot] })], ['a dry run of 40 parts', tool('place_parts', { dry_run: true, parts: free })], ['a dry run of 150 parts', tool('place_parts', { dry_run: true, parts: many(a, 150) })], ['orders to three units', tool('order_units', { order: { type: 'home' }, unit_ids: units })], ['an offer', tool('market_offer', { give: { items: { wood: 1 } }, want: { items: { stone: 1 } } })], ['a craft', tool('craft', { recipe: 'stone_tools' })]]) {
    const times = []; for (let i = 0; i < 25; i++) { const seat = new Seat({ fate: (x, n) => T.g.fateOf(x, n), get: (k) => T.g.state.get(k), texts: T.g, who: a.who }); seat.open({ hash: 'h', height: T.g.height }); seat.next(0); const t = performance.now(), r = seat.call('x', what, 0), n = r.length ? r : seat.next(0).orders; times.push(performance.now() - t); if (!n.length) throw new Error(name + ' did nothing'); } console.log(`| ${name} | ${line(times)} |`);
  }
}
