// Nothing the player saw done is lost (tab-writes.js): the browser dies at every other write of a life, from the second.
import test from 'node:test';
import { diesAtEvery } from './tab-writes.js';

test('a browser that dies at any write, the other half of them', { timeout: 100000 }, (t) => diesAtEvery(t, 1, 2));
