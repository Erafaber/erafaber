// (chain-site) The site as it is built, on the two hosts it has (delivery "chain-site", blockchain/CONTRACT.md row 12c6b: scripts/build-site.mjs, blockchain/tab/site.mjs, scripts/dev-host.mjs, cloud/, helper/, client/old-world.js): the command behind
// `npm start`, and the Worker of cloud/wrangler.jsonc on Cloudflare's local engine, each with a World for tests of its own, both played at the same time.
//   THE BUILD (without a browser): refused where no World is founded, and for a World for tests without --test, in words; the same bytes twice, and the same that npm start serves
//   EACH HOST (without a browser): every file with the bytes of the build, its type and the headers that _headers says; the page may reach its own origin and the helper's ports alone; none of the old game's files, nor what the host keeps for itself
//   IN CHROMIUM, on each: two profiles get a land each; one builds by a click and the other sees it; chat both ways; the real helper linked by the code on the screen lists the 23 tools and builds a part; a reload keeps the land; the host stopped and started: the
//     same World, and both pages go on without a reload. No console error, nothing asked of anywhere but the page's origin and the helper's ports
//   WHO WAS THERE BEFORE: a profile that founded and played the old World on the old site, at the very address where npm start then serves the new one: told once, nothing deleted before the button, the key and the player the same
//   IN FIREFOX, on each: the page says which browsers it opens in, and makes nothing
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TOOLS } from '../../../blockchain/game/game-rules.js';
import { SOLO } from '../../../client/old-world.js';
import { Report, engineOn, sleep } from '../lib/check.mjs';
import { RANGE, impostor, privateKeyHex, scanSettled, spawnHelper, waitRangeFree } from '../lib/ai-helper.mjs';
import { chromiumPath, closePanel, isVisible, placeStation, serveSite, visible } from '../lib/chain-tab-browser.mjs';
import { NOT_THERE, builds, devHost, given, kept, pinOf, policyOf, served, workerHost } from '../lib/chain-site-lib.mjs';
import { Person, command, files, freePort } from '../lib/chain-world-lib.mjs';

export const name = 'chain-site';
export const description = 'The site as it is built (blockchain, row 12c6b), served by npm start\'s command and by the Worker on its local engine: every file and header, nothing of the old game; two profiles in Chromium with a land each, orders, chat, the AI helper, a reload, the host stopped and started; who was in the old World told once; Firefox told which browser; the builds that are refused';

// thresholds
const FIRST_MS = 60000;       // from the click to a land, alone in a new World (as chain-world)
const LAND_MS = 40000;        // ... for who comes when another is there
const SEEN_MS = 3000;         // an order or a line of one page is in the other's (the contract of row 12c5b)
const EFFECT_MS = 6000;       // a click's effect in its own page
const BACK_MS = 20000;        // from the reload to the land
const AWAY_MS = 30000;        // the host is gone: every page says so
const AGAIN_MS = 60000;       // it is there again: every page plays on
const TOLD_MS = 5000;         // the notice of the old World, from when the page runs
const TOOLS_N = 23;           // the game's tools; `pair` is the helper's own beside them

const part = (z) => ({ parts: [{ material: 'wood', shape: 'box', sx: 0.2, sy: 0.2, sz: 0.2, x: 8, y: 0, z }] });
/** The land without what goes on by itself (stock, units, height). */
const whole = ({ genesis, id, parts, plotId, stations }) => ({ genesis, id, parts, plotId, stations });
const lists = () => ({ csp: [], outside: [], problems: [], sockets: [] });

