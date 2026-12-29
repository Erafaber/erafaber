// The relay's shelf stopped at any point and started again, lost, and filled again by the maintainer (blockchain/CONTRACT.md, "Row 12c5a", "The number never goes down", "A lost shelf is filled again by the maintainer alone").
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { canon, parseCanon } from '../src/canon.js';
import { FileStore } from '../relay/files.js';
import { fillText } from '../relay/wire.js';
import { settled, told, world } from './keepers-sim.js';
import './shelf-sim.js';
import { person } from './keepers-bench.js';
import { MortalStorage } from './tab-lib.js';
import { Stand, Store, T0, codec, firstOf, putOf, row } from './shelf-lib.js';

const WORLD = await row(4, 360), { W, texts, node } = WORLD, founder = W.founder;
/** Five copies on a storage, one after the other, with a mark that comes later for each; onTold(line, number) at every answer. */
async function play(storage, onTold = () => {}) {
  const S = new Stand(W, { at: 70, pace: 1, storage }); if ((await S.wait(S.open(), 1000)).value === undefined) return S; // (a storage that died answers nothing)
  const F = S.one(founder), A = S.one(W.people[0], node), tell = (x) => { if (x !== undefined && x.line.length > 0) onTold(x); return x; };
  tell((await S.wait(F.give(await firstOf(W, texts)), 20000)).value);
  for (const h of [120, 180, 240, 300]) { await S.run(1000 * (h + 5 - S.second)); tell((await S.wait(A.put({ ...(await node.copy(h)), marks: [], state: null }), 20000)).value); const { land, sig } = await marked(h); tell((await S.wait(A.put({ block: texts[h - 1], marks: [{ land, sig }], state: null }), 20000)).value); if (storage.dead) return S; }
  return S;
}
/** A storage that takes real time: the simulated clock stands still while it works (shelf-lib.js Stand.run). */
function patient(inner) { let n = 0; const o = { busy: () => n > 0 }; for (const k of ['get', 'put', 'delete', 'list']) o[k] = async (...a) => { n++; try { return await inner[k](...a); } finally { n--; } }; return o; }
const marked = async (h) => { const { markOf } = await import('./keepers-bench.js'); return markOf(W.people.find((p) => p.pub !== parseCanon(texts[h - 1]).author), W.gh, h, node.hashAt(h)); };
/** What a relay started on this storage says and holds. */
async function opened(all, at = 400) { const storage = new Store(); storage.m = new Map(all); const S = await new Stand(W, { at, pace: 1, storage }).open(), A = S.one(W.people[0], node), { line, number } = (await S.wait(A.read())).value, copy = line.length === 0 ? null : (await S.wait(A.get(line[0].hash))).value; return { A, S, copy, line, number, storage }; }

test('stopped before and after every write in turn: started again it holds the last copy it told of or the one after it, whole, and its number has not gone down; it goes on from there, and what is of no copy is deleted', async (t) => {
  const count = new MortalStorage(); await play(count); const n = count.writes; t.diagnostic(n + ' writes'); assert.ok(n >= 15, 'the opening, a state and a record for each of five copies, four marks');
  for (let k = 1; k <= n; k++) for (const done of [false, true]) {
    const storage = new MortalStorage(); storage.dies = k; storage.done = done; let last = { line: [], number: 0 }; await play(storage, (x) => { last = x; });
    const o = await opened(storage.all), what = k + ' ' + done + ' ' + storage.names.at(-1), top = o.line[0]?.height ?? 0, was = last.line[0]?.height ?? 0;
    assert.ok(o.number >= last.number, what); assert.ok(top === was || top === was + 60, what + ': ' + top + ' after ' + was); if (top === was) for (const land of last.line[0]?.marked ?? []) assert.ok(o.line[0].marked.includes(land), what);
    if (top > 0) { assert.ok((await node.copyOf(o.copy)).ok, what); assert.equal(o.line[0].hash, node.hashAt(top)); }
    // the states that are kept are those the record names, and no others
    const kept = parseCanon(o.storage.m.get('shelf')).kept; assert.deepEqual((await o.storage.list('copy/')).map((x) => x.slice(5)), [...kept].sort(), what);
    if (top > 0 && top < 300 && k % 3 === 0) assert.equal((await o.S.wait(o.A.put({ ...(await node.copy(top + 60)), state: null }))).value.line[0].height, top + 60, what);
  }
});

test('nothing written, a record that does not read, a last copy that is damaged or gone: an empty line, whose number is above any that was given; the states kept are those that may still be gone on from', async () => {
  const S = new Store(), full = await play(S), { number } = full.desk.info, last = full.desk.info.line[0].hash; assert.equal(full.desk.info.line.length, 5); assert.ok(number > T0 / 1000);
  assert.deepEqual(parseCanon(S.m.get('shelf')).kept, full.desk.info.line.filter((e, i) => i === 0 || full.second - full.desk.info.line[i - 1].taken <= 120).map((e) => e.hash));
  for (const [what, change] of [['nothing', (m) => m.clear()], ['no record', (m) => m.set('shelf', '{"x":1}')], ['cut', (m) => m.set('shelf', m.get('shelf').slice(0, 50))], ['gone', (m) => m.delete('copy/' + last)], ['damaged', (m) => m.set('copy/' + last, new Uint8Array([1, 2, 3]))]]) {
    const m = new Map(S.m); change(m); const o = await opened(m); assert.deepEqual(o.line, [], what); assert.ok(o.number > number, what + ' ' + o.number + ' ' + number); assert.equal((await opened(o.storage.m, 5000)).number, o.number, 'it is written at once'); assert.deepEqual(await o.storage.list('copy/'), []);
  }
});

