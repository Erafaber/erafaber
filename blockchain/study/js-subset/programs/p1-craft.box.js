// P1 craft. input: { stock: {item: count}, recipe: { in: {item: count}, out: {item: count} }, times, cap }
// Returns { ok: true, stock } with the new stock, or { ok: false, reason, ... } and changes nothing.
function main(input) {
  const stock = input.stock;
  const recipe = input.recipe;
  const times = input.times;
  if (type(times) !== "int" || times < 1) {
    return { ok: false, reason: "times must be a whole number of 1 or more" };
  }
  // every input must be in stock, times over
  const missing = {};
  let short = false;
  for (const item of keys(recipe.in)) {
    const need = recipe.in[item] * times;
    const have = has(stock, item) ? stock[item] : 0;
    if (have < need) {
      missing[item] = need - have;
      short = true;
    }
  }
  if (short) {
    return { ok: false, reason: "missing", missing: missing };
  }
  // take the inputs, add the outputs, on a copy
  const next = { ...stock };
  for (const item of keys(recipe.in)) {
    next[item] = next[item] - recipe.in[item] * times;
  }
  for (const item of keys(recipe.out)) {
    const had = has(next, item) ? next[item] : 0;
    next[item] = had + recipe.out[item] * times;
  }
  // the result must fit under the cap (the sum of the stock)
  let total = 0;
  for (const item of keys(next)) {
    total += next[item];
  }
  if (total > input.cap) {
    return { ok: false, reason: "over cap", over: total - input.cap };
  }
  return { ok: true, stock: next };
}
