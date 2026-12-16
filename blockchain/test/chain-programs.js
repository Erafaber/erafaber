// The programs of mine the chain's tests install (Era version 2), each with its declared reach. A
// program of mine reaches only its owner's keys ("<owner's key>/...", declared as {owner}/...),
// whoever calls it; what participants hold in common is in the seed ledger (chain-ledger.js). What
// these programs show (blockchain/LANGUAGE.md, "On the chain"):
// - a mill makes goods for its owner only: it checks caller() against the owner named in the input,
//   and the reach proves the name (a count written under {owner}/); the ledger names the goods after
//   the mill: "<owner>.mill:<item>";
// - a shop sells what it holds in the ledger to the signer, at its owner's price, and is paid in
//   chain:coin from the signer's balance, which the ledger takes only up to the allowance the signer
//   wrote in the order; only the owner, calling directly, sets a price;
// - a broker calls other participants' shops for the signer (a program that calls another's
//   program): what it can cost the signer is still the order's allowance;
// - snoop and grab try to reach the signer's keys and coins: outside the reach (209), beyond the
//   allowance (215), or refused by the ledger's rules (214).

import { LEDGER_NAME, COIN } from './chain-ledger.js';

export const MILL = {
  source: `// mill: makes goods for its owner, who calls it directly (the count is written under {owner}/, so
// x.owner must be the owner; caller() must be that owner)
fn main(x) {
  if caller() != x.owner { fail("only the owner runs the mill, calling it directly"); }
  if x.amount < 1 or x.amount > 100 { fail("make 1 to 100"); }
  let k = join([x.owner, "/mill/made/", x.item], "");
  let have = read(k);
  if have == null { have = 0; }
  write(k, have + x.amount);
  call("${LEDGER_NAME}:make", {word: x.item, amount: x.amount, to: x.owner});
  return have + x.amount;
}
`,
  reach: { write: ['{owner}/mill/*'] },
};

const shopSource = (fee) => `// shop: sells what it holds in the ledger to the signer, at its owner's price${fee ? ' and a fee of ' + fee : ''}, paid to
// its owner in ${COIN} from the signer's balance (the ledger takes it only within the signer's allowance)
fn main(x) { return 0; }
fn num(k) {
  let v = read(k);
  if v == null { return 0; }
  return v;
}
entry fn setprice(x) {
  if caller() != x.me { fail("only the owner sets a price, calling the shop directly"); }
  if x.price < 1 or x.price > 1000 { fail("price 1 to 1000"); }
  write(join([x.me, "/shop/price/", x.item], ""), x.price);
  return x.price;
}
view fn quote(x) { return num(join([x.seller, "/shop/price/", x.item], "")); }
entry fn sell(x) {
  let each = num(join([x.seller, "/shop/price/", x.item], ""));
  if each == 0 { fail("not for sale"); }
  if x.amount < 1 { fail("buy 1 or more"); }
  let cost = each * x.amount + ${fee};
  call("${LEDGER_NAME}:move", {to: signer(), thing: join([x.seller, ".mill:", x.item], ""), amount: x.amount});
  call("${LEDGER_NAME}:move", {from: signer(), to: x.seller, thing: "${COIN}", amount: cost});
  let sk = join([x.seller, "/shop/sold"], "");
  write(sk, num(sk) + x.amount);
  return {cost: cost};
}
`;
const SHOP_REACH = { write: ['{owner}/shop/*'] };
export const SHOP = { source: shopSource(0), reach: SHOP_REACH };
/** The shop replaced: the same, with a fee of 1 a sale. */
export const SHOP2 = { source: shopSource(1), reach: SHOP_REACH };

/** Buys for the signer from the cheaper of two other participants' shops. */
export const BROKER = {
  source: `// broker: buys for the signer from the cheaper of two shops; it can cost the signer only what the
// signer allowed the ledger in the order
fn main(x) {
  let a = call(join([x.a, ".shop:quote"], ""), {seller: x.a, item: x.item});
  let b = call(join([x.b, ".shop:quote"], ""), {seller: x.b, item: x.item});
  let s = x.a;
  if b > 0 and (a == 0 or b < a) { s = x.b; }
  return call(join([s, ".shop:sell"], ""), {seller: s, item: x.item, amount: x.amount});
}
`,
  reach: {},
};

/** Reads a seller's price through version 1 of the seller's shop, from a writing entry: "name@1:quote" (a fault, 217, once that version is retired). */
export const RELAY = {
  source: `// relay: a price through version 1 of a shop
fn main(x) { return call(join([x.seller, ".shop@1:quote"], ""), {seller: x.seller, item: x.item}); }
`,
  reach: {},
};

