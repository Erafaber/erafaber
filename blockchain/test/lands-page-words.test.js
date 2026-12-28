// The words a player gets when a program refuses his order (game/words.js; blockchain/CONTRACT.md, "Row 12c3"): every `fail` of the nine programs, read from their sources, either has a line in the table, which says
// it without places in 1/10,000, blocks, fuel or names of programs, or cannot reach a player, for a reason that stands here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { said, wordsOf } from '../game/words.js';
import { ERA_FAILS } from './lands-refusals.js';
import { BARE } from './lands-seat.js';

/** What may stand where a program puts something together. */
const FILLS = [['7'], ['the bush', '9 wood', '9 wood'], ['part 3', 'n2.7', 'tree'], ['the sign', 'n2.7', 'tree'], ['the bush', 'n2.7', 'tree', '1', '5'], ['accept', '9 wood'], ['name', '40', '20']];
const filled = (text, with_) => { let i = 0; return text.replace(/\.{3}/g, () => with_[Math.min(i++, with_.length - 1)]); };
const BEFORE = 'looked at before an order is made, in the game\'s own words (lands-beside-refusals.test.js)', MAKING = 'only while a World is made', NOBODY = 'no order of a seat is like that: orders.js makes them', WITHIN = 'only between programs', PUT = 'a line put together of texts that stand here by themselves';
/** [file, the text or how it begins, why no player reads it]. */
const NOT_SAID = [
  ['build', 'call a reading', NOBODY], ['build', 'part ...: a part is [', NOBODY], ['build', 'part ...: the shape is', BEFORE], ['build', 'part ...: the material is', BEFORE], ['build', 'part ...: each size', BEFORE], ['build', 'part ...: it stands outside', BEFORE], ['build', 'part ...: y is', BEFORE], ['build', 'part ...: a colour', BEFORE], ['build', 'part ...: the turn', BEFORE], ['build', '1 to ... parts', BEFORE],
  ['claims', 'the lands of the World are sealed', MAKING], ['claims', 'chain.world begins first', MAKING], ['claims', 'the lands are made by', MAKING], ['claims', 'no such plot, or made', MAKING], ['claims', 'a participant holds one', MAKING], ['claims', 'too many units', MAKING], ['claims', 'a unit has the needs', MAKING], ['claims', 'a unit\'s number', MAKING],
  ['claims', 'a participant asks', NOBODY], ['claims', 'only the message of a claim', WITHIN], ['claims', 'say what to change', NOBODY], ['claims', 'call an entry', NOBODY], ['claims', '...', PUT],
  ['land', 'the rule itself', NOBODY], ['land', 'a land obeys only', NOBODY], ['land', 'only a message', WITHIN], ['land', 'nothing falls there', 'a seat asks its box first and tells its player nothing of it'], ['land', 'too many asks wait', WITHIN], ['land', 'a land has one turn a block', 'the same'], ['land', 'call an entry', NOBODY],
  ['market', 'ask your land to trade', NOBODY], ['market', 'an offer needs', BEFORE], ['market', 'you cannot make an offer to yourself', BEFORE], ['market', 'a gift', BEFORE], ['market', 'at most ... blueprints', BEFORE], ['market', 'the same blueprint twice', BEFORE], ['market', 'there is no such plot', NOBODY], ['market', '...: there is no item', BEFORE], ['market', '...: ... is 1 to', BEFORE], ['market', '...', PUT], ['market', 'an order to trade is', NOBODY], ['market', 'only a land\'s message', NOBODY],
  ['plans', 'save, forget or take', NOBODY], ['plans', 'the rule itself', NOBODY], ['plans', 'a collection obeys', NOBODY], ['plans', 'no blueprint that you bought', 'a seat asks its box first and tells its player nothing of it'], ['plans', 'only chain.claims', WITHIN], ['plans', 'part ...: ...', PUT], ['plans', 'a blueprint needs a name', BEFORE], ['plans', 'a name has at most', BEFORE], ['plans', 'a blueprint needs parts', BEFORE], ['plans', 'a blueprint can have at most', 'a land has no more parts than that'],
  ['terrain', 'no such plot', MAKING], ['terrain', 'call a reading', NOBODY],
  ['wild', 'the ground of nobody', MAKING], ['wild', 'chain.world begins first', MAKING], ['wild', 'no such plot, or made', MAKING], ['wild', 'only a message asks', WITHIN], ['wild', 'the land of that plot has these nodes', WITHIN], ['wild', 'call an entry', NOBODY],
  ['works', 'call a reading', NOBODY], ['works', 'an order to build is', NOBODY], ['works', 'a station is one of', BEFORE], ['works', 'a station is turned by', BEFORE], ['works', 'only a sign takes text', BEFORE], ['works', 'a sign\'s text', 'a longer one is cut, as in the game'], ['works', 'a plant is one of', NOBODY], ['works', 'a plant stands on the land', BEFORE], ['works', 'a unit is one of', BEFORE], ['works', 'a new unit stands', BEFORE], ['works', 'the stockpile stands', BEFORE],
  ['world', 'the World is sealed', MAKING], ['world', 'the World begins with', MAKING], ['world', 'the World is made by', MAKING], ['world', 'the World has begun', MAKING], ['world', 'this World makes itself', MAKING], ['world', 'a turn has at least', WITHIN], ['world', 'no such plot', MAKING], ['world', '1 to 100 units', BEFORE], ['world', 'a point of the World', BEFORE], ['world', 'a plot is 0 to', BEFORE], ['world', 'an order is idle', BEFORE], ['world', 'a target is', BEFORE], ['world', 'the land is past', WITHIN], ['world', 'no such recipe', BEFORE], ['world', 'times is 1', BEFORE], ['world', 'no such weapon', BEFORE], ['world', 'call an entry', NOBODY],
];

