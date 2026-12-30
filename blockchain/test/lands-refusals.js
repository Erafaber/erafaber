// Every refusal of the old game, as it was recorded (tape.js), and of the programs, read out of their sources (blockchain/CONTRACT.md, "Row 12c3"): what a `throw` or a `fail` says as a pattern, so that a refusal which nobody thought of is found.
import fs from 'node:fs';
import { given } from './tape.js';

const patternOf = (text) => new RegExp('^' + text.split('\u0001').map((s) => s.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')).join('.*') + '$', 's');
const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
/** What the game throws at a player: [{file, line, re, text}], out of its sources (old-game.mjs GIVEN.throws). */
export const GAME_THROWS = given('throws').map(({ file, line, text }) => ({ file, line, re: patternOf(text), text: text.replaceAll('\u0001', '...') }));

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
