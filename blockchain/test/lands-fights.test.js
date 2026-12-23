// Lands that fight, each beside the real game (blockchain/CONTRACT.md row 9d): who dies of whom, what is broken and what is seized, and when. The lands
// do a tick a block here, so a blow is felt a tick later than in the game and what is seen is a tick old; a unit that walks beyond its land's frame finds
// its way in legs, so it comes by another line, some hundredths of a unit off and then more. From there a fight may take another turn: where
// one does, it is written here, and the unit that parts from the game's must have a cause that is seen in the state (lands-war.js, causeOf). The ledger of
// blows has no tolerance: each is applied once, for its own health. The raids are in lands-raids.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beside, against, withFault } from './lands-war.js';

const WANT = {
  // three raiders of land 2 walk into land 7's trap, dog and three guards. The first dies a tick later than in the game; the dog, which sees another raider
  // first, goes for him: he dies 15 ticks sooner, and the dog in the place of the guard he kills in the game (at tick 96)
  'guard-raid': { off: 15, not: ['u524'], also: ['u1148'] },
  // three hunted settlers, shot at one after the other: the hunters come by lines of their own, the first death four ticks later
  dying: { off: 4 },
  // a wall is shot down, then the ballista behind it kills the three: everything a tick later
  ballista: { off: 1 },
  // three stations hit until they are gone: everything a tick later
  ruin: { off: 1 },
};
for (const [name, want] of Object.entries(WANT)) test(`${name}: the lands end the fight as the game does, but what is said here`, { timeout: 60000 }, () => {
  const r = beside(name, { moreFor: 2, ticks: name === 'ruin' ? 240 : null });
  // an order of tick 120 to the dog that is dead here
  assert.deepEqual(r.refused.map((x) => x.slice(0, 3)), name === 'guard-raid' ? [[120, 7, 'idle']] : []);
  assert.equal(r.late, 0, 'every turn did its tick');
  assert.deepEqual(against(r, want), []);
  if (name === 'ruin') assert.equal(r.broken[1].length, 3);
  assert.ok(r.ledger.applied >= 10, 'blows: ' + r.ledger.applied);
});

test('the comparison sees a fault: a blow applied twice, a blow dropped, a message said again after it was applied', { timeout: 60000 }, () => {
  const run = (texts) => against(beside('dying', { texts, moreFor: 2, ticks: 120 }), { off: 4, not: ['u607'] });
  const twice = run(withFault('for i in range(0, e[4]) { if u.hp[0] > 0', 'for i in range(0, 2 * e[4]) { if u.hp[0] > 0'));
  assert.ok(twice.some((x) => /for another health/.test(x)), twice.join('; '));
  const dropped = run(withFault('  while i < len(w.due) {\n    let d = w.due[i];', '  while i < len(w.due) {\n    let d = w.due[i];\n    if d[1][0] == 0 and d[1][5] % 3 == 0 { i = i + 1; continue; }'));
  assert.ok(dropped.some((x) => /for another health/.test(x)), dropped.join('; '));
  const again = run(withFault('if is == "refused" or is == "lost" { push(again, o); }', 'if is == "refused" or is == "lost" or (is == "applied" and height() - o[5] < 5) { push(again, o); }'));
  assert.ok(again.some((x) => /more often than it struck/.test(x)), again.join('; '));
});
