// Lands that trade, build, raid and dig beside lands that are given up at random and claimed again, whatever message is refused, late or lost (blockchain/CONTRACT.md row 12b): lands-absent.js `absences`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { absences } from './lands-absent.js';

const J = JSON.stringify, sum = (all) => all.reduce((t, s) => { for (const [k, v] of Object.entries(s)) if (typeof v === 'number') t[k] = (t[k] || 0) + v; return t; }, {});
const cases = [['every message in its block', [52, 53], {}], ['messages refused, lost and late, and blocks in which the rule has no room', [57, 65], { fate: [1, 1, 1], miss: 2 }], ['a full World', [71], { blocks: 90, lands: 24 }]];
for (const [name, seeds, options] of cases) test('random play, ' + name + ': one keeper a node, every good counted, one holder a plot, and nothing left behind', { timeout: 90000 }, (t) => {
  const all = seeds.map((seed) => { const r = absences(seed, options); assert.equal(r.bad, null, `seed ${seed}: ${r.bad}`); return r.seen; }), s = sum(all); t.diagnostic(J(s));
  assert.ok(s.closed > 15 && s.freed > 8 && s.back > 8 && s.begun > 5 && s.reused > 2 && s.again > 2 && s.lateTurns > 0 && s.raided > 5 && s.offers > 20 && s.accepted > 10 && s.built > 20, J(s));
  if (seeds.length > 1) assert.ok(s.unbegun > 3 && s.dead > 0 && s.owedLater > 0 && s.bought > 0, J(s));
});
