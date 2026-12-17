// npm run chain:measure -- [--quick] [--engines node,chromium] [--out FILE]
// (Firefox is no node of the World on the chain, DECISIONS.md D10: run only when named, --engines firefox; since delivery
// chain-era-v4 the measurement is of Node and Chromium; and a region of one land of 10, the scale study's unit of work.)
// The measurement of delivery 7 (blockchain/game/MEASURE.md): the game's tick as the chain runs it at every block, for
// 24 lands with (a) their 3 starting settlers, (b) 10 and (c) 30 settlers a land, all moving (a land orders its idle
// units to a point of its land at every block), and since the second part all working (the world with its goods: a
// land sends its idle settlers to gather at its trees, rocks, bushes and reeds and crafts stone tools every 50 ticks;
// their needs spread so that some eat, drink and sleep), and for the recorded situations (their orders replayed);
// written three ways: a tick a block, N ticks a block (the same rule, game/cfg n), and movement as an event (move.era,
// a block of 10 ticks); and on a node of the chain (the block authored). In Node and in the cached Chromium and Firefox
// (playwright-core, as engines.mjs launches them; nothing is downloaded), each in a worker. In Node also: the share
// each recorded situation needs to give the game's results, the parts of a run's fuel (paths, needs, reading and
// writing) measured by doing that work twice, the floor of each world, and the share each N-ticks case needs to end
// its n ticks at every block (the share the margin of the limits is taken on). --quick: Node only, the start and one
// block of each way: what the verification scenario runs. Prints the tables of MEASURE.md; --out writes every run.
// Serves blockchain/ read-only on a port the system picks (never 3000).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { measureCase, pathCosts, loadCost, spread } from './measure-core.js';
import { GameWorld } from './load.js';
import { situation, setupOf, crowd, LANDS, ownerName, SITUATIONS, unreachableOrders } from './situations.mjs';
import { fixtureFile } from './record.mjs';
import { lockstep } from '../test/game-lockstep.js';
import { ed25519, hash } from '../src/crypto.js';
import { PRICE_FACTOR } from '../src/prices.js';
import { CHAIN } from '../src/chain.js';
import { RULES } from '../src/limits.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
{
  const usage = 'usage: node blockchain/game/measure.mjs [--quick] [--engines node,chromium] [--out FILE]';
  const given = process.argv.slice(2), valued = new Set(['--engines', '--out']);
  if (given.includes('--help') || given.includes('-h')) { console.log(usage); process.exit(0); }
  const unknown = given.filter((a, i) => !valued.has(given[i - 1]) && !valued.has(a) && a !== '--quick');
  if (unknown.length) { console.error('measure: unknown ' + unknown.join(' ') + '\n' + usage); process.exit(2); }
}
const quick = process.argv.includes('--quick');
const engines = arg('--engines', quick ? 'node' : 'node,chromium').split(',');
const outFile = arg('--out', null);
const GAME = fs.readFileSync(path.join(here, 'game.era'), 'utf8');
const MOVE = fs.readFileSync(path.join(here, 'move.era'), 'utf8');

