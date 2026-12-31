// Nothing names a file that is gone (blockchain/CONTRACT.md, "Row 12c6d"). Read are the code, the commands of package.json and the documents that say what is, .claude/ too, its settings and workflows with it. Each of these must be there:
//   - a path of this repository, a file or a folder, in code, comments and documents; "*", "{a,b}", <name>, ${name} and NAME stand for what fits them;
//   - a module that is imported by a path;
//   - an `npm run` command, and each option given to it, or to a script by its path;
//   - a heading that is referred to, as x.md "Heading": "## ..." or the bold words a paragraph begins with; in a document without headings, what a line begins with; but of the contract and the studies, which are cited by a row or a phrase;
//   - every package imported, in package.json; and every package of package.json, in use.
// What is not read (NOT_READ), what a build or a node writes (MADE) and what is named though it is not there (NAMED) stand below, each with its reason; one that nothing needs any more fails too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), SELF = 'test/names.test.js';

/** Files that are not read: [which, why]. */
const NOT_READ = [
  [/\.era$/, 'the text of a program is part of the World\'s identity: its comments keep the names of their day'],
  [/^blockchain\/CONTRACT\.md$/, 'a record of what was decided, row by row, with the names of its day'],
  [/^docs\/plan\/features\.json$/, 'a record of the deliveries, with the names of their day'],
  [/^blockchain\/study\//, 'reports of studies: each says at which commit its scripts ran'],
  [/^scripts\/verify\/moved\//, 'the old tests and checks by their old names, and their places: test/moved-checks.test.js holds these'],
  [/^scripts\/verify\/lib\/old-world-browser\.json$/, 'what a browser of the old World held, and the files only its site served: recorded'],
  [/^blockchain\/test\/(vectors|recorded)\/.+\.(json|tape)$/, 'recorded data: programs, answers and the names of the tests that were recorded'],
  [/^package-lock\.json$/, 'written by npm'],
  [new RegExp(`^${SELF}$`), 'this test: it names what is gone to show that it is found'],
];
/** Files that are written by a build, a run, a node or a person, and are not in the repository: [path, why]. */
const MADE = [
  ['cloud/world.json', 'the pin of the World for players, written when it is founded'],
  ['genesis.js', 'written by the site\'s build beside the page'], ['dist/', 'the site\'s build'], ['dist/genesis.js', 'the same'],
  ['data/', 'the Worlds kept by npm start, ignored by git'],
  ['world/world.json', 'written by the site\'s build'], ['page.html', 'the empty page that a scenario or a measurement serves by itself'],
  ['node_modules/', 'the packages'], ['vendor/', 'the site\'s copies of the packages the page uses'],
  ['.claude/settings.local.json', 'a person\'s own settings, ignored by git'], ['.mcp.json', 'a person\'s own list of MCP servers'],
  ['erafaber-identity.json', 'the key file a player exports'],
  ['status.json', 'written by the validator agent in its folder'], ['delegation.json', 'the same'], ['validator-key.json', 'the same'], ['settings.json', 'the same, and Claude Code\'s'],
  ['summary.json', 'written by npm run verify'], ['checks.json', 'the same'],
];
const HISTORY = 'said as history, with the commit where it can be read', EXAMPLE = 'made up by the test, for a case of its own', BEFORE = 'read from git, at the commit named there', LOCAL = 'made and removed by the test itself';
/** What a file names though it is not there: [file, names, why]. */
const NAMED = [
  ['blockchain/README.md', ['blockchain/game/game.era', 'blockchain/test/record-game.mjs', 'old-game.mjs'], HISTORY],
  ['blockchain/game/MEASURE.md', ['game.era'], HISTORY],
  ['blockchain/test/tape.js', ['blockchain/test/record-game.mjs', 'old-game.mjs'], HISTORY],
  ['cloud/README.md', ['cloud/wrangler.old.jsonc', 'npm run build:site -- --old', 'npm run cloud:dev -- --old', 'npm run cloud:dev -- --no-build'], 'the way back: files and commands of commit 58e840e, in a folder of its own'],
  ['scripts/verify/scenarios/chain-box.mjs', ['game.era', 'blockchain/game/game.era'], BEFORE], ['scripts/verify/lib/chain-era4-probe.mjs', ['game.era'], BEFORE],
  ['cloud/dev.mjs', ['wrangler.js'], 'the package\'s own'], ['NOTES.md', ['client/*.md'], 'no such file: that any of them would count as a document is what is said'],
  ['.claude/agents/builder.md', ['rep.mjs', 'edits.mjs'], 'a script that the builder writes for himself, outside the repository'],
  ['blockchain/relay/worker-dev.mjs', ['genesis.mjs'], 'written by it in a folder of its own'], ['blockchain/test/shelf-found.test.js', ['genesis.mjs'], LOCAL], ['blockchain/test/guide.test.js', ['start.mjs'], LOCAL], ['blockchain/test/tab-build.test.js', ['nothing.js'], EXAMPLE],
  ['blockchain/test/job-pool.mjs', ['./x-jobs.mjs', 'x-jobs.mjs'], 'stands for the jobs of any test'], ['blockchain/test/job-pool.test.js', ['./no-such-jobs.mjs'], EXAMPLE], ['test/site-world.test.js', ['./gone.js'], EXAMPLE],
  ['test/moved-checks.test.js', ['scripts/verify/scenarios/trade.mjs', 'scripts/verify/scenarios/peace.mjs', 'scripts/verify/lib/peace-checks.mjs', 'scripts/verify/lib/other.mjs', 'test/goods.test.js', 'test/other.test.js', 'test/gone.test.js', 'test/x.test.js'], EXAMPLE],
  ['test/verify-changed.test.js', ['client/notes.md', 'scripts/agent-times.js', 'client/agent-times.mjs', 'client/blockchain/x.js', 'blockchain.js', 'net/edited.js', 'net/staged.js', 'net/gone.js', 'net/moved.js', 'blockchain/moved.js', '../scenarios/chain-box.mjs'], EXAMPLE],
];

// ---------------------------------------------------------------- the tree

/** What the names are held against. files: every path. */
export function treeOf(files, { packages = {}, scripts = {}, text = () => '' } = {}) {
  const ends = new Set(), folders = new Set(['']), top = new Set(['sim', 'server']);   // these two were folders of the root: no other may be missed for being gone whole
  for (const f of files) {
    const p = f.split('/'); if (p.length > 1) top.add(p[0]);
    for (let i = 0; i < p.length; i++) { ends.add(p.slice(i).join('/')); for (let j = i + 1; j < p.length; j++) folders.add(p.slice(i, j).join('/') + '/'); }
  }
  return { all: new Set(files), ends, folders, packages, scripts, text, top };
}
const spread = (s) => { const m = /\{([^{}]*)\}/.exec(s); return m ? m[1].split(',').flatMap((x) => spread(s.slice(0, m.index) + x.trim() + s.slice(m.index + m[0].length))) : [s]; };
/** The name with a star where something is to be put in. */
const starred = (s) => s.replace(/\$\{[^}]*\}|\$\w+|<[^<>]*>/g, '*').replace(/(?<![A-Za-z])(?:NAME|LABEL|FILE|[A-Z])(?![A-Za-z])/g, '*');
const fits = (set, name) => { if (!name.includes('*')) return set.has(name); const re = new RegExp(`^${name.split(/\*+/).map((x) => x.replace(/[.+?^$()|[\]\\{}]/g, '\\$&')).join('.*')}$`); return [...set].some((x) => re.test(x)); };
const made = (name) => fits(new Set(MADE.map(([m]) => m)), name) || MADE.some(([m]) => m.endsWith('/') && name.startsWith(m));

// ---------------------------------------------------------------- what a text names

const KINDS = 'js|mjs|cjs|css|html|jsonc|json|md|era', NAME = String.raw`[\w@.*?$<>{},+-]`;
const FILE = new RegExp(String.raw`(?<![\w$}>./~@*%-])((?:\.{0,2}/)?(?:${NAME}+/)*${NAME}*\.(?:${KINDS}))\b(?!\.?[\w(\[$])`, 'g'), FOLDER = new RegExp(String.raw`(?<![\w$}>./~@*%:-])((?:${NAME}+/)+)(?!\**[\w{<$./\\[(-])`, 'g');
const lineAt = (text, i) => text.slice(0, i).split('\n').length;
/** Is this place of a module in a comment, as far as its own line tells? */
const inComment = (text, i) => /(^|\s|;)(\/\/|\/?\*)/.test(text.slice(text.lastIndexOf('\n', i) + 1, i));
const PRODUCTS = /^(node|three)\.js$/i;

/** The paths in a text that are not there: [{name, line}]. */
export function wrongPaths(file, text, tree) {
  const out = [], doc = file.endsWith('.md'), told = new Set(), found = (name, i) => { const line = lineAt(text, i); if (!told.has(name + line)) { told.add(name + line); out.push({ line, name }); } };
  const rooted = (n) => tree.top.has(n.split('/')[0]) && n.includes('/');
  for (const m of text.matchAll(FILE)) for (const one of spread(m[1] + (/\{[^}]*$/.test(m[1]) && text[m.index + m[1].length] === '}' ? '}' : ''))) {
    const n = starred(one.replace(/^\$PWD\//, '')).replace(/^(?:\.{0,2}\/)+/, '').replace(/^world\/(?=(?:game|relay|src|tab)\/)/, 'blockchain/'), bare = !n.includes('/');   // world/: blockchain/ in a built site
    if (one.startsWith('/') && !rooted(n) && !file.startsWith('client/')) continue;   // an address: of a page's own server, or a place on somebody's disk
    if (PRODUCTS.test(n) || /^[*}]*\.\w+$/.test(n) || /^[A-Z]+(?:\/|\.\w+$)/.test(n) && !fits(tree.ends, n) && !n.endsWith('.md')) continue;   // Node.js; ".js" and "*.js"; DIR/x.json, OUT.js
    // in code a name with no folder may be a field (rec.era), and data has names of the moment (x.json): it is a file's where a comment or a quoted name says so
    if (!doc && !rooted(n) && (bare ? !(inComment(text, m.index) ? /\w{3}\.\w+$/.test(n) : /\.(js|mjs|era)$/.test(n) && /^['"`]$/.test(text[m.index - 1] ?? '') && /^['"`]$/.test(text[m.index + m[1].length] ?? '')) : !inComment(text, m.index))) continue;
    if (rooted(n) ? !fits(tree.all, n) && !made(n) && !fits(tree.ends, n) : !fits(tree.ends, n) && !made(n)) found(one, m.index);
  }
  for (const m of text.matchAll(FOLDER)) for (const one of spread(m[1])) { const n = starred(one).replace(/^(?:\.{0,2}\/)+/, ''); if (rooted(n) && !fits(tree.folders, n) && !made(n)) found(one, m.index); }
  return out;
}

const IMPORTS = [/^[ \t]*(?:import|export)\b[^;'"`]*?\bfrom\s*(['"])([^'"\n]+)\1/gm, /^[ \t]*import\s*(['"])([^'"\n]+)\1/gm, /\bimport\(\s*(['"])([^'"\n]+)\1\s*\)/g, /\brequire(?:\.resolve)?\(\s*(['"])([^'"\n]+)\1\s*\)/g, /\)\.resolve\(\s*(['"])([^'"\n]+)\1\s*\)/g];
/** What a module imports: [{name, line}]. */
export const importsOf = (text) => IMPORTS.flatMap((re) => [...text.matchAll(re)].filter((m) => !inComment(text, m.index + 1)).map((m) => ({ line: lineAt(text, m.index), name: m[2] })));
/** The package that an import takes from, or null: a path, a module of Node, one that the Worker's build puts there. */
const GIVEN = /^(?:cloudflare:workers|erafaber-chain-genesis)$/;   // Cloudflare's own, and the genesis of the site's build by the alias of cloud/wrangler.jsonc
const packageOf = (name) => (/^[./]|^node:/.test(name) || builtinModules.includes(name) || GIVEN.test(name) || name.includes('${') ? null : name.split('/').slice(0, name.startsWith('@') ? 2 : 1).join('/'));
/** The modules imported by a path that are not there. */
export const wrongImports = (file, text, tree) => importsOf(text).filter(({ name }) => /^\.\.?\//.test(name)).filter(({ name }) => { const at = path.posix.join(path.posix.dirname(file), name); return !tree.all.has(at) && !made(at); });

/** Commands that are not there, and options that the code of their script, or of a module it imports, does not know. */
export function wrongCommands(file, text, tree) {
  const out = [], flat = text.replace(/\\\n\s*/g, (s) => ' '.repeat(s.length));
  const bare = (f) => tree.text(f).replace(/^\s*(?:\/\/|\/?\*).*$|\s\/\/ .*$/gm, ''), options = (script, rest, i, said) => { const seen = [script, ...importsOf(tree.text(script)).filter((x) => x.name.startsWith('.')).map((x) => path.posix.join(path.posix.dirname(script), x.name))].map(bare).join('\n'); for (const [o] of rest.matchAll(/(?<=\s)--[a-z][\w-]*/g)) if (!seen.includes(o) && !seen.includes(`'${o.slice(2)}'`) && !new RegExp(`\\b${o.slice(2)}:`).test(seen)) out.push({ line: lineAt(text, i), name: `${said} ${o}` }); };
  for (const m of flat.matchAll(/\bnpm run ([\w:-]*\w)(?:[ \t]+--((?:[ \t]+[^\s`'"#;|&()]+)*))?/g)) {
    if (!(m[1] in tree.scripts)) { out.push({ line: lineAt(text, m.index), name: `npm run ${m[1]}` }); continue; }
    const script = /^node (\S+\.m?js)/.exec(tree.scripts[m[1]])?.[1]; if (script) options(script, m[2] ?? '', m.index, `npm run ${m[1]} --`);
  }
  for (const m of flat.matchAll(/\bnode ([\w./-]+\.m?js)((?:[ \t]+[^\s`'"#;|&()]+)*)/g)) if (tree.all.has(m[1])) options(m[1], m[2], m.index, `node ${m[1]}`);
  return out;
}

/** The headings of a document, and the bold words that its paragraphs begin with; of one with no heading under its title (blockchain/CHAIN.md), its lines. */
export const headingsOf = (text) => (/^#{2,6} /m.test(text) ? [...text.matchAll(/^#{2,6} (.+)$|^\s*(?:- )?\*\*([^*\n]+)\*\*/gm)].map((m) => m[1] ?? m[2]) : text.split('\n')).map((s) => s.replace(/[`]/g, '').trim());
/** The documents that a name may mean, of those of heads: from the file's own folder, or from the root, or whichever ends so. */
const docsOf = (file, name, heads) => { const near = path.posix.join(path.posix.dirname(file), name), n = name.replace(/^(?:\.{0,2}\/)+/, ''); return n.includes('/') || name !== n ? [near, n].filter((d) => heads[d]).slice(0, 1) : Object.keys(heads).filter((d) => d === n || d.endsWith('/' + n)); };
/** References to a heading that is not there. heads: {'NOTES.md': [...], 'docs/DESIGN.md': [...]}: every document's; one that is not there itself is the matter of wrongPaths. */
export function wrongHeadings(file, text, heads) {
  const out = [], flat = text.replace(/\n[ \t]*(?:\/\/+|\*(?!\*)|#(?!#))?[ \t]*/g, (s) => ' '.repeat(s.length));
  const ask = (doc, docs, name, i) => { const n = name.replace(/[`]/g, '').replace(/\s+/g, ' ').replace(/[.,]$/, ''); if (docs.length > 0 && !docs.some((d) => heads[d].some((h) => h === n || (h.startsWith(n) && /^\W/.test(h.slice(n.length)))))) out.push({ line: lineAt(text, i), name: `${doc} "${n}"` }); };
  for (const m of flat.matchAll(/(?<![\w./-])((?:[\w.-]+\/)*[\w-]+\.md)`?[,:]?\s+\(?((?:"[^"]+"(?:,\s+(?:and\s+)?|\s+and\s+)?)+)/g)) for (const q of m[2].matchAll(/"([^"]+)"/g)) ask(m[1], docsOf(file, m[1], heads), q[1], m.index);
  for (const m of flat.matchAll(/\]\(([\w./-]+\.md)#([\w-]+)\)/g)) { const docs = docsOf(file, m[1], heads); if (docs.length > 0 && !docs.some((d) => heads[d].some((h) => h.toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s/g, '-') === m[2]))) out.push({ line: lineAt(text, m.index), name: `${path.basename(m[1])}#${m[2]}` }); }
  const own = path.basename(file); if (own === file && heads[own]) for (const m of flat.matchAll(/"([^"]+)" (?:above|below)\b/g)) ask(own, [own], m[1], m.index);
  return out;
}

/** Packages imported that package.json has not, and those it has that nothing uses. used: [{file, name, line}], commands: every text that may run one. */
export function wrongPackages(used, listed, commands) {
  const has = Object.keys({ ...listed.dependencies, ...listed.devDependencies }), missing = used.filter((u) => packageOf(u.name) && !has.includes(packageOf(u.name)));
  return { idle: has.filter((p) => !used.some((u) => packageOf(u.name) === p) && !new RegExp(`\\bnpx ${p}\\b`).test(commands)), missing };
}

// ---------------------------------------------------------------- this repository

const inTree = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter((f) => f && fs.existsSync(path.join(ROOT, f)));
const files = [...new Set(inTree)], TEXTS = new Map(), read = (f) => { if (!TEXTS.has(f)) TEXTS.set(f, fs.existsSync(path.join(ROOT, f)) ? fs.readFileSync(path.join(ROOT, f), 'utf8') : ''); return TEXTS.get(f); };
const listed = JSON.parse(read('package.json')), tree = treeOf(files, { scripts: listed.scripts, text: read });
const isRead = (f) => new RegExp(`\\.(?:${KINDS})$`).test(f) && !NOT_READ.some(([re]) => re.test(f));
const mine = files.filter(isRead), code = mine.filter((f) => /\.(m?js|html)$/.test(f));
const heads = Object.fromEntries(mine.filter((f) => f.endsWith('.md')).map((f) => [f, headingsOf(read(f))]));
const all = (what, of = mine) => of.flatMap((f) => what(f, read(f)).map((x) => ({ file: f, ...x }))), named = (x) => NAMED.some(([f, names]) => f === x.file && names.includes(x.name)), said = (xs) => xs.filter((x) => !named(x)).map((x) => `${x.file}:${x.line}: ${x.name}`);
const paths = all((f, t) => wrongPaths(f, t, tree)), imports = all((f, t) => wrongImports(f, t, tree), code), commands = all((f, t) => wrongCommands(f, t, tree)), references = all((f, t) => wrongHeadings(f, t, heads));

test('every path of the repository that code, comments or documents name is there', () => {
  assert.ok(mine.length > 400 && ['README.md', 'SPEC.md', 'NOTES.md', 'BACKLOG.md', 'CONTRIBUTING.md', 'ROADMAP.md', 'docs/DESIGN.md', 'cloud/README.md', 'scripts/verify/README.md', 'blockchain/README.md', 'blockchain/game/README.md', '.claude/CLAUDE.md', 'package.json', 'helper/index.js'].every((f) => mine.includes(f)), 'they are read');
  assert.deepEqual(said(paths), []);
});
test('every module that is imported by a path is there', () => { assert.deepEqual(said(imports), []); });
test('every command that is named is there and knows the options it is given', () => {
  assert.deepEqual(said(commands), []);
  assert.deepEqual(Object.entries(listed.scripts).flatMap(([n, s]) => [...s.matchAll(/node (?!-)(\S+)/g)].filter((m) => !tree.all.has(m[1])).map((m) => `${n}: ${m[1]}`)), []); assert.deepEqual(Object.values(listed.bin).filter((f) => !tree.all.has(f)), [], 'bin');
});
test('every heading of a document that is referred to is there', () => { assert.deepEqual(said(references), []); });
test('every package that is imported is in package.json, and every package there is used', () => {
  const used = code.flatMap((f) => importsOf(read(f)).map((x) => ({ file: f, ...x }))), { idle, missing } = wrongPackages(used, listed, code.map(read).join('\n'));
  assert.deepEqual([missing.map((x) => `${x.file}:${x.line}: ${x.name}`), idle], [[], []]);
  const lock = JSON.parse(read('package-lock.json')).packages['']; assert.deepEqual([lock.dependencies, lock.devDependencies], [listed.dependencies, listed.devDependencies], 'package-lock.json has the same');
});
test('what is left out is still needed: each file not read is there, and each name allowed is still said and still not there', () => {
  for (const [re, why] of NOT_READ) assert.ok(files.some((f) => re.test(f)) && why.length > 10, String(re));
  for (const [name, why] of MADE) assert.ok(!tree.all.has(name) && mine.some((f) => read(f).includes(name)) && why.length > 3, name);
  for (const [f, names, why] of NAMED) for (const n of names) assert.ok([...paths, ...imports, ...commands, ...references].some((x) => x.file === f && x.name === n) && why.length > 10, `${f}: ${n}`);
});

test('a wrong name put in on purpose is found, of each kind; a right one is not', () => {
  const text = { 'scripts/build.mjs': "import x from './lib/args.mjs';\n// --old went with the old: others\nconst known = { '--out': 1, port: 2 };", 'scripts/lib/args.mjs': "'--quiet'" };
  const t = treeOf(['README.md', 'blockchain/game/land.era', 'blockchain/game/rules.js', 'client/main.js', 'client/net.js', 'net/auth.js', 'test/net.test.js', ...Object.keys(text)], { scripts: { build: 'node scripts/build.mjs', test: 'node --test' }, text: (f) => text[f] ?? '' }), names = (xs) => xs.map((x) => x.name);
  const P = (file, line) => names(wrongPaths(file, line, t));
  // paths: whole, in parts, by a pattern, with something to be put in, bare; a folder; one that is there but elsewhere
  assert.deepEqual(P('README.md', '"Bash(node --check sim/*)", "Bash(node --check net/*)"'), ['sim/']); for (const s of ['server/index.js', 'sim/', 'sim/rules.js', 'client/old-page.js', 'client/auth.js', 'game.era', 'game/game.era', 'client/old-*.js', 'blockchain/tab/', 'scripts/<name>.py.mjs', 'test/storage.test.js']) for (const said of [`See \`${s}\`.`, `(${s}, and more)`]) assert.deepEqual(P('README.md', said), [s], said);
  assert.deepEqual(P('README.md', '`client/{main,host}.js`, `client/{net.js,old.css}`'), ['client/host.js', 'client/old.css']); assert.deepEqual(wrongPaths('README.md', 'one\ntwo client/x.js\n', t), [{ line: 2, name: 'client/x.js' }]);
  for (const s of ['client/main.js', 'main.js', 'game/rules.js', 'land.era', 'blockchain/game/*.era', 'client/{main,net}.js', 'scripts/NAME.mjs', 'net/', 'cloud/world.json', 'data/world/x.json', 'Node.js', 'https://example.org/a/b.js']) assert.deepEqual(P('README.md', `See \`${s}\`.`), [], s);
  // in code: comments, quoted names and whole paths; no fields and no names of the moment
  for (const s of ["// as game.era does", "const f = 'sim/rules.js';", "read('host-worker.js');", ' * client/old.js: the page', 'x = `${ROOT}/server/index.js`; // server/index.js', "serve('/server/index.js')"]) assert.equal(P('net/auth.js', s).length, 1, s);
  for (const s of ['const v = rec.era;', "write(dir + '/x.json');", "open('go.json')", '// net/auth.js and main.js', 'x = a/b/c;']) assert.deepEqual(P('net/auth.js', s), [], s);
  // imports
  const I = (s) => names(wrongImports('client/main.js', s, t));
  for (const s of ["import { a } from './gone.js';", "import './gone.js';", "export * from './gone.js';", "const m = await import('./gone.js');", "import {\n  a,\n  b,\n} from './gone.js';"]) assert.deepEqual(I(s), ['./gone.js'], s);
  assert.deepEqual(I("import a from './net.js'; \nimport b from '../net/auth.js';\n// import c from './gone.js';"), []);
  // commands and their options
  const C = (s) => names(wrongCommands('README.md', s, t));
  assert.deepEqual([C('npm run start:old'), C('npm run build -- --out x --old'), C('npm run build -- --out x \\\n  --old'), C('node scripts/build.mjs --old')], [['npm run start:old'], ['npm run build -- --old'], ['npm run build -- --old'], ['node scripts/build.mjs --old']]); assert.deepEqual(C('npm run build -- --old --others'), ['npm run build -- --old', 'npm run build -- --others']);
  assert.deepEqual(C('`npm run build -- --out x --port 3 --quiet`; npm run test'), []);
  // headings, also when a comment breaks the line
  const doc = headingsOf('## Relay link (`net/`)\n\n### Two\n\n- **Proof of work** (x). And **bold** within.\n**Whole.** So.'), H = (s, file = 'net/auth.js') => names(wrongHeadings(file, s, { 'NOTES.md': doc, 'SPEC.md': ['Identity'] }));
  assert.deepEqual(doc, ['Relay link (net/)', 'Two', 'Proof of work', 'Whole.']);
  for (const s of ['// NOTES.md "Relay links"', '// NOTES.md,\n// "Relay links"', '(NOTES.md "Relay link", "Relay links")', 'NOTES.md "Two" and "Relay links"', '`NOTES.md` ("Relay links")', '// NOTES.md "Relay\n// links"']) assert.deepEqual(H(s), ['NOTES.md "Relay links"'], s);
  assert.deepEqual([H('SPEC.md "The World\'s node"'), H('[x](../NOTES.md#relay)'), H('as "bold" above', 'NOTES.md')], [['SPEC.md "The World\'s node"'], ['NOTES.md#relay'], ['NOTES.md "bold"']]);
  for (const s of ['NOTES.md "Relay link", "Proof of work"; SPEC.md "Identity"', '[x](SPEC.md#identity)', 'NOTES.md says "so"']) assert.deepEqual(H(s), [], s);
  // of any document: the one beside the file, the one from the root, one named alone; one without headings by how its lines begin; a document that is not held is not asked
  const D = (s, file) => names(wrongHeadings(file, s, { 'README.md': ['Root'], 'cloud/README.md': headingsOf('# T\n\n## What to look at afterwards'), 'docs/CHAIN.md': headingsOf('# T\n\nA BLOCK: x\n  inbox: y') }));
  assert.deepEqual(D('`cloud/README.md` "What to check"; [x](cloud/README.md#what-to-check)', 'NOTES.md'), ['cloud/README.md "What to check"', 'README.md#what-to-check']); assert.deepEqual([D('../README.md "What to look at afterwards"', 'cloud/a.js'), D('CHAIN.md "A BLO"', 'x.js')], [['../README.md "What to look at afterwards"'], ['CHAIN.md "A BLO"']]);
  for (const [s, file] of [['cloud/README.md "What to look at afterwards"', 'NOTES.md'], ['[x](README.md#what-to-look-at-afterwards)', 'cloud/a.md'], ['README.md "What to look at afterwards", "Root"', 'a.js'], ['../README.md "Root"', 'cloud/a.js'], ['docs/CHAIN.md "A BLOCK" and "inbox"', 'x.js'], ['CONTRACT.md "Row 1"', 'x.js']]) assert.deepEqual(D(s, file), [], s);
  // packages
  const W = (s, dependencies) => { const { idle, missing } = wrongPackages(importsOf(s), { dependencies }, s); return [names(missing), idle]; };
  assert.deepEqual(W("import express from 'express';\nimport { x } from '@a/b/c';\nimport fs from 'node:fs';", { '@a/b': '1', ws: '8' }), [['express'], ['ws']]); assert.deepEqual(W("import { x } from '@a/b/c';\nconst w = await import('ws');", { '@a/b': '1', ws: '8' }), [[], []]);
});
