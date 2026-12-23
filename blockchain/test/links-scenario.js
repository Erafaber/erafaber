// The proof of row 9b (blockchain/CONTRACT.md, "The World in groups of programs"): a recorded scenario of three nodes in
// memory on a chain of version 6 with $FABER, whose day is 2 blocks. Programs link, call each other's writing entries live,
// fall back to messages, close, wait for room, spend their group's budget and keep slots; after every block the three nodes
// agree on its hash and state digest, and the invariant of $FABER holds on each. m0 .. m7 are members (link-programs.js
// MEMBER) of p0 .. p7, `post` the post office of p8, `hand` of p9.
//   block 1: the programs. block 2: m1 lets three programs in its group, m3 nobody, m4's rule never ends, m5's faults;
//      m0 asks all of them, m2 (through m1), one again and chain.faber, which takes no links.
//   block 3: decided: m0-m1 and m1-m2 stand from block 4: a group of three.
//   block 4: m0 adds along m1 and m2; m2's call of m3, which no link joins, is refused (219) and goes as a message of m2's.
//      m6 asks m1. hand puts two letters in its slot; the office, in the same block, sees none.
//   block 5: m3 applies m2's message. m6 is let in, but m1's group is full: its link waits. The office takes the letters.
//      m7 asks m2. The snapshot of this block holds links that stand, one that waits and one asked.
//   block 6: m6's call along the waiting link is refused; m0 closes its link (the asker): m6's stands from block 7.
//   block 7: m6 calls m1 live. The owner of m2 closes m1-m2 by an order (the side that was asked).
//   block 8: m7 takes work its budget does not hold: one order waits for block 9, nobody else's does. block 10: a run past
//      the whole budget ends out of fuel; block 11: m7 goes on.
//   blocks 12-16: the links nobody calls along close by themselves.
// A node loaded from the snapshot of block 5, and one that replays every block, reach the same head. Plain ES module, the
// same in Node and in a browser.
//
//   const r = await linksScenario(crypto)   {head, blocks, checks: [{what, ok, got, want}], heads, bench, texts}

import { Node, MemoryStorage } from '../src/node.js';
import { CHAIN_REASON as R } from '../src/chain.js';
import { REASON_V2, ENDING } from '../src/box.js';
import { LINKS } from '../src/limits.js';
import { hash } from '../src/crypto.js';
import { MEMBER, POST, HAND, linkBench } from './link-programs.js';

/** What engines.mjs and links-record.mjs compare: {height, hash, state, heads, checks, failed}. */
export async function linksSummary(crypto) {
  const r = await linksScenario(crypto);
  return { height: r.head.height, hash: r.head.hash, state: r.head.state, heads: hash(r.heads.join('\n')), checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => c.what) };
}

