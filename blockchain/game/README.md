# The game as programs: movement, combat, work and needs

Delivery 7 of `blockchain/CONTRACT.md`: the rules of today's game written in Era, outside the game, with the game's own
behaviour as the reference, and the time of a block measured in the three engines ([MEASURE.md](MEASURE.md)). The first
part built movement and combat (`sim/units.js`, `sim/nav.js`). The second part built the settlers' work and needs:
gathering, hauling, the needs and their care, crafting, the weapons a land gives, and the loot dropped at a death
(`sim/units.js`, `sim/needs.js`, `sim/world.js` craft). Building with free-form parts and the market are the third
part. The game is not changed; `blockchain/src` imports nothing from it.

| File | What it is |
|---|---|
| `game.era` | two programs, split at the line `// ==== chain.land` (`load.js programsOf`): a source holds at most 65,536 characters, and the two together do not fit one. **`chain.game`** (Era version 4 since delivery chain-era-v4: its paths searched by the box's `path`, the fuel it has left read by `fuel()`, its doubles the box's decimals `fcmp`, `fadd`, `fsub`): the tick (`main`, a rule of all that runs at every block), a path as the tick plans it (`view route`), the integer maths and the decimals for the tests (`view math`). **`chain.land`** (Era version 4): a land's order (`order`), its craft (`craft`), its weapons (`equip`), and the world written once (`setup`). The functions both need are the same text in both. |
| `move.era` | the move order written as an event (`chain.move`): ordered, arriving, asked where it is; for the measurement |
| `numbers.json` | every number of the game the programs read. `numbers.mjs` generates it from `sim/rules.js` and `sim/config.js`, and from the private constants of `sim/units.js`, `sim/needs.js`, `sim/nav.js` and `sim/world.js`, each read from its source by a pattern that must match |
| `load.js` | the programs run in the box exactly as the chain runs them (`GameWorld`: blockStart's options, the chain's state store and digest); no game import |
| `chain-game.js` | the same on nodes of the chain: a genesis whose seeds are the two programs, the tick's version that runs at every block put in force by a vote of all |
| `situations.mjs`, `record.mjs` | the situations built in the real game, headless, and the tool that records them: the first part's six as fixtures in `blockchain/test/game/`, the second part's six recorded again when a test needs them, with their digests in `blockchain/test/game/work.json`. These two files import the game; nothing else here does |
| `measure.mjs`, `measure-core.js`, `measure-worker.js` | the measurement (`npm run chain:measure`, `--quick`) in Node, Chromium and Firefox |

```bash
node blockchain/game/numbers.mjs            # numbers.json from the game (--check: fails unless it is what the game gives)
node blockchain/game/record.mjs             # the fixtures and digests of the situations (never rewritten; --check; --out DIR)
npm run chain:measure                       # the tables of MEASURE.md in the three engines (~8 min); --quick: Node, a few ticks
node --test blockchain/test/game.test.js    # the first part: numbers, maths, the six replays, three nodes, the walk grid, liveness
node --test blockchain/test/game-work.test.js blockchain/test/game-needs.test.js blockchain/test/game-long.test.js
                                            # the second part: numbers, doubles, six replays beside the game, isolation, liveness
node --test blockchain/test/paths.test.js   # the box's path search against a plain one, its line of sight against BigInt
```

## The scale (integers only)

Era has integers only; the game computes on floats (`sim/dmath.js`). The programs keep:

