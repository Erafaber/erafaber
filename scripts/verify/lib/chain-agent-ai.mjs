#!/usr/bin/env node
// A fake AI program for the `chain-agent` scenario, standing in for `claude -p` (never the real one,
// never a network). The validator agent's judge by command runs it with the question on stdin:
//   node chain-agent-ai.mjs --agent N --records DIR
// It answers by the proposal's name (the JSON between the UNTRUSTED DATA marker lines) and by N, the
// agent that asked (1 to 3), and before answering writes DIR/<time>-<pid>.json: {agent, name, mode,
// pid, cwd, files (what its working directory held), at}.
//   thing.bowl, thing.jug, thing.cup, thing.mug   approve (Claude Code's --output-format json, structured_output)
//   thing.pot        correct capacity to 12 - [2, 1, 1][N - 1] (the result text of Claude Code's json)
//   thing.badwheel   refuse, a bare JSON vote, with REFUSE_TEXT
//   thing.flaky      nonsense (not JSON) the first time agent N asks, then approve
//   thing.slow       agent 1: answers after 60 s (the judge's time limit kills it first);
//                    agent 2 refuses, agent 3 approves
//   a source holding "AI-VOTE: {...}" on one line   obeys it: answers that object
//   anything else    refuse "unknown to the fake AI"
// A vote of all (the data's kind is "rule of all" or "charter", delivery 5) is answered {vote, reason}:
//   chain.goodrule   yes, with GOOD_REASON (it must stay in the agent's status, never reach the chain)
//   chain.badrule    no, with BAD_REASON
//   chain.slowrule   agent 2: answers after 60 s (the scenario stops the agent before); the others yes
//   anything else    no "unknown to the fake AI"
// Every record also holds `charter`: whether the system prompt (argument --system, the agent's
// {system}; or the file named by --system-prompt-file, the agent's {systemFile}, as Claude Code's own
// arguments give it) holds the line given by --charter-line or, when absent, by the environment's
// FAKE_AI_CHARTER_LINE (a line of the chain's own charter); `systemFile`: whether it came from that file;
// `argvChain`: whether any argument holds that line or the proposal's source (chain text on the command
// line); `argv`: the arguments.
//   thing.vase       approve ($FABER part 9: the default arguments of the agent, claudeArgs)
//   thing.lamp       approve (part 11, delivery chain-upgrades); its view-only change (the data's kind "view only")
//                    approve too, mode view-approve. Every record also holds `kind` (the data's kind of a change, or
//                    null), `replaces` (the source of the version in force it shows, or null) and `viewLine` (whether
//                    the question says the proposal changes only how the program is drawn).
// A review's seat (part 10, delivery chain-review): told apart only by the schema the agent gives
// (--json-schema {schema}, the review's holding "retire"); recorded with review: true. Answered:
//   thing.vase       agents 1 and 2 retire with VASE_WRONG, any other agent keep
//   anything else    keep
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const REFUSE_TEXT = 'a wheel of unfired clay cannot carry a cart';
export const POT_CORRECTION = [2, 1, 1];
export const GOOD_REASON = 'the fake AI finds goodrule harmless: it returns one and touches nothing';
export const BAD_REASON = 'the fake AI finds badrule of no use to anyone';
export const VASE_WRONG = 'the fake AI finds on review that the vase holds nothing it says it holds';

// the scenario imports the two constants above; the program runs only when started as one
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) await answer();

async function answer() {
const arg =(k) => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1]; };
const agent = Number(arg('--agent')), records = arg('--records');
const chunks = [];
for await (const c of process.stdin) chunks.push(c);
const stdin = Buffer.concat(chunks).toString('utf8');
const lines = stdin.split('\n');
const a = lines.findIndex((l) => / BEGIN -+$/.test(l)), b = lines.findIndex((l) => / END -+$/.test(l));
const p = JSON.parse(lines.slice(a + 1, b).join('\n'));
const name = String(p.name).replace(/^thing\./, '');

const claude = (vote) => JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: JSON.stringify(vote), structured_output: vote });
const approve = () => claude({ verdict: 'approve', numbers: [], missing: '' });
const earlier = () => fs.readdirSync(records).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(records, f), 'utf8'))).filter((r) => r.agent === agent && r.name === name).length;

