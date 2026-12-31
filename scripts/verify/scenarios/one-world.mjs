// (one-world) Several people in the one World, on what is published: the site as it is built, from the Worker on Cloudflare's local engine, each player in a Chromium, with a key and at an address of his own (../lib/people-lib.mjs). A node outside every browser runs each block
// itself: what a page shows is held against what that node computed, and an order against the block that holds it.
//   1. Ana comes before the relay has its first copy: her page says that it waits and founds nothing; the copy is brought, and she has a land without a reload. Bea and Cy come: they are told in plain words how far they have got; three lands
//   2. Bea sends a settler walking by a click: seen in every page, drawn smoothly in another's, in a block signed by her key
//   3. two give orders without a pause while the page of whoever writes the blocks is closed: another writes on, and each order is in one block, once
//   4. a reload goes on from what the browser kept
//   5. who was away while the World went on, and comes back to somebody who has the blocks he missed: he runs them, and is told how far he is
//   6. all are gone, and one comes back whose blocks nobody there can give him any more: he goes on from the relay's last copy, is told so, and finds what was done without him
//   and in all of it: no word of the machinery in anything that a page said to its player, no error, no connection but to its own origin
// What a page is told that does not fit the World, a key in two places, the relay away, strangers, chat and trade: `chain-world`. Files, headers and builds: `chain-site`.
// Without a browser: two of the page's own nodes in Node take a land each through the same Worker, and one sees what the other does.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { KEEPERS, LIVE } from '../../../blockchain/src/limits.js';
import { worldData } from '../../../blockchain/tab/data.mjs';
import { LivePage } from '../../../blockchain/test/shared-live.js';
import { Report, engineOn, sleep } from '../lib/check.mjs';
import { met, pickUnit, putOff, straightWay, visible } from '../lib/chain-tab-browser.mjs';
import { MACHINERY, Outside, drawn, kept, until, whole, worker } from '../lib/people-lib.mjs';

export const name = 'one-world';
export const description = 'Several people in the one World on the Worker\'s local engine (Chromium, a browser each): a newcomer before and after the first copy, told in plain words; lands; orders of one seen by the others and in the chain signed by his key; one block and state on all; the writer\'s page closed; a reload from what the browser kept; who comes back within the kept blocks, and past them';

// thresholds
const WAITS_MS = 20000;       // a page whose World has no copy yet says so
const FIRST_MS = 60000;       // from the first copy to a land for who is alone (as chain-world)
const LAND_MS = 40000;        // from the click to a land for who comes to others
const SEEN_MS = 3000;         // an order of one page is on the others (blockchain/CONTRACT.md, row 12c5b)
const NEXT_MS = 1000 * (KEEPERS.silence + 2) + 3000;   // from the writer's page closed to a block of another: the silence, a second a place, and a loaded machine
const BACK_MS = 30000;        // from opening the page again to the land
const COPY_MS = 60000;        // ... when the blocks between have to be given up first
const ONE_MS = 15000;         // the pages come to one block
const ORDERS = 12, PAUSE = 400;   // orders of each of the two while the writer changes; ms between them
const AWAY = LIVE.page + 64;   // blocks that the World goes on by, at least, without the one who comes back to them: when the first answer has run he is still more than 60 behind, as long as a page shows how far it is (blockchain/tab/shared.js `#look`, once a second), and waits for the next
const THIN = { after: 14000, late: 900 };   // his line then: characters from the relay after which each piece is ms on its way, each way
const FRAMES = 10, SHARE = 0.7, JUMP_S = 1 / 3;  // places at which a walking unit is drawn in the best second, at least; of the frames drawn on its way, those in which it is farther, at least; seconds of its way in one frame, at most, beside the frame's own time

