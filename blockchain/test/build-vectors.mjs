// node blockchain/test/build-vectors.mjs [--check]
// Runs the definitions of vector-defs.js, checks each one's expected ending (and reason), and
// writes what the box gave into blockchain/test/vectors/*.json. It only adds: a vector already in a
// file that the box now answers differently is an error, never rewritten (a change of the language,
// of a price or of a limit is a new version with new vectors, blockchain/CONTRACT.md). --check
// writes nothing and fails if a file would change.
//
// --correct state.json: the one exception, decided by the maintainer on 2026-12-15 for Era version
// 2 (no chain used it yet; NOTES.md, "Blockchain: state and calls"): that file is written again in
// the order of its definitions, each vector the box now answers differently rebuilt and listed, a
// vector whose definition is gone dropped and listed. Every other file must stay byte for byte as
// it is (an error otherwise).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run, ENDING_NAMES, sha256 } from '../src/box.js';
import { sampleDefs, attackDefs, faultDefs, languageDefs, stateDefs, pathDefs, era4Defs, era5Defs, era6Defs } from './vector-defs.js';
import { sourceOf, inputOf, observed, differences } from './vectors.js';

/** A sweep (Era version 4): the program on every fuel budget from 0 to `top` (absent: the fuel it needs and 3 more). */
function buildSweep(def, v, source) {
  const top = def.top !== null && def.top !== undefined ? def.top : run(source, inputOf(v), def.budget).fuel + 3;
  v.sweep = [0, top];
  const digests = [], counts = {};
  let last = null;
  for (let f = 0; f <= top; f++) {
    const r = run(source, inputOf(v), { ...def.budget, fuel: f });
    digests.push(r.digest);
    counts[r.ending] = (counts[r.ending] || 0) + 1;
    last = [r.ending, r.reason, r.fuel, r.result];
  }
  if (last[0] === 5) throw new Error(def.id + ': refused, ' + last[3]);
  v.counts = counts; v.last = last; v.digest = sha256(digests.join('\n'));
  return v;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, 'vectors');

/** The texts of the programs the vectors name by file. */
export function programFiles() {
  const files = {};
  for (const f of fs.readdirSync(path.join(dir, 'programs')).sort()) files['programs/' + f] = fs.readFileSync(path.join(dir, 'programs', f), 'utf8');
  return files;
}

function build(def, files) {
  const v = { id: def.id };
  if (def.note) v.note = def.note;
  for (const k of ['source', 'sourceFile', 'sourceParts', 'input', 'inputParts', 'budget']) if (def[k] !== undefined) v[k] = def[k];
  const source = sourceOf(v, files);
  if (def.sweep) return buildSweep(def, v, source);
  if (def.batch) {
    v.batch = true; v.inputs = def.inputs; v.expect = [];
    const digests = [];
    for (const input of def.inputs) { const r = run(source, input, def.budget); v.expect.push([r.ending, r.reason, r.fuel, r.result]); digests.push(r.digest); }
    v.digest = sha256(digests.join('\n'));
    return v;
  }
  const r = run(source, inputOf(v), v.budget);
  if (def.expect !== undefined && ENDING_NAMES[r.ending] !== def.expect) throw new Error(`${def.id}: expected ${def.expect}, the box says ${r.name} (${r.reason} ${r.text}, line ${r.line})`);
  if (def.reason !== undefined && r.reason !== def.reason) throw new Error(`${def.id}: expected reason ${def.reason}, the box says ${r.reason} (${r.text})`);
  return { ...v, ...observed(r, v) };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  const ci = process.argv.indexOf('--correct'), correct = ci > 0 ? process.argv[ci + 1] : null;
  if (correct !== null && correct !== 'state.json') throw new Error('--correct is for state.json only (Era version 2, NOTES.md)');
  const files = programFiles();
  const sets = { 'samples.json': sampleDefs(files), 'attacks.json': attackDefs(files), 'faults.json': faultDefs(), 'language.json': languageDefs(), 'state.json': stateDefs(files), 'paths.json': pathDefs(), 'era4.json': era4Defs(), 'era5.json': era5Defs(), 'era6.json': era6Defs() };
  let changed = 0, errors = 0;
  for (const [name, defs] of Object.entries(sets)) {
    const file = path.join(dir, name);
    const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
    const byId = new Map(old.map((v) => [v.id, v]));
    const out = [...old];
    if (name === correct) {
      // the vectors kept where they are, rebuilt in place when the box now answers differently, then the new ones
      const built = new Map(), added = [];
      for (const def of defs) {
        try { built.set(def.id, build(def, files)); } catch (e) { console.log('ERROR ' + e.message); errors++; }
        if (!byId.has(def.id)) added.push(def.id);
      }
      const rebuilt = [];
      for (const v of old) {
        const now = built.get(v.id);
        if (now === undefined) { console.log(`dropped ${name}: "${v.id}"`); changed++; continue; }
        if (!same(v, now)) { console.log(`rebuilt ${name}: "${v.id}": ${differences(v, now).join('; ') || 'its definition'}`); changed++; }
        rebuilt.push(now);
      }
      for (const id of added) { if (!built.has(id)) continue; const v = built.get(id); rebuilt.push(v); changed++; console.log(`new ${name}: ${id}: ${ENDING_NAMES[v.ending] ?? 'batch'} ${v.fuel ?? ''}`); }
      if (!check) fs.writeFileSync(file, '[\n' + rebuilt.map((v) => JSON.stringify(v)).join(',\n') + '\n]\n');
      continue;
    }
    for (const def of defs) {
      let v;
      try { v = build(def, files); } catch (e) { console.log('ERROR ' + e.message); errors++; continue; }
      const before = byId.get(def.id);
      if (before) {
        if (!same(before, v)) { console.log(`ERROR ${name}: "${def.id}" is already a vector and the box now gives: ${differences(before, v).join('; ') || 'a different definition'}`); errors++; }
      } else { out.push(v); changed++; console.log(`new ${name}: ${def.id}: ${ENDING_NAMES[v.ending] ?? 'batch'} ${v.fuel ?? ''}`); }
    }
    if (!check && out.length !== old.length) fs.writeFileSync(file, '[\n' + out.map((v) => JSON.stringify(v)).join(',\n') + '\n]\n'); // one vector a line
  }
  console.log(`${changed} new vectors${check ? ' (not written: --check)' : ''}, ${errors} errors`);
  if (errors || (check && changed)) process.exitCode = 1;
}
