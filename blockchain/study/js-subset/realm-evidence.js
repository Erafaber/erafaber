// Evidence for the alternative "run real JavaScript in an isolated realm": what a real-JavaScript
// program can observe that differs between engines, or between two runs. Runs in Node and a browser.
export function realmEvidence() {
  const out = {};
  out.shadowRealm = typeof ShadowRealm;
  // 1. how deep recursion goes before the engine stops it, and what it throws
  const deep = () => { let n = 0; const f = () => { n++; f(); }; try { f(); } catch (e) { return { depth: n, error: e.constructor.name }; } };
  out.recursionA = deep();
  out.recursionB = (() => { let n = 0; const f = (a, b, c, d) => { n++; return f(a + 1, b, c, d) + 1; }; try { f(1, 2, 3, 4); } catch (e) { return { depth: n, error: e.constructor.name }; } })();
  // 2. the text of an error a program can catch
  try { null.x; } catch (e) { out.nullMessage = e.message; }
  try { undefinedName; } catch (e) { out.refMessage = e.message; out.stackFirstLine = String(e.stack).split('\n')[0].slice(0, 60); }
  // 3. floating point functions the standard leaves to the implementation
  const fl = [Math.sin(1e22), Math.cos(1e22), Math.tan(1.5707963267948966), Math.pow(1.1, 100.5), Math.exp(100.5), Math.sinh(10.5), Math.cosh(710), Math.atan2(1e-310, 3), Math.log1p(1e-10), Math.cbrt(2), Math.expm1(1e-5), Math.tanh(0.7), Math.asinh(1e-3), Math.acosh(1.0000001), Math.hypot(3e200, 4e200, 1e-200)];
  out.floats = fl.map(String).join(' ');
  // 4. sources of time and chance that exist in every realm and must be removed one by one
  out.ambient = ['Date', 'performance', 'Math', 'crypto', 'setTimeout', 'queueMicrotask', 'WeakRef', 'FinalizationRegistry', 'SharedArrayBuffer', 'Intl', 'Atomics'].filter((k) => typeof globalThis[k] !== 'undefined').join(' ');
  // 5. text that depends on the machine's settings
  out.locale = (1234567.891).toLocaleString() + ' | ' + new Date(0).toString().slice(0, 40);
  // 6. a huge allocation: what happens is the engine's choice. `new Array(2 ** 32 - 1).fill(0)` is
  // NOT run here: in Node 26 it killed the whole process (exit 134, "FATAL ERROR: invalid table
  // size Allocation failed - JavaScript heap out of memory"), which no try/catch can turn into a result.
  try { out.bigString = 'x'.repeat(2 ** 30).length; } catch (e) { out.bigString = e.constructor.name + ': ' + e.message; }
  return out;
}
