// The parts of chain-lands.mjs for delivery "chain-needs" (blockchain/CONTRACT.md row 10: needs and timers as values at a tick, the quiet turn, the
// track), run by lib/chain-lands-probe.mjs the same way in Node and in a browser's worker. This module imports nothing. It judges nothing:
// lib/chain-lands-checks.mjs does. Also the reader of a land's keys whatever its text: today's or one from before the delivery.
//
//   needsParts(m, x) -> {war, quiet, track}   each an async function; m: landsProbe's modules, chain (src/chain.js) and StateStore too; x: landsInputs()
//   readKeys(L, pairs)       a land's keys as they are to be compared: Map key -> text
//   watching(Bench, L, hash, out)   Bench whose every block adds to `out` a line for each land and for chain.wild: "height land hash of what it holds"
//   dayWatch(m, x, B, o)     `day`: every unit's needs and place at every tick of a block beside the game's
//
//   war     the recorded war of blockchain/test/lands-programs.js, watched
//   quiet   a land of 12 idle settlers and one of 3 on a chain of two nodes beside the same lands with the texts of OLD in the box: nothing befalls them, then the
//           first hunger and an order, the other raiders. In a quiet stretch a snapshot, from which a late node goes on; two forged blocks: one whose due tick, one whose needs are others
//   track   lands of the situation `hunger` (walkers, workers, sleepers, one in a bed, the starved), ten ticks a block beside a tick a block; and a fight,
//           beside the same text that also says where each unit was at each of its ticks
export const NEEDS_PARTS = ['war', 'quiet', 'track'];
export const TURN = 10;
// V: the land of 12; W: one of 3, which A's two raid (12 that fight are cut short by fuel, at other ticks with another text)
export const QUIET = { V: 6, W: 7, A: 8, blocks: 185, snapshot: 40, hunger: 70, order: 100, raid: 130, forge: 20 };
export const TRACK = { blocks: 110, fight: 45, V: 6, A: 7 };
export const BOUND = 45;      // 0.0045 of a unit: blockchain/CONTRACT.md row 10

const J = JSON.stringify;
const PREFIX = 'chain.land.', WILD = 'chain.wild';
const good = (what, r) => { if (r.ending !== 0) throw new Error(`${what}: ended ${r.ending} ${r.text}`); return r; };
const stable = (v) => (Array.isArray(v) ? '[' + v.map(stable).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => J(k) + ':' + stable(v[k])).join(',') + '}' : J(v));

/**
 * What a land holds, whichever text wrote it: its units with needs and timers as they are at its tick (a unit that says `at` is kept by today's text), and
 * without what only today's text keeps (`track`, `rest` of `turn`; since delivery chain-building, for who builds, the keys BUILT and the fields BUILT_IN) and what a
 * block's runs spent (`spent`). Everything else to the letter. base: the block in which the lands were written: the blocks that keys name are counted from it (`since`), for
 * since delivery chain-claims a World's setup takes a block more before that; null: as they are.
 */
