// (8) Determinism and portability of the simulation (ROADMAP stage 1).
//   1. Node versus Node: two fresh worlds, same seed, the scripted game of lib/det-script.mjs over
//      20 game minutes (gathering, crafting, building, recruiting, combat, raids, truce, needs,
//      market trades): the state hash and the event stream agree at every 100th tick.
//   2. Save/load: saves at three ticks (early, with shots in flight, late) are loaded into a new
//      World with memoryStorage and continued to the end: every later checkpoint equals the
//      uninterrupted run.
//   3. Cross-engine: the sim/ simulation modules are served raw from a local HTTP server and
//      imported by a page in every cached Playwright engine (Chromium always; Firefox and WebKit
//      when a build is cached); the page runs the SAME det-script.mjs and its checkpoint hashes
//      must equal Node's. A save written in the browser must load in Node and continue identically.
// On a mismatch the scenario re-runs both sides hashing every tick between the last equal and
// the first different checkpoint, and reports the first differing tick and field (state-diff.mjs).
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Report } from '../lib/check.mjs';
import { play, MINUTES, OFFLINE_S, SEED } from '../lib/det-script.mjs';
import { diffStates, describeDiff } from '../lib/state-diff.mjs';
import { World, canonicalJson, hashHex } from '../../../sim/world.js';
import { plotOrigin, CONFIG } from '../../../sim/config.js';
import { TRUCE } from '../../../sim/rules.js';
import { memoryStorage } from '../../../sim/storage.js';

export const name = 'determinism';
export const description = 'Same seed + inputs: equal state hashes Node vs Node, after save/load, and in Chromium (and Firefox/WebKit if cached)';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const SERVER = path.join(ROOT, 'sim');
const LIB = path.join(ROOT, 'scripts', 'verify', 'lib');
const TICKS = MINUTES * 60 * CONFIG.TICK_HZ;
const EVERY = 100;
const NODE_API = { World, canonicalJson, hashHex, plotOrigin, TICK_HZ: CONFIG.TICK_HZ };
const BROWSER_SAVE_AT = 5000;

/** Node runner: play() with memoryStorage (the real one) for saves. */
const nodeRun = async (opts) => play(NODE_API, { makeStorage: () => memoryStorage(), ...opts });

/** Index of the first checkpoint where two lists differ (state hash or events), -1 if none. */
function firstMismatch(a, b, { events = true, from = -Infinity } = {}) {
  const bt = new Map(b.map((c) => [c[0], c]));
  for (const c of a) {
    if (c[0] <= from) continue;
    const d = bt.get(c[0]);
    if (!d || d[1] !== c[1] || (events && c[0] - EVERY >= from && d[2] !== c[2])) return { tick: c[0], a: c, b: d || null };
  }
  if (a.filter((c) => c[0] > from).length !== b.filter((c) => c[0] > from).length) return { tick: NaN, a: null, b: null, lengths: [a.length, b.length] };
  return null;
}

/**
 * Finds the first tick in (lo, hi] where two runners disagree and the first differing field.
 * runX/runY take play() options and resolve to play() results; `base` is merged into both.
 */
async function diagnose(runX, runY, lo, hi, base = {}) {
  const opts = { ...base, ticks: hi, perTick: [lo, hi] };
  const [x, y] = await Promise.all([runX(opts), runY(opts)]);
  const ym = new Map(y.perTick);
  const first = x.perTick.find(([t, h]) => ym.get(t) !== h);
  if (!first) return { tick: null, text: `state hashes equal on every tick in (${lo}, ${hi}]: only the event stream differs` };
  const t = first[0];
  const cap = { ...base, ticks: t, captureAt: [t - 1, t] };
  const [cx, cy] = await Promise.all([runX(cap), runY(cap)]);
  const before = cx.captures[t - 1] !== undefined && cy.captures[t - 1] !== undefined ? diffStates(cx.captures[t - 1], cy.captures[t - 1]) : null;
  const d = diffStates(cx.captures[t], cy.captures[t]);
  return { tick: t, equalBefore: before ? before.equal : null, count: d.count, first: d.first, diffs: d.diffs.slice(0, 8),
    text: `first differing tick ${t} (states at ${t - 1} ${before ? (before.equal ? 'equal' : 'ALSO differ') : 'not compared'}); ${describeDiff(d)}` };
}

/** Relative imports of world.js, transitively (the modules a browser must load). */
function simulationModules() {
  const seen = [];
  const visit = (f) => {
    if (seen.includes(f)) return;
    seen.push(f);
    const src = fs.readFileSync(path.join(SERVER, f), 'utf8');
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+['"]([^'"]+)['"]/g)) {
      if (m[1].startsWith('./')) visit(m[1].slice(2));
    }
  };
  visit('world.js');
  return seen;
}