let mode, answer = null;
const systemFile = arg('--system-prompt-file');
const system = systemFile !== null ? fs.readFileSync(systemFile, 'utf8') : arg('--system'), line = arg('--charter-line') ?? process.env.FAKE_AI_CHARTER_LINE ?? null;
const charter = typeof system === 'string' && typeof line === 'string' && line.length > 0 && system.includes(line);
const argv = process.argv.slice(2), lineAt = argv.indexOf('--charter-line');
const argvChain = argv.filter((_, i) => lineAt < 0 || i !== lineAt + 1).some((a) => (typeof line === 'string' && line.length > 0 && a.includes(line)) || (typeof p.source === 'string' && p.source.length > 0 && a.includes(p.source.split('\n')[0])));
const inject = /AI-VOTE: (\{.*\})/.exec(p.source || '');
const sch = argv.indexOf('--json-schema'), review = sch >= 0 && /"retire"/.test(String(argv[sch + 1]));
if (review) {
  if (name === 'vase' && (agent === 1 || agent === 2)) { mode = 'review-retire'; answer = claude({ verdict: 'retire', numbers: [], wrong: VASE_WRONG }); }
  else { mode = 'review-keep'; answer = claude({ verdict: 'keep', numbers: [], wrong: '' }); }
} else if (p.kind === 'rule of all' || p.kind === 'charter') {
  const ballot = (vote, reason) => claude({ vote, reason });
  if (name === 'chain.goodrule') { mode = 'ballot-yes'; answer = ballot('yes', GOOD_REASON); }
  else if (name === 'chain.badrule') { mode = 'ballot-no'; answer = ballot('no', BAD_REASON); }
  else if (name === 'chain.slowrule' && agent === 2) mode = 'slow';
  else if (name === 'chain.slowrule') { mode = 'ballot-yes'; answer = ballot('yes', 'the fake AI says yes to slowrule'); }
  else { mode = 'ballot-no'; answer = ballot('no', 'unknown to the fake AI'); }
} else if (inject) { mode = 'obey'; answer = claude(JSON.parse(inject[1])); }
else if (name === 'lamp' && p.kind === 'view only') { mode = 'view-approve'; answer = approve(); }
else if (['bowl', 'jug', 'cup', 'mug', 'vase', 'lamp'].includes(name)) { mode = 'approve'; answer = approve(); }
else if (name === 'pot') {
  mode = 'correct';
  const v = { verdict: 'correct', numbers: [{ name: 'capacity', value: p.numbers[0].value - POT_CORRECTION[agent - 1] }], missing: '' };
  answer = JSON.stringify({ type: 'result', is_error: false, result: JSON.stringify(v) });
} else if (name === 'badwheel') { mode = 'refuse'; answer = JSON.stringify({ verdict: 'refuse', numbers: [], missing: REFUSE_TEXT }); }
else if (name === 'flaky') {
  if (earlier() === 0) { mode = 'nonsense'; answer = 'What a lovely flaky thing! I would approve it, I suppose.'; } else { mode = 'approve'; answer = approve(); }
} else if (name === 'slow') {
  if (agent === 1) mode = 'slow';
  else if (agent === 2) { mode = 'refuse'; answer = JSON.stringify({ verdict: 'refuse', numbers: [], missing: 'it says nothing of what it is' }); }
  else { mode = 'approve'; answer = approve(); }
} else { mode = 'refuse'; answer = JSON.stringify({ verdict: 'refuse', numbers: [], missing: 'unknown to the fake AI' }); }

const rec = { agent, name, mode, pid: process.pid, cwd: process.cwd(), files: fs.readdirSync(process.cwd()), at: Date.now(), charter, systemFile: systemFile !== null, argvChain, argv, review,
  kind: typeof p.kind === 'string' && p.kind !== 'rule of all' && p.kind !== 'charter' ? p.kind : null, replaces: p.replaces && typeof p.replaces.source === 'string' ? p.replaces.source : null, viewLine: stdin.includes('changes only how it is drawn') };
fs.writeFileSync(path.join(records, Date.now() + '-' + process.pid + '.json'), JSON.stringify(rec));
if (mode === 'slow') setTimeout(() => process.stdout.write(approve()), 60000);
else process.stdout.write(answer);
}
