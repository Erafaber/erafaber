// What a validator does with a node (blockchain/CONTRACT.md, delivery 4): reads the proposals
// waiting for its vote and sends, for each one once, the vote its judge returns. `judge` is the
// only place an AI is plugged in, and the chain never calls it: a node only receives the signed
// votes. The validator agent (blockchain/agent/: a node, an AI with no tools, a key that only
// votes, limits and silence) is built on voteFields() below; tests use scripted judges.
//
//   await runValidator(node, signer, judge)  -> [{proposal, ok, why?, text?, hash?}] one for every
//                                               proposal judged to a vote, or whose judge failed
//     signer: {pub, sign} (crypto.js): the validator's own key, or the key it delegated its votes to
//     judge(proposal) -> a vote, or null (no vote now: asked again next time); for a review's seat
//       (proposal.review: true) {verdict: 'keep'} | {verdict: 'correct', numbers} | {verdict: 'retire',
//       wrong: 'what is wrong'}; otherwise:
//       {verdict: 'approve'} | {verdict: 'correct', numbers: [{name, value}]} |
//       {verdict: 'refuse', missing: 'what is missing'}
//     proposal: what node.waiting() gives (source, reach, numbers and their directions, depends with
//     the ids and sources of the programs it names, author, drawn: the block of the draw, jury), a copy
//   ok: the vote entered the node's queue (hash: the order's); the chain may still refuse it in its
//   receipt (a seat replaced meanwhile, a delegation withdrawn): read the block, or node.proposal(n).
//   Not ok: why 'judge' (the judge threw: text is its message), 'vote' (what it returned is not a vote
//   of this proposal: text says why; nothing signed), or the queue's word (node.submit).
// A proposal whose vote by this signer is already in the node's queue is not judged again. One
// judge that throws or answers nonsense stops nothing: the next proposal is judged.

import { signOrder, numbersShape } from './chain.js';
import { JUDGE } from './limits.js';

const own = (v, k) => Object.prototype.hasOwnProperty.call(v, k);

/**
 * The fields of the vote order for proposal p (as node.waiting() gives it) of the vote v a judge
 * returned, signed by `pub`: {fields} or {why}. v is checked as the chain checks a vote (verdict,
 * numbers, text) and more: a correction names only numbers p declares, so the chain never refuses
 * it for that (322). Nothing of v but verdict, numbers and missing is kept, and a copy of them.
 */
export function voteFields(p, v, pub) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return { why: 'a vote is a record' };
  // a review's seat (p.review): keep, correct, or retire with `wrong`, the text of what is wrong
  const review = p.review === true, yes = review ? 'keep' : 'approve', no = review ? 'retire' : 'refuse', said = review ? 'wrong' : 'missing';
  const fields = { kind: 'vote', proposal: p.proposal, verdict: v.verdict };
  const numbers = own(v, 'numbers') ? v.numbers : undefined, missing = own(v, said) ? v[said] : undefined;
  if (v.verdict === yes) {
    if (numbers !== undefined || missing !== undefined) return { why: 'an approval carries no numbers and no text' };
  } else if (v.verdict === 'correct') {
    if (missing !== undefined) return { why: 'a correction carries no text' };
    const why = numbersShape(numbers, false);
    if (why) return { why };
    const declared = new Set((p.numbers || []).map((d) => d.name));
    for (const c of numbers) if (!declared.has(c.name)) return { why: 'a correction names only numbers the proposal declares: ' + JSON.stringify(c.name).slice(0, 80) };
    fields.numbers = numbers.map((c) => ({ name: c.name, value: c.value }));
  } else if (v.verdict === no) {
    if (numbers !== undefined) return { why: 'a refusal carries no numbers' };
    if (typeof missing !== 'string' || missing.length < 1 || missing.length > JUDGE.text) return { why: 'a refusal says what is ' + said + ' in 1 to ' + JUDGE.text + ' characters' };
    fields[said] = missing;
  } else return { why: review ? 'a review\'s verdict is keep, correct or retire' : 'a verdict is approve, correct or refuse' };
  if (p.for !== pub) fields.for = p.for;
  return { fields };
}

/**
 * The fields of the ballot order for the vote of all p (as node.ballots() gives it) of the answer b a
 * judge returned ({choice: 'yes' | 'no', reason?}), signed by `pub`: {fields} or {why}. The reason is
 * never part of it: the chain takes the choice only.
 */
export function ballotFields(p, b, pub) {
  if (b === null || typeof b !== 'object' || Array.isArray(b)) return { why: 'a ballot is a record' };
  if (b.choice !== 'yes' && b.choice !== 'no') return { why: 'a ballot\'s choice is yes or no' };
  const fields = { kind: 'ballot', proposal: p.proposal, choice: b.choice };
  if (p.for !== pub) fields.for = p.for;
  return { fields };
}

export async function runValidator(node, signer, judge) {
  const waiting = await node.waiting(signer.pub);
  const queued = await node.queued(signer.pub);
  const sent = new Set(queued.filter((o) => o.kind === 'vote').map((o) => o.proposal));
  let seq = await node.nextSeq(signer.pub);
  const out = [];
  for (const p of waiting) {
    if (sent.has(p.proposal)) continue;
    let v;
    try { v = await judge(JSON.parse(JSON.stringify(p))); } catch (e) {
      out.push({ proposal: p.proposal, ok: false, why: 'judge', text: String(e && e.message !== undefined ? e.message : e).slice(0, 200) });
      continue;
    }
    if (v === null || v === undefined) continue;
    const f = voteFields(p, v, signer.pub);
    if (f.why !== undefined) { out.push({ proposal: p.proposal, ok: false, why: 'vote', text: f.why }); continue; }
    const o = await signOrder(signer, node.genesisHash, seq, f.fields);
    const r = await node.submit(o);
    if (r.ok) seq++;
    out.push({ proposal: p.proposal, ok: r.ok, ...(r.ok ? { hash: r.hash } : { why: r.why }) });
  }
  return out;
}
