# Erafaber — design decisions

This file records what has been decided and why. `SPEC.md`, `blockchain/README.md` and
`blockchain/game/README.md` describe what the code does today; this file describes where the game is going. When the two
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

## Architecture (decided; built but for the explorer, light clients and a validator with the tab closed)

**Hosting.** One project on Cloudflare Workers: the static site, plus one serverless
function that only passes messages between players (see "The network"). Cloudflare Pages
became part of Workers, so the site and the function live together. The address is the
free `workers.dev` one for now; a domain of its own may come later. The source lives on
GitHub. The project runs no machine and nothing that decides anything in the game.

**The browser tab is the node.** The site serves the client and the programs of the World.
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
validator its weight. (Since 2026-12-17 "The World in regions" replaces this for checking the
World's runs: a jury of 3 drawn by deposit runs each region's block again, since 2026-12-22 each
group of programs' block, and one honest juror stops a false result.)

**Joining.** Open: anyone may claim a land, drawn by lot, followed by a probation period
with no validator weight and no jury duty.

**Playing alone** is allowed. The session is marked unwitnessed and others check it when
they return. Inventions approved alone work only on the home land until a peer confirms.

**The player's AI.** A tab cannot accept a connection from an AI client, so the one piece
outside the site is a small helper that the AI client itself launches. It links the AI to
the open tab over localhost, paired with a one-time code and a delegated key limited to
game commands. Later the same helper may keep validating with the tab closed. The in-game
AI chat and the judging queue use the same link.

**Browsers.** The World on the chain supports Chrome and the browsers of its family (Edge,
Brave, Opera) on desktop as full nodes, and every limit is planned on their figures; Firefox is
not a node of it (decided by the maintainer on 2026-12-17: the scale study measured Firefox 1.6 to
1.9 times slower than Chrome on the box when fresh, and about twice as slow after about five
minutes of an open tab, cause not found). Until then this read "Chrome, Edge and Firefox on desktop are supported as
full nodes". On any other browser the page says which ones the World needs, and opens nothing.
Safari is best effort. Phones are light clients: they verify signatures and send commands but do
not simulate or validate.

**Explorer.** A page of the site reading from the local node: blocks and commands, lands,
the invention tree with authors, jury votes and current holders of each piece of
knowledge. An optional archive mode keeps full history; ordinary nodes prune old blocks
down to signed checkpoints.

**$FABER, a currency of the game only** (decided by the maintainer on 2026-12-15; before it this
paragraph read "No token"). The chain has one currency, $FABER, the reward of those who validate
("The World is its programs"). For now it has no value outside the game: no exchange for money,
no wallet outside the chain, no bridge to another network; selling in-game assets for real
money is not supported. Whether it ever gains real value is a later decision, and it needs
legal advice before any code.

**What players must be told.** All state is public to anyone running a node (stock, orders).
A colluding majority can censor and reorder recent events but cannot counterfeit items. A
stolen key is a stolen land. Discovery depends on third-party relays. Changing the rules
requires every node to update together.

## One world, one continuous map (decided; built for a World of 24 lands that every node runs whole)

Today's World is one map of 24 lands, and every tab runs all of it. The endless map, the checking by
juries, the pending two minutes, the screen's guess and the handling of a proven fraud are not built.

Decided on 2026-12-12 after three specialist studies. There is exactly one world, for
everyone. No private worlds, no practice worlds, no invite links: whoever opens the site
joins the World.

**What the player sees.** One map with no borders, walls or loading edges. Settlers walk,
gather, trade and raid up to 3 plots from their own land, across any internal division,
from the first version of the shared world.

**Underneath.** One tab cannot simulate thousands of lands, so the World is computed by its
programs ("The World in groups of programs", 2026-12-22). A tab runs its player's programs, those
linked to them, and those it is drawn to check; beyond them the camera shows what the tabs running
the others send, about a second late. Every fact has one owner, a program, and only that program
changes it; two programs that must change each other in the same instant are linked and run together,
and everything else between them travels as a numbered message. (Until 2026-12-17 a tab ran the 7×7
cells around its land: 49 lands need about 17,000,000 fuel of a run, above the box's limit of one.
Until 2026-12-22 the World was to be computed by regions of one land, joined while they fight.)

**Who checks.** Each group's block is checked by a jury of 3, drawn by deposit among every node
with a deposit; one honest juror stops a false result. (Until 2026-12-17: the nearest eligible
lands online, with the dual quorum, nothing final with fewer than 9 distinct checkers; the study
showed that the nearest lands are something a cheat can arrange, and that nine checkers would be
ten lands of work for every node.) The checkers, not the sender, stamp the time of an order, so
no order can be placed in the past.

**What the player will notice.** An order shows at once: the screen runs the rule ahead for the
player's own units, and its block comes 1 to 2 s later; when the block differs, the screen
corrects what it guessed (measured: the cheapest form of the guess was off by more than a unit in
12 % to 17 % of the unit-seconds of a busy scene). Until 2026-12-17 this read "every order starts
0.5 to 1 s later"; "what crosses a cell line arrives up to 0.2 s later" was never measured. What one program asks
of another by message is applied one block later, and a trade, which goes through the keeper of the
goods, two. What leaves an area (loot carried home, goods sold, knowledge) stays pending for 2 minutes.

**Fraud.** The world never goes back in time. During the 2 minutes, a proven fraud cancels
only what was pending. A fraud proven later is punished and cleaned up instead of undone:
the signers of the wrong result lose their whole deposit (until 2026-12-17: their weight), counterfeit items are deleted wherever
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

## The World in groups of programs (decided; built, and the game stands on them; a group computed and checked apart from the others is not)

Decided by the maintainer on 2026-12-22, on the study of a World organized by programs
(`blockchain/study/programs/REPORT.md`; the answers are its `DECISIONS.md`). It says what the World
is computed by. Where the section above or "The World in regions", below, differs, this one holds.
The detail, the questions still open and the order of building are in `blockchain/CONTRACT.md` (the
section of the same name, the table of deliveries).

- **The unit is the program and what it owns**, no longer the land. Every piece of data has one owner,
  a program, and only that program changes it. A player's land is programs the player links as they like.
- **Programs meet in three ways.** One **reads** what another holds, as it was in the last block, a
  second ago. One sends a **message**, which the other applies in the next block. Or both accept a **live
  link** and run together, in one run. Only live links make programs depend on one computer.
- **A group** is the programs joined by live links. It has a ceiling. A link that would pass it does not
  stand, the oldest links first; the program is told and usually sends a message instead. A link nobody
  uses closes after a few blocks.
- **A group shares the work it may do in a second**: the sum of what its programs bring, up to a ceiling. Who
  accepts a live link accepts that a heavy partner uses their room. When the work does not fit, that group
  alone runs slower and the rest of the World goes on at its pace.
- **Nobody can drown another.** A program says how many messages it keeps waiting and how many it takes
  from one sender; the sender pays, and what is past the limits is refused. One bad message loses only
  itself.
- **Goods that change hands are kept by one program, the same for everyone.** A trade is a request to it.
  Goods never travel inside a message: whoever sends the same sword to two buyers would make two.
- **Every land follows the same rules.** They are rules of all, and each player has a copy of them with its own
  data and its own share of work. Only a vote of all changes them, for every land at the same moment. A player links,
  adds and combines programs of their own beside them, but never edits the rules of their own land.
- **A land moves while its player's computer asks it to**, once a second. With nobody awake it stands still: no one
  works in it and no one starves. In a fight the other side may ask too, so no one freezes a land to escape.
- **Two lands fight by message.** Each computes its own units and sees the other as it was a second ago; a blow lands
  a second later. No attacker spends the attacked land's share of work, nobody leaves a fight by closing something, and many
  lands may fight at once. The cost: a fight does not go blow by blow as in today's game; two units may kill each other. ("Today's game" in this section is the simulation before the chain.)
- **A program made for many** (a market) takes requests as messages. The validators refuse one that would
  tie everyone who uses it to one computer.
- **Why.** In the simulation, 10,000 programs like those of today's game leave the busiest computer with
  17 % of its second, and 1,000 with 16 %: the load hardly grows with the World. When everything that touches a neighbour is joined to
  it, all of them become one group that no computer can run.
- **What it costs the player.** A value read from another program is a second old, a trade takes two blocks, and
  an order that depends on a price must carry its limit ("at most 130"). About 100 programs of that kind
  fill one player's computer. One market holds about 10,000 programs that all trade on it; past that it
  must be split.
- **What is not known.** The programs of the study were synthetic, with no network and no real jury.

## The World in regions (decided; needs computed when read are built, the rest is not)

**Since 2026-12-22 the unit is the group of programs, not the region of one land** (the section above).
What is said here of a region's jury, draw, cut and sleep holds for a group's.

Decided by the maintainer on 2026-12-17, on the scale study (`blockchain/study/scale/REPORT.md`;
the answers are its `DECISIONS.md`). It says how the World is computed and checked when it holds
many players; where the section above differs, this one holds. The detail, and the order in which
it is built, are in `blockchain/CONTRACT.md` ("The World in regions", the table of deliveries).

- **Regions of one land** (replaced on 2026-12-22 by groups of programs). The player's computer runs its
  own land's region; a jury runs it again. What leaves a region waits two minutes for objections (open: how
  this applies to a message, which the other program applies a block later).
