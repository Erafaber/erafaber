// The decimal built-ins of Era version 4: fcmp(a, b), fadd(a, b), fsub(a, b) on decimals [m, k] = m / 2^k, the
// numbers a program keeps as IEEE 754 keeps a double (a land's health and needs, blockchain/game/land.era), added
// and subtracted with IEEE 754's rounding (to the nearest, ties to even) in integers only: every product, quotient,
// sum and remainder below is of whole numbers under 2^53, so it is exact in every engine. Written from the prototype
// of the scale study (blockchain/study/scale/engine/REPORT.md), itself a line of JavaScript for a line of the Era functions
// that did this before, with two changes: a value outside the domain is a fault, and a result is always a new list.
//
// The domain: a list of exactly two integers [m, k], m = 0 (zero, whatever k) or 2^52 <= m < 2^53 (the mantissa of a
// double, normalized), |k| at most LIMITS_V4.exponent. Not a list of two integers: a fault 205 (wrong kind); a list
// of two integers outside the domain: a fault 208 (bad argument). No host method is called (capture.js).
import { ENDING, REASON } from './codes.js';
import { Stop } from './values.js';
import { isArray } from './capture.js';
import { LIMITS_V4 } from './limits.js';

const P = [1];
for (let i = 1; i <= 52; i++) P[i] = P[i - 1] * 2;
const MX = 9007199254740991, T = P[52], KMAX = LIMITS_V4.exponent;
const div = (x, y) => (x - x % y) / y;

/** A fault unless a is a decimal of the domain. `what`: the built-in, for the reader's text. */
function check(a, what) {
  if (!isArray(a) || a.length !== 2 || typeof a[0] !== 'number' || typeof a[1] !== 'number') {
    throw new Stop(ENDING.fault, REASON.wrongKind, what + ' needs decimals [m, k]: a list of two integers');
  }
  const m = a[0], k = a[1];
  if ((m !== 0 && (m < T || m > MX)) || k > KMAX || k < -KMAX) {
    throw new Stop(ENDING.fault, REASON.badArgument, what + ': a decimal [m, k] has m = 0 or 2^52 <= m < 2^53, and k from -2^40 to 2^40');
  }
}
/** m * 2^t into [2^52, 2^53), k + t: the normalized decimal (m > 0 here, below 2^53). */
function norm(m, k) {
  if (m === 0) return [0, 0];
  let a = m, b = k;
  if (a < P[21]) { a *= P[32]; b += 32; }
  if (a < P[37]) { a *= P[16]; b += 16; }
  if (a < P[45]) { a *= P[8]; b += 8; }
  if (a < P[49]) { a *= P[4]; b += 4; }
  if (a < P[51]) { a *= P[2]; b += 2; }
  if (a < P[52]) { a *= 2; b += 1; }
  return [a, b];
}
function cmp(a, b) {
  if (a[0] === 0) return b[0] === 0 ? 0 : -1;
  if (b[0] === 0) return 1;
  if (a[1] !== b[1]) return a[1] < b[1] ? 1 : -1;
  return a[0] === b[0] ? 0 : a[0] < b[0] ? -1 : 1;
}
const copy = (a) => [a[0], a[1]];

/** Checks both decimals (a fault outside the domain); the caller then charges its fuel and memory. */
export function checkDecimals(a, b, what) { check(a, what); check(b, what); }

/** -1, 0 or 1: a < b, a = b, a > b (checked before). */
export const fcmp = cmp;

/** A new decimal: a + b rounded as IEEE 754 rounds it (checked before). */
export function fadd(a, b) {
  if (a[0] === 0) return copy(b);
  if (b[0] === 0) return copy(a);
  let x = a, y = b;
  if (a[1] > b[1] || (a[1] === b[1] && a[0] < b[0])) { x = b; y = a; }
  const ma = x[0], k = x[1], mb = y[0], s = y[1] - k;
  if (s >= 54) return copy(x);
  if (s === 0) {
    const c = ma % 2 + mb % 2;
    let m = div(ma, 2) + div(mb, 2);
    if (c === 2 || (c === 1 && m % 2 === 1)) m += 1;
    return [m, k - 1];
  }
  let q = 0, r = mb, up = 0, tie = false;
  if (s === 53) { if (mb === T) tie = true; else up = 1; } else {
    q = div(mb, P[s]); r = mb % P[s];
    const h = P[s - 1];
    if (r > h) up = 1; else if (r === h) tie = true;
  }
  if (ma <= MX - q) {
    let m2 = ma + q;
    if (tie && m2 % 2 === 1) up = 1;
    if (up === 1) { if (m2 === MX) return [T, k - 1]; m2 += 1; }
    return [m2, k];
  }
  let m3 = div(ma, 2) + div(q, 2);
  const c2 = ma % 2 + q % 2;
  if (c2 === 2) m3 += 1; else if (c2 === 1) { if (r !== 0 || m3 % 2 === 1) m3 += 1; }
  return [m3, k - 1];
}

/** A new decimal: max(0, a - b) rounded as IEEE 754 rounds it (checked before). */
export function fsub(a, b) {
  if (b[0] === 0) return copy(a);
  if (cmp(a, b) <= 0) return [0, 0];
  const ma = a[0], k = a[1], mb = b[0], s = b[1] - k;
  if (s >= 55) return copy(a);
  if (s === 0) return norm(ma - mb, k);
  if (s >= 53) {
    if (ma > T) {
      if (s === 54) return copy(a);
      if (mb === T) return ma % 2 === 1 ? [ma - 1, k] : copy(a);
      return [ma - 1, k];
    }
    if (s === 53) return mb >= 3 * P[51] ? [MX - 1, k + 1] : [MX, k + 1];
    if (mb === T) return [T, k];
    return [MX, k + 1];
  }
  const q = div(mb, P[s]), r = mb % P[s], A = ma - q;
  if (A > T || (A === T && r === 0)) {
    if (r === 0) return [A, k];
    const h = P[s - 1];
    if (r > h || (r === h && A % 2 === 1)) return [A - 1, k];
    return [A, k];
  }
  if (s === 1) return norm(A + (A - r), k + 1);
  const q2 = div(r, P[s - 1]), r2 = r % P[s - 1], h2 = P[s - 2];
  if (A === T && q2 === 0) return r2 > h2 ? [MX, k + 1] : [T, k];
  const B = A + (A - q2);
  if (r2 > h2 || (r2 === h2 && B % 2 === 1)) return [B - 1, k + 1];
  return [B, k + 1];
}
