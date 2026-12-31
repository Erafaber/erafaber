// The World in the tab (blockchain/CONTRACT.md, "Row 12c4"), whole and in simulated time: made, a land claimed, played, closed and opened again.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { turnedParts } from '../game/lands.js';
import { Seat } from '../game/seat.js';
import { TOOLS } from '../game/tools.js';
import { MOST } from '../tab/world.js';
import { Playback } from '../tab/playback.js';
import { Clock } from './keepers-sim.js';
import { shown, wellMade } from './lands-page.js';
import { many } from './lands-seat.js';
import { Browser, DATA, MortalStorage, QUICK, RICH } from './tab-lib.js';

const J = JSON.stringify, here = path.dirname(fileURLToPath(import.meta.url));

test('made, watched, a land claimed by the name of the join and begun; every message as SPEC.md has it; the states a tenth of a second apart', { timeout: 60000 }, async (t) => {
  const B = new Browser(), from = B.clock.now, w = await B.open(); w.join(' Ada  Lovelace ');
  w.take({ args: {}, id: 1, name: 'get_land', t: 'tool' }); await B.run(500); assert.match(B.of('toolResult')[0].error, /still being made: nothing was done/);
  const seconds = await B.until(() => B.of('welcome').some((m) => m.you.plotId !== null)); await B.settle('Ada Lovelace'); t.diagnostic(`a land after ${seconds} s, begun after ${(B.clock.now - from) / 1000} s`); assert.ok((B.clock.now - from) / 1000 <= 14);
  const [first] = B.of('welcome'); assert.equal(first.you.plotId, null); assert.equal(first.you.watching, true); assert.ok(!('watching' in B.of('welcome').at(-1).you)); assert.deepEqual(B.told.filter((e) => e.type === 'making').map((e) => e.height).filter((h, i, l) => i === 0 || h !== l[i - 1]), [0, 1, 2, 3, 4]);
  assert.ok(B.told.some((e) => e.type === 'made')); assert.equal(B.mirror.plots[B.mirror.you.plotId].ownerName, 'Ada Lovelace'); await B.run(8000);
  const who = B.mirror.you.id; for (const { m } of B.page) if (m.t !== 'toolResult' && m.t !== 'error') { const { watching, ...you } = m.you ?? {}; assert.equal(wellMade(m.t === 'welcome' ? { ...m, you } : m, who) || '', '', J(m).slice(0, 200)); assert.equal(watching === true, m.t === 'welcome' && you.plotId === null); }
  // units walk: from when they were sent, no two states come farther apart than a block that was late would bring them
  const u = [...B.mirror.units.values()][0], tree = [...B.mirror.nodes.values()].find((n) => n.type === 'tree' && n.plotId === B.mirror.you.plotId); w.take({ order: { nodeId: tree.id, type: 'gather' }, t: 'order', unitIds: [u.id] }); const at = B.clock.now; await B.run(6000);
  const steps = B.page.filter((x) => x.m.t === 'state' && x.when > at + 1000).map((x) => x.when), gaps = steps.slice(1).map((v, i) => v - steps[i]); assert.ok(gaps.length > 45); assert.ok(gaps.every((g) => g >= 40 && g <= 150), J(gaps));
  assert.equal(B.mirror.units.get(u.id).order.type, 'gather'); assert.equal(B.of('error').length, 0); w.take({ recipe: 'nothing', t: 'craft' }); await B.run(300); assert.equal(B.of('error').length, 1); assert.equal(w.stats().wrong, null); B.close();
});

