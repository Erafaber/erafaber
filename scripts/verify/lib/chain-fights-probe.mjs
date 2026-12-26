// Lands that fight and raid by message (delivery "chain-fights", blockchain/CONTRACT.md row 9d: chain.land and chain.world on chain
// version 8, where a land hears lands alone: row 9d2), run the same way in Node and in a browser's worker (chain-fights.mjs). This module imports nothing: the caller hands it
// the chain's modules and the inputs. It judges nothing: it returns what lib/chain-fights-checks.mjs checks, and everything it
// returns but `ms` must be equal in every engine. The counts of goods and of blows are its own, not those of blockchain/test.
//
//   await fightsProbe(m, x, parts = PARTS) -> {ms: {part: ms}, <part>: ..., errors: {part: text}}
// m: {crypto, Node, MemoryStorage, lands (game/lands.js), load (game/load.js), programs (test/lands-programs.js), links
// (test/link-programs.js), rules (test/rules-scenario.js)}; x: lib/chain-fights-input.mjs fightsInputs()
//
//   recorded  the recorded scenario of blockchain/test/lands-programs.js warScenario: 24 lands at war on three nodes, a replay, a late
//             node, the box beside; after every block all goods
//   beside    each situation of x.situations on two nodes, the two lands alone, ten ticks a block, with the orders the game was given: who died of
//             whom, what was destroyed and seized, and when; the lands at the end. `busy`, 24 lands, in the box
//   goods     24 lands that raid and attack each other in the box, orders drawn by a seeded generator, messages refused, lost and late on
//             purpose, lands that stand still: all goods and every blow, at every block
//   still     two lands: V whose participant goes on, and the same whose participant stops, attacked and raided alike; the attack goes on past the
//             120th block; an order, a raid, an enemy's turn on each side of it; the participant comes back
//   asks      an enemy on V's ground, a land that is not there and a stranger ask for V's turn before its participant in every block, with lands of
//             3 and of 10; V beside the same V in the box whose turn nobody else asks for
//   forged    programs of an attacker, of a stranger and of V's own participant that send V blows, seizures, grants and nonsense; orders to its inbox; and the
//             same where the lands' inbox names nobody, so that the lands' text hears them
//   flood     a land of 3 attacked by another, block by block, without and with programs of 60 other owners and of both participants that send it values in every
//             block; and (control) with them when the lands' inbox names nobody
//   filled    (delivery "chain-mail-share", row 9d3) the same fight while 96 programs, of one owner and then of 96, write to themselves messages that use 240,000 fuel each, so that
//             they fill the block's fuel for messages; without them; and (control) on chain version 7, with and without those of one owner
//   orders    (delivery "chain-order-turns", row 9d4) the same fight while one owner has more orders waiting than the blocks hold, sent before the lands' own in every block: 192
//             programs told to write to themselves; and orders that each use 480,000 fuel; without them; a node that replays each chain and one from a snapshot
//   orders7   (control) `orders` on chain version 7, whose authors take orders as they came
//   siege     23 lands of 12 settlers on the ground of one of 12 with 600 walls, and of one with 37 stations besides, each block programs that send it
//             long values and strangers' orders that fill their quarter of its budget; and a land of 12 at work, nobody near, under three such
//             programs and three such strangers
//   vote      four lands at war while a vote changes the lands' text; the box beside, its text changed at the same block
// On every chain, after every block (`watched`): which lands' keys changed, and whether that land had a run of its own in the block (`strange`: those
// that had none). In every box: the keys a run wrote outside its own copy (`foreign`).
export const PARTS = ['recorded', 'beside', 'goods', 'still', 'asks', 'forged', 'flood', 'filled', 'orders', 'orders7', 'siege', 'vote'];
// sinks: programs that write to themselves, all of one owner or each of its own, `refill` at most a block, begun `filling` blocks before the attack; fuel: what each message brings and burns
export const FILLED = { V: 6, A: 7, sinks: 96, refill: 30, filling: 6, blocks: 12, fuel: 240000 };
// programs: one owner's, told to write to themselves, `refill` a block, begun `filling` blocks before the attack; each, burn: heavy orders a block, and the fuel each uses
export const ORDERS = { V: 6, A: 7, programs: 192, refill: 30, filling: 18, blocks: 12, fuel: 240000, each: 40, burn: 480000 };
export const TURN = 10, TRUCE = 120;
export const GOODS = { blocks: 60, seed: 5, fate: { refused: 2, lost: 2, late: 2 } };       // of ten messages
export const STILL = { V: 6, A: 7, last: 3, on: 40, after: 6, back: 5 };
export const ASKS = { V: 6, A: 7, C: 8, blocks: 12, sizes: [3, 10] };
export const FORGED = { V: 6, A: 7 };
// owners: other participants' programs that send V one value a block; own: values a block of a program of V's participant, and of one of A's
export const FLOOD = { V: 6, A: 7, owners: 60, own: 5, blocks: 14 };
// each: messages a program sends a block. A program has 500,000 fuel a block: four of 12,000 values end it for want of fuel and none is sent (measured), four of 8,000 cost it 435,000.
// each uses all that a message brings, only to be read. Begun: blocks before the first blows are felt
export const SIEGE = { V: 6, blocks: 16, begun: 4, programs: 6, each: 4, strangers: 5, junk: 20000, long: 8000 };
// the same at a land at peace, by few: who needs no army may not stop a land either
export const PEACE = { V: 6, blocks: 30, programs: 3, strangers: 3 };
export const VOTE = { lands: [6, 7, 8, 11], blocks: 24, ballots: 4 };

const J = JSON.stringify, PREFIX = 'chain.land.';
const FULL = [7036874417766400, 46];     // 100 as the lands keep it

