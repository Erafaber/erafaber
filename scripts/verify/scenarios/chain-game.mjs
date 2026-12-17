// Scenario chain-game: deliveries `chain-game-move` and `chain-game-work` (blockchain/CONTRACT.md delivery 7, first and
// second part; blockchain/game/): movement, combat, the settlers' work and needs of today's game as Era programs, and
// the measurement that decides delivery 8.
//
// (1) The recorded battle (blockchain/test/game/guard-raid.json, recorded from the real game by
//     blockchain/game/record.mjs) on a chain of two nodes (lib/chain-game-probe.mjs; chain-game.js GameChain: a genesis
//     of chain version 3 seeding game.era and naming the game's fuel, the rule put in force by a vote of all), in Node
//     and in a worker of Chromium and of Firefox: every block agreed, the rule run at every block from its block of
//     coming into force, an order of another land's key refused 214, the units alive at every snapshot of the fixture
//     the game's, and the same head, heads and fuel in every engine.
// (2) A short working day (delivery chain-game-work; lib/chain-work-probe.mjs): the world of the `craft` situation
//     (blockchain/game/situations.mjs: land 13 with a workbench, a kiln and a furnace, its settlers gathering at a rock
//     and a tree and hauling home, a chain of crafts, crafts refused, a bow equipped) with three settlers made hungry
//     (two of land 13, one of land 14: they eat from their stock), 300 ticks. Node runs the real game (sim/) on it for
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
// (4) Node: the same start, and that case, on the chain's default share of a rule (RULES.share): every run ends ok
//     within it, since the path work a run may do is a part of the share (blockchain/game/README.md, "Paths").
// Delivery chain-box-paths: the game runs on chain version 3 (Era version 3), whose box searches paths (path(grid, ask));
// the battle's genesis must say so, the start's worst tick is now within the chain's default share, and the tests' fuel
// bounds of the start are restated to the new measure with the margin of before (at most MARGIN times what they bound:
// delivery chain-game-move set 65,000 over a median of 45,945 and 2,800,000 over a worst of 1,983,243, 1.41 times).
// Delivery chain-era-v4: the game's programs are of Era version 4 (the tick counts by fuel() and keeps its doubles as
// the box's decimals) on chain version 4; every check above holds as before (the same worlds, the same lockstep with
// sim/), the genesis now names chain 4 and Era GAME_ERA. (5) Node: the floor share. For the recorded battles guard-raid
// and ballista, at 1 and 10 ticks a block: setup names what one run may need (the floor) and refuses one unit less;
// on exactly the floor, the battle's orders replayed and, after every block, every land ordering every living settler
// to a far corner of the world (searches that fill the path work): every run ends ok within the floor, carries the
// tick on, a whole tick in every run at 1 a block, ticks going on across runs at 10.
// The chain runs on Chromium-family browsers only since delivery chain-era-v4 (blockchain/CONTRACT.md, "The World in
// regions"): the browser part runs in Chromium, never Firefox.
// No interface: no data-testid.
import { GameWorld, GAME_ERA } from '../../../blockchain/game/load.js';
import { ownerName } from '../../../blockchain/game/situations.mjs';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Report, engineOn, stable } from '../lib/check.mjs';
import { launch } from './browser.mjs';
import { battleProbe, landSeed } from '../lib/chain-game-probe.mjs';
import { workProbe } from '../lib/chain-work-probe.mjs';
import { situation, setupOf, crowd, LANDS, unreachableOrders, eraOrder, GAME_SHARE, NUM } from '../../../blockchain/game/situations.mjs';
import { fixtureFile } from '../../../blockchain/game/record.mjs';
import { GameChain, GAME_FUEL, GAME_CHAIN_VERSION } from '../../../blockchain/game/chain-game.js';
import { measureCase, loadCost, spread } from '../../../blockchain/game/measure-core.js';
import { POSITION_ERROR } from '../../../blockchain/test/game-lockstep.js';
import { ed25519, hash } from '../../../blockchain/src/crypto.js';
import { ENDING } from '../../../blockchain/src/box.js';
import { RULES } from '../../../blockchain/src/limits.js';
import { NEEDS } from '../../../sim/rules.js';

