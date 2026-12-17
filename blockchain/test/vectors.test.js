// The conformance vectors in Node: every vector of blockchain/test/vectors/ gives exactly its
// ending, reason, fuel, result, digest and (Era version 2) store after, in its order and in
// reverse order. (The same vectors
// run in Chromium and Firefox with engines.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { run, ENDING_NAMES, REASON_V2 } from '../src/box.js';
import { VECTOR_FILES, runVectors } from './vectors.js';
import { programFiles } from './build-vectors.mjs';
import { faultDefs } from './vector-defs.js';

const load = (f) => JSON.parse(fs.readFileSync(new URL('./vectors/' + f, import.meta.url), 'utf8'));
const sets = VECTOR_FILES.map((f) => [f, load(f)]);
const files = programFiles();
const runOne = async (source, input, budget) => run(source, input, budget);
const show = (fs) => fs.slice(0, 10).map((f) => `${f.file} "${f.id}": ${f.differences.join('; ')}`).join('\n');

test('every vector gives its ending, fuel, result and digest', async () => {
  const r = await runVectors(sets, files, runOne);
  assert.ok(r.count > 10000, 'the vectors are all there: ' + r.count + ' runs');
  assert.deepEqual(r.failures, [], show(r.failures));
});

test('the same vectors in reverse order give the same', async () => {
  const back = sets.map(([f, vs]) => [f, [...vs].reverse()]).reverse();
  const r = await runVectors(back, files, runOne);
  assert.deepEqual(r.failures, [], show(r.failures));
});

test('the vector files cover the samples, every attack on candidate A, and the three faults', () => {
  const ids = new Map(sets.map(([f, vs]) => [f, vs.map((v) => v.id)]));
  const samples = ids.get('samples.json');
  for (const p of ['P1 craft', 'P2 needs, N=12', 'P3 path', 'P4 runaway']) assert.ok(samples.includes(p), p);
  assert.equal(samples.filter((id) => id.startsWith('P5 ')).length, 41, 'the 41 hostile sections');
  const attacks = ids.get('attacks.json');
  for (const a of ['01', '02', '03', '04', '05', '06', '08', '09', '10', '11', '12', '13', '14']) assert.ok(attacks.some((id) => id.startsWith(a + ' ')), 'attack ' + a);
  assert.deepEqual(ids.get('faults.json'), faultDefs().map((d) => d.id));
});

test('the three faults of candidate A end as the box says they must', () => {
  const faults = load('faults.json');
  assert.deepEqual(faults.map((v) => ENDING_NAMES[v.ending]), ['out of fuel', 'out of memory', 'refused']);
});

test('the digest covers the codes, the fuel and the result, not the reader\'s text or line', () => {
  const lang = new Map(load('language.json').map((v) => [v.id, v]));
  const a = lang.get('fault: no field'), b = lang.get('fault: no field (another name, the same digest)');
  assert.equal(a.digest, b.digest);
  const ra = run(a.source, 'null'), rb = run(b.source, 'null');
  assert.notEqual(ra.text, rb.text);
  assert.equal(ra.digest, rb.digest);
});

