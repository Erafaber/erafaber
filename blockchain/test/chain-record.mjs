// node blockchain/test/chain-record.mjs [--check]
// Runs the chain's 1,000 blocks (chain-scenario.js) authored by one node in Node and writes their
// head into blockchain/test/chain-head.json, only when the file is not there: a recorded head is
// never rewritten (a change of the chain, of the box or of the scenario that moves it is a new
// version, with a new record). --check writes nothing and fails if the head differs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Node } from '../src/node.js';
import { ed25519 } from '../src/crypto.js';
import { chainHead, BLOCKS } from './chain-scenario.js';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'chain-head.json');
const head = await chainHead(ed25519, Node, BLOCKS);
const record = { blocks: BLOCKS, hash: head.hash, state: head.state, note: 'the head of chain-scenario.js after its 1,000 blocks: the same in Node, Chromium and Firefox' };
if (fs.existsSync(file)) {
  const old = JSON.parse(fs.readFileSync(file, 'utf8'));
  const same = old.blocks === record.blocks && old.hash === record.hash && old.state === record.state;
  console.log(same ? 'the head is the recorded one: ' + head.hash : 'DIFFERENT: recorded ' + old.hash + ' ' + old.state + ', now ' + head.hash + ' ' + head.state);
  if (!same) process.exitCode = 1;
} else if (process.argv.includes('--check')) { console.log('no record (not written: --check)'); process.exitCode = 1; }
else { fs.writeFileSync(file, JSON.stringify(record, null, 1) + '\n'); console.log('recorded ' + head.hash); }
