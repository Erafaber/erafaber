// What the state keeps after many lands were given up and claimed again (blockchain/CONTRACT.md row 12b): the keys it began with, and those the entry names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CLAIMS, MARKET, WILD, absences } from './lands-absent.js';

const J = JSON.stringify;
test('many rounds of claims and closings: at the end the state has the keys it began with, and one or two small ones a plot', { timeout: 90000 }, () => {
  const names = (g) => new Set([...g.state.pairs()].map(([k]) => k)), size = (g) => [...g.state.pairs()].reduce((n, [k, v]) => n + k.length + v.length, 0), sizes = [];
  for (const [blocks, least] of [[80, 1], [320, 20]]) {
    let was = null; const { bad, seen, g } = absences(31, { lands: 0, people: 14, blocks, begun: (x) => { was = names(x); } }); assert.equal(bad, null); assert.ok(seen.freed >= least, J(seen)); g.fate = null;
    let b = 0; while (g.owners.size || g.closing().length || g.read(CLAIMS + '/wait') || g.read(CLAIMS + '/papers')) { assert.ok(b++ < 400, J(g.read(CLAIMS + '/papers'))); g.block(); assert.equal(g.ruled.ending, 0); }
    const more = [...names(g)].filter((k) => !was.has(k)), named = new RegExp(`^(${CLAIMS}/(last/\\d+|count|next)|${WILD}/(back/\\d+|\\d+/(taken|owed/\\d+))|${MARKET}/shut/\\d+)$`);
    assert.deepEqual(more.filter((k) => !named.test(k)), []); assert.deepEqual([...was].filter((k) => !g.state.get(k)), []); sizes.push(size(g));
  }
  // (what is owed to nobody any more goes with the next grant to that plot)
  assert.ok(sizes[1] - sizes[0] < 30000, J(sizes));
});
