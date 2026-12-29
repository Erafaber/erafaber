#!/usr/bin/env node
// Where the time of a multi-agent run went: per agent, its wall time, the time inside tools and
// its slowest commands, plus how often the test suites were run and what that cost.
//
//   node scripts/agent-times.mjs [DIR] [--top N] [--min SECONDS] [--width N] [--json]
//
// DIR: a folder of agent transcripts (agent-*.jsonl, as Claude Code writes them for a workflow run
// or for a session's subagents). Default: the newest workflow run of this project found under
// ~/.claude/projects/<this folder>/*/subagents/workflows/. Read-only; prints commands truncated
// to 140 characters (--width), without heredoc bodies and a leading "S=...; cd DIR &&", and no tool output. A command run in the background shows only the time until
// it was put there (the transcript does not hold its end): such commands are marked "(bg)".
// "#N" before a slow command is its place among the agent's calls, to tell what ran before what.
// Calls of one message overlap: "in tools" counts each second once, "by tool" adds up the calls of
// each tool. A call's time starts when it was written, so in a batch of edits it includes the
// writing of the ones after it: consecutive overlapping edits are one line, "xN".
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const top = Number(flag('--top', 8));
const min = Number(flag('--min', 20));
const width = Number(flag('--width', 140));
const asJson = argv.includes('--json') && argv.splice(argv.indexOf('--json'), 1).length > 0;

function newestRun() {
  const slug = process.cwd().replace(/[^A-Za-z0-9]/g, '-');
  const base = path.join(os.homedir(), '.claude', 'projects', slug);
  let best = null;
  for (const s of fs.existsSync(base) ? fs.readdirSync(base) : []) {
    const w = path.join(base, s, 'subagents', 'workflows');
    if (!fs.existsSync(w)) continue;
    for (const r of fs.readdirSync(w)) {
      const d = path.join(w, r);
      const m = fs.statSync(d).mtimeMs;
      if (!best || m > best.m) best = { d, m };
    }
  }
  return best && best.d;
}

const dir = argv[0] || newestRun();
if (!dir || !fs.existsSync(dir)) { console.error('agent-times: no transcript folder found; pass one'); process.exit(2); }

const labels = new Map();
const journal = path.join(dir, 'journal.jsonl');
if (fs.existsSync(journal)) {
  for (const line of fs.readFileSync(journal, 'utf8').split('\n')) {
    if (!line) continue;
    try { const j = JSON.parse(line); if (j.type === 'started' && j.agentId) labels.set(j.agentId, j.label || j.phase || ''); } catch { /* a partial last line */ }
  }
}