test('a storage that fails takes no copy and says so, holds what it held, and takes the same copy when it is well', async () => {
  const m = new MortalStorage(), S = await new Stand(W, { at: 70, pace: 1, storage: m }).open(), F = S.one(founder), A = S.one(W.people[0], node); await S.wait(F.give(await firstOf(W, texts))); await S.run(1000 * (125 - S.second));
  m.fails = new Error('the disk is full'); const r = (await S.wait(A.put({ ...(await node.copy(120)), state: null }))).value; assert.deepEqual([r.why, r.line[0].height], ['storage', 60]); m.fails = null; assert.equal((await S.wait(A.put({ ...(await node.copy(120)), state: null }))).value.line[0].height, 120);
});

test('a lost shelf: nothing but the copy the maintainer\'s statement names is taken, with its state; not under another\'s key, for another copy, number, state, or a second time; the old first copy, given again by anybody but the genesis\'s author, does not come back', async () => {
  const o = await opened(new Map()), { A, S } = o, copy = await node.copy(300), body = await codec.pack(copy.block + '\n' + copy.state), statement = { hash: node.hashAt(300), height: 300, number: o.number }, by = async (x, who = founder) => who.sign(fillText(W.gh, x)), fill = async (x, sig, b = body) => (await S.wait(A.fill(x, sig, b))).value;
  assert.equal((await S.wait(S.one(W.people[1]).give(await firstOf(W, texts)))).value.why, 'author');
  assert.equal((await fill(statement, await by(statement, W.people[0]))).why, 'signature'); const other = { ...statement, number: o.number + 1 }; assert.equal((await fill(other, await by(other))).why, 'number'); assert.equal((await fill({ ...statement, x: 1 }, await by(statement))).why, 'shape');
  const wrong = await node.copy(240); assert.equal((await fill(statement, await by(statement), await codec.pack(wrong.block + '\n' + wrong.state))).why, 'another copy'); assert.equal((await fill(statement, await by(statement), await codec.pack(copy.block + '\n' + wrong.state))).why, 'digest'); assert.equal((await fill(statement, await by(statement), new Uint8Array([1, 2]))).why, 'unpacked'); assert.deepEqual((await S.wait(A.read())).value.line, []);
  const r = await fill(statement, await by(statement)); assert.deepEqual([r.why, r.line.map((e) => e.height), r.number], [undefined, [300], o.number + 1]); assert.equal((await S.wait(A.get(statement.hash))).value.state, copy.state);
  assert.equal((await fill(statement, await by(statement))).why, 'not empty'); assert.equal((await S.wait(A.put({ ...(await node.copy(360)), state: null }))).value.line[0].height, 360);
  // lost again: the old statement is of another number
  const again = await opened(new Map(), 700); assert.equal((await again.S.wait(again.A.fill(statement, await by(statement), body))).value.why, 'number');
});

test('three lands play on when the shelf was lost and filled again: they stop, are told, and go on from the copy with nothing lost but the last minutes; also when the copy is an older one', { timeout: 60000 }, async () => {
  for (const back of [0, 1]) {
    const S = await world(3, { every: 8000, ms: 310000, seed: 'lost ' + back }), x = S.live.get(0), kept = S.shelf.line[back], copy = await x.node.copy(kept.height), body = await codec.pack(copy.block + '\n' + copy.state); await S.shelf.empty(); await S.run(30000);
    for (const y of S.live.values()) assert.ok(told(y, 'waiting').length > 0); const statement = { hash: kept.hash, height: kept.height, number: S.shelf.desk.info.number }, sig = await S.W.founder.sign(fillText(S.W.gh, statement)), c = S.shelf.client(await person(5), () => x.node); let r = null; c.fill(statement, sig, body).then((v) => { r = v; }); await S.run(1000); assert.deepEqual([r?.why, r?.line.length], [undefined, 1]);
    await S.run(120000); assert.ok(S.shelf.line[0].height > kept.height); const { faults } = await settled(S); assert.deepEqual(faults.filter((f) => !/written \d+ s after/.test(f)), []);
  }
});

test('files: a storage in a folder keeps texts and bytes, each written whole or not at all, and opens again', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-shelf-')); try {
    const S = new FileStore(dir), bytes = Uint8Array.from({ length: 3000 }, (_, i) => i & 255); await S.put('shelf', '{"a":1}'); await S.put('copy/ab', bytes); await S.put('shelf', '{"a":2}'); fs.writeFileSync(path.join(dir, 'half.part'), 'x');
    const T = new FileStore(dir); assert.equal(await T.get('shelf'), '{"a":2}'); assert.deepEqual(new Uint8Array(await T.get('copy/ab')), bytes); assert.deepEqual(await T.list('copy/'), ['copy/ab']); await T.delete('copy/ab'); await T.delete('copy/ab'); assert.equal(await T.get('copy/ab'), undefined); await assert.rejects(T.put('../x', 'y'));
    const o = await play(patient(new FileStore(path.join(dir, 'world')))); assert.equal(o.desk.info.line[0].height, 300); const again = await new Stand(W, { at: 400, storage: new FileStore(path.join(dir, 'world')) }).open(); assert.deepEqual(again.desk.info.line, o.desk.info.line); assert.equal(canon(again.desk.info.line), canon(o.desk.info.line));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