// ---------------------------------------------------------------- the inputs, from the game
const named = (world, owners) => setupOf(world, owners, 1);
const crowds = { a: crowd(3), b: crowd(10), c: crowd(30) };
const setups = {};
for (const [k, s] of Object.entries(crowds)) setups[k] = named(s.world, s.owners);
// the second part's crowds: the world with its goods (stocks, nodes), the needs spread
const wsetups = {};
for (const [k, n] of [['a', 3], ['b', 10], ['c', 30]]) { const s = crowd(n, { work: true }); wsetups[k] = setupOf(s.world, s.owners, 1, undefined, { work: true }); }
// a region of one land (the scale study's unit, blockchain/study/scale/regions/REPORT.md section 6): w(b) cut down to
// land 0, its owner, units, parts, stations and stock, and the nodes of its own cell (game.era regionOf)
const cellOf = (num, x, z) => { const W = num.world, ax = (v) => Math.min(W.grid - 1, Math.max(0, Math.floor((v - W.wild) / W.step))); return ax(z) * W.grid + ax(x); };
function cutTo(setup, lands) {
  const keep = new Set(lands), out = { ...setup };
  out.owners = setup.owners.map((o, p) => (keep.has(p) ? o : ''));
  out.units = setup.units.filter((u) => keep.has(u[3]));
  out.plots = setup.plots.filter((pl) => keep.has(pl.p));
  out.nodes = setup.nodes.filter((n) => keep.has(cellOf(setup.num, n[0], n[1])));
  if (setup.rs) out.rs = setup.rs.filter((r) => keep.has(cellOf(setup.num, r[3], r[4])));
  if (setup.stock) out.stock = setup.stock.map((s, p) => (keep.has(p) ? s : {}));
  return out;
}
const regionSetup = cutTo(wsetups.b, [0]);
const replays = {};
for (const name of SITUATIONS) {
  const s = situation(name), fx = JSON.parse(fs.readFileSync(fixtureFile(name), 'utf8'));
  replays[name] = { setup: named(s.world, s.owners), orders: fx.orders, ticks: fx.ticks };
}
// the worst case of path work: settlers ordered where they cannot go (inside plot 8's walled enclosure of the gate
// situation, whose gate lets only land 8 in), again every 30 ticks; by one land (0), then by every land but 8
const enclosure = (() => {
  const s = situation('gate'), setup = named(s.world, s.owners);
  return { setup, one: unreachableOrders(setup, [0]), every: unreachableOrders(setup, LANDS.filter((p) => p !== 8)) };
})();
const chainSeeds = LANDS.map((p) => 'erafaber game measure land ' + p);
const chainOwners = {};
for (let i = 0; i < LANDS.length; i++) chainOwners[LANDS[i]] = (await ed25519.signer(hash(chainSeeds[i]))).pub;
const chainSetup = named(crowds.a.world, chainOwners);
// the paths a settler of each land plans to five points of its land
const pairs = [];
{
  let s = 99;
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (const u of setups.a.units) {
    if (pairs.filter((x) => x[0] === u[3]).length >= 5) continue;
    for (let i = 0; i < 5; i++) {
      const W = setups.a.num.world, o = { x: W.wild + (u[3] % 5) * W.step, z: W.wild + Math.floor(u[3] / 5) * W.step };
      pairs.push([u[3], u[4], u[5], o.x + 15000 + Math.floor(rnd() * 210000), o.z + 15000 + Math.floor(rnd() * 210000)]);
    }
  }
}

const T = quick ? 20 : 200;
const cases = [];
const add = (name, way, n, set, extra = {}) => cases.push({ name, way, n, ticks: extra.ticks || T, plan: 'moving', setup: set, seed: 7, ...extra });
add('a 3 a land', 'tick', 1, setups.a);
if (!quick) {
  add('w a 3 a land, working', 'tick', 1, wsetups.a, { plan: 'working' });
  add('b 10 a land', 'tick', 1, setups.b);
  add('c 30 a land', 'tick', 1, setups.c);
  add('w b 10 a land, working', 'tick', 1, wsetups.b, { plan: 'working' });
  add('w c 30 a land, working', 'tick', 1, wsetups.c, { plan: 'working' });
  add('w a 3 a land, idle', 'tick', 1, wsetups.a, { plan: 'idle' });
  add('w c 30 a land, idle', 'tick', 1, wsetups.c, { plan: 'idle' });
  for (const name of Object.keys(replays)) add('replay ' + name, 'tick', 1, replays[name].setup, { plan: 'replay', orders: replays[name].orders, ticks: replays[name].ticks });
  for (const [k, l] of [['one', 'one land'], ['every', 'every land']]) add(`unreachable, ${l}`, 'tick', 1, enclosure.setup, { plan: 'replay', orders: enclosure[k] });
  for (const n of [5, 10]) for (const [k, l] of [['a', '3'], ['b', '10'], ['c', '30']]) add(`${k} ${l} a land`, 'tick', n, setups[k]);
  for (const [k, l] of [['a', '3'], ['b', '10'], ['c', '30']]) add(`w ${k} ${l} a land, working`, 'tick', 10, wsetups[k], { plan: 'working' });
  // a region of one land of 10 (delivery chain-era-v4): its share found in steps of 10,000, as the scale study's
  add('region: one land of 10, working', 'tick', 1, regionSetup, { plan: 'working' });
  add('region: one land of 10, working', 'tick', 10, regionSetup, { plan: 'working', step: 10000 });
  for (const name of ['guard-raid', 'busy']) add('replay ' + name, 'tick', 10, replays[name].setup, { plan: 'replay', orders: replays[name].orders, ticks: replays[name].ticks });
  for (const [k, l] of [['one', 'one land'], ['every', 'every land']]) add(`unreachable, ${l}`, 'tick', 10, enclosure.setup, { plan: 'replay', orders: enclosure[k] });
  for (const [k, l] of [['a', '3'], ['b', '10'], ['c', '30']]) add(`${k} ${l} a land`, 'event', 10, setups[k]);
  add('a 3 a land', 'chain', 1, chainSetup, { people: chainSeeds, ticks: 100 });
} else {
  add('a 3 a land', 'tick', 10, setups.a, { ticks: 10 });
  add('a 3 a land', 'event', 10, setups.a, { ticks: 10 });
  // the working crowd (delivery chain-game-work): the verification scenario compares it with its own Node run
  add('w a 3 a land, working', 'tick', 1, wsetups.a, { plan: 'working' });
}
const job = { cases, paths: quick ? null : { setup: setups.a, pairs }, load: { setup: setups.c }, wload: quick ? null : { setup: wsetups.c } };

