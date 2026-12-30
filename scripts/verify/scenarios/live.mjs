// (live) The game's own host over the network, without a browser: the command behind `npm start`, with a World for tests, on a free port and a folder of its own; two players at its /relay, each with the page's World module,
// a storage, a key and a link of his own (blockchain/test/shared-live.js), on real sockets and the computer's clock. What is asked: a land each, and what each is told of both; an order by the page and by the AI's tools,
// done in the World and seen by the other; what one key may not do to the other's land, through the tools and by orders signed past the page, as both nodes tell it; and the AI's helper, which knows of nothing before it is linked.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { canon } from '../../../blockchain/src/canon.js';
import { LAND } from '../../../blockchain/game/lands.js';
import { TOOLS } from '../../../blockchain/game/game-rules.js';
import { START } from '../../../blockchain/game/rules.js';
import { Mirror } from '../../../blockchain/game/page.js';
import { worldData } from '../../../blockchain/tab/data.mjs';
import { LivePage, until } from '../../../blockchain/test/shared-live.js';
import { spawnHelper } from '../lib/ai-helper.mjs';
import { devHost, pinOf } from '../lib/chain-site-lib.mjs';
import { freePort } from '../lib/chain-world-lib.mjs';
import { Report } from '../lib/check.mjs';
import { ORIGINS, box, costOf } from '../lib/rules-numbers.mjs';
import { dist } from '../lib/rules-world.mjs';

export const name = 'live';
export const description = 'npm start\'s command on a free port: two players over its relay, a land each, orders and the AI\'s tools, no cross-land edits';

const COME_MS = 40000, LAND_MS = 60000;   // a page that opens is in the World; it has a land that has begun
const DONE_MS = 6000;                     // an order is in a block that both have: a block a second, as the old game's checks asked
const BITS = 8;                           // the work for a stamp in a World for tests (scripts/dev-host.mjs)
const ids = (list) => list.map((x) => x.id).sort();

/** What a page that opens now is told of the World: {you, plots, units, nodes, land}. */
const seen = (p) => new Mirror().take(JSON.parse(JSON.stringify(p.world.player.open())));
/** A point of the land at least 2.5 from all that stands on it. */
function free(m, plot, avoid = []) {
  const o = ORIGINS[plot], g = m.plots[plot], things = [...[...m.nodes.values()].filter((n) => n.plotId === plot).map((n) => ({ x: n.x - o.x, z: n.z - o.z })), ...g.stations, ...g.parts, g.stockpile, ...avoid];
  for (let x = 2; x <= 22; x += 0.5) for (let z = 2; z <= 22; z += 0.5) if (things.every((t) => dist(t, { x, z }) > 2.5)) return { x, z }; throw new Error(`no free spot on land ${plot}`);
}

