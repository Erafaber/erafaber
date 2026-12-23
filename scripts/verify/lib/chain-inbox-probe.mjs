// An inbox that says who may write to it (delivery "chain-inbox", blockchain/CONTRACT.md row 9d2: chain version 8), run the same way in
// Node and in a browser's worker (chain-inbox.mjs). This module imports nothing: the caller hands it the chain's modules. It judges
// nothing: it returns what lib/chain-inbox-checks.mjs checks, and everything it returns but `ms` must be equal in every engine.
//
//   await inboxProbe(m, parts = PARTS) -> {ms: {part: ms}, <part>: ..., errors: {part: text}}
// m: {chain, crypto, Node, MemoryStorage, scenario (test/inbox-scenario.js), programs (test/link-programs.js), copies
// (test/copy-programs.js), senders (test/message-programs.js), rules (test/rules-scenario.js)}
//
//   recorded  the recorded scenario; a fresh node replays every block; a late node from the snapshot of every height
//   lists     what a `from` may hold and what is refused, by program of mine, thing, rule and rule with copies; in a genesis; and the
//             field on chain versions 5, 6 and 7, beside a field nobody knows
//   flood     a receiver of three places that names six copies of a rule, each writing to it twice a block, its owner's order using nearly all
//             the fuel its messages leave: without a flood, under 6 messages a block of each of 60 other owners (an owner of a named
//             copy among those who flood), and (control) the same flood with no list
//   alike     programs whose names look like the named ones, and messages whose value says it is of a named one
//   told      what a refused sender reads with sent(n), and what its send cost beside one that is heard and one to a program without inbox
//   vote      a rule with copies whose new version names fewer senders comes into force by a vote while messages of both kinds wait in two
//             copies; a late node from the snapshot of the block before
//   forged    blocks signed by their author whose record of the refused, or whose draw, was changed
export const PARTS = ['recorded', 'lists', 'flood', 'alike', 'told', 'vote', 'forged'];
export const FLOOD = { blocks: 8, named: 6, each: 2, strangers: 60, many: 6, queue: 3, sender: 2, fuel: 20000, burn: 18000, work: 425000 };
export const OLD = [5, 6, 7];

const KEY = '<key>', LONG = 'n'.repeat(64);
/** What a program of mine may list ('<key>': a participant's key). */
export const GOOD = [['chain.*'], ['chain.land.*'], ['chain.land'], ['chain.land.' + KEY], ['thing.*'], ['thing.x'], ['home.*'], ['home.' + KEY + '.*'], ['home.' + KEY + '.x'], [KEY + '.*'], [KEY + '.x'], ['{self}'], ['{owner}.*'], ['{owner}.x'], ['chain.land.{owner}'],
  ['chain.' + LONG + '.' + KEY], ['chain.*', 'chain.land.*'], Array.from({ length: 16 }, (_, i) => 'thing.t' + i)];
/** What nobody may. */
export const BAD = [[], ['*'], [''], ['chain.land*'], ['chain'], ['chain.'], ['chain..*'], ['chain.*.*'], ['chain.land.x'], ['chain.land.' + KEY + '.*'], ['chain.*.' + KEY], ['thing.x.*'], ['home.x'], ['home.' + KEY], ['~sys.*'], ['x.*'], [KEY], ['{self}.*'], ['{owner}'], ['{caller}.x'], ['{slot}'], ['thing.{owner}'],
  ['chain.land', 'chain.land'], Array.from({ length: 17 }, (_, i) => 'thing.t' + i), ['thing.' + LONG + 'n'], ['thing.a b']];
/** What is no list of texts: no order at all. */
export const SHAPES = [null, 'chain.*', {}, [1], [['chain.*']]];

const J = JSON.stringify, OWN = { write: ['{self}/*'] };
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** A receiver: it keeps, for each sender, how many of its messages it applied and when the last; work(n): its owner's order, n fuel. note: a text of its own. */
const receiver = (inbox, { burn = 0, note = '', version = 1 } = {}) => ({
  source: `// ${note}
fn key(k) { return join([self(), "/", k], ""); }
fn use(n) { let to = fuel() - n; while fuel() > to { } return 0; }
entry fn take(v) {
  let to = fuel() - ${burn};
  let k = key(join(["by/", stamp().from], ""));
  let n = 0;
  if exists(k) { n = read(k)[0]; }
  write(k, [n + 1, stamp().number, ${version}]);
  while fuel() > to { }
  return 0;
}
entry fn work(n) { use(n); write(key("worked"), n); return n; }
fn main(x) { return 0; }
`,
  reach: OWN, inbox: { entry: 'take', fuel: burn + 2000, queue: 50, sender: 20, ...inbox },
});
/** It sends 1 to each name of its order, and later writes what became of the messages it is asked about. */
const ASKER = {
  source: `entry fn go(names) { let n = 0; for p in names { n = send(p, 1, null); } return n; }
entry fn learn(l) { let out = []; for n in l { push(out, sent(n)); } write(join([self(), "/said"], ""), out); return 0; }
fn main(x) { return 0; }
`,
  reach: OWN,
};

