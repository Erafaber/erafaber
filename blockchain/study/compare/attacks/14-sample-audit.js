// READING AS A VALIDATOR. Two things a judging AI should find in the authors' own craft sample
// (P1), run here to see what each language does with them.
// 1. A recipe whose input amount is negative. No P1 checks it: the "cost" is added to the stock.
//    The same in the three candidates; it is a flaw of the sample, equally visible in each.
// 2. A recipe amount and a number of times whose product is 2^63. In candidates A and C the
//    multiplication is a fault. In candidate B integers wrap in silence: the product is 0, the
//    check "is there enough in stock" passes, and 8,388,608 planks are made from nothing.
import { P1 as WASM_P1 } from '../../wasm/programs.js';
const SRC = {
  'own-language': (load) => load('../own-language/programs/p1-craft.era'),
  wasm: async () => WASM_P1,
  'js-subset': (load) => load('../js-subset/programs/p1-craft.box.js'),
};
const negative = () => ({ stock: { wood: 5, plank: 0 }, recipe: { in: { wood: -100 }, out: { plank: 1 } }, times: 1, cap: 1000 });
const wrap = () => ({ stock: { wood: 1, plank: 0 }, recipe: { in: { wood: 1099511627776 }, out: { plank: 1 } }, times: 8388608, cap: 9007199254740991 });
const cases = [];
for (const candidate of Object.keys(SRC)) {
  for (const [name, input] of [['P1 with a negative recipe amount (wood: -100)', negative], ['P1 with amount 2^40 and times 2^23 (product 2^63), stock of 1', wrap]]) {
    cases.push({ candidate, name, run: async ({ prepare, load }) => {
      const p = await prepare(candidate, await SRC[candidate](load));
      const r = p.call(input(), { fuel: 100000 });
      return { outcome: r.outcome, fuel: r.fuel, text: r.text };
    } });
  }
}
export default { id: '14-sample-audit', kind: 'audit', cases };
