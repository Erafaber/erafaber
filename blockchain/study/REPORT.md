# The study of the box: comparison of the three prototypes

Checked on 2026-12-15 by rerunning each prototype and attacking it. The three reports
(`own-language/REPORT.md`, `wasm/REPORT.md`, `js-subset/REPORT.md`) were treated as claims.
Everything measured here can be rerun from `blockchain/study/compare/` (commands at the end).

## Summary

**Recommended: candidate A, the own language ("Era", `own-language/`).** The choice is the
maintainer's; these are the reasons.

1. **It is the only box that stayed one box in the three engines.** Of 30 attack runs against
   it, 29 gave the same result and the same fuel in Node, Chromium and Firefox, and the one that
   did not needs a fuel budget above 4.29 billion. Candidate B gave a different answer in Firefox
   than in Node and Chromium for two programs that respect every limit it states. Candidate C
   gave "host error" where it should say "too deep" when run inside a Chromium Worker, which
   is where a tab's node runs.
2. **It is the easiest to judge.** A mistake is loud: a missing field, a number out of range, a
   wrong kind of value all stop the program with a fault. In candidate B the same mistakes are
   silent (numbers wrap, a missing `return` is 0, any value is a truth value); its own craft
   sample makes 8,388,608 planks from nothing when two inputs multiply to 2^63. In candidate C a
   missing key silently reads as `null`.
3. **Its faults are prices, not structure.** What broke in A is the fuel price of two operations
   (comparing long strings, sorting keys). Each is a line in a price list. What broke in B and C
   is how they stand on the host (the host's stack, the host's longest string), which is design.

**What would make me choose another.**
- **B's engine (WebAssembly)** if rules of all must do heavy loops inside the box every second
  (many path searches, a walk over the whole map). B is 11 to 13 times faster than A on the path
  search. The sensible form is then A's language rules on B's engine, at a higher cost, after
  B's host side is rebuilt (see "What broke").
- **C's look (a subset of JavaScript)** if the maintainer values that every AI already knows
  the syntax above strictness. Its engine cannot be kept as it is: it needs its own stack, which
  is what A already has.

All three are feasible for simple orders. None was tested with a second, independent AI.

## Comparison table (my own runs)