// Each pattern is tried only at the start of a command segment (after &&, ||, ;, |, a background &
// or a line break, with any mix of leading `(`, `time`, `timeout N` and VAR=value skipped, as in
// `time (timeout 590 npm run verify ...)`; a `cd DIR` is its own segment), so a suite
// named inside a grep, a string or a heredoc, or `node --check scripts/verify/run.mjs`, is not a run.
// A quoted glob ("blockchain/test/*.test.js") is kept, so a full suite run by hand is not a part.
const SUITES = [
  ['npm run test:all (all)', /^npm run test:all\b/],
  ['npm run test:chain (all)', /^npm run test:chain\b|^node --test\b[^|;&]*\s(\.\/)?blockchain\/test\/(\*\.test\.js)?(\s|$)/],
  ['npm run test:real (all)', /^npm run test:real\b|^node --test\b[^|;&]*\s(\.\/)?test\/real\/(\*\.test\.js)?(\s|$)/],
  ['npm test (all)', /^npm (run )?test(?![:\w-])(?!.*--test-name-pattern)|^node --test\b[^|;&]*\s(\.\/)?test\/(\*\.test\.js)?(\s|$)/],
  ['verify --changed', /^npm run (-s |--silent )?verify\b[^|;&]*--changed|^node scripts\/verify\/run\.mjs[^|;&]*--changed/],
  ['verify (all)', /^npm run (-s |--silent )?verify\b(?![^|;&]*--only)|^node scripts\/verify\/run\.mjs(?![^|;&]*--only)/],
  ['verify --only', /^npm run (-s |--silent )?verify\b[^|;&]*--only|^node scripts\/verify\/run\.mjs[^|;&]*--only/],
  ['keepers family (glob)', /^node --test\b[^|;&]*keepers-?[*?]/],
  ['node --test (part)', /^node --test\b/],
  ['random search', /^node\b[^|;&]*\bkeepers-random\.mjs\b/],
  ['measurement', /^node\b[^|;&]*\/(measure|keepers-measure)[\w-]*\.mjs\b/],
];
// A call that ran into the 600 s Bash limit, or that polls or sleeps, is waste to look at first.
const flagOf = (c) => c.s >= 590 ? 'LIMIT' : c.tool === 'Bash' && /\bpgrep -f\b|\bsleep\s+([3-9]\d|\d{3,})\b|\b(until|while)\b[^;]*;\s*do\b[^;]*\bsleep\b/.test(c.what) ? 'POLL' : '';
const segments = (cmd) => cmd.replace(/"([^"]*)"|'([^']*)'/g, (m, a, b) => /[|;&\n]/.test(a ?? b) ? 'Q' : (a ?? b)).split(/&&|\|\||(?<![>&])&(?![&>\d])|[;|\n]/).map((s) => s.trim()
  .replace(/^(?:(?:\(|time\b|timeout\s+\S+|[A-Za-z_][A-Za-z0-9_]*=\S*)\s*)+/, ''));
// Every kind of run in the command, in order. The call's time goes to the first one: the transcript
// holds no time for each, so the others are counted with "sharing a call".
const suitesOf = (cmd) => [...new Set(segments(cmd).filter((s) => !/\s--(help|list)\b/.test(s))
  .map((s) => (SUITES.find(([, re]) => re.test(s)) || [])[0]).filter(Boolean))];