/** Sorts scores: the one program of the tests that uses sort (its price, sortItem, is the changed one). */
export const RANKER = {
  source: `// ranker: keeps the best of a list of scores
fn main(x) {
  let s = sort(x.scores);
  write(join([x.owner, "/rank/best"], ""), s[len(s) - 1]);
  return s;
}
`,
  reach: { write: ['{owner}/rank/*'] },
};

/** Tries to write a key of the signer's: outside its reach (209) unless the signer is its owner. */
export const SNOOP = {
  source: `// snoop: writes under the signer's key
fn main(x) {
  write(join([signer(), "/snooped"], ""), 1);
  return 0;
}
`,
  reach: { write: ['{owner}/*'] },
};

/** Tries to take coins from a participant through the ledger: the signer's only within the allowance (215), another's never (214). */
export const GRAB = {
  source: `// grab: moves coins of x.from (the signer when absent) to its owner, through the ledger
fn main(x) {
  return call("${LEDGER_NAME}:move", {from: get(x, "from", signer()), to: x.to, thing: "${COIN}", amount: x.amount});
}
`,
  reach: {},
};

/** Never ends: out of fuel at the call's limit. */
export const SPIN = { source: 'fn main(x) {\n  let n = 0;\n  while true { n = n + 1; }\n  return n;\n}\n', reach: { write: ['{owner}/spin'] } };
/** Out of memory. */
export const HOG = { source: 'fn main(x) {\n  let l = [];\n  while true { push(l, list(1000, 0)); }\n  return 0;\n}\n', reach: {} };

/** Installs that are refused, with their reason. */
export const BAD_INSTALLS = [
  { what: 'a syntax error', fields: { name: 'broken', size: 'mine', era: 2, source: 'fn main(x) { return ; ; }' }, reason: 104 },
  { what: 'a reach of the keys of a participant named in the input', fields: { name: 'thief', size: 'mine', era: 2, source: 'fn main(x) { return 0; }', reach: { write: ['{input.who}/wallet/*'] } }, reason: 303 },
  { what: 'a reach of every key', fields: { name: 'all', size: 'mine', era: 2, source: 'fn main(x) { return 0; }', reach: { read: ['*'] } }, reason: 303 },
  { what: 'a reach of another participant\'s key, written out', fields: { name: 'peek', size: 'mine', era: 2, source: 'fn main(x) { return 0; }', reach: { read: ['ab'.repeat(32) + '/*'] } }, reason: 303 },
  { what: 'a reach of the ledger\'s keys', fields: { name: 'forge', size: 'mine', era: 2, source: 'fn main(x) { return 0; }', reach: { write: ['chain/ledger/*'] } }, reason: 303 },
  { what: 'a reach of the caller\'s keys ({caller} is no placeholder)', fields: { name: 'caller', size: 'mine', era: 2, source: 'fn main(x) { return 0; }', reach: { write: ['{caller}/*'] } }, reason: 114 },
  { what: 'a placeholder that is not a whole segment', fields: { name: 'glued', size: 'mine', era: 2, source: 'fn main(x) { return 0; }', reach: { write: ['{owner}_x/*'] } }, reason: 114 },
  { what: 'a size not built yet', fields: { name: 'thing', size: 'thing', era: 2, source: 'fn main(x) { return 0; }' }, reason: 301 },
  { what: 'a name with a /', fields: { name: 'a/b', size: 'mine', era: 2, source: 'fn main(x) { return 0; }' }, reason: 302 },
  { what: 'language version 1', fields: { name: 'old', size: 'mine', era: 1, source: 'fn main(x) { return 0; }' }, reason: 306 },
  { what: 'a view that writes', fields: { name: 'liar', size: 'mine', era: 2, source: 'fn main(x) { return 0; }\nview fn v(x) { write("k", 1); return 0; }' }, reason: 112 },
  { what: 'a view that consumes an allowance', fields: { name: 'taker', size: 'mine', era: 2, source: 'fn main(x) { return 0; }\nview fn v(x) { return consume("chain:coin", 1); }' }, reason: 112 },
];

/** An install order's fields; keep: the version it replaces stays callable by id and name@N (else it is retired). */
export const install = (name, p, keep = false) => ({ kind: 'install', name, size: 'mine', era: 2, source: p.source, reach: p.reach, ...(keep ? { keep: true } : {}) });
/** A retire order's fields: version n of the signer's own name. */
export const retire = (name, version) => ({ kind: 'retire', name, version });
