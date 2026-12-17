// Scenario chain-game: delivery `chain-game-move` (blockchain/CONTRACT.md delivery 7, first part; blockchain/game/):
// movement and combat of today's game as Era programs, and the measurement that decides delivery 8.
//
// (1) The recorded battle (blockchain/test/game/guard-raid.json, recorded from the real game by
//     blockchain/game/record.mjs) on a chain of two nodes (lib/chain-game-probe.mjs; chain-game.js GameChain: a genesis
//     of chain version 2 seeding game.era and naming the game's fuel, the rule put in force by a vote of all), in Node
//     and in a worker of Chromium and of Firefox: every block agreed, the rule run at every block from its block of
//     coming into force, an order of another land's key refused 214, the units alive at every snapshot of the fixture
//     the game's, and the same head, heads and fuel in every engine.
// (2) The quick measurement: `npm run chain:measure -- --quick` (blockchain/game/measure.mjs) as a child process, and
//     the same cases (measure-core.js measureCase, loadCost) in Node and in each browser's worker, plus the 24-land
//     start replayed from its fixture (start.json, 300 ticks), whose fuel a tick must stay under the bounds the tests
//     state (blockchain/test/game.test.js START_TICK_FUEL, START_WORST_FUEL, read from its text). Fuel is consensus:
//     identical in every engine. The milliseconds are printed and kept in the metrics, never checked: time on a
//     loaded machine is not a check.
//     A quick case of every land ordering its settlers where they cannot go stays within the game chain's share.
// (3) Node: the same start, and that case, on the chain's default share of a rule (RULES.share): every tick ends ok
//     within it, since the path work a run may do is a part of the share (blockchain/game/README.md, "Paths").
// Delivery chain-box-paths: the game runs on chain version 3 (Era version 3), whose box searches paths (path(grid, ask));
// the battle's genesis must say so, the start's worst tick is now within the chain's default share, and the tests' fuel
// bounds of the start are restated to the new measure with the margin of before (at most MARGIN times what they bound:
// delivery chain-game-move set 65,000 over a median of 45,945 and 2,800,000 over a worst of 1,983,243, 1.41 times).
// No interface: no data-testid.
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Report, engineOn, stable } from '../lib/check.mjs';
import { launch } from './browser.mjs';
import { battleProbe, landSeed } from '../lib/chain-game-probe.mjs';
import { situation, setupOf, crowd, LANDS, unreachableOrders } from '../../../blockchain/game/situations.mjs';
import { fixtureFile } from '../../../blockchain/game/record.mjs';
import { GameChain, GAME_FUEL, GAME_CHAIN_VERSION } from '../../../blockchain/game/chain-game.js';
import { measureCase, loadCost, spread } from '../../../blockchain/game/measure-core.js';
import { ed25519, hash } from '../../../blockchain/src/crypto.js';
import { ENDING } from '../../../blockchain/src/box.js';
import { RULES } from '../../../blockchain/src/limits.js';

export const name = 'chain-game';
export const description = 'The game as programs (blockchain/game, delivery 7 first part): the recorded guard-raid battle on a two-node game chain to the same head, heads, fuel and units alive at every snapshot in Node, Chromium and Firefox; the quick measurement (npm run chain:measure -- --quick and its cases, with the 24-land start replayed) with identical fuel in the three engines and the start under the tests\' fuel bounds; milliseconds printed, not checked';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BOX = path.join(ROOT, 'blockchain');
const LIB = path.join(HERE, '..', 'lib');
const SERVED = ['chain-game-probe.mjs', 'chain-game-worker.mjs'];
const BATTLE = 'guard-raid';
const START = 'start';
const WORKER_MS = 60000;        // a browser worker's battle and cases, at most
const TOOL_MS = 60000;          // the quick measurement tool as a child process, at most
const BATTLE_AUTHOR = 7, BATTLE_VOTER = 2;   // the defending land authors and votes, as in game.test.js
const QUICK_TICKS = 20;         // measure.mjs --quick: T
const UNREACHABLE = 'unreachable, every land';

/** A bound the tests state, read from blockchain/test/game.test.js (importing it would run its tests). */
function testBound(name) {
  const text = fs.readFileSync(path.join(BOX, 'test', 'game.test.js'), 'utf8');
  const m = new RegExp(`export const ${name} = (\\d+);`).exec(text);
  return m ? Number(m[1]) : NaN;
}
const fixture = (n) => JSON.parse(fs.readFileSync(fixtureFile(n), 'utf8'));

