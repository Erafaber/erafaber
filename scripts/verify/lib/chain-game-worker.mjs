// A browser worker of scenarios/chain-game.mjs, served at /chain-game-worker.mjs: the recorded battle on a chain of two
// nodes (lib/chain-game-probe.mjs, the same code Node runs), the short working day of delivery chain-game-work on a
// chain of two nodes (lib/chain-work-probe.mjs), the quick measurement's cases (blockchain/game/measure-core.js
// measureCase and loadCost, the code `npm run chain:measure` runs) and, since delivery chain-game-regions, every recorded
// situation replayed by region (lib/chain-regions-probe.mjs), on the served /game/ and /src/. Given {battle, setup,
// lands, work, cases, load, regions}; answers {ok: true, battle, work, cases, load, regions} or {ok: false, error}.
import { GameChain } from '/game/chain-game.js';
import { GameWorld, GameReader, digestOfPairs, frameOf, regionOf } from '/game/load.js';
import { measureCase, loadCost } from '/game/measure-core.js';
import { ed25519, hash } from '/src/crypto.js';
import { parseCanon } from '/src/canon.js';
import { sha256 } from '/src/sha256.js';
import { battleProbe, landSeed } from '/chain-game-probe.mjs';
import { workProbe } from '/chain-work-probe.mjs';
import { regionsProbe } from '/chain-regions-probe.mjs';

self.onmessage = async (e) => {
  try {
    const m = e.data;
    const game = await (await fetch('/game/game.era')).text();
    const move = await (await fetch('/game/move.era')).text();
    const battle = await battleProbe({ GameChain, GameReader, parseCanon, ed25519, hash, game, setup: m.setup, battle: m.battle, lands: m.lands });
    const work = await workProbe({ GameChain, GameReader, parseCanon, ed25519, hash, game, setup: m.work.setup, work: m.work.work, lands: m.lands, landSeed });
    const cases = [];
    for (const c of m.cases) cases.push(await measureCase({ ...c, game, move }));
    const load = loadCost({ ...m.load, game });
    const regions = regionsProbe({ GameWorld, GameReader, digestOfPairs, frameOf, regionOf, sha256, game, cases: m.regions });
    self.postMessage({ ok: true, battle, work, cases, load, regions });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
};
