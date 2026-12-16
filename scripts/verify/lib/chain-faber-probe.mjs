// $FABER (delivery "chain-faber", blockchain/CONTRACT.md delivery 6, first half; chain version 2 with the
// seed faber), checked the same way in Node and in a browser's worker (chain-box.mjs, part 9). This module
// imports nothing: the caller hands it the chain's modules.
//
//   await faberProbe(m)   runs the recorded scenario of blockchain/test/faber-scenario.js (three nodes in
//                         memory on a chain whose day is 2 blocks) and returns what every engine must give
//                         alike: the head, the hash of every block's "hash state", the scenario's own
//                         checks that failed, whether its three nodes end on the same head, balances and
//                         supply. Then checks of its own:
//                         - a fresh node replays every block, and after each one gives the author's hash
//                           and state digest; what it reads there is recorded block by block (series): the
//                           supply, the amounts in force, the ~draws count, every key's balance and whether
//                           it is enrolled, every proposal's record (price, reward, jury, votes, decided);
//                         - a late node loaded from the replaying node's snapshot at block SNAP_AT (a
//                           withdrawal waiting, a second deposit made meanwhile) and the blocks after
//                           reaches the same end;
//                         - m.SeatNode (blockchain/src with FIRST.seat 11), m.WaitNode (FIRST.waitDays 8) and
//                           m.YoungNode (FIRST.young 40) replay the blocks: the first each refuses and why
//                           (null: took them all);
//                         - the draw by deposit (judge.js drawByDeposit) against drawModel below, written
//                           here from the rule judge.js states, over DRAW_SEEDS seeds: every u of 0 ..
//                           total - 1 given (`at`), the seats each key holds over all u (exactly k x weight
//                           for a key that does not sit for certain), the same counts with one deposit split
//                           over three keys, and with a key that holds a k-th of the weight or more; then
//                           DRAW_REAL seeds drawn as the chain draws them, their fingerprint;
//                         - a small chain of its own (its genesis grants nothing: delivery chain-review):
//                           a voter's vote of all raises the starting amount to 3,000; once it is in force
//                           three new keys' first orders deposit 3,000, 1,000 and 999 of their locked
//                           starting amounts; their weights (the ceiling 1,000 caps the first).
// m: {Node, MemoryStorage, chain, canon, crypto, scenario, faber, judge, SeatNode?, WaitNode?, YoungNode?}
// (node.js, chain.js, canon.js, crypto.js, test/faber-scenario.js, src/faber.js, src/judge.js; the three
// changed copies' node.js). Keys are shown by role (p0..p9 the participants, d0 d1 the delegated keys).

export const SNAP_AT = 26;     // three withdrawals asked at block 23 wait (paid at 37)
export const PROPOSALS = 10;
export const DRAW_SEEDS = 4;   // seeds whose every u is enumerated
export const DRAW_REAL = 300;  // seeds drawn as the chain draws (u from the seed)
export const DRAW_K = 3;
// candidates of the enumeration: total weight 1800, no key with 3 x weight >= 1800 in A and B
export const DRAW_SETS = {
  A: [['x', 300], ['k1', 200], ['k2', 250], ['k3', 300], ['k4', 350], ['k5', 400]],
  B: [['x1', 100], ['x2', 100], ['x3', 100], ['k1', 200], ['k2', 250], ['k3', 300], ['k4', 350], ['k5', 400]],
  C: [['y', 700], ['k1', 200], ['k2', 250], ['k3', 300], ['k5', 350]],   // y: 3 x 700 >= 1800, sits for certain
};
export const CEILING_GRANTS = [3000, 1000, 999];   // the deposits of the ceiling chain (each from a starting amount of CEILING_START)
export const CEILING_START = 3000;                 // the starting amount the ceiling chain's vote of all puts in force
export const CEILING_BLOCKS = 12;                  // at most this many blocks for that vote to come into force

/**
 * The draw by deposit as judge.js states it, written again here: while some candidate's k x weight reaches
 * the total weight of those left, it sits (in key order) and k and the total shrink; the others are ranked
 * by the first 12 hex digits of SHA-256(key32 + pub) (then the key), key32 the first 32 hex digits of
 * SHA-256("erafaber-chain-seat:v1\n" + seed), laid end to end, each k x weight long; u from 0 to total - 1
 * (SHA-256 of seed "\n" "u" "\n" a, its first 12 hex digits, refused above the last multiple of total)
 * gives the points u, u + total, ...; the candidate under each point sits.
 */
/** The total weight of the candidates left once those that sit for certain are taken out (the range of u). */
export function restTotal(candidates, k) {
  let pool = candidates.slice(), left = k;
  for (;;) {
    const total = pool.reduce((s, c) => s + c.weight, 0);
    const sure = pool.filter((c) => left * c.weight >= total);
    if (sure.length === 0 || left - sure.length === 0) return total;
    left -= sure.length;
    pool = pool.filter((c) => !sure.includes(c));
  }
}

