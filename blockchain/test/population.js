// A population of programs that meet in every way there is, and the proof that each block of it done apart, a group at a time,
// and whole, whatever the order of the groups, is one World (apart.js). Used on chain version 6 (links-population.test.js)
// and on version 7, with copies of a rule among them (copies-population.test.js). Plain ES module.

import assert from 'node:assert/strict';
import { canon } from '../src/canon.js';
import { signOrder } from '../src/chain.js';
import { StateStore } from '../src/state-store.js';
import { lcg } from './samples.js';
import { Apart, groupsOf } from './apart.js';

/** Each keeps one number, `at`: all it learns, by every way there is, is folded into it in order. */
export const CELL = {
  source: `fn fold(h, v) { return (h * 31 + v) % 1000003; }
fn at(p) { return join([p, "/at"], ""); }
fn have(k, d) { if exists(k) { return read(k); } return d; }
fn all(h, v) { if v == null { return fold(h, 1); } return fold(h, len(join([v], ""))); }
view fn seen(x) { let s = height(); for p in x { s = fold(s, have(at(p), 3)); s = fold(s, len(linked(p))); } return fold(s, have(at(self()), 1)); }
entry fn turn(x) {
  let h = have(at(self()), 1);
  for p in x.reads { h = fold(h, have(at(p), 5)); h = fold(h, len(scan(join([p, "/box/"], ""), null, 20))); h = fold(h, len(linked(p))); }
  for p in x.calls { h = fold(h, call(join([p, ":seen"], ""), x.reads)); }
  for p in x.links { h = fold(h, link(p)); }
  for p in x.slots { h = fold(h, call(join([p, ":put"], ""), h)); h = fold(h, len(scan(join([p, "/box/"], ""), null, 20))); }
  write(at(self()), h);
  for p in x.along {
    let r = attempt(join([p, ":visit"], ""), {h: h, on: x.along});
    if r.ok { h = fold(h, r.value); } else { h = fold(h, r.reason); if r.reason == 219 { h = fold(h, send(p, h, null)); } }
    h = fold(h, have(at(p), 7));
  }
  for n in x.fates { h = fold(h, len(sent(n).state)); }
  if h % 11 == 0 and len(x.along) > 0 { h = fold(h, unlink(x.along[0])); }
  write(at(self()), h);
  return h;
}
entry fn visit(x) {
  let h = fold(have(at(self()), 1), x.h);
  write(at(self()), h);
  if h % 5 == 0 { fail("not this one"); }
  for p in x.on { if p != self() and p != caller() { let r = attempt(join([p, ":visit"], ""), {h: h, on: []}); if r.ok { h = fold(h, r.value); } } }
  if h % 3 == 0 { h = fold(h, send(caller(), h, null)); }
  write(at(self()), h);
  return h;
}
entry fn put(v) {
  let k = join([self(), "/box/", caller(), "/n"], "");
  let n = fold(have(k, 0), v);
  write(k, n);
  return fold(n, have(at(self()), 9));
}
entry fn take(v) {
  let h = fold(have(at(self()), 1), v);
  for k in scan(join([self(), "/box/"], ""), null, 20) { h = fold(h, read(k)); }
  write(at(self()), h);
  if v % 7 == 0 { fail("not this one"); }
  if v % 13 == 0 { let r = attempt(join([stamp().from, ":visit"], ""), {h: h, on: []}); h = fold(h, r.reason); write(at(self()), h); }
  return 0;
}
entry fn let_in(x) { write(at(self()), fold(have(at(self()), 1), x.size * 100 + x.brings)); if x.room < x.brings { return false; } return 16 - (x.size + x.brings) % 5; }
fn main(x) { write(at(self()), fold(have(at(self()), 1), x.height)); return 0; }
`,
  reach: { read: ['*'], write: ['{self}/*'] },
  entries: { put: { read: ['*'], write: ['{self}/box/{slot}/*'] } },
  inbox: { entry: 'take', fuel: 6000, queue: 6, sender: 3 },
  links: { entry: 'let_in', fuel: 1500 },
};

/** The orders of the block, the groups (and what is of no group) shuffled; each group's own keep their order. */
function mixed(orders, state, next) {
  const id = new Map();
  for (const g of groupsOf(state)) for (const m of g) id.set(m, g[0]);
  const lanes = new Map();
  for (const o of orders) { const g = id.get(o.program) || o.program; if (!lanes.has(g)) lanes.set(g, []); lanes.get(g).push(o); }
  const left = [...lanes.values()].map((l) => [...l]), out = [];
  while (left.length) { const i = next() % left.length; out.push(left[i].shift()); if (left[i].length === 0) left.splice(i, 1); }
  return out;
}

