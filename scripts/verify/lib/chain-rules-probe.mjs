// A rule of all (delivery "chain-rules", blockchain/CONTRACT.md delivery 5; chain version 2), checked
// the same way in Node and in a browser's worker (chain-box.mjs, part 8). This module imports nothing:
// the caller hands it the chain's modules.
//
//   await rulesProbe(m)   runs the recorded scenario of blockchain/test/rules-scenario.js (three nodes in
//                         memory on a chain whose day is 5 blocks) and returns what every engine must give
//                         alike: the head, the hash of every block's "hash state", the scenario's own
//                         checks that failed, every vote of all as each of the three nodes keeps it
//                         (electorate, yes, no, block, end, decision, the block it comes into force at),
//                         the block texts. Then checks of its own on the author's blocks:
//                         - a fresh node replays every block, and after each one gives the author's hash
//                           and state digest; what it reads there is recorded block by block (the count
//                           and the set of the active, the open votes, the rules that run at every block,
//                           the charter's version, the version in force of every rule of the scenario,
//                           the record of the rules that ran in that block);
//                         - a late node loaded from the replaying node's snapshot at block SNAP_AT (rules
//                           approved, not yet in force) and the blocks after reaches the same end;
//                         - block RULES_AT (the first that runs rules by themselves) offered with its
//                           record of the rules changed (a fuel, an ending, the order, removed; re-signed
//                           by the author) and with one character of a digest changed as relayed: each
//                           refused, the head kept, then the block as made taken;
//                         - m.DelayNode (a node built from a copy of blockchain/src with RULES.delayDays
//                           2) replays the blocks: the first it refuses and why.
// m: {Node, MemoryStorage, chain, canon, crypto, scenario, DelayNode?} (node.js, chain.js, canon.js,
// crypto.js, test/rules-scenario.js; DelayNode: node.js of the changed copy).
// Keys are shown by role (p0..p9 the participants, d0 the delegated key).

export const SNAP_AT = 12;     // after the approval of #2 to #4 (block 11), before they come into force (16)
export const RULES_AT = 16;    // the first block that runs rules by themselves
export const RULE_NAMES = ['chain.ledger', 'chain.weather', 'chain.spin', 'chain.fault', 'chain.quiet', 'chain.little'];
const VOTES = 9;

