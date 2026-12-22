// A Node worker thread of scenarios/chain-box.mjs: the Node side of its parts 7, 10 and 11, which need nothing of the
// others, through the probes the Chromium workers run, on Node's own blockchain/src and blockchain/test. One after the
// other: judge (lib/chain-judge-probe.mjs) first, then paths and era4 (lib/chain-paths-probe.mjs,
// lib/chain-era4-probe.mjs), which measure prices: by then the suite's short scenarios, started with this one, have
// ended (with the prices first the worst path price measured 5.5 times the ordinary one instead of 3).
// workerData {era3Decimals}; posts {judge, paths, era4}, each {value} or {error}: a part that fails leaves the others'.
import { parentPort, workerData } from 'node:worker_threads';
import * as box from '../../../blockchain/src/box.js';
import * as chain from '../../../blockchain/src/chain.js';
import * as canon from '../../../blockchain/src/canon.js';
import * as crypto from '../../../blockchain/src/crypto.js';
import { Node, MemoryStorage } from '../../../blockchain/src/node.js';
import * as judge from '../../../blockchain/test/judge-scenario.js';
import { gridStore, ordinaryCases, WORST_V3, WORST_V4 } from '../../../blockchain/test/price-cases.js';
import { perUnit, samplesOf } from '../../../blockchain/test/price-measure.js';
import { programFiles } from '../../../blockchain/test/build-vectors.mjs';
import { judgeProbe } from './chain-judge-probe.mjs';
import { pathsProbe, pathPrice } from './chain-paths-probe.mjs';
import { era4Probe } from './chain-era4-probe.mjs';

const answer = async (run) => { try { return { value: await run() }; } catch (e) { return { error: String((e && e.stack) || e) }; } };
const out = { judge: await answer(() => judgeProbe({ Node, chain, canon, crypto, judge })) };
const samples = samplesOf(programFiles());
out.paths = await answer(() => pathsProbe({ box, gridStore, chain, Node, MemoryStorage, crypto, canon, price: { perUnit, ordinaryCases, WORST_V3, samples } }));
out.era4 = await answer(() => era4Probe({ box, chain, Node, MemoryStorage, crypto, canon, era3Decimals: workerData.era3Decimals, price: { pathPrice, perUnit, ordinaryCases, WORST_V4, samples, factor: box.PRICE_FACTOR } }));
parentPort.postMessage(out);
