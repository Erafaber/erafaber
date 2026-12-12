// The scripted game used by the `determinism` scenario. This module is engine-neutral: it imports
// nothing (the World class and the hash helpers are passed in), so the very same file runs in
// Node and, served as a static file, inside a browser page. Do not add imports or Node APIs here.
//
// play(api, opts) runs a fresh world (or one loaded from a save) through the scripted inputs and
// records, at every checkpoint, the state hash and a hash of the events emitted since the
// previous checkpoint. The inputs depend only on the tick number and on the world state, so two
// runs (or a run and a run loaded from its save) must agree on every checkpoint.

export const SEED = 11;
export const NAMES = ['Ana', 'Beto', 'Caio'];
export const MINUTES = 20;
export const OFFLINE_S = 60;                     // rules.js TRUCE.OFFLINE_S (checked by the scenario)
// Extra players with adversarial names (joined at tick 150): names that must be stored in their
// canonical form so a save loads them unchanged, and a case pair outside ASCII that must not
// collide on any engine (Unicode 16 maps U+A7CB to U+0264; names fold ASCII only).
export const EXTRA_NAMES = {
  D: 'aaaaaaaaaaaaaaaa bbb',                     // renamed at 160 to RENAME_D: 20th char is a space
  E: 'AAAAAAAAAAAAAAAA BBB',                     // collides with D (ASCII case): 'AAAAAAAAAAAAAAAA 2', one space
  F: '\u0264',                                   // ɤ
  G: '\uA7CB',                                   // Ɤ: a different name everywhere
};
export const RENAME_D = 'ddddddddddddddddddd xyz';   // → 'ddddddddddddddddddd' (no trailing space)
export const RECLAIM_EMPTY_MS = 5 * 60 * 1000;   // set at tick 0: F and G (offline from 200) are reclaimed inside tick()

/** A storage object ({read, write, backup}) kept in memory; usable anywhere (no imports). */
export function plainStorage(initial = null) {
  let text = initial;
  return {
    read: () => text,
    write: (t) => { text = String(t); },
    backup: () => { text = null; },
  };
}

const unitsOf = (w, p, kind = 'settler') => [...w.units.values()].filter((u) => u.plotId === p.plotId && u.kind === kind);
const nodesOf = (w, plotId, type) => [...w.nodes.values()].filter((n) => n.plotId === plotId && n.type === type && n.amount > 0);
const give = (w, p, bag) => { const s = w.players.get(p.id).stock; for (const k in bag) s[k] = (s[k] || 0) + bag[k]; };
const byPrefix = (w, pre) => [...w.players.values()].find((p) => p.name.startsWith(pre)) || null;
const box = (x, y, z, sx, sy, sz, extra = {}) => ({ shape: 'box', material: 'wood', x, y, z, sx, sy, sz, ...extra });

/** {A, B, C}: the three players' {id, plotId, name}, found by name (works after a load too). */
export function handles(w) {
  const by = (n) => { const p = [...w.players.values()].find((q) => q.name === n); return { id: p.id, plotId: p.plotId, name: n }; };
  return { A: by(NAMES[0]), B: by(NAMES[1]), C: by(NAMES[2]) };
}

/**
 * Inputs applied before tick `t` runs (commands between ticks, as the WebSocket and MCP would).
 * A command may legitimately fail (target dead, land in truce): the error text goes into `log`,
 * so runs must fail the same way. `plotOrigin(i)` comes from config.js.
 */
