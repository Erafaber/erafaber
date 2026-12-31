// The lists of scripts/verify/moved/ by themselves (blockchain/CONTRACT.md, "Row 12c6c" and "Row 12c6d"): every check that the scenarios
// made on the old game, and every test of its rules, its node and its page, has one place on the new World, or a reason. That the places of
// the checks are made and pass is asked of a run (scripts/verify/moved.mjs); those of the tests are tests there are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { DIFFERENCES } from '../blockchain/game/differences.js';
import { bare, faultsIn, oldChecks, oldTests, testsIn, testsMoved, unmet, wrongPlace } from '../scripts/verify/moved.mjs';

const known = DIFFERENCES.map((d) => d.id), scenarios = fs.readdirSync(new URL('../scripts/verify/scenarios/', import.meta.url)).map((f) => f.replace(/\.mjs$/, ''));

test('the names of the old checks are those written down before anything was moved', () => {
  const old = oldChecks(), names = Object.entries(old).flatMap(([n, o]) => o.checks.map((c) => `${n}: ${c}`));
  assert.equal(names.length, 832);
  assert.equal(crypto.createHash('sha256').update(names.join('\n')).digest('hex'), 'a8ce4d264f11befe519ef2198ec7e32c7da2b987348b4760c1f522607643d6c4');
  for (const [n, o] of Object.entries(old)) assert.equal(new Set(o.checks).size, o.checks.length, n);
});

for (const name of Object.keys(oldChecks())) test(`${name}: every old check has one place, or a reason`, () => { assert.deepEqual(faultsIn(name, { known, scenarios }), []); });

test('the names of the old tests are those written down before anything was moved', () => {
  const names = Object.entries(oldTests()).flatMap(([f, titles]) => titles.map((t) => f + ': ' + t));
  assert.equal(names.length, 813);
  assert.equal(crypto.createHash('sha256').update(names.join('\n')).digest('hex'), 'a8f282bd492b88cda30ff8ae0bcf1bbb82a6ccd088681bbac087d4d3260b5273');
  assert.equal(new Set(names).size, names.length);
});

const moved = testsMoved({ known });
test('the places of the old tests: each named test or check is there, no title has two places, and what is gone says why', () => { assert.deepEqual(moved.faults, []); });
test('every old test, and every check of the scenario chain-game, is still a test of its file or has a place in a list tests-*.json', () => {
  const left = Object.entries(moved.without);
  assert.ok(left.length === 0, 'without a place yet:\n' + left.map(([f, titles]) => `${f} (${titles.length})\n${titles.map((t) => '    ' + t).join('\n')}`).join('\n'));
});

test('a named test counts only as the title of a test that runs, and as one alone', () => {
  const source = [
    "test('goods are kept', () => {});", "  test('goods are counted twice', { timeout: 9 }, () => {});", "// test('goods in a comment', () => {});", "test.skip('goods nobody looks at', () => {});",
    "simTest('a \\'quoted\\' word', async () => {});", "for (const n of [1]) test(`${n} lands of ${n > 1 ? 'some' : 'one'} at work`, () => {});", "test('cut in two, for ' + n, () => {});", "const s = 'goods in a text';", "r.ok('the goods are home', true);",
  ].join('\n'), files = { 'scripts/verify/scenarios/trade.mjs': source, 'test/goods.test.js': source }, of = (now, checks = {}) => wrongPlace(now, checks, { source: (f) => files[f] ?? null });
  assert.deepEqual(testsIn(source).map((t) => t.title), ['goods are kept', 'goods are counted twice', "a 'quoted' word", "${n} lands of ${n > 1 ? 'some' : 'one'} at work", 'cut in two, for ']);
  for (const good of ['goods are kept', 'goods are counted', "a 'quoted'", '3 lands of some at work', 'cut in two, for 25 minutes']) assert.equal(of('test/goods.test.js: ' + good), '', good);
  for (const bad of ['goods are not kept', 'goods in a comment', 'goods nobody looks at', 'goods in a text', 'the goods are home', '3 lands of some at rest']) assert.match(of('test/goods.test.js: ' + bad), /no test of the file/, bad);
  assert.match(of('test/goods.test.js: goods are'), /2 tests of the file begin so/); assert.match(of('test/other.test.js: goods are kept'), /no such file/); assert.match(of('goods are kept'), /neither/);
  assert.equal(of('scenario trade: the goods are home'), ''); assert.equal(of('scenario trade: ... and more', { trade: ['... and more of it'] }), ''); assert.match(of('scenario trade: the goods are lost'), /no check/); assert.match(of('scenario war: the goods are home'), /no such scenario/);
  files['scripts/verify/scenarios/peace.mjs'] = "import { checks } from '../lib/peace-checks.mjs';\nimport { other } from '../lib/other.mjs';"; files['scripts/verify/lib/peace-checks.mjs'] = "r.ok('nobody strikes', true);"; files['scripts/verify/lib/other.mjs'] = "r.ok('nobody is asked', true);";
  assert.equal(of('scenario peace: nobody strikes'), ''); assert.match(of('scenario peace: nobody is asked'), /no check/);
});

test('a title without a place, one with two, a reason that says nothing: each is found', () => {
  const old = { 'test/gone.test.js': ['one', 'two', 'three'] }, at = 'test/moved-checks.test.js: a title without a place', entry = (x) => ({ file: 'test/gone.test.js', list: 'tests-x.json', now: [at], ...x }), of = (...places) => testsMoved({ known: ['ids'], old, places });
  const well = of(entry({ old: ['one', 'two'] }), entry({ differs: 'ids', old: 'three' })); assert.deepEqual(well, { faults: [], without: {} });
  assert.deepEqual(of(entry({ old: 'one' })).without, { 'test/gone.test.js': ['two', 'three'] });
  for (const [wrong, says] of [[{ old: ['one', 'one'] }, /2 times/], [{ old: 'four' }, /not a test of the old file/], [{ now: [], old: 'one' }, /neither a place nor a reason/], [{ gone: 'no need', old: 'one' }, /what it asked and why/], [{ differs: 'so', old: 'one' }, /no id/], [{ file: 'test/x.test.js', old: 'one' }, /no file of the old tests/], [{ now: ['test/moved-checks.test.js: no such'], old: 'one' }, /no test of the file/], [{ note: '', old: 'one' }, /unknown field note/]]) assert.ok(of(entry(wrong)).faults.some((f) => says.test(f)), String(says));
});

test('a place counts only when its check was made and passed, whatever the engine', () => {
  assert.equal(bare('chromium: the page opens'), 'the page opens');
  assert.equal(bare('[firefox] the page opens'), 'the page opens');
  const every = Object.fromEntries(scenarios.map((n) => [n, []]));
  assert.ok(Object.keys(oldChecks()).some((n) => unmet(n, every).length > 0), 'nothing was made: places are missing');
});
