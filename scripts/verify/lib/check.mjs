// Measurements and pass/fail checks collected by a scenario.
// A scenario's run() returns `report.result()`: { metrics, checks }. The scenario passes when it
// recorded at least one check and every check passed.

export class Report {
  constructor() {
    this.metrics = {};
    this.checks = [];
  }

  /** Records a measurement shown in the JSON summary. */
  metric(key, value) { this.metrics[key] = value; return value; }

  /** A boolean check. `detail` explains what was seen (shown when it fails). */
  ok(name, pass, detail = '') {
    this.checks.push({ name, pass: !!pass, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) });
    return !!pass;
  }

  /** value <= max */
  atMost(name, value, max) { return this.ok(`${name} <= ${max}`, Number.isFinite(value) && value <= max, `got ${fmt(value)}`); }
  /** value < max */
  below(name, value, max) { return this.ok(`${name} < ${max}`, Number.isFinite(value) && value < max, `got ${fmt(value)}`); }
  /** value >= min */
  atLeast(name, value, min) { return this.ok(`${name} >= ${min}`, Number.isFinite(value) && value >= min, `got ${fmt(value)}`); }
  /** strict equality on primitives, JSON equality on objects */
  equal(name, value, expected) {
    const same = typeof value === 'object' || typeof expected === 'object'
      ? stable(value) === stable(expected)
      : value === expected;
    return this.ok(`${name} = ${fmt(expected)}`, same, `got ${fmt(value)}`);
  }
  /** fn() must throw; returns the error message (or null when it did not throw). */
  throws(name, fn) {
    try { fn(); } catch (e) { this.ok(name, true, e.message); return e.message; }
    this.ok(name, false, 'did not throw');
    return null;
  }
  /** fn() must not throw; returns its value. */
  succeeds(name, fn) {
    try { const v = fn(); this.ok(name, true); return v; } catch (e) { this.ok(name, false, e.message); return undefined; }
  }

  result() { return { metrics: this.metrics, checks: this.checks }; }
}

export function fmt(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2);
  if (v === undefined) return 'undefined';
  return typeof v === 'string' ? v : JSON.stringify(v);
}

/** JSON with object keys sorted (so {a,b} equals {b,a}). */
export function stable(v) {
  return JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((key) => [key, x[key]])) : x));
}

// run.mjs --engine NAME sets this: the two-engine scenarios then run in that engine only
export const ENGINE_ENV = 'ERAFABER_VERIFY_ENGINE';
export const engineOn = (name) => !process.env[ENGINE_ENV] || process.env[ENGINE_ENV] === name;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
