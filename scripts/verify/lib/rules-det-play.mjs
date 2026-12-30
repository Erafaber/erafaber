// The play of scenarios/determinism.mjs, the same file in a thread of Node and in a worker of Chromium: it imports nothing. A World of the chain from its genesis on a real node (blockchain/src/node.js), every order signed by
// its player's own key, every block by whoever's turn it is; seven players play it for twenty minutes through their seats (blockchain/game/seat.js) by the AI's tools and the page's commands. What is asked depends on the
// second and on what the messages made of the World, so two runs that are the same World ask the same.
//
//   play(m, x, o) -> {heads: [[height, state digest, digest of all answers and messages]], log, kinds, care, points, opened, ...}
//     m   the chain's modules: {canon, chain, crypto, genesis, lands, page, seat, Node, MemoryStorage};  x   {charter, lands, num, seed, texts}
//     o   restart: the node ends at three points and another is loaded from its storage, one of them with shots in flight; save: second at which the storage is given out; blocks: the blocks after it too
//         nudge: one goal of one unit is 0.0001 off; capture: heights at which the whole state is given out, until: the height after which the play stops
//   goOn(m, x, storage, blocks) -> {start, heads}   a node loaded from such a storage takes the blocks after it
//   parted(a, b) -> null or {keys, first: {key, path, a, b}}: where two states (lists of [key, text]) part
export const SECONDS = 1200, SAVE_AT = 500, NUDGE_AT = 40, IDLE = 300;
/** Blocks behind the head that a node still knows when it is started again. */
export const BEHIND = 100;
export const NAMES = { A: 'Ana', B: 'Beto', C: 'Caio', D: 'aaaaaaaaaaaaaaaa bbb', E: 'AAAAAAAAAAAAAAAA BBB', F: '\u0264', G: '\uA7CB' };
export const RENAMED = 'ddddddddddddddddddd xyz';

