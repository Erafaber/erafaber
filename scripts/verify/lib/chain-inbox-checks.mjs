// The checks of chain-inbox.mjs on what lib/chain-inbox-probe.mjs gives, in Node and in Chromium's worker.
//   inboxChecks(r, E, x, node, record)   r: the Report; E: the engine's name; x: the probe's answer; node: Node's answer to
//                                        compare with (null in Node); record: blockchain/test/inbox-head.json
import { stable } from './check.mjs';
import { PARTS, FLOOD, OLD, GOOD, BAD, SHAPES, SHARE } from './chain-inbox-probe.mjs';

const VERSION = 8, MIN_CHECKS = 24;          // of the chain; the recorded scenario's own checks: it must not silently lose some
const PROGRAM = 500000;                      // fuel a program may use in a block
const SEND = 3000;                           // what a send that is not heard costs its order at most (measured 2,565, the order included)
const MAIL = 4000000, PER_BLOCK = 15;        // a block's fuel for messages, as the chain gives it unless a genesis says; messages of 240,000 that fit beside a little else
const FILLED = MAIL - 240000 - 20000;        // used, no other of these fits: a run's fuel does not count what the block does for it (600 a run, 300 a message, its characters)
// the reasons, as the contract gives them
const BAD_INBOX = 361, NO_INBOX = 363, QUEUE_FULL = 365, PAST_SENDER = 364, NOT_NAMED = 382;

