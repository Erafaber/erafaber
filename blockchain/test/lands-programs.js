// The lands of blockchain/game on a chain of version 8 (blockchain/CONTRACT.md rows 9c, 9d and 9d2), and what the tests of lands share. Plain ES
// module, the same in Node and in a browser: the World it starts from is given to it (game/situations.mjs reads the game).

import { seed } from '../src/registry.js';
import { hash } from '../src/crypto.js';
import { canon, parseCanon } from '../src/canon.js';
import { BUILD_NAME, BUILD_REACH, CLAIMS, CLAIMS_INBOX, CLAIMS_NAME, CLAIMS_REACH, PLANS_INBOX, OLD_WILD_REACH, MARKET, MARKET_INBOX, MARKET_NAME, MARKET_REACH, PLANS_NAME, PLANS_REACH, WORKS_NAME, WORKS_REACH, Lands, LandsReader, readUnit, tickOf, claimSteps, oldSteps, worldSteps, wildSteps, ERA, WORLD, WORLD_NAME, LANDS_NAME, WILD, WILD_NAME, WORLD_REACH, LAND_REACH, WILD_REACH, LAND_INBOX, WILD_INBOX } from '../game/lands.js';
import { linkBench, LinkBench, rule6 } from './link-programs.js';

/**
 * A land's keys and values as one text, but what names a block (its last turn's, its orders kept, what it spent, how its turns are paced, by when a node has grown, the walks
 * of its last block, the keys it wrote in it) and whether its next turn can be a quiet one: equal texts, one state. Its units as they are at its tick (lands.js readUnit), whenever their needs were written.
 */
export function settled(pairs) {
  const turn = JSON.parse(pairs.find(([k]) => k === 'turn')?.[1] || 'null');
  const text = { turn: (v) => { const { rest, wrote, ...t } = JSON.parse(v); return canon({ ...t, block: 0 }); }, given: (v) => v.replace(/"block":\d+/g, '"block":0'), nodes: (v) => v.replace(/"by":[1-9]\d*/g, '"by":1'), units: (v) => canon(parseCanon(v).map((u) => readUnit(u, tickOf(turn, u)))) };
  return pairs.filter(([k]) => k !== 'spent' && k !== 'pace' && k !== 'track').map(([k, v]) => k + ' ' + (text[k] ? text[k](v) : v)).join('\n');
}
/** The programs as a genesis lists them; without `wild` nobody keeps the nodes of nobody's ground; without `claims` they are texts of before row 12a (lands.js OLD_WILD_REACH). inbox: another than the lands' own, for a test. */
export const landSeeds = ({ land, world, claims = null, wild = null, build = null, works = null, market = null, plans = null }, inbox = LAND_INBOX) => [seed(LANDS_NAME, land, LAND_REACH, ERA, { copies: true, inbox }), seed(WORLD_NAME, world, WORLD_REACH, ERA),
  ...(claims === null ? [] : [seed(CLAIMS_NAME, claims, CLAIMS_REACH, ERA, inbox.from ? { every: true, inbox: CLAIMS_INBOX } : { inbox: openTo(CLAIMS_INBOX) })]), ...(wild === null ? [] : [seed(WILD_NAME, wild, claims === null ? OLD_WILD_REACH : WILD_REACH, ERA, { inbox: inbox.from ? WILD_INBOX : openTo(WILD_INBOX) })]),
  ...(build === null ? [] : [seed(BUILD_NAME, build, BUILD_REACH, ERA)]), ...(works === null ? [] : [seed(WORKS_NAME, works, WORKS_REACH, ERA)]),
  ...(market === null ? [] : [seed(MARKET_NAME, market, MARKET_REACH, ERA, { inbox: inbox.from ? MARKET_INBOX : openTo(MARKET_INBOX) })]), ...(plans === null ? [] : [seed(PLANS_NAME, plans, PLANS_REACH, ERA, { copies: true, inbox: inbox.from ? PLANS_INBOX : openTo(PLANS_INBOX) })])];
