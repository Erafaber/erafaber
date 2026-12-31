// (chain-tab) The game playable in one tab on the chain (delivery "chain-tab", blockchain/CONTRACT.md row 12c4: blockchain/tab/, client/tab-host.js; chain version 9). The REAL page of a build made with
// `blockchain/tab/build.mjs --test --rich`, served with its own headers, in a Chromium whose process the scenario starts itself: found by data-testid, clicked on its canvas, read through window.__game.
//   1. join: the facts, nothing made before the click, the World made, watching, a land; what a watcher's tools answer
//   2. by the page's own controls: a walk followed frame by frame, stations placed by a click; after 3, gather, crafts, settlers armed
//   3. the real AI helper linked by the code on screen: get_land, get_rules, crates, a dry run, PARTS parts in one call, refusals in words, an order; every call answered once
//      (a rich land begins with more than the page says it can store, 190, so nothing can be crafted or gathered before eight crates stand)
//   4. a second tab waits, and takes over when the first closes
//   5. KILLS times the browser's process is killed in the middle of orders: nothing told is lost, nothing is there twice; then once in the middle of one call of LARGE parts: it ends whole, once, and the page says so
//   6. two neighbours (the test build's): a raid on the player's land, told in a notice, a fight, and an offer accepted on the page, the goods on both sides
//   7. a reload: the same land, stats, World and neighbours
//   beside 6: the build without --test, played to its land: no neighbours, no answer to the test's question; the files of both builds
//   a build that names no World (client/site-config.js as it lies in the source): the page says so, offers no way in and makes nothing
//   Firefox, when cached: the page says that this World needs another browser, and makes nothing.
// The order is the clock's: neighbours take the World from its first copy, at block 60, so what needs none comes before.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Report, engineOn } from '../lib/check.mjs';
import { RANGE, impostor, scanSettled, spawnHelper, waitRangeFree } from '../lib/ai-helper.mjs';
import { notAsItLies, siteHolds } from '../lib/site-holds.mjs';
import { act, beside, chromiumPath, closePanel, follow, freePlaces, hasLand, isVisible, landOf, logOf, pickUnit, placeStation, serveSite, startChromium, stats, straightWay, treeInView, until, visible } from '../lib/chain-tab-browser.mjs';
import { RECIPES, STATIONS, TOOLS } from '../../../blockchain/game/rules.js';

export const name = 'chain-tab';
export const description = 'The game playable in one tab on the chain (blockchain, row 12c4), the real page in Chromium: join and a land, gather, craft, build and arm by the page\'s controls, the AI helper linked by code, a second tab, the browser killed in the middle of orders, a raid, a fight and a trade with neighbours of the test build, a reload; what the builds hold';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
// thresholds
const LAND_MS = 20000;        // from the click to the land, the first time (the contract)
const OPEN_MS = 8000;         // from opening the page to playing, the quickest of all openings. The contract's 5 s is of a machine that does nothing else (blockchain/game/MEASURE.md: 2 s); beside three
                              // other heavy scenarios, each drawing by the processor, the same openings took 4.4 to 7.6 s. metrics.play.openMs has them all
const EFFECT_MS = 5000;       // an order of the page or of the AI shows on the page within this
const STOCK_MS = 40000;       // gathered goods are in the stockpile within this
const BACK_M = 0.05;          // on a straight walk no frame draws the unit further back than this
const STILL_MS = 400;         // ... nor stands it still longer than this on the way
const WALK_M = [7, 6, 5];     // the longest that is free of all settlers
const CRATES = 8;             // one by a click, the others by the AI in one go
const PARTS = 90;             // in one call of the AI: three blocks' work (40 a block)
const ANSWER_MS = 45000;      // an AI's call is answered within this (the contract)
const TAKEOVER_MS = 10000;
const KILLS = 3, BURST = 24, TOLD = 5;   // at each kill: small calls sent, and answers heard before the process is killed
const LARGE = 170;            // parts of the call that is cut in the middle: five blocks' work, so that a busy computer has time to see its first part and kill the browser before the last
const NEIGHBOUR_MS = 60000;   // both neighbours hold a land within this, waited for after everything that needs none
const FIGHT_MS = 90000;       // raiders cross at most the whole World (some 200 units at 3.5 a second)
const HELPER_WAIT_MS = 10000;

const node = (...args) => new Promise((resolve, reject) => execFile(process.execPath, args, { cwd: ROOT }, (e, out, err) => (e ? reject(new Error(`${args[0]}: ${err || e.message}`)) : resolve(out))));
const files = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name)).split(path.sep).join('/')])).sort();

/** What the two builds hold: what is written down in lib/site-holds.mjs, and nothing more. */
async function builds(r, dirs) {
  const config = async (dir) => (await import(pathToFileURL(path.join(dir, 'site-config.js')).href)).SITE, text = (dir, f) => fs.readFileSync(path.join(dir, f), 'utf8');
  const [tab, test] = [files(dirs.tab), files(dirs.test)], own = (f) => /\.(js|json|html)$/.test(f) && !f.startsWith('vendor/');
  for (const [label, list, holds] of [['without --test', tab, siteHolds()], ['with it', test, siteHolds({ tests: true })]]) r.equal(`files of the build ${label} that are not those written down, and those that it has not`, [list.filter((f) => !holds.includes(f)), holds.filter((f) => !list.includes(f))], [[], []]);
  r.equal('files of both that are not as they lie in client/, net/, blockchain/ and the libraries', [notAsItLies(dirs.tab), notAsItLies(dirs.test)], [[], []]);
  const is = await config(dirs.tab), was = await config(dirs.test);
  r.equal('the build without --test: mode and module', [is.mode, is.world?.module], ['chain', './world/tab/world.js']);
  r.equal('files of the build without --test that hold the neighbours or their question', tab.filter((f) => /neighbours/.test(f) || (own(f) && /class Beside|=== 'beside'/.test(text(dirs.tab, f)))), []);
  r.ok('... and the build with it holds both, so the check above looks for the right thing', was.world?.module === './world/tab/neighbours.js' && test.includes('world/tab/neighbours.js') && /class Beside/.test(text(dirs.test, 'world/tab/neighbours.js')) && /=== 'beside'/.test(text(dirs.test, 'world/tab/neighbours.js')), was.world);
  r.equal('numbers of a World for players that the build without --test changed', JSON.parse(text(dirs.tab, 'world/world.json')).lands, {});
}