export function drawModel(hash, seed, candidates, k, at = null) {
  if (candidates.length <= k) return candidates.map((c) => c.pub);
  let pool = candidates.slice(), left = k;
  const out = [];
  for (;;) {
    const total = pool.reduce((s, c) => s + c.weight, 0);
    const sure = pool.filter((c) => left * c.weight >= total);
    if (sure.length === 0) break;
    for (const c of sure) out.push(c.pub);
    left -= sure.length;
    pool = pool.filter((c) => !sure.includes(c));
    if (left === 0) return out;
    if (pool.length <= left) return out.concat(pool.map((c) => c.pub));
  }
  const total = pool.reduce((s, c) => s + c.weight, 0);
  const key32 = hash('erafaber-chain-seat:v1\n' + seed).slice(0, 32);
  const ranked = pool.map((c) => [parseInt(hash(key32 + c.pub).slice(0, 12), 16), c]).sort((a, b) => a[0] - b[0] || (a[1].pub < b[1].pub ? -1 : 1)).map((x) => x[1]);
  let u = at;
  if (u === null) {
    const SPAN = 2 ** 48, limit = SPAN - (SPAN % total);
    for (let a = 0; ; a++) { const v = parseInt(hash(seed + '\nu\n' + a).slice(0, 12), 16); if (v < limit) { u = v % total; break; } }
  }
  const lens = ranked.map((c) => left * c.weight);
  for (let j = 0; j < left; j++) {
    const point = u + j * total;
    let i = 0, end = lens[0];
    while (point >= end) { i++; end += lens[i]; }
    out.push(ranked[i].pub);
  }
  return out;
}

