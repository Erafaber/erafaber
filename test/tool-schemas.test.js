// What the AI helper tells the player's AI comes from the World's own tables: the names, the words and the argument shapes of its tools (helper/tool-schemas.js, helper/mcp.js; blockchain/game/rules.js, tools.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as z from 'zod/v4';
import { TOOL_SCHEMAS, inputSchema } from '../helper/tool-schemas.js';
import * as passed from '../server/tool-schemas.js';
import { INSTRUCTIONS, TOOLS } from '../blockchain/game/tools.js';
import { TOOLS as SHAPES } from '../blockchain/game/rules.js';
import { buildHelperServer } from '../helper/mcp.js';

test('every tool of the World has a schema, and no other has; each takes exactly what the World\'s table says', () => {
  assert.deepEqual(Object.keys(TOOL_SCHEMAS).sort(), TOOLS.map((t) => t.name).sort());
  for (const { name, input } of SHAPES) {
    const { $schema, ...mine } = z.toJSONSchema(inputSchema(name), { io: 'input' });
    assert.deepEqual(mine, input, name);
  }
  assert.throws(() => inputSchema('toString'), /No schema/);
  assert.equal(passed.inputSchema, inputSchema); assert.equal(passed.TOOL_SCHEMAS, TOOL_SCHEMAS);
});

test('the helper offers the World\'s tools in the World\'s words, and tells the AI what is true there', () => {
  const server = buildHelperServer({}), told = server.server._instructions, tools = server._registeredTools;
  assert.ok(told.endsWith(INSTRUCTIONS)); assert.deepEqual(Object.keys(tools), ['pair', ...TOOLS.map((t) => t.name)]);
  for (const t of TOOLS) assert.equal(tools[t.name].description, t.description);
  // (blockchain/game/differences.js: what the old game's words said, and is not so in the World)
  for (const old of [/offline for a minute/, /while nobody with a land has it open/, /Placement is atomic/]) assert.doesNotMatch(told, old);
  for (const now of [/after 120 s without it the land is in truce/, /at most 40 parts of a land in a block/, /within 20 s/]) assert.match(told, now);
});
