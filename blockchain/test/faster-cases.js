// What the box keeps of the texts it read (src/values.js reading(), row 12d) at its worst for the price test: values read once, let go before they are read again, so that every reading is a new one that
// also throws out what was kept; and texts of one length that differ at their end alone, which an engine tells apart by comparing them whole.
import { READINGS } from '../src/limits.js';

const rep = (s, n) => { let out = ''; for (let i = 0; i < n; i++) out += s; return out; }, ALL = { read: ['*'] };
/** A store of `n` values k/100000 .., each made by text(i). */
export const many = (n, text) => { const o = {}; for (let i = 0; i < n; i++) o['k/' + (100000 + i)] = text(i); return o; };
/** So many values of about `chars` characters that a round of them passes everything that may be kept. */
const enough = (chars) => Math.min(Math.ceil(1.5 * READINGS.chars / chars) + 2, 2 * READINGS.entries);
const round = (n) => `fn main(input) { let ks = scan("k/", null, ${n}); while true { for k in ks { let x = read(k); } } return 0; }`;
const last = (i) => String(1000000 + i);
const shapes = [
  ['a string of 65,534 characters', 65536, (i) => '"' + rep('v', 65527) + last(i) + '"'],
  ['a string of 16,384 characters (an engine makes one key of all texts longer than that)', 16386, (i) => '"' + rep('v', 16377) + last(i) + '"'],
  ['a list of 3,600 large integers', 65000, (i) => '[' + rep('4503599627370496,', 3600) + last(i) + ']'],
  ['1,600 empty records', 4816, (i) => '[' + rep('{},', 1600) + last(i) + ']'],
  ['a record of 250 keys', 4800, (i) => { const p = []; for (let k = 0; k < 250; k++) p[k] = '"ffffffffff' + String(10000 + (k * 7919) % 10000) + '":0'; return '{' + p.join(',') + ',"z":' + last(i) + '}'; }],
  ['a list of one integer', 9, (i) => '[' + last(i) + ']'],
];
/** Cases for price-measure.js perUnit(). */
export const THROWN_OUT = shapes.map(([id, chars, text]) => { const n = enough(chars); return { fuel: 10000000, id: `READ ${n} values in turn, each ${id}`, of: 'READ', options: () => ({ reach: ALL, store: many(n, text) }), source: round(n), version: 2 }; });
