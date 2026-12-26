// The checks of chain-grounds.mjs on what lib/chain-grounds-probe.mjs gives, in Node and in Chromium's workers.
//   groundsChecks(r, E, x, node, inputs)   r: the Report; E: the engine's name; x: the probe's answer; node: Node's answer to compare
//                                          with (null in Node); inputs: lib/chain-grounds-input.mjs groundsInputs()
import { stable } from './check.mjs';
import { PARTS, TURN, TRUCE, WIDE, EXTRA, GOODS, TURNS, BESIEGED, VEIN, RIVALS, PAIRS, BUSHES, ALONE, GROVE } from './chain-grounds-probe.mjs';

const VERSION = 8, LANDS = 24, FAILED = 214, NOT_NAMED = 382;   // the reasons, as the contract gives them
// blockchain/game/README.md, "The ground of nobody, and another's", "How late": each load at most 3 blocks later an ask, and 2 more
const LATE = (asks) => (3 * asks + 2) * TURN;
const LIVES = 20;             // blocks: an ask not answered is said again for as many, and then given up (the same section, and NOTES.md)
const PLACES = 5;             // of a land's inbox, in a block: "they never fill its five places"
const WILD_BLOCKS = 3;        // blocks in which chain.wild answers the asks of all 24 lands at their dearest
const WILD_FUEL = 24000;      // what a message to a keeper may use
// `wide`: settlers sent to each kind of ground, and of these those that bring goods home within its blocks, at least (measured 36, 8, 14 and 8)
const SENT = { 'another land\'s ground': 40, 'the crater': 8, 'the wild a land keeps': 16, 'the wild nobody\'s keeper has': 8 };
const HOME = { 'another land\'s ground': 30, 'the crater': 8, 'the wild a land keeps': 10, 'the wild nobody\'s keeper has': 6 };
const COMPARED = { wilds: 5, crater: 6 };                       // loads of the game compared, at least
// delivery chain-rivals: the bound of blockchain/CONTRACT.md's entry "Row 9e2" and of NOTES.md: items a match may be from the game's; how much more one of two names may have of many
// nodes; how far the part of a bush's growths may be from the game's
const NEAR = 1, BY_NAME = 0.05, OF_GROWTHS = 0.1;
// what a settler alone at its node may cost more than before the delivery: measured here 0.5 % at home and 3.2 % abroad (blockchain/game/MEASURE.md, "Rivals", with its own Worlds)
const MORE_FUEL = { abroad: 1.04, 'at home': 1.01 };
// delivery chain-fair, `grove`: the visitor's part at least, by units a side: 0.4 is the bound of blockchain/CONTRACT.md's row 11c for 3, 6 and 12, and the part before it (0.29) for one; measured here
// 0.473, 0.453, 0.480 and 0.298 (the game 0.482, 0.482, 0.469 and 0.316). How far from the game's; all items for the game's (measured 0.94 and more); turns cut short for each size (measured 3, 12 a side)
const GROVE_PART = { 1: 0.29, 3: 0.45, 6: 0.43, 12: 0.45 }, GROVE_NEAR = 0.05, GROVE_ALL = 0.9, GROVE_SHORT = 8;
const total = (bag) => Object.values(bag).reduce((a, n) => a + n, 0);

