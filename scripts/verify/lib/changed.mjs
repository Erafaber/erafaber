// Which scenarios a change needs (run.mjs --changed; NOTES.md "The verification suite by what changed").
// The old game loads nothing of blockchain/ but the two files of TABLES (test/verify-changed.test.js fails
// if that stops being true), and the new site is played by the chain's own scenarios. So a change of
// blockchain/ but for those two, of its scenarios, of documents and of REPORTS alone cannot change what the
// other scenarios check: only the chain ones and determinism run. Any other file, nothing changed, or git not
// answering: every scenario. The list below is of what may be left out, never of what must run,
// so a new folder or file is covered without anyone adding it here.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

/** Files of the blockchain folder and of its scenarios. */
const CHAIN_FILES = [/^blockchain\//, /^scripts\/verify\/scenarios\/chain-[^/]+$/, /^scripts\/verify\/lib\/(chain-|box-probe)[^/]+$/];
/** Of them, what the old game's scenarios load too: the AI helper and the old server take the tools from these tables. */
const TABLES = [/^blockchain\/game\/(game-)?rules\.js$/];
/** Documents: no program reads them. Not every *.md: one inside client/ or sim/ is copied into the site. */
const DOCUMENTS = [/^[^/]+\.md$/, /^docs\//, /^\.claude\/.+\.md$/, /^scripts\/verify\/README\.md$/, /^cloud\/README\.md$/];
/** Tools that only print a report and that no program or scenario starts. */
const REPORTS = [/^scripts\/agent-times\.mjs$/];

export const isTable = (p) => TABLES.some((re) => re.test(p));
export const isChainFile = (p) => CHAIN_FILES.some((re) => re.test(p)) && !isTable(p);
export const isDocument = (p) => DOCUMENTS.some((re) => re.test(p));
export const isReport = (p) => REPORTS.some((re) => re.test(p));

/**
 * The scenarios of blockchain/ in their order: {name: {timeoutS?, expectedS?}} from chain-scenarios.json,
 * a file of data apart so that a delivery of blockchain/ adds or tunes a scenario of its own without
 * changing run.mjs. Throws on anything that is not a number of a chain- scenario: that file counts as a
 * chain file, so it must not be able to touch another scenario.
 */
export function readChainScenarios(text = fs.readFileSync(new URL('./chain-scenarios.json', import.meta.url), 'utf8')) {
  const all = JSON.parse(text);
  for (const [name, o] of Object.entries(all)) {
    if (!/^chain-[a-z0-9-]+$/.test(name)) throw new Error(`chain-scenarios.json: ${name} is not a chain- scenario`);
    for (const [k, v] of Object.entries(o)) {
      if (k !== 'timeoutS' && k !== 'expectedS') throw new Error(`chain-scenarios.json: ${name} has an unknown field ${k}`);
      if (!Number.isInteger(v) || v < 1) throw new Error(`chain-scenarios.json: ${name}.${k} is a whole number of seconds`);
    }
  }
  return all;
}

/** The files changed since the last commit, staged or not, new ones included; a moved file gives both its paths. */
export function changedPaths(root) {
  const out = execFileSync('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
  return out.split('\0').filter(Boolean).map((line) => line.slice(3));
}

/**
 * The scenarios for these changed files. order: every scenario's name; paths: null when unknown.
 * → { names, all, why }: `why` is the line run.mjs prints.
 */
export function scenariosFor(paths, order) {
  const every = (why) => ({ names: [...order], all: true, why });
  if (!paths) return every('git did not say what changed: every scenario');
  if (!paths.length) return every('nothing changed since the last commit: every scenario');
  const other = paths.filter((p) => !isChainFile(p) && !isDocument(p) && !isReport(p));
  if (other.length) return every(`${other[0]}${other.length > 1 ? ` and ${other.length - 1} more` : ''} outside blockchain/ and the documents: every scenario`);
  const names = order.filter((n) => n === 'determinism' || n === 'chain' || n.startsWith('chain-'));
  return { names, all: false, why: `nothing the game's scenarios use changed (${paths.length} file${paths.length > 1 ? 's' : ''}, of blockchain/ or documents): the chain scenarios and determinism` };
}
