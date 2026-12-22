// (7) Browser smoke test with Playwright and an already installed Chromium, against the live
// server: join, select a unit, give a gather order, open every panel, no console errors,
// screenshots in the output folder.
//
// The page is driven ONLY through data-testid attributes (never visible text, which changes with
// translations). Two things come from outside the DOM: the server's World (same process) says
// where units and trees are and whether an order arrived, and window.__game.w3d.toScreen projects
// a world point to the screen so the canvas can be clicked at the right place.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Report } from '../lib/check.mjs';
import { liveServer } from '../lib/live.mjs';

export const name = 'browser';
export const description = 'Playwright + cached Chromium: join, select, gather order, every panel, zero console errors';

export const PANEL_BUTTONS = ['btn-next-steps', 'btn-craft', 'btn-recruit', 'btn-stations', 'btn-market', 'btn-connect-ai', 'btn-help'];
const VIEWPORT = { width: 1400, height: 860 };
const GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

/**
 * A Chromium already on disk (nothing is downloaded): ERAFABER_CHROMIUM (an executable), else
 * Playwright's full Chromium in new headless mode (much faster screenshots of a WebGL page than
 * the headless shell), else the headless shell, else any cached headless shell.
 */
export async function launch(chromium) {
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
  const label = (t) => t.executablePath || (t.channel ? `channel ${t.channel}` : 'headless shell');
  let last;
  for (const t of tries) {
    try { return { browser: await chromium.launch({ headless: true, args: GL_ARGS, ...t }), executablePath: label(t) }; } catch (e) { last = e; }
  }
  throw new Error(`no usable Chromium (tried ${tries.map(label).join(', ')}): ${last?.message?.split('\n')[0]}`);
}

const visibleTestId = (page, id) => page.getByTestId(id).filter({ visible: true });

