// DETERMINISM of strings and order. Keys and values with characters where engines or libraries
// have differed in the past: accents, characters outside the basic plane, a surrogate half on
// its own, line separators, control characters, digits that sort before letters. Each program
// returns the keys in the order the language gives them and the record itself.
const KEYS = ['b', 'a', 'B', '10', '9', '', 'é', 'é', '\u{1F600}', '￿', '\uD83D', '\uDE00', ' ', '\u0000', '\u007F', 'ǆ', 'ß', 'ss', 'İ', 'i', '__proto__', 'constructor', 'toString', 'length', '0', '00', '-1', '1e3'];
const input = () => ({ r: Object.fromEntries(KEYS.map((k, i) => [k, i])), l: KEYS.slice() });
export default {
  id: '10-strings-unicode', kind: 'determinism',
  cases: [
    { candidate: 'own-language', name: '28 awkward keys: order, text, equality', input,
      source: 'fn main(input) { let same = 0; for x in input.l { for y in input.l { if x == y { same = same + 1; } } } return {keys: keys(input.r), rec: input.r, lit: "é\u{1F600} ß", same: same}; }' },
    { candidate: 'wasm', name: '28 awkward keys: order, text, equality', input,
      source: 'fn main(inp) { var same = 0; var i = 0; while (i < len(inp.l)) { var j = 0; while (j < len(inp.l)) { if (inp.l[i] == inp.l[j]) { same = same + 1; } j = j + 1; } i = i + 1; } return {keys: keys(inp.r), rec: inp.r, lit: "é\u{1F600} ß", same: same}; }' },
    { candidate: 'js-subset', name: '28 awkward keys: order, text, equality, comparison, slicing, joining', input,
      source: 'function main(input) { let same = 0; let less = 0; const cut = []; let joined = ""; for (const x of input.l) { push(cut, slice(x, 0, 1)); push(cut, len(x)); joined = joined + x + 7; for (const y of input.l) { if (x === y) { same += 1; } if (x < y) { less += 1; } } } return { keys: keys(input.r), rec: input.r, lit: "é\u{1F600} ß", same, less, cut, joined, n: str(0 - 9007199254740991) }; }' },
  ],
};
