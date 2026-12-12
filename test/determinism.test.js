// Determinism and portability of the simulation (NOTES.md "Determinism", ROADMAP stage 1):
// - the same seed and the same inputs give the same state hash at every 100th tick;
// - a world saved at any tick and loaded into a new World continues exactly like the original;
// - simulation modules import nothing from Node and use no wall clock, no Math.random and no
//   engine-dependent Math functions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { World, TICK_DT, canonicalJson, hashHex } from '../sim/world.js';
import { memoryStorage } from '../sim/storage.js';
import { plotOrigin, CONFIG } from '../sim/config.js';
import { TRUCE } from '../sim/rules.js';

const MINUTES = 20;
const TICKS = MINUTES * 60 * CONFIG.TICK_HZ;    // 12000
const HASH_EVERY = 100;

const unitsOf = (w, p, kind = 'settler') => [...w.units.values()].filter((u) => u.plotId === p.plotId && u.kind === kind);
const nodesOf = (w, plotId, type) => [...w.nodes.values()].filter((n) => n.plotId === plotId && n.type === type && n.amount > 0);
const give = (w, p, bag) => { const s = w.players.get(p.id).stock; for (const k in bag) s[k] = (s[k] || 0) + bag[k]; };
const box = (x, y, z, sx, sy, sz, extra = {}) => ({ shape: 'box', material: 'wood', x, y, z, sx, sy, sz, ...extra });

/** Three lands. The inputs depend only on the tick number and the world state, never on the run. */
function newScenario(seed = 11) {
  const w = new World({ seed });
  const [A, B, C] = ['Ana', 'Beto', 'Caio'].map((n) => w.join(n, `pub-${n}`));
  return { w, A, B, C };
}

/**
 * Inputs applied before tick `t` (commands between ticks, like the WebSocket and MCP would).
 * Every command may legitimately fail (a target died, a land is in truce): the error text is
 * recorded so both runs must fail the same way.
 */
