// The recordings of the old game (tape.js, recorded/; blockchain/README.md, "The recordings"): a fault in them is found by the comparison that reads them and named, a call that was not recorded is refused with
// the text of both, they keep their bounds; and nothing of the chain, its tests, tools and scenarios reaches the rules of sim/ any more (blockchain/CONTRACT.md, "Row 12c6", 12c6a).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DIR, Miss, World, asked, given, indexOf, judged, reelOf, refusal, withReel } from './tape.js';
import { lockstep } from './game-lockstep.js';
import { Pair, gameWorld } from './lands-build.js';
import { TEXTS } from './lands-war.js';
import { Lands } from '../game/lands.js';
import { situation } from '../game/situations.mjs';

const J = JSON.stringify, ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
/** Some lands of a situation beside the old game, as lands.test.js has them all: none may part. */
function beside(name, only, besides) { const { parted: [first] } = lockstep(name, { besides, lifted: true, make: () => new Lands(TEXTS), only }); if (first) { const [tick, land, cause, what] = first; throw new Error(`${name} tick ${tick}: land ${land} parted, ${cause}: ${what}`); } }
/** The World a situation begins with, by the name it is recorded under. */
const keyOf = (name) => { const { seed } = situation(name).world; return Object.values(indexOf().files).flatMap((f) => f.holds).find((k) => k.startsWith('World ') && JSON.parse(k.slice(6)).seed === seed); };
/** The least that is more than a double. */
const next = (v) => { const f = new Float64Array([v]), i = new BigInt64Array(f.buffer); i[0] += v < 0 ? -1n : 1n; return f[0]; };
const name = (text) => JSON.parse(text)[0], crafts = (reel, run) => run.ops.flatMap((o, i) => (name(reel.texts[o]) === 'craft' ? [i + 1] : []));
/** The answers of a run, [call, answer], and back again (tape.js: each call by how far it is from the one before). */
const answers = (run) => { const out = []; let at = 0; for (let i = 0; i < run.res.length; i += 2) out.push([at += run.res[i], run.res[i + 1]]); return out; };
const kept = (list) => { let at = 0; return list.sort((a, b) => a[0] - b[0]).flatMap(([k, a]) => { const d = k - at; at = k; return [d, a]; }); };
/** The recording of a World with one change in every way through it that is played after the situation has begun; change(run, reel) says whether it found its place. */
function changed(key, change) { const reel = reelOf(key); let n = 0; for (const run of reel.runs) if (change(run, reel)) n++; assert.ok(n > 0, 'nothing to change'); return reel; }

test('as they are recorded the lands are beside the old game: what the faults below are planted in', () => {
  beside('craft', [13, 14]); beside('hunger', HUNGRY);
});
const HUNGRY = [7, 8];

test('a need recorded one unit in its last place too high is found, and the unit and the tick named', () => {
  const key = keyOf('hunger'), ids = [...situation('hunger').world.units.values()].filter((u) => HUNGRY.includes(u.plotId)).map((u) => u.id); let put = null;
  const reel = changed(key, (run) => { for (const [table, field, kind, rows] of run.cols) if (table === 'units' && field === 'needs.hunger' && kind === 2) for (const row of rows) { if (!ids.includes(row[0])) continue; for (let i = 1; i < row.length; i += row[i + 1] === -1 ? 3 : 2) if (row[i + 1] === -1) { put = [row[0], row[i + 2]]; row[i + 2] = next(row[i + 2]); return true; } } return false; });
  assert.ok(next(put[1]) > put[1] && next(put[1]) - put[1] < 1e-13);
  assert.throws(() => withReel(key, reel, () => beside('hunger', HUNGRY)), (e) => { assert.match(e.message, /^hunger tick \d+: land [78]\b.*"needs"/); assert.ok(ids.some((id) => e.message.includes(id))); return true; });
});