/** The quick measurement's cases, as measure.mjs --quick builds them, and the start replayed from its fixture. */
function quickJob() {
  const named = (s) => setupOf(s.world, s.owners, 1);
  const a = named(crowd(3)), c = named(crowd(30));
  const add = (nm, way, n, set, extra = {}) => ({ name: nm, way, n, ticks: extra.ticks || QUICK_TICKS, plan: 'moving', setup: set, seed: 7, ...extra });
  const s = situation(START), fx = fixture(START), gate = named(situation('gate'));
  return {
    cases: [
      add('a 3 a land', 'tick', 1, a),
      add('a 3 a land', 'tick', 10, a, { ticks: 10 }),
      add('a 3 a land', 'event', 10, a, { ticks: 10 }),
      add('start replayed', 'tick', 1, named(s), { plan: 'replay', orders: fx.orders, ticks: fx.ticks }),
      // every land but 8 sends its settlers where they cannot go: the path work stays within the share
      add(UNREACHABLE, 'tick', 1, gate, { plan: 'replay', orders: unreachableOrders(gate, LANDS.filter((p) => p !== 8), QUICK_TICKS) }),
    ],
    load: { setup: c },
  };
}
/** What must be the same in every engine of a measured case: everything but the milliseconds. */
const fuelPrint = (c) => ({
  name: c.name, way: c.way, n: c.n, ticks: c.ticks, units: c.units, state: c.state,
  runs: c.runs.map((x) => [x.ending, x.fuel, x.keys, x.chars, x.memory]),
  orders: { count: c.orders.count, fuel: c.orders.fuel, refused: c.orders.refused, units: c.orders.units },
});
const msOf = (c) => { const s = spread(c.runs.map((x) => x.ms + x.msApply + x.msDigest)); return { median: +s.median.toFixed(2), worst: +s.worst.toFixed(2), mean: +s.mean.toFixed(2) }; };
const fuelOf = (c) => { const s = spread(c.runs.map((x) => x.fuel)); return { median: s.median, worst: s.worst }; };

/** Serves blockchain/src and blockchain/game read-only (no file that imports the game or Node), the probe, the worker and an empty page. */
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
  r.equal(`${E}: the battle's genesis is of chain version ${GAME_CHAIN_VERSION} with Era version 3 (the box's path search)`, x.genesis, { chain: GAME_CHAIN_VERSION, era: 3 });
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

