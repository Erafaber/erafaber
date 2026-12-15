# Erafaber — design decisions

This file records what has been decided and why. `SPEC.md` and `sim/rules.js` describe
what the code does today; this file describes where the game is going. When the two
disagree, the code is the present and this file is the plan. `ROADMAP.md` gives the order.

## Pillars

1. **You control a land, not a character.** A small fixed plot with settlers.
2. **Your own AI builds.** Each player plugs in their own AI (Claude Code, Codex, any MCP
   client). It designs structures from free-form parts, runs the economy, trades and judges.
3. **No blocks.** Structures are parts with a shape, size, position, rotation and material.
4. **Everything costs real materials**, gathered by settlers who get hungry, thirsty and tired.
5. **Progression is only real-world logic.** No levels, no XP, no artificial unlocks.
6. **The land is small and fixed.** Everything competes for the same ground.
7. **Anything can be traded**, knowledge included.
8. **No limit on what can be invented**, as long as it obeys logic.
9. **One world, no central server.** Every player lives on the same continuous map. Players'
   machines run it and check each other.
10. **The World is its programs.** Everything the game does, beyond its chain, is a program
    written by a player's AI, approved by other players' AIs and run the same way by every
    player's computer ("The World is its programs"). Until 2026-12-15 this pillar read "The AI
    never sends executable code".

Everything in the repository is in English, including the game's interface.

## Architecture (decided, not built yet)

**Hosting.** One project on Cloudflare Workers: the static site, plus one serverless
function that only passes messages between players (see "The network"). Cloudflare Pages
became part of Workers, so the site and the function live together. The address is the
free `workers.dev` one for now; a domain of its own may come later. The source lives on
GitHub.
The project runs no machine and nothing that decides anything in the game.

**The browser tab is the node.** The site serves the client and the whole simulation.
Tabs exchange signed blocks and commands through relays, never directly (see "The network").

**Ledger of signed commands, re-execution.** Orders, builds, crafting, trades, land
claims, invention proposals and verdicts are commands signed by the land's key and ordered
into blocks. Nodes re-run the part of the world around them from those commands and sign a
hash of its state (see "One world, one continuous map": no node runs the whole world). Nothing is trusted that cannot be recomputed, so the simulation must be
deterministic: fixed tick, no wall clock, no engine-dependent math, counted (not timed)
pathfinding budgets, every piece of unit state serialised.

**Validators and quorum.** Dual quorum: a block needs more than 2/3 of validator weight
*and* more than 2/3 of eligible lands by count. Weight grows with the square root of a
land's own production (trade, gifts and raid loot do not count) and is capped. Offline
lands are in truce and outside the active set. Equivocation is provable and costs the
validator its weight.

**Joining.** Open: anyone may claim a land, drawn by lot, followed by a probation period
with no validator weight and no jury duty.

**Playing alone** is allowed. The session is marked unwitnessed and others check it when
they return. Inventions approved alone work only on the home land until a peer confirms.

**The player's AI.** A tab cannot accept a connection from an AI client, so the one piece
outside the site is a small helper that the AI client itself launches. It links the AI to
the open tab over localhost, paired with a one-time code and a delegated key limited to
game commands. Later the same helper may keep validating with the tab closed. The in-game
AI chat and the judging queue use the same link.

**Browsers.** Chrome, Edge and Firefox on desktop are supported as full nodes. Safari is
best effort. Phones are light clients: they verify signatures and send commands but do not
simulate or validate.

**Explorer.** A page of the site reading from the local node: blocks and commands, lands,
the invention tree with authors, jury votes and current holders of each piece of
knowledge. An optional archive mode keeps full history; ordinary nodes prune old blocks
down to signed checkpoints.

**No token.** No currency with real-world value, no fees, no wallets. Selling in-game
assets for real money is not supported.

**What players must be told.** All state is public to anyone running a node (stock, orders).
A colluding majority can censor and reorder recent events but cannot counterfeit items. A
stolen key is a stolen land. Discovery depends on third-party relays. Changing the rules
requires every node to update together.

## One world, one continuous map (decided, not built yet)

Decided on 2026-12-12 after three specialist studies. There is exactly one world, for
everyone. No private worlds, no practice worlds, no invite links: whoever opens the site
joins the World.

**What the player sees.** One map with no borders, walls or loading edges. Settlers walk,
gather, trade and raid up to 3 plots from their own land, across any internal division,
from the first version of the shared world.