export async function run(ctx) {
  const r = new Report();
  let chromium;
  try { ({ chromium } = await import('playwright-core')); } catch (e) {
    r.ok('playwright-core is installed (npm install)', false, e.message);
    return r.result();
  }
  const srv = await liveServer();
  const { base, world } = srv;
  const shots = path.join(ctx?.outDir || path.join(os.tmpdir(), 'erafaber-verify'), 'browser');
  fs.mkdirSync(shots, { recursive: true });
  r.metric('screenshots', shots);
  let n = 0;
  const { browser, executablePath } = await launch(chromium);
  r.metric('chromium', executablePath);
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: VIEWPORT });
    await context.addInitScript(() => { try { localStorage.setItem('erafaber.helpSeen', '1'); } catch {} });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    const T0 = Date.now(), timings = {};
    r.metric('timingsMs', timings);
    const shot = async (label) => {
      const f = path.join(shots, `${String(++n).padStart(2, '0')}-${label}.png`);
      await page.screenshot({ path: f });
      timings[label] = Date.now() - T0;
      return f;
    };

    // ---- join ----
    // the name is typed before the game's scripts run (a slow connection: main.js is held back until it is there)
    let sendMain;
    const typed = new Promise((done) => { sendMain = done; });
    await page.route('**/main.js', async (route) => { await typed; await route.continue(); });
    await page.goto(base, { waitUntil: 'commit' });
    const nameInput = page.getByTestId('join-name');
    const joinVisible = await nameInput.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false);
    r.ok('join-name visible', joinVisible);
    const playerName = `Pw${Date.now() % 100000}`;
    if (joinVisible) await nameInput.fill(playerName);
    sendMain();
    await page.waitForLoadState('load');
    await shot('join');
    if (!joinVisible) return r.result();
    const ready = await page.waitForFunction(() => !!document.querySelector('#login-form')?.onsubmit, null, { timeout: 15000, polling: 100 }).then(() => true, () => false);
    r.ok('a name typed before the scripts ran is still there when the form is ready', ready && await nameInput.inputValue() === playerName, { ready, value: await nameInput.inputValue() });
    await nameInput.fill(playerName);
    await page.getByTestId('join-button').click();
    const inGame = await page.getByTestId('stock-panel').waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false);
    r.ok('stock-panel visible after joining', inGame);
    const player = [...world.players.values()].find((p) => p.name === playerName);
    r.ok('the server created the player', !!player);
    if (!inGame || !player) { await shot('join-failed'); return r.result(); }
    for (const id of ['game-canvas', 'minimap']) r.ok(`${id} visible`, await page.getByTestId(id).first().isVisible());
    r.ok('event-feed present', (await page.getByTestId('event-feed').count()) > 0);   // empty until something happens
    await page.waitForTimeout(2000);   // models, textures, first frames
    await shot('joined');

    // ---- select a unit (left click on it) ----
    const hasProjection = await page.evaluate(() => typeof window.__game?.w3d?.toScreen === 'function');
    r.ok('projection hook window.__game.w3d.toScreen present', hasProjection);
    if (!hasProjection) return r.result();
    /** Screen points of world positions that are in view and land on the game canvas (no HUD above them). */
    const project = (pts) => page.evaluate((list) => {
      const g = window.__game, gc = document.querySelector('[data-testid="game-canvas"]');
      return list.map((p) => {
        const s = g.w3d.toScreen(p.x, p.y, p.z);
        const el = s.front !== false && s.x > 5 && s.y > 5 && s.x < innerWidth - 5 && s.y < innerHeight - 5 ? document.elementFromPoint(s.x, s.y) : null;
        const onCanvas = !!el && !!gc && (el === gc || gc.contains(el));
        return { id: p.id, x: s.x, y: s.y, ok: onCanvas };
      });
    }, pts);
    const myUnits = () => [...world.units.values()].filter((u) => u.plotId === player.plotId && u.kind === 'settler');
    const unitPts = await project(myUnits().map((u) => ({ id: u.id, x: u.x, y: 0.6, z: u.z })));
    const target = unitPts.find((p) => p.ok);
    r.ok('an own settler is on screen', !!target, unitPts);
    let selectedId = null;
    if (target) {
      await page.mouse.click(target.x, target.y);
      selectedId = target.id;
      const sel = await visibleTestId(page, 'selection-panel').first().waitFor({ timeout: 3000 }).then(() => true, () => false);
      r.ok('selection-panel shows after clicking a settler', sel);
      await shot('selected');
    }

    // ---- right-click a tree: gather ----
    if (selectedId) {
      const trees = [...world.nodes.values()].filter((nd) => nd.plotId === player.plotId && nd.type === 'tree' && nd.amount > 0);
      const treePts = await project(trees.map((t) => ({ id: t.id, x: t.x, y: 0.8, z: t.z })));
      const freshUnits = await project(myUnits().map((u) => ({ id: u.id, x: u.x, y: 0.6, z: u.z })));
      const tree = treePts.find((p) => p.ok && freshUnits.every((u) => Math.hypot(u.x - p.x, u.y - p.y) > 40));
      r.ok('a tree of the land is on screen', !!tree);
      if (tree) {
        await page.mouse.click(tree.x, tree.y, { button: 'right' });
        const t0 = Date.now();
        let order = null;
        while (Date.now() - t0 < 4000) { order = world.units.get(selectedId)?.order; if (order?.type === 'gather') break; await page.waitForTimeout(100); }
        r.equal('the server got a gather order for the selected settler', order?.type, 'gather');
        r.equal('gather target is the clicked tree', order?.nodeId, tree.id);
        await page.waitForTimeout(600);
        await shot('gather-order');
      }
      await page.keyboard.press('Escape');
    }

    // ---- every panel ----
    for (const id of PANEL_BUTTONS) {
      const btn = page.getByTestId(id);
      if (!(await btn.isVisible().catch(() => false))) { r.ok(`${id} visible`, false); continue; }
      await btn.click();
      const open = await visibleTestId(page, 'panel').first().waitFor({ timeout: 3000 }).then(() => true, () => false);
      r.ok(`${id} opens a panel`, open);
      await page.waitForTimeout(300);
      await shot(`panel-${id.replace(/^btn-/, '')}`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      if (await visibleTestId(page, 'panel').count()) { await btn.click().catch(() => {}); await page.waitForTimeout(200); }
      r.equal(`${id} panel closes again (Escape or the same button)`, await visibleTestId(page, 'panel').count(), 0);
    }
    await shot('end');
    await context.close();
  } finally {
    await browser.close();
  }
  r.equal('console errors', errors.length, 0);
  if (errors.length) r.metric('errors', errors.slice(0, 10));
  return r.result();
}
