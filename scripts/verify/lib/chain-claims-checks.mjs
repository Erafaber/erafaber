// The checks of chain-claims.mjs on what lib/chain-claims-probe.mjs gives, in Node and in Chromium's workers.
//   claimsChecks(r, E, x, node, inputs, game)   r: the Report; E: the engine's name; x: the probe's answer; node: Node's answer to compare with (null in Node); inputs:
//                                               lib/chain-claims-input.mjs claimsInputs(); game: gameSays(...) of Node's answer
//   gameSays(x)                                 what the real game (sim/) makes of the same names, land and events: Node only
import { World } from '../../../sim/world.js';
import { NODES, START, STORAGE } from '../../../sim/rules.js';
import { NAMES, PARTS, PEOPLE, RAID, TURN, WORLD } from './chain-claims-probe.mjs';
import { stable } from './check.mjs';

const VERSION = 8, REFUSED = 214, CRATER = 12, WINDOW = 5;   // the reason of an order its program refused; the blocks in which a land may take its nodes over after its call (blockchain/game/README.md, "A land is claimed")
const LOT = 45000, CLAIM = 130000, BEGIN = 245000;           // fuel, as that text and MEASURE.md have it: of a lot drawn at random (the dearest there can be uses 55,800 of the 60,000 of the message: lands-claims.test.js), of the claim's order with its message, of the turn that takes over
const MARGIN = 15000, CLEAR = 40000, SPACING = 16000;        // sim/world.js _claim and _scatter: from the edge, from the stockpile, from each other, in 1/10,000

/** The game's own names, refusals and notices. x: Node's answer. */
export function gameSays(x) {
  const out = { names: [], renames: [] }, W = new World({ seed: 1 }), of = new Map(), key = (i) => 'key-of-player-' + i;
  // (who gives no name is "Player <n>": n is the count of lands on the chain, of all the game's things in the game)
  for (const [k, d] of x.world.drawn.entries()) { const p = W.join(NAMES[d.i] || 'Player ' + (k + 1), key(d.i)); of.set(d.i, p); out.names.push([p.name, W.plots[p.plotId].name]); }
  const first = of.get(0); out.nodes = [...W.nodes.values()].filter((n) => n.plotId === first.plotId).map((n) => [n.type, n.amount, n.max]).sort();
  for (const { i, y, text } of x.world.renames) {
    if (/^Names change once/.test(text)) continue;   // the chain's own pause: checked apart
    const { player, ...land } = y, p = of.get(i), plot = W.plots[p.plotId]; let why = '';
    if (player !== undefined) { if (player.trim() === '') why = 'Invalid name.'; else W.join(player, key(i)); }
    if (!why && Object.keys(land).length) try { W.setLandInfo(p.id, land); } catch (e) { why = e.message; }
    out.renames.push({ why, player: p.name, name: plot.name, description: plot.description || '', color: 'color' in land && !why ? plot.color : null });
  }
  // a land raided, and one hungry with nothing to eat: what the game tells their players
  const { food, ...stock } = START.STOCK, G = new World({ seed: 8 }), [a, b] = ['Ana', 'Ben'].map((n, i) => { const p = G.join(n, key(i)); p.stock = { ...stock }; return p; }), said = [], notice = G._notice;
  G._notice = function (id, k, text, pause = 20) { const n = this._noticeAt.get(id + ':' + k); if (!(n !== undefined && this.time < n)) said.push([id === a.id ? 0 : 1, k, text]); return notice.call(this, id, k, text, pause); };
  for (const u of G.units.values()) u.needs.hunger = RAID.hunger;
  G.orderUnits(a.id, [...G.units.values()].filter((u) => u.plotId === a.plotId).map((u) => u.id), { type: 'raid', plotId: b.plotId });
  for (let t = 0; t < 3000 && !(said.some((n) => n[1] === 'raided') && said.some((n) => n[1] === 'no-food')); t++) G.tick(1);
  out.raided = said.find((n) => n[1] === 'raided')?.[2]; out.hungry = said.find((n) => n[1] === 'no-food')?.[2];
  return out;
}

