// The seat (blockchain/CONTRACT.md, "Row 12c3"): what the key of a land signs and in what order, and that each call is answered once, whatever becomes of its orders. The titles name the lines of game/differences.js
// that a case shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME } from '../game/game-rules.js';
import { CLAIMS } from '../game/lands.js';
import { LAND_NUMBERS } from '../game/lands-numbers.js';
import { Seat } from '../game/seat.js';
import { partCost } from '../../sim/rules.js';
import { newcomer } from './lands-claims.js';
import { NAME_TRICKS, Table, enrich, many, seated, youngWorld, woodBox as box } from './lands-seat.js';

const J = JSON.stringify, tool = (name, args = {}) => ({ args, tool: name });
const said = (T, s, what) => { const id = T.call(s, what); return s.had.get(id) || (T.settle(), s.had.get(id)); }, ok = (a) => { assert.ok(a.ok, a.error); return a.result; }, no = (a, re) => { assert.ok(!a.ok, J(a)); assert.match(a.error, re); return a.error; };

test('from no land to a land of one\'s own, and what every call says on the way (line: claim)', () => {
  const T = new Table(youngWorld(3), [newcomer(1), newcomer(2)]), [a, b] = T.seats; for (const what of [tool('get_land'), tool('list_blueprints'), tool('place_parts', { parts: [box(1, 1)] }), { recipe: 'plank', t: 'craft' }]) no(said(T, a, what), /^You hold no land in the World yet: claim one first \(the player does it on the page\)\.$/);
  // what says nothing of a land of one's own is answered to who only watches
  { const w = ok(said(T, a, tool('get_world'))); assert.deepEqual([w.you, w.foreign_units_near_you, w.lands.length, w.nodes.length > 0], [{ plotId: null }, [], 25, true]); assert.ok(ok(said(T, a, tool('get_rules'))).rules.RECIPES); assert.deepEqual(ok(said(T, a, tool('market_list'))), { offers: [] }); }
  no(said(T, a, { t: 'nothing' }), /^Unknown command\.$/); no(said(T, a, 7 && { t: 7 }), /^Unknown command\.$/);
  const id = T.call(a, { name: ' Ada\u0007  Lovelace the very first ', t: 'join' }), other = T.call(b, { name: 'Bo', t: 'join' }); assert.ok(!a.had.has(id)); T.block(); assert.ok(!a.had.has(id), 'the claim is taken, and its land not drawn yet');
  T.block(); const mine = ok(a.had.get(id)); assert.equal(mine.playerId, a.who); assert.equal(mine.name, 'Ada Lovelace the ver'); assert.equal(mine.plotId, a.seat.page.plot); no(b.had.get(other) || (T.settle(), b.had.get(other)), /Somebody else is claiming|A new land opens every/);
  no(said(T, a, tool('craft', { recipe: 'stone_tools' })), /^Your land is being prepared/); ok(said(T, a, tool('get_land'))); assert.equal(ok(said(T, a, tool('get_world'))).you.plotId, mine.plotId); for (let i = 0; i < 6 && !T.g.begun(mine.plotId); i++) T.block(); ok(said(T, a, tool('craft', { recipe: 'stone_tools' }))); no(said(T, a, { recipe: 'plank', t: 'craft' }), /needs a workbench/);
});
test('a hundred calls at once, a second while one waits: each answered once, in the order given, and the turn in every block (lines: answers, waiting)', () => {
  const T = seated(5, 2), [a] = T.seats, order = [], p = a.seat.page.plot, was = a.had.size, ground = many(a, 25); const ids = Array.from({ length: 100 }, (_, i) => T.call(a, i % 4 === 0 ? tool('place_parts', { parts: [ground[i / 4]] }) : i % 4 === 1 ? tool('craft', { recipe: 'rope' }) : i % 4 === 2 ? tool('set_land_info', { stockpile: { x: 0, z: 0 } }) : tool('order_units', { order: { type: 'home' }, unit_ids: [a.seat.page.world.units(p)[0].id] })));
  const next = a.seat.next.bind(a.seat); a.seat.next = (now) => { const n = next(now); assert.equal(n.orders[0].entry, 'turn', 'the turn goes first'); order.push(...n.orders.filter((o) => o.entry !== 'turn').map((o) => o.entry)); return n; };
  T.settle(); assert.equal(a.had.size - was, 100); assert.ok(ids.filter((id) => a.had.get(id).ok).length > 20); assert.ok(order.length > 40);
  const taken = ids.filter((id, i) => i % 4 === 0).map((id) => a.had.get(id)).filter((x) => x.ok).map((x) => Number(x.result.ids[0].split('.')[1])); assert.deepEqual(taken, [...taken].sort((x, y) => x - y), 'one after another');
  for (let i = 0; i < 200; i++) T.call(a, tool('order_units', { order: { type: 'idle' }, unit_ids: [a.seat.page.world.units(p)[0].id] })); no(said(T, a, tool('order_units', { order: { type: 'idle' }, unit_ids: [a.seat.page.world.units(p)[0].id] })), /^200 calls are waiting already/); T.settle(90);
});
test('no block comes, an order comes late, is dropped, or is left with a branch: one answer, which says what may still happen (line: answers)', () => {
  const T = seated(6, 2), [a] = T.seats, part = tool('place_parts', { parts: many(a, 1) }); let id = T.call(a, part); const [mine] = a.seat.next(T.now).orders.filter((o) => o.entry === 'build'); a.seat.signed(mine.key, 'late');
  T.answered(a, a.seat.late(T.now + GAME.wait - 1)); assert.ok(!a.had.has(id)); T.now += GAME.wait; T.answered(a, a.seat.late(T.now)); no(a.had.get(id), /^No block has held your order for 20 s\. It may still be applied\. Look at get_land/); T.answered(a, a.seat.late(T.now + 99));
  // it is taken after all: no second answer
  T.pool.push({ due: 0, hash: 'late', order: mine, who: a.who }); T.block(); T.block(); assert.equal(a.seat.page.world.parts(a.seat.page.plot).length, 1);
  T.trouble.drop = 100; id = T.call(a, tool('place_parts', { parts: many(a, 1) })); T.block(); T.trouble.drop = 0; no(a.had.get(id), /^Your order was dropped before a block held it: it was not applied and will not be\. Ask again\.$/);
  T.trouble.branch = 100; id = T.call(a, tool('place_parts', { parts: many(a, 1) })); T.block(); T.trouble.branch = 0; ok(a.had.get(id)); id = T.call(a, tool('place_parts', { parts: many(a, 60) })); T.settle(); assert.ok(a.had.has(id));
  // a block nobody told of: what was signed may stand in it
  T.trouble.miss = 100; id = T.call(a, tool('place_parts', { parts: many(a, 1) })); T.block(); T.trouble.miss = 0; T.block(); no(a.had.get(id), /^The World was taken over from a copy, which does not say what became of this order: it may have been applied/); assert.equal(T.count.branches, 1);
});
test('an order that no block took is not counted once its call was answered: the calls after it are answered as those of a seat that never signed it', () => {
  const T = seated(5, 2), [a] = T.seats, p = a.seat.page.plot, V = a.seat.page.world, o = V.origin(p), { x, z } = many(a, 400).find((q) => Math.hypot(q.x - 12, q.z - 12) > 4 && q.x > 2 && q.z > 2 && q.x < 22 && q.z < 22 && [...V.nodes(p).values()].every((n) => Math.hypot(n.x - o.x - q.x, n.z - o.z - q.z) > 3.4)), start = ok(said(T, a, tool('get_land'))).stock;
  const lost = (what) => { T.trouble.lose = 100; const id = T.call(a, what); T.sign(); T.trouble.lose = 0; for (let i = 0; i <= GAME.wait; i++) T.block(); no(a.had.get(id), /^No block has held your order for 20 s\. It may still be applied/); };
  lost(tool('plant_tree', { x, z })); lost(tool('market_offer', { give: { items: { wood: start.wood } }, want: { items: { stone: 1 } } })); assert.deepEqual(ok(said(T, a, tool('get_land'))).stock, start);
  const never = new Seat({ fate: (q, n) => T.g.fateOf(q, n), get: (k) => T.g.state.get(k), texts: T.g, who: a.who }); never.open({ genesis: 'g', hash: '', height: T.g.height }); const all = tool('market_offer', { give: { items: { wood: start.wood } }, want: { items: { stone: 1 } } }), plant = tool('plant_tree', { x, z });
  for (const what of [all, plant, tool('craft', { recipe: 'plank' }), tool('get_land')]) assert.deepEqual(a.seat.call('probe', what, T.now), never.call('probe', what, T.now), J(what)); a.seat.late(T.now + 99);
  const blocks = T.count.blocks, trees = V.nodes(p).size; ok(said(T, a, plant)); assert.equal(V.nodes(p).size, trees + 1); ok(said(T, a, tool('market_offer', { give: { items: { stone: 1 } }, want: { items: { wood: 1 } } }))); assert.ok(T.count.blocks - blocks < 8, 'and at once, not when the lost ones are forgotten');
});
test('two orders on one offer by the same player in one block, or one after the other: one has it, the other is told that it is gone', () => {
  const T = seated(5, 2), [a, b] = T.seats, q = b.seat.page.plot, to = b.seat.page.world.plot(q).ownerName, stone = () => T.g.own(q, 'stock').goods.stone;
  for (const [who, first, second, apart] of [[b, 'accept', 'accept'], [b, 'cancel', 'accept'], [b, 'accept', 'cancel'], [a, 'cancel', 'cancel'], [b, 'accept', 'accept', true], [b, 'cancel', 'accept', true]]) {
    const offer = ok(said(T, a, tool('market_offer', { give: { items: { wood: 1 } }, to, want: { items: { stone: 5 } } }))), had = stone(), x = T.call(who, tool('market_' + first, { offer_id: offer.id })); if (apart) T.block();
    const y = T.call(who, tool('market_' + second, { offer_id: offer.id })); T.settle(); for (let i = 0; i < 4; i++) T.block(); assert.equal(ok(who.had.get(x)).id, offer.id); no(who.had.get(y), /^Offer .*not found/); assert.equal(stone(), had - (first === 'accept' ? 5 : 0), `${first}, then ${second}`);
  }
});
test('after a branch or a copy the answer says what is on the land, not what was once placed, taken down or changed', () => {
  const seen = { place: 0, none: 0, remove: 0, info: 0 };
  for (let seed = 1; seed < 15; seed++) for (const kind of ['place', 'remove', 'info']) {
    const T = seated(seed % 7, 2), [a] = T.seats, p = a.seat.page.plot, V = a.seat.page.world, wall = many(a, 114); let ids = null;
    // (turned, coloured, of another shape, a gate, and one on another)
    wall[0] = { ...wall[0], rot: 45 }; wall[1] = { ...wall[1], color: '#AABBCC', shape: 'cylinder' }; wall[2] = { ...wall[2], gate: true, material: 'stone' }; wall[3] = { ...wall[3], sy: 0.333 }; wall[4] = { ...wall[3], sy: 0.3, y: 0.333 };
    if (kind === 'remove') ids = ok(said(T, a, tool('place_parts', { parts: wall }))).ids; const pile = { x: 11, z: 12 }, twin = kind === 'place' ? ok(said(T, a, tool('place_parts', { parts: [wall[5]] }))).ids[0] : '';
    const id = T.call(a, kind === 'place' ? tool('place_parts', { parts: wall }) : kind === 'remove' ? tool('remove_parts', { ids }) : tool('set_land_info', { name: 'North ' + seed, stockpile: pile })), heard = a.seat.heard.bind(a.seat);
    a.seat.heard = (what, now) => {
      const r = heard(what, now), x = r.answers.find((v) => v.id === id); if (what.kind !== 'branch' || !x || x.ok) return r; const parts = V.parts(p);
      if (kind === 'place') { const m = /^(?:Only|All) (\d+)(?: of 114)? parts were placed and stand, at a cost of (.*?) \(ids: ([^)]*)\)/.exec(x.error), mine = parts.filter((v) => v.id !== twin), cost = {}; for (const v of mine) cost[v.material] = (cost[v.material] || 0) + partCost(v); if (m) { seen.place++; assert.deepEqual(m[3].split(', ').sort(), mine.map((v) => v.id).sort()); assert.equal(Number(m[1]), mine.length); assert.deepEqual(m[2].split(', ').sort(), Object.entries(cost).map(([k, n]) => `${n} ${k}`).sort()); } else { seen.none++; assert.equal(mine.length, 0, x.error); } }
      else if (kind === 'remove') { const m = /^(\d+) of the 114 parts are not on your land now\./.exec(x.error); seen.remove++; assert.equal(m ? Number(m[1]) : 0, 114 - parts.length, x.error); }
      else { seen.info++; const now = V.plot(p); assert.equal(/the stockpile was moved/.test(x.error), now.stockpile.x === 11, x.error); assert.equal(/the names were changed/.test(x.error), now.name === 'North ' + seed, x.error); } return r;
    };
    T.trouble.branch = 100; T.block(); T.trouble.branch = 0; for (let i = 0; i < 12; i++) T.block();
  }
  assert.ok(Object.values(seen).every((n) => n > 0), J(seen));
  // a copy of an older state between two pieces: the call does not go on as if the first stood
  const T = seated(5, 2), [a] = T.seats, old = [...T.g.state.pairs()], id = T.call(a, tool('place_parts', { parts: many(a, 114) })); T.block(); assert.ok(a.seat.page.world.parts(a.seat.page.plot).length > 0 && !a.had.has(id));
  T.g.state.apply([...[...T.g.state.pairs()].map(([k]) => [k, null]), ...old]); T.g.known(); T.hear(a, { hash: 'copy', height: T.g.height, kind: 'copy' }); no(a.had.get(id), /^The World was taken over from a copy/);
});
test('a branch is left while a large call is under way: what was placed is said with it (line: branch)', () => {
  let seen = 0; for (let seed = 1; seed < 9; seed++) { const T = seated(seed, 2), [a] = T.seats; const id = T.call(a, tool('place_parts', { parts: many(a, 114) })); T.trouble.branch = 100; T.block(); T.trouble.branch = 0; for (let i = 0; i < 12; i++) T.block(); const x = a.had.get(id); if (!x.ok && /The World went on from an older block/.test(x.error)) { seen++; assert.match(x.error, /^Only \d+ of 114 parts were placed and stand, at a cost of \d+ wood \(ids: |^The World went on/); } } assert.ok(seen > 2);
});
test('a call of many parts goes in pieces, others go between, and a piece refused later says what stands (line: pieces)', () => {
  const T = seated(5, 2), [a] = T.seats, p = a.seat.page.plot, wall = many(a, 152), id = T.call(a, tool('place_parts', { parts: wall })), small = T.call(a, tool('craft', { recipe: 'rope' })), blocks = T.count.blocks; assert.ok(!a.had.has(id));
  while (!a.had.has(small)) T.block(); assert.ok(!a.had.has(id), 'the small call does not wait for the large one'); T.settle(); const r = ok(a.had.get(id)); assert.ok(T.count.blocks - blocks >= 4); assert.equal(r.placed, 152); assert.equal(new Set(r.ids).size, 152); assert.deepEqual(r.missing, {}); const V = a.seat.page.world.parts(p); r.ids.forEach((x, i) => { const q = V.find((v) => v.id === x), w = wall[i]; assert.ok(Math.abs(q.x - w.x) < 1e-3 && Math.abs(q.z - w.z) < 1e-3, 'the ids are in the order of the call'); }); assert.equal(r.cost.wood, 152);
  const down = T.call(a, tool('remove_parts', { ids: r.ids })); T.settle(); const back = ok(a.had.get(down)); assert.equal(back.removed, 152); assert.deepEqual(back.collapsedIds, []); assert.ok(back.refund.wood >= 70);
  T.given.clear(); enrich(T); const half = T.call(a, tool('place_parts', { parts: wall })); T.block(); T.block(); T.g.put(p, 'stock', { goods: { stone: 1 }, room: 2000 }); T.settle(); const why = no(a.had.get(half), /^Only \d+ of 152 parts were placed and stand, at a cost of \d+ wood \(ids: .*\)\. Nothing was taken back; removing them gives half of it back\. The rest was refused: Not enough materials/); assert.equal(a.seat.page.world.parts(p).length, Number(/^Only (\d+)/.exec(why)[1]));
  // all of it is asked with the goods the land has: nothing is signed that a later piece would spoil
  const n = T.count.blocks, poor = T.call(a, tool('place_parts', { parts: many(a, 152) })); no(a.had.get(poor) || (T.settle(), a.had.get(poor)), /^Not enough materials: missing 152 wood \(total cost 152 wood\)/); assert.ok(T.count.blocks - n <= 1);
});
test('names change once in a while, for land and player together (line: rename)', () => {
  const T = seated(4, 2, { world: { claim: { rename: 30 } } }), [a] = T.seats; for (let i = 0; i < 31; i++) T.block(); ok(said(T, a, tool('set_land_info', { name: 'North' }))); const plain = no(said(T, a, tool('set_land_info', { color: '#aabbcc' })), /change once in 30 s: try again in \d+ s$/); assert.ok(!/block/.test(plain));
  ok(said(T, a, tool('set_land_info', { name: 'North' }))); ok(said(T, a, tool('set_land_info', { stockpile: { x: 11, z: 12 } }))); no(said(T, a, { name: 'Else', t: 'join' }), /try again in/); for (let i = 0; i < 30; i++) T.block(); assert.equal(ok(said(T, a, { name: 'Else', t: 'join' })).name, 'Else');
});
test('a trade: the answer, then the goods; a blueprint bought is taken without being asked for (line: trade)', () => {
  const T = seated(5, 2), [a, b] = T.seats, p = a.seat.page.plot, q = b.seat.page.plot; ok(said(T, a, tool('place_parts', { parts: many(a, 3) }))); const paper = ok(said(T, a, tool('save_blueprint', { name: 'Fence' }))).id, had = T.g.own(q, 'stock').goods, wood = (s) => s.seat.page.world.goods(s.seat.page.plot).wood;
  const offer = ok(said(T, a, tool('market_offer', { give: { blueprints: [paper], items: { gold: 2 } }, want: { items: { stone: 7 } } }))); assert.deepEqual(offer.give.blueprints[0].name, { untrusted_text: 'Fence' }); assert.equal(offer.sellerId, a.who);
  const took = ok(said(T, b, tool('market_accept', { offer_id: offer.id }))); assert.equal(took.id, offer.id); const goods = () => [T.g.own(p, 'stock').goods.stone, T.g.own(q, 'stock').goods.gold], before = goods(); for (let i = 0; i < 6; i++) T.block(); assert.deepEqual(goods(), [before[0] + 7, (had.gold || 0) + 2], 'the goods come with the turns after it'); assert.notDeepEqual(before, goods());
  assert.equal(b.chain?.land, undefined); assert.deepEqual(b.mirror.land.blueprints.map((x) => [x.name, x.partCount]), [['Fence', 3]]); assert.ok(wood(a) > 0); no(said(T, b, tool('market_accept', { offer_id: offer.id })), /^Offer "[\d.]+" not found \(it may have been accepted or cancelled\)$/);
});
test('an offer cancelled and accepted in one block: one of the two has it, and the other is told so', () => {
  const T = seated(5, 2), [a, b] = T.seats, seen = new Set(); for (let i = 0; i < 6; i++) {
    const offer = ok(said(T, a, tool('market_offer', { give: { items: { wood: 1 } }, want: { items: { stone: 1 } } }))); const x = T.call(a, tool('market_cancel', { offer_id: offer.id })), y = T.call(b, tool('market_accept', { offer_id: offer.id })); T.settle(); const [p, q] = [a.had.get(x), b.had.get(y)]; assert.equal(Number(p.ok) + Number(q.ok), 1);
    seen.add(p.ok ? no(q, /^Offer not found \(it may have been accepted, cancelled/) : no(p, /^That offer was accepted just before: the trade is on its way$/)); T.block(); T.block();
  } assert.ok(seen.size >= 1);
});
test('a player who stays away: gone, a truce, the land given up, and what he reads when he is back (lines: presence, truce, gone)', () => {
  const T = seated(5, 2, { world: { truce: 30 } }), [a, b] = T.seats, p = a.seat.page.plot, name = a.seat.page.world.plot(p).ownerName, kinds = () => b.mirror.events.filter((e) => e.playerId === a.who || e.plotId === p).map((e) => e.kind + (e.on === undefined ? '' : ' ' + e.on)); ok(said(T, a, tool('place_parts', { parts: many(a, 1) }))); b.mirror.events = []; const units = T.g.own(p, 'units').length; assert.ok(units > 0);
  a.away = 1e9; for (let i = 0; i < 35; i++) T.block(); assert.deepEqual(kinds(), ['leave', 'truce true']); no(said(T, b, tool('order_units', { order: { plot_id: p, type: 'raid' }, unit_ids: [b.seat.page.world.units(b.seat.page.plot)[0].id] })), /is in truce \(its owner is away\)/); assert.equal(T.g.own(p, 'units').length, units);
  a.away = 1; T.block(); T.block(); T.block(); assert.deepEqual(kinds().slice(2), ['join', 'truce false']); assert.equal(a.seat.page.world.plot(p).ownerName, name); a.mirror.events = [];
  a.away = 1e9; for (let i = 0; i < 400 && T.g.owners.get(p) === a.who; i++) T.block(); assert.notEqual(T.g.owners.get(p), a.who, 'given up'); assert.equal(b.mirror.plots[p].ownerId, null); a.away = 1; T.block(); T.block();
  const words = a.mirror.events.filter((e) => e.kind === 'notice').map((e) => e.text); assert.equal(words.length, 1); assert.match(words[0], /^Your land was given up: it had been without you for \d+ (seconds|minutes?)\. Its units, goods and buildings are gone\. You can claim another one/); assert.equal(a.mirror.land, null); T.block(); assert.equal(a.mirror.events.filter((e) => e.kind === 'notice').length, 1, 'said once');
  no(said(T, a, tool('get_land')), /^Your land was given up/); for (let i = 0; i < 70; i++) T.block(); let claim; for (let i = 0; i < 20 && !(claim && claim.ok); i++) claim = said(T, a, { name: 'Again', t: 'join' }); assert.ok(claim.ok, claim.error);
});
test('the counts of a player begin when his page first looks, and go with its memory (line: stats)', () => {
  const T = seated(5, 1), [a] = T.seats, m = a.seat.page.memory; assert.deepEqual(m.stats, { kills: 0, losses: 0, raided: 0, stolen: 0 }); const u = a.seat.page.world.units(a.seat.page.plot).map((x) => x.id); T.g.put(a.seat.page.plot, 'dead', [[T.g.own(a.seat.page.plot, 'turn').t, u[0], '', 'u9.9', -1]]); T.block(); assert.equal(a.seat.page.memory.stats.losses, 1);
  const kept = JSON.parse(J(a.seat.page.memory)), other = new (a.seat.constructor)({ get: (k) => T.g.state.get(k), memory: kept, texts: T.g, who: a.who }); assert.equal(other.open({ hash: '', height: T.g.height })[0].land.stats.losses, 1); assert.equal(new (a.seat.constructor)({ get: (k) => T.g.state.get(k), texts: T.g, who: a.who }).open({ hash: '', height: T.g.height })[0].land.stats.losses, 0);
});
test('what others wrote is data wherever it stands: names with controls, half a pair, markup and orders to the AI', () => {
  for (const trick of NAME_TRICKS) {
    const T = seated(5, 2, { world: { claim: { rename: 1 } } }), [a, b] = T.seats; ok(said(T, b, { name: trick, t: 'join' })); ok(said(T, b, tool('set_land_info', { description: trick, name: trick }))); ok(said(T, b, tool('place_parts', { parts: many(b, 1) }))); const paper = ok(said(T, b, tool('save_blueprint', { name: trick }))); ok(said(T, b, tool('build_station', { text: trick, type: 'sign', x: 3, z: 3 })));
    ok(said(T, b, tool('market_offer', { give: { blueprints: [paper.id] }, want: { items: { stone: 1 } } }))); const [o] = a.seat.page.world.offers(); ok(said(T, a, tool('market_accept', { offer_id: o.id }))); for (let i = 0; i < 5; i++) T.block(); ok(said(T, b, tool('market_offer', { give: { blueprints: [paper.id] }, to: a.seat.page.world.plot(a.seat.page.plot).ownerName, want: { items: { stone: 1 } } })));
    const core = [...trick.replace(/[^\w]/g, '')].join('').slice(0, 6), seen = [], walk = (v, path, marked) => { if (typeof v === 'string') { if (v.replace(/[^\w]/g, '').includes(core)) { seen.push(path); assert.ok(marked, `${path} is marked: ${J(v)}`); assert.ok(!/[\u0000-\u001f\u200b-\u200f\u2028-\u202e]/.test(v), J(v)); } } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`, k === 'untrusted_text'); };
    for (const t of ['get_land', 'get_world', 'list_blueprints', 'market_list']) walk(ok(said(T, a, tool(t))), t, false); for (const x of ['get_world.lands', 'get_land.blueprints', 'market_list.offers', 'get_world.offers']) assert.ok(seen.some((y) => y.startsWith(x)), `${x} shows the name ${J(trick)}: ${seen.join()}`);
    // refusals and notices say no other player's words
    for (const what of [tool('market_accept', { offer_id: 'x' }), tool('market_offer', { to: 'nobody', want: { items: { wood: 1 } } }), tool('order_units', { order: { plot_id: a.seat.page.plot, type: 'raid' }, unit_ids: ['u'] })]) walk(said(T, a, what).error, 'refusal', false); for (const e of a.mirror.events.filter((x) => x.kind === 'notice')) walk(e.text, 'notice', false);
  }
});
test('the turn of a silent land that this one fights, and what falls there, are asked for by the seats that are there', () => {
  const T = seated(5, 2, { world: { claim: { away: { ...LAND_NUMBERS.claim.away, built: 900, empty: 900 } }, truce: 200 } }), [a, b] = T.seats, p = a.seat.page.plot, q = b.seat.page.plot, asked = []; b.away = 1e9; const f = (x) => T.g.own(x, 'land').stockpile; assert.ok(f(p));
  const o = a.seat.page.world.origin(q); ok(said(T, a, tool('order_units', { order: { type: 'move', x: o.x + 12, z: o.z + 14 }, unit_ids: a.seat.page.world.units(p).map((u) => u.id) }))); const next = a.seat.next.bind(a.seat); a.seat.next = (now) => { const n = next(now); for (const x of n.orders) if (x.program === T.g.name(q)) asked.push([T.g.height, x.entry]); return n; };
  const t0 = T.g.own(q, 'turn').t; for (let i = 0; i < 90; i++) T.block(); assert.ok(asked.length > 3 && asked.every((x) => x[1] === 'turn'), J(asked)); assert.ok(T.g.own(q, 'turn').t > t0, 'its land goes on'); assert.equal(T.g.read(CLAIMS + '/wait'), null); enrich(T);
});
