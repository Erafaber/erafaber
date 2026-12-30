// `npm run verify -- --changed` (scripts/verify/lib/changed.mjs) leaves out the game's scenarios when only
// blockchain/ and documents changed. That is right only while nothing of the game, and no scenario of
// the game, loads anything of blockchain/ or a document: the last test here fails when one starts to.
// If it fails, do not add the file to EXEMPT to pass: the link makes `--changed` wrong, so take the link
// away or make changed.mjs run the scenarios it reaches (as it does for the two tables of the tools, isTable).
// The new site is made of blockchain/ and played by the chain's scenarios alone: the lines of the shared
// tools that lead there are in NEW_SITE one by one, and what the old game loads is walked apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scenariosFor, readChainScenarios, changedPaths, isChainFile, isDocument, isReport, isTable } from '../scripts/verify/lib/changed.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCENARIOS = fs.readdirSync(path.join(ROOT, 'scripts/verify/scenarios')).map((f) => f.replace(/\.mjs$/, ''));
const CHAIN_SET = ['chain', 'chain-absent', 'chain-agent', 'chain-box', 'chain-building', 'chain-claims', 'chain-copies', 'chain-fights', 'chain-game', 'chain-grounds', 'chain-inbox', 'chain-keepers', 'chain-lands', 'chain-links', 'chain-market', 'chain-messages', 'chain-money', 'chain-page', 'chain-shelf', 'chain-site', 'chain-tab', 'chain-terrain', 'chain-world', 'determinism'];

test('only blockchain/, its scenarios, documents and the report of agents\' times: the chain scenarios and determinism', () => {
  for (const paths of [
    ['blockchain/src/box.js'],
    ['blockchain/game/game.era', 'blockchain/test/vectors/era4.json', 'NOTES.md', 'BACKLOG.md', 'docs/DESIGN.md', 'docs/plan/features.json'],
    ['scripts/verify/scenarios/chain-game.mjs', 'scripts/verify/lib/chain-game-probe.mjs', 'scripts/verify/lib/box-probe-node.mjs', 'scripts/verify/lib/chain-scenarios.json', 'scripts/verify/README.md'],
    ['.claude/CLAUDE.md', '.claude/agents/builder.md', 'cloud/README.md'],
    ['blockchain/src/chain.js', 'scripts/agent-times.mjs'],
  ]) {
    const r = scenariosFor(paths, SCENARIOS);
    assert.equal(r.all, false, paths.join());
    assert.deepEqual([...r.names].sort(), CHAIN_SET, paths.join());
  }
});

