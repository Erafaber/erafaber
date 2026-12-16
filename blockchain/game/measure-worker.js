// The measurement in a browser's worker of its own (measure.mjs): {cases, paths, load} in, the results out, or
// {failed: message}. The game's sources are fetched beside this file.
import { measureCase, pathCosts, loadCost } from './measure-core.js';

self.onmessage = async (e) => {
  try {
    const game = await (await fetch('/game/game.era')).text();
    const move = await (await fetch('/game/move.era')).text();
    const out = { cases: [], paths: null, load: null };
    for (const c of e.data.cases) out.cases.push(await measureCase({ ...c, game, move }));
    if (e.data.paths) out.paths = pathCosts({ ...e.data.paths, game });
    if (e.data.load) out.load = loadCost({ ...e.data.load, game });
    self.postMessage(out);
  } catch (err) {
    self.postMessage({ failed: String(err && err.stack || err) });
  }
};
