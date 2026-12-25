// The checks of chain-building.mjs on what lib/chain-building-probe.mjs gives, in Node and in Chromium's workers.
//   buildingChecks(r, E, x, node, inputs)   r: the Report; E: the engine's name; x: the probe's answer; node: Node's answer to compare
//                                           with (null in Node); inputs: lib/chain-building-input.mjs buildingInputs()
import { stable } from './check.mjs';
import { PARTS, TURN, LONE, SIEGE } from './chain-building-probe.mjs';

const VERSION = 8, FAILED = 214;           // the reason of an order its program refused (blockchain/src/codes.js): fuel that ran out has another
const DESIGNS = 200;                       // different orders asked first, at least
const PEACE = 240000, FIGHT = 118000;      // what the orders to build of a block may use: blockchain/game/README.md, "What an order may use"
const MESSAGE = 24000;                     // what a message to a land may use
const PLACED = 40, REMOVED = 60;           // the most parts of one order
// blocks from the blow until all is settled: the table of "What falls" there. The tower here has 135 slabs, the one measured there 159
const FALLS = { floor: { turns: 10, alone: 174, slabs: 441 }, tower: { turns: 6, alone: 72, slabs: 135 } };   // alone: by the attacker's messages, about one in two blocks
const HUNG = 4;                            // the pillar and the hut's three parts
// `work`: orders of each kind taken, at least (all are counted in the input's plan: two lands of the eight may differ with another seed)
const WORKED = { place: 30, remove: 20, station: 40, unstation: 16, plant: 12, unplant: 20, recruit: 16, dismiss: 12 };
const OTHERS = 16;                         // orders of a stranger and of a neighbour in a block: every kind of both

