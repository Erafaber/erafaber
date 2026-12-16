// What a validator does with a node (blockchain/CONTRACT.md, delivery 4): reads the proposals
// waiting for its vote and sends, for each one once, the vote its judge returns. `judge` is the
// only place an AI will ever be plugged in, and the chain never calls it: a node only receives the
// signed votes. The validator agent itself (a node, an AI with no tools, a key that signs) is the
// next delivery; tests use scripted judges.
//
//   await runValidator(node, signer, judge)  -> [{proposal, ok, why?, hash?}] one for every vote sent
//     signer: {pub, sign} (crypto.js): the validator's own key, or the key it delegated its votes to
//     judge(proposal) -> a vote, or null (no vote now: asked again next time):
//       {verdict: 'approve'} | {verdict: 'correct', numbers: [{name, value}]} |
//       {verdict: 'refuse', missing: 'what is missing'}
//     proposal: what node.waiting() gives (source, reach, numbers and their directions, depends with
//     the ids and sources of the programs it names, author, drawn: the block of the draw, jury), a copy
// A proposal whose vote by this signer is already in the node's queue is not judged again.

import { signOrder } from './chain.js';

export async function runValidator(node, signer, judge) {
  const waiting = await node.waiting(signer.pub);
  const queued = await node.queued(signer.pub);
  const sent = new Set(queued.filter((o) => o.kind === 'vote').map((o) => o.proposal));
  let seq = await node.nextSeq(signer.pub);
  const out = [];
  for (const p of waiting) {
    if (sent.has(p.proposal)) continue;
    const v = await judge(JSON.parse(JSON.stringify(p)));
    if (v === null || v === undefined) continue;
    const fields = { kind: 'vote', proposal: p.proposal, verdict: v.verdict };
    if (v.numbers !== undefined) fields.numbers = v.numbers;
    if (v.missing !== undefined) fields.missing = v.missing;
    if (p.for !== signer.pub) fields.for = p.for;
    const o = await signOrder(signer, node.genesisHash, seq, fields);
    const r = await node.submit(o);
    if (r.ok) seq++;
    out.push({ proposal: p.proposal, ok: r.ok, ...(r.ok ? { hash: r.hash } : { why: r.why }) });
  }
  return out;
}
