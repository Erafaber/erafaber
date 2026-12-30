// What `chain-tab` drives the page with: a Chromium whose process it starts itself (so that it can kill it, and open the
// same profile again), what runs in every page before its own scripts, and the questions it asks a page.
// Elements by data-testid only; the buttons of a panel by their data-act and data-id inside the panel's data-testid.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { calm, DRAW_EVERY_MS } from './calm-scene.mjs';

const GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const START_MS = 20000, ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** The Chromium on disk, as browser.mjs launch() looks for it: ERAFABER_CHROMIUM, Playwright's own, a cached headless shell. */
export function chromiumPath() {
  const tries = [process.env.ERAFABER_CHROMIUM, chromium.executablePath()];
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), '.cache', 'ms-playwright');
  try { for (const d of fs.readdirSync(cache).filter((n) => n.startsWith('chromium_headless_shell-')).sort().reverse()) tries.push(path.join(cache, d, 'chrome-headless-shell-linux64', 'chrome-headless-shell')); } catch { /* no cache folder */ }
  const found = tries.find((p) => p && fs.existsSync(p));
  if (!found) throw new Error('no usable Chromium');
  return found;
}

/** Serves a built site: {child, base}. (That of scenarios/site.mjs, which starts the old game's server with it.) */
export function serveSite(dir, port = 0, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'scripts/serve-site.mjs'), '--port', String(port), '--dir', dir, ...args], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const t = setTimeout(() => { child.kill(); reject(new Error(`serve-site did not start: ${out}`)); }, 10000);
    const on = (d) => {
      out += d;
      const m = /http:\/\/127\.0\.0\.1:(\d+)\//.exec(out);
      if (m) { clearTimeout(t); resolve({ child, base: `http://127.0.0.1:${m[1]}` }); }
    };
    child.stdout.on('data', on);
    child.stderr.on('data', on);
    child.on('exit', (code) => { clearTimeout(t); reject(new Error(`serve-site exited (${code}): ${out}`)); });
  });
}

/**
 * Runs in every page before its own scripts. window.__log: what the page's own handlers were told ({k, t, m});
 * window.__told(k, m) (exposed by the scenario) gets the answers and the heights at once, so that they outlive the page.
 * window.__jumps: frames in which an own unit was drawn off the way that the World told, or earlier on it than the frame before.
 */
export function eyes() {
  // the browser's own frames: with calm()'s, what only looks would take the page's turn to draw (it draws one callback every 5 s)
  const raf = window.__raf = window.requestAnimationFrame.bind(window);
  try { localStorage.setItem('erafaber.helpSeen', '1'); } catch { /* about:blank */ }
  window.__csp = [];
  document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  window.__log = []; window.__jumps = []; window.__frames = 0;
  let game;
  Object.defineProperty(window, '__game', { configurable: true, get: () => game, set(g) {
    game = g;
    for (const k of ['welcome', 'land', 'event', 'toolResult', 'error', 'chain', 'market']) {
      const own = g.net.h[k];
      g.net.h[k] = (m) => { window.__log.push({ k, m, t: performance.now() }); if (k === 'chain' || k === 'toolResult') window.__told?.(k, m); return own?.(m); };
    }
    // whether (x, z) of the land is clear of its nodes: the page's own check lets a station stand on reeds, clay and sand, which the World refuses as the game does
    window.__clear = (x, z) => { const plot = g.hud.plots.get(g.me.plotId), pile = g.lands.stockpileWorld(g.me.plotId); return [...g.nodes.nodes.values()].every((n) => Math.hypot(n.x - pile.x + plot.stockpile.x - x, n.z - pile.z + plot.stockpile.z - z) > (n.type === 'pond' ? 5.5 : 2.3)); };
    // what the last click met: `meant` is what the page takes the place for, when a right click acts (as it goes down) and when a left one does (as it comes up)
    const under = (e) => { try { const t = e.target.dataset?.testid === 'game-canvas' ? g.resolveTarget(e.clientX, e.clientY) : null; return t ? { id: t.id ?? null, kind: t.kind } : null; } catch { return null; } };
    addEventListener('pointerdown', (e) => { window.__met = { at: Date.now(), button: e.button, meant: under(e), on: e.target.dataset?.testid || e.target.id || e.target.tagName, selected: g.units.selected.size }; }, true);
    addEventListener('pointerup', (e) => { if (e.button === 0 && window.__met) window.__met.meant = under(e); }, true);
    // the way of each own unit as the World told it, state after state, and how far along it the page has drawn it
    const ways = new Map(), push = g.units.push.bind(g.units), reset = g.units.reset.bind(g.units);
    g.units.reset = () => { ways.clear(); reset(); };
    g.units.push = (m) => {
      push(m);
      for (const u of g.units.latest.units.values()) {
        if (g.me.id === null || u.ownerId !== g.me.id) continue;
        const way = ways.get(u.id) ?? { at: 0, points: [] }, last = way.points.at(-1); ways.set(u.id, way);
        if (!last || last[0] !== u.x || last[1] !== u.z) way.points.push([u.x, u.z]);
      }
    };
    const from = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, k = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l)) : 0; return [Math.hypot(a[0] + k * dx - p[0], a[1] + k * dz - p[1]), k]; };
    const look = () => {
      window.__frames++;
      for (const [id, way] of ways) {
        const v = g.units.units.get(id), p = way.points; if (!v || v.bx === undefined) continue;
        const here = [v.bx, v.bz], first = Math.floor(way.at); let found = null;
        for (let i = first; i < p.length && found === null; i++) {
          const [d, k] = from(here, p[i], p[i + 1] ?? p[i]); if (d > 0.02) continue;
          // on the piece it was on already: not before the place where it was
          const back = i === first && p[i + 1] ? (way.at - i - k) * Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) : 0; if (back <= 0.02) found = Math.max(way.at, i + k);
        }
        if (found !== null) way.at = found; else if (window.__jumps.length < 100) window.__jumps.push({ at: +way.at.toFixed(2), drawn: here.map((x) => +x.toFixed(2)), id, was: p[first] });
      }
      raf(look);
    };
    raf(look);
  } });
}

