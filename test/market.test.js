import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Market, MARKET } from '../server/market.js';
import { partCost, bagTotal } from '../server/rules.js';

function setup() {
  const players = { a: { name: 'Ana', stock: { wood: 50, stone: 10 }, cap: 150 },
                    b: { name: 'Beto', stock: { coin: 5, food: 3 }, cap: 150 },
                    c: { name: 'Caio', stock: {}, cap: 150 } };
  let n = 0;
  const changed = [];
  const host = {
    getStock: (id) => players[id].stock, getCap: (id) => players[id].cap, getName: (id) => players[id].name,
    findPlayerByName: (name) => Object.keys(players).find((k) => players[k].name.toLowerCase() === String(name).toLowerCase()) || null,
    newId: (p) => `${p}${++n}`, stockChanged: (id) => changed.push(id),
  };
  const m = new Market(host);
  return { m, players, changed, host };
}
const box = (o = {}) => ({ shape: 'box', material: 'wood', x: 5, y: 0, z: 7, sx: 2, sy: 1, sz: 1, rot: 0, ...o });

test('createOffer escrows items and lists the offer', () => {
  const { m, players } = setup();
  let events = 0; m.on('change', () => events++);
  const o = m.createOffer('a', { give: { items: { wood: 20 } }, want: { items: { coin: 2 } } });
  assert.equal(players.a.stock.wood, 30);
  assert.equal(o.sellerName, 'Ana');
  assert.equal(m.listOffers().length, 1);
  assert.equal(events, 1);
});

test('createOffer validation failures', () => {
  const { m, players } = setup();
  assert.throws(() => m.createOffer('a', { give: { items: { wood: 99 } }, want: { items: { coin: 1 } } }), /Not enough stock/);
  assert.throws(() => m.createOffer('a', { give: { items: { nope: 1 } }, want: { items: { coin: 1 } } }), /unknown item/);
  assert.throws(() => m.createOffer('a', { give: { items: { wood: -1 } }, want: {} }), /integer/);
  assert.throws(() => m.createOffer('a', { give: {}, want: {} }), /needs something/);
  assert.throws(() => m.createOffer('a', { give: { items: { wood: 1 } }, want: {} }), /directed/);
  assert.throws(() => m.createOffer('a', { give: { items: { wood: 1 } }, want: {}, to: 'Nobody' }), /not found/);
  assert.throws(() => m.createOffer('a', { give: { items: { wood: 1 } }, want: {}, to: 'ana' }), /yourself/);
  assert.throws(() => m.createOffer('a', { give: { blueprints: ['zzz'] }, want: { items: { coin: 1 } } }), /not found/);
  assert.equal(players.a.stock.wood, 50);
  assert.equal(m.listOffers().length, 0);
});

test('max 20 open offers per player', () => {
  const { m, players } = setup();
  players.a.stock.wood = 100;
  for (let i = 0; i < 20; i++) m.createOffer('a', { give: { items: { wood: 1 } }, want: { items: { coin: 1 } } });
  assert.throws(() => m.createOffer('a', { give: { items: { wood: 1 } }, want: { items: { coin: 1 } } }), /max 20/);
});

test('acceptOffer swaps atomically; double accept fails; cancel after accept fails', () => {
  const { m, players, changed } = setup();
  const o = m.createOffer('a', { give: { items: { wood: 20 } }, want: { items: { coin: 2 } } });
  m.acceptOffer('b', o.id);
  assert.deepEqual(players.b.stock, { coin: 3, food: 3, wood: 20 });
  assert.deepEqual(players.a.stock, { wood: 30, stone: 10, coin: 2 });
  assert.ok(changed.includes('a') && changed.includes('b'));
  assert.throws(() => m.acceptOffer('b', o.id), /not found/);
  assert.throws(() => m.cancelOffer('a', o.id), /not found/);
  assert.equal(m.listOffers().length, 0);
});

test('accept failures leave everything untouched', () => {
  const { m, players } = setup();
  const o = m.createOffer('a', { give: { items: { wood: 20 } }, want: { items: { coin: 9 } } });
  assert.throws(() => m.acceptOffer('b', o.id), /Not enough stock.*4 coin/);
  assert.throws(() => m.acceptOffer('a', o.id), /own offer/);
  assert.deepEqual(players.b.stock, { coin: 5, food: 3 });
  assert.equal(m.listOffers().length, 1);
});

test('buyer storage cap overflow', () => {
  const { m, players } = setup();
  players.b.cap = 10;
  const o = m.createOffer('a', { give: { items: { wood: 20 } }, want: { items: { coin: 2 } } });
  assert.throws(() => m.acceptOffer('b', o.id), /storage would overflow/);
  // giving away enough makes it fit: 8 - 2 + 20 still too big, so shrink the offer
  const o2 = m.createOffer('a', { give: { items: { wood: 4 } }, want: { items: { coin: 2 } } });
  m.acceptOffer('b', o2.id);   // 8 - 2 + 4 = 10 fits exactly
  assert.equal(bagTotal(players.b.stock), 10);
});

