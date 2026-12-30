// Makes the recordings of the old game that tape.js plays back (blockchain/README.md, "The recordings"), from sim/ itself.
//
//   node blockchain/test/record-game.mjs [--only TEXT]    makes the recordings that are missing: the files of tests and tools that read one are run on the live game (old-game.mjs), every call they make of it
//                                                         is written down, and the same calls are then played once more, alone, and what the game answers and shows is kept
//   node blockchain/test/record-game.mjs --check          plays the calls of every recording on sim/ and fails unless it is what the game gives now
//   node blockchain/test/record-game.mjs --count          runs every one of those files twice, on the live game and on the recordings, and says how many values of the old game each read
//
// IT GOES WITH sim/ (blockchain/CONTRACT.md, "Row 12c6", 12c6c), and after that the recordings are never made again: they are what the old game said, and no other program may say it in its place.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { DIR, FINE, PARTED, applyPatch, lined, unroll } from './tape.js';
import { Live, askedOf, givenOf } from './old-game.mjs';
import { GROUND_SITUATIONS, NUM, SITUATIONS, WORK_SITUATIONS, crowd, groundSituation, record, setupOf, situation } from '../game/situations.mjs';
import { fromD } from '../game/numbers.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..', '..'), J = JSON.stringify, isObj = (v) => v !== null && typeof v === 'object';
/** The bounds of the recordings (CONTRACT.md, 12c6a), in bytes: a file, all together. Raw text of a file before it is packed is cut at PART. */
const MOST = 1e6, ALL = 1e7;

// ---------------------------------------------------------------- packing
const same = (a, b) => J(a) === J(b);
/** What makes `to` of `from` (tape.js applyPatch). */
export function patchOf(from, to) {
  if (same(from, to)) return 0; const whole = [to];
  if (!isObj(from) || !isObj(to) || Array.isArray(from) !== Array.isArray(to)) return whole;
  const p = {};
  if (Array.isArray(to)) { if (to.length !== from.length) p['#'] = to.length; to.forEach((x, i) => { const d = i < from.length ? patchOf(from[i], x) : [x]; if (d !== 0) p[i] = d; }); } else { const gone = Object.keys(from).filter((k) => !(k in to)); if (gone.length) p['-'] = gone; for (const k of Object.keys(to)) { const d = k in from ? patchOf(from[k], to[k]) : [to[k]]; if (d !== 0) p[k] = d; } }
  return J(p).length < J(whole).length && !('-' in to) && !('#' in to) && same(applyPatch(from, p), to) ? p : whole;
}
// what a number of the game goes by a tick when it goes by itself: the falling of needs, their recovery, healing, harm, and the time until a node grows
const D = (l) => l.flat(1).map(fromD), N = NUM.need;
const PACES = [...N.dec.flatMap((l) => l.map((d) => -fromD(d))), fromD(N.bed), fromD(N.gnd), ...D([N.heal]), ...N.zero.map((d) => -fromD(d)), -fromD(N.dt)].filter((x) => x !== 0);
const LINES = /^(units|loot)$/, line = (c) => LINES.test(c.table) && (c.field === 'x' || c.field === 'z'), paced = (c) => c.table === 'regrow' || (c.table === 'units' && (c.field === 'hp' || c.field.startsWith('needs.')));
const after = (v, s, dt) => { for (let i = 0; i < dt; i++) v += s; return v; };

