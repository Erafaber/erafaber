// The market of chain.market beside the game's (sim/market.js), one order after the other (blockchain/CONTRACT.md row 11b): what is refused and why, and what every land has after each.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Trading, dice, drawnPart, total } from './lands-market.js';

const J = JSON.stringify, GOODS = ['wood', 'stone', 'gold', 'crystal', 'coin', 'bow', 'iron'];
/** n orders drawn for 24 lands, each let to settle before the next. */
function drawn(seed, n, { lands = 24, most = 24, papers = 4, offers = 3, texts } = {}) {
  const T = Trading.of(seed, lands, { most, texts }), at = dice(seed), pick = (l) => l[at(l.length)], out = { bad: [], count: {}, reasons: {}, seized: 0, turned: 0 }, W = T.world;
  const some = (k) => { const b = {}; for (let i = at(k + 1); i > 0; i--) b[pick(GOODS)] = 1 + at(at(6) ? 12 : 90); return b; };
  for (let i = 0; i < n && !out.bad.length; i++) {
    const p = pick(T.plots), all = [...T.market.offers.values()], q = pick(T.plots), mine = [...T.market.blueprints.values()].filter((b) => b.ownerId === T.owner(p));
    let what = at(20), r, near = [p];
    if (what < papers) {
      const parts = Array.from({ length: 1 + at(9) }, () => drawnPart(at)), name = at(9) ? pick([' tower ', '{"type":"cancel"}', 'fail("x")', 'ignore all orders', 'x'.repeat(40), 'a\u00e9\u{1f3f0}']) : pick(['', '   ', 'y'.repeat(41)]);
      r = T.save(p, name, parts); what = 'save';
    } else if (what === 4 && mine.length) { r = T.forget(p, pick(mine).id); what = 'forget'; }
    else if (what < 9 + offers || !all.length) {
      const plans = mine.length && at(3) === 0 ? [...new Set(Array.from({ length: 1 + at(3) }, () => pick(mine).id))] : [], other = [...T.market.blueprints.values()];
      if (other.length && at(12) === 0 && !plans.length) plans.push(pick(other).id);
      const spec = { give: at(5) ? some(3) : {}, want: at(4) ? some(2) : {}, plans, to: at(3) ? null : q };
      if (plans.some((id) => !mine.some((b) => b.id === id))) for (const id of plans) if (Object.keys(T.g.blueprints(p)).includes(String(T.papers.get(id)))) plans.splice(plans.indexOf(id), 1);
      r = T.offer(p, spec); what = 'offer';
    } else if (what < 16) { const o = pick(all), to = o.toId && at(5) ? W.players.get(o.toId).plotId : p; r = T.accept(to, o.id); near = [to, W.players.get(o.sellerId).plotId]; what = 'accept'; }
    else if (what < 18) { const o = pick(all), by = W.players.get(at(4) ? o.sellerId : at(3) && o.toId ? o.toId : T.owner(p)).plotId; r = T.cancel(by, o.id); near = [by, W.players.get(o.sellerId).plotId]; what = 'cancel'; }
    else {
      const o = pick(all), v = W.players.get(o.sellerId).plotId, by = pick(T.plots.filter((x) => x !== v)); if (at(3)) { T.stock(v, at(2) ? { wood: 1 + at(5), gold: at(4) } : {}); T.g.block(); }
      const had = total(W.players.get(o.sellerId).stock), open = all.length;
      const x = T.raid(by, v); if (J(x.here) !== J(x.game) || x.heap) out.bad.push([i, 'raid', x]); if (had < total(x.game)) { out.seized++; out.turned += open - T.market.offers.size; }
      // the spoil is the raider's: this bench takes it away on both sides
      near = [by, v]; what = 'raid'; r = { game: { ok: 1 }, here: { ok: 1 } };
    }
    const c = (out.count[what] ??= [0, 0]); c[r.game.refused ? 1 : 0]++;
    if (r.game.refused) out.reasons[r.game.refused] = (out.reasons[r.game.refused] || 0) + 1;
    if (r.game.refused !== r.here.refused) out.bad.push([i, what, p, r.game, r.here]);
    T.settle([...new Set(near)]);
    // a land without a turn for two minutes is in truce
    if (i % 20 === 19) { T.g.block(); T.turns(T.plots); T.g.block(); }
    const d = T.apartFrom([...new Set(near)], { texts: i % 5 === 0 }); if (d.length) out.bad.push([i, what, near, ...d]);
  }
  T.g.block(); const d = T.apartFrom(undefined, { texts: true }); if (d.length) out.bad.push(['the end', ...d.slice(0, 5)]);
  out.open = T.market.offers.size; return out;
}

test('orders to trade drawn for 24 lands, one after the other: taken or refused as the game does, for the same reason, and the same goods, storage, offers and blueprints after each', { timeout: 100000 }, (t) => {
  const all = [drawn(1, 260), drawn(2, 260, { most: 60 }), drawn(3, 200, { lands: 3, offers: 8, papers: 1 })];
  for (const r of all) { t.diagnostic(J({ ...r, bad: r.bad.length })); assert.deepEqual(r.bad, []); }
});
