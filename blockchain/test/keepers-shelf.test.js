// What the shelf takes (src/shelf.js; blockchain/CONTRACT.md, "Row 12c2"), by itself: a copy read, whole or not; every small line against the rule written here a second time; and what a sender who lies may give. Nothing throws.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canon, parseCanon } from '../src/canon.js';
import { blockHash, chainParams, readBlock } from '../src/chain.js';
import { KKEY } from '../src/keepers.js';
import { KEEPERS } from '../src/limits.js';
import { Node } from '../src/node.js';
import { EMPTY, judge, readCopy, readLine, shelfTakes } from '../src/shelf.js';
import { StateStore } from '../src/state-store.js';
import { Lands9, forged, markOf, person, quickCrypto } from './keepers-bench.js';

const { line: names, point } = KEEPERS;
/** A World of `n` lands up to `height`, all its points marked by all: {W, copies: height -> copy, on, line(...heights): a shelf that holds the copies of these}. */
async function made(n, height) {
  const W = await Lands9.make(n), a = W.nodes[0], copies = new Map(), on = { chain: W.gh, crypto: quickCrypto, params: chainParams(W.genesis) };
  while (a.head.height < height) {
    if (a.head.height % 7 === 0) await W.add(a.head.height % n); const r = await W.write(W.next()); assert.ok(r.ok);
    if (r.height % point === 0) { for (const p of W.people) assert.ok((await a.hear(await markOf(p, W.gh, r.height, r.hash))).ok); copies.set(r.height, await a.copy(r.height)); }
  }
  return { W, copies, on };
}
/** The copy with its state changed, digest, hash and marks made again by `by`: whole in all but what `change` broke. */
async function remade(c, gh, by, change, block = () => ({})) {
  const pairs = change(parseCanon(c.state)), text = await forged(c.block, (b) => ({ state: StateStore.fromPairs(pairs).digest(), ...block(b) }), by), b = readBlock(text, 9).block, { land, sig } = await markOf(by, gh, b.height, blockHash(b));
  return { block: text, marks: [{ land, sig }], state: canon(pairs) };
}
const record = (key, f) => (pairs) => pairs.map(([k, v]) => (k === key ? [k, canon(f(parseCanon(v)))] : [k, v]));

test('the chain names its last points: the state of the block after each of them holds the newest eight, the same in every node', async () => {
  const { W } = await made(3, 9 * point + 1), a = W.nodes[0], all = parseCanon(a.read(KKEY.line));
  assert.deepEqual(all, Array.from({ length: names }, (_, i) => [(9 - i) * point, a.hashAt((9 - i) * point)])); for (const n of W.nodes) assert.equal(n.read(KKEY.line), a.read(KKEY.line));
  // from the first on, with the genesis below it; the state of a point itself names those before it
  const late = await Node.create({ crypto: quickCrypto, genesis: W.genesis }); for (let h = 1; h <= 2 * point; h++) { assert.ok((await late.receive(await a.block(h))).ok); const list = parseCanon(late.read(KKEY.line)); assert.deepEqual(list, h <= point ? [[0, W.gh]] : [[point, a.hashAt(point)], [0, W.gh]], String(h)); }
});

