// (browser) The page of the World as a player's computer draws it: every frame of its scene, where the other scenarios that open pages draw one in 5 s (lib/calm-scene.mjs). On scripts/dev-host.mjs --test, in Chromium, found by data-testid
// and clicked on its canvas; what came of it is asked of a node outside the browser (lib/page-lib.mjs). A name typed before the game's scripts ran, the land, the picture itself, a settler chosen and sent to a tree by clicks, every panel
// opened and closed, and nothing wrong in the console.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { canon } from '../../../blockchain/src/canon.js';
import { Report } from '../lib/check.mjs';
import { launch } from '../lib/chain-chromium.mjs';
import { devHost } from '../lib/chain-site-lib.mjs';
import { eyes, hasLand, isVisible, landOf, treeInView, until, visible } from '../lib/chain-tab-browser.mjs';
import { freePort } from '../lib/chain-world-lib.mjs';
import { Outside, PANEL_BUTTONS, gatherByClicks, gathers, lookingOff, openPanel, shutPanel, wait } from '../lib/page-lib.mjs';

export const name = 'browser';
export const description = 'The page of the World with its scene drawn at every frame, in Chromium: join, the picture, a settler chosen and sent to a tree by clicks, every panel, zero console errors';

// thresholds
const FORM_MS = 15000;      // from the scripts to a form that listens
const LAND_MS = 60000;      // from the click to a land, alone in a new World (as chain-site)
const EFFECT_MS = 6000;     // a click's effect in the page, and in the node outside it
const SETTLED_MS = 20000;   // the page and the node outside it have one World
const OFF = 3;              // from the stockpile to where the page looks when the land is there
const SPREAD = 12;          // colours of the picture, of 4096: the land, its trees, its shadows and the ground beside it
const FRAMES = 6, FRAMES_MS = 8000;   // that many frames are drawn within this (a calmed page draws 2; software 3D on full cores 1 or 2 a second)

/** What the canvas shows, drawn now and looked at before the browser clears it: how many colours of 16 steps a channel hold at least 1 point in 1000. */
const picture = (page) => page.evaluate(() => {
  const { w3d } = window.__game, c = document.createElement('canvas'), n = 128; c.width = n; c.height = n; const x = c.getContext('2d', { willReadFrequently: true }); w3d.render(); x.drawImage(w3d.renderer.domElement, 0, 0, n, n);
  const d = x.getImageData(0, 0, n, n).data, seen = new Map(); for (let i = 0; i < d.length; i += 4) { const k = (d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4); seen.set(k, (seen.get(k) ?? 0) + 1); } return [...seen.values()].filter((k) => k >= n * n / 1000).length;
});
const drawn = (page) => page.evaluate(() => window.__game.w3d.renderer.info.render.frame);

