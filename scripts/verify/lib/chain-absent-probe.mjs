// A land given up (delivery "chain-absent", blockchain/CONTRACT.md row 12b: blockchain/game/claims.era `main` and what the other keepers do when it tells them), run the same way in Node and
// in a browser's worker (chain-absent.mjs). This module imports nothing: it is given the modules. What it finds is judged in chain-absent-checks.mjs.
//
//   absentProbe(m, x, parts) -> {ms, errors, world, times, next, all}   m: {chain, crypto, messages, numbers, Node, MemoryStorage, lands, programs}; x: chain-absent-input.mjs absentInputs()
//
// Parts:
//   world   three nodes, a World of 23 lands in which TIMES are the times of absence; beside the chain the same lands in the box (lands.js), given the lots of the chain's blocks: what each order ends with, and every
//           key of the claims, the wild, the market, the blueprints and the lands. EMPTY goes away with nothing built, BUILT with a part, NEVER claims the free plot and takes no turn, STAYS comes back in the last block
//           in which it can, again and again; the rest live on. What is under way when EMPTY is given up: two settlers of NEAR dig at trees that are EMPTY's to grant, a third is on its way to raid it, an offer of
//           NEAR's is addressed to it, one of its own is accepted in that very block; of BUILT NEAR has bought a blueprint that it has not taken. Then others claim the plots, and EMPTY's participant with them.
//           After every block: how many keepers a node has, and all goods but food. A node from a snapshot taken in the middle of a closing, and one that replays every block.
//   times   the box with the game's own numbers: empty lands and built ones, each given up at the first look at which it has been away for longer, those a block less kept.
//   next    the box: a plot that was held, built on and given up is claimed by another, or by the same participant; beside it a World in which nobody ever held it, given the same orders: every key.
//   all     the box: all lands of a full World given up at once, then some claimed, begun and given up again: which keys the state has at the end, beside those of a World nobody was in.
export const PARTS = ['world', 'times', 'next', 'all'];
export const TURN = 10;                                                    // ticks a block
export const TIMES = { empty: 16, built: 36, every: 4 };                   // blocks: away for longer than this, looked at so often
export const BLOCKS = 82;
export const PEOPLE = { held: 23, NEVER: 23, NEW: [24, 25], maker: 26 };   // participants by number; the first 23 hold a land from the start
export const NAMES = { EMPTY: 'Eve', BUILT: 'Bea', NEAR: 'Ned', STAYS: 'Sue', PAYS: 'Pam' };
const J = JSON.stringify;

