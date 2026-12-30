// Scenario chain-game: deliveries `chain-game-move` and `chain-game-work` (blockchain/CONTRACT.md delivery 7, first and
// second part; blockchain/game/): movement, combat, the settlers' work and needs of today's game as Era programs, and
// the measurement that decides delivery 8; since delivery `chain-game-regions` (row 9) the game's state by region.
//
// (1) The recorded battle (blockchain/test/game/guard-raid.json, recorded from the real game by
//     blockchain/game/record.mjs) on a chain of two nodes (lib/chain-game-probe.mjs; chain-game.js GameChain: a genesis
//     of chain version 4 seeding game.era's programs and naming the game's fuel, the rule put in force by a vote of all),
//     in Node and in a worker of Chromium: every block agreed, the rule run at every block from its block of coming into
//     force, an order of another land's key refused 214, the units alive at every snapshot of the fixture the game's,
//     every region's digest the same on both nodes, and the same head, heads, fuel and digests in every engine.
// (2) A short working day (delivery chain-game-work; lib/chain-work-probe.mjs): the world of the `craft` situation
//     (blockchain/game/situations.mjs: land 13 with a workbench, a kiln and a furnace, its settlers gathering at a rock
//     and a tree and hauling home, a chain of crafts, crafts refused, a bow equipped) with three settlers made hungry
//     (two of land 13, one of land 14: they eat from their stock), 300 ticks. Node runs the old game (blockchain/test/tape.js) on it for
//     the reference and records the orders it took or refused; the Era programs replay the same orders on a chain of
//     two nodes, a block a tick, in Node and in each browser's worker: the game's stocks of every land, its units
//     alive, each unit's position (within the first part's 0.01), health and needs (the game's doubles, exactly), load,
//     care and state at every 25 ticks; every order taken or refused as the game did; another land's craft refused 214;
//     the same head, heads and fuel in every engine.
// (3) The quick measurement: `npm run chain:measure -- --quick` (blockchain/game/measure.mjs) as a child process, and
//     the same cases (measure-core.js measureCase, loadCost) in Node and in each browser's worker, among them the
//     working crowd of 3 a land (delivery chain-game-work: gathering, hauling, eating, crafting), plus the 24-land
//     start replayed from its fixture (start.json, 300 ticks), whose fuel a tick must stay under the bounds the tests
//     state (blockchain/test/game.test.js START_TICK_FUEL, START_WORST_FUEL, read from its text) and equal what its
//     comment says was measured. Fuel is consensus: identical in every engine. The milliseconds are printed and kept
//     in the metrics, never checked: time on a loaded machine is not a check.
//     A quick case of every land ordering its settlers where they cannot go stays within the game chain's share.
// (4) Node: the same start, and that case, on the chain's default share of a rule (RULES.share) as a region's share:
//     every group's run ends ok within its count and its share (k shares for a group of k), since the path work a run
//     may do is a part of the share (blockchain/game/README.md, "Paths"). (Before regions a tick was one run, and its
//     worst run was checked against RULES.share; a tick is now a run a group, each checked against its share.)
// (5) Node: the floor share (delivery chain-era-v4, restated by region). For the recorded battles guard-raid and
//     ballista, at 1 and 10 ticks a block: setup names what one run of a region may need (the floor) and refuses one unit
//     less; on exactly the floor, the battle's orders replayed and, after every block, every land ordering every living
//     settler to a far corner of the world (searches that fill the path work): every group's run ends ok within its count
//     and its share, carries the tick on, a whole tick in every run. On one chain (the rule's one run, load.js mode
//     'chain') at 10 ticks a block on the least rule's share setup takes (the floor of every region together): every run
//     ok within it, the ticks going on across runs, some runs ending inside a tick.
// (6) Delivery chain-game-regions: every recorded situation (situations.mjs SITUATIONS) replayed by region
//     (lib/chain-regions-probe.mjs; Node in a worker thread, lib/chain-regions-node.mjs, and the Chromium worker): the
//     fixture's results (busy and start: their regions' references, record-regions.mjs, exactly; the others the game's
//     within POSITION_ERROR), every group's run within its count and share, every digest computed from its region's
//     pairs alone, a region's digest changing at a tick only when one of the tick's runs is its group's and after an
//     order only for the order's land, some kept at every tick; the World's digest made from the regions'; every key of a
//     form of a region or one of the World's eight own, each unit under its land's region, each node and heap under the
//     region whose ground holds it, a region's tiles within its frame (384, never the World's 147,456 cells), a region's
//     state under the 73,729 characters the World's grid alone took (the study); every position local to its frame (a
//     unit or shot within -1 to 2 frames, study 1-coords.mjs; a node, station, heap within it); Node and Chromium with
//     the same fuel of every run, digests of every region at every tick, snapshots and results.
// (7) Node: the regions checker's probe raid (blockchain/study/scale/regions/CHECK.md "C": land 7's guards 2.5 units
//     nearer its north edge, land 2's raiders sent by a plain move to land 7's stockpile) and the recorded raid, each
//     against the one World (the same situation with num.region.one: every land in one group): every unit equal at every
//     tick, the same events, every region's things every 25 ticks; the raid joins the two lands and fights.
// (8) Node: the ceiling (numbers.mjs REGION, 9): eight lands of `gather` raiding the next land join nine regions; the
//     ninth land's raid on a tenth is taken by the land but waits (no unit refused, every one waiting); its group is the
//     nine. With a ceiling of 2: land 2's raid on land 1, already joined to land 0, waits for five ticks unjoined, and is
//     taken at the start of the first tick its group fits again. What the tick itself joins (searches, chases, shots) is
//     not bounded by the ceiling in this delivery (row 17; the largest group of each situation is in the metrics).
// (9) Node: a craft of land 13 changes region 13's digest and the World's, no other region's.
// (10) Node (delivery chain-records, row 12c6a): no module of blockchain/ and of the chain's scenarios reaches a rule of the old game in sim/ (lib/chain-reach.mjs says what is not followed until row 12c6b, and finds a
//     path that is put into a file on purpose); and the recording that the working day is compared with is no ornament: one recorded need one unit in its last place higher, or one good more in a stock (blockchain/test/
//     recorded/, changed in memory), fails the working day's own comparison (workChecks), which names the unit or the land, and that comparison alone.
// The chain runs on Chromium-family browsers only since delivery chain-era-v4 (blockchain/CONTRACT.md, "The World in
// regions"): the browser part runs in Chromium, never Firefox. The Chromium worker runs beside the Node parts.
// No interface: no data-testid.
import { GameWorld, GAME_ERA } from '../../../blockchain/game/load.js';
import { ownerName } from '../../../blockchain/game/situations.mjs';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Worker as NodeWorker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Report, engineOn, stable } from '../lib/check.mjs';
import { launch } from '../lib/chain-chromium.mjs';
import { battleProbe, landSeed } from '../lib/chain-game-probe.mjs';
import { workProbe } from '../lib/chain-work-probe.mjs';
import { situation, setupOf, crowd, LANDS, SITUATIONS, unreachableOrders, eraOrder, GAME_SHARE, NUM } from '../../../blockchain/game/situations.mjs';
import { fixtureFile } from '../../../blockchain/game/record.mjs';
import { REGIONED, regionsFile } from '../../../blockchain/game/record-regions.mjs';
import { GameChain, GAME_FUEL, GAME_CHAIN_VERSION } from '../../../blockchain/game/chain-game.js';
import { GameReader } from '../../../blockchain/game/load.js';
import { measureCase, loadCost, spread } from '../../../blockchain/game/measure-core.js';
import { POSITION_ERROR } from '../../../blockchain/test/game-lockstep.js';
import { ed25519, hash } from '../../../blockchain/src/crypto.js';
import { canon, parseCanon } from '../../../blockchain/src/canon.js';
import { ENDING, LIMITS_V2 } from '../../../blockchain/src/box.js';
import { RULES } from '../../../blockchain/src/limits.js';
import { NEEDS } from '../../../blockchain/game/rules.js';
import { indexOf, reelOf, withReel, refusal } from '../../../blockchain/test/tape.js';
import { oldRules, plantedPaths, reachOf } from '../lib/chain-reach.mjs';

