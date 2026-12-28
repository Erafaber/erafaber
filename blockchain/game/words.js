// WHAT A REFUSAL SAYS TO A PLAYER (README.md, "The page and the player's AI"). A program refuses in words of its own: places in the World's 1/10,000, blocks, fuel, the names of programs. A player and his AI get the game's
// words. One table, read by orders.js and seat.js; lands-page-words.test.js holds it against every `fail` of the programs and every `throw` of the game. A pure module.
import { GAME, MARKET, RULES } from './game-rules.js';

const S = (ticks) => Math.max(1, Math.ceil(Number(ticks) / GAME.hz));
export const bagText = (bag) => Object.keys(bag || {}).map((k) => `${bag[k]} ${k}`).join(', ') || 'nothing';
const tops = () => Object.entries(RULES.MAX_TOP).map(([k, v]) => `${k} ${v}`).join(', ');
/** "the bush", "the sign", "part 3" -> what the game calls it; from: how many parts of the call went before those of this order. */
const what = (t, from) => t.replace(/^part (\d+)$/, (all, i) => `parts[${Array.isArray(from) ? from[i] : Number(i) + from}]`).replace(/^the (.*)$/, 'The $1');
const PREPARING = 'Your land is being prepared: it begins within a few seconds. Try again then.', BUSY = 'The World is still busy with what your land did before: try again in a few seconds.';
const NOT_NOW = 'The World cannot look through all that stands and moves around there just now. Try again in a few seconds, or with fewer or smaller parts.';