/** What three people do in Chromium. */
async function play(r, h, { shots, tmp }) {
  const m = r.metric('ms', {}), all = { csp: [], outside: [], problems: [], sockets: [] }, people = []; let from = Date.now(), n = 0, node = null; const lap = (k) => { m[k] = Date.now() - from; from = Date.now(); };
  const shot = async (p, label) => { if (p?.page) { await Promise.race([p.page.evaluate(() => window.__drawScene?.()).catch(() => {}), sleep(3000)]); await p.page.screenshot({ path: path.join(shots, `${String(++n).padStart(2, '0')}-${label}.png`) }).catch(() => {}); } };
  const said = (p, id, since = 0) => p.words.slice(since).filter(([k]) => k === id).map(([, text]) => text), info = (p) => p.page.evaluate(() => window.__game.local.info.shared);
  /** All these pages and the node outside have the same block at a height all were told of, `least` or higher. */
  const one = async (what, list, least) => { let seen; const ok = await until(async () => { const logs = await Promise.all(list.map((p) => p.heads())), top = Object.keys(logs[0]).map(Number).filter((k) => k >= least && node.blocks.has(k) && logs.every((l) => l[k] !== undefined)).at(-1); seen = [top, ...logs.map((l) => l[top]), node.blocks.get(top)?.hash]; return top !== undefined && new Set(seen.slice(1)).size === 1; }, ONE_MS); r.ok(`${what}: the pages have one block and state, the one that the node outside computed itself`, ok, seen); };
  const open = async (p) => { const since = p.words.length, at = Date.now(); await p.open(); return { at, since }; };
  try {
    // ---------------------------------------------------------------- 1. they come
    const [A, B, C] = await Promise.all(['Ana', 'Bea', 'Cy'].map((name) => h.person({ all, name, tmp }).then((p) => { people.push(p); return p; }))), three = [A, B, C]; await Promise.all(three.map((p) => p.open()));
    node = await new Outside().open(h); await A.enter('Ana'); r.ok(`before the relay has a copy of the World, the page says within ${WAITS_MS} ms that it waits`, await A.until(() => /Nothing of this World is kept yet.*waits/.test(document.querySelector('[data-testid="login-message"]').textContent), null, WAITS_MS), await A.text('login-message'));
    { const s = await A.stats(); r.equal('... and founds nothing: its height, its land, a copy that the relay has', [s.height, await A.page.evaluate(() => window.__game.me.plotId), s.copy], [0, null, null]); } await shot(A, 'waits');
    await A.page.evaluate(() => { window.__same = true; }); await h.bring(); const brought = Date.now(); const first = await A.hasLand(FIRST_MS); m.first = Date.now() - brought; r.ok(`the first copy brought, she has a land within ${FIRST_MS} ms`, first, await info(A)); if (!first) throw new Error('no land for Ana'); r.ok('... without a reload', await A.page.evaluate(() => window.__same === true)); lap('first');
    for (const p of [B, C]) await p.enter(p.name); for (const p of [B, C]) { const land = await p.hasLand(LAND_MS); r.ok(`${p.name}: a land within ${LAND_MS} ms of the click`, land, await info(p)); if (!land) throw new Error('no land for ' + p.name); }
    for (const p of three) { p.me = await p.see(); if (await p.shows('key-warning', 300)) await visible(p.page, 'key-later').click(); }
    r.equal('the World that they are in is the one that the site pins', [...new Set(three.map((p) => p.me.genesis))], [h.pin.genesis]); r.equal('lands of three, keys of three', [new Set(three.map((p) => p.me.plotId)).size, new Set(three.map((p) => p.me.id)).size], [3, 3]);
    const mine = three.map((p) => [p.me.id, p.me.plotId]).sort(), owned = (p) => p.page.evaluate(() => [...window.__game.hud.plots.values()].filter((q) => q.ownerId).map((q) => [q.ownerId, q.id]).sort());
    for (const p of three) r.ok(`${p.name} sees three lands taken, each by its player`, await until(async () => JSON.stringify(await owned(p)) === JSON.stringify(mine), ONE_MS), await owned(p));
    r.ok('the node outside has the World with them', await until(() => node.live && three.every((p) => node.land(p.me.id) !== null), LAND_MS), node.info); r.equal('... and by its own reckoning each plot is the one that his page shows', three.map((p) => node.land(p.me.id)?.plot), three.map((p) => p.me.plotId));
    const claims = await Promise.all(three.map((p) => node.orders(p.me.id, 0, ['claim']))); r.ok('claims in the blocks, of each of the three, signed by his key, and none names a plot', claims.every((c) => c.length > 0 && c.every((o) => o.signed && !/plot/.test(o.input))), claims.map((c) => c.map((o) => [o.height, o.signed, o.input])));
    for (const p of [B, C]) { const w = p.words.filter(([id]) => /^(login-error|tab-watching|toasts)$/.test(id)).map(([id, text]) => `${id}: ${text}`), at = [/^login-error: (Looking for the World|The World is)/, /^tab-watching: You are watching the World/, /^toasts: (.*\n)*Welcome! This is your land/].map((x) => w.findIndex((t) => x.test(t))); r.ok(`${p.name} was told how far he had got, then that he watches while his plot is drawn, then that the land is his`, at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1])), w.slice(0, 12)); }
    await one('three there', three, 0); await shot(C, 'three'); lap('lands');

    // ---------------------------------------------------------------- 2. an order of one
    let unit = null; const height = node.height; let at = null; await B.page.keyboard.press('Escape');
    // (a click that meets something else, a dog that came by, gives no order: she clicks again; one that met the ground and gave none is not made again, but when the page says that her land is still being prepared)
    for (let i = 0; i < 6 && at === null; i++) {
      unit = B.me.units[i % B.me.units.length].id; const picked = await pickUnit(B.page, unit); let way = null; for (const far of [7, 5, 4, 3]) way ??= await straightWay(B.page, unit, far); if (!picked || way === null) { r.metric('no-walk', [picked, way]); await shot(B, 'no-walk'); continue; }
      for (const p of three) await p.awaits('walk', (id) => window.__game.units.latest.units.get(id)?.order?.type === 'move', unit); await B.page.mouse.click(way.sx, way.sy, { button: 'right' }); const click = await met(B.page); if (await B.since('walk', click.at, 2 * SEEN_MS) !== null) at = click.at; else { r.metric('no-walk', click); await shot(B, 'no-walk'); if (click.meant?.kind === 'ground' && !await putOff(B.page, click)) break; }
    }
    r.ok('Bea picks a settler by a click, and sends it away by another', at !== null, await info(B));
    if (at !== null) {
      const seen = await Promise.all(three.map((p) => p.since('walk', at, 3 * SEEN_MS))); r.atMost('her order to walk is on the unit in every page after ms', Math.max(...seen.map((x) => x ?? Infinity)), SEEN_MS); m.seen = seen;
      const path = await drawn(C.page, unit, 5000), step = path.slice(1).map(([t, x, z], i) => [t, t - path[i][0], Math.hypot(x - path[i][1], z - path[i][2])]), moving = step.filter(([, , d]) => d > 1e-3), long = moving.reduce((s, [, , d]) => s + d, 0), pace = long / (((moving.at(-1)?.[0] ?? 0) - (moving[0]?.[0] ?? 0)) / 1000), most = Math.max(0, ...moving.map(([t]) => moving.filter(([u]) => u >= t && u < t + 1000).length));
      r.metric('drawn', { frames: path.length, long, most, pace }); r.atLeast('Cy\'s page draws her settler on its way: how far', long, 0.5); r.atLeast('... places in the best second', most, FRAMES); const way = step.filter(([t]) => t >= moving[0]?.[0] && t <= moving.at(-1)[0]).length; r.atLeast('... of the frames on its way, those in which it is farther than in the one before', moving.length / way, SHARE); r.equal('... frames in which it jumped ahead', moving.filter(([, dt, d]) => d > pace * (dt / 1000 + JUMP_S)), []);
      const inside = await until(async () => { const l = await node.orders(B.me.id, height, ['order']); return l.length > 0 && l; }, ONE_MS); r.equal('the order is in the chain: orders of hers since, for that unit, signed by her key', (inside || []).map((o) => [o.input.includes(unit), o.signed]), [[true, true]]);
    }
    await one('after an order', three, height); lap('order');

    // ---------------------------------------------------------------- 3. the page of the one who writes is closed, while the others give orders
    await until(() => node.left >= 12 && node.left <= KEEPERS.term - 3, 20000); const W = three.find((p) => p.me.id === node.writer); r.ok('one of the three writes the blocks', W !== undefined, node.info); if (W === undefined) throw new Error('nobody writes');
    const [P, Q] = three.filter((p) => p !== W), start = node.height, asked = new Map(), told = []; r.metric('writer', W.name);
    /** Orders to walk, each to a place no other order names. */
    const orders = async (p) => { const list = []; asked.set(p, list); const { units } = await p.see(), u = units[1]; for (let i = 0; i < ORDERS; i++) { const x = Math.round(100 * (u.x + (i % 2 ? 0.5 : -0.5) + i / 100)) / 100, z = Math.round(100 * u.z) / 100; list.push(p.tool('order_units', { order: { type: 'move', x, z }, unit_ids: [u.id] }, 30000)); await sleep(PAUSE); } told.push(...await Promise.all(list)); };
    const both = Promise.all([P, Q].map(orders)); await sleep(2 * PAUSE); const wrote = whole(await W.see()); await W.close(); const closed = Date.now();
    const next = await until(() => node.after(start).find((b) => b.met >= closed && b.author !== W.me.id), 3 * NEXT_MS); m.next = next ? next.met - closed : null; r.atMost('the page of whoever writes the blocks is closed: another\'s block is there after ms', m.next ?? NaN, NEXT_MS); r.ok('... of one of the two who stayed', next && [P, Q].some((p) => p.me.id === next.author), next?.author);
    await both; r.equal('every order that the two gave meanwhile is answered, and done: of how many', [told.filter((x) => x.ok).length, told.length], [2 * ORDERS, 2 * ORDERS]); if (told.some((x) => !x.ok)) r.metric('refused', told.filter((x) => !x.ok).slice(0, 3));
    for (const p of [P, Q]) { const inside = await until(async () => { const l = await node.orders(p.me.id, start, ['order']); return l.length >= ORDERS && l; }, ONE_MS) || await node.orders(p.me.id, start, ['order']); r.equal(`${p === P ? 'one' : 'the other'} of them: orders in the blocks, different ones, signed by his key`, [inside.length, new Set(inside.map((o) => o.input)).size, inside.every((o) => o.signed)], [ORDERS, ORDERS, true]); const seq = inside.map((o) => o.seq); r.ok('... in the order given, none missing between them', seq.every((x, i) => i === 0 || x > seq[i - 1]), seq); }
    r.ok('... and the World goes on', await until(() => node.after(start).filter((b) => b.met >= closed && b.author !== W.me.id).length >= 5, ONE_MS), node.info); await one('without the writer', [P, Q], next?.height ?? 0); lap('writer');

    // ---------------------------------------------------------------- 4. a reload
    const had = whole(await Q.see()), store = await kept(Q.page), top = Math.max(...store.keys()); r.atLeast('blocks that the browser keeps before a reload', store.size, 20); let since = Q.words.length; const again = Date.now(); Q.expected = true; await Q.page.reload({ timeout: 45000, waitUntil: 'load' }); const back = await Q.hasLand(BACK_MS); m.reload = Date.now() - again; Q.expected = false;
    r.ok(`a reload: played again within ${BACK_MS} ms`, back, await info(Q)); r.equal('... the same land, key and buildings', whole(await Q.see()), had); await until(async () => (await Q.height()) > top + 2, ONE_MS);
    const now = await kept(Q.page); r.equal('... from what the browser kept: blocks of before that are gone or others', [...store].filter(([k, hash]) => now.get(k) !== hash), []); r.equal('... and none is missing between them and the last', [...now.keys()].filter((k, i, l) => i > 0 && k !== l[i - 1] + 1), []); r.equal('... nothing taken from a copy', Q.words.slice(since).filter(([, t]) => /as it was last kept: it goes on from/.test(t)), []);
    await one('after a reload', [P, Q], top + 1); const left = whole(await Q.see()); await Q.close(); const gone = node.height; lap('reload');

    // ---------------------------------------------------------------- 5. back within the blocks that others keep
    const put = await P.tool('place_parts', { parts: [{ material: 'wood', shape: 'box', sx: 0.2, sy: 0.2, sz: 0.2, x: 8, y: 0, z: 8 }] }); r.ok('one goes on alone and builds', put.ok, put); const built = node.height + 1; const last = Math.max(...Object.keys(W.log).map(Number)); await until(() => node.height >= last + AWAY && node.copy > Math.max(gone, built), 1000 * (AWAY + 60)); const ran = node.height - last; r.metric('missed', ran); r.atLeast('blocks that the World went on by without the one who is away', ran, AWAY);
    W.line.came = 0; W.line.thin = THIN; const w = await open(W); r.ok(`the one who was away while the World went on is back within ${BACK_MS} ms`, await W.hasLand(BACK_MS), await info(W)); W.line.thin = null; m.back = Date.now() - w.at; r.equal('... to his land as he left it', whole(await W.see()), wrote);
    r.ok('... he was told how far he had got, in words and by the bar', said(W, 'login-error', w.since).some((t) => /^Catching up with the World: \d+% of what was missed/.test(t)) && said(W, 'login-progress', w.since).some((t) => Number(t) > 0), W.words.slice(w.since).filter(([id]) => id !== 'login-facts-list').slice(0, 8)); r.equal('... nothing taken from a copy', W.words.slice(w.since).filter(([, t]) => /as it was last kept: it goes on from/.test(t)), []);
    const his = await kept(W.page), without = [...his.keys()].filter((k) => k > last); r.ok('... he has every block that he missed, the same as the node outside', without.length >= ran && without.every((k, i) => (i === 0 || k === without[i - 1] + 1) && (!node.blocks.has(k) || node.blocks.get(k).hash === his.get(k))), [last, ran, without.length]);
    r.ok('... and what was built without him', await W.until(([plot, id]) => window.__game.hud.plots.get(plot).parts.some((x) => x.id === id), [P.me.plotId, put.result?.ids?.[0]], ONE_MS)); await one('back with the others', [P, W], last + ran); await shot(W, 'back'); lap('back');

    // ---------------------------------------------------------------- 6. all are gone; one comes back whose blocks nobody can give any more
    const copy = node.copy, high = node.height, hash = node.blocks.get(copy)?.hash; r.ok('the relay has a copy of after he left, with what was built', copy > Math.max(gone, built) && hash !== undefined, [copy, gone, built]);
    r.equal('what went wrong in the node outside, which took every block of theirs', node.wrong, []); await Promise.all([P.close(), W.close()]); const writers = new Set(node.after(KEEPERS.point).map((b) => b.author)); r.ok('after the founder\'s the blocks were written by players alone, and by more than one', writers.size > 1 && [...writers].every((x) => three.some((p) => p.me.id === x)), [...writers]); node.close(); lap('all gone');
    const q = await open(Q); r.ok(`all are gone, and one comes back: played within ${COPY_MS} ms`, await Q.hasLand(COPY_MS), await info(Q)); m.alone = Date.now() - q.at; r.equal('... to his land as he left it', whole(await Q.see()), left);
    r.ok('... he is told that the World went on without him, that this computer did not run it, and what that means for what the page counts', await until(() => Q.words.slice(q.since).some(([, t]) => /did not run the last \d+ (second|minute)s? of the World.*What this page counts/s.test(t)), ONE_MS), Q.words.slice(q.since).filter(([id]) => id !== 'chain-info').slice(-6));
    await Q.until((k) => window.__game.chain.height > k + 3, copy, ONE_MS); const store2 = await kept(Q.page); r.ok('... the World goes on from the relay\'s last copy, not from his own blocks', Math.min(...store2.keys()) > gone && Math.min(...store2.keys()) <= copy + KEEPERS.point + 1 && (await Q.height()) > copy, [gone, copy, high, Math.min(...store2.keys())]);
    r.equal('... and it is the same World: its blocks of then that are others', [...store2].filter(([k, x]) => k <= copy && node.blocks.has(k) && node.blocks.get(k).hash !== x), []); r.ok('... with what was built while he was away', await Q.until(([plot, id]) => window.__game.hud.plots.get(plot).parts.some((x) => x.id === id), [P.me.plotId, put.result?.ids?.[0]], ONE_MS));
    r.ok('... and he is never told that others play while nobody does', said(Q, 'shared-others', q.since).length > 0 && said(Q, 'shared-others', q.since).every((t) => /^No other land/.test(t)), said(Q, 'shared-others', q.since)); await shot(Q, 'alone'); lap('past');

    // ---------------------------------------------------------------- in all of it
    const line = await Q.page.evaluate(() => { const e = document.querySelector('[data-testid="chain-height"]'); return { height: window.__game.chain.height, text: e.textContent, title: e.title }; }); r.ok('the line under the map says the World\'s time in seconds: its height', Math.abs(Number(/^World time (\d+) s$/.exec(line.text)?.[1]) - line.height) <= 2 && !MACHINERY.test(line.title), line);
    r.equal('WebRTC left in a page or its worker', await Q.page.evaluate(async () => [window.__game.webrtc.gone, (await window.__game.local.stats()).webrtc.gone]), [true, true]); await Q.close();
    for (const [what, ids] of [['the join screen', ['login-error', 'login-facts-list']], ['the notices and the feed', ['toasts', 'chat-log', 'tab-note-text', 'tab-warn', 'shared-away', 'conn']], ['the other lines', ['tab-watching', 'shared-others', 'chain-info', 'help-intro']]]) { const list = people.flatMap((p) => p.words.filter(([id]) => ids.includes(id)).map(([, t]) => t)); r.ok(`${what}: said something`, list.length > 0, list.length); r.equal(`${what}: lines with a word of the machinery (a block by its number, a branch, a keeper, a public relay, an IP address)`, [...new Set(list.flatMap((t) => t.split('\n')).filter((t) => MACHINERY.test(t)))], []); }
  } catch (e) { r.ok('played to its end', false, String(e?.stack || e).split('\n').slice(0, 4).join(' | ')); for (const p of people) await shot(p, 'broken-' + p.name); } finally { node?.close(); await Promise.all(people.map((p) => p.gone())); fs.writeFileSync(path.join(shots, 'said.json'), JSON.stringify(Object.fromEntries(people.map((p) => [p.name, p.words.filter(([id]) => id !== 'chain-info')])), null, 1)); }
  r.equal('console errors, page errors, failed requests and answers of 400 or more', all.problems.slice(0, 10), []); r.equal('what the page\'s policy forbade', all.csp, []); r.equal('requests and sockets to anywhere but the page\'s own origin', all.outside.slice(0, 5), []);
  r.equal('players whose socket to /relay was not seen; sockets of workers to elsewhere', [people.filter((p) => !all.sockets.some(([who, to]) => who === p.name && to === p.url.replace('http', 'ws') + 'relay')).map((p) => p.name), all.sockets.filter(([who, to]) => to !== people.find((p) => p.name === who).url.replace('http', 'ws') + 'relay')], [[], []]);
}

