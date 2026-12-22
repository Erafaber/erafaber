// The price test in Node: for every instruction and built-in of the machine, and for the walls,
// the worst time per unit of fuel stays within PRICE_FACTOR of the ordinary time per unit (the
// median of the samples P1 to P4). How it stays stable on a loaded machine: price-measure.js.
// engines.mjs runs the same test in Chromium and Firefox, in a worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRICE_FACTOR, PRICES, PRICES_V2 } from '../src/box.js';
import { OP } from '../src/opcodes.js';
import { priceTest, samplesOf } from './price-measure.js';
import { WORST, WORST_V2, WORST_V3, WORST_V4, WORST_V5, WORST_V6, REPRICED_IN_V4 } from './price-cases.js';
import { PRICES_V3, PRICES_V4, PRICES_V5, PRICES_V6, lookupFuel, lookupFuel4, bits } from '../src/prices.js';
import { programFiles } from './build-vectors.mjs';

test('every instruction and built-in has a worst case in the price test', () => {
  const named = new Set([...WORST, ...WORST_V2, ...WORST_V3, ...WORST_V4, ...WORST_V5, ...WORST_V6].flatMap((c) => c.of.replace(/\(K\)/g, '').split(/\s+/)));
  // version 4 keeps every price of version 3 but the fixed part of a key compared, and adds fuel(), the decimals and one
  // formula: a key's characters beyond the first 32 count four times when it is looked up in a record
  assert.equal(PRICES_V4.version, 4);
  for (const k of Object.keys(PRICES_V3)) if (k !== 'version' && k !== 'lookupPad') assert.equal(PRICES_V4[k], PRICES_V3[k], 'version 4 keeps the price ' + k + ' of version 3');
  assert.equal(PRICES_V4.lookupPad, 80);
  for (const [n, len] of [[1, 0], [1, 32], [2000, 32], [60000, 7]]) assert.equal(lookupFuel4(n, len), (bits(n) * (len + 80)) >> 7, `a key of ${len} in ${n} fields`);
  for (const [n, len] of [[30000, 13], [100, 16], [8, 16], [14000, 64]]) assert.ok(lookupFuel4(n, len) > lookupFuel(n, len), `a key of ${len} in ${n} fields costs more than at version 3`);
  assert.equal(lookupFuel4(1, 60000), (60080 + 3 * 59968) >> 7);
  assert.ok(lookupFuel4(1, 60000) > 3.9 * lookupFuel(1, 60000), 'a key of 60,000 about four times');
  for (const of of ['FUEL', 'FCMP', 'FADD', 'FSUB']) assert.ok(WORST_V4.some((c) => c.of.split(' ').includes(of)), of);
  // the fix pass's cases: a short key the host keeps as a slice of a two-byte string, in records of many keys sharing its prefix
  for (const of of ['HAS', 'GETI', 'SETI']) assert.ok(WORST_V4.some((c) => c.of === of && c.version === 4 && /sliced key of (13|16|64)/.test(c.id) && /8,000/.test(c.id)), of + ': a short sliced key in a large record');
  // each case of an earlier version that version 4 prices otherwise is there again at version 4
  for (const id of REPRICED_IN_V4) assert.ok([...WORST, ...WORST_V2, ...WORST_V4].some((c) => c.id === id), id);
  for (const of of ['HAS', 'GETI']) assert.ok(WORST_V4.filter((c) => c.of === of && c.version === 4 && /60,000/.test(c.id)).length >= 1 && WORST_V4.some((c) => c.of === of && c.version === 2), of + ': the checker\'s case at versions 2 and 4');
  // version 5 keeps every price of version 4 and prices what only it can do: each new instruction, and applying messages
  assert.equal(PRICES_V5.version, 5);
  for (const k of Object.keys(PRICES_V4)) if (k !== 'version') assert.equal(PRICES_V5[k], PRICES_V4[k], 'version 5 keeps the price ' + k + ' of version 4');
  for (const [of, n] of [['SELF', 2], ['EXISTS', 2], ['SEND', 6], ['SENT', 2], ['STAMP', 2], ['deliver', 3]]) assert.ok(WORST_V5.filter((c) => c.of === of && c.version === 5).length >= n, of + ' has its worst cases');
  // version 6 keeps every price of version 5 but the fixed part of send, and prices links, calls along them and slots
  assert.equal(PRICES_V6.version, 6);
  for (const k of Object.keys(PRICES_V5)) if (k !== 'version' && k !== 'send') assert.equal(PRICES_V6[k], PRICES_V5[k], 'version 6 keeps the price ' + k + ' of version 5');
  assert.ok(PRICES_V6.send > PRICES_V5.send);
  for (const [of, n] of [['HEIGHT', 1], ['LINKED', 2], ['LINK', 2], ['UNLINK', 2], ['SEND', 2], ['XCALL', 6], ['XTRY', 2], ['SCAN', 2]]) assert.ok(WORST_V6.filter((c) => c.of === of && c.version === 6).length >= n, of + ' has its worst cases');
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
  // version 3 keeps every price of version 2; the path search has its adversarial grids: the goal walled off (every
  // cell of the largest window expanded), a maze, the largest window, a key a cell, the smallest call
  assert.equal(PRICES_V3.version, 3);
  for (const k of Object.keys(PRICES_V2)) if (k !== 'version') assert.equal(PRICES_V3[k], PRICES_V2[k], 'version 3 keeps the price ' + k + ' of version 2');
  for (const w of ['walled off', 'maze', '262,144', 'a key a cell', 'smallest call']) assert.ok(WORST_V3.some((c) => c.of === 'PATH' && c.id.includes(w)), 'PATH: ' + w);
  assert.ok(WORST_V2.some((c) => c.of === 'READ' && /65,536/.test(c.id)) && WORST_V2.some((c) => c.of === 'WRITE' && /1,007/.test(c.id)) && WORST_V2.some((c) => c.of === 'SCAN' && /10,000 keys/.test(c.id)));
});

test('the worst time per unit stays within the factor of the ordinary time per unit', () => {
  const r = priceTest(samplesOf(programFiles()));
  const over = r.rows.filter((row) => row.ratio > PRICE_FACTOR).map((row) => `${row.of} "${row.id}": ${row.ratio.toFixed(2)} times (${row.ns.toFixed(1)} ns a unit)`);
  assert.deepEqual(over, [], `ordinary ${r.ordinary.toFixed(2)} ns a unit; over the factor ${PRICE_FACTOR}:\n${over.join('\n')}`);
  // what a program of Era version 4 can do at the worst (printed, not bounded tighter than the factor: one machine's time)
  const w = r.worst, w4 = r.worstV4;
  console.log(`price test: ordinary ${r.ordinary.toFixed(2)} ns a unit; worst ${w.of} "${w.id}" ${w.ratio.toFixed(2)} times; worst of version 4 ${w4.of} "${w4.id}" ${w4.ratio.toFixed(2)} times`);
});
