// The notices of lands beside the game's (lands-notices.test.js): the recorded situations of work.
import { test } from 'node:test';
import { PARTS, recorded } from './lands-notices.js';

for (const name of PARTS[0]) test(`the recorded situation ${name}: every notice of the game, with its text and its pauses`, { timeout: 100000 }, (t) => recorded(name, t));
