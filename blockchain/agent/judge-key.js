// A judge by key: the same judge(proposal) -> vote | null over the Anthropic Messages API, with the
// player's own key, through fetch (no dependency): one request, no tools, structured output (the
// request's output_config.format, a JSON Schema: platform.claude.com/docs, "Structured outputs").
//
//   const key = readKey({env, keyEnv?, keyFile?})   the key, from an environment variable (keyEnv,
//                                                   ANTHROPIC_API_KEY when neither is named) or from a file
//                                                   the player names (refused when others may read it)
//   const judge = keyJudge({system, key, model?, url?, timeoutMs?, maxBytes?, fetch?})
//   await judge(p, {system?})  -> a vote (prompt.js readAnswer) for a jury's seat, a ballot {choice,
//                      reason} (prompt.js readBallot) for a vote of all, or null when the answer is not one
//                      (a refusal, an answer cut short, another shape); throws a JudgeError ('service',
//                      'timeout', 'too big', 'unreachable', 'stopped') when the service fails or it was stopped
//   judge.abort()   aborts every request running now (each throws a JudgeError 'stopped')
//
// The key goes only into the request's x-api-key header. It is never logged, never written, never put
// in an error: an error says the HTTP status and the service's error type, nothing of its body.

import fs from 'node:fs';
import { questionOf } from './prompt.js';
import { JudgeError } from './judge-command.js';

export const API = Object.freeze({
  url: 'https://api.anthropic.com/v1/messages',
  version: '2026-10-21', // the anthropic-version header of the docs' examples
  model: 'claude-opus-5-5', // the model the docs advise starting with (Models overview); the player may name another
  maxTokens: 4096,
  timeoutMs: 120000,
  maxBytes: 1048576, // bytes of the answer read back, at most
  keyEnv: 'ANTHROPIC_API_KEY',
});

/** Removes every occurrence of each secret from a text. */
export const redact = (text, secrets) => { let s = String(text); for (const k of secrets) if (k) s = s.split(k).join('[key]'); return s; };

export function readKey({ env = process.env, keyEnv = null, keyFile = null } = {}) {
  if (keyFile !== null) {
    let st;
    try { st = fs.statSync(keyFile); } catch { throw new Error('the key file ' + keyFile + ' cannot be read'); }
    if (process.platform !== 'win32' && (st.mode & 0o077) !== 0) throw new Error('the key file ' + keyFile + ' may be read by others: make it readable by you only (chmod 600)');
    const k = fs.readFileSync(keyFile, 'utf8').trim();
    if (!k) throw new Error('the key file ' + keyFile + ' is empty');
    return k;
  }
  const name = keyEnv || API.keyEnv;
  const k = env[name];
  if (typeof k !== 'string' || !k.trim()) throw new Error('no key: the environment variable ' + name + ' is not set');
  return k.trim();
}

const safeWord = (x) => (typeof x === 'string' && /^[a-z_]{1,40}$/.test(x) ? x : null);

async function readBounded(res, maxBytes) {
  if (!res.body) return '';
  const reader = res.body.getReader(), parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > maxBytes) { try { await reader.cancel(); } catch { /* gone */ } throw new JudgeError('too big', 'the AI service answered more than ' + maxBytes + ' bytes'); }
    parts.push(value);
  }
  return Buffer.concat(parts.map((p) => Buffer.from(p))).toString('utf8');
}

export function keyJudge({ system: fallback, key, model = API.model, url = API.url, timeoutMs = API.timeoutMs, maxBytes = API.maxBytes, fetch = globalThis.fetch } = {}) {
  if (typeof fallback !== 'string') throw new Error('keyJudge needs the system prompt');
  if (typeof key !== 'string' || !key) throw new Error('keyJudge needs a key');
  const live = new Set(); // the AbortControllers of the requests running now
  const judge = async (p, { system = fallback } = {}) => {
    const q = questionOf(p);
    const body = JSON.stringify({
      model,
      max_tokens: API.maxTokens,
      system,
      messages: [{ role: 'user', content: q.user }],
      output_config: { format: { type: 'json_schema', schema: q.schema } },
    });
    const ctl = new AbortController();
    let stopped = false;
    const stop = () => { stopped = true; ctl.abort(); };
    live.add(stop);
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    const ended = () => (stopped ? new JudgeError('stopped', 'the judgement was stopped') : new JudgeError('timeout', 'the AI service gave no answer within ' + Math.round(timeoutMs / 1000) + ' s'));
    let res, text;
    try {
      try {
        res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': API.version }, body, signal: ctl.signal, redirect: 'error' }); // the key never follows a redirect
      } catch (e) {
        if (ctl.signal.aborted) throw ended();
        throw new JudgeError('unreachable', 'the AI service could not be reached (' + (safeWord(e && e.name && e.name.toLowerCase()) || 'error') + ')');
      }
      try { text = await readBounded(res, maxBytes); } catch (e) {
        if (e instanceof JudgeError) throw e;
        if (ctl.signal.aborted) throw ended();
        throw new JudgeError('unreachable', 'the AI service\'s answer was cut off');
      }
    } finally { clearTimeout(timer); live.delete(stop); }
    let v = null;
    try { v = JSON.parse(text); } catch { /* not JSON */ }
    if (!res.ok) {
      const type = v && v.error ? safeWord(v.error.type) : null;
      throw new JudgeError('service', 'the AI service answered ' + res.status + (type ? ' (' + type + ')' : ''));
    }
    if (v === null || typeof v !== 'object' || v.stop_reason !== 'end_turn' || !Array.isArray(v.content)) return null;
    const out = v.content.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('');
    let a;
    try { a = JSON.parse(out); } catch { return null; }
    return q.read(a);
  };
  judge.kind = 'key';
  judge.secrets = [key];
  judge.abort = () => { for (const stop of [...live]) stop(); };
  return judge;
}