test('seller storage cap overflow', () => {
  const { m, players } = setup();
  const o = m.createOffer('a', { give: { items: { wood: 1 } }, want: { items: { coin: 5 } } });
  players.a.cap = 62;   // stock is 59 after escrow; +5 coins = 64 > 62
  assert.throws(() => m.acceptOffer('b', o.id), /seller has no storage/);
  assert.deepEqual(players.b.stock, { coin: 5, food: 3 });
});

test('directed offers: only the addressed player may accept; decline refunds', () => {
  const { m, players } = setup();
  const o = m.createOffer('a', { give: { items: { wood: 5 } }, want: {}, to: 'beto' });
  assert.equal(o.to, 'Beto');
  assert.throws(() => m.acceptOffer('c', o.id), /another player/);
  assert.throws(() => m.cancelOffer('c', o.id), /Only the seller/);
  m.cancelOffer('b', o.id);   // decline
  assert.equal(players.a.stock.wood, 50);
  const o2 = m.createOffer('a', { give: { items: { wood: 5 } }, want: {}, to: 'Beto' });
  m.acceptOffer('b', o2.id);  // free gift
  assert.equal(players.b.stock.wood, 5);
});

test('cancel refunds the escrow', () => {
  const { m, players } = setup();
  const o = m.createOffer('a', { give: { items: { wood: 20 } }, want: { items: { coin: 2 } } });
  m.cancelOffer('a', o.id);
  assert.equal(players.a.stock.wood, 50);
  assert.equal(m.listOffers().length, 0);
});

test('saveBlueprint normalizes the footprint to (0,0) and computes cost', () => {
  const { m } = setup();
  const parts = [box({ x: 10, z: 10 }), box({ x: 14, z: 12, material: 'stone', rot: 90 })];
  const bp = m.saveBlueprint('a', ' House ', parts);
  assert.equal(bp.name, 'House');
  assert.equal(bp.author, 'Ana');
  assert.equal(bp.partCount, 2);
  // part 1 spans x 9..11, z 9.5..10.5; part 2 rotated 90: x 13.5..14.5, z 11..13 -> min (9, 9.5)
  assert.equal(bp.parts[0].x, 1);
  assert.equal(bp.parts[0].z, 0.5);
  assert.equal(bp.parts[1].x, 5);
  assert.equal(bp.parts[1].z, 2.5);
  assert.deepEqual(bp.cost, { wood: partCost(parts[0]), stone: partCost(parts[1]) });
  assert.equal(m.listBlueprints('a')[0].parts, undefined);
  assert.equal(m.getBlueprint('a', bp.id).parts.length, 2);
});

test('blueprint validation', () => {
  const { m } = setup();
  assert.throws(() => m.saveBlueprint('a', '', [box()]), /empty/);
  assert.throws(() => m.saveBlueprint('a', 'x'.repeat(41), [box()]), /at most 40/);
  assert.throws(() => m.saveBlueprint('a', 'n', []), /non-empty/);
  assert.throws(() => m.saveBlueprint('a', 'n', 'nope'), /array/);
  assert.throws(() => m.saveBlueprint('a', 'n', [box({ shape: 'blob' })]), /shape/);
  assert.throws(() => m.saveBlueprint('a', 'n', [box({ material: 'coin' })]), /material/);
  assert.throws(() => m.saveBlueprint('a', 'n', [box({ x: NaN })]), /finite/);
  assert.throws(() => m.saveBlueprint('a', 'n', [box({ sx: Infinity })]), /finite/);
  assert.throws(() => m.saveBlueprint('a', 'n', [box({ sy: 99 })]), /between/);
  assert.throws(() => m.saveBlueprint('a', 'n', [box({ color: 'red' })]), /color/);
  assert.throws(() => m.saveBlueprint('a', 'n', Array.from({ length: 601 }, () => box())), /at most 600/);
  const ok = m.saveBlueprint('a', 'n', Array.from({ length: 600 }, () => box()));
  assert.equal(ok.partCount, 600);
});

test('getBlueprint/deleteBlueprint require ownership', () => {
  const { m } = setup();
  const bp = m.saveBlueprint('a', 'n', [box()]);
  assert.throws(() => m.getBlueprint('b', bp.id), /not found/);
  assert.throws(() => m.deleteBlueprint('b', bp.id), /not found/);
  m.deleteBlueprint('a', bp.id);
  assert.equal(m.listBlueprints('a').length, 0);
});

