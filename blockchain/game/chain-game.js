// The game's programs on a chain of nodes (blockchain/game/README.md, "On the chain"): a genesis of chain version 4
// (version 2 with Era version 4: the box searches paths, a program reads its fuel, the decimals) whose seeds are the
// three programs of game.era (chain.game, the rule; chain.region, a group's tick, called by the rule; chain.land, whose
// setup, orders, crafts and weapons are calls of the lands), the version of the rule that runs at every block put in
// force by a vote of all, then a block a run of the rule. Plain ES module, the same in Node and in a browser; nothing
// of the game (sim/) is imported.
//
//   const c = await GameChain.create({crypto, game, setup, people, fuel})   people: the signers (people[0] votes)
//   await c.start()           block 1 the setup (its three steps), 2 the proposal, 3 the ballot (the rule runs from block 4)
//   await c.order(signer, plot, units, order)   an order of a land (points in world coordinates), into the next block
//   await c.block()           the next block on every node: {height, fuel, rules, agree, ms}
//   c.reader()                the first node's state read as the game keeps it (load.js GameReader)
import { Node, MemoryStorage } from '../src/node.js';
import { makeGenesis, signOrder, genesisHash, readBlock } from '../src/chain.js';
import { canon, parseCanon } from '../src/canon.js';
import { gameSeed, regionSeed, landSeed, programsOf, setupSteps, frameOf, GameReader, GAME_REACH, GAME_NAME, GAME_ERA, LAND_NAME } from './load.js';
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
    const p = programsOf(game);
    const genesis = makeGenesis(GAME_CHAIN, author.pub, [gameSeed(p.game), regionSeed(p.region), landSeed(p.land)], { chain: GAME_CHAIN_VERSION, day: 1, charter: CHARTER, ...fuel });
    const list = [await Node.create({ genesis, signer: author, crypto, storage: new MemoryStorage() })];
    for (let i = 1; i < nodes; i++) list.push(await Node.create({ genesis, crypto }));
    return new GameChain({ crypto, game: p.game, land: p.land, setup, fuel, people, genesis, gh: genesisHash(genesis), nodes: list, heads: [] });
  }
  /** The first node. Its read(key) also answers the keys the game kept before it was by region (game/u/<plot> a land's
   * units, game/s/<plot> its stock, game/cfg with t, the last tick every region ended), in world coordinates, for the
   * verification suite's probes written then (scripts/verify/lib/chain-*-probe.mjs); reader() is the way now. */
  get a() {
    const node = this.nodes[0];
    if (!this.legacy) {
      const read = (key) => {
        const m = /^game\/(u|s)\/(\d+)$/.exec(key);
        if (m) {
          const rd = this.reader(), p = Number(m[2]);
          if (m[1] === 's') { const s = rd.stock(p); return s ? canon(s) : undefined; }
          if (!rd.read(`game/${p}/f`) || rd.read(`game/${p}/f`).o === '') return undefined;
          return canon([...rd.units().values()].filter((u) => u.p === p).sort((x, y) => x.n - y.n));
        }
        if (key === 'game/cfg') { const c = node.read(key); return c === undefined ? c : canon({ ...parseCanon(c), t: this.reader().progress()[0] }); }
        return node.read(key);
      };
      this.legacy = new Proxy(node, { get: (t, k) => (k === 'read' ? read : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) });
    }
    return this.legacy;
  }
  /** The first node's state as the game keeps it (its units, stocks, nodes in world coordinates). */
  reader() {
    const node = this.nodes[0];
    return new GameReader((k) => node.read(k), () => parseCanon(node.snapshotText()).pairs);
  }
  async submit(signer, fields) {
    const o = await signOrder(signer, this.gh, await this.a.nextSeq(signer.pub), fields);
    const r = await this.a.submit(o);
    if (!r.ok) throw new Error('the queue refused an order: ' + r.why);
    return r;
  }
  /** A call of chain.land's entry by signer (a step of the setup, a land's order, craft or weapon). */
  call(signer, entry, input) { return this.submit(signer, { kind: 'call', program: 'chain.' + LAND_NAME, entry, input: canon(input) }); }
  order(signer, plot, units, order) {
    if (order.type === 'move' || order.type === 'guard') { const f = frameOf(this.setup.num, plot); order = { ...order, x: order.x - f.x, z: order.z - f.z }; }
    return this.call(signer, 'order', { order, plot, units });
  }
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
  /** Block 1: the setup (the World's own, each region, the seal); 2: the rule's proposal; 3: the ballot that puts it in
   * force at block 4. The rule's share named to the setup is the genesis's. */
  async start() {
    const p0 = this.people[0];
    const { common, regions } = setupSteps(this.setup, this.fuel.ruleShare);
    await this.call(p0, 'setup', common);
    for (const x of regions) await this.call(p0, 'region', x);
    await this.call(p0, 'seal', {});
    const b1 = await this.block();
    await this.submit(p0, { kind: 'propose', size: 'rule', name: GAME_NAME, era: GAME_ERA, source: everyVersion(this.game), reach: GAME_REACH, every: true });
    const b2 = await this.block();
    await this.submit(p0, { kind: 'ballot', proposal: 1, choice: 'yes' });
    return [b1, b2];
  }
}