const BUILT = /^(made|signs|fall|(form|rest|tops)\/\d+)$/, BUILT_IN = { turn: ['wrote', 'lone', 'grow'], land: ['solids'] };
/** The value v of a land's key k (or of chain.wild's) with every block it names counted from `base`. A field of a block that is not here is compared as it is, and then shows. */
export function since(k, v, base) {
  const at = (h) => (h > 0 ? h - base : h), rows = (list, i) => list.map((e) => e.with(i, at(e[i])));
  // a heap a message left is named by its unit and the block
  const heap = (id) => id.replace(/\+(\d+)$/, (_, h) => '+' + at(Number(h)));
  const turns = (x) => ({ ...x, ...(x.block === undefined ? {} : { block: at(x.block) }), ...(x.out && x.out.heaps ? { out: { ...x.out, heaps: x.out.heaps.map((h) => h.with(0, heap(h[0]))) } } : {}) });
  const each = (x, f) => Object.fromEntries(Object.entries(x).map(([id, y]) => [id, f(y)]));
  if (k === 'turn') return turns(v);
  if (k === 'out') return turns({ out: v }).out;
  if (k === 'pace') return { ...v, awake: at(v.awake), look: at(v.look) };
  if (k === 'given') return each(v, (list) => list.map(turns));
  if (k === 'nodes') return each(v, (n) => (n.by === undefined ? n : { ...n, by: at(n.by) }));
  if (k === 'taken') return each(v, (n) => (n.length > 2 ? n.with(2, at(n[2])) : n));
  if (k === 'got') return each(v, at);
  if (k === 'mail') return each(v, (m) => ({ ...m, e: rows(m.e, 5), f: m.f.map(([n, list]) => [n, rows(list, 5)]) }));
  if (k === 'loot' || k === 'fell') return v.map((h) => ({ ...h, id: heap(h.id) }));
  return k.startsWith('owed/') ? rows(v, 0) : v;
}
/** See above. */
export function readKeys(L, pairs, base = null) {
  const turn = JSON.parse(pairs.find(([k]) => k === 'turn')?.[1] || 'null'), out = new Map();
  for (const [k, v] of pairs) {
    if (k === 'spent' || k === 'track' || BUILT.test(k)) continue;
    if (base !== null && k !== 'units' && k !== 'land' && k !== 'turn') { out.set(k, stable(since(k, JSON.parse(v), base))); continue; }
    if (k === 'units') out.set(k, stable(JSON.parse(v).map((u) => (u.at === undefined ? u : L.readUnit(u, L.tickOf(turn, u))))));
    else if (k === 'turn' || k === 'land') { const { rest, ...t } = JSON.parse(v); for (const f of BUILT_IN[k]) delete t[f]; out.set(k, stable(base === null ? t : since(k, t, base))); } else out.set(k, v);
  }
  return out;
}

export function watching(Bench, L, hash, out) {
  const known = new Map();
  let base = null;
  return class extends Bench {
    async block() {
      const b = await super.block(), lands = new Map();
      for (const [k, v] of JSON.parse(this.a.snapshotText()).pairs) {
        const at = k.indexOf('/'), name = k.slice(0, at);
        if (!name.startsWith(PREFIX) && name !== WILD) continue;
        // (its maker, of the texts before delivery chain-terrain: since then it is that of chain.world)
        if (k === WILD + '/by') continue;
        if (!lands.has(name)) lands.set(name, []);
        lands.get(name).push([k.slice(at + 1), v]);
      }
      if (base === null && lands.size) base = b.height;
      const plots = new Map((this.plots || []).map((p) => [this.name(p), p]));
      for (const [name, pairs] of [...lands].sort((a, c) => (a[0] < c[0] ? -1 : 1))) {
        const text = J(pairs);
        if (known.get(name)?.text !== text) known.set(name, { text, hash: hash(J([...readKeys(L, pairs, base)].sort((a, c) => (a[0] < c[0] ? -1 : 1)))).slice(0, 16) });
        out.push(`${b.height - base} ${plots.has(name) ? 'land ' + plots.get(name) : 'wild'} ${known.get(name).hash}`);
      }
      return b;
    }
  };
}

/**
 * Beside the game at every tick between two blocks. before(p): a land's keys as a block left them, and its needs at each of the ten ticks from there as chain.world's view
 * `needs` gives them to who asks a node; after(p, tick): once the next turn is done. x.day.ticks[t][unit]: [x, z, needs, how its needs change with the
 * next tick (0 at rest, 1 at work, 2 asleep on the ground, 3 in a bed), state, does it look after a need?, how they would have changed but for the orders given after tick t].
 * What the view says of a tick holds until something befalls the unit. From then on the keys after the block say it, from the tick at which they were written last.
 */