| Quantity | Unit | Largest error against the game, measured |
|---|---|---|
| position, length, distance | 1/10,000 of a world unit (the world is 1,920,000 wide; a square of a distance stays below 2^53) | a unit's position at every snapshot of the six recorded situations of the first part: 0.0043 of a unit (stated bound 0.01); a distance is the floor of the exact square root, less than 1/10,000 below the game's `dhypot` |
| a unit's health, hunger, thirst and tiredness, the time of a harvest under way and of a meal | the game's own double, kept as [m, k] = m / 2^k with m from 2^52 below 2^53 (0 is [0, 0]): added, subtracted and compared in integers with the rounding of IEEE 754 (to the nearest, ties to even), since Era version 4 by the box's decimals (Era functions before: the same world after every block) | none: equal, bit for bit, at every tick of the six replays of the second part (`game-lockstep.js`), and on 6,500 pairs of doubles against JavaScript's own (`game-work.test.js`). A threshold is crossed at the game's tick: with the exact rationals hunger reaches 0 one tick earlier than in the game (6,000 against 6,001 ticks from 100) |
| a part's or a station's health | 1/1,000 of a point | equal (damage is whole thousandths) |
| time | ticks (0.1 s) | none: each duration of the game is the number of ticks its own float sequence takes (`numbers.mjs` countDown, countUp, countReach): a cooldown of 1.0 s lasts 11 ticks, a meal's time and a harvest's are the doubles themselves |
| a walk's step with needs low | 1/10,000, the game's `speed x 0.7^n x dt` rounded | below 1/20,000 a step; exact but for three needs low (1,200.5 rounded to 1,200) |
| a shot's flight | sub-steps | none: the sub-steps it lives are counted from the game's float sequence, by weapon and target |
| cos and sin of a rotation | 1/100,000,000, from thousandths of a degree | below 3e-8, exact at multiples of 90 degrees |
| a path's cost | 1/1,000,000 of a cell (diagonal 1,414,214), f = 1000 g + 1001 h (the game's W = 1.001) | equal ordering, but exact ties: see "Where the programs cannot match" |
| the walk grid | cells of 0.5, 5 bits a cell (0 free, 1 solid, 2 + plot: that plot's gate) | equal, cell for cell, at setup and after a wall falls |
| goods (stocks, loads, nodes, loot) | whole items | equal at every tick of the replays |

## The state

Under `game/`, every key written by `setup` (the list is at the top of `game.era`): the numbers; the lands' owners and
stockpiles; each land's units (`game/u/<plot>`), parts and stations (`game/b/<plot>`) and stock (`game/s/<plot>`: `c`
its storage, `s` its goods); the blocking nodes and the walk grid in 3,072 tiles; the nodes with their goods by region
(`game/r/<k>`, the cell k of the plots' grid with the wild strips beside it; `game/ni` a node's region). It also holds
the water each land may drink from (`game/wt`: its ponds, its wells, then the ponds outside every land), the loot, the
shots, the path queue, the world's largest sizes (`game/lim`) and where the tick in progress stands (`game/cfg`,
`game/at`). A unit holds `id`, `n` (its number), `k` (kind), `p` (plot), `x`, `z`, `hp` (a double), `nd` (its needs,
doubles, in the order hunger, thirst, tiredness), `cy` (what it carries), `w` (weapon tier), `o` (its order), `s`
(state), `cr` (its care under way, `{}` none), `cc` (each need's wait before it is looked after again), `ch` (the wait an
order puts on care), `hv` (the time of a harvest under way, a double), and the timers and path of the first part.

## How an AI gives each order