export async function run(ctx) {
  const r = new Report();
  const log = ctx?.log || console.log;
  const t0 = performance.now();
  const game = fs.readFileSync(path.join(BOX, 'game', 'game.era'), 'utf8');
  const move = fs.readFileSync(path.join(BOX, 'game', 'move.era'), 'utf8');
  const START_TICK_FUEL = testBound('START_TICK_FUEL'), START_WORST_FUEL = testBound('START_WORST_FUEL');
  r.ok('the fuel bounds of the 24-land start are stated in blockchain/test/game.test.js', START_TICK_FUEL > 0 && START_WORST_FUEL > START_TICK_FUEL, `${START_TICK_FUEL}, ${START_WORST_FUEL}`);
  r.metric('bounds', { START_TICK_FUEL, START_WORST_FUEL, ruleShare: GAME_FUEL.ruleShare, chainShare: RULES.share });

  // ---------------------------------------------------------------- the battle and the job, built in Node from the game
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
  const job = quickJob();
  const ms = {};
  r.metric('ms', ms);

  // ---------------------------------------------------------------- Node
  let node = null;
  try {
    const x = await battleProbe({ GameChain, ed25519, hash, game, setup, battle, lands: LANDS });
    battleChecks(r, 'Node', x, fx, battle, null);
    const cases = [];
    for (const c of job.cases) cases.push(await measureCase({ ...c, game, move }));
    const load = loadCost({ ...job.load, game });
    node = { battle: x, cases, load };
    log(`Node: battle ${x.blocks} blocks, head ${x.head.hash.slice(0, 16)}, ${x.ms} ms (${x.msPerBlock.toFixed(2)} ms a block)`);
  } catch (e) {
    r.ok('Node: the battle and the quick cases ran to the end', false, String(e?.stack || e).split('\n').slice(0, 3).join(' | '));
  }
  if (node) {
    r.metric('battle', { head: node.battle.head, blocks: node.battle.blocks, fuel: spread(node.battle.fuel) });
    for (const c of node.cases) r.ok(`Node: every run of the case "${c.name}" (${c.way}, ${c.n} a block) ends ok`, c.runs.length > 0 && c.runs.every((x) => x.ending === ENDING.ok), JSON.stringify(c.runs.map((x) => x.ending)));
    const st = node.cases.find((c) => c.name === 'start replayed');
    const sf = fuelOf(st);
    r.metric('startFuel', sf);
    r.equal('the 24-land start replayed: ticks measured', st.runs.length, fixture(START).ticks);
    r.atMost('the 24-land start: median fuel of a tick (START_TICK_FUEL)', sf.median, START_TICK_FUEL);
    r.atMost('the 24-land start: worst fuel of a tick (START_WORST_FUEL)', sf.worst, START_WORST_FUEL);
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
    ms.node = { battleMsPerBlock: +node.battle.msPerBlock.toFixed(2), cases: node.cases.map((c) => ({ name: c.name, way: c.way, n: c.n, ...msOf(c) })), load: +node.load.ms.toFixed(2) };
    log(`Node ms a block: ${ms.node.cases.map((c) => `${c.name} (${c.way} ${c.n}): ${c.median} / ${c.worst}`).join('; ')}`);
  }
  // (3) the chain's default share: the path work a run may do is a part of it, so every tick of the start, and of
  // every land ordering its settlers where they cannot go, ends ok within it (the paths take more ticks than the game's)
  try {
    for (const name of ['start replayed', UNREACHABLE]) {
      const d = await measureCase({ ...job.cases.find((c) => c.name === name), game, move, share: RULES.share });
      const bad = d.runs.filter((x) => x.ending !== ENDING.ok).length;
      r.equal(`on the chain's default share (${RULES.share}) "${name}": ticks that do not end ok`, bad, 0);
      r.atMost(`on the chain's default share "${name}": the worst tick's fuel`, fuelOf(d).worst, RULES.share);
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
      const tc = rep[1].cases || [];
      r.equal('the tool\'s quick cases = the scenario\'s (name, way, ticks a block)', tc.map((c) => [c.name, c.way, c.n]), node.cases.slice(0, 3).map((c) => [c.name, c.way, c.n]));
      r.equal('the tool\'s fuel, endings, writes and state of every run = the scenario\'s Node runs', tc.map(fuelPrint), node.cases.slice(0, 3).map(fuelPrint));
      r.equal('the tool\'s load cost (24 lands of 30, no tick) = the scenario\'s', rep[1].load && rep[1].load.fuel, node.load.fuel);
    }
    fs.rmSync(path.dirname(outFile), { recursive: true, force: true });
    log(tool.out.split('\n').filter((l) => l.startsWith('|') || l.startsWith('measure')).join('\n'));
  }

  // ---------------------------------------------------------------- the browsers
  if (ctx?.browser === false) { r.metric('engines', 'skipped (--no-browser)'); r.metric('seconds', Math.round((performance.now() - t0) / 1000)); return r.result(); }
  let pw;
  try { pw = await import('playwright-core'); } catch (e) { r.ok('playwright-core is installed', false, e.message); return r.result(); }
  const { srv, base } = await staticServer();
  const engines = {};
  r.metric('engines', engines);
  try {
    for (const engine of ['chromium', 'firefox']) {
      if (!engineOn(engine)) { engines[engine] = 'not run (--engine)'; continue; }
      let browser;
      try { browser = engine === 'chromium' ? (await launch(pw.chromium)).browser : await pw.firefox.launch({ headless: true }); } catch (e) {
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
        const w = await page.evaluate(pageWorker, { url: '/chain-game-worker.mjs', message: { battle, setup, lands: LANDS, cases: job.cases, load: job.load }, ms: WORKER_MS });
        const totalMs = Math.round(performance.now() - t1);
        if (!w.ok) r.ok(`${engine}: the worker ran the battle and the cases to the end`, false, String(w.error).split('\n').slice(0, 3).join(' | '));
        else {
          battleChecks(r, engine, w.battle, fx, battle, node?.battle || null);
          if (!node) r.ok(`${engine}: Node ran the cases to compare with`, false, 'Node did not');
          else {
            r.equal(`${engine}: the fuel, endings, writes and state of every run of every quick case = Node's`, w.cases.map(fuelPrint), node.cases.map(fuelPrint));
            r.equal(`${engine}: the load cost = Node's`, w.load.fuel, node.load.fuel);
          }
          ms[engine] = { totalMs, battleMsPerBlock: +w.battle.msPerBlock.toFixed(2), cases: w.cases.map((c) => ({ name: c.name, way: c.way, n: c.n, ...msOf(c) })), load: +w.load.ms.toFixed(2) };
          log(`${engine} ms a block: ${ms[engine].cases.map((c) => `${c.name} (${c.way} ${c.n}): ${c.median} / ${c.worst}`).join('; ')}; battle ${ms[engine].battleMsPerBlock} ms a block; worker ${totalMs} ms`);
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