test('a copy read: whole with all its marks, with one, with none, for its writer signed it; every single thing wrong with it is named, and nothing throws', async () => {
  const { W, copies, on } = await made(4, 3 * point), c = copies.get(3 * point), good = await readCopy(c, on), author = W.people[W.index(good.block.author)], other = W.people.find((p) => p !== author), stranger = await person(50);
  assert.ok(good.ok, good.why); assert.deepEqual(good.marked, W.people.map((p) => p.pub).sort()); assert.deepEqual([good.height, good.hash, good.marks.length, good.holders, good.names], [180, W.nodes[0].hashAt(180), 4, W.people.map((p) => p.pub).sort(), [[120, W.nodes[0].hashAt(120)], [60, W.nodes[0].hashAt(60)], [0, W.gh]]]);
  // the writer signed the block's hash and so its state: it counts among those who marked it, with its mark or without
  for (const k of c.marks) assert.deepEqual((await readCopy({ ...c, marks: [k] }, on)).marked, [...new Set([k.land, author.pub])].sort()); { const r = await readCopy({ ...c, marks: [] }, on); assert.deepEqual([r.ok, r.marked, r.marks], [true, [author.pub], []]); }
  const why = async (x, w) => { const r = await readCopy(x, on); assert.deepEqual([r.ok, r.why], [false, w], JSON.stringify(x)?.slice(0, 200)); };
  for (const x of [null, 1, 'x', [], {}, { ...c, block: 5 }, { ...c, state: null }, { ...c, marks: null }, { ...c, marks: {} }, { ...c, marks: [...c.marks].reverse() }, { ...c, marks: [{ land: 'x', sig: 'y' }] }]) await why(x, 'shape');
  await why({ ...c, block: 'x' }, 'block'); await why({ ...c, block: '{}' }, 'block'); await why({ ...c, block: await W.nodes[0].block(179) }, 'point'); await why({ ...c, block: await forged(c.block, () => ({ at: 9999 })) }, 'signature');
  for (const s of ['x', '1', '{}', '[1]', '[["a"]]', '[["a",1]]', '[["b","1"],["a","1"]]', '[["a","1"],["a","2"]]']) await why({ ...c, state: s }, 'state');
  await why({ ...c, state: '[]' }, 'digest'); await why({ ...c, state: copies.get(120).state }, 'digest');
  const sig = (await markOf(stranger, W.gh, 180, good.hash)).sig, mark = (await markOf(other, W.gh, 120, good.hash)).sig;
  for (const marks of [c.marks.map((m) => ({ ...m, sig: 'a'.repeat(128) })), [{ land: stranger.pub, sig }], [{ land: other.pub, sig: mark }]]) assert.deepEqual((await readCopy({ ...c, marks }, on)).marked, [author.pub]);
  // (those count for nothing, and the copy is whole by its writer alone); of the good ones among false ones only those count
  const some = await readCopy({ ...c, marks: c.marks.map((m, i) => (i === 0 ? m : { ...m, sig: 'b'.repeat(128) })) }, on); assert.deepEqual(some.marks, [c.marks[0]]);
  // the chain's records are of that block: a state made by hand, with its digest, its signature and its mark in order
  const hx = 'a'.repeat(64), bad = [[KKEY.now, (x) => ({ ...x, at: x.at + 1 })], [KKEY.now, (x) => ({ ...x, by: stranger.pub })], [KKEY.now, () => 5], [KKEY.term, (x) => ({ ...x, first: 181 })], [KKEY.term, (x) => ({ ...x, first: 0 })], [KKEY.term, (x) => ({ ...x, lot: 'x' })], [KKEY.term, (x) => ({ ...x, seed: 1 })], [KKEY.term, () => []],
    [KKEY.mark, (x) => ({ ...x, height: 120 })], [KKEY.mark, (x) => ({ ...x, by: [1] })], [KKEY.mark, (x) => ({ ...x, hash: '' })], [KKEY.line, () => []], [KKEY.line, (x) => x.slice(1)], [KKEY.line, (x) => [[121, x[0][1]], ...x.slice(1)]], [KKEY.line, (x) => [...x, [0, hx]]], [KKEY.line, (x) => [[120, 5], ...x.slice(1)]], [KKEY.line, () => ({})]];
  for (const [key, f] of bad) await why(await remade(c, W.gh, author, record(key, f)), 'records'); for (const key of [KKEY.now, KKEY.term, KKEY.mark, KKEY.line]) await why(await remade(c, W.gh, author, (p) => p.filter(([k]) => k !== key)), 'records');
  // the same by hand and nothing wrong: whole, and so is that of a writer who holds no land
  assert.ok((await readCopy(await remade(c, W.gh, author, (p) => p), on)).ok); assert.ok((await readCopy(await remade(c, W.gh, stranger, record(KKEY.now, (x) => ({ ...x, by: stranger.pub }))), on)).ok);
});

