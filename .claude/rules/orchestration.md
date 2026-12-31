---
paths:
  - ".claude/**"
  - "docs/plan/features.json"
---

# Orchestrating agents in this repository

How multi-agent work is run here, and the official guidance each rule comes from. Checked on
2026-12-12 with Claude Code 2.1.346; read the pages again before quoting them. What the session
that launched a workflow must check afterwards is in `.claude/CLAUDE.md` ("How work is done").

## The rules

1. **One delivery at a time, tracked in a file.** `docs/plan/features.json` lists the deliveries
   of the stage with `dependsOn` and `passes`. Take the first one whose dependencies pass.
   (Effective harnesses for long-running agents: a feature list with a `passes` field, one
   feature at a time, marked passing only after careful testing.)
2. **Dependencies are the order of the script.** No task-graph scheduler. A chain per delivery
   (build → verify → fix); a barrier only where a step needs every earlier result.
   (Workflows: "A workflow moves the plan into code"; Building effective agents: the simplest
   solution that works, and its five patterns: chaining, routing, parallelization,
   orchestrator-workers, evaluator-optimizer.)
3. **One owner per file per phase.** Every agent's prompt lists the files it owns. Two agents
   that must write the same file run in sequence, or in separate worktrees
   (`isolation: 'worktree'`). (Agent teams: "Break the work so each teammate owns a different
   set of files"; same-file edits belong in one session or in subagents in sequence.)
4. **Fewer than 10 agents per run**, and deliveries of medium size instead of many tiny tasks.
   Agents that would need constant back-and-forth are one agent; do not split one piece of work
   by type ("one agent writes features, another writes tests") into a telephone game.
   (Workflows: the default size guideline; multi-agent guidance: parallel work buys
   thoroughness, not speed, at 3 to 10 times the tokens, and verification subagents work.)
5. **A deterministic check decides.** `npm run test:all` and `npm run verify -- --changed` are the gate. Verifiers
   are separate agents that do not edit project files and report evidence (the command, the
   output, the screenshot they looked at). (Best practices: give Claude a check that returns
   pass or fail, and ask for evidence.)
6. **Verifiers in parallel, by area, right after the build**: the scenario writer covers the
   delivery in the suite and runs it, the play-tester plays it, the code reviewer reads it. All
   three report problems with a severity and evidence; the only barrier is before the fixer.
7. **The fix loop is bounded and only for serious problems.** With no serious problem there is
   no fixer. Otherwise one fixer, one re-check of what changed. Minor problems go to
   `BACKLOG.md`. If the re-check still finds a serious problem, stop and report instead of
   looping.
8. **One workflow per stage of sign-off.** A workflow cannot ask a question mid-run, so the
   maintainer reads the result of a delivery before the next one starts.
9. **Each role has its own model and effort**, set in `.claude/agents/*.md` for cost, quality
   and speed (Anthropic API list prices per million tokens, input / output, on 2026-12-12):

   | Role | Model | Effort | Why |
   |---|---|---|---|
   | `builder` | opus ($4 / $20) | high | Long agentic coding across many files; xhigh costs about 2.5 times as much for about one point more. |
   | `scenario-writer` | opus ($4 / $20) | medium | Writes the gate that decides the delivery; a lenient or flaky scenario costs more than the extra $0.4. |
   | `play-tester` | sonnet ($2 / $10) | high | Many browser steps in two engines; a skipped step is a false pass. Sonnet at high is about half of Opus per solved task. |
   | `code-reviewer` | fable ($8 / $40) | high | Read-only and bounded; Fable finds more defects than Opus at high, and a missed takeover or save loss costs the most. |
   | `fixer` | opus ($4 / $20) | medium | Targeted changes with the diagnosis and evidence already written. |
   | `re-checker` | opus ($4 / $20) | medium | A narrow second look at what the fixer touched; the main session runs the suites after. |
   | `timekeeper` | opus ($4 / $20) | medium | Reads durations and changes instructions and test tooling; a wrong speed-up costs a false pass, so not a smaller model. |

   One delivery is about 8 agents (two of them timekeeper checkpoints); recent `chain-` deliveries
   took 80 to 150 minutes. Change a role's model or effort in its file.
   The one override is `reviewModel: 'opus'` in the workflow args, for deliveries that do not
   touch the World's programs, identity, saves or the network, or for an account without Fable. Precedence
   (sub-agents page): a model the script passes, then the file's `model`, then
   `CLAUDE_CODE_SUBAGENT_MODEL`, then the session model; `CLAUDE_CODE_EFFORT_LEVEL` beats every
   `effort` field, so unset it before a delivery. There is no general fallback: only an
   `availableModels` allowlist or a configured fallback chain substitutes another model.
10. **The launching session checks the result itself** (the list is in `.claude/CLAUDE.md`).
    An agent's report is a claim. Nothing is committed or pushed by an agent.
11. **Verifiers do not edit project files.** `.claude/settings.json` runs
    `.claude/hooks/no-project-edits.mjs` before every Edit, Write and NotebookEdit; it refuses a
    path inside the repository when the call comes from `play-tester`, `code-reviewer` or
    `re-checker` (the hook input's `agent_type`), and blocks when it cannot run.
    `code-reviewer` and `re-checker` also have those tools removed with `disallowedTools`.
    Checked on 2026-12-12 with probes inside a workflow: a frontmatter hook on a role does NOT
    fire for agents started with `agentType`, which is why the guard lives in the settings; the
    settings hook refused a `play-tester` Write inside the repository, and `code-reviewer` and
    `re-checker` had no Write tool. The role's model and instructions were applied. Neither
    layer sees Bash, so the instruction in each role and the `git status` check after the run
    still matter.
12. **Do not edit a workflow script between a run and its resume** unless you mean to: the
    first changed `agent()` call and every call after it run again. Scripts cannot use
    `Date.now()` or `Math.random()`.
13. **A timekeeper watches the time of every run.** `node scripts/agent-times.mjs` prints, from the
    agents' transcripts, each agent's wall time, its time inside tools, its slowest commands and
    how often the suites were run. The `timekeeper` role runs it at two checkpoints of the delivery
    workflow: after the build, beside the verifiers (it may change only the roles' instructions,
    which the fixer and the re-checker read when they start), and as the last step (it may also
    change the test tooling). It never weakens or removes a check, never touches the game, and
    proves a tooling change with the duration before and after. Its reports come back in `timing`;
    its edits are uncommitted and reviewed like every other.
14. **Not everything is tested every time.** While a delivery is being built, verified and fixed,
    an agent runs the tests and scenarios its change affects (`node --test FILE`,
    `npm run verify -- --only a,b`). During the work an agent whose change touches the relay,
    the cloud Worker or the AI helper also runs the matching file of `test/real/`
    (`node --test test/real/NAME.test.js`; each file names the sources it covers). The full
    `npm run test:all` and `npm run verify -- --changed` are run once, by the launching session,
    before the commit; no agent of the workflow runs them (the launching session's run is the
    gate for `passes`). `--changed` reads the uncommitted files: when they are only documents, `chain-`
    scenarios and `scripts/agent-times.mjs` it runs the chain scenarios and `determinism`, otherwise every scenario
    (about 10 minutes): a change of `blockchain/` runs every one. The full `npm run verify` always runs before the maintainer
    publishes. A chain scenario's name and seconds go in `scripts/verify/lib/chain-scenarios.json`;
    an edit of `run.mjs` or `package.json` makes the gate run everything. What each role runs, and in
    which form, is in its file in `.claude/agents/`. What holds for all of them:
    - Nothing runs again unchanged: a test file, a scenario or a measurement is rerun only after
      an edit to what it covers (docs do not count). The verifiers, the fixer and the re-checker
      reuse the results in the builder's report and its logs and `--out` files.
    - While iterating, a two-engine scenario runs in one engine (`--engine chromium`, about half
      the time); the scenario writer's final run uses both engines, and a fix is checked in the second
      engine only by the launching session's `npm run verify -- --changed`. The play-tester runs one
      `npm run verify` scenario only to confirm something it saw while playing, and no test file the
      builder reported.
    - Several test files go in one `node --test A B` call and several scenarios in one
      `--only a,b,c` call: both run in parallel, with no lower `--test-concurrency` (it leaves cores idle) and
      no `--jobs` (it switches off the runner's limit of busy threads: pages then miss their time bounds, a false failure). Not the chain's tests that measure time or memory
      (`blockchain/test/*price.test.js`, `*memory.test.js`): load beside them makes them
      fail falsely, so they run last, with `--test-concurrency=1` and nothing beside them. Nor the
      `keepers*` files beside the other chain files: their long simulated lives reach their time bounds on
      full cores, so `test:chain` gives them a stage of their own. Nor a `node --test` call
      of the chain's files beside its scenarios: each fills the cores with threads, and together they reach
      their time bounds, so they run one after the other. Other independent commands share one Bash call
      (`A > a.log 2>&1 & B > b.log 2>&1; wait`): separate Bash calls in one message run one after the other.
    - Commands run in the foreground (one Bash call, `timeout: 600000`) with their output in a
      file that is read again, never in the background with a `sleep`, `until` or `pgrep` poll.
    - Measurement scripts (`blockchain/test/engines.mjs`, `blockchain/game/measure-lands.mjs`, `blockchain/test/keepers-measure.mjs`, `blockchain/test/shared-measure.mjs`, `blockchain/test/replay-measure.mjs`, `blockchain/relay/measure.mjs`) are tests too: one engine, with the script's own short form (`--quick`, `--fuel`, `--no-live`, `--cases A`, `--lands 4 --away 10`), on the changed cases while
      tuning, and the full run once after the last change, by the builder (who first reads its own diff
      against the brief, since a later edit repeats the run and the recorded heads), and by the fixer only if
      it changes what they measure. Two measurements never run at the same time, and the verifiers, who work side by side, run none in full: what is timed beside them is false. A World made for a
      measurement is kept in a file and read again (`replay-measure.mjs --from`), not made for each run. A script that runs every test
      file or scenario (a recording, a count) counts as one: it takes the programs as an argument, and after its
      one full pass only those that failed or that an edit reaches run again.
      What is fuel, endings or digests goes on threads (`blockchain/test/job-pool.mjs`); what is timed never does.
    - New or changed test files run first, several in one call, under `timeout 180` and `--test-timeout=120000`,
      so a hang costs 3 minutes and is found in its log, not waited out.
    - Files are changed with Edit or Write, or with a script that fails unless every old text is found
      exactly once (edit and check then share a call); never a plain `sed -i` or Python replace, which
      misses in silence.
    - Tests of logic that depends on time use simulated time (`blockchain/test/{keepers,shelf}-sim.js`); real time
      belongs to the verification scenarios that need a real network, browser or process. Some slow
      tests are CPU, not waits, and stay: the shared 1,000-block run of `chain.test.js` and the day
      of blocks in `agent.test.js`.

## Running a delivery

Pick the first feature in `docs/plan/features.json` whose `passes` is false and whose
`dependsOn` all pass, then run `/delivery` and describe it; Claude passes the description as
`args` (documented in the header of `.claude/workflows/delivery.js`). Example:

```text
/delivery feature: "identity"; owns: "client/identity.js, client/account.js,
client/index.html, client/style.css, client/main.js, SPEC.md, NOTES.md"; brief: "1. Generate a key
pair in the browser on first claim. 2. Export and import buttons with data-testids. 3. A key
warning until the key is exported. 4. SPEC.md updated for the new auth shape."; scenario: "join with
a fresh key, export, clear storage, import, same land"
```

Take the file list and the brief from the delivery's contract (`blockchain/CONTRACT.md`, or a
file of its own). Use
`skipBuild: true` when the code is already in the working tree. For a delivery of another shape
(a design study, a migration), write a new script that follows the rules above.

## If a run is interrupted

1. Open `/workflows`. Paused or waiting for a usage limit: press `p` or wait.
2. Stopped or failed: in the same session, ask Claude to relaunch the delivery workflow with the
   same args word for word. Finished agents return their saved result; the first changed or
   failed agent and every one after it run again.
3. After closing the terminal: `claude --resume`, then the same request. A new session starts
   the run over.
4. If the builder stopped mid-edit and you start over, read `git status` first, then add
   `state: "an interrupted builder left partial work in the tree; finish the brief"` to the
   same args.

## Sources

- https://code.claude.com/docs/en/workflows
- https://code.claude.com/docs/en/sub-agents
- https://code.claude.com/docs/en/hooks
- https://code.claude.com/docs/en/permissions
- https://code.claude.com/docs/en/agent-teams
- https://code.claude.com/docs/en/best-practices
- https://platform.claude.com/docs/en/about-claude/pricing
- https://www.anthropic.com/engineering/building-effective-agents
- https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents
- https://claude.com/blog/building-multi-agent-systems-when-and-how-to-use-them
