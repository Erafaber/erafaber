// The proof of row 9d2 (blockchain/CONTRACT.md): a recorded scenario of three nodes in memory on a chain of version 8 with
// $FABER, whose day is 2 blocks and whose genesis has a rule with copies, chain.land (copy-programs.js LAND), that takes
// messages of copies of itself alone: three may wait, two of one sender a block. After every block the three nodes agree on
// its hash and state digest, and the invariant of $FABER holds on each. l0 .. l7 are the copies of p0 .. p7, `s` a sender of
// p0's, p6's and p7's, `desk` a program of p5's that takes what its owner's programs and the lands send.
//   block 1: the programs. block 2: l1 writes to l0, s of p6 (three times), of p7 and of p0, l0's own owner, too: the last
//      three are refused (382) and take no place. block 3: l0 applies the one; six lands write twice each and s of p7 four
//      times: three places, drawn among the six by the block's draw. block 4: the three are applied.
//   block 5: desk hears s of p5, a land and nobody else. block 6: each of its messages takes all that its group may use for
//      messages in a block: three wait; the next block applies one, and p5 installs a desk that hears programs of its own
//      alone: the land's that waited are lost (382) at their turn, and one sent in the same block is refused.
//   block 8: p5 proposes a land that hears things alone; block 9: the ballots; block 10: l1 writes to l2, which waits;
//   block 11: the new version is in force in every copy: the message is lost (382), and the next one refused.
// A node loaded from the snapshot of each height, and one that replays every block, reach the same head. Plain ES module,
// the same in Node and in a browser.
//
//   const r = await inboxScenario(crypto)   {head, blocks, checks: [{what, ok, got, want}], heads, bench, texts}

import { Node, MemoryStorage } from '../src/node.js';
import { CHAIN_REASON as R } from '../src/chain.js';
import { hash } from '../src/crypto.js';
import { yes } from './rules-scenario.js';
import { mine6, rule6 } from './link-programs.js';
import { SENDER } from './message-programs.js';
import { LAND, landWith, seedOf, copyBench } from './copy-programs.js';

/** The land of copy-programs.js with a small inbox that names the lands. */
export const NAMED = landWith([], { inbox: { ...LAND.inbox, from: ['chain.land.*'], queue: 3, sender: 2 } });
/** A program that keeps the sum of what each sender sent it, and burns `burn` fuel for each message. */
export const desk = (from, burn = 0, inbox = {}) => ({
  source: `fn at(who) { return join([self(), "/by/", who], ""); }
view fn by(who) { if exists(at(who)) { return read(at(who)); } return 0; }
entry fn take(n) { let to = fuel() - ${burn}; let k = at(stamp().from); if exists(k) { n = n + read(k); } write(k, n); while fuel() > to { } return 0; }
fn main(x) { return 0; }
`,
  reach: { write: ['{self}/by/*'] },
  inbox: { entry: 'take', fuel: burn + 2000, queue: 50, sender: 20, ...(from === null ? {} : { from }), ...inbox },
});

/** What engines.mjs and inbox-record.mjs compare: {height, hash, state, heads, checks, failed}. */
export async function inboxSummary(crypto) {
  const r = await inboxScenario(crypto);
  return { height: r.head.height, hash: r.head.hash, state: r.head.state, heads: hash(r.heads.join('\n')), checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => c.what) };
}

