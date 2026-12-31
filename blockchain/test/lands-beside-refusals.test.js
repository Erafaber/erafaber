// Every refusal of the game, in the game and on the chain (blockchain/CONTRACT.md, "Row 12c3"): each `throw` of the old game that a call can reach is reached here by a call that goes to both, and both refuse it, in the
// same words or in those of a line of game/differences.js. The throws are recorded, as they were in its sources (lands-refusals.js): one that no case reaches and no reason excuses fails the test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Beside, atHand } from './lands-beside.js';
import { SAID } from '../game/differences.js';
import { GAME_THROWS } from './lands-refusals.js';
import { BARE, theirs } from './lands-seat.js';

const RICH = { bow: 1, brick: 30, clay: 20, coin: 40, crossbow: 1, crystal: 20, fiber: 30, food: 30, glass: 20, gold: 20, iron: 20, iron_tools: 1, plank: 40, rope: 20, stone: 60, wood: 90 };
/** Throws that no call of a player reaches: [the text or its beginning, why]. */
export const NEVER = [
  ['World: ', 'how a host makes a World'], ['loadState: ', 'a host that loads a World'], ['newSecret() ', 'a host without chance'], ['setReclaimRules: ', 'a host that sets rules'],
  ['Invalid public key', 'the key of a participant signs its orders: chain.js asks it'], ['WORLD_FULL', 'a claim: chain.claims says when it can be made (lands-page-seat.test.js)'],
  ['Unknown player', 'who holds no land is told so before anything else'], ['Unknown keeper input.', 'no keeper gives inputs on the chain'],
  ['order must be an object like', 'the command and the tool look at that before'], ['Give ids (array of part ids)', 'the tool looks at that before'], ['box must be an object {', 'the tool looks at that before'], ['offer must be an object', 'the command and the tool make a record of it'],
  ['Invalid command.', 'the game\'s host answers nothing; the chain in these words (lands-page-seat.test.js)'], ['This key has no land in this world.', 'the same'], ['Unknown command.', 'the same'],
  ['a blueprint can have at most', 'a land has no more parts than a blueprint may'],
  ['....shape is invalid', 'a blueprint is made of parts that stand'], ['....material is invalid', 'the same'], ['....... must be a finite number', 'the same'], ['....... must be between', 'the same'], ['....rot must be a finite number', 'the same'], ['....color must be null', 'the same'],
];
const box = (x, z, more = {}) => ({ material: 'wood', shape: 'box', sx: 1, sy: 1, sz: 1, x, y: 0, z, ...more }), tool = (name, args) => ({ args, tool: name });

