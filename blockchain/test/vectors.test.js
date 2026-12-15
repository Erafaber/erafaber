// The conformance vectors in Node: every vector of blockchain/test/vectors/ gives exactly its
// ending, reason, fuel, result and digest, in its order and in reverse order. (The same vectors
// run in Chromium and Firefox with engines.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { run, ENDING_NAMES } from '../src/box.js';
import { VECTOR_FILES, runVectors } from './vectors.js';
import { programFiles } from './build-vectors.mjs';
import { faultDefs } from './vector-defs.js';

const load = (f) => JSON.parse(fs.readFileSync(new URL('./vectors/' + f, import.meta.url), 'utf8'));
const sets = VECTOR_FILES.map((f) => [f, load(f)]);
const files = programFiles();
const runOne = async (source, input, budget) => run(source, input, budget);
const show = (fs) => fs.slice(0, 10).map((f) => `${f.file} "${f.id}": ${f.differences.join('; ')}`).join('\n');

test('every vector gives its ending, fuel, result and digest', async () => {
  const r = await runVectors(sets, files, runOne);
  assert.ok(r.count > 10000, 'the vectors are all there: ' + r.count + ' runs');
  assert.deepEqual(r.failures, [], show(r.failures));
});

test('the same vectors in reverse order give the same', async () => {
  const back = sets.map(([f, vs]) => [f, [...vs].reverse()]).reverse();
  const r = await runVectors(back, files, runOne);
  assert.deepEqual(r.failures, [], show(r.failures));
});

test('the vector files cover the samples, every attack on candidate A, and the three faults', () => {
  const ids = new Map(sets.map(([f, vs]) => [f, vs.map((v) => v.id)]));
  const samples = ids.get('samples.json');
  for (const p of ['P1 craft', 'P2 needs, N=12', 'P3 path', 'P4 runaway']) assert.ok(samples.includes(p), p);
  assert.equal(samples.filter((id) => id.startsWith('P5 ')).length, 41, 'the 41 hostile sections');
  const attacks = ids.get('attacks.json');
  for (const a of ['01', '02', '03', '04', '05', '06', '08', '09', '10', '11', '12', '13', '14']) assert.ok(attacks.some((id) => id.startsWith(a + ' ')), 'attack ' + a);
  assert.deepEqual(ids.get('faults.json'), faultDefs().map((d) => d.id));
});

test('the three faults of candidate A end as the box says they must', () => {
  const faults = load('faults.json');
  assert.deepEqual(faults.map((v) => ENDING_NAMES[v.ending]), ['out of fuel', 'out of memory', 'refused']);
});

test('the digest covers the codes, the fuel and the result, not the reader\'s text or line', () => {
  const lang = new Map(load('language.json').map((v) => [v.id, v]));
  const a = lang.get('fault: no field'), b = lang.get('fault: no field (another name, the same digest)');
  assert.equal(a.digest, b.digest);
  const ra = run(a.source, 'null'), rb = run(b.source, 'null');
  assert.notEqual(ra.text, rb.text);
  assert.equal(ra.digest, rb.digest);
});
