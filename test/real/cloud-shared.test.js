// REAL tests: the relay protocol tests of test/real/relay.test.js, body for body, against the cloud
// relay (test/real/: not in `npm test`; `npm run test:real`, CONTRIBUTING.md "Which tests to run").
// Run them when you change cloud/* or anything the relay tests cover (sim/relay-proto.js,
// sim/relay-work.js, client/relay-link.js, client/relay-crypto.js, scripts/dev-relay.mjs), and before
// every commit.
//
// The Worker runs on this machine with `wrangler dev --local` (cloud/dev.mjs; test/lib/cloud-dev.js:
// one Worker for this file, in parallel with test/real/cloud.test.js's). Each test of
// test/real/relay.test.js starts a relay (relay() or startDevRelay()); here each runs in a child
// `node --test` with ERAFABER_RELAY_TEST=cloud, which makes that file take its relays from
// cloud/test/relay-fixture.mjs (test relays of the Worker, the same startDevRelay shape) instead of
// scripts/dev-relay.mjs: the two relays must behave the same. Every test of that file is shared; an
// exclusion would be listed in NOT_SHARED with its reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cloudWorker } from '../lib/cloud-dev.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BITS = 12;
const W = cloudWorker({ bits: BITS });

// ---------- the protocol tests of test/real/relay.test.js, against the Worker ----------

const RELAY_TEST = path.join(ROOT, 'test/real/relay.test.js');
/** The tests of relay.test.js whose body starts a relay (relay() or startDevRelay()): those run against the cloud relay too. */
function sharedTests() {
  const src = fs.readFileSync(RELAY_TEST, 'utf8');
  const starts = [...src.matchAll(/^test\('((?:[^'\\]|\\.)*)'/gm)];
  return starts.map((m, i) => ({ name: m[1].replace(/\\'/g, "'"), body: src.slice(m.index, i + 1 < starts.length ? starts[i + 1].index : src.length) }))
    .filter((t) => /\b(relay|startDevRelay)\(/.test(t.body.split('\n').slice(1).join('\n')))
    .map((t) => t.name);
}
/**
 * Shared tests NOT run against the cloud relay, each with the reason. Keep this list short and
 * every entry explained: each is reported to the owner of test/real/relay.test.js to fix there.
 */
const NOT_SHARED = new Map([
  // none: the one there was ('open room: a newcomer that joins AFTER a burst of valid stamps ...', whose
  // timing was borderline on any relay) asserts the link's shared cap for strangers, a rule of the link
  // alone: it runs in memory on simulated time in test/relay.test.js; the relay's part of it is
  // test/real/cloud.test.js 'a newcomer's claim right after a burst ...'
]);
const SHARED = sharedTests().filter((n) => !NOT_SHARED.has(n));
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('shared protocol tests: the tests of relay.test.js that start a dev relay run against the cloud relay; the one left out says why', () => {
  assert.ok(SHARED.length >= 15, `found ${SHARED.length}`);
  const all = sharedTests();
  for (const name of NOT_SHARED.keys()) assert.ok(all.includes(name), `a stale exclusion: ${name}`);
  assert.equal(NOT_SHARED.size, 0, 'every test of the real relay file runs against the cloud relay too');
  for (const must of ['dev relay: ephemeral events only, signatures checked, OK for every EVENT, EOSE at once, authors and tag filters, NIP-11',
    'dev relay: open-room events are charged per source address (its connections share it); with a genesis the relay checks the work itself',
    'reconnect after the relay restarts; a relay that drops its clients']) assert.ok(SHARED.includes(must), must);
});

for (const name of SHARED) {
  test(`shared with the dev relay: ${name}`, async () => {
    // ERAFABER_RELAY_TEST=cloud: the relay file takes its relays from cloud/test/relay-fixture.mjs (and
    // its relay() checks that the Worker's test relays answered)
    const env = { ...process.env, ERAFABER_RELAY_TEST: 'cloud', ERAFABER_CLOUD_URL: W.url };
    delete env.NODE_TEST_CONTEXT;   // a test run of its own, reporting to us, not to this file's runner
    const child = spawn(process.execPath, ['--test', '--test-timeout=100000', '--test-reporter=spec',
      '--test-name-pattern', `^${escapeRe(name)}$`, RELAY_TEST], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const code = await new Promise((res) => child.once('exit', res));
    const pass = Number(/ℹ pass (\d+)/.exec(out)?.[1]);
    const fail = Number(/ℹ fail (\d+)/.exec(out)?.[1]);
    assert.ok(code === 0 && pass === 1 && fail === 0, `against the cloud relay: exit ${code}, pass ${pass}, fail ${fail}\n${out.slice(-3000)}`);
  });
}

