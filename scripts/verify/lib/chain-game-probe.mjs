// The recorded battle of delivery `chain-game-move` (blockchain/game/README.md, "On the chain") on a chain of two nodes,
// shared by scenarios/chain-game.mjs (Node) and lib/chain-game-worker.mjs (a worker of Chromium and of Firefox): a
// genesis of chain version 2 whose seed is game.era and that names the game's fuel (chain-game.js GAME_FUEL), the
// setup in block 1, the rule that runs at every block put in force by a vote of all, then the fixture's orders, each
// signed by its land's key, and a block a tick. Imports nothing: the modules are passed in (Node's files or the
// served /game/ and /src/), so the same code runs in every engine.
//
//   battleProbe({GameChain, ed25519, hash, game, setup, battle}) -> what the scenario compares (see the return)
//   battle: {ticks, orders: [{tick, plot, units, order}], snaps: [[tick, [ids alive]]], author, voter, foreign}

/** The seed of land p's key in the battle (fixed test keys). */
export const landSeed = (p) => 'erafaber verify chain-game land ' + p;

export async function battleProbe({ GameChain, ed25519, hash, game, setup, battle, lands }) {
  const t0 = performance.now();
  const keys = new Map();
  for (const p of lands) keys.set(p, await ed25519.signer(hash(landSeed(p))));
  // the setup Node built names these keys as the lands' owners
  const ownersMatch = lands.every((p) => setup.owners[p] === keys.get(p).pub);
  const c = await GameChain.create({ crypto: ed25519, game, setup, people: [keys.get(battle.author), keys.get(battle.voter)], nodes: 2 });
  const [b1, b2] = await c.start();
  const byTick = new Map();
  for (const o of battle.orders) { if (!byTick.has(o.tick)) byTick.set(o.tick, []); byTick.get(o.tick).push(o); }
  for (const o of byTick.get(0) || []) await c.order(keys.get(o.plot), o.plot, o.units, o.order);
  // an order of another land's key to a unit of battle.foreign.plot, refused by the program in its receipt
  const f = battle.foreign;
  await c.order(keys.get(f.by), f.plot, [f.unit], { type: 'idle' });
  const b3 = await c.block();
  const blocks = [b1, b2, b3];
  const fuel = [], endings = [], rulesPerBlock = [], aliveAt = [];
  let disagree = 0, refusedOrders = 0;
  const snapTicks = new Set(battle.snaps.map(([t]) => t));
  const alive = () => {
    const out = [];
    for (let p = 0; p < 25; p++) { const us = c.a.read('game/u/' + p); if (us) for (const u of JSON.parse(us)) out.push(u.id); }
    return out.sort();
  };
  if (snapTicks.has(0)) aliveAt.push([0, alive()]);
  const tLoop = performance.now();
  for (let t = 1; t <= battle.ticks; t++) {
    for (const o of byTick.get(t) || []) await c.order(keys.get(o.plot), o.plot, o.units, o.order);
    const b = await c.block();
    blocks.push(b);
    if (!b.agree) disagree++;
    rulesPerBlock.push(b.rules.length);
    fuel.push(b.rules[0] ? b.rules[0].fuel : -1);
    endings.push(b.rules[0] ? b.rules[0].ending : -1);
    refusedOrders += b.receipts.filter((x) => x.ending !== 0).length;
    if (snapTicks.has(t)) aliveAt.push([t, alive()]);
  }
  const loopMs = performance.now() - tLoop;
  for (const b of [b1, b2, b3]) if (!b.agree) disagree++;
  const heads = blocks.map((b) => b.head.hash + ':' + b.head.state).join('\n');
  return {
    ownersMatch,
    genesis: { chain: c.genesis.chain, era: c.genesis.era },   // delivery chain-box-paths: chain version 3, Era version 3
    head: c.a.head,
    checkerHead: c.nodes[1].head,
    headsHash: hash(heads),
    blocks: blocks.length,
    disagree,
    setupReceipt: [b1.receipts[0].ending, b1.receipts[0].reason],
    tick0Receipts: b3.receipts.map((x) => [x.ending, x.reason]),
    rulesBeforeForce: [b1.rules.length, b2.rules.length, b3.rules.length],
    rulesPerBlock, fuel, endings, refusedOrders,
    cfgTick: JSON.parse(c.a.read('game/cfg')).t,
    aliveAt,
    ms: Math.round(performance.now() - t0),
    msPerBlock: loopMs / Math.max(1, battle.ticks),
  };
}
