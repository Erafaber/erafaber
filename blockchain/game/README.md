# The game as programs: movement, combat, work and needs, by region

Delivery 7 of `blockchain/CONTRACT.md`: the rules of today's game written in Era, outside the game, with the game's own
behaviour as the reference, and the time of a block measured ([MEASURE.md](MEASURE.md)). The first part built movement
and combat (`sim/units.js`, `sim/nav.js`). The second part built the settlers' work and needs: gathering, hauling, the
needs and their care, crafting, the weapons a land gives, and the loot dropped at a death (`sim/units.js`,
`sim/needs.js`, `sim/world.js` craft). Row 9 of the contract (delivery chain-game-regions) put the game's state by
region: every land a region of its own, joined to its neighbours while their things meet ("Regions" below). Building
with free-form parts and the market are row 11. The game is not changed; `blockchain/src` imports nothing from it.

Row 9c cuts a land out again, as one program with a copy for each player: [A land as a program](#a-land-as-a-program), at the
end. All before it is about the programs of row 9, which stay as the reference.

| File | What it is |
|---|---|
| `game.era` | three programs, split at the lines `// ==== chain.region` and `// ==== chain.land` (`load.js programsOf`): a source holds at most 65,536 characters. **`chain.game`**: the rule of all that runs at every block (`main`: the groups of each tick, a call of `chain.region` each), the groups planned for a node that runs the regions apart (`entry plan`), whether an order fits the ceiling (`view fits`), the integer maths and the decimals for the tests (`view math`). **`chain.region`**: the tick of a group of regions (`entry tick`), a path as the tick plans it (`entry route`). **`chain.land`**: a land's order (`order`), its craft (`craft`), its weapons (`equip`), the World written in three steps (`setup`, `region`, `seal`), the most an item of a group's tick may count (`view most`). All of Era version 4 (the box's `path`, `fuel()`, the decimals `fcmp`, `fadd`, `fsub`). The functions two of them need are the same text in both. |
| `move.era` | the move order written as an event (`chain.move`): ordered, arriving, asked where it is; for the measurement |
| `numbers.json` | every number of the game the programs read. `numbers.mjs` generates it from `sim/rules.js` and `sim/config.js`, and from the private constants of `sim/units.js`, `sim/needs.js`, `sim/nav.js` and `sim/world.js`, each read from its source by a pattern that must match; and the chain's own (`ERA`, `FUEL`, `REGION`: the ceiling, the radii of the joining) |
| `load.js` | the programs run in the box exactly as the chain runs them (`GameWorld`: a node that runs the regions apart, or the rule's one run; the chain's state store and digest); the setup split into the regions' frames (`setupSteps`); the state read in world coordinates (`GameReader`), a region's digest and the World's; no game import |
| `chain-game.js` | the same on nodes of the chain: a genesis whose seeds are the three programs, the rule's version that runs at every block put in force by a vote of all |
| `situations.mjs`, `record.mjs` | the situations built in the real game, headless, and the tool that records them: the first part's six as fixtures in `blockchain/test/game/`, the second part's six recorded again when a test needs them, with their digests in `blockchain/test/game/work.json`. These two files import the game; nothing else here does |
| `record-regions.mjs` | the regions' references of `busy` and `start` (`blockchain/test/game/*-regions.json`), recorded once from the programs ("The reference") |
| `measure.mjs`, `measure-core.js`, `measure-worker.js`, `measure-fuel.mjs`, `measure-regions.mjs` | the measurement (`npm run chain:measure`, `--fuel`, `--quick`; `npm run chain:measure-regions`) in Node and Chromium; `measure-fuel.mjs` its parts that are fuel alone, on threads |

```bash
node blockchain/game/numbers.mjs            # numbers.json from the game (--check: fails unless it is what the game gives)
node blockchain/game/record.mjs             # the fixtures and digests of the situations (never rewritten; --check; --out DIR)
node blockchain/game/record-regions.mjs     # the regions' references of busy and start (never rewritten; --check)
npm run chain:measure                       # the tables of MEASURE.md (~8 min); --fuel: fuel alone, no times (~2 min); --quick: Node, a few ticks
npm run chain:measure-regions               # MEASURE.md "By region": Node and Chromium (~1.5 min); --quick
node --test blockchain/test/game.test.js    # the first part: numbers, maths, the six replays, three nodes, the walk grid, liveness
node --test blockchain/test/game-work.test.js blockchain/test/game-needs.test.js blockchain/test/game-long.test.js
                                            # the second part: numbers, doubles, six replays beside the game, isolation, liveness
node --test blockchain/test/game-regions.test.js   # by region: digests, the joining against one World, the ceiling
node --test blockchain/test/paths.test.js   # the box's path search against a plain one, its line of sight against BigInt
```

## The scale (integers only)

Era has integers only; the game computes on floats (`sim/dmath.js`). The programs keep:

| Quantity | Unit | Largest error against the game, measured |
|---|---|---|
| position, length, distance | 1/10,000 of a world unit, local to a region's frame (below); a group's run works in the frame of its smallest column and row, where every position of its regions is at least 0 | a unit's position at every snapshot of the six recorded situations of the first part: 0.0043 of a unit (stated bound 0.01); a distance is the floor of the exact square root, less than 1/10,000 below the game's `dhypot` |
| a unit's health, hunger, thirst and tiredness, the time of a harvest under way and of a meal | the game's own double, kept as [m, k] = m / 2^k with m from 2^52 below 2^53 (0 is [0, 0]): added, subtracted and compared in integers with the rounding of IEEE 754, by the box's decimals | none: equal, bit for bit, at every tick of the six replays of the second part (`game-lockstep.js`), and on 6,500 pairs of doubles against JavaScript's own (`game-work.test.js`) |
| a part's or a station's health | 1/1,000 of a point | equal (damage is whole thousandths) |
| time | ticks (0.1 s) | none: each duration of the game is the number of ticks its own float sequence takes (`numbers.mjs` countDown, countUp, countReach) |
| a walk's step with needs low | 1/10,000, the game's `speed x 0.7^n x dt` rounded | below 1/20,000 a step; exact but for three needs low (1,200.5 rounded to 1,200) |
| a shot's flight | sub-steps | none: the sub-steps it lives are counted from the game's float sequence, by weapon and target |
| cos and sin of a rotation | 1/100,000,000, from thousandths of a degree | below 3e-8, exact at multiples of 90 degrees |
| a path's cost | 1/1,000,000 of a cell (diagonal 1,414,214), f = 1000 g + 1001 h (the game's W = 1.001) | equal ordering, but exact ties: see "Where the programs cannot match" |
| the walk grid | cells of 0.5, 5 bits a cell (0 free, 1 solid, 2 + plot: that plot's gate), each region's frame its own | equal, cell for cell, at setup and after a wall falls, in every frame that holds the cell |
| goods (stocks, loads, nodes, loot) | whole items | equal at every tick of the replays |

## Regions

**A region** is a land and the ground around it: region r is plot r (0 to 24; 12, the crater, a region without owner).
Its ground is the land and half of each wild strip beside it (the World's edge strips whole). **Its frame** begins a
wild strip before its land: a point of region r is `world - (36 col, 36 row)` units, and the frame is 48 units a side
(the land and the whole strips around it). Positions stored are local to the frame of the region a thing belongs to: a
unit to its land's (wherever it walks), a node, a station, a part, a heap of loot to the region whose ground holds it,
a shot to its shooter's land. No planet-wide position is needed inside a run: a region's address (its column and row)
names its neighbours, and a group's run shifts each thing by its region's offset when it reads it and back when it
writes it. The bounds of `blockchain/study/scale/regions/1-coords.mjs` hold: a group's frame spans the test World at
most.

**Its keys** (`game/<r>/...`), one a thing: `f` its frame (owner, stockpile, water: its land's ponds and wells and the
ponds outside every land, the regions its destroyed things spill into, its largest sizes, the most an item of it may
count); `c` its progress (the last tick it ended; for a group inside a tick its part, next item and the places of its
units); `j` its summary (below); `k` its land's stock; `p` its land's parts with their solid index and the nodes near
them; `t/<id>` each station; `u/<id>` each unit of its land; `d/<id>` each node; `h/<n>` each shot; `l/<n>` each heap of
loot; `n/<k>` the 384 tiles of its frame's walk grid (24 cells of a row; an absent tile is free ground: 95 to 136 kept in the recorded worlds, by their walls and nodes);
`m` its sizes for the seal. The World's own keys: `game/num`, `game/tn` (the numbers a tick reads), `game/lim` (the
World's largest goods and loot), `game/cfg` {n, sh: a region's share, rule: the rule's share on one chain}, `game/w`
{t: the last tick every region ended, p: the next planned, gs: its groups}, `game/fl` (each region's floors), `game/ni`
(a node's region), `game/ready`.

**The walk grid a region's own.** A frame holds its own ground and a copy of the half strips its neighbours own, so
that every search whose start and goal are in the land has its window (24 cells around them) inside one frame. A
destroyed part or station changes cells within 1.3 units of its land: those cells are copied in the frames of the
neighbours listed in the land's `f.sl`, and a group of two or more regions also joins those, so every copy changes in
the same tick. A search whose window is held by a frame of the group runs on it; else on a grid of the window's rows
copied from the frames (a key a row under `game/<h>/x<n>/`, deleted when the run ends), paid from the path work
(`cpy` a row, `cpyT` a tile of it) and from `num.region.grid` of memory. A copy serves every later search of the run
whose cells it holds, until a cell of the group's grid changes. A copy the run cannot pay is not refused whole: the
search is cut to the frame of the group that holds the unit's place and its start and comes nearest its goal (its window
clipped to that frame, its goal the nearest cell of the frame, no straight line first), so the unit walks there, its
path not reached, and asks again when it ends. Where that happens the results differ from the one World's (guard-raid
gives them from a region's share of 800,000, MEASURE.md "By region"); it never stops a unit for good.

**A group's share** is `min(num.region.cap, k × game/cfg sh)` for a group of k regions, and the memory of its copies
`num.region.grid`, on a node and on one chain alike (`chain.game shareOf`, `load.js groupTick`): a group's tick is a
function of its regions' keys and these numbers, never of what ran before it in the block. On one chain the rule begins
a group only when its fuel left holds `res` and the group's whole share and its memory left the group's stated bound and
`grid` (the first group of a run whatever its memory); else the tick goes on at the next block. Setup refuses a rule's
share below `pm + 2 res + min(cap, 25 × sh)` (the largest group and the tick's planning).

**Digests.** A region's digest is SHA-256 of its pairs (key and canonical value) in order, from its keys alone
(`GameReader.regionDigest`, `digestOfPairs`); the World's is SHA-256 of the digest of its own keys and every region's,
in order (the tree is row 15). The chain's own state digest (`state-store.js`) is unchanged. A change inside one region
changes its digest and no other's (`game-regions.test.js`); a destroyed edge part also changes the copies of the frames
that hold its cells.

**The joining.** Each region's summary `j` lists the regions its things may read in the next tick: where each unit
stands (a step, its pick of loot and a cell around it), a guard's watch around its post, a retaliation's reach while it
lasts, the target land of a raid or an attack, a gathered node's region (and the regions within `num.repl` of an empty
wild node), the window of a search a unit waits for when its land's frame does not hold it, a shot's target land and
its flight; `h` its shots' part, `s` its spill list, `w` its waiting orders, `u` its units. The radii are
`num.region` (`numbers.mjs` regionNumbers, from the game's numbers). Before each tick the rule joins the regions by
these lists (union of what each needs, smallest region first), takes the waiting orders that fit, adds the spill links of
every group of two or more, and runs each group that has anything to tick (a group's first region first). Those of a
group are run as one: its units by number, its paths, its shots, as one World would run them. So the regions give the one
World's results, unit by unit (`game-regions.test.js`: the checker's probe raid sent as a plain move; busy and the
first 200 ticks of 24 lands gathering with the limit of paths lifted on both sides).

**The limit of 16 path searches a tick is a group's** (and its 40,000 cells), not the World's: the one named change of
behaviour. Where more than 16 units of the World ask for a path in one tick (busy, start, gather, long), the regions
serve each land's at once where the game serves 16 a tick; "The reference" says how they are compared.

**The ceiling**: `num.region.ceiling` (9, `numbers.mjs` REGION) regions in a group an order may join. An order whose
regions (its target's land, a guard's watch, the nodes around an empty wild node) would put its land's group above the
ceiling (and add to it) waits: `chain.land order` takes it (ending ok, `waits` counted), keeps it on the units (`wo`, its
regions `wn`) and lists it in the summary; the rule releases it at the start of the first tick where it fits, applied as
an order given just before that tick; a later order of the same units replaces it. While a group is inside a tick, an
order that needs a region outside it waits too. What an order does not join, the tick may: a search's window, a chase, a
retaliation, a shot join the regions they reach when they happen (busy joined up to 25 at once). The ceiling bounds what
orders start, not those.

## How an AI gives each order

Every call is a land's: on a chain, `{kind: "call", program: "chain.land", entry, input}` signed by the land's
participant. `caller()` must own the plot and every unit named, so a land acts only on itself; any other call is
refused (214). Points are local to the land's region's frame, in 1/10,000 of a unit: the land's corner is at (12, 12)
units of it, its stockpile at its centre unless moved (`load.js` and `chain-game.js` take world coordinates and shift
them).
- `order {plot, units: [id, ...], order}`, 1 to 100 units: `{type: "move", x, z}`, `{type: "guard", x, z}` (a
  ballista guards where it stands), `{type: "gather", nodeId}` (a node of the world: a tree, rock, bush, reeds, clay
  pit, sand patch, a vein; not water; the land's tools must reach the node's tier), `{type: "raid", plotId}` (another
  owned land), `{type: "attack", target: {kind: "unit" | "part" | "station", id, plotId?}}`, `{type: "home"}`,
  `{type: "idle"}`. A unit that cannot take it is skipped (a ballista moves never, a dog stays on its land, gathering
  and raiding need a unit that carries); none taking it is refused. An order breaks off a care under way, and needs
  above 0 then wait 25 s. It answers `{ordered, skipped, waits}`: an order that would pass the ceiling waits.
- `craft {plot, recipe, times}`: a recipe of `sim/rules.js` RECIPES, 1 to 1,000 times. It is made at once from the
  land's stock into its stock, as the game makes it. It needs the recipe's station on the land, the goods, and room in
  the storage when it makes more than it takes.
- `equip {plot, unit, weapon}`: `"bow"` or `"crossbow"` from the stock to a settler on its land, or `null` to put the
  weapon back (with room in the storage).

## How the tick is a rule

The rule (`chain.game main`) is called by the chain at the start of every block (signer and caller `chain`). For each
of `game/cfg` n ticks it plans the groups (above) and calls `chain.region:tick` for each group not done, with its
regions in the input (`g0`, `g1`, ...: the slots `chain.region`'s declared reach names, `load.js` REGION_REACH, so a
group's run reaches its regions' keys and the World's numbers, nothing else) and k shares of a region. A node that runs
the regions apart (`load.js GameWorld`, mode `regions`, the default) does the same with runs of its own: `chain.game
plan`, then one run of `chain.region:tick` a group, a tick at a time. Both give the same state (`game-regions.test.js`).
A group's tick goes: the waiting orders it takes, the paths of the queue (units by the tick and number they asked),
every unit by its number (its timers; its needs' decay, the damage of hunger or thirst at 0 and death; healing at home;
traps; a collapse; loot picked up; a need at 0 looked after even in a fight; defence, guard duty and retaliation; the
care of a low need; then its order), the shots, the loot that ages out; then each region's summary. The gather order
walks to the node, harvests at the interval its land's best tool gives, takes the nearest node of the kind when one
runs out (of the same ground, its own or the wild, and only within `num.repl`, 14 units, of that one; else it goes idle), waits by a bush that grows again, and hauls the load
home into the stock as far as the storage holds. A raid takes what the raider can carry of the other land's stock, the
most valuable first. A node that runs out grows again at the start of the tick the game gives it, read when it is next
looked at. Events (kills, things destroyed) carry their place in the World's order (the phase and the unit's or shot's
number), so the events of a tick read the same whatever the groups.

**Stubs of what is not in this part**, read but never changed. Building is row 11: parts and stations are fixed but
for their destruction (a crate destroyed lowers its land's storage; a destroyed well stays in its water list and is
skipped when a drink is planned); no planting or removing of nodes; no collapse of parts that rested on a destroyed one;
no moving of a stockpile. The market is row 11 too: no escrow, so a raid seizes none. Also left out: no recruit, no
dismissing, no wanderer, no truce, no notices or counts of kills, no angle (display only). Needs and timers are still
ticked (row 10).

## The fuel of a run

A rule that runs out of fuel changes nothing (`rules.js blockStart`), and the next block would start from the same
state: the world would stop for every land, for good. The tick reads `fuel()`: a group's run keeps apart what writing
its regions back may cost (`w.res`, its summaries and each unit's needs worked out included), and begins a piece only
when that and the piece's stated most are within the fuel left of its share (`fl(w)`), so it never begins a piece it
cannot pay. The stated bounds (`numbers.mjs` ERA and FUEL, in `game/num`) cover a path search and all the rest; since
the regions a unit, a node, a station, a shot, a heap is a key read and written with a key's access (`unit`, `rgN`,
`blkPart`, `shot`, `ltI` and their writes), a region of a group read and written (`grp`, `grpW`), what a unit needs next
(`nds`), a row of a copied search grid (`cpy`, and `cpyT` a tile of it).

- **An item at a time.** A unit's or a shot's tick begins only when the writing back and the most that item may cost
  are within the fuel left. That most (`itemMax`) is taken from the group's own lands' largest sizes (their parts,
  nodes, water, beds: `f.lm`, the most of each among the group's regions) and the World's goods and loot (`game/lim`);
  for a region alone it is worked out at seal (`f.im`), for a group asked of `chain.land:most`.
- **Paths take what the rest leaves**: at most `nav.pathPart` (80) of 100 of the group's share and what its last tick's
  work leaves, always `nav.pathMin` (20) of it.
- **The share is a region's.** `game/cfg` sh is a region's share of a run of a tick; a group of k regions is given k
  shares, at most `num.region.cap` (8,000,000; "Regions"). `seal` computes each region's floor (what one run of it may
  need at the most: reading and writing it back, every unit with a whole path, its shots, the loot, a tick begun, and one
  item) and refuses a share below the largest; on one chain (the rule's one run, `cfg.rule`) it refuses a rule's share
  below the largest group's share with the tick's planning and reserves (`pm + 2 res + min(cap, 25 sh)`). A group's
  floor is at most its regions' floors together; their sum for the whole World can pass `cap` (9,493,016 in the craft
  world on the tests' share: BACKLOG.md). The six worlds of the first part need 128,226 to 319,836 a region, the second
  part's 393,846 to 452,226, the gate world with its goods 561,926 (its walls).
- **On one chain** the rule calls a group only when the fuel left holds the group's whole share and what the call keeps
  back (`num.region.res`), and the memory left (`num.region.mem`, 14,000,000, a run's memory being its calls' together)
  the group's stated bound and its copies' `num.region.grid` (the first group of a run whatever its memory): a tick the
  rule cannot end goes on at the next block, the groups done kept in `game/w`. The share and the memory a group is given
  are fixed numbers, so that its tick is the same as on a node.

## The reference

`situations.mjs` builds the situations in the real game. The first part's six (`start`, `guard-raid`, `ballista`,
`gate`, `dying`, `busy`) are replayed from their fixtures by region (`game.test.js`); `busy` and `start` (72 units asking
for a path in one tick) against their regions' references (`record-regions.mjs`, exact to the unit of the scale), the
four others against the game's. They are set up without goods, as they were recorded: no stock and no node, needs full.
So there a raider coming home is still "walking" where the game's is "hauling". The second part's six are set up with
their goods and needs: `gather`, `craft`, `hunger`, `raid-work`, `ruin`, `long` (24 lands working for 3,000 ticks).

They are run in the game and in the programs side by side and compared at every tick (`blockchain/test/
game-lockstep.js`). Every land is compared in full: its units alive; each unit's position within 0.01, its state,
order, care, load, needs and health exactly, the unit that hit it last, its path and its goal; its stock and its nodes'
goods exactly; its storage and its stations; its deaths, by whom and of what. The wild nodes and the loot are compared
while no land has parted. A land parts from the comparison at its first difference only for one of the movement causes
below, checked by the test for the unit that differs. `craft`, `hunger`, `raid-work` and `ruin` are run by region and
part none; `gather` and `long` (72 settlers asking for a path at once) are run as one group (`num.region.one`: the
World's limit of paths, the game's) and part as before: `gather` 2 lands (24 at tick 6, 21 at 625), `long` 2 (17 at tick
402, 23 at 581). `game-regions.test.js` shows that by region, with the limit of paths lifted on both sides, `busy` and
the first 200 ticks of `gather` give the one group's results unit by unit, and the checker's probe raid (land 7's guards
2.5 units nearer its edge, land 2's raiders sent by a plain move) the one World's.

### Where the programs cannot match the game

- **A path of exactly equal cost.** The programs' path costs are integers, the game's are floats summed in an order. Of
  two routes of equal cost the game takes the one its rounding makes cheaper, and the box the one its heap gives
  first. Seen in `gather` (lands 24 and 21) and `long` (land 17).
- **An arrival decided within the position error** (positions within 0.01): seen in `long` (land 23).
- **The same, elsewhere than at a reach** (found on 2026-12-23 by 40 made-up Worlds of 24 lands, random buildings and orders, 800 ticks each, 960
  lands): the last step of a path (the program has arrived, the game has 0.001 or less to go, or the reverse: a tick between them); the edge of a
  land, where healing stops; and a cell of the walk grid whose centre is exactly on the edge of a grown shape, which integers call blocked and the
  game's floats free (81 of 8,847,360 cells, each such a tie). A walk between two points may also be a little more than 0.01 off, 0.014 at most.
  Row 9's programs do the same in the same places. Needs and goods never differed but after one of these causes.
- **The limit of searches a tick is a group's**, not the World's (above): where more than 16 units ask at once the
  regions serve them sooner than the game. The expansion budget of a tick (40,000 cells) is a group's too.
- A search expands at most 4,000 cells (the game: 40,000), and a run's path work is bounded by its share. On a share
  below what a situation's searches need, the units start later than the game's.
- On a share that cannot hold a whole tick, the tick goes on at the next run; on one chain, at the next block.
- A path keeps at most 16 waypoints, and a unit at the end of a path cut there asks again. A line of sight looks only
  inside the search window.
- A walk's step with three needs low is rounded to 1/10,000 (1,200.5 to 1,200).
- A settler getting up from a bed takes the nearest free point to where it lay down, looking at most as far as
  `fuel.leave` pays.
- The first part's six worlds have no goods (above). A part destroyed puts the walk grid again from its land's shapes
  and the nodes near them. Exact ties are broken by the game's heap steps on integers. A cell under the gates of two
  lands keeps one.
- Crafting has no queue and takes no time, as in the game.
- An order that would pass the ceiling waits; the game has no ceiling.

## On the chain

`game.test.js` runs the recorded battle (`guard-raid`, 403 blocks) on three nodes of a chain of version 4 whose genesis
seeds the three programs and names the game's fuel (`chain-game.js` GAME_FUEL: a block of 100,000,000, the rules
80,000,000, a share of 10,000,000; block 1 the setup, its 25 regions and the seal). Every block agrees on every node, an
order of another land's key is refused in its receipt (214), and the units alive at the end are the game's.
`game-work.test.js` runs a working day: `gather`'s 24 lands as one group, 10 ticks a block until 300 ticks. The nodes
agree on every block's digest, and every land that did not part holds the game's stock at the end. `chain-game.js`'s
first node also answers the keys of before (`game/u/<plot>`, `game/s/<plot>`, `game/cfg` t) for the verification
suite's probes written then; `reader()` is the way now. The fuel a tick needs, and what the chain's limits would have to
be, are in [MEASURE.md](MEASURE.md).

## A land as a program

Row 9c of `blockchain/CONTRACT.md` (delivery chain-lands): what happens inside one land, as a program with a copy for each player, on chain
version 7 and Era version 6. The programs of row 9 above stay as the reference until row 12 replaces the game's rules. The game does not use it yet.

| File | What it is |
|---|---|
| `land.era` | **`chain.land`**, one rule with a copy for each participant. `chain.land.<participant>` holds one land and writes only its own keys |
| `world.era` | **`chain.world`**, one rule without copies: the World's numbers, how each land begins, who holds which plot; written once and sealed |
| `lands.js` | the two in the box as the chain runs them (`Lands`), what lands hold in world coordinates (`LandsReader`), the World's setup as calls (`worldSteps`) |
| `measure-lands.mjs`, `lands-core.js`, `lands-worker.js`, `lands-measure-jobs.mjs` | the measurement ([MEASURE.md](MEASURE.md), "A land as a program") |

```bash
npm run chain:measure-lands                 # Node and Chromium, seconds; --quick: fuel alone, on threads
node --test blockchain/test/lands.test.js   # beside the game; ten ticks in one run; when an order is taken
node --test blockchain/test/lands-budget.test.js blockchain/test/lands-defence.test.js blockchain/test/lands-attacks.test.js blockchain/test/lands-chain.test.js
node blockchain/test/lands-record.mjs --check   # the recorded head of 24 participants' lands on a chain (never rewritten)
```

**Two programs.** The whole of a land's rules is 42,509 characters of the 65,536 a source may have, so nothing went to a third program and a turn
calls no other: it runs inside its own copy's budget, and no stranger can spend it. `chain.world` asks `chain.land:floor` (a pure reading) when a
land is made. Row 9's `chain.region` was 65,364 characters: joined regions, the setup and the plan of groups are gone.

### The keys of a land

Under `chain.land.<participant>/`. Places are in the land's frame (its 24 by 24 ground and 12 of wild on each side), in 1/10,000 of a unit.

| Key | What it holds |
|---|---|
| `land` | what never changes: `plot`, the side of its ground; `edge`, the wild before it; `side`, cells of the frame; `stockpile`; `water` (ponds and wells it may drink at); how many `nodes` and `stations` |
| `units` | a list of records, one a unit, by its number: place, health, needs, order, care, path, load, timers |
| `stock` | `goods` and `room` |
| `nodes` | by id: kind, place, `amount`, `max`, the tick it grows again (`regrow`), whether on its own ground (`own`) |
| `stations` | a list: type, box, health, how far it warms |
| `parts` | a list a part (`partBox` says which value is which): at most 600, 50,400 characters |
| `solid/<row>` | which solid parts stand in a row of the ground's squares (2 units wide, 12 a side): an integer for each, its number in `parts`, its first and its last square. A row with none has no key. 600 parts of the largest size, turned, are 3,522 characters a row |
| `grid/<row>` | the walk grid, a key a row of cells, four integers of 24 cells of 2 bits (free, blocked, the land's own gate), as the box's `path` reads it; a row with nothing in it has no key |
| `loot`, `shots` | heaps with the tick they are gone at; shots in the air. Only while there are some |
| `given` | orders not taken yet, by unit. Only while there are some |
| `turn` | the block of its last turn, its own count of ticks `t`, and how far a tick begun has gone |
| `spent` | what its orders, crafts and weapons used in a block, for the turn of the same block |

**Why one key for all units, not one a unit** (row 9 had a key a unit): every unit changes every tick, so a turn reads and writes them all anyway, and
each key costs its name, 76 characters and more, besides. A turn of 10 settlers writes 3 keys. Row 9d's readers need all the units of a land too: one read.
Nodes, stock, stations and parts are read when first needed and written only when changed; the grid never changes in this row.

**A node run out grows again when it is next looked at**, and the turn that looks stores it. So whoever reads `nodes` (row 9d) must take a node of `amount` 0
whose `regrow` is above 0 and not after the land's `t` as full: nobody of the land has looked at it since.

### The entries

- **`turn {}`**: the land's ticks, `chain.world`'s `ticks` (10) at the most, in one run. At most one turn a block. `{dead: [[tick, unit, cause]], hits, t,
  ticks}`; `why` when it did none. The first turn only takes the land's beginning; one with many walls
  (more than 100,000 fuel of them) takes them with one turn and the rest with the next (`begun` false, then true). `fuel` may say how much it may use; without it the land reckons.
- **`order {units, order}`**: idle, move, guard, gather, home. `{ordered, skipped, waits}`. **The units take it at the first tick begun by a turn of a later
  block**, whichever side of this block's turn it came; of two orders of one block to one unit, the last. (Were it taken at once, the same two orders of
  a block would mean two things by the order the author put them in.) `raid`, `attack`, a point outside the frame and a node of another's ground are
  refused with a reason that names row 9d.
- **`craft {recipe, times}`**, **`equip {unit, weapon}`**: at once, on the land as it stands between two ticks, as in the game.

Who may call is decided in one function, `may(who, what)`: the land's participant, for all of it. A program its participant wrote is another caller, and
is refused.

### A turn

1. It reads the numbers, `land` and `units`, and reckons what it may use and what its largest pieces may cost.
2. Until the ticks are done or a piece does not fit: orders given in earlier blocks (once a turn), the searches of paths asked in the tick before, in the
   order asked (at most 16 and 40,000 cells a tick, the game's limits, a land's own here), then every unit by its number: needs fall and hurt, health
   heals, loot is picked up, defence, care of needs, its order; then shots, old loot and the dead.
3. It writes what changed.

A land nobody wakes stands still and goes on from the tick it stopped at: `height()` only tells one block from another. Its ticks are its only time.

### What a turn may use

A program alone has 500,000 fuel a block. `fuel()` does not tell what of it is left, so a turn counts what it used since it began and keeps to
**365,000**: 10,000 aside, and 125,000 that strangers' refused orders may take before it. What its own orders and crafts used in the block (`spent`)
comes off that; when less than 240,000 would be left it drops the strangers' part and uses 240,000, or what there is.

A piece begins only when there is room for the most it may cost and for writing the land. `land.era` states those bounds; `lands-budget.test.js` measures
the worst cases found against them:

| Piece | Counted | Worst found (12 settlers) |
|---|---|---|
| reading the land | 20,000 | 14,918 (30 waters) |
| the orders kept, taken by all | 2,500 a unit | 5,986 in all |
| a path search | 155,000, of which the box may use 115,000 | 112,536 (a maze of 4,001 cells) |
| a tick of all units, shots and loot | a unit 5,000 and 160 a node or 230 a station, 130 a water, 100 a unit | 54,880 (37 beds, all tired) |
| writing the land | 3,500, 1,400 a unit, 110 a node | 11,690 |

What does not fit waits: the turn ends ok after the whole ticks it did, and the next goes on. A tick may stop between two of its searches, and goes on
from there, so **the states a land goes through are the same on any fuel**. A land always goes on with 240,000: `chain.world` makes no land whose
floor is above that (12 settlers, 49 nodes, 37 stations and 11 waters are about the largest; 100 nodes are refused).

### `chain.world` and how a land begins

`setup {num, t, ticks}` (whoever calls it first is the maker), `land {...}` once a plot, `build {...}` as often as a land's buildings need (`lands.js` `buildCalls`: at
most 60 parts a call, fewer of large ones, so that each fits in a program's 500,000 fuel; the worst measured is 287,601), `seal {}`. Its
keys: `num` (what a turn reads), `make` (recipes, stations, storage), `land/<plot>`, `parts/<plot>`, `solid/<plot>` (its rows in one key), `of/<participant>` the plot it holds, `by`, `sealed`.
After `seal` nobody writes it. A copy asks `of/<its own participant>` and copies `land/<plot>`, `parts/<plot>` and `solid/<plot>`; it does so only while it has no `turn` key, and nothing
deletes that key, so never twice. A participant without a land is answered so, and nothing is written.

**What row 12 must replace:** the writer. Here the test's setup writes `chain.world` from the game's generated map, and trusts itself: `land` believes the units,
goods and nodes it is given. On the World's chain nobody may be believed: the ground must come from a program that makes it from the World's seed, a claim
must give a plot to a participant who asks (a first beginning, fixed goods and settlers), and the World's count of ticks must have a meaning for a land claimed later.

### Beside the game

`lands.test.js` runs the 24 lands of `start`, `gather`, `craft`, `hunger` and `long` beside `sim/` with `game-lockstep.js`: every tick, positions within 0.01,
all else equal. Each land is a copy run alone. The limit of 16 searches a tick, which the game shares among all lands, is lifted there and each land's own
stays. A land that parts is dropped from its tick on, and the test checks the cause for the unit that differs:

| Situation | Lands that part | Cause |
|---|---|---|
| start, craft, hunger | none | |
| gather | 24 (tick 2), 21 (tick 622) | two paths of equal length: rounding picks the other |
| long | 17 (tick 402) | the same |
| long | 23 (tick 578), 14 (tick 1,075) | a unit within the position's rounding of a reach: it arrives a tick apart |

Row 9's programs part in 24, 21, 17 and 23 at the same places. Lands 15, 4 and 0 of `long` leave their ground (to drink in the wild strip), never their frame,
and do not part. `lands-defence.test.js` puts a unit of another land on a land's ground: bow, crossbow, dog and ballista act, shoot and strike as the game's do.

### What is left

- **Row 9d**: whatever is between two lands. `foes(w)` gives none: it is the one place where a land learns who stands on it; `hits`, in a turn's result, is
  what its units did to them. Not here: retaliation, traps (they hurt only units of others, which their own land computes), raids, attacks, damage to
  buildings, others' nodes, points and ponds beyond the frame, the ground of nobody.
- **Row 10**: needs and timers are still stepped every tick, most of what a turn uses.
- **Row 11**: nothing here changes `parts`, `stations`, the grid, `room`, or the number of nodes or units (but by deaths): building must check `floor` again.
- **Row 12**: claims, and the game on the chain.
