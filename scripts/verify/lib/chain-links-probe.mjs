// Live links, the groups they make, a group's budget and slots (delivery "chain-links", blockchain/CONTRACT.md row 9b:
// Era version 6, chain version 6), run the same way in Node and in a browser's worker (chain-links.mjs). This module
// imports nothing: the caller hands it the chain's modules. It judges nothing: it returns what lib/chain-links-checks.mjs
// checks, and everything it returns but `ms` must be equal in every engine.
//
//   await linksProbe(m, parts = PARTS) -> {ms: {part: ms}, <part>: ..., errors: {part: text}}
// m: {box, chain, crypto, canon, limits, Node, MemoryStorage, scenario (test/links-scenario.js), programs
// (test/link-programs.js), apart (test/apart.js), vectors (test/vectors.js), era6 (the vectors of era6.json), files}
//
//   recorded  the recorded scenario; a fresh node replays every block; a late node is loaded from the snapshot of EVERY
//             height and takes the blocks after, among them one with links standing, waiting for room and asked
//   apart     (and apart2: the other seed) a population of 100 programs of this file. They read, scan, call purely, message, ask, close, call along
//             links (two deep), put in slots (failed puts among them) and fold fuel(), height(), sent() and linked() into
//             what they write. Every block: its orders again on two late nodes, those of different groups in other orders; in blocks of calls
//             alone, each group's work alone through test/apart.js; in blocks that also install new versions (whose
//             slots move) and close links by order, each group's orders alone on a real node loaded from the last snapshot
//   control   two linked programs, two orders of one group in both orders: the digest must differ
//   ceilings  a clique, a ring, a random graph and a power law of 40 programs, each with 120,000 units of work a block: the groups found again
//             from the links alone, and what each spent added up from the block's own records
//   stranger  the study's: 16 groups of 8, one more program that asks one member of each of 15; every key of the 105
//             mates against the same chain without the stranger
//   budget    a heavy member by orders, and one by messages, with programs outside that work, link and message in every
//             block; runs larger than a whole budget, alone and in a group
//   slots     8 callers, orders drawn by a seed, against a model that knows only the orders; declarations refused
//   refused   blocks signed by their author with another record of the links or with work past a budget
//   vectors   era6.json
export const PARTS = ['recorded', 'apart', 'apart2', 'control', 'ceilings', 'stranger', 'budget', 'slots', 'refused', 'vectors'];
export const POPULATION = 100, SEEDS = [21, 22], TURNS = 6, MIXED = [4]; // of `apart`: blocks measured; those that also install and unlink
export const GRAPHS = ['clique', 'ring', 'random', 'power law'], NODES = 40;
export const HEAVY = { blocks: 10, orders: 20, fuel: 100000, group: 4, outside: 6, mail: 14, senders: 8 };
export const SLOT_BLOCKS = 8;

const OWN = { write: ['{self}/*'] };

/** One program of the population; `box`: the place of its slots, which a new version moves. */
const cell = (box) => ({
  source: `fn fold(h, v) { return (h * 31 + v) % 1000003; }
fn at(p) { return join([p, "/at"], ""); }
fn have(k, d) { if exists(k) { return read(k); } return d; }
fn sight(p) {
  let s = have(at(p), 3);
  for place in ["/${box}/", "/other/"] { for k in scan(join([p, place], ""), null, 12) { s = fold(s, read(k) + len(k)); } }
  return fold(s, len(linked(p)));
}
view fn seen(names) { let s = fold(sight(self()), height()); for p in names { s = fold(s, sight(p)); } return s; }
fn puts(h, names) {
  for p in names { let r = attempt(join([p, ":put"], ""), {v: h, bad: h % 4 == 0}); if r.ok { h = fold(h, r.value); } else { h = fold(h, r.reason); } h = fold(h, sight(p)); }
  return h;
}
entry fn turn(x) {
  let h = fold(have(at(self()), 1), height());
  write(at(self()), h);
  for p in x.reads { h = fold(h, sight(p)); }
  for p in x.calls { h = fold(h, call(join([p, ":seen"], ""), x.reads)); }
  h = puts(h, x.slots);
  for p in x.asks { h = fold(h, link(p)); }
  for n in x.fates { let f = sent(n); h = fold(fold(h, len(f.state)), f.reason); }
  write(at(self()), h);
  for p in x.along {
    let r = attempt(join([p, ":visit"], ""), {h: h, on: x.along, slots: x.slots});
    if r.ok { h = fold(h, r.value); } else { h = fold(h, r.reason); if r.reason == 219 { h = fold(h, send(p, h, null)); } }
    h = fold(h, sight(p));
  }
  if h % 9 == 0 and len(x.along) > 0 { h = fold(h, unlink(x.along[0])); }
  h = fold(h, fuel() % 1000);
  write(at(self()), h);
  return h;
}
entry fn visit(x) {
  let h = fold(have(at(self()), 1), x.h);
  write(at(self()), h);
  if h % 3 == 0 { h = fold(h, send(caller(), h, null)); }
  h = puts(h, x.slots);
  if h % 5 == 0 { fail("not this one"); }
  for p in x.on { if p != self() and p != caller() { let r = attempt(join([p, ":visit"], ""), {h: h, on: [], slots: []}); if r.ok { h = fold(h, r.value); } } }
  write(at(self()), h);
  return h;
}
entry fn put(x) {
  let k = join([self(), "/${box}/", caller(), "/n"], "");
  let n = fold(have(k, 0), x.v);
  if exists(join([self(), "/taken/", caller()], "")) { n = fold(n, read(join([self(), "/taken/", caller()], ""))); }
  write(k, n);
  if x.bad { fail("undone"); }
  return fold(n, have(at(self()), 9));
}
entry fn take(v) {
  let s = stamp();
  let h = fold(fold(fold(have(at(self()), 1), v), len(s.from) + s.number * 3), s.block);
  let p = join([self(), "/${box}/"], "");
  for k in scan(p, null, 4) { h = fold(h, read(k)); let who = slice(k, len(p), len(k) - 2); write(join([self(), "/taken/", who], ""), h); }
  write(at(self()), h);
  if v % 7 == 0 { fail("not this one"); }
  if v % 5 == 0 { let r = attempt(join([s.from, ":visit"], ""), {h: h, on: [], slots: []}); write(at(self()), fold(h, r.reason)); }
  return 0;
}
entry fn let_in(x) { write(at(self()), fold(have(at(self()), 1), x.size * 100 + x.brings * 10 + x.room)); if x.brings > x.room { return false; } return 16 - (x.size + x.brings) % 4; }
fn main(x) { return 0; }
`,
  reach: { read: ['*'], write: ['{self}/*'] },
  entries: { put: { read: ['*'], write: [`{self}/${box}/{slot}/*`] } },
  inbox: { entry: 'take', fuel: 7000, queue: 6, sender: 3 },
  links: { entry: 'let_in', fuel: 1500 },
});

