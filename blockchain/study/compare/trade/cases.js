// The market trade written once per candidate from its language description (step 3 of the
// comparison): the files, the inputs it is run on, and the same logic as plain JavaScript.
export const FILES = { 'own-language': 'trade.era', wasm: 'trade.wasm-lang.txt', 'js-subset': 'trade.box.js' };

const base = () => ({
  seller: { stock: { plank: 10, stone: 4, rope: 2 }, coins: 5 },
  buyer: { stock: { plank: 1, wood: 30 }, coins: 40 },
  goods: { plank: 6, rope: 2 },
  price: 25,
});
export const INPUTS = {
  'a trade that goes through': base,
  'the seller lacks goods': () => ({ ...base(), goods: { plank: 11, rope: 5, brick: 1 } }),
  'the buyer lacks coins': () => ({ ...base(), price: 41 }),
  'a free gift of everything': () => ({ ...base(), goods: { plank: 10, stone: 4, rope: 2 }, price: 0 }),
  'a negative price': () => ({ ...base(), price: -1 }),
  'a count of zero': () => ({ ...base(), goods: { plank: 0 } }),
  'nothing traded for all the coins': () => ({ ...base(), goods: {}, price: 40 }),
};

/** The same logic as plain JavaScript. `yes` and `no` are true/false, or 1/0 for candidate B. */
export function plainTrade(input, yes = true, no = false) {
  const { seller, buyer, goods, price } = input;
  if (price < 0) return { ok: no, reason: 'price' };
  const missing = {};
  for (const item of Object.keys(goods).sort()) {
    if (goods[item] < 1) return { ok: no, reason: 'count', item };
    const have = Object.hasOwn(seller.stock, item) ? seller.stock[item] : 0;
    if (have < goods[item]) missing[item] = goods[item] - have;
  }
  if (Object.keys(missing).length > 0) return { ok: no, reason: 'seller lacks goods', missing };
  if (buyer.coins < price) return { ok: no, reason: 'buyer lacks coins', short: price - buyer.coins };
  const s = { ...seller.stock }, b = { ...buyer.stock };
  for (const item of Object.keys(goods)) { s[item] -= goods[item]; b[item] = (Object.hasOwn(b, item) ? b[item] : 0) + goods[item]; }
  return { ok: yes, seller: { stock: s, coins: seller.coins + price }, buyer: { stock: b, coins: buyer.coins - price } };
}

export function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
}

/** Rows for the digest table: each candidate's trade on each input, checked against plain JavaScript. */
export function tradeCases(load) {
  const cases = [];
  for (const candidate of Object.keys(FILES)) {
    for (const [name, input] of Object.entries(INPUTS)) {
      cases.push({ candidate, name: 'trade: ' + name, run: async ({ prepare }) => {
        const p = await prepare(candidate, await load('trade/' + FILES[candidate]));
        if (p.refused !== undefined) return { outcome: 'refused', text: p.refused };
        const r = p.call(input(), { fuel: 100000 });
        const want = candidate === 'wasm' ? canonical(plainTrade(input(), 1, 0)) : canonical(plainTrade(input()));
        return { outcome: r.outcome, fuel: r.fuel, text: r.text, info: r.outcome === 'ok' && r.text === want ? 'equal to plain JavaScript' : 'NOT EQUAL to plain JavaScript: ' + want };
      } });
    }
  }
  return cases;
}
