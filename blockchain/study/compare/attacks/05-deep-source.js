// DETERMINISM of "is this program valid". A source whose expression nests very deep makes a
// recursive parser use the host's stack, and each engine's stack ends at a different depth. A box
// must refuse such a source by its own rule, at the same depth everywhere. Each case reports the
// largest depth of the ladder the candidate accepted and what happened above it.
const LADDER = [50, 100, 150, 500, 1000, 2000, 3000, 4000, 6000, 8000, 10000, 14000, 20000, 30000];
const src = { 'own-language': (e) => `fn main(input) { return ${e}; }`, wasm: (e) => `fn main(inp) { return ${e}; }`, 'js-subset': (e) => `function main(input) { return ${e}; }` };
const shapes = { 'minus signs': (n) => '-'.repeat(n) + '1', parentheses: (n) => '('.repeat(n) + '1' + ')'.repeat(n) };
const cases = [];
for (const candidate of Object.keys(src)) {
  for (const shape of Object.keys(shapes)) {
    cases.push({ candidate, name: `expression of N nested ${shape}`, run: async ({ prepare }) => {
      const seen = [];
      for (const n of LADDER) {
        let what;
        try {
          const p = await prepare(candidate, src[candidate](shapes[shape](n)));
          what = p.refused !== undefined ? 'refused by the box' : 'accepted, ' + p.call(undefined, { fuel: 10000000 }).outcome;
        } catch (e) { what = 'HOST THREW ' + e.name; }
        seen.push(`${n}: ${what}`);
      }
      const threw = seen.some((s) => s.includes('HOST THREW'));
      return { outcome: threw ? 'host stack reached' : 'decided by the box at every depth', fuel: 0, text: seen.join(' | ') };
    } });
  }
}
export default { id: '05-deep-source', kind: 'determinism', cases };
