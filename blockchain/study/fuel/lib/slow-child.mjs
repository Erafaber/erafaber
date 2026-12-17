// A child of 3-slow.mjs: the short price test in this Node process (started with the V8 flags under test), its result
// as one line of JSON on stdout. The request comes as a file named in argv[2].
import fs from 'node:fs';
import { slowRun } from './bench.js';
const req = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const r = await slowRun(req);
process.stdout.write(JSON.stringify(r) + '\n');
