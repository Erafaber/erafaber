// The proof of row 9a (blockchain/CONTRACT.md, "The World in groups of programs"): a recorded scenario of three nodes
// in memory on a chain of version 5 with $FABER, whose day is 2 blocks. Programs read, purely call and message each
// other; after every block the three nodes agree on its hash and state digest, and the invariant of $FABER holds on each.
//   blocks 1-2: deposits; #1 the thing bell (it takes messages; its entry a reach of its own), #2 the rule tick, which
//      rings it at every block. p0 installs a keeper of goods and an odd receiver, p6 and p7 a buyer each, p8 a shop
//      paid in $FABER, p5 a sender.
//   block 3: the jury approves #1 (its votes earn the first free $FABER); seven say yes to #2. p0 names prices.
//   block 4: both buyers ask for the one sword. block 5: one gets it, the other's message is lost alone (its fault
//      ends the shared run, each is applied again by itself); both ask what became of theirs while it still "waits", as
//      the last block left it, and learn it in block 6. In block 5 p7 also asks for a bow at the price the last block
//      shows, 6, while an order before its own raises it to 9: block 6: lost, the price above its limit.
//   block 6: a direct call that may write is refused (219) and becomes a message; a program with a queue of 3 that takes
//      2 a sender refuses the third of one sender (364) and, its queue full, the others' (365); a name without an inbox
//      363; two bad messages (one faults, one never ends) among honest ones to the bell: block 7: only they are lost.
//   block 7: a juror buys a cup: 4 $FABER allowed to chain.faber travel with the shop's message; one more by a
//      participant whose $FABER is locked, whose payment is lost and spends nothing; a carry above the allowance faults
//      (215). block 8: paid and collected. A direct transfer by order. tick, in force
//      from block 5, rings the bell at every block.
// The author's snapshot of block 6 holds waiting messages: a node loaded from it, and one that replays every block,
// reach the same head. Plain ES module, the same in Node and in a browser.
//
//   const r = await messagesScenario(crypto)   {head, blocks, checks: [{what, ok, got, want}], heads, bench, texts}

import { Node, MemoryStorage } from '../src/node.js';
import { CHAIN_REASON as R } from '../src/chain.js';
import { REASON_V2 } from '../src/box.js';
import { hash } from '../src/crypto.js';
import { FABER_NAME, FABER_THING } from '../src/faber.js';
import { yes } from './rules-scenario.js';
import { KEEPER, BUYER, PAID, BELL, TICK, SENDER, installMine, proposeThing5, proposeRule5, messageBench } from './message-programs.js';

/** What engines.mjs and messages-record.mjs compare: {height, hash, state, heads, checks, failed}. */
export async function messagesSummary(crypto) {
  const r = await messagesScenario(crypto);
  return { height: r.head.height, hash: r.head.hash, state: r.head.state, heads: hash(r.heads.join('\n')), checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => c.what) };
}

const ODD = {
  source: 'entry fn take(x) { return 0; }\nfn main(x) { return 0; }\n', reach: {},
  inbox: { entry: 'take', fuel: 200, queue: 3, sender: 2 },
};

