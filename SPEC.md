# Erafaber spec — land control (contract between modules)

**What the player and the AI meet now is the World on the chain** (delivery `chain-site`): the site, `npm start` and the Worker
are built from `blockchain/` (its README and CONTRACT), whose programs are the game. This file goes on being the contract of the
shapes both share: the page's messages, the tools and their inputs, the marking of players' text, the client. Its rules,
modules and hosts of `sim/` and `server/` are those of **the old game**, which starts by name (`npm run start:old`,
`build-site.mjs --old`) until row 12c6d deletes it. Where the new World answers otherwise: `blockchain/game/differences.js`.

A browser open-world strategy game. Each player **controls a land**, not a character: a
small fixed plot with natural resources and a few settlers. The player gives orders to
settlers; the player's **own AI** (Claude Code, Codex, any MCP client) connects to the
game's MCP server to design and build structures out of free-form parts, run the economy
and trade. Lands fight each other with soldiers, raids and walls. Top-down 3D (Three.js).

Design pillars — every decision must respect them:
1. **No blocks.** Structures are free-form parts (shape, size, position, rotation, material).
2. **Everything costs real materials** gathered by settlers from nodes (trees, rocks, veins).
3. **Progression is only real-world logic.** No levels, no XP, no artificial unlocks: what a
   land can do depends on what exists on it (tools → workbench → kiln → furnace → iron),
   on material strength (height) and on physical support.
4. **The land is small and fixed.** Trees, workshops, houses and walls compete for the same ground.
5. **Anything can be traded**: materials, tools, weapons, coins and blueprints (AI-made designs).
6. **The AI never sends executable code.** Everything is declarative, validated and limited.

This file plus `sim/rules.js` and `sim/config.js` (read them, import from them, do not
duplicate their numbers) are the contract. Modules may be written by different agents in
parallel: follow names, formats and signatures exactly. If something is ambiguous choose the
simplest option and append one line to `NOTES.md`.

## Stack and general rules

- Node 26, ESM, plain JavaScript, no build step. Installed deps: `express@5`, `ws@8`,
  `zod@4`, `three@0.187`, `@modelcontextprotocol/server@2`, `@modelcontextprotocol/node@2`.
  No new runtime dependencies.
- **Everything is English**: the game interface, item, station, unit, need and era names,
  notices and errors shown to players, MCP descriptions, comments, tests and docs.
- No concept of the old block-and-avatar version survives: blocks, avatars, player HP,
  triggers, NPC defs.
- `npm start` (`scripts/dev-host.mjs`): port `process.env.PORT || 3000`, the World's folder `process.env.DATA_DIR || data/world`.
  The old server (`npm run start:old`): the same port, data file `process.env.DATA_FILE || data/world.json`
  (format `version: 2`; a version 1 file is renamed to `*.v1.bak` and ignored).

## Determinism and portability

The simulation (`world.js`, `units.js`, `needs.js`, `market.js`, `nav.js`, `world-geom.js`,
`rules.js`, `config.js`, `dmath.js`, `emitter.js`) gives bit-identical results on every machine
and JavaScript engine and runs unchanged in Node and in a browser. Contributor rules and details
are in `NOTES.md` ("Determinism"); `test/determinism.test.js` enforces them. In short:
- It advances in whole ticks of exactly `1/CONFIG.TICK_HZ` s (`world.tick(count = 1)`, no dt);
  game time is `tickCount / TICK_HZ`. Every timer and timestamp inside is game time.
- No wall clock, no `Math.random` (only the seeded `world.rng`), no timers, no Node imports:
  storage and AI-secret generation are injected; events go through `Emitter`.
- Trigonometry and lengths come from `dmath.js` (`dsin`, `dcos`, `datan2`, `dhypot`); `**` and
  inexact `Math` functions are not used. Every sort has a total order (final tie-break by id).
- The A* budget per tick is a count of searches and expanded cells, never milliseconds.
- `world.snapshot()` holds the full state (unit internals, shots, path queue, Rng, timers, ...);
  a world saved at tick N and loaded continues exactly like the original. `world.stateHash()`
  is a 128-bit hex hash of that state (canonical JSON, AI secrets excluded; public keys included).

## Files and owners

