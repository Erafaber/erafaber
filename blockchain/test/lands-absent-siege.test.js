// Walls and stations attacked while their land is given up (blockchain/CONTRACT.md row 12b): lands-absent.js `absences` with `siege`. The besieger's own land goes on: a turn that failed for a target that is gone would
// fail at every block, until its land was given up too. In both Worlds one did, till land.era `attack` asked first whether the land is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { absences } from './lands-absent.js';

const J = JSON.stringify;
for (const [seed, lands] of [[92, 10], [95, 13]]) test(`a World at siege, seed ${seed}: every turn is done, every good counted, one keeper a node, and a heap whose time is over goes with its goods`, { timeout: 90000 }, (t) => {
  // (a heap on each land when the World begins, for thirty blocks)
  const begun = (g) => { for (const p of g.owners.keys()) { const at = g.own(p, 'land').stockpile[0]; g.put(p, 'loot', [{ goods: { wood: 3 }, id: 'u0+' + p, until: g.own(p, 'turn').t + 300, x: at + 60000, z: at }]); } };
  const { bad, seen } = absences(seed, { blocks: 120, siege: true, fate: [2, 2, 3], lands, begun }); t.diagnostic(J(seen)); assert.equal(bad, null);
  assert.ok(seen.sieges > 5 && seen.closed > 4 && seen.freed > 2 && seen.lapsed > 0, J(seen));
});