export function inputs(w, t, { A, B, C }, log, plotOrigin, hz) {
  const tryDo = (label, fn) => { try { fn(); log.push(`${t} ${label}: ok`); } catch (e) { log.push(`${t} ${label}: ${e.message}`); } };
  const ob = plotOrigin(B.plotId), oc = plotOrigin(C.plotId);
  switch (t) {
    case 0: {
      // bare ground for building: A and C keep only their trees, bushes and pond
      for (const p of [A, C]) {
        for (const n of [...w.nodes.values()]) if (n.plotId === p.plotId && !['tree', 'bush', 'pond'].includes(n.type)) w.removeNode(p.id, n.id);
      }
      for (const n of [...w.nodes.values()]) {
        const o = plotOrigin(n.plotId ?? 0);
        const lx = n.x - o.x, lz = n.z - o.z;
        if (n.plotId === A.plotId && n.type !== 'pond' && lz > 15 && lz < 21) w.removeNode(A.id, n.id);   // where the wall goes
        if (n.plotId === C.plotId && n.type !== 'pond' && lx < 10 && lz < 10) w.removeNode(C.id, n.id);   // where the campfire goes
      }
      give(w, A, { wood: 30, rope: 6, stone: 10, fiber: 10 });
      give(w, B, { bow: 2, crossbow: 2 });
      give(w, C, { wood: 20, iron: 6, stone: 6 });
      const [a1, a2, a3] = unitsOf(w, A);
      const trees = nodesOf(w, A.plotId, 'tree'), bushes = nodesOf(w, A.plotId, 'bush');
      tryDo('A gathers wood', () => w.orderUnits(A.id, [a1.id, a2.id], { type: 'gather', nodeId: trees[0].id }));
      tryDo('A picks fruit', () => w.orderUnits(A.id, [a3.id], { type: 'gather', nodeId: bushes[0].id }));
      const [b1] = unitsOf(w, B);
      tryDo('B equips bow', () => w.equipUnit(B.id, b1.id, 'bow'));
      tryDo('B guards', () => w.orderUnits(B.id, [b1.id], { type: 'guard', x: ob.x + 12, z: ob.z + 14 }));
      const wild = [...w.nodes.values()].filter((n) => n.plotId === null && n.type === 'tree')
        .sort((p, q) => Math.abs(p.x - oc.x) + Math.abs(p.z - oc.z) - (Math.abs(q.x - oc.x) + Math.abs(q.z - oc.z)) || (p.id < q.id ? -1 : 1))[0];
      tryDo('C expedition', () => w.orderUnits(C.id, unitsOf(w, C).map((u) => u.id), { type: 'gather', nodeId: wild.id }));
      tryDo('reclaim rules', () => w.setReclaimRules({ emptyMs: RECLAIM_EMPTY_MS }));
      break;
    }
    case 150:
      for (const k of Object.keys(EXTRA_NAMES)) tryDo(`${k} joins as ${JSON.stringify(EXTRA_NAMES[k])}`, () => log.push(`${t} ${k} is ${JSON.stringify(w.join(EXTRA_NAMES[k], `pub-${k}`).name)}`));
      break;
    case 160: {
      const d = byPrefix(w, 'aaaaaaaaaaaaaaaa');
      if (d) tryDo('D renames', () => log.push(`${t} D is ${JSON.stringify(w.join(RENAME_D, d.pub).name)}`));
      break;
    }
    case 200:
      for (const n of [EXTRA_NAMES.F, EXTRA_NAMES.G]) { const p = [...w.players.values()].find((q) => q.name === n); if (p) w.setOnline(p.id, false); }
      break;
    case 100: tryDo('A crafts stone tools by hand', () => w.craft(A.id, 'stone_tools', 1)); break;
    case 300:
      tryDo('A builds wall and gate', () => w.placeParts(A.id, [box(4, 0, 18, 6, 1.8, 0.3), box(8.5, 0, 18, 1.6, 1.8, 0.3, { gate: true })]));
      tryDo('A workbench', () => w.buildStation(A.id, { type: 'workbench', x: 18, z: 5 }));
      tryDo('C campfire', () => w.buildStation(C.id, { type: 'campfire', x: 6, z: 6 }));
      // rotations that round to 360: stored as 0 so a reload gives the same value
      tryDo('A builds near-360 blocks', () => w.placeParts(A.id, [box(2, 1.8, 18, 1, 0.3, 0.3, { rot: -0.0004 }), box(5, 1.8, 18, 1, 0.3, 0.3, { rot: 359.9997 })]));
      break;
    case 600:
      tryDo('B raids A', () => w.orderUnits(B.id, unitsOf(w, B).slice(1).map((u) => u.id), { type: 'raid', plotId: A.plotId }));
      break;
    case 1200: {
      give(w, A, { bow: 1 });
      const [a1] = unitsOf(w, A);
      if (a1) tryDo('A equips bow', () => w.equipUnit(A.id, a1.id, 'bow'));
      const foe = [...w.units.values()].find((u) => u.plotId === B.plotId);
      if (a1 && foe) tryDo('A attacks', () => w.orderUnits(A.id, [a1.id], { type: 'attack', target: { kind: 'unit', id: foe.id } }));
      break;
    }
    case 1500: tryDo('A crafts planks', () => w.craft(A.id, 'plank', 3)); break;
    case 1600: give(w, A, { wood: 3, rope: 2 }); tryDo('A crafts a bow', () => w.craft(A.id, 'bow', 1)); break;
    case 1700:
      give(w, A, { plank: 6, fiber: 6, food: 30 });
      tryDo('A builds a bed', () => w.buildStation(A.id, { type: 'bed', x: 20, z: 12 }));
      tryDo('A recruits a settler', () => w.recruit(A.id, 'settler'));
      break;
    case 2000: tryDo('C offers wood for stone', () => w.market.createOffer(C.id, { give: { items: { wood: 5 } }, want: { items: { stone: 2 } } })); break;
    case 2100: {
      const offer = w.market.listOffers().find((o) => o.sellerId === C.id);
      if (offer) tryDo('A accepts', () => w.market.acceptOffer(A.id, offer.id));
      tryDo('A offers food for iron', () => w.market.createOffer(A.id, { give: { items: { food: 4 } }, want: { items: { iron: 1 } } }));
      tryDo('C gift to Beto', () => w.market.createOffer(C.id, { give: { items: { iron: 1 } }, want: {}, to: B.name }));
      // addressed with a trailing space and other case: matches the canonical name
      const d = byPrefix(w, 'ddd');
      if (d) tryDo('C gift to D', () => w.market.createOffer(C.id, { give: { items: { wood: 1 } }, want: {}, to: `${d.name.toUpperCase()} ` }));
      break;
    }
    case 2200: {
      const gift = w.market.listOffers().find((o) => o.sellerId === C.id && o.to === B.name);
      if (gift) tryDo('B takes gift', () => w.market.acceptOffer(B.id, gift.id));
      const mine = w.market.listOffers().find((o) => o.sellerId === A.id);
      if (mine) tryDo('C accepts food offer', () => w.market.acceptOffer(C.id, mine.id));
      const d = byPrefix(w, 'ddd');
      const dGift = d && w.market.listOffers().find((o) => o.sellerId === C.id && o.to === d.name);
      if (dGift) tryDo('D takes gift', () => w.market.acceptOffer(d.id, dGift.id));
      break;
    }
    case 3000: w.setOnline(C.id, false); break;                    // C goes offline: truce after OFFLINE_S
    case 3000 + OFFLINE_S * hz + 50:
      tryDo('B raids C in truce', () => w.orderUnits(B.id, unitsOf(w, B).map((u) => u.id), { type: 'raid', plotId: C.plotId }));
      break;
    case 4000: {
      const bs = unitsOf(w, B);
      for (const u of bs) if (!u.weapon) tryDo('B arms', () => w.equipUnit(B.id, u.id, 'crossbow'));
      const wall = w.getPlot(A.plotId).parts[0];
      if (wall) tryDo('B sieges', () => w.orderUnits(B.id, bs.map((u) => u.id), { type: 'attack', target: { kind: 'part', id: wall.id, plotId: A.plotId } }));
      break;
    }
    case 4500: w.touch(C.id); break;                                  // an MCP call ends C's truce
    case 5000: tryDo('A plants', () => w.plantTree(A.id, { x: 3, z: 19 })); break;
    case 6000:
      tryDo('A recruits a dog', () => w.recruit(A.id, 'animal'));
      tryDo('B raids C', () => w.orderUnits(B.id, unitsOf(w, B).map((u) => u.id), { type: 'raid', plotId: C.plotId }));
      break;
    case 7000: tryDo('A moves pile', () => w.setLandInfo(A.id, { stockpile: { x: 12, z: 10 } })); break;
    case 8000: {
      const remove = w.getPlot(A.plotId).parts.map((p) => p.id).slice(0, 1);
      if (remove.length) tryDo('A removes a part', () => w.removeParts(A.id, { ids: remove }));
      tryDo('C home', () => w.orderUnits(C.id, unitsOf(w, C).map((u) => u.id), { type: 'home' }));
      break;
    }
    case 9000: {
      const trees = nodesOf(w, A.plotId, 'tree');
      if (trees.length) tryDo('A gathers again', () => w.orderUnits(A.id, unitsOf(w, A).map((u) => u.id), { type: 'gather', nodeId: trees[0].id }));
      break;
    }
    case 10000: tryDo('B moves', () => w.orderUnits(B.id, unitsOf(w, B).map((u) => u.id), { type: 'move', x: ob.x + 3, z: ob.z + 3 })); break;
    default:
  }
  // keep A and B present (as an open WebSocket would)
  if (t % 500 === 0) { w.setOnline(A.id, true); w.setOnline(B.id, true); }
}