test('what is taken into every small line: 200,000 copies of all heights, seconds, marks and names, soon and late after the ones before, against the rule written a second time here', () => {
  const L = ['a', 'b', 'c'], F = 'founder', subsets = [[], ['a'], ['b'], ['a', 'b'], ['a', 'b', 'c'], ['x']], said = {}; let n = 0;
  /** The words of the contract, "What the shelf takes", over again. */
  const rule = (line, c, second) => {
    if (c.at > second) return null;
    if (line.length === 0) return c.marked.includes(F) ? [c] : null;
    const B = line.filter((e) => c.names.some(([h, x]) => h === e.height && x === e.hash)).sort((p, q) => q.height - p.height)[0], last = line[0];
    if (B === undefined || c.height <= B.height || c.height > B.height + 120 || c.height - B.height > c.at - B.at) return null;
    // the pace: for B and every copy below it, no more blocks above (the copy before that one + 120) than seconds since that one was taken
    for (const e of line.filter((x) => x.height <= B.height)) { const before = line.filter((x) => x.height < e.height).sort((p, q) => q.height - p.height)[0]; if (before !== undefined && c.height > before.height + 120 + second - e.taken) return null; }
    if (B === last) return [c, ...line];
    // the time to contest: 120 s since the copy that followed B was taken
    const next = line.filter((e) => e.height > B.height).sort((p, q) => p.height - q.height)[0]; if (second > next.taken + 120) return null;
    const of = (e) => new Set(e.marked.filter((x) => B.holders.includes(x))).size;
    return line.filter((e) => e.height > B.height).every((e) => of(c) > of(e)) ? [c, ...line.filter((e) => e.height <= B.height)] : null;
  };
  const entry = (height, tag, marked, holders = L, taken = 0) => ({ at: height + 5, hash: tag + height, height, holders, marked, taken }), now = 2000;
  // how long ago the copies were taken, the newest first: all in this second; one a minute; the newest just within the time to contest, or just past it; long ago
  const ages = [() => 0, (i) => 60 * i, (i) => 120 + 60 * i, (i) => 121 + 60 * i, () => 900];
  for (const heights of [[], [0], [60, 0], [120, 60, 0], [180, 60, 0], [240, 180, 120, 60], [240, 120, 0], [240, 120, 60, 0]]) for (const m0 of subsets) for (const m1 of heights.length > 2 ? subsets : [L]) for (const [h1, age] of [...ages.map((a) => [L, a]), [['b', 'c'], ages[1]]]) {
    const line = heights.map((h, i) => entry(h, 'w', i === 0 ? m0 : i === 1 ? m1 : L, i === 1 ? h1 : L, now - age(i)));
    for (const height of [60, 120, 180, 240, 300, 360]) for (const marked of [...subsets.slice(1), [F]]) for (const under of [...heights, -1]) for (const late of age === ages[1] ? [5, 4, 300] : [5]) {
      // it names those of the line up to `under`, and blocks of its own above
      const c = { ...entry(height, 'c', marked), at: height + late, names: [[height, 'other'], ...heights.filter((h) => h <= under).map((h) => [h, 'w' + h])] }, second = late === 300 && height === 360 ? height : now;
      const before = JSON.stringify(line), r = judge(line, c, second, F), want = rule(line, c, second), short = (l) => (l === null ? null : l.map((e) => e.hash)); assert.deepEqual(short(r.line), short(want), JSON.stringify([line, c, r.why])); assert.equal(JSON.stringify(line), before);
      said[r.why] = (said[r.why] || 0) + 1; n++;
    }
  }
  assert.ok(n > 200000, String(n)); for (const w of ['first', 'author', 'follows', 'contests', 'future', 'names none', 'not higher', 'seconds', 'too high', 'too soon', 'too late', 'fewer marks']) assert.ok(said[w] > 50, w + ' ' + said[w]);
  // never more than eight, and nothing older than what a state names
  let line = [entry(0, 'w', L)]; for (let h = 60; h < 1200; h += 60) { line = judge(line, { ...entry(h, 'w', ['a']), names: line.map((e) => [e.height, e.hash]) }, h + 5, F).line; assert.ok(line.length <= names); assert.equal(line[0].taken, h + 5); } assert.equal(line.length, names);
});