/** Tiny static server: /sim/*.js and the two engine-neutral verify libs, nothing else. */
function staticServer() {
  const misses = [];
  const srv = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = null;
    if (url === '/' || url === '/det.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><meta charset="utf-8"><title>erafaber determinism</title><body>determinism</body>');
      return;
    }
    let m;
    if ((m = /^\/sim\/([\w-]+\.js)$/.exec(url))) file = path.join(SERVER, m[1]);
    else if ((m = /^\/net\/([\w-]+\.js)$/.exec(url))) file = path.join(ROOT, 'net', m[1]);   // (what sim/ passes on)
    else if ((m = /^\/scripts\/verify\/lib\/(det-script|state-diff)\.mjs$/.exec(url))) file = path.join(LIB, `${m[1]}.mjs`);
    if (!file || !fs.existsSync(file)) {
      if (url !== '/favicon.ico') misses.push(url);
      res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return;
    }
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
    res.end(fs.readFileSync(file));
  });
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve({ srv, misses, base: `http://127.0.0.1:${srv.address().port}` })));
}

/** Playwright launch options for each engine, cached builds only (nothing is downloaded). */
function chromiumTries() {
  const tries = [];
  if (process.env.ERAFABER_CHROMIUM) tries.push({ executablePath: process.env.ERAFABER_CHROMIUM });
  tries.push({ channel: 'chromium' }, {});
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), '.cache', 'ms-playwright');
  try {
    for (const d of fs.readdirSync(cache).filter((n) => n.startsWith('chromium_headless_shell-')).sort().reverse()) {
      const exe = path.join(cache, d, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
      if (fs.existsSync(exe)) tries.push({ executablePath: exe });
    }
  } catch { /* no cache folder */ }
  return tries;
}

async function launchEngine(pw, engine) {
  const tries = engine === 'chromium' ? chromiumTries() : [{}];
  let last;
  for (const t of tries) {
    try {
      const browser = await pw[engine].launch({ headless: true, ...t });
      return { browser, label: `${engine} ${browser.version()}${t.executablePath ? ` (${t.executablePath})` : t.channel ? ` (channel ${t.channel})` : ''}` };
    } catch (e) { last = e; }
  }
  return { browser: null, error: (last?.message || 'no launch options').split('\n')[0] };
}

/** Imports every simulation module in the page; → [{ module, error }] for the ones that fail. */
async function importErrors(page, modules) {
  return page.evaluate(async (mods) => {
    const bad = [];
    for (const m of mods) {
      try { await import(`/sim/${m}`); } catch (e) { bad.push({ module: m, error: `${e?.name}: ${e?.message}` }); }
    }
    return bad;
  }, modules);
}

/** play() inside the page, on the modules served raw. */
const pageRun = (page) => (opts) => page.evaluate(async (o) => {
  const W = await import('/sim/world.js');
  const C = await import('/sim/config.js');
  const S = await import('/scripts/verify/lib/det-script.mjs');
  return S.play({ World: W.World, canonicalJson: W.canonicalJson, hashHex: W.hashHex, plotOrigin: C.plotOrigin, TICK_HZ: C.CONFIG.TICK_HZ }, o);
}, opts);

