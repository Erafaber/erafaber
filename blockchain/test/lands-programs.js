// The lands of blockchain/game on a chain of version 7 (blockchain/CONTRACT.md row 9c), and what the tests of lands share. Plain ES
// module, the same in Node and in a browser: the World it starts from is given to it (game/situations.mjs reads the game).

import { seed } from '../src/registry.js';
import { hash } from '../src/crypto.js';
import { Lands, LandsReader, worldSteps, ERA, WORLD, WORLD_NAME, LANDS_NAME, WORLD_REACH, LAND_REACH } from '../game/lands.js';
import { linkBench, LinkBench, rule6 } from './link-programs.js';

/** A land's keys and values as one text, but what names a block (its last turn's, its orders kept, what it spent): equal texts, one state. */
export function settled(pairs) {
  return pairs.filter(([k]) => k !== 'spent').map(([k, v]) => k + ' ' + (k === 'turn' || k === 'given' ? v.replace(/"block":\d+/g, '"block":0') : v)).join('\n');
}
/** The two programs as a genesis lists them. */
export const landSeeds = ({ land, world }) => [seed(LANDS_NAME, land, LAND_REACH, ERA, { copies: true }), seed(WORLD_NAME, world, WORLD_REACH, ERA)];
/** A vote's proposal of another text for every land. */
export const newLand = (source) => rule6({ name: LANDS_NAME, source, reach: LAND_REACH, copies: true });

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
    for (const [entry, x] of worldSteps(this.input, { owner: (p) => this.pub(this.of(p)), ticks })) await this.call(maker, WORLD, entry, x);
    const out = [];
    while (this.a.queueLength > 0) out.push(await this.block());
    await this.turns();
    out.push(await this.block());
    return out;
  }
  pairs(plot) { const n = this.name(plot) + '/'; return JSON.parse(this.a.snapshotText()).pairs.filter(([k]) => k.startsWith(n)).map(([k, v]) => [k.slice(n.length), v]).sort((a, b) => (a[0] < b[0] ? -1 : 1)); }
  /** A land's own count of ticks. */
  tick(plot) { return this.reader.own(plot, 'turn').t; }
}
export async function landsBench(crypto, { texts, input, name = 'erafaber-lands-test', people = 25, seeds = [], ...opts }) {
  const B = await linkBench(crypto, { name, people, seeds: [...landSeeds(texts), ...seeds], chain: 7, bench: LandsBench, ...opts });
  B.setInput(input);
  return B;
}

/**
 * The recorded scenario of row 9c: 24 lands of 24 participants on three nodes. p24 makes the World; every land begins; each sends its three
 * settlers to a tree, a rock and a bush (given.orders); then every participant asks for its land's turn of ten ticks, a block after another,
 * but the lands of `silent` for some blocks: they stand still and go on. Some orders, crafts and a refused stranger on the way. At the end
 * every land holds, key by key, what the same land run alone in the box holds after as many turns. A node that replays every block and one from a
 * snapshot reach the same head.
 */
export async function landsScenario(crypto, { texts, given, blocks = 30 }) {
  const B = await landsBench(crypto, { texts, input: given.setup }), a = B.a, box = new Lands(texts), SILENT = { from: 8, to: 14, lands: [3, 8, 20] };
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
  const { Node, MemoryStorage } = await import('../src/node.js');
  const texts2 = []; for (let h = 1; h <= a.head.height; h++) texts2.push(await a.blockText(h));
  const storage = new MemoryStorage(); await storage.put('snapshot', snapshot);
  for (const [what, n, from] of [['a node that replays every block', await Node.create({ genesis: B.genesis, crypto }), 0], ['a node from a snapshot', await Node.load({ genesis: B.genesis, crypto, storage }), half]]) {
    let why = 'ok';
    for (const t of texts2.slice(from)) { const r = await n.receive(t); if (!r.ok) { why = r.why + ' ' + (r.text || ''); break; } }
    B.check(what + ' reaches the same head', [why, n.head.hash, n.head.state], ['ok', a.head.hash, a.head.state]);
  }
  return { head: a.head, checks: B.checks, heads: B.heads, bench: B };
}
/** What lands-record.mjs and the measurement compare: {height, hash, state, heads, checks, failed}. */
export async function landsSummary(crypto, x) {
  const r = await landsScenario(crypto, x);
  return { height: r.head.height, hash: r.head.hash, state: r.head.state, heads: hash(r.heads.join('\n')), checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => `${c.what}: ${JSON.stringify(c.got)} for ${JSON.stringify(c.want)}`.slice(0, 400)) };
}
