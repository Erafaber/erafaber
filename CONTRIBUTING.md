# Contributing to Erafaber

Thanks for helping. Everything in this repository is in English:
the game interface, item and station names, messages, comments, tests and docs.

Before you start, read [docs/DESIGN.md](docs/DESIGN.md) (decisions and reasons) and
[ROADMAP.md](ROADMAP.md) (the order of work).

## Running, testing and verifying

```bash
npm install
npm start            # a World of your own at http://127.0.0.1:3000 (PORT, DATA_DIR: see README.md)
npm test             # test/*.test.js, in memory
npm run test:chain   # blockchain/test/*.test.js: minutes, on every core
npm run test:real    # test/real/*.test.js: real sockets, the local Worker, the helper as a process
npm run test:all     # the three, one after the other
npm run verify       # the game played in a real browser (scripts/verify/README.md)
npm run verify -- --changed   # only the scenarios that the uncommitted changes need
```

For experiments use your own `PORT` and your own `DATA_DIR`, a folder outside the repository. Never commit `data/`, `node_modules/` or
an identity file: `data/` and identity files hold keys.

### Which tests to run

**While you work**, the test files of what you touch, by name (`node --test test/NAME.test.js`), and one scenario
(`npm run verify -- --only NAME --engine chromium`):

| You change | Run |
|---|---|
| `blockchain/src/` | the test files of the module in `blockchain/test/` (`blockchain/README.md`, "Tests"); before you finish, `npm run test:chain` |
| `blockchain/game/` | `blockchain/test/lands-*.test.js` of the rule (`blockchain/game/README.md` lists them); scenarios `chain-lands`, `chain-page` |
| `blockchain/tab/` | `blockchain/test/tab*.test.js`, `blockchain/test/shared*.test.js`; scenarios `chain-tab`, `chain-world` |
| `blockchain/relay/` | `blockchain/test/shelf*.test.js`; `test/real/chain-shelf.test.js`, `test/real/chain-world.test.js` |
| `net/`, the relay link | `test/auth.test.js`, `test/relay.test.js`, and `npm run test:real` |
| `cloud/` | `test/cloud-config.test.js`, and `npm run test:real` |
| `helper/`, the page's side of the link | `test/helper.test.js`, `test/ai-link.test.js`, `test/tool-schemas.test.js`, `test/real/helper.test.js` |
| `client/` | the scenarios that use the screen (`scripts/verify/README.md`) |
| the site build, `npm start` | `test/site-world.test.js`, `test/real/dev-host.test.js`; scenario `chain-site` |
| documents | `npm test`: a test looks for the files and headings that they name |

**Before every commit**: `npm run test:all && npm run verify -- --changed`. When only documents or a `chain-` scenario changed, it plays the
chain's scenarios and `determinism`; otherwise every one. **Before publishing**: `npm run test:all && npm run verify`, everything, whatever changed.

### Writing a test

- **Pure or real.** A test goes in `test/` or `blockchain/test/` and runs in memory. `test/real/` is for what needs the real thing: sockets, the
  Worker on Cloudflare's local engine, processes.
- **Time is simulated.** Whoever needs a clock is given one: the World in a tab, the keepers and the shelf run whole on a virtual clock and an
  in-memory network (`blockchain/test/tab-lib.js`, `shared-lib.js`, `keepers-sim.js`, `shelf-sim.js`), and so do the relay link and the AI link (`test/lib/sim-clock.js`,
  `sim-net.js`, `mem-ws.js`). Never wait real time for a rule.
- **Compared with a recording.** The rules were built beside an earlier simulation, and what that one answered is recorded in
  `blockchain/test/recorded/` (`blockchain/README.md`, "The recordings"). The recordings are never made again. A new rule needs none.
- **A scenario** finds elements only by `data-testid`, never by visible text, so the interface can be reworded. A new control that the suite needs
  gets one, listed in `scripts/verify/README.md`.
- Never weaken a test to make it pass.

Syntax check of one file: `node --check FILE`.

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

Change these deliberately. Everything else follows them:

- `SPEC.md`: the shapes and messages between the modules.
- `blockchain/game/rules.js`: the numbers of the game, its names and texts, and the tools of the player's AI, as data.
- the programs, `blockchain/game/*.era`: the rules themselves (`blockchain/game/README.md` explains them, `blockchain/LANGUAGE.md` their language).

A change of a shape (a field, a message, a signature) changes `SPEC.md` in the same change. A number is never copied out of
`rules.js`: import it. (The tables of `README.md` are the one place where numbers are written out; keep them in step.) If you find
a mistake in one of these files, say so in the pull request instead of working around it.

## Changing a rule of the World

**The programs are the World.** The genesis of a World is a hash over the text of its programs, its numbers and its seed. Any edit of a program
gives another genesis, and so another World: one number, one word, one character of a comment. The site is built for the World that
`cloud/world.json` names, and the build stops when the programs in this folder do not give that genesis.

**While no World is published**, a rule changes here:

1. Say what happens now, what should happen and why, in an issue or a pull request, in terms of the pillars (`SPEC.md`) and
   `docs/DESIGN.md`. Levels, XP, artificial unlocks and blocks are not accepted.
2. Change the number or text in `rules.js`, then run `node blockchain/game/numbers.mjs`. It writes `numbers.json`, `lands-numbers.js` and
   `game-rules.js`, which are never edited by hand (`--check` tells whether they are in step). A rule that is more than a number is changed in its program.
3. Run the tests of that rule. Where one compares with a recording, the comparison ends where your change is: the test names the change, and
   `blockchain/game/differences.js` says it for players when they would notice.
4. The recorded heads of the lands move with any text of a program. Compare the end of the scenario with the one before and record it again only as the
   top of `blockchain/test/lands-record.mjs` says. A head that moves when no program or number changed is a fault.
5. Measure what a block costs when the change adds work: `npm run chain:measure-lands` (`-- --quick` first).
6. Write the decision in `NOTES.md`, correct `blockchain/game/README.md` and the tables of `README.md`, and play a short session.

**Once a World is published**, its programs belong to those who play in it, and this folder cannot change them. A new version of a rule is proposed on the chain and
comes into force by the vote of all its active participants (`blockchain/README.md`; `blockchain/CHAIN.md`, "IMPROVING WHAT EXISTS"). The files that the
published World was founded with stay as they are here, or its site can no longer be built.

## Code style

- Plain JavaScript ES modules (`"type": "module"`). No build step and no bundler. Do not add runtime dependencies without discussion.
- Node built-ins imported with the `node:` prefix (`import { EventEmitter } from 'node:events';`).
- Two-space indentation, single quotes, semicolons, trailing commas in multi-line literals.
- Named exports for classes and helpers.
- Errors are `Error` objects with a clear English message. Messages shown to players, messages
  returned to the AI, UI labels, comments and test names are all in English.
- Comments are short and say why, not what.
- What every node must compute alike (`blockchain/src/` and the programs) reads no wall clock and no `Math.random`, uses no `Math.sin`, `cos`, `atan2`, `hypot`
  or `pow`, and sorts with a total order.
- Validate all input at the boundary: from the AI (`helper/tool-schemas.js`, `blockchain/game/orders.js`), from other players, from files.
- Never hardcode the project folder path.

Keep each change small and focused. Match the existing file's style rather than reformatting it.

## Documentation

Documents say what is, in short sentences. When you change a rule, check the production chain and the tools in `README.md`, and
`blockchain/game/README.md`; when you change a shape, `SPEC.md`. A decision goes into `NOTES.md`, a known minor problem into `BACKLOG.md`. No document names a
file, a command or a heading that is not there.
