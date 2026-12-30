// The market beside the game (blockchain/CONTRACT.md row 11b), shared by the lands-market*.test.js: the offers, gifts, accepts, cancels, raids and blueprints of a World of the old game (tape.js) and
// of the same one as programs, orders given to both and what each land has afterwards compared. Node only: it reads the game.
import { CONFIG } from '../game/rules.js';
import { Pair, bare, dice, drawnPart, gameWorld } from './lands-build.js';
import { goodsOf, tell } from './lands-war.js';
import { refusal } from './tape.js';
import { toD } from '../game/numbers.mjs';
import { canon } from '../src/canon.js';
import { frameOf } from '../game/load.js';
import { MARKET, MARKET_INBOX, PLANS, plansParts } from '../game/lands.js';

export { bare, dice, drawnPart, goodsOf, tell };
const J = JSON.stringify, bag = (b) => Object.fromEntries(Object.entries(b).filter(([, v]) => v > 0).sort());
export const total = (b) => Object.values(b).reduce((n, v) => n + v, 0);
/** Why something was refused, by kind: the game's words and the programs' for the same rule. */
const REASONS = [
  ['empty', /something in give or in want/], ['own', /accept your own offer/], ['self', /offer to yourself/], ['gift', /gift \(/], ['parts', /parts of blueprints|blueprint parts/], ['offers', /\d+ open offers/], ['gone', /no such offer|Offer ".*" not found/],
  ['addressed', /addressed to another land|directed to another player/], ['short', /missing/], ['room', /your storage would/i], ['seller', /seller has no storage/], ['collection', /collection.* is full/],
  ['blueprint', /not (found )?in your collection/], ['cancel', /only the seller/i], ['blueprints', /at most 50 blueprints/], ['name', /name/],
];
export const kindOf = (text) => (REASONS.find(([, r]) => r.test(text)) || ['?' + text])[0];
/** Both ends of a trade in plain words, or what the game's error says; faults of a test itself pass. */
function asked(f) { try { return { ok: f() }; } catch (e) { if (e instanceof TypeError || e instanceof ReferenceError || e instanceof RangeError) throw e; const text = refusal(e); return { refused: kindOf(text), text }; } }

export class Trading extends Pair {
  /** n lands, each with a stock of its own drawn by `seed`. */
  static of(seed, n, { goods = ['wood', 'stone', 'gold', 'crystal', 'coin', 'bow', 'iron'], most = 30, texts, ticks = 1 } = {}) {
    const w = gameWorld(seed, n), at = dice(seed * 131), T = new Trading({ ...w, ticks, ...(texts ? { texts } : {}) });
    T.plots = w.plots; T.offers = new Map(); T.papers = new Map(); T.at = at;
    for (const p of w.plots) T.stock(p, Object.fromEntries(goods.map((k) => [k, at(most)])));
    T.g.block();
    return T;
  }
  get market() { return this.world.market; }
  /** One order to both; map: what of the two answers belongs together. -> {here, game}: {ok} or {refused: kind, text} */
  both(game, run, map = () => {}) {
    const a = asked(game), b = run.ending === 0 ? { ok: run.result } : { refused: kindOf(run.text), text: run.text };
    if (a.ok && b.ok) map(a.ok, b.ok);
    return { game: a, here: b, run };
  }
  offer(p, { give = {}, want = {}, plans = [], to = null }) {
    const W = this.world, mine = plans.map((id) => this.papers.get(id));
    return this.both(() => this.market.createOffer(this.owner(p), { give: { items: { ...give }, blueprints: plans }, want: { items: { ...want } }, to: to === null ? null : W.players.get(this.owner(to)).name }),
      this.g.trade(p, { type: 'offer', give, want, plans: mine, ...(to === null ? {} : { to }) }), (a, b) => this.offers.set(a.id, b.offer));
  }
  accept(p, id) { return this.both(() => this.market.acceptOffer(this.owner(p), id), this.g.trade(p, { type: 'accept', offer: this.offers.get(id) || 'none' })); }
  cancel(p, id) { return this.both(() => this.market.cancelOffer(this.owner(p), id), this.g.trade(p, { type: 'cancel', offer: this.offers.get(id) || 'none' })); }
  save(p, name, parts) {
    const low = Math.min(...parts.map((q) => q.y)), up = parts.map((q) => ({ ...q, y: Math.round((q.y - low) * 1000) / 1000 }));
    return this.both(() => this.market.saveBlueprint(this.owner(p), name, up), this.g.plans(p, 'save', { name, parts: plansParts(parts) }), (a, b) => this.papers.set(a.id, b.id));
  }
  forget(p, id) { return this.both(() => { this.market.deleteBlueprint(this.owner(p), id); return true; }, this.g.plans(p, 'forget', { id: this.papers.get(id) ?? 0 })); }
  /** A unit of p stands at the stockpile of q with nothing, sent to raid it; the game's steals at once, the land's asks in its next turn. -> what each has got, once it lies in its hands */
  raid(p, q) {
    const g = this.g, W = this.world, u = [...W.units.values()].find((x) => x.plotId === p), was = g.own(p, 'units');
    u.carry = {}; W._steal(u, W.plots[q]); const game = bag(u.carry); u.carry = {};
    stand(g, p, q, [u.id]);
    g.block(); this.turns([p]); this.settle([p, q]);
    const here = bag(g.own(p, 'units').find((x) => x.id === u.id).carry), heap = (g.own(p, 'loot') || []).length;
    g.put(p, 'units', was); g.block();
    return { here, game, heap };
  }
  turns(plots) { for (const p of plots) { const r = this.g.turn(p); if (r.ending !== 0) throw new Error(`the turn of ${p}: ${r.text} (line ${r.line})`); } }
  /** Blocks in which these lands have their turns, till nothing between them and the keeper is under way. */
  settle(plots) {
    const g = this.g, open = () => plots.some((p) => { const d = g.dealings(p); return d.asks.length || d.came.length || Object.keys(g.own(p, 'mail') || {}).length; });
    let n = 0;
    do { g.block(); this.turns(plots); } while ((open() || g.waiting.length) && ++n < 12);
    if (n >= 12) throw new Error('it does not settle: ' + J(plots.map((p) => g.dealings(p))));
    for (const p of plots) while (g.bought(p).length) { const r = g.plans(p, 'take'); if (r.ending) throw new Error(r.text); this.taken(p, r.result.took); g.block(); }
    g.block();
    return n;
  }
  /** The game's copies of blueprints bought get the numbers the buyer's collection gave them, in their order. */
  taken(p, took) {
    const mine = [...this.market.blueprints.values()].filter((b) => b.ownerId === this.owner(p) && !this.papers.has(b.id));
    took.forEach((t, i) => this.papers.set(mine[i].id, t.id));
  }
  /** What of these lands differs from the game's: goods, storage in use, open offers, blueprints with their parts; [] nothing. */
  apartFrom(plots = this.plots, { texts = false } = {}) {
    const g = this.g, W = this.world, out = [], eq = (what, a, b) => { if (J(a) !== J(b)) out.push(`${what}: ${J(a)}, in the game ${J(b)}`); };
    const ids = new Map([...this.offers].map(([a, b]) => [b, a]));
    for (const p of plots) {
      const who = this.owner(p), s = g.own(p, 'stock');
      eq('goods of ' + p, bag(s.goods), bag(W.players.get(who).stock));
      eq('storage of ' + p, s.room - total(s.goods), W._cap(who) - W._used(who));
      const mine = Object.entries(g.blueprints(p)).map(([n, b]) => [Number(n), b.name, b.author, b.parts, b.cost]).sort((a, b) => a[0] - b[0]);
      eq('blueprints of ' + p, mine, [...this.market.blueprints.values()].filter((b) => b.ownerId === who).map((b) => [this.papers.get(b.id), b.name, this.authorOf(b), b.partCount, Object.fromEntries(Object.entries(b.cost).sort())]).sort((a, b) => a[0] - b[0]));
      if (texts) for (const b of this.market.blueprints.values()) if (b.ownerId === who) {
        // the game's corner is kept to a millionth, the land's to 1/10,000: all parts are shifted by the same less than that
        const here = g.blueprint(p, this.papers.get(b.id)).parts, there = plansParts(b.parts); if (here.length !== there.length || here.some((q, i) => q.some((v, k) => (k === 2 || k === 4 ? Math.abs(v - there[i][k]) > 1 : k === 8 ? (v - there[i][k]) % 360000 !== 0 : v !== there[i][k])))) out.push(`the parts of ${b.id}`);
      }
    }
    const some = new Set(plots), show = (o) => J([o.by, bag(o.give), bag(o.want), o.to]);
    const here = g.offers().filter((o) => some.has(o.by)).map((o) => [ids.get(o.id) || o.id, show(o)]).sort(), there = [...this.market.offers.values()].map((o) => [o.id, show({ by: W.players.get(o.sellerId).plotId, give: o.give.items, want: o.want.items, to: o.toId ? W.players.get(o.toId).plotId : -1 })]).filter(([, s]) => some.has(JSON.parse(s)[0])).sort();
    eq('offers', here, there);
    return out;
  }
  authorOf(b) { const p = [...this.world.players.values()].find((x) => x.name === b.author); return this.g.owners.get(p.plotId); }
}
/** These units of p stand at the stockpile of q with nothing in their hands, sent to raid it: their land's next turn asks. */
export function stand(g, p, q, ids) {
  const f = frameOf(g.num, p), t = frameOf(g.num, q), at = g.own(q, 'land').stockpile;
  g.put(p, 'units', g.own(p, 'units').map((x) => (ids.includes(x.id) ? { ...x, carry: {}, dug: [], ask: false, care: {}, needs: x.needs.map(() => toD(100)), loaded: false, order: { type: 'raid', plotId: q }, state: 'raiding', x: t.x + at[0] - f.x, z: t.z + at[1] - f.z } : x)));
}
/** All goods of the World, and n of each of the first `kinds`. */
export const GOODS = ['bow', 'brick', 'clay', 'coal', 'coin', 'crossbow', 'crystal', 'fiber', 'food', 'glass', 'gold', 'iron', 'iron_ore', 'iron_tools', 'plank', 'rope', 'sand', 'stone', 'stone_tools', 'wood'];
export const each = (n, kinds = GOODS.length) => Object.fromEntries(GOODS.slice(0, kinds).map((k) => [k, n]));
/**
 * Three lands whose keys at the keeper are as full as orders can make them, written as the keeper writes them, at a height of eight digits: A asks, B and V have offers. open: offers of each (A one less), of
 * `kinds` kinds of n goods and three blueprints; taken, untaken: records it has taken that are still listed, and not taken yet; line: characters of each of the twelve lines said; owed: loads that wait for A; texts: other programs.
 * asks(list): these requests are A's next (offer, accept(i) of V, cancel('A' | 'B' | 'V', i), gone: an accept of no offer); empty(): B and V have nothing in stock; raid(land, n): what n units of A at its
 * stockpile ask; run(effects): A's message in the fuel the inbox gives.
 */
export function crammed({ open = 20, kinds = 20, n = 99999, taken = 24, untaken = 0, line = 80, owed = 0, texts } = {}) {
  const bits = GOODS.slice(0, kinds).reduce((k, _, i) => k + 2 ** i, 0);
  const T = Trading.of(7, 4, { texts }), g = T.g, [B, A, V] = [...T.plots].sort((a, b) => (g.name(a) < g.name(b) ? -1 : 1)), who = (p) => g.owners.get(p), plot = { A, B, V }; g.begunAt(5e7); g.block();
  const h = g.height, first = (h - 30) * 10, w = [], put = (k, v) => w.push([k, canon(v)]), bagged = each(n, kinds);
  for (const p of [A, B, V]) {
    g.put(p, 'stock', { goods: each(2e8), room: 9e10 }); const list = Array.from({ length: p === A ? open - 1 : open }, (_, i) => [first + i, 3, bits]), recs = Array.from({ length: taken + untaken }, (_, i) => [h - 2 - taken - untaken + i, 1999980, 1999980]);
    for (const [no] of list) put(`${MARKET}/offer/${p}.${no}`, { at: h - 9, by: p, give: bagged, no, parts: [1, 1, 1], plans: [1, 2, 3], to: p === A ? B : A, want: each(99998, kinds), who: who(p) });
    for (const [b] of recs) put(`${MARKET}/to/${p}/${b}`, [each(99999), 1999980, true]);
    put(`${MARKET}/at/${p}`, { hit: [h - 5, 40], open: list, pool: each(n * list.length, kinds), rec: h - 3, recs, took: 0 }); g.put(p, 'got', { m: h - 3 - untaken });
    put(`${MARKET}/said/${p}`, Array.from({ length: 12 }, (_, i) => [h - 3, `${p}.${first + i}`, 'x'.repeat(line)])); put(`${PLANS}.${who(p)}/sizes`, Object.fromEntries(Array.from({ length: 44 }, (_, i) => [i + 1, 1])));
  }
  put(`${MARKET}/titles/${A}`, [1, 2, 3].map((i) => [(h - 5) * 100 + i, who(V), i, 1, `${V}.${first}`]));
  if (owed) put(`${MARKET}/owed/${A}`, Array.from({ length: owed }, (_, i) => [h - 2, 'u99.' + i, each(1, 10), -1234567, -1234567]));
  g.state.apply(w); g.block(); const bag = each(99998, kinds), sum = kinds * 99999, fuel = MARKET_INBOX.fuel;
  return {
    T, g, A, B, V, offer: ['offer', bag, bag, B, [1, 2, 3], 3, bits], gone: ['accept', V + '.9', bag, sum, 3, 3], accept: (i) => ['accept', `${V}.${first + i}`, bag, sum, 3, 3], cancel: (of, i) => ['cancel', `${plot[of]}.${first + i}`],
    asks(list, p = A) { g.put(p, 'deal', { asks: list.map((a, i) => [(h + 1) * 10 + i, ...a]), last: (h + 1) * 10 + 9, sent: h }); g.block(); },
    empty() { for (const p of [B, V]) g.put(p, 'stock', { goods: {}, room: 9e10 }); g.block(); },
    raid: (p, units) => Array.from({ length: units }, (_, k) => [3, g.name(p) + '/', 'u98.' + k, 10, 1, g.height, p]),
    run: (effects = []) => g.call(MARKET, 'wake', null, null, fuel, { block: g.height, carry: [], from: g.name(A), fuel, number: 1, payer: who(A), value: canon(effects) }),
  };
}
/** The keys of chain.market: how many and how many characters. */
export const held = (g) => { const l = [...g.state.pairs()].filter(([k]) => k.startsWith(MARKET + '/')); return { keys: l.length, chars: l.reduce((n, [k, v]) => n + k.length + v.length, 0), most: Math.max(0, ...l.map(([, v]) => v.length)) }; };
export const GRID = CONFIG.GRID;