function inputs(w, t, { A, B, C }, log) {
  const tryDo = (label, fn) => { try { fn(); } catch (e) { log.push(`${t} ${label}: ${e.message}`); } };
  const oa = plotOrigin(A.plotId), ob = plotOrigin(B.plotId), oc = plotOrigin(C.plotId);
  switch (t) {
    case 0: {
      // bare ground for building: A and C keep only their trees, bushes and pond
      for (const p of [A, C]) {
        for (const n of [...w.nodes.values()]) if (n.plotId === p.plotId && !['tree', 'bush', 'pond'].includes(n.type)) w.removeNode(p.id, n.id);
      }
      for (const n of [...w.nodes.values()]) {
        const o = plotOrigin(n.plotId ?? 0);
        const lx = n.x - o.x, lz = n.z - o.z;
        if (n.plotId === A.plotId && n.type !== 'pond' && lz > 15 && lz < 21) w.removeNode(A.id, n.id);   // where the wall goes
        if (n.plotId === C.plotId && n.type !== 'pond' && lx < 10 && lz < 10) w.removeNode(C.id, n.id);   // where the campfire goes
      }
      give(w, A, { wood: 30, rope: 6 });
      give(w, B, { bow: 2, crossbow: 2 });
      give(w, C, { wood: 20, iron: 6 });
      const [a1, a2, a3] = unitsOf(w, A);
      const trees = nodesOf(w, A.plotId, 'tree'), bushes = nodesOf(w, A.plotId, 'bush');
      tryDo('A gathers', () => w.orderUnits(A.id, [a1.id, a2.id], { type: 'gather', nodeId: trees[0].id }));
      tryDo('A picks fruit', () => w.orderUnits(A.id, [a3.id], { type: 'gather', nodeId: bushes[0].id }));
      const [b1] = unitsOf(w, B);
      tryDo('B equips', () => w.equipUnit(B.id, b1.id, 'bow'));
      tryDo('B guards', () => w.orderUnits(B.id, [b1.id], { type: 'guard', x: ob.x + 12, z: ob.z + 14 }));
      const wild = [...w.nodes.values()].filter((n) => n.plotId === null && n.type === 'tree')
        .sort((p, q) => Math.abs(p.x - oc.x) + Math.abs(p.z - oc.z) - (Math.abs(q.x - oc.x) + Math.abs(q.z - oc.z)))[0];
      tryDo('C expedition', () => w.orderUnits(C.id, unitsOf(w, C).map((u) => u.id), { type: 'gather', nodeId: wild.id }));
      break;
    }
    case 300:
      tryDo('A builds', () => w.placeParts(A.id, [box(4, 0, 18, 6, 1.8, 0.3), box(8.5, 0, 18, 1.6, 1.8, 0.3, { gate: true })]));
      tryDo('A workbench', () => w.buildStation(A.id, { type: 'workbench', x: 18, z: 5 }));
      tryDo('C campfire', () => w.buildStation(C.id, { type: 'campfire', x: 6, z: 6 }));
      break;
    case 600:
      tryDo('B raids A', () => w.orderUnits(B.id, unitsOf(w, B).slice(1).map((u) => u.id), { type: 'raid', plotId: A.plotId }));
      break;
    case 1200: {
      give(w, A, { bow: 1 });
      const [a1] = unitsOf(w, A);
      tryDo('A equips', () => w.equipUnit(A.id, a1.id, 'bow'));
      const foe = [...w.units.values()].find((u) => u.plotId === B.plotId);
      if (foe) tryDo('A attacks', () => w.orderUnits(A.id, [a1.id], { type: 'attack', target: { kind: 'unit', id: foe.id } }));
      break;
    }
    case 1500: tryDo('A crafts', () => w.craft(A.id, 'plank', 3)); break;
    case 2000: tryDo('C offers', () => w.market.createOffer(C.id, { give: { items: { wood: 5 } }, want: { items: { stone: 2 } } })); break;
    case 2100: {
      const offer = w.market.listOffers().find((o) => o.sellerId === C.id);
      if (offer) tryDo('A accepts', () => w.market.acceptOffer(A.id, offer.id));
      tryDo('A offers', () => w.market.createOffer(A.id, { give: { items: { food: 4 } }, want: { items: { iron: 1 } } }));
      tryDo('C gift', () => w.market.createOffer(C.id, { give: { items: { iron: 1 } }, want: {}, to: 'Beto' }));
      break;
    }
    case 2200: {
      const gift = w.market.listOffers().find((o) => o.sellerId === C.id && o.to === 'Beto');
      if (gift) tryDo('B takes gift', () => w.market.acceptOffer(B.id, gift.id));
      break;
    }
    case 3000: w.setOnline(C.id, false); break;                    // C goes offline: truce after TRUCE.OFFLINE_S
    case 3000 + TRUCE.OFFLINE_S * CONFIG.TICK_HZ + 50:
      tryDo('B raids C in truce', () => w.orderUnits(B.id, unitsOf(w, B).map((u) => u.id), { type: 'raid', plotId: C.plotId }));
      break;
    case 4000: {
      const bs = unitsOf(w, B);
      for (const u of bs) if (!u.weapon) tryDo('B arms', () => w.equipUnit(B.id, u.id, 'crossbow'));
      const wall = w.getPlot(A.plotId).parts[0];
      if (wall) tryDo('B sieges', () => w.orderUnits(B.id, bs.map((u) => u.id), { type: 'attack', target: { kind: 'part', id: wall.id, plotId: A.plotId } }));
      break;
    }
    case 4500: w.touch(C.id); break;                                  // an MCP call ends C's truce
    case 5000: tryDo('A plants', () => w.plantTree(A.id, { x: 3, z: 19 })); break;
    case 6000:
      tryDo('A recruits', () => w.recruit(A.id, 'animal'));
      tryDo('B raids C', () => w.orderUnits(B.id, unitsOf(w, B).map((u) => u.id), { type: 'raid', plotId: C.plotId }));
      break;
    case 7000: tryDo('A moves pile', () => w.setLandInfo(A.id, { stockpile: { x: 12, z: 10 } })); break;
    case 8000: {
      const remove = w.getPlot(A.plotId).parts.map((p) => p.id).slice(0, 1);
      if (remove.length) tryDo('A removes', () => w.removeParts(A.id, { ids: remove }));
      tryDo('C home', () => w.orderUnits(C.id, unitsOf(w, C).map((u) => u.id), { type: 'home' }));
      break;
    }
    case 9000: {
      const trees = nodesOf(w, A.plotId, 'tree');
      if (trees.length) tryDo('A gathers again', () => w.orderUnits(A.id, unitsOf(w, A).map((u) => u.id), { type: 'gather', nodeId: trees[0].id }));
      break;
    }
    case 10000: tryDo('B moves', () => w.orderUnits(B.id, unitsOf(w, B).map((u) => u.id), { type: 'move', x: ob.x + 3, z: ob.z + 3 })); break;
    default:
  }
  // keep A and B present (as an open WebSocket would)
  if (t % 500 === 0) { w.setOnline(A.id, true); w.setOnline(B.id, true); }
  assert.ok(oa && ob);
}

