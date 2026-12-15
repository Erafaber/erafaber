// The price test in Node: for every instruction and built-in of the machine, and for the walls,
// the worst time per unit of fuel stays within PRICE_FACTOR of the ordinary time per unit (the
// median of the samples P1 to P4). How it stays stable on a loaded machine: price-measure.js.
// engines.mjs runs the same test in Chromium and Firefox, in a worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRICE_FACTOR, PRICES, PRICES_V2 } from '../src/box.js';
import { OP } from '../src/opcodes.js';
import { priceTest, samplesOf } from './price-measure.js';
import { WORST, WORST_V2 } from './price-cases.js';
import { programFiles } from './build-vectors.mjs';

test('every instruction and built-in has a worst case in the price test', () => {
  const named = new Set([...WORST, ...WORST_V2].flatMap((c) => c.of.replace(/\(K\)/g, '').split(/\s+/)));
  const covered = (op) => named.has(op) || (op.endsWith('K') && named.has(op.slice(0, -1)));
  for (const op of Object.keys(OP)) assert.ok(covered(op), op + ' has no worst case');
  assert.ok(named.has('input') && named.has('result'), 'the walls');
  assert.ok(PRICE_FACTOR <= 20, 'the contract allows a factor of at most 20');
  assert.equal(PRICES.version, 1);
  assert.equal(PRICES_V2.version, 2);
  for (const k of Object.keys(PRICES)) if (k !== 'version') assert.equal(PRICES_V2[k], PRICES[k], 'version 2 keeps the price ' + k + ' of version 1');
  // version 2: the store with long keys, large values and many keys under a prefix; calls; text; sort
  for (const of of ['READ', 'WRITE', 'DELETE', 'SCAN', 'XCALL', 'XTRY', 'JOIN', 'SLICE', 'COMPARE', 'SORT']) assert.ok(WORST_V2.filter((c) => c.of === of).length >= 2, of + ' has its worst cases');
  // a placeholder filled with a long party, at the top and through calls (each kept pattern 1,024 once filled; a longer one left out)
  assert.ok(WORST_V2.some((c) => c.of === 'resolve' && /1,048,568/.test(c.id)) && WORST_V2.some((c) => c.of === 'resolve' && /calls/.test(c.id) && /1,019/.test(c.id)), 'resolve has its worst cases');
  assert.ok(WORST_V2.some((c) => c.of === 'READ' && /65,536/.test(c.id)) && WORST_V2.some((c) => c.of === 'WRITE' && /1,007/.test(c.id)) && WORST_V2.some((c) => c.of === 'SCAN' && /10,000 keys/.test(c.id)));
});

test('the worst time per unit stays within the factor of the ordinary time per unit', () => {
  const r = priceTest(samplesOf(programFiles()));
  const over = r.rows.filter((row) => row.ratio > PRICE_FACTOR).map((row) => `${row.of} "${row.id}": ${row.ratio.toFixed(2)} times (${row.ns.toFixed(1)} ns a unit)`);
  assert.deepEqual(over, [], `ordinary ${r.ordinary.toFixed(2)} ns a unit; over the factor ${PRICE_FACTOR}:\n${over.join('\n')}`);
});
