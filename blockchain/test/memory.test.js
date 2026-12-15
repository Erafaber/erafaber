// The memory unit bounds bytes: under the chain's memory budget (LIMITS.memory units) a program
// that makes memory as fast as it can, in any of the shapes of memory-child.mjs, grows the process
// by at most BYTES_PER_UNIT bytes per unit of the budget. Each case runs alone in a child process
// and reports its peak resident set; the growth is that peak less the peak of a child that ran a
// program that makes nothing. A case with a budget of its own is held to that budget, and a case
// that writes a result may take RESULT_BYTES more (prices.js); a case's input text, which the
// caller makes, may take INPUT_BYTES a character more (two bytes a character, and the copies
// String.prototype.repeat and + make of it). (The study's prototype grew a process from 53 MB to 218 MB inside
// its default budget of 1,048,576 cells.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LIMITS } from '../src/box.js';
import { RESULT_BYTES } from '../src/prices.js';
import { CASES } from './memory-child.mjs';

/** Bytes of process memory a unit of the budget may cost at most (measured worst: 1.4, NOTES.md). */
const BYTES_PER_UNIT = 2;
const INPUT_BYTES = 8;
const child = fileURLToPath(new URL('./memory-child.mjs', import.meta.url));
const runChild = (name) => new Promise((resolve, reject) => {
  execFile(process.execPath, [child, name], { timeout: 120000 }, (err, stdout, stderr) => {
    if (err) { reject(new Error(name + ': ' + (stderr || err.message))); return; }
    resolve(JSON.parse(stdout.trim().split('\n').pop()));
  });
});

test('the memory unit bounds the bytes of the process under the chain\'s budget', async () => {
  const names = Object.keys(CASES);
  const rows = [];
  for (let i = 0; i < names.length; i += 3) rows.push(...await Promise.all(names.slice(i, i + 3).map(runChild)));
  const base = rows.find((r) => r.name === 'baseline').peakBytes;
  for (const r of rows) {
    if (r.name === 'baseline') continue;
    const c = CASES[r.name];
    assert.equal(r.ending, c.ending || 'out of memory', r.name + (c.ending ? ' ends ' + c.ending : ' must use its whole budget'));
    const budget = c.budget && c.budget.memory !== undefined ? c.budget.memory : LIMITS.memory;
    const bound = BYTES_PER_UNIT * budget + (r.resultLength > 0 || c.ending === 'fault' ? RESULT_BYTES : 0) + (c.input ? INPUT_BYTES * r.inputLength : 0);
    const growth = r.peakBytes - base;
    assert.ok(growth <= bound, `${r.name}: the process grew by ${(growth / 1e6).toFixed(1)} MB, over ${(bound / 1e6).toFixed(1)} MB (${BYTES_PER_UNIT} bytes a unit of ${budget}, result and input on top)`);
  }
});
