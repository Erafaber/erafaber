// The list of what is not the same as in the game (game/differences.js; blockchain/CONTRACT.md, "Row 12c3"), as README.md prints it, with a case for each line; the tools by the schemas of today's server; the modules
// pure; the example of README.md run.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOLS as OLD } from '../game/rules.js';
import { asked } from './tape.js';
import { DIFFERENCES, SAID } from '../game/differences.js';
import { INSTRUCTIONS, TOOLS } from '../game/tools.js';
import { worldGenesis } from '../game/world-genesis.js';
import { Mirror } from '../game/page.js';
import { situation } from '../game/situations.mjs';
import { canon } from '../src/canon.js';
import { orderHash, signOrder } from '../src/chain.js';
import { Node } from '../src/node.js';
import { Seat } from '../game/seat.js';
import { T0, person, quickCrypto } from './keepers-bench.js';
import { Beside, apart, atHand } from './lands-beside.js';
import { claimNumbers } from './lands-claims.js';
import { drawnCall, many, seated, woodBox } from './lands-seat.js';
import { GAME } from '../game/game-rules.js';
import { UNITS } from '../game/rules.js';
import { ALL_TEXTS, LAND_NUMBERS, NUM, madeOf, seedOf } from './lands-terrain.js';
import { dice } from './lands-war.js';

const here = path.dirname(fileURLToPath(import.meta.url)), read = (f) => fs.readFileSync(path.join(here, f), 'utf8'), README = read('../game/README.md');
/** The list as README.md prints it. */
export const listText = () => ['| | In the game | On the chain | Why |', '|---|---|---|---|', ...DIFFERENCES.map((d) => `| ${d.worse ? `**${d.what}**` : d.what} | ${d.game} | ${d.chain} | ${d.why} |`)].join('\n');

