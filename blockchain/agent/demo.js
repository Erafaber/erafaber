#!/usr/bin/env node
// The validator agent's demo (npm run chain:demo): one process starts a chain in memory with $FABER (a day of
// DAY blocks) and four lands, three of them with a validator agent of their own (a directory each, in the
// system's temporary directory, removed at the end). The genesis grants nothing. The four lands put their
// locked starting amounts in deposit, which makes them validators, and lands 1, 2 and 3 delegate their votes
// to their agents' keys. Land 0 proposes a clay pot with a capacity: it costs nothing, the World being young
// (the free $FABER in existence is under `young`); the agents judge it and vote, and each vote is rewarded 10
// $FABER, free, to its land. Land 0 then proposes new amounts (a seat costs 5, and the World is no longer
// young); the lands vote yes. Once they are in force, land 1 asks for a review of the pot and pays its price;
// lands 2 and 3 are its jury, and their agents retire it. At the next block the pot is retired: land 1 gets
// the price back, the three votes that approved the pot are found wrong and each cut 20 $FABER of its
// land's deposit (each land's agent says so), and the pot can no longer be called.
//
//   npm run chain:demo           scripted judges (no AI): approve, two corrections of the capacity, yes to
//                                the amounts, retire on review
//   npm run chain:demo -- --ai   each agent asks the AI program of its settings (Claude Code, `claude -p`
//                                with no tools, on the player's plan): never run by a test or a verifier

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ed25519 } from '../src/crypto.js';
import { signOrder } from '../src/chain.js';
import { MemoryChain } from './link.js';
import { Agent } from './agent.js';
import { signDelegation } from './key.js';
import { DEFAULTS, SETTINGS_FILE } from './settings.js';

export const POT = {
  kind: 'propose',
  name: 'pot',
  era: 2,
  source: `// thing.pot: a clay pot that holds water; each participant fills a pot of their own.
// numbers: capacity, the litres a pot holds (a higher capacity favours the author).
entry fn fill(input) {
  let k = join(["thing.pot/", signer()], "");
  let v = read(k);
  if v == null { v = 0; }
  if v + input.litres > numbers().capacity { fail("the pot is full"); }
  write(k, v + input.litres);
  return v + input.litres;
}
view fn view(state) { return numbers(); }
fn main(input) { return numbers().capacity; }
`,
  reach: { read: ['{owner}/*'], write: ['{owner}/*'] },
  numbers: [{ name: 'capacity', value: 12, favours: 'higher' }],
};

/** The scripted judges of the three agents, for the pot. */
export const SCRIPTED = [
  () => ({ verdict: 'approve' }),
  () => ({ verdict: 'correct', numbers: [{ name: 'capacity', value: 10 }] }),
  () => ({ verdict: 'correct', numbers: [{ name: 'capacity', value: 11 }] }),
];
/** What the scripted judges say on the pot's review, and on a vote of all. */
export const REVIEW_ANSWER = Object.freeze({ verdict: 'retire', wrong: 'unglazed clay fired this low leaks: the pot does not hold water as it says' });
export const BALLOT_ANSWER = Object.freeze({ choice: 'yes', reason: 'the scripted judge approves the new amounts' });
/** The day of the demo's chain, in blocks. */
export const DAY = 2;
/** The amounts land 0 proposes: a seat costs 5, and the World is not young any more. */
export const demoAmounts = (A) => ({ ceiling: A.ceiling, cut: A.cut, deposit: A.deposit, judgements: A.judgements, plant: A.plant, seat: 5, start: A.start, vote: A.vote, waitDays: A.waitDays, young: 0 });

const voteText = (v) => (v.verdict === 'correct' ? 'correct ' + v.numbers.map((n) => n.name + ' = ' + n.value).join(', ') : v.verdict === 'refuse' ? 'refuse: ' + v.missing : v.verdict === 'retire' ? 'retire: ' + v.wrong : v.verdict);
/** The scripted judge of agent i (0, 1, 2): a ballot, a review's seat or the pot. */
const scripted = (i) => (p) => (p.size !== undefined ? { ...BALLOT_ANSWER } : p.review === true ? { ...REVIEW_ANSWER } : SCRIPTED[i]());

