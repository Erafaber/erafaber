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
5. **A deterministic check decides.** `npm test`, `npm run test:real` and `npm run verify` are the gate. Verifiers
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
   and speed (Anthropic API list prices per million tokens, input / output, on 2026-12-12;
   on the Anthropic API `opus` is Opus 5.5, `sonnet` Sonnet 5.5, `fable` Fable 5.2):

   | Role | Model | Effort | Why |
   |---|---|---|---|
   | `builder` | opus ($4 / $20) | high | Long agentic coding across many files; xhigh costs about 2.5 times as much for about one point more. |
   | `scenario-writer` | opus ($4 / $20) | medium | Writes the gate that decides the delivery; a lenient or flaky scenario costs more than the extra $0.4. |
   | `play-tester` | sonnet ($2 / $10) | high | Many browser steps in two engines; a skipped step is a false pass. Sonnet at high is about half of Opus per solved task. |
   | `code-reviewer` | fable ($8 / $40) | high | Read-only and bounded; Fable finds more defects than Opus at high, and a missed takeover or save loss costs the most. |
   | `fixer` | opus ($4 / $20) | medium | Targeted changes with the diagnosis and evidence already written. |
   | `re-checker` | opus ($4 / $20) | medium | A narrow second look at what the fixer touched; the main session runs the suites after. |
   | `timekeeper` | opus ($4 / $20) | medium | Reads durations and changes instructions and test tooling; a wrong speed-up costs a false pass, so not a smaller model. |

   One delivery is about 8 agents (two of them timekeeper checkpoints), 0.8M tokens, 45 to 50 minutes and $6 to $8 at list prices
   (estimate from earlier runs, no cache discount). Change a role's model or effort in its file.
   The one override is `reviewModel: 'opus'` in the workflow args, for deliveries that do not
   touch `sim/`, identity, saves or the network, or for an account without Fable. Precedence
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
    (`node --test test/real/NAME.test.js`; each file names the sources it covers). The full `npm test`,
    `npm run test:real` and the full `npm run verify` are run once,
    by the launching session, before the commit; no agent of the workflow runs them (the scenario
    writer runs its own and the affected scenarios, and the launching session's full run is the
    gate for `passes`). Several test files go in one `node --test A B` call (parallel), never a
    shell loop; scenarios run in the foreground (one Bash call, `timeout: 600000`), never in
    the background with a `sleep` or `until grep` poll (a builder lost 235 s that way in
    `pre-publish-fixes`). The builder's scenario run is one engine (`--engine chromium`).
    While iterating, a two-engine scenario runs in one engine (`npm run verify -- --only NAME
    --engine chromium`, about half the time: `ai-world` 145 s instead of 275 s); the scenario
    writer's final run and the re-checker's run use both engines; the final run is one
    `--only a,b,c` call, once (two sequential calls cost 733 s). The play-tester keeps to about
    15 min in tools and does not wait minutes on the AI helper's shared ports. The
    builder's own browser check is one engine on the changed screens; the two-engine play is the
    play-tester's. The builder runs its scenario set once, after its last change, and while
    fixing reruns only the failing scenario; its look script runs once, each phase catching its
    own error (`live-cleanup`: 519 s of scenarios and 302 s of look-script reruns in a 31 min
    build). The scenario writer's final run fits one foreground call: when the affected set
    would be every scenario or over 600 s, it runs the ones it added or changed and leaves the
    rest to the full run (`live-cleanup`: a background all-scenario run polled for 1201 s). The
    fixer puts its scenarios in one `--only a,b` call; the play-tester never loops on `sleep`
    watching ports. Measurement scripts (`blockchain/test/engines.mjs`) are tests too: one
    engine and the changed cases while tuning, the full run once after the last change, never
    the same command twice for noise (`chain-box`: 148 s of repeated `--speed` runs;
    `chain-state`: an 82 s two-engine tuning run before the 141 s final). The full `--speed`
    run is done once per agent that changes the box: the builder runs it, and the fixer runs it
    again only if it fixes something. The play-tester reuses the builder's numbers
    (`chain-state`: three full runs, 141 s + 145 s + 139 s, plus a 113 s one). A builder's time goes
    mostly to thinking, not tools (`chain-state`: 121 of 128 min): open design questions are
    settled from the contract and DESIGN.md, or reported as deviations. Files are changed with
    the Edit tool, not Bash replace scripts (`chain-blocks`: 120 s of `python3` heredoc edits,
    3 s of Edit calls). In `agent-times` the wall of an agent counts from its first own message
    (before `chain-blocks` it counted from the copied-in context: 198 min for agents that had
    just started), a suite counts only when a command segment starts with it, and `#N` gives a
    slow command's place in the agent's calls, to tell a repeat from a rerun after a change.
    The code reviewer's probes start small under `timeout 120` (`chain-blocks`: a 350 s probe
    made the review the verify step's longest agent, 18.8 min). The builder's final
    measurement and its scenario set run in parallel in one Bash call, not in sequence
    (`chain-blocks` rerun: 199 s `engines.mjs --speed --chain-speed`, then 46 s of `chain-box`),
    and no test file is rerun after docs-only edits. The verifiers reuse the builder's
    `--chain-speed` numbers; a full `engines.mjs --speed --chain-speed` (about 200 s) is not
    rerun by the play-tester or the code reviewer. Verifiers do not rerun, before their
    own changes or to confirm, a test file or scenario whose result the builder reported
    (`chain-blocks` verify: the scenario writer's 44 s baseline `chain-box`, the play-tester's
    67 s `chain.test.js` and 33 s `engines.mjs --chain-only`). `blockchain/test/chain.test.js`
    spends 21 of its 31 s on the shared 1,000-block run that four other tests need; it is CPU,
    not a wait, and splitting the file would only repeat that run. A test run's output goes to
    a file that is read again, never a rerun only to filter it differently (`chain-blocks`
    rerun: the same 31 s run twice in a row, #125 and #126). Edits to one file go in a few larger
    Edit calls (the same build: 5.5 min in 146 calls, many 7 to 39 s each). The play-tester
    runs no `npm run verify` scenario and no test file the builder reported (`chain-blocks`
    verify: a 62 s Firefox `chain-box` the scenario writer's two-engine run already covered, and
    the 33 s `state chain` run again); the scenario writer edits with the Edit tool too (a 46 s
    `python3` heredoc). The `chain-validators` build kept to these (13 min in tools of 40.6 min,
    no full suite, no repeated test run, its final `engines.mjs` and scenario set in one 182 s
    parallel call); its largest tool cost was 104 Edit calls (7.4 min), so a file's changes are
    decided before its first Edit and docs are edited once, at the end. The verifiers reuse that
    182 s run and the builder's judge, state, chain, price and memory test results. The
    `chain-validators` verifiers did (no repeat of it); its fixer ran its three final checks in
    sequence (`npm run test:chain` 34 s, `engines.mjs` 181 s, `chain-box` 58 s): the fixer's
    final checks go in one parallel Bash call too, with the touched test files only.
    The `chain-agent` build (24 min wall, 7.2 in tools, no full suite) still lost about 2.5 min
    to edit habits (eight edits in a row to a new test file instead of one Write, four README
    edits) and 33 s to a final test run and scenario in sequence. Its verifiers reuse its
    `agent.test.js`/`judge.test.js` run and its 59 s scenario run (`--only chain-bo...`).
    Its verifiers did not all: the scenario writer's final run added the unchanged `chain-box`
    (96 s against about 12 s for `chain-agent` alone) and the reviewer reran `agent.test.js`
    (15 s); its fixer made six Edits in a row to `agent.js` (84 s). 12.5 of `agent.test.js`'s
    15 s is one test authoring a day of blocks (86,400, CPU, not a wait); it is not a reason to
    skip the file, but one run per change is enough.
    The `chain-rules` build (58 min wall, 35 in tools) lost about 18 min to one hang: a
    `node --test` call with `--test-timeout=600000` ran into the 600 s Bash limit (#129), then a
    background rerun was polled with `sleep 10` for 500 s (#133); after the fix the same files
    passed in 19 s. A new or changed test file now runs first alone under `timeout 180` and
    `--test-timeout=120000`, so a hang costs 3 min, and is found in its log, not waited out.
    Its final parallel call (`engines.mjs --no-price` with the scenario set, #159) took 569 s,
    three times `chain-validators`' 182 s; the verifiers reuse it and do not rerun either part.
    Its verifiers stayed small (scenario 4 `--only` runs, 3.5 min; reviewer 3 s in tools; fixer
    1.5 min); the play tester spent 5 min on reruns of one probe whose timeout it had raised.
    `agent-times.mjs` now counts a suite started inside `( ... )`, so a parallel call shows as
    the suite it ran.
    The `chain-faber` build (34.9 min wall, 11.9 in tools, no full suite, four partial
    `node --test` runs of 50 s in all, its final `engines.mjs` with a test run in one 195 s
    parallel call, #167) kept the test rules; 23 min went to thinking and 7.3 min to about 96
    Edit calls (`judge.js` 15, `chain.js` 13, `engines.mjs` 8, `rules.js` 7 for 68 s, `node.js`
    7, `README.md` 7), the same as `chain-validators`: the count of Edit calls per file is the
    cost, not their size. Its verifiers reuse #167 and its `chain`, `judge`, `agent`, `faber`
    and `state` test runs (#90, #116, #141, #160) and run none of them again. That final run
    included the price test though neither `box.js` nor the price files had changed (the price
    test is 30.1 of 33.5 s of `engines.mjs --engines node --no-chain`, measured).
    Its verifiers kept the rules, with no fixer: the scenario writer made 4 `--only` runs
    (3.6 min: `chain-box` without a browser 42 s, then Chromium 59 s, then the final two-engine
    `chain-box,chain-agent` 101 s), the reviewer spent 16 s in tools, and the play tester 43 s.
    `chain-box` now takes 100 s, and `chain-faber` adds only about 4 s of that (Node 0.8 s,
    each browser about 1.6 s). The rest is the parts of earlier deliveries: Node about 36 s
    (judge 12 s, authoring the chain 10 s), then Chromium about 20 s, then Firefox about 38 s
    (judge 17.6 s, vectors 15.5 s), one engine after the other.
    The `chain-review` build (43.6 min wall, 19.4 in tools, no full suite, 5 partial
    `node --test` runs, 5.5 min) lost about 7 min to 108 Edit calls (12.4 min; a new file
    edited 11 times after its Write, five files edited 7 to 11 times), about 2.5 min to
    `agent.test.js` running 220 s under the 180 s bound (#158; a known file is now bounded at
    four times its usual time), and 64 s to its final `engines.mjs --chain-only --no-price`
    (75 s, #186) and `chain-box,chain-agent` scenario (64 s, #188) run one after the other.
    Its verifiers reuse #186, #188 and its test runs (#155, #158, #198) and rerun none of them.
    Its verifiers mostly did: the play tester spent 19 s in tools, the reviewer 6 s (but 9.6 min
    thinking), the fixer 2.1 min (9 partial `node --test` runs, 87 s). The scenario writer made
    8 `--only` runs (5 min: three `chain-box --no-browser` of about 41 s between edits where a
    probe of the failing part would do, Chromium 60 s, the final 96 s), 5.2 min of Edit calls,
    and an 83 s `sed`/`grep` to print one README line (Read with `offset` is instant).
    `agent.test.js` measured again after the run: 16.3 s, 27 of 27 pass, so its 60 s bound fits.
    The `chain-upgrades` build (46.5 min wall, 19.4 in tools, 27.2 thinking, no full suite,
    7 partial `node --test` runs, 73 s) lost about 10.5 min to one final call: #178 started
    `engines.mjs --no-price` in a `( ... & )` subshell beside `verify --only` (scenarios ended
    in 64 s, `engines.mjs` in 96 s, by their logs), yet the call ran 601 s into the Bash limit,
    most likely a `pgrep -f` wait that matched its own command line; #184 then slept 120 s to
    read the logs. The parallel form is now written out exactly in the builder and fixer roles
    (`&`, bare `wait`, no subshell, no `pgrep`, no `sleep`). Edit calls cost 5.6 min. Its
    verifiers reuse #178's logs: `engines.mjs` gave every recorded head in Node, Chromium and
    Firefox, including `upgrades`; `chain-box`, `chain-money` and `chain-agent` failed checks
    whose expected genesis grant the delivery changed (scenario writer's to update), and are
    rerun only after that update, once, in one `--only` call. Its fixer then ran the whole
    `blockchain/test/*.test.js` (206 s, the full `npm run test:chain` the launching session runs
    again) where its touched files and `engines.mjs` were the check; `agent-times.mjs` had
    counted that as a part run, and now reports it as `npm run test:chain (all)` and tags a
    call that hit the Bash limit `[LIMIT]` and one that sleeps or polls `[POLL]`. The scenario
    writer's 7 `--only` runs (2m44s) and the reviewers' 16 min of thinking with 30 s of tools
    cost no repeated check.
    The `chain-game-move` build (47.7 min wall, 6.0 in tools, 41.7 thinking, no full suite,
    2 partial `node --test` runs, 13 s, Edit 52 s) kept every tool rule; its cost was thinking,
    so the builder now writes its whole plan in one message before the first Edit. Its last
    checks, the full `blockchain/game/measure.mjs` (94 s, #85) and `--only chain-box,chain-money
    --engine chromium` (62 s, #106), ran in separate calls. Its verifiers, fixer and re-checker
    reuse #84 (`node --test`, 33 s), #85 and #106 and rerun none of them unchanged; a fixer that
    changes the game move reruns `measure.mjs` once, in one engine unless the fix is engine code.
    Its verifiers did not all: the play tester reran the full `measure.mjs` (95 s) and the
    fixer ran it four times (#71, #83, #104 with two at once; about 8 min where 1.5 would do),
    so the play-tester and fixer roles now name `measure.mjs` beside `engines.mjs`. The fixer
    spent 17.1 of 26.4 min in tools; the scenario writer one final four-scenario run (102 s).
    `agent-times.mjs` now strips any mix of `(`, `time` and `timeout N` before a suite and
    splits at a background `&`, so `time (timeout 590 npm run verify --only ...)` counts.
    The `chain-box-paths` build (47.7 min wall, 16.5 in tools, 31.3 thinking, 5 partial
    `node --test` runs, 25 s) kept the final-call form: #224 ran `engines.mjs` beside its
    `verify --only` scenarios (214 s, one parallel call), then #225 the full `measure.mjs`
    (124 s) alone, which is right (both time the engines; two measurements never run at
    once). Its waste was 132 Edit calls (7.5 min; `paths.js` 15 after its Write, the game
    README 9 in a row, `box.js` 9), about 4 min over a three-a-file budget, and one
    `node --test "blockchain/test/*.test.js"` (38 s, #199), the full chain suite; the builder
    role now counts Edits per file and names that glob as the full suite. Its verifiers,
    fixer and re-checker reuse #199, #224 and #225 and rerun none of them unchanged.
    Its verifiers mostly did, with no fixer: the scenario writer made 3 `--only` runs (3.4 min:
    Chromium `chain-box` 73 s and `chain-game` 9 s while iterating, the final two-engine 120 s),
    the reviewer 19 s in tools; the play tester reran the full `measure.mjs` (128 s, 2.1 min),
    so that ban now opens the play-tester role, in its first rule.
    The `chain-game-work` build (91.2 min wall, 18.1 in tools, 73.1 thinking, no full suite,
    14 partial `node --test` runs, 2.6 min, 2 `verify --only chain-game --engine chromium`,
    31 s) kept the suite rules; its cost was thinking, as in every chain build. Its full
    `measure.mjs` now takes 456 s (#210 node 240 s, #212 browsers 216 s, in sequence, which is
    right: two measurements never run at once), four times `chain-box-paths`' 124 s, and has
    no case filter, so the fixer role no longer says `--engines node` for a quick check:
    `--quick` (1 s) is that. Smaller waste: 65 Edit calls (3.7 min, about 22 over the
    three-a-file budget, about 1.3 min), a whole `game.test.js` rerun after a one-test edit
    (#155, 18 s). `measure.mjs` was edited at #231 after the measurement. Its verifiers, fixer
    and re-checker reuse #186 (`game-long`, …), #197, #209, #210, #212 and #232 and rerun none
    of them unchanged; a repeat of #210/#212 costs 7.6 min.
    Whole run (checkpoint 2): build 91.2 min, fix 24.0 (15.9 in tools), scenario 11.9, play
    11.4, review 7.6, re-check 1.9. The full `measure.mjs` ran three times (25 min): build
    #210/#212 (7.6), play #5 (7.8, a pure repeat, against its role: the play tester now reads
    the builder's `--out` files first) and fix #74 (9.6, justified: the fix touched
    `measure.mjs` and `situations.mjs`). Re-check #6 slept 20 s on a finished log. Next
    delivery: one full measurement by the builder, one by the fixer only if it touches the
    measured code.
    The `chain-era-v4` build (37.4 min wall, 14.6 in tools, 22.8 thinking, no full suite,
    10 partial `node --test` runs, 3.2 min, Edit 4.5 min) kept the suite rules: its final
    full `measure.mjs` ran beside its other final check in one parallel call (#169, 358 s,
    shorter than `chain-game-work`'s 456 s in sequence). Its largest avoidable cost was a
    78 s `vectors.test.js` alone (#178) after #165 (every chain test file but price, 38 s) and
    #169; a test file is rerun only after an edit to what it covers. Its verifiers, fixer and
    re-checker reuse #99 (game tests), #117 (price, 41 s), #165, #169 (`--out` files and logs
    in the scratchpad) and #178 and rerun none of them unchanged; a repeat of #169 costs 6 min.
    Whole run (checkpoint 2): build 37.4 min, fix 28.2 (18.9 in tools), scenario 12.9, review
    12.1, play 3.1, re-check 1.6. The fixer changed `src/prices.js` (the box), so its full
    `measure.mjs` (#50 node 274 s, #51 Chromium 61 s), `engines.mjs` (#62, 144 s) and price
    test (#90, 158 s) were each the one allowed run; the price test also ran twice while tuning
    (#37 70 s, #41 48 s), where one probe of the changed cases would do. The reviewer slept 50 s
    on a background probe (#42). The play tester's `measure.mjs --help` (#11, 120 s) ran a
    measurement because the script ignored unknown flags; it now prints its usage for `--help`
    and exits 2 on an unknown flag (0.2 s, measured). `vectors.test.js` alone takes 3.7 s
    (7 of 7 pass, measured after the run): the build's 78 s (#178) was load, not the file.
    The `chain-game-regions` build (105.1 min wall, 34.9 in tools, 70.1 thinking, 21 partial
    `node --test` runs, 8.1 min) broke two rules: the full chain suite three times (#270 in a
    copy of the old tree 53 s, #271 81 s, #304 76 s; with `npm test` 79 s, about 4.8 min) and
    159 Edit calls (14.1 min; `game.era` 103, 7.1 min), about 10 min over a three-a-file
    budget; scratch probes ran in sequence (#236, #240, about 1.5 min). Its verifiers, fixer
    and re-checker reuse #304 (every chain test file), #356 (`chain-game`, Chromium, 121 s) and
    #360 (`measure-regions.mjs --out regions.json`, 84 s) and rerun none of them unchanged.
    Its fixer (39.9 min wall, 23.6 in tools) spent 9.8 min on one full `measure.mjs --engines
    node` that hit `timeout 590` (#123) and 4.6 min on five whole runs of `game.test.js` (#85 to
    #97, about 55 s each; the file alone is 56 s, 17 of 17 pass, measured after the run, two
    tests 14.8 s and 13.5 s): the fixer role now reruns one test by `--test-name-pattern`. The
    reviewer, play tester and re-checker reran nothing of the reuse list.
    Tests of logic that depends on time use simulated
    time (`test/lib/sim-*.js`); real time belongs to the verification scenarios that need a real
    network, browser or process.

## Running a delivery

Pick the first feature in `docs/plan/features.json` whose `passes` is false and whose
`dependsOn` all pass, then run `/delivery` and describe it; Claude passes the description as
`args` (documented in the header of `.claude/workflows/delivery.js`). Example:

```text
/delivery feature: "identity"; owns: "client/identity.js, client/account.js, client/idb-storage.js,
client/index.html, client/style.css, client/main.js, SPEC.md, NOTES.md"; brief: "1. Generate a key
pair in the browser on first claim. 2. Export and import buttons with data-testids. 3. A key
warning until the key is exported. 4. SPEC.md updated for the new auth shape."; scenario: "join with
a fresh key, export, clear storage, import, same land"
```

Take the file list and the brief from the stage contract (`docs/plan/stageN.md`). Use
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