export async function run(ctx) {
  const r = new Report();
  const log = ctx?.log || (() => {});
  r.equal('det-script OFFLINE_S matches rules TRUCE.OFFLINE_S', OFFLINE_S, TRUCE.OFFLINE_S);
  r.metric('seed', SEED);
  r.metric('ticks', TICKS);

  // ---------- 1. Node versus Node ----------
  let t0 = performance.now();
  let wantShots = true;
  const a = await nodeRun({
    saveAt: [1234, BROWSER_SAVE_AT, 8888],
    saveWhen: (w, now) => (wantShots && now > 4000 && w.shots.length > 0 ? (wantShots = false, true) : false),
  });
  const b = await nodeRun({});
  r.metric('nodeRunMs', Math.round((performance.now() - t0) / 2));
  r.equal('checkpoints recorded', a.checkpoints.length, TICKS / EVERY);
  const mm = firstMismatch(a.checkpoints, b.checkpoints);
  if (mm) {
    const prev = Number.isFinite(mm.tick) ? mm.tick - EVERY : 0;
    const dg = await diagnose(nodeRun, nodeRun, prev, Number.isFinite(mm.tick) ? mm.tick : TICKS);
    r.metric('nodeVsNodeDivergence', dg);
    r.ok('Node vs Node: equal state hash and events at every checkpoint', false, `checkpoint ${mm.tick}: ${dg.text}`);
  } else r.ok(`Node vs Node: equal state hash and events at all ${a.checkpoints.length} checkpoints`, true);
  r.equal('Node vs Node: same command results', b.log, a.log);
  r.metric('kinds', a.kinds);
  r.metric('careTrips', a.care);
  r.metric('finalHash', a.endHash);

  // the script really exercised the simulation
  const did = (re) => a.log.some((l) => re.test(l) && /: ok$/.test(l));
  r.ok('gathering ordered', did(/gathers wood/) && did(/picks fruit/), a.log.filter((l) => /gather|fruit/.test(l)));
  r.ok('crafting by hand and at a workbench', did(/stone tools by hand/) && did(/crafts planks/) && did(/crafts a bow/), a.log.filter((l) => /crafts/.test(l)));
  r.ok('building parts and stations', did(/builds wall/) && did(/workbench/) && did(/builds a bed/), a.log.filter((l) => /build|workbench|campfire/.test(l)));
  r.ok('recruiting a settler and a dog', did(/recruits a settler/) && did(/recruits a dog/), a.log.filter((l) => /recruit/.test(l)));
  r.ok('market trades accepted', did(/A accepts/) && did(/B takes gift/) && did(/C accepts food offer/), a.log.filter((l) => /accept|gift|offer/.test(l)));
  // stage 1 review: adversarial names, near-360 rotations and the reclaim run inside tick()
  r.equal('adversarial names stored canonically', a.log.filter((l) => / [DEFG] is "/.test(l)),
    ['150 D is "aaaaaaaaaaaaaaaa bbb"', '150 E is "AAAAAAAAAAAAAAAA 2"', '150 F is "\u0264"', '150 G is "\uA7CB"', '160 D is "ddddddddddddddddddd"']);
  r.ok('near-360 rotations placed; gift addressed with a trailing space and other case taken',
    did(/A builds near-360 blocks/) && did(/C gift to D/) && did(/D takes gift/), a.log.filter((l) => /near-360|to D|D takes/.test(l)));
  r.ok('idle lands of F and G reclaimed inside tick()', did(/reclaim rules/) && !!a.saves[1234] && !!a.saves[8888]
    && JSON.parse(a.saves[1234].text).players.length === 7 && JSON.parse(a.saves[8888].text).players.length === 5,
  { at1234: a.saves[1234] && JSON.parse(a.saves[1234].text).players.map((p) => p.name), at8888: a.saves[8888] && JSON.parse(a.saves[8888].text).players.map((p) => p.name) });
  r.atLeast('combat hits', a.kinds.hit || 0, 10);
  r.atLeast('kills', a.kinds.kill || 0, 1);
  r.atLeast('raids that stole goods', a.kinds.raid || 0, 1);
  r.atLeast('truce on/off events', a.kinds.truce || 0, 2);
  r.ok('needs: eat, drink and sleep trips happened', (a.care.eat || 0) > 0 && (a.care.drink || 0) > 0 && (a.care.sleep || 0) > 0, a.care);
  r.ok('the state keeps changing', new Set(a.checkpoints.map((c) => c[1])).size > a.checkpoints.length * 0.9);

  // ---------- the diff tools find a planted difference ----------
  const PLANT = 4321;
  const planted = await diagnose(nodeRun, (o) => nodeRun({ ...o, perturbAt: PLANT }), 4300, 4400);
  r.ok('diff helper: a 1e-9 nudge is found at its tick and field',
    planted.tick === PLANT && planted.equalBefore === true && planted.count === 1 && /^units\[0 id=[^\]]+\]\.needs\.hunger$/.test(planted.first?.path || ''),
    planted.text);

  // ---------- 2. save at three ticks, load, continue ----------
  const points = Object.keys(a.saves).map(Number).filter((t) => t !== BROWSER_SAVE_AT).sort((x, y) => x - y);
  r.metric('savePoints', points.map((t) => ({ tick: t, shots: a.saves[t].shots, pathQueue: a.saves[t].pathQueue })));
  r.equal('three save points', points.length, 3);
  r.ok('one save point with shots in flight', points.some((t) => a.saves[t].shots > 0), r.metrics.savePoints);
  t0 = performance.now();
  for (const S of points) {
    const from = () => ({ storage: memoryStorage(a.saves[S].text) });
    const c = await nodeRun({ from: from() });
    r.equal(`load at ${S}: tick restored`, c.startTick, S);
    r.equal(`load at ${S}: hash right after loading`, c.startHash, a.saves[S].hash);
    const later = a.checkpoints.filter((x) => x[0] > S);
    const m2 = firstMismatch(later, c.checkpoints, { from: S });
    if (m2) {
      const prev = Number.isFinite(m2.tick) ? Math.max(S, m2.tick - EVERY) : S;
      const dg = await diagnose(nodeRun, (o) => nodeRun({ ...o, from: from() }), prev, Number.isFinite(m2.tick) ? m2.tick : TICKS);
      r.metric(`loadDivergence${S}`, dg);
      r.ok(`load at ${S}: every later checkpoint equals the uninterrupted run`, false, `checkpoint ${m2.tick}: ${dg.text}`);
    } else r.ok(`load at ${S}: ${c.checkpoints.length} later checkpoints equal the uninterrupted run (state and events)`, c.checkpoints.length === later.length);
    r.equal(`load at ${S}: same command results after loading`, c.log, a.log.filter((l) => +l.split(' ')[0] >= S));
  }
  r.metric('saveLoadMs', Math.round(performance.now() - t0));

  // ---------- 3. cross-engine ----------
  if (ctx?.browser === false) { r.metric('engines', 'skipped (--no-browser)'); return r.result(); }
  let pw;
  try { pw = await import('playwright-core'); } catch (e) {
    r.ok('playwright-core is installed (npm install)', false, e.message);
    return r.result();
  }
  const modules = simulationModules();
  r.metric('browserModules', modules);
  const { srv, misses, base } = await staticServer();
  const engines = {};
  r.metric('engines', engines);
  try {
    for (const engine of ['chromium', 'firefox', 'webkit']) {
      const { browser, label, error } = await launchEngine(pw, engine);
      if (!browser) {
        engines[engine] = `not run: ${error}`;
        if (engine === 'chromium') r.ok('a cached Chromium starts', false, error);
        continue;
      }
      engines[engine] = label;
      log(`${engine}: ${label}`);
      try {
        const page = await browser.newPage();
        const errs = [];
        page.on('pageerror', (e) => errs.push(e.message));
        await page.goto(`${base}/det.html`);
        const bad = await importErrors(page, modules);
        if (!r.ok(`${engine}: every simulation module imports unchanged (${modules.length})`, bad.length === 0,
          bad.map((x) => `${x.module}: ${x.error}`).join('; ') + (misses.length ? `; 404: ${misses.join(', ')}` : ''))) continue;
        const storageImport = await page.evaluate(async () => { try { await import('/sim/storage.js'); return 'imports'; } catch (e) { return `${e.name}: ${e.message}`; } });
        r.metric(`${engine}StorageJs`, storageImport);   // informative: storage.js is portable (memoryStorage only)

        const t1 = performance.now();
        const run = pageRun(page);
        const p = await run({ saveAt: [BROWSER_SAVE_AT] });
        r.metric(`${engine}RunMs`, Math.round(performance.now() - t1));
        const m3 = firstMismatch(a.checkpoints, p.checkpoints);
        if (m3) {
          const prev = Number.isFinite(m3.tick) ? m3.tick - EVERY : 0;
          const dg = await diagnose(nodeRun, run, prev, Number.isFinite(m3.tick) ? m3.tick : TICKS);
          r.metric(`${engine}Divergence`, dg);
          r.ok(`${engine} vs Node: equal state hash and events at every checkpoint`, false, `checkpoint ${m3.tick}: ${dg.text}`);
        } else r.ok(`${engine} vs Node: equal state hash and events at all ${p.checkpoints.length} checkpoints`, p.checkpoints.length === a.checkpoints.length);
        r.equal(`${engine} vs Node: same command results`, p.log, a.log);
        r.equal(`${engine} vs Node: same needs care trips`, p.care, a.care);

        // a save written in the browser: byte-identical to Node's, loads in Node and continues identically
        const bs = p.saves[BROWSER_SAVE_AT];
        r.ok(`${engine}: save at ${BROWSER_SAVE_AT} is byte-identical to Node's`, bs && bs.text === a.saves[BROWSER_SAVE_AT].text,
          bs ? `browser ${hashHex(bs.text)} (${bs.text.length} chars), node ${hashHex(a.saves[BROWSER_SAVE_AT].text)} (${a.saves[BROWSER_SAVE_AT].text.length})` : 'no save');
        if (bs) {
          const c = await nodeRun({ from: { storage: memoryStorage(bs.text) } });
          const later = a.checkpoints.filter((x) => x[0] > BROWSER_SAVE_AT);
          r.ok(`${engine} save loaded in Node continues like the uninterrupted run`, c.startHash === a.saves[BROWSER_SAVE_AT].hash && !firstMismatch(later, c.checkpoints, { from: BROWSER_SAVE_AT }),
            `start ${c.startHash} vs ${a.saves[BROWSER_SAVE_AT].hash}`);
        }
        r.equal(`${engine}: no page errors`, errs, []);
      } finally {
        await browser.close();
      }
    }
  } finally {
    await new Promise((res) => srv.close(res));
  }
  return r.result();
}