export function groundsChecks(r, E, x, node, inputs) {
  r.equal(`${E}: every part ran to the end`, x.errors, {});
  const part = (name, f) => { if (x[name] !== undefined) f(x[name]); };
  const longest = (o) => Math.max(0, ...o.waits.map((w) => w.at(-1)));
  const goods = (T, o, steps) => {
    r.equal(`${T}: steps at which the goods of lands, nodes, heaps and hands and those granted are not those before (what grew added, what the death drop destroys taken off), or a node is below nothing, above its most or grown before its time, or a unit has more than a load`, o.goods.bad, []);
    r.ok(`${T}: every step was counted, and nodes gave goods`, o.goods.steps === steps && total(o.goods.taken) > 0, [o.goods.steps, steps, o.goods.taken]);
  };
  const grants = (T, o) => r.equal(`${T}: grants for no ask, twice for one, from another keeper than was asked, or of more than was dug`, o.grants.wrong, []);
  const written = (T, o) => {
    r.equal(`${T}: programs whose keys changed in a block without a run that may write them: a land's without its participant's order or a message, chain.wild's without a message, chain.world's and chain.claims's at all`, o.strange, []);
    r.equal(`${T}: the chain's version; orders of the World's setup refused; blocks the two nodes differ on`, [o.chain, o.made, o.failing], [VERSION, 0, []]);
  };

  part('wide', (o) => {
    const T = `${E}: ${LANDS} lands gather on others' ground, in the crater and in the wild`;
    r.equal(`${T}: settlers sent to each kind of ground; orders and turns refused`, [o.sent, o.refused], [SENT, 0]);
    for (const [where, least] of Object.entries(HOME)) r.atLeast(`${T}: settlers that brought goods home from ${where}, of ${SENT[where]}`, o.home[where]?.settlers ?? 0, least);
    r.equal(`${T}: lands whose stock grew by anything else than what their settlers put down`, o.stocks, []);
    r.equal(`${T}: ticks of every land`, o.ticks, [WIDE.blocks * TURN]);
    r.ok(`${T}: grants of lands, 50 or more, and of chain.wild, 10 or more`, o.grants.abroad.lands >= 50 && o.grants.abroad.nobody >= 10, o.grants.abroad);
    r.atMost(`${T}: blocks from an ask to its answer, the longest`, longest(o) / TURN, LIVES);
    goods(T, o, WIDE.blocks); grants(T, o); written(T, o);
    r.equal(`${T}: a block signed by its author with a grant of one more, and one with the record of a keeper's run changed: refused, why, nothing of it kept`, o.forged?.rows, [['a grant of one more', false, 'state digest', true], ['the record of the keeper\'s run changed', false, 'messages', true]]);
    r.equal(`${T}: that state's digest and that signature, with nothing changed, are the true block's, which is taken`, [o.forged?.digest, o.forged?.honest], [true, [true, true]]);
    r.equal(`${T}: a node that replays every block: refused, and has the same head and state`, o.replay, [null, true]);
    r.ok(`${T}: a late node, from the snapshot of a block after which 3 or more grants, one of chain.wild's among them, were not taken yet, 20 blocks or more before the end: the same head and state`, o.late.open >= 3 && o.late.wild >= 1 && o.late.from === o.late.at && o.late.after >= 20 && o.late.refused === null && o.late.same, o.late);
    r.equal(`${T}: of the grants open in it, those taken since`, o.late.taken, o.late.open);
  });

  part('beside', (all) => {
    for (const [name, least] of Object.entries(COMPARED)) {
      const o = all[name], s = inputs.situations[name], T = `${E}: ${name} on two nodes beside the real game`, bad = [];
      if (!r.ok(`${T}: it ran`, o !== undefined)) continue;
      let compared = 0, most = 0;
      for (const [id, game, here] of o.loads) {
        for (const [i, [bag, t]] of game.entries()) {
          const asks = (o.asks[id] || []).filter((a) => a <= (here[i] ? here[i][1] : Infinity)).length;
          if (!here[i]) { if (t + LATE(asks) <= s.ticks + EXTRA * TURN) bad.push([id, 'never brings', bag, t]); continue; }
          compared++;
          const late = here[i][1] - t;
          most = Math.max(most, late);
          if (stable(here[i][0]) !== stable(bag)) bad.push([id, 'brings', here[i][0], 'for', bag]);
          if (late < 0 || late > LATE(asks)) bad.push([id, 'late by', late, 'after', asks, 'asks']);
        }
        for (const [, t] of here.slice(game.length)) if (t <= s.ticks) bad.push([id, 'brings one more', t]);
      }
      r.equal(`${T}: loads that are not the game's, in their order, or come sooner, or later than 3 blocks an ask and 2 more`, bad, []);
      r.ok(`${T}: ${least} loads or more compared, some later than in the game`, compared >= least && most > 0, [compared, most]);
      r.equal(`${T}: orders refused; turns of fewer than ${TURN} ticks`, [o.refused, o.late], [[], 0]);
      const keepers = new Set(o.rows.map(([p]) => p));
      if (name === 'wilds') r.ok(`${T}: both the other land and chain.wild gave`, keepers.has(7) && [...keepers].some((p) => p !== 7 && p !== 8), [...keepers]);
      else r.equal(`${T}: chain.wild alone gave: gold, crystal and iron ore of the crater`, [[...keepers], Object.keys(o.goods.taken).sort()], [[inputs.crowd.num.world.crater], ['crystal', 'gold', 'iron_ore']]);
      goods(T, o, s.ticks / TURN + EXTRA); grants(T, o); written(T, o);
    }
  });

  part('last', (o) => {
    // until delivery chain-rivals each dug all that the last block showed and the ask applied first had the five, the other nothing; now each has what it dug, as in the game: of
    // the gold 4 and 1, for one comes later; the wood is all one settler's in the game too, for the other comes when it is gone
    const T = `${E}: two lands at the last five items of a vein of the crater, and two at those of another land's tree`, s = inputs.situations.last;
    r.equal(`${T}: left in the two`, o.left, [0, 0]);
    for (const [node, good, parts] of [[o.at[0], 'gold', [4, 1]], [o.at[1], 'wood', [5]]]) {
      const both = o.sent.filter(([, n]) => n === node).map(([u]) => u), rows = o.rows.filter(([p, , u, bag]) => p === o.plotOf[node] && both.includes(u) && bag[good]);
      const home = (all) => both.map((u) => (all[u] || []).reduce((a, [bag]) => a + (bag[good] || 0), 0));
      r.equal(`${T}: the ${good}: items of each grant, the most first`, rows.map(([, , , bag]) => bag[good]).sort((a, b) => b - a), parts);
      r.equal(`${T}: the ${good}: what each brought home: as in the game, and what it was granted`, [home(o.brought), home(o.brought)], [home(o.game), both.map((u) => rows.filter((q) => q[2] === u).reduce((a, [, , , bag]) => a + bag[good], 0))]);
      r.equal(`${T}: the ${good}: settlers that still wait, or have something dug and not granted, at the end`, both.filter((u) => o.units[u].ask || o.units[u].dug > 0 || o.units[u].state === 'waiting'), []);
    }
    const digs = o.sent.filter(([, n]) => n === o.at[0]).map(([u]) => (o.asks[u] || []).length);
    r.equal(`${T}: asks of the two at the vein: one each, so two asks met there`, digs, [1, 1]);
    r.equal(`${T}: the gold of the game's two lands together is as much`, s.lands.reduce((a, p) => a + (s.stock[p].gold || 0), 0), s.lands.reduce((a, p) => a + (o.stock[p].gold || 0), 0));
    r.equal(`${T}: orders refused; turns of fewer than ${TURN} ticks; asks without an answer`, [o.refused, o.late, o.open], [[], 0, []]);
    goods(T, o, s.ticks / TURN + EXTRA); grants(T, o); written(T, o);
  });

  part('truce', (o) => {
    const T = `${E}: a land stands still while one of another land digs on its ground and one in the wild it keeps`, inIt = o.rows.filter(([, gone]) => gone >= TRUCE), before = o.rows.filter(([, gone]) => gone < TRUCE);
    r.ok(`${T}: both had dug when the truce began, and neither had been granted anything`, before.at(-1)[4] > 0 && before.at(-1)[5] > 0 && before.every((q) => q[3] === o.rows[0][3]), before.at(-1));
    r.equal(`${T}: amounts of the tree on its own ground, before and in the truce: always the same`, [...new Set(o.rows.map((q) => q[2]))], [o.rows[0][2]]);
    r.equal(`${T}: what was dug there is given up, and nothing of it comes home`, [inIt.at(-1)[4], o.ownHome], [0, []]);
    r.ok(`${T}: the tree of the wild gives in the truce all that was in it`, inIt[0][3] > 0 && inIt.at(-1)[3] === 0, [inIt[0][3], inIt.at(-1)[3]]);
    const wild = Object.values(o.game).find((l) => l.length === o.home.length && l.length > 0);
    r.equal(`${T}: the loads from the wild are the game's`, o.home.map(([bag]) => bag), (wild || []).map(([bag]) => bag));
    r.equal(`${T}: a settler told in the truce to gather there, by where the node is`, o.orders, { 'its own ground': [FAILED], 'the wild it keeps': [0] });
    goods(T, o, inputs.situations.truce.ticks / TURN + EXTRA); grants(T, o); written(T, o);
  });

  part('goods', (all) => {
    for (const { seed, fate, some, rivals, blocks = GOODS.blocks } of GOODS.runs) {
      const o = all[seed], held = some === null ? LANDS : some.length, T = `${E}: ${blocks} blocks of ${held} lands that gather everywhere, raid and strike, messages refused, lost${fate.late ? ' and late' : ''} on purpose${rivals ? ', all of a neighbourhood at two nodes of a plot' : ''} (seed ${seed})`;
      if (rivals) r.ok(`${T}: 50 or more nodes, block by block, at which units of several lands had dug, 10 or more of them with one of the keeper's own`, o.seen.shared >= 50 && o.seen.own >= 10, o.seen);
      r.ok(`${T}: 30 or more refused, 30 or more lost${fate.late ? ', 50 or more late' : ''}, 40 or more applied, 50 or more turns not asked, 40 or more orders`, o.seen.refused >= 30 && o.seen.lost >= 30 && (fate.late === 0 || o.seen.late >= 50) && o.seen.applied >= 40 && o.seen.slept >= 50 && o.seen.orders >= 40, o.seen);
      r.ok(`${T}: ${some === null ? '50 or more grants, of land' : '15 or more grants, 10 or more of chain.wild'}; 5 or more nodes grew again; somebody died`, o.grants.granted >= (some === null ? 50 : 15) && (some === null || o.grants.abroad.nobody >= 10) && o.goods.grown >= 5 && o.goods.dead >= 1, [o.grants, o.goods.grown, o.goods.dead]);
      r.atLeast(`${T}: units, block by block, with asks out at several nodes at once`, o.seen.several, 30);
      goods(T, o, 2 * blocks); grants(T, o);
    }
    r.atLeast(`${E}: the runs above together: units, block by block, with asks out at several keepers at once`, GOODS.runs.reduce((n, { seed }) => n + all[seed].seen.keepers, 0), 20);
  });

  part('turns', (o) => {
    const T = `${E}: ${LANDS} lands gathering on others' ground, the World begun at ${TURNS.heights.length} heights`;
    r.atLeast(`${T}: asks answered`, o.rows.reduce((a, q) => a + q.asks, 0), 100 * TURNS.heights.length);
    r.equal(`${T}: asks given up after ${LIVES} blocks without having been said once, because the land's turn to ask there never came: the work is lost`, o.rows.flatMap((q) => q.unsaid.map((u) => ({ begunAt: q.at, ...u }))), []);
  });

  part('besieged', ({ calm, storm, jobs }) => {
    const T = `${E}: a land attacked by another while the ${jobs} settlers of the 22 others gather on its ground, and programs of ${BESIEGED.strangers} strangers send it asks`, B = BESIEGED.blocks;
    const differ = ['blows', 'hp'].flatMap((k) => calm[k].map((v, i) => [k, i + 1, stable(v) === stable(storm[k][i])])).filter(([, , same]) => !same).map(([k, i]) => `${k} ${i}`);
    r.equal(`${T}: blocks after which the blows on their way to it, the health of its units or of its wall are not what they are while these stand idle`, differ, []);
    r.equal(`${T}: who dies, when: as while these stand idle`, storm.dead, calm.dead);
    r.ok(`${T}: the attack is one: all three die, the first within 4 blocks, and the wall is hurt in 10 blocks or more`, calm.dead.length === 3 && calm.dead[0][2] <= 4 && new Set(calm.hp.map(([w]) => w)).size > 10, [calm.dead, calm.hp.map(([w]) => w)]);
    r.equal(`${T}: ticks a block of the two`, [...new Set([...calm.ticks, ...storm.ticks])], [TURN]);
    r.ok(`${T}: 15 or more messages of asks; a place of the five of its inbox free after every block, and no land's message refused`, storm.asks >= 15 && Math.max(...storm.places) < PLACES && storm.refused === 0, [storm.asks, storm.places, storm.refused]);
    r.equal(`${T}: lands that had an answer`, storm.lands, 22);
    r.atMost(`${T}: blocks from an ask to its answer, the longest`, longest(storm), LIVES);
    r.equal(`${T}: the strangers' calls that ended well; their messages refused, by reason`, [storm.calls, storm.turned], [BESIEGED.strangers * B, { [NOT_NAMED]: BESIEGED.strangers * BESIEGED.each * B }]);
    for (const [how, s] of [['idle', calm], ['gathering', storm]]) { r.equal(`${T} (${how}): orders and turns refused`, s.wrong, []); r.equal(`${T} (${how}): steps at which goods were made or lost`, [s.goods.bad, s.goods.steps], [[], B]); written(`${T} (${how})`, s); }
  });

  part('vein', ({ quiet, loud }) => {
    // two items for each settler: with fewer (two in all, before delivery chain-rivals) the lands, that see what the others dug, do not all ask
    const T = `${E}: the settlers of ${LANDS} lands ask for all that one vein of the crater holds at once`, waves = quiet.said.filter((n) => n > 0);
    r.ok(`${T}: the message of every one of the ${LANDS} in one block, 3 times or more`, waves.length >= 3 && waves.every((n) => n === LANDS), quiet.said);
    r.equal(`${T}: messages heard in each block: all that were sent in the one before`, quiet.heard.slice(1), quiet.said.slice(0, -1));
    r.atMost(`${T}: blocks a message waits (a settler has its answer one later)`, longest(quiet) - 1, WILD_BLOCKS);
    r.equal(`${T}: gold had by all: the ${quiet.first} items of a vein a time, nothing more; settlers without an answer at the end`, [quiet.gold, quiet.open], [quiet.first * quiet.heard.filter((n) => n > 0).length, 0]);
    r.equal(`${T}: gold in the hands of each settler: two items of each vein`, quiet.each, [2 * waves.length]);
    const S = `${T}, while ${VEIN.strangers} strangers write to chain.wild by dear orders and by programs`;
    r.equal(`${S}: blocks after which a key of a land or of chain.wild is not what it is without them`, loud.state.map((h, i) => [i + 1, h === quiet.state[i]]).filter(([, same]) => !same).map(([i]) => i), []);
    r.equal(`${S}: what is sent, heard, how long it waits and what is had: the same`, [loud.said, loud.heard, loud.waits, loud.gold], [quiet.said, quiet.heard, quiet.waits, quiet.gold]);
    r.ok(`${S}: 160 or more orders of theirs in the blocks, none ended well; 300 or more messages of theirs refused`, loud.theirs >= 160 && loud.wrong === 0 && quiet.wrong === 0 && loud.refused >= 300, [loud.theirs, loud.wrong, loud.refused]);
    r.atMost(`${T}: fuel of a message at chain.wild`, Math.max(quiet.fuel, loud.fuel), WILD_FUEL);
    for (const [how, s] of [['alone', quiet], ['with strangers', loud]]) { goods(`${T} (${how})`, s, VEIN.blocks); written(`${T} (${how})`, s); }
  });

  part('rivals', ({ given, swapped }) => {
    const T = `${E}: units of two lands at one node, on two nodes, six matches beside the real game`, { matches } = inputs.rivals, game = matches.map((q) => q.sides.map((z) => z.game));
    r.ok(`${T}: in the game each of the two has something of every node, and all of it is dug`, game.every((g, i) => g.every((n) => n > 0) && g.reduce((a, n) => a + n, 0) === matches[i].amount), game);
    r.ok(`${T}: of each two, the one with the lower name on one chain has the higher on the other`, given.rows.every((q, i) => q.lower !== swapped.rows[i].lower), [given.rows, swapped.rows].map((l) => l.map((q) => q.lower)));
    for (const [how, o] of [['the names as given', given], ['the names of each two exchanged', swapped]]) {
      const S = `${T}, ${how}`;
      for (const [i, q] of matches.entries()) {
        const { had, left } = o.rows[i];
        r.ok(`${S}: ${q.say}: what each had is the game's (${game[i].join(' and ')}) within ${NEAR}, and the node is empty`, left === 0 && had.reduce((a, n) => a + n, 0) === q.amount && had.every((n, j) => Math.abs(n - game[i][j]) <= NEAR), { had, left });
        r.ok(`${S}: ${q.say}: a load, one ask: none by a keeper's own, one by every other, all answered`, o.rows[i].waits === 0 && q.sides.every((z, j) => o.rows[i].asks[j].every((n) => n === (z.plot === q.keeper ? 0 : 1))), o.rows[i].asks);
      }
      r.equal(`${S}: orders and turns refused; turns of fewer than ${TURN} ticks`, [o.refused, o.late], [0, 0]);
      r.equal(`${S}: a node that replays every block: refused, and has the same head and state`, o.replay, [null, true]);
      const l = o.lateNode;
      r.ok(`${S}: a late node, from the snapshot of a block after which two asks of rivals or more were out, 10 blocks or more before the end: the same head and state, all of them answered since`, l.open >= 2 && l.from === l.at && l.after >= 10 && l.refused === null && l.same && l.answered === l.open, l);
      goods(S, o, RIVALS.quiet + RIVALS.blocks); grants(S, o); written(S, o);
    }
    r.equal(`${T}: a block signed by its author with an item of one rival's share given to the other, and one with the record of a keeper's run changed: refused, why, nothing of it kept`, given.forged?.rows, [['an item of one rival\'s share given to the other', false, 'state digest', true], ['the record of the keeper\'s run changed', false, 'messages', true]]);
    r.equal(`${T}: that state's digest and that signature, with nothing changed, are the true block's, which is taken`, [given.forged?.digest, given.forged?.honest], [true, [true, true]]);
  });

  part('pairs', (o) => {
    const each = inputs.pairs.pairs.length, worlds = 2 * PAIRS.heights.length, T = `${E}: two lands at each of ${each} nodes of 1 to 6 items, at ${PAIRS.heights.length} heights, with the order of the names both ways round`, all = o.lower + o.higher;
    r.ok(`${T}: 40 nodes or more in all, each emptied and all of it had by the two`, each * worlds >= 40 && o.rows.length === each * worlds && o.rows.every(([, , , items, a, b, left]) => left === 0 && a + b === items), o.rows.filter(([, , , items, a, b, left]) => left !== 0 || a + b !== items));
    r.equal(`${T}: nodes of which one had more than one item more than the other`, o.rows.filter(([, , , , a, b]) => Math.abs(a - b) > 1), []);
    r.ok(`${T}: what the lower names had and what the higher: the two differ by ${100 * BY_NAME} % of all at most`, Math.abs(o.lower - o.higher) <= BY_NAME * all, [o.lower, o.higher]);
    r.equal(`${T}: steps at which goods were made or lost; grants for no ask, twice, or of more than was dug`, [o.bad, o.steps, o.wrong], [[], 2 * worlds * PAIRS.blocks, []]);
    const H = `${E}: two lands at each of ${each} nodes of one item, messages refused, lost and late on purpose`, h = o.hard;
    r.ok(`${H}: 10 or more refused, 10 or more lost, 15 or more late, 20 or more grants`, h.seen.refused >= 10 && h.seen.lost >= 10 && h.seen.late >= 15 && h.granted >= 20, [h.seen, h.granted]);
    r.equal(`${H}: steps at which goods were made or lost; grants for no ask, twice, or of more than was dug`, [h.bad, h.steps, h.wrong], [[], 2 * PAIRS.blocks, []]);
  });

  part('bushes', (o) => {
    for (const [i, q] of inputs.bushes.matches.entries()) {
      const { say, given, had } = o.rows[i], T = `${E}: ${say} for ${BUSHES.blocks} blocks, one settler of two lands at it`, game = q.sides.map((z) => z.game), all = game.reduce((a, n) => a + n, 0);
      r.ok(`${T}: 8 growths or more, as many as in the game or one fewer`, given >= 8 * q.amount && given <= all && given >= all - q.amount, [given, all]);
      r.ok(`${T}: the first's part of it is the game's (${game.join(' and ')}) within ${100 * OF_GROWTHS} %`, Math.abs(had[0] / given - game[0] / all) <= OF_GROWTHS, had);
    }
    r.equal(`${E}: bushes for ${BUSHES.blocks} blocks: turns of fewer than ${TURN} ticks; blocks at which one gave what nobody had, or grew before it was empty`, [o.late, o.bad], [0, []]);
  });

  part('grove', ({ rows, before }) => {
    const { matches } = inputs.grove, sizes = [...new Set(matches.map((q) => q.n))], share = ([k, v]) => Math.round((1000 * v) / (k + v)) / 1000, add = (l) => l.reduce((a, q) => [a[0] + q[0], a[1] + q[1]], [0, 0]);
    r.equal(`${E}: a grove of full trees: units a side, matches of each`, sizes.map((n) => [n, rows.filter((q) => q.n === n).length]), Object.keys(GROVE_PART).map((n) => [Number(n), GROVE.places.length * GROVE.starts.length]));
    for (const n of sizes) {
      const of = rows.filter((q) => q.n === n), T = `${E}: a grove of full trees, ${n} ${n === 1 ? 'settler' : 'settlers'} of its keeper and of a visitor for ${GROVE.blocks} blocks, ${of.length} matches beside the real game`;
      const game = add(matches.filter((q) => q.n === n).map((q) => q.game)), here = add(of.map((q) => q.had)), least = GROVE_PART[n];
      r.atLeast(`${T}: the visitor's part of all (in the game ${share(game)}; here ${here.join(' and ')} items)`, share(here), least);
      r.atMost(`${T}: how far that part is from the game's`, Math.round(1000 * Math.abs(share(here) - share(game))) / 1000, GROVE_NEAR);
      r.atLeast(`${T}: items had by the two, for each of the game's`, Math.round((1000 * (here[0] + here[1])) / (game[0] + game[1])) / 1000, GROVE_ALL);
      r.equal(`${T}: messages and orders that failed`, of.flatMap((q) => q.failed), []);
      r.atMost(`${T}: turns of fewer than ${TURN} ticks, of ${of.length * 2 * (GROVE.quiet + GROVE.blocks)}`, of.reduce((a, q) => a + q.late, 0), GROVE_SHORT);
      r.equal(`${T}: steps at which goods were made or lost, a unit had more than a load, or two claims at one node`, of.flatMap((q) => q.goods.bad), []);
      r.equal(`${T}: steps counted; matches in which the wood that left the trees is not what the two had`, [of.reduce((a, q) => a + q.goods.steps, 0), of.filter((q) => q.goods.taken.wood !== q.had[0] + q.had[1]).length], [of.length * 2 * (GROVE.quiet + GROVE.blocks), 0]);
      r.equal(`${T}: grants for no ask, twice for one, later than 20 blocks or of more than was dug`, of.flatMap((q) => q.grants.wrong), []);
      if (n > 1) r.atLeast(`${T}: the visitor's units, block by block, on their way to another tree or at work there while an ask is out`, of.reduce((a, q) => a + q.onward, 0), 20);
    }
    // the check sees the fault it is there for: units that stand at the emptied tree until the keeper has answered, and turns that run out of fuel (26 % when it was mended)
    r.atMost(`${E}: the same with ${before.n} a side and the programs of the commit before the delivery: the visitor's part, seen to be too small`, share(add(before.rows)), 0.35);
  });

  part('alone', (o) => {
    for (const [say, fuel] of Object.entries(MORE_FUEL)) {
      const { blocks, differ, keys, same, asks, brought, worse, sooner, fuel: [was, now] } = o[say], T = `${E}: ${LANDS} lands for ${blocks} blocks ${say}, ${say === 'abroad' ? 'each settler alone at its node' : 'as they live'}, with today's text and with that of the commit before the delivery`;
      // since delivery chain-fair a unit goes on while its ask is out, where it stood until the answer came: from a land's first ask on its settlers' loads are compared, not its keys
      r.equal(`${T}: blocks after which a key of a land${say === 'abroad' ? ' that has not asked yet, or of chain.wild before the first ask,' : ' or of chain.wild'} is not the same (but what only today's text keeps)`, differ, []);
      r.atLeast(`${T}: keys compared, block by block`, same, say === 'abroad' ? 10000 : 60000);
      if (say === 'abroad') {
        r.equal(`${T}: loads brought home with the text before that today are others, come later or never`, worse, []);
        r.ok(`${T}: 60 loads or more compared, no fewer today, and 60 or more come sooner, for nobody stands waiting any more`, brought[0] >= 60 && brought[1] >= brought[0] && sooner >= 60, [brought, sooner]);
      }
      r.ok(`${T}: 1000 keys or more compared${say === 'abroad' ? ', 60 asks or more said' : ''}`, keys >= 1000 && blocks === (say === 'abroad' ? ALONE.wide : ALONE.busy) && (say !== 'abroad' || asks >= 60), [keys, asks]);
      r.atMost(`${T}: fuel of all turns, today's for one of before`, Math.round((10000 * now) / was) / 10000, fuel);
    }
  });

  if (node !== null) for (const p of PARTS) r.ok(`${E}: ${p}: everything equals Node's, digests included`, x[p] !== undefined && stable(x[p]) === stable(node[p]), `${E} ${stable(x[p])?.slice(0, 200)}; Node ${stable(node[p])?.slice(0, 200)}`);
}