/** What two people do on one host, in a Chromium each. helper: the one that this host's player links. beforeStop: what must have ended before the host is stopped. third: who else plays there: {go(): may leave now, gone: a promise}. */
async function play(r, h, { beforeStop, helper, shot, third = null, tmp }) {
  const m = { ms: {} }, all = lists(), people = [], P = (t) => `${h.label}: ${t}`; let from = Date.now(); const lap = (k) => { m.ms[k] = Date.now() - from; from = Date.now(); }; r.metric(h.label, m);
  try {
    const [A, B] = await Promise.all(['Ana', 'Bea'].map((name) => Person.make({ all, dir: path.join(tmp, `${h.label}-${name}`.replace(/\W/g, '')), name, origins: [h.url], url: h.url }).then((p) => { people.push(p); return p; }))), two = [A, B];
    const facts = (p) => p.page.evaluate(() => [window.__said, window.__game.local?.info]), well = async (ms) => (await Promise.all(two.map((p) => p.until(() => { const s = window.__game.local.info.shared; return !!window.__game.land && s?.away === '' && !s.elsewhere && s.coming === '' && s.others >= 1; }, null, ms)))).every(Boolean);
    /** Until the pages have the same block at the last height that both were told of. */
    const one = async (ms) => { const till = Date.now() + ms; for (;;) { const [a, b] = await Promise.all(two.map((p) => p.heads())), h = Object.keys(a).map(Number).filter((k) => b[k] !== undefined).sort((x, y) => x - y).at(-1); if (h > height && a[h] === b[h]) return true; if (Date.now() > till) return false; await sleep(250); } };
    /** An order that may be asked for again, as its answer says (a land that is still being prepared, a host just back): [its answer, when it was asked for last]. */
    const until = async (ask) => { let x, at; for (let i = 0; i < 40; i++) { at = Date.now(); x = await ask(); if (x.ok || x.isError === false) break; await sleep(300); } return [x, at]; };
    let height = 0; const parts = ([plot, n]) => window.__game.hud.plots.get(plot)?.parts.length === n;

    // two lands
    m.landMs = []; await Promise.all(two.map((p) => p.open()));
    for (const p of two) { await p.enter(p.name); const land = await p.hasLand(p === A ? FIRST_MS : LAND_MS); m.landMs.push(Date.now() - p.clicked); r.ok(P(`${p.name}: a land within ${p === A ? FIRST_MS : LAND_MS} ms`), land, await facts(p)); if (!land) throw new Error('no land for ' + p.name); p.land = (await p.see()).plotId; }
    r.ok(P('the two lands are two'), A.land !== B.land, [A.land, B.land]); r.equal(P('the World they are in is the one that was founded here'), [...new Set((await Promise.all(two.map((p) => p.see()))).map((s) => s.genesis))], [pinOf(h).genesis]); r.ok(P('each hears the other'), await well(40000), await Promise.all(two.map(facts)));
    // (the first of a World that nobody is in yet may each write its first blocks: it settles on those of one, and a land given in the others' is another then. Whose land is which is asked when all have one block)
    r.ok(P('... and they have one block'), await one(AGAIN_MS)); m.landsMoved = 0; for (const p of two) { const { plotId } = await p.see(); if (plotId !== p.land) m.landsMoved++; p.land = plotId; } r.ok(P('... in which each has a land of its own'), Number.isInteger(A.land) && Number.isInteger(B.land) && A.land !== B.land, [A.land, B.land]);
    // (she leaves only now: gone as the one player with a land, whoever has none waits more than a minute for his, as the page then says)
    if (third !== null) { third.go(); await third.gone; const now = Math.max(...await Promise.all(two.map((p) => p.height()))); r.ok(P('a third player leaves: the World goes on'), (await Promise.all(two.map((p) => p.until((n) => window.__game.chain.height >= n, now + 3, AGAIN_MS)))).every(Boolean), now); }
    r.equal(P('who was never in the old World is told nothing of it: notices'), (await Promise.all(two.map((p) => p.count('old-world')))).reduce((a, b) => a + b), 0); for (const p of two) if (await p.shows('key-warning', 500)) await visible(p.page, 'key-later').click(); lap('lands');

    // one builds, the other sees it; chat both ways
    await B.awaits('station', (plot) => window.__game.hud.plots.get(plot)?.stations.some((s) => s.type === 'campfire'), A.land); const [stood, said] = await placeStation(A.page, 'campfire', EFFECT_MS), at = await A.page.evaluate(() => window.__met?.at ?? NaN); await A.page.keyboard.press('Escape'); await closePanel(A.page);
    r.ok(P('Ana builds a campfire by a click'), stood, said); m.seenMs = await B.since('station', at, 2 * EFFECT_MS); r.atMost(P('... in Bea\'s page after ms'), m.seenMs ?? NaN, SEEN_MS); m.chatMs = [];
    for (const [p, q] of [[A, B], [B, A]]) {
      const line = `hello from ${p.name}`; await q.awaits('chat', ([name, line]) => window.__log.some((l) => l.k === 'event' && l.m.kind === 'chat' && l.m.name === name && l.m.text === line), [p.name, line]); await p.page.keyboard.press('Enter'); await p.shows('chat-input', 3000); await visible(p.page, 'chat-input').fill(line);
      const then = Date.now(); await p.page.keyboard.press('Enter'); const ms = await q.since('chat', then, EFFECT_MS); m.chatMs.push(ms); r.atMost(P(`what ${p.name} says is heard by ${q.name} after ms`), ms ?? NaN, SEEN_MS); r.ok(P('... and stands in the feed'), (await q.text('event-feed')).includes(line), await q.text('event-feed')); await p.page.keyboard.press('Escape');
    }
    await shot(B, `${h.label}-chat`); lap('orders and chat');

    // the player's AI
    await visible(B.page, 'btn-connect-ai').click(); await visible(B.page, 'ai-link-start').first().click(); r.ok(P('a pairing code on the screen'), await B.shows('ai-pair-code', 15000)); await scanSettled(B.page);
    const pair = await helper.call('pair', { code: (await visible(B.page, 'ai-pair-code').first().textContent()).trim() }); r.ok(P('the helper pairs with it'), !pair.isError, pair.text.slice(0, 200)); await closePanel(B.page);
    const names = ((await helper.rpc('tools/list')).result?.tools ?? []).map((t) => t.name); r.equal(P('the game\'s tools that it lists'), names.filter((n) => n !== 'pair').length, TOOLS_N); r.equal(P('... are those of the chain\'s table, and pair'), [...names].sort(), [...TOOLS.map((t) => t.name), 'pair'].sort());
    const land = await helper.call('get_land'); r.equal(P('get_land is Bea\'s'), land.json?.land?.plotId ?? land.json?.land?.id, B.land); await A.awaits('part', parts, [B.land, 1]); const [put, asked] = await until(() => helper.call('place_parts', part(8), 20000)); r.ok(P('the AI builds a part'), !put.isError, put.text.slice(0, 300));
    m.aiMs = await A.since('part', asked, 2 * EFFECT_MS); r.atMost(P('... in Ana\'s page after ms'), m.aiMs ?? NaN, EFFECT_MS); await shot(A, `${h.label}-built`); lap('the AI');

    // a reload
    const was = whole(await B.see()), again = Date.now(); r.equal(P('Bea\'s land before the reload: parts'), was.parts.length, 1); B.expected = true; await B.page.reload({ timeout: 45000, waitUntil: 'load' }); r.ok(P(`a reload: played again within ${BACK_MS} ms`), await B.hasLand(BACK_MS)); m.reloadMs = Date.now() - again; B.expected = false; r.equal(P('... the same land, and what was built'), whole(await B.see()), was); r.ok(P('... and the two hear each other'), await well(40000), await Promise.all(two.map(facts))); lap('a reload');

    // the host stopped and started
    await beforeStop; const lands = await Promise.all(two.map(async (p) => whole(await p.see()))), pin = pinOf(h); height = Math.max(...await Promise.all(two.map((p) => p.height()))); from = Date.now();
    for (const p of two) { p.expected = true; await p.page.evaluate(() => { window.__same = true; }); } await h.stop(); r.ok(P(`stopped: both pages say so within ${AWAY_MS} ms`), (await Promise.all(two.map((p) => p.shows('shared-away', AWAY_MS)))).every(Boolean), await Promise.all(two.map(facts))); await shot(A, `${h.label}-away`);
    await h.start(); const back = Date.now(); r.equal(P('started again: the World it has'), pinOf(h), pin); r.ok(P(`... both pages play on with each other within ${AGAIN_MS} ms`), await well(AGAIN_MS), await Promise.all(two.map(facts))); m.againMs = Date.now() - back; r.ok(P('... and its blocks go on'), (await Promise.all(two.map((p) => p.until((n) => window.__game.chain.height >= n, height + 4, AGAIN_MS)))).every(Boolean), [height, await A.height(), await B.height()]);
    for (const p of two) p.expected = false; r.equal(P('pages that were loaded anew'), (await Promise.all(two.map((p) => p.page.evaluate(() => window.__same ?? false)))).filter((x) => !x).length, 0); r.equal(P('the lands and what stands on them'), await Promise.all(two.map(async (p) => whole(await p.see()))), lands);
    await B.awaits('part', parts, [A.land, 1]); r.ok(P('... and they come to one block'), await one(AGAIN_MS)); m.oneMs = Date.now() - back; const [done, then] = await until(() => A.tool('place_parts', part(8))); r.ok(P('Ana builds again'), done.ok, done); m.afterMs = await B.since('part', then, 2 * EFFECT_MS); r.atMost(P('... in Bea\'s page after ms'), m.afterMs ?? NaN, EFFECT_MS); lap('stopped and started');
    r.equal(P('what went wrong inside the pages'), await Promise.all(two.map(async (p) => (await p.stats()).wrong)), [null, null]); await Promise.all(two.map((p) => p.close()));
  } catch (e) { r.ok(P('played to its end'), false, String(e?.stack || e).split('\n').slice(0, 4).join(' | ')); for (const p of people) await shot(p, `${h.label}-broken-${p.name}`); } finally { third?.go(); await Promise.all(people.map((p) => p.gone())); }
  quiet(r, P, all, h, ['Ana', 'Bea']);
}
/** Nothing went wrong in the pages, and they spoke to nobody else. */
function quiet(r, P, all, h, names) {
  r.equal(P('console errors, page errors and failed requests'), all.problems.slice(0, 10), []); r.equal(P('what the page\'s policy forbade'), all.csp, []); r.equal(P('requests and sockets to anywhere but the page\'s origin and the helper\'s ports'), all.outside.slice(0, 5), []);
  const own = h.url.replace('http', 'ws') + 'relay'; r.equal(P('sockets of the workers to anything but its relay'), all.sockets.filter(([, to]) => to !== own), []); r.equal(P('players whose socket to it was not seen'), names.filter((n) => !all.sockets.some(([who, to]) => who === n && to === own)), []);
}

