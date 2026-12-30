# The game as programs: movement, combat, work and needs, by region

Delivery 7 of `blockchain/CONTRACT.md`: the rules of today's game written in Era, outside the game, with the game's own
behaviour as the reference, and the time of a block measured ([MEASURE.md](MEASURE.md)). The first part built movement
and combat (`sim/units.js`, `sim/nav.js`). The second part built the settlers' work and needs: gathering, hauling, the
needs and their care, crafting, the weapons a land gives, and the loot dropped at a death (`sim/units.js`,
`sim/needs.js`, `sim/world.js` craft). Row 9 of the contract (delivery chain-game-regions) put the game's state by
region: every land a region of its own, joined to its neighbours while their things meet ("Regions" below). Building
with free-form parts is not in these programs: the lands have it (row 11a, "Building" below), and the market, blueprints and the moving of a stockpile too (row 11b, "The market"). The game is not changed; `blockchain/src` imports nothing from it.

Rows 9c to 11b cut a land out again, as one program with a copy for each player, and let lands fight, and gather on each other's ground, by message: [A land as a program](#a-land-as-a-program), at the
end. All before it is about the programs of row 9, which stay as the reference.

| File | What it is |
|---|---|
| `game.era` | three programs, split at the lines `// ==== chain.region` and `// ==== chain.land` (`load.js programsOf`): a source holds at most 65,536 characters. **`chain.game`**: the rule of all that runs at every block (`main`: the groups of each tick, a call of `chain.region` each), the groups planned for a node that runs the regions apart (`entry plan`), whether an order fits the ceiling (`view fits`), the integer maths and the decimals for the tests (`view math`). **`chain.region`**: the tick of a group of regions (`entry tick`), a path as the tick plans it (`entry route`). **`chain.land`**: a land's order (`order`), its craft (`craft`), its weapons (`equip`), the World written in three steps (`setup`, `region`, `seal`), the most an item of a group's tick may count (`view most`). All of Era version 4 (the box's `path`, `fuel()`, the decimals `fcmp`, `fadd`, `fsub`). The functions two of them need are the same text in both. |
| `move.era` | the move order written as an event (`chain.move`): ordered, arriving, asked where it is; for the measurement |
| `numbers.json` | every number of the game the programs read. `numbers.mjs` generates it from `rules.js`, and the chain's own (`ERA`, `FUEL`, `REGION`: the ceiling, the radii of the joining) |
| `rules.js` | the one home of the game's numbers and texts, as plain data: the tables of materials, parts, nodes, units, needs, stations and recipes, the bounds of the World, of trade, of claims and of absence, the notices, the names, the tools and their texts. A number is changed here and nowhere else; `numbers.mjs` then writes `numbers.json`, `lands-numbers.js` and `game-rules.js`. While `sim/` is there, `blockchain/test/rules-old.test.js` says that the two agree |
| `load.js` | the programs run in the box exactly as the chain runs them (`GameWorld`: a node that runs the regions apart, or the rule's one run; the chain's state store and digest); the setup split into the regions' frames (`setupSteps`); the state read in world coordinates (`GameReader`), a region's digest and the World's; no game import |
| `chain-game.js` | the same on nodes of the chain: a genesis whose seeds are the three programs, the rule's version that runs at every block put in force by a vote of all |
| `situations.mjs`, `record.mjs` | the situations, built in Worlds of the old game as it was recorded (`blockchain/test/tape.js`; `blockchain/README.md`, "The recordings"), and the tool that writes them down: the first part's six as fixtures in `blockchain/test/game/`, the second part's six recorded again when a test needs them, with their digests in `blockchain/test/game/work.json`. No file here imports `sim/` |
| `record-regions.mjs` | the regions' references of `busy` and `start` (`blockchain/test/game/*-regions.json`), recorded once from the programs ("The reference") |
| `measure.mjs`, `measure-core.js`, `measure-worker.js`, `measure-fuel.mjs`, `measure-regions.mjs` | the measurement (`npm run chain:measure`, `--fuel`, `--quick`; `npm run chain:measure-regions`) in Node and Chromium; `measure-fuel.mjs` its parts that are fuel alone, on threads |

```bash
node blockchain/game/numbers.mjs            # numbers.json from rules.js (--check: fails unless it is what rules.js gives)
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

**Stubs of what is not in this part**, read but never changed. These programs do not build (the lands do, row 11a): parts and stations are fixed but
for their destruction (a crate destroyed lowers its land's storage; a destroyed well stays in its water list and is
skipped when a drink is planned); no planting or removing of nodes; no collapse of parts that rested on a destroyed one;
no moving of a stockpile, no market and so no escrow that a raid could seize: the lands have them (rows 11a and 11b, below). Also left out: no recruit, no
dismissing, no wanderer, no truce, no notices or counts of kills, no angle (display only). Needs and timers are
ticked here; the lands compute them when read (row 10, "Needs and timers" below).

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

Rows 9c, 9d, 9d2, 9d3, 9e, 9e2, 10, 11a, 11b, 11c, 12a, 12b and 12c1 of `blockchain/CONTRACT.md` (deliveries chain-lands, chain-fights, chain-inbox, chain-mail-share, chain-grounds, chain-rivals, chain-needs, chain-building, chain-market, chain-fair, chain-claims, chain-absent and chain-terrain): a land as a program with a copy for each player, lands that
fight, raid and gather from each other's ground by message, building, trade, lands claimed by lot and given up, and a World that makes itself, on chain version 8 and Era version 6. The programs of row 9 above stay as the reference until row 12c6 replaces the game's
rules. The game does not use it yet.

| File | What it is |
|---|---|
| `land.era` | **`chain.land`**, one rule with a copy for each participant. `chain.land.<participant>` holds one land and writes only its own keys |
| `terrain.era` | **`chain.terrain`**, one rule without copies and without keys: the World's numbers and its ground, drawn from the World's seed ("A World makes itself"). A template: `world-genesis.js` puts the seed and the numbers in |
| `world-genesis.js` | the nine programs of a World as its genesis lists them, from their texts and a seed (`worldSeeds`, `terrainText`), and the whole genesis on chain version 9 (`worldGenesis`); for Node and a page |
| `world.era` | **`chain.world`**, one rule without copies: the World's numbers, the walk grid of the ground nobody held when it began; written once and sealed. And readings that answer what a land asks before it acts |
| `claims.era` | **`chain.claims`**, one rule without copies: who holds which plot, how each land begins, the names; claims and their lots ("A land is claimed", "Names") |
| `wild.era` | **`chain.wild`**, one rule without copies: the nodes (trees, rocks, bushes) of the plots nobody holds and of the wild nearest them ("The ground of nobody") |
| `build.era` | **`chain.build`**, one rule without copies and without keys: parts placed and removed, what falls, the dry run of every order to build ("Building"). It answers; the land writes |
| `works.era` | **`chain.works`**, the other half of building, of the same kind: stations, plants, nodes, units, the stockpile moved |
| `market.era` | **`chain.market`**, one rule without copies: the keeper of goods. It holds what is offered and decides who gets it ("The market") |
| `plans.era` | **`chain.plans`**, one rule with a copy for each participant: its blueprints ("Blueprints") |
| `notices.js` | what a player is told, read out of a land's keys; the names of units ("Notices") |
| `lands.js` | the nine in the box as the chain runs them, messages too (`Lands`; `begin()`: a World that makes itself), what lands hold in world coordinates (`LandsReader`), the setup of the tests as calls (`worldSteps`, `claimSteps`, `wildSteps`) |
| `lands-numbers.js` | the numbers only the lands need (the truce, all of building, the bounds of trade) and those of the wild (`WILD_NUMBERS`), made from `rules.js` by `numbers.mjs`. Apart from `numbers.json`, whose digest is in row 9's records |
| `measure-lands.mjs`, `lands-core.js`, `lands-worker.js`, `lands-measure-jobs.mjs`, `lands-war-cases.mjs` | the measurement ([MEASURE.md](MEASURE.md), "Lands at war" and "A land as a program") |

```bash
npm run chain:measure-lands                 # Node and Chromium, a minute; --quick: fuel alone, on threads
node --test blockchain/test/lands.test.js   # beside the game; ten ticks in one run; when an order is taken
node --test blockchain/test/lands-fights.test.js blockchain/test/lands-raids.test.js   # the seven situations with fights beside the game
node --test blockchain/test/lands-goods.test.js   # all goods of all lands, block by block, with messages refused, lost and late
node --test blockchain/test/lands-siege.test.js blockchain/test/lands-war.test.js      # attacks, in the box and on a chain
node --test blockchain/test/lands-grounds.test.js blockchain/test/lands-grounds-goods.test.js blockchain/test/lands-grounds-attacks.test.js   # gathering on another's ground and nobody's: beside the game, all goods, attacks
node --test blockchain/test/lands-grounds-chain.test.js blockchain/test/lands-grounds-budget.test.js   # the same on a chain; its fuel
node --test blockchain/test/lands-grounds-rivals.test.js blockchain/test/lands-rivals-*.test.js   # units of several lands at one node: beside the game, many a side, the draw, by name, a bush, attacks
node --test blockchain/test/lands-needs.test.js blockchain/test/lands-quiet.test.js blockchain/test/lands-track.test.js   # needs at any tick beside the game; the quiet turn beside one that ticks; the track beside every tick
node --test blockchain/test/lands-inbox.test.js                 # floods of programs that are no lands, copies without a land, allies
node --test blockchain/test/lands-budget.test.js blockchain/test/lands-defence.test.js blockchain/test/lands-attacks.test.js blockchain/test/lands-chain.test.js
node --test blockchain/test/lands-build.test.js blockchain/test/lands-build-orders.test.js blockchain/test/lands-build-chain.test.js   # building: beside the game, what falls, attacks; on a chain
node --test blockchain/test/lands-cut.test.js blockchain/test/lands-crowd.test.js blockchain/test/lands-pile.test.js   # building in two programs beside the one before (needs the commit 4843430); among the units of 23 lands; the stockpile moved
node --test blockchain/test/lands-market*.test.js blockchain/test/lands-plans.test.js   # the market beside the game's, its fuel, attacks, on a chain; blueprints saved and placed
node --test blockchain/test/lands-claims*.test.js blockchain/test/lands-names.test.js blockchain/test/lands-notices*.test.js   # lands claimed, beside the game, the hand-over, on a chain; names; notices
node --test blockchain/test/lands-absent*.test.js   # lands given up: beside the game, every race, random play, the next holder, attacks, on a chain; what the reader says of it
node --test blockchain/test/lands-page*.test.js blockchain/test/lands-beside*.test.js   # the page, the tools and the seat: beside the game, on a chain, random play, the words, the list
node blockchain/test/lands-page-measure.mjs # what a page and a seat cost (MEASURE.md); --quick
node --test blockchain/test/lands-terrain*.test.js  # a World that makes itself: beside the setup and the game, on a chain, attacks, random play
node blockchain/test/lands-record.mjs --check   # the two recorded heads of 24 participants' lands on a chain (when they may be recorded again: its top)
```

**One budget.** `land.era` is 65,012 characters of the 65,536 a source may have, `world.era` 60,723, `build.era` 55,326, `works.era` 38,399, `claims.era` 37,252, `market.era` 30,597, `plans.era` 14,219, `wild.era` 7,681, `terrain.era` 4,811 (some 17,700 with a World's numbers in it). What a land only decides went to `chain.world` as readings (`look`, `quiet`, `care`, `way`,
`order`, `letters`, `heard`, `grant`, `wildOf`, ...): they write nothing, see every land as the last block left it, and run inside the turn's own run and fuel, so no stranger can
spend anything of theirs. `chain.world` asks `chain.land:floor` and `bare` (pure readings too) when a land is made.

### How an AI reads and orders its land

Every key of every land may be read by anyone, on a node: `node.read('chain.land.<participant>/<key>')` gives the text of its value (null: none), JSON. What an entry **answers** is
not on the chain: a block records ending, reason, fuel and digest. So an AI reads the keys: `given` (the order was taken), `turn` (`t` moved), `units` and
`seen` (the unit does it), `dead` (who died, of what, by whom), `mail` (blows and asks not yet answered).

**Why an order was refused.** The receipt has only ending 5 and reason 214, and `node.view` cannot tell: it answers entries that only read, and these write (reason 113). The same call made in the box, on the pairs of a node's own snapshot,
gives the text (`lands-chain.test.js` does exactly this):

```js
import { Lands } from './blockchain/game/lands.js';
const text = async (name) => (await node.versions(name)).find((v) => v.state === 'in force').source;
const names = ['build', 'claims', 'land', 'market', 'plans', 'wild', 'works', 'world'];
const box = new Lands(Object.fromEntries(await Promise.all(names.map(async (n) => [n, await text('chain.' + n)]))));
box.state.apply(JSON.parse(node.snapshotText()).pairs);     // nothing goes back to the node
box.height = node.head.height + 1;
box.known();                                                 // the World's numbers and who holds which plot, from the same pairs
const r = box.call('chain.land.' + me, 'order', input, me); // r.ending 0: it would be taken; else r.text is the reason
```

**An order to build or to trade is asked first**: `chain.build:plan` and `chain.market:plan` are views, so `node.view` gives the reason in words ("Building", "The market"). For the others, without the box, the keys say it before the order is sent:

| Refused | Text | What to check first |
|---|---|---|
| any | a land obeys only its participant | the signer is the 64 characters of the land's name; not a program of its own |
| any but the first `turn` | your land has not begun: take a turn first | the key `turn` exists |
| `turn` | a land has one turn a block | one a block of the participant's |
| `order` | 1 to 100 units; not one of your units | each id is in `seen` |
| `order` | no unit could take this order | a ballista only stops, guards where it stands and attacks; a dog guards and moves on its own ground alone; who carries nothing neither gathers nor raids. When others in the order can, these are left out, not refused |
| `move`, `guard` | a point of the World | the place is in the World, seen from the land's frame |
| `gather` | no such node there: name the plot whose ground it is on, or in the wild the nearest, as plotId; water cannot be gathered; gathering it needs better tools; a plot is 0 to the World's last; that land is in truce | the id is in the `nodes` of the plot's keeper (below), `plotId` an integer; a tool of the kind's tier in its **own** `stock` (`chain.world/num`: `nt.<kind>.tl` is the tier it needs, the second value of `mat.<good>` the tier a tool has: 1 stone_tools, 2 iron_tools); for a node on the ground of a land in truce, that land's `pace`. The wild's are never refused so |
| `raid`, `attack` | you cannot raid or attack your own land or units; nobody holds that plot, or its land has not begun | `chain.claims/holders` at that plot; that land's `seen` exists |
| `raid`, `attack` | that land is in truce | its `pace`: `awake` less than 120 blocks ago. Its units abroad are refused as targets too, though they can be hurt (a unit already ordered at one, or near it, strikes) |
| `attack` | no such target on that land; a target is a unit, a part or a station | the id is in its `seen` or `stations`, or in `parts/<n>` with health above 0 |
| `craft` | no such recipe; times is 1 to the most a craft makes; the recipe needs a station the land does not have; not enough goods; not enough storage | `chain.world/make`; `stations`; `stock`: `goods`, and `room` for what is made beyond what is used |
| `equip` | no such weapon; only settlers use weapons; a settler changes weapons on its land; no such weapon in stock; not enough storage to put the weapon back | the unit's `kind` and place in `seen`; `stock` |
| `build` | part i: the shape, the material, a colour, each size, the turn, y is ...; it sticks out of the land; too tall for ...; **would stand on** station, node, unit or part ..., would cover the stockpile; not supported; too many parts | the plan says the same; i counts from 0 |
| `build` | not enough goods for ...: missing ... (it costs ...) | `missing` of the plan; `stock` |
| `build` | part ... does not stand at place ...; no such station, no such node on your land; not one of your units | the place and the id together, as `parts/<n>` has them now; a part with health 0 is gone |
| `build` | what rested on parts that are gone is still being settled; the ground of parts that are gone is still being cleared | the key `fall`; ask for the turn and order in the next block |
| `build`, `trade` | the orders of this block have used what they may of the land's fuel | order in the next block; in a fight there is less ("What an order may use") |
| `build` | this order has ... fuel, not the 240000 of an order alone on a land at peace, as ...: place fewer parts at once, or order again when that is over | the causes it names: ... fuel went to what the land did before in this block; others struck or asked this land in this block; units of other lands are on its ground or beside it; a unit of yours is off the land; the land has missed a block |
| `build` | so much stands there already ...; these parts stand on too much ground for one order; 1 to 40 parts | fewer parts at once: this order had the whole |
| `build` | the land has ... already; no free housing; the land needs water; keep ... units between | the most of each kind; a bed for each settler beyond the first ones; another well first |
| `build` | the units of ... lands are near and there is no fuel to look at them all | they stand round the very spot: one or two parts at once ("What an order may use") |
| `build` pile | the stockpile stands 1.5 to 22.5 units from the land's corner each way; would be blocked by part ..., would stand on station or node ... | the place |
| `build` pile | the land was raided or struck: its stockpile stays for ... ticks more; was moved ... ticks ago: wait ... more; stays while settlers of others are on the land or within 12 units of it | `hit` of `spent` and `moved` of `land` against `t` of `turn`; `seen` of the others |
| `trade` | an offer needs something in give or in want; a gift must be addressed; an offer to yourself; you have 20 open offers; there is no such plot; nobody holds the plot it is addressed to; give or want: there is no item ..., ... is 1 to 100000 | the order itself; `chain.claims/holders` |
| `trade` | not enough goods to offer that, to accept: missing ... | `stock` |
| `trade` | there is no such offer; it is addressed to another land; it is your own; only the seller, or whom it is addressed to, can cancel | `chain.market/offer/<name>` |
| `trade` | your storage would hold ... and has room for ... beside what you offer; the seller has no storage for what you would pay | `room` less goods, yours and the seller's |
| `trade` | blueprint ... is not in your collection; the same blueprint twice; at most 3 in one offer; you would store ... parts of blueprints; your collection is full; take the blueprints that you bought before | `chain.plans.<participant>/sizes`; `take` |
| `trade` | the keeper of the market has 4 requests of yours to answer first | order again in the next block |
| `save`, `forget`, `take` of `chain.plans` | the reasons of the game's save_blueprint; no blueprint that you bought waits for you | `chain.plans:look`; `chain.market/titles/<plot>` |

| Order: `order {units: [ids], order}` | What |
|---|---|
| `{type: 'idle'}`, `{type: 'home'}` | stop; go home and unload |
| `{type: 'move', x, z}`, `{type: 'guard', x, z}` | a point **anywhere in the World**, in the land's frame (world place = frame place + (plot % 5) * 360,000, floor(plot / 5) * 360,000) |
| `{type: 'gather', nodeId}` | a node of the land's own `nodes` |
| `{type: 'gather', nodeId, plotId}` | a node another keeps: `plotId` is the plot whose ground it is on or, in the wild, the nearest ("The ground of nobody"). Naming the land's own plot is the same as leaving it out |
| `{type: 'raid', plotId}` | to that land's stockpile, take what the unit can carry, and home |
| `{type: 'attack', target: {kind: 'unit' or 'part' or 'station', id, plotId}}` | until it is gone. A ballista attacks from where it stands; a dog never leaves its land |

Raids and attacks are refused against its own land, a plot nobody holds, a land in truce and a target that is not there, by what the last block shows. **Ask for the turn first
and put several units in one order**: an order costs 12,000 to 22,000 fuel (up to 105,000 to attack a part, whose id is looked for among 600), and what comes before the turn in a block is taken off it.
**How an AI finds nodes elsewhere.** `chain.claims/holders` is a list: the participant who holds each plot, "" nobody. A held plot's nodes are in `chain.land.<participant>/nodes` once that land has begun, another's in `chain.wild/<plot>/nodes`, by id: `kind`, `x` and `z` (in the frame of that plot), `amount`, `own` (on the plot's ground, or in the wild round it). Where the keeper has a key
`taken`, what it says of an id is newer: `[amount]`, or `[0, regrow, by]`, empty. What units have dug there and do not hold yet is not taken off either: it is in the `digs` of their lands. An empty node is full again from the keeper's tick `regrow` or, whatever comes first, from block `by`.

In row 9c a land of 10 that sent 16 orders a block one by one before its turn did 1 tick in 8 blocks; ten after it cost it nothing. Besides: `turn {}`, `craft {recipe, times}`, `equip {unit, weapon: a name or null}`.

### The keys of a land

Under `chain.land.<participant>/`. Places are in the land's frame (its 24 by 24 ground, from 120,000 to 360,000, and 12 of wild on each side), in 1/10,000 of a
unit; a unit abroad has places outside it. A decimal is [m, k]: m / 2^k, a double of the game.

| Key | What it holds |
|---|---|
| `land` | `plot`, the side of its ground; `edge`, the wild before it; `number`, its plot; `stockpile`, and `moved`, the tick at which that was last moved, if ever; `water` it may drink at; how many `nodes`, `stations`, places of `parts`. Only its own orders to build change it |
| `seen` | the half of each unit that others read and messages change: `id`, `kind`, `x`, `z`, `hp` (a decimal), `weapon` (0 none, 1 bow, 2 crossbow), `carry` ({goods: amount}), `foe` ({id, plot, until}: who hit it last, and the tick it is forgotten) |
| `units` | the other half: `n` (its number), `needs` (decimals: hunger, thirst, energy; 100 is full) **as they were at tick `at`**, `low` (how many were below 15 then), `due` (the first tick at which a need crosses a line that matters, whether or not the unit then does something), and the ticks at which `ready` (its next blow), `hold` and `wait` (its needs wait), `trap` and `again` end ("Needs and timers": ask `chain.world:needs` for all of these as they are now), `order`, `care` (what it does for a need), `state`, `path`, `goal`, `leg` (1: the path is a leg of a longer way), `pick` (the foe it goes for), `ask` (goods of a stock or a heap asked for and not answered, or what it dug waits to be asked for), `dug` (its claims, what it dug and does not hold yet, at nodes others keep or, among rivals, at its own land's: a list of [the plot, the node, how many, the block they were asked for in or 0], one a node, at most one of them not asked for), `loaded`, `stuck` (ticks without coming nearer), `work` (how far the next item is dug). A unit without its half in `seen` is dead |
| `stock` | `goods` and `room`: the storage, less what the land has with the keeper of the market ("The market") |
| `deal` | what it asked of that keeper: {asks: [[number, what, ...], ...], last: the last number given, sent: the block of its last message}; only of a land that has ever traded |
| `nodes` | by id: kind, place, `amount`, `max`, the tick it grows again (`regrow`) and the block (`by`) once emptied, whether on its own ground (`own`); `sown` on what the land planted: 1 a sapling, 2 grown |
| `taken` | what messages took of `nodes` since the land's last turn, by id: `[amount]` or, empty, `[0, regrow, by]`. The next turn puts it into `nodes`; only while there is some |
| `stations`, `traps`, `signs` | a list: type, box (c and s, cos and sin, are its turn), health, how far it warms; the spike traps alone, for who walks on them; the text of each sign, by id |
| `parts/<n>`, `solid/<row>`, `over/<row>` | its parts, five a key, each a list, its values from 0: [id, x, z, hx, hz, c, s, health, most, gate, solid]: its centre, the halves of its sides, cos and sin of its turn (100,000,000 is 1), its health (0: destroyed) and the most it had, whether it is a gate, whether it stops who walks and shoots; which solid parts stand in a row of squares; the cells of a row that more than one thing covers. **Only those that a blow or an order to build changed**: the others are in `chain.claims`, under `<kind>/<plot>/` |
| `form/<n>` | what else is needed to draw a part, count its cost and find what holds it, five a key, in the places of `parts/<n>`: [y, height, shape, material, turn, colour]: y and height in 1/10,000, the turn in thousandths of a degree, colour '' or '#ff8800'. **A key of its own**: who walks and shoots reads `parts`, a key of five for 560 fuel, and with these fields in it would pay 756 |
| `rest/<n>`, `tops/<n>` | what each part rests on, a hundred a key; the parts by the height of their top: only `chain.build` reads them ("Building") |
| `fall` | what is gone and not settled yet; absent or {} when all is |
| `made` | the last number given to a unit or node (`n`) and to a part or station (`i`): never given again |
| `grid/<row>` | the walk grid, a key a row of cells, four integers of 24 cells of 2 bits (free, blocked, the land's own gate); a row with nothing in it has no key |
| `loot`, `fell`, `shots` | heaps {goods, id, until, x, z}; those that fell by a message since its last turn, which joins them to `loot` (read both); shots in the air. Only while there are some |
| `out` | {units, heaps, dug}: the squares of the World (half a ground wide, z * 16 + x) where its units abroad are, where its heaps lie, and the plots whose keepers' nodes its units dig at (absent, none): what tells others whether to look at it |
| `digs` | {at: the block of the turn that wrote it, by: {node: [[unit, how many it dug and does not hold yet, the block they were asked for in (0: not yet), how many of them in that turn], ...]}, of: {plot: plot} of the keepers that have those nodes}: what this land claims of nodes, for the others that dig there. Of its own nodes only those where another land digs. Only while there is some |
| `given` | orders not taken yet, by unit |
| `mail` | by plot, what it has to say to that land (`e`) and what it said and has no answer to (`f`) |
| `due` | effects it heard and had no fuel left to apply, 24 at most, and up to 8 asks for what was dug, none older than 20 blocks: the next message or turn goes on with them, in order, those asks last |
| `owed/<plot>`, `got` | goods granted to units of that land, seized, picked up or dug: [height of the block, unit, goods, x, z] and, of what was dug, the node; by plot, the last height whose goods this land took (25: of what its raiders took at the market; `m`: of what the market gave it). **A record at or below the `got` of the land it is for is already taken**: the giver drops it only when it next grants that land something |
| `dead` | its last 8 deaths: [tick, unit, "hunger" or "thirst" or "", the unit that killed it ("" a trap), its plot] |
| `track` | {at: the block, by: {unit: [[tick of the block, dx, dz], ...]}, was}: where in that block each unit's walk changed ("The track"). One of an earlier block than `turn`'s says nothing of this one |
| `turn`, `pace` | the block of its last turn, its count of ticks `t`, how far a tick begun has gone (`middle`, `after`: the units up to that number have done tick `t` + 1), its cells of search, `rest` (what the next turn needs to know to be a quiet one; [] when it cannot be), `grow` and `lone` (the tick a sapling next grows, the tick since which no settler is there), `fall` (something is to be settled); the block of its **participant's** last turn (`awake`), the ticks done in this block |
| `spent` | what other runs of the block used: `fuel`, and of it `mail`; and `hit`, the tick of the last blow on anything of its ground, or raid (0: none yet) |

### The entries

- **`turn {}`**: the land's ticks, `chain.world`'s `ticks` (10) at the most, in one run. `{dead, hits, t, ticks}`; `why` when it did none. The first turn only
  takes the land's beginning. `fuel` may say how much it may use; without it the land reckons.
- **`order`**: above. `{ordered, skipped, waits}`. **The units take it at the first tick begun by a turn of a later block**, whichever side of this
  block's turn it came; of two orders of one block to one unit, the last.
- **`craft`**, **`equip`**: at once, on the land as it stands between two ticks, as in the game. So when an enemy asks for the turn in the same block, the block's author
  chooses which comes first: the weapon counts from this block's ticks or from the owner's own.
- **`build`**: at once, too ("Building"). Several in a block are decided one after another, each on what those before left. **Sign the turn first**: what is over is refused, not taken from it.
- **`trade`**: offer, accept or cancel ("The market").
- **`hits`**: the inbox: blows, and what is asked for. Nobody can call it; only a message runs it, the chain lets in those of copies of `chain.land` ("What a turn may use"), of which only one with a land does anything, and of `chain.claims`, which says that this land is given up.

Who may call is decided in one function, `only(what)`: the land's participant, for all of it, and an enemy for its turn (below). A program its participant wrote is
another caller, and is refused.

### A turn

1. It reads the numbers and its units, reckons what it may use, and looks for others (below).
2. What it heard and could not apply (`due`). What became of the messages it sent; the goods granted to its units are taken; what waits is said.
3. Until the ticks are done or a piece does not fit: orders given in earlier blocks (once a turn), the searches of paths asked in the tick before, then every unit by its number: needs at zero
   hurt, health heals, another land's trap hurts, loot is picked up, blows, care of needs, its order; then shots, old loot and the dead. A unit that rests is passed over until something of it is due, while no heap, its land's or another's, is in sight.
4. It says what its units did, in a message to each land, and writes what changed. A turn with little fuel to spare says what it has to say in one block and acts in the next.

A land nobody wakes stands still in what it does itself; what others do to it goes on by message. Its ticks are its only time.

### Needs and timers

Row 10. Nothing is counted down any more. A unit's `needs` are what they were at tick `at` of its land, and they are written again only when what they fall by changes or when they are looked at: it begins or ends a state that is work, eats, drinks, lies down, rises, collapses. A wait is the tick at which it ends.

**What they are now: `chain.world:needs`**, a view: it changes nothing, needs no order and no price, and anyone may ask it of a node of their own.

```js
const r = await node.view('chain.world', 'needs', JSON.stringify({ plot }));   // plot 0 to 24; {plot, t} for a later tick of that land
JSON.parse(r.result);
// {t: 1240, units: {u875: {needs: [[m, k], [m, k], [m, k]], due: 1507, hold: 0, wait: [0, 0, 0], ready: 0, again: 0, trap: 0}, ...}}; a need is m / 2^k
```

`t` is the land's own tick unless one is asked for (one that is past is refused). `needs` are hunger, thirst and energy at that tick, if nothing befalls the unit before it: up to `due` nothing of its needs does, past it they are only what they would be. `due` 0: at its next tick. The others are the ticks left of each wait: `hold`, for which its needs wait for an order (250 ticks); `wait`, for each need, before it is looked after again;
`ready`, to its next blow; `again`, to another search of a path; `trap`, to the next hurt of another land's trap. {} for a plot nobody holds or whose land has not begun. 12 units cost 11,500 fuel at the land's tick when their needs were written at it, 13,300 some ticks later, and at most 31,700 at any later tick while they are awake, 38,300 asleep. A unit killed by a message since its land's turn is not among them, though it still stands in `units`. After a turn that ended within a tick (`turn.middle`), those whose `n` is at most `turn.after` are shown at tick `t` + 1, which they have done, the others at `t`. `lands.js` has the same for tests (`LandsReader.needs`, `readUnit`).

**From the keys alone**: a need falls by `chain.world/num` `need.dec[need][0]` a tick, or `[1]` while `state` is one of `need.work` (harvesting, hauling, fighting), from tick `at`; the energy of one that sleeps (`care.on` and `care.kind` `sleep` or `collapse`) rises by `need.bed` in a bed (`care.bed`) and `need.gnd` on the ground, to `need.full`; none falls below zero. Multiplying is right to about ten decimals. To the last bit it is one subtraction after another: doubles round at each. In `care`, `time` is the tick it began (later by the ticks it fought since) and `doing` the tick it began to eat, drink or sleep (`on`; when it was called away from it, how many ticks it had been at it).

**The jump** (`glide`, in `land.era` and `world.era` the same text; `later` in `lands.js`). Between two powers of two all doubles are as far apart, so but for the first step there each step takes the same whole number off m: the text makes two steps one by one and all others up to the next power of two in one multiplication. At most some 60 fuel a power of two. Two rates one after the other are two jumps, in their order. `lands-needs.test.js` compares it with the game's own steps one by one, in 390,000 cases: every pair of the eight rates, 0 to 20,000 ticks, ties, powers of two and their neighbours, zero.

**When a need is due** (`foresee`): the first tick at which one crosses a line that matters to it (low, `chain.world/num` `need.low`: below it the unit walks and works slower, and starts nothing because of it; seek, where a unit sets out to eat, drink or sleep: `chain.world/care` `seek` at home and `ab` abroad, each a list of three decimals, hunger, thirst, energy; zero; the line at which a sleeper wakes) or a wait that holds it back ends, and the next tick for one at zero. It is reckoned in whole numbers, a tick or a few too early rather than late, kept with the unit, and found again when its rate, its place at home or abroad, an order or its care changes. Before it a tick does nothing for needs. Kept rather than found at each turn: finding it needs the needs at that tick, a jump each.

**What still counts**, because it moves only while something happens: `stuck`, `leg`, `work`, `care.blocked` and `care.bite`. **What became a tick**: `ready`, `again`, `trap`, `hold`, the three of `wait`, `care.time`, and `care.doing` while it goes on.

### A quiet turn

A land whose last turn left every unit at rest (idle, a guard at its post on its own ground, asleep or drinking; healthy; no path, foe, ask or load on its way), with nothing in the air, in the mail or due, says so in `turn.rest`: [the first tick at which a need is due, the ticks a turn has, the blocks to the truce, its plot, the posts guarded]. The next turn is then **quiet** (`chain.world:quiet`) when its participant asks for it and none of this came between: an order, a message, a foe in sight or a heap within reach of its ground, a need due within these ticks, the truce of one that stayed away. It moves the clock by its ten ticks, notes that its participant was there, and writes `turn` and `pace` alone. **A turn asked with a `fuel` under 60,000 is never quiet**: leave `fuel` out for a land at rest (12 settlers with 59,999: no tick, 17,000 fuel).
It looks for others as often as any turn does, at the same blocks, so an enemy who comes is seen at the same tick. If it cannot be quiet it goes on as any turn, with what it saw. A node that grew again is filled by the next turn that is not quiet, or by a message, as before; its keys say when.

**What it costs**, 12 settlers: 3,093 fuel, and 9,000 in the one block of four in which it looks round (11,500 with 23 lands of twelve about; guards at the edge, 20,410). Before: 75,057. `lands-quiet.test.js` runs one beside a land that ticks, for 4,000 ticks and woken by each cause.

### The track

Row 10. A turn is ten ticks, and `seen` shows only where a unit stands at the end. `track` says where between the two its walk changed: for a unit that bent its way, began, stopped or was put elsewhere, a list of [tick of the block, dx, dz], from where it stood **at the block's start**. So with the keys of a land before a block and after it, every unit can be drawn at each tick: straight from its place at the start to the first of the list, to the next, and to its place at the end, at even pace. Where `turn.middle` is true, before the block or after it, a unit whose `n` is at most `after` stands there at tick `t` + 1, not `t`: its first point, or its last, is at that tick.

| What is seen | What it means |
|---|---|
| no entry for a unit | it stood still or walked straight, at one pace, through the whole block |
| a unit gone from `seen` | it died: the tick is in `dead`, and its last entry is where; without one it died where it stood at the start, of a blow |
| a tick longer than a unit's step (`chain.world/num` `units.<kind>.step`: 3,500 for a settler, 5,000 for a dog) | no walk: it lay down in a bed, or got up |
| `track.at` is not the block of `turn` | nothing changed direction in this block |
| no `by` | no fuel was left to write it: who bent is not known (the ticks were done all the same) |
| `was` | the track of the turn an enemy asked for in the same block, which came first. Its entries are from the block's start; those of `by` count their ticks from there too, but dx and dz from the last entry in `was` |

`drawn` in `lands.js` does it all. It is right to 0.0002 of a unit beside the rule's own places at every tick, and to 0.0026 beside the game's where the lands equal it (`lands-track.test.js`; the bound is 0.0045: the scale's rounding of a place and of a step). No rule reads it.

**Why a key of its own** and not the unit's record in `seen`: both cost about the same to write (0 to 1 % of a turn: up to 870 fuel in the median, 1,540 in the worst), but others read `seen` and pay for its length in every fight, and a track that found no fuel could not say so there. It is short: 0 to 185 characters a block in the median, 351 the longest found for 12 settlers.

### Lands that meet

**Each land computes its own units, wherever they stand**, and sees what is another's as the last block left it: units, walls, gates, stations, heaps.
So a blow lands a block after it was struck (up to ten ticks), a unit is chased to where it was a block ago, and two units may kill each other.

**Whom a land sees** (`chain.world:look`). Each land says in `out`, one small key, in which squares its units abroad are. A turn reads that key of each of the 23 others, and the units only of
lands that stand on its ground, or near the posts it guards abroad (nobody else looks for a foe there: who attacks, or strikes back, finds it by name). **The bound**: 4 lands' units, 24 units in sight, 24 heaps and 60 squares a block. Past it the lands are taken from two further on
each block, so every land that has come is seen within thirteen blocks (tested with 23 at once): who comes with many hides nobody for longer, and cannot choose who is seen. When nobody is within two squares of its
ground and no heap lies about, a land looks again four blocks later: nobody walks that far in four blocks. One with a unit abroad, but for a drink, looks every block.

**How a unit finds its way** (`chain.world:way`). A search runs over one frame, 96 by 96 cells, on the walk grid of the land whose ground is nearest (`chain.world` keeps the grids of plots
nobody holds); frames overlap in the 24 of wild between two grounds. A way that leaves its frame is made in legs, each to a point just past the middle of that strip on the straight line to the goal; there the unit asks again. A
leg costs 2,182 fuel to choose and then what any search does (115,000 of the box at most); joining two lands' grids instead would cost 44,699 before the search. **What differs from the game**: it searches the whole World at once, so a way of several legs may be longer than its path, where walls stand near a border.
Another's gate is a wall. **A land's searches have a budget of its own ticks**: 400 cells more each tick, 12,000 kept, and a search only while some are left. So
dear searches delay paths, never needs, blows or the clock.

**Blows.** What a turn did to another land goes in one message to it; two lands a turn are written to, taken in turn, with 12 effects a message (equal blows of one block count as one), and at most 4 messages wait unanswered for a land. Each effect says
who, whom, with what, how often and in which block, and the receiver drops it alone when its target is gone, dead, or at home in a truce. It is hurt, dies and drops what it carried in that very message.
Of what waits, 24 effects a land are kept; a blow beyond them is lost.

**What a land hears and cannot do at once** waits in its own `due`, 24 effects at most, and the next message goes on with it in order. Each piece states the most it may cost, and the first that waits finds room in every message, whatever the land
holds (tested with the largest land and the largest things), so messages alone bring it to the end: nothing makes a land that stands still immune. **What comes while 24 wait is dropped, and nobody counts it or tells its sender**, for whom the message was applied: a blow dropped so is
not said again, and an attacker, who strikes again as long as the target stands, loses time and nothing else. It takes more large things broken than the messages clear, some 30 messages for the largest solid part.

| The message | What becomes of the blow |
|---|---|
| applied | once: the chain applies a message once, and the sender never says it again |
| refused (no place left in the inbox: five a block) or lost (its run ended badly) | its sender learns it by `sent(n)` in its next turn and says it again, for 10 blocks after it was struck; goods asked for, 20 |
| late | it waits in order; applied late, on the state it meets then |

**Goods, one way for all.** The raider's land asks (what it seizes, from the stock; what it picks up, from a heap that lies with another land). The giving land takes the goods out of its own and writes in `owed/<plot>` for whom and in which
block; from then on they are the other's. The taker's turn, which sees all a block granted at once, takes every record above the last height in its own `got`, once; the giver drops what is taken when it next grants that land something. So goods are in one land's keys at every
moment, and no message lost, late or refused makes or loses any. A raider walks home at once and the goods come to its hands on the way. If it has less room by then, the rest is a heap at its feet; if it is dead, a heap where the goods were.
Sent elsewhere, it still gets them. If either land stands still, the record waits. 8 records a pair of lands at most, 12 for what was dug: then nothing more is granted. A land with more than 15 heaps answers for them in its next turn, its own or an enemy's, and not by the message: looking through them costs more than one brings. What a dead unit drops is a heap of **its own land's** (`loot`), wherever it lies, and any land's units may pick from it.

**Buildings.** A part or a station hit loses health in its key of five; destroyed, it leaves the walk grid row by row (1,000s and 1s in `over` say what else covers a cell), stops no shot, warms and
stores nothing, and who slept or drank there gets up. A crate gone takes its room, not the goods. A large thing takes several messages or the land's turn to clear (`due`); an attacker beside it
sends empty messages until it is done. What rested on it falls, too ("Building").

**The turn an enemy may ask for.** Only a participant whose land's units stand on this ground, or on whose ground this land's units stand, by what the last block shows; once a block, whoever asks; `fuel` is not listened
to: 105,000, what the strangers' quarter of the budget (125,000) can hold. **The owner's own turn of the same block still comes**, with its whole budget, and does the ticks that are left of the ten: tested, block by block, it ends with the same ticks and state
as its turn alone, or with more ticks. What it does: a land of 3 settlers gets 1 to 10 ticks, one of 10 or 12 usually none, only what it heard and could not apply. It is a help and nothing rests on it. Time that passes in it makes the land's settlers hungry as any tick does.
If strangers' refused orders took the quarter first, the enemy has no turn.

**The truce.** After **120 blocks** without a turn asked by its own participant (the game's 60 s to be offline and 60 s more), nothing on the land's own ground can be hurt, seized or ordered against, nobody but its participant may ask for its turn, and
nobody sees its units there. Its units abroad can be hurt, and its heaps abroad picked from. It ends with its participant's next turn, when its units abroad go home, and those at home that had an order too: give the orders again. A turn an enemy asked for does not count. **Who can be fooled**: only the attacker. A blow or a seizure on its way
when the truce begins does nothing, and its raider goes home with empty hands; what was granted before stays granted.

**What an owner gains by standing still**: nothing for its units and goods, which blows reach by message alone. Nor can programs that are no lands take a place in its inbox, its own or those of any number of keys, nor delay the blows by filling the block's fuel for messages; nor its owner, by filling the blocks with orders; only orders of many keys can (all below). Its inbox names
copies of `chain.land` alone, and the chain refuses the rest (382) before it gives places. Measured on a chain, one land of 3 attacking a settler: it dies in block 1 with no flood and with 20, 80, 200 and 300 other owners' programs sending a value a block, long ones too (row 9d, whose inbox
took anyone's: with 300 it was not hurt once in 118 blocks). Everybody has a copy of `chain.land`, for nothing: what keeps those copies out is the text, which sends in one place, inside a turn, and a copy without a land has no turn (`lands-inbox.test.js` calls every entry of one).
**What programs can still do**: nothing to a fight by way of messages. A block has 4,000,000 fuel for messages, and half of it goes first to the rules of all and their copies (row 9d3), of which the lands' messages take little: at most 100,000 in a block of the recorded
war of 24 lands. A program kept busy with messages that use 240,000 each takes from the other half, and from what the lands leave. Measured, a land of 3 attacked by one of 3: with 96, 192, 600 and 1,200 such programs of one owner, and with 300 and 600 of as many owners, the attacked land
hears in the same blocks as with none, and holds the same, key by key (`lands-inbox.test.js`: 96 and 192). Nor does another rule of all, dear and open to anyone, hold them back, whatever the number of its copies: inside the rules' half the next turn is of the rule that has had the least. Without those turns, 200 busy copies of one
let the land hear in blocks 5, 17 and 30. Before row 9d3 600 programs of one owner let it hear every 37 blocks, and its first settler died in block 34, not in block 1.
**Orders**: a land's turn is an order of its participant, and a block holds 16,000,000 fuel of orders. When it cannot hold all that wait, its author takes the first of every participant before the second of any (row 9d4), so the orders one owner has waiting, however many, hold no turn back. Measured, 192 programs of one owner told by 30 orders a block to write to themselves,
40 orders of 480,000 a block of one key, 60 of four keys, and an owner that sends a full block every other time: both lands are the same, key by key (`lands-inbox.test.js`, `order-turns.test.js`). Before row 9d4 the first of them put a kill of block 4 in block 7. In such a block a land's second order waits for the second round: sign the turn first when it must not wait.
**What is left**: many keys, each with a first order of its own (`blockchain/CONTRACT.md`, Open, "Delivery 6"): 200 that send 50 orders of 480,000 a block between them put the death of the second settler two blocks later; 96 keys, each telling one program to write to itself, 30 such orders a block, one block of a fight without a turn of the lands and a death one block later; and eight keys fill a block with orders of the longest text. And among the players' own programs an owner with many takes many turns: a program of a player's that takes messages hears once in 12 or 13 blocks beside 200 busy programs of another owner.
**What its allies can do**: lands are heard, so other lands can strike its walls with bare hands to fill the five places. The chain gives each owner one place before any has two: up to four allies take none that an attacker's message needs, and a kill comes in the same block. With more it waits for
its turn in the draw. Measured, lands of 12, one of them killing a settler in block 8: with 8 allies in blocks 8 to 13; with all 22 other lands in 8 to 22, 14 in the mean of 18 fights. It costs the besieged its walls, and no key but a land's own counts.

### The ground of nobody, and another's (row 9e)

**One keeper a node**, who alone writes it. A land keeps the nodes of its own ground and of the wild nearest it, as they are in its `nodes`; those of the plots nobody holds or whose land has not begun, the crater among them, and of the wild nearest those are kept by **`chain.wild`**, a rule without copies. It is written once, by itself ("A World makes itself") or in the tests' Worlds by the maker of `chain.world`, and sealed;
after that only messages of `chain.land.*` change it. It has no turn: an order can call nothing of it that writes, so strangers' orders, however many, take nothing it needs (its messages are applied before any order of the block). Under `chain.wild/<plot>/`: `nodes` (as they began), `taken` (those that changed), `owed/<plot of the taker>`.

**The work.** The unit walks to the node wherever it is and works there in its own land's ticks, at the game's pace, with its own land's tools and its own needs, by the amount the keeper's last block shows less what units dug there and do not have yet, its own land's and others'. It carries that in `dug`, not in its hands. When it stops working there (its load is full, the node it sees has no more,
it is sent elsewhere, it turns to a need) it asks the keeper **once** for what it dug there and **goes on at once**, as in the game: home, to the next node of the kind near it, of any keeper, or it waits by a food node, also when others have dug all it has. Only the draw among rivals (below) holds it at the node, for one block. The keeper takes what is asked from the node, or what is left, and writes it in `owed`, as it does with goods seized; the taker's turn, two blocks after the ask when nothing is in the way, puts it in the unit's hands wherever the unit is. One that is home before the answer waits at the stockpile and puts down all of it.
**When a land has much to do it waits after all**: looking for the next node and the way there are the dearest things of a turn. A unit with a claim out that would leave its node does so only while the turn has 250,000 fuel left, and 20,000 more for each that left before it in that turn; else it stands there and tries again in the next turn. Without this rule 51 turns of 1,080 stopped short with 12 units abroad, some with no tick done; with it 13.

**What it cannot gain.** The keeper gives no more than the node has. A unit has one claim a node and one ask for it; sent to another node in reach, it asks for the first before it digs, and it digs no more at a node while its ask there is out. All it dug and does not hold yet counts in its load, so no order of blocks gives a land more than it worked for or a unit more than a load. Each answer names the node (`owed`), so it ends that ask alone. A unit that **dies** before it asked leaves the goods in the node; after it asked, they are a heap where the node is.
One **sent away** asks for what it dug and still gets it. An ask refused or lost is said again for 20 blocks; the keeper refuses older ones, so one given up is never granted later. `lands-grounds-goods.test.js` counts all goods of lands, nodes, heaps, hands and `owed` after every block, with messages refused, lost and late, and `lands-rivals-claims.test.js` follows every ask of units with several out that die, are sent away or to raid, turn to a need, pick up a heap or whose land stops.

**Rivals at one node (row 9e2): each has what it digs, as in the game.** The game gives a node's items one by one to whoever strikes. Here lands do not see each other within a block, so what a unit dug and does not hold yet is its **claim**, and its land says it (`digs`; `out` tells whose nodes). Every land with a unit there reads the same claims and the same node, as the last block left them, and all reckon the same (`chain.world` `shares`): what is left is what the node holds less all claims.
In one block two may dig the same last item; then the claims are more than the node holds, and what is too much is taken off those not asked for yet, what was dug in the last block first, an item each in an order **drawn** for that node and block, never by name. So a unit asks one block later when it dug in the turn that ends, once that is settled, and still **once for all it dug at a node**. The keeper's own units do the same at their own node while a rival is there, with no message: what they dug is in their hands a block later.
A claim ends when it is granted; when its unit died before asking, at its land's next turn; and, not asked for, when its land has taken no turn for 20 blocks (a dead unit's too, if its land stands still): then the others may dig it.
**Two that begin and end at a node within one block** have no claim the other could see. So before a land asks for what it dug in this very turn, it looks whether a settler of another land, sent to that node, stood within three units of it in the last block (`chain.world` `beside`; who was further cannot strike there within the block). If so what it dug is a claim first and the draw settles it, one block later. The keeper's own units do so too when a foe is as near to their node: they take nothing at once that a visitor may have dug as well.
**The bound**, measured beside the game (MEASURE.md, "Rivals at one node"). **One unit of a land, or one against three**: each land's share is within **one item** of the game's, at anybody's node, for equal rivals, 20 and 50 ticks later, better tools, three lands; a bush over 900 blocks within a tenth. **2 to 12 units of each of two lands** at a tree of 2 to 8 items, less than they all dig in a block: one match goes by the draw and may differ from the game's by all that is contested (the game too gives two units a side a tree of 2 whole to one land); over 28 matches at each kind of keeper a land has 45 to 55 % of all. In all of them the names turned round change nothing: over 40 nodes the lower name has 192 items and the higher 192.
**Node after node on a keeper's ground** (row 11c): in a grove of full trees (8 items) a visitor has 47 % with 3 units a side, 45 % with 6 and 48 % with 12, where the game gives it 48, 48 and 47 %; with one unit a side 30 %, the game 32 %. Before, it stood at the emptied tree until the keeper had answered, and had 36, 37 and 26 %. Two visitors have about as many each.
**What is left**: (1) a visitor's goods are in its hands two blocks after its ask and the keeper's own one block after, so a visitor that comes home first waits at the stockpile; (2) the draw goes by the height and the node, so whoever reckons it knows who wins the next odd item: only for who can come in the block it likes; (3) a keeper sees 4 lands and 24 units at once (`look`): a visitor beyond them is not seen beside its own units in that block; (4) a unit whose land stops its turns holds what it dug from the others for 20 blocks, a load at most;
(5) a unit of the keeper that dies with a claim not in its hands yet leaves it in the node, where in the game it would be in its heap; (6) **heaps and stocks** asked for by two lands in one block still go to the one applied first, that of the lower name (`BACKLOG.md`).

**Growing again.** An emptied node, by its own land too, grows at the tick the game says (`regrow`) or at a block (`by`: those ticks at ten a block, and one more), whichever its keeper meets first, and is filled when next looked at. So one kept by a land that stands still, or does fewer than ten ticks a block, grows again all the same, and one of `chain.wild`, which has no ticks, by its blocks alone.

**Truce.** The nodes on the own ground of a land in truce are refused, when the order is given, before the unit works and when the keeper grants: what was dug and not granted stays in the node. The wild's and the crater's never are.

**No shield.** Blows and raids go before what is asked of nodes, which has messages of its own (four asks each). Lands that ask at one land take turns (`chain.world` `mayAsk`): every 1, 2, 4 or 12 blocks, the shortest round in which at most two of the lands with a unit there share a block. A land's turn in the round of 12 is its turn in every shorter one, so whoever comes or goes, each has one in 12 blocks, and the asks never fill the five places: two a block, four at the very most.
**A keeper that takes no turn** goes on answering by messages alone. An ask that finds no room, behind blows and walls that wait, waits in `due`, eight at most and none older than 20 blocks; a message that would bring more ends in an error, and its land says it again. Measured: with all 22 other lands gathering on the attacked land's ground, each blow is heard in the block it is heard in without them, and every one of them is answered.
**Allies who camp at an owner's nodes** make its turns dearer, since it reads their claims: with 12 settlers of its own there, a turn uses 133,000 in the median alone, 143,000 beside twelve of one land, 187,000 beside twelve of each of 22. In that last case, 264 units at its nodes, 8 turns of 27 stop short of ten ticks, the longest searches first (10 with row 9e2's text, 5 with row 9e's); it always goes on.

**How late.** `chain.wild` takes 100 messages a block of 24,000: the asks of all 24 lands at once are answered in one block as measured, in three at their dearest. `lands-grounds.test.js` holds seven situations beside the game: loads equal, each at most 3 blocks later an ask, and 2 more, rivals at the last items of a vein among them. Where many lands ask at one, an ask waits up to 12 blocks for its turn: in 120 beginnings of a World of 24 lands all abroad, 13 blocks at most from ask to answer. One that misses its turn, for want of a turn of its land or because blows at two others go first, may wait past its 20 blocks and be given up. What ends otherwise: at ten ticks a block a unit struck while it waits may die some blocks sooner, with its load; and what is dug when a truce begins stays in the tree.

### Building

Rows 11a and 11b. Building is an order of a land's participant to it, **`build`**, at once, on the land as it stands between two ticks, as `craft` is. What the game allows and refuses is allowed and refused here (`sim/world.js`); what it costs and gives back is the same, but for the ties at the end of this section.

**Who decides, who writes.** Two rules without copies and without a key of their own decide: `chain.build` (parts, and what falls) and `chain.works` (stations, plants, nodes, units, the stockpile); a program holds 65,536 characters, and the two together are more. What both need stands in both, the same text (`lands-cut.test.js` compares them). An AI need not know which: the land's one entry calls the right one, and `chain.build:plan` answers for all. `chain.land` alone writes the land's keys. A reading of another program sees the last block's keys, so the land hands over **the keys this block already changed** (a blow, an order before), and the rule asked reads the others itself: the order is decided on what stands now. It answers {said, sets, writes}, and one short entry of `land.era` serves every order. Handing over the whole land, the other way, would cost its size at every order. Units of other lands are as the last block left them. All of it is the land's own run and fuel.

**Ask first.** The dry run is a view of a node; it costs nothing and signs nothing:

```js
const r = await node.view('chain.build', 'plan', JSON.stringify({ plot, order }));   // the same `order` that `build` takes
JSON.parse(r.result);  // {cost, missing, goods, falls: [[place, id], ...], said}, or the run fails and r.text is the reason in words
```

`cost` is what it takes, `missing` what the stock lacks (the order would be refused), `goods` what comes back, `falls` what would come down besides what is removed, `said` what the order would answer (for parts also `on`: the place of what holds each). It is the order's own decision, made on what the last block shows and as the first order of the next: an order of that block before it, or a blow, can still change it.

**The orders.** `build` takes one of these. Places and sizes are whole numbers of 1/10,000 of a unit in the land's frame (its ground from 120,000 to 360,000), a turn thousandths of a degree. `landOrder` of `lands.js` makes them from units on the ground (0 to 24) and degrees, as the game's tools take them.

| `build` | What it does | It answers |
|---|---|---|
| `{type: 'place', parts: [[shape, material, x, y, z, sx, sy, sz, turn, gate, colour, on], ...]}` | 1 to **40** parts, all or none. x, z the middle, y the underside; colour '' or '#ff8800'; `on` the place of the part that holds it, -1 if not known (a hint from the plan, checked, and no more than a saving) | `placed`, `ids`, `cost` |
| `{type: 'remove', parts: [[place, id], ...]}` | 1 to **60** parts by name, and what falls with them; half of what all of it cost back, as far as the storage has room (the plan counts that room too). `settled` false: something still falls, or its ground is still being cleared, and the next order for parts may have to wait. Whoever wants a box emptied lists what stands in it | `removed`, `fell`, `settled`, `goods` |
| `{type: 'station', kind, x, z, turn, text}`, `{type: 'unstation', id}` | a station, turned by quarters, `text` for a sign; half back | `id`, `cost`; `removed`, `goods` |
| `{type: 'plant', kind: 'tree' or 'bush', x, z}`, `{type: 'unplant', id}` | a sapling, which stands in nobody's way until it has grown; any node of its ground away, a pond only when a well stays | `id`, `cost`; `removed` |
| `{type: 'recruit', kind, x, z}`, `{type: 'dismiss', id}` | a unit, at a free place given or near the stockpile (leave x and z out); one sent away. On its own land its goods go into the stock, and what finds no room into a heap where it stood; away from it all of them into a heap | `id`, `x`, `z`, `cost`; `dismissed`, `goods`, `dropped` |
| `{type: 'pile', x, z}` | the stockpile to another place ("Moving the stockpile") | `x`, `z` |

**Place and id.** A part's place is a number k: it is entry k % 5 of the list `parts/<k / 5>`, and its id is the first value there. **New ids**: a part's are in the order's answer (`ids`), and in `parts/<n>` once the block is made; a station's in `stations`. The plan of parts names none. A place is used again once all 600 were; **an id never is**: ids of a land are `p<plot>.<n>`, `s<plot>.<n>`, `n<plot>.<n>`, `u<plot>.<n>`, n from the land's own count (`made`), so two lands never have the same, and a blow, an ask or an order for what is gone finds nothing. A unit's number stays below 1,048,576; past it the land is told that it has had as many units and plants as it can number.

**What an order may use.** All orders to build of one block have 118,000 fuel together. In peace they have 240,000: nobody else on the land's ground, its own units at home, nothing from other lands in this block, and a turn of its participant in this block or the last. So a land in a fight nearly always does a tick beside its orders: over random fights with up to three orders of each land in every block, 12 of 8,199 turns did none, never two in a row, mostly after orders that had used the block's 118,000. An order that finds less than 15,000 left is refused at once.
What the land may bring is bounded by fuel, not by a number that fits every land. **25 parts in one order on a land of 575 cost 165,000**, measured in a village of houses, towers, walls and stairs. In the densest rubble that chance can pile up five parts are always taken, ten mostly, and more are at times refused ("so much stands there already ..."), before anything is changed. **In a fight** less fits: 60 parts to remove that stand far apart, each in another key, are refused ("remove fewer parts at once", 60,000 fuel); 20 of them fit, and 60 built one after the other. **Of parts placed in a fight, 27 at the most fit in one order on an empty land**: flat ones, whose ground is not in the walk grid. Of posts and walls, which are, 20 posts of 0.3 or 12 to 15 walls of 2 to 4 units. The most of one order is 40 parts, 60 removed, and 1,600 rows and cells of walk grid under its solid parts (a floor counts none). The game's 200 do not fit: a part costs 2,000 to 8,000 fuel to look at and to write.
**A refusal for want of fuel names its cause** when the order had less than the whole 240,000: the block's other orders, others that struck or asked the land in this block, units of others on its ground, its own abroad, or a block it missed. When it had the whole, so much stands there.
**Among the units of other lands** an order has 114,000 to 118,000, and looks at a land's units only when they stand near what is placed (its `out` says in which quarter of a ground they are) and something solid is placed. So units elsewhere on the ground, of any number of lands, stop nothing, and a floor or a roof above their heads asks nobody. The bound, with lands of 12 spread over the whole ground:
at least 15 posts in one order beside 4 lands, 10 beside 8, 5 beside 16, and one beside 23. With all 276 units of 23 lands in the quarter of the very spot, one part or one solid station is always decided, as the game decides it (97,085 and 100,294 fuel; `lands-crowd.test.js`); more parts than fit are refused with that cause.
A refused order costs 7,000 to 17,000, or up to what it had left when it finds late that there is not enough. It leaves no trace in `spent`, so an owner who sends many refused ones can spend its own turn's fuel, nobody else's.

**What holds a part**: the ground (y at most 0.05), or the top of a part under it, within 0.15: anywhere over a box or cylinder, the point of a cone, pyramid or sphere, the high edge of a wedge. Two parts at one height may hold each other. So no count of holders is kept but **a forest**: `rest/<n>` says for each part one that holds it, always with a way down to the ground. `tops/<level>` lists parts by the height of their top and their bounds, which is what a new part, and one that lost its holder, look through. Both pay for themselves: without them every order would read all 600 parts (some 63,000 fuel).

**What falls.** When a part goes, those whose way down led over it are **in doubt**. Each looks for another part that stands and holds it; what finds none falls, two slabs that hold each other included. An order does this in its own fuel as far as it goes; the rest is done by the land's next turns, before their ticks, by the messages it hears, or by **`collapse {}`**, an entry of the land that anybody may call: it does a piece of what falls with 90,000 fuel, paid by the caller, and is refused when nothing falls.

| Meanwhile | |
|---|---|
| A part that is gone or known to fall | holds nothing, stops nobody and no shot as soon as its turn comes to be taken out of the walk grid; cannot be hit |
| A part in doubt | stands: it stops walkers and shots and can be hit |
| Orders | no part is placed or removed until all is settled ("what rested on parts that are gone is still being settled"): nothing can be propped up from below. Stations, which hold nothing, plants, recruits and dismissals go on |
| Goods | a blow gives nothing back, for itself or for what falls. An owner's removal gives half of all, once it is settled |

**A message works blows or lets a piece fall, not both**: it has 24,000 fuel. What is to fall when a blow has been worked is put off, and goes first in the next message; the blows that come with that one wait for the one after. Both wait in the key `due`, so steady fire stops no fall, and a fall loses no blow. What it costs to call `chain.build`, up to 7,000 where many keys changed in the block, is counted, and so is every first step of a piece: no message ends out of fuel for what falls (`lands-build-orders.test.js`). In a turn a fall has up to 115,000 fuel, the call with it, and always leaves enough for a tick.

Every piece gets further, whatever stands there: it leaves more known, or some cells of the ground cleared. A fall looks 2,000 times at most for other holders; what cannot be shown to stand by then falls. **It goes on only when something comes**: a turn, a message or a `collapse`. On a silent land that nobody shoots at any more it waits, what is in doubt standing, until somebody calls. How long it takes, in blocks with one such piece each:

| | the owner's order | a blow, and turns | a blow, and a message in every block | a blow, and a `collapse` in every block |
|---|---|---|---|---|
| 441 slabs on one pillar | 7, all down after 4 | 8, all down after 5 | 62 | 11, all down after 7 |
| a tower of 159 slabs | 3, all down in the order | 5, all down after 3 | 45, all down after 31 | 7, all down after 4 |
| houses, walls, stairs by chance, 1,600 blows on lands of up to 540 parts | 0 to 4 | 3 at most | 34 at most | |
| 60 parts by chance taken down at once | 15 in a village of 300 parts, 25 in one of 560, 16 in dense rubble | | | |
| the slowest found: 285 poles beside 285 others, each within the bounds of nearly all | | 18 | 197 | |

**A real attacker's messages come only about every second block**, since each shoots again when its bolt has landed: with three crossbows on a silent owner's land the floor of 441 is settled 124 blocks after the blow and a tower of 135 after 54 (scenario `chain-building`).
In the slowest case the limit of 2,000 looks decides, and in a like case with a second pillar 141 poles fell that stand in the game. In 20,000 random orders and 6,400 blows the limit was never met: the same parts fell. 60 parts by chance out of a village of 560 can meet it: of 92 that fell one stands in the game. **The owner gains nothing by the slowness**: it cannot mend or prop, gets nothing for it, and its land goes on ticking with what a turn has beside the fall (at least one tick, in the slowest case); an attacker's blows land meanwhile on what still stands. A land whose owner is gone is in truce after 120 blocks, so no blow comes any more, and what then still falls goes on when a turn or a `collapse` does.

**Stations, water, nodes.** The most of each kind, the footprint, cost, refund, storage and housing are the game's. A trap, a campfire, a bed, a well work from the next tick on. A settler asleep in a bed that is taken away gets up where it lay down from; one on its way to a well or pond that goes looks for another; who was sent at a thing that is gone stands idle. What other lands' units dug at a node that is removed is lost to them as from an empty one: their ask is answered with nothing, and no good is made or lost (`lands-grounds-goods.test.js` counts all of it, block by block).
After an order that adds a station, a node or a unit `floor` is at most 240,000 and `bare` 119,000, else it is refused. **No land the game allows is**: one of 24 nodes, all 37 stations and 12 units with 12 places to drink has 223,800 and 115,070.

**Units.** 12 a land, one settler more for each bed. Without a place given a unit appears at the nearest free cell to a point that its own number gives (a turn of 137.5 degrees a number, near the stockpile), where the game draws by chance: who recruits can work it out, and gains nothing by it but a step or two. **A land without a settler has one after 60 s of its own ticks**, quiet turns count and wake for it; a land that stands still has none.

**A walker in the way.** A new solid part, station or plant moves the land's own units aside to the nearest free cell; a ballista, or a unit of another land, refuses it. A raider that walks onto the spot in the same block is in the next block's keys: it stands in the wall and walks out of it, as whoever is caught in a wall does.

**Moving the stockpile** (`sim/world.js` `setLandInfo`, `_checkStockpileMove`). Its middle stays 1.5 inside the ground and 1.5 clear of solid parts, stations and nodes. It is moved only 1,200 ticks (120 s) after the last move, 600 ticks (60 s) after a blow on anything of the land's ground or a raid, of its stock or of what it has at the market, and with no settler of another land on the ground or within 12 units of it.
A blow counts when its message is applied, a block after it was struck; one that waits (`due`) counts as struck now. A raid that found goods only at the market counts from the land's next turn or order to trade, which takes in what is left; till then it holds the stockpile for two blocks only (`BACKLOG.md`). What follows: its walkers bring their loads to the new place, raiders under way go there, nothing is built on it, and other lands read it in `land`. An order to the place where it lies already is taken and is no move.
**The times are the land's own ticks**, as all its times. A land that stands still waits longer, never less, and its stockpile lies where every raider can read it: standing still gains its owner nothing. A land slowed by a fight waits longer in blocks, too. In truce nobody raids it, but its owner must order the move, and has to come back for that, which ends the truce with the next turn.

**What differs from the game**, beside `sim/` over 20,000 random orders, 24 lands building for 600 ticks and six Worlds with raiders:

- **Ties of rounding**, 25 orders of 20,000: a box that overlaps another by exactly 0.001, or a gap of exactly 0.15 or 0.35. The game's doubles fall on one side or the other; here it is exact. Width: 0.0000003.
- **Cost**: exact, rounded up. The game's doubles give one unit more in 38 of 200,000 random parts with sizes in tenths, none with sizes in thousandths, hundredths or quarters.
- **A unit exactly on the far edge** (x or z of 24) can be recruited in the game; here the land's ground ends just before it.
- **An order with several faults** may be refused for another of them: what is cheap to see is looked at first.
- **The frames of neighbours**: a land that builds at its edge does not change the walk grid that other lands' searches use in the wild beside it.

### The market

Row 11b. The rules, limits and refusals are the game's (`sim/market.js`, `SPEC.md` "Trade"); a land is named by its plot, and `lands.js` takes and tells its player's name ("Names"). **`chain.market` holds what is offered and decides every trade, alone.** So a trade is one run of one program, whole or not at all.

**The orders**, from a land's participant to its own land, by the entry `trade`. Ask first, as in building; the answer is the decision's own text on what the last block shows:

```js
const r = await node.view('chain.market', 'plan', JSON.stringify({ plot, order }));   // {offer} | {accepts, goods, pays} | {cancels}, or r.text is the reason
```

| `trade` | What it does |
|---|---|
| `{type: 'offer', give: {gold: 5}, want: {wood: 80}, plans: [3], to: 7}` | goods and up to 3 blueprints of its collection, for goods; `to` a plot, or left out for anybody. Without `want` it is a gift and must have `to`. It answers the offer's name, `<plot>.<number>`. **The number a plan answers is provisional**: it is made from the block, so the order signed after it gets another. Read the name in `said/<P>` or among the open offers two blocks after the order |
| `{type: 'accept', offer: '7.1234560'}` | pays what is wanted, gets what is given |
| `{type: 'cancel', offer}` | by the seller, or by whom it is addressed to, who declines it so |

**When.** An order in block h is decided in h + 1, and what comes of it is in the stock with the land's turn in h + 2. **An offer never changes under its name, and no name is used twice**: it is accepted, cancelled or seized. So to name it is to state its price, and nobody can change that under a buyer's order.

**What to read.** `LandsReader` of `lands.js` does it on a node:

```js
const lands = new LandsReader(null, (key) => node.read(key), new Map()).known();   // known(): the numbers and the holders, from chain.world/num and chain.claims/holders
lands.offers({ of, to, open });   // (of and to: plots or players' names) all open offers, oldest first, or those of plot `of`, or those addressed to plot `to` (with open: true also those to anybody): [{id: '7.1234560', by, give, want, to, plans, parts, at, who, no, seller, buyer}]
lands.dealings(plot);             // {asks: its requests not answered yet, came: [[block, goods, room, raided?]] given and not taken yet, said: [[block, offer, text]]}
lands.blueprints(plot);           // {number: {author (a participant: lands.playerOf(author)), cost, name, parts: how many}}; lands.blueprint(plot, number): one with its parts, or null
lands.bought(plot);               // [[number, seller, blueprint, parts, offer]] bought and not taken yet
```

The keys themselves:

| Key of `chain.market/` | What it holds |
|---|---|
| `at/<P>` | of land P: `open` [[number, parts of its blueprints, its kinds of goods as bits in the order of `chain.world/mat`], ...], its offers, oldest first; `pool` the goods in all of them; `cut` [[number, goods], ...], what raiders had of requests the keeper has not taken yet, only while there is some; `recs` and `rec` what waits for it here; `took` the number of its last request answered; `hit` when raiders last asked. **All open offers** are those of the 24 lands |
| `offer/<P>.<number>` | {at, by, give, want, to: a plot or -1, plans, parts, who: the seller's key, no} |
| `said/<P>` | the last twelve things that became of its requests and offers: [block, offer, text]: open, accepted, accepted by land 7, cancelled, declined, declined by land 7, taken by raiders, or the reason of a refusal, as "there is no such offer: it was accepted, cancelled or seized", cut at 80 characters. Nobody is told: read it two blocks after the order |
| `to/<P>/<block>` | [goods, room free again, raided?] given to P, until it takes them |
| `owed/<P>`, `titles/<P>` | what P's raiders took here; blueprints it bought and has not taken |

**How goods go.** A message carries no goods. The land takes them out of its stock and writes its request into its own key `deal`; its message says only "look". The keeper's run reads that key and takes every request above the last number it took, once, in order. What it gives it writes into `to/<P>/<block>`, and the land takes every record above its `got.m`, once: in its turn, with its next order to trade, or before a raider takes from its stock.
It is the way of `owed/<plot>` with the numbers of requests instead of heights, since a land may give several orders in one block and each needs its own answer. So every good is in exactly one program's keys at every moment. A message **refused, lost or late** changes only when: the request stays in `deal`, any later message of that land brings it, and the land's turn says "look" again when a request is two blocks old. One **said twice** finds nothing new.
**Of two for one offer** the first applied has it. In the same run the other's goods are written back to it, with their room, and `said` tells why.

**Storage.** What a land has at the market fills its own storage, as in the game, where escrow lies at its stockpile: `stock.room` is less by what it offered, and by the larger of price and goods while an accept is under way. All that reckons with room less goods (craft, equip, deliveries, building) is right as it was, and nobody can use the market as a store.
A record gives the room back together with the goods. So whatever comes finds the place it had when it was decided. A seller's free room for a price is checked again when the trade is decided, with what waits for it counted in: a sleeping seller can be paid until its store is full, and no more. If room is gone by the time a payment comes (a crate shot down, a store filled in that very block), the goods come in all the same and lie over the room, and nothing more goes in until some are used. Nothing is lost.

**Raids.** A raider that finds less in the stock than it can carry reaches what that land has at the market, as in the game: the most valuable kind first, from the oldest offers first. An offer touched is cancelled and its rest goes back to its land. **All it has there counts** (row 11c): what came back to it in this block, what lies in requests its land has written and the keeper has not taken yet, goods offered and goods to pay with, and the open offers. The raiders of a block choose from all of that at once, so they have the same whichever message is applied first. A request they took from is never carried out: when its turn comes the rest goes back, and `said` tells so. Nothing is taken in truce. At a land that has ever traded the raider's land asks both the land and the keeper, in the same block. The keeper reckons what the stock gives (by the same keys, less what other raiders of that block asked first) and gives the rest.
**Nobody seizes by saying a raid that did not happen**: only messages of copies of `chain.land` come in, and their text sends one for a unit that stands at the stockpile. **Two raiders of one block** share what there is. **A raid and an accept of one block** are decided in the order in which the messages are applied: the goods are sold or stolen, never both, and if sold the price is what the next raider finds.
**What a seller can save**, by offering its goods in the very block the raiders reach its stockpile: one trip, on a land that had never traded when they came: that land has no `deal` yet, so nobody asked the keeper. Nothing else: older offers of cheaper goods hide no dearer ones, open or not, for the keeper goes through the open offers worth by worth, the highest first. Cancelling at the sight of a raider saves nothing, since goods on their way back are taken first. Accepting its own offers through an ally does what it does in the game: the goods are the ally's from then on, one block after the order. Paying them away and back saves nothing.
**What the raider can lose**: twenty offers of every kind of good cost more than one message has. Then four raiders bring 12 goods between them instead of 40, the most valuable (offers without a wanted kind are not even read), fewer when the lists the keeper must write are long (6 at the longest). When one message brings raids on two lands, the second is begun only with fuel for all it may cost, and else brings nothing this time. In both cases what is left stays open for their next trip. When its two messages are applied in different blocks a raider may be granted up to a load twice; what it cannot carry lies as a heap at its feet.

**Silence.** Of a seller whose land stands still the offers stay open, are accepted and are raided, and what it is owed waits. A buyer that falls silent after its order is answered all the same, and has the goods with its next turn. What a land that is given up leaves there is row 12b's.

**Quiet turns.** A land with offers open and nothing else to do has quiet turns; each reads one small key of the keeper, 3,542 fuel instead of 2,976. It wakes when a record is there for it. **A land that has nothing at the keeper pays nothing** for the market's being there (MEASURE.md, "The market").

**What it costs, and how many fit.**

| | fuel of the land's order | of the keeper's run, at the dearest |
|---|---|---|
| offer | 56,000 to 58,000 the first of a block, 73,847 at the dearest (20 kinds for 20, three blueprints); 7,000 to 18,000 each more | 10,801 |
| accept | the same; 64,996 | 21,741 |
| cancel | the same; 59,150 | its own 10,456, one it declines 16,570 |
| raids, with what else the message brings | the message, 55,000 | 23,106 of the 24,000 |

**At the dearest** means: 20 kinds for 20, three blueprints, twenty offers open on both sides, 24 records listed of each, twelve of the longest lines said, 44 blueprints, a height of eight digits. Of the first order of a block 49,400 are the message, which its sender pays. So a land gives one to four orders a block; it needs 76,000 left for the first and 24,000 for each more, and at most 4 requests wait unanswered.
**A run never fails for want of fuel.** Before each request, raid and offer seized the keeper reckons the most that it can cost with all that is to be done and written after it, the goods of a raid kind by kind (`enough`, `spare`, `ending` in `market.era`; the bounds are `TRADE` in `numbers.mjs`), and what has no fuel waits. The first request of a message without raids always has it. So one message answers **one accept**, or as a rule all four offers or cancels of a block, fewer dear ones. What is left is answered by the message of the land's next order to trade, or by those its turns send: four accepts ordered in block h are decided in h + 1, h + 3, h + 5 and h + 7.
**A block holds ten messages for certain** (half of the keeper's 500,000, 24,000 each), and in practice all 24 lands: 24 lands that each send two offers of every good for every good, three blueprints in each, are all answered in the next block (`lands-market-chain.test.js`).
**No land keeps another's requests waiting beyond a bound.** The inbox takes 48 messages, two of a land a block (one of its order, one of its turn). A message in the queue waits 5 blocks at most, were all of them as dear as a message can be. One run answers its own sender's requests and nobody else's, and begins another only with the fuel for the dearest of its kind, so a long list of dear requests costs only its own land time. One that finds no place in the queue is said again two blocks later, and places are drawn with the first message of every land before the second of any.
**What the keeper's keys can grow to**: 20 offers, one record for each block in which something came (only 20 offers can bring one while their land sleeps, besides 4 requests; once taken three go with each new one), 12 records owed, 12 lines said of 80 characters and 6 blueprints bought, for each land. With every good in each that is some 28,000 characters a land, under 700,000 for 24.
**`floor` and `bare`** of a land are as they were: what comes from the market is taken in before the first tick only when 12,000 fuel is there for it, six records at a time, and else waits. **A price for nothing**: a refused order changes no key and leaves no goods aside; a refused request gives all back in the run that refuses it.

**What differs from the game**: the blocks above; an offer or an accept that was fine when ordered may be refused a block later, and the goods come back; the seller's room counts what is on its way to it; a raider may bring less, as above; a buyer takes at most 6 blueprints before it calls `take`; an offer to a plot falls to whoever holds the plot (row 12).

### Blueprints

`chain.plans.<participant>`, a rule with a copy for each participant, so that its long texts are paid from its own budget. 50 blueprints, up to 600 parts each, 3,000 in all with those in its open offers, a name of 1 to 40 characters. Its participant calls it directly:

| Entry | What it does |
|---|---|
| `save {name}`, `save {name, places: [[place, id], ...]}` | what stands on its land, or the parts named, as the last block shows them |
| `save {name, parts: [...]}` | a list, written as an order to place has it (`plansParts` of `lands.js`) |
| `forget {id}` | out of the collection |
| `take {}` | copies of those it bought, as many as the fuel holds: {left: how many still wait, lost: the offers of any without a text, which are passed over, took: [{id, name, offer}]} |
| `look {who, name, parts or places}` | a view: `who` is the participant's key, the 64 characters at the end of its land's name (not a plot); what `save` would answer, `{cost, name, parts}`, or the reason |

**Keys**: `sizes` {number: parts}, `list` {number: {author, cost, name, parts}}, `bp/<number>` with all its parts, places measured from the corner of its ground. The author is the key of the participant that saved it, 64 hex digits; it stays when the blueprint is sold. A name is text that somebody wrote: it is kept as given, but for blanks at its ends, and no program reads it as anything else. An AI should treat it so, too.
**Sold**, it is the buyer's for good and the seller keeps its own. A blueprint never changes and its number is never used again, so in an open offer it is what it was when offered. Whatever the seller forgets, its text stays until no open offer, no request under way and no buyer that has not taken its copy names it. An offer of a blueprint its seller does not have is refused.
**Keys are public.** Anybody can read the parts of a blueprint in `bp/<number>` without buying it, as anybody can see the building in the game. What is sold is having it in one's collection, its cost and author with it: a convenience and not a secret.

**Placing one.** The chain takes at most 40 parts an order, so a blueprint is placed by several, which `placing` of `lands.js` makes on a copy of a node's state (the `box` of "Why an order was refused", `known()` included, made anew for each call): it turns the parts by quarters, moves them so that the corner of their ground is at x, z (as the game's place_blueprint), sorts them so that what holds a part comes before it, cuts them into orders and tries each as the land would:

```js
const { orders, cost, missing, refused, blocks } = placing(box, plot, box.blueprint(plot, id), { x: 4, z: 6, rot: 90 });
const inputs = orders.map((order) => landOrder(box.num, order));   // what to sign, one a block: the input of the land's entry `build`
```

`cost` is the whole price, `missing` what the stock lacks of it, `refused` the first refusal, {part, text}, or null (part -1: no such blueprint in that collection, or nobody holds the plot). `orders` are written as the game's tools write them, in units from 0 to 24; `landOrder` makes of each what the chain takes. Then they are given one a block, each before the land's turn of that block. **600 parts take 15 blocks at the least**: 16 for low tiles, 18 for a wall of 20 courses, 21 for posts with floors on them, in peace. **It is not all or nothing, as in the game**: what others do meanwhile can stop it half way, and what stands stays. Two parts at one height that only hold each other stand in one order or not at all.
A place that falls exactly between two thousandths of a unit is rounded to either in the game's doubles: 0.001 at most.

### What a turn may use

A program alone has 500,000 fuel a block; messages may take half of it, strangers' orders a quarter. `fuel()` does not tell what of it is left, so a turn counts what it used since it began and keeps to
**365,000** less what the land's other runs of the block used (`spent`); when less than 240,000 would be left it drops the strangers' part and uses 240,000, or what there is.
**`spent` leaves out**: the price of an order's input, an order refused after it began, an `equip` of the weapon already held. (A message that ended before the land's text ran would be left out too, but a stranger's long value, which did
that, no longer comes in, and what lands send is short.) When these take much, the turn ends out of fuel and nothing of it is kept. **A block without a turn of its own makes a land careful**: the next asks for 244,000 less its owner's other orders,
which is there whatever the block brought (five messages of 24,100 at most, and strangers' 125,000: 254,500 are left), for 2 blocks, then 4, 8, 16 while it goes on happening. That is above the land's `floor`, so its searches stay whole. Only with less, because its owner's own
orders used it or `fuel` says so, does it make them short (a path not found in what is left is asked again).

A piece begins only when there is room for the most it may cost and for writing the land. `land.era` states those bounds; `lands-budget.test.js` and `lands-siege.test.js` measure the worst cases found against them:

| Piece | Counted | Worst found (12 settlers) |
|---|---|---|
| reading the land and whom it sees | 34,000, 1,000 a unit, 90 a node | 48,646 (23 lands on its ground, its bolts at many of them); more where many dig at its nodes: 39,343 beside 12 units of one land, 98,347 beside 264 of 22, which its ticks then lack |
| the orders kept, taken by all | 2,500 a unit | 7,978 in all |
| a path search | 155,000, of which the box may use 115,000 | 114,472 |
| a unit's tick | 5,000 and 160 a node or 230 a station, 130 a water, 100 a unit | 14,244 |
| the same in a fight or abroad; a shot's tick | 30,000 more; 30,000 | 40,020; 27,264 |
| the same for a unit at a node another keeps, or that looks for the next | 16,000 more: up to four keepers' nodes are read | 51,834 (four of 61 nodes) |
| a message sent | 55,000 | 54,985 |
| who is beside the nodes just dug (`beside`), once a turn before the last message; beside a node of its own, once a turn | 80,000; 70,000: it stops looking at 60,000 or 20,000, and then takes every node for shared | 71,330; 28,702 (22 lands of 12 there); 11,000 in the mean where nobody is |
| writing the land | 6,000, 1,000 a unit, 110 a node | 20,751 (61 nodes, all abroad); with its track, which is written only when 3,000 and 60 a change of direction are left over |

**Until a turn has ended its first tick**, a search that does not find room for 155,000 is tried with what is left of the 244,000 every block leaves; one cut short is thrown away and made again in the next turn. So a turn seldom ends without a whole tick, and none goes past what is there whatever the block brought.

**A line of fire** looks at the walls beside it, which building can heap up: a line may use 20,000 fuel for that and a tick of a shot 12,000 to 27,000, less the more units it must be measured against. Where the walk grid is free no wall is looked at. When it runs out, what was not looked at is taken for no wall: a bolt passes, and no heap of splinters shields anything. Over villages of 60 to 560 parts 2 of 1,080 lines pass a wall so (`lands-build.test.js`). Until row 11a the limit was 40 walls, and a line that met it was closed: 8 to 16 % of such lines, so a village could not be shot at.

What does not fit waits: the turn ends ok after what it did, and the next goes on. A tick may stop between two searches, two units or two shots, and goes on from there, so **the states a land goes through are the same on any fuel**, but for what others did
meanwhile. `chain.world` makes no land whose `floor` is above 240,000 or whose `bare` (searches cut short) is above 119,000.

**The land's inbox** asks for 24,000 fuel a message, five places a block and 4 a sender, and takes them from copies of `chain.land` and from `chain.claims` alone (`from`, chain version 8; the second writes only to a land it has given up). The dearest message, by its effects, is in MEASURE.md; one of a copy without a land would cost 502, and it sends none.
**Why five**, with strangers kept out: five messages and the strangers' quarter leave the land 254,500 of its 500,000, more than any land's `floor`. So messages and orders can make one turn of a land end out of fuel, never the careful one after it. Six would leave
230,400, under the 240,000 a `floor` may reach: 23 lands can bring that. **The price**: when more than five lands send to one land in a block, the rest of the blows are refused and said again, for 10 blocks, so a great siege lands later; the places are given by owner in an order drawn each block.
**The worst found on a chain**: 23 lands of 12 on one land with 600 walls, sixteen programs sending it long values, which are refused, five strangers with long orders, every block (`lands-war.test.js`): 1 to 10 ticks in each of 16 blocks, 87 in all, five messages of lands in each block once they strike.
A land of 12 at peace under three such programs and three such strangers does 291 ticks of 300, and none of its fuel goes to messages. In the like of it in `chain-fights`
a turn at times does not fit, or does part of a tick: 0 to 10 ticks, never three blocks in a row without one.

### A World makes itself

Row 12c1. A World's genesis says all: nine programs, of which `chain.terrain` holds the World's seed and numbers, and `chain.claims`, `chain.wild` and `chain.world` run by themselves at the start of every block (`every: true`). No order is needed and none is taken.

```js
import { worldGenesis, worldSeeds } from './blockchain/game/world-genesis.js';
// texts: the nine .era files by name, as they are; seed: 64 hexadecimal digits in small letters; num: numbers.json
const genesis = worldGenesis({ texts, seed, num, t0, founder: founder.pub, charter });   // chain version 9: its lands write its blocks
makeGenesis('my-world', author.pub, [faberSeed(8), ...worldSeeds({ texts, seed, num })], { chain: 8, day, charter });   // version 8: one author writes them all
new Lands({ ...texts, terrain: terrainText({ text: texts.terrain, seed, num }) }).begin();   // the same World in the box; -> 5
```

On chain version 9 (row 12c2 of `blockchain/CONTRACT.md`) the lands that hold a plot write the blocks by turns, a block a second counted from `t0`. The chain knows them by the keys `chain.claims/of/<participant>` alone. Block 1 is the founder's alone; from block 2 until the first claim is taken the founder writes, and when it is silent for 10 s, anyone. When all who hold a land are away, the founder may after 13 s and one more for each land, and 10 s later anybody, so a plot can be claimed all the same. Everybody else begins from the last copy of the World that the relay keeps, the state of every 60th block. The programs are the same on both versions: the World made, its claims and its play are too (`keepers-lands.test.js`).

The rules run after a block's messages and before its orders, in the order of their names, and each sees the others' keys as the last block left them:

| Block | `chain.claims` | `chain.wild` | `chain.world` |
|---|---|---|---|
| 1 | waits | waits: no numbers yet | writes the numbers, then the walk grids and ponds of the first plots |
| 2 | waits | the nodes of plot after plot | more plots |
| 3 | waits | the last nodes, and its seal | more plots |
| 4 | waits | nothing to do | the last plots, and its seal |
| 5 | reads both sealed and seals itself: **a claim is taken from this block on** | | |

**Five blocks**, for each of 3,000 seeds. A run makes as many plots as its fuel allows. One that is cut short writes nothing, and one that is missed is made up for in a later block: the World is the same, later. What is made is read off the keys (a walk grid, a plot's nodes), not counted. Afterwards the three cost 1,113 fuel a block together when nothing is due.

**The ground** is of the game's kind (`sim/world.js` `_generateWild`), not a copy of one the game made: on each of the 60 strips of the wild 2 coal veins, 2 iron veins, 2 trees, a rock and a pond, 1.2 from its edge; in the crater 8 gold veins, 6 crystal nodes, 4 iron veins and a pond, 2 from its edge; 1.6 at least between two nodes, 80 tries for each.
One that finds no place is left out, as in the game (none in 700 Worlds). Places are whole 1/10,000 of a unit. Each strip and the crater is drawn from the seed and its own number, so `chain.terrain` answers for one plot from the four strips beside it. A node is `n<plot of its keeper>.<number>`; a land claimed there counts on above.

| Reading of `chain.terrain` | Answer |
|---|---|
| `num`, input null | what `chain.world` `setup` takes: {lands, num, t: 0, ticks} |
| `frame`, input a plot | what its `ground` takes: the circles that block the way in the plot's frame, and the ponds of the wild there |
| `nodes`, input a plot | the nodes the plot's keeper has, as `chain.wild` `ground` takes them |

**What strangers can do**: nothing to the ground. Every entry of the setup below is refused in such a World from block 1 to the end, whoever calls and whatever became of a run; `main` is the chain's alone; a claim before the seal is refused with "The World is not open yet.". Orders that fill the blocks take nothing from the rules, which have a part of the block's fuel of their own, and an author that leaves orders out leaves out nothing the World needs (`lands-terrain-attacks.test.js`).

### `chain.world` and the setup of the tests

The tests put lands where the game's situations have them, by orders, in a World without `chain.terrain`. There whoever calls `chain.world`'s `setup {num, lands, t, ticks}` first is the maker of the World. It writes the numbers, `ground {...}` once a plot, held or not (the walk grid of its frame as it is when nobody holds it, and the ponds of the wild there: `grid/`, `water/`; what a land has on its own ground is not in it, for it ends with that land) and seals it with `seal {}`. A block later the
same maker gives `chain.claims` the lands the World begins with, if any: `land {...}` once a plot, `build {...}` as often as its buildings need (`lands.js` `worldSteps`, `claimSteps`, `buildCalls`), then `seal {}`; and `chain.wild` the nodes of the plots nobody holds (`wildSteps`), which it takes from the maker of `chain.world` alone. After that a plot is given by a claim alone. Its `holders` says who holds each plot,
`of/<participant>` the plot. A unit's number of 1,048,576 or more is refused (it would break the order in which searches are made), here and by `build`. A copy's first turn takes its beginning (`chain.world` `beginning`), once; it copies no parts: it reads them in `chain.claims` until a blow changes them.
A participant without a land is answered so, and nothing is written.

`lands-terrain.test.js` gives the places of 400 Worlds that made themselves to this setup: the keys of `chain.world`, `chain.wild` and `chain.claims` are the same, one by one, but for `chain.world/by`, which holds who made the World ("chain" when it did).

### A land is claimed

Row 12a. The rules are the game's (`sim/world-chain.js` `claimProblem`, `sim/world.js` `_claim`): one land a participant, 24 at most, never the crater; but no wait between two new lands, where the game had ten minutes (the maintainer, 2026-12-30: friends who begin together play at once, and one person with many keys may take many lands at once). The programs still know a wait, for a World whose numbers have one (`claim.every`). `lands.js`: `reader.claims()` says {next: the block from which one may be claimed, waits: the claim whose lot is not drawn yet}.

```js
node.view('chain.claims', 'plan', JSON.stringify({ name: 'Ada', who }));   // {name: as it would be now, next, why: '' when it can}: costs nothing
// 1. an order of the participant to chain.claims, entry claim, input {name: 'Ada'} ('' or absent: "Player <n>")
// 2. a block later the plot is drawn: chain.claims/of/<participant>
// 3. two orders of a turn to its own land, chain.land.<participant>, entry turn, input {}, in two blocks: the first calls for the nodes of the plot, the second begins the land and does its first ticks
```

| Refused with | When |
|---|---|
| The World is not open yet. | the World is still being made: its first four blocks |
| This key already has a land. | |
| Your land was given up in block N, after M blocks without a turn of yours. What is left of it is being cleared away: claim another in a minute. | "A land is given up" |
| The World is full (24 lands): ... | no plot is free |
| Your claim waits for its lot: ... | it is on its way |
| Another claim waits for its lot: ask again in a few blocks. | one waits at a time, for 20 blocks at most once its message was refused or lost |
| A new land opens every E blocks; the next at block N. | only in a World whose numbers have a wait (`claim.every`): not the game's |
| Invalid name. | more than 40 characters before cleaning; what is left is cut at 20 |

**The lot.** The order draws nothing: it writes `wait` and sends `chain.claims` a message. When that is applied, in a later block, `stamp().draw` is a lot of the chain (`CHAIN.md`, an inbox with `draw`): the plot, the places of the nodes and those of the settlers come from its digits and from nothing the claimant
says. Name and key are not in it but as the sender's order: over 6,000 draws in one World and over names and keys chosen on purpose every plot comes as often as another (chi square 25.7 of 23 degrees). Whoever signs cannot know the lot; **the author of the block that applies the message can**, and may leave the message for another
block's author or time a claim of its own (`docs/DESIGN.md`, "Placing a newcomer", accepts that). A message refused or lost can be said again by anybody (`again`): none was applied, so this gives no second lot.

**How it begins**: the 23 nodes of the game's START scattered by its rules (1.5 from the edge, 4 from the stockpile, 1.6 from each other, up to 80 tries each and 90 in all), 10 wood, 6 stone, 4 fiber, 50 food, three settlers around the stockpile on free cells. Two things differ from the game: places are whole
1/10,000 of a unit; and a settler whose place a node covers stands at the least distance from the stockpile, where the game looks for the nearest free cell. Bounded: the dearest lot there can be (22 nodes placed at once and every other of the 90 tries failing at the last node looked at, in a full World in which every name asked for is taken) uses 55,800 fuel of the message's 60,000. Of a million lots drawn at random the median needed 32 tries and none more than 59.

**The nodes of the wild nearest the plot change keeper.** `chain.wild` keeps them until the land has begun, for ever if that turn never comes, so at every block a node has one keeper and those who dig there are answered. How it goes:

| Block | The land's turn | `chain.wild` |
|---|---|---|
| c, the first turn | writes `begin {at: c, till: c + 5}` and does nothing else | grants in c as ever |
| c + 1 to c + 5 | the first turn in one of them **takes over**: the nodes as the last block left them, with `taken` put in, the blocks at which they grow again turned into its ticks, and `owed/` copied | grants nothing of them |
| from the turn on | keeps them | never grants of them again: `chain.land.<participant>/turn` exists |
| after c + 5 with no turn | a new call from c + 11 on | grants again from c + 6 on |

An ask that `chain.wild` refuses meanwhile is not lost: its land says it again for 20 blocks, and finds the new keeper by `chain.claims/holders` and that land's keys. Node and unit numbers of a claimed land are `n<plot>.<k>` and `u<plot>.<k>`, k above every number the wild near it has had. Walls, stations and plants that neighbours built into the
wild since the setup are put into its walk grid; its own are read by neighbours from its first turn on. Units, heaps and raiders of others on the plot stay as they are.

**Attacks** (`lands-claims.test.js`, `lands-claims-hand.test.js`): many keys in one block: the first applied has its lot, the others are refused at 3,400 fuel. Steering: above. **Strangers' orders** can fill `chain.claims`' 500,000 fuel of a block with some 145 refused claims, or with five of 200,000 characters (a refusal costs about 0.5 fuel more for each character sent), as with every rule that takes orders; a claim itself
(125,800, most of it the message) then waits. Its message has a part of its own and cannot be held out. One who never takes a turn holds the plot and stops nothing. A claim beside lands at war changes nothing of theirs but what is said above.

### A land is given up

Row 12b. The rule is the game's (`rules.js` `AWAY`): who stays away longer than **1,800 blocks (30 minutes)** loses a land on which no station stands and no part has health, **604,800 blocks (7 days)** one with any. `chain.claims` looks once in 60 blocks, by itself: its seed says `every: true` (`CHAIN.md`),
so no order brings it on and none keeps it off. Absence is counted from the last block in which the participant's **own** turn was done (`pace.awake`); of a land that never began, from the block of its claim or of its last call for a turn; of a land of the setup never before the World was sealed (`open`). An enemy's turn and refused orders do not count.
A turn in the block of the decision comes too late: the rule runs before the orders. A full World frees nobody sooner.

```js
reader.closing();        // [{plot, who, at: the block of the decision, away: blocks without a turn before it, shut: the block from which the land is closed, or null}]
reader.gaveUp(who);      // what became of the last land of a participant without one: {plot, at, away, clearing: true while it cannot claim yet}, or null
```

The game tells nobody in words that a land was given up, so there is no notice: a page shows `gaveUp`, and the land's own turn answers `why`: "your land was given up in block N, after M blocks without a turn of yours: claim another", while the plot closes and after, until somebody else has lost that plot too.

**A program writes its own keys alone, so each keeper clears its own**, told by a message of `chain.claims`. No answer is waited for: `chain.claims` reads the keeper's keys, and says it again two blocks after the last until they show it done. So a message refused, late or lost, a full block or a run of the rule that found no room only delays.

| Step | Who | What | Done when |
|---|---|---|---|
| 1 | `chain.claims` | the plot leaves `holders`, the participant `of/`: from the next block on nobody finds a land there and nobody can order for it. `closing/<plot>`, `gone/<participant>` say so; the names stay, so the plot is not drawn | at once |
| 2 | the land (`hits`) | `turn` and `seen` go, in one run | `turn` is gone |
| 3 | `chain.wild` (`back`) | takes the nodes of the wild nearest the plot with amounts and regrowth, what messages took of them put in, then `owed/`, what the land granted and nobody took yet. The nodes of the plot's own ground end | `back/<plot>` is [the block of 1, as many as there are plots] |
| 3 | `chain.market` (`shut`) | the plot's offers end with what they hold (`sim/market.js` `dropPlayer`), with its requests, records and titles; offers of others addressed to it end, goods and storage given back | `shut/<plot>`, the same |
| 4 | the land, `chain.plans` | all their keys, some a message; a blueprint somebody bought and has not taken yet stays for the buyer | the land has no key, the collection no `sizes` |
| 5 | `chain.claims` | the land's beginning, its names. The plot is free, and its last holder may claim | 2 to 4 are done, no message of them waits, and 20 blocks have passed since 2, the most an effect lives |

One closing takes 23 blocks, 20 of them the wait of step 5; 24 at once 41, and 92 when every land has every key it may have. Four messages a block leave `chain.claims` at the most.

**While it lasts.** Till `back` is done `chain.wild` grants nothing of those nodes (an ask is said again for 20 blocks, as at a claim), what the old land granted is read nowhere (`chain.world:closing`), and the reader's `keeping(plot)` says under which keys they are. So at no block has a node two keepers, and no good is made. An offer to the plot is refused; an accept that comes when the offer is gone is paid back;
a request still open when its addressee went ends as "the land it was addressed to was given up". What was sold, paid or granted to others is theirs.

Between the decision and step 2, a block or two when no message is lost, what others say to that land is refused: it has no plot any more. They say it again, a blow for ten blocks, an ask for twenty, to whoever keeps then what they ask for.

**What ends with the land**, as in the game: its units wherever they are, with what they carry, its stock, heaps and shots. (The game leaves heaps lying; here a heap is its land's key.) Units of others that were on their way to raid it go home, and so do they when the plot has a new holder: the order keeps the block of the claim it was given under (`at`, `chain.claims/from/`). Units that dig at nodes of its own ground find none once `back` is done, and give up; those that attack a unit, a wall or a station of it stand idle from step 2 on.

**Others at its nodes of the wild** keep their orders, as in the game: while `chain.world:closing` says so, a unit whose node no keeper has waits where it is (`land.era` `spot`, `off`), some three blocks, and then walks or digs on. A new order to such a node is refused in those blocks, for nobody keeps it.

**The next holder** gets nothing of the last one's. Numbers of units, nodes, parts and stations go on above the last holder's (`last/<plot>`; from 1,000,000 on they begin anew, long before the 1,048,576 at which a unit's would be refused); those of offers are above by themselves, since a request's number holds its block. Its `got` begins at the block it begins in, so what others granted to the holder before is nobody's.
`lands-absent-next.test.js` compares such a land, claimed by another or by the same participant, with one on a plot nobody ever held: every key of every program is the same for 1,000 ticks.

**What stays** in the state when a plot is free: `chain.claims/last/<plot>`, `chain.wild/back/<plot>`, `chain.market/shut/<plot>`, one each a plot and written over the next time; `chain.wild`'s nodes and `owed/`; what other lands granted to the last holder, till they next grant to that plot; and texts that wait for a buyer, whose authors `chain.claims/papers` lists: twelve of them are looked at each minute, and
a text goes when its buyer has it or holds no land. After 80 blocks of claims and closings and after 320 the state has the same keys but these (`lands-absent-rounds.test.js`).

**What it costs.** A block in which nothing is due 486 fuel; a look at 24 lands 8,900; a run with a plot closing 101,800 at most, with 24 crammed ones under 440,000 (it leaves 60,000 for a lot drawn in the same block). A message 21,600 at most of 24,000. A land's own turn pays nothing: `MEASURE.md`.

**Attacks** (`lands-absent-attacks.test.js`).
- *Orders against a closing*: 3,264 orders of strangers to the programs it needs changed nothing: messages and the rule come before orders, from fuel no order can use. Full inboxes of the two keepers neither: `chain.claims` has places of its own beside the most that 24 lands send.
- *Keeping somebody's turn out of blocks until the land is given up*: a participant's first waiting order goes before all that arrived later (`src/node.js`, "THE TURNS"), so the blocks must be filled by orders of **other keys that came before it**, for as long as the land may be away. By that rule and the sizes of row 9d4, reckoned and not played: for a land without buildings 33 orders of 480,000 fuel a block, some 59,000 keys, or seven of the longest text, some 12,600 keys and
  as many texts of a megabyte waiting at the author; for a built one 336 times as many. One turn that comes through begins the count again. A key costs nothing, so this stays open with the price of keys (`BACKLOG.md`).
- *The author of a block* may leave out a participant's orders, and nobody refuses the block. On chain version 8 the one author of all blocks could have any land given up so; on version 9, where the lands write by turns, all who write in 1,800 blocks would have to. It cannot bring a closing on sooner, nor choose the plot's next holder but as said under "The lot".
- *One turn in 30 minutes* keeps a plot, and seven days one with a single wall: allowed, as in the game.
- *A land that fills its keys*, or twenty offers of every kind of goods addressed to it, makes the closing longer: 92 blocks for 24 such lands at once; about two blocks an offer with twenty kinds of goods, 56 for nineteen of them, so by that rate some 15 minutes if all 23 others have twenty each. Nobody but the plot waits for it.

**Not in this row**: giving a land up by an order (the game has none); ruins and lost knowledge (`docs/DESIGN.md`).

### Names

A player's name is canonical and the only one of its spelling, large and small letters alike (`sim/world.js` `cleanName`, `_uniqueName`): control characters go, blanks become one, cut at 20, " 2" behind a name that is taken. It is settled when the lot is drawn, or by `rename`. A land has a name (40), a description (300) and a colour,
"Ada's land", "" and its plot's colour to begin with.

```js
lands.rename(plot, { player, name, description, color });   // an order of its holder to chain.claims, entry rename; what is absent stays. All or nothing, once in 60 blocks
reader.info(plot);    // {name, description, color, at}
reader.player(plot); reader.plotOf('ada'); reader.playerOf(participant);    // the player's name; its plot, or -1; the name of an author of blueprints
reader.offers({ of: 'Ada', to: 'Ben' });    // plots or players' names; each offer has seller and buyer
unitName('u7.312');   // of notices.js: a settler's or a dog's name (kind 'animal'), from its number: no key holds one, so two of a land may be namesakes
```

A name, description or colour that is no text is refused by `lands.js` `claim` and `rename` in the game's words, before anything is signed; the language cannot ask a value's kind, so a raw order with `{name: 5}` is refused with the interpreter's ("len needs a list, a record or a string"). The other refusals are the game's (`setLandInfo`): "name must not be empty", "name is too long (41 chars, max 40)", "color must be a colour like \"#ff8800\" (got ...)"; and "Names change once in 60 blocks; yours again at block N.". **Whatever a player chose is data.** `chain.claims` keeps it as a value alone, never in a key or a field's name. Show it as text; hand it to an AI marked
as another player's words. A name of 20 can end in half of a pair of UTF-16 units, as in the game.

### Notices

What the game tells a player ("Your land is under attack!") is no state: nothing in a later tick depends on it. **`notices.js`** reads it out of what a land's keys say after two blocks, a pure module for a page, a helper or a test:

```js
let memory = {};                                                             // the game's pauses: a page's own
const before = reader.told(plot);
// ... the next block ...
const r = noticesOf({ memory, before, after: reader.told(plot), orders });   // r.list: [{key, text, tick}]; memory = r.memory
```

`orders`: its own of that block, [{entry, input, result, lost}]. Texts, pauses and names are those of `rules.js`. On the 13 recorded situations of work and of gathering abroad 237 of the game's 238 notices are here with the same text, at most 17 ticks later at ten ticks a block, some up to 6 sooner, since a load or a raider
walks in legs. (`lands-notices.test.js`, with scenes for what no situation shows; `lands-notices-work` and `lands-notices-long`, the situations.) An order of any form is passed over when it tells nothing.

| Notice of the game | Here | Not here, or otherwise |
|---|---|---|
| under attack | a blow heard, on units on the ground, parts or stations | a block after the blow, for blows are messages; one that only strikes a unit abroad tells nothing, as in the game |
| raided: goods | what went from the stockpile and from offers | one or two blocks later. Of raiders in one block, and of stock and offers in two, the first alone (the game's pause of 5 s) |
| X died, of hunger, thirst or by a blow | each of `dead` | a land keeps eight: of more in one block the last eight |
| X collapsed; X is dying of hunger, thirst; no food; no water; stockpile full | as the block left the unit | up to ten ticks later; "no water" later still for a unit on its way to eat, told only when its care turns to drinking (136 to 145 ticks, on a land without a pond). What begins and ends inside one block is not seen. In `hunger` one settler collapses in the game and not here: the order that sent it away came a block later, and it had lain down |
| better tools for X; that land is under truce (target, raid, node) | an order that ended so | a truce here is 120 blocks without a turn. An order refused when given has its refusal, no notice |
| part of the refund was lost | what `chain.build`'s reading `lost` says when the order is signed (`lands.lost(plot, order)`) | not when the caller did not ask; what falls in later blocks without room is not told |
| a wanderer arrived | a settler in a land that had none and recruited none | another number and so another name than the game's |

In war (`guard-raid`, `ballista`, `dying`, `busy`) the texts are the same for the same event; who dies in `busy` differs, as "Beside the game" says, and so do 8 notices of 48 there. A page that misses blocks tells late, never falsely; one that forgets `memory` may tell once more.

### The page and the player's AI

Row 12c3. What a tab needs to show the World of the chain as today's page shows the game, and to play it by today's commands and 23 tools, as pure modules: the same in Node and in a browser's worker, no DOM, no clock, nothing random, nothing of `sim/`, `client/`, `server/` or `helper/`. What they need of the game's numbers and words `numbers.mjs` writes into `game-rules.js` (`--check`). They read a World by `get(key)` alone.

| File | What it is |
|---|---|
| `page.js` | **the state as messages**. `Page`: `open()` gives `welcome`, a full `state` and `chain`; `block()` the ten `state` of a block and then `plot`, `nodes`, `hp`, `land`, `market`, `event`, `chain`, each only when something changed, as `SPEC.md` has them. `WorldView`: the same things read one by one. `Mirror`: what a client makes of the messages |
| `orders.js` | **commands and calls as orders** of the land's key: arguments looked at as the game does, then `land` entries in the chain's units, or an answer at once, or a refusal. A call too large for one order is a job of several |
| `tools.js` | the 23 tools by name, their answers, `INSTRUCTIONS`; what other players wrote only as `{untrusted_text}` |
| `words.js` | what a program's refusal says to a player: one table |
| `seat.js` | **the seat**: what the land's key signs for each block, in what order, and which answers are due |
| `differences.js` | what is not the same as in the game: data, printed below |
| `game-rules.js` | made by `numbers.mjs`: the game's rules, market, texts, tools and notes as they are true here |

**The page shows the block it holds, never a guess.** Between two blocks a unit goes the way its land wrote down (`drawn`); all else of it changes at the block's end. A block missed, a copy or another branch gives a new `welcome` and a full state: nobody saw what happened meanwhile, so no event is made up. What the chain does not keep the page counts: the player's `stats`, the way units look, the pauses of notices. That is `page.memory`, one value to save as JSON and give back, under 20,000 characters. (What was counted in blocks that a branch then left stays counted.)

**What an order answered** `src/node.js` tells whoever listens (`node.listen`): of each order of a block it ran, its own or another's, `{hash, signer, ending, reason, result, text}`; of a branch, the orders left behind and the last 128 blocks of the new one; of a copy, only that it is one. It is in no block and no digest. The page never works out from the state what an order must have answered.

**Asked first.** Before anything is signed the order is run in a box that reads through the node's state and keeps what it writes to itself (`lands.js Asking`): nothing is copied. On a land of 450 parts it takes 0.5 ms for an order to units or an offer, 4 for 40 parts, 12 for 150 (MEASURE.md). A call for 200 parts is first asked whole, piece after piece, with the goods the land has. The orders under way are counted in it, so ten calls at once cannot spend the same wood ten times; an order whose call was answered, as after 20 s, is not, for it may be lost.

**The seat signs, in this order**: its land's turn, which nothing that waits can hold back; what its player asked, in the order asked, as many a block as 118,000 fuel lets (a call of many pieces lets newer ones go between); then what nobody asks for and somebody must: a claim's second call, taking the blueprints that were bought, the turn of a silent land that this one fights, what still falls on a silent land. **Each call is answered once**: at once (what reads, dry runs, what the head refuses), from the block, after 20 s, or when its order was dropped or left behind, with words that say whether it may still be applied. After a branch or a copy the answer to a large call says what the state shows of it, not what was counted before. Of several orders on one offer each has the market's own answer to it. A call of several orders can outlive its page: whoever has the seat stores `seat.kept()` before it signs what `seat.next()` gave, and hands it to `seat.again(kept, now)` when it opens anew, once no order signed before waits any more.

```js
import { canon } from '../src/canon.js';
import { orderHash, signOrder } from '../src/chain.js';
import { Seat } from './seat.js';

/** The player `me` ({pub, sign}) at a node of the World that is made. page(message) shows one, reply(answer) answers a call, now() is the second. */
export function sit({ node, me, texts, memory, page, reply, now }) {
  const seat = new Seat({ get: (k) => node.read(k), memory, texts, who: me.pub }), give = (answers) => answers.forEach(reply);
  let last = Promise.resolve();
  const sign = () => (last = last.then(async () => {
    const { answers, orders } = seat.next(now()); give(answers);
    for (const { key, program, entry, input } of orders) {
      const order = await signOrder(me, node.genesisHash, await node.nextSeq(me.pub), { kind: 'call', program, entry, input: canon(input) });
      seat.signed(key, orderHash(order)); const sent = await node.submit(order); if (!sent.ok) give(seat.dropped(key, now()));
    }
  }));
  node.listen((what) => { const { states, messages, answers } = seat.heard(what, now()); [...states, ...messages].forEach((m) => m && page(m)); give(answers); sign(); });
  seat.open({ genesis: node.genesisHash, hash: node.head.hash, height: node.head.height }).forEach(page);
  return {
    call(id, what) { give(seat.call(id, what, now())); return sign(); },      // {t: 'craft', recipe: 'plank'}, or {tool: 'craft', args: {recipe: 'plank'}}
    second() { give(seat.late(now())); },                                     // once a second: a call may not wait for ever
    memory: () => JSON.stringify(seat.page.memory),
  };
}
```

`texts`: the nine programs by name, as `Lands` takes them. The states are ten ticks: a page shows them a tenth of a second apart. Before the World is made (its first blocks) there is nothing to open.

**What is not the same as in the game.** `lands-beside*.test.js` play a World of the old game (as it was recorded) behind its own host and one of the chain with the same calls and compare every answer and every message; what differs must be here (`differences.js`), and each line must be shown by a case, which `lands-page-list.test.js` holds. **Bold**: a player would call it worse.

| | In the game | On the chain | Why |
|---|---|---|---|
| ids of units, parts, stations, nodes, offers and heaps | "u12": a letter and one count for the World | "u3.12": a letter, the plot of the land that made it, its count; an offer is "3.12", a blueprint "12" | each land counts its own |
| `you.id`, `ownerId`, `sellerId`, `playerId` | "p1" | the public key of the participant, 64 digits | no other name of his is one that nobody else can take |
| `you.aiSecret` | a secret for the player's AI | null | what everybody holds keeps no secret; an AI is linked to its player's tab |
| `name` of a unit | drawn by chance | the same names, by the number in the id | a land does not keep a name for each unit |
| where a new unit stands when no place is asked | a free place near the stockpile, by chance | a free place near the stockpile, by the unit's number | a program has no chance of its own |
| `createdAt` of an offer | seconds of the World | the number of the block that took it | a block is a second, and the chain keeps nothing finer |
| `angle` of a unit | the way it goes or what it strikes, kept | worked out by each page from the way it saw the unit go, 0 till then | a land does not keep where its units look |
| `needs` in the `state` messages | small changes with the full frame every 10 s | with the block | a page is told what the block says |
| `regrows_in_s` of a fruit bush | the seconds left, rounded up | the same, or one second off | the game counts down in fractions, a land in ticks |
| **the way of a unit that leaves its land** | searched whole, through all lands | in legs: to the edge of what its land knows, then on. It may take another way and arrive some seconds sooner or later | a land knows the ground of its neighbours as the last block left it, and no farther |
| `order.target.plotId` of an attack | there when it was given | always there | an order goes to the land it is against |
| `sellerName` and `to` of an offer and `author` of a blueprint, after a player changed his name | the names when it was made | the names now, "?" for an author who holds no land | an offer and a blueprint keep the participant, not his name |
| **`get_rules`, the INSTRUCTIONS and the descriptions of the tools** | orders at once; a truce after 60 s | what is true here: an order takes effect with the next block, a large call in several, names once in 60 blocks, a truce after 120 s without the player's tab | the rules of the chain (README.md) |
| a command with a name nobody knows | no answer | "Unknown command." | every call has its answer |
| the same id twice in `part_ids` of save_blueprint | the part is in the blueprint twice, and paid for twice when it is placed | once | two parts in one place serve nobody |
| a blueprint in which a part stands before what holds it (its first support was taken away before it was saved) | refused wherever it is placed: "is not supported" | placed: what holds a part goes first | the first pieces of a large blueprint must stand by themselves, so it is put in order anyway |
| a call with several faults | names the first part that has one | may name another part first | the land looks at what stands in the way of all parts before it asks what holds them |
| **when a command or a tool is answered** | at once | with the block that holds its order, a second or two; after 20 s without one the answer says that it may still be applied. What reads, a dry run and what the head already refuses are answered at once | an order counts when a block has it |
| calls that wait for their answer | no bound but the host's flood limit | 200 at most; the next is refused | a block takes as many of a land's orders as its fuel allows, and the others wait in the order given |
| **a call for more parts than one order can take (40 on a free land, fewer in a fight)** | whole or not at all | tried whole first, then a piece a block. If something changed meanwhile and a later piece is refused, the first ones stand, and the error says which, their cost and why | a block has fuel for so many parts, and taking back what stands would cost half of it |
| **an answer, and what the page showed, after the World went on from an older block** | does not happen | the page is told everything anew; an answer already given is not taken back, and one that waited says that its order may still be applied | two blocks may be written at once, and one of them is left |
| **the goods of a trade** | with the answer | the buyer pays and is answered with the block; the goods come to both with their next turns, a second or two later, and to one who is away when he is back | each land writes its own stock alone |
| **the refund of a call that removes more parts than one order can** | half of all of it, rounded once | half of each piece, each rounded | each piece is an order |
| goods dug outside one's land, and what a node there has left | at each stroke | a block or two later, with the answer of whoever keeps the node | two lands may dig at one node, and one of them decides |
| what rested on a thing that was destroyed | falls at once | a small one with it, a large one piece after piece over some seconds | a block has fuel for so many parts |
| **the events `hit`** | one a blow | one a block for each unit, part or station that was struck, with all it lost | a state says what health is left, not how often it was struck |
| **arrows and bolts on their way** | every one, tick by tick | those in the air when a block ends, and within the block those that struck a unit; one that misses, or strikes a building within its block, is not seen | a state holds what flies at its end |
| the notice "Your land is under attack!" | pauses 20 s after each time it is said | the same pause, counted from the block that brought the blow: in a long fight one more or one less | a blow from another land is told a block after it |
| who dies in a fight of many | units strike in the order of the World's list | each land plays its own second and then hears of the blows: another unit may die, a second sooner or later | lands play side by side, not one after another |
| **`stats`: kills, losses, goods raided** | since the player joined | since his page first looked, kept by the page: gone with the browser's store, and nothing counts while no page is open | the chain keeps no history of a land |
| a land given up | nothing is said | a notice when its player is back: how long it was without him, and that he can claim another | he must know what became of it |
| **join, the first time** | a land at once, while there is one | those who ask get theirs one after another, each plot drawn by lot; a land is ready some seconds later, and until then calls are refused with that | a plot is drawn by a number nobody knows when he asks (README.md, "A land is claimed") |
| **names, the description and the colour of a land** | changed at any time | once in 60 s, the player's name with them; a set_land_info with one of them is refused whole meanwhile | all lands read them, and a change costs every page |
| the events `join` and `leave` | when the page connects and closes | when the land has its turns again, and after 60 s without one | the chain knows of a player only by the turns he signs |
| **a player who is away** | his land goes on; truce after 60 s | his land stands still, unless an enemy who fights it asks for its turns; truce after 120 s | nobody else signs for a land |

And 24 refusals say the same in other words (`SAID` in the same file), most because a program does not say at which place or how many.

### Beside the game

`lands.test.js` runs the 24 lands of `start`, `gather`, `craft`, `hunger` and `long` beside the old game (as it was recorded) with `game-lockstep.js`: every tick, positions within 0.01,
all else equal. The limit of 16 searches a tick, which the game shares among all lands, is lifted there and each land's own
stays. A land that parts is dropped from its tick on, and the test checks the cause for the unit that differs:

| Situation | Lands that part | Cause |
|---|---|---|
| start, craft, hunger | none | |
| gather | 24 (tick 2), 21 (tick 622) | two paths of equal length: rounding picks the other |
| long | 17 (tick 402) | the same |
| long | 23 (tick 578), 14 (tick 1,075) | a unit within the position's rounding of a reach: it arrives a tick apart |

**The seven situations with fights** (`lands-fights.test.js`, `lands-raids.test.js`, at a tick a block; `lands-goods.test.js`, at ten). Equal: who dies, of whom; what is destroyed; what is seized; the stocks at the end, but as the table says. The test finds a cause for each unit
that parts from the game's and fails when there is none: a blow heard a block later, a way in legs, a foe seen a block old, the World's one queue of searches, a blow from one that parted. It keeps a ledger of blows: each struck is applied once. Three faults put in on purpose make it fail.

| Situation | Later or sooner by, at a tick a block | At ten | What ends otherwise, and why |
|---|---|---|---|
| gate | 0 | 0 | nothing |
| dying | 4 | 20 | nothing |
| ballista | 1 | 87 | nothing |
| ruin | 1 | 16 | nothing |
| guard-raid | 15 | 52 | at one: the guard u524 lives and the dog dies in its place, for it saw another raider first |
| raid-work | 34 | 17 | the hunter's arrow meets the other settler, u579, who dies too; 13 food less in stock |
| busy | 41 | | u850 dies and not u849, u985 lives, and land 3 is raided by 4 once more: 24 lands meet at once, and who strikes first differs. At ten ticks 15 or more of the game's deaths are the same |

### What is left

- **What a fight costs** (no row's): walking, work and blows are still stepped every tick, and a fight is what costs most: two lands of 10 at each other do 4 to 5 ticks a block, not 10 (MEASURE.md), most of it lines of fire and shots.
- **Room**: 524 characters are left in `land.era`, 4,813 in `world.era`, 10,210 in `build.era`, 27,137 in `works.era`, 28,284 in `claims.era`, 34,939 in `market.era`, 51,317 in `plans.era`, 57,855 in `wild.era`. In `land.era` there is room for a call or two. A change of a test or a rule to a land's keys must leave `turn.rest` empty, or the next turn may be a quiet one that does not see it.
- **Of building**: 40 parts an order, not the game's 200; drawing it is row 20.
- **Row 12c6**: the move of the game onto the chain. A World makes itself (row 12c1) and its lands write its blocks (row 12c2); what a page and an AI need of it stands in modules (row 12c3, "The page and the player's AI"), one tab plays it (row 12c4; `../README.md`, "The World in a tab"), and so do several people together (row 12c5b; the same file, "Several people in one World"). The move is still to come.