export function claimsChecks(r, E, x, node, inputs, game) {
  r.equal(`${E}: every part ran to the end`, x.errors, {});
  const part = (name, f) => { if (x[name] !== undefined) f(x[name]); }, W = inputs.setup.num.world, from = W.wild, to = from + W.plot, pile = from + W.plot / 2;
  const chain = (T, o) => {
    r.equal(`${T}: the chain's version; orders of the World's setup refused; what the nodes differ on; orders that do not end as in the box`, [o.chain, o.made, o.failing, o.differ], [VERSION, 0, [], []]);
    r.equal(`${T}: keys of chain.claims, chain.wild and the lands that are not the box's`, o.unlike, []);
  };

  part('world', (o) => {
    const T = `${E}: a World that begins with no land`, said = (who, entry) => o.refused.filter((q) => q[0] === who && q[1] === entry).map((q) => q[2]), any = (t) => o.refused.some((q) => q[1] === 'claim' && q[2] === t);
    chain(T, o);
    r.equal(`${T}: a claim before it is open: the reason a reading gives, how the order ends`, [o.early.why, o.early.reasons], ['The World is not open yet.', [REFUSED]]);
    r.equal(`${T}: ${PEOPLE.claim} participants have a plot each, never the crater; each plot is the one reckoned from the block's draw, which is the author's for that height`, [new Set(o.plots).size, o.plots.includes(CRATER), o.drawn.map((d) => [d.p, d.draw])], [PEOPLE.claim, false, o.drawn.map((d) => [d.want, true])]);
    r.equal(`${T}: blocks that carry a draw without a claim applied in them, or the other way round; those with one`, [o.draws.filter(([d, n]) => d !== n > 0).length, o.draws.filter(([d]) => d).length], [0, PEOPLE.claim]);
    r.ok(`${T}: a land every ${WORLD.every} blocks: none sooner, and with somebody waiting none more than one block later`, o.drawn.every((d, k) => d.next === d.height + WORLD.every && (k === 0 || (d.height > o.drawn[k - 1].next && d.height <= o.drawn[k - 1].next + 1))), o.drawn.map((d) => d.height));
    r.ok(`${T}: refused with its reason: the claims behind another in a block, one that has a land, one too soon`, any('Another claim waits for its lot: ask again in a few blocks.') && any('This key already has a land.') && o.drawn.slice(0, -1).every((d) => any(`A new land opens every ${WORLD.every} blocks; the next at block ${d.next}.`)), o.refused.slice(0, 12));
    r.equal(`${T}: a stranger's name of 41 characters, change of names without a land, land of the setup, lot by an order, second message of no claim; a turn of another's land`, ['claim', 'rename', 'land', 'lot', 'again', 'turn'].map((e) => said(PEOPLE.stranger, e)), [['Invalid name.'], ['you hold no land'], ['the lands of the World are sealed'], ['only the message of a claim draws a lot'], ['no claim waits'], ['a land obeys only its participant']]);
    r.equal(`${T}: a program that claims for its owner: installed, and refused`, [o.installed, o.agent], [[0], true]);
    r.equal(`${T}: a block that applies a claim, signed again by its author without its draw, with the draw of another block, with a participant's; and one with a draw nothing needs: refused, why, the node as before`, [o.forged?.without, o.forged?.ofAnother, o.forged?.ofAParticipant, o.needless], Array(4).fill([false, 'draw', true]));

    // how a land begins: the game's rules
    r.equal(`${T}: nodes and goods of every land, its storage room, its settlers' needs: the game's`, o.first.map((f) => [f.nodes.map((n) => n.slice(0, 3)).sort(), f.goods, f.room, f.units.length, new Set(f.needs.map(stable)).size]), o.first.map(() => [game.nodes, sorted(START.STOCK), STORAGE.BASE, START.SETTLERS, 1]));
    const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), at = (n) => [n[3], n[4]], centre = [pile, pile];
    r.equal(`${T}: nodes nearer than 1.5 to the edge, 4 to the stockpile or 1.6 to another; settlers not 2 to 3 from the stockpile, or in a node`, o.first.flatMap((f) => [
      ...f.nodes.filter((n, i) => at(n).some((v) => v < from + MARGIN || v > to - MARGIN) || far(at(n), centre) < CLEAR || f.nodes.slice(i + 1).some((q) => far(at(n), at(q)) < SPACING)),
      ...f.units.filter((u) => far(u, centre) < 19900 || far(u, centre) > 30100 || f.nodes.some((n) => far(u, at(n)) < (NODES[n[0]].radius || 0) * 1e4))]), []);
    r.ok(`${T}: no two lands have their nodes at the same places`, new Set(o.first.map((f) => stable(f.nodes.map(at)))).size === PEOPLE.claim, o.first.length);
    r.atMost(`${T}: fuel of the dearest lot`, Math.max(...o.drawn.map((d) => d.fuel)), LOT);

    // the first turns
    const calls = Object.entries(o.begins), late = o.begins[PEOPLE.LATE];
    r.equal(`${T}: lands whose first turn, in a block, calls for the nodes of the wild and whose next, a block later, begins them`, calls.filter(([i]) => Number(i) !== PEOPLE.LATE).map(([, b]) => [b.calls?.length, b.begun - b.calls?.[0], b.few || 0]), Array(PEOPLE.claim - 2).fill([1, 1, 0]));
    r.ok(`${T}: one that comes after the ${WINDOW} blocks of its call does not begin: it calls once more, ${2 * WINDOW + 1} blocks after the first call, and begins in the block after that`, late.calls.length === 2 && late.calls[1] - late.calls[0] === 2 * WINDOW + 1 && late.begun === late.calls[1] + 1 && !late.few, late);
    r.ok(`${T}: one that never takes a turn has its plot and has not begun, chain.wild keeps the nodes near it, and the next claim was drawn on its time`, o.never.begun === false && o.never.kept > 0 && o.drawn.length === PEOPLE.claim && o.drawn.at(-1).i > PEOPLE.NEVER, o.never);

    // the hand-over
    const v = o.visit, S = `${T}: settlers of a land beside a plot just drawn, at nodes of the wild there`;
    if (!v) r.ok(`${S}: they went`, false, 'no land was drawn beside another: WORLD.lots says other blocks than those in which the first two are drawn');
    else {
      r.ok(`${S}: one has all its goods from chain.wild before the land there begins`, v.rows.some((s) => s.wild > 0 && s.land === 0 && s.load >= s.wild), v.rows);
      r.ok(`${S}: one was digging when the node changed keeper, with its goods in it and not the land's own, and had them all from the land`, v.rows.some((s) => s.taken && s.taken[0] === true && s.taken[1] === false && s.taken[2] > 0 && s.taken[3] === true && s.wild === 0 && s.land === s.taken[2] && s.load >= s.land), v.rows);
      r.ok(`${S}: a settler of the land that begins there has a load from another node that changed keeper`, v.own && v.load > 0 && v.left[0] < v.left[1] && v.left[2] === true, [v.own, v.load, v.left]);
    }
    r.equal(`${T}: blocks after which a node has two keepers or none; the nodes at the end`, [o.twice, o.last], [[], o.wild + o.first.reduce((n, f) => n + f.nodes.length, 0)]);
    r.equal(`${T}: blocks after which the goods of lands, nodes, hands and heaps and those granted, all but food, are not those before with what grew and what a claimed land begins with`, o.goods, []);
    r.equal(`${T}: nodes with more goods than the block before that had not been empty for their time`, o.grew, []);
    r.equal(`${T}: blocks in which chain.wild wrote anything of a plot whose land had begun`, o.frozen, []);

    // names
    r.equal(`${T}: names of the players and of their lands as the lots are drawn: the game's`, o.drawn.map((d) => [d.name, d.info.name]), game.names);
    const ruled = o.renames.filter((q) => !/^Names change once/.test(q.text)), paused = o.renames.filter((q) => /^Names change once/.test(q.text));
    // (another plot, another colour to begin with; of a refused change nothing stays, which the names after the block and the box say)
    r.equal(`${T}: changes of names, description and colour refused, with the game's words`, ruled.map((q) => q.text), game.renames.map((q) => q.why));
    const done = ruled.map((q, k) => [q, game.renames[k]]).filter(([q]) => q.text === '');
    r.equal(`${T}: those taken: the player's name, the land's, its description and colour are the game's`, done.map(([q, g]) => [q.player, q.info.name, q.info.description, g.color === null ? null : q.info.color, q.info.at]), done.map(([q, g]) => [g.player, g.name, g.description, g.color, q.height]));
    r.ok(`${T}: enough of both, one with another's spelling`, done.length >= 3 && ruled.length - done.length >= 5 && done[0][0].player === 'PLAYER 3 2', ruled.map((q) => q.text));
    const h = done[0]?.[0].height;
    r.equal(`${T}: a change 2 and ${WORLD.rename - 1} blocks after the last is refused and says when; ${WORLD.rename} after it is taken`, [paused.map((q) => [q.height - h, q.text]), done.at(-1)?.[0].height - h], [[2, WORLD.rename - 1].map((n) => [n, `Names change once in ${WORLD.rename} blocks; yours again at block ${h + WORLD.rename}.`]), WORLD.rename]);
    r.equal(`${T}: what a reading tells a newcomer that asks to be "zed", with a Zed there`, [o.plan.name, o.plan.why], ['zed 2', '']);

    r.equal(`${T}: a node that replays every block and one from a snapshot taken while a claim waited: compared, in \`failing\` if they differ; heads of the three nodes`, [o.waited, o.late, o.heads], [true, 2, 1]);
  });

  part('raid', (o) => {
    const T = `${E}: a land raided by three settlers, all hungry and without food`, [R, V] = o.pair, of = (i, k) => o.notices.filter((n) => n[0] === i && n[2] === k);
    chain(T, o);
    r.equal(`${T}: orders refused`, o.refused, []);
    r.equal(`${T}: the raided land is told once, in the block its goods were taken, of what the first raider took: the game's text`, of(V, 'raided').map((n) => [n[1], n[3]]), [[Math.min(...o.raids.map((e) => e[0])), game.raided]]);
    r.equal(`${T}: nobody else is told of a raid`, o.notices.filter((n) => n[2] === 'raided' && n[0] !== V).length, 0);
    const sum = (list) => list.reduce((t, b) => { for (const [k, n] of Object.entries(b)) t[k] = (t[k] || 0) + n; return t; }, {});
    r.equal(`${T}: goods taken in all, and what is left`, [sorted(sum(o.raids.map((e) => e[2]))), o.left], [sorted(o.stock), {}]);
    r.ok(`${T}: the raiders brought all of it home`, Object.entries(o.stock).every(([k, n]) => o.gained[k] === 2 * n), [o.stock, o.gained]);
    // as often as the game says it: at most once in 60 s of a land
    const hungry = [0, 1, 2].map((i) => of(i, 'no-food'));
    r.ok(`${T}: every land is told that it has no food, in the game's words`, hungry.every((l) => l.length >= 1 && l.every((n) => n[3] === game.hungry)), hungry);
    r.ok(`${T}: and again no sooner than 600 ticks after`, hungry.every((l) => l.every((n, k) => k === 0 || n[1] - l[k - 1][1] >= 600 / TURN)), hungry.map((l) => l.map((n) => n[1])));
    r.equal(`${T}: other notices than these two`, o.notices.filter((n) => !['raided', 'no-food'].includes(n[2])), []);
  });

  part('full', (o) => {
    const T = `${E}: 24 claims in the box`;
    r.equal(`${T}: claims, lots and first turns that failed`, o.bad, []);
    r.equal(`${T}: the plots they have`, [...o.plots].sort((a, b) => a - b), Array.from({ length: W.plots }, (_, p) => p).filter((p) => p !== CRATER));
    r.equal(`${T}: the 25th, and one that has a land`, o.full, ['The World is full (24 lands): you can watch it and claim when a land is free.', 'This key already has a land.']);
    r.atMost(`${T}: fuel of the dearest claim, its message with it`, o.most.claim, CLAIM);
    r.atMost(`${T}: fuel of the dearest lot`, o.most.lot, LOT);
    r.atMost(`${T}: fuel of the dearest turn that begins a land, all its neighbours there`, o.most.begin, BEGIN);
    r.equal(`${T}: nodes of all lands and the crater: those of the wild and 23 of each, no name twice`, o.nodes, [o.wild + 24 * 23, o.wild + 24 * 23]);
    r.equal(`${T}: 24 names, the crater none`, [new Set(o.names).size, o.names[CRATER]], [25, '']);
    r.equal(`${T}: then every land does its ${TURN} ticks a block`, o.after, Array(4).fill([0, TURN]));
  });

  if (node) for (const p of PARTS) r.ok(`${E}: "${p}": every answer, head and state digest is Node's`, x[p] !== undefined && node[p] !== undefined && stable(x[p]) === stable(node[p]), [x[p]?.head ?? null, node[p]?.head ?? null]);
}
const sorted = (bag) => Object.fromEntries(Object.entries(bag).sort((a, b) => (a[0] < b[0] ? -1 : 1)));

/** Random Worlds with claims (Node alone): blockchain/test/lands-claims.js counts every node, good, plot and name after every block. */
export function playChecks(r, plays) {
  const T = 'random Worlds with claims beside lands that gather, raid and strike, messages refused, lost and late', all = {};
  for (const p of plays) for (const [k, n] of Object.entries(p.seen)) if (typeof n === 'number') all[k] = (all[k] || 0) + n;
  r.equal(`${T}: the first thing wrong of each`, plays.filter((p) => p.bad).map((p) => [p.seed, String(p.bad).slice(0, 300)]), []);
  r.ok(`${T}: enough happened: lands begun, turns that never came, goods granted and not yet taken at a hand-over, names changed`, all.begun >= 15 && all.never >= 3 && all.owed >= 4 && all.renamed >= 10 && all.orders >= 400, all);
}