export async function run() {
  const r = new Report(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-live-')), host = devHost(path.join(tmp, 'world'), await freePort()), pages = [], fates = new Map(); let helper = null;
  try {
    await host.start(); const page = await fetch(host.url); r.equal('the host gives the page: HTTP', page.status, 200); r.ok('... which is the game', /Enter the World/.test(await page.text()));
    const pin = pinOf(host), data = worldData('test'), url = host.url.replace('http', 'ws') + 'relay';
    const come = async (name) => { const p = await LivePage.make({ bits: BITS, data, name, pin, url }); pages.push(p); await p.open(); await until(`${name} in the World`, () => p.told !== null && p.told.coming === '', COME_MS); await until(`a land for ${name}`, () => p.plot !== null, LAND_MS); const { seat } = p.world.player, heard = seat.heard.bind(seat); seat.heard = (w, now) => { for (const o of w.orders ?? (w.blocks ?? []).flatMap((b) => b.orders)) fates.set(`${name} ${o.hash}`, o); return heard(w, now); }; return p; };
    const [A, B] = await Promise.all([come('Ana'), come('Bea')]), begun = (p, q) => p.world.player.seat.page.world.reader.begun(q.plot); await until('both lands begun, at both', () => pages.every((p) => pages.every((q) => begun(p, q))), LAND_MS);
    r.metric('lands', [A.plot, B.plot]);

    // what each is told when he opens the page
    const a = seen(A), b = seen(B), at = (m, plot) => [...m.units.values()].filter((u) => u.plotId === plot);
    r.ok('the page is told who and where it is, the numbers, the World and its land', a.you.id === A.signer.pub && a.you.plotId === A.plot && a.plots.length > 1 && a.plots[A.plot].ownerName === 'Ana' && a.land !== null, a.you);
    r.equal('fresh land starts with START.STOCK', [a.land.stock, b.land.stock], [START.STOCK, START.STOCK]); r.ok('the two players got different lands', A.plot !== B.plot, [A.plot, B.plot]); r.equal('own settlers, as both are told', [at(a, A.plot), at(b, A.plot), at(b, B.plot)].map((l) => l.length), Array(3).fill(START.SETTLERS));

    // an order by the page's own command, seen at the other's
    const o = ORIGINS[A.plot], [unit] = at(a, A.plot), [his] = at(b, B.plot), goal = [{ x: o.x + 3, z: o.z + 3 }, { x: o.x + 21, z: o.z + 21 }].sort((p, q) => dist(q, unit) - dist(p, unit))[0], of = (p, id) => seen(p).units.get(id);
    A.world.take({ order: { type: 'move', ...goal }, t: 'order', unitIds: [unit.id] }); await until('the unit walks, at both', () => pages.every((p) => dist(of(p, unit.id), unit) >= 1), DONE_MS).catch(() => {}); r.atLeast('unit moved after an order of the page, as both are told (units)', +Math.min(...pages.map((p) => dist(of(p, unit.id), unit))).toFixed(2), 1);
    r.equal('the order is the World\'s', [of(B, unit.id).order?.type, dist(of(B, unit.id).order, goal) < 0.01], ['move', true]);

    // the AI's tools at the seat
    const land = await A.tool('get_land', {}); r.ok('get_land ok', land.ok, land.error); r.equal('get_land is my land', land.result?.land.id, A.plot); r.equal('get_land stock', land.result?.stock, START.STOCK);
    const spot = free(a, A.plot, [{ x: goal.x - o.x, z: goal.z - o.z }]), part = box(spot.x, 0, spot.z, 0.8, 1, 0.8), cost = costOf([part]).wood, dry = await A.tool('place_parts', { dry_run: true, parts: [part] }); r.ok('place_parts dry run prices the part', dry.ok && dry.result.placed === 0 && dry.result.cost.wood === cost && cost >= 1, dry);
    r.equal('dry run kept the stock', seen(A).land.stock.wood, START.STOCK.wood); const real = await A.tool('place_parts', { parts: [part] }); r.ok('place_parts real call placed it', real.ok && real.result.placed === 1, real);
    await until('the part at Bea\'s', () => seen(B).plots[A.plot].parts.length === 1, DONE_MS).catch(() => {}); r.equal('the part is on the land, as both are told', pages.map((p) => ids(seen(p).plots[A.plot].parts)), [real.result?.ids, real.result?.ids]); r.equal('stock charged', seen(A).land.stock.wood, START.STOCK.wood - cost);
    const bad = await A.tool('craft', { recipe: 'plank' }); r.ok('craft without a workbench is refused, in words', !bad.ok && /workbench/.test(bad.error), bad); const made = await A.tool('craft', { recipe: 'stone_tools' }); r.ok('craft stone_tools', made.ok && made.result.made?.stone_tools === 1, made);

    // what one may not do to the other's land: asked of the tools, then signed past the page with the key he has
    const there = await B.tool('place_parts', { parts: [{ ...part, ...free(b, B.plot) }] }); r.ok('B places a part on its own land', there.ok, there.error); const [id] = there.result?.ids ?? [], node = [...b.nodes.values()].find((n) => n.plotId === B.plot && n.type === 'tree'); await until('Bea\'s part at Ana\'s', () => seen(A).plots[B.plot].parts.length === 1, DONE_MS).catch(() => {});
    const no = async (what, tool, args, words = /not on(e of)? your/) => { const x = await A.tool(tool, args); r.ok(what, !x.ok && words.test(x.error), x); };
    await no('A cannot remove B\'s part', 'remove_parts', { ids: [id] }); await no('A cannot order B\'s unit', 'order_units', { order: { type: 'idle' }, unit_ids: [his.id] }); await no('A cannot dismiss B\'s unit', 'dismiss_unit', { unit_id: his.id }); await no('A cannot remove B\'s node', 'remove_node', { node_id: node.id });
    const aside = await A.tool('place_parts', { parts: [part], plot_id: B.plot }); r.ok('a tool that is told another land\'s number still acts on A\'s own', aside.ok && aside.result.ids.every((k) => k.startsWith(`p${A.plot}.`)), aside);
    const before = seen(B), frame = { x: 5e4, z: 5e4 }, program = `${LAND}.${B.signer.pub}`, forged = { 'an order to its unit': ['order', { order: { type: 'move', ...frame }, units: [his.id] }], 'its unit sent away': ['build', { type: 'dismiss', unit: his.id }], 'its part taken down': ['build', { parts: [[0, id]], type: 'remove' }], 'its node taken': ['build', { node: node.id, type: 'unnode' }], 'its goods crafted': ['craft', { recipe: 'stone_tools', times: 1 }], 'its goods sold': ['trade', { give: { wood: 1 }, type: 'offer', want: {} }] };
    const signed = await Promise.all(Object.entries(forged).map(async ([what, [entry, input]]) => [what, await A.world.player.keeper.order({ entry, input: canon(input), kind: 'call', program })])), fate = (p, x) => fates.get(`${p.name} ${x.hash}`);
    await until('what became of them, at both', () => signed.every(([, x]) => !x.ok || pages.every((p) => fate(p, x))), DONE_MS).catch(() => {}); const holder = (x) => x !== undefined && x.ending !== 0;
    for (const [what, x] of signed) r.ok(`B's land refuses what A's key signs: ${what}`, x.ok && pages.every((p) => holder(fate(p, x))) && /holder|holds|participant|not yours|own/i.test(fate(B, x).text), x.ok ? pages.map((p) => fate(p, x) ?? 'in no block') : x);
    for (const p of pages) { const now = seen(p), g = now.plots[B.plot], u = now.units.get(his.id), who = p.name; r.equal(`at ${who}'s, B's land has its part, its people, its tree`, [ids(g.parts), at(now, B.plot).length, now.nodes.has(node.id)], [[id], START.SETTLERS, true]); r.ok(`at ${who}'s, B's unit took no order of A`, u !== undefined && u.order?.type !== 'move', u?.order); }
    r.equal('B\'s goods are as they were', seen(B).land.stock, before.land.stock);
    r.ok('both have one World', await until('one block at one height', () => { const h = Math.min(...pages.map((p) => p.node.head.height)); return new Set(pages.map((p) => p.node.hashAt(h))).size === 1; }, DONE_MS).then(() => true, () => false));

    // the player's AI, before it is linked: its helper says what the game is and how to link, and does nothing
    helper = spawnHelper('helper', { range: [await freePort()] }); await helper.ready; const init = await helper.rpc('initialize', { capabilities: {}, clientInfo: { name: 'verify', version: '1' }, protocolVersion: '2025-06-18' }); r.equal('helper: server name', init.result?.serverInfo?.name, 'erafaber'); r.atLeast('helper: instructions length', init.result?.instructions?.length ?? 0, 500);
    helper.notify('notifications/initialized'); const names = ((await helper.rpc('tools/list')).result?.tools ?? []).map((t) => t.name); r.equal('helper: tools/list has every tool of the game, and pair', [...names].sort(), [...TOOLS.map((t) => t.name), 'pair'].sort());
    const early = await helper.call('get_land'); r.ok('helper: without a code no tool reaches a land', early.isError && /pair/i.test(early.text), early.text); const guess = await helper.call('pair', { code: 'AAAA-AAAA' }); const extra = await helper.call('place_parts', { parts: [part], plot_id: B.plot }); r.ok('helper: an extra plot_id argument is rejected before anything goes out', extra.isError && /plot_id/.test(extra.text), extra.text); r.ok('helper: a wrong code links nothing', guess.isError && (await helper.call('get_land')).isError, guess.text);
  } catch (e) { r.ok('the play goes to its end', false, String(e?.stack ?? e).slice(0, 700)); } finally {
    helper?.child.kill(); for (const p of pages) p.close(); await host.stop(); fs.rmSync(tmp, { force: true, recursive: true });
  }
  return r.result();
}
