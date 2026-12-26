// Faults planted in what gives a land up (blockchain/CONTRACT.md row 12b): the random play of lands-absent.js sees each of them, so what it counts is what must hold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { absences } from './lands-absent.js';
import { withFault } from './lands-war.js';

/** [name, texts, the seed of a World that shows it] */
const faults = [
  ['the plot is the participant\'s still', withFault('all[p] = ""; write(key("holders"), all); delete(key(cat("of/", who)));', 'all[p] = ""; write(key("holders"), all);', 'claims'), 13],
  ['numbers begin anew', withFault('if gave.n < 1000000 { had = max(had, gave.n); }', '', 'claims'), 5],
  ['the beginning\'s keys stay', withFault(' and wiped(p) {', ' {', 'claims'), 24],
  ['blueprints stay', withFault('if exists(join(["chain.plans.", c.who, "/sizes"], "")) { done = false;', 'if false { done = false;', 'claims'), 11],
  ['nodes are granted while they come back', withFault('view fn closing(p) {', 'view fn closing(p) { if p >= 0 { return false; }', 'world'), 4],
  ['what was granted to the last holder is the next one\'s', withFault('push(out, ["got", since]);', '', 'world'), 6],
  ['what messages took from the nodes comes back', withFault('if has(taken, id) { let l = taken[id];', 'if false { let l = taken[id];', 'wild'), 11],
  ['what was granted and not taken is lost', withFault('if exists(o) { write(mine, read(o)); } else if exists(mine) { delete(mine); }', 'if exists(mine) { delete(mine); }', 'wild'), 11],
  ['the nodes of its own ground stay', withFault('for id, n in read(its) { if not n.own {', 'for id, n in read(its) { if true {', 'wild'), 4],
  ['offers to a land that is gone end without their goods', withFault('drop(K, f, id); pay(K, q, f.who, f.give, total(f.give)); say(K, q, id, "back', 'drop(K, f, id); say(K, q, id, "back', 'market'), 8],
  ['blueprints that were paid for go with their seller', withFault('if has(need, id) { left[id] = height(); } else { delete(k); } }\n  for name in', 'delete(k); }\n  for name in', 'plans'), 62],
];
for (const [name, texts, seed] of faults) test('a planted fault is found by the random play: ' + name, { timeout: 90000 }, () => {
  let bad; try { bad = absences(seed, { texts }).bad; } catch (e) { if (e.code === 'ERR_ASSERTION') bad = e.message; else throw e; } assert.ok(bad, 'not found: ' + name);
});
