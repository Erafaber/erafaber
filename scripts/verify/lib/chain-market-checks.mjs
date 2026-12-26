// The checks of chain-market.mjs on what lib/chain-market-probe.mjs gives, in Node and in Chromium's workers.
//   marketChecks(r, E, x, node, inputs)   r: the Report; E: the engine's name; x: the probe's answer; node: Node's answer to compare
//                                         with (null in Node); inputs: lib/chain-market-input.mjs marketInputs()
import { stable } from './check.mjs';
import { PARTS, TURN, JAM, PILE } from './chain-market-probe.mjs';

const VERSION = 8, FAILED = 214;           // the reason of an order its program refused (blockchain/src/codes.js)
const STRANGER = 382;                      // and of a message whose sender the inbox does not name
const MESSAGE = 24000;                     // what a message to the keeper may use (blockchain/game/lands.js MARKET_INBOX)
const FIGHT = 118000;                      // what the orders to build of a block may use among the units of others (blockchain/game/README.md, "What an order may use")
const SETTLED = 3;                         // blocks: ordered in h, decided in h + 1, in hand with the turn of h + 2
// `trade`: orders of each kind taken, and refused for each reason, at least (another seed draws other ones)
const TAKEN = { offer: 60, accept: 25, cancel: 6, save: 20, forget: 2 };
const TRADED = { gifts: 3, declined: 2, blueprints: 5 };
const REASONS = { short: 20, gone: 2, addressed: 3, notMine: 3, offers: 3, gift: 3, self: 1, name: 2, room: 1, seller: 3 };
/** Why something was refused, by kind: words of the game and of the programs for the same rule. */
const WORDS = [
  ['empty', /something in give or in want/], ['own', /accept your own offer/], ['self', /offer to yourself/], ['gift', /^a gift \(/i], ['offers', /you (already )?have \d+ open offers/i], ['gone', /there is no such offer|^Offer ".*" not found/],
  ['addressed', /addressed to another land|directed to another player/], ['short', /^not enough (goods|stock) to/i], ['room', /^your storage would/i], ['seller', /^the seller has no storage/i],
  ['blueprint', /not (found )?in your collection/], ['notMine', /^only the seller/i], ['parts', /would store \d+/i], ['name', /a blueprint needs a name|name must not be empty|name (has|must have) at most 40/],
];
const PILES = [['hit', /attacked or raided|raided or struck/], ['near', /while (foreign units|settlers of others)/], ['moved', /was moved \d+/]];
const kindOf = (list, text) => (list.find(([, re]) => re.test(text)) || ['? ' + text])[0];
/** The kinds in a row, each once: [[kind, how many], ...]. */
const rows = (l) => l.reduce((o, k) => { if (o.length && o.at(-1)[0] === k) o.at(-1)[1]++; else o.push([k, 1]); return o; }, []);

export function marketChecks(r, E, x, node, inputs) {
  r.equal(`${E}: every part ran to the end`, x.errors, {});
  const part = (name, f) => { if (x[name] !== undefined) f(x[name]); };
  const chain = (T, o, counted = true) => {
    r.equal(`${T}: the chain's version; orders of the World's setup refused; blocks the two nodes differ on`, [o.chain, o.made, o.failing], [VERSION, 0, []]);
    if (counted) r.equal(`${T}: blocks after which all goods of lands, hands, heaps, grants, requests and the keeper are not those at the start`, o.goods, []);
  };

  const beside = (T, o, input) => {
    const all = input.rounds.flatMap((f, i) => f.orders.map((w) => [i, w]));
    r.equal(`${T}: orders given, all of the input's`, o.orders.length, all.length);
    r.equal(`${T}: verdicts that are not the game's or not the dry run's; after a round, what differs from the game of goods, free storage, open offers with their price and blueprints, name, author, parts and cost`, o.bad, []);
    r.equal(`${T}: refused orders whose reason in words, asked first, is not the game's`, o.orders.map((w, i) => [w, all[i][1]]).filter(([w, y]) => w[4] !== null && w[4] !== '' && kindOf(WORDS, w[4]) !== kindOf(WORDS, y.game.why)).map(([w, y]) => [w[2], w[4], y.game.why]), []);
    r.equal(`${T}: orders that ended by anything but being taken or the program's own refusal`, o.orders.filter((w) => w[3] !== 0 && w[3] !== FAILED), []);
    chain(T, o);
  };

  part('trade', (o) => {
    const input = inputs.trade, T = `${E}: ${input.plots.length} lands trade for ${input.rounds.length} rounds beside the game's market`, kinds = {}, why = {}, offers = new Map(), traded = { gifts: 0, declined: 0, blueprints: 0 };
    beside(T, o, input);
    for (const w of o.orders) if (w[3] === 0) kinds[w[2]] = (kinds[w[2]] || 0) + 1; else if (w[4]) { const k = kindOf(WORDS, w[4]); why[k] = (why[k] || 0) + 1; }
    for (const { plot, order: y, game } of input.rounds.flatMap((f) => f.orders)) if (game.ok) {
      if (y.type === 'offer') offers.set(game.id, { plot, ...y });
      if (y.type === 'accept') { const f = offers.get(y.offer); if (!Object.keys(f.want).length) traded.gifts++; traded.blueprints += f.plans.length; }
      if (y.type === 'cancel' && offers.get(y.offer).plot !== plot) traded.declined++;
    }
    for (const [k, least] of Object.entries(TAKEN)) r.atLeast(`${T}: orders to ${k} taken`, kinds[k] || 0, least);
    for (const [k, least] of Object.entries(TRADED)) r.atLeast(`${T}: ${k} among them`, traded[k], least);
    for (const [k, least] of Object.entries(REASONS)) r.atLeast(`${T}: orders refused and asked first, for the reason "${k}"`, why[k] || 0, least);
    r.equal(`${T}: blocks each round took until nothing was under way: ordered in h, in hand in h + 2`, [...new Set(o.took)], [SETTLED]);
    r.equal(`${T}: messages to the keeper refused, and lost`, [o.refused, o.lost], [0, 0]);
    r.atMost(`${T}: fuel of a run of the keeper`, o.fuel, MESSAGE);
    r.equal(`${T}: a block signed by its author with one good more in what the keeper gives: refused, why, nothing of it kept; nothing changed, it is the true block, which is taken`, o.forged, { lied: true, refused: true, why: 'state digest', kept: true, whole: true, same: true, honest: true });
    r.ok(`${T}: a late node from the snapshot of a block with requests under way: the same head and state`, o.late.asks >= 5 && o.late.from === o.late.at && o.late.after >= 15 && o.late.refused === null && o.late.same, o.late);
    r.equal(`${T}: a node that replays every block: refused, and has the same head and state`, o.replay, { refused: null, same: true });
    const s = o.others, S = `${E}: a stranger, a neighbour, copies of the rules without a land and a program that says it is a land`;
    r.ok(`${S}: 18 orders to trade, to the keeper, to another's blueprints and to its stockpile: none taken`, s.block === 18 && s.taken.length === 0, s);
    r.equal(`${S}: the program ran as it likes; its two messages to the keeper are refused, for its inbox names copies of the lands' rule alone`, [s.installed, s.hand, s.said, s.runs], [[0], [0, 0, 0, 0], Array(2).fill([true, 'chain.market', STRANGER]), 0]);
    r.ok(`${S}: no key of the keeper, of a blueprint or of a land is changed three blocks later`, s.same, s.same);
  });

  part('jam', (o) => {
    const T = `${E}: the same with ${JAM.queue} places in the keeper's inbox and a run of it that fails in every third block`;
    beside(T, o, inputs.jam);
    r.atLeast(`${T}: messages refused, the queue being full`, o.refused, 10);
    r.atLeast(`${T}: messages lost`, o.lost, 5);
    r.ok(`${T}: every round was settled in the end, some of them later than without`, o.took.every((n) => n < JAM.settle) && o.took.some((n) => n > SETTLED), o.took);
    r.atLeast(`${T}: orders taken`, o.orders.filter((w) => w[3] === 0).length, 40);
  });

  part('faults', (o) => {
    r.equal(`${E}: the texts as they are, 6 lands: what the comparison and the count find`, [o.none.goods, o.none.bad, o.none.error ?? null], [0, 0, null]);
    r.equal(`${E}: faults put into the programs on purpose`, Object.keys(o).filter((k) => k !== 'none').sort(), Object.keys(inputs.faults).sort());
    for (const [name, z] of Object.entries(o)) if (name !== 'none') r.ok(`${E}: a fault put there on purpose is seen: ${name}`, z.error === undefined && z.goods + z.bad > 0, z);
  });

  part('rivals', (o) => {
    const { spoils, asleep, room, toys, meets } = inputs.rivals, back = /there is no such offer/;
    r.equal(`${E}: scenes of rivals: orders refused; blocks from the order until all have what is theirs`, [o.sent, o.orders, o.within], [[], [], SETTLED - 1]);
    r.equal(`${E}: scenes of rivals: both kinds played`, [o.toys.length, o.meets.length, o.spoils.length], [toys.length, meets.length, spoils.length]);
    o.toys.forEach((z, i) => {
      const T = `${E}: one bow, two buyers in one block, ${i ? 'the second' : 'the first'} time`, [mine, other] = z.won === 'X' ? z.said : [...z.said].reverse();
      r.equal(`${T}: both had paid when they had ordered; one bow in all, the seller 30 coins, the winner 20, the other its 50 again`, [o.paid[i], z.bows, z.coins], [[20, 20], 1, [30, 20, 50]]);
      r.equal(`${T}: the storage of the three as before, no offer open`, [z.rooms, z.open], [[room, room, room], 0]);
      r.ok(`${T}: what became of each is said`, mine === 'accepted' && back.test(other), z.said);
      r.equal(`${T}: the one whose message is applied first has it`, z.won, z.first);
    });
    r.equal(`${E}: the two times are the two ways round`, new Set(o.toys.map((z) => z.first)).size, 2);
    for (const z of o.meets) {
      const T = `${E}: a raider and a buyer of one bow in one block, ${z.lower ? 'the buyer' : 'the raider'} heard first`;
      r.equal(`${T}: the keeper heard both in the same block, the one after`, z.heard, [0, 0]);
      // sold, the price lies as good as in the seller's stock, and that is what the raider finds, as in the game
      r.equal(`${T}: spoil, the buyer's goods and room, the seller's, offers left`, [z.spoil, z.buyer, z.seller, z.open], z.lower ? [{ coin: 9 }, [{ bow: 1 }, room], [{}, room], 0] : [{ bow: 1 }, [{ coin: 9 }, room], [{}, room], 0]);
      r.ok(`${T}: what became of the order is said`, z.lower ? z.said === 'accepted' : back.test(z.said), z.said);
    }
    o.spoils.forEach((z, i) => {
      const T = `${E}: a raider that empties the stock and reaches what is offered, the owner ${z.quiet ? 'silent' : 'at play'}`, w = spoils[i].game;
      r.equal(`${T}: spoil, the most valuable of the oldest offers first; what is left in stock, free storage and which offers stay, as in the game`, [z.got, z.stock, z.free, z.open], [w.got, w.goods, w.free, w.open]);
      if (z.quiet) r.ok(`${T}: what came back waits until its turn`, stable(o.waits.stock[0]) === '{}' && o.waits.came >= 1, o.waits);
    });
    const T = `${E}: a seller that stands still`, z = o.asleep;
    r.equal(`${T}: its ticks, ten for each of the three turns before it slept`, z.tick, 3 * TURN);
    r.equal(`${T}: its offer is accepted all the same, and the buyer has the goods`, [z.said.replace(/\d+$/, 'B'), z.open, z.buyer], ['accepted by land B', 0, [{ coin: 1, ...asleep.give }, room]]);
    r.equal(`${T}: its own stock is as it was, the price waits at the keeper with the room of what it had offered`, [z.stock, z.came], [z.was, [[asleep.want, 2]]]);
    r.equal(`${T}: awake it is paid, and its storage is whole`, z.woken, [{ coin: 7, wood: 3 }, room]);
    chain(`${E}: scenes of rivals`, o);
  });

  part('papers', (o) => {
    const w = inputs.papers, T = `${E}: a building of ${w.parts} parts sold as a blueprint`, n = o.plan.orders.length;
    r.atLeast(`${T}: parts, more than two orders hold`, w.parts, 100);
    r.equal(`${T}: turns and orders refused`, o.refused, []);
    r.equal(`${T}: saved from what stands: blueprints, parts, name`, o.saved, [1, w.parts, w.name]);
    r.equal(`${T}: accepted, and forgotten by its seller in the same block: what waits for the buyer, and what the seller has`, o.waits, [1, 0]);
    r.equal(`${T}: taken after three more orders of the seller to its collection: the same text, its author, name, parts, cost, the buyer's goods and the seller's price`, o.bought, { same: true, author: true, name: w.name, parts: w.parts, cost: w.cost, goods: w.start, seller: { coin: 7, wood: 5 } });
    r.equal(`${T}: the seller's text goes once nobody needs it, the buyer's stays`, o.text, [null, true]);
    r.ok(`${T}: at a place where the game refuses it (${w.bad.why.slice(0, 60)}), it is refused before anything is signed`, typeof o.no === 'string' && o.no !== '', o.no);
    r.equal(`${T}: the whole price, what is missing and the first refusal, said beforehand`, [o.plan.cost, o.plan.missing, o.plan.refused], [w.cost, {}, null]);
    r.ok(`${T}: several orders of 40 parts at most, all parts in them`, n >= 3 && o.plan.orders.every((k) => k >= 1 && k <= 40) && o.plan.orders.reduce((a, b) => a + b, 0) === w.parts, o.plan.orders);
    r.equal(`${T}: placed, turned by ${w.at.rot} degrees: parts standing, parts that differ from the game's (places within 0.001), cells of the walk grid, goods, storage`, o.built, { parts: w.game.building.length, unlike: 0, cells: 0, goods: w.game.goods, room: w.game.room });
    chain(T, o);
  });

  part('pile', (o) => {
    const T = `${E}: a stockpile moved while settlers gather`, w = inputs.pile, game = rows(w.frames.flatMap((f) => f.asks).map((t) => kindOf(PILES, t))), here = rows(o.asks.map((t) => kindOf(PILES, t)));
    r.equal(`${T}: in ${PILE.beside} blocks, the settlers, their loads and the stock beside the game's, and the place in ${PILE.blocks}`, o.bad, []);
    const gain = Object.entries(o.has).reduce((n, [, v]) => n + v, 0) - Object.entries(o.had).reduce((n, [, v]) => n + v, 0);
    r.atLeast(`${T}: goods brought to the new place`, gain, 20);
    r.equal(`${T}: orders to move it, taken or refused as in the game: the first, those too soon, near a raider, after its blow, 1,190 ticks after the first and 1,200`, o.orders.map(([b, ok, reason, text]) => [b, ok, reason, text === '' ? '' : kindOf(PILES, text)]),
      [[PILE.move, true, 0, ''], [3, false, FAILED, 'moved'], [20, false, FAILED, 'moved'], [47, false, FAILED, 'near'], [60, false, FAILED, 'hit'], [121, false, FAILED, 'moved'], [PILE.again, true, 0, '']]);
    r.equal(`${T}: asked in every block between, the reasons in their order`, here.map((e) => e[0]), game.map((e) => e[0]));
    r.equal(`${T}: which are`, here.map((e) => e[0]), ['moved', 'near', 'hit', 'moved']);
    r.ok(`${T}: each begins and ends within 2 blocks of the game's`, here.length === game.length && here.every((e, i) => Math.abs(e[1] - game[i][1]) <= 2), [here, game]);
    r.equal(`${T}: what the raider brought home from the new place, as in the game`, o.spoil, o.game);
    r.equal(`${T}: turns short of their ticks; turns and orders to units refused`, [o.short, o.refused], [0, []]);
    chain(T, o, false);
  });

  part('crowd', (o) => {
    const T = `${E}: orders to build with units of eight other lands on the ground`;
    r.equal(`${T}: lands with units there in every block; blocks with a turn refused`, [o.lands, o.turns], [inputs.crowd.others.length, 0]);
    r.equal(`${T}: taken where nobody stands, refused where one does, as in the game`, o.rows.map((w) => [w[0], w[2]]), inputs.crowd.frames.map((f) => [f.say, f.ok ? 0 : FAILED]));
    r.ok(`${T}: four taken and three refused, each for the unit in the way, the dry run saying so`, o.rows.filter((w) => w[2] === 0 && w[3] === '').length === 4 && o.rows.filter((w) => w[2] !== 0 && /would stand on unit u\d+, which is not yours/.test(w[3])).length === 3, o.rows);
    r.equal(`${T}: after an order, parts, stations, walk grid or goods that are not the game's`, o.bad, []);
    r.atMost(`${T}: fuel of the dearest`, Math.max(...o.rows.map((w) => w[4])), FIGHT);
    chain(T, o, false);
  });

  part('hides', (o) => {
    const { scenes, cheap, dear } = inputs.hides, A = `${E}: sellers with cheap goods open in two offers, and two raiders each`;
    r.equal(`${A}: scenes played; orders and turns refused`, [o.rows.length, o.refused], [scenes.length, []]);
    scenes.forEach((s, i) => {
      const z = o.rows[i], T = `${E}: a seller that ${{ offers: 'offers its valuable goods', again: 'offers its valuable goods again, called back before,', 'calls back': 'calls its valuable goods back' }[s.way]} in the block two raiders ask, cheap ones being open, ${['its name before theirs', 'its name between theirs', 'its name after theirs'][s.before]}`;
      r.equal(`${T}: the names so; open before, and in stock; the keeper heard the raiders in the block after`, [z.before, z.open, z.heard], [s.before, s.way === 'calls back' ? [cheap.length + 1, {}] : [cheap.length, dear.give], 0]);
      r.equal(`${T}: the raiders have all of the valuable goods, and of the cheap what they still carry, as in the game`, z.got, s.game.got);
      r.ok(`${T}: which is all ${dear.give.gold} gold, a load each at most`, z.got.gold === dear.give.gold && z.loads.every((u) => { const n = Object.values(u).reduce((a, v) => a + v, 0); return n > 0 && n <= 10; }), z.loads);
      r.equal(`${T}: what the seller has left in stock, its free storage, the offers that stay, as in the game; nothing under way`, [z.stock, z.free, z.left, z.waits], [s.game.goods, s.game.free, s.game.left, 0]);
    });
    chain(A, o);
    r.ok(`${A}: a fault put into the keeper on purpose, what waits to be opened not being counted, is seen: some raiders go without gold, and no goods are lost`, o.blind.rows.some((b) => (b.gold || 0) < dear.give.gold) && o.blind.goods.length === 0, o.blind);
  });

  if (node) for (const p of PARTS) r.ok(`${E}: "${p}": every answer, head and state digest is Node's`, x[p] !== undefined && node[p] !== undefined && stable(x[p]) === stable(node[p]), [x[p]?.head ?? null, node[p]?.head ?? null]);
}
