#!/usr/bin/env node
// What became of every check of the old game's scenarios and of every test of its rules, its node and its page (blockchain/CONTRACT.md, "Row 12c6c" and "Row 12c6d").
//   node scripts/verify/moved.mjs [--only a,b] OUT_DIR [OUT_DIR ...]
//   node scripts/verify/moved.mjs --tests      the old tests: which have no place, and which place is no test
// moved/old-checks.json: the names of the checks the 16 scenarios made on the old game (commit 1534169), never edited.
// moved/NAME.json: the place of each of them on the new World:
//   { "old": "name" | ["name", ...], "now": ["scenario: how the check's name begins", ...], "differs"?: "...", "gone"?: "..." }
//   now      the checks that ask the same of the new World. Each must have been made and passed in the runs given.
//   differs  the World answers otherwise on purpose: an id of blockchain/game/differences.js, or the reason in words.
//   gone     what it asked is not in the new World: what it was and why. `now` then names what guards the same danger, if any does.
// moved/old-tests.json: by file, the titles of the tests at commit 58e840e and the checks of the scenario chain-game, never edited.
// moved/tests-LABEL.json: the places of them, in several lists:
//   { "file": "test/A.test.js", "old": "title" | ["title", ...], "now": ["test/B.test.js: how the title begins", "scenario NAME: how the check begins", ...], "differs"?: "...", "gone"?: "..." }
//   A title that is still a test of its file needs no entry.
// Exits 1 when a check or a test has no place, or a place was not made, or did not pass.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'moved'), ROOT = path.join(DIR, '../../..');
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

// ---------------------------------------------------------------- the old tests

/** {file: [titles]}; the checks of the scenario chain-game under that name. */
export const oldTests = () => { const { files, 'chain-game': checks } = read('old-tests.json'); return { ...files, 'chain-game': checks }; };
/** The entries of every list there is, each with the name of its list. */
export const testPlaces = () => fs.readdirSync(DIR).filter((f) => /^tests-[\w-]+\.json$/.test(f)).sort().flatMap((f) => read(f).map((e) => ({ ...e, list: f })));

