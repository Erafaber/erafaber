#!/usr/bin/env node
// What became of every check of the old game's scenarios (blockchain/CONTRACT.md, "Row 12c6c").
//   node scripts/verify/moved.mjs [--only a,b] OUT_DIR [OUT_DIR ...]
// moved/old-checks.json: the names of the checks the 16 scenarios made on the old game (commit 1534169), never edited.
// moved/NAME.json: the place of each of them on the new World:
//   { "old": "name" | ["name", ...], "now": ["scenario: how the check's name begins", ...], "differs"?: "...", "gone"?: "..." }
//   now      the checks that ask the same of the new World. Each must have been made and passed in the runs given.
//   differs  the World answers otherwise on purpose: an id of blockchain/game/differences.js, or the reason in words.
//   gone     what it asked is not in the new World: what it was and why. `now` then names what guards the same danger, if any does.
// Exits 1 when a check has no place, or a place was not made, or did not pass.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'moved');
const read = (f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
const list = (x) => (Array.isArray(x) ? x : [x]);

/** {scenario: {checks: [names], both: how many of them the old scenario made in two engines}} */
export const oldChecks = () => read('old-checks.json').scenarios;
/** The entries of one scenario's list; none when it has no list yet. */
export const placesOf = (name) => (fs.existsSync(path.join(DIR, `${name}.json`)) ? read(`${name}.json`) : []);

/** What is wrong with the lists by themselves: [text]. known: ids of differences; scenarios: every scenario's name. */
export function faultsIn(name, { scenarios, known }) {
  const out = [], old = oldChecks()[name]?.checks;
  if (!old) return [`${name}: not a scenario of the old game`];
  const seen = new Map();
  for (const e of placesOf(name)) {
    const at = `${name}: "${String(list(e.old)[0]).slice(0, 80)}"`;
    for (const k of Object.keys(e)) if (!['old', 'now', 'differs', 'gone'].includes(k)) out.push(`${at}: unknown field ${k}`);
    for (const o of list(e.old)) { if (!old.includes(o)) out.push(`${name}: "${o}" is not a check of the old scenario`); seen.set(o, (seen.get(o) || 0) + 1); }
    const now = e.now ?? [];
    if (!now.length && !e.gone) out.push(`${at}: neither a place nor a reason`);
    if (e.gone !== undefined && String(e.gone).trim().length < 30) out.push(`${at}: gone needs what it was and why`);
    if (e.gone && e.differs) out.push(`${at}: either gone or different`);
    if (e.differs !== undefined && !known.includes(e.differs) && String(e.differs).trim().length < 20) out.push(`${at}: "${e.differs}" is no id of differences.js and no reason`);
    for (const n of now) { const i = n.indexOf(': '); if (i < 1 || !scenarios.includes(n.slice(0, i)) || n.length - i - 2 < 8) out.push(`${at}: "${n}" is not "scenario: name of a check"`); }
  }
  for (const o of old) { const n = seen.get(o) || 0; if (n !== 1) out.push(`${name}: "${o}" is in the list ${n} times`); }
  return out;
}

/** The places not made, or not passed, in these runs: [text]. made: {scenario: [{name, pass}]} */
export function unmet(name, made) {
  const out = [];
  for (const e of placesOf(name)) for (const n of e.now ?? []) {
    const i = n.indexOf(': '), hits = (made[n.slice(0, i)] || []).filter((c) => bare(c.name).startsWith(n.slice(i + 2)) || c.name.startsWith(n.slice(i + 2)));
    if (!hits.length) out.push(`${name}: "${list(e.old)[0]}" → "${n}": no such check was made`);
    else for (const h of hits) if (!h.pass) out.push(`${name}: "${list(e.old)[0]}" → "${n}": did not pass`);
  }
  return out;
}
/** A check's name without the engine it was made in. */
export const bare = (s) => s.replace(/^\[?(chromium|firefox)\]?[: ]+/, '');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), at = args.indexOf('--only'), only = at < 0 ? null : args.splice(at, 2)[1].split(',');
  if (!args.length) { console.error('node scripts/verify/moved.mjs [--only a,b] OUT_DIR [OUT_DIR ...] (the --out folders of npm run verify)'); process.exit(2); }
  const { DIFFERENCES } = await import('../../blockchain/game/differences.js');
  const scenarios = fs.readdirSync(path.join(DIR, '../scenarios')).map((f) => f.replace(/\.mjs$/, '')), known = DIFFERENCES.map((d) => d.id), made = {};
  for (const d of args) for (const [n, c] of Object.entries(JSON.parse(fs.readFileSync(path.join(d, 'checks.json'), 'utf8')))) made[n] = c;
  let wrong = 0;
  for (const name of only ?? Object.keys(oldChecks())) {
    const P = placesOf(name), n = (f) => P.filter(f).reduce((s, e) => s + list(e.old).length, 0), bad = [...faultsIn(name, { known, scenarios }), ...unmet(name, made)];
    wrong += bad.length;
    console.log(`${name.padEnd(12)} ${String(oldChecks()[name].checks.length).padStart(4)} checks: ${n((e) => !e.gone && !e.differs)} the same, ${n((e) => e.differs)} different on purpose, ${n((e) => e.gone)} gone${bad.length ? `, ${bad.length} WRONG` : ''}`);
    for (const b of bad) console.log(`    x ${b}`);
  }
  process.exit(wrong ? 1 : 0);
}