export const name = 'chain-game';
export const description = 'The game as programs (blockchain/game, delivery 7 first and second part): the recorded guard-raid battle and a short working day (gathering, hauling, eating, crafting) on two-node game chains, to the same head, heads and fuel in Node and Chromium (Era version 4 on chain version 4, Chromium-family only since chain-era-v4), the units alive and (the working day) the stocks, positions, health and needs the real game gives; the quick measurement (npm run chain:measure -- --quick and its cases, the working crowd among them, with the 24-land start replayed) with identical fuel in both engines and the start under the tests\' fuel bounds as stated; the battles on exactly the floor share setup names, with heavy orders every block: every run ok within it, the tick carried on; milliseconds printed, not checked';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BOX = path.join(ROOT, 'blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-game-probe.mjs', 'chain-work-probe.mjs', 'chain-game-worker.mjs'];
const BATTLE = 'guard-raid';
const START = 'start';
const WORKER_MS = 90000;        // a browser worker's battle, working day and cases, at most
const TOOL_MS = 60000;          // the quick measurement tool as a child process, at most
const BATTLE_AUTHOR = 7, BATTLE_VOTER = 2;   // the defending land authors and votes, as in game.test.js
const QUICK_TICKS = 20;         // measure.mjs --quick: T
const UNREACHABLE = 'unreachable, every land';
const WORKING = 'w a 3 a land, working';     // measure.mjs's name of the working crowd of 3 a land
const TOOL_CASES = 4;           // the quick cases the tool runs: the first ones of quickJob
// the working day: the craft situation's world, its first WORK_TICKS ticks, a block a tick, compared every WORK_SNAP
const WORK_BASE = 'craft', WORK_TICKS = 300, WORK_N = 1, WORK_SNAP = 25, WORK_A = 13, WORK_B = 14;
const NEED = ['hunger', 'thirst', 'energy'];
const D = NUM.scale.pos;
// (5) the floor share: the battles and ticks a block, a share far below any floor (setup answers with the floor), the
// ticks played, the far corners the heavy orders name (world units of the fixtures), the least ticks a run at 10 a block
const FLOOR_CASES = [['guard-raid', 1], ['guard-raid', 10], ['ballista', 1], ['ballista', 10]];
const FLOOR_PROBE = 1000, FLOOR_TICKS = 200, FLOOR_MIN_RATE = 0.4;   // 0.4: game.test.js's bound of ticks across runs
const FAR = [{ x: 1900000, z: 20000 }, { x: 20000, z: 1900000 }, { x: 960000, z: 960000 }];
const BROWSERS = ['chromium'];    // the chain's engines: Chromium-family only since delivery chain-era-v4

/** A bound the tests state, read from blockchain/test/game.test.js (importing it would run its tests). */
const testText = () => fs.readFileSync(path.join(BOX, 'test', 'game.test.js'), 'utf8');
function testBound(name) {
  const m = new RegExp(`export const ${name} = (\\d+);`).exec(testText());
  return m ? Number(m[1]) : NaN;
}
/** What game.test.js says the start measured since delivery chain-game-work (the comment above the bounds). */
function statedStart() {
  const m = /delivery chain-game-work[\s\S]*?median ([\d,]+), worst ([\d,]+)/.exec(testText());
  return m ? { median: Number(m[1].replace(/,/g, '')), worst: Number(m[2].replace(/,/g, '')) } : null;
}
const fixture = (n) => JSON.parse(fs.readFileSync(fixtureFile(n), 'utf8'));
const clean = (bag) => Object.fromEntries(Object.entries(bag || {}).filter(([, v]) => v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
const short = (x) => { const s = JSON.stringify(x); return s && s.length > 600 ? s.slice(0, 597) + '...' : s; };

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
      } catch { ok = false; }
      if (o.craft) crafts[ok ? 'ok' : 'refused']++;
      orders.push(o.craft || o.equip ? { ...o, ok } : { ...o, order: eraOrder(o.order), ok });
    }
    if (t % WORK_SNAP === 0) look(t);
  }
  return { setup, work: { ticks: WORK_TICKS, n: WORK_N, orders, snapTicks: snaps.map((x) => x.tick), foreign: { by: WORK_B, plot: WORK_A, recipe: 'plank' } }, ref: { snaps, seen, crafts } };
}

