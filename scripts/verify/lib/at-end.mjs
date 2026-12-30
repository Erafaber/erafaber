// What a scenario leaves to be closed when it has ended, whatever became of it (run.mjs, a scenario's own process).
// A module that starts something for a whole scenario says so here itself, so that the runner loads none of them:
// only a scenario that plays on the old game's server loads that server (live.mjs).
const last = [];

/** fn is awaited once the scenario has ended; what it throws is not heard. */
export const atEnd = (fn) => { last.push(fn); };

export async function runEnd() {
  for (const fn of last.splice(0).reverse()) { try { await fn(); } catch { /* the scenario's result is what matters */ } }
}