/** Runs ticks [from, to) with the scripted inputs; → hashes at every HASH_EVERY-th tick. */
function play(sc, from, to, log, events = null) {
  const hashes = [];
  if (events) sc.w.on('event', (e) => events.push(`${sc.w.tickCount} ${canonicalJson(e)}`));
  for (let t = from; t < to; t++) {
    inputs(sc.w, t, sc, log);
    sc.w.tick();
    if (sc.w.tickCount % HASH_EVERY === 0) hashes.push(`${sc.w.tickCount}:${sc.w.stateHash()}`);
  }
  return hashes;
}

test('tick takes a whole number of ticks; the constructor refuses the removed options', () => {
  const w = new World({ seed: 1 });
  assert.throws(() => w.tick(0.1), TypeError);
  assert.throws(() => w.tick(-1), TypeError);
  w.tick(); w.tick(3); w.tick(0);
  assert.equal(w.tickCount, 4);
  assert.equal(w.time, 4 * TICK_DT);
  assert.equal(w.time, 0.4);
  assert.throws(() => new World({ dataFile: 'x.json' }), /storage/);
  assert.throws(() => new World({ now: () => 0 }), /clock/);
});

test('stateHash: canonical (key order does not matter), excludes AI secrets, sees every change', () => {
  assert.equal(canonicalJson({ b: 1, a: [1, { d: 2, c: -0 }], u: undefined }), '{"a":[1,{"c":0,"d":2}],"b":1}');
  assert.match(hashHex('abc'), /^[0-9a-f]{32}$/);
  assert.notEqual(hashHex('abc'), hashHex('abd'));
  let n = 0;
  const w1 = new World({ seed: 4, newSecret: () => `secret-a-${++n}` });
  const w2 = new World({ seed: 4, newSecret: () => `secret-b-${++n}` });
  for (const w of [w1, w2]) { w.join('Ana', 'pub-ana'); w.join('Beto'); w.tick(20); }
  assert.notEqual([...w1.players.values()][0].aiSecret, [...w2.players.values()][0].aiSecret);
  assert.equal(w1.stateHash(), w2.stateHash(), 'AI secrets are not part of the hash');
  const w3 = new World({ seed: 4 });
  w3.join('Ana', 'pub-other'); w3.join('Beto'); w3.tick(20);
  assert.notEqual(w3.stateHash(), w1.stateHash(), 'public keys are part of the hash');
  const before = w1.stateHash();
  [...w1.units.values()][0].needs.hunger -= 1e-9;
  assert.notEqual(w1.stateHash(), before, 'a tiny change in a need changes the hash');
});

test(`same seed and inputs give the same state hash at every ${HASH_EVERY}th tick over ${MINUTES} game minutes`, () => {
  const runs = [];
  for (let r = 0; r < 2; r++) {
    const sc = newScenario();
    const log = [], events = [];
    const hashes = play(sc, 0, TICKS, log, events);
    runs.push({ sc, log, events, hashes });
  }
  const [a, b] = runs;
  assert.equal(a.hashes.length, TICKS / HASH_EVERY);
  for (let i = 0; i < a.hashes.length; i++) assert.equal(b.hashes[i], a.hashes[i], `hash at ${a.hashes[i].split(':')[0]}`);
  assert.deepEqual(b.log, a.log, 'the same commands failed the same way');
  assert.deepEqual(b.events, a.events, 'the same events in the same order');
  // the scenario really exercised the simulation (not a world standing still)
  const kinds = (k) => a.events.filter((e) => e.includes(`"kind":"${k}"`)).length;
  assert.ok(kinds('hit') > 10, `units fought (${kinds('hit')} hits)`);
  assert.ok(kinds('raid') >= 1, `a raid stole goods (${kinds('raid')})`);
  assert.ok(kinds('truce') >= 2, 'a land entered and left truce');
  const w = a.sc.w;
  assert.ok(w.players.get(a.sc.A.id).stats.raided > 0 || w.players.get(a.sc.C.id).stats.raided > 0);
  assert.ok(!a.log.some((l) => /^2100 A accepts/.test(l)), `the trade went through (${a.log.join('; ')})`);
  assert.ok(new Set(a.hashes.map((h) => h.split(':')[1])).size > a.hashes.length * 0.9, 'the state keeps changing');
});

