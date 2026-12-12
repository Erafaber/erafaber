# Contributing to Erafaber

Thanks for helping. Everything in this repository is in English:
the game interface, item and station names, messages, comments, tests and docs.

Before you start, read [docs/DESIGN.md](docs/DESIGN.md) (decisions and reasons) and
[ROADMAP.md](ROADMAP.md) (the order of work).

## Running, testing and verifying

```bash
npm install
npm start          # http://localhost:3000 (PORT, DATA_FILE and the limits: see README)
npm run dev        # same, restarted on every change
npm test           # node --test test/ : unit and integration suites
npm run verify     # node scripts/verify/run.mjs : end-to-end verification suite
```

Syntax check for a single file: `node --check server/world.js`.

Do not commit `node_modules/` or `data/world.json` (both are in `.gitignore`). Point `DATA_FILE`
at a scratch file and use your own `PORT` when you run the server for experiments.

`npm test` checks the rules and the simulation directly. `npm run verify` drives a real server and
a real browser. It finds elements only by their `data-testid` attributes and never by visible
text, so the interface can be reworded without breaking it. When you add a control the suite
needs, give it a `data-testid`.

## The build, verify, fix process

Work is cut into small deliveries, each playable, and follows a loop (see the "Development
process" section of `docs/DESIGN.md`):

1. **Build** the change.
2. **Verify** it with the permanent suites (`npm test`, `npm run verify`), by area: rules and
   simulation, network and MCP, browser and visuals, code review.
3. **Fix** serious problems and repeat the verification.
4. Minor problems do not block a delivery: add them to [BACKLOG.md](BACKLOG.md) with the area, the
   problem and a suggested fix.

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
  affects every module: update `SPEC.md` in the same change.
- Never copy a number from `rules.js` into code, docs or the AI instructions. Import it. (The
  README tables are the one place numbers are written out; keep them in step.)
- If you find a real mistake in one of them, say so in the pull request instead of working around it.

## Proposing a rule change

1. Open an issue (or a pull request) that states the current behaviour, the proposed change and
   the reason, in terms of the design pillars in the README and `docs/DESIGN.md`.
2. Check the pillars. A change that adds levels, XP, artificial unlocks, blocks, or lets the AI send
   executable code will not be accepted.
3. Change the number or rule in `server/rules.js`, and update `SPEC.md` when the contract changes.
4. Record the decision in `NOTES.md`, one line per decision.
5. Run `npm test` and `npm run verify`, and play a short session to see the effect (craft, build, fight).

## Code style

- Plain JavaScript ES modules (`"type": "module"`). No build step and no bundler. Do not add runtime dependencies without discussion.
- Node built-ins imported with the `node:` prefix (`import { EventEmitter } from 'node:events';`).
- Two-space indentation, single quotes, semicolons, trailing commas in multi-line literals.
- Named exports for classes and helpers. The server entry point starts only when run directly.
- Errors are `Error` objects with a clear English message. Messages shown to players, messages
  returned to the AI, UI labels, comments and test names are all in English.
- Comments are short and say why, not what.
- Typed arrays and binary heaps for hot paths (see `server/nav.js`); avoid per-tick allocations in the simulation.
- Validate all input from the AI or the browser at the boundary (`bagValidate`, zod schemas in `server/mcp.js`). The AI never sends code.
- Never hardcode the project folder path.

Keep each change small and focused. Match the existing file's style rather than reformatting it.

## Documentation

Every number in the docs must match `server/rules.js` and `server/config.js`. When you change a
rule, check the production chain and MCP tools sections of `README.md`, and `SPEC.md`.
