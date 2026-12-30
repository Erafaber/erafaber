# Blockchain

A chain whose validators are AIs: the part of Erafaber's new foundation that can be built and
tested on its own (`docs/DESIGN.md`, "The World is its programs"). It lives in this folder so that
work on it does not wait for, or block, the game.

## What it is

- **Everything is a program.** The chain keeps a registry of programs. An order is always a call
  to a program that exists; there is no other kind of order.
- **Computers run, AIs judge.** Every node runs a call in a closed box (the same result on every
  computer, a fuel limit per block, no network, clock, file or chance) and checks signatures and
  counts. Whether a new program may exist is a judgement, and that is the validators' part.
- **The validators are AIs.** A proposal goes to validators drawn by lot; each one's AI judges it
  by the charter and returns a signed vote: approve, approve with corrected numbers, or refuse
  naming what is missing. Nodes count the votes; they never judge.
- **Three sizes of program, three ways in.** Mine: installed by my signed order, acts on what is
  mine. A new thing: three validators, 2 of 3. A rule of all: a vote of all active participants,
  more than 2/3, in force later at an agreed block.
- **Only the chain is fixed**: blocks, signatures, key custody, the box, the registry, the draw,
  the count and the block of activation. Everything else is a program and can be changed by vote.

## Boundaries

- This folder imports nothing from the game (`sim/`, `client/`, `server/`, `helper/`, `cloud/`),
  and knows nothing about lands, settlers or maps: it speaks of participants, programs, calls,
  proposals and votes. The game will use it; it does not use the game.
- `game/` and `test/` need nothing of the game's rules (row 12c6a): their numbers and texts are in `game/rules.js`, and what the
  old game answered is recorded ("The recordings"). Three files read `sim/`, and go with it in row 12c6d: `test/old-game.mjs`,
  `test/record-game.mjs` and `test/rules-old.test.js`. `test/recorded.test.js` walks the imports. What the page, the relay and this folder
  share of the network is in `net/`.
- Plain JavaScript ES modules that run unchanged in Node and in a browser; deterministic (no
  wall clock, no `Math.random`); no runtime dependency.
- `relay/` (row 12c5a) has files of two kinds: the shelf's own modules import `src/` alone, and those that join them to
  Cloudflare or to `ws` (`worker.js`, `node-relay.mjs`, `measure.mjs`) also `cloud/` and `net/`. `tab/site.mjs` builds the site with
  `scripts/site-graph.mjs`. The project's site and Worker are made of `tab/` and `relay/` (row 12c6b).
- A validator's AI is behind an interface, so the tests use scripted validators and never call
  a real AI.
- The validator agent (`agent/`) is a Node program outside the box: it may use files, child
  processes and fetch. Nothing in `src/` imports it, and `src/` stays the same in Node and in a
  browser.
- Its tests live in `blockchain/test/` and run with `npm run test:chain`.

## Order of work

The study of the box is done (`blockchain/study/REPORT.md`, 2026-12-15): three prototypes were
built and attacked, and the maintainer chose the game's own language, interpreted first, with
everything running in the box from the first version. What is built, in which order and what
each delivery must prove is in [CONTRACT.md](CONTRACT.md). `blockchain/study/` is evidence: no
product code imports from it.

Delivery 1, the box (Era version 1), delivery 2, state and calls between programs (Era version
2), delivery 3, the registry, signed orders and blocks (programs of the size "mine"), and delivery 4,
proposals and validators (programs of the size "a new thing", judged by a drawn jury), are built:
`src/`, their tests and vectors in `test/`, and the description given to AIs in
[LANGUAGE.md](LANGUAGE.md) (the language) and [CHAIN.md](CHAIN.md) (what is done with it on the chain). The reasons behind their numbers are in `NOTES.md`, "Blockchain: the
box", "Blockchain: state and calls", "Blockchain: registry and blocks" and "Blockchain: proposals and
validators". A program is identified with its language version: version 1 programs give what they
gave before version 2 existed. The validator agent, built after delivery 4 as a delivery of its own,
is in `agent/` (below, "Your validator"; `NOTES.md`, "Blockchain: the validator agent").

