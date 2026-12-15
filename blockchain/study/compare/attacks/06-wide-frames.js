// DETERMINISM of recursion. Candidate B counts nested calls (limit 200) but a WebAssembly frame
// is as large as the expression that is being evaluated when the call is made. f(n) below keeps
// K values on the operand stack across its recursive call and recurses 190 deep, under the limit:
// the right answer is K * 190 * 191 / 2. Candidates A and C get the same shape at the nesting
// their grammar allows (A: 60, C: 100), to show what their own limits do.
const f = (k) => 'n + ('.repeat(k) + 'f(n - 1)' + ')'.repeat(k);
const cases = [];
for (const k of [100, 300, 500, 700, 900, 1100]) {
  cases.push({ candidate: 'wasm', name: `recursion 190 deep, ${k} operands kept per frame`, fuel: 100000000,
    note: 'expected ' + (k * 190 * 191 / 2),
    source: () => `fn f(n) { if (n < 1) { return 0; } return ${f(k)}; }\nfn main(inp) { return f(190); }` });
}
cases.push({ candidate: 'own-language', name: 'recursion 150 deep, 60 operands kept per frame', fuel: 100000000, note: 'expected ' + (60 * 150 * 151 / 2),
  source: () => `fn f(n) { if n < 1 { return 0; } return ${f(60)}; }\nfn main(input) { return f(150); }` });
cases.push({ candidate: 'js-subset', name: 'recursion 150 deep, 100 operands kept per frame', fuel: 100000000,
  source: () => `function f(n) { if (n < 1) { return 0; } return ${f(100)}; }\nfunction main(input) { return f(150); }` });
cases.push({ candidate: 'js-subset', name: 'recursion 20 deep, 100 operands kept per frame', fuel: 100000000, note: 'expected ' + (100 * 20 * 21 / 2),
  source: () => `function f(n) { if (n < 1) { return 0; } return ${f(100)}; }\nfunction main(input) { return f(20); }` });
export default { id: '06-wide-frames', kind: 'determinism', cases };
