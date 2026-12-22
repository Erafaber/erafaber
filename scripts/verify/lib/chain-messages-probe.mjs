// Programs that meet by reading and by message (delivery "chain-messages", blockchain/CONTRACT.md row 9a: Era
// version 5, chain version 5), run the same way in Node and in a browser's worker (chain-messages.mjs). This module
// imports nothing: the caller hands it the chain's modules. It judges nothing: it returns what
// lib/chain-messages-checks.mjs checks, and everything it returns but `ms` must be equal in every engine.
//
//   await messagesProbe(m, parts = PARTS) -> {ms: {part: ms}, <part>: ..., errors: {part: text}}
// m: {box, chain, crypto, canon, Node, MemoryStorage, scenario (test/messages-scenario.js), programs
// (test/message-programs.js), vectors (test/vectors.js), era5 (the vectors of era5.json), files, registry (src/registry.js)}
//
//   recorded  the recorded scenario; a fresh node replays every block, its supply against every balance after each; at
//             every height where messages wait, a late node loaded from that snapshot takes the blocks after
//   order     a population of 100 small programs of this file (they read, ask exists, scan, purely call and message
//             each other, and send on while a message is applied; a tenth installs a new version in the middle of a block) on two seeds, the orders of
//             each block in three orders; and a control: two orders to ONE program, which do depend on their order
//   bad       a bad message a block, of three kinds and in three places, among 15 honest ones
//   flood     400 messages a block for 10 blocks against 4 a sender and a queue of 64, on a seed (a short name, as the
//             study's victim) and on a program of mine (a name of 64 digits and more); the latter with 4 a block too
//   long      14,000 messages of 75 characters and 5,000 of 275 to one program in one block
//   forged    a message whose value claims another sender; an order to the inbox's entry; a changed record of a block
//   goods     one sword, two buyers, in both orders; a price that moves after the order
//   money     payments by message drawn by a seed on the scenario's chain, with a model of what each may cost
//   vectors   era5.json
export const PARTS = ['recorded', 'order', 'bad', 'flood', 'long', 'forged', 'goods', 'money', 'vectors'];
export const POPULATION = 100, SEEDS = [11, 12], TURNS = 4, ORDERS = 3;   // of `order`
export const FLOOD = { times: 400, blocks: 10, sender: 4, queue: 64 };
export const LONG = [[14000, 75], [5000, 275]];
export const MONEY_BLOCKS = 12;

const OWN = { write: ['{self}/*'] };
/** Sends each [program, value, times] of its order. */
const SENDS = { source: 'entry fn go(x) { for i in range(0, len(x)) { for j in range(0, x[i][2]) { send(x[i][0], x[i][1], null); } } return 0; }\nfn main(x) { return 0; }\n', reach: {} };

