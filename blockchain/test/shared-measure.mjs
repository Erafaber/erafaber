// What a page of a shared World takes, with 24 lands at work (blockchain/CONTRACT.md, "Row 12c5b", "Measured"; the results are in blockchain/game/MEASURE.md): the real page in Chromium, the Node relay, 22 others as nodes without a page.
//   node blockchain/test/shared-measure.mjs --out DIR [--lands 24] [--away 60,300]       DIR: a new folder; --away: seconds one of the pages is closed. About six minutes. It leaves nothing running.
// The relay's pace for one address is not kept here: 24 players behind one address would wait for one another (cloud/relay-config.js openPerSecond), which is not what is measured.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { chromiumPath } from '../../scripts/verify/lib/chain-tab-browser.mjs';
import { calm } from '../../scripts/verify/lib/calm-scene.mjs';
import { bring, founding, newKey } from '../relay/found.mjs';
import { FileStore } from '../relay/files.js';
import { genesisIn } from '../tab/data.mjs';
import { serveShared } from '../tab/serve.mjs';
import { sleep, until } from './shared-live.js';

const args = process.argv.slice(2), of = (name, other) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : other; }, ROOT = fileURLToPath(new URL('../../', import.meta.url));
const dir = of('--out'), LANDS = Number(of('--lands', 24)), AWAY = String(of('--away', '60,300')).split(',').map(Number), BITS = 21, build = 'test', out = {}; if (dir === undefined || fs.existsSync(dir)) { console.error('shared-measure: --out DIR, a folder that is not there yet'); process.exit(2); } fs.mkdirSync(dir, { recursive: true });
const say = (k, v) => { out[k] = v; console.log(k + ': ' + JSON.stringify(v)); }, mid = (list) => { const s = [...list].sort((a, b) => a - b); return { median: s[s.length >> 1], most: s.at(-1), n: s.length }; };
const signer = await newKey(path.join(dir, 'founder.key')), { pin } = founding({ build, founder: signer.pub }), FILE = path.join(dir, 'world.json'); fs.writeFileSync(FILE, JSON.stringify(pin)); execFileSync(process.execPath, ['blockchain/tab/build.mjs', '--out', path.join(dir, 'site'), '--shared', FILE, '--test'], { cwd: ROOT });
const genesis = genesisIn(FILE), relay = await serveShared({ bits: BITS, dir: path.join(dir, 'site'), genesis, limits: { openBurst: 1000, openPerSecond: 100 }, port: 0, storage: new FileStore(path.join(dir, 'shelf')) }), url = relay.ws; await bring({ genesis, signer, url });
const threads = [], lands = new Map(), errors = []; let browser = null;
try {
  const names = Array.from({ length: LANDS - 2 }, (_, i) => 'N' + (i + 1)), each = 3;
  for (let i = 0; i < names.length; i += each) { const w = new Worker(new URL('./shared-crowd.mjs', import.meta.url), { workerData: { bits: BITS, build, from: i, names: names.slice(i, i + each), pin, url } }); w.on('message', (m) => { if (m.plot !== undefined) lands.set(m.name, m.plot); else if (m.error) errors.push(m.error); else w.answer?.(m.stats); }); w.on('error', (e) => errors.push(e.message)); threads.push(w); }
  say('others with a land, after ms', [names.length, await until('the others\' lands', () => lands.size === names.length, 240000)]); await sleep(20000);
  browser = await chromium.launch({ executablePath: chromiumPath(), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const make = async (name) => { const context = await browser.newContext({ viewport: { height: 860, width: 1400 } }); await context.addInitScript(() => { try { localStorage.setItem('erafaber.helpSeen', '1'); } catch { /* */ } }); await context.addInitScript(calm, 5000); return { context, name }; };
  const go = async (p, first) => {
    p.page = await p.context.newPage(); const from = Date.now(); let at = from; await p.page.goto(relay.url, { waitUntil: 'load' }); const loaded = Date.now() - from;
    if (first) { await p.page.getByTestId('join-name').fill(p.name); at = Date.now(); await p.page.getByTestId('start-local-world').click(); } const is = (fn, most) => p.page.waitForFunction(fn, null, { polling: 30, timeout: most });
    await is(() => window.__game?.me?.id !== null && window.__game?.chain?.height > 0 && document.getElementById('login').classList.contains('hidden'), 240000); const shown = Date.now() - at; await is(() => window.__game.me.plotId !== null, 120000); return { land: Date.now() - at, loaded, shown };
  };
  const A = await make('Ana'), B = await make('Bea'), stats = (p) => p.page.evaluate(() => window.__game.local.stats());
  say('the click to the World on the screen, and to the land ms', [await go(A, true), await go(B, true)]);
  await sleep(6000); const plot = await A.page.evaluate(() => window.__game.me.plotId), ms = [];
  for (let i = 0; i < 10; i++) { // (a land begins with wood for ten)
    const at = await A.page.evaluate((i) => { const g = window.__game, plot = g.hud.plots.get(g.me.plotId), pile = g.lands.stockpileWorld(g.me.plotId), o = { x: pile.x - plot.stockpile.x, z: pile.z - plot.stockpile.z }, things = [...[...g.nodes.nodes.values()].filter((n) => n.plotId === g.me.plotId).map((n) => ({ r: n.type === 'pond' ? 5 : 1.6, x: n.x - o.x, z: n.z - o.z })), { r: 2.5, ...plot.stockpile }, ...plot.parts.map((q) => ({ r: 0.4, x: q.x, z: q.z }))], free = []; for (let z = 1; z <= 23; z += 0.5) for (let x = 1; x <= 23; x += 0.5) if (things.every((t) => Math.hypot(t.x - x, t.z - z) > t.r)) free.push({ x, z }); return free[(i * 7) % free.length]; }, i);
    const was = await B.page.evaluate((q) => window.__game.hud.plots.get(q).parts.length, plot), from = Date.now(); await A.page.evaluate(([at, i]) => { const h = window.__game.net.h; if (!window.__said) { window.__said = {}; const own = h.toolResult; h.toolResult = (m) => { window.__said[m.id] = m; return own?.(m); }; } window.__game.net.send({ args: { parts: [{ material: 'wood', shape: 'box', sx: 0.2, sy: 0.2, sz: 0.2, ...at, y: 0 }] }, id: 'p' + i, name: 'place_parts', t: 'tool' }); }, [at, i]);
    await B.page.waitForFunction(([q, n]) => window.__game.hud.plots.get(q).parts.length > n, [plot, was], { polling: 20, timeout: 20000 }).then(() => ms.push(Date.now() - from), async () => errors.push('an order was not seen: ' + await A.page.evaluate((i) => JSON.stringify(window.__said['p' + i] ?? null), i))); await sleep(500 + 97 * i);
  }
  say('an order to its effect in another page ms', { ...mid(ms), all: ms });
  const one = async (p, s) => { const a = await stats(p); await sleep(1000 * s); const b = await stats(p), t = (x) => x.shared.traffic; return { players: { in: (t(b).players.in - t(a).players.in) * 60 / s, out: (t(b).players.out - t(a).players.out) * 60 / s }, shelf: { in: (t(b).shelf.in - t(a).shelf.in) * 60 / s, out: (t(b).shelf.out - t(a).shelf.out) * 60 / s } }; };
  const [ta] = await Promise.all([one(A, 60), one(B, 60)]); say('characters a minute of one page', ta);
  const s = await stats(A); say('the worker: ms of a block, and what else it says', { block: s.block, blocks: s.blocks ?? null, height: s.height, link: s.shared.link, others: s.shared.others });
  const cdp = await browser.newBrowserCDPSession(), heaps = []; for (const x of (await cdp.send('Target.getTargets')).targetInfos.filter((x) => /tab-host/.test(x.url))) {
    const { sessionId } = await cdp.send('Target.attachToTarget', { flatten: false, targetId: x.targetId }), ask = (id, method) => new Promise((done) => { cdp.on('Target.receivedMessageFromTarget', (e) => { const m = JSON.parse(e.message); if (e.sessionId === sessionId && m.id === id) done(m.result); }); cdp.send('Target.sendMessageToTarget', { message: JSON.stringify({ id, method, params: {} }), sessionId }).catch(() => done(null)); });
    const before = await ask(1, 'Runtime.getHeapUsage'); await ask(2, 'HeapProfiler.collectGarbage'); heaps.push([before, await ask(3, 'Runtime.getHeapUsage')].map((h) => Math.round((h?.usedSize ?? 0) / 1048576))); await cdp.send('Target.detachFromTarget', { sessionId }); }
  say('heap of each page\'s worker MB, before and after its garbage is collected', heaps);
  for (const s of AWAY) { await B.page.close(); await sleep(1000 * s); const r = await go(B, false); say(`back after ${s} s: ms from opening the page`, r); await sleep(3000); say('... what it says', await B.page.evaluate(() => [window.__game.local.info.shared.away, document.getElementById('chat-log').textContent.slice(-300)])); }
  const all = (await Promise.all(threads.map((w) => new Promise((done) => { w.answer = done; w.postMessage({ ask: 'stats' }); })))).flat(); say('the others: heights, and how many are away', [mid(all.map((x) => x.height)), all.filter((x) => x.told.away !== '').length]); say('ms of a block in the others', mid(all.map((x) => x.block?.median ?? 0)));
} catch (e) { console.log('stopped: ' + e.stack); process.exitCode = 1; } finally { if (errors.length > 0) console.log('errors: ' + errors.length + ' ' + [...new Set(errors)].slice(0, 5).join(' | ')); await browser?.close(); for (const w of threads) await w.terminate(); await relay.close(); }
