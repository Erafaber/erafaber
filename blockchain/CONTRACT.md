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
search paths for many units every second do not fit it. Delivery 7 measures today's game on the
interpreter; if it does not fit one block a second with 24 lands, the WebAssembly engine
(delivery 8) comes before the game moves (delivery 9). Nothing is cut from the box to make it
fit.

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
  fuel and digest expected. The vectors run in Node, Chromium and Firefox; a difference between
  engines fails the delivery.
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
delivery 1, at most 20) of the ordinary time per unit. A price that fails this is a defect.

**Memory** is counted in a unit that bounds bytes (a cell per element and per field is not
enough: the study took a process from 53 MB to 218 MB inside the default budget). Delivery 1
defines the unit and proves the bound.

**Limits are fixed numbers of the chain**, not arguments of the caller: source size, nesting of
source and of values, call depth, fuel per call, fuel per block, memory per call, size of an
input and of a result. A caller cannot ask for more. The study's values are the start (source
65,536 characters, nesting 64, call depth 200, result 1,048,576 characters).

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
validators judge. The writes of a run that does not end `ok` are discarded.

## The chain

- **Registry.** An entry has a name that stays and parts with versions of their own (what it does;
  how it is drawn): a part is replaced by an approved proposal without the entry becoming another
  program, and the replaced versions are kept. Programs by id (the hash of the source and of the language version), each with
  its size (mine, a new thing, a rule of all), its author, what it declares it reaches, and its
  state (proposed, home only, in force, replaced).
- **A call** is the only kind of order: participant, program id, input, a sequence number, a
  signature. A node checks the signature and the sequence, runs the program in the box with the
  chain's limits, and applies its writes if it ended `ok`.
- **A block** holds calls, proposals and votes, in order, with the digest of the state after
  it. Every node runs the block and compares the digest.
- **Rules that run by themselves** are programs of the size "rule of all" that the chain calls
  at every block, in a fixed order, each within its share of the block's fuel. A rule that runs
  out of fuel changes nothing in that block and the block says so.
- **Proposals and validators.** A proposal carries the program and what it declares. For "a
  new thing" the chain draws three validators from the block's own data; each returns a signed
  vote (approve, approve with corrected numbers, refuse with what is missing); 2 of 3 decide;
  corrected numbers take the median of the votes. With too few validators the program is in
  force for its author only. For "a rule of all" every active participant votes; more than 2/3
  of them, and it comes into force at a block fixed by the vote's end plus a delay.
- **The validator's AI is behind an interface** (`judge(proposal) -> vote`). The chain never
  calls an AI: it receives signed votes. Tests use scripted validators.
- **The charter** (what validators judge by) is an entry of the registry, changed as a rule of
  all.
- **A new version** of a part may be proposed by any participant. A call to another program
  names it and takes the version in force, or names a fixed version. A proposal marked "same
  behaviour" carries test cases; every node runs both versions on them in the box and the
  proposal goes to validators only if every ending, result and written key is identical. A
  change of the view alone goes to three validators whatever the program's size.
- **Review**: any participant asks for a review of a program in force; validators are drawn
  again.
- **$FABER**, the chain's one currency, of the game only (`docs/DESIGN.md`). The chain creates a
  fixed amount for each valid vote of a concluded judgement; a proposal costs an amount; balances
  move between participants by a seed program. A participant leaves a deposit to be a validator
  and the draw is weighted by deposit, not by the number of keys. A vote that a review confirms
  wrong, or a wrong vote on a planted test proposal, takes a part of the deposit. A new
  participant starts with a small amount that is locked: it can only be a deposit, and becomes
  free currency after a number of correct judgements. The weight of a deposit in the draw has a ceiling.
  Planted proposals are earlier proposals whose outcome a review confirmed, shown again
  unannounced. The amounts are an entry of the registry, changed as a rule of all.

## Deliveries, in order

Each ends with `npm run test:chain` green in Node, Chromium and Firefox, and is usable alone.

| # | Delivery | It is done when |
|---|---|---|
| 1 | **The box.** Era version 1: compiler, machine, price list, memory unit, limits, numeric endings, in a worker | The study's five samples and its 106 attack runs give one result in the three engines; the three faults the study found in candidate A (string comparison, a cell is not a byte, budgets above the host's limits) each have a vector that fails on the prototype and passes here; the price test holds |
| 2 | **State and calls between programs.** The store, declared reach, `call` | A program moves goods between two owners only through keys it declared; a write outside its reach is a fault; fuel and depth pass through calls |
| 3 | **The registry, signed calls and blocks.** A program of mine | Three nodes in memory run 1,000 blocks of calls and agree on every digest; a node with one changed price disagrees at the first block that uses it |
| 4 | **Proposals and validators.** A new thing | Scripted validators approve, correct and refuse; the draw is the same on every node and cannot be steered by the proposer; too few validators leaves the program at home |
| 5 | **A rule of all.** The vote, the delay, activation; rules called at every block; the charter | A rule replaces another at the agreed block on every node; a node that missed the vote and syncs later reaches the same state |
| 6 | **Review and $FABER.** Balances, the reward of a vote, the price of a proposal, deposits, the draw weighted by deposit, the cut for a wrong vote, planted test proposals | A reviewed program changes from a block on and what was made under it follows; the total of $FABER equals what the chain created minus what was cut, on every node; splitting a deposit over many keys does not raise the chance of being drawn; a starting amount cannot be moved or spent before its judgements |
| 7 | **Today's game as programs, measured.** The game's rules written in Era, outside the game, with the game's own scenarios as the reference | Each family (crafting, gathering, needs, building, market, movement, combat) gives the results of `sim/` on recorded games; the time of one block with 24 lands is measured in the three engines |
| 8 | **The WebAssembly engine**, only if delivery 7 shows the interpreter does not fit | Every vector gives the same result, the same ending and the same fuel as the interpreter, in the three engines; the faults the study found in candidate B have vectors |
| 9 | **The game moves onto the chain.** `sim/chain.js` and the rules are replaced; a new World starts | The verification suite of the game passes on the new chain |

## Open, to settle inside the delivery named

- Delivery 1: the memory unit; the factor of the price test; whether the machine stays a stack
  machine or becomes a register machine (the study expects 2 to 3 times the speed).
- Delivery 2, settled (`NOTES.md`, "Blockchain: state and calls"; `blockchain/LANGUAGE.md`): a
  declared reach is `{read: [...], write: [...]}`, patterns that are one key or a prefix ending in
  `*`, with the placeholders `{caller}`, `{owner}` and `{input.NAME}`; a callee acts within its own
  reach intersected with what its caller may do. A call may fail softly only through `attempt`,
  and only for a fault: `call` ends the whole run with the callee's ending, and out of fuel, out
  of memory and too deep always end the whole run. A fixed version is named `name@N` (an entry
  `name:entry`, `name@N:entry`). A program already running in the run cannot be called again (a
  fault).
- Delivery 4: the draw before $FABER exists (delivery 6 replaces it with the draw by deposit);
  what a validator that never votes loses.
- Delivery 6: the first amounts; what makes a participant costly to create (many keys collect
  many starting amounts and many deposits at the ceiling).
- Delivery 5: who counts as active for a vote; whether a rule of all can be undone and what
  happens to what was made under it.
- Not in this contract: the helper's side of judging (how a validator's AI is asked and what it
  is shown), the planet, Safari.
