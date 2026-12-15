// MEMORY. The memory meters of candidates A and C count cells, not bytes: an empty record costs
// one cell but is a whole host Map. This loop makes as many as the default memory budget allows.
// Candidate B has a fixed 16 MiB of linear memory. The peak memory of the process is measured
// apart, in Node, by rss.mjs (one process per case).
export default {
  id: '04-objects-per-cell', kind: 'memory',
  cases: [
    { candidate: 'own-language', name: 'baseline: return 0', source: 'fn main(input) { return 0; }' },
    { candidate: 'own-language', name: 'endless push of empty records, fuel 10,000,000, default memory', fuel: 10000000,
      source: 'fn main(input) { let l = []; while true { push(l, {}); } return 0; }' },
    { candidate: 'wasm', name: 'baseline: return 0', source: 'fn main(inp) { return 0; }' },
    { candidate: 'wasm', name: 'endless push of empty records, fuel 100,000,000, default memory', fuel: 100000000,
      source: 'fn main(inp) { var l = []; while (1) { push(l, {}); } return 0; }' },
    { candidate: 'js-subset', name: 'baseline: return 0', source: 'function main(input) { return 0; }' },
    { candidate: 'js-subset', name: 'endless push of empty records, fuel 10,000,000, default memory', fuel: 10000000,
      source: 'function main(input) { const a = []; while (true) { push(a, {}); } return 0; }' },
  ],
};
