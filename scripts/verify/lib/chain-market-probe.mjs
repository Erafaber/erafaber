// The market as programs (delivery "chain-market", blockchain/CONTRACT.md row 11b: blockchain/game/market.era, plans.era, works.era, build.era, land.era and world.era) on chains of version 8 of two
// nodes, with real orders and blocks. The same code in Node's threads and in Chromium's workers; it imports nothing, and judges nothing: lib/chain-market-checks.mjs does.
//
//   await marketProbe(m, x, parts) -> {ms, errors, <part>: what it saw}
//   m: {chain, crypto, Node, MemoryStorage, StateStore, registry, lands (game/lands.js), load, programs (lands-programs.js), links}; x: lib/chain-market-input.mjs marketInputs()
//
//   trade    24 lands offer, give, accept, cancel, decline, save and forget blueprints in rounds of three blocks, each order asked of chain.market first, and after each round what every land has is
//            beside what the game's has; all goods of lands and keeper counted after every block; a snapshot while requests are under way and the node that starts from it, a block with one good more,
//            a node that replays all; at the end a block of orders and programs of others, and what it changed
//   jam      the same with a keeper whose queue holds three messages, and whose run fails in every third block
//   faults   the same of 6 lands, with one line of a program changed each time: what the comparison and the count say of it
//   rivals   two buyers of one bow in one block; a raider and a buyer of one bow; raiders that reach what is offered; a seller that sends no turn
//   papers   a building saved, sold, forgotten by its seller, taken and placed by its buyer in several orders
//   pile     a stockpile moved while settlers gather, and all that keeps it in place
//   crowd    orders to build among the units of eight other lands
//   hides    (delivery "chain-fair", row 11c) sellers with older offers of cheap goods open that offer their valuable goods, or call them back, in the block two raiders ask; the seller's name before,
//            between and after the raiders'; and again with a fault in the keeper
export const PARTS = ['trade', 'jam', 'faults', 'rivals', 'papers', 'pile', 'crowd', 'hides'];
export const TURN = 10;            // ticks of a turn, a turn a block
export const JAM = { queue: 3, settle: 60 };       // places in the keeper's inbox; blocks at most until a round is settled
// blocks of `pile`: the first move; orders that are refused; a raider leaves its land; and goes home; the second move, 1,200 ticks after the first; how many are compared unit by unit
export const PILE = { move: 2, raid: 40, home: 52, again: 122, tries: [3, 20, 47, 60, 121], blocks: 124, beside: 40 };

const J = JSON.stringify, MARKET = 'chain.market/';

