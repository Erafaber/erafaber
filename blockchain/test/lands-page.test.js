// The page of a World of lands (game/page.js; blockchain/CONTRACT.md, "Row 12c3"): the state as the messages of SPEC.md, what changed between two blocks, and what a page keeps by itself. After every block of
// every case here the page made of the messages alone is compared with the state read anew (lands-page.js Followed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME } from '../game/game-rules.js';
import { CLAIMS } from '../game/lands.js';
import { Mirror, Page } from '../game/page.js';
import { GROUND_SITUATIONS, SITUATIONS, WORK_SITUATIONS, groundSituation, situation } from '../game/situations.mjs';
import { Beside } from './lands-beside.js';
import { BUILD_TEXTS, toppled, working } from './lands-build.js';
import { claiming, newcomer } from './lands-claims.js';
import { shown, watched, wellMade } from './lands-page.js';
import { Table, enrich, seated, youngWorld } from './lands-seat.js';
import { beside } from './lands-war.js';

const J = JSON.stringify, copy = (v) => JSON.parse(J(v)), kinds = (pages) => { const n = {}; for (const f of pages) for (const e of f.mirror.events) n[e.kind] = (n[e.kind] || 0) + 1; return n; };

test('the state of every recorded situation as the game tells it: ground of nobody, the crater, wilds, units, shots, heaps', async () => {
  for (const name of [...SITUATIONS, ...WORK_SITUATIONS, ...GROUND_SITUATIONS]) { const s = GROUND_SITUATIONS.includes(name) ? groundSituation(name) : situation(name); for (const p of s.world.players.values()) { if (p.stock.food === 0) delete p.stock.food; s.world._landChanged(p.id); } /* as the World does with goods it changes itself */ const B = await Beside.of(s.world); for (const p of B.plots) assert.deepEqual(B.differs(p).slice(0, 3), [], name + ' ' + p); }
});
test('whoever looks, holder or stranger, makes the same page of the messages as of the state, through work, raids, fights and claims', (t) => {
  const pages = [...watched(() => working(1, { lands: 6, ticks: 300 })), ...watched(() => claiming(2, { blocks: 40, fate: [5, 5, 5] }))]; for (const n of ['raid-work', 'ruin', 'dying']) pages.push(...watched(() => beside(n, { T: 10, texts: BUILD_TEXTS })));
  const all = kinds(pages); t.diagnostic(J(all)); for (const k of ['destroyed', 'hit', 'kill', 'notice', 'raid']) assert.ok(all[k] > 0, k); for (const f of pages.filter((x) => x.who === null)) { assert.equal(f.mirror.land, null); assert.deepEqual(f.mirror.you, { aiSecret: null, id: null, plotId: null }); assert.ok(!f.mirror.events.some((e) => e.kind === 'notice'), 'a stranger is told no notice'); }
  const sizes = pages.flatMap((f) => f.chars.slice(1)).sort((a, b) => a - b); t.diagnostic(`${sizes.length} blocks; messages of a block in characters: ${sizes[sizes.length >> 1]} in the median, ${sizes.at(-1)} at most`);
});
test('a tower that loses its foot falls piece after piece, and one thing was destroyed (line: collapse)', () => {
  const counts = [], pages = watched(() => assert.deepEqual(toppled('tower', 'blow').bad, []), (f) => { if (f.who === null) counts.push(f.mirror.plots.reduce((n, p) => n + p.parts.length, 0)); }), [first] = counts; assert.ok(new Set(counts).size > 2, 'over some blocks: ' + counts.slice(0, 9)); assert.ok(counts.at(-1) < first); assert.ok((kinds(pages.slice(0, 1)).destroyed || 0) <= 1);
});
test('a land claimed and not begun, one that begins, one that closes, and the ground it leaves', () => {
  const T = new Table(youngWorld(3), [newcomer(1), newcomer(2)]), [a, b] = T.seats, free = J(b.mirror.plots), wasThere = new Set(b.mirror.nodes.keys()); T.call(a, { name: 'Ada', t: 'join' }); for (let i = 0; i < 6 && a.seat.page.plot === null; i++) T.block();
  const p = a.seat.page.plot, V = b.seat.page.world, plot = () => b.mirror.plots[p], units = () => [...b.mirror.units.values()].filter((u) => u.plotId === p); assert.ok(p !== null && !T.g.begun(p)); assert.equal(plot().ownerId, a.who); assert.equal(plot().ownerName, 'Ada'); assert.equal(plot().truce, false); assert.equal(units().length, 3); assert.ok(a.mirror.land.stock.food > 0 && a.mirror.land.housing > 0); assert.deepEqual(a.mirror.land.stats, { kills: 0, losses: 0, raided: 0, stolen: 0 });
  const began = J([units().map((u) => u.id), [...V.nodes(p).keys()].sort(), plot().stockpile, a.mirror.land.stock]); assert.ok([...V.nodes(p).values()].some((n) => n.plotId === p && !wasThere.has(n.id)), 'its own trees and rocks'); a.away = 1e9; for (let i = 0; i < 2 && !T.g.begun(p); i++) T.block(); a.away = 1; for (let i = 0; i < 6 && !T.g.begun(p); i++) T.block(); assert.ok(T.g.begun(p)); assert.equal(J([units().map((u) => u.id), [...V.nodes(p).keys()].sort(), plot().stockpile, a.mirror.land.stock]), began, 'begins as it was shown');
  a.away = 1e9; let shut = 0; for (let i = 0; i < 300 && !(plot().ownerId === null && T.g.closing().length === 0); i++) { T.block(); if (T.g.closing().length) { shut++; assert.equal(plot().ownerId, null); assert.deepEqual([plot().parts, plot().stations, plot().ownerName, plot().truce, units()], [[], [], null, false, []]); } } assert.ok(shut > 5);
  assert.deepEqual(plot(), JSON.parse(free)[p], 'as before anybody held it'); assert.ok([...V.nodes(p).values()].every((n) => n.plotId === null)); assert.equal([...b.mirror.nodes.values()].filter((n) => n.plotId === GAME.crater).length, [...V.nodes(GAME.crater).values()].filter((n) => n.plotId !== null).length); assert.ok(V.plot(GAME.crater).public);
});
test('a missed block, a copy, another branch: a welcome and all of the state, and no event made up; what the page kept goes on', () => {
  const T = seated(5, 2), [a, b] = T.seats, get = (k) => T.g.state.get(k), page = new Page({ get, who: a.who }), mirror = new Mirror(); mirror.take(page.open({ genesis: 'g', hash: 'x', height: T.g.height }));
  T.call(b, { args: { type: 'sign', x: 2, z: 2 }, tool: 'build_station' }); b.away = 1e9; T.block(); T.block(); T.block(); const r = page.block({ hash: 'y', height: T.g.height }); assert.deepEqual([r.states, r.messages.map((m) => m.t)], [[], ['welcome', 'state', 'chain']]); assert.equal(r.messages[1].full, true); assert.equal(r.messages[2].genesis, 'g'); for (const m of r.messages) wellMade(m, a.who); mirror.take(copy(r.messages));
  assert.deepEqual(shown(mirror), shown(new Mirror().take(copy(new Page({ get, memory: copy(page.memory), who: a.who }).open({ hash: 'y', height: T.g.height }))))); assert.deepEqual(page.block({ hash: 'z', height: T.g.height - 1 }).messages.map((m) => m.t), ['welcome', 'state', 'chain'], 'an older one too'); page.open({ hash: 'y', height: T.g.height });
  // the same state again: nothing to say
  T.g.block(); const n = page.block({ hash: 'z', height: T.g.height }); assert.deepEqual(n.states, Array(10).fill(null)); assert.deepEqual(n.messages, [{ hash: 'z', height: T.g.height, t: 'chain' }]);
});
test('the memory of a page is one value of JSON, bounded, and a page that is given it goes on', () => {
  const T = seated(5, 1), [a] = T.seats, get = (k) => T.g.state.get(k), units = a.seat.page.world.units(a.seat.page.plot), full = { angles: Object.fromEntries([...Array.from({ length: 5000 }, (_, i) => ['u9.' + i, 1]), [units[0].id, 1.25]]), gone: 0, notices: { given: Array.from({ length: 5000 }, (_, i) => ['u9.' + i, i, 'home']), muted: Object.fromEntries(Array.from({ length: 5000 }, (_, i) => ['k' + i, 1e9 + i])) }, stats: { kills: 3, losses: 2, raided: 1, stolen: 4 } };
  const page = new Page({ get, memory: copy(full), who: a.who }), [w, s] = page.open({ hash: '', height: T.g.height }); assert.deepEqual(w.land.stats, full.stats); assert.equal(s.units.find((u) => u.id === units[0].id).angle, 1.25); const m = page.memory; assert.deepEqual(copy(m), JSON.parse(J(m))); assert.deepEqual(m.angles, { [units[0].id]: 1.25 }); assert.ok(m.notices.given.length <= 100 && Object.keys(m.notices.muted).length <= 400 && J(m).length < 20000, String(J(m).length));
  for (const none of [null, undefined, {}, 'x', { angles: null }]) assert.equal(new Page({ get, memory: none, who: a.who }).open({ hash: '', height: T.g.height })[0].land.stats.kills, 0); enrich(T); assert.ok(T.g.read(CLAIMS + '/of/' + a.who) !== null);
});
