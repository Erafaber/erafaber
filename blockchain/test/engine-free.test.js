// What every node must reckon alike uses nothing that may differ from one computer, browser or run to another: the modules of blockchain/src/ read no clock, draw no chance, start no timer of
// their own, name nothing of Node or of a page, and use no arithmetic, order of texts or format that the language leaves to its maker. (What the programs are given is what the box gives them:
// box.test.js, "the language refuses what it does not have".)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const SRC = new URL('../src/', import.meta.url), files = fs.readdirSync(SRC).filter((f) => f.endsWith('.js')).sort();
/** The text of a module without its comments and its strings; where it imports from is asked of the text itself. */
const bared = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '').replace(/'(?:[^'\\\n]|\\.)*'/g, '\'\'').replace(/"(?:[^"\\\n]|\\.)*"/g, '""');
const NEVER = [
  [/(?<![\w.#$])(?:Date|performance|Temporal)\b/, 'a clock'],
  [/Math\.random|getRandomValues|randomUUID/, 'chance'],
  [/(?<![\w.#$])(?:setTimeout|setInterval|setImmediate|requestAnimationFrame|clearTimeout|clearInterval)\s*\(/, 'a timer of its own'],
  [/Math\.(?:a?(?:sin|cos|tan)h?|atan2|pow|exp|expm1|log|log2|log10|log1p|hypot|cbrt)\b|\*\*/, 'arithmetic that is not the same everywhere'],
  [/\b(?:localeCompare|toLocale\w+|Intl)\b/, 'an order or a format of the place'],
  [/(?<![\w.#$])(?:process|Buffer|require|document|navigator|localStorage|indexedDB|fetch|WebSocket|Worker)\b|(?<![\w.#$])window\./, 'Node or a page'],
  [/(?<![\w.#$])import\s*\(/, 'a module that is loaded while it runs'],
];
const faults = (name, text) => { const code = bared(text); return NEVER.flatMap(([re, what]) => { const m = re.exec(code); return m ? [`${name}: ${what} ("${code.slice(Math.max(0, m.index - 30), m.index + 30).replace(/\s+/g, ' ')}")`] : []; }); };

/** What may stand there all the same, and why. */
const ALLOWED = [['keeper.js: arithmetic', 'how long a node waits before it asks again for a branch that failed: its own affair, by a power of two']];

test('the modules of the chain read no clock, draw no chance, start no timer and use no arithmetic or order that a computer has of its own', () => {
  assert.ok(files.length > 30 && ['box.js', 'chain.js', 'machine.js', 'node.js', 'values.js'].every((f) => files.includes(f)));
  assert.deepEqual(files.flatMap((f) => faults(f, fs.readFileSync(new URL(f, SRC), 'utf8'))).filter((x) => !ALLOWED.some(([a]) => x.startsWith(a))), []); for (const [a, why] of ALLOWED) assert.ok(why.length > 20 && files.some((f) => faults(f, fs.readFileSync(new URL(f, SRC), 'utf8')).some((x) => x.startsWith(a))), `${a}: nothing needs it`);
});
test('they import one another and nothing else', () => {
  for (const f of files) for (const m of fs.readFileSync(new URL(f, SRC), 'utf8').matchAll(/^(?:import\b[^;'"]*?|export\s*(?:\*|\{[^}]*\})\s*from\s*)'([^']+)'/gm)) assert.ok(/^\.\/[a-z0-9-]+\.js$/.test(m[1]) && files.includes(m[1].slice(2)), `${f} imports ${m[1]}`);
});
test('the check finds what it looks for, and not in comments or texts', () => {
  for (const bad of ['const t = Date.now();', 'const r = Math.random();', 'setTimeout(go, 5);', 'x = Math.hypot(a, b);', 'x = a ** 2;', 'a.localeCompare(b)', 'process.env.X', 'await import(name)', 'x = Math.log2(a);']) assert.equal(faults('x', bad).length, 1, bad);
  for (const good of ['// Date.now() is not used', '/** a ** b */ x = 1;', 'say(\'Date.now()\');', 'l.sort((a, b) => a - b);', 'this.#timers.setTimeout(f, 5);', 'x = Math.floor(a / b);', 'node.process(x);']) assert.deepEqual(faults('x', good), [], good);
});
