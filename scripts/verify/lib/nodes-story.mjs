// What the people of scenarios/chain.mjs do in the World of lib/nodes-play.mjs: they claim their lands, build, craft, trade, fight, give their things names that try to harm, two of them go away, and the others vote for another rule about lands left alone.
import { CLAIMS, CLAIMS_INBOX, CLAIMS_NAME, CLAIMS_REACH, ERA } from '../../../blockchain/game/lands.js';
import { NAME_TRICKS, drawnCall } from '../../../blockchain/test/lands-seat.js';
import { dice } from '../../../blockchain/test/lands-war.js';

/** The people: five who stay, one who builds something and goes, one who only claims. `long`: a name of the most characters there can be, and one that differs from it by capitals alone. */
const long = 'aaaaaaaaaaaaaaaa bbb';
export const NAMES = ['Ana', 'Beto', 'Caio', long, long.toUpperCase(), '\u0264', '\ua7cb'];
/** What each is called then: of two that differ by capitals the second has a number; two letters that only a newer table of capitals takes for one stay two. */
export const CALLED = ['Ana', 'Beto', 'Caio', long, 'A'.repeat(16) + ' 2', '\u0264', '\ua7cb'];
export const RENAME = { asked: 'd'.repeat(19) + ' xyz', called: 'd'.repeat(19) };
/** Blocks a land with nothing on it may be left alone: by the rule the World begins with (the game's own number), and by the one they vote for. */
export const AWAY = { every: 5, voted: 30 };
const RULE = 'let A = C.away; let all', VOTES = 5, SEED = 4242;

const land = (p) => p.seat.page.plot, view = (p) => p.seat.page.world;
export const units = (p) => view(p).units(land(p));
export const nameOf = (P, p) => view(P.people[0]).reader.playerOf(p.who.pub);
export const holds = (P, p) => P.node.read(`${CLAIMS}/of/${p.who.pub}`) !== undefined;
/** The middle of a free piece of p's land, `side` long: where there is most room. (Which land each has is drawn from the hash of the genesis, and with it every tree.) */
function free(p, side) {
  const V = view(p), o = V.origin(land(p)), things = [...[...V.nodes(land(p)).values()].map((n) => [n.x - o.x, n.z - o.z, 2]), [12, 12, 2.6], ...V.stations(land(p)).map((s) => [s.x, s.z, 2]), ...V.parts(land(p)).map((q) => [q.x, q.z, 2]), ...units(p).map((u) => [u.x - o.x, u.z - o.z, 1])];
  let best = null, most = 0; const lo = 1 + side, hi = 24 - lo; for (let x = lo; x <= hi; x += 0.5) for (let z = lo; z <= hi; z += 0.5) { const room = Math.min(...things.map(([a, b, far]) => Math.hypot(a - x, b - z) - far - side * 0.5)); if (room > most) { best = { x, z }; most = room; } }
  if (best === null) throw new Error('no free place on the land'); return best;
}
const box = (at, more) => ({ material: 'wood', rot: 0, shape: 'box', sx: 1, sy: 1, sz: 0.4, y: 0, ...at, ...more });

/** Plays it all: {called: everybody's name after the claims, goes, stays: the two who go away, harmful: what another's AI is told of the land with such a name, held: [height, does the one hold a land, does the other] round the vote, left: the last block in which the two were there, offer: the
 * two answers of those who took one offer, renamed, told: what the page of the one who lost the land says when he is back, vote: the proposal once it is decided}. */
