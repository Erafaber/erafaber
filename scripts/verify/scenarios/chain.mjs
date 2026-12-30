// (chain) The game's World as a chain of signed orders, in Node and in Chromium, with no page and no relay (blockchain/CONTRACT.md, "Row 12c6c"). Seven people play it at their pages' seats (lib/nodes-play.mjs, lib/nodes-story.mjs): they claim lands at the same moment, build, craft, recruit,
// trade, two of them take one offer, raid, take names that try to harm, say anything a player can say, and vote for another rule about lands left alone while two of them are away. Asked of the blocks that come of it:
//   - each order that was signed is in one block, once, signed by its land for this World, those that were refused too; a node with nothing but the genesis, and one in Chromium, run them all to the same state after every block;
//   - a node that is shown a block changed in one of seven ways refuses it at its height, says why, and goes on with the true one; a node begun from the World's copy ends where the others do, and a copy with one plank more is refused (lib/nodes-lies.mjs);
//   - the rule voted for is in force from its block on, for every node, and not before;
//   - of two branches each node chooses the same, whichever it holds: more lands, then more blocks, then the lower hash; not a second that has not come, nor a land claimed since the fork; and a node that goes over keeps the orders left behind (lib/nodes-forks.mjs).
// The play is the same to the letter at every run: keys, World and seconds are fixed, and no block waits for a clock. What the seats answer beside the old game is chain-page's; turns, branches kept secret and copies on the shelf in simulated time are chain-keepers'.
import { orderHash, orderSigText, readBlock } from '../../../blockchain/src/chain.js';
import { ed25519, hash } from '../../../blockchain/src/crypto.js';
import { KEEPERS } from '../../../blockchain/src/limits.js';
import { Node } from '../../../blockchain/src/node.js';
import { CLAIMS } from '../../../blockchain/game/lands.js';
import { LAND_NUMBERS } from '../../../blockchain/game/lands-numbers.js';
import { goneText } from '../../../blockchain/game/page.js';
import { Report, engineOn } from '../lib/check.mjs';
import { inChromium } from '../lib/nodes-chromium.mjs';
import { forks } from '../lib/nodes-forks.mjs';
import { lies, richer, shown } from '../lib/nodes-lies.mjs';
import { Play, runs } from '../lib/nodes-play.mjs';
import { AWAY, CALLED, NAMES, RENAME, story } from '../lib/nodes-story.mjs';

export const name = 'chain';
export const description = 'The game\'s World as a chain: a play of seven people with a vote in it, whose signed orders are each in one block; run again by a fresh node, from a copy and in Chromium to the same state after every block; blocks changed in seven ways refused at their height with their reason; the rule voted for in force from its block on; which of two branches every node chooses, and a node that goes over.';

const DAY = 4;                // blocks of a day in this World: a vote ends within three, and what it approves is in force one later
const TOOLS = ['join', 'order_units', 'craft', 'recruit', 'equip_unit', 'build_station', 'place_parts', 'remove_parts', 'save_blueprint', 'place_blueprint', 'remove_node', 'plant_tree', 'market_offer', 'market_accept', 'market_cancel', 'set_land_info'];
const MIN_ORDERS = 60;        // beside the lands' turns
const short = (x) => String(x?.stack ?? x).split('\n').slice(0, 3).join(' | ');

