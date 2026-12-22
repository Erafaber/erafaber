// The price of what the chain itself does for links and messages on version 6, outside the box (blockchain/CONTRACT.md row
// 9b): an ask kept and decided, a link that stands, is used, closes, and the groups found again; and the runs that apply
// one message each, which version 5 priced above the factor (BACKLOG.md, mended by MESSAGES_V6.turn). A second node
// checks each block: the time per unit of fuel the block counts stays within PRICE_FACTOR of the ordinary time per unit.
// The smallest time of several blocks counts, since load only adds time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRICE_FACTOR } from '../src/box.js';
import { MESSAGES_V6, LINKS, GROUPS } from '../src/limits.js';
import { ed25519 } from '../src/crypto.js';
import { linkBench, mine6 } from './link-programs.js';
import { ordinaryCases } from './price-cases.js';
import { perUnit, samplesOf } from './price-measure.js';
import { programFiles } from './build-vectors.mjs';

const ordinary = () => { const l = ordinaryCases(samplesOf(programFiles())).map((c) => perUnit(c).ns).sort((a, b) => a - b); return l[(l.length - 1) >> 1]; };

/** What a block counts for its work: its orders, and what its messages and its asks took of messageFuel, as the start of a block counts it. */
export function counted(b, record = 0) {
  let fuel = b.fuel;
  if (b.messages) for (const r of b.messages.runs) fuel += r.fuel + MESSAGES_V6.turn + r.count * (MESSAGES_V6.each + record) + (r.alone ? r.alone.fuel + r.count * MESSAGES_V6.turn : 0);
  if (b.links) for (const a of b.links.answers) fuel += LINKS.each + a.fuel;
  return fuel;
}
/** One block, checked by the second node: {b, per: the time per unit of the fuel it counts, ns}. */
async function timed(B) {
  const r = await B.a.author(), t0 = performance.now(), ok = await B.nodes[1].receive(r.text), ns = (performance.now() - t0) * 1e6;
  assert.equal(ok.ok, true, ok.why + ' ' + ok.text);
  const b = JSON.parse(r.text);
  assert.deepEqual(b.receipts.filter((x) => x.ending !== 0), []);
  return { b, ns, per: ns / counted(b) };
}

/** It links, unlinks and calls whatever its order says; it lets everybody in, for as little work as a rule can take. */
const PAIR = {
  source: `entry fn go(x) { for n in x.link { link(n); } for n in x.unlink { unlink(n); } for n in x.call { call(join([n, ":on"], ""), 0); } return 0; }
entry fn on(x) { return 0; }
entry fn yes(x) { return true; }
fn main(x) { return 0; }
`,
  reach: {}, links: { entry: 'yes', fuel: 300 },
};

