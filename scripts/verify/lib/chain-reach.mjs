// What the chain's tests, tools and scenarios reach (chain-game.mjs part 10; blockchain/CONTRACT.md, "Row 12c6", 12c6a). Written apart from the walk of blockchain/test/recorded.test.js, and wider: an edge is not an import
// alone but every text in a file's code that names a module there is, beside the file or from the root of the repository (imports, import(), new URL, path.join, a child process's argument).
//
//   oldRules()                    the files of sim/ but for the network's
//   reachOf(files?, read?)        {files, looked, bad: [[file, ..., file of sim/]], through: ['file -> file', what is allowed until row 12c6b and was met]}
//   plantedPaths()                [{line, found}]: a path to a rule put into a file of the chain's scenarios (in memory), imported, put together or named in a file that it imports: is it found, and it alone?
//   codeOf(text)                  {strings}: the texts in quotes of a module, its comments left out
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
/** The network's modules, no rules of the game: they lie in sim/ until row 12c6b. */
const NETWORK = ['sim/auth.js', 'sim/relay-proto.js', 'sim/relay-work.js'];
/** They play or read the old game to compare with it, and go with it in row 12c6c. */
const WITH_IT = ['blockchain/test/old-game.mjs', 'blockchain/test/record-game.mjs', 'blockchain/test/rules-old.test.js'];
/** Not followed until row 12c6b, for the published game stands on them: the site's build, which copies sim/; the helper, by which the AI is linked as it is; and today's Worker names one function of the old chain ([from, to]), for which the chain's relay has its own (blockchain/relay/wrangler.jsonc, `alias`). */
const PUBLISHED = ['scripts/build-site.mjs', 'helper/index.js'], WORKER = ['cloud/worker.js', 'sim/chain.js'];
/** Not followed either: it takes an old commit apart and refuses to run since the box changed (blockchain/CONTRACT.md, 12c6a, "One study does not run"). */
const OLD_STUDY = 'blockchain/study/fuel/lib/before.mjs';
/** They say the name of the folder and read nothing of it: one asserts that no module imports it, the other takes it out of an old commit of the history. */
const SAY_IT = ['blockchain/test/lands-terrain.test.js', 'scripts/verify/lib/chain-lands-old.mjs'];
/** They hold such a list themselves: of their texts only those that begin with a dot count. */
const LISTS = ['blockchain/test/recorded.test.js', 'scripts/verify/lib/chain-reach.mjs'];

export const oldRules = () => (fs.existsSync(path.join(ROOT, 'sim')) ? fs.readdirSync(path.join(ROOT, 'sim')).filter((f) => f.endsWith('.js')).map((f) => 'sim/' + f).filter((f) => !NETWORK.includes(f)).sort() : []);

