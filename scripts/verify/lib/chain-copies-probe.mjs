// Rules of which each participant has a copy (delivery "chain-copies", blockchain/CONTRACT.md row 9b2: chain version 7), run
// the same way in Node and in a browser's worker (chain-copies.mjs). This module imports nothing: the caller hands it the
// chain's modules. It judges nothing: it returns what lib/chain-copies-checks.mjs checks, and everything it returns but `ms`
// must be equal in every engine.
//
//   await copiesProbe(m, parts = PARTS) -> {ms: {part: ms}, <part>: ..., errors: {part: text}}
// m: {chain, crypto, canon, registry (src/registry.js), Node, MemoryStorage, scenario (test/copies-scenario.js), programs
// (test/link-programs.js), copies (test/copy-programs.js), rules (test/rules-scenario.js), apart (test/apart.js)}
//
//   recorded  the recorded scenario; a fresh node replays every block; a late node from the snapshot of every height
//   attack    12 blocks in which five strangers' refused orders with a long input come first and the owner asks for its
//             turn: a copy; a copy linked with the one attacked; and (control) one program of the chain, chain version 6
//   vote      24 copies, half of them never woken, each asked every block for the version it runs; the owner of one tries
//             alone (install, retire, a proposal with its own vote); then all vote. A late node is loaded from the snapshot
//             that holds a link standing, a message waiting and the vote open
//   turns     8 lands in groups (a line of 3, two pairs, one alone), two owners silent once they named who may link, a link
//             asked uninvited, orders drawn by a seed (owners, the same twice, partners' owners, strangers), one link closed by order, against a model that knows only the orders
//   apart     36 copies of one rule and 24 programs of their players, of the same text: they read, call purely, message, ask,
//             call along links and put in slots; a new version of the rule comes into force in one block. Every block with
//             its groups' orders reversed on a late node, and each group alone through test/apart.js; the block of the new
//             version also with each group's orders alone on a real node of its own
//   keys      a copy, the rule itself, a player's program of the same text: each tries to write under every other's name
//   names     every order that would take a copy's name; names of that form that are no copy, by order, call, message, ask
//   refused   blocks signed by their author with something changed
export const PARTS = ['recorded', 'attack', 'vote', 'turns', 'apart', 'keys', 'names', 'refused'];
export const ATTACK = { blocks: 12, strangers: 5, junk: 20000, work: 60000 };
export const VOTERS = 12, HOLDERS = 24;                       // of `vote`: those who act before it, all the copies
export const TURN_BLOCKS = 14, CLOSE_AT = 8;                  // of `turns`: blocks played; the one whose order closes 1-2
export const EDGES = [[0, 1], [1, 2], [3, 4], [6, 7]], SILENT = [1, 4], LANDS = 8;
export const POPULATION = 60, COPIES = 36, BLOCKS = 7, SEED = 31;

const OWN = { read: ['*'], write: ['{self}/*'] };

/** A land whose turn is real work; `owner`: the text that says whose it is. */
const worker = (owner) => ({
  name: 'worker',
  source: `fn key(k) { return join([self(), "/", k], ""); }
entry fn turn(n) { if caller() != ${owner} { fail("only its owner"); } let i = 0; while i < n { i = i + 1; } write(key("t"), i); return i; }
entry fn ask(p) { return link(p); }
entry fn let_in(x) { return true; }
fn main(x) { return 0; }
`,
  reach: OWN, links: { entry: 'let_in', fuel: 500 },
});

/** It writes the version its text says, whoever asks. */
const stamper = (v) => ({
  name: 'stamp',
  source: `fn key(k) { return join([self(), "/", k], ""); }
entry fn turn(x) { write(key("ran"), {at: height(), v: ${v}}); return ${v}; }
entry fn ask(p) { return link(p); }
entry fn say(p) { return send(p, 1, null); }
entry fn told(x) { write(key("told"), {at: height(), from: stamp().from, v: ${v}}); return 0; }
entry fn let_in(x) { return true; }
fn main(x) { return 0; }
`,
  reach: OWN, inbox: { entry: 'told', fuel: 1500, queue: 10, sender: 5 }, links: { entry: 'let_in', fuel: 500 }, copies: true,
});