test('every refusal of the game is refused on the chain, in words for a player', async (t) => {
  const hit = new Map(), bad = [], heard = (r, B) => {
    if (!r.game.ok) for (const x of GAME_THROWS) if (x.re.test(B.back(r.game.error))) hit.set(x, true);
    if (!r.here.ok && r.here.error !== r.game.error && BARE.test(theirs(r.here.error))) bad.push(['bare words', r.here.error, r.game.error]); for (const d of B.judged(r)) bad.push(d);
  };
  const lines = new Set(), over = (B) => { for (const id of B.shownLines) lines.add(id); }, open = async (seed, stock, n = 3) => { const B = await Beside.of(atHand(seed, n, stock)); const [p, q] = B.plots; return { B, ask: (what, who = p) => { const r = B.ask(who, what); heard(r, B); return r; }, p, q }; };
  /** A free spot of p's ground, and what stands there. */
  const spots = (B, p) => { const o = B.side(p).seat.page.world.origin(p), nodes = [...B.side(p).seat.page.world.nodes(p).values()].filter((n) => n.plotId === p).map((n) => ({ ...n, x: Math.round((n.x - o.x) * 100) / 100, z: Math.round((n.z - o.z) * 100) / 100 })), units = B.side(p).seat.page.world.units(p).map((u) => ({ ...u, x: u.x - o.x, z: u.z - o.z })), all = []; for (let z = 2; z < 23; z += 1.5) for (let x = 2; x < 23; x += 1.5) if ([...nodes, ...units, { x: 12, z: 12 }].every((n) => Math.hypot(n.x - x, n.z - z) > 3.2)) all.push([x, z]); return { all, nodes, units }; };

  // ---- a rich land: shapes, sizes, places
  { const { B, ask, p, q } = await open(4, RICH), S = spots(B, p), [[x, z], [x2, z2]] = S.all, tree = S.nodes.find((n) => n.type === 'tree' && n.x > 3 && n.x < 21 && n.z > 3 && n.z < 21), unit = S.units[0];
    for (const parts of ['x', [], Array(201).fill(box(1, 1)), [box(x, z, { hole: 1 })], [box(x, z, { shape: 'ball' })], [box(x, z, { material: 'food' })], [box(x, z, { x: 'a' })], [box(x, z, { sx: 0.01 })], [box(x, z, { gate: 1 })], [box(x, z, { color: 'red' })], [box(0.1, z)], [box(x, z, { sy: 7 })], [box(12, 12)], [box(tree.x, tree.z)], [box(x, z, { y: 3 })], ['u'], [box(x, z, { rot: 9999 })]]) ask(tool('place_parts', { parts }));
    ask(tool('place_parts', { parts: [box(x, z, { material: 'gold', sx: 3, sy: 5, sz: 3 })] })); ask(tool('build_station', { type: 'furnace', x, z })); ask(tool('place_parts', { parts: [box(x, z)] }));
    for (const a of [{}, { box: 7 }, { ids: 'x' }, { ids: ['p0'] }, { box: { x1: 1 } }, { box: { x1: 0, x2: 0.1, z1: 0, z2: 0.1 } }]) ask(tool('remove_parts', a));
    for (const a of [{ type: 'x', x, z }, { type: 'bed', x: 'a', z }, { rot: 45, type: 'bed', x, z }, { text: 'a', type: 'bed', x, z }, { type: 'sign', x: x2, z: z2, text: 7 }, { type: 'sign', x: x2, z: z2, text: 'x'.repeat(81) }, { type: 'bed', x: 0.1, z }, { type: 'bed', x: 12, z: 12 }, { type: 'bed', x: tree.x, z: tree.z }, { type: 'bed', x, z }]) ask(tool('build_station', a));
    ask(tool('place_parts', { parts: [box(x2, z2)] })); ask(tool('build_station', { type: 'bed', x: x2, z: z2 })); ask(tool('remove_station', { station_id: 'x' }));
    for (const a of [{ recipe: 'x' }, { recipe: 'plank', times: 0 }, { recipe: 'plank' }, { recipe: 'stone_tools', times: 100 }]) ask(tool('craft', a));
    for (const a of [{ x: 'a', z }, { x: tree.x, z: tree.z }, { x: tree.x + 2.2, z: tree.z }, { x, z }]) ask(tool('plant_tree', a)); ask(tool('remove_node', { node_id: 'x' })); const pond = S.nodes.find((n) => n.type === 'pond'); if (pond) ask(tool('remove_node', { node_id: pond.id }));
    for (const a of [{ name: 7 }, { name: ' ' }, { name: 'x'.repeat(41) }, { color: 'red' }, { stockpile: 4 }, { stockpile: { x: 0, z: 12 } }, { stockpile: { x: Math.max(1.5, x), z } }, { stockpile: { x: tree.x, z: tree.z } }]) ask(tool('set_land_info', a));
    for (const a of [{ name: 7 }, { name: '' }, { name: 'x'.repeat(61) }, { name: 'a', part_ids: [] }, { name: 'a', part_ids: ['x'] }]) ask(tool('save_blueprint', a));
    ask(tool('save_blueprint', { name: 'one' })); const [paper] = B.side(p).chain.land.blueprints; for (const a of [{ blueprint_id: 'x', x, z }, { blueprint_id: paper.id, rot: 45, x, z }, { blueprint_id: paper.id, x: 'a', z }, { blueprint_id: paper.id, x: 24, z: 24 }]) ask(tool('place_blueprint', a));
    for (const a of [{ kind: 'x' }, { kind: 'settler' }, { kind: 'animal', x: 99, z: 1 }, { kind: 'animal', x: tree.x, z: tree.z }]) ask(tool('recruit', a));
    const [u] = S.units, foe = B.side(p).seat.page.world.units(q)[0], order = (o, ids = [u.id]) => ask(tool('order_units', { order: o, unit_ids: ids })), wild = B.side(p).seat.page.world, lake = [...wild.nodes(q).values()].find((n) => n.type === 'pond');
    for (const o of [7, { type: 'x' }, { type: 'move', x: -1, z: 4 }, { type: 'gather' }, { node_id: 'n0', type: 'gather' }, { node_id: lake.id, type: 'gather' }, { plot_id: 99, type: 'raid' }, { plot_id: p, type: 'raid' }, { plot_id: B.W.plots.find((w) => !w.ownerId).id, type: 'raid' }, { type: 'attack' }, { target: { id: 'x', kind: 'x' }, type: 'attack' }, { target: { id: 'x', kind: 'unit' }, type: 'attack' }, { target: { id: u.id, kind: 'unit' }, type: 'attack' }, { target: { id: foe.id, kind: 'unit', plot_id: 1.5 }, type: 'attack' }]) order(o);
    ask({ order: 7, t: 'order', unitIds: [u.id] }); order({ type: 'idle' }, []); order({ type: 'idle' }, Array(101).fill(u.id)); order({ type: 'idle' }, ['x']);
    ask(tool('recruit', { kind: 'animal' })); ask(tool('recruit', { kind: 'ballista' })); const dog = B.side(p).seat.page.world.units(p).find((v) => v.kind === 'animal'), bow = B.side(p).seat.page.world.units(p).find((v) => v.kind === 'ballista'); order({ type: 'home' }, [bow.id]); order({ plot_id: q, type: 'raid' }, [dog.id]);
    for (const a of [{ unit_id: 'x', weapon: null }, { unit_id: dog.id, weapon: 'bow' }, { unit_id: u.id, weapon: 'axe' }, { unit_id: u.id, weapon: 'bow' }, { unit_id: S.units[1].id, weapon: 'bow' }]) ask(tool('equip_unit', a)); ask(tool('dismiss_unit', { unit_id: 'x' }));
    // the market
    for (const a of [{ give: 7 }, { give: { items: 7 } }, { give: { items: { x: 1 } } }, { give: { items: { wood: 0 } } }, { give: { blueprints: 'x' } }, { give: { blueprints: [paper.id, paper.id] } }, { want: 7 }, {}, { to: 7, want: { items: { wood: 1 } } }, { to: 'nobody', want: { items: { wood: 1 } } }, { to: 'Land 0', want: { items: { wood: 1 } } }, { give: { items: { wood: 1 } } }, { give: { items: { wood: 9999 } }, want: { items: { wood: 1 } } }, { give: { blueprints: ['x'] }, want: { items: { wood: 1 } } }]) ask(tool('market_offer', a), p);
    const mine = ask(tool('market_offer', { give: { items: { wood: 1 } }, to: 'Land 1', want: { items: { gold: 9000 } } })).here.result.id, r = B.plots[2]; for (const [a, w] of [['x', p], [mine, p], [mine, r], [mine, q]]) ask(tool('market_accept', { offer_id: a }), w); ask(tool('market_cancel', { offer_id: mine }), r);
    // the commands, and names of tools
    for (const c of [{ t: 'order', unitIds: 7, order: {} }, { t: 'order', unitIds: [], order: 7 }, { t: 'craft', recipe: 'plank', times: 0 }, { t: 'craft' }, { t: 'equip', unitId: u.id, weapon: 7 }, { t: 'station', type: 'bed', x: 'a' }, { op: 'offer', t: 'market' }, { op: 'x', t: 'market' }]) ask(c);
    ask(tool('x', {})); ask(tool('get_land', [])); over(B);
  }
  // ---- everything there is as much as there may be of it
  { const { B, ask, p, q } = await open(4, Object.fromEntries(Object.keys(RICH).map((k) => [k, 5000])), 3), S = spots(B, p), page = () => B.side(p).seat.page.world, stood = (k) => page().stations(p).find((s) => s.type === k), free = () => spots(B, p).all.filter(([a, b]) => page().stations(p).every((s) => Math.hypot(s.x - a, s.z - b) > 2.6)), row = (n, y, z) => Array.from({ length: n }, (_, i) => box(0.3 + (i % 100) * 0.2, z + Math.floor(i / 100) * 0.2, { sx: 0.1, sy: 0.1, sz: 0.1, y }));
    const put = (type, i = 0) => ask(tool('build_station', { type, x: free()[i][0], z: free()[i][1] }));
    for (const type of ['workbench', 'workbench', 'well']) put(type); const well = stood('well'), pond = [...page().nodes(p).values()].find((n) => n.plotId === p && n.type === 'pond'); if (pond) ask(tool('remove_node', { node_id: pond.id })); ask(tool('remove_station', { station_id: well.id }));
    ask(tool('craft', { recipe: 'plank' })); ask(tool('market_offer', { give: { items: { wood: 5 } }, want: { items: { gold: 1 } } })); ask(tool('craft', { recipe: 'plank' }));
    const [x, z] = free()[0]; ask(tool('recruit', { kind: 'ballista', x, z })); ask(tool('place_parts', { parts: [box(x, z)] })); ask(tool('build_station', { type: 'bed', x, z }));
    ask(tool('set_land_info', { stockpile: { x: well.x, z: well.z } })); ask(tool('set_land_info', { stockpile: { x: 11.8, z: 12 } })); ask(tool('set_land_info', { stockpile: { x: 12, z: 12 } }));
    // two of one weapon, one in hand and no room for it; a settler that is away
    const [u, v] = S.units; ask(tool('equip_unit', { unit_id: u.id, weapon: 'bow' })); ask(tool('equip_unit', { unit_id: u.id, weapon: null })); B.move(p, v.id, q); B.block(true); ask(tool('equip_unit', { unit_id: v.id, weapon: 'bow' })); ask(tool('set_land_info', { stockpile: { x: 11, z: 12 } }), q); B.move(p, v.id, p); B.block(true);
    B.struck(q); ask(tool('set_land_info', { stockpile: { x: 11, z: 12 } }), q);
    // as many units, nodes, offers, blueprints and parts as a land may have
    for (let i = 0; i < 30; i++) if (ask(tool('recruit', { kind: 'ballista' }), q).here.ok === false) break;
    for (const [a, b] of spots(B, p).all) if (!ask(tool('plant_bush', { x: a, z: b })).here.ok && page().nodes(p).size >= 24) break;
    for (const n of page().nodes(p).values()) if (n.plotId === p && ['reeds', 'clay_pit', 'sand_patch'].includes(n.type)) for (const d of [1, 1.15, 1.3, 1.5, 1.7]) { const o = page().origin(p); if (n.x - o.x + d < 23) ask(tool('plant_tree', { x: n.x - o.x + d, z: Math.max(0.5, n.z - o.z) })); }
    for (let i = 0; i < 21; i++) if (!ask(tool('market_offer', { give: { items: { wood: 1 } }, want: { items: { gold: 1 } } })).here.ok) break;
    for (let i = 0, y = 0; i < 4; i++, y += 0.1) ask(tool('place_parts', { parts: row(200, 0, 0.3 + i * 0.5) })); const parts = page().parts(p).length; assert.ok(parts > 100, 'parts stand: ' + parts);
    for (let i = 0; i < 51; i++) if (!ask(tool('save_blueprint', { name: 'all ' + i })).here.ok) break;
    ask(tool('place_parts', { parts: [box(1, 1, { sx: 0.2, sz: 0.2 })] }), q); for (let i = 0; i < 51; i++) if (!ask(tool('save_blueprint', { name: 'one ' + i }), q).here.ok) break;
    const r = B.plots[2]; ask(tool('place_parts', { parts: [box(1, 1, { sx: 0.2, sz: 0.2 })] }), r); ask(tool('place_parts', { parts: [box(23, 1, { sx: 0.2, sz: 0.2 })] }), r); const paper = ask(tool('save_blueprint', { name: 'one more' }), r).here, sold = paper.ok && ask(tool('market_offer', { give: { blueprints: [paper.result.id] }, want: { items: { wood: 1 } } }), r).here; assert.ok(sold.ok, 'a blueprint is for sale'); B.goods(r, { stone: 1 }); ask(tool('market_accept', { offer_id: sold.result.id }), q); over(B); }
  // ---- a poor land, and the storage of both ends of a trade
  { const { B, ask, p, q } = await open(9, null, 3), page = B.side(p).seat.page.world, S = spots(B, p), [u] = S.units, r = B.plots[2], vein = page.nodes(12); assert.ok(vein);
    ask(tool('build_station', { type: 'kiln', x: S.all[0][0], z: S.all[0][1] })); ask(tool('recruit', { kind: 'ballista' })); B.goods(p, { wood: 1 }); ask(tool('plant_tree', { x: S.all[0][0], z: S.all[0][1] })); B.goods(p, { stone: 9 });
    ask(tool('save_blueprint', { name: 'a' })); const iron = B.plots.flatMap((w) => [...page.nodes(w).values()]).concat(...Array.from({ length: 25 }, (_, w) => [...page.nodes(w).values()])).find((n) => n.type === 'iron_vein'); ask(tool('order_units', { order: { node_id: iron.id, type: 'gather' }, unit_ids: [u.id] }));
    B.goods(p, { wood: 180 }); B.goods(q, { gold: 150 }); B.block(true); const a = ask(tool('market_offer', { give: { items: { wood: 1 } }, want: { items: { gold: 100 } } })), b = ask(tool('market_offer', { give: { items: { wood: 60 } }, want: { items: { gold: 1 } } })); B.block(true); B.block(true); if (a.here.ok) ask(tool('market_accept', { offer_id: a.here.result.id }), q); if (b.here.ok) ask(tool('market_accept', { offer_id: b.here.result.id }), q);
    B.away(r); const foe = page.units(r)[0], tree = [...page.nodes(r).values()].find((n) => n.plotId === r && n.type === 'tree'); for (const o of [{ plot_id: r, type: 'raid' }, { target: { id: foe.id, kind: 'unit' }, type: 'attack' }, { node_id: tree.id, type: 'gather' }]) ask(tool('order_units', { order: o, unit_ids: [u.id] })); over(B); }
  t.diagnostic(`${hit.size} of ${GAME_THROWS.length} throws reached`);
  const left = GAME_THROWS.filter((x) => !hit.has(x) && !NEVER.some(([s]) => (s === '...' ? x.text === s : x.text.startsWith(s))));
  assert.deepEqual(bad, []); assert.deepEqual(left.map((x) => `${x.file} ${x.line}: ${x.text}`), []);
  assert.deepEqual(SAID.map((x) => x.id).filter((id) => !lines.has('said ' + id)), [], 'every line of the refusals in other words is shown by a case');
  // (a pattern that nothing excuses is found, and a reason that excuses nothing is one too many)
  assert.deepEqual(NEVER.filter(([s]) => !GAME_THROWS.some((x) => !hit.has(x) && (s === '...' ? x.text === s : x.text.startsWith(s)))), []); assert.ok(hit.size > 130);
});
