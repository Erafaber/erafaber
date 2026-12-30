// Which scenarios a change needs (run.mjs --changed; NOTES.md "The verification suite by what changed").
// Every scenario plays the new World, so a change of blockchain/, client/, cloud/, helper/, net/ or of what the
// scenarios share needs every one. Four kinds of files change nothing that the others check: a chain- scenario
// itself, documents, a report, and the old game, which stands until row 12c6d of blockchain/CONTRACT.md and is
// built, by its name, in three of the chain's scenarios alone (test/verify-changed.test.js fails if that stops
// being true). For those alone the chain's scenarios and determinism run. Any other file, nothing changed, or git
// not answering: every scenario. The lists below are of what may be left out, never of what must run,
// so a new folder or file is covered without anyone adding it here.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

/** The chain's scenarios themselves, which no other scenario loads (what they share, lib/chain-*, the others load too), and their list. */
const CHAIN_SCENARIOS = [/^scripts\/verify\/scenarios\/chain-[^/]+$/, /^scripts\/verify\/lib\/chain-scenarios\.json$/];
/** The old game and what serves it alone. (client/old-world.js is the new page's: its notice to who was in the old World.) */
const OLD_GAME = [/^(sim|server)\//, /^client\/old-(?!world\.js$)/, /^cloud\/(old-|wrangler\.old\.)/, /^scripts\/(world-node|dev-relay|build-old-site)\.mjs$/];
/** Documents: no program reads them. Not every *.md: one inside client/ or sim/ is copied into the site. */
const DOCUMENTS = [/^[^/]+\.md$/, /^docs\//, /^\.claude\/.+\.md$/, /^scripts\/verify\/README\.md$/, /^cloud\/README\.md$/];
/** Tools that only print a report and that no program or scenario starts. */
const REPORTS = [/^scripts\/agent-times\.mjs$/];

export const isChainScenario = (p) => CHAIN_SCENARIOS.some((re) => re.test(p));
export const isOldGame = (p) => OLD_GAME.some((re) => re.test(p));
export const isDocument = (p) => DOCUMENTS.some((re) => re.test(p));
export const isReport = (p) => REPORTS.some((re) => re.test(p));

/**
 * The scenarios of blockchain/ in their order: {name: {timeoutS?, expectedS?}} from chain-scenarios.json,
 * a file of data apart so that a delivery of blockchain/ adds or tunes a scenario of its own without
 * changing run.mjs. Throws on anything that is not a number of a chain- scenario: that file counts as
 * the chain's own, so it must not be able to touch another scenario.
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
  const other = paths.filter((p) => !isChainScenario(p) && !isOldGame(p) && !isDocument(p) && !isReport(p));
  if (other.length) return every(`${other[0]}${other.length > 1 ? ` and ${other.length - 1} more` : ''} is played by every scenario, or may be: every scenario`);
  const names = order.filter((n) => n === 'determinism' || n === 'chain' || n.startsWith('chain-'));
  return { names, all: false, why: `nothing the other scenarios use changed (${paths.length} file${paths.length > 1 ? 's' : ''}: documents, the old game or a chain- scenario): the chain scenarios and determinism` };
}
