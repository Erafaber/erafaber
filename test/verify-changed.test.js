// `npm run verify -- --changed` (scripts/verify/lib/changed.mjs) leaves out scenarios when only documents, the
// report or a chain- scenario changed. That is right only while no other scenario loads any of
// them: the last tests here walk what the scenarios load, and fail when one starts to. If one fails, do not add
// the file to a list to pass: the link makes `--changed` wrong, so take the link away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scenariosFor, readChainScenarios, changedPaths, isChainScenario, isDocument, isReport } from '../scripts/verify/lib/changed.mjs';
import { codeOf, reachOf } from '../scripts/verify/lib/chain-reach.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCENARIOS = fs.readdirSync(path.join(ROOT, 'scripts/verify/scenarios')).map((f) => f.replace(/\.mjs$/, ''));
const CHAIN_SET = ['chain', 'chain-absent', 'chain-agent', 'chain-box', 'chain-building', 'chain-claims', 'chain-copies', 'chain-fights', 'chain-grounds', 'chain-inbox', 'chain-keepers', 'chain-lands', 'chain-links', 'chain-market', 'chain-messages', 'chain-money', 'chain-page', 'chain-shelf', 'chain-site', 'chain-tab', 'chain-terrain', 'chain-world', 'determinism'];

test('only documents, the report of agents\' times and a chain- scenario: the chain scenarios and determinism', () => {
  for (const paths of [
    ['NOTES.md', 'BACKLOG.md', 'docs/DESIGN.md', 'docs/plan/features.json'],
    ['scripts/verify/scenarios/chain-box.mjs', 'scripts/verify/lib/chain-scenarios.json', 'scripts/verify/README.md'],
    ['.claude/CLAUDE.md', '.claude/agents/builder.md', 'cloud/README.md'],
    ['scripts/agent-times.mjs'],
  ]) {
    const r = scenariosFor(paths, SCENARIOS);
    assert.equal(r.all, false, paths.join());
    assert.deepEqual([...r.names].sort(), CHAIN_SET, paths.join());
  }
});

test('any other file, beside those or alone, nothing changed, or git not answering: every scenario', () => {
  for (const p of [
    'blockchain/src/box.js', 'blockchain/game/land.era', 'blockchain/game/rules.js', 'blockchain/relay/worker.js', 'blockchain/test/vectors/era4.json', 'net/limits.js', 'client/main.js', 'client/old-world.js', 'client/notes.md', 'blockchain/CHARTER.md', 'helper/index.js', 'cloud/worker.js', 'cloud/wrangler.jsonc',
    'package.json', 'package-lock.json', 'test/site.test.js', 'scripts/build-site.mjs', 'scripts/agent-times.js', 'client/agent-times.mjs',
    'scripts/verify/run.mjs', 'scripts/verify/lib/changed.mjs', 'scripts/verify/lib/check.mjs', 'scripts/verify/lib/chain-tab-browser.mjs', 'scripts/verify/lib/box-probe.mjs', 'scripts/verify/moved.mjs', 'scripts/verify/moved/live.json',
    'scripts/verify/scenarios/chain.mjs', 'scripts/verify/scenarios/site.mjs', '.claude/settings.json', '.claude/workflows/delivery.js',
    'a-new-folder/x.js', 'client/blockchain/x.js', 'blockchain.js', 'x/docs/y.js',
  ]) {
    for (const paths of [[p], ['docs/DESIGN.md', p, 'NOTES.md']]) {
      const r = scenariosFor(paths, SCENARIOS);
      assert.ok(r.all && r.why.startsWith(p), p);
      assert.deepEqual(r.names, SCENARIOS, p);
    }
  }
  for (const paths of [[], null]) assert.deepEqual(scenariosFor(paths, SCENARIOS).names, SCENARIOS);
});

