#!/usr/bin/env node
// PreToolUse hook from .claude/settings.json (Edit|Write|NotebookEdit, every session).
// It acts only inside the verifier roles (play-tester, code-reviewer, re-checker): it refuses a
// file inside this repository. Everyone else passes. Verifiers report; their throwaway files go
// to the scratchpad or the OS temp dir. A settings hook, not a frontmatter hook, because
// frontmatter hooks did not fire for workflow agents (.claude/rules/orchestration.md, rule 11).
// Input: the hook JSON on stdin. Exit 2 with a message on stderr blocks the call.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VERIFIERS = new Set(['play-tester', 'code-reviewer', 're-checker']);

let input;
try { input = JSON.parse(fs.readFileSync(0, 'utf8')); } catch { input = null; }
if (!input || typeof input !== 'object') {
  process.stderr.write('no-project-edits: unreadable hook input, refusing the edit.\n');
  process.exit(2);
}
const role = String(input.agent_type || '').split(':').pop();
if (!VERIFIERS.has(role)) process.exit(0);

const file = input.tool_input?.file_path || input.tool_input?.notebook_path;
if (typeof file !== 'string' || !file) process.exit(0);

const real = (p) => {   // resolves links for the part of the path that exists
  let cur = path.resolve(p), rest = '';
  for (;;) {
    try { return path.join(fs.realpathSync.native(cur), rest); } catch { /* not there yet */ }
    const up = path.dirname(cur);
    if (up === cur) return path.resolve(p);
    rest = path.join(path.basename(cur), rest);
    cur = up;
  }
};
// the repository root is two levels above this file, whatever directory the session started in
const root = real(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'));
const target = real(path.resolve(input.cwd || root, file));
if (target === root || target.startsWith(root + path.sep)) {
  process.stderr.write(`Verifiers do not edit project files (${path.relative(root, target) || '.'}). Report the problem with file, line and the fix; write throwaway files outside the repository.\n`);
  process.exit(2);
}
process.exit(0);
