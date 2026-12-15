// FUEL. Work that costs no fuel. In candidate C an empty block `{}` is a statement that charges
// nothing, so a loop body of 30,000 of them costs 1 unit a turn. The other two candidates get the
// cheapest statement their language has, repeated, to show whether time follows fuel there.
export default {
  id: '02-free-statements', kind: 'fuel',
  cases: [
    { candidate: 'js-subset', name: 'baseline: endless loop, fuel 2000', fuel: 2000,
      source: 'function main(input) { let i = 0; while (true) { i += 1; } return i; }' },
    { candidate: 'js-subset', name: 'loop body of 30,000 empty blocks, fuel 2000', fuel: 2000,
      source: () => 'function main(input) { while (true) { ' + '{}'.repeat(30000) + ' } return 0; }' },
    { candidate: 'own-language', name: 'loop body of 15,000 statements `n;`, fuel 1000000', fuel: 1000000,
      source: () => 'fn main(input) { let n = 0; while true { ' + 'n;'.repeat(15000) + ' } return 0; }' },
    { candidate: 'wasm', name: 'loop body of 15,000 statements `n;`, fuel 1000000', fuel: 1000000,
      source: () => 'fn main(inp) { var n = 0; while (1) { ' + 'n;'.repeat(15000) + ' } return 0; }' },
  ],
};
