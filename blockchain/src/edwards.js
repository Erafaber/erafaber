// The chain's own rules for Ed25519 keys and signatures, in plain integer arithmetic (BigInt), the
// same in every engine. WebCrypto checks the equation of a signature; the engines disagree on
// what they accept around it (a key of small order, a point written in two ways), so a key or a
// signature is first held to these rules, which every engine's WebCrypto then sees only inside:
//
//   a point (a public key, or the R of a signature) is written canonically: its y below p, and
//     not one of the eight points of small order (y = 0, 1, p - 1 or one of the two y of order 8;
//     these are also the only points with x = 0);
//   S, the second half of a signature, is below L, the order of the group;
//   a participant's key is in the group of order L ([L]A is the neutral point): an honest key
//     always is (it is a multiple of the base point), so no key of mixed order is a participant.
//
// The first two are cheap and checked for every key and signature (isCanonicalKey,
// isCanonicalSignature); the last costs a multiplication, done once a key (inPrimeGroup, kept).

const P = (1n << 255n) - 19n;
export const L = (1n << 252n) + 27742317777372353535851937790883648493n;
const mod = (a) => { const r = a % P; return r < 0n ? r + P : r; };
function power(b, e) {
  let r = 1n; b = mod(b);
  while (e > 0n) { if (e & 1n) r = (r * b) % P; b = (b * b) % P; e >>= 1n; }
  return r;
}
const inverse = (a) => power(a, P - 2n);
const D = mod(-121665n * inverse(121666n));
const D2 = mod(2n * D);
const SQRT_M1 = power(2n, (P - 1n) / 4n);

/** The integer of 64 hex digits read little-endian. */
export function littleEndian(hex, from = 0) {
  let n = 0n;
  for (let i = from + 62; i >= from; i -= 2) n = (n << 8n) | BigInt(parseInt(hex.slice(i, i + 2), 16));
  return n;
}
/** 64 hex digits of n, little-endian. */
export function toLittleEndian(n) {
  let s = '';
  for (let i = 0; i < 32; i++) { s += (n & 255n).toString(16).padStart(2, '0'); n >>= 8n; }
  return s;
}

// the y of the eight points of small order (order 1, 2, 4 and 8)
const Y8 = littleEndian('c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a');
const SMALL_Y = [0n, 1n, P - 1n, Y8, P - Y8];

/** y and the sign bit of a point written as 64 hex digits. */
const yOf = (hex, from = 0) => { const n = littleEndian(hex, from); return { y: n & ((1n << 255n) - 1n), sign: n >> 255n }; };

/** Is a point written canonically and not of small order? hex: 64 lowercase hex digits. */
export function isCanonicalPoint(hex, from = 0) {
  const { y } = yOf(hex, from);
  return y < P && !SMALL_Y.includes(y);
}

/** A signature (128 hex digits): R canonical and not of small order, S below L. */
export const isCanonicalSignature = (sig) => isCanonicalPoint(sig, 0) && littleEndian(sig, 64) < L;

/** The point of 64 hex digits in extended coordinates, or null when no point has that y. */
export function decode(hex) {
  const { y, sign } = yOf(hex);
  if (y >= P) return null;
  const y2 = (y * y) % P, u = mod(y2 - 1n), v = mod(D * y2 + 1n);
  // x = sqrt(u / v) = u v^3 (u v^7)^((p - 5) / 8)
  const v3 = (v * v % P) * v % P;
  let x = (u * v3 % P) * power(u * (v3 * v3 % P) % P * v % P, (P - 5n) / 8n) % P;
  const vx2 = v * (x * x % P) % P;
  if (vx2 !== u) {
    if (vx2 !== mod(-u)) return null;
    x = x * SQRT_M1 % P;
  }
  if (x === 0n && sign === 1n) return null;
  if ((x & 1n) !== sign) x = P - x;
  return { X: x, Y: y, Z: 1n, T: x * y % P };
}

/** The sum of two points (complete formulas for a = -1). */
export function add(p, q) {
  const a = mod((p.Y - p.X) * (q.Y - q.X)), b = mod((p.Y + p.X) * (q.Y + q.X));
  const c = mod(p.T * D2 % P * q.T), d = mod(2n * p.Z * q.Z);
  const e = mod(b - a), f = mod(d - c), g = mod(d + c), h = mod(b + a);
  return { X: e * f % P, Y: g * h % P, Z: f * g % P, T: e * h % P };
}
export const NEUTRAL = Object.freeze({ X: 0n, Y: 1n, Z: 1n, T: 0n });
/** [n]p, n >= 0. */
export function times(p, n) {
  let r = NEUTRAL, q = p;
  while (n > 0n) { if (n & 1n) r = add(r, q); q = add(q, q); n >>= 1n; }
  return r;
}
export const isNeutral = (p) => mod(p.X) === 0n && mod(p.Y - p.Z) === 0n;
/** The 64 hex digits of a point. */
export function encode(p) {
  const zi = inverse(p.Z), x = mod(p.X * zi), y = mod(p.Y * zi);
  return toLittleEndian(y | ((x & 1n) << 255n));
}

const known = new Map(); // key -> boolean, at most KEEP
const KEEP = 4096;
/** Is the key (canonical) a point of the group of order L? Computed once a key. */
export function inPrimeGroup(hex) {
  let r = known.get(hex);
  if (r === undefined) {
    const p = decode(hex);
    r = p !== null && isNeutral(times(p, L));
    if (known.size >= KEEP) known.clear();
    known.set(hex, r);
  }
  return r;
}
