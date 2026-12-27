// Who writes the blocks (delivery "chain-keepers", blockchain/CONTRACT.md row 12c2: blockchain/src/keepers.js, branches.js, past.js, shelf.js, keeper.js, chain version 9), run the same way in Node and in a browser's
// worker (chain-keepers.mjs). This module imports nothing: it is given the modules. What it finds is judged in chain-keepers-checks.mjs.
//
//   keepersProbe(m, x, parts) -> {ms, digest, <part>: found}   m: {bench, canon, chain, crypto, genesis, lands, liars, shelf, sim, Node, MemoryStorage}; x: chain-keepers-input.mjs keepersInputs()
//
// Simulated time (blockchain/test/keepers-sim.js): lands with a keeper each, a network that delays, a shelf that keeps the last copy, a clock that moves when told; at every second its guard looks at
// what must hold (one chain within two minutes, 240 blocks lost at most, 120 above the last copy read, never stopped). The cheap World (a register of lands) but in `world`.
//   turns    six lands; the writer closes its page in the middle of its term and opens it again
//   cut      two lands and four apart for five minutes, three and three for four, the shelf there for one side; healed
//   secret   lands of one hand live among the others, leave the marks they hear out of their blocks, and build a branch in secret with copies of all orders: CASES
//   away     four lands: one away for ten minutes, one for 62, then somebody who knows only the genesis
//   alone    two lands that played at different times, never together (ALONE); all who hold a land away and somebody without one; somebody who comes in while the founder, alone for over an hour, writes
//   parted   two and three lands apart for longer than a branch goes back, the shelf there for the two, and two newcomers claim on their side; the relay away for all for five minutes; nothing kept yet: who knows only the genesis waits until its author begins
//   shelf    copies a key without a land puts, one each time there can be, while two of three lands live and the third opens its page; then nobody is there but that key; the shelf emptied
//   paused   everybody away for ten minutes and back, and at once PILE copies of a key without a land one on the other; a writer without a land who marks nothing and puts no copy; a founder whose shelf goes away just after it began, its page opened again; a page stopped while it takes the last copy
//   lies     a land that sends blocks out of turn, blocks of the future and forged marks, to lands that live
//   signed   no keeper, real Ed25519 keys: the same lies given to a node, which answers why; the records of the turns out of programs' reach
//   world    the genesis of a World with the real programs: its founder writes until lands are claimed, then the lands do
export const PARTS = ['turns', 'cut', 'secret', 'away', 'alone', 'parted', 'shelf', 'paused', 'lies', 'signed', 'world'];
export const MIN = 60000;
/** Where the two sides of each cut are, for how long, and which of them reaches the shelf meanwhile. */
export const CUTS = [{ ms: 5 * MIN, reach: 0, sides: [[0, 1], [2, 3, 4, 5]] }, { ms: 4 * MIN, reach: 1, sides: [[0, 1, 2], [3, 4, 5]] }];
/** n honest lands and k that lie (s: of the seed); the branch begins with a term of theirs and is shown ms later; slow: they write a block in 2.75 s, the slowest nobody takes over from (this ms and seed: among the worst of 154 tried). */
export const CASES = [{ k: 1, ms: 45000, n: 4, s: 5 }, { k: 3, ms: 45000, n: 4, s: 12 }, { k: 3, ms: 26000, n: 4, s: 9 }, { k: 3, ms: 78000, n: 4, s: 12, slow: true }];
export const AWAY = [10, 62];           // minutes
export const ALONE = [25, 3];           // minutes one played, then the other
export const PARTED = 25;               // minutes of the cut
export const FALSE = 240;               // seconds in which a false copy is put each time there can be one
export const PILE = 6;                  // copies one on the other, 60 blocks each, in the second they are put
export const LIES = 40;                 // seconds in which the land that lies sends one of each a second
export const PLAYERS = 4;               // of the World of the real lands
const claim = { entry: 'claim', input: '0', kind: 'call', program: 'chain.register' };

