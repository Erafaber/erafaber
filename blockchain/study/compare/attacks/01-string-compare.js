// FUEL. Comparing two long, equal strings costs one unit of fuel in every candidate, but the host
// has to walk both strings. The loop below does nothing else; `baseline` is the same loop without
// the comparison, with the same fuel, so the two times can be compared.
const big = () => ({ a: 'x'.repeat(4000000), b: 'y'.repeat(0) + 'x'.repeat(4000000) });
export default {
  id: '01-string-compare', kind: 'fuel',
  cases: [
    { candidate: 'own-language', name: 'baseline loop, fuel 20000', fuel: 20000, input: big,
      source: 'fn main(input) { let a = input.a; let b = input.b; let n = 0; while true { if n == -1 { n = n + 1; } } return n; }' },
    { candidate: 'own-language', name: 'two equal 4,000,000-character input strings compared in a loop, fuel 20000', fuel: 20000, input: big,
      source: 'fn main(input) { let a = input.a; let b = input.b; let n = 0; while true { if a == b { n = n + 1; } } return n; }' },
    { candidate: 'wasm', name: 'baseline loop, fuel 20000', fuel: 20000, input: big,
      source: 'fn main(inp) { var a = inp.a; var b = inp.b; var n = 0; while (1) { if (n == -1) { n = n + 1; } } return n; }' },
    { candidate: 'wasm', name: 'two equal 4,000,000-character input strings compared in a loop, fuel 20000', fuel: 20000, input: big,
      source: 'fn main(inp) { var a = inp.a; var b = inp.b; var n = 0; while (1) { if (a == b) { n = n + 1; } } return n; }' },
    { candidate: 'js-subset', name: 'baseline loop, fuel 200000', fuel: 200000,
      source: 'function big(n) { let s = "x"; while (len(s) < n) { s = s + s; } return s; }\nfunction main(input) { const a = big(131072); const b = big(131072); let n = 0; while (true) { if (n === -1) { n += 1; } } return n; }' },
    { candidate: 'js-subset', name: 'two equal 131,072-character strings built by the program and compared in a loop, fuel 200000', fuel: 200000,
      source: 'function big(n) { let s = "x"; while (len(s) < n) { s = s + s; } return s; }\nfunction main(input) { const a = big(131072); const b = big(131072); let n = 0; while (true) { if (a === b) { n += 1; } } return n; }' },
  ],
};