test('state.json holds the proof of delivery 2: trades through declared keys, both failures unchanged, reach, fuel and depth through calls', () => {
  const state = load('state.json');
  const byId = new Map(state.map((v) => [v.id, v]));
  const ending = (id) => { const v = byId.get(id); assert.ok(v, id); return [ENDING_NAMES[v.ending], v.reason]; };
  const same = (v) => JSON.stringify(Object.entries(v.storeAfter).sort()) === JSON.stringify(Object.entries(v.budget.store || {}).sort());
  for (const v of state) {
    assert.equal(v.budget && v.budget.version, v.id.startsWith('entries: in version 1') || v.id.startsWith('version 1 ') ? undefined : v.id.includes('version the box does not have') ? 99 : 2, v.id); // 99: it was 3 until Era version 3 existed (chain-box-paths)
    if (v.ending !== 0 && v.storeAfter) assert.ok(same(v), v.id + ': a run that does not end ok changes nothing');
  }
  const ok = byId.get('trade: 4 wood for 20 coins, both sides change');
  assert.equal(ok.ending, 0);
  assert.deepEqual([ok.storeAfter['goods/alice/wood'], ok.storeAfter['goods/bob/wood'], ok.storeAfter['coins/alice'], ok.storeAfter['coins/bob'], ok.storeAfter['goods/carol/wood']], ['6', '6', '70', '10', '7']);
  for (const id of ['trade fails: the seller lacks the goods, the store is unchanged', 'trade fails: the buyer lacks the coins after the goods were written, the store is unchanged']) {
    assert.deepEqual(ending(id), ['fault', REASON_V2.failed]);
    assert.ok(same(byId.get(id)), id);
  }
  assert.deepEqual(ending('trade with a reach that lacks the buyer\'s coins: a write outside reach is a fault, nothing kept'), ['fault', REASON_V2.outsideReach]);
  // a callee acts within its own reach, whoever calls it (the maintainer's decision of delivery 3, which replaced "a caller cannot lend reach")
  const own = byId.get('a market that may write only goods calls trade: trade writes the coins within its own reach (a call neither narrows nor widens it)');
  assert.deepEqual([own.ending, own.storeAfter['coins/alice'], own.storeAfter['coins/bob']], [0, '70', '10']);
  assert.deepEqual(ending('a program that may write all coins gains nothing by calling trade: trade still cannot touch carol'), ['fault', REASON_V2.outsideReach]);
  assert.deepEqual(ending('allowances: consume of more than is left is a fault (215), nothing kept'), ['fault', REASON_V2.beyondAllowance]);
  assert.equal(byId.get('allowances: two programs given allowances of the same thing each consume their own').result, '[[3,0,0],[4,0,0],0]');
  assert.equal(byId.get('allowances: a call that consumed and failed under attempt gives it back').result, '[{"ending":1,"ok":false,"reason":214},{"ending":1,"ok":false,"reason":214},[3,0,0]]');
  const spin = byId.get('fuel passes through calls: a callee that loops for ever ends the run out of fuel at the budget');
  assert.deepEqual([ENDING_NAMES[spin.ending], spin.fuel], ['out of fuel', spin.budget.fuel]);
  assert.deepEqual(ending('depth passes through calls: 201 calls between programs inside one another end too deep'), ['too deep', 0]);
  assert.deepEqual(ending('depth passes through calls: 200 calls between programs inside one another end ok'), ['ok', 0]);
  assert.ok(state.length >= 100);
});

test('era4.json holds Era version 4: fuel() on every budget (sweeps), the decimals, the long-key price', () => {
  const era4 = load('era4.json');
  const sweeps = era4.filter((v) => v.sweep);
  assert.ok(sweeps.length >= 8, sweeps.length + ' sweeps');
  for (const v of sweeps) {
    assert.equal(v.budget.version, 4, v.id);
    assert.equal(v.sweep[0], 0, v.id + ': from a budget of 0');
    assert.ok(v.counts[ENDING_NAMES.indexOf('out of fuel')] > 0 && (v.counts[0] || 0) + (v.counts[1] || 0) > 0, v.id + ': budgets that run out and budgets that end');
    assert.ok(/fuel\(\)/.test(v.source), v.id + ' reads fuel()');
  }
  assert.ok(sweeps.reduce((n, v) => n + v.sweep[1] + 1, 0) > 5000, 'thousands of budgets');
  for (const v of era4.filter((x) => !x.sweep)) assert.ok(v.budget && [3, 4].includes(v.budget.version), v.id);
  for (const w of ['fcmp', 'fadd', 'fsub', 'fuel()', 'version 3 has no', '2,000 characters']) assert.ok(era4.some((v) => v.id.includes(w)), w);
  const fuel = (id) => era4.find((v) => v.id === id).fuel;
  assert.ok(fuel('version 4: has of a key of 2,000 characters costs more than in version 3 (version 4)') > fuel('version 4: has of a key of 2,000 characters costs more than in version 3 (version 3)'));
});