| File | Content |
|---|---|
| `sim/rules.js`, `sim/config.js` | Written. Rules data + pure helpers; world constants. |
| `net/auth.js`, `net/relay-proto.js`, `net/relay-work.js`, `net/limits.js` | What page, relay and helper share: signed joins and messages, the relay's protocol, the proof of work, the bounds of a page's messages. The files of the same names in `sim/` pass them on. |
| `helper/tool-schemas.js` | The tools' names, words and inputs (zod), made of `blockchain/game/rules.js` and `game-rules.js`. `server/tool-schemas.js` passes them on. |
| `scripts/build-site.mjs`, `blockchain/tab/site.mjs` | The site of one World (`cloud/world.json`). `--old`: `scripts/build-old-site.mjs`. |
| `client/old-page.js`, `client/old-*.js`, `client/old-page.css` | What the page does only for the old game: one `import()` of `main.js`, never in the new site. (`client/old-world.js` is the new page's: who was there before is told.) |
| `sim/nav.js` | `NavGrid`: obstacle grid + A* pathfinding. Pure, no game knowledge. |
| `sim/dmath.js` | Deterministic `dsin`, `dcos`, `datan2`, `dhypot`, `PI`, `TAU` (only exactly specified operations). |
| `sim/emitter.js` | `Emitter`: the subset of `node:events` the simulation uses (`on`, `off`, `once`, `emit`). |
| `sim/storage.js`, `server/storage.js` | `memoryStorage()` (portable, in `sim/`) and `fileStorage(path)` (node:fs, atomic write, in `server/`, re-exports `memoryStorage`): `{read, write, backup}`. Only index.js and tests import fileStorage. |
| `sim/market.js` | `Market`: offers with escrow, blueprints. |
| `sim/chain.js` | The chain: genesis, signed commands, blocks, re-execution, one-chain rule, `ChainNode` (keeper/follower), `replayChain`. See "Chain". |
| `sim/world-chain.js`, `sim/world-node.js` | The World's chain rules (a policy of `sim/chain.js`) and its node (rooms, keepers, sync, returning). See "Chain" and `docs/plan/stage2.md` "The World's node". |
| `client/world-host.js`, `client/world-store.js`, `client/world-panel.js` | The static site's World: the node in a worker with a GameHost for the page, its IndexedDB store, the World panel. |
| `sim/commands.js` | What players do, as data: `COMMANDS` (WebSocket commands), `applyLandCommand`, `applyKeeperInput`, read-only tools. |
| `sim/rule-versions.js` | Rules versions (`RULE_VERSIONS`), the rules version in force (`rulesVersion(world)`), switches without reset. |
| `sim/world.js` (+ `sim/units.js` if split) | `World`: state, simulation, land editing, persistence. |
| `server/mcp.js` | `handleMcpRequest(world, req, res)`. |
| `server/index.js` | Express + WebSocket + tick loop. |
| `client/*` | Three.js client. |
| `test/*.test.js` | `node:test` (`npm test`). |
| `README.md`, `CONTRIBUTING.md`, `LICENSE`, `BACKLOG.md` | English docs, MIT. |

## Map

`WORLD_SIZE` 192. 5×5 plots of 24×24 separated by 12-wide **wild** strips. Plot 12 (centre)
is the **crater**: public, unclaimable, holds gold/crystal. The other 24 are lands, one per
player. World coordinates: `x`,`z` in `[0, 192)`, `y` up. **Local** coordinates of a land:
`x`,`z` in `[0, 24]` (decimals allowed), origin at `plotOrigin(id)`. All land editing (and
MCP) uses local coordinates; units, nodes, shots and loot use world coordinates.

## Data model

```js
plot = { id, ownerId|null, ownerName|null,
  name, description,                 // <=40 / <=300 chars
  color,                             // '#rrggbb' banner colour; the land's units wear it
  stockpile: {x, z},                 // local; where settlers deliver and raiders steal (default 12,12)
  parts: [part], stations: [station],
  truce: bool, era: string }         // era = eraOf(...) from rules.js (display only)

part = { id, shape, material,        // keys of SHAPES / PART_MATERIALS
  x, y, z,                           // local; bottom-centre of the bounding box
  sx, sy, sz,                        // bounding box size, PART.MIN_SIZE..MAX_SIZE
  rot,                               // yaw in degrees
  gate: bool,                        // a door: the owner's units walk through, everyone else is blocked
  color: '#rrggbb'|null,             // optional paint, free
  hp, maxHp }                        // maxHp = partMaxHp(part) in rules.js (STRENGTH[material] times the larger of the cost and a thin-part area floor; gates get PART.GATE_HP_MULT times)

station = { id, type, x, z, rot (0|90|180|270), hp, text? }   // footprint = STATIONS[type].size, centred at x,z

node = { id, type, x, z, amount, max, plotId|null, planted: bool }   // world coords; amount 0 = depleted (stump), regrows

unit = { id, kind: 'settler'|'animal'|'ballista', plotId, ownerId, name,
  x, z, angle, hp, maxHp,
  weapon: null|'bow'|'crossbow',     // settlers only
  carry: {item: n},                  // total <= UNITS[kind].carry
  order: order, state: string }      // state: short machine word for the UI ('walking','harvesting','hauling','fighting','raiding','blocked','idle'...)

order = {type:'idle'} | {type:'move', x, z} | {type:'gather', nodeId}
      | {type:'guard', x, z} | {type:'attack', target:{kind:'unit'|'part'|'station', id, plotId?}}
      | {type:'raid', plotId} | {type:'home'}          // world coords

shot = { id, x, z, ownerPlotId }           loot = { id, x, z, items }

// private to its owner
land = { stock: {item: n}, cap, toolTier, housing, blueprints: [{id, name, author, partCount, cost}], stats: {kills, losses, raided, stolen} }
offer = { id, sellerId, sellerName, give: {items, blueprints:[{id,name,partCount,cost}]}, want: {items}, to: playerName|null, createdAt }   // createdAt: game time (s)
```

## Rules of the simulation

**Parts.** Placement is atomic per call (all or nothing). Each part must: lie fully inside
the land (its rotated footprint) and not overlap the stockpile spot (1.5 radius) at ground
level; respect `MAX_TOP[material]`; be **supported**: `y <= 0.05` or `y` within
`PART.SUPPORT_GAP` of the top of an existing part (or an earlier part in the same call)
whose footprint overlaps its own; total parts `<= PART.MAX_PER_PLOT`. Cost =
`partCost(part)` units of its material from the stockpile; on failure the error says exactly
what is missing (`bagMissing`). Removing refunds `PART.REFUND`. When a part disappears
(removed or destroyed) parts left without support collapse too (same refund rule when the
owner removed it, no refund when destroyed). A part blocks units and shots only if its
vertical span overlaps `(SOLID_MIN_Y, SOLID_MAX_Y)`. Solid parts may not be placed on top
of a unit, node or station.

**Stations.** Cost from the stockpile, `max` per land, footprint must be free and inside the
land. Enable recipes (`RECIPES[..].station`), storage (crates), housing (beds), healing
(campfire), traps, signs. Crafting is instant: needs the station on the land and the inputs
in stock; outputs must fit the storage cap.

**Stock.** One stockpile per land, capacity `storageCap(stations)` total units. Deliveries
that do not fit stay in the settler's hands (it waits at the pile, state `'full'`).

**Nodes.** Each land gets `START.NODES` at claim, placed at random free spots away from the
stockpile. Wild strips and the crater get `WILD` nodes at world creation. A settler within
`HARVEST.REACH` takes 1 unit every `HARVEST.intervalS(toolTier(landStock), node.tool)`; the
land needs `toolTier >= node.tool`. Depleted nodes regrow after `regrowS`. The owner may
remove a node on their land for good (frees the ground) or plant trees (`PLANT_TREE_COST`,
limit `MAX_NODES_PER_PLOT`).

**Units.** A land starts with `START.SETTLERS` settlers near its stockpile. Recruiting costs
`UNITS[kind].cost`; settlers also need housing: `count < BASE_HOUSING + beds`.
`UNITS.MAX_PER_LAND` total. Units walk with pathfinding around solid parts, stations and
solid nodes; gates let only their owner's units through. Units do not collide with each
other. Animals never leave their land; ballistas never move.
- `gather`: walk to node → harvest until hands full or node empty → walk to own stockpile →
  deliver → repeat. If the node is depleted, switch to the nearest non-empty node of the same
  type within 14 units. If there is none and the node is a food node that regrows (a fruit
  bush), the unit waits by it in state `'waiting'` until it regrows; otherwise go idle. Any
  node in the world may be targeted (expeditions).
- `raid`: walk to that land's stockpile; within `RAID.REACH` grab up to `carry` units
  (highest material tier first) straight out of its stock; then go home and deliver. If the
  way is walled off the unit walks as close as it can and stops (`state: 'blocked'`): the
  player must break a wall first (`attack` a part).
- `attack`: chase and hit a unit, part or station with the unit's weapon (`WEAPONS`; bare
  hands if none). Ranged weapons fire shots that solid parts stop.
