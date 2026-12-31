// What the box keeps of the texts it read takes at most MOST bytes of the host, full of the values that take the most for what they are counted (src/limits.js READINGS; blockchain/relay/worker.js has 128 MB for everything).
import test from 'node:test';
import assert from 'node:assert/strict';
import v8 from 'node:v8';
import vm from 'node:vm';
import { READINGS } from '../src/limits.js';
import { forgetReadings, reading, readingsKept } from '../src/values.js';

v8.setFlagsFromString('--expose-gc'); const gc = vm.runInNewContext('gc'), heap = () => { gc(); gc(); return process.memoryUsage().heapUsed; };
const MOST = 6000000, id = (i) => String(1000000 + i), fill = (n, one) => (i) => { let t = '[' + id(i); for (let k = 0; t.length < n; k++) t += ',' + one(i, k); return t + ']'; };
/** Values by shape, and the length of their texts that fills all three bounds best. */
const SHAPES = {
  'empty records': fill(950, () => '{}'), 'short lists': fill(1000, () => '[1]'), 'small integers': fill(100, () => '1'), 'short strings': fill(100, (i, k) => `"${10 + k}"`), 'short texts of escapes': fill(100, () => '"\\u0101"'),
  'records of three-letter keys': (i) => { let t = `{"${id(i)}":0`; for (let k = 0; t.length < 90; k++) t += `,"${(k + 1296).toString(36)}":0`; return t + '}'; }, 'large integers': fill(120, (i, k) => String(4503599627370496 + 100 * i + k)), 'strings cut out of their text': fill(120, (i, k) => `"${1e12 + 1000 * i + k}"`), 'the shortest texts': (i) => `[${i}]`,
};
test('the memory of what is kept, at its fullest, by the shape of the values', () => {
  const said = []; for (const text of Object.values(SHAPES)) reading(text(0)); // (the code is compiled)
  for (const [name, text] of Object.entries(SHAPES)) {
    forgetReadings(); const before = heap(); let i = 0, last = readingsKept(), turned = 0;
    // both halves full: the young one has turned twice, and then goes on to the last text before it turns again
    const next = text(1), step = { chars: next.length + 8, entries: 1 }; reading(next); step.memory = readingsKept().memory + 200; i = 2; last = readingsKept();
    // (each half may lack what one more text takes)
    const full = (k) => k.chars + 2 * step.chars > READINGS.chars || k.entries >= READINGS.entries || k.memory + 2 * step.memory > READINGS.memory;
    while (turned < 2 || !full(last)) { reading(text(i++)); const k = readingsKept(); if (k.entries < last.entries) turned++; last = k; assert.ok(i < 60000, name + ' never fills it'); }
    const bytes = heap() - before; said.push(`${name} ${(bytes / 1e6).toFixed(1)} MB (${last.entries} texts, ${last.chars} characters, ${last.memory} units)`); assert.ok(bytes < MOST, said.at(-1)); assert.ok(bytes < last.memory + 400 * last.entries, 'a unit bounds a byte: ' + said.at(-1));
  }
  console.log(said.join('\n')); forgetReadings();
});
