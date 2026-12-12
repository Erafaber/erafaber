// Deterministic math for the simulation.
//
// Why this exists: ECMAScript does not specify the results of Math.sin, Math.cos,
// Math.atan2 or Math.hypot to the last bit, so V8, SpiderMonkey and JavaScriptCore
// may return different doubles for the same input. The game re-executes the world
// in every player's browser and compares state hashes, so every engine must
// compute the same bits.
//
// What makes these functions deterministic: they use ONLY the operations + - * /,
// Math.sqrt, Math.floor, Math.abs and comparisons. ECMAScript requires each of
// those to be the exactly rounded IEEE-754 binary64 result (round to nearest, ties
// to even), and forbids fused multiply-add or extended precision, so a fixed
// sequence of them yields identical bits on every conforming engine. The
// expression order below is therefore part of the contract: do not "simplify" or
// reassociate anything, and do not replace a step with Math.sin/cos/atan/pow/hypot/
// exp/log, Math.fround, Math.imul tricks, or `**` (pow is not exactly specified).
// Numeric literals are parsed exactly to the nearest double by every engine.
// Compile-time constant folding (e.g. 1 / 3) is the same correctly rounded
// division, so it cannot change a result.
//
// Accuracy: about 2e-16 absolute for |x| up to 2^30 rad (1e-9 is the stated contract),
// up to |x| = 2^30. Beyond that sin/cos return NaN.

export const PI = 3.141592653589793;        // nearest double to pi (same bits as Math.PI)
export const TAU = 6.283185307179586;       // 2 * PI, exact (power-of-two scaling)

const PIO2 = 1.5707963267948966;            // PI / 2, exact (power-of-two scaling)
const PIO4 = 0.7853981633974483;            // PI / 4, exact
const INV_PIO2 = 0.6366197723675814;        // nearest double to 2 / pi

// pi/2 split into three pieces for Cody-Waite range reduction (constants from
// fdlibm's e_rem_pio2.c: pio2_1, pio2_2, pio2_3). Each piece has only 33
// significant bits, so k * piece is EXACT in binary64 for |k| < 2^20 (33 + 20 <= 53
// bits). Subtracting the three products one at a time therefore loses nothing
// except the final rounding, and the sum P1 + P2 + P3 approximates pi/2 to ~1e-31
// relative, so the reduced argument keeps ~1e-16 absolute accuracy.
const P1 = 1.57079632673412561417e+00;
const P2 = 6.07710050630396597660e-11;
const P3 = 2.02226624871116645580e-21;

// Single-pass reduction is exact-product only while |k| < 2^20, i.e. |x| < about 1.6e6;
// larger arguments are first brought below that by whole-turn passes (see reduce).
const REDUCE_LIMIT = 1.6e6;
// Beyond this dsin/dcos return NaN (no game angle comes anywhere near it; it bounds the
// pre-reduction loop to ~330 passes).
const HUGE_LIMIT = 1073741824; // 2^30

// Minimax kernels for sin and cos on [-pi/4, pi/4] (fdlibm k_sin.c / k_cos.c
// coefficients). Error below 1e-17 on that interval.
const S1 = -1.66666666666666324348e-01;
const S2 = 8.33333333332248946124e-03;
const S3 = -1.98412698298579493134e-04;
const S4 = 2.75573137070700676789e-06;
const S5 = -2.50507602534068634195e-08;
const S6 = 1.58969099521155010221e-10;
const C1 = 4.16666666666666019037e-02;
const C2 = -1.38888888888741095749e-03;
const C3 = 2.48015872894767294178e-05;
const C4 = -2.75573143513906633035e-07;
const C5 = 2.08757232129817482790e-09;
const C6 = -1.13596475577881948265e-11;

function sinKernel(r) {
  if (r === 0) return r; // keeps sin(-0) = -0 (the polynomial would give +0)
  const z = r * r;
  const p = S2 + z * (S3 + z * (S4 + z * (S5 + z * S6)));
  return r + (r * z) * (S1 + z * p);
}

function cosKernel(r) {
  const z = r * r;
  const p = C1 + z * (C2 + z * (C3 + z * (C4 + z * (C5 + z * C6))));
  return (1 - 0.5 * z) + (z * z) * p;
}

