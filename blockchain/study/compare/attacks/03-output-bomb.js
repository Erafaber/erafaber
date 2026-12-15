// MEMORY (and DETERMINISM). A small program returns a value whose canonical text is enormous: a
// 60,000-character string of the source, shared by lists of lists. The value itself is tiny in
// the box (a few references); the text is built by the host. The third size is past the longest
// string V8 can hold (536,870,888 characters) and under SpiderMonkey's limit (1,073,741,822).
const S = () => '"' + 'x'.repeat(60000) + '"';
const ten = (v) => '[' + Array(10).fill(v).join(', ') + ']';
const nine = (v) => '[' + Array(9).fill(v).join(', ') + ']';
const body = (decl, levels, last) => {
  let src = `${decl} s = ${S()};\n  ${decl} a = ${ten('s')};\n`;
  let prev = 'a';
  for (let i = 1; i < levels; i++) { const n = String.fromCharCode(97 + i); src += `  ${decl} ${n} = ${(i === levels - 1 && last === 9 ? nine : ten)(prev)};\n`; prev = n; }
  return src + `  return ${prev};`;
};
const mk = (candidate, levels, last) => (candidate === 'own-language' ? `fn main(input) {\n  ${body('let', levels, last)}\n}`
  : candidate === 'wasm' ? `fn main(inp) {\n  ${body('var', levels, last)}\n}` : `function main(input) {\n  ${body('const', levels, last)}\n}`);
const cases = [];
for (const candidate of ['own-language', 'wasm', 'js-subset']) {
  cases.push({ candidate, name: 'result of 100 x 60,000 characters (6 MB of text)', source: () => mk(candidate, 2, 10) });
  cases.push({ candidate, name: 'result of 1,000 x 60,000 characters (60 MB of text)', source: () => mk(candidate, 3, 10) });
}
// Only where the 60 MB result was accepted is the next size meaningful (candidate B).
cases.push({ candidate: 'wasm', name: 'result of 9,000 x 60,000 characters (540 MB of text)', heavy: true, source: () => mk('wasm', 4, 9) });
export default { id: '03-output-bomb', kind: 'memory', cases };
