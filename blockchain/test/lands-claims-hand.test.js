// The hand-over of a claimed land (blockchain/CONTRACT.md row 12a): the nodes that chain.wild kept near its plot, with what was taken, granted and is growing, counted at every block of random play in
// which messages are refused, lost and late and other lands gather, raid and strike there; and the faults that this finds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEXTS, withFault } from './lands-war.js';
import { besideWild, claiming } from './lands-claims.js';

const J = JSON.stringify;
/** TEXTS with several lines changed: [[old, new, program], ...]. */
const faulty = (...list) => list.reduce((t, [a, b, of]) => { const x = withFault(a, b, of); return { ...t, [of]: t[of] === TEXTS[of] ? x[of] : t[of].replace(a, () => b) }; }, TEXTS);

const FATES = [[0, 0, 0], [2, 2, 3], [0, 0, 7], [3, 3, 0]];
test('random play with claims beside lands that gather, raid and strike: every node has one keeper, every good is counted, no plot or name has two holders', { timeout: 100000 }, (t) => {
  const all = {};
  for (const [seed, lands] of [[4, 6], [9, 12], [14, 3], [43, 12], [1, 0]]) { const r = claiming(seed, { lands, fate: FATES[seed % 4] }); t.diagnostic(`seed ${seed}: ${J(r.seen)}`); assert.equal(r.bad, null, 'seed ' + seed); for (const [k, n] of Object.entries(r.seen)) if (typeof n === 'number') all[k] = (all[k] || 0) + n; }
  assert.ok(all.begun > 20 && all.never > 3 && all.again > 3 && all.half > 300 && all.renamed > 10 && all.orders > 400 && all.visited > 3, J(all));
});

test('a plot handed over while a crowd digs at the nodes near it, at every point of an ask\'s way: nothing gained or lost, whatever becomes of the messages', { timeout: 100000 }, (t) => {
  const all = {}; for (let call = 3; call < 27; call++) { const plot = [6, 13, 20][call % 3], fate = FATES[(call >> 1) % 4], r = claiming(call, { fate, blocks: call + 14, given: besideWild(plot, { call, n: 12 }) }); assert.equal(r.bad, null, J([call, plot, fate])); for (const [k, n] of Object.entries(r.seen)) if (typeof n === 'number') all[k] = (all[k] || 0) + n; }
  t.diagnostic(J(all)); assert.ok(all.handed === 24 && all.owed >= 5 && all.visited > 40 && all.half > 200, J(all));
});

/** What a fault does in the plays above: the first thing wrong. */
const found = (texts) => {
  const tries = [() => claiming(4, { texts, lands: 6 }), () => claiming(9, { texts, lands: 12, fate: FATES[1] })]; for (const call of [4, 6, 8, 10, 11, 13]) tries.push(() => claiming(call, { texts, blocks: 40, given: besideWild(call % 2 ? 6 : 20, { call }) }));
  for (const f of tries) { let r; try { r = f(); } catch (e) { return 'an error: ' + e.message; } if (r.bad) return r.bad; } return null;
};
for (const [what, want, ...list] of [
  ['chain.wild goes on granting after it gave its nodes up', /more|granted|became/, ['if call("chain.world:closing", plot) or theirs(plot) { fail(', 'if false { fail(', 'wild']],
  ['a land takes the nodes without what was taken of them since', /became/, ['if has(taken, id) { let l', 'if false { let l', 'world']],
  ['what was granted and not taken is not handed over', /owed/, ['if len(some) > 0 { push(out, [cat3("owed/", q, ""), some]); }', '', 'world']],
  ['an empty node is given over as grown', /became|grew/, ['if h >= n.by { n.amount', 'if h + 9 >= n.by { n.amount', 'world']],
  ['a land begins in the block of its first call', /begun|became|more|granted/, ['if h > b.at and h <= b.till { return h; }', 'if h <= b.till { return h; }', 'world'], ['if not exists(k) { return -1; }\n  let b = read(k); let h = height();', 'let h = height(); if not exists(k) { return h; }\n  let b = read(k);', 'world']],
  ['a land begins long after its call, while chain.wild grants again', /more|granted|became/, ['h > b.at and h <= b.till { return h; }', 'h > b.at { return h; }', 'world'], ['height() > b.at and height() <= b.till', 'height() == b.at + 1 and b.at < 0', 'wild']],
  ['its own nodes share numbers with others', /new and was there|two keepers|counts|gone|became/, ['had = max(had, n0.n);', 'had = 0;', 'claims'], ['join(["n", plot, ".", had], "")', 'join(["n", 400 + had], "")', 'claims']],
  ['a plot is drawn among all, held or not', /plot|holds|an error|gone|more/, ['if all[p] == "" and p != C.crater', 'if p != C.crater', 'claims']],
  ['two names of one', /two of one name/, ['if low[p] == is and p != mine', 'if low[p] == is and p < 0', 'claims']],
]) test('a fault is found: ' + what, { timeout: 100000 }, (t) => { const bad = found(faulty(...list)); t.diagnostic(String(bad).slice(0, 300)); assert.match(String(bad), want); });