test('closed and opened again: the same World where it was, however long it was closed; what the page shows and counted is the same', { timeout: 60000 }, async (t) => {
  const B = new Browser(); let w = await B.open(); await B.settle(); const { hash } = w.node; const ground = many({ seat: w.player.seat }, 3), r = await B.tool('place_parts', { parts: ground }); assert.ok(r.ok, r.error); await B.run(70000);
  const was = { genesis: w.node.genesisHash, height: w.node.head.height, land: (await B.tool('get_land')).result }; B.close(); await B.run(5 * 3600 * 1000);
  const from = B.clock.now; w = await B.open(); w.join('Ada'); assert.equal(w.node.genesisHash, was.genesis); assert.equal(w.node.head.height, was.height, hash); assert.ok(!B.told.some((e) => e.type === 'aside' || e.type === 'making')); await B.until(() => B.mirror.you, 1);
  assert.equal(B.mirror.you.plotId, was.land.land.id); assert.deepEqual((await B.tool('get_land')).result, was.land, 'the World stood still'); const s = await B.until(() => w.node.head.height >= was.height + 2); t.diagnostic(`two blocks more ${s} s after it was opened`); assert.ok(s < 3, 'nobody is listened for: ' + s);
  const next = await B.tool('place_parts', { parts: many({ seat: w.player.seat }, 1) }); assert.ok(next.ok, next.error); assert.ok(B.clock.now - from < 8000); await B.run(130000); assert.equal(w.stats().copy % 60, 0); assert.ok(w.stats().copy >= was.height); assert.deepEqual(B.told, [{ calls: 1, type: 'waiting' }, { calls: 0, type: 'waiting' }], 'nothing but that its one order waited, and was answered'); B.close();
});

test('a World a key; one of other programs, or that cannot be read, is put aside whole and a new one begins; a storage that does not answer puts nothing aside', { timeout: 60000 }, async () => {
  const storage = new MortalStorage(), A = new Browser({ storage }), C = new Browser({ key: 2, storage }); await A.open(); await A.settle(); const a = A.world.node.genesisHash; A.close(); await C.open(); await C.settle('Bo'); const c = C.world.node.genesisHash; C.close(); assert.notEqual(a, c);
  await A.open(); assert.equal(A.world.node.genesisHash, a); assert.deepEqual(A.told, []); A.close(); await C.open(); assert.equal(C.world.node.genesisHash, c); C.close();
  // another build: its programs are not those of the World kept
  const all = new Map(storage.all), D = new Browser({ data: { ...DATA, texts: { ...DATA.texts, works: DATA.texts.works + '\n// another' } }, storage }); await D.open(); assert.deepEqual(D.told.filter((e) => e.type === 'aside').map((e) => e.why), ['programs']); assert.match(D.told.find((e) => e.type === 'aside').text, /put aside, not deleted/); await D.settle(); assert.notEqual(D.world.node.genesisHash, a); const d = D.world.node.genesisHash; D.close();
  for (const [k, v] of all) if (!k.startsWith('world/')) assert.equal(storage.all.get(k), v, 'nothing of the World put aside is touched: ' + k); await D.open(); assert.equal(D.world.node.genesisHash, d); assert.deepEqual(D.told, []); D.close();
  // damaged
  const me = A.world, pub = D.mirror.you?.id ?? [...storage.all.keys()].find((k) => k.startsWith('world/')).slice(6); assert.equal(me, null); const spoil = async (name, text) => { const s = storage.again(), hit = [...s.all.keys()].filter((k) => k.includes(name)); assert.ok(hit.length > 0, name); for (const k of hit) s.all.set(k, text); const E = new Browser({ data: D.data, storage: s }); await E.open(); return E; };
  for (const [name, why] of [[`of/${pub}/2/genesis`, 'unreadable'], [`world/${pub}`, 'record']]) { const E = await spoil(name, '{'); assert.deepEqual(E.told.filter((e) => e.type === 'aside').map((e) => e.why), [why], name); await E.settle(); assert.ok(E.storage.all.has(`of/${pub}/2/memory`)); E.close(); }
  // a storage that fails to read: said to whoever opens it, and nothing is written
  const s = storage.again(); s.get = async () => { throw new Error('the disk'); }; await assert.rejects(new Browser({ data: D.data, storage: s }).open(), /the disk/); assert.equal(s.writes, 0);
});