// ---------------------------------------------------------------- the share a replay needs to give the game's results
// (fuel and results are the same in every engine: Node only). The path work a run may do is a part of the share
// (README.md, "Paths"): below what a situation's searches need, its paths take more ticks than the game's.
const FIDELITY_SHARES = [250000, 350000, 500000, 1000000, 2000000, 3000000, 4000000, 6000000, 10000000];
function fidelity() {
  const out = [];
  for (const name of SITUATIONS) {
    const fx = JSON.parse(fs.readFileSync(fixtureFile(name), 'utf8')), row = { name, shares: [] };
    for (const share of FIDELITY_SHARES) {
      const s = situation(name), g = new GameWorld({ game: GAME, share });
      // a share below what one run of the world may need is refused at setup (README.md, "The fuel of a run")
      if (g.setup(setupOf(s.world, s.owners, 1, share)).ending !== 0) { row.shares.push({ share, refused: true }); continue; }
      const kills = [];
      let first = null, worst = 0, notOk = 0;
      for (let t = 0; t <= fx.ticks; t++) {
        if (t > 0) { const r = g.tick(t); if (r.ending) notOk++; else for (const e of r.result.ev) if (e[0] === 'kill') kills.push([t, e[1], e[2]]); }
        const snap = fx.snaps.find((x) => x.tick === t);
        if (snap) {
          const us = g.units();
          for (const [id, x, z] of snap.units) {
            const u = us.get(id), d = u ? Math.hypot(u.x - x, u.z - z) / setupsScale : Infinity;
            worst = Math.max(worst, d);
            if (d > POSITION_ERROR && first === null) first = t;
          }
        }
        for (const o of fx.orders.filter((x) => x.tick === t)) g.order(o.plot, o.units, o.order, ownerName(o.plot));
      }
      row.shares.push({ share, same: first === null && JSON.stringify(kills) === JSON.stringify(fx.kills), first, worst, sameKills: JSON.stringify(kills) === JSON.stringify(fx.kills), notOk });
    }
    out.push(row);
  }
  return out;
}
// the second part's situations, replayed beside the game (game-lockstep.js) on smaller shares: the lands parted for
// a listed cause, or the first difference that has none (the share made the programs late: their units start later)
const WORK_SHARES = [500000, 1000000, 2000000, 10000000];
const WORK_NAMES = ['gather', 'craft', 'hunger', 'raid-work', 'ruin'];
function fidelityWork() {
  const out = [];
  for (const name of WORK_NAMES) {
    const row = { name, shares: [] };
    for (const share of WORK_SHARES) {
      try {
        const r = lockstep(name, { game: GAME, share });
        row.shares.push({ share, parted: r.parted.map((p) => [p[0], p[1], p[2].split(' ')[0]]) });
      } catch (e) { row.shares.push({ share, failed: /cannot hold a tick/.test(e.message) ? 'refused at setup' : e.message.split(':').slice(0, 2).join(':') }); }
    }
    out.push(row);
  }
  return out;
}
const setupsScale = setups.a.num.scale.pos;

