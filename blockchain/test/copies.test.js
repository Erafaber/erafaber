// A rule of all of which each participant has a copy (blockchain/CONTRACT.md row 9b2), chain version 7: the recorded scenario
// of copies-scenario.js, its head in copies-head.json; what a new version that drops its inbox, its rule for links and moves its
// slots does to what waits in each copy; and what a call, a call along a link, a message and an ask of a copy cost beside a
// participant's own program on version 6.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ed25519, hash } from '../src/crypto.js';
import { CHAIN_REASON as R, orderFuelOf } from '../src/chain.js';
import { ENDING, REASON_V2 } from '../src/box.js';
import { copyName } from '../src/registry.js';
import { linkBench, HAND, mine6, rule6 } from './link-programs.js';
import { yes } from './rules-scenario.js';
import { copyBench, seedOf } from './copy-programs.js';
import { copiesScenario } from './copies-scenario.js';

const J = (v) => JSON.stringify(v);
const good = async (B) => { const b = await B.block(); assert.ok(b.endings.every((r) => r === ENDING.ok), 'block ' + b.height + ': ' + b.endings + '; ' + b.reasons); return b; };

test('the recorded scenario: copies linked, called live, messaged, using a slot; a turn asked by one of two owners gives both; a vote changes the text in every copy with links standing and a message waiting; three nodes agree on every block, and one from the snapshot of each height reaches the same head: the recorded one', { timeout: 60000 }, async () => {
  const r = await copiesScenario(ed25519);
  assert.deepEqual(r.checks.filter((c) => !c.ok).map((c) => c.what + ': got ' + J(c.got) + ', want ' + J(c.want)), []);
  assert.ok(r.checks.length >= 33 && r.bench.genesis.chain === 7, r.checks.length + ' checks');
  const record = JSON.parse(fs.readFileSync(new URL('./copies-head.json', import.meta.url), 'utf8'));
  assert.deepEqual([r.head.height, r.head.hash, r.head.state, hash(r.heads.join('\n'))], [record.height, record.hash, record.state, record.heads], 'the recorded head (copies-record.mjs)');
});

const BODY = (place, n) => `fn at(x) { return join([self(), "/", x], ""); }
fn have(k) { if exists(k) { return read(k); } return 0; }
entry fn go(x) {
  if caller() != slice(self(), len(self()) - 64, len(self())) { fail("only its owner"); }
  let out = [];
  for p in get(x, "link", []) { push(out, link(p)); }
  for p in get(x, "send", []) { push(out, send(p, 1, null)); }
  for p in get(x, "hit", []) { push(out, call(join([p, ":hit"], ""), 1)); }
  return out;
}
entry fn hit(x) { write(at("hits"), have(at("hits")) + ${n} * x); return 0; }
entry fn let_in(x) { return true; }
entry fn put(x) { write(join([self(), "/${place}/", caller(), "/x"], ""), x); return 0; }
fn main(x) { return 0; }
`;
const slot = (place) => ({ put: { write: ['{self}/' + place + '/{slot}/*'] } });
const BOX = { name: 'box', copies: true, source: BODY('box', 1), reach: { read: ['*'], write: ['{self}/*'] }, entries: slot('box'), inbox: { entry: 'hit', fuel: 1000, queue: 10, sender: 5 }, links: { entry: 'let_in', fuel: 300 } };