/** The texts in quotes of a module: '...', "..." and the pieces of `...` between its ${}; no comments. A regular expression is told from a division by what stands before it. */
export function codeOf(text) {
  const strings = []; let i = 0, last = '';
  const quoted = (q) => { let s = ''; i++; while (i < text.length && text[i] !== q && text[i] !== '\n') { if (text[i] === '\\') { s += text[i + 1]; i += 2; } else s += text[i++]; } i++; strings.push(s); };
  const template = () => { let s = ''; i++; while (i < text.length && text[i] !== '`') { if (text[i] === '\\') { s += text[i + 1]; i += 2; } else if (text[i] === '$' && text[i + 1] === '{') { strings.push(s); s = ''; i += 2; code('}'); } else s += text[i++]; } i++; strings.push(s); };
  const regex = () => { let set = false; i++; while (i < text.length && text[i] !== '\n' && (set || text[i] !== '/')) { if (text[i] === '\\') i++; else if (text[i] === '[') set = true; else if (text[i] === ']') set = false; i++; } i++; };
  function code(end) {
    let deep = 0;
    while (i < text.length) {
      const c = text[i];
      if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
      if (c === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); i = e < 0 ? text.length : e + 2; continue; }
      if (c === '\'' || c === '"') { quoted(c); last = 'x'; continue; }
      if (c === '`') { template(); last = 'x'; continue; }
      if (c === '/' && (last === '' || /[(,=:[!&|?{};+\-*%~^<>]$/.test(last) || /\b(?:return|typeof|case|in|of|delete|void|throw|new|else|do|await|yield)$/.test(last))) { regex(); last = 'x'; continue; }
      if (c === '{') deep++; else if (c === '}') { if (deep === 0 && end === '}') { i++; return; } deep--; }
      if (!/\s/.test(c)) last = /[\w$]/.test(c) && /[\w$]$/.test(last) && /[\w$]/.test(text[i - 1]) ? last + c : c;
      i++;
    }
  }
  code(''); return { strings };
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) { const f = path.posix.join(dir, e.name); if (e.isDirectory()) { if (!['node_modules', 'gen', 'recorded'].includes(e.name)) walk(f, out); } else if (/\.m?js$/.test(e.name)) out.push(f); }
  return out;
}
const isFile = (f) => { try { return fs.statSync(path.join(ROOT, f)).isFile(); } catch { return false; } };
const readFile = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
/** Every module of blockchain/ (its tests and tools) and of the chain's scenarios. */
export const chainFiles = () => [...walk('blockchain'), ...walk('scripts/verify').filter((f) => /\/(lib|scenarios)\/chain-[^/]+$/.test(f))].filter((f) => !WITH_IT.includes(f) && f !== OLD_STUDY);

/** Faults on purpose: does the walk see them? (The lines are put together here, or the walk of recorded.test.js would take them for this file's own.) */
export function plantedPaths() {
  const one = 'scripts/verify/lib/chain-lands-input.mjs', far = 'blockchain/test/tape.js', rule = 'sim/units.js'; // (far: which `one` reaches through others)
  return [[one, `import '../../../${rule}';`], [one, `const f = path.join(ROOT, '${rule}');`], [far, `const u = await import('../../${rule}');`]].map(([file, line]) => {
    const { bad } = reachOf([one], (f) => (f === file ? line + '\n' : '') + readFile(f)); return { found: bad.length === 1 && bad[0].at(-1) === rule && bad[0].at(-2) === file, line };
  });
}

/** From each of `files` along every module they name; read: another text for a file (a fault on purpose). */
export function reachOf(files = chainFiles(), read = readFile) {
  const memory = new Map(), looked = new Set(), bad = [], through = new Set();
  const named = (file) => {
    if (memory.has(file)) return memory.get(file); const out = new Set(), dir = path.posix.dirname(file);
    for (const s of codeOf(read(file)).strings) {
      if (LISTS.includes(file) && s[0] !== '.') continue;
      if (/^[./]*sim\/?$/.test(s) && !SAY_IT.includes(file)) out.add('sim/'); // (the folder: a path is put together from it)
      if (!/^[\w@./-]+\.m?js$/.test(s)) continue;
      for (const to of [path.posix.join(dir, s), path.posix.normalize(s)]) if (to !== file && !to.startsWith('..') && !path.posix.isAbsolute(to) && (isFile(to) || /^sim\//.test(to))) out.add(to);
    }
    memory.set(file, [...out]); return memory.get(file);
  };
  for (const first of files) {
    const seen = new Set([first]), queue = [[first]];
    while (queue.length) {
      const way = queue.shift(), f = way.at(-1); looked.add(f);
      for (const to of named(f)) {
        if (seen.has(to)) continue;
        if (PUBLISHED.includes(to) || to === OLD_STUDY || (f === WORKER[0] && to === WORKER[1])) { through.add(`${f} -> ${to}`); continue; }
        seen.add(to);
        if (WITH_IT.includes(to) || (to.startsWith('sim/') && !NETWORK.includes(to))) bad.push([...way, to]); else queue.push([...way, to]);
      }
    }
  }
  return { bad, files: files.length, looked: looked.size, through: [...through].sort() };
}