/** opts: messageBench's; { chain: 6 } or { chain: 7 } plays it on a chain of that version. */
export async function messagesScenario(crypto, opts = {}) {
  const B = await messageBench(crypto, opts);
  const P = (i) => B.p(i), pub = (i) => B.pub(i), a = B.a;
  const read = (k) => { const t = a.read(k); return t === undefined || t === null ? null : JSON.parse(t); };
  const free = async (i) => (await a.balance(pub(i))).free;
  const signerOf = (k) => B.keys.people.find((p) => p.pub === k);
  const keeper = pub(0) + '.keeper', odd = pub(0) + '.odd', shop = pub(8) + '.shop', sender = pub(5) + '.sender';
  const buyer = (i) => pub(i) + '.buyer';
  const say = (list) => B.call(5, sender, 'send_all', list);
  const mail = (b) => (b.block.messages === undefined ? { lost: [], refused: [], runs: [] } : b.block.messages);
  const gone = (list) => list.map((x) => [x.from, x.number, x.reason]);
  let b;

  // blocks 1 and 2
  for (const i of [0, 1, 2, 3, 4, 5]) await B.order(P(i), { kind: 'deposit', amount: 100, from: 'locked' });
  await B.order(P(0), installMine('keeper', KEEPER));
  await B.order(P(0), installMine('odd', ODD));
  await B.order(P(6), installMine('buyer', BUYER));
  await B.order(P(7), installMine('buyer', BUYER));
  await B.order(P(8), installMine('shop', PAID));
  await B.order(P(5), installMine('sender', SENDER));
  b = await B.block();
  B.check('block 1: six deposits, six programs of Era version 5', b.reasons, Array(12).fill(0));
  await B.order(P(0), proposeThing5(BELL));
  await B.order(P(1), proposeRule5(TICK, true));
  b = await B.block();
  const p1 = await a.proposal(1), asked = (await a.waiting(p1.jury[0].validator))[0];
  B.check('block 2: a thing with an inbox to a jury of three, a rule that runs at every block to a vote of all', [b.reasons, p1.state, p1.jury.length, asked.inbox, asked.entries, (await a.proposal(2)).electorate], [[0, 0], 'waiting', 3, BELL.inbox, BELL.entries, 9]);

  // block 3
  const jurors = p1.jury.map((s) => s.validator);
  for (const k of jurors) await B.order(signerOf(k), { kind: 'vote', proposal: 1, verdict: 'approve' });
  for (const i of [0, 1, 2, 3, 4, 5, 6]) await B.order(P(i), yes(2));
  await B.call(0, keeper, 'stock', { item: 'sword', price: 5 });
  await B.call(0, keeper, 'stock', { item: 'bow', price: 6 });
  await B.call(6, keeper, 'stock', { item: 'bow', price: 1 });
  b = await B.block();
  B.check('block 3: the bell in force, the rule approved; prices named, by their owner alone', [b.reasons, (await a.proposal(1)).state, (await a.proposal(2)).state], [[...Array(12).fill(0), REASON_V2.failed], 'approved', 'approved']);

  // block 4: two ask for one sword
  for (const i of [6, 7]) await B.call(i, buyer(i), 'buy', { item: 'sword', keeper, limit: 5 });
  b = await B.block();
  B.check('block 4: two messages wait, nothing is given yet', [b.reasons, (await a.messages(keeper)).count, (await a.view(keeper, 'owner', '"sword"')).result, await a.sent(buyer(6), 1)], [[0, 0], 2, 'null', { reason: 0, state: 'waiting' }]);

  // block 5: one sword, one refusal; the bow's price moves in the block that asks for it
  const [first, second] = [6, 7].sort((x, y) => (buyer(x) < buyer(y) ? -1 : 1));
  await B.call(0, keeper, 'stock', { item: 'bow', price: 9 });
  await B.call(7, buyer(7), 'buy', { item: 'bow', keeper, limit: 6 });
  for (const i of [6, 7]) await B.call(i, buyer(i), 'learn', 1);
  b = await B.block();
  B.check('block 5: the sword to the first sender by name; the other\'s message alone is lost, by its fault', [b.reasons, gone(mail(b).lost), mail(b).runs.map((r) => [r.to, r.count, r.reason, r.alone !== undefined]), read(keeper + '/own/sword')],
    [[0, 0, 0, 0], [[buyer(second), 1, REASON_V2.failed]], [[keeper, 2, REASON_V2.failed, true]], buyer(first)]);
  B.check('and what its buyers hold: learn() in block 5 still read "waiting", as block 4 left it', [read(buyer(6) + '/ask/1'), read(buyer(7) + '/ask/1'), read(buyer(7) + '/ask/2')], [{ item: 'sword', seen: 5 }, { item: 'sword', seen: 5 }, { item: 'bow', seen: 6 }]);

  // block 6
  for (const i of [6, 7]) await B.call(i, buyer(i), 'learn', 1);
  await B.call(6, buyer(6), 'pushy', { item: 'sword', keeper });
  await say([[odd, 1, 3], ['chain.nobody', 1, 1], ['thing.bell', { n: 1 }, 2], ['thing.bell', { bad: 1 }, 1], ['thing.bell', { spin: 1 }, 1], ['thing.bell', { n: 5 }, 1]]);
  await B.order(P(9), installMine('sender', SENDER));
  b = await B.block();
  B.check('block 6: the bow is lost, its price above the limit; the third to one that takes two a sender 364, a name without an inbox 363', [b.reasons, gone(mail(b).lost), gone(mail(b).refused)],
    [[0, 0, 0, 0, 0], [[buyer(7), 2, REASON_V2.failed]], [[sender, 3, R.pastSender], [sender, 4, R.noInbox]]]);
  B.check('the winner holds the sword, the other learnt that its message was lost', [read(buyer(first) + '/mine/sword'), read(buyer(second) + '/mine/sword'), read(buyer(second) + '/ask/1')], [5, null, null]);
  B.check('a call that may write was refused and sent instead', (await a.sent(buyer(6), 2)), { reason: 0, state: 'waiting' });
  const snapshot = a.snapshotText();
  B.check('the snapshot of block 6 holds waiting messages', [(await a.messages(odd)).count, (await a.messages('thing.bell')).count, (await a.messages(keeper)).count], [2, 6, 1]);

  // block 7: the bad ones alone are lost; the queue of three; a payment by message
  await B.call(9, pub(9) + '.sender', 'send_all', [[odd, 1, 2], [keeper, { item: 'sword', limit: 9 }, 1]]);
  await say([[odd, 2, 2], [keeper, { item: 'none', limit: 1 }, 1]]);
  const J = [0, 1, 2, 3, 4, 5].find((i) => jurors.includes(pub(i)));
  const pays = (i, amount, allowed) => B.order(P(i), { kind: 'call', program: shop, entry: 'buy', input: JSON.stringify({ amount }), allow: [{ amount: allowed, program: FABER_NAME, thing: FABER_THING }] });
  const had = await free(J);
  await pays(J, 4, 4);
  await pays(6, 4, 4); // its $FABER is locked: the payment will be lost
  await pays(J, 9, 4); // more than its order allows
  b = await B.block();
  const bell = 'thing.bell/by/' + sender;
  B.check('block 7: of six messages to the bell (one of them of the rule) the one that faults and the one that never ends are lost, alone', [b.reasons, gone(mail(b).lost), read(bell)],
    [[0, 0, 0, 0, REASON_V2.beyondAllowance], [[buyer(6), 2, REASON_V2.failed], [sender, 7, REASON_V2.failed], [sender, 8, R.lostFuel]].sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1])), 7]);
  B.check('a queue of three takes the first of each sender before the second of any: one is refused (365)', [gone(mail(b).refused).map((x) => x[2]), (await a.messages(odd)).count], [[R.queueFull], 3]);
  B.check('nothing is paid yet', [await free(J), await free(8)], [had, 0]);

  // block 8: paid, collected; a direct transfer
  await B.call(J, FABER_NAME, 'transfer', { amount: 1, to: pub(9) });
  b = await B.block();
  B.check('block 8: 4 $FABER went from the juror to the shop\'s owner by message; the payment from a locked amount is lost and spent nothing', [b.reasons, await free(J), await free(8), await free(6), gone(mail(b).lost).filter((x) => x[0] === shop)], [[0], had - 5, 4, 0, [[shop, 2, REASON_V2.failed]]]);
  for (const i of [J, 6]) await B.call(i, shop, 'collect', 0);
  b = await B.block();
  B.check('block 9: the cup to the one who paid; the other learnt that it was not', [b.reasons, read(shop + '/cup/' + pub(J)), read(shop + '/cup/' + pub(6))], [[0, 0], 1, null]);

  // the rule rings at every block once in force
  for (let i = 0; i < 4; i++) b = await B.block();
  const p2 = await a.proposal(2);
  B.check('the rule runs at every block and its messages are applied in the next', [p2.state, b.block.rules.map((r) => [r.name, r.reason]), mail(b).runs.map((r) => [r.to, r.count, r.reason]), read('chain.tick/at') - read('thing.bell/by/chain.tick')], ['in force', [['tick', 0]], [['thing.bell', 1, 0]], p2.at]);

  // late nodes
  const texts = []; for (let h = 1; h <= a.head.height; h++) texts.push(await a.blockText(h));
  const replay = await Node.create({ genesis: B.genesis, crypto });
  for (const t of texts) { const r = await replay.receive(t); if (!r.ok) { B.check('a node that replays', r.why + ' ' + (r.text || ''), 'ok'); break; } }
  const storage = new MemoryStorage();
  await storage.put('snapshot', snapshot);
  const joined = await Node.load({ genesis: B.genesis, crypto, storage });
  B.check('a node loaded from the snapshot of block 6 has its waiting messages', [joined.head.height, (await joined.messages('thing.bell')).count], [6, 6]);
  for (const t of texts.slice(6)) { const r = await joined.receive(t); if (!r.ok) { B.check('a node that joins', r.why + ' ' + (r.text || ''), 'ok'); break; } }
  for (const [what, n] of [['replays every block', replay], ['joins from a snapshot with messages waiting', joined]]) B.check('a node that ' + what + ' reaches the same head', [n.head.height, n.head.hash, n.head.state], [a.head.height, a.head.hash, a.head.state]);
  return { head: a.head, blocks: B.blocks, checks: B.checks, heads: B.heads, bench: B, texts };
}