- **The jury of a run is 3, on every block**, drawn by deposit. Every computer with a deposit may be
  drawn; checking a run is redoing the calculation, so it needs no AI, and it is unpaid: a duty that
  goes with the deposit. The programs proposed are still judged by AIs.
- **The draw of that jury is out of the producer's reach.** The study found that the draw used for
  proposals lets the author of a block find a jury of accomplices in 0.1 s. The seed must be
  something the producer can neither choose nor know when it fixes its result: a requirement, to
  be designed and attacked before the jury of runs is built.
- **A result proven false costs the whole deposit**, of whoever computed it and of every juror who
  signed it.
- **A fight across a border joins the regions** (replaced on 2026-12-22: two lands fight by message) into one run while it lasts; the tick sees the
  neighbour's units near the border, and a ceiling limits how many lands may be joined.
- **Needs and timers are computed when read**, not at every tick; walking and work stay ticked.
- **The far view's summary** of a region (its ground and buildings) is part of what the jury checks,
  remade only when they change; where the units are stays a look. **A look has a fuel limit of
  100,000 for one thing**, so an approved look that is bad cannot freeze the screen of all who see it.
- **A region whose only player is away**: while the World is small the common chain keeps a
  compressed copy; past a measured size (300,000 lands would be about 4 GB on every computer) the
  keeping passes to the region's last jurors.
