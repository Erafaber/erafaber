// A Node worker thread of scenarios/chain-game.mjs: the recorded situations by region (lib/chain-regions-probe.mjs, the
// code the Chromium worker runs) on Node's own blockchain/game and blockchain/src, beside the scenario's other Node
// parts (they take about a minute together; this one about 30 s). Given workerData {cases}; posts the probe's answer, or
// {error}.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parentPort, workerData } from 'node:worker_threads';
import { GameWorld, GameReader, digestOfPairs, frameOf, regionOf } from '../../../blockchain/game/load.js';
import { sha256 } from '../../../blockchain/src/sha256.js';
import { regionsProbe } from './chain-regions-probe.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
try {
  const game = fs.readFileSync(path.join(HERE, '..', '..', '..', 'blockchain', 'game', 'game.era'), 'utf8');
  parentPort.postMessage({ regions: regionsProbe({ GameWorld, GameReader, digestOfPairs, frameOf, regionOf, sha256, game, cases: workerData.cases }) });
} catch (e) {
  parentPort.postMessage({ error: String((e && e.stack) || e) });
}
