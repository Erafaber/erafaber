// Candidate C, the built-ins the profile asks for first: the game's doubles. game.era keeps a unit's health and needs
// as [m, k] = m / 2^k and adds, subtracts and compares them in Era as IEEE 754 does (dcmp, dadd, dsub, dnorm: about a
// fifth of the fuel of a block of 10 ticks). Here the same four functions are the box's own, a line of JavaScript for
// a line of Era, in integers only (no float operation that rounds: every product, sum and quotient below is exact,
// as it is in Era). fcmp(a, b), fadd(a, b), fsub(a, b) = max(0, a - b). A value that is not a list of two whole
// numbers, m from 0 and k within 2^40, is a fault (208): the Era functions fault or answer nonsense there.
import { ENDING, REASON } from '../../../../src/codes.js';
import { Stop } from '../../../../src/values.js';

const P = [1];
for (let i = 1; i <= 52; i++) P[i] = P[i - 1] * 2;
const MX = 9007199254740991, T = P[52], KMAX = 1099511627776;
const div = (x, y) => (x - x % y) / y;
const bad = () => new Stop(ENDING.fault, REASON.badArgument, 'a double is a list [m, k] of two integers, m from 0');
function check(a) {
  if (!Array.isArray(a) || a.length !== 2) throw bad();
  const m = a[0], k = a[1];
  if (typeof m !== 'number' || typeof k !== 'number' || m < 0 || k > KMAX || k < -KMAX) throw bad();
}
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
export function fcmp(a, b) { check(a); check(b); return cmp(a, b); }
/** Returns a, b, or a new list (the caller charges the memory of a new one). */
export function fadd(a, b) {
  check(a); check(b);
  if (a[0] === 0) return b;
  if (b[0] === 0) return a;
  let x = a, y = b;
  if (a[1] > b[1] || (a[1] === b[1] && a[0] < b[0])) { x = b; y = a; }
  const ma = x[0], k = x[1], mb = y[0], s = y[1] - k;
  if (s >= 54) return x;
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
export function fsub(a, b) {
  check(a); check(b);
  if (b[0] === 0) return a;
  if (cmp(a, b) <= 0) return [0, 0];
  const ma = a[0], k = a[1], mb = b[0], s = b[1] - k;
  if (s >= 55) return a;
  if (s === 0) return norm(ma - mb, k);
  if (s >= 53) {
    if (ma > T) {
      if (s === 54) return a;
      if (mb === T) return ma % 2 === 1 ? [ma - 1, k] : a;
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
