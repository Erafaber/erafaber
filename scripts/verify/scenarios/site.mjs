// (site) The site as it is built and served by scripts/dev-host.mjs --test, one player alone in the World, in Chromium, found by data-testid and clicked on its canvas (chain-site has two players, both hosts and every file; chain-tab the browser killed):
//   play       a land; a settler sent to a tree by clicks, the order signed in a block, the wood in the stockpile; a block a second of the clock; the settlers grow hungry; a worker that stood still for 4 s is back on time and the page never stood
//   keep       the blocks that this browser keeps, taken out of it and run again in Node: all signed, none refused, the head the page shows. A reload loses nothing the page had shown; the World is never told before it is stored
//   leaving    while an order waits for its block the browser asks before the page goes: who stays has it done; while nothing waits, and when the page reloads by itself, nobody is asked
//   tabs       a second tab waits, and plays when the first closes
//   the key    warned of, saved to a file, forgotten, brought back: the same land. It is in the store of the key alone; client/identity.js by itself (lib/identity-browser.mjs)
//   reach      nothing asked of anywhere but the site and its relay, and no port of the AI helper tried, for "Link my AI" was not clicked; no error in the console
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { OLD_DATABASES } from '../../../client/old-world.js';
import { TAB_DB } from '../../../client/site.js';
import { Report } from '../lib/check.mjs';
import { RANGE, privateKeyHex } from '../lib/ai-helper.mjs';
import { devHost, pinOf } from '../lib/chain-site-lib.mjs';
import { visible } from '../lib/chain-tab-browser.mjs';
import { Person, freePort } from '../lib/chain-world-lib.mjs';
import { checkIdentity, staticServer } from '../lib/identity-browser.mjs';
import { gatherByClicks, gathers, lists, openPanel, ordersIn, rerun, shutPanel, textsOf, wait } from '../lib/page-lib.mjs';

export const name = 'site';
export const description = 'The site as built and served, one player alone in the World, in Chromium: gather, real time, a worker that stood still, what the browser keeps run again in Node, reload, second tab, the key saved, forgotten and brought back, what the page reaches';

// thresholds
const LAND_MS = 60000;          // from the click to a land, alone in a new World (as chain-site)
const BACK_MS = 20000;          // from a reload, or the key brought back, to the land
const TAKEOVER_MS = 10000;      // the second tab plays within this after the first closes
const EFFECT_MS = 6000;         // a click's effect
const STOCK_RISE_MS = 30000;    // gathered wood is in the stockpile
const WINDOW_MS = 15000;        // the World's seconds are held against the clock over at least this long
const RATE_TOL = 0.10, BLOCK_RATE_TOL = 0.15;   // seconds of the World a second; blocks a second
const STALL_MS = 4000;          // the worker blocked, as in a tab that froze
const CATCHUP_MAX_MS = 2000;    // the World's last block is of this second again
const PAGE_GAP_MAX_MS = 250;    // the longest the page itself stood meanwhile
const BLOCK_MAX_MS = 1500;      // what a block takes with its way to the disk, 19 of 20

/** What the page has been told of blocks: [{height, t}], in order. */
const blocks = (page) => page.evaluate(() => window.__log.filter((l) => l.k === 'chain' && Number.isInteger(l.m.height)).map((l) => ({ height: l.m.height, t: l.t })));
const needs = (page) => page.evaluate(() => Object.fromEntries([...window.__game.units.latest.units.values()].filter((u) => u.ownerId === window.__game.me.id && u.needs).map((u) => [u.id, { ...u.needs }])));
const shown = async (page) => Number(((await visible(page, 'chain-height').first().textContent().catch(() => '')).match(/\d+/) ?? [NaN])[0]);
const inPage = (page) => page.evaluate(() => ({ exported: window.__game.account.exported, mode: window.__game.mode, plot: window.__game.me.plotId ?? null, pub: window.__game.account.pub }));
const same = ({ genesis, id, plotId, units }) => ({ genesis, id, plotId, units: units.map((u) => u.id).sort() });
/** What a player who does nothing wrong is never told. */
const BAD_NEWS = ['tab-warn', 'tab-note', 'shared-away', 'shared-elsewhere', 'chain-alarm', 'old-world'];

