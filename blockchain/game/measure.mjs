// npm run chain:measure -- [--quick] [--engines node,chromium,firefox] [--out FILE]
// The measurement of delivery 7 (blockchain/game/MEASURE.md): the game's tick as the chain runs it at every block, for
// 24 lands with (a) their 3 starting settlers, (b) 10 and (c) 30 settlers a land, all moving (a land orders its idle
// units to a point of its land at every block), and for the recorded raid situations (guard-raid, busy: their orders
// replayed); written three ways: a tick a block, N ticks a block (the same rule, game/cfg n), and movement as an
// event (move.era, a block of 10 ticks); and on a node of the chain (the block authored). In Node and in the cached
// Chromium and Firefox (playwright-core, as engines.mjs launches them; nothing is downloaded), each in a worker.
// --quick: Node only, the start and one block of each way: what the verification scenario runs. Prints the tables of
// MEASURE.md; --out writes every run. Serves blockchain/ read-only on a port the system picks (never 3000).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { measureCase, pathCosts, loadCost, spread } from './measure-core.js';
import { GameWorld } from './load.js';
import { situation, setupOf, crowd, LANDS, ownerName, SITUATIONS, unreachableOrders } from './situations.mjs';
import { fixtureFile } from './record.mjs';
import { ed25519, hash } from '../src/crypto.js';
import { PRICE_FACTOR } from '../src/prices.js';
import { CHAIN } from '../src/chain.js';
import { RULES } from '../src/limits.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const quick = process.argv.includes('--quick');
const engines = arg('--engines', quick ? 'node' : 'node,chromium,firefox').split(',');
const outFile = arg('--out', null);
const GAME = fs.readFileSync(path.join(here, 'game.era'), 'utf8');
const MOVE = fs.readFileSync(path.join(here, 'move.era'), 'utf8');

// ---------------------------------------------------------------- the inputs, from the game
const named = (world, owners) => setupOf(world, owners, 1);
const crowds = { a: crowd(3), b: crowd(10), c: crowd(30) };
const setups = {};
for (const [k, s] of Object.entries(crowds)) setups[k] = named(s.world, s.owners);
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
  add('b 10 a land', 'tick', 1, setups.b);
  add('c 30 a land', 'tick', 1, setups.c);
  for (const name of Object.keys(replays)) add('replay ' + name, 'tick', 1, replays[name].setup, { plan: 'replay', orders: replays[name].orders, ticks: replays[name].ticks });
  for (const [k, l] of [['one', 'one land'], ['every', 'every land']]) add(`unreachable, ${l}`, 'tick', 1, enclosure.setup, { plan: 'replay', orders: enclosure[k] });
  for (const n of [5, 10]) for (const [k, l] of [['a', '3'], ['b', '10'], ['c', '30']]) add(`${k} ${l} a land`, 'tick', n, setups[k]);
  for (const name of ['guard-raid', 'busy']) add('replay ' + name, 'tick', 10, replays[name].setup, { plan: 'replay', orders: replays[name].orders, ticks: replays[name].ticks });
  for (const [k, l] of [['one', 'one land'], ['every', 'every land']]) add(`unreachable, ${l}`, 'tick', 10, enclosure.setup, { plan: 'replay', orders: enclosure[k] });
  for (const [k, l] of [['a', '3'], ['b', '10'], ['c', '30']]) add(`${k} ${l} a land`, 'event', 10, setups[k]);
  add('a 3 a land', 'chain', 1, chainSetup, { people: chainSeeds, ticks: 100 });
} else {
  add('a 3 a land', 'tick', 10, setups.a, { ticks: 10 });
  add('a 3 a land', 'event', 10, setups.a, { ticks: 10 });
}
const job = { cases, paths: quick ? null : { setup: setups.a, pairs }, load: { setup: setups.c } };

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
const setupsScale = setups.a.num.scale.pos;

// ---------------------------------------------------------------- the part of a run's fuel in its path searches
// (Node only): (a) and (c) a tick a block, all moving, 200 ticks, with every search of the tick done twice (the same
// answer, the second kept): the difference is at least what the searches spend (the first one's path work also
// lowers what the run may spend on later searches, so the difference is a lower bound)
const TWICE = 'let r0 = findPath(w, u.x, u.z, u.g[0], u.g[1], u.p);\n    let r = findPath(w, u.x, u.z, u.g[0], u.g[1], u.p);';
const GAME_TWICE = GAME.replace('let r = findPath(w, u.x, u.z, u.g[0], u.g[1], u.p);', TWICE);
async function pathsPart() {
  if (GAME_TWICE === GAME) throw new Error('measure: game.era no longer has the search of paths() this measurement doubles');
  const out = [];
  for (const k of ['a', 'c']) {
    const c = { name: k, way: 'tick', n: 1, ticks: T, plan: 'moving', setup: setups[k], seed: 7 };
    const once = await measureCase({ ...c, game: GAME }), twice = await measureCase({ ...c, game: GAME_TWICE });
    const sum = (x) => x.runs.reduce((a, r) => a + r.fuel, 0);
    out.push({ name: k, once: sum(once), twice: sum(twice) });
  }
  return out;
}
const POSITION_ERROR = 0.01; // game.test.js: a unit's position within 0.01 of the game's