/** The lands' inbox as chain version 7 can say it: whoever sends has a place in it (and no lot is drawn: no land can be claimed there). */
export const OPEN_INBOX = openTo(LAND_INBOX);
function openTo({ from, draw, ...rest }) { return Object.freeze(rest); }
/** A vote's proposal of another text for every land. */
export const newLand = (source) => rule6({ name: LANDS_NAME, source, reach: LAND_REACH, copies: true, inbox: LAND_INBOX });

/** Nodes of a chain whose genesis holds chain.world and chain.land; the plots of `input` that have an owner belong to p0, p1, ..., in order. */
export class LandsBench extends LinkBench {
  setInput(input) {
    this.input = input;
    this.plots = input.owners.map((o, p) => (o === '' ? -1 : p)).filter((p) => p >= 0);
    this.reader = new LandsReader(input.num, (k) => this.a.read(k), new Map(this.plots.map((p, i) => [p, this.pub(i)])));
  }
  /** The participant (its number) of a plot, and its land's name. */
  of(plot) { return this.plots.indexOf(plot); }
  name(plot) { return this.reader.name(plot); }
  ask(plot, entry, x, i = this.of(plot)) { return this.call(i, this.name(plot), entry, x); }
  /** The turns of these lands asked, each by its participant. */
  async turns(plots = this.plots, x = {}) { for (const p of plots) await this.ask(p, 'turn', x); }
  /** The World made by p_maker's orders, as many blocks as its calls take, and every land begun in the block after. */
  async make(maker, ticks = 10) {
    const opts = { lands: this.lands || {}, names: this.names || {}, owner: (p) => this.pub(this.of(p)), ticks }, out = [], all = async () => { while (this.a.queueLength > 0) out.push(await this.block()); };
    for (const [entry, x] of this.old ? oldSteps(this.input, opts) : worldSteps(this.input, opts)) await this.call(maker, WORLD, entry, x);
    // the lands in a later block: chain.claims reads what chain.world holds as the last block left it
    if (!this.old) { await all(); for (const [entry, x] of claimSteps(this.input, opts)) await this.call(maker, CLAIMS, entry, x); }
    if (this.wild) for (const [entry, x] of wildSteps(this.input, { ticks })) await this.call(maker, WILD, entry, x);
    await all();
    await this.turns();
    out.push(await this.block());
    return out;
  }
  pairs(plot) { const n = this.name(plot) + '/'; return JSON.parse(this.a.snapshotText()).pairs.filter(([k]) => k.startsWith(n)).map(([k, v]) => [k.slice(n.length), v]).sort((a, b) => (a[0] < b[0] ? -1 : 1)); }
  /** A land's own count of ticks. */
  tick(plot) { return this.reader.own(plot, 'turn').t; }
}
/** opts: linkBench's; inbox: landSeeds'. */
export async function landsBench(crypto, { texts, input, name = 'erafaber-lands-test', people = 25, seeds = [], inbox = LAND_INBOX, ...opts }) {
  const B = await linkBench(crypto, { name, people, seeds: [...landSeeds(texts, inbox), ...seeds], chain: 8, bench: LandsBench, ...opts });
  B.setInput(input);
  B.wild = texts.wild !== undefined; B.old = texts.claims === undefined;
  return B;
}

/**
 * The recorded scenario of row 9c: 24 lands of 24 participants on three nodes. p24 makes the World; every land begins; each sends its three
 * settlers to a tree, a rock and a bush (given.orders); then every participant asks for its land's turn of ten ticks, a block after another,
 * but the lands of `silent` for some blocks: they stand still and go on. Some orders, crafts and a refused stranger on the way. At the end
 * every land holds, key by key, what the same land run alone in the box holds after as many turns. A node that replays every block and one from a
 * snapshot reach the same head. on: landsBench's opts (another version of the chain, another inbox).
 */