export function dayWatch(m, x, B, o) {
  const L = m.lands, dbl = m.load.doubleOf, held = new Map(), step = x.day.setup.num.world.step;
  o.needs = { views: 0, forward: 0, back: 0, unread: 0, parted: [], late: [], begun: 0, states: {}, fuel: 0 };
  o.drawn = { places: 0, bends: 0, cut: 0, off: 0, worst: 0, first: [] };
  const n = o.needs, d = o.drawn, same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  return {
    async before(p) {
      const scene = B.reader.scene(p), t = scene.turn.t, said = [];
      for (let k = 0; k <= TURN; k++) {
        const r = good('chain.world needs', await B.a.view(L.WORLD, 'needs', J(k ? { plot: p, t: t + k } : { plot: p })));
        n.views++; n.fuel = Math.max(n.fuel, r.fuel || 0);
        said.push(JSON.parse(r.result));
        // lands.js says the same, timers and due ticks too
        if (k % 7 === 0 && stable(said[k]) !== stable(B.reader.needs(p, t + k)) && n.parted.length < 8) n.parted.push([p, t + k, 'lands.js needs']);
      }
      held.set(p, { scene, said });
    },
    after(p, tick) {
      const { scene, said } = held.get(p), now = B.reader.scene(p), g = (k) => x.day.ticks[tick + k], kept = new Map(now.units.map((u) => [u.id, u])), t0 = scene.turn.t;
      const walk = L.drawn({ before: scene, after: now, height: B.a.head.height });
      if (walk.cut) d.cut++;
      for (const u of scene.units) {
        const game = Array.from({ length: TURN + 1 }, (_, k) => g(k)[u.id]);
        // the view: exact from the block's start while the needs of the game's unit go on changing as they did there, and nothing filled one
        let free = true, begun = null;
        for (let k = 0; k <= TURN; k++) {
          const want = game[k][2];
          if (k > 0) {
            const last = game[k - 1], sleeps = last[3] > 1;
            free = free && last[3] === game[0][6] && !want.some((v, j) => (j === 2 && sleeps ? v <= last[2][j] : v > last[2][j]));
            if (begun === null && !game[k - 1][5] && game[k][5]) begun = k;
          }
          const e = kept.get(u.id);
          let has = null;
          if (free) { has = said[k].units[u.id].needs.map(dbl); n.forward++; } else if (e && t0 + k >= e.at) { has = L.readUnit(e, t0 + k).needs.map(dbl); n.back++; } else n.unread++;
          if (has && !same(has, want)) { if (n.parted.length < 8) n.parted.push([p, u.id, tick + k, has, want]); }
          n.states[game[k][4]] = (n.states[game[k][4]] || 0) + 1;
          if (k > 0) {
            const q = walk.units.get(u.id).at(t0 + k), f = { x: (p % 5) * step, z: Math.floor(p / 5) * step }, off = q ? Math.sqrt((q[0] + f.x - game[k][0]) ** 2 + (q[1] + f.z - game[k][1]) ** 2) : Infinity;
            d.places++; d.worst = Math.max(d.worst, off);
            if (!(off <= BOUND)) { d.off++; if (d.first.length < 6) d.first.push([p, u.id, tick + k, off]); }
          }
        }
        d.bends += walk.units.get(u.id).bends.length;
        // the due tick is never later than the first tick at which the game's unit begins to look after a need, while nothing else changed
        if (begun !== null && game.slice(0, begun).every((q) => q[3] === game[0][6])) { n.begun++; const due = said[0].units[u.id].due; if (due > t0 + begun) n.late.push([p, u.id, due, t0 + begun]); }
      }
    },
  };
}