/**
 * `blocks` blocks in which each of the `count` programs, name(i) of p_i's or that p_i calls, has a turn drawn from `seed`; every
 * block done again whole, in another order of its groups, and each group alone. What happened, counted.
 */
export async function runPopulation(B, { count, blocks, seed, name }) {
  const next = lcg(seed), shuffle = lcg(100 + seed), apart = new Apart(B.genesis);
  const said = { groups: 0, grouped: 0, largest: 0, applied: 0, lost: 0, accepted: 0, refused: 0, closed: 0, stood: 0, waited: 0, work: 0 };
  for (let h = 0; h < blocks; h++) {
    // neighbours in a ring of small worlds, now and then anyone: groups form, touch the ceiling and part
    const near = (i) => name(next() % 6 === 0 ? (i + 1 + next() % (count - 1)) % count : (i + count + [1, 2, 3, -1, -2, -3][next() % 6]) % count);
    const any = (i) => name((i + 1 + next() % (count - 1)) % count), some = (n, f, i) => [...new Set(Array.from({ length: next() % (n + 1) }, () => f(i)))];
    for (let i = 0; i < count; i++) {
      const linked = (await B.a.links(name(i))).stands, along = [...new Set([...(next() % 2 ? linked.slice(0, 2) : []), ...some(1, near, i)])];
      const turn = { along, calls: some(2, any, i), fates: [1 + h, 2 + h], links: some(h < 5 ? 2 : 1, near, i), reads: some(3, any, i), slots: some(2, any, i) };
      assert.equal((await B.a.submit(await signOrder(B.p(i), B.gh, await B.a.nextSeq(B.pub(i)), { kind: 'call', program: name(i), entry: 'turn', input: JSON.stringify(turn) }))).ok, true);
    }
    const pairs = JSON.parse(B.a.snapshotText()).pairs, before = StateStore.fromPairs(pairs), groups = groupsOf(before);
    const { block } = await B.block(), orders = block.orders, L = block.links || B.empty(), M = block.messages;
    assert.ok(orders.length === count && block.receipts.every((r) => r.reason === 0), 'block ' + block.height + ': ' + block.receipts.map((r) => r.reason).filter((r) => r));
    const record = (r) => canon({ links: r.ends.links || null, messages: r.ends.messages || null }), want = canon({ links: block.links || null, messages: M || null });
    const receipts = (list, r) => canon(orders.map((o) => r.receipts[list.indexOf(o)]));
    const whole = apart.whole(pairs, block.height, orders);
    assert.deepEqual([whole.state, record(whole)], [block.state, want]);
    const other = mixed(orders, before, shuffle), w2 = apart.whole(pairs, block.height, other);
    assert.notDeepEqual(other.map((o) => o.program), orders.map((o) => o.program));
    assert.deepEqual([w2.state, record(w2), receipts(other, w2)], [block.state, want, canon(block.receipts)], 'the groups\' orders in another order');
    const ranks = new Map(), turn = (a, b) => { for (const x of [a, b]) if (!ranks.has(x)) ranks.set(x, shuffle()); return ranks.get(a) - ranks.get(b); };
    const a = apart.apart(pairs, block.height, orders, turn);
    assert.deepEqual(a.two, [], 'no key is written by two groups');
    assert.deepEqual([a.state, record(a), canon(a.receipts)], [block.state, want, canon(block.receipts)], 'each group alone');
    assert.deepEqual(a.spent, whole.spent.filter(([, f]) => f > 0), 'and spends the same');
    said.groups = Math.max(said.groups, groups.length);
    said.grouped = Math.max(said.grouped, groups.reduce((s, g) => s + g.length, 0));
    said.largest = Math.max(said.largest, ...groups.map((g) => g.length));
    said.work = Math.max(said.work, a.groups);
    if (M) { said.lost += M.lost.length; said.applied += M.runs.reduce((s, r) => s + r.count, 0) - M.lost.length; }
    said.accepted += L.answers.filter((x) => x.reason === 0).length; said.refused += L.refused.length + L.answers.filter((x) => x.reason !== 0).length;
    said.closed += L.closed.length; said.stood += L.stand.length; said.waited += L.wait.length;
  }
  return said;
}