/** Everything played in Chromium. (Exported so that a build broken on purpose can be played too.) */
export async function play(r, { outDir, servers, tmp }) {
  const m = { ms: {}, openMs: [] }, exe = chromiumPath(), T0 = Date.now(), dir = path.join(tmp, 'profile'), base = servers.test, origin = new URL(base).origin;
  r.metric('play', m); r.metric('chromium', exe);
  const shots = path.join(outDir, 'chain-tab'); fs.mkdirSync(shots, { recursive: true }); let n = 0;
  /** The scene is drawn anew for it (calm-scene.mjs), or after 3 s the picture that it has. */
  const shot = async (page, label) => { await Promise.race([page.evaluate(() => window.__drawScene?.()).catch(() => {}), new Promise((done) => { setTimeout(done, 3000); })]); return page.screenshot({ path: path.join(shots, `${String(++n).padStart(2, '0')}-${label}.png`) }).catch(() => {}); };
  const problems = [], outside = [], helperUrl = (u) => u.hostname === '127.0.0.1' && RANGE.includes(Number(u.port)), plainOrigin = new URL(servers.tab).origin;
  // what the page was told, kept here: it outlives the page and the browser. answers: tool call -> its answers
  const told = { answers: new Map(), height: 0, parts: new Map() };
  const hear = (k, x) => { if (k === 'chain') told.height = Math.max(told.height, x.height ?? 0); else { const l = told.answers.get(x.id) ?? []; l.push(x); told.answers.set(x.id, l); if (x.ok) for (const id of x.result?.ids ?? []) told.parts.set(id, x.id); } };
  let life = null, page = null, H = null; const fakes = [];
  const watch = (p, label) => {
    const mine = life, say = (t) => { if (!mine.over) problems.push(`${label} ${t}`); };
    p.setDefaultTimeout(8000);
    p.on('console', (e) => { if (e.type() === 'error' || /content[- ]security[- ]policy/i.test(e.text())) say(`console: ${e.text()}`); });
    p.on('pageerror', (e) => say(`pageerror: ${e.message}`));
    p.on('requestfailed', (q) => say(`failed: ${q.url()} ${q.failure()?.errorText || ''}`));
    p.on('response', (a) => { if (a.status() >= 400) say(`HTTP ${a.status()}: ${a.url()}`); });
    p.on('request', (q) => { const u = new URL(q.url()); if (/^(https?|wss?):$/.test(u.protocol) && ![origin, plainOrigin].includes(u.origin)) outside.push(`${label} ${q.url()}`); });
    p.on('websocket', (s) => { if (!helperUrl(new URL(s.url()))) outside.push(`${label} ${s.url()}`); });
    return p;
  };
  const start = async () => {
    const mine = { over: false }; mine.b = await startChromium({ dir, exe, told: hear }); life = mine;
    page = watch(life.b.context.pages()[0] ?? await life.b.context.newPage(), 'page'); await page.setViewportSize({ height: 860, width: 1400 });
  };
  /** What a page that ends has seen of itself. */
  const jumps = [], csp = []; let frames = 0;
  const leave = async (p) => { const x = await p.evaluate(() => ({ csp: window.__csp, frames: window.__frames, jumps: window.__jumps })).catch(() => null); if (x) { jumps.push(...x.jumps); csp.push(...x.csp); frames += x.frames; } };
  /** Opens the page of a World that is there already and waits until it is played. */
  const again = async (go) => { const from = Date.now(); await go(); const ok = await hasLand(page, 30000), ms = Date.now() - from; m.openMs.push(ms); return ok; };
  const part = async (name, fn) => { const from = Date.now(); try { await fn(); return true; } catch (e) { r.ok(`${name}: played to its end`, false, String(e?.stack || e).split('\n').slice(0, 4).join(' | ')); if (page) await shot(page, 'broken'); return false; } finally { m.ms[name] = Date.now() - from; } };
  const tool = (id, name, args) => page.evaluate(([id, name, args]) => window.__game.net.send({ t: 'tool', id, name, args }), [id, name, args]);   // (`t` first, as client/ai-link.js sends it: only then may a call be long)
  const answered = async (id, ms) => { const from = Date.now(); while (!told.answers.has(id) && Date.now() - from < ms) await page.waitForTimeout(50); return told.answers.get(id)?.[0] ?? { error: `no answer within ${ms} ms`, ok: false }; };
  const make = {}; let clicked = 0, apart = null;
  try {
    await start();
    // ---------------------------------------------------------------- 1. join
    const joined = await part('join', async () => {
      await page.goto(base + '/', { waitUntil: 'load' });
      r.ok('the join screen offers this World and its facts', await isVisible(page, 'start-local-world', 30000) && await isVisible(page, 'world-facts', 5000));
      for (const id of ['join-button', 'needs-browser', 'single-host', 'world-panel', 'solo-kept', 'tab-warn', 'tab-note']) r.equal(`${id} on the join screen`, await visible(page, id).count(), 0);
      r.equal('Worlds kept before the click', await page.evaluate(async () => (await indexedDB.databases()).filter((d) => d.name === 'erafaber-tab').length), 0);
      await shot(page, 'join');
      await visible(page, 'join-name').fill('Ana'); const from = Date.now(); clicked = from; await visible(page, 'start-local-world').click();
      const making = await until(page, () => window.__game.local?.info?.making != null, null, 10000), watching = await until(page, () => window.__game.world.watching && window.__game.me.id !== null, null, LAND_MS);
      r.ok('the page says that the World is being made, then watches it while no land is there', making && watching && await isVisible(page, 'tab-watching', 1000), { making, watching });
      if (watching) { for (const [id, name] of [['w1', 'get_land'], ['w2', 'get_world'], ['w3', 'get_rules'], ['w4', 'market_list']]) await tool(id, name, {}); await shot(page, 'watching'); }
      const land = await hasLand(page, LAND_MS); m.landMs = Date.now() - from;
      r.ok('a land', land); r.atMost('from the click to the land ms', m.landMs, LAND_MS); if (!land) throw new Error('no land');
      const [no, world, rules, market] = [await answered('w1', 5000), await answered('w2', 5000), await answered('w3', 5000), await answered('w4', 5000)];
      r.ok('who watches: get_land says in words that he holds no land and what to do', !no.ok && /hold no land/.test(no.error) && /claim/.test(no.error), no);
      r.ok('who watches: get_world, get_rules and market_list are answered', world.ok && world.result.you.plotId === null && world.result.lands.length === 25 && rules.ok && !!rules.result.rules.RECIPES && market.ok && Array.isArray(market.result.offers), [world.error, rules.error, market.error]);
      r.equal('tab-watching once the land is there', await visible(page, 'tab-watching').count(), 0);
      const mine = await landOf(page); m.plot = mine.plotId; r.atLeast('settlers of the land', mine.units.filter((u) => u.kind === 'settler').length, 2);
      if (await isVisible(page, 'key-warning', 3000)) await visible(page, 'key-later').click();
      make.names = ['Bea', 'Cy']; make.pubs = []; for (const name of make.names) { const x = await beside(page, { do: 'make', name }); make.pubs.push(x.pub); }
      r.equal('neighbours made, each with a key of its own', new Set(make.pubs.filter(Boolean)).size, 2);
    });
    if (!joined) return;

    // ---------------------------------------------------------------- the build without --test (played beside the raid's walk)
    const plain = () => part('the build without --test', async () => {
      const p = watch(await life.b.context.newPage(), 'plain'); await p.goto(servers.tab + '/', { waitUntil: 'load' }); await visible(p, 'join-name').fill('Eva'); await visible(p, 'start-local-world').click();
      r.ok('a land in the World of the build without --test', await hasLand(p, 2 * LAND_MS));
      r.equal('... its answer to the question for neighbours', await p.evaluate(() => Promise.race([window.__game.local._request('beside', { what: { do: 'list' } }).then((x) => ['answered', x]), window.__game.local.stats().then(() => window.__game.local.stats()).then(() => new Promise((done) => setTimeout(done, 500, 'none')))])), 'none');
      r.equal('... goods that a land there begins with and a rich one does not hold less of', Object.entries((await landOf(p)).stock).filter(([, x]) => x >= 200), []);
      await leave(p); await p.close();
    });

    // ---------------------------------------------------------------- 2. the page's own controls
    await part('a walk and a station', async () => {
      const mine = (await landOf(page)).units.filter((u) => u.kind === 'settler'); let walker = mine[1].id;
      // the land is on the page a few blocks before it begins: until then an order is refused, in words
      let first; for (let i = 0; i < 30 && !first?.ok; i++) { await tool(`o${i}`, 'order_units', { order: { type: 'idle' }, unit_ids: [walker] }); first = await answered(`o${i}`, 5000); if (!first.ok) { m.early = first.error; if (!/being prepared/.test(first.error)) break; await page.waitForTimeout(100); } }
      m.playedMs = Date.now() - clicked; r.ok('an order is taken; before that the land is said to be prepared', first?.ok, first); r.atMost('from the click on the join screen to the first order taken ms', m.playedMs, LAND_MS);
      // a walk, drawn frame by frame
      // (the panel of the settler just selected may open over the place: the click is made again elsewhere, and metrics.play.lostClicks says what it met)
      let way = null; m.lostClicks = [];
      for (let i = 0; i < 3 && !m.walk?.firstMs; i++) {
        way = null; for (const far of WALK_M) for (const u of mine) if (!way) { way = await straightWay(page, u.id, far); walker = u.id; } if (!way) break;
        const picked = await pickUnit(page, walker), walk = follow(page, walker, way, 7000); await page.mouse.click(way.sx, way.sy, { button: 'right' }); m.walk = await walk;
        if (!m.walk.firstMs) m.lostClicks.push({ picked, ...await page.evaluate(() => window.__met) });
      }
      r.ok('a straight way free in view', !!way);
      if (way) {
        r.atMost('where the walk ended, from the place clicked', m.walk.left, 0.6); r.atMost('ms from the click to the first step', m.walk.firstMs ?? NaN, EFFECT_MS);
        r.atMost('longest step back on the way', m.walk.back, BACK_M); r.atMost('longest stop on the way ms', m.walk.still, STILL_MS); r.atLeast('frames in which it was drawn', m.walk.frames, 30);
      }
      await page.keyboard.press('Escape');
      r.ok(`a crate chosen in the panel and placed by a click stands there within ${EFFECT_MS} ms`, ...await placeStation(page, 'crate', EFFECT_MS)); await shot(page, 'walked');
    });
    const controls = () => part('gather, craft, arm', async () => {
      const mine = (await landOf(page)).units.filter((u) => u.kind === 'settler'), gatherer = mine[0].id; let tree = await treeInView(page);
      r.ok('a tree of the land is in view', !!tree);
      let gathers = false;
      for (let i = 0; i < 3 && !gathers; i++) {
        r.ok('a settler clicked is selected', await pickUnit(page, gatherer));
        // (the panel that opens for him may cover the tree seen before: one that is in view beside the panel is clicked)
        const now = await treeInView(page); r.ok('a tree of the land is in view beside his panel', !!now); if (now) tree = now; await page.mouse.click(tree.sx, tree.sy, { button: 'right' });
        gathers = await until(page, ([id, node]) => { const o = window.__game.units.latest.units.get(id)?.order; return o?.type === 'gather' && o.nodeId === node; }, [gatherer, tree.id], EFFECT_MS); if (!gathers) m.lostClicks?.push(await page.evaluate(() => window.__met));
      }
      r.ok(`a right click on the tree: he gathers, within ${EFFECT_MS} ms`, gathers);
      await page.keyboard.press('Escape');
      r.ok('a workbench placed by a click', ...await placeStation(page, 'workbench', EFFECT_MS));
      const has = (id, count) => until(page, ([id, count]) => (window.__game.land.stock[id] ?? 0) >= count, [id, count], EFFECT_MS);
      const before = (await landOf(page)).stock; r.ok('the panel of crafts opens', await act(page, 'btn-craft', 'craft', 'stone_tools')); r.ok('a craft by hand is in the stockpile', await has('stone_tools', (before.stone_tools ?? 0) + 1));
      const after = (await landOf(page)).stock; r.equal('what the craft took (goods nobody gathers)', Object.keys(RECIPES.stone_tools.in).filter((k) => k !== 'wood').map((k) => before[k] - after[k]), Object.keys(RECIPES.stone_tools.in).filter((k) => k !== 'wood').map((k) => RECIPES.stone_tools.in[k]));
      for (let i = 1; i <= 2; i++) { await visible(page, 'panel').locator('[data-act="craft"][data-id="bow"]').first().click(); r.ok(`bow ${i} made at the workbench`, await has('bow', i)); }
      await shot(page, 'craft'); await closePanel(page);
      // armed: the two who do not gather
      for (const u of mine.slice(1, 3)) {
        r.ok('a settler is selected to be armed', await pickUnit(page, u.id)); await visible(page, 'selection-panel').locator('[data-sact="equip"][data-w="bow"]').click();
        r.ok('he holds a bow', await until(page, (id) => window.__game.units.latest.units.get(id)?.weapon === 'bow', u.id, EFFECT_MS)); await page.keyboard.press('Escape');
      }
      await shot(page, 'armed');
      r.ok(`what he gathered comes into the stockpile within ${STOCK_MS} ms`, await until(page, () => { const s = window.__log.filter((l) => l.k === 'land' && l.m).map((l) => l.m.stock.wood ?? 0); return s.some((x, i) => i > 0 && x > s[i - 1]); }, null, STOCK_MS));
      r.equal('what the page was refused', (await logOf(page, 'error')).map((e) => e), []);
    });

    // ---------------------------------------------------------------- 3. the AI
    await part('the AI', async () => {
      const free = await waitRangeFree(HELPER_WAIT_MS); r.equal('ports of the helper that others hold', free.busy, []);
      H = spawnHelper('chain-tab'); await H.ready; for (const p of RANGE) if (p !== H.port) { const f = await impostor(p); if (f.wss) fakes.push(f.wss); }
      await H.rpc('initialize', { capabilities: {}, clientInfo: { name: 'Verify AI chain-tab', version: '1' }, protocolVersion: '2025-11-25' }); H.notify('notifications/initialized');
      const names = (await H.rpc('tools/list')).result.tools.map((t) => t.name); r.equal('tools of the game that the helper lacks', TOOLS.map((t) => t.name).filter((t) => !names.includes(t)), []);
      await visible(page, 'btn-connect-ai').click(); await visible(page, 'ai-link-start').first().click();
      r.ok('a pairing code on the screen', await isVisible(page, 'ai-pair-code', 15000)); await scanSettled(page); const code = (await visible(page, 'ai-pair-code').first().textContent()).trim();
      const pair = await H.call('pair', { code }); r.ok('the helper pairs with that code', !pair.isError, pair.text.slice(0, 200)); r.ok('the page says that it is linked', await until(page, () => document.querySelector('[data-testid="ai-link-state"]')?.dataset.state === 'linked', null, 5000));
      await shot(page, 'linked'); await closePanel(page);
      const got = await H.call('get_land', { include_parts: true }), mine = await landOf(page); r.equal('get_land is the land the page shows', [got.json?.land?.plotId ?? got.json?.land?.id, got.json?.units?.map((u) => u.id).sort(), got.json?.stock?.stone, got.json?.part_count], [mine.plotId, mine.units.map((u) => u.id).sort(), mine.stock.stone, mine.parts.length]);
      const rules = await H.call('get_rules'); r.ok('get_rules', !rules.isError && rules.json?.rules?.STATIONS?.workbench?.max === STATIONS.workbench.max, rules.text.slice(0, 200));
      // the other crates, asked for at once, on places free on the page
      const holds = await page.evaluate((n) => { const g = window.__game, plot = g.hud.plots.get(g.me.plotId), out = []; for (let z = 2; z <= 22 && out.length < n; z++) for (let x = 2; x <= 22 && out.length < n; x++) if (!g.placementCheck(x, z, 'crate', 0) && window.__clear(x, z) && Math.hypot(x - plot.stockpile.x, z - plot.stockpile.z) > 4 && out.every((q) => Math.hypot(q.x - x, q.z - z) >= 2.9)) out.push({ x, z }); return out; }, CRATES - 1);
      const built = await Promise.all(holds.map((at) => H.call('build_station', { rot: 0, type: 'crate', ...at }))); r.equal('crates of the AI refused', built.filter((x) => x.isError).map((x) => x.text), []);
      r.ok(`${CRATES} crates on the page, and room for the goods`, await until(page, (n) => { const g = window.__game, l = g.land; return g.hud.plots.get(g.me.plotId).stations.filter((s) => s.type === 'crate').length === n && Object.values(l.stock).reduce((a, b) => a + b, 0) < l.cap; }, CRATES, EFFECT_MS)); mine.stock = (await landOf(page)).stock;
      // PARTS small parts on places that are free on the page
      const places = await freePlaces(page), parts = places.slice(0, PARTS).map(({ x, z }) => ({ material: 'plank', shape: 'box', sx: 0.2, sy: 0.2, sz: 0.2, x, y: 0, z })); r.atLeast('free places', parts.length, PARTS);
      const dry = await H.call('place_parts', { dry_run: true, parts }); r.ok('a dry run prices them', !dry.isError && dry.json?.cost?.plank > 0 && Object.keys(dry.json.missing ?? {}).length === 0, dry.text.slice(0, 300)); r.equal('... and places none', (await landOf(page)).parts.length, mine.parts.length);
      const from = Date.now(), real = await H.call('place_parts', { parts }, 60000); m.partsMs = Date.now() - from;
      r.equal(`${PARTS} parts in one call: placed`, [real.json?.placed, new Set(real.json?.ids).size], [PARTS, PARTS]); r.atMost('ms until it was answered', m.partsMs, ANSWER_MS); if (real.isError) r.metric('refused', real.text);
      r.ok('they stand on the page, each once', await until(page, (ids) => { const p = window.__game.hud.plots.get(window.__game.me.plotId).parts.map((q) => q.id); return ids.length > 0 && ids.every((id) => p.filter((x) => x === id).length === 1); }, real.json?.ids ?? [], EFFECT_MS));
      const paid = await landOf(page); r.equal('they cost what the dry run said', mine.stock.plank - (paid.stock.plank ?? 0), dry.json?.cost?.plank);
      const out = await H.call('place_parts', { parts: [{ ...parts[0], x: 40 }] }), poor = await H.call('craft', { recipe: 'brick' });
      for (const [what, x] of [['a part outside the land', out], ['a craft without its station', poor]]) r.ok(`${what} is refused in words`, x.isError && !x.protocol && x.text.length > 12 && !/\b(chain\.\w+|undefined|null|NaN|\[object|error \d{2,3})\b/i.test(x.text), x.text);
      r.equal('... and changes nothing', (await landOf(page)).parts.length, paid.parts.length);
      const u = mine.units.find((x) => x.kind === 'settler'), pile = await page.evaluate(() => window.__game.lands.stockpileWorld(window.__game.me.plotId));
      const order = await H.call('order_units', { order: { type: 'guard', x: pile.x + 2, z: pile.z + 2 }, unit_ids: [u.id] }); r.ok('an order of the AI', !order.isError, order.text.slice(0, 200));
      r.ok(`the page shows it within ${EFFECT_MS} ms`, await until(page, (id) => window.__game.units.latest.units.get(id)?.order?.type === 'guard', u.id, EFFECT_MS));
      const calls = Array.from({ length: H.lastId() }, (_, i) => H.answers.get(i + 1) ?? 0); r.equal('calls of the AI not answered exactly once', calls.filter((x) => x !== 1), []); r.atLeast('calls of the AI', calls.length, 10);
      make.parts = [...(real.json?.ids ?? [])]; await shot(page, 'built'); await H.stop(); H = null; for (const w of fakes.splice(0)) { for (const c of w.clients) c.terminate(); w.close(); }
    });
    await controls();

    // ---------------------------------------------------------------- 4. a second tab
    await part('a second tab', async () => {
      const was = await landOf(page), first = page, second = watch(await life.b.context.newPage(), 'second'); await second.setViewportSize({ height: 860, width: 1400 }); await second.goto(base + '/', { waitUntil: 'load' });
      r.ok('a second tab says that the World is open in another', await isVisible(second, 'single-host', 8000)); await shot(second, 'second-tab');
      const h = await first.evaluate(() => window.__game.chain.height); r.ok('the first goes on', await until(first, (h) => window.__game.chain.height > h + 1, h, 6000)); r.equal('the second holds no land meanwhile', await second.evaluate(() => window.__game.me.plotId ?? null), null);
      const seen = await first.evaluate(() => window.__game.chain.height); await leave(first); const from = Date.now(); await first.close(); page = second; const over = await hasLand(page, TAKEOVER_MS); m.takeoverMs = Date.now() - from; r.ok(`the first closed, the second plays within ${TAKEOVER_MS} ms`, over, m.takeoverMs);
      r.equal('single-host then', await visible(page, 'single-host').count(), 0); const is = await landOf(page); r.equal('the same World, land and parts', [is.genesis, is.plotId, is.id, is.parts.length], [was.genesis, was.plotId, was.id, was.parts.length]); r.atLeast('its height', (await stats(page)).height, seen);
    });

    // ---------------------------------------------------------------- 5. killed in the middle of orders
    await part('killed', async () => {
      const before = await landOf(page), places = await freePlaces(page), sent = new Set(), rounds = []; m.rounds = rounds; r.atLeast('free places', places.length, KILLS * BURST);
      for (let k = 0; k < KILLS; k++) {
        const ids = Array.from({ length: BURST }, (_, i) => `k${k}-${i}`), mine = ids.map((id, i) => ({ id, ...places[k * BURST + i] })); for (const id of ids) sent.add(id);
        await page.evaluate((list) => { let i = 0; const next = () => { const p = list[i++]; if (!p) return; window.__game.net.send({ args: { parts: [{ material: 'plank', shape: 'box', sx: 0.2, sy: 0.2, sz: 0.2, x: p.x, y: 0, z: p.z }] }, id: p.id, name: 'place_parts', t: 'tool' }); setTimeout(next, 110); }; next(); }, mine);
        const heard = () => ids.filter((id) => told.answers.has(id)).length, from = Date.now(); while (heard() < TOLD + k && Date.now() - from < 20000) await page.waitForTimeout(20);
        await leave(page); life.over = true; await life.b.kill(); const height = told.height, answers = heard();
        await start(); const open = await again(() => page.goto(base + '/', { waitUntil: 'commit' })); if (!open) { await shot(page, 'not-open'); throw new Error(`round ${k}: the World did not open again`); }
        const is = await landOf(page), s = await stats(page), at = new Map(); for (const q of is.parts) at.set(`${q.x} ${q.z}`, (at.get(`${q.x} ${q.z}`) ?? 0) + 1);
        rounds.push({ answers, heightNow: s.height, heightTold: height, lost: [...told.parts.keys(), ...(make.parts ?? [])].filter((id) => !is.parts.some((q) => q.id === id)), parts: is.parts.length, same: is.genesis === before.genesis && is.plotId === before.plotId && is.id === before.id, twice: [...at].filter(([, c]) => c > 1), unanswered: BURST - answers, note: await visible(page, 'tab-note').count() });
      }
      r.equal('kills in the middle of orders: some answered, some not', rounds.filter((x) => x.answers >= TOLD && x.unanswered > 0).length, KILLS);
      r.equal('kills after which the World stood lower than the page had been told', rounds.filter((x) => x.heightNow < x.heightTold), []);
      r.equal('parts told as placed that were gone after a kill', rounds.flatMap((x) => x.lost), []); r.equal('parts there twice after a kill', rounds.flatMap((x) => x.twice), []);
      r.ok('the same World, key and land after each, and no word of a World put aside', rounds.every((x) => x.same && x.note === 0), rounds);
      r.equal('answers other than one for a call', [...told.answers].filter(([id, l]) => sent.has(id) && l.length !== 1), []); r.equal('refused', [...told.answers].filter(([id, l]) => sent.has(id) && !l[0].ok).map(([, l]) => l[0].error), []);
      // no part more than asked for
      r.atMost('parts there after all, of those asked for', rounds.at(-1).parts - before.parts.length, KILLS * BURST);
      // one call of several blocks, cut after its first
      const sites = (await freePlaces(page)).slice(0, LARGE), was = await landOf(page), parts = sites.map(({ x, z }) => ({ material: 'stone', shape: 'box', sx: 0.2, sy: 0.2, sz: 0.2, x, y: 0, z })); r.equal('free places for a large call', parts.length, LARGE);
      await tool('large', 'place_parts', { parts }); r.ok('a part of a large call stands', await until(page, (n) => window.__game.hud.plots.get(window.__game.me.plotId).parts.length > n, was.parts.length, EFFECT_MS)); const stood = (await landOf(page)).parts.length - was.parts.length;
      await leave(page); life.over = true; await life.b.kill(); const unheard = !told.answers.has('large'); await start(); if (!await again(() => page.goto(base + '/', { waitUntil: 'commit' }))) throw new Error('the World did not open again after the large call');
      r.ok('the browser was killed in the middle of it, before its answer', unheard && stood > 0 && stood < LARGE, { stood, unheard });
      const all = await until(page, (n) => window.__game.hud.plots.get(window.__game.me.plotId).parts.length >= n, was.parts.length + LARGE, 15000), end = await landOf(page), count = sites.map((p) => end.parts.filter((q) => q.x === p.x && q.z === p.z).length); m.large = { stood, there: end.parts.length - was.parts.length };
      r.ok('opened again it ends whole, each part once', all && count.every((c) => c === 1) && end.parts.length === was.parts.length + LARGE, m.large); r.equal('... paid once', (was.stock.stone ?? 0) - (end.stock.stone ?? 0), LARGE);
      r.ok('... and the page says what became of it', await until(page, (n) => window.__log.some((x) => x.k === 'event' && x.m.text === `What was asked before this page was closed is done now: ${n} parts were placed.`), LARGE, EFFECT_MS), (await logOf(page, 'event')).slice(-5));
      const now = await landOf(page); r.equal('the station and the arms are there', [now.stations.filter((s) => s.type === 'workbench').length, now.units.filter((u) => u.weapon === 'bow').length], [1, 2]);
    });

    // ---------------------------------------------------------------- 6. neighbours
    await part('neighbours', async () => {
      const list = () => beside(page, { do: 'list' }), from = Date.now(); let all = await list(); while (!all.every((x) => x.begun) && Date.now() - from < NEIGHBOUR_MS) { await page.waitForTimeout(300); all = await list(); }
      m.neighboursMs = Date.now() - from; r.ok('both neighbours hold a land', all.length === 2 && all.every((x) => x.begun), all); r.equal('they have the keys they were made with', all.map((x) => [x.name, x.pub]), make.names.map((x, i) => [x, make.pubs[i]]));
      const mine = await landOf(page), call = (i, what) => beside(page, { do: 'call', i, what }), column = (p) => [p % 5, Math.floor(p / 5)], far = (p) => Math.hypot(column(p)[0] - column(mine.plotId)[0], column(p)[1] - column(mine.plotId)[1]);
      const i = far(all[0].plot) <= far(all[1].plot) ? 0 : 1, foe = all[i], j = 1 - i; r.equal('lands of three players on the page', await page.evaluate(() => [...window.__game.hud.plots.values()].filter((p) => p.ownerId).length), 3);
      const land = await call(i, { args: {}, tool: 'get_land' }); if (!land.ok) throw new Error(land.error); m.distance = +far(foe.plot).toFixed(1);
      const raid = await call(i, { args: { order: { plot_id: mine.plotId, type: 'raid' }, unit_ids: land.result.units.filter((u) => (u.kind ?? 'settler') === 'settler').map((u) => u.id) }, tool: 'order_units' }); r.ok('the nearer one sends his settlers to raid', raid.ok, raid.error);
      apart = plain();
      // while they walk: a trade with the other, in goods that nobody gathers
      const her = async () => (await call(j, { args: {}, tool: 'get_land' })).result.stock, hers = await her(), me = (await landOf(page)).stock;
      const offer = await call(j, { args: { give: { items: { glass: 4 } }, want: { items: { rope: 6 } } }, tool: 'market_offer' }); r.ok('the other offers 4 glass for 6 rope', offer.ok, offer.error);
      r.ok('the page shows the offer', await until(page, (id) => window.__game.hud.offers.some((o) => o.id === id), offer.result?.id, EFFECT_MS)); await visible(page, 'btn-market').click(); await isVisible(page, 'panel', 3000); await shot(page, 'market');
      await visible(page, 'panel').locator(`[data-act="accept"][data-id="${offer.result?.id}"]`).click(); r.ok('accepted by a click: the goods are here', await until(page, ([g, p]) => { const s = window.__game.land.stock; return (s.glass ?? 0) === g && (s.rope ?? 0) === p; }, [(me.glass ?? 0) + 4, (me.rope ?? 0) - 6], EFFECT_MS), (await landOf(page)).stock);
      await closePanel(page); const t0 = Date.now(); let now = await her(); while (now.rope !== (hers.rope ?? 0) + 6 && Date.now() - t0 < EFFECT_MS) { await page.waitForTimeout(200); now = await her(); }
      r.equal('... and there', [now.glass ?? 0, now.rope ?? 0], [(hers.glass ?? 0) - 4, (hers.rope ?? 0) + 6]); r.equal('offers left', await page.evaluate(() => window.__game.hud.offers.length), 0);
      // the raid arrives: seen, told, fought
      const t1 = Date.now(), events = async () => (await logOf(page, 'event')).map((e) => e), fought = await until(page, ([me, foe]) => { const l = window.__log.filter((x) => x.k === 'event').map((x) => x.m); return l.some((e) => e.kind === 'notice' && /attack|raid/i.test(e.text)) && l.some((e) => e.kind === 'hit') && l.some((e) => e.kind === 'kill' && e.plotId === foe && e.byPlotId === me); }, [mine.plotId, foe.plot], FIGHT_MS); m.fightMs = Date.now() - t1; const ev = await events(); m.events = [...new Set(ev.map((e) => e.kind))];
      r.ok('blows are told, a notice of the attack comes, and a raider falls to the armed settlers', fought, ev.filter((e) => e.kind !== 'hit').slice(-8)); await shot(page, 'fight');
      const fell = ev.find((e) => e.kind === 'kill' && e.plotId === foe.plot); r.ok('the page\'s feed names who fell', !!fell && (await page.getByTestId('event-feed').innerText()).includes(fell.unitName), fell); m.notices = ev.filter((e) => e.kind === 'notice').map((e) => e.text);
      r.ok('the notice says that the land was attacked or raided', m.notices.some((x) => /attack|raid/i.test(x)), m.notices);
      if (fell) r.ok('the dead one is gone from the page and from his land', await until(page, (id) => !window.__game.units.latest.units.has(id), fell.unitId ?? '', EFFECT_MS) && (await call(i, { args: {}, tool: 'get_land' })).result.units.length < land.result.units.length);
      r.atLeast('kills in the land\'s stats', (await landOf(page)).stats.kills, 1);
      // peace: they go home, so that the land is quiet for the reload
      const left = (await call(i, { args: {}, tool: 'get_land' })).result.units.map((u) => u.id); if (left.length) await call(i, { args: { order: { type: 'home' }, unit_ids: left }, tool: 'order_units' });
      await until(page, ([me, ids]) => { const g = window.__game, p = g.lands.stockpileWorld(me); return ids.every((id) => { const u = g.units.latest.units.get(id); return !u || Math.hypot(u.x - p.x, u.z - p.z) > 25; }); }, [mine.plotId, left], 25000);
    });
    await apart;

    // ---------------------------------------------------------------- 7. a reload
    await part('a reload', async () => {
      const gather = (await landOf(page)).units.map((u) => u.id); await page.evaluate((ids) => window.__game.net.send({ order: { type: 'idle' }, t: 'order', unitIds: ids }), gather); await until(page, () => [...window.__game.units.latest.units.values()].filter((u) => u.ownerId === window.__game.me.id).every((u) => u.order?.type === 'idle' || !u.order), null, EFFECT_MS);
      const was = await landOf(page); await leave(page); await page.evaluate(() => localStorage.removeItem('erafaber.name')); r.ok('a reload is played again, though the browser lost the name in localStorage (a kill can do that)', await again(() => page.reload({ waitUntil: 'commit' }))); r.equal('... under the same name', await page.evaluate(() => localStorage.getItem('erafaber.name')), 'Ana'); const is = await landOf(page), s = await stats(page);
      r.atLeast('its height, against what was seen', s.height, was.height); r.equal('the same World, key, land, parts, stations and arms', [is.genesis, is.id, is.plotId, is.parts, is.stations, is.units.map((u) => [u.id, u.weapon])], [was.genesis, was.id, was.plotId, was.parts, was.stations, was.units.map((u) => [u.id, u.weapon])]);
      r.equal('the same stats of the land', is.stats, was.stats); r.equal('the same goods', is.stock, was.stock);
      const heads = async () => { const [me, all] = await page.evaluate(async () => { const g = window.__game.local; return Promise.all([g.stats(), g._request('beside', { what: { do: 'list' } })]); }); return { all, me }; }, t0 = Date.now();
      let h = await heads(); const one = () => h.all.length === 2 && h.all.every((x) => x.hash === h.me.hash && x.begun); while (!one() && Date.now() - t0 < 30000) { await page.waitForTimeout(250); h = await heads(); }
      r.ok('the neighbours are back, under their keys and on their lands, and hold the same head', one() && h.all.every((x, i) => x.pub === make.pubs[i]), h.all); r.ok('the World goes on', await until(page, (h) => window.__game.chain.height > h, s.height, 5000));
      r.equal('what went wrong inside', [h.me.wrong, ...h.all.map((x) => x.wrong)].filter(Boolean), []); r.equal('land holders', h.me.holders, 3); m.block = h.me.block; m.height = h.me.height; await shot(page, 'reloaded');
      r.equal('warnings on the page', [await visible(page, 'tab-warn').count(), await visible(page, 'tab-note').count(), await visible(page, 'chain-alarm').count()], [0, 0, 0]);
    });
    await leave(page);
    r.atLeast('times the page was opened again', m.openMs.length, KILLS + 1); r.atMost(`from opening the page to playing, the quickest of ${m.openMs.length}, ms`, Math.min(...m.openMs), OPEN_MS);
    r.equal('frames in which an own unit was drawn off the way the World told, or back on it', jumps.slice(0, 5), []); r.atLeast('frames looked at', frames, 1000); m.frames = frames;
    r.equal('console errors, page errors and failed requests', problems.slice(0, 10), []); r.equal('requests outside the page\'s origin (but the helper\'s ports)', outside.slice(0, 5), []); r.equal('what the page\'s policy forbade', csp, []);
  } finally {
    m.totalMs = Date.now() - T0; if (life) { life.over = true; await life.b.close(); } await H?.stop(); for (const w of fakes) { for (const c of w.clients) c.terminate(); w.close(); }
  }
}

/** A browser outside the Chromium family is told so before anything is made. */
async function refused(r, base) {
  let firefox; try { firefox = await (await import('playwright-core')).firefox.launch({ headless: true }); } catch (e) { r.metric('firefox', `skipped: ${String(e.message).split('\n')[0]}`); return; }
  try {
    const page = await firefox.newPage(); await page.goto(base + '/', { waitUntil: 'load' }); r.ok('Firefox: the page says that this World needs another browser', await isVisible(page, 'needs-browser', 10000));
    r.equal('Firefox: ways to enter', await visible(page, 'start-local-world').count() + await visible(page, 'join-name').count() + await visible(page, 'import-key').count(), 0);
    r.equal('Firefox: Worlds and keys made', await page.evaluate(async () => [(await indexedDB.databases()).filter((d) => d.name === 'erafaber-tab').length, await import('/identity.js').then((i) => i.storedPublicKey())]), [0, null]);
  } finally { await firefox.close(); }
}

/** A site whose configuration names no World: the page says so in the place of the form, and does nothing else. */
async function unnamed(r, { from, shots, tmp, up }) {
  const dir = path.join(tmp, 'unnamed'); fs.cpSync(from, dir, { recursive: true }); fs.copyFileSync(path.join(ROOT, 'client/site-config.js'), path.join(dir, 'site-config.js')); const s = await serveSite(dir); up.push(s.child);
  const { chromium } = await import('playwright-core'), browser = await chromium.launch({ executablePath: chromiumPath(), headless: true, args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await (await browser.newContext({ viewport: { height: 860, width: 1400 } })).newPage(), wrong = [], workers = [], P = (t) => `a site that names no World: ${t}`; page.on('console', (e) => { if (e.type() === 'error') wrong.push(e.text()); }); page.on('pageerror', (e) => wrong.push(e.message)); page.on('worker', (w) => workers.push(w.url()));
    await page.goto(s.base + '/', { waitUntil: 'load' }); r.ok(P('the page says so'), await isVisible(page, 'no-world', 10000)); const words = await visible(page, 'no-world').textContent().catch(() => ''); r.ok(P('... in plain words: no World, nothing made, who can mend it'), /has no World/.test(words) && /Nothing was made or saved/.test(words) && /Whoever runs this site/.test(words), words);
    await until(page, () => !!window.__game, null, 15000); const count = async (ids) => (await Promise.all(ids.map((id) => visible(page, id).count()))).reduce((a, b) => a + b); r.equal(P('ways to enter, facts of a World, other notices'), [await count(['start-local-world', 'join-name', 'import-key']), await count(['world-facts']), await count(['needs-browser', 'single-host', 'tab-warn', 'tab-note', 'old-world'])], [0, 0, 0]);
    r.equal(P('databases, workers and errors'), [await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).filter((n) => n !== 'erafaber')), workers, wrong], [[], [], []]); fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, 'no-world.png') });
  } finally { await browser.close(); }
}

