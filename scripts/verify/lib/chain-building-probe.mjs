// Building as programs (delivery "chain-building", blockchain/CONTRACT.md row 11a: blockchain/game/build.era, land.era and world.era) on chains of version 8 of two nodes,
// with real orders and blocks. The same code in Node's threads and in Chromium's workers; it imports nothing, and judges nothing: lib/chain-building-checks.mjs does.
//
//   await buildingProbe(m, x, parts) -> {ms, errors, <part>: what it saw}
//   m: {chain, crypto, Node, MemoryStorage, StateStore, lands (game/lands.js), load, numbers (lands-numbers.js), programs (lands-programs.js), links}; x: lib/chain-building-input.mjs buildingInputs()
//
//   work     eight lands build a house, a tower, beds, a crate, a well, traps, plant and remove, recruit and dismiss while their settlers work, each given what the real game was: what
//            a land holds after every block beside what the game holds. On the way a stranger and a neighbour order all kinds of building there; at the end a block of theirs alone
//   asked    24 lands, an order to build each in every block, asked of chain.build on a node first: the dry run, the order, and the game
//   floor    441 slabs on one pillar, twice: shot down by a neighbour, with the owner at play and with one that sends nothing; all goods after every block; a snapshot in the
//            middle of the falls and the node that starts from it; there, a block with one part changed; a node that replays all. tower: the same with 135 slabs one on the other
//   siege    a land of 600 parts under fire builds and takes down at the limit of an order in every block
//   lone     a land that sends all its units away
export const PARTS = ['work', 'asked', 'floor', 'tower', 'siege', 'lone'];
export const TURN = 10;            // ticks of a turn, a turn a block
export const SAPLING_S = 15;       // seconds a sapling needs here, in the game played beside and in these lands (not 90 and 150: the scenario would last 150 blocks more)
export const FALL = { snapshot: 3, prop: 1, after: 3 };   // blocks after the pillar broke: the snapshot and the forged block, the owner's order to prop up; blocks after the last fall is settled
// peace: the orders before anybody shoots, at the end of which the land has its 600 parts again; then three lands shoot, and from the first blow on, for `blocks` blocks, `fire`, again from its
// first when through
export const SIEGE = { blocks: 32, peace: [['place', 40], ['remove', 60], ['place', 40], ['place', 20]], fire: [['remove', 60], ['place', 40], ['place', 5], ['place', 20], ['place', 10], ['place', 5]] };
export const LONE = { after: 600, still: 80 };

const J = JSON.stringify, LANDS = 'chain.land.', D = 10000;
const ALL_KINDS = (part, station, node, unit) => [
  { type: 'place', parts: [['box', 'wood', 200000, 0, 200000, 5000, 1000, 5000, 0, false, '', -1]] }, { type: 'remove', parts: [part] }, { type: 'station', kind: 'sign', x: 200000, z: 200000, turn: 0, text: 'mine' }, { type: 'unstation', id: station },
  { type: 'plant', kind: 'bush', x: 200000, z: 200000 }, { type: 'unplant', id: node }, { type: 'recruit', kind: 'animal' }, { type: 'dismiss', id: unit }];

