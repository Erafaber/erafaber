// The study's copies of the box (blockchain/src) and of the game's loader (blockchain/game), each with a named set of
// changes: nothing under blockchain/src or blockchain/game is edited. A copy is made under
// blockchain/study/fuel/gen/<variant>/ (git-ignored: made again by any script that needs it) by copying the files and
// applying the variant's replacements; a replacement whose text is not found exactly the stated number of times stops
// the script, so a change of blockchain/src cannot silently change what a variant measures.
//
//   node blockchain/study/fuel/lib/variants.mjs [variant ...]     makes the variants named (all when none)
//   import { ensure } from './lib/make-box.mjs'; const dir = ensure('count');
//
// Variants:
//   count    the box counting, in globalThis.__FS: fuel and time of each kind of work a run does (the input copied in,
//            the reach filled, each store access, each call between programs, the path search, text, the result
//            written out, the digest), the extra fuel of key lookups, and the fuel left at every fuel() (the trace
//            that 4-apply.mjs replays). Results and fuel are today's.
//   cand     the candidate price list (candidate.js): a price list a new version of Era could take. Applied to every
//            version of the copy, so that the price test's cases and the game's programs run on it unchanged.
//   door     values cross a call between programs as a copy of the value, without the canonical text (fuel and memory
//            charged as today, so results and fuel are today's): the time of the door alone.
//   soft     the box's checkpoint: commit() keeps the writes made so far whatever ends the run later; a run that ends
//            out of fuel after a commit ends "cut" with those writes (5a of the report).
//   resume   the box's carry-over: a run that reaches its budget is suspended and resumed with more fuel (5b).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const STUDY = path.join(here, '..');
export const CHAIN = path.join(STUDY, '..', '..');
export const GEN = path.join(STUDY, 'gen');
const SRC = path.join(CHAIN, 'src'), GAME = path.join(CHAIN, 'game');
const GAME_FILES = ['load.js', 'measure-core.js', 'chain-game.js'];

/** A set of files being changed: rep(file, find, to, times) replaces `find` (a string) exactly `times` times. */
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
  /** Every match of a regular expression (at least `least`), replaced by fn(match, ...groups). */
  repAll(file, re, fn, least = 1) {
    const t = this.text.get(file);
    let n = 0;
    const out = t.replace(re, (...m) => { n++; return fn(...m); });
    if (n < least) throw new Error(`make-box: ${file}: expected at least ${least} of ${re}, found ${n}`);
    this.text.set(file, out);
    return n;
  }
  append(file, text) { this.text.set(file, this.text.get(file) + '\n' + text); }
  write(dir) {
    for (const [f, t] of this.text) { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); }
  }
}

const FS_HEAD = `
const __now = () => globalThis.performance.now();
const __S = globalThis.__FS || (globalThis.__FS = { on: false, fuel: {}, ns: {}, n: {}, trace: null, depth: 0 });
const __add = (cat, fuel, ms) => { __S.fuel[cat] = (__S.fuel[cat] || 0) + fuel; __S.ns[cat] = (__S.ns[cat] || 0) + ms * 1e6; __S.n[cat] = (__S.n[cat] || 0) + 1; };
`;

