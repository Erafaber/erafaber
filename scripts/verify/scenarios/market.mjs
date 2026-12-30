// (market) Trade between two lands: an offer puts its goods aside at once, an acceptance moves both sides' goods, whole or not at all; what is cancelled or declined comes back; a blueprint sold is a copy that works
// on the buyer's land, and the seller keeps his. The World of the chain in memory, by the AI's tools of both; no good is made or lost on the way. What is not one's to take is refused by the keeper of the market itself,
// for an order signed past the page (lib/rules-world.mjs).
import { Report } from '../lib/check.mjs';
import { box, costOf } from '../lib/rules-numbers.mjs';
import { RulesWorld, refused, taken, tool } from '../lib/rules-world.mjs';

export const name = 'market';
export const description = 'offer and accept move goods, escrow refund on cancel, blueprint sale';

const offer = (give, want, more = {}) => tool('market_offer', { give, want, ...more }), accept = (id) => tool('market_accept', { offer_id: id }), cancel = (id) => tool('market_cancel', { offer_id: id });
const DEAL = 6;   // seconds within which the goods of a deal are in both stocks

export async function run() {
  const r = new Report(), w = new RulesWorld({ names: ['Alice', 'Bob'], plots: [6, 7], seed: 3 }), [a, b] = w.players, stock = (p) => p.land().stock, listed = (p, id) => p.must(tool('market_list')).offers.some((o) => o.id === id);
  /** The goods of both and what lies in their offers, together. */
  const all = () => { const out = {}; for (const p of [a, b]) for (const bag of [p.land().stock, p.land().escrow]) for (const [k, n] of Object.entries(bag)) out[k] = (out[k] ?? 0) + n; return out; }, settled = (p, want) => { w.run(DEAL, () => JSON.stringify(Object.entries(p.stockNow).sort()) === JSON.stringify(Object.entries(want).sort())); return stock(p); };
  /** An order to trade that the key signs past the page, till the market has answered it: refused when it changes nothing. The land takes it or not; the keeper of the market decides. */
  const signed = (p, order) => (g) => { const was = JSON.stringify([stock(a), stock(b), a.shown.offers]), x = g.trade(p.plot, order); w.run(DEAL); const now = JSON.stringify([stock(a), stock(b), a.shown.offers]); return { ending: x.ending !== 0 || was === now ? 1 : 0, text: x.text || 'the market changed nothing' }; };

  // an offer and its acceptance
  a.stock({ wood: 20 }); b.stock({ food: 10 }); const first = taken(r, 'A offers 10 wood for 5 food', a, offer({ items: { wood: 10 } }, { items: { food: 5 } }));
  r.equal('escrow takes the wood from A at once', [stock(a).wood, a.land().escrow], [10, { wood: 10 }]); r.ok('the offer is listed', [a, b].every((p) => listed(p, first?.id)));
  refused(r, 'A cannot accept its own offer', a, accept(first.id), /your own offer/i, signed(a, { offer: first.id, type: 'accept' })); taken(r, 'B accepts', b, accept(first.id));
  r.equal('A stock after the trade', settled(a, { food: 5, wood: 10 }), { food: 5, wood: 10 }); r.equal('B stock after the trade', settled(b, { food: 5, wood: 10 }), { food: 5, wood: 10 }); r.equal('nothing was made or lost', all(), { food: 10, wood: 20 });
  r.ok('the offer is gone', ![a, b].some((p) => listed(p, first.id))); refused(r, 'a second accept fails', b, accept(first.id), /not found/, signed(b, { offer: first.id, type: 'accept' }));

  // who has not the goods wanted
  const dear = a.must(offer({ items: { wood: 5 } }, { items: { iron: 50 } })), sa = stock(a), sb = stock(b);
  refused(r, 'accept without the wanted goods is refused', b, accept(dear.id), /not enough|missing/i, signed(b, { offer: dear.id, type: 'accept' })); w.run(DEAL); r.equal('refused accept leaves B untouched', stock(b), sb); r.equal('refused accept leaves A untouched (escrow kept)', [stock(a), a.land().escrow], [sa, { wood: 5 }]);
  r.ok('... and the offer open', listed(b, dear.id));

  // what is taken back
  refused(r, 'B cannot cancel A offer', b, cancel(dear.id), /./, signed(b, { offer: dear.id, type: 'cancel' })); r.ok('... which is still open', listed(a, dear.id)); taken(r, 'A cancels', a, cancel(dear.id)); r.equal('escrow refunded on cancel', settled(a, { food: 5, wood: 10 }), { food: 5, wood: 10 });
  const gift = a.must(offer({ items: { wood: 3 } }, {}, { to: 'Bob' })); r.equal('a gift escrows too', stock(a).wood, 7); r.equal('... and names whom it is for', b.shown.offers.map((o) => [o.id, o.to]), [[gift.id, 'Bob']]);
  taken(r, 'the addressee declines', b, cancel(gift.id)); r.equal('decline refunds the giver', settled(a, { food: 5, wood: 10 }), { food: 5, wood: 10 }); r.equal('nothing was made or lost in all that', all(), { food: 10, wood: 20 });

  // a blueprint is sold
  a.clear(); b.clear(); a.goods({ wood: 50 }); b.goods({ food: 5 }); const design = [box(3, 0, 3, 3, 1.5, 0.3), box(3, 1.5, 3, 3, 0.3, 0.3)], cost = costOf(design); a.must(tool('place_parts', { parts: design }));
  const papers = (p) => p.must(tool('list_blueprints')).blueprints ?? p.must(tool('list_blueprints')), bp = taken(r, 'A saves a blueprint', a, tool('save_blueprint', { name: 'Wall' })); r.equal('blueprint cost = parts cost', bp?.cost, cost);
  const food = stock(a).food ?? 0, his = stock(b).food, sale = taken(r, 'A offers the blueprint for 4 food', a, offer({ blueprints: [bp.id] }, { items: { food: 4 } }));
  refused(r, 'B cannot place it before he bought it', b, tool('place_blueprint', { blueprint_id: bp.id, x: 4, z: 4 }), /not found/); taken(r, 'B buys it', b, accept(sale.id)); w.run(DEAL, () => b.shown.land.blueprints.length > 0 && a.stockNow.food === food + 4);
  const [mine] = papers(b); r.equal('B owns one blueprint', papers(b).length, 1); r.equal('... of A, by its name and size', [mine?.name, mine?.author, mine?.partCount].map((x) => x?.untrusted_text ?? x), ['Wall', 'Alice', design.length]); r.equal('A still has its blueprint', papers(a).map((p) => p.id), [bp.id]);
  r.equal('A was paid 4 food', [stock(a).food - food, his - stock(b).food], [4, 4]);
  // the copy is B's own: it works where A's is gone or never was
  const spot = { blueprint_id: mine?.id, x: 4, z: 4 }, dry = taken(r, 'B prices its copy on its own land', b, tool('place_blueprint', { ...spot, dry_run: true })); r.equal('copy costs the same', dry?.cost, bp.cost); b.goods({ wood: 20 }); const wood = stock(b).wood;
  const built = taken(r, 'B builds from its copy', b, tool('place_blueprint', spot)); r.equal('... two parts at that cost', [built?.placed, b.ground.parts.map((p) => [p.sx, p.sy, p.sz]), wood - stock(b).wood], [design.length, design.map((p) => [p.sx, p.sy, p.sz]), cost.wood]);
  const second = b.must(tool('save_blueprint', { name: 'Only of B' })); refused(r, 'A cannot place B copy', a, tool('place_blueprint', { blueprint_id: second.id, dry_run: true, x: 4, z: 4 }), /not found/);
  r.metric('stocksAfter', { a: stock(a), b: stock(b) }); r.metric('ids', { a: bp.id, b: mine?.id }); return r.result();
}
