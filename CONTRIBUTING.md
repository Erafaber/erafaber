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
npm test           # the fast suites: test/*.test.js, rules and simulation in memory (about 10 s)
npm run test:real  # the real-thing suites: test/real/*.test.js, real relays, the local Worker, the helper (about 30 s)
npm run test:all   # npm test && npm run test:chain && npm run test:real
npm run verify     # node scripts/verify/run.mjs : end-to-end verification suite, 4 heavy scenarios at a time (--jobs N)
npm run verify -- --changed   # only the scenarios the uncommitted changes need (scripts/verify/README.md)
```

### Which tests to run

- **While you work**: `npm test`, and the test files of the modules you touch (`node --test test/NAME.test.js`).
- **When you touch the relay, the cloud Worker or the AI helper**: also `npm run test:real` (or the one file:
  `node --test test/real/NAME.test.js`). The files of `test/real/` say at their top which sources they cover:
  `relay.test.js` and `cloud-shared.test.js` sim/relay-proto.js, sim/relay-work.js, client/relay-link.js,
  client/relay-crypto.js, scripts/dev-relay.mjs, cloud/*; `cloud.test.js` cloud/* (worker.js,
  relay-config.js, dev.mjs, wrangler.jsonc, test/) and scripts/build-site.mjs; `helper.test.js` helper/*,
  client/ai-link.js, client/link-crypto.js, server/tool-schemas.js, sim/tools.js.
- **Before every commit**: `npm run test:all && npm run verify -- --changed`. When only documents, a
  `chain-` scenario or the old game (`sim/`, `server/`...) changed it runs the chain scenarios and `determinism`; otherwise every one.
- **Before publishing**: `npm run test:all && npm run verify`, everything, whatever changed.

`npm test` holds the rules in memory: RelayCore, the relay link's checks, budgets and reassembly, the
page's side of the AI link, the World's node and store, on simulated time where time matters (below).
`test/real/` holds what needs the real thing: a WebSocket server and real sockets (close codes,
back-pressure, frame limits, Origin and Host checks), the Worker under `wrangler dev --local` (workerd,
CF-Connecting-IP, Durable Object memory over quiet time), spawned processes (the stdio helper, the dev
relay's command line). Each file of `test/real/` runs its tests one after the other; the files run side
by side (the two cloud files each start a Worker of their own). A new test goes in `test/` unless it
needs one of those; NOTES.md "Tests split: pure and real" says what the pure side does not exercise.

Syntax check for a single file: `node --check sim/world.js`.

Do not commit `node_modules/` or `data/world.json` (both are in `.gitignore`). Point `DATA_FILE`
at a scratch file and use your own `PORT` when you run the server for experiments.

Tests of the World's node run in simulated time (`test/world-sim*.test.js`, harness in `test/lib/`,
NOTES.md "Simulated time for the World node's tests"): real `WorldNode`s and the real relay link on a
virtual clock and an in-memory network of `RelayCore` relays, so a 150 s hold costs a fraction of a
second and every run is the same history. Write a new node test with `simTest(name, async (W) => ...)`;
never wait wall-clock time in one: drive the clock (`W.until`, `W.run(promise)`, `W.advance`). Bounds
are virtual milliseconds; time constants are the product's unless the test is about a shortened one.
Only what needs a real process or a real relay stays on real time (`test/world-runner.test.js`: the
policy's rules and `scripts/world-node.mjs`; `test/real/`). The same clock runs other tests in memory:
the relay link's checks against a lying relay (`test/lib/sim-liar.js`) or a `RelayCore` relay
(`test/lib/sim-net.js`) in `test/relay.test.js`, the page's AI link against fake helpers on in-memory
sockets (`test/lib/mem-ws.js`) in `test/helper.test.js`, World nodes on the page's store in
`test/world-store.test.js`. While a clock is open the global timers are virtual: a bare
`setTimeout` promise never settles unless the clock is driven (`S.run`, `S.until`, `S.sleep`).

`npm test` checks the rules and the simulation directly; `npm run test:real` the relays, the Worker and
the helper for real. `npm run verify` drives a real server and
a real browser. It finds elements only by their `data-testid` attributes and never by visible
text, so the interface can be reworded without breaking it. When you add a control the suite
needs, give it a `data-testid`.

## The build, verify, fix process

Work is cut into small deliveries, each playable, and follows a loop (see the "Development
process" section of `docs/DESIGN.md`):

1. **Build** the change.
2. **Verify** it with the permanent suites (`npm run test:all`, `npm run verify -- --changed`) and three checks in
   parallel: a scenario of the suite that covers the delivery, a play-test in real browsers,
   and a code review.
3. **Fix** serious problems and repeat the verification.
4. Minor problems do not block a delivery: add them to [BACKLOG.md](BACKLOG.md) with the area, the
   problem and a suggested fix.

### Working with Claude Code

The repository shares its Claude Code setup in `.claude/`:

- `.claude/CLAUDE.md`: the project instructions every session loads.
- `.claude/rules/orchestration.md`: how multi-agent work is run here, with the official
  guidance each rule comes from.
- `.claude/agents/`: the roles of the loop (`builder`, `scenario-writer`, `play-tester`,
  `code-reviewer`, `fixer`, `re-checker`), each with its own model and effort.
- `.claude/hooks/`: a guard that refuses the verifier roles' file-tool edits inside the
  repository (not shell commands; see rule 11 for what is confirmed).
- `.claude/workflows/delivery.js`: the loop as a reusable workflow, run as `/delivery`. An
  example, what the result means and how to resume an interrupted run are in
  `.claude/rules/orchestration.md`.
- `.claude/settings.json`: shared permissions and the hook. Personal settings go in
  `.claude/settings.local.json`, which is git-ignored.

Agents never commit or push; a person reads the result of each delivery first.

To run a delivery you need dynamic workflows (on Pro, turn them on in `/config`), a Chromium
for the browser scenarios (`scripts/verify/README.md`), and permission for the agents to edit
files without asking (auto or accept-edits mode), or the run stalls on prompts. An account
without the `fable` model passes `reviewModel: 'opus'`. A delivery costs about $6 to $8 of
tokens at API list prices.

Everything in `.claude/` runs on the machine of whoever starts Claude Code here: hooks are
commands, and the allowed `npm test` and `npm run verify` run whatever `package.json`, `test/`
and `scripts/` contain. Folder trust is keyed on the repository root, so a branch checked out in
a clone you already trust gets all of it without a new prompt. Before running Claude Code or
npm on someone else's branch, read its diff of `.claude/`, `.mcp.json`, `package.json`, `test/`
and `scripts/`.

## The contract files

Three files define how the modules talk to each other. Change them deliberately:

- `SPEC.md`: the design pillars, the data model, the simulation rules, the module APIs, the
  WebSocket protocol, the HTTP routes and the MCP tools.
- `sim/rules.js`: all game numbers and rules as data, plus pure helpers (`partCost`,
  `storageCap`, `eraOf`, item-bag helpers). Other modules import numbers from here instead of copying them.
- `sim/config.js`: world constants (grid, plot size, wild strips, tick rate, player limit) and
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
3. Change the number or rule in `sim/rules.js`, and update `SPEC.md` when the contract changes.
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
- Typed arrays and binary heaps for hot paths (see `sim/nav.js`); avoid per-tick allocations in the simulation.
- Validate all input from the AI or the browser at the boundary (`bagValidate`, zod schemas in `server/mcp.js`). The AI never sends code.
- Never hardcode the project folder path.

Keep each change small and focused. Match the existing file's style rather than reformatting it.

## Documentation

Every number in the docs must match `sim/rules.js` and `sim/config.js`. When you change a
rule, check the production chain and MCP tools sections of `README.md`, and `SPEC.md`.
