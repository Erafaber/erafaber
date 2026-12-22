// The checks of chain-links.mjs on what lib/chain-links-probe.mjs gives, in Node and in Chromium's workers.
//   linksChecks(r, E, x, node, record)   r: the Report; E: the engine's name; x: the probe's answer; node: Node's answer to
//                                        compare with (null in Node); record: links-head.json
import { stable } from './check.mjs';
import { PARTS, POPULATION, SEEDS, TURNS, MIXED, GRAPHS, HEAVY, SLOT_BLOCKS } from './chain-links-probe.mjs';

const MIN_CHECKS = 26;       // the recorded scenario's own checks: it must not silently lose some
const MIN_VECTORS = 47;      // era6.json
const CEILING = 16;          // programs of a group (the contract's, written here so that a change of limits.js is seen)
const BUDGET = 1500000, OWN = 500000; // fuel of a group a block, and what each program brings
const MATES = 105;           // of the study's stranger
const FAILED = 214, SHARED = 375, REACH = 114, INBOX = 361, RULE = 376;

export function linksChecks(r, E, x, node, record) {
  r.equal(`${E}: every part ran to the end`, x.errors, {});
  const part = (name, f) => { if (x[name] !== undefined) f(x[name]); };

  part('recorded', (o) => {
    r.equal(`${E}: the recorded scenario ends on links-head.json's head (height, hash, state digest, every block's head)`, [o.head.height, o.head.hash, o.head.state, o.heads], [record.height, record.hash, record.state, record.heads]);
    r.atLeast(`${E}: the recorded scenario's own checks`, o.checks, MIN_CHECKS);
    r.equal(`${E}: its checks that failed`, o.failed, []);
    r.equal(`${E}: a node that replays every block has the author's hash and state digest after each`, o.replay, { refused: null, differs: null });
    r.equal(`${E}: late nodes, one from the snapshot of every height`, o.late.length, o.blocks);
    r.ok(`${E}: one of these snapshots holds links that stand, that wait for room and that are asked, all three`, o.late.some((l) => l.holds.every((n) => n > 0)), o.late.map((l) => l.holds));
    r.equal(`${E}: late nodes that lost a link, refused a block or ended on another head`, o.late.filter((l) => stable(l.loaded) !== stable(l.holds) || l.refused !== null || !l.same), []);
  });

  for (const [k, name] of ['apart', 'apart2'].entries()) part(name, ([o]) => {
    const T = `${E}: population of ${POPULATION}, seed ${SEEDS[k]}`, s = o.said;
    r.equal(`${T}: blocks measured; of them each group alone, and each group's orders alone on a node of its own`, [o.seed, o.digests.length, o.apart, o.alone], [SEEDS[k], TURNS, TURNS - MIXED.length, MIXED.length]);
    r.equal(`${T}: blocks whose state digest changes with the order of different groups' orders (two other orders of each)`, o.orderDiffers, []);
    r.equal(`${T}: blocks whose records of links and messages, or an order's receipt, change with it`, o.recordDiffers, []);
    r.equal(`${T}: of these ${2 * TURNS} blocks, those that are other blocks (another hash)`, o.hashes, 2 * TURNS);
    r.equal(`${T}: blocks where each group run alone and the writes joined give another state digest, record or receipt than the block run whole`, o.apartDiffers, []);
    r.equal(`${T}: with new versions and closes by order, blocks where each group's orders alone on a node, joined, give another key`, o.aloneDiffers, []);
    r.equal(`${T}: keys two groups wrote in one block`, o.two, []);
    r.equal(`${T}: groups past a ceiling, and groups the chain's books tell otherwise than the links`, [o.over, o.wrong], [[], []]);
    r.ok(`${T}: the case holds groups up to ${CEILING - 2} programs or more, 60 programs in groups, 100 messages applied, 20 lost, 100 asks let in, 100 refused, 20 links closed, 100 begun, 15 waiting, 10 versions installed, 5 closes by order, 200 slots`,
      s.largest >= CEILING - 2 && s.grouped >= 60 && s.applied >= 100 && s.lost >= 20 && s.accepted >= 100 && s.refused >= 100 && s.closed >= 20 && s.stood >= 100 && s.waited >= 15 && s.installed >= 10 && s.unlinked >= 5 && s.slots >= 200, s);
  });

  part('control', ([a, b]) => {
    r.ok(`${E}: control: two orders inside one group do depend on their order (another digest)`, a.group === 2 && b.group === 2 && a.orders === 2 && b.orders === 2 && a.state !== b.state && a.failing.length + b.failing.length === 0, [a, b]);
  });

  part('ceilings', (rows) => {
    r.equal(`${E}: the graphs that try to pass the ceilings`, rows.map((o) => o.graph), GRAPHS);
    for (const o of rows) {
      const T = `${E}: ${o.graph}`;
      r.atMost(`${T}: programs of the largest group, found from the links alone`, o.largest, CEILING);
      r.equal(`${T}: groups that spent more than their budget or a part of it, by the blocks' own records; books that differ from the links`, [o.over, o.wrong], [[], []]);
      r.atMost(`${T}: links of one program`, o.links, 16);
      r.ok(`${T}: it does try: a group of ${CEILING - 2} or more, links that wait, over 0.9 of a budget spent`, o.largest >= CEILING - 2 && o.waited > 0 && o.stood >= 30 && o.most > 900, o);
    }
  });

  part('stranger', (o) => {
    r.equal(`${E}: the stranger, its links the newest: mates whose keys, or what the called mate keeps of them, differ from the World without it`, [o.newest.differ, o.newest.mates, o.newest.kept], [0, MATES, MATES]);
    r.equal(`${E}: the stranger, its links the oldest, behind a rule that looks at the room its mates need: the same`, [o.guarded.differ, o.guarded.mates, o.guarded.kept, o.guarded.stands], [0, MATES, MATES, 0]);
    r.ok(`${E}: control: the oldest with no such rule changes the mates (the case can see a difference), and it is then linked with all 15`, o.open.differ === MATES && o.open.stands === 15, o.open);
  });

  part('budget', (o) => {
    const all = (n, v) => Array(n).fill(v), H = HEAVY, b = H.blocks;
    const outside = (q) => [q.outside, q.told, q.took], full = [all(H.outside, b), all(H.outside, b - 1), all(b, H.outside)];
    r.equal(`${E}: a heavy member by orders: every program outside its group has its turn, its call and its message in every block`, outside(o.orders), full);
    r.ok(`${E}: it slows its own group: part of what it asked for is done, though the group's budget is used (over 0.9 of it)`, o.orders.group === H.group && o.orders.heavy >= 0.4 * o.orders.asked && o.orders.heavy <= 0.85 * o.orders.asked && o.orders.spent.reduce((s, n) => s + n, 0) >= 0.9 * b * BUDGET, o.orders);
    r.equal(`${E}: a heavy member by messages: every program outside its group has its turn, its call and its message in every block`, outside(o.mail), full);
    r.ok(`${E}: its messages take at most half of its group's budget; the rest wait, none is lost`, o.mail.heavy + o.mail.waiting === o.mail.sent && o.mail.waiting > 0.3 * o.mail.sent && Math.max(...o.mail.mail) <= BUDGET / 2 && Math.max(...o.mail.mail) > 0.9 * BUDGET / 2, o.mail);
    r.equal(`${E}: blocks where a group spent past its budget or a part of it`, [o.orders.over, o.mail.over], [[], []]);
    const rows = o.whole.rows, big = rows[0] || [];
    r.equal(`${E}: runs larger than a whole budget, in a group and of a program alone, end out of fuel in one block, having spent it once`, big.filter((q) => q[2] !== 0), [[0, 'work', 2, BUDGET], [H.group + 2, 'forever', 2, OWN]]);
    r.equal(`${E}: in the same block a program outside works; in the next one the mate's order and the program's own go on; nothing is left`, [big.filter((q) => q[2] === 0).map((q) => q[0]), (rows[1] || []).map((q) => [q[0], q[2]]), o.whole.worked, o.whole.never, o.whole.left], [[H.group + 3], [[1, 0], [H.group + 2, 0]], [0, 1, 1, 1], 0, 0]);
    r.equal(`${E}: the two nodes agree on every block of it`, [o.orders.failing, o.mail.failing, o.whole.failing], [[], [], []]);
  });

  part('slots', (o) => {
    r.equal(`${E}: blocks played with slots; the office joins no group`, [o.blocks, o.group], [SLOT_BLOCKS, 1]);
    r.equal(`${E}: every slot holds what its own caller put and nothing else, each refusal and each count of the program as the orders say`, o.wrong, []);
    r.ok(`${E}: the case holds 80 puts, 20 undone (${FAILED}), 20 into another caller's slot, 20 into its owner's, 20 through a linked program, 20 messages by which the program tries itself (all lost)`, o.puts >= 80 && ['bad', 'into', 'person', 'relay', 'send'].every((k) => o.ops[k] >= 20) && o.lost >= 20, o);
    r.equal(`${E}: declarations of slots refused, by reason`, o.refused, {
      'a key every caller shares': SHARED, 'a slot in the reach of the program': REACH, 'no place': REACH, 'the slot as a prefix': REACH, 'under the owner': REACH,
      'a place inside another': SHARED, 'the inbox': INBOX, 'the rule for links': RULE, 'the old {caller}': REACH,
    });
    r.equal(`${E}: the two nodes agree on every block of the slots`, o.failing, []);
  });

  part('refused', (o) => {
    r.equal(`${E}: the forged blocks are of a full group: its programs, its budget`, o.whole, [CEILING, BUDGET]);
    r.equal(`${E}: blocks signed with another record of the links or with work past a budget: refused, why, nothing of it kept, the true one taken`, o.rows, [
      'the asks are said refused', 'a link past the ceiling stands', 'a link nobody asked for', 'a close left out', 'another answer to an ask', 'no record of the links at all',
    ].map((w) => [w, false, 'links', true, true]).concat(['an order past the budget', 'an order past the budget said to have ended out of fuel', 'a stranger\'s order past the strangers\' part'].map((w) => [w, false, 'group', true, true])));
    r.equal(`${E}: nothing else failed`, o.failing, []);
  });

  part('vectors', (o) => {
    r.atLeast(`${E}: conformance vectors of Era version 6 (era6.json)`, o.count, MIN_VECTORS);
    r.equal(`${E}: vectors of Era version 6 that differ from their expectation`, o.failures, []);
  });

  if (node !== null) for (const p of PARTS) r.ok(`${E}: ${p}: everything equals Node's, digests included`, x[p] !== undefined && stable(x[p]) === stable(node[p]), `${E} ${stable(x[p])?.slice(0, 200)}; Node ${stable(node[p])?.slice(0, 200)}`);
}

/** How much of its work each part of a crowded group had done, in %: {orders: {heavy, mates}, mail: {heavy, mates}}. */
export const speedOf = (x) => {
  if (!x.budget) return null;
  const pct = (n, of) => Math.round((100 * n) / of), { orders, mail } = x.budget;
  return { orders: { heavy: pct(orders.heavy, orders.asked), mates: orders.mates.map((n) => pct(n, HEAVY.blocks)) }, mail: { heavy: pct(mail.heavy, mail.sent), mates: mail.mates.map((n) => pct(n, HEAVY.blocks)) } };
};