export async function story(P) {
  const [ana, beto, caio, dora, edu, stays, goes] = P.people, S = { goes, stays };
  const good = async (p, tool, args) => { const a = await P.tool(p, tool, args); if (!a.ok) throw new Error(`${tool} ${JSON.stringify(args)}: ${a.error}`); return a.result; };
  // all ask at once; one is drawn a block, and the others ask again
  for (let i = 0; P.people.some((p) => land(p) === null); i++) { if (i > 40) throw new Error('not everybody has a land'); await P.all(P.people.filter((p) => land(p) === null).map((p) => [p, { name: p.name, t: 'join' }])); }
  for (const p of P.people) for (let i = 0; ; i++) { const a = await P.tool(p, 'place_parts', { dry_run: true, parts: [box(free(p, 1))] }); if (a.ok) break; if (i > 40) throw new Error(a.error); await P.block(); }
  S.called = P.people.map((p) => nameOf(P, p));
  // one leaves something that stands, one leaves nothing
  await good(stays, 'build_station', { type: 'campfire', ...free(stays, 2) }); for (const p of [stays, goes]) p.here = false; S.left = P.height;

  // she makes room, whatever land she drew
  { const all = (await good(ana, 'get_land', {})).nodes, tree = all.find((n) => n.type === 'tree'), away = all.filter((n) => n !== tree && n.type !== 'pond' && n.z > 11);
    for (const n of away) await good(ana, 'remove_node', { node_id: n.id }); }
  await good(ana, 'build_station', { type: 'workbench', ...free(ana, 2) });
  await good(ana, 'build_station', { type: 'bed', ...free(ana, 2) });
  await P.all([[ana, { args: { recipe: 'bow' }, tool: 'craft' }], [beto, { args: { recipe: 'stone_tools' }, tool: 'craft' }], [caio, { args: { recipe: 'stone_tools' }, tool: 'craft' }]]);
  const settler = await good(ana, 'recruit', { kind: 'settler' }); await good(ana, 'equip_unit', { unit_id: settler.id, weapon: 'bow' });
  const wall = free(ana, 3), built = await good(ana, 'place_parts', { parts: [box(wall, { sx: 3 }), box(wall, { sx: 3, y: 1 }), box({ x: wall.x, z: wall.z + 1 }, { gate: true, sx: 1.6, sy: 1.8 })] });
  const plan = await good(ana, 'save_blueprint', { name: 'Wall', part_ids: built.ids.slice(0, 2) }); await good(ana, 'place_blueprint', { blueprint_id: plan.id, ...free(ana, 3) }); await good(ana, 'remove_parts', { ids: [built.ids[1]] });
  const tree = (await good(ana, 'get_land', {})).nodes.find((n) => n.type === 'tree'); await good(ana, 'remove_node', { node_id: tree.id }); await good(ana, 'plant_tree', free(ana, 2));
  // a refusal the land itself gives: a page does not see that somebody else is quicker
  const offer = await good(ana, 'market_offer', { give: { items: { plank: 5 } }, want: { items: { stone: 3 } } }); await P.block();
  S.offer = await P.all([beto, caio].map((p) => [p, { args: { offer_id: offer.id }, tool: 'market_accept' }]));
  await good(beto, 'market_offer', { give: { items: { stone: 2 } }, to: 'Ana', want: {} }); const kept = await good(caio, 'market_offer', { give: { items: { food: 1 } }, want: { items: { gold: 1 } } }); await good(caio, 'market_cancel', { offer_id: kept.id });
  // to work and to war
  const near = (await good(beto, 'get_land', {})).nodes.find((n) => n.type === 'tree'), ids = (p) => units(p).map((u) => u.id), post = units(caio)[0];
  await good(beto, 'order_units', { order: { node_id: near.id, type: 'gather' }, unit_ids: ids(beto) }); await good(caio, 'order_units', { order: { type: 'guard', x: post.x, z: post.z }, unit_ids: ids(caio).slice(0, 1) }); await good(caio, 'order_units', { order: { plot_id: land(beto), type: 'raid' }, unit_ids: ids(caio).slice(1) });
  await good(ana, 'order_units', { order: { target: { id: units(caio)[0].id, kind: 'unit' }, type: 'attack' }, unit_ids: [settler.id] });
  // names that try to harm
  await good(dora, 'set_land_info', { description: NAME_TRICKS.join(' '), name: NAME_TRICKS[1] }); const renamed = await P.ask(edu, { name: RENAME.asked, t: 'join' }); if (!renamed.ok) throw new Error(renamed.error);
  S.renamed = nameOf(P, edu); S.harmful = (await good(beto, 'get_world', {})).lands.find((l) => l.id === land(dora));

  // anything a player can say, right or wrong, and the vote among it
  const rnd = dice(SEED), five = [ana, beto, caio, dora, edu], anything = async (blocks) => { for (let i = 0; i < blocks; i++) { for (const p of five) if (rnd(100) < 45) P.say(p, drawnCall(rnd, p.seat, P.people.map((q) => q.name))); await P.block(); S.held.push([P.height, holds(P, stays), holds(P, goes)]); } }; S.held = [];
  await anything(12);
  const source = P.programs.claims; if (source.split(RULE).length !== 2) throw new Error('the rule about lands left alone is written otherwise now');
  const changed = source.replace(RULE, `let A = C.away; A.empty = ${AWAY.voted}; let all`);
  S.proposed = P.height + 1; await P.order(beto, { era: ERA, every: true, inbox: CLAIMS_INBOX, kind: 'propose', name: CLAIMS_NAME, reach: CLAIMS_REACH, size: 'rule', source: changed }); await P.block();
  for (const p of five.slice(0, VOTES)) await P.order(p, { choice: 'yes', kind: 'ballot', proposal: 1 }); await P.block();
  S.vote = await P.node.proposal(1); if (S.vote.at > P.height + 60) throw new Error('the vote is in force only at block ' + S.vote.at);
  while (P.height < S.vote.at + 2 * AWAY.every + 1) await anything(1);
  await anything(Math.max(0, 128 - P.height)); await P.until('answers to all', () => five.every((p) => p.seat.waiting === 0), 60);
  // the one who left nothing comes back
  S.told = P.sits(goes).filter((m) => m?.kind === 'notice').map((m) => m.text);
  return S;
}
