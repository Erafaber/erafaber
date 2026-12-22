// The checks of chain-messages.mjs on what lib/chain-messages-probe.mjs gives, in Node and in Chromium's worker.
//   messagesChecks(r, E, x, node, record)   r: the Report; E: the engine's name; x: the probe's answer; node: Node's
//                                           answer to compare with (null in Node); record: messages-head.json
import { stable } from './check.mjs';
import { PARTS, POPULATION, SEEDS, TURNS, ORDERS, FLOOD, LONG, MONEY_BLOCKS } from './chain-messages-probe.mjs';

const MIN_CHECKS = 19;        // the recorded scenario's own checks: it must not silently lose some
const MIN_VECTORS = 55;       // era5.json
const FLOOD_MOST = { seed: 1.06, mine: 1.08 }; // the victim's work under the flood against its work without one: a short name (the study's case), a program of mine
const WORK = [200000, 260000]; // the victim's work without a flood: the study's was 232,801 in 10 blocks. More would hide a flood
const RUN_CHARS = 262144;     // characters of values one run applies, at most (limits.js MESSAGES.chars)
const INPUT = 1048576;        // characters the box takes as an input
const FAILED = 214, WRONG_KIND = 205, BEYOND = 215, PAST_SENDER = 364, NO_FUEL = 366;

/** The victim's work against another run's. */
const ratio = (a, b) => (a.own + a.applying) / (b.own + b.applying);

