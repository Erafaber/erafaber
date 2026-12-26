// The checks of chain-lands.mjs on what lib/chain-lands-probe.mjs gives, in Node and in Chromium's workers.
//   landsChecks(r, E, x, node, records)  r: the Report; E: the engine's name; x: the probe's answer; node: Node's answer to
//                                        compare with (null in Node); records: blockchain/test/lands-head.json and lands-war-head.json as {work, war}
import { stable } from './check.mjs';
import { PARTS, TURN, DAY_BLOCKS, SILENT, ATTACK, FUEL, VOTE } from './chain-lands-probe.mjs';
import { QUIET, TRACK, BOUND } from './chain-lands-needs-probe.mjs';

const VERSION = 8, LANDS = 24, SETTLERS = 3;
const BUDGETS = [500000, 1500000, 24000000];  // a program's, a group's, a block's (20,000,000 and the messages'): the chain's defaults, written here so that a change is seen
const MIN_CHECKS = 89;                        // the recorded scenario's own checks: it must not silently lose some
const FAILED = 214, WRITES_OTHERS = 359;      // the reasons, as the contract gives them
// of the 500,000 fuel a program has in a block (measured: median 104,243, worst 180,472; on a chain, with the order's own part, 193,069; before chain-needs the median was 118,439)
const TURN_MEDIAN = 110000, TURN_WORST = 200000;
const POSITION_ERROR = 100;                   // 0.01 of a unit
// what blockchain/game/README.md states of a quiet turn of 12: 3,093 fuel, 9,000 where it looks round, both without the order's own part; the aim: under 15,000, of 75,057 before
const QUIET_MEDIAN = 5000, QUIET_WORST = 12000, OLD_MEDIAN = 70000;
const VIEW_FUEL = 39000;                      // the view of 12 units' needs, at any tick
const MIN_WAR = 100;                          // the recorded war's own checks, without its late nodes

