// The checks of chain-fights.mjs on what lib/chain-fights-probe.mjs gives, in Node and in Chromium's workers.
//   fightsChecks(r, E, x, node, record)   r: the Report; E: the engine's name; x: the probe's answer; node: Node's answer to
//                                         compare with (null in Node); record: blockchain/test/lands-war-head.json
import { stable } from './check.mjs';
import { PARTS, TURN, TRUCE, GOODS, STILL, ASKS, FLOOD, FILLED, SIEGE, PEACE, VOTE } from './chain-fights-probe.mjs';

const VERSION = 8, BUDGETS = [500000, 1500000, 24000000];   // a program's, a group's, a block's: the chain's defaults, written here so that a change is seen
const MIN_CHECKS = 106;                                      // the recorded scenario's own checks: it must not silently lose some
const FAILED = 214, WRITES_OTHERS = 359, NOT_NAMED = 382;    // the reasons, as the contract gives them
// blockchain/game/README.md, "Beside the game", the column "At ten": ticks between a death, a destruction or a seizure here and in the game, at most
const DELAY = { gate: 0, dying: 20, ballista: 87, ruin: 16, 'guard-raid': 52, 'raid-work': 17 };
// what each situation must hold, so that none passes empty: deaths, things destroyed, seizures (the game's own)
const HOLDS = { gate: [0, 0, 0], dying: [3, 0, 0], ballista: [3, 1, 0], ruin: [0, 3, 0], 'guard-raid': [4, 0, 0], 'raid-work': [1, 0, 3] };
const BUSY_SAME = 15;                                        // the same table: of the game's deaths in `busy`, at ten ticks a block
const PLACES = 5;                                            // of a land's inbox, in a block
const PER_BLOCK = 15, FILLED_FUEL = 4000000 - 240000 - 20000; // of a block's 4,000,000 fuel for messages: messages of 240,000 that fit beside the lands' own; and what is used when no other fits, less what the block counts beside the runs
const LANE = 125000;                                       // what strangers' orders may use of a program's budget in a block