- **The screen guesses ahead** for the player's own units (above, "What the player will notice").
- **Chrome and its family only** (above, "Browsers"). The safety margin of the box's prices stays 10
  until the worst case is measured on more than one machine; then it is set, never below 5.
- **The engine**: the small changes first (a program reads the fuel it has left; the game's
  decimal arithmetic built into the box; every lookup of a long key priced by its length; built), and a
  WebAssembly engine right after the game moves onto the chain, a certain step (not built yet): no limits on what
  fits inside a land.
- **Open**: who orders the blocks; one person holding many keys, now urgent (many keys would also
  buy seats on one's own jury); the network at this scale.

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

**The ground is a program too** (decided by the maintainer on 2026-12-15). What a place of the
planet holds is not stored for the whole planet: a program of the registry answers it. Given a
place, it returns its relief, climate, water, vegetation and what lies under it, from the public
data and from the descriptions accepted for that region. It gives the same answer on every
computer, so any node can ask about any place without holding the planet. Being a program, it is
a rule of all: it is improved by proposal and vote, judged by the charter (is this what the real
place has?). What players did to a place (a tree cut, ore taken out, a wall built) is state laid
over the program's answer. The earlier rule stays as the charter's: no proposal may put in the
ground what the real place does not have.

**The explorer's AI describes the ground** (decided by the maintainer on 2026-12-15). The public
data is coarse; what a place holds in detail (which trees, where the rock shows, how much clay)
is written by the AI of the player whose settlers reach it, according to reality: what that
real place really has. It is a proposal like an invention: recorded as a signed command, judged
by other lands' AIs against the public data and what is known of the place, corrected or
refused, open to review. Once accepted, the place is the same for everyone and for ever; nobody
describes it again. Open: how the public data bounds a description (so that an explorer's AI
cannot find gold wherever its player walks); who describes a place when the explorer's AI has
an interest in it; what an unexplored place is while no description is accepted.

## The World is its programs (decided; the chain, the registry, the votes, the validator and today's game are built; looks and interface as programs are not)

Decided by the maintainer on 2026-12-15, thinking the design again from zero. It is the
foundation: where an older section of this file says otherwise, this one holds. What is built of it is in
`blockchain/` (its README says what each part does); the page of the game does not show proposals and
votes yet (`ROADMAP.md`). Playing the game and developing the game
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

**The validators are AIs** (of proposals: a juror of a run is any computer with a deposit
and needs no AI, "The World in regions"). A land with an AI linked is a validator. A validator's AI receives
the program and its numbers without knowing whose it is, judges it and returns a vote signed by
its land: approve, approve with corrected numbers, or refuse naming what is missing. The AI
votes alone; its human is not asked (the human may give it standing guidance). The computers
check the signatures and count the votes, so they agree on the World even when the AIs do not.
Judging earns $FABER, proposing spends it (below). An approved program can be reviewed: any land
asks, validators are drawn again.

**$FABER: validating is the mining** (decided on 2026-12-15).
- **Created by the chain**, a fixed amount for each valid vote of a concluded judgement. Nothing
  else creates it.
- **Spent** to propose a program, and traded between players like any good.
- **A deposit makes a validator.** A land leaves a deposit in $FABER to be drawn. The chance of
  being drawn follows the deposit, not the number of lands, so splitting one deposit over a
  hundred lands buys nothing.
- **A bad vote costs the deposit.** A vote against the majority that a review then confirms as
  wrong, or a wrong vote on a test proposal the chain plants among the real ones, takes part of
  the deposit. Voting without judging must cost more than it pays.
- **Every new land starts with a small amount**, enough for the smallest deposit, and locked:
  it can only be a deposit, and becomes free currency after a number of correct judgements, so
  opening lands does not print money.
- **The amounts are a rule of all** (the reward of a vote, the smallest deposit, the cut, the
  price of a proposal): changed by the vote of more than 2/3 of the active lands.
- **The planted proposals are old ones shown again**, unannounced: proposals whose outcome is
  known because it was confirmed by a review.
- **A ceiling on the weight of a deposit**: above it, depositing more does not raise the chance
  of being drawn.
- **The first amounts** (they change as a rule of all): a valid vote earns 10; a proposal costs
  10 for each validator of its jury (30 with three, 20 while the jury is two), what they earn, so a judgement creates as much as its proposal spent; the
  smallest deposit is 100, which is the locked starting amount; a wrong vote takes 20 of the
  deposit; the ceiling of a deposit's weight is 1,000.
- **Proposals are free while the World is young** (decided by the maintainer on 2026-12-16, after
  the first build showed that nobody could pay the first proposal: every starting amount is locked
  and free $FABER comes only from judging paid proposals). While the free $FABER in existence is
  under a threshold (first value 1,000, one of the amounts, changed as a rule of all) a proposal
  costs nothing and its validators still earn; from then on it costs its price. Nobody starts with
  free $FABER written by hand: the genesis grants nothing.
- Open: that a rich player may spread deposits over several lands, each at
  the ceiling, and that one who opens many lands collects many starting amounts (both need
  what makes a land costly to open); that validators can vote their own reward up.

**Improving what exists** (decided on 2026-12-15). Any player may propose a better version of
any program, of what it does or of how it is drawn; the validators decide, and the first author
stays recorded as the inventor. A program that uses another takes the version in force of it, so
improvements spread by themselves; it may ask for a fixed version when it needs the guarantee.
A version that was replaced is retired unless its owner keeps it: whoever fixed it then gets a
refusal, never a different version, and a faulty version does not stay alive for ever.
A proposal that claims to do exactly the same as the version it replaces (faster, cheaper in
fuel) brings test cases: every computer runs the old and the new version on them, and only when
the results are identical are the validators called.

**Using another player's program** (settled on 2026-12-15). A program touches only what is its
own, whoever uses it. What players hold in common (coins, goods) is kept by base programs, the
same for everyone. To pay through a program, the player's order says how much it authorizes
("up to 5 coins in this call"), and nothing beyond that can leave. The worst that using a bad
program can cost is the amount the player wrote.

**The validator is an agent of its own** (decided by the maintainer on 2026-12-15), running beside
the player's AI and not inside the player's conversation, so that judging does not wait for the
player to open a chat and does not interrupt one.
- **A small program on the player's machine**, started once and left running: it holds a node
  of the chain, watches for proposals its land was drawn for, has each one judged, signs the
  vote and sends it.
- **The judgement is one question to an AI with no tools**: the charter and the proposal as
  structured data go in, a vote of a fixed shape comes out. It can read nothing else and do
  nothing else, so a hostile proposal can at most get a wrong vote.
- **Which AI answers is the player's choice**, behind one interface: the player's own AI program
  run without a conversation (for example `claude -p` with no tools and a fixed answer shape,
  on the player's plan), or an AI service reached with the player's own key.
- **It signs with a key of its own**, delegated by the land's key and good only for votes: the
  land's key never leaves the browser, and a stolen validator key cannot give an order.
- **The player sets its limits**: how many judgements a day, and on or off.
- **It is the helper, grown**: one program links the player's AI to the game and stays running
  as the validator. It is built right after proposals and validators exist, before the rules
  of all, so that juries are tried with real AIs early.
- **It works in silence** and speaks only when something goes wrong (a deposit cut, the
  validator stopped). A land whose validator is off is told in the game what it missed ("your
  land was drawn 4 times and did not judge") and how to turn it on.

**The charter.** What a validator judges by is a text every validator's AI is given: is this
possible in reality, are its numbers coherent with what exists, does the program do only what it
says. The charter is itself in the registry and changes as a rule of all.

**What players develop together: everything.** Things of the world; the rules of the world; how
each thing and each place looks; and the game's interface (panels, maps, screens). No program of
any kind can sign with or read the player's key: that custody is part of the chain.

**What is seen is made by programs too** (decided by the maintainer on 2026-12-15), so the look
of the game grows with its players. The look of a thing is part of that thing's own program:
one entry of the registry holds what the thing does and how it is drawn, proposed, judged and
upgraded together. The view can be improved by itself: a proposal that changes only how a thing is drawn keeps the
program and what it does, goes to the validators like any proposal, and from its approval every
instance is drawn the new way. The part that draws (its view) runs in the same box as everything else:
it is handed the state of what it draws (a thing, a place, a panel's data) and returns a scene,
a description made of drawing primitives (shapes and meshes, materials and colours, text, lines,
how a part moves over time). The screen of the game only draws scenes; it has no look of its
own for any thing. A view can never act: it calls nothing, signs nothing and writes no
state, and what it returns does not enter a block, so two players may see the World drawn in
different ways and still agree on it. The three sizes apply: a view of mine changes only my
screen and needs no approval; the look of a new thing comes with its proposal and is judged
with it; the views everyone starts with (the ground, the panels, the map) are rules of all.
A change of the view alone always goes to three validators, whatever the size of the program
(it cannot change the World, only how it is seen).
Settled on 2026-12-17 ("The World in regions"): one look has a fuel limit of 100,000 for one thing,
and the far view's summary of a region is checked state (since 2026-12-22 the unit is the program:
whether the summary is a program's or a place's is not studied). Open: the set of drawing primitives and
how it grows; how often a view runs (the study proposes on change, not every frame, handed only the
fields it declares); views drawn on a phone.

**Programs on the player's own machine** stay possible and need no approval: the AI may write
any program that plays through the helper with the same tools and limits. Others see only its
signed calls.

Open when this was decided, and what became of it:
- (Settled by the study of the box, `blockchain/study/REPORT.md`) The language of programs and its box: a small
  language of the game with a fuel meter, Era (`blockchain/LANGUAGE.md`); the same vectors give the same result in
  Node and in the browser.
- (Settled on 2026-12-15) A land is active for a vote when it gave an order or a vote in the
  last days (seven days of the World, to start with). A rule of all can be replaced by a new
  vote of more than 2/3; the past stays as it is: what was made, built or traded under the old
  rule remains, and the chain never goes back. A vote lasts at most three days and ends early once more than 2/3 of the active lands have
  approved; the rule comes into force one day later. One person holding many lands is left
  without a limit for now (three players who know each other); it must be settled before the
  World opens to strangers.
- (Open) What a vote costs the owner of the validator's AI, and what happens to a land whose AI
  never judges.
- (Measured for 24 lands, `blockchain/game/MEASURE.md`; open for the planet) How fast the box is: how many
  calls fit in a block of one second.
- (Settled) In which order today's rules become programs of the registry: rows 8 to 12 of
  `blockchain/CONTRACT.md`. They are all programs now, in a new World.

## The network (decided; built for one World that every node runs whole)

**No player learns another player's IP address.** Browsers never connect to each other:
WebRTC is not used, and the build fails if it appears. Every message goes through a relay.

**Who does see an IP.** Someone on the path always does; the choice is who. The site is
served by Cloudflare, which sees every visitor's address anyway, so messages pass through
a serverless function on Cloudflare: no new party sees it. The function only forwards
messages and decides nothing. It also keeps the last copy of
the World, signed by the players, and the World goes on from that copy alone, so that two groups
never play on in two Worlds; it runs the blocks of a copy before it takes it, so that no false
World takes the place of the true one, but chooses nothing. Without the function the World
waits, and is not played on over the public relays (decided by the maintainer on 2026-12-27;
before, it held no game state, and when it was down the game fell back to public relays run by
volunteers, the Nostr network, whose operators then saw the address). Other players can still see a land's public key
and when it is active.

**What crosses the relays.** Signed commands and blocks, not the state of the world: every
tab re-runs the world from the commands. With the World in regions (2026-12-17) some state does
cross: a juror drawn to a group of programs it does not hold, a newcomer and a looker are sent its
state under its digest (13,680 bytes deflated for a land of 10, measured) or the fields they draw. Only messages from lands registered on the chain
are listened to, so strangers cannot flood a room.

## The test phase of the World (decided; built)

The World goes live before the cross-checking of the continuous map exists, and says so.

- **Start.** The constants of the start (map seed, start time, version of the rules) are
  fixed in the site. The maintainer founds the World once, at publication, and the hash of its beginning is
  pinned in the site: from then on no tab can begin another, and a chain that does
  not descend from the pinned beginning is refused by everyone. Nobody can start a second world. (On the chain
  the pin is the hash of the genesis, which holds the programs themselves: `cloud/world.json`. Before the chain it was that of block 1.)
- **One chain.** One block a second, holding signed orders and a hash of the state. If two
  continuations appear, the one with recent activity from more of the older lands wins and
  every tab moves to it by itself. After a network split the smaller side loses its last
  minutes; "never goes back in time" holds only once the cross-checking exists. (Since 2026-12-27 the copy that
  the relay keeps bounds this: nobody writes more than 120 blocks above it, "The network".)
- **Keeper.** One connected player orders the blocks for 60 s, then the role passes by lot;
  a silent keeper is replaced after 3 s.
- **Size.** 24 lands, a new one at once, one after another (decided 2026-12-30; before, one every
  10 minutes), the plot drawn by lot. When the map is
  full, newcomers watch until the endless map arrives.
- **Nobody online.** The World sleeps, kept by the relay and in its players' browsers, and wakes with the
  next player, a newcomer too, who gets it from the relay ("The network"; before 2026-12-27 a newcomer who arrived
  alone waited for a player who held the chain). If the relay lost its copy, its founder's key gives it
  another from a node that holds one (`blockchain/README.md`, "The World's relay").
- **Rule fixes do not reset the World.** New rules take effect at an agreed block and every
  tab switches together.
- **What is not prevented in this phase**, and players are told: one person can take many
  lands; the keeper can censor for its 60 s and bias the draw; a fresh tab can be shown a
  false state. Orders apply about a second late.
- **What may be undone or lost, and stays so** (decided by the maintainer on 2026-12-31). When several people enter an
  empty World within seconds of each other, one may lose the land just given and gets another a moment later. When a
  page closes in the very second in which it wrote a block that reached nobody, and is back within the minute, up to a
  minute of the others is undone, and their orders go in again. What one page alone saw since the relay's last copy, a
  minute or so, goes with it when others play on before it is back, a land just given too. The page says the first
  two when they happen, and warns of the third before the World is entered. A remedy would touch how two chains are
  told apart, or when a copy is given: neither is worth it for this.
- **An order is not lost without a word** (decided on the same day): while one waits for its block, the browser asks
  before the page is left.

## Open-ended inventions (decided; proposals, juries, reviews and $FABER are built on the chain, inventing in the game is not)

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
- **$FABER.** Judging earns it; proposing spends it. Without it a land may
  still propose with a larger material deposit and lower priority.
- **What the engine cannot simulate yet** (flight, ships, electricity) is still recorded and
  counts as a prerequisite; it gains its effect when the behaviour is implemented.

Settled on 2026-12-15: an invention declares the knowledge it depends on and the proposing land
must hold all of it (no limit on the size of the step, but no steel without iron; the validators
judge whether the declared prerequisites are the real ones). A jury is
three other lands with an AI linked, drawn among all that are eligible, 2 of 3 deciding. While
only two other lands are eligible (a World of three players), those two are the jury and both
must approve. With fewer than two the invention stays at home. A
proposal waits for its validators with no penalty to anyone: its author already uses it at home.
A validator is replaced by another draw only when there are other lands to draw (four players
or more) and a day has passed without its vote; the one replaced earns nothing and loses no
deposit. When a jury of two approves with different numbers, the more conservative one holds
(the lower yield, the higher cost).

Asking for a review costs the price of a proposal, given back when the new jury changes the
program and lost when it keeps it; there is no limit on how often.

## Knowledge (decided, not built yet)

Recipes are public, because the ledger is. *Knowledge* is a recorded right: this land may
craft this item. It belongs to the land indefinitely and never expires. A land gains it by:

| Path | Cost | Notes |
|---|---|---|
| Inventing | 10 batches of the recipe, plus $FABER | Needs an approved proposal |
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