test('README.md prints the list, and each line of it is named by a case that shows it', () => {
  assert.ok(README.includes(listText()), 'the table of README.md is that of differences.js'); assert.ok(README.includes(`And ${SAID.length} refusals say the same`)); for (const d of DIFFERENCES) for (const k of ['what', 'game', 'chain', 'why']) assert.ok(d[k].length > 2 && !d[k].includes('|') && !d[k].includes('\n'), d.id + ' ' + k);
  const ids = DIFFERENCES.map((d) => d.id), shown = fs.readdirSync(here).filter((f) => /^lands-(page|beside).*\.test\.js$/.test(f)).flatMap((f) => [...read(f).matchAll(/\(lines?: ([a-z, ]+)\)/g)].flatMap((m) => m[1].split(', '))); assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.filter((id) => !shown.includes(id)), [], 'lines without a case'); assert.deepEqual([...new Set(shown)].filter((id) => !ids.includes(id)), [], 'cases of a line that is not there');
});
test('ids and players are other names for the same things (lines: ids, player)', async () => {
  const B = await Beside.of(atHand(4, 2)), [p] = B.plots, s = B.side(p), game = B.W.dynamicState().units.filter((u) => u.plotId === p), mine = [...s.chain.units.values()].filter((u) => u.plotId === p); assert.equal(game.length, mine.length);
  for (const u of mine) { assert.match(u.id, /^u\d+(\.\d+)?$/); assert.match(u.ownerId, /^[0-9a-f]{64}$/); } assert.match(game[0].ownerId, /^p\d+$/); const r = B.ask(p, { args: { type: 'sign', x: 3, z: 3 }, tool: 'build_station' }); if (r.here.ok) assert.match(r.here.result.id, new RegExp(`^s${p}\\.\\d+$`)); assert.ok(apart([mine[0].ownerId], [game[0].ownerId]).length > 0);
});
test('a blueprint whose parts were saved before what holds them (line: held)', async () => {
  const B = await Beside.of(atHand(4, 2, { stone: 50, wood: 200 })), [p] = B.plots, free = many(B.side(p), 400), at = (f, k) => free.some((g) => g.z === f.z && Math.abs(g.x - f.x - k) < 1e-6), a = free.find((f) => at(f, 0.6) && at(f, 1.2)), ask = (tool, args) => { const r = B.ask(p, { args, tool }); assert.deepEqual(B.judged(r), [], tool); return r; };
  const { ids: [foot] } = ask('place_parts', { parts: [woodBox(a.x, a.z), woodBox(a.x + 0.6, a.z, { sx: 1.6, y: 0.3 })] }).here.result; ask('place_parts', { parts: [woodBox(a.x + 1.2, a.z)] }); ask('remove_parts', { ids: [foot] }); ask('save_blueprint', { name: 'Arch' });
  const r = ask('place_blueprint', { blueprint_id: '1', x: a.x + 0.9, z: a.z + 3 }); assert.ok(r.here.ok && !r.game.ok); assert.ok(B.shownLines.has('held'));
});
test('a unit sent far goes by legs, and may be there sooner or later (line: ways)', async (t) => {
  const s = situation('start'), B = await Beside.of(s.world), p = B.plots[0], q = B.plots.at(-1), V = B.side(p).seat.page.world, o = V.origin(q), id = V.units(p)[0].id; B.ask(p, { order: { type: 'guard', x: o.x + 1, z: o.z - 2 }, t: 'order', unitIds: [id] }); const there = { game: null, here: null }; let most = 0;
  for (let i = 0; i < 110 && (there.game === null || there.here === null); i++) { B.block(true); const a = V.units(p).find((u) => u.id === id), b = B.W.units.get(B.back(id)); if (!a || !b) break; most = Math.max(most, Math.abs(a.x - b.x) + Math.abs(a.z - b.z)); for (const [k, u] of [['here', a], ['game', b]]) if (there[k] === null && Math.hypot(u.x - o.x - 1, u.z - o.z + 2) < 1.5) there[k] = i; }
  t.diagnostic(`${JSON.stringify(there)}, ${most.toFixed(1)} apart at most`); assert.ok(most > 0.5, 'not the same way'); assert.ok(there.here !== null && there.game !== null && Math.abs(there.here - there.game) < 30);
});
test('half of what each piece cost comes back (line: refund)', () => {
  const T = seated(5, 1), [a] = T.seats; const ask = (what) => { const id = T.call(a, what); T.settle(); return a.had.get(id); };
  // (sixty an order come down: 59 of wood and one of stone, twice, and ten more)
  const row = many(a, 130).map((q, i) => ({ ...q, material: i % 60 === 59 ? 'stone' : 'wood' })), r = ask({ args: { parts: row }, tool: 'place_parts' });
  assert.ok(r.ok, r.error); const x = ask({ args: { ids: r.result.ids }, tool: 'remove_parts' }).result; assert.equal(x.removed, 130); assert.deepEqual([r.result.cost, x.refund], [{ stone: 2, wood: 128 }, { wood: 63 }], 'the game gives 64 of wood and 1 of stone');
});
test('a ballista alone beside the stockpile, and one raider without a weapon: he dies on the land with a load in his hands, which stays there (line: thief)', () => {
  // (in the game he had one in 2 of 30 places tried; that nothing gets home, from every side: lands-sense.test.js)
  const T = seated(5, 2), [home, thief] = T.seats, V = home.seat.page.world, p = home.seat.page.plot, q = thief.seat.page.plot, ask = (s, name, args) => { const id = T.call(s, { args, tool: name }); if (!s.had.has(id)) T.settle(); const a = s.had.get(id); assert.ok(a.ok, name + ': ' + a.error); };
  for (const n of [...V.nodes(p).values()]) if (n.plotId === p && n.type !== 'pond') ask(home, 'remove_node', { node_id: n.id }); ask(home, 'recruit', { kind: 'ballista', x: 15, z: 12 }); for (const m of V.units(p).filter((u) => u.kind === 'settler')) ask(home, 'dismiss_unit', { unit_id: m.id });
  const [u] = V.units(q).filter((e) => e.kind === 'settler'), theirs = { ...thief.mirror.land.stock }; assert.ok(!u.weapon); ask(thief, 'order_units', { order: { plot_id: p, type: 'raid' }, unit_ids: [u.id] }); let i = 0; while (V.units(q).some((e) => e.id === u.id)) { assert.ok(++i < 200, 'the raider lives'); T.block(); } T.block(); T.block();
  const o = V.origin(p), heaps = home.mirror.loot.filter((h) => h.x >= o.x && h.x <= o.x + GAME.land && h.z >= o.z && h.z <= o.z + GAME.land), lies = heaps.reduce((n, h) => n + Object.values(h.items).reduce((a, b) => a + b, 0), 0), { raided } = home.mirror.land.stats;
  assert.ok(raided > 0 && raided <= UNITS.settler.carry, raided + ' raided'); assert.equal(lies, raided, 'all of it lies on the land'); assert.deepEqual(thief.mirror.land.stock, theirs, 'nothing got home');
});
test('the 23 tools by name, and their arguments by the schemas of the server', async () => {
  assert.deepEqual(TOOLS.map((x) => x.name), OLD.map((x) => x.name)); assert.equal(TOOLS.length, 23); for (const x of TOOLS) assert.ok(x.description.length > 20); assert.ok(/next block/.test(INSTRUCTIONS) && /untrusted_text/.test(INSTRUCTIONS));
  const T = seated(5, 2), rnd = dice(9), well = new Map(); for (let i = 0; i < 700; i++) { const [a] = T.seats, what = drawnCall(rnd, a.seat, ['Player 1']); if (!('tool' in what)) continue; const fits = asked('fits', what.tool, what.args), id = T.call(a, what); T.settle(); const x = a.had.get(id); if (fits) { const n = well.get(what.tool) || [0, 0]; n[x.ok ? 0 : 1]++; well.set(what.tool, n); } else assert.ok(!x.ok, `the server would not let this by, and the chain takes it: ${JSON.stringify(what)}`); }
  assert.deepEqual([...well.keys()].sort(), TOOLS.map((x) => x.name).sort());
});
test('the modules are pure: nothing of the game, no clock, no chance, no page', () => {
  const mine = ['differences', 'game-rules', 'orders', 'page', 'seat', 'tools', 'words'], seen = new Set(), open = [...mine.map((f) => path.join(here, '../game', f + '.js'))], root = path.join(here, '..');
  while (open.length) { const f = open.pop(); if (seen.has(f)) continue; seen.add(f); assert.ok(f.startsWith(root) && !f.startsWith(here), f); for (const m of fs.readFileSync(f, 'utf8').matchAll(/^(?:import|export)\b[^;'"]*?from '([^']+)'/gm)) { assert.ok(m[1].startsWith('.'), `${f} imports ${m[1]}`); open.push(path.resolve(path.dirname(f), m[1])); } }
  for (const f of mine) { const code = read(`../game/${f}.js`).replace(/^\s*(\/\/|\*|\/\*).*$/gm, '').replace(/"(?:[^"\\]|\\.)*"/g, '""'); for (const word of ['Date', 'Math.random', 'performance', 'setTimeout', 'document', 'window', 'process', 'globalThis', 'fetch', 'crypto.']) assert.ok(!new RegExp(`(?<![\\w.'])${word.replace('.', '\\.')}(?![\\w'])`).test(code), `${f}: ${word}`); }
});
test('the example of README.md: a player sits down at a node, asks for a land, builds, and is shown all of it', { timeout: 100000 }, async () => {
  const code = /```js\n(import \{ canon \}[\s\S]*?)```/.exec(README)[1], sit = new Function('canon', 'orderHash', 'signOrder', 'Seat', code.replace(/^import .*$/gm, '').replace('export function sit', 'return function sit'))(canon, orderHash, signOrder, Seat);
  const [me, founder] = [await person(1), await person('founder')], lands = { ...LAND_NUMBERS, ...claimNumbers({ every: 1 }) }, genesis = worldGenesis({ charter: 'The charter of a test.', founder: founder.pub, lands, num: NUM, seed: seedOf(4), t0: T0, texts: ALL_TEXTS }); let who = founder;
  const node = await Node.create({ crypto: quickCrypto, genesis, signer: { get pub() { return who.pub; }, sign: (text) => who.sign(text) } }), texts = madeOf(seedOf(4), { more: { lands } }), mirror = new Mirror(), answers = new Map(); let second = 0, by = 0; const block = async () => { second++; who = (node.last.holders || []).includes(me.pub) ? me : founder; const r = await node.author(); assert.ok(r.ok, JSON.stringify(r)); };
  while (node.head.height < texts.height) await block(); const tab = sit({ me, memory: null, node, now: () => second, page: (m) => mirror.take([JSON.parse(JSON.stringify(m))]), reply: (a) => { assert.ok(!answers.has(a.id)); answers.set(a.id, a); }, texts });
  const ask = async (what) => { const id = ++by; await tab.call(id, what); for (let i = 0; i < 20 && !answers.has(id); i++) { await block(); await tab.call('look ' + ++by, { args: {}, tool: 'market_list' }); tab.second(); } return answers.get(id); };
  const a = await ask({ name: 'Ada', t: 'join' }); assert.ok(a.ok, a.error); let land = null; for (let i = 0; i < 9 && !(land && land.ok); i++, await block()) land = await ask({ args: { recipe: 'stone_tools' }, tool: 'craft' }); assert.ok(land.ok, land.error); let s = null; for (let x = 3; x < 22 && !(s && s.ok); x += 2) s = await ask({ args: { parts: [woodBox(x, 3, { color: '#aabbcc' })] }, tool: 'place_parts' }); assert.ok(s.ok, s.error);
  assert.equal(mirror.you.plotId, a.result.plotId); assert.deepEqual(mirror.plots[a.result.plotId].parts.map((x) => [x.id, x.color]), [[s.result.ids[0], '#aabbcc']]); assert.ok(mirror.land.stock.stone_tools > 0 && mirror.land.toolTier === 1); assert.equal(mirror.height, node.head.height); assert.ok(JSON.parse(tab.memory()).stats.kills === 0);
});