// ---------------------------------------------------------------- the engines
async function inNode() {
  const out = { cases: [] };
  for (const c of job.cases) out.cases.push(await measureCase({ ...c, game: GAME, move: MOVE }));
  if (job.paths) out.paths = pathCosts({ ...job.paths, game: GAME });
  if (job.load) out.load = loadCost({ ...job.load, game: GAME });
  if (!quick) { out.fidelity = fidelity(); out.pathsPart = await pathsPart(); }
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
  console.log('| case | way | ticks a block | blocks | units | fuel a block, median / worst | ms a block, median / worst | of it: box / apply / digest (median ms) | ns a unit | not ok | ticks ended a block: median / least | orders: calls, fuel a call, ms a call | state keys / characters |');
  console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const c of r.cases) {
    const s = summary(c);
    const per = c.orders.count ? `${c.orders.count}, ${f0(c.orders.fuel / c.orders.count)}, ${f2(c.orders.ms / c.orders.count)}` : '0';
    // on a node of the chain the block is timed whole (the rule, applying, the digest, hash and signature): n/a apart
    const parts = c.way === 'chain' ? `${f2(s.box.median)} (the whole block) / n/a / n/a` : `${f2(s.box.median)} / ${f2(s.app.median)} / ${f2(s.dig.median)}`;
    const size = c.way === 'chain' ? `${f0(c.state.keys)} / n/a` : `${f0(c.state.keys)} / ${f0(c.state.chars)}`;
    console.log(`| ${c.name} | ${c.way} | ${c.n} | ${c.runs.length} | ${c.units} | ${f0(s.fuel.median)} / ${f0(s.fuel.worst)} | ${f2(s.ms.median)} / ${f2(s.ms.worst)} | ${parts} | ${s.nsPerFuel.toFixed(1)} | ${s.notOk} | ${f0(s.done.median)} / ${f0(s.done.least)} | ${per} | ${size} |`);
  }
  if (r.paths) {
    const pf = spread(r.paths.map((p) => p.fuel)), pm = spread(r.paths.map((p) => p.ms)), pe = spread(r.paths.map((p) => p.exp));
    console.log(`paths: ${r.paths.length} searches of a settler to a point of its land: fuel median ${f0(pf.median)}, worst ${f0(pf.worst)}; ms median ${f2(pm.median)}, worst ${f2(pm.worst)}; cells expanded median ${f0(pe.median)}, worst ${f0(pe.worst)}; ${r.paths.filter((p) => p.exp === 0).length} straight lines (no search)`);
  }
  if (r.load) console.log(`load: reading the units of 24 lands of 30 and writing back the tick alone: ${f0(r.load.fuel)} fuel, ${f2(r.load.ms)} ms`);
  if (r.fidelity) {
    console.log(`\nthe replays against the game by the rule's share (a tick a block): | situation | ${FIDELITY_SHARES.map(f0).join(' | ')} |`);
    for (const row of r.fidelity) console.log(`| ${row.name} | ${row.shares.map((x) => (x.refused ? 'refused at setup' : x.notOk ? `${x.notOk} not ok` : x.same ? 'the game\'s' : `from tick ${x.first}, up to ${x.worst === Infinity ? 'a unit missing' : x.worst.toFixed(2)}${x.sameKills ? '' : ', kills differ'}`)).join(' | ')} |`);
  }
  if (r.pathsPart) for (const p of r.pathsPart) console.log(`the path searches of ${T} ticks, ${p.name} all moving: at least ${f0(p.twice - p.once)} of ${f0(p.once)} fuel (${((p.twice - p.once) / p.once * 100).toFixed(1)} %; every search done twice, the difference)`);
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
        page.setDefaultTimeout(900000);
        await page.goto(`http://127.0.0.1:${port}/page.html`);
        print(`${engine} ${browser.version()}`, await page.evaluate(inPage, job));
      } catch (e) { console.log(`${engine}: FAILED ${String(e && e.message).split('\n')[0]}`); failed = true; } finally { await browser.close().catch(() => {}); }
    }
  }
} finally { server.close(); }
if (outFile) fs.writeFileSync(outFile, JSON.stringify(report));
console.log(failed ? '\nmeasure: FAILED' : `\nmeasure: done in ${Object.keys(report).join(', ')}`);
process.exitCode = failed ? 1 : 0;