export async function landsScenario(crypto, { texts, given, blocks = 30, on = {} }) {
  const B = await landsBench(crypto, { texts, input: given.setup, ...on }), a = B.a, box = new Lands(texts), SILENT = { from: 8, to: 14, lands: [3, 8, 20] };
  B.check('the box makes the same World', box.setup(given.setup, { ticks: 10 }).ending, 0);
  const made = await B.make(24);
  B.check('the World is made and every land begun', made.flatMap((b) => b.reasons).filter((r) => r !== 0), []);
  const both = async (plot, entry, x) => { await B.ask(plot, entry, x); return box.call(box.name(plot), entry, x, box.owners.get(plot)); };
  for (const o of given.orders) await both(o.plot, 'order', { units: o.units, order: o.order });
  let b = await B.block(), snapshot = null, half = null;
  B.check('the orders are taken', b.reasons.filter((r) => r !== 0), []);
  for (let n = 1; n <= blocks; n++) {
    const quiet = n >= SILENT.from && n < SILENT.to ? SILENT.lands : [], was = quiet.map((p) => B.tick(p));
    box.height++;
    // a stranger asks first; land 13 crafts before its turn, land 14 sends its settlers home before its own and out again after
    if (n % 5 === 0) await B.ask(13, 'turn', {}, 24);
    if (n === 10) { await both(13, 'craft', { recipe: 'stone_tools', times: 1 }); await both(14, 'order', { units: B.reader.own(14, 'units').map((u) => u.id), order: { type: 'home' } }); }
    for (const p of B.plots) if (!quiet.includes(p)) await both(p, 'turn', {});
    if (n === 12) await both(14, 'order', { units: [B.reader.own(14, 'units')[0].id], order: { type: 'move', x: 130000, z: 130000 } });
    b = await B.block();
    B.check(`block ${b.height}: every turn asked is taken but the stranger's`, [b.reasons.filter((r) => r !== 0).length, b.reasons.length >= 21], [n % 5 === 0 ? 1 : 0, true]);
    if (quiet.length) B.check(`block ${b.height}: a land nobody woke stands still`, quiet.map((p) => B.tick(p)), was);
    if (n === blocks >> 1) { snapshot = a.snapshotText(); half = b.height; }
  }
  for (const p of B.plots) {
    B.check(`land ${p}: its ticks are ten for each turn it had`, B.tick(p), given.setup.tick + 10 * (SILENT.lands.includes(p) ? blocks - (SILENT.to - SILENT.from) : blocks));
    B.check(`land ${p}: the chain holds what the box holds`, hash(settled(B.pairs(p))), hash(settled(box.pairs(p))));
  }
  await lateNodes(crypto, B, snapshot, half);
  return { head: a.head, checks: B.checks, heads: B.heads, bench: B };
}
/** A node that replays every block of a bench, and one from its snapshot of block `half`, reach the bench's head. */
export async function lateNodes(crypto, B, snapshot, half) {
  const { Node, MemoryStorage } = await import('../src/node.js'), a = B.a;
  const texts2 = []; for (let h = 1; h <= a.head.height; h++) texts2.push(await a.blockText(h));
  const storage = new MemoryStorage(); await storage.put('snapshot', snapshot);
  for (const [what, n, from] of [['a node that replays every block', await Node.create({ genesis: B.genesis, crypto }), 0], ['a node from a snapshot', await Node.load({ genesis: B.genesis, crypto, storage }), half]]) {
    let why = 'ok';
    for (const t of texts2.slice(from)) { const r = await n.receive(t); if (!r.ok) { why = r.why + ' ' + (r.text || ''); break; } }
    B.check(what + ' reaches the same head', [why, n.head.hash, n.head.state], ['ok', a.head.hash, a.head.state]);
  }
}

/**
 * The recorded scenario of row 9d: the situation `busy`, 24 lands that raid, attack, guard and walk all at once, on a chain with its own budgets.
 * given.orders: [{tick, plot, units, order}], each given in the block of its tick. The participants of the lands `silent` are away for some blocks and a foe
 * asks for their turns instead, where the chain shows a fight. The same lands are run in the box beside it (game/lands.js Lands): the same
 * answers, the same messages applied, the same state of every land. turned: how many of the orders of a block go before which, 0 as they come, or a number
 * that puts the participants in another order each block; count: the nodes; each(bench, box, block): what a test looks at after every block; on: as above.
 */