Every call is a land's: on a chain, `{kind: "call", program: "chain.land", entry, input}` signed by the land's
participant. `caller()` must own the plot and every unit named, so a land acts only on itself; any other call is
refused (214). Coordinates are world coordinates in 1/10,000 of a unit: a land's corner is at `(12 + 36 col, 12 + 36
row)` units, its stockpile at its centre unless moved.
- `order {plot, units: [id, ...], order}`, 1 to 100 units: `{type: "move", x, z}`, `{type: "guard", x, z}` (a
  ballista guards where it stands), `{type: "gather", nodeId}` (a node of the world: a tree, rock, bush, reeds, clay
  pit, sand patch, a vein; not water; the land's tools must reach the node's tier), `{type: "raid", plotId}` (another
  owned land), `{type: "attack", target: {kind: "unit" | "part" | "station", id, plotId?}}`, `{type: "home"}`,
  `{type: "idle"}`. A unit that cannot take it is skipped (a ballista moves never, a dog stays on its land, gathering
  and raiding need a unit that carries); none taking it is refused. An order breaks off a care under way, and needs
  above 0 then wait 25 s.
- `craft {plot, recipe, times}`: a recipe of `sim/rules.js` RECIPES, 1 to 1,000 times. It is made at once from the
  land's stock into its stock, as the game makes it. It needs the recipe's station on the land, the goods, and room in
  the storage when it makes more than it takes.
- `equip {plot, unit, weapon}`: `"bow"` or `"crossbow"` from the stock to a settler on its land, or `null` to put the
  weapon back (with room in the storage).

## How the tick is a rule

The tick (`main`) is called by the chain at the start of every block (signer and caller `chain`). It reads what it
needs, runs up to `game/cfg` n ticks in the game's order, as many as its share holds ("The fuel of a run"), and writes
back the lands that changed. Each tick runs the paths of the queue and every unit by its number. A unit's tick goes:
its timers; its needs' decay, the damage of hunger or thirst at 0 and death; healing at home; traps; a collapse; loot
picked up; a need at 0 looked after even in a fight; defence, guard duty and retaliation; the care of a low need (to
eat at the stockpile, to drink at the nearest pond or well, to sleep in a free bed or by the stockpile, a collapse where
it stands); then its order. The gather order walks to the node, harvests at the interval its land's best tool gives,
takes the nearest node of the kind when one runs out, waits by a bush that grows again, and hauls the load home into
the stock as far as the storage holds. A raid takes what the raider can carry of the other land's stock, the most
valuable first. After the units come the shots, and the loot that ages out of the world. A node that runs out grows
again at the start of the tick the game gives it, read when it is next looked at. On a chain the genesis seeds both
programs, and a vote of all puts the tick's version that runs at every block in force (`chain-game.js`); its share of
a block's fuel is a parameter of the genesis (`makeGenesis(..., {blockFuel, ruleFuel, ruleShare})`).

**Stubs of what is not in this part**, read but never changed. Building is the third part: parts and stations are
fixed but for their destruction (a crate destroyed lowers its land's storage, `game/s/<p>` c, as the game's
storageCap does; a destroyed well stays in `game/wt` and is skipped when a drink is planned); no planting or removing of nodes; no collapse of parts that rested on a destroyed
one; no moving of a stockpile. The market is the third part too: no escrow, so a raid seizes none. Also left out: no
recruit, no dismissing, no wanderer (the recordings fail if a unit comes), no truce (the recordings keep every owner
online and fail if a land enters truce), no notices or counts of kills, no angle (display only).

## The fuel of a run

A rule that runs out of fuel changes nothing (`rules.js blockStart`), and the next block would start from the same
state: the world would stop for every land, for good. Until Era version 4 the box gave a run no way to read the fuel
it has left, so the tick counted its own work (`w.f`) by stated bounds above what each piece spends and stopped where
the count would pass its share, about twice what it spent. Since delivery chain-era-v4 it reads `fuel()`: it keeps
apart what writing the state back may cost (`w.res`, and the tick's own work until the tick ends), and begins a piece
only when that and the piece's stated most are within the fuel it has left, so it never begins a piece it cannot pay
(the study's six replacements, `blockchain/study/scale/engine/lib/variants.js`; the result's `f` is the fuel spent when
the writing back began and what was held for it). The stated bounds stay, for the most of each piece:

- **The bounds** (`numbers.mjs` ERA and FUEL, written into `game/num`) cover a path search (the box's search pays
  what it spends, which never passes what it is given) and all the rest. That includes reading and writing a unit by
  what it holds (a care under way, each kind it carries), with room held when a care begins or a kind is added in the
  run. It also includes a unit's tick, its needs' decay, a plan of care, a water source and a bed looked at, a tick
  of care or gathering, a region of nodes read and written, a node looked at for a replacement, a stock read and
  written, goods taken from a bag (one sort of integers) and a bag made again, loot looked at and dropped, a bed left,
  a shot, a part destroyed (with its land's stock read and written, for a crate). They are charged where the work is done, by its size.
- **An item at a time.** A unit's or a shot's tick begins only when the writing back and the most that item may
  cost are within the fuel left (before Era version 4: the count so far, the writing back and that most within the
  share). That most is `itemMax`, from the world's largest sizes (`game/lim`): the
  kinds of goods the world can hold, its heaps of loot, its nodes in a region, its water, its beds. When they are not
  within the share, the run stops there and the next run carries the tick on.
- **Paths take what the rest leaves**, as in the first part: at most `nav.pathPart` (80) of 100 of the share, and
  always `nav.pathMin` (20) of it.
- **A share too small for a world is refused.** `setup` computes what one run may need at the most and fails with that
  number when the share is below it. The first part's six worlds need 280,278 to 459,288 (before the needs, 227,888 to
  406,598). The worlds with goods need 472,878 (24 lands of 3 settlers) to 549,258 (`ruin`), 10 a land 1,043,742 and 30
  a land 2,755,748. Above it, every run ends at least one unit's or shot's tick, or the paths of a new tick: the world
  never stops by itself.

The count is above the fuel a run spends: on every run of the replays and the stress cases at most 0.65 of it.
`game-needs.test.js` sends every land's settlers to gather at the farthest node of their kind in the world, or into a
walled enclosure they cannot enter, and every land crafts the most stone tools a craft may make. It does this on the
chain's default share, on the world's floor and at 10 ticks a block: every run ends ok within its count, and the tick
goes on at every run. Since the needs are in the tick, the first part's battles with walls (`ballista`, `gate`) no
longer end a whole tick at every run on the default share. Its liveness cases run them on 1,000,000
(`game.test.js` WORK_SHARE), and the case of a share below a whole tick on 320,000 instead of 250,000 (now below the
battle's floor).

## The reference

`situations.mjs` builds the situations in the real game. The first part's six (`start`, `guard-raid`, `ballista`,
`gate`, `dying`, `busy`) are replayed from their fixtures as the first part did (`game.test.js`). They are set up
without goods, as they were recorded: no stock and no node, needs full. So there a raider coming home is still
"walking" where the game's is "hauling". The second part's six are set up with their goods and needs:
- `gather`: 24 lands at their trees, rocks and bushes;
- `craft`: a land with a workbench, a kiln and a furnace crafting a chain of recipes, its tools speeding its
  gathering, a bow crafted and equipped, crafts refused for a missing station, missing goods and a full stockpile;
- `hunger`: a land left without food whose settlers weaken and die of hunger, a land whose settlers eat and drink at
  its pond, one sleeping in a bed and one on the ground, one that collapses away from home;
- `raid-work`: gathering interrupted by a raid that carries goods home, and a gatherer killed, its load dropped as loot;
- `ruin`: a land's two crates and its well destroyed by its neighbour's crossbows while it gathers: its storage falls
  with its crates (loads it can no longer take, a craft refused for storage), and its thirsty settlers drink at a
  pond once the well is gone;
- `long`: 24 lands all working for 3,000 ticks, eating, drinking, sleeping, the stockpiles filling up, stone tools
  crafted now and then.

They are run in the game and in the programs side by side and compared at every tick (`blockchain/test/
game-lockstep.js`). Every land is compared in full: its units alive; each unit's position within 0.01, its state,
order, care, load, needs and health exactly, the unit that hit it last, its path and its goal; its stock and its nodes'
goods exactly; its storage (the game's storageCap of its stations as they are now) and its stations; its deaths, by
whom and of what. The wild nodes and the loot are compared while no land has parted. A
land parts from the comparison at its first difference only for one of the movement causes below, checked by the test
for the unit that differs. Measured: `gather` parts 2 lands of 24 (land 24 at tick 6, land 21 at 625), `long` 2 (land
17 at tick 402, land 23 at 581), `craft`, `hunger`, `raid-work` and `ruin` none. Their recordings are made again when the
tests run; only their digests are kept (`work.json`), and a test fails if the game no longer gives them.

### Where the programs cannot match the game

- **A path of exactly equal cost.** The programs' path costs are integers, the game's are floats summed in an order. Of
  two routes of equal cost the game takes the one its rounding makes cheaper, and the box the one its heap gives
  first. That unit then walks the other way round: seen in `gather` (lands 24 and 21) and `long` (land 17).
- **An arrival decided within the position error.** Positions are within 0.01 (measured 0.0043), so a unit that
  stands within that error of a distance the game decides at (an arrival at the stockpile, a reach of a node) may
  arrive a tick sooner or later. Seen in `long` (land 23, a settler 0.0004 from the stockpile's reach).
- **The expansion budget of a tick.** A search is confined to the box of its start and goal cells grown by 24 cells,
  and a goal it cannot reach costs that window, not the game's 40,000 cells. So when many searches wait, the
  programs' tick may run another number of them than the game's, and a unit gets its path a tick sooner or later. Seen
  while the situations were made, when 24 lands were ordered at once; the situations order fewer at once.
- A search expands at most 4,000 cells (the game: 40,000), and a run's path work is bounded by its share. On a share
  below what a situation's searches need, the units start later than the game's: `gather` needs 1,000,000 for its 72
  paths of tick 1 (MEASURE.md).
- On a share that cannot hold a whole tick, the tick goes on at the next block. At N ticks a block a run may end fewer
  ticks than N (the world falls behind the clock); the game has no such limit.
- A path keeps at most 16 waypoints, and a unit at the end of a path cut there asks again. A line of sight looks only
  inside the search window.
- A walk's step with three needs low is rounded to 1/10,000 (1,200.5 to 1,200).
- A settler getting up from a bed takes the nearest free point to where it lay down, as the game does, looking at most
  as far as `fuel.leave` pays (the point itself, or a ring or two). The game looks as far as it must.
- The first part's six worlds have no goods (above). A part destroyed puts the walk grid again from its land's shapes
  and the nodes near them. Exact ties are broken by the game's heap steps on integers. A cell under the gates of two
  lands keeps one.
- Crafting has no queue and takes no time, as in the game: a craft is the land's call, made at once.

## On the chain

`game.test.js` runs the recorded battle (`guard-raid`, 403 blocks) on three nodes of a chain of version 3 whose genesis
seeds both programs and names the game's fuel (`chain-game.js` GAME_FUEL: a block of 100,000,000, the rules 80,000,000,
a share of 10,000,000). Every block agrees on every node, an order of another land's key is refused in its receipt
(214), and the units alive at the end are the game's. `game-work.test.js` runs a working day: `gather`'s 24 lands, 300
ticks at 10 ticks a block. The three nodes agree on every block's digest, and every land that did not part holds the
game's stock at the end. The fuel a tick needs, and what the chain's limits would have to be, are in
[MEASURE.md](MEASURE.md).