const J = JSON.stringify, copy = (v) => JSON.parse(J(v)), tool = (name, args = {}) => ({ args, tool: name }), wood = (x, y, z, sx, sy, sz, more = {}) => ({ material: 'wood', shape: 'box', sx, sy, sz, x, y, z, ...more });
const plain = (text) => text.replace(/[^\x00-\x7f]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')), near = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

export async function play(m, x, o = {}) {
  const ed = m.crypto.ed25519, digest = (text) => m.crypto.hash(plain(text)), founder = await ed.signer(m.crypto.hash('determinism founder')), P = [];
  const genesis = m.genesis.worldGenesis({ charter: x.charter, founder: founder.pub, lands: x.lands, num: x.num, seed: x.seed, t0: 1750000000000, texts: x.texts }), gh = m.chain.genesisHash(genesis);
  let writer = founder, node = null, told = null, storage = new m.MemoryStorage(), second = 0, calls = 0; const signer = { get pub() { return writer.pub; }, sign: (text) => writer.sign(text) }, own = () => ({ crypto: ed, genesis, signer, storage }), hear = () => node.listen((w) => { told = copy(w); });
  node = await m.Node.create(own()); hear(); while ((node.read('chain.claims/sealed') ?? null) === null) { const r = await node.author(); if (!r.ok || node.head.height > 100) throw new Error('the World does not open: ' + J(r)); }
  const texts = new m.lands.Lands({ ...x.texts, terrain: m.genesis.terrainText({ lands: x.lands, num: x.num, seed: x.seed, text: x.texts.terrain }) }), head = () => ({ genesis: gh, hash: node.head.hash, height: node.head.height });
  for (const [k, name] of Object.entries(NAMES)) { const who = await ed.signer(m.crypto.hash('determinism ' + k)), p = { away: false, k, mirror: new m.page.Mirror(), name, seat: new m.seat.Seat({ get: (key) => node.read(key), memory: null, texts, who: who.pub }), who }; p.mirror.take(copy(p.seat.open(head()))); P.push(p); }
  const of = Object.fromEntries(P.map((p) => [p.k, p])), out = { blocks: [], captures: {}, care: {}, heads: [], kinds: {}, log: [], opened: node.head.height, orders: 0, points: [], save: null }, asked = new Map(), caring = new Map(); let lines = [];

  // ---- one block: what each seat signs, the block of whoever's turn it is, what each page is told of it
  const answered = (p, list) => { for (const a of list) { const q = asked.get(a.id); asked.delete(a.id); lines.push(J([a.id, a.ok, a.ok ? a.result : a.error])); if (q !== undefined) { out.log.push(`${q.t} ${q.what}: ${a.ok ? 'ok' : a.error}`); q.then?.(a); } } if (p.seat.lastError) throw p.seat.lastError; };
  const ask = (k, what, call, then = null) => { const p = of[k], id = 'c' + ++calls; asked.set(id, { t: second, then, what: `${k} ${what}` }); answered(p, p.seat.call(id, copy(call), second)); };
  async function block() {
    for (const p of P) {
      if (p.away) continue; const n = p.seat.next(second); answered(p, n.answers);
      for (const q of n.orders) { const order = await m.chain.signOrder(p.who, gh, await node.nextSeq(p.who.pub), { entry: q.entry, input: m.canon.canon(q.input), kind: 'call', program: q.program }); p.seat.signed(q.key, m.chain.orderHash(order)); const r = await node.submit(order); if (!r.ok) throw new Error('an order is not taken: ' + J(r)); out.orders++; }
    }
    const holders = node.last.holders ?? []; writer = P.find((p) => holders.includes(p.who.pub) && node.waitOf(p.who.pub) === 1)?.who ?? founder;
    const r = await node.author(); if (!r.ok) throw new Error('no block: ' + J(r)); second++; if (out.save !== null && o.blocks) out.blocks.push(r.text); lines.push(J(told.orders));
    for (const p of P) { if (p.gone) continue; const s = p.seat.heard(copy(told), second), was = p.mirror.events.length; lines.push(J([s.states, s.messages])); p.mirror.take(copy(s.states)).take(copy(s.messages)); if (p === of.A) for (const e of p.mirror.events.slice(was)) out.kinds[e.kind] = (out.kinds[e.kind] ?? 0) + 1; answered(p, s.answers); }
    for (const u of of.A.mirror.units.values()) { const now = /^(drink|eat|sleep)/.exec(u.state)?.[1] ?? null; if (now !== null && caring.get(u.id) !== now) out.care[now] = (out.care[now] ?? 0) + 1; caring.set(u.id, now); }
    out.heads.push([node.head.height, node.head.state, digest(lines.join('\n'))]); lines = []; if (o.capture?.includes(node.head.height)) out.captures[node.head.height] = JSON.parse(node.snapshotText()).pairs;
  }

  // ---- what a player sees of the World
  const M = of.A.mirror, plot = (k) => of[k].seat.page.plot, corner = (k) => ({ x: 12 + 36 * (plot(k) % 5), z: 12 + 36 * Math.floor(plot(k) / 5) }), crew = (k, kind = 'settler') => [...M.units.values()].filter((u) => u.plotId === plot(k) && u.kind === kind), nodes = (k, type) => [...M.nodes.values()].filter((n) => n.plotId === plot(k) && (type === null || (n.type === type && n.amount > 0))), ids = (l) => l.map((u) => u.id);
  const send = (k, what, units, order) => ask(k, what, tool('order_units', { order, unit_ids: ids(units) })), offered = (k, f = () => true) => M.offers.find((q) => q.sellerId === of[k].who.pub && f(q));
  /** The first place of i's land with room for w by d and a way round it: its middle, in the land's own places. */
  const room = (k, w, d) => {
    const c = corner(k), g = M.plots[plot(k)], things = [...[...nodes(k, null), ...M.units.values()].map((n) => ({ r: 1.5, x: n.x - c.x, z: n.z - c.z })), { r: 2.5, ...g.stockpile }, ...g.stations.map((s) => ({ r: 2.5, x: s.x, z: s.z })), ...g.parts.map((q) => ({ r: 0.7 + Math.max(q.sx, q.sz) / 2, x: q.x, z: q.z }))];
    for (let z = 1.5 + d / 2; z <= 22.5 - d / 2; z += 0.5) for (let x = 1.5 + w / 2; x <= 22.5 - w / 2; x += 0.5) if (things.every((q) => Math.abs(q.x - x) > w / 2 + q.r || Math.abs(q.z - z) > d / 2 + q.r)) return { x, z }; return { x: 2, z: 2 };   // (the land says what is in the way)
  };
  const station = (k, type) => ask(k, `builds a ${type}`, { rot: 90, t: 'station', type, ...room(k, 3, 3) });

  // ---- what is done, by the second
  const steps = {
    0() {
      for (const k of ['A', 'C']) for (const n of nodes(k, null)) if (!['bush', 'pond', 'tree'].includes(n.type)) ask(k, 'clears its ground', tool('remove_node', { node_id: n.id }));
      const [a1, a2, a3] = crew('A'), [b1] = crew('B'), at = corner('B'), c = corner('C'), wild = [...M.nodes.values()].filter((n) => n.plotId === null && n.type === 'tree').sort((p, q) => near(p, c) - near(q, c) || (p.id < q.id ? -1 : 1))[0];
      send('A', 'gathers wood', [a1, a2], { node_id: nodes('A', 'tree')[0].id, type: 'gather' }); send('A', 'picks fruit', [a3], { node_id: nodes('A', 'bush')[0].id, type: 'gather' });
      ask('B', 'equips a bow', tool('equip_unit', { unit_id: b1.id, weapon: 'bow' })); send('B', 'guards', [b1], { type: 'guard', x: at.x + 12, z: at.z + 15 }); send('C', 'goes to the wild', crew('C'), { node_id: wild.id, type: 'gather' });
    },
    10() { ask('A', 'crafts stone tools by hand', tool('craft', { recipe: 'stone_tools' })); },
    20() { ask('B', 'takes a name that is taken', { name: ' ANA ', t: 'join' }); for (const k of ['F', 'G']) of[k].away = true; },
    30() { const w = room('A', 8, 0.5); ask('A', 'builds a wall and a gate', tool('place_parts', { parts: [wood(w.x - 0.8, 0, w.z, 6, 1.8, 0.3), wood(w.x + 3, 0, w.z, 1.6, 1.8, 0.3, { gate: true }), wood(w.x - 3, 1.8, w.z, 1, 0.3, 0.3, { rot: -0.0004 }), wood(w.x, 1.8, w.z, 1, 0.3, 0.3, { rot: 359.9997 })] })); },
    33() { station('A', 'workbench'); station('C', 'campfire'); },
    [NUDGE_AT]() { const [d1] = crew('D'), c = corner('D'); send('D', 'walks', [d1], { type: 'move', x: c.x + 4 + (o.nudge ? 0.0001 : 0), z: c.z + 20 }); },
    60() { send('B', 'raids A', crew('B').slice(1), { plot_id: plot('A'), type: 'raid' }); ask('A', 'sends away whom it does not have', tool('dismiss_unit', { unit_id: 'u0.0' })); },
    80() { ask('D', 'takes another name', { name: RENAMED, t: 'join' }); },
    120() { const [a1] = crew('A'), foe = crew('B').sort((p, q) => near(p, a1) - near(q, a1))[0]; ask('A', 'equips a bow', tool('equip_unit', { unit_id: a1.id, weapon: 'bow' })); send('A', 'strikes', [a1], { target: { id: foe.id, kind: 'unit' }, type: 'attack' }); },
    45() { ask('A', 'crafts planks', { recipe: 'plank', t: 'craft', times: 3 }); },
    50() { ask('A', 'crafts a bow', tool('craft', { recipe: 'bow' })); station('A', 'bed'); },
    175() { ask('A', 'recruits a settler', tool('recruit', { kind: 'settler' })); },
    200() { ask('C', 'offers wood for stone', tool('market_offer', { give: { items: { wood: 5 } }, want: { items: { stone: 2 } } })); },
    210() { const q = offered('C'); if (q) ask('A', 'accepts', tool('market_accept', { offer_id: q.id })); ask('A', 'offers food for iron', tool('market_offer', { give: { items: { food: 4 } }, want: { items: { iron: 1 } } })); ask('C', 'gives to B', tool('market_offer', { give: { items: { iron: 1 } }, to: M.plots[plot('B')].ownerName, want: {} })); ask('C', 'gives to D by his name in capitals, a space behind', tool('market_offer', { give: { items: { wood: 1 } }, to: `${M.plots[plot('D')].ownerName.toUpperCase()} `, want: {} })); },
    220() { const to = (k) => offered('C', (q) => q.to === M.plots[plot(k)].ownerName), food = offered('A'); for (const k of ['B', 'D']) if (to(k)) ask(k, 'takes the gift', { offerId: to(k).id, op: 'accept', t: 'market' }); if (food) ask('C', 'accepts the food', tool('market_accept', { offer_id: food.id })); },
    240() { ask('A', 'saves a blueprint', tool('save_blueprint', { name: 'Wall </b>', part_ids: ids(M.plots[plot('A')].parts).slice(-1) }), (a) => { if (a.ok) ask('A', 'offers the blueprint', tool('market_offer', { give: { blueprints: [a.result.id] }, want: { items: { food: 2 } } })); }); },
    260() { const q = offered('A'); if (q) ask('D', 'buys the blueprint', tool('market_accept', { offer_id: q.id })); },
    300() { of.C.away = true; },
    400() { const all = crew('B'), wall = M.plots[plot('A')].parts[0]; for (const u of all.filter((v) => v.weapon === null).slice(0, 2)) ask('B', 'arms', tool('equip_unit', { unit_id: u.id, weapon: 'crossbow' })); if (wall) send('B', 'besieges the wall', all, { target: { id: wall.id, kind: 'part', plot_id: plot('A') }, type: 'attack' }); },
    430() { send('B', 'raids C in truce', crew('B').slice(-1), { plot_id: plot('C'), type: 'raid' }); },
    500() { of.C.away = false; of.C.mirror.take(copy(of.C.seat.open(head()))); },
    520() { ask('A', 'plants a tree', tool('plant_tree', room('A', 4, 4))); ask('E', 'looks', tool('get_world')); ask('D', 'prices his blueprint', tool('list_blueprints'), (a) => { const [bp] = a.result?.blueprints ?? a.result ?? []; if (bp) ask('D', 'builds from it', tool('place_blueprint', { blueprint_id: bp.id, ...room('D', 3, 3) })); }); },
    600() { ask('A', 'recruits a dog', tool('recruit', { kind: 'animal' })); send('B', 'raids C', crew('B'), { plot_id: plot('C'), type: 'raid' }); },
    950() { ask('A', 'sends a settler away', tool('dismiss_unit', { unit_id: crew('A')[0].id })); },
    1050() { const { x: px, z: pz } = room('A', 3, 3); ask('A', 'moves its stockpile', tool('set_land_info', { stockpile: { x: px, z: pz } })); },
    800() { const l = ids(M.plots[plot('A')].parts).slice(0, 1); if (l.length) ask('A', 'takes a part down', tool('remove_parts', { ids: l })); send('C', 'goes home', crew('C'), { type: 'home' }); ask('E', 'offers', tool('market_offer', { give: { items: { stone: 1 } }, want: { items: { gold: 9 } } }), (a) => { if (a.ok) ask('E', 'thinks better of it', tool('market_cancel', { offer_id: a.result.id })); }); },
    900() { send('A', 'gathers again', crew('A'), { node_id: nodes('A', 'tree')[0].id, type: 'gather' }); const [s] = M.plots[plot('C')].stations; if (s) ask('C', 'takes its fire down', tool('remove_station', { station_id: s.id })); },
    1000() { const c = corner('B'); send('B', 'walks', crew('B'), { type: 'move', x: c.x + 3, z: c.z + 3 }); },
  };

  // ---- seven lands, then the play
  const until = async (what, fn) => { for (let i = 0; !fn(); i++) { if (i > 60) throw new Error(`${what}: ${J(out.log)}`); await block(); } };
  for (const p of P) { ask(p.k, 'joins', { name: p.name, t: 'join' }); await until('no land for ' + p.k, () => p.seat.page.plot !== null); }
  await until('the lands do not begin', () => P.every((p) => p.seat.page.world.reader.begun(p.seat.page.plot)));
  out.names = P.map((p) => M.plots[plot(p.k)].ownerName); const from = second, over = () => o.until !== undefined && node.head.height >= o.until; let shot = false; second = 0; out.from = node.head.height;
  for (let t = 0; t < SECONDS && !over(); t++) {
    steps[t]?.(); if (t === 90) out.names.push(...['B', 'D'].map((k) => M.plots[plot(k)].ownerName));
    const inFlight = M.shots.length > 0; if (o.restart && (t === 100 || t === 900 || (t > 400 && inFlight && !shot))) {
      // the node ends; what it stored is all that another one has
      const last = async () => { const out = [node.head]; for (let h = node.head.height - BEHIND; h < node.head.height; h++) out.push([node.hashAt(h), node.atOf(h), await node.block(h)]); return J(out); };
      if (t > 400 && t !== 900) shot = true; await node.saveSnapshot(); const height = node.head.height, was = await last(), kept = storage; storage = new m.MemoryStorage(); for (const name of await kept.list('')) await storage.put(name, await kept.get(name)); node = await m.Node.load(own()); hear(); out.points.push({ height, same: await last() === was, shots: M.shots.length, t });
    }
    if (t === o.save) { await node.saveSnapshot(); const names = await storage.list(''); out.save = { height: node.head.height, state: node.head.state, storage: [] }; for (const name of names) out.save.storage.push([name, await storage.get(name)]); }
    await block(); if (t === IDLE - 60 || t === SECONDS - 1) (out.held ??= []).push(M.plots.filter((p) => p.ownerId).map((p) => p.ownerName));
  }
  out.seconds = second; out.joined = from; return out;
}

export async function goOn(m, x, storage, blocks) {
  const founder = await m.crypto.ed25519.signer(m.crypto.hash('determinism founder')), genesis = m.genesis.worldGenesis({ charter: x.charter, founder: founder.pub, lands: x.lands, num: x.num, seed: x.seed, t0: 1750000000000, texts: x.texts }), kept = new m.MemoryStorage(); for (const [name, text] of storage) await kept.put(name, text);
  const node = await m.Node.load({ crypto: m.crypto.ed25519, genesis, storage: kept }), start = [node.head.height, node.head.state], heads = []; for (const text of blocks) { const r = await node.receive(text); if (!r.ok) throw new Error(`block ${node.head.height + 1} is refused: ${J(r)}`); heads.push([node.head.height, node.head.state]); } return { heads, start };
}

const same = (a, b) => J(a) === J(b), first = (a, b, path) => {
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return { a, b, path }; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!same(a[k], b[k])) return first(a[k] ?? null, b[k] ?? null, `${path}.${k}`); return { a, b, path };
};
export function parted(a, b) {
  const A = new Map(a), B = new Map(b), keys = [...new Set([...A.keys(), ...B.keys()])].filter((k) => A.get(k) !== B.get(k)).sort(); if (keys.length === 0) return null; const [key] = keys, value = (t) => { try { return JSON.parse(t); } catch { return t ?? null; } }; return { first: { key, ...first(value(A.get(key)), value(B.get(key)), '') }, keys };
}
