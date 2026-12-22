// Groups run apart and everything in one run give one World (blockchain/CONTRACT.md row 9b): populations of programs
// that read, purely call, message, link, call along links and use slots, on a chain of version 6. Every block is done
// again from the state the last one left: whole, whole with the orders of its groups taken in other orders, and each
// group alone (apart.js), its writes joined with the others'.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { canon } from '../src/canon.js';
import { signOrder } from '../src/chain.js';
import { GROUPS } from '../src/limits.js';
import { lcg } from './samples.js';
import { REASON_V2 } from '../src/box.js';
import { HAND, linkBench, mine6 } from './link-programs.js';
import { Apart, groupsOf } from './apart.js';
import { StateStore } from '../src/state-store.js';

const PROGRAMS = 100, BLOCKS = 9;
/** Each keeps one number, `at`: all it learns, by every way there is, is folded into it in order. */
const CELL = {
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

for (const seed of [1, 2, 3]) {
  test(`a population of ${PROGRAMS} programs, seed ${seed}: each of ${BLOCKS} blocks gives one digest whole, in other orders of its groups, and each group alone`, { timeout: 60000 }, async (t) => {
    const B = await linkBench(ed25519, { name: 'groups ' + seed, people: PROGRAMS, count: 1, seeds: [] });
    const next = lcg(seed), shuffle = lcg(100 + seed), apart = new Apart(B.genesis), name = (i) => B.pub(i) + '.cell';
    for (let i = 0; i < PROGRAMS; i++) await B.order(B.p(i), mine6('cell', CELL));
    for (let n = 0; n < PROGRAMS;) { const b = await B.block(); assert.ok(b.reasons.every((r) => r === 0), b.reasons.join()); n += b.reasons.length; }
    const said = { groups: 0, grouped: 0, largest: 0, applied: 0, lost: 0, accepted: 0, refused: 0, closed: 0, stood: 0, waited: 0, work: 0 };
    for (let h = 0; h < BLOCKS; h++) {
      // neighbours in a ring of small worlds, now and then anyone: groups form, touch the ceiling and part
      const near = (i) => name(next() % 6 === 0 ? (i + 1 + next() % (PROGRAMS - 1)) % PROGRAMS : (i + PROGRAMS + [1, 2, 3, -1, -2, -3][next() % 6]) % PROGRAMS);
      const any = (i) => name((i + 1 + next() % (PROGRAMS - 1)) % PROGRAMS), some = (n, f, i) => [...new Set(Array.from({ length: next() % (n + 1) }, () => f(i)))];
      for (let i = 0; i < PROGRAMS; i++) {
        const linked = (await B.a.links(name(i))).stands, along = [...new Set([...(next() % 2 ? linked.slice(0, 2) : []), ...some(1, near, i)])];
        const turn = { along, calls: some(2, any, i), fates: [1 + h, 2 + h], links: some(h < 5 ? 2 : 1, near, i), reads: some(3, any, i), slots: some(2, any, i) };
        assert.equal((await B.a.submit(await signOrder(B.p(i), B.gh, await B.a.nextSeq(B.pub(i)), { kind: 'call', program: name(i), entry: 'turn', input: JSON.stringify(turn) }))).ok, true);
      }
      const pairs = JSON.parse(B.a.snapshotText()).pairs, before = StateStore.fromPairs(pairs), groups = groupsOf(before);
      const { block } = await B.block(), orders = block.orders, L = block.links || B.empty(), M = block.messages;
      assert.ok(orders.length === PROGRAMS && block.receipts.every((r) => r.reason === 0), 'block ' + block.height + ': ' + block.receipts.map((r) => r.reason).filter((r) => r));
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
    t.diagnostic(JSON.stringify(said));
    assert.ok(said.largest <= GROUPS.programs && said.largest > 8 && said.grouped > 40 && said.work > 10, JSON.stringify(said));
    for (const k of ['applied', 'lost', 'accepted', 'refused', 'closed', 'stood', 'waited']) assert.ok(said[k] > 0, k + ': ' + JSON.stringify(said));
  });
}

test('versions of one program that keep their slots elsewhere, called in one block: kept ones by id and by name@N, one installed in the block; no slot has two writers, no run reads one live but its caller\'s, whatever the order of the groups', { timeout: 60000 }, async () => {
  const B = await linkBench(ed25519, { name: 'groups versions', people: 3, count: 2, seeds: [] });
  const P = B.name(0, 'p'), X = B.name(1, 'hand'), REACH = { write: ['{self}/*'] };
  const KEYS = 'fn at(place, who, k) { return join([self(), "/", place, "/", who, "/", k], ""); }\nfn main(x) { return 0; }\n';
  // the first keeps slots under was/ and writes box/ as its own keys; the second, in force, the other way round
  const FIRST = { source: KEYS + `entry fn old(v) { write(at("was", caller(), "k"), v); return 1; }
entry fn look(who) { let k = at("box", who, "k"); let saw = "nothing"; if exists(k) { saw = read(k); } write(join([self(), "/saw"], ""), [saw, len(scan(join([self(), "/box/"], ""), null, 9))]); return 1; }
entry fn take(who) { write(at("box", who, "k"), "by the first version"); return 1; }
`, reach: REACH, entries: { old: { write: ['{self}/was/{slot}/*'] } } };
  const SECOND = { source: KEYS + `entry fn put(x) { write(at("box", caller(), x.k), x.v); return 2; }
entry fn set(who) { write(at("was", who, "k"), "by the program"); return 2; }
`, reach: REACH, entries: { put: { write: ['{self}/box/{slot}/*'] } } };
  // the third keeps them inside what is one caller's slot of the second
  const THIRD = { source: KEYS + 'entry fn put(v) { write(at("box/' + X + '", caller(), "k"), v); return 3; }\n', reach: REACH, entries: { put: { write: ['{self}/box/' + X + '/{slot}/*'] } } };
  const byId = (i, id, entry, v) => B.order(B.p(i), { kind: 'call', program: P, id, entry, input: JSON.stringify(v) });
  await B.order(B.p(0), mine6('p', FIRST));
  await B.order(B.p(1), mine6('hand', HAND));
  assert.deepEqual((await B.block()).reasons, [0, 0]);
  await B.order(B.p(0), { ...mine6('p', SECOND), keep: true });
  assert.deepEqual((await B.block()).reasons, [0]);
  const first = (await B.a.versions(P))[0].id, box = P + '/box/' + X + '/k', nested = P + '/box/' + X + '/' + B.pub(0) + '/k';
  await B.call(1, X, 'go', [[P + ':put', { k: 'k', v: 'before' }]]);
  assert.deepEqual((await B.block()).reasons, [0]);

  /** The block of the orders waiting, done again: its groups the other way round, and apart; what each program's orders gave. */
  const again = async (pairs) => {
    const { block } = await B.block(), apart = new Apart(B.genesis), mine = (o) => o.program === X;
    assert.ok(block.orders.some(mine) && !block.orders.every(mine));
    for (const orders of [[...block.orders.filter(mine), ...block.orders.filter((o) => !mine(o))], [...block.orders.filter((o) => !mine(o)), ...block.orders.filter(mine)]]) {
      const w = apart.whole(pairs, block.height, orders);
      assert.deepEqual([w.state, orders.map((o) => canon(w.receipts[orders.indexOf(o)]))], [block.state, orders.map((o) => canon(block.receipts[block.orders.indexOf(o)]))]);
    }
    for (const turn of [undefined, (a, b) => (a < b ? 1 : -1)]) { const a = apart.apart(pairs, block.height, block.orders, turn); assert.deepEqual([a.groups, a.two, a.state], [2, [], block.state]); }
    return Object.fromEntries(block.orders.map((o, i) => [o.entry || o.kind, block.receipts[i].reason]));
  };
  const pairs = () => JSON.parse(B.a.snapshotText()).pairs;

  let was = pairs();
  await byId(0, first, 'look', X);
  await byId(0, first, 'take', X);
  await B.call(0, P, 'set', X);
  await byId(2, first, 'old', 'by a kept slot entry');
  await B.call(1, X, 'go', [[P + ':put', { k: 'k', v: 'now' }], [P + '@1:old', 'by a kept slot entry']]);
  assert.deepEqual(await again(was), { look: 0, take: REASON_V2.outsideReach, set: 0, old: REASON_V2.noLink, go: 0 });
  assert.deepEqual([B.json(P + '/saw'), B.json(box), B.json(P + '/was/' + X + '/k'), B.json(P + '/was/' + B.pub(2) + '/k')], [['before', 1], 'now', 'by the program', null]);

  was = pairs();
  await B.order(B.p(0), mine6('p', THIRD));
  await B.call(0, P, 'put', 'by the version of this block');
  await B.call(1, X, 'go', [[P + ':put', { k: B.pub(0) + '/k', v: 'its caller' }]]);
  assert.deepEqual(await again(was), { install: 0, put: REASON_V2.noLink, go: 0 });
  assert.equal(B.json(nested), 'its caller');
  // from the next block it is the version in force
  await B.call(0, P, 'put', 'by the version in force');
  assert.deepEqual([(await B.block()).reasons, B.json(nested)], [[0], 'by the version in force']);
  assert.deepEqual(B.checks, []);
});
