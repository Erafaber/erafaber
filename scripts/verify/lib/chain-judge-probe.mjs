// Proposals and validators of blockchain/ (delivery "chain-validators", blockchain/CONTRACT.md
// delivery 4), checked the same way in Node and in a browser's worker (chain-box.mjs, part 7). This
// module imports nothing: the caller hands it the chain's modules.
//
//   await judgeProbe(m)   runs the recorded judgement scenario of blockchain/test/judge-scenario.js
//                         (three nodes in memory, a real day in blocks) and returns what every engine
//                         must give alike: the head, the hash of every block's "hash state", the
//                         scenario's own checks that failed, every proposal as each of the three nodes
//                         keeps it (state, jury with the block of each seat's draw, votes and who
//                         signed them, approved numbers, texts of what is missing), the versions of
//                         every thing, the blocks that drew. Then two checks of its own on the
//                         author's blocks: a fresh fourth node replays every block before the day and
//                         must give the author's hash and state digest at each; and the first block
//                         that draws, offered with its draw removed or signed by another participant
//                         (re-signed by the author) and with its draw changed as relayed, is refused
//                         each time without moving the head, then taken as made, the same jury drawn.
// m: {Node, chain, canon, crypto, judge} (node.js, chain.js, canon.js, crypto.js, test/judge-scenario.js).
// Keys are shown by role (p0..p7 the participants, d0 d1 the delegated keys, author the block author).

export const THINGS = ['board', 'counter', 'pair', 'pair2', 'pair3', 'wall', 'spam', 'relay', 'note', 'tenth'];

