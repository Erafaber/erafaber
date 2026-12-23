// An inbox that says who may write to it (delivery "chain-inbox", blockchain/CONTRACT.md row 9d2: chain version 8), run the same way in
// Node and in a browser's worker (chain-inbox.mjs). This module imports nothing: the caller hands it the chain's modules. It judges
// nothing: it returns what lib/chain-inbox-checks.mjs checks, and everything it returns but `ms` must be equal in every engine.
//
//   await inboxProbe(m, parts = PARTS) -> {ms: {part: ms}, <part>: ..., errors: {part: text}}
// m: {chain, crypto, Node, MemoryStorage, scenario (test/inbox-scenario.js), programs (test/link-programs.js), copies
// (test/copy-programs.js), senders (test/message-programs.js), rules (test/rules-scenario.js), apart (test/apart.js)}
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
//   share     the two parts of a block's fuel for messages (delivery "chain-mail-share", row 9d3). ears: the copies of a rule written to in every block,
//             with one owner's programs silent, with these full of messages they wrote to themselves, and (control) the same two on chain version 7;
//             half: 24 copies of a rule with full inboxes beside 24 players' programs that have messages waiting, then either side alone;
//             turns: traffic drawn from a seed on the least messageFuel a genesis may name, both parts cut: how long each group waits, a late
//             node, a replay, and a block that its author made with the groups served in the order of version 7, all else true to that order
export const PARTS = ['recorded', 'lists', 'flood', 'alike', 'told', 'vote', 'forged', 'share'];
export const FLOOD = { blocks: 8, named: 6, each: 2, strangers: 60, many: 6, queue: 3, sender: 2, fuel: 20000, burn: 18000, work: 425000 };
export const OLD = [5, 6, 7];
// dear: the most fuel an inbox may ask. ears: copies written to, each two messages a block; sinks: one owner's programs, `refill` at most of which write to themselves
// a block, begun `filling` blocks before the ears' `blocks`. half: participants, a copy and a program of mine each. least: a genesis's smallest messageFuel
export const SHARE = { dear: 240000, ears: 8, earFuel: 20000, sinks: 96, refill: 30, filling: 5, blocks: 9, half: 24, full: 2, least: 1120920, people: 9, turns: 36, forgeAt: 18, seed: 11 };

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
/** It sends, links and calls what its order says; a message 1, or one that begins with 1, uses all the fuel it brought; it counts the messages of each sender. */
const worker = (note, fuel, more = {}) => ({
  source: `// ${note}
entry fn go(x) {
  for n in get(x, "link", []) { link(n); }
  for n in get(x, "call", []) { attempt(join([n, ":on"], ""), 0); }
  for s in get(x, "send", []) { send(s[0], s[1], null); }
  return 0;
}
entry fn take(v) {
  let k = join([self(), "/by/", stamp().from], "");
  let n = 0;
  if exists(k) { n = read(k); }
  write(k, n + 1);
  while v[0] == 1 and fuel() > 1000 { }
  return 0;
}
entry fn on(x) { return 0; }
entry fn yes(x) { return true; }
fn main(x) { return 0; }
`,
  reach: OWN, inbox: { entry: 'take', fuel, queue: 1000, sender: 1000, ...more }, links: { entry: 'yes', fuel: 300 },
});
const BURN = [1], REST = [0];
/** Numbers from 0 below n, the same for the same seed (mulberry32). */
function dice(seed) {
  let a = seed >>> 0;
  return (n) => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };
}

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

  // ---- share

  const isRule = (name) => name.startsWith('chain.'), ruleOf = (name) => name.split('.')[1], copy = (B, rule, i) => `chain.${rule}.${B.pub(i)}`;
  const ruleOfAll = (name, fuel, more) => C.seedOf({ ...worker('the rule ' + name, fuel, more), name, copies: true });
  /** Of a block: [messages applied, the fuel their runs used] of the receivers `which` says. */
  const used = (b, which) => mail(b).runs.filter((r) => which(r.to)).reduce(([n, f], r) => [n + r.count, f + r.fuel + (r.alone ? r.alone.fuel : 0)], [0, 0]);
  const cutAt = (B) => { const t = pairs(B).find(([k]) => k === '~msgat'); return t === undefined ? null : JSON.parse(t[1]); };
  const bothCut = (at) => at !== null && Array.isArray(at.rules) && at.others !== null && at.rules.length > 0;

  async function ears({ flood, chain }) {
    const S = SHARE, B = await bench('share ears', { people: 1 + S.ears, chain, seeds: [ruleOfAll('ear', S.earFuel, { queue: 20, sender: 4 })] }), sink = (k) => B.name(0, 's' + k), blocks = [];
    for (let i = 1; i <= S.ears; i++) await B.order(B.p(i), P.mine6('m', worker('m' + i, 1000)));
    for (let k = 0; k < S.sinks; k++) await B.order(B.p(0), P.mine6('s' + k, worker('s' + k, S.dear)));
    good('ears', await B.block());
    // only a program with nothing waiting is told to write to itself: sending costs it 482,680 of its 500,000 a block, so one that was heard in the same block could not
    // pay for it, its order would wait, and such orders pile up until they fill the blocks: on version 7 that shuts others out and would hide what is looked for here (on version 8 one owner's
    // orders no longer do, row 9d4: chain-fights, `orders`)
    const names = Array.from({ length: S.sinks }, (_, k) => sink(k));
    const refill = async () => { if (!flood) return; const full = new Set(pairs(B).filter(([k]) => k.startsWith('~queue/')).map(([k]) => k.slice(7))); for (const s of names.filter((x) => !full.has(x)).slice(0, S.refill)) await B.call(0, s, 'go', { send: [[s, BURN]] }); };
    for (let n = 0; n < S.filling; n++) { await refill(); good('ears filled', await B.block()); }
    for (let n = 0; n < S.blocks; n++) {
      if (B.a.queueLength > 0) throw new Error('orders of the sinks still wait');
      await refill();
      for (let i = 1; i <= S.ears; i++) await B.call(i, B.name(i), 'go', { send: [[copy(B, 'ear', i), BURN], [copy(B, 'ear', 1 + (i % S.ears)), REST]] });
      const b = good('ears heard', await B.block()), all = pairs(B), ear = (r) => r.to.startsWith('chain.ear.');
      blocks.push({
        runs: mail(b).runs.filter(ear), waits: all.filter(([k]) => k.startsWith('~msg/chain.ear.')), keys: all.filter(([k]) => k.startsWith('chain.ear.')),
        sinks: used(b, (to) => !isRule(to)), left: all.filter(([k]) => k.startsWith('~queue/' + B.pub(0))).reduce((s, [, v]) => s + JSON.parse(v), 0),
      });
    }
    return { blocks, failing: failing(B) };
  }

  /** Blocks in which both sides have more than their half waiting, every copy's inbox full; then each side alone. */
  async function half() {
    const S = SHARE, B = await bench('share half', { people: S.half, seeds: [ruleOfAll('ear', S.dear, { queue: S.full, sender: S.full })] }), all = Array.from({ length: S.half }, (_, i) => i), o = { both: [], alone: {} };
    for (const i of all) for (const [n, fuel] of [['m', S.dear], ['f', 1000], ['h', 1000]]) await B.order(B.p(i), P.mine6(n, worker(n + i, fuel)));
    good('half', await B.block());
    const send = async (to) => { for (const i of all) await B.call(i, B.name(i, 'f'), 'go', { send: [[to(i), BURN]] }); }, waiting = (under) => pairs(B).filter(([k]) => k.startsWith('~queue/' + under)).map(([, v]) => JSON.parse(v));
    const ear = (i) => copy(B, 'ear', i), mine = (i) => B.name(i), sides = (b) => [used(b, isRule)[1], used(b, (to) => !isRule(to))[1]];
    const empty = async () => { for (let n = 0; n < 40 && pairs(B).some(([k]) => k.startsWith('~queue/')); n++) await B.block(); };
    for (const [what, to] of [['rules', ear], ['others', mine]]) { await send(to); await B.block(); await send(to); o.alone[what] = sides(await B.block()); await empty(); }
    // a message to every copy in every block, more than its inbox takes; a program of mine gets one when it has few, so that all of it fits in a block's orders
    for (let n = 0; n < 8; n++) { await send(n % 2 ? mine : ear); await B.block(); }
    for (let n = 0; n < 6; n++) {
      await send(ear);
      const has = new Map(pairs(B).filter(([k]) => k.startsWith('~queue/')).map(([k, v]) => [k.slice(7), JSON.parse(v)]));
      for (const i of all.filter((j) => (has.get(mine(j)) || 0) < 2).slice(0, 8)) await B.call(i, B.name(i, 'h'), 'go', { send: [[mine(i), BURN]] });
      const b = await B.block();
      // how many copies' inboxes are full after the block, and how many programs of mine had something waiting before it
      o.both.push([...sides(b), waiting('chain.ear.').filter((x) => x === S.full).length, all.filter((i) => has.has(mine(i))).length]);
    }
    if (B.a.queueLength > 0) throw new Error('orders wait');
    o.failing = failing(B);
    return o;
  }

  /** Traffic both parts of which are cut: who waits how long is counted here, from the state before each block and the record in it. */
  async function turns() {
    const S = SHARE, seeds = [ruleOfAll('dear', S.dear), ruleOfAll('mid', 20000), ruleOfAll('low', 60000)], B = await bench('share turns', { people: S.people, seeds, messageFuel: S.least }), next = dice(S.seed);
    const all = Array.from({ length: S.people }, (_, i) => i), names = all.flatMap((i) => [copy(B, 'dear', i), copy(B, 'mid', i), copy(B, 'low', i), B.name(i), B.name(i, 'n')]);
    // a copy linked with a copy, a copy with somebody's program, two programs of two owners
    const pairsOf = [[0, copy(B, 'dear', 0), copy(B, 'mid', 1)], [2, copy(B, 'dear', 2), B.name(3)], [4, B.name(4), B.name(5)]];
    const o = { cut: 0, over: [], worst: { rules: [0, 0], others: [0, 0] }, linked: [], forged: null, late: [] }, since = new Map(), snaps = [], linked = new Set();
    for (const i of all) for (const [n, fuel] of [['m', S.dear], ['n', 3000], ['f', 1000], ['g', 1000]]) await B.order(B.p(i), P.mine6(n, worker(n + i, fuel)));
    good('turns', await B.block());
    for (const [i, from, to] of pairsOf) await B.call(i, from, 'go', { link: [to] });
    for (let k = 0; k < 3; k++) await B.block();
    const waiting = async () => {
      const groups = new Map();
      for (const name of new Set(pairs(B).map(([k]) => k).filter((k) => k.startsWith('~queue/') || k.startsWith('~asks/')).map((k) => k.slice(k.indexOf('/') + 1)))) {
        const { group } = await B.a.links(name);
        groups.set(group.join(' '), group);
      }
      return groups;
    };
    /** groups: those with something waiting before the block. A group's wait ends when a program of it has a run, an answer or a loss in the record. */
    const watch = (block, groups) => {
      const had = new Set([...mail({ block }).runs, ...mail({ block }).lost, ...(block.links ? block.links.answers : [])].map((r) => r.to)), rulesOf = (g) => [...new Set(g.map(ruleOf))], ofRules = (g) => g.every(isRule);
      for (const k of [...since.keys()]) if (!groups.has(k)) since.delete(k);
      for (const [k, g] of groups) {
        if (g.length > 1) linked.add(k);
        const w = since.get(k) || { blocks: 0, groups: new Set(), rules: new Set() }, part = ofRules(g) ? 'rules' : 'others';
        since.set(k, w);
        w.blocks++;
        for (const [k2, g2] of groups) if (ofRules(g2) === ofRules(g)) { if (part === 'rules') for (const x of rulesOf(g2)) w.rules.add(x); if (part === 'others' || rulesOf(g2).some((x) => rulesOf(g).includes(x))) w.groups.add(k2); }
        const bound = part === 'others' ? w.groups.size : w.rules.size * w.groups.size;
        if (w.blocks > o.worst[part][0]) o.worst[part] = [w.blocks, bound];
        if (w.blocks > bound) o.over.push([block.height, part, g.length, w.blocks, bound]);
        if (g.some((n) => had.has(n))) since.delete(k);
      }
    };
    for (let n = 0; n < S.turns; n++) {
      const groups = await waiting(), before = B.a.snapshotText(), cut = bothCut(cutAt(B));
      if (cut) { o.cut++; if (n % 9 === 4 || snaps.length === 0) snaps.push([B.a.head.height, before]); }
      if (n >= S.forgeAt && cut && o.forged === null && B.a.queueLength === 0) {
        // the block another author would make of the same state: its records and digest are true to its own order of the groups. With this chain's order it is the author's, to the letter
        const own = (await B.a.author()).text, other = B.nodes[1], as = async (version) => {
          const x = new m.apart.Apart(B.genesis);
          x.params = { ...x.params, version };
          const b = JSON.parse(own), w = x.whole(JSON.parse(before).pairs, b.height, []);
          for (const k of ['messages', 'links', 'sig']) { delete b[k]; if (w.ends[k] !== undefined) b[k] = w.ends[k]; }
          b.state = w.state;
          b.sig = await B.keys.author.sign(m.chain.blockSigText(m.chain.blockHash(b)));
          return m.chain.blockText(b);
        };
        const head = J(other.head), forged = await as(7), got = await other.receive(forged), kept = J(other.head) === head, same = (await as(8)) === own, honest = await other.receive(own);
        o.forged = { runs: mail({ block: JSON.parse(forged) }).runs.length, ok: got.ok, why: got.why, kept, same, honest: honest.ok && other.head.hash === B.a.head.hash };
        watch(JSON.parse(own), groups);
        continue;
      }
      if (n % 3 === 0) for (const [i, from, to] of pairsOf) await B.call(i, from, 'go', { call: [to] });
      if (n < S.forgeAt - 1 || o.forged !== null) for (const i of all) for (const f of ['f', 'g']) {
        // half of them to the dear ones of either part
        const x = [next(4) > 0 ? 1 : 0, next(4) === 0 ? 'x'.repeat(1 + next(20000)) : ''], j = next(S.people), to = next(2) ? names[next(names.length)] : next(2) ? copy(B, 'dear', j) : B.name(j);
        await B.call(i, B.name(i, f), 'go', { send: [[to, x]] });
      }
      watch((await B.block()).block, groups);
    }
    o.linked = [...linked].map((k) => k.split(' ')).map((g) => [g.length, g.filter(isRule).length]).sort((a, b) => b[1] - a[1]);
    const texts = await textsOf(B);
    for (const [h, snap] of snaps) o.late.push({ from: h, ...await follow(B, await late(B, snap), texts.slice(h)) });
    o.replay = await follow(B, await m.Node.create({ genesis: B.genesis, crypto: ed }), texts);
    o.head = B.a.head;
    o.failing = failing(B);
    return o;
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

    async share() {
      const o = { least: [], ears: {} };
      const key = '0'.repeat(63) + '1', genesis = (chain, messageFuel) => { try { return m.chain.genesisShape(m.chain.makeGenesis('verify inbox least', key, [], { chain, day: 2, charter: 'c', messageFuel })) === ''; } catch { return false; } };
      for (const [chain, fuel] of [[8, SHARE.least], [8, SHARE.least - 1], [7, SHARE.least / 2], [7, SHARE.least / 2 - 1]]) o.least.push(genesis(chain, fuel));
      for (const chain of [8, 7]) o.ears[chain] = { calm: await ears({ flood: false, chain }), storm: await ears({ flood: true, chain }) };
      o.half = await half();
      o.turns = await turns();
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