const DECLARED = /(?<![\w.$'"`])(?:test|it|simTest)(?:\.only)?\(\s*(['"`])((?:\\[\s\S]|(?!\1)[\s\S])*)\1(\s*\+)?/g;
/** The tests that a source declares: [{title, more}]. title: as it is written, with ${...} where the run puts something in; more: something is added at its end. A test that is skipped or in a comment is none. */
export function testsIn(source) {
  const out = [];
  for (const m of source.replace(/^\s*\/\/.*$/gm, '').matchAll(DECLARED)) out.push({ more: m[3] !== undefined, title: m[2].replace(/\\(['"`\\])/g, '$1') });
  return out;
}
/** Is `name` this test, by its whole title as it runs? */
function isTest({ title, more }, name) {
  if (title === name) return true;
  const re = title.split(/\$\{(?:[^{}]|\{[^{}]*\})*\}/).map((s) => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')).join('[^]*');
  return (more || title.includes('${')) && new RegExp(`^${re}${more ? '[^]*' : ''}$`).test(name);
}

const SOURCES = new Map(), sourceOf = (file) => { if (!SOURCES.has(file)) { const at = path.join(ROOT, file); SOURCES.set(file, fs.existsSync(at) ? fs.readFileSync(at, 'utf8') : null); } return SOURCES.get(file); };
const testsOf = (file) => { const s = sourceOf(file); return s === null ? [] : testsIn(s); };
/** Why this place is no place, or ''. checks: {scenario: [how the names of its checks begin]} */
export function wrongPlace(now, checks, { source = sourceOf } = {}) {
  const m = /^scenario ([\w-]+): ([^]+)$/.exec(now);
  if (m) {
    const [, name, begins] = m, own = source(`scripts/verify/scenarios/${name}.mjs`);
    if (own === null) return 'there is no such scenario';
    const text = [own, ...[...own.matchAll(/^import .* from '\.\.\/lib\/([\w-]+-checks\.mjs)';/gm)].map((x) => source(`scripts/verify/lib/${x[1]}`) ?? '')].join('\n');   // with the checks it takes from lib/
    return begins.length >= 8 && ((checks[name] ?? []).some((c) => c.startsWith(begins)) || text.replace(/\\(['"`])/g, '$1').includes(begins)) ? '' : 'no check of the scenario begins so';
  }
  const at = now.indexOf(': '), file = now.slice(0, at), title = now.slice(at + 2);
  if (at < 1 || !/^(?:blockchain\/)?test\/.+\.js$/.test(file)) return 'neither "file: title" nor "scenario NAME: check"';
  const text = source(file); if (text === null) return 'there is no such file';
  const n = title.length < 8 ? 0 : testsIn(text).filter((t) => t.title.startsWith(title) || isTest(t, title)).length;
  return n === 1 ? '' : n === 0 ? 'no test of the file has such a title' : `${n} tests of the file begin so`;
}
/** How the names of the checks begin that the lists of the scenarios name: {scenario: [text]}. */
export function namedChecks() {
  const out = {};
  for (const name of Object.keys(oldChecks())) for (const e of placesOf(name)) for (const n of e.now ?? []) { const i = n.indexOf(': '); (out[n.slice(0, i)] ??= []).push(n.slice(i + 2)); }
  return out;
}

/** The lists of the old tests by themselves: {faults: [text], without: {file: [titles with no place]}}. known: ids of differences. */
export function testsMoved({ known, old = oldTests(), places = testPlaces() }) {
  const faults = [], without = {}, seen = new Map(), checks = namedChecks();
  for (const e of places) {
    const at = `${e.list}, ${e.file}: "${String(list(e.old)[0]).slice(0, 80)}"`, now = e.now ?? [];
    for (const k of Object.keys(e)) if (!['file', 'old', 'now', 'differs', 'gone', 'list'].includes(k)) faults.push(`${at}: unknown field ${k}`);
    if (!old[e.file]) { faults.push(`${at}: no file of the old tests`); continue; }
    for (const o of list(e.old)) { if (!old[e.file].includes(o)) faults.push(`${e.list}, ${e.file}: "${o}" is not a test of the old file`); const k = e.file + '\n' + o; seen.set(k, (seen.get(k) || 0) + 1); }
    if (!now.length && !e.gone) faults.push(`${at}: neither a place nor a reason`);
    if (e.gone !== undefined && String(e.gone).trim().length < 30) faults.push(`${at}: gone needs what it asked and why`);
    if (e.gone && e.differs) faults.push(`${at}: either gone or different`);
    if (e.differs !== undefined && !known.includes(e.differs) && String(e.differs).trim().length < 20) faults.push(`${at}: "${e.differs}" is no id of differences.js and no reason`);
    for (const n of now) { const why = wrongPlace(n, checks); if (why) faults.push(`${at}: "${n}": ${why}`); }
  }
  for (const [file, titles] of Object.entries(old)) for (const t of titles) {
    const n = seen.get(file + '\n' + t) || 0;
    if (n > 1) faults.push(`${file}: "${t}" is in the lists ${n} times`);
    if (n === 0 && !testsOf(file).some((x) => isTest(x, t))) (without[file] ??= []).push(t);
  }
  return { faults, without };
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === '--tests') {
  const { DIFFERENCES } = await import('../../blockchain/game/differences.js'), { faults, without } = testsMoved({ known: DIFFERENCES.map((d) => d.id) }), all = Object.values(oldTests()).flat().length, left = Object.values(without).flat().length;
  for (const f of faults) console.log('x ' + f);
  for (const [file, titles] of Object.entries(without)) console.log(`${file}: ${titles.length} without a place\n${titles.map((t) => '    ' + t).join('\n')}`);
  console.log(`${all} old tests and checks: ${all - left} have a place, ${left} have none; ${faults.length} faults in the lists`);
  process.exit(faults.length || left ? 1 : 0);
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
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