/** The columns of a run: every field that changed, with the calls it changed at. dts: the ticks of each call. */
function columnsOf(run, steps) {
  const dts = run.recs.map((r) => r.out.dt), n = dts.length, groups = new Map();
  for (const c of run.cols.values()) {
    const at = new Map(c.sets.map(([k, was, v]) => [k, [was, v]])), flat = [], edits = c.edits; let last = 0; const put = (k, ...x) => { flat.push(k - last, ...x); last = k; };
    if (line(c)) {
      const ints = (v) => Math.round(v * FINE); let k = c.sets[0][0], value = ints(at.get(k)[0]);
      const end = c.end ?? n; const val = new Map(); // the value after every call from k on, and before it
      for (let i = k, v = value; i <= end; i++) { const s = at.get(i), before = s ? ints(s[0]) : edits.has(i) ? ints(edits.get(i)) : v; v = s ? ints(s[1]) : before; val.set(i, [before, v]); }
      while (k <= end) {
        // from call k on, the longest piece of one pace
        const [B] = val.get(k); let best = { f: 0, len: 0, s: 0, to: k - 1 };
        if (dts[k - 1] > 0) for (let f = -8; f <= 8; f++) {
          let lo = -Infinity, hi = Infinity, t = 0, moved = 0, to = k - 1;
          for (let i = k; i <= end; i++) { if (i > k && edits.has(i)) break; t += dts[i - 1]; if (t === 0) break; const X = val.get(i)[1], a = (X - 0.5 + 1e-6 - B - f / 16) / t, b = (X + 0.5 - 1e-6 - B - f / 16) / t, l2 = Math.max(lo, a), h2 = Math.min(hi, b); if (l2 > h2) break; lo = l2; hi = h2; to = i; moved++; }
          if (moved > best.len) { let s = (lo + hi) / 2; for (let d = 0; d < 9; d++) { const r = Math.ceil(lo * 10 ** d) / 10 ** d; if (r <= hi) { s = r; break; } } best = { f, len: moved, s, to }; }
        }
        // (as the reader works it out; where that is not so the piece ends)
        let to = k - 1; if (best.len > 0) { let t = 0; for (let i = k; i <= best.to; i++) { t += dts[i - 1]; if (Math.round(B + best.f / 16 + t * best.s) !== val.get(i)[1]) break; to = i; } }
        const still = to >= k && best.s === 0;
        if (to > k && !still) put(k, best.f, best.s); else { put(k, 9, val.get(k)[1] / FINE); to = k; }
        // the next call at which it is not as that has it
        if (to > k) { k = to + 1; if (k <= end && !edits.has(k)) { let i = k; const v = val.get(k)[0]; while (i <= end && val.get(i)[1] === v && !edits.has(i)) i++; if (i > k) { put(k, 0, 0); k = i; } } }
        else { let i = k + 1; while (i <= end && val.get(i)[1] === val.get(i)[0]) i++; k = i; }
      }
    } else if (paced(c)) {
      const end = c.end ?? n; let step = 0, i = c.sets[0][0], v = at.get(i)[0];
      for (; i <= end; i++) {
        const s = at.get(i), before = s ? s[0] : edits.has(i) ? edits.get(i) : v, now = s ? s[1] : before, dt = dts[i - 1], told = after(before, step, dt);
        if (!Object.is(told, now) || (edits.has(i) && step !== 0)) {
          let d = null;
          if (dt > 0 && now !== before) {
            const next = () => { for (let j = i + 1; j <= end; j++) if (dts[j - 1] > 0) return edits.has(j) || !at.get(j) ? null : [...at.get(j), dts[j - 1]]; return null; };
            const follows = next(), fits = (x) => Object.is(after(before, x, dt), now) && (follows === null || Object.is(after(follows[0], x, follows[2]), follows[1]));
            if (follows) d = [...steps.used, ...PACES].find(fits) ?? (dt === 1 && fits(now - before) ? now - before : null);
          }
          if (d !== null) { if (!steps.used.includes(d)) steps.used.push(d); put(i, steps.used.indexOf(d)); step = d; } else if (now === before && !edits.has(i)) { put(i, -2); step = 0; } else { put(i, -1, now); step = 0; }
        }
        v = now;
      }
    } else for (const [k, , v] of c.sets) put(k, v);
    const kind = line(c) ? 1 : paced(c) ? 2 : 0, key = `${c.table}|${c.field}`; if (!groups.has(key)) groups.set(key, [c.table, c.field, kind, []]); groups.get(key)[3].push([c.id, ...flat]);
  }
  return [...groups.values()];
}