export async function absentProbe(m, x, parts = PARTS) {
  const L = m.lands, ed = m.crypto.ed25519, { CLAIMS, LAND, MARKET, PLANS, WILD } = L, CLAIM = m.numbers.LAND_NUMBERS.claim, out = { ms: {}, errors: {} }, G = x.world.num.world.plots;
  const claimWith = (away = {}, more = {}) => ({ claim: { ...CLAIM, every: 1, ...more, away: { ...CLAIM.away, ...away } } });
  const plus = (to, bag, times = 1) => { for (const k of Object.keys(bag)) to[k] = (to[k] || 0) + bag[k] * times; return to; };
  const clean = (bag) => Object.fromEntries(Object.entries(bag).filter(([k, v]) => v !== 0 && k !== 'food').sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  const ok = (r, what) => { if (r.ending !== 0) throw new Error(`${what}: ${r.text} (line ${r.line})`); return r.result; };
  const wall = (x0, z, sy = 0.3) => ({ type: 'place', parts: [{ shape: 'box', material: 'wood', x: x0, y: 0, z, sx: 1, sy, sz: 1, rot: 0 }] });
  const hut = (n = 1) => ({ name: 'a hut ' + n, parts: L.plansParts([{ shape: 'box', material: 'wood', x: 1, y: 0, z: 1, sx: n, sy: 1, sz: 1 }]) });
  /** An order to place one part where the land of plot p takes it, asked of the box first. */
  const place = (g, p) => { for (let z = 2; z < 23; z++) for (let a = 2; a < 23; a++) { const o = wall(a, z); if (g.plan(p, o).ending === 0) return o; } throw new Error('no place for a part on plot ' + p); };
  /** The keys that say anything of a plot nobody holds, or of a participant without a land; those that stay by the row's own list left out. */
  const leftOf = (keys, who, p) => keys.filter((k) => k.startsWith('chain.') && (k.includes(who) || new RegExp(`^chain\\.(claims|market|wild)/([a-z]+/)?${p}([/.]|$)`).test(k)) && ![`${CLAIMS}/last/${p}`, `${WILD}/back/${p}`, `${MARKET}/shut/${p}`].includes(k) && !new RegExp(`^${WILD}/${p}/(nodes|taken|owed/\\d+)$`).test(k));
  const keysOf = (g) => [...g.state.pairs()].map(([k]) => k).sort();

  /** What of the programs' keys is not the same on the chain and in the box: names of keys or plots. */
  function unlike(B, box) {
    const of = (list) => new Map([...list].filter(([k]) => /^chain\.(claims|market|plans\.[0-9a-f]+|wild)\//.test(k) && k !== WILD + '/by').map(([k, v]) => [k, k.startsWith(WILD) ? v.replace(/"by":\d+/g, '"by":0') : v]));
    const pairs = JSON.parse(B.a.snapshotText()).pairs, a = of(pairs), b = of(box.state.pairs()), bad = [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k));
    // (every land's keys from the one snapshot: a node's `pairs` would take one for each)
    const byLand = (list) => { const to = new Map(); for (const [k, v] of list) if (k.startsWith(LAND + '.')) { const at = k.indexOf('/'), name = k.slice(0, at); if (!to.has(name)) to.set(name, []); to.get(name).push([k.slice(at + 1), v]); } for (const l of to.values()) l.sort((a, b) => (a[0] < b[0] ? -1 : 1)); return to; };
    const la = byLand(pairs), lb = byLand(box.state.pairs()), land = (to, p) => { const l = to.get(box.name(p)) || []; return l.some(([k]) => k === 'turn') ? m.programs.settled(l) : J(l); };
    for (const p of box.owners.keys()) if (land(la, p) !== land(lb, p)) bad.push('land ' + p);
    // (of a land that is given up, its keys' names)
    const lands = (list) => [...list].map(([k]) => k).filter((k) => k.startsWith(LAND + '.')).sort(); if (J(lands(pairs)) !== J(lands(box.state.pairs()))) bad.push('the keys of the lands');
    return bad;
  }

  /**
   * All that is kept of nodes and goods, from the keys alone: {nodes: id -> {plot, ...}, twice: ids with two keepers, common: goods of nodes nobody owns and of what was granted and not taken,
   * of: plot -> {land: stock, hands, heaps and nodes of its own ground; market: offers, requests, what waits for it}}. A land that is given up and has not closed yet still has its goods.
   */
  function kept(g) {
    const nodes = new Map(), twice = [], common = {}, of = new Map(), at = (p) => { if (!of.has(p)) of.set(p, { land: {}, market: {} }); return of.get(p); };
    const good = (n) => { const k = g.num.nt[n.kind].g; return k ? { [k]: n.amount } : {}; };
    const lands = [...[...g.owners].map(([p, who]) => [p, who, true]), ...g.closing().map((c) => [c.plot, c.who, false])], begun = lands.filter(([, who]) => g.read(`${LAND}.${who}/turn`) !== null);
    for (const [p, who, held] of lands) {
      const name = `${LAND}.${who}/`, l = at(p).land;
      if (!begun.some((b) => b[0] === p)) { const first = g.read(`${CLAIMS}/land/${p}`); if (held && first) { plus(l, first.stock.goods); for (const n of Object.values(first.nodes)) plus(l, good(n)); } continue; }
      plus(l, g.read(name + 'stock').goods); for (const u of g.read(name + 'seen')) plus(l, u.carry); for (const k of ['loot', 'fell']) for (const h of g.read(name + k) || []) plus(l, h.goods);
      if (!held) { const all = g.read(name + 'nodes'); for (const [id, [amount]] of Object.entries(g.read(name + 'taken') || {})) if (all[id]) all[id].amount = amount; for (const n of Object.values(all)) if (n.own) plus(l, good(n)); }
    }
    for (let p = 0; p < G; p++) {
      for (const [id, n] of Object.entries(g.kept(p) || {})) { if (nodes.has(id)) twice.push(id); nodes.set(id, { plot: p, ...n }); plus(n.own ? at(p).land : common, good(n)); }
      for (const [q, who] of begun) for (const o of g.read(`${g.keeping(p)}owed/${q}`) || []) if (o[0] > ((g.read(`${LAND}.${who}/got`) || {})[p] || 0)) plus(common, o[2]);
      const s = g.read(`${MARKET}/at/${p}`), who = (lands.find((l) => l[0] === p) || [])[1], deal = who && begun.some((b) => b[0] === p) ? g.read(`${LAND}.${who}/deal`) : null, k = at(p).market;
      for (const a of (deal || { asks: [] }).asks || []) if (a[0] > (s ? s.took : 0) && a[1] !== 'cancel') plus(k, a[1] === 'offer' ? a[2] : a[3]);
      if (s === null) continue; const got = who ? (g.read(`${LAND}.${who}/got`) || {}).m || 0 : 0;
      for (const [n] of s.open) plus(k, g.read(`${MARKET}/offer/${p}.${n}`).give); for (const r of s.recs || []) if (r[0] > got) plus(k, g.read(`${MARKET}/to/${p}/${r[0]}`)[0]);
    }
    const total = plus({}, common); for (const w of of.values()) { plus(total, w.land); plus(total, w.market); }
    return { nodes, twice, of, goods: clean(total) };
  }

  const run = {
    async world() {
      const lands = claimWith(TIMES), B = await m.programs.landsBench(ed, { texts: x.texts, input: x.world, name: 'verify absent', people: PEOPLE.maker + 1, count: 3 }), box = new L.Lands(x.texts), g = B.reader, who = (i) => B.pub(i), numbers = (i) => LAND + '.' + who(i), plot = (i) => g.read(`${CLAIMS}/of/${who(i)}`), S = x.world.num.world.step;
      // EMPTY and NEAR: two lands side by side of which NEAR's stockpile is nearest to trees that EMPTY's land keeps; then others, none of them these
      const pairs = [];
      for (const p of B.plots) for (const q of B.plots) if (Math.abs((p % 5) - (q % 5)) + Math.abs(Math.floor(p / 5) - Math.floor(q / 5)) === 1) pairs.push([p, q]);
      B.lands = lands; const cast = {}, o = { cast, refused: [], fates: {}, unlike: [], twice: [], gone: [], goods: [], grew: [], left: [], ends: [], rule: [], digs: [], raid: [], plans: [], names: {}, begins: [], back: [], heads: 0 };
      // (who is who is chosen when the World stands: which nodes a land keeps is the programs' own)
      const made = await B.make(PEOPLE.maker); o.made = made.flatMap((b) => b.reasons).filter((r) => r !== 0).length;
      ok(box.setup(x.world, { lands, owner: (p) => who(B.of(p)), ticks: TURN }), 'the box'); box.begunAt(B.a.head.height, g.read(CLAIMS + '/open')); g.known();
      const reach = pairs.map(([p, q]) => { const [x0, z0] = g.own(q, 'land').stockpile; return [p, q, Object.entries(g.kept(p)).filter(([, n]) => !n.own && n.kind === 'tree' && n.amount === n.max).map(([id, n]) => [Math.hypot(n.x + ((p % 5) - (q % 5)) * S - x0, n.z + (Math.floor(p / 5) - Math.floor(q / 5)) * S - z0), id]).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1))]; }).filter((r) => r[2].length > 1).sort((a, b) => a[2][1][0] - b[2][1][0] || a[0] - b[0] || a[1] - b[1]);
      cast.EMPTY = B.of(reach[0][0]); cast.NEAR = B.of(reach[0][1]); for (const k of ['BUILT', 'STAYS', 'PAYS']) cast[k] = B.plots.findIndex((_, i) => !Object.values(cast).includes(i)); cast.NEVER = PEOPLE.NEVER;
      const nodes = reach[0][2].slice(0, 2).map((r) => r[1]), P = Object.fromEntries(Object.entries(cast).filter(([k]) => k !== 'NEVER').map(([k, i]) => [k, plot(i)])), { EMPTY, BUILT, NEAR, STAYS, PAYS, NEVER } = cast; o.plots = P;
      const awake = new Map(B.plots.map((_, i) => [i, g.own(plot(i), 'pace').awake])), told = new Set(), start = kept(g), wild = new Set([...start.nodes].filter(([, n]) => !n.own).map(([id]) => id)), emptied = new Map(), mine = {};
      o.trees = nodes; o.start = { height: B.a.head.height, awake: awake.get(EMPTY) }; o.stock = g.own(P.NEAR, 'stock').goods; o.stays = { nodes: Object.keys(g.kept(P.STAYS)).sort(), units: g.own(P.STAYS, 'units').map((u) => u.id) };
      let goods = start.goods, last = start, snapshot = null, half = null;
      for (let n = 0; n < BLOCKS; n++) {
        const asks = [], h = B.a.head.height + 1, turn = (i) => { asks.push([i, numbers(i), 'turn', {}]); }, closing = g.closing(), f = o.fates, has = (i) => plot(i) !== null;
        // names first, by which they are known: what a name is while its last holder's plot closes, and after
        if (n === 0) for (const [k, name] of Object.entries(NAMES)) asks.push([cast[k], CLAIMS, 'rename', { player: name }]);
        if (n === 0) asks.push([NEVER, CLAIMS, 'claim', { name: 'Nat' }], [BUILT, numbers(BUILT), 'build', L.landOrder(g.num, place(box, P.BUILT))], ...[BUILT, EMPTY, STAYS].map((i) => [i, `${PLANS}.${who(i)}`, 'save', hut()]), [NEAR, numbers(NEAR), 'trade', { type: 'offer', give: { stone: 3 }, want: { wood: 1 }, to: P.EMPTY }], [EMPTY, numbers(EMPTY), 'trade', { type: 'offer', give: { wood: 2 }, want: { stone: 1 } }], [STAYS, numbers(STAYS), 'trade', { type: 'offer', give: { stone: 2 }, want: { fiber: 9 } }]);
        if (n === 1) asks.push([BUILT, numbers(BUILT), 'trade', { type: 'offer', give: { stone: 1 }, want: { fiber: 2 }, plans: [1] }]);
        if (n === 4) { const s = g.offers({ of: P.BUILT })[0]; asks.push([NEAR, numbers(NEAR), 'trade', { type: 'accept', offer: s ? s.id : 'none' }]); }
        // the two that go away: their last turn is the first after three blocks that leaves them one block more than their time at a look
        for (const [i, limit, k] of [[EMPTY, TIMES.empty, 'EMPTY'], [BUILT, TIMES.built, 'BUILT']]) if (mine[k] === undefined) { turn(i); awake.set(i, h); if (n >= 4 && (h + limit + 1) % TIMES.every === 0) mine[k] = h; }
        // the one that comes back in time: at a look it has been away for exactly as long as it may
        if (h % TIMES.every === 0 && (h - awake.get(STAYS) === TIMES.empty || mine.STAYS === undefined)) { turn(STAYS); awake.set(STAYS, h); (mine.STAYS ||= []).push(h); }
        turn(NEAR);
        for (let i = 0; i < PEOPLE.held; i++) if (![EMPTY, BUILT, STAYS, NEAR].includes(i) && ((i + n) % 12 === 0 || (i === PAYS && n % 2 === 0))) turn(i);
        const units = g.own(P.NEAR, 'units'), due = mine.EMPTY === undefined ? null : mine.EMPTY + TIMES.empty + 1, send = (u, order) => { asks.push([NEAR, numbers(NEAR), 'order', { units: [u.id], order }]); };
        if (n === 0) send(units[0], { type: 'gather', nodeId: nodes[0], plotId: P.EMPTY });
        if (due !== null && h === due - 14) send(units[1], { type: 'gather', nodeId: nodes[1], plotId: P.EMPTY });
        if (due !== null && h === due - 4) { o.raider = units[2].id; o.sent = h; send(units[2], { type: 'raid', plotId: P.EMPTY }); }
        // in the block of the decision: an accept of its offer, and its own turn, which comes too late; then it asks, orders and claims while its land is cleared away
        if (h === due) { asks.unshift([PAYS, numbers(PAYS), 'trade', { type: 'accept', offer: (g.offers({ of: P.EMPTY })[0] || { id: 'none' }).id }]); turn(EMPTY); }
        if (closing.some((c) => c.plot === P.EMPTY) && !o.late) { o.late = true; asks.push([PAYS, numbers(PAYS), 'trade', { type: 'offer', give: { wood: 1 }, want: {}, to: P.EMPTY }]); }
        // others want a plot all the time; who lost one claims again as soon as it may: EMPTY's before BUILT's, for whom none is left
        const again = [EMPTY, BUILT].filter((i) => g.gaveUp(who(i)) && !g.gaveUp(who(i)).clearing && !has(i));
        for (const [i, name] of [[PEOPLE.NEW[0], 'Cora'], [PEOPLE.NEW[1], 'Dan'], ...again.map((i) => [i, 'Eve'])]) if (mine.EMPTY !== undefined && !has(i)) asks.push([i, CLAIMS, 'claim', { name }]);
        for (const i of [EMPTY, BUILT]) if (!has(i) && !again.includes(i) && closing.some((c) => c.who === who(i))) asks.push([i, CLAIMS, 'claim', { name: 'Eve' }], ...(h % 3 === 0 ? [[i, numbers(i), 'turn', {}], [i, numbers(i), 'order', { units: [], order: { type: 'home' } }], [i, CLAIMS, 'rename', { player: 'Still me' }]] : []));
        for (const i of [...PEOPLE.NEW, EMPTY]) if (has(i) && (i !== EMPTY || o.ends.some((e) => e.who === 'EMPTY'))) turn(i);
        if (n === BLOCKS - 12) asks.push([NEAR, `${PLANS}.${who(NEAR)}`, 'take', {}]);

        const free = g.claims().waits === null ? null : g.read(CLAIMS + '/names').map((w, p) => [w, p]).filter(([w, p]) => w === '' && p !== CLAIM.crater).map(([, p]) => p);
        for (const [i, program, entry, y] of asks) await B.call(i, program, entry, y);
        const b = await B.block(), draw = b.block.draw; box.lot = (q) => m.messages.lotOf(draw, CLAIMS, q); box.block();
        const runs = b.block.orders.map((q, k) => ({ i: B.keys.people.findIndex((p) => p.pub === q.signer), entry: q.entry, program: q.program, reason: b.reasons[k], ...box.call(q.program, q.entry, JSON.parse(q.input), q.signer) }));
        for (const r of runs) { if ((r.ending === 0) !== (r.reason === 0)) o.back.push([h, r.program, r.entry, r.reason, r.text]); const t = [Object.keys(cast).find((k) => cast[k] === r.i) || r.i, r.entry, r.text]; if (r.ending !== 0 && !told.has(J(t))) { told.add(J(t)); o.refused.push([...t, h]); } }
        if (b.height !== h || box.height !== h) throw new Error('the box is at another block');
        o.rule.push([(b.block.rules || []).map((r) => [r.name, r.ending]), box.ruled.ending, box.ruled.fuel]); const was = new Map(g.owners); g.known();
        for (const r of runs) if (r.entry === 'turn' && r.ending === 0 && r.result.begun === false && r.result.why && (r.i === EMPTY || r.i === BUILT) && !o.ends.some((e) => cast[e.who] === r.i)) (o.why ||= {})[Object.keys(cast).find((k) => cast[k] === r.i)] = r.result.why;

        // who was given up, when; what is left when a plot is free
        for (const c of g.closing()) { const k = Object.keys(cast).find((q) => who(cast[q]) === c.who) || 'someone'; if (!f[k]) f[k] = { plot: c.plot, at: h, said: c.at, away: c.away, last: k === 'NEVER' ? o.claimed : mine[k], shut: null, back: null, market: null }; if (f[k].shut === null) f[k].shut = c.shut; const d = f[k], done = (q) => { const s = g.read(q); return s !== null && s[0] === c.at && s[1] >= G; }; if (d.back === null && done(`${WILD}/back/${c.plot}`)) d.back = h; if (d.market === null && done(`${MARKET}/shut/${c.plot}`)) d.market = h; }
        if (plot(NEVER) !== null && o.claimed === undefined) { o.claimed = h; f.never = plot(NEVER); }
        const text = snapshot === null || Object.values(f).some((d) => d.shut !== undefined && !d.free) ? B.a.snapshotText() : null, keys = text ? JSON.parse(text).pairs.map(([k]) => k) : [];
        for (const [k, d] of Object.entries(f)) if (d.plot !== undefined && !d.free && g.read(`${CLAIMS}/closing/${d.plot}`) === null) {
          d.free = h; const l = g.read(`${CLAIMS}/last/${d.plot}`); o.ends.push({ who: k, plot: d.plot, height: h, last: { ...l, who: l.who === who(cast[k]) }, left: leftOf(keys, who(cast[k]), d.plot).map((q) => q.replace(who(cast[k]), k)), gaveUp: g.gaveUp(who(cast[k])), holder: g.owners.has(d.plot), name: g.read(CLAIMS + '/names')[d.plot] });
        }
        // (in the middle of EMPTY's closing: its land shut, the wild's nodes on their way or back, its keys not all gone)
        if (snapshot === null && f.EMPTY && f.EMPTY.shut !== null && !f.EMPTY.free && (f.EMPTY.back !== null || f.EMPTY.market !== null)) { snapshot = text; half = h; o.half = { height: h, keys: keys.filter((k) => k.startsWith(numbers(EMPTY) + '/')).length }; }
        if (mine.EMPTY !== undefined && plot(EMPTY) === null || f.EMPTY?.free === h) { const r = await B.a.view(CLAIMS, 'plan', J({ name: 'eve', who: who(PEOPLE.maker) })); (o.names[f.EMPTY?.free ? 'after' : 'while'] ||= []).push(JSON.parse(r.result).name); }

        // a plot drawn: which were free, whose it was
        const now = kept(g), drawn = [...g.owners].filter(([p, w]) => was.get(p) !== w);
        for (const [p, w] of drawn) {
          const i = B.keys.people.findIndex((q) => q.pub === w), rec = g.read(`${CLAIMS}/land/${p}`), before = o.ends.find((e) => e.plot === p); plus(goods, clean(rec.stock.goods)); for (const z of Object.values(rec.nodes)) { const k = g.num.nt[z.kind].g; if (k) plus(goods, { [k]: z.amount }); }
          const ids = [...Object.values(rec.nodes).map((z) => z.n), ...rec.units.map((u) => u.n)];
          o.begins.push({ i, plot: p, height: h, free, of: before ? before.who : '', goods: rec.stock.goods, room: rec.stock.room, name: g.player(p), info: g.info(p), least: Math.min(...ids), gave: before ? before.last.n : 0, counts: [rec.land.parts, rec.land.stations, rec.units.length, Object.keys(rec.nodes).length] });
        }
        for (const e of o.begins) if (e.begun === undefined && g.owners.get(e.plot) === who(e.i) && g.begun(e.plot)) {
          const p = e.plot; e.begun = h; e.first = { goods: g.own(p, 'stock').goods, parts: g.own(p, 'land').parts, stations: g.own(p, 'stations').length, units: g.own(p, 'units').map((u) => [u.kind, clean(u.carry), u.order.type]), heaps: g.own(p, 'loot'), offers: g.offers({ to: p }).length + g.offers({ of: p }).length, deals: g.dealings(p), plans: Object.keys(g.blueprints(p)).length, bought: g.bought(p).length, got: Object.values(g.own(p, 'got') || {}).filter((v) => v < e.height).length, own: Object.values(g.own(p, 'nodes')).filter((z) => z.own).length };
        }
        for (const r of runs) { const e = o.begins.find((q) => q.i === r.i && q.begun !== undefined && q.begun < h); if (e && r.entry === 'turn') (e.turns ||= []).push([r.ending, r.ending === 0 ? r.result.ticks : r.text]); }

        for (const r of runs) if (r.entry === 'build' && r.ending === 0) { o.built = r.result; plus(goods, r.result.cost || {}, -1); }
        // one keeper a node, and all goods: what grew and what a claimed land began with came, what ends with a land goes once
        for (const [id, z] of now.nodes) {
          const w = last.nodes.get(id); if (!w) continue; const { g: good, rg } = g.num.nt[z.kind];
          if (z.amount === 0 && w.amount > 0) emptied.set(id, h);
          if (z.amount > w.amount) { if (w.amount > 0 || h - (emptied.get(id) ?? h) < Math.floor((rg - 1) / TURN)) o.grew.push([h, id, w.amount, z.amount]); if (good) plus(goods, { [good]: z.amount - w.amount }); }
        }
        for (const c of [...Object.entries(f)].filter(([, d]) => d.plot !== undefined && (!d.free || d.free === h))) for (const k of ['land', 'market']) {
          const a = clean((last.of.get(c[1].plot) || {})[k] || {}), z = clean((now.of.get(c[1].plot) || {})[k] || {}); if (J(a) === J(z)) continue;
          plus(goods, a, -1); plus(goods, z); if (J(z) === '{}') o.gone.push([c[0], k, h, a]); else o.gone.push([c[0], k, h, a, z]);
        }
        if (now.twice.length) o.twice.push([h, now.twice.slice(0, 4)]); const lost = [...wild].filter((id) => !now.nodes.has(id)); if (lost.length) o.twice.push([h, 'gone', lost.slice(0, 4)]);
        if (J(clean(goods)) !== J(now.goods) && o.goods.length < 3) o.goods.push([h, clean(goods), now.goods]);

        // the diggers: whose their node is, what is left in it, what each carries; the raider
        const us = g.own(P.NEAR, 'units'), keeper = (p) => { const k = g.keeping(p); return k.startsWith(WILD) ? 'wild' : g.begun(p) ? 'land' : 'closed'; };
        o.digs.push([h, keeper(P.EMPTY), ...nodes.map((id, k) => { const u = us.find((q) => q.id === units[k].id); return [now.nodes.get(id)?.amount ?? null, u.carry.wood || 0, u.dug.some((d) => d[1] === id), u.order.type]; })]);
        if (o.raider) { const u = us.find((q) => q.id === o.raider), e = g.own(P.NEAR, 'land').edge, W = x.world.num.world.plot, far = ((P.EMPTY % 5) - (P.NEAR % 5)) * S, away = (Math.floor(P.EMPTY / 5) - Math.floor(P.NEAR / 5)) * S; o.raid.push([h, u.order.type, clean(u.carry), u.x - far >= e && u.x - far < e + W && u.z - away >= e && u.z - away < e + W]); }
        o.plans.push([h, g.bought(P.NEAR).length, Object.keys(g.blueprints(P.NEAR)).length, g.read(CLAIMS + '/papers') !== null]);
        last = now; if (n % 10 === 9 || Object.values(f).some((d) => d.shut === h || d.free === h)) o.unlike.push(...unlike(B, box).map((k) => [h, k]));
      }
      const end = JSON.parse(B.a.snapshotText()).pairs.map(([k]) => k), hold = g.own(P.STAYS, 'stock'), gone = g.own(P.NEAR, 'stock');
      o.awake = mine.STAYS; o.last = { near: gone.goods, room: gone.room, pays: g.own(P.PAYS, 'stock'), said: { near: g.dealings(P.NEAR).said, pays: g.dealings(P.PAYS).said }, offers: g.offers().map((q) => [q.by, q.to]), nodes: last.nodes.size, begun: o.begins.filter((e) => e.begun !== undefined).length, plans: end.filter((k) => k.startsWith(`${PLANS}.${who(BUILT)}/`)).length, papers: g.read(CLAIMS + '/papers') };
      o.stays = { ...o.stays, held: g.owners.get(P.STAYS) === who(STAYS), name: g.player(P.STAYS), nodesNow: Object.keys(g.kept(P.STAYS)).sort(), unitsNow: g.own(P.STAYS, 'units').map((u) => u.id), goods: clean(hold.goods), offers: g.offers({ of: P.STAYS }).map((q) => q.give), plans: Object.keys(g.blueprints(P.STAYS)).length };
      o.held = [...g.owners.keys()].length; o.wild = wild.size; o.back0 = g.gaveUp(who(BUILT));
      await m.programs.lateNodes(ed, B, snapshot, half);
      return { ...o, waited: snapshot !== null, failing: B.checks.filter((c) => !c.ok).map((c) => c.what + ' ' + J(c.got).slice(0, 200)), late: B.checks.filter((c) => /^a node/.test(c.what)).length, heads: new Set(B.nodes.map((k) => k.head.hash)).size, nodes: B.nodes.length, head: B.a.head, chain: B.genesis.chain };
    },

    async times() {
      const g = new L.Lands(x.texts), A = CLAIM.away, o = { numbers: A, seen: [], quiet: [], looks: [] }; ok(g.setup(x.few, { lands: claimWith(), ticks: TURN }), 'the World'); g.begunAt(A.every * 2 - 2);
      const [e0, e1, b0, b1] = g.owners.keys(), at = new Map(), to = (h) => { g.height = h - 1; g.block(); if (g.ruled.ending !== 0) throw new Error(g.ruled.text); (h % A.every === 0 ? o.looks : o.quiet).push(g.ruled.fuel); };
      const last = (p) => { ok(g.turn(p), 'a turn'); at.set(p, g.height); };
      g.block(); for (const p of [b0, b1]) ok(g.build(p, place(g, p)), 'a part'); for (const p of [e0, b0]) last(p); g.block(); for (const p of [e1, b1]) last(p);
      // (between two looks nothing is due: the blocks before each are played, the others left out)
      const watch = (from, looks) => { for (let k = 0; k < looks; k++) for (let h = from + k * A.every - 2; h <= from + k * A.every + 1; h++) { const had = new Set(g.owners.keys()); to(h); for (const p of had) if (!g.owners.has(p)) o.seen.push({ which: [e0, e1, b0, b1].indexOf(p), height: h, last: at.get(p), away: g.closing().find((c) => c.plot === p).away }); } };
      const start = g.height; o.start = start; watch(start + A.empty - A.every, 3); o.half = [...g.owners.keys()].length; for (let k = 0; k < 60; k++) g.block(); o.cleared = g.closing().length; watch(start + A.built - A.every, 3);
      return o;
    },

    async next() {
      const o = { runs: [] };
      for (const { again, p, held, free } of x.next) {
        const boxOf = (s) => { const g = new L.Lands(x.texts); ok(g.setup(s, { lands: claimWith({ empty: 10, built: 20, every: 5 }), names: Object.fromEntries(held.owners.map((_, q) => [q, 'Holder ' + q])), ticks: TURN }), 'the World'); g.block(); return g; };
        const both = [boxOf(held), boxOf(free)], [first, fresh] = both, old = first.owners.get(p), who = again ? old : m.crypto.hash('another'), r = { again, p, unlike: [], had: null, blocks: 0, keys: 0 }; o.runs.push(r);
        const others = (g) => { for (const q of [...g.owners.keys()]) if (g.begun(q) && !(q === p && g.owners.get(q) === old && g === first && !r.free)) ok(g.turn(q), 'a turn'); };
        first.put(p, 'stock', { goods: { coin: 9, fiber: 90, plank: 90, stone: 90, wood: 300 }, room: 5000 });
        for (let b = 0; b < 6; b++) {
          ok(first.build(p, place(first, p)), 'a part'); for (let c = 3; c < 22; c++) if (first.build(p, { type: 'station', kind: 'bed', x: c, z: 21, rot: 0 }).ending === 0) break;
          // (a block's orders of a land share its fuel: some of these are refused, `had` says what came of them)
          first.trade(p, { type: 'offer', give: { stone: 1 }, want: { wood: 1 } }); ok(first.plans(p, 'save', hut(1 + b % 3)), 'a blueprint'); ok(first.turn(p), 'its turn'); for (const g of both) { others(g); g.block(); }
        }
        r.had = [first.own(p, 'land').parts, first.own(p, 'stations').length, first.offers().length, Object.keys(first.blueprints(p)).length];
        while (first.read(CLAIMS + '/names')[p] !== '') { if (r.blocks++ > 90) throw new Error('the plot is never free'); for (const g of both) { others(g); g.block(); } }
        // numbers go on above the last holder's: the World in which nobody was there is given the same start, and then no key may differ but the marks of the closing
        r.free = true; r.left = leftOf(keysOf(first), old, p); fresh.state.apply([[`${CLAIMS}/last/${p}`, J(first.read(`${CLAIMS}/last/${p}`))]]); r.numbers = first.read(`${CLAIMS}/last/${p}`);
        const but = new Set([CLAIMS + '/count', `${WILD}/back/${p}`, `${MARKET}/shut/${p}`]), same = (what) => { const [a, b] = both.map((g) => new Map(g.state.pairs())), all = [...new Set([...a.keys(), ...b.keys()])].filter((k) => !but.has(k)); r.keys = all.length; r.unlike.push(...all.filter((k) => a.get(k) !== b.get(k)).slice(0, 4).map((k) => [what, k])); };
        const digits = (g) => g.read(CLAIMS + '/names').map((w, q) => [w, q]).filter(([w, q]) => w === '' && q !== CLAIM.crater).findIndex(([, q]) => q === p).toString(16).padStart(12, '0') + '7'.repeat(52);
        same('free'); for (const g of both) { g.lot = () => digits(g); ok(g.claim(who, { name: 'Ana' }), 'a claim'); g.block(); others(g); g.block(); ok(g.turn(p), 'its first turn'); others(g); g.block(); ok(g.turn(p), 'its second turn'); for (const q of [...g.owners.keys()]) if (q !== p) ok(g.turn(q), 'a turn'); } same('begun');
        r.begun = both.map((g) => g.owners.get(p) === who && g.begun(p));
        for (let b = 0; b < 40; b++) {
          for (const g of both) {
            g.block(); const list = Object.entries(g.kept(p)).filter(([, z]) => z.kind !== 'pond' && z.kind !== 'rock');
            for (const [k, u] of g.own(p, 'units').entries()) if (u.order.type === 'idle') g.order(p, [u.id], { type: 'gather', nodeId: list[(b * 7 + k * 5) % list.length][0], plotId: p });
            if (b === 5 || b === 21) g.build(p, place(g, p)); if (b === 9) g.build(p, { type: 'plant', kind: 'bush', x: 20, z: 20 }); if (b === 12) g.trade(p, { type: 'offer', give: { fiber: 1 }, want: { stone: 1 } }); if (b === 15) g.plans(p, 'save', hut(2));
            for (const q of [...g.owners.keys()]) ok(g.turn(q), 'a turn');
          }
          if (b % 10 === 9) same('block ' + b);
        }
        r.end = [first.own(p, 'land').parts, first.offers({ of: p }).length, Object.keys(first.blueprints(p)).length];
      }
      return o;
    },

    async all() {
      const lands = claimWith({ empty: 10, built: 20, every: 5 }), g = new L.Lands(x.texts), none = new L.Lands(x.texts), o = { rounds: [] }; ok(g.setup(x.world, { lands, ticks: TURN }), 'the World'); ok(none.setup(x.bare, { lands, ticks: TURN }), 'the World of nobody'); g.begunAt(5); o.held = g.owners.size;
      const pure = new Set(keysOf(none)), named = new RegExp(`^(${CLAIMS}/(last/\\d+|count|next)|${WILD}/(back/\\d+|\\d+/(taken|owed/\\d+))|${MARKET}/shut/\\d+)$`), values = (h) => new Map(h.state.pairs()), size = () => [...g.state.pairs()].reduce((n, [k, v]) => n + k.length + v.length, 0);
      const clear = () => {
        const from = g.height; let decided = null, most = 0; while (g.owners.size || g.closing().length) { if (g.height - from > 200) throw new Error('a closing never ends'); g.block(); if (g.ruled.ending !== 0) throw new Error(g.ruled.text); most = Math.max(most, g.ruled.fuel); if (decided === null && g.closing().length) decided = g.height; }
        const keys = keysOf(g), a = values(g), b = values(none);
        o.rounds.push({ blocks: g.height - decided, most, more: keys.filter((k) => !pure.has(k) && !named.test(k)), less: [...pure].filter((k) => !a.has(k)), names: g.read(CLAIMS + '/names').filter(Boolean).length, stays: keys.filter((k) => !pure.has(k)).length, ground: [...pure].filter((k) => k.startsWith('chain.world/') && a.get(k) !== b.get(k)), nodes: [new Set(g.nodes().map((n) => n.i)).size, g.nodes().length, none.nodes().length], size: size() });
      };
      clear();
      for (let k = 0; k < 2; k++) {
        const now = []; for (let i = 0; i < 6; i++) { const who = m.crypto.hash(`round ${k} ${i}`); g.block(); ok(g.claim(who, {}), 'a claim'); g.block(); now.push(g.read(`${CLAIMS}/of/${who}`)); }
        for (let b = 0; b < 4; b++) { for (const p of now) ok(g.turn(p), 'a turn'); g.block(); } o.begun = now.filter((p) => g.begun(p)).length; clear();
      }
      return o;
    },
  };

  for (const p of parts) {
    const t0 = performance.now();
    try { out[p] = await run[p](); } catch (e) { out.errors[p] = String((e && e.stack) || e).split('\n').slice(0, 5).join(' | '); }
    out.ms[p] = Math.round(performance.now() - t0);
  }
  return out;
}
