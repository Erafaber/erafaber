// A Node worker thread of scenarios/chain-absent.mjs. Given workerData {parts, inputs}: some parts of lib/chain-absent-probe.mjs, the code Chromium's workers run, on
// Node's own blockchain/; posts {ok: true, absent}. Given {plays: [absences' arguments, ...]}: random Worlds in which lands are given up and claimed again, in the box
// (blockchain/test/lands-absent.js, which reads the real game: Node alone); posts {ok: true, plays: [{seed, bad, seen}]}. Or {ok: false, error}.
import { parentPort, workerData } from 'node:worker_threads';
import * as chain from '../../../blockchain/src/chain.js';
import * as crypto from '../../../blockchain/src/crypto.js';
import * as messages from '../../../blockchain/src/messages.js';
import { Node, MemoryStorage } from '../../../blockchain/src/node.js';
import * as lands from '../../../blockchain/game/lands.js';
import * as numbers from '../../../blockchain/game/lands-numbers.js';
import * as programs from '../../../blockchain/test/lands-programs.js';
import { absentProbe } from './chain-absent-probe.mjs';

try {
  if (workerData.plays) {
    const { absences } = await import('../../../blockchain/test/lands-absent.js');
    parentPort.postMessage({ ok: true, plays: workerData.plays.map(([seed, opts]) => { const { bad, seen } = absences(seed, opts); return { seed, bad, seen }; }) });
  } else parentPort.postMessage({ ok: true, absent: await absentProbe({ chain, crypto, messages, Node, MemoryStorage, lands, numbers, programs }, workerData.inputs, workerData.parts) });
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.stack) || e) });
}