export async function buildingProbe(m, x, parts = PARTS) {
  const ed = m.crypto.ed25519, L = m.lands, out = { ms: {}, errors: {} }, texts = x.texts, dbl = m.load.doubleOf;
  const good = (what, r) => { if (r.ending !== 0) throw new Error(`${what}: ended ${r.ending} ${r.text} (line ${r.line})`); return r; };
  const clean = (bag) => Object.fromEntries(Object.entries(bag).filter(([, v]) => v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  const plus = (to, bag, times = 1) => { for (const k of Object.keys(bag)) to[k] = (to[k] || 0) + bag[k] * times; return to; };
  const numbers = { kinds: { ...m.numbers.LAND_NUMBERS.kinds, grow: Object.fromEntries(Object.entries(m.numbers.LAND_NUMBERS.kinds.grow).map(([k, v]) => [k, [x.grow[k], v[1]]])) } };

  /** A chain of two nodes with these lands begun, each of the first participants', the next one its maker, `strangers` more; a snapshot of the state a block, read once. */
  async function chainOf(name, input, strangers = 0) {
    const held = input.owners.filter((o) => o !== '').length, B = await m.programs.landsBench(ed, { texts, input, count: 2, people: held + 1 + strangers, name: 'verify building ' + name });
    B.stranger = held + 1; B.made = 0;
    // the lands a block after the World: chain.claims reads what chain.world holds as the last block left it
    for (const [entry, y] of L.worldSteps(input, { ticks: TURN, lands: numbers })) await B.call(held, L.WORLD, entry, y);
    while (B.a.queueLength > 0) B.made += (await B.block()).reasons.filter((r) => r !== 0).length;
    for (const [entry, y] of L.claimSteps(input, { owner: (p) => B.pub(B.of(p)) })) await B.call(held, L.CLAIMS, entry, y);
    for (const [entry, y] of L.wildSteps(input, { ticks: TURN })) await B.call(held, L.WILD, entry, y);
    while (B.a.queueLength > 0) B.made += (await B.block()).reasons.filter((r) => r !== 0).length;
    await B.turns();
    B.made += (await B.block()).reasons.filter((r) => r !== 0).length;
    return B;
  }
  /** The receipt of an order of the block: [program, entry, signer]. */
  const receiptOf = (b, program, entry, signer) => { const i = b.block.orders.findIndex((o) => o.program === program && (o.entry || 'main') === entry && o.signer === signer); return i < 0 ? null : b.block.receipts[i]; };
  const failing = (B) => B.checks.filter((c) => !c.ok).map((c) => c.what);
  const falling = (g, p) => Object.keys(g.own(p, 'fall') || {}).length > 0;
  /** Is a part still to fall, or a cell of the walk grid to be cleared? (blockchain/test/lands-build.js settling) Lists that only orders look through may wait for the owner's next turn. */
  const settling = (g, p) => { const F = g.own(p, 'fall') || {}; return Object.keys(F).length > 0 && (F.at === undefined || F.at > 0 || [F.hit, F.pull, F.clear, F.batch].some((l) => l && l.length > 0)); };
  const landKeys = (B) => J(JSON.parse(B.a.snapshotText()).pairs.filter(([k]) => k.startsWith(LANDS)));
  const follow = async (B, node) => { for (let h = node.head.height + 1; h <= B.a.head.height; h++) { const r = await node.receive(await B.a.blockText(h)); if (!r.ok) return [h, r.why]; } return null; };
  const alike = (B, node) => J(node.head) === J(B.a.head) && node.snapshotText() === B.a.snapshotText();
  /** A node from a snapshot, and one that replays every block. */
  async function latecomers(B, snapshot) {
    const storage = new m.MemoryStorage(); await storage.put('snapshot', snapshot.text);
    const late = await m.Node.load({ genesis: B.genesis, crypto: ed, storage }), fresh = await m.Node.create({ genesis: B.genesis, crypto: ed }), from = late.head.height;
    return { late: { from, at: snapshot.height, falling: snapshot.falling, after: B.a.head.height - from, refused: await follow(B, late), same: alike(B, late) }, replay: { refused: await follow(B, fresh), same: alike(B, fresh) } };
  }

  // ---- beside the game

  /** What land p holds, as the input's `landOf` gives the game's: numbers of its own ground, needs and health as doubles. */
  function held(g, p) {
    const e = g.num.world.wild, land = g.own(p, 'land'), stock = g.own(p, 'stock'), now = g.own(p, 'turn').t, signs = g.own(p, 'signs') || {}, side = g.num.world.plot / g.num.nav.cell, off = e / g.num.nav.cell;
    const forms = new Map(), form = (i) => { const c = Math.floor(i / 5); if (!forms.has(c)) forms.set(c, g.own(p, 'form/' + c)); return forms.get(c)[i % 5]; };
    const list = Object.fromEntries(g.own(p, 'parts').map((a, i) => [a, i]).filter(([a]) => a[7] > 0).map(([a, i]) => { const f = form(i); return [a[0], [a[1] - e, a[2] - e, a[3] * 2, a[4] * 2, f[0], f[1], f[2], f[3], f[4], f[5], a[7], a[8], a[9]]]; }));
    const stations = Object.fromEntries(g.own(p, 'stations').map((s) => [s.id, [s.type, s.x - e, s.z - e, s.hp, s.type === 'sign' ? signs[s.id] ?? '' : '']]));
    const nodes = Object.fromEntries(Object.entries(g.own(p, 'nodes')).filter(([, n]) => n.own).map(([id, n]) => [id, [n.kind, n.x - e, n.z - e, n.amount === 0 && n.regrow > 0 && now >= n.regrow ? n.max : n.amount]]));
    const units = Object.fromEntries(g.own(p, 'units').map((u) => [u.id, { kind: u.kind, at: [u.x - e, u.z - e], state: u.state, order: u.order.type, care: u.care.kind || '', carry: clean(u.carry), hp: dbl(u.hp), needs: u.needs.map(dbl) }]));
    let grid = '';
    for (let cz = 0; cz < side; cz++) { const row = g.own(p, 'grid/' + (cz + off)) || [0, 0, 0, 0]; for (let cx = 0; cx < side; cx++) grid += Math.floor(row[Math.floor((cx + off) / 24)] / 4 ** ((cx + off) % 24)) % 4; }
    return { stock: clean(stock.goods), room: stock.room, parts: list, stations, nodes, units, grid, land };
  }
  const BOUND = 100;   // 0.01 of a unit: blockchain/test/game-lockstep.js POSITION_ERROR
  /** [what, here, in the game] of what differs; ids: the game's id -> the land's. half: a fall is still being settled, so only stations, nodes and units are asked. */
  function differs(here, game, ids, count, half) {
    const bad = [], is = (what, a, b) => { if (J(a) !== J(b)) bad.push([what, a, b]); }, id = (k) => ids.get(k) || k;
    const each = (what, a, b, f = is) => { const rest = new Set(Object.keys(a)); for (const [k, v] of Object.entries(b)) { rest.delete(id(k)); count.things++; if (a[id(k)] === undefined) bad.push([what + ' ' + k, 'missing', v]); else f(what + ' ' + k, a[id(k)], v); } for (const k of rest) bad.push([what + ' ' + k, a[k], 'not in the game']); };
    if (!half) {
      is('stock', here.stock, game.stock); is('room', here.room, game.room); each('part', here.parts, game.parts);
      let off = 0; for (let i = 0; i < game.grid.length; i++) if (game.grid[i] === '?') count.ties++; else if (here.grid[i] !== game.grid[i]) off++;
      count.cells += game.grid.length; if (off || here.grid.length !== game.grid.length) bad.push(['cells of the walk grid', off, here.grid.length]);
    } else count.half++;
    each('station', here.stations, game.stations); each('node', here.nodes, game.nodes);
    each('unit', here.units, game.units, (what, a, b) => {
      const { at: p, ...a1 } = a, { at: q, ...b1 } = b, far = Math.sqrt((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2);
      is(what, a1, b1); count.worst = Math.max(count.worst, far); if (far > BOUND) bad.push([what + ' stands', p, q]);
    });
    return bad;
  }

  /** The orders of `input` given on a chain, each asked first of chain.build on the node; alone: nobody works on these lands, so what a stock loses is what an order cost. */
  async function beside(name, input, { alone = false, others = [] } = {}) {
    const B = await chainOf(name, input.setup, others.length ? 1 : 0), g = B.reader, ids = new Map(), used = new Set(), o = { count: { things: 0, cells: 0, ties: 0, half: 0, worst: 0 }, bad: [], short: [], said: [], verdicts: {}, wrong: [], told: { count: 0, first: [] }, twice: [], strangers: null, made: B.made, fell: 0, orders: 0, fuel: 0 };
    const say = (list, ...what) => { if (list.length < 8) list.push(what); }, mine = (k) => ids.get(k) || k;
    const things = (p) => ({ parts: g.own(p, 'parts').filter((a) => a[7] > 0).map((a) => a[0]), stations: g.own(p, 'stations').map((s) => s.id), nodes: Object.entries(g.own(p, 'nodes')).filter(([, n]) => n.own).map(([k]) => k), units: g.own(p, 'units').map((u) => u.id) });
    /** The order in the lands' own numbers and ids: a part by its place and id. */
    const ours = (p, y) => {
      const list = g.own(p, 'parts');
      if (y.type === 'remove') return { type: 'remove', parts: y.ids.map((k) => [Math.max(0, list.findIndex((a) => a[0] === mine(k))), mine(k)]) };
      return L.landOrder(g.num, ['unstation', 'unplant', 'dismiss'].includes(y.type) ? { ...y, id: mine(y.id) } : y);
    };
    for (const p of input.plots) for (const l of Object.values(things(p))) for (const k of l) used.add(k);
    for (let b = 0; b < input.blocks; b++) {
      const f = input.frames[b], was = new Map(), rows = [];
      if (others.includes(b)) {
        const V = input.plots[b % input.plots.length], t = things(V), at = B.name(V);
        const list = ALL_KINDS([0, t.parts[0] || 'p0'], t.stations[0] || 's0', t.nodes[0], t.units[0]);
        for (const i of [B.stranger, B.of(input.plots.find((q) => q !== V))]) for (const y of list) await B.call(i, at, 'build', y);
      }
      for (const w of f.orders) {
        const p = w.plot, y = ours(p, w.order), plan = await B.a.view(L.BUILD, 'plan', J({ order: y, plot: p })), r = { ...w, plan, y };
        was.set(p, { ...things(p), goods: { ...g.own(p, 'stock').goods } });
        await B.ask(p, 'build', y); rows.push(r);
      }
      for (const u of f.units) await B.ask(u.plot, 'order', { units: u.units.map(mine), order: u.order.type === 'gather' ? { ...u.order, nodeId: mine(u.order.nodeId) } : u.order });
      const before = new Map(input.plots.map((p) => [p, B.tick(p)]));
      await B.turns(input.plots);
      const c = await B.block();
      if (others.includes(b)) {
        const mineOnly = (z) => { const V = B.name(input.plots[b % input.plots.length]); return z.program === V && z.entry === 'build' && z.signer !== B.pub(B.of(input.plots[b % input.plots.length])); };
        (o.strangers ||= []).push(c.block.orders.map((z, i) => (mineOnly(z) ? c.reasons[i] : null)).filter((z) => z !== null));
      }
      for (const p of input.plots) if (B.tick(p) !== before.get(p) + TURN) say(o.short, b, p, B.tick(p) - before.get(p));
      for (const r of rows) {
        const p = r.plot, name = B.name(p), rec = receiptOf(c, name, 'build', B.pub(B.of(p))), now = things(p), old = was.get(p), taken = rec !== null && rec.reason === 0, half = falling(g, p);
        o.orders++; o.fuel = Math.max(o.fuel, rec ? rec.fuel : 0);
        const key = `${r.order.type} ${taken ? 'taken' : 'refused'}`; o.verdicts[key] = (o.verdicts[key] || 0) + 1;
        if (!taken && rec?.reason !== 214) say(o.wrong, b, r.say, 'ended with reason', rec && rec.reason);
        if (taken !== r.game.ok) say(o.wrong, b, p, r.say, taken ? 'taken' : 'refused', 'in the game', r.game.why || 'taken', r.plan.text || '');
        // the dry run beside what became of the order
        const said = r.plan.ending === 0 ? JSON.parse(r.plan.result) : null, lacks = said ? Object.keys(said.missing).length > 0 : false, yes = said !== null && !lacks;
        if (yes !== taken) say(o.wrong, b, p, r.say, 'the dry run said', yes ? 'taken' : r.plan.text || J(said.missing), 'the order was', taken ? 'taken' : 'refused');
        if (!taken && r.why) { const words = said ? 'not enough goods' : r.plan.text || ''; if (!words.includes(r.why)) say(o.wrong, b, r.say, 'another reason', words); }
        if (r.why || r.say !== 'by chance') o.said.push([r.say, taken]);
        if (r.why && taken) say(o.wrong, b, p, r.say, 'was taken');
        if (!taken) continue;
        const fresh = (k) => now[k].filter((v) => !old[k].includes(v)).sort((u, v) => Number(u.slice(u.indexOf('.') + 1)) - Number(v.slice(v.indexOf('.') + 1)));
        const kind = { place: 'parts', station: 'stations', plant: 'nodes', recruit: 'units' }[r.order.type];
        if (kind) {
          const news = fresh(kind);
          if (news.length !== r.game.ids.length) say(o.wrong, b, p, r.say, 'made', news.length, 'for', r.game.ids.length);
          r.game.ids.forEach((k, i) => ids.set(k, news[i]));
          for (const k of news) { if (used.has(k)) o.twice.push([b, p, k]); used.add(k); }
        }
        if (r.order.type === 'remove' && !half) {
          const asked = new Set(r.y.parts.map((q) => q[1])), fell = old.parts.filter((k) => !now.parts.includes(k) && !asked.has(k)).sort();
          o.fell += fell.length;
          if (J(fell) !== J(said.falls.map((q) => q[1]).sort())) say(o.wrong, b, p, r.say, 'fell', fell, 'the dry run said', said.falls);
          if (J(fell) !== J(r.game.gone.map(mine).sort())) say(o.wrong, b, p, r.say, 'fell', fell, 'in the game', r.game.gone);
        }
        if (alone && !half) {
          const has = g.own(p, 'stock').goods, paid = {};
          for (const k of new Set([...Object.keys(old.goods), ...Object.keys(has)])) { const n = (old.goods[k] || 0) - (has[k] || 0); if (n !== 0) paid[k] = n; }
          const told = plus(plus({}, said.cost), said.goods, -1), net = Object.fromEntries(Object.entries(told).filter(([, v]) => v !== 0)), like = (w) => J(Object.entries(paid).sort()) === J(Object.entries(w).sort());
          if (!like(r.game.cost)) say(o.wrong, b, p, r.say, 'cost', paid, 'in the game', r.game.cost);
          if (!like(net)) { o.told.count++; say(o.told.first, b, p, r.order.type, 'took', paid, 'the dry run said', net); }
        }
      }
      for (const p of input.plots) { const half = falling(g, p); for (const d of differs(held(g, p), f.after[p], ids, o.count, half)) say(o.bad, b, p, ...d); }
      o.grown = input.plots.reduce((n, p) => n + Object.values(g.own(p, 'nodes')).filter((e) => e.sown === 2).length, 0);
    }
    if (others.length) {
      // a block of others' orders alone, and a program of a stranger's that calls the land's entry and chain.build's own
      const V = input.plots[0], t = things(V), list = ALL_KINDS([0, t.parts[0]], t.stations[0], t.nodes[0], t.units[0]);
      await B.order(B.p(B.stranger), m.links.mine6('hand', m.links.HAND)); await B.block();
      const had = landKeys(B);
      for (const i of [B.stranger, B.of(input.plots[1])]) for (const y of list) await B.call(i, B.name(V), 'build', y);
      await B.call(B.stranger, B.pub(B.stranger) + '.hand', 'go', [...list.map((y) => [B.name(V) + ':build', y]), ['chain.build:order', { fuel: 400000, land: B.name(V), now: {}, order: list[0], spent: 0 }], ['chain.build:plan', { plot: V, order: list[0] }]]);
      const c = await B.block();
      o.block = { orders: c.reasons.length, taken: c.block.orders.filter((z, i) => z.program === B.name(V) && c.reasons[i] === 0).length, hand: receiptOf(c, B.pub(B.stranger) + '.hand', 'go', B.pub(B.stranger))?.reason ?? null, same: landKeys(B) === had };
    }
    return { ...o, chain: B.genesis.chain, head: B.a.head, failing: failing(B), plots: input.plots.length, blocks: input.blocks };
  }

  // ---- brought down by an enemy

  async function hung(name, input) {
    const B = await chainOf(name, input.setup, 1), g = B.reader, all = B.plots, o = { sides: input.sides.map((s) => ({ how: s.how, hit: null, down: null, settled: null, heard: 0, bad: [], most: 0, after: null })), goods: [], prop: [], forged: null, made: B.made, refused: [] };
    const goods = () => { const t = {}; for (const p of all) { plus(t, g.own(p, 'stock').goods); for (const u of g.own(p, 'units')) { plus(t, u.carry); if (u.weapon > 0) plus(t, { [g.num.wpn[u.weapon]]: 1 }); } for (const h of g.own(p, 'loot') || []) plus(t, h.goods); for (const q of all) for (const e of g.own(p, 'owed/' + q) || []) if (e[0] > ((g.own(q, 'got') || {})[p] || 0)) plus(t, e[2]); } return J(clean(t)); };
    const alive = (p) => g.own(p, 'parts').filter((a) => a[7] > 0).map((a) => a[0]).sort(), begun = goods(), other = B.nodes[1];
    let snapshot = null, end = null;
    for (const s of input.sides) await B.ask(s.A, 'order', { units: g.own(s.A, 'units').map((u) => u.id), order: { type: 'attack', target: { kind: 'part', id: s.foot, plotId: s.V } } });
    const prop = (s) => ({ type: 'place', parts: [['box', 'iron', g.num.world.wild + 100000, 0, g.num.world.wild + 100000, 5000, 29000, 5000, 0, false, '', -1]] });
    for (let n = 1; n <= input.blocks && (end === null || n < end + FALL.after); n++) {
      for (const [i, s] of input.sides.entries()) {
        await B.ask(s.A, 'turn', {});
        if (s.how === 'turns') {
          if (o.sides[i].hit !== null && n === o.sides[i].hit + FALL.prop) { const y = prop(s), plan = await B.a.view(L.BUILD, 'plan', J({ order: y, plot: s.V })); await B.ask(s.V, 'build', y); o.prop.push([n - o.sides[i].hit, falling(g, s.V), plan.ending !== 0, plan.text || '']); }
          await B.ask(s.V, 'turn', {});
        }
      }
      const since = Math.max(...o.sides.map((z) => (z.hit === null ? -1 : n - z.hit))), lie = o.forged === null && since >= FALL.snapshot && input.sides.some((s) => settling(g, s.V));
      let b;
      if (lie) {
        const text = (await B.a.author()).text, y = JSON.parse(text), pairs = JSON.parse(B.a.snapshotText()).pairs, head = J(other.head), digest = (l) => m.StateStore.fromPairs(l).digest();
        const sign = async (z0) => { const z = { ...z0 }; delete z.sig; z.sig = await B.keys.author.sign(m.chain.blockSigText(m.chain.blockHash(z))); return m.chain.blockText(z); };
        // a part of the land where parts fall: one that stands has fallen, or one that fell stands
        const at = B.name(input.sides.find((s) => settling(g, s.V)).V) + '/parts/', key = pairs.map(([k]) => k).filter((k) => k.startsWith(at)).sort()[0], list = JSON.parse(pairs.find(([k]) => k === key)[1]);
        const i = list.findIndex((a) => a[7] === 0), lied = list.map((a, j) => (j === Math.max(i, 0) ? [...a.slice(0, 7), a[7] === 0 ? a[8] : 0, ...a.slice(8)] : a));
        const r = await other.receive(await sign({ ...y, state: digest(pairs.map(([k, v]) => [k, k === key ? J(lied) : v])) })), kept = J(other.head) === head, whole = digest(pairs) === y.state, same = (await sign(y)) === text, t = await other.receive(text);
        o.forged = { lied: J(lied) !== J(list), refused: !r.ok, why: r.why || '', kept, whole, same, honest: t.ok && J(other.head) === J(B.a.head) };
        if (!t.ok) throw new Error('the other node refused a block: ' + t.why);
        b = { height: B.a.head.height, block: y, reasons: y.receipts.map((z) => z.reason) };
        snapshot = { height: b.height, text: B.a.snapshotText(), falling: input.sides.filter((s) => settling(g, s.V)).length };
      } else b = await B.block();
      b.block.orders.forEach((z, i) => { if (b.reasons[i] !== 0 && z.entry !== 'build') o.refused.push([n, z.entry, b.reasons[i]]); });
      if (goods() !== begun && o.goods.length < 4) o.goods.push([n, begun, goods()]);
      for (const r of (b.block.messages ? b.block.messages.runs : [])) { const i = input.sides.findIndex((s) => B.name(s.V) === r.to); if (i >= 0) { if (o.sides[i].hit !== null && o.sides[i].settled === null) o.sides[i].heard++; o.sides[i].most = Math.max(o.sides[i].most, r.fuel); if (r.reason !== 0) o.sides[i].bad.push([n, 'a message', r.reason]); } }
      for (const [i, s] of input.sides.entries()) {
        const z = o.sides[i], stands = alive(s.V);
        if (z.hit === null && !stands.includes(s.foot)) z.hit = n;
        if (z.hit !== null && z.down === null && stands.length === s.stands.length) { z.down = n; if (J(stands) !== J(s.stands)) z.bad.push([n, 'other parts stand than in the game']); }
        if (z.hit !== null && z.down === null && stands.length < s.stands.length) z.bad.push([n, 'fewer parts stand than in the game', stands.length]);
        if (z.down !== null && z.settled === null && !(s.how === 'alone' ? settling : falling)(g, s.V)) z.settled = n;
        if (z.settled === n) { const h = held(g, s.V); if ([...s.grid].some((c, k) => c !== '?' && c !== h.grid[k])) z.bad.push([n, 'the walk grid is not the game\'s']); }
      }
      if (end === null && o.sides.every((z) => z.settled !== null)) end = n;
    }
    // the silent one comes back: it clears what is left, and builds where the slabs were
    for (const [i, s] of input.sides.entries()) {
      let turns = 0; for (; turns < 6 && (turns < 1 || falling(g, s.V)); turns++) { await B.ask(s.V, 'turn', {}); await B.block(); }
      await B.ask(s.V, 'turn', {}); await B.ask(s.V, 'build', prop(s)); const b = await B.block(), rec = receiptOf(b, B.name(s.V), 'build', B.pub(B.of(s.V)));
      o.sides[i].after = { turns, falling: falling(g, s.V), built: rec.reason, stands: alive(s.V).length - s.stands.length };
    }
    if (snapshot === null) throw new Error('no block in the middle of a fall');
    return { ...o, ...await latecomers(B, snapshot), slabs: input.setup.plots.map((q) => q.pa.length), chain: B.genesis.chain, head: B.a.head, failing: failing(B) };
  }

  const run = {
    work: () => beside('work', x.work, { others: [12, 25, 40] }),
    asked: () => beside('asked', x.asked, { alone: true }),
    floor: () => hung('floor', x.floor),
    tower: () => hung('tower', x.tower),

    async siege() {
      const { setup, V, foes, flats } = x.siege, B = await chainOf('siege', setup, 0), g = B.reader, o = { parts: x.siege.parts, made: B.made, rows: [], ticks: [], bad: [] };
      const alive = () => g.own(V, 'parts').map((a, i) => [i, a[0], a[7]]).filter((a) => a[2] > 0), health = () => g.own(V, 'parts').reduce((n, a) => n + Math.max(0, a[7]), 0), had = health();
      for (let n = 1, k = 0, since = 0; n <= 60 && since < SIEGE.blocks; n++) {
        const peace = k < SIEGE.peace.length, waits = !peace && since === 0, list = alive(), wide = list.filter((a) => a[2] > 1000), [what, many] = peace ? SIEGE.peace[k] : SIEGE.fire[(k - SIEGE.peace.length) % SIEGE.fire.length];
        // who shoots goes on to another part, once its own is down
        if (!peace) for (const p of foes) for (const [i, u] of g.own(p, 'units').entries()) if (u.order.type === 'idle') await B.ask(p, 'order', { units: [u.id], order: { type: 'attack', target: { kind: 'part', id: wide[(n * 37 + p * 11 + i * 101) % wide.length][1], plotId: V } } });
        const order = L.landOrder(g.num, what === 'remove' ? { type: 'remove', parts: (peace ? list.slice(-many) : list.slice(0, many)).map((a) => a.slice(0, 2)) } : { type: 'place', parts: flats[k % flats.length].parts.slice(0, many) }), plan = await B.a.view(L.BUILD, 'plan', J({ order, plot: V }));
        if (!waits) await B.ask(V, 'build', order);
        await B.turns([V, ...foes]);
        const at = B.tick(V), fs = foes.map((p) => B.tick(p)), b = await B.block(), rec = receiptOf(b, B.name(V), 'build', B.pub(B.of(V))), t = receiptOf(b, B.name(V), 'turn', B.pub(B.of(V)));
        const blows = (b.block.messages ? b.block.messages.runs : []).filter((r) => r.to === B.name(V) && r.reason === 0).length, now = alive().length, busy = /still being (settled|cleared)/.test(plan.text || '');
        o.ticks.push(B.tick(V) - at);
        if (t.reason !== 0) o.bad.push([n, 'the turn', t.reason]);
        foes.forEach((p, i) => { if (B.tick(p) - fs[i] < 1) o.bad.push([n, p, 'no tick']); });
        if (now > 600) o.bad.push([n, now + ' parts']);
        if (since > 0 || (!peace && blows > 0)) since++;
        if (waits) continue;
        o.rows.push({ what, many, peace, stood: list.length, blows, moved: now < list.length || falling(g, V), reason: rec.reason, fuel: rec.fuel, turn: t.fuel, plan: plan.ending === 0 ? '' : plan.text, busy });
        if (rec.reason !== 0 && now > list.length) o.bad.push([n, 'a refused order built']);
        // the next kind of order, once this one had its answer: while something is still falling none has
        if (!busy) k++;
      }
      return { ...o, health: [had, health()], chain: B.genesis.chain, head: B.a.head, failing: failing(B) };
    },

    async lone() {
      const g = new L.Lands(texts), o = { sent: 0, still: null, came: null, unit: null, later: 0 };
      good('the box', g.setup(x.lone, { ticks: TURN }));
      const [p] = g.owners.keys(), turn = () => { g.block(); return good('a turn', g.turn(p)).result.ticks; }, ids = new Set(g.own(p, 'units').map((u) => u.id));
      turn();
      for (const id of ids) { g.block(); good('sent away', g.build(p, { type: 'dismiss', id })); o.sent++; }
      let ticks = 0;
      for (let i = 0; i < 20; i++) ticks += turn();
      for (let i = 0; i < LONE.still; i++) g.block();   // its owner sends nothing: a land that stands still has none
      o.still = [g.own(p, 'units').length, g.own(p, 'turn').t];
      while (ticks < 3 * LONE.after && g.own(p, 'units').length === 0) ticks += turn();
      o.came = ticks; const [u] = g.own(p, 'units'); o.unit = u ? [u.kind, ids.has(u.id), g.own(p, 'units').length] : null;
      for (let i = 0; i < 70; i++) turn();
      o.later = g.own(p, 'units').length;
      return o;
    },
  };

  for (const p of parts) {
    const t0 = performance.now();
    try { out[p] = await run[p](); } catch (e) { out.errors[p] = String((e && e.stack) || e).split('\n').slice(0, 4).join(' | '); }
    out.ms[p] = Math.round(performance.now() - t0);
  }
  return out;
}
