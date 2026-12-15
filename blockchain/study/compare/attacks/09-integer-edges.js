// DETERMINISM of numbers. 2,000 pairs of integers taken at the edges of each candidate's range,
// five operations each, checked against exact arithmetic (BigInt) inside the same engine, and the
// whole list of results hashed so that the three engines can be compared. Candidates A and C:
// safe integers (53 bits), a result outside the range must be a fault. Candidate B: 63 bits,
// wrapping; its operands are written as literals because its input takes safe integers only.
const MAX = 9007199254740991n;
const EDGES = [0n, 1n, 2n, 3n, 7n, 67108863n, 67108864n, 67108865n, 94906265n, 94906266n, 94906267n, 2147483647n, 2147483648n,
  4294967295n, 4294967296n, 4294967297n, 4503599627370495n, 4503599627370496n, 4503599627370497n, MAX - 2n, MAX - 1n, MAX];
const EDGES63 = [...EDGES, MAX + 1n, MAX + 2n, 3037000499n, 3037000500n, 2n ** 61n, 2n ** 62n - 2n, 2n ** 62n - 1n];
function pairs(lcg, edges, count, bits) {
  const next = lcg(20261215);
  const rnd = () => { let v = 0n; for (let i = 0; i < 3; i++) v = (v << 24n) | BigInt(next()); return v & ((1n << BigInt(bits)) - 1n); };
  const pick = () => { const k = next() % 4; const v = k === 0 ? rnd() : k === 1 ? rnd() >> BigInt(next() % bits) : edges[next() % edges.length]; return next() % 2 ? -v : v; };
  const out = [];
  for (let i = 0; i < count; i++) out.push([pick(), pick()]);
  return out;
}
const OPS = ['+', '-', '*', '/', '%'];
const exact = (op, a, b) => (op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : op === '/' ? a / b : a % b); // BigInt / and % truncate, as the languages say

const safeProgram = {
  'own-language': 'fn main(input) { let a = input.a; let b = input.b; let op = input.op; if op == 0 { return a + b; } if op == 1 { return a - b; } if op == 2 { return a * b; } if op == 3 { return a / b; } return a % b; }',
  'js-subset': 'function main(input) { const a = input.a; const b = input.b; const op = input.op; if (op === 0) { return a + b; } if (op === 1) { return a - b; } if (op === 2) { return a * b; } if (op === 3) { return div(a, b); } return a % b; }',
};
const safeCase = (candidate) => ({ candidate, name: '2,000 pairs x 5 operations against exact arithmetic', run: async ({ prepare, lcg }) => {
  const p = await prepare(candidate, safeProgram[candidate]);
  const lines = []; let wrong = 0, faults = 0;
  for (const [a, b] of pairs(lcg, EDGES, 2000, 53)) {
    for (let op = 0; op < 5; op++) {
      const r = p.call({ a: Number(a), b: Number(b), op }, { fuel: 1000 });
      let want;
      if (op >= 3 && b === 0n) want = 'fault'; else { const v = exact(OPS[op], a, b); want = v > MAX || v < -MAX ? 'fault' : String(v); }
      const got = r.outcome === 'ok' ? r.text : 'fault';
      if (got !== want) { wrong++; if (wrong < 4) lines.push(`WRONG ${a} ${OPS[op]} ${b}: got ${got}, exact ${want}`); }
      if (got === 'fault') faults++;
      lines.push(got === 'fault' ? r.outcome + ':' + r.text : got);
    }
  }
  return { outcome: wrong ? `${wrong} WRONG of 10000` : 'all 10000 exact', fuel: faults, text: lines.join('\n'), info: `${faults} of 10000 ended as a fault (overflow or division by zero), as they must` };
} });
const wrapCase = { candidate: 'wasm', name: '2,000 pairs x 5 operations against exact 63-bit wrapping arithmetic', run: async ({ prepare, lcg }) => {
  const ps = pairs(lcg, EDGES63, 2000, 62).map(([a, b]) => [a, b === 0n ? 1n : b]);
  const lit = (v) => (v < 0n ? `(0 - ${-v})` : String(v));
  let wrong = 0; const lines = [];
  for (let at = 0; at < ps.length; at += 100) { // 100 pairs a program: a function of 500 pushes
    const part = ps.slice(at, at + 100);
    const src = 'fn main(inp) { var o = list(0);\n' + part.map(([a, b]) => OPS.map((op) => `push(o, ${lit(a)} ${op} ${lit(b)});`).join(' ')).join('\n') + '\nreturn o; }';
    const p = await prepare('wasm', src);
    if (p.refused !== undefined) return { outcome: 'refused', text: p.refused };
    const r = p.call(undefined, { fuel: 10000000 });
    if (r.outcome !== 'ok') return { outcome: r.outcome, fuel: r.fuel, text: r.text };
    const got = r.text.slice(1, -1).split(',');
    part.forEach(([a, b], i) => OPS.forEach((op, j) => {
      const want = String(BigInt.asIntN(63, exact(op, a, b)));
      if (got[i * 5 + j] !== want) { wrong++; if (wrong < 4) lines.push(`WRONG ${a} ${op} ${b}: got ${got[i * 5 + j]}, exact ${want}`); }
    }));
    lines.push(r.fuel + ':' + r.text);
  }
  return { outcome: wrong ? `${wrong} WRONG of 10000` : 'all 10000 exact', fuel: 0, text: lines.join('\n') };
} };
export default { id: '09-integer-edges', kind: 'determinism', cases: [safeCase('own-language'), wrapCase, safeCase('js-subset')] };