- `guard`: stand at a point and attack any foreign unit within `UNITS.AGGRO`.
- Automatic defence: on its own land, every armed settler that is idle or guarding, every
  animal and every ballista attacks foreign units on that land. Any unit that is hit and has
  a ranged weapon or is in melee range fights back.
- Death is permanent; everything carried (and the weapon) drops as loot for `LOOT_TTL_S`.
  Settlers walking within 1 unit of loot pick it up while they have room. A land with zero
  settlers receives one free wanderer after `WANDERER_S`.
- Own units regenerate `HOME_REGEN` hp/s on their land; campfires add their heal.
- Spike traps hurt foreign units stepping on them.

**Needs (hunger, thirst, tiredness).** Numbers in `NEEDS` / `NEED_KINDS` (rules.js). Every
settler has `needs: {hunger, thirst, energy}` and every guard dog `{hunger, thirst}`, each
100 (satisfied) to 0, decaying over time and `WORK_MULT` faster while harvesting, hauling or
fighting. Units look after themselves, no order needed:
- When a need reaches `seekAt` and the unit is on its own land, it interrupts its order,
  satisfies the need and then **resumes the same order**. Off its land it only turns back
  when a need reaches `abroadAt` (thirst may instead be satisfied at a pond in the wild if
  one is nearer than home). A unit that is fighting finishes the fight first unless a need is at 0.
- Hunger: walk to the land's stockpile and eat food from the stock, one unit per `eatS`,
  until >= 90. No food in stock: the unit goes back to work hungry and the owner gets a
  notice (rate-limited).
- Thirst: walk to the nearest water (a `pond` node or a `well` station on its own land, or a
  wild pond) and drink for `drinkS`. Every land starts with one pond; a land may remove its
  pond only if it has a well. Foreign lands' water is not used.
- Tiredness: sleep in a free bed on its land (one unit per bed) or, with none free, on the
  ground by the stockpile, until `wakeAt`. At 0 the unit collapses and sleeps where it
  stands for `zeroSleepS` (it can be attacked).
- Below `LOW_AT` a need slows the unit (`LOW_SPEED`) and its work (`LOW_WORK`). At 0, hunger
  and thirst drain health (`zeroDamagePerS`); a unit can die of them (event `kill` with
  `cause: 'hunger'|'thirst'`).
- Needs are frozen while the unit's land is in truce. New units start at `NEEDS.START`.
- Unit `state` gains `'eating'`, `'drinking'`, `'sleeping'`; `unit.needs` is part of the
  dynamic state. Owners may plant fruit bushes (`START.PLANT_BUSH_COST`) like trees.
- A save from before this feature is migrated on load: every unit gets needs at
  `NEEDS.START`, every claimed land with no pond and no well gets one pond, every land's food
  is raised to `START.STOCK.food`, and the wild strips and the crater get the `WILD` ponds if
  they have none.

**Truce.** A land is *online* while its owner has an open WebSocket or made an MCP call in
the last 5 minutes (game time, like every duration in the simulation). `TRUCE.OFFLINE_S` after going offline the land enters truce: its parts,
stations, stock and units standing on it cannot be damaged or raided, foreign units cannot
harvest its nodes, and its own units finish their trip, go home and idle. Units still
abroad are vulnerable until they get home.

**Trade.** See Market. Offers are escrowed from the seller's stock when created. A blueprint
is a saved design (parts relative to their bounding corner); selling one gives the buyer a
copy and the seller keeps theirs. Placing a blueprint costs its materials like any parts.

## `sim/nav.js`