/** One of the population: all it learns, by every way there is, is folded into one number. */
const cell = (k) => ({
  name: 'cell',
  source: `fn fold(h, v) { return (h * ${k} + v) % 1000003; }
fn at(p) { return join([p, "/at"], ""); }
fn have(k, d) { if exists(k) { return read(k); } return d; }
fn sight(p) {
  let s = fold(have(at(p), 3), len(linked(p)));
  for k in scan(join([p, "/box/"], ""), null, 10) { s = fold(s, read(k) + len(k)); }
  return s;
}
view fn seen(names) { let s = fold(sight(self()), height()); for p in names { s = fold(s, sight(p)); } return s; }
entry fn turn(x) {
  let h = fold(have(at(self()), 1), len(self()));
  write(at(self()), h);
  for p in x.reads { h = fold(h, sight(p)); }
  for p in x.calls { h = fold(h, call(join([p, ":seen"], ""), x.reads)); }
  for p in x.slots { let r = attempt(join([p, ":put"], ""), {bad: h % 4 == 0, v: h}); if r.ok { h = fold(h, r.value); } else { h = fold(h, r.reason); } }
  for p in x.asks { h = fold(h, link(p)); }
  for n in x.fates { let f = sent(n); h = fold(fold(h, len(f.state)), f.reason); }
  write(at(self()), h);
  for p in x.along {
    let r = attempt(join([p, ":visit"], ""), {h: h, on: x.along});
    if r.ok { h = fold(h, r.value); } else { h = fold(h, r.reason); if r.reason == 219 { h = fold(h, send(p, h, null)); } }
    h = fold(h, sight(p));
  }
  if h % 9 == 0 and len(x.along) > 0 { h = fold(h, unlink(x.along[0])); }
  h = fold(h, fuel() % 1000);
  write(at(self()), h);
  return h;
}
entry fn visit(x) {
  let h = fold(have(at(self()), 1), x.h + len(caller()));
  write(at(self()), h);
  if h % 3 == 0 { h = fold(h, send(caller(), h, null)); }
  if h % 5 == 0 { fail("not this one"); }
  for p in x.on { if p != self() and p != caller() { let r = attempt(join([p, ":visit"], ""), {h: h, on: []}); if r.ok { h = fold(h, r.value); } } }
  write(at(self()), h);
  return h;
}
entry fn put(x) {
  let k = join([self(), "/box/", caller(), "/n"], "");
  let n = fold(have(k, 0), x.v);
  write(k, n);
  if x.bad { fail("undone"); }
  return fold(n, have(at(self()), 9));
}
entry fn take(v) {
  let h = fold(fold(have(at(self()), 1), v), stamp().number + len(stamp().from));
  for k in scan(join([self(), "/box/"], ""), null, 10) { h = fold(h, read(k)); }
  write(at(self()), h);
  if v % 7 == 0 { fail("not this one"); }
  return 0;
}
entry fn let_in(x) { write(at(self()), fold(have(at(self()), 1), x.size * 100 + x.brings)); if x.brings > x.room { return false; } return 16 - (x.size + x.brings) % 4; }
fn main(x) { return 0; }
`,
  reach: OWN, entries: { put: { read: ['*'], write: ['{self}/box/{slot}/*'] } },
  inbox: { entry: 'take', fuel: 7000, queue: 6, sender: 3 }, links: { entry: 'let_in', fuel: 1500 },
});

/** It tries to write the key it is told. */
const POKE = { name: 'poke', source: 'entry fn poke(k) { write(k, 1); return 0; }\nfn main(x) { return 0; }\n', reach: OWN };
/** A rule that is one program. */
const ONE = { name: 'one', source: 'entry fn given(x) { fail("it ran"); }\nfn main(x) { return 0; }\n', reach: OWN };
/** It calls, messages and asks each name it is told, and keeps how each call ended. */
const SAYS = {
  source: `entry fn go(l) {
  let out = [];
  for n in l { let r = attempt(join([n, ":look"], ""), 0); if r.ok { push(out, 0); } else { push(out, r.reason); } send(n, 1, null); link(n); }
  write(join([self(), "/said"], ""), out);
  return 0;
}
fn main(x) { return 0; }
`, reach: OWN,
};

const lcg = (seed) => { let s = seed >>> 0; return (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s >>> 8) % n; }; };
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const J = JSON.stringify;