export async function fightsProbe(m, x, parts = PARTS) {
  const ed = m.crypto.ed25519, P = m.programs, L = m.lands, out = { ms: {}, errors: {} }, texts = x.texts, dbl = m.load.doubleOf;
  const cut = (setup, plots) => ({ ...setup, owners: setup.owners.map((o, p) => (plots.includes(p) ? o : '')) });
  const failing = (B) => B.checks.filter((c) => !c.ok).map((c) => c.what + ': ' + J(c.got));
  const good = (what, r) => { if (r.ending !== 0) throw new Error(`${what}: ended ${r.ending} ${r.text} (line ${r.line})`); return r; };
  const ids = (g, p) => g.own(p, 'units').map((u) => u.id);
  const attack = (id, plotId, kind = 'unit') => ({ type: 'attack', target: { id, kind, plotId } });

  // every box of this module: what a run writes outside its own name
  const foreign = [];
  class Box extends L.Lands {
    call(name, ...rest) {
      const r = super.call(name, ...rest);
      if (r.ending === 0) for (const [k] of r.writes) if (!k.startsWith(name + '/')) foreign.push([name, k]);
      return r;
    }
  }

  // ---- goods: stocks, loads, weapons held, heaps, and what is granted and not taken yet, each once

  const plus = (to, bag, times = 1) => { for (const k of Object.keys(bag)) to[k] = (to[k] || 0) + bag[k] * times; return to; };
  const bagOf = (g, u) => plus(u.weapon > 0 ? { [g.num.wpn[u.weapon]]: 1 } : {}, u.carry);
  const unitsOf = (g) => new Map([...g.owners.keys()].flatMap((p) => g.own(p, 'units').map((u) => [u.id, { ...u, plot: p, bag: bagOf(g, u) }])));
  function goodsOf(g) {
    const all = {}, plots = [...g.owners.keys()];
    for (const p of plots) {
      plus(all, g.own(p, 'stock').goods);
      for (const u of g.own(p, 'units')) plus(all, bagOf(g, u));
      for (const h of g.own(p, 'loot') || []) plus(all, h.goods);
      const got = g.own(p, 'got') || {};
      for (const q of plots) for (const [n, , bag] of g.own(q, 'owed/' + p) || []) if (n > (got[q] || 0)) plus(all, bag);
    }
    return all;
  }
  /** All goods at every step: step(where) compares them with those before, less what the game's death drop destroys of what the dead had. */
  function counter(g) {
    let all = goodsOf(g), had = unitsOf(g);
    const c = { bad: [], dead: 0, steps: 0, begun: Object.values(all).reduce((a, n) => a + n, 0), destroyed: 0 };
    c.step = (where) => {
      const now = unitsOf(g), want = { ...all };
      for (const [id, u] of had) if (!now.has(id)) { c.dead++; for (const [k, v] of Object.entries(u.bag)) { const gone = v - Math.floor((v * g.num.loot.drop) / 1000); want[k] -= gone; c.destroyed += gone; } }
      const have = goodsOf(g), off = [...new Set([...Object.keys(want), ...Object.keys(have)])].filter((k) => (want[k] || 0) !== (have[k] || 0));
      if (off.length && c.bad.length < 8) c.bad.push([where, Object.fromEntries(off.map((k) => [k, (have[k] || 0) - (want[k] || 0)]))]);
      all = have; had = now; c.steps++;
    };
    c.result = () => ({ bad: c.bad, dead: c.dead, steps: c.steps, begun: c.begun, destroyed: c.destroyed });
    return c;
  }

  // ---- blows: each said once is applied once at most, for the health it is worth (in the box, whose turns say what they struck)

  function blows(g) {
    const book = new Map(), c = { said: 0, applied: 0, wrong: [], waited: 0 };
    c.turns = (list) => { for (const r of list) for (const h of r.result.hits || []) { const k = [h.by, h.unit, g.height].join(' '); book.set(k, (book.get(k) || 0) + 1); c.said++; } };
    c.block = () => {
      const was = unitsOf(g), hurt = new Map(), due = (p) => g.own(p, 'due') !== null, plots = [...g.owners.keys()], before = new Set(plots.filter(due));
      g.block();
      const after = new Set(plots.filter(due)), now = unitsOf(g);
      for (const msg of g.applied) if (msg.ending === 0) for (const [what, id, by, atk, times, height] of msg.value) if (what < 3) {
        const k = [by, id, height].join(' '), left = (book.get(k) || 0) - times;
        c.applied += times;
        if (left < 0) c.wrong.push(`${by} hit ${id} in block ${height} more often than it struck`);
        if (left > 0) book.set(k, left); else book.delete(k);
        if (what === 0) hurt.set(id, (hurt.get(id) || 0) + times * dbl(g.num.atk[atk].dd));
      }
      for (const [id, u] of was) {
        if (before.has(u.plot) || after.has(u.plot)) { c.waited++; continue; }   // it had no room for all it heard: its blows come later
        const want = Math.max(0, dbl(u.hp) - (hurt.get(id) || 0)), has = now.has(id) ? dbl(now.get(id).hp) : 0;
        if (Math.abs(has - want) > 1e-9) c.wrong.push(`${id} had ${dbl(u.hp)}, was hit for ${hurt.get(id) || 0} and has ${has}`);
      }
    };
    c.result = () => ({ said: c.said, applied: c.applied, wrong: c.wrong.slice(0, 8), open: [...book.keys()].slice(0, 8), waited: c.waited });
    return c;
  }

  // ---- chains

  const landKeys = (B) => new Map(JSON.parse(B.a.snapshotText()).pairs.filter(([k]) => k.startsWith(PREFIX) || k.startsWith('chain.world/') || k.startsWith('chain.claims/')));
  /** look(block): the lands' keys it changed against the runs each land had in it: an order of its participant, an enemy's `turn`, a message applied. */
  function watcher(B) {
    let before = landKeys(B);
    const w = { strange: [], changed: 0, byMessage: 0, byEnemy: 0 };
    w.look = (b) => {
      const now = landKeys(B), own = new Set(), foe = new Set(), mail = new Set((b.block.messages ? b.block.messages.runs : []).filter((r) => r.ending === 0).map((r) => r.to));
      b.block.orders.forEach((o, i) => { if (b.block.receipts[i].ending === 0 && typeof o.program === 'string' && o.program.startsWith(PREFIX)) { if (o.program === PREFIX + o.signer) own.add(o.program); else if (o.entry === 'turn') foe.add(o.program); else w.strange.push([b.height, o.program, o.entry]); } });
      const names = new Set();
      for (const k of new Set([...before.keys(), ...now.keys()])) if (before.get(k) !== now.get(k)) { w.changed++; names.add(k.slice(0, k.indexOf('/'))); }
      for (const n of names) { if (own.has(n)) continue; if (mail.has(n)) w.byMessage++; else if (foe.has(n)) w.byEnemy++; else w.strange.push([b.height, n]); }
      before = now;
    };
    w.result = () => ({ strange: w.strange.slice(0, 8), changed: w.changed, byMessage: w.byMessage, byEnemy: w.byEnemy });
    return w;
  }
  /** A chain of two nodes with the default budgets, the World made and every land begun; its watcher looks at every block from here on. opts: landsBench's (inbox: another than the lands' own). */
  async function chainOf(name, input, people, before = null, opts = {}) {
    const B = await P.landsBench(ed, { texts, input, count: 2, people, name: 'verify fights ' + name, ...opts });
    B.made = (await B.make(B.plots.length, TURN)).flatMap(ends).filter((r) => r !== 0).length;
    if (before) await before(B);
    const w = B.watched = watcher(B), block = B.block.bind(B);
    B.block = async () => { const b = await block(); w.look(b); return b; };
    return B;
  }
  const ended = (B) => ({ made: B.made, failing: failing(B), watched: B.watched.result(), head: B.a.head, heads: m.crypto.hash(B.heads.join('\n')) });
  const budgets = (B) => [B.genesis.chain, B.genesis.programFuel, B.genesis.groupFuel, B.genesis.blockFuel];
  /** How an order ended: 0 well, its reason, or, for one that ended without one (out of fuel: reason 0), 'ended <n>'. */
  const how = (r) => (r.ending === 0 ? 0 : r.reason || 'ended ' + r.ending);
  const ends = (b) => b.block.receipts.map(how);
  /** The answers of a block to one signer's orders to one land: [[entry, how it ended, fuel]]. */
  const answers = (b, who, program) => b.block.orders.map((o, i) => [o, b.block.receipts[i]]).filter(([o]) => o.signer === who && o.program === program).map(([o, r]) => [o.entry, how(r), r.fuel]);

  /** A crowd's World with units placed: at(plot, i) -> [x, z] on V's ground, from its corner, or null; weapon(plot, i); parts, stations of V, in its frame. */
  function scene({ n, V, some, at, weapon, parts = [], stations = [], stock = null }) {
    const base = x.crowds[n], W = base.num.world, count = new Map(), corner = (p) => [(p % 5) * W.step + W.wild, Math.floor(p / 5) * W.step + W.wild];
    const world = (v, i) => v - W.wild + corner(V)[i];
    const units = base.units.map((u) => {
      const p = u[3], i = count.get(p) || 0, v = [...u], to = at(p, i), c = corner(V);
      count.set(p, i + 1);
      v[7] = weapon(p, i);
      if (to) { v[4] = c[0] + to[0]; v[5] = c[1] + to[1]; }
      return v;
    });
    const plots = base.plots.filter((q) => q.p !== V).concat(parts.length + stations.length ? [{ p: V, pa: parts.map((q) => [q[0], world(q[1], 0), world(q[2], 1), ...q.slice(3)]), st: stations.map((q) => [q[0], q[1], world(q[2], 0), world(q[3], 1), ...q.slice(4)]) }] : []).sort((a, b) => a.p - b.p);
    const input = { ...base, plots, units, ...(stock ? { stock: base.stock.map((s, p) => (p === V ? stock : s)) } : {}) };
    return some === null ? input : cut(input, some);
  }

  /** The first line of difference between two lists of [what..., tick]: each of `a` with the nearest of `b` alike, at most `off` ticks apart. */
  const alone = (a, b) => { const left = [...b], only = []; let far = 0; for (const p of a) { const i = left.map((q, k) => [k, q]).filter(([, q]) => J(q.slice(0, -1)) === J(p.slice(0, -1))).sort((u, v) => Math.abs(u[1].at(-1) - p.at(-1)) - Math.abs(v[1].at(-1) - p.at(-1)))[0]; if (!i) only.push(p); else { far = Math.max(far, Math.abs(i[1].at(-1) - p.at(-1))); left.splice(i[0], 1); } } return { game: only, lands: left, far }; };

  const run = {
    async recorded() {
      const o = {};
      let c = null, w = null, taken = 0, r = null;
      const each = (B, box, b) => {
        // the first block after the World is made is counted from the lands as they began: what is before it is `made`
        if (c === null) { c = counter(B.reader); w = watcher(B); return; }
        c.step(b.height); w.look(b);
        taken = Math.max(taken, B.plots.reduce((n, p) => n + Object.keys(B.reader.own(p, 'got') || {}).length, 0));
      };
      const sum = await P.landsSummary(ed, { texts, given: x.war }, async (crypto, y) => (r = await P.warScenario(crypto, { ...y, each })));
      Object.assign(o, sum, { chain: budgets(r.bench), goods: c.result(), taken, watched: w.result(), applied: r.said, foes: r.foes });
      return o;
    },

    async beside() {
      const o = {};
      for (const [name, s] of Object.entries(x.situations)) {
        const B = await chainOf(name, s.setup, s.plots.length + 1), g = B.reader, a = { kills: [], broken: [], seized: [], refused: [], late: 0 }, base = s.setup.tick, last = new Map();
        const frame = new Box(texts); frame.num = s.setup.num;
        const stands = () => new Map(s.plots.flatMap((p) => [...g.own(p, 'parts').filter((q) => q[7] > 0).map((q) => [q[0], [p, 'part']]), ...g.stations(p).map((q) => [q.id, [p, 'station']])]));
        const ask = async (list) => {
          for (const q of list) {
            if (q.craft) await B.ask(q.plot, 'craft', q.craft); else if (q.equip) await B.ask(q.plot, 'equip', q.equip); else await B.ask(q.plot, 'order', { units: q.units, order: frame.localOrder(q.plot, q.order) });
          }
        };
        // the orders of tick 0 go in a block of their own; those of tick t after the turn that ends at t
        await ask(s.orders[0] || []);
        let b = await B.block(), was = stands();
        for (const r of ends(b)) if (r !== 0) a.refused.push([0, r]);
        for (let t = TURN; t <= s.ticks; t += TURN) {
          await B.turns();
          const list = t < s.ticks ? s.orders[t] || [] : [];
          await ask(list);
          b = await B.block();
          const said = s.plots.flatMap((p) => answers(b, B.pub(B.of(p)), B.name(p)).filter(([e]) => e !== 'turn').map(([, r]) => [p, r === 0])), want = s.plots.flatMap((p) => list.filter((q) => q.plot === p).map((q) => [p, q.ok]));
          if (J(said) !== J(want)) a.refused.push([t, said, want]);
          for (const p of s.plots) {
            if (B.tick(p) !== base + t) a.late++;
            for (const d of g.own(p, 'dead') || []) if (!a.kills.some((k) => k[0] === d[1])) a.kills.push([d[1], d[4], t]);
            for (const q of s.plots) {
              // granted since the last block: from the stock, at the stockpile, a seizure; from a heap, goods picked up
              const k = p + ' ' + q, sp = g.own(p, 'land').stockpile, list = (g.own(p, 'owed/' + q) || []).filter((z) => z[0] > (last.get(k) || 0));
              for (const [n, , bag, ox, oz] of list) { last.set(k, n); if (ox === sp[0] && oz === sp[1]) a.seized.push([q, p, bag, t]); }
            }
          }
          const now = stands();
          for (const [id, [p, what]] of was) if (!now.has(id)) a.broken.push([p, what, id, t]);
          was = now;
        }
        const end = Object.fromEntries(s.plots.map((p) => [p, { units: ids(g, p).sort(), stock: g.stock(p).s, stations: Object.fromEntries(g.stations(p).map((q) => [q.id, q.hp])), parts: Object.fromEntries(g.own(p, 'parts').filter((q) => q[7] > 0).map((q) => [q[0], q[7]])) }]));
        o[name] = { kills: alone(s.kills, a.kills), broken: alone(s.broken, a.broken), seized: alone(s.seized, a.seized), counts: [a.kills.length, a.broken.length, a.seized.length], refused: a.refused, late: a.late, end: s.plots.filter((p) => stable(end[p]) !== stable(s.end[p])).map((p) => [p, end[p], s.end[p]]), blocks: B.a.head.height, ...ended(B) };
      }
      // 24 lands at once end otherwise than in the game, and how far is stated: the deaths that are the same
      const g = new Box(texts), dead = new Map();
      good('busy', g.setup(x.war.setup, { ticks: TURN }));
      let late = 0;
      for (let t = 0; t < 300; t += TURN) {
        for (const q of x.war.orders.filter((z) => z.tick === t)) g.order(q.plot, q.units, q.order);
        const r = good('busy', g.tick());
        late += r.runs.filter((z) => z.ticks < TURN).length;
        for (const [, id, by] of r.result.ev) dead.set(id, by);
      }
      o.busy = { game: x.busy.kills.length, lands: dead.size, same: x.busy.kills.filter(([id, by]) => dead.get(id) === by).length, late };
      return o;
    },

    async goods() {
      const roll = dice(GOODS.seed), g = new Box(texts), F = GOODS.fate, seen = { applied: 0, refused: 0, lost: 0, late: 0, slept: 0, orders: 0 };
      good('the World', g.setup(x.war.setup, { ticks: TURN }));
      const plots = [...g.owners.keys()], kinds = Object.keys(g.num.mat), asleep = new Map();
      for (const p of plots) {
        g.put(p, 'stock', { goods: Object.fromEntries(kinds.map((k) => [k, 1 + roll(40)])), room: 900 });
        g.put(p, 'units', g.own(p, 'units').map((u) => ({ ...u, needs: u.needs.map(() => FULL), weapon: roll(3), carry: roll(2) ? { wood: 1 + roll(9) } : {} })));
      }
      g.fate = () => { const n = roll(10), what = n < F.refused ? 'refused' : n < F.refused + F.lost ? 'lost' : n < F.refused + F.lost + F.late ? 'late' : 'applied'; seen[what]++; return what; };
      const c = counter(g), l = blows(g);
      const near = (p) => { const list = plots.filter((q) => q !== p && Math.abs((q % 5) - (p % 5)) <= 1 && Math.abs(Math.floor(q / 5) - Math.floor(p / 5)) <= 1); return list[roll(list.length)]; };
      for (let n = 0; n < GOODS.blocks; n++) {
        for (const p of plots) {
          if (roll(40) === 0) asleep.set(p, n + 3 + roll(15));
          for (const u of g.own(p, 'units')) if (u.order.type === 'idle' || roll(12) === 0) {
            const q = near(p), theirs = ids(g, q), heap = (g.own(q, 'loot') || [])[0], k = roll(8), W = g.num.world.step;
            const order = k < 5 || !theirs.length ? { type: 'raid', plotId: q } : k === 5 && heap ? { type: 'move', x: heap.x + ((q % 5) - (p % 5)) * W, z: heap.z + (Math.floor(q / 5) - Math.floor(p / 5)) * W } : k < 7 ? attack(theirs[roll(theirs.length)], q) : { type: 'home' };
            good('an order', g.call(g.name(p), 'order', { units: [u.id], order }, g.owners.get(p)));
            seen.orders++;
          }
        }
        l.block();
        c.step([g.height, 'messages']);
        const runs = [];
        for (const p of plots) { if ((asleep.get(p) || 0) > n) { seen.slept++; continue; } runs.push(good('a turn', g.turn(p))); }
        l.turns(runs);
        c.step([g.height, 'turns']);
      }
      return { seen, taken: plots.reduce((n, p) => n + Object.keys(g.own(p, 'got') || {}).length, 0), goods: c.result(), blows: l.result() };
    },

    async still() {
      const { V, A, last } = STILL, o = {};
      // V's three stand unarmed in the open; a thick wall that takes a long time to break; A's three, armed, come from inside its ground
      const wall = ['p1', 240000 + 60000, 240000 - 60000, 30000, 6000, 0, 20000, 0, 400000000, 400000000, false];
      const input = scene({ n: 3, V, some: [V, A], parts: [wall], at: (p, i) => (p === V ? [30000 + i * 12000, 200000] : p === A ? [80000 + i * 9000, 160000] : null), weapon: (p) => (p === A ? 2 : 0) });
      for (const does of ['goes on', 'stops']) {
        const B = await chainOf('still ' + does, input, 4), g = B.reader, us = ids(g, A), theirs = ids(g, V), stops = does === 'stops', name = B.name(V), foe = B.pub(B.of(A));
        // wall and stock: when they lost something, in blocks since V's participant's last turn ('after n': since it came back)
        const s = { dead: [], wall: [], stock: [], wrong: [], turns: 0, enemy: {}, orders: {} };
        const c = counter(g), held = () => stable(g.own(V, 'stock').goods), hpOf = () => g.own(V, 'parts')[0][7];
        let awake = g.own(V, 'pace').awake, wallHp = hpOf(), stock = held(), came = null;
        const total = () => Object.values(g.own(V, 'stock').goods).reduce((n, v) => n + v, 0), full = total();
        await B.ask(A, 'order', { units: us.slice(0, 2), order: attack(theirs[0], V) });
        await B.ask(A, 'order', { units: [us[2]], order: { type: 'raid', plotId: V } });
        const until = stops ? last + TRUCE + STILL.after + STILL.back : STILL.on;
        for (let n = 1; n <= until; n++) {
          const next = B.a.head.height + 1, gone = next - awake;             // blocks since V's participant's last turn, in the block to come
          if (stops && n > last + 2 && gone >= TRUCE - 3 && came === null) { await B.ask(V, 'turn', {}, B.of(A)); }
          if (!stops || n <= last || n > last + TRUCE + STILL.after) await B.ask(V, 'turn', {});
          await B.ask(A, 'turn', {});
          // who has nothing to do goes for the next of V's units, then for the wall; near the truce a raid is asked for on each side of it
          // (the first orders go in this chain's first block and are taken in its second)
          const mine = n < 3 ? [] : g.own(A, 'units'), alive = ids(g, V), idle = mine.filter((u) => u.order.type === 'idle' && !(g.own(A, 'given') || {})[u.id]).map((u) => u.id);
          const edge = stops && came === null && (gone === TRUCE - 1 || gone === TRUCE);
          if (edge) { await B.ask(A, 'order', { units: [us[2]], order: { type: 'raid', plotId: V } }); await B.ask(A, 'order', { units: us.slice(0, 2), order: attack('p1', V, 'part') }); }
          else if (idle.length && (gone < TRUCE - 1 || came !== null)) await B.ask(A, 'order', { units: idle, order: alive.length ? attack(alive[0], V) : attack('p1', V, 'part') });
          const b = await B.block();
          c.step(b.height);
          const own = answers(b, B.pub(B.of(V)), name), theirTurn = answers(b, foe, name), given = answers(b, foe, B.name(A)).filter(([e]) => e === 'order').map(([, r]) => r);
          if (own.some(([, r]) => r !== 0)) s.wrong.push([b.height, own]);
          if (own.length) { s.turns++; if (stops && n > last) came = came === null ? n : came; awake = b.height; }
          if (theirTurn.length) s.enemy[gone] = theirTurn.map(([, r]) => r);
          if (edge) s.orders[gone] = given;
          else if (given.some((r) => r !== 0)) s.wrong.push([b.height, 'an order', given]);
          for (const d of g.own(V, 'dead') || []) if (!s.dead.some((k) => k[0] === d[1])) s.dead.push([d[1], d[4], n]);
          const at = came === null ? gone : 'after ' + (n - came);
          if (hpOf() !== wallHp) { wallHp = hpOf(); s.wall.push(at); }
          if (held() !== stock) { stock = held(); s.stock.push(at); }
          // an enemy's turn is not its participant's
          if (stops && gone === TRUCE) s.home = g.own(V, 'pace').awake === awake;
        }
        s.taken = full - total();
        o.truce = g.read('chain.world/num').truce;
        o[does] = { ...s, goods: c.result(), ...ended(B) };
      }
      return o;
    },

    async asks() {
      const { V, A, C, blocks } = ASKS, o = {};
      for (const n of ASKS.sizes) {
        const input = scene({ n, V, some: [V, A, C], at: (p, i) => (p === A ? [30000 + i * 9000, 210000] : null), weapon: () => 2 });
        const B = await chainOf('asks ' + n, input, 5), g = B.reader, box = new Box(texts), name = B.name(V), who = { enemy: B.of(A), absent: B.of(C), stranger: 4 };
        good('the box', box.setup(input, { ticks: TURN }));
        box.begunAt(B.a.head.height);
        // there: does the last block show a unit of one land on the other's ground; wrote: how many of the enemy's calls changed anything, as `mirror`, a box in
        // which the enemy asks too, has them; apart: blocks after which the chain's V is not the mirror's
        const s = { there: [], enemy: [], second: [], wrote: [], apart: [], absent: [], stranger: [], own: [], first: 0, behind: [], ahead: 0, ticks: [], fuel: 0 };
        const mirror = new Box(texts), W = g.num.world;
        good('the mirror', mirror.setup(input, { ticks: TURN }));
        mirror.begunAt(B.a.head.height);
        const name0 = mirror.name(V);
        const both = async (p, units, order) => { await B.ask(p, 'order', { units, order }); for (const z of [box, mirror]) good('an order', z.call(z.name(p), 'order', { units, order }, z.owners.get(p))); };
        const stands = (p, q) => g.own(p, 'units').some((u) => { const on = (v) => v >= W.wild && v < W.wild + W.plot; return on(u.x + ((p % 5) - (q % 5)) * W.step) && on(u.z + (Math.floor(p / 5) - Math.floor(q / 5)) * W.step); });
        // a fight in which a land of ten does not do its ten ticks a block by itself
        for (const [p, q] of [[A, V], [V, A]]) for (const [i, id] of ids(g, p).entries()) await both(p, [id], attack(ids(g, q)[i], q));
        await B.block(); box.block(); mirror.block();
        for (let k = 0; k < blocks; k++) {
          // all of them before its participant, the enemy twice and with a fuel of its choice, and once more after
          for (const [w, y] of [['absent', {}], ['stranger', {}], ['enemy', { fuel: 1 }], ['enemy', {}]]) await B.ask(V, 'turn', y, who[w]);
          const was = B.tick(V);
          await B.ask(V, 'turn', {}); await B.ask(V, 'turn', {}, who.enemy); await B.ask(A, 'turn', {}); await B.ask(C, 'turn', {});
          s.there.push(stands(A, V) || stands(V, A));
          const b = await B.block();
          box.block();
          for (const p of [V, A, C]) good('a turn in the box', box.turn(p));
          mirror.block();
          let lane = 125000, wrote = 0;       // what strangers' orders to a program may use of a block's budget
          const foes = (y) => { const r = mirror.call(name0, 'turn', y, mirror.owners.get(A), lane); lane -= r.fuel; if (r.ending === 0 && r.writes.length) wrote++; };
          foes({ fuel: 1 }); foes({}); good('the mirror', mirror.turn(V)); foes({});
          for (const p of [A, C]) good('the mirror', mirror.turn(p));
          s.wrote.push(wrote);
          if (P.settled(B.pairs(V)) !== P.settled(mirror.pairs(V))) s.apart.push(b.height);
          const said = (w) => answers(b, B.pub(who[w]), name), foe = said('enemy'), own = answers(b, B.pub(B.of(V)), name);
          s.enemy.push(foe.length ? foe[0][1] : null); s.second.push(...foe.slice(1).map(([, r]) => r)); s.absent.push(...said('absent').map(([, r]) => r)); s.stranger.push(...said('stranger').map(([, r]) => r));
          s.own.push(own.map(([, r]) => r)); s.fuel = Math.max(s.fuel, ...foe.map(([, , f]) => f));
          const to = b.block.orders.filter((q) => q.program === name).map((q) => q.signer);
          if (to.indexOf(B.pub(who.enemy)) < to.indexOf(B.pub(B.of(V)))) s.first++;
          s.ticks.push(B.tick(V) - was);
          const clock = (r) => { const l = r.own(V, 'turn'); return l.t * 1e7 + (l.middle ? l.after : 0); };
          if (clock(g) < clock(box)) s.behind.push([b.height, clock(g), clock(box)]);
          if (clock(g) > clock(box)) s.ahead++;
        }
        o[n] = { ...s, ...ended(B) };
      }
      return o;
    },

    // one land of 3 attacks another, settler after settler, block by block: without a flood; with one value a block of each of many owners' programs and
    // several of a program of each of the two lands' own participants; and (control) the same flood when the lands' inbox names nobody
    async flood() {
      const { V, A, owners, blocks, own } = FLOOD, SPAM = { source: 'entry fn go(x) { let out = []; for i in range(0, x.n) { push(out, send(x.to, 1, null)); } return out; }\nfn main(x) { return 0; }\n', reach: {} };
      const input = scene({ n: 3, V, some: [V, A], at: (p, i) => (p === V ? [30000 + i * 12000, 200000] : p === A ? [80000 + i * 9000, 160000] : null), weapon: (p) => (p === A ? 2 : 0) });
      const crowd = Array.from({ length: owners }, (_, i) => 3 + i), play = async (flood, opts) => {
        const B = await chainOf('flood', input, 3 + owners, async (C) => {
          for (const i of [0, 1, ...crowd]) await C.order(C.p(i), m.links.mine6('spam', SPAM));
          if (ends(await C.block()).some((r) => r !== 0)) throw new Error('a program was not installed');
        }, opts), g = B.reader, name = B.name(V), s = { lands: [], heard: [], waits: [], alive: [], dead: [], calls: [], strangers: [], wrong: [] };
        for (let k = 0; k < blocks; k++) {
          if (flood) for (const i of [0, 1, ...crowd]) await B.call(i, B.pub(i) + '.spam', 'go', { n: i < 2 ? own : 1, to: name });
          const idle = g.own(A, 'units').filter((u) => u.order.type === 'idle' && !(g.own(A, 'given') || {})[u.id]).map((u) => u.id), alive = ids(g, V);
          if (idle.length && alive.length) await B.ask(A, 'order', { units: idle, order: attack(alive[0], V) });
          await B.turns();
          const b = await B.block(), l = b.block.messages || { lost: [], refused: [], runs: [] }, wait = (await B.a.messages(name)).first;
          const programs = b.block.orders.map((q, i) => [q, how(b.block.receipts[i])]).filter(([q]) => q.program.endsWith('.spam')), rest = b.block.orders.map((q, i) => [q, how(b.block.receipts[i])]).filter(([q]) => !q.program.endsWith('.spam'));
          s.lands.push([V, A].map((p) => m.crypto.hash(J(B.pairs(p)))));
          s.heard.push(l.runs.filter((r) => r.to === name));
          s.waits.push(wait.map((w) => [w.from, w.number, w.value]));
          s.alive.push(ids(g, V).length);
          for (const d of g.own(V, 'dead') || []) if (!s.dead.some((q) => q[0] === d[1])) s.dead.push([d[1], d[4], k]);
          s.calls.push(programs.filter(([, r]) => r === 0).length);
          s.strangers.push([l.refused.filter((r) => !r.from.startsWith(PREFIX)).map((r) => r.reason), l.lost.filter((r) => !r.from.startsWith(PREFIX)).length, wait.filter((w) => !w.from.startsWith(PREFIX)).length].map((q) => (Array.isArray(q) ? q.reduce((o, r) => ({ ...o, [r]: (o[r] || 0) + 1 }), {}) : q)));
          for (const [q, r] of rest) if (r !== 0) s.wrong.push([b.height, q.entry, r]);
        }
        return { ...s, ...ended(B) };
      };
      return { calm: await play(false, {}), storm: await play(true, {}), open: await play(true, { inbox: P.OPEN_INBOX }) };
    },

    // the same fight while the block's fuel for messages is filled by programs that write to themselves: of one owner, or of as many owners; on chain version 8
    // and (control) on version 7, whose inbox names nobody and whose fuel for messages has no parts
    async filled() {
      const { V, A, sinks, refill, filling, blocks, fuel } = FILLED, L6 = m.links.mine6;
      const input = scene({ n: 3, V, some: [V, A], at: (p, i) => (p === V ? [30000 + i * 12000, 200000] : p === A ? [80000 + i * 9000, 160000] : null), weapon: (p) => (p === A ? 2 : 0) });
      const sink = (k) => ({ source: `// ${k}\nentry fn go(x) { return send(self(), 0, null); }\nentry fn take(x) { while fuel() > 1000 { } return 0; }\nfn main(x) { return 0; }\n`, reach: {}, inbox: { entry: 'take', fuel, queue: 1000, sender: 1000 } });
      const list = Array.from({ length: sinks }, (_, k) => k), who = { one: () => 3, many: (k) => 4 + k };
      // whose: who tells its programs to write to themselves ('one' or 'many'), or null. The programs of both are there on every chain of a version, silent or not
      const play = async (whose, kinds, opts) => {
        const name = (kind, k) => `${B.pub(who[kind](k))}.${kind}${kind === 'one' ? k : ''}`;
        const B = await chainOf('filled', input, 4 + sinks, null, opts), g = B.reader, s = { lands: [], heard: [], waits: [], alive: [], dead: [], sinks: [], waiting: [], refused: 0, wrong: [] };
        const waiting = () => new Set(JSON.parse(B.a.snapshotText()).pairs.filter(([k]) => k.startsWith('~queue/')).map(([k]) => k.slice(7)));
        for (const kind of kinds) for (const k of list) await B.order(B.p(who[kind](k)), L6(name(kind, k).slice(65), sink(k)));
        const settle = async () => { const b = await B.block(); for (const [i, r] of ends(b).entries()) if (r !== 0) s.wrong.push([b.height, b.block.orders[i].entry || b.block.orders[i].kind, r]); return b; };
        await settle();
        // only a program with nothing waiting is told to: sending costs it 482,680 of its 500,000 a block, so the order of one that was heard in the same block waits, and such orders
        // pile up until they fill the blocks. Of one owner that moves nothing on version 8 (`orders`) and shuts the lands out on version 7 (`orders7`); of 96 keys, 33 fill a block and a
        // land's turn waits, on version 8 too (CONTRACT.md, Open, "Delivery 6"). Here it would hide what is looked for: the fuel for messages
        const fill = async () => { if (whose === null) return; const has = waiting(); for (const k of list.filter((q) => !has.has(name(whose, q))).slice(0, refill)) await B.call(who[whose](k), name(whose, k), 'go', 0); };
        for (let n = 0; n < filling; n++) { await fill(); await settle(); }
        for (let k = 0; k < blocks; k++) {
          if (B.a.queueLength > 0) throw new Error('orders wait for a block');
          await fill();
          const idle = g.own(A, 'units').filter((u) => u.order.type === 'idle' && !(g.own(A, 'given') || {})[u.id]).map((u) => u.id), alive = ids(g, V);
          if (idle.length && alive.length) await B.ask(A, 'order', { units: idle, order: attack(alive[0], V) });
          await B.turns();
          const b = await settle(), l = b.block.messages || { refused: [], runs: [] }, mine = l.runs.filter((r) => !r.to.startsWith(PREFIX));
          s.lands.push([V, A].map((p) => m.crypto.hash(J(B.pairs(p)))));
          s.heard.push(l.runs.filter((r) => r.to === B.name(V)));
          s.waits.push((await B.a.messages(B.name(V))).first.map((w) => [w.from, w.number, w.value]));
          s.alive.push(ids(g, V).length);
          for (const d of g.own(V, 'dead') || []) if (!s.dead.some((q) => q[0] === d[1])) s.dead.push([d[1], d[4], k]);
          s.sinks.push([mine.length, l.runs.reduce((n, r) => n + r.fuel + (r.alone ? r.alone.fuel : 0), 0)]);
          s.waiting.push([...waiting()].filter((n) => !n.startsWith('chain.')).length);
          s.refused += l.refused.length + (l.lost || []).length;
        }
        return { ...s, ...ended(B) };
      };
      const both = ['one', 'many'], seven = { chain: 7, inbox: P.OPEN_INBOX };
      return { calm: await play(null, both, {}), one: await play('one', both, {}), many: await play('many', both, {}), calm7: await play(null, ['one'], seven), one7: await play('one', ['one'], seven) };
    },

    // the same fight while one owner has more orders waiting than blocks can hold, sent before the lands' own in every block: `self`, its programs told to write to
    // themselves; `heavy`, orders that only burn. Every chain has the same programs and as many blocks before the fight. on: another version of the chain
    async orders(on = {}) {
      const { V, A, programs, refill, filling, blocks, fuel, each, burn } = ORDERS, OWNER = 3, list = Array.from({ length: programs }, (_, k) => k);
      const input = scene({ n: 3, V, some: [V, A], at: (p, i) => (p === V ? [30000 + i * 12000, 200000] : p === A ? [80000 + i * 9000, 160000] : null), weapon: (p) => (p === A ? 2 : 0) });
      const program = (k) => ({ source: `// ${k}\nentry fn go(x) { return send(self(), 0, null); }\nentry fn burn(x) { let to = fuel() - x; while fuel() > to { } return 0; }\nentry fn take(x) { while fuel() > 3000 { } return 0; }\nfn main(x) { return 0; }\n`, reach: {}, inbox: { entry: 'take', fuel, queue: 1000, sender: 1000 } });
      const play = async (form, opts) => {
        const B = await chainOf('orders', input, 4, null, opts), g = B.reader, name = (k) => `${B.pub(OWNER)}.w${k}`;
        const s = { form, lands: [], heard: [], waits: [], alive: [], dead: [], taken: [], asked: [], fuel: [], left: [], others: [], wrong: [], refused: 0, late: [] };
        const settle = async () => { const b = await B.block(); for (const [i, r] of ends(b).entries()) if (r !== 0) s.wrong.push([b.height, b.block.orders[i].entry || b.block.orders[i].kind, r]); return b; };
        for (const k of list) await B.order(B.p(OWNER), m.links.mine6('w' + k, program(k)));
        while (B.a.queueLength > 0) await settle();
        let next = 0, snapshot = null, half = 0;
        const flood = async (fighting) => {
          if (form === 'self') for (let k = 0; k < refill; k++) await B.call(OWNER, name(next++ % programs), 'go', 0);
          if (form === 'heavy' && fighting) for (let k = 0; k < each; k++) await B.call(OWNER, name(k), 'burn', burn);
        };
        for (let n = 0; n < filling; n++) { await flood(false); await settle(); }
        const mine =new Set([V, A].map((p) => B.pub(B.of(p))));
        s.begun = B.a.head.height;
        for (let k = 0; k < blocks; k++) {
          await flood(true);
          const waited = B.a.queueLength, idle = g.own(A, 'units').filter((u) => u.order.type === 'idle' && !(g.own(A, 'given') || {})[u.id]).map((u) => u.id), alive = ids(g, V);
          if (idle.length && alive.length) await B.ask(A, 'order', { units: idle, order: attack(alive[0], V) });
          await B.turns();
          s.asked.push(B.a.queueLength - waited);
          const b = await settle(), l = b.block.messages || { refused: [], lost: [], runs: [] };
          s.lands.push([V, A].map((p) => m.crypto.hash(J(B.pairs(p)))));
          s.heard.push(l.runs.filter((r) => r.to === B.name(V)));
          s.waits.push((await B.a.messages(B.name(V))).first.map((w) => [w.from, w.number, w.value]));
          s.alive.push(ids(g, V).length);
          for (const d of g.own(V, 'dead') || []) if (!s.dead.some((q) => q[0] === d[1])) s.dead.push([d[1], d[4], k]);
          s.taken.push(b.block.orders.filter((o) => mine.has(o.signer)).length);
          s.others.push(b.block.orders.filter((o) => !mine.has(o.signer)).length);
          s.fuel.push(b.block.fuel);
          s.left.push(B.a.queueLength);
          s.refused += l.refused.length + (l.lost || []).length;
          if (k === (blocks >> 1) - 1) { snapshot = B.a.snapshotText(); half = b.height; }
        }
        s.twice = B.a.stats.twice;
        // others that take these blocks, beside the bench's second node: one that replays the chain, one from a snapshot of the middle of the fight
        if (form !== null && B.genesis.chain === 8) {
          const storage = new m.MemoryStorage(), crypto = ed;
          await storage.put('snapshot', snapshot);
          for (const [n, from] of [[await m.Node.create({ genesis: B.genesis, crypto }), 0], [await m.Node.load({ genesis: B.genesis, crypto, storage }), half]]) {
            let why = n.head.height === from ? 'ok' : 'it begins at ' + n.head.height;
            for (let h = from + 1; h <= B.a.head.height && why === 'ok'; h++) { const got = await n.receive(await B.a.blockText(h)); if (!got.ok) why = `block ${h}: ${got.why}`; }
            s.late.push([why, J(n.head) === J(B.a.head), n.snapshotText() === B.a.snapshotText()]);
          }
        }
        return { ...s, chain: B.genesis.chain, ...ended(B) };
      };
      return { calm: await play(null, on), self: await play('self', on), heavy: await play('heavy', on) };
    },
    /** The control: the same on version 7. */
    async orders7() { return run.orders({ chain: 7, inbox: P.OPEN_INBOX }); },

    // twice: with the lands' own inbox, where the chain keeps the forgeries out, and with one that names nobody, where only the lands' text can
    async forged() {
     const forgeries = async (opts) => {
      const { V, A } = FORGED, some = [V, A], SEND = { source: 'entry fn go(x) { let out = []; for v in x { push(out, send(' + "\"@\"" + ', v, null)); } write(join([self(), "/n"], ""), out); return out; }\nentry fn fate(x) { let out = []; for n in read(join([self(), "/n"], "")) { push(out, sent(n).state); } write(join([self(), "/said"], ""), out); return 0; }\nfn main(x) { return 0; }\n', reach: { write: ['{self}/*'] } };
      const input = scene({ n: 3, V, some, at: (p, i) => (p === A ? [100000 + i * 9000, 120000] : null), weapon: (p) => (p === A ? 2 : 0), stations: [['s90000', 'crate', 200000, 200000, 0, 60000]], parts: [['p1', 300000, 180000, 30000, 6000, 0, 20000, 0, 40000, 40000, false]] });
      // p0, p1: the participants of V and A; p2 made the World; p3 a stranger
      const B = await chainOf('forged', input, 4, null, opts), g = B.reader, us = ids(g, V), by = ids(g, A)[0], h = B.a.head.height, name = B.name(V), o = {}, L6 = m.links.mine6;
      const send = { ...SEND, source: SEND.source.replace('@', () => name) }, inner = SEND.source.replace('@', () => B.name(A));
      const senders = [[1, 'land'], [1, 'x'], [3, 'land'], [0, 'own']];
      // one thing a block for each participant; the last names a land's keys in its reach, its own participant's
      o.installs = [];
      for (const [i, what] of [...senders.map(([i, n]) => [i, L6(n, { ...send, source: '// ' + i + n + '\n' + send.source })]), [3, L6('back', { ...SEND, source: inner })], [1, L6('pen', { source: 'fn main(x) { write(x, 1); return 0; }\n', reach: { write: [B.name(A) + '/*'] } })]]) { await B.order(B.p(i), what); o.installs.push(...ends(await B.block())); }
      const was = some.map((p) => J(B.pairs(p)));
      const values = [us.map((id) => [0, id, by, 2, 90, h, 0]), [[1, 'p1', by, 2, 90000, h, 0], [2, 's90000', by, 2, 90000, h, 0]], [[3, '', by, 10, 1, h, 0]], [[4, us[0], by, 10, 1, h, 0]], [[5, ['', 240000, 240000, 100000, 100000, 100000000, 0], 1, -1, false]], [], 0, 'x', [[0]], { a: 1 }];
      const direct = [['hits', values[0]], ['hits', values[2]], ['main', values[0]], ['collect', { plot: A }], ['grant', values[2]]];
      const reasons = { calls: [], direct: [], refused: [] }, fates = [];
      let lost = 0, applied = 0, refused = 0;
      // one of each sender a block: V's inbox has five places, and all are to be heard
      for (const value of values) {
        const part = [value];
        for (const [i, n] of senders) await B.call(i, B.pub(i) + '.' + n, 'go', part);
        await B.call(3, B.pub(3) + '.back', 'go', part);
        let b = await B.block();
        reasons.calls.push(...ends(b));
        // refused at the end of the block that sends them, applied or lost in the next
        for (const w of [b, b = await B.block()]) {
          const l = w.block.messages || { lost: [], refused: [], runs: [] };
          applied += l.runs.filter((r) => r.ending === 0).reduce((n, r) => n + r.count, 0); lost += l.lost.length; refused += l.refused.length;
          for (const q of l.refused) if (!reasons.refused.includes(q.reason)) reasons.refused.push(q.reason);
        }
        for (const [i, n] of senders) await B.call(i, B.pub(i) + '.' + n, 'fate', 0);
        await B.block();
        for (const [i, n] of senders) fates.push(...B.json(B.pub(i) + '.' + n + '/said'));
      }
      o.fates = [[...new Set(fates)]];
      for (const i of [0, 1, 3]) for (const [entry, y] of direct) await B.call(i, name, entry, y);
      reasons.direct = ends(await B.block()).map((r) => r !== 0);
      o.reasons = reasons; o.messages = { sent: values.length * (senders.length + 1), applied, lost, refused };
      o.same = some.map((p, i) => J(B.pairs(p)) === was[i]);
      // the control: the true copy's blow of the same unit is felt
      await B.ask(A, 'order', { units: ids(g, A), order: attack(us[0], V) });
      for (let k = 0; k < 6; k++) { await B.block(); await B.turns([A]); }
      await B.block();
      o.control = J(B.pairs(V)) !== was[0] && B.tick(V) === input.tick;
      return { ...o, ...ended(B) };
     };
     return { named: await forgeries({}), open: await forgeries({ inbox: P.OPEN_INBOX }) };
    },

    async siege() {
      const { V } = SIEGE, n = 12, o = {};
      // 600 walls, the game's most (blockchain/game/README.md's own worst case); and with them 37 stations, beds, wells and crates: the largest land
      const parts = Array.from({ length: 600 }, (_, k) => ['p' + (1000000 + k), 240000 + ((k % 25) - 12) * 9300, 240000 + (Math.floor(k / 25) - 12) * 9300, 6000, 6000, 0, 20000, (k * 37000) % 360000, 1234567, 1234567, k % 9 === 0]);
      const stations = Array.from({ length: 37 }, (_, i) => ['s' + (90000 + i), i < 26 ? 'bed' : i < 30 ? 'campfire' : i < 33 ? 'well' : 'crate', 140000 + (i % 10) * 20000, 140000 + Math.floor(i / 10) * 50000, 0, 60000]);
      const junk = Array(SIEGE.junk).fill(1), long = Array(SIEGE.long).fill(1), SPAM = { source: 'entry fn go(x) { let out = []; for i in range(0, x.n) { push(out, send(x.to, x.v, null)); } return out; }\nfn main(x) { return 0; }\n', reach: {} };
      const strangers = Array.from({ length: SIEGE.strangers }, (_, i) => 25 + i), spam = Array.from({ length: SIEGE.programs }, (_, i) => 25 + SIEGE.strangers + i);
      for (const [name, st] of [['walls', []], ['largest', stations]]) {
        const input = scene({ n, V, some: null, parts, stations: st, at: (p, i) => (p === V ? null : [10000 + ((p * 37 + i * 13) % 220) * 1000, 10000 + ((p * 53 + i * 29) % 220) * 1000]), weapon: () => 2 });
        const B = await chainOf('siege ' + name, input, 25 + strangers.length + spam.length, async (C) => {
          for (const i of spam) await C.order(C.p(i), m.links.mine6('spam', SPAM));
          if (ends(await C.block()).some((r) => r !== 0)) throw new Error('a program was not installed');
        }), g = B.reader, at = B.name(V), theirs = ids(g, V), land = g.own(V, 'land'), c = counter(g);
        // calls: how the programs' calls ended (0: the messages were sent); mail: messages to V applied or lost, block by block; own: blocks in which a turn
        // of V's participant ended well; strangers: their orders to V in the blocks
        // waits: of the messages to V that wait after each block, [those of lands, those of anybody else]; turned: the programs' messages refused, by reason;
        // refused: those of lands
        const s = { ticks: [], calls: {}, mail: [], waits: [], turned: {}, refused: 0, lost: 0, own: [], strangers: 0, sizes: { nodes: land.nodes, parts: land.parts, stations: land.stations, units: theirs.length, water: land.water.length } };
        const hp = () => g.own(V, 'units').reduce((k, u) => k + dbl(u.hp), 0), health = hp();
        for (const p of B.plots) if (p !== V) await B.ask(p, 'order', { units: ids(g, p), order: p % 6 === 1 ? { type: 'raid', plotId: V } : p % 3 ? attack(parts[(p * 41) % 600][0], V, 'part') : attack(theirs[p % n], V) });
        for (let k = 0; k < SIEGE.blocks; k++) {
          const t = B.tick(V);
          for (const i of strangers) await B.ask(V, 'turn', junk, i);
          for (const i of spam) await B.call(i, B.pub(i) + '.spam', 'go', { n: SIEGE.each, to: at, v: long });
          await B.turns();
          const b = await B.block(), l = b.block.messages || { lost: [], refused: [], runs: [] };
          c.step(b.height);
          s.ticks.push(B.tick(V) - t);
          for (const i of spam) for (const [, r] of answers(b, B.pub(i), B.pub(i) + '.spam')) s.calls[r] = (s.calls[r] || 0) + 1;
          s.mail.push(l.runs.filter((r) => r.to === at).reduce((q, r) => q + r.count, 0));
          const wait = (await B.a.messages(at)).first, ours = wait.filter((q) => q.from.startsWith(PREFIX)).length;
          s.waits.push([ours, wait.length - ours]);
          for (const q of l.refused) if (q.to === at) { if (q.from.startsWith(PREFIX)) s.refused++; else s.turned[q.reason] = (s.turned[q.reason] || 0) + 1; }
          s.lost += l.lost.filter((r) => r.to === at && !r.from.startsWith(PREFIX)).length;
          if (answers(b, B.pub(B.of(V)), at).some(([e, r]) => e === 'turn' && r === 0)) s.own.push(k);
          for (const i of strangers) s.strangers += answers(b, B.pub(i), at).length;
        }
        o[name] = { ...s, places: L.LAND_INBOX.queue, hurt: Math.round(health - hp()), goods: c.result(), ...ended(B) };
      }
      const few = PEACE.programs + PEACE.strangers, spammers = Array.from({ length: PEACE.programs }, (_, i) => 2 + i), askers = Array.from({ length: PEACE.strangers }, (_, i) => 2 + PEACE.programs + i);
      const B = await chainOf('siege peace', scene({ n, V: PEACE.V, some: [PEACE.V], at: () => null, weapon: () => 0 }), 2 + few, async (C) => { for (const i of spammers) await C.order(C.p(i), m.links.mine6('spam', SPAM)); if (ends(await C.block()).some((r) => r !== 0)) throw new Error('a program was not installed'); });
      const g = B.reader, at = B.name(PEACE.V), nodes = Object.entries(g.own(PEACE.V, 'nodes')).filter(([, k]) => k.own && ['tree', 'rock', 'bush', 'reeds'].includes(k.kind)).map(([id]) => id), s = { ticks: [], calls: {}, burnt: [], turned: {}, own: 0, strangers: 0 };
      for (let k = 0; k < PEACE.blocks; k++) {
        const t = B.tick(PEACE.V), idle = g.own(PEACE.V, 'units').filter((u) => u.order.type === 'idle').map((u) => u.id);
        for (const i of askers) await B.ask(PEACE.V, 'turn', junk, i);
        for (const i of spammers) await B.call(i, B.pub(i) + '.spam', 'go', { n: SIEGE.each, to: at, v: long });
        await B.ask(PEACE.V, 'turn', {});
        if (idle.length && k % 4 === 0) await B.ask(PEACE.V, 'order', { units: idle, order: { type: 'gather', nodeId: nodes[k % nodes.length] } });
        const b = await B.block();
        s.ticks.push(B.tick(PEACE.V) - t);
        for (const i of spammers) for (const [, r] of answers(b, B.pub(i), B.pub(i) + '.spam')) s.calls[r] = (s.calls[r] || 0) + 1;
        // burnt: messages to the land lost, applied or waiting after the block, of anybody
        const l = b.block.messages || { lost: [], refused: [], runs: [] };
        s.burnt.push(l.lost.filter((r) => r.to === at).length + l.runs.filter((r) => r.to === at).reduce((q, r) => q + r.count, 0) + (await B.a.messages(at)).count);
        for (const q of l.refused) if (q.to === at) s.turned[q.reason] = (s.turned[q.reason] || 0) + 1;
        if (answers(b, B.pub(B.of(PEACE.V)), at).some(([e, r]) => e === 'turn' && r === 0)) s.own++;
        for (const i of askers) s.strangers += answers(b, B.pub(i), at).length;
      }
      o.peace = { ...s, places: L.LAND_INBOX.queue, ...ended(B) };
      return o;
    },

    async vote() {
      // the new text also writes the block it first ran in
      const at = "  let own = only(\"turn\");\n  let me = key(\"\");\n", NEXT = texts.land.replace(at, () => at + '  if not exists(join([me, "mark"], "")) { write(join([me, "mark"], ""), height()); }\n');
      if (NEXT === texts.land) throw new Error('land.era has changed: the vote part finds no place for its mark');
      const some = VOTE.lands, V = some[0], input = scene({ n: 12, V, some, at: (p, i) => (p === V ? null : [10000 + ((p * 37 + i * 13) % 220) * 1000, 10000 + ((p * 53 + i * 29) % 220) * 1000]), weapon: () => 2 });
      const B = await chainOf('vote', input, 5), g = B.reader, box = new Box(texts);
      good('the box', box.setup(input, { ticks: TURN }));
      box.begunAt(B.a.head.height);
      const l = blows(box), c = counter(g), o = { inForce: null, onWay: null, differs: [], refused: 0 };
      await B.order(B.p(4), P.newLand(NEXT));
      for (let n = 1; n <= VOTE.blocks; n++) {
        if (n === VOTE.ballots) for (let i = 0; i < 5; i++) await B.order(B.p(i), m.rules.yes(1));
        const way = { blows: box.waiting.flatMap((q) => JSON.parse(q.value)).filter((e) => e[0] < 3).length, asks: box.waiting.flatMap((q) => JSON.parse(q.value)).filter((e) => e[0] >= 3).length };
        way.granted = some.flatMap((p) => some.flatMap((q) => (box.own(p, 'owed/' + q) || []).filter((z) => z[0] > ((box.own(q, 'got') || {})[p] || 0)))).length;
        l.block();
        // 7 raids, 8 and 11 strike, 6 strikes back; the order is taken a block later
        for (const [p, q] of [[some[1], V], [some[2], V], [some[3], V], [V, some[1]]]) if (n % 3 === 1 && ids(box, p).length && ids(box, q).length) {
          const y = p === some[1] ? { units: ids(box, p), order: { type: 'raid', plotId: V } } : { units: ids(box, p).slice(0, 4), order: attack(ids(box, q)[n % ids(box, q).length], q) };
          await B.ask(p, 'order', y);
          good('an order', box.call(box.name(p), 'order', y, box.owners.get(p)));
        }
        await B.turns();
        const b = await B.block();
        o.refused += ends(b).filter((r) => r !== 0).length;
        if (o.inForce === null && (await B.a.versions(B.name(V))).findIndex((v) => v.state === 'in force') === 1) { o.inForce = b.height; o.onWay = way; box.replace(NEXT); }
        l.turns(some.map((p) => good('a turn', box.turn(p))));
        c.step(b.height);
        for (const p of some) if (P.settled(B.pairs(p)) !== P.settled(box.pairs(p))) o.differs.push([b.height, p]);
      }
      // what is still on its way arrives
      for (let k = 0; k < 2; k++) l.block();
      o.marks = some.map((p) => g.own(p, 'mark'));
      return { ...o, last: B.a.head.height, blows: l.result(), goods: c.result(), ...ended(B) };
    },
  };

  for (const p of parts) {
    const t0 = performance.now(), had = foreign.length;
    try { out[p] = await run[p](); out[p].foreign = foreign.slice(had, had + 8); } catch (e) { out.errors[p] = String((e && e.stack) || e).split('\n').slice(0, 4).join(' | '); }
    out.ms[p] = Math.round(performance.now() - t0);
  }
  return out;
}

/** Numbers from 0 below n, the same for the same seed (mulberry32). */
function dice(seed) {
  let a = seed >>> 0;
  return (n) => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };
}
/** JSON with the names of every record in order (lib/check.mjs `stable`, which a browser does not have). */
function stable(v) {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => J(k) + ':' + stable(v[k])).join(',') + '}';
  return J(v);
}