export function needsParts(m, x) {
  const L = m.lands, P = m.programs, ed = m.crypto.ed25519;
  const cut = (setup, plots) => ({ ...setup, owners: setup.owners.map((o, p) => (plots.includes(p) ? o : '')) });
  const differing = (a, b) => [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k));

  return {
    async war() {
      const read = [], r = await P.landsSummary(ed, { texts: x.texts, given: x.war, late: false, on: { count: 2, bench: watching(P.LandsBench, L, m.crypto.hash, read) } }, P.warScenario);
      return { ...r, read };
    },

    async quiet() {
      const { V, W, A } = QUIET, all = [V, W, A], input = x.quiet, B = await P.landsBench(ed, { texts: x.texts, input, name: 'verify lands quiet', people: 4, count: 2 });
      const box = new L.Lands(x.old), g = B.reader, D = (list) => m.StateStore.fromPairs(list).digest();
      good('the box', box.setup(input, { ticks: TURN, owner: (p) => B.pub(B.of(p)) }));
      const made = await B.make(3, TURN);
      box.begunAt(B.a.head.height);
      const o = { made: made.flatMap((b) => b.reasons).filter((r) => r !== 0).length, blocks: 0, differs: [], short: 0, quiet: [], calm: 0, fuel: { quiet: [], old: [], woken: [] }, woke: {}, keys: 0, forged: [], late: null, chars: 0 };
      const other = B.nodes[1];
      // the bench's `pairs` reads the whole state each time: once a block is enough
      let held = [-1, null];
      B.pairs = (p) => { if (held[0] !== B.a.head.height) held = [B.a.head.height, JSON.parse(B.a.snapshotText()).pairs]; const z = B.name(p) + '/'; return held[1].filter(([k]) => k.startsWith(z)).map(([k, v]) => [k.slice(z.length), v]).sort((a, b) => (a[0] < b[0] ? -1 : 1)); };
      const sign = async (y) => { const z = { ...y }; delete z.sig; z.sig = await B.keys.author.sign(m.chain.blockSigText(m.chain.blockHash(z))); return m.chain.blockText(z); };
      /** The true block, and before it `lies`: [what, f(units or turn of V)] each signed by the block's author with the digest of what it changed. */
      const lying = async (lies) => {
        const { text } = await B.a.author(), b = JSON.parse(text), pairs = JSON.parse(B.a.snapshotText()).pairs, before = J(other.head);
        if (D(pairs) !== b.state) throw new Error('the block\'s state digest is not that of the author\'s keys');
        for (const [what, key, f] of lies) {
          const at = `${B.name(V)}/${key}`, value = JSON.parse(pairs.find(([k]) => k === at)[1]), had = J(value);
          f(value);
          if (J(value) === had) throw new Error('nothing changed: ' + what);
          const r = await other.receive(await sign({ ...b, state: D(pairs.map(([k, v]) => [k, k === at ? J(value) : v])) }));
          o.forged.push([what, r.ok, r.why || '', J(other.head) === before]);
        }
        const r = await other.receive(text);
        o.forged.push(['the true one', r.ok, r.why || '', J(other.head) === J(B.a.head)]);
        return { height: B.a.head.height, block: b, reasons: b.receipts.map((z) => z.reason) };
      };
      const both = async (p, entry, y) => { await B.ask(p, entry, y); return good(entry + ' in the box', box.call(box.name(p), entry, y, box.owners.get(p))); };
      const care = (pairs) => J(JSON.parse(pairs.find(([k]) => k === 'units')[1]).map((u) => [u.care.kind || '', u.state, u.order.type])), foes = (pairs) => J(JSON.parse(pairs.find(([k]) => k === 'seen')[1]).map((u) => [u.foe, u.hp]));
      const least = Object.fromEntries(['hunger', 'order', 'raid'].map((k) => [k, [null, null]]));
      let snapshot = null, wasNew = null, wasOld = null;
      const ids = (p) => g.own(p, 'units').map((u) => u.id);
      const plus = ([v, k]) => [v + 1, k];
      for (let n = 1; n <= QUIET.blocks; n++) {
        box.block();
        const turns = {};
        const at = all.map((p) => B.tick(p));
        for (const p of all) { const r = await both(p, 'turn', {}); turns[p] = r.fuel; if (r.result.ticks !== TURN) o.short++; }
        if (n === QUIET.order) await both(V, 'order', { units: ids(V).slice(0, 1), order: { type: 'move', x: 250000, z: 200000 } });
        if (n === QUIET.raid) await both(A, 'order', { units: ids(A).slice(0, 2), order: { type: 'raid', plotId: W } });
        const was = new Map(B.pairs(V)), wasW = new Map(B.pairs(W));
        // the turn of block `forge` is a quiet one, that of `hunger` writes units: found by whom it wakes, below
        const lies = n === QUIET.forge ? [['a quiet turn that says another due tick', 'turn', (v) => { v.rest[0]++; }], ['a quiet turn whose clock moved a tick more', 'turn', (v) => { v.t++; }]]
          : n === QUIET.order + 2 ? [['the needs of a unit one unit of the last place higher', 'units', (v) => { v[1].needs[0] = plus(v[1].needs[0]); }], ['the due tick of a unit one later', 'units', (v) => { v[1].due++; }]] : null;
        const b = lies ? await lying(lies) : await B.block();
        if (b.reasons.some((r) => r !== 0)) o.differs.push([n, 'an order refused', b.reasons]);
        const receipt = b.block.receipts[b.block.orders.findIndex((q) => q.program === B.name(V) && q.entry === 'turn')], now = new Map(B.pairs(V));
        const written = differing(was, now), quiet = J(written.sort()) === J(['pace', 'turn']);
        if (quiet) { o.quiet.push(n); o.fuel.quiet.push(receipt.fuel); o.fuel.old.push(turns[V]); o.chars = Math.max(o.chars, written.reduce((a, k) => a + k.length + now.get(k).length, 0)); } else o.fuel.woken.push([n, receipt.fuel, turns[V]]);
        if (J(differing(wasW, new Map(B.pairs(W))).sort()) === J(['pace', 'turn'])) o.calm++;
        all.forEach((p, i) => { if (B.tick(p) !== at[i] + TURN) o.short++; });
        for (const p of all) {
          const [one, two] = [box.pairs(p), B.pairs(p)].map((q) => readKeys(L, q));
          o.keys += two.size;
          for (const k of differing(one, two)) if (o.differs.length < 8) o.differs.push([n, p, k]);
        }
        // the first block at which each wake shows in what the units do, in the old land's keys and in today's
        [box, B].forEach((z, i) => {
          const c = care(z.pairs(V)), f = foes(z.pairs(W)) + care(z.pairs(W)), before = i ? wasNew : wasOld;
          if (before) {
            if (c !== before[0] && n < QUIET.order && least.hunger[i] === null) least.hunger[i] = n;
            if (c !== before[0] && n > QUIET.order && least.order[i] === null) least.order[i] = n;
            if (f !== before[1] && n > QUIET.raid && least.raid[i] === null) least.raid[i] = n;
          }
          if (i) wasNew = [c, f]; else wasOld = [c, f];
        });
        if (n === QUIET.snapshot) {
          // what the view costs for 12 units, at the land's tick, within a block and far away; it changes nothing
          const t = B.tick(V), text = B.a.snapshotText(), rs = [];
          for (const y of [{ plot: V }, { plot: V, t: t + 7 }, { plot: V, t: t + 2 ** 20 }]) rs.push(good('chain.world needs', await B.a.view(L.WORLD, 'needs', J(y))));
          o.view = { fuel: rs.map((r) => r.fuel), units: rs.map((r) => Object.keys(JSON.parse(r.result).units).length), past: (await B.a.view(L.WORLD, 'needs', J({ plot: V, t: t - 1 }))).ending !== 0, same: text === B.a.snapshotText() };
        }
        if (n === QUIET.snapshot) snapshot = { height: b.height, text: B.a.snapshotText(), quiet };
      }
      o.blocks = QUIET.blocks; o.woke = least; o.alive = all.map((p) => ids(p).length);
      const storage = new m.MemoryStorage(); await storage.put('snapshot', snapshot.text);
      const late = await m.Node.load({ genesis: B.genesis, crypto: ed, storage }), fresh = await m.Node.create({ genesis: B.genesis, crypto: ed });
      const follow = async (node) => { for (let h = node.head.height + 1; h <= B.a.head.height; h++) { const r = await node.receive(await B.a.blockText(h)); if (!r.ok) return [h, r.why]; } return null; };
      const alike = (node) => J(node.head) === J(B.a.head) && node.snapshotText() === B.a.snapshotText();
      o.late = { quiet: snapshot.quiet, from: late.head.height === snapshot.height, refused: await follow(late), same: alike(late) };
      o.replay = { refused: await follow(fresh), same: alike(fresh) };
      o.fuel.quiet.sort((a, c) => a - c); o.fuel.old.sort((a, c) => a - c);
      const mid = (l) => l[l.length >> 1];
      o.fuel = { quiet: [mid(o.fuel.quiet), o.fuel.quiet.at(-1)], old: [mid(o.fuel.old), o.fuel.old.at(-1)], woken: o.fuel.woken.length };
      return { ...o, chain: B.genesis.chain, head: B.a.head, failing: B.checks.filter((c) => !c.ok).map((c) => c.what) };
    },

    async track() {
      const empty = () => ({ places: 0, off: 0, worst: 0, first: [], bends: 0, turned: 0, straight: 0, cut: 0, died: 0, deaths: [], beds: 0, states: {} });
      const place = (o, d, id, t, px, pz) => { const u = d.units.get(id), q = u ? u.at(t) : null, e = q ? Math.sqrt((q[0] - px) ** 2 + (q[1] - pz) ** 2) : Infinity; o.places++; o.worst = Math.max(o.worst, e); if (!(e <= BOUND)) { o.off++; if (o.first.length < 6) o.first.push([id, t, e]); } };
      const shape = (o, d) => { if (d.cut) o.cut++; for (const u of d.units.values()) { o.bends += u.bends.length; if (u.bends.length > 1) o.turned++; if (!u.bends.length) o.straight++; } };

      // lands that touch nobody: ten ticks a block beside a tick a block
      const s = x.track, alone = empty(), lands = [TURN, 1].map((ticks) => { const g = new L.Lands(x.texts); good('the box', g.setup(s.setup, { ticks })); return g; }), [ten, one] = lands, plots = [...ten.owners.keys()];
      for (let b = 0; b < TRACK.blocks; b++) {
        for (const q of s.orders.filter((z) => Math.floor(z.tick / TURN) === b)) for (const g of lands) good('an order', g.call(g.name(q.plot), 'order', { units: q.units, order: q.order }, g.owners.get(q.plot)));
        ten.block(); one.block();
        const d = new Map(), end = new Map();
        for (const p of plots) { const before = ten.scene(p), r = good('a turn', ten.turn(p)); if (r.result.ticks !== TURN) alone.deaths.push([b, p, 'ticks']); d.set(p, L.drawn({ before, after: ten.scene(p), height: ten.height })); shape(alone, d.get(p)); }
        for (let i = 1; i <= TURN; i++) {
          if (i > 1) one.block();
          for (const p of plots) {
            const r = good('a tick', one.turn(p)), t = d.get(p).from + i;
            for (const u of one.own(p, 'units')) { place(alone, d.get(p), u.id, t, u.x, u.z); alone.states[u.state] = (alone.states[u.state] || 0) + 1; if (u.care.bed && u.care.on) alone.beds++; }
            for (const [at, id] of r.result.dead) end.set(id, at);
          }
        }
        for (const p of plots) for (const [id, u] of d.get(p).units) if ((u.died ?? null) !== (end.get(id) ?? null)) alone.deaths.push([b, id, u.died, end.get(id) ?? null]); else if (u.died !== null) alone.died++;
      }

      // a fight, where a blow is felt a block later, so a tick a block is another fight: beside the same text that says each unit's place at each tick
      const into = (t, a, c) => { if (t.split(a).length !== 2) throw new Error('land.era has changed: the track part finds no place for ' + a); return t.replace(a, () => c); };
      const told = into(into(into(x.texts.land, '      tickUnit(w, u);\n', '      tickUnit(w, u); push(w.each, [u.id, w.t, u.x, u.z, u.hp[0]]);\n'), 'track: {}, knots: 0', 'track: {}, knots: 0, each: []'), 't: last.t + done, ticks: done};', 't: last.t + done, ticks: done, each: w.each};');
      const fight = { ...empty(), blows: 0, parted: [] }, pair = [x.texts, { ...x.texts, land: told }].map((t) => { const g = new L.Lands(t); good('the box', g.setup(x.fight, { ticks: TURN })); return g; }), [plain, says] = pair, sides = [TRACK.V, TRACK.A];
      for (let b = 0; b < TRACK.fight; b++) {
        const was = new Map(sides.map((p) => [p, plain.scene(p)]));
        for (const g of pair) g.block();
        for (const p of sides) {
          const foe = sides.find((q) => q !== p);
          if (b === 1) for (const g of pair) { const us = g.own(p, 'units').map((u) => u.id); good('an order', g.call(g.name(p), 'order', { units: p === TRACK.A ? us : us.slice(3), order: { type: 'raid', plotId: foe } }, g.owners.get(p))); }
          const r = good('a turn', plain.turn(p)), e = good('a turn', says.turn(p)), after = plain.scene(p), d = L.drawn({ before: was.get(p), after, height: plain.height });
          shape(fight, d);
          if (J([...readKeys(L, plain.pairs(p))]) !== J([...readKeys(L, says.pairs(p))]) || r.result.t !== e.result.t) fight.parted.push([b, p]);
          for (const [id, t, px, pz] of e.result.each) place(fight, d, id, t, px, pz);
          for (const u of plain.own(p, 'units')) fight.states[u.state] = (fight.states[u.state] || 0) + 1;
          for (const [id, u] of d.units) {
            const row = [...e.result.dead, ...(after.dead || [])].find((z) => z[1] === id);
            if ((u.died === null) !== (row === undefined) || (row && u.died !== row[0])) fight.deaths.push([b, id, u.died, row || null]);
            else if (row) { fight.died++; if (row[0] === d.from) fight.blows++; }
          }
        }
      }
      return { alone, fight };
    },
  };
}
