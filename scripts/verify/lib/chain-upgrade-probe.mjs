// Improving what exists (delivery "chain-upgrades", blockchain/CONTRACT.md "A new version"; chain version 2 with
// $FABER), checked the same way in Node and in a browser's worker (chain-money.mjs, part 2). This module imports
// nothing: the caller hands it the chain's modules.
//
//   await upgradeProbe(m)  runs the recorded scenario of blockchain/test/upgrade-scenario.js (three nodes in memory
//                          on a chain whose day is 2 blocks, with the seeds faber and board) and returns what every
//                          engine must give alike: the head, the hash of every block's "hash state", the scenario's
//                          own checks that failed, whether its three nodes end on the same head, balances, supply,
//                          records, versions and inventors. Then checks of its own:
//                          - a fresh node replays every block, at each the author's hash and state digest; what it
//                            reads after each is recorded (series): the supply (earned included), the amounts in
//                            force, every key's balance, every proposal's record (change, replaces, checked: the
//                            fuel of each version on each case, price, jury and votes with their cut marks, state,
//                            ended), every version of each program of the scenario (state, author, numbers, the
//                            length of its source) and its inventor;
//                          - a late node from the replaying node's snapshot of SNAP_AT (the counter's same-behaviour
//                            version checked and waiting for its jury) and the blocks after reaches the same end;
//                          - m.OldNode (blockchain/src whose Purse.priceOf measures the free $FABER in existence, the
//                            rule before this delivery) and m.BoundNode (UPGRADE.caseFuel one more) replay the blocks:
//                            the first each refuses and why;
//                          - from the block texts: every order (its kind, signer by role, program, change, the
//                            count of its cases and their canonical text's length, its receipt's ending, reason and
//                            fuel, and the order's own fuel, orderFuelOf) and the keys whose starting amount each
//                            block creates (a key's first order with no `for`).
// m: {Node, MemoryStorage, canon, crypto, chain, scenario, OldNode?, BoundNode?} (node.js, canon.js, crypto.js,
// chain.js, test/upgrade-scenario.js; the changed copies' node.js). Keys by role (p0..p9, d0, d1).

export const SNAP_AT = 5;          // the counter's same version (proposal 7) checked in block 5, its jury votes in 6
export const NAMES = ['thing.counter', 'chain.sky', 'chain.board', 'thing.pot'];
export const BOUND = { file: 'limits.js', was: 'caseFuel: 1000,', now: 'caseFuel: 1001,' };
export const OLD_RULE = {
  file: 'faber.js',
  was: 'priceOf(price, amounts) { return this.earned() < amounts.young ? 0 : price; }',
  now: 'priceOf(price, amounts) { const t = this.#read(FKEY.totals); return (t === null ? 0 : t.free) < amounts.young ? 0 : price; }',
};

