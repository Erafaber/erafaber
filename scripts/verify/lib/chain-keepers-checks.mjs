// What chain-keepers.mjs asks of what lib/chain-keepers-probe.mjs found (Node only). Who may write a block is worked out here from the blocks alone, by the words of blockchain/CONTRACT.md "Row 12c2"
// and with Node's own SHA-256; nothing of blockchain/src/keepers.js, and none of its numbers, is used.
//
//   keepersChecks(r, found, inputs)   r: check.mjs Report; found: keepersProbe(...) of Node; inputs: chain-keepers-input.mjs keepersInputs()
//   turnsWrong(blocks, holdersAt)     the blocks of a chain, from block 1, that were not their writer's to write: [text, ...]
import { createHash } from 'node:crypto';
import { ALONE, AWAY, CASES, CUTS, FALSE, LIES, PARTED, PILE, PLAYERS } from './chain-keepers-probe.mjs';
import { keysOf, madeOf, unlike } from '../../../blockchain/test/lands-terrain.js';

const J = (x) => JSON.stringify(x), sha = (t) => createHash('sha256').update(t).digest('hex');
const TERM = 60, AWAKE = 90, MILESTONE = 30, POINT = 60, ABOVE = 120, LOST = 240;

/** The lands in the order of the draw of a seed. */
const draw = (lands, seed) => lands.map((x) => [sha('erafaber-chain-lot:v1\n' + seed + '\n' + x), x]).sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1)).map((p) => p[1]);
/** holdersAt(h): who holds a land in the state after block h; founder: the genesis's author. */
export function turnsWrong(blocks, holdersAt, founder = null) {
  const wrong = [], signed = new Map(); let term = null, last = { at: 0, hash: null, height: 0 };
  for (const b of blocks) {
    const holders = holdersAt(b.height - 1), gap = b.at - last.at, say = (what) => wrong.push(`${b.height}: ${what}`);
    if (b.height !== last.height + 1 || (last.hash !== null && b.prev !== last.hash)) say('does not follow');
    if (gap < 1) say('its second is not after the last one\'s');
    const over = term === null || b.height - term.first >= TERM || !holders.includes(term.by);
    let wait;
    if (holders.length === 0) wait = b.by === (term === null ? b.by : term.author) ? 1 : 10;
    else if (!over && b.by === term.by) wait = 1;
    else if (!holders.includes(b.by)) wait = 3 + holders.length + (b.by === founder ? 10 : 20); // all who hold a land are away
    else {
      const lot = term.lot.filter((x) => x !== term.by && holders.includes(x)), rest = holders.filter((x) => x !== term.by && !term.lot.includes(x));
      const place = [...lot, ...(over && holders.includes(term.by) ? [term.by] : []), ...draw(rest, term.seed)].indexOf(b.by);
      wait = over && place === 0 ? 1 : 3 + place;
    }
    if (gap < wait) say(`${gap} s after the last block, its writer may write after ${wait}`);
    if (term === null || b.by !== term.by || b.height - term.first >= TERM || (holders.length > 0 && term.lot.length === 0)) {
      const lot = holders.filter((x) => x === b.by || (signed.get(x) ?? -Infinity) >= b.height - AWAKE);
      term = { author: term === null ? b.by : term.author, by: b.by, first: b.height, lot: draw(lot, b.prev), seed: b.prev };
    }
    for (const [who] of b.orders) signed.set(who, b.height);
    last = b;
  }
  return wrong;
}
/** The orders players gave that are in the chain twice, told lost and there, or neither there nor told lost (but the last 20 s, and those of a page that closed for good); and lands whose count in the state is not theirs in the blocks. */
function ordersWrong(e) {
  const seen = new Map(), wrong = [];
  for (const b of e.blocks) for (const [, h] of b.orders) seen.set(h, (seen.get(h) || 0) + 1);
  for (const [h, n] of seen) if (n > 1) wrong.push('twice: ' + h);
  for (const o of e.orders) {
    const lost = o.told.at(-1) === 'lost';
    if (seen.has(o.hash) ? lost : !lost && e.live.includes(o.by) && o.when < e.until - 20000) wrong.push(`land ${o.by}, given at ${o.when}: ${seen.has(o.hash) ? 'told lost and there' : 'lost without a word'}`);
  }
  e.people.forEach((p, i) => { const n = e.blocks.reduce((s, b) => s + b.orders.filter(([who, , , entry]) => who === p && entry === 'add').length, 0); if (n !== e.counted[i]) wrong.push(`land ${i} counted ${e.counted[i]} of ${n}`); });
  return wrong;
}
/** What holds at the end of every simulation of the cheap World. Its lands are claimed in block 1. */
function ended(r, T, e) {
  r.equal(`${T}: what the simulation itself finds wrong`, e.faults, []);
  r.equal(`${T}: every land on one chain`, new Set(e.low).size, 1); r.atMost(`${T}: seconds until it was one chain again`, e.took / 1000, 15);
  if (e.worst !== undefined) r.ok(`${T}: at every second nobody wrote more than ${ABOVE} blocks above the last copy it read, lost more than ${LOST}, or was two minutes on another chain than others who reach the shelf`, e.worst.above <= ABOVE && e.worst.lost <= LOST && e.worst.apart <= 120, J(e.worst));
  if (e.blocks === null) return;
  r.equal(`${T}: blocks out of their writer's turn, by a lot worked out here`, turnsWrong(e.blocks, (h) => (h < 1 ? [] : e.holders)).slice(0, 5), []); r.ok(`${T}: block 1 is of nobody who holds a land: its genesis's author`, !e.people.includes(e.blocks[0].by), e.blocks[0].by);
  r.equal(`${T}: orders lost without a word, or in the chain twice`, ordersWrong(e).slice(0, 5), []); r.atLeast(`${T}: orders players gave`, e.orders.length, 100);
}
const gaps = (blocks) => blocks.slice(1).map((b, i) => [b.height, b.at - blocks[i].at]);
const runs = (blocks) => { const out = []; for (const b of blocks) { if (out.length === 0 || out.at(-1)[0] !== b.by) out.push([b.by, 0]); out.at(-1)[1]++; } return out; };
/** Who marked each milestone a chain is 30 blocks past: [[height, lands], ...]; a land twice stands twice. */
function marksOf(blocks) {
  const out = [], end = blocks.at(-1).height;
  for (let m = MILESTONE; m + MILESTONE <= end; m += MILESTONE) out.push([m, blocks.slice(m, m + MILESTONE).flatMap((b) => b.marks)]);
  return out;
}