/** A mate of the stranger's case: it keeps all that calling the others of its group gave it. */
const MATE = {
  source: `fn at(k) { return join([self(), "/", k], ""); }
fn have(k, d) { if exists(k) { return read(k); } return d; }
entry fn friends(l) { write(at("friends"), l); return 0; }
entry fn ask(l) { let out = []; for p in l { push(out, link(p)); } return out; }
entry fn visit(v) { let k = join([self(), "/from/", caller()], ""); let n = have(k, 0) + v; write(k, n); return n * 7; }
entry fn turn(l) {
  let said = have(at("said"), 1);
  for p in l { let r = attempt(join([p, ":visit"], ""), 2); if r.ok { said = (said * 31 + r.value) % 1000003; } else { said = (said * 31 + r.reason) % 1000003; } }
  write(at("said"), said);
  return said;
}
entry fn let_in(x) {
  let l = have(at("friends"), []);
  for f in l { if f == x.from { return true; } }
  return x.size > len(l);
}
fn main(x) { return 0; }
`, reach: OWN, links: { entry: 'let_in', fuel: 3000 },
};

/** It works as much as an order, or a message, says; and calls a mate live. */
const WORKER = {
  source: `fn at(k) { return join([self(), "/", k], ""); }
fn more(k) { let n = 1; if exists(at(k)) { n = read(at(k)) + 1; } write(at(k), n); return n; }
fn spend(most) { let to = fuel() - most; let i = 0; while fuel() > to { i = i + 1; } return i; }
entry fn ask(l) { let out = []; for p in l { push(out, link(p)); } return out; }
entry fn work(x) { spend(x); return more("worked"); }
entry fn visit(x) { return more("visited"); }
entry fn turn(x) { spend(x.work); for p in x.on { call(join([p, ":visit"], ""), 0); } for p in x.to { send(p, 100, null); } return more("worked"); }
entry fn mail(x) { for i in range(0, x.times) { send(x.to, x.work, null); } return 0; }
entry fn take(x) { spend(x); return more("told"); }
entry fn forever(x) { more("never"); while true { } }
entry fn let_in(x) { return true; }
fn main(x) { return 0; }
`, reach: OWN, inbox: { entry: 'take', fuel: 16000, queue: 2000, sender: 100 }, links: { entry: 'let_in', fuel: 1000 },
};

/** A program meant for many: each caller's slot is a list; the office's other entries try to write slots. */
const BOARD = {
  source: `fn slot(who) { return join([self(), "/box/", who, "/list"], ""); }
fn have(k, d) { if exists(k) { return read(k); } return d; }
entry fn put(x) {
  let l = have(slot(x.who), []);
  push(l, x.v);
  write(slot(x.who), l);
  if x.bad { fail("undone"); }
  return len(l);
}
entry fn grab(who) { write(slot(who), ["the board's"]); return 0; }
entry fn count(names) { let n = 0; for who in names { n = n + len(have(slot(who), [])); } write(join([self(), "/count"], ""), n); return n; }
entry fn take(who) { let r = attempt(join([self(), ":grab"], ""), who); write(slot(who), ["the board's"]); return 0; }
fn main(x) { return 0; }
`, reach: OWN, entries: { put: { read: ['{self}/box/{slot}/*'], write: ['{self}/box/{slot}/*'] } }, inbox: { entry: 'take', fuel: 3000, queue: 100, sender: 10 },
};
/** A caller of the board: ops [[what, program, who, value]]; it keeps the reason of each. */
const CALLER = {
  source: `fn why(r) { if r.ok { return 0; } return r.reason; }
entry fn go(ops) {
  let out = [];
  for o in ops {
    if o[0] == "relay" { push(out, why(attempt(join([o[1], ":pass"], ""), {to: o[2], v: o[3]}))); }
    else if o[0] == "send" { send(o[1], o[2], null); push(out, 0); }
    else { push(out, why(attempt(join([o[1], ":put"], ""), {bad: o[0] == "bad", v: o[3], who: o[2]}))); }
  }
  write(join([self(), "/out"], ""), out);
  return 0;
}
entry fn pass(x) { return call(join([x.to, ":put"], ""), {bad: false, v: x.v, who: self()}); }
entry fn ask(l) { let out = []; for p in l { push(out, link(p)); } return out; }
entry fn let_in(x) { return true; }
fn main(x) { return 0; }
`, reach: OWN, links: { entry: 'let_in', fuel: 1000 },
};