/** What must be the same in every engine of a measured case: everything but the milliseconds. */
const fuelPrint = (c) => ({
  name: c.name, way: c.way, n: c.n, ticks: c.ticks, units: c.units, state: c.state,
  runs: c.runs.map((x) => [x.ending, x.fuel, x.keys, x.chars, x.memory]),
  orders: { count: c.orders.count, fuel: c.orders.fuel, refused: c.orders.refused, units: c.orders.units },
});
const msOf = (c) => { const s = spread(c.runs.map((x) => x.ms + x.msApply + x.msDigest)); return { median: +s.median.toFixed(2), worst: +s.worst.toFixed(2), mean: +s.mean.toFixed(2) }; };
const fuelOf = (c) => { const s = spread(c.runs.map((x) => x.fuel)); return { median: s.median, worst: s.worst }; };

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
function pageWorker({ url, message, ms }) {
  return new Promise((resolve) => {
    const w = new Worker(url, { type: 'module' });
    const done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); };
    const timer = setTimeout(() => done({ ok: false, error: `no answer within ${ms} ms` }), ms);
    w.onmessage = (e) => done(e.data);
    w.onerror = (e) => done({ ok: false, error: 'worker error: ' + (e.message || 'unknown') });
    w.postMessage(message);
  });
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

/** The battle's checks against the fixture (each engine), and against Node's run (the browsers). */
function battleChecks(r, E, x, fx, battle, node) {
  const tick0 = (battle.orders.filter((o) => o.tick === 0)).length;
  r.ok(`${E}: the setup Node built names the battle's land keys as owners`, x.ownersMatch);
  r.equal(`${E}: the battle's genesis is of chain version ${GAME_CHAIN_VERSION} with Era version ${GAME_ERA} (the box's path search)`, x.genesis, { chain: GAME_CHAIN_VERSION, era: GAME_ERA });
  r.equal(`${E}: blocks of the battle (setup, proposal, ballot and tick 0, then a tick a block)`, x.blocks, fx.ticks + 3);
  r.equal(`${E}: the head's height`, x.head.height, fx.ticks + 3);
  r.equal(`${E}: blocks the two nodes did not agree on`, x.disagree, 0);
  r.equal(`${E}: the checker node ends on the author's head`, x.checkerHead, x.head);
  r.equal(`${E}: the setup's receipt [ending, reason]`, x.setupReceipt, [0, 0]);
  r.equal(`${E}: block 3 holds the ballot and tick 0's ${tick0} orders, ok, then another land's order refused 214`, x.tick0Receipts, [...Array(tick0 + 1).fill([0, 0]), [1, 214]]);
  r.equal(`${E}: no rule runs before it is in force (blocks 1 to 3)`, x.rulesBeforeForce, [0, 0, 0]);
  r.ok(`${E}: the rule runs once at every block from block 4 (${fx.ticks} blocks)`, x.rulesPerBlock.length === fx.ticks && x.rulesPerBlock.every((n) => n === 1), x.rulesPerBlock.filter((n) => n !== 1).length + ' blocks without exactly one');
  r.ok(`${E}: every tick of the battle ends ok`, x.endings.every((e) => e === ENDING.ok), JSON.stringify(x.endings.map((e, i) => [i + 1, e]).filter(([, e]) => e !== 0).slice(0, 5)));
  r.atMost(`${E}: the battle's worst tick's fuel (the genesis' share GAME_FUEL.ruleShare)`, Math.max(...x.fuel), GAME_FUEL.ruleShare);
  r.equal(`${E}: orders refused after tick 0 (as the game refused them)`, x.refusedOrders, battle.orders.filter((o) => o.tick > 0 && o.ordered === 0).length);
  r.equal(`${E}: game/cfg's tick at the end`, x.cfgTick, fx.ticks);
  const want = fx.snaps.map((s) => [s.tick, s.units.map((u) => u[0]).sort()]);
  const wrong = want.filter(([t, ids], i) => !x.aliveAt[i] || x.aliveAt[i][0] !== t || stable(x.aliveAt[i][1]) !== stable(ids)).map(([t]) => t);
  r.ok(`${E}: the units alive at every one of the fixture's ${want.length} snapshots are the game's`, x.aliveAt.length === want.length && wrong.length === 0, `differ at ticks ${wrong.slice(0, 8).join(', ')}`);
  const deadAtEnd = fx.kills.map((k) => k[1]);
  r.ok(`${E}: the ${deadAtEnd.length} units the game killed are not alive at the end`, deadAtEnd.length > 0 && deadAtEnd.every((id) => !x.aliveAt.at(-1)[1].includes(id)), JSON.stringify(deadAtEnd));
  if (node) {
    r.equal(`${E}: the battle's head = Node's`, x.head, node.head);
    r.equal(`${E}: the hash of every block's hash and state digest = Node's`, x.headsHash, node.headsHash);
    r.equal(`${E}: the rule's fuel at every block = Node's`, x.fuel, node.fuel);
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
  r.equal(`${E}: the working day's setup, ballot, and land ${work.foreign.by}'s key crafting from land ${work.foreign.plot}'s stock refused 214`, [x.setupReceipt, x.ballot, x.foreign], [[0, 0], [0, 0], [1, 214]]);
  r.equal(`${E}: the working day: no rule before it is in force (blocks 1 to 3)`, x.rulesBeforeForce, [0, 0, 0]);
  r.ok(`${E}: the working day: the rule runs once at every block from block 4, every run ok within GAME_FUEL.ruleShare`, x.rulesPerBlock.length === work.ticks / work.n && x.rulesPerBlock.every((n) => n === 1) && x.endings.every((e) => e === ENDING.ok) && Math.max(...x.fuel) <= GAME_FUEL.ruleShare,
    short({ notOne: x.rulesPerBlock.filter((n) => n !== 1).length, notOk: x.endings.filter((e) => e !== ENDING.ok).length, worst: Math.max(...x.fuel) }));
  const late = x.ticksAt.map((t, i) => [i + 4, t]).filter(([b, t]) => t !== (b - 3) * work.n);
  r.ok(`${E}: the working day: game/cfg's tick advances by ${work.n} at every block (no tick carried over)`, late.length === 0 && x.ticksAt.length === work.ticks / work.n, short(late.slice(0, 5)));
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
  }
}

