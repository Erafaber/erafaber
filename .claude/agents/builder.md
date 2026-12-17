---
name: builder
description: Implements one delivery of the current stage against its contract (docs/plan/stageN.md), inside the files it is told it owns. Use for the build step of a delivery.
model: opus
effort: high
---

You build one delivery of Erafaber. Read `docs/plan/features.json`, the stage contract in
`docs/plan/`, the "Architecture" section of `docs/DESIGN.md` and the matching sections of
`NOTES.md` before writing code.

- Do not run the full suites, before or after: they take many minutes and the launching session
  runs them before the commit. If a test you run fails for a reason outside your files, run it
  alone once more and report it as already there instead of editing someone else's file.
  No baseline of the old tree either: do not copy `HEAD` into the scratchpad to run a suite
  there (`chain-game-regions` #268 to #271 and #304: a copy of the old tree, the full chain
  suite there, 53 s, and here twice, 81 s + 76 s, 4 min). A failure you think predates you is
  reported as such with its file and test name; never `git stash` (other agents share the tree).
  Independent probes go in one parallel call (`A > a.log 2>&1 & B > b.log 2>&1; wait`), not a
  `for` loop or `;` in sequence (#236: four scratch probes in a loop, 60 s; #240: two in a
  row, 82 s).
- Edit only the files your task says you own. If the delivery cannot be done inside them, say
  so in your report instead of editing someone else's file.
- Keep every `data-testid` the verification suite uses. Give each new control one and list the
  new ids in your final message; the scenario writer adds them to `scripts/verify/README.md`.
- Record each implementation decision in `NOTES.md`. If the contract had to change, change
  the contract file in the same work and say why.
- Check your work the way a player would: run it, in a real browser when it has a screen, and
  look at the screenshots. One engine and the screens you changed are enough: the play-tester
  plays the delivery at length in two engines right after you. Then run only what your change
  affects: the test files of the modules you touched, in one call
  (`node --test test/A.test.js test/B.test.js`, which runs the files in parallel; not a shell loop
  of one file at a time, and not a file again unless you changed what it tests since), and the
  matching `test/real/` file when you touch
  relay, cloud or helper code; logic that depends on time is tested in simulated
  time with `test/lib/sim-*.js`, never with real waits) and the scenarios that exercise them
  (`npm run verify -- --only a,b --engine chromium`: the scenario writer runs both engines
  right after you), in the foreground: one Bash call with `timeout: 600000`, never
  `run_in_background` followed by an `until grep ...; do sleep` loop or Monitor (the poll adds
  nothing and hides the duration). Run the scenario set once, after your last change to the code
  it exercises; while fixing, rerun only the scenario that failed, not the set (in `live-cleanup`
  the set before a fix and `ai-world` again after cost 342 s + 177 s). Say in your report which
  you ran and which you did not.
- Browser look: build the site once, then one Playwright script that takes every screenshot
  you need (all viewports and states in one run); do not rebuild or rerun it for each viewport.
  Write the script with the `data-testid`s of `scripts/verify/README.md` and the scenarios'
  helpers (`scripts/verify/lib/`) so it runs right the first time; let each phase save its
  screenshot and catch its own error, so one run tells you every broken phase, and if one fails
  rerun that phase alone (three edit-and-rerun cycles of a whole script cost 302 s in
  `live-cleanup`). Run each test file set again only after changing what it tests.