export async function upgradeProbe(m) {
  const t0 = performance.now();
  const r = await m.scenario.upgradeScenario(m.crypto.ed25519);
  const scenarioMs = Math.round(performance.now() - t0);
  const B = r.bench, texts = r.texts, { canon } = m.canon;
  const people = B.keys.people.map((k) => k.pub), dels = (B.keys.delegates || []).map((k) => k.pub);
  const keys = [...people, ...dels], roles = [...people.map((_, i) => 'p' + i), ...dels.map((_, i) => 'd' + i)];
  const who = (pub) => { if (pub === undefined || pub === null) return null; if (pub === 'chain') return 'chain'; const i = keys.indexOf(pub); return i >= 0 ? roles[i] : pub === B.keys.author.pub ? 'author' : 'other:' + String(pub).slice(0, 12); };
  const prog = (p) => { if (typeof p !== 'string') return null; const d = p.indexOf('.'); return d > 0 && keys.includes(p.slice(0, d)) ? who(p.slice(0, d)) + p.slice(d) : p; };
  const opt = (v) => (v === undefined ? null : v);
  const shown = (p) => p && ({
    size: p.size === undefined ? 'thing' : p.size, name: p.name, owner: opt(p.owner), author: who(p.author), state: p.state, block: p.block,
    price: opt(p.price), reward: opt(p.reward), decided: opt(p.decided), at: opt(p.at), ends: opt(p.ends), ended: opt(p.ended),
    review: p.review === true, origin: opt(p.origin), judges: opt(p.judges), applied: opt(p.applied), outcome: opt(p.outcome), cuts: opt(p.cuts),
    planted: opt(p.planted), right: opt(p.right), change: opt(p.change), replaces: opt(p.replaces), checked: opt(p.checked), id: opt(p.id),
    approved: opt(p.approved), yes: opt(p.yes), no: opt(p.no),
    jury: p.jury === undefined ? null : p.jury.map((s) => [who(s.validator), s.drawn, s.vote ? s.vote.block : null, s.vote ? s.vote.verdict : null, s.vote && s.vote.cut !== undefined ? s.vote.cut : null]),
  });
  const read = async (n) => {
    const bal = [];
    for (const k of keys) bal.push(await n.balance(k));
    const count = n.read('~props') === undefined ? 0 : Number(n.read('~props'));
    const props = [];
    for (let i = 1; i <= count; i++) props.push(shown(await n.proposal(i)));
    const versions = {}, inventors = {};
    for (const name of NAMES) {
      versions[name] = ((await n.versions(name)) || []).map((v) => ({ version: v.version, id: v.id, state: v.state, author: who(v.author), numbers: v.numbers === undefined ? null : v.numbers, sourceLength: typeof v.source === 'string' ? v.source.length : null }));
      inventors[name] = who(await n.inventor(name));
    }
    return { supply: await n.supply(), amounts: await n.amounts(), bal, props, versions, inventors };
  };
  const endOf = async (n) => canon([n.head, await read(n)]);
  const ends = [];
  for (const n of B.nodes) ends.push(await endOf(n));
  const nodesAgree = ends.every((e) => e === ends[0]);

  // a fresh node replays every block; what it reads after each
  const t1 = performance.now();
  const fresh = await m.Node.create({ genesis: B.genesis, crypto: m.crypto.ed25519 });
  const series = [{ h: 0, ...(await read(fresh)) }];
  let replayRefused = null, replayDiffers = null, snap = null;
  for (let h = 1; h <= texts.length; h++) {
    const got = await fresh.receive(texts[h - 1]);
    if (!got.ok) { replayRefused = { height: h, why: got.why }; break; }
    const [hh, ss] = r.heads[h - 1].split(' ');
    if (fresh.head.hash !== hh || fresh.head.state !== ss) { replayDiffers = h; break; }
    series.push({ h, ...(await read(fresh)) });
    if (h === SNAP_AT) snap = fresh.snapshotText();
  }
  const replayMs = Math.round(performance.now() - t1);
  const want = ends[0];
  const freshEnd = replayRefused === null && replayDiffers === null ? await endOf(fresh) === want : false;

  // a late node from the snapshot of SNAP_AT and the blocks after
  const late = { from: SNAP_AT, loadedAt: null, refused: null, same: false };
  if (snap !== null) {
    const s = new m.MemoryStorage(); await s.put('snapshot', snap);
    const n = await m.Node.load({ genesis: B.genesis, crypto: m.crypto.ed25519, storage: s });
    late.loadedAt = n.head.height;
    for (let h = n.head.height + 1; h <= texts.length; h++) { const x = await n.receive(texts[h - 1]); if (!x.ok) { late.refused = { height: h, why: x.why }; break; } }
    if (late.refused === null) late.same = await endOf(n) === want;
  }

  // the nodes of the changed copies
  const changed = {};
  for (const [k, N] of [['old', m.OldNode], ['bound', m.BoundNode]]) {
    if (!N) continue;
    const n = await N.create({ genesis: B.genesis, crypto: m.crypto.ed25519 });
    const out = { refused: null, headHeight: null };
    for (let h = 1; h <= texts.length; h++) {
      const x = await n.receive(texts[h - 1]);
      if (!x.ok) { out.refused = { height: h, why: x.why, index: x.index === undefined ? null : x.index, field: x.field === undefined ? null : x.field }; break; }
    }
    out.headHeight = n.head.height;
    changed[k] = out;
  }

  // the orders of the block texts, and the keys whose starting amount each block creates
  const flat = [], starters = [[]], seen = new Set(), delegated = new Set();
  texts.forEach((t, i) => {
    const b = m.chain.readBlock(t).block, st = [];
    b.orders.forEach((o, j) => {
      const rc = b.receipts[j], s = who(o.signer);
      flat.push({
        h: i + 1, i: j, kind: o.kind, signer: s, size: opt(o.size), name: opt(o.name), program: prog(o.program), entry: opt(o.entry), from: opt(o.from), amount: opt(o.amount), proposal: opt(o.proposal),
        change: opt(o.change), cases: Array.isArray(o.cases) ? o.cases.length : null, casesText: Array.isArray(o.cases) ? canon(o.cases).length : null, sourceLength: typeof o.source === 'string' ? o.source.length : null,
        ending: rc.ending, reason: rc.reason, fuel: rc.fuel, base: m.chain.orderFuelOf(o),
      });
      if (o.for === undefined && !delegated.has(s) && !seen.has(s)) { seen.add(s); st.push(s); }
      if (o.kind === 'delegate' && rc.reason === 0) delegated.add(who(o.key));
    });
    starters.push(st);
  });

  const sources = {};
  for (const n of NAMES) sources[n] = ((await fresh.versions(n)) || []).map((v) => v.source);

  return {
    ms: Math.round(performance.now() - t0), scenarioMs, replayMs,
    head: r.head, heads: m.crypto.hash(r.heads.join('\n')), blocks: r.blocks,
    checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => ({ what: c.what, got: c.got, want: c.want })),
    invariants: B.invariants,
    params: { ...B.a.params }, genesis: { day: B.genesis.day, chain: B.genesis.chain, grants: B.genesis.grants === undefined ? null : B.genesis.grants, seeds: B.genesis.seeds.map((s) => s.name) },
    roles, nodesAgree, series, replay: { refused: replayRefused, differs: replayDiffers, end: freshEnd }, late, changed,
    flat, starters, seen: JSON.parse(JSON.stringify(r.seen)), sources,
    texts: texts.map((t) => m.crypto.hash(t)),
  };
}
