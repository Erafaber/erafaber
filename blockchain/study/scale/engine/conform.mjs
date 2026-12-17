// node blockchain/study/scale/engine/conform.mjs [js|js-noic|c|c-js]
// Every conformance vector of blockchain/test/vectors (more than 10,000 runs: ending, reason, fuel, result, digest,
// store after) on a candidate engine, in order and in reverse. Exit code 1 on any difference.
import fs from 'node:fs';
import { VECTOR_FILES, runVectors } from '../../../test/vectors.js';
import { programFiles } from '../../../test/build-vectors.mjs';
import { engines } from './lib/engines.js';

const which = process.argv[2] || 'js';
const box = engines[which]();
const load = (f) => JSON.parse(fs.readFileSync(new URL('../../../test/vectors/' + f, import.meta.url), 'utf8'));
const sets = VECTOR_FILES.map((f) => [f, load(f)]);
const files = programFiles();
const runOne = async (source, input, budget) => box.run(source, input, budget);
let bad = 0;
for (const [name, s] of [['in order', sets], ['in reverse', sets.map(([f, vs]) => [f, [...vs].reverse()]).reverse()]]) {
  const t0 = performance.now();
  const r = await runVectors(s, files, runOne);
  console.log(`${which}, ${name}: ${r.count} runs, ${r.failures.length} vectors differ, ${Math.round(performance.now() - t0)} ms`);
  for (const f of r.failures.slice(0, 12)) console.log(`  ${f.file} "${f.id}": ${f.differences.join('; ')}`);
  bad += r.failures.length;
}
process.exit(bad ? 1 : 0);
