// The checks of chain-absent.mjs on what lib/chain-absent-probe.mjs gives, in Node and in Chromium's workers.
//   absentChecks(r, E, x, node, inputs, game)   r: the Report; E: the engine's name; x: the probe's answer; node: Node's answer to compare with (null in Node); inputs:
//                                               lib/chain-absent-input.mjs absentInputs(); game: gameSays(...) of Node's answer
//   gameSays(x)                                 what the old game (blockchain/test/tape.js) does with the same absences, and with a settler at a tree beside a land that is freed: Node only
import { AWAY, CONFIG, START, STORAGE } from '../../../blockchain/game/rules.js';
import { gameWorld } from '../../../blockchain/test/lands-build.js';
import { refusal } from '../../../blockchain/test/tape.js';
import { PARTS, PEOPLE, TIMES, TURN } from './chain-absent-probe.mjs';
import { stable } from './check.mjs';

const VERSION = 8, SHARE = 440000, QUIET = 600;     // of a run of chain.claims: the most fuel it allows itself (CONTRACT.md, row 12b), and the most of a block in which nothing is due
const STAY = 20, CLOSING = 23, CROWD = 41;          // blocks: that a closed plot waits at least; one closing; those of a full World at once (the same entry)
const DIGS = 12;                                    // blocks after the wild's nodes are back in which a settler that was digging has brought in what its tree still held
const NODES = START.NODES ? Object.values(START.NODES).reduce((a, n) => a + n, 0) : 23;
const PERSON = ['NEVER', 'EMPTY', 'BUILT'];

/** The first look after `last` at which somebody has been away for longer than `limit` blocks. */
const due = (last, limit, every) => { let h = last + limit + 1; while (h % every) h++; return h; };

/** The real game with the absences of the part `world`: {freed: who -> the block, stays: is the one that came back in time still there?, dig}. x: Node's answer. */
export function gameSays(x) {
  const o = x.world, { world: W } = gameWorld(8, PEOPLE.held), id = Object.fromEntries(Object.entries(o.plots).map(([k, p]) => [k, W.plots[p].ownerId])), freed = {}, from = o.start.height;
  for (let k = 0; k < 40 && W.plots[o.plots.BUILT].parts.length === 0; k++) try { W.placeParts(id.BUILT, [{ shape: 'box', material: 'wood', x: 2 + (k % 20), y: 0, z: 2 + 3 * Math.floor(k / 20), sx: 1, sy: 0.3, sz: 1, rot: 0 }]); } catch (e) { refusal(e); /* a node stands there */ }
  const seen = (k) => { W.setOnline(id[k], true); W.setOnline(id[k], false); }, last = { EMPTY: o.fates.EMPTY.last, BUILT: o.fates.BUILT.last };
  for (let h = from + 1; h <= o.head.height; h++) {
    W.tick(CONFIG.TICK_HZ);
    if (h % TIMES.every === 0) for (const p of W.reclaimIdlePlots(TIMES.empty * 1000, { builtMs: TIMES.built * 1000 })) freed[Object.keys(o.fates).find((k) => o.fates[k].plot === p) || (p === o.plots.STAYS ? 'STAYS' : 'plot ' + p)] = h;
    if (h === o.claimed) { id.NEVER = W.join('Nat', 'key-of-nat').id; W.setOnline(id.NEVER, true); W.setOnline(id.NEVER, false); }
    for (const k of ['EMPTY', 'BUILT']) if (h === last[k]) seen(k);
    if (o.awake.includes(h)) seen('STAYS');
  }
  // a settler of the land beside digs at a tree of the wild; when some of it is dug, the land nearest that tree is freed
  const { world: G } = gameWorld(8, PEOPLE.held), n = G.nodes.get(o.trees[1]), u = [...G.units.values()].filter((q) => q.plotId === o.plots.NEAR)[1], full = n.amount, dig = { full, left: false };
  G.orderUnits(G.plots[o.plots.NEAR].ownerId, [u.id], { type: 'gather', nodeId: n.id }); for (let t = 0; t < 3000 && n.amount > full - 3; t++) G.tick(1);
  dig.half = n.amount; G._dropPlayer(G.players.get(G.plots[o.plots.EMPTY].ownerId));
  for (let t = 0; t < 1000 && n.amount > 0; t++) { G.tick(1); dig.left ||= u.order.type !== 'gather'; } dig.after = n.amount; dig.load = u.carry.wood || 0;
  return { freed, stays: W.plots[o.plots.STAYS].ownerId === id.STAYS, dig };
}