export async function run(ctx) {
  const r = new Report(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-chain-tab-')), dirs = { tab: path.join(tmp, 'tab'), test: path.join(tmp, 'test') }, up = [];
  try {
    // one after another: the heavy scenarios that start beside this one load their pages in the same seconds
    await node('blockchain/tab/build.mjs', '--out', dirs.tab); await node('blockchain/tab/build.mjs', '--out', dirs.test, '--test', '--rich');
    await builds(r, dirs);
    if (ctx.browser === false) return r.result();
    const servers = {}; for (const k of ['tab', 'test']) { const s = await serveSite(dirs[k]); up.push(s.child); servers[k] = s.base; }
    const headers = (await fetch(servers.test + '/')).headers, policy = headers.get('content-security-policy') ?? ''; r.ok('the page is served with the site\'s policy: no eval, workers of its own', /script-src 'self'/.test(policy) && !/unsafe-eval/.test(policy) && /worker-src 'self'/.test(policy), policy);
    if (engineOn('firefox')) await refused(r, servers.test);
    if (engineOn('chromium')) await unnamed(r, { from: dirs.tab, shots: path.join(ctx.outDir || tmp, 'chain-tab'), tmp, up });
    if (engineOn('chromium')) await play(r, { outDir: ctx.outDir || tmp, servers, tmp });
  } finally { for (const c of up) c.kill(); fs.rmSync(tmp, { force: true, maxRetries: 5, recursive: true, retryDelay: 200 }); }
  return r.result();
}