export async function run(ctx) {
  const r = new Report(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-browser-')), h = devHost(path.join(tmp, 'dev'), await freePort()), shots = path.join(ctx.outDir || tmp, 'browser'), wrong = [], ms = r.metric('ms', {}), T0 = Date.now(), lap = (k) => { ms[k] = Date.now() - T0; };
  let browser = null, looks = null, n = 0; fs.mkdirSync(shots, { recursive: true }); r.metric('screenshots', shots);
  try {
    const [{ chromium }] = await Promise.all([import('playwright-core'), h.start()]);
    const x = await launch(chromium); browser = x.browser; r.metric('chromium', x.executablePath); lap('started');
    const context = await browser.newContext({ viewport: { height: 760, width: 1200 } }); await context.addInitScript(eyes); const page = await context.newPage(); page.setDefaultTimeout(8000);
    page.on('console', (m) => { if (m.type() === 'error') wrong.push(`console: ${m.text()}`); }); page.on('pageerror', (e) => wrong.push(`pageerror: ${e.message}`)); page.on('requestfailed', (q) => wrong.push(`failed: ${q.url()} ${q.failure()?.errorText ?? ''}`)); page.on('response', (a) => { if (a.status() >= 400) wrong.push(`HTTP ${a.status()}: ${a.url()}`); });
    const shot = (label) => page.screenshot({ path: path.join(shots, `${String(++n).padStart(2, '0')}-${label}.png`) }).catch(() => {});

    // a slow connection: the page is there and its scripts are not yet
    let send; const typed = new Promise((done) => { send = done; }), called = 'Ana Pw'; await page.route('**/main.js', async (route) => { await typed; await route.continue(); }); await page.goto(h.url, { waitUntil: 'commit' });
    r.ok('join-name is there before the scripts ran', await isVisible(page, 'join-name', 10000) && !await page.evaluate(() => !!window.__game)); await visible(page, 'join-name').fill(called); send();
    const listens = await isVisible(page, 'start-local-world', FORM_MS); r.ok('a name typed before the scripts ran is still there when the form listens', listens && await visible(page, 'join-name').inputValue() === called, await visible(page, 'join-name').inputValue());
    await visible(page, 'start-local-world').click(); const from = Date.now(); looks = Outside.beside(h, page); looks.catch(() => {}); const land = await hasLand(page, LAND_MS); ms.land = Date.now() - from; lap('joined'); r.ok(`a land within ${LAND_MS} ms of the click`, land, land ? '' : await visible(page, 'login-message').textContent().catch(() => '')); if (!land) { await shot('no-land'); return r.result(); }

    const before = await drawn(page), at = Date.now(), off = await lookingOff(page); r.atMost('from the player\'s stockpile to where the page looks', off, OFF); if (off > OFF) await page.keyboard.press('h');
    for (const id of ['stock-panel', 'game-canvas', 'minimap']) r.ok(`${id} visible`, await isVisible(page, id, 5000)); r.ok('event-feed present', await page.getByTestId('event-feed').count() === 1);
    r.ok('the page gives the way from a place of the World to the screen', await page.evaluate(() => typeof window.__game.w3d.toScreen === 'function'));
    await until(page, (n) => window.__game.w3d.renderer.info.render.frame >= n, before + FRAMES, FRAMES_MS); ms.frames = [await drawn(page) - before, Date.now() - at]; r.atLeast(`frames of the scene drawn within ${FRAMES_MS / 1000} s`, ms.frames[0], FRAMES); r.atLeast('colours in the picture', r.metric('colours', await picture(page)), SPREAD); await shot('joined');

    // a settler to a tree
    r.ok('a tree of the land is on screen, and a click there means it', await treeInView(page) !== null); let chosen = false;
    const g = await gatherByClicks(page, EFFECT_MS, async () => { chosen = true; }); r.ok('selection-panel shows after a click on a settler', chosen, g); r.ok('a right click on the tree: the page shows him gathering there', !!g.tree, g); await shot('gather'); await page.keyboard.press('Escape'); lap('gathers');

    // every panel
    const texts = new Map(); for (const id of PANEL_BUTTONS) { const text = await openPanel(page, id); r.ok(`${id} opens a panel`, text !== null); if (text !== null) texts.set(id, text); if (id === 'btn-stations') await shot('a-panel'); r.equal(`${id}: panels left open after Escape`, await shutPanel(page), 0); }
    r.equal('panels with nothing to read in them, or with what another one says', [...texts].filter(([id, t]) => t.trim().length < 40 || [...texts].some(([k, x]) => k !== id && x === t)).map(([id]) => id), []); lap('panels');

    // the World, as a node outside the browser has it
    const out = await looks, me = await out.settled(page, SETTLED_MS) ?? await landOf(page), known = out.land(me.id); r.ok('a node outside the browser has the land: this browser\'s key, the plot, the name that was typed', known?.plot === me.plotId && known.name === called, [known?.plot, known?.name, me.plotId]);
    const o = g.tree ? await out.order((o) => o.done && gathers({ ...g, by: me.id })(o), EFFECT_MS) : null; r.ok('the node outside has that order in a block, signed by this key and applied', !!o?.signed, o); r.ok('... and in its land that settler does what the page shows', !!g.unit && await wait(async () => { const [a, b] = [await landOf(page), out.land(me.id)].map((l) => l?.units.find((u) => u.id === g.unit)?.order); return !!a && canon(a) === canon(b ?? null); }, EFFECT_MS), out.land(me.id)?.units); lap('outside');
    // a World that settles on other blocks may give a land just claimed another plot: the page is welcomed again, and looks there
    const again = await page.evaluate(() => { const g = window.__game, m = JSON.parse(JSON.stringify(window.__log.filter((l) => l.k === 'welcome').at(-1).m)), other = m.world.plots.find((p) => !p.ownerId && Math.abs(p.id - m.you.plotId) > 1 && p.id !== Math.floor(m.world.plots.length / 2)).id, to = (plotId) => { g.net.h.welcome({ ...m, you: { ...m.you, plotId } }); const { origin } = g.lands.lands.get(plotId), at = g.w3d.camGoal; return Math.round(Math.hypot(at.x - origin.x - 12, at.z - origin.z - 12)); }; return [to(other), to(m.you.plotId)]; });
    r.atMost('welcomed to another plot than before: from its middle to where the page looks', again[0], OFF); r.atMost('... and back to the first one: from its middle', again[1], OFF); r.ok('... and the player is told that this is his land now', /This is your land now: the World went on without the one you had before\./.test(await page.locator('[data-testid="toasts"]').innerText()));
    r.equal('what went wrong inside the page', (await page.evaluate(() => window.__game.local.stats())).wrong, null); r.equal('what the page\'s policy forbade', await page.evaluate(() => window.__csp), []);
  } finally { await browser?.close(); (await looks?.catch(() => null))?.close(); await h.stop(); fs.rmSync(tmp, { force: true, maxRetries: 5, recursive: true, retryDelay: 200 }); lap('total'); }
  r.equal('console errors, page errors and failed requests', wrong.slice(0, 10), []);
  return r.result();
}
