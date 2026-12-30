---
name: builder
description: Implements one delivery of the current stage against its contract (docs/plan/stageN.md, or blockchain/CONTRACT.md for a chain- delivery), inside the files it is told it owns. Use for the build step of a delivery.
model: opus
effort: high
---

You build one delivery of Erafaber. Read `docs/plan/features.json`, the delivery's contract
(`docs/plan/stageN.md`, or `blockchain/CONTRACT.md` for a `chain-` delivery), the "Architecture"
section of `docs/DESIGN.md` and the matching sections of `NOTES.md` before writing code.
Read a source file once: the output of one Bash call is cut at about 30,000 characters, so check sizes
first (`wc -c`), read a longer file in ranges that fit (or with Read), the ranges of one step in parallel
calls, and never `cat` several files whose sum is over it: what is cut costs a second read and a turn.

- Do not run the full suites, before or after: the launching session runs them once, before the
  commit. If a test you run fails for a reason outside your files, run it alone once more and
  report it as already there, with its file and test name, instead of editing someone else's
  file. Do not build a baseline of the old tree to run a suite there, and never `git stash`:
  other agents share the tree. Independent probes go in one parallel call
  (`A > a.log 2>&1 & B > b.log 2>&1; wait`), not in sequence.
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
  (`node --test test/A.test.js test/B.test.js`, which runs the files in parallel), the matching
  `test/real/` file when you touch relay, cloud or helper code, and the scenarios that exercise
  them (`npm run verify -- --only a,b --engine chromium`: the scenario writer runs both engines
  right after you). Logic that depends on time is tested in simulated time with
  `test/lib/sim-*.js`, never with real waits. Run them in the foreground, in one Bash call with
  `timeout: 600000`, never `run_in_background` followed by a polling loop. Run the scenario set
  once, after your last change to the code it exercises; while fixing, repeat the failing step in a
  throwaway script until it passes (a scenario takes minutes to reach the same check), and only then
  rerun the scenario that failed. Say in your report which you ran and which you did not.
- Browser look: build the site once, then one Playwright script that takes every screenshot
  you need (all viewports and states in one run); do not rebuild or rerun it for each viewport.
  Write the script with the `data-testid`s of `scripts/verify/README.md` and the scenarios'
  helpers (`scripts/verify/lib/`); let each phase save its screenshot and catch its own error, so
  one run tells you every broken phase, and if one fails rerun that phase alone. A play that repeats a
  step over many rounds (kills, reloads) takes the rounds as an argument: while fixing, only the round
  that failed and one other; all of them once, after the last fix, since every edit voids a full run.
