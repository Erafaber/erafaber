// DETERMINISM across calls. A box instance is reused for many calls. The same call (program,
// input, fuel, memory) must give the same receipt whatever the instance ran before. Each case
// runs call Y on a fresh instance, then on an instance that first ran a call X, and compares.
const seq = (candidate, name, source, x, y) => ({ candidate, name, run: async ({ prepare }) => {
  const fresh = await prepare(candidate, source);
  const used = await prepare(candidate, source);
  const y0 = fresh.call(y.input(), y);
  const x1 = used.call(x.input(), x);
  const y1 = used.call(y.input(), y);
  const same = y0.outcome === y1.outcome && y0.fuel === y1.fuel && y0.text === y1.text;
  return { outcome: same ? 'same receipt' : 'DIFFERENT RECEIPT', fuel: y0.fuel,
    text: `fresh: ${y0.outcome}, fuel ${y0.fuel} | after a call that ended "${x1.outcome}" with fuel ${x1.fuel}: ${y1.outcome}, fuel ${y1.fuel}` };
} });
const list = (n) => () => ({ l: Array.from({ length: n }, (_, i) => i) });
const src = {
  'own-language': 'fn main(input) { let n = 0; for x in input.l { n = n + x; } return n; }',
  wasm: 'fn main(inp) { var n = 0; var i = 0; while (i < len(inp.l)) { n = n + inp.l[i]; i = i + 1; } return n; }',
  'js-subset': 'const T = [0];\nfunction main(input) { let n = 0; for (const x of input.l) { n += x; } T[0] = T[0] + n; return T[0]; }',
};
const cases = [];
for (const candidate of Object.keys(src)) {
  cases.push(seq(candidate, 'a normal call, after a call that ended ok', src[candidate], { input: list(10), fuel: 5000 }, { input: list(20), fuel: 5000 }));
  cases.push(seq(candidate, 'a normal call, after a call that ran out of fuel', src[candidate], { input: list(1000), fuel: 1500 }, { input: list(20), fuel: 5000 }));
  // the input alone is larger than the memory budget: the call fails while the input is copied in
  cases.push(seq(candidate, 'a call whose input does not fit the memory budget, after a call that ended ok', src[candidate],
    { input: list(10), fuel: 5000 }, { input: list(1000), fuel: 50000, mem: 512 }));
}
export default { id: '08-stale-state', kind: 'determinism', cases };