Delivery 5, a rule of all, is built as **chain version 2** (`src/rules.js`; `NOTES.md`, "Blockchain: a
rule of all"): the genesis names its version, the length of a day in blocks and the charter. Who is
active (an order in the last 7 days of blocks), the vote of the active participants (more than 2/3 of
the electorate fixed at the proposal's block, at most 3 days), the rule in force a day after the
approval (the version it replaces retired), the rules the chain calls at the start of every block, and
the charter in the registry. A chain of version 1 (deliveries 3 and 4, and every recorded proof of
them) runs as it did.

Delivery 6 is built in two halves. The first is **$FABER**, the game's one currency, worth nothing outside
it (`src/faber.js`; `NOTES.md`, "Blockchain: $FABER"): a chain of version 2 whose genesis lists the seed
program `FABER` (`chain.faber`) has it; its genesis grants nothing; any other chain runs exactly as before.
Each participant holds free, locked and deposited $FABER. The chain creates a starting amount (100, locked)
when a key's first order is in a block, and the reward of each valid vote counted in a concluded judgement (10,
free); it destroys the price of a proposal (10 a seat of its jury, 30 for a vote of all). **While the free
$FABER in existence is under `young` (1,000) proposals cost nothing** and their validators still earn: so a
chain starts by itself. Locked $FABER only goes into a deposit, and becomes free after 10 valid votes. A
deposit of at least 100 makes a validator; its weight in the draw is the deposit, up to 1,000, and each
seat's chance is proportional to it, so a deposit under the ceiling split over many keys has the same sum of
chances. The amounts are an entry of the registry changed by a vote of all.

The second half is **review, the cut and planted proposals** (`src/review.js`; `NOTES.md`, "Blockchain:
review"): anyone asks a new jury for a thing in force (`review {program}`), paying the price of a proposal;
the jury keeps it, keeps it with other numbers, or retires it, from the next block on every node; the asker
gets the price back if the thing changed. The votes of the judgement that stood for the thing that went the
other way are cut 20 of their deposits. A jury's draw may also give one juror a planted judgement, a copy of
a proposal whose outcome a review confirmed: a vote of the known side is rewarded, the other side cut. A
proposal nobody judges for a day may be cancelled by its author, its price back. The language an AI is given
is in `LANGUAGE.md` (Era) and `CHAIN.md` (the orders, votes, rules of all, $FABER and review); the validator
agent gives its AI both.

Delivery 7, **today's game as programs, measured**, is built in parts in [`game/`](game/README.md); the first is
movement and combat, where the risk of speed is (`NOTES.md`, "Blockchain: the game as programs, movement and
combat"). `game/game.era` does in Era, on integers, what `sim/units.js` and `sim/nav.js` do in a tick (paths, steps,
what blocks the way, targets, attacks and shots, damage to units and parts, death), the tick a rule that runs at every
block and the orders a land's calls; every number it reads is the game's, generated into the state. Replayed on six
situations recorded in the real game it gives the game's kills at the same ticks and positions within 0.0043 of a
unit, and its walk grid is the game's cell for cell. The measurement ([`game/MEASURE.md`](game/MEASURE.md),
`npm run chain:measure`) first said the game's results need a rule's share of 10,000,000 a tick a block, which the
interpreter held at under one block a second with the price test's margin; its search of paths was 39 % of the fuel of
moving units and nearly all of the worst blocks. So the path search is built into the box: **Era version 3** is version
2 and `path(grid, ask)` (`src/paths.js`; `LANGUAGE.md`; `NOTES.md`, "Blockchain: a path search built into the box"), A*
on a grid the program keeps in the store (tiles of packed cells, read as `read()` reads them, within its reach), the
straight line first and smoothing as options, priced by the cells it expands, the tiles it reads, the lines it steps
and the waypoints it gives, never more than the fuel the program gives it; **chain version 3** is version 2 whose
programs may be of Era version 2 or 3 (a chain of version 1 or 2 refuses a program of Era version 3; every recorded
head unchanged). `game.era` searches with it: the game's results now need a share of 1,000,000 (500,000, the chain's
default, for five of the six recorded situations), paths are at least 4 % of the fuel, and by the limits one block a
second of 10 ticks holds today's game in the three engines and the costliest orders in Node and Chromium: the
WebAssembly engine is no longer needed for movement and combat in Node and Chromium (MEASURE.md, its history). A run counts
its whole work by stated bounds and begins a unit's or a shot's tick only when its share holds it, so no land's order
can stop the tick: a tick the share cannot hold goes on at the next block, and `setup` refuses a share too small for
one run of its world. A genesis of version 2 may name the fuel of a block, of its rules and of a rule's share (`makeGenesis(...,
{blockFuel, ruleFuel, ruleShare})`; absent, the chain's constants, so no genesis made before changed). `game/` reads
the game only in its recording tools and its tests; nothing in `src/` imports it.

The second part is **the settlers' work and needs** (`NOTES.md`, "Blockchain: the game as programs, work and needs"):
gathering, hauling, the needs and their care (eating, drinking, sleeping, a collapse, death of hunger or thirst),
crafting, a land's weapons and the loot of a death. `game.era` now holds two programs, because one source holds at most
65,536 characters: `chain.game`, the tick, and `chain.land`, a land's orders, crafts and weapons and the setup. The
game's needs, health and timers are kept as the game's own doubles, added and subtracted in integers with the rounding
of IEEE 754, so every threshold is crossed at the game's tick. Replayed beside the game tick by tick, 24 lands working
for 3,000 ticks equal it exactly in stock, needs, health and goods. The two lands of 24 that part do so for a listed
cause of movement, a path of equal cost or an arrival within the position error. The measurement says one block a
second of 10 ticks holds today's game in the three engines by the time measured. By the price test's margin, taken on
the share a case needs to end its ticks (about twice the fuel it spends, since a run stops at its own count), it holds
lands of 3 settlers in Node and Chromium only (a share of 3,000,000) and lands of 10 in no engine (8,500,000). So lands
of 10 need a tighter count or the WebAssembly engine, and Firefox needs the engine (MEASURE.md, its history). Building is a program of the lands (row 11a, `game/build.era` and `works.era`), and so are the market and blueprints (row 11b, `game/market.era`, `plans.era`). Era version 3's `path` takes a
unit of at most 65,536 (it was 1,048,576), so its line of sight is exact in every engine.

The scale study (`study/scale/`; the maintainer's decisions, `study/scale/DECISIONS.md`, 2026-12-17) decided the
World in regions of one land checked by juries of 3 (`CONTRACT.md`, "The World in regions") and a new order of
deliveries (its rows 8 to 22). Row 8 is built: **Era version 4** is version 3, `fuel()` (the fuel the run has left,
part of a run's meaning at every point) and the decimals `fcmp`, `fadd`, `fsub` (the game's doubles, IEEE 754's
rounding in integers, `src/doubles.js`), and every lookup of a key in a record priced higher: a larger fixed part
for each key compared and its characters past 32 four times (`PRICES_V4`); **chain version 4** runs Era 2, 3 and 4.
The game's tick counts by the fuel it has left and keeps its doubles as decimals: w(b) needs a share of 5,000,000
instead of 8,500,000, within the margin in Node and Chromium, and a region of one land of 10 needs 400,000
(MEASURE.md). The World on the chain supports the Chromium
family only: Firefox left the chain's tests and measurements.

The study of a World organized by programs (`study/programs/`; the maintainer's decisions, `study/programs/DECISIONS.md`,
2026-12-22) replaced the region of one land by the program and the group of programs joined by live links
(`CONTRACT.md`, "The World in groups of programs"; its rows 9a to 9e2). Row 9a is built: **chain version 5** runs programs of
**Era version 5** only. Each program writes only keys under its own full name, sees every other program's as the last block
left them, and changes another only by a message, which the chain stamps with its sender, keeps in the state and has the
receiver's inbox apply in the next block; the sender pays, a bad message loses only itself, and a block's work on messages
has a bound of its own (`src/messages.js`; `NOTES.md`, "Blockchain: programs that meet by reading and by message"). Live links
and groups (row 9b) are built too: **chain version 6** runs programs of **Era version 6** only. Two programs joined by a live
link, asked by one and accepted by a rule of the other, call each other's writing entries in one run; the programs that links
join are a group, of 16 programs at most, with a budget of fuel of its own a block: when its work does not fit, only that group is
slower. A program meant for many offers a slot for each caller, called live without a link (`src/links.js`, `src/groups.js`;
`NOTES.md`, "Blockchain: live links, groups and slots"). Every node still runs every group. **Chain version 7** (row 9b2)
adds a rule of all with a copy for each participant: one text, changed by a vote of all in every copy at once, and for each
participant a program `chain.<rule>.<participant>` with keys, links, messages and a budget of its own (`src/registry.js`;
`NOTES.md`, "Blockchain: a rule with a copy for each participant"). On it, a land is a program
(row 9c, for what happens inside one land): `chain.land`, a copy for each player, with the World's numbers and each land's beginning in `chain.world`. Its ten
ticks are one run of 119,000 fuel for 10 settlers working, under a quarter of row 9's, asked by its player's order once a block (`game/README.md`, "A land as a program").
Lands fight and raid by message (row 9d): each computes its own units, wherever they stand, and tells the other what they did (the same file, "Lands that meet").
**Chain version 8** (row 9d2) lets an inbox say whose messages it takes: the chain refuses the rest before they take a place or fuel of the receiver, so a land hears lands alone and no number of keys takes the places of its inbox. An inbox may also ask for a lot (`draw`, row 12a): 64 digits that nobody but the block's author could know when the message was sent, the one way in which a program meets chance.
Half of a block's fuel for messages goes first to the rules of all and their copies, the other half at least to all other programs (row 9d3), so the messages of programs that keep themselves busy hold no blow back
(`src/declare.js`, `src/messages.js`; `NOTES.md`, "Blockchain: an inbox that says who may write to it" and "Blockchain: a part of the fuel for messages for the rules of all").
When a block cannot hold all the orders that wait, its author takes the first of every participant before the second of any (row 9d4; `src/node.js`, "THE TURNS"), so the orders of one owner hold nobody else back; those of many keys still can (`CONTRACT.md`, Open, "Delivery 6").
Units gather from another land's nodes and on the ground of nobody too (row 9e): a node has one keeper, its land or the rule `chain.wild`, and what was dug is asked for by message (`game/README.md`, "The ground of nobody, and another's"). Units of several lands at one node share it about as in the game, whatever their names (row 9e2; the same file, "Rivals at one node"). Needs and timers are values at a tick, computed when read, and a land in which nobody does anything takes its turn for a small part of the fuel (row 10; the same file, "Needs and timers" and "A quiet turn"). A participant without a land claims one, by a lot of the chain, and `chain.claims` keeps who holds what and the names (row 12a; the same file, "A land is claimed", "Names"); what a player is told is read out of the keys ("Notices").
A World makes itself from its genesis, with nobody's order (row 12c1): `chain.terrain` holds the World's seed and numbers and answers with its ground, and the rules that keep it write it down in the first five blocks (the same file, "A World makes itself"; `game/world-genesis.js`).
**Chain version 9** (row 12c2) is version 8 whose blocks are written by the lands, by turns: a lot among the lands awake gives each 60 blocks, a silent writer is replaced after 3 s, every land marks every 30th block, and of two branches the one more lands stand behind wins. The place that joins the players (the shelf, `src/shelf.js`; the relay from row 12c5) keeps the last copy of the World, signed by them: nobody writes more than 120 blocks above it, and whoever comes back or was cut off goes on from it, so two Worlds never live side by side. A node goes back up to 1,200 blocks for it, keeps the last 3,600 in its storage and no more than a stated amount in memory (`src/keepers.js`, `branches.js`, `past.js`), and `src/keeper.js` makes it live: given a clock, timers, a link, a shelf and a land's key it writes, takes over, asks for what it missed, keeps the last copy and tells the player what happened (`CONTRACT.md`, "Row 12c2").
The World in the shapes the page and the AI know (row 12c3): modules that make today's messages of the chain's state, today's commands and 23 tools into orders and back, and say what a land's key signs for each block (`game/README.md`, "The page and the player's AI"); a node tells whoever listens what each order it ran answered (`node.listen`).
One browser plays the page of the game on such a World that it keeps alone (row 12c4): "The World in a tab", below. The relay that keeps the last copy and runs its blocks (row 12c5a): "The World's relay", below. Several people play one World together through that relay (row 12c5b): "Several people in one World", below. The published game does not use any of it yet (row 12c6).

## The box (`src/`)

| File | What it is |
|---|---|
| `box.js` | the box: `compile(source, version)`, `run(program or source, inputText, options)`, `digestOf`, `digestOf2`, `tableOf` (the options are at its top) |
| `box-worker.js` | the box in a worker of its own, for a page (the message protocol is at its top) |
| `limits.js` | the chain's fixed limits: source, nesting, depth, fuel, memory, input, result; version 2: keys, kept values, strings, reach, names; version 3: a grid's and a search window's cells, the values passed, the smoothing, the costs |
| `prices.js` | the price lists of versions 1 to 6 (fuel and memory; version 4's long-key lookup; version 5's messages; version 6's links and slots), and the factor of the price test |
| `doubles.js` | Era version 4's decimals `fcmp`, `fadd`, `fsub`: [m, k] = m / 2^k, IEEE 754's rounding in integers only, a new list each |
| `paths.js` | Era version 3's `path(grid, ask)`: the grid read from the store, A* in a window with the game's heap, the straight line first, smoothing, the answer; its buffers kept between calls, their memory charged once a run |
| `codes.js` | the six endings and the reason codes (`REASON_V2`: those version 2 adds) |
| `compile.js`, `opcodes.js`, `machine.js` | the compiler and the register machine (calls between programs are frames of its own stack) |
| `declare.js` | what a program of chain version 5 declares beside its source: one writer a key (`{self}/`), the reach of an entry, the inbox; on version 6 the rule that accepts links and the slots; on version 8 whose messages an inbox takes (`from`) |
| `store.js` | the store's interface (get, put, delete, scan), `MemoryStore`, and the overlay that holds a run's writes |
| `reach.js` | declarations of reach: checked, canonical text and digest, filled for a run (a callee acts within its own) |
| `state.js` | what a version 2 run has beside its registers: the store, the reach in force, the frames of calls, the signer and the caller, the signer's allowances, text and sort |
| `values.js`, `sha256.js`, `capture.js` | values, the input reader and the result writer; the digest; the captured host functions |

## The chain (`src/`)

| File | What it is |
|---|---|
| `node.js` | a node: the state, the queue of orders, authoring and checking blocks (and their draw), views, snapshots, what a validator reads (`waiting`, `proposal`, `versions`, `validator`, `nextSeq`, `proposalsBy`, `participation`: how often a participant was drawn, voted and was replaced for silence) (`Node`, `MemoryStorage`, `fixedAuthor`); its header has a sketch of how to start a chain |
| `judge.js` | proposals and validators: enrolment, the key delegated for votes, proposals of new things, the draw (by weight, `weightOf`; with $FABER by deposit, `drawByDeposit`), votes and their count, the median of the numbers, the replacement of a silent seat, home only; with $FABER deposits, withdrawals, the price of a proposal and the reward of its votes |
| `faber.js` | $FABER: the seed program `FABER` (`chain.faber`: balances read by anyone, transfers of free $FABER), the first amounts and their bounds, and the chain's one door that creates, destroys and moves it (`Purse`: the starting amount, rewards, prices, deposits, withdrawals paid back, a starting amount freed), the reads `balance`, `supply`, `amounts`; the price nothing while young; the cut and the refund |
| `review.js` | review (a new jury for a thing in force, its count, its effect at the next block, the price back), the cut of the votes that stood for the thing, planted judgements answered or ended, cancel; a review nobody decides ends after three days; a review of a rule's or seed's view version puts the version before back |
| `upgrade.js` | improving what exists: a new version marked `change` "same" (its cases run on both versions by every node in a closed store, compared case by case, cheaper in all) or "view" (the compiled code of everything a writing entry runs compared: only views may differ); placing it, and putting a rule's previous view back |
| `rules.js` | a rule of all (chain version 2): who is active and the electorate of a vote, proposals of a rule or of the charter, ballots and their count, the start of every block (the active window, votes that end, rules that come into force, the rules that run by themselves), and the reads `ballots`, `active`, `charter` |
| `validator.js` | `runValidator(node, signer, judge)`: the vote `judge(proposal)` returns, sent once for each proposal waiting for this validator (the only place an AI is plugged in); a judge that fails stops nothing; `voteFields`, `ballotFields`: a judge's vote or ballot checked before it is signed |
| `chain.js` | the chain's constants (`CHAIN`: the block's fuel, an order's price, its allowances, its versions), the genesis and its seed programs (version 2: its day, its charter and, when it names them, the fuel of a block, of its rules and of a rule's share; `chainParams`: the lengths of time in blocks and the fuel), orders and their signatures, running an order into its receipt, blocks and their hash |
| `registry.js` | the registry of programs in the state: ids, names, installs, things (`thing.<name>`: in force, home only, retired), versions kept or retired (a replaced version is retired unless the install keeps it; a retire order retires a kept one), what a program of mine may reach (its owner's keys only; the chain's own keys under `~` no program reaches), the seed programs of the genesis (owned by `chain`), a rule's copies (chain version 7: `copyName`), the chain's reason codes |
| `keepers.js` | who writes the blocks (chain version 9): who holds a land, the lot and the turns, the seconds a writer must wait, milestones and marks, the points a state names |
| `shelf.js` | the last copy of the World and the line of those before it: when a copy is whole, and which one the shelf takes; pure, what the shelf in a tab and the relay (`relay/`) judge by |
| `branches.js` | which of two branches wins, and what can be said of a branch before it is run |
| `past.js` | what a node keeps behind its head: to go back, to give blocks to others, to open again; its bounds, and the layout of the storage |
| `keeper.js` | `Keeper`: the driver that makes a node of version 9 live; its header has its interface, the events for the player and the messages between lands |
| `messages.js` | messages between programs (chain version 5): admitted at a block's end, waiting in the state, applied at the next block's start in runs of bounded size, their fates (`sent(n)`), the bounds; on version 8 whom an inbox does not name is refused first, and the block's fuel for messages has two parts, the rules' and the others' (its header says all of it) |
| `links.js` | live links between programs (chain version 6): asked, decided, standing, waiting for room, closed by a side or by disuse, and the groups they make, kept in the state |
| `groups.js` | a group's budget of fuel in a block, what is charged to it and its shares for messages, asks and strangers' orders (`Meter`) |
| `state-store.js` | the state: one store with a digest kept up as keys change (buckets and a tree of SHA-256), and a journal that undoes a refused block |
| `crypto.js` | participants: Ed25519 through WebCrypto behind one interface (fixed test keys from a seed); SHA-256 |
| `edwards.js` | the chain's own rules for Ed25519 keys and signatures (canonical points, no small order, S below L, keys of the prime group), in BigInt, so every engine accepts the same signatures |
| `canon.js` | the canonical text of the chain's data: one value, one text |

A run ends in exactly one of ok, fault, out of fuel, out of memory, too deep, refused. Its digest is
SHA-256 of the box's version, the ending and reason codes, the fuel used and the result's bytes, and
in version 2 the keys written and deleted with their value bytes. In version 2 the writes reach the
store only when the whole run ends ok.

## Your validator (`agent/`)

When your land is drawn to judge a new thing, a small program on your computer does it for you, so
that judging never waits for you to open a chat. You start it once and leave it running:

```bash
npm run chain:agent -- --dir ~/erafaber-validator            # start it (node blockchain/agent/index.js --dir DIR)
npm run chain:agent -- --dir ~/erafaber-validator --status   # what it did: drawn, voted, judged, failures, the last error
npm run chain:demo                                           # see it work: a chain in memory with $FABER, three agents judge a clay pot, then retire it on review (the refund, the cuts)
```

- **$FABER.** On a chain with the currency your land is drawn only while its deposit is at least the
  smallest (100): it puts its locked starting amount in deposit with `{kind: "deposit", amount: 100, from:
  "locked"}`. Each valid vote the agent casts earns your land 10 $FABER, free (never the agent's key: it
  holds nothing). `--status` shows your land's free, locked and deposited $FABER, what it earned since the
  agent started and the judgements still missing to free its starting amount; while the deposit is below
  the smallest the agent says so once.

- **Its own key.** The first start makes `validator-key.json` in the folder you name (readable by you
  only; it refuses to run if others can read it). It is not your land's key: your land signs once a
  delegation (the agent writes it to `delegation.json`), and from then on the chain lets this key sign
  your land's votes and nothing else. A stolen validator key can vote for your land; it can never give
  an order. Your land withdraws it with a `revoke` order; the agent then stops voting and says so.
- **The delegation, step by step.** (1) Put your land's public key in `settings.json` `land`: it is
  the `pub` of your land's signer (64 hex digits), the key your land signs its orders with. (2) Start
  the agent: it writes `delegation.json`, the `delegate` order your land must sign, and says once that
  it waits. (3) Your land signs that order and sends it to the chain; when a block holds it, the agent
  starts voting by itself. **There is no command for step 3 yet:** your land's key lives in the game,
  and the game signs it for you from delivery 9 on. Until then it is done in code, as the tests and the
  demo do (`landSigner` is your land's signer, `ed25519.signer(seed)` from `src/crypto.js`, and `chain`
  whatever takes orders to the chain, here the agent's link):

  ```js
  import fs from 'node:fs';
  import { signDelegation } from './blockchain/agent/key.js';
  const request = JSON.parse(fs.readFileSync(DIR + '/delegation.json', 'utf8'));
  const order = await signDelegation(landSigner, request);   // refused if landSigner is not request.land
  await link.send(order);                                    // {ok: true} once the chain takes it
  ```

  The request is for your land's next sequence number; if your land signs another order first, the
  agent writes a new `delegation.json` for the new number.
- **It votes on rules of all too.** When a rule or a new charter is put to a vote of all and your land
  is in its electorate, the agent has it judged once by the same AI and sends your land's ballot, yes
  or no; the AI's short reason stays in the status (`--status`), not on the chain. Same limits.
- **Its AI has no tools.** For each proposal it asks one question: the charter in force on its node
  (seeded from `CHARTER.md`) and the description of the language as the system prompt, the proposal as
  data marked untrusted. By default
  the AI is Claude Code on your plan (`claude -p`, no tools, no MCP servers, no session saved, in an
  empty temporary folder, killed after 120 s; the system prompt goes through a file,
  `--system-prompt-file`, so no text of the chain is ever on its command line); you may name another AI program, or an AI service with
  your own key (`settings.json`, `judge`). Only an answer of the fixed shape becomes a vote; anything
  else is no vote. A proposal written to talk the AI into something can at most get a wrong vote.
- **Your limits**, in `settings.json` beside the key: `on` (true or false), `perDay` (judgements a day,
  50), `parallel` (judgements at once, 1), `land` (your land's public key), `judge`. A change takes
  effect without a restart, at the next block or within half a minute.
- **Silence.** It prints nothing while things go well. It writes one line when something goes wrong:
  the delegation is missing or withdrawn, the AI program is missing or fails three times in a row, the
  daily limit is reached, the settings are refused, it stops. Stopping it (Ctrl-C) aborts the judgement
  running and kills its AI program; a second Ctrl-C ends it at once.
- **Not yet:** a chain to join. The game's network is joined by delivery 9 (`settings.json` `link`
  names the module that links the node; there is none to name today), so for now the agent runs in the
  tests and in the demo, on a chain in memory.

| File | What it is |
|---|---|
| `agent/agent.js` | the agent: the node, the loop at every block, retries with a doubling pause, the daily limit, the status |
| `agent/prompt.js` | the question's exact layout (the same proposal gives the same bytes), the answer's schema, its strict reading |
| `agent/judge-command.js` | the judge by command (Claude Code's flags by default, or another program's command line) |
| `agent/judge-key.js` | the judge by key: the Anthropic Messages API through fetch, structured output, no tools |
| `agent/key.js` | the vote-only key and the delegation the land signs |
| `agent/settings.js` | `settings.json`: its defaults and rules |
| `agent/link.js` | the link by which blocks and orders travel (an interface), and a chain in memory |
| `agent/index.js`, `agent/demo.js` | the command and the demo |
| `CHARTER.md` | the charter: what a validator judges by; the text a new chain's genesis is seeded with (`agent/link.js`), then an entry of the registry replaced by a vote of all |

## Tests (`test/`)

```bash
npm run test:chain                          # Node: unit tests, vectors (both orders), the chain's proof; then several people in one World (names that begin with shared: ~1 min), beside nothing else, for they and the lands fill the cores; then the lands that write the blocks (names that begin with keepers, but for the one of memory: ~2 min); then, one file at a time, those that measure time or memory: names that end in price or memory, and the validator agent (~125 s)
node blockchain/test/engines.mjs            # every vector, the price test, the chain's 1,000 blocks, the scenarios of proposals and validators, of a rule of all and of $FABER in Node and Chromium (in a worker; --engines firefox only when named: not a node of the World) (~65 s; --no-price: 15 s)
node blockchain/test/engines.mjs --speed    # also calls a second of the samples and of a trade
node blockchain/test/engines.mjs --chain-only --chain-speed   # the chain alone, and the blocks a second a node authors and checks
node blockchain/test/build-vectors.mjs      # adds the vectors of new definitions (vector-defs.js); never rewrites one (--correct state.json: NOTES.md)
node blockchain/test/chain-record.mjs       # records the head of the chain's 1,000 blocks (chain-head.json) when it is not there; never rewrites it
node blockchain/test/judge-record.mjs       # records the head of the scenario of proposals and validators (judge-head.json), the same way
node blockchain/test/rules-record.mjs       # records the head of the scenario of a rule of all (rules-head.json), the same way
node blockchain/test/faber-record.mjs       # records the head of the scenario of $FABER (faber-head.json), the same way
node blockchain/test/review-record.mjs      # records the head of the scenario of review (review-head.json), the same way
node blockchain/test/upgrade-record.mjs     # records the head of the scenario of improving what exists (upgrade-head.json), the same way
node blockchain/test/messages-record.mjs    # records the head of the scenario of messages (messages-head.json), the same way
node blockchain/test/links-record.mjs       # records the head of the scenario of live links (links-head.json), the same way
node blockchain/test/copies-record.mjs      # records the head of the scenario of a rule with copies (copies-head.json), the same way
node blockchain/test/inbox-record.mjs       # records the head of the scenario of an inbox that names its senders (inbox-head.json), the same way
node blockchain/game/record.mjs             # records the game's situations into test/game/ (a fixture there is never rewritten; --check)
node blockchain/game/numbers.mjs --check    # game/numbers.json is what game/rules.js gives now
node blockchain/test/record-game.mjs        # makes the recordings of the old game that are missing (test/recorded/; --check, --count: "The recordings")
npm run chain:measure                       # the game's tick in Node and Chromium: the tables of game/MEASURE.md (~8 min; --fuel: fuel alone, no times, ~2 min; --quick: Node only)
```

### The recordings

The chain's game was built beside one that ran before it (`sim/`), and its tests compare the two at every step. Since row 12c6a
they do so without that game: what it showed and answered lies in `test/recorded/*.tape`, and `test/tape.js` plays it back.

- **A test reads an old World as before**: `new World({seed})` and `GameHost` of `tape.js` have the fields and the calls of the
  old game's by the same names, and no rule of it. Each call is looked for on the tape. The one recorded there gives its recorded
  answer, and what it changed is changed; any other fails, with the text of both. What a test writes into the World itself goes to
  the tape with its next call, so another value written is another call.
- **A catch around a call of the old game uses `refusal(e)`** (`tape.js`): it gives what the game said, and throws a call that is
  not on the tape again, which is no refusal. One that is hidden all the same fails the test file, the thread or the scenario.
- **Dice stay in step.** A test that draws its orders from what both Worlds hold draws the same ones, for it reads the same. Once
  the chain answers otherwise, either the comparison says so or the next call is not the recorded one.
- **What is on a tape**: the calls, each with its answer, its events and the fields that changed. Places are in the scale of the
  programs (1/10,000 of a unit), which every comparison is made on; needs, health and all else are the game's own doubles, bit
  for bit. `W.ask(...)`, `asked(...)` and `given(...)` give what is no call: the walk grid, how near a tie an order was, what a
  part costs, the texts of the refusals.
- **They were made once**, by `node blockchain/test/record-game.mjs` out of `sim/`: it runs every test, scenario and tool that
  reads the old game on the live one, writes their calls down and plays them alone. It makes only files that are missing.
  `--check`: is each what the game gives now? `--count`: how many values of the old game each program reads, live and recorded.
- **They are never made again after row 12c6d**, when `sim/` and this command go, and never from the chain. When a rule of the
  World is changed on purpose, the comparison ends to hold where the change is: the test then names the change and what differs,
  as `game/differences.js` does. A new test of a new rule needs no recording.

The proof of delivery 7's first part is `test/game.test.js`: the numbers the programs read equal the game's (generated by
`game/numbers.mjs`; the Era text holds none); the integer square root exact and cos and sin within 3e-8 of the old game's
over wide sets of inputs; the six fixtures of `test/game/` (recorded from the real game by `game/record.mjs`, and still what
the game gives) replayed on the programs: the same units alive at every snapshot, killed at the same tick by the same land,
the same wall destroyed at the same tick, positions within 0.01 of a unit, the same last attacker of every unit, the same
orders refused; the walk grid equal to the game's in every cell, at setup and after the wall falls; a unit obeying only its
own land's orders; the recorded battle on three nodes of a chain whose genesis names the game's fuel, every block agreed,
the rule voted in force (a chain of version 3 since the box searches); a tick of the 24-land start under 65,000 fuel
(median) and 240,000 (worst; 2,800,000 with the search in Era); the fuel of every
run at most its own count and the count at most the share, with every land ordering its units where they cannot go or
far away during the recorded battles, on the chain's default share, at 10 ticks a block and on a share that cannot hold a
whole tick (every run ends ok and carries the tick on), and a share too small for a world refused at setup; the genesis's
fuel parameters and their defaults; the move order as an event (`game/move.era`).

The proof of programs that meet by reading and by message (delivery `chain-messages`, chain version 5) is in six files, on the
programs of `message-programs.js`: `messages.test.js` (the recorded scenario of `messages-scenario.js` on three nodes, a node
from a snapshot with messages waiting and one that replays every block, its head in `messages-head.json`; the bounds, fates and
payments), `messages-attacks.test.js` (a bad message a block loses only itself, a flood, more characters than an input holds,
a forged sender, one sword and two buyers, a limit price), `messages-population.test.js` (100 programs, seeds 1 to 3: one state
digest whatever the order of the orders in each block), `messages-price.test.js` (what the chain does for a message, at the
factor 10; the fuel of a read, a pure call and a message), `era5.test.js` (the language and what a declaration may hold; its
vectors are `vectors/era5.json`) and `upgrade5.test.js` (review, the cut, planted proposals, both kinds of change, the id and
the agent on chain version 5).

The proof of live links, groups, budgets and slots (delivery `chain-links`, chain version 6) is on the programs of
`link-programs.js`: `links.test.js` (the recorded scenario of `links-scenario.js` on three nodes, a node from a snapshot and one that
replays every block, its head in `links-head.json`; the life of a link, versions, slots, the ceiling on a clique, a random graph
and a power law, the checker's stranger), `links-population.test.js` (100 programs, seeds 1 to 3: each group's work of a block run
alone, by `apart.js`, and the block run whole give one state digest), `links-budget.test.js` (what slower means, and what a
stranger or a partner can take), `links-attacks.test.js`, `links-price.test.js` (what the chain does for links and for turns of one
message, at the factor 10), `era6.test.js` (the language, the slots, the fuel of each new thing; vectors in `vectors/era6.json`),
`chain6.test.js` (messages, review, improving what exists and the agent on chain version 6; the faults of version 5 mended) and
`guide.test.js` (what `LANGUAGE.md` and `CHAIN.md` show runs as written).

The proof of a rule with a copy for each participant (delivery `chain-copies`, chain version 7) is on the small land of
`copy-programs.js`: `copies.test.js` (the recorded scenario of `copies-scenario.js`, its head in `copies-head.json`; a new version that
drops the inbox and the rule for links; the fuel beside a participant's own program), `copies-attacks.test.js` (names taken or
imitated, what an owner may not do, five strangers against one owner's turn, a land that asks for a link uninvited, linked lands whose turns do
not all fit in their budget, the keys a block reads with 10 copies and with 1,000), `copies-population.test.js` (60 copies among 100 programs, seeds 1 to 3, by `population.js`: groups apart and whole give one
digest while a new version comes into force) and `chain7.test.js` (links, messages, review, improving what exists, $FABER and the
agent on chain version 7).

The proof of an inbox that says who may write to it (delivery `chain-inbox`, chain version 8): `inbox.test.js` (the recorded scenario of `inbox-scenario.js`, its
head in `inbox-head.json`; what a list may hold; names made to look like the named ones; a list that changes in the block a message is sent in; an inbox under 360 messages a
block of 60 other owners, block by block what it is without them), `inbox-price.test.js` (a refused message, at the factor 10), `lands-inbox.test.js` (the lands under the same floods, copies
without a land, allies; and the block's fuel for messages filled by the programs of one owner, of many, or by copies of an open rule, which changes no key of a fight) and `chain8.test.js` (links, messages, copies, review, improving what exists and what a judge is shown on chain version 8).

The proof of the two parts of a block's fuel for messages (delivery `chain-mail-share`, chain version 8), on the programs of `parts-programs.js`: `mail-parts.test.js` (the smallest `messageFuel` of a genesis;
lending both ways; 24 lands with full inboxes beside a player's programs; which groups are of which part; three nodes, a replay and late nodes from snapshots taken while both parts are cut, and a block served in
another order refused), `mail-turns.test.js` (nobody waits past the bound, whatever a seed draws; one program with many long messages; the dearest and longest message in each part; groups apart and whole one digest),
`mail-price.test.js` (thousands of receivers waiting in one part and a few in the other, at the factor 10) and the tests of `lands-inbox.test.js` on programs that write to themselves.

The proof of orders in turns (delivery `chain-order-turns`, chain version 8): `order-turns.test.js` (two lands in a fight beside orders that fill the blocks, of one key, of four, every other block, with others held back by a budget; queues drawn from a seed, every block compared with the rule said again, no order lost, doubled or out of
its signer's order; how often a block is built twice; three nodes, a replay, a late node and a storage that fails) and the last two tests of `lands-inbox.test.js` (192 programs of one owner that write to themselves, on version 8 and, as it was, on version 7).

The proof of rivals at one node (delivery `chain-rivals`, chain version 8), on the matches of `lands-rivals.js`: `lands-grounds-rivals.test.js` (what each side has of a node beside the game's, at nobody's node, another land's and a keeper's own, both names both ways), `lands-rivals-many.test.js` (2 to 12 settlers a side at a node that holds less than they dig in a block, and groves), `lands-rivals-draw.test.js` (the draw), `lands-rivals-names.test.js` (40 nodes by name), `lands-rivals-bush.test.js` (bushes over 900 blocks), `lands-rivals-attacks.test.js` (a unit ordered anew every block, a land that
stops its turns, 23 lands at one vein, allies that camp at an owner's nodes), and tests added to `lands-grounds-goods.test.js` (every good counted with rivals everywhere and messages refused, lost and late), `lands-grounds-budget.test.js` (fuel) and `lands-grounds-chain.test.js` (24 lands two by two on three nodes, and a late node from a snapshot).

The proof of needs computed when read (delivery `chain-needs`, chain version 8): `lands-needs.test.js` (the jump beside the game's steps one by one, the needs at every tick beside the game, `chain.world:needs`, the due tick beside a text that looks at every tick), `lands-quiet.test.js` (a quiet land beside one that is ticked, woken by each cause; what a quiet turn costs) and `lands-track.test.js` (every unit drawn at each tick from the keys of two blocks). Each has a test that puts faults in the text and sees them.

The proof of lands claimed (delivery `chain-claims`, chain version 8): `inbox-draw.test.js` (the lot of a message: what it is made of, which blocks carry one), `lands-claims.test.js` (24 claims fill an empty World; the lot over 6,000 draws; the places; a claimed land beside the game for 1,000 ticks; attacks),
`lands-claims-hand.test.js` (random play and hand-overs with every node and good counted at every block, messages refused, lost and late; planted faults), `lands-claims-chain.test.js` (three nodes, a replay), `lands-names.test.js` (beside the game's names) and `lands-notices.test.js`, `lands-notices-work.test.js` and `lands-notices-long.test.js` (beside the game's notices).

The proof of who writes the blocks (delivery `chain-keepers`, chain version 9): `keepers.test.js` (the turns against a lot worked out in the test from the blocks alone, seconds, marks, what is refused), `keepers-branches.test.js` (which branch wins; what the line says of them; going back 1 to 1,200 blocks; a branch that fails; the last copy taken), `keepers-shelf.test.js` (what the shelf takes, over every small line, soon and late after the ones before, several copies one on the other, and broken ones), `keepers-storage.test.js` (a storage that fails at every place) and `keepers-memory.test.js` (four times what is kept).
Then lands that live, in simulated time (`keepers-sim.js`): `keepers-live.test.js`, `keepers-return.test.js` and `keepers-return-late.test.js`, `keepers-cuts.test.js`, `keepers-noise.test.js`, `keepers-apart.test.js` (players who are not there together, a World where nobody orders, holds a land or is there), `keepers-parted.test.js` and `keepers-meeting.test.js` (sides that part and meet while others claim), `keepers-holes.test.js` (the shelf away, slow, emptied, with an old line or a false copy; pages closed at the worst moments), `keepers-rules.test.js` (single rules of the driver, and the guard that watches these lives), `keepers-stop.test.js` (stopped in the middle of each thing it waits for), `keepers-random.test.js` and `keepers-coming.test.js` (random lives, in the second with players who come and claim at any time; `node blockchain/test/keepers-random.mjs --seeds N`, with `--more` for those and `--lies` for many false copies, runs more), those that lie (`keepers-liars.test.js`, `keepers-strangers.test.js`, `keepers-secret.test.js`, `keepers-gang.test.js`: false copies and gangs of lands, `keepers-flood.test.js`) and a World of the game's programs (`keepers-lands.test.js`). `keepers-engines.mjs` plays one of them in Node and in Chromium and compares; `keepers-measure.mjs` measures.

The proof of the relay's shelf (delivery `chain-shelf`): the lives above are on it (`shelf-sim.js`; `ERAFABER_SHELF=counts` puts them on the shelf that only counts marks, on which a fixed sample runs each time: eight lives of `keepers-random-false.test.js`, three seeds of `keepers-coming.test.js`, and the cases that need a false copy taken). `keepers-secret-gang.test.js` has the gangs of `keepers-secret.test.js`.
`shelf-false.test.js` (each false state of "What it does not close", refused here and taken by the shelf that counts), `shelf-desk.test.js` (bounds, turns, how long an honest copy waits), `shelf-stop.test.js` (killed at every write; the statement), `shelf-block.test.js` (the length of a block), `shelf-dear.test.js` (the dearest blocks), `shelf-keeper.test.js` (wrong clocks, refused copies), `shelf-socket.test.js` (real nodes over WebSockets), and `test/real/chain-shelf.test.js` (Cloudflare's local engine). What players met (delivery `chain-world`): `shelf-turns.test.js` (who is next, and marks that count for nothing), `shelf-said.test.js` (an empty shelf, a wrong clock, a storage that fails), `shelf-folder.test.js` (one relay a folder, what it prints), `shelf-found.test.js` (founding a World, by its commands), `keepers-newcomer.test.js` (a newcomer beside forty keys that never stop).
The proof of several people in one World (delivery `chain-world`), pages whole in simulated time with their relay: `shared-join.test.js` (coming in, leaving, coming back, the World asleep, another World pinned), `shared-relay.test.js` (the relay away, killed, emptied; a page alone), `shared-stranger.test.js` (floods, false blocks and copies), `shared-twice.test.js` (one key on two computers), `shared-wait.test.js` (who comes and does not hear the others waits), `shared-back.test.js` (the relay begins again: who waits for whom), `shared-many.test.js` (ten at once), `shared-long.test.js` (the longest answers, and the paces), `shared-link.test.js` (the page's own rooms over real sockets) and `shared-random.test.js` (random lives; more: `node blockchain/test/shared-random.mjs`). `test/real/chain-world.test.js`: three nodes, the relay for Cloudflare on its local engine stopped and started, a newcomer. `test/shared-measure.mjs`: the figures, in Chromium.

The proof of a land given up (delivery `chain-absent`, chain version 8): a seed that says `every` in `chain8.test.js`; `lands-absent.test.js` (the same absences free the same lands as in `sim/`; each thing that can be under way when a land is given up), `lands-absent-play.test.js` (random play with every node and good counted at every block, messages refused, lost and late, blocks in which the rule has no room) and `lands-absent-faults.test.js` (eleven planted faults it sees),
`lands-absent-siege.test.js` (the same with walls and stations under attack), `lands-absent-next.test.js` (the next holder's World beside one in which nobody held the plot, key by key for 1,000 ticks), `lands-absent-rounds.test.js` (what the state keeps), `lands-absent-attacks.test.js`, `lands-absent-chain.test.js` (three nodes, a replay, a snapshot in the middle of a closing) and `lands-absent-reader.test.js` (what the reader says).

The proof of improving what exists (delivery `chain-upgrades`) is `test/upgrade.test.js`: the recorded scenario of
`upgrade-scenario.js` on three nodes of a chain with $FABER and a second seed (`chain.board`), the invariant after every
block on every node: a same-behaviour version of a thing, cheaper and identical on its cases (one of which reads nothing of
the real state), approved, its callers following it and a call pinned to the old version refused 217; versions differing in a
result, a written key or an ending, not cheaper, beyond the bounds, of another reach, starting outside the reach: each refused
at once at the proposer's cost only; a same-behaviour version of a rule through the vote of all; view-only changes of a thing,
of a rule of all and of a seed by juries of three, and of a thing by a jury of two (refused at once with fewer); view-only
proposals that change an entry, a helper, the reach or add an entry, refused; a review of a rule's view version putting the
version before back, its jury cut; what the World has earned (a deposit moves nothing, the count hovers at `young`); a review
nobody decides ending after three days; the inventor and the proposers read back; a planted judgement and a cancel with the new
kinds present; a late node and one from a snapshot with a same-behaviour proposal waiting; a node with a case's fuel changed
refusing the first block that uses it; the agent's question for both kinds. Its head is in `upgrade-head.json`. It moved the
recorded heads of $FABER and of review (`faber-head.json`, `review-head.json`: NOTES.md says why); those of deliveries 3 to 5 and
the vectors did not move.

The proof of delivery 6's second half is `test/review.test.js`: the recorded scenario of `review-scenario.js`
on three nodes of a chain with $FABER and no grant whose day is two blocks, the invariant (created -
destroyed - cut = every free, locked and deposited amount) checked after every block on every node: free
proposals while young, paid ones after, free again under `young`; a review that keeps (its price destroyed,
the dissenting first vote cut), one that retires (the price back, the approvers cut, the thing refused from
the next block, its keys kept, its name proposed again), one that changes a number (the price back, nobody
cut, what was made under it following the new number); juries of two in each outcome; a review refused for
want of validators; a second review judging the first review's votes; a vote cut once; a cut larger than the
deposit and one reaching a part asked back; a validator off the list at weight 0 and back; a wrong vote not
counting towards the starting amount; planted judgements answered right, wrong and not at all, and `plant`
set to 0 by a vote; a cancelled proposal; a late node and one from a snapshot in the middle of a review. Its
head is in `review-head.json`. Beside it: the orders' shapes, the count and the numbers of a review, the cut of
a deposit, a node with `young` changed refusing the first block it prices differently, the two documents'
bounds.

The proof of delivery 6's first half is `test/faber.test.js`: the recorded scenario of `faber-scenario.js` on
three nodes of a chain with $FABER whose day is two blocks, with the invariant checked after every block on
every node: starting amounts once a key, refused orders included; locked $FABER refused in a transfer, an
allowance and a proposal; deposits from locked, eligibility at exactly 100 and at 99; proposals free while the
World is young, then paid 30 and 20, free at home, refused when the author is short by one; rewards for 3 of 3,
2 of 3 with a silent seat, a replaced seat, a jury of two, a delegated key's vote (to its participant); the
amounts changed by a vote of all with a judgement open across the change; the starting amount freed at the set
number of votes; withdrawals waiting their days, a weight of 0 leaving the list; transfers and a shop that takes
$FABER by allowance; a late node and one from a snapshot in the middle of a judgement. Its head is in
`faber-head.json` (recorded again by the second half: the genesis grants nothing), the same in the three
engines. Beside it: the draw by deposit (each seat's chance exactly k x weight / total, so a deposit split over
keys has the same sum of chances; the old draw gave about a fifth more), the ceiling, replacements by the same
weights, a node with one amount changed refusing the first block that uses it, the currency's keys written by
no other program.

The proof of delivery 5 is `test/rules.test.js`: the recorded scenario of `rules-scenario.js` on three nodes of
a chain of version 2 whose day is five blocks (chain.ledger replaced by a version that reads the old balances,
approved early and in force exactly a day after; every refused ballot; exactly 2/3 not enough; a vote that ends
on time; an inactive participant and one active only after the proposal; a delegated key's ballot and after its
withdrawal; rules run at every block, one that faults and one out of fuel, with the block's record; the charter
replaced; nodes that missed the votes joining from the blocks or from a snapshot), its head recorded in
`rules-head.json` and the same in the three engines; the bounds (votes open, rules run at every block); a node
with one changed constant refusing the first block that uses it; a changed record of the rules refused.

The proof of delivery 4 is `test/judge.test.js`: the recorded scenario of `judge-scenario.js` on three nodes
(home only with no and with one other validator, then proposed again; juries of two and of three; 3 of 3 and
2 of 3, a correction and its median, a refusal and its texts; every refused vote; votes by a delegated key and
after its withdrawal; a day of silence in blocks and a replacement, and none when nobody else is eligible; a
new version by another author; a thing whose reach is several owners' keys), its head recorded in
`judge-head.json` and the same in Node, Chromium and Firefox (`engines.mjs`); the draw close to uniform; a
proposer that tries 1,000 variations of its proposal draws the same jury; a node restarted from a snapshot in
the middle of a judgement; blocks whose draw was removed, added or forged refused.

The validator agent's proof is `test/agent.test.js`, with `test/fake-ai.mjs` standing in for `claude`
(approve, correct, refuse, nonsense, slow, crash, huge output, obey the proposal) and a fake HTTP
service on this machine for the judge by key (no test reaches the internet): three agents on three
nodes judge a recorded set of proposals and every node agrees on every block; a judge that throws,
times out or answers nonsense, a restart in the middle, a vote the chain refuses, a withdrawal, a
proposal that talks the AI into something; the daily limit on a simulated clock; the key file's mode;
the key of the judge by key in no line, error or status; the prompt's bytes for a fixed proposal; the
node's reads `participation` and `proposalsBy`; the demo; votes of all judged and sent as ballots, the
charter replaced and the next system prompt following it, a stop that kills the AI program judging; a
review's seat judged with the review's question (its bytes fixed), a planted judgement asked as any
proposal, one line when the land's deposit is cut (not again after a restart), the cuts in the status.

The chain's proof is `test/chain.test.js`: three nodes joined by a link in memory (`chain-link.js`) run
the 1,000 blocks of `chain-scenario.js` (24 participants, the programs of `chain-programs.js`, the seed ledger of
`chain-ledger.js` through which every trade between owners goes, with the allowances of the orders) and agree on
every block; a node started from nothing replays them, a node loaded from a snapshot at block 500 reaches
the same head, a node built with one changed price refuses the first block that uses it, and a block with
one byte changed is refused by every node. `chain-head.json` is the head, the same in the three engines. The
same file holds the attacks on what is another's: a helper replaced before the block costs its signer at most
the allowance written in the order; a program of mine that declares another's keys is refused at install;
a replaced version is retired unless kept, and a call of a retired one is refused; no program, a seed
included, reaches the chain's own records (`~`).

`test/vectors/*.json` are the conformance vectors, one a line: the samples (`samples.json`), the
study's attacks on candidate A (`attacks.json`), the three faults the study found in it
(`faults.json`), every ending, reason and limit (`language.json`), and Era version 2 (`state.json`:
the store, reach, calls, entries, signer and caller, allowances, text and sort, and the trade of
`programs/trade.era`), and Era version 3 (`paths.json`: the path search on small grids, its cuts, its own fuel,
out of fuel and memory, shapes refused, no path in version 2); a version 2 or 3
vector holds its store before (in its options) and after (`storeAfter`). The proof of the path search is
`test/paths.test.js`: 300 generated grids against a plain search written in the test (the same waypoints, cells
expanded, found and cut, and the least cost when the estimate is not weighed above it), the same result and fuel again,
out of fuel in the middle, its own fuel as a bound, a window's memory charged once a run, shapes refused with their
texts, no path in versions 1 and 2, a chain of version 2 refusing it and one of version 3 running it on three nodes; the
price test has its adversarial grids (`price-cases.js` WORST_V3: the goal walled off on the largest window, a maze, a
key a cell, whole rows a key, the smallest call), run in the three engines by `test/engines.mjs`.

## The World in a tab

The page of the game on a World of the chain that one browser keeps alone (`tab/`, `client/tab-host.js`; row 12c4 of `CONTRACT.md`). It is a build to try things in: the site of the project is that of "Several people in one World", below, made by the same code (`tab/site.mjs`).

1. `node blockchain/tab/build.mjs --out /tmp/world-in-a-tab --serve` (another port: `--port N`; without `--serve` it only builds).
2. Open `http://127.0.0.1:4174` in Chrome, Edge, Brave or Opera on a computer, write a name and enter: the land is there within some eight seconds.
3. Link an AI as in the game: "Connect my AI" shows the commands. The World is saved in that browser; close the tab and it stands still, open it and it goes on.

**The modules.** `tab/world.js` `openWorld(options)` opens the World of a key, or makes it: node, driver, shelf, seat, the claim by the name of the join, the page's messages, the answers. It is handed `sign`, clock, stopwatch, timers, storage `{get, put, delete, list}` and `post`, and imports nothing of the game, so `test/tab*.test.js` run it whole in simulated time (`test/tab-lib.js` `Browser`). `tab/player.js` is one player on one node, `tab/store.js` the names in the storage, `tab/clock.js` the World's seconds, `tab/playback.js` what the page sees within the second of a block.
In the storage: `world/<key>` says which World of that key is open (`n`) and which were put aside (`aside`, with why); `of/<key>/<n>/...` holds its genesis, the node's storage, the shelf, what the page counted and the calls of several blocks that are under way (`calls`): these go on when the World is opened again.

**For scenarios: `--test`.** A build with `--test` opens a land at every block and can put neighbours beside the player (`tab/neighbours.js`); with `--rich` too each land begins with goods for a town (900 wood, 300 stone, 200 plank...) and room for 3,000 in its programs (the page and the tools still count the game's 190 until crates stand). Neither is ever for a player: `site-config.js` of such a build says so. No other build holds the module, and there the questions below get no answer.
A neighbour is a whole player: its own key (the same after a reload), node, driver and seat, in the same worker. Ask from the page, in `page.evaluate`:

```js
const beside = (what) => window.__game.local._request('beside', { what });
await beside({ do: 'make', name: 'Bea' });   // -> {i: 0, name, pub}; five at most
await beside({ do: 'list' });                // -> [{i, name, pub, plot, begun, phase, height, hash, away, wrong}]
await beside({ do: 'call', i: 0, what: { tool: 'get_land', args: {} } });            // -> {ok: true, result} or {ok: false, error}
await beside({ do: 'call', i: 0, what: { t: 'order', unitIds: [...], order: {...} } });   // a command of SPEC.md
await beside({ do: 'away', i: 0, on: true });   // its computer closed; on: false opens it again
await window.__game.local.stats();              // the World's own figures
```

- **When it plays.** It takes the World from the shelf, whose first copy is of block 60: made earlier, it holds a land that has begun some 80 s after the player's click; made later, some 25 s after it was asked for. Wait until `list` says `begun: true`; its land is `plot` there, and `get_land` answers as it does to its AI.
- **`stats()`**: `height` and `hash` of the last block (the same in `list` once a neighbour has it: compare at one height), `genesis`, `plot`, `phase` ('live' when it writes blocks), `holders`, `copy` (height of the last copy on the shelf), `block` `{blocks, median, most, p95}` ms of the worker a block, `page` the same for the page's messages, `openedMs`, `wrong` (null, or why the World stopped).
- **After a reload** the neighbours come back by themselves and the World goes on in about two seconds.

## Several people in one World

The same page on the one World that everybody shares (row 12c5b of `CONTRACT.md`): each page is a node, and all meet at `/relay` on the page's own origin, where the last copy is kept too. No other relay is ever asked. This is the site of the project (row 12c6b): `npm run build:site` builds it for the World of `cloud/world.json`, `npm start` serves it here with a World of its own (`scripts/dev-host.mjs`), and `cloud/README.md` publishes it. The same by the command of this folder:

1. `node blockchain/tab/build.mjs --out /tmp/shared-world --shared --serve --test` founds a World in that folder when there is none, and serves the page and its relay on port 4174 (another: `--port N`).
2. Open the address it prints in Chrome, Edge, Brave or Opera, write a name and enter: the first land is there within half a minute, while nobody else is there.
3. Open the same address in another profile of the browser (or a private window), with another name: that land is there within some twelve seconds, and each sees the other build; Enter opens the chat.
4. Ctrl+C stops it and the pages say so; the same command goes on with the same World.

Without `--test` it is the World as players would have it: a key without a land does the full work for each message, so whoever comes waits some seconds more. The folder holds `world.json` (which World: no secret), `founder.key` (keep it from others), `shelf/` (what the relay keeps) and `site/` (the page).

**The page of a World founded before**: `node blockchain/tab/build.mjs --out DIR --shared FILE`, FILE as `relay/found.mjs` wrote it. The build stops when these programs do not give that World, and a page that was built with others opens nothing and says why.

**The modules.** `tab/shared.js`: what `openWorld` needs for it in the place of what a World kept alone has, and what the player is told. `tab/players.js`: who is listened to and how they reach one another, over rooms that are handed in (`client/relay-link.js` `sharedRooms`). `tab/socket.js`: the one connection for both. `tab/pin.js`: which World. `tab/serve.mjs`: the page and the relay on one port. `test/shared*.test.js` run it whole in simulated time (`test/shared-lib.js`), and `test/shared-live.js` on real sockets.

## The World's relay

The place that joins the players keeps the last copy of the World and runs its blocks before it takes one (`relay/`; row 12c5a of `CONTRACT.md`). It passes the players' messages with the bounds of `cloud/relay.js`. On Cloudflare it is the project's Worker (`cloud/worker.js`, `cloud/wrangler.jsonc`), and its genesis comes with the site's build (`dist/genesis.js`); publishing is the maintainer's (`cloud/README.md`). The pages that use it: "Several people in one World", above.

| File | What it is |
|---|---|
| `desk.js` | who asks and who puts, within which bounds, whose copy is run next |
| `back.js`, `check.js` | what is kept and how it is written; one put run, a piece of work at a time |
| `wire.js`, `bounds.js` | the messages, and every bound with its reason |
| `client.js` | the shelf as `src/keeper.js` asks for it, over any socket |
| `codec-node.js`, `codec-web.js` | deflate, in Node and in a browser or Worker |
| `node-relay.mjs`, `files.js` | the relay in Node over `ws`, kept in a folder |
| `worker.js` | the relay on Cloudflare: two Durable Objects, one for the connections and one for the shelf; `cloud/worker.js` publishes them |
| `found.mjs` | founds a World, once, and gives a relay its first copy |
| `worker-dev.mjs` | the relay for Cloudflare on this computer |
| `limits.js` | what the players' messages may take, as on Cloudflare |
| `fill.mjs` | fills a lost shelf again |
| `measure.mjs` | what it costs on Cloudflare's local engine (`game/MEASURE.md`) |

**Found a World and start a relay**, all on this computer:

```bash
node blockchain/relay/found.mjs --out world.json --new-key founder.key          # once: which World, and its founder's key (mode 600, never printed)
node blockchain/relay/node-relay.mjs --genesis world.json --dir shelf           # the relay in Node, at ws://127.0.0.1:7787
node blockchain/relay/worker-dev.mjs --genesis world.json --state shelf-worker  # or the one for Cloudflare, on its local engine, at ws://127.0.0.1:8788/relay
node blockchain/relay/found.mjs --world world.json --key founder.key --relay ws://127.0.0.1:7787   # the first copy, of block 60: then the World is open
```

`world.json` holds no secret. **Keep `founder.key`**: only it can bring the first copy, and fill a shelf that lost everything. The folder is made when it is not there. **One folder for each World and one relay for each folder**: a relay does not start on the folder of another World, nor while another relay runs on it (the file `lock` holds its process number; one that was killed is taken over). The Node relay prints the copies it takes, those it refuses and why, and each new error of its storage.

**When the shelf was lost** everybody stops within some ten seconds and waits (when the relay is only away, they write up to 120 blocks on). The copy given may be older than where they stopped. Whoever has the key of the genesis's author gives it a copy:

```bash
node blockchain/relay/fill.mjs --relay ws://127.0.0.1:7787 --genesis FILE --key KEYFILE --storage FOLDER   # or --copy FILE, JSON {block, state}
```

The folder is that of a node or of a shelf that still has a copy: a copy of the relay's own `--dir` folder made while it was stopped is the backup to keep, and `--copy` takes what `node.copy(height)` (`src/node.js`) gives, written as JSON. A page keeps its World in its browser, from which no command takes it yet. The key file holds the seed, 64 hex digits, and only its owner may be able to read it; it is neither printed nor sent. The statement names the copy and the number the empty shelf has then, so it is good once, and a shelf that holds a copy refuses it.

## What is open

`docs/DESIGN.md`, the end of "The World is its programs": who is an active participant when one
person holds many keys, what a vote costs the validator's owner, whether a rule of all can be
undone, how fast the box is. Accepted for now (delivery 6): nothing limits one person holding many keys, and
whoever orders a block has some power over a draw.