/** [what a program says, what the player reads: text or (match, {from, height}) => text]. from: the number of the first part of this order in the whole call, or the numbers of all of them; height: the block the order would stand in. */
export const WORDS = [
  // the land itself
  [/^(your|that) land has not begun|^nobody holds that plot$|^chain\.claims gives this participant no land$/, PREPARING],
  [/^you hold no land$|^only who holds a land keeps blueprints$/, 'You hold no land in the World: claim one first.'],
  [/^the orders of this block have used|^the keeper of the market has \d+ requests/, BUSY],
  // orders to units
  [/^no such node there/, 'No such node was found: look at get_land and get_world for those there are.'],
  [/^that land is in truce: its owner is away, and the nodes/, 'That land is in truce: its nodes cannot be harvested now'],
  [/^water cannot be gathered/, 'This node is water: it cannot be gathered. Units drink from ponds and wells by themselves when thirsty'],
  [/^gathering it needs better tools$/, 'Harvesting this node needs better tools than your land has: craft them first (stone_tools, then iron_tools)'],
  [/^you cannot raid or attack your own land or units$/, 'You cannot raid or attack your own land or units'],
  [/^nobody holds that plot, or its land has not begun$/, 'That land has no owner, or it is only being prepared'],
  [/^that land is in truce: its owner is away$/, 'That land is in truce (its owner is away) and cannot be raided or attacked now'],
  [/^no such target on that land$/, 'That target was not found on that land'],
  [/^not one of your units$/, 'That is not one of your units'],
  [/^no unit could take this order$/, 'No unit could take this order'],
  // work
  [/^the recipe needs a station the land does not have$/, 'This recipe needs a station your land does not have'],
  [/^not enough goods$/, 'Not enough materials for that'],
  [/^not enough storage$/, 'Not enough storage: the stockpile has no room for what would be made. Build crates or use materials first'],
  [/^only settlers use weapons$/, 'Only settlers can use weapons'],
  [/^a settler changes weapons on its land$/, 'A settler must be on your land to change weapons (order it home first)'],
  [/^no such weapon in stock$/, 'No such weapon in stock: craft one first'],
  [/^not enough storage to put the weapon back$/, 'Not enough storage to put the weapon back in the stockpile; build crates or use materials first'],
  // building
  [/^not enough goods for (the \w+|a \w+|these parts): missing (.*) \(it costs (.*)\)$/, (m) => `Not enough materials ${/ (tree|bush)$/.test(m[1]) ? 'to plant' : 'for'} ${m[1].replace(/^the /, 'a ')}: missing ${m[2]} (cost ${m[3]})`],
  [/^(part \d+): it sticks out of the land/, (m, c) => `${what(m[1], c.from)} sticks out of the land: its whole rotated footprint must stay within 0..${GAME.land}`],
  [/^(the \w+) sticks out of the land$/, (m, c) => `${what(m[1], c.from)} sticks out of the land there`],
  [/^(part \d+): too tall for (\w+): its top may be at (\d+) at most$/, (m, c) => `${what(m[1], c.from)} is too tall for ${m[2]}: its top can reach at most y=${m[3]}. Use a stronger material (MAX_TOP: ${tops()})`],
  [/^(part \d+): not supported: .*$/, (m, c) => `${what(m[1], c.from)} is not supported: its y must be on the ground (y <= ${GAME.ground}) or within ${RULES.PART.SUPPORT_GAP} of the top of a part under its footprint. The top of a cone, pyramid or sphere is a point, so centre the part on it; a wedge holds only along its high edge`],
  [/^the stockpile would stand on (station|node) (\S+) \((\w+)\)$/, (m) => `The stockpile spot would overlap ${m[1]} ${m[2]} (${m[3]}); remove it first or pick another spot`],
  [/^(part \d+|the \w+):? would stand on (station|node|part) (\S+)( \(\w+\))?$/, (m, c) => `${what(m[1], c.from)} would stand on ${m[2]} ${m[3]}${m[4] || ''}: remove that first or build elsewhere`],
  [/^(part \d+|the \w+):? would stand on unit (\S+), which is not yours: wait until it moves$/, (m, c) => `${what(m[1], c.from)} would stand on unit ${m[2]}: it is not yours, wait until it moves`],
  [/^(part \d+|the \w+):? would stand on unit (\S+): a ballista never moves$/, (m, c) => `${what(m[1], c.from)} would stand on unit ${m[2]}: a ballista never moves, build elsewhere or dismiss it`],
  [/^(part \d+|the \w+):? would cover the stockpile/, (m, c) => `${what(m[1], c.from)} would block the stockpile spot: keep a radius of ${GAME.pile} around it free (or move the stockpile with set_land_info)`],
  [/^(the \w+) would stand too close to node (\S+) \((\w+)\): keep ([\d.]+) units between$/, (m, c) => `${what(m[1], c.from)} would stand too close to node ${m[2]} (${m[3]}): keep ${m[4]} apart so people can walk between them`],
  [/^too many parts: the land has (\d+) and may have (\d+)$/, (m) => `Too many parts: the land has ${m[1]} and the limit is ${m[2]}`],
  [/^so much stands there already|^this order has \d+ fuel|^these parts stand on too much ground|^the units of .* lands? are near|there is no fuel to look at them all/, NOT_NOW],
  [/^the ground of parts that are gone is still being cleared|^what rested on parts that are gone is still being settled/, 'What fell or was removed is still being cleared away: try again in a few seconds'],
  [/^part (\S+) does not stand at place \d+ of your land$|^part (\S+) is not on your land$/, (m) => `Part "${m[1] || m[2]}" is not on your land`],
  [/^the land has (\d+) (\w+) already, the most it may$/, (m) => `Your land already has ${m[1]} ${m[2]} (the most it may have)`],
  [/^the land has (\d+) nodes already/, (m) => `Your land already has ${m[1]} nodes (the most it may have); remove one first`],
  [/^no such station on your land$/, 'That station is not on your land'],
  [/^no such node on your land$/, 'That node is not on your land'],
  [/^the land needs water: build another well before this one goes$/, 'Your land needs a water source: build another well before you remove this one; the land has no pond'],
  [/^the land needs water: build a well before the pond goes$/, 'Your land needs a water source: build a well (build_station type "well") before you remove the pond'],
  [/^so large a land could not go on|^this land has had as many units and plants as it can number$/, 'Your land is as large as the World can keep: remove something first'],
  [/^no free housing: (\d+) settlers for (\d+) places/, (m) => `No free housing: ${m[1]} settlers for ${m[2]} places. Build a bed (cost ${bagText(RULES.STATIONS.bed.cost)}) to house one more`],
  [/^that spot is blocked: pick a free one$/, 'That spot is blocked; pick a free spot'],
  [/^no free ground near$/, 'There is no free ground near the stockpile for a new unit: clear some first'],
  [/^the land was raided or struck: its stockpile stays for (-?\d+) ticks more$/, (m) => `Your land was attacked or raided: the stockpile cannot be moved for ${S(m[1])} s more`],
  [/^the stockpile stays while settlers of others are .*\(unit (\S+)\)$/, (m) => `The stockpile cannot be moved while foreign units are on or within ${GAME.defence.near} of your land (unit ${m[1]})`],
  [/^the stockpile was moved (\d+) ticks ago: wait (\d+) more$/, (m) => `The stockpile was moved ${Math.floor(Number(m[1]) / GAME.hz)} s ago: wait ${S(m[2])} s before moving it again`],
  [/^the stockpile would be blocked by part ([^\s:]+)/, (m) => `The stockpile spot would be blocked by part ${m[1]}; keep a radius of ${GAME.pile} free`],
  // names
  [/^Names change once in (\d+) blocks; yours again at block (\d+)\.$/, (m, c) => `Your land's name, description and colour and your own name change once in ${m[1]} s: try again in ${Math.max(1, Number(m[2]) - c.height)} s`],
  [/^Invalid name\.$/, 'Invalid name.'],
  [/^(name|description) is too long \((\d+) chars, max (\d+)\)$|^name must not be empty$|^color must be a colour like "#ff8800" \(got ".*"\)$/s, (m) => m[0]],
  // blueprints
  [/^you can keep at most (\d+) blueprints/, (m) => `You can keep at most ${m[1]} blueprints, with those you bought`],
  [/^your collection of blueprints is full/, 'Your blueprint collection is full'],
  [/^you would store (\d+) parts of blueprints, and may (\d+)/, (m) => `You would store ${m[1]} blueprint parts (max ${m[2]}, counting blueprints in open offers); cancel offers first`],
  [/^blueprint (\S+) is not in your collection$/, (m) => `Blueprint "${m[1]}" not found in your collection`],
  [/^your land has no parts to save$/, 'Your land has no parts to save'],
  [/^take the blueprints that you bought before/, 'Blueprints you bought before are still on their way to your collection: try again in a few seconds'],
  // trade
  [/^you have (\d+) open offers/, (m) => `You already have ${m[1]} open offers (max ${MARKET.MAX_OFFERS_PER_PLAYER}); cancel one first`],
  [/^not enough goods to (offer that|accept): missing (.*)$/, (m) => `Not enough stock to ${m[1] === 'accept' ? 'accept' : 'escrow'}: missing ${m[2]}`],
  [/^your storage would hold (\d+) and has room for (\d+)/, (m) => `Your storage would overflow (${m[1]}/${m[2]}, beside what your own offers hold); free some space first`],
  [/^the seller has no storage for what you would pay/, 'The seller has no storage space for what you are paying; the trade cannot complete now'],
  [/^there is no such offer/, 'Offer not found (it may have been accepted, cancelled or taken by raiders)'],
  [/^accepted by land \d+$/, 'That offer was accepted just before: the trade is on its way'],
  [/^declined by land \d+$/, 'That offer was declined just before: what you gave is back in your stockpile'],
  [/^the land that offered this was given up$/, 'The land that made this offer was given up: the offer is gone'],
  [/^(back: )?the land it was addressed to was given up$/, 'The land of the player it was addressed to was given up: what you gave is back in your stockpile'],
  [/^you cannot accept your own offer/, 'You cannot accept your own offer; cancel it instead'],
  [/^this offer is addressed to another land$/, 'This offer is directed to another player'],
  [/^only the seller, or whom it is addressed to, can cancel/, 'Only the seller or the addressed player can cancel this offer'],
  [/^nobody holds the plot it is addressed to$/, 'The player it is addressed to holds no land any more'],
  [/^taken by raiders, the rest is back(: they have (.*))?$/, (m) => `Raiders took it at your stockpile before the market had it${m[2] ? ` (${m[2]})` : ''}; the rest is back in your stock`],
  // a claim
  [/^The World is not open yet\.$/, 'The World is still being made: try again in a few seconds.'],
  [/^This key already has a land\.$/, 'You already have a land.'],
  [/^(Y|y)our land was given up in block \d+, after (\d+) blocks/, (m) => `Your land was given up: it had been without you for ${Math.max(1, Math.floor(Number(m[2]) / 60))} min. ${m[1] === 'Y' ? 'What is left of it is being cleared away: claim another one in a minute.' : 'You can claim another one.'}`],
  [/^The World is full \((\d+) lands\)/, (m) => `The World is full (${m[1]} lands): you can watch it and claim when a land is free.`],
  [/^Your claim waits for its lot/, 'Your claim is on its way: your land is drawn within a few seconds.'],
  [/^Another claim waits for its lot|^the claim that waits is on its way$|^no claim waits$/, 'Somebody else is claiming a land just now: try again in a few seconds.'],
  [/^A new land opens every (\d+) blocks; the next at block (\d+)\.$/, (m, c) => `A new land opens every ${m[1] % 60 ? `${m[1]} s` : `${m[1] / 60} minutes`}: the next one in ${Math.max(1, Number(m[2]) - c.height)} s.`],
];
const TOO_MUCH = 'The World could not carry this out just now: try again in a few seconds, or with less at once.', NOT_SO = 'The World could not carry out this order. Look at get_land and try it another way.';