export async function runDemo({ ai = false, out = (l) => process.stdout.write(l + '\n'), blocks = 12 } = {}) {
  const lands = [];
  for (let i = 0; i < 4; i++) lands.push(await ed25519.generate());
  const name = (pub) => 'land ' + lands.findIndex((l) => l.pub === pub);
  const chain = await MemoryChain.create({ name: 'erafaber-demo', author: lands[0], faber: true, day: DAY });
  const gh = chain.node.genesisHash, node = chain.node;
  const send = async (signer, fields) => chain.send(await signOrder(signer, gh, await node.nextSeq(signer.pub), fields));
  const balances = async (what) => {
    const s = await node.supply();
    out(what + ': ' + (await Promise.all(lands.map(async (l, i) => { const b = await node.balance(l.pub); return 'land ' + i + ' free ' + b.free + ', locked ' + b.locked + ', deposit ' + b.deposit; }))).join('; '));
    out('  $FABER created ' + s.created + ', destroyed ' + s.destroyed + ', cut ' + s.cut + ', in existence ' + s.total + ' = free ' + s.free + ' + locked ' + s.locked + ' + deposits ' + s.deposit);
  };
  /** Blocks until fn() holds (at most `blocks`): true when it did. */
  const until = async (fn) => { for (let b = 0; b < blocks; b++) { if (await fn()) return true; await chain.block(); } return fn(); };
  /** Prints the votes of proposal n not printed yet. */
  const shown = new Set();
  const votes = async (n) => { const p = await node.proposal(n); for (const s of p.jury) if (s.vote && !shown.has(n + '/' + s.validator)) { shown.add(n + '/' + s.validator); out('  ' + name(s.validator) + ' votes ' + voteText(s.vote)); } return p; };
  out('A chain in memory with $FABER, a day of ' + DAY + ' blocks: four lands; lands 1, 2 and 3 have a validator agent (' + (ai ? 'each asks its AI program: ' + DEFAULTS.judge.command + ' -p, no tools' : 'scripted judges') + ').');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-demo-'));
  const agents = [];
  try {
    const A = await node.amounts();
    for (let i = 0; i < 4; i++) await send(lands[i], { kind: 'deposit', amount: A.start, from: 'locked' });
    await chain.block();
    await balances('the genesis grants nothing; the four lands put their locked starting amounts (' + A.start + ') in deposit and are validators');
    for (let i = 1; i <= 3; i++) {
      const dir = path.join(root, 'land' + i);
      fs.mkdirSync(dir, { mode: 0o700 });
      fs.writeFileSync(path.join(dir, SETTINGS_FILE), JSON.stringify({ ...DEFAULTS, land: lands[i].pub }, null, 2));
      agents.push(await Agent.start({ dir, link: chain.link(), judge: ai ? null : scripted(i - 1), log: (l) => out('  [agent of land ' + i + '] ' + l) }));
    }
    for (let i = 1; i <= 3; i++) await chain.send(await signDelegation(lands[i], agents[i - 1].request));
    await chain.block();
    out('lands 1, 2 and 3 delegated their votes to their agents\' keys: ' + agents.map((a) => a.status().state).join(', '));
    const young = (await node.supply()).earned; // what the World has earned (faber.js): rewards and refunds less prices and cuts
    await send(lands[0], POT);
    await chain.block();
    const n = (await node.proposalsBy(lands[0].pub))[0], q = await node.proposal(n);
    out('land 0 proposes thing.pot, a clay pot: capacity ' + POT.numbers[0].value + ' litres (a higher capacity favours its author); proposal ' + n + ', a jury of ' + q.jury.length + ' drawn');
    out('  it costs land 0 ' + q.price + ' $FABER: the World is young (what it has earned, ' + young + ', under ' + A.young + '); each vote will earn ' + q.reward);
    let p = q;
    await until(async () => { p = await votes(n); return p.state !== 'waiting'; });
    if (p.state === 'waiting') { out('outcome: no decision after ' + blocks + ' blocks'); return { state: p.state }; }
    let tail = '';
    if (p.state === 'approved') {
      const v = await node.view('thing.pot', 'view', 'null');
      tail = ' (' + p.approved.map((x) => x.name + ' ' + x.value).join(', ') + '); thing.pot is in force, and its view in the box reads ' + v.result;
    } else if (p.state === 'refused') tail = ': ' + p.jury.filter((s) => s.vote && s.vote.missing).map((s) => s.vote.missing).join(' / ');
    out('outcome: ' + p.state + tail);
    await balances('after the judgement, each vote rewarded ' + p.reward + ' $FABER, free, to its land');
    const result = { state: p.state, approved: p.approved || null, votes: p.jury.map((s) => s.vote || null) };
    result.afterJudgement = { supply: await node.supply(), balances: await Promise.all(lands.map((l) => node.balance(l.pub))) };
    if (p.state !== 'approved') return { ...result, statuses: agents.map((a) => a.status()) };

    // the amounts: a seat 5, the World no longer young
    const NEW = demoAmounts(A);
    await send(lands[0], { kind: 'propose', size: 'amounts', amounts: NEW });
    await chain.block();
    const m = (await node.proposalsBy(lands[0].pub))[1];
    await send(lands[0], { kind: 'ballot', proposal: m, choice: 'yes' });
    out('land 0 proposes new amounts (a seat costs ' + NEW.seat + ', young ' + NEW.young + ': proposals are paid from now on), proposal ' + m + '; land 0 and the agents vote yes');
    const inForce = await until(async () => (await node.amounts()).version === 1);
    const vm = await node.proposal(m);
    out('outcome: ' + vm.state + ' (' + vm.yes + ' yes of ' + vm.electorate + ')' + (inForce ? ', from block ' + vm.at : ''));
    if (!inForce) return { ...result, statuses: agents.map((a) => a.status()) };

    // the review: land 1 asks, lands 2 and 3 judge
    await send(lands[1], { kind: 'review', program: 'thing.pot' });
    await chain.block();
    const r = (await node.proposalsBy(lands[1].pub))[0], rq = await node.proposal(r);
    out('land 1 asks for a review of thing.pot, proposal ' + r + ': a jury of ' + rq.jury.length + ' (' + rq.jury.map((s) => name(s.validator)).join(' and ') + '; not the pot\'s author, not the one who asks); land 1 paid ' + rq.price + ' $FABER (destroyed)');
    let rv = rq;
    await until(async () => { rv = await votes(r); return rv.applied !== undefined; });
    out('outcome of the review: ' + rv.state + (rv.applied !== undefined ? ', at the start of block ' + rv.applied : ''));
    const called = await node.view('thing.pot', 'view', 'null');
    out('  thing.pot called now: ' + (called.ending === 0 ? called.result : 'refused, reason ' + called.reason + ' (retired)') + '; land 1 got its ' + rv.price + ' back; ' + rv.cuts + ' vote(s) that approved the pot were wrong, each cut ' + NEW.cut + ' $FABER of its land\'s deposit');
    await balances('after the review');
    for (const a of agents) await a.pass();
    return {
      ...result, review: rv, called, statuses: agents.map((a) => a.status()), supply: await node.supply(),
      balances: await Promise.all(lands.map((l) => node.balance(l.pub))), participation: await Promise.all(lands.map((l) => node.participation(l.pub))),
    };
  } finally {
    for (const a of agents) await a.stop('the demo ended');
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) await runDemo({ ai: process.argv.includes('--ai') });