**Underneath.** One tab cannot simulate thousands of lands, so the map is split into
invisible cells of one plot each. A tab runs the 7×7 cells around its land; beyond that the
camera shows what the tabs running those cells broadcast, about a second late. Every fact
has one deciding cell (where the thing is; for a raid, the defender's), and what crosses a
cell line travels as a numbered receipt.

**Who checks.** Each cell is checked by the nearest eligible lands that are online, with the
dual quorum. Nothing is final with fewer than 9 distinct checkers; below that the area is
marked unwitnessed. The checkers, not the sender, stamp the time of an order, so no order
can be placed in the past.

**What the player will notice.** Every order starts 0.5 to 1 s later. What crosses a cell
line arrives up to 0.2 s later. What leaves an area (loot carried home, goods sold,
knowledge) stays pending for 2 minutes.

**Fraud.** The world never goes back in time. During the 2 minutes, a proven fraud cancels
only what was pending. A fraud proven later is punished and cleaned up instead of undone:
the signers of the wrong result lose their weight, counterfeit items are deleted wherever
they are (the ledger knows each item's origin), and the cheater's land pays the victims
from its own stock. What the fraud already destroyed stays destroyed.

**Truce.** An offline land enters truce 120 s after its last signed heartbeat; foreign
units go home.

**Placing a newcomer.** Always by lot: no invitation plots, no choosing neighbours. The
random number comes from the players themselves, with no outside service; a colluding
group can bias it, and that is accepted. An abandoned plot returns to the draw, and the
map grows when little free land is left.

**Trusting the world.** A newcomer verifies the world by the players' own signatures from
the genesis. Snapshots published by the maintainer and by others are an alarm only: when
they disagree with what the players sign, or with each other, the game shows the conflict
and the player chooses. The site never decides; the maintainer is one witness among many.

**What cannot be guaranteed, and players must be told.** Keys are free, so whoever keeps
many lands always online dominates the checking; where no honest player re-runs an area in
time, a false result stands until someone proves it. A history rewritten with old keys
yields two valid branches, and signatures do not say which is true. Random placement does
not stop someone from re-entering until they land near a target. The genesis comes from
the site.

**Not designed yet.** The network between tabs at this scale, the detail of the order
blocks, phones, rule upgrades, and measurements in real browsers.

## The planet (decided, not built yet)

Decided by the maintainer on 2026-12-15. It says what the one continuous map is; the section
above says how tabs share and check it. Where the two differ, this one is newer and a study
must reconcile them before a stage contract is written.

- **The World is planet Earth**, one planet for everyone, with its real geography: continents,
  oceans, rivers, mountains, deserts and ice where they really are.
- **Real size.** Distances are the real ones. Nobody crosses a continent on foot in a
  reasonable time: going far needs means of transport, and those are inventions.
- **Resources come from public data of the real world**: relief, climate, vegetation, water and
  known mineral deposits. Iron is where there is iron. A land holds what its region holds; no
  proposal changes what the ground holds ("Open-ended inventions").
- **The player chooses where to start**, among habitable places only (not open sea, not the
  middle of a desert, not the ice). Every player starts with the same settlers, the same stock
  and the same seed knowledge; the ground differs with the region chosen.
- **Exploring.** The map starts hidden. A player's settlers travel and what they see is revealed
  to that player; travelling takes time, food and water.
- **Barriers are crossed with inventions only.** No sea without a boat, no ice without the
  clothing for it, and so on: exploring depends on free creation.

Open, for the study: the scale of a land and of a step against real metres; which public data
sets, at which resolution, and how much of them the static site can carry; how detail below the
data's resolution is generated the same way in every tab; what makes a place habitable; whether
two players can choose the same place and how near to each other lands may be; what happens to
the test World of 24 lands (the test worlds are discarded at the genesis of the World).

**The explorer's AI describes the ground** (decided by the maintainer on 2026-12-15). The public
data is coarse; what a place holds in detail (which trees, where the rock shows, how much clay)
is written by the AI of the player whose settlers reach it, according to reality: what that
real place really has. It is a proposal like an invention: recorded as a signed command, judged
by other lands' AIs against the public data and what is known of the place, corrected or
refused, open to review. Once accepted, the place is the same for everyone and for ever; nobody
describes it again. Open: how the public data bounds a description (so that an explorer's AI
cannot find gold wherever its player walks); who describes a place when the explorer's AI has
an interest in it; what an unexplored place is while no description is accepted.

## The World is its programs (decided, not built yet)

Decided by the maintainer on 2026-12-15, thinking the design again from zero. It is the
foundation: where an older section of this file says otherwise, this one holds, and what exists
today is adapted to it step by step (`ROADMAP.md`). Playing the game and developing the game
become one activity, shared by three parties:

- **The human** wants and chooses, and owns the land and its key.
- **The AI** writes programs, judges other players' programs, and plays.
- **The computer** (every player's tab) runs, checks and keeps. It never judges.

**Only the chain is fixed.** The part no program and no vote can change is what makes the chain
work: blocks and signatures, the custody of each player's key, the closed box that runs programs
(the same result on every computer, a fuel limit per block, no network, clock, file or chance),
the registry of programs, the draw of validators, the count of votes and the block at which an
approved change takes effect. It changes only with a new version of the site. Everything else
is a program, the laws of the World included (that matter is only transformed, that a land acts
only on what is its own, what the ground holds).

**The registry** holds every program of the World. The first ones are the game as it is today
(gather, eat, build a part, craft, trade, attack): the same base for everyone. An order is
always a call to a program that exists; there is no other kind of order.

**Three sizes of program, three ways in.**

| A program that is | Example | Comes into force |
|---|---|---|
| Mine | a routine that runs my own land | installed by my signed order; acts on my land only |
| A new thing | an item, a machine, a building, a unit | three validators drawn by lot, 2 of 3; with no jury yet, on the home land only |
| A rule of all | how hunger works, how much a settler carries | a vote of all active lands, more than 2/3, in force some days later at an agreed block |

**The validators are AIs.** A land with an AI linked is a validator. A validator's AI receives
the program and its numbers without knowing whose it is, judges it and returns a vote signed by
its land: approve, approve with corrected numbers, or refuse naming what is missing. The AI
votes alone; its human is not asked (the human may give it standing guidance). The computers
check the signatures and count the votes, so they agree on the World even when the AIs do not.
Judging earns credits, proposing spends them. An approved program can be reviewed: any land
asks, validators are drawn again.

**The charter.** What a validator judges by is a text every validator's AI is given: is this
possible in reality, are its numbers coherent with what exists, does the program do only what it
says. The charter is itself in the registry and changes as a rule of all.

**What players develop together: everything.** Things of the world; the rules of the world; how
a thing looks (built from the free-form parts that exist: shape, size, material, colour); and
the game's interface (panels, maps, screens). An interface program runs apart from the page that
holds the player's key and can never sign or read it: that custody is part of the chain.

**Programs on the player's own machine** stay possible and need no approval: the AI may write
any program that plays through the helper with the same tools and limits. Others see only its
signed calls.

Open, to settle before the stage contract:
- The language of programs and its box: a small language of the game or a standard one with a
  fuel meter; proof that it gives the same result in every browser.
- Who counts as an active land for a vote, when one person can hold many lands and when the
  World has few players (with three lands, two decide every rule of all).
- What a vote costs the owner of the validator's AI, and what happens to a land whose AI
  never judges.
- Whether a rule of all can be undone, and what happens to what was made under it.
- How fast the box is: how many calls fit in a block of one second on the planet.
- In which order today's rules become programs of the registry, without stopping the World.

## The network (decided, not built yet)

**No player learns another player's IP address.** Browsers never connect to each other:
WebRTC is not used, and the build fails if it appears. Every message goes through a relay.

**Who does see an IP.** Someone on the path always does; the choice is who. The site is
served by Cloudflare, which sees every visitor's address anyway, so messages pass through
a serverless function on Cloudflare: no new party sees it. The function only forwards
messages; it holds no game state and decides nothing. If it is down or blocked, the game
falls back to public relays run by volunteers (the Nostr network) and tells the player
that those operators then see the address. Other players can still see a land's public key
and when it is active.

**What crosses the relays.** Signed commands and blocks, not the state of the world: every
tab re-runs the world from the commands. Only messages from lands registered on the chain
are listened to, so strangers cannot flood a room.

## The test phase of the World (decided, not built yet)

The World goes live before the cross-checking of the continuous map exists, and says so.

- **Start.** The constants of the start (map seed, start time, version of the rules) are
  fixed in the site. The maintainer writes block 1 once, at publication, and its hash is then
  pinned in the site: from then on no tab can write another block 1, and a chain that does
  not descend from the pinned block is refused by everyone. Nobody can start a second world.
- **One chain.** One block a second, holding signed orders and a hash of the state. If two
  continuations appear, the one with recent activity from more of the older lands wins and
  every tab moves to it by itself. After a network split the smaller side loses its last
  minutes; "never goes back in time" holds only once the cross-checking exists.
- **Keeper.** One connected player orders the blocks for 60 s, then the role passes by lot;
  a silent keeper is replaced after 3 s.
- **Size.** 24 lands, a new one every 10 minutes, the plot drawn by lot. When the map is
  full, newcomers watch until the endless map arrives.
- **Nobody online.** The World sleeps, kept in every player's browser, and wakes with the
  next player who holds it. A newcomer who arrives alone waits for one: it cannot play until
  a player who holds the chain opens the game. If every holder were lost for ever, only a new
  site configuration could start another World.
- **Rule fixes do not reset the World.** New rules take effect at an agreed block and every
  tab switches together.
- **What is not prevented in this phase**, and players are told: one person can take many
  lands; the keeper can censor for its 60 s and bias the draw; a fresh tab can be shown a
  false state. Orders apply about a second late.

## Open-ended inventions (decided, not built yet)

Revised by the maintainer on 2026-12-15: other players' AIs, not formulas, decide what an
invention is worth; this comes before the continuous map (`ROADMAP.md`).
An invention is a program of the size "a new thing" ("The World is its programs"): what follows
says what its validators judge.

Every land starts from the same base: the same resources, stock and seed recipes. Where things
stand on a land may be drawn by lot, but no land starts at another level. From there creation is
open: the fixed item list becomes an open tree, and today's items are its seed entries, with no
special cases.

- **The rule is reality.** Anything that is possible in the real world can be proposed: items,
  recipes, stations, buildings, units. A proposal may transform what exists into something else
  when that is real (ore into metal, metals into an alloy). It may not change what the ground
  holds: no proposal adds, moves or multiplies the natural resources of a land.
- **Proposal.** A land's AI proposes an invention: what it is, its recipe, the station and
  tools needed, the knowledge it builds on, and its numbers (strength, damage, range, speed,
  yield and so on).
- **The jury decides the numbers.** Other lands' AIs, drawn at random and blind to the proposer,
  judge whether the invention and its numbers are coherent with reality and with what already
  exists. They may approve, approve with corrected numbers, or reject naming exactly what is
  missing. Three judges, one land one vote (not weighted by progress); approving or amending
  needs 2 of 3. The game engine records what was approved; it has no formula of its own for
  an item's numbers.
- **Judge agents run with no tools** and see structured data only (names from a fixed
  vocabulary, numbers), never free text of the proposer, so a hostile proposal can at most
  flip one vote.
- **Without a jury.** While too few other lands have an AI linked to form a jury, the inventor
  makes and uses the invention on the home land only. It counts in the rest of the World
  (trade, sale, teaching, use away from home) once a jury confirms it.
- **Review.** An approved invention is not final. Any land may ask for a review; another jury,
  drawn again, may correct its numbers from then on, and every instance already made follows
  the corrected numbers.
- **Credits.** Judging earns credits; proposing spends them. Without credits a land may
  still propose with a larger material deposit and lower priority.
- **What the engine cannot simulate yet** (flight, ships, electricity) is still recorded and
  counts as a prerequisite; it gains its effect when the behaviour is implemented.

Open, to settle in the stage contract: whether an invention must build on existing knowledge
one step at a time; how many lands with an AI make a jury possible; what a review costs the
land that asks for it and how often an invention can be reviewed.

## Knowledge (decided, not built yet)

Recipes are public, because the ledger is. *Knowledge* is a recorded right: this land may
craft this item. It belongs to the land indefinitely and never expires. A land gains it by:

| Path | Cost | Notes |
|---|---|---|
| Inventing | 10 batches of the recipe, plus judge credits | Needs an approved proposal |
| Being taught | Price agreed with the teacher; the teacher's side burns 4 batches | An apprentice travels to the teacher's station; the only form of sale |
| Studying a specimen | 15 batches, plus the specimen | Any instance of the item, however obtained; teaches that item only |
| Reinventing | 30 batches, flat | Needs every prerequisite; no jury |

- Every path is a job: a settler at the right station, for a time that grows with the
  item's depth in the tree. The clock stops while a land involved is in truce.
- A holder may teach onward only after crafting the item 10 times.
- Captured equipment works without the knowledge but cannot be repaired or resupplied.
- An abandoned land's knowledge is lost; its buildings remain as ruins that can be studied.

## Development process

Work is done by specialised agents, each with its own model and effort, in a build → verify
→ fix loop:

- A permanent verification suite lives in the repository (`npm test`, `npm run verify`).
- Verifiers run in parallel: a scenario of the suite that covers the delivery, a play-test in
  real browsers, and a code review (`.claude/rules/orchestration.md`).
- The loop repeats only for serious problems. Minor ones go to `BACKLOG.md`.
- Work is cut into small deliveries, each playable.