/** A Chromium on the profile `dir`; apart: in a process group of its own, which kill() ends whole (without it the runner's own kill of a scenario that takes too long ends it too). → {browser, context, kill(): its whole process group at once, close()} */
export async function startChromium({ apart = true, dir, exe, told }) {
  const child = spawn(exe, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + dir, ...GL_ARGS, '--window-size=1400,1000', 'about:blank'], { detached: apart, stdio: ['ignore', 'ignore', 'pipe'] });
  let gone = false;
  const ended = new Promise((done) => child.once('exit', () => { gone = true; done(); }));
  const kill = async () => { if (!gone) { try { process.kill(apart ? -child.pid : child.pid, 'SIGKILL'); } catch { /* gone */ } } await ended; };
  try {
    const url = await new Promise((resolve, reject) => {
      let text = '';
      const timer = setTimeout(() => reject(new Error('Chromium did not start: ' + text.slice(-300))), START_MS);
      child.stderr.on('data', (d) => { if (text.length < 1e5) text += d; const m = /DevTools listening on (ws:\S+)/.exec(text); if (m) { clearTimeout(timer); resolve(m[1]); } });
      ended.then(() => { clearTimeout(timer); reject(new Error('Chromium ended: ' + text.slice(-300))); });
    });
    const browser = await chromium.connectOverCDP(url), context = browser.contexts()[0];
    await context.addInitScript(eyes);   // first: see there
    await context.addInitScript(calm, DRAW_EVERY_MS);
    await context.exposeFunction('__told', told);
    return { browser, context, kill: async () => { await kill(); await browser.close().catch(() => {}); }, close: async () => { await browser.close().catch(() => {}); await kill(); } };
  } catch (e) { await kill(); throw e; }
}

// ---------------------------------------------------------------- what is asked of a page

export const visible = (page, id) => page.getByTestId(id).filter({ visible: true });
export const isVisible = (page, id, timeout = 8000) => visible(page, id).first().waitFor({ state: 'visible', timeout }).then(() => true, () => false);
/** Waits in the page, looked at every 50 ms, until fn(arg) is true. → whether it came */
export const until = (page, fn, arg = null, timeout = 10000) => page.waitForFunction(fn, arg, { polling: 50, timeout }).then(() => true, () => false);
export const hasLand = (page, timeout) => until(page, () => window.__game?.me?.plotId != null && !!window.__game.land, null, timeout);
export const stats = (page) => page.evaluate(() => window.__game.local.stats());
/** Asks the neighbours' module (blockchain/tab/neighbours.js). */
export const beside = (page, what) => page.evaluate((w) => window.__game.local._request('beside', { what: w }), what);
/** What the page shows of the player's land. */
export const landOf = (page) => page.evaluate(() => {
  const g = window.__game, p = g.hud.plots.get(g.me.plotId);
  return JSON.parse(JSON.stringify({
    id: g.me.id, plotId: g.me.plotId, stats: g.land.stats, stock: g.land.stock, height: g.chain.height, genesis: g.chain.genesis,
    parts: p.parts.map((q) => ({ id: q.id, x: q.x, z: q.z })), stations: p.stations.map((s) => ({ id: s.id, type: s.type, x: s.x, z: s.z })),
    units: [...g.units.latest.units.values()].filter((u) => u.ownerId === g.me.id).map((u) => ({ id: u.id, kind: u.kind, name: u.name, order: u.order, weapon: u.weapon, x: u.x, z: u.z })),
  }));
});
export const logOf = (page, k) => page.evaluate((k) => window.__log.filter((l) => l.k === k).map((l) => l.m), k);

