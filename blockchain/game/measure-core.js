// The measurement of blockchain/game/MEASURE.md, the same in Node and in a browser's worker (measure-worker.js): each
// case runs the game's rule in the box as the chain runs it at every block (load.js GameWorld: blockStart's options,
// the chain's state store) and brings the state digest up to date after every run, as a block does. Timed apart: the
// box's run (the interpreter, reading and writing the store included), applying its writes to the state, the digest;
// the lands' orders are timed and counted apart (they are calls the lands pay, not the rule). Nothing of the game
// (sim/) is imported: the setups and the orders come from measure.mjs.
//
//   measureCase(case) -> {name, way, n, runs: [{fuel, counted, ms, msApply, msDigest, ending, done, keys, chars}], orders, state}
//     counted: the most one of the block's runs counted of its own work (a region's tick; its share must hold it)
//   case: {name, way: 'tick' | 'event' | 'chain', game, move, setup, n (ticks a block), ticks, plan: 'moving' | 'replay',
//          orders (replay: [{tick, plot, units, order}]), share, seed, people (chain: seeds of the lands' keys),
//          untilShort (stop after the first block that does not end its n ticks: is a share enough?)}
import { GameWorld, digestOfPairs } from './load.js';
import { StateStore } from '../src/state-store.js';
import { GameChain, GAME_FUEL } from './chain-game.js';
import { canon, parseCanon } from '../src/canon.js';

const now = () => performance.now();
function lcg(seed) { let s = seed % 2147483648 || 1; return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; }

/** A point of land p's own ground (world coordinates in the scale), drawn by rnd. */
function pointOf(setup, p, rnd) {
  const W = setup.num.world, col = p % W.grid, row = Math.floor(p / W.grid);
  const o = { x: W.wild + col * W.step, z: W.wild + row * W.step };
  const m = 15000, span = W.plot - 2 * m;
  return { x: o.x + m + Math.floor(rnd() * span), z: o.z + m + Math.floor(rnd() * span) };
}
const landsOf = (setup) => setup.owners.map((o, p) => (o ? p : -1)).filter((p) => p >= 0);
/** Every land's units, land -> its units by number, from one reading of the World a block: a land's order changes its own
 * units only, so the reading holds for every land's orders of the block (reading it again for each land was most of the
 * measurement's time). */
function unitsByLand(units) {
  const out = new Map();
  for (const u of units.values()) { if (!out.has(u.p)) out.set(u.p, []); out.get(u.p).push(u); }
  for (const us of out.values()) us.sort((a, b) => a.n - b.n);
  return out;
}

/** One order a land for its units standing idle: to a point of its land. {count, fuel, ms, refused}. */
function moveIdle(g, setup, rnd, event) {
  const out = { count: 0, fuel: 0, ms: 0, refused: 0, units: 0 };
  const lands = event ? null : unitsByLand(g.units());
  for (const p of landsOf(setup)) {
    const idle = event
      ? (g.read('move/u/' + p) || []).filter((u) => u.pts.length === 0).map((u) => u.id)
      : (lands.get(p) || []).filter((u) => u.o.t === 'idle').map((u) => u.id);
    if (!idle.length) continue;
    const to = pointOf(setup, p, rnd);
    const r = event ? g.moveOrder({ plot: p, units: idle, x: to.x, z: to.z }, setup.owners[p]) : g.order(p, idle, { type: 'move', x: to.x, z: to.z }, setup.owners[p]);
    out.count++; out.units += idle.length; out.fuel += r.fuel; out.ms += r.ms + r.msApply;
    if (r.ending !== 0) out.refused++;
  }
  return out;
}
function addTo(a, b) { for (const k of Object.keys(b)) a[k] = (a[k] || 0) + b[k]; }

/** The working plan (the second part): each land sends its idle settlers to gather at a tree, rock, bush or reeds of its
 * land (in turn), and every 50 ticks crafts stone tools; the orders and crafts are counted apart. */
function workIdle(g, setup, block, tick) {
  const out = { count: 0, fuel: 0, ms: 0, refused: 0, units: 0 };
  const kinds = ['tree', 'rock', 'bush', 'reeds'], lands = unitsByLand(g.units());
  for (const p of landsOf(setup)) {
    const nodes = (setup.rs || []).filter((r) => r[7] === p && kinds.includes(r[2]));
    const idle = (lands.get(p) || []).filter((u) => u.o.t === 'idle' && u.k === 'settler' && u.hp[0] > 0);
    idle.forEach((u, i) => {
      if (!nodes.length) return;
      const r = g.order(p, [u.id], { type: 'gather', nodeId: nodes[(i * 5 + block) % nodes.length][0] }, setup.owners[p]);
      out.count++; out.units++; out.fuel += r.fuel; out.ms += r.ms + r.msApply;
      if (r.ending !== 0) out.refused++;
    });
    if (tick % 50 === 0) {
      const r = g.craft(p, 'stone_tools', 1, setup.owners[p]);
      out.count++; out.fuel += r.fuel; out.ms += r.ms + r.msApply;
      if (r.ending !== 0) out.refused++;
    }
  }
  return out;
}