const VARIANTS = {
  /** Today's box and loader, unchanged but for the loader's planRun (below). */
  plain() {},
  count(f) {
    // the fuel left at every fuel() of a program
    f.rep('src/machine.js', "case 87: R[base + a] = fuel; break; // FUEL", "case 87: R[base + a] = fuel; if (__S.trace !== null) __S.trace.push(fuel); break; // FUEL");
    f.rep('src/machine.js', "const MAX = 9007199254740991;\n/**\n * The price of finding", FS_HEAD + "const MAX = 9007199254740991;\n/**\n * The price of finding");
    // the extra fuel of key lookups (the instruction's own unit is counted with the instructions)
    f.rep('src/machine.js', 'const lookupOf = (parts) => (parts.version >= 4 ? lookupFuel4 : lookupFuelV1);',
      'const __l4 = (n, len) => { const c = lookupFuel4(n, len); if (__S.on) { __S.fuel.lookup = (__S.fuel.lookup || 0) + c; __S.n.lookup = (__S.n.lookup || 0) + 1; } return c; };\n'
      + 'const __l1 = (n, len) => { const c = lookupFuelV1(n, len); if (__S.on) { __S.fuel.lookup = (__S.fuel.lookup || 0) + c; __S.n.lookup = (__S.n.lookup || 0) + 1; } return c; };\n'
      + 'const lookupOf = (parts) => (parts.version >= 4 ? __l4 : __l1);');
    // each kind of work the machine asks of the World (state.js): fuel and time, the outermost call only
    f.append('src/state.js', FS_HEAD + `
for (const [m, cat] of [['begin', 'reach'], ['get', 'read'], ['put', 'write'], ['del', 'delete'], ['scan', 'scan'], ['enter', 'call'], ['leave', 'call'], ['join', 'text'], ['slice', 'text'], ['compare', 'text'], ['sort', 'text'], ['path', 'path'], ['signerNow', 'who'], ['callerNow', 'who'], ['allowance', 'who'], ['consume', 'who'], ['numbersNow', 'who']]) {
  const inner = World.prototype[m];
  if (typeof inner !== 'function') throw new Error('count: no World.' + m);
  World.prototype[m] = function (a, b, c, d) {
    if (!__S.on || __S.depth > 0) return inner.call(this, a, b, c, d);
    const f0 = this.fuel, t0 = __now();
    __S.depth++;
    try { return inner.call(this, a, b, c, d); } finally { __S.depth--; __add(cat, f0 - this.fuel, __now() - t0); }
  };
}`);
    // the walls of a run (box.js): the input copied in, the program, the result written, the digest and the hand-over
    f.rep('src/box.js', "import { World } from './state.js';", "import { World } from './state.js';" + FS_HEAD);
    f.rep('src/box.js', '  let read;\n  try { read = readInput(input, false); } catch (e) {', '  const __t0 = __now();\n  if (__S.trace !== null) __S.trace.push(-1 - fuelBudget);\n  let read;\n  try { read = readInput(input, false); } catch (e) {');
    f.rep('src/box.js', '  const r = execute(parts, readInput(input, true).value, fuelBudget - inFuel, read.memory, memoryBudget, world, fn);',
      '  const __v = readInput(input, true).value; const __t1 = __now();\n  const r = execute(parts, __v, fuelBudget - inFuel, read.memory, memoryBudget, world, fn);\n  const __t2 = __now();\n'
      + '  if (__S.on) { __add("in", inFuel, __t1 - __t0); __add("exec", fuelBudget - inFuel - r.fuelLeft, __t2 - __t1); }');
    f.rep('src/box.js', "  if (version === 1) return ended(ENDING.ok, REASON.none, fuelBudget - w.fuelLeft, r.memory, w.text, '', 0);",
      "  const __t3 = __now(); if (__S.on) __add('out', r.fuelLeft - w.fuelLeft, __t3 - __t2);\n  if (version === 1) return ended(ENDING.ok, REASON.none, fuelBudget - w.fuelLeft, r.memory, w.text, '', 0);");
    f.rep('src/box.js', "  handOver(world.store, writes);\n  return end(ENDING.ok, REASON.none, fuelBudget - w.fuelLeft, r.memory, w.text, '', 0, writes);",
      "  handOver(world.store, writes);\n  const __e = end(ENDING.ok, REASON.none, fuelBudget - w.fuelLeft, r.memory, w.text, '', 0, writes);\n  if (__S.on) __add('digest', 0, __now() - __t3);\n  return __e;");
  },
};

/** Other variants register themselves here (candidate.js, door.js, soft.js, resume.js) to keep each change beside its report. */
export function variant(name, fn) { VARIANTS[name] = fn; }
export const FS_HEAD_TEXT = FS_HEAD;

const made = new Set();
/** Makes the copy of a variant when it is not made in this process yet; returns its directory. 'today' is blockchain itself. */
export function ensure(name) {
  if (name === 'today') return CHAIN;
  if (!VARIANTS[name]) throw new Error('make-box: no variant ' + name + ' (' + Object.keys(VARIANTS).join(', ') + ')');
  const dir = path.join(GEN, name);
  if (made.has(name)) return dir;
  const fn = VARIANTS[name];
  if (!fn) throw new Error('make-box: no variant ' + name + ' (' + Object.keys(VARIANTS).join(', ') + ')');
  const f = new Files();
  f.load(SRC, 'src', fs.readdirSync(SRC).filter((n) => n.endsWith('.js')));
  f.load(GAME, 'game', GAME_FILES);
  fn(f);
  // every copy: the tick's planning as a call of its own, for a scheduler that begins each group's run itself (lib/game-run.js)
  f.rep('game/load.js', '  /** A path as the tick would plan it now', "  planRun(plan) { return this.#run(this.#game, GAME_NAME, GAME_REACH, 'plan', { plan }, SEED, LIMITS_V2.fuel); }\n  /** A path as the tick would plan it now");
  fs.rmSync(dir, { recursive: true, force: true });
  f.write(dir);
  fs.copyFileSync(path.join(GAME, 'game.era'), path.join(dir, 'game', 'game.era'));
  made.add(name);
  return dir;
}
/** The URL path of a variant's box under the study's server (lib/browser.mjs serves blockchain/). */
export const urlOf = (name) => (name === 'today' ? '' : '/study/fuel/gen/' + name);

export const variantNames = () => Object.keys(VARIANTS);