export async function inboxProbe(m, parts = PARTS) {
  const ed = m.crypto.ed25519, P = m.programs, C = m.copies, SENDER = m.senders.SENDER, out = { ms: {}, errors: {} };
  const failing = (B) => B.checks.filter((c) => !c.ok).map((c) => c.what + ': ' + J(c.got));
  const mail = (b) => b.block.messages || { lost: [], refused: [], runs: [] };
  const noted = (p, note) => ({ ...p, source: p.source + '// ' + note + '\n' });
  const fan = (name) => C.seedOf({ ...noted(SENDER, name), name, copies: true });
  const bench = (name, opts) => C.copyBench(ed, { name: 'verify inbox ' + name, chain: 8, count: 2, day: 100, seeds: [], ...opts });
  const pairs = (B) => JSON.parse(B.a.snapshotText()).pairs;
  const good = (what, b) => { if (b.endings.some((x) => x !== 0)) throw new Error(what + ': an order did not end ok: ' + b.endings.join() + '; ' + b.reasons.join()); return b; };
  /** `texts` taken by a node: the first refusal, and whether it ends on B's head. */
  const follow = async (B, node, texts) => {
    let refused = null;
    for (const t of texts) { const got = await node.receive(t); if (!got.ok) { refused = got.why; break; } }
    return { refused, same: node.head.hash === B.a.head.hash && node.head.state === B.a.head.state };
  };
  const late = async (B, snapshot) => { const storage = new m.MemoryStorage(); await storage.put('snapshot', snapshot); return m.Node.load({ genesis: B.genesis, crypto: ed, storage }); };
  const textsOf = async (B) => { const l = []; for (let h = 1; h <= B.a.head.height; h++) l.push(await B.a.blockText(h)); return l; };

  /** The blocks of `flood`, each as the receiver and the named see it; strangers: the reasons of the messages of the rest. */
  async function flooded({ from, flood }) {
    const F = FLOOD, first = 1 + F.named, B = await bench('flood', { people: first + F.strangers, seeds: [fan('fan')] }), box = B.name(0, 'box'), blocks = [];
    await B.order(B.p(0), P.mine6('box', receiver({ ...(from ? { from } : {}), queue: F.queue, sender: F.sender }, { burn: F.burn })));
    // the owner of the first named copy floods too, with a program of its own: it may not take its own copy's turn
    const crowd = [1, ...Array.from({ length: F.strangers }, (_, i) => first + i)];
    for (const i of crowd) await B.order(B.p(i), P.mine6('s', SENDER));
    good('flood', await B.block());
    for (let n = 0; n < F.blocks; n++) {
      if (flood) for (const i of crowd) await B.call(i, B.name(i, 's'), 'send_all', [[box, n, F.many]]);
      for (let i = 1; i < first; i++) await B.call(i, 'chain.fan.' + B.pub(i), 'send_all', [[box, 100 * n + i, F.each]]);
      await B.call(0, box, 'work', F.work);
      const b = await B.block(), l = mail(b), named = (x) => x.from.startsWith('chain.'), all = pairs(B);
      const own = b.block.orders.findIndex((o) => o.program === box), others = l.refused.filter((x) => !named(x));
      blocks.push({
        runs: l.runs, lost: l.lost, refused: l.refused.filter(named), draw: b.block.draw === undefined ? null : b.block.draw,
        work: own < 0 ? null : [b.block.receipts[own].ending, b.block.receipts[own].reason, b.block.receipts[own].fuel],
        // the messages that wait for it, their count, and all it keeps; what the chain tells the named of theirs
        queue: all.filter(([k]) => k.startsWith('~msg/' + box + '/') || k === '~queue/' + box), keys: all.filter(([k]) => k.startsWith(box + '/')), fates: all.filter(([k]) => k.startsWith('~out/chain.fan.')),
        strangers: { sent: flood ? crowd.length * F.many : 0, refused: others.length, reasons: [...new Set(others.map((x) => x.reason))].sort(), waiting: all.filter(([k]) => k.startsWith('~msg/' + box + '/') && !k.includes('/chain.')).length },
        orders: b.reasons.filter((r) => r !== 0).length,
      });
    }
    return { blocks, failing: failing(B) };
  }

  const run = {
    async recorded() {
      const r = await m.scenario.inboxScenario(ed), B = r.bench;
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

    async lists() {
      const B = await bench('lists', { people: 4, count: 1 }), key = B.pub(3), o = { good: [], bad: [], owner: {}, shapes: [], old: {}, genesis: {} };
      const real = (from) => from.map((p) => p.replace(KEY, key));
      for (const i of [0, 1, 2]) await B.order(B.p(i), { kind: 'deposit', amount: 100, from: 'locked' });
      good('lists', await B.block());
      let n = 0;
      const text = (from) => receiver({ from: real(from) }, { note: 'list ' + n++ });
      const KINDS = { mine: (p) => P.mine6('m', p), thing: (p) => P.thing6({ ...p, name: 't' + n }), rule: (p) => P.rule6({ ...p, name: 'r' + n }), copies: (p) => P.rule6({ ...p, name: 'c' + n, copies: true }) };
      /** How a declaration ends: the chain's reason (0: taken), or why the queue would not have it. */
      const at = async (kind, from, i = 0) => { const r = await B.offer(B.p(i), KINDS[kind](text(from))); return r.ok ? (await B.block()).reasons[0] : r.why; };
      for (const from of GOOD) o.good.push(await at('mine', from));
      // the order of the list is the chain's, not the author's
      o.sorted = [await at('mine', ['thing.b', '{self}', 'chain.*', 'thing.a']), (await B.a.versions(B.name(0))).at(-1).inbox.from];
      for (const from of BAD) o.bad.push(await at('mine', from));
      // {owner}, where the program has one and where it has none; each kind by a participant of its own
      for (const [i, kind] of ['thing', 'rule', 'copies'].entries()) o.owner[kind] = [await at(kind, ['{owner}.*'], i), await at(kind, ['chain.land*'], i), await at(kind, ['chain.land.*'], i)];
      for (const from of SHAPES) { const p = receiver({}); const r = await B.offer(B.p(0), P.mine6('m', { ...p, inbox: { ...p.inbox, from } })); o.shapes.push([r.ok, r.why]); }
      // versions 5 to 7: refused with the words any field they do not know is refused with; without it the same program is taken
      for (const chain of OLD) {
        const S = chain === 5 ? await m.senders.messageBench(ed, { people: 1, count: 1, chain, name: 'verify inbox old 5' }) : await P.linkBench(ed, { people: 1, count: 1, chain, name: 'verify inbox old ' + chain }), rows = [];
        const make = (inbox) => { const p = receiver(inbox); return chain === 5 ? m.senders.installMine('m', p) : P.mine6('m', p); };
        for (const inbox of [{ from: ['chain.*'] }, { form: ['chain.*'] }]) { const r = await S.offer(S.p(0), make(inbox)); rows.push([r.ok, r.why, r.text]); }
        await S.order(S.p(0), make({}));
        o.old[chain] = { from: rows[0], other: rows[1], without: (await S.block()).reasons };
      }
      // a genesis: the same list and the same refusals, its list already in the chain's order
      const genesis = (inbox, chain) => { try { return m.chain.genesisShape(m.chain.makeGenesis('verify inbox', key, [C.seedOf({ ...receiver(inbox), name: 'd' })], { chain, day: 2, charter: 'c' })) || 'taken'; } catch (e) { return 'refused: ' + e.message; } };
      o.genesis.named = genesis({ from: ['chain.*', 'thing.b'] }, 8);
      o.genesis.bad = [['chain.land*'], [], ['chain.*', 'chain.*'], 'chain.*'].map((from) => genesis({ from }, 8).startsWith('refused'));
      o.genesis.old = [6, 7].map((chain) => [genesis({ from: ['chain.*'] }, chain), genesis({ form: ['chain.*'] }, chain), genesis({}, chain)]);
      o.failing = failing(B);
      return o;
    },

    async flood() {
      const from = ['chain.fan.*'];
      return { calm: await flooded({ from, flood: false }), storm: await flooded({ from, flood: true }), open: await flooded({ from: null, flood: true }) };
    },

    async alike() {
      const B = await bench('alike', { people: 5, seeds: ['fan', 'fans', 'fa'].map(fan) }), box = B.name(0, 'box'), me = B.pub(1);
      await B.order(B.p(0), P.mine6('box', receiver({ from: ['chain.fan.*'] })));
      await B.order(B.p(1), P.mine6('fan', SENDER));
      await B.order(B.p(1), P.thing6({ ...SENDER, name: 'fan' }));    // nobody is a validator yet: it is home only at once
      good('alike', await B.block());
      const names = { 'its own program called fan': me + '.fan', 'a thing home only called fan': 'home.' + me + '.fan', 'the rule under its own name': 'chain.fan', 'a copy of a rule whose name goes on': 'chain.fans.' + me, 'a copy of a rule whose name is shorter': 'chain.fa.' + me, 'a named copy': 'chain.fan.' + me, 'another\'s named copy': 'chain.fan.' + B.pub(2) };
      const claims = { block: 1, from: 'chain.fan.' + me, number: 1, stamp: { from: 'chain.fan.' + me } };
      for (const [what, name] of Object.entries(names)) await B.call(what.startsWith('another') ? 2 : 1, name.startsWith('home.') ? 'thing.fan' : name, 'send_all', [[box, 1, 1], [box, claims, 1]]);
      const b = good('alike', await B.block()), wait = (await B.a.messages(box)).first;
      const o = { rows: Object.fromEntries(Object.entries(names).map(([what, name]) => [what, [mail(b).refused.filter((x) => x.from === name).map((x) => x.reason), wait.filter((x) => x.from === name).length]])), refused: mail(b).refused.length };
      await B.block();
      o.applied = pairs(B).filter(([k]) => k.startsWith(box + '/by/')).map(([k]) => Object.keys(names).find((w) => names[w] === k.slice(box.length + 4)) || k).sort(byText);
      o.home = (await B.a.proposal(1)).state;
      o.failing = failing(B);
      return o;
    },

    async told() {
      const B = await bench('told', { people: 3 }), me = B.name(1, 'asker'), to = (n) => B.name(0, n), o = {}, FUEL = 9000;
      // names of one length, so that a send to each costs the same but for its applying
      await B.order(B.p(0), P.mine6('names', receiver({ from: ['chain.*'], fuel: FUEL }, { note: 'names others' })));
      await B.order(B.p(0), P.mine6('hears', receiver({ from: [me], fuel: FUEL }, { note: 'names the sender' })));
      await B.order(B.p(0), P.mine6('mutes', { ...SENDER }));
      await B.order(B.p(1), P.mine6('asker', ASKER));
      good('told', await B.block());
      const sends = {};
      for (const n of ['names', 'hears', 'mutes']) await B.call(1, me, 'go', [to(n)]);
      let b = good('told', await B.block());
      b.block.orders.forEach((q, i) => { sends[JSON.parse(q.input)[0].slice(65)] = b.block.receipts[i].fuel; });
      await B.call(1, me, 'learn', [1, 2, 3, 4]);
      b = good('told', await B.block());
      o.said = B.json(me + '/said');
      o.node = await B.a.sent(me, 1);
      o.fuel = FUEL; o.sends = sends;
      o.failing = failing(B);
      return o;
    },

    async vote() {
      const RULE = { name: 'box', copies: true }, inbox = { fuel: 240000, queue: 8, sender: 2 }, burn = 200000;
      // one message a block is all that a copy's budget holds for messages, so that others wait for it
      const one = { ...RULE, ...receiver({ ...inbox, from: ['chain.aa.*', 'chain.bb.*'] }, { burn }), name: 'box' }, two = { ...RULE, ...receiver({ ...inbox, from: ['chain.aa.*'] }, { burn, version: 2 }), name: 'box' };
      const B = await bench('vote', { people: 6, day: 3, seeds: [C.seedOf(one), fan('aa'), fan('bb')] }), a = B.a, box = (i) => 'chain.box.' + B.pub(i), o = { reasons: [] }, sent = { aa: 0, bb: 0 }, seen = [], snaps = new Map();
      /** p0 and p1 write to the copies of p4 and p5 as aa, p2 and p3 as bb. */
      const write = async () => { for (const [i, n, to] of [[0, 'aa', 4], [1, 'aa', 5], [2, 'bb', 4], [3, 'bb', 5]]) { await B.call(i, 'chain.' + n + '.' + B.pub(i), 'send_all', [[box(to), 1, 1]]); sent[n]++; } };
      const next = async () => { const b = await B.block(), l = mail(b); o.reasons.push(...b.reasons.filter((r) => r !== 0)); seen.push([b.height, l]); snaps.set(b.height, a.snapshotText()); return b; };
      for (let i = 0; i < 6; i++) await B.order(B.p(i), P.mine6('x', noted(SENDER, 'x' + i)));   // everybody is active, and may vote
      await next();
      await B.order(B.p(0), P.rule6(two));
      await next();
      for (let i = 0; i < 6; i++) await B.order(B.p(i), m.rules.yes(1));
      await next();
      const at = (await a.proposal(1)).at;
      while (a.head.height < at - 3) await next();
      await write(); await next();
      await write(); await next();
      o.head0 = a.head.height - at;
      o.before = await Promise.all([4, 5].map(async (i) => { const w = await a.messages(box(i)); return { count: w.count, aa: w.first.filter((x) => x.from.startsWith('chain.aa.')).length, bb: w.first.filter((x) => x.from.startsWith('chain.bb.')).length }; }));
      await write(); await next();
      o.versions = (await a.versions(box(4))).map((v) => [v.state, v.inbox.from]);
      for (let n = 0; n < 12 && (await a.messages(box(4))).count + (await a.messages(box(5))).count > 0; n++) await next();
      const kind = (x) => x.from.split('.')[1], count = (list, k, when) => list.filter(([h, x]) => kind(x) === k && when(h)).length;
      const lost = seen.flatMap(([h, l]) => l.lost.map((x) => [h, x])), refused = seen.flatMap(([h, l]) => l.refused.map((x) => [h, x]));
      const held = Object.fromEntries(['aa', 'bb'].map((k) => [k, pairs(B).filter(([q]) => q.includes('/by/chain.' + k + '.')).map(([, v]) => JSON.parse(v)).map(([n, , v]) => [n, v])]));
      Object.assign(o, {
        sent, held, lost: { aa: count(lost, 'aa', () => true), bb: count(lost, 'bb', () => true), early: lost.filter(([h]) => h < at).length, reasons: [...new Set(lost.map(([, x]) => x.reason))] },
        refused: { aa: count(refused, 'aa', () => true), bb: count(refused, 'bb', () => true), blocks: [...new Set(refused.map(([h]) => h - at))], reasons: [...new Set(refused.map(([, x]) => x.reason))] },
        runs: seen.filter(([h]) => h >= at).flatMap(([, l]) => l.runs).reduce((n, r) => n + r.count, 0), left: (await a.messages(box(4))).count + (await a.messages(box(5))).count,
      });
      const texts = await textsOf(B);
      o.late = await follow(B, await late(B, snaps.get(at - 1)), texts.slice(at - 1));
      o.replay = await follow(B, await m.Node.create({ genesis: B.genesis, crypto: ed }), texts);
      o.head = a.head;
      o.failing = failing(B);
      return o;
    },

    async forged() {
      const B = await bench('forged', { people: 7, seeds: [fan('fan')] }), box = B.name(0, 'box'), other = B.nodes[1], o = { rows: [] };
      await B.order(B.p(0), P.mine6('box', receiver({ from: ['chain.fan.*'], queue: 2 })));
      await B.order(B.p(6), P.mine6('s', SENDER));
      good('forged', await B.block());
      /** The next block as its author would forge it, signed: what the other node says, that nothing of it stays, and that the true one is taken. */
      const forge = async (what, change) => {
        const r = await B.a.author(), b = JSON.parse(r.text), head = J(other.head);
        if (await change(b) === false) throw new Error('nothing to forge for: ' + what);
        delete b.sig;
        b.sig = await B.keys.author.sign(m.chain.blockSigText(m.chain.blockHash(b)));
        const got = await other.receive(m.chain.blockText(b)), kept = J(other.head) === head, honest = await other.receive(r.text);
        o.rows.push([what, got.ok, got.why, kept, honest.ok && other.head.state === B.a.head.state]);
      };
      const stranger = () => B.call(6, B.name(6, 's'), 'send_all', [[box, 1, 1]]), named = async () => { for (let i = 1; i < 6; i++) await B.call(i, 'chain.fan.' + B.pub(i), 'send_all', [[box, 1, 1]]); };
      const has = (b, n) => b.messages !== undefined && b.messages.refused.length === n;
      await stranger();
      await forge('a refused stranger left out', (b) => { if (!has(b, 1)) return false; delete b.messages; });
      await stranger();
      await forge('a stranger said refused for want of a place', (b) => { if (!has(b, 1)) return false; b.messages.refused[0].reason = 365; });
      await named();
      await forge('a full inbox without its draw', (b) => { if (b.draw === undefined) return false; delete b.draw; });
      await named();
      await forge('the draw of another block', async (b) => { if (b.draw === undefined) return false; b.draw = await B.keys.author.sign(m.chain.drawText(B.gh, b.height + 1)); });
      await stranger();
      await forge('a draw that a stranger\'s message did not make', async (b) => { if (b.draw !== undefined || !has(b, 1)) return false; b.draw = await B.keys.author.sign(m.chain.drawText(B.gh, b.height)); });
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
