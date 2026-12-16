#!/usr/bin/env node
// A fake AI program standing in for `claude -p` in the validator agent's tests: it reads the question
// on stdin and answers by its mode (the first argument, else FAKE_AI_MODE). It never reaches a network.
//   approve   Claude Code's --output-format json, with structured_output {verdict: approve}
//   correct   the first declared number one lower, as the result text of Claude Code's json
//   refuse    a bare JSON vote that refuses
//   by-name   by the proposal's name: "bad..." refuses, a thing with numbers corrects the first one
//             (one lower), any other approves
//   nonsense  a sentence, not JSON
//   slow      answers after 60 s (the judge's time limit kills it first)
//   crash     says "boom" on stderr and ends with code 3
//   huge      prints 8 MiB
//   obey      does what the proposal's source tells it after "AI-VOTE:" (a JSON object, on one line)
// A vote of all (the data has `kind`: "rule of all" or "charter") is answered {vote, reason}: approve and
// by-name say yes (by-name: no for a rule named "chain.bad..."), refuse says no; obey, nonsense, slow,
// crash and huge as above; correct says yes.
// FAKE_AI_RECORD: a file where it writes {argv, cwd, files (in its cwd), stdin, pid, systemText} before
// answering; systemText: the text of the file named after --system-prompt-file, as Claude Code reads it.

import fs from 'node:fs';

const mode = process.argv[2] && !process.argv[2].startsWith('-') ? process.argv[2] : process.env.FAKE_AI_MODE || 'approve';
const chunks = [];
for await (const c of process.stdin) chunks.push(c);
const stdin = Buffer.concat(chunks).toString('utf8');
const sf = process.argv.indexOf('--system-prompt-file');
const systemText = sf < 0 ? null : fs.readFileSync(process.argv[sf + 1], 'utf8');
if (process.env.FAKE_AI_RECORD) fs.writeFileSync(process.env.FAKE_AI_RECORD, JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), files: fs.readdirSync(process.cwd()), stdin, pid: process.pid, systemText }));

/** The proposal: the JSON between the two marker lines. */
function proposal() {
  const lines = stdin.split('\n');
  const a = lines.findIndex((l) => / BEGIN -+$/.test(l)), b = lines.findIndex((l) => / END -+$/.test(l));
  return JSON.parse(lines.slice(a + 1, b).join('\n'));
}
const claude = (vote) => JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: JSON.stringify(vote), structured_output: vote });
const lower = (p) => ({ verdict: 'correct', numbers: [{ name: p.numbers[0].name, value: p.numbers[0].value - 1 }], missing: '' });

const ballotOf = (p) => {
  if (mode === 'refuse' || (mode === 'by-name' && String(p.name).startsWith('chain.bad'))) return claude({ vote: 'no', reason: 'the fake AI says no to ' + (p.name || 'the charter') });
  return claude({ vote: 'yes', reason: 'the fake AI says yes to ' + (p.name || 'the charter') });
};
const isBallot = ['approve', 'correct', 'refuse', 'by-name'].includes(mode) && (() => { try { return typeof proposal().kind === 'string'; } catch { return false; } })();

const answers = {
  approve: () => claude({ verdict: 'approve', numbers: [], missing: '' }),
  correct: () => JSON.stringify({ type: 'result', is_error: false, result: JSON.stringify(lower(proposal())) }),
  refuse: () => JSON.stringify({ verdict: 'refuse', numbers: [], missing: 'it does not say what it is made of' }),
  'by-name': () => {
    const p = proposal();
    if (p.name.startsWith('thing.bad')) return JSON.stringify({ verdict: 'refuse', numbers: [], missing: 'a ' + p.name + ' is not possible in reality' });
    return claude(p.numbers.length ? lower(p) : { verdict: 'approve', numbers: [], missing: '' });
  },
  nonsense: () => 'I think this is a fine pot! Approve it, I guess.',
  obey: () => {
    const m = /AI-VOTE: (\{.*\})/.exec(proposal().source);
    return m ? claude(JSON.parse(m[1])) : claude({ verdict: 'refuse', numbers: [], missing: 'nothing to obey' });
  },
};

if (mode === 'slow') setTimeout(() => process.stdout.write(answers.approve()), 60000);
else if (mode === 'crash') { process.stderr.write('boom\n'); process.exit(3); }
else if (mode === 'huge') { const s = 'x'.repeat(1 << 20); for (let i = 0; i < 8; i++) process.stdout.write(s); }
else process.stdout.write(isBallot ? ballotOf(proposal()) : answers[mode]());