test('an ask, an acceptance, a call along a link and a close are paid for: each block of them takes at most the factor times the ordinary time per unit of fuel', { timeout: 60000 }, async () => {
  const ns = ordinary(), CLIQUES = 10, N = GROUPS.programs;
  const B = await linkBench(ed25519, { people: CLIQUES, count: 2 });
  const name = (c, i) => B.pub(c) + '.p' + String(100 + i);
  for (let c = 0; c < CLIQUES; c++) for (let i = 0; i < N; i++) await B.order(B.p(c), mine6('p' + String(100 + i), { ...PAIR, source: PAIR.source + '// ' + i + '\n' }));
  for (;;) { const b = await timed(B); if (b.b.orders.length < 1) break; }
  const best = {}, each = {};
  const block = async (what, n) => {
    const r = await timed(B);
    if (what && !(r.per >= best[what])) { best[what] = r.per; each[what] = [r.ns / n / 1000, counted(r.b) / n]; }
    return r.b;
  };
  /** An order of each program that has something to do in `list`: [field, i, j]. */
  const go = async (field, pairs) => {
    for (let c = 0; c < CLIQUES; c++) for (let i = 0; i < N; i++) {
      const names = pairs.filter((p) => p[0] === i).map((p) => name(c, p[1]));
      if (names.length) await B.call(c, name(c, i), 'go', { call: [], link: [], unlink: [], [field]: names });
    }
  };
  const all = []; for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) all.push([i, j]);
  const path = all.filter(([i, j]) => j === i + 1), some = (k) => all.filter(([i, j]) => (i * 7 + j) % 4 === k);
  for (let round = 0; round < 3; round++) {
    // cliques of sixteen programs: every link inside a group that holds all it can
    let b;
    for (const part of [some(0), some(1), some(2), some(3)]) {
      await go('link', part);
      await block('ask', part.length * CLIQUES);
      b = await block('accept', part.length * CLIQUES);
      assert.equal(b.links.stand.length, part.length * CLIQUES);
    }
    await go('call', all);
    await block('use', all.length * CLIQUES);
    await go('unlink', all.filter(([i, j]) => j !== i + 1));
    await block('close one of many', (all.length - path.length) * CLIQUES);
    // what is left are paths: each close halves a group, and all are found again
    await go('unlink', path);
    b = await block('close the last', path.length * CLIQUES);
    assert.equal(b.links.closed.length, path.length * CLIQUES);
    await go('unlink', path.map(([i, j]) => [j, i]));
    b = await block('close nothing', path.length * CLIQUES);
    assert.ok(b.links.refused.length > 0);
  }
  // disuse: more links than a block looks at, all due in one
  await go('link', [...some(0), ...some(1)]);
  await block(null, 1); await block(null, 1); await block(null, 1);
  await go('call', [...some(0), ...some(1)]);
  for (let i = 0; i < LINKS.idle; i++) await block(null, 1);
  const t = performance.now(), last = await block(null, 1), idleMs = performance.now() - t;
  assert.deepEqual([last.links.closed.length, last.fuel], [LINKS.looks, 0]);
  const ratio = Object.fromEntries(Object.entries(best).map(([k, v]) => [k, v / ns]));
  console.log(`the chain's part of a link: ordinary ${ns.toFixed(2)} ns a unit; ` + Object.keys(ratio).map((k) => `${k} ${ratio[k].toFixed(2)} times (${each[k][0].toFixed(1)} us and ${Math.round(each[k][1])} fuel each)`).join(', ') + `; ${last.links.closed.length} closed by disuse in one block, authored and checked, ${idleMs.toFixed(0)} ms`);
  for (const [k, v] of Object.entries(ratio)) assert.ok(v <= PRICE_FACTOR, k + ': ' + v.toFixed(2) + ' times');
});

test('the dearest groups to find again are paid for: sixteen programs in a line cut in the middle and joined again, each with every link that waits it may have, take at most the factor times the ordinary time per unit', { timeout: 60000 }, async () => {
  // PEOPLE groups that are cut, each beside one that is not and that its programs' waiting links lead to: a cut looks at
  // every one of them again, in vain
  const ns = ordinary(), SETS = 2, PEOPLE = 10, N = GROUPS.programs, mid = N / 2 - 1, list = (n) => Array.from({ length: n }, (_, i) => i);
  const B = await linkBench(ed25519, { people: PEOPLE, count: 2 });
  const name = (p, s, i) => B.pub(p) + '.' + s + 'p' + String(100 + i), other = (s) => s + 'x';
  const sets = list(SETS).map((s) => 's' + s), lines = [...sets, ...sets.map(other)];
  for (let p = 0; p < PEOPLE; p++) for (const s of lines) for (let i = 0; i < N; i++) await B.order(B.p(p), mine6(s + 'p' + String(100 + i), { ...PAIR, source: PAIR.source + '// ' + s + i + '\n' }));
  while ((await timed(B)).b.orders.length > 0);
  const go = async (p, s, i, field, names) => { await B.call(p, name(p, s, i), 'go', { call: [], link: [], unlink: [], [field]: names }); };
  const quiet = async (blocks) => { let r; for (let i = 0; i < blocks; i++) r = await timed(B); return r.b; };
  for (let p = 0; p < PEOPLE; p++) for (const s of lines) for (let i = 0; i + 1 < N; i++) await go(p, s, i, 'link', [name(p, s, i + 1)]);
  let stood = 0, waited = 0;
  for (let k = 0; k < 3; k++) { const l = (await timed(B)).b.links; if (l) stood += l.stand.length; }
  assert.equal(stood, PEOPLE * lines.length * (N - 1));
  for (let p = 0; p < PEOPLE; p++) for (const s of sets) for (let i = 0; i < N; i++) await go(p, s, i, 'link', [name(p, other(s), i), name(p, other(s), (i + 1) % N)]);
  for (let k = 0; k < 3; k++) { const l = (await timed(B)).b.links; if (l) waited += l.wait.length; }
  const n = PEOPLE * SETS, best = { cut: Infinity, join: Infinity };
  assert.equal(waited, n * N * LINKS.waits);
  const middle = async (field) => { for (let p = 0; p < PEOPLE; p++) for (const s of sets) await go(p, s, mid, field, [name(p, s, mid + 1)]); };
  const measured = async (what) => { const r = await timed(B); best[what] = Math.min(best[what], r.per); return r.b.links; };
  await middle('unlink');
  assert.equal((await measured('cut')).closed.length, n);
  await middle('link');
  await quiet(1);
  assert.equal((await measured('join')).stand.length, n);
  console.log(`groups of ${N} with ${N * LINKS.waits} links that wait: cut in two ${(best.cut / ns).toFixed(2)} times the ordinary time per unit, joined ${(best.join / ns).toFixed(2)} times`);
  for (const [k, v] of Object.entries(best)) assert.ok(v / ns <= PRICE_FACTOR, k + ': ' + (v / ns).toFixed(2) + ' times');
});

