// The price of a reading holds when nothing the box kept helps (faster-cases.js): the time of a unit of fuel stays within the factor of the price test of what an ordinary unit takes (price-measure.js says how it stays stable).
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRICE_FACTOR } from '../src/box.js';
import { programFiles } from './build-vectors.mjs';
import { THROWN_OUT } from './faster-cases.js';
import { ordinaryCases } from './price-cases.js';
import { perUnit, samplesOf } from './price-measure.js';

test('values that are never found again keep the price of a read within the factor', () => {
  const ordinary = ordinaryCases(samplesOf(programFiles())).map((c) => perUnit(c).ns).sort((a, b) => a - b)[2], rows = THROWN_OUT.map((c) => { let ns = perUnit(c).ns; for (let k = 0; k < 2 && ns > PRICE_FACTOR * ordinary; k++) ns = Math.min(ns, perUnit(c, 60, 5).ns); return [c.id, ns / ordinary]; });
  assert.deepEqual(rows.filter(([, x]) => x > PRICE_FACTOR), []); console.log('times the ordinary unit: ' + rows.map(([id, x]) => x.toFixed(2) + ' ' + id).join('; '));
});