export function inboxChecks(r, E, x, node, record) {
  r.equal(`${E}: every part ran to the end`, x.errors, {});
  const part = (name, f) => { if (x[name] !== undefined) f(x[name]); };
  const all = (n, v) => Array(n).fill(v);

  part('recorded', (o) => {
    r.equal(`${E}: the recorded scenario, on chain version ${VERSION}, ends on inbox-head.json's head (height, hash, state digest, every block's head)`, [o.chain, o.head.height, o.head.hash, o.head.state, o.heads], [VERSION, record.height, record.hash, record.state, record.heads]);
    r.atLeast(`${E}: the recorded scenario's own checks`, o.checks, MIN_CHECKS);
    r.equal(`${E}: its checks that failed`, o.failed, []);
    r.equal(`${E}: a node that replays every block has the author's hash and state digest after each`, o.replay, { refused: null, differs: null });
    r.equal(`${E}: late nodes, one from the snapshot of every height`, o.late.length, o.blocks);
    r.equal(`${E}: late nodes that refused a block or ended on another head`, o.late.filter((l) => l.refused !== null || !l.same), []);
  });

  part('lists', (o) => {
    r.equal(`${E}: ${GOOD.length} lists an inbox may have: those refused`, GOOD.map((l, i) => [l, o.good[i]]).filter(([, a]) => a !== 0), []);
    r.equal(`${E}: ${BAD.length} lists it may not have (none, a pattern that ends at no dot, a name no program can have, one of ~, a name twice, 17 names, one too long): those not refused with ${BAD_INBOX}`, BAD.map((l, i) => [l, o.bad[i]]).filter(([, a]) => a !== BAD_INBOX), []);
    r.equal(`${E}: a list is kept in the chain's own order`, o.sorted, [0, ['chain.*', 'thing.a', 'thing.b', '{self}']]);
    r.equal(`${E}: {owner} in the list of a thing, a rule and a rule with copies, then chain.land*, then chain.land.*`, o.owner, { thing: [BAD_INBOX, BAD_INBOX, 0], rule: [BAD_INBOX, BAD_INBOX, 0], copies: [0, BAD_INBOX, 0] });
    r.equal(`${E}: a from that is no list of texts: no order`, o.shapes, all(SHAPES.length, [false, 'shape']));
    for (const v of OLD) {
      const s = o.old[v];
      r.ok(`${E}: chain version ${v} refuses the field with the words of any field it does not know, and takes the inbox without it`, s.from[0] === false && s.from[1] === 'shape' && stable(s.from) === stable(s.other) && stable(s.without) === stable([0]), s);
    }
    r.equal(`${E}: in a genesis of version ${VERSION}: a list taken; a bad pattern, none, a name twice and a text refused`, [o.genesis.named, o.genesis.bad], ['taken', all(4, true)]);
    r.ok(`${E}: in a genesis of versions 6 and 7: the field refused, as one nobody knows is; the inbox without it taken`, o.genesis.old.length === 2 && o.genesis.old.every(([a, b, c]) => [a, b].every((t) => t.startsWith('refused: ') && t.includes('inbox is {')) && c === 'taken'), o.genesis.old);
    r.equal(`${E}: lists: nothing else failed`, o.failing, []);
  });

  part('flood', ({ calm, storm, open }) => {
    const sent = (FLOOD.strangers + 1) * FLOOD.many, T = `${E}: an inbox of ${FLOOD.queue} places that names its senders, under ${sent} messages a block of ${FLOOD.strangers + 1} owners' programs it does not name`;
    const own = (b) => ({ ...b, strangers: null }), taken = (b) => b.runs.reduce((n, q) => n + q.fuel, 0) + (b.work || [0, 0, 0])[2];
    r.equal(`${T}: blocks after which its runs and their fuel, who waits, what it keeps, the draw, the named refused, their fates or its owner's order are not those without the flood`, storm.blocks.map((b, i) => [i, stable(own(b)) === stable(own(calm.blocks[i]))]).filter(([, same]) => !same).map(([i]) => i), []);
    r.equal(`${T}: blocks played`, [calm.blocks.length, storm.blocks.length], all(2, FLOOD.blocks));
    r.equal(`${T}: strangers' messages sent, refused, why, and waiting, in every block`, [...new Set(storm.blocks.map((b) => stable(b.strangers)))], [stable({ sent, refused: sent, reasons: [NOT_NAMED], waiting: 0 })]);
    r.equal(`${T}: the case is a full inbox: in every block the named ask ${FLOOD.named * FLOOD.each} places, ${FLOOD.queue} are given, and the block carries its draw`, calm.blocks.filter((b) => b.draw === null || b.refused.length !== FLOOD.named * FLOOD.each - FLOOD.queue || !b.refused.every((q) => [QUEUE_FULL, PAST_SENDER].includes(q.reason)) || b.queue.length !== FLOOD.queue + 1).length, 0);
    r.atLeast(`${T}: the places go round: different sets of senders that found one`, new Set(calm.blocks.map((b) => b.queue.map(([k]) => k.split('/')[3] || '').sort().join())).size, 4);
    r.ok(`${T}: its owner's order ends well in every block, though one more message's fuel would not have fitted in its budget`, storm.blocks.every((b) => b.work !== null && b.work[0] === 0) && storm.blocks.slice(1).every((b) => taken(b) <= PROGRAM && taken(b) + FLOOD.fuel > PROGRAM), storm.blocks.map(taken));
    r.ok(`${E}: control: without the list the same flood takes places, in every block, and what waits is not what waits without it`, open.blocks.every((b, i) => b.strangers.waiting >= 1 && stable(b.queue) !== stable(calm.blocks[i].queue)), open.blocks.map((b) => b.strangers));
    r.equal(`${E}: flood: orders refused; blocks the two nodes differ on`, [[calm, storm, open].flatMap((o) => o.blocks.map((b) => b.orders)).reduce((a, b) => a + b, 0), calm.failing, storm.failing, open.failing], [0, [], [], []]);
  });

  part('alike', (o) => {
    const no = [[NOT_NAMED, NOT_NAMED], 0], yes = [[], 2];
    r.equal(`${E}: an inbox that names chain.fan.*: messages refused and waiting, of each, one of them with a value that says it is a named copy's`, o.rows, { 'its own program called fan': no, 'a thing home only called fan': no, 'the rule under its own name': no, 'a copy of a rule whose name goes on': no, 'a copy of a rule whose name is shorter': no, 'a named copy': yes, 'another\'s named copy': yes });
    r.equal(`${E}: whose messages it applied; refused in all; the thing's state; nothing else failed`, [o.applied, o.refused, o.home, o.failing], [['a named copy', 'another\'s named copy'], 10, 'home only', []]);
  });

  part('told', (o) => {
    r.equal(`${E}: what a sender reads with sent(n) in the next block: not named, heard, no inbox at all, never sent`, o.said, [{ reason: NOT_NAMED, state: 'refused' }, { reason: 0, state: 'waiting' }, { reason: NO_INBOX, state: 'refused' }, { reason: 0, state: 'unknown' }]);
    r.equal(`${E}: a node's read says the same`, o.node, { reason: NOT_NAMED, state: 'refused' });
    r.ok(`${E}: a send that is not heard costs what one to a program without an inbox costs, ${SEND} at most, and none of the applying that one that is heard pays`, o.sends.names === o.sends.mutes && o.sends.names <= SEND && o.sends.hears - o.sends.names >= o.fuel, o.sends);
    r.equal(`${E}: told: nothing else failed`, o.failing, []);
  });

  part('vote', (o) => {
    const T = `${E}: a vote takes one of two senders off the list of a rule with copies`;
    r.equal(`${T}: in the block before it comes into force, waiting for each of two copies: of the sender that stays, of the other`, [o.head0, o.before], [-1, all(2, { count: 3, aa: 1, bb: 2 })]);
    r.equal(`${T}: the list before and after`, o.versions, [['retired', ['chain.aa.*', 'chain.bb.*']], ['in force', ['chain.aa.*']]]);
    r.equal(`${T}: all that waited of the one it no longer names is lost, from that block on and not before, by reason`, o.lost, { aa: 0, bb: 4, early: 0, reasons: [NOT_NAMED] });
    r.equal(`${T}: what it sends in that very block is refused, the other's is not`, o.refused, { aa: 0, bb: 2, blocks: [0], reasons: [NOT_NAMED] });
    r.equal(`${T}: every message of the one that stays is applied, the last by the new version; the other's never; no run is made for a lost one; nothing left waiting`, [o.sent, o.held, o.runs, o.left], [{ aa: 6, bb: 6 }, { aa: all(2, [3, 2]), bb: [] }, 4, 0]);
    r.equal(`${T}: a late node from the snapshot in which they wait, and one that replays every block, reach the same head`, [o.late, o.replay], all(2, { refused: null, same: true }));
    r.equal(`${T}: orders refused; blocks the two nodes differ on`, [o.reasons, o.failing], [[], []]);
  });

  part('forged', (o) => {
    r.equal(`${E}: blocks signed by their author with something changed: refused, why, nothing of it kept, the true one taken`, o.rows, [
      ['a refused stranger left out', 'messages'], ['a stranger said refused for want of a place', 'messages'], ['a full inbox without its draw', 'draw'], ['the draw of another block', 'draw'], ['a draw that a stranger\'s message did not make', 'draw'],
    ].map(([what, why]) => [what, false, why, true, true]));
    r.equal(`${E}: forged: nothing else failed`, o.failing, []);
  });

  part('share', (o) => {
    const S = SHARE, T = `${E}: share`, half = MAIL / 2;
    r.equal(`${T}: a genesis of version ${VERSION} may name a messageFuel of ${S.least} and not one less; one of version 7 half of it and not one less`, o.least, [true, false, true, false]);

    const { calm, storm } = o.ears[VERSION], own = ({ sinks, left, ...b }) => b, applied = (b) => b.runs.reduce((n, q) => n + q.count, 0), fuel = (b) => b.sinks[1] + b.runs.reduce((n, q) => n + q.fuel + (q.alone ? q.alone.fuel : 0), 0);
    const F = `${T}: the copies of a rule while ${S.sinks} programs of one owner write to themselves at ${S.dear} fuel a message`;
    r.equal(`${F}: blocks after which their runs, what waits for them or what they keep is not what it is while these are silent`, storm.blocks.map((b, i) => [i, stable(own(b)) === stable(own(calm.blocks[i]))]).filter(([, same]) => !same).map(([i]) => i), []);
    r.equal(`${F}: messages they hear in each block, from the second on all that were sent in the one before`, [calm, storm].map((x) => x.blocks.map(applied)), all(2, [0, ...all(S.blocks - 1, 2 * S.ears)]));
    r.equal(`${F}: blocks whose fuel for messages had room for one more of these (less than ${FILLED} used), or after which fewer than ${2 * PER_BLOCK} of them wait; none while silent`, [storm.blocks.map((b, i) => [i, fuel(b), b.left]).filter(([, f, n]) => f < FILLED || n < 2 * PER_BLOCK), calm.blocks.filter((b) => b.sinks[0] + b.left > 0).length], [[], 0]);
    const old = o.ears[7], late = old.storm.blocks.filter((b, i) => applied(b) < applied(old.calm.blocks[i])).length;
    r.ok(`${T}: control: on chain version 7 the same programs hold the copies back: heard less than was sent in 5 blocks or more, nothing at all in 3 or more`, late >= 5 && old.storm.blocks.slice(1).filter((b) => applied(b) === 0).length >= 3 && old.calm.blocks.slice(1).every((b) => applied(b) === 2 * S.ears), [old.calm, old.storm].map((x) => x.blocks.map(applied)));

    const H = `${T}: ${S.half} copies of a rule with full inboxes beside ${S.half} players' programs that have messages waiting, all at ${S.dear}`;
    r.equal(`${H}: in every block all inboxes full, all programs waiting`, o.half.both.map((x) => x.slice(2)), all(6, [S.half, S.half]));
    r.ok(`${H}: each side has its half, but for less than one message more, in every block`, o.half.both.every(([a, b]) => [a, b].every((x) => x > half - S.dear && x < half + S.dear)), o.half.both);
    r.ok(`${H}: a side alone has all but less than one message more`, o.half.alone.rules[0] >= FILLED && o.half.alone.rules[1] === 0 && o.half.alone.others[1] >= FILLED && o.half.alone.others[0] === 0, o.half.alone);

    const t = o.turns, W = `${T}: traffic drawn from a seed on the least messageFuel`;
    r.equal(`${W}: groups that waited longer than as many blocks as groups of the others' part had something waiting, or, in the rules' part, as rules had, times the groups of their own rules`, t.over, []);
    r.ok(`${W}: the case is one: both parts cut in 20 blocks or more of ${S.turns}, waits of 5 blocks or more in either part, messages for two copies linked, a copy linked with somebody's program and two programs linked`, t.cut >= 20 && t.worst.rules[0] >= 5 && t.worst.others[0] >= 5 && stable(t.linked) === stable([[2, 2], [2, 1], [2, 0]]), [t.cut, t.worst, t.linked]);
    r.ok(`${W}: late nodes from 3 snapshots or more, each of a block in which both parts were cut`, t.late.length >= 3, t.late);
    r.equal(`${W}: late nodes that refused a block or ended on another head; a node that replays every block`, [t.late.filter((l) => l.refused !== null || !l.same), t.replay], [[], { refused: null, same: true }]);
    r.equal(`${W}: a block whose author served the groups in the order of version 7, its records and digest true to that: refused, why, nothing of it kept; made alike with this version's order it is the author's own, which is taken`, { ...t.forged, runs: t.forged !== null && t.forged.runs > 0 }, { runs: true, ok: false, why: 'messages', kept: true, same: true, honest: true });
    r.equal(`${T}: blocks the two nodes differ on, orders refused`, [calm, storm, old.calm, old.storm, o.half, t].map((x) => x.failing), all(6, []));
  });

  if (node !== null) for (const p of PARTS) r.ok(`${E}: ${p}: everything equals Node's, digests included`, x[p] !== undefined && stable(x[p]) === stable(node[p]), `${E} ${stable(x[p])?.slice(0, 200)}; Node ${stable(node[p])?.slice(0, 200)}`);
}