export async function keepersProbe(m, x, parts = PARTS) {
  const { bench, chain, liars, shelf, sim, Node, MemoryStorage } = m, out = { digest: {}, ms: {} };
  const rowOf = (b) => ({ at: b.at, by: b.author, hash: chain.blockHash(b), height: b.height, marks: (b.marks ?? []).map((k) => k.land), orders: b.orders.map((o) => [o.signer, chain.orderHash(o), o.program, o.entry]), prev: b.prev });
  const rows = async (S, y) => (await S.blocks(y)).map(rowOf);
  const second = (S) => Math.floor((S.now - S.W.genesis.t0) / 1000);
  /** A simulation that notes what every land is told, also by pages that closed: [land, ms, type, text, blocks, seconds]. */
  async function begin(n, { lands = n, ms = 0, ...opts }) {
    const S = new sim.Sim({ guard: true, ...opts }), hear = S.hearTell.bind(S); S.events = [];
    S.hearTell = (y, e) => { S.events.push([y.i, S.now - bench.T0, e.type, e.text, e.blocks ?? null, e.seconds ?? null]); hear(y, e); };
    await S.found(lands); for (let i = 0; i < n; i++) await S.join(i);
    await S.run(ms); return S;
  }
  /** The end of a simulation: all quiet, one chain. The faults the simulation itself finds, and what the checks work out again. */
  async function end(S, most) {
    const { faults, took } = await sim.settled(S, most), y = [...S.live.values()].find((l) => l.node.held.from <= 1) ?? [...S.live.values()][0], low = Math.min(...S.heads().map((h) => h.height));
    return {
      blocks: y.node.held.from <= 1 ? await rows(S, y) : null, counted: y.node.held.from <= 1 ? S.W.people.map((p) => Number(y.node.read('chain.register/n/' + p.pub) ?? 0)) : null, events: S.events, faults, genesis: S.W.gh, line: S.shelf.line.map((c) => [c.height, c.hash, c.marked]),
      heads: S.heads().map((h) => [h.height, h.hash]), holders: y.node.last.holders, live: [...S.live.keys()], low: [...S.live.values()].map((l) => l.node.hashAt(low)),
      orders: [...S.given].map(([hash, o]) => ({ by: o.by, hash, told: o.told, when: o.when })), people: S.W.people.map((p) => p.pub), took, until: S.now - bench.T0, worst: S.guard.worst,
    };
  }

  const all = {
    async turns() {
      const S = await begin(6, { ms: 4 * MIN + 15000, seed: 'verify turns' }), node = S.live.get(0).node, who = S.index(node.last.author), left = { height: node.head.height, who };
      const kept = S.leave(who).storage; await S.run(MIN); await S.join(who, { storage: kept }); await S.run(MIN);
      return { left, ...await end(S) };
    },
    async cut() {
      const got = [];
      for (const { ms, reach, sides } of CUTS) {
        const S = await begin(sides.flat().length, { every: 7000, ms: 130000, seed: 'verify cut ' + ms }); S.cut(sides); S.shelf.away = new Set(sides[1 - reach]); await S.run(ms);
        const list = sides.map((g) => g.map((i) => S.live.get(i))), ends = list.map((g) => [g[0].node.head.height, g[0].node.head.hash]), whole = list.map((g) => S.one(g)), healed = S.now - bench.T0; S.heal(); S.shelf.away = new Set();
        const e = await end(S, 120000), last = S.live.get(0).node; got.push({ ends, healed, kept: ends.map(([h, x2]) => last.hashAt(h) === x2), moved: list.map((g) => g.map((l) => l.keeper.stats.moved)), whole, ...e });
      }
      return got;
    },
    async secret() {
      const got = [];
      for (const { k, ms, n, s, slow = false } of CASES) {
        const who = Array.from({ length: k }, (_, i) => n + i), S = await begin(n + k, { guard: false, seed: ['verify secret', n, k, s].join(' ') });
        for (const i of who) {
          const { node } = S.live.get(i); node.hear = async () => ({ ok: true }); let t = 0;
          if (slow) node.author = async (o) => { if (S.now - t < 2750) return { ok: false }; const r = await Node.prototype.author.call(node, o); if (r.ok) t = S.now; return r; };
        }
        const G = await liars.Gang.make(S, who); await S.run(100000);
        const a = S.live.get(0).node, begins = () => who.includes(S.index(a.last.turns.by)) && a.last.turns.first === a.head.height;
        for (let i = 0; !begins(); i++) { if (i > 6000) throw new Error('those who lie never write'); await S.run(250); }
        const since = S.now - bench.T0, fork = a.head.height; G.part(); await S.run(ms); await G.build(second(S) + 55);
        // what is shown, and how often an honest land asks for it
        const honest = [...S.live.values()].filter((l) => !who.includes(l.i)), was = honest.map((l) => [l.node.head.height, l.node.head.hash]), theirs = []; let asked = 0;
        for (let h = G.fork + 1; h <= G.node.head.height; h++) theirs.push(rowOf(m.canon.parseCanon(await G.node.block(h))));
        const answer = G.answer.bind(G); G.answer = (i, from, q) => { if (!who.includes(S.index(from))) asked++; return answer(i, from, q); };
        await G.show(); await S.run(3000); await G.tell(); await S.run(20000);
        const kept = honest.map((l, i) => l.node.hashAt(was[i][0]) === was[i][1]);
        for (const i of who) S.live.delete(i);
        const undone = liars.undone(S, since); S.liars.clear();
        got.push({ asked, fork, k, kept, ms, slow, theirs, undone, was, ...await end(S) });
      }
      return got;
    },
    async away() {
      const S = await begin(4, { every: 9000, ms: 100000, seed: 'verify away' }), back = [];
      const same = async (y) => { const o = S.live.get(0); for (let t = 0; t < 40 && y.node.head.hash !== o.node.head.hash; t++) await S.run(100); return y.node.head.hash === o.node.head.hash && y.node.snapshotText() === o.node.snapshotText(); };
      for (const min of AWAY) {
        const l = S.leave(2), was = l.node.head.height; await S.run(min * MIN); const there = S.live.get(0).node.head.height, at = S.now - bench.T0, y = await S.join(2, { storage: l.storage }); await S.run(MIN);
        back.push({ at, from: y.node.held.from, min, missed: y.tells.filter((e) => e.type === 'missed').map((e) => e.vouched), one: S.one(), same: await same(y), there, was });
      }
      const at = S.now - bench.T0, n = await S.join(9, { fresh: true, who: S.W.founder }); await S.run(45000);
      const r = await n.keeper.order({ entry: 'note', input: '1', kind: 'call', program: 'chain.register' }); await S.run(6000);
      const fresh = { at, from: n.node.held.from, missed: n.tells.filter((e) => e.type === 'missed').map((e) => e.vouched), note: S.live.get(0).node.read('chain.register/note/' + n.pub) ?? null, one: S.one(), order: r.ok, same: await same(n) };
      return { back, fresh, ...await end(S) };
    },
    async alone() {
      const lands = [];
      for (const [long, short] of [[0, 1], [1, 0]]) {
        const S = await begin(2, { every: 10000, ms: 100000, seed: 'verify alone ' + long }), kept = [0, 1].map((i) => S.leave(i).storage);
        await S.join(long, { storage: kept[long] }); await S.run(ALONE[0] * MIN); const head = [S.live.get(long).node.head.height, S.live.get(long).node.head.hash]; kept[long] = S.leave(long).storage; const copy = S.shelf.line[0];
        await S.join(short, { storage: kept[short] }); await S.run(ALONE[1] * MIN); const y = await S.join(long, { storage: kept[long] }), was = S.now - bench.T0, there = S.live.get(short).node, e = await end(S, 100000);
        lands.push({ copy: [copy.height, copy.hash], head, holds: there.hashAt(copy.height) === copy.hash, kept: y.node.hashAt(head[0]) === head[1], long, short, told: S.events.filter((v) => v[0] === long && v[1] >= was), ...e });
      }
      const S = await begin(3, { ms: 60000, orders: false, seed: 'verify all away' }), v = await S.join(20, { who: await bench.person(60) }); await S.run(15000);
      const storage = [0, 1, 2].map((i) => S.leave(i).storage)[1], was = v.node.head.height, r = await v.keeper.order(claim); await S.run(2 * MIN); const grew = v.node.head.height - was, y = await S.join(1, { storage }); await S.run(30000);
      const guest = { back: [S.one(), y.keeper.stats.moved], grew, order: r.ok, visitor: v.pub, was, ...await end(S) };
      const F = new sim.Sim({ boot: true, guard: true, orders: false, seed: 'verify founder alone' }); await F.found(0); F.W.first = []; const f = await F.join(9, { who: F.W.founder }); await F.run(66 * MIN);
      const from = f.node.held.from, n = await F.join(20, { fresh: true, who: await bench.person(60) }); await F.run(30000); const came = [F.one(), n.keeper.stats.written, n.tells.filter((e) => e.type === 'missed').length], took = await n.keeper.order(claim); await F.run(MIN);
      return { founder: { came, from, holders: f.node.last.holders, moved: f.keeper.stats.moved, one: F.one(), order: took.ok, visitor: n.pub, wrong: F.wrong }, guest, lands };
    },
    async parted() {
      const told = (y) => y.tells.filter((v) => ['live', 'missed', 'offline', 'waiting'].includes(v.type)).map((v) => [v.type, v.with ?? v.over ?? null, v.text]);
      // two and three; the shelf is there for the two; the newcomers claim five minutes after the network is cut
      const S = await begin(5, { every: 9000, ms: 130000, seed: 'verify parted' }), sides = [[0, 1, 20, 21], [2, 3, 4]]; S.cut(sides); S.shelf.away = new Set(sides[1]); await S.run(5 * MIN);
      for (const i of [20, 21]) { const y = await S.join(i, { fresh: true, who: await bench.person(40 + i) }); await S.run(20000); await y.keeper.order(claim); }
      await S.run((PARTED - 5) * MIN - 40000); const list = sides.map((g) => g.map((i) => S.live.get(i))), ends = list.map((g) => [g[0].node.head.height, g[0].node.head.hash]), whole = list.map((g) => S.one(g)), registers = list.map((g) => g[0].node.last.holders.length), refused = await S.live.get(2).keeper.order(claim); S.heal(); S.shelf.away = new Set();
      const took = await S.until(() => S.one(), 2 * MIN), last = S.live.get(2).node, cut = { ends, kept: ends.map(([h, x2]) => last.hashAt(h) === x2), offline: list.map((g) => g.map((y) => told(y).filter(([t]) => t === 'offline').map((v) => v[1]))), refused: [refused.why, refused.text], registers, took, whole, ...await end(S) };
      // the relay away for all of three lands, each alone, for five minutes
      const R = await begin(3, { every: 9000, ms: 200000, seed: 'verify relay' }), before = R.live.get(0).node.head.height; R.cut([[0], [1], [2]]); R.shelf.away = new Set(['all']); await R.run(5 * MIN); const stopped = R.heads().map((h) => h.height), phases = [...R.live.values()].map((y) => y.keeper.info.phase); R.heal(); R.shelf.away = new Set();
      const again = await R.until(() => R.one() && R.live.get(0).node.head.height > Math.max(...stopped) + 5, 2 * MIN), away = { again, before, phases, stopped, told: [...R.live.values()].map(told), ...await end(R) };
      // nothing is kept yet: only the genesis's author begins
      const Q = new sim.Sim({ boot: true, guard: true, orders: false, seed: 'verify waits' }); await Q.found(0); Q.W.first = []; const n = await Q.join(20, { fresh: true, who: await bench.person(60) }); await Q.run(10 * MIN); const alone = { height: n.node.head.height, order: (await n.keeper.order(claim)).why, told: told(n), written: n.keeper.stats.written };
      await Q.join(9, { who: Q.W.founder }); await Q.run(80000); const took2 = await n.keeper.order(claim); await Q.run(10000); const waits = { alone, claim: took2.ok, holds: Q.live.get(9).node.last.holders.includes(n.pub), line: Q.shelf.line.map((c) => c.height), one: Q.one(), told: told(n), wrong: Q.wrong };
      return { away, cut, waits };
    },
    async shelf() {
      const S = await begin(3, { every: 9000, ms: 70000, seed: 'verify shelf' }), thief = await bench.person(77), lie = () => S.shelf.lies.has(S.shelf.line[0].hash), put = async () => { const c = lie() ? null : await liars.falseCopy(S, [thief], { lands: [thief.pub] }); return c !== null && (await S.shelf.give(c, 'thief')).took; };
      let took = 0, since = null, longest = 0; const was = S.live.get(0).node.head.height, { storage } = S.leave(2);
      for (let k = 0; k < FALSE; k++) { if (!lie()) { if (since !== null) longest = Math.max(longest, (S.now - since) / 1000); since = null; if (await put()) { took++; since = S.now; } } if (k === FALSE - 60) await S.join(2, { storage }); await S.run(1000); }
      await S.run(2 * MIN); const grew = S.live.get(0).node.head.height - was, lives = { grew, last: lie(), longest, missed: [0, 1].map((i) => S.live.get(i).tells.filter((e) => e.type === 'missed').length), one: S.one(), took };
      // nobody is there but that key, for two minutes; then a land opens its page
      const kept = [0, 1, 2].map((i) => S.leave(i).storage); let alone = 0; for (let k = 0; k < 120; k++) { if (await put()) alone++; await S.run(1000); }
      const y = await S.join(0, { storage: kept[0] }); await S.run(20000); const night = { holders: y.node.last.holders, open: S.guard.open, thief: thief.pub, took: alone, told: y.tells.filter((e) => e.type === 'missed').map((e) => [e.gone, e.vouched, e.text]) };
      // everything on it is lost: who lives stops at its next reading, and waits
      const E = await begin(2, { guard: false, ms: 100000, seed: 'verify emptied' }), at = E.live.get(0).node.head.height; E.shelf.empty(); await E.run(5 * MIN);
      return { emptied: { grew: E.live.get(0).node.head.height - at, told: [0, 1].map((i) => E.live.get(i).tells.at(-1).text), line: E.shelf.line.length }, lives, night, wrong: S.wrong };
    },
    async paused() {
      const phases = (y) => y.tells.filter((e) => e.type !== 'order').map((e) => e.type);
      // three lands close their pages at once and open them ten minutes later; the seconds nobody used are there for whoever puts copies
      const S = await begin(3, { every: 9000, ms: 200000, seed: 'verify paused' }), kept = [0, 1, 2].map((i) => S.leave(i).storage); await S.run(10 * MIN); for (const i of [0, 1, 2]) await S.join(i, { storage: kept[i] }); await S.run(28000);
      const thief = await bench.person(77), was = S.live.get(0).node.head, line = S.shelf.line[0].height, said = []; for (let i = 0; i < PILE; i++) { const c = await liars.falseCopy(S, [thief], { early: true, lands: [thief.pub], up: 60 }); said.push((await S.shelf.give(c, 'thief')).why); }
      const highest = S.shelf.line[0].height; let gone = 0; for (; gone < 200 && S.shelf.line.some((e) => S.shelf.lies.has(e.hash)); gone++) await S.run(1000);
      await S.run(MIN); const pile = { gone, highest: highest - line, holds: [...S.live.values()].map((y) => y.node.hashAt(was.height) === was.hash), missed: [...S.live.values()].map((y) => y.tells.filter((e) => e.type === 'missed').length), said, wrong: S.wrong, ...await end(S) };
      // all who hold a land are away; the one who writes marks no block and puts no copy; the other claims after an hour
      const U = await begin(2, { ms: MIN, orders: false, seed: 'verify unmarked' }), give = U.shelf.give.bind(U.shelf); U.shelf.give = (c, by) => (by === 31 ? Promise.resolve(null) : give(c, by)); U.guard = null;
      const quiet = await U.join(31, { who: await bench.person(61) }); quiet.node.mark = async () => null; const y = await U.join(30, { who: await bench.person(60) }); await U.run(20000); for (const i of [0, 1]) U.leave(i);
      const from = y.node.head.height; await U.run(70 * MIN); const grew = y.node.head.height - from, copy = U.shelf.line[0].height, o = await y.keeper.order(claim); await U.run(MIN); const unmarked = { copy, from, grew, holds: y.node.last.holders.includes(y.pub), order: o.ok, one: U.one(), wrote: quiet.keeper.stats.written };
      // the founder has begun, block 60 is not there yet, and the shelf is away for longer than it may write
      const F = new sim.Sim({ boot: true, orders: false, seed: 'verify begun' }); await F.found(0); F.W.first = []; await F.join(9, { who: F.W.founder }); await F.run(30000); F.shelf.away = new Set(['all']); await F.run(150000);
      const { storage } = F.leave(9), stood = (await F.join(9, { storage, who: F.W.founder })).node.head.height; F.shelf.away = new Set(); await F.run(3 * MIN); const f = F.live.get(9), begun = { grew: f.node.head.height - stood, line: F.shelf.line.map((e) => e.height), phase: f.keeper.info.phase, stood };
      // stopped in the middle of taking the last copy; then started again
      const P = await begin(2, { ms: 100000, orders: false, seed: 'verify stopped' }), n = await P.join(20, { fresh: true, start: false, who: await bench.person(60) }), take = n.node.takeCopy.bind(n.node); let stopped = null; P.watch = (a, to, kind) => !(to === 20 && stopped === null && (kind === 'block' || kind === 'page')); // (nobody gives it the blocks)
      n.node.takeCopy = (...a) => { const p = take(...a); if (stopped === null) { n.keeper.stop(); stopped = n.tells.length; } return p; };
      n.keeper.start(); await P.run(30000); const still = [n.keeper.info.phase, n.tells.length - stopped]; n.keeper.start(); await P.run(30000);
      return { begun, pile, stop: { again: n.keeper.info.phase, one: P.one(), still, took: stopped !== null, told: phases(n) }, unmarked };
    },
    async lies() {
      const S = await begin(4, { lands: 5, seed: 'verify lies' }), G = await liars.Gang.make(S, [4], { alive: true }); await S.run(100000);
      const me = S.W.pub(4), lied = [], low = () => Math.min(...S.heads().map((h) => h.height)), was = low(), since = S.now - bench.T0, forged = 'a'.repeat(128); let early = 0, marks = 0;
      const send = (w) => { lied.push(w.line.hash); S.send(4, null, liars.say('block', w.line, w.text)); };
      for (let k = 0; k < LIES; k++) {
        const a = S.live.get(0).node, wait = G.node.waitOf(me), h = 30 * Math.floor(a.head.height / 30);
        // out of its turn: at the second after the last block's where its place asks for more
        if (wait !== null && wait > 1 && k % 3 === 0) { send(await liars.earlyBlock(G, S.W.people[4])); early++; }
        send(await liars.wrongBlock(G, 0, { at: second(S) + 300 }));
        for (const mark of [{ hash: a.hashAt(h), height: h, land: me, sig: forged }, { hash: a.hashAt(h), height: h, land: S.W.pub(1), sig: forged }, { hash: '1'.repeat(64), height: h, land: me, sig: forged }]) { S.send(4, null, liars.say('mark', mark)); marks++; }
        await S.run(1000);
      }
      const grew = low() - was, moved = S.events.filter((e) => e[2] === 'branch' && e[1] >= since).length, refused = [...S.live.values()].map((l) => Object.keys(l.keeper.stats.refused).sort()); S.liars.clear();
      return { early, grew, liar: me, lied, marks, moved, refused, since: was, ...await end(S) };
    },
    async signed() {
      const W = await bench.Lands9.make(4, { crypto: m.crypto.ed25519 }); let clock = 1e15; const got = {};
      const watch = await W.join(0, { clock: () => clock }), storage = new MemoryStorage(), saved = await W.join(1, { storage });
      const next = async () => { await W.add(W.nodes[0].head.height % 4); const r = await W.write(W.next()); for (const n of [watch, saved]) { const t = await n.receive(r.text); if (!t.ok) throw new Error('a block refused: ' + t.why); } return r; };
      while (W.nodes[0].head.height < 30) await next();
      const n = W.nodes[0], h = n.head.hash, last = n.last, w = W.next(), other = (w + 1) % 4, why = async (node, text) => { const was = node.head.hash, r = await node.receive(text); return [r.ok ? 'taken' : r.why, node.head.hash === was]; };
      const good = await W.nodes[w].author(), block = JSON.parse(good.text), by = W.people[other], first = (x2, i) => bench.forged(good.text, () => x2, i);
      got.waits = W.people.map((p) => n.waitOf(p.pub)); got.writer = w;
      // the same block signed by a land whose turn it is not, at the second its place asks for less one
      got.turn = await why(W.nodes[other], await first({ at: last.at + n.waitOf(by.pub) - 1 }, by));
      got.stranger = await why(W.nodes[other], await first({}, W.founder));
      got.second = await why(W.nodes[other], await first({ at: last.at }, W.people[w]));
      got.unsigned = await why(W.nodes[other], await bench.forged(good.text, () => ({ sig: block.sig.replace(/^../, (c) => (c === '00' ? '11' : '00')) })));
      // of the future: refused at 61 s ahead, taken by the same node when its clock has moved
      clock = bench.T0 + (block.at - 61) * 1000; got.future = await why(watch, good.text); clock += 1000; got.later = await why(watch, good.text); clock = 1e15;
      const mark = async (i, height, x2) => { const k = await bench.markOf(W.people[i], W.gh, height, x2); return { land: k.land, sig: k.sig }; }, real = await mark(0, 30, h);
      const lists = { another: [await mark(0, 30, '2'.repeat(64))], forged: [{ land: real.land, sig: 'a'.repeat(128) }], height: [await mark(0, 60, h)], 'no land': [await bench.markOf(W.founder, W.gh, 30, h)].map(({ land, sig }) => ({ land, sig })), 'of another': [{ land: W.pub(1), sig: real.sig }] };
      got.marks = {}; for (const [k, list] of Object.entries(lists)) got.marks[k] = await why(W.nodes[other], await first({ marks: list }, W.people[w]));
      got.good = await why(W.nodes[other], good.text); for (const y of [...W.nodes, saved]) if (y.head.height === 30) await y.receive(good.text);
      for (let i = 0; i < 3; i++) for (const y of W.nodes) { const r = await y.hear(await bench.markOf(W.people[i], W.gh, 30, h)); if (!r.ok && y.markNews(await bench.markOf(W.people[i], W.gh, 30, h)) !== 'known') throw new Error('a good mark refused'); }
      const carried = JSON.parse((await next()).text); got.carried = [carried.height, (carried.marks ?? []).map((k) => W.index(k.land)).sort()];
      while (n.head.height < 130) await next();
      const again = await Node.load({ crypto: m.crypto.ed25519, genesis: W.genesis, signer: W.people[1], storage });
      got.opened = [again.head.hash === n.head.hash, again.snapshotText() === n.snapshotText()]; got.heads = [...W.nodes, watch, saved].map((y) => y.head.hash);
      // what the shelf makes of a copy of height 60 with real signatures, after one of the genesis's author's
      const on = { chain: W.gh, crypto: m.crypto.ed25519, params: chain.chainParams(W.genesis) }, copy = async (height) => { const k = await n.copy(height); return { ...k, marks: [await mark(0, height, n.hashAt(height)), await mark(1, height, n.hashAt(height))].sort((p, q) => (p.land < q.land ? -1 : 1)) }; }, one = await copy(60), two = await copy(120), at = n.last.at;
      const give = async (now, c, s = at) => { const g = await shelf.shelfTakes(now, c, s, on); return [g.took, g.why, g.shelf.line.map((e) => [e.height, e.marked.length])]; };
      const { shelf: S1 } = await shelf.shelfTakes({ copy: null, line: [{ at: 0, hash: W.gh, height: 0, holders: W.people.map((p) => p.pub).sort(), marked: [], taken: 0 }], number: 0 }, one, at, on), { shelf: S2 } = await shelf.shelfTakes(S1, two, at, on), strange = async (height) => { const { land, sig } = await bench.markOf(W.founder, W.gh, height, n.hashAt(height)); return { land, sig }; };
      got.shelf = { again: await give(S1, one), byWriter: await give(S1, { ...two, marks: [] }), stranger: await give(S2, { ...two, marks: [await strange(120)], state: null }), taken: S2.line.map((e) => e.taken), wrote: [60, 120].map((h2) => two.block !== null && W.people.findIndex((p) => p.pub === JSON.parse(h2 === 60 ? one.block : two.block).author)), empty: await give(shelf.EMPTY, one), first: S1.line.map((e) => [e.height, e.marked.length]), follows: await give(S1, two), future: await give(S1, two, 90), nothing: await give(S1, null), state: await give(S1, { ...two, state: two.state.replace('"1"', '"2"') }), unmarked: await give(S1, { ...two, marks: two.marks.map((k) => ({ ...k, sig: 'a'.repeat(128) })) }), unsigned: await give(S1, { ...two, block: two.block.replace(/"sig":"../, (c) => c.slice(0, -2) + (c.endsWith('00') ? '11' : '00')) }) };
      // the records of the chain are out of reach, and an earlier version has none of this
      const refuses = (fn) => { try { fn(); return false; } catch { return true; } }, seed = W.genesis.seeds[0];
      got.reach = [{ read: ['~keep/*'], write: ['{self}/*'] }, { read: [], write: ['~keep/now'] }].map((reach) => refuses(() => bench.registerGenesis(W.founder.pub, { seeds: [{ ...seed, reach }] })));
      got.old = [2, 3, 4, 5, 6, 7, 8].map((v) => refuses(() => chain.makeGenesis('x', W.founder.pub, [], { chain: v, charter: 'c', day: 2, keepers: 'a/', t0: 5 })));
      const eight = await Node.create({ crypto: m.crypto.ed25519, genesis: chain.makeGenesis('x', W.founder.pub, [], { chain: 8, charter: 'c', day: 2 }), signer: W.founder }), b8 = JSON.parse((await eight.author()).text); got.eight = ['at', 'marks'].filter((k) => k in b8);
      return got;
    },
    async world() {
      const people = await Promise.all(Array.from({ length: PLAYERS }, (_, i) => bench.person(i))), founder = await bench.person('founder'), { KEEPERS_AT, worldGenesis } = m.genesis, { CLAIMS, LAND, LandsReader } = m.lands;
      const genesis = worldGenesis({ charter: x.charter, founder: founder.pub, lands: x.lands, num: x.num, seed: x.seed, t0: bench.T0, texts: x.texts }), S = new sim.Sim({ boot: true, guard: true, orders: false, seed: 'verify world' });
      S.begin({ first: [], founder, genesis, gh: chain.genesisHash(genesis), index: (pub) => people.findIndex((p) => p.pub === pub), people, pub: (i) => people[i].pub });
      await S.join(9, { who: founder }); await S.run(14000);
      const f = S.live.get(9).node, made = { height: f.head.height, keys: JSON.parse(f.snapshotText()).pairs.filter(([k]) => /^chain\.(claims|terrain|wild|world)\//.test(k)) };
      for (let i = 0; i < PLAYERS; i++) await S.join(i, { fresh: true });
      await S.run(60000); // (nothing is kept before the founder's block 60)
      const tried = new Map(), given = [], refused = [], call = (program, entry, input) => ({ entry, input: JSON.stringify(input), kind: 'call', program });
      const asked = async (y, fields) => { const p = y.keeper.order(fields); await y.keeper.idle(); const r = await p; if (r.ok) given.push([y.i, r.hash, fields.entry]); else refused.push([y.i, fields.entry, r.why]); };
      // what a player's AI does: a claim until it holds a land, then its turn of play each second
      const play = async (seconds) => { for (let s = 0; s < seconds; s++) {
        for (const y of S.live.values()) {
          if (y.i >= PLAYERS || y.keeper.info.waiting > 3) continue;
          if (y.node.read(KEEPERS_AT + y.pub) === undefined) { if (S.now > (tried.get(y.i) ?? 0) + 7000) { tried.set(y.i, S.now + 700 * y.i); await asked(y, call(CLAIMS, 'claim', { name: 'N' + y.i })); } } else await asked(y, call(LAND + '.' + y.pub, 'turn', {}));
        }
        await S.run(1000);
      } };
      await play(80);
      // two and two apart for a while, the founder with the first
      S.cut([[0, 1, 9], [2, 3]]); await play(20); const apart = !S.one(); S.heal(); await play(80); await S.run(8000);
      const y = S.live.get(0), blocks = await S.blocks(y), low = Math.min(...S.heads().map((h) => h.height)), at = new LandsReader(null, (k) => f.read(k), new Map()).known();
      // run again from the genesis alone, by a node that never met them: who held a land after each block
      const n = await Node.create({ crypto: bench.quickCrypto, genesis }), holders = [[0, []]], bad = []; const failed = [];
      for (const b of blocks) { const r = await n.receive(m.canon.canon(b)); if (!r.ok) { bad.push([b.height, r.why]); break; } if (n.last.holders.join() !== holders.at(-1)[1].join()) holders.push([b.height, [...n.last.holders]]); b.receipts.forEach((c, i) => { if (c.ok === false) failed.push([b.height, b.orders[i].entry]); }); }
      return {
        apart, bad, begun: [...at.owners.keys()].filter((p) => at.begun(p)).length, blocks: blocks.map(rowOf), failed, given, heads: S.heads().map((h) => [h.height, h.hash]), held: people.map((p) => at.read(KEEPERS_AT + p.pub)), holders, low: [...S.live.values()].map((l) => l.node.hashAt(low)), made,
        moved: [...S.live.values()].map((l) => l.keeper.stats.moved), people: people.map((p) => p.pub), founder: founder.pub, refused, replay: [n.head.hash === y.node.head.hash, n.snapshotText() === y.node.snapshotText()], ticks: people.map((p) => at.read(LAND + '.' + p.pub + '/turn')), wrong: S.wrong, told: [...S.live.values()].map((l) => l.tells.map((e) => [e.when, e.type, e.text, e.hash ?? null, e.what ?? null])), version: genesis.chain,
      };
    },
  };
  for (const part of parts) {
    const t = performance.now(); out[part] = await all[part](); out.ms[part] = Math.round(performance.now() - t);
    out.digest[part] = m.crypto.hash(JSON.stringify(out[part]));
  }
  return out;
}