test('any other file, beside blockchain/ or alone, nothing changed, or git not answering: every scenario', () => {
  for (const p of [
    'sim/rules.js', 'client/main.js', 'client/notes.md', 'sim/notes.md', 'server/index.js', 'helper/index.js', 'cloud/worker.js', 'cloud/wrangler.jsonc',
    'package.json', 'package-lock.json', 'test/world.test.js', 'scripts/build-site.mjs', 'scripts/agent-times.js', 'client/agent-times.mjs',
    'scripts/verify/run.mjs', 'scripts/verify/lib/changed.mjs', 'scripts/verify/lib/check.mjs', 'scripts/verify/lib/det-script.mjs',
    'scripts/verify/scenarios/chain.mjs', 'scripts/verify/scenarios/site.mjs', '.claude/settings.json', '.claude/workflows/delivery.js',
    'a-new-folder/x.js', 'client/blockchain/x.js', 'blockchain.js', 'x/docs/y.js',
  ]) {
    for (const paths of [[p], ['blockchain/src/box.js', p, 'NOTES.md']]) {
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
    for (const f of ['sim/edited.js', 'sim/staged.js', 'sim/gone.js', 'sim/moved.js']) put(f, `${f} with enough text for git to see it moved\n`);
    put('.gitignore', 'data/\n');
    git('add', '-A'); git('commit', '-q', '-m', 'x');
    assert.deepEqual(changedPaths(dir), []);
    put('sim/edited.js', 'other\n'); put('sim/staged.js', 'other\n'); git('add', 'sim/staged.js');
    fs.rmSync(path.join(dir, 'sim/gone.js'));
    fs.mkdirSync(path.join(dir, 'blockchain')); git('mv', 'sim/moved.js', 'blockchain/moved.js');
    put('new folder/a.js', '1\n'); put('new folder/é.js', '1\n'); put('data/world.json', '{}');
    assert.deepEqual(changedPaths(dir).sort(), ['blockchain/moved.js', 'new folder/a.js', 'new folder/é.js', 'sim/edited.js', 'sim/gone.js', 'sim/moved.js', 'sim/staged.js']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('chain-scenarios.json lists every chain- scenario and can say nothing of another one', () => {
  assert.deepEqual(Object.keys(readChainScenarios()).sort(), SCENARIOS.filter((n) => n.startsWith('chain-')).sort());
  for (const bad of ['{"site":{"timeoutS":1}}', '{"chain":{"timeoutS":1}}', '{"chain-box":{"timeoutS":0}}', '{"chain-box":{"timeoutS":"9"}}', '{"chain-box":{"heavy":1}}']) assert.throws(() => readChainScenarios(bad), /chain-scenarios\.json/, bad);
});

// ---------------------------------------------------------------- the guard

/** What a file of the game may not name: blockchain/, a file of its scenarios, a document as a path of its own, the report. */
const LINKS = [/blockchain/i, /\b(chain-|box-probe)[\w-]*\.(m?js|json)\b/, /['"`][./]*(docs|\.claude)(\/[^'"`\s]*)?['"`]/, /['"`][\w./-]+\.md['"`]/, /agent-times/];
const linkIn = (text) => text.split('\n').findIndex((line) => LINKS.some((re) => re.test(line)));
/** They name these paths and load nothing for a scenario of the game: the runner and its choice. */
const EXEMPT = new Set(['scripts/verify/run.mjs', 'scripts/verify/lib/changed.mjs']);
/** What makes the new site, and the helper: what each names of blockchain/ in its code. */
const NEW_SITE = {
  'scripts/build-site.mjs': ['blockchain/relay/found.mjs', 'blockchain/tab/pin.js', 'blockchain/tab/site.mjs'],   // (not with --old)
  'scripts/dev-host.mjs': ['blockchain/relay/files.js', 'blockchain/relay/fill.mjs', 'blockchain/relay/found.mjs', 'blockchain/relay/node-relay.mjs', 'blockchain/tab/data.mjs', 'blockchain/tab/pin.js', 'blockchain/tab/serve.mjs', 'blockchain/tab/site.mjs'],
  'cloud/worker.js': ['blockchain/relay/worker.js'], 'cloud/dev.mjs': ['blockchain/relay/found.mjs'],   // (startTestWorld alone, not `old`)
  'helper/tool-schemas.js': ['blockchain/game/game-rules.js', 'blockchain/game/rules.js'],
};

function codeFiles(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) return ['node_modules', '.wrangler', 'dist'].includes(e.name) ? [] : codeFiles(p);
    return /\.(m?js|cjs|ts|jsonc?|html|css)$/.test(e.name) ? [p] : [];
  });
}

test('nothing of the game, and no scenario of the game, names blockchain/, its scenarios\' files or a document to read', () => {
  for (const link of ["import { run } from '../blockchain/src/box.js';", "path.join(ROOT, 'blockchain', 'src')", "new Worker('./lib/chain-game-worker.mjs')", "from './box-probe.mjs'", "readFileSync('docs/plan/features.json')", "path.join(ROOT, 'docs')", "readFileSync('../README.md')", "spawn('node', ['scripts/agent-times.mjs'])"]) assert.equal(linkIn(`const a = 1;\n${link}`), 1, link);
  for (const fine of ["import './chain.js';", "// docs/DESIGN.md \"The network\"", "fail(`${f} must not (docs/DESIGN.md \"The network\")`)"]) assert.equal(linkIn(fine), -1, fine);
  const files = ['client', 'server', 'helper', 'cloud', 'sim', 'scripts'].flatMap(codeFiles).filter((p) => !isChainFile(p) && !isDocument(p) && !isReport(p) && !EXEMPT.has(p));
  assert.ok(files.length > 80 && files.includes('scripts/verify/scenarios/site.mjs') && files.includes('client/main.js') && files.includes('cloud/worker.js'), `files read: ${files.length}`);
  const linked = files.filter((p) => !Object.hasOwn(NEW_SITE, p)).flatMap((p) => { const text = fs.readFileSync(path.join(ROOT, p), 'utf8'), i = linkIn(text); return i < 0 ? [] : [`${p}:${i + 1}: ${text.split('\n')[i].trim().slice(0, 160)}`]; });
  assert.deepEqual(linked, [], 'the game now reaches blockchain/, a document or the report, so `npm run verify -- --changed` would leave out scenarios it must run (scripts/verify/lib/changed.mjs)');
  // the shared tools: their lines of code that lead there, comments apart, are those of the list and no other
  for (const [p, lines] of Object.entries(NEW_SITE)) {
    const found = fs.readFileSync(path.join(ROOT, p), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l) && linkIn(l) === 0).flatMap((l) => l.match(/blockchain\/[\w./-]+/g) ?? [l.trim()]);
    assert.deepEqual([...new Set(found)].sort(), [...lines].sort(), p);
  }
});

test('what the old game\'s scenarios load of blockchain/: the two tables of the tools, whose change runs every scenario', () => {
  const seen = new Set(), load = (p) => {
    if (seen.has(p)) return;
    seen.add(p);
    const text = fs.readFileSync(path.join(ROOT, p), 'utf8');
    for (const [, to] of text.matchAll(/^\s*(?:import|export)\b(?:[^'"`;()]*?\bfrom)?\s*['"](\.[^'"]+\.m?js)['"]/gm)) load(path.posix.join(path.posix.dirname(p), to));
  };
  // their modules, and the programs they start: the server, the helper, the old site's build and its Worker
  const roots = SCENARIOS.filter((n) => !CHAIN_SET.includes(n) || n === 'determinism').map((n) => `scripts/verify/scenarios/${n}.mjs`);
  for (const p of [...roots, 'server/index.js', 'helper/index.js', 'scripts/build-old-site.mjs', 'scripts/serve-site.mjs', 'scripts/dev-relay.mjs', 'scripts/world-node.mjs', 'cloud/old-worker.js', 'client/main.js', 'client/old-page.js']) load(p);
  assert.ok(seen.size > 80 && seen.has('sim/world.js') && seen.has('cloud/dev.mjs'), String(seen.size));
  const reached = [...seen].filter((p) => p.startsWith('blockchain/')).sort();
  assert.deepEqual(reached, ['blockchain/game/game-rules.js', 'blockchain/game/rules.js']);
  for (const p of reached) { assert.ok(isTable(p) && !isChainFile(p), p); assert.equal(scenariosFor([p], SCENARIOS).all, true, p); }
});