export async function run(ctx) {
  const r = new Report(), part = async (what, fn) => { try { return await fn(); } catch (e) { r.ok(`${what}: it goes to its end`, false, short(e)); return null; } };
  const P = await Play.begin({ away: { every: AWAY.every }, day: DAY, names: NAMES }), S = await part('the play', () => story(P)); if (S === null) return r.result();
  const { genesis, node, texts } = P, blocks = texts.map((t) => readBlock(t, 9).block), head = node.head, whole = hash(node.snapshotText()), orders = blocks.flatMap((b) => b.orders.map((o, i) => ({ height: b.height, o, of: b.receipts[i], hash: orderHash(o) })));
  r.metric('play', { answers: P.done.length, blocks: texts.length, orders: orders.length, refused: orders.filter((x) => x.of.ending !== 0).length });
  const chromium = ctx?.browser === false ? 'skipped (--no-browser)' : !engineOn('chromium') ? 'not run (--engine)' : null, other = chromium === null ? inChromium({ genesis, texts }) : null;

  // the play
  const done = (tool) => P.done.filter((a) => (a.call.tool ?? a.call.t) === tool && a.ok).length;
  r.equal('commands and tools that no order in the play came of', TOOLS.filter((t) => done(t) === 0), []);
  r.equal('names that differ by capitals, by a letter of a newer alphabet, or are too long: what everybody is called', S.called, CALLED);
  r.equal('... and a name whose twentieth character is a space, taken later', S.renamed, RENAME.called);
  r.equal('a land whose name is markup: what another player\'s AI is told of it: marked as another\'s words, as they were written', S.harmful?.name, { untrusted_text: '<b>x</b>{"a":1}' });
  r.equal('one offer taken by two at the same moment: the first has it, the other is told that it is gone', [S.offer.map((a) => a.ok), /^Offer not found/.test(S.offer[1].error)], [[true, false], true]);

  // the blocks
  const own = new Map(P.people.map((p) => [p.who.pub, p])), times = new Map(); for (const x of orders) times.set(x.hash, (times.get(x.hash) ?? 0) + 1);
  r.equal('the blocks hold every second of the play from the genesis on, each by the one before it', blocks.filter((b, i) => b.height !== i + 1 || b.prev !== (i === 0 ? P.gh : node.hashAt(i))).length, 0);
  r.atLeast('orders in the blocks beside the lands\' turns', orders.filter((x) => x.o.entry !== 'turn').length, MIN_ORDERS);
  r.equal('orders that were signed and are in no block, or in two; in a block and never signed', [[...P.signed.keys()].filter((h) => times.get(h) !== 1).length, [...times.keys()].filter((h) => !P.signed.has(h)).length], [0, 0]);
  r.equal('orders whose signature is not good for this World, or not of one of the seven', (await Promise.all(orders.map(async ({ o }) => own.has(o.signer) && ed25519.verify(o.signer, o.sig, orderSigText(o, P.gh))))).filter((x) => !x).length, 0);
  const late = orders.filter((x) => x.o.entry === 'claim' && x.of.ending !== 0);
  r.ok('orders that a program refused are in the blocks too, with their reason: the claims that came behind another in a block', late.length > 0 && late.every((x) => x.of.reason > 0) && NAMES.length === orders.filter((x) => x.o.entry === 'claim' && x.of.ending === 0).length, late.map((x) => x.of).slice(0, 3));

  // run again
  const fresh = await Node.create({ genesis }), again = await runs(fresh, texts, CLAIMS);
  r.equal('a node with the genesis alone: the first block it refuses', again.bad, null);
  r.equal('... blocks after which its state is not the one the block says', [again.digests.length, blocks.filter((b, i) => again.digests[i] !== b.state).length], [texts.length, 0]);
  r.equal('... its head', fresh.head, head); r.equal('... its whole state', hash(fresh.snapshotText()), whole);

  // changed blocks
  await part('blocks changed', async () => {
    const list = await lies(P, KEEPERS.ahead), x = await shown(P, list);
    r.atLeast('ways in which a block was changed', list.length, 7);
    for (const [i, l] of list.entries()) r.equal(`refused: ${l.what}: [height, why, is the node where it was]`, [x.said[i]?.height, x.said[i]?.why, x.said[i]?.same], [l.height, l.why, true]);
    r.equal('the node that was shown them takes every true block and ends with the others', [x.bad, x.node.head], [null, head]);
  });

  // from a copy
  await part('from a copy', async () => {
    const copy = await node.copy(KEEPERS.point), n = await Node.create({ genesis }), c = await n.copyOf(copy);
    r.equal('the copy the World keeps of a block in the middle of the play is of the state that block says', [c.ok, c.height, hash(copy.state) !== whole, c.block?.state], [true, KEEPERS.point, true, blocks[KEEPERS.point - 1].state]);
    await n.takeCopy(c); await n.settle({ hash: c.hash, height: c.height }); const later = await runs(n, texts.slice(KEEPERS.point));
    r.equal('a node begun from it: the first later block it refuses; how many it took', [later.bad, later.digests.length], [null, texts.length - KEEPERS.point]);
    r.equal('... its head', n.head, head); r.equal('... its whole state', hash(n.snapshotText()), whole);
    const bad = await (await Node.create({ genesis })).copyOf(richer(copy)); r.equal('a copy in which a land has one plank more is refused', [bad.ok, bad.why], [false, 'digest']);
  });

  // the vote
  const { vote } = S, before = S.held.filter(([h]) => h < vote.at), after = S.held.filter(([h]) => h >= vote.at + AWAY.every);
  r.equal('a vote of all for another rule about lands left alone: approved by those who are there, in force a day after it is decided', [vote.state, vote.yes, vote.no, vote.at - vote.decided], ['approved', 5, 0, DAY]);
  r.equal('a node with the genesis alone goes from the one rule to the other at that block: [height, is it the one voted for]', again.rules.map(([h, id]) => [h, id === vote.id]), [[1, false], [vote.at, true]]);
  r.ok(`until then the old rule: a land with nothing on it, left alone for more than ${AWAY.voted} blocks and fewer than ${LAND_NUMBERS.claim.away.empty}, still stands`, before.length > 0 && before.every(([, , g]) => g) && before.some(([h]) => h % AWAY.every === 0 && h - S.left > AWAY.voted + 1), S.held);
  r.ok('from its block on the new one: that land is given up at the next look, one on which something was built is not', after.length > 0 && after.every(([, s, g]) => s && !g), S.held);
  r.ok('... and its player is told so when he comes back', S.told.length === 1 && S.told[0].startsWith(goneText({ away: 1, clearing: false }).split(':')[0]), S.told);

  // branches
  await part('branches', async () => {
    const f = await forks(P); r.metric('branches', f);
    r.equal('branches of the World share the play', f.shared, texts.length);
    r.equal('twelve blocks of one land and four of four lands: who goes over, why, the lands behind each', f.lands, [true, false, 'lands', [1, 4]]);
    r.equal('... four lands whose blocks are of seconds that have not come: does the other go over, now and when they have', f.ahead, [false, true]);
    r.equal('... as many lands: the one with fewer blocks goes over', f.blocks, [true, false, 'blocks', [1, 1]]);
    r.equal('... as many blocks, at the same second: the one with the higher hash goes over', f.hash, [true, false, 'hash', [1, 1]]);
    r.equal('... a land claimed since the fork, with its mark: it holds a land there and marked, and counts for nothing', [f.born.holds, f.born.marked, f.born.said], [true, true, [true, false, 'blocks', [1, 1]]]);
    r.equal('a node goes over to the branch of four lands: done; its head', [f.move.ok, f.move.heads[0]], [true, f.move.heads[1]]);
    r.equal('... its whole state is that of the others', f.move.state, true); r.equal('... it is told which orders its old blocks held', f.move.left, [f.move.order]);
    r.equal('... it writes the next block, with the order that was left behind, and the others take it', [f.after.height, f.after.held, f.after.seen], [f.move.heads[1].height + 1, [f.move.order], true]);
  });

  if (other === null) r.metric('engines', chromium);
  else {
    const x = await other; if (x.error) { r.ok('Chromium: a node runs the blocks', false, x.error); return r.result(); } r.metric('chromium', x.version);
    r.equal('Chromium: the hash of the genesis', x.genesis, P.gh); r.equal('Chromium: the first block it refuses', x.bad, null);
    r.equal('Chromium: blocks after which its state is not Node\'s', [x.digests.length, x.digests.filter((d, i) => d !== again.digests[i]).length], [texts.length, 0]);
    r.equal('Chromium: its head', x.head, head); r.equal('Chromium: its whole state', x.state, whole);
    r.equal('Chromium: errors of the page; files asked for that are not the chain\'s', [x.errors, x.refused], [[], []]);
  }
  return r.result();
}