/** The player that the browser's key is: its public half, 64 hex digits. */
const playerOf = (page) => page.evaluate(() => new Promise((done) => { const q = indexedDB.open('erafaber'); q.onerror = () => done(null); q.onsuccess = () => { const db = q.result, g = db.transaction('identity').objectStore('identity').get('pair'); g.onerror = () => done(null); g.onsuccess = () => { db.close(); done(g.result?.pub ?? null); }; }; }));
const digest = async (page) => { const hex = await privateKeyHex(page); return hex === null ? null : crypto.createHash('sha256').update(hex).digest('hex'); };
/** The old site at the address where the new one will be: Olga founds the old World there and plays. → what her browser holds then */
async function before(r, { dir, olga, port }) {
  const all = lists(), { child } = await serveSite(dir, port, ['--relay']); olga.all = all;
  try {
    const page = await olga.open(); await isVisible(page, 'start-local-world', 20000); await olga.enter('Olga'); await visible(page, 'world-found').first().click({ timeout: 40000 }); await visible(page, 'confirm-ok').first().click({ timeout: 5000 }); r.ok('the old site: Olga founds the old World and plays', await olga.hasLand(20000), await page.evaluate(() => window.__game.world?.info ?? null)); const id = await playerOf(page);
    // (a solo world of before the old World, which that site keeps and no longer makes)
    await page.evaluate(() => new Promise((done, fail) => { localStorage.setItem('erafaber.localWorld', 'solo'); const q = indexedDB.open('erafaber-worlds', 1); q.onupgradeneeded = () => q.result.createObjectStore('saves').put('a solo world', 'solo'); q.onsuccess = () => { q.result.close(); done(); }; q.onerror = () => fail(q.error); }));
    const key = await digest(page); await olga.close(); const p = await olga.context.newPage(); await p.goto(olga.url + 'LICENSE.none').catch(() => {}); const had = await kept(p); await p.close(); return { had, id, key };
  } finally { olga.page = null; await new Promise((done) => { child.once('exit', done); child.kill(); }); }
}
/** The same browser at the same address, where the new site is now. */
async function after(r, { h, olga, shot, stay, was }) {
  const P = (t) => `who was there before: ${t}`, all = olga.all = lists(), old = Object.keys(was.had.databases).filter((n) => n !== 'erafaber'), flags = ['erafaber.localWorld', 'erafaber.worldJoined'], pick = (x) => Object.fromEntries(old.map((n) => [n, x.databases[n] ?? null]));
  r.equal(P('the old World\'s databases in the browser'), [...old].sort(), ['erafaber-world', 'erafaber-worlds']); r.ok(P('... with something in them, its flags and a key'), Object.values(was.had.databases['erafaber-world'] ?? {}).some((n) => n > 0) && flags.every((k) => was.had.flags[k]) && was.key !== null, was.had);
  try {
    let page = await olga.open(); r.ok(P(`told within ${TOLD_MS} ms`), await olga.shows('old-world', TOLD_MS)); const words = await olga.text('old-world-text');
    r.ok(P('... in one plain sentence: a new World from zero, the same key, the old land not carried over'), [/new World/i, /from zero/i, /key is the same/i, /old land is not carried over/i].every((x) => x.test(words)) && words.replace(SOLO, '').trim().split(/[.!?](?:\s|$)/).filter(Boolean).length === 1, words); r.ok(P('... and that a solo world is there too, which the button deletes with it'), words.includes(SOLO.trim()), words); await shot(olga, 'told');
    r.equal(P('nothing deleted'), pick(await kept(page)), pick(was.had)); await visible(page, 'old-world-close').click(); r.equal(P('closed by its button: notices'), await olga.count('old-world'), 0);
    const reload = async () => { olga.expected = true; await page.reload({ timeout: 45000, waitUntil: 'load' }); await olga.until(() => !!window.__game, null, 45000); olga.expected = false; await isVisible(page, 'start-local-world', 20000); };
    await reload(); r.ok(P('told once: not again after a reload'), !await olga.shows('old-world', 1500)); const closed = await kept(page); r.equal(P('closing it deletes nothing'), [pick(closed), flags.map((k) => closed.flags[k])], [pick(was.had), flags.map((k) => was.had.flags[k])]); r.ok(P('... and the key is the same'), await digest(page) === was.key);
    // as the browser was before it was told: the other button
    await page.evaluate((flags) => { localStorage.clear(); for (const [k, v] of Object.entries(flags)) localStorage.setItem(k, v); }, was.had.flags); await reload(); r.ok(P('told again where it was not closed'), await olga.shows('old-world', TOLD_MS)); await visible(page, 'old-world-delete').click();
    r.ok(P('the other button deletes the old World from the browser'), await olga.until(async (old) => !(await indexedDB.databases()).some((d) => old.includes(d.name)), old, EFFECT_MS), (await kept(page)).databases); r.ok(P('... and says so'), await olga.until(() => /deleted/i.test(document.querySelector('[data-testid="old-world-text"]').textContent) && /key is untouched/i.test(document.querySelector('[data-testid="old-world-text"]').textContent), null, EFFECT_MS), await olga.text('old-world-text')); await shot(olga, 'deleted');
    const now = await kept(page); r.equal(P('... its flags'), flags.filter((k) => now.flags[k] !== undefined), []); r.ok(P('... and not the key'), await digest(page) === was.key);
    await visible(page, 'old-world-close').click(); await olga.enter('Olga'); r.ok(P(`a land in the new World within ${FIRST_MS} ms`), await olga.hasLand(FIRST_MS), await page.evaluate(() => window.__said)); const s = await olga.see(); r.ok(P('... as the player of the key she had in the old one, in this World'), /^[0-9a-f]{64}$/.test(was.id ?? '') && s.id === was.id && s.genesis === pinOf(h).genesis, [s.id, was.id, s.genesis]); await stay; await olga.close();
  } catch (e) { r.ok(P('played to its end'), false, String(e?.stack || e).split('\n').slice(0, 4).join(' | ')); await shot(olga, 'told-broken'); }
  quiet(r, P, all, h, ['Olga']);
}

