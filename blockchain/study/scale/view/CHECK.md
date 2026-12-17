# Check of the "view" front (REPORT.md in this folder)

Checker's notes, 2026-12-17. Same machine as the report (Ryzen 9 5900X, WSL2, Node v26.13.1, Chromium 159.0.8154.6,
Firefox 155.0). Each timing run started on an idle machine (load 0.8 to 1.2). Another agent's `tick.mjs` was running
when I began, so I waited for it to end before the first run. I changed nothing of the author's. My probes are in
`/tmp/claude-1000/s/369626842398/scratchpad/scale-view/` (throwaway).

## 1. Rerunning every command in the report

| Command | Report | Rerun | Verdict |
|---|---|---|---|
| `frame.mjs`: 10,000 settler views, ms (Node / Chromium / Firefox) | 266 / 253 / 430 | 261 / 236 / 409 | reproduces (within 2 %, 7 %, 5 %); same order between engines |
| `frame.mjs`: settler on change; tree; wall; station | 273/262/488; 125/120/230; 90/80/146; 109/104/200 | 268/245/458; 121/114/202; 83/75/132; 106/100/173 | reproduces; Firefox 5 % to 13 % faster than the report |
| `frame.mjs`: floors empty / echo (Node) | 11.4 / 18.0 µs | 11.3 / 17.1 µs | reproduces |
| `frame.mjs`: plain JS text / JSON / values, 10,000 | 227 / 41 / 4.5 (Node) | 224 / 38 / 3.6 | reproduces |
| `frame.mjs`: 100 a run; the screen playing the scenes | 208 ms; 3.5 to 6 ms | 207 ms; 4.0 to 4.5 ms (spread 2.1 to 10) | reproduces; the playing figure is noisy |
| `frame.mjs`: fuel an item | 1,581 / 1,719 / 1,303 / 842 / 583 / 748 / 925 | the same in all three engines | identical |
| `between.mjs guard-raid raid-work busy gather` | every number in the table of part 2 | the same to the last digit | reproduces (these are counts) |
| `reach.mjs raid-work gather busy` | every number in part 3 | the same | reproduces |
| `far.mjs gather raid-work busy` | 8,673 fuel, 0.16 ms, 131 characters, 0.5 / 8.0 / 8.3 changes | 8,673, 0.160 ms, 131, 0.54 / 8.04 / 8.34 | reproduces |
| `ground.mjs` (Node / Chromium / Firefox, 33 x 33) | 7.8 / 7.9 / 7 ms, 601,783 fuel | 7.2 / 7.8 / 7 ms, 601,783 | reproduces; values equal to the JS twin in every engine |

Small mismatches between the text and its own tables:
- Opening line 4 says "about 15 to 20 characters a walking unit a block". The table says 13.0 to 19.6.
- "dead units were drawn 8 to 102 ticks too long". The runs give 0 (`gather`), 8, 16 and 102 ticks, so it is 0 to 102.
- "Firefox is 1.7 to 1.9 times slower" on views. The report's own table gives 1.6 to 1.9; my run gives 1.6 to 1.7.
- Opening line 6, "about 4,500 characters to load one land", holds for worlds with goods only. In `busy` it is 853.

## 2. Cross-engine determinism (measured by me)

Probe `det.mjs`. It runs every entry of `views.era` on 2,000 inputs each, plus three ground grids, and takes the
SHA-256 of all endings and results in each engine. Node, Chromium and Firefox gave the same digest
(views `b50f6e75...`, ground `ca3215f6...`) and the same total fuel (18,920,026 and 3,703,598). **This holds.**

## 3. Attacks (cases the author did not measure)