test('a world saved at an arbitrary tick and loaded continues exactly like the one that kept running', () => {
  // save points: early, while shots are in flight / paths are queued, and late in the run
  const base = newScenario();
  const log = [];
  const points = [];
  let wantShots = true, wantQueue = true;
  for (let t = 0; t < TICKS && points.length < 4; t++) {
    inputs(base.w, t, base, log);
    base.w.tick();
    const now = base.w.tickCount;
    if (now === 777) points.push({ tick: now, why: 'early' });
    else if (wantShots && base.w.shots.length > 0 && now > 1200) { wantShots = false; points.push({ tick: now, why: 'shots in flight' }); }
    else if (wantQueue && base.w._pathQueue.length > 0 && now > 2000) { wantQueue = false; points.push({ tick: now, why: 'path requests queued' }); }
    else if (now === 7333) points.push({ tick: now, why: 'late' });
  }
  assert.ok(points.some((p) => p.why === 'shots in flight'), 'a save point with shots in flight');
  assert.ok(points.some((p) => p.why === 'path requests queued'), 'a save point with queued paths');

  for (const point of points) {
    const orig = newScenario();
    const log1 = [];
    play(orig, 0, point.tick, log1);
    assert.equal(orig.w.tickCount, point.tick);
    const storage = memoryStorage();
    orig.w.storage = storage;
    orig.w.save();
    const copy = { ...orig, w: new World({ seed: 999, storage }) };   // the seed comes from the save
    assert.equal(copy.w.load(), true);
    assert.equal(copy.w.tickCount, point.tick);
    assert.equal(copy.w.stateHash(), orig.w.stateHash(), `hash right after loading (${point.why}, tick ${point.tick})`);
    const end = Math.min(TICKS, point.tick + 3000);
    const logA = [], logB = [], evA = [], evB = [];
    const ha = play(orig, point.tick, end, logA, evA);
    const hb = play(copy, point.tick, end, logB, evB);
    assert.ok(ha.length >= 25);
    for (let i = 0; i < ha.length; i++) assert.equal(hb[i], ha[i], `after loading at ${point.tick} (${point.why}): hash at ${ha[i].split(':')[0]}`);
    assert.deepEqual(logB, logA);
    assert.deepEqual(evB, evA, 'the loaded world emits the same events (notice cooldowns included)');
  }
});

// Every field of the world, a unit, a shot and a player must be either saved (and hashed) or
// derived from what is saved. A new field fails here until it is classified.
const WORLD_SAVED = ['seed', 'tickCount', 'reclaimRules', 'nextId', 'rng', 'players', 'plots', 'nodes', 'regrow', 'units', 'shots', 'loot',
  '_wanderT', '_pathQueue', '_noticeAt', '_noticePruneT', 'market'];
const WORLD_DERIVED = ['storage', '_newSecret', '_reclaimDefaults', 'origins', 'nav', 'byPub', 'bySecret', 'byLegacyToken', '_solidGrid', '_partById', '_stationById', '_events',
  '_plotDirty', '_landDirty', '_nodesDirty', '_hpDirty'];

test('every piece of world, unit, shot and player state is saved or derived', () => {
  const sc = newScenario();
  const log = [];
  let sawShot = false;
  for (let t = 0; t < 4500; t++) {
    inputs(sc.w, t, sc, log);
    sc.w.tick();
    const w = sc.w;
    for (const u of w.units.values()) {
      const saved = w._unitSave(u);
      for (const k of Object.keys(u)) assert.ok(k in saved || (k.startsWith('_') && k.slice(1) in saved.sim), `unit field ${k} is saved`);
    }
    if (w.shots.length) {
      sawShot = true;
      const snapShots = w.snapshot().shots;
      for (const k of Object.keys(w.shots[0])) assert.ok(k in snapShots[0], `shot field ${k} is saved`);
    }
    if (t % 500 === 0) {
      const snapPlayers = w.snapshot().players;
      [...w.players.values()].forEach((p, i) => { for (const k of Object.keys(p)) assert.ok(k in snapPlayers[i], `player field ${k} is saved`); });
    }
  }
  assert.ok(sawShot);
  const unknown = Object.keys(sc.w).filter((k) => !WORLD_SAVED.includes(k) && !WORLD_DERIVED.includes(k));
  assert.deepEqual(unknown, [], 'new World fields must be saved in snapshot() or listed as derived');
});

