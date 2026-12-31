// One key signs all that a player says: orders and blocks, marks, what the relay asks, his words to the others, his join. What is signed as one of them must never pass for another, so each begins with words that no other has.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fillText, putText, thereText } from '../blockchain/relay/wire.js';
import { blockSigText, consentText, drawText, orderSigText } from '../blockchain/src/chain.js';
import { markText } from '../blockchain/src/keepers.js';
import { hereText } from '../blockchain/tab/players.js';
import { joinText, relayMessageBytes } from '../net/auth.js';

const G = 'ab'.repeat(32), K = 'cd'.repeat(32), H = 'ef'.repeat(32), sig = '0'.repeat(128);
const ALL = {
  'a block': blockSigText(H), 'a consent': consentText(G, K, 1), 'a draw': drawText(G, 5), 'a fill': fillText(G, { hash: H, height: 60, number: 1 }), 'a join': joinText('localhost:3000', '1'.repeat(32)), 'a mark': markText(G, 60, H),
  'a message to the others': new TextDecoder().decode(relayMessageBytes({ g: G, h: H, i: 0, land: K, len: 1, m: 1, n: 1, room: H, seq: 1, t: 1, tp: K, v: 1 }, new Uint8Array(1))), 'a put': putText(G, { height: 60 }), 'a word of where he is': hereText(G, K, H, 1), 'being there': thereText(G, H),
  'an order': orderSigText({ call: { args: {}, entry: 'turn', program: 'chain.land' }, seq: 1, sig, signer: K }, G),
};
/** The words before the first thing that the caller chose. */
const headOf = (text) => /^erafaber[ a-z-]*(?::v1\n| v1\n|:)/.exec(text)?.[0] ?? '';

test('what a player\'s key signs begins with words of its own kind: none of them begins as another does, and what follows the words is on a line of its own or after a colon', () => {
  const heads = Object.entries(ALL).map(([what, text]) => [what, headOf(text)]);
  for (const [what, head] of heads) assert.ok(head.length > 'erafaber:'.length, `${what}: ${JSON.stringify(ALL[what].slice(0, 60))}`);
  for (const [a, x] of heads) for (const [b, y] of heads) if (a !== b) assert.ok(!ALL[a].startsWith(y), `${a} begins as ${b}: ${JSON.stringify(x)}`);
  // each is bound to its World, but the join, which is said to a host before any World is known, and a block, whose hash is of a chain already
  for (const [what, text] of Object.entries(ALL)) if (!['a join', 'a block'].includes(what)) assert.ok(text.includes(G), what);
});

test('nothing else is signed: every place that signs is one of these', () => {
  const root = new URL('../', import.meta.url), found = [];
  for (const dir of ['blockchain/src/', 'blockchain/tab/', 'blockchain/relay/', 'blockchain/game/', 'client/', 'net/']) for (const f of fs.readdirSync(new URL(dir, root)).filter((x) => /\.m?js$/.test(x))) {
    for (const m of fs.readFileSync(new URL(dir + f, root), 'utf8').matchAll(/(?<!Math|subtle\(\)|subtle)\.sign\((\w+)/g)) found.push(m[1]);
  }
  // (x: blockchain/tab/shared.js hands on what the relay's client asks to be signed)
  assert.deepEqual([...new Set(found)].sort(), ['blockSigText', 'drawText', 'fillText', 'hereText', 'joinText', 'markText', 'orderSigText', 'putText', 'relayMessageBytes', 'thereText', 'x']);
});
