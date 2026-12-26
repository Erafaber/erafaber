// The notices of lands beside the game's (lands-notices.test.js): the recorded situation of work that is the longest.
import { test } from 'node:test';
import { PARTS, recorded } from './lands-notices.js';

for (const name of PARTS[1]) test(`the recorded situation ${name}: every notice of the game, with its text and its pauses`, { timeout: 100000 }, (t) => recorded(name, t));