export async function marketProbe(m, x, parts = PARTS) {
  const ed = m.crypto.ed25519, L = m.lands, out = { ms: {}, errors: {} };
  const clean = (bag) => Object.fromEntries(Object.entries(bag).filter(([, v]) => v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  const plus = (to, bag) => { for (const k of Object.keys(bag)) to[k] = (to[k] || 0) + bag[k]; return to; }, total = (bag) => Object.values(bag).reduce((n, v) => n + v, 0);

  /** A chain of `count` nodes with these lands begun, each of the first participants', the next one its maker, one stranger more. queue: another number of places in the keeper's inbox; seats(B): which participant has a plot, where not the one of its place. */
  async function chainOf(name, input, { texts = x.texts, queue = null, count = 2, seats = null } = {}) {
    const held = input.owners.filter((o) => o !== '').length, { market, ...rest } = texts;
    const keeper = queue === null ? { texts } : { texts: rest, seeds: [m.registry.seed(L.MARKET_NAME, market, L.MARKET_REACH, L.ERA, { inbox: { ...L.MARKET_INBOX, queue } })] };
    const B = await m.programs.landsBench(ed, { input, count, people: held + 2, name: 'verify market ' + name, ...keeper });
    B.stranger = held + 1; B.made = 0;
    if (seats) {
      const who = seats(B);
      B.of = (p) => who.get(p) ?? B.plots.indexOf(p);
      B.reader = new L.LandsReader(input.num, (k) => B.a.read(k), new Map(B.plots.map((p) => [p, B.pub(B.of(p))])));
    }
    // the lands a block after the World: chain.claims reads what chain.world holds as the last block left it
    for (const [entry, y] of L.worldSteps(input, { ticks: TURN })) await B.call(held, L.WORLD, entry, y);
    while (B.a.queueLength > 0) B.made += (await B.block()).reasons.filter((r) => r !== 0).length;
    for (const [entry, y] of L.claimSteps(input, { owner: (p) => B.pub(B.of(p)) })) await B.call(held, L.CLAIMS, entry, y);
    for (const [entry, y] of L.wildSteps(input, { ticks: TURN })) await B.call(held, L.WILD, entry, y);
    while (B.a.queueLength > 0) B.made += (await B.block()).reasons.filter((r) => r !== 0).length;
    await B.turns();
    B.made += (await B.block()).reasons.filter((r) => r !== 0).length;
    B.begun = goodsOf(B); B.goods = [];
    return B;
  }
  /**
   * All goods, each once: stocks, loads, weapons held, heaps, what a land granted another and that has not taken it yet; requests the keeper has not answered, which lie in the land's own key `deal`; and
   * the keeper's: offers, records not taken, what it owes raiders.
   */
  function goodsOf(B) {
    const g = B.reader, t = {}, all = B.plots, read = (k) => { const v = B.a.read(k); return v === undefined || v === null ? null : JSON.parse(v); };
    for (const p of all) {
      plus(t, g.own(p, 'stock').goods);
      for (const u of g.own(p, 'units')) { plus(t, u.carry); if (u.weapon > 0) plus(t, { [g.num.wpn[u.weapon]]: 1 }); }
      for (const h of g.own(p, 'loot') || []) plus(t, h.goods);
      const got = g.own(p, 'got') || {}, at = read(MARKET + 'at/' + p) || { open: [], recs: [], took: 0 };
      for (const q of all) for (const e of g.own(q, 'owed/' + p) || []) if (e[0] > (got[q] || 0)) plus(t, e[2]);
      for (const a of (g.own(p, 'deal') || { asks: [] }).asks) if (a[0] > at.took) { if (a[1] === 'offer') plus(t, a[2]); else if (a[1] === 'accept') plus(t, a[3]); }
      for (const [n] of at.open) plus(t, read(`${MARKET}offer/${p}.${n}`).give);
      for (const [h] of at.recs) if (h > (got.m || 0)) plus(t, read(`${MARKET}to/${p}/${h}`)[0]);
      for (const e of read(MARKET + 'owed/' + p) || []) if (e[0] > (got[g.num.world.plots] || 0)) plus(t, e[2]);
    }
    return J(clean(t));
  }
  /** The next block, and the goods counted after it. */
  async function step(B, silent = []) {
    await B.turns(B.plots.filter((p) => !silent.includes(p)));
    return counted(B, await B.block());
  }
  function counted(B, b) { const now = goodsOf(B); if (now !== B.begun && B.goods.length < 3) B.goods.push([b.height, B.begun, now]); return b; }
  const receiptOf = (b, program, entry, signer, nth = 0) => { const l = b.block.orders.map((o, i) => [o, i]).filter(([o]) => o.program === program && (o.entry || 'main') === entry && o.signer === signer); return l[nth] ? b.block.receipts[l[nth][1]] : null; };
  const failing = (B) => B.checks.filter((c) => !c.ok).map((c) => c.what);
  const summary = (B) => ({ chain: B.genesis.chain, made: B.made, goods: B.goods, head: B.a.head, failing: failing(B), blocks: B.blocks });
  const pairsOf = (B, ...names) => J(JSON.parse(B.a.snapshotText()).pairs.filter(([k]) => names.some((n) => k.startsWith(n))));
  const follow = async (B, node) => { for (let h = node.head.height + 1; h <= B.a.head.height; h++) { const r = await node.receive(await B.a.blockText(h)); if (!r.ok) return [h, r.why]; } return null; };
  const alike = (B, node) => J(node.head) === J(B.a.head) && node.snapshotText() === B.a.snapshotText();
  async function latecomers(B, snapshot) {
    const storage = new m.MemoryStorage(); await storage.put('snapshot', snapshot.text);
    const late = await m.Node.load({ genesis: B.genesis, crypto: ed, storage }), fresh = await m.Node.create({ genesis: B.genesis, crypto: ed }), from = late.head.height;
    return { late: { from, at: snapshot.height, asks: snapshot.asks, after: B.a.head.height - from, refused: await follow(B, late), same: alike(B, late) }, replay: { refused: await follow(B, fresh), same: alike(B, fresh) } };
  }
  /** The next block, made by its author, given to the other node first with one good more in a record of the keeper's, signed again by the author. */
  async function forged(B, o) {
    const other = B.nodes[1], text = (await B.a.author()).text, y = JSON.parse(text), pairs = JSON.parse(B.a.snapshotText()).pairs, head = J(other.head), digest = (l) => m.StateStore.fromPairs(l).digest();
    const sign = async (z0) => { const z = { ...z0 }; delete z.sig; z.sig = await B.keys.author.sign(m.chain.blockSigText(m.chain.blockHash(z))); return m.chain.blockText(z); };
    const found = pairs.find(([k, v]) => k.startsWith(MARKET + 'to/') && k.endsWith('/' + y.height) && Object.keys(JSON.parse(v)[0]).length > 0);
    if (!found) throw new Error('no record of the keeper in the block to forge');
    const [key, was] = found, r0 = JSON.parse(was), kind = Object.keys(r0[0])[0], lied = J([{ ...r0[0], [kind]: r0[0][kind] + 1 }, ...r0.slice(1)]);
    const r = await other.receive(await sign({ ...y, state: digest(pairs.map(([k, v]) => [k, k === key ? lied : v])) })), kept = J(other.head) === head, whole = digest(pairs) === y.state, same = (await sign(y)) === text, t = await other.receive(text);
    o.forged = { lied: lied !== was, refused: !r.ok, why: r.why || '', kept, whole, same, honest: t.ok && J(other.head) === J(B.a.head) };
    if (!t.ok) throw new Error('the other node refused a block: ' + t.why);
    return { height: B.a.head.height, block: y, reasons: y.receipts.map((z) => z.reason) };
  }

  // ---- beside the game's market

  /** Rounds of orders, each let to settle before the next. stop: at the first difference (a fault is looked for). */
  async function rounds(name, input, { texts, queue = null, settle = 3, stop = false, extras = false, count = 2 } = {}) {
    const B = await chainOf(name, input.setup, { texts, queue, count }), g = B.reader, offers = new Map(), papers = new Map(), o = { bad: [], orders: [], took: [], refused: 0, lost: 0, forged: null, others: null, fuel: 0 };
    const say = (...what) => { if (o.bad.length < 10) o.bad.push(what); }, plansOf = (p) => 'chain.plans.' + B.pub(B.of(p)), number = (p, id) => { const e = papers.get(id); return e && e[0] === p ? e[1] : 99; };
    const compare = (r, want) => {
      const back = new Map([...offers].map(([a, b]) => [b, a]));
      for (const p of B.plots) {
        const s = g.own(p, 'stock'), t = want.lands[p], list = Object.entries(g.blueprints(p)).map(([n, b]) => [Number(n), b.name, b.author, b.parts, clean(b.cost)]).sort((a, b) => a[0] - b[0]);
        if (J(clean(s.goods)) !== J(t.goods)) say(r, p, 'goods', clean(s.goods), t.goods);
        if (s.room - total(s.goods) !== t.free) say(r, p, 'room', s.room - total(s.goods), t.free);
        const theirs = t.plans.map(([id, n, by, k, cost]) => [number(p, id), n, B.pub(B.of(by)), k, cost]).sort((a, b) => a[0] - b[0]);
        if (J(list) !== J(theirs)) say(r, p, 'blueprints', list, theirs);
        for (const [n, , , k] of list) if (g.blueprint(p, n).parts.length !== k) say(r, p, 'the parts of a blueprint', n);
      }
      const here = Object.fromEntries(g.offers().map((f) => [back.get(f.id) || f.id, [f.by, clean(f.give), clean(f.want), f.to, f.plans]])), there = Object.fromEntries((want.offers || []).map(([id, f]) => [id, [f.by, f.give, f.want, f.to, f.plans]]));
      for (const id of new Set([...Object.keys(here), ...Object.keys(there)])) {
        // the blueprints of an offer by their seller's numbers: one may be forgotten since, and its number is not in `papers` of the living any more, but stays known
        const a = here[id], b = there[id] && [...there[id].slice(0, 4), there[id][4].map((k) => papers.get(k)[1])];
        if (J(a) !== J(b)) say(r, 'offer ' + id, a ?? 'not here', b ?? 'not in the game');
      }
    };
    compare('at the start', { lands: input.first });
    let snapshot = null;
    for (let r = 0; r < input.rounds.length && !(stop && (o.bad.length || B.goods.length)); r++) {
      const f = input.rounds[r], rows = [], had = new Map(B.plots.map((p) => [p, { offers: g.offers({ of: p }).map((q) => q.id), plans: Object.keys(g.blueprints(p)).map(Number) }]));
      for (const w of f.orders) {
        const p = w.plot, y = w.order, nth = rows.filter((q) => q.plot === p && q.entry === (y.type === 'save' || y.type === 'forget' ? y.type : 'trade')).length;
        if (y.type === 'save' || y.type === 'forget') {
          const input1 = y.type === 'save' ? { name: y.name, parts: y.parts } : { id: number(p, y.id) }, plan = y.type === 'save' && !stop ? await B.a.view(L.PLANS, 'look', J({ ...input1, who: B.pub(B.of(p)) })) : null;
          await B.call(B.of(p), plansOf(p), y.type, input1); rows.push({ ...w, plan, entry: y.type, nth }); continue;
        }
        const order = y.type === 'offer' ? { type: 'offer', give: y.give, want: y.want, plans: y.plans.map((id) => number(p, id)), ...(y.to === undefined ? {} : { to: y.to }) } : { type: y.type, offer: offers.get(y.offer) || 'none' };
        // asked first of the keeper on a node: what it says is of the last block, so of a land's first order in this one
        const plan = nth === 0 && !stop ? await B.a.view(L.MARKET, 'plan', J({ order, plot: p })) : null;
        await B.ask(p, 'trade', order); rows.push({ ...w, plan, entry: 'trade', nth });
      }
      let n = 0;
      for (;;) {
        n++;
        if (n === 3 || (n > 3 && n % 3 === 0)) for (const p of B.plots) if (g.bought(p).length) await B.call(B.of(p), plansOf(p), 'take', {});
        let b;
        if (extras && n === 2 && o.forged === null && r >= 4) { await B.turns(); b = counted(B, await forged(B, o)); } else b = await step(B);
        const msgs = b.block.messages || { lost: [], refused: [], runs: [] }, to = (l) => l.filter((q) => q.to === L.MARKET);
        o.refused += to(msgs.refused).length; o.lost += to(msgs.lost).length + to(msgs.runs).filter((q) => q.reason !== 0).reduce((k, q) => k + q.count, 0);
        for (const q of to(msgs.runs)) o.fuel = Math.max(o.fuel, q.fuel);
        b.block.orders.forEach((q, i) => { if (b.reasons[i] !== 0 && (q.entry === 'turn' || q.entry === 'take')) say(r, 'an order to ' + q.entry, b.reasons[i]); });
        if (n === 1) {
          for (const w of rows) {
            const rec = receiptOf(b, w.entry === 'trade' ? B.name(w.plot) : plansOf(w.plot), w.entry, B.pub(B.of(w.plot)), w.nth), yes = rec !== null && rec.reason === 0;
            const plan = w.plan === null ? null : w.plan.ending === 0 ? '' : w.plan.text || '?';
            o.orders.push([r, w.plot, w.order.type, rec && rec.reason, plan]);
            if (yes !== w.game.ok) say(r, w.plot, w.order.type, yes ? 'taken' : 'refused', plan, 'in the game', w.game.ok ? 'taken' : w.game.why);
            if (plan !== null && (plan === '') !== yes) say(r, w.plot, w.order.type, 'the dry run said', plan || 'taken', 'and it was', yes ? 'taken' : 'refused');
          }
          if (extras && r === 6) snapshot = { height: b.height, text: B.a.snapshotText(), asks: B.plots.reduce((k, p) => k + g.dealings(p).asks.length, 0) };
        }
        const open = B.plots.some((p) => { const d = g.dealings(p); return d.asks.length > 0 || d.came.length > 0 || g.bought(p).length > 0; });
        if ((n >= 3 && !open) || n >= settle) { if (open) say(r, 'not settled after blocks', n); break; }
      }
      o.took.push(n);
      // what was made: the new offers and blueprints of a land, in their order, are the game's in theirs
      for (const p of B.plots) {
        const mine = rows.filter((w) => w.plot === p && w.game.ok), news = g.offers({ of: p }).map((q) => q.id).filter((id) => !had.get(p).offers.includes(id)).sort((a, b) => Number(a.split('.')[1]) - Number(b.split('.')[1]));
        mine.filter((w) => w.order.type === 'offer').forEach((w, i) => offers.set(w.game.id, news[i] || 'missing'));
        const made = Object.keys(g.blueprints(p)).map(Number).filter((k) => !had.get(p).plans.includes(k)).sort((a, b) => a - b), ids = mine.flatMap((w) => (w.order.type === 'save' ? [w.game.id] : w.game.bought || []));
        ids.forEach((id, i) => papers.set(id, [p, made[i] ?? -1]));
      }
      compare(r, f.after);
    }
    if (!extras) return { ...o, ...summary(B) };
    if (snapshot === null || o.forged === null) throw new Error('no snapshot or no forged block: too few rounds');
    o.others = await strangers(B);
    return { ...o, ...await latecomers(B, snapshot), ...summary(B) };
  }

  /** Orders and programs of who is no land's participant, of a neighbour, and of a copy of the lands' rule without a land: what they change. */
  async function strangers(B) {
    const g = B.reader, i = B.stranger, who = B.pub(i), open = g.offers().filter((f) => f.to < 0), f = open[0], V = f.by, N = B.plots.find((p) => p !== V), o = { taken: [], said: [], block: 0 };
    await B.order(B.p(i), m.links.mine6('land', { source: 'entry fn go(x) { return send("chain.market", x, null); }\nentry fn ask(x) { let r = attempt(x[0], x[1]); if r.ok { return 0; } return r.reason; }\nfn main(x) { return 0; }\n', reach: {} }));
    const b0 = await B.block(); o.installed = b0.reasons;
    // the lands are asked for no turn from here: whatever changes is the others' doing
    const names = [L.MARKET + '/', L.PLANS + '.', L.LAND + '.'], was = pairsOf(B, ...names), raid = [[3, B.name(V) + '/', g.own(N, 'units')[0].id, 10, 1, B.a.head.height, V]], mine = Number(Object.keys(g.blueprints(V))[0] || 1);
    const trades = [{ type: 'accept', offer: f.id }, { type: 'cancel', offer: f.id }, { type: 'offer', give: { coin: 1 }, want: { gold: 1 } }];
    for (const j of [i, B.of(N)]) {
      for (const y of trades) await B.call(j, B.name(V), 'trade', y);
      await B.call(j, L.MARKET, 'wake', raid);
      await B.call(j, 'chain.plans.' + B.pub(B.of(V)), 'forget', { id: mine }); await B.call(j, 'chain.plans.' + B.pub(B.of(V)), 'save', { name: 'mine', places: [] });
      await B.call(j, B.name(V), 'build', { type: 'pile', x: 200000, z: 200000 });
    }
    // a copy of the lands' rule and of the blueprints' for a key that holds no land
    for (const y of trades) await B.call(i, L.LAND + '.' + who, 'trade', y);
    await B.call(i, L.PLANS + '.' + who, 'save', { name: 'x', parts: [['box', 'wood', 0, 0, 0, 10000, 10000, 10000, 0, false, '']] });
    const refused = B.a.queueLength;
    // and its program, which may run as it likes: by message, by a call along its run
    await B.call(i, who + '.land', 'go', raid); await B.call(i, who + '.land', 'go', null); await B.call(i, who + '.land', 'ask', ['chain.market:wake', raid]); await B.call(i, who + '.land', 'ask', [B.name(V) + ':trade', trades[0]]);
    const b = await B.block(); o.block = refused;
    o.taken = b.block.orders.map((z, k) => [z.program, z.entry, b.reasons[k]]).filter(([p, , r]) => r === 0 && p !== who + '.land').map(([p, e]) => [p, e]);
    o.hand = b.block.orders.map((z, k) => [z.program, b.reasons[k]]).filter(([p]) => p === who + '.land').map((e) => e[1]);
    o.said = (b.block.messages || { refused: [] }).refused.map((e) => [e.from === who + '.land', e.to, e.reason]); o.runs = 0;
    for (let n = 0; n < 2; n++) o.runs += ((await B.block()).block.messages || { runs: [] }).runs.length;
    o.same = pairsOf(B, ...names) === was;
    return o;
  }

  // ---- what stands on a land, without ids

  function building(g, p) {
    const e = g.num.world.wild, side = g.num.world.plot / g.num.nav.cell, off = e / g.num.nav.cell, stock = g.own(p, 'stock'), forms = new Map(), form = (i) => { const c = Math.floor(i / 5); if (!forms.has(c)) forms.set(c, g.own(p, 'form/' + c)); return forms.get(c)[i % 5]; };
    const list = g.own(p, 'parts').map((a, i) => [a, i]).filter(([a]) => a[7] > 0).map(([a, i]) => { const f = form(i); return [a[1] - e, a[2] - e, a[3] * 2, a[4] * 2, f[0], f[1], f[2], f[3], f[4], f[5], a[7], a[8], a[9]]; });
    let grid = '';
    for (let cz = 0; cz < side; cz++) { const row = g.own(p, 'grid/' + (cz + off)) || [0, 0, 0, 0]; for (let cx = 0; cx < side; cx++) grid += Math.floor(row[Math.floor((cx + off) / 24)] / 4 ** ((cx + off) % 24)) % 4; }
    return { parts: list, stations: g.own(p, 'stations').map((s) => [s.type, s.x - e, s.z - e, s.hp]), goods: clean(stock.goods), room: stock.room, grid };
  }
  /** Two lists of parts as sets, places within `near`: how many of either have no other. */
  function unlike(here, there, near) {
    const left = [...there]; let alone = 0;
    for (const a of here) { const i = left.findIndex((b) => Math.abs(a[0] - b[0]) <= near && Math.abs(a[1] - b[1]) <= near && J([...a.slice(2, 8), a[8] % 360000, ...a.slice(9)]) === J([...b.slice(2, 8), b[8] % 360000, ...b.slice(9)])); if (i < 0) alone++; else left.splice(i, 1); }
    return alone + left.length;
  }
  const cells = (here, game) => [...game].filter((c, i) => c !== '?' && c !== here[i]).length;

  const run = {
    trade: () => rounds('trade', x.trade, { extras: true }),
    jam: () => rounds('jam', x.jam, { texts: x.failing, queue: JAM.queue, settle: JAM.settle }),

    async faults() {
      const o = {}, see = async (texts) => { try { const r = await rounds('faults', x.small, { texts, stop: true, count: 1, settle: 4 }); return { goods: r.goods.length, bad: r.bad.length, first: J(r.goods[0] || r.bad[0] || null).slice(0, 160) }; } catch (e) { return { error: String(e && e.message).slice(0, 160) }; } };
      o.none = await see(x.texts);
      for (const [name, texts] of Object.entries(x.faults)) o[name] = await see(texts);
      return o;
    },

    async rivals() {
      const { setup, toys, meets, spoils, asleep, pool } = x.rivals, B = await chainOf('rivals', setup), g = B.reader, name = (p) => B.name(p), o = { toys: [], meets: [], spoils: [], asleep: null };
      const stock = (p) => { const s = g.own(p, 'stock'); return [clean(s.goods), s.room]; }, load = (p) => clean(g.own(p, 'units').reduce((n, u) => plus(n, u.carry), {})), said = (p, id) => g.dealings(p).said.filter((e) => e[1] === id).map((e) => e[2]).at(-1) || '';
      const offer = async (p, spec) => B.ask(p, 'trade', { type: 'offer', plans: [], ...spec }), idOf = (p, i = 0) => g.offers({ of: p })[i].id;
      for (const s of toys) await offer(s.S, { give: { bow: 1 }, want: { coin: 30 } });
      for (const s of meets) await offer(s.S, { give: { bow: 1 }, want: { coin: 9 } });
      for (const s of spoils) for (const f of s.offers) await offer(s.S, f);
      await offer(asleep.S, asleep);
      for (let i = 0; i < 3; i++) await step(B);
      const quiet = [asleep.S, ...spoils.filter((s) => s.quiet).map((s) => s.S)], left = [...pool];
      // the offers by their names, and to each raider of `meets` a buyer whose name is before or after its own
      toys.forEach((s) => { s = Object.assign(s, { id: idOf(s.S) }); }); asleep.id = idOf(asleep.S);
      for (const s of meets) { s.id = idOf(s.S); const i = left.findIndex((p) => (name(p) < name(s.R)) === s.lower); if (i < 0) throw new Error('no buyer with such a name'); s.B = left.splice(i, 1)[0]; }
      for (const s of spoils) s.ids = s.offers.map((_, i) => idOf(s.S, i));
      const start = new Map(B.plots.map((p) => [p, stock(p)]));
      // the raiders are sent; their lands ask in the turn of the block after, the one in which the buyers order
      for (const s of [...meets, ...spoils]) await B.ask(s.R, 'order', { units: [g.own(s.R, 'units')[0].id], order: { type: 'raid', plotId: s.S } });
      const sent = await step(B, quiet); o.sent = sent.block.orders.map((z, i) => (z.entry === 'order' ? sent.reasons[i] : 0)).filter((v) => v !== 0);
      for (const [i, s] of toys.entries()) for (const p of i ? [s.Y, s.X] : [s.X, s.Y]) await B.ask(p, 'trade', { type: 'accept', offer: s.id });
      for (const s of meets) await B.ask(s.B, 'trade', { type: 'accept', offer: s.id });
      await B.ask(asleep.B, 'trade', { type: 'accept', offer: asleep.id });
      const b0 = await step(B, quiet); o.orders = b0.block.orders.map((z, i) => (z.entry === 'trade' ? b0.reasons[i] : 0)).filter((v) => v !== 0);
      o.paid = toys.map((s) => [s.X, s.Y].map((p) => stock(p)[0].coin || 0));
      // in which block the keeper heard of the raid, and in which it answered the buyer
      const b1 = await step(B, quiet), heard = meets.map((s) => [JSON.parse(B.a.read(`${MARKET}at/${s.S}`)).hit[0], (g.dealings(s.B).said.filter((e) => e[1] === s.id).at(-1) || [0])[0]].map((h) => h - b1.height));
      const early =toys.map((s) => [said(s.X, s.id), said(s.Y, s.id)]);
      const b2 = await step(B, quiet); o.within = b2.height - b0.height;
      toys.forEach((s, i) => { const won = stock(s.X)[0].bow ? 'X' : 'Y'; o.toys.push({ first: name(s.X) < name(s.Y) ? 'X' : 'Y', won, bows: [s.S, s.X, s.Y].map((p) => stock(p)[0].bow || 0).reduce((n, v) => n + v, 0), coins: [s.S, won === 'X' ? s.X : s.Y, won === 'X' ? s.Y : s.X].map((p) => stock(p)[0].coin || 0), rooms: [s.S, s.X, s.Y].map((p) => stock(p)[1]), said: early[i], open: g.offers({ of: s.S }).length }); });
      const spoil = new Map(); for (const s of [...meets, ...spoils]) spoil.set(s.R, load(s.R));
      for (let i = 0; i < 2; i++) { await step(B, quiet); for (const s of [...meets, ...spoils]) if (!Object.keys(spoil.get(s.R)).length) spoil.set(s.R, load(s.R)); }
      for (const [i, s] of meets.entries()) o.meets.push({ lower: s.lower, heard: heard[i], spoil: spoil.get(s.R), buyer: stock(s.B), seller: stock(s.S), open: g.offers({ of: s.S }).length, said: said(s.B, s.id) });
      for (const s of spoils) if (s.quiet) { o.waits = { stock: stock(s.S), came: g.dealings(s.S).came.length }; }
      o.asleep = { stock: stock(asleep.S), was: start.get(asleep.S), tick: B.tick(asleep.S) - setup.tick, came: g.dealings(asleep.S).came.map((r) => [r[1], r[2]]), buyer: stock(asleep.B), said: said(asleep.S, asleep.id), open: g.offers({ of: asleep.S }).length };
      // those who slept wake
      for (let i = 0; i < 2; i++) await step(B);
      o.asleep.woken = stock(asleep.S);
      for (const s of spoils) o.spoils.push({ quiet: s.quiet, got: spoil.get(s.R), stock: stock(s.S)[0], free: stock(s.S)[1] - total(stock(s.S)[0]), open: g.offers({ of: s.S }).map((f) => s.ids.indexOf(f.id)) });
      return { ...o, ...summary(B) };
    },

    // three lands a scene: S has cheap goods open in two offers, and its valuable ones in stock (`offers`), in stock again after an offer called back (`again`), or open too (`calls back`)
    async hides() {
      const { setup, scenes, cheap, dear } = x.hides;
      // of the three participants of a scene, S is the one with as many raiders' names before its own as s.before says
      const seats = (B) => new Map(scenes.flatMap((s) => { const plots = [s.S, ...s.R], l = plots.map((p) => B.plots.indexOf(p)).sort((a, b) => (B.pub(a) < B.pub(b) ? -1 : 1)), [own] = l.splice(s.before, 1); return [[s.S, own], ...s.R.map((p, i) => [p, l[i]])]; }));
      const play = async (texts, count) => {
        const B = await chainOf('hides', setup, { texts, count, seats }), g = B.reader, o = { refused: [], rows: [] }, gold = new Map(), spoil = new Map();
        const next = async () => { const b = await step(B); b.block.orders.forEach((z, i) => { if (b.reasons[i] !== 0) o.refused.push([b.height, z.entry, b.reasons[i]]); }); return b; };
        for (const s of scenes) for (const f of cheap) await B.ask(s.S, 'trade', { type: 'offer', plans: [], ...f });
        for (let i = 0; i < 3; i++) await next();
        for (const s of scenes) if (s.way !== 'offers') await B.ask(s.S, 'trade', { type: 'offer', plans: [], ...dear });
        for (let i = 0; i < 3; i++) await next();
        for (const s of scenes) if (s.way !== 'offers') gold.set(s.S, g.offers({ of: s.S }).at(-1).id);
        for (const s of scenes) if (s.way === 'again') await B.ask(s.S, 'trade', { type: 'cancel', offer: gold.get(s.S) });
        for (let i = 0; i < 3; i++) await next();
        const open = scenes.map((s) => [g.offers({ of: s.S }).length, clean(g.own(s.S, 'stock').goods)]);
        for (const s of scenes) for (const p of s.R) await B.ask(p, 'order', { units: [g.own(p, 'units')[0].id], order: { type: 'raid', plotId: s.S } });
        await next();
        // the block in which the raiders' lands ask, and the seller hides what it can
        for (const s of scenes) await B.ask(s.S, 'trade', s.way === 'calls back' ? { type: 'cancel', offer: gold.get(s.S) } : { type: 'offer', plans: [], ...dear });
        await next();
        const b = await next(), heard = scenes.map((s) => JSON.parse(B.a.read(`${MARKET}at/${s.S}`)).hit[0] - b.height);
        const look = () => { for (const s of scenes) for (const p of s.R) { const u = clean(g.own(p, 'units').reduce((n, v) => plus(n, v.carry), {})); if (!spoil.has(p) && Object.keys(u).length) spoil.set(p, u); } };
        look(); for (let i = 0; i < 4; i++) { await next(); look(); }
        scenes.forEach((s, i) => {
          const loads = s.R.map((p) => spoil.get(p) || {}), st = g.own(s.S, 'stock'), left = g.offers({ of: s.S }), names = [s.S, ...s.R].map((p) => B.name(p));
          o.rows.push({ way: s.way, before: names.slice(1).filter((w) => w < names[0]).length, open: open[i], heard: heard[i], loads, got: clean(loads.reduce((n, u) => plus(n, u), {})), stock: clean(st.goods), free: st.room - total(st.goods), left: left.map((f) => clean(f.give)), waits: g.dealings(s.S).asks.length + g.dealings(s.S).came.length });
        });
        return { ...o, ...summary(B) };
      };
      return { ...await play(x.texts, 2), blind: (({ rows, goods, refused }) => ({ rows: rows.map((r) => r.got), goods, refused }))(await play(x.hides.blind, 1)) };
    },

    async papers() {
      const { setup, S, B: buyer, name, want, at, bad } = x.papers, B = await chainOf('papers', setup), g = B.reader, plansOf = (p) => 'chain.plans.' + B.pub(B.of(p)), o = { refused: [] };
      const next = async () => { const b = await step(B); b.block.orders.forEach((z, i) => { if (b.reasons[i] !== 0) o.refused.push([b.height, z.entry, b.reasons[i]]); }); return b; };
      await B.call(B.of(S), plansOf(S), 'save', { name }); await next();
      await B.ask(S, 'trade', { type: 'offer', plans: [1], want }); await next(); await next();
      const offer = g.offers()[0], made = g.blueprint(S, 1); o.saved = [Object.keys(g.blueprints(S)).length, made.parts.length, made.name];
      await B.ask(buyer, 'trade', { type: 'accept', offer: offer.id }); await B.call(B.of(S), plansOf(S), 'forget', { id: 1 }); await next(); await next();
      o.waits = [g.bought(buyer).length, Object.keys(g.blueprints(S)).length];
      // the seller's next orders to its collection sweep out what nobody needs: not this one, which its buyer has not taken
      for (let i = 0; i < 3; i++) { await B.call(B.of(S), plansOf(S), 'save', { name: 'other ' + i, places: [[0, g.own(S, 'parts')[0][0]]] }); await next(); }
      await B.call(B.of(buyer), plansOf(buyer), 'take', {}); await next();
      const [id] = Object.keys(g.blueprints(buyer)), bp = g.blueprint(buyer, id);
      o.bought = { same: J(bp) === J(made), author: bp.author === B.pub(B.of(S)), name: bp.name, parts: bp.parts.length, cost: clean(bp.cost), goods: clean(g.own(buyer, 'stock').goods), seller: clean(g.own(S, 'stock').goods) };
      await B.call(B.of(S), plansOf(S), 'save', { name: 'last', places: [[0, g.own(S, 'parts')[0][0]]] }); await next();
      o.text = [B.a.read(`${plansOf(S)}/bp/1`) ?? null, B.a.read(`${plansOf(buyer)}/bp/${id}`) !== null];
      /** A bench of its own on a copy of what the node holds: what a player's AI makes. */
      const scratch = () => { const s = new L.Lands(x.texts); s.num = g.num; s.owners = new Map(g.owners); s.state.apply(JSON.parse(B.a.snapshotText()).pairs); s.height = B.a.head.height; s.block(); return s; };
      const no = L.placing(scratch(), buyer, bp, bad), yes = L.placing(scratch(), buyer, bp, at);
      o.no = no.refused && no.refused.text; o.plan = { cost: clean(yes.cost), missing: yes.missing, refused: yes.refused, orders: yes.orders.map((y) => y.parts.length) };
      // from here goods become walls: they are not counted, but compared with the game's at the end
      for (const y of yes.orders) { await B.ask(buyer, 'build', L.landOrder(g.num, y)); await B.turns(); const b = await B.block(); b.block.orders.forEach((z, i) => { if (b.reasons[i] !== 0) o.refused.push([b.height, z.entry, b.reasons[i]]); }); }
      const h = building(g, buyer); o.built = { parts: h.parts.length, unlike: unlike(h.parts, x.papers.game.building, 10), cells: cells(h.grid, x.papers.game.grid), goods: h.goods, room: h.room };
      return { ...o, ...summary(B) };
    },

    async pile() {
      const { setup, V, A, frames } = x.pile, B = await chainOf('pile', setup), g = B.reader, e = g.num.world.wild, o = { bad: [], asks: [], orders: [], short: 0, spoil: null, refused: [] };
      const say = (...w) => { if (o.bad.length < 8) o.bad.push(w); }, view = async (y) => { const r = await B.a.view(L.BUILD, 'plan', J({ order: L.landOrder(g.num, { type: 'pile', ...y }), plot: V })); return r.ending === 0 ? '' : r.text; };
      for (const [b, f] of frames.entries()) {
        if (f.asks.length) o.asks.push(await view(x.pile.ask));
        for (const y of f.orders) await B.ask(V, 'build', L.landOrder(g.num, { type: 'pile', x: y.x, z: y.z }));
        const plan = f.orders.length ? await view(f.orders[0]) : '';
        for (const u of f.units) await B.ask(u.plot, 'order', { units: u.units, order: u.order });
        const t0 = B.tick(V); await B.turns(); const c = await B.block();
        if (B.tick(V) !== t0 + TURN) o.short++;
        c.block.orders.forEach((z, i) => { if (z.entry !== 'build' && c.reasons[i] !== 0) o.refused.push([b, z.entry, c.reasons[i]]); });
        for (const y of f.orders) o.orders.push([b, y.ok, receiptOf(c, B.name(V), 'build', B.pub(B.of(V))).reason, plan]);
        const at = g.own(V, 'land').stockpile.map((v) => (v - e) / 1e4); if (J(at) !== J(f.after.pile)) say(b, 'stockpile', at, f.after.pile);
        if (b < PILE.beside) {
          const here = clean(g.own(V, 'stock').goods); if (J(here) !== J(f.after.goods)) say(b, 'goods', here, f.after.goods);
          const us = new Map(g.own(V, 'units').map((u) => [u.id, u]));
          for (const [id, ux, uz, carry] of f.after.units) { const u = us.get(id); if (!u || Math.abs(u.x - e - ux) > 100 || Math.abs(u.z - e - uz) > 100 || J(clean(u.carry)) !== J(carry)) say(b, id, u ? [u.x - e, u.z - e, clean(u.carry)] : null, [ux, uz, carry]); }
          if (b === PILE.move) o.had = here; if (b === PILE.beside - 1) o.has = here;
        }
      }
      o.spoil = clean(g.own(A, 'units').reduce((n, u) => plus(n, u.carry), { ...g.own(A, 'stock').goods })); o.game = frames.at(-1).after.spoil;
      // goods were gathered: they are compared, not counted
      return { ...o, ...summary(B) };
    },

    async crowd() {
      const { setup, V, others, frames } = x.crowd, B = await chainOf('crowd', setup), g = B.reader, o = { rows: [], bad: [], lands: 0, turns: 0 };
      const ground = () => { const f = m.load.frameOf(g.num, V), e = g.num.world.wild, side = g.num.world.plot; return others.map((p) => { const q = m.load.frameOf(g.num, p); return g.own(p, 'units').filter((u) => { const a = u.x + q.x - f.x - e, b = u.z + q.z - f.z - e; return a >= 0 && b >= 0 && a < side && b < side; }).length; }); };
      for (const [b, f] of frames.entries()) {
        o.lands = b === 0 ? ground().filter((n) => n > 0).length : Math.min(o.lands, ground().filter((n) => n > 0).length);
        const y = L.landOrder(g.num, f.order), plan = await B.a.view(L.BUILD, 'plan', J({ order: y, plot: V }));
        await B.ask(V, 'build', y); await B.turns(); const c = await B.block(), rec = receiptOf(c, B.name(V), 'build', B.pub(B.of(V)));
        if (c.reasons.some((r, i) => r !== 0 && c.block.orders[i].entry !== 'build')) o.turns++;
        o.rows.push([f.say, f.ok, rec.reason, plan.ending === 0 ? '' : plan.text, rec.fuel]);
        const h = building(g, V), at = unlike(h.parts, f.after.parts, 0) + Math.abs(h.stations.length - f.after.stations.length) + cells(h.grid, f.after.grid);
        if (at || J(h.goods) !== J(f.after.goods)) o.bad.push([f.say, h.parts.length, f.after.parts.length, h.stations, cells(h.grid, f.after.grid), h.goods, f.after.goods]);
      }
      return { ...o, ...summary(B) };
    },
  };

  for (const p of parts) {
    const t0 = performance.now();
    try { out[p] = await run[p](); } catch (e) { out.errors[p] = String((e && e.stack) || e).split('\n').slice(0, 4).join(' | '); }
    out.ms[p] = Math.round(performance.now() - t0);
  }
  return out;
}
