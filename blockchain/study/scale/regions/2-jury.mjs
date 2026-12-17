// node blockchain/study/scale/regions/2-jury.mjs [--draws 40000]
// How many jurors a region needs (REPORT.md, "2"). Exact arithmetic (BigInt rationals), nothing estimated:
//   - the chance that ALL k jurors drawn are colluding, and that MORE THAN HALF are, when D of M equal deposits are
//     dishonest (drawn without putting back: hypergeometric), for M = 3 .. 100,000 and D/M = 1/10, 1/4, 1/3, 1/2;
//   - the smallest k that brings "all colluding" under 1/1,000, 1/1,000,000 and 1/1,000,000,000;
//   - what a cheat expects to lose before one false digest passes (cuts paid for each caught attempt);
// and one measured check: the chain's own draw (blockchain/src/judge.js drawByDeposit, the one delivery 6 uses) run
// `draws` times on 30 validators of whom 10 collude: how often all three seats are theirs, against the exact figure.
import { drawByDeposit } from '../../../src/judge.js';
import { arg } from './lib.mjs';

const C = (n, k) => { if (k < 0n || k > n) return 0n; let r = 1n; for (let i = 1n; i <= k; i++) r = r * (n - k + i) / i; return r; };
/** P(exactly j of the k drawn are among the D dishonest of M), as [numerator, denominator]. */
const hyper = (M, D, k, j) => [C(D, j) * C(M - D, k - j), C(M, k)];
const pAll = (M, D, k) => hyper(M, D, k, k);
function pMost(M, D, k) { let n = 0n; for (let j = k / 2n + 1n; j <= k; j++) n += hyper(M, D, k, j)[0]; return [n, C(M, k)]; }
/** A rational as a decimal with 3 significant digits (the rational is exact; only its printing is rounded). */
function show([n, d]) {
  if (n === 0n) return '0';
  if (n === d) return '1';
  let e = 0, x = n;
  while (x * 10n < d) { x *= 10n; e++; }
  const digits = (x * 1000n / d).toString().padStart(3, '0');
  return e === 0 ? '0.' + digits : `${digits[0]}.${digits.slice(1)}e-${e + 1}`;
}
const less = ([n, d], [a, b]) => n * b < a * d;

const Ms = [3n, 10n, 30n, 100n, 300n, 3000n, 100000n];
const parts = [[1n, 10n], [1n, 4n], [1n, 3n], [1n, 2n]];
const ks = [1n, 2n, 3n, 5n, 7n, 9n, 13n, 21n];
console.log('The chance that ALL k jurors collude (exact, hypergeometric: D dishonest of M equal deposits, k drawn without putting back).');
console.log('A region\'s producer is not on its own jury, so M counts the others. "-": fewer than k to draw from (everyone checks).');
for (const [a, b] of parts) {
  console.log(`\ndishonest part of the deposit: ${a}/${b}`);
  console.log(`| validators M (dishonest D) | ${ks.map((k) => 'k = ' + k).join(' | ')} |`);
  console.log(`|---|${ks.map(() => '---').join('|')}|`);
  for (const M of Ms) {
    const D = M * a / b;
    console.log(`| ${M.toLocaleString('en-US')} (${D.toLocaleString('en-US')}) | ${ks.map((k) => (k > M ? '-' : show(pAll(M, D, k)))).join(' | ')} |`);
  }
}
console.log('\nThe chance that MORE THAN HALF of the k jurors collude (what a jury that decides by majority, with no one else able to object, must fear).');
for (const [a, b] of parts) {
  console.log(`\ndishonest part of the deposit: ${a}/${b}`);
  console.log(`| validators M (dishonest D) | ${ks.map((k) => 'k = ' + k).join(' | ')} |`);
  console.log(`|---|${ks.map(() => '---').join('|')}|`);
  for (const M of Ms) {
    const D = M * a / b;
    console.log(`| ${M.toLocaleString('en-US')} (${D.toLocaleString('en-US')}) | ${ks.map((k) => (k > M ? '-' : show(pMost(M, D, k)))).join(' | ')} |`);
  }
}
console.log('\nThe smallest jury k for which "all k collude" is below a stated chance (exact; "none": impossible once k is above D).');
console.log('| dishonest part | validators M | below 1/1,000 | below 1/1,000,000 | below 1/1,000,000,000 |');
console.log('|---|---|---|---|---|');
for (const [a, b] of parts) for (const M of Ms) {
  const D = M * a / b;
  const cell = (t) => { for (let k = 1n; k <= M; k++) if (less(pAll(M, D, k), [1n, t])) return `${k}${k > D ? ' (above D: impossible)' : ''}`; return 'all'; };
  console.log(`| ${a}/${b} | ${M.toLocaleString('en-US')} | ${cell(1000n)} | ${cell(1000000n)} | ${cell(1000000000n)} |`);
}
// what a cheat costs the cheat: the producer commits the digest before the jury is drawn, so each false digest is
// caught unless all k collude; caught, it loses the cut. Expected cuts paid before one false digest passes = (1 - p) / p.
console.log('\nExpected number of cuts a cheating producer pays before ONE false digest passes a jury of k (= (1 - p) / p, exact), M = 3,000:');
console.log(`| dishonest part | ${ks.map((k) => 'k = ' + k).join(' | ')} |`);
console.log(`|---|${ks.map(() => '---').join('|')}|`);
for (const [a, b] of parts) {
  const M = 3000n, D = M * a / b;
  console.log(`| ${a}/${b} | ${ks.map((k) => { const [n, d] = pAll(M, D, k); return n === 0n ? 'never passes' : ((d - n) / n).toLocaleString('en-US'); }).join(' | ')} |`);
}

// the measured check on the chain's own draw
const draws = Number(arg('--draws', '40000'));
const cands = [];
for (let i = 0; i < 30; i++) cands.push({ pub: 'v' + String(i).padStart(2, '0'), weight: 100 });
const bad = new Set(cands.filter((_, i) => i % 3 === 0).map((c) => c.pub));
let all = 0, most = 0;
const t0 = performance.now();
for (let s = 0; s < draws; s++) {
  const seats = drawByDeposit('study of regions ' + s, cands, 3);
  const n = seats.filter((p) => bad.has(p)).length;
  if (n === 3) all++;
  if (n >= 2) most++;
}
console.log(`\nMeasured on the chain's own draw (judge.js drawByDeposit), 30 equal deposits, 10 colluding, 3 seats, ${draws.toLocaleString('en-US')} draws (${Math.round(performance.now() - t0)} ms):`);
console.log(`  all three colluding: ${all} of ${draws} = ${(all / draws).toFixed(5)}; exact for a draw without putting back: ${show(pAll(30n, 10n, 3n))}`);
console.log(`  two or three colluding: ${most} of ${draws} = ${(most / draws).toFixed(5)}; exact: ${show(pMost(30n, 10n, 3n))}`);