/** One small program of the population; `k`: what tells its versions apart. */
const cell = (k) => ({
  source: `fn fold(h, v) { return (h * 31 + v) % 1000003; }
fn at(p) { return join([p, "/at"], ""); }
fn log(p) { return join([p, "/log/"], ""); }
fn mine() { let k = at(self()); if exists(k) { return read(k)[0]; } return 1; }
fn sum(p) {
  let s = ${k};
  if exists(at(p)) { s = fold(s, read(at(p))[0]); }
  let l = scan(log(p), null, 8);
  for i in range(0, len(l)) { s = fold(s, read(l[i])); }
  return s;
}
fn keep(h) {
  write(at(self()), [h, ${k}]);
  write(join([log(self()), 100 + h % 7], ""), h);
  let old = join([log(self()), 100 + (h + 3) % 7], "");
  if exists(old) { delete(old); }
  return h;
}
view fn seen(x) { let s = sum(self()); for i in range(0, len(x)) { s = fold(s, sum(x[i])); } return s; }
entry fn turn(x) {
  let h = keep(fold(mine(), ${k}));
  for i in range(0, len(x.reads)) { h = fold(h, sum(x.reads[i])); }
  keep(h);
  for i in range(0, len(x.calls)) { h = fold(h, call(join([x.calls[i], ":seen"], ""), [x.reads[0], self()])); }
  h = fold(h, attempt(join([x.calls[0], ":turn"], ""), x).reason);
  for i in range(0, len(x.sends)) { h = fold(h, send(x.sends[i], h, null)); }
  let r = sent(x.ask);
  h = fold(fold(h, len(r.state)), r.reason);
  return keep(h);
}
entry fn take(v) {
  let s = stamp();
  let h = keep(fold(fold(mine(), v), len(s.from) + s.number * 3 + s.block));
  if v % 7 == 0 { fail("not this one"); }
  if v % 5 == 0 { send("chain.echo", h, null); }
  return 0;
}
fn main(x) { return 0; }
`,
  reach: { read: ['*'], write: ['{self}/at', '{self}/log/*'] },
  inbox: { entry: 'take', fuel: 6000 + 10 * k, queue: 4, sender: 2 },
});
/** What the cells tell, while a message is applied, that they were told something: many senders, one small queue. */
const ECHO = {
  source: 'entry fn take(v) { let k = join([self(), "/h"], ""); let n = [0, 1]; if exists(k) { n = read(k); } write(k, [n[0] + 1, (n[1] * 31 + v + stamp().number) % 1000003]); return 0; }\nfn main(x) { return 0; }\n',
  reach: OWN, inbox: { entry: 'take', fuel: 600, queue: 12, sender: 1 },
};

/** Counts what each sender's messages rang; x.bad, x.spin and a value that is no record end its run. */
const RING = {
  source: `entry fn take(x) {
  if has(x, "bad") { fail("bad"); }
  while has(x, "spin") { }
  let k = join([self(), "/by/", stamp().from], "");
  let n = 0;
  if exists(k) { n = read(k); }
  write(k, n + x.n);
  return 0;
}
fn main(x) { return 0; }
`, reach: OWN, inbox: { entry: 'take', fuel: 2000, queue: 1000, sender: 1000 },
};

/** The study's victim: it counts the messages it takes, and has turns of its own. */
const VICTIM = {
  source: `entry fn take(x) { let k = join([self(), "/n"], ""); let n = 0; if exists(k) { n = read(k); } write(k, n + 1); return 0; }
entry fn work(n) { let s = 0; for i in range(0, n) { s = (s * 31 + i) % 1000003; } write(join([self(), "/w"], ""), s); return s; }
fn main(x) { return 0; }
`, reach: OWN, inbox: { entry: 'take', fuel: 600, queue: FLOOD.queue, sender: FLOOD.sender },
};

/** It counts what comes from each sender, and faults on one that does not come next. */
const TALLY = (chars) => ({
  source: `entry fn take(x) {
  let s = stamp();
  let k = join([self(), "/", s.from], "");
  let n = 0;
  if exists(k) { n = read(k); }
  if s.number != n + 1 { fail("out of order"); }
  if len(x) != ${chars - 2} { fail("cut"); }
  write(k, s.number);
  return 0;
}
fn main(x) { return 0; }
`, reach: OWN, inbox: { entry: 'take', fuel: 640 + (chars >> 1), queue: 20000, sender: 20000 },
});

/** Payments by message, as its order says: list [[to, amount, carry]]; the older way, a call, is tried first. */
const PAYER = {
  source: `entry fn pay(x) {
  let r = attempt("chain.faber:transfer", {amount: 1, from: signer(), to: x.thief});
  if r.reason != 219 { fail("a call moved $FABER"); }
  for i in range(0, len(x.list)) {
    let p = x.list[i];
    let c = null;
    if p[2] > 0 { c = {"$FABER": p[2]}; }
    send("chain.faber", {amount: p[1], to: p[0]}, c);
  }
  return allowance("$FABER");
}
fn main(x) { return 0; }
`, reach: {},
};