/** Screen points of World points that land on the game canvas (no panel above them). */
export const project = (page, points) => page.evaluate((list) => {
  const g = window.__game, canvas = document.querySelector('[data-testid="game-canvas"]');
  return list.map((p) => {
    const s = g.w3d.toScreen(p.x, p.y, p.z), on = s.front !== false && s.x > 15 && s.y > 15 && s.x < innerWidth - 15 && s.y < innerHeight - 15 && document.elementFromPoint(s.x, s.y);
    return { ...p, sx: s.x, sy: s.y, ok: !!on && (on === canvas || canvas.contains(on)) };
  });
}, points);

/** What the last click on the page met: {at, button, meant: {id, kind} or null, on, selected}. */
export const met = (page) => page.evaluate(() => window.__met ?? null);
/** Did the page answer that click in words with "being prepared: try again" (a land just given, game/differences.js `claim`)? Then the player clicks again, as he is told. */
export const putOff = (page, click) => page.evaluate((at) => window.__log.some((l) => l.k === 'error' && Date.now() - performance.now() + l.t >= at - 1 && /being prepared.*Try again/.test(typeof l.m === 'string' ? l.m : l.m?.message)), click?.at ?? Infinity);
/** Clicks an own unit on the canvas: is it alone selected, and its panel there? It clicks again only when the click met something else (the unit went on, another came by): one that met it and did nothing is what a player would see, and fails. */
export async function pickUnit(page, id) {
  for (let i = 0; i < 6; i++) {
    const [p] = await project(page, await page.evaluate((id) => { const v = window.__game.units.units.get(id); return v ? [{ x: v.x, y: v.model.headY * 0.5, z: v.z }] : []; }, id));
    if (p?.ok) { await page.mouse.click(p.sx, p.sy); const { meant } = await met(page) ?? {}; if (meant?.kind === 'unit' && meant.id === id) return await until(page, (id) => { const s = window.__game.units.selected; return s.size === 1 && s.has(id); }, id, 2000) && await isVisible(page, 'selection-panel', 2000); }
    await page.waitForTimeout(150);
  }
  return false;
}

/** A tree of the land that a click on the canvas meets; not the one `but`. */
export const treeInView = async (page, but = null) => {
  const trees = await page.evaluate(() => { const g = window.__game; return [...g.nodes.nodes.values()].filter((n) => n.plotId === g.me.plotId && n.type === 'tree' && n.amount > 0).map((n) => ({ id: n.id, x: n.x, y: 0.8, z: n.z })); });
  for (const t of await project(page, trees)) if (t.ok && t.id !== but && await page.evaluate(({ id, sx, sy }) => { const r = window.__game.resolveTarget(sx, sy); return r?.kind === 'node' && r.id === id; }, t)) return t;
  return null;
};

/** A straight way of `length` for an own unit, inside its land, that meets nothing and ends on ground in view. */
export async function straightWay(page, id, length) {
  const ways = await page.evaluate(([id, length]) => {
    const g = window.__game, v = g.units.latest.units.get(id), plot = g.hud.plots.get(g.me.plotId), o = { x: v.x, z: v.z }, pile = g.lands.stockpileWorld(g.me.plotId), corner = { x: pile.x - plot.stockpile.x, z: pile.z - plot.stockpile.z };
    const things = [...[...g.nodes.nodes.values()].map((n) => ({ r: n.type === 'pond' ? 5.5 : 1.6, x: n.x, z: n.z })), { r: 2.2, ...pile }, ...plot.stations.map((s) => ({ r: 2, x: corner.x + s.x, z: corner.z + s.z }))], out = [];
    for (let i = 0; i < 32; i++) {
      const dx = Math.cos(i * Math.PI / 16), dz = Math.sin(i * Math.PI / 16), end = { x: o.x + dx * length, z: o.z + dz * length };
      if (end.x < corner.x + 1 || end.z < corner.z + 1 || end.x > corner.x + 23 || end.z > corner.z + 23) continue;
      // (what the unit stands beside at the start is left behind)
      if (things.every((t) => { const along = Math.max(0, Math.min(length, (t.x - o.x) * dx + (t.z - o.z) * dz)); return along < 0.01 || Math.hypot(o.x + dx * along - t.x, o.z + dz * along - t.z) > t.r; })) out.push({ ...end, y: 0 });
    }
    return out;
  }, [id, length]);
  for (const w of await project(page, ways)) if (w.ok && await page.evaluate(({ sx, sy }) => window.__game.resolveTarget(sx, sy)?.kind === 'ground', w)) return w;
  return null;
}