/** The same Worker without a browser: two of the page's own nodes. */
async function apart(r, h) {
  const list = [], data = worldData(h.pin.build); let node = null;
  try {
    await h.bring(); node = await new Outside().open(h);
    for (const name of ['Nora', 'Olaf']) { const p = await LivePage.make({ data, name, pin: h.pin, url: h.relay }); list.push(p); await p.open(); r.ok(`without a browser, ${name}: a land`, await until(() => p.plot !== null, FIRST_MS), p.info); }
    const [a, b] = list; let put; await until(async () => { put = await a.tool('place_parts', { parts: [{ material: 'wood', shape: 'box', sx: 0.2, sy: 0.2, sz: 0.2, x: 8, y: 0, z: 8 }] }); return put.ok; }, LAND_MS); r.ok('... one builds', put?.ok, put);
    r.ok('... the other has it, and so has the node outside', await until(() => b.world.player.seat.page.world.parts(a.plot).length === 1 && node.land(a.signer.pub)?.parts.length === 1, ONE_MS)); r.ok('... in one block', await until(() => { const k = Math.min(a.node.head.height, b.node.head.height); return k > KEEPERS.point && a.node.hashAt(k) === b.node.hashAt(k); }, ONE_MS));
    r.equal('... signed by the one who built', (await node.orders(a.signer.pub, 0, ['build'])).map((o) => o.signed), [true]); r.equal('... what went wrong', [...node.wrong, ...list.flatMap((p) => p.said.filter((x) => typeof x === 'string'))], []);
  } finally { node?.close(); for (const p of list) p.close(); }
}

export async function run(ctx) {
  const r = new Report(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-one-world-')), shots = path.join(ctx.outDir || tmp, name); let h = null; fs.mkdirSync(shots, { recursive: true });
  try { h = await worker(path.join(tmp, 'worker')); if (ctx.browser !== false && engineOn('chromium')) await play(r, h, { shots, tmp }); else await apart(r, h); } finally { await h?.close(); fs.rmSync(tmp, { force: true, maxRetries: 5, recursive: true, retryDelay: 200 }); }
  return r.result();
}
