# Contributing to Mundo IA

Thanks for helping. "Mundo IA" is a working title: keep the name in the one constant each module
defines, so a rename touches few places.

## Running and testing

```bash
npm install
npm start          # http://localhost:3000 (PORT, DATA_FILE and the limits: see README)
npm run dev        # same, restarted on every change
npm test           # node --test test/
```

Syntax check for a single file: `node --check server/world.js`.

Do not commit `node_modules/` or `data/world.json` (both are in `.gitignore`). Point `DATA_FILE`
at a scratch file when you run the server for experiments.

Note: the suites in `test/` were written for version 1 and are being replaced during the rebuild,
so some of them fail until the v2 modules are in place.

## The contract files

Three files define how the modules talk to each other. Change them deliberately:

- `SPEC.md`: the design pillars, the data model, the simulation rules, the module APIs, the
  WebSocket protocol, the HTTP routes and the MCP tools.
- `server/rules.js`: all game numbers and rules as data, plus pure helpers (`partCost`,
  `storageCap`, `eraOf`, item-bag helpers). Other modules import numbers from here instead of copying them.
- `server/config.js`: world constants (grid, plot size, wild strips, tick rate, player limit) and
  the plot geometry helpers.

Rules for these files:

- Numbers can change freely. Changing a shape of data (a key name, a field, a function signature)
  affects every module: update `SPEC.md` in the same change and tell the other modules' owners.
- Never copy a number from `rules.js` into code, docs or the AI instructions. Import it.
- If you find a real mistake in one of them, say so in the pull request instead of working around it.

## Proposing a rule change

1. Open an issue (or a pull request) that states the current behaviour, the proposed change and
   the reason, in terms of the design pillars in the README.
2. Check the pillars. A change that adds levels, XP, artificial unlocks, blocks, or lets the AI send
   executable code will not be accepted.
3. Change the number or rule in `server/rules.js`, and update `SPEC.md` when the contract changes.
4. Record the decision in `NOTES.md` under the current version heading, one line per decision.
5. Run `npm test` and play a short session to see the effect (craft, build, fight).

## Code style

The code uses:

- Plain JavaScript ES modules (`"type": "module"`). No build step and no bundler. Do not add runtime dependencies without discussion.
- Node built-ins imported with the `node:` prefix (`import { EventEmitter } from 'node:events';`).
- Two-space indentation, single quotes, semicolons, trailing commas in multi-line literals.
- Named exports for classes and helpers. The server entry point starts only when run directly.
- Errors are `Error` objects with a clear English message. Messages returned to the AI are in English;
  messages shown to players are in Portuguese, and so are all UI labels.
- Comments and documentation are in English. Keep comments short and say why, not what.
- Typed arrays and binary heaps for hot paths (see `server/nav.js`); avoid per-tick allocations in the simulation.
- Validate all input from the AI or the browser at the boundary (`bagValidate`, zod schemas in `server/mcp.js`). The AI never sends code.

Keep each change small and focused. Match the existing file's style rather than reformatting it.

## Documentation

`README.md` and `CONTRIBUTING.md` are in English. Every number in the docs must match `server/rules.js`
and `server/config.js`. When you change a rule, check the production chain and the MCP tools sections
of the README.
