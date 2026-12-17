// The arithmetic kernel: the functions of game.era that add, subtract and compare the game's doubles as integers
// (rdiv .. dsub, taken from the text of game.era itself, not copied here), driven as the needs' decay drives them: for
// every tick, every unit, every need: subtract the rate, and when the need is at zero fill it again. No store, no
// text: only what an engine does with integers, lists, a record's fields, calls and loops. The same in Node and in a
// browser (the game's text is given).
const DRIVER = `
fn main(input) {
  let P = [1];
  for i in range(0, 52) { push(P, P[i] * 2); }
  let w = {P: P, n: input};
  let full = dnorm(w, 100, 0);
  let rate = dnorm(w, 5, 9);
  let zero = [0, 0];
  let units = [];
  for i in range(0, 240) { push(units, {hp: full, id: i, nd: [dnorm(w, 30 + i % 15, 0), dnorm(w, 33 + i % 12, 0), dnorm(w, 17 + i % 10, 0)]}); }
  let sum = 0;
  for t in range(0, input) {
    for u in units {
      let nd = u.nd;
      for j in range(0, 3) {
        let v = dsub(w, nd[j], rate);
        if dcmp(v, zero) <= 0 { v = dadd(w, v, full); sum = sum + 1; }
        nd[j] = v;
      }
    }
  }
  for u in units { sum = (sum + u.nd[0][0] % 1000003 + u.nd[1][1] + isqrt(u.nd[2][0])) % 1000000007; }
  return sum;
}`;
/** The kernel's source, from the text of game.era. */
export function kernelSource(game) {
  const from = game.indexOf('fn rdiv('), to = game.indexOf('// ----------------------------------------------------------------', from);
  if (from < 0 || to < 0) throw new Error('game.era: the integer functions are not where the kernel expects them');
  return game.slice(from, to) + DRIVER;
}
/** Runs the kernel `turns` ticks on a box, `reps` times: {fuel, result, ns: the smallest time of a unit of fuel, ms}. */
export function kernelRun(box, game, turns, reps = 5, version = 2) {
  const c = box.compile(kernelSource(game), version);
  if (!c.ok) throw new Error('kernel: ' + c.text + ' line ' + c.line);
  let best = Infinity, r = null;
  for (let i = 0; i < reps; i++) { const t0 = performance.now(); r = box.run(c.program, '' + turns, { fuel: 10000000 }); const ms = performance.now() - t0; if (ms < best) best = ms; }
  return { fuel: r.fuel, ending: r.ending, result: r.result, digest: r.digest, ms: best, ns: best * 1e6 / r.fuel };
}