export async function inboxScenario(crypto) {
  const B = await copyBench(crypto, { name: 'erafaber-inbox-test', people: 8, chain: 8, seeds: [seedOf(NAMED)] });
  const a = B.a, l = (i) => B.land(i), s = (i) => B.name(i, 's'), box = B.name(5, 'desk'), snapshots = [a.snapshotText()];
  const next = async () => { const b = await B.block(); snapshots.push(a.snapshotText()); return b; };
  const mail = (b) => b.block.messages || { lost: [], refused: [], runs: [] };
  const land = (i, to, times = 1) => B.go(i, { send: Array.from({ length: times }, () => [to, 1]) }), other = (i, to, times = 1) => B.call(i, s(i), 'send_all', [[to, 1, times]]);
  const waits = async (to) => (await a.messages(to)).count, told = (i, j) => B.json(l(i) + '/told/' + l(j)), refused = (b) => mail(b).refused.map((x) => [x.from, x.reason]).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
  let b;

  // block 1
  for (const i of [0, 5, 6, 7]) await B.order(B.p(i), mine6('s', SENDER));
  await B.order(B.p(5), mine6('desk', desk(['{owner}.*', 'chain.land.*'], 240000 - 2000)));
  for (let i = 0; i < 8; i++) await B.turn(i);
  b = await next();
  B.check('block 1: the programs are in force; what reads them shows whom an inbox names, in order', [b.reasons.filter((r) => r !== 0), (await a.versions(box))[0].inbox.from, (await a.versions(l(3)))[0].inbox.from], [[], ['chain.land.*', '{owner}.*'], ['chain.land.*']]);

  // blocks 2 to 4
  await land(1, l(0));
  await other(6, l(0), 3); await other(7, l(0)); await other(0, l(0));
  b = await next();
  B.check('block 2: whom the inbox does not name is refused (382), its owner\'s own program too, and takes no place', [refused(b), await waits(l(0))], [[s(0), s(6), s(6), s(6), s(7)].sort().map((x) => [x, R.notNamed]), 1]);
  B.check('the sender reads it, and what it paid is the send alone', [await a.sent(s(6), 2), b.block.receipts.at(-1).fuel < 4000], [{ reason: R.notNamed, state: 'refused' }, true]);
  for (const i of [1, 2, 3, 4, 6, 7]) await land(i, l(0), 2);
  await other(7, l(0), 4);
  b = await next();
  const placed = [1, 2, 3, 4, 6, 7].filter((i) => mail(b).refused.filter((x) => x.from === l(i)).length === 1);
  B.check('block 3: three places for six lands: three of them have one each, by the block\'s draw', [b.draw, told(0, 1), await waits(l(0)), placed.length, mail(b).refused.filter((x) => x.reason === R.queueFull).length, mail(b).refused.filter((x) => x.reason === R.notNamed).length], [true, 2, 3, 3, 9, 4]);
  b = await next();
  B.check('block 4: the three are applied; nothing is drawn', [b.draw, mail(b).runs.map((x) => [x.to, x.count]), placed.map((i) => told(0, i))], [false, [[l(0), 3]], placed.map((i) => (i === 1 ? 4 : 2))]);

  // blocks 5 to 7
  await other(5, box); await land(2, box); await other(6, box);
  b = await next();
  B.check('block 5: desk takes what its owner\'s program and a land send', [refused(b), await waits(box)], [[[s(6), R.notNamed]], 2]);
  await land(1, box); await land(3, box);
  b = await next();
  B.check('block 6: one message a block is all that desk\'s budget holds', [b.reasons, mail(b).runs.map((x) => x.count), await waits(box)], [[0, 0], [1], 3]);
  await land(4, box);
  await B.order(B.p(5), mine6('desk', desk(['{owner}.*'], 1000)));
  b = await next();
  B.check('block 7: the list in force at the end of the block counts: the land\'s message of this block is refused', [b.reasons, refused(b), await waits(box)], [[0, 0], [[l(4), R.notNamed]], 2]);
  await B.order(B.p(5), rule6({ ...NAMED, inbox: { ...NAMED.inbox, from: ['thing.*'] } }));
  b = await next();
  B.check('block 8: what waited from whom the new version does not name is lost (382), and no run is made for it', [mail(b).lost.filter((x) => x.to === box).every((x) => x.reason === R.notNamed && x.from.startsWith('chain.land.')), mail(b).lost.length, await waits(box)], [true, 2, 0]);

  // blocks 9 to 11
  B.check('who votes sees whom the new version hears, and whom the one before', (await a.ballots(B.pub(0))).map((v) => [v.inbox.from, v.replaces.inbox.from]), [[['thing.*'], ['chain.land.*']]]);
  for (let i = 0; i < 8; i++) await B.order(B.p(i), yes(1));
  b = await next();
  const at = (await a.proposal(1)).at;
  while (a.head.height < at - 2) await next();
  await land(1, l(2));
  await next();
  B.check('the block before: the message waits', [a.head.height, await waits(l(2))], [at - 1, 1]);
  await land(1, l(2));
  b = await next();
  B.check('the version comes into force: the message that waited is lost, the one of this block refused, in every copy alike', [mail(b).lost.map((x) => [x.from, x.to, x.reason]), refused(b), await waits(l(2)), told(2, 1)], [[[l(1), l(2), R.notNamed]], [[l(1), R.notNamed]], 0, null]);

  // late nodes: one that replays, and one from the snapshot of every height
  const texts = []; for (let h = 1; h <= a.head.height; h++) texts.push(await a.blockText(h));
  for (let h = 0; h <= texts.length; h++) {
    let n;
    if (h === 0) n = await Node.create({ genesis: B.genesis, crypto }); else { const storage = new MemoryStorage(); await storage.put('snapshot', snapshots[h]); n = await Node.load({ genesis: B.genesis, crypto, storage }); }
    let why = 'ok';
    for (const t of texts.slice(h)) { const r = await n.receive(t); if (!r.ok) { why = r.why + ' ' + (r.text || ''); break; } }
    B.check(h === 0 ? 'a node that replays every block reaches the same head' : 'a node from the snapshot of block ' + h + ' reaches the same head', [why, n.head.height, n.head.hash, n.head.state], ['ok', a.head.height, a.head.hash, a.head.state]);
  }
  return { head: a.head, blocks: B.blocks, checks: B.checks, heads: B.heads, bench: B, texts };
}