export function buildingChecks(r, E, x, node, inputs) {
  r.equal(`${E}: every part ran to the end`, x.errors, {});
  const part = (name, f) => { if (x[name] !== undefined) f(x[name]); };
  const chain = (T, o) => r.equal(`${T}: the chain's version; orders of the World's setup refused; blocks the two nodes differ on`, [o.chain, o.made, o.failing], [VERSION, 0, []]);

  const beside = (T, o, input) => {
    r.equal(`${T}: orders to build given, all of the input's`, o.orders, input.frames.reduce((n, f) => n + f.orders.length, 0));
    r.equal(`${T}: orders whose verdict, cost, or parts that fell are not the game's, or whose verdict, reason or parts that fell are not the dry run's`, o.wrong, []);
    r.equal(`${T}: after a block, what differs from the game of stock and storage room, parts (place, size, turn, colour, health, gate), stations, nodes, units (what they do, carry and need, and where) and walk grid`, o.bad, []);
    r.equal(`${T}: blocks after which stock, parts and grid could not be compared, for something was still falling`, o.count.half, 0);
    r.equal(`${T}: cells of the walk grid compared, but ${o.count.ties} ties of rounding`, o.count.cells, input.plots.length * input.blocks * input.frames[0].after[input.plots[0]].grid.length);
    r.atMost(`${T}: ties of rounding, of all cells`, o.count.ties / o.count.cells, 0.001);
    r.equal(`${T}: turns that did not their ${TURN} ticks`, o.short, []);
    r.equal(`${T}: ids given twice`, o.twice, []);
    chain(T, o);
  };

  part('work', (o) => {
    const T = `${E}: ${o.plots} lands build and work for ${o.blocks} blocks beside the real game`;
    beside(T, o, inputs.work);
    for (const [kind, least] of Object.entries(WORKED)) r.atLeast(`${T}: orders to ${kind} taken`, o.verdicts[kind + ' taken'] || 0, least);
    r.atLeast(`${T}: recruits refused, no bed being free`, o.verdicts['recruit refused'] || 0, 1);
    r.atLeast(`${T}: parts that fell with what was removed`, o.fell, 1);
    r.atLeast(`${T}: saplings that have grown`, o.grown, 1);
    r.equal(`${T}: a stranger's and a neighbour's orders of all kinds to a land, in three blocks among its own: their reasons`, o.strangers, Array.from({ length: 3 }, () => Array(OTHERS).fill(FAILED)));
    r.ok(`${T}: a block of such orders alone, and a stranger's program that calls the land's entry and chain.build's: none taken, and no key of any land changed`, o.block.orders === OTHERS + 1 && o.block.taken === 0 && o.block.hand !== null && o.block.same, o.block);
  });

  part('asked', (o) => {
    const T = `${E}: orders asked first of chain.build, then given`, all = inputs.asked.frames.flatMap((f) => f.orders), sum = (word) => Object.entries(o.verdicts).filter(([k]) => k.endsWith(word)).reduce((n, [, v]) => n + v, 0);
    beside(T, o, inputs.asked);
    r.atLeast(`${T}: different designs`, new Set(all.map((w) => stable(w.order))).size, DESIGNS);
    r.ok(`${T}: of them taken, and refused: 100 and more of each`, sum(' taken') >= 100 && sum(' refused') >= 100, o.verdicts);
    r.equal(`${T}: designs at an edge of what is taken (sizes, heights, supports, gaps, counts, housing, stock) that had their answer`, o.said.length, all.filter((w) => w.why || w.say !== 'by chance').length);
    const taken = o.said.filter(([, yes]) => yes).length;
    r.ok(`${T}: of them just within it, and just past it: 30 and more of each`, taken >= 30 && o.said.length - taken >= 30, [taken, o.said.length - taken]);
    r.atMost(`${T}: fuel of the dearest`, o.fuel, PEACE);
    r.equal(`${T}: orders whose goods, taken and given back, are not those the dry run said`, o.told, { count: 0, first: [] });
  });

  for (const name of ['floor', 'tower']) part(name, (o) => {
    const most = FALLS[name];
    r.equal(`${E}: the ${name}: parts of each land at the start`, o.slabs, [most.slabs + HUNG, most.slabs + HUNG]);
    for (const s of o.sides) {
      const T = `${E}: a ${name} on one pillar shot down by a neighbour, its owner ${s.how === 'turns' ? 'at play' : 'silent'}`;
      r.ok(`${T}: the pillar broke, and all that rested on it fell`, s.hit !== null && s.down !== null, s);
      r.equal(`${T}: at any block other parts standing than may, and at the end than in the game; a walk grid other than the game's; messages refused`, s.bad, []);
      r.atMost(`${T}: blocks from the blow until all was settled, as blockchain/game/README.md states`, s.settled === null ? NaN : s.settled - s.hit, most[s.how]);
      r.atMost(`${T}: fuel of a message`, s.most, MESSAGE);
      r.ok(`${T}: its owner back at play: within 5 turns nothing is left to clear, and it builds where the pillar was`, s.after.turns <= 5 && !s.after.falling && s.after.built === 0 && s.after.stands === 1, s.after);
    }
    const T = `${E}: the ${name}`;
    r.equal(`${T}: blocks after which the goods of all lands, in stock, in hands, on the ground and granted, are not those at the start (a blow gives nothing back)`, o.goods, []);
    r.ok(`${T}: while it falls its owner may not prop it up: refused, and the dry run says why`, o.prop.length === 1 && o.prop[0][1] === true && o.prop[0][2] === true && /still being (settled|cleared)/.test(o.prop[0][3]), o.prop);
    r.equal(`${T}: turns and orders to units refused`, o.refused, []);
    r.equal(`${T}: a block in the middle of the fall, signed by its author, with one part changed: refused, why, nothing of it kept; nothing changed, it is the true block, which is taken`, o.forged, { lied: true, refused: true, why: 'state digest', kept: true, whole: true, same: true, honest: true });
    r.ok(`${T}: a late node from the snapshot of a block while parts fell: the same head and state`, o.late.falling >= 1 && o.late.from === o.late.at && o.late.after >= 5 && o.late.refused === null && o.late.same, o.late);
    r.equal(`${T}: a node that replays every block: refused, and has the same head and state`, o.replay, { refused: null, same: true });
    chain(T, o);
  });

  part('siege', (o) => {
    const T = `${E}: a land of ${inputs.siege.parts} parts under fire of three lands`, fire = o.rows.filter((w) => !w.peace), hit = fire.filter((w) => w.blows > 0), row = (w) => [w.what, w.many, w.stood, w.blows, w.reason, w.fuel, w.plan];
    r.equal(`${T}: parts at the start`, inputs.siege.parts, 600);
    r.atLeast(`${T}: blocks with an order to build and blows at once`, hit.length, SIEGE.blocks - 5);
    r.ok(`${T}: its health went down`, o.health[1] < o.health[0], o.health);
    r.equal(`${T}: orders that ended by anything but being taken or the land's own refusal, as fuel that ran out`, o.rows.filter((w) => w.reason !== 0 && w.reason !== FAILED).map(row), []);
    r.ok(`${T}: ${REMOVED} parts, the most of one order, removed from 590 or more in a block with blows: taken`, hit.some((w) => w.what === 'remove' && w.many === REMOVED && w.stood >= 590 && w.reason === 0), hit.map(row));
    r.atLeast(`${T}: orders of 20 parts taken in blocks with blows, 500 or more standing`, hit.filter((w) => w.what === 'place' && w.many === 20 && w.stood >= 500 && w.reason === 0).length, 1);
    r.equal(`${T}: orders of 5 parts refused though nothing fell or was still falling`, hit.filter((w) => w.what === 'place' && w.many === 5 && w.reason !== 0 && !w.busy && !w.moved).map(row), []);
    r.atLeast(`${T}: orders of 5 parts taken`, hit.filter((w) => w.what === 'place' && w.many === 5 && w.reason === 0).length, 4);
    r.atMost(`${T}: fuel of the dearest order in a block with blows`, Math.max(...hit.map((w) => w.fuel)), FIGHT);
    r.equal(`${T}: ticks of its turn in every block, the ones with an order at the limit too`, [...new Set(o.ticks)], [TURN]);
    r.equal(`${T}: turns refused, neighbours without a tick, more parts than 600, refused orders that built`, o.bad, []);
    const peace = o.rows.filter((w) => w.peace);
    r.ok(`${E}: the same land in peace: ${REMOVED} parts removed in an order that takes more than a fight allows, ${PLACED} placed in one`, [['remove', REMOVED], ['place', PLACED]].every(([what, many]) => peace.some((w) => w.what === what && w.many === many && w.reason === 0)) && peace.some((w) => w.reason === 0 && w.fuel > FIGHT), peace.map(row));
    r.atMost(`${E}: the same land in peace: fuel of the dearest order`, Math.max(...peace.map((w) => w.fuel)), PEACE);
    r.ok(`${E}: the same land in peace: a part more than 600 is refused, the dry run saying so`, peace[0].reason === FAILED && peace[0].plan.includes('too many parts'), peace[0]);
    chain(T, o);
  });

  part('lone', (o) => {
    const T = `${E}: a land that sent all its units away`;
    r.equal(`${T}: sent away; units it has while its owner sends nothing`, [o.sent, o.still[0]], [3, 0]);
    r.ok(`${T}: a settler comes, and not before ${LONE.after} ticks: its kind, whether its id was had before, how many`, stable(o.unit) === stable(['settler', false, 1]) && o.came >= LONE.after && o.came < 2 * LONE.after, [o.unit, o.came]);
    r.equal(`${T}: units some time later`, o.later, 1);
  });

  if (node) for (const p of PARTS) r.ok(`${E}: "${p}": every answer, head and state digest is Node's`, x[p] !== undefined && node[p] !== undefined && stable(x[p]) === stable(node[p]), [x[p]?.head ?? null, node[p]?.head ?? null]);
}