test('selling a blueprint gives the buyer a copy with a new id; seller keeps theirs', () => {
  const { m } = setup();
  const bp = m.saveBlueprint('a', 'Tower', [box()]);
  const o = m.createOffer('a', { give: { blueprints: [bp.id] }, want: { items: { coin: 3 } } });
  assert.deepEqual(o.give.blueprints[0], { id: bp.id, name: 'Tower', partCount: 1, cost: bp.cost });
  m.deleteBlueprint('a', bp.id);   // the offer holds a snapshot, so this does not break it
  m.acceptOffer('b', o.id);
  const mine = m.listBlueprints('b');
  assert.equal(mine.length, 1);
  assert.notEqual(mine[0].id, bp.id);
  assert.equal(mine[0].author, 'Ana');
  assert.equal(mine[0].ownerId, 'b');
  assert.equal(m.getBlueprint('b', mine[0].id).parts.length, 1);
});

test('seller keeps blueprint after a sale; cancelled blueprint offer gives nothing', () => {
  const { m } = setup();
  const bp = m.saveBlueprint('a', 'Tower', [box()]);
  const o = m.createOffer('a', { give: { blueprints: [bp.id] }, want: { items: { coin: 3 } } });
  m.acceptOffer('b', o.id);
  assert.equal(m.listBlueprints('a').length, 1);
  const o2 = m.createOffer('a', { give: { blueprints: [bp.id] }, want: { items: { coin: 1 } } });
  m.cancelOffer('a', o2.id);
  assert.equal(m.listBlueprints('b').length, 1);
});

test('toJSON / load round trip', () => {
  const { m, host, players } = setup();
  const bp = m.saveBlueprint('a', 'Tower', [box()]);
  m.createOffer('a', { give: { items: { wood: 5 }, blueprints: [bp.id] }, want: {}, to: 'Beto' });
  const data = JSON.parse(JSON.stringify(m.toJSON()));
  const m2 = new Market(host);
  m2.load(data);
  assert.deepEqual(m2.listOffers(), m.listOffers());
  assert.deepEqual(m2.listBlueprints('a'), m.listBlueprints('a'));
  const id = m2.listOffers()[0].id;
  assert.throws(() => m2.acceptOffer('c', id), /another player/);
  m2.acceptOffer('b', id);
  assert.equal(players.b.stock.wood, 5);
  assert.equal(m2.listBlueprints('b').length, 1);
});

test('stored blueprint parts are capped per player, offer snapshots included', () => {
  const { m, players } = setup();
  const many = (n) => Array.from({ length: n }, () => box());
  assert.equal(MARKET.MAX_BLUEPRINTS_PER_OFFER <= 3, true);
  const ids = [];
  for (let i = 0; i < 5; i++) ids.push(m.saveBlueprint('a', `bp${i}`, many(600)).id);
  assert.equal(m.storedParts('a'), 3000);
  assert.throws(() => m.saveBlueprint('a', 'one more', many(1)), /blueprint parts \(max 3000/);
  m.deleteBlueprint('a', ids.pop());
  // an offer snapshot counts: 2400 stored + 600 in the offer = 3000
  const o = m.createOffer('a', { give: { blueprints: [ids[0]] }, want: { items: { coin: 1 } } });
  assert.equal(m.storedParts('a'), 3000);
  assert.throws(() => m.createOffer('a', { give: { blueprints: [ids[1]] }, want: { items: { coin: 1 } } }), /blueprint parts/);
  assert.throws(() => m.saveBlueprint('a', 'x', many(1)), /blueprint parts/);
  assert.throws(() => m.createOffer('a', { give: { blueprints: ids.slice(0, 4) }, want: { items: { coin: 1 } } }), /up to 3 blueprint ids/);
  m.cancelOffer('a', o.id);
  assert.equal(m.storedParts('a'), 2400);
  // the buyer's cap is checked too: b already holds 2500 parts
  for (let i = 0; i < 4; i++) m.saveBlueprint('b', `b${i}`, many(600));
  m.saveBlueprint('b', 'b4', many(100));
  players.b.stock.coin = 5;
  const sale = m.createOffer('a', { give: { blueprints: [ids[0]] }, want: { items: { coin: 1 } } });
  assert.throws(() => m.acceptOffer('b', sale.id), /blueprint parts/);
  assert.equal(m.listOffers().length, 1, 'the offer is still open');
  assert.equal(players.b.stock.coin, 5);
  // the JSON stays bounded: one player can hold at most MAX_STORED_PARTS parts in total
  const parts = JSON.parse(JSON.stringify(m.toJSON()));
  const count = (id) => parts.blueprints.filter((x) => x.ownerId === id).reduce((n, x) => n + x.parts.length, 0)
    + parts.offers.filter((x) => x.sellerId === id).reduce((n, x) => n + x.give.blueprints.reduce((k, y) => k + y.parts.length, 0), 0);
  assert.ok(count('a') <= MARKET.MAX_STORED_PARTS && count('b') <= MARKET.MAX_STORED_PARTS);
});
