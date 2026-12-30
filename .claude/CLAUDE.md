# Erafaber

Browser strategy game: each player controls a land, and the player's own AI builds and runs it
through MCP. Public repository, MIT. Everything is in English: interface, item names, messages,
comments, tests, docs, commit messages.

## Commands

```bash
npm install
npm start            # Node development host, http://localhost:3000 (PORT, DATA_FILE: see README)
npm test             # fast suites: test/*.test.js, rules and simulation in memory (~10 s)
npm run test:real    # test/real/*.test.js: real relays, the local Worker, the AI helper (~30 s); when relay, cloud or helper code changes
npm run test:all     # npm test && npm run test:chain && npm run test:real
npm run verify       # end-to-end verification suite (scripts/verify/README.md); --only a,b / --no-browser
npm run verify -- --changed   # the same, only the scenarios the uncommitted changes need: before a commit
npm run build:site   # static site into dist/ (--out DIR)
npm run serve:site   # serves dist/ with its _headers, as Workers static assets do (--port N --dir DIR --relay)
node --check FILE    # syntax check of one file
```

## Read before changing things

- `docs/DESIGN.md`: the decisions and their reasons. They are settled; do not reopen them.
- `ROADMAP.md`: the order of the stages. `docs/plan/stageN.md`: the contract of the current stage;
  the `chain-` deliveries have theirs in `blockchain/CONTRACT.md`.
- `docs/plan/features.json`: the deliveries of the current stage, each with `passes`.
- `SPEC.md`, `sim/rules.js`, `sim/config.js`: the contract files (see CONTRIBUTING.md).
- `NOTES.md`: one entry per implementation decision. `BACKLOG.md`: known minor problems.

## Layout

`sim/` the simulation, shared by Node and the browser (no Node imports, no DOM) · `server/` the
Node development host · `client/` the browser client and the in-tab host worker · `helper/`
the stdio MCP helper of the player's AI · `blockchain/` the chain whose validators are AIs,
built apart from the game (its own README; `src/` and `agent/` import nothing from the game, while
`game/` and `test/` read `sim/` to compare with it) · `cloud/` the Cloudflare Worker (site and relay) · `test/`
the fast suites, `test/real/` the real-network ones · `scripts/` the verification suite and the
site build · `dist/` git-ignored build output. Published at `https://erafaber.gmvale.workers.dev`.

## Rules

- The simulation is deterministic: fixed ticks, no wall clock, no `Math.random`, no
  `Math.sin/cos/atan2/hypot/pow` (use `sim/dmath.js`), every sort with a total order. Everything
  that influences a later tick is saved. `npm run verify -- --only determinism` must keep passing.
- Plain JavaScript ES modules, no bundler, no build step for development. No new runtime
  dependency without discussion.
- Never copy a number from `sim/rules.js`: import it. A change of data shape updates `SPEC.md`
  in the same change.
- The verification suite finds elements only by `data-testid`. A new control it needs gets one,
  listed in `scripts/verify/README.md`.
- Never weaken a test or a verification scenario to make it pass.
- `passes` in `docs/plan/features.json` becomes true only when the suite covers the delivery
  and passes.
- Never read, print or commit `data/` (world saves hold player secrets) or an identity file
  (`erafaber-identity*.json`, wherever it is). settings.json blocks the file tools on them, not
  scripts or recursive greps: do not point those there either.
- Experiments use their own port (never 3000) and their own `DATA_FILE`; stop what you start
  by PID, never by name or port. Throwaway scripts, data and screenshots go to the session
  scratchpad or the OS temp dir. Playwright uses the browsers already cached; download nothing.
- Publishing is the maintainer's: never run `wrangler deploy`, `wrangler versions upload`,
  `wrangler rollback`, `wrangler delete`, `wrangler secret`, `wrangler pages ...` or any other command
  that creates or changes something in the Cloudflare account (`cloud/README.md`). The project is one
  Cloudflare Worker (site and relay); locally only `npm run cloud:dev` (`wrangler dev --local`).
  Before the maintainer publishes, the full `npm run verify` passes, whatever changed.
- Commit and push only when the maintainer asks; agents and workflow agents never do.
  settings.json makes `git commit` and `git push` prompt.

## How work is done

Small deliveries, each playable, through build → verify → fix, run with the `/delivery`
workflow (rules: `.claude/rules/orchestration.md`; roles: `.claude/agents/`). Its result is a
claim. Before accepting it: run the gate before a commit yourself
(`npm run test:all && npm run verify -- --changed`: only the chain scenarios and `determinism` when
nothing but documents, a `chain-` scenario or the old game changed, every scenario otherwise); read
`git status` and `git diff --stat` (only the files the agents owned changed); check that
`passes` matches what the suite covers. Not accepted if `stopped` is set or `unverified` or
`stillOpen` is not empty. If `minorFiled` is false, append its `minor` problems to `BACKLOG.md`.