export function absentChecks(r, E, x, node, inputs, game) {
  r.equal(`${E}: every part ran to the end`, x.errors, {});
  const part = (name, f) => { if (x[name] !== undefined) f(x[name]); };

  part('world', (o) => {
    const T = `${E}: a chain of three nodes, lands given up after ${TIMES.empty} and ${TIMES.built} blocks`, F = o.fates, at = (k) => F[k] || {}, cast = o.cast;
    r.equal(`${T}: the chain's version and nodes; orders of the World's setup refused; what the nodes differ on; orders that do not end as in the box`, [o.chain, o.nodes, o.made, o.failing, o.back], [VERSION, 3, 0, [], []]);
    r.equal(`${T}: keys of the claims, the wild, the market, the blueprints and the lands that are not the box's`, o.unlike, []);
    r.equal(`${T}: blocks in which chain.claims did not run once, by itself, to its end`, o.rule.filter(([l, e]) => stable(l) !== stable([['claims', 0]]) || e !== 0).length, 0);
    r.atMost(`${T}: fuel of its dearest run`, Math.max(...o.rule.map((q) => q[2])), SHARE);
    const first = Math.min(...PERSON.map((k) => at(k).at ?? Infinity));
    r.atMost(`${T}: fuel of a run between two looks while nobody is due`, Math.max(...o.rule.filter((_, i) => { const h = o.start.height + 1 + i; return h < first && h % TIMES.every !== 0; }).map((q) => q[2])), QUIET);

    // who loses a land and when
    r.equal(`${T}: the blocks in which the empty land, the built one and the one never begun are given up: the first look after more than their time, reckoned from the last turn or the claim`,
      PERSON.map((k) => [k, at(k).at, at(k).said, at(k).away]), PERSON.map((k) => { const h = due(at(k).last, k === 'BUILT' ? TIMES.built : TIMES.empty, TIMES.every); return [k, h, h, h - at(k).last]; }));
    r.equal(`${T}: the empty one and the built one had one block more than their time`, [at('EMPTY').away, at('BUILT').away], [TIMES.empty + 1, TIMES.built + 1]);
    r.equal(`${T}: in the real game, asked at the same blocks, the same lands are freed in the same blocks, and no other`, game.freed, Object.fromEntries(PERSON.map((k) => [k, at(k).at])));
    const gaps = o.awake.slice(1).map((h, i) => h - o.awake[i]);
    r.ok(`${T}: one that comes back in the last block it can, at a look, ${gaps.length} times, is never given up, nor in the game`, gaps.length >= 3 && gaps.every((n) => n === TIMES.empty) && o.awake.every((h) => h % TIMES.every === 0) && !F.STAYS && !F.someone && o.stays.held && game.stays, [o.awake, Object.keys(F), game.stays]);
    r.equal(`${T}: and keeps all: its name, nodes, settlers, goods, offer and blueprint`, [o.stays.name, o.stays.nodesNow, o.stays.unitsNow, o.stays.goods, o.stays.offers, o.stays.plans], ['Sue', o.stays.nodes, o.stays.units, nofood({ ...START.STOCK, stone: START.STOCK.stone - 2 }), [{ stone: 2 }], 1]);

    // the closing
    r.ok(`${T}: each closes in order: the land, then the wild's nodes and the market, more than ${STAY} blocks later the plot is free; at most ${CLOSING} blocks in all`, PERSON.every((k) => { const f = at(k); return f.at < f.shut && f.shut < f.back && f.shut < f.market && f.free > f.shut + STAY && f.free - f.at <= CLOSING; }), F);
    r.equal(`${T}: keys left of the participant or the plot when it is free, but those the contract names; of the built one the blueprint that its buyer has not taken`, o.ends.map((e) => [e.who, e.left]), [['NEVER', []], ['EMPTY', []], ['BUILT', ['bp/1', 'gone', 'made'].map((k) => 'chain.plans.BUILT/' + k)]]);
    r.equal(`${T}: what stays says who lost it, when and after how long; nobody holds it and its name is free`, o.ends.map((e) => [e.last.who, e.last.at, e.last.away, e.holder, e.name, e.gaveUp]), PERSON.map((k) => [true, at(k).at, at(k).away, false, '', { plot: at(k).plot, at: at(k).at, away: at(k).away, clearing: false }]));

    // the participant while it closes and after
    const said = (who, entry) => o.refused.filter((q) => q[0] === who && q[1] === entry).map((q) => q[2]), cleared = (k) => `Your land was given up in block ${at(k).at}, after ${at(k).away} blocks without a turn of yours. What is left of it is being cleared away: claim another in a minute.`;
    r.ok(`${T}: a claim of the same participant is refused with the reason till its keys are gone, its orders and names too`, ['EMPTY', 'BUILT'].every((k) => said(k, 'claim')[0] === cleared(k) && said(k, 'order')[0] === 'your land has not begun: take a turn first' && said(k, 'rename')[0] === 'you hold no land'), o.refused);
    r.equal(`${T}: what its own turn says to it then`, o.why, Object.fromEntries(['EMPTY', 'BUILT'].map((k) => [k, `your land was given up in block ${at(k).at}, after ${at(k).away} blocks without a turn of yours: claim another`])));
    const again = o.begins.find((e) => e.i === cast.EMPTY);
    r.ok(`${T}: then it claims again and has a land, which begins`, again !== undefined && again.height > at('EMPTY').free && again.begun > again.height && again.name === 'Eve', again);
    r.ok(`${T}: a full World refuses the other, and says so`, said('BUILT', 'claim').at(-1) === 'The World is full (24 lands): you can watch it and claim when a land is free.' && o.held === 24, said('BUILT', 'claim'));
    r.equal(`${T}: a name is another's while the plot of who had it closes, and free after`, [[...new Set(o.names.while)], [...new Set(o.names.after)]], [['eve 2'], ['eve']]);

    // the next holders
    const next = o.begins.filter((e) => e.of);
    r.equal(`${T}: the plots given up are drawn again, each by somebody else, when they are free and not before`, next.map((e) => [e.of, e.free.includes(e.plot), e.height > at(e.of).free, e.i === cast[e.of]]), PERSON.map((k) => [k, true, true, false]));
    r.equal(`${T}: each next land begins as the game's lands do: goods, room, no part or station, settlers, nodes; its names`, next.map((e) => [e.goods, e.room, e.counts, e.info.name, e.info.description, e.info.at]), next.map((e) => [START.STOCK, STORAGE.BASE, [0, 0, START.SETTLERS, NODES], `${e.name}'s land`, '', 0]));
    r.ok(`${T}: no number of a unit or a node is one the last holder's had`, next.every((e) => e.gave > 0 && e.least > e.gave), next.map((e) => [e.least, e.gave]));
    r.equal(`${T}: after its beginning nothing of before is there: goods, buildings, settlers idle with empty hands, heaps, offers, dealings, blueprints, what was granted to the last one`, next.map((e) => e.first), next.map(() => ({ goods: START.STOCK, parts: 0, stations: 0, units: Array(START.SETTLERS).fill(['settler', {}, 'idle']), heaps: null, offers: 0, deals: { asks: [], came: [], said: [] }, plans: 0, bought: 0, got: 0, own: NODES })));
    r.ok(`${T}: and its first turns do ${TURN} ticks each`, next.length === 3 && next.every((e) => (e.turns || []).length >= 8 && e.turns.every((t) => t[0] === 0 && t[1] === TURN)), next.map((e) => e.turns));

    // what a neighbour had under way
    const S = `${T}: under way at the land beside`, rows = o.digs, [one, two] = [2, 3].map((k) => rows.map((d) => [d[0], d[1], ...d[k]])), G = at('EMPTY'), pre = two.filter((d) => d[0] <= G.at).at(-1);
    r.ok(`${S}: the closing found one settler digging at a tree of the wild and another with a load granted and not all taken`, pre && pre[4] === true && pre[2] > 0 && one.some((d) => d[1] !== 'wild' && d[3] > 0 && d[0] <= G.shut), rows.slice(-70, -50));
    r.ok(`${S}: what the closing land granted reaches its taker when chain.wild has the nodes back: its load is full`, one.some((d) => d[1] === 'wild' && d[0] <= G.back + 3 && d[3] === 10) && one.filter((d) => d[0] >= G.at && d[0] < G.back).every((d) => d[3] < 10), one.filter((d) => d[0] >= G.at && d[0] <= G.back + 4));
    r.ok(`${S}: the real game: a settler digging at that tree keeps its order when the land is freed, and has all that was in it`, !game.dig.left && game.dig.half < game.dig.full && game.dig.after === 0 && game.dig.load === game.dig.full, game.dig);
    r.equal(`${S}: so does it here: blocks after which the settler that was digging has another order while goods are left in the tree`, two.filter((d) => d[0] > G.at && d[0] <= G.back + DIGS && d[2] > 0 && d[5] !== 'gather').map((d) => [d[0], d[1], d[2], d[5]]), []);
    // (the other settler comes back to the same tree: one piece may be its)
    r.atLeast(`${S}: the most it carries from then on, of the ${pre?.[2]} that were in the tree, all but one`, Math.max(...two.filter((d) => d[0] > G.at && d[0] <= G.back + DIGS).map((d) => d[3])), pre ? pre[2] - 1 : 1);
    r.ok(`${S}: a raider on its way turns home, never on the plot, with nothing, and does not go for the next holder`, o.raid.some((q) => q[0] > o.sent && q[0] <= G.at && q[1] === 'raid') && o.raid.every((q) => (q[0] <= G.at + 1 || q[1] !== 'raid') && stable(q[2]) === '{}' && q[3] === false) && o.raid.at(-1)[1] === 'idle', o.raid.filter((q) => q[0] <= G.at + 8));
    r.ok(`${S}: an offer addressed to it goes back whole to who made it, and is told so`, o.last.said.near.some((s) => s[0] > G.at && s[2] === 'back: the land it was addressed to was given up') && o.last.near.stone === START.STOCK.stone + 1 && o.last.room === STORAGE.BASE, o.last);
    r.ok(`${S}: an accept, in the block of the decision, of an offer of its own is paid back`, o.last.said.pays.some((s) => s[2] === 'the land that offered this was given up') && stable(o.last.pays) === stable({ goods: START.STOCK, room: STORAGE.BASE }), [o.last.pays, o.last.said.pays]);
    r.ok(`${S}: an offer to the plot while it closes is refused`, said('PAYS', 'trade').includes('nobody holds the plot it is addressed to'), said('PAYS', 'trade'));
    r.equal(`${S}: the offers left at the end`, o.last.offers, [[o.plots.STAYS, -1]]);
    const free = at('BUILT').free, took = o.plans.find((q) => q[2] === 1);
    r.ok(`${S}: a blueprint bought of the one given up waits past the end of its seller's land and is had when it is taken`, o.plans.some((q) => q[0] < at('BUILT').at && q[1] === 1) && took !== undefined && took[0] > free && took[1] === 0 && o.plans.filter((q) => q[0] >= at('BUILT').at && q[0] < took[0]).every((q) => q[1] === 1), o.plans.filter((q) => q[0] >= free - 2));
    r.equal(`${S}: then its text goes, and the list of those kept: keys, list`, [o.last.plans, o.last.papers], [0, null]);

    // nodes and goods
    r.equal(`${T}: blocks after which a node has two keepers or none`, o.twice, []);
    r.equal(`${T}: nodes with more goods than the block before that had not been empty for their time`, o.grew, []);
    r.equal(`${T}: blocks after which all goods but food are not those before with what grew, what a claimed land begins with, less the cost of a part and what ended with a land`, o.goods, []);
    r.equal(`${T}: what ends with a land ends whole and once: its goods, and those of its open offer at the market`, o.gone.map((g) => [g[0], g[1], g[2] >= at(g[0]).at && g[2] <= at(g[0]).shut + 2, g.length]), [['NEVER', 'land', true, 4], ['EMPTY', 'land', true, 4], ['EMPTY', 'market', true, 4], ['BUILT', 'land', true, 4]]);

    r.ok(`${T}: a snapshot was taken in the middle of a closing: the land shut, its keys not all gone`, o.waited && o.half.keys > 0 && o.half.height > G.shut && o.half.height < G.free, o.half);
    r.equal(`${T}: a node that replays every block and one from that snapshot: compared, in what the nodes differ on if they do; heads of the three nodes`, [o.late, o.heads], [2, 1]);
  });

  part('times', (o) => {
    const T = `${E}: the game's own times`, A = o.numbers;
    r.equal(`${T}: 30 minutes, 7 days and a look a minute, as the old game has them, in blocks of ${TURN} ticks`, [A.empty, A.built, A.every], [AWAY.EMPTY_S, AWAY.BUILT_S, AWAY.EVERY_S * CONFIG.TICK_HZ / TURN]);
    r.equal(`${T}: two empty lands and two built ones, their last turns a block apart: each at the first look after more than its time, the later of each a minute after the other`, o.seen, [[0, A.empty], [1, A.empty], [2, A.built], [3, A.built]].map(([which, limit]) => { const last = o.start - 1 + (which % 2), height = due(last, limit, A.every); return { which, height, last, away: height - last }; }));
    r.equal(`${T}: only the empty ones were gone after half an hour, and cleared a minute later`, [o.half, o.cleared], [2, 0]);
    r.atMost(`${T}: fuel of the dearest run`, Math.max(...o.quiet, ...o.looks), SHARE);
  });

  part('next', (o) => {
    r.equal(`${E}: two Worlds, one plot of each held, built on and given up: who claims it`, o.runs.map((q) => q.again), [false, true]);
    for (const q of o.runs) {
      const T = `${E}: the plot claimed by ${q.again ? 'the same participant' : 'another'}`;
      r.ok(`${T}: the last holder had parts, offers and blueprints there`, q.had[0] >= 3 && q.had[2] >= 1 && q.had[3] >= 3, q.had);
      r.equal(`${T}: keys left when it is free`, q.left, []);
      r.ok(`${T}: it begins, in both Worlds, and lives on: parts, an offer, a blueprint`, q.begun.every(Boolean) && q.end.every((n) => n >= 1), [q.begun, q.end]);
      r.equal(`${T}: keys that are not those of the World where nobody ever held it, when it is free, when it has begun and for 40 blocks of play (${q.keys} keys)`, q.unlike, []);
    }
  });

  part('all', (o) => {
    const T = `${E}: all lands of a World given up at once, then six claimed and given up, twice`, [first, ...later] = o.rounds;
    r.equal(`${T}: lands at first, begun later; rounds`, [o.held, o.begun, o.rounds.length], [PEOPLE.held, 6, 3]);
    r.atMost(`${T}: blocks from the decision till ${o.held} plots are free`, first.blocks, CROWD);
    r.atMost(`${T}: blocks till six are`, Math.max(...later.map((q) => q.blocks)), CROWD);
    r.atMost(`${T}: fuel of the dearest run`, Math.max(...o.rounds.map((q) => q.most)), SHARE);
    r.equal(`${T}: keys there that a World nobody was in has not and the contract does not name; keys that are missing; grounds that are not the same; names held`, o.rounds.map((q) => [q.more, q.less, q.ground, q.names]), Array(3).fill([[], [], [], 0]));
    r.equal(`${T}: the nodes are those of that World, each once`, o.rounds.map((q) => [q.nodes[0], q.nodes[1]]), o.rounds.map((q) => [q.nodes[2], q.nodes[2]]));
    r.ok(`${T}: from round to round the state does not grow: keys but for \`next\`, characters by less than 200`, later[0].stays <= first.stays + 1 && later[1].stays === later[0].stays && later[1].size - later[0].size < 200, o.rounds.map((q) => [q.stays, q.size]));
  });

  if (node) for (const p of PARTS) r.ok(`${E}: "${p}": every answer, head and state digest is Node's`, x[p] !== undefined && node[p] !== undefined && stable(x[p]) === stable(node[p]), [x[p]?.head ?? null, node[p]?.head ?? null]);
}
const nofood = ({ food, ...rest }) => Object.fromEntries(Object.entries(rest).sort((a, b) => (a[0] < b[0] ? -1 : 1)));

/** Random Worlds in which lands are given up and claimed again (Node alone): blockchain/test/lands-absent.js counts every node, good, plot, name and key after every block. */
export function playChecks(r, plays) {
  const T = 'random Worlds in which lands trade, build, raid and dig beside others given up and claimed again, messages refused, lost and late, runs of the rule missed', all = {};
  for (const p of plays) for (const [k, n] of Object.entries(p.seen)) if (typeof n === 'number') all[k] = (all[k] || 0) + n;
  r.equal(`${T}: the first thing wrong of each`, plays.filter((p) => p.bad).map((p) => [p.seed, String(p.bad).slice(0, 300)]), []);
  r.ok(`${T}: enough happened: lands closed, freed, claimed again and begun, turns that came too late, raids, trades, buildings, blueprints bought`, all.closed >= 40 && all.freed >= 25 && all.again >= 20 && all.reused >= 8 && all.begun >= 30 && all.lateTurns >= 10 && all.raided >= 30 && all.accepted >= 50 && all.built >= 50 && all.bought >= 3 && all.owedLater >= 3, all);
}
