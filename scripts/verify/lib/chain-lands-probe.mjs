// A land as a program (delivery "chain-lands", blockchain/CONTRACT.md row 9c: chain.land, a copy for each participant, and
// chain.world, on chain version 8), run the same way in Node and in a browser's worker (chain-lands.mjs). This module imports
// nothing but the parts of delivery chain-needs (chain-lands-needs-probe.mjs): the caller hands it the chain's modules and the inputs. It judges nothing: it returns what lib/chain-lands-checks.mjs
// checks, and everything it returns but `ms` must be equal in every engine.
//
//   await landsProbe(m, x, parts = PARTS) -> {ms: {part: ms}, <part>: ..., errors: {part: text}}
// m: {crypto, Node, MemoryStorage, chain (src/chain.js), StateStore, lands (game/lands.js), core (game/lands-core.js), load (game/load.js), programs
// (test/lands-programs.js), links (test/link-programs.js), rules (test/rules-scenario.js)}; x: lib/chain-lands-input.mjs landsInputs()
//
//   recorded  the recorded scenario of blockchain/test/lands-programs.js
//   day       24 lands on two nodes, a turn of ten ticks a block, the orders and crafts of a working day of the real game; the
//             participants of SILENT send nothing for some blocks. After every block each land against the game at the land's own
//             tick, and every unit's needs and place at every tick between two blocks (chain-lands-needs-probe.mjs dayWatch). A node that replays every block; one from a snapshot taken while the silent lands stood still
//   attack    four lands of 10 settlers; first in every block strangers' orders to turn, order, craft and equip: five strangers with
//             long inputs at the first land, one with plain ones at each other; each participant asks for two turns a block; the last
//             land's turns are told to use ATTACK.fuel. Each land against the same land alone in the box, given its participant's
//             orders and nothing else
//   writers   who may write a land: programs of its participant and of a stranger that call it, one of the same text, the rule
//             under its own name, a participant without a land, a reach that names another's keys, chain.world once sealed
//   fuel      24 lands of 10 settlers working in the box (lands-core.js landsCase); land 0 alone with the least fuel a land of its
//             sizes goes on with (`bare`), with that of its floor, and more, the box itself holding it to that, against the same land with plenty
//   vote      eight lands at work, one asleep; the new text also writes the block it first ran in
//   war, quiet, track   chain-lands-needs-probe.mjs
// On every chain but those of the last three, after every block: which lands' keys changed, and whether the land had in that block an order of its own
// participant that ended well (`strange`: those that had none).
import { NEEDS_PARTS, needsParts, dayWatch, watching } from './chain-lands-needs-probe.mjs';

export const PARTS = ['recorded', 'day', 'attack', 'writers', 'fuel', 'vote', ...NEEDS_PARTS];
export const TURN = 10, DAY_BLOCKS = 40;
export const SILENT = { lands: [5, 14, 20], from: 9, to: 18, late: 13 };          // of `day`: blocks of silence; the snapshot
export const ATTACK = { lands: [0, 8, 13, 24], blocks: 12, strangers: 5, junk: 20000, tight: 24, fuel: 200000 };
export const FUEL = { blocks: 12, ticks: 60, budgets: 5 };
export const VOTE = { lands: [0, 3, 8, 11, 13, 17, 21, 24], blocks: 16, asleep: 24, from: 3, to: 13 };

const J = JSON.stringify;
const PREFIX = 'chain.land.', POSITION_ERROR = 100;  // 0.01 of a unit: blockchain/game/README.md, "The scale"
const WEAPONS = [null, 'bow', 'crossbow'];