export const name = 'chain-game';
export const description = 'The game as programs (blockchain/game, delivery 7 first and second part, by region since chain-game-regions): the recorded guard-raid battle and a short working day (gathering, hauling, eating, crafting) on two-node game chains, to the same head, heads, fuel and region digests in Node and Chromium (Era version 4 on chain version 4, Chromium-family only), the units alive and (the working day) the stocks, positions, health and needs the real game gives; the quick measurement with identical fuel in both engines and the start under the tests\' fuel bounds as stated; every recorded situation replayed by region to its fixture (busy and start to their regions\' references) with identical fuel and digests in both engines, each region\'s digest from its keys alone and changing only with its region, no key of another region, no World-wide grid, positions local to the frame; the probe raid sent as a plain move and the recorded raid equal to the one World; the ceiling of 9 regions an order may join (an order past it waits); the battles on exactly the floor share (a region\'s, and the rule\'s on one chain) with heavy orders every block: every run ok within its share, the tick carried on; milliseconds printed, not checked';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BOX = path.join(ROOT, 'blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-game-probe.mjs', 'chain-work-probe.mjs', 'chain-regions-probe.mjs', 'chain-game-worker.mjs'];
const BATTLE = 'guard-raid';
const START = 'start';
const WORKER_MS = 170000;       // the browser worker's battle, working day, cases and situations by region, at most
const REGIONS_MS = 120000;      // the Node worker thread's situations by region, at most
const TOOL_MS = 90000;          // the quick measurement tool as a child process, at most
const BATTLE_AUTHOR = 7, BATTLE_VOTER = 2;   // the defending land authors and votes, as in game.test.js
const UNREACHABLE = 'unreachable, every land';
const WORKING = 'w a 3 a land, working';     // measure.mjs's name of the working crowd of 3 a land
const TOOL_CASES = 4;           // the quick cases the tool runs: the first ones of quickJob
const QUICK_TICKS = 20;         // measure.mjs --quick: T
// the working day: the craft situation's world, its first WORK_TICKS ticks, a block a tick, compared every WORK_SNAP
const WORK_BASE = 'craft', WORK_TICKS = 300, WORK_N = 1, WORK_SNAP = 25, WORK_A = 13, WORK_B = 14;
const NEED = ['hunger', 'thirst', 'energy'];
const D = NUM.scale.pos;
// (5) the floor share: the battles and ticks a block, a share far below any floor (setup answers with the floor), the
// ticks played, the far corners the heavy orders name (world units of the fixtures)
const FLOOR_CASES = [['guard-raid', 1, 'regions'], ['guard-raid', 10, 'regions'], ['ballista', 1, 'regions'], ['ballista', 10, 'regions'], ['guard-raid', 10, 'chain'], ['ballista', 10, 'chain']];
const FLOOR_PROBE = 1000, FLOOR_TICKS = 200;
const FAR = [{ x: 1900000, z: 20000 }, { x: 20000, z: 1900000 }, { x: 960000, z: 960000 }];
// (6) a region's state must hold less than the World's walk grid alone took in a region of one land (the scale study:
// 73,729 of its 99,290 characters, blockchain/study/scale/regions/REPORT.md)
const WORLD_GRID_CHARS = 73729;
// (7) the checker's probe: land 7's guard posts 2.5 units (25,000 in the scale) nearer its north edge
const PROBE_SHIFT = 25000, PROBE_TICKS = 200, RAID_TICKS = 160;
const BROWSERS = ['chromium'];    // the chain's engines: Chromium-family only since delivery chain-era-v4