export async function run(ctx) {
  const r = new Report();
  const log = ctx?.log || console.log;
  const t0 = performance.now();
  const game = fs.readFileSync(path.join(BOX, 'game', 'game.era'), 'utf8');
  const move = fs.readFileSync(path.join(BOX, 'game', 'move.era'), 'utf8');
  const START_TICK_FUEL = testBound('START_TICK_FUEL'), START_WORST_FUEL = testBound('START_WORST_FUEL');
  r.ok('the fuel bounds of the 24-land start are stated in blockchain/test/game.test.js', START_TICK_FUEL > 0 && START_WORST_FUEL > START_TICK_FUEL, `${START_TICK_FUEL}, ${START_WORST_FUEL}`);
  const stated = statedStart();
  r.ok('game.test.js states what the start measured since delivery chain-game-work (median, worst)', !!stated, 'no "median N, worst M" after "delivery chain-game-work"');
  r.metric('bounds', { START_TICK_FUEL, START_WORST_FUEL, stated, ruleShare: GAME_FUEL.ruleShare, chainShare: RULES.share });

  // ---------------------------------------------------------------- the battle, the working day and the job, built in Node from the game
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
  const ms = { workGame: gameMs };
  r.metric('ms', ms);

  // ---------------------------------------------------------------- Node
  let node = null;
  try {
    const x = await battleProbe({ GameChain, ed25519, hash, game, setup, battle, lands: LANDS });
    battleChecks(r, 'Node', x, fx, battle, null);
    const w = await workProbe({ GameChain, ed25519, hash, game, setup: wj.setup, work: wj.work, lands: LANDS, landSeed });
    workChecks(r, 'Node', w, wj, null);
    const cases = [];
    for (const c of job.cases) cases.push(await measureCase({ ...c, game, move }));
    const load = loadCost({ ...job.load, game });
    node = { battle: x, work: w, cases, load };
    log(`Node: battle ${x.blocks} blocks, head ${x.head.hash.slice(0, 16)}, ${x.ms} ms (${x.msPerBlock.toFixed(2)} ms a block); working day ${w.blocks} blocks, head ${w.head.hash.slice(0, 16)}, ${w.ms} ms (${w.msPerBlock.toFixed(2)} ms a block)`);
  } catch (e) {
    r.ok('Node: the battle, the working day and the quick cases ran to the end', false, String(e?.stack || e).split('\n').slice(0, 3).join(' | '));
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
    r.atMost('the 24-land start: median fuel of a tick (START_TICK_FUEL)', sf.median, START_TICK_FUEL);
    r.atMost('the 24-land start: worst fuel of a tick (START_WORST_FUEL)', sf.worst, START_WORST_FUEL);
    // delivery chain-game-work: the bounds restated, and game.test.js says truly what they bound
    r.equal('the 24-land start: the median and worst fuel of a tick game.test.js states (delivery chain-game-work) = the measured ones', stated, { median: sf.median, worst: sf.worst });
    // delivery chain-box-paths: the box searches the paths; the bounds restated to the new measure, with the margin of before
    const MARGIN = 1.5, ERA_SEARCH_WORST = 1983243;   // the start's worst tick with the search in Era (delivery chain-game-move)
    r.atMost('the 24-land start\'s worst tick is within the chain\'s default share of a rule (RULES.share: the box searches its paths)', sf.worst, RULES.share);
    r.below('START_WORST_FUEL restated below the worst tick the Era search took (1,983,243)', START_WORST_FUEL, ERA_SEARCH_WORST);
    r.atMost(`START_WORST_FUEL over the measured worst tick (${sf.worst}): the margin of before`, START_WORST_FUEL / sf.worst, MARGIN);
    r.atMost(`START_TICK_FUEL over the measured median tick (${sf.median}): the margin of before`, START_TICK_FUEL / sf.median, MARGIN);
    const un = node.cases.find((c) => c.name === UNREACHABLE);
    r.atMost(`${UNREACHABLE}: the worst tick's fuel (GAME_FUEL.ruleShare)`, fuelOf(un).worst, GAME_FUEL.ruleShare);
    const moving = node.cases[0];
    r.atMost('the quick case "a 3 a land" (all moving): worst fuel of a tick (START_WORST_FUEL)', fuelOf(moving).worst, START_WORST_FUEL);
    r.metric('quickFuel', node.cases.map((c) => ({ name: c.name, way: c.way, n: c.n, ...fuelOf(c), orders: c.orders.count ? Math.round(c.orders.fuel / c.orders.count) : 0, state: c.state })));
    r.metric('loadFuel', node.load.fuel);
    ms.node = { battleMsPerBlock: +node.battle.msPerBlock.toFixed(2), workMsPerBlock: +node.work.msPerBlock.toFixed(2), cases: node.cases.map((c) => ({ name: c.name, way: c.way, n: c.n, ...msOf(c) })), load: +node.load.ms.toFixed(2) };
    log(`Node ms a block: ${ms.node.cases.map((c) => `${c.name} (${c.way} ${c.n}): ${c.median} / ${c.worst}`).join('; ')}`);
  }
  // (4) the chain's default share: the path work a run may do is a part of it, so every run of the start, and of
  // every land ordering its settlers where they cannot go, ends ok within it (the paths take more ticks than the game's)
  try {
    for (const name of ['start replayed', UNREACHABLE]) {
      const d = await measureCase({ ...job.cases.find((c) => c.name === name), game, move, share: RULES.share });
      const bad = d.runs.filter((x) => x.ending !== ENDING.ok).length;
      r.equal(`on the chain's default share (${RULES.share}) "${name}": runs that do not end ok`, bad, 0);
      r.atMost(`on the chain's default share "${name}": the worst run's fuel`, fuelOf(d).worst, RULES.share);
      r.metric(name === UNREACHABLE ? 'defaultShareUnreachable' : 'defaultShareStart', fuelOf(d));
    }
  } catch (e) {
    r.ok('Node: the start on the default share ran to the end', false, String(e?.message || e).split('\n')[0]);
  }

  // ---------------------------------------------------------------- the tool, npm run chain:measure -- --quick
  {
    const outFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-verify-game-')), 'quick.json');
    const t1 = performance.now();
    const tool = await runTool(outFile);
    ms.tool = Math.round(performance.now() - t1);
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

  // ---------------------------------------------------------------- (5) the floor share (delivery chain-era-v4)
  {
    const tf = performance.now(), floors = {};
    const where = (g) => { const c = g.read('game/cfg'); return [c.t, c.ph, c.i]; };
    const after = (a, b) => a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] > b[2])));
    for (const [nm, n] of FLOOR_CASES) {
      const C = `the floor share, "${nm}" at ${n} a block`;
      try {
        const set = (share) => { const s = situation(nm); return setupOf(s.world, s.owners, n, share); };
        const probe = new GameWorld({ game, share: FLOOR_PROBE }).setup(set(FLOOR_PROBE));
        const m = /one run may need (\d+)/.exec(probe.text || ''), floor = m ? Number(m[1]) : NaN;
        r.ok(`${C}: setup on ${FLOOR_PROBE} is refused, naming what one run may need (the floor)`, probe.ending === ENDING.fault && floor > FLOOR_PROBE, short([probe.ending, probe.text]));
        if (!(floor > FLOOR_PROBE)) continue;
        const under = new GameWorld({ game, share: floor - 1 }).setup(set(floor - 1));
        const g = new GameWorld({ game, share: floor }), su = g.setup(set(floor));
        r.equal(`${C}: setup refused one unit under the floor (${floor - 1}), taken on the floor (${floor})`, [under.ending, su.ending], [ENDING.fault, ENDING.ok]);
        if (su.ending !== ENDING.ok) continue;
        const fxn = fixture(nm), runs = Math.ceil(FLOOR_TICKS / n), t1 = g.read('game/cfg').t;
        let at = where(g), notOk = [], over = [], stuck = [], notWhole = [], split = 0, heavy = 0, heavyRefused = 0, worst = 0;
        for (let b = 1; b <= runs; b++) {
          const x = g.tick(b), now = where(g);
          if (x.ending !== ENDING.ok) notOk.push([b, x.ending, x.reason, x.text]);
          else {
            worst = Math.max(worst, x.fuel);
            if (!(x.fuel <= x.result.f && x.result.f <= floor)) over.push([b, x.fuel, x.result.f]);
            if (x.result.ok < n) split++;
          }
          if (!after(now, at)) stuck.push([b, at, now]);
          if (n === 1 && !(now[0] === at[0] + 1 && now[1] === 0)) notWhole.push([b, at, now]);
          at = now;
          for (const o of fxn.orders.filter((y) => Math.ceil(y.tick / n) === b)) g.order(o.plot, o.units, o.order, ownerName(o.plot));
          // heavy orders: every land sends every living settler of its own to a far corner, every block
          const by = new Map();
          for (const u of g.units().values()) if (u.k === 'settler' && u.hp[0] > 0) { if (!by.has(u.p)) by.set(u.p, []); by.get(u.p).push(u.id); }
          let i = 0;
          for (const [p, ids] of by) { heavy++; if (g.order(p, ids, { type: 'move', ...FAR[(i++ + b) % FAR.length] }, ownerName(p)).ending !== ENDING.ok) heavyRefused++; }
        }
        const ticks = g.read('game/cfg').t - t1;
        floors[`${nm} ${n}`] = { floor, worst, ticks, runs, split, heavy };
        r.ok(`${C}: ${heavy} heavy orders given (every land's every living settler to a far corner, every block), every one taken`, heavy >= runs && heavyRefused === 0, `${heavyRefused} refused`);
        r.equal(`${C}: runs of the tick that do not end ok`, notOk.slice(0, 3), []);
        r.equal(`${C}: runs whose fuel is over what the run counted, or that counted more than the floor`, over.slice(0, 3), []);
        r.equal(`${C}: runs that did not carry the tick on (a unit's or a shot's tick at least, or a new tick's paths)`, stuck.slice(0, 3), []);
        if (n === 1) r.equal(`${C}: runs that did not end a whole tick (since Era version 4 a tick fits the floor)`, [notWhole.slice(0, 3), ticks], [[], runs]);
        else r.ok(`${C}: the ticks go on across runs (some runs end fewer than ${n} ticks; ${ticks} ticks in ${runs} runs)`, split > 0 && ticks > FLOOR_MIN_RATE * runs, short(floors[`${nm} ${n}`]));
      } catch (e) {
        r.ok(`${C}: ran to the end`, false, String(e?.stack || e).split('\n').slice(0, 3).join(' | '));
      }
    }
    r.metric('floorShare', floors);
    ms.floor = Math.round(performance.now() - tf);
  }

  // ---------------------------------------------------------------- the browsers
  if (ctx?.browser === false) { r.metric('engines', 'skipped (--no-browser)'); r.metric('seconds', Math.round((performance.now() - t0) / 1000)); return r.result(); }
  let pw;
  try { pw = await import('playwright-core'); } catch (e) { r.ok('playwright-core is installed', false, e.message); return r.result(); }
  const { srv, base } = await staticServer();
  const engines = {};
  r.metric('engines', engines);
  try {
    for (const engine of BROWSERS) {
      if (!engineOn(engine)) { engines[engine] = 'not run (--engine)'; continue; }
      let browser;
      try { browser = (await launch(pw[engine])).browser; } catch (e) {
        r.ok(`a cached ${engine} starts`, false, String(e.message).split('\n')[0]);
        continue;
      }
      engines[engine] = `${engine} ${browser.version()}`;
      log(engines[engine]);
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(WORKER_MS + 10000);
        const errs = [];
        page.on('pageerror', (e) => errs.push(e.message));
        page.on('console', (m) => { if (m.type() === 'error') errs.push(`console: ${m.text()}`); });
        await page.goto(`${base}/page.html`);
        const t1 = performance.now();
        const message = { battle, setup, lands: LANDS, work: { setup: wj.setup, work: wj.work }, cases: job.cases, load: job.load };
        const w = await page.evaluate(pageWorker, { url: '/chain-game-worker.mjs', message, ms: WORKER_MS });
        const totalMs = Math.round(performance.now() - t1);
        if (!w.ok) r.ok(`${engine}: the worker ran the battle, the working day and the cases to the end`, false, String(w.error).split('\n').slice(0, 3).join(' | '));
        else {
          battleChecks(r, engine, w.battle, fx, battle, node?.battle || null);
          workChecks(r, engine, w.work, wj, node?.work || null);
          if (!node) r.ok(`${engine}: Node ran the cases to compare with`, false, 'Node did not');
          else {
            r.equal(`${engine}: the fuel, endings, writes and state of every run of every quick case (the working crowd among them) = Node's`, w.cases.map(fuelPrint), node.cases.map(fuelPrint));
            r.equal(`${engine}: the load cost = Node's`, w.load.fuel, node.load.fuel);
          }
          ms[engine] = { totalMs, battleMsPerBlock: +w.battle.msPerBlock.toFixed(2), workMsPerBlock: +w.work.msPerBlock.toFixed(2), cases: w.cases.map((c) => ({ name: c.name, way: c.way, n: c.n, ...msOf(c) })), load: +w.load.ms.toFixed(2) };
          log(`${engine} ms a block: ${ms[engine].cases.map((c) => `${c.name} (${c.way} ${c.n}): ${c.median} / ${c.worst}`).join('; ')}; battle ${ms[engine].battleMsPerBlock}, working day ${ms[engine].workMsPerBlock} ms a block; worker ${totalMs} ms`);
        }
        r.equal(`${engine}: no page errors`, errs, []);
      } catch (e) {
        r.ok(`${engine} part ran to the end`, false, String(e?.message || e).split('\n')[0]);
      } finally { await browser.close().catch(() => {}); }
    }
  } finally { await new Promise((res) => srv.close(res)); }
  r.metric('seconds', Math.round((performance.now() - t0) / 1000));
  return r.result();
}
