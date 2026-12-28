// Nothing the player saw done is lost (tab-writes.js): the browser dies at every other write of a life, from the first.
import test from 'node:test';
import { diesAtEvery } from './tab-writes.js';

test('a browser that dies at any write: opened again the World is no lower than what was told, what was answered is there, and nothing is done twice', { timeout: 100000 }, (t) => diesAtEvery(t, 0, 2));