export async function warScenario(crypto, { texts, given, blocks = 30, turned = 0, count = 3, each = null, late = true, on = {} }) {
  const B = await landsBench(crypto, { texts, input: given.setup, name: 'erafaber-lands-war', count, ...on }), a = B.a, box = new Lands(texts), SILENT = { from: 9, to: 15, lands: [1, 7, 18] };
  // of the same participants: of two asks said in one block for the same goods, the one of the lower name is applied first
  B.check('the box makes the same World', box.setup(given.setup, { ticks: 10, owner: (p) => B.pub(B.of(p)) }).ending, 0);
  const made = await B.make(24);
  B.check('the World is made and every land begun', made.flatMap((b) => b.reasons).filter((r) => r !== 0), []);
  box.begunAt(a.head.height);
  let snapshot = null, half = null, said = 0, foes = 0;
  for (let n = 1; n <= blocks; n++) {
    const quiet = n >= SILENT.from && n < SILENT.to ? SILENT.lands : [], asks = [];
    for (const p of B.plots) {
      for (const o of given.orders.filter((x) => x.plot === p && Math.floor(x.tick / 10) === n - 1)) asks.push([p, p, 'order', { units: o.units, order: box.localOrder(p, o.order) }]);
      if (!quiet.includes(p)) asks.push([p, p, 'turn', {}]);
    }
    for (const p of quiet) asks.push([p, B.plots.find((q) => q !== p && (box.own(q, 'out') || { units: [] }).units.length > 0 && Math.abs((q % 5) - (p % 5)) + Math.abs(Math.floor(q / 5) - Math.floor(p / 5)) === 1) ?? p + 1, 'turn', {}]);
    // whose orders come first: a participant's own stay in the order it gave them
    const place = (p) => (turned ? (p * 7 + n * turned) % 25 : 0);
    asks.sort((x, y) => place(x[1]) - place(y[1]));
    box.block();
    said += box.applied.length;
    const ends = new Map();
    for (const [p, who, entry, x] of asks) {
      await B.ask(p, entry, x, B.of(who));
      const r = box.call(box.name(p), entry, x, box.owners.get(who), p === who ? undefined : 125000);
      ends.set([B.pub(B.of(who)), B.name(p), entry, JSON.stringify(x.units || 0)].join(' '), r.ending === 0);
      if (p !== who && r.ending === 0) foes++;
    }
    const b = await B.block();
    const wrong = b.block.orders.filter((o, i) => ends.get([o.signer, o.program, o.entry, JSON.stringify(JSON.parse(o.input).units || 0)].join(' ')) !== (b.reasons[i] === 0)).map((o) => o.program + ' ' + o.entry);
    B.check(`block ${b.height}: every order is answered as in the box`, [b.height, b.reasons.length, wrong], [box.height, asks.length, []]);
    if (n % 10 === 0) for (const p of B.plots) B.check(`block ${b.height}: land ${p}: the chain holds what the box holds`, hash(settled(B.pairs(p))), hash(settled(box.pairs(p))));
    if (each) await each(B, box, b);
    if (n === blocks >> 1) { snapshot = a.snapshotText(); half = b.height; }
  }
  if (late) await lateNodes(crypto, B, snapshot, half);
  return { head: a.head, checks: B.checks, heads: B.heads, bench: B, box, said, foes };
}
/** What lands-record.mjs and the measurement compare: {height, hash, state, heads, checks, failed}. scenario: landsScenario or warScenario. */
export async function landsSummary(crypto, x, scenario = landsScenario) {
  const r = await scenario(crypto, x);
  return { height: r.head.height, hash: r.head.hash, state: r.head.state, heads: hash(r.heads.join('\n')), checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => `${c.what}: ${JSON.stringify(c.got)} for ${JSON.stringify(c.want)}`.slice(0, 400)) };
}
