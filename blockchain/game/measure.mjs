// npm run chain:measure -- [--quick | --fuel] [--engines node,chromium] [--out FILE]
// (Firefox is no node of the World on the chain, DECISIONS.md D10: run only when named, --engines firefox; since delivery
// chain-era-v4 the measurement is of Node and Chromium; and a region of one land of 10, the scale study's unit of work.)
// The measurement of delivery 7 (blockchain/game/MEASURE.md): the game's tick as the chain runs it at every block, for
// 24 lands with (a) their 3 starting settlers, (b) 10 and (c) 30 settlers a land, all moving (a land orders its idle
// units to a point of its land at every block), and since the second part all working (the world with its goods: a
// land sends its idle settlers to gather at its trees, rocks, bushes and reeds and crafts stone tools every 50 ticks;
// their needs spread so that some eat, drink and sleep), and for the recorded situations (their orders replayed);
// written three ways: a tick a block, N ticks a block (the same rule, game/cfg n), and movement as an event (move.era,
// a block of 10 ticks); and on a node of the chain (the block authored). In Node and in the cached Chromium and Firefox
// (playwright-core, as engines.mjs launches them; nothing is downloaded), each in a worker, one case at a time with
// nothing else running: they are timed. Then what is fuel and endings alone, in Node on threads (measure-fuel.mjs): the
// share each recorded situation needs to give the game's results, the parts of a run's fuel (paths, needs) measured by
// doing that work twice, the floor of each world, and the share each N-ticks case needs to end its n ticks at every
// block (the share the margin of the limits is taken on). --fuel: only that and the fuel of every case, all on threads,
// no times: for a change of the programs. --quick: Node only, the start and one block of each way: what the
// verification scenario runs. Prints the tables of MEASURE.md; --out writes every run.
// Serves blockchain/ read-only on a port the system picks (never 3000).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { measureCase, pathCosts, loadCost, spread } from './measure-core.js';
import { situation, setupOf, crowd, LANDS, SITUATIONS, unreachableOrders } from './situations.mjs';
import { fixtureFile } from './record.mjs';
import { runJobs } from '../test/job-pool.mjs';
import { ed25519, hash } from '../src/crypto.js';
import { PRICE_FACTOR } from '../src/prices.js';
import { CHAIN } from '../src/chain.js';
import { RULES } from '../src/limits.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
{
  const usage = 'usage: node blockchain/game/measure.mjs [--quick | --fuel] [--engines node,chromium] [--out FILE]';
  const given = process.argv.slice(2), valued = new Set(['--engines', '--out']);
  if (given.includes('--help') || given.includes('-h')) { console.log(usage); process.exit(0); }
  const unknown = given.filter((a, i) => !valued.has(given[i - 1]) && !valued.has(a) && a !== '--quick' && a !== '--fuel');
  if (unknown.length) { console.error('measure: unknown ' + unknown.join(' ') + '\n' + usage); process.exit(2); }
  if (given.includes('--fuel') && (given.includes('--quick') || given.includes('--engines'))) { console.error('measure: --fuel times nothing: it takes no --quick and no --engines\n' + usage); process.exit(2); }
}
const quick = process.argv.includes('--quick');
const fuelOnly = process.argv.includes('--fuel');
const engines = fuelOnly ? [] : arg('--engines', quick ? 'node' : 'node,chromium').split(',');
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
  // a region of one land of 10 (delivery chain-era-v4), as the scale study's
  add('region: one land of 10, working', 'tick', 1, regionSetup, { plan: 'working' });
  add('region: one land of 10, working', 'tick', 10, regionSetup, { plan: 'working' });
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