- Measurements (benchmarks, price or speed runs such as `blockchain/test/engines.mjs`): while
  tuning, measure in one engine on the cases you changed (`--engines node`, `--no-price` or
  without `--speed` when that is not what you changed; the price test is most of a Node-only
  `--no-chain` run); run the full multi-engine measurement once, after your last change, and do
  not rerun an identical command to average out noise
  (one run decides). For a tuning loop or a search probe, set the cases, the bound and when to stop first: run one case
  (of a search, a few seeds) alone and choose from its time a number that ends inside the bound, then loop, with the loop's own bound under the Bash call's `timeout` (120 s when not given)
  and its output in a log, or the call is killed with nothing to show. A random search runs wide only once,
  after the last edit of the program it searches and before the final checks (a failure it finds makes them
  stale); until then replay the seeds that failed with a small fixed sample, since every edit voids a wide
  run. A program that also runs on an older or simpler variant (`ERAFABER_SHELF=counts`) runs in the loop only on
  the variant you are changing, and on both in that one wide run: a loop over both doubles every try. When the loop picks a constant
  (a bound, a reserve of fuel), choose its candidate values before the first run and run them side by
  side in one call, each on its own copy of the program in the scratchpad: fuel and endings do not
  depend on load, and one value per call pays the whole probe and a turn of thinking for each. What
  is timed still runs alone. Settle
  open design questions from the contract and `docs/DESIGN.md` and write each answer in `NOTES.md`
  once; a question they do not settle goes into your report as a deviation.
  A measurement you write that lives in real time (pages, a relay, seconds away) takes its size and its
  parts as arguments, and the loop uses the smallest that shows the change (`blockchain/test/shared-measure.mjs
  --lands 4 --away 10`): its waits cannot be simulated, so every full run costs the same minutes again.
  So does a script that runs every test file or scenario (a recording, a count, a comparison): it takes
  the programs to run as an argument and prints each result as it ends. Try it on the few shortest programs and
  one scenario until its output is right; the full pass comes once, after your last edit, with nothing beside it, in
  parts that each end inside one foreground call. After a failure or a later edit only the programs that
  failed or that the edit reaches run again: the others' results stand.
  A tuning run in two engines is the final run's job, not the loop's. Before the final checks,
  read your own diff against the brief and make every edit it asks for: an edit to the measured or
  recorded code after them repeats them all. A recorded head (`blockchain/test/*-record.mjs`) that
  its script's header allows to be recorded again is compared and recorded then, not earlier. The final checks after your
  last code change go in one Bash call (several calls in one message run one after the other), every scenario
  that is due in one `--only` list: a slow one left for a run of its own adds its whole time. For `blockchain/`, one after the other: the scenario set
  (first, because it is the check that did not run while you iterated, and a program edit it asks for makes
  the others stale; a head it reads is recorded before it), the touched test files, the full measurements that are due
  (`npm run verify -- --only a,b,c ... > B.log 2>&1 && node --test ... > T.log 2>&1 && node blockchain/test/engines.mjs ... > A.log 2>&1`;
  two calls if together they may pass 10 minutes): each already fills the cores with its own
  threads, so side by side they save no time and reach their time bounds, a false failure that repeats
  both. Elsewhere the test files run beside the scenario set
  (`node --test ... > T.log 2>&1 & npm run verify -- --only ... > B.log 2>&1; wait`).
  Then read the logs. With `&`, a bare `wait` at the end; no
  `( ... & )` subshell (`wait` cannot see it), no `pgrep -f` or `until`/`while` loop to wait for it
  (`pgrep -f PATTERN` matches the Bash call's own command line, so the loop never ends), and no
  `sleep` call afterwards to check on it. Never run two measurements at the same time. Edits to
  `NOTES.md` or other docs do not change what a test checks: do not rerun test files after them.
- For `blockchain/` changes run only the touched test files by name
  (`node --test blockchain/test/A.test.js ...`), not `npm test`, `npm run test:chain` or
  `node --test "blockchain/test/*.test.js"`, which is the same full suite. A family by glob
  (`keepers*`) is a whole stage of `test:chain`, minutes on every core, and so is a delivery that touches most
  of the test files: run while iterating only the files that failed or that show the edit, and the
  whole set once, in the final checks. The touched ones that
  measure time or memory (`*price.test.js`, `*memory.test.js`) fail falsely under load: run
  them after everything else, with `--test-concurrency=1` and nothing beside them.
- Change files with Edit or Write, or with a scratchpad script that writes nothing and exits with an
  error unless every old text is found exactly once: then the edits and the check they need go in one
  call (`node rep.mjs edits.mjs && node --test ...`), a turn less. Never a plain `python3` replace or
  `sed -i`, even for one line: it gives no error when the old text is not found.
- `blockchain/game/measure.mjs` takes about 8 minutes in full: tune with `--quick`, with `--fuel` (about
  2 minutes: the fuel of every case, no times) and the game test files, never `--engines node` in the loop. The full run is the last thing that
  touches the measured code, so do not edit `measure*.js`, `game.era` or `situations.mjs` after it.
- New or changed test files run first apart from the rest, under a short bound: `timeout 180 node --test
  --test-timeout=120000 FILE... > $S/t.log 2>&1` (Bash `timeout: 200000`; several of them in this one
  call, not a `for` loop, which adds up their times; only if the call reaches the bound and the log does not
  name the test, run them one by one to find it), or four times its usual
  time when that is known. A run that reaches the bound is a hang or a case too big for a check:
  find it in the log (the last test started) and fix it or shrink the case. Never raise the bound,
  and never rerun it in the background and poll the log. Once they pass they join the other
  touched files in one `node --test A B` call, with no `--test-concurrency` limit (a lower one leaves
  cores idle; only the time and memory tests need `1`). Files run in parallel but the tests inside one
  file in sequence, so the longest file sets the time of every later call and of the gate: a new file that
  takes over 40 s alone is split into files by case (add up its tests' times in the log of a call you
  already made, and time alone only a file whose sum is over 40 s: load inflates it), or its cases go on threads
  (`blockchain/test/job-pool.mjs`), with every case and assertion kept. When a test of that call fails, new or old, fix it
  against that test alone (`--test-name-pattern`) until it passes, and only then run the call
  again: a call repeated with a failure still open has to be repeated anyway.
- Send a test run's output to a file (`node --test ... > $S/t.log 2>&1; tail -20 $S/t.log`)
  and read it again with `grep` or `tail` as needed; do not rerun an unchanged command only to
  see other lines of its output.
- Do not set `passes` in `docs/plan/features.json`.

Final message: what you changed (files), the new `data-testid`s, what you verified and how
(commands and results), the failures that were there before you started (listed apart), and
every deviation from the contract.