/** opts: linkBench's; { chain: 7 } plays it on a chain of version 7. */
export async function linksScenario(crypto, opts = {}) {
  const B = await linkBench(crypto, opts);
  const P = (i) => B.p(i), a = B.a, m = (i) => B.name(i), post = B.name(8, 'post'), hand = B.name(9, 'hand');
  const add = (i, x) => B.call(i, m(i), 'add', x), rule = (i, x) => B.call(i, m(i), 'rule', x);
  const pair = (i, j) => [m(i), m(j)].sort(), pairs = (list) => list.map((x) => pair(...x)).sort((x, y) => (x[0] + x[1] < y[0] + y[1] ? -1 : 1));
  const states = (list) => Promise.all(list.map(([i, j]) => B.state(i, j)));
  const sum = (i, who) => B.json(m(i) + '/sum/' + who);
  const group = async (i) => (await a.links(m(i))).group;
  const fates = (i, list) => Promise.all(list.map(async (n) => { const f = await a.sent(m(i), n); return [f.state, f.reason]; }));
  let b;

  // block 1
  for (let i = 0; i <= 7; i++) await B.install(i, MEMBER);
  await B.install(8, POST, 'post');
  await B.install(9, HAND, 'hand');
  b = await B.block();
  B.check('block 1: ten programs of Era version 6', b.reasons, Array(10).fill(0));

  // block 2
  await rule(1, { rule: 3 });
  await rule(3, { rule: false });
  await rule(4, { rule: 'spin' });
  await rule(5, { rule: 'fault' });
  await B.ask(0, [m(1), m(3), m(4), m(5), m(1), 'chain.faber', hand]);
  await B.ask(1, [m(2)]);
  b = await B.block();
  let l = B.linksOf(b);
  B.check('block 2: five asks wait; refused at once: one asked already (371), and two that declare no rule for links (370)', [b.reasons, l.refused.map((x) => [x.number, x.reason]), await states([[0, 1], [1, 0], [0, 3], [1, 2]]), await fates(0, [1, 5])],
    [Array(6).fill(0), [[5, R.linkedAlready], [6, R.noLinks], [7, R.noLinks]], ['asked', 'none', 'asked', 'asked'], [['waiting', 0], ['refused', R.linkedAlready]]]);

  // block 3: decided
  b = await B.block(); l = B.linksOf(b);
  const said = (from) => l.answers.filter((x) => x.from === from).map((x) => [x.to, x.reason]);
  B.check('block 3: m1 and m2 let in, m3 refuses (374); a rule that never ends (366) and one that faults (214) let nobody in', [said(m(0)), said(m(1))], [[[m(1), 0], [m(3), R.linkRefused], [m(4), R.lostFuel], [m(5), REASON_V2.failed]], [[m(2), 0]]]);
  B.check('two links stand from the next block, read on both sides: a group of three', [l.stand, await states([[0, 1], [1, 0], [2, 1], [0, 2], [0, 3]]), await group(2)], [pairs([[0, 1], [1, 2]]), ['stands', 'stands', 'stands', 'none', 'none'], [m(0), m(1), m(2)].sort()]);
  B.check('the asker learns each answer by a read of its own', await fates(0, [1, 2, 3, 4]), [['applied', 0], ['refused', R.linkRefused], ['lost', R.lostFuel], ['lost', REASON_V2.failed]]);
  B.check('the rule saw who asked, with how many, and the room left', B.json(m(1) + '/seen/' + m(0)), [1, 15, 1]);

  // block 4: calls along links; slots
  await add(0, { n: 5, on: [m(1), m(2), m(3)] });
  await B.ask(6, [m(1)]);
  await B.call(9, hand, 'go', [[post + ':put', 7], [post + ':put', 8], [post + ':take', []]]);
  await B.call(8, post, 'take', [hand]);
  b = await B.block();
  B.check('block 4: one order writes three programs, each its own keys, each called by the one before', [b.reasons, sum(0, B.pub(0)), sum(1, m(0)), sum(2, m(1)), sum(3, m(2))], [[0, 0, 0, 0], 5, 5, 5, null]);
  B.check('the last call had no link: m2 sent a message in its own name', [await fates(2, [1]), (await a.messages(m(3))).first.map((x) => [x.from, x.number]), (await a.sent(m(0), 8))], [[['waiting', 0]], [[m(2), 1]], null]);
  B.check('two letters in the slot of hand; the office saw none of them in this block', [B.json(post + '/box/' + hand + '/letters'), await B.view(post, 'got')], [{ from: 0, list: [7, 8] }, 0]);

  // block 5: a link that waits for room
  await B.call(8, post, 'take', [hand]);
  await B.ask(7, [m(2)]);
  b = await B.block(); l = B.linksOf(b);
  B.check('block 5: m3 applied what m2 sent, stamped with its name', [B.json(m(3) + '/told/' + m(2)), b.reasons], [5, [0, 0]]);
  B.check('m1 lets m6 in, but its group of three is the most it allows: the link waits, and both sides read it', [l.answers.map((x) => x.reason), l.stand, l.wait, await states([[6, 1], [1, 6], [7, 2]])], [[0], [], [pair(1, 6)], ['waits', 'waits', 'asked']]);
  B.check('the office took the letters a block later', await B.view(post, 'got'), 15);
  const snapshot = a.snapshotText();

  // block 6: refused while it waits; the asker closes
  await add(6, { n: 2, on: [m(1)] });
  await B.call(0, m(0), 'close', m(1));
  await B.call(9, hand, 'go', [[post + ':put', 9]]);
  b = await B.block(); l = B.linksOf(b);
  B.check('block 6: a call along a link that waits is refused and goes as a message', [b.reasons, sum(1, m(6)), await fates(6, [2])], [[0, 0, 0], null, [['waiting', 0]]]);
  B.check('m0 closes its link (378): there is room, and the link that waited, the older, stands before the one accepted now', [l.closed, l.stand, l.wait, await states([[0, 1], [6, 1], [7, 2]]), l.answers.map((x) => x.reason)],
    [[{ a: pair(0, 1)[0], b: pair(0, 1)[1], reason: R.closedBySide }], pairs([[1, 6], [2, 7]]), [], ['none', 'stands', 'stands'], [0]]);
  B.check('an answer binds the link it was given for: m1 lets three be with m6, and its mate m2 lets a fourth in', await group(1), [m(1), m(2), m(6), m(7)].sort());
  B.check('the caller\'s next letter dropped those the office had marked as taken', B.json(post + '/box/' + hand + '/letters'), { from: 2, list: [9] });

  // block 7: live at last; the side that was asked closes by an order
  await add(6, { n: 4, on: [m(1)] });
  await B.order(P(2), { kind: 'unlink', name: 'm', with: m(1) });
  await B.order(P(3), { kind: 'unlink', name: 'm', with: m(1) });
  await B.order(P(3), { kind: 'unlink', name: 'other', with: m(1) });
  b = await B.block(); l = B.linksOf(b);
  B.check('block 7: m6 calls m1 live; the owner of m2 closes m1-m2; one that was never open (380), and of no program (304), is refused', [b.reasons, sum(1, m(6)), l.closed.map((x) => [x.a, x.b]), await states([[1, 2]])], [[0, 0, R.nothingToClose, R.noName], 4, [pair(1, 2)], ['none']]);

  // blocks 8 to 11: a budget
  const worked = (i) => B.view(m(i), 'worked');
  await B.call(3, m(3), 'work', 400000);
  await B.call(3, m(3), 'work', 400000);
  await B.call(4, m(4), 'work', 400000);
  await B.call(9, m(3), 'add', { n: 1 });
  b = await B.block();
  B.check('block 8: m3 has fuel for one of its owner\'s two orders; the program of another is not touched', [b.block.orders.map((o) => [o.program, o.entry]), await worked(3), await worked(4), await a.queued(B.pub(3)).then((q) => q.length)], [[[m(3), 'work'], [m(4), 'work'], [m(3), 'add']], 1, 1, 1]);
  b = await B.block();
  B.check('block 9: the order that waited', [b.reasons, await worked(3)], [[0], 2]);
  await B.call(3, m(3), 'work', 600000);
  await B.call(3, m(3), 'add', { n: 1 });
  b = await B.block();
  B.check('block 10: a run that would not fit even a whole budget ends out of fuel, and spends it', [b.endings, await worked(3)], [[ENDING.outOfFuel], 2]);
  b = await B.block();
  B.check('block 11: the program goes on', b.reasons, [0]);

  // blocks 12 to 16: disuse
  const shut = [];
  while (a.head.height < 7 + LINKS.idle + 1) { b = await B.block(); for (const c of B.linksOf(b).closed) shut.push([c.reason, b.height, c.a, c.b]); }
  const was = pairs([[1, 6], [2, 7]]).filter((p) => shut.some((s) => s[2] === p[0] && s[3] === p[1]));
  B.check('blocks 12 to 16: the links nobody calls along close by themselves (379), m1-m6 eight blocks after its last call', [shut.every((s) => s[0] === R.closedByDisuse), was, shut.find((s) => s[2] === pair(1, 6)[0] && s[3] === pair(1, 6)[1])[1]], [true, pairs([[1, 6], [2, 7]]), 7 + LINKS.idle]);
  B.check('and every program is alone again', await Promise.all([0, 1, 2, 6, 7].map(async (i) => (await group(i)).length)), [1, 1, 1, 1, 1]);

  // late nodes
  const texts = []; for (let h = 1; h <= a.head.height; h++) texts.push(await a.blockText(h));
  const replay = await Node.create({ genesis: B.genesis, crypto });
  for (const t of texts) { const r = await replay.receive(t); if (!r.ok) { B.check('a node that replays', r.why + ' ' + (r.text || ''), 'ok'); break; } }
  const storage = new MemoryStorage();
  await storage.put('snapshot', snapshot);
  const joined = await Node.load({ genesis: B.genesis, crypto, storage });
  const at = (x) => joined.link(m(x[0]), m(x[1])).then((r) => r.state);
  B.check('a node loaded from the snapshot of block 5 has its links: two stand, one waits, one is asked', [joined.head.height, await Promise.all([[0, 1], [1, 2], [6, 1], [7, 2]].map(at))], [5, ['stands', 'stands', 'waits', 'asked']]);
  for (const t of texts.slice(5)) { const r = await joined.receive(t); if (!r.ok) { B.check('a node that joins', r.why + ' ' + (r.text || ''), 'ok'); break; } }
  for (const [what, n] of [['replays every block', replay], ['joins from a snapshot with links standing, waiting and asked', joined]]) B.check('a node that ' + what + ' reaches the same head', [n.head.height, n.head.hash, n.head.state], [a.head.height, a.head.hash, a.head.state]);
  return { head: a.head, blocks: B.blocks, checks: B.checks, heads: B.heads, bench: B, texts };
}