/** A refusal in the player's words. r: {ending, reason, text} of a run (box.js) or of an order's answer (node.listen). */
export function wordsOf(r, { from = 0, height = 0 } = {}) {
  if (r.ending >= 2 && r.ending <= 4) return TOO_MUCH;
  if (r.reason !== undefined && r.reason !== FAILED) return NOT_SO;
  return said(r.text, { from, height }) ?? NOT_SO;
}
/** The reason of a program that ended itself with a text (src/codes.js `failed`). */
const FAILED = 214;
/** A program's text in the player's words, null when the table has none. */
export function said(text, { from = 0, height = 0 } = {}) { for (const [re, to] of WORDS) { const m = re.exec(text); if (m) return typeof to === 'string' ? to : to(m, { from, height }); } return null; }
/** Would the same order be taken a little later, with nothing else done? The land's own work, a fight or the keeper of the market is in its way. */
export const passing = (r) => r.ending !== 0 && (r.ending === 2 || (r.reason === FAILED && /^the orders of this block have used|^the keeper of the market has|is still being (settled|cleared)|^take the blueprints that you bought before|^this order has \d+ fuel|or order again when that is over$/.test(r.text)));
/** Would it be taken with fewer parts? */
export const tooLarge = (r) => r.ending !== 0 && (r.ending === 2 || (r.reason === FAILED && /place fewer|remove fewer|fewer parts|used what they may|too much ground for one order|^this order has \d+ fuel|one order cannot look through/.test(r.text)));
