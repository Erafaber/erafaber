// What the scenarios reach (test/verify-changed.test.js). Wider than a walk of imports: an edge is every text in a file's code that names a module there is, beside the file or from the root of the repository (imports, import(),
// new URL, path.join, a child process's argument).
//   reachOf(files, read?)         the files met, sorted, from each of `files` along every module they name; read(file): another text for one of them (a fault on purpose)
//   codeOf(text)                  {strings}: the texts in quotes of a module, its comments left out
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
/** It holds a list of modules: of its texts only those that begin with a dot count. */
const LISTS = ['blockchain/test/recorded.test.js'];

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

const isFile = (f) => { try { return fs.statSync(path.join(ROOT, f)).isFile(); } catch { return false; } };
const readFile = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

export function reachOf(files, read = readFile) {
  const seen = new Set(files), queue = [...files];
  while (queue.length) {
    const file = queue.shift(), dir = path.posix.dirname(file);
    for (const s of codeOf(read(file)).strings) {
      if (!/^[\w@./-]+\.m?js$/.test(s) || (LISTS.includes(file) && s[0] !== '.')) continue;
      for (const to of [path.posix.join(dir, s), path.posix.normalize(s)]) if (!to.startsWith('..') && !path.posix.isAbsolute(to) && !seen.has(to) && isFile(to)) { seen.add(to); queue.push(to); }
    }
  }
  return [...seen].sort();
}
