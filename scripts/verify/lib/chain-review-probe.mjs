// Review, the cut for a wrong vote and planted proposals (delivery "chain-review", blockchain/CONTRACT.md
// delivery 6, second half; chain version 2 with the seed faber), checked the same way in Node and in a
// browser's worker (chain-money.mjs). This module imports nothing: the caller hands it the chain's modules.
//
//   await reviewProbe(m)  runs the recorded scenario of blockchain/test/review-scenario.js (three nodes in
//                         memory on a chain whose day is 2 blocks and whose genesis grants nothing) and
//                         returns what every engine must give alike: the head, the hash of every block's
//                         "hash state", the scenario's own checks that failed, whether its three nodes end
//                         on the same head, balances, supply, records and cuts. Then checks of its own:
//                         - a fresh node replays every block, and after each one gives the author's hash
//                           and state digest; what it reads there is recorded block by block (series): the
//                           supply (created, destroyed, cut, each kind), the amounts in force, every key's
//                           balance (cuts and lost included) and whether it is enrolled, every proposal's
//                           record (price, reward, jury and votes with their cut marks, state, outcome,
//                           judges, applied, planted);
//                         - a late node loaded from the replaying node's snapshot at SNAP_AT (R2, the jar's
//                           review, decided retire and not yet in effect) and the blocks after reaches the
//                           same end;
//                         - m.YoungNode (blockchain/src with FIRST.young YOUNG_COPY) replays the blocks: the
//                           first it refuses and why (null: took them all);
//                         - at the end, every version of each thing the scenario reviewed (state, numbers).
// m: {Node, MemoryStorage, canon, crypto, scenario, YoungNode?} (node.js, canon.js, crypto.js,
// test/review-scenario.js; the changed copy's node.js). Keys are shown by role (p0..p9 the participants,
// d0.. the delegated keys).

export const SNAP_AT = 12;      // R2 (the jar) decided retire in block 12, in effect from 13
export const YOUNG_COPY = 40;   // FIRST.young of the changed copy (the first amounts say 1,000)
export const THINGS = ['pot', 'jar', 'mug', 'bowl', 'cup', 'plate', 'tray'];

