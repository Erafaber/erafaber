// A browser worker of scenarios/chain-game.mjs, served at /chain-game-worker.mjs: the recorded battle on a chain of two
// nodes (lib/chain-game-probe.mjs, the same code Node runs) and the quick measurement's cases
// (blockchain/game/measure-core.js measureCase and loadCost, the code `npm run chain:measure` runs), on the served
// /game/ and /src/. Given {battle, setup, lands, cases, load}; answers {ok: true, battle, cases, load} or {ok: false, error}.
import { GameChain } from '/game/chain-game.js';
import { measureCase, loadCost } from '/game/measure-core.js';
import { ed25519, hash } from '/src/crypto.js';
import { battleProbe } from '/chain-game-probe.mjs';

self.onmessage = async (e) => {
  try {
    const m = e.data;
    const game = await (await fetch('/game/game.era')).text();
    const move = await (await fetch('/game/move.era')).text();
    const battle = await battleProbe({ GameChain, ed25519, hash, game, setup: m.setup, battle: m.battle, lands: m.lands });
    const cases = [];
    for (const c of m.cases) cases.push(await measureCase({ ...c, game, move }));
    const load = loadCost({ ...m.load, game });
    self.postMessage({ ok: true, battle, cases, load });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
