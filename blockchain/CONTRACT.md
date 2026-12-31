# Blockchain: the contract

What is built in this folder, in which order, and what each delivery must prove. The design is
in `docs/DESIGN.md`, "The World is its programs"; the evidence behind the choices here is the
study in `blockchain/study/REPORT.md`. Decided by the maintainer on 2026-12-15:

1. **The language of programs is the game's own ("Era")**, as prototyped in
   `blockchain/study/own-language/` and described in its `LANGUAGE.md`. It is interpreted first.
   A WebAssembly engine may replace the interpreter later: the language, its results and its
   fuel counts are the contract; the engine is not.
2. **Everything runs in the box from the first version**: orders and also the rules that run by
   themselves every tick (needs, movement, combat). No rule of the game stays outside as fixed
   code once the game moves onto this chain.
3. **No trial with AIs of other makers before the language is frozen.** It comes when players
   use it. Until then the language is version 1 and may still change by a new version.

The second decision has a known cost (`REPORT.md`, "What the speed means for a block of one
second"): the interpreter runs a 64x64 path search 200 to 350 times a second, so rules that
search paths for many units every second do not fit it. Delivery 7 measured today's game on the
interpreter (until 2026-12-17 this paragraph said: if it does not fit one block a second with 24
lands, the WebAssembly engine, delivery 8, comes before the game moves, delivery 9). The scale
study (`blockchain/study/scale/REPORT.md`) and the maintainer's decisions on it (`DECISIONS.md`,
2026-12-17) replaced that order: the small changes of the engine first (Era version 4), then the
game's state by region, then the game onto the chain, and the WebAssembly engine right after it, a
certain delivery and not one a measurement must ask for ("no limits on what fits inside a land").
The order is the table of deliveries below; "The World in regions" says what was decided. Nothing
is cut from the box to make it fit. On 2026-12-22 the maintainer decided, on the study of a World
organized by programs, that the World is computed by programs and their groups and no longer by
regions of one land ("The World in groups of programs"): rows 9a to 9e2 of the table come from it.

## Rules of this folder

- Plain JavaScript ES modules, the same files in Node and in a browser; no runtime dependency.
- Nothing here imports from the game (`sim/`, `client/`, `server/`, `helper/`, `cloud/`) and
  nothing here knows lands, settlers or maps. It speaks of participants, programs, calls,
  proposals and votes.
- Deterministic: no wall clock, no `Math.random`, no float arithmetic in anything that reaches
  a result, a fuel count or a hash. Every sort has a total order.
- The box captures the host functions it uses when it starts and runs in a worker of its own in
  a browser, so that a page's scripts cannot change its results.
- Tests in `blockchain/test/`, run with `npm run test:chain`. Every delivery adds conformance
  vectors (`blockchain/test/vectors/`): a program, an input, a budget, and the exact result,
  fuel and digest expected. The vectors run in Node and Chromium; a difference between engines
  fails the delivery. (They ran in Firefox too until delivery chain-era-v4: since 2026-12-17 the
  World on the chain supports the browsers of the Chromium family only, "The World in regions".)
- `blockchain/study/` is evidence, not product: nothing imports from it. Code is written again
  in `blockchain/src/` with the study's prototype as the reference.
- Never weaken a test or a vector to make it pass. A change of the language, of a price or of a
  limit is a new version, never an edit of the old one.

## The box (version 1)

**A program** is a text in Era with `fn main(input)`: one value in, one value out.

**Values**: integer (from -9007199254740991 to 9007199254740991; overflow is a fault, never a
rounded or wrapped number), boolean, null, string, list, record. No fractions: programs keep
scaled integers. Records iterate in sorted key order (UTF-16 code units) and no other order
ever shows.

**A run ends in exactly one of**: `ok` with a result; `fault` (a mistake of the program: a
missing field, an index out of range, division by zero, overflow, a wrong kind of value);
`out of fuel`; `out of memory`; `too deep`; `refused` (the program or the input breaks a limit
before it runs). A run that does not end `ok` changes nothing. Every ending has a numeric code;
the code, not an English sentence or a line number, is what is hashed. Text for the reader
travels beside it and is not part of consensus.

**Fuel.** One unit is one instruction of the box's machine, plus a charge for every operation
whose work grows with its data: copying a value in or out, comparing strings (by length),
sorting or listing keys (n log n), making a list or a record (by size). The price list is a
table in one file, with a version. Its test: for every instruction and built-in, the measured
worst time per unit on the slowest supported engine stays within a stated factor (to be set by
delivery 1, at most 20) of the ordinary time per unit. A price that fails this is a defect. The
factor is 10 (delivery 1) and stays 10 until the worst case is measured on more than one machine;
then it is set, never below 5 (the maintainer, 2026-12-17). **Fuel is a part of a run's meaning at
every point of it**, not only its total: since Era version 4 a program reads the fuel it has left
(`fuel()`) and may decide by it, so any engine must give the interpreter's fuel inside a run, at
every instruction, and a vector that reads it runs on every budget (named by the scale study's
checker, `blockchain/study/scale/engine/CHECK.md`).

**Memory** is counted in a unit that bounds bytes (a cell per element and per field is not
enough: the study took a process from 53 MB to 218 MB inside the default budget). Delivery 1
defines the unit and proves the bound.

**Limits are fixed numbers of the chain**, not arguments of the caller: source size, nesting of
source and of values, call depth, fuel per call, fuel per block, memory per call, size of an
input and of a result. A caller cannot ask for more. The study's values are the start (source
65,536 characters, nesting 64, call depth 200, result 1,048,576 characters). Decided with the World
in regions (2026-12-17): a look (a view run for the screen) has a fuel limit of 100,000 for one
thing; and, derived from the limits there are, the path grid of Era version 3 (1,048,576 cells)
bounds a region at about 460 units a side, and the fuel of a call (10,000,000) bounds how many
lands one run may join (true of the programs of row 9; with groups of programs a group is many runs
and its ceiling bounds it).

**What the language gains over the prototype**, each with its prices and vectors: reading and
writing the state a little at a time (below); calling another program of the registry, with the
fuel passed on and the depth counted; named entries of one program beside `main` (a thing's
program holds what it does and, in an entry that can only read and return a value, how it is
drawn: `docs/DESIGN.md`, "What is seen is made by programs too"); text length, joining and slicing; a sort with a total
order. Lists and records stay held by reference; the description given to AIs says so first.

**State.** A program does not receive the whole state and return a new one. It is handed a
store of keys and values and reads and writes single keys, each read and write charged by
size. A program of the size "mine" reaches only its owner's part of the store; what a "new
thing" or a "rule of all" may reach is declared with the program and is part of what its
validators judge. The writes of a run that does not end `ok` are discarded. From chain version 5 on (row 9a)
each key is written by one program only, the one whose full name it begins with, and another program's key is
read as the last block left it ("The World in groups of programs"); from chain version 6 on (row 9b) two programs joined by
a live link call each other's writing entries in one run.