/** Runs one case. */
export async function measureCase(c) {
  if (c.way === 'chain') return chainCase(c);
  const t0 = now();
  const share = c.share || GAME_FUEL.ruleShare;
  const g = new GameWorld({ game: c.game, move: c.move || null, share });
  // the setup is given the share the rule runs on: the fuel a run may spend on paths is a part of it
  const su = g.setup({ ...c.setup, n: c.way === 'event' ? 1 : c.n, share });
  if (su.ending !== 0) throw new Error(c.name + ': the setup ended ' + su.ending + ' ' + su.text);
  if (c.way === 'event') { const m = g.moveSetup({ n: c.n, tick: 0 }); if (m.ending !== 0) throw new Error(c.name + ': move setup ' + m.text); }
  g.digest();
  const rnd = lcg(c.seed || 7);
  const blocks = Math.ceil(c.ticks / c.n);
  const runs = [], orders = { count: 0, fuel: 0, ms: 0, refused: 0, units: 0 };
  const byTick = new Map();
  for (const o of c.orders || []) { if (!byTick.has(o.tick)) byTick.set(o.tick, []); byTick.get(o.tick).push(o); }
  let tick = 0;
  for (let b = 1; b <= blocks; b++) {
    // the orders of the block (before the rule of the next block)
    if (c.plan === 'moving') addTo(orders, moveIdle(g, c.setup, rnd, c.way === 'event'));
    else if (c.plan === 'working') addTo(orders, workIdle(g, c.setup, b, tick));
    else if (c.plan === 'idle') { /* no order: the needs, their care and the writing back alone */ }
    else for (let t = tick - c.n + 1; t <= tick; t++) for (const o of byTick.get(t) || []) { const r = g.order(o.plot, o.units, o.order, c.setup.owners[o.plot]); orders.count++; orders.fuel += r.fuel; orders.ms += r.ms + r.msApply; if (r.ending) orders.refused++; }
    const r = c.way === 'event' ? g.moveTick(b) : g.tick(b);
    const t1 = now();
    g.digest();
    const msDigest = now() - t1;
    // done: the ticks the run ended (game.era main ok; fewer than n when its share could not hold them)
    const done = c.way !== 'event' && r.result && r.result.ok !== undefined ? r.result.ok : c.n;
    const counted = (r.runs || []).reduce((m, x) => Math.max(m, x.f || 0), 0);
    runs.push({ ending: r.ending, fuel: r.fuel, counted, ms: r.ms, msApply: r.msApply, msDigest, keys: r.keys, chars: r.chars, memory: r.memory, done });
    tick += c.n;
    if (c.untilShort && (r.ending !== 0 || done !== c.n)) break;
  }
  const state = g.sizeOf('');
  return { name: c.name, way: c.way, n: c.n, ticks: blocks * c.n, runs, orders, state, wallMs: now() - t0, units: su.result.units };
}

/** A path planned by the view as the tick plans one: the fuel and time of each pair [plot, fx, fz, tx, tz]. */
export function pathCosts({ game, setup, pairs }) {
  const g = new GameWorld({ game });
  g.setup(setup);
  return pairs.map(([p, fx, fz, tx, tz]) => {
    const r = g.route({ fx, fz, p, tx, tz });
    return { fuel: r.fuel, ms: r.ms, exp: r.result ? r.result.exp : -1, points: r.result ? r.result.pts.length / 2 : 0, ending: r.ending };
  });
}

/** What reading every land's units and writing back costs without a tick's work (since chain-game-regions: a group's
 * run that cannot begin its tick, on a share of the group's floor less an item, every region alone). */
export function loadCost({ game, setup }) {
  const g = new GameWorld({ game });
  g.setup(setup);
  const fl = g.read('game/fl');
  let fuel = 0, ms = 0, ending = 0;
  for (let r = 0; r < fl.f0.length; r++) {
    if (!g.read(`game/${r}/j`).a) continue;
    const x = g.groupTickOn([r], 1, fl.f0[r]);
    fuel += x.fuel; ms += x.ms; ending = Math.max(ending, x.ending);
  }
  return { fuel, ms, ending };
}

/** The same as a tick case, on a node of the chain: every block authored (the rule, the digest, the block's hash and signature). */
async function chainCase(c) {
  const { ed25519, hash } = await import('../src/crypto.js');
  const keys = [];
  for (const s of c.people) keys.push(await ed25519.signer(hash(s)));
  const byPub = new Map(keys.map((k) => [k.pub, k]));
  const gc = await GameChain.create({ crypto: ed25519, game: c.game, setup: { ...c.setup, n: c.n }, people: keys, nodes: 1 });
  await gc.start();
  await gc.block();
  const rnd = lcg(c.seed || 7);
  const runs = [], orders = { count: 0, fuel: 0, ms: 0, refused: 0, units: 0 };
  for (let b = 1; b <= Math.ceil(c.ticks / c.n); b++) {
    const lands = unitsByLand(gc.reader().units());
    for (const p of landsOf(c.setup)) {
      const idle = (lands.get(p) || []).filter((u) => u.o.t === 'idle').map((u) => u.id);
      if (!idle.length) continue;
      const to = pointOf(c.setup, p, rnd);
      await gc.order(byPub.get(c.setup.owners[p]), p, idle, { type: 'move', x: to.x, z: to.z });
      orders.count++; orders.units += idle.length;
    }
    const r = await gc.block();
    const rule = r.rules[0] || { fuel: 0, ending: -1 };
    orders.fuel += r.fuel;
    runs.push({ ending: rule.ending, fuel: rule.fuel, ms: r.ms, msApply: 0, msDigest: 0, keys: 0, chars: 0, orders: r.receipts.length });
  }
  return { name: c.name, way: 'chain', n: c.n, ticks: runs.length * c.n, runs, orders, state: { keys: gc.a.stateSize, chars: 0 }, units: c.setup.units.length };
}