Machine: AMD Ryzen 9 5900X, Linux under WSL2, one thread, load average 0.2 to 0.95 during the
runs, nothing else of mine running. Node v26.13.1, Chromium 153.0.8010.12, Firefox 155.0. Speed
figures use the **same inputs for all three** (candidate A's sample inputs), which the authors'
own tables did not; figures are Node / Chromium / Firefox.

| | A own language | B WebAssembly | C JavaScript subset |
|---|---|---|---|
| Own tests rerun | 15 of 15 pass | 11 of 11 pass | 16 of 16 pass |
| Own digests rerun, 3 engines | 51 of 51 identical | 29 of 29 identical | 9 + 78 of 87 identical |
| **My attacks**: runs with the same result in 3 engines | 29 of 30 | 36 of 41 | 35 of 35 on the page; fails in a Chromium Worker |
| Escaped the box (host objects, globals, prototypes) | nothing | nothing | nothing |
| Box threw instead of answering | no | yes: 3 ways | no (answers "host error") |
| Result differs between engines | only with budgets above 4.29 billion | **yes**, within stated limits | **yes**, in a Chromium Worker |
| Integer arithmetic, 10,000 edge cases against exact arithmetic | all exact, 3 engines | all exact, 3 engines | all exact, 3 engines |
| Numbers | 53-bit integers, overflow is a fault | 63-bit integers, **wrap silently** | 53-bit integers, overflow is an error |
| Craft (P1) calls per second | 207,001 / 233,360 / 118,133 | 288,420 / 371,600 / 202,533 | 258,345 / 325,813 / 176,987 |
| Needs tick, 12 units (P2) calls per second | 78,456 / 92,267 / 48,880 | 81,052 / 111,653 / 61,173 | 70,780 / 92,907 / 53,013 |
| Needs tick, 1000 units, calls per second | 928 / 1,130 / 609 | 1,089 / 1,444 / 813 | 840 / 1,105 / 643 |
| Path search 64x64 (P3) calls per second | 349 / 350 / 200 | 4,350 / 4,545 / 2,267 | 501 / 465 / 339 |
| P3 against plain JavaScript | 62x / 95x / 36x slower | 5x / 7x / 3x slower | 43x / 71x / 21x slower |
| P1 against plain JavaScript that also writes canonical text | 3.5x / 4.0x / 3.7x | 2.5x / 2.5x / 2.1x | 2.8x / 2.9x / 2.5x |
| Fuel per call: P1, P3 | 418; 516,803 | 7,752; 2,035,204 | 127; 195,341 |
| Fuel units per second, ordinary code (P1 to P4) | 39 to 245 million | 0.9 to 20 billion | 22 to 122 million |
| **Worst fuel units per second I found** | 50,000 (long strings compared) | 7,800 (huge result text) | 5,600 (empty blocks) |
| Worst case against ordinary P1 code | 300 to 2,000 times slower per unit | 70,000 to 200,000 times | 4,000 to 6,000 times |
| Default budget of 1,000,000 fuel, worst case found | about 6 to 20 s | 5 s and 540 MB for 12,241 fuel (Firefox) | about 143 to 178 s |
| Peak process memory under the default memory budget (Node; idle is 53 to 70 MB) | 218 MB | 75 MB (16 MiB fixed), but 289 MB for a 60 MB result | 225 MB |
| Compile the largest source (65,536 characters), ms | 6.5 / 4.2 / 5.0 | 16.4 / 11.0 / 22.0 | 9.1 / 4.9 / 7.0 |
| Box source | 711 lines, 31,144 bytes | 621 lines, 25,772 bytes | 814 lines, 38,485 bytes |
| Samples, bytes: P1, P2, P3, P4 | 1,376; 688; 1,402; 152 | 1,393; 562; 998; 92 | 1,447; 712; 1,386; 120 |
| Code that must be trusted for isolation | all of box.js | the engine's WebAssembly plus about 100 lines of host side | all of box.js |
| Code that must be trusted for agreement (consensus) | all of box.js | all of box.js and the engine's WebAssembly | all of box.js |
| Market trade written from the description | worked at the first run, 7 of 7 inputs | worked at the first run, 7 of 7 | worked at the first run, 7 of 7 |

**Where my numbers differ from the reports.** Their speed tables reproduce within about 10%
with their own harness. With common inputs A's path search is 15% to 20% lower in Node and
Chromium than its report (349 against 410), and B's and C's fuel per call differ because the
inputs differ. A's report shows Firefox running the endless loop at 20.6 million units a
second and calls it unexplained; I see the same 19.5 million with its harness and 127 million
with mine, so it is an effect of how the loop is called, not of the box. The claims that did
not survive are listed per candidate below.

### What the speed means for a block of one second

Using Firefox, the slowest of the three engines, one core, and the small sample inputs:

| Work in one block | A | B | C |
|---|---|---|---|
| 24 participants, one order each (P1) | 0.2 ms | 0.1 ms | 0.1 ms |
| 10,000 participants, one order each | 85 ms | 49 ms | 56 ms |
| Needs tick for 24 lands of 12 units | 0.5 ms | 0.4 ms | 0.5 ms |
| Needs tick for 10,000 lands of 12 units | 205 ms | 163 ms | 189 ms |
| One 64x64 path search per land, 24 lands | 120 ms | 11 ms | 71 ms |
| One path search per unit, 24 lands of 12 units | 1,440 ms: does not fit | 127 ms | 850 ms |
| One path search per land, 10,000 lands | 50 s | 4.4 s | 29 s |

- Orders fit in every candidate, at 24 and at 10,000 participants.
- Loop-heavy rules are where the candidates differ. At 24 lands only B has room for a search
  per unit. At 10,000 no candidate runs the whole World in a second; the design already says no
  node does.
- These are optimistic: every prototype copies the whole input in and the whole result out, and
  the samples are tiny. With a real land's state the copy dominates in all three (B's author
  measured 12.5 of 14.3 microseconds). No prototype shows how a program reads a little of a
  large state.