// ---------------------------------------------------------------- the parts that are fuel and endings alone
// (measure-fuel.mjs: the same in every engine, so in Node only, on threads, once nothing is being timed)
// The path work a run may do is a part of the share (README.md, "Paths"): below what a situation's searches need, its
// paths take more ticks than the game's.
const FIDELITY_SHARES = [250000, 350000, 500000, 1000000, 2000000, 3000000, 4000000, 6000000, 10000000];
// the second part's situations, replayed beside the game (game-lockstep.js) on smaller shares: the lands parted for
// a listed cause, or the first difference that has none (the share made the programs late: their units start later)
const WORK_SHARES = [500000, 1000000, 2000000, 10000000];
const WORK_NAMES = ['gather', 'craft', 'hunger', 'raid-work', 'ruin'];
/** The share an N-ticks case needs: in steps as measure-regions.mjs's, up to the box's limit of a call. */
const NEED_STEP = 10000, NEED_MAX = 10000000;
/** The parts of a run's fuel, each by doing it twice, against the case itself (a tick a block). */
const PARTS = [['a moving', 'a 3 a land'], ['c moving', 'c 30 a land'], ['w a working', 'w a 3 a land, working'], ['w c working', 'w c 30 a land, working']];
/** timed: the cases as Node ran them to time them (null: they are run here, for their fuel). */
async function fuelParts(timed) {
  const jobs = [], out = { need: [], fidelity: [], fidelityWork: [], parts: [], floors: {} };
  const ask = (job, weight, take) => jobs.push({ job, weight, take });
  if (!timed) { out.cases = []; cases.forEach((c, i) => ask({ op: 'case', c }, c.setup.units.length, (v) => { out.cases[i] = v; })); }
  for (const c of cases) if (c.way === 'tick' && c.n > 1) {
    const row = { name: c.name, n: c.n, counted: null, need: null };
    out.need.push(row);
    ask({ op: 'need', c, step: NEED_STEP, top: NEED_MAX }, 2 * c.setup.units.length, (v) => Object.assign(row, v));
  }
  const partOf = PARTS.map(([, name]) => cases.findIndex((c) => c.name === name && c.way === 'tick' && c.n === 1));
  PARTS.forEach(([name], i) => {
    const row = { name }, c = cases[partOf[i]];
    out.parts.push(row);
    for (const twice of c.plan === 'working' ? ['paths', 'needs'] : ['paths']) ask({ op: 'twice', c, twice }, c.setup.units.length, (v) => { row[twice] = v; });
  });
  for (const [list, op, names, shares, weight] of [[out.fidelity, 'fidelity', SITUATIONS, FIDELITY_SHARES, 100], [out.fidelityWork, 'fidelityWork', WORK_NAMES, WORK_SHARES, 1000]]) for (const name of names) {
    const row = { name, shares: [] };
    list.push(row);
    shares.forEach((share, i) => ask({ op, name, share }, weight, (v) => { row.shares[i] = v; }));
  }
  const floor = (key, job) => { out.floors[key] = null; ask({ op: 'floor', ...job }, 1, (v) => { out.floors[key] = v; }); };
  for (const [k, setup] of Object.entries(setups)) floor(k, { setup });
  for (const [k, setup] of Object.entries(wsetups)) floor('w ' + k, { setup });
  for (const name of [...SITUATIONS, ...WORK_NAMES, 'long']) floor(name, { name });
  jobs.sort((x, y) => y.weight - x.weight); // the longest first
  const values = await runJobs(new URL('./measure-fuel.mjs', import.meta.url), jobs.map((x) => x.job));
  values.forEach((v, i) => jobs[i].take(v));
  out.parts.forEach((row, i) => {
    row.once = (timed || out.cases)[partOf[i]].runs.reduce((a, r) => a + r.fuel, 0);
    for (const k of ['paths', 'needs']) if (row[k] !== undefined) row[k] -= row.once;
  });
  return out;
}