```js
export class NavGrid {
  constructor({ size, cell = 0.5 })
  // Replace every obstacle of one group ('plot:7', 'nodes', ...). Shapes, world coords:
  //   {type:'obb', x, z, hx, hz, rot /*deg*/, gateOf?: plotId} | {type:'circle', x, z, r, gateOf?: plotId}
  // `inflate` grows every shape (unit radius). A cell covered by a non-gate shape is blocked for
  // everyone; a cell covered only by gate shapes is open to units of that plot.
  setGroup(groupId, shapes, inflate = 0.3)
  isBlocked(x, z, passGatesOf = null)              // → bool (outside the world = blocked)
  lineClear(x1, z1, x2, z2, passGatesOf = null)    // → bool
  nearestFree(x, z, passGatesOf = null)            // → {x, z}
  // A* (8-neighbour, no corner cutting), smoothed with lineClear. If `to` is unreachable the
  // path leads to the reachable cell closest to it and `reached` is false.
  findPath(from, to, { passGatesOf = null, maxExpand = 30000 } = {})   // → { points: [{x,z}...], reached: bool, expanded: cells expanded }
}
```
Must be fast: typed arrays, a binary heap, no per-call allocation proportional to the grid
(384×384 cells). `setGroup` only re-rasterizes the cells of that group.

## `sim/market.js`

```js
import { Emitter } from './emitter.js';
export class Market extends Emitter {             // emits 'change' after any mutation
  // host = { getStock(playerId) → mutable bag, getCap(playerId) → number, getName(playerId) → string,
  //          findPlayerByName(name) → playerId|null, newId(prefix) → string, stockChanged(playerId),
  //          time() → game time in s (offer createdAt; 0 if the host has none) }
  constructor(host)
  saveBlueprint(playerId, name, parts)   // parts: [{shape,material,x,y,z,sx,sy,sz,rot,gate,color}] → blueprint {id,name,author,ownerId,parts,partCount,cost}
  listBlueprints(playerId)               // → [blueprint without parts]
  getBlueprint(playerId, blueprintId)    // → blueprint (throws if not owned)
  deleteBlueprint(playerId, blueprintId)
  createOffer(playerId, { give: {items?, blueprints?: [id]}, want: {items?}, to?: playerName })   // → offer (escrows items)
  acceptOffer(playerId, offerId)         // atomic swap; checks buyer stock and both storage caps; → offer
  cancelOffer(playerId, offerId)         // seller, or the `to` player (decline); refunds escrow
  listOffers()                           // → [offer]
  toJSON() / load(data)
}
```
`give` and `want` cannot both be empty (a gift needs `to`). Max 20 open offers per player.
Errors are `Error` with a clear English message.

## `sim/world.js`