/** Firefox at the hosts: what the page says, and that it does nothing. */
async function firefox(r, hosts, shots) {
  const { firefox } = await import('playwright-core'); const browser = await firefox.launch({ headless: true });
  try {
    for (const h of hosts) {
      const P = (t) => `Firefox, ${h.label}: ${t}`, page = await (await browser.newContext({ viewport: { height: 860, width: 1400 } })).newPage(), wrong = [], outside = [], sockets = [], own = (u) => { if (/^(https?|wss?):/.test(u) && new URL(u).host !== new URL(h.url).host) outside.push(u); };
      page.on('console', (e) => { if (e.type() === 'error') wrong.push(e.text()); }); page.on('pageerror', (e) => wrong.push(e.message)); page.on('request', (q) => own(q.url())); page.on('websocket', (s) => { sockets.push(s.url()); own(s.url()); }); await page.goto(h.url, { waitUntil: 'load' });
      r.ok(P('the page says that it needs another browser'), await isVisible(page, 'needs-browser', 20000)); const words = await visible(page, 'needs-browser').textContent().catch(() => ''); r.ok(P('... and which'), ['Chrome', 'Edge', 'Brave', 'Opera'].every((b) => words.includes(b)), words); r.equal(P('ways to enter all the same'), await visible(page, 'start-local-world').count() + await visible(page, 'join-name').count(), 0);
      r.equal(P('databases made, sockets opened'), [await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).filter((n) => n !== 'erafaber')), sockets], [[], []]); r.equal(P('errors'), wrong, []); r.equal(P('requests to elsewhere'), outside, []); await page.screenshot({ path: path.join(shots, `firefox-${h.label.replace(/\W/g, '')}.png`) }).catch(() => {}); await page.close();
    }
  } finally { await browser.close(); }
}