/** One World's calls, as many tests made them, played on the live game: a tree of runs (tape.js Tape). scripts: lists of calls. */
export function reelFrom(key, scripts) {
  const texts = [], textAt = new Map(), num = (t) => { if (!textAt.has(t)) { textAt.set(t, texts.length); texts.push(t); } return textAt.get(t); }, runs = [], steps = { used: [] };
  const kids = new Map(); // `${run} ${at}` -> [[text, run]]
  for (const script of [...scripts].sort((a, b) => b.length - a.length || (J(a) < J(b) ? -1 : 1))) {
    // how far is it on the tape already?
    let r = 0, k = 0, i = 0;
    if (runs.length) for (; i < script.length; i++) { const t = script[i]; if (runs[r].recs[k]?.text === t) { k++; continue; } const kid = (kids.get(`${r} ${k}`) || []).find(([x]) => x === t); if (!kid) break; r = kid[1]; k = 1; }
    if (runs.length && i === script.length) continue;
    const L = new Live(key), answers = new Map(), classes = new Map(), values = new Map(), run = { cols: new Map(), k, p: runs.length ? r : -1, recs: [] };
    // (the answers are told by what differs from the last of their kind on the way from the first call, so that way is gone again)
    const kept = (cls, v) => { const p = patchOf(answers.get(cls), v); answers.set(cls, v); return answers.has(cls) && p === 0 ? 0 : p; };
    script.forEach((text, j) => {
      const edits = JSON.parse(text)[2] || [], out = L.do(text), mine = j >= i, at = j - i + 1, name = JSON.parse(text)[0], first = JSON.parse(text)[1][0];
      const col = (table, id, field) => { const c = `${table} ${id} ${field}`, was = run.cols.get(c); if (was && was.end !== undefined) { run.cols.delete(c); run.cols.set(`${c} until ${was.end}`, was); } /* (the row went, and one of its name came) */ if (!run.cols.has(c)) run.cols.set(c, { edits: new Map(), field, id, sets: [], table }); return run.cols.get(c); }, val = (table, id, field) => values.get(`${table} ${id}`)?.[field];
      const write = (table, id, field, v) => { let o = values.get(`${table} ${id}`); if (!o) values.set(`${table} ${id}`, o = {}); if (v === undefined) delete o[field]; else o[field] = v; if (PARTED.has(field) && isObj(v)) { for (const f of Object.keys(o)) if (f.startsWith(field + '.')) delete o[f]; for (const [f, x] of Object.entries(v)) o[`${field}.${f}`] = x; } };
      for (const e of edits) { if (e[0] === '-') { values.delete(`${e[1]} ${e[2]}`); continue; } const [table, id, field, v] = e[0] === '+' ? [e[1], e[2], null, e[3]] : e; for (const [f, x] of field === null ? (isObj(v) ? Object.entries(v) : [['left', v]]) : [[table === 'regrow' ? 'left' : field, v]]) { write(table, id, f, x); if (mine) { col(table, id, f).edits.set(at, x); if (PARTED.has(f)) for (const [y, z] of Object.entries(x)) col(table, id, `${f}.${y}`).edits.set(at, z); } } }
      for (const [table, id] of out.dels) { values.delete(`${table} ${id}`); if (mine) for (const c of run.cols.values()) if (c.table === table && c.id === id && c.end === undefined) c.end = at - 1; }
      for (const [table, t] of out.adds) t.id.forEach((id, x) => { for (const f of Object.keys(t)) write(table, id, f, Array.isArray(t[f]) ? t[f][x] : t[f].all); });
      for (const [table, id, field, v] of out.sets) { if (mine) col(table, id, field).sets.push([at, val(table, id, field), v]); write(table, id, field, v === null && field.includes('.') ? undefined : v); }
      const cls = `${name} ${isObj(first) ? '' : first}`; if (!classes.has(cls)) classes.set(cls, classes.size);
      const res = out.error !== undefined ? ['e', out.error, ...(out.type ? [out.type] : [])] : out.ref ? ['r', out.ref] : out.value === null ? null : ['v', cls, kept(cls, out.value)];
      const ev = out.events.map(([what, e]) => (what === 'event' ? [[what, e]] : [what, `${e.t || ''}${e.kind || ''}`, kept(`event ${what} ${e.t || ''}${e.kind || ''}`, e)]));
      if (mine) run.recs.push({ ev, num: num(text), out, res, text });
    });
    if (runs.length) { const c = `${r} ${k}`; if (!kids.has(c)) kids.set(c, []); kids.get(c).push([script[i], runs.length]); }
    runs.push(run);
  }
  const told = runs.map((run) => {
    for (const [c, x] of run.cols) if (!x.sets.length) run.cols.delete(c);
    const list = (f) => { const flat = []; let last = 0; run.recs.forEach((r, i) => { for (const x of f(r)) { flat.push(i + 1 - last, ...x); last = i + 1; } }); return flat; };
    return { adds: list((r) => r.out.adds), cols: columnsOf(run, steps), dels: list((r) => r.out.dels), dt: list((r) => (r.out.dt > 0 ? [[r.out.dt]] : [])), ev: list((r) => (r.ev.length ? [[r.ev]] : [])), k: run.k, ops: run.recs.map((r) => r.num), p: run.p, res: list((r) => (r.res ? [[r.res]] : [])) };
  });
  return { runs: told, steps: steps.used, texts };
}
/** Every way through a tape from its first call to an end: the calls it was made of. */
export function scriptsOf(reel) {
  const to = reel.runs.map(() => null), way = (r, k) => { const x = reel.runs[r]; return [...(x.p < 0 ? [] : way(x.p, x.k)), ...x.ops.slice(0, k).map((i) => reel.texts[i])]; }; void to;
  return reel.runs.map((x, r) => way(r, x.ops.length));
}
export const rolled = (holds) => zlib.brotliCompressSync(Buffer.from(lined(holds)), { params: { [zlib.constants.BROTLI_PARAM_LGWIN]: 24, [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT, [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } });

// ---------------------------------------------------------------- whose calls
/** Every file that a program reaches by its imports. */
export function reached(file, seen = new Set()) {
  if (seen.has(file) || !fs.existsSync(file)) return seen; seen.add(file);
  for (const m of fs.readFileSync(file, 'utf8').matchAll(/^\s*(?:import|export)\b[^;'"]*?from '(\.[^']+)'|^import '(\.[^']+)'/gm)) reached(path.resolve(path.dirname(file), m[1] || m[2]), seen);
  return seen;
}
/** The programs beside the tests that read the old game, with the arguments that make them ask all they ask. */
const SCENARIOS = ['absent', 'building', 'claims', 'fights', 'game', 'grounds', 'keepers', 'lands', 'market', 'page', 'terrain'];
const TOOLS = [['blockchain/test/record-game.mjs', '--more'], ...SCENARIOS.map((s) => ['scripts/verify/run.mjs', '--only', 'chain-' + s, '--engine', 'chromium'])];
/** What the measurements (game/measure*.mjs, lands-record.mjs) and the studies ask that no test does: how every situation and every World of n settlers a land begins, and the situations played alone. */
async function more() {
  const { gameTicks } = await import('../study/scale/view/replay.mjs');
  for (const name of [...SITUATIONS, ...WORK_SITUATIONS, ...GROUND_SITUATIONS]) { const s = GROUND_SITUATIONS.includes(name) ? groundSituation(name) : situation(name); setupOf(s.world, s.owners, 1, undefined, { work: !!s.work }); }
  for (const name of [...SITUATIONS, ...WORK_SITUATIONS]) record(name);
  for (const name of ['guard-raid', 'raid-work', 'gather']) gameTicks(name);
  for (let n = 1; n <= 30; n++) for (const work of [true, false]) { const c = crowd(n, { work }); setupOf(c.world, c.owners, 1, undefined, { work }); }
}
const TAPE = path.join(HERE, 'tape.js');
export const users = () => [...fs.readdirSync(HERE).filter((f) => f.endsWith('.test.js') && f !== 'rules-old.test.js' && f !== 'recorded.test.js' && reached(path.join(HERE, f)).has(TAPE)).sort().map((f) => ['blockchain/test/' + f]), ...TOOLS];
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-old-'));
const nameOf = (u) => u.join(' ');
/** Runs a program with these settings: {code, text: what it said}. */
const run = (user, env) => new Promise((done) => {
  const out = folder();
  const p = spawn(process.execPath, user, { cwd: ROOT, env: { ...process.env, ...env, ERAFABER_OLD_USER: nameOf(user), ERAFABER_VERIFY_OUT: out }, stdio: ['ignore', 'pipe', 'pipe'] }), said = [];
  p.stdout.on('data', (d) => said.push(d)); p.stderr.on('data', (d) => said.push(d)); p.on('close', (code) => { fs.rmSync(out, { force: true, recursive: true }); done({ code, text: Buffer.concat(said).toString() }); });
});
const LIVE = { ERAFABER_OLD_GAME: 'live', NODE_OPTIONS: `--import ${pathToFileURL(path.join(HERE, 'old-game.mjs')).href}` };
async function many(list, width, fn) { const left = [...list], out = new Map(); await Promise.all(Array.from({ length: Math.min(width, list.length) }, async () => { while (left.length) { const x = left.shift(); out.set(x, await fn(x)); } })); return out; }

// ---------------------------------------------------------------- the work, on threads
if (!isMainThread && workerData?.reel) parentPort.on('message', ({ id, key, scripts }) => { try { parentPort.postMessage({ id, value: J(key.startsWith('asked ') ? Object.fromEntries(scripts.map((t) => [t, askedOf(t)])) : key.startsWith('given ') ? givenOf(key.slice(6)) : reelFrom(key, scripts)) }); } catch (e) { parentPort.postMessage({ error: `${key}: ${e.stack}`, id }); } });
/** [[key, scripts]] -> Map(key -> its recording, as text). */
async function played(jobs) {
  const out = new Map(), left = [...jobs].sort((a, b) => b[1].reduce((n, s) => n + s.length, 0) - a[1].reduce((n, s) => n + s.length, 0));
  await Promise.all(Array.from({ length: Math.min(12, left.length) }, () => new Promise((done, fail) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { reel: true } }), next = () => { const j = left.shift(); if (!j) { w.terminate(); done(); return; } w.postMessage({ id: j[0], key: j[0], scripts: j[1] }); };
    w.on('message', (m) => { if (m.error) { fail(new Error(m.error)); return; } out.set(m.id, m.value); next(); }); w.on('error', fail); next();
  })));
  return out;
}

const INDEX = path.join(DIR, 'index.json'), NOTE = 'What the old game (sim/) answered and showed, by the name each World began with: played back by blockchain/test/tape.js. Made by blockchain/test/record-game.mjs out of sim/, which both go in row 12c6c of blockchain/CONTRACT.md; from then on never made again, and never from the chain.';
async function make(only) {
  fs.mkdirSync(DIR, { recursive: true });
  const index = fs.existsSync(INDEX) ? JSON.parse(fs.readFileSync(INDEX, 'utf8')) : { note: NOTE, files: {}, users: [] }, there = Object.keys(index.files).filter((f) => fs.existsSync(path.join(DIR, f))), gone = Object.keys(index.files).filter((f) => !there.includes(f));
  const need = users().filter((u) => (!only || nameOf(u).includes(only)) && (!index.users.includes(nameOf(u)) || gone.some((f) => index.files[f].users.includes(nameOf(u)))));
  if (!need.length) { console.log('no recording is missing'); return; }
  const log = folder(); console.log(`${need.length} programs on the live game`); const failed = [];
  await many(need, 4, async (u) => { const t = Date.now(), r = await run(u, { ...LIVE, ERAFABER_OLD_LOG: log }); console.log(`  ${nameOf(u)}: ${r.code === 0 ? 'done' : 'FAILED'}, ${((Date.now() - t) / 1000).toFixed(1)} s`); if (r.code !== 0) { failed.push(nameOf(u)); console.log(r.text.split('\n').filter((l) => /not ok|Error|error:|✖/.test(l)).slice(0, 12).join('\n').slice(0, 3000)); } });
  const asked = new Map(), add = (key, user, script) => { if (!asked.has(key)) asked.set(key, { scripts: new Map(), users: new Set() }); const a = asked.get(key); a.users.add(user); if (script) a.scripts.set(J(script), script); };
  for (const f of fs.readdirSync(log)) {
    const lines = fs.readFileSync(path.join(log, f), 'utf8').split('\n').filter(Boolean), { key, user } = JSON.parse(lines[0]);
    if (key) add(key, user, lines.slice(1)); else for (const l of lines.slice(1)) { const [k, text] = JSON.parse(l); add(k, user, text ? [text] : null); }
  }
  fs.rmSync(log, { recursive: true });
  // what a file that is there holds already stays as it is, and must have the calls of whoever came
  const held = new Map(there.flatMap((f) => index.files[f].holds.map((k) => [k, f]))), bad = [];
  for (const [key, a] of asked) if (held.has(key)) {
    const f = held.get(key), reel = unroll(fs.readFileSync(path.join(DIR, f)))[key]; for (const u of a.users) if (!index.files[f].users.includes(u)) index.files[f].users.push(u);
    const on = key.startsWith('asked ') ? [...a.scripts.values()].every(([t]) => t in reel) : key.startsWith('given ') || (() => { const all = scriptsOf(reel).map((s) => J(s).slice(0, -1)); return [...a.scripts.values()].every((s) => all.some((x) => x.startsWith(J(s).slice(0, -1)))); })();
    if (!on) bad.push(`${f} has not every call of ${key} that ${[...a.users].join(', ')} make: take it away and make it again`);
  }
  const jobs = [...asked].filter(([k]) => !held.has(k)); console.log(`${jobs.length} recordings to play`);
  const texts = await played(jobs.map(([k, a]) => [k, k.startsWith('asked ') ? [...a.scripts.values()].map(([t]) => t).sort() : [...a.scripts.values()]]));
  // a file for those that the same programs read
  const groups = new Map(); for (const [k, a] of jobs) { const u = [...a.users].sort().join('\n'); if (!groups.has(u)) groups.set(u, []); groups.get(u).push(k); }
  for (const [u, keys] of [...groups].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const list = u.split('\n'), base = path.basename(list[0].split(' ')[0]).replace(/(\.test)?\.m?js$/, '') + (list.length > 1 ? `-and-${list.length - 1}` : ''); keys.sort();
    const pack = (ks) => rolled(Object.fromEntries(ks.map((k) => [k, JSON.parse(texts.get(k))])));
    const split = (ks) => { const b = pack(ks); if (b.length <= MOST || ks.length === 1) return [[ks, b]]; const half = ks.reduce((n, k) => n + texts.get(k).length, 0) / 2; let n = 0, i = 0; while (i < ks.length - 1 && n < half) n += texts.get(ks[i++]).length; i = Math.max(1, i); return [...split(ks.slice(0, i)), ...split(ks.slice(i))]; };
    const parts = split(keys);
    parts.forEach(([ks, bytes], i) => { let name = base + (parts.length > 1 ? '-' + (i + 1) : ''), n = 2; while (`${name}.tape` in index.files && !gone.includes(name + '.tape')) name = `${base}-${String.fromCharCode(95 + n++)}`; name += '.tape'; index.files[name] = { holds: ks, users: list }; fs.writeFileSync(path.join(DIR, name), bytes); if (gone.includes(name)) gone.splice(gone.indexOf(name), 1); if (bytes.length > MOST) bad.push(`${name}: ${bytes.length} bytes, more than ${MOST}`); });
  }
  for (const f of gone) if (!fs.existsSync(path.join(DIR, f)) && index.files[f].users.every((u) => need.some((x) => nameOf(x) === u) || !users().some((x) => nameOf(x) === u))) delete index.files[f];
  index.users = [...new Set([...index.users, ...need.map(nameOf)])].sort(); index.files = Object.fromEntries(Object.entries(index.files).sort(([a], [b]) => (a < b ? -1 : 1)));
  fs.writeFileSync(INDEX, J(index, null, 1) + '\n'); size(bad);
  for (const f of failed) bad.push(`${f} failed on the live game: what it did not come to ask is not recorded`);
  for (const b of bad) console.log('BAD: ' + b); if (bad.length) process.exitCode = 1;
}
function size(bad) { const all = fs.readdirSync(DIR).filter((f) => f.endsWith('.tape')).map((f) => [f, fs.statSync(path.join(DIR, f)).size]), sum = all.reduce((n, [, b]) => n + b, 0); console.log(`${all.length} files, ${sum} bytes; the largest ${all.sort((a, b) => b[1] - a[1]).slice(0, 5).map((x) => x.join(' ')).join(', ')}`); if (sum > ALL) bad.push(`${sum} bytes in all, more than ${ALL}`); }

/** Is every recording what the game gives now? */
async function check() {
  const { files } = JSON.parse(fs.readFileSync(INDEX, 'utf8')), jobs = [], have = new Map(), bad = [];
  for (const [f, { holds }] of Object.entries(files)) { const got = unroll(fs.readFileSync(path.join(DIR, f))); for (const k of holds) { if (!(k in got)) { bad.push(`${f} has no ${k}`); continue; } have.set(k, J(got[k])); jobs.push([k, k.startsWith('asked ') ? Object.keys(got[k]) : k.startsWith('given ') ? [] : scriptsOf(got[k])]); } }
  const now = await played(jobs); for (const [k, text] of have) if (now.get(k) !== text) bad.push(`${k} is not what the game gives now`);
  size(bad); for (const b of bad) console.log('BAD: ' + b); console.log(bad.length ? `${bad.length} wrong` : `${jobs.length} recordings are what the game gives now`); if (bad.length) process.exitCode = 1;
}
/** How many values of the old game each program reads, live and recorded. */
async function count(only) {
  let odd = 0; const all = users().filter((u) => !only || nameOf(u).includes(only)), read = async (u, env) => { const d = folder(), r = await run(u, { ...env, ERAFABER_OLD_COUNT: d }), n = fs.readdirSync(d).reduce((s, f) => s + Number(fs.readFileSync(path.join(d, f), 'utf8')), 0); fs.rmSync(d, { recursive: true }); return [n, r.code]; };
  const both = async (u) => [await read(u, LIVE), await read(u, {})], tests = all.filter((u) => u.length === 1), got = new Map([...await many(tests, 6, both), ...await many(all.filter((u) => !tests.includes(u)), 2, both)]); // (a scenario fills the cores by itself, and has bounds of time)
  for (const u of all) { const [[a, x], [b, y]] = got.get(u); const ok = a === b && x === 0 && y === 0; if (!ok) odd++; console.log(`${nameOf(u)} | ${a} | ${b}${ok ? '' : ' | NOT THE SAME' + (x || y ? `, ended ${x} and ${y}` : '')}`); }
  console.log(odd ? `${odd} not the same` : `the same for each of ${all.length}`); if (odd) process.exitCode = 1;
}
if (isMainThread && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
  await (args.includes('--check') ? check() : args.includes('--count') ? count(only) : args.includes('--more') ? more() : make(only));
}