test('goods recorded one too many are found, and the land, its goods and the tick named', () => {
  const key = keyOf('craft'), owner = situation('craft').world.plots[13].ownerId;
  const reel = changed(key, (run) => { for (const [table, field, kind, rows] of run.cols) if (table === 'players' && field === 'stock.plank' && kind === 0) for (const row of rows) if (row[0] === owner && row.length > 2) { row[row.length - 1] += 1; return true; } return false; });
  assert.throws(() => withReel(key, reel, () => beside('craft', [13, 14])), /^Error: craft tick \d+: land 13 differs from the game while its units agree: \[\["stock",.*"plank"/);
});

test('an answer left out of the recording is found: a refusal that is not there any more', () => {
  const key = keyOf('craft'), reel = changed(key, (run, all) => { const at = crafts(all, run), l = answers(run), i = l.findIndex(([k, a]) => at.includes(k) && a[0] === 'e'); if (i < 0) return false; l.splice(i, 1); run.res = kept(l); return true; });
  assert.throws(() => withReel(key, reel, () => beside('craft', [13, 14])), /^Error: craft order at \d+ \(.*"craft".*\): the programs refused \(.*\) it, the game took it/);
});

test('two answers that changed places are found: a craft that was made and one that was refused in the same tick', () => {
  const key = keyOf('craft'), reel = changed(key, (run, all) => {
    const l = answers(run), said = new Map(l), at = crafts(all, run), no = at.find((k) => said.get(k)?.[0] === 'e' && at.includes(k - 1) && said.get(k - 1)?.[0] !== 'e'); if (!no) return false;
    const [a, b] = [said.get(no - 1), said.get(no)]; run.res = kept([...l.filter(([k]) => k !== no && k !== no - 1), [no - 1, b], ...(a ? [[no, a]] : [])]); return true;
  });
  assert.throws(() => withReel(key, reel, () => beside('craft', [13, 14])), /^Error: craft order at \d+ \(.*"craft".*\): the programs took it, the game refused it/);
});

test('a call that is not on the tape is refused with its text and that of the recorded one, never passed over: another value, another order of the calls, one left out, something written by the test, a World nobody began', () => judged(() => {
  const at = (change) => { const s = situation('craft'), W = s.world, owner = W.plots[13].ownerId, [a, b, c] = s.orders(W, 0), give = (o, n = 0) => (o.craft ? W.craft(owner, o.craft.recipe, o.craft.times + n) : W.orderUnits(owner, o.units, o.order)); W.lift(); change({ W, a, b, c, give, stock: W.players.get(owner).stock }); }, both = (a, b) => (e) => { assert.ok(e.message.startsWith('the old game was not asked this: ') && e.message.includes(a) && e.message.includes('it was asked: ') && e.message.includes(b), e.message); return true; };
  at(({ a, b, c, give }) => { give(a); give(b); give(c); });
  assert.throws(() => at(({ a, b, c, give }) => { give(a); give(b); give(c, 1); }), both('"plank",3]', '"plank",2]')); assert.throws(() => at(({ b, give }) => give(b)), both('"orderUnits"', '"orderUnits"')); assert.throws(() => at(({ c, give }) => give(c)), both('"plank",2]', '"orderUnits"'));
  assert.throws(() => at(({ a, W, give }) => { give(a); W.tick(7); }), both('["tick",[7]]', '"orderUnits"')); assert.throws(() => at(({ a, b, give, stock }) => { give(a); stock.wood += 1; give(b); }), both('["players",', '"orderUnits"'));
  assert.throws(() => new World({ seed: 987654321 }), /nothing is recorded of World \{"seed":987654321\}/); assert.throws(() => asked('partCost', { shape: 'box' }), /the old game was not asked this: \["partCost",\[\{"shape":"box"\}\]\]/); assert.throws(() => given('nothing'), /nothing is recorded of given nothing/);
}));

/** Fails with the text of the call that was asked and of the one recorded. */
const both = (a, b) => (e) => { assert.ok(e instanceof Miss, String(e?.stack || e)); const [asks, was] = e.message.split('it was asked: '); assert.ok(asks.startsWith('the old game was not asked this: ') && asks.includes(a) && was?.includes(b), e.message); return true; };
test('an order more in a situation, which the lands refuse, is not taken for one that the old game refused too: of a land that is compared, and of one that is only played', () => {
  const more = (plot) => (t) => (t === 10 ? [{ plot, craft: { recipe: 'plank', times: 3000 } }] : []);
  judged(() => { for (const plot of [13, 1]) assert.throws(() => beside('craft', [13, 14], more(plot)), both('"plank",3000]', '["tick",[1]]')); });
});

test('an order that is not on the tape fails through Pair.give, and the tape gives no answer after it, not to a call that is recorded either', () => {
  const key = 'World {"seed":22}', w = gameWorld(22, 2), P = new Pair(w), W = w.world; assert.ok(Object.values(indexOf().files).some((f) => f.holds.includes(key)));
  judged(() => {
    const asks = () => P.give(w.plots[0], { type: 'dismiss', id: 'nobody of this name' }); let first; assert.throws(asks, (e) => { first = e; return both('"dismissUnit"', '[')(e); });
    assert.throws(() => W.tick(1), (e) => e === first); assert.throws(asks, (e) => e === first);
  });
});

test('a miss that a catch hides all the same fails the test file, the thread and the scenario it happened in; one that the caller judges does not', () => {
  const tape = new URL('./tape.js', import.meta.url).href, run = (code) => spawnSync(process.execPath, ['--input-type=module', '-e', `import { asked, judged } from '${tape}'; import { Worker } from 'node:worker_threads'; ${code}`], { encoding: 'utf8', timeout: 60000 });
  const hides = "try { asked('partCost', 'hidden'); } catch {}", bad = (r) => { assert.notEqual(r.status, 0); assert.match(r.stderr, /the old game was not asked this: \["partCost",\["hidden"\]\]/); };
  bad(run(hides)); assert.equal(run('judged(() => { ' + hides + ' });').status, 0); assert.equal(run('await judged(async () => { await null; ' + hides + ' });').status, 0);
  const thread = (code) => run(`new Worker(${J(`Promise.all([import('${tape}'), import('node:worker_threads')]).then(([{ asked }, { parentPort }]) => { ${code}; parentPort.postMessage({ ok: true }); })`)}, { eval: true }).on('message', () => console.log('answered'));`);
  const r = thread(hides); bad(r); assert.doesNotMatch(r.stdout, /answered/); assert.match(thread('').stdout, /answered/);
  const scenario = (checks) => run(`process.send = (m) => console.log('sent'); await import('${tape}?child'); const { asked: ask } = await import('${tape}?child'); try { ask('partCost', 'hidden'); } catch {} process.send({ result: { checks: ${J(checks)} } });`);
  const good = scenario([{ pass: true }]); bad(good); assert.doesNotMatch(good.stdout, /sent/); assert.match(scenario([{ pass: false }]).stdout, /sent/);
});

test('of two long calls that differ far from their beginning the place where they do is shown', () => {
  const tail = (c) => J(['placeParts', ['x'.repeat(900) + c + 'y'.repeat(900)]]), key = keyOf('craft'), reel = reelOf(key), W0 = 'World {"seed":0,"scene":"long"}';
  const begin = reel.texts.indexOf('["begin",[]]'); reel.texts.push(tail('RECORDED')); reel.runs = [{ ...reel.runs[0], ops: [begin, reel.texts.length - 1] }]; delete reel.heads;
  judged(() => withReel(W0, reel, () => { const W = new World({ seed: 0, scene: 'long' }); assert.throws(() => W.placeParts('x'.repeat(900) + 'ASKED' + 'y'.repeat(900)), both('ASKED', 'RECORDED')); }));
});

test('what the old game said is passed on by refusal(), a miss is not', () => { assert.equal(refusal(new Error('no room')), 'no room'); assert.throws(() => judged(() => { try { asked('partCost', 'nothing'); } catch (e) { refusal(e); } }), Miss); });

test('they are within their bounds, 1 MB a file and 10 MB together, each named in the index with what it holds and who reads it; and they say that they are never made again', () => {
  const { files, note } = indexOf(), there = fs.readdirSync(DIR).filter((f) => f !== 'index.json').sort(); assert.deepEqual(there, Object.keys(files).sort()); let all = 0;
  for (const f of there) { const { size } = fs.statSync(path.join(DIR, f)); all += size; assert.ok(size <= 1e6, `${f}: ${size}`); assert.ok(files[f].holds.length && files[f].users.length); for (const u of files[f].users) assert.ok(fs.existsSync(path.join(ROOT, u.split(' ')[0])), u); }
  assert.ok(all <= 1e7, String(all)); const holds = Object.values(files).flatMap((f) => f.holds); assert.equal(new Set(holds).size, holds.length); assert.match(note, /never made again, and never from the chain/);
});

// ---------------------------------------------------------------- what is reached
/** The files that need the old game: its recorder and the comparison of the numbers. They go with sim/ in row 12c6d. */
const WITH_IT = ['blockchain/test/old-game.mjs', 'blockchain/test/record-game.mjs', 'blockchain/test/rules-old.test.js'];
/** The old game's own modules outside sim/ and server/: they go with it too. Everything else of the site, the helper, the Worker and the tools stands on net/ (row 12c6b). */
const OLD = ['client/host-worker.js', 'client/old-page.js', 'client/world-host.js', 'client/world-panel.js', 'client/world-store.js', 'cloud/old-worker.js', 'scripts/world-node.mjs'];
const walk = (dir, out = []) => { for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) { const f = path.posix.join(dir, e.name); if (e.isDirectory()) { if (!['node_modules', 'gen', 'recorded'].includes(e.name)) walk(f, out); } else if (/\.m?js$/.test(e.name)) out.push(f); } return out; };
/** The files a file names in an import, an export, an import() or a URL beside itself; its text without comments. */
function named(file, memory) {
  if (memory.has(file)) return memory.get(file); const text = fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, ''), out = new Set();
  for (const m of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\bnew URL\(\s*)(['"`])(\.[^'"`\n]*)\1/g)) { const to = path.posix.join(path.posix.dirname(file), m[2]); if (/\.m?js$/.test(to) && fs.existsSync(path.join(ROOT, to))) out.add(to); else if (/(^|\/)sim\//.test(m[2])) out.add(to); }
  memory.set(file, [...out]); return memory.get(file);
}
test('nothing of blockchain/ and of the chain\'s scenarios reaches a rule of sim/, by itself or through what it imports, but for the recorder and the comparison of the numbers', (t) => {
  const memory = new Map(), files = [...walk('blockchain'), ...walk('scripts/verify').filter((f) => /\/(lib|scenarios)\/chain-/.test(f))], bad = []; let looked = 0;
  for (const file of files.filter((f) => !WITH_IT.includes(f))) {
    const seen = new Set(), way = (f, from) => {
      if (seen.has(f)) return; seen.add(f); looked++;
      for (const to of named(f, memory)) {
        if (WITH_IT.includes(to)) bad.push(`${file}: ${[...from, f, to].join(' -> ')}`);
        else if (to.startsWith('sim/')) bad.push(`${file}: ${[...from, f, to].join(' -> ')}`); else way(to, [...from, f]);
      }
    };
    way(file, []);
  }
  t.diagnostic(J({ files: files.length, looked })); assert.ok(files.length > 300 && looked > 3000); assert.deepEqual(bad, []);
  // and no text that is a path into it, however it is read
  const paths = files.filter((f) => !WITH_IT.includes(f) && f !== 'blockchain/test/recorded.test.js').flatMap((f) => [...fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '').matchAll(/['"`](?:\.\.?\/)*(?:\.\.\/)+(sim\/[\w./-]*)/g)].map((m) => `${f}: ${m[1]}`));
  // (the study of 2026-10 that measures an earlier commit writes that commit's own imports anew; it refuses to run since the box changed after it)
  assert.deepEqual(paths.filter((p) => p !== 'blockchain/study/fuel/lib/before.mjs: sim/'), []);
});

test('nothing imports sim/ but the old game itself: the page, its workers, the helper, the network, the tools and the Worker stand on net/', () => {
  const memory = new Map(), files = ['client', 'cloud', 'helper', 'net', 'scripts'].flatMap((d) => walk(d)).filter((f) => !f.startsWith('scripts/verify/')), of = (f) => named(f, memory).filter((to) => to.startsWith('sim/'));
  assert.ok(files.length > 50); assert.deepEqual(files.filter((f) => of(f).length > 0).sort(), OLD); assert.deepEqual(walk('net').flatMap((f) => named(f, memory).filter((to) => !to.startsWith('net/'))), []);
});

test('the Worker that is published holds nothing of the old game: bundled with the genesis of a build in its place, as wrangler does', async () => {
  const at = path.join(ROOT, 'cloud'), config = JSON.parse(fs.readFileSync(path.join(at, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  // (the esbuild that wrangler itself uses)
  const esbuild = createRequire(createRequire(import.meta.url).resolve('wrangler'))('esbuild'), alias = { name: 'alias', setup(b) { b.onResolve({ filter: /./ }, ({ path: p }) => (Object.hasOwn(config.alias, p) ? { namespace: 'built', path: p } : null)); b.onLoad({ filter: /./, namespace: 'built' }, () => ({ contents: 'export const GENESIS = null;' })); } };
  assert.deepEqual(config.alias, { 'erafaber-chain-genesis': '../dist/genesis.js' });
  const { metafile } = await esbuild.build({ absWorkingDir: ROOT, bundle: true, entryPoints: [path.join(at, config.main)], external: ['cloudflare:workers'], format: 'esm', logLevel: 'silent', metafile: true, platform: 'neutral', mainFields: ['module', 'main'], conditions: ['workerd', 'worker', 'browser'], plugins: [alias], write: false });
  const inputs = Object.keys(metafile.inputs); assert.ok(inputs.includes('blockchain/relay/worker.js') && inputs.includes('net/relay-proto.js')); assert.deepEqual(inputs.filter((f) => /^(sim|server|client)\/|old/.test(f)), []);
});