test('a shelf from the first copy on: the genesis\'s author begins it, others follow, marks are added to what is there, a copy given again changes nothing; what it answers, and what a node takes for an answer', async () => {
  const { W, copies, on } = await made(3, 5 * point), f = W.founder, first = copies.get(60), by = (c, ...who) => ({ ...c, marks: c.marks.filter((m) => who.some((i) => W.pub(i) === m.land)) });
  let S = EMPTY, clock = 5000; const put = async (c, second = (clock += 60)) => { const r = await shelfTakes(S, c, second, on); S = r.shelf; return [r.took, r.why]; };
  assert.deepEqual(await put(first), [false, 'author']); assert.equal(S, EMPTY);
  // (the author's mark counts where it wrote the block, as when it is alone at the beginning)
  const alone = await Node.create({ crypto: quickCrypto, genesis: W.genesis, signer: f }); for (let h = 1; h <= 60; h++) assert.ok((await alone.author({ at: h })).ok); await alone.hear(await alone.mark(60)); const g = await alone.copy(60);
  assert.deepEqual(await put(g, 59), [false, 'future']); assert.deepEqual(await put(g, 60), [true, 'first']); assert.deepEqual([S.number, S.line.length, S.line[0].marked], [1, 1, [f.pub]]); assert.deepEqual(await put(copies.get(120)), [false, 'names none']);
  // the World of the lands, with the genesis in the line as if they had begun it
  const held = W.people.map((p) => p.pub).sort(); S = { copy: null, line: [{ at: 0, hash: W.gh, height: 0, holders: held, marked: held, taken: 0 }], number: 0 };
  // (its writer counts among those who marked it)
  const wrote = readBlock(first.block, 9).block.author, [w, a, b] = [wrote, ...held.filter((p) => p !== wrote)].map((p) => W.index(p));
  assert.deepEqual(await put(copies.get(180)), [false, 'too high']); assert.deepEqual(await put(by(first, w)), [true, 'follows']); assert.deepEqual([S.line[0].marked, S.line[0].taken], [[wrote], clock]); const was = S;
  assert.deepEqual(await put(by(first, w)), [false, 'there already']); assert.equal(S, was); assert.deepEqual(await put({ ...by(first, a), state: null }), [false, 'marks']); assert.deepEqual([S.line[0].marked, S.line[0].taken], [[wrote, W.pub(a)].sort(), was.line[0].taken]); assert.equal(S.copy.marks.length, 2); assert.equal(S.number, was.number);
  // a mark counts only of who holds a land there: a stranger's, false or well signed, changes nothing, however many come, and the line stays one that a node reads
  { const { hash: h } = S.line[0], same = S, some = await Promise.all(Array.from({ length: 300 }, async (_, i) => { const { land, sig } = await markOf(await person(1000 + i), W.gh, 60, h); return { land, sig }; }));
    for (const marks of [[{ land: some[0].land, sig: 'a'.repeat(128) }], some.slice(0, 1), some.slice(1, 200).sort((x, y) => (x.land < y.land ? -1 : 1)), some.slice(200).sort((x, y) => (x.land < y.land ? -1 : 1)), []]) { assert.deepEqual(await put({ ...first, marks, state: null }), [false, 'there already']); assert.equal(S, same); assert.ok(readLine(S) !== null); } }
  for (const h of [120, 180, 240, 300]) assert.deepEqual(await put(copies.get(h)), [true, 'follows'], String(h)); assert.deepEqual(S.line.map((e) => e.height), [300, 240, 180, 120, 60, 0]); assert.deepEqual(parseCanon(S.copy.state), parseCanon(copies.get(300).state));
  // marks for one that is no longer the last count for it, and the last copy stays as it is; what is behind the last says nothing new
  const c = S.copy; assert.deepEqual(await put({ ...by(first, b), state: null }), [false, 'marks']); assert.equal(S.copy, c); assert.equal(S.line.find((e) => e.height === 60).marked.length, 3); assert.deepEqual(await put(copies.get(240)), [false, 'there already']);
  // the line as it is answered is one a node can use, and nothing else is
  assert.deepEqual(readLine(S), { line: S.line, number: S.number }); const e = S.line[0];
  for (const x of [null, 1, 'x', [], {}, { line: [], number: -1 }, { line: {}, number: 1 }, { line: [e, e], number: 1 }, { line: [{ ...e, at: '1' }], number: 1 }, { line: [{ ...e, holders: ['x'] }], number: 1 }, { line: [{ ...e, marked: null }], number: 1 }, { line: [{ ...e, more: 1 }], number: 1 }, { line: [{ ...e, taken: -1 }], number: 1 }, { line: [(({ taken, ...x }) => x)(e)], number: 1 }, { line: Array(9).fill(e), number: 1 }, { line: [{ ...e, hash: 'x' }], number: 1 }]) assert.equal(readLine(x), null, JSON.stringify(x)?.slice(0, 100));
});

