// The player's limits for the validator agent: DIR/settings.json, beside the key. Written with the
// defaults on the first start; the player edits it. The agent reads it again at every pass (each new
// block, and every half minute in `index.js`), so a change takes effect without a restart: turning it
// off, the judgements a day, the judge and its options. A file that cannot be read or breaks a rule is
// not taken: the settings in force stay, and the agent says so once (one line).
//
//   {
//     "on": true,                 false: no judgement, no vote (the land's seats wait, nobody is punished)
//     "perDay": 50,               judgements a day at most (a day of the agent's clock, UTC); 0: none
//     "parallel": 1,              judgements at once (1 to 8)
//     "land": null,               the land's public key: whose votes this key will sign (for the delegation)
//     "judge": {"kind": "command", "command": "claude", "args": null, "model": null,
//               "timeoutSeconds": 120, "maxBytes": 1048576}
//          or {"kind": "key", "keyEnv": "ANTHROPIC_API_KEY", "keyFile": null, "model": "claude-opus-5-5",
//               "url": "https://api.anthropic.com/v1/messages", "timeoutSeconds": 120, "maxBytes": 1048576},
//     "link": null                the module that links the node to a chain (a path; delivery 9 gives the game's)
//   }
//
//   parseSettings(text)  -> {settings} (every field filled in) | {why}
//   readSettings(dir)    -> {settings, text} | {why, text}
//   writeDefaults(dir)   -> true when the file was made now

import fs from 'node:fs';
import path from 'node:path';
import { COMMAND } from './judge-command.js';
import { API } from './judge-key.js';

export const SETTINGS_FILE = 'settings.json';
export const PER_DAY = 50, PARALLEL_MAX = 8;

const COMMAND_JUDGE = Object.freeze({ kind: 'command', command: COMMAND.command, args: null, model: null, timeoutSeconds: COMMAND.timeoutMs / 1000, maxBytes: COMMAND.maxBytes });
const KEY_JUDGE = Object.freeze({ kind: 'key', keyEnv: API.keyEnv, keyFile: null, model: API.model, url: API.url, timeoutSeconds: API.timeoutMs / 1000, maxBytes: API.maxBytes });
export const DEFAULTS = Object.freeze({ on: true, perDay: PER_DAY, parallel: 1, land: null, judge: COMMAND_JUDGE, link: null });

const isPlain = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const whole = (x, lo, hi) => Number.isSafeInteger(x) && x >= lo && x <= hi;
const text = (x) => typeof x === 'string' && x.length > 0 && x.length <= 4096;

function judgeOf(j) {
  if (j === undefined) return { judge: { ...COMMAND_JUDGE } };
  if (!isPlain(j)) return { why: 'judge is a record' };
  const base = j.kind === 'key' ? KEY_JUDGE : j.kind === 'command' || j.kind === undefined ? COMMAND_JUDGE : null;
  if (base === null) return { why: 'judge.kind is "command" or "key"' };
  for (const k of Object.keys(j)) if (!(k in base)) return { why: 'judge.' + k + ' is not a setting of a judge by ' + base.kind };
  const out = { ...base, ...j, kind: base.kind };
  if (!whole(out.timeoutSeconds, 1, 3600)) return { why: 'judge.timeoutSeconds is a whole number from 1 to 3600' };
  if (!whole(out.maxBytes, 1024, 67108864)) return { why: 'judge.maxBytes is a whole number from 1024 to 67108864' };
  if (out.model !== null && !text(out.model)) return { why: 'judge.model is a name, or null' };
  if (out.kind === 'command') {
    if (!text(out.command)) return { why: 'judge.command is the program to run' };
    if (out.args !== null && !(Array.isArray(out.args) && out.args.length <= 256 && out.args.every((a) => typeof a === 'string' && a.length <= 65536))) return { why: 'judge.args is a list of texts, or null (Claude Code\'s)' };
  } else {
    if (out.keyFile !== null && !text(out.keyFile)) return { why: 'judge.keyFile is a path, or null' };
    if (!text(out.keyEnv)) return { why: 'judge.keyEnv names an environment variable' };
    if (!text(out.url) || !/^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\/)/.test(out.url)) return { why: 'judge.url is an https address (http only on this machine: 127.0.0.1, localhost, [::1])' };
    if (out.model === null) out.model = API.model;
  }
  return { judge: out };
}

export function parseSettings(t) {
  let v;
  try { v = JSON.parse(t); } catch { return { why: 'it is not JSON' }; }
  if (!isPlain(v)) return { why: 'it is not a record' };
  for (const k of Object.keys(v)) if (!(k in DEFAULTS)) return { why: '"' + k.slice(0, 40) + '" is not a setting' };
  const s = { ...DEFAULTS, ...v };
  if (typeof s.on !== 'boolean') return { why: 'on is true or false' };
  if (!whole(s.perDay, 0, 1000000)) return { why: 'perDay is a whole number from 0' };
  if (!whole(s.parallel, 1, PARALLEL_MAX)) return { why: 'parallel is a whole number from 1 to ' + PARALLEL_MAX };
  if (s.land !== null && !(typeof s.land === 'string' && /^[0-9a-f]{64}$/.test(s.land))) return { why: 'land is the land\'s public key (64 hex digits), or null' };
  if (s.link !== null && !text(s.link)) return { why: 'link is a path, or null' };
  const j = judgeOf(v.judge);
  if (j.why) return { why: j.why };
  s.judge = j.judge;
  return { settings: s };
}

export function readSettings(dir) {
  let t;
  try { t = fs.readFileSync(path.join(dir, SETTINGS_FILE), 'utf8'); } catch { return { why: 'it cannot be read', text: null }; }
  const r = parseSettings(t);
  return { ...r, text: t };
}

export function writeDefaults(dir) {
  const file = path.join(dir, SETTINGS_FILE);
  if (fs.existsSync(file)) return false;
  fs.writeFileSync(file, JSON.stringify(DEFAULTS, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  return true;
}