test('a new version that takes no messages and no links any more and keeps its slots elsewhere: what waits in each copy is lost (369) or refused (370) as for any program, the links that stand and the state stay, the slots move with the next block', async () => {
  const B = await copyBench(ed25519, { people: 5, count: 2, seeds: [seedOf(BOX)] }), c = (i) => copyName('box', B.pub(i)), hand = B.name(4, 'hand'), go = (i, x) => B.call(i, c(i), 'go', x);
  const put = (i) => B.call(4, hand, 'go', [[c(i) + ':put', B.a.head.height + 1]]), x = (i, place) => B.json(c(i) + '/' + place + '/' + hand + '/x');
  await B.order(B.p(4), mine6('hand', HAND));
  await go(0, { link: [c(1)] });
  for (const i of [1, 2, 3]) await go(i, {});
  await good(B); await good(B);
  await B.order(B.p(3), rule6({ name: 'box', copies: true, source: BODY('desk', 100), reach: BOX.reach, entries: slot('desk') }));
  await go(0, { hit: [c(1)] });
  await put(2);
  await good(B);
  for (const i of [0, 1, 2, 3, 4]) await B.order(B.p(i), yes(1));
  await good(B);
  // the last block of the version before: messages and asks to copies on both sides
  for (const [i, j] of [[0, 1], [2, 3], [3, 2]]) await go(i, { send: [c(j)] });
  await B.call(4, hand, 'ask', [c(2)]);
  await go(3, { link: [c(1)] });
  await good(B);
  // in force: found when each copy is next touched, by the block that would have applied it
  await put(2);
  await go(1, { hit: [c(0)] });
  let b = await good(B);
  assert.equal((await B.a.proposal(1)).state, 'in force');
  assert.deepEqual([b.block.messages.lost.map((m) => [m.to, m.reason]).sort(), B.linksOf(b).answers.map((m) => [m.to, m.reason]).sort(), B.linksOf(b).refused], [[c(1), c(2), c(3)].map((n) => [n, R.inboxGone]).sort(), [[c(1), R.noLinks], [c(2), R.noLinks]].sort(), []]);
  assert.deepEqual([(await B.a.link(c(0), c(1))).state, B.json(c(0) + '/hits'), B.json(c(1) + '/hits')], ['stands', 100, 1], 'the link stands; along it, in this block, the new version (100 a hit; it was 1)');
  const old = x(2, 'box');
  assert.ok(old > 0 && old < b.height);
  assert.equal(x(2, 'desk'), b.height, 'the slots are where the new version keeps them');
  // and in the next block
  await put(2);
  await go(1, { hit: [c(0)] });
  await go(2, { send: [c(3)], link: [c(3)] });
  b = await good(B);
  assert.deepEqual([x(2, 'box'), x(2, 'desk'), B.json(c(0) + '/hits')], [old, b.height, 200]);
  assert.deepEqual([b.block.messages.refused.map((m) => m.reason), B.linksOf(b).refused.map((m) => m.reason)], [[R.noInbox], [R.noLinks]]);
  // the version that would take the copies away: refused
  await B.order(B.p(0), rule6({ ...BOX, copies: undefined, source: BOX.source + '// one program\n' }));
  assert.deepEqual((await B.block()).reasons, [R.copiesDiffer]);
  assert.deepEqual(B.checks, []);
});