- The block's fuel limit must be set from the worst unit, not the ordinary one. Today that
  worst case is thousands of times slower than ordinary code in all three, so a safe limit
  would allow almost no work. The price lists must be fixed first; then this table holds.

## Candidate A: own language (`own-language/`)

**Held.**
- Nothing escaped: indexes and names that mean something to the host (`-1`, 2^32, "length",
  `size`, `__proto__`, `constructor`) are faults or ordinary keys.
- It runs on its own stack. Deep source is refused by its own rule at the same depth in the
  three engines (nesting 64); recursion 150 deep with 60 values per frame gives the right answer.
- A result of 6 MB or 60 MB of text is refused ("result too large") after 33,800 fuel.
- The same call gives the same receipt whatever ran before.
- Arithmetic: 10,000 edge cases exact in the three engines, 1,904 of them correctly a fault.
- 28 awkward keys (accents, emoji, half surrogates, line separators): same order and text.

**Broke.**
- **Fuel is not time (new).** Comparing two equal 4,000,000-character input strings costs 1
  unit and takes the host about 0.1 ms: 20,000 units ran for 220 / 399 / 128 ms. The program
  cannot build strings, so the attacker must send them in the call. The fix is to charge by
  length. The report's known case (`keys` on a large record) is of the same family.
- **A memory cell is not a byte.** The default budget of 1,048,576 cells let a loop of empty
  records take the process from 53 MB to 218 MB.
- **Budgets above the host's limits.** With fuel and memory of 5 billion, `list(4294967296, 0)`
  ends as "box defect" with the engine's own sentence ("Invalid array length" in V8, "invalid
  array length" in Firefox), so the digest differs. The box must cap the budgets it accepts.

**The report was wrong or silent on:** nothing material. Its risks list is accurate.

## Candidate B: WebAssembly (`wasm/`)

**Held.**
- Isolation is the strongest of the three by construction: the module imports nothing, and no
  probe forged a reference or reached a library internal.
- Memory inside the box is truly bounded (16 MiB): the record loop peaked at 75 MB.
- Arithmetic: 10,000 edge cases of 63-bit wrapping exact in the three engines.
- String comparison costs the same whatever the length (strings are numbers inside).
- By far the fastest on loops.

**Broke.**
- **The same program, a different answer per engine (new).** A function that keeps 700 values
  on the stack while it calls itself 190 deep (under the limit of 200) returns 12,701,500 in
  Firefox and throws "Maximum call stack size exceeded" in Node and Chromium. The report's claim
  "a counter stops at 200 nested calls, before any engine's stack limit" is false: the counter
  counts calls, and a WebAssembly frame is as large as the expression being evaluated.
- **A huge result from a tiny program (new).** The result text is built by the host with no
  limit. 2,829 fuel produced 60 MB of text (88 / 123 / 361 ms, 289 MB of process memory).
  12,241 fuel produced 540 MB: Firefox returned it after 5 s; Node and Chromium threw "Invalid
  string length" because V8's longest string is shorter. A second way to split the engines.
- **Whether a program is valid depends on the engine (new).** The parser recurses on the
  host's stack with no limit of its own. A source with 14,000 minus signs, or 4,000 nested
  parentheses, compiles in Firefox and throws in Node and Chromium.
- **A reused box remembers (new).** A call whose input does not fit the memory budget is
  charged 50,000 fuel on a fresh instance and 47,227 after another call. The report's claim "a
  reused box keeps nothing between runs" is false for this path.
- **Chromium holds only 125 instances.** Loading the 126th program in one tab fails with "Cannot
  allocate Wasm memory". Node and Firefox held 300. Each instance, once run, costs 16 MiB of
  real memory (100 instances: 1,655 MB) and its first run takes 8 to 14 ms, not the 0.3 to
  0.75 ms the report gives for instantiating. The report listed this as not measured.
- **The language hides mistakes.** Numbers wrap in silence and the literal `9223372036854775807`
  means -1. A variable declared in a branch that did not run reads as 0, a function without
  `return` gives 0, and a string is a true condition. `map()` exists and is not in the
  description; a program may not name its own function `map`. A `null` in the input makes the
  box throw instead of answering.
