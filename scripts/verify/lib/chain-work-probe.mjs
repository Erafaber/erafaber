// A short working day of delivery `chain-game-work` (blockchain/game/README.md: gathering, hauling, eating, crafting)
// on a chain of two nodes, shared by scenarios/chain-game.mjs (Node) and lib/chain-game-worker.mjs (a worker of
// Chromium). Node builds everything from the old game's recordings (blockchain/test/tape.js), which are the reference too; here only the
// Era programs run: a genesis of chain version 4 seeding game.era's three programs, the setup in block 1 (the World's
// own, a region at a time, the seal), the rule put in force by a vote of all, then the recorded orders (unit orders,
// crafts, weapons), each signed by its land's key, and a block a run of the rule (`work.n` ticks a block). The state is
// read through a GameReader of the node (the regions' keys, in world coordinates). Imports nothing: the modules are
// passed in.
//
//   workProbe({GameChain, GameReader, parseCanon, ed25519, hash, game, setup, work, lands, landSeed}) -> the return
//   work: {ticks, n, orders: [{tick, plot, units?, order?, craft?, equip?}], snapTicks: [tick], foreign: {by, plot, recipe}}
import { readerOf, digestsOf } from './chain-game-probe.mjs';

/** A health or need of the programs as the number it stands for ([m, k], load.js doubleOf), exact. */
const dbl = (d) => (Array.isArray(d) ? (d[0] === 0 ? 0 : d[0] * 2 ** -d[1]) : d);
const clean = (bag) => Object.fromEntries(Object.entries(bag || {}).filter(([, v]) => v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)));

export async function workProbe({ GameChain, GameReader, parseCanon, ed25519, hash, game, setup, work, lands, landSeed }) {
  const t0 = performance.now();
  const keys = new Map();
  for (const p of lands) keys.set(p, await ed25519.signer(hash(landSeed(p))));
  const ownersMatch = lands.every((p) => setup.owners[p] === '' || setup.owners[p] === keys.get(p).pub);
  const c = await GameChain.create({ crypto: ed25519, game, setup, people: [keys.get(lands[0]), keys.get(lands[1])], nodes: 2 });
  const [b1, b2] = await c.start();
  const n = work.n;
  const byBlock = new Map();   // the block that runs ticks up to T takes the orders of ticks in (T - n, T]
  for (const o of work.orders) { const T = Math.ceil(o.tick / n) * n; if (!byBlock.has(T)) byBlock.set(T, []); byBlock.get(T).push(o); }
  const give = async (o) => {
    const k = keys.get(o.plot);
    if (o.craft) return c.craft(k, o.plot, o.craft.recipe, o.craft.times);
    if (o.equip) return c.equip(k, o.plot, o.equip.unit, o.equip.weapon);
    return c.order(k, o.plot, o.units, o.order);
  };
  const receipts = [];   // [tick, kind, ending, reason] of every recorded order, in order
  const kindOf = (o) => (o.craft ? 'craft' : o.equip ? 'equip' : 'order');
  for (const o of byBlock.get(0) || []) await give(o);
  // another land's key crafting from work.foreign.plot's stock: refused by the program
  const f = work.foreign;
  await c.craft(keys.get(f.by), f.plot, f.recipe, 1);
  const b3 = await c.block();
  (byBlock.get(0) || []).forEach((o, i) => receipts.push([o.tick, kindOf(o), b3.receipts[1 + i].ending, b3.receipts[1 + i].reason]));
  const foreign = [b3.receipts.at(-1).ending, b3.receipts.at(-1).reason];
  const ballot = [b3.receipts[0].ending, b3.receipts[0].reason];
  const snapTicks = new Set(work.snapTicks);
  const snaps = [];
  const look = (tick) => {
    const rd = readerOf(GameReader, c.nodes[0], parseCanon), stock = {}, units = [];
    for (const p of lands) { const s = rd.stock(p); stock[p] = s ? clean(s.s) : {}; }
    for (const u of rd.units().values()) if (dbl(u.hp) > 0) units.push([u.id, u.x, u.z, dbl(u.hp), u.nd.map(dbl), clean(u.cy), u.cr && u.cr.k ? u.cr.k : null, u.s]);
    units.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    snaps.push({ tick, stock, units });
  };
  if (snapTicks.has(0)) look(0);
  const fuel = [], endings = [], ticksAt = [], rulesPerBlock = [];
  let disagree = 0;
  const tLoop = performance.now();
  for (let T = n; T <= work.ticks; T += n) {
    const os = byBlock.get(T) || [];
    for (const o of os) await give(o);
    const b = await c.block();
    if (!b.agree) disagree++;
    rulesPerBlock.push(b.rules.length);
    fuel.push(b.rules[0] ? b.rules[0].fuel : -1);
    endings.push(b.rules[0] ? b.rules[0].ending : -1);
    os.forEach((o, i) => receipts.push([o.tick, kindOf(o), b.receipts[i].ending, b.receipts[i].reason]));
    // the last tick every region ended (the reader's progress: game/w and the groups' regions only)
    ticksAt.push(new GameReader((k) => c.nodes[0].read(k), () => []).progress());
    if (snapTicks.has(T)) look(T);
  }
  const loopMs = performance.now() - tLoop;
  for (const b of [b1, b2, b3]) if (!b.agree) disagree++;
  const blocks = c.heads.length;
  return {
    ownersMatch,
    genesis: { chain: c.genesis.chain, era: c.genesis.era },
    head: c.nodes[0].head,
    checkerHead: c.nodes[1].head,
    headsHash: hash(c.heads.join('\n') + '\n' + c.nodes[0].head.state),
    blocks, disagree, ballot, foreign,
    setupReceipts: b1.receipts.map((x) => [x.ending, x.reason]),
    rulesBeforeForce: [b1.rules.length, b2.rules.length, b3.rules.length],
    rulesPerBlock, fuel, endings, ticksAt, receipts, snaps,
    digests: digestsOf(readerOf(GameReader, c.nodes[0], parseCanon)),
    ms: Math.round(performance.now() - t0),
    msPerBlock: loopMs / Math.max(1, work.ticks / n),
  };
}
