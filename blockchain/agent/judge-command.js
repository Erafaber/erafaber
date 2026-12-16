// A judge by command: judge(proposal) -> vote | null, by running the player's own AI program once,
// with no conversation and no tools and a fixed answer shape (docs/DESIGN.md, "The validator is an
// agent of its own"). The default program is Claude Code (`claude -p`, on the player's plan); the
// command line is the player's to change, so another maker's AI program can answer.
//
//   const judge = commandJudge({system, command?, args?, model?, timeoutMs?, maxBytes?})
//     system: the system prompt when a call names none (prompt.js systemPrompt: the charter and the language)
//     command: the program, 'claude' when absent; args: its arguments, claudeArgs({model}) when absent.
//       In args, {system} is the system prompt, {schema} the answer's JSON Schema, {systemFile} and
//       {schemaFile} the paths of files holding them (made only when named, in a directory of their own)
//   await judge(p, {system?})  -> for a jury's seat (node.waiting()) a vote (prompt.js readAnswer), for a
//                      vote of all (node.ballots()) a ballot {choice, reason} (prompt.js readBallot), or null
//                      when what came back is not one; throws a JudgeError (code 'missing', 'timeout',
//                      'too big', 'failed', 'stopped') when the program is not found, runs over the time
//                      limit, prints more than maxBytes, ends badly, or was stopped. system: the system
//                      prompt of this judgement (the agent's, with the charter its node holds now)
//   judge.abort()   stops every judgement running now: each program is killed by its PID (its process
//                   group), its directory removed, and its call throws a JudgeError 'stopped'
//
// The question (prompt.js questionOf: the proposal as untrusted data) goes on the program's stdin.
// The program runs in an empty temporary directory made for it (removed after), so a program that
// loads settings or instructions from where it starts finds none; with a time limit (COMMAND.timeoutMs,
// 120 s) and a bound on the bytes read back (COMMAND.maxBytes), and is killed by its PID (its process
// group where there is one) when over either. Its stderr is kept only for a short error text.

import { spawn as nodeSpawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { questionOf, answerOf } from './prompt.js';

export const COMMAND = Object.freeze({
  command: 'claude',
  timeoutMs: 120000, // a judgement's time, at most
  maxBytes: 1048576, // bytes of stdout read back, at most (an answer is a few hundred)
  stderrBytes: 4096, // bytes of stderr kept for the error text
});

export class JudgeError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/**
 * Claude Code with nothing but the question: print mode, the answer as JSON of the schema, the
 * charter as the whole system prompt, no tools, no MCP server, no session saved, no project or local
 * settings, no slash commands, every permission request denied. Only flags `claude --help` lists
 * (Claude Code 2.1.348). The system prompt (the charter, which is the chain's text) goes through a file
 * (`--system-prompt-file`, which the help names with --system-prompt[-file]), so no text of the chain is
 * ever an argument of the command line; the schema is the agent's own, fixed (prompt.js).
 */
export function claudeArgs({ model = null } = {}) {
  const args = [
    '-p',
    '--output-format', 'json',
    '--json-schema', '{schema}',
    '--system-prompt-file', '{systemFile}',
    '--tools', '',
    '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
    '--no-session-persistence',
    '--setting-sources', 'user',
    '--disable-slash-commands',
    '--permission-mode', 'dontAsk',
  ];
  if (model) args.push('--model', model);
  return args;
}

const printable = (s) => s.replace(/[^\x20-\x7e]+/g, ' ').trim().slice(0, 200);

/** Kills a child and what it started, by PID: its process group, and the child itself (either may be gone already). */
export function kill(child) {
  if (process.platform !== 'win32') { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* no group, or gone */ } }
  if (child.exitCode === null && child.signalCode === null) { try { process.kill(child.pid, 'SIGKILL'); } catch { /* already gone */ } }
}

