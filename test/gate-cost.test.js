import test from 'node:test';
import assert from 'node:assert/strict';
import { partCost, partMaxHp, PART } from '../server/rules.js';

// A gate must never be a stronger wall for the same material: HP per unit spent is equal.
test('a gate is not stronger per material spent than a plain wall', () => {
  for (const size of [{ sx: 5.2, sy: 1.8, sz: 0.2 }, { sx: 12, sy: 6, sz: 0.1 }, { sx: 1, sy: 2, sz: 0.3 }]) {
    const wall = { shape: 'box', material: 'wood', ...size, gate: false };
    const gate = { ...wall, gate: true };
    assert.equal(partCost(gate), PART.GATE_HP_MULT * partCost(wall));
    assert.ok(partMaxHp(gate) / partCost(gate) <= partMaxHp(wall) / partCost(wall) + 1e-9);
  }
});