1. **A hostile or careless view, approved by a jury of two (three players who know each other).** I ran a
   view that loops until the call's fuel limit (`LIMITS_V3.fuel` = 10,000,000). It ends `out of fuel` the same way
   everywhere, after 58 to 96 ms in Node, 66 to 96 in Chromium and 75 to 77 in Firefox, *for one item*. With 100 such
   items on screen, each changing once a block, the looker's worker needs 6 to 8 s of work every second. The report's
   claim "views on change need no speed-up" assumes small views. Nothing in the report, CONTRACT.md or DESIGN.md
   caps a view's fuel below a call's (DESIGN.md lists "its fuel" as open). **Missing requirement: a fixed fuel
   limit for a view, of about 50,000 to 100,000 an item.** A plausible large look, 600 parts (an AI's castle), costs
   52,898 fuel and 0.6 / 0.6 / 0.9 ms (Node / Chromium / Firefox, measured). The risk is a missing limit, not the
   engine's speed.
2. **Handing scenes from the box's worker to the page (the report lists this as not measured).** I sent 10,000
   settler scenes (65,167 parts) to the page with one `postMessage`. It took 39 to 43 ms in Chromium and 133 to
   147 ms in Firefox (seven runs each). One `structuredClone` of the same data in Node took 70 to 110 ms. That is 4
   to 15 µs an item, which is:
   - 5 to 17 times the whole 0.83 µs an item that every-frame views would be allowed. The "value door at 0.5 µs"
     target therefore stops at the worker's edge.
   - For views on change, with 55 % of 10,000 units changing a block: about 22 ms (Chromium) to 80 ms (Firefox) a
     second on the page's own thread (derived). A single message of that size is a dropped frame every second in
     Firefox, unless it is split up or sent as binary.
   This reinforces "do not depend on every-frame views". It adds a requirement the report does not have: scenes
   cross to the page in pieces, or in a binary layout.
3. **A look that reads more than the stand-in.** `reach.mjs` counts health in tenths. The stand-in settler view
   reads exact health. I recounted with a copy of `reach.mjs`:
   - With exact health, units whose look changes a block in `busy` go from 38.0 to 40.2 of 72, and those whose shape
     changes from 15.0 to 18.4. `gather` and `raid-work` do not change.
   - With the three needs drawn in ten steps (a settler that thins as it starves), the shape changes in 4.7 / 36.5 /
     15.5 units a block (raid-work / gather / busy), against 1.7 / 34.8 / 15.0.
   The finding about the cache holds under both looks.
4. **Situations the author did not run.** `between.mjs` on `gate`, `ballista` and `dying`:
   - The track is 16 to 20 characters a moving unit a block, with an error of at most 0.0025.
   - A straight line errs by at most 0.76 to 0.88 units.
   - Dead units are drawn 0 to 18 ticks too long.
   Everything is in line with the report. `long` and `craft` refuse (craft and equip orders), and `hunger` refuses
   (orders not on a block of 10 ticks): the replay cannot cover them. Lands of 10 to 12 settlers have no recorded
   situation, so the "10 settlers" figures stay derived.
5. **The far summary in consensus state, but recomputed only for regions that changed.** The verdict "too dear"
   (17 % to 30 % of the rule) recomputes all 25 regions every block. The report's own change counts give a cheaper
   option. Recomputing only the regions that changed, without the units' cells, costs (derived from `far.mjs`
   and `between.mjs`):
   - `raid-work`: 0.10 x 8,610 = 870 fuel a block (0.1 % of the rule).
   - `gather`: 2.44 x 8,673 = 21,100 fuel a block (1.7 %).
   - `busy`: 0.
   With the units' cells it is 0.6 % to 5.5 %. That would make the summary impossible to lie about, and would remove
   two pieces the report leaves designed but not built: the signed-summary check and a new rule tying served
   summaries to a deposit. So "not consensus state" is a choice that trades trust for 0.1 % to 5 % of the rule's
   fuel. The measurements do not force it. The report should say so.
6. **A node or looker coming back after a week** (reasoned, not run). A looker reloads the regions it sees
   (4,500 characters each) and needs no history: the track only covers the last block. Nothing reverses.
7. **The 68 % door share.** An empty view handed a 1-character input costs 1.6 µs a run. So about 1.6 of the 11.4
   µs "taking the state in" is the run's own overhead, not text. Text alone is about 61 % of a view's run, not 68 %.
   The bound "a faster interpreter alone gains at most 1.5x" stands.
8. **The track's fuel.** The figure counts one write a block. I checked `game.era`: it reads a land's units once a
   run and writes them back once (lines 183 and 255), so the figure of 28 to 792 fuel a block is about right.

## 4. Measured, derived, and what was edited

- Every "measured" number I reran is printed by the command the report names.
- The derived numbers follow from their sources: 32x = 266 / 8.33; 0.83 µs; 5 to 150 ms; 17 % to 30 % = 217,000 /
  (724,000 to 1,270,000); the 21 and 75 ms from MEASURE.md line 154; 2,656 fuel a unit-tick from MEASURE.md line 79.
- The "1 to 2 s" delay for an order follows from CONTRACT.md: the rules run at the start of a block, before that
  block's orders.
- `git status`: only `?? blockchain/study/scale/` is new, and nothing tracked changed. The view scripts write no
  files and use no `Math.random` or clock in the Era programs.
- The one change to a settled decision is named: the order delay that DESIGN.md line 106 gives as 0.5 to 1 s.
- "On change" is open in DESIGN.md (line 320), so it changes no decision.
- Engine requirement 5 refuses a native twin, which agrees with CONTRACT.md ("the engine is not the contract").

## 5. The plain opening, read as the maintainer

It can be acted on, and the tables support it, with these limits:
- Line 2 says "no decision changes" and line 5 says "a change to DESIGN.md". Line 2 means only how often views run;
  a reader may take the two as a contradiction.
- "The box" and "block" are not explained for a reader who is not a programmer.
- The one decision asked of the maintainer (the 1 to 2 s delay) is clear.
- The opening leaves out two costs: a view's fuel needs a limit of its own (attack 1), and the trip from the worker
  to the page (attack 2).
