// market trade (candidate C, "Boxscript"), written from the language description in
// ../../js-subset/REPORT.md alone.
// input: {seller: {stock, coins}, buyer: {stock, coins}, goods: {item: count}, price}
// The seller gives `goods` to the buyer and the buyer pays `price` coins to the seller, but only
// if the seller holds every item and the buyer holds the coins. Returns the two parties after the
// trade, or a refusal that says what is missing. Nothing else is touched.
function main(input) {
  const seller = input.seller;
  const buyer = input.buyer;
  const goods = input.goods;
  const price = input.price;
  if (type(price) !== "int" || price < 0) {
    return { ok: false, reason: "price" };
  }
  const missing = {};
  for (const item of keys(goods)) {
    const count = goods[item];
    if (type(count) !== "int" || count < 1) {
      return { ok: false, reason: "count", item: item };
    }
    const have = has(seller.stock, item) ? seller.stock[item] : 0;
    if (have < count) {
      missing[item] = count - have;
    }
  }
  if (len(missing) > 0) {
    return { ok: false, reason: "seller lacks goods", missing: missing };
  }
  if (buyer.coins < price) {
    return { ok: false, reason: "buyer lacks coins", short: price - buyer.coins };
  }
  const sellerStock = { ...seller.stock };
  const buyerStock = { ...buyer.stock };
  for (const item of keys(goods)) {
    const count = goods[item];
    sellerStock[item] -= count;
    buyerStock[item] = (has(buyerStock, item) ? buyerStock[item] : 0) + count;
  }
  return {
    ok: true,
    seller: { stock: sellerStock, coins: seller.coins + price },
    buyer: { stock: buyerStock, coins: buyer.coins - price },
  };
}
