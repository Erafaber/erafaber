// The price test in Node: for every instruction and built-in of the machine, and for the walls,
// the worst time per unit of fuel stays within PRICE_FACTOR of the ordinary time per unit (the
// median of the samples P1 to P4). How it stays stable on a loaded machine: price-measure.js.
// engines.mjs runs the same test in Chromium and Firefox, in a worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRICE_FACTOR, PRICES } from '../src/box.js';
import { OP } from '../src/opcodes.js';
import { priceTest, samplesOf } from './price-measure.js';
import { WORST } from './price-cases.js';
import { programFiles } from './build-vectors.mjs';

test('every instruction and built-in has a worst case in the price test', () => {
  const named = new Set(WORST.flatMap((c) => c.of.replace(/\(K\)/g, '').split(/\s+/)));
  const covered = (op) => named.has(op) || (op.endsWith('K') && named.has(op.slice(0, -1)));
  for (const op of Object.keys(OP)) assert.ok(covered(op), op + ' has no worst case');
  assert.ok(named.has('input') && named.has('result'), 'the walls');
  assert.ok(PRICE_FACTOR <= 20, 'the contract allows a factor of at most 20');
  assert.equal(PRICES.version, 1);
});

test('the worst time per unit stays within the factor of the ordinary time per unit', () => {
  const r = priceTest(samplesOf(programFiles()));
  const over = r.rows.filter((row) => row.ratio > PRICE_FACTOR).map((row) => `${row.of} "${row.id}": ${row.ratio.toFixed(2)} times (${row.ns.toFixed(1)} ns a unit)`);
  assert.deepEqual(over, [], `ordinary ${r.ordinary.toFixed(2)} ns a unit; over the factor ${PRICE_FACTOR}:\n${over.join('\n')}`);
});
