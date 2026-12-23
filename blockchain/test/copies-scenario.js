// The proof of row 9b2 (blockchain/CONTRACT.md): a recorded scenario of three nodes in memory on a chain of version 7 with
// $FABER, whose day is 2 blocks and whose genesis has a rule with copies, chain.land (copy-programs.js LAND). After every
// block the three nodes agree on its hash and state digest, and the invariant of $FABER holds on each. l0 .. l3 are the
// copies of p0 .. p3, `post` a post office of p4's.
//   block 1: the office; the rule under its own name publishes its numbers and is no land; l0 and l1 have a turn; p3 wakes
//      l2, which never acted: refused, and nothing is kept; p1 names l0 as a land it lets in. block 2: l0 asks l1 for a link,
//      l3 asks l0; p1 asks for its turn twice. block 3: l0 is let in: the link stands from block 4; l3, not named, is not.
//   block 4: p0 alone sends: its turn gives l0's and l1's. It gives wood live, sends l2 a message and puts a letter in its slot.
//   block 5: l2 applies the message. p1 asks for l0's turn, being the owner of a land linked with it, then p0 for its own: one
//      turn. p3 is refused. p5 proposes a new version of the rule (three wood a turn, not two).
//   block 6: the ballots. block 7: l0 sends l2 another message, which waits.
//   block 8: the new version is in force in every copy: the message that waited is applied by it, l2 and l3 have a turn of it,
//      and so has l0; the link stands, and what l0's turn calls along it runs the new version too.
//   block 9: l0's turn gives l1's, both by the new version. The owner of l1 closes the link by an order; p3 cannot.
//   block 10: l0's turn is its own alone. blocks 11 and 12 are empty; block 13: l1 goes on from where it stopped.
// A node loaded from the snapshot of each height, and one that replays every block, reach the same head. Plain ES module,
// the same in Node and in a browser.
//
//   const r = await copiesScenario(crypto)   {head, blocks, checks: [{what, ok, got, want}], heads, bench, texts}

import { Node, MemoryStorage } from '../src/node.js';
import { CHAIN_REASON as R } from '../src/chain.js';
import { REASON_V2 } from '../src/box.js';
import { hash } from '../src/crypto.js';
import { yes } from './rules-scenario.js';
import { POST, mine6, rule6 } from './link-programs.js';
import { RULE, landWith, copyBench } from './copy-programs.js';

/** What engines.mjs and copies-record.mjs compare: {height, hash, state, heads, checks, failed}. */
export async function copiesSummary(crypto) {
  const r = await copiesScenario(crypto);
  return { height: r.head.height, hash: r.head.hash, state: r.head.state, heads: hash(r.heads.join('\n')), checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => c.what) };
}