// ---------------------------------------------------------------- parts of a run's fuel, each by doing it twice
// (Node only): a tick a block, 200 ticks, the same case with one piece of work done twice (the same answer, the
// second kept): the difference is that work's fuel (a lower bound for paths: the first search's path work also lowers
// what the run may spend on later searches; the needs twice decay twice as fast, so later work differs a little)
const TWICE = 'let r0 = findPath(w, u.x, u.z, u.g[0], u.g[1], u.p);\n    let r = findPath(w, u.x, u.z, u.g[0], u.g[1], u.p);';
const GAME_TWICE = GAME.replace('let r = findPath(w, u.x, u.z, u.g[0], u.g[1], u.p);', TWICE);
const GAME_NEEDS2 = GAME.replace('  if decay(w, u) { return; }\n  let K = w.kinds[u.k];', '  if decay(w, u) { return; }\n  if decay(w, u) { return; }\n  let K = w.kinds[u.k];');
async function partsOf() {
  if (GAME_TWICE === GAME || GAME_NEEDS2 === GAME) throw new Error('measure: game.era no longer has the search of paths() or the decay of act() this measurement doubles');
  const out = [];
  const sum = (x) => x.runs.reduce((a, r) => a + r.fuel, 0);
  for (const [k, c] of [['a moving', { setup: setups.a, plan: 'moving' }], ['c moving', { setup: setups.c, plan: 'moving' }], ['w a working', { setup: wsetups.a, plan: 'working' }], ['w c working', { setup: wsetups.c, plan: 'working' }]]) {
    const base = { name: k, way: 'tick', n: 1, ticks: T, seed: 7, ...c };
    const once = await measureCase({ ...base, game: GAME }), paths = await measureCase({ ...base, game: GAME_TWICE });
    const row = { name: k, once: sum(once), paths: sum(paths) - sum(once) };
    if (c.plan === 'working') row.needs = sum(await measureCase({ ...base, game: GAME_NEEDS2 })) - sum(once);
    out.push(row);
  }
  return out;
}
// ---------------------------------------------------------------- the share an N-ticks case needs
// (Node only: fuel and endings are the same in every engine). A run stops at its own count of its work (README.md,
// "The fuel of a run"), which is above what it spends: on a share of the fuel spent the world ends fewer than its n
// ticks a block and falls behind the clock. So the margin of the limits is taken on the smallest share, in steps of
// NEED_STEP, on which every block of the case ends its n ticks, not on the fuel spent.
const NEED_STEP = 250000, NEED_MAX = 10000000;
async function sharesNeeded(results) {
  const out = [];
  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    if (c.way !== 'tick' || c.n === 1) continue;
    const spent = Math.max(...results[i].runs.map((r) => r.fuel));
    const holds = (runs) => runs.every((r) => r.ending === 0 && (r.done ?? c.n) === c.n);
    const step = c.step || NEED_STEP;
    let need = null;
    if (holds(results[i].runs)) {
      for (let share = Math.max(step, Math.ceil(spent / step) * step); share <= NEED_MAX; share += step) {
        let r;
        try { r = await measureCase({ ...c, share, game: GAME, move: MOVE }); } catch (e) { if (/setup ended/.test(e.message)) continue; throw e; }
        if (holds(r.runs)) { need = share; break; }
      }
    }
    out.push({ name: c.name, n: c.n, spent, need, step });
  }
  return out;
}
const POSITION_ERROR = 0.01; // game.test.js: a unit's position within 0.01 of the game's
/** What one run of each world may need at the most (setup's floor, README.md "The fuel of a run"). */
function floors() {
  const out = {};
  const floorOf = (setup) => { const g = new GameWorld({ game: GAME, share: 1 }); return Number(/may need (\d+)/.exec(g.setup({ ...setup, share: 1 }).text)[1]); };
  for (const [k, s] of Object.entries(setups)) out[k] = floorOf(s);
  for (const [k, s] of Object.entries(wsetups)) out['w ' + k] = floorOf(s);
  for (const name of [...SITUATIONS, ...WORK_NAMES, 'long']) { const s = situation(name); out[name] = floorOf(setupOf(s.world, s.owners, 1, undefined, { work: !!s.work })); }
  return out;
}