/** Follows, frame by frame, where unit `id` is drawn until it is at `to` (or `ms` passed). → {back: its longest step away from the goal, still: its longest stop on the way, ms, left} */
export const follow = (page, id, to, ms) => page.evaluate(([id, to, ms]) => new Promise((resolve) => {
  const v = window.__game.units.units.get(id), far = () => Math.hypot(v.bx - to.x, v.bz - to.z), from = performance.now(), start = far();
  let was = start, at = from, back = 0, still = 0, stop = 0, moved = null, frames = 0;
  const look = () => {
    const now = performance.now(), d = far(); frames++;
    if (moved === null && start - d > 0.05) moved = now;
    if (moved !== null) { back = Math.max(back, d - was); stop = Math.abs(d - was) < 1e-4 ? stop + now - at : 0; if (d > 0.5) still = Math.max(still, stop); }
    was = d; at = now;
    if (d < 0.4 || now - from > ms) resolve({ back: +back.toFixed(3), firstMs: moved && Math.round(moved - from), frames, left: +d.toFixed(2), ms: Math.round(now - from), still: Math.round(still) });
    else window.__raf(look);
  };
  window.__raf(look);
}), [id, to, ms]);

/** Places of the land (local x, z) where a small part stands clear of everything, half a unit apart; `room`: how far from nodes. */
export const freePlaces = (page, room = 1.6) => page.evaluate((room) => {
  const g = window.__game, plot = g.hud.plots.get(g.me.plotId), pile = g.lands.stockpileWorld(g.me.plotId), o = { x: pile.x - plot.stockpile.x, z: pile.z - plot.stockpile.z }, out = [];
  const things = [...[...g.nodes.nodes.values()].filter((n) => n.plotId === g.me.plotId).map((n) => ({ r: n.type === 'pond' ? 5 : room, x: n.x - o.x, z: n.z - o.z })), { r: 2.5, ...plot.stockpile }, ...plot.stations.map((s) => ({ r: 2, x: s.x, z: s.z })), ...plot.parts.map((q) => ({ r: 0.35, x: q.x, z: q.z }))];
  for (let z = 1; z <= 23; z += 0.5) for (let x = 1; x <= 23; x += 0.5) if (things.every((t) => Math.hypot(t.x - x, t.z - z) > t.r)) out.push({ x, z });
  return out;
}, room);

/** Opens the panel of a toolbar button and clicks what it holds: [data-act][data-id]. */
export async function act(page, button, what, id) {
  await visible(page, button).click();
  if (!await isVisible(page, 'panel', 3000)) return false;
  await visible(page, 'panel').locator(`[data-act="${what}"][data-id="${id}"]`).first().click({ timeout: 5000 });
  return true;
}
/** Chooses a station in its panel and clicks a free place of the land in view. → [whether it stands there within ms, what was seen] */
export async function placeStation(page, type, ms) {
  const said = (await logOf(page, 'error')).length;
  if (!await act(page, 'btn-stations', 'station', type)) return [false, 'the panel did not open'];
  const places = await page.evaluate((type) => {
    const g = window.__game, plot = g.hud.plots.get(g.me.plotId), pile = g.lands.stockpileWorld(g.me.plotId), out = [];
    for (let z = 4; z <= 20; z++) for (let x = 4; x <= 20; x++) if (!g.placementCheck(x, z, type, 0) && window.__clear(x, z) && Math.hypot(x - plot.stockpile.x, z - plot.stockpile.z) > 4) out.push({ lx: x, lz: z, x: pile.x - plot.stockpile.x + x, y: 0, z: pile.z - plot.stockpile.z + z });
    return out;
  }, type), spot = (await project(page, places)).find((s) => s.ok);
  if (!spot) return [false, `no free place in view of ${places.length}`];
  await page.mouse.move(spot.sx, spot.sy); await page.mouse.click(spot.sx, spot.sy);
  const stands = await until(page, ([type, x, z]) => window.__game.hud.plots.get(window.__game.me.plotId).stations.some((s) => s.type === type && Math.abs(s.x - x) < 0.6 && Math.abs(s.z - z) < 0.6), [type, spot.lx, spot.lz], ms);
  return [stands, { refused: (await logOf(page, 'error')).slice(said), spot, stations: (await landOf(page)).stations }];
}
export async function closePanel(page) {
  for (let i = 0; i < 3 && await visible(page, 'panel').count(); i++) { await page.keyboard.press('Escape'); await page.getByTestId('panel').first().waitFor({ state: 'hidden', timeout: 1000 }).catch(() => {}); }
}
