// The chain-box scenario's tamper check in Node: a worker thread of its own (so the scenario's own
// host functions are never replaced) imports the box, then replaces host functions and runs every
// vector again. Posts {clean, stated, like, statedInForce, likeInForce}: the fingerprints of
// lib/box-probe.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { run, sha256 } from '../../../blockchain/src/box.js';   // the box is created here, before any tampering
import { VECTOR_FILES, sourceOf, inputOf } from '../../../blockchain/test/vectors.js';
import { calls, fingerprints, tamper, STATED, LIKE, statedInForce, likeInForce } from './box-probe.mjs';

const dir = workerData.vectorsDir;
const files = {};
for (const f of fs.readdirSync(path.join(dir, 'programs')).sort()) files['programs/' + f] = fs.readFileSync(path.join(dir, 'programs', f), 'utf8');
const sets = VECTOR_FILES.map((f) => [f, JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))]);
const list = calls(sets, files, sourceOf, inputOf);

const clean = fingerprints(list, run, sha256);
let restore = tamper(STATED);
const sIn = statedInForce();
const stated = fingerprints(list, run, sha256);
restore();
restore = tamper([...STATED, ...LIKE]);
const lIn = likeInForce();
const like = fingerprints(list, run, sha256);
restore();
parentPort.postMessage({ clean, stated, like, statedInForce: sIn, likeInForce: lIn });