export async function reviewProbe(m) {
  const t0 = performance.now();
  const r = await m.scenario.reviewScenario(m.crypto.ed25519);
  const scenarioMs = Math.round(performance.now() - t0);
  const B = r.bench, texts = r.texts, { canon } = m.canon;
  const people = B.keys.people.map((k) => k.pub), dels = (B.keys.delegates || []).map((k) => k.pub);
  const keys = [...people, ...dels], roles = [...people.map((_, i) => 'p' + i), ...dels.map((_, i) => 'd' + i)];
  const who = (pub) => { if (pub === undefined || pub === null) return null; const i = keys.indexOf(pub); return i >= 0 ? roles[i] : pub === B.keys.author.pub ? 'author' : 'other:' + String(pub).slice(0, 12); };
  const opt = (v) => (v === undefined ? null : v);
  const shown = (p) => p && ({
    size: p.size === undefined ? 'thing' : p.size, name: p.name, author: who(p.author), state: p.state, block: p.block,
    price: opt(p.price), reward: opt(p.reward), decided: opt(p.decided), at: opt(p.at), ends: opt(p.ends),
    review: p.review === true, origin: opt(p.origin), judges: opt(p.judges), applied: opt(p.applied), outcome: opt(p.outcome), cuts: opt(p.cuts),
    thingAuthor: p.thingAuthor === undefined ? null : who(p.thingAuthor), planted: opt(p.planted), right: opt(p.right),
    approved: opt(p.approved), numbers: opt(p.numbers), amounts: opt(p.amounts),
    jury: p.jury === undefined ? null : p.jury.map((s) => [who(s.validator), s.drawn, s.vote ? s.vote.block : null, s.vote ? s.vote.verdict : null, s.vote && s.vote.cut !== undefined ? s.vote.cut : null, s.vote && s.vote.by ? who(s.vote.by) : null]),
  });
  const read = async (n) => {
    const bal = [], enrolled = [];
    for (const k of keys) { bal.push(await n.balance(k)); enrolled.push((await n.validator(k)).enrolled); }
    const count = n.read('~props') === undefined ? 0 : Number(n.read('~props'));
    const props = [];
    for (let i = 1; i <= count; i++) props.push(shown(await n.proposal(i)));
    return { supply: await n.supply(), amounts: await n.amounts(), bal, enrolled, props };
  };
  const endOf = async (n) => {
    const cuts = [];
    for (const k of people) cuts.push((await n.participation(k)).cuts);
    return canon([n.head, await read(n), cuts]);
  };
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
    if (!got.ok) { replayRefused = { height: h, why: got.why, text: got.text }; break; }
    const [hh, ss] = r.heads[h - 1].split(' ');
    if (fresh.head.hash !== hh || fresh.head.state !== ss) { replayDiffers = h; break; }
    series.push({ h, ...(await read(fresh)) });
    if (h === SNAP_AT) snap = fresh.snapshotText();
  }
  const replayMs = Math.round(performance.now() - t1);
  const want = ends[0];
  const freshEnd = replayRefused === null && replayDiffers === null ? await endOf(fresh) === want : false;
  const cuts = [];
  for (const k of people) cuts.push((await fresh.participation(k)).cuts);

  // a late node from the snapshot of SNAP_AT and the blocks after
  const late = { from: SNAP_AT, loadedAt: null, refused: null, same: false };
  if (snap !== null) {
    const s = new m.MemoryStorage(); await s.put('snapshot', snap);
    const n = await m.Node.load({ genesis: B.genesis, crypto: m.crypto.ed25519, storage: s });
    late.loadedAt = n.head.height;
    for (let h = n.head.height + 1; h <= texts.length; h++) { const x = await n.receive(texts[h - 1]); if (!x.ok) { late.refused = { height: h, why: x.why }; break; } }
    if (late.refused === null) late.same = await endOf(n) === want;
  }

  // the node of the changed copy
  const changed = {};
  if (m.YoungNode) {
    const n = await m.YoungNode.create({ genesis: B.genesis, crypto: m.crypto.ed25519 });
    const out = { refused: null, headHeight: null };
    for (let h = 1; h <= texts.length; h++) {
      const x = await n.receive(texts[h - 1]);
      if (!x.ok) { out.refused = { height: h, why: x.why, index: x.index === undefined ? null : x.index, field: x.field === undefined ? null : x.field }; break; }
    }
    out.headHeight = n.head.height;
    changed.young = out;
  }

  // the versions of every thing reviewed, at the end
  const versions = {};
  for (const t of THINGS) versions[t] = (await fresh.versions('thing.' + t)).map((v) => ({ version: v.version, state: v.state, numbers: v.numbers === undefined ? null : v.numbers, author: who(v.author) }));

  return {
    ms: Math.round(performance.now() - t0), scenarioMs, replayMs,
    head: r.head, heads: m.crypto.hash(r.heads.join('\n')), blocks: r.blocks, at: r.at,
    checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => ({ what: c.what, got: c.got, want: c.want })),
    invariants: B.invariants,
    params: { ...B.a.params }, genesis: { day: B.genesis.day, chain: B.genesis.chain, grants: B.genesis.grants === undefined ? null : B.genesis.grants, seeds: B.genesis.seeds.map((s) => s.name) },
    roles, nodesAgree, series, cuts, replay: { refused: replayRefused, differs: replayDiffers, end: freshEnd }, late, changed, versions,
    texts: texts.map((t) => m.crypto.hash(t)),
    blockTexts: texts,
    who: Object.fromEntries(keys.map((k, i) => [k, roles[i]])),
    authorPub: B.keys.author.pub,
  };
}