export async function faberProbe(m) {
  const t0 = performance.now();
  const r = await m.scenario.faberScenario(m.crypto.ed25519);
  const scenarioMs = Math.round(performance.now() - t0);
  const B = r.bench, texts = r.texts, { canon } = m.canon;
  const people = B.keys.people.map((k) => k.pub), dels = B.keys.delegates.map((k) => k.pub);
  const keys = [...people, ...dels], roles = [...people.map((_, i) => 'p' + i), ...dels.map((_, i) => 'd' + i)];
  const who = (pub) => { if (pub === undefined || pub === null) return null; const i = keys.indexOf(pub); return i >= 0 ? roles[i] : pub === B.keys.author.pub ? 'author' : 'other:' + String(pub).slice(0, 12); };
  const shownProposal = (p) => p && ({
    size: p.size === undefined ? 'thing' : p.size, name: p.name, author: who(p.author), state: p.state, block: p.block,
    price: p.price === undefined ? null : p.price, reward: p.reward === undefined ? null : p.reward,
    decided: p.decided === undefined ? null : p.decided, at: p.at === undefined ? null : p.at, amounts: p.amounts === undefined ? null : p.amounts,
    jury: p.jury === undefined ? null : p.jury.map((s) => [who(s.validator), s.drawn, s.vote ? s.vote.block : null, s.vote && s.vote.by ? who(s.vote.by) : null]),
  });
  const read = async (n) => {
    const bal = [], enrolled = [], props = [];
    for (const k of keys) { bal.push(await n.balance(k)); enrolled.push((await n.validator(k)).enrolled); }
    for (let i = 1; i <= PROPOSALS; i++) props.push(shownProposal(await n.proposal(i)));
    const d = n.read('~draws');
    return { supply: await n.supply(), amounts: await n.amounts(), draws: d === undefined ? 0 : JSON.parse(d), bal, enrolled, props };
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
    if (!got.ok) { replayRefused = { height: h, why: got.why, text: got.text }; break; }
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
  for (const [k, N] of [['seat', m.SeatNode], ['wait', m.WaitNode], ['young', m.YoungNode]]) {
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

  // the draw by deposit, against drawModel
  const t2 = performance.now();
  const H = m.crypto.hash, J = m.judge;
  const cands = (set) => set.map(([pub, weight]) => ({ pub, weight })).sort((a, b) => (a.pub < b.pub ? -1 : 1));
  const draw = { seeds: DRAW_SEEDS, k: DRAW_K, counts: {}, modelDiffers: 0, notK: 0, twice: 0, calls: 0 };
  for (const [name, set] of Object.entries(DRAW_SETS)) {
    const c = cands(set), total = c.reduce((s, x) => s + x.weight, 0), range = restTotal(c, DRAW_K);
    const per = [];
    for (let i = 0; i < DRAW_SEEDS; i++) {
      const seed = H('erafaber-verify-faber-draw:' + i), count = Object.fromEntries(c.map((x) => [x.pub, 0]));
      for (let u = 0; u < range; u++) {
        const got = J.drawByDeposit(seed, c, DRAW_K, u), mod = drawModel(H, seed, c, DRAW_K, u);
        draw.calls++;
        if (got.join() !== mod.join()) draw.modelDiffers++;
        if (got.length !== DRAW_K) draw.notK++;
        if (new Set(got).size !== got.length) draw.twice++;
        for (const p of got) count[p]++;
      }
      per.push(count);
    }
    draw.counts[name] = { total, range, per };
  }
  const real = [];
  let realDiffers = 0;
  const cr = cands(DRAW_SETS.A);
  for (let i = 0; i < DRAW_REAL; i++) {
    const seed = H('erafaber-verify-faber-real:' + i), got = J.drawByDeposit(seed, cr, DRAW_K), mod = drawModel(H, seed, cr, DRAW_K);
    if (got.join() !== mod.join()) realDiffers++;
    real.push(got.join(','));
  }
  draw.real = { n: DRAW_REAL, differs: realDiffers, fingerprint: H(real.join('\n')), seatsOfX: real.filter((s) => s.split(',').includes('x')).length };
  draw.ms = Math.round(performance.now() - t2);

  // a deposit above the ceiling
  const ceiling = {};
  {
    const author = await m.crypto.ed25519.signer(H('erafaber-verify-faber-ceiling-author'));
    const q = [];
    for (let i = 0; i < CEILING_GRANTS.length; i++) q.push(await m.crypto.ed25519.signer(H('erafaber-verify-faber-ceiling:' + i)));
    const voter = await m.crypto.ed25519.signer(H('erafaber-verify-faber-ceiling-voter'));
    const genesis = m.chain.makeGenesis('erafaber-verify-faber-ceiling', author.pub, [m.faber.FABER], { chain: 2, day: 2, charter: 'The ceiling chain of the chain-box scenario.\n' });
    ceiling.genesisGrants = genesis.grants === undefined ? null : genesis.grants;
    const n = await m.Node.create({ genesis, signer: author, crypto: m.crypto.ed25519 });
    ceiling.genesisSupply = await n.supply();
    const put = async (k, fields) => { const s = await n.submit(await m.chain.signOrder(k, n.genesisHash, await n.nextSeq(k.pub), fields)); if (!s.ok) throw new Error('the ceiling chain refused an order: ' + s.why + ' ' + (s.text || '')); };
    // the voter, active by a first order (its starting amount in deposit), alone raises the starting amount by a vote of all (free: the World is young)
    await put(voter, { kind: 'deposit', amount: m.faber.FIRST.start, from: 'locked' });
    await n.author();
    await put(voter, { kind: 'propose', size: 'amounts', amounts: { ...m.faber.FIRST, start: CEILING_START } });
    await n.author();
    const vote = (await n.proposalsBy(voter.pub))[0];
    await put(voter, { kind: 'ballot', proposal: vote, choice: 'yes' });
    for (let b = 0; b < CEILING_BLOCKS && (await n.amounts()).start !== CEILING_START; b++) await n.author();
    ceiling.vote = { state: (await n.proposal(vote)).state, price: (await n.proposal(vote)).price, start: (await n.amounts()).start, height: n.head.height };
    ceiling.beforeSupply = await n.supply();
    for (let i = 0; i < q.length; i++) {
      const o = await m.chain.signOrder(q[i], n.genesisHash, await n.nextSeq(q[i].pub), { kind: 'deposit', amount: CEILING_GRANTS[i], from: 'locked' });
      const s = await n.submit(o);
      if (!s.ok) throw new Error('the ceiling chain refused a deposit: ' + s.why + ' ' + (s.text || ''));
    }
    const blk = await n.author();
    ceiling.reasons = m.chain.readBlock(blk.text).block.receipts.map((x) => x.reason);
    ceiling.balances = [];
    for (const k of q) ceiling.balances.push(await n.balance(k.pub));
    ceiling.enrolled = [];
    for (const k of q) ceiling.enrolled.push((await n.validator(k.pub)).enrolled);
    ceiling.supply = await n.supply();
    ceiling.amounts = await n.amounts();
  }

  return {
    ms: Math.round(performance.now() - t0), scenarioMs, replayMs,
    head: r.head, heads: m.crypto.hash(r.heads.join('\n')), blocks: r.blocks,
    checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => ({ what: c.what, got: c.got, want: c.want })),
    params: { ...B.a.params }, genesis: { day: B.genesis.day, chain: B.genesis.chain, grants: B.genesis.grants === undefined ? null : B.genesis.grants.map((g) => [who(g.to), g.amount]), seeds: B.genesis.seeds.map((s) => s.name) },
    roles, nodesAgree, series, replay: { refused: replayRefused, differs: replayDiffers, end: freshEnd }, late, changed, draw, ceiling,
    texts: texts.map((t) => m.crypto.hash(t)),
    blockTexts: texts,
    who: Object.fromEntries(keys.map((k, i) => [k, roles[i]])),
    authorPub: B.keys.author.pub,
  };
}