- **Its own craft sample is exploitable through wrapping**: with a recipe amount of 2^40 and
  times 2^23 the product is 0, the stock check passes, and the stock gains 8,388,608 planks. A
  and C stop the same input with an overflow fault.

## Candidate C: JavaScript subset (`js-subset/`)

**Held.**
- Nothing escaped. The same probes as for A give `null` or an error; prototypes are untouched.
- Deep source is refused by its own rule at the same depth everywhere; huge results are refused.
- Arithmetic exact in the three engines; awkward strings, comparison, slicing and joining give
  the same text in the three engines.
- The same call gives the same receipt whatever ran before.
- All 35 attack runs agree in the three engines when the box runs on the page.

**Broke.**
- **The host's stack is closer than reported, and in a Worker it is passed (new).** The report
  measured one shape and found the host overflowing at 9,116 depth units against a limit of
  2,500. With nested record literals the host overflows at 3,337 units on the page (Node and
  Chromium) and at **1,730 in a Chromium Worker**, under the limit: there a program inside the
  default limits ends as "host error", with a fuel count that depends on the machine, where the
  page says "too deep". Firefox has more room (24,620 page, 13,468 Worker). The report had
  listed the Worker as not measured.
- **Work that costs no fuel (new).** An empty block `{}` is a statement that charges nothing. A
  loop whose body is 30,000 empty blocks costs 1 unit a turn: 2,000 units ran for 325 / 286 /
  355 ms, so the default budget would run for about two and a half minutes. The report's "every
  statement costs 1" is not true for blocks.
- **Long strings.** Two equal 131,072-character strings built by the program and compared in a
  loop: 200,000 units in 186 / 357 / 96 ms, 10 to 75 times slower per unit than ordinary code.
- **A memory cell is not a byte**: 53 MB to 225 MB under the default budget.
- **Budgets above the host's limits**: `fill(4294967296, 0)` with budgets of 5 billion ends as
  "host error: host stack overflow", a wrong label, though the same in the three engines.
- **Small surprises for a writer**: a sum of 151 terms is refused as "nested too deep"; a
  top-level `const` list can be changed by the program (as in JavaScript).

## Requirement 4: can an AI write it and judge it?

I read each language description and each P1 and P3 as a validator would, then wrote the same
new program in each from its description: a market trade (the seller gives goods, the buyer
pays coins, only if both have enough). The three are in `compare/trade/`.

| | A | B | C |
|---|---|---|---|
| Trade worked at the first run | yes | yes | yes |
| Inputs checked against plain JavaScript | 7 of 7 equal | 7 of 7 equal | 7 of 7 equal |
| What I was unsure of while writing | whether a loop's names can be reused by a second loop ("a name is defined once") | whether `var` inside a loop is a second declaration ("declared once") | whether `r[k] -= n` is allowed on a record (the description shows it for variables) |
| Size of my trade, bytes | 1,558 | 1,842 | 1,692 |

None of these doubts caused an error; in each case the sample P1 answered it. This is weak
evidence: I am the same kind of model as the authors and had read the three box sources first.

**How hard is it to tell that a program does only what it claims?**
- **A: easiest.** A program is one value in and one value out, loops over a record come in
  sorted order, and anything unexpected is a fault. The compiler reports "bounded" for P1 (it
  always ends). The reader must keep one thing in mind: lists and records are shared, so P3's
  helper `visit` changes the lists it is given. A language nobody was trained on is a real
  unknown, but nothing in it looks like JavaScript and means something else.
- **C: easy to read, easy to misread.** P1 and P3 read as ordinary JavaScript, which every AI
  knows. That is also the risk: where it differs it differs in silence. In P3 a wrong guard
  would read a cell outside the grid as `null` and the search would quietly treat it as a wall;
  in A the same slip is a fault.
- **B: hardest.** P1 needs four hand-written loops with an index, and the variables `ks`, `i`
  and `k` live for the whole function and are reused. The judge must also reason about
  wrapping in every multiplication (the exploit above), about 0 standing for "no value", and
  about truthiness. Reading P3 is fine; trusting it takes more work.
