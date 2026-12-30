// The lists of scripts/verify/moved/ by themselves (blockchain/CONTRACT.md, "Row 12c6c"): every check that the scenarios
// made on the old game has one place on the new World, or a reason. That the places are made and pass is asked of a run
// (scripts/verify/moved.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { DIFFERENCES } from '../blockchain/game/differences.js';
import { bare, faultsIn, oldChecks, unmet } from '../scripts/verify/moved.mjs';

const known = DIFFERENCES.map((d) => d.id), scenarios = fs.readdirSync(new URL('../scripts/verify/scenarios/', import.meta.url)).map((f) => f.replace(/\.mjs$/, ''));

test('the names of the old checks are those written down before anything was moved', () => {
  const old = oldChecks(), names = Object.entries(old).flatMap(([n, o]) => o.checks.map((c) => `${n}: ${c}`));
  assert.equal(names.length, 832);
  assert.equal(crypto.createHash('sha256').update(names.join('\n')).digest('hex'), 'a8ce4d264f11befe519ef2198ec7e32c7da2b987348b4760c1f522607643d6c4');
  for (const [n, o] of Object.entries(old)) assert.equal(new Set(o.checks).size, o.checks.length, n);
});

for (const name of Object.keys(oldChecks())) test(`${name}: every old check has one place, or a reason`, () => { assert.deepEqual(faultsIn(name, { known, scenarios }), []); });

test('a place counts only when its check was made and passed, whatever the engine', () => {
  assert.equal(bare('chromium: the page opens'), 'the page opens');
  assert.equal(bare('[firefox] the page opens'), 'the page opens');
  const every = Object.fromEntries(scenarios.map((n) => [n, []]));
  assert.ok(Object.keys(oldChecks()).some((n) => unmet(n, every).length > 0), 'nothing was made: places are missing');
});