test('two copies one on the other in the same instant, with the seconds nobody used while the World paused: the second is not taken, and the first can be contested for 120 s by the shelf\'s clock, however high others stand; then not any more', async () => {
  const { W, copies, on } = await made(4, 3 * point), held = W.people.map((p) => p.pub).sort(), thief = await person(50), gone = 1000;
  let S = { copy: null, line: [{ at: 0, hash: W.gh, height: 0, holders: held, marked: held, taken: 0 }], number: 0 }; const put = async (c, second) => { const r = await shelfTakes(S, c, second, on); S = r.shelf; return r.why; };
  for (const h of [60, 120]) assert.equal(await put(copies.get(h), h + 10), 'follows'); const before = S;
  /** A copy of the thief's that says it goes on from the last of the line, `up` blocks above, of the earliest second it may say. */
  const upon = (up) => {
    const [last] = S.line, height = last.height + up, at = last.at + up, points = Array.from({ length: Math.min(names, height / point) }, (_, i) => height - (i + 1) * point).map((h) => [h, S.line.find((e) => e.height === h)?.hash ?? 'e'.repeat(64)]);
    const say = [[KKEY.line, () => points], [KKEY.mark, (x) => ({ ...x, height: height - 30 })], [KKEY.now, () => ({ at, by: thief.pub })], [KKEY.term, (x) => ({ ...x, first: height })]];
    return remade(S.copy, W.gh, thief, (pairs) => say.reduce((p, [key, f]) => record(key, f)(p), pairs), () => ({ at, height }));
  };
  for (const up of [60, 120]) {
    S = before; const said = []; for (let k = 0; k < 4; k++) said.push(await put(await upon(up), gone));
    // none of them lies more than 120 above the true one until seconds went by
    assert.deepEqual(said, up === 60 ? ['follows', 'follows', 'too soon', 'too soon'] : ['follows', 'too soon', 'too soon', 'too soon']); assert.equal(S.line[0].height, 240);
    assert.equal(await put(await upon(120), gone + 59), 'too soon'); assert.equal(await put(await upon(60), gone + 60), 'follows'); assert.equal(S.line[0].height, 300);
    // the true side stands at 180, 120 below the last one: only the time since the first of them was taken counts
    const high = S; assert.equal(await put(copies.get(180), gone + 121), 'too late'); assert.equal(S, high); assert.equal(await put(copies.get(180), gone + 120), 'contests'); assert.deepEqual(S.line.map((e) => e.height), [180, 120, 60, 0]);
  }
});