export function fightsChecks(r, E, x, node, record) {
  r.equal(`${E}: every part ran to the end`, x.errors, {});
  const part = (name, f) => { if (x[name] !== undefined) { f(x[name]); r.equal(`${E}: ${name}: keys that a run of a land in the box wrote outside its own copy`, x[name].foreign, []); } };
  const goods = (T, c, dead) => {
    r.equal(`${T}: steps at which the goods of all lands are not those before, less what the death drop destroys`, c.bad, []);
    r.ok(`${T}: ${dead} or more units died meanwhile, and there were goods to count`, c.dead >= dead && c.begun > 0 && c.steps > 0, c);
  };
  const written = (T, o) => {
    r.equal(`${T}: lands' keys written in a block without an order of the land's participant, an enemy's turn or a message to it that ended well (chain.world's: never)`, o.watched.strange, []);
    if (o.failing) r.equal(`${T}: orders of the World's setup refused; blocks the two nodes differ on`, [o.made, o.failing], [0, []]);
  };

  part('recorded', (o) => {
    const T = `${E}: the recorded war of 24 lands`;
    r.equal(`${T} ends on lands-war-head.json's head (height, hash, state digest, every block's head)`, [o.height, o.hash, o.state, o.heads], [record.height, record.hash, record.state, record.heads]);
    r.atLeast(`${T}: its own checks (three nodes, a replay, a late node from a snapshot, every answer and land as in the box)`, o.checks, MIN_CHECKS);
    r.equal(`${T}: its checks that failed`, o.failed, []);
    r.equal(`${T}: the chain's version and its budgets (program, group, block)`, o.chain, [VERSION, ...BUDGETS]);
    r.ok(`${T}: 100 or more messages applied, 2 or more lands took goods, an enemy had a turn`, o.applied >= 100 && o.taken >= 2 && o.foes >= 1, [o.applied, o.taken, o.foes]);
    goods(T, o.goods, 15); written(T, o);
  });

  part('beside', (o) => {
    for (const [name, off] of Object.entries(DELAY)) {
      const s = o[name], T = `${E}: ${name} on two nodes beside the real game`;
      if (!r.ok(`${T}: it ran`, s !== undefined)) continue;
      for (const [k, what] of [['kills', 'who dies, of whom'], ['broken', 'what is destroyed'], ['seized', 'what is seized, by whom, from whom']]) r.equal(`${T}: ${what}: in the game alone, in the lands alone`, [s[k].game, s[k].lands], [[], []]);
      r.equal(`${T}: deaths, things destroyed, seizures`, s.counts, HOLDS[name]);
      r.atMost(`${T}: ticks between one of them here and in the game`, Math.max(s.kills.far, s.broken.far, s.seized.far), off);
      r.equal(`${T}: at the end, lands whose units alive, goods, stations and parts (with their health) are not the game's`, s.end, []);
      r.equal(`${T}: orders answered otherwise than the game's; turns of fewer than ${TURN} ticks`, [s.refused, s.late], [[], 0]);
      written(T, s);
    }
    r.atLeast(`${E}: busy, 24 lands at once: of the game's ${o.busy.game} deaths, those that are the same, of the same land`, o.busy.same, BUSY_SAME);
    r.equal(`${E}: busy: turns of fewer than ${TURN} ticks`, o.busy.late, 0);
  });

  part('goods', (o) => {
    const T = `${E}: ${GOODS.blocks} blocks of raids between 24 lands, messages refused, lost and late on purpose`, s = o.seen;
    r.ok(`${T}: 50 or more of each, 100 or more applied, 100 or more turns not asked, 20 or more pairs of lands between which goods passed`, s.refused >= 50 && s.lost >= 50 && s.late >= 50 && s.applied >= 100 && s.slept >= 100 && o.taken >= 20, [s, o.taken]);
    r.equal(`${T}: steps counted, after each block's messages and after its turns`, o.goods.steps, 2 * GOODS.blocks);
    goods(T, o.goods, 10);
    r.equal(`${T}: blows applied and not said, more often than said, or for another health`, o.blows.wrong, []);
    r.atLeast(`${T}: blows applied`, o.blows.applied, 80);
  });

  part('still', (o) => {
    const on = o['goes on'], off = o.stops, T = `${E}: a land attacked and raided whose participant stops asking for turns`;
    r.equal(`${T}: the truce the World was made with, in blocks`, o.truce, TRUCE);
    r.equal(`${T}: who dies, of which land: as when it goes on, all three`, [off.dead.map((d) => d.slice(0, 2)), off.dead.length], [on.dead.map((d) => d.slice(0, 2)), 3]);
    r.atMost(`${T}: blocks between a death and the same one when it goes on`, Math.max(...off.dead.map((d, i) => Math.abs(d[2] - (on.dead[i] || [0, 0, Infinity])[2]))), 2);
    r.ok(`${T}: the goods seized: as many as when it goes on, and some`, off.taken === on.taken && off.taken > 0, [off.taken, on.taken]);
    const blocks = off.wall.filter((b) => typeof b === 'number');
    r.ok(`${T}: its wall is hurt in 100 or more of the blocks up to the ${TRUCE - 1}th without its turn, that one among them`, blocks.length >= 100 && blocks.includes(TRUCE - 1), blocks.slice(-6));
    r.equal(`${T}: from the ${TRUCE}th block on: blocks in which its wall or its stock lost something`, [blocks.filter((b) => b >= TRUCE), off.stock.filter((b) => typeof b === 'number' && b >= TRUCE)], [[], []]);
    r.equal(`${T}: a raid and an attack ordered against it in the ${TRUCE - 1}th block and in the ${TRUCE}th`, off.orders, { [TRUCE - 1]: [0, 0], [TRUCE]: [FAILED, FAILED] });
    r.equal(`${T}: an enemy's turn of it, block by block: taken before the ${TRUCE}th, refused from it on`, off.enemy, Object.fromEntries(Array.from({ length: STILL.after + STILL.last + 2 }, (_, i) => TRUCE - 3 + i).map((b) => [b, [b < TRUCE ? 0 : FAILED]])));
    r.ok(`${T}: an enemy's turn does not put the truce off`, off.home === true, off.home);
    r.ok(`${T}: when its participant is back the attack is felt again`, off.wall.some((b) => typeof b === 'string'), off.wall.slice(-3));
    r.equal(`${T}: turns and orders answered otherwise than expected`, [on.wrong, off.wrong], [[], []]);
    r.atLeast(`${T}: blocks that changed it by messages alone`, off.watched.byMessage, 100);
    for (const [how, s] of [['stops', off], ['goes on', on]]) { goods(`${T} (${how})`, s.goods, 3); written(`${T} (${how})`, s); }
  });

  part('asks', (o) => {
    for (const n of ASKS.sizes) {
      const s = o[n], T = `${E}: an enemy, a land that is not there and a stranger ask for the turn of a land of ${n}, first in each of ${ASKS.blocks} blocks`, all = (k, v) => Array(k).fill(v);
      r.equal(`${T}: the enemy's is taken when the last block shows a unit of one on the other's ground, else refused`, s.enemy, s.there.map((t) => (t ? 0 : FAILED)));
      r.atLeast(`${T}: blocks with such a unit there`, s.there.filter((t) => t).length, 4);
      r.ok(`${T}: at most one of the enemy's three calls of a block changes anything, and in 4 blocks or more one does`, s.wrote.every((k) => k <= 1) && s.wrote.filter((k) => k === 1).length >= 4, s.wrote);
      r.equal(`${T}: the land that is not there, and the stranger: refused`, [s.absent, s.stranger], [all(ASKS.blocks, FAILED), all(ASKS.blocks, FAILED)]);
      r.equal(`${T}: its participant's own turn of every block ends well, asked after the enemy's`, [s.own, s.first], [all(ASKS.blocks, [0]), ASKS.blocks]);
      r.equal(`${T}: blocks after which it is behind the same land whose turn nobody else asks for`, s.behind, []);
      r.equal(`${T}: blocks after which the chain's land is not what the box gives for the same calls`, s.apart, []);
      r.atMost(`${T}: fuel of the largest of the enemy's`, s.fuel, LANE);
      written(T, s);
    }
    r.equal(`${E}: the land of 3 does ${TURN} ticks in every one of these blocks`, o[3].ticks, Array(ASKS.blocks).fill(TURN));
  });

  part('forged', (both) => {
    for (const [inbox, o] of [['named', both.named], ['open', both.open]]) {
      const T = `${E}: blows, seizures, grants and nonsense sent to a land by programs of its attacker, of a stranger and of its own participant${inbox === 'open' ? ', its inbox taking anyone\'s' : ''}`, m = o.messages, fates = stable([...new Set(o.fates.flat())]);
      r.equal(`${T}: five programs are installed; one whose reach names a land's keys, its own participant's, is not`, o.installs, [0, 0, 0, 0, 0, WRITES_OTHERS]);
      if (inbox === 'named') r.ok(`${T}: every message was sent and refused by the chain (${NOT_NAMED}), none applied or lost: none was heard`, o.reasons.calls.every((q) => q === 0) && m.sent >= 50 && m.refused === m.sent && m.lost + m.applied === 0 && stable(o.reasons.refused) === stable([NOT_NAMED]) && fates === stable(['refused']), [m, o.fates, o.reasons.refused]);
      else r.ok(`${T}: every message was sent and applied, none refused or lost: they were heard`, o.reasons.calls.every((q) => q === 0) && m.sent >= 50 && m.applied === m.sent && m.lost + m.refused === 0 && fates === stable(['applied']), [m, o.fates]);
      r.equal(`${T}: orders to its inbox and to functions that are no entry, by each of the three: refused`, o.reasons.direct, Array(15).fill(true));
      r.equal(`${T}: the land and the attacker's are key by key as before`, o.same, [true, true]);
      r.ok(`${T}: the control: a blow of the attacker's land itself is felt, without a turn of the land`, o.control === true, o.control);
      written(T, o);
    }
  });

  part('flood', ({ calm, storm, open }) => {
    const sent = FLOOD.owners + 2 * FLOOD.own, T = `${E}: a land of 3 attacked by another, while programs of ${FLOOD.owners} other owners and of both participants send it ${sent} values in every block`;
    const differ = (a, b) => ['lands', 'heard', 'waits', 'alive'].flatMap((k) => a[k].map((v, i) => [k, i, stable(v) === stable(b[k][i])])).filter(([, , same]) => !same).map(([k, i]) => `${k} ${i}`);
    r.equal(`${T}: blocks after which either land, key by key, what the attacked one heard, what waits for it or who of it lives is not what it is without the flood`, differ(storm, calm), []);
    r.equal(`${T}: who dies, of which land, in which block: as without the flood`, storm.dead, calm.dead);
    r.ok(`${T}: all three die, the first within 3 blocks`, calm.dead.length === 3 && calm.dead[0][2] <= 3 && calm.alive.at(-1) === 0, calm.dead);
    r.equal(`${T}: blocks played; the programs' calls that ended well in each`, [calm.lands.length, storm.calls], [FLOOD.blocks, Array(FLOOD.blocks).fill(FLOOD.owners + 2)]);
    r.equal(`${T}: in every block their messages refused, by reason, lost, and waiting`, [...new Set(storm.strangers.map(stable))], [stable([{ [NOT_NAMED]: sent }, 0, 0])]);
    r.ok(`${E}: control: when the lands' inbox names nobody the same flood changes the fight: the lands differ in 5 blocks or more, and the first death comes later`, open.lands.filter((v, i) => stable(v) !== stable(calm.lands[i])).length >= 5 && (open.dead.length === 0 || open.dead[0][2] > calm.dead[0][2]), [calm.dead, open.dead]);
    for (const [how, s] of [['no flood', calm], ['the flood', storm], ['the control', open]]) { r.equal(`${T} (${how}): turns and orders refused`, s.wrong, []); written(`${T} (${how})`, s); }
  });

  part('filled', ({ calm, one, many, calm7, one7 }) => {
    const S = FILLED, T = `${E}: a land of 3 attacked by another, while ${S.sinks} programs write to themselves messages of ${S.fuel} fuel`;
    const differ = (a, b) => ['lands', 'heard', 'waits', 'alive'].flatMap((k) => a[k].map((v, i) => [k, i, stable(v) === stable(b[k][i])])).filter(([, , same]) => !same).map(([k, i]) => `${k} ${i}`);
    r.ok(`${T}: without them all three settlers die, the first within 3 blocks, on version ${VERSION} and on version 7 alike`, [calm, calm7].every((s) => s.lands.length === S.blocks && s.dead.length === 3 && s.dead[0][2] <= 2 && s.alive.at(-1) === 0) && stable(calm.dead.map((d) => d[2])) === stable(calm7.dead.map((d) => d[2])), [calm.dead, calm7.dead]);
    for (const [whose, s] of [['of one owner', one], [`of ${S.sinks} owners`, many]]) {
      r.equal(`${T}, ${whose}: blocks after which either land, key by key, what the attacked one heard, what waits for it or who of it lives is not what it is while they are silent`, differ(s, calm), []);
      r.equal(`${T}, ${whose}: who dies, of which land, in which block: as while they are silent`, s.dead, calm.dead);
      // the flood is one: in every block no other of its messages would have fitted, and more wait than the next block can take
      r.equal(`${T}, ${whose}: blocks with room for one more of these messages (less than ${FILLED_FUEL} fuel used by runs), or after which fewer than ${2 * PER_BLOCK} of the programs have one waiting`, s.sinks.map(([n, f], i) => [i, n, f, s.waiting[i]]).filter(([, n, f, w]) => n < PER_BLOCK || f < FILLED_FUEL || w < 2 * PER_BLOCK), []);
    }
    r.equal(`${T}: silent, they use nothing and nothing waits for them`, [calm, calm7].map((s) => [s.sinks.reduce((n, q) => n + q[0], 0), Math.max(...s.waiting)]), [[0, 0], [0, 0]]);
    r.ok(`${E}: control: on chain version 7 the same programs of one owner fill as much and hold the blows back: the lands differ in 8 blocks or more, the first death comes 3 blocks later or never, and a settler lives at the end`, one7.sinks.every(([n]) => n >= PER_BLOCK) && one7.lands.filter((v, i) => stable(v) !== stable(calm7.lands[i])).length >= 8 && (one7.dead.length === 0 || one7.dead[0][2] >= calm7.dead[0][2] + 3) && one7.alive.at(-1) > 0, [calm7.dead, one7.dead, one7.alive]);
    for (const [how, s] of [['silent', calm], ['one owner', one], ['many owners', many], ['silent, version 7', calm7], ['one owner, version 7', one7]]) { r.equal(`${T} (${how}): orders refused, messages refused or lost`, [s.wrong, s.refused], [[], 0]); written(`${T} (${how})`, s); }
  });

  part('siege', (o) => {
    for (const [name, sizes] of [['walls', { parts: 600, stations: 0, units: 12 }], ['largest', { parts: 600, stations: 37, units: 12 }]]) {
      const s = o[name], T = `${E}: the worst attack on a land of 12 with 600 walls${name === 'largest' ? ' and 37 stations' : ''} (23 lands of 12, ${SIEGE.programs} programs, ${SIEGE.strangers} strangers)`, under = s.ticks.slice(SIEGE.begun), sum = under.reduce((a, b) => a + b, 0);
      r.ok(`${T}: the land's sizes`, Object.entries(sizes).every(([k, v]) => s.sizes[k] === v), s.sizes);
      // a call that ends for want of fuel has reason 0 and sends nothing: the attack is only one when each of them ended well
      r.equal(`${T}: the programs' calls, by how they ended`, s.calls, { 0: SIEGE.programs * SIEGE.blocks });
      // the inbox has PLACES places a block, all of them for lands (lands.js LAND_INBOX): that is what makes the turn below fit in every block
      r.equal(`${T}: the places of its inbox; messages of lands and of others that wait after every block from the second on, when the lands strike; messages it was brought from the third on`, [s.places, [...new Set(s.waits.slice(1).map(stable))], [...new Set(s.mail.slice(2))]], [PLACES, [stable([PLACES, 0])], [PLACES]]);
      r.equal(`${T}: the programs' messages: all refused before they take a place, by reason; lost, having burnt its fuel; waiting in the first block`, [s.turned, s.lost, s.waits[0][1]], [{ [NOT_NAMED]: SIEGE.programs * SIEGE.each * SIEGE.blocks }, 0, 0]);
      r.ok(`${T}: the attack is real: the lands' own messages past the places (five or more of theirs refused for each block), a stranger's order in every block`, s.refused >= 5 * SIEGE.blocks && s.strangers >= SIEGE.blocks, [s.mail, s.refused, s.strangers]);
      // blockchain/game/README.md, "What a turn may use": a turn that did not fit comes a block later and leaves more room, for twice as many blocks each time. Asked
      // here: at most one such in the blocks of the case, never two blocks in a row without a tick, and twice as many ticks as blocks
      r.ok(`${T}: its participant's own turn ends well in every block but one at most`, s.own.length >= SIEGE.blocks - 1, s.own);
      r.ok(`${T}: never two blocks in a row without a tick (block by block ${s.ticks.join(' ')})`, !/0 0/.test(s.ticks.map((k) => (k ? 1 : 0)).join(' ')), s.ticks);
      r.atLeast(`${T}: ticks of the land in the ${under.length} blocks after the first blows (two a block)`, sum, 2 * under.length);
      goods(T, s.goods, 0); written(T, s);
    }
    const s = o.peace, T = `${E}: a land of 12 at work, nobody near it, under ${PEACE.programs} programs and ${PEACE.strangers} strangers`, sum = s.ticks.reduce((a, b) => a + b, 0);
    r.equal(`${T}: the programs' calls, by how they ended; their messages, all refused, by reason; messages lost, applied or waiting, in any block`, [s.calls, s.turned, [...new Set(s.burnt)]], [{ 0: PEACE.programs * PEACE.blocks }, { [NOT_NAMED]: PEACE.programs * SIEGE.each * PEACE.blocks }, [0]]);
    r.ok(`${T}: a stranger's order in every block, and its participant's own turn`, s.strangers >= PEACE.blocks && s.own === PEACE.blocks, [s.strangers, s.own]);
    r.atLeast(`${T}: ticks in ${PEACE.blocks} blocks, of ${PEACE.blocks * TURN} (block by block ${s.ticks.join(' ')})`, sum, PEACE.blocks * TURN * 0.95);
    written(T, s);
  });

  part('vote', (o) => {
    const T = `${E}: a vote changes the lands' text while ${VOTE.lands.length} lands of 12 fight and raid`;
    r.ok(`${T}: in force from a block of the case, five or more before its end`, o.inForce !== null && o.last - o.inForce >= 5, [o.inForce, o.last]);
    r.ok(`${T}: on their way at that block: blows, and goods asked for or granted`, o.onWay !== null && o.onWay.blows > 0 && o.onWay.asks + o.onWay.granted > 0, o.onWay);
    r.equal(`${T}: the block in which each land first ran the new text`, o.marks, VOTE.lands.map(() => o.inForce));
    r.equal(`${T}: blocks after which a land is not what the box gives; orders refused`, [o.differs, o.refused], [[], 0]);
    r.ok(`${T}: every blow said is applied, once, for its own health (50 or more)`, o.blows.wrong.length === 0 && o.blows.open.length === 0 && o.blows.applied === o.blows.said && o.blows.said >= 50 && o.blows.waited === 0, o.blows);
    goods(T, o.goods, 5); written(T, o);
  });

  if (node !== null) for (const p of PARTS) r.ok(`${E}: ${p}: everything equals Node's, digests included`, x[p] !== undefined && stable(x[p]) === stable(node[p]), `${E} ${stable(x[p])?.slice(0, 200)}; Node ${stable(node[p])?.slice(0, 200)}`);
}
