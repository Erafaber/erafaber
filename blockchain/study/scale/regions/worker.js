// A browser's worker of its own for the study's measurements (lib.mjs inBrowsers): {cases, idle} in, the results out.
import { regionCase } from './core.js';
import { idleCase } from './idle-core.js';

self.onmessage = async (e) => {
  try {
    const game = await (await fetch('/game/game.era')).text();
    const out = { cases: [], idle: [] };
    for (const c of e.data.cases || []) out.cases.push(regionCase({ ...c, game }));
    for (const c of e.data.idle || []) out.idle.push(idleCase({ ...c, game }));
    self.postMessage(out);
  } catch (err) {
    self.postMessage({ failed: String(err && err.stack || err) });
  }
};