const lcg = (seed) => { let s = seed >>> 0; return (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s >>> 8) % n; }; };
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const failing = (B) => B.checks.filter((c) => !c.ok).map((c) => c.what + ': ' + JSON.stringify(c.got));
const J = JSON.stringify;

export async function linksProbe(m, parts = PARTS) {
  const ed = m.crypto.ed25519, P = m.programs, { GROUPS } = m.limits, out = { ms: {}, errors: {} };
  const mailOf = (b) => b.block.messages || { lost: [], refused: [], runs: [] };
  const linksIn = (b) => b.block.links || { answers: [], closed: [], refused: [], stand: [], wait: [] };
  const pairsOf = (node) => JSON.parse(node.snapshotText()).pairs;
  const blocks = async (B, n) => { let b; for (let i = 0; i < n; i++) b = await B.block(); return b; };
  const ok = async (B, what) => { const b = await B.block(); if (b.endings.some((x) => x !== 0)) throw new Error(what + ': an order did not end ok: ' + b.endings.join() + '; ' + b.reasons.join()); return b; };
  /** A node loaded from a snapshot's text that may author the next block. */
  const late = async (B, snapshot) => { const storage = new m.MemoryStorage(); await storage.put('snapshot', snapshot); return m.Node.load({ genesis: B.genesis, crypto: ed, signer: B.keys.author, storage }); };

  /** The groups of `names`, found again here from what each program says of its own links alone: [[name...]...], and what is wrong with the chain's books. */
  const groupsBy = async (node, names) => {
    const said = new Map(), wrong = [], seen = new Set(), groups = [];
    for (const n of names) said.set(n, await node.links(n));
    for (const n of names) for (const o of said.get(n).stands) if (!said.has(o) || !said.get(o).stands.includes(n)) wrong.push('one-sided ' + n + ' ' + o);
    for (const n of names) {
      if (seen.has(n)) continue;
      const g = [n]; seen.add(n);
      for (let i = 0; i < g.length; i++) for (const o of said.get(g[i]).stands) if (!seen.has(o)) { seen.add(o); g.push(o); }
      g.sort(byText);
      for (const x of g) if (J(said.get(x).group) !== J(g)) wrong.push('the group of ' + x);
      groups.push(g);
    }
    return { groups, wrong, links: Math.max(...names.map((n) => said.get(n).stands.length + said.get(n).waits.length)) };
  };
  /** What a block's own records say each group spent, against its ceilings: {rows: [{g, all, asks, mail, others, whole}], over: those past one, most: the largest part of a budget}. */
  const audit = (groups, b) => {
    const of = new Map(), rows = groups.map((g) => ({ g, all: 0, asks: 0, mail: 0, others: 0, whole: Math.min(GROUPS.fuel, g.length * GROUPS.own) }));
    for (const r of rows) for (const x of r.g) of.set(x, r);
    b.block.orders.forEach((o, i) => {
      const r = o.kind === 'call' ? of.get(o.program) : undefined;
      if (r === undefined) return;
      const f = b.block.receipts[i].fuel - m.chain.orderFuelOf(o);
      r.all += f;
      if (!r.g.some((x) => x.startsWith(o.signer + '.'))) r.others += f;
    });
    for (const x of mailOf(b).runs) { const r = of.get(x.to), f = x.fuel + (x.alone ? x.alone.fuel : 0); if (r) { r.all += f; r.mail += f; } }
    for (const x of linksIn(b).answers) { const r = of.get(x.to); if (r) { r.all += x.fuel; r.asks += x.fuel; } }
    const over = rows.filter((r) => r.g.length > GROUPS.programs || r.all > r.whole || r.asks > r.whole / GROUPS.asks || r.mail > r.whole / GROUPS.mail || r.others > r.whole / GROUPS.others);
    return { rows, over: over.map((r) => [b.height, r.g.length, r.all, r.asks, r.mail, r.others]), most: Math.max(0, ...rows.map((r) => r.all / r.whole)) };
  };

  const run = {
    async recorded() {
      const r = await m.scenario.linksScenario(ed), B = r.bench;
      const o = { head: r.head, heads: m.crypto.hash(r.heads.join('\n')), checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => c.what), blocks: r.texts.length, replay: { refused: null, differs: null }, late: [] };
      const fresh = await m.Node.create({ genesis: B.genesis, crypto: ed }), snaps = [];
      for (let h = 1; h <= r.texts.length; h++) {
        const got = await fresh.receive(r.texts[h - 1]);
        if (!got.ok) { o.replay.refused = [h, got.why]; break; }
        if (fresh.head.hash + ' ' + fresh.head.state !== r.heads[h - 1]) { o.replay.differs = h; break; }
        snaps.push([h, fresh.snapshotText()]);
      }
      const holds = (text) => { const keys = JSON.parse(text).pairs.map((x) => x[0]); return ['~live/', '~room/', '~ask/'].map((p) => keys.filter((k) => k.startsWith(p)).length); };
      for (const [h, snap] of snaps) {
        const node = await late(B, snap), loaded = holds(node.snapshotText());
        let refused = null;
        for (let k = h + 1; k <= r.texts.length && refused === null; k++) { const got = await node.receive(r.texts[k - 1]); if (!got.ok) refused = [k, got.why]; }
        o.late.push({ from: h, holds: holds(snap), loaded, refused, same: node.head.hash === r.head.hash && node.head.state === r.head.state });
      }
      return o;
    },

    // a part for each seed, so that two workers share them
    apart: () => run.population([SEEDS[0]]),
    apart2: () => run.population([SEEDS[1]]),
    async population(list) {
      const seeds = [];
      for (const seed of list) {
        const B = await P.linkBench(ed, { name: 'verify groups ' + seed, people: POPULATION, count: 1 }), next = lcg(seed), shuffle = lcg(900 + seed), apart = new m.apart.Apart(B.genesis);
        const name = (i) => B.pub(i) + '.cell', names = Array.from({ length: POPULATION }, (_, i) => name(i));
        for (let i = 0; i < POPULATION; i++) await B.order(B.p(i), P.mine6('cell', cell('box')));
        for (let n = 0; n < POPULATION;) n += (await ok(B, 'the population')).reasons.length;
        const o = { seed, digests: [], hashes: 0, orderDiffers: [], recordDiffers: [], apartDiffers: [], aloneDiffers: [], two: [], over: [], wrong: [], apart: 0, alone: 0, lanes: 0, said: { largest: 0, grouped: 0, applied: 0, lost: 0, accepted: 0, refused: 0, closed: 0, stood: 0, waited: 0, installed: 0, unlinked: 0, slots: 0 } };
        for (let h = 0; h < TURNS; h++) {
          const mixed = MIXED.includes(h), snapshot = B.a.snapshotText(), before = JSON.parse(snapshot).pairs, { groups, wrong } = await groupsBy(B.a, names), laneOf = new Map();
          o.wrong.push(...wrong);
          for (const g of groups) for (const x of g) laneOf.set(x, g[0]);
          const near = (i) => name(next(6) === 0 ? (i + 1 + next(POPULATION - 1)) % POPULATION : (i + POPULATION + [1, 2, 3, -1, -2, -3][next(6)]) % POPULATION);
          const any = (i) => name((i + 1 + next(POPULATION - 1)) % POPULATION), some = (n, f, i) => [...new Set(Array.from({ length: next(n + 1) }, () => f(i)))];
          const lanes = new Map(), orders = [];
          for (let i = 0; i < POPULATION; i++) {
            const stands = (await B.a.links(name(i))).stands;
            const x = { along: [...new Set([...(next(3) ? stands.slice(0, 2) : []), ...some(1, near, i)])], asks: some(h < 4 ? 2 : 1, near, i), calls: some(1, any, i), fates: [1 + h, 2 + h], reads: some(2, any, i), slots: some(2, any, i) };
            let f = { kind: 'call', program: name(i), entry: 'turn', input: J(x) };
            if (mixed && i % 10 === h) { f = P.mine6('cell', cell('other')); o.said.installed++; }
            else if (mixed && i % 7 === 0 && stands.length) { f = { kind: 'unlink', name: 'cell', with: stands[0] }; o.said.unlinked++; }
            const q = await m.chain.signOrder(B.p(i), B.gh, await B.a.nextSeq(B.pub(i)), f), lane = laneOf.get(name(i));
            orders.push(q);
            if (!lanes.has(lane)) lanes.set(lane, []);
            lanes.get(lane).push(q);
          }
          const give = async (node, list) => {
            for (const q of list) { const got = await node.submit(q); if (!got.ok) throw new Error('an order was refused: ' + got.why); }
            const r = await node.author();
            if (r.orders !== list.length) throw new Error(`block ${r.height} took ${r.orders} of ${list.length} orders`);
            return { block: m.chain.readBlock(r.text).block, height: r.height };
          };
          const told = (b) => { const by = new Map(b.block.orders.map((q, i) => [q.sig, b.block.receipts[i]])); return m.canon.canon([b.block.links || null, b.block.messages || null, orders.map((q) => by.get(q.sig))]); };
          const b = await give(B.a, orders), state = B.a.head.state;
          if (b.block.receipts.some((r) => r.ending !== 0)) throw new Error('orders of the population ended with ' + b.block.receipts.filter((r) => r.ending).map((r) => r.ending + ' ' + r.reason).join());
          o.digests.push(state); o.lanes = Math.max(o.lanes, lanes.size);
          o.over.push(...audit(groups, b).over);
          // the orders of different groups in other orders, those of one group in their own
          for (const kind of ['reversed', 'mixed']) {
            const left = [...lanes.values()].map((l) => [...l]), list = [];
            if (kind === 'reversed') list.push(...left.reverse().flat());
            else while (left.length) { const i = shuffle(left.length); list.push(left[i].shift()); if (left[i].length === 0) left.splice(i, 1); }
            const node = await late(B, snapshot), c = await give(node, list);
            if (node.head.state !== state) o.orderDiffers.push([b.height, kind]);
            if (told(c) !== told(b)) o.recordDiffers.push([b.height, kind]);
            if (node.head.hash !== B.a.head.hash) o.hashes++;
          }
          if (!mixed) {
            // each group's work alone, messages, asks and orders, the groups in an order drawn
            const ranks = new Map([...lanes.keys()].map((k) => [k, shuffle(1000000)])), a = apart.apart(before, b.height, orders, (x, y) => (ranks.get(x) || 0) - (ranks.get(y) || 0) || byText(x, y));
            o.apart++;
            o.two.push(...a.two);
            if (a.state !== state || m.canon.canon([a.ends.links || null, a.ends.messages || null, a.receipts]) !== told(b)) o.apartDiffers.push(b.height);
          } else {
            // each group's orders alone on a real node; what each changed beside a block with no order, joined
            const own = (list) => new Map(list.filter(([k]) => k[0] !== '~')), none = await late(B, snapshot);
            await none.author();
            const base = own(pairsOf(none)), joined = new Map(base), by = new Map();
            for (const [lane, list] of lanes) {
              const node = await late(B, snapshot);
              await give(node, list);
              const after = own(pairsOf(node));
              for (const k of new Set([...base.keys(), ...after.keys()])) {
                if (base.get(k) === after.get(k)) continue;
                if (by.has(k)) o.two.push([k, by.get(k), lane]);
                by.set(k, lane);
                if (after.has(k)) joined.set(k, after.get(k)); else joined.delete(k);
              }
            }
            o.alone++;
            const text = (map) => J([...map].sort((x, y) => byText(x[0], y[0])));
            if (text(joined) !== text(own(pairsOf(B.a)))) o.aloneDiffers.push(b.height);
          }
          const s = o.said, L = linksIn(b), M = mailOf(b);
          s.largest = Math.max(s.largest, ...groups.map((g) => g.length)); s.grouped = Math.max(s.grouped, groups.filter((g) => g.length > 1).reduce((n, g) => n + g.length, 0));
          s.lost += M.lost.length; s.applied += M.runs.reduce((n, r) => n + r.count, 0) - M.lost.length;
          s.accepted += L.answers.filter((x) => x.reason === 0).length; s.refused += L.refused.length + L.answers.filter((x) => x.reason !== 0).length;
          s.closed += L.closed.length; s.stood += L.stand.length; s.waited += L.wait.length;
          s.slots = pairsOf(B.a).filter(([k]) => /^[0-9a-f]{64}\.cell\/(box|other)\//.test(k)).length;
        }
        seeds.push(o);
      }
      return seeds;
    },

    async control() {
      const rows = [];
      for (const swap of [false, true]) {
        const B = await P.linkBench(ed, { people: 2, count: 2, name: 'verify one group' }), name = (i) => B.pub(i) + '.cell', x = { along: [], asks: [], calls: [], fates: [], reads: [], slots: [] };
        for (const i of [0, 1]) await B.order(B.p(i), P.mine6('cell', cell('box')));
        await ok(B, 'the control');
        await B.call(0, name(0), 'turn', { ...x, asks: [name(1)] });
        await blocks(B, 2);
        const group = (await B.a.links(name(0))).group.length;
        for (const i of swap ? [1, 0] : [0, 1]) await B.call(i, name(i), 'turn', { ...x, along: [name(1 - i)] });
        const b = await ok(B, 'the control');
        rows.push({ group, orders: b.reasons.length, state: B.a.head.state, failing: failing(B) });
      }
      return rows;
    },

    async ceilings() {
      const rows = [];
      for (const [k, graph] of GRAPHS.entries()) {
        const B = await P.linkBench(ed, { people: NODES, count: 1, name: 'verify graph ' + k }), next = lcg(40 + k), name = (i) => B.name(i, 'w'), names = Array.from({ length: NODES }, (_, i) => name(i)), edges = [];
        if (graph === 'clique') for (let i = 0; i < 24; i++) for (let j = i + 1; j < 24; j++) edges.push([i, j]);
        if (graph === 'ring') for (let i = 0; i < NODES; i++) edges.push([i, (i + 1) % NODES]);
        if (graph === 'random') for (let i = 0; i < 100; i++) { const a = next(NODES), b = next(NODES); if (a !== b) edges.push([a, b]); }
        if (graph === 'power law') { const ends = [0, 1]; edges.push([0, 1]); for (let i = 2; i < NODES; i++) for (let j = 0; j < 2; j++) { const to = ends[next(ends.length)]; if (to !== i) { edges.push([i, to]); ends.push(i, to); } } }
        for (let i = 0; i < NODES; i++) await B.install(i, WORKER, 'w');
        await ok(B, graph);
        const o = { graph, largest: 0, links: 0, stood: 0, waited: 0, over: [], wrong: [], most: 0, blocks: 0 };
        for (let h = 0; h < 8; h++) {
          for (let i = 0; i < NODES; i++) {
            if ((await B.a.queued(B.pub(i))).length) continue; // its order waits for its group's next budget
            const asks = edges.filter((e, n) => e[0] === i && n % 2 === h).map((e) => name(e[1]));
            if (asks.length) await B.ask(i, asks, 'w');
            await B.call(i, name(i), 'work', 120000);
          }
          const before = await groupsBy(B.a, names), b = await B.block(), a = audit(before.groups, b), after = await groupsBy(B.a, names);
          if (b.endings.some((x) => x !== 0)) throw new Error(graph + ': an order ended with ' + b.endings.join());
          o.over.push(...a.over); o.most = Math.max(o.most, a.most); o.wrong.push(...after.wrong); o.blocks++;
          o.largest = Math.max(o.largest, ...after.groups.map((g) => g.length)); o.links = Math.max(o.links, after.links);
          o.stood += linksIn(b).stand.length; o.waited += linksIn(b).wait.length;
        }
        o.most = Math.round(o.most * 1000);
        rows.push(o);
      }
      return rows;
    },

    async stranger() {
      const G = 16, N = 8, me = G * N, mates = [];
      for (let g = 0; g < G - 1; g++) for (let i = 1; i < N; i++) mates.push(g * N + i);
      /** The World of the study: each mate calls the first of its group and the next mate, 4 blocks. What the 105 mates hold, and what the first of each keeps of each. */
      const play = async ({ stranger, newest, rule }) => {
        const B = await P.linkBench(ed, { people: G * N + 1, count: 1, name: 'verify stranger' }), n = (i) => B.name(i, 'mate'), first = (i) => i - (i % N);
        for (let i = 0; i <= me; i++) await B.install(i, MATE, 'mate');
        await blocks(B, 2);
        if (rule) for (let i = 0; i < G * N; i++) await B.call(i, n(i), 'friends', Array.from({ length: N }, (_, j) => n(first(i) + j)).filter((x) => x !== n(i)));
        await blocks(B, 2);
        const on = (i) => [n(first(i)), ...(i % N + 1 < N ? [n(i + 1)] : [])];
        const strange = async () => { if (stranger) await B.call(me, n(me), 'ask', Array.from({ length: G - 1 }, (_, g) => n(g * N))); await blocks(B, 2); };
        const link = async () => { for (let i = 0; i < G * N; i++) if (i % N) await B.call(i, n(i), 'ask', on(i)); await blocks(B, 2); };
        if (newest) { await link(); await strange(); } else { await strange(); await link(); }
        for (let h = 0; h < 4; h++) {
          for (let i = 0; i < G * N; i++) if (i % N) await B.call(i, n(i), 'turn', on(i));
          if (stranger) await B.call(me, n(me), 'turn', (await B.a.links(n(me))).stands);
          await ok(B, 'the stranger');
        }
        const pairs = pairsOf(B.a), at = new Map(pairs), of = new Map(mates.map((i) => [n(i), []]));
        for (const [k, v] of pairs) { const s = k.indexOf('/'), who = k.slice(0, s); if (of.has(who)) of.get(who).push(k + '=' + v); }
        return { stands: (await B.a.links(n(me))).stands.length, holds: mates.map((i) => J([of.get(n(i)), at.get(n(first(i)) + '/from/' + n(i))])), kept: mates.filter((i) => of.get(n(i)).length > 0).length };
      };
      const o = {};
      for (const [k, x] of Object.entries({ newest: { newest: true, rule: false }, guarded: { newest: false, rule: true }, open: { newest: false, rule: false } })) {
        const quiet = await play({ ...x, stranger: false }), with_ = await play({ ...x, stranger: true });
        o[k] = { mates: mates.length, kept: with_.kept, stands: with_.stands, differ: with_.holds.filter((h, i) => h !== quiet.holds[i]).length };
      }
      return o;
    },

    async budget() {
      const H = HEAVY, o = {};
      const world = async (more = 0) => {
        const B = await P.linkBench(ed, { people: H.group + H.outside + more, count: 2, name: 'verify budget ' + more }), w = (i) => B.name(i, 'w');
        for (let i = 0; i < H.group + H.outside + more; i++) await B.install(i, WORKER, 'w');
        await ok(B, 'the budget');
        for (let i = 1; i < H.group; i++) await B.ask(i, [w(0)], 'w');
        await B.ask(H.group, [w(H.group + 1)], 'w'); // two of those outside are a group too
        await blocks(B, 2);
        return { B, w, inside: Array.from({ length: H.group }, (_, i) => i), outside: Array.from({ length: H.outside }, (_, i) => H.group + i), names: Array.from({ length: H.group + H.outside + more }, (_, i) => w(i)), n: (i, k) => B.json(w(i) + '/' + k) || 0 };
      };
      /** Each outside: 200,000 units of work, a message to the next, and the pair calls live. */
      const outsiders = async ({ B, w, outside }) => { for (const i of outside) await B.call(i, w(i), 'turn', { work: 200000, on: i === H.group ? [w(i + 1)] : [], to: [w(H.group + (i - H.group + 1) % H.outside)] }); };

      // by orders: the heavy member asks for more than the whole budget of its group in every block
      {
        const W = await world(), { B, w, inside, outside, names, n } = W, spent = [], over = [], took = [];
        for (let h = 0; h < H.blocks; h++) {
          for (let k = 0; k < H.orders; k++) await B.call(0, w(0), 'work', H.fuel);
          for (const i of inside.slice(1)) await B.call(i, w(i), 'turn', { work: 60000, on: [w(0)], to: [] });
          await outsiders(W);
          const before = (await groupsBy(B.a, names)).groups, b = await ok(B, 'the budget'), a = audit(before, b);
          over.push(...a.over); spent.push(a.rows.find((r) => r.g.includes(w(0))).all);
          took.push(outside.filter((i) => b.block.orders.some((q) => q.signer === B.pub(i))).length);
        }
        o.orders = { group: (await B.a.links(w(0))).group.length, asked: H.blocks * H.orders, heavy: n(0, 'worked'), mates: inside.slice(1).map((i) => n(i, 'worked')), outside: outside.map((i) => n(i, 'worked')), told: outside.map((i) => n(i, 'told')), took, spent, over, failing: failing(B) };
      }
      // by messages: strangers' programs send it more than half of its group's budget in every block
      {
        const W = await world(H.senders), { B, w, inside, outside, names, n } = W, over = [], took = [], mail = [];
        for (let h = 0; h < H.blocks; h++) {
          for (let k = 0; k < H.senders; k++) await B.call(H.group + H.outside + k, w(H.group + H.outside + k), 'mail', { to: w(0), times: H.mail, work: 14000 });
          for (const i of inside.slice(1)) await B.call(i, w(i), 'turn', { work: 60000, on: [w(0)], to: [w(i === 1 ? H.group - 1 : i - 1)] });
          await outsiders(W);
          const before = (await groupsBy(B.a, names)).groups, b = await ok(B, 'the budget'), a = audit(before, b);
          over.push(...a.over); mail.push(a.rows.find((r) => r.g.includes(w(0))).mail);
          took.push(outside.filter((i) => b.block.orders.some((q) => q.signer === B.pub(i))).length);
        }
        o.mail = { sent: H.blocks * H.senders * H.mail, heavy: n(0, 'told'), waiting: (await B.a.messages(w(0))).count, mates: inside.slice(1).map((i) => n(i, 'worked')), matesTold: inside.slice(1).map((i) => n(i, 'told')), outside: outside.map((i) => n(i, 'worked')), told: outside.map((i) => n(i, 'told')), took, mail, over, failing: failing(B) };
      }
      // runs that no budget holds, in the group and of a program alone: each ends, and what waits behind it goes on
      {
        const { B, w, n } = await world(), rows = [], out = H.group + 2;
        await B.call(0, w(0), 'work', 4000000);
        await B.call(1, w(1), 'work', 1000);
        await B.call(out, w(out), 'forever', 0);
        await B.call(out, w(out), 'work', 1000);
        await B.call(out + 1, w(out + 1), 'work', 1000);
        while (rows.length < 4) {
          const b = await B.block();
          rows.push(b.block.orders.map((q, i) => [B.keys.people.findIndex((_, k) => w(k) === q.program), q.entry, b.endings[i], b.block.receipts[i].fuel - m.chain.orderFuelOf(q)]));
        }
        o.whole = { rows, worked: [n(0, 'worked'), n(1, 'worked'), n(out, 'worked'), n(out + 1, 'worked')], never: n(out, 'never'), left: (await B.a.queued(B.pub(0))).length + (await B.a.queued(B.pub(1))).length + (await B.a.queued(B.pub(out))).length, failing: failing(B) };
      }
      return o;
    },

    async slots() {
      const N = 8, B = await P.linkBench(ed, { people: N + 3, count: 2, name: 'verify slots' }), board = B.name(N, 'board'), c = (i) => B.name(i, 'c'), next = lcg(77);
      await B.install(N, BOARD, 'board');
      for (let i = 0; i < N; i++) await B.install(i, CALLER, 'c');
      await ok(B, 'slots');
      for (let i = 0; i < N; i += 2) await B.ask(i, [c(i + 1)], 'c'); // pairs: 0-1, 2-3, ...
      await blocks(B, 2);
      const model = new Map(), who = [...Array.from({ length: N }, (_, i) => c(i)), ...Array.from({ length: N + 1 }, (_, i) => B.pub(i))], o = { ops: {}, wrong: [], puts: 0, blocks: 0 };
      const push = (k, v) => { model.set(k, [...(model.get(k) || []), v]); o.puts++; };
      for (let h = 0; h < SLOT_BLOCKS; h++) {
        const start = [...model.values()].reduce((s, l) => s + l.length, 0), wants = [];
        for (let i = 0; i < N; i++) {
          const ops = [], want = [], other = i ^ 1;
          for (let k = 0; k < 4; k++) {
            const v = 1000 * h + 10 * i + k, what = ['put', 'put', 'bad', 'into', 'relay', 'person', 'send'][next(7)];
            o.ops[what] = (o.ops[what] || 0) + 1;
            if (what === 'put') { ops.push(['put', board, c(i), v]); want.push(0); push(c(i), v); }
            if (what === 'bad') { ops.push(['bad', board, c(i), v]); want.push(214); } // undone
            if (what === 'into') { ops.push(['put', board, c((i + 1 + next(N - 1)) % N), v]); want.push(209); } // another caller's
            if (what === 'person') { ops.push(['put', board, B.pub(i), v]); want.push(209); } // its owner's: a program is not its owner
            if (what === 'relay') { ops.push(['relay', c(other), board, v]); want.push(0); push(c(other), v); } // the slot is the one's who calls the board
            if (what === 'send') { ops.push(['send', board, c(other), v]); want.push(0); } // the board's inbox tries to write a slot
          }
          await B.call(i, c(i), 'go', ops); wants.push(want);
        }
        const p = next(N);
        await B.call(p, board, 'put', { bad: false, v: 7000 + h, who: B.pub(p) }); push(B.pub(p), 7000 + h); // a participant's own slot
        await B.call(N, board, 'count', who); // what the board sees in this block: the last one's
        await B.call(N + 1, board, 'grab', c(p)); // its other entries write no slot
        await B.call(N + 2, board, 'put', { bad: false, v: 1, who: c(p) }); // nor a participant another's
        const b = await B.block(), slots = pairsOf(B.a).filter(([k]) => k.startsWith(board + '/box/')).map(([k, v]) => [k.slice(board.length + 5, -5), JSON.parse(v)]).sort((x, y) => byText(x[0], y[0]));
        if (J(b.reasons) !== J([...Array(N + 2).fill(0), 209, 209])) o.wrong.push(['orders', b.height, b.reasons]);
        if (J(slots) !== J([...model].sort((x, y) => byText(x[0], y[0])))) o.wrong.push(['slots', b.height, slots.length, model.size]);
        for (let i = 0; i < N; i++) if (J(B.json(c(i) + '/out')) !== J(wants[i])) o.wrong.push(['answers', b.height, i, B.json(c(i) + '/out'), wants[i]]);
        if (B.json(board + '/count') !== start) o.wrong.push(['the board saw', b.height, B.json(board + '/count'), start]);
        if (mailOf(b).lost.some((x) => x.reason !== 209)) o.wrong.push(['the inbox', b.height, mailOf(b).lost]);
        o.lost = (o.lost || 0) + mailOf(b).lost.length; o.blocks++;
      }
      o.group = (await B.a.links(board)).group.length;
      // what a declaration may not say
      const put = (reach, extra = {}) => ({ ...BOARD, entries: { put: reach }, ...extra });
      const tries = {
        'a key every caller shares': put({ write: ['{self}/box/{slot}/*', '{self}/count'] }), 'a slot in the reach of the program': { ...BOARD, reach: { write: ['{self}/*', '{self}/box/{slot}/*'] } },
        'no place': put({ write: ['{self}/{slot}/*'] }), 'the slot as a prefix': put({ write: ['{self}/box/{slot}*'] }), 'under the owner': put({ write: ['{owner}/box/{slot}/*'] }),
        'a place inside another': { ...BOARD, entries: { put: { write: ['{self}/box/{slot}/*'] }, grab: { write: ['{self}/box/in/{slot}/*'] } } },
        'the inbox': { ...BOARD, inbox: { ...BOARD.inbox, entry: 'put' } }, 'the rule for links': { ...BOARD, links: { entry: 'put', fuel: 1000 } }, 'the old {caller}': put({ write: ['{self}/box/{caller}/*'] }),
      };
      for (const [i, p] of Object.values(tries).entries()) await B.install(N, p, 'no' + i);
      const b = await B.block();
      o.refused = Object.fromEntries(Object.keys(tries).map((k, i) => [k, b.reasons[i]])); o.failing = failing(B);
      return o;
    },

    async refused() {
      const N = GROUPS.programs + 1, B = await P.linkBench(ed, { people: N + 1, count: 2, name: 'verify forged' }), w = (i) => B.name(i, 'w'), other = B.nodes[1], o = { rows: [] };
      for (let i = 0; i < N; i++) await B.install(i, WORKER, 'w');
      await ok(B, 'forged');
      const pair = (a, b) => [w(a), w(b)].sort(byText);
      /** The next block as its author would forge it, signed: what the other node says, that nothing of it stays, and that the true one is taken. */
      const forge = async (what, change) => {
        const r = await B.a.author(), b = JSON.parse(r.text), head = J(other.head);
        const did = await change(b);
        if (did === false) throw new Error('nothing to forge for: ' + what);
        delete b.sig;
        b.sig = await B.keys.author.sign(m.chain.blockSigText(m.chain.blockHash(b)));
        const got = await other.receive(m.chain.blockText(b)), kept = J(other.head) === head, honest = await other.receive(r.text);
        o.rows.push([what, got.ok, got.why, kept, honest.ok && other.head.state === B.a.head.state]);
      };
      for (let i = 1; i < N; i++) await B.ask(i, [w(i - 1)], 'w'); // a line of 17: its last link waits
      await forge('the asks are said refused', (b) => { b.links = { answers: [], closed: [], refused: [{ from: w(1), number: 1, reason: 370, to: w(0) }], stand: [], wait: [] }; });
      await forge('a link past the ceiling stands', (b) => { if (b.links.wait.length !== 1) return false; b.links.stand.push(b.links.wait.pop()); b.links.stand.sort((x, y) => byText(x[0], y[0]) || byText(x[1], y[1])); });
      await B.call(0, w(0), 'work', 1000);
      await forge('a link nobody asked for', (b) => { if (b.links !== undefined) return false; b.links = { answers: [], closed: [], refused: [], stand: [pair(0, 2)], wait: [] }; });
      await B.order(B.p(0), { kind: 'unlink', name: 'w', with: w(1) });
      await forge('a close left out', (b) => { if (b.links.closed.length !== 1) return false; b.links.closed = []; });
      await B.ask(0, [w(1)], 'w');
      await blocks(B, 1);
      await forge('another answer to an ask', (b) => { if (b.links.answers.length !== 1) return false; b.links.answers[0].reason = 374; });
      await B.ask(0, [w(5)], 'w');
      await blocks(B, 1);
      await forge('no record of the links at all', (b) => { if (b.links === undefined) return false; delete b.links; });
      // work past a budget: the author adds an order that does not fit
      const members = (await B.a.links(w(3))).group, whole = Math.min(GROUPS.fuel, GROUPS.own * members.length);
      o.whole = [members.length, whole];
      const add = async (b, i, input, receipt) => {
        const q = await m.chain.signOrder(B.p(i), B.gh, await other.nextSeq(B.pub(i)), { kind: 'call', program: w(3), entry: 'work', input: String(input) }), base = m.chain.orderFuelOf(q);
        b.orders.push(q); b.receipts.push({ ...b.receipts[0], ...receipt, fuel: base + receipt.fuel }); b.fuel += base + receipt.fuel;
      };
      await B.call(3, w(3), 'work', whole - 50000);
      await forge('an order past the budget', (b) => add(b, 4, 100000, { fuel: 100100 }));
      await B.call(3, w(3), 'work', whole - 50000);
      await forge('an order past the budget said to have ended out of fuel', (b) => add(b, 4, 100000, { ending: 2, reason: 0, fuel: 49000 }));
      await B.call(3, w(3), 'work', 1000);
      await B.call(N, w(3), 'work', whole / GROUPS.others - 50000); // of a stranger, whose lane this fills
      await forge('a stranger\'s order past the strangers\' part', async (b) => {
        if (b.orders.length !== 2) return false;
        const q = await m.chain.signOrder(B.p(N), B.gh, b.orders[1].seq + 1, { kind: 'call', program: w(3), entry: 'work', input: '100000' }), base = m.chain.orderFuelOf(q);
        b.orders.push(q); b.receipts.push({ ...b.receipts[1], fuel: base + 100100 }); b.fuel += base + 100100;
      });
      o.failing = failing(B);
      return o;
    },

    async vectors() {
      const digests = [];
      const one = async (source, input, budget) => { const r = m.box.run(source, input, budget); digests.push(r.digest); return r; };
      const r = await m.vectors.runVectors([['era6.json', m.era6]], m.files, one);
      return { count: r.count, failures: r.failures.map((f) => f.id + ': ' + f.differences.join('; ')), digest: m.crypto.hash(digests.join('\n')) };
    },
  };
  for (const p of parts) {
    const t = performance.now();
    try { out[p] = await run[p](); } catch (e) { out.errors[p] = String((e && e.stack) || e).split('\n').slice(0, 3).join(' | '); }
    out.ms[p] = Math.round(performance.now() - t);
  }
  return out;
}