test('every refusal of the programs has words for a player, or a reason why none reads it', (t) => {
  assert.ok(ERA_FAILS.length > 200); const used = new Set(), words = new Map(), lost = [];
  for (const e of ERA_FAILS) {
    const got = FILLS.map((f) => said(filled(e.text, f), { from: 4, height: 1 })).find((x) => x !== null), name = e.file.slice(0, -4), row = NOT_SAID.findIndex(([f, text]) => f === name && (text === '...' ? e.text === '...' : e.text.startsWith(text)));
    if (got !== undefined) { words.set(e.text, got); assert.ok(got.length > 5 && !BARE.test(got) && !/\d{5}/.test(got), `${e.file} ${e.line}: ${e.text} -> ${got}`); } else if (row >= 0) used.add(row); else lost.push(`${e.file} ${e.line}: ${e.text}`);
    // and if one comes that no line knows, it says nothing of the inside
    for (const f of FILLS) { const any = wordsOf({ ending: 5, reason: 214, text: filled(e.text, f) }, { height: 1 }); assert.ok(!BARE.test(any), any); }
  }
  assert.deepEqual(lost, []); assert.deepEqual(NOT_SAID.filter((r, i) => !used.has(i)), [], 'a reason that nothing needs'); t.diagnostic(`${ERA_FAILS.length} texts: ${words.size} different ones have words, ${used.size} reasons for the others`);
});
test('a program that faults, runs out of fuel or fails with no words: the player reads what to do, not why', () => {
  for (const r of [{ ending: 1, reason: 7, text: 'index 3 of 2 in land.era' }, { ending: 2, reason: 0, text: '' }, { ending: 3, reason: 0, text: '' }, { ending: 4, reason: 0, text: '' }, { ending: 5, reason: 214, text: 'what is this' }, { ending: 5, reason: 213, text: 'chain.land/x' }]) { const w = wordsOf(r); assert.ok(/try/.test(w) && !BARE.test(w), w); }
});