export function commandJudge({ system: fallback, command = COMMAND.command, args = null, model = null, timeoutMs = COMMAND.timeoutMs, maxBytes = COMMAND.maxBytes, spawn = nodeSpawn, tmp = os.tmpdir() } = {}) {
  if (typeof fallback !== 'string') throw new Error('commandJudge needs the system prompt');
  const template = args === null ? claudeArgs({ model }) : args.slice();
  const live = new Set(); // the judgements running now: their stop()
  const judge = async (p, { system = fallback } = {}) => {
    const q = questionOf(p), schema = JSON.stringify(q.schema);
    const cwd = fs.mkdtempSync(path.join(tmp, 'erafaber-judge-'));
    let files = null;
    const fill = (a) => {
      let s = a.split('{system}').join(system).split('{schema}').join(schema);
      if (s.includes('{systemFile}') || s.includes('{schemaFile}')) {
        if (files === null) {
          const d = fs.mkdtempSync(path.join(tmp, 'erafaber-judge-files-'));
          files = { dir: d, system: path.join(d, 'system.txt'), schema: path.join(d, 'schema.json') };
          fs.writeFileSync(files.system, system, { mode: 0o600 });
          fs.writeFileSync(files.schema, schema, { mode: 0o600 });
        }
        s = s.split('{systemFile}').join(files.system).split('{schemaFile}').join(files.schema);
      }
      return s;
    };
    try {
      const argv = template.map(fill);
      const out = await runOnce(spawn, command, argv, cwd, q.user, timeoutMs, maxBytes, live);
      return q.read(answerOf(out));
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
      if (files !== null) fs.rmSync(files.dir, { recursive: true, force: true });
    }
  };
  judge.kind = 'command';
  judge.command = command;
  judge.abort = () => { for (const stop of [...live]) stop(); };
  return judge;
}

function runOnce(spawn, command, argv, cwd, input, timeoutMs, maxBytes, live) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(command, argv, { cwd, stdio: ['pipe', 'pipe', 'pipe'], detached: process.platform !== 'win32', windowsHide: true, env: process.env });
    } catch (e) {
      reject(new JudgeError('missing', 'the AI program "' + command + '" could not be started: ' + printable(String(e.message))));
      return;
    }
    const chunks = [];
    let bytes = 0, err = '', done = false;
    const finish = (fn, v) => { if (done) return; done = true; clearTimeout(timer); live.delete(stop); kill(child); fn(v); };
    const stop = () => finish(reject, new JudgeError('stopped', 'the judgement was stopped: the AI program "' + command + '" was killed'));
    live.add(stop);
    const timer = setTimeout(() => finish(reject, new JudgeError('timeout', 'the AI program "' + command + '" gave no answer within ' + Math.round(timeoutMs / 1000) + ' s')), timeoutMs);
    child.on('error', (e) => finish(reject, new JudgeError(e.code === 'ENOENT' ? 'missing' : 'failed', e.code === 'ENOENT' ? 'the AI program "' + command + '" was not found' : 'the AI program "' + command + '" could not be started: ' + printable(String(e.message)))));
    child.stdout.on('data', (b) => {
      bytes += b.length;
      if (bytes > maxBytes) { finish(reject, new JudgeError('too big', 'the AI program "' + command + '" printed more than ' + maxBytes + ' bytes')); return; }
      chunks.push(b);
    });
    child.stderr.on('data', (b) => { if (err.length < COMMAND.stderrBytes) err += b.toString('utf8').slice(0, COMMAND.stderrBytes - err.length); });
    child.stdin.on('error', () => { /* the program did not read its input: its answer says the rest */ });
    child.on('close', (code, signal) => {
      if (done) return;
      if (code !== 0) { finish(reject, new JudgeError('failed', 'the AI program "' + command + '" ended with ' + (signal ? 'signal ' + signal : 'code ' + code) + (err.trim() ? ': ' + printable(err) : ''))); return; }
      finish(resolve, Buffer.concat(chunks).toString('utf8'));
    });
    child.stdin.end(input);
  });
}