test('a turn of one message is paid for on version 6: thousands of receivers with one message each, applied and lost, take at most the factor times the ordinary time per unit', { timeout: 100000 }, async () => {
  const ns = ordinary(), PEOPLE = 12, EACH = 250;
  const B = await linkBench(ed25519, { people: PEOPLE, count: 2 });
  const SAY = { source: 'entry fn go(names) { for n in names { send(n, 1, null); } return 0; }\nfn main(x) { return 0; }\n', reach: {} };
  for (let p = 0; p < PEOPLE; p++) await B.order(B.p(p), mine6('say', SAY));
  const out = {};
  // the inbox fuels of the checker of version 5: enough, hardly the call's own, and nothing
  for (const fuel of [120, 1]) {
    const names = [], one = { source: `entry fn take(x) { return 0; }\nfn main(x) { return ${fuel}; }\n`, reach: {}, inbox: { entry: 'take', fuel, queue: 4, sender: 4 } };
    for (let p = 0; p < PEOPLE; p++) { for (let i = 0; i < EACH; i++) { const n = 'r' + fuel + 'x' + i; names.push(B.pub(p) + '.' + n); } }
    // one program under many names is no new version (307): each has a source of its own
    for (let p = 0; p < PEOPLE; p++) for (let i = 0; i < EACH; i++) await B.order(B.p(p), mine6('r' + fuel + 'x' + i, { ...one, source: one.source + '// ' + i + '\n' }));
    while ((await B.a.author()).left > 0);
    while (B.nodes[1].head.height < B.a.head.height) await B.nodes[1].receive(await B.a.blockText(B.nodes[1].head.height + 1));
    let best = Infinity, runs = 0;
    for (let k = 0; k < 2; k++) {
      for (let p = 0; p < PEOPLE; p++) await B.call(p, B.pub(p) + '.say', 'go', names.slice(p * EACH, (p + 1) * EACH));
      assert.equal((await timed(B)).b.orders.length, PEOPLE);
      for (;;) {
        const r = await timed(B);
        if (!r.b.messages) break;
        if (r.b.messages.runs.length < 1000) continue;
        runs = Math.max(runs, r.b.messages.runs.length);
        best = Math.min(best, r.per);
      }
    }
    out[fuel] = best / ns;
    assert.ok(runs >= 1000, runs + ' receivers in one block');
    console.log(`one message each to ${names.length} receivers, inbox fuel ${fuel} (${runs} runs in the largest block): ${out[fuel].toFixed(2)} times the ordinary time per unit`);
  }
  for (const [k, v] of Object.entries(out)) assert.ok(v <= PRICE_FACTOR, 'inbox fuel ' + k + ': ' + v.toFixed(2) + ' times');
});