test('a shelf that is lost, or a last block that is damaged, does not stop the World', { timeout: 60000 }, async () => {
  const B = new Browser(); await B.open(); await B.settle(); await B.run(150000); const { height } = B.world.node.head; B.close(); const name = [...B.storage.all.keys()].find((k) => k.endsWith('/shelf')); assert.ok(height > 150);
  B.storage.all.set(name, '{'); let w = await B.open(); assert.equal(w.stats().copy, 120); w.join('Ada'); await B.run(200000); assert.ok(w.node.head.height > height + 180); assert.equal(w.stats().copy % 60, 0); assert.ok(w.stats().copy > height); B.close();
  const last = [...B.storage.all.keys()].filter((k) => k.includes('/node/block/')).sort().at(-1); B.storage.all.set(last, B.storage.all.get(last).replace('"height":', '"height":1')); const was = w.node.head.height; w = await B.open(); assert.equal(w.node.head.height, was - 1); assert.deepEqual(B.told.map((e) => e.type), ['aside']); assert.match(B.told[0].text, /goes on from a little earlier/); w.join('Ada'); await B.run(5000); assert.ok(w.node.head.height >= was + 3); B.close();
});

test('the driver\'s words reach the player only when he must do something: a disk that is full, a clock that is behind the World\'s', { timeout: 60000 }, async () => {
  const B = new Browser(), w = await B.open(); await B.settle(); assert.deepEqual(B.told.filter((e) => e.type === 'warn'), []); const warns = () => B.told.filter((e) => e.type === 'warn').map((e) => e.text);
  B.storage.fails = Object.assign(new Error('no room'), { name: 'QuotaExceededError' }); const { height } = w.node.head; await B.run(10000); assert.equal(w.node.head.height, height, 'no block is shown that is not stored'); assert.equal(warns().length, 1); assert.match(warns()[0], /no room left to save the World/);
  w.take({ args: { recipe: 'rope' }, id: 'r', name: 'craft', t: 'tool' }); B.storage.fails = null; await B.run(90000); assert.ok(w.node.head.height > height + 60); assert.deepEqual(warns().slice(1), ['']); assert.equal(B.of('toolResult').filter((m) => m.id === 'r').length, 1);
  B.skew -= 3600000; const at = w.node.head.height; B.close(); const v = await B.open(); v.join('Ada'); await B.run(30000); assert.match(warns()[0], /clock is \d+ minutes behind the World's.*If the clock is wrong, set it right\./); assert.ok(v.node.head.height >= at + 28, 'the World goes on all the same'); B.skew += 3600000; await B.run(15000); assert.equal(warns().at(-1), ''); assert.ok(v.node.head.height >= at + 43); B.close();
});

test('a clock that is set while the page is open moves nothing, forward or back; one that ran ahead when the World was last played and is right again does not hold it, not for an hour and not for a year', { timeout: 60000 }, async (t) => {
  for (const off of [90, 3600, 365 * 86400]) {
    const B = new Browser({ data: QUICK }); let w = await B.open(); await B.settle(); const goes = async (s, what) => { const { height } = w.node.head, { length } = B.of('state'); await B.run(1000 * s); assert.ok(Math.abs(w.node.head.height - height - s) <= 2, `${what}: ${w.node.head.height - height} blocks in ${s} s`); assert.ok(B.of('state').length - length >= 10 * (s - 2), what + ': states'); };
    const { at } = w.node.last; B.skew = 1000 * off; await goes(10, 'set forward'); assert.ok(w.node.last.at < at + 15, 'the World\'s seconds are not those of the clock that was set'); B.skew = 0; await goes(10, 'set back'); B.skew = -1000 * off; await goes(20, 'set back too far'); B.skew = 0; assert.deepEqual(B.told.filter((e) => e.type === 'warn'), []);
    // opened while the clock is ahead, and again once it is right
    B.close(); B.skew = 1000 * off; w = await B.open(); w.join('Ada'); await B.run(10000); assert.ok(w.node.last.at > off); const { height, hash } = w.node.head; B.close(); B.skew = 0; w = await B.open(); w.join('Ada'); assert.equal(w.node.head.hash, hash);
    const s = await B.until(() => w.node.head.height >= height + 2, 10); t.diagnostic(`${off} s ahead, then right: two blocks more after ${s} s`); assert.ok(s < 4); await goes(20, 'right again'); const r = await B.tool('place_parts', { parts: many({ seat: w.player.seat }, 1) }); assert.ok(r.ok, r.error);
    const warns = () => B.told.filter((e) => e.type === 'warn').map((e) => e.text); assert.equal(warns()[0], warns()[0].match(/^This computer's clock is [\d.]+ \w+ behind the World's: it is wrong now, or it ran ahead when you last played\. The World goes on all the same\. If the clock is wrong, set it right\.$/)?.[0]); await B.run(60000); assert.equal(warns().at(-1), '', 'said for a minute, not for a year'); assert.equal(w.stats().wrong, null);
    // the last copy goes on being taken, and it can be opened from there again
    await B.run(70000); assert.ok(w.stats().copy > height); B.close(); w = await B.open(); w.join('Ada'); await B.until(() => w.node.head.height > height + 150, 30); B.close();
  }
});

test('a call of several orders on which the page is closed goes on when it is opened again, whole and once, whenever it is closed; the player is told what became of it', { timeout: 110000 }, async (t) => {
  const news = (B) => B.of('event').filter((e) => e.kind === 'notice').map((e) => e.text), on = (w) => w.player.seat.page.world.parts(w.player.seat.page.plot), looks = (list) => list.map((p) => [p.x, p.y, p.z].map((v) => Math.round(v * 1000)).join(' ')).sort();
  /** The life: ask, close after ms (twice, when again says so), open, and what stands and was told in the end. */
  const cut = async (B, ask, ms, again = null) => {
    let w = B.world; w.take({ ...ask, id: 'big', t: 'tool' }); await B.run(ms); const answered = B.of('toolResult').some((m) => m.id === 'big'), then = on(w).length;
    B.close(); await B.run(5000); w = await B.open(); w.join('Ada'); if (again !== null) { await B.run(again); if (news(B).some((x) => /What was asked/.test(x))) again = null; else { B.close(); w = await B.open(); w.join('Ada'); } }
    await B.run(25000); assert.equal(w.stats().wrong, null); return { answered, then, told: news(B).filter((x) => /What was asked/.test(x)), w };
  };
  let half = 0; const goods = (w) => w.player.seat.page.world.goods(w.player.seat.page.plot).wood;
  for (const [ms, again] of [[0, null], [300, null], [900, null], [1500, null], [2100, 700], [2500, 1500], [3500, null], [4500, null], [9000, null]]) {
    const B = new Browser({ data: RICH }), w = await B.open(); await B.settle(); await B.run(3000); const parts = many({ seat: w.player.seat }, 200), was = goods(w), price = (await B.tool('place_parts', { dry_run: true, parts })).result.cost.wood;
    const r = await cut(B, { args: { parts }, name: 'place_parts' }, ms, again), n = on(r.w).length; if (r.then > 0 && r.then < 200) half++;
    assert.ok(n === 200 || (n === 0 && ms < 1500 && !r.answered), `closed after ${ms} ms, with ${r.then} parts: ${n} stand`); if (n === 200) { assert.deepEqual(looks(on(r.w)), looks(parts)); assert.equal(was - goods(r.w), price, 'paid once'); }
    if (r.then > 0 && !r.answered) assert.deepEqual(r.told, ['What was asked before this page was closed is done now: 200 parts were placed.']); if (r.answered) assert.deepEqual(r.told.filter((x) => !/200 parts were placed/.test(x)), []); B.close();
  }
  assert.ok(half >= 4, 'closed in the middle ' + half + ' times');
  // the same of parts taken down, and of a land's stockpile and names
  for (const ms of [1500, 2500]) {
    const B = new Browser({ data: RICH }), w = await B.open(); await B.settle(); const put = await B.tool('place_parts', { parts: many({ seat: w.player.seat }, 200) }); assert.ok(put.ok, put.error); const r = await cut(B, { args: { ids: put.result.ids }, name: 'remove_parts' }, ms); t.diagnostic(`closed ${ms} ms after 200 were to go, with ${r.then} there`); assert.ok(r.then > 0 && r.then < 200); assert.equal(on(r.w).length, 0); assert.deepEqual(r.told, ['What was asked before this page was closed is done now: 200 parts were removed.']); B.close();
  }
  { const B = new Browser({ data: RICH }), w = await B.open(); await B.settle(); await B.run(65000); const r = await cut(B, { args: { description: 'Mine', stockpile: { x: 8, z: 8 } }, name: 'set_land_info' }, 1300), p = r.w.player.seat.page.world.plot(r.w.player.seat.page.plot); assert.deepEqual([p.description, p.stockpile.x, p.stockpile.z], ['Mine', 8, 8]); assert.equal(r.answered, false); assert.equal(r.told.length, 1); assert.match(r.told[0], /is done now: your land has/); assert.ok(w !== r.w); B.close(); }
  // what cannot go on is refused in words, with what stands: here one of the parts left is made one that no World takes
  { const B = new Browser({ data: RICH }), w = await B.open(); await B.settle(); const { seat } = w.player, parts = many({ seat }, 200); w.take({ args: { parts }, id: 'big', name: 'place_parts', t: 'tool' }); await B.run(2500); const key = [...B.storage.all.keys()].find((k) => k.endsWith('/calls')), kept = JSON.parse(B.storage.all.get(key)); assert.equal(kept.length, 1); B.close();
    kept[0].parts.at(-1).y = 20; B.storage.all.set(key, JSON.stringify(kept)); const v = await B.open(); v.join('Ada'); await B.run(25000); const [text] = news(B).filter((x) => /What was asked/.test(x)); t.diagnostic(text); assert.match(text, /was not finished\. Only \d+ of 200 parts were placed and stand.*The rest was refused/); assert.ok(!/ids:/.test(text)); assert.equal(on(v).length, Number(text.match(/Only (\d+)/)[1])); assert.equal(B.storage.all.get(key), '[]'); B.close(); }
});

test('several calls with parts of the same looks under way at once, the browser killed at each write in turn: what the player is told was placed stands, no piece is taken for another call\'s', { timeout: 60000 }, async (t) => {
  const sizes = [120, 10, 120]; let cut = 0;
  for (let k = 8; k < 14; k++) for (const done of [false, true]) {
    const B = new Browser({ data: RICH }); let w = await B.open(); await B.settle(); await B.run(3000); const p = many({ seat: w.player.seat }, 140), count = (list) => list.reduce((n, text) => n + Number(/(\d+) parts were placed/.exec(text)?.[1] ?? 0), 0);
    [p.slice(0, 120), p.slice(100, 110), p.slice(20)].forEach((parts, i) => w.take({ args: { parts }, id: 'c' + i, name: 'place_parts', t: 'tool' })); B.storage.dies = B.storage.writes + k; B.storage.done = done; await B.run(12000); assert.ok(B.storage.dead);
    const before = B.of('toolResult').filter((m) => m.ok).reduce((n, m) => n + m.result.placed, 0); B.close(); B.storage = B.storage.again(); await B.run(2000); w = await B.open(); w.join('Ada'); await B.run(25000);
    // (the call of 10 is one order: nobody is told of it after the page was closed)
    const told = B.of('event').filter((e) => /What was asked/.test(e.text)).map((e) => e.text), stand = w.player.seat.page.world.parts(w.player.seat.page.plot).length, said = before + count(told); if (told.length > 0) cut++;
    assert.ok(stand === said || stand === said + sizes[1], `write ${k}, ${done ? 'done' : 'not done'}: ${said} parts are said to be placed and ${stand} stand`); assert.ok(told.every((x) => /is done now/.test(x)), told.join()); assert.equal(w.stats().wrong, null); B.close();
  }
  t.diagnostic(`${cut} of 12 in the middle of calls that went on`); assert.ok(cut >= 6);
});

test('200 parts at once, a blueprint of 600, all of it taken down: each answered before the page (55 s) or the helper (60 s) stops waiting', { timeout: 100000 }, async (t) => {
  const B = new Browser({ data: RICH }), w = await B.open(); await B.settle(); const { seat } = w.player, took = async (name, args) => { const from = B.clock.now, r = await B.tool(name, args); assert.ok(r.ok, name + ': ' + r.error); return [r.result, (B.clock.now - from) / 1000]; }, all = many({ seat }, 600), ids = [], s = {};
  assert.equal(all.length, 600); for (let i = 0; i < 600; i += 200) { const [r, n] = await took('place_parts', { parts: all.slice(i, i + 200) }); assert.equal(r.placed, 200); ids.push(...r.ids); s['parts ' + i] = n; }
  const [paper] = await took('save_blueprint', { name: 'All of it' }), [first] = turnedParts(seat.page.world.reader.blueprint(seat.page.plot, Number(paper.id)), { rot: 0, x: 0, z: 0 }); assert.equal(paper.partCount, 600); s.removed = (await took('remove_parts', { ids }))[1]; const [r, n] = await took('place_blueprint', { blueprint_id: paper.id, x: all[0].x - first.x, z: all[0].z - first.z }); s.blueprint = n;
  assert.equal(r.placed, 600); assert.equal((await took('get_land', {}))[0].part_count, 600); t.diagnostic(J(s)); assert.ok(Object.values(s).every((x) => x < MOST)); B.close();
});

test('a call that has no end is answered before anybody stops waiting for it, and never "try again" for what may have been done', { timeout: 60000 }, async (t) => {
  const B = new Browser(), w = await B.open(); await B.settle(); const { seat } = w.player, call = seat.call.bind(seat);
  // a job that never ends, one order a block, as a large one in a fight may be: it is answered at MOST
  let steps = 0; const from = B.clock.now; seat.call = (id, what, now) => { if (what.tool !== 'place_parts') return call(id, what, now); call(id, { args: { recipe: 'rope' }, tool: 'craft' }, now); return []; }; assert.ok(seat instanceof Seat);
  const late = seat.late.bind(seat); seat.late = (now) => { steps++; return late(now).filter(() => false); }; const heard = seat.heard.bind(seat); seat.heard = (...a) => { const r = heard(...a); return { ...r, answers: [] }; };
  const a = await B.tool('place_parts', { parts: [] }, MOST + 5); assert.ok(!a.ok); assert.match(a.error, /still being done.*may still be applied\. Look at get_land/); assert.ok(!/try again/i.test(a.error)); const s = (B.clock.now - from) / 1000; t.diagnostic(`answered after ${s} s, ${steps} looks`); assert.ok(s <= MOST + 2 && MOST < 50); B.close();
});

test('all 23 tools are answered to who plays, and to who has no land in words that say what to do', { timeout: 60000 }, async () => {
  const B = new Browser({ data: QUICK }), w = await B.open(); await B.settle(); const args = { build_station: { type: 'bed', x: 3, z: 3 }, craft: { recipe: 'rope' }, dismiss_unit: { unit_id: 'u0.1' }, equip_unit: { unit_id: 'u0.1', weapon: null }, market_accept: { offer_id: '1.1' }, market_cancel: { offer_id: '1.1' }, market_offer: { give: { items: { wood: 1 } }, want: { items: { stone: 1 } } }, order_units: { order: { type: 'idle' }, unit_ids: [[...B.mirror.units.keys()][0]] }, place_blueprint: { blueprint_id: '1', x: 5, z: 5 }, place_parts: { dry_run: true, parts: many({ seat: w.player.seat }, 1) }, plant_bush: { x: 4, z: 20 }, plant_tree: { x: 20, z: 4 }, recruit: { kind: 'settler' }, remove_node: { node_id: 'n0.1' }, remove_parts: { ids: ['p0.1'] }, remove_station: { station_id: 's0.1' }, save_blueprint: { name: 'x' }, set_land_info: { description: 'A land' } };
  for (const { name } of TOOLS) { const r = await B.tool(name, args[name] ?? {}); assert.ok(r.ok || r.error.length > 10, name); if (/^(get|list|market_list|order|set|market_offer|place_parts)/.test(name)) assert.ok(r.ok, name + ': ' + r.error); } assert.equal(w.stats().wrong, null); B.close();
});

test('the playback: a block that is late moves what comes after it once; blocks together go out faster, none skipped; a welcome lets the rest go but not what happened', async () => {
  const clock = new Clock(), out = [], play = new Playback({ clock: () => clock.now, post: (m) => out.push([clock.now, m]), timers: clock.timers }), block = (n) => play.block(Array.from({ length: 10 }, (_, i) => ({ n: 10 * n + i, loot: [], shots: [], t: 'state' })), [{ n, t: 'plot' }, { kind: 'kill', n, t: 'event' }]), from = clock.now, of = (t) => out.filter(([, m]) => m.t === t);
  for (let n = 0; n < 12; n++) { block(n); await clock.run(n === 3 ? 1080 : 1000); } const gaps = of('state').slice(1).map(([at], i) => at - of('state')[i][0]); assert.deepEqual([...new Set(gaps)].sort((a, b) => a - b), [100, 180]); assert.equal(gaps.filter((g) => g === 180).length, 1); assert.equal(of('plot')[5][0] - from, 5080); assert.equal(of('event')[0][0] - from, 900);
  block(12); block(13); block(14); await clock.run(2600); assert.deepEqual(of('state').map(([, m]) => m.n), Array.from({ length: 150 }, (_, i) => i)); assert.equal(play.waiting, 0); block(15); await clock.run(350); play.block([], [{ t: 'welcome' }, { full: true, loot: [], shots: [], t: 'state' }]); await clock.run(3000); assert.equal(of('state').length, 150 + 4 + 1); assert.equal(of('event').length, 16); assert.equal(play.waiting, 0);
});

test('blockchain/tab/ imports nothing of the game and uses no clock, chance or page of its own', () => {
  const root = path.join(here, '..'), open = fs.readdirSync(path.join(root, 'tab')).filter((f) => /\.js$/.test(f)).map((f) => path.join(root, 'tab', f)), seen = new Set(), mine = [...open]; assert.ok(mine.length >= 4);
  while (open.length) { const f = open.pop(); if (seen.has(f)) continue; seen.add(f); for (const m of fs.readFileSync(f, 'utf8').matchAll(/^(?:import|export)\b[^;'"]*?from '([^']+)'/gm)) { assert.ok(m[1].startsWith('.'), `${f} imports ${m[1]}`); const to = path.resolve(path.dirname(f), m[1]); assert.ok(to.startsWith(root + path.sep) && !to.startsWith(here), `${f} imports ${m[1]}`); open.push(to); } }
  const HOOK = "  if (typeof self !== 'undefined' &&";   // neighbours.js, in builds for tests alone, is asked by the page's messages: that one statement and nothing else
  for (const f of mine) { let text = fs.readFileSync(f, 'utf8'); const at = text.indexOf(HOOK); if (path.basename(f) === 'neighbours.js') { assert.ok(at > 0 && text.indexOf(HOOK, at + 1) < 0); text = text.slice(0, at) + text.slice(text.indexOf('\n  });', at)); } else assert.equal(at, -1);
    const code = text.replace(/^\s*(\/\/|\*|\/\*).*$/gm, '').replace(/`[^`]*`|'(?:[^'\\]|\\.)*'/g, "''"); for (const word of ['Date', 'Math.random', 'performance', 'setTimeout(', 'document', 'window', 'process', 'globalThis', 'indexedDB', 'fetch', 'self.']) assert.ok(!new RegExp(`(?<![\\w.#])${word.replace(/[.(]/g, '\\$&')}`).test(code), `${path.basename(f)}: ${word}`); }
});