export async function landsProbe(m, x, parts = PARTS) {
  const ed = m.crypto.ed25519, P = m.programs, out = { ms: {}, errors: {} }, texts = x.texts;
  const failing = (B) => B.checks.filter((c) => !c.ok).map((c) => c.what + ': ' + J(c.got));
  const cut = (setup, plots) => ({ ...setup, owners: setup.owners.map((o, p) => (plots.includes(p) ? o : '')) });
  const good = (what, r) => { if (r.ending !== 0) throw new Error(`${what}: ended ${r.ending} ${r.text}`); return r; };
  const state = (B, plot) => P.settled(B.pairs(plot));
  const sealedIn = (keys) => Object.fromEntries(['chain.world', 'chain.claims'].map((n) => [n, keys.has(n + '/sealed')]));

  /** A chain whose every block is watched: block() as the bench's, and in `strange` the lands' keys written by any run but their own copy's for its own participant. */
  const chainOf = async (input, opts) => {
    const B = await P.landsBench(ed, { texts, input, count: 2, ...opts }), w = { B, strange: [], changed: 0, texts: [] };
    const keys = () => new Map(JSON.parse(B.a.snapshotText()).pairs.filter(([k]) => k.startsWith(PREFIX) || k.startsWith('chain.world/') || k.startsWith('chain.claims/')));
    let before = keys(), sealed = sealedIn(before);
    const block = B.block.bind(B);
    B.block = async () => {
      const b = await block(), now = keys(), own = new Set();
      b.block.orders.forEach((o, i) => { if (b.block.receipts[i].ending === 0 && o.program === PREFIX + o.signer) own.add(o.program); });
      for (const k of new Set([...before.keys(), ...now.keys()])) {
        if (before.get(k) === now.get(k)) continue;
        w.changed++;
        const name = k.slice(0, k.indexOf('/'));
        if (name in sealed ? sealed[name] : !own.has(name)) w.strange.push([b.height, k]);
      }
      sealed = sealedIn(now);
      before = now;
      w.texts.push(await B.a.blockText(b.height));
      return b;
    };
    return w;
  };
  /** Every settler with nothing to do sent to a node of its own ground: [entry, input] each. */
  const work = (reader, plot, shift) => {
    const nodes = Object.entries(reader.own(plot, 'nodes')).filter(([, n]) => n.own && ['tree', 'rock', 'bush', 'reeds'].includes(n.kind)).map(([id]) => id);
    return reader.own(plot, 'units').filter((u) => u.kind === 'settler' && u.order.type === 'idle').map((u, i) => ['order', { units: [u.id], order: { type: 'gather', nodeId: nodes[(5 * i + shift) % nodes.length] } }]);
  };
  const receipts = (b, f) => b.block.orders.map((o, i) => [o, b.block.receipts[i]]).filter(([o]) => f(o));
  /** The orders of one participant to one land in a block, in their order: [entry, reason, fuel]. */
  const answers = (B, b, plot) => receipts(b, (o) => o.signer === B.pub(B.of(plot)) && o.program === B.name(plot)).sort((p, q) => p[0].seq - q[0].seq).map(([o, r]) => [o.entry, r.reason, r.fuel]);

  /** What of a land differs from the game's at the same tick: [] when nothing. */
  const beside = (reader, plot, ref, count) => {
    const g = ref[plot], bad = [], us = reader.unitsOf(plot).filter((u) => u.hp[0] > 0), t = reader.own(plot, 'turn').t, f = m.load.doubleOf;
    if (J(us.map((u) => u.id).sort()) !== J(Object.keys(g.units).sort())) return ['alive'];
    for (const u of us) {
      const [gx, gz, hp, needs, carry, care, st, weapon, order] = g.units[u.id];
      count.units++;
      const d = Math.sqrt((u.x - gx) ** 2 + (u.z - gz) ** 2);
      count.worst = Math.max(count.worst, d);
      const has = [f(u.hp), u.nd.map(f), u.cy, u.cr.k || null, u.s, WEAPONS[u.w], u.o.t], want = [hp, needs, carry, care, st, weapon, order];
      if (d > POSITION_ERROR) bad.push([u.id, 'place', [u.x, u.z], [gx, gz]]);
      if (stable(has) !== stable(want)) bad.push([u.id, has, want]);
    }
    const s = reader.stock(plot);
    if (stable(s.s) !== stable(g.stock) || s.c !== g.room) bad.push(['stock', s, g.stock, g.room]);
    for (const [id, n] of Object.entries(reader.own(plot, 'nodes'))) {
      count.nodes++;
      const has = n.amount === 0 && n.regrow > 0 && t >= n.regrow ? [n.max, 0] : [n.amount, n.regrow];
      if (has[1] > 0) count.empty++;
      if (J(has) !== J(ref.nodes[id])) bad.push(['node ' + id, has, ref.nodes[id]]);
    }
    return bad;
  };

  const run = {
    ...needsParts(m, x),
    async recorded() {
      const read = [], r = await P.landsSummary(ed, { texts, given: x.recorded, on: { bench: watching(P.LandsBench, m.lands, m.crypto.hash, read) } });
      return { ...r, read };
    },

    async day() {
      const d = x.day, w = await chainOf(d.setup, { name: 'verify lands day' }), B = w.B;
      const o = { chain: B.genesis.chain, budgets: [B.genesis.programFuel, B.genesis.groupFuel, B.genesis.blockFuel], differs: [], still: [], answers: [], count: { units: 0, nodes: 0, empty: 0, worst: 0 }, turns: { asked: 0, taken: 0 }, crafts: { ok: 0, refused: 0 }, worstTurn: 0 };
      const made = await B.make(24, TURN);
      o.made = made.flatMap((b) => b.reasons).filter((r) => r !== 0).length;
      const at = new Map(B.plots.map((p) => [p, 0]));   // the ticks each land has done
      const give = async (p, t, units) => { const list = (d.orders[t] || []).filter((q) => q.plot === p && !!q.units === units); for (const q of list) { if (q.units) await B.ask(p, 'order', { units: q.units, order: B.reader && local(p, q.order) }); else if (q.craft) await B.ask(p, 'craft', { recipe: q.craft.recipe, times: q.craft.times }); else await B.ask(p, 'equip', q.equip); } return list.map((q) => [q.units ? 'order' : q.craft ? 'craft' : 'equip', q.ok]); };
      const frame = new m.lands.Lands(texts); frame.num = d.setup.num;
      const local = (p, order) => frame.localOrder(p, order);
      const look = (p) => { for (const bad of beside(B.reader, p, d.ref[at.get(p) / TURN], o.count)) if (o.differs.length < 12) o.differs.push([p, at.get(p), bad]); };
      let snapshot = null;
      const each = dayWatch(m, x, B, o);
      for (let n = 0; n <= DAY_BLOCKS; n++) {
        const quiet = n >= SILENT.from && n <= SILENT.to ? SILENT.lands : [], was = quiet.map((p) => J(B.pairs(p))), want = new Map();
        for (const p of B.plots) {
          if (quiet.includes(p)) continue;
          if (n > 0) await each.before(p);
          const t = at.get(p) + (n > 0 ? TURN : 0), list = [];
          // an order to units means the same before its block's turn and after it; crafts and weapons come after
          if (p % 2) list.push(...await give(p, t, true));
          if (n > 0) { await B.ask(p, 'turn', {}); list.push(['turn', true]); o.turns.asked++; }
          list.push(...await give(p, t, false));
          if (!(p % 2)) list.push(...await give(p, t, true));
          want.set(p, list);
          at.set(p, t);
        }
        const b = await B.block();
        for (const [p, list] of want) {
          const got = answers(B, b, p);
          for (const [e, r, f] of got) { if (e === 'turn') { if (r === 0) o.turns.taken++; o.worstTurn = Math.max(o.worstTurn, f); } if (e === 'craft') o.crafts[r === 0 ? 'ok' : 'refused']++; }
          if (J(got.map(([e, r]) => [e, r === 0])) !== J(list)) o.answers.push([b.height, p, got.map(([e, r]) => [e, r]), list]);
          look(p);
          if (n > 0) each.after(p, at.get(p) - TURN);
        }
        quiet.forEach((p, i) => { if (J(B.pairs(p)) !== was[i]) o.still.push([b.height, p]); });
        if (n === SILENT.late) snapshot = { height: b.height, text: B.a.snapshotText() };
      }
      o.ticks = B.plots.map((p) => B.tick(p) - d.base);
      for (const p of B.plots) if (B.tick(p) - d.base !== at.get(p)) o.differs.push([p, 'ticks', B.tick(p), at.get(p)]);
      // nodes that come later
      const storage = new m.MemoryStorage(); await storage.put('snapshot', snapshot.text);
      const fresh = await m.Node.create({ genesis: B.genesis, crypto: ed }), late = await m.Node.load({ genesis: B.genesis, crypto: ed, storage });
      const follow = async (node, list, from) => { for (let i = 0; i < list.length; i++) { const r = await node.receive(list[i]); if (!r.ok) return [from + i + 1, r.why]; if (node.head.hash + ' ' + node.head.state !== B.heads[from + i]) return [from + i + 1, 'another head']; } return null; };
      o.replay = { refused: await follow(fresh, w.texts, 0), same: fresh.head.hash === B.a.head.hash };
      o.late = { after: w.texts.length - snapshot.height, refused: await follow(late, w.texts.slice(snapshot.height), snapshot.height), same: late.head.hash === B.a.head.hash };
      return { ...o, blocks: w.texts.length, head: B.a.head, heads: m.crypto.hash(B.heads.join('\n')), changed: w.changed, strange: w.strange, failing: failing(B) };
    },

    async attack() {
      const input = cut(x.crowd, ATTACK.lands), w = await chainOf(input, { name: 'verify lands attack', people: 2 * ATTACK.lands.length + ATTACK.strangers }), B = w.B, maker = ATTACK.lands.length, victim = ATTACK.lands[0];
      const box = new m.lands.Lands(texts), junk = Array.from({ length: ATTACK.junk }, () => 1);
      good('the box', box.setup(input, { ticks: TURN }));
      await B.make(maker, TURN);
      // the twin in the box goes on at the chain's own height, a block with each of the chain's: a turn reads its height, and what the others were in the block before
      box.begunAt(B.a.head.height);
      const o = { turns: Object.fromEntries(ATTACK.lands.map((p) => [p, []])), second: [], differs: [], strangers: { taken: 0, well: [], entries: {}, long: 0, notFirst: [] }, ticks: {}, worstTurn: 0, few: 0 };
      const mirror = (p, entry, y) => box.call(box.name(p), entry, y, box.owners.get(p));
      for (let n = 0; n < ATTACK.blocks; n++) {
        // five strangers with long inputs at the first land (a block takes what their quarter of its budget holds, the others wait),
        // and one at each other land with what its own participant would be obeyed for
        for (let s = 0; s < ATTACK.strangers; s++) {
          const u = B.reader.own(victim, 'units').map((q) => q.id);
          const long = [['turn', junk], ['order', { units: junk, order: { type: 'idle' } }], ['craft', { recipe: 'stone_tools', times: 1, junk }], ['equip', { unit: u[0], weapon: null, junk }], ['turn', { fuel: 490000, junk }]];
          await B.ask(victim, ...long[(n + s) % long.length], maker + 1 + s);
        }
        for (const [k, p] of ATTACK.lands.slice(1).entries()) {
          const v = B.reader.own(p, 'units').map((q) => q.id), short = [['turn', {}], ['order', { units: v, order: { type: 'home' } }], ['craft', { recipe: 'stone_tools', times: 1 }], ['equip', { unit: v[0], weapon: null }], ['turn', { fuel: 0 }]];
          await B.ask(p, ...short[(n + k) % short.length], maker + 1 + ATTACK.strangers + k);
        }
        box.block();
        const idle = new Map(ATTACK.lands.map((p) => [p, n % 4 === 0 ? work(B.reader, p, n) : []]));
        for (const p of ATTACK.lands) {
          const y = p === ATTACK.tight ? { fuel: ATTACK.fuel } : {};
          await B.ask(p, 'turn', y); await B.ask(p, 'turn', y);
          const r = good('the turn in the box', mirror(p, 'turn', y));
          if (r.result.ticks < TURN) o.few++;
          for (const [entry, z] of idle.get(p)) { await B.ask(p, entry, z); good('the order in the box', mirror(p, entry, z)); }
        }
        const b = await B.block();
        for (const p of ATTACK.lands) {
          const list = b.block.orders.filter((q) => q.program === B.name(p)), own = list.findIndex((q) => q.signer === B.pub(B.of(p)));
          if (own < 1) o.strangers.notFirst.push([b.height, p]);   // no stranger's order before its participant's first
        }
        b.block.orders.forEach((q, i) => {
          const r = b.block.receipts[i], k = B.keys.people.findIndex((z) => z.pub === q.signer);
          if (k <= maker) return;
          o.strangers.taken++;
          if (q.input.length > ATTACK.junk) o.strangers.long++;
          o.strangers.entries[q.entry] = (o.strangers.entries[q.entry] || 0) + 1;
          if (r.ending === 0) o.strangers.well.push([b.height, q.entry]);
        });
        for (const p of ATTACK.lands) {
          const t = answers(B, b, p).filter(([e]) => e === 'turn');
          o.turns[p].push(t.filter(([, r]) => r === 0).length);
          o.second.push(t.length === 2 && t[0][1] === 0 ? t[1][1] : [b.height, p, t]);
          if (p !== ATTACK.tight) o.worstTurn = Math.max(o.worstTurn, t[0][2]);
          if (state(B, p) !== P.settled(box.pairs(p))) o.differs.push([b.height, p]);
        }
      }
      for (const p of ATTACK.lands) o.ticks[p] = B.tick(p) - x.crowd.tick;
      return { ...o, head: B.a.head, heads: m.crypto.hash(B.heads.join('\n')), changed: w.changed, strange: w.strange, failing: failing(B) };
    },

    async writers() {
      const lands = [0, 13], w = await chainOf(cut(x.crowd, lands), { name: 'verify lands writers', people: 5 }), B = w.B, L = m.links, [name, other] = lands.map((p) => B.name(p));
      const sealed = x.crowd.num, o = {};
      await B.make(2, TURN);   // p2 made the World; p3 has no land; p4 is a stranger
      const was = lands.map((p) => J(B.pairs(p))), units = B.reader.own(0, 'units').map((u) => u.id), theirs = B.reader.own(13, 'units').map((u) => u.id);
      const entries = [['turn', {}], ['order', { units, order: { type: 'home' } }], ['craft', { recipe: 'stone_tools', times: 1 }], ['equip', { unit: units[0], weapon: null }]];
      const reasons = async (list) => { for (const f of list) await f(); return (await B.block()).reasons; };
      const mine = (i, n, p) => () => B.order(B.p(i), L.mine6(n, p));
      // it keeps under its own name how each call it made was answered
      const hand = { source: L.HAND.source.replace('return out; }', () => 'write(join([self(), "/said"], ""), out); return out; }'), reach: { write: ['{self}/*'] } };
      o.installs = await reasons([mine(0, 'hand', hand), mine(4, 'hand', hand), mine(4, 'land', { source: texts.land, reach: m.lands.LAND_REACH }), mine(4, 'pen', { source: 'fn main(x) { write(x, 1); return 0; }\n', reach: { write: [name + '/*'] } })]);
      const calls = [...entries.map(([e, y]) => [`${name}:${e}`, y]), ['chain.world:seal', {}], ['chain.world:setup', { num: sealed, t: 0, ticks: 1000 }], ['chain.claims:seal', {}], ['chain.claims:claim', { name: 'A program' }]];
      o.ran = (await reasons([() => B.call(0, B.pub(0) + '.hand', 'go', calls), () => B.call(4, B.pub(4) + '.hand', 'go', calls)]));
      o.said = [0, 4].map((i) => (B.json(B.pub(i) + '.hand/said') || []).map((a) => typeof a === 'object' && a !== null && 'no' in a));
      o.text = (await reasons(entries.map(([e, y]) => () => B.call(4, B.pub(4) + '.land', e, y)))).map((r) => r !== 0);
      o.rule = (await reasons(entries.map(([e, y]) => () => B.call(0, m.lands.LAND, e, y)))).map((r) => r !== 0);
      // a participant without a land: its turn ends well and nothing is written; the rest is refused
      o.landless = (await reasons(entries.map(([e, y]) => () => B.call(3, PREFIX + B.pub(3), e, y)))).map((r) => r !== 0);
      const { WORLD, CLAIMS } = m.lands;
      o.world = (await reasons([[WORLD, 'setup', { num: sealed, t: 0, ticks: 1000 }], [WORLD, 'ground', { parts: [], plot: 1, shapes: [], stations: [], water: [] }], [WORLD, 'seal', {}], [CLAIMS, 'land', { plot: 1, owner: B.pub(3) }], [CLAIMS, 'build', { plot: 0, own: true, parts: [], stations: [] }], [CLAIMS, 'seal', {}]].flatMap(([p, e, y]) => [2, 3].map((i) => () => B.call(i, p, e, y))))).map((r) => r !== 0);
      // its participant: another's units, goods it does not have, another's name; since row 9d a raid on another's land is taken (chain-fights), but none on
      // its own or on a plot nobody holds, and since row 9e a node of another's ground is gathered (chain-grounds), but only when its plot is named
      const node = Object.keys(B.reader.own(13, 'nodes')).find((id) => B.reader.own(13, 'nodes')[id].own);
      o.own = (await reasons([['order', { units: [units[0], theirs[0]], order: { type: 'home' } }], ['craft', { recipe: 'coin', times: 1 }], ['craft', { recipe: 'iron_tools', times: 1 }], ['equip', { unit: units[0], weapon: 'crossbow' }],
        ...[{ type: 'raid', plotId: 0 }, { type: 'raid', plotId: 1 }, { type: 'gather', nodeId: node }].map((order) => ['order', { units, order }])].map(([e, y]) => () => B.ask(0, e, y)))).map((r) => r !== 0);
      o.same = lands.map((p, i) => J(B.pairs(p)) === was[i]);
      const all = JSON.parse(B.a.snapshotText()).pairs.map(([k]) => k);
      o.holders = [...new Set(all.filter((k) => k.startsWith(PREFIX) || k.startsWith(m.lands.LAND + '/')).map((k) => k.slice(0, k.indexOf('/'))))].map((n) => (n === name ? 'land 0' : n === other ? 'land 13' : n)).sort();
      return { ...o, strange: w.strange, failing: failing(B) };
    },

    async fuel() {
      const r = m.core.landsCase({ name: 'ten settlers', ...texts, setup: x.crowd, ticks: TURN, blocks: FUEL.blocks }), used = r.turns.map((t) => t.fuel).sort((a, b) => a - b);
      const o = { turns: used.length, median: used[used.length >> 1], worst: used[used.length - 1], late: r.late, refused: r.refused, digest: m.crypto.hash(J(used)) };
      const alone = (ticks) => { const g = new m.lands.Lands(texts); good('the box', g.setup(cut(x.crowd, [0]), { ticks })); for (const [e, y] of work(g, 0, 0)) good('an order', g.call(g.name(0), e, y, g.owners.get(0))); return g; };
      // `fuel` is what the box gives the run and what the turn is told
      const turn = (g, fuel) => { g.height++; return g.call(g.name(0), 'turn', { fuel }, g.owners.get(0), fuel); };
      const plenty = alone(1), states = [], land = plenty.own(0, 'land');
      for (let t = 1; t <= FUEL.ticks + 2 * TURN; t++) { if (good('plenty', turn(plenty, 490000)).result.ticks !== 1) throw new Error('plenty of fuel did no tick'); states[t] = P.settled(plenty.pairs(0)); }
      o.floor = good('the floor', plenty.call(m.lands.LAND, 'floor', { nodes: land.nodes, stations: land.stations, units: plenty.own(0, 'units').length, water: land.water.length }, 'anyone')).result;
      o.rows = [];
      // the first: the least with which the land goes on at all (`bare`), too little for a whole day's work in any turn; the others from the floor up
      o.bare = good('the least', plenty.call(m.lands.LAND, 'bare', { nodes: land.nodes, stations: land.stations, units: plenty.own(0, 'units').length, water: land.water.length }, 'anyone')).result;
      for (let i = 0; i < FUEL.budgets; i++) {
        const fuel = i === 0 ? o.bare : o.floor + Math.floor(((i - 1) * (365000 - o.floor)) / (FUEL.budgets - 2)), g = alone(TURN), row = { fuel, turns: 0, fewer: 0, ended: [], over: 0, stuck: 0, compared: 0, differs: [] };
        let t = 0;
        while (t < FUEL.ticks && row.turns < 6 * FUEL.ticks) {
          const q = turn(g, fuel), last = g.own(0, 'turn');
          row.turns++;
          if (q.ending !== 0) { row.ended.push([q.ending, q.text]); break; }
          if (q.fuel > fuel) row.over++;
          if (q.result.ticks < TURN) row.fewer++;
          if (q.result.ticks === 0 && !last.middle) row.stuck++;
          t += q.result.ticks;
          if (!last.middle) { row.compared++; if (P.settled(g.pairs(0)) !== states[t]) row.differs.push(t); }
        }
        row.ticks = t;
        // the least fuel may stop every turn between two searches: with plenty the same land ends its tick, in the state of `plenty`
        const end = turn(g, 490000), at = good('the turn after', end).result.t - x.crowd.tick;
        row.after = [g.own(0, 'turn').middle, at > t, P.settled(g.pairs(0)) === states[at]];
        o.rows.push(row);
      }
      // far too little: nothing done, nothing changed, and the next turn goes on
      const g = alone(TURN);
      good('the turn that takes the orders', turn(g, 365000));
      const before = P.settled(g.pairs(0)), none = turn(g, 60000);
      o.none = [none.ending, none.result && none.result.ticks, P.settled(g.pairs(0)) === before, good('the next', turn(g, 365000)).result.ticks > 0];
      return o;
    },

    async vote() {
      const at = 'let w = open();\n  w.stop = f', NEXT = texts.land.replace(at, () => 'let w = open();\n  if not exists(part(w, "mark")) { write(part(w, "mark"), height()); }\n  w.stop = f');
      if (NEXT === texts.land) throw new Error('land.era has changed: the vote part finds no place for its mark');
      const input = cut(x.recorded.setup, VOTE.lands), people = VOTE.lands.length + 1, w = await chainOf(input, { name: 'verify lands vote', people }), B = w.B, box = new m.lands.Lands(texts);
      good('the box', box.setup(input, { ticks: TURN }));
      await B.make(people - 1, TURN);
      for (const q of x.recorded.orders.filter((z) => VOTE.lands.includes(z.plot))) { const y = { units: q.units, order: q.order }; await B.ask(q.plot, 'order', y); good('an order', box.call(box.name(q.plot), 'order', y, box.owners.get(q.plot))); }
      await B.order(B.p(people - 1), P.newLand(NEXT));
      await B.block();
      const o = { refused: 0, differs: [], inForce: null, versions: null, awake: [] };
      const less = (B2, p) => P.settled(B2.pairs(p).filter(([k]) => k !== 'mark'));
      for (let n = 1; n <= VOTE.blocks; n++) {
        if (n === 1) for (let i = 0; i < people; i++) await B.order(B.p(i), m.rules.yes(1));
        const awake = VOTE.lands.filter((p) => p !== VOTE.asleep || n < VOTE.from || n > VOTE.to);
        await B.turns(awake);
        const b = await B.block();
        o.refused += b.reasons.filter((r) => r !== 0).length;
        if (awake.length === VOTE.lands.length) o.awake.push(b.height);
        if (o.inForce === null && (await B.a.versions(B.name(0))).findIndex((v) => v.state === 'in force') === 1) o.inForce = b.height;
        box.height++;
        for (const p of awake) good('a turn', box.turn(p));
        // the new text does what the old did but the mark: each land goes on from its state
        for (const p of VOTE.lands) if (less(B, p) !== less(box, p)) o.differs.push([b.height, p]);
      }
      o.marks = VOTE.lands.map((p) => B.reader.own(p, 'mark'));
      o.versions = (await B.a.versions(B.name(0))).map((v) => v.state);
      o.ticks = VOTE.lands.map((p) => B.tick(p) - x.recorded.setup.tick);
      return { ...o, last: B.a.head.height, head: B.a.head, heads: m.crypto.hash(B.heads.join('\n')), strange: w.strange, failing: failing(B) };
    },
  };

  for (const p of parts) {
    const t0 = performance.now();
    try { out[p] = await run[p](); } catch (e) { out.errors[p] = String((e && e.stack) || e).split('\n').slice(0, 4).join(' | '); }
    out.ms[p] = Math.round(performance.now() - t0);
  }
  return out;
}

/** JSON with the names of every record in order (lib/check.mjs `stable`, which a browser does not have). */
function stable(v) {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => J(k) + ':' + stable(v[k])).join(',') + '}';
  return J(v);
}