```js
export const TICK_DT                                  // 1 / CONFIG.TICK_HZ seconds
export class World extends Emitter {
  // storage: {read() → string|null, write(text), backup(suffix)} (sim/storage.js), null = no persistence.
  // newSecret: () → fresh aiSecret for a new player (index.js: crypto.randomUUID); default: a
  // deterministic counter (tests only). Passing the removed `dataFile`, `now` or `newToken` options throws.
  constructor({ storage = null, seed = 1, newSecret = null } = {})
  load()  save()                  // load → bool (false: nothing stored, or moved aside as .v1.bak / .corrupt)
  snapshot({ secrets = true })    // full simulation state as JSON data (what save() writes)
  loadState(snapshot)             // replaces the state; continues exactly like the world it came from
  stateHash()                     // → 32 hex chars, hash of canonical snapshot({secrets:false})
  tickCount                       // ticks run so far;  time (getter) = tickCount / TICK_HZ seconds
  market                                              // Market instance
  nav                                                 // NavGrid instance
  join(name, pub = null, { legacyToken } = {})  // → player {id, pub, aiSecret, name, plotId}; same pub → same player;
                                  // an unknown pub with the old token of a keyless player from an old save claims it once
                                  // (never by name), else a free land ('WORLD_FULL')
  getPlayerByPub(pub)  getPlayerBySecret(aiSecret)  findClaimable(legacyToken)
  setOnline(playerId, online)     // WebSocket presence (applied at the current tick's game time)
  touch(playerId)                 // MCP activity (counts as online for 5 min of game time)
  reclaimIdlePlots(ms, { builtMs })   // frees lands of players away longer than ms (empty) / builtMs (built), game time
  setReclaimRules({ emptyMs, builtMs }) // thresholds of the reclaim tick() runs every game minute (state: saved, hashed)
  tick(count = 1)                 // advances `count` whole ticks of TICK_DT; there is no dt
  // reads
  staticState()                   // { worldSize, plots: [plot], nodes: [node] }
  dynamicState()                  // { units: [unit], shots: [shot], loot: [loot] }
  landState(playerId)             // private `land` object
  getPlot(plotId)
  // land editing: all take playerId, act only on THAT player's land, validate everything,
  // throw Error with a clear English message
  placeParts(playerId, parts, { dryRun = false } = {})   // → { placed, cost: bag, missing: bag, ids }
  removeParts(playerId, { ids, box })                    // → { removed, collapsed, refund: bag }
  buildStation(playerId, { type, x, z, rot = 0, text })  // → station
  removeStation(playerId, stationId)
  craft(playerId, recipe, times = 1)                     // → { made: bag }
  recruit(playerId, kind, { x, z } = {})                 // → unit
  dismissUnit(playerId, unitId)
  equipUnit(playerId, unitId, weapon)                    // weapon: 'bow'|'crossbow'|null (swaps with stock)
  orderUnits(playerId, unitIds, order)                   // → { ordered }
  plantTree(playerId, { x, z })                          // → node
  removeNode(playerId, nodeId)
  setLandInfo(playerId, { name, description, color, stockpile })
  saveBlueprint(playerId, name, partIds = null)          // null = whole land; delegates to market
  placeBlueprint(playerId, blueprintId, { x, z, rot = 0, dryRun = false })   // rot multiple of 90
}
```
Events: `'plot'(plot)` (at most once per plot per tick), `'nodes'([node | {id, removed:true}])`,
`'hp'([[plotId, id, hp]])`, `'land'(playerId)` (that land's private state changed): these four are
collected and emitted at the end of the next tick; `'market'()`,
`'event'(evt)` with `kind`: `'kill'` {unitId, unitName, plotId, byPlotId}, `'hit'` {x, z,
amount}, `'raid'` {fromPlotId, toPlotId, items}, `'destroyed'` {plotId, what:'part'|'station'},
`'notice'` {playerId, text} (English, only for that player: e.g. "Your land is under
attack", "Stockpile full"), `'join'|'leave'` {playerId, name}, `'truce'` {plotId, on}.

## WebSocket protocol (`/ws`, JSON)

Spoken by `GameHost` (`sim/host.js`) to any connection. Server → client first: `{t:'hello', nonce}`.
Client → server: `{t:'join', name, pub, sig, host, legacyToken?}` (Ed25519, `sig` signs
`"erafaber-join:" + host + ":" + nonce`, `host` = the host of the URL the client opened, which
must be one of the server's names; `legacyToken` = a stage 1 browser's old token, claims its land
from an old save once; see `net/auth.js`) then any of
`{t:'order', unitIds, order}`, `{t:'craft', recipe, times}`, `{t:'recruit', kind}`,
`{t:'equip', unitId, weapon}`, `{t:'station', type, x, z, rot, text?}`,
`{t:'removeStation', id}`, `{t:'dismiss', unitId}`,
`{t:'market', op:'offer'|'accept'|'cancel', ...}`, `{t:'chat', text}`,
`{t:'tool', id, name, args}` (one MCP tool for this player, `sim/tools.js`) → `{t:'toolResult', id, ok, result | error}`.
A failed command answers `{t:'error', message}` (English).

Server → client: `{t:'welcome', you:{id, plotId, aiSecret, watching?}, rules: RULES, world: staticState(), land, offers}`
(`watching: true` while the player holds no land yet and only looks: `plotId` and `land` are null, and a new `welcome` comes with the land),
`{t:'state', ...}` at `TICK_HZ` (a delta, see `sim/state-delta.js`: `units` new or changed in full, `moves` `[id,x,z,angle,hp,state,needs?]`, `gone`, `shots`, `loot`; `full:true` replaces the set), `{t:'plot', plot}`, `{t:'nodes', nodes}`,
`{t:'land', land}` (owner only), `{t:'market', offers}`, `{t:'event', ...evt}`,
`{t:'error', message}`.
A host that runs a chain (the in-tab host) also sends `{t:'chain', height, hash, genesis?, alarms?,
alarm?: {height, why}, reorg?: {discardedS, forkHeight}}`: after the welcome, after every block
(`height`, `hash` only), on an alarm, and when the world moved to another branch (then a new
`welcome` and full state follow). With a chain, commands and tool calls are signed commands of
the land (see "Chain"); their answers and errors may come a moment later than without one.
In the World (the site's page, `client/world-host.js`) a `tool` call that may change the world and a
command are answered once the first block of the tab's chain that holds them has run on the tab:
`toolResult` carries the result or error recorded for the command in that block (as every node computes
it by re-running the block: the same content the Node host returns at once), keeper or follower alike,
about a second later; within 20 s (`WORLD_NODE.ANSWER_MS`) or an error says it may still be applied; a
command's error is an `error` message, a late command none. A read-only tool call (the `touch` list
below) sends no command there and answers at once from the tab's World. Refused at once, with the state
and when to try again (`sim/world-node.js` `callRefusal`): no World in the tab yet (looking, waiting,
syncing), catching up, no land (a `watch` connection answers every `tool` call so), and changing calls
beyond the AI's share of the land's budget (`WORLD_NODE.AI_SHARE`: 4 a second, 8 at once, 128 KiB of
arguments a second, 256 KiB at once; the error gives the time to wait).

## Chain (`sim/chain.js`)

The world as blocks of signed commands, re-run by every node (`docs/DESIGN.md` "The test phase of
the World"; contract `docs/plan/stage2.md` "The chain"). Hex is lowercase; hashes are SHA-256 (64
hex), keys Ed25519 raw public keys (64 hex), signatures Ed25519 (128 hex), all through WebCrypto.
`canonical(x)` is `canonicalJson` of `sim/world.js` (keys sorted, no undefined, numbers as JSON).

- **Genesis** `{seed, t0, rules, name}`: `seed` integer (the map), `t0` ms since 1970 (no block may
  reach a tick beyond `floor((now - t0) * TICK_HZ / 1000)`, plus 5 s of clock skew for followers),
  `rules` the id of the first rules version, `name` `'world'` (the one World) or `'solo:<worldId>'`
  (a world of one browser). The site carries `seed`, `t0`, `rules` (`client/site-config.js`
  `SITE.genesis`, copied by the site build), and the World's pin `SITE.worldBlock1`: the hash of the
  World's block 1, or `null` before the World is founded (copied by the site build; with it no node
  writes block 1 or accepts another), and `SITE.worldFounding`: `true` only on a dev or test site
  (`build-site --dev-founding`, `serve-site --relay`, `npm run cloud:dev`), where with no pin the page
  offers "found the World"; `false` in a production build. Genesis id = SHA-256 of
  `"erafaber-genesis:v1\n" + canonical({v: 1, seed, t0, rules, name})`.
- **Rules version id** = SHA-256 of `"erafaber-rules:v1\n" + v + "\n" + rulesFingerprint()`
  (canonical JSON of `CONFIG`, `RULES`, `RECLAIM`, `STOCKPILE_MOVE`), pinned in `RULE_VERSIONS`.
- **Command** (signed by the land's key) `c = {v: 1, g: genesisId, land: pub, seq, tk, k, a}`,
  exactly these fields; signature over `"erafaber-command:v1\n" + canonical(c)`. `seq` is an
  integer >= 1, strictly greater than the land's last applied `seq` (gaps allowed); `tk` the tick
  the signer saw: the command is valid in a block only at a tick `at` with `tk <= at < tk + 600`
  (60 s). At most 160 KiB of canonical text. Kinds `k` and arguments `a`:
  - `join {name}`: claim a land (a known key: rename) and go online (`world.join`).
  - `cmd {t, ...}`: a WebSocket command, with only its own fields (`order {unitIds, order}`,
    `craft {recipe, times}`, `recruit {kind}`, `equip {unitId, weapon}`, `station {type, x, z, rot,
    text}`, `removeStation {id}`, `dismiss {unitId}`, `market {op, give, want, to, offerId, id}`).
  - `tool {name, args}`: an MCP tool call that may change the world (`callTool`).
  - `touch {}`: a read-only tool call (`get_land`, `get_rules`, `get_world`, `list_blueprints`,
    `market_list`, `place_parts`/`place_blueprint` with `dry_run: true`): the player is present.
    Not sent when the player was already touched at that tick, nor in the World (its heartbeat, `beat`,
    keeps the land present there).
  - The World only (genesis name `'world'`, rules in `sim/world-chain.js`; elsewhere these fail):
    `claim {name?, tp}`: a new land for this key, on the plot drawn from the entry's `d` (below), `tp` the
    land's relay transport key (64 hex); fails when the key has a land, the World has 24 lands or the last
    new land is less than 6000 ticks (10 min) old. `beat {}`: a heartbeat (the land goes online). `join
    {name?, tp?}` in the World: only for a key that has a land (rename, online, a new transport key).
    Every land command of the World records the land's tick.
- **Keeper inputs** (covered by the block signature only): `offline {id}` (a player's connection
  went away; also every player saved as online when a host starts).
- **Block** `{v: 1, g, h, prev, from, to, rules, keeper, cmds, state, hash, sig}`: height `h` (block
  1 follows the base at height 0), `prev` the hash of block `h-1` (block 1: the genesis id, or the
  anchor hash when the chain starts from an old save), ticks `[from, to)` with `from` = previous
  `to` and `1 <= to - from <= TICK_HZ` (the keeper cuts at every whole second of world time),
  `rules` the rules version in force at `h`, `keeper` its public key, `cmds` in the order applied:
  `{at, c, s}` (a land command and its signature), in the World `{at, c, s, d}` for a `claim` (`d` = the
  block keeper's signature over `"erafaber-draw:v1\n" + gid + "\n" + s`; the plot is the free plot, ascending
  ids without the crater, at index of the first 6 bytes of SHA-256(`"erafaber-plot:v1\n" + d`) modulo their
  count), or `{at, i: {k, a}}` (a keeper input), `at`
  non-decreasing in `[from, to)`: applied when the world was at tick `at`, before tick `at + 1`.
  `state` = SHA-256 of `"erafaber-state:v1\n" + canonical({rules, seq: {land: last seq},
  world: snapshot({secrets: false})})` after tick `to`. In the World `seq` also holds the World's chain
  state, under keys no land key can take: `"~w"`: `{keeper, term, seed, pool, lastClaim}` (the keeper of
  the head, the height of the first block of its term, that block's `prev`, the lands connected when the
  term began plus the keeper, sorted; the tick of the last new land or null), `"~tp:<land>"`: the land's
  transport key, `"~at:<land>"`: the tick of its last command, `"~b1"`: the hash of block 1 (set at the end
  of block 2 from its `prev`; absent at heights 0 and 1). They change at a land command and at the end
  of every block (after tick `to`, before the digest: a new term when the keeper changed or 60 blocks
  passed; lands with no command for 600 ticks go offline; reclaimed lands leave). A solo chain has none. `hash` = SHA-256 and `sig` = the keeper's
  signature of `"erafaber-block:v1\n" + canonical(body)`, body = every field but `hash` and `sig`.
- **Block limits**: at most 4000 entries (`MAX_BLOCK_ENTRIES`) and 8 MiB of block text
  (`MAX_BLOCK_CHARS`); a follower rejects a block beyond either. A keeper fills a block with land
  commands only up to 4000 - 256 entries (256 kept for keeper inputs) and 8 MiB - 64 KiB of entry
  text, and with at most 300 entries and 4 MiB per land (`MAX_LAND_ENTRIES`, `MAX_LAND_CHARS`);
  commands from outside beyond that wait for a later tick (at most 4000 waiting, 300 per land), and
  its own land's command is refused ("The world is busy this second").
- **Anchor** (a chain that starts from a world saved before chains): hash = SHA-256 of
  `"erafaber-anchor:v1\n" + canonical({g, state, tick})`.
- **Re-execution**: for each block, run the rules switch due at `h`, then for `t` in `[from, to)`
  apply the entries with `at = t` (a failing command fails the same way everywhere) and tick. A block
  with a wrong form, link, tick range, rules version, keeper, clock, sequence number or signature
  is rejected; a block whose `state` differs from the computed one raises an alarm and is kept.
- **One chain** `chooseBranch(a, b, {nowMs, t0, lands, rankOf?, closeTicks?})`: a branch reaching a tick
  beyond now - t0 is out; then the branch with commands from more of the lands that existed at the fork;
  then (with `rankOf`) the branch whose first block's keeper ranks lower; then the higher last tick, then
  the lower last hash, except that with `closeTicks` > 0 and last ticks at most that far apart the FIRST
  blocks are compared that way instead.
- **The World's keepers.** Block 1 (an empty World): any key. Later blocks: a registered land (one with
  `"~tp:<land>"`). The order of the next keepers: the term's `pool` sorted by SHA-256(`"erafaber-keeper-lot:
  v1\n" + seed + "\n" + land`), ties by key.
- **The World's messages** (relay link payloads, JSON with `t`; rooms and sizes: `docs/plan/stage2.md`
  "The World's node"): `block {b}`, `cmd {c, s}`, `need {to, from, loc}` (main room); `hello {head}`
  (`head`: null, or a returning node's `{h, hash}`), `roster {to, head: {h, hash, tick}, b1, keeper, lands:
  [{land, tp}]}` (`b1` the hash of the sender's block 1 or null), `claim {c, s}`, `syncReq {to, from, loc}`
  (open room); `snap {block, base: {height, tick, seqs, rules, snapshot}, blocks, first}`, `blocks {fork,
  list, more, head}`, `nack {re: 'blocks' | 'snap', why, ...}` with `why` `'busy'` `{retryMs}` (over a
  budget: ask again after it), `'notKept'` `{kept, head: {h, hash, tick}, b1, block}` (the sender keeps none
  of the asker's `loc`: `kept` the height of its oldest kept block, `block` that block or null, `b1` its
  block 1) or `'noMore'` `{head}` (it holds the newest of them and nothing after) (the asker's sync room).
  `loc`: `[[height, hash], ...]`, newest first; `null` asks for a snapshot.
- **The World node's store** (`sim/world-node.js`): `head {text, chain, first, liveAt}` (the world at the end of
  a sealed block, `ChainNode.headData()`, the World's block 1 or null, the wall-clock ms when the node last
  ran a block of the World, or null), blocks (also older than the chain's base: the history the node keeps
  and serves, `commit({blocksBelow})`), checkpoints;
  `scripts/world-node.mjs` `dirChainStore`: `head.json`, `b/<height>.json`, `s/<height>.json`; a chain set
  aside in `aside-<ms>-<n>/` (the same three, and `why.json` `{at, block1, height, why, kind, hash?,
  failed?}`, `kind`: `'otherBlock1'` (another block 1 than the pin), `'tooFarBehind'` (beyond every land's
  history: the node started over), `'startOver'` (the player's button), `'replaced'` (no pin: given up whole
  for a World founded apart), `'unreadable'` (the saved chain could not be loaded at start: kept aside,
  never pruned, reported)); the newest 3 are kept.
  The page's store (`client/world-store.js`, delivery `one-world`): IndexedDB database `erafaber-world`,
  object store `kv`, string keys (heights zero-padded to 12 digits, so key ranges sort by height):
  `w|<gid>|head` (the head above), `w|<gid>|b|<h>` (a block), `w|<gid>|s|<h>` (a checkpoint); a chain set
  aside under `a|<gid>|<id>|meta` `{id, why, height, at}` (`why` as `why.json` above; `id` = `<ms, 13
  digits>-<n, 4 digits>`, sorting by age) with `a|<gid>|<id>|head`, `a|<gid>|<id>|b|<h>`,
  `a|<gid>|<id>|s|<h>`; `t|<gid>|<land>` `{secret}`: the land's relay transport key in that World. Solo
  worlds stay in the database `erafaber-worlds` ("saves", `world:<id>` and `chain:<id>:...`); the static
  site no longer opens them and never deletes them; the join screen offers one as a file `{format:
  'erafaber-solo-world', version: 1, worldId, head, blocks, checkpoints}`.
- **Export** (`ChainNode.exportChain()`, `window.__game.chain.exportBlocks()`):
  `{format: 'erafaber-chain', v: 1, genesis, id, keepers, upgrades: [{v, height}], base: {height, hash,
  tick, state, seqs, rules, snapshot: JSON text without AI secrets, or null for the genesis world},
  blocks}`. `replayChain(export, {makeWorld})` re-runs it.

## HTTP (`server/index.js`)

The old game's host. Static `client/` and `/net/*`; `/vendor/three/*` → `node_modules/three/build/`; `/vendor/three-addons/*`
→ `node_modules/three/examples/jsm/`; `/sim/*` → `sim/`; `POST /mcp` (AI secret checked before the body is parsed)
→ `handleMcpRequest`; `GET /api/health` → `{ok, players, landsFree}`. Export
`startServer({port, dataFile})` → `{server, world, close()}`; auto-start only as entry point.
It builds the world with `fileStorage(dataFile)` and `crypto.randomUUID` AI secrets, hands every WebSocket to a `GameHost` (with `createAuth()`), marks players
saved as online offline after loading, and runs a fixed-step loop: real time decides how many
whole ticks are due (at most 5 per timer callback), idle-land reclaim runs at a tick boundary
once per game minute. Save every 10 s and on SIGINT/SIGTERM.

## MCP (`server/mcp.js`)

The old game's host; in the new World the helper (`helper/mcp.js`) serves the same 23 tools with the World's own words.
Stateless Streamable HTTP built from `sim/tools.js` and `server/tool-schemas.js`; `Authorization: Bearer <aiSecret>` or `?token=<aiSecret>`; every call
does `world.touch(playerId)`. World errors become `isError` results. The `instructions`
teach the AI the game: it manages one land for its human; coordinates; it must call
`get_land` and `get_rules` first; parts cost materials by volume so build thin walls and
hollow structures; support and height rules; use `dry_run` to price a design before
committing; leave gates for the land's own units; if materials are missing, tell the human
what to gather or order settlers to gather it; never wall in the stockpile without a gate.
The `instructions` start with the warning about other players' text (`sim/tools.js` `UNTRUSTED_WARNING`;
the helper's MCP server uses the same text).

**Text written by players** in tool results is marked: each such string is `{untrusted_text: string}`
(`sim/tools.js` `playerText`: C0 and C1 controls, DEL and invisible formatting characters replaced by
spaces, cut to `TEXT_MAX`: player names 20, land names 40, blueprint names `MARKET.NAME_MAX`); `null` stays
`null`. The fields: `get_world` `lands[].owner`, `lands[].name`, `foreign_units_near_you[].owner`,
`offers[]`; every offer a tool returns (`get_world`, `market_list`, `market_offer`, `market_accept`,
`market_cancel`): `sellerName`, `to`, `give.blueprints[].name`; every blueprint (`get_land` `blueprints`,
`list_blueprints`, `save_blueprint`): `name`, `author`. The WebSocket messages (`plot`, `market`, ...) are
unchanged: only what reaches an AI is marked.

| Tool | Input | Does |
|---|---|---|
| `get_land` | `{include_parts?}` | Land, stock and cap, tool tier, housing, units and orders, stations, nodes on the land, part count; what can be crafted now and what is missing for the rest; `needs` (water sources, `food_in_stock`, `fruit_bushes[]` `{id, x, z, amount, max, regrows_in_s?}`: `regrows_in_s` while a bush is empty or newly planted, game seconds until it bears fruit, from `world.regrow`) and `problems` (plain-language lines; among them a stockpile with no room for a settler's load while food lasts under `FOOD_WARN_MIN` minutes). Read only: computed from the world, never part of its hashed state. |
| `get_rules` | `{}` | `RULES` plus short explanations. |
| `get_world` | `{}` | All lands (owner, name, era, truce), wild and crater nodes with world coords, open offers. |
| `place_parts` | `{parts:[...], dry_run?}` | Atomic placement; returns cost and what is missing. |
| `remove_parts` | `{ids?, box?}` | Removes parts (refund). |
| `build_station` / `remove_station` | | |
| `craft` | `{recipe, times?}` | |
| `recruit` / `dismiss_unit` / `equip_unit` | | |
| `order_units` | `{unit_ids, order}` | Same orders as the UI. |
| `plant_tree` / `plant_bush` / `remove_node` | | Plant a tree or a fruit bush (the 23rd tool), or remove a node. |
| `set_land_info` | `{name?, description?, color?, stockpile?}` | |
| `save_blueprint` / `list_blueprints` / `place_blueprint` | | |
| `market_list` / `market_offer` / `market_accept` / `market_cancel` | | Trade for the land. |

## Client (`client/`)

Three.js by importmap, no bundler. A polished top-down 3D strategy view:
- Free camera: WASD/arrows and screen-edge pan, middle-drag pan, wheel zoom, `H` jumps home.
  Tilted perspective (~55°), soft shadows, hemisphere + directional light, light fog.
- World: lands with a border in the owner's colour and a name sign, wild strips with a
  rougher ground, the crater. Nodes as small models (trees with trunk and crown, rocks,
  bushes, reeds, clay/sand patches, ore veins, crystals) that visibly shrink as they deplete.
- Parts: real geometry per shape (box, cylinder, cone, sphere, wedge, pyramid) with a
  material look per material (colour, roughness, metalness, translucency for glass,
  emissive hint for crystal/gold), instanced per shape+material. Gates look like doors.
  Damaged parts darken. Stations, stockpile pile, loot bags, units (settler with tool or
  weapon in the land's colour, dog, ballista) built from primitives; health bars; carried
  goods visible; shots; hit flashes.
- Selection and orders: click or drag-box to select own units; right-click a node = gather,
  ground = move, enemy unit/part/station = attack, another land's stockpile = raid, own
  stockpile = go home; buttons for guard/idle/equip/dismiss. Order feedback markers.
- Panels (English): **Stockpile** (stock with capacity and era); **Craft** (recipes: can make /
  what is missing); **Recruit**; **Stations** (place with a ghost preview); **Market** (offers,
  make an offer, accept, cancel, blueprints owned); **Next steps** (derived from the rules:
  what the land can make now and the nearest things it cannot, with what is missing);
  **Connect my AI** (token masked, copy-ready commands, example requests); event feed,
  notices, minimap, chat. The verification suite finds these only through `data-testid`
  attributes (`join-name`, `join-button`, `game-canvas`, `stock-panel`, `btn-next-steps`,
  `btn-craft`, `btn-recruit`, `btn-stations`, `btn-market`, `btn-connect-ai`, `btn-help`,
  `panel`, `selection-panel`, `minimap`, `event-feed`), never by visible text.
- Name and flags in `localStorage` (keys `erafaber.*`), the key in IndexedDB `erafaber`; auto-reconnect.
- **Who was there before** (`client/old-world.js`): a browser with the old World's databases (`erafaber-world`, `erafaber-worlds`) or
  flags (`worldJoined`, `localWorld`, `token`) is told once (`old-world`; told: `erafaber.oldWorldTold`) that a new World has begun, that
  the key is the same and that the old land is not carried over. `old-world-delete` deletes those databases and flags; the key never.