export function landsChecks(r, E, x, node, records) {
  const record = records.work, war = records.war;
  r.equal(`${E}: every part ran to the end`, x.errors, {});
  const part = (name, f) => { if (x[name] !== undefined) f(x[name]); };

  part('recorded', (o) => {
    r.equal(`${E}: the recorded scenario ends on lands-head.json's head (height, hash, state digest, every block's head)`, [o.height, o.hash, o.state, o.heads], [record.height, record.hash, record.state, record.heads]);
    r.atLeast(`${E}: the recorded scenario's own checks (a replay, a late node from a snapshot, three silent lands, each land as in the box)`, o.checks, MIN_CHECKS);
    r.equal(`${E}: its checks that failed`, o.failed, []);
  });

  part('day', (o) => {
    const asked = LANDS * DAY_BLOCKS - SILENT.lands.length * (SILENT.to - SILENT.from + 1), T = `${E}: a working day of ${LANDS} lands on two nodes`;
    r.equal(`${T}: the chain's version and its budgets (program, group, block)`, [o.chain, o.budgets], [VERSION, BUDGETS]);
    r.equal(`${T}: orders of the World's setup and of the lands' beginnings refused`, o.made, 0);
    r.equal(`${T}: after every block each land's units (place within 0.01; health, needs, load, care, state, weapon, order), goods, storage and nodes that are not the game's at the land's own tick`, o.differs, []);
    r.equal(`${T}: units compared`, o.count.units, (LANDS * (DAY_BLOCKS + 1) - (LANDS * DAY_BLOCKS - asked)) * SETTLERS);
    r.ok(`${T}: 30,000 nodes or more compared (goods left, and the tick one run out grows again), 100 or more of them run out`, o.count.nodes >= 30000 && o.count.empty >= 100, o.count);
    r.atMost(`${T}: the farthest a unit stands from the game's (1/10,000 of a unit)`, o.count.worst, POSITION_ERROR);
    r.equal(`${T}: turns asked and taken`, [o.turns.asked, o.turns.taken], [asked, asked]);
    r.equal(`${T}: orders, crafts and weapons the land answered otherwise than the game`, o.answers, []);
    r.ok(`${T}: 8 crafts or more made, 6 or more refused`, o.crafts.ok >= 8 && o.crafts.refused >= 6, o.crafts);
    r.equal(`${T}: keys of lands ${SILENT.lands.join(', ')} that changed in the ${SILENT.to - SILENT.from + 1} blocks their participants sent nothing`, o.still, []);
    r.equal(`${T}: ticks of the lands at the end: every one but those three has them all, those three as many less as they were silent`, [...new Set(o.ticks)].sort(), [(DAY_BLOCKS - (SILENT.to - SILENT.from + 1)) * TURN, DAY_BLOCKS * TURN]);
    r.equal(`${T}: a node that replays every block has the author's head after each`, o.replay, { refused: null, same: true });
    r.ok(`${T}: a late node, from a snapshot taken while the three stood still, has the author's head after each of 20 blocks or more`, o.late.after >= 20 && o.late.refused === null && o.late.same, o.late);
    written(T, o);

    const N = `${T}: needs and places at every tick between two blocks`, n = o.needs, d = o.drawn, ticks = asked * SETTLERS * (TURN + 1);
    r.equal(`${N}: units whose needs are not the game's to the last bit, by chain.world's view \`needs\` (as lands.js reckons them) or, once something befell them, by the keys after the block`, n.parted, []);
    r.equal(`${N}: how many were read, and views asked`, [n.forward + n.back + n.unread, n.views], [ticks, asked * (TURN + 1)]);
    r.ok(`${N}: 9 of 10 or more by the view, and at most 1 of 100 by neither (something befell the unit twice in the block)`, n.forward >= 0.9 * ticks && n.unread <= 0.01 * ticks, [n.forward, n.back, n.unread]);
    r.ok(`${N}: some idle, some at work, some eating, drinking and asleep: 200 ticks of units or more of each`, ['idle', 'walking', 'harvesting', 'hauling', 'eating', 'drinking', 'sleeping'].every((s) => n.states[s] >= 200), n.states);
    r.equal(`${N}: units that in the game began to look after a need before the tick at which theirs was due`, n.late, []);
    r.atLeast(`${N}: units that began to`, n.begun, 12);
    r.equal(`${N}: units drawn from the keys of two blocks (lands.js \`drawn\`) farther than 0.0045 of a unit from the game's, turns without fuel for the track`, [d.off, d.cut, d.first], [0, 0, []]);
    r.ok(`${N}: 27,000 places or more, 500 bends or more`, d.places >= 27000 && d.bends >= 500, d);
  });

  part('war', (o) => {
    const T = `${E}: the recorded war of 24 lands`;
    r.equal(`${T} ends on lands-war-head.json's head (height, hash, state digest, every block's head)`, [o.height, o.hash, o.state, o.heads], [war.height, war.hash, war.state, war.heads]);
    r.atLeast(`${T}: its own checks`, o.checks, MIN_WAR);
    r.equal(`${T}: those that failed`, o.failed, []);
  });

  part('quiet', (o) => {
    const T = `${E}: a land of 12 idle settlers for ${o.blocks} blocks beside the text of before the delivery`;
    r.equal(`${T}: keys of it and of two lands of 3 that are not the same after a block, needs and timers read at the tick`, o.differs, []);
    r.atLeast(`${T}: keys compared`, o.keys, 40000);
    r.equal(`${T}: chain, orders of the setup refused, turns of fewer than ten ticks`, [o.chain, o.made, o.short], [VERSION, 0, 0]);
    r.ok(`${T}: 160 quiet turns or more (they write \`turn\` and \`pace\` alone), every one from the 2nd block to the one before the first hunger; the raided land 100 or more`, o.quiet.length >= 160 && o.calm >= 100 && Array.from({ length: QUIET.hunger - 2 }, (_, i) => i + 2).every((b) => o.quiet.includes(b)), [o.quiet.length, o.calm]);
    r.ok(`${T}: each wake shows in the same block with either text: the first hunger (block ${QUIET.hunger}), an order (the block after it), raiders`, [o.woke.hunger, o.woke.order, o.woke.raid].every(([a, b]) => a !== null && a === b) && o.woke.hunger[0] === QUIET.hunger && o.woke.order[0] === QUIET.order + 1 && o.woke.raid[0] > QUIET.raid, o.woke);
    r.equal(`${T}: quiet turns in the blocks of the first hunger and of the order`, [QUIET.hunger, QUIET.order + 1].filter((b) => o.quiet.includes(b)), []);
    r.atMost(`${T}: fuel of a quiet turn on the chain, median`, o.fuel.quiet[0], QUIET_MEDIAN);
    r.atMost(`${T}: fuel of the largest quiet turn`, o.fuel.quiet[1], QUIET_WORST);
    r.atLeast(`${T}: fuel of the same turns with the text of before, median`, o.fuel.old[0], OLD_MEDIAN);
    r.atMost(`${T}: characters a quiet turn writes`, o.chars, 400);
    r.ok(`${T}: the raid is real: one of the raiders or more died`, o.alive[2] < 3, o.alive);
    r.ok(`${T}: the view \`needs\` of 12 units, at its tick, 7 and 2^20 ticks later, at most ${VIEW_FUEL} fuel; it changes nothing and refuses a tick that is past`, o.view.fuel.every((f) => f > 0 && f <= VIEW_FUEL) && stable(o.view.units) === '[12,12,12]' && o.view.past && o.view.same, o.view);
    r.equal(`${T}: blocks signed by their author whose state is another than the turn gives: how each is answered, and the true one`, o.forged.map(([what, ok, why, same]) => [what, ok, why, same]), [
      ['a quiet turn that says another due tick', false, 'state digest', true], ['a quiet turn whose clock moved a tick more', false, 'state digest', true], ['the true one', true, '', true],
      ['the needs of a unit one unit of the last place higher', false, 'state digest', true], ['the due tick of a unit one later', false, 'state digest', true], ['the true one', true, '', true]]);
    r.equal(`${T}: a late node from a snapshot taken after a quiet turn, and one that replays every block: refused, and all keys and the head the author's`, [o.late, o.replay], [{ quiet: true, from: true, refused: null, same: true }, { refused: null, same: true }]);
    r.equal(`${T}: blocks the two nodes differ on`, o.failing, []);
  });

  part('track', (o) => {
    for (const [say, z] of [['lands that touch nobody, ten ticks a block beside a tick a block', o.alone], ['two lands that fight, beside every place the same turn went through', o.fight]]) {
      const T = `${E}: units drawn from a land's keys before and after a block (${say})`;
      r.equal(`${T}: farther than 0.0045 of a unit from where the rule had them, turns without fuel for the track`, [z.off, z.cut, z.first], [0, 0, []]);
      r.atMost(`${T}: the farthest (1/10,000 of a unit)`, z.worst, BOUND);
      r.equal(`${T}: units drawn dead at another tick than they died, or not`, z.deaths, []);
    }
    const a = o.alone, f = o.fight, T = `${E}: units drawn from a land's keys`;
    r.ok(`${T}: they walk, turn, work, sleep, one in a bed, and starve: 10,000 places or more, 60 bends, 10 blocks with two or more, 100 ticks in a bed, 2 dead`, a.places >= 10000 && a.bends >= 60 && a.turned >= 10 && a.beds >= 100 && a.died >= 2 && a.straight > 0 && a.states.walking >= 300 && a.states.sleeping >= 300, a);
    r.ok(`${T}: they fight, raid and die in ${TRACK.fight} blocks: 2,000 places or more, 50 bends, 4 dead, one or more of a blow that came before the block's first tick`, f.places >= 2000 && f.bends >= 50 && f.died >= 4 && f.blows >= 1 && f.states.fighting >= 10 && f.states.raiding >= 10, f);
    r.equal(`${T}: blocks after which the text that says its places holds another state`, f.parted, []);
  });

  part('attack', (o) => {
    const T = `${E}: strangers' orders to turn, order, craft and equip, first in each of ${ATTACK.blocks} blocks`, n = o.strangers;
    r.equal(`${T}: the turns of each land's participant, block by block, when it asks for two in every block`, o.turns, Object.fromEntries(ATTACK.lands.map((p) => [p, Array(ATTACK.blocks).fill(1)])));
    r.equal(`${T}: how the second turn of a block is answered`, [...new Set(o.second.map((q) => stable(q)))], [String(FAILED)]);
    r.equal(`${T}: those that ended well`, n.well, []);
    r.equal(`${T}: blocks and lands where none came before the participant's own`, n.notFirst, []);
    r.ok(`${T}: the attack is real: 40 orders or more in the blocks, 8 or more of each entry, one with ${ATTACK.junk} values or more in every block`, n.taken >= 40 && ['turn', 'order', 'craft', 'equip'].every((e) => n.entries[e] >= 8) && n.long >= ATTACK.blocks, n);
    r.equal(`${T}: blocks after which a land is not what it is alone in the box with its participant's orders only`, o.differs, []);
    const { [ATTACK.tight]: tight, ...rest } = o.ticks;
    r.equal(`${T}: ticks of the lands of 10 settlers whose turns have what a program has`, rest, Object.fromEntries(ATTACK.lands.filter((p) => p !== ATTACK.tight).map((p) => [p, ATTACK.blocks * TURN])));
    r.ok(`${T}: the land whose turns may use ${ATTACK.fuel} does fewer ticks a turn and goes on (10 ticks or more in all)`, o.few >= 1 && tight >= 10 && tight < ATTACK.blocks * TURN, [o.few, tight]);
    r.atMost(`${T}: fuel of the largest turn in the blocks, the order's own part in it`, o.worstTurn, TURN_WORST);
    written(T, o);
  });

  part('writers', (o) => {
    const T = `${E}: who may write a land`, all = (n) => Array(n).fill(true);
    r.equal(`${T}: a program whose reach names another's land is not installed (${WRITES_OTHERS}); control: three others are`, o.installs, [0, 0, 0, WRITES_OTHERS]);
    r.equal(`${T}: a program of its participant and one of a stranger, which call its four entries and chain.world's seal and setup, chain.claims's seal and claim: both ran, every call refused`, [o.ran, o.said], [[0, 0], [all(8), all(8)]]);
    r.equal(`${T}: a stranger's program of the same text, and the rule under its own name: turn, order, craft, equip refused`, [o.text, o.rule], [all(4), all(4)]);
    r.equal(`${T}: a participant without a land: its turn ends well (it says so), the rest is refused`, o.landless, [false, true, true, true]);
    r.equal(`${T}: chain.world and chain.claims once sealed: setup, ground and seal of the one, land, build and seal of the other refused, for their maker and for another`, o.world, all(12));
    r.equal(`${T}: its own participant with another's unit, a craft without the goods or the station, a weapon it has not, a raid on its own land, a raid on a plot nobody holds, a node of another's ground without the plot it is on: refused`, o.own, all(7));
    r.equal(`${T}: the two lands after all of it are as before; no other name of the rule holds a key`, [o.same, o.holders], [[true, true], ['land 0', 'land 13']]);
    written(T, o);
  });

  part('fuel', (o) => {
    const T = `${E}: lands of 10 settlers working`;
    r.equal(`${T}: turns measured, those of fewer than ${TURN} ticks, orders refused`, [o.turns, o.late, o.refused], [LANDS * FUEL.blocks, 0, 0]);
    r.atMost(`${T}: fuel of a turn, median (under a quarter of a program's 500,000)`, o.median, TURN_MEDIAN);
    r.atMost(`${T}: fuel of the largest turn (two fifths)`, o.worst, TURN_WORST);
    r.atMost(`${T}: the least fuel with which the land says it always goes on (what is left when messages took half: 240,000)`, o.floor, 240000);
    r.equal(`${T}: turns on little fuel (${o.bare}, with which it goes on at all, and from that floor up) that ended for want of it, used more than given, or neither did a tick nor began one`, o.rows.flatMap((q) => [q.ended.length, q.over, q.stuck]), Array(3 * FUEL.budgets).fill(0));
    r.ok(`${T}: with the least every turn does fewer ticks, with the most none does; each goes on to ${FUEL.ticks} ticks`, o.rows.length === FUEL.budgets && o.rows[0].fewer === o.rows[0].turns && o.rows[0].turns > o.rows[FUEL.budgets - 1].turns && o.rows[FUEL.budgets - 1].fewer === 0 && o.rows.every((q) => q.ticks >= FUEL.ticks), o.rows);
    r.equal(`${T}: states between two ticks, on any of these budgets, that are not those of the land with plenty`, o.rows.flatMap((q) => q.differs), []);
    r.equal(`${T}: a turn with plenty after them ends its tick in the state of the land that always had plenty`, o.rows.map((q) => q.after), Array(FUEL.budgets).fill([false, true, true]));
    r.equal(`${T}: 60,000 fuel: the turn ends well, 0 ticks, nothing of the land changed, the next turn goes on`, o.none, [0, 0, true, true]);
  });

  part('vote', (o) => {
    const T = `${E}: a vote changes the lands' text while ${VOTE.lands.length} lands work`, first = o.awake.find((h) => h > o.inForce);
    r.ok(`${T}: the new version is in force from a block of the case, five or more after it`, o.inForce !== null && o.last - o.inForce >= 5 && stable(o.versions) === stable(['retired', 'in force']), [o.inForce, o.last, o.versions]);
    r.equal(`${T}: the block in which each land first ran the new text: that block for all, and for the land asleep then the block it woke in`, o.marks, VOTE.lands.map((p) => (p === VOTE.asleep ? first : o.inForce)));
    r.ok(`${T}: the land asleep woke after that block`, first > o.inForce, [first, o.inForce]);
    r.equal(`${T}: after every block each land goes on from its state (what it is in the box, whose text did not change)`, o.differs, []);
    r.equal(`${T}: ticks of each land; orders refused`, [o.ticks, o.refused], [VOTE.lands.map((p) => TURN * (p === VOTE.asleep ? VOTE.blocks - (VOTE.to - VOTE.from + 1) : VOTE.blocks)), 0]);
    written(T, o);
  });

  if (node !== null) for (const p of PARTS) r.ok(`${E}: ${p}: everything equals Node's, digests included`, x[p] !== undefined && stable(x[p]) === stable(node[p]), `${E} ${stable(x[p])?.slice(0, 200)}; Node ${stable(node[p])?.slice(0, 200)}`);

  function written(T, o) {
    r.equal(`${T}: keys of a land written in a block without an order of its own participant to it that ended well (chain.world's and chain.claims's once sealed); blocks the two nodes differ on`, [o.strange, o.failing], [[], []]);
  }
}