**What a program may do with what is another's** (settled on 2026-12-15, after the review of
delivery 3 showed that a program reaching its caller's keys lets one participant empty another).
- **A program acts within its own reach, whoever calls it.** A call neither narrows nor widens
  it (this replaces delivery 2's rule that a callee acts within its reach intersected with its
  caller's). A program of mine reaches its owner's keys only, never its caller's.
- **A program knows who it is dealing with**: the participant who signed the order, and its
  immediate caller (that participant, or the program that called it). It decides by them.
- **What several participants hold in common** (balances, goods) is kept by programs whose reach
  is wider than one owner. Until validators exist (delivery 4) only the genesis installs such
  programs: the seed programs, the same for everyone.
- **A signer authorizes what a call may take.** An order may carry allowances: for a named
  program, an amount of a named thing. During that order's run, and only then, that program may
  consume up to the amount, through the box; nothing else of the signer can be taken by a
  program the signer did not call directly. The worst a call can cost its signer is what the
  signer wrote in the order.
- A call by name takes the version in force, or a fixed version when the caller asks for it.
- **A replaced version is retired unless its owner keeps it** (settled on 2026-12-15, after the
  review showed a faulty version paying out for ever). When a new version comes into force the
  one it replaces can no longer be called, by id or by number, unless the order that replaced it
  says to keep it; the owner may retire any kept version later, and a retired version is never
  brought back. A call that fixes a retired version is refused: a caller gets the version it
  asked for or nothing, never another. The text of every version stays in the registry.
- **No program reaches the chain's own records** (sequence numbers, the registry), whatever its
  reach declares and whoever approved it: the chain refuses it, not the validators.

**Versions of the box.** A program is identified with its language version and runs as its version did, whatever came
after: version 1 (delivery 1), version 2 (delivery 2: the store, reach, calls, entries, text and sort; its limits and
prices `LIMITS_V2`, `PRICES_V2`), version 3 (delivery chain-box-paths: version 2 and `path(grid, ask)`, the path search
built into the box; `LIMITS_V3`, `PRICES_V3`, every limit and price of version 2 unchanged), version 4 (delivery
chain-era-v4: version 3 and `fuel()`, the fuel the run has left, and the decimals `fcmp`, `fadd`, `fsub`, the game's
doubles [m, k] = m / 2^k with IEEE 754's rounding in integers; `LIMITS_V4`, `PRICES_V4`, every limit and price of
version 3 unchanged but one formula: a key looked up in a record pays a larger fixed part for each key compared, 80 in
place of 32, and its characters past the first 32 four times), version 5 (delivery chain-messages: version 4 and
`self()`, `exists(key)`, `send(name, value, carry)`, `sent(n)`, `stamp()`; another program's data as the last block left
it, a call that may write from one program to another refused, 219; `LIMITS_V5`, `PRICES_V5`, every limit and price of
version 4 unchanged), version 6 (delivery chain-links: version 5 and `link(name)`, `unlink(name)`, `linked(name)`,
`height()`, the placeholder `{slot}` in the reach of an entry; a call that may write runs along a link that stands, or of a
slot entry; `LIMITS_V6`, `PRICES_V6`, every limit and price of version 5 unchanged but `send`'s: its fixed part 1,200 in
place of 400, and the names of what it carries). A
chain names in its genesis the versions its programs may be written in: chain versions 1 and 2 run Era version 2 only,
chain version 3 (version 2 with Era version 3) Era versions 2 and 3, chain version 4 (version 2 with Era version 4) Era
versions 2, 3 and 4, chain version 5 (version 4 with messages) Era version 5 only, seeds included, chain version 6
(version 5 with links, groups and slots) and chain version 7 (version 6 with rules that have copies; nothing new in the language,
every price and limit of version 6) Era version 6 only: from version 5 on a new program is written in the newest version only. A chain made before a version keeps its heads. A program runs at its own
version's prices, whoever calls it.

## The chain

- **Registry.** An entry has a name that stays and parts with versions of their own (what it does;
  how it is drawn): a part is replaced by an approved proposal without the entry becoming another
  program, and the replaced versions are kept. Programs by id (the hash of the source, of the declared reach and of the language version), each with
  its size (mine, a new thing, a rule of all), its author, what it declares it reaches, and its
  state (proposed, home only, in force, replaced).
- **A call** is the only kind of order: participant, program id, input, a sequence number, a
  signature. A node checks the signature and the sequence, runs the program in the box with the
  chain's limits, and applies its writes if it ended `ok`.
- **A block** holds calls, proposals and votes, in order, with the digest of the state after
  it. Every node runs the block and compares the digest. (With the World in groups of programs,
  below, this is true of the common chain's block; a group's block is run by its producer and its
  jury.)
- **Rules that run by themselves** are programs of the size "rule of all" that the chain calls
  at every block, in a fixed order, each within its share of the block's fuel. A rule that runs
  out of fuel changes nothing in that block and the block says so. (With the World in groups of
  programs a program has turns of its own, in its group; a sleeping group is not run.)
- **Proposals and validators.** A proposal carries the program and what it declares. For "a
  new thing" the chain draws three validators from the block's own data; each returns a signed
  vote (approve, approve with corrected numbers, refuse with what is missing); 2 of 3 decide;
  corrected numbers take the median of the votes. A proposal names the programs it depends on and its
  author must hold the right to each. With three or more eligible validators besides the author,
  three are drawn and 2 of 3 decide; with exactly two, both are the jury and both must approve
  (a corrected number takes the more conservative of the two votes; the proposal says for each number which direction favours its author); with fewer the program is in force for
  its author only. A proposal waits for its validators; nobody is
  punished for an absence. A validator is replaced by a new draw only when another eligible
  validator exists and a day (in blocks) passed without its vote; it earns nothing and loses no
  deposit. For "a rule of all" every active participant votes; more than 2/3
  of them, and it comes into force at a block fixed by the vote's end plus a delay. A participant
  is active when one of its orders or votes is in a block of the last N blocks (N a constant
  standing for seven days). A rule in force is replaced by another vote; nothing made under the
  old rule is undone.
- **The validator's AI is behind an interface** (`judge(proposal) -> vote`). The chain never
  calls an AI: it receives signed votes. Tests use scripted validators.
- **The charter** (what validators judge by) is an entry of the registry, changed as a rule of
  all.
- **A new version** of a part may be proposed by any participant. A call to another program
  names it and takes the version in force, or names a fixed version. A proposal marked "same
  behaviour" carries test cases; every node runs both versions on them in the box and the
  proposal goes to validators only if every ending, result and written key is identical. A
  change of the view alone goes to three validators whatever the program's size.
- **Review**: any participant asks for a review of a program in force, paying the price of a
  proposal, returned if the new jury changes the program and kept by the chain if not;
  validators are drawn again. No limit on how often.
- **$FABER**, the chain's one currency, of the game only (`docs/DESIGN.md`). The chain creates a
  fixed amount for each valid vote of a concluded judgement; a proposal costs an amount; balances
  move between participants by a seed program. A participant leaves a deposit to be a validator
  and the draw is weighted by deposit, not by the number of keys. A vote that a review confirms
  wrong, or a wrong vote on a planted test proposal, takes a part of the deposit. A new
  participant starts with a small amount that is locked: it can only be a deposit, and becomes
  free currency after a number of correct judgements. The weight of a deposit in the draw has a ceiling.
  Planted proposals are earlier proposals whose outcome a review confirmed, shown again
  unannounced. The amounts are an entry of the registry, changed as a rule of all;
  they start as: a valid vote 10, a proposal 10 for each validator of its jury (30, or 20 with a jury of two), the smallest deposit and the starting amount 100,
  the cut for a wrong vote 20, the ceiling of a deposit's weight 1,000. Decided with the World in
  regions: a proven false digest of a region's run costs the whole deposit, of the producer and of
  every juror who signed it; jurors of runs are not paid, so it adds no point of creation.

## The World in groups of programs (decided by the maintainer on 2026-12-22; reads and messages built, row 9a; links, groups and slots, row 9b; run by every node still)

The study of a World organized by programs (`blockchain/study/programs/REPORT.md` and its check) asked
again what the World is computed by; the maintainer's answers are `blockchain/study/programs/DECISIONS.md`.
The unit is the program, no longer the region of one land. Where "The World in regions", below, says
otherwise, this section holds. It came with two new versions of Era and of the chain (5, reads and messages; 6, links,
groups and slots): a chain of versions 1 to 4 and its programs stay as they are.

- **The unit is a program and the keys it owns.** Each key has one owner, a program, and only that
  program's code writes it. A player's land is programs the player links as they like.
- **A program reads another's data as the last block left it**, by a read or through a reading entry of
  the other program (a pure call). Neither ever joins the two, whoever else is linked, so what a program
  computes does not depend on who else is in its group.
- **A message** is applied by its receiver in the next block, before the receiver's own turns, in the
  order (block sent, sender, number). The chain, not the sender, says who sent it and to whom. The state
  it meets is two blocks newer than the one its sender read, so it carries its own conditions (a limit
  price).
- **A block's messages for one program are applied in runs of bounded size.** A run that faults has
  changed nothing, and its messages are applied again, each in a run of its own: only the bad one is lost.
- **A program states the size of its queue and the most it takes from one sender a block.** What is past
  either is refused. The sender pays for the applying.
- **A live link is the only way two programs run together.** One asks, a rule of the other accepts, and it
  stands from the next block. Either side closes it at any block, and it closes by itself after a few
  blocks without use. A call that may write, along no link that stands, is refused; the caller sees the
  refusal and decides (most will send a message). The chain never turns a call into a message by itself.
- **A group is the programs joined by links that stand, and it has a ceiling.** Links are taken oldest
  first; one that would pass the ceiling does not stand. So a newcomer takes no place from a group that
  stands, but a program that accepts a stranger before its own mates gives their places away.
- **A group has a budget of fuel a block**: each program brings its own, the group has their sum up to a
  ceiling, and is charged what its runs spend, not the share they reserve. Who accepts a live link accepts to pay for the
  other: a heavy member uses the others' room, and when there is none the whole group slows (measured: every member at
  100 % while there is room, all at 46 % when not; on the chain, where the work comes as its owners' orders, the author gives each
  signer's first order its turn, so the heavy one alone fell to 45 %). **When a group's work does not fit, only that group runs slower**;
  each program counts its own turns, and no program outside loses one.
- **Goods that change hands are keys of one program that keeps them.** A transfer is a message to it. A
  message never carries goods (in the checker's toy of the rules, 1 sword became 2).
- **A program meant for many takes its writes by message, or by a slot for each caller.** The charter tells
  the validators to refuse one that does not; the ceiling is the net.
- **One rule, a copy for each player** (decided by the maintainer on 2026-12-22, after row 9b; built, row 9b2: chain version 7). What a land
  is made of is the same text for every land: a rule of all, of which each player has a copy with keys, links, messages and a
  budget of its own. Only a vote of all changes the text, and it changes in every copy at the same block. The player is the owner of the
  copy for what the chain asks an owner for (the lanes of the budget, the places of a queue, the order `unlink`), never of its text.
  Why chain version 6 does not do (measured, `NOTES.md`): two of the chain's own programs cannot have one text (one id), and they
  have no owner, so five strangers whose orders it refused took 4 turns of 12 from a land; a program of its player's keeps all 12, but its
  owner replaces its rules with one order, with no vote and no jury.
- **A land's turn is asked by its player's node** (decided on the same day): one signed order a block. With nobody awake the land
  stands still: nobody works in it and nobody starves. In a fight the other side may ask for that turn too, so nobody freezes a
  land to escape. The chain gives turns by itself only to the few rules of all that run at every block.
- **A fight between two lands goes by message** (decided by the maintainer on the same day, after row 9b2; built, row 9d). Each land computes
  its own units, wherever they stand, and sees the other's things as the last block left them. What it does to them (a hit, goods seized, an item
  taken from another's node) is a message, which the other applies in the next block and which carries its own conditions. So no enemy
  spends a land's budget, nobody ends a fight by closing something, any number of lands may fight at once, and two lands that meet never join in a group. The
  cost: a blow lands a block later, and a fight does not end as today's would to the unit (two units may kill each other). Nothing changes in the chain.
  Not taken: a live link while they fight (blow by blow as today, but the attacked land must accept anyone, who then spends its budget and its mates', and its
  owner ends the fight with one order; it asked for a chain version 8 first); the attacked land computing the whole fight (its budget pays for its
  attackers' units, and a fight outside every land has no one to compute it).
- **What it gives and what it costs**, measured on synthetic programs, on one machine, with no network and no
  jury: on the mix that stands for today's game, 10,000 programs with a ceiling of 16 leave the busiest node
  at 17 % of its second at the factor 10, where one group of everything takes 3,108 %. A player who owns
  about 100 programs of that mix fills a node (95 %, with its jury work). One program that everyone writes
  to stops near 30,000 small messages a block, and the keeper of goods near 20,000 trades. A value read from
  another program is one block old, a message one block late, a trade through the keeper two.
- **Kept from "The World in regions"**: the jury of 3 on every block (of a group), the seed of its draw, the
  cut of the whole deposit, needs and timers computed when read, the screen running the rule ahead, the
  Chromium family only, the margin, the fuel limit of a look.

**Questions of the two last studies still to be answered**, each before the row that needs it (P: section 9 of
`study/programs/REPORT.md`; F: section 8 of `study/fuel/REPORT.md`):

| Before row | Question |
|---|---|
| 12 | F3, the factor as one number or two; F6, what ties the fuel of a block to the second |
| 14 | P12, whose digest |
| 16 | P11, where messages travel |

Answered on 2026-12-22, for row 9b (built): **a group's budget** (P7, F1 and F2, asked for groups), the bullet above.
Answered on 2026-12-22 (`study/fuel/DECISIONS.md`), for row 9a: **a new program is written in the newest
version of the language only**, from the chain version of row 9a on, and programs in force keep theirs (F4);
**the corrected prices come with the WebAssembly engine**, row 13, measured on it and attacked before, so the
version of row 9a keeps the prices of version 4 for what version 4 can do (F7).

Measured on 2026-12-31, before row 13 was started (24 lands, 120 blocks replayed in Node): running instructions is 14 to 24 % of a block's time, so an
engine that ran them in no time would make a block 1.2 to 1.3 times faster. Reading stored values as text and SHA-256 are about half of it. The maintainer put row 12d
before row 13 for this. With row 12d built, running instructions is a quarter of a block, so such an engine would make it 1.3 times faster at most.

Answered on 2026-12-31, for row 13: **how a run that does not fit goes on** (P8, which is F5): as today. A program keeps its own reserve, stops
where it may and goes on in the next block; the box does not carry a run over, so no engine has to write down a suspended run. Carry-over may
come later, as a new version.

**To settle inside the delivery named**:
- Row 9a: settled ("Open, to settle inside the delivery named", its entry "Row 9a").
- Row 9b: settled (the same section, its entry "Row 9b").
- Row 9b2: settled (the same section, its entry "Row 9b2").
- Row 9c: settled (the same section, its entry "Row 9c").
- Row 9d: settled (the same section, its entry "Row 9d").
- Row 9d2: settled (the same section, its entry "Row 9d2").
- Row 9d3: settled (the same section, its entry "Row 9d3").
- Row 9d4: settled (the same section, its entry "Row 9d4").
- Row 9e: settled (the same section, its entry "Row 9e").
- Row 9e2: settled (the same section, its entry "Row 9e2").
- Row 10: settled (the same section, its entry "Row 10").
- Row 11 was cut in two on 2026-12-24 (agreed with the maintainer): what a land builds and makes on its own ground, which no other land has a part in (11a), before what lands
  exchange (11b). Text that says "row 11" of building means 11a, of the market and the keeper of goods 11b.
- Row 11a: settled (the same section, its entry "Row 11a").
- Row 11b: settled (the same section, its entry "Row 11b").
- Row 11c: settled (the same section, its entry "Row 11c").
- Row 14: how the two minutes for objections apply to a message, which its receiver applies in the next block.
- Row 18: nothing yet bounds how old the values of a program whose node is away may be.

## The World in regions (decided by the maintainer on 2026-12-17; not built)

**Since 2026-12-22 the unit is the group of programs, not the region of one land** (the section above). What
is said here of a region's run, block, jury and sleep holds for a group's; the points marked replaced do not hold.

The scale study (`blockchain/study/scale/REPORT.md`, its three fronts and their checks) asked how the
World holds many players on one planet; the maintainer's answers are `blockchain/study/scale/DECISIONS.md`
(D1 to D15). Where they differ from the study's recommendation, they hold. What follows is decided; each
part is built by a delivery of the table below, with its test.

- **Regions of one land** (replaced on 2026-12-22 by programs and their groups: a node runs the groups of
  its player's programs and those it is drawn to check). The World is computed by regions; a region is one
  land and the ground around it. The player's node runs its own region; a node also runs the regions joined
  to it by a fight and those it is drawn to check. What stays: the common chain (deliveries 3 to 6: registry, orders,
  proposals, votes, review, $FABER) stays one chain that every node runs.
- **A region's block** is run by its producer, the player's node, and run again by a jury; what
  leaves the region (loot carried home, goods sold, knowledge) waits two minutes for objections. A
  region's rule runs while the region is awake, on a share of its own.
- **The jury of runs: 3 on every block of a region**, drawn by deposit (`drawByDeposit`) among every
  node with a deposit. A juror runs the block again and signs the digest it finds: it needs no AI,
  and it is not paid; it is a duty that goes with the deposit. One honest juror stops a false
  result. Proposals stay judged by drawn AIs, as above.
- **The seed of that draw is out of the producer's reach**: something the producer can neither choose
  nor know when it fixes its result. The draw of proposals ("whoever orders a block has some power
  over a draw", accepted in delivery 6) is not acceptable for runs: the study's checker found a jury
  of accomplices for a block's author in 0.1 s. A requirement, **to be designed and attacked before
  the jury of runs is built**.
- **The cut for a proven false digest** is the whole deposit, of the producer and of every juror who
  signed it.
- **The state digest** is one for each region, and a tree of the regions' digests on the common chain.
  (By program or by group: question P12, open.)
- **A fight across a border joins the regions** (replaced on 2026-12-22 by the live link and the ceiling of a
  group; a peaceful crossing is a message between programs, and carries no goods): while they fight they are run as one, the tick sees
  the neighbour's units in a border zone, and a ceiling limits how many lands may be joined (the fuel
  of a call bounds it today). Peaceful crossings are messages between regions.
- **Needs and timers are computed when read** (a value and a rate), not ticked; walking and work
  stay ticked.
- **The far view's summary** of a region, its ground and its buildings, is checked state, remade only
  when they change; where the units are stays a look, which nothing checks. A look has a fuel limit of
  100,000 for one thing. (Of a program or of a place, now that a region is not the unit: not studied.)
- **A region whose only player is away**: while the World is small the common chain keeps a
  compressed copy of the sleeping region's state; past a measured size the keeping passes to the
  region's last jurors (300,000 lands would be about 4 GB on every node).
- **The screen runs the rule ahead** for the player's own units, so an order shows at once. Its
  known cost, measured by the study: the cheapest form was off by more than a unit in 12 % to 17 % of
  the unit-seconds of a busy scene, so a visible correction must be handled, and the node does that
  work again when the block comes.
- **Browsers: the Chromium family only.** The World on the chain supports Chrome and the browsers of
  its family; Firefox is not a node of it, and every limit is planned on Chromium's figures. The
  Firefox investigation of the study (its step 2) is dropped. The published game of stage 2 is not
  this chain and keeps Firefox until the game moves onto it (row 12).
- **The margin**: the price test's factor stays 10 until the worst case is measured on more than one
  machine, then it is set, never below 5 ("Fuel" above).
- **New things of the chain, not built** (messages between programs are, row 9a; links, kept as chain state with their age, row
  9b): a group asleep and awake; the hand-over to a juror of a group's state
  under its digest, with the links that stand.
- **Open, not settled by the study**: who orders the blocks, of the common chain and of a region; one
  person holding many keys, **urgent** now (with juries of runs, many keys also buy seats on one's own
  jury; delivery 6's open point below); the network at this scale (no delay of it was measured).

## Deliveries, in order

Each ends with `npm run test:chain` green in Node and Chromium (Firefox left the chain's tests with
delivery chain-era-v4), and is usable alone.

| # | Delivery | It is done when |
|---|---|---|
| 1 | **The box.** Era version 1: compiler, machine, price list, memory unit, limits, numeric endings, in a worker | The study's five samples and its 106 attack runs give one result in the three engines; the three faults the study found in candidate A (string comparison, a cell is not a byte, budgets above the host's limits) each have a vector that fails on the prototype and passes here; the price test holds |
| 2 | **State and calls between programs.** The store, declared reach, `call` | A program moves goods between two owners only through keys it declared; a write outside its reach is a fault; fuel and depth pass through calls |
| 3 | **The registry, signed calls and blocks.** A program of mine | Three nodes in memory run 1,000 blocks of calls and agree on every digest; a node with one changed price disagrees at the first block that uses it |
| 4 | **Proposals and validators.** A new thing | Scripted validators approve, correct and refuse; the draw is the same on every node and cannot be steered by the proposer; too few validators leaves the program at home |
| 5 | **A rule of all.** The vote, the delay, activation; rules called at every block; the charter | A rule replaces another at the agreed block on every node; a node that missed the vote and syncs later reaches the same state |
| 6 | **Review and $FABER.** Balances, the reward of a vote, the price of a proposal, deposits, the draw weighted by deposit, the cut for a wrong vote, planted test proposals. Built in two halves: $FABER first (balances, rewards, prices, deposits, the draw by deposit, the locked starting amount, the amounts), then review, the cut and planted proposals | A reviewed program changes from a block on and what was made under it follows; the total of $FABER equals what the chain created minus what was cut, on every node; splitting a deposit over many keys does not raise the chance of being drawn; a starting amount cannot be moved or spent before its judgements |
| 7 | **Today's game as programs, measured.** The game's rules written in Era, outside the game, with the game's own scenarios as the reference (built: movement and combat, work and needs; building in row 11a, the market in row 11b) | Each family (crafting, gathering, needs, building, market, movement, combat) gives the results of `sim/` on recorded games; the time of one block with 24 lands is measured in the three engines |
| 8 | **Era version 4 and prices version 4** (built: delivery chain-era-v4). `fuel()`, the decimals `fcmp`, `fadd`, `fsub`, every lookup of a long key priced by its length; the game's tick counts by the fuel it has left | The vectors in Node and Chromium; every fuel budget of the programs that read `fuel()`; the price test with the checker's two cases; the game's liveness tests on the new count; every recorded situation and the comparison beside `sim/` as before |
| 9 | **The game's state by region** (built: delivery chain-game-regions; rows 9c to 9e cut it again by program): positions local to a region, one key a thing, a digest a region, the walk grid a region's own; one node still runs all 24 lands | The recorded situations against `sim/`, as today; the fuel and share of a region of one land, the bytes of its state |
| 9a | **Programs that meet by reading and by message** (built: delivery chain-messages): a new version of Era and of the chain. One program writes each key; a read and a reading entry of another program on the last block's data; messages stamped by the chain, applied in the next block in runs of bounded size with retry; the queue's size and the limit a sender; the sender pays. With them the gaps of Era the study found: a test for a key that is not there, a program's own name, a reach for each entry | The study's populations give one World with the programs run in any order, in Node and Chromium; the checker's attacks as tests: a bad message a block loses only itself, a flood costs its receiver only the few messages that the limit a sender admits, whatever its size, a message past the input's limit of a run is not lost |
| 9b | **Live links and groups** (built: delivery chain-links; every node still runs every group): a link asked, accepted, closed by either side or by disuse, kept as chain state with its age; the group's ceiling, oldest links first; the refusal the caller sees; the group's budget; a slot for each caller | Groups run apart and everything in one run give one World; no group passes the ceiling; a stranger's newer links change nobody (the checker's case: 0 of 105) |
| 9b2 | **One rule, a copy for each player** (built: delivery chain-copies): chain version 7. A rule of all that declares it has a copy for each participant, each with its own keys, links, queue and budget; its text changed by a vote of all alone, in every copy at one block; the participant its owner for budgets, queues and `unlink`; a turn asked by an order, by its owner or by a partner | Two copies of one text never write each other's keys; strangers' refused orders take no turn from a copy's owner (chain version 6: 4 of 12); its owner cannot change its text; a vote changes every copy at the same block on every node, links standing; the groups run apart and in one run give one World with copies among them |
| 9c | **A land as a program** (built: delivery chain-lands): the state and rules of row 9 cut again by program, for what happens inside one land: a rule with a copy for each player (row 9b2) that holds its units, ground, buildings and goods; its ten ticks a block in one run, asked by its player's order; orders, crafts and weapons | The recorded situations in which no land touches another (`start`, `gather`, `craft`, `hunger`, 24 lands each, and the lands of `long`), equal to `sim/`; the fuel of a turn of a full land inside a program's budget, beside row 9's; a stranger's order changes nothing and takes no turn |
| 9d | **Lands that meet: fights and raids** (built: delivery chain-fights), by message (decided, "A fight between two lands goes by message"): units on another's ground, blows and shots at units and buildings, retaliation, traps, what is seized and what the dead drop, the truce, an enemy who asks for the turn | The seven recorded situations in which lands fight, against `sim/`, later by the blocks the model says and each difference stated by its test; no good made or lost whatever message is refused, late or lost; an attack that gives an enemy nothing of the land's budget and no way out by standing still; the fuel of a block of 24 lands beside row 9's |
| 9d2 | **An inbox that says who may write to it** (built: delivery chain-inbox): chain version 8, the language as it is. A program names the programs whose messages it takes; the chain refuses the rest before they take a place or fuel of its. A land takes those of lands alone | A flood of many owners' messages to a land changes no block of a fight, and strangers' long values none of a land at peace; a copy of a participant without a land can send nothing; the recorded heads of chain versions 1 to 7 and every vector as they were |
| 9d3 | **A part of the fuel for messages for the rules of all** (built: delivery chain-mail-share): chain version 8 still, since nobody uses it yet. Half of what a block sets aside for messages goes first to the rules everybody voted and their copies, the other half at least to all other programs; what one does not use the other may | The messages of programs that write to themselves, of one owner or of many, change no block of a fight; nor does a World at war keep other programs from their half; nobody waits for ever; chain versions 1 to 7 and every recorded head as they were. The orders that feed such programs could still delay a fight: row 9d4 |
| 9d4 | **Orders in turns when a block cannot hold them** (built: delivery chain-order-turns): the author's choice alone, on chain version 8. While all that waits fits, first in, first out, as before; when it does not, and for eight blocks more, the first order of every participant comes before the second of any | One owner's orders, however many wait, change no block of a fight and delay no other participant's first order by more than the block that is full; no block already made is refused; every recorded head as it was; the tests that measure time or memory run apart from the others, with the same limits; then `chain-fights` passes |
| 9e | **Another's ground** (built: delivery chain-grounds): what is gathered from another land's nodes and on the ground of nobody (the crater, lands not claimed, the wild), by message | Made situations beside `sim/` (no recorded one has it), later by the blocks the model says; no good made or lost whatever message is refused, late or lost; two lands at the last item of a node: one gets it (which one, and what the other has of a whole node: row 9e2) |
| 9e2 | **Rivals at a node** (built: delivery chain-rivals; from node to node on a keeper's ground: row 11c): units of several lands at one node share it about as in the game, by who works there and for how long, and no participant's name gives an advantage | Beside `sim/`: two equal rivals, one against three, one that comes later, a bush over many growths: shares within the stated bound of the game's; over many nodes neither name has more; all goods counted; a land alone at its node pays nothing more |
| 10 | **Needs and timers computed when read** (built: delivery chain-needs); a walker's track, under a key of its own and not in its record (the entry "Row 10" says why); a turn in which nobody does anything writes no unit | Needs equal to the game's at every tick checked, in Node and Chromium; the track within 0.0045 of a unit |
| 11a | **Building as programs** (built: delivery chain-building; the third part of row 7): parts placed and removed, what rested on a lost part falls, stations, trees and bushes planted and nodes removed, units recruited, dismissed and the wanderer | Made situations beside `sim/` (no recorded one builds), equal but for what the model says; the same placements taken and refused as in the game, away from ties of rounding; no good made or lost; a land under attack still falls when what holds it is destroyed, also when its owner stands still |
| 11b | **The keeper of goods and the market as programs** (built: delivery chain-market), written to by message (until 2026-12-22: the market on the common chain); with them blueprints, which are kept and traded there, and the moving of a stockpile | Their recorded games against `sim/`, a trade later by the blocks the model says; no good made or lost (the checker's toy as a test) |
| 11c | **A fair part for the visitor and the raider** (built: delivery chain-fair): the lead a keeper's units had over a visitor's from node to node (left by row 9e2), and the goods a seller could keep from raiders behind older offers of cheap ones (left by row 11b) | Beside `sim/`: in a grove of full trees with 3, 6 and 12 units a side a visitor has at least 40 % (the game: 47 to 48 %), no case worse than before; no good made or lost whatever message is refused, late or lost; the raiders of a block have the most valuable goods the seller has, whatever it offers in that block and whoever's message comes first |
| 12a | **A land is claimed; names; notices** (built: delivery chain-claims): a participant without a land asks for one, the plot is drawn by lot, and its land begins as the game's does; the names of players and lands, a land's description and colour; what a player is told | From a World where nobody holds a plot, 24 participants come to hold the 24; the lot is even and nobody who asks can steer it; a claimed land goes on as the game's with the same places; no node or good is made or lost when a plot's nodes change keeper; the notices of the recorded situations are the game's, later by the blocks the model says |
| 12b | **A land given up** (built: delivery chain-absent): whoever stays away loses the land as in the World of today (an empty one after 30 minutes, a built one after 7 days); the plot returns to the draw, and the participant may claim again | The next holder of a plot finds nothing of the last one's, nor does a participant that claims again of its own; no good or node is made, and what was granted to others is still theirs; what others had under way with the land that is gone ends by itself; all of it whatever message is refused, late or lost, and with nobody's order |
| 12c | **The game moves onto the chain**, in six parts, 12c1 to 12c6 (the plan of 2026-12-26, below the table). `sim/chain.js` and the rules are replaced in the game; the test World of 24 lands, every node running every program; a new World starts | The verification suite of the game passes on the new chain, in Chromium (row 12c6) |
| 12c1 | **The ground from the World's seed** (built: delivery chain-terrain): a World makes itself from its genesis, by its own programs and with nobody's order: the numbers, the walk grids, the ponds and the nodes of the wild and of the crater | Any node, whoever authors the blocks, makes the same World from the genesis alone, in Node and Chromium; the ground follows the game's rules and equals, key by key, what the setup of the tests writes from the same places; no order before, during or after changes it; 24 participants fill it by claims alone |
| 12c2 | **Who writes the blocks** (built: delivery chain-keepers): the author by lot among the lands awake, for 60 blocks; a silent one replaced; one of two branches chosen, and a node that moves to it; blocks no longer needed let go; the pace of a block a second; the return after an absence | Several nodes in simulated time, with falls, cuts of the network and liars: one chain at the end, no block signed out of turn accepted, no branch of the future; a node's memory stays within a stated bound whatever the World's age |
| 12c3 | **The World in the shapes the page and the AI know** (built: delivery chain-page): the state of the chain as the messages of `SPEC.md` (land, units between two blocks, nodes, market, events, notices); every command of the page and every tool of the AI as signed orders, with the reason of a refusal in words | The same commands and tool calls on the game's World and on the chain, in memory: the same answers, but for a stated list |
| 12c4 | **Playable in one tab** (built: delivery chain-tab): the page and the AI's helper on a World of the chain that this tab alone keeps; saved and opened again | Played in Chromium by scenarios: gather, craft, build, fight, trade, an AI linked; a reload loses nothing |
| 12c5 | **Playable among several tabs**, in two halves, 12c5a and 12c5b (cut on 2026-12-28, before it was started) | Both halves |
| 12c5a | **The relay keeps the last copy and runs its blocks** (built: delivery chain-shelf): the shelf of row 12c2 beside the project's relay, on the disk of the relay; it takes a copy only after it ran the blocks from the copy before; its own second in its answers, a number that never goes down, bounds on what one sender may put, the maintainer's way to put a copy back | Real nodes in simulated time against the shelf as the relay runs it: the cases of "What it does not close" (row 12c2) become tests that hold; the same on the local Worker, stopped and started again |
| 12c5b | **Several people in one World** (built: delivery chain-world): the page's node on the relay link and that shelf: the pinned genesis, a newcomer, a claim, chat, leaving, coming back, the World asleep, the clock the computer's own again | The World's scenarios (`world`, `one-world`, `ai-world`, `cloud`) on the new chain, in Chromium |
| 12c6 | **The move**, in four steps, 12c6a to 12c6d (cut in three on 2026-12-29, before it was started; the second in two on 2026-12-30, before it was) | All four |
| 12c6a | **The chain stands without the game** (built: delivery chain-records): the game's numbers and texts get their home in `blockchain/game/`; every test, tool and scenario of the chain that compares with the game compares with results recorded from it | The chain's tests and scenarios pass in a copy of the repository without the game's rules, with as many comparisons as beside the live game, and find the same planted faults |
| 12c6b | **The site on the chain** (built: delivery chain-site): `npm run build:site`, `npm start`, the Worker and the helper are the new World's; the site holds nothing of the old game, which can still be built and started by name for the scenarios that play it | The site as it is built, from the development host and from the local Worker, in Chromium: two players and an AI; every scenario of the old game as before |
| 12c6c | **The scenarios on the chain** (built: delivery chain-scenarios): every scenario of the game plays the new World, check by check; those that fail when the chain's fill the cores are mended | Every scenario of the game, on the new chain, in Chromium; no check gone without its place in a list |
| 12c6d | **What was there before goes** (built: delivery chain-move): `sim/`, `server/` and all that only they needed are deleted, the programs of row 9 too; the documents speak of what is | The full `npm run verify` and `npm run test:all`; nothing names a file that is gone |
| 12d | **Stored values and digests, faster** (built: delivery chain-faster; added on 2026-12-31, before row 13): what a stored text reads as is kept, so that a run neither reads it twice nor again when it has not changed, and the box's SHA-256 does less work for the same digest. No program, price, limit, number or format changes | Every vector and every recorded head as before, in Node and Chromium, and the World that `cloud/world.json` pins still begins alike; a run never sees what another did to a value; the kept texts are bounded in characters; blocks of 24 lands replayed from a copy take at most 1/1.3 of the time they took at commit `4ca5ce8` |
| 13 | **The WebAssembly engine** (not built), a certain delivery right after row 12, with the version of the language that corrects the prices (F7) | Every vector gives the interpreter's result, ending and fuel, inside a run too (on every budget), in Node and Chromium; the faults the study found in candidate B have vectors; the price test, with the cases of the fuel study's checker, on the new list, attacked by someone who did not write it |
| 14 | **A group's run checked by a jury** (not built; not before the seed of its draw is designed and attacked): the hand-over of a state under its digest, with the links that stand, the run again, the draw with its new seed, the cut | Nodes in memory: a planted false digest is stopped by one honest juror; the checker's seed-grinding probe finds no friendly jury |
| 15 | **The common chain as a tree of the digests** (not built; of programs or of groups: P12) | A node checks its own branch only; a false child is refused |
| 16 | **Messages between nodes** (not built; until 2026-12-22: crossing a border in peace, a unit, goods, a shot as messages): the messages of row 9a when sender and receiver run on different nodes | The scale study's peaceful crossings, equal unit by unit but for the message's block; a receiver and its jurors can prove a message was sent; a forged one is refused |
| 17 | **Groups that form and part between nodes** (not built; until 2026-12-22: fights across a border, the border zone in the tick): who runs a new group, the hand-over when a link starts and ends to stand | The scale study's five battles equal at every tick once the link stands; the checker's raid sent as a plain move gives the one-world result; `busy` against a new reference with the path limit a region's |
| 18 | **Groups asleep and awake** (not built): the compressed copy on the common chain while the World is small, its last jurors' past a measured size | A group sleeps, its player's node is lost, it wakes from the kept copy under its digest; the queue of a program whose node is away stays within its size |
| 19 | **Over the real relay** (not built) | `npm run test:real`: two machines' groups, a jury, a join, a lost message |
| 20 | **Views** (not built): values in and out, run on change, the fields they declare, the fuel limit of a look, scenes sent to the page in pieces; the screen running the rule ahead | One look gives one scene in Node and Chromium; a look that loops ends at its limit |
| 21 | **Lookers and the far view** (not built): following by drawn fields, a summary of ground and buildings as checked state (of a program or of a place: not studied) | A looker's picture equals the state under its digest |
| 22 | **The planet** (not built; here a region is a place of the map, not a unit of computation): regions named by a tree of quarters, the ground program answering a grid, a region opened when first reached | Positions never leave a region's frame; the ground the same in Node and Chromium |

Row 12 was cut in three, 12a to 12c, on 2026-12-25, before it was started: claims, names and notices can be tried beside the game without its client, and a plot that returns to the draw
touches every keeper's keys, which is a delivery by itself. "Row 12" in older texts is 12c where they speak of the game's move, 12a or 12b where they speak of claims and lands given up.

Row 12c was cut in six on 2026-12-26 (approved by the maintainer), before it was started; 12c5 in two and 12c6 in four later. 12c1, 12c2 and 12c3 do not depend on each other; 12c4 needs 12c1 and 12c3, 12c5 needs 12c2 and 12c4, 12c6 closes. What was measured for the plan (AMD Ryzen 9 5900X, Node 26, the two
recorded scenarios of 24 lands of 3 settlers and of war): a node checks a block in 31 to 34 ms in the median and 53 in the worst (the game's chain: 5 to 6); a block is 11,800 to 15,100 characters (the game's: 1,400 idle, 7,300 busy); the state is 1.1 MB, 0.2 deflated, and opens in 0.1 s.
So an hour of absence takes about 2 minutes to run again and six about 12, and today's 48 MiB of history hold about 70 minutes. A node keeps in memory the text of every block since its snapshot, and one fixed participant authors them all: row 12c2.
**How a node comes back after a long absence** (decided by the maintainer on 2026-12-26): it runs the blocks again up to about an hour; past that it takes the state that more than half of the lands awake name by its digest (since 2026-12-27: the last copy, below), and tells the player (until now only a newcomer trusted
so). **What becomes of the rules in `sim/`** (decided by the maintainer on 2026-12-26): row 12c6 deletes them for good, out of the site and out of the repository. Before that, in the same row and not earlier, every test and tool of the chain that compares with them compares with results recorded from them instead.
**One World, by its last copy** (decided by the maintainer on 2026-12-27): two groups must never play on in two Worlds. The relay keeps the last copy of the World, signed by the players, and the driver goes on from it alone (row 12c2, "The copy and the line"); the relay's side of it is built in row 12c5. There the relay also runs the blocks of a copy before it takes it (decided by the maintainer on 2026-12-27, when one lying land was seen to put a false World in the place of the true one): a state that is not what the blocks give is refused, whoever signed it and at whatever hour. It checks; it chooses nothing and plays nothing. If the measure of it on the relay shows that it does not fit, the question goes back to the maintainer. No World is opened to players before that. Without the relay the World waits: it is not played on over the public relays.
**Does the check fit on the relay?** (measured on 2026-12-28, before row 12c5a was started; Cloudflare's own engine on this computer, `wrangler dev --local`, workerd of wrangler 4.173, AMD Ryzen 9 5900X; a World of 24 lands at work, 8,470 orders in 360 blocks.) Opening the World from a copy 0.24 s; 28 ms a block, so 1.7 s for the 60 blocks of a copy and 3.4 s for 120; 39 MB held, and it runs in a heap of 64 MB (not of 48). The 60 blocks are 0.77 million characters, 0.2 MB deflated; the state 1.1 million, 0.2 MB deflated.
Cloudflare gives an object 128 MB and, on the Paid plan, 30 s of computing for each request (up to 5 minutes when asked for): it fits, with room for a slower processor. **On the Free plan it is not known**: the page of the Durable Objects' limits says 30 s and names no plan, and also that they have "the same per invocation CPU limits as any Workers do", which are 10 ms there; one block alone takes 28. Only a published Worker can show it, so it is settled with the maintainer before the new World is published, not by this row.
**One person with many keys** (decided by the maintainer on 2026-12-26): the World opens to all with no limit and no price on keys, and the page says that one person may hold several lands (rows 12c4, 12c5). Row 12c5 still checks whether the network, which hears registered lands alone, already keeps orders of keys without a land out of the blocks.

Rows 8 to 22 replaced, on 2026-12-17, rows 8 (the WebAssembly engine, only if delivery 7 showed the interpreter does not
fit) and 9 (the game moves onto the chain) of 2026-12-15: they are the order of construction of the scale study (its section 5)
as the maintainer changed it. Its step 2 (Firefox over a long run) is dropped, and its step 16 (the WebAssembly engine, only if
a measurement asked) is row 13. Row 14 must not start before the seed of its draw is designed.

Rows 9a, 9b and 9c were added on 2026-12-22, after the decision that the unit is the program; the other rows
keep their numbers, which code, notes and studies cite. The maintainer confirmed their place, before row 10 and
before the game moves, on the same day. The reason: what a program sees when it reads another, and how two
programs change each other, is part of the meaning of every program. Settled after row 12, it would change
under programs that players' AIs had already written. The cost: the game reaches the chain three deliveries
later. (The order not taken: rows 10, 11 and 12 on the programs of row 9, and 9a to 9c after them.)

Row 9b2 was added the same day, when row 9c was about to start and chain version 6 was found to have no safe way to give
every land one text (the two bullets of "The World in groups of programs"). (The orders not taken: row 9c on chain version 6 with one of the
chain's programs a land, the copies before row 12; a land as programs its player installs and may change.)

Row 9c was cut in two, 9c and 9d, the same day, once the maintainer had decided how lands fight: it was too much for one delivery, and the
recorded situations fall apart in the same place. In `start`, `gather`, `craft` and `hunger` no unit of the 24 lands leaves its land's own ground;
in `long` those of 3 do, and touch nothing of another; the other seven have fights.

Row 9d was cut in two, 9d and 9e, on 2026-12-23, before it was started, for the same two reasons: in the seven situations with fights no unit
takes anything from a node of another's ground (measured), so fights have the game's recordings to be compared with and another's ground needs
situations of its own; and both rest on one way of handing goods from one land to another, which 9d builds first, for what is seized.

Row 9d2 was added the same day by the maintainer, when row 9d was built and one hole in it was found to close only in the chain: whoever makes many keys fills
a land's inbox and shields it from every blow (the entry "Row 9d" below). It comes before row 9e, which uses the same messages. Row 9d3 followed for the same reason (the
maintainer, the same day): its verifiers found that programs that write to themselves fill the block's fuel for messages, and every blow waits. Row 9d4 followed it in the same way: one owner's waiting orders still filled whole blocks, and the lands' turns waited behind them. Row 9e2 was added by the maintainer when row 9e was built (2026-12-23): its verifiers, playing two rivals, found that one had a whole node and the other nothing.

## Open, to settle inside the delivery named

- Delivery 1: the memory unit; the factor of the price test; whether the machine stays a stack
  machine or becomes a register machine (the study expects 2 to 3 times the speed).
- Delivery 2, settled (`NOTES.md`, "Blockchain: state and calls"; `blockchain/LANGUAGE.md`): a
  declared reach is `{read: [...], write: [...]}`, patterns that are one key or a prefix ending in
  `*`, with the placeholders `{owner}` and `{input.NAME}` (`{caller}` was removed by delivery 3: a
  reach does not follow who calls); a callee acts within its own reach (delivery 3 replaced the
  intersection with the caller's, "The box" above). A call may fail softly only through `attempt`,
  and only for a fault: `call` ends the whole run with the callee's ending, and out of fuel, out
  of memory and too deep always end the whole run. A fixed version is named `name@N` (an entry
  `name:entry`, `name@N:entry`). A program already running in the run cannot be called again (a
  fault).
- Delivery 3, settled (`NOTES.md`, "Blockchain: registry and blocks"; `blockchain/LANGUAGE.md`, "On the
  chain"): what a program may do with what is another's is in "The box" above (own reach, the signer
  and the caller known to the program, seed programs of the genesis, allowances in the order), built
  as: `signer()` and `caller()` (a calling program is known by its name `<owner>.<name>`, which has a
  dot and a participant never does), `allowance(thing)` and `consume(thing, n)` (more than is left: a
  fault, 215), at most 16 allowances an order and a thing of 256 characters; a program of mine
  declares only `{owner}/...` or its owner's key and `/`; the seed programs are owned by `chain`
  (not a key: no one signs as it), of the size "rule", in the genesis hash; the proof's seed is
  `chain.ledger` (`blockchain/test/chain-ledger.js`); an order is signed for one
  chain (its genesis hash); a program on the chain
  is named `<owner>.<name>` (a call's name in Era has no `/`); the state digest is a tree of SHA-256 over
  4,096 buckets of keys, kept up as keys change; a block holds 20,000,000 fuel; every order pays 1,000 and
  one unit for 4 characters of its text, an install 1,000 more and 4 a character of its source. Then, from
  the two last bullets of "The box": an install keeps the version it replaces only with `keep: true`
  (else that one is retired); a kept version is retired by an order of its own, `retire {name, version}`,
  paying the order's fuel (the version in force cannot be: 308); a call of a retired version, by id or
  `name@N`, from an order or a program, is refused with 217 (a fault inside a run), and its id is never
  installed again; the chain's own keys (those beginning with `~`) are hidden from every program by the
  box (216, at run time, and at install or in a genesis for a pattern that begins with `~`); a genesis
  with two seeds of one id is refused.
- Delivery 4, settled (`NOTES.md`, "Blockchain: proposals and validators"; `blockchain/LANGUAGE.md`, "A new
  thing"): six orders beside install, call and retire: `enrol {on}`, `delegate {key, consent}`, `revoke`,
  `propose {name, era, source, reach, numbers, depends}`, `vote {proposal, verdict, numbers | missing, for}`,
  `replace {proposal}`. Eligible is enrolled, one weight each, behind the one function delivery 6 replaces
  (`judge.js` `weightOf`); at most 65,536 enrolled. A new thing is `thing.<name>`, owned by no participant;
  any participant proposes a new version of it, which when approved retires the one in force (a thing keeps
  none). **What "holds" means**: each program a proposal depends on is in force for everyone (a seed, a thing
  in force, any program of mine: every one is callable by every participant); a thing home only is not, not
  even its author's (a thing approved for everyone could not call it for anyone else). **The draw**: from
  SHA-256 of the block's `draw` (its author's signature of the chain's genesis hash and the block's height,
  carried by a block exactly when one of its orders draws) and the count of draws, by weight without putting
  back; nothing the proposer chooses is in it; what the author of a block can still do is written plainly in
  NOTES.md. **The count**: 2 of 3 decide in the block where two agree, and votes later in that block still
  count (so three may approve: the median of three); with two approving votes, and with a jury of two, each
  number takes the value least favourable to the author; a refused proposal keeps the texts of what is
  missing (1 to 1,024 characters). **Home only**: only the author's orders call it, directly or through
  programs (else 218), and it runs as a program of its author's (its `{owner}` is the author, only its patterns
  under the author's part kept), so a reach no jury judged never reaches another's keys. **In force**: its
  `{owner}` is `thing.<name>`; the approved numbers are read by the program with a built-in of Era version 2,
  `numbers()`, and by anyone through the node. **Replacement**: by an order anyone sends, for every seat silent
  a day (86,400 blocks, `limits.js` JUDGE.day) when someone else is eligible. **The delegated key** consents
  to it (its signature in the order), signs votes for its participant only (any other order of it is refused
  312), one at a time. **Bounds**: 8 proposals waiting per author, 16 numbers, 16 dependencies, a text of 1,024;
  each order pays its text, a proposal its source and its draw (1,000 and 16 an enrolled participant), the vote
  that decides 1,000.
- Delivery 6: nothing limits one person holding many keys (the maintainer, 2026-12-15:
  three players who know each other; 2026-12-26: the World opens to strangers so too, the risk is accepted and the page tells the players). What follows is what that accepts. **To settle still before row 14**
  since the World in regions (2026-12-17): with juries of runs, many keys also buy seats on one's
  own jury; it must be settled before row 14.
  Many keys fill the blocks too (measured on 2026-12-23): of 401 orders a block from as many keys, 400 of them a call that sends one message (50,000 fuel), 313 fit in the 16,000,000 of a block's
  orders and 262 waited after three blocks, first in, first out, everybody's among them. Rows 9d2 and 9d3 do not touch this, and row 9d4 closes only the form of one key, or of too few for their first orders to fill a block: the orders one participant has waiting, however many, hold back nobody's first order. **Many keys are open still**, since each has a first order
  of its own. Measured with row 9d4 built (2026-12-23), 200 keys that send 50 orders of 480,000 fuel a block between them, before the lands' turns: in 3 blocks of 14 no order of the two lands in a fight finds room, the attacked land hears in blocks 2, 7 and 9 and not in 2, 3, 5, 6, 10 and 11, and its second settler dies two blocks later. With 100 such
  orders a block it hears twice in 20 blocks and two of its three settlers are alive at the end. The wait is bounded by the orders that came before: those sent after it never pass it.
  **Eight keys are enough** when each order is as dear as an order can be: its text pays a unit of fuel for 4 characters, up to 8,388,608 of them, so a call with the longest input takes 2,098,062 of the block though the box refuses it (122), and its sender pays nothing else. Seven fill a block (14,686,434) and the eighth ends it: a small order
  sent after two such orders of each of eight keys entered the third block. With calls of 480,000 it takes 34 keys.
  What a block sets aside for messages is closed for the rules of all, the lands among them, by row 9d3: half of it goes to them first. **Among all other programs it is open still**, for an owner with many programs or for many keys alike: N programs kept busy, 240,000 fuel a message, leave another player's own
  program one turn in about N / 16 blocks, or N / 8 while the rules use their half: beside 200 programs of one owner, once in 12 or 13 blocks, or in 25 (`BACKLOG.md`, "Among the players' own programs"). On chain versions 5 to 7 the lands suffer it too.
- Delivery 6, first half ($FABER), settled (`NOTES.md`, "Blockchain: $FABER"; `blockchain/LANGUAGE.md`, "$FABER";
  `src/faber.js`): **which chains**: one of version 2 whose genesis lists the seed `FABER` (`chain.faber`, in `src/`);
  any other runs exactly as before (no recorded head and no vector changed). The genesis granted free $FABER in
  this first half; the grants are gone since the second half (below: the maintainer, 2026-12-16, `docs/DESIGN.md`,
  "Proposals are free while the World is young"). **The amounts held**: free,
  locked, deposit (and the deposit's locked part, the part asked back and its block), keys `faber/...` every program
  may read; `chain.faber` writes free amounts only (transfer, by the caller's own or the signer's within an
  allowance of `$FABER`); the rest only the chain, through `src/faber.js` (`Purse`); a thing or rule whose write
  reach could reach `faber/` is refused (335), `faber` and `amounts` are names no vote takes (334). **The starting
  amount** is created locked when a key's first order is in a block, before that order runs, whatever its receipt
  (as delivery 5 counts activity), never for an order with `for` or signed by a delegated key; it is freed, with the
  deposit's locked part, at the vote that brings the participant's count of valid votes in concluded judgements
  (`~fab/<key>` `judged`, the counter a later rule may restrict to votes not found wrong) to `judgements`.
  **Deposits**: orders `deposit {amount, from: free | locked}` and `withdraw {amount}`; `enrol` stays as on/off: a
  deposit enrols once its weight is above 0, `enrol {on: true}` needs the smallest deposit (339), `{on: false}` keeps
  the deposit. A withdrawal, one at a time (338), is paid at the start of block `h + waitDays days` (at least the
  next), what is left of it then, free part first, the locked part locked again; until then it stays in the deposit
  (the chain reaches it: the next delivery's cut) and weighs nothing. **The draw**: the weight is the deposit less
  what is asked back, at most the ceiling, none below the smallest deposit; the seats are drawn by `drawByDeposit`
  (systematic sampling on an order taken from the seed), not by delivery 4's draw without putting back, which
  rewards splitting (one key of 300 among 1,000 more: 0.64 chance of a seat; the same deposit on three keys, 0.78
  seats a draw): each key holds a seat with a chance of exactly k x weight / total, no rounding, so the sum of a
  split deposit's chances is the same; a key of a k-th of the total or more sits for certain (one key holds one seat,
  so splitting such a key can gain; it happens only while all the other weight is at most k - 1 times the key's: at
  the ceiling of 1,000 and three seats, at most 2,000). 160 fuel a participant read. **Price and reward**: a new thing pays `seat` for each seat drawn from its author's free $FABER, destroyed
  (336 when short); a vote of all `seat` x 3; the proposal's record keeps its price and the reward in force when it
  entered, created free for each valid vote counted in its judgement (a late vote of the deciding block too) to the
  seat's participant; ballots earn nothing. **The amounts** are `~amounts` (absent: the first ones), each bounded,
  replaced by `propose {size: "amounts", amounts}` as a rule of all; the smallest deposit, the ceiling and the
  judgements that free are read when used, a withdrawal's block when asked.
- Delivery 6, second half (review, the cut, planted proposals), settled (`NOTES.md`, "Blockchain: review";
  `blockchain/CHAIN.md`, "REVIEW"; `src/review.js`), on a chain with $FABER only (every other chain, and every recorded
  head of deliveries 3 to 5, unchanged). **No grants**: a genesis with `grants` is refused; three amounts join the seven
  (`young` 1,000, `cut` 20, `plant` 10; each bounded, changed by a vote of all); a proposal of a jury, of a rule, of the
  charter or of the amounts, and a review, costs nothing when it enters a block while what the World has earned (delivery
  chain-upgrades, below; this half measured the free $FABER in existence, which a deposit lowered) is under `young`, and its
  validators earn as always; its record keeps what it paid. **Weight 0** (a withdrawal asked, a cut,
  a smallest deposit raised by a vote, read at the block the amounts come into force) takes a validator off the list; a
  deposit enrols it again; its seats stay. **Cancel** `{proposal}`: a proposal of a jury, or a review, still waiting a day
  after its block, by its author (by the one who asked): the whole price back, nobody rewarded, the votes cast count for
  nothing, its place free (340 another, 341 before a day); a vote of all is not cancelled (it ends after three days).
  **Review** `{program: "thing.<name>"}`: of a thing in force for everyone only (342); one open a thing (343), 2 a
  participant and 64 in all (344); a jury drawn by deposit among the eligible but the thing's author and the asker, three
  or two (fewer: 345, nothing paid); the price of a proposal by the same rule. Votes `keep`, `correct` (numbers), `retire`
  (`wrong`, 1 to 1,024); a proposal's verdicts on a review, or a review's on a proposal, 347. Of three, two that agree on
  keep or retire decide (later votes of the block count; numbers the median of the keeping votes, of two the least
  favourable to the author); of two, both retire or both keep (each number the least favourable), one of each: it stays
  (no cut, nothing confirmed, the price kept). It takes effect at the start of the next block: retired, its version
  retired (a call by name too is refused 217), its keys kept, its name open to anyone; changed numbers are the thing's.
  Changed or retired, the asker gets the price back. **The cut**: the review judges the votes of the judgement that stands
  for the thing (`~stand/<id>`: the first jury, then the last review that kept or changed it); a vote on the other side of
  keep or retire takes `cut` of its participant's deposit (what is there if less, the part asked back included, which
  shrinks to what is left; from the part that came from the locked amount first), once (the vote is marked), and is taken
  off the count that frees the starting amount (a freed one stays free). **Planted**: when a proposal of a new thing draws
  a jury and confirmed proposals exist (the first proposal of a thing a review kept, outcome approve, or retired, outcome
  refuse; the first 4,096), the draw's seed (or one of its own when no draw was needed) decides 1 in `plant` to give one
  juror a copy of one of them, numbered after the proposal, waiting for it alone, with the shape of any proposal in
  `waiting`; never to the confirmed proposal's author; at most 16 open. A vote on the known side is rewarded and counted, on
  the other cut as a wrong vote; unanswered, it ends after a day, nothing either way; not replaced or cancelled (346). What
  it does not do: everything on the chain is public, so a validator that searches the chain recognises a copy (its id is
  in the registry, its outcome in `~conf`); planting catches a validator that votes without judging, not one that cheats
  with care. The agent gives its AI the proposal only. **The points of creation and destruction of $FABER**, the only ones:
  created locked, the starting amount (a key's first order); created free, the reward of each valid vote counted in a
  concluded judgement, in a review, and of a planted judgement answered on its known side; created free, the price given
  back to the asker of a review that changed or retired the thing, and to the author of a cancelled proposal; destroyed,
  the price of a proposal, of a vote of all and of a review (from free, nothing while the World is young); cut, a wrong
  vote's amount from its deposit. After every block, on every node: created - destroyed - cut = the sum of every free,
  locked and deposited amount (`~fabt`, `node.supply()`). Two things stay open and accepted for now: nothing limits one
  person holding many keys, and whoever orders a block has some power over a draw (`NOTES.md`).
- Row 9a (delivery chain-messages: programs that meet by reading and by message), settled (`NOTES.md`, "Blockchain:
  programs that meet by reading and by message"; `blockchain/LANGUAGE.md`, "VERSION 5"; `blockchain/CHAIN.md`, "ON A CHAIN OF
  VERSION 5"; `src/messages.js`, `src/declare.js`), on **chain version 5** only: chains of versions 1 to 4, their recorded
  heads and every vector before are unchanged.
  **The newest version of the language for every new program**: installs, proposals, seeds, and a new version of a program in
  force, "same behaviour" and view-only included (306).
  **One writer a key**: every write pattern begins with `{self}/`, the full name the program runs as (359), the same for
  programs of mine, things, rules and seeds. One exception, `chain.faber`, which writes `faber/free/*`: the chain's own code
  (`Purse`) is no program and keeps the other keys of `faber/`. The keys stay with the name when a version is replaced. A
  thing home only writes under `home.<author>.<name>/`.
  **The last block's data**: read, exists, scan and path give a program its own keys live and every other as the previous block
  left them; a reading entry of another program runs whole on that state, with the versions in force then. A call that may write
  is a fault (219) that `attempt` sees; `World.linked` (`state.js`), always false, is where a link of row 9b answers.
  **The inbox** is `{entry, fuel, queue, sender}`: `fuel`, a fourth field beside the three asked for, is the most applying one
  message may use (at most 240,000), since without it a sender could not know, nor pay, what its message may cost.
  **Who pays**: the run that sends pays at `send` 400, the value as a write, and twice (100 + the inbox's fuel): its place in the
  shared run and the run of its own if that one fails. So **the sender of a message that faults has already paid for its part of
  the wasted run, and so has every other sender in it**; nobody is charged later, and applying never costs more than was paid.
  **The bounds**: a genesis names `messageFuel` (4,000,000 unless said, apart from the 4,000,000 of the rules and the 16,000,000 of
  the orders; at least 559,860, room for the longest message at the most fuel); a block takes a message only while 300 + half the
  characters of its record + 2 x (100 + its fuel) still fits (the record is read whole, whatever fuel it brought, and only when
  the message is taken: its key says the fuel); receivers take turns by name, a turn at most a sixteenth of it or one message;
  runs of at most 4,096 messages and 262,144 characters of records; a queue and a sender's limit at most 65,536. What does not fit waits. Admission is at the block's end: when a queue has not room for
  all, the first message of every sender before the second of any, and the senders in an order drawn from the digest of the state
  the block's orders left, so no name chosen to sort first finds room for sure. One owner with many programs still has as many
  chances as it has programs that send, each paid (the open limit of many keys: `BACKLOG.md`).
  **What a sender learns**: `sent(n)`, as the last block left it: waiting, applied, refused (363 to 365) or lost (its fault's
  reason, 366 to 369), asked by the sender in a later run. No notice is sent, so none can loop or flood. The last 4,096 fates of
  a program are kept, and every one that waits; an older one is "unknown".
  **Allowances and $FABER**: `send`'s third value takes from what the signer allowed the receiver, at once, and the message carries
  it; while it is applied `allowance` and `consume` see only that, `signer()` is null, `caller()` and `stamp().from` are the sender,
  `stamp().payer` who allowed it. A refused or lost message spends nothing. `chain.faber` (`FABER_V5`) takes a payment by message:
  `send("chain.faber", {to, amount}, {"$FABER": amount})` inside the order's allowance to `chain.faber`. **An order allows $FABER to
  no other program** (the maintainer, 2026-12-22): it is no order (`shape`), since a shop that consumed it would believe it was paid.
  Other things may be allowed to, and carried to, any program: a permission a keeper of goods can use (row 11b).
  **A flood** costs its receiver the messages that the limit a sender admits, paid by who sends them, and nothing for the rest: 400 a
  block cost what 4 do. Beside a victim's own 23,000 units a block, 4 more messages a block are 1.036 times the work for a program
  with a short name, 1.073 for a program of mine, whose keys carry 64 digits (the study's bound of 6 % was for the first).
  **The three gaps**: `self()`; `exists(key)`; `entries: {entry: {read, write}}`, each inside the program's reach (360). The id
  covers entries and inbox, a judge is shown both, a version marked `change` keeps both (353), and a "same behaviour" case may be
  a message; the messages each version sends are compared (362).
- Row 9b (delivery chain-links: live links, groups, their budget, slots), settled (`NOTES.md`, "Blockchain: live links, groups
  and slots"; `blockchain/LANGUAGE.md`, "LIVE LINKS" to "SLOTS"; `src/links.js`, `src/groups.js`), on **chain version 6** only: chains
  of versions 1 to 5, their recorded heads and every vector before are unchanged. Every node still runs every group; what is
  built is the rule that lets groups run apart, and the proof that they could (`test/links-population.test.js`).
  **A link** joins two names, both ways, one a pair. `link(name)` in block h; the rule the other declares, `links: {entry, fuel}`
  (at most 20,000), decides at the start of h + 1, told who asks, how many programs come with it, the size of its own group and
  **the room left**; its answer is the most programs the group may have with this link (`true`: the ceiling); the link stands from
  h + 2. The asker reads the answer (`sent`, `linked`): no notice. Either side closes it, by `unlink(name)` or its owner's order
  `unlink`, from the next block. **"A few" blocks without a call is 8**: the study (table 5 B) found that closing shrinks a
  group only when calls are rare and the link closes almost at once, so it is no defence, it only gives forgotten places back; a
  link costs two blocks to open again, and 8 keeps any used once in eight. A program has at most 16 links, 2 of
  them waiting for room, and at most 64 asks wait for it, the first of every owner before the second of any.
  **A program with no rule accepts none**; a rule that faults, never ends or answers anything else accepts nobody.
  **A call along a link** needs a link between the two programs themselves; it runs the version in force when the block began, live
  on the callee's keys, in the caller's run and fuel. A program that is running is not entered again (212). A replaced program
  keeps its links (they are its name's); a retired one is 217, and its links close by disuse; one home only has none.
  **Who sends**: the program that calls `send`, `link` or `unlink`, whoever called it: its name, its own numbers, its own fates. What
  the order allowed can be carried on only by the program the signer called; a callee may consume what was allowed to it.
  **The ceiling is 16 programs, and the budget has its own**: 500,000 fuel a program (what a rule at every block always had),
  1,500,000 a group, both parameters of the genesis (`programFuel`, `groupFuel`): an author who named its own would name the most. One
  ceiling does not do for both: the first bounds the finding of groups, the second the work. Three programs hold today's fullest
  land (920,000 to 1,030,000); 16 heavy programs (1,760,000) do not fit, and are slow; four groups at the ceiling, a node's own and
  three it checks, are 6,000,000 of the 6,250,000 a second holds at the factor 10.
  **What is charged to a group**: the runs that start in one of its programs (orders, messages, rules, the deciding of asks) with all
  they do along links and in the slots of others; not an order's fixed part, an install, a vote or an `unlink` order. Of a budget at
  most 1/16 decides asks, 1/2 applies messages, 1/4 is for orders of who owns none of its programs.
  **Slower means**: a message or an ask waits; an order past the budget is held back by the block's author, and a block that holds one
  is refused; a rule misses its turn (377). A run that finds a whole budget and ends for want of fuel is over: it is not carried on
  (row 13). A run cut by what others spent is no failure of its own, with **one exception no node checks**: the first order of a group
  in a block may end out of fuel for want of what the group's asks, messages and rules spent before it. Were it always refused, an order that
  never finds a whole budget would hold its signer's later ones for ever. The author of this repository waits 8 blocks for more room
  before it lets one end so (`GROUPS.patience`); another author need not (`BACKLOG.md`, "From the verifiers of chain-links").
  **Turns counted apart**: a program is given `height()`, the block's number, and nothing assumes that two linked programs counted the
  same.
  **A slot for each caller**: an entry whose write patterns are all `{self}/<place>/{slot}/...` is called live without a link and
  joins nobody. In it the caller's slot is live and all else is the last block's; everyone else, the program itself too, sees slots
  as the last block left them, and the program never writes one: it marks what it took in keys of its own, and the caller clears.
  The places are those of the version in force when the block began, whichever version runs: a slot entry of a kept version, or of
  one installed in the block, that keeps slots elsewhere is refused (219).
  **The link of a fight**: nothing forces a link on a program that refuses it. A refused attack still arrives, by message, a block
  later. (Row 9c was to give a land a rule that accepts the link of a fight. Decided since: a fight goes by message, row 9d, whose
  messages must hold by themselves: who, where, with what.)
  **Mended from version 5, on version 6 only**: a turn of one message within the factor 10; the names of what is carried paid; the
  fates past the last 4,096 forgotten however many a block sent; an entry named `__proto__` refused (360); the first place in a
  full queue counted by owner.
- Row 9b2 (delivery chain-copies: one rule of all, a copy for each participant), settled (`NOTES.md`, "Blockchain: a rule with a copy
  for each participant"; `blockchain/LANGUAGE.md`, "COPIES"; `src/registry.js`), on **chain version 7** only: chains of versions 1 to 6,
  their recorded heads and every vector are unchanged, and so are the language, its prices and its limits.
  **Declared**: `copies: true`, beside reach, entries, inbox and links, in a rule's proposal or a seed; part of the id, shown to every voter
  and judge. Never with `every`: no work of a block may grow with the participants. An install and a new thing have none.
  **The name** of a copy is `chain.<rule>.<participant, 64 hex digits>`. No other program can have it: a rule's name has no dot, a program of
  mine begins with a key, a thing with `thing.`, a thing home only with `home.`. So a program that sees such a name in `caller()`,
  `stamp().from` or an ask's `from` knows a true copy, and a copy reads its owner from the end of `self()`. Any program may.
  **A copy begins** with the rule, for everyone, and costs nothing until someone makes it act: the chain writes nothing for it. Then it
  pays, and is paid for, as any program: whoever orders, calls, sends or asks pays. Nobody removes one; a participant who leaves
  leaves its copy standing still.
  **The text is the rule's.** One record, whatever the number of copies; a vote of all replaces it in every copy at one block, and the
  work of that block is the same with 10 copies and with 1,000. State, links, queue and numbering stay. No order installs, proposes,
  retires or fixes a version for one copy. A new version declares `copies` as the one in force does (381; 353 for a version marked
  `change`): dropped, every copy's state would be out of anyone's reach; added, one program's state would stand under a name no participant has.
  **What a new version does to what waits**, in each copy as in any program: messages are applied by the new version, or lost (369) if
  it has no inbox; asks are decided by the new rule for links, or refused (370) if there is none; links that stand, stand; its slots are
  where the new version has them. **One text in a block**: a rule of all comes into force before anything of its block runs, so on this version
  of the chain orders, messages, asks and calls between programs, along links too, all run the new text from that block on, and the one before
  is gone (217). (On versions 5 and 6 a call in that block still runs the one before, as for a program its owner replaces; in play two linked
  copies lost 45 tenths of wood to it, so it was changed before version 7 was closed.)
  **The participant is the owner** for the lanes of the budget, the places in a full queue of messages or of asks, the order `unlink`
  (its `name` is `chain.<rule>`, always the signer's own copy) and the placeholder `{owner}`; for nothing that touches the text.
  **The rule under its own name** is one program more, with no owner: anyone's order there is of the house, so nothing a player needs
  each block may stand in it.
  **A turn** is an order's: LANGUAGE.md, "A TURN BY AN ORDER". The chain checks none of it; the rule's text does, and voters read it: who may
  link (only whom the owner named) and how many mates' turns one run gives (while a whole one fits) are the text's too.
  **A case** of a same-behaviour version may name the participant whose copy it runs as (`copy`).
- Row 9c (delivery chain-lands: a land as a program, for what happens inside it), settled (`NOTES.md`, "Blockchain: a land as a program"; `game/README.md`,
  "A land as a program"; `game/land.era`, `game/world.era`), on chain version 7 and Era version 6 as they were: nothing of `src/` changed.
  **Two programs**: `chain.land`, a copy for each participant, holds the whole of a land's rules (42,509 characters of 65,536), and `chain.world`, one rule
  without copies, the World's numbers, how each land begins and who holds which plot. No reading entry was needed: a turn calls no other program.
  **How a land begins**: its first turn copies what `chain.world` gives the participant in its own name, once; `chain.world` is written once and sealed.
  Who writes it is the tests' setup; a claim is row 12.
  **What a turn costs**: ten ticks of 10 settlers working, 116,524 fuel (worst 170,356) beside row 9's 520,548 (632,177); 12 settlers, the game's most, 136,271
  (202,544). **What it may use**: 365,000 of the 500,000, less what the land's own orders used, never less than 240,000 while the program has it; counted from
  what it used, not from `fuel()`. **A turn that does not fit** does the whole ticks that fit, may stop between two searches of a tick, and goes on at the next
  block; the states it goes through are the same on any fuel. A land whose floor is above 240,000 is refused where it is made.
  **An order to units** is taken at the first tick begun by a turn of a later block, on whichever side of the block's own turn it came. Crafts and weapons act at once.
  **Refused there, for row 9d**: raids, attacks, a node of another's ground, a point outside the land's frame.
- Row 9d (delivery chain-fights: lands that fight and raid), settled (`NOTES.md`, "Blockchain: lands that fight and raid"; `game/README.md`, "Lands that meet"), on chain version 7 and Era
  version 6 as they were: nothing of `src/` changed.
  **Who computes what**: each land its own units, wherever they stand, on its own budget; another's things as the last block left them. **Whom it sees**: each land says in one small key where its units abroad are;
  4 lands' units, 24 in sight a block, the lands taken in turn, so that all 23 are seen within thirteen blocks. **How a unit goes**: in legs, each a search over the frame of the nearest ground; a land's
  searches are paid by its own ticks (400 cells each), so they never slow its clock.
  **What is said**: one message a turn to each land hit, two lands a turn, 12 effects each, believed because the sender is a true copy of the rule. Each effect meets the land as it is and is dropped alone. Refused or lost, it is said again for 10 blocks.
  **Goods**: the giver writes what it granted under the height of the block, the taker takes each height once; one way for what is seized, for heaps, and for row 9e.
  **A land that stands still** is hurt, broken and robbed by the messages alone. **An enemy's turn**: one a block, 105,000 fuel, only where the last block shows a fight; the owner's own of that block comes on top.
  **The truce**: 120 blocks without a turn of its participant (`lands-numbers.js`, made from `sim/`). Only an attacker is fooled by one that begins while its blow is on its way; no goods are.
  **The budget under attack**: 24,000 fuel a message and five places a block in a land's inbox: with strangers' 125,000 of orders, 254,500 are always left, more than any land needs to go on. A turn that ended for want of fuel makes the next of its owner's
  ask for 244,000. What finds no place is refused and said again for 10 blocks, so a siege by more than five lands lands later.
  **"No way out by standing still", against someone who floods the land's inbox**: met by row 9d2 (its entry below), on chain version 8; and against someone who fills the block's fuel for messages, for which one key with many programs was enough (every blow waited, up to 37 blocks measured), by row 9d3 (its entry too). And against one owner whose orders fill the blocks, or a few keys, by row 9d4; not against many keys (Open, "Delivery 6"). As built the inbox took anyone's messages: the places are drawn by owner and a key costs nothing, so with 300 other owners' programs sending one value a block a settler that dies in the block
  after the first blow was not hurt once in 118. On a chain, 23 lands of 12 on one, programs' long values and strangers' orders with it: 76 ticks in 16 blocks, no block without one; a land of 12 at peace under three such programs and three such strangers: 291 ticks of 300.
  **What it costs**: 24 lands of 3 all at war, 1,538,476 fuel a block (worst 2,357,603) beside row 9's 4,802,017 (9,192,824). At work, 24 lands of 10: 2,842,897, 2 % more than row 9c. Two full lands fighting do 3 to 5 of their ten ticks a block.
  **What differs from the game**: a blow lands a block later and two units may kill each other; ways of several legs; who strikes first where many meet (in three of the seven situations a unit dies in another's place, or lives). Each is stated by its test.
  **Refused here, for row 9e**: a node of another's ground.
- Row 9d2 (delivery chain-inbox: an inbox that says who may write to it), settled (`NOTES.md`, "Blockchain: an inbox that says who may write to it"; `CHAIN.md`, "inbox"; `src/declare.js`, `src/messages.js`): **chain version 8**, Era version 6 with its prices and limits; versions 1 to 7,
  every recorded head and every vector as they were.
  **What it says**: `from`, 1 to 16 items, absent for anyone's; an item is a program's full name, or a name's beginning up to a dot and `*`. `{self}` is the program itself; `{owner}` stands for a key, in a program of mine or a rule with copies. Anything else, an empty list and an item said twice: 361. Kept in the order of code
  units; part of the id; a version said to behave the same has the same list (353). A judge and a voter see it, and a line of the chain's own words says what such a name lets in.
  **When it is checked**: at the end of the block, by the list then in force and the name the chain stamps, before places are given: who is not named is refused (**382**), takes no place, no turn among its owner's programs and no part in the draw, and costs the receiver nothing. A full inbox that names its
  senders draws its places from the block's `draw`, not from the state's digest, which a stranger's order moves: so nothing a stranger sends it changes who finds a place.
  **What the sender pays**: the send alone (1,200, its name and its value), when the list the last block left does not name it; also when the list changes in that very block. Enough, at the factor 10: 2.7 times the ordinary time a unit with lists as long as they may be.
  **What waits when a new version's list no longer names its sender** is lost (382) at its turn, with no run: an inbox never hands its entry what it does not name.
  **What `chain.<rule>.*` lets in**: every participant has a copy of every rule with copies, for nothing, so as many senders as keys. What protects a land is the text of `chain.land`, which sends nothing from a copy whose participant has no land (tested, every entry).
  **The lands**: `LAND_INBOX` takes `chain.land.*`; five places stay, since six could leave a land less than its floor. A flood of 300 owners' messages to it, or strangers' long values, changes no key of a land in a fight or at peace; what programs send to themselves, which could still delay it, row 9d3 closes. Allies that have a land are heard: four delay nothing; all 22, a kill of block 8 to
  blocks 8 to 22.
  **A rule for links** has the same hole when it is dear to decide, and no list: measured and filed, not built (BACKLOG.md).
- Row 9d3 (delivery chain-mail-share: a part of the fuel for messages for the rules of all), settled (`NOTES.md`, "Blockchain: a part of the fuel for messages for the rules of all"; `src/messages.js`, "THE TWO PARTS"): chain version 8 still, which no chain in use has; versions 1 to 7, every recorded head
  (version 8's own too: their blocks never fill the fuel) and every vector as they were.
  **Whose the part is**: a group whose programs are all rules of all or copies of them. A group with anybody else's program is of the others' part: a stranger's program would enter the rules' by a link. So a program that a rule accepts takes that one group out of the rules' part while they stay linked, no other copy with it; it is the rule's text that
  accepts. `chain.land` takes no link and asks for none, so nobody can do it to a land.
  **Half, a constant** (`limits.js` PARTS), not a field of a genesis. Asks for links use the same fuel, each in the part of the group asked.
  **Lending**: first the rules within their half, then the others within all that is left, then the rules again. What is left unused is less than what the next in turn of either part may cost.
  **Turns by rule** inside the rules' part: each rule with all its copies is a line, and the next step is of the one that has had the least fuel in the block. So a rule voted with a dear inbox open to anyone slows itself alone: beside 200 busy copies of one, a land hears in the same blocks as with none (without these turns, in 5, 17 and 30). So a judge and a
  voter are told nothing new.
  **Nobody waits for ever**: each line goes on in the next block with the group it was cut in, or after it when that group had already begun the line and had a step. A group of the others' with something waiting has a step within as many blocks as programs of the others' have something waiting; one of the rules', within as many as rules
  have, times the programs of its own rule that have. In programs, not groups: a linked group that can fill the line alone opens it once for each of its programs that has something (at most 16). (On versions 6 and 7 one group whose messages are long and cheap can fill every block and is first in the next: nobody else is heard while it has some.) Its place in the state, `~msgat`, is a record on version 8.
  **The least `messageFuel`** of a genesis of version 8 is 1,120,920, twice version 7's 560,460: each part must hold the dearest message, or one could wait for ever. Every genesis in use, 4,000,000, is valid as it was.
  **What it does not do**: turns by owner among the others, and orders that fill a block (row 9d4, for the orders of one owner).
- Row 9d4 (delivery chain-order-turns: orders in turns when a block cannot hold them), settled (`NOTES.md`, "Blockchain: orders in turns when a block cannot hold them"; `src/node.js`, "THE TURNS"): the author's choice of orders alone, on chain version 8. What makes a block valid is as it was, so no block already made is
  refused; on versions 1 to 7 authors do what they did; every recorded head and vector as they were.
  **When**: the author takes the queue first in, first out. When an order finds no room in the block's fuel, that does not hold what waits: the block is undone and made again in turns, the first order of every signer in the order they arrived, then the second of each. If the turns are the queue as it came (each signer has one order, say) the first
  attempt stands. **For eight blocks after** any block that could not hold all, the author takes turns at once, without that first attempt, even when all fits: the contract said "while all that waits fits, first in, first out", and this is added so that nobody can have one author build a block twice more than once in nine. (The author remembers it, not the chain: with nine authors or more taking turns, or after a restart, each may begin with the first attempt again; `BACKLOG.md`.)
  **What it promises**: a participant's first waiting order is left out only when it does not fit after the first orders of others that arrived before it (or its own group's budget holds it back: row 9b), however many orders one participant has waiting. A second order waits its round: a land that sends an order and its turn has the turn in the second.
  **An order too dear for what is left ends the block**, though a smaller one of somebody else may come after it: what an order uses is known only by running it, and each look further would be a run thrown away. What can be left unused so is one order's fuel: a call's 500,000, or up to 1,500,000 in a linked group (`groupFuel`), and its text, up to 2,097,152. That order is ahead of all that came after it, so it never waits for ever.
  **With the turns of budgets** (row 9b): one order of turns. After a block that held an order back for want of its group's budget, those that spend from one part of one group's budget exchange places among themselves, who was served longest ago first; nobody else moves. On versions 6 and 7 a stranger never served came before everybody.
  **What it costs**: a full block of calls built twice takes twice the time, 0.21 s and not 0.11 for plain loops, 0.90 s and not 0.47 for the dearest case of the price test, held to the second a block has (`limits.js`, `day`). A full block whose orders come near the price factor passes that second built once, on every version; twice adds at most one block's time in nine.
  **What it does not do**: many keys (Open, "Delivery 6"); and an author may still choose, as it could before: no node refuses a block whose author did not take turns.
- Row 9e (delivery chain-grounds: another's ground and the ground of nobody), settled (`NOTES.md`, "Blockchain: gathering on another's ground"; `game/README.md`, "The ground of nobody, and another's"; `game/wild.era`), on chain version 8 and Era version 6 as they were: nothing of `src/` changed.
  **One keeper a node**, who alone writes it: a land for its own ground and the wild nearest it, as row 9c had it; **`chain.wild`**, a third rule without copies, for the plots nobody holds, the crater among them, and the wild nearest those. It takes messages of `chain.land.*` alone and has no turn. A rule without an owner can be shut out of its budget by strangers' **orders**;
  it needs none: messages are applied before any order of the block, in the rules' half (row 9d3). Tested on a chain: the asks of all 24 lands at once at one node, with ten strangers' dear orders to it in every block, are answered in the same blocks as without them, in one; at their dearest they would take three.
  **The work**: in the taker's own ticks, by what the keeper's last block shows; one ask for what was dug; the keeper takes it from the node, or what is left, and grants it by `owed`. Two lands at the last item: one gets it. Of a whole node the ask applied first had all it dug, the lower name first in a tie, until row 9e2 (below). A unit gains nothing by dying, by being sent away, to another node in reach too, or by getting full in between.
  **Growing again without ticks**: an emptied node grows at its keeper's tick or at a block, whichever comes first; so one kept by a land that stands still grows too.
  **A blow before an ask**, each in messages of its own, and lands that ask take turns at a land, each at least once in 12 blocks, two a block. What waits at a keeper that takes no turn is at most eight asks of the last 20 blocks, so messages alone always bring it on. Gathering on a land's ground shields it from nothing (tested with 22 allies: each blow in the same block). **The truce** covers the nodes of the own ground, when ordered and when granted; not the wild's.
  **The order**: `{type: 'gather', nodeId, plotId}`, `plotId` the plot whose ground the node is on or, in the wild, the nearest; left out for the land's own.
  **Room**: decisions of `land.era` went to readings of `chain.world`; 3,004 characters are left (135 before). The states of the recorded situations are the same at every block; the turns of the recorded work use 1.8 % more fuel, those of the recorded war 1.5 %, and the worst turn of 10 settlers at work 9 % (`game/MEASURE.md`).
  **What it leaves row 12**: a claim takes over from `chain.wild` the plot's nodes, what is owed and not taken, and asks on their way.
- Row 9e2 (delivery chain-rivals: rivals at a node), settled (`NOTES.md`, "Blockchain: rivals at one node"; `game/README.md`, "Rivals at one node"; figures in `game/MEASURE.md`), on chain version 8 and Era version 6 as they were: nothing of `src/` changed.
  **The way, and why not the one proposed.** Proposed were asks every few items beside a rival. Not needed: lands read each other already, so a land **says what its units dug and do not hold yet** (their claims, key `digs`), and every land at the node reckons from the same last block the same rest, the node less all claims. No message more: still one ask a load. **How a land knows of the rival**: `out`, which it reads of every land anyway, names the plots whose nodes that land digs at; only then is its `digs` read.
  **Two at the last item in one block**: the claims pass what the node holds, and what is too much comes off those not asked for yet, the last block's first, an item each, in an order drawn by block, node and unit's place; never by name. A unit asks a block later when it dug in the turn that ends, so that this is settled first. The keeper's own units dig the same way at their own node while a rival is there.
  **Two that begin and end within one block** see no claim of each other. So a land, before it asks for what it dug in this very turn, and a keeper before its own units take from their node, look whether another land's settler sent to that node stood within reach of it in the last block: then what was dug is a claim first, and the draw settles it a block later. (A keeper that parted its grants again was built first and dropped: it failed with several units a side, and left the keeper's own units every such node.)
  **The bound reached**: for one unit a land, or one against three, within one item of the game's share in every match measured (equal, 20 and 50 ticks later, better tools, three lands), at nobody's node, another land's and a keeper's own; a bush over 900 blocks within a tenth. For 2 to 12 units a side at a node that holds less than they dig in a block a match goes by the draw, and over 28 matches a land has 45 to 55 %, the keeper too. Names turned round change nothing: over 40 nodes 192 items and 192.
  **A land alone** goes through the same states at every block while its turns do their ten ticks; where some are cut short the states move (24 lands of 12 abroad: 22 short turns of 1,080, 13 before). Its turns use 0.3 to 0.5 % more fuel at home and 3 to 4 % abroad. 24 lands of 12 with a rival at nearly every node: 66 turns of 1,080 stop short of ten ticks (18 before).
  **What it lets nobody do**: ordering a unit anew, sending it off and back, or stopping one's turns gives no more; a land that stops keeps a load a unit from the others for 20 blocks at most.
  **Not covered**: heaps and stocks asked for by two lands in one block still go to the lower name: sharing them needs the goods by kind in the same 24,000 (`BACKLOG.md`). **Accepted by the maintainer on 2026-12-23 and mended by row 11c**: from node to node on its own ground a keeper's units have more than a visitor's, for theirs is in hand a block after and the visitor's when the keeper has answered. In a grove of full trees, nine matches each: 380 items and 124 with 12 units a side, 310 and 184 with 6, 323 and 181 with 3, where the game gives 259 and 229, 253 and 235, 253 and 235; row 9e's text gave the visitor 8, 19 and 94. The draw can be reckoned beforehand, for one item a node and block.
- Row 10 (delivery chain-needs: needs and timers computed when read), settled (`NOTES.md`, "Blockchain: needs computed when read"; `game/README.md`, "Needs and timers", "A quiet turn", "The track"; figures in `game/MEASURE.md`), on chain version 8 and Era version 6 as they were: nothing of `src/` changed.
  **Needs** are kept as they were at a tick of the land (`at`), and written again only when what they fall by changes or when they are looked at. The jump to any later tick is the game's subtractions one after another, bit for bit, made a power of two at a time (the study's idea, proved in the lands' own text). Two rates are two jumps, in their order. **Timers** are the tick they end at; `stuck`, `leg`, `work`, `care.blocked` and `care.bite` stay counters, for they move only while something happens.
  **The tick a unit next needs anything at** (`due`) is kept with the unit, not found at each turn: finding it takes the needs of that tick, a jump each. It is reckoned a tick or a few too early rather than late, and found again when a rate, the place at home or abroad, an order or a care changes.
  **What a quiet turn leaves out**: everything but the clock, that its participant was there, and the look for others at the same blocks as before. It is taken when the turn before left every unit at rest and nothing came between; else the turn goes on as any other. 12 idle settlers: 3,093 fuel for 75,057, 9,000 to 11,500 in the block of four that looks round (all twelve guarding the land's edge: 20,410).
  **The track** is under a key of its own, `track`, and not in the unit's record as this contract said: other lands read `seen` and pay for its length, no rule reads the track, and one left out for want of fuel could not say so there. It costs up to 1 % of a turn; who has the keys before and after a block draws every unit at each tick within 0.0045 (measured: 0.0002 beside the rule, 0.0026 beside the game).
  **Who reads needs now**: anyone, by the view `chain.world:needs` (needs, waits and the next due tick at a tick, at most 39,000 fuel for 12 units awake, 96,000 for 12 asleep at the furthest tick). **No vote takes lands with row 9e2's keys to this text**: their `units` would have to be written anew first (`NOTES.md`); no World holds lands yet.
  **The lands go through the states of row 9e2** at every block, except where fuel decides: a turn that stops short stops at another tick, and an ask that had no fuel for `beside` may now go out a block earlier. **Not covered**: walking, work and blows are still stepped, so a fight costs 5 % less, not a part of it.
- Row 11a (delivery chain-building: building as programs), settled (`NOTES.md`, "Blockchain: building as programs"; `game/README.md`, "Building"; figures in `game/MEASURE.md`), on chain version 8 and Era version 6 as they were: nothing of `src/` changed.
  **Who decides**: a rule of its own without copies or keys, `chain.build`; **who writes**: the land alone, by one entry, `build`. **How the answer sees the land as it stands**: the land hands over the keys this block already changed, and `chain.build` reads the rest itself. So orders of one block, blows before them and a turn an enemy asked for are all seen; other lands' units are as the last block left them.
  **Asked first**: `chain.build:plan`, a view: cost, what is missing, what would fall, or the reason in words, by the same text that decides the order.
  **How many parts an order brings**: up to 40, as many as 118,000 fuel hold, 240,000 in peace, never 200. The aim is met: 25 parts on a land of 575 cost 165,000. In the densest rubble chance can make, five are always taken and more at times refused; 60 parts that stand far apart cannot be taken down at once in a fight. That limit is fuel and not a number, because what a part costs is what stands about it; a number safe for every land would be five.
  **Support** is a way down to the ground, kept as a forest: for each part one that holds it (`rest`), and an index of tops to find another (`tops`). Counting holders would leave two slabs that hold each other standing. **What falls** is settled by the order as far as its fuel goes, then by the land's turns, before their ticks, or by messages alone. On a silent land that nobody shoots at any more, anybody may ask for the next piece (`collapse`), or it would stop for good. Meanwhile a part in doubt stands and can be hit, one that is gone holds nothing, and no part is placed or removed. 441 slabs on one pillar: 8 blocks by an order, 10 by a blow and turns, 91 messages, 11 calls of `collapse`; a tower of 159: 4, 6, 56, 7. A real attacker's messages come about every second block: 174 blocks for the floor, 72 for a tower of 135. The slowest found, made on purpose: 23 turns, 268 messages. A fall looks 2,000 times at most for other holders; what cannot be shown to stand by then falls, so in such a case more may fall than in the game.
  **Where the new fields go**: keys of their own (`form`: y, height, shape, material, turn, colour; `signs`), not in `parts`, which who walks and shoots pays for (560 fuel a key of five, 756 with them).
  **Numbers are never used twice**: one count for units and nodes, one for parts and stations, each id with its land's plot in it. **A new unit's place** without one asked for comes from its number.
  **Differences from the game**: ties of rounding of a width of 0.0000003; the cost exact where the game's doubles give one unit more (38 in 200,000 parts with sizes in tenths, none in thousandths, hundredths or quarters); a unit at exactly the far edge refused; the first reason named where an order has several faults; a building at a land's edge is not in the frames of its neighbours' searches.
  **A fault of row 9c found here and mended**: a line of fire that came by 40 walls was closed, and a bolt vanished, though nothing stood in its way: 8 to 16 % of the lines over a village. Now free ground of the walk grid is passed without a look, and where the fuel for looks ends a wall not looked at is none. Recorded situations are not touched by it.
  **Accepted by the maintainer (2026-12-25)**: the siege of a land with 600 walls costs 1.2 % more in the median and 5 % in the worst turn, and such a land has one tick in five blocks for certain where others have one in three; the aim was under 1 %. It is the price of bolts that arrive. Every other case is under 1 %.
  **Not covered**: row 12 (names, claims, notices), removing by a box (who orders turns it into ids), building by message for another land.
- Row 11b (delivery chain-market: the keeper of goods and the market, blueprints, the moving of a stockpile), settled (`NOTES.md`, "Blockchain: the market as programs"; `game/README.md`, "The market", "Blueprints", "Building"; figures in `game/MEASURE.md`), on chain version 8 and Era version 6 as they were: nothing of `src/` changed.
  **Room**: building is two rules, `chain.build` (parts, what falls) and `chain.works` (stations, plants, nodes, units, the stockpile), behind the land's one entry and the one plan. Over 536 random orders with blows and falls every answer and every key is as with the text before.
  **No limit of lands**: an order looks at the lands whose units stand near what is placed, and at none when nothing solid is placed. With 276 units of 23 lands crowded at the very spot one part or one station is decided as in the game; more in one order as fuel holds (15 beside 4 lands, 10 beside 8, 5 beside 16), else refused with the true cause.
  **The keeper decides alone, in one run**, so a trade is whole or not at all. **How goods go**: the land takes them out of its stock into its own key `deal`, numbered; its message says only "look"; the keeper reads the key and takes every request above the last number it took. It gives by records `to/<plot>/<block>` that the land takes above its `got.m`. It is the way of `owed/<plot>` with numbers instead of heights, since several requests of one block need an answer each. A message refused, lost, late or said twice changes only when.
  **An offer never changes under its name and no name is used twice**: to name it is to state its price. An order of h is decided in h + 1 and in hand in h + 2.
  **Storage**: what is with the keeper is taken off `stock.room` and given back with the goods, so nobody stores there and no other reckoning changed; a sleeping seller is paid until its store is full. Goods that find the room gone come in over it: nothing is lost.
  **Raids** reach what is offered as in the game. At a land that has ever traded the raider's land asks the land and the keeper in the same block. Only copies of `chain.land` are heard, so no raid can be made up. **What a seller can save**, by offering in the very block the raiders arrive, is one trip on a land that never traded before (its more valuable goods behind older offers of cheap ones: closed by row 11c). Goods on their way back are taken first; those that an ally accepted are the ally's, as in the game, a block after the order.
  **Silence**: a seller's offers stay open, are accepted and raided, and what it is owed waits. **Quiet turns** stay quiet with offers open (3,536 fuel for 2,976); a land with nothing at the keeper pays under 1 % (worst case +0.99 %).
  **Load**: ten messages a block for certain, all 24 lands in practice; a message in the queue waits 5 blocks at most; a run answers its own sender only, and a land has 4 unanswered requests at most. **A run never fails for want of fuel**: before each request and raider it reckons the most that it and the writing at the end can cost; what has no fuel waits. So a message answers one accept, or several offers; four accepts of one block take seven. The keeper's keys stay under some 28,000 characters a land.
  **Blueprints** are a rule with a copy for each participant, `chain.plans`. The keeper never copies one: it says whose number was bought, the buyer copies the text, and the seller's `forget` leaves the text until nobody needs it. **Placing** is a function of `lands.js` that cuts it into orders which hold themselves up: 600 parts in 16 to 21 blocks, not all or nothing. **Keys are public**: whoever does not buy a blueprint can read it all the same.
  **The stockpile's times** are the land's own ticks: a land that stands still waits longer and gains nothing, since raiders read where it lies.
  **Differences from the game**: the blocks above; a request that was fine when ordered may be refused a block later, its goods given back; a buyer takes at most 6 blueprints before it copies them; four raiders at twenty offers of every good bring 8 goods and more instead of 40 (4 to 6 when the keeper's lists are full); a turned place that falls exactly between two thousandths may differ by 0.001; the author of a blueprint is a key and not a name.
  **Faults of row 11a found here and mended**: goods granted to a unit that a waiting blow killed in the same run were lost, and now lie where it fell; a message that brought a blow where something was to fall could run out of fuel, was undone, and so was every later one, so that a silent land could no longer be hit until its turn or a `collapse`; and what a blow left hanging after a fall had ended in the same message was asked for by nobody. Now a message works blows or lets a piece fall, never both, and a fall put off goes first. It is quicker too: 441 slabs on one pillar take 7 blocks by an order, 8 by a blow and turns, 62 messages; a tower of 159: 3, 5, 45. With a real attacker's messages 124 blocks and, for a tower of 135, 54. The slowest found: 18 turns, 197 messages.
  **What it leaves row 12**: names; notices; a land given up (its offers, what waits for it, offers addressed to its plot, the keeper's keys by plot); 1,010 characters in `land.era` and 3,679 in `world.era`, so claims are rules of their own. **Not covered**: $FABER in the market, several markets.
- Row 11c (delivery chain-fair: a fair part for the visitor and the raider), settled (`NOTES.md`, "Blockchain: a fair part"; `game/README.md`, "The work", "Rivals at one node", "Raids"; figures in `game/MEASURE.md`), on chain version 8 and Era version 6 as they were: nothing of `src/` changed.
  **The grove**: a visitor has 47, 45 and 48 % with 3, 6 and 12 units a side (36, 37 and 26 before; the game 48, 48 and 47) and 30 % with one (29 before; the game 32).
  **How both causes go together**: a unit keeps a claim a node, asks for it and walks on at once, as in the game (a); a turn asks once what nodes are like one and once for the free places at a goal (b); and since more is then searched in a turn, a unit with a claim out leaves its node only while the turn has 250,000 fuel, 20,000 more for each that left before it, and else waits a turn. Without that rule the grove is as fair, but 51 turns of 1,080 stop short with 12 abroad; with it 13 (17 before).
  **What stayed**: one ask a node and unit, for all it dug there; an answer names its node and ends that ask alone; all claims count in the load; the draw is by no name. A land at home or at peace pays at most 0.03 % more over all its turns. A message that asks stays under 24,000 at the dearest found: 23,566 with 61 nodes and names of 5 characters, 23,876 with 55 and 9, 23,944 with 52 and 11, the longest names there may be. No land comes to more than 54 nodes with all it may plant (1,000 Worlds of other seeds; 50 in the game's own).
  **The raid**: the keeper chooses for the raiders of a block among all that the seller has there: what came back in this block, what lies in requests it has not taken yet (offered, or to pay with) and the open offers. So whichever message is applied first they have the same. A request they took from is not carried out, and the rest goes back. Of the open offers those with goods of the highest worth go first, then worth by worth, and one without a wanted kind is not read, so cheaper offers hide nothing dearer. With twenty offers of every good fuel still ends first: 12 goods for four raiders, the most valuable. What is done after the last offer is reckoned kind by kind before it is begun, so no raid costs its message (23,106 of 24,000 at the dearest found).
  **Not covered**: a visitor's goods still come a block later than the keeper's own; a land that never traded before saves one trip, for nobody asks the keeper then; `BACKLOG.md` has the stockpile that can be moved from the third block after a raid at the market alone. **Room for row 12**: 512 characters in `land.era`, 4,417 in `world.era`.
- Row 12a (delivery chain-claims: a land is claimed; names; notices), settled (`NOTES.md`, "Blockchain: a land is claimed"; `game/README.md`, "A land is claimed", "Names", "Notices"; figures in `game/MEASURE.md`), on chain version 8, whose inboxes may now ask for a lot, and Era version 6.
  **Who holds what is a program's of its own**, `chain.claims` (`game/claims.era`): `holders`, `of/<participant>`, how each land begins (`land/<plot>` and its parts) and the names, for the lands of a World's setup too. `chain.world` keeps the numbers and the ground nobody held, and stays sealed. A World may begin with no land.
  **The lot, and no chance in the language.** A program still sees no chance (`docs/DESIGN.md`); the chain hands it a number as it hands a message its sender. An inbox may declare `draw: true`; then `stamp()` of a message applied there has `draw` too, 64 hexadecimal characters: the SHA-256 of a domain line, the block's `draw` (its author's signature of the genesis hash and the height, as for the juries), the receiver, the sender and the message's number. A block that applies such a message carries its `draw`; every other block, declaration and recorded head is as it was.
  A claim is an order of the participant to `chain.claims`, which sends itself a message; the plot is drawn when that is applied, a block later, from a number nobody but the author of that block could know when the order was signed. That the author of a block can bias it is accepted (`docs/DESIGN.md`, "Placing a newcomer"). One claim waits at a time, 20 blocks at most once its message was refused or lost; anybody may have such a message said again, and it gives no second lot.
  **The rules of a claim** are the game's (`sim/world-chain.js` claimProblem): one land a key, at most 24, never the crater, a new land every 600 blocks (no wait since row 12c6b: the number is 0, the program is the same), each refusal with its reason and, for the wait, the block of the next. **How it begins**: `sim/world.js` _claim: START's nodes scattered by the same rules, stock, three settlers around the stockpile on free cells; places in whole 1/10,000, and 90 tries for all nodes together. 55,800 fuel at the most, whatever is drawn.
  **The nodes of the wild nearest the plot change keeper**, from `chain.wild` to the land, amounts, regrowth and what was granted and not taken with them; at no block has a node two keepers or none. **Until the land has begun `chain.wild` keeps them**, for ever if that turn never comes. The land's first turn only calls; from the next block on `chain.wild` grants nothing of them for five blocks, and a turn in one of these takes them over as the last block left them. Without one `chain.wild` grants again, and a new call is possible five blocks later. Both programs read the last block, so a hand-over in one block would have let `chain.wild` grant in the very block in which the land copied.
  **Names**: a player's name is canonical and unique as in the game (`cleanName`, `_uniqueName`); a land has its name (40), description (300) and colour. They are `chain.claims`' keys, changed by its participant's order once in 60 blocks. The settlers' names are the reader's, from their numbers: no key holds them.
  **Notices are not state.** Nothing in a later tick depends on them, so no program writes them: `game/notices.js` tells them from what a land's keys say after two blocks that follow each other, with the game's texts and pauses. Of the 238 notices of the 13 recorded situations of work and gathering 237 are the same, at most 17 ticks later. One answers an order, the refund without room: `chain.build` has a reading for it (`lost`), because an order's own answer must stay as the text of row 11a gave it (`lands-cut.test.js`). Row 20 may make a view of the notices.
  **Costs**: a claim 125,800 fuel, refused 3,400; the message that draws 23,000 to 31,500; the call 9,000 and the first turn 102,000 to 164,000, up to 276,000 beside neighbours who built along the border. Turns at home cost no more than before (-0.02 %).
  **What stays open** (`BACKLOG.md`): strangers' orders can fill `chain.claims`' fuel of a block; keys are free, so one person can claim with several; the maker of the setup is still taken at its word (row 12c).
  **What row 12b must clean, for here a plot is claimed once**: `game/README.md`, "What is left". The rest takes nothing for granted: a plot is free when its place in `holders` is "".
- Row 12b (delivery chain-absent: a land given up), settled (`NOTES.md`, "Blockchain: a land given up"; `game/README.md`, "A land is given up"; `game/claims.era` `main`), on chain version 8 and Era version 6. The decisions:
  **When.** `sim/world.js` `RECLAIM`: more than 1,800 blocks (30 minutes) without a turn of its participant's own for a land without parts and stations, 604,800 (7 days) for one that has any; looked at once in 60 blocks. Absence is counted from `pace.awake`; for a land that never began, from the block of the claim or of its last call for a turn. An enemy's turns do not count, nor do refused orders. A land "has" a part when one with health is there, a station when one stands: what was broken does not count, though its number and the land's count of what was built remain.
  A full World frees nobody sooner: `sim/world.js` `join` can take the land of who was away longest, but the World of today never lets it (`sim/world-chain.js` `claimProblem` refuses when no plot is free), and with free keys that rule would let one person clear a full World, a land every 600 blocks. Until 2026-12-26 this row said otherwise.
  **By itself.** `chain.claims` runs at every block (`every: true`), so no order is needed and nobody can keep it from happening; a block in which nothing is due costs it 486 fuel. On chain version 8 a seed may say `every: true`, never with copies, eight at most as for rules voted; it runs from block 1 on. A turn in the block of the decision comes too late, for the rule runs before the orders.
  **A program writes its own keys alone**, so each keeper clears its own, told by a message of `chain.claims` (which joins the `from` of their inboxes), said again until the keys of that keeper show that it is done. In this order:
  1. `chain.claims` decides, from what the last block left, and writes that the plot is **closing**. From then on nobody reads the land as held, and its participant's turns and orders do nothing for anybody else. `of/<participant>` goes here and not in 5, as first written: every keeper asks it whether somebody has a land. `gone/<participant>`, kept until 5, is what refuses a new claim.
  2. The land closes itself, in one run: `turn` and `seen` go, so that every reader takes the plot for one whose land has not begun. What it says of its nodes and of what it granted (`owed/`) stays until 3 is done.
  3. `chain.wild` takes back the nodes of the wild nearest the plot, with amounts, regrowth and what was granted and not taken: the hand-over of row 12a the other way. (A land that never began had none to give back: they never left `chain.wild`.) The nodes of the plot's own ground end with the land. `chain.market` drops what is the plot's: its offers with what they hold, as in the game (`sim/market.js` `dropPlayer`); offers of others addressed to it, whose goods go back to their sellers; requests, records and titles.
  4. The land and the participant's `chain.plans` delete all their keys, in as many messages as it takes. What a buyer has bought and not taken yet is kept for it, which holds up neither the plot nor its last holder: `chain.claims` keeps a list of such authors (`papers`) and has a text deleted when its buyer has it or holds no land.
  5. `chain.claims` drops the beginning and the names. The plot is **free**, and drawn like any other, once 2 to 4 are done and more than 20 blocks have passed since 2, the most any effect lives: nothing said to the old land can reach the new one; and no message of the closing itself may still wait.
  **Nothing of one holder's meets another's.** Numbers of units, nodes, parts, stations and offers go on above the last holder's; a new land's `got` begins at the block it begins in, so that what others granted to the last holder of the plot is nobody's. The ground of every plot has its `grid/` and `water/` in `chain.world` from the setup on, held or not.
  **A participant that comes back** in time keeps all, as today. One that comes back later is told that its land was given up and when, and may claim again once its old keys are gone; until then the refusal says so.
  **What ends**: units of the land wherever they are, with what they carry and hold, its stock, heaps and shots, as in the game (heaps too, which the game leaves lying: a heap is its land's key here). Orders of others that named it end by themselves at their next look; an order to raid keeps the block of the claim it was given under, so that it does not go on to the next holder.
  **What stays in the state** of a plot that is free: `last/<plot>` of `chain.claims` (the numbers to go on from, and when and whose), `back/<plot>` of `chain.wild`, `shut/<plot>` of `chain.market` (which closing was the last they did), one each a plot; `chain.wild`'s nodes and `owed/` of the plot; and what others granted to the last holder, until they next grant to that plot.
  **Costs**: a closing 23 blocks, 20 of them the wait of 5; 24 at once 41, 92 at the most found; a run of `chain.claims` at most 387,549 of the 440,000 it allows itself, a message 22,007 of 24,000. The turns of lands at home cost 0.02 % more at the most.
  **What stays open** (`BACKLOG.md`): the author of a block can leave out somebody's turns, and many keys can fill the blocks before them (12,600 at the least for a land without buildings); both go with the price of keys and with authors in turns.
  **Not in this row**: giving a land up by an order (the game has none); ruins and lost knowledge (`docs/DESIGN.md`).
- Row 12c1 (delivery chain-terrain: the ground from the World's seed), settled (`NOTES.md`, "Blockchain: the ground from the World's seed"; `blockchain/game/README.md`, "A World makes itself"), on chain version 8 and Era version 6. Every decision held.
  **Why.** Until now a World is written by orders of a maker (`chain.world` `setup`, `ground`, `seal`; `chain.wild` `ground`, `seal`; `chain.claims` `land`, `build`, `seal`), whose word is taken for the ground, and whoever calls first is the maker. On the World's chain nobody's word is taken: the genesis says all.
  **A program holds the seed and the numbers and only answers.** `chain.terrain` (`game/terrain.era`), a rule of readings with no keys. Its text is made from the file, the World's seed and the numbers that `numbers.mjs` takes from the game, so the hash of the genesis covers them. It answers the World's numbers, the nodes that a plot's keeper has, and the circles and ponds of a plot's frame, each a pure function of the seed.
  **Each keeper writes its own keys, by itself.** A program writes under its own name alone and no program may call another's writing entry without a link, so nothing can be made for another. In the genesis of a World the seeds `chain.world`, `chain.wild` and `chain.claims` say `every: true`: from block 1 on, before the orders, `main` does the next piece of the making, as much as its fuel allows, and
  when all is there seals it; `chain.claims` seals itself when it reads the other two sealed. From then on `main` costs a few hundred fuel. Nobody's order is needed and none can come first.
  **The setup by orders stays for the tests**, which put lands where the game's situations have them; a World whose genesis has `chain.terrain` refuses it from block 1 to the end, whoever calls. `chain.wild` no longer has a maker of its own: it is the World's (`chain.world/by`).
  **The ground is the game's kind of ground**, not a copy of one the game made: `sim/world.js` `_generateWild`, `_wildStrips`, `_craterRect`, `_scatter`: the same kinds and counts on each strip beside a plot and in the crater, the same margins, the same least distance between two nodes, the same number of tries. A plot nobody holds has no nodes of its own until it is claimed, the crater's apart.
  **Each strip and the crater is drawn from the seed and its own number**: strips lie further from each other than the least distance between nodes, so none depends on another, and a plot's answer needs only the strips around it. Nodes are named as those of a claimed land, by the plot of their keeper.
  **A claim waits for the seal** and is refused with a reason until then: "The World is not open yet.".
  **How it came out.** Five blocks: `chain.world` works in blocks 1 to 4, `chain.wild` in 2 and 3, and `chain.claims` seals itself in block 5, in which a claim is taken; each rule sees the others as the last block left them. The dearest run in 3,000 Worlds uses 400,289 of the 440,000 allowed; afterwards the three cost 1,113 fuel a block. `setup` is refused wherever there is a `chain.terrain`; the other entries because the World's maker is "chain", as whom nobody signs.
  **Beside the setup** only `chain.world/by` differs, in 400 Worlds and through 1,000 ticks of play. Of the circles in a plot's frame `chain.terrain` leaves out those a setup names of strips further off, which touch no cell.
  **What it does not give**: whoever makes the genesis chooses the seed, and may look at many first; a part of the seed counts by its remainder (2147483563 for the first four, 2147483399 for the others), so two seeds may give one ground, each in a genesis of its own; who writes the blocks is row 12c2; the page and the AI see nothing of this yet (12c3 on).
- Row 12c2 (delivery chain-keepers: who writes the blocks), decided before it was built (2026-12-26, and on 2026-12-27 by the maintainer for Worlds that part: two of them must not come to be); what a model of the rules and the building showed to be wrong here was changed here, with its reason in `NOTES.md`.
  **Why.** One fixed participant writes every block of this chain. On the game's own chain any land may sign any block and only honest nodes keep the turns, and one of two branches is chosen by the lands whose orders it holds, which a liar can copy into a branch of its own. Here the turns are part of what makes a block valid, what a land stands behind is signed for one branch only, and the place that joins the players keeps the last copy of the World, signed by them: it runs nothing and decides nothing of the game, and without it the World waits.
  **Chain version 9** is version 8 with the following; a genesis of an earlier version, every recorded head and vector stay as they are. The genesis also has `t0` (milliseconds since 1970) and `keepers`, the beginning of the keys that name who holds a land (the World's: `chain.claims/of/`, then the participant): the chain imports nothing of the game.
  **A block says its second.** `at`, whole seconds since `t0`, is greater than the last block's. So there is at most one block for each second of real time, and a silence can be seen in the chain itself. A node refuses for now a block more than 60 s ahead of its own clock.
  **The turns.** A term is 60 blocks. Its first block fixes, from the hash of the block before it (the seed) and from who is awake, the order of the lot: the lands that signed an order in the last 90 blocks, and the writer. The writer of the term may write at any second after the last block's; when the term is over, the first of the lot may.
  Anybody else in the lot may write only where the last block lies 3 s back and one more for each place before theirs; then the writer whose term is over; last the lands that are not in the lot, by the same draw. Whoever writes out of its term begins a new one.
  **Block 1 is the founder's**: only the genesis's author writes it, and every node refuses another's. From block 2 on, while nobody holds a land that author writes, and after 10 s of silence anyone.
  When all who hold a land are away, so that a silence outlasts the last land's place (3 s and one for each land) by 10 s, the genesis's author may write, and 10 s later anybody: else nobody could claim a land until one of them came back. Such blocks stand for no land in the choice of a branch, and a land that comes back is before their writers at once.
  All of it is in the state (a record of the chain, hidden from programs), so a node that holds the state at a block knows who may write the next, and a block out of turn is refused by everyone.
  **Marks.** Every 30th block is a milestone. A land that holds it signs its height and hash, once (so does its writer when it holds no land: that mark goes into no block and counts only for a copy, below); the writer puts the marks it heard into the blocks of the next 30, as `marks`, checked like all else in a block. A mark names one block, so it cannot be carried to another branch, and a block's hash covers its state. A land gives its mark to everybody, and whoever gives blocks to another gives the marks it knows of them too.
  **The copy and the line.** The *shelf* is a place always there, beside the link. It keeps one copy: the block of a height that is a multiple of `KEEPERS.point` (60), its marks and its state; and *the line*: of the last eight copies, newest first, `{at, hash, height, holders, marked, taken}` (who holds a land by that state; who marked it; the shelf's own second in which it was taken), with a number that grows with every copy taken. The state of such a block names the last eight such heights of its own chain before it, by height and hash (a hidden record, `~keep/line`), so whoever reads a copy sees which copies it goes on from.
  **What the shelf takes** is one pure function (`src/shelf.js`), the same in the tests, in a node and, from row 12c5, in the relay. A copy is taken only when it is whole: the block well signed and not after the shelf's own second, the state of that digest, at most 120 blocks above the copy it goes on from, and no more blocks than seconds since it. It may bring no mark: **its writer counts among those who marked it**, for it signed the block's hash and so its state (else one who writes at night and never marks would stop the World). Beside it count the good marks of lands that hold one by that state; any other changes nothing. More are not asked for, since whoever closes a page still counts for 90 blocks.
  *Its pace*: for the copy it goes on from and for every copy below that one in the line, it lies no more blocks above (the copy before that one + 120) than seconds went by, by the shelf's clock, since that one was taken; else it comes too soon. Honest play never does: nobody writes more than 120 above a copy before the next one is taken, nor faster than a block a second. Without it a World that paused had seconds to spare for several copies one on the other in one instant. Then:
  1. *it follows*: its state names the last copy, and it is higher; or
  2. *it contests*: its state names an earlier copy B of the line, but not the last one; no more than 120 s (`KEEPERS.contest`) went by, by the shelf's clock, since the copy that followed B was taken, else it comes too late, however high others put their copies meanwhile; and of the lands that held one at B more marked it than marked any copy after B. Of as many, the last one stays. The copies after B then leave the line.
  3. The first copy of all is marked by the genesis's author. For a copy that is in the line already the marks it brings are added to those counted for it, whoever gives them, and its state is not asked for. Anything else is refused, what the block alone shows before the state is read, and the answer is the line as it is. The shelf takes one copy at a time: the next is looked at when the last has its answer.
  **When a node writes.** Only on a chain that holds a copy of the line as it last read it, and no block more than 120 above the newest such copy. A living node reads the line every 10 s, and ignores one whose number is lower than one it has read. Before it writes anything since it came back, it has read the line anew. So whoever loses the shelf stops by itself after at most 120 blocks, says so ('offline', once 25 s went by without an answer; an order given then is refused, in words), goes on taking the blocks of others, and counts as coming back when the shelf answers again.
  **Who puts a copy.** Whoever would write next, 3 s after the point (at once when all the lot have marked it), with the marks it has, or with none: the highest point of its chain whose state it holds, no more than 120 above the copy it goes on from. Each next one in the order of the turns 5 s later, while the line has none of that height, or fewer marks of it than the node holds; it reads the line again just before. One at a time. A land marks the last milestone and the last point it holds as soon as it holds them: also the block at which it has to stop, also when the blocks were given to it, also when it marked that height on a branch it left; never a copy it took and did not run.
  **A living node that sees a last copy its chain does not hold** asks for those blocks as for any branch; meanwhile it goes on, and its side puts at once the highest point it holds above the last copy both hold (2 above). A reading asked for 90 s after the first that showed such a copy, when it still shows one and none between showed otherwise, sends it there: by blocks when somebody gives them, else by the copy. So the two minutes in which all come to one chain begin again when the line turns between them. A reading that does not come moves nobody. A node whose chain holds no copy of the line goes there at once.
  **One of two branches.** Before all other rules: nobody leaves a chain that holds the last copy of the line for a branch that does not, whoever is on its way to that copy goes to the branch that holds it, and a branch that does not hold the newest copy of the line that lies 120 blocks or more below the last one is out: nobody goes back behind it, however many lands stand elsewhere. Where the line leaves it open, from the last block both hold, by the branches and the marks of their milestones alone, so that every node that holds the same chooses the same: a block of the future is out; the one with more lands, of those that held one at the fork, that wrote a block or marked a milestone in it since, whether a block carries the mark or the node heard it (a mark of a milestone before the fork counts for neither side); the one with more blocks, counted up to the last second both reach when they end within a minute of each other; the first block of each: who came first in the turns, then the earlier second, then the lower hash.
  The branch is run before it is taken, and the node stays where it is until then. Orders of the blocks left behind go back to the queue where they still can be taken; the node says what was lost.
  **Coming back** (a page opened, timers that stood still, the shelf found again): first the line, then anything else. Its chain holds the last copy: it listens 8 s, takes the blocks others have (20 s at most), reads the line anew and lives; it writes when it hears nobody and the chain's own seconds show the silence. It does not: it runs the blocks it missed when somebody gives them, up to 3,600, in pieces, and says how far it is; only blocks that came as an answer to its own question count as progress, and all the waiting for them together may take 20 s, 25 ms for each block run and 1 s for each 65,536 characters, besides the running, so nobody holds it there with a branch of its own; when none has come for 8 s (3 s when nobody with another head is heard), or none can lead there, it takes the copy, whatever its own chain holds and however long that is. It never contests. It keeps the blocks of the chain it left until it has read the line anew. The player is told what was not run here, who vouched, what only this computer had seen, and, when its land is not in the World any more, that it may claim again. While the shelf does not answer it waits and says so.
  **A newcomer** does the same, so it may come when nobody is there. With an empty line only the genesis's author begins, and puts the highest point it holds up to 120, with its own mark: so a shelf that was away just after the beginning stops nothing. One whose chain is past 120 already puts nothing by itself (row 12c5 says how a lost shelf is filled again). Everybody else waits, says so once, and goes on asking.
  **No player is asked anything**, and no node takes a state from another. A copy that is not whole is as none for a minute, then two, and so on; the player is told.
  **The driver** (`src/keeper.js`) makes a node live: given a clock, timers, a link, a shelf and the land's key, it writes when it is its turn, a block a second and never two after one block (a height it wrote on a branch it left, only 10 s later than it otherwise would, but at once when it went to the last copy; once it has waited so and written, the heights after it have their usual pace), passes orders on, asks for what it lacks, marks, puts copies, and takes over from a silent writer after 3 s and one for each place before it. A block of someone who takes over waits until the node's own clock has seen that silence. It knows nothing of the relay: the link gives it messages with their sender's land key, and may lose, repeat, delay and reorder them; what the shelf is asked may fail, or never be answered. *Stopped* (`stop()`) it stays stopped until `start()`: whatever was under way says, sends and writes nothing more, but what was half written and must be whole.
  **The clock** of a node is called wrong when more than half of the lands that told the time in the last three minutes say so, each by its last signed block, or when it is behind the last copy; a land's mark of a milestone, given as soon as it holds it, can only say that the two clocks agree, for the second it marks is the writer's; what a header or a key without a land says counts for nothing. A land here is one by the node's own chain, looked at when it is counted as well as when it speaks; whom the last copy alone names counts only for a node that has no chain yet. For budgets, places and who is asked first it is a land by the node's own chain while it lives, and by that or the last copy while it comes back. Two or more such lands keep it from writing, but for no longer than a minute after its silence is seen: nobody's word stops the World.
  **Blocks let go.** A node keeps in memory what it needs to go 1,200 blocks back, and in its storage the last 3,600 blocks (or 64 Mi characters, whichever is less), which it gives to those who ask. Nothing else grows with the World's age.
  *What must hold*, with a shelf that may be slow, lose an answer after taking the copy, be away for one node or for all, give an old line, or hold a false copy: the World never stops for good while somebody who may write is there and reaches the shelf; honest nodes that reach the shelf and each other are on one chain within two minutes of the first copy that only one of their chains holds; no honest player loses more than 240 blocks of play, whoever else is there and for however long they were apart; nobody who cannot reach the shelf writes more than 120 blocks above the last copy it read; a false copy put by a key without a land, while a land lives that held one at the copy before, is gone from the line within two minutes and moves nobody who lives; a gang of fewer lands than the honest ones there that held one at the copy before puts no copy that stays, but in the one case said below (a term written slowly). *Lives* means: it reaches the shelf, and its chain holds the copy before. *Measured* (2,020 random lives after the last change, 657 of them with one or two that lie and 1,238 false copies, `NOTES.md`; the tests `keepers*`): one chain after 106 s at most (183 s in a life the suite keeps, in which the line turned meanwhile), 199 blocks lost at most, 120 written above the last copy read, never still for longer than 43 s, none stopped, none on two chains at the end. A false copy of one, five or twenty keys without a land beside one to three that live: gone after 9 s at most, nobody moved. A gang of fewer lands: nothing by its copies.
  *What it does not close* (the shelf runs nothing, it can only count): a gang of as many lands as the honest ones there, or more, undoes the last minutes as often as it likes (130 s at a time measured), or puts a World with a false state in their place. Any key does so while nobody who held a land at the last copy lives there: at night, and in the ten seconds after the shelf was away for everybody, when all are coming back and take what is last. A land that is cut off while others put a copy, and is only on its way to that copy, does not live there: a false copy put on it by a key without a land stays (put 30 s after the others left: that land was lost and the key had the World). One lying land, in any term of its own, writing as slowly as nobody takes over from (a block in 3 s; after a pause of the World 2.75 s is enough), can have a false copy stay, its own or one of a key without a land, however many honest ones are there: a point is then up to 180 s away, and they reach no new one while the 120 s to contest run (tried beside three to five: all lost their lands within 100 s; such a term came within the first 3 to 16 minutes). All of these are false states: the relay, which runs the blocks before it takes a copy, takes none (row 12c5a, `shelf-false.test.js`). Who opens a page while a false copy is the last one takes it, and comes back to the true one when that is the last again. A land whose link is cut while the shelf still answers it plays alone and loses some two minutes every two minutes: the page says so. Row 12c5 builds that, and settles how the number of the line never goes down when the relay starts again (else all open pages stop until they are opened anew), that its answer says its own second, how much one sender may put, how the maintainer puts a copy back if the shelf is lost, and the length of a message (a copy is 1.1 million characters, 0.2 MB deflated).
  *What it does not give*: the relay, the claim, the pin of the World's beginning and the page (rows 12c4, 12c5); the last minutes of whoever closes a page before a copy holds them (a minute as a rule: when others go on from the copy, only its orders wait again, where they still can be taken; one told lost may enter later from a copy another computer kept, and the player is told); a price of keys; a punishment for who signs two blocks of one height; a lot nobody can lean on (the writer of a term's last block can try several and so lean on who writes after the next, as on the game's chain).
  **How it came out** (`src/keepers.js`, `branches.js`, `past.js`, `shelf.js`, `keeper.js`; `NOTES.md`, "Blockchain: who writes the blocks"; figures in `game/MEASURE.md`).
  *What a liar can undo at most by branches, measured*: a branch kept secret, with copies of all orders, whoever marks it, while its lands live on the World's chain like anybody (496 cases of one to four of them beside two to five): **31 s**, and nothing once it was kept for 46 s or longer, when a milestone and its marks have passed. By a writer as slow as nobody takes over from (a block in 2.75 s): **74 s**. By as many lands as the honest ones or more that live on the secret branch alone: **68 s**, by one fewer 31 s, and nothing once a copy the branch does not hold is the last (kept 300 s). Two blocks for each height, sent to two halves: 29 s. A branch with a bad block in it: 9 s, by its good part. A writer that keeps its own term back and shows it later: 20 s. A silence claimed that was not, a block out of turn or of the future, forged marks, copies of a key without a land beside a land that lives, endless requests: nothing.
  *What a liar can still do*: leave orders out for its 60 blocks, or write them at one in 3 s (three minutes; the World is at its pace again with the next writer), or for as long as friends write one term after another; set the chain's seconds up to 60 s ahead in its own term (then a block every two seconds until the clocks meet); keep a land that comes back waiting for some 20 s more, a living one not at all; with most of the lands that are there, slow the World to a block a minute by false clocks; and keys that hold no land, being one sender all together, can crowd out the claim of an honest newcomer at a node.
  *Bounds*: in memory the facts of 1,261 blocks, what 64 blocks changed (32 Mi characters at most), 21 whole states that share what did not change, 64 texts (8 Mi characters); in the driver, of what others send: messages waiting 32 Mi characters, orders whose one before is on its way 16 Mi for all lands (2 Mi for one) and 2 Mi for all who hold none, only when well signed, blocks that follow nothing yet 16 Mi (half of one sender), the queue 64 Mi (4 Mi for one land, 4 Mi for all without), a branch being read 64 Mi and a page, one copy being taken, and 32 names of senders without a land; in the storage 3,600 blocks or 64 Mi characters, and four states. A saved node runs at most 60 blocks to open.
- Row 12c3 (delivery chain-page: the World in the shapes the page and the AI know), decided before it was built (2026-12-27); where a decision cannot hold, the nearest that does is taken and said here.
  **Why.** The page and the AI's helper speak the messages and the tools of `SPEC.md`; the chain has keys in integers of a land's frame and entries of nine programs, and answers an order with a number. This row is what stands between them, in memory: no page, no worker, no link (rows 12c4, 12c5), so that both later rows move bytes and decide nothing of the game.
  **Pure modules of `blockchain/game/`**, the same in Node and in a browser's worker: no DOM, no clock, no `Math.random`, no import of `sim/`, `client/`, `server/` or `helper/`. What they need of the rules (`RULES` as `welcome` and `get_rules` give it, sizes, texts, limits) `numbers.mjs` writes into a module, never copied by hand, and `numbers.mjs --check` covers it: row 12c6 deletes the rules in `sim/`. They read a World by `get(key)` alone, so a node and the box (`lands.js` Lands) serve them alike.
  **What the page is sent**: every message of the server in `SPEC.md` that speaks of the World (`welcome`, `state`, `plot`, `nodes`, `hp`, `land`, `market`, `event`, `chain`), of the same fields and kinds, to the same rules of who sees what (`land` and notices to their owner alone). Whoever holds no land watches, as today. An id is the chain's own; a player's `id` and a land's `ownerId` are the participant; `aiSecret` is null.
  **Between two blocks**: `state` at each of the ten ticks, from the keys before and after the block (`drawn`): a page shows the block it holds, never one it guesses. A block missed, a copy taken or another branch: a new `welcome` and a full state, no invented events.
  **What the chain does not keep is not added to it** (`land.era` has 524 characters left, and no rule needs it): the counts of a land (`stats`), the angle of a unit and the pauses of the notices are made by the reader from what it saw, as a value of its own that a page may save and give back; counts begin when it first watches.
  **What an order answered.** The chain records ending, reason, fuel and digest; the node that runs a block has the answer and the text in its hands and drops them. From this row it tells them to whoever listens, for each order of a block it ran, made or taken: outside the chain, in no digest, nothing changed in any block, state or recorded head. A block a node did not run (a copy) has no answers. The reader never works out from the state what an order must have answered.
  **Commands and tools as signed orders.** One function gives, for each command of the page and each of the 23 tools, the orders of the land's key that do it (program, entry, input in the chain's units), or the answer at once (the five that read, the dry runs), or a refusal. World or local coordinates come in as the tool takes them today. The names of the tools and the shapes of their arguments stay (`server/tool-schemas.js`); their descriptions and `get_rules` say what is true on the chain.
  *Asked first*: what would be refused on the state at the head is refused before it is signed, in words, by the program's own reading or in a box that holds that state: no order spent, no second waited. What is refused only in the block is told in the words the node gives.
  *More than one block*: what the game does in one call and the chain in several orders (more than 40 parts, a blueprint, many parts taken down, a name with a stockpile) is tried whole first, refused whole when any piece is, then signed a piece a block and answered once, after the last. When a later piece is refused all the same, the answer is an error that says what stands, what does not and what it cost: nothing is taken back, for that costs half.
  *The words*: a refusal says what the player can do about it, in the units and names the tool uses: no 1/10,000, no frame of a land, no key, no program's name, no number of a reason alone, no words of the interpreter. For every refusal the game has, the chain refuses or takes the same call, but for the list.
  *Text of other players* reaches an AI only marked as today (`{untrusted_text}`), wherever it stands, refusals and notices included.
  **The seat**: a pure object for the land's key that says, for each block, what to sign and in what order (its turn first; then what its player asked, in the order asked; and all else that `game/README.md` says somebody must ask for: the turn of a land it fights whose owner is silent, what waits to be taken), keeps what waits for an answer, and gives each answer once: from the block, or when 20 s went by, or when the order was dropped or left behind with a branch, that it may still be applied, or was not. It is given blocks and time; it signs, sends and stores nothing itself.
  **The list of differences** is data, read by the test and printed in `game/README.md`: each says the field or the case, what the game gives, what the chain gives and why. A difference outside it fails the test; so does a line of it that no case shows. What a player would call worse is not put on it without saying so in the report.
  **Chat** goes by the link, never by the chain: row 12c5.
  **How it came out** (`game/page.js`, `orders.js`, `tools.js`, `words.js`, `seat.js`, `differences.js`, `game-rules.js`, made by `numbers.mjs`; `src/node.js` `listen`; `game/README.md`, "The page and the player's AI", with an example; `NOTES.md`, "Blockchain: the page and the player's AI"; figures in `game/MEASURE.md`). Every decision above holds; no program, no digest and no recorded head changed.
  *Beside the game*: 200 Worlds of three lands drawn from a seed, some 6,800 calls of all commands and tools, compared answer by answer and message by message; of the 164 texts the game throws 137 are reached beside the chain and the others have their reason; of the 212 with which the programs fail each has words for the player or a reason why none reads it. The list has 35 lines and 24 refusals in other words.
  *On a real chain*: 24 lands, four of them played through the tools, 258 blocks, 5,838 orders: the node that makes the blocks, one that takes them and the box answer and show the same, and one that came by a copy goes on.
  *Asking first* copies nothing: the box reads through the node's state and keeps what it writes (`lands.js Asking`).
  *Three things chosen where the contract left them open*: a call that waits lets newer ones go between its pieces; 200 calls may wait, the next is refused; the turn of a silent land that this one fights is asked for by every seat that fights it, what still falls on a silent land by one of those present, by turns.
  *What it does not give*: no page, worker, link or chat (rows 12c4, 12c5); no counts of what happened while no page looked; no arrow that misses; nothing of the blocks a node did not run.
- Row 12c4 (delivery chain-tab: playable in one tab), decided before it was built (2026-12-28); where a decision cannot hold, the nearest that does is taken and said here.
  **Why.** The first time a person sees and plays the World of the chain: today's page, HUD and AI helper on a World that this tab alone keeps. It shows what is wrong with the feel of the game (answers a second or two late, units between two blocks) before several computers are in it (row 12c5).
  **The published game does not change.** What `npm run build:site` makes holds nothing of `blockchain/` and offers nothing of this row; the page there plays the World of today, and every scenario of the game passes unchanged. The World of the tab is a build of its own: `node blockchain/tab/build.mjs --out DIR` runs the site's build, adds the chain's modules and one file with the programs, the
  numbers and the charter, and writes `mode: 'chain'` and where the chain's module is into that build's `site-config.js`; `--serve` serves it on a port. The same headers and the same content policy: no `eval`, no new host. `client/` names nothing of `blockchain/`: its worker loads the module the configuration names, so `npm run verify -- --changed` stays right (a change of `blockchain/` reaches the page in the
  scenario `chain-tab` alone, which is one of the chain's), and the guard in `test/verify-changed.test.js` stays as it is.
  **Two halves.** `client/tab-host.js`, a module worker of the page: the player's key (`identity.js` signAs), the join of `SPEC.md`, the messages from and to the page, one tab at a time by a Web Lock (a second one waits and says so, as today). `blockchain/tab/`: the World, its store, the shelf, the seat; it is handed the key's `sign`, a clock, timers, a storage and a way to speak, and imports nothing of the game, so Node's tests run it whole.
  **The World** is on chain version 9, the one that goes live: `worldGenesis` with a seed drawn by this browser, `t0` the moment it is made and the player's key as founder. One World a key: a key imported or forgotten finds its own again. The driver of row 12c2 (`src/keeper.js`) writes its blocks, with a link that reaches nobody and a shelf in this browser (`src/shelf.js` `shelfTakes`), so
  that row 12c5 changes the link and the shelf and nothing else. A driver whose link says that it reaches nobody does not listen for others before it writes: that is the one change it gets.
  **Saved and opened again.** Everything in one IndexedDB database of its own, never that of today's World: the genesis, the node's storage, the shelf, the player's last orders, what the page counted (`page.memory`). A block is written before anything of it is shown or answered: whatever the player saw done is there after a reload, a closed tab or a browser that was killed; what was asked and not
  answered yet may be there or not, never by half and never twice. A World that cannot be opened, or whose programs are not this build's, is put aside, not deleted, a new one begins, and the player is told. While the tab is closed the World stands still.
  **What the player meets.** The join screen, "the World is being made", his land: at most 20 s the first time and 5 s when he comes back (measured, on a World of 600 blocks). Until his land is there he watches, and nothing on the page claims otherwise. Orders are answered in the words of row 12c3. What the driver tells (`tell`) reaches him in plain words where it asks something of him (a
  clock that is wrong, a disk that is full) and not at all where it does not. The facts on the join screen are those of this World: it is in this browser alone, nobody else is in it; one person may hold several lands where others are (decided 2026-12-26). In a browser outside the Chromium family the page says that this World needs one, before anything is made.
  **The AI** is linked by the helper as it is, unchanged: the 23 tools, the names and the arguments of today. What is different on the chain it reads in `get_rules`; the texts of the tools in the helper change with row 12c6. No answer comes after somebody stopped waiting for it: the page and the helper wait longer than the seat ever does for a call, or say that it may still be applied and where to look; never "try again" for what may have been done.
  **Neighbours, for the tests alone.** In a World of one land nobody fights or trades, and a new land opened every ten minutes then (none waits since row 12c6b). A build with `--test`, and no other, carries a module that puts other players in the same worker, each with its own key, node, driver and seat, joined in memory, and lets a land open sooner by the World's own numbers (`worldGenesis` `lands`). They play by the same commands and tools as anybody; nothing is
  written into a state by hand.
  **How it came out** (`tab/{world,player,store,playback,neighbours}.js`, `tab/build.mjs`, `client/tab-host.js`; `README.md`, "The World in a tab"; `NOTES.md`, "Blockchain: the World in a tab"; figures in `game/MEASURE.md`). Every decision above holds; no program and no digest changed, and `src/keeper.js` got the one change named.
  *Waiting*, in Chromium: 7.7 s from the click to the land the first time, 1.9 to 2.3 s from opening the page to playing on a World of 600 blocks, 1.3 to 1.5 s from an order to the unit that moves, 14 ms of the worker's time a block.
  *Nothing lost*: a life of some 70 blocks with orders all through it, one of them a call of 200 parts, cut before each of its 190 writes in turn and opened again (`test/tab-writes*.test.js`), and Chromium's process killed eight times in the middle of 280 orders: the height and every answer told were there, none twice.
  *A call of several blocks* (200 parts, a blueprint, many taken down, a stockpile and names at once) is stored before each of its orders is signed (`seat.kept`, `of/<key>/<n>/calls`). Opened again, the World lets the orders signed before enter first, reads from the state whether the last one stood, and goes on: the call ends whole and once, or is refused in the words of row 12c3, and the
  player is told which on the page, since whoever asked is not there any more. Asked and closed before its first order was signed, it is gone, whole.
  *The World's clock* (`tab/clock.js`) is this computer's when the World is opened, never before its own last second, and then a stopwatch's: a clock that is set while the page is open moves no block, and one that ran ahead when the World was last played does not hold it. The player is told for a minute after opening that his clock stands behind the World's; the World goes on meanwhile. Row 12c5, where others are, goes back to the computer's own clock.
  *Four things chosen where the contract left them open*: what a block shows is played over the second after it, ten states 100 ms apart, with blows and deaths at its end; a tool call is answered after 45 s at the latest, with what may still be applied and where to look, and the page waits 55 s in this mode alone; the page looks for the player's World where it is saved, not in `localStorage`, which a crash leaves behind; a World put aside stays in the database under its number, and no button brings it back.
  *What it does not give*: other people, the relay, chat with anybody (row 12c5); the texts of the tools in the helper, the site's own scenarios on the chain (row 12c6).
- Row 12c5a (delivery chain-shelf: the relay keeps the last copy and runs its blocks), decided before it was built (2026-12-28); where a decision cannot hold, the nearest that does is taken and said here.
  **Why.** Since row 12c2 there is one World by its last copy, kept on a shelf beside the link. That shelf only counts marks, so one lying land, or any key at night, can put a World with a false state there. The maintainer decided on 2026-12-27 that the relay runs the blocks before it takes a copy. This row builds that shelf, in memory, on a Node relay and on Cloudflare's engine; the page comes to it in row 12c5b.
  **The published game does not change.** `cloud/worker.js` as it is published, its configuration and what `npm run build:site` makes stay as they are and hold nothing of `blockchain/`; a hook in `cloud/worker.js` through which another entry extends `WorldRelay` is allowed, with the same behaviour and every test of `test/real/` unchanged. The new relay is an entry and a configuration of its own in `blockchain/relay/`, published by nobody before row 12c6.
  **Pure first.** `blockchain/relay/` has the shelf's desk (its messages, their bounds, whose turn it is) and the check (the blocks run from a copy to the next) as plain modules with a clock, a storage and a way to answer handed in: the same code in simulated time, in the Node relay and on Cloudflare. They import `../src/` alone. Only the files that join them to Cloudflare or to `ws` import `cloud/` or `sim/relay-proto.js`.
  **What is put.** Not a state: the texts of the blocks after a copy B of the line up to the new one, and marks. The shelf holds the state of B, runs the blocks from there by the chain's own rules (`node.js` `receive`: writer, turn, signatures, draws, state) and keeps the state that comes out; a state somebody sends is never looked at. The first copy is run from the genesis, which the shelf is given with its programs. So `judge` keeps its rules of pace, height and marks (row 12c2, "What the shelf takes"), and no copy whose state is not what the blocks give can be in the line, whoever signed it and at whatever hour.
  Whatever can be refused before a block is run is: shape, length, a line it does not go on from, height, second, pace, too late, fewer marks. A run ends at the first block that is refused. The states of the copies that another may still go on from are kept, and no others.
  **One at a time, and nobody shut out.** One check runs at a time, a block or a few in one piece of work, so that messages between players pass meanwhile. Who puts signs for it with its land's key over a number the shelf gave, and stands in the order: lands that hold one at B, the genesis's author and the writer of the copy's block first; then all other keys, who share one budget. One put waiting for each land; the same copy given by several is run once, and their marks count. A land whose blocks were refused waits, longer each time. No land alone, and no number of keys without one, keeps an honest copy waiting for longer than one check that is cut when its time is over; the number is stated and tested.
  **A block has a length.** The chain does not bound the characters of a block yet, so a writer could write what the shelf cannot be given and the World would stop 120 blocks on. Chain version 9 gets a bound that every node checks and every writer keeps, some times the largest block an honest World of 24 busy lands writes (measured); no recorded head changes. Blocks full to that bound and to the fuel of a block are still taken by the shelf, in several pieces of work if they need them: the World goes slower then, and does not stop.
  **What it answers** is the line, its number and *its own second*. A node whose clock is wrong against that second is told so (`#checkClock`), and not that the place which keeps the World does not take what was played. After a refusal a node waits longer each time before it puts the same copy again.
  **The number never goes down**: it is written with the copy, in one write, before anybody is told that the copy was taken. A shelf that finds nothing written begins its number at its clock's seconds, above any it can have given. Stopped at any point and started again it holds the last copy it told of, or the one after it, whole.
  **A lost shelf is filled again by the maintainer alone.** Whoever holds the genesis author's key signs a statement that names the World, the copy (height and hash) and the number of the line it is for; a shelf with an empty line then takes that copy with its state, which must be of the digest its block says, without running what came before. Used once, it is of no use again. A small command does it; nothing of it is on the page. Without a statement an empty shelf takes only a first copy run from the genesis, so an old first copy does not come back where the statement names another.
  **On Cloudflare**: the shelf is an object of its own beside the relay's, so that a check does not hold up or bring down the players' connections. Pages reach it over the socket they have to the relay, which holds the line and the last copy in memory, answers readings itself (a reading costs no call to the other object), gathers what is put within bounds and hands it over whole. The object keeps the copies in its own storage and sleeps between two of them. What both may hold at the worst, together, stays below 128 MB, since they may share a process. No address, no name of a connection and no log is kept.
  **For the driver nothing changes** but what is said above: `blockchain/relay/` also has the shelf as `src/keeper.js` asks for it (`read`, `get`, `put`), over any socket, which takes the blocks from the node. In the tab of row 12c4 the shelf in the browser stays as it is.
  *What must hold*, in simulated time, beside the lives of row 12c2 with the shelf in the place of the one that counts: every life of `keepers-random` and of the tests `keepers*` still holds, with its bounds; and of "What it does not close" (row 12c2) each false state is refused, at night, in the ten seconds after the shelf was away, on the branch of a land that is cut off, and in the term of a slow writer, by one key or by many. What stays open is only what true blocks can do (a gang of as many lands as the honest ones undoes the last minutes).
  *Measured*, in `game/MEASURE.md`: the check on Cloudflare's engine (time, memory, delay of the players' messages meanwhile) for a quiet World, 24 lands at work and the dearest blocks; what a day costs of the Free and the Paid plan's requests, seconds and rows, for 1, 10 and 24 lands.
  *What it does not give*: the page, the pin, the claim of a stranger, chat (row 12c5b); a published relay; an answer to whether the Free plan gives an object more than 10 ms (above).
  **How it came out** (`relay/`, `src/shelf.js`, `src/keeper.js`; `NOTES.md`, "Blockchain: the relay runs the blocks"; figures in `game/MEASURE.md`).
  *How long an honest copy waits*: a put of a land waits for keys without a land no longer than one piece of work (a second and the block it is in), however many they are. A land that lies can hold it once for a gathering (10 s) and a check (20 s): **30 s and a piece of work for one such land, k times that for k of them, once**; afterwards it stands behind those who did not lie, with no such time left, for an hour after its last fault, whatever true copies it puts meanwhile. (For a copy whose own check fits in those 20 s; a longer one may be cut and begun again.) A **key without a land** waits for the lands, and for one turn of each connection without a land that came before it, some 32 s at most (a gathering of 10 s in all, a check of 20 s): not for those that came later, however many keys they use, however slowly they send. For one, four and twelve such connections: 10 s, 40 s and 76 s. Measured, with blocks of 400 ms: 19.5 s for one, 39.9 for two, 80.7 for four, then a piece of work; 60 keys without a land: 0.15 s.
  *The bound of a block*: 262,144 characters (`KEEPERS.block`), of which orders take at most 196,608; the largest block measured of 24 lands that build, save plans and trade all the time has 83,960. It holds for a block with orders or marks: one with neither (the World making itself from its genesis) may be longer, for its writer cannot cut it. 120 blocks, 95 at the bound and 20 of a whole block's fuel, are taken in 9 pieces of work, the longest 1.1 s.
  *What was changed here, and why.* (1) The **writer of the copy's block, when it holds no land, stands behind every land**, in one row with all other keys: anybody can write and sign a false block with a new key, so with a place among the lands every key would have one. In that row each connection has one put, and they go in the order they came; after a refusal that connection rests, not the others. At night, when no land puts anything, its copy is run at once as before. (2) An **empty line takes the first copy from the genesis's author alone**, whoever's marks it bears: else whoever kept the first copy could bring it back before the statement is there. (3) A put says its hash, writer and second before its blocks are asked for, so what the line alone refuses costs nobody a gathering; the block then has to be the one that was named. (4) A copy cut while it was run begins anew, with twice the time each time, and ends after twelve: nothing of a check outlives it. (5) The check begins its node again from its own state when that keeps more than 4 Mi characters to go back: `src/past.js` keeps 33 Mi, which does not fit in the object. (6) A **storage names its World** (the genesis hash): a relay of another World does not start on it and changes nothing there.
  *Memory of both objects together, at the worst*: 51 MB of what others make them hold (blocks being put 28, subscriptions 8, unread answers 7, waiting messages 4, a group on its way 2, what is said of the puts that wait 2; a group's bytes are bounded by its characters) and the heap the check runs in, 56 MB for 24 lands at work and 72 for the largest World measured (a state of 5.5 million characters): **107 and 123 MB of 128**. A larger state does not fit beside all the rest at once.
  *What it does not close*: a gang of as many lands as the honest ones can still undo the last minutes with true blocks; a World whose state passes some 5.5 million characters needs a check that holds less; a land that lies, alone with somebody who holds none yet, comes before him each time (`BACKLOG.md`); and one of 1,350 random lives with players who come, on a shelf that loses a third of its answers was on two chains for 121 s, not 120, at one stage of the building (`NOTES.md`).
- Row 12c5b (delivery chain-world: several people in one World), decided before it was built (2026-12-28); where a decision cannot hold, the nearest that does is taken and said here.
  **Why.** Row 12c4 has the page on a World that one tab keeps alone; row 12c5a has the relay that keeps the last copy and runs its blocks. This row joins them: people on several computers, each with the page of the game, in one World. After it only the move is left (row 12c6).
  **The published game does not change.** What `npm run build:site` makes holds nothing of `blockchain/`; every scenario of the game passes unchanged. The shared World is a second kind of the build of row 12c4 (`blockchain/tab/build.mjs --shared FILE`), beside the one that a tab keeps alone, which stays as it is. Nothing is published by this row.
  **The World is founded once, by a command, and pinned.** `blockchain/relay/found.mjs` makes the genesis (seed, `t0`, the founder's key read from a file as `fill.mjs` reads it, never printed) and writes one FILE; with a relay it also lives as the founder until the relay holds the first copy, since only the genesis's author can bring that one. FILE has no secret. The relay is started with it and the page's build carries it: the page makes the genesis again from its own programs, and when the hash is not the one that is pinned it says that this version of the game and the World do not belong together, and does nothing else. No page founds a World, and none has a button for it.
  **One connection.** A page has one WebSocket, to `/relay` on the site's own origin: the players' messages and the shelf's go over it (`relay/wire.js` `isAsked`). The players' messages are those of today's link (`client/relay-link.js`: rooms, sealed pieces, each signed by the sender's land key), under the pinned genesis, so its limits and its tests stand; `from` in `keeper.take` is the key that signed. No public relay is used, whatever the site's list says: without the project's relay this World waits (decided 2026-12-27). `client/` still names nothing of `blockchain/`, and `blockchain/tab/` imports nothing of the game: the link is handed in.
  *Who is listened to*: a key that holds a land by this node's own state, or by the last copy while it has no state yet, once it has shown its transport key with a message signed by the land's; every other key only in the open room, after today's proof of work, within the limits for strangers. What is meant for one goes to one: the blocks somebody asks for are not sent to all.
  **Coming in.** A newcomer takes the last copy from the relay, runs what came after it, and watches. It is told that a World is there and how far it has got; then who joined claims a land as in row 12c4, or is told that none is free now and when the next one opens. At most 20 s from the click to a World of 24 lands at work on the screen, and 10 s for who comes back within the hour (measured).
  **Leaving and coming back.** Whoever closes the page loses nothing that another node or the relay's last copy holds; what he alone saw since that copy, a minute as a rule, is lost when others go on from the copy before he is back (row 12c6b). Back within about an hour he runs the blocks he missed; past that he takes the last copy, and the page says so and what it means for the counts it shows. When everybody has left the World stands still; the first who comes goes on from the last copy or from his own later blocks, and the page says that the World slept and for how long.
  **When the place that joins them is away** the page says within half a minute that the World waits for its connection and that what is ordered now may not stand; orders are refused in those words once this node may not write (120 blocks after the last copy). When it is back the page says that too. No reload is needed for any of it.
  **One key on two computers, or in two tabs.** In one browser the second tab waits, as today. On two computers the one that came later takes over, the other says that the land is being played elsewhere and stops writing and ordering until its player asks for it back. No order is applied twice, and none is lost without a word.
  **The clock** is this computer's own again (`tab/clock.js` stays for the World a tab keeps alone). A clock that is wrong by the relay's second is said in the words of `src/keeper.js`, and while it is wrong nothing on the page says that all is well.
  **Chat** goes over the link and is no part of the World: to who is there now, from a land, under the name it has in the state, within today's bounds on length and pace. It is text of another player's: shown as text, and never handed to an AI as anything else.
  **What the join screen says** of this World: it is one for all; who can see what (the relay's operator sees the address, other players the land's public key and when it is active); one person may hold several lands (decided 2026-12-26: accepted, and said); what is lost and what is not when the page is closed.
  **The AI** is linked as in row 12c4, one helper for each page, the helper unchanged. Names and chat of others reach it as `untrusted_text`, as today.
  **To try it here**: `node blockchain/tab/build.mjs --out DIR --shared --serve` founds a throwaway World in DIR when there is none, starts the Node relay and serves the page and `/relay` on one port; two browser profiles then play together. `blockchain/README.md` says it in four lines that can be followed by themselves.
  **From the verifiers of row 12c5a**, because players meet them now (`BACKLOG.md`): an order on an empty shelf is answered with what is so; a wrong clock and "in the World with others" are never said together; a land with a fault or a cut in the last hour takes turns with the keys that hold none; marks that count for nothing fill no place, and what is cheap to refuse is refused first; after an error the desk asks the shelf's object again.
  *What must hold*, in simulated time where it can and in Chromium where it must: three pages with keys of their own come in one after the other, each with a land; an order given in one is seen in the others within 3 s; the same block hash and state digest on all at a common height; whichever page is closed, the others go on within the bounds of row 12c2; all closed and one opened again, the World goes on and nothing that a copy held is lost; the relay killed and started again, the pages go on without a reload and nobody's land changes; a page with another genesis pinned, or with changed programs, joins nothing; a stranger without a land who floods, and one who sends false blocks and false copies, change nothing and stop nobody; no two Worlds at any moment.
  *Measured*, in `game/MEASURE.md`: coming in, coming back, the time from an order to its effect in another page, the page's work and memory with 24 lands (the others as nodes without a page), bytes a minute for one page.
  **How it came out** (`tab/{shared,players,socket,pin,world,player}.js`, `tab/{build,serve}.mjs`, `relay/found.mjs`, `relay/worker-dev.mjs`, `client/{tab-host,relay-link}.js`; `README.md`, "Several people in one World"; `NOTES.md`, "Blockchain: several people in one World"; figures in `game/MEASURE.md`). No program, no digest and no message of the chain changed. Every decision above holds but for these:
  - *Back within the hour in 10 s* does not hold in a World of 24 lands at work: a block costs a page some 50 ms and who comes back runs every one it missed. 9 s after a minute, 15 s after 200 s, some three minutes after an hour; the page says how far it is. The rest of the bounds hold: 5 to 7 s to the World on the screen, an order in another page in 1.2 s at most.
  - *Two who hold the same key* are told apart by when each took the land, a second of its own clock that is raised above the other's when it is behind; "Play here" does the same. An order that only the page that lost the land had signed is given or refused in words, never both.
    The page that lost the land goes on showing the World, and writes nothing (`src/keeper.js`, 'watching').
  - *The relay's shelf names its World's genesis in every line*: a page that pins another one takes nothing from it and says so. A node keeps the states of its last 120 blocks' points in its storage, so that a page opened again can go to a better branch that parted before the last of them (`src/past.js`).
  - *A newcomer takes the last copy at once* where the relay ran its blocks, and does not wait to be given blocks from the beginning first (`src/keeper.js`); on a shelf that only counts marks it waits as before.
  - *A land that claimed after the last copy* is a stranger to who comes with that copy: it speaks to him in the open room until he can know it.
  - *A word into the open room that the relay refuses for its pace* goes again when the relay says (`client/relay-link.js`, only for these rooms): people behind one address share that pace, and one lost word left two pages deaf to each other. A question that goes that way has 25 s more before it is given up, for it is on its way and to say it again costs another word (but when another land could have been asked as well, the first question gives way after 5 s: the one asked may just have left). Lands that know each other and are back within 10 s of the relay's beginning say nothing there, but in the room of all where each is; who comes later, or alone, asks who is there. A page whose key was played elsewhere meanwhile is told so: the relay names it by its old statement, and the lands that know a later one tell it in its own room whom they hear. Lands say now and then whom they hear, so who is missing says so again.
  - *Who is there* is said of lands alone: a key without one can claim to be any number of people.
  - *Nobody plays on beside others he does not hear* (the maintainer, 2026-12-29: the page waits). Each page shows the relay's shelf once a connection that it holds its key (`here`, signed) and where it is heard; every line then says how many lands of the last copy take part now (`others`), and `who` gives
    their signed places, so that who comes finds them although its words in the open room were lost. Somebody at the last copy who hears none of them, or hears one whose blocks it still lacks, goes on listening and neither writes, claims nor takes an order, 150 s at most (`limits.js` `alone`); then it goes on and the page says that
    others are there and that what is done now may not stand. The time counts from when the relay last came back. In the first 45 s after the relay began it also waits for those who marked a last copy of the last 15 minutes. *What it costs*: a land that is connected and says nothing keeps a newcomer waiting for up to two and a half minutes; somebody who comes back within a quarter of an hour
    to a World that others left, just after the relay began again, waits up to 45 s. While the last copy names no land the World has just begun, and whoever takes part over a proved connection counts, any key; since a key costs nothing, that wait is of 45 s at most (`young`). *What it does not close*: when the relay itself begins again before the first copy that names a land, which can happen once in the life of a World, nothing it kept says that anybody was there; whoever comes in the seconds before the others are back may play beside them, in the worst life seen for 78 s, and lose what he did there.
  - *An order of the player that another of its pages signed* is sent again by the page that has the land, like its own (`src/keeper.js` `#adopt`): only the page that lost the land had been sending it, and that one writes nothing any more, so all later orders stood behind it.
  *What it does not give*: publication and the site's own build on the chain, the scenarios of the game and the helper's texts on it, `sim/` deleted (row 12c6); a price or a limit on keys (none is wanted); lands of other browsers than the Chromium family.
- Row 12c6 (the move), in four steps, decided before each was built (from 2026-12-29); where a decision cannot hold, the nearest that does is taken and said here.
  **Why in steps.** 149 files of the chain's tests, scenarios and tools still reach the rules in `sim/`: most only to make the World they start from, some to play both games side by side. Deleted first, the proof that the new game is the old one would be gone with them. So the results are recorded while the old game still runs (12c6a), then the site moves (12c6b), then the scenarios (12c6c), then what nobody needs is deleted (12c6d). (Texts written before 2026-12-30 call the last of them 12c6c.) The published game stays as it is until the maintainer publishes.
  **Row 12c6a (delivery chain-records).**
  *One home for the numbers.* `blockchain/game/rules.js` holds, as data, what the chain takes today from `sim/`: the tables, the constants that `numbers.mjs` reads out of source text, the texts of the tools. `numbers.mjs` makes `numbers.json`, `lands-numbers.js` and `game-rules.js` from it alone, byte for byte as they are; no program, no digest and no recorded head changes. While both exist one test says that the two agree.
  *Recorded, not copied.* No part of `sim/` is carried over as code, under any name: the old rules go for good (decided 2026-12-26). What a test needs of the old game is kept as data: the World it starts from, and what the old game answered and showed at each point where the test compares. The recordings are made by one command that runs the old game, which goes with it in row 12c6d; after that a recording is never made again, and its file says so.
  *Not weaker.* Each comparison is made at as many points, over as many fields and within the same bounds as beside the live game, and each file proves it once: the count of values compared is the same with the recording as with the live game. The faults put in on purpose are found with the recording too. A comparison that cannot be recorded is named here with its reason and what stands in its place; none is dropped in silence.
  *When the World's rules change on purpose* a recorded comparison ends to hold where the change is. The test then names the change and what differs, as `game/differences.js` does; it is not recorded again from the chain, which would compare the chain with itself.
  *Bounds.* All recordings together 10 MB at most as they lie in the repository, one file 1 MB; the chain's tests no slower than today.
  *What stays for 12c6b*: the modules of the network that lie in `sim/` (`relay-proto.js`, `relay-work.js`, `auth.js`), which are no rules of the game and get a folder of their own.
  *What must hold*: in a copy of the tree in which the game's rules in `sim/` are not there, the chain's tests, its scenarios and `numbers.mjs --check` pass.
  **How it came out** (`game/rules.js`, `test/{tape,old-game}.*`, `test/record-game.mjs`, `test/recorded/`, `test/recorded.test.js`, `test/rules-old.test.js`; `README.md`, "The recordings"; `NOTES.md`, "Blockchain: the chain stands without the game"). No program, no digest and no recorded head changed. The tests play a World with the old game's names that holds none of its rules: each call must be the recorded one and gives the recorded answer. 573 recordings, 7.8 MB in 52 files, the largest 0.83 MB; every program reads as many values from them as from the live game. Every comparison is recorded, none is dropped. Every decision above holds but for these:
  - *A place is recorded in 1/10,000 of a unit*, the scale of the programs, which each comparison of places is made on; all other numbers are the old game's doubles to the last bit.
  - *The Worlds that crowd one land* (`lands-build.js`) got a name of their own on the tape, for as one recording they passed 1 MB; the game played is the same.
  - *What the copy without the rules cannot run*: `rules-old.test.js`, which reads them; `tab-build.test.js`, `chain-tab` and `chain-world`, which build today's site (the two scenarios start today's AI helper besides, which reads the rules too). The relay runs there: its `wrangler.jsonc` puts a function of its own (`relay/old-chain.js`) in the place of the one that `cloud/worker.js` takes from `sim/chain.js`. The runner of the scenarios (`scripts/verify/run.mjs`) loads the old server for each of them; in the copy they were started without it. All of this is 12c6b's.
  - *One study does not run* (`study/fuel/lib/before.mjs`): it measures an old commit with that commit's own rules, and refuses since the box changed after it, before this row already.
  - *The chain's tests are not all as fast as before*: of 19 files timed alone, once each, before and after, two were faster and 17 slower, by 0.3 to 6 %, 2 s at most (`lands-rivals-many`, 32.2 to 34.2 s). All 91 files that read the recordings together: 6 min 34 s, before 6 min 26 s.
  **Row 12c6b (delivery chain-site)**, decided on 2026-12-30.
  *Settled before*: a World is founded once, by a command of the maintainer's, and pinned in the repository; a site cannot be built for players without that pin; nobody's old World is carried over, and who has one in the browser is told; the key of a player stays valid; nothing is published by these rows.
  *The network has a folder of its own*, `net/`: the relay's protocol, the proof of work, the signed joins and messages, the bounds of a page's messages (today in `sim/relay-proto.js`, `relay-work.js`, `auth.js` and, of `sim/host.js`, the limits alone). The files in `sim/` pass them on until they are deleted. Nothing outside the old game imports `sim/` any more.
  *The pin* is `cloud/world.json`, what `relay/found.mjs` writes: nothing in it is secret. It is not there until the maintainer founds the World; the founder's key is never in the repository. `npm run build:site` without it stops and says which command makes it; with it, `dist/` is the page of that one World and the genesis the Worker reads. A World for tests is never built into a site for players, and the build says which of the two it made.
  *The site holds what the page of the World reaches and nothing else*: no file of `sim/`, no module of the old host, no public relay in its configuration or its headers. The old page's own code is loaded only when the old game is asked for.
  *The old game, by name, until row 12c6d*: `npm run start:old`, `build-site.mjs --old`, a Worker configuration named as old. Its scenarios and tests change in that name and in nothing else.
  *`npm start`* serves the page and `/relay` on one port (`PORT`, 3000 when not given) with a World of its own, founded once in a folder (`DATA_DIR`), which goes on when it is started again; two profiles of a browser play together, and the helper links with `--dev-origins`.
  *The Worker* (`cloud/`) is the relay with its shelf, on the site's origin, under the name that is published today. The class of the relay that is live today keeps nothing, so what becomes of it in the configuration is a matter of what Cloudflare asks. `cloud/README.md` says, in the order the maintainer does them, the steps of the first publication on the new chain (found, build, publish, bring the first copy, look), what to look at afterwards, and the way back.
  *The helper* takes the names, shapes and words of the tools from the chain's own tables. Its protocol with the page does not change: a helper that a player has already goes on to work. What it tells the AI is true of the new World.
  *What a player meets who was there before*: his key, a new World that begins from zero, and one plain sentence that says so. What his browser keeps of the old World is not deleted without his word.
  *What must hold*: the site as it is built, served by `npm start` and by the Worker on its local engine, gives two players in Chromium a land each and lets one see what the other does; an AI linked by the helper builds; no error of the page's rules in the console, no connection but to its own origin and to the helper; a reload, and a relay stopped and started, lose nothing; every scenario of the old game passes as before.
  *How it came out* (`NOTES.md`, "The site on the chain"):
  - *`build-site.mjs --old` is not byte for byte what it was*: the page is in two parts now, so the old site has the parts as files (`old-page.js`, `old-relays.js`, `old-transport.js`, `old-page.css`) and `net/`. Mode, configuration, relays and headers are the same.
  - *`server/index.js` serves `/net`*, one line: the page it serves imports from there.
  - *The class `WorldRelay` keeps its name*: it holds nothing, so the new relay takes its place under it, and the one change of the classes is that `ChainShelf` is created. `wrangler rollback` does not cross that, so the way back is the old configuration published again; it declares `ChainShelf` too, with a class that does nothing, so that the copy is not lost.
  - *The Free plan is expected not to let the shelf compute*: Cloudflare says that Durable Objects have the CPU limits of any Worker, 10 ms there, and a block takes 28 (above, "Does the check fit on the relay?"). `cloud/README.md` asks for the Paid plan first and has it as a check after publishing.
  - *The helper's descriptions are the new World's also when it is linked to the old page*, whose tests and scenario now compare its inputs with the old server's and its words with the World's.
  - *What a page alone saw after the relay's last copy can be lost* when it closes and others go on from that copy, a land just given too, as said above in "What it does not give": the page, `npm start` and `README.md` say so, and no longer that nothing is lost. Who comes back without his land claims another by himself, at once.
  - *No wait between two new lands* (`claim.every` 0, the maintainer, 2026-12-30, who was offered one minute and the ten of the old game): friends who begin together play at once. What it gives up: one person with many keys may take all lands in a minute or so; the page says that one person may hold several, and a land with nothing built whose player is away is given up after 30 minutes. A World founded before this would be another World; none was.
  - *Mended after the verifiers, by the launching session*: no site for tests in `dist/`; no World, and so no founder's key, in a folder of the repository but `data/`, and `*.key` ignored; the old Worker does not start on the new site; the notice says when a solo world goes with the old World, and stands clear of the feed; a slow claim is told in words for a person; the relay of `npm start` refuses a page of another origin.
  **Row 12c6c (delivery chain-scenarios)**, decided on 2026-12-30.
  *What it is.* The 16 scenarios of the old game (`economy`, `production`, `building`, `combat`, `market`, `determinism`, `chain`, `live`, `browser`, `site`, `helper`, `relay`, `cloud`, `world`, `one-world`, `ai-world`) keep their names and play the new World. When this row is done nothing in `scripts/verify/` loads a file of `sim/`, of `server/` or of the old page (`client/old-*` but the notice of `old-world.js`), so row 12c6d can delete them without touching a scenario.
  *Check by check.* `scripts/verify/moved/old-checks.json` holds the name of every check that the 16 made on the old game (commit 1534169); it is never edited. `scripts/verify/moved/NAME.json` gives each its place: the check that asks the same of the new World, in whichever scenario; or that check and why the World answers otherwise on purpose (an id of `game/differences.js`, or the reason); or that what it asked is gone, with what it was, why, and what guards the same danger now. `node scripts/verify/moved.mjs OUT_DIR` holds the lists against a run: every old check in one place, every place made and passed. A fast test holds the lists by themselves.
  *What counts as the same.* The new check fails when the same thing breaks for a player, or for the World, as the old one did. A check that a scenario of the chain makes already is not made twice: the list names it. A place that would pass with the thing broken is no place. Each scenario proves it with faults put in on purpose, in a copy of the tree.
  *Gone is for what there is no more*: a World founded by a tab, a pin that a site can be without, the reserve relay and the bridge to it, two relays side by side, a chain set aside, started over or taken back, the solo game, the MCP address of the Node host. Never for what is hard to try.
  *One engine.* The new World runs in Chromium-family browsers alone and the page tells the others so. The second engine's half of a check goes with that one reason, stated once.
  *The rules* (`economy` to `determinism`) are played on a World of the chain in memory, by the page's commands and the AI's tools alone: orders that go into blocks, not a state written by hand but where the old scenario gave goods or cleared ground by hand too. *The network and the page* (`live` to `ai-world`) are played on what is published: the site as it is built, from `npm start`'s command and from the Worker on its local engine, with real helpers; `--no-browser` still leaves a part that runs without one.
  *A scenario that finds the product wrong* keeps the check that fails until the product is mended.
  *Time.* The whole suite takes no longer than before this row (670 s of wall time on the maintainer's machine, 37 scenarios), and passes twice running with every scenario in it.
  *What must hold*: `npm run verify` passes, twice running; `moved.mjs` finds every old check in its place on both runs; nothing of the old game is loaded; faults put in on purpose in each scenario's part are found.
  *How it came out* (`NOTES.md`, "The scenarios on the chain"; `scripts/verify/moved/`; `node scripts/verify/moved.mjs OUT_DIR` prints the counts):
  - *Of 832 checks* 671 ask the same, 92 ask it of a World that answers otherwise on purpose, 69 are gone.
  - *Gone*: the reserve relay and the bridge to it, founding, taking back and starting over from a tab, the pin that a site could be without (`world`, `one-world`, `relay`, `cloud`); the join screen of the Node host, the solo game and its save (`site`); the Node host's address for an AI and its token (`live`, `helper`); a number that the old script had copied (`determinism`).
  - *Different*: the truce after 120 s, goods of a trade that come with the block, ids, nobody who keeps the World for good, one message to one relay.
  - *Not held as decided*: two versions of the published page in one World, for only one is published yet: the lists point at pages of one version (`BACKLOG.md`). The old site is still built, by its name, in `chain-site`, `chain-tab` and `chain-world`, so row 12c6d touches these three.
  - *What the moved checks and their reviewers found in the product, mended here*: the camera stayed where the first plot was when the World gave another a moment later; the block with a newcomer's claim, written by a page without a land, took 10 s to reach him; notices with block numbers and branches; on a slow line who came back was shown the World he had left as if it were now, and what is said on coming back could be lost behind the join screen; who had left on a block that nobody else had was not told that he was catching up.
  - *Twice running* on 2026-12-30: 38 scenarios, 5233 checks, 614 and 624 s of wall time.
  - *`--changed`* runs every scenario for a change of `blockchain/` now, and the chain's scenarios and `determinism` for documents or the old game alone.
  **Row 12c6d (delivery chain-move)**, decided on 2026-12-30. The last commit that holds the old game is 58e840e.
  *What goes.* `sim/` and `server/`; the old page (`client/old-page.*`, `old-relays.js`, `old-transport.js`, `host-worker.js`, `world-host.js`, `world-panel.js`, `world-store.js`, and `idb-storage.js` if nothing of the new page opens it); `cloud/old-worker.js`, `cloud/wrangler.old.jsonc`; `scripts/{build-old-site,dev-relay,world-node,measure-relays}.mjs`; every option, command and branch that asks for them (`--old`, `--dev-founding`, `serve-site --relay`, `start:old`, `dev:old`, the page's modes that are not the World's); the recorder of the old game (`blockchain/test/{old-game,record-game}.mjs`, `rules-old.test.js`); the programs of row 9 (`game.era`, `chain-game.js`, `record.mjs`, `record-regions.mjs`, their measurements, tests, fixtures and the scenario `chain-game`); the packages that only the old server used. `client/old-world.js`, the notice to who was there before, stays.
  *What the lands still take from row 9's files stays*, and no more: of `load.js` and `situations.mjs` what a file that stays imports; `move.era` if a program that stays holds it; every recording that a test that stays reads.
  *The World does not change by a bit.* No program's text, no number and no recorded head changes: for one founder, seed and time the genesis has the same hash before and after. So the comments of the `.era` files that name a file of the old rules stay: a program's text is part of the World's identity. They are the one place in the code where a name of what is gone is left.
  *What the new page runs is not rewritten.* A module that stays loses the branches that nothing but the old game reached, and nothing else. An option that nobody gives any more goes only where no line that runs for the new page changes with it; else it stays and is filed in `BACKLOG.md`.
  *No test goes without its place.* As the scenarios' checks in row 12c6c: `scripts/verify/moved/old-tests.json` holds the title of every test that the deleted files made and of every check of the scenario `chain-game`, as they were at 58e840e; `scripts/verify/moved/tests-*.json` give each its place: the test that asks the same of what is; or that test and why the answer is another; or that what it asked is gone, why, and what guards the same danger now. A test of a module that stays (`net/`, the helper, the Worker, the identity, the site) is never gone: it moves to that module, with a host, a relay or a page of the new World where it had one of the old. `test/moved-checks.test.js` holds these lists as it holds the others: each title in one place, each place there.
  *Who was in the old World* is tried with what a browser really held: recorded once from the old site before it is deleted (names and shapes of its databases and of `localStorage`, invented names and no real key), kept as a file for tests, put into a profile by the scenario.
  *The way back* after a first publication is the old commit, not a file of the tree: `cloud/README.md` says how to get 58e840e beside this folder, build its site and publish its configuration, which declares `ChainShelf` and so keeps the new World's copy. It is tried once on the local engine, from a copy of that commit.
  *Nothing names a file that is gone.* A fast test reads the code, the commands of `package.json` and the documents that say what is (`README.md`, `SPEC.md`, `CONTRIBUTING.md`, `ROADMAP.md`, `NOTES.md`, `BACKLOG.md`, `docs/`, `cloud/README.md`, `helper/`, `scripts/verify/README.md`, the READMEs of `blockchain/`, `.claude/`) and fails for a path of this repository that is not there, and for a heading of `NOTES.md` or `SPEC.md` that is referred to and is not there. Left out, each with its reason in the test: the `.era` texts; this contract, `docs/plan/features.json`, the reports of `blockchain/study/` and the lists of `scripts/verify/moved/`, which are records and keep the names of their day.
  *The documents.* `SPEC.md` says the shapes and messages of the new World, and takes over what still stands of `docs/plan/stage2.md` (identity, relay link, AI helper, site), which goes. `NOTES.md` keeps an entry for each decision that is still in the code; those of what is deleted leave, and its head says at which commit they can be read. `BACKLOG.md` the same. `blockchain/game/README.md` and `MEASURE.md` speak of the lands' programs; of row 9 they keep what a decision that stands was made on. `docs/DESIGN.md` keeps every decision; only what it says is not built, and is, changes.
  *The studies* (`blockchain/study/`) keep their reports, results and the scripts that still run. A script that needs what is gone goes, and its report says at which commit it ran.
  *What must hold*: `npm run test:all` and the full `npm run verify`; `moved.mjs` finds the scenarios' checks in their places as before; the genesis hash above is the same; the site built for tests holds the same files as before, and its files under `world/` differ in comments at most; nothing names a file that is gone; the way back was tried.
  *How it came out* (`NOTES.md`, "The old game is gone"; `node scripts/verify/moved.mjs --tests` prints the counts). Every decision above holds but for these:
  - One file under `world/` of the site differs in code: `blockchain/game/load.js` lost what ran the programs of row 9. The genesis of the three builds and every recorded head are the same.
  - `test/lib/sim-{clock,net,liar}.js` stay: the tests of the relay link and of the helper stand on them. `blockchain/test/game-lockstep.js` stays, reduced: it compares the lands with the tapes. The tapes are not rewritten, so some hold calls that no test makes any more.
  - `mode: 'chain'` stays in the site's configuration, the one mode there is.
  - The options of the relay link that no page gives (the public reserve, several relays) stay with their tests, and are in `BACKLOG.md`.
  - The relay in Node now does what the Worker does: it answers a request for its description, and one whose address cannot be read does not end it.
  - One answer of the game is another, and was not known before: a ballista beside the stockpile kills a lone raider only after he has a load in his hands (24 of 30 places tried, against 2 of 30). He dies on the land and nothing gets home. Open for the maintainer (`BACKLOG.md`).
- Row 12d (delivery chain-faster: stored values and digests, faster), settled on 2026-12-31 (`NOTES.md`, "Blockchain: a block computed faster"; figures in `game/MEASURE.md`, "A block, faster"). No program, number, price, limit of a program or format changed, and every recorded head and vector is as it was.
  - *What is kept, and where*: what a text of the store reads as (value, fuel, memory), by the text, in the box (`src/values.js` `reading`), for the whole process. `capture.js` captures the host's Map for it. A store needs nothing new.
  - *What a run gets* is a copy to the last list, made after its fuel and memory are charged, which are the same and at the same points whether the text was found or not. A text read for the first time is read once, so its value is built before the run has paid: at most some 3 MB beside the run's budget, for the longest value there may be, one at a time.
  - *The bound* is three numbers, `READINGS` in `limits.js`: 524,288 characters, 4,096 texts and 8,388,608 units of the box's memory. The third was added to the two asked for: characters alone say little of the bytes (an empty record takes some 40 for each).
  - *The digests* are the same; the tree of the state digest is kept as words, not as texts.
  - *Beyond the two*, by the profile: a value passed between programs is copied without a text in between, a field is found with fewer comparisons, a key without anything to escape is quoted without a buffer.
  - *Its bound holds*: 1.64 and 1.73 times faster at work (Node, Chromium), 1.77 and 1.72 when all lands build.
  - *For row 13*: what is kept of a text holds the fuel and the memory of its reading as sums, by the one list of prices that reading has in every version. A version that reads at other prices must keep its own apart, or a text that is found would be charged as another version's.
- Delivery chain-upgrades (improving what exists: "A new version" above; `docs/DESIGN.md`, "Improving what exists"), settled
  (`NOTES.md`, "Blockchain: improving what exists"; `blockchain/CHAIN.md`, "IMPROVING WHAT EXISTS"; `src/upgrade.js`), on a chain with
  $FABER only (every other chain, and the recorded heads of deliveries 3 to 5 and the vectors, unchanged). **What the World has
  earned** (the maintainer, 2026-12-16): `young` is compared with earned = created - destroyed - cut - the starting amounts created,
  that is the rewards and refunds the chain created less the prices it destroyed and the cuts; a deposit, a withdrawal, a transfer,
  a starting amount created or freed do not move it; one counter, `~fabt.earned`, on every node the same (`node.supply().earned`); under
  `young` a proposal or a review costs nothing, so once reached it hovers there. **A review nobody decides** ends by itself at the start
  of the block `REVIEW.days` (3) days after it was asked, as a vote of all ends: the thing stays as it is, the price comes back to the one
  who asked (created free), votes cast earn and count nothing, nobody is cut, the thing may be reviewed again; the asker's cancel after
  a day stays. **The inventor**: the registry keeps, on a chain with $FABER, `~inv/<owner>/<name>`, the author of the first proposal that
  put the name in force for everyone ("chain" for a seed), never changed, and each version's proposer in its state (things since
  delivery 4; rules from now, seeds "chain"); `node.inventor(name)`, `node.versions(name)` (author). **A proposal marked `change`**, of a
  thing (`propose`) or of a rule or seed (`propose {size: "rule"}`), with no numbers and no `every` (a thing keeps its numbers in force,
  a rule whether it runs at every block), of a program new to the registry (307), replacing a version in force for everyone (356) with
  the same declared reach (353) and the same names of entries and views (354): `"same"` carries `cases`, each `{entry, input, signer,
  caller, state}`, the state keys and values inside the program's declared reach filled for its owner and the case's input (no `~` key:
  357); bounds (`limits.js` UPGRADE, 352): 16 cases, an input of 4,096 characters, 32 keys and a value of 4,096, 65,536 for all the
  cases, a result with its writes 4,096, 50,000 fuel a case and a version (a run out of fuel at it is beyond the bounds); every node runs
  both versions in a closed store of the case's own (a MemoryStore: nothing of the chain's state is read; calls resolved through the
  registry at that block, each callee in the same store, never a thing home only), compares in order the ending and reason (348), the
  result (349), the writes (350), the first case that differs refusing with {case, differs} in the receipt's digest, then the total fuel
  (351: not cheaper); the record keeps `checked` [[old, new], ...] and `~cases/<n>` {cases, results}; the order pays 1,000, 4 a
  character of the old source, one a character of the cases and 1,000 and the run's fuel a case and a version (at most 1,960,680:
  `chain.js` upgradeFuelMax, inside maxOrderFuel). `"view"` compares the compiled programs: the writing entries (main unless it is a
  view, every `entry fn`) and every function they reach by calls must be the same functions (name, kind, parameters, registers) with
  the same code, each jump counted from its function's start, constants and record shapes by value, called functions by name (355);
  so a local variable renamed or a function laid out again passes and a view's body or a function only views reach may change in
  anything (a view still only reads, within the same reach); it pays 1,000 and 4 a character of both sources. A thing's same version
  goes to its drawn jury, a rule's to the vote of all; a view of a thing, a rule of all or a seed to a drawn jury of three, two while only
  two are eligible, never a vote of all, at a jury's price; with fewer than two, refused at once (358), never home only. The deciders
  see `change`, `replaces` {version, id, source, reach} and the cases with both versions' results and fuel (`waiting`, `ballots`); the
  agent asks the same judge with the same answer shape, its question naming the kind. Approved, it replaces the version in force at its
  decision (a rule's same version one day after its vote); void if that version is no longer the one in force. A rule's or seed's view
  version leaves the version it replaced `replaced` (called by nothing, 217) and stands by its jury's judgement: `review {program:
  "chain.<name>"}` of it alone among rules and seeds; retired, the version it replaced is back in force, which is the only thing such a
  review can do besides keeping it; a thing's same or view version is reviewed as any thing, its numbers declared as before (the change's
  record carries the declarations of the version it replaced, `declared`, so a review shows and may correct them). Planted copies are of
  plain proposals of things only (a review of a change confirms nothing). **A view changes only what is drawn**: a view is also read
  by other programs' entries (`call("chain.x:view", ...)`), so a version that came in as a change of the view alone keeps `base` in its
  state, the last version of the name that did not come in so; every run that may write (an order, a rule at every block, a case of a
  same-behaviour check) runs that version as `base`'s code (the same writing code, its own views), and only a node's read of a view
  (`node.view`, what is drawn) runs the new view. So three jurors never change what any order writes; a same-behaviour version is
  checked against what orders run (its deciders see `replaces.acts`), and its views are then those orders see. **Nesting**: a
  canonical text nests at most 256 lists and records (`canon.js` DEPTH, checked on the text before it is parsed, so a block is data
  or not on every node alike, whatever its stack) and a case's state value at most 64 (the order's shape).
- (The three entries of delivery 7 below use the row numbers of 2026-12-15: their row 8, the WebAssembly engine, is now
  row 13; their row 9, the game on the chain, is now row 12.)
- Delivery 7, first part (movement and combat; the risk of speed), settled (`NOTES.md`, "Blockchain: the game as programs,
  movement and combat"; `blockchain/game/README.md`, `MEASURE.md`): **the scale**: integers only, positions and lengths in
  1/10,000 of a world unit, health in 1/1,000, time in ticks whose every duration is the count the game's own float sequence
  takes (`game/numbers.mjs`), cos and sin in 1/100,000,000 of thousandths of a degree, path costs in 1/1,000,000 of a cell;
  every number of the game is data in the state (`game/num`, generated from `sim/`, tested equal), none in the programs;
  against the recorded game: the same kills at the same ticks, positions within 0.01 (measured 0.0043), the walk grid equal
  cell for cell. **A tick is a rule**: `chain.game` (`game/game.era`) is a seed of the game's genesis (its entries `setup`,
  once, and `order`, a land's call: `caller()` must own the plot and every unit), and its version that runs at every block
  is put in force by a vote of all; `game/cfg` n ticks a run. The fuel of a block, of the rules and of a rule's share are
  parameters of a genesis of version 2 (`blockFuel`, `ruleFuel`, `ruleShare`; absent: the constants, so every genesis made
  before keeps its hash), a share at most the box's limit of a call. **A run counts its whole work** by stated bounds
  above what each piece spends (paths, the units' and the shots' ticks, a part destroyed, reading and writing the
  state; `game/numbers.mjs` ERA and FUEL) and begins a unit's or a shot's tick only when its share holds it, so no
  land's order can make the tick run out of fuel and stop the world: a tick the share cannot hold goes on at the next
  block (`game/cfg` t counts whole ticks; at N ticks a block a run may end fewer), and `setup` refuses a share below
  what one run of the world may need (the six recorded worlds 227,888 to 399,598; tested with long orders during the
  recorded battles on 500,000, on 2,400,000 at 10 ticks a block and on 250,000). Paths take at most 80 % of the share
  and what the rest of the run leaves (20 % of it at least); below the share a situation's searches need, its units
  start later than the game's. **What the measurement says about row 8**: the
  recorded situations give the game's results a tick a block only on a share of 10,000,000, which priced at the price
  test's margin holds 0.38 (Firefox) to 0.68 blocks a second against the 10 the game needs; by the work measured, without
  that margin, one block a second of 10 ticks holds every case in the three engines (the costliest orders included; 30
  units a land ends 7 or 8 of its 10 ticks a block), and a tick a block does not hold 30 units a land or the costliest
  orders, nor 10 units a land, `gate` or `busy` in Firefox. So, on the margin and on the families not yet
  measured, the WebAssembly engine of delivery 8 is needed before the game moves (row 9), which should run at one block a
  second of 10 ticks on a genesis that names its fuel; a path search built into the box would buy the most (about 95 times
  a whole view run, at least 39 % of a moving tick's fuel, and it sets the share). Crafting, gathering, needs, building and
  the market are the later parts of delivery 7.
- Delivery 7, the path search built into the box (delivery chain-box-paths), settled (`NOTES.md`, "Blockchain: a path
  search built into the box"; `LANGUAGE.md`; `src/paths.js`; `game/MEASURE.md`): **Era version 3** is version 2 and
  `path(grid, ask)`; **chain version 3** is version 2 whose programs may be of Era version 2 or 3 (versions 1 and 2 refuse
  Era version 3: 306; every recorded head and vector unchanged, but the vector that asked an unknown version 3 now asks 99).
  **The grid is a value of the store**, not one the program passes: the walk grid is 147,456 cells in 3,072 keys of which a
  search reads a few dozen; passing it as a value would read every key into the run first. Tiles of one row (`key` + k, a
  list of integers of `per` cells of `bits` bits; an absent key: zeros), read as `read()` reads a key (the reach, the
  run's own writes, its price). **One built-in**: the straight line first and the smoothing are options of the search, not a
  second built-in, since lines were 10 to 18 % of a run's fuel in the Era search (measured: lines done twice). **Ties**: the
  open set is the game's binary heap with its steps fixed (a total order of ties was asked; (f, push order), its reverse and
  (f, cell) all left the 24-land start's results at tick 175 by 0.45 to 0.68 of a unit, where the game's units go round an
  obstacle either way at an exactly equal cost; the heap's steps give the Era search's paths on every tick of the six
  fixtures). **Price**: a call 200; a tile as a read; 1 a cell taken from the open set; 6 a cell expanded; 4 a line of sight
  and 2 a cell it steps; 2 a waypoint; the run's largest window 1 for 4 cells it grows by; memory 80 a window cell and 32 an
  entry of the open set, once a run; worst 2.9 times the ordinary time a unit in Node (price test, factor 10; Chromium and
  Firefox hold). `ask.fuel` bounds what a call spends beyond its fixed price: the search is cut there, never out of fuel
  unless the run's fuel is less. **The measurement again**: the share that gives the game's results a tick a block is
  1,000,000 (500,000, the chain's default, for five of the six), paths at least 4 % of the fuel of moving units, the worst
  blocks of the replays 81,000 to 248,000; by the limits one block a second of 10 ticks holds today's game in the three
  engines and the costliest orders in Node and Chromium: **row 8 is no longer needed for movement and combat in Node and
  Chromium**; in Firefox it is for the costliest orders by the margin and a tick a block at 10 blocks a second, and whether
  row 8 comes before row 9 is to be decided on the families not yet measured. The largest cost is now the units' own tick
  and reading and writing them (24 % of a block of 30 settlers a land).
- Delivery 7, second part (the settlers' work and needs; delivery chain-game-work), settled (`NOTES.md`, "Blockchain: the
  game as programs, work and needs"; `game/README.md`, `MEASURE.md`). **Families built**: gathering and hauling (the
  gather order, nodes running out and growing again, the land's best tool setting the harvest's interval, carrying,
  delivery into the stock up to its storage), a raid taking the stock, the needs and their care (decay, faster at work;
  eating at the stockpile; drinking at a pond or well; sleeping in a free bed or on the ground; a collapse; slower walks,
  harvests and attacks with needs low; death of hunger or thirst), crafting (instant, as in the game: there is no queue),
  a land's weapons, the loot of a death. Building with free-form parts and the market are the third part (stubbed:
  parts, stations and nodes fixed but for destruction, no escrow). **Two programs**: `game.era` holds `chain.game` (the
  tick) and, from the line `// ==== chain.land`, `chain.land` (the setup, a land's `order`, `craft` and `equip`), since
  one source holds at most 65,536 characters; both are seeds of the game's genesis, the tick's version that runs at every
  block put in force by a vote of all. **The game's doubles**: a unit's health and needs and the times of a harvest and a
  meal are kept as the game's own doubles ([m, k]) and added and subtracted in integers with IEEE 754's rounding. Exact
  rationals cross the thresholds a tick before the game (hunger at 0 after 6,000 ticks against 6,001), and these never
  do. **Against the game**: replayed beside it tick by tick (`test/game-lockstep.js`), every land equals it exactly in
  stock, needs, health, loads, nodes, deaths and loot, positions within 0.01, until it parts for a listed cause of
  movement: a path of exactly equal cost, an arrival within the position error, or a search the expansion budget puts in
  another tick. 24 lands working 3,000 ticks part 2; the gathering of 24 lands parts 2; crafting, hunger and a raid on
  gatherers part none. **The count**: a unit read and written by what it holds; world-derived bounds (the kinds of goods
  and the heaps of loot it can hold). Floors: the first part's six worlds 280,278 to 459,288, 24 lands with goods 472,878.
  A crate destroyed lowers its land's storage and a destroyed well is no longer drunk from (`ruin`, replayed beside the
  game).
  The first part's liveness cases that were on the default share run on 1,000,000 where walls make a tick dearer
  (`ballista`, `gate`), and the case below a whole tick on 320,000. **What the measurement says about row 8**: by the time
  measured, one block a second of 10 ticks holds lands of 3 and 10 settlers working in the three engines. By the price
  test's margin, taken on the share a case needs to end its 10 ticks (a run stops at its own count, about twice the fuel
  spent): lands of 3 need 3,000,000 and hold in Node and Chromium only; lands of 10 need 8,500,000 and hold in no engine.
  A genesis share S needs ruleFuel of at least 8 S and blockFuel of at least 8 S + 16,000,000. A tick a block at 10
  blocks a second does not hold by the margin (the game's results need 1,000,000 a tick; the margin allows 599,000,
  271,000 in Firefox). So row 9 can start without row 8 only for small lands in Node and Chromium; lands of 10 need a
  tighter count or row 8, and Firefox needs row 8. **Era version 3's `path`**: its unit is at
  most 65,536 (it was 1,048,576, where a line of sight's product could pass 2^53 and round). Every product is now below
  2^52 and exact; no vector or recorded head changed.
- Row 8, Era version 4 (delivery chain-era-v4), settled (`NOTES.md`, "Blockchain: Era version 4"; `LANGUAGE.md`;
  `src/doubles.js`; `game/MEASURE.md`): **`fuel()`** is the fuel the run has left once its own unit is paid (calls between
  programs share it; it costs nothing more). **The decimals** `fcmp(a, b)`, `fadd(a, b)`, `fsub(a, b)` (= max(0, a - b)):
  a decimal is a list of two integers [m, k], m = 0 or 2^52 <= m < 2^53, |k| <= 2^40 (`LIMITS_V4.exponent`); another list
  is a fault 205 (not two integers) or 208; the result is always a new list; fcmp costs 1 + 2, fadd and fsub 1 + 5 and the
  memory of a list of two; equal to the host's IEEE 754 doubles on 100,000 pairs and the edges of a binade. **The long
  key**: `lookupFuel4` charges a fixed part of 80 (not 32) for each key compared and a key's characters past 32 four
  times in every lookup of a record (r.f, r[k], has, get, an assignment, a turn of a loop over a record), the store's
  own lookups (keys of at most 1,024) unchanged; a program pays its own version's price, whoever calls it (the machine
  switches it with the program running). The fixed part answers the fix pass's finding: a short key the host keeps as a
  slice of a two-byte string, in a record of many keys sharing its prefix, cost 5.3 to 6.0 times the ordinary unit at
  the earlier price, whatever its length. The price test gained the decimals, `fuel()`, the checker's two cases at
  versions 2 and 4, the study's case again at version 4 and five short sliced keys; the worst of the work a version 4
  program can do is 3.2 (Node; 3.3 in engines.mjs's shorter test) and 3.5 (Chromium) times the ordinary unit, on cases
  version 4 does not reprice, the long keys 1.1 to 2.1 and the short sliced keys 2.0 to 3.1 at version 4. **Chain version 4** runs Era 2, 3 and 4 (306 for Era 4
  on chains 1 to 3); every recorded head and vector of versions 1 to 3 unchanged; `era4.json` holds 63 vectors, 8 of them
  sweeps of every fuel budget (9,214 runs), the same in Node and Chromium. **The game on version 4**: the tick begins a
  piece of work only when what it holds for the writing back and the piece's stated most are within `fuel()` (the study's
  six replacements, the tick's own work held until the tick ends); its doubles are the decimals; `setup` keeps its floor
  by stated bounds; every recorded situation and the lockstep replays give what they gave. Measured (Node and Chromium,
  the same fuel): w(a) needs a share of 2,000,000 and w(b) 5,000,000 at 10 ticks a block (before 3,000,000 and 8,500,000;
  the study said 1,500,000 and 3,750,000 at the earlier price of a lookup), w(c) more than 10,000,000, a region of one
  land of 10 at 10 ticks a block 400,000 for a worst block of 240,959 (the study guessed 225,000 to 270,000; the regions
  front 570,000). Firefox left the chain's tests and measurements.
- Row 9, the game's state by region (delivery chain-game-regions), settled (`NOTES.md`, "Blockchain: the game's state by
  region"; `game/README.md`, "Regions"; `game/MEASURE.md`, "By region"; `test/game-regions.test.js`): **a region** is a land
  and half the wild strips beside it, region r plot r (25, the crater's included); **its frame** begins a wild strip before
  its land (48 units a side); every position stored is local to the frame of the region its thing belongs to (a unit its
  land's, a node, station, part, heap its ground's, a shot its shooter's land's); a group's run works in the frame of its
  smallest column and row, shifting each thing by its region's offset (a whole number of cells, so the box's search gives
  the same paths). **Keys**: `game/<r>/...`, one a unit, node, station, shot, heap; a land's parts one key with their solid
  index; the walk grid 384 tiles of 24 cells a frame (absent: free), a frame holding copies of its neighbours' half strips,
  changed in the same tick as their owner's by the spill links (a group of two or more joins the regions whose frames copy
  cells its destroyed things change); a search whose window no frame of its group holds runs on rows copied from the frames
  into keys of the run, deleted at its end. **Digests**: a region's from its pairs alone, the World's from the digest of its
  own keys and the regions' in order; the chain's state digest unchanged. **Three programs**: `chain.game` (the rule: plans
  each tick by the regions' summaries, union of what each region's things may read next, then calls `chain.region:tick` a
  group, with its regions in the input slots its reach names, k shares of a region), `chain.region` (a group's tick),
  `chain.land` (orders, the setup in steps: `setup`, `region` a region, `seal`). **The joining** reads state only: where a
  unit stands, a guard's watch, a retaliation, an order's target land, a node's region, a waiting search's window, a shot's
  target and flight (radii from the game's numbers, `num.region`); the groups the one World's results unit by unit, the
  checker's probe raid sent as a plain move included. **The limit of 16 searches a tick (and 40,000 cells) is a group's**:
  `busy` and `start` (72 units asking at once) are replayed against references recorded from the programs
  (`test/game/*-regions.json`), the second part's `gather` and `long` beside the game as one group; with the limit lifted on
  both sides the regions give the one World's (busy 300 ticks, gather 200). **The ceiling** 9 regions a group an order may
  join (`game/numbers.mjs` REGION): an order that would pass it waits on its units and is taken at the start of the first
  tick it fits, as an order given just before it; what the tick joins (searches, chases, shots) is not bounded by it (busy:
  25). **The share** is a region's a run of a tick, k for a group, at most `num.region.cap` (8,000,000), its copies'
  memory `num.region.grid`: fixed numbers on a node and on one chain, so a group's tick is a function of its regions'
  keys and the World's numbers; setup's seal refuses a share below the largest region's floor (128,226 to 452,226 in the
  recorded worlds) and, on one chain, a rule's share below the largest group's share with the tick's planning; there the
  rule calls a group only when its fuel left holds the group's whole share and its memory left (`num.region.mem`) the
  group's stated bound and `grid`. A search whose copied window the run cannot pay is cut to a frame of the group (the
  unit walks); guard-raid gives the game's results from a region's share of 800,000. **Measured** (Node and Chromium, the same fuel): a region of one land of 10, 410,000 a tick-run, 520,011 fuel a block
  of 10 ticks (2.8 times the one World's run, a run a tick reading and writing everything again); its state 13,397
  characters (its own 10,780), 2,809 deflated, taken in and hashed in 3 ms; a block reads 119,210 and writes 56,073
  characters of it; w(a) and w(b) as 24 regions 400,000 and 630,000 a region; the worst tick of a joined pair 490,727.
- Delivery 5, settled by the maintainer: a vote lasts at most three days (in blocks) and ends
  early once more than 2/3 of the active participants approved; the rule comes into force one
  day later. Built (`NOTES.md`, "Blockchain: a rule of all"; `blockchain/LANGUAGE.md`, "A rule of all";
  `src/rules.js`) as **chain version 2**: a genesis names its version; version 1 (deliveries 3 and 4,
  their recorded heads) runs unchanged. The genesis of version 2 also holds `day`, the blocks of a day
  (86,400 when not given; the tests take 5), and the charter's text; every length of time is days of it
  (active 7, a vote 3, the delay 1, a silent seat 1). **Active** at block h: an order in blocks h - 7 days
  .. h - 1, whatever its receipt (but 312: an order its signer may not sign counts for no one); a
  delegated key's order counts for its participant, never for the key (and an active key cannot be
  delegated: 313). Kept as blocks are applied: a record a participant (its last block, the one before,
  the open votes it is in) and one key a participant under its last block, deleted at the start of the
  block it leaves the window; no work grows with the chain. **The electorate** is the set active at the
  proposal's block, fixed there with its count (a participant active later neither votes nor counts).
  **Orders**: `propose {size: "rule", name, era, source, reach?, every?, depends?}` (any `chain.<name>`, a
  seed included, but `charter`), `propose {size: "charter", text}` (1 to 16,384 characters), `ballot
  {proposal, choice: yes | no, for?}`; proposals share the numbering of delivery 4. Refused at once: not
  active, a vote open on the name (one a name, until refused or in force), 2 open of its author, 16 open
  in all, more than 8 rules that run at every block in force or proposed. Approved by the ballot that makes
  yes more than 2/3 (ballots later in that block count); refused at the start of the block 3 days after
  the proposal. **In force** at the start of the block `end + 1 day`, before that block's orders; the
  version replaced retired; the state stays. **Rules that run by themselves**: at the start of every block,
  after the votes that end and the rules that come into force, the rules in force that declared `every`,
  by name, entry `main`, input `{height}`, `signer()` and `caller()` `chain`, each within 500,000 fuel of
  4,000,000 set aside (a block's orders hold the 16,000,000 left); the block holds `rules`, the ending,
  reason, fuel and digest of each, which every node checks. **The charter** is the registry's entry
  `~charter`, seeded from the genesis (the agent's chains from `CHARTER.md`), read by `node.charter()`,
  replaced by a vote like a rule. The validator agent judges votes of all with the same judge (yes or no
  and a reason kept in its status) and takes the charter from its node.
- Not in this contract's deliveries: Safari (until 2026-12-17 this line read "deliveries 1 to 9: the planet, Safari"; the
  planet is row 22). The validator agent (the program that runs a
  node, asks an AI with no tools and signs votes) was built after delivery 4 as its own delivery, settled
  (`NOTES.md`, "Blockchain: the validator agent"; `README.md`, "Your validator"): a Node program in `agent/`, outside
  the box, imported by nothing in `src/`; a judge by command (Claude Code's `claude -p` with no tools, no MCP server,
  no session, user settings only, every permission denied, in an empty temporary directory, 120 s, 1 MiB read back,
  killed by PID; another program by its command line) or by key (the Messages API through fetch, structured output);
  the charter (`CHARTER.md`, until delivery 5 puts it in the registry) and LANGUAGE.md as the system prompt, the
  proposal without its author or number as JSON between two marker lines carrying a hash of it; only an answer of
  the fixed shape is a vote; its own key in `validator-key.json` (0600), delegated by the land, writing the order the
  land signs; `settings.json` read again at every pass (on, perDay 50, parallel 1, land, judge, link); a failed proposal
  tried again after 1, 2, 4, 8 minutes, given up after 5 tries; the chain and the node's queue, not a file, keep it from
  voting twice; one line only when something goes wrong; `node.participation(pub)` (drawn, voted, replaced for
  silence) counted by each node from the blocks it ran and kept beside its snapshot, not in the state (so no recorded
  head changed), and `node.proposalsBy(pub)`. The link to other nodes is an interface with a chain in memory behind it:
  joining it to the helper and to the game's network is delivery 9's.