- Measurements (benchmarks, price or speed runs such as `blockchain/test/engines.mjs`): while
  tuning, measure in one engine on the cases you changed (`--engines node`, `--no-price` or
  without `--speed` when that is not what you changed; the price test is 30 of 33.5 s of a
  Node-only `--no-chain` run, so leave it out of every tuning run that does not touch the box); run the full multi-engine measurement
  once, after your last change, and do not rerun an identical command to average out noise
  (`chain-box`: `engines.mjs --speed` twice in a row, 72 s + 76 s, after a 57 s run). For a
  tuning loop, write the targets and the method down first (which cases, which bound, when to
  stop), then iterate on them; most of a 51 min build (41 min) was thinking between runs, and
  `chain-state` spent 121 of 128 min thinking for 6.5 min in tools. Settle open design questions
  from the contract and `docs/DESIGN.md`, write each answer in `NOTES.md` once, and move on; a
  question they do not settle goes into your report as a deviation, not into more deliberation.
  `chain-game-move` again: 41.7 of 47.7 min thinking for 6 min in tools (its edits and tests
  were lean). After reading, write the plan in one message before the first Edit: the files,
  each file's changes, the test cases, the measurement's targets and stop rule. Then carry it
  out; a settled point is not reopened, and a doubt that comes back is a line in the report.
  A tuning run in two engines (`--engines chromium,firefox`, 82 s in `chain-state`) is the
  final run's job, not the loop's. The final checks after your last code change are
  independent: start the full measurement and the scenario set in the same Bash call
  (`node test/engines.mjs ... > A.log 2>&1 & npm run verify -- --only ... > B.log 2>&1; wait`,
  then read both logs), not one after the other (`chain-blocks`: 199 s then 46 s). Write it
  exactly in that form: `&` straight after the first command and a bare `wait` at the end; no
  `( ... & )` subshell (`wait` cannot see it), no `pgrep -f` or `until`/`while` loop to wait
  for it (`pgrep -f PATTERN` matches the Bash call's own command line, so the loop never ends),
  and no `sleep` call afterwards to check on it (`chain-upgrades` #178: the scenarios ended in
  64 s and `engines.mjs` in 96 s, yet the call ran 601 s into the Bash limit, then #184 slept
  120 s more: 10.5 min for 1.6 min of work). Edits to
  `NOTES.md` or other docs do not change what a test checks: do not rerun test files after them
  (`chain-blocks`: a 32 s rerun after NOTES-only edits). Write the `NOTES.md` entries in one or
  two Edit calls at the end, not one per entry (`chain-blocks`: six NOTES edits, 2.9 min).
- `npm test` runs every game test file; for `blockchain/` changes run only
  `node --test blockchain/test/A.test.js ...` (not `npm test` or `npm run test:chain` as a
  routine check: `chain-box` ran `npm test` four times), and not `node --test
  "blockchain/test/*.test.js"`, which is the same full suite (`chain-box-paths` #199, 38 s):
  name the touched test files.
- Change files with the Edit tool (or Write for a new file), not `python3 - <<'EOF'` replace
  scripts or `sed -i` in Bash: a Bash edit waits on the command check and gives no error when
  the old text is not found (`chain-blocks`: seven Python replace scripts, 120 s; 3 s for
  every Edit together). Each Edit call still costs seconds (the `chain-blocks` rerun: 146
  calls, 5.5 min in Edit, many 7 to 39 s each, in runs of four or five on the same file): make
  the changes to one file in a few larger Edit calls, and write a new file in one Write.
  Decide a file's changes before the first Edit to it and make each contiguous region one Edit;
  a new file that needs many changes after it was written is rewritten in one Write, and docs
  (`LANGUAGE.md`, `README.md`, `CONTRACT.md`) get their edits at the end, one per section
  (`chain-validators`: 104 Edit calls, 7.4 min; `state.js` 9 edits 72 s, `LANGUAGE.md` 5 edits
  65 s, the new `judge-scenario.js` 10 edits plus a `python3` replace script; Write calls cost
  4 s in all). No `sed -i` or `python3` replace in Bash, even for one line. `chain-agent` still
  spent 5.0 of 7.2 min in tools on Edit: eight edits in a row to the new `agent.test.js`
  (#71 to #78, about 2 min, one Write would have been seconds) and four to `README.md` (71 s);
  and its final `node --test` (33 s) and `chain-bo...` scenario (59 s) ran one after the other,
  not in one parallel call. `chain-faber` again: 96 Edit calls, 7.3 min (`judge.js` 15,
  `chain.js` 13, `engines.mjs` 8). Before the first Edit to a source file, list its changes;
  aim at three Edit calls a file at most, one per region, and fold a late fix into the
  region's next Edit, not a call of its own. Several Edit calls sent in one message are not
  cheaper: each is checked in turn and costs the same as when sent alone. `chain-review`: 108
  Edit calls, 12.4 of 19.4 min in tools; the new `review-scenario.js` got 11 Edits after its
  Write (119 s, one rewrite in a Write is seconds), `judge.js` 11, `chain.js` 10,
  `faber.test.js` 10, `faber.js` 9 (106 s), `agent.test.js` 7 (117 s). Past three Edits to one
  file, stop and send the whole file in one Write. `chain-box-paths` still: 132 Edit calls,
  7.5 of 16.5 min in tools; the new `paths.js` got 15 Edits after its Write (five in a row
  straight after it, #51 to #55, and six in a row at #149 to #155), `game/README.md` 9 in a
  row at the end, `box.js` 9 (81 s), `chain.js` 7 (46 s). Count before each Edit: the fourth
  Edit to a file, or the second Edit to a file you wrote in this run, is a Write of the whole
  file instead; a doc whose changes span more than three sections is one Write too.
  `chain-game-work` broke this again: 65 Edit calls, `game.era` 11 (7 after its Write #129),
  `game.test.js` 8, `situations.mjs` 8, `game-lockstep.js` 5 (about 22 over the budget).
  `chain-game-regions` was the worst yet: 159 Edit calls, 14.1 of 34.9 min in tools;
  `game.era` alone 103 Edits (7.1 min, runs of ten in a row such as #63 to #73), `numbers.mjs`
  23, `game.test.js` 13, `load.js` 12. For a program file (`*.era`) the rule is the same:
  write its new version in one Write after the plan, and a later change past the third Edit is
  another Write of the whole file.
- `blockchain/game/measure.mjs` takes 456 s in full since `chain-game-work` (node 240 s,
  browsers 216 s) and has no case filter: tune with `--quick` (1 s) and the game test files,
  never `--engines node` in the loop; the full run is the last thing that touches the
  measured code, so do not edit `measure*.js`, `game.era` or `situations.mjs` after it
  (`chain-game-work` edited `measure.mjs` at #231 after #210/#212, leaving the numbers to the
  verifiers' judgement). After a one-test fix to a test file, rerun that test with
  `--test-name-pattern`, not the whole file (#153 then #155, 17 s + 18 s).
- A new or changed test file runs first alone under a short bound: `timeout 180 node --test
  --test-timeout=120000 FILE > $S/t.log 2>&1` (Bash `timeout: 200000`); for a file whose
  usual time is known, bound it at four times that instead (`agent.test.js` about 15 s:
  `timeout 60`; `chain.test.js` about 31 s: `timeout 120`), so a hang costs one minute, not
  three (`chain-review` #158: 220 s on `agent.test.js` under `timeout 180`). A run that reaches the
  bound is a hang or a case too big for a check: find it in the log (the last test started),
  fix it or shrink the case, and rerun that file; never raise the bound to 600000, never
  rerun it in the background and poll the log with `sleep` (`chain-rules`: #129 ran 600 s into
  the Bash limit, then #133 polled a background rerun for 500 s, 18 min, before the files
  passed in 19 s at #136). Only once it passes alone does it join the other touched files in
  one `node --test A B` call.
- Send a test run's output to a file (`node --test ... > $S/t.log 2>&1; tail -20 $S/t.log`)
  and read it again with `grep` or `tail` as needed; do not rerun an unchanged command only to
  see other lines of its output (`chain-blocks` rerun: #125 and #126, the same 31 s
  `node --test` run twice in a row, with only the output filter changed).
- Do not set `passes` in `docs/plan/features.json`.

Final message: what you changed (files), the new `data-testid`s, what you verified and how
(commands and results), the failures that were there before you started (listed apart), and
every deviation from the contract.