/**
 * Runs the scripted game.
 *   api:  { World, canonicalJson, hashHex, plotOrigin, TICK_HZ }
 *   opts: { seed, ticks (end tick), every (checkpoint period), from: { text, storage } to continue
 *           from a save (text = what save() wrote), saveAt: [ticks] (save() into makeStorage()),
 *           saveWhen(w, tick) (Node only: also save when it returns true), makeStorage,
 *           perTick: [lo, hi] (state hash after every tick in (lo, hi]),
 *           captureAt: [ticks] (canonical state JSON at those ticks),
 *           perturbAt: tick (test of the diff tools: nudges one need by 1e-9 at that tick) }
 *   → { checkpoints: [[tick, stateHash, eventsHash]], saves: {tick: {text, hash, shots, pathQueue}}, perTick: [[tick, hash]],
 *       captures: {tick: canonicalJson}, log, kinds: {eventKind: count}, care: {careKind: trips},
 *       startTick, startHash (right after loading), endHash }
 */
export function play(api, opts = {}) {
  const { World, canonicalJson, hashHex, plotOrigin, TICK_HZ } = api;
  const seed = opts.seed ?? SEED;
  const end = opts.ticks ?? MINUTES * 60 * TICK_HZ;
  const every = opts.every ?? 100;
  const saveAt = new Set(opts.saveAt || []);
  const captureAt = new Set(opts.captureAt || []);
  const [lo, hi] = opts.perTick || [-1, -1];
  const makeStorage = opts.makeStorage || (() => plainStorage());
  const perturbAt = opts.perturbAt ?? -1;

  let w;
  if (opts.from) {
    const storage = opts.from.storage || makeStorage();
    if (!opts.from.storage) storage.write(opts.from.text);
    w = new World({ seed: seed + 1000, storage });                 // the seed must come from the save
    if (w.load() !== true) throw new Error('load() did not load the save');
  } else {
    w = new World({ seed });
    for (const n of NAMES) w.join(n);
  }
  const h = handles(w);
  const log = [], kinds = {}, checkpoints = [], saves = {}, perTick = [], captures = {};
  const care = {};                     // care trips started (needs): {eat, drink, sleep, collapse} -> count
  const caring = new Set();
  let evs = [];
  w.on('event', (e) => { evs.push(`${w.tickCount} ${canonicalJson(e)}`); kinds[e.kind] = (kinds[e.kind] || 0) + 1; });
  const startTick = w.tickCount;
  const startHash = w.stateHash();
  const record = () => {
    const now = w.tickCount;
    if (perturbAt === now) { const u = w.units.values().next().value; u.needs.hunger -= 1e-9; }   // self-test of the diff tools
    if (saveAt.has(now) || (opts.saveWhen && opts.saveWhen(w, now))) {
      const s = makeStorage(); w.storage = s; w.save(); w.storage = null;
      saves[now] = { text: s.read(), hash: w.stateHash(), shots: w.shots.length, pathQueue: w._pathQueue.length };
    }
    for (const u of w.units.values()) {
      if (u._care && !caring.has(u.id)) { caring.add(u.id); care[u._care.kind] = (care[u._care.kind] || 0) + 1; }
      else if (!u._care) caring.delete(u.id);
    }
    if (captureAt.has(now)) captures[now] = canonicalJson(w.snapshot({ secrets: false }));
    if (now > lo && now <= hi) perTick.push([now, w.stateHash()]);
    if (now % every === 0 && now > startTick) { checkpoints.push([now, w.stateHash(), hashHex(evs.join('\n'))]); evs = []; }
  };
  record();
  for (let t = startTick; t < end; t++) {
    inputs(w, t, h, log, plotOrigin, TICK_HZ);
    w.tick();
    record();
  }
  return { checkpoints, saves, perTick, captures, log, kinds, care, startTick, startHash, endHash: w.stateHash() };
}