test('what the block alone shows is refused before the state is read: no point, a second ahead, too high, an empty line without the author\'s mark', async () => {
  const { W, copies, on } = await made(3, 3 * point), held = W.people.map((p) => p.pub).sort(), S = { copy: null, line: [{ at: 0, hash: W.gh, height: 0, holders: held, marked: held, taken: 0 }], number: 0 }; let read = 0;
  const c = (h, more = {}) => ({ block: copies.get(h).block, marks: copies.get(h).marks, get state() { read++; return copies.get(h).state; }, ...more }), of = (h) => readBlock(copies.get(h).block, 9).block.at;
  for (const [shelf, x, second, why] of [[S, c(60, { block: await W.nodes[0].block(59) }), 9999, 'point'], [S, c(60), of(60) - 1, 'future'], [S, c(180), 9999, 'too high'], [EMPTY, c(60), 9999, 'author'], [EMPTY, c(60, { marks: [{ land: W.founder.pub, sig: 'a'.repeat(128) }] }), 9999, 'author']]) { const r = await shelfTakes(shelf, x, second, on); assert.deepEqual([r.took, r.why, r.shelf, read], [false, why, shelf, 0]); }
  assert.equal((await shelfTakes(S, c(60), of(60), on)).why, 'follows'); assert.ok(read > 0);
});

test('20,000 broken copies: a true one with characters changed, cut, repeated and fields of every wrong sort: none is taken that is not whole, none throws', { timeout: 60000 }, async () => {
  const { W, copies, on } = await made(3, 2 * point), held = W.people.map((p) => p.pub).sort(), c = copies.get(120), S = { copy: null, line: [{ at: 0, hash: W.gh, height: 0, holders: held, marked: held, taken: 0 }], number: 0 };
  let s = 5; const rnd = (n) => { s = (s * 48271) % 2147483647; return s % n; }, junk = [null, undefined, 0, -1, 1e999, '', 'x', [], {}, [[]], true, 'a'.repeat(64), () => 1, Symbol('x'), 5n];
  const hurt = (t) => { const i = rnd(t.length), j = i + 1 + rnd(9); return [t.slice(0, i), t.slice(0, i) + t.slice(j), t.slice(0, i) + '"' + t.slice(i), t.slice(0, i) + String.fromCharCode(32 + rnd(90)) + t.slice(i + 1), t.slice(0, i) + t.slice(i, j) + t.slice(i)][rnd(5)]; };
  let took = 0; const why = {};
  for (let k = 0; k < 20000; k++) {
    const x = { ...c, marks: c.marks.map((m) => ({ ...m })) }, what = rnd(8);
    if (what <= 1) x.block = hurt(c.block); else if (what <= 3) x.state = hurt(c.state); else if (what === 4) x[['block', 'marks', 'state'][rnd(3)]] = junk[rnd(junk.length)]; else if (what === 5) x.marks[rnd(3)][['land', 'sig'][rnd(2)]] = junk[rnd(junk.length)]; else if (what === 6) x.marks[rnd(3)] = junk[rnd(junk.length)]; else x.marks = JSON.parse(hurt(JSON.stringify([1, 2]) + ' ').replace(/[^[\]12,]/g, '').replace(/^$/, '1').replace(/^.*$/, '[1]'));
    const r = await shelfTakes(S, x, 9999, on); if (!r.took) assert.equal(r.shelf, S); else { took++; assert.ok(x.block === c.block && x.state === c.state); for (const m of r.shelf.copy.marks) assert.ok(c.marks.some((y) => y.land === m.land && y.sig === m.sig)); } why[r.why] = (why[r.why] || 0) + 1;
  }
  // (a mark that is spoiled in its signature or its land alone counts for nothing, and the copy is whole without it)
  assert.ok(took < 1500, JSON.stringify(why)); assert.ok(why.shape > 500 && why.digest > 500, JSON.stringify(why));
});