test('the changed files: edited, staged, new, deleted, moved (both paths), names with spaces and accents; ignored files never', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-changed-'));
  try {
    const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: dir, stdio: 'pipe' });
    const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); };
    git('init', '-q');
    for (const f of ['net/edited.js', 'net/staged.js', 'net/gone.js', 'net/moved.js']) put(f, `${f} with enough text for git to see it moved\n`);
    put('.gitignore', 'data/\n');
    git('add', '-A'); git('commit', '-q', '-m', 'x');
    assert.deepEqual(changedPaths(dir), []);
    put('net/edited.js', 'other\n'); put('net/staged.js', 'other\n'); git('add', 'net/staged.js');
    fs.rmSync(path.join(dir, 'net/gone.js'));
    fs.mkdirSync(path.join(dir, 'blockchain')); git('mv', 'net/moved.js', 'blockchain/moved.js');
    put('new folder/a.js', '1\n'); put('new folder/é.js', '1\n'); put('data/world.json', '{}');
    assert.deepEqual(changedPaths(dir).sort(), ['blockchain/moved.js', 'net/edited.js', 'net/gone.js', 'net/moved.js', 'net/staged.js', 'new folder/a.js', 'new folder/é.js']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('chain-scenarios.json lists every chain- scenario and can say nothing of another one', () => {
  assert.deepEqual(Object.keys(readChainScenarios()).sort(), SCENARIOS.filter((n) => n.startsWith('chain-')).sort());
  for (const bad of ['{"site":{"timeoutS":1}}', '{"chain":{"timeoutS":1}}', '{"chain-box":{"timeoutS":0}}', '{"chain-box":{"timeoutS":"9"}}', '{"chain-box":{"heavy":1}}']) assert.throws(() => readChainScenarios(bad), /chain-scenarios\.json/, bad);
});

// ---------------------------------------------------------------- the guard

const FEW = scenariosFor(['NOTES.md'], SCENARIOS).names, fileOf = (n) => `scripts/verify/scenarios/${n}.mjs`;
/** What the scenarios play without a text in their own code that names it: the page and its worker, the published Worker, the player's helper, and the runner itself. */
const PLAYED = ['client/main.js', 'client/tab-host.js', 'cloud/worker.js', 'helper/index.js', 'blockchain/tab/site.mjs', 'scripts/dev-host.mjs', 'scripts/verify/run.mjs'];
const texts = (f) => codeOf(fs.readFileSync(path.join(ROOT, f), 'utf8')).strings;

test('every file of scripts/verify/lib/ is loaded', () => {
  const files = ['.', 'lib', 'scenarios'].flatMap((d) => fs.readdirSync(path.join(ROOT, 'scripts/verify', d)).filter((f) => /\.(mjs|json)$/.test(f)).map((f) => path.posix.join('scripts/verify', d, f))), code = files.filter((f) => f.endsWith('.mjs'));
  // (a worker is named by its file alone: a page fetches it from the server that the scenario put it on)
  const named = new Map(code.map((f) => [f, texts(f)])), unused = files.filter((f) => f.includes('/lib/') && !code.some((g) => g !== f && named.get(g).some((s) => s.endsWith(path.posix.basename(f)))));
  assert.deepEqual(unused, ['scripts/verify/lib/chain-reach.mjs'], 'files that nothing loads (chain-reach.mjs: this test does)');
});

test('no scenario outside the few loads a chain- scenario, a document or the report', () => {
  const rest = SCENARIOS.filter((n) => !FEW.includes(n)).map(fileOf), from = [...rest, ...PLAYED.filter((f) => !f.endsWith('run.mjs'))], all = reachOf(from);
  assert.ok(rest.length >= 12 && all.length > 150 && ['blockchain/src/chain.js', 'blockchain/game/lands.js', 'client/relay-link.js', 'net/relay-proto.js', 'scripts/verify/lib/page-lib.mjs'].every((f) => all.includes(f)), `files met: ${all.length}`);
  const wrong = (list) => list.filter((f) => isChainScenario(f) || isReport(f)); assert.deepEqual(wrong(all), []);
  const reads = all.filter((f) => !/\/(chain-reach|changed)\.mjs$/.test(f)).flatMap((f) => texts(f).filter((s) => /^[\w./-]+$/.test(s) && [path.posix.join(path.posix.dirname(f), s), path.posix.normalize(s)].some((p) => (isDocument(p) && fs.existsSync(path.join(ROOT, p))) || p === 'docs' || p === '.claude')).map((s) => `${f}: ${s}`));
  assert.deepEqual(reads, [], 'documents read by what a scenario loads');
  // a way put in on purpose is found, whether it is imported, put together or lies in a file that the scenario loads
  const one = fileOf('site'), far = 'scripts/verify/lib/page-lib.mjs', box = fileOf('chain-box');
  for (const [file, line, to] of [[one, "import './chain-box.mjs';", box], [one, `const f = path.join(ROOT, '${box}');`, box], [far, "await import('../scenarios/chain-box.mjs');", box], [far, "import '../../agent-times.mjs';", 'scripts/agent-times.mjs']]) {
    assert.deepEqual(wrong(reachOf([one], (f) => (f === file ? line + '\n' : '') + fs.readFileSync(path.join(ROOT, f), 'utf8'))).filter((f) => f === to), [to], `${file}: ${line}`);
  }
});