export async function copiesProbe(m, parts = PARTS) {
  const ed = m.crypto.ed25519, P = m.programs, C = m.copies, R = m.registry, out = { ms: {}, errors: {} };
  const failing = (B) => B.checks.filter((c) => !c.ok).map((c) => c.what + ': ' + J(c.got));
  const pairsOf = (node) => JSON.parse(node.snapshotText()).pairs;
  const ok = async (B, what) => { const b = await B.block(); if (b.endings.some((x) => x !== 0)) throw new Error(what + ': an order did not end ok: ' + b.endings.join() + '; ' + b.reasons.join()); return b; };
  /** A node loaded from a snapshot's text that may author the next block. */
  const late = async (B, snapshot) => { const storage = new m.MemoryStorage(); await storage.put('snapshot', snapshot); return m.Node.load({ genesis: B.genesis, crypto: ed, signer: B.keys.author, storage }); };
  /** `texts` taken by the node: the first refusal, and whether it ends on B's head. */
  const follow = async (B, node, texts) => {
    let refused = null;
    for (const t of texts) { const got = await node.receive(t); if (!got.ok) { refused = got.why; break; } }
    return { refused, same: node.head.hash === B.a.head.hash && node.head.state === B.a.head.state };
  };
  const seedOf = (p) => C.seedOf(p);
  const propose = (B, i, p) => B.order(B.p(i), P.rule6(p));

  const run = {
    async recorded() {
      const r = await m.scenario.copiesScenario(ed), B = r.bench;
      const o = { chain: B.genesis.chain, head: r.head, heads: m.crypto.hash(r.heads.join('\n')), checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => c.what), blocks: r.texts.length, replay: { refused: null, differs: null }, late: [] };
      const fresh = await m.Node.create({ genesis: B.genesis, crypto: ed }), snaps = [];
      for (let h = 1; h <= r.texts.length; h++) {
        const got = await fresh.receive(r.texts[h - 1]);
        if (!got.ok) { o.replay.refused = [h, got.why]; break; }
        if (fresh.head.hash + ' ' + fresh.head.state !== r.heads[h - 1]) { o.replay.differs = h; break; }
        snaps.push([h, fresh.snapshotText()]);
      }
      for (const [h, snap] of snaps) o.late.push({ from: h, ...await follow(B, await late(B, snap), r.texts.slice(h)) });
      return o;
    },

    async attack() {
      const junk = Array.from({ length: ATTACK.junk }, () => 1), rows = [], people = ATTACK.strangers + 2;
      for (const kind of ['copy', 'linked copy', 'program of the chain, version 6']) {
        const old = kind.startsWith('program'), opts = { people, count: 2, name: 'verify attack' };
        const me = (await C.copyBench(ed, { ...opts, count: 1 })).pub(0);
        const B = old ? await P.linkBench(ed, { ...opts, chain: 6, seeds: [seedOf(worker(J(me)))] }) : await C.copyBench(ed, { ...opts, seeds: [seedOf({ ...worker('slice(self(), len(self()) - 64, len(self()))'), copies: true })] });
        const name = (i) => (old ? 'chain.worker' : R.copyName('worker', B.pub(i))), victim = kind === 'linked copy' ? 1 : 0;
        if (victim) { await B.call(0, name(0), 'ask', name(1)); await ok(B, kind); await ok(B, kind); await ok(B, kind); }
        const o = { kind, chain: B.genesis.chain, group: (await B.a.links(name(0))).group.length, turns: [], junk: { taken: 0, reasons: [] } };
        for (let h = 0; h < ATTACK.blocks; h++) {
          for (let s = 2; s < people; s++) await B.call(s, name(victim), 'turn', junk);
          await B.call(0, name(0), 'turn', ATTACK.work);
          const { block } = await B.block();
          o.turns.push(block.orders.filter((q, i) => q.signer === me && block.receipts[i].ending === 0).length);
          block.orders.forEach((q, i) => { if (q.signer !== me) { o.junk.taken++; if (!o.junk.reasons.includes(block.receipts[i].reason)) o.junk.reasons.push(block.receipts[i].reason); } });
        }
        o.failing = failing(B);
        rows.push(o);
      }
      return rows;
    },

    async vote() {
      const B = await C.copyBench(ed, { people: HOLDERS, count: 2, name: 'verify vote', seeds: [seedOf(stamper(1))] }), c = (i) => R.copyName('stamp', B.pub(i)), texts = [], o = { rows: [], tries: [] };
      const block = async () => { const r = await B.block(); texts.push(await B.a.blockText(r.height)); return r; };
      const versions = () => Array.from({ length: HOLDERS }, (_, i) => B.json(c(i) + '/ran'));
      /** A block in which every copy is asked: [height, the versions they ran]. */
      const all = async () => { for (let i = 0; i < HOLDERS; i++) await B.call(i, c(i), 'turn', 0); const b = await block(); if (b.endings.some((x) => x !== 0)) throw new Error('a turn: ' + b.reasons.join()); return [b.height, [...new Set(versions().map((x) => (x.at === b.height ? x.v : 'not its turn')))]]; };
      for (let i = 0; i < VOTERS; i++) await B.call(i, c(i), 'turn', 0);
      await block();
      // the owner alone: its own copy's text by every order there is, then a proposal only it votes for
      const p = stamper(2);
      for (const f of [P.mine6(c(0), { ...p, copies: undefined }), P.mine6('stamp.' + B.pub(0), { ...p, copies: undefined }), { kind: 'retire', name: c(0), version: 1 }, { kind: 'retire', name: R.copyName('stamp', B.pub(0)).slice(6), version: 1 }]) await B.order(B.p(0), f);
      await propose(B, 0, p);
      o.tries = (await block()).reasons;
      await B.order(B.p(0), m.rules.yes(1));
      await block();
      for (let n = 0; n < 40 && ['open', 'approved'].includes((await B.a.proposal(1)).state); n++) await block();
      o.alone = { state: (await B.a.proposal(1)).state, versions: (await B.a.versions(c(0))).map((v) => v.state) };
      await B.call(0, c(0), 'turn', 0);
      await B.call(0, c(0), 'ask', c(1));
      await block();
      o.alone.ran = B.json(c(0) + '/ran').v;
      // all of them
      await propose(B, 1, stamper(3));
      await B.call(0, c(0), 'say', c(HOLDERS - 1));
      await block();
      const snapshot = B.a.snapshotText(), from = B.a.head.height, node = await late(B, snapshot);
      o.late = { proposal: (await node.proposal(2)).state, link: (await node.link(c(0), c(1))).state, waiting: (await node.messages(c(HOLDERS - 1))).count };
      for (let i = 0; i < VOTERS; i++) await B.order(B.p(i), m.rules.yes(2));
      await block();
      const said = await B.a.proposal(2);
      o.approved = said.state;
      while (B.a.head.height < said.at + 1) o.rows.push([(await all()), said.at].flat());
      o.told = B.json(c(HOLDERS - 1) + '/told');
      o.told.from = o.told.from === c(0);
      o.link = (await B.a.link(c(0), c(1))).state;
      o.records = pairsOf(B.a).filter(([k]) => k.startsWith('~prog/')).length;
      Object.assign(o.late, await follow(B, node, texts.slice(from)));
      o.digest = B.a.head.state;
      o.failing = failing(B);
      return o;
    },

    async turns() {
      const B = await C.copyBench(ed, { people: LANDS + 1, count: 2, name: 'verify turns' }), l = (i) => B.land(i), next = lcg(77), o = { wrong: [], given: 0, twice: 0, byPartner: 0, strangers: 0, silentOrders: 0, missed: 0 };
      const edges = EDGES.map((e) => [...e]), linked = (i, j) => edges.some(([a, b]) => (a === i && b === j) || (a === j && b === i));
      const groupOf = (i) => { const g = [i]; for (let n = 0; n < g.length; n++) for (let j = 0; j < LANDS; j++) if (!g.includes(j) && linked(g[n], j)) g.push(j); return g; };
      // each link is asked by an owner that is not silent, of a land whose owner named it (all a silent owner ever sends); one more is asked uninvited
      for (const [a, b] of edges) { const [i, j] = SILENT.includes(a) ? [b, a] : [a, b]; await B.join(i, j); }
      await B.go(LANDS, { link: [l(5)] });
      await ok(B, 'the links');
      o.uninvited = B.linksOf(await ok(B, 'the links')).answers.filter((x) => x.from === l(LANDS)).map((x) => [x.to === l(5), x.reason]);
      o.groups = [];
      for (let i = 0; i < LANDS; i++) o.groups.push((await B.a.links(l(i))).group.length);
      const model = Array.from({ length: LANDS }, () => ({ at: 0, turns: 0 }));
      for (let h = 0; h < TURN_BLOCKS; h++) {
        const height = B.a.head.height + 1, asks = [];
        // 0 wakes the line every block, twice in some; the rest as drawn; LANDS is the number of one who has no land's trust
        asks.push([0, 0]); if (h % 2) asks.push([0, 0]);
        for (let n = 0; n < 7; n++) { const i = next(LANDS + 1); if (!SILENT.includes(i)) asks.push([i, next(3) && i < LANDS ? [i, ...groupOf(i)][next(groupOf(i).length + 1)] : next(LANDS)]); }
        for (const [i, of] of asks) await B.turn(i, of);
        if (h === CLOSE_AT) await B.order(B.p(2), { kind: 'unlink', name: C.RULE, with: l(1) });
        const b = await B.block(), who = new Map(Array.from({ length: LANDS + 1 }, (_, i) => [B.pub(i), i])), woken = new Set(), seen = new Set();
        const calls = b.block.orders.map((q, k) => [q, b.reasons[k]]).filter(([q]) => q.kind === 'call');
        if (calls.length !== asks.length) o.wrong.push([height, 'orders', calls.length, asks.length]);
        for (const [q, reason] of calls) {
          const i = who.get(q.signer), of = who.get(q.program.slice(-64)), may = i === of || linked(i, of);
          if ((reason === 0) !== may) o.wrong.push([height, i, of, reason]);
          if (SILENT.includes(i)) o.silentOrders++;
          if (!may) o.strangers++; else { if (i !== of) o.byPartner++; if (seen.has(of)) o.twice++; seen.add(of); for (const g of groupOf(of)) woken.add(g); }
        }
        for (let i = 0; i < LANDS; i++) {
          if (woken.has(i)) { model[i].at = height; model[i].turns++; o.given++; } else o.missed++;
          const x = B.at(i), n = model[i].turns, want = n === 0 ? null : { at: model[i].at, food: 100 - n, turns: n, wood: 2 * n };
          if (m.canon.canon(x) !== m.canon.canon(want)) o.wrong.push([height, 'land ' + i, x, want]);
        }
        if (h === CLOSE_AT) edges.splice(edges.findIndex(([a, b2]) => a === 1 && b2 === 2), 1);
      }
      o.silent = SILENT.map((i) => model[i].turns);
      o.after = (await B.a.links(l(0))).group.length;
      o.digest = B.a.head.state;
      o.failing = failing(B);
      return o;
    },

    async apart() {
      const rule = { ...cell(31), copies: true }, B = await P.linkBench(ed, { name: 'verify copies apart', people: POPULATION, count: 1, day: 4, seeds: [seedOf(rule)], chain: 7 });
      const isCopy = (i) => i % 5 < 3, name = (i) => (isCopy(i) ? R.copyName('cell', B.pub(i)) : B.pub(i) + '.cell'), names = Array.from({ length: POPULATION }, (_, i) => name(i)), next = lcg(SEED), apart = new m.apart.Apart(B.genesis);
      const settle = async (n) => { while (n > 0) n -= (await ok(B, 'the population')).reasons.length; };
      for (let i = 0; i < POPULATION; i++) await B.order(B.p(i), isCopy(i) ? { kind: 'call', program: name(i), input: '0' } : P.mine6('cell', cell(31)));
      await settle(POPULATION);
      await propose(B, 0, { ...cell(37), copies: true });
      await settle(1);
      for (let i = 0; i < POPULATION; i++) await B.order(B.p(i), m.rules.yes(1));
      await settle(POPULATION);
      const at = (await B.a.proposal(1)).at, o = { copies: names.filter((n) => n.startsWith('chain.')).length, digests: [], hashes: 0, orderDiffers: [], recordDiffers: [], apartDiffers: [], aloneDiffers: [], two: [], alone: 0, inForce: null, said: { largest: 0, mixed: 0, grouped: 0, applied: 0, lost: 0, accepted: 0, refused: 0, closed: 0, stood: 0, slots: 0 } };
      const linksIn = (b) => b.links || { answers: [], closed: [], refused: [], stand: [], wait: [] };
      for (let h = 0; h < BLOCKS; h++) {
        const snapshot = B.a.snapshotText(), before = JSON.parse(snapshot).pairs, laneOf = new Map(), lanes = new Map(), orders = [];
        for (const n of names) { const g = (await B.a.links(n)).group; laneOf.set(n, g[0]); o.said.largest = Math.max(o.said.largest, g.length); if (g.some((x) => x.startsWith('chain.')) && g.some((x) => !x.startsWith('chain.'))) o.said.mixed++; if (g.length > 1) o.said.grouped++; }
        const near = (i) => name(next(6) === 0 ? (i + 1 + next(POPULATION - 1)) % POPULATION : (i + POPULATION + [1, 2, 3, -1, -2, -3][next(6)]) % POPULATION);
        const any = (i) => name((i + 1 + next(POPULATION - 1)) % POPULATION), some = (n, f, i) => [...new Set(Array.from({ length: next(n + 1) }, () => f(i)))];
        for (let i = 0; i < POPULATION; i++) {
          const stands = (await B.a.links(name(i))).stands;
          const x = { along: [...new Set([...(next(3) ? stands.slice(0, 2) : []), ...some(1, near, i)])], asks: some(h < 4 ? 2 : 1, near, i), calls: some(1, any, i), fates: [1 + h, 2 + h], reads: some(2, any, i), slots: some(2, any, i) };
          const q = await m.chain.signOrder(B.p(i), B.gh, await B.a.nextSeq(B.pub(i)), { kind: 'call', program: name(i), entry: 'turn', input: J(x) }), lane = laneOf.get(name(i));
          orders.push(q);
          if (!lanes.has(lane)) lanes.set(lane, []);
          lanes.get(lane).push(q);
        }
        const give = async (node, list) => {
          for (const q of list) { const got = await node.submit(q); if (!got.ok) throw new Error('an order was refused: ' + got.why); }
          const r = await node.author();
          if (r.orders !== list.length) throw new Error(`block ${r.height} took ${r.orders} of ${list.length} orders`);
          return m.chain.readBlock(r.text).block;
        };
        const told = (b) => { const by = new Map(b.orders.map((q, i) => [q.sig, b.receipts[i]])); return m.canon.canon([b.links || null, b.messages || null, orders.map((q) => by.get(q.sig))]); };
        const b = await give(B.a, orders), state = B.a.head.state;
        if (b.receipts.some((r) => r.ending !== 0)) throw new Error('orders of the population ended with ' + b.receipts.filter((r) => r.ending).map((r) => r.ending + ' ' + r.reason).join());
        o.digests.push(state);
        // the groups' orders, the last group first
        const other = await late(B, snapshot), c = await give(other, [...lanes.values()].reverse().flat());
        if (other.head.state !== state) o.orderDiffers.push(b.height);
        if (told(c) !== told(b)) o.recordDiffers.push(b.height);
        if (other.head.hash !== B.a.head.hash) o.hashes++;
        // each group's work alone, joined
        const a = apart.apart(before, b.height, orders, (x, y) => byText(y, x));
        o.two.push(...a.two);
        if (a.state !== state || m.canon.canon([a.ends.links || null, a.ends.messages || null, a.receipts]) !== told(b)) o.apartDiffers.push(b.height);
        if (b.height === at) {
          // and each group's orders alone on a real node; what each changed beside a block with no order, joined
          o.inForce = h;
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
            o.alone++;
          }
          const text = (map) => J([...map].sort((x, y) => byText(x[0], y[0])));
          if (text(joined) !== text(own(pairsOf(B.a)))) o.aloneDiffers.push(b.height);
        }
        const s = o.said, L = linksIn(b), M = b.messages || { lost: [], refused: [], runs: [] };
        s.lost += M.lost.length; s.applied += M.runs.reduce((n, r) => n + r.count, 0) - M.lost.length;
        s.accepted += L.answers.filter((x) => x.reason === 0).length; s.refused += L.refused.length + L.answers.filter((x) => x.reason !== 0).length;
        s.closed += L.closed.length; s.stood += L.stand.length;
        s.slots = pairsOf(B.a).filter(([k]) => /^[^/]*\.cell[^/]*\/box\//.test(k)).length;
      }
      o.versions = [(await B.a.versions(name(0))).map((v) => v.state), (await B.a.versions(name(3))).map((v) => v.state)];
      return o;
    },

    async keys() {
      const B = await C.copyBench(ed, { people: 3, count: 2, name: 'verify keys', seeds: [seedOf({ ...POKE, copies: true }), seedOf(C.LAND)] });
      await B.order(B.p(0), P.mine6('poke', { ...POKE, source: POKE.source + '// mine\n' }));
      await ok(B, 'the programs');
      const names = { copy: R.copyName('poke', B.pub(0)), other: R.copyName('poke', B.pub(1)), rule: 'chain.poke', mine: B.name(0, 'poke') }, places = { ...names, land: B.land(0), thing: 'thing.poke', person: B.pub(0), short: R.copyName('poke', B.pub(0)).slice(0, -1) };
      const o = { rows: {}, reasons: [] };
      for (const [w, writer] of Object.entries(names)) {
        o.rows[w] = [];
        for (const [p, place] of Object.entries(places)) {
          await B.call(w === 'other' ? 1 : 0, writer, 'poke', place + '/from ' + w);
          const [reason] = (await B.block()).reasons;
          if (reason === 0) o.rows[w].push(p); else if (!o.reasons.includes(reason)) o.reasons.push(reason);
        }
      }
      o.kept = pairsOf(B.a).map((x) => x[0]).filter((k) => k.includes('/from ')).length;
      o.failing = failing(B);
      return o;
    },

    async names() {
      const B = await C.copyBench(ed, { people: 3, count: 2, name: 'verify names', seeds: [seedOf(C.LAND), seedOf(ONE)] }), me = B.pub(0), one = { ...ONE, name: 'x' };
      await B.order(B.p(0), P.mine6('says', SAYS));
      await B.turn(1);
      await ok(B, 'the names');
      const o = { taken: {}, imitated: {}, shapes: {} };
      const last = async (f) => { const got = await B.offer(B.p(0), f); return got.ok ? (await B.block()).reasons[0] : got.why; };
      for (const [what, f] of Object.entries({
        'an install': P.mine6(B.land(0), one), 'an install, its end': P.mine6('land.' + me, one), 'a thing': P.thing6({ ...one, name: 'land.' + me }), 'a rule': P.rule6({ ...one, name: 'land.' + me }), 'a rule, whole': P.rule6({ ...one, name: B.land(0) }),
        'a reach on a copy': P.mine6('a', { ...one, reach: { write: [B.land(0) + '/*'] } }), 'a reach on the rule': P.mine6('a', { ...one, reach: { write: [C.RULE + '/*'] } }), 'a reach on what begins as a copy': P.mine6('a', { ...one, reach: { write: [C.RULE + '.*'] } }),
        'copies of an install': P.mine6('a', { ...one, copies: true }), 'copies of a thing': P.thing6({ ...one, copies: true }), 'copies at every block': P.rule6({ ...one, copies: true }, true), 'copies taken from a rule': P.rule6({ ...C.LAND, source: C.LAND.source + '// one\n', copies: undefined }), 'copies given to a rule': P.rule6({ ...ONE, source: ONE.source + '// many\n', copies: true }),
        'the unlink of a copy by its name': { kind: 'unlink', name: B.land(1), with: B.land(0) },
      })) o.taken[what] = await last(f);
      const at = me.search(/[a-f]/), upper = me.slice(0, at) + me[at].toUpperCase() + me.slice(at + 1);
      const bad = {
        '63 digits': C.RULE + '.' + me.slice(1), '65 digits': C.RULE + '.' + me + 'a', 'an upper case digit': C.RULE + '.' + upper, 'no digit': C.RULE + '.' + 'g'.repeat(64), 'nobody': C.RULE + '.', 'a part more': B.land(0) + '.x', 'two dots': C.RULE + '..' + me,
        'a letter like another': 'chain.l\u0430nd.' + me, 'another first word': 'thing.land.' + me, 'a rule without copies': 'chain.one.' + me, 'no such rule': 'chain.none.' + me, 'the currency': 'chain.faber.' + me,
      };
      const says = B.name(0, 'says');
      for (const [what, n] of Object.entries({ 'a copy': B.land(2), ...bad })) {
        const by = await last({ kind: 'call', program: n, entry: 'given', input: '0' });
        await B.call(0, says, 'go', [n]);
        const b = await B.block(), M = b.block.messages || { refused: [] }, why = (l) => l.filter((x) => x.to === n).map((x) => x.reason);
        o.imitated[what] = [by, b.reasons[0], b.reasons[0] === 0 ? B.json(says + '/said')[0] : null,why(M.refused), why(B.linksOf(b).refused)];
        const signed = { signer: me, seq: 1, sig: 'a'.repeat(128) }, shape = (f, v) => m.chain.orderShape({ ...f, ...signed }, v, true) === '';
        o.shapes[what] = [7, 6].flatMap((v) => [shape({ kind: 'call', program: C.RULE, input: '0', allow: [{ amount: 1, program: n, thing: 'wood' }] }, v), shape({ kind: 'unlink', name: 'says', with: n }, v)]);
      }
      const keys = pairsOf(B.a).map((x) => x[0]);
      o.kept = Object.values(bad).filter((n) => n !== C.RULE + '.' && keys.some((k) => k.startsWith(n + '/') || (k[0] === '~' && k.includes(n + '/')))).length;
      o.failing = failing(B);
      return o;
    },

    async refused() {
      const B = await C.copyBench(ed, { people: 4, count: 2, name: 'verify forged copies' }), other = B.nodes[1], l = (i) => B.land(i), o = { rows: [] };
      /** The next block as its author would forge it, signed: what the other node says, that nothing of it stays, and that the true one is taken. */
      const forge = async (what, change) => {
        const r = await B.a.author(), b = JSON.parse(r.text), head = J(other.head);
        if (await change(b) === false) throw new Error('nothing to forge for: ' + what);
        delete b.sig;
        b.sig = await B.keys.author.sign(m.chain.blockSigText(m.chain.blockHash(b)));
        const got = await other.receive(m.chain.blockText(b)), kept = J(other.head) === head, honest = await other.receive(r.text);
        o.rows.push([what, got.ok, got.why, kept, honest.ok && other.head.state === B.a.head.state]);
      };
      for (const i of [0, 1, 2]) await B.turn(i);
      await B.go(1, { mate: [l(0)] });
      await forge('a copy\'s turn left out of the state', (b) => { b.state = m.crypto.hash('another state'); });
      await B.go(0, { link: [l(1)], send: [[l(2), 5]] });
      await forge('the ask of a copy said refused', (b) => { b.links = { answers: [], closed: [], refused: [{ from: l(0), number: 1, reason: 370, to: l(1) }], stand: [], wait: [] }; });
      await B.turn(2);
      await forge('the message to a copy said lost', (b) => { if (!b.messages || b.messages.runs.length !== 1) return false; b.messages.lost.push({ from: l(0), number: 1, reason: 214, to: l(2) }); });
      await B.turn(0);
      await forge('a turn of two linked copies with less fuel', (b) => { b.receipts[0].fuel -= 1; b.fuel -= 1; });
      await B.turn(3, 0);
      await forge('a stranger\'s turn said to have ended well', (b) => { if (b.receipts[0].reason === 0) return false; b.receipts[0].ending = 0; b.receipts[0].reason = 0; });
      await B.turn(0);
      await forge('the order of one copy given to another', (b) => { b.orders[0].program = l(3); });
      await B.order(B.p(3), { kind: 'unlink', name: C.RULE, with: l(1) });
      await forge('a stranger\'s close of a link', (b) => { b.receipts[0].ending = 0; b.receipts[0].reason = 0; b.links = { answers: [], closed: [[l(0), l(1)].sort(byText)].map(([a, z]) => ({ a, b: z, reason: 377 })), refused: [], stand: [], wait: [] }; });
      await B.order(B.p(0), { kind: 'unlink', name: C.RULE, with: l(1) });
      await forge('an owner\'s close left out', (b) => { if (!b.links || b.links.closed.length !== 1) return false; delete b.links; });
      o.height = other.head.height;
      o.failing = failing(B);
      return o;
    },
  };
  for (const p of parts) {
    const t = performance.now();
    try { out[p] = await run[p](); } catch (e) { out.errors[p] = String((e && e.stack) || e).split('\n').slice(0, 3).join(' | '); }
    out.ms[p] = Math.round(performance.now() - t);
  }
  return out;
}
