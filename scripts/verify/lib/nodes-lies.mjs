// The blocks of a play (lib/nodes-play.mjs) changed one way each, and a node that is shown each of them before the true block of its height; and a copy of the World that is not what its block says.
import { canon, parseCanon } from '../../../blockchain/src/canon.js';
import { readBlock } from '../../../blockchain/src/chain.js';
import { Node } from '../../../blockchain/src/node.js';
import { CLAIMS } from '../../../blockchain/game/lands.js';
import { forged } from '../../../blockchain/test/keepers-bench.js';

const swapped = (list, i, j) => list.map((x, k) => (k === i ? list[j] : k === j ? list[i] : x));
/** Another digit in the place of the first. */
const other = (hex) => (hex[0] === '0' ? '1' : '0') + hex.slice(1);

/** [{height, text: the changed block, what, why: what a node must say of it}], of blocks spread over the play. ahead: seconds a block may be ahead of a node's clock. */
export async function lies(P, ahead) {
  const blocks = P.texts.map((t) => readBlock(t, 9).block), out = [], taken = new Set(), who = (b) => (b.author === P.founder.pub ? P.founder : P.person(b.author).who);
  /** The first block from `from` on of which fn gives something: {b, x}. */
  const first = (what, from, fn) => { for (const b of blocks.slice(from)) { const x = taken.has(b.height) ? null : fn(b); if (x) { taken.add(b.height); return { b, x }; } } throw new Error('the play has no block with ' + what); };
  const lie = async (what, why, { b }, change, signed = true) => { out.push({ height: b.height, text: await forged(P.texts[b.height - 1], change, signed ? who(b) : null), what, why }); };
  const pair = (fn) => (b) => { for (let i = 0; i < b.orders.length; i++) for (let j = i + 1; j < b.orders.length; j++) if (fn(b.orders[i], b.orders[j])) return [i, j]; return null; };
  const claim = (o) => o.kind === 'call' && o.program === CLAIMS && o.entry === 'claim';

  { const f = first('two claims', 0, pair((x, y) => claim(x) && claim(y))); await lie('two claims of a land the other way round, signed anew by its writer', 'receipt', f, (b) => ({ orders: swapped(b.orders, ...f.x) })); }
  { const f = first('orders of two lands', 25, pair((x, y) => x.signer !== y.signer)); await lie('the orders of two lands the other way round, as whoever passes it on could', 'signature', f, (b) => ({ orders: swapped(b.orders, ...f.x), receipts: swapped(b.receipts, ...f.x) }), false); }
  { const f = first('an order', 35, (b) => b.orders.length > 0); await lie('an order whose signature has another digit, signed anew by its writer', 'order: the signature', f, (b) => ({ orders: b.orders.map((o, i) => (i === 0 ? { ...o, sig: other(o.sig) } : o)) })); }
  { const f = first('two orders of a land', 45, pair((x, y) => x.signer === y.signer)); await lie('two orders of one land the other way round, signed anew by its writer', 'order: a gap', f, (b) => ({ orders: swapped(b.orders, ...f.x) })); }
  await lie('another block before it, signed anew by its writer', 'previous hash', first('nothing', 55, () => true), (b) => ({ prev: other(b.prev) }));
  await lie('a second further ahead than a clock may be wrong', 'future', first('nothing', 75, () => true), (b) => ({ at: b.at + ahead + 1 }));
  await lie('another state than its orders give, signed anew by its writer', 'state digest', first('nothing', 85, () => true), (b) => ({ state: other(b.state) }));
  return out.sort((a, b) => a.height - b.height);
}

/** A node with nothing but the genesis is given every block, and before the true ones the changed: [{height, same: is it where it was, why}] of each lie, the node, and what it said of the first true block it refused. Its clock says the second of the block it is given. */
export async function shown(P, list) {
  let second = 0; const node = await Node.create({ clock: () => P.genesis.t0 + second * 1000, genesis: P.genesis }), said = [];
  for (const [i, text] of P.texts.entries()) {
    second = readBlock(text, 9).block.at;
    for (const l of list) if (l.height === i + 1) { const before = canon(node.head), r = await node.receive(l.text); said.push({ height: r.ok ? 'taken' : r.height, same: canon(node.head) === before, why: r.why === 'order' ? 'order: ' + r.text : r.why }); }
    const r = await node.receive(text); if (!r.ok) return { bad: r, node, said };
  }
  return { bad: null, node, said };
}

/** A copy of the World in which a land holds one plank more. */
export function richer(copy) {
  let done = 0; const state = canon(parseCanon(copy.state).map(([k, v]) => { if (done || !/^chain\.land\.[0-9a-f]{64}\/stock$/.test(k)) return [k, v]; const s = parseCanon(v); if (!(s.goods?.plank > 0)) return [k, v]; done++; return [k, canon({ ...s, goods: { ...s.goods, plank: s.goods.plank + 1 } })]; }));
  if (done !== 1) throw new Error('no land holds a plank'); return { ...copy, state };
}