const mailOf = (b) => b.block.messages || { lost: [], refused: [], runs: [] };
const fuelOf = (b, to) => mailOf(b).runs.filter((r) => r.to === to).reduce((s, r) => s + r.fuel + (r.alone ? r.alone.fuel : 0), 0);
const failing = (B) => B.checks.filter((c) => !c.ok).map((c) => c.what + ': ' + JSON.stringify(c.got));
const lcg = (seed) => { let s = seed >>> 0; return (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s >>> 8) % n; }; };
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export async function messagesProbe(m, parts = PARTS) {
  const ed = m.crypto.ed25519, P = m.programs, out = { ms: {}, errors: {} };
  const num = (B, key) => { const t = B.a.read(key); return t === undefined || t === null ? 0 : JSON.parse(t); };
  /** `box` for participant 0 and SENDS for the others, on two nodes; to: the full name of `box`. */
  const bench = async (box, senders, opts = {}) => {
    const B = await P.messageBench(ed, { people: senders + 1, count: 2, ...opts });
    if (box) await B.order(B.p(0), P.installMine('box', box));
    for (let i = 1; i <= senders; i++) await B.order(B.p(i), P.installMine('s', SENDS));
    const b = await B.block();
    if (b.reasons.some((x) => x !== 0)) throw new Error('an install was refused: ' + b.reasons.join());
    B.to = B.pub(0) + '.box';
    B.s = (i) => B.pub(i) + '.s';
    B.go = (i, list) => B.call(i, B.s(i), 'go', list);
    return B;
  };
  let proof = null;
  const theProof = async () => (proof = proof || await m.scenario.messagesScenario(ed));

  const run = {
    async recorded() {
      const r = await theProof(), B = r.bench, keys = B.keys.people.map((p) => p.pub);
      const o = { head: r.head, heads: m.crypto.hash(r.heads.join('\n')), checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => c.what), texts: m.crypto.hash(r.texts.join('\n')), blocks: r.texts.length };
      const fresh = await m.Node.create({ genesis: B.genesis, crypto: ed });
      const snaps = [];
      o.replay = { refused: null, differs: null }; o.supply = []; o.waiting = [];
      for (let h = 1; h <= r.texts.length; h++) {
        const got = await fresh.receive(r.texts[h - 1]);
        if (!got.ok) { o.replay.refused = [h, got.why]; break; }
        if (fresh.head.hash + ' ' + fresh.head.state !== r.heads[h - 1]) { o.replay.differs = h; break; }
        const s = await fresh.supply();
        let held = 0;
        for (const k of keys) { const b = await fresh.balance(k); held += b.free + b.locked + b.deposit; }
        o.supply.push([s.created - s.destroyed - s.cut, s.total, held]);
        const snap = fresh.snapshotText(), n = JSON.parse(snap).pairs.filter((x) => x[0].startsWith('~msg/')).length;
        o.waiting.push(n);
        if (n > 0) snaps.push([h, snap, n]);
      }
      o.late = [];
      for (const [h, snap, n] of snaps) {
        const storage = new m.MemoryStorage();
        await storage.put('snapshot', snap);
        const node = await m.Node.load({ genesis: B.genesis, crypto: ed, storage });
        const loaded = JSON.parse(node.snapshotText()).pairs.filter((x) => x[0].startsWith('~msg/')).length;
        let refused = null;
        for (let k = h + 1; k <= r.texts.length && refused === null; k++) { const got = await node.receive(r.texts[k - 1]); if (!got.ok) refused = [k, got.why]; }
        o.late.push({ from: h, waiting: n, loaded, refused, same: node.head.hash === r.head.hash && node.head.state === r.head.state });
      }
      return o;
    },

    async order() {
      const play = async (seed, order) => {
        const B = await P.messageBench(ed, { name: 'verify population ' + seed, people: POPULATION, count: 1, seeds: [m.registry.seed('echo', ECHO.source, ECHO.reach, 5, { inbox: ECHO.inbox })] });
        const next = lcg(seed), shuffle = lcg(7000 + order), name = (i) => B.pub(i) + '.cell';
        const other = (i) => name((i + 1 + next(POPULATION - 1)) % POPULATION);
        const o = { digests: [], hashes: [], said: { applied: 0, lost: 0, refused: 0, installed: 0, answers: 0 }, reasons: 0 };
        for (let h = 0; h <= TURNS; h++) {
          const list = [];
          for (let i = 0; i < POPULATION; i++) {
            const x = { ask: 1 + next(3 * h + 1), calls: [other(i), other(i)], reads: [other(i), other(i)], sends: [other(i), other(i), other(i)] };
            const install = h === 0 || i % 10 === h; // block 1: all; later: a tenth puts a new version in force
            if (install && h > 0) o.said.installed++;
            const f = install ? P.installMine('cell', cell(h + 1)) : { kind: 'call', program: name(i), entry: 'turn', input: JSON.stringify(x) };
            list.push(await m.chain.signOrder(B.p(i), B.gh, await B.a.nextSeq(B.pub(i)), f));
          }
          if (h > 0 && order === 1) list.reverse();
          if (h > 0 && order > 1) for (let i = list.length - 1; i > 0; i--) { const j = shuffle(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
          for (const q of list) { const got = await B.a.submit(q); if (!got.ok) throw new Error('an order was refused: ' + got.why); }
          const b = await B.block();
          if (b.reasons.length !== POPULATION) throw new Error('block ' + b.height + ' took ' + b.reasons.length + ' orders');
          o.reasons += b.reasons.filter((x) => x !== 0).length;
          o.digests.push(B.a.head.state); o.hashes.push(B.a.head.hash);
          const mail = mailOf(b);
          o.said.refused += mail.refused.length; o.said.lost += mail.lost.length;
          o.said.applied += mail.runs.reduce((s, r) => s + r.count, 0) - mail.lost.length;
          o.said.alone = (o.said.alone || 0) + mail.runs.filter((r) => r.alone).length;
        }
        o.said.answers = B.a.read('chain.echo/h') === undefined ? 0 : JSON.parse(B.a.read('chain.echo/h'))[0];
        o.failing = failing(B);
        return o;
      };
      const seeds = [];
      for (const seed of SEEDS) { const runs = []; for (let k = 0; k < ORDERS; k++) runs.push(await play(seed, k)); seeds.push({ seed, runs }); }
      const control = [];
      for (const who of [[0, 1], [1, 0]]) { // two participants write one program's one key: the last order stays
        const B = await P.messageBench(ed, { people: 2, count: 1, seeds: [m.registry.seed('slot', 'entry fn put(x) { write(join([self(), "/v"], ""), x); return x; }\nfn main(x) { return 0; }\n', OWN, 5)] });
        for (const i of who) await B.call(i, 'chain.slot', 'put', i);
        const b = await B.block();
        control.push([b.reasons, num(B, 'chain.slot/v'), B.a.head.state]);
      }
      return { seeds, control };
    },

    async bad() {
      const B = await bench(RING, 6), kinds = [{ bad: 1 }, { spin: 1 }, 'no record'], blocks = [];
      for (let h = 0; h < 10; h++) {
        if (h < 9) {
          for (const i of [1, 2, 3, 4, 5]) await B.go(i, [[B.to, { n: i }, 3]]);
          const list = [[B.to, { n: 1 }, 1], [B.to, { n: 1 }, 1]];
          list.splice(Math.floor(h / 3), 0, [B.to, kinds[h % 3], 1]); // first, in the middle, last
          await B.go(6, list);
        }
        const b = await B.block(), mail = mailOf(b);
        blocks.push({ reasons: b.reasons, lost: mail.lost.map((x) => [x.from === B.s(6), x.number, x.reason, x.to === B.to]), refused: mail.refused.length, runs: mail.runs.map((r) => [r.count, r.alone !== undefined]) });
      }
      const rang = [];
      for (let i = 1; i <= 6; i++) rang.push(num(B, B.to + '/by/' + B.s(i)));
      return { blocks, rang, waiting: (await B.a.messages(B.to)).count, failing: failing(B) };
    },

    async flood() {
      const play = async (kind, times) => {
        const seeds = kind === 'seed' ? [m.registry.seed('box', VICTIM.source, VICTIM.reach, 5, { inbox: VICTIM.inbox })] : [];
        const B = await bench(kind === 'seed' ? null : VICTIM, 4, { seeds }), to = kind === 'seed' ? 'chain.box' : B.to;
        const o = { own: 0, applying: 0, attacker: 0, refused: 0, others: 0, reasons: [], applied: 0 };
        for (let h = 0; h <= FLOOD.blocks; h++) {
          const sends = h < FLOOD.blocks;
          if (sends) {
            for (const i of [1, 2, 3]) await B.go(i, [[to, { a: 1 }, 1]]);
            await B.call(0, to, 'work', 5000); // its own turn, about 23,000 units a block, as the study's victim
            if (times) await B.go(4, [[to, { a: 1 }, times]]);
          }
          const b = await B.block();
          if (b.reasons.some((x) => x !== 0)) throw new Error('an order of the flood was refused');
          if (sends) { o.own += b.block.receipts[3].fuel; if (times) o.attacker += b.block.receipts[4].fuel; }
          o.applying += fuelOf(b, to);
          for (const x of mailOf(b).refused) { o.refused++; if (x.from !== B.s(4)) o.others++; if (!o.reasons.includes(x.reason)) o.reasons.push(x.reason); }
        }
        o.applied = num(B, to + '/n'); o.failing = failing(B);
        return o;
      };
      return { seed: [await play('seed', 0), await play('seed', FLOOD.times), await play('seed', FLOOD.sender)], mine: [await play('mine', 0), await play('mine', FLOOD.times), await play('mine', FLOOD.sender)] };
    },

    async long() {
      const rows = [];
      for (const [times, chars] of LONG) {
        const B = await bench(TALLY(chars), 4, { count: 1, blockFuel: 40000000 });
        for (const i of [1, 2, 3, 4]) await B.go(i, [[B.to, 'x'.repeat(chars - 2), times / 4]]);
        const b = await B.block(), o = { times, chars, reasons: b.reasons, refused: mailOf(b).refused.length, waited: (await B.a.messages(B.to)).count, lost: 0, runs: [], alone: 0, blocks: 0 };
        while (o.blocks < 12 && (await B.a.messages(B.to)).count > 0) {
          const c = mailOf(await B.block());
          o.blocks++; o.lost += c.lost.length;
          for (const r of c.runs) { o.runs.push(r.count); if (r.alone) o.alone++; }
        }
        o.each = [1, 2, 3, 4].map((i) => num(B, B.to + '/' + B.s(i)));
        o.failing = failing(B);
        rows.push(o);
      }
      return rows;
    },

    async forged() {
      const LAST = { source: 'entry fn take(x) { let s = stamp(); write(join([self(), "/last"], ""), [s.from, s.block, s.number, s.payer, caller(), signer()]); return 0; }\nfn main(x) { return 0; }\n', reach: OWN, inbox: { entry: 'take', fuel: 2000, queue: 10, sender: 10 } };
      const B = await bench(LAST, 2);
      const who = (l) => l.map((x) => (x === B.s(1) ? 'program of 1' : x === B.s(2) ? 'program of 2' : x === B.pub(1) ? '1' : x === B.pub(2) ? '2' : x));
      const o = {};
      await B.go(1, [[B.to, { block: 1, caller: B.s(2), from: B.s(2), number: 99, payer: B.pub(2), signer: B.pub(2), stamp: { from: B.s(2) } }, 1]]);
      const sentIn = (await B.block()).height;
      await B.block();
      o.message = who(num(B, B.to + '/last')); o.sentIn = sentIn;
      await B.call(2, B.to, 'take', { from: B.s(1) });
      await B.block();
      o.order = who(num(B, B.to + '/last'));
      // a block whose record says another sender, or fewer applied, signed by its author: the other node refuses it
      await B.go(1, [[B.to, 1, 2], ['chain.none', 1, 1]]);
      await B.block();
      const r = await B.a.author();
      o.records = [];
      for (const change of [(x) => { x.runs[0].count = 1; }, (x) => { x.lost.push({ from: B.s(1), number: 2, reason: 214, to: B.to }); }]) {
        const b = JSON.parse(r.text);
        change(b.messages);
        delete b.sig;
        b.sig = await B.keys.author.sign(m.chain.blockSigText(m.chain.blockHash(b)));
        const got = await B.nodes[1].receive(m.chain.blockText(b));
        o.records.push([got.ok, got.why]);
      }
      o.true = (await B.nodes[1].receive(r.text)).ok;
      return o;
    },

    async goods() {
      const rows = [];
      for (const asks of [[1, 2], [2, 1]]) {
        const B = await P.messageBench(ed, { people: 3, count: 2 });
        const keeper = B.pub(0) + '.keeper', buyer = (i) => B.pub(i) + '.buyer';
        await B.order(B.p(0), P.installMine('keeper', P.KEEPER));
        for (const i of [1, 2]) await B.order(B.p(i), P.installMine('buyer', P.BUYER));
        await B.block();
        for (const item of ['sword', 'bow']) await B.call(0, keeper, 'stock', { item, price: 5 });
        await B.block();
        for (const i of asks) await B.call(i, buyer(i), 'buy', { item: 'sword', keeper, limit: 5 });
        await B.block();
        const b = await B.block(), owner = num(B, keeper + '/own/sword'), first = [buyer(1), buyer(2)].sort(byText)[0];
        // both limits hold when the order is given; the price moves in the same block, before the messages are applied
        await B.call(1, buyer(1), 'buy', { item: 'bow', keeper, limit: 5 });
        await B.call(0, keeper, 'stock', { item: 'bow', price: 6 });
        await B.block();
        const c = await B.block();
        for (const [i, n] of [[1, 1], [2, 1], [1, 2]]) await B.call(i, buyer(i), 'learn', n);
        await B.block();
        rows.push({
          lost: mailOf(b).lost.map((x) => [x.from !== owner, x.number, x.reason]), first: owner === first,
          holders: [1, 2].filter((i) => num(B, buyer(i) + '/mine/sword') !== 0).map((i) => buyer(i) === owner),
          moved: mailOf(c).lost.map((x) => [x.from === buyer(1), x.number, x.reason]), bow: num(B, keeper + '/own/bow'), bows: [1, 2].filter((i) => num(B, buyer(i) + '/mine/bow') !== 0).length, failing: failing(B),
        });
      }
      return rows;
    },

    async money() {
      const B = (await theProof()).bench, a = B.a, next = lcg(5), N = 10, F = 'chain.faber';
      const frees = async () => { const l = []; for (let i = 0; i < N; i++) l.push((await a.balance(B.pub(i))).free); return l; };
      for (let i = 0; i < N; i++) await B.order(B.p(i), P.installMine('payer', PAYER));
      await B.block();
      await B.block(); // nothing of the scenario's own waits for chain.faber
      const model = await frees(), start = [...model], before = await a.supply(), o = { blocks: 0, orders: 0, orderReasons: {}, lost: {}, applied: 0, moved: 0, wrong: [], over: [], supplies: 0 };
      const numbers = Array(N).fill(0);
      let waiting = [], allowedBefore = Array(N).fill(0), last = [...model];
      for (let h = 0; h <= MONEY_BLOCKS; h++) {
        const said = [];
        if (h < MONEY_BLOCKS) for (let k = 0; k < 5; k++) {
          // mostly those who hold something; each through any participant's program: the payer is who signs
          const rich = last.map((n, i) => [n, i]).filter((x) => x[0] > 0), signer = next(5) === 0 ? next(N) : rich[next(rich.length)][1], through = next(N);
          const allowed = 2 + next(12), list = [];
          for (let j = 1 + next(3); j > 0; j--) { const amount = 1 + next(5), c = next(6); list.push([next(9) === 0 ? 'nobody' : B.pub(next(N)), amount, c === 0 ? 0 : c === 1 ? amount - 1 : amount]); }
          said.push({ signer, through, allowed, list });
          await B.order(B.p(signer), { kind: 'call', program: B.pub(through) + '.payer', entry: 'pay', input: JSON.stringify({ list, thief: B.pub(through) }), allow: [{ program: F, thing: '$FABER', amount: allowed }] });
        }
        const b = await B.block(), now = await frees();
        // the model: the messages of the block before, in the order (sender, number)
        const lost = [];
        for (const w of waiting.sort((x, y) => byText(x.from, y.from) || x.number - y.number)) {
          const to = B.keys.people.findIndex((p) => p.pub === w.to);
          const reason = w.carry === 0 ? 214 : w.amount > w.carry ? 215 : model[w.payer] < w.amount || to < 0 ? 214 : 0;
          if (reason) { lost.push([w.from, w.number, reason]); o.lost[reason] = (o.lost[reason] || 0) + 1; continue; }
          model[w.payer] -= w.amount; model[to] += w.amount; o.applied++; o.moved += w.amount;
        }
        const seen = mailOf(b).lost.filter((x) => x.to === F).map((x) => [x.from, x.number, x.reason]);
        if (JSON.stringify(seen) !== JSON.stringify(lost)) o.wrong.push(['lost', b.height, seen.length, lost.length]);
        if (JSON.stringify(now) !== JSON.stringify(model)) o.wrong.push(['free', b.height, now, [...model]]);
        // without the model: no one's free $FABER falls by more than its orders of the block before allowed
        for (let i = 0; i < N; i++) if (last[i] - now[i] > allowedBefore[i]) o.over.push([b.height, i, last[i] - now[i], allowedBefore[i]]);
        const s = await a.supply();
        if (['total', 'free', 'locked', 'deposit', 'created', 'destroyed', 'cut'].some((k) => s[k] !== before[k])) o.wrong.push(['supply', b.height, s]); else o.supplies++;
        // the orders of this block: each sends all it says, or, asking to carry more than is left of its allowance, nothing
        waiting = []; allowedBefore = Array(N).fill(0);
        said.forEach((x, k) => {
          o.orders++; allowedBefore[x.signer] += x.allowed;
          let left = x.allowed;
          const beyond = x.list.some((p) => { left -= p[2]; return left < 0; }), want = beyond ? 215 : 0;
          if (b.reasons[k] !== want) o.wrong.push(['order', b.height, k, b.reasons[k], want]);
          o.orderReasons[want] = (o.orderReasons[want] || 0) + 1;
          if (!beyond) for (const p of x.list) waiting.push({ from: B.pub(x.through) + '.payer', number: ++numbers[x.through], payer: x.signer, to: p[0], amount: p[1], carry: p[2] });
        });
        last = now; o.blocks++;
      }
      // a signed order counts once, and only as it was signed
      const rich = last.findIndex((n) => n > 0), order = await m.chain.signOrder(B.p(rich), B.gh, await a.nextSeq(B.pub(rich)), { kind: 'call', program: B.pub(1) + '.payer', entry: 'pay', input: JSON.stringify({ list: [[B.pub(1), 1, 1]], thief: B.pub(1) }), allow: [{ program: F, thing: '$FABER', amount: 1 }] });
      const more = { ...order, allow: [{ ...order.allow[0], amount: 5 }] };
      o.again = [(await a.submit(more)).why, (await a.submit(order)).ok];
      await B.block();
      o.again.push((await a.submit(order)).why);
      o.start = start; o.end = last; o.head = a.head; o.failing = failing(B);
      return o;
    },

    async vectors() {
      const digests = [];
      const one = async (source, input, budget) => { const r = m.box.run(source, input, budget); digests.push(r.digest); return r; };
      const r = await m.vectors.runVectors([['era5.json', m.era5]], m.files, one);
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