export async function run(ctx) {
  const r = new Report(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-chain-site-')), shots = path.join(ctx.outDir || tmp, 'chain-site'), port = await freePort(), dev = devHost(path.join(tmp, 'dev'), port), worker = workerHost(path.join(tmp, 'worker')), hosts = [dev, worker], T0 = Date.now(), ms = r.metric('ms', {});
  const played = ctx.browser !== false && engineOn('chromium'), old = path.join(tmp, 'old'), helpers = [], fakes = []; let n = 0, olga = null, was = null;
  const shot = async (p, label) => { if (p?.page) { await Promise.race([p.page.evaluate(() => window.__drawScene?.()).catch(() => {}), sleep(3000)]); await p.page.screenshot({ path: path.join(shots, `${String(++n).padStart(2, '0')}-${label.replace(/\W+/g, '-')}.png`) }).catch(() => {}); } };
  fs.mkdirSync(shots, { recursive: true });
  try {
    const made = await command('scripts/build-site.mjs', '--old', '--out', old, '--dev-founding'); r.equal('the old site is built, by its name', made.code, 0);
    // the old site first, at the address that npm start takes after it; the Worker starts beside it
    const second = worker.start(); second.catch(() => {});
    if (played) { r.metric('chromium', chromiumPath()); olga = await Person.make({ all: lists(), dir: path.join(tmp, 'olga'), name: 'Olga', origins: [dev.url], url: dev.url }); was = await before(r, { dir: old, olga, port }); }
    await dev.start(); await second; ms.started = Date.now() - T0; r.ok('npm start\'s command founds a World and says where to play', /is founded \(for tests\)/.test(dev.said) && dev.said.includes(dev.url), dev.said);

    const now = new Set(files(dev.site)), gone = files(old).filter((f) => !now.has(f)).map((f) => '/' + f); r.atLeast('files of the old site that the new one does not have', gone.length, 20); r.metric('oldFiles', gone.length);
    await Promise.all([builds(r, { dev, tmp }), ...hosts.map(async (h) => {
      const P = (t) => `${h.label}: ${t}`, s = await served(h), policy = await policyOf(h); r.metric(`${h.label} files`, s.kinds); r.equal(P('files whose bytes, type or headers are not those of the build'), s.bad.slice(0, 10), []); r.equal(P('kinds of files seen'), Object.keys(s.kinds).sort(), ['.css', '.html', '.js', '.json']); r.atLeast(P('rules in _headers'), s.rules, 1);
      r.equal(P('what the page may reach'), policy['connect-src'], ["'self'", 'ws://127.0.0.1:*', 'ws://localhost:*']); r.ok(P('no code from text or from elsewhere'), policy['script-src']?.every((x) => x === "'self'" || /^'sha256-/.test(x)) && policy['worker-src']?.join() === "'self'" && policy['object-src']?.join() === "'none'", policy);
      r.equal(P('files of the old game that are served'), await given(h, gone), []); r.equal(P('... and of what the host keeps for itself, or the old server answered'), await given(h, NOT_THERE), []);
    })]); ms.asked = Date.now() - T0;

    const told = ctx.browser !== false && engineOn('firefox') ? firefox(r, hosts, shots).catch((e) => { r.ok('Firefox: looked at to its end', false, String(e?.message || e)); }) : null;
    if (played) {
      const free = await waitRangeFree(10000); r.equal('ports of the helper that others hold', free.busy, []); for (const h of hosts) { const x = spawnHelper(h.label); helpers.push(x); await x.ready; await x.rpc('initialize', { capabilities: {}, clientInfo: { name: `Verify AI ${h.label}`, version: '1' }, protocolVersion: '2025-11-25' }); x.notify('notifications/initialized'); }
      for (const p of RANGE) if (!helpers.some((x) => x.port === p)) { const f = await impostor(p); if (f.wss) fakes.push(f.wss); }
      let go; const stay = new Promise((done) => { go = done; }), before = after(r, { h: dev, olga, shot, stay, was }); await Promise.all([before, ...hosts.map((h, i) => play(r, h, { beforeStop: told, helper: helpers[i], shot, third: h === dev ? { go, gone: before } : null, tmp }))]);
    }
    await told;
    if (!played) for (const h of hosts) { const pin = pinOf(h); await h.stop(); await h.start(); r.equal(`${h.label}: stopped and started again: the World it has`, pinOf(h), pin); }
  } finally {
    ms.total = Date.now() - T0; await olga?.gone(); for (const x of helpers) await x.stop(); for (const w of fakes) { for (const c of w.clients) c.terminate(); w.close(); } for (const h of hosts) await h.stop().catch(() => {}); fs.rmSync(tmp, { force: true, maxRetries: 5, recursive: true, retryDelay: 200 });
  }
  return r.result();
}