export async function run(ctx) {
  const r = new Report(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-site-')), h = devHost(path.join(tmp, 'dev'), await freePort()), shots = path.join(ctx.outDir || tmp, 'site'), all = lists(), ports = [], news = [], T0 = Date.now(), m = r.metric('play', { ms: {} }), lap = (k) => { m.ms[k] = Date.now() - T0; }; let p = null, n = 0;
  fs.mkdirSync(shots, { recursive: true });
  const shot = async (who, label) => { await who.page?.evaluate(() => window.__drawScene?.()).catch(() => {}); await who.page?.screenshot({ path: path.join(shots, `${String(++n).padStart(2, '0')}-${label}.png`) }).catch(() => {}); };
  const listen = async (who) => { for (const id of BAD_NEWS) if (await who.count(id)) news.push([id, await who.text(id)]); };
  try {
    [p] = await Promise.all([Person.make({ all, dir: path.join(tmp, 'profile'), name: 'Sol', origins: [h.url], url: h.url }), h.start()]); const pin = pinOf(h);
    p.context.on('page', (page) => page.on('websocket', (s) => { if (RANGE.includes(Number(new URL(s.url()).port))) ports.push(s.url()); }));

    // ---------------------------------------------------------------- alone in the World
    await p.open(); r.ok('the join screen offers the World', await p.shows('start-local-world', 20000)); r.equal('... and nothing was made before the click: databases of Worlds', await p.page.evaluate(async (db) => (await indexedDB.databases()).filter((d) => d.name === db).length, TAB_DB), 0);
    const keys = (async () => { const { base, server } = await staticServer(); try { return await checkIdentity(p.browser.browser, base); } catch (e) { return e; } finally { server.close(); } })();
    await p.enter('Sol'); const land = await p.hasLand(LAND_MS); m.landMs = Date.now() - p.clicked; r.ok(`in game within ${LAND_MS} ms of the click, alone in a new World`, land, await p.page.evaluate(() => [window.__said, window.__game.local?.info])); const done = await keys; r.ok('client/identity.js by itself: a key made, signing, saved, forgotten, brought back, bad files refused', Array.isArray(done) && done.length >= 18, String(done?.message ?? done.length)); if (!land) { await shot(p, 'no-land'); return r.result(); }
    lap('land'); const me = await p.see(), first = await inPage(p.page); r.equal('the page is that of the World, of the World this site was built for', [first.mode, me.genesis, (await p.stats()).genesis], ['chain', pin.genesis, pin.genesis]); r.ok('stock-panel visible', await p.shows('stock-panel')); r.atLeast('settlers of the land', me.units.filter((u) => u.kind === 'settler').length, 1); r.equal('the page says that nobody else is there', await p.page.evaluate(() => window.__game.local.info.shared.others), 0);
    r.ok('key-warning shown once the land is there', await p.shows('key-warning', 5000)); await visible(p.page, 'key-later').click(); r.ok('key-later hides it', await wait(async () => await p.count('key-warning') === 0, 3000)); r.ok('Connect my AI opens a panel', await openPanel(p.page, 'btn-connect-ai') !== null); r.ok('... with how to link one', await p.shows('ai-local', 3000)); r.equal('... which closes again: panels', await shutPanel(p.page), 0); r.ok('chain-height shown under the minimap', await p.shows('chain-height', 5000));

    // ---------------------------------------------------------------- gather, and real time
    const from = { needs: await needs(p.page), stats: await p.stats(), t: Date.now() }, b0 = (await blocks(p.page)).at(-1), wood = (await p.see()).stock.wood ?? 0;
    const g = await gatherByClicks(p.page, EFFECT_MS); r.ok('a settler chosen by a click and a tree right-clicked: the page shows him gathering there', !!g.tree, g); await shot(p, 'gather'); await p.page.keyboard.press('Escape'); const mine = (o) => o.done && gathers({ ...g, by: me.id })(o);
    const rose = await p.until((wood) => (window.__game.land.stock.wood ?? 0) > wood, wood, STOCK_RISE_MS); r.ok(`wood in the stockpile rises within ${STOCK_RISE_MS / 1000} s`, rose, [wood, (await p.see()).stock.wood]); lap('wood');
    let texts = await textsOf(p.page), x = await rerun(texts, pin); const [order] = await ordersIn(x.node, mine); m.rerun = { from: x.from, to: x.node.head.height }; r.ok('the order is in a block that this browser keeps, signed by its key and applied', !!order?.signed, order ?? 'not there'); r.equal('the blocks it keeps, run again in Node: any refused, blocks run', [x.refused, x.node.head.height - x.from > 10], [false, true]);
    const heads = await p.heads(); r.equal('... their head is the block that the page was told of at that height', heads[x.node.head.height] ?? 'not told yet', x.node.head.hash);
    await wait(() => Date.now() - from.t >= WINDOW_MS, WINDOW_MS); const to = { needs: await needs(p.page), stats: await p.stats(), t: Date.now() }, list = await blocks(p.page), b1 = list.at(-1), seconds = (to.t - from.t) / 1000;
    m.clock = { blocks: (b1.height - b0.height) / ((b1.t - b0.t) / 1000), seconds: (to.stats.at - from.stats.at) / seconds }; r.ok(`the World's seconds go with the clock (1 ± ${RATE_TOL} a second)`, Math.abs(m.clock.seconds - 1) <= RATE_TOL, m.clock); r.ok(`a block a second (1 ± ${BLOCK_RATE_TOL})`, Math.abs(m.clock.blocks - 1) <= BLOCK_RATE_TOL, m.clock);
    const says = [await shown(p.page), await p.height()]; r.ok('chain-height shows how far the World is (within 1 block)', Math.abs(says[0] - says[1]) <= 1, says); r.ok('hunger, thirst or tiredness of the settlers changed', Object.keys(to.needs).some((id) => from.needs[id] && JSON.stringify(from.needs[id]) !== JSON.stringify(to.needs[id])), [from.needs, to.needs]); await listen(p); lap('real time');

    // ---------------------------------------------------------------- the worker stands still
    await p.page.evaluate(() => { const g = window.__gap = { last: performance.now(), most: 0 }; g.timer = setInterval(() => { const t = performance.now(); g.most = Math.max(g.most, t - g.last); g.last = t; }, 16); });
    const s0 = await p.stats(), w0 = Date.now(); await p.page.evaluate((ms) => window.__game.local.stall(ms), STALL_MS); const w1 = Date.now(); let s1; const back = await wait(async () => { s1 = await p.stats(); return s1.height > s0.height && s1.at >= s1.second - 1; }, 10000); m.stall = { backMs: Date.now() - w1, blocks: s1.height - s0.height, seconds: s1.at - s0.at, stoodMs: w1 - w0 };
    r.ok(`the worker blocked for ${STALL_MS} ms: the World's last block is of the clock's second again within ${CATCHUP_MAX_MS} ms`, back && m.stall.stoodMs >= STALL_MS && m.stall.backMs <= CATCHUP_MAX_MS, m.stall); r.atMost('... the longest that the page itself stood meanwhile ms', Math.round(await p.page.evaluate(() => { clearInterval(window.__gap.timer); return window.__gap.most; })), PAGE_GAP_MAX_MS); r.atMost('... blocks written for the seconds it stood', m.stall.blocks, 2);
    const h0 = await p.height(); await p.until((h) => window.__game.chain.height >= h, h0 + 5, 12000); const after = (await blocks(p.page)).filter((b) => b.height >= h0), pace = (after.at(-1).height - after[0].height) / ((after.at(-1).t - after[0].t) / 1000); m.stall.pace = pace; r.ok('... and from then on a block a second again: what stood is not made up for, and nothing is lost after it', after.length >= 4 && Math.abs(pace - 1) <= 2 * BLOCK_RATE_TOL, m.stall); lap('stood still');

    // ---------------------------------------------------------------- leaving with an order under way
    const asked = [], stays = (d) => { asked.push(d.type()); d.dismiss().catch(() => {}); }, walker = me.units.find((u) => u.id !== g.unit), post = { x: Math.round(walker.x) + 1.25, z: Math.round(walker.z) + 0.25 }; r.ok('no order waits any more', await p.until(() => window.__game.local.waiting === false, null, 25000)); p.page.on('dialog', stays);
    await p.page.evaluate(([id, at]) => { window.__stayed = true; window.__game.net.send({ order: { type: 'guard', ...at }, t: 'order', unitIds: [id] }); setTimeout(() => location.reload(), 0); }, [walker.id, post]); r.ok('an order just given, and the page reloaded: the browser asks first', await wait(() => asked.length > 0, 5000)); r.equal('... once, with its own question', asked, ['beforeunload']);
    r.ok('... whoever stays has the order done', await p.until(([id, at]) => { const o = window.__game.units.latest.units.get(id)?.order; return window.__stayed === true && o?.type === 'guard' && Math.abs(o.x - at.x) < 0.01; }, [walker.id, post], EFFECT_MS)); r.ok('... and then nothing waits', await p.until(() => window.__stayed === true && window.__game.local.waiting === false, null, EFFECT_MS)); p.page.off('dialog', stays); lap('leaving');

    // ---------------------------------------------------------------- a reload in the middle of orders
    const [told, kept] = await p.page.evaluate(async ([db, store]) => { const { height, hash } = window.__game.chain; const d = await new Promise((done) => { const q = indexedDB.open(db); q.onsuccess = () => done(q.result); }), names = await new Promise((done) => { const q = d.transaction(store).objectStore(store).getAllKeys(); q.onsuccess = () => done(q.result); }); d.close(); return [{ hash, height }, names.filter((x) => x.includes('/node/block/'))]; }, [TAB_DB, 'texts']); r.ok('the block that the page was told of last is on the disk already', kept.some((name) => name.includes(told.hash)), told); r.atMost('ms that a block takes with its way to the disk, 19 of 20', (await p.stats()).block.p95, BLOCK_MAX_MS);
    const other = me.units.find((u) => u.id !== g.unit).id, guard = { x: Math.round(me.units[0].x) + 0.25, z: Math.round(me.units[0].z) + 0.25 }, isGuard = (o) => o.by === me.id && o.entry === 'order' && o.input.order.type === 'guard';
    await p.page.evaluate(([id, at]) => window.__game.net.send({ order: { type: 'guard', ...at }, t: 'order', unitIds: [id] }), [other, guard]); r.ok('an order that the page shows as taken', await p.until((id) => window.__game.units.latest.units.get(id)?.order?.type === 'guard', other, EFFECT_MS));
    const was = await p.see(); p.expected = true; await p.page.evaluate((id) => window.__game.net.send({ order: { type: 'home' }, t: 'order', unitIds: [id] }), other); await p.page.reload({ timeout: 45000, waitUntil: 'load' }); const again = Date.now(); r.ok(`a reload is played again without a click within ${BACK_MS} ms`, await p.hasLand(BACK_MS)); m.reloadMs = Date.now() - again; p.expected = false;
    const is = await p.see(); r.equal('... the same World, player, plot and settlers', same(is), same(was)); r.equal('... the same key', (await inPage(p.page)).pub, first.pub); r.atLeast('... wood', is.stock.wood ?? 0, was.stock.wood ?? 0); r.atLeast('... height', is.height, was.height); r.ok('... and the World goes on', await p.until((h) => window.__game.chain.height > h, is.height, 15000)); lap('a reload');
    texts = await textsOf(p.page); x = await rerun(texts, pin); const orders = await ordersIn(x.node, (o) => o.by === me.id && o.entry === 'order'); r.equal('the blocks it keeps, across the reload, run again in Node: any refused', x.refused, false); r.ok('... they hold the first order still, in the same block', orders.some((o) => mine(o) && o.seq === order?.seq && o.height === order.height && o.signed), orders.map(({ height, seq }) => [height, seq])); r.ok('... and the one shown as taken just before the reload, signed', orders.some((o) => isGuard(o) && o.signed && o.done));
    m.unanswered = orders.filter((o) => o.input.order.type === 'home').length; r.atMost('... and the one sent in the very moment of it, which may be lost, times', m.unanswered, 1);

    // ---------------------------------------------------------------- what the browser keeps
    const secret = await privateKeyHex(p.page), where = await p.page.evaluate(async () => ({ databases: (await indexedDB.databases()).map((d) => d.name).sort(), local: JSON.stringify({ ...localStorage }) })); r.equal('databases in this browser: the key\'s, and the World\'s', where.databases, ['erafaber', TAB_DB].sort()); r.equal('... none of the old World\'s', where.databases.filter((d) => OLD_DATABASES.includes(d)), []);
    r.ok('the private key could be read for the check', /^[0-9a-f]{64,}$/.test(secret ?? '')); r.equal('... and what else holds it: texts of the World, localStorage', [texts.filter(([, t]) => secret && String(t).includes(secret.slice(-64))).map(([n]) => n), secret !== null && where.local.includes(secret.slice(-64))], [[], false]);

    // ---------------------------------------------------------------- a second tab
    const q = Object.assign(new Person(), { all, browser: p.browser, context: p.context, name: 'second tab', origins: p.origins, url: p.url }), asks = []; await q.open(); q.page.on('dialog', (d) => { asks.push(d.type()); d.accept().catch(() => {}); }); r.ok('a second tab says that the land is open in another', await q.shows('single-host', 8000)); await shot(q, 'second-tab'); r.equal('... and is not in game while the first plays', await q.page.evaluate(() => window.__game.me.id ?? null), null);
    const height = await p.height(); r.ok('... the first goes on', await p.until((h) => window.__game.chain.height > h, height, 6000)); const before = await p.see(); await listen(p); p.expected = true; await p.close(); const closed = Date.now(), took = await q.hasLand(TAKEOVER_MS); m.takeoverMs = Date.now() - closed; p.page = null; r.ok(`the first closed, the second plays within ${TAKEOVER_MS / 1000} s`, took, m.takeoverMs); if (!took) return r.result();
    r.equal('single-host then', await q.count('single-host'), 0); const over = await q.see(); r.equal('the same land', same(over), same(before)); r.atLeast('its height', over.height, before.height); lap('a second tab');

    // ---------------------------------------------------------------- the key's whole way
    await visible(q.page, 'btn-account').click(); r.ok('btn-account opens the account panel', await q.shows('account-panel', 3000) && await q.shows('panel', 3000)); const [file] = await Promise.all([q.page.waitForEvent('download'), visible(q.page, 'export-key').first().click()]), saved = path.join(tmp, 'sol.key'); await file.saveAs(saved); const says2 = JSON.parse(fs.readFileSync(saved, 'utf8'));
    r.equal('export-key saves the key file of this land', [file.suggestedFilename(), says2.publicKey], ['erafaber-identity.json', me.id]); r.ok('... and the page knows that it is saved', await q.until(() => window.__game.account.exported === true, null, 3000)); await q.page.keyboard.press('Escape'); r.ok('Escape closes the account panel', await wait(async () => await q.count('account-panel') === 0, 3000)); r.equal('key-warning once the key is saved', await q.count('key-warning'), 0);
    await visible(q.page, 'btn-account').click(); await visible(q.page, 'forget-key').click(); r.ok('forget-key asks first', await q.shows('confirm-ok', 3000)); q.expected = true; await Promise.all([q.page.waitForEvent('load', { timeout: 45000 }), visible(q.page, 'confirm-ok').click()]); r.ok('the key forgotten: the join screen', await q.shows('start-local-world', 20000)); q.expected = false; r.equal('... not in game', (await inPage(q.page)).plot, null);
    const gone = await q.page.evaluate(async () => (await import('/identity.js')).storedPublicKey()); r.equal('... no key in this browser, and none that can be read', [gone, (await privateKeyHex(q.page)) === null], [null, true]);
    const [chooser] = await Promise.all([q.page.waitForEvent('filechooser'), visible(q.page, 'import-key').first().click()]); await chooser.setFiles(saved); r.ok('import-key on the join screen brings it back', await q.until(async (pub) => (await (await import('/identity.js')).storedPublicKey()) === pub, me.id, 5000)); fs.rmSync(saved);
    await visible(q.page, 'start-local-world').click(); r.ok(`in game with it within ${BACK_MS} ms`, await q.hasLand(BACK_MS)); const last = await q.see(); r.equal('... the same land', same(last), same(over)); r.atLeast('... wood', last.stock.wood ?? 0, over.stock.wood ?? 0); r.equal('... key-warning: a key from a file is a saved one', await q.count('key-warning'), 0); await shot(q, 'key-back');
    r.ok('nothing waits after a while', await q.until(() => window.__game.local.waiting === false, null, 25000)); q.expected = true; await Promise.all([q.page.waitForEvent('load', { timeout: 45000 }), q.page.evaluate(() => { setTimeout(() => location.reload(), 0); })]); r.ok('... and a reload then plays on', await q.hasLand(BACK_MS)); q.expected = false; r.equal('questions before leaving in this tab: none for the key forgotten, none while nothing waits', asks, []); await listen(q); r.equal('what went wrong inside the page', (await q.stats()).wrong, null); await q.close(); lap('the key');
  } catch (e) { r.ok('played to its end', false, String(e?.stack || e).split('\n').slice(0, 4).join(' | ')); } finally { await p?.gone(); await h.stop(); fs.rmSync(tmp, { force: true, maxRetries: 5, recursive: true, retryDelay: 200 }); lap('total'); }
  r.equal('warnings and bad news on the page in all that', news, []); r.equal('console errors, page errors and failed requests', all.problems.slice(0, 10), []); r.equal('what the page\'s policy forbade', all.csp, []); r.equal('requests and sockets to anywhere but the site', all.outside.slice(0, 5), []);
  r.equal('sockets of its workers to anything but the site\'s relay', all.sockets.filter(([, to]) => to !== h.url.replace('http', 'ws') + 'relay'), []); r.atLeast('... and to it', all.sockets.length, 1); r.equal('ports of the AI helper that the page tried, though "Link my AI" was not clicked', ports, []);
  return r.result();
}