test('a snapshot without secrets loads into a world with the same hash and fresh AI secrets', () => {
  const sc = newScenario(5);
  sc.w.tick(321);
  const snap = JSON.parse(JSON.stringify(sc.w.snapshot({ secrets: false })));
  const w2 = new World({ seed: 1 });
  w2.loadState(snap);
  assert.equal(w2.stateHash(), sc.w.stateHash());
  for (const p of w2.players.values()) assert.ok(p.aiSecret && w2.getPlayerBySecret(p.aiSecret) === p);
  for (const p of sc.w.players.values()) if (p.pub) assert.equal(w2.getPlayerByPub(p.pub)?.id, p.id, 'public keys survive');
});

// ---------- portability: what the simulation modules may use ----------

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../sim');

/** Relative imports of a module, transitively, starting from world.js. → [file names] */
function simulationGraph(entry = 'world.js') {
  const seen = new Set();
  const bad = [];
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const src = fs.readFileSync(path.join(SERVER, file), 'utf8');
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      const spec = m[1] || m[2];
      if (!spec.startsWith('./')) { bad.push(`${file} imports "${spec}"`); continue; }
      visit(spec.slice(2));
    }
  };
  visit(entry);
  return { files: [...seen], bad };
}

/** Source without comments (dmath.js explains in comments which Math functions it avoids). */
function code(file) {
  const src = fs.readFileSync(path.join(SERVER, file), 'utf8');
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
}

const FORBIDDEN = [
  [/\bDate\.now\b|\bnew Date\b|\bDate\(\)/, 'the wall clock'],
  [/\bperformance\b/, 'performance (wall clock)'],
  [/\bMath\.random\b/, 'Math.random (use the seeded Rng)'],
  [/\bcrypto\b/, 'crypto (AI secrets come from newSecret)'],
  [/\bprocess\b/, 'process'],
  [/\b(setTimeout|setInterval|setImmediate|queueMicrotask|requestAnimationFrame)\b/, 'timers'],
  [/\brequire\s*\(/, 'require'],
  [/\bMath\.(sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|asinh|acosh|atanh|hypot|pow|exp|expm1|log|log1p|log2|log10|cbrt)\b/, 'an engine-dependent Math function (use dmath.js)'],
  [/\*\*/, 'the ** operator (pow is not exactly specified)'],
  [/\b(localeCompare|toLocaleString|toLocaleLowerCase|toLocaleUpperCase|Intl)\b/, 'locale-dependent behaviour'],
];

test('the simulation imports nothing from Node and stays out of storage.js', () => {
  const { files, bad } = simulationGraph();
  assert.deepEqual(bad, [], 'only relative imports inside sim/');
  for (const f of ['world.js', 'units.js', 'needs.js', 'market.js', 'nav.js', 'world-geom.js', 'rules.js', 'config.js', 'dmath.js', 'emitter.js']) {
    assert.ok(files.includes(f), `${f} is part of the simulation graph`);
  }
  assert.ok(!files.includes('storage.js'), 'storage.js (node:fs) is injected, never imported by the simulation');
  assert.ok(!files.includes('index.js') && !files.includes('mcp.js'));
});

test('simulation modules use no wall clock, no Math.random, no timers and no engine-dependent math', () => {
  const files = [...new Set([...simulationGraph().files, 'state-delta.js', 'storage.js'])];
  const problems = [];
  for (const f of files) {
    const src = code(f);
    for (const [re, what] of FORBIDDEN) {
      const m = re.exec(src);
      if (m) problems.push(`${f}: ${what} ("${m[0]}")`);
    }
  }
  assert.deepEqual(problems, []);
  // the checker itself works
  assert.ok(FORBIDDEN.some(([re]) => re.test('const t = Date.now();')));
  assert.ok(FORBIDDEN.some(([re]) => re.test('x = Math.hypot(a, b)')));
  assert.ok(!FORBIDDEN.some(([re]) => re.test(code('dmath.js'))), 'comments are ignored');
});