// ---------------------------------------------------------------- the engines
async function inNode() {
  const out = { cases: [] };
  for (const c of job.cases) out.cases.push(await measureCase({ ...c, game: GAME, move: MOVE }));
  if (job.paths) out.paths = pathCosts({ ...job.paths, game: GAME });
  if (job.load) out.load = loadCost({ ...job.load, game: GAME });
  if (job.wload) out.wload = loadCost({ ...job.wload, game: GAME });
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
  report[engine] = { ...r, load: r.load, machine: os.loadavg().map((x) => x.toFixed(2)).join(' ') };
}
function printFuel(r) {
  console.log('\nfuel and endings alone (the same in every engine)');
  if (r.cases) {
    console.log('| case | way | ticks a block | blocks | units | fuel a block, median / p99 / worst | the worst run counted | not ok | ticks ended a block: median / least | orders: calls, fuel a call | state keys / characters |');
    console.log('|---|---|---|---|---|---|---|---|---|---|---|');
    for (const c of r.cases) {
      const s = summary(c);
      console.log(`| ${c.name} | ${c.way} | ${c.n} | ${c.runs.length} | ${c.units} | ${f0(s.fuel.median)} / ${f0(s.fuel.p99)} / ${f0(s.fuel.worst)} | ${c.way === 'tick' ? f0(Math.max(...c.runs.map((x) => x.counted))) : 'n/a'} | ${s.notOk} | ${f0(s.done.median)} / ${f0(s.done.least)} | ${c.orders.count ? `${c.orders.count}, ${f0(c.orders.fuel / c.orders.count)}` : '0'} | ${f0(c.state.keys)} / ${c.way === 'chain' ? 'n/a' : f0(c.state.chars)} |`);
    }
  }
  console.log(`\nthe share a region needs for a tick (a group of k regions is given k): the smallest (steps of ${f0(NEED_STEP)}) on which every block ends its n ticks | case | ticks a block | the worst run counted | share needed |`);
  for (const x of r.need) console.log(`| ${x.name} | ${x.n} | ${x.counted === null ? 'n/a' : f0(x.counted)} | ${x.need === null ? `more than ${f0(NEED_MAX)} (the box's limit of a call)` : f0(x.need)} |`);
  console.log(`\nthe replays against the game by the rule's share (a tick a block): | situation | ${FIDELITY_SHARES.map(f0).join(' | ')} |`);
  for (const row of r.fidelity) console.log(`| ${row.name} | ${row.shares.map((x) => (x.refused ? 'refused at setup' : x.notOk ? `${x.notOk} not ok` : x.same ? 'the game\'s' : `from tick ${x.first}, up to ${x.worst === Infinity ? 'a unit missing' : x.worst.toFixed(2)}${x.sameKills ? '' : ', kills differ'}`)).join(' | ')} |`);
  console.log(`\nthe second part's replays beside the game by the rule's share (a tick a block): | situation | ${WORK_SHARES.map(f0).join(' | ')} |`);
  for (const row of r.fidelityWork) console.log(`| ${row.name} | ${row.shares.map((x) => (x.failed ? x.failed : x.parted.length ? `parted: ${x.parted.map((p) => `land ${p[1]} at ${p[0]} (${p[2]})`).join(', ')}` : 'the game\'s')).join(' | ')} |`);
  for (const p of r.parts) console.log(`the parts of ${T} ticks, ${p.name}: ${f0(p.once)} fuel; the path searches at least ${f0(p.paths)} (${(p.paths / p.once * 100).toFixed(1)} %)${p.needs !== undefined ? `; the needs' decay ${f0(p.needs)} (${(p.needs / p.once * 100).toFixed(1)} %)` : ''} (each done twice, the difference)`);
  console.log(`floors (what one run of the world may need): ${Object.entries(r.floors).map(([k, v]) => `${k} ${f0(v)}`).join(', ')}`);
  report.fuel = r;
}

console.log(`the chain's constants: a block ${f0(CHAIN.blockFuel)} fuel, the rules ${f0(RULES.fuel)}, a rule's share ${f0(RULES.share)}; the price test's factor ${PRICE_FACTOR}`);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
if (port === 3000) throw new Error('port 3000 is not ours');
let timed = null;
try {
  if (engines.includes('node')) { const r = await inNode(); timed = r.cases; print('node ' + process.version, r); }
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
if (fuelOnly || (engines.includes('node') && !quick)) printFuel(await fuelParts(timed));
if (outFile) fs.writeFileSync(outFile, JSON.stringify(report));
console.log(failed ? '\nmeasure: FAILED' : `\nmeasure: done in ${Object.keys(report).join(', ')}`);
process.exitCode = failed ? 1 : 0;
