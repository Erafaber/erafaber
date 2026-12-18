// The study's copies of the box (blockchain/src), each with a named set of changes. Nothing under blockchain/src is
// edited. A copy is made under blockchain/study/programs/gen/<variant>/src (git-ignored; made again by any script
// that needs it) by copying the files and applying the variant's replacements. A replacement whose text is not found
// exactly the stated number of times stops the script, so a change of blockchain/src cannot silently change what a
// variant measures. (The method, and the variant `resume`, are those of blockchain/study/fuel.)
//
//   import { ensure } from './lib/make-box.mjs'; const dir = ensure('live');
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const STUDY = path.join(here, '..');
export const CHAIN = path.join(STUDY, '..', '..');
export const GEN = path.join(STUDY, 'gen');
const SRC = path.join(CHAIN, 'src');

class Files {
  constructor() { this.text = new Map(); }
  load(dir, sub, names) { for (const n of names) this.text.set(sub + '/' + n, fs.readFileSync(path.join(dir, n), 'utf8')); }
  rep(file, find, to, times = 1) {
    const t = this.text.get(file);
    if (t === undefined) throw new Error('make-box: no file ' + file);
    const parts = t.split(find);
    if (parts.length - 1 !== times) throw new Error(`make-box: ${file}: expected ${times} of ${JSON.stringify(find.slice(0, 80))}, found ${parts.length - 1}`);
    this.text.set(file, parts.join(to));
  }
  append(file, text) { this.text.set(file, this.text.get(file) + '\n' + text); }
  write(dir) {
    for (const [f, t] of this.text) { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); }
  }
}

const VARIANTS = {};
export function variant(name, fn) { VARIANTS[name] = fn; }

const made = new Set();
/** Makes the copy of a variant when it is not made in this process yet; returns its directory. 'today' is blockchain itself. */
export function ensure(name) {
  if (name === 'today') return CHAIN;
  const fn = VARIANTS[name];
  if (!fn) throw new Error('make-box: no variant ' + name + ' (' + Object.keys(VARIANTS).join(', ') + ')');
  const dir = path.join(GEN, name);
  if (made.has(name)) return dir;
  const f = new Files();
  f.load(SRC, 'src', fs.readdirSync(SRC).filter((n) => n.endsWith('.js')));
  fn(f);
  fs.rmSync(dir, { recursive: true, force: true });
  f.write(dir);
  made.add(name);
  return dir;
}
/** The URL path of a variant's box under the study's server (lib/browser.mjs serves blockchain/). */
export const urlOf = (name) => (name === 'today' ? '' : '/study/programs/gen/' + name);
