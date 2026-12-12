// (5) Market: an offer and its acceptance move the goods both ways; cancelling refunds the
// escrow; a blueprint sale gives the buyer a working copy and the seller keeps the original.
import { Report } from '../lib/check.mjs';
import { newWorld, stockOf, clearNodes, box } from '../lib/sim.mjs';
import { partCost } from '../../../server/rules.js';

export const name = 'market';
export const description = 'offer and accept move goods, escrow refund on cancel, blueprint sale';

export async function run() {
  const r = new Report();
  const { w, players: [a, b] } = newWorld(3, ['Alice', 'Bob']);
  const m = w.market;
  const pa = w.players.get(a.id), pb = w.players.get(b.id);

  // offer and accept
  pa.stock = { wood: 20 };
  pb.stock = { food: 10 };
  const offer = r.succeeds('A offers 10 wood for 5 food', () => m.createOffer(a.id, { give: { items: { wood: 10 } }, want: { items: { food: 5 } } }));
  r.equal('escrow takes the wood from A at once', pa.stock.wood, 10);
  r.ok('the offer is listed', m.listOffers().some((o) => o.id === offer?.id));
  r.throws('A cannot accept its own offer', () => m.acceptOffer(a.id, offer.id));
  r.succeeds('B accepts', () => m.acceptOffer(b.id, offer.id));
  r.equal('A stock after the trade', pa.stock, { wood: 10, food: 5 });
  r.equal('B stock after the trade', pb.stock, { food: 5, wood: 10 });
  r.ok('the offer is gone', !m.listOffers().some((o) => o.id === offer.id));
  r.throws('a second accept fails', () => m.acceptOffer(b.id, offer.id));

  // buyer without the goods: nothing moves
  const o2 = m.createOffer(a.id, { give: { items: { wood: 5 } }, want: { items: { iron: 50 } } });
  const sa = JSON.stringify(pa.stock), sb = JSON.stringify(pb.stock);
  r.throws('accept without the wanted goods is refused', () => m.acceptOffer(b.id, o2.id));
  r.equal('refused accept leaves B untouched', JSON.stringify(pb.stock), sb);
  r.equal('refused accept leaves A untouched (escrow kept)', JSON.stringify(pa.stock), sa);

  // cancel refunds the escrow
  r.throws('B cannot cancel A offer', () => m.cancelOffer(b.id, o2.id));
  r.succeeds('A cancels', () => m.cancelOffer(a.id, o2.id));
  r.equal('escrow refunded on cancel', pa.stock.wood, 10);
  const directed = m.createOffer(a.id, { give: { items: { wood: 3 } }, want: { items: {} }, to: 'Bob' });
  r.equal('a gift escrows too', pa.stock.wood, 7);
  r.succeeds('the addressee declines', () => m.cancelOffer(b.id, directed.id));
  r.equal('decline refunds the giver', pa.stock.wood, 10);

  // blueprint sale
  clearNodes(w, a);
  clearNodes(w, b);
  pa.stock.wood = 60;
  const design = [box(3, 0, 3, 3, 1.5, 0.3), box(3, 1.5, 3, 3, 0.3, 0.3)];
  w.placeParts(a.id, design);
  const bp = r.succeeds('A saves a blueprint', () => w.saveBlueprint(a.id, 'Wall'));
  r.equal('blueprint cost = parts cost', bp?.cost?.wood, design.reduce((s, p) => s + partCost(p), 0));
  pb.stock.food = 10;
  const aFood = pa.stock.food || 0;
  const sale = r.succeeds('A offers the blueprint for 4 food', () => m.createOffer(a.id, { give: { blueprints: [bp.id] }, want: { items: { food: 4 } } }));
  r.succeeds('B buys it', () => m.acceptOffer(b.id, sale.id));
  const bBps = w.landState(b.id).blueprints;
  r.equal('B owns one blueprint', bBps.length, 1);
  r.ok('B got a copy with a new id', bBps[0] && bBps[0].id !== bp.id, bBps[0]);
  r.equal('A still has its blueprint', w.landState(a.id).blueprints.length, 1);
  r.equal('A was paid 4 food', (pa.stock.food || 0) - aFood, 4);
  const dry = r.succeeds('B prices its copy on its own land', () => w.placeBlueprint(b.id, bBps[0].id, { x: 4, z: 4, dryRun: true }));
  r.equal('copy costs the same', dry?.cost, bp.cost);
  r.throws('A cannot place B copy', () => w.placeBlueprint(a.id, bBps[0].id, { x: 4, z: 4, dryRun: true }));

  r.metric('stocksAfter', { a: { ...stockOf(w, a) }, b: { ...stockOf(w, b) } });
  return r.result();
}
