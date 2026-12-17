// Variants of game.era made from its text (the file itself is never changed), for the study's Era version 4:
//   withDoubles(text)  the game's doubles by the box: dcmp, dadd and dsub are the built-ins fcmp, fadd and fsub
//   withFuel(text)     the tighter count: where the tick asks "does my count, the writing back and this item fit
//                      my share?" it asks instead "do the writing back and this item fit the fuel I have left?"
// Each replacement must find its text exactly once (or the stated number of times): a change of game.era that moves
// it stops the study with an error rather than measuring something else.
const once = (s, a, b, times = 1) => {
  const n = s.split(a).length - 1;
  if (n !== times) throw new Error(`variants: expected ${times} of "${a.slice(0, 50)}", found ${n}`);
  return s.split(a).join(b);
};
const cut = (s, from, to) => {
  const i = s.indexOf(from), j = s.indexOf(to, i);
  if (i < 0 || j < 0) throw new Error('variants: cannot cut from "' + from + '" to "' + to + '"');
  return s.slice(0, i) + s.slice(j);
};
export function withDoubles(text) {
  let s = cut(text, 'fn dcmp(a, b) {', 'fn dmin(a, b)');
  s = cut(s, '// a + b, rounded as IEEE 754 rounds it', '// ---------------------------------------------------------------- the world in a run');
  return s.replace(/\bdcmp\(/g, 'fcmp(').replace(/\bdsub\(w, /g, 'fsub(').replace(/\bdadd\(w, /g, 'fadd(');
}
export function withFuel(text) {
  let s = text;
  s = once(s, 'let avail = w.sh - w.f - w.res;', 'let avail = fuel() - w.res;');
  s = once(s, 'if w.f + w.res + w.is + pf.stp * w.iss > w.sh {', 'if w.res + w.is + pf.stp * w.iss > fuel() {');
  // the tick's own fixed work (own) is held with the writing back until the tick ends: it is not all spent yet
  s = once(s, 'if w.f + w.res + own > w.sh { return false; }\n  w.f = w.f + own;\n  let f0 = w.f;', 'if w.res + own > fuel() { return false; }\n  w.f = w.f + own;\n  w.res = w.res + own;\n  let f0 = fuel();');
  s = once(s, '    paths(w, left);\n    f0 = w.f;', '    paths(w, left);\n    f0 = fuel();');
  s = once(s, 'if w.f + w.res + unitMax(w, u2) > w.sh { return false; }', 'if w.res + unitMax(w, u2) > fuel() { return false; }');
  s = once(s, '  if whole { w.wk = w.f - f0 + own; }', '  w.res = w.res - own;\n  if whole { w.wk = f0 - fuel() + own; }');
  return s;
}