test('one text in the block a rule\'s new version comes into force: an order, a call between programs, a call of a copy and one of a rule new that day all run it, and the version before is gone by number and by id (217); on chain version 6 a call runs the one before', async () => {
  const text = (n) => 'view fn v(x) { return ' + n + '; }\nentry fn keep(x) { write(join([self(), "/n"], ""), v(0)); return 0; }\nfn main(x) { return 0; }\n';
  const said = {};
  for (const chain of [6, 7]) {
    const copies = chain === 7 ? { copies: true } : {}, r = { name: 'r', source: text(1), reach: { write: ['{self}/*'] }, ...copies };
    const B = await (chain === 7 ? copyBench : linkBench)(ed25519, { people: 2, count: 2, seeds: [seedOf(r)] }), name = chain === 7 ? copyName('r', B.pub(1)) : 'chain.r';
    const ask = ['chain.r:v', name + ':v', 'chain.r@1:v', 'chain.s:v'];
    await B.order(B.p(0), mine6('asks', { reach: { write: ['{self}/*'] }, source: `entry fn go(x) { let out = []; for t in ${JSON.stringify(ask)} { let a = attempt(t, 0); if a.ok { push(out, a.value); } else { push(out, a.reason); } } write(join([self(), "/said"], ""), out); return 0; }\nfn main(x) { return 0; }\n` }));
    await B.call(1, name, 'keep', 0);
    await good(B);
    const before = (await B.a.versions('chain.r'))[0].id;
    await B.order(B.p(0), rule6({ ...r, source: text(2) }));
    await B.order(B.p(1), rule6({ ...r, name: 's', source: text(7) }));
    await good(B);
    for (const n of [1, 2]) for (const i of [0, 1]) await B.order(B.p(i), yes(n));
    await good(B);
    const at = (await B.a.proposal(1)).at;
    while (B.a.head.height + 1 < at) await good(B);
    const go = async () => {
      await B.call(0, B.name(0, 'asks'), 'go', 0); await B.call(1, name, 'keep', 0);
      await B.order(B.p(1), { kind: 'call', program: name, id: before, entry: 'keep', input: '0' });
      const b = await B.block();
      return [b.reasons, B.json(B.name(0, 'asks') + '/said'), B.json(name + '/n')];
    };
    said[chain] = [await go(), await go()];
    assert.deepEqual([B.a.head.height, (await B.a.proposal(1)).state, B.checks], [at + 1, 'in force', []]);
  }
  const all = [[0, 0, REASON_V2.retired], [2, 2, REASON_V2.retired, 7], 2];
  assert.deepEqual(said[7], [all, all]);
  assert.deepEqual(said[6], [[[0, 0, REASON_V2.retired], [1, 1, 1, REASON_V2.noProgram], 2], all], 'chain version 6 is as it was');
});

/** One text for a participant's own program and for a copy: the work of a land's turn, a turn along a link, a message, an ask. */
const COST = {
  name: 'land',
  source: `fn at(x) { return join([self(), "/", x], ""); }
entry fn turn(x) { let k = at("land"); let l = {food: 100, turns: 0}; if exists(k) { l = read(k); } l.turns = l.turns + 1; l.food = l.food - 1; write(k, l); return l.turns; }
entry fn along(x) { return call(join([x, ":turn"], ""), null); }
entry fn tell(x) { return send(x, 1, null); }
entry fn told(x) { write(at("told"), x); return 0; }
entry fn ask(x) { return link(x); }
entry fn let_in(x) { return true; }
fn main(x) { return 0; }
`,
  reach: { read: ['*'], write: ['{self}/*'] }, inbox: { entry: 'told', fuel: 1500, queue: 10, sender: 5 }, links: { entry: 'let_in', fuel: 700 },
};

test('what a copy costs beside a participant\'s program of version 6: the same work, its name six characters longer (chain.land.<participant> beside <participant>.land)', async (t) => {
  const got = {};
  for (const copies of [false, true]) {
    const B = copies ? await copyBench(ed25519, { people: 2, count: 2, seeds: [seedOf({ ...COST, copies: true })] }) : await linkBench(ed25519, { people: 2, count: 2 });
    const l = (i) => (copies ? B.land(i) : B.name(i, 'land')), row = {};
    if (!copies) { for (const i of [0, 1]) await B.order(B.p(i), mine6('land', COST)); await good(B); }
    const one = async (what, entry, x) => { await B.call(0, l(0), entry, x); const { block } = await good(B); row[what] = block.receipts[0].fuel - orderFuelOf(block.orders[0]); return block; };
    for (const i of [0, 1]) await B.call(i, l(i), 'turn', null);
    await good(B);
    await one('turn', 'turn', null);
    await one('message', 'tell', l(1));
    row.applied = (await good(B)).block.messages.runs[0].fuel;
    await one('ask', 'ask', l(1));
    row.decided = (await good(B)).block.links.answers[0].fuel;
    await one('along', 'along', l(1));
    assert.deepEqual([B.json(l(1) + '/land').turns, B.json(l(1) + '/told')], [2, 1]);
    got[copies ? 'copy' : 'mine'] = row;
  }
  t.diagnostic(J(got));
  for (const k of Object.keys(got.mine)) assert.ok(got.copy[k] >= got.mine[k] && got.copy[k] - got.mine[k] <= 60, k + ': ' + got.copy[k] + ' beside ' + got.mine[k]);
});