- **A flaw of the sample I found equally fast in all three:** no P1 checks that a recipe
  amount is positive. `wood: -100` adds 100 wood. A judge's work is the same in any language
  for this kind of flaw; the language only decides how many other kinds exist.

## What production quality would cost (my estimate, in the authors' units)

| | A | B | C |
|---|---|---|---|
| Author's estimate | 2 to 4 weeks | 3 to 5 weeks | about 2 to 4 weeks |
| What I found that adds to it | charge strings and sorting by size; cap budgets; a memory unit closer to bytes | rebuild the host side (result size, parser depth, frame size, state between runs), an instance pool for Chromium, and decide whether to keep wrapping numbers | replace the engine with one that has its own stack (its author says so too); charge blocks |
| My view | the estimate holds | more than the estimate; the language also needs stricter rules | the engine is rewritten; what remains is the syntax |

In every candidate the language, its compiler and its price list are consensus code that this
project maintains for ever, and every change needs all nodes to switch at an agreed block.

## What the maintainer must decide before the contract

1. **What runs in the box.** Orders only, or also rules that loop over many units or the map
   every second? Orders fit any candidate. Heavy loops need WebAssembly underneath.
2. **Own syntax or JavaScript's look.** Strict and unfamiliar (A) against familiar and easy to
   misread (C). A trial with an AI of another maker, given only the description, should come
   before this is frozen: write three programs, judge three programs with one planted flaw.
3. **Numbers.** I recommend integers where overflow is a fault (A and C), not wrapping (B).
   Decide the width (53 bits today) and how fractions are written.
4. **How a program reaches state.** All three prototypes copy the whole input in and the whole
   result out. Real orders touch a little of a large state. This decides the real number of
   calls per second and was not prototyped.
5. **The price list and the block's fuel limit.** Each operation priced by the work it causes
   (length of strings, size of sorts and copies, size of the result), then the limit set from
   the slowest unit on the slowest supported engine.
6. **The limits, as fixed numbers of the chain.** Source size, nesting, call depth, memory (in
   what unit), size of input and of result. The caller must not be able to ask for more.
7. **What is hashed.** A code for each failure, not an English sentence or a line number, and
   the exact bytes of a result.
8. **What the language still lacks.** Text operations, sorting, one program calling another
   (and how fuel passes on), versions of the language in the registry.
9. **Where the box runs.** In a Worker of its own, away from the page's scripts. A and C trust
   the page they run in: a script that changes `Map` or `Array.prototype.sort` changes results.
10. **Safari.** Best effort in the design; never run in this study.

## What could not be decided in this study

- Whether an independent AI writes and judges these languages well. Nobody tested it.
- Safari, phones, ARM processors, other operating systems: one machine, one processor family.
- Behaviour with a real land's state, with thousands of programs loaded, and over hours.
- Whether other programs differ between engines. I ran 106 attack runs and 21 trade runs;
  no random differential fuzzing of the three compilers was done.
- V8's limit of about 16.7 million entries in a Map (Firefox has none) would matter for A and C
  with a memory budget above that; reasoned, not run.

## How to rerun

```bash
node --test blockchain/study/own-language/box.test.js   # and wasm/, js-subset/
node blockchain/study/compare/run.mjs --out DIR         # attacks, trades, Worker probe, instances, speed, 3 engines
node blockchain/study/compare/tables.mjs DIR [--full]   # the tables behind this report
node blockchain/study/compare/run.mjs --out DIR --heavy # the 540 MB result (about 1 GB of memory)
node blockchain/study/compare/rss.mjs [--heavy]         # peak process memory, Node
node blockchain/study/compare/node-attacks.mjs [--only 06] [--candidate wasm]
node blockchain/study/compare/node-trade.mjs
node blockchain/study/compare/rerun-js-subset.mjs --out DIR   # candidate C's own suite without writing its folder
```

Each attack is one file in `compare/attacks/` (14 files, 106 runs: 30 on A, 41 on B, 35 on C),
with a comment that says what it tries. `run.mjs` serves `blockchain/study/` on a port chosen
by the system and closes it at the end. Nothing in the candidates' folders was changed.
