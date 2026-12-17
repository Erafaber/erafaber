// The game's programs on a chain of nodes (blockchain/game/README.md, "On the chain"): a genesis of chain version 4
// (version 2 with Era version 4: the box searches paths, a program reads its fuel, the decimals) whose seeds are the two programs of game.era (chain.game,
// the tick, and chain.land, whose setup, orders, crafts and weapons are calls of the lands), the version of the tick
// that runs at every block put in force by a vote of all, then a block a run of the rule. Plain ES module, the same in
// Node and in a browser; nothing of the game (sim/) is imported.
//
//   const c = await GameChain.create({crypto, game, setup, people, fuel})   people: the signers (people[0] votes)
//   await c.start()           block 1 the setup, 2 the proposal, 3 the ballot (the rule runs from block 4)
//   await c.order(signer, plot, units, order)   an order of a land, into the next block (craft, equip: the same)
//   await c.block()           the next block on every node: {height, fuel, rules, agree, ms}
import { Node, MemoryStorage } from '../src/node.js';
import { makeGenesis, signOrder, genesisHash, readBlock } from '../src/chain.js';
import { canon } from '../src/canon.js';
import { gameSeed, landSeed, programsOf, GAME_REACH, GAME_NAME, GAME_ERA, LAND_NAME } from './load.js';
/** The version of the chain the game runs on: version 4, the first whose programs may be of Era version 4 (the game's
 * programs read fuel() and use the decimals; version 3 was the first with the box's path search). */
export const GAME_CHAIN_VERSION = 4;

export const GAME_CHAIN = 'erafaber-game-test';
export const CHARTER = 'The charter of the game test chain: approve what is possible in reality.\n';
/** The version of the tick that runs at every block: the same program, one line more (a new id). */
export const everyVersion = (game) => game + '\n// this version runs at every block (a rule of all)\n';
/** The fuel the game's tick needs on a test chain (MEASURE.md): a run's whole budget for the rule. */
export const GAME_FUEL = Object.freeze({ blockFuel: 100000000, ruleFuel: 80000000, ruleShare: 10000000 });

export class GameChain {
  constructor(o) { Object.assign(this, o); }
  static async create({ crypto, game, setup, people, fuel = GAME_FUEL, nodes = 3 }) {
    const author = people[0];
    const { game: tick, land } = programsOf(game);
    const genesis = makeGenesis(GAME_CHAIN, author.pub, [gameSeed(tick), landSeed(land)], { chain: GAME_CHAIN_VERSION, day: 1, charter: CHARTER, ...fuel });
    const list = [await Node.create({ genesis, signer: author, crypto, storage: new MemoryStorage() })];
    for (let i = 1; i < nodes; i++) list.push(await Node.create({ genesis, crypto }));
    return new GameChain({ crypto, game: tick, land, setup, people, genesis, gh: genesisHash(genesis), nodes: list, heads: [] });
  }
  get a() { return this.nodes[0]; }
  async submit(signer, fields) {
    const o = await signOrder(signer, this.gh, await this.a.nextSeq(signer.pub), fields);
    const r = await this.a.submit(o);
    if (!r.ok) throw new Error('the queue refused an order: ' + r.why);
    return r;
  }
  /** A call of chain.land's entry by signer (the setup, a land's order, craft or weapon). */
  call(signer, entry, input) { return this.submit(signer, { kind: 'call', program: 'chain.' + LAND_NAME, entry, input: canon(input) }); }
  order(signer, plot, units, order) { return this.call(signer, 'order', { order, plot, units }); }
  craft(signer, plot, recipe, times) { return this.call(signer, 'craft', { plot, recipe, times }); }
  equip(signer, plot, unit, weapon) { return this.call(signer, 'equip', { plot, unit, weapon }); }
  /** The next block, authored by the first node and run by every other: they must agree. */
  async block() {
    const t0 = performance.now();
    const r = await this.a.author();
    const ms = performance.now() - t0;
    const answers = [];
    for (const n of this.nodes.slice(1)) answers.push(await n.receive(r.text));
    const heads = this.nodes.map((n) => n.head);
    const agree = answers.every((x) => x.ok) && heads.every((h) => h.hash === heads[0].hash && h.state === heads[0].state);
    const b = readBlock(r.text).block;
    this.heads.push(heads[0].hash);
    return { height: r.height, fuel: r.fuel, rules: b.rules || [], receipts: b.receipts, agree, ms, head: heads[0], answers };
  }
  /** Block 1: the setup; 2: the rule's proposal; 3: the ballot that puts it in force at block 4. */
  async start() {
    const p0 = this.people[0];
    await this.call(p0, 'setup', this.setup);
    const b1 = await this.block();
    await this.submit(p0, { kind: 'propose', size: 'rule', name: GAME_NAME, era: GAME_ERA, source: everyVersion(this.game), reach: GAME_REACH, every: true });
    const b2 = await this.block();
    await this.submit(p0, { kind: 'ballot', proposal: 1, choice: 'yes' });
    return [b1, b2];
  }
}