/**
 * The World by region (delivery chain-game-regions, MEASURE.md "Regions"), a node that runs the regions apart: each
 * block n ticks, each tick every group's run of its own (load.js GameWorld 'regions'), on a region's share (a group k of
 * them). Per block: the fuel of every run summed, the worst run, its ticks ended, the reads and writes of the runs of
 * region `focus` (keys, characters); at the end the region's state (its pairs' text) and the time to take it in and
 * hash it (a StateStore made of its pairs, and the region's digest), as a juror would be handed it; the worst run of a
 * group of two regions. c: {name, game, setup, n, blocks, share, plan: 'working' | 'replay', orders, focus}
 */
export function regionCase(c) {
  const g = new GameWorld({ game: c.game });
  const su = g.setup({ ...c.setup, n: c.n, share: c.share });
  if (su.ending !== 0) return { name: c.name, refused: su.text };
  const byTick = new Map();
  for (const o of c.orders || []) { if (!byTick.has(o.tick)) byTick.set(o.tick, []); byTick.get(o.tick).push(o); }
  const blocks = [], pair = { fuel: 0, rs: null };
  let tick = 0;
  for (let b = 1; b <= c.blocks; b++) {
    if (c.plan === 'working') workIdle(g, c.setup, b, tick);
    else for (let t = tick - c.n + 1; t <= tick; t++) for (const o of byTick.get(t) || []) g.order(o.plot, o.units, o.order, c.setup.owners[o.plot]);
    const t0 = now(), r = g.tick(b), ms = now() - t0;
    const mine = r.runs.filter((x) => x.rs.includes(c.focus ?? -1));
    for (const x of r.runs) if (x.rs.length === 2 && x.fuel > pair.fuel) { pair.fuel = x.fuel; pair.rs = x.rs; pair.f = x.f; }
    blocks.push({
      ending: r.ending, fuel: r.fuel, plan: r.planFuel, ms, ok: r.result.ok, runs: r.runs.length, worst: Math.max(0, ...r.runs.map((x) => x.fuel)), counted: Math.max(0, ...r.runs.map((x) => x.f)),
      groups: Math.max(0, ...r.runs.map((x) => x.rs.length)), memory: Math.max(0, ...r.runs.map((x) => x.memory)),
      focus: { fuel: mine.reduce((n, x) => n + x.fuel, 0), counted: mine.reduce((n, x) => n + x.f, 0), readKeys: mine.reduce((n, x) => n + x.reads.keys, 0), readChars: mine.reduce((n, x) => n + x.reads.chars, 0), writeKeys: mine.reduce((n, x) => n + x.keys, 0), writeChars: mine.reduce((n, x) => n + x.chars, 0) },
    });
    tick += c.n;
  }
  const out = { name: c.name, n: c.n, share: c.share, units: su.result.units, blocks, pair, state: g.sizeOf('') };
  if (c.focus !== undefined) {
    const pairs = g.regionPairs(c.focus), text = pairs.map(([k, v]) => k + ' ' + v).join('\n');
    const own = pairs.filter(([k]) => !/\/n\/\d+$/.test(k));
    out.region = { keys: pairs.length, chars: pairs.reduce((n, [k, v]) => n + k.length + v.length, 0), own: own.reduce((n, [k, v]) => n + k.length + v.length, 0), grid: pairs.length - own.length, text };
    // a juror's taking in of the state handed to it: a store of the region's pairs, and its digest (median of 5)
    const times = [];
    for (let i = 0; i < 5; i++) { const t0 = now(); const s = new StateStore(); s.apply(pairs); const d = digestOfPairs('erafaber-region:v1\n' + c.focus, pairs); s.digest(); times.push(now() - t0); if (d !== g.regionDigest(c.focus)) throw new Error('the digest handed over differs'); }
    out.region.loadMs = spread(times).median;
  }
  return out;
}

/** Median, the 99th percentile (the value below which 99 % of the list lies, nearest rank), worst and mean of a list. */
export function spread(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const p99 = s.length ? s[Math.min(s.length - 1, Math.ceil(0.99 * s.length) - 1)] : 0;
  return { median: s.length ? s[s.length >> 1] : 0, p99, worst: s.length ? s[s.length - 1] : 0, mean: s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0 };
}