// ---------------------------------------------------------------- the engines
async function inNode() {
  const out = { cases: [] };
  for (const c of job.cases) out.cases.push(await measureCase({ ...c, game: GAME, move: MOVE }));
  if (job.paths) out.paths = pathCosts({ ...job.paths, game: GAME });
  if (job.load) out.load = loadCost({ ...job.load, game: GAME });
  if (job.wload) out.wload = loadCost({ ...job.wload, game: GAME });
  if (!quick) { out.need = await sharesNeeded(out.cases); out.fidelity = fidelity(); out.fidelityWork = fidelityWork(); out.parts = await partsOf(); out.floors = floors(); }
  return out;
}
const ALLOWED = /^\/(src|game)\/[A-Za-z0-9._/-]+\.(js|json|era)$/;
const PAGE = '<!doctype html><meta charset="utf-8"><title>game measure</title>';
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (rel === '/page.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PAGE); return; }
  const file = path.join(root, rel);
  if (!ALLOWED.test(rel) || rel.includes('..') || !file.startsWith(root + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': rel.endsWith('.js') ? 'text/javascript' : rel.endsWith('.json') ? 'application/json' : 'text/plain; charset=utf-8' });
  res.end(fs.readFileSync(file));
});
function launchOptions(engine) {
  const cache = path.join(os.homedir(), '.cache/ms-playwright');
  const dirs = fs.existsSync(cache) ? fs.readdirSync(cache) : [];
  const tries = [];
  if (engine === 'chromium') {
    if (process.env.ERAFABER_CHROMIUM) tries.push({ executablePath: process.env.ERAFABER_CHROMIUM });
    for (const d of dirs.filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
      const exe = path.join(cache, d, 'chrome-linux64/chrome');
      if (fs.existsSync(exe)) tries.push({ executablePath: exe });
    }
  }
  tries.push({});
  return tries;
}
async function inPage(j) {
  return new Promise((resolve) => {
    const w = new Worker('/game/measure-worker.js', { type: 'module' });
    w.onmessage = (e) => { w.terminate(); resolve(e.data); };
    w.onerror = (e) => { w.terminate(); resolve({ failed: 'worker error: ' + (e.message || 'unknown') }); };
    w.postMessage(j);
  });
}

// ---------------------------------------------------------------- the tables
const f0 = (x) => Math.round(x).toLocaleString('en-US');
const f2 = (x) => x.toFixed(x < 10 ? 2 : 1);
function summary(c) {
  const ok = c.runs.filter((r) => r.ending === 0);
  const fuel = spread(c.runs.map((r) => r.fuel)), ms = spread(c.runs.map((r) => r.ms + r.msApply + r.msDigest));
  const box = spread(c.runs.map((r) => r.ms)), dig = spread(c.runs.map((r) => r.msDigest)), app = spread(c.runs.map((r) => r.msApply));
  const dn = ok.map((r) => r.done ?? c.n), done = { median: spread(dn).median, least: dn.length ? Math.min(...dn) : 0 };
  return { fuel, ms, box, dig, app, done, notOk: c.runs.length - ok.length, nsPerFuel: (c.runs.reduce((a, r) => a + r.ms, 0) * 1e6) / Math.max(1, c.runs.reduce((a, r) => a + r.fuel, 0)) };
}
const report = {};
let failed = false;
function print(engine, r) {
  if (r.failed) { console.log(`${engine}: FAILED ${r.failed.split('\n')[0]}`); failed = true; return; }
  console.log(`\n${engine}`);
  console.log('| case | way | ticks a block | blocks | units | fuel a block, median / p99 / worst | ms a block, median / p99 / worst | of it: box / apply / digest (median ms) | ns a unit | not ok | ticks ended a block: median / least | orders: calls, fuel a call, ms a call | state keys / characters |');
  console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const c of r.cases) {
    const s = summary(c);
    const per = c.orders.count ? `${c.orders.count}, ${f0(c.orders.fuel / c.orders.count)}, ${f2(c.orders.ms / c.orders.count)}` : '0';
    // on a node of the chain the block is timed whole (the rule, applying, the digest, hash and signature): n/a apart
    const parts = c.way === 'chain' ? `${f2(s.box.median)} (the whole block) / n/a / n/a` : `${f2(s.box.median)} / ${f2(s.app.median)} / ${f2(s.dig.median)}`;
    const size = c.way === 'chain' ? `${f0(c.state.keys)} / n/a` : `${f0(c.state.keys)} / ${f0(c.state.chars)}`;
    console.log(`| ${c.name} | ${c.way} | ${c.n} | ${c.runs.length} | ${c.units} | ${f0(s.fuel.median)} / ${f0(s.fuel.p99)} / ${f0(s.fuel.worst)} | ${f2(s.ms.median)} / ${f2(s.ms.p99)} / ${f2(s.ms.worst)} | ${parts} | ${s.nsPerFuel.toFixed(1)} | ${s.notOk} | ${f0(s.done.median)} / ${f0(s.done.least)} | ${per} | ${size} |`);
  }
  if (r.paths) {
    const pf = spread(r.paths.map((p) => p.fuel)), pm = spread(r.paths.map((p) => p.ms)), pe = spread(r.paths.map((p) => p.exp));
    console.log(`paths: ${r.paths.length} searches of a settler to a point of its land: fuel median ${f0(pf.median)}, worst ${f0(pf.worst)}; ms median ${f2(pm.median)}, worst ${f2(pm.worst)}; cells expanded median ${f0(pe.median)}, worst ${f0(pe.worst)}; ${r.paths.filter((p) => p.exp === 0).length} straight lines (no search)`);
  }
  if (r.load) console.log(`load: reading the units of 24 lands of 30 and writing back the tick alone: ${f0(r.load.fuel)} fuel, ${f2(r.load.ms)} ms`);
  if (r.wload) console.log(`load, the working world: reading the units of 24 lands of 30 and writing back the tick alone: ${f0(r.wload.fuel)} fuel, ${f2(r.wload.ms)} ms`);
  if (r.need) {
    console.log(`\nthe share an N-ticks case needs: the smallest (steps of ${f0(NEED_STEP)}) on which every block ends its n ticks | case | ticks a block | fuel spent, worst | share needed |`);
    for (const x of r.need) console.log(`| ${x.name} | ${x.n} | ${f0(x.spent)} | ${x.need === null ? `more than ${f0(NEED_MAX)} (the box's limit of a call)` : f0(x.need) + (x.step && x.step !== NEED_STEP ? ` (steps of ${f0(x.step)})` : '')} |`);
  }
  if (r.fidelity) {
    console.log(`\nthe replays against the game by the rule's share (a tick a block): | situation | ${FIDELITY_SHARES.map(f0).join(' | ')} |`);
    for (const row of r.fidelity) console.log(`| ${row.name} | ${row.shares.map((x) => (x.refused ? 'refused at setup' : x.notOk ? `${x.notOk} not ok` : x.same ? 'the game\'s' : `from tick ${x.first}, up to ${x.worst === Infinity ? 'a unit missing' : x.worst.toFixed(2)}${x.sameKills ? '' : ', kills differ'}`)).join(' | ')} |`);
  }
  if (r.fidelityWork) {
    console.log(`\nthe second part's replays beside the game by the rule's share (a tick a block): | situation | ${WORK_SHARES.map(f0).join(' | ')} |`);
    for (const row of r.fidelityWork) console.log(`| ${row.name} | ${row.shares.map((x) => (x.failed ? x.failed : x.parted.length ? `parted: ${x.parted.map((p) => `land ${p[1]} at ${p[0]} (${p[2]})`).join(', ')}` : 'the game\'s')).join(' | ')} |`);
  }
  if (r.parts) for (const p of r.parts) console.log(`the parts of ${T} ticks, ${p.name}: ${f0(p.once)} fuel; the path searches at least ${f0(p.paths)} (${(p.paths / p.once * 100).toFixed(1)} %)${p.needs !== undefined ? `; the needs' decay ${f0(p.needs)} (${(p.needs / p.once * 100).toFixed(1)} %)` : ''} (each done twice, the difference)`);
  if (r.floors) console.log(`floors (what one run of the world may need): ${Object.entries(r.floors).map(([k, v]) => `${k} ${f0(v)}`).join(', ')}`);
  report[engine] = { ...r, load: r.load, machine: os.loadavg().map((x) => x.toFixed(2)).join(' ') };
}

console.log(`the chain's constants: a block ${f0(CHAIN.blockFuel)} fuel, the rules ${f0(RULES.fuel)}, a rule's share ${f0(RULES.share)}; the price test's factor ${PRICE_FACTOR}`);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
if (port === 3000) throw new Error('port 3000 is not ours');
try {
  if (engines.includes('node')) print('node ' + process.version, await inNode());
  const want = ['chromium', 'firefox'].filter((e) => engines.includes(e));
  if (want.length) {
    const pw = await import('playwright-core');
    for (const engine of want) {
      let browser = null, last = null;
      for (const t of launchOptions(engine)) { try { browser = await pw[engine].launch({ headless: true, ...t }); break; } catch (e) { last = e; } }
      if (!browser) { console.log(`${engine}: FAILED to launch (${String(last && last.message).split('\n')[0]})`); failed = true; continue; }
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(1800000);
        await page.goto(`http://127.0.0.1:${port}/page.html`);
        print(`${engine} ${browser.version()}`, await page.evaluate(inPage, job));
      } catch (e) { console.log(`${engine}: FAILED ${String(e && e.message).split('\n')[0]}`); failed = true; } finally { await browser.close().catch(() => {}); }
    }
  }
} finally { server.close(); }
if (outFile) fs.writeFileSync(outFile, JSON.stringify(report));
console.log(failed ? '\nmeasure: FAILED' : `\nmeasure: done in ${Object.keys(report).join(', ')}`);
process.exitCode = failed ? 1 : 0;
