// Every refusal of the game and of the programs, read out of their sources (blockchain/CONTRACT.md, "Row 12c3"): what a `throw` or a `fail` says as a pattern, so that a refusal which nobody thought of is found.
import fs from 'node:fs';

/** The text of an expression of literals from `at` (just after its opening bracket) to where the bracket closes, with \u0001 for whatever is worked out: 'Unit "\u0001" is not one of your units'. */
function textAt(src, at, era) {
  let out = '', depth = 0, any = false, i = at; const hole = () => { if (!out.endsWith('\u0001')) out += '\u0001'; };
  const literal = (q) => {
    any = true; i++;
    while (src[i] !== q) {
      if (src[i] === '\\') { out += src[i + 1] === 'n' ? '\n' : src[i + 1]; i += 2; continue; }
      if (q === '`' && src[i] === '$' && src[i + 1] === '{') { hole(); let d = 1; i += 2; while (d > 0) { const c = src[i]; if (c === '{') d++; else if (c === '}') d--; else if (c === '\'' || c === '`' || c === '"') { const kept = out; literal(c); out = kept; continue; } i++; } continue; }
      out += src[i++];
    }
    i++;
  };
  for (; i < src.length;) {
    const c = src[i]; if (depth === 0 && (c === ')' || (c === ',' && !era))) break;
    if (depth === 0 && (c === '`' || c === '"' || c === '\'')) { literal(c); continue; }
    if (c === '(' || c === '[' || c === '{') depth++; if (c === ')' || c === ']' || c === '}') depth--;
    if (c === '`' || c === '"' || c === '\'') { const kept = out; literal(c); out = kept; hole(); continue; }
    if (!/[\s+]/.test(c)) hole(); i++;
  }
  return any ? out : null;
}
const patternOf = (text) => new RegExp('^' + text.split('\u0001').map((s) => s.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')).join('.*') + '$', 's');
function from(file, src, calls, era) { const out = []; for (const m of src.matchAll(calls)) { const text = textAt(src, m.index + m[0].length, era); if (text !== null) out.push({ file, line: src.slice(0, m.index).split('\n').length, re: patternOf(text), text: text.replaceAll('\u0001', '...') }); } return out; }
const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
/** What the game throws at a player: [{file, line, re, text}]. */
export const GAME_THROWS = ['world', 'market', 'units', 'tools', 'commands', 'rules'].flatMap((f) => from(f + '.js', read(`../../sim/${f}.js`), /(?<![\w.])(?:fail|new Error)\(/g, false));

/** The same of a program: literals, and the calls join([...], ""), cat(a, b) and at(i, text) that put them together; the arguments from `at` on, a list of texts. */
function eraArgs(src, at) {
  const out = []; let i = at;
  const one = () => {
    let text = '', words = 0; const hole = () => { if (!text.endsWith('\u0001')) text += '\u0001'; };
    for (;;) {
      const c = src[i]; if (c === undefined || c === ',' || c === ')' || c === ']' || c === '}' || c === ';') return { text, words };
      if (/\s/.test(c)) { i++; continue; }
      if (c === '"') { i++; let s = ''; while (src[i] !== '"') { if (src[i] === '\\') i++; s += src[i++]; } i++; text += s; words += s.length; continue; }
      const call = /^(join|cat|at)\(/.exec(src.slice(i, i + 6));
      if (call) { i += call[0].length; const a = list(); i++; if (call[1] === 'join') { const [l, sep] = a; if (l.items && sep.text === '') { for (const x of l.items) text += x.text; words += l.items.reduce((n, x) => n + x.words, 0); } else hole(); } else { if (call[1] === 'at') text += 'part \u0001: '; for (const x of call[1] === 'at' ? a.slice(1) : a) { text += x.text; words += x.words; } } continue; }
      if (c === '[' || c === '(' || c === '{') { i++; const items = list(); i++; if (c === '[' && text === '') return { items, text: items[0] ? items[0].text : '\u0001', words: items[0] ? items[0].words : 0 }; hole(); continue; }
      hole(); i++;
    }
  };
  const list = () => { const l = []; for (;;) { while (/[\s,:]/.test(src[i])) i++; if (src[i] === ')' || src[i] === ']' || src[i] === '}') return l; l.push(one()); while (src[i] === ':' ) i++; } };
  out.push(one()); return out[0];
}
/** What the programs fail with, and the reasons their functions give back to whoever fails with them. */
export const ERA_FAILS = ['build', 'claims', 'land', 'market', 'plans', 'terrain', 'wild', 'works', 'world'].flatMap((f) => {
  const file = f + '.era', src = read('../game/' + file);
  return [...src.matchAll(/(?<![\w.])fail\(|\breturn\s+(?=\[?"|join\(|cat\()/g)].map((m) => { const e = eraArgs(src, m.index + m[0].length); return { file, line: src.slice(0, m.index).split('\n').length, returned: !m[0].startsWith('fail'), text: e.text.replaceAll('\u0001', '...'), words: e.words }; }).filter((e) => !e.returned || (e.words > 12 && / /.test(e.text)));
});