export function keepersChecks(r, x, inputs) {
  { // (1) turns
    const T = 'turns of six lands', e = x.turns, blocks = e.blocks, long = gaps(blocks).filter(([h, s]) => h > 2 && s > 2);
    ended(r, T, e);
    r.atLeast(`${T}: terms`, runs(blocks.slice(1)).length, 6); r.atLeast(`${T}: lands that wrote`, new Set(blocks.slice(1).map((b) => b.by)).size, 4);
    // the page is closed at block `left.height` or the one on its way; while it is, its land may be first in a lot once more
    const who = e.people[e.left.who], again = Math.max(...e.events.filter((v) => v[0] === e.left.who && v[2] === 'live').map((v) => v[1])) / 1000, byOf = (h) => blocks[h - 1].by;
    r.ok(`${T}: a writer closes its page: another land writes 3 or 4 s after its last block`, long.length >= 1 && long[0][0] - e.left.height <= 2 && long[0][1] <= 4 && byOf(long[0][0] - 1) === who && byOf(long[0][0]) !== who, J([long, e.left]));
    r.ok(`${T}: no other silence of more than 2 s but one, of 5 s at most, while that page is closed`, long.length <= 2 && long.every(([h, s]) => s <= 5 && blocks[h - 1].at <= again), J([long, again]));
    r.atLeast(`${T}: blocks, of one a second (${blocks.at(-1).at} s)`, blocks.length, blocks.at(-1).at - 15);
    const marks = marksOf(blocks), few = marks.filter(([, m]) => m.length < 5 || new Set(m).size !== m.length);
    r.ok(`${T}: every milestone marked in the next 30 blocks by five lands or more, each once`, marks.length >= 10 && few.length === 0, J(few));
    r.ok(`${T}: who closed its page is told that it is back`, e.events.some((v) => v[0] === e.left.who && v[2] === 'back' && Math.abs(v[4] - 60) <= 10), J(e.events.filter((v) => v[2] === 'back')));
  }
  x.cut.forEach((e, i) => { // (2) a cut healed
    const { ms, sides } = CUTS[i], T = `${sides.map((s) => s.length).join(' and ')} lands apart for ${ms / 1000} s`, stay = e.kept.indexOf(true);
    ended(r, T, e);
    r.equal(`${T}: each side one chain meanwhile, two different ones`, [e.whole, new Set(e.ends.map((p) => p[1])).size], [[true, true], 2]);
    const { reach } = CUTS[i], lost = 1 - reach;
    r.atLeast(`${T}: blocks of the side that reaches the shelf while apart`, e.ends[reach][0] - 130, ms / 1000 - 25);
    r.ok(`${T}: the other stops, ${ABOVE} blocks above a copy at most, and is told that the shelf does not answer, and when it does again`, e.ends[lost][0] <= 130 + ABOVE && sides[lost].every((l) => e.events.filter((v) => v[0] === l && v[2] === 'offline').length === 2), J([e.ends, e.events.filter((v) => v[2] === 'offline')]));
    r.equal(`${T}: the chain that stays is that of the side that reaches the shelf`, [stay, e.kept.filter(Boolean).length], [reach, 1]);
    r.equal(`${T}: branches each land went to`, e.moved, sides.map((s, k) => s.map(() => (k === stay ? 0 : 1))));
    const told = e.events.filter((v) => v[2] === 'branch');
    r.ok(`${T}: those who moved are told how much was undone, two minutes of it at most`, told.length === sides[lost].length && told.every((v) => v[5] <= 125 && /undone/.test(v[3])), J(told));
    const there = new Set(e.blocks.flatMap((b) => b.orders.map((o) => o[1]))), back = e.orders.filter((o) => o.told.includes('back'));
    r.ok(`${T}: orders of the side left behind entered again`, back.length >= 5 && back.every((o) => there.has(o.hash) !== (o.told.at(-1) === 'lost')) && back.some((o) => there.has(o.hash)), J(back.length));
  });
  x.secret.forEach((e, i) => { // (3) a branch kept secret
    const { k, ms, n, slow } = CASES[i], T = `a branch kept secret for ${ms / 1000} s by ${k} of ${n + k} lands${slow ? ', whose writer is as slow as nobody takes over from' : ''}`;
    ended(r, T, e);
    const honest = new Set(e.people.slice(0, n)), copied = e.theirs.flatMap((b) => b.orders).filter(([who]) => honest.has(who)).length, mine = new Set(e.blocks.map((b) => b.hash));
    r.ok(`${T}: it is a real rival: longer than the World's, with copies of the others' orders, and read by the honest lands`, e.theirs.length > e.was[0][0] - e.fork && copied >= 5 && e.asked >= 1, J({ asked: e.asked, copied, theirs: e.theirs.length, was: e.was.map((w) => w[0]) }));
    if (!slow && ms >= 45000) {
      r.equal(`${T}: blocks undone; honest lands that keep what they held; its blocks in the chain`, [e.undone.blocks, e.kept.filter(Boolean).length, e.theirs.filter((b) => mine.has(b.hash)).length], [0, n, 0]);
    } else r.atMost(`${T}: seconds undone at most`, e.undone.seconds, slow ? 74 : 31);
  });
  { // (4) the return
    const e = x.away, [short, long] = e.back, of = (at, end, type) => e.events.filter((v) => v[0] === 2 && v[1] >= at && v[1] < end && v[2] === type);
    const T = `away for ${AWAY[0]} minutes`, U = `away for ${AWAY[1]} minutes`, N = 'a newcomer with the genesis alone';
    ended(r, 'after the absences', e);
    const back = of(short.at, long.at, 'back'), behind = of(short.at, long.at, 'behind');
    r.ok(`${T}: it runs the blocks it missed and is told how many`, back.length === 1 && Math.abs(back[0][4] - (short.there - short.was)) <= 20 && short.there - short.was >= 580 && behind.length >= 3, J([back, behind.length, short.there - short.was]));
    r.equal(`${T}: no copy taken; its first block still held; on the others' chain, the same state`, [short.missed.length, short.from, short.one, short.same], [0, 1, true, true]);
    const missed = of(long.at, Infinity, 'missed');
    r.ok(`${U}: it takes the last copy and is told what it did not run and who vouched`, missed.length === 1 && missed[0][4] >= 3600 && /did not run the last 6\d minutes.* players vouch for it/.test(missed[0][3]) && long.missed[0].length >= 2 && !long.missed[0].includes(e.people[2]), J([missed, long.missed]));
    r.equal(`${U}: on the others' chain, the same state`, [long.one, long.same], [true, true]); r.atLeast(`${U}: the first block it holds`, long.from, long.was + 1);
    r.ok(`${N}: takes the last copy, and is told which lands marked it`, e.fresh.missed.length === 1 && e.fresh.missed[0].length >= 1 && e.fresh.missed[0].every((p) => e.people.includes(p)) && e.fresh.from > 3600 && e.fresh.from % POINT === 0, J(e.fresh));
    r.equal(`${N}: the same state; its order enters and all have it`, [e.fresh.one, e.fresh.same, e.fresh.order, e.fresh.note], [true, true, true, '1']);
  }
  { // (8) not there together
    for (const e of x.alone.lands) {
      const T = `land ${e.long} played alone for ${ALONE[0]} minutes and closed its page, then land ${e.short} for ${ALONE[1]} and stays`;
      ended(r, T, e); r.ok(`${T}: the one who came later went on from the last copy, of the last minute of the other`, e.holds && e.head[0] - e.copy[0] < POINT + 5, J([e.copy, e.head]));
      r.ok(`${T}: only what no copy held yet is gone, and its player is told`, !e.kept && e.told.some((v) => v[2] === 'branch' && v[4] === e.head[0] - e.copy[0]), J([e.head, e.copy, e.told.filter((v) => v[2] !== 'order')]));
    }
    const T = 'all who hold a land are away and somebody without one is there', e = x.alone.guest, claimed = e.blocks.find((b) => b.orders.some(([who, , , entry]) => who === e.visitor && entry === 'claim'))?.height ?? Infinity;
    r.ok(`${T}: its claim enters and it holds a land`, e.order && claimed < Infinity && e.holders.includes(e.visitor), J([e.order, claimed, e.holders]));
    r.equal(`${T}: blocks out of their writer's turn, by a lot worked out here`, turnsWrong(e.blocks, (h) => (h < 1 ? [] : e.holders.filter((p) => p !== e.visitor || h >= claimed))).slice(0, 5), []);
    r.atLeast(`${T}: blocks in those two minutes`, e.grew, 80); r.equal(`${T}: a land that comes back is on that chain, and left none`, e.back, [true, 0]); r.equal(`${T}: what the simulation itself finds wrong`, e.faults, []);
    const U = 'a founder alone for 66 minutes, then a newcomer', f = x.alone.founder;
    r.atLeast(`${U}: the first block the founder still has`, f.from, 2); r.equal(`${U}: the newcomer takes its World by the last copy and writes no block of its own; the founder keeps its chain`, [f.came, f.moved], [[true, 0, 1], 0]);
    r.equal(`${U}: its claim enters; what the simulation itself finds wrong`, [f.order, f.holders, f.one, f.wrong], [true, [f.visitor], true, []]);
  }
  { // (9) parted for longer than a branch goes back, newcomers, the relay away for all, nothing kept yet
    const e = x.parted.cut, T = `two lands who reach the shelf and two newcomers who claimed since, and three lands who do not, apart for ${PARTED} minutes`;
    ended(r, T, e); r.ok(`${T}: each side one chain meanwhile; the two and theirs went on, the three stopped two minutes after the last copy they read`, e.whole.every(Boolean) && e.ends[0][0] > 1400 && e.ends[1][0] <= 130 + ABOVE && e.registers.join() === '7,5', J([e.whole, e.ends, e.registers]));
    r.equal(`${T}: the World is that of the two; the three were told that the shelf did not answer, and that it does again`, [e.kept, e.offline], [[true, false], [[[], [], [], []], Array(3).fill([false, true])]]);
    r.ok(`${T}: an order given to one who may not write is refused, in words`, e.refused[0] === 'offline' && /the place that keeps it/.test(e.refused[1]), J(e.refused));
    const U = 'the relay away for all of three lands, each alone, for five minutes', a = x.parted.away; ended(r, U, a);
    r.ok(`${U}: each stops at the same height, ${ABOVE} above the last copy, says so, and the World goes on within a minute of its end`, a.stopped.every((h) => h === a.stopped[0] && h % POINT === 0 && h - a.before <= ABOVE) && a.phases.every((p) => p === 'offline') && a.again >= 0 && a.again <= 60000 && a.told.every((l) => l.filter(([t]) => t === 'offline').map((v) => v[1]).join() === 'false,true'), J([a.stopped, a.phases, a.again, a.told]));
    const W = 'somebody who knows only the genesis, with nothing kept yet', w = x.parted.waits;
    r.equal(`${W}: ten minutes later it has written nothing, takes no order, and was told once that it waits`, [w.alone.height, w.alone.written, w.alone.order, w.alone.told.map(([t]) => t)], [0, 0, 'behind', ['waiting']]);
    r.equal(`${W}: the genesis's author begins; after its first copy, of block ${POINT}, the other is in the World with it, and its claim enters`, [w.line, w.one, w.claim, w.holds, w.told.at(-1).slice(0, 2), w.wrong], [[POINT], true, true, true, ['live', 'others'], []]);
  }
  { // (10) copies put on the shelf by a key without a land
    const { emptied, lives, night, wrong } = x.shelf, T = `a key without a land puts a false copy each time there can be one, for ${FALSE} s, beside two lands that live`;
    r.ok(`${T}: the shelf takes some, each is gone within two minutes, and at the end the last copy is the World's`, lives.took >= 2 && lives.longest <= 120 && !lives.last, J(lives)); r.equal(`${T}: how often one of the two went to one; one chain, also with the one who opened its page meanwhile; what the simulation itself finds wrong`, [lives.missed, lives.one, wrong], [[0, 0], true, []]); r.atLeast(`${T}: blocks the World made meanwhile and in two minutes after`, lives.grew, FALSE + 100);
    const N = 'the same with everybody away, and then a land that comes back';
    r.ok(`${N}: it takes that World, and is told who alone vouches for it, and that its land is not in it (what the contract does not close)`, night.open && night.took >= 1 && night.holders.join() === night.thief && night.told.length === 1 && night.told[0][0] === true && night.told[0][1].join() === night.thief && /1 player vouches for it.*you may claim one again/.test(night.told[0][2]), J(night));
    r.ok('the shelf emptied: whoever lives stops and says that it waits, and nobody but the genesis\'s author may put a first copy', emptied.line === 0 && emptied.grew <= ABOVE && emptied.told.every((s) => /holds no copy of it/.test(s)), J(emptied));
  }
  { // (11) after a pause, copies nobody marked, a shelf away at the beginning, a page stopped
    const { begun, pile, stop, unmarked } = x.paused, T = `three lands back after ten minutes away, and at once ${PILE} copies of a key without a land one on the other`;
    ended(r, T, pile);
    r.ok(`${T}: the first goes on from the last copy, and none is taken that lies more than ${ABOVE} blocks above it`, pile.said[0] === 'follows' && pile.said.at(-1) === 'too soon' && pile.highest <= ABOVE, J([pile.said, pile.highest]));
    r.atMost(`${T}: seconds until the World's own are the last copies again`, pile.gone, 120); r.equal(`${T}: the three keep what they held, and none is told that it missed a part; what the simulation itself finds wrong`, [pile.holds, pile.missed, pile.wrong], [[true, true, true], [0, 0, 0], []]);
    const U = 'two without a land beside no other, of whom the one that writes marks nothing and puts no copy';
    r.ok(`${U}: the World goes on past the ${ABOVE} blocks, with copies the other puts, and its claim enters`, unmarked.wrote > 0 && unmarked.grew > ABOVE && unmarked.copy > unmarked.from && unmarked.order && unmarked.holds && unmarked.one, J(unmarked));
    const V = 'a founder whose shelf goes away before its first copy, its page opened again';
    r.ok(`${V}: it stood ${ABOVE} blocks above the beginning, puts its highest point as the first copy and goes on`, begun.stood === ABOVE && begun.line.at(-1) === ABOVE && begun.grew >= 150 && begun.phase === 'live', J(begun));
    r.ok('a page stopped while it takes the last copy: it stays stopped and says nothing more; started again, it lives in the World', stop.took && stop.still.join() === 'stopped,0' && stop.again === 'live' && stop.one, J(stop));
  }
  { // (5) lies told to lands that live
    const T = 'blocks out of turn, blocks 300 s ahead and forged marks, one of each a second', e = x.lies, mine = new Set(e.blocks.map((b) => b.hash));
    ended(r, T, e);
    r.atLeast(`${T}: blocks sent`, e.lied.length, LIES + 8); r.atLeast(`${T}: of them good in all but their turn`, e.early, 8); r.equal(`${T}: of them in the chain`, e.lied.filter((h) => mine.has(h)).length, 0);
    r.atLeast(`${T}: blocks the World made in those ${LIES} s`, e.grew, LIES - 3); r.equal(`${T}: branches gone to`, e.moved, 0);
    const marks = marksOf(e.blocks);
    r.equal(`${T}: marks of the land that forged them in any block`, e.blocks.filter((b) => b.marks.includes(e.liar)).length, 0);
    r.ok(`${T}: the honest land in whose name marks were forged has its own in the milestones of that time`, marks.filter(([m]) => m > e.since).length >= 1 && marks.every(([, m]) => m.filter((p) => p === e.people[1]).length === 1), J(marks.map(([m, l]) => [m, l.length])));
    r.ok(`${T}: every land refused them for their signature and as of another block`, e.refused.every((w) => w.includes('mark: signature') && w.includes('mark: another block')), J(e.refused));
  }
  { // (6) the same, one by one, with real signatures
    const T = 'a node of real Ed25519 keys', e = x.signed;
    r.equal(`${T}: seconds after which each of four lands may write`, [...e.waits].sort((a, b) => a - b), [1, 3, 4, 5]);
    r.equal(`${T}: refused, and its head as it was: a block a second before its writer's place; of somebody without a land; of the last block's second; with another signature; 61 s ahead`, [e.turn, e.stranger, e.second, e.unsigned, e.future], [['turn', true], ['turn', true], ['second', true], ['signature', true], ['future', true]]);
    r.equal(`${T}: the block 61 s ahead is taken a second later`, e.later, ['taken', false]);
    r.equal(`${T}: a block refused for its marks: of another block, forged, of another height, of somebody without a land, signed by another`, e.marks, Object.fromEntries(['another', 'forged', 'height', 'no land', 'of another'].map((k) => [k, ['marks', true]])));
    r.equal(`${T}: the honest block of that height taken; the next one carries the marks of the three lands that gave them`, [e.good, e.carried], [['taken', false], [32, [0, 1, 2]]]);
    // who signed a block counts among those who marked it: the copies carry the marks of lands 0 and 1
    const [w1, w2] = e.shelf.wrote, line2 = [[60, w1 > 1 ? 3 : 2], [0, 0]], two = [120, w2 > 1 ? 3 : 2];
    r.equal(`${T}: what the shelf makes of a copy: the first after the genesis's; the next; the first again; one with nothing in the line that its author did not mark`, [e.shelf.first, e.shelf.follows, e.shelf.again, e.shelf.empty], [line2, [true, 'follows', [two, ...line2]], [false, 'there already', line2], [false, 'author', []]]);
    r.equal(`${T}: a copy with no mark, and one with forged marks alone, are taken as its writer's, and forged marks count for nothing`, [e.shelf.byWriter, e.shelf.unmarked], Array(2).fill([true, 'follows', [[120, 1], ...line2]]));
    r.equal(`${T}: a mark well signed by a key without a land, for a copy in the line, changes nothing`, e.shelf.stranger, [false, 'there already', [two, ...line2]]);
    r.equal(`${T}: refused by it, the line as it was: a copy of a second to come, none at all, with another state, with another signature`, [e.shelf.future, e.shelf.nothing, e.shelf.state, e.shelf.unsigned], ['future', 'shape', 'digest', 'signature'].map((why) => [false, why, line2]));
    r.equal(`${T}: heads of six nodes`, new Set(e.heads).size, 1); r.equal(`${T}: saved and opened again: the same head and state`, e.opened, [true, true]);
    r.equal('a program that declares it reads or writes the record of the turns is refused', e.reach, [true, true]);
    r.equal('a genesis of versions 2 to 8 refuses t0 and keepers; a block of version 8 has neither second nor marks', [e.old, e.eight], [Array(7).fill(true), []]);
  }
  { // (7) a World of the real lands
    const T = 'a World of the real lands on chain version 9', e = x.world, blocks = e.blocks, hold = e.holders, at = (h) => hold.findLast(([b]) => b <= h)[1], full = hold.at(-1)[0];
    r.equal(`${T}: its version; blocks a node that has only the genesis refuses; the same head and state`, [e.version, e.bad, e.replay], [9, [], [true, true]]);
    const box = madeOf(inputs.seed, { more: { lands: inputs.lands } });
    r.equal(`${T}: keys of its ground that are not those the box makes from the same seed (${e.made.keys.length})`, unlike(new Map(e.made.keys), keysOf(box.state.pairs())).slice(0, 5), []); r.atLeast(`${T}: those keys`, e.made.keys.length, 1000);
    r.ok(`${T}: every claim taken, each player another plot, every land begun`, new Set(e.held).size === PLAYERS && e.held.every((p) => p !== null) && e.begun === PLAYERS && at(Infinity).length === PLAYERS, J([e.held, e.begun]));
    r.equal(`${T}: blocks out of their writer's turn, by a lot worked out here`, turnsWrong(blocks, at, e.founder).slice(0, 5), []);
    const since = blocks.filter((b) => b.height > full);
    r.equal(`${T}: blocks its founder, who holds no land, wrote after the first claim was taken`, blocks.filter((b) => b.height > hold[1][0] && b.by === e.founder).length, 0);
    r.atLeast(`${T}: lands that wrote`, new Set(since.map((b) => b.by)).size, 2); r.atLeast(`${T}: terms`, runs(since).length, 3);
    r.equal(`${T}: orders refused, or failed in a block`, [e.refused, e.failed], [[], []]);
    const there = new Map(); for (const b of blocks) for (const [, h] of b.orders) there.set(h, (there.get(h) || 0) + 1);
    const lost = new Set(e.told.flat().filter((v) => v[1] === 'order' && v[4] === 'lost').map((v) => v[3]));
    r.equal(`${T}: orders neither in the chain once nor told lost`, e.given.filter(([, h]) => (there.get(h) ?? 0) !== (lost.has(h) ? 0 : 1)).length, 0);
    r.ok(`${T}: each land takes a hundred turns of play or more, and its last within 12 blocks of the end`, e.people.every((p, i) => blocks.reduce((n, b) => n + b.orders.filter((o) => o[0] === p && o[3] === 'turn').length, 0) >= 100 && e.ticks[i].block >= blocks.length - 12), J(e.ticks.map((t) => t.block)));
    r.equal(`${T}: two and two apart for 20 s, then one chain`, [e.apart, new Set(e.low).size], [true, 1]);
    // who comes in while the founder writes waits for the first copy, and hears it then
    r.equal(`${T}: what the simulation itself finds wrong`, e.wrong, []);
    const first = e.told.slice(1).map((l) => l.filter((v) => v[0] < 90000)), live = first.map((l) => l.find((v) => v[1] === 'live')?.[2]);
    r.equal(`${T}: players who come in while its founder writes, and are told that nobody else is there`, live.filter((t) => t === undefined || /Nobody else/.test(t)).length, 0);
    r.equal(`${T}: those whose first block is a rival of the founder's, undone at once`, first.filter((l) => l.some((v) => v[1] === 'branch')).length, 0);
  }
}