export function messagesChecks(r, E, x, node, record) {
  r.equal(`${E}: every part ran to the end`, x.errors, {});
  const part = (name, f) => { if (x[name] !== undefined) f(x[name]); };

  part('recorded', (o) => {
    r.equal(`${E}: the recorded scenario ends on messages-head.json's head (height, hash, state digest, every block's head)`, [o.head.height, o.head.hash, o.head.state, o.heads], [record.height, record.hash, record.state, record.heads]);
    r.atLeast(`${E}: the recorded scenario's own checks`, o.checks, MIN_CHECKS);
    r.equal(`${E}: its checks that failed`, o.failed, []);
    r.equal(`${E}: a node that replays every block has the author's hash and state digest after each`, o.replay, { refused: null, differs: null });
    r.ok(`${E}: after each of its ${o.blocks} blocks created - destroyed - cut = the total = every balance`, o.supply.length === o.blocks && o.supply.every((s) => s[0] === s[1] && s[1] === s[2] && s[0] > 0), o.supply);
    r.atLeast(`${E}: heights whose snapshot holds waiting messages, a late node loaded from each`, o.late.length, 5);
    r.atLeast(`${E}: the most messages waiting in one of these snapshots`, Math.max(0, ...o.late.map((l) => l.waiting)), 9);
    r.equal(`${E}: late nodes that lost a waiting message, refused a block or ended on another head`, o.late.filter((l) => l.loaded !== l.waiting || l.refused !== null || !l.same), []);
  });

  part('order', (o) => {
    r.equal(`${E}: the seeds of the populations played`, o.seeds.map((s) => [s.seed, s.runs.length]), SEEDS.map((s) => [s, ORDERS]));
    for (const s of o.seeds) {
      const [first, ...others] = s.runs, T = `${E}: population of ${POPULATION}, seed ${s.seed}`;
      r.equal(`${T}: state digests that differ in another order of a block's orders`, others.map((q) => q.digests.filter((d, h) => d !== first.digests[h]).length), others.map(() => 0));
      r.ok(`${T}: the blocks themselves differ (${TURNS} in each order), and what became of the messages does not`, others.every((q) => q.hashes.slice(1).every((h, i) => h !== first.hashes[i + 1]) && stable(q.said) === stable(first.said)), s.runs.map((q) => q.said));
      r.ok(`${T}: every order ended ok, on nodes that agree`, s.runs.every((q) => q.reasons === 0 && q.failing.length === 0 && q.digests.length === TURNS + 1), s.runs.map((q) => [q.reasons, q.failing]));
      const f = first.said;
      r.ok(`${T}: messages of every fate (over 500 applied, 30 lost, 100 refused, 30 shared runs applied again one by one, 10 sent by a message), 40 new versions installed inside the blocks`, f.applied > 500 && f.lost > 30 && f.refused > 100 && f.alone > 30 && f.answers > 10 && f.installed === 40, f);
    }
    r.ok(`${E}: control: two orders to one program do depend on their order (the last one stays, another digest)`, stable(o.control.map((c) => [c[0], c[1]])) === stable([[[0, 0], 1], [[0, 0], 0]]) && o.control[0][2] !== o.control[1][2], o.control);
  });

  part('bad', (o) => {
    const reason = [FAILED, NO_FUEL, WRONG_KIND], want = o.blocks.map((_, h) => (h === 0 ? [] : [[true, (h - 1) * 3 + 1 + Math.floor((h - 1) / 3), reason[(h - 1) % 3], true]]));
    r.equal(`${E}: a bad message a block (it faults, it never ends, it is of a wrong kind; first, second, third of its sender) is lost, and nothing else is`, o.blocks.map((b) => b.lost), want);
    r.equal(`${E}: each block's 18 messages were one shared run, then applied one by one`, o.blocks.slice(1).map((b) => b.runs), Array(9).fill([[18, true]]));
    r.equal(`${E}: every good message counted, the bad sender's too; none waits, none refused`, [o.rang, o.waiting, o.blocks.reduce((s, b) => s + b.refused, 0)], [[27, 54, 81, 108, 135, 18], 0, 0]);
    r.equal(`${E}: the two nodes agree on every block of it`, o.failing, []);
  });

  part('flood', (o) => {
    const [quiet, flooded, few] = o.seed, sent = FLOOD.times * FLOOD.blocks, admitted = FLOOD.sender * FLOOD.blocks, honest = 3 * FLOOD.blocks;
    r.ok(`${E}: the victim's own work in ${FLOOD.blocks} blocks is the study's size (${WORK.join(' to ')} units)`, quiet.own + quiet.applying >= WORK[0] && quiet.own + quiet.applying <= WORK[1], quiet.own + quiet.applying);
    r.atMost(`${E}: a flood of ${FLOOD.times} messages a block for ${FLOOD.blocks} blocks, ${FLOOD.sender} a sender and a queue of ${FLOOD.queue}: the work of the study's victim (a short name), times`, ratio(flooded, quiet), FLOOD_MOST.seed);
    const [mq, mf, ms] = o.mine;
    // a program of mine pays more a message (64 digits in its keys)
    r.atMost(`${E}: the same flood on a program of mine: its work, times`, ratio(mf, mq), FLOOD_MOST.mine);
    for (const [who, q, f, s] of [['a seed', quiet, flooded, few], ['a program of mine', mq, mf, ms]]) {
      r.equal(`${E}: ${who}: the flood costs it what ${FLOOD.sender} messages a block of that sender cost, whatever the flood's size`, [f.own, f.applying, f.applied], [s.own, s.applying, s.applied]);
      r.equal(`${E}: ${who}: every honest message applied, ${FLOOD.sender} a block of the flood, the rest refused ${PAST_SENDER}, no one else's`, [q.applied, f.applied, f.refused, f.reasons, f.others], [honest, honest + admitted, sent - admitted, [PAST_SENDER], 0]);
      r.atLeast(`${E}: ${who}: what the flood cost its sender, over the work it made`, f.attacker / (f.applying - q.applying), 2);
    }
    r.equal(`${E}: the two nodes agree on every block of the floods`, [...o.seed, ...o.mine].flatMap((q) => q.failing), []);
  });

  part('long', (rows) => {
    r.equal(`${E}: the long queues played`, rows.map((q) => [q.times, q.chars]), LONG);
    for (const q of rows) {
      const T = `${E}: ${q.times} messages of ${q.chars} characters to one program in one block`;
      r.ok(`${T}: more than an input holds, all admitted`, q.times * q.chars > INPUT && q.waited === q.times && q.refused === 0 && q.reasons.every((c) => c === 0), q);
      r.equal(`${T}: all applied, whole and in order, none lost`, [q.each, q.lost, q.alone, q.runs.reduce((s, n) => s + n, 0)], [Array(4).fill(q.times / 4), 0, 0, q.times]);
      r.atMost(`${T}: characters of its largest run`, Math.max(...q.runs) * q.chars, RUN_CHARS);
      r.atMost(`${T}: blocks until none waits`, q.blocks, 5);
      r.equal(`${T}: nothing else failed`, q.failing, []);
    }
  });

  part('forged', (o) => {
    r.equal(`${E}: a message that claims another sender is stamped with its own program, block and number; caller() the same, signer() and payer null`, o.message, ['program of 1', o.sentIn, 1, null, 'program of 1', null]);
    r.equal(`${E}: an order to the inbox's entry has no stamp, whatever it claims`, o.order, [null, 0, 0, null, '2', '2']);
    r.equal(`${E}: a block whose record of its messages says otherwise is refused, the true one taken`, [o.records, o.true], [[[false, 'messages'], [false, 'messages']], true]);
  });

  part('goods', (rows) => {
    const want = { lost: [[true, 1, FAILED]], first: true, holders: [true], moved: [[true, 2, FAILED]], bow: 0, bows: 0, failing: [] };
    r.equal(`${E}: one sword asked by two in one block gives one sword and one refusal, to the same buyer in both orders`, rows.map((q) => [q.lost, q.first, q.holders]), [1, 2].map(() => [want.lost, want.first, want.holders]));
    r.equal(`${E}: an order that carries its limit is refused when the price moved above it: nothing is given`, rows.map((q) => [q.moved, q.bow, q.bows, q.failing]), [1, 2].map(() => [want.moved, want.bow, want.bows, want.failing]));
  });

  part('money', (o) => {
    r.equal(`${E}: payments by message: blocks played, orders given`, [o.blocks, o.orders], [MONEY_BLOCKS + 1, MONEY_BLOCKS * 5]);
    r.equal(`${E}: no one's free $FABER fell in a block by more than its orders had allowed`, o.over, []);
    r.equal(`${E}: every balance, every lost payment and its reason as the orders say; $FABER's total and each kind kept after every block`, [o.wrong, o.supplies], [[], MONEY_BLOCKS + 1]);
    r.ok(`${E}: the case holds payments applied (20 or more), lost for want of $FABER or of what they carry, and orders that carry beyond their allowance`, o.applied >= 20 && o.lost[FAILED] >= 10 && o.lost[BEYOND] >= 5 && o.orderReasons[BEYOND] >= 5, o);
    r.equal(`${E}: a signed order with a larger allowance is refused, the true one taken once`, o.again, ['signature', true, 'replay']);
    r.equal(`${E}: the three nodes agree and $FABER's invariant holds on every block of it`, o.failing, []);
  });

  part('vectors', (o) => {
    r.atLeast(`${E}: conformance vectors of Era version 5 (era5.json)`, o.count, MIN_VECTORS);
    r.equal(`${E}: vectors of Era version 5 that differ from their expectation`, o.failures, []);
  });

  if (node !== null) for (const p of PARTS) r.ok(`${E}: ${p}: everything equals Node's, digests included`, x[p] !== undefined && stable(x[p]) === stable(node[p]), `${E} ${stable(x[p])?.slice(0, 200)}; Node ${stable(node[p])?.slice(0, 200)}`);
}

/** The victim's work under the flood, times its work without: {seed, mine}. */
export const floodRatios = (x) => (x.flood ? { seed: Number(ratio(x.flood.seed[1], x.flood.seed[0]).toFixed(4)), mine: Number(ratio(x.flood.mine[1], x.flood.mine[0]).toFixed(4)) } : null);