// A Bash command on one line: heredoc bodies left out (they hide the command that follows), line
// breaks kept as ";" so that the commands of later lines are still told apart.
const oneLine = (cmd) => cmd.replace(/\\\n/g, ' ')
  .replace(/(<<-?\s*(['"]?)([A-Za-z_]\w*)\2[^\n]*)\n(?:[\s\S]*?\n)??[ \t]*\3[ \t]*(?=\n|$)/g, '$1')
  .split('\n').map((l) => l.trim()).filter(Boolean).join('; ').replace(/\s+/g, ' ').trim();
// What is printed: without the leading "S=...;" and "cd DIR &&", which say nothing about the time.
const head = (what) => (what.replace(/^(?:(?:[A-Za-z_]\w*=[^\s;&|]*|cd [^\s;&|]+)\s*(?:;|&&)\s*)+/, '') || what).slice(0, width);

// Seconds covered by at least one of the calls.
const covered = (calls) => {
  let s = 0, end = -Infinity;
  for (const c of [...calls].sort((a, b) => a.at - b.at || a.n - b.n)) {
    const to = c.at + c.s * 1000;
    if (to > end) { s += (to - Math.max(c.at, end)) / 1000; end = to; }
  }
  return s;
};
const EDITS = new Set(['Edit', 'Write', 'NotebookEdit']);
function lines(calls) {
  const out = [];
  for (const c of calls) {
    const b = out[out.length - 1], to = c.at + c.s * 1000;
    if (b && EDITS.has(b.tool) && EDITS.has(c.tool) && c.at < b.to && b.at < to) {
      b.at = Math.min(b.at, c.at); b.to = Math.max(b.to, to); b.s = (b.to - b.at) / 1000; b.batch += 1;
    } else out.push({ ...c, to, batch: 1 });
  }
  return out;
}

const agents = [];
for (const f of fs.readdirSync(dir).filter((n) => /^agent-.*\.jsonl$/.test(n)).sort()) {
  const id = f.slice(6, -6);
  let first = null, last = null;
  const open = new Map();
  const calls = [];
  for (const line of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
    if (!line) continue;
    let row; try { row = JSON.parse(line); } catch { continue; }
    const t = row.timestamp ? Date.parse(row.timestamp) : NaN;
    if (!Number.isFinite(t)) continue;
    // The wall starts at the agent's first own message: the rows before it are the context copied
    // in at spawn, whose timestamps can be hours older.
    if (first == null && row.type !== 'assistant') continue;
    if (first == null) first = t;
    last = t;
    const content = row.message && Array.isArray(row.message.content) ? row.message.content : [];
    for (const c of content) {
      if (c.type === 'tool_use') {
        const input = c.input || {};
        const what = c.name === 'Bash' ? String(input.command || '') : c.name === 'Agent' ? String(input.description || '') : String(input.file_path || input.path || input.pattern || input.query || '');
        open.set(c.id, { tool: c.name, what: c.name === 'Bash' ? oneLine(what) : what.replace(/\s+/g, ' ').trim(), at: t, bg: Boolean(input.run_in_background) });
      } else if (c.type === 'tool_result' && open.has(c.tool_use_id)) {
        const u = open.get(c.tool_use_id); open.delete(c.tool_use_id);
        calls.push({ ...u, s: (t - u.at) / 1000, n: calls.length + 1 });
      }
    }
  }
  if (first == null) continue;
  const byTool = {};
  for (const c of calls) byTool[c.tool] = (byTool[c.tool] || 0) + c.s;
  const suites = {};
  for (const c of calls) {
    if (c.tool !== 'Bash') continue;
    for (const [i, s] of suitesOf(c.what).entries()) {
      suites[s] = suites[s] || { runs: 0, s: 0, bg: 0, shared: 0 };
      suites[s].runs += 1; if (i === 0) suites[s].s += c.s; else suites[s].shared += 1; if (c.bg) suites[s].bg += 1;
    }
  }
  const toolS = covered(calls);
  agents.push({
    id, label: labels.get(id) || '', wallS: (last - first) / 1000, toolS, calls: calls.length, byTool, suites,
    slow: lines(calls).filter((c) => c.s >= min).sort((a, b) => b.s - a.s).slice(0, top)
      .map((c) => ({ s: Math.round(c.s), n: c.n, tool: c.tool, batch: c.batch, bg: c.bg, flag: flagOf(c), what: head(c.what) })),
  });
}
agents.sort((a, b) => b.wallS - a.wallS);

if (asJson) { console.log(JSON.stringify({ dir, agents }, null, 1)); process.exit(0); }

const mm = (s) => { const r = Math.round(s); return `${Math.floor(r / 60)}m${String(r % 60).padStart(2, '0')}s`; };
console.log(`agent-times: ${dir}\n`);
const total = {};
for (const a of agents) {
  console.log(`${a.label || a.id}  wall ${mm(a.wallS)}  in tools ${mm(a.toolS)} (${a.calls} calls)  thinking and writing ${mm(Math.max(0, a.wallS - a.toolS))}`);
  const tools = Object.entries(a.byTool).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([n, s]) => `${n} ${mm(s)}`).join(', ');
  if (tools) console.log(`  by tool: ${tools}`);
  for (const [n, v] of Object.entries(a.suites)) {
    console.log(`  ${n}: ${v.runs} run(s), ${mm(v.s)}${v.bg ? ` (${v.bg} in the background, time not counted)` : ''}${v.shared ? ` (${v.shared} sharing a call, time under its first run)` : ''}`);
    total[n] = total[n] || { runs: 0, s: 0 }; total[n].runs += v.runs; total[n].s += v.s;
  }
  for (const c of a.slow) console.log(`  ${String(c.s).padStart(5)} s  #${String(c.n).padEnd(3)} ${c.tool}${c.batch > 1 ? ` x${c.batch}` : ''}${c.bg ? ' (bg)' : ''}${c.flag ? ` [${c.flag}]` : ''}  ${c.what}`);
  console.log('');
}
if (Object.keys(total).length) {
  console.log('suites over the whole run:');
  for (const [n, v] of Object.entries(total)) console.log(`  ${n}: ${v.runs} run(s), ${mm(v.s)}`);
}