// Reduces x to r in [-pi/4, pi/4] and returns the quadrant n in 0..3 such that
// x = r + k * pi/2 with k = n (mod 4). Writes r into reduced.r.
const reduced = { r: 0, n: 0 };
function reduce(x) {
  if (Math.abs(x) >= REDUCE_LIMIT) {
    // Pre-reduction by whole turns, at most 2^19 turns per pass so that q * T1,
    // q * T2 and q * T3 stay exact (q < 2^20, 33-bit pieces; 4 * P1 etc. are exact
    // scalings). hi - q * T1 is exact while |hi| < 2^23 (all its bits lie on the
    // 2^-30 grid), which holds from the second pass on; the small remainders
    // accumulate separately in lo so they are not swallowed by hi's rounding.
    // Every pass is a fixed sequence of IEEE ops and the loop is bounded by
    // HUGE_LIMIT (at most ~330 passes).
    let hi = x, lo = 0;
    while (Math.abs(hi) >= REDUCE_LIMIT) {
      let q = Math.floor(hi / TAU);
      if (q > 524288) q = 524288;
      if (q < -524288) q = -524288;
      hi = hi - q * (4 * P1);
      lo = (lo - q * (4 * P2)) - q * (4 * P3);
    }
    x = hi + lo;
  }
  // k = nearest integer to x / (pi/2). floor(y + 0.5) is deterministic; the
  // product and sum are single IEEE ops.
  const k = Math.floor(x * INV_PIO2 + 0.5);
  // Each k * Pi is exact (see above); x - k*P1 is exact when k != 0 (the operands
  // are within a factor of 2, Sterbenz) and the later subtractions round once each.
  reduced.r = ((x - k * P1) - k * P2) - k * P3;
  // k mod 4 without %: k - 4 * floor(k / 4) is exact for integers below 2^53.
  reduced.n = k - 4 * Math.floor(k / 4);
}

export function dsin(x) {
  if (!(Math.abs(x) <= HUGE_LIMIT)) return NaN; // NaN, +-Infinity and absurdly large x
  reduce(x);
  const r = reduced.r, n = reduced.n;
  if (n === 0) return sinKernel(r);
  if (n === 1) return cosKernel(r);
  if (n === 2) return -sinKernel(r);
  return -cosKernel(r);
}

export function dcos(x) {
  if (!(Math.abs(x) <= HUGE_LIMIT)) return NaN;
  reduce(x);
  const r = reduced.r, n = reduced.n;
  if (n === 0) return cosKernel(r);
  if (n === 1) return -sinKernel(r);
  if (n === 2) return -cosKernel(r);
  return sinKernel(r);
}

// atan(t) for finite t >= 0 and t <= 1.
// Two exact-sqrt half-angle reductions, atan(t) = 2 * atan(t / (1 + sqrt(1 + t*t))),
// bring the argument to <= 0.2 (t <= 1 -> 0.4143 -> 0.1989); then the Taylor series
// t - t^3/3 + t^5/5 - ... converges like 0.04^n, so 11 terms give ~1e-17.
// Math.sqrt is exactly rounded per the spec, which is why it is allowed here.
function atanUnit(t) {
  const a = t / (1 + Math.sqrt(1 + t * t));
  const b = a / (1 + Math.sqrt(1 + a * a));
  const z = b * b;
  const p = 1 - z * (1 / 3 - z * (1 / 5 - z * (1 / 7 - z * (1 / 9 - z * (1 / 11
          - z * (1 / 13 - z * (1 / 15 - z * (1 / 17 - z * (1 / 19 - z * (1 / 21))))))))));
  return 4 * (b * p);
}

// Angle of the point (x, y), in (-PI, PI], same conventions as Math.atan2
// (including signed zeros and infinities).
export function datan2(y, x) {
  if (y !== y || x !== x) return NaN;
  const yNeg = y < 0 || (y === 0 && 1 / y < 0);
  const xNeg = x < 0 || (x === 0 && 1 / x < 0);
  const ay = Math.abs(y), ax = Math.abs(x);
  let a;
  if (ay === Infinity && ax === Infinity) {
    a = PIO4;                        // ratio would be inf/inf = NaN; the angle is 45 degrees
  } else if (ay === 0 && ax === 0) {
    a = 0;                           // the angle is 0 or PI by the sign of x, set below
  } else if (ay > ax) {
    a = PIO2 - atanUnit(ax / ay);    // ratio <= 1 (ay = Infinity gives 0, ay finite > ax > 0 fine)
  } else {
    a = atanUnit(ay / ax);           // ratio <= 1 (ax = Infinity gives 0)
  }
  if (xNeg) a = PI - a;              // second / third quadrant (and negative x axis -> PI)
  return yNeg ? -a : a;
}

// Euclidean length. Not Math.hypot: its rounding is implementation defined.
// sqrt is exactly rounded, so this is the correctly rounded sqrt of the rounded sum.
export function dhypot(x, y) {
  return Math.sqrt(x * x + y * y);
}