/** A bound the tests state, read from blockchain/test/game.test.js (importing it would run its tests). */
const testText = () => fs.readFileSync(path.join(BOX, 'test', 'game.test.js'), 'utf8');
function testBound(name) {
  const m = new RegExp(`export const ${name} = (\\d+);`).exec(testText());
  return m ? Number(m[1]) : NaN;
}
/** What game.test.js says the start measured since delivery chain-game-regions (the comment above the bounds). */
function statedStart() {
  const m = /\(chain-game-regions:[\s\S]*?median ([\d,]+), worst ([\d,]+)/.exec(testText());
  return m ? { median: Number(m[1].replace(/,/g, '')), worst: Number(m[2].replace(/,/g, '')) } : null;
}
const fixture = (n) => JSON.parse(fs.readFileSync(fixtureFile(n), 'utf8'));
const clean = (bag) => Object.fromEntries(Object.entries(bag || {}).filter(([, v]) => v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
const short = (x) => { const s = JSON.stringify(x); return s && s.length > 600 ? s.slice(0, 597) + '...' : s; };
const after = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
const err = (e) => String(e?.stack || e).split('\n').slice(0, 3).join(' | ');

/** The quick measurement's cases, as measure.mjs --quick builds them, and the start replayed from its fixture. */
function quickJob() {
  const named = (s) => setupOf(s.world, s.owners, 1);
  const a = named(crowd(3)), c = named(crowd(30));
  const w = crowd(3, { work: true }), wa = setupOf(w.world, w.owners, 1, undefined, { work: true });
  const add = (nm, way, n, set, extra = {}) => ({ name: nm, way, n, ticks: extra.ticks || QUICK_TICKS, plan: 'moving', setup: set, seed: 7, ...extra });
  const s = situation(START), fx = fixture(START), gate = named(situation('gate'));
  return {
    cases: [
      add('a 3 a land', 'tick', 1, a),
      add('a 3 a land', 'tick', 10, a, { ticks: 10 }),
      add('a 3 a land', 'event', 10, a, { ticks: 10 }),
      // delivery chain-game-work: 24 lands of 3 working (gathering, hauling, eating, crafting stone tools)
      add(WORKING, 'tick', 1, wa, { plan: 'working' }),
      add('start replayed', 'tick', 1, named(s), { plan: 'replay', orders: fx.orders, ticks: fx.ticks }),
      // every land but 8 sends its settlers where they cannot go: the path work stays within the share
      add(UNREACHABLE, 'tick', 1, gate, { plan: 'replay', orders: unreachableOrders(gate, LANDS.filter((p) => p !== 8), QUICK_TICKS) }),
    ],
    load: { setup: c },
  };
}

/**
 * The working day: the craft situation's world with three settlers made hungry, run in the real game for WORK_TICKS
 * ticks (the reference: at every WORK_SNAP ticks, after that tick's orders, as a block holds them after its run of the
 * rule), and the setup and orders the Era programs are given.
 */
function workJob(owners) {
  const s = situation(WORK_BASE), W = s.world;
  const of = (p) => [...W.units.values()].filter((u) => u.plotId === p);
  const [a0, a1] = of(WORK_A), [b0] = of(WORK_B);
  a0.needs.hunger = NEEDS.hunger.seekAt - 1;       // idle at home: eats at once
  a1.needs.hunger = NEEDS.hunger.seekAt + 0.5;     // gathering at the rock: eats a few ticks later
  b0.needs.hunger = NEEDS.hunger.seekAt - 1;       // the land east (8 food)
  const setup = setupOf(W, owners, WORK_N, GAME_SHARE, { work: true });
  const orders = [], snaps = [], seen = new Set();
  const crafts = { ok: 0, refused: 0 };
  const look = (t) => snaps.push({
    tick: t,
    stock: Object.fromEntries([...W.players.values()].map((p) => [p.plotId, clean(p.stock)])),
    units: [...W.units.values()].map((u) => [u.id, Math.round(u.x * D), Math.round(u.z * D), u.hp, NEED.filter((k) => k in u.needs).map((k) => u.needs[k]), clean(u.carry), u._care ? u._care.kind : null, u.state]).sort((x, y) => (x[0] < y[0] ? -1 : 1)),
  });
  for (let t = 0; t <= WORK_TICKS; t++) {
    if (t > 0) { W.tick(1); for (const u of W.units.values()) { seen.add(u.state); if (u._care) seen.add('care ' + u._care.kind); } }
    if (t < WORK_TICKS) for (const o of s.orders(W, t)) {
      const owner = W.plots[o.plot].ownerId;
      let ok = true;
      try {
        if (o.craft) W.craft(owner, o.craft.recipe, o.craft.times);
        else if (o.equip) W.equipUnit(owner, o.equip.unit, o.equip.weapon);
        else W.orderUnits(owner, o.units, o.order);
      } catch (e) { refusal(e); ok = false; }
      if (o.craft) crafts[ok ? 'ok' : 'refused']++;
      orders.push(o.craft || o.equip ? { ...o, ok } : { ...o, order: eraOrder(o.order), ok });
    }
    if (t % WORK_SNAP === 0) look(t);
  }
  return { setup, work: { ticks: WORK_TICKS, n: WORK_N, orders, snapTicks: snaps.map((x) => x.tick), foreign: { by: WORK_B, plot: WORK_A, recipe: 'plank' } }, ref: { snaps, seen, crafts } };
}

/** The least double above v. */
const nextUp = (v) => { const f = new Float64Array([v]), i = new BigInt64Array(f.buffer); i[0] += v < 0 ? -1n : 1n; return f[0]; };
/** (10) One value of the recording changed, in the way through it that the working day plays: [column, kind of column, how a row's numbers stand (tape.js), the change]. */
const TAPE_FAULTS = {
  'a need one unit in its last place higher': { table: 'units', field: 'needs.hunger', put(row) { for (let i = 1; i < row.length; i += row[i + 1] === -1 ? 3 : 2) if (row[i + 1] === -1) { const was = row[i + 2]; row[i + 2] = nextUp(was); return [was, row[i + 2]]; } return null; } },
  'one good more in a stock': { table: 'players', field: 'stock.wood', put(row) { if (row.length < 3) return null; const was = row.at(-1); row[row.length - 1] = was + 1; return [was, was + 1]; } },
};
/** (10) The working day played on the recording with that one value changed: {id, was, now, job}, of the first way and row whose change the day reads; null when none is. */
function faultyDay(owners, wj, { table, field, put }) {
  const { seed } = situation(WORK_BASE).world, key = Object.values(indexOf().files).flatMap((f) => f.holds).find((k) => k === `World {"seed":${seed}}`), runs = reelOf(key).runs.length;
  for (let n = 0; n < runs; n++) {
    const rows = (reel) => (reel.runs[n].cols || []).filter((c) => c[0] === table && c[1] === field).flatMap((c) => c[3]);
    for (let k = 0; k < rows(reelOf(key)).length; k++) {
      const reel = reelOf(key), row = rows(reel)[k], put1 = put(row); if (!put1) continue;
      const job = withReel(key, reel, () => workJob(owners));
      if (stable(job.ref.snaps) !== stable(wj.ref.snaps)) return { id: row[0], was: put1[0], now: put1[1], job };
      break; // (another way: this one is not the day's, or nothing it shows changed)
    }
  }
  return null;
}

/** (6) Every recorded situation as the regions probe takes it, and its reference (busy and start: their regions'). */
function regionsJob() {
  return SITUATIONS.map((nm) => {
    const exact = REGIONED.includes(nm);
    const fx = exact ? JSON.parse(fs.readFileSync(regionsFile(nm), 'utf8')) : fixture(nm), s = situation(nm);
    return { input: { name: nm, setup: setupOf(s.world, s.owners, 1), ticks: fx.ticks, orders: fx.orders, snapTicks: fx.snaps.map((x) => x.tick) }, fx, exact };
  });
}

/** What must be the same in every engine of a measured case: everything but the milliseconds. */
const fuelPrint = (c) => ({
  name: c.name, way: c.way, n: c.n, ticks: c.ticks, units: c.units, state: c.state,
  runs: c.runs.map((x) => [x.ending, x.fuel, x.keys, x.chars, x.memory]),
  orders: { count: c.orders.count, fuel: c.orders.fuel, refused: c.orders.refused, units: c.orders.units },
});
const msOf = (c) => { const s = spread(c.runs.map((x) => x.ms + x.msApply + x.msDigest)); return { median: +s.median.toFixed(2), worst: +s.worst.toFixed(2), mean: +s.mean.toFixed(2) }; };
const fuelOf = (c) => { const s = spread(c.runs.map((x) => x.fuel)); return { median: s.median, worst: s.worst }; };
/** What the regions probe gives that must be the same in every engine. */
const regionPrint = (x) => { const { ms, ...rest } = x; return rest; };

/** Serves blockchain/src and blockchain/game read-only (no file that imports the game or Node), the probes, the worker and an empty page. */
async function staticServer() {
  const allowed = /^\/(src\/[A-Za-z0-9._-]+\.js|game\/(load|chain-game|measure-core)\.js|game\/(game|move)\.era)$/;
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-game</title>');
    if (SERVED.includes(rel.slice(1))) return send('text/javascript', fs.readFileSync(path.join(LIB, rel.slice(1))));
    const file = path.join(BOX, rel);
    if (!allowed.test(rel) || rel.includes('..') || !file.startsWith(BOX + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    send(rel.endsWith('.era') ? 'text/plain; charset=utf-8' : 'text/javascript', fs.readFileSync(file));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  if (srv.address().port === 3000) throw new Error('port 3000 is not ours');
  return { srv, base: `http://127.0.0.1:${srv.address().port}` };
}
/** In the page: starts the worker and keeps its answer in window.__chainGame (returns at once: Node goes on meanwhile). */
function startWorker({ url, message, ms }) {
  window.__chainGame = new Promise((resolve) => {
    const w = new Worker(url, { type: 'module' });
    const done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); };
    const timer = setTimeout(() => done({ ok: false, error: `no answer within ${ms} ms` }), ms);
    w.onmessage = (e) => done(e.data);
    w.onerror = (e) => done({ ok: false, error: 'worker error: ' + (e.message || 'unknown') });
    w.postMessage(message);
  });
  return true;
}
/** `node blockchain/game/measure.mjs --quick --out FILE`: {code, out, report}. */
function runTool(outFile) {
  return new Promise((resolve) => {
    const cp = spawn(process.execPath, [path.join(BOX, 'game', 'measure.mjs'), '--quick', '--out', outFile], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    cp.stdout.on('data', (d) => { out += d; });
    cp.stderr.on('data', (d) => { out += d; });
    const timer = setTimeout(() => cp.kill('SIGKILL'), TOOL_MS);
    cp.on('close', (code, signal) => {
      clearTimeout(timer);
      let report = null;
      try { report = JSON.parse(fs.readFileSync(outFile, 'utf8')); } catch { /* checked by the caller */ }
      resolve({ code, signal, out, report });
    });
  });
}
/** (6) in Node: the regions probe in a worker thread of its own. */
function regionsInNode(cases) {
  return new Promise((resolve) => {
    const w = new NodeWorker(new URL('../lib/chain-regions-node.mjs', import.meta.url), { workerData: { cases } });
    const timer = setTimeout(() => { w.terminate(); resolve({ error: `no answer within ${REGIONS_MS} ms` }); }, REGIONS_MS);
    w.once('message', (m) => { clearTimeout(timer); w.terminate(); resolve(m); });
    w.once('error', (e) => { clearTimeout(timer); resolve({ error: err(e) }); });
  });
}

/** The battle's checks against the fixture (each engine), and against Node's run (the browsers). */
function battleChecks(r, E, x, fx, battle, node) {
  const tick0 = (battle.orders.filter((o) => o.tick === 0)).length;
  r.ok(`${E}: the setup Node built names the battle's land keys as owners`, x.ownersMatch);
  r.equal(`${E}: the battle's genesis is of chain version ${GAME_CHAIN_VERSION} with Era version ${GAME_ERA} (the box's path search)`, x.genesis, { chain: GAME_CHAIN_VERSION, era: GAME_ERA });
  r.equal(`${E}: blocks of the battle (setup, proposal, ballot and tick 0, then a tick a block)`, x.blocks, fx.ticks + 3);
  r.equal(`${E}: the head's height`, x.head.height, fx.ticks + 3);
  r.equal(`${E}: blocks the two nodes did not agree on`, x.disagree, 0);
  r.equal(`${E}: the checker node ends on the author's head`, x.checkerHead, x.head);
  r.equal(`${E}: the setup's receipts [ending, reason] (the World's own, each of the ${NUM.world.plots} regions, the seal)`, x.setupReceipts, Array(2 + NUM.world.plots).fill([0, 0]));
  r.equal(`${E}: block 3 holds the ballot and tick 0's ${tick0} orders, ok, then another land's order refused 214`, x.tick0Receipts, [...Array(tick0 + 1).fill([0, 0]), [1, 214]]);
  r.equal(`${E}: no rule runs before it is in force (blocks 1 to 3)`, x.rulesBeforeForce, [0, 0, 0]);
  r.ok(`${E}: the rule runs once at every block from block 4 (${fx.ticks} blocks)`, x.rulesPerBlock.length === fx.ticks && x.rulesPerBlock.every((n) => n === 1), x.rulesPerBlock.filter((n) => n !== 1).length + ' blocks without exactly one');
  r.ok(`${E}: every tick of the battle ends ok`, x.endings.every((e) => e === ENDING.ok), JSON.stringify(x.endings.map((e, i) => [i + 1, e]).filter(([, e]) => e !== 0).slice(0, 5)));
  r.atMost(`${E}: the battle's worst tick's fuel (the genesis' share GAME_FUEL.ruleShare)`, Math.max(...x.fuel), GAME_FUEL.ruleShare);
  r.equal(`${E}: orders refused after tick 0 (as the game refused them)`, x.refusedOrders, battle.orders.filter((o) => o.tick > 0 && o.ordered === 0).length);
  r.equal(`${E}: the World's progress at the end (every region ended tick ${fx.ticks}, none in progress)`, x.progress, [fx.ticks, 0, 0, 0]);
  const want = fx.snaps.map((s) => [s.tick, s.units.map((u) => u[0]).sort()]);
  const wrong = want.filter(([t, ids], i) => !x.aliveAt[i] || x.aliveAt[i][0] !== t || stable(x.aliveAt[i][1]) !== stable(ids)).map(([t]) => t);
  r.ok(`${E}: the units alive at every one of the fixture's ${want.length} snapshots are the game's`, x.aliveAt.length === want.length && wrong.length === 0, `differ at ticks ${wrong.slice(0, 8).join(', ')}`);
  const deadAtEnd = fx.kills.map((k) => k[1]);
  r.ok(`${E}: the ${deadAtEnd.length} units the game killed are not alive at the end`, deadAtEnd.length > 0 && deadAtEnd.every((id) => !x.aliveAt.at(-1)[1].includes(id)), JSON.stringify(deadAtEnd));
  r.equal(`${E}: every region's digest and the World's on the checker node (from its own pairs) = the author's`, x.checkerDigests, x.authorDigests);
  r.ok(`${E}: the battle's ${NUM.world.plots} region digests are each their own`, new Set(x.authorDigests.regions).size === NUM.world.plots);
  if (node) {
    r.equal(`${E}: the battle's head = Node's`, x.head, node.head);
    r.equal(`${E}: the hash of every block's hash and state digest = Node's`, x.headsHash, node.headsHash);
    r.equal(`${E}: the rule's fuel at every block = Node's`, x.fuel, node.fuel);
    r.equal(`${E}: the battle's region digests and World digest at the end = Node's`, x.authorDigests, node.authorDigests);
  }
}

/** The working day's checks against the game's run (each engine), and against Node's run (the browsers). */
function workChecks(r, E, x, job, node) {
  const { work, ref } = job;
  const blocks = 3 + work.ticks / work.n;
  r.ok(`${E}: the working day's setup names the land keys as owners`, x.ownersMatch);
  r.equal(`${E}: the working day's genesis is of chain version ${GAME_CHAIN_VERSION} with Era version ${GAME_ERA}`, x.genesis, { chain: GAME_CHAIN_VERSION, era: GAME_ERA });
  r.equal(`${E}: the working day's blocks (setup, proposal, ballot and tick 0, then a tick a block) and the head's height`, [x.blocks, x.head.height], [blocks, blocks]);
  r.equal(`${E}: working-day blocks the two nodes did not agree on`, x.disagree, 0);
  r.equal(`${E}: the working day's checker node ends on the author's head`, x.checkerHead, x.head);
  r.ok(`${E}: the working day's setup receipts (the World's own, every region, the seal) all ok`, x.setupReceipts.length === 2 + NUM.world.plots && x.setupReceipts.every((q) => q[0] === 0), short(x.setupReceipts));
  r.equal(`${E}: the working day's ballot, and land ${work.foreign.by}'s key crafting from land ${work.foreign.plot}'s stock refused 214`, [x.ballot, x.foreign], [[0, 0], [1, 214]]);
  r.equal(`${E}: the working day: no rule before it is in force (blocks 1 to 3)`, x.rulesBeforeForce, [0, 0, 0]);
  r.ok(`${E}: the working day: the rule runs once at every block from block 4, every run ok within GAME_FUEL.ruleShare`, x.rulesPerBlock.length === work.ticks / work.n && x.rulesPerBlock.every((n) => n === 1) && x.endings.every((e) => e === ENDING.ok) && Math.max(...x.fuel) <= GAME_FUEL.ruleShare,
    short({ notOne: x.rulesPerBlock.filter((n) => n !== 1).length, notOk: x.endings.filter((e) => e !== ENDING.ok).length, worst: Math.max(...x.fuel) }));
  const late = x.ticksAt.map((t, i) => [i + 4, t]).filter(([b, t]) => stable(t) !== stable([(b - 3) * work.n, 0, 0, 0]));
  r.ok(`${E}: the working day: the World's progress advances by ${work.n} whole tick at every block (no tick carried over, none in progress)`, late.length === 0 && x.ticksAt.length === work.ticks / work.n, short(late.slice(0, 5)));
  const given = work.orders.map((o) => [o.tick, o.craft ? 'craft' : o.equip ? 'equip' : 'order', o.ok]);
  const got = x.receipts.map((q) => [q[0], q[1], q[2] === ENDING.ok]);
  r.equal(`${E}: every one of the ${given.length} recorded orders, crafts and weapons taken or refused as the game took or refused it`, got, given);
  r.equal(`${E}: the working day's snapshots (every ${WORK_SNAP} ticks, ticks 0 to ${work.ticks})`, x.snaps.map((s) => s.tick), ref.snaps.map((s) => s.tick));
  const stock = [], alive = [], units = [];
  let worst = 0;
  ref.snaps.forEach((g, i) => {
    const e = x.snaps[i];
    if (!e) return;
    for (const p of LANDS) if (stable(g.stock[p] || {}) !== stable(e.stock[p] || {})) stock.push([g.tick, p, g.stock[p], e.stock[p]]);
    const gi = g.units.map((u) => u[0]), ei = e.units.map((u) => u[0]);
    if (stable(gi) !== stable(ei)) { alive.push([g.tick, gi.filter((id) => !ei.includes(id)), ei.filter((id) => !gi.includes(id))]); return; }
    g.units.forEach((u, j) => {
      const v = e.units[j], d = Math.hypot(u[1] - v[1], u[2] - v[2]);
      worst = Math.max(worst, d);
      const f = [];
      if (d > POSITION_ERROR) f.push('position');
      if (u[3] !== v[3]) f.push('health');
      if (stable(u[4]) !== stable(v[4])) f.push('needs');
      if (stable(u[5]) !== stable(v[5])) f.push('load');
      if (u[6] !== v[6]) f.push('care');
      if (u[7] !== v[7]) f.push('state');
      if (f.length) units.push([g.tick, u[0], f, { game: u, era: v }]);
    });
  });
  r.equal(`${E}: the working day: every land's stock at every snapshot = the game's (exact)`, stock.slice(0, 4), []);
  r.equal(`${E}: the working day: the units alive at every snapshot = the game's`, alive.slice(0, 4), []);
  r.equal(`${E}: the working day: every unit's position within ${POSITION_ERROR} (0.01 of a world unit), health and needs exactly the game's doubles, its load, care and state = the game's, at every snapshot`, units.slice(0, 4), []);
  r.metric(`${E.toLowerCase()}WorkWorstPosition`, worst);
  if (node) {
    r.equal(`${E}: the working day's head = Node's`, x.head, node.head);
    r.equal(`${E}: the working day: the hash of every block's hash = Node's`, x.headsHash, node.headsHash);
    r.equal(`${E}: the working day: the rule's fuel at every block = Node's`, x.fuel, node.fuel);
    r.equal(`${E}: the working day: receipts and snapshots = Node's`, stable({ receipts: x.receipts, snaps: x.snaps }), stable({ receipts: node.receipts, snaps: node.snaps }));
    r.equal(`${E}: the working day's region digests and World digest at the end = Node's`, x.digests, node.digests);
  }
}

/** (6) A recorded situation by region against its reference (each engine), and against Node's run (the browsers). */
function regionChecks(r, E, x, job, node, HP_ERROR) {
  const { fx, exact } = job, C = `${E}: ${x.name} by region`;
  if (x.setup[0] !== 0) { r.equal(`${C}: setup`, x.setup, [0, '']); return; }
  r.equal(`${C}: runs that did not end ok within their count and share (k shares of a region), or read outside their group`, x.runsBad, []);
  r.equal(`${C}: ticks not ended whole in their run (a tick a block)`, x.notWhole, []);
  r.equal(`${C}: the units killed and the parts and stations destroyed, at their ticks, by their lands = the ${exact ? 'regions\' reference' : 'game'}'s`, [x.kills, x.destroyed], [fx.kills, fx.destroyed]);
  const ordersWant = fx.orders.map((o) => (o.ordered === 0 ? [o.tick, ENDING.fault] : [o.tick, ENDING.ok, o.ordered]));
  r.equal(`${C}: every order refused as the game refused it, or taken by as many units`, x.orders.map((o) => (o[1] === ENDING.ok ? [o[0], o[1], o[2]] : [o[0], o[1]])), ordersWant);
  r.equal(`${C}: the snapshot ticks`, x.snaps.map((s) => s[0]), fx.snaps.map((s) => s.tick));
  const diff = [];
  let worst = 0;
  fx.snaps.forEach((s, i) => {
    const e = x.snaps[i];
    if (!e) return;
    const mine = new Map(e[1].map((u) => [u[0], u]));
    if (stable([...mine.keys()].sort()) !== stable(s.units.map((u) => u[0]).sort())) { diff.push([s.tick, 'alive']); return; }
    for (const [id, gx, gz, hp, state, order, ret] of s.units) {
      const u = mine.get(id), d = Math.hypot(u[1] - gx, u[2] - gz);
      worst = Math.max(worst, d);
      const f = [];
      if (d > (exact ? 0 : POSITION_ERROR)) f.push('position');
      if (Math.abs(u[3] - hp) > HP_ERROR) f.push('health');
      if (u[4] !== state) f.push('state');
      if (u[5] !== order) f.push('order');
      if (u[6] !== ret) f.push('last hit by');
      if (f.length) diff.push([s.tick, id, f, u, [gx, gz, hp, state, order, ret]]);
    }
  });
  r.equal(`${C}: at every snapshot the units alive, each one's position (${exact ? 'exactly' : `within ${POSITION_ERROR}`}), health (within ${HP_ERROR} thousandth), state, order and last hit by = the ${exact ? 'regions\' reference' : 'game'}'s`, diff.slice(0, 4), []);
  r.metric(`${E.toLowerCase()}RegionsWorstPosition_${x.name}`, worst);
  r.equal(`${C}: [tick, region] whose digest (from its pairs alone) changed in a tick where no run was its group's`, x.outsideRuns, []);
  r.equal(`${C}: [tick, land, region] whose digest changed by an order of another land`, x.outsideOrder, []);
  // (the crater's region changes only when a group joins it: its progress is its group's; metric only)
  r.metric(`${E.toLowerCase()}RegionsCraterChanged_${x.name}`, x.craterChanged);
  r.ok(`${C}: every region's digest compared at every tick, some changed and some kept (${x.changedByTicks} region-ticks changed, ${x.unchangedRegionTicks} kept)`, x.changedByTicks + x.unchangedRegionTicks === x.ticks * NUM.world.plots && x.changedByTicks > 0 && x.unchangedRegionTicks > 0);
  r.equal(`${C}: [tick, region] whose digest handed only its own pairs differs from the World's reader's`, x.alone, []);
  r.equal(`${C}: snapshot ticks where the World's digest made again from the regions' digests and its own keys differs`, x.world, []);
  r.equal(`${C}: keys that are neither one of the World's eight own nor of a form of a region (one key a unit, node, station, shot, heap; tiles of its frame)`, x.keys, []);
  r.equal(`${C}: units not under their land's region (or in two), nodes and heaps not under the region whose ground holds them`, x.owners, []);
  r.equal(`${C}: positions outside their region's frame (a unit or shot -1 to 2 frames, a node, station, heap within it)`, x.positions, []);
  r.ok(`${C}: a region's walk grid at most its frame's ${x.tiles.count} tiles of ${NUM.nav.tile} cells (most held: ${x.tiles.most}), not the World's ${NUM.nav.cells * NUM.nav.cells} cells`, x.tiles.most > 0 && x.tiles.most <= x.tiles.count && x.tiles.count * NUM.nav.tile < NUM.nav.cells * NUM.nav.cells);
  r.below(`${C}: the largest region's state in characters (the World's grid alone took ${WORLD_GRID_CHARS} in the study's region)`, x.regionChars, WORLD_GRID_CHARS);
  if (node) {
    r.equal(`${C}: the fuel of every run, the digest of every region at every tick, the snapshots, results and checks = Node's`, regionPrint(x), regionPrint(node));
  }
}

/** (7) The same orders by region and as one group (num.region.one): the differences. `orders` in world coordinates. */
function sameAsOne(game, nm, orders, ticks) {
  const numOf = (one) => ({ ...NUM, region: { ...NUM.region, one } });
  const world = (one) => { const s = situation(nm), g = new GameWorld({ game }); const su = g.setup({ ...setupOf(s.world, s.owners, 1), num: numOf(one) }); if (su.ending !== 0) throw new Error(su.text); return g; };
  const A = world(false), B = world(true);
  const out = { diff: [], largest: 0, compared: 0, kills: 0, joinedAt: null, notOk: 0, regionsCompared: 0 };
  const strip = (pairs) => pairs.filter(([k]) => !/\/(j|c)$/.test(k)).map((p) => p.join(' ')).join('\n');
  for (let t = 0; t <= ticks; t++) {
    if (t > 0) {
      const ra = A.tick(t), rb = B.tick(t);
      if (ra.ending !== 0 || rb.ending !== 0 || ra.result.miss !== 0) out.notOk++;
      const l = Math.max(...ra.runs.map((x) => x.rs.length));
      if (l >= 2 && out.joinedAt === null) out.joinedAt = t;
      out.largest = Math.max(out.largest, l);
      out.kills += ra.result.ev.filter((e) => e[0] === 'kill').length;
      if (canon(ra.result.ev) !== canon(rb.result.ev)) out.diff.push([t, 'events']);
      const ua = A.units(), ub = B.units();
      if (ua.size !== ub.size) out.diff.push([t, 'units', ua.size, ub.size]);
      for (const [id, u] of ub) { out.compared++; if (canon(ua.get(id)) !== canon(u)) out.diff.push([t, id]); }
      if (t % 25 === 0 || t === ticks) for (let q = 0; q < NUM.world.plots; q++) { out.regionsCompared++; if (strip(A.regionPairs(q)) !== strip(B.regionPairs(q))) out.diff.push([t, 'region', q]); }
    }
    for (const o of orders.filter((x) => x.tick === t)) {
      const a = A.order(o.plot, o.units, o.order, ownerName(o.plot)), b = B.order(o.plot, o.units, o.order, ownerName(o.plot));
      if (a.ending !== b.ending) out.diff.push([t, 'order', a.ending, b.ending]);
    }
  }
  out.diffs = out.diff.length;
  out.diff = out.diff.slice(0, 4);
  return out;
}

export async function run(ctx) {
  const r = new Report();
  const log = ctx?.log || console.log;
  const t0 = performance.now();
  const game = fs.readFileSync(path.join(BOX, 'game', 'game.era'), 'utf8');
  const move = fs.readFileSync(path.join(BOX, 'game', 'move.era'), 'utf8');
  const START_TICK_FUEL = testBound('START_TICK_FUEL'), START_WORST_FUEL = testBound('START_WORST_FUEL'), HP_ERROR = testBound('HP_ERROR');
  r.ok('the fuel bounds of the 24-land start are stated in blockchain/test/game.test.js', START_TICK_FUEL > 0 && START_WORST_FUEL > START_TICK_FUEL, `${START_TICK_FUEL}, ${START_WORST_FUEL}`);
  r.ok('game.test.js states its error of health (HP_ERROR)', HP_ERROR >= 0, String(HP_ERROR));
  const stated = statedStart();
  r.ok('game.test.js states what the start measured since delivery chain-game-regions (median, worst)', !!stated, 'no "median N, worst M" after "chain-game-regions"');
  r.metric('bounds', { START_TICK_FUEL, START_WORST_FUEL, stated, ruleShare: GAME_FUEL.ruleShare, chainShare: RULES.share, ceiling: NUM.region.ceiling });

  // ---------------------------------------------------------------- the inputs, built in Node from the game
  const fx = fixture(BATTLE);
  const keys = new Map();
  for (const p of LANDS) keys.set(p, await ed25519.signer(hash(landSeed(p))));
  const owners = {};
  for (const p of LANDS) owners[p] = keys.get(p).pub;
  const setup = setupOf(situation(BATTLE).world, owners, 1);
  const first7 = fx.orders.find((o) => o.plot === BATTLE_AUTHOR);
  const battle = {
    ticks: fx.ticks, orders: fx.orders, snaps: fx.snaps.map((s) => [s.tick, s.units.map((u) => u[0])]),
    author: BATTLE_AUTHOR, voter: BATTLE_VOTER, foreign: { by: BATTLE_VOTER, plot: BATTLE_AUTHOR, unit: first7.units[0] },
  };
  r.ok(`the battle's fixture has kills and orders of land ${BATTLE_AUTHOR}`, fx.kills.length > 0 && !!first7);
  const tw = performance.now();
  const wj = workJob(owners);
  const gameMs = Math.round(performance.now() - tw);
  {
    // the working day does what it is for, in the game: gathering, hauling, eating from the stock, crafting
    const seen = wj.ref.seen, sn = wj.ref.snaps, A = (s) => s.stock[WORK_A];
    r.ok('the working day (the game): settlers harvest, haul, look after their hunger and eat', ['harvesting', 'hauling', 'eating', 'care eat'].every((k) => seen.has(k)), [...seen].join(', '));
    r.ok(`the working day (the game): crafts made and crafts refused (${wj.ref.crafts.ok} made, ${wj.ref.crafts.refused} refused)`, wj.ref.crafts.ok >= 8 && wj.ref.crafts.refused >= 4);
    r.ok(`the working day (the game): land ${WORK_A}'s food falls (eaten from its stock) and its wood and stone rise between two snapshots (delivered into it)`,
      (A(sn.at(-1)).food || 0) < (A(sn[0]).food || 0) && ['wood', 'stone'].every((k) => sn.some((s, i) => i > 0 && (A(s)[k] || 0) > (A(sn[i - 1])[k] || 0))), short(sn.map((s) => [s.tick, A(s).wood, A(s).stone, A(s).food])));
  }
  const job = quickJob();
  const rj = regionsJob();
  r.equal('the recorded situations replayed by region (situations.mjs SITUATIONS), busy and start against their regions\' references', [rj.map((x) => x.input.name).sort(), rj.filter((x) => x.exact).map((x) => x.input.name).sort()], [[...SITUATIONS].sort(), ['busy', 'start']]);
  const ms = { workGame: gameMs };
  r.metric('ms', ms);

  // ---------------------------------------------------------------- started now, run beside the Node parts below
  const outFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-verify-game-')), 'quick.json');
  const t1 = performance.now();
  const toolDone = runTool(outFile).then((x) => { ms.tool = Math.round(performance.now() - t1); return x; });
  const regionsDone = regionsInNode(rj.map((x) => x.input)).then((x) => { ms.nodeRegions = Math.round(performance.now() - t1); return x; });
  const engines = {};
  r.metric('engines', engines);
  let pw = null, srv = null, base = null;
  const browsers = [];
  if (ctx?.browser === false) engines.all = 'skipped (--no-browser)';
  else {
    try { pw = await import('playwright-core'); } catch (e) { r.ok('playwright-core is installed', false, e.message); }
    if (pw) ({ srv, base } = await staticServer());
    for (const engine of pw ? BROWSERS : []) {
      if (!engineOn(engine)) { engines[engine] = 'not run (--engine)'; continue; }
      try {
        const browser = (await launch(pw[engine])).browser;
        engines[engine] = `${engine} ${browser.version()}`;
        log(engines[engine]);
        const page = await browser.newPage();
        page.setDefaultTimeout(WORKER_MS + 10000);
        const errs = [];
        page.on('pageerror', (e) => errs.push(e.message));
        page.on('console', (m) => { if (m.type() === 'error') errs.push(`console: ${m.text()}`); });
        await page.goto(`${base}/page.html`);
        const message = { battle, setup, lands: LANDS, work: { setup: wj.setup, work: wj.work }, cases: job.cases, load: job.load, regions: rj.map((x) => x.input) };
        const tb = performance.now();
        await page.evaluate(startWorker, { url: '/chain-game-worker.mjs', message, ms: WORKER_MS });
        browsers.push({ engine, browser, page, errs, done: page.evaluate(() => window.__chainGame).then((w) => ({ w, totalMs: Math.round(performance.now() - tb) }), (e) => ({ w: { ok: false, error: String(e?.message || e) }, totalMs: 0 })) });
      } catch (e) {
        r.ok(`a cached ${engine} starts and its worker begins`, false, String(e?.message || e).split('\n')[0]);
      }
    }
  }

  // ---------------------------------------------------------------- Node
  let node = null;
  try {
    const x = await battleProbe({ GameChain, GameReader, parseCanon, ed25519, hash, game, setup, battle, lands: LANDS });
    battleChecks(r, 'Node', x, fx, battle, null);
    const w = await workProbe({ GameChain, GameReader, parseCanon, ed25519, hash, game, setup: wj.setup, work: wj.work, lands: LANDS, landSeed });
    workChecks(r, 'Node', w, wj, null);
    const cases = [];
    for (const c of job.cases) cases.push(await measureCase({ ...c, game, move }));
    const load = loadCost({ ...job.load, game });
    node = { battle: x, work: w, cases, load };
    log(`Node: battle ${x.blocks} blocks, head ${x.head.hash.slice(0, 16)}, ${x.ms} ms (${x.msPerBlock.toFixed(2)} ms a block); working day ${w.blocks} blocks, head ${w.head.hash.slice(0, 16)}, ${w.ms} ms (${w.msPerBlock.toFixed(2)} ms a block)`);
  } catch (e) {
    r.ok('Node: the battle, the working day and the quick cases ran to the end', false, err(e));
  }
  if (node) {
    r.metric('battle', { head: node.battle.head, blocks: node.battle.blocks, fuel: spread(node.battle.fuel) });
    r.metric('work', { head: node.work.head, blocks: node.work.blocks, fuel: spread(node.work.fuel) });
    for (const c of node.cases) r.ok(`Node: every run of the case "${c.name}" (${c.way}, ${c.n} a block) ends ok`, c.runs.length > 0 && c.runs.every((x) => x.ending === ENDING.ok), JSON.stringify(c.runs.map((x) => x.ending)));
    const wc = node.cases.find((c) => c.name === WORKING);
    r.ok(`Node: the case "${WORKING}": the lands give gather orders and crafts (${wc.orders.count}), most taken`, wc.orders.count >= 72 && wc.orders.refused < wc.orders.count / 2, short(wc.orders));
    const st = node.cases.find((c) => c.name === 'start replayed');
    const sf = fuelOf(st);
    r.metric('startFuel', sf);
    r.equal('the 24-land start replayed: ticks measured', st.runs.length, fixture(START).ticks);
    r.atMost('the 24-land start: median fuel of a tick, every group\'s run summed (START_TICK_FUEL)', sf.median, START_TICK_FUEL);
    r.atMost('the 24-land start: worst fuel of a tick, every group\'s run summed (START_WORST_FUEL)', sf.worst, START_WORST_FUEL);
    r.equal('the 24-land start: the median and worst fuel of a tick game.test.js states (delivery chain-game-regions) = the measured ones', stated, { median: sf.median, worst: sf.worst });
    // delivery chain-box-paths: the box searches the paths; the bounds restated to each new measure, with the margin of before
    const MARGIN = 1.5, ERA_SEARCH_WORST = 1983243;   // the start's worst tick with the search in Era (delivery chain-game-move)
    r.below('START_WORST_FUEL restated below the worst tick the Era search took (1,983,243)', START_WORST_FUEL, ERA_SEARCH_WORST);
    r.atMost(`START_WORST_FUEL over the measured worst tick (${sf.worst}): the margin of before`, START_WORST_FUEL / sf.worst, MARGIN);
    r.atMost(`START_TICK_FUEL over the measured median tick (${sf.median}): the margin of before`, START_TICK_FUEL / sf.median, MARGIN);
    const un = node.cases.find((c) => c.name === UNREACHABLE);
    r.atMost(`${UNREACHABLE}: the worst tick's fuel, every group's run summed (GAME_FUEL.ruleShare)`, fuelOf(un).worst, GAME_FUEL.ruleShare);
    const moving = node.cases[0];
    r.atMost('the quick case "a 3 a land" (all moving): worst fuel of a tick (START_WORST_FUEL)', fuelOf(moving).worst, START_WORST_FUEL);
    r.metric('quickFuel', node.cases.map((c) => ({ name: c.name, way: c.way, n: c.n, ...fuelOf(c), orders: c.orders.count ? Math.round(c.orders.fuel / c.orders.count) : 0, state: c.state })));
    r.metric('loadFuel', node.load.fuel);
    ms.node = { battleMsPerBlock: +node.battle.msPerBlock.toFixed(2), workMsPerBlock: +node.work.msPerBlock.toFixed(2), cases: node.cases.map((c) => ({ name: c.name, way: c.way, n: c.n, ...msOf(c) })), load: +node.load.ms.toFixed(2) };
    log(`Node ms a block: ${ms.node.cases.map((c) => `${c.name} (${c.way} ${c.n}): ${c.median} / ${c.worst}`).join('; ')}`);
  }

  // ---------------------------------------------------------------- (4) the chain's default share, a region's
  try {
    const share = {};
    for (const nm of ['start replayed', UNREACHABLE]) {
      const c = job.cases.find((x) => x.name === nm), g = new GameWorld({ game });
      const su = g.setup({ ...c.setup, n: 1, share: RULES.share });
      r.equal(`on the chain's default share (${RULES.share}) a region's, "${nm}": setup`, [su.ending, su.text || ''], [0, su.text || '']);
      const byTick = new Map();
      for (const o of c.orders) { if (!byTick.has(o.tick)) byTick.set(o.tick, []); byTick.get(o.tick).push(o); }
      const notOk = [];
      let worst = 0, runs = 0;
      for (let t = 1; t <= c.ticks; t++) {
        for (const o of byTick.get(t - 1) || []) g.order(o.plot, o.units, o.order, c.setup.owners[o.plot]);
        const x = g.tick(t);
        if (x.ending !== 0) notOk.push([t, x.ending, x.text]);
        for (const y of x.runs) { runs++; worst = Math.max(worst, y.fuel); if (!(y.ending === 0 && y.fuel <= y.f && y.f <= y.share && y.share === Math.min(NUM.region.cap, y.rs.length * RULES.share) && y.miss === 0)) notOk.push([t, y.rs, y.ending, y.fuel, y.f, y.share]); }
      }
      r.equal(`on the chain's default share "${nm}": runs that do not end ok within their count and k shares of ${RULES.share} (at most num.region.cap), or read outside their group`, notOk.slice(0, 3), []);
      r.ok(`on the chain's default share "${nm}": the World went on (${g.progress()[0]} of ${c.ticks} ticks ended, ${runs} runs)`, g.progress()[0] > 0 && runs > 0, short(g.progress()));
      share[nm] = { worstRun: worst, runs, ticks: g.progress()[0] };
    }
    r.metric('defaultShare', share);
  } catch (e) {
    r.ok('Node: the start on the default share ran to the end', false, err(e));
  }

  // ---------------------------------------------------------------- (5) the floor share (delivery chain-era-v4, by region)
  {
    const tf = performance.now(), floors = {};
    for (const [nm, n, mode] of FLOOR_CASES) {
      const C = `the floor share, "${nm}" at ${n} a block${mode === 'chain' ? ', on one chain (the rule\'s one run)' : ''}`;
      try {
        const set = (share) => { const s = situation(nm); return setupOf(s.world, s.owners, n, share); };
        let floor, under, g, su;
        if (mode === 'regions') {
          const probe = new GameWorld({ game }).setup(set(FLOOR_PROBE));
          const m = /one run may need (\d+)/.exec(probe.text || '');
          floor = m ? Number(m[1]) : NaN;
          r.ok(`${C}: setup on a region's share of ${FLOOR_PROBE} is refused, naming what one run may need (the floor)`, probe.ending === ENDING.fault && floor > FLOOR_PROBE, short([probe.ending, probe.text]));
          if (!(floor > FLOOR_PROBE)) continue;
          under = new GameWorld({ game }).setup(set(floor - 1));
          g = new GameWorld({ game }); su = g.setup(set(floor));
        } else {
          const probe = new GameWorld({ game, mode, share: 1 }).setup(set(RULES.share));
          const m = /the rule's share cannot hold a run of every region: it may need (\d+)/.exec(probe.text || '');
          floor = m ? Number(m[1]) : NaN;
          r.ok(`${C}: setup on a rule's share of 1 is refused, naming what the rule's run may need (every region's floor)`, probe.ending === ENDING.fault && floor > RULES.share, short([probe.ending, probe.text]));
          if (!(floor > 1)) continue;
          under = new GameWorld({ game, mode, share: floor - 1 }).setup(set(RULES.share));
          g = new GameWorld({ game, mode, share: floor }); su = g.setup(set(RULES.share));
        }
        r.equal(`${C}: setup refused one unit under the floor (${floor - 1}), taken on the floor (${floor})`, [under.ending, su.ending], [ENDING.fault, ENDING.ok]);
        if (su.ending !== ENDING.ok) continue;
        const fxn = fixture(nm), runs = Math.ceil(FLOOR_TICKS / n), first = g.progress()[0];
        let at = g.progress(), split = 0, inside = 0, heavy = 0, heavyRefused = 0, waits = 0, worst = 0, largest = 0;
        const notOk = [], over = [], stuck = [], notWhole = [];
        for (let b = 1; b <= runs; b++) {
          const x = g.tick(b), now = g.progress();
          if (x.ending !== ENDING.ok) notOk.push([b, x.ending, x.reason, x.text]);
          if (mode === 'regions') {
            for (const y of x.runs) {
              worst = Math.max(worst, y.fuel);
              largest = Math.max(largest, y.rs.length);
              if (!(y.ending === ENDING.ok && y.fuel <= y.f && y.f <= y.share && y.share === Math.min(LIMITS_V2.fuel, y.rs.length * floor) && y.miss === 0)) over.push([b, y.rs, y.ending, y.fuel, y.f, y.share]);
            }
          } else {
            worst = Math.max(worst, x.fuel);
            if (!(x.fuel <= floor && x.result && x.result.miss === 0)) over.push([b, x.fuel, x.result && x.result.miss]);
          }
          if (!after(now, at)) stuck.push([b, at, now]);
          if (mode === 'regions' && !(now[0] === at[0] + n && now[1] === 0 && now[2] === 0 && now[3] === 0)) notWhole.push([b, at, now]);
          if (x.result && x.result.ok < n) split++;
          if (now[1] !== 0 || now[2] !== 0 || now[3] !== 0) inside++;
          at = now;
          for (const o of fxn.orders.filter((y) => Math.ceil(y.tick / n) === b)) g.order(o.plot, o.units, o.order, ownerName(o.plot));
          // heavy orders: every land sends every living settler of its own to a far corner, every block
          const by = new Map();
          for (const u of g.units().values()) if (u.k === 'settler' && u.hp[0] > 0) { if (!by.has(u.p)) by.set(u.p, []); by.get(u.p).push(u.id); }
          let i = 0;
          for (const [p, ids] of by) {
            heavy++;
            const o = g.order(p, ids, { type: 'move', ...FAR[(i++ + b) % FAR.length] }, ownerName(p));
            if (o.ending !== ENDING.ok) heavyRefused++; else waits += o.result.waits;
          }
        }
        const ticks = g.progress()[0] - first;
        floors[`${nm} ${n} ${mode}`] = { floor, worst, ticks, runs, split, inside, heavy, waits, largest };
        r.ok(`${C}: ${heavy} heavy orders given (every land's every living settler to a far corner, every block), every one taken (an order past the ceiling waits: ${waits} units waited)`, heavy >= runs && heavyRefused === 0, `${heavyRefused} refused`);
        r.equal(`${C}: runs of the tick that do not end ok`, notOk.slice(0, 3), []);
        r.equal(mode === 'regions' ? `${C}: group runs over what they counted, or that counted more than their share (k floors), or read outside their group` : `${C}: runs over the rule's floor or reading outside a group`, over.slice(0, 3), []);
        r.equal(`${C}: runs that did not carry the tick on (a unit's or a shot's tick at least, or a new tick's group)`, stuck.slice(0, 3), []);
        if (mode === 'regions') r.equal(`${C}: blocks that did not end ${n} whole tick(s) (a whole tick of every region fits its floor)`, [notWhole.slice(0, 3), ticks], [[], runs * n]);
        else r.ok(`${C}: the ticks go on across runs (some runs end fewer than ${n} ticks, some inside a tick; ${ticks} ticks in ${runs} runs, at least one a run)`, split > 0 && inside > 0 && ticks >= runs, short(floors[`${nm} ${n} ${mode}`]));
      } catch (e) {
        r.ok(`${C}: ran to the end`, false, err(e));
      }
    }
    r.metric('floorShare', floors);
    ms.floor = Math.round(performance.now() - tf);
  }

  // ---------------------------------------------------------------- (7) a raid across a land's edge against the one World
  try {
    const tr = performance.now();
    const s = situation(BATTLE), sp = setupOf(s.world, s.owners, 1).sp[BATTLE_AUTHOR];
    const probeOrders = fx.orders.map((o) => {
      if (o.order.type === 'guard' && o.plot === BATTLE_AUTHOR) return { ...o, order: { ...o.order, z: o.order.z - PROBE_SHIFT } };
      if (o.order.type === 'raid') return { ...o, order: { type: 'move', x: sp[0], z: sp[1] } };
      return o;
    });
    r.ok('the checker\'s probe: land 7\'s guards moved toward its edge and land 2\'s raid turned into a plain move', probeOrders.some((o) => o.plot === BATTLE_AUTHOR && o.order.type === 'guard') && probeOrders.some((o) => o.plot === BATTLE_VOTER && o.order.type === 'move') && !probeOrders.some((o) => o.order.type === 'raid'));
    const raids = {};
    for (const [label, orders, ticks] of [['the probe raid sent as a plain move', probeOrders, PROBE_TICKS], ['the recorded raid', fx.orders, RAID_TICKS]]) {
      const x = sameAsOne(game, BATTLE, orders, ticks);
      raids[label] = { largest: x.largest, joinedAt: x.joinedAt, kills: x.kills, compared: x.compared, diffs: x.diffs };
      r.equal(`${label}: runs not ok or reading outside their group`, x.notOk, 0);
      r.equal(`${label}, ${ticks} ticks: [tick, what] differing from the one World (every unit at every tick, the events, every region's things every 25 ticks, the orders' endings)`, x.diff, []);
      r.ok(`${label}: lands ${BATTLE_VOTER} and ${BATTLE_AUTHOR} joined (largest group ${x.largest}, from tick ${x.joinedAt}), ${x.compared} unit-ticks and ${x.regionsCompared} region states compared`, x.largest >= 2 && x.compared >= ticks * 10);
      r.ok(`${label}: a fight across the edge (${x.kills} kills)`, x.kills > 0);
    }
    r.metric('raids', raids);
    ms.raids = Math.round(performance.now() - tr);
  } catch (e) {
    r.ok('Node: the raids against the one World ran to the end', false, err(e));
  }

  // ---------------------------------------------------------------- (8) the ceiling of a group, (9) a craft's digest
  try {
    const cap = NUM.region.ceiling;
    const world = (num) => { const s = situation('gather'), g = new GameWorld({ game }); const su = g.setup({ ...setupOf(s.world, s.owners, 1, undefined, { work: true }), num }); if (su.ending !== 0) throw new Error(su.text); return g; };
    {
      const g = world(NUM), us = [...g.units().values()];
      const of = (p) => us.filter((u) => u.p === p && u.k === 'settler').map((u) => u.id);
      const L = LANDS.slice(0, cap + 1);
      const taken = [];
      for (let i = 0; i < cap - 1; i++) { const o = g.order(L[i], of(L[i]), { type: 'raid', plotId: L[i + 1] }, ownerName(L[i])); taken.push([o.ending, o.result && o.result.ordered, o.result && o.result.waits]); }
      r.equal(`the ceiling (${cap}): lands ${L[0]} to ${L[cap - 2]} each raiding the next, every order taken, none waiting (${cap} regions joined)`, taken, taken.map((_, i) => [0, of(L[i]).length, 0]));
      const w = g.order(L[cap - 1], of(L[cap - 1]), { type: 'raid', plotId: L[cap] }, ownerName(L[cap - 1]));
      r.equal(`the ceiling: land ${L[cap - 1]}'s raid on land ${L[cap]} (a tenth region) taken by the land, every unit waiting [ending, ordered, waits]`, [w.ending, w.result && w.result.ordered, w.result && w.result.waits], [0, of(L[cap - 1]).length, of(L[cap - 1]).length]);
      const x = g.tick(1);
      const mine = x.runs.find((y) => y.rs.includes(L[0]));
      r.equal(`the ceiling: at the next tick the raiders' group is the ${cap} lands, at the ceiling`, mine && mine.rs, L.slice(0, cap));
      r.equal(`the ceiling: no group of that tick above ${cap} regions`, x.runs.filter((y) => y.rs.length > cap).map((y) => y.rs), []);
      const waiting = of(L[cap - 1]).map((id) => g.units().get(id)).map((u) => [u.o.t, u.wo.t]);
      r.equal(`the ceiling: land ${L[cap - 1]}'s settlers idle with the raid waiting on them`, waiting, waiting.map(() => ['idle', 'raid']));
    }
    {
      // a ceiling of 2 lands (game-regions.test.js): land 0 raids land 1; land 2's raid on land 1 would join three
      const g = world({ ...NUM, region: { ...NUM.region, ceiling: 2 } }), us = [...g.units().values()];
      const of = (p) => us.filter((u) => u.p === p && u.k === 'settler').map((u) => u.id);
      const a = g.order(0, of(0), { type: 'raid', plotId: 1 }, ownerName(0)), w = g.order(2, of(2), { type: 'raid', plotId: 1 }, ownerName(2));
      r.equal('a ceiling of 2: land 0\'s raid on land 1 taken; land 2\'s on land 1 taken by the land, every unit waiting [ending, ordered, waits]', [[a.ending, a.result.waits], [w.ending, w.result.ordered, w.result.waits]], [[0, 0], [0, of(2).length, of(2).length]]);
      const bad = [];
      for (let t = 1; t <= 5; t++) {
        const x = g.tick(t);
        if (x.ending !== 0 || x.runs.some((y) => y.rs.includes(1) && y.rs.includes(2))) bad.push([t, 'joined']);
        if (!x.runs.some((y) => y.rs.includes(0) && y.rs.includes(1))) bad.push([t, '0 and 1 apart']);
        for (const id of of(2)) { const u = g.units().get(id); if (u.o.t !== 'idle' || u.wo.t !== 'raid') bad.push([t, id, u.o.t]); }
      }
      r.equal('a ceiling of 2: for five ticks land 2 is not joined to land 1, its settlers idle with the raid waiting, land 0 joined to land 1', bad.slice(0, 4), []);
      r.equal('a ceiling of 2: land 0 calls its raiders back', g.order(0, of(0), { type: 'idle' }, ownerName(0)).ending, 0);
      const x = g.tick(6);
      const took = of(2).map((id) => g.units().get(id)).map((u) => [u.o.t, u.wo.t === undefined]);
      r.equal('a ceiling of 2: at the next tick land 2\'s settlers took the raid (nothing waiting), and land 2 is joined to land 1', [x.ending, took, x.runs.some((y) => y.rs.includes(1) && y.rs.includes(2))], [0, took.map(() => ['raid', true]), true]);
    }
    {
      // (9) a craft of land 13 (its stock, a key of region 13): only region 13's digest changes, and the World's
      const s = situation('craft'), g = new GameWorld({ game });
      const su = g.setup(setupOf(s.world, s.owners, 1, undefined, { work: true }));
      const R = NUM.world.plots, before = Array.from({ length: R }, (_, q) => g.regionDigest(q)), w0 = g.worldDigest();
      const c = g.craft(13, 'plank', 1, ownerName(13));
      const changed = Array.from({ length: R }, (_, q) => g.regionDigest(q)).map((d, q) => (d === before[q] ? -1 : q)).filter((q) => q >= 0);
      r.equal('a craft of land 13: [setup, craft] ok, the regions whose digest changed, the World\'s digest changed', [su.ending, c.ending, changed, g.worldDigest() !== w0], [0, 0, [13], true]);
    }
  } catch (e) {
    r.ok('Node: the ceiling and the craft\'s digest ran to the end', false, err(e));
  }

  // ---------------------------------------------------------------- (10) nothing reaches the old game, and its recordings are what is compared
  try {
    const got = reachOf(), planted = plantedPaths();
    r.metric('reach', { files: got.files, looked: got.looked, notFollowed: got.through });
    r.ok(`(10) none of the ${got.files} modules of blockchain/ and of the chain's scenarios reaches a rule of the old game (${oldRules().length} files of sim/), and a path to one put into a file is found`,
      got.files >= 600 && got.looked >= got.files && got.bad.length === 0 && planted.length === 3 && planted.every((p) => p.found), short({ bad: got.bad.slice(0, 4), files: got.files, looked: got.looked, planted }));
  } catch (e) { r.ok('(10) what the chain reaches was looked at to the end', false, err(e)); }
  // (record-game.mjs plays this scenario on the live game, where no recording is read, and counts what it reads of either: only there this part is left out, and says so)
  if (process.env.ERAFABER_OLD_GAME || process.env.ERAFABER_OLD_COUNT) r.metric('changedRecording', 'left out: started by record-game.mjs');
  else try {
    const from = performance.now(), asked = (job) => { const s = new Report(); workChecks(s, 'Node', node.work, job, null); return s.result().checks.filter((c) => !c.pass); };
    const seen = [['as it is recorded', asked(wj).map((c) => c.name)]];
    for (const [what, fault] of Object.entries(TAPE_FAULTS)) {
      const day = faultyDay(owners, wj, fault); if (!day) { seen.push([what, 'nothing the day reads was changed']); continue; }
      const land = fault.table === 'players' ? situation(WORK_BASE).world.players.get(day.id).plotId : null;
      const same = stable([day.job.setup, day.job.work]) === stable([wj.setup, wj.work]), bad = asked(day.job); // (the day's setup and orders are the same: only what is compared differs)
      seen.push([what, same && bad.length === 1 && bad[0].name.includes(land === null ? 'health and needs exactly' : 'every land\'s stock') && bad[0].detail.includes(land === null ? `"${day.id}",["needs"]` : `,${land},{`) ? 'found' : { bad, day: [day.id, day.was, day.now], same }]);
    }
    r.equal('(10) the working day against its recording: no difference as it is recorded; one recorded value changed by one is found, by the check of its field alone, and named', seen, [['as it is recorded', []], ...Object.keys(TAPE_FAULTS).map((k) => [k, 'found'])]);
    ms.changedRecording = Math.round(performance.now() - from);
  } catch (e) { r.ok('(10) the working day was played on a changed recording to the end', false, err(e)); }

  // ---------------------------------------------------------------- (6) the situations by region in Node (worker thread)
  const nr = await regionsDone;
  if (nr.error) r.ok('Node: the recorded situations by region ran to the end (worker thread)', false, nr.error);
  else {
    r.equal('Node: the recorded situations by region, one answer each', nr.regions.map((x) => x.name), rj.map((x) => x.input.name));
    nr.regions.forEach((x, i) => regionChecks(r, 'Node', x, rj[i], null, HP_ERROR));
    r.metric('regions', Object.fromEntries(nr.regions.map((x) => [x.name, { largest: x.largest, runs: x.runs, regionChars: x.regionChars, worldChars: x.worldChars, tiles: x.tiles.most, ms: x.ms }])));
  }

  // ---------------------------------------------------------------- the tool, npm run chain:measure -- --quick
  {
    const tool = await toolDone;
    r.equal('npm run chain:measure -- --quick exits 0', tool.code, 0);
    r.ok('the tool says it is done in Node', /measure: done in node/.test(tool.out), tool.out.split('\n').slice(-3).join(' | '));
    const rep = tool.report && Object.entries(tool.report).find(([k]) => k.startsWith('node '));
    r.ok('the tool writes its report of Node (--out)', !!rep);
    if (rep && node) {
      const tc = rep[1].cases || [], mine = node.cases.slice(0, TOOL_CASES);
      r.equal(`the tool's quick cases = the scenario's (name, way, ticks a block), the working crowd "${WORKING}" among them (delivery chain-game-work)`, tc.map((c) => [c.name, c.way, c.n]), mine.map((c) => [c.name, c.way, c.n]));
      const key = (c) => c.name + '|' + c.way + '|' + c.n, theirs = new Map(tc.map((c) => [key(c), c]));
      const differ = mine.filter((c) => !theirs.has(key(c)) || stable(fuelPrint(theirs.get(key(c)))) !== stable(fuelPrint(c))).map(key);
      r.ok('the tool\'s fuel, endings, writes and state of every run of each of those cases = the scenario\'s Node runs', differ.length === 0, short(differ));
      r.equal('the tool\'s load cost (24 lands of 30, no tick) = the scenario\'s', rep[1].load && rep[1].load.fuel, node.load.fuel);
    }
    fs.rmSync(path.dirname(outFile), { recursive: true, force: true });
    log(tool.out.split('\n').filter((l) => l.startsWith('|') || l.startsWith('measure')).join('\n'));
  }

  // ---------------------------------------------------------------- the browsers (started above)
  try {
    for (const { engine, browser, errs, done } of browsers) {
      try {
        const { w, totalMs } = await done;
        if (!w.ok) r.ok(`${engine}: the worker ran the battle, the working day, the cases and the situations by region to the end`, false, String(w.error).split('\n').slice(0, 3).join(' | '));
        else {
          battleChecks(r, engine, w.battle, fx, battle, node?.battle || null);
          workChecks(r, engine, w.work, wj, node?.work || null);
          if (!node) r.ok(`${engine}: Node ran the cases to compare with`, false, 'Node did not');
          else {
            r.equal(`${engine}: the fuel, endings, writes and state of every run of every quick case (the working crowd among them) = Node's`, w.cases.map(fuelPrint), node.cases.map(fuelPrint));
            r.equal(`${engine}: the load cost = Node's`, w.load.fuel, node.load.fuel);
          }
          r.equal(`${engine}: the recorded situations by region, one answer each`, w.regions.map((x) => x.name), rj.map((x) => x.input.name));
          w.regions.forEach((x, i) => regionChecks(r, engine, x, rj[i], nr.regions ? nr.regions[i] : null, HP_ERROR));
          if (!nr.regions) r.ok(`${engine}: Node ran the situations by region to compare with`, false, 'Node did not');
          ms[engine] = { totalMs, battleMsPerBlock: +w.battle.msPerBlock.toFixed(2), workMsPerBlock: +w.work.msPerBlock.toFixed(2), cases: w.cases.map((c) => ({ name: c.name, way: c.way, n: c.n, ...msOf(c) })), load: +w.load.ms.toFixed(2), regions: w.regions.map((x) => [x.name, x.ms]) };
          log(`${engine} ms a block: ${ms[engine].cases.map((c) => `${c.name} (${c.way} ${c.n}): ${c.median} / ${c.worst}`).join('; ')}; battle ${ms[engine].battleMsPerBlock}, working day ${ms[engine].workMsPerBlock} ms a block; worker ${totalMs} ms`);
        }
        r.equal(`${engine}: no page errors`, errs, []);
      } catch (e) {
        r.ok(`${engine} part ran to the end`, false, String(e?.message || e).split('\n')[0]);
      } finally { await browser.close().catch(() => {}); }
    }
  } finally { if (srv) await new Promise((res) => srv.close(res)); }
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}
