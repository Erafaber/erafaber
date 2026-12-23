// The checks of chain-copies.mjs on what lib/chain-copies-probe.mjs gives, in Node and in Chromium's workers.
//   copiesChecks(r, E, x, node, record)   r: the Report; E: the engine's name; x: the probe's answer; node: Node's answer to
//                                         compare with (null in Node); record: copies-head.json
import { stable } from './check.mjs';
import { PARTS, ATTACK, TURN_BLOCKS, SILENT, POPULATION, COPIES, BLOCKS } from './chain-copies-probe.mjs';

const MIN_CHECKS = 33;      // the recorded scenario's own checks: it must not silently lose some
const VERSION = 7, CEILING = 16; // of the chain; programs of a group (written here so that a change of limits.js is seen)
// the reasons, as the contract gives them
const NO_KEY = 209, NO_PROGRAM = 211, FAILED = 214, BAD_NAME = 302, NO_NAME = 304, WRITES_OTHERS = 359, NO_INBOX = 363, NO_LINKS = 370, RULE_SAID_NO = 374, COPIES_DIFFER = 381;

export function copiesChecks(r, E, x, node, record) {
  r.equal(`${E}: every part ran to the end`, x.errors, {});
  const part = (name, f) => { if (x[name] !== undefined) f(x[name]); };

  part('recorded', (o) => {
    r.equal(`${E}: the recorded scenario, on chain version ${VERSION}, ends on copies-head.json's head (height, hash, state digest, every block's head)`, [o.chain, o.head.height, o.head.hash, o.head.state, o.heads], [VERSION, record.height, record.hash, record.state, record.heads]);
    r.atLeast(`${E}: the recorded scenario's own checks`, o.checks, MIN_CHECKS);
    r.equal(`${E}: its checks that failed`, o.failed, []);
    r.equal(`${E}: a node that replays every block has the author's hash and state digest after each`, o.replay, { refused: null, differs: null });
    r.equal(`${E}: late nodes, one from the snapshot of every height`, o.late.length, o.blocks);
    r.equal(`${E}: late nodes that refused a block or ended on another head`, o.late.filter((l) => l.refused !== null || !l.same), []);
  });

  part('attack', ([copy, linked, old]) => {
    const every = Array(ATTACK.blocks).fill(1), T = `${E}: ${ATTACK.strangers} strangers' refused orders, each with an input of ${ATTACK.junk} values, first in every block`;
    r.equal(`${T}: the turns a copy's owner has, block by block`, [copy.chain, copy.group, copy.turns], [VERSION, 1, every]);
    r.equal(`${T} to the copy linked with it: the same`, [linked.chain, linked.group, linked.turns], [VERSION, 2, every]);
    r.ok(`${T}: control: the player of a land that is one program of the chain, on chain version 6, loses 2 turns or more, and not all`, old.chain === 6 && old.turns.length === ATTACK.blocks && old.turns.filter((n) => n === 0).length >= 2 && old.turns.includes(1), old);
    r.ok(`${T}: the attack reaches all three: 10 of its orders or more in the blocks, every one refused by the program (${FAILED})`, [copy, linked, old].every((o) => o.junk.taken >= 10 && stable(o.junk.reasons) === stable([FAILED])), [copy.junk, linked.junk, old.junk]);
    r.equal(`${E}: the attack: the two nodes agree on every block`, [copy.failing, linked.failing, old.failing], [[], [], []]);
  });

  part('vote', (o) => {
    r.equal(`${E}: the owner of a copy alone: it installs and retires nothing under its copy's name (${BAD_NAME}); it may propose`, o.tries, [BAD_NAME, BAD_NAME, BAD_NAME, BAD_NAME, 0]);
    r.equal(`${E}: its proposal, with its own vote alone, is refused, and its copy runs the text it ran`, o.alone, { state: 'refused', versions: ['in force'], ran: 1 });
    const at = o.rows.length ? o.rows[0][2] : 0;
    r.equal(`${E}: a vote of all: the versions the 24 copies ran, asked in the last block before it comes into force, in that block and in the next`, [o.approved, o.rows], ['approved', [[at - 1, [1], at], [at, [3], at], [at + 1, [3], at]]]);
    r.equal(`${E}: the snapshot a late node is loaded from holds a link of two copies that stands, a message waiting for a copy and the vote open`, [o.late.link, o.late.waiting, o.late.proposal], ['stands', 1, 'open']);
    r.equal(`${E}: this late node takes every block after, the change of version among them, to the same head`, [o.late.refused, o.late.same], [null, true]);
    r.equal(`${E}: the message was applied by the text then in force, from the copy that sent it; the link still stands`, [o.told.from, o.told.v, o.link], [true, 1, 'stands']);
    r.atMost(`${E}: records of programs the chain keeps (chain.faber and the versions of the rule, whatever the copies)`, o.records, 4);
    r.equal(`${E}: the two nodes agree on every block of the vote`, o.failing, []);
  });

  part('turns', (o) => {
    r.equal(`${E}: a land that asks another for a link, whose owner did not name it, is refused by that land's rule (${RULE_SAID_NO})`, o.uninvited, [[true, RULE_SAID_NO]]);
    r.equal(`${E}: the lands begin in groups of`, o.groups, [3, 3, 3, 2, 2, 1, 2, 2]);
    r.equal(`${E}: after each of ${TURN_BLOCKS} blocks every land has the turns, the block of the last, the food and the wood that the orders say: one a block at most, for its whole group, and nothing for the blocks it missed; each stranger's order refused`, o.wrong, []);
    r.ok(`${E}: the owners of lands ${SILENT.join(' and ')} send no order in these blocks, and these lands have ${TURN_BLOCKS} turns and 5 or more`, o.silentOrders === 0 && o.silent[0] === TURN_BLOCKS && o.silent[1] >= 5 && o.silent[1] <= TURN_BLOCKS, o.silent);
    r.ok(`${E}: the case holds 10 turns asked again in the same block, 5 asked by a partner's owner, 10 by strangers, 10 blocks a land stood still`, o.twice >= 10 && o.byPartner >= 5 && o.strangers >= 10 && o.missed >= 10, o);
    r.equal(`${E}: an owner's order closed the link: land 0's group after it`, o.after, 2);
    r.equal(`${E}: the two nodes agree on every block of the turns`, o.failing, []);
  });

  part('apart', (o) => {
    const T = `${E}: population of ${POPULATION}, ${COPIES} of them copies of one rule`, s = o.said;
    r.equal(`${T}: blocks measured`, [o.copies, o.digests.length], [COPIES, BLOCKS]);
    r.equal(`${T}: blocks where each group run alone and the writes joined give another state digest, record or receipt than the block run whole`, o.apartDiffers, []);
    r.equal(`${T}: blocks whose state digest, or records of links and messages or receipts, change with the order of the groups' orders`, [o.orderDiffers, o.recordDiffers], [[], []]);
    r.equal(`${T}: of these ${BLOCKS} blocks, those that are other blocks (another hash)`, o.hashes, BLOCKS);
    r.equal(`${T}: keys two groups wrote in one block`, o.two, []);
    r.ok(`${T}: the new version came into force after the first block measured and before the last, for the copies alone`, o.inForce > 0 && o.inForce < BLOCKS - 1 && stable(o.versions) === stable([['retired', 'in force'], ['in force']]), [o.inForce, o.versions]);
    r.ok(`${T}: that block with each group's orders alone on a node of its own, joined, gives the same keys (5 groups or more)`, o.alone >= 5 && o.aloneDiffers.length === 0, [o.alone, o.aloneDiffers]);
    r.atMost(`${T}: programs of the largest group`, s.largest, CEILING);
    r.ok(`${T}: the case holds groups of 10 or more, copies and programs in one group, 100 messages applied, 10 lost, 50 asks let in, 50 refused, 10 links closed, 50 begun, 100 slots`,
      s.largest >= 10 && s.mixed >= 50 && s.grouped >= 100 && s.applied >= 100 && s.lost >= 10 && s.accepted >= 50 && s.refused >= 50 && s.closed >= 10 && s.stood >= 50 && s.slots >= 100, s);
  });

  part('keys', (o) => {
    r.equal(`${E}: under whose name a copy, another copy, the rule itself and a player's program of the same text could write, of eight names each tried`, o.rows, { copy: ['copy'], other: ['other'], rule: ['rule'], mine: ['mine'] });
    r.equal(`${E}: every other write was outside the reach (${NO_KEY}); the keys kept are the four writers' own`, [o.reasons, o.kept, o.failing], [[NO_KEY], 4, []]);
  });

  part('names', (o) => {
    r.equal(`${E}: orders that would take a copy's name, reach its keys, or give or take copies, by reason`, o.taken, {
      'an install': BAD_NAME, 'an install, its end': BAD_NAME, 'a thing': BAD_NAME, 'a rule': BAD_NAME, 'a rule, whole': BAD_NAME,
      'a reach on a copy': WRITES_OTHERS, 'a reach on the rule': WRITES_OTHERS, 'a reach on what begins as a copy': WRITES_OTHERS,
      'copies of an install': 'shape', 'copies of a thing': 'shape', 'copies at every block': 'shape', 'copies taken from a rule': COPIES_DIFFER, 'copies given to a rule': COPIES_DIFFER,
      'the unlink of a copy by its name': BAD_NAME,
    });
    const { 'a copy': copy, ...bad } = o.imitated, { 'a letter like another': other, ...plain } = bad;
    r.equal(`${E}: control: a copy whose owner never acted is a program for an order (it ran and refused, ${FAILED}), a call, a message and an ask`, copy, [FAILED, 0, 0, [], []]);
    r.equal(`${E}: names of that form that are no copy, tried`, Object.keys(bad).length, 12);
    r.equal(`${E}: those that were a program for an order (${NO_NAME}), a call (${NO_PROGRAM}), a message (${NO_INBOX}) or an ask (${NO_LINKS})`, Object.entries(plain).filter(([, v]) => stable(v) !== stable([NO_NAME, 0, NO_PROGRAM, [NO_INBOX], [NO_LINKS]])), []);
    r.equal(`${E}: a name with a letter that only looks the same: no program for an order, and the program that names it ends there`, other, [NO_NAME, NO_PROGRAM, null, [], []]);
    const known = ['a copy', 'a rule without copies', 'no such rule', 'the currency']; // the form is a copy's: the shape of an order cannot tell
    r.equal(`${E}: names an allowance and an unlink may hold on chain version 7: those of a copy's exact form; on version 6 none`, Object.entries(o.shapes).filter(([k, v]) => stable(v) !== stable([known.includes(k), known.includes(k), false, false])), []);
    r.equal(`${E}: such names with a key of their own in the state; blocks the nodes differ on`, [o.kept, o.failing], [0, []]);
  });

  part('refused', (o) => {
    r.equal(`${E}: blocks signed by their author with something changed: refused, why, nothing of it kept, the true one taken`, o.rows, [
      ['a copy\'s turn left out of the state', 'state digest'], ['the ask of a copy said refused', 'links'], ['the message to a copy said lost', 'messages'], ['a turn of two linked copies with less fuel', 'receipt'],
      ['a stranger\'s turn said to have ended well', 'receipt'], ['the order of one copy given to another', 'order'], ['a stranger\'s close of a link', 'receipt'], ['an owner\'s close left out', 'links'],
    ].map(([what, why]) => [what, false, why, true, true]));
    r.equal(`${E}: blocks both nodes hold in the end; nothing else failed`, [o.height, o.failing], [8, []]);
  });

  if (node !== null) for (const p of PARTS) r.ok(`${E}: ${p}: everything equals Node's, digests included`, x[p] !== undefined && stable(x[p]) === stable(node[p]), `${E} ${stable(x[p])?.slice(0, 200)}; Node ${stable(node[p])?.slice(0, 200)}`);
}