export async function rulesProbe(m) {
  const t0 = performance.now();
  const r = await m.scenario.rulesScenario(m.crypto.ed25519);
  const scenarioMs = Math.round(performance.now() - t0);
  const B = r.bench, texts = r.texts, { canon } = m.canon;
  const people = B.keys.people.map((k) => k.pub), dels = B.keys.delegates.map((k) => k.pub);
  const who = (pub) => {
    if (pub === undefined || pub === null) return pub;
    const i = people.indexOf(pub); if (i >= 0) return 'p' + i;
    const j = dels.indexOf(pub); if (j >= 0) return 'd' + j;
    return pub === B.keys.author.pub ? 'author' : 'other:' + String(pub).slice(0, 12);
  };
  const shown = (p) => p && ({
    name: p.name, size: p.size === undefined ? null : p.size, author: who(p.author), state: p.state, block: p.block,
    electorate: p.electorate === undefined ? null : p.electorate, yes: p.yes === undefined ? null : p.yes, no: p.no === undefined ? null : p.no,
    ends: p.ends === undefined ? null : p.ends, decided: p.decided === undefined ? null : p.decided, at: p.at === undefined ? null : p.at,
  });
  const perNode = [];
  for (const n of B.nodes) perNode.push(await m.scenario.votesOf(n, VOTES));
  const nodesAgree = perNode.every((l) => canon(l) === canon(perNode[0])) && B.nodes.every((n) => n.head.hash === B.a.head.hash && n.head.state === B.a.head.state);
  const proposals = perNode[0].map(shown);
  const endOf = async (n) => canon([n.head, await m.scenario.votesOf(n, VOTES), await n.rules(), await n.charter(), await n.activeList()]);
  const want = await endOf(B.a);

  // a fresh node replays every block; what it reads after each
  const t1 = performance.now();
  const fresh = await m.Node.create({ genesis: B.genesis, crypto: m.crypto.ed25519 });
  const series = [];
  let replayRefused = null, replayDiffers = null, snap = null;
  for (let h = 1; h <= texts.length; h++) {
    const got = await fresh.receive(texts[h - 1]);
    if (!got.ok) { replayRefused = { height: h, why: got.why, text: got.text }; break; }
    const [hh, ss] = r.heads[h - 1].split(' ');
    if (fresh.head.hash !== hh || fresh.head.state !== ss) { replayDiffers = h; break; }
    const blk = m.chain.readBlock(texts[h - 1]).block;
    const list = await fresh.activeList(), count = (await fresh.active()).count, rules = await fresh.rules(), charter = await fresh.charter();
    const versions = {};
    for (const name of RULE_NAMES) {
      const vs = await fresh.versions(name);
      const f = vs === null ? null : vs.find((v) => v.state === 'in force');
      versions[name] = f ? f.version : null;
    }
    series.push({
      h, count, listCount: list.count, active: list.participants.map(who).sort(), open: rules.open.map((v) => v.n), every: rules.every,
      charter: charter === null ? null : charter.version, versions,
      ran: blk.rules === undefined ? [] : blk.rules.map((x) => [x.name, x.ending, x.reason, x.fuel]),
    });
    if (h === SNAP_AT) snap = fresh.snapshotText();
  }
  const replayMs = Math.round(performance.now() - t1);
  const freshEnd = replayRefused === null && replayDiffers === null ? await endOf(fresh) === want : false;

  // a late node from the snapshot of SNAP_AT and the blocks after
  let late = { from: SNAP_AT, refused: null, same: false };
  if (snap !== null) {
    const s = new m.MemoryStorage(); await s.put('snapshot', snap);
    const n = await m.Node.load({ genesis: B.genesis, crypto: m.crypto.ed25519, storage: s });
    late.loadedAt = n.head.height;
    for (let h = n.head.height + 1; h <= texts.length; h++) { const x = await n.receive(texts[h - 1]); if (!x.ok) { late.refused = { height: h, why: x.why }; break; } }
    if (late.refused === null) late.same = await endOf(n) === want;
  }

  // block RULES_AT with its record of the rules changed
  const tamper = { height: RULES_AT, tries: [], headKept: null, genuine: null };
  {
    const n = await m.Node.create({ genesis: B.genesis, crypto: m.crypto.ed25519 });
    for (let h = 1; h < RULES_AT; h++) { const x = await n.receive(texts[h - 1]); if (!x.ok) throw new Error('the tamper node refused block ' + h + ': ' + x.why); }
    const good = texts[RULES_AT - 1], { readBlock, blockHash, blockSigText, blockText } = m.chain;
    const resign = async (change) => { const b = readBlock(good).block; change(b); delete b.sig; b.sig = await B.keys.author.sign(blockSigText(blockHash(b))); return blockText(b); };
    const k = good.indexOf('"rules":[{"digest":"') + 20;
    const hexNext = (c) => '0123456789abcdef'['0123456789abcdef'.indexOf(c) + 1 & 15];
    const variants = [
      ['a rule\'s fuel one more, re-signed by the author', await resign((b) => { b.rules[b.rules.length - 1].fuel += 1; }), 'rules'],
      ['a rule\'s ending made ok, re-signed by the author', await resign((b) => { b.rules[0].ending = 0; b.rules[0].reason = 0; }), 'rules'],
      ['the rules in another order, re-signed by the author', await resign((b) => { b.rules.reverse(); }), 'rules'],
      ['the record removed, re-signed by the author', await resign((b) => { delete b.rules; }), 'rules'],
      ['one character of a rule\'s digest changed, as relayed', k >= 20 ? good.slice(0, k) + hexNext(good[k]) + good.slice(k + 1) : good, 'signature'],
    ];
    const before = n.head;
    for (const [what, text, expect] of variants) {
      const x = await n.receive(text);
      tamper.tries.push({ what, changed: text !== good, ok: x.ok, why: x.why === undefined ? null : x.why, expect });
    }
    tamper.headKept = n.head.hash === before.hash && n.head.height === RULES_AT - 1;
    const g = await n.receive(good);
    tamper.genuine = g.ok && n.head.hash === r.heads[RULES_AT - 1].split(' ')[0];
  }

  // a node with RULES.delayDays 2
  let delay = null;
  if (m.DelayNode) {
    const n = await m.DelayNode.create({ genesis: B.genesis, crypto: m.crypto.ed25519 });
    delay = { refused: null, headHeight: null };
    for (let h = 1; h <= texts.length; h++) {
      const x = await n.receive(texts[h - 1]);
      if (!x.ok) { delay.refused = { height: h, why: x.why, index: x.index === undefined ? null : x.index, field: x.field === undefined ? null : x.field }; break; }
    }
    delay.headHeight = n.head.height;
  }

  return {
    ms: Math.round(performance.now() - t0), scenarioMs, replayMs,
    head: r.head, heads: m.crypto.hash(r.heads.join('\n')), blocks: r.blocks,
    checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => ({ what: c.what, got: c.got, want: c.want })),
    params: { ...B.a.params }, genesis: { day: B.genesis.day, chain: B.genesis.chain, charter: B.genesis.charter },
    roles: { people: people.length, delegates: dels.length },
    nodesAgree, proposals, series, replay: { refused: replayRefused, differs: replayDiffers, end: freshEnd }, late, tamper, delay,
    reads: { weatherBlocks: B.a.read('chain/weather/blocks') ?? null, weatherNow: B.a.read('chain/weather/now') ?? null, spinAt: B.a.read('chain/spin/at') ?? null, faultAt: B.a.read('chain/fault/at') ?? null },
    texts: texts.map((t) => m.crypto.hash(t)),
    blockTexts: texts,
    who: Object.fromEntries([...people.map((p, i) => [p, 'p' + i]), ...dels.map((p, i) => [p, 'd' + i])]),
  };
}
