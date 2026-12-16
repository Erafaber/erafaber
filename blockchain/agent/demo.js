#!/usr/bin/env node
// The validator agent's demo (npm run chain:demo): one process starts a chain in memory with $FABER and
// four lands, three of them with a validator agent of their own (a directory each, in the system's
// temporary directory, removed at the end). The genesis grants land 0 some free $FABER (the price of its
// proposal: nobody else has free $FABER yet); lands 1, 2 and 3 put their locked starting amounts in
// deposit, which makes them validators, and delegate their votes to their agents' keys; land 0 proposes a
// clay pot with a capacity, paying 10 for each seat drawn; the agents judge it and vote; the demo prints
// each vote, the outcome and the balances (each vote rewarded 10 $FABER, free, to its land), then asks the
// pot in force, through the box, the capacity it holds.
//
//   npm run chain:demo           scripted judges (no AI): approve, and two corrections of the capacity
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

/** The scripted judges of the three agents. */
export const SCRIPTED = [
  () => ({ verdict: 'approve' }),
  () => ({ verdict: 'correct', numbers: [{ name: 'capacity', value: 10 }] }),
  () => ({ verdict: 'correct', numbers: [{ name: 'capacity', value: 11 }] }),
];

/** The free $FABER the genesis grants land 0: the price of its proposal (nobody else has free $FABER yet). */
export const GRANT = 100;

const voteText = (v) => (v.verdict === 'correct' ? 'correct ' + v.numbers.map((n) => n.name + ' = ' + n.value).join(', ') : v.verdict === 'refuse' ? 'refuse: ' + v.missing : v.verdict);

export async function runDemo({ ai = false, out = (l) => process.stdout.write(l + '\n'), blocks = 12 } = {}) {
  const lands = [];
  for (let i = 0; i < 4; i++) lands.push(await ed25519.generate());
  const name = (pub) => 'land ' + lands.findIndex((l) => l.pub === pub);
  const chain = await MemoryChain.create({ name: 'erafaber-demo', author: lands[0], faber: true, grants: [{ to: lands[0].pub, amount: GRANT }] });
  const gh = chain.node.genesisHash;
  const send = async (signer, fields) => chain.send(await signOrder(signer, gh, await chain.node.nextSeq(signer.pub), fields));
  const balances = async (what) => {
    const s = await chain.node.supply();
    out(what + ': ' + (await Promise.all(lands.map(async (l, i) => { const b = await chain.node.balance(l.pub); return 'land ' + i + ' free ' + b.free + ', locked ' + b.locked + ', deposit ' + b.deposit; }))).join('; '));
    out('  $FABER created ' + s.created + ', destroyed ' + s.destroyed + ', in existence ' + s.total + ' = free ' + s.free + ' + locked ' + s.locked + ' + deposits ' + s.deposit);
  };
  out('A chain in memory with $FABER: four lands; lands 1, 2 and 3 have a validator agent (' + (ai ? 'each asks its AI program: ' + DEFAULTS.judge.command + ' -p, no tools' : 'scripted judges') + ').');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-demo-'));
  const agents = [];
  try {
    const A = await chain.node.amounts();
    for (let i = 1; i <= 3; i++) await send(lands[i], { kind: 'deposit', amount: A.start, from: 'locked' });
    await chain.block();
    await balances('the genesis granted land 0 ' + GRANT + ' free $FABER; lands 1, 2 and 3 put their locked starting amounts (' + A.start + ') in deposit and are validators');
    for (let i = 1; i <= 3; i++) {
      const dir = path.join(root, 'land' + i);
      fs.mkdirSync(dir, { mode: 0o700 });
      fs.writeFileSync(path.join(dir, SETTINGS_FILE), JSON.stringify({ ...DEFAULTS, land: lands[i].pub }, null, 2));
      agents.push(await Agent.start({ dir, link: chain.link(), judge: ai ? null : SCRIPTED[i - 1], log: (l) => out('  [agent of land ' + i + '] ' + l) }));
    }
    for (let i = 1; i <= 3; i++) await chain.send(await signDelegation(lands[i], agents[i - 1].request));
    await chain.block();
    out('lands 1, 2 and 3 delegated their votes to their agents\' keys: ' + agents.map((a) => a.status().state).join(', '));
    await send(lands[0], POT);
    out('land 0 proposes thing.pot, a clay pot: capacity ' + POT.numbers[0].value + ' litres (a higher capacity favours its author)');
    let n = null, shown = new Set(), p = null;
    for (let b = 0; b < blocks; b++) {
      await chain.block();
      if (n === null) { const mine = await chain.node.proposalsBy(lands[0].pub); if (mine.length) { n = mine[0]; const q = await chain.node.proposal(n); out('proposal ' + n + ': a jury of ' + q.jury.length + ' drawn; land 0 paid ' + q.price + ' $FABER (destroyed), each vote will earn ' + q.reward); } }
      if (n === null) continue;
      p = await chain.node.proposal(n);
      for (const s of p.jury) if (s.vote && !shown.has(s.validator)) { shown.add(s.validator); out('  ' + name(s.validator) + ' votes ' + voteText(s.vote)); }
      if (p.state !== 'waiting') break;
    }
    if (p === null || p.state === 'waiting') { out('outcome: no decision after ' + blocks + ' blocks'); return { state: p ? p.state : null }; }
    let tail = '';
    if (p.state === 'approved') {
      const v = await chain.node.view('thing.pot', 'view', 'null');
      tail = ' (' + p.approved.map((x) => x.name + ' ' + x.value).join(', ') + '); thing.pot is in force, and its view in the box reads ' + v.result;
    } else if (p.state === 'refused') tail = ': ' + p.jury.filter((s) => s.vote && s.vote.missing).map((s) => s.vote.missing).join(' / ');
    out('outcome: ' + p.state + tail);
    await balances('after the judgement, each vote rewarded ' + p.reward + ' $FABER, free, to its land');
    for (const a of agents) await a.pass();
    return { state: p.state, approved: p.approved || null, votes: p.jury.map((s) => s.vote || null), statuses: agents.map((a) => a.status()), supply: await chain.node.supply(), balances: await Promise.all(lands.map((l) => chain.node.balance(l.pub))) };
  } finally {
    for (const a of agents) await a.stop('the demo ended');
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) await runDemo({ ai: process.argv.includes('--ai') });