/** opts: copyBench's; { chain: 8 } plays it on a chain of version 8. */
export async function copiesScenario(crypto, opts = {}) {
  const B = await copyBench(crypto, { people: 6, ...opts });
  const a = B.a, l = (i) => B.land(i), post = B.name(4, 'post'), snapshots = [a.snapshotText()];
  const next = async () => { const b = await B.block(); snapshots.push(a.snapshotText()); return b; };
  const some = (i) => { const x = B.at(i); return x === null ? null : [x.at, x.turns, x.wood]; };
  const keysOf = (name) => JSON.parse(a.snapshotText()).pairs.map((x) => x[0]).filter((k) => k.startsWith(name + '/') || (k.startsWith('~') && k.includes(name)));
  let b;

  // block 1
  await B.order(B.p(4), mine6('post', POST));
  await B.call(0, RULE, 'publish', null);
  await B.call(5, RULE, 'turn', null);
  await B.turn(0); await B.turn(1);
  await B.turn(3, 2);
  await B.go(1, { mate: [l(0)] });
  b = await next();
  B.check('block 1: two copies have a turn; the rule itself is no land, and holds what it published', [b.reasons, some(0), some(1), B.json(RULE + '/numbers'), B.json(RULE + '/land')], [[0, 0, REASON_V2.failed, 0, 0, REASON_V2.failed, 0],[1, 1, 2], [1, 1, 2], { food: 1, wood: 2 }, null]);
  B.check('a copy of one who never acted answers a view, and a refused call of it keeps nothing', [await B.view(l(2), 'look'), keysOf(l(2))], [{ colour: 'green', land: { at: 0, food: 100, turns: 0, wood: 0 } }, []]);
  const versions = await a.versions(l(2));
  B.check('the versions and the inventor of a copy are the rule\'s', [versions.map((v) => [v.version, v.state, v.copies]), await a.inventor(l(2)), await a.versions(RULE + '.' + 'f'.repeat(64))], [[[1, 'in force', true]], 'chain', null]);

  // blocks 2 and 3
  await B.go(0, { link: [l(1)] });
  await B.turn(1); await B.turn(1);
  await B.go(3, { link: [l(0)] });
  b = await next();
  B.check('block 2: two turns asked for one copy in one block give one', [b.reasons, some(1)], [[0, 0, 0, 0], [2, 2, 4]]);
  b = await next();
  B.check('block 3: a land whose owner did not name it lets no other in', [B.linksOf(b).answers.map((x) => [x.from, x.reason]).sort(), (await a.link(l(3), l(0))).state], [[[l(0), 0], [l(3), R.linkRefused]].sort(), 'none']);
  B.check('block 3: the rule for links tells a true copy by its name; both sides read the link', [B.linksOf(b).stand, (await a.link(l(1), l(0))).state, (await a.links(l(0))).group], [[[l(0), l(1)].sort()], 'stands', [l(0), l(1)].sort()]);

  // block 4
  await B.turn(0);
  await B.go(0, { give: [[l(1), 1]], send: [[l(2), 5]], put: [[post, 7]] });
  b = await next();
  B.check('block 4: one of the two owners sends nothing: the turn the other asks gives both theirs, and wood passes live', [b.reasons, some(0), some(1)], [[0, 0], [4, 2, 3], [4, 3, 7]]);
  B.check('the letter is in the copy\'s own slot; the message waits for a copy that never acted', [B.json(post + '/box/' + l(0) + '/letters'), (await a.messages(l(2))).first.map((x) => [x.from, x.value]), (await a.sent(l(0), 2)).state], [{ from: 0, list: [7] }, [[l(0), '5']], 'waiting']);

  // block 5
  const NEXT = landWith([['wood: 2}', 'wood: 3}']]);
  await B.turn(1, 0);
  await B.turn(0);
  await B.turn(3, 0);
  await B.order(B.p(5), rule6(NEXT));
  b = await next();
  B.check('block 5: the owner of a linked land may ask for the turn, a stranger may not; the owner\'s own order finds it given', [b.reasons, some(0), some(1)], [[0, 0, REASON_V2.failed, 0], [5, 3, 5], [5, 4, 9]]);
  B.check('l2 applied the message by the text in force', B.json(l(2) + '/told/' + l(0)), 10);
  B.check('who votes sees that the rule has copies, and the one it replaces too', (await a.ballots(B.pub(0))).map((v) => [v.name, v.copies, v.every, v.replaces.copies]), [[RULE, true, false, true]]);

  // blocks 6 and 7
  for (const i of [0, 1, 3, 4, 5]) await B.order(B.p(i), yes(1));
  b = await next();
  B.check('block 6: approved by the five who acted, in force two blocks later', [b.reasons, (await a.proposal(1)).state, (await a.proposal(1)).at], [Array(5).fill(0), 'approved', 8]);
  await B.turn(0);
  await B.go(0, { send: [[l(2), 5]] });
  b = await next();
  B.check('block 7: the version before still, in every copy', [b.reasons, some(0), some(1)], [[0, 0], [7, 4, 7], [7, 5, 11]]);

  // block 8: in force
  for (const i of [0, 2, 3]) await B.turn(i);
  b = await next();
  B.check('block 8: the new version in every copy, one that never had a turn too; what is called along a link runs it too', [b.reasons, some(0), some(1), some(2), some(3)], [[0, 0, 0], [8, 5, 10], [8, 6, 14], [8, 1, 3], [8, 1, 3]]);
  B.check('the message that waited was applied by the new version; the link stands', [B.json(l(2) + '/told/' + l(0)), (await a.link(l(0), l(1))).state, (await a.versions(l(3))).map((v) => v.state)], [25, 'stands', ['retired', 'in force']]);
  await B.turn(0);
  await B.order(B.p(1), { kind: 'unlink', name: RULE, with: l(0) });
  await B.order(B.p(3), { kind: 'unlink', name: RULE, with: l(0) });
  b = await next();
  B.check('block 9: both by the new version; the owner of l1 closes its link by an order, a stranger\'s order is about its own copy (380)', [b.reasons, some(0), some(1), B.linksOf(b).closed.map((x) => x.reason)], [[0, 0, R.nothingToClose], [9, 6, 13], [9, 7, 17], [R.closedBySide]]);
  await B.turn(0);
  b = await next();
  B.check('block 10: alone again, l0\'s turn is its own; l1 stands still', [b.reasons, some(0), some(1), (await a.links(l(0))).group], [[0], [10, 7, 16], [9, 7, 17], [l(0)]]);
  await next(); await next();
  await B.turn(1);
  b = await next();
  B.check('block 13: l1 goes on from where it stopped: one turn, nothing for the blocks it missed', [b.reasons, some(1)], [[0], [13, 8, 20]]);
  B.check('the chain keeps one record a version, whatever the copies that ran it', JSON.parse(a.snapshotText()).pairs.filter(([k, v]) => k.startsWith('~prog/') && JSON.parse(v).copies === true).length, 2);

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