export async function judgeProbe(m) {
  const t0 = performance.now();
  const r = await m.judge.judgeScenario(m.crypto.ed25519);
  const scenarioMs = Math.round(performance.now() - t0);
  const B = r.bench;
  const people = B.keys.people.map((k) => k.pub), dels = B.keys.delegates.map((k) => k.pub);
  const who = (pub) => {
    if (pub === undefined || pub === null) return pub;
    const i = people.indexOf(pub); if (i >= 0) return 'p' + i;
    const j = dels.indexOf(pub); if (j >= 0) return 'd' + j;
    return pub === B.keys.author.pub ? 'author' : 'other:' + String(pub).slice(0, 12);
  };
  const shownProposal = (p) => p && ({
    name: p.name, author: who(p.author), state: p.state, block: p.block, decided: p.decided === undefined ? null : p.decided,
    numbers: p.numbers, approved: p.approved === undefined ? null : p.approved, id: p.id,
    depends: (p.depends || []).map((d) => d.name),
    jury: (p.jury || []).map((s) => ({ v: who(s.validator), drawn: s.drawn, vote: s.vote ? { verdict: s.vote.verdict, by: s.vote.by === undefined ? null : who(s.vote.by), block: s.vote.block, numbers: s.vote.numbers || null, missing: s.vote.missing === undefined ? null : s.vote.missing } : null })),
  });
  // every proposal, as each of the three nodes keeps it
  const perNode = [];
  for (const n of B.nodes) {
    const list = [];
    for (let k = 1; k < 1000; k++) { const p = await n.proposal(k); if (p === null) break; list.push(p); }
    perNode.push(list);
  }
  const proposals = perNode[0].map(shownProposal);
  const nodesAgree = perNode.every((l) => m.canon.canon(l) === m.canon.canon(perNode[0])) && B.nodes.every((n) => n.head.hash === B.a.head.hash && n.head.state === B.a.head.state);
  const versions = {};
  for (const t of THINGS) {
    const vs = await B.a.versions('thing.' + t);
    versions[t] = vs === null ? null : vs.map((v) => ({ version: v.version, state: v.state, author: who(v.author), numbers: v.numbers === undefined ? null : v.numbers, id: v.id }));
  }
  const views = {
    boardLimits: (await B.a.view('thing.board', 'limits', '0', people[3])).result,
  };
  const validators = [];
  for (const pub of [...people, ...dels]) { const v = await B.a.validator(pub); validators.push({ who: who(pub), enrolled: v.enrolled, delegate: who(v.delegate), delegateOf: who(v.delegateOf) }); }

  // a fresh fourth node replays every block before the day
  const t1 = performance.now();
  const fresh = await m.Node.create({ genesis: B.genesis, crypto: m.crypto.ed25519 });
  let replayed = 0, replayRefused = null, replayDiffers = null;
  for (let h = 1; h <= B.heads.length; h++) {
    const text = B.a.blockText(h);
    if (text === undefined) break;
    const [hh, ss] = B.heads[h - 1].split(' ');
    const got = await fresh.receive(text);
    if (!got.ok) { replayRefused = { height: h, why: got.why, text: got.text }; break; }
    if (got.hash !== hh) break;   // the day began here: B.heads[h - 1] is a block after it
    if (fresh.head.state !== ss) { replayDiffers = h; break; }
    replayed = h;
  }
  const replayMs = Math.round(performance.now() - t1);

  // the first block that draws, its draw changed
  const at = r.draws[0];
  const drawTamper = { height: at, tries: [], headKept: null, genuine: null, jurySame: null };
  if (at !== undefined && at <= replayed) {
    const node = await m.Node.create({ genesis: B.genesis, crypto: m.crypto.ed25519 });
    for (let h = 1; h < at; h++) { const x = await node.receive(B.a.blockText(h)); if (!x.ok) throw new Error('the fifth node refused block ' + h + ': ' + x.why); }
    const good = B.a.blockText(at), { canon, parseCanon } = m.canon, { blockHash, blockSigText, drawText } = m.chain;
    const gh = B.gh;
    const resign = async (change) => { const b = parseCanon(good); await change(b); b.sig = await B.keys.author.sign(blockSigText(blockHash(b))); return canon(b); };
    const hexNext = (c) => '0123456789abcdef'['0123456789abcdef'.indexOf(c) + 1 & 15];
    const k = good.indexOf('"draw":"') + 8;
    const variants = [
      ['the draw removed, re-signed by the author', await resign((b) => { delete b.draw; }), 'draw'],
      ['the draw signed by another participant, re-signed by the author', await resign(async (b) => { b.draw = await B.keys.people[7].sign(drawText(gh, at)); }), 'draw'],
      ['the draw of the next height, re-signed by the author', await resign(async (b) => { b.draw = await B.keys.author.sign(drawText(gh, at + 1)); }), 'draw'],
      ['one character of the draw changed, as relayed', k >= 8 ? good.slice(0, k) + hexNext(good[k]) + good.slice(k + 1) : good, 'signature'],
    ];
    const before = node.head;
    for (const [what, text, expect] of variants) {
      const x = await node.receive(text);
      drawTamper.tries.push({ what, changed: text !== good, ok: x.ok, why: x.why === undefined ? null : x.why, expect });
    }
    drawTamper.headKept = node.head.hash === before.hash && node.head.height === at - 1;
    const g = await node.receive(good);
    drawTamper.genuine = g.ok && node.head.hash === B.heads[at - 1].split(' ')[0];
    // the jury of every proposal drawn in that block: the same as the author's
    const drawnHere = perNode[0].filter((p) => p.block === at);
    let same = drawnHere.length > 0;
    for (const p of drawnHere) {
      const q = await node.proposal(perNode[0].indexOf(p) + 1);
      const firstSeats = p.jury.filter((s) => s.drawn === at).map((s) => s.validator);
      if (!q || q.jury.map((s) => s.validator).join(',') !== firstSeats.join(',')) same = false;
    }
    drawTamper.jurySame = same;
    drawTamper.proposals = drawnHere.map((p) => perNode[0].indexOf(p) + 1);
  }

  return {
    ms: Math.round(performance.now() - t0), scenarioMs, replayMs,
    head: r.head, heads: m.crypto.hash(r.heads.join('\n')), blocks: r.blocks,
    checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => ({ what: c.what, got: c.got, want: c.want })),
    draws: r.draws, proposals, nodesAgree, versions, views, validators,
    replay: { replayed, refused: replayRefused, differs: replayDiffers }, drawTamper,
  };
}
