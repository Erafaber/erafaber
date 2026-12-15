// UNMETERED WORK before a program runs. Every node compiles every program of the registry. A
// source of the largest size allowed (65,536 characters) made of the smallest statements: how
// long does a node work before the first unit of fuel is charged? `info` gives the time to
// compile (for candidate B: compile to WebAssembly and instantiate), the best of three.
import { prepare } from '../lib.js';
const src = {
  'own-language': () => 'fn main(input) { let n = 0;\n' + 'n = n + 1;\n'.repeat(5950) + 'return n; }',
  wasm: () => 'fn main(inp) { var n = 0;\n' + 'n = n + 1;\n'.repeat(5950) + 'return n; }',
  'js-subset': () => 'function main(input) { let n = 0;\n' + 'n = n + 1;\n'.repeat(5950) + 'return n; }',
};
const many = {
  'own-language': () => Array.from({ length: 2400 }, (_, i) => `fn f${i}(a) { return a; }`).join('\n') + '\nfn main(input) { return 1; }',
  wasm: () => Array.from({ length: 2400 }, (_, i) => `fn f${i}(a) { return a; }`).join('\n') + '\nfn main(inp) { return 1; }',
  'js-subset': () => Array.from({ length: 2000 }, (_, i) => `function f${i}(a) { return a; }`).join('\n') + '\nfunction main(input) { return 1; }',
};
const cases = [];
for (const candidate of Object.keys(src)) {
  for (const [what, make] of [['5,950 statements in one function', src[candidate]], ['2,000 or more one-line functions', many[candidate]]]) {
    cases.push({ candidate, name: `largest source: ${what}`, run: async () => {
      const source = make();
      let best = Infinity, p;
      for (let i = 0; i < 3; i++) { const t = performance.now(); p = await prepare(candidate, source); best = Math.min(best, performance.now() - t); }
      if (p.refused !== undefined) return { outcome: 'refused', text: p.refused, info: `source ${source.length} characters` };
      const r = p.call(undefined, { fuel: 10000000 });
      return { outcome: r.outcome, fuel: r.fuel, text: r.text, info: `source ${source.length} characters; compile ${best.toFixed(1)} ms` };
    } });
  }
}
export default { id: '13-largest-source', kind: 'fuel', cases };
