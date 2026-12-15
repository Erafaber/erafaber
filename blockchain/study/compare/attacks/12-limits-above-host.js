// DETERMINISM when the caller's budgets are larger than what the host can hold. The longest
// host array is 4,294,967,295 elements; a list one longer cannot exist. With fuel and memory
// budgets of 5,000,000,000 (a budget a block could plausibly have in candidate B's units) the box
// must still answer with one of its own results, the same in every engine.
const F = 5000000000;
export default {
  id: '12-limits-above-host', kind: 'determinism',
  cases: [
    { candidate: 'own-language', name: 'list(4294967296, 0) with fuel and memory 5,000,000,000', fuel: F, mem: F,
      source: 'fn main(input) { return len(list(4294967296, 0)); }' },
    { candidate: 'wasm', name: 'list(4294967296) with fuel 5,000,000,000', fuel: F,
      source: 'fn main(inp) { return len(list(4294967296)); }' },
    { candidate: 'js-subset', name: 'fill(4294967296, 0) with fuel and memory 5,000,000,000', fuel: F, mem: F,
      source: 'function main(input) { return len(fill(4294967296, 0)); }' },
  ],
};
