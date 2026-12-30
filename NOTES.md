# Implementation notes

One line per decision the spec leaves open. Newest areas last.

- market: a blueprint offer stores a snapshot, so the seller may delete the original; limits 50 blueprints per player, MAX_BLUEPRINTS_PER_OFFER (3) per offer; a gift (empty want) requires `to`; empty give with non-empty want is allowed (request); host.newId must not collide with ids after load().
- mcp: tool inputs are snake_case (unit_ids, dry_run, node_id, station_id, blueprint_id, offer_id, plot_id); the mapping to world.js camelCase is done in mcp.js. remove_parts passes `box` to world.removeParts as {x1,z1,x2,z2,y1?,y2?} in local coordinates (min/max corners, parts whose bounding-box centre is inside); order_units sends world orders {type:'gather',nodeId}, {type:'raid',plotId}, {type:'attack',target:{kind,id,plotId?}}. Market tools call world.market directly (create/accept/cancel/list); get_land derives units/nodes from world.dynamicState()/staticState() filtered by plotId and converts them to local coordinates.
- index.js: WS market ops are {t:'market', op:'offer', give, want, to?} and {op:'accept'|'cancel', offerId}; /api/health landsFree counts plots with ownerId==null && !public (public flag assumed); the idle-land reclaim runs inside `World._step` once per game minute (see Determinism: reclaim).
- nav.js: `findPath` points exclude `from`, always hold >=1 point and end at `to` exactly when reached; a blocked `to` (e.g. a tree) leads to the nearest free point with `reached:false`. Shape rotation follows three.js yaw (local +x -> world (cos,-sin)); `gateOf` is compared as a string; a cell is covered when its centre is inside the shape grown by `inflate`.
- world: rotation is three.js yaw like nav.js (local +x -> world (cos,-sin)); a part's footprint is its rotated bounding box for every shape (cylinder/sphere included) in all checks (bounds, support overlap, collisions). Support needs a positive-area footprint overlap and |y - top| <= SUPPORT_GAP; the top of every shape (wedge too) is y+sy.
- world: "not overlap the stockpile spot at ground level" applies to solid parts (span overlapping (SOLID_MIN_Y, SOLID_MAX_Y)); floors and roofs may cover it. Solid parts may not overlap units (any land) standing on the plot, nodes (radius max(r, 0.3)) or stations (any, traps included). Stations may not overlap the stockpile circle, solid parts, other stations, nodes, or (if solid) units.
- world: doorways and gates must be >= ~1.5 wide: units are inflated by 0.3 on a 0.5 grid, so a 1-wide gap/gate between solid walls is covered by the walls' inflation and nobody passes (MCP instructions should say "gates/doorways at least 1.5 wide").
- world: placeParts dryRun → {placed:0, cost, missing, ids:[], dryRun:true, count}; validation errors still throw in a dry run; a real call with missing materials throws "Not enough materials: missing ...". removeParts → {removed, collapsed, refund, collapsedIds}; box selects parts whose centre (x, y+sy/2, z) is inside. Refunds (parts, stations, dismiss) stop at the storage cap: removeParts/removeStation report the rest as `lostNoStorage`; a dismissed unit's goods that do not fit drop as loot.
- world: plots carry an extra `public` boolean (true only for the crater, CRATER_PLOT). landState().housing is a number = BASE_HOUSING + beds (settler capacity). stats: raided = items stolen from this land, stolen = items this land stole.
- world: planted trees start as saplings (amount 0) and become full after regrowS. A depleted node's gather order switches only to nodes of the same type within 14 on the same plot (or among wild nodes for a wild node, plotId null). saveBlueprint stores y relative to the lowest part (min y -> 0) and returns {id,name,author,partCount,cost}; placeBlueprint x,z is the local min corner after rotation.
- world: ranged units need a clear line (no solid part) to shoot a unit; against a part/station they may fire when the first part in the way belongs to the target land (the shot damages that part). Shots hit only units of the target's land, stop at any solid part and damage it only if it belongs to the target's land. Melee needs no line of sight.
- world: equipUnit needs the settler on its own land; dismissUnit returns carry+weapon to stock on its land, else drops them as loot. A move/guard order for a dog outside its land, and move/gather/raid/home for a ballista, are skipped (orderUnits → {ordered, skipped:[{id,reason}]}; throws if none could take it). Raids grab once then go home and idle. Truce: units of the land that are not idle on it get a 'home' order; they never start fights while in truce but still retaliate.
- world: presence uses game time (world.time, persisted). join() marks the player online. Events: 'destroyed' and 'kill' also carry byPlotId; 'land', 'nodes', 'hp' and 'plot' are collected and emitted at the end of the next tick (at most one 'plot' per plot per tick; no timers). A non-v2 save is moved aside with `storage.backup('.v1.bak')`, an unreadable one with `.corrupt`.
- client: the welcome carries no CONFIG, so the client derives GRID from plots.length and WILD from worldSize and assumes PLOT_SIZE 24 (SPEC "Map"); the crater is `plot.public` or the centre index. Part/station `rot` is drawn with the world/nav convention (three.js yaw, rotation.y = rot in radians).
- client: WS commands sent: station x/z are local land coordinates; equip sends one {t:'equip'} per unit (weapon null = unequip); a group move/guard is sent as one order per unit spread around the clicked point; market offer sends only non-empty `give.items`/`give.blueprints`/`want.items`. Gather/raid go only to settlers, move/home skip ballistas. Chat is shown from {t:'event', kind:'chat', name, text}.
- client: unit states translated for the UI: idle, walking, harvesting, hauling, full, fighting, guarding, raiding, blocked (unknown words are shown as-is). `land.housing` is read as the settler capacity (number).
- world/market: storage in use = stock + escrow of the player's open offers (Market.escrowTotal/usedBy); deliveries, crafting and acceptOffer check it, so cancelling an offer never overflows the cap. landState() adds `used` and `escrow`. A raid that empties the stock also takes escrowed goods (most valuable first, oldest offers first) and cancels every offer it touched (the rest goes back to stock).
- world: reclaimIdlePlots(ms) drops players with no socket whose last presence (`lastSeen`, persisted, or the last MCP touch) is older than ms of game time and whose land has no parts and no stations (built lands: see pass 3 reclaim): player, token, units, the land's nodes, its offers (escrow lost), offers addressed to it (refunded to their sellers) and its blueprints; the plot is reset and 'plot'/'nodes' are emitted.
- world: a planted tree does not block movement while it is a sapling or a felled stump (amount 0); plantTree keeps PLANT_SPACING (= 2*(0.45+0.3)+1.5 = 3) from every solid node (trees, rocks, veins, saplings included), so trees can never close a ring. Natural nodes keep blocking as before.
- world: units never make a dry run fail; on a real placement (parts or a solid station) the land's own mobile units in the way are moved to nav.nearestFree, foreign units (and ballistas) still block. plantTree ignores units.
- world: support depends on the shape below: box/cylinder hold anything over their footprint, a wedge only over a 0.3-deep strip at its high (-z) edge, a cone/pyramid/sphere only a part whose centre is within 0.25 of its tip. The same rule decides collapses.
- world: notice cooldowns store an expiry time and are pruned every 5 s of game time. index.js: the per-IP join limiter deletes IPs with no live players and no joins in the last minute (on check and every minute).
- index.js: errors for the browser and for MCP are both English. {t:'state'} is a delta (state-delta.js): `units` = new/changed units in full, `moves` = [id,x,z,angle,hp,state] for units that only moved, `gone` = removed ids, shots/loot complete; `full:true` (sent after welcome and every 10 s) replaces the set.
- mcp: get_world adds, for every other owned land, `stockpile_world` and `defences` (solid parts within 8 and stations within 10 of its stockpile: ids, world positions, hp; nearest 40) and `foreign_units_near_you` (foreign units on or within 12 of your land). market_offer `give` is optional.
- server/client: land banner colours are saturated (no near-white); the land sign sits 0.9 into the wild strip and its board is drawn over the strip's trees.
- rules (pass 2, current): part HP = partMaxHp(part); the HP area floor grows with thickness: floor = ceil(largest face * sqrt(thickness * HP_MIN_THICKNESS) * fill * UNITS_PER_M3), thickness = smallest dimension (volume / largest face). A 0.1 wall has ~45% of the HP of a 0.5 wall; parts >= 1 thick keep cost * STRENGTH.
- pass 2 units: a shot fired at a unit homes in on it every sub-step (still stopped by solid parts); its range gets the extra flight a fleeing target needs. Raid notices name materials in lowercase.
- pass 2 market: MAX_BLUEPRINTS_PER_OFFER 3; MAX_STORED_PARTS 3000 blueprint parts per player, counting own blueprints and the snapshots in its open offers (checked on save, offer and accept). index.js only runs own COMMANDS keys (Object.hasOwn).
- pass 3 world: moving the stockpile (set_land_info) is refused while a foreign unit is on the land or within STOCKPILE_MOVE.FOREIGN_NEAR (12) of it (foreign settlers only, not those standing on their own land), for AFTER_ATTACK_S (60) game seconds after the land was raided or hit (part, station, or own unit on it), and within COOLDOWN_S (120) of the previous move; moving it to the same spot is not a move. player.attackedAt/stockpileMovedAt are game time and persisted.
- pass 3 reclaim: reclaimIdlePlots(ms, {builtMs}) frees empty lands after `ms` and built lands after builtMs (RECLAIM.BUILT_MS = 7 days; index.js: IDLE_BUILT_PLOT_DAYS) offline. Since stage 1 both are game time (the simulation has no wall clock): away = time - max(lastSeen, lastTouch). Game time runs at real speed while the server runs and stops while it is down, so a built land is freed after 7 days of the world running without its owner. When no land is free, join() frees the land of the offline player away longest if that is >= RECLAIM.FULL_MIN_MS (24 h). A player counts as present while online or within 5 min (game time) of an MCP call. The old `lastSeenAt` (epoch ms) is ignored when an older save is loaded.
- pass 3 rules: WEAPONS[].vsParts (bow/crossbow 0.5, hands 1; ballista attack 1) multiplies damage to parts; gates have PART.GATE_HP_MULT (3) times the HP; the ballista does 30 damage (two bolts kill a settler).
- pass 3 protocol: a hit that does not destroy a part/station no longer sends the whole plot: world emits 'hp' ([[plotId, id, hp], ...], batched per tick) and index.js broadcasts {t:'hp', hp}; the client updates the part colour/station in place. A destroyed part/station still sends {t:'plot'}. Joins are limited per token (JOINS_PER_MINUTE_TOKEN, 5) and per IP (JOINS_PER_MINUTE_IP, 20); a refused join closes with 1013 and the client retries with backoff (retry resets only on welcome).
- pass 3 colours: LAND_COLORS are 24 hues 15 degrees apart, listed in land order (plot ids without the crater; landColor(plotId)); touching lands (diagonals too) are >= 60 degrees apart. Saved lands keep their colour.
- pass 3 client: the Market form accepts at most 3 blueprints per offer (same as MARKET.MAX_BLUEPRINTS_PER_OFFER); the server message is shown as is.
- needs (sim): code in sim/needs.js (mixed into World). Ballistas have `needs: {}`. Self-care is an overlay (`u._care`) that runs instead of the order and never touches `u.order`/raid phase, so the same order resumes; a new order given during care is what resumes. Auto-defence/retaliation still runs before care unless the need being looked after is at 0; "fighting" for the seekAt rule = an `attack` order. Priority when several are low: thirst, hunger, energy.
- needs: no HOME_REGEN/campfire healing while hunger or thirst is 0 (otherwise regen 1 hp/s would cancel starvation 0.5 hp/s at home and nobody could starve). In truce nothing decays, no care starts and care in progress is dropped (a collapsed unit wakes).
- needs: hunger with no food in stock: the unit does not walk to the pile (retries after 15 s); a "no food in stock" notice at most every 60 s. Eating starts at the pile, delivers what the unit carries, then takes 1 food every eatS (the first after eatS). Collapse recovers at groundRecoverPerS during zeroSleepS.
- needs: water = own ponds and wells plus wild and crater ponds (plotId null or CRATER_PLOT), nearest by straight line; dogs use only their land's water. Pond reach is from its centre, well/bed reach from the footprint edge (bed 1.2); ground sleep is within RAID.REACH+1 of the stockpile; a bed is claimed by the unit heading to it. A care trip is given up after 120 s, or 10 s blocked, and that need waits 20 s.
- needs: penalties apply to walking speed, harvest rate and attack cooldown. View: needs are integers rounded up (0 = really empty); saves keep the exact values. Delta: `moves` entries are [id, x, z, angle, hp, state, needs?], where `needs` holds only the needs that changed since they were last sent; a change of needs alone makes an entry only at a step of 5 or more (NEEDS_STEP) or when a need reaches 0, otherwise it waits for the next keyframe or the unit's next move. 'kill' events carry `cause` (null for combat/traps, 'hunger'|'thirst'). Notices: a unit starving or dying of thirst (30 s per unit), a unit collapsing from tiredness, and "your land has no water" (60 s).
- ponds: walkable, never deplete; for building they occupy radius size/2 (0.8). A pond may be removed only with a well on the land (also when the land has several ponds). Gathering one is refused ("cannot be gathered"). plantBush shares plantTree's rules (PLANT_SPACING, starts bare, full after regrowS); no WebSocket plant command exists (none for trees either).
- save: version-2 saves now carry `features: ['needs']`; one without it is migrated in load(): units get NEEDS.START, every claimed land with no pond and no well gets one pond (away from the stockpile and its buildings), and the wild strips/crater get WILD's ponds if they have none (so units abroad can drink).
- mcp: get_land adds `needs` {water_sources, nearest_wild_pond, food_in_stock, fruit_bushes, beds, advice} and a top-level `problems` list; units show `needs`; nodes have `water: true` for ponds. New tool plant_bush (23 tools).
- tests: clearNodes helpers delete ponds directly (removing one now needs a well); 'crafting needs the station', 'storage cap blocks crafting' clear the nodes and the archer test moves the other settlers away (the start-node layout changed with the new START/WILD counts).
- client needs: bars/icons/warnings appear only when RULES.NEEDS exists and units carry `needs` (older servers: nothing changes). Need colour: >seekAt green, <=seekAt yellow, <LOW_AT orange, 0 red. "Sleeping on the ground" = units in state 'sleeping' minus beds on the land; "no water" = ponds (NODES[].water) on the land + stations with `water` == 0. A sleeping settler standing within a bed's footprint (+0.2) is drawn lying on that bed. Right-click on a pond = move there (never gather); the placement ghost treats a pond as radius size/2. `moves` tuples may carry a 7th element (the changed needs).

## Determinism (stage 1)

Every player's browser will re-run the world and compare state hashes, so the simulation must
give bit-identical results on every machine and engine. Rules for anyone touching the
simulation modules (`world.js`, `units.js`, `needs.js`, `market.js`, `nav.js`, `world-geom.js`,
`rules.js`, `config.js`, `dmath.js`, `emitter.js`; `test/determinism.test.js` enforces most of
them):

- **Fixed tick.** `world.tick(count = 1)` advances whole ticks of `TICK_DT` = 1/`CONFIG.TICK_HZ`
  s; there is no dt argument (`tick(0.1)` throws). `world.time` is a getter, `tickCount /
  TICK_HZ`, never accumulated. Countdown timers inside the simulation subtract the constant
  `TICK_DT` once per tick (IEEE arithmetic is exactly specified, so they are deterministic);
  timestamps (`lastSeen`, `lastTouch`, `offlineAt`, `attackedAt`, `stockpileMovedAt`, offer
  `createdAt`) are `world.time`. `server/index.js` runs a real-time accumulator that calls
  `tick()` for every 1/TICK_HZ s that passed, at most 5 per timer callback (a longer stall slows
  the world instead of spiralling).
- **No wall clock, no outside randomness.** No `Date`, `performance`, `Math.random`, `crypto`,
  `process`, timers or microtasks in simulation modules. Randomness comes from `world.rng`
  (mulberry32, its state is saved). Player AI secrets come from the injected `newSecret()`
  (index.js: `crypto.randomUUID`; the default is a deterministic counter for tests) and are not
  part of the state hash.
- **Inputs at tick boundaries.** Commands (orders, building, market, `setOnline`, `touch`,
  `reclaimIdlePlots`, `setReclaimRules`) are method calls between ticks; they act at the current tick's game time.
  The same inputs between the same ticks give the same world.
- **Math.** Use `dsin`, `dcos`, `datan2`, `dhypot`, `PI`, `TAU` from `dmath.js`, and
  `cosSinDeg(deg)` / `rotVec` from `world-geom.js` for rotations (exact for multiples of 90).
  Never `Math.sin/cos/tan/atan/atan2/hypot/pow/exp/log/cbrt` or `**` (not exactly specified);
  `+ - * /`, `Math.sqrt/floor/ceil/round/abs/min/max/imul`, `%` and integer bit operations are
  exact and allowed. `x ** 2` becomes `x * x`; repeated factors are multiplied in a loop.
- **Order.** Every sort has a total order: after the real keys, a final tie-break by id
  (`idCmp`, numeric part first) or by item key (`strCmp`, code-unit order; never
  `localeCompare`). Maps and Sets iterate in insertion order, and save/load re-inserts in the
  saved order, so a loaded world iterates like the running one. Do not let behaviour depend on
  the key order of objects that came from a client (bags from offers: sorts break ties by key).
- **Pathfinding budget is counted.** Per tick at most 16 A* searches and, after the first, only
  while the searches of that tick expanded fewer than `PATH_EXPAND_BUDGET` (40000) cells in total
  (`findPath` returns `expanded`). Never a time budget.
- **Full state.** `world.snapshot()` is the whole simulation state and is what `save()` writes:
  exact unit fields plus every internal (`units[].sim`: cooldowns, phase, goal, path and index,
  queued flag, stuck/repath timers, care plan, care cooldowns and hold, retaliation target, trap
  cooldown, harvest progress), shots in flight, the path queue, Rng state, id counter, regrow
  timers, wanderer timers, notice cooldowns, presence, the market. `loadState(snapshot)` restores
  it; a world saved at tick N and loaded continues exactly like the original (test). A new field
  on the world, a unit, a shot or a player must be added to `snapshot()`/`_unitSave` (and
  `loadState`/`_loadUnitSim`) or listed as derived in `test/determinism.test.js`; that test
  fails until it is classified. Derived indices (`nav`, `_solidGrid`, `_partById`,
  `_stationById`, `byPub`, `bySecret`) are rebuilt on load.
- **State hash.** `world.stateHash()` = cyrb128 (four 32-bit `Math.imul` lanes, 32 hex chars,
  synchronous) of `canonicalJson(snapshot({ secrets: false }))`: object keys sorted, numbers in
  JSON's exact shortest form (non-finite → null), AI secrets left out (public keys are in). Presence (`online`,
  `offlineAt`, `lastSeen`, `lastTouch`) is included because it drives truce.
- **Portability.** Simulation modules import only each other (relative `./` imports, all inside sim/) and never
  `fileStorage` (server/storage.js) or anything from Node. The world talks to the outside through `Emitter` events,
  the injected `storage` ({read, write, backup}: `fileStorage(path)` in index.js and tests,
  `memoryStorage()` in tests and browsers) and `newSecret`. `console.error` is the only host
  service used (it exists everywhere).
- **Saves.** Features `['needs', 'tick']`. A version-2 save without `tick` loads as before:
  `tick = round(time * TICK_HZ)`, units get default internals, offers get `createdAt` 0 (their
  ids keep the oldest-first order), presence starts offline. index.js marks every player saved
  as online offline right after loading (nobody is connected to a server that just started).
- world: unit `hp`, part/station `hp` and needs load exactly (a positive value is kept, no
  rounding or clamp to 1); a sleeper is saved where it lies, with its care plan (`bedFrom`).
- market: offer `createdAt` is game time in seconds (the host gives `time()`); `seizeEscrow`
  takes from the oldest offers first, ties by offer id.
- **Reclaim is a rule, not a host timer.** `_step` runs `reclaimIdlePlots` every
  `RECLAIM.EVERY_TICKS` (one game minute) with `world.reclaimRules` = `{emptyMs, builtMs}`
  (defaults `RECLAIM.EMPTY_MS` 30 min, `RECLAIM.BUILT_MS` 7 days; constructor option `reclaim`).
  The rules are state: saved as `reclaim`, hashed, kept by a loaded save, changed only by the
  command `setReclaimRules` (index.js applies `IDLE_PLOT_MINUTES`/`IDLE_BUILT_PLOT_DAYS` that way
  right after loading, like the "everyone offline" step: both are host inputs at that tick).
- **Canonical names.** Player names are canonical when created (`cleanName`: no control
  characters, white space collapsed to one space, trimmed, cut to 20, trimmed again; `_uniqueName`
  cuts the base so `"<base> <n>"` has no double space and at most 20 chars) and loaded verbatim
  when already canonical. Name matching folds ASCII A-Z only (`asciiLower`); white space is a
  fixed list (`trimWs`/`collapseWs` in world-geom.js), never `\s`, `trim()` or `toLowerCase()`,
  whose Unicode tables differ between engine versions (Unicode 16 lowercases U+A7CB to U+0264).
- **Rotations** are rounded to 0.001 and then wrapped into [0, 360), so a rot that rounds to 360
  is stored as 0 and reloads unchanged.

## Stage 2: GameHost, tools, identity (host)

- **GameHost** (`sim/host.js`) holds what `server/index.js` did between a socket and the World:
  join, per-connection validation and limits, the WebSocket commands, chat, state deltas
  (`StateEncoder`, keyframe every 10 s), forwarding of plot/hp/nodes/market/event to joined
  connections and of `land` and `notice` events to their player only, one connection per player
  (a second join with the same key closes the first with 4000 'replaced'; the player stays
  online). `index.js` is the Node shell: HTTP, static files (now also `/sim/*`, which
  `client/identity.js` imports), WebSocket → `open/receive/closed`, the real-time loop calling
  `advance(due)`, file storage, per-IP limits, signals.
- GameHost has no clock: every time limit is game time (`world.time`), advanced by the caller.
  `DEFAULT_LIMITS`: 60 messages per game second (more are dropped), 200 closes with 1008, a raw
  string over 8192 chars closes with 1009, chat every 0.7 s, join timeout 10 s (checked in
  `advance`), 5 joins per minute per public key (`startServer({joinsPerMinuteToken})` /
  `JOINS_PER_MINUTE_TOKEN` still set it), tool calls 20 burst + 10/s per player.
  `receive(connId, msg)` takes an object or a raw JSON string (so malformed input still counts
  against the rate limit) and returns a Promise only for `join`.
- Per-address limits stay in `index.js` through GameHost's optional `gate` option:
  `gate.check({remote, pub, isNew})` → null or `{message, code, reason}` refuses a join (1013 for
  the per-IP join window, 1008 for players per IP), `gate.joined({remote, playerId, isNew})`
  records a new player. `isNew` = no player has this key and the join's `legacyToken` does not
  claim an old save's player (a failed claim is an ordinary new player).
- **Joins sign the host** (`sim/auth.js` `joinText(host, nonce)` = `"erafaber-join:<host>:<nonce>"`;
  the join carries `host`). GameHost needs `hostIds` with `auth` and refuses a `host` not in it
  (1008 'wrong host'), then verifies the signature against that name. `server/index.js` answers
  to `localhost`, `127.0.0.1` and `[::1]` at its listening port (also bare on 80/443) plus
  `PUBLIC_HOSTS` (comma list, lowercased: what browsers see as `location.host`). The Host
  header is never trusted for this (a relaying host sets it to anything).
- Join nonces: `auth.newNonce(random)`; `random` is a GameHost option (default
  `globalThis.crypto.getRandomValues`; index.js passes node:crypto's). Without `auth` (tests) the
  nonce is a counter and any join is accepted (`pub`, if given, is taken as is). A nonce is used
  for one join attempt; a failed proof answers an error and closes with 1008.
- `welcome.you` = `{id, plotId, aiSecret}` (no token). `{t:'tool', id, name, args}` →
  `{t:'toolResult', id, ok, result | error}`; `id` is echoed when it is a string (<= 64) or a
  number, else null. The HUD reads `you.aiSecret` (labelled "AI secret").
- **Tools** (`sim/tools.js`): `TOOLS`, `INSTRUCTIONS`, `callTool` (which does `world.touch`,
  refuses unknown names, non-object args and unknown players). Distances in `get_world` /
  `get_land` use `dhypot` (same results in every engine). `server/tool-schemas.js` exports
  `TOOL_SCHEMAS` (zod raw shapes) and `inputSchema(name)`; `server/mcp.js` re-exports
  `analyze`, `worldOverview`, `needsReport`, `INSTRUCTIONS` for older imports. The HTTP MCP
  endpoint's bearer token (or `?token=`) is the player's `aiSecret`.
- **World identity**: `player.pub` (hashed state) replaces `player.token`; `player.aiSecret` and
  `player.legacyToken` are the secrets (`snapshot({secrets:false})` leaves them out; constructor
  option `newSecret`, `newToken` now throws). `join(name, pub = null, {legacyToken})`: same key
  → same player (renamed); `pub` null → always a new player (tests, scripts). `getPlayerByPub`,
  `getPlayerBySecret`, `findClaimable(legacyToken)`.
- **Old saves with tokens: claimed once with the old token, never by name** (names are public:
  `plot.ownerName`). A saved player without `pub` loads with `pub: null`, a fresh AI secret and
  its old `token` kept as `player.legacyToken` (printable ASCII, 8-200 chars; index
  `byLegacyToken`, derived). Like `aiSecret` it is written by `snapshot()`/`save()` and left out
  of `snapshot({secrets:false})` and the hash, so it survives saves until used. A join with a key
  and `legacyToken` equal to it takes the player over (key stored, token set to null, new AI
  secret); a wrong or missing token is an ordinary new player. Keyless players made by
  `join(name)` have no token and can never be claimed.
- client: `client/net.js` sends `localStorage` `erafaber.token` (a stage 1 browser's token) as
  `legacyToken` in its join to the page's own server, the only one that issued it, and removes it
  after a welcome; `erafaber.joined` = '1' after a welcome makes the login screen auto-connect.

## Stage 2: solo in the browser, identity UI (client)

- **Mode.** `client/site.js` `detectMode()`: `client/site-config.js` exports `SITE = {mode: null}`;
  `scripts/build-site.mjs` writes `dist/site-config.js` with `mode: 'static'`. With `null` the page
  asks `/api/health` and plays against the server only if the answer is JSON `{ok: true}` (a
  static host's 404 or SPA fallback page means static). Never the hostname. 'server': WebSocket to
  `location.host` as before (stage 1 token sent as `legacyToken` only there). 'static': the world
  runs in this tab.
- **Transports** (`client/transport.js`): `{hostId, open, send, close, onMessage, onClose}`;
  `Net(handlers, makeTransport, {useLegacyToken})` makes one per attempt and keeps the reconnect
  rules (no retry on 4000 or 1008, except 1008 'join timeout': a page too busy to answer the hello
  within 10 game seconds retries). `LocalHost(worldId)` owns the worker; `LocalTransport(local)` is
  one connection to it. The local world's join signs `local:<worldId>` (the worker's only host id),
  so a local signature is useless to any other host.
- **Local world id**: 16 hex chars, made on "Start a world in this browser", kept in
  `localStorage` `erafaber.localWorld`. With `erafaber.joined` = '1' the page resumes it at once.
  The world uses the default seed (1) and default reclaim rules, like the Node host.
- **Worker** (`client/host-worker.js`, module worker): Web Lock `erafaber:world:<id>` held for its
  whole life; when taken it posts 'busy' and queues for the lock, so a second tab shows
  `single-host` and takes over by itself when the first tab closes (BroadcastChannel who/here
  handshake when `navigator.locks` is missing). Then `openIdbStorage`, `new World({storage,
  newSecret})`, `load()`, every saved-online player set offline (as index.js does), `GameHost` with
  `createAuth()` and `hostIds: ['local:<id>']`; a new world is saved at once. Messages to the page
  are JSON text (RULES holds functions, which a structured clone refuses), encoded once per
  broadcast.
- **Clock**: `performance.now()` decides how many ticks are due; the world only sees
  `host.advance(n)`. On time: one tick per advance. Behind: chunks of `TICK_HZ` ticks (one state
  frame per game second) until 12 ms of work, then yield through a MessageChannel (setTimeout(0)
  is clamped) so page messages run in between; otherwise a timer for the next tick. The backlog is
  capped at 10 game minutes (`MAX_BACKLOG_TICKS`): a longer stop (sleeping laptop) counts as a pause,
  like a closed tab (the world does not run while no tab hosts it). Measured: 60 s of blocked worker
  caught up in about 0.26 s, slices at most 12 ms, the page's longest main-thread gap 16 ms
  (Chromium) and 29 ms (Firefox). A frozen page (CDP lifecycle 'frozen') does not freeze its
  dedicated worker in Chromium: the world kept time by itself.
- **Saves** (`client/idb-storage.js`, database `erafaber-worlds`, store `saves`, key
  `world:<id>`, value `{v: 1, text}`; separate from the identity database so neither owns the
  other's version). `World.save()` is synchronous: `write(text)` updates the in-memory copy (what
  `read()` returns) and queues an IndexedDB write. One writer per storage: operations run one at a
  time and queued writes collapse into the latest text. Each write is one `put` in its own
  transaction; IndexedDB transactions are atomic, so a crash or a killed worker leaves the previous
  save or the new one, never a mix. A failed write keeps the text and the next save retries (the
  page shows a toast). `backup(suffix)` (a corrupt save) moves the text to `<key><suffix>`.
  The worker saves every 5 s and when the page asks: `visibilitychange` to hidden, `beforeunload`
  and `pagehide`. `beforeunload` matters: on a reload Firefox killed the worker before a save asked
  at `pagehide` was written; asked at `beforeunload` it lands (resumed tick >= tick at reload in
  both engines). A closed tab without those events loses at most 5 s.
- **Key UI** (`client/account.js`): `key-warning` once a land is claimed while
  `identity.hasExported()` is false (after the first-visit help card is closed; "Remind me later"
  hides it for 10 minutes; a "Key not saved yet" badge in the land card and a dot on the key
  button stay). Account panel (key button in the land card): public key, saved status, export,
  import (also on the join screen), forget. Import checks the file (`previewImport`); replacing a
  key that was never exported needs a confirmation that says its land will be lost; in game the
  page then reloads and joins with the imported key (the local world is saved first). Forget
  (confirmed, with a stronger text if the key was never exported) clears `erafaber.joined`, sets
  `erafaber.keyless` (the join screen then says to import the key file) and reloads.
  `identity.storedPublicKey()` reads the key without creating one.
- **Connect my AI** in a local world shows `ai-local`: the helper steps and the link (see "AI
  helper" below); on the Node host it shows the HTTP commands with `welcome.you.aiSecret` (the
  `you.token` stopgap was already gone in stage 2a).
- **Tests and hooks**: `window.__game` has `mode`, `net`, `account`, `local`; `local.stats()`
  (tick, behind, dropped, maxSliceMs, catchUpTicks, saves, lastSaveMs, players) and
  `local.stall(ms)` (blocks the worker like a frozen tab, at most 2 min) are for tests.
  Headless Chromium and Firefox never hide a tab (another page in front, a minimized window: still
  'visible'), so hidden-tab behaviour was checked with a blocked worker and a simulated
  `visibilitychange`.

## Stage 2: AI helper (`helper/`, `client/ai-link.js`)

- **Shape.** `helper/index.js` (CLI, `npm run helper`, `bin` `erafaber-helper`) = `helper/args.js`
  (options) + `helper/link.js` (`TabLink`: the WebSocket server, pairing, forwarding) +
  `helper/mcp.js` (`buildHelperServer`: an `McpServer` on stdio, `StdioServerTransport`). The tools
  are `pair` plus every entry of `sim/tools.js` `TOOLS`, registered with `t.description` and
  `inputSchema(t.name)` from `server/tool-schemas.js` exactly like `server/mcp.js`: nothing is listed
  by hand. The MCP instructions are a short "pair first" paragraph followed by `INSTRUCTIONS`.
  Server name `erafaber` (same as the HTTP endpoint), version `HELPER_VERSION` 1.1.0 (link protocol 3). Closing stdin
  (the AI client quits) stops the helper; logs go to stderr only.
- **Port.** 127.0.0.1 only (never 0.0.0.0, never `localhost`, which may resolve to ::1). Default
  47800, fallback 47801-47809 (the first free one; `PORT_COUNT` 10): two or more helpers on one
  machine each take the next port. `--port N` listens on N only (the player types N under "The
  helper runs on another port" in the panel; kept in `localStorage` `erafaber.aiPort` and scanned
  first); `--ports A-B` changes the range (tests); `--port 0` any free port. All ports taken: exit 1
  with a message naming the range.
- **Origin.** The WebSocket upgrade is refused (HTTP 403) unless `Origin` is one of the allowed
  origins: `DEFAULT_ORIGINS` = `https://erafaber.gmvale.workers.dev` (the published site, delivery `deploy`), `--origin URL` (repeatable) and
  `ERAFABER_ORIGINS` (comma list), plus, only with `--dev-origins`, `http(s)://localhost`,
  `127.0.0.1` and `[::1]` on any port. Development origins are off by default (until 2026-12-12 they
  were on, so any local web page, say another project's dev server or a notebook, could open the
  helper's socket); `npm run helper`, the tests and the scenario pass them, and the panel adds
  `--dev-origins` to the commands it shows when the game itself is served from a loopback address.
  `--no-dev-origins` is still accepted (it is the default). A missing Origin, the string `null`, an
  origin with a path, and look-alike hosts are refused. The `Host` header must be a loopback name
  too (DNS rebinding). Browsers set Origin themselves, so a web page of another site can neither
  pair nor drive the helper. A program outside a browser can forge both headers, and any program on
  the machine (another OS account, a sandboxed app, a container on the host network) can listen on
  a free port of the range: pairing therefore does not rest on Origin, it rests on the code and on
  a PAKE (next items).
- **One shared module.** `client/link-crypto.js` holds everything both sides must agree on: the
  protocol version, the port range, the code alphabet, length and lifetime, the guess limits, the
  prove and confirmation timeouts, the frame limits, the close codes, the code helpers
  (`newPairingCode`, `formatCode`, `normalizeCode`), the key exchange and the sealed channel.
  `helper/link.js` and `client/ai-link.js` import it (and re-export what their callers used), so
  they cannot drift; a test checks the relations between the numbers.
- **Who makes the code.** The tab: one code per "Link my AI". It offers a pairing run to every
  helper that greets it, so the player sees one code whichever port their AI's helper took. The
  code never travels from the helper to the AI either: the player reads it to the AI, which is the
  point (it binds this tab to this AI).
- **Pairing is a PAKE: CPace** (draft-irtf-cfrg-cpace, the X25519 / SHA-512 suite), protocol v3,
  WebCrypto only (X25519, SHA-512, HKDF, AES-GCM in Chromium, Firefox, Safari and Node) plus about
  20 lines of BigInt for Elligator2, which WebCrypto lacks. SPAKE2 was not an option without a
  library: WebCrypto cannot add curve points. History: v1 sent the code in clear; v2 (PBKDF2 of the
  code, 100 000 rounds, then HMAC proofs) hid it, but anyone who recorded one pairing (a relay on a
  port of the range, or a fake tab at the helper, which received the helper's proof) could test
  guesses offline against the helper's proof: the 39-bit code fell in about 43 GPU-days, or hours
  with rented GPUs, and then every recorded frame opened and a live relay could inject both ways.
  v3, one run:
  - `g = Elligator2(SHA-512(lv_cat("CPace255", code, zero pad, "erafaber-link-v3", sid))[0..32])`,
    `sid = helperNonce | tabSalt` (the nonce from the helper's hello, the salt from the offer).
  - Tab: `ya` random, `{t:'offer', salt, y: X25519(ya, g)}`. Helper, only once the AI called
    `pair`: `yb` random, `Yb = X25519(yb, g)`, `K = X25519(yb, Ya)`. Low-order shares are refused
    (WebCrypto throws on an all-zero result; checked again by hand).
  - `ISK = SHA-512(lv_cat("CPace255_ISK", sid, K) | lv_cat(Ya, "") | lv_cat(Yb, ""))`;
    HKDF-SHA256 of it gives the helper's tag, the tab's tag and one AES-256-GCM key per direction.
  - Helper → tab `{t:'prove', salt, y: Yb, mac: helper tag}`; the tab checks the tag and only then
    answers `{t:'proof', mac: tab tag}` (else `{t:'nack'}`); the helper checks that and pairs; the
    first sealed frame is `{t:'paired', client}`.
  - Each offer is used for one run: the helper clears it when it proves, and the tab sends a fresh
    offer after a `nack`. `pair` waits up to 1.5 s for that next offer.
  Not checked against the draft's test vectors (the tests check the properties: generators on the
  curve, same code → same keys, wrong code and low-order shares refused, a run used once).
- **What the link protects against, and what it does not.** It does:
  - Offline guessing: a recording of a whole pairing (relay, fake tab, fake helper) gives no value
    to test a code against, not even the right one (a test records a pairing and checks that the
    right code reproduces neither tag nor key).
  - Online guessing: each run tests one code. The helper's `pair` locks after 5 wrong codes for
    60 s; the page takes `MAX_WRONG_PROOFS` (10) wrong proofs per port and search (reconnecting
    does not reset it), one prove at a time, then closes that connection and does not scan the port
    again. A program on the range thus gets at most 10 x 11 ports = 110 guesses per search, about
    one chance in 6 x 10^9 at 30^8 codes; a fake tab at the helper gets one guess per `pair` call.
  - Reading or changing the session: after pairing every frame is sealed, counters as nonces; a
    replayed, reordered, dropped (the next one arrives out of order) or changed frame, or an
    unsealed one, closes the link on either side (tested both ways through a relay). Keys are
    ephemeral, so a code that leaks later (a screen share, the AI conversation) opens nothing
    recorded before.
  - Code churn: nothing a helper connection sends changes the code on screen. `codeRevoked` is not
    authenticated: it only gets that connection a fresh run with the same code (at most
    `MAX_REVOKES` 3 per code, then the page closes it). The code changes on the page's own clock
    (`CODE_TTL_MS` 5 min; after `CODES_PER_SEARCH` 3 codes, 15 min, the page stops waiting: state
    `off`, "click Link my AI") and after a pairing that did not finish (a helper took the page's
    proof and did not confirm within `CONFIRM_TIMEOUT_MS` 10 s).
  - Holding the helper's slots: at most `MAX_TABS` (4) unpaired connections; one that does not offer
    within `OFFER_WAIT_MS` (5 s), or waits longer than `UNPAIRED_MAX_MS` (the tab's 15 minutes plus
    one), is closed; when the slots are full the oldest unpaired one (not mid-prove) gives way with
    4429, so a fresh click gets in. The page treats 4429 like 4409: it says "the helper on port N
    turned this page away ..." and tries that port again (5 times, backing off).
  - Slow pairing: `pair` answers as soon as one tab proves and calls off the others, so a silent
    fake tab no longer holds every pairing for the 5 s prove timeout; the page waits 10 s for the
    confirmation, twice the helper's prove timeout.
  It does not:
  - Stop a program on this computer from denying service. It can listen on every free port of the
    range before the helper starts, close in front of the page, or keep replacing the page's
    connection at the helper. The page then says a helper turned it away or that none answered;
    the player sees it and can restart the AI client or use `--port N`.
  - Stop the player from reading the code to the wrong program, or a program that reads the screen
    or the AI conversation within the code's lifetime and wins the race to pair.
  - Make tool results trustworthy: they carry other players' free text (names, signs, offers), and
    the AI client acting on them is the AI's own business (BACKLOG "Untrusted text").
  - Protect anything on a machine whose own account is compromised: such a program can read the
    browser profile or drive the AI client directly.
- **Code format and lifetime.** 8 characters of `ABCDEFGHJKMNPQRSTVWXYZ23456789` (30 symbols, no
  I L O U 0 1; 30^8 = 6.6e11), uniform (rejection sampling over `crypto.getRandomValues`), shown as
  `ABCD-EFGH`; `pair` ignores case, spaces and dashes. With a PAKE only online guesses count, so 8
  characters are enough (longer codes were the fallback if no PAKE fit in WebCrypto). Two clocks:
  the page's (`CODE_TTL_MS` from when it made the code, above) decides what the player sees; the
  helper's bounds each offer (`CODE_TTL_MS` from when it received it: `sweep()` every second and
  before each `pair`, then `{t:'codeRevoked', reason:'expired'}`, and `pair` answers "The pairing
  code expired"). Single use: an offer is spent by one prove; `pair` while paired answers "Already
  paired", and a second `pair` while one runs answers "already running". Guessing: `MAX_WRONG` (5)
  wrong codes in a row lock `pair` for `LOCK_MS` (60 s), even for the right code, and every waiting
  tab gets `{t:'codeRevoked', reason:'guesses'}` (the panel says so; the code stays the same).
  Tags are compared in constant time. Neither the code nor a guess is ever logged or echoed in a
  tool result (log lines say "wrong code (n/5)").
- **What crosses the link.** Tab → helper: `{t:'offer', salt, y}`, `{t:'proof', mac}`, `{t:'nack'}`
  (pairing steps, only while not paired; a proof or nack only as the answer to a prove) and,
  sealed, `{t:'result', id, ok, result | error}` (only for an id the helper is waiting for; a late
  answer is ignored). Helper → tab: `{t:'hello', v:3, app:'erafaber-helper', version, nonce}`,
  `{t:'prove', salt, y, mac}`, `{t:'codeRevoked', reason}` and, sealed, `{t:'paired', client}` (the
  MCP `clientInfo.name`, shown as "Claude Code is linked") and `{t:'tool', id, name, args}`.
  Anything else closes the socket with 4400 on either side (binary frames, unsealed frames after
  pairing, a sealed frame out of order or that fails to open). Before pairing a frame is at most
  1024 characters on both sides (1009 above, checked before parsing). A helper of another protocol
  version is closed (4426) and the panel says "something on port N answered as a helper of another
  version" (it is not authenticated, so the panel does not claim it is the player's helper). Never
  the code, the key, the AI secret or the land's state beyond what a tool returns (tests check the
  wire and the plaintext inside the sealed frames, in Node and in both browsers); the page sends
  its host only `{t:'tool', id:'ai:<n>', name, args}`, through the page's existing game connection
  (`Net.send`, so the call acts for the tab's own player, in whatever world the transport is
  connected to: the helper knows nothing of worlds).
- **Validation and limits (helper).** The MCP SDK validates `args` against the strict zod schema
  before the handler runs, and `TabLink.callTool` checks the tool name and `safeParse`s again
  (defence in depth). WebSocket `maxPayload` 4 MiB (1009 above; 1 KiB before pairing), 50 messages
  per second per tab connection (4429; the page applies the same limit to each helper connection),
  at most 4 unpaired tabs (the oldest gives way), one paired tab (a new tab while paired: 4409),
  tool calls 20 burst + 10/s (as GameHost's per-player bucket), 8 calls in flight, 60 s per call.
- **Message size.** GameHost closes a connection on a raw message longer than `maxMessageChars`
  (8192), except a `{t:'tool'}` call, which may be up to `maxToolMessageChars` (131072; checked by
  a prefix test before parsing and by `msg.t === 'tool'` after). The largest arguments the schemas
  allow fit (`place_parts` with 200 parts of the longest numbers is about 50 000 characters,
  `remove_parts` with 600 ids of 64 characters about 41 000), so every call the tool description
  allows reaches the game, as on the Node host. The helper and the page still refuse a call over
  that limit (only a future schema could produce one) instead of letting the host drop the
  player's game connection. Results up to about 3 MiB (sealed: 4 MiB frames).
- **Unlink and loss.** "Unlink" closes the socket with 4100: the helper's later calls answer "The
  player unlinked the AI in the game ..."; when the tab's game connection ends for good (another tab
  joined, the world stopped: `Net` `closed`), `AiLink.gameStopped()` closes it with 4101 and the
  helper answers "The game stopped in the tab ... reload the game"; a closed tab or a lost socket
  (any other code) answers "The game tab that was linked ... closed ..."; calls in flight get the
  same text at once. The tab
  can link again (new code). A reload loses the link (the page does not reconnect by itself: a
  new code is needed anyway).
- **Page side** (`client/ai-link.js`, no DOM; `hud.renderAiLink(view)` draws it). States `off`,
  `searching`, `waiting` (code shown), `linked`, `notfound`, `lost`. Scanning starts only on the
  player's click (each closed port is a console error in both engines, and Chromium asks not to
  touch local addresses at page load): all ports at once; no helper → scan again after 2, 4, 8,
  10, 10... s for 2 minutes, then `notfound`; once a helper answered, no more scans (a port that
  answered 4429 is tried again; a port the page closed for misbehaving is not). The 3 s hello
  timeout starts at `onopen`, not at `new WebSocket`: while the browser's permission prompt is open
  the connection stays pending (Firefox waits up to 5 minutes). A pending tool call is registered
  before `Net.send` (a host may answer synchronously). Answers over ~3 MiB become an error.
  `localStorage` `erafaber.aiLinkedOnce` folds the setup step once an AI has linked.
- **https page → ws://127.0.0.1** (checked 2026-12-12). Mixed content: an explicit loopback IP is
  exempt in Chromium (Chrome LNA guide: "`ws://` connections initiated from an `https://` page are
  exempted from Mixed Content blocking" for local/loopback addresses; a hostname is not, hence
  127.0.0.1 and not `localhost`) and in Firefox (bug 1376309, "Allow localhost ws:// connections
  from secure origins"). Local Network Access: Chromium gates WebSockets since M147 (blink-dev
  "Intent to Ship: Local network access restrictions for WebSockets") and Firefox enables LNA by
  default on desktop since 153 (meta bug 1481298; `network.lna.websocket.enabled`): a public page
  needs the player's "loopback-network" permission ("apps on this device") and the browser asks
  at the first attempt. Measured with the built site served over https (self-signed, Playwright
  `ignoreHTTPSErrors`) and marked public (Chromium `--ip-address-space-overrides=127.0.0.1:P=public`,
  Firefox `network.lna.address_space.public.override`), Chromium 153.0.8010.12 and Firefox 155.0:
  without the permission Chromium fails at once with `net::ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS`
  (headless cannot answer the prompt) and Firefox leaves the socket pending (its prompt); with
  `grantPermissions(['local-network-access'])` the whole flow (code, pair, `get_land`,
  `place_parts`, unlink, link again, tab closed) passes in both, as it does from
  http://127.0.0.1 (a local page, no prompt). Neither browser refuses outright, so the panel says
  the browser may ask about "apps on this device" and that it must be allowed; when
  `navigator.permissions.query({name:'loopback-network'})` says `denied` it says how to allow it in
  the site settings (never query `local-network-access`: it crashes older Chrome renderers). Not
  checked: Safari (best effort), a real prompt in a headed browser.
- **Tests**: `test/helper.test.js` runs the helper in-process (MCP over `InMemoryTransport`) and as
  real processes over stdio, with the page's `AiLink` (WebSocket from the `ws` package carrying the
  page's Origin) in front of a `GameHost` + `World`, as the tab runs them.


## The chain (`sim/chain.js`, `sim/commands.js`, `sim/rule-versions.js`; delivery `chain-core`)

Formats in `SPEC.md` "Chain", the interface in `docs/plan/stage2.md` "The chain".

- **What is a command.** Every change a player or their AI makes: `join`, the WebSocket commands
  (`cmd`, only the command's own fields are signed: extra fields of the message are dropped),
  `tool` (MCP tool calls that change the world) and `touch` (read-only tool calls only mark the
  player as present: `lastTouch` is hashed state). A read-only call through the chain records a
  `touch` (none when the player was already touched at that tick) and runs the tool's handler
  directly, so the answer never changes state outside the chain. A tool missing from
  `READ_ONLY_TOOLS` is recorded whole: always safe. Chat is not a command (it changes no state).
  Going offline is a keeper input `offline {id}` (nobody is there to sign it); presence by
  signed heartbeats is for `one-world` (done by `world-node`: `beat` commands, "The World's node").
- **Failing commands are recorded and re-run.** A command that throws may already have changed
  something (`callTool` touches first); every node applies it and gets the same error. Arguments are
  applied in canonical form (`normalize`) by the keeper and by followers alike, so key order and
  non-JSON values never differ between nodes.
- **Own commands take effect at once.** The keeper signs its land's command (WebCrypto is
  asynchronous: well under a millisecond), then applies it at the tick current at that moment and
  records that tick. It is never queued for a later tick or block. Signing before applying keeps
  an applied command from ever lacking its signature. Commands are applied in submission order
  (sequence numbers) whatever order their signatures finish in.
- **Replay protection.** `seq` strictly increasing per land (gaps allowed: a keeper may drop a
  command, censorship is accepted in the test phase), `g` = the genesis id (a solo world's genesis
  includes its world id, so nothing signed for one solo world, or for the World, is valid in
  another), `tk` + 60 s expiry (a keeper cannot hold a command back and play it much later).
  Domain prefixes: `erafaber-command:v1\n`, `erafaber-block:v1\n` versus the join's
  `erafaber-join:`; link proofs are MACs of the CPace session, not signatures of the land key.
- **Keeper key.** A solo world's blocks are signed by a key made for that world and stored with it
  (`keeper:<worldId>`, non-extractable), not by the player's land key: the worker must never create
  the player's key (the page does, at the same time, and two keys would race), blocks must be signed
  before anyone joined a fresh world, and an imported key must not change who may sign the chain.
  `keepers` (in the chain data and the export) lists the allowed keys; `one-world` replaces the
  policy with `keeperOk`.
- **State commitment.** Blocks commit to SHA-256 of the canonical state (world snapshot without
  secrets, the per-land sequence numbers, the rules version): about 1 ms per block for a solo world,
  3.4 ms for 24 lands (measured in Node), done once per second. A snapshot is a valid start only if
  its digest equals what a block committed to, which needs a cryptographic hash. `world.stateHash()`
  (cyrb128) stays as it is: tests and the verification suite compare two runs with it, it is never
  a commitment and nobody trusts a value from another node through it.
- **Blocks end at whole seconds** of world time (tick multiple of `TICK_HZ`), except the last
  block of a world saved by a page that then closed (see below).
- **A block holds the tick after each of its entries.** An entry at tick `at` is applied before
  tick `at + 1` runs, so `from <= at < to`. A command recorded at the current tick (the player's
  click, an AI call, a tab going offline) therefore belongs to a block that ends after the next
  tick: `cut()` waits for it (`setKeeper` asks to run a tick first), and a save's open block ends one
  tick after the saved world, a tick the start-up runs on the loaded world before sealing. The
  first version ended that block at the saved tick: a block only its own keeper accepted (followers
  and `replayChain`: 'bad command tick', then every later block 'wrong height'), and a replay
  without the order the saved world had. Leaving such entries out of the block instead does not
  work: their effect is already in the saved world, whose digest would then differ from what a
  follower computes. The save runs no tick itself, so the clock never stands in its way (one tick
  past the saved world is within followers' 5 s of skew, and the start-up comes later anyway).
- **One check for what a keeper makes.** `checkBlock`'s form part (`_form`: height, link, ticks,
  rules version, keeper, clock, entries, sequence numbers, expiry, size) is the same function for
  a follower's block and for every block or draft a keeper makes: `cut()` (the clock there is its
  own stricter alarm, the tick having run), the open block of `saveState()`, and at start-up every
  pending draft before anything runs and every sealed one with the full `checkBlock`, signatures
  included. An invalid draft is refused (the start-up fails), never signed. A reorg already goes
  through `checkBlock` for the new branch.
- **A save does not wait for anything.** When the page asks for a save (hidden, closing), the
  worker writes, in the same task and with nothing cut, hashed or signed first
  (`ChainNode.saveState()`): the world as it is, the blocks signed so far, the chain state at the
  last signed block (`head` with its sequence numbers and rules version), and the blocks not signed
  yet as `pending` drafts, the open block last (without its state text) whenever anything happened
  in it (an order recorded at the very tick the tab closes included). A closing tab's worker is
  stopped within milliseconds: the first version cut and hashed the block first (a few ms more)
  and then lost the close-time save about half the time when a second tab took over (10 closes,
  5 lost, 5 to 16 ticks each; the build before chains: 0 of 10; this one: 0 of 12). The next
  start-up signs the drafts with the world's keeper key (`ChainNode.create({pending})`, the open
  block's state text computed from the loaded world) and checks the digest. If the tab lives on,
  the next block-end snapshot replaces the pending record; a snapshot older than one already
  written is never written over it (its blocks are). Site check: two saves with block signatures
  held 4 s (`holdSeals` worker hook) are answered at once, and a reload in that window resumes at
  the same tick or later; just before them, with the clock paused (`pause` hook) at a tick inside
  a block, the order is sent again and applied at that tick, and after the reload the exported
  chain holds it at that tick in a block ending one tick later and re-runs in Node.
- **Keeper budgets.** A keeper never cuts a block its own validator would refuse: land commands fill
  at most 3744 entries (256 kept for keeper inputs) and 8 MiB - 64 KiB, one land at most 300
  entries and 4 MiB per block; the rest wait (inbox bounded to 4000, 300 per land) or, for the
  keeper's own lands, are refused as "busy". Solo play is far below (2 connections at 60 messages
  a second, 10 tool calls a second).
- **Followers and role changes.** `receiveBlock` re-checks the head, the world's tick and the role
  after its asynchronous checks, so a block in flight when the node becomes keeper is refused
  instead of being run on a world that has moved on.
- **Clock.** The worker runs no tick beyond `floor((Date.now() - t0) * TICK_HZ / 1000)`
  (`local.stats().clockWaits` counts waits). `t0` = 2026-01-01T00:00:00Z: earlier than any solo
  world, so a solo world, which sleeps whenever no tab runs it, is always behind real time. A follower
  refuses a block more than 5 s (`CLOCK_SKEW_MS`) beyond its own clock.
- **Storage** (`openChainStore`, same database and store as before). The head record keeps its key
  `world:<id>` and gains `{v: 2, text, chain}`, so an older page opening it would still find the
  world in `text`. Blocks `chain:<id>:b:<height>`, checkpoints `chain:<id>:s:<height>`, the keeper key
  `keeper:<id>`. One transaction per save (blocks since the last save, new checkpoints, the head,
  pruning): a crash leaves the previous save or the new one. Kept: the last 3 checkpoints (every
  600 blocks) and the blocks after the oldest: 20 to 30 minutes of world time, at most about 1 MB
  of blocks plus 3 snapshots. Start-up loads the head snapshot and checks its digest against the
  head block (an alarm if it differs, e.g. a save edited by hand; the game goes on and the next
  save is consistent again). If the kept blocks do not lead from a checkpoint to the head, history
  restarts at the head.
- **Old saves are kept.** A `{v: 1, text}` save becomes the anchor of a new chain: block 1 links
  to `SHA-256("erafaber-anchor:v1\n" + canonical({g, state, tick}))` and the snapshot is the
  base of the export. The player sees nothing. A save that cannot be read is moved aside to
  `world:<id>.corrupt` (as before) and a new world starts.
- **Rules version in force** is chain state: committed by every block (`rules`) and by the state
  digest, kept per World object in a WeakMap (`rulesVersion(world)`, default: the newest version
  for a World outside any chain, such as the Node development host). It is not a World field: a
  field would also have to be listed in `test/determinism.test.js`, and the World does not need it
  until a behaviour change uses it.
- **To change a rule from now on** (a number in `RULES`, `CONFIG`, `RECLAIM`, `STOCKPILE_MOVE`, or
  any behaviour that changes the state hashes of the same commands):
  1. Add a version to `RULE_VERSIONS` (`sim/rule-versions.js`): `v` = previous + 1, `id` =
     `await rulesIdOf(v)` from `sim/chain.js` (run it after the change; `test/chain.test.js` fails
     with the expected id until it matches), `note`, and `heights: { world: H }` with H a block
     height of the World agreed and announced in advance (above the current height when the new
     site goes out). Solo worlds switch by themselves at the block after they start with the new
     code.
  2. Keep the old rule for blocks before the switch: either an `upgrade(world)` that changes saved
     state at the switch (e.g. `setReclaimRules`), or `if (rulesVersion(this) >= v) { new } else
     { old }` in the code. Never edit a number in place: nodes that re-run old blocks must get the
     old result.
  3. Add a test that re-runs a chain across the switch (as in `test/chain.test.js`, "a rule
     changes at height H") and run the `determinism` scenario.
  A node whose code does not know a version refuses the block that needs it ("update the game").
  Never change `SITE.genesis` once the World is live: a new genesis is a new World.
- **One chain.** `chooseBranch` counts, per branch, the distinct lands that existed at the fork
  and signed at least one command after it ("recent activity" = since the fork, which is minutes at
  most); a new land's activity does not count. `adoptBranch` re-runs on a scratch world from the
  newest checkpoint at or before the fork, through this node's blocks to the fork, then the branch
  (each block checked as a follower would), and only then loads the result into the live World
  (GameHost listeners stay attached); a bad block leaves everything as it was. Depth is limited to
  the kept history. The page gets `{t:'chain', reorg}` and a fresh welcome; it shows
  `chain-discarded`. The solo game never forks.
- **Page.** `chain-height` (under the minimap), `chain-alarm` and `chain-discarded` (closable
  notices). `window.__game.chain`: `height`, `hash`, `genesis`, `alarms`, `lastAlarm`,
  `discarded`, `exportBlocks()` (through `LocalHost._request('chain')`: `client/transport.js` is not
  part of this delivery), `stats()`.
- **Checked by hand** (ad-hoc Playwright script, not in the suite): Chromium 153 and Firefox 155
  played a solo world (orders, craft, an AI tool call), reloaded, migrated a `{v: 1}` save; each
  exported chain re-ran in Node with every block's state digest equal; a 121-block chain made in
  Node re-ran inside both browsers with every digest equal.

## Relay link (`client/relay-link.js`, `client/relay-crypto.js`, `sim/relay-proto.js`; delivery `relay-link`)

The contract is `docs/plan/stage2.md` "Transports" (RelayLink); the decision behind it, `docs/DESIGN.md`
"The network". The game does not use the link yet (delivery `one-world`); this delivery builds it,
the local relay and the no-WebRTC rule.

- **Shape.** `sim/relay-proto.js` (portable): the protocol subset, NIP-01 serialization and checks,
  filters, token buckets, and `RelayCore`, the relay side without a socket. `client/relay-crypto.js`:
  transport keys and Nostr signatures (secp256k1), room ids and room keys, sealing. `client/relay-link.js`:
  `RelayLink`, the providers `broadcastProvider()` and `relayProvider({own, reserve})`, `DEFAULT_RELAYS`,
  `siteRelays(SITE)`, `relayStatus()`. `scripts/dev-relay.mjs`: `RelayCore` behind a `ws` server.
  `scripts/measure-relays.mjs`: the measurement. `client/no-webrtc.js`: the guard. `sim/auth.js`: the
  land signature of a relay message.
- **The protocol subset** (checked against the NIP-01, NIP-11, NIP-42 and NIP-70 texts fetched from
  nostr-protocol/nips on 2026-12-13, not from memory). Client → relay: `["EVENT", ev]`,
  `["REQ", subId, filter...]`, `["CLOSE", subId]`. Relay → client: `["EVENT", subId, ev]`,
  `["OK", id, bool, "prefix: text", params?]`, `["EOSE", subId]`, `["CLOSED", subId, "prefix: text"]`,
  `["NOTICE", text]`. Events `{id, pubkey, created_at, kind, tags, content, sig}`: `id` = SHA-256 of
  `[0,pubkey,created_at,kind,tags,content]` in UTF-8 with only `\n \" \\ \r \t \b \f` escaped (written out:
  `JSON.stringify` would also escape other control characters), `sig` = BIP-340 Schnorr of the id bytes.
  Filters: `ids`, `authors`, `kinds`, `#<letter>`, `since`, `until`, `limit`; lists are ORs, fields ANDs,
  filters of one REQ ORs, an empty list matches nothing. The game uses: kind **25910** (ephemeral:
  20000 <= kind < 30000, relays do not store it; in no NIP's kind list on that date), one tag
  `["x", <room id>]` (single-letter tags are the indexed ones), one subscription per connection
  `{kinds: [25910], "#x": [closed rooms], authors: [accepted transport keys + its own], limit: 0}`, plus,
  when the link has open rooms, a second filter `{kinds: [25910], "#x": [open rooms], limit: 0}` (sub id:
  16 random hex per connection). Events to an open room also carry the game's proof of work in a
  multi-letter tag, `["pow", lc, window, nonce]` (not NIP-13, which puts the work in the id: relays that
  do not know the tag carry it; multi-letter tags are not indexed; "Proof of work" below). Not used: AUTH (NIP-42: a relay that asks is counted, `authAsked`, and its
  refusals are counted; answering would only show it the transport key it already sees), protected
  events (NIP-70, relays must reject `["-"]` by default), proof of work, COUNT. OK prefixes are read:
  `rate-limited` pauses publishing to that relay for the given milliseconds (1 s without one),
  `auth-required` marks the relay. A relay's own events are its business: the link reads `EVENT` only for
  its own subscription id. Tests check the serialization and signature against a real event taken from a
  public relay (newlines, an emoji outside the BMP, tags) and noble against BIP-340 vectors 0, 1 and 5.
  (The example event in the NIP-70 text has a valid signature over an id that is not the hash of its
  fields: it is not a usable vector.)
- **Inside an event.** `content` = base64(iv | AES-256-GCM(room key, plaintext), associated data = room
  id). Plaintext = the JSON header `{v, g, room, tp, land, seq, t, m, i, n, len, h, sig}`, a newline, then
  the payload piece as raw bytes. `sig` is the LAND key's Ed25519 signature over
  `"erafaber-relay-msg:v1\n" + JSON[v, g, room, tp, land, seq, t, m, i, n, len, h] + "\n" + piece`
  (`sim/auth.js` `relayMessageBytes` / `verifyRelayMessage`): `g` the genesis id, `room` the room id, `tp`
  the transport key of the event, `land` the land key, `seq` the sender's sequence number in that room,
  `t` = the event's `created_at`, `m, i, n` first sequence number, index and count of the pieces, `len, h`
  length and SHA-256 of the whole payload.
- **Domain separation.** Each kind of land signature has its own prefix and each verifier rebuilds the
  text with its own: relay messages `erafaber-relay-msg:v1\n`, joins `erafaber-join:`, chain commands
  `erafaber-command:v1\n` (blocks `erafaber-block:v1\n` are signed by keeper keys). So a link message is
  never a join, a command or a block signature, and the reverse (tested both ways). The AI link signs
  nothing with the land key (CPace MACs). The genesis binds a message to its world, the room to its room,
  `tp` to the event that carries it (a message cannot be re-wrapped under another transport key), `t` to
  the event's time.
- **Two keys.** The TRANSPORT key (secp256k1, x-only, `newTransportKey()` / `transportKeyFrom(secret)`) is
  made per world by the caller (`one-world` keeps it with the world and registers it next to the land key
  on the chain), is replaceable at any time and is never derived from the land key. It protects: relays
  verify it, so nobody without it can publish under it, and it lets relays filter by author (`authors`),
  so strangers' events are not even delivered. The link itself does NOT check it on receive (option
  `verifyTransport`, off): the check is pure JavaScript (about 2.3 ms against 0.4 ms for Ed25519 through
  WebCrypto), so a relay could make a tab spend its thread on forged events, and it adds nothing the land
  signature does not give (the header binds `tp`; an event re-wrapped around a real message under a bad
  transport signature carries the same land-signed message and meets the replay window). It does not protect anything in the game: a relay or a
  thief of the transport key can only publish events that the receiver then drops at the land check, and
  it does not identify the player beyond the world (a new key per world: nothing stable across worlds).
  The LAND key (Ed25519, as for commands) is what the game trusts.
- **secp256k1: `@noble/secp256k1` 3.3.0** (pinned exactly; zero dependencies; one ESM file, vendored by
  the build to `/vendor/noble-secp256k1/index.js`; `client/relay-crypto.js` loads it on first use, from
  node_modules in Node). Chosen over `@noble/curves`: curves is audited as a whole (Trail of Bits, version
  2.3.0, Aug 2026) but needs `@noble/hashes` too (two dependencies) and many files with bare imports,
  which module workers cannot resolve without an import map. noble-secp256k1's current major is not
  independently audited (v1 was, Cure53 2021); its author cross-tests it against noble-curves and fuzzes
  it. That is acceptable here because the library only serves the transport layer: the async methods use
  WebCrypto's SHA-256, no elliptic-curve arithmetic is written here, and a flaw would at worst let an
  event through to the land check (Ed25519 through WebCrypto), never make a game message valid.
- **Rooms.** `join(name)`: id = SHA-256(`"erafaber-room:v1\n" + name`) (what relays see in the tag), key =
  HKDF-SHA-256(name, salt `erafaber-room-key:v1`, info = id) → AES-256-GCM. The readable name never leaves
  the tab. A link holds any number of rooms; the subscription lists them all.
- **Encryption to the room, and what it hides.** Content is sealed with the room key. In the open World
  the room names derive from public constants (the genesis in the site), so anyone who reads the site can
  compute the key: it hides payloads and land keys from relay operators and archivers that do not take
  that step (a generic relay sees opaque base64), and nothing from anyone who wants to look. It is not
  confidentiality and the game does not rely on it: all game state is public by design (DESIGN, "What
  players must be told"). The associated data binds a sealed content to its room (another room's content
  fails to open: counted as `wrongRoom`).
- **Whom the link listens to.** `accept: [{land, transport}]` (and `setAccepted`, which replaces the set
  and the subscription): the chain says who they are (`one-world`). The relay filter has `authors`, so a
  relay that follows the protocol does not deliver strangers' events at all. Whatever still arrives is
  checked in this order, cheapest first, and dropped and counted (`stats().dropped`, `onDrop`):
  `malformed`, `tooBig` (content over 32768 characters; payload over the maximum), `wrongKind`,
  `wrongRoom` (a tag of no joined room, a seal of another room, a header for another room), `unknown` (a
  transport key not accepted, in a closed room), `tooFast` (per relay before any check that costs, one
  bucket for accepted senders: 400 events burst, 200/s, and one for strangers in open rooms: 2000 burst,
  1000/s; after the land signature verified, per sender land: 200 events burst, 40/s, 6 MiB burst,
  1 MiB/s of content, so a relay cannot spend a sender's budget with forgeries; strangers: see "Proof of
  work"), `stale` (`created_at` more than 300 s old or 120 s ahead), `noWork` (strangers only: no proof of
  work, too little, or work for another room, world, window, transport or land key), `badId` (the id is
  not the SHA-256 of the event: checked before the id is used to de-duplicate), `wrongGenesis`,
  `wrongKey` (header `tp`/`land` not the event's key and its accepted land), `tooBig`, `badLandSig`,
  `badTransportSig` (only with `verifyTransport`), `replay` (checked before any budget is charged, so a
  replayed or re-sealed copy costs the sender nothing), `badAssembly`. Duplicates (`counts.duplicates`)
  are not drops. The checks up to and including the proof of work are synchronous and run before the
  event is queued (at most one SHA-256, written out in `sim/relay-work.js`); after that, until the land
  signature has verified, only native cryptography runs (SHA-256, AES-GCM, Ed25519: well under a
  millisecond per event). Each relay has its own queue (at most 1000 waiting, the rest dropped as
  `tooFast`), checked in arrival order, so one relay's backlog never delays what the others deliver. Measured in `test/relay.test.js` ("liveness"): a relay flooding
  4000 forged events a second; the honest relay's messages still arrive in 10 to 30 ms.
- **First contact: open rooms.** A newcomer knows only the genesis: no land or transport key, and no land
  knows its keys. `join(name, {open: true})` makes a room whose subscription has no `authors`; a message
  there from a key outside `accept` is delivered with `stranger: true` and `land` = the key that signed
  it (proven by the land signature; the transport key must be the one in the signed header), under
  strict limits: the proof of work and the budgets of "Proof of work" below; at most 4 pieces (64 KiB);
  at most 4 strangers' payloads being reassembled; replay windows for at most 1024 strangers (least
  recently used evicted). Closed rooms of the same link still hear accepted keys only. Blocks, commands
  and snapshots belong in closed rooms; `one-world` decides what open rooms carry (for example the claim,
  and the current list of keys that the newcomer then checks against the chain before `setAccepted`).
  Every sender in an open room is a stranger to someone (the keeper's answer is a stranger's message to
  the newcomer), so the link puts the proof of work on every event it sends to an open room.
- **Proof of work** (`sim/relay-work.js`; the review found that anyone could stop every newcomer: the
  strangers' shared budget was charged before any check, so junk events signed by fresh transport keys,
  about 20 a second through an honest relay, used it up and real claims were dropped). The owner's
  decision: a small proof of work on every event from a key the receiver does not know in an open room,
  checked by the receiving tabs and by the project's own relay (so it works the same on the reserve
  relays, which know nothing of it), plus a per-address limit on open-room events in the project's relay;
  after a later review, also a World-wide ceiling on new keys there, and one fixed difficulty instead of one that rose
  under flood (below).
  - *The stamp.* Tag `["pow", lc, window, nonce]`. `lc` = SHA-256(`"erafaber-relay-land:v1\n"` | genesis |
    room id | land key): binds the work to the land key without showing it to relays (the receiver checks
    it against the land key once unsealed). `window` = floor(t / 300 s). The work: SHA-256 of 176 bytes,
    `"erafaber-relay-pow:v1\n"` padded to 32 | genesis | room id | transport key (the event's pubkey) | lc |
    window (8 bytes) | nonce (8 bytes), must start with `bits` zero bits. Accepted while the event's
    `created_at` is in that window or the next; `created_at` itself must be within 300 s past and 120 s
    ahead of the receiver's clock. So a stamp is usable from 2 minutes before its window starts until 5
    minutes after the next one ends (5 to 10 minutes for a sender that searches when it needs one, at most
    about 17), cannot be made further ahead, and cannot be used in another room or world, with another
    transport or land key, or later. One hash checks it.
  - *A session, not a message.* One stamp covers every event of that stranger key (transport + land) in
    that room during its window: a claim, its retries and follow-ups, under a per-key budget (12 at once,
    then one every 30 s: at most about 45 events per stamp). The link searches once, when it first sends to
    the open room (`prepare(name)` to do it ahead), and the next window's in the background when the stamp
    enters its last window. A newcomer never pays per piece of the 1.4 MB snapshot: the snapshot is sent
    by keepers, in a closed room, once the newcomer has checked their keys against the chain and accepted
    them (`setAccepted`); between accepted keys there is no work and the per-sender budget above applies.
  - *Cost.* The search is synchronous SHA-256 written out in `sim/relay-work.js` (the first two blocks
    hashed once, one block per attempt; WebCrypto's digest is asynchronous, 10 to 30 µs of promise per
    attempt against about 0.3 µs of work, so it was not used). Measured on one Ryzen 9 5900X core: 3.5
    million attempts a second in Node 26, 3.2 in a Chromium 153 worker and 2.5 in a Firefox 155 worker on an
    idle machine; 2.3 and 1.8 in the relay scenario (two game pages running beside). Default difficulty
    **21 bits** (2.1 million attempts on average): 0.6 to 1.2 s on that desktop, about 1 to 2 s on a
    mid-range laptop (0.6 to 0.7 of that core), and an estimate of 3 to 5 s on a mid-range phone (a quarter
    to a third; not measured on a phone). The time is random (exponential): half the searches end before
    0.7 of the average, one in twenty takes three times it. Set by the site: `SITE.relayWork {bits}`
    (written by `scripts/build-site.mjs`, `--work-bits` or `ERAFABER_WORK_BITS`; read with `siteWork(SITE)`
    into the link's limits). In a page the search runs
    in a module worker of its own (`client/work-worker.js`, one per search, started by `workerSolver()`;
    the page's longest main-thread gap while it searched was 5 ms in Chromium and 11 to 14 ms in Firefox in
    the relay scenario); in Node or inside a worker it runs on the thread in slices of 8 ms
    (`inThreadSolver()`).
  - *Order of the checks for a stranger's event in an open room*, cheapest first: the per-relay pre-check
    bucket for strangers (2000 burst, 1000/s: bounds the hashing to about 3 ms a second per relay), age,
    the proof of work against the site's fixed difficulty (ONE hash and nothing else: no state that grows
    with past traffic; all of this before the event is queued),
    then the id, unsealing, the header, the stamp's `lc` against the land key, the land signature, replay,
    and only then the budgets: the stranger land key's own bucket (12 burst, 1 per 30 s; 1024 keys kept,
    least recently used evicted) and the shared cap of all strangers on what is delivered (60 burst, 20/s;
    both must have a token or neither is charged). Junk without the work costs the receiver a pre-check
    token and one hash and never reaches a budget, so it cannot take a real newcomer's tokens; only
    stamped events whose land signature verified compete for the shared cap. Beyond 1000 events a second
    through one relay the pre-check bucket drops strangers' events of that relay unchecked: that volume is
    for the project's relay to stop (its per-address limit and World-wide new-key ceiling, below).
  - *One fixed difficulty.* Every tab requires the same number of bits of every stranger (`SITE.relayWork.bits`)
    and searches at that number itself: nothing depends on what a tab has heard before, so a newcomer that
    joins in the middle of anything sends work its receivers accept. (A difficulty that rose under flood was
    tried and removed: a short burst of real work raised it at every keeper and kept it up, newcomers who had
    not heard the burst searched too little and were refused for the life of their stamp, and keeping its log
    cost every junk event far more than one hash; even at its cap an attacker with a GPU filled the shared
    cap with about 1% of that GPU.)
  - *A claim that gets no answer.* `one-world` resends it, a few seconds apart at first and then at most
    once per 30 s (the receivers' per-key budget: 12 at once, then one every 30 s; more is dropped as
    `tooFast`). A retry reuses the link's stamp while its window is valid (the link searches the next one
    in the background when the stamp enters its last window), so it costs no new search; it may get
    through where the first send did not because the strangers' shared cap refills (20 a second).
  - *What it does not stop (the residual).* An attacker with real computing power can still make valid
    stamps: each costs it about one newcomer's search and buys at most about 45 deliveries under the per-key
    budget, and enough live stamps keep the strangers' shared cap (20 a second) full, so newcomers' claims
    are crowded out while it lasts (a retry gets through only when it finds a free token). While the game
    runs on the public reserve relays the tabs' own checks are the only defence, and this is not bounded
    beyond the attacker's computing power. On the project's relay (`cloud-relay`) the per-address limit
    holds a single source and the World-wide ceiling `worldNewKeys` of `RelayCore` bounds how many keys
    new to the open rooms all sources together bring in, however many addresses the attacker holds; it
    needs the relay to check the work (`RelayCore` refuses it without), since a stamp is bound to its
    transport key and so each unit costs one search. An attacker doing real work can still fill it and
    crowd newcomers out. There is no per-event World ceiling on purpose: the relay has no per-stranger-key
    budget like the tabs, so one key with ONE stamp, from many addresses, could spend it and get every
    newcomer's claim and every keeper's answer refused; without it those events reach the tabs, which
    drop all but about 12 per stamp.
  - *Tested* (`test/relay.test.js`): junk from 50 fresh transport keys at 150 events a second through an
    honest relay (the review's attack at more than seven times its rate) and 10 claims in 3 s all arrive, nothing
    `tooFast`, only the claims unsealed; 200 valid-looking events from 200 fresh land keys without the work
    (half with a made-up stamp) dropped as `noWork` with nothing unsealed and no budget made; work for
    another room, world, transport key, land key, an old or future window, or too little, refused; a flood
    of 600 valid events from 60 land keys (10 of them with 16-bit stamps): no valid stamp refused, the
    shared cap holds what is delivered, and a newcomer that joins AFTER it, having heard none of it, gets
    its claim through at the fixed difficulty (about 30 ms, bound 5 s) and three retries a second apart
    with the same stamp (one search); the pre-check of 2000 junk events costs one stamp check each and
    the same time per event (about 6 µs) before and after 16384 distinct valid stamps; the relay's
    per-address budget and work check, and its World-wide new-key ceiling (eight new keys from eight
    addresses, four let in, the keys already in not limited by it; junk and closed-room traffic spend
    none; refused without the work checked), through the command line of `scripts/dev-relay.mjs`; one
    key with one stamp flooding from 20 addresses as fast as its buckets allow, after which a newcomer's
    claim and a keeper's answer are still accepted by the relay. In the browser (`npm run verify`, `relay`): see
    `scripts/verify/README.md`.
- **Replay and order.** Sequence numbers start at `Date.now() * 1024` per room and grow by one per piece:
  a reloaded tab starts above anything it sent before without storing a counter (the link sends at most
  25 events a second, far below 1024 a millisecond); a clock set back would make receivers drop the new
  session's messages as replays until it passes the old numbers. Receivers keep, per (room, sender), the
  highest number and the numbers seen in a window of 4096 below it: a number seen before or below the
  window is a `replay`; a lower unseen one is delivered and counted `reordered`; a jump forward is counted
  in `gaps` (a jump of 4096 or more is the sender's new session, not counted). Events are de-duplicated by
  id (the last 8192 verified ids; an id is remembered only once its signature verified, so a forged event
  with a real id cannot block the real one). After a receiver restarts its window is empty; an old event
  could then be accepted once within the 300 s freshness bound: the chain above has its own replay
  protection (command sequence numbers, block heights). Messages are delivered as they arrive, not held
  for order.
- **Sizes.** One event carries at most `PIECE_BYTES` = 16384 payload bytes: sealed with its header (about
  560 bytes) and base64, about 22.8 KB of content and 23.3 KB on the wire, under the 32 KiB that the
  smallest common relay limits allow (NIP-11 `max_message_length` / `max_content_length`). A payload of up
  to 4 MiB (`MAX_PAYLOAD_BYTES`, 256 pieces) is split; every piece is its own signed event; the receiver
  reassembles by (room, sender, first sequence number), checks the whole length and SHA-256, and reports a
  payload that gets no new piece for 15 s with the missing indexes (`onIncomplete`, `counts.incomplete`).
  At most 2 payloads per sender and 32 MiB in all are being reassembled (the oldest gives way, reported).
  A newcomer's snapshot of about 1.4 MB is 86 events: about 3.5 s at the link's pace (dev relay: 4 s in
  Node and the browsers; public relays: 2.2 to 5.6 s).
- **Pace.** `send()` calls are queued in order; the link sends at most 25 events a second (40 burst) and
  640 KiB/s of content (1 MiB burst): below what receivers accept and what the measured public relays
  took. The game needs a few 200-byte commands a second per land and one block of a few KB a second.
- **Several relays.** Every event goes to every relay in use, each after its own random delay of 0 to
  150 ms (never shorter than the previous event's on that relay, so each relay gets them in order);
  every relay has the subscription; events are de-duplicated by id. Per relay, `relays()` reports
  `state`, `connected`, `subscribed`, `connectMs`, the echo latency of our own events (last, median,
  worst, samples: the subscription includes our own transport key, so each relay sends our events back;
  they are measured and never delivered), `accepted`, `refused`, `rateLimited`, `noAnswer` (no OK within
  10 s), `dropped` (waited more than 5 s for the relay), `received`, `notices`, `reconnects`, `subRefused`,
  `authAsked`, `lastRefusal`, `lastNotice`. A relay that is down, refuses, is slow or disconnects is
  retried after 1, 2, 4 ... 30 s (+-25%; the back-off restarts after 10 s connected); connecting is given
  up after 8 s; a refused subscription is asked again after 10 s.
- **The reserve.** `relayProvider({own, reserve})`: own relays are always used; the reserve only while
  no own relay is serving (none listed, or none open and subscribed for 5 s), and it is left (sockets
  closed) once an own relay has served for 30 s. `usingReserve()` / `stats().usingReserve` say it, so the
  page can tell the player that volunteers then see their address (the page text is `one-world`). Tabs on
  the reserve and tabs on the own relay do not hear each other; the relay function of `cloud-relay` can
  bridge them on its side (it can subscribe to the reserve itself without exposing anyone's address).
- **Configuration.** (Since `cloud-relay` the site build lists the project's relay `/relay` first: "Cloud
  relay" below.) `DEFAULT_RELAYS` in `client/relay-link.js`: `own` empty (the Node development host),
  `reserve` = `wss://relay.primal.net`, `wss://nos.lol`, `wss://relay.snort.social`, `wss://nostr.mom`.
  `scripts/build-site.mjs` writes `relays: {own, reserve}` into `dist/site-config.js` (overrides:
  `--own-relay URL` / `--reserve-relay URL`, repeatable, or `ERAFABER_OWN_RELAYS` /
  `ERAFABER_RESERVE_RELAYS`; a `relays` entry in `client/site-config.js` would also be used, but that file
  belongs to another delivery and was left unchanged) and `siteRelays(SITE)` reads it (the defaults when
  it has none, as on the Node development host). wss:// only; ws:// only to a loopback address.
- **CSP.** `connect-src` = `'self'`, exactly the relay origins of the configuration, and
  `ws://127.0.0.1:* ws://localhost:*` (the AI helper; also the local relay in tests). The blanket `wss:` is
  gone (checked in Chromium and Firefox: a WebSocket to another host is refused with a
  `securitypolicyviolation`); `test/site.test.js` now asserts its absence.
- **No WebRTC.** `client/no-webrtc.js` is the first import of `client/main.js` and of
  `client/host-worker.js` (a module with no imports is evaluated before the modules imported after it).
  It deletes every global named `/^(webkit|moz)?RTC[A-Z]/` (24 in Chromium 153 and Firefox 155 pages,
  5 and 7 in their workers; checked: `typeof` the peer connection is `undefined` in both) and, if a delete
  fails, defines it as undefined. Test hooks: `window.__game.webrtc` `{removed, gone}`,
  `local.stats().webrtc`. The build fails if the peer connection's name (case-insensitive, so the
  prefixed aliases too) appears in any file of `dist/`, third-party files, the guard and `_headers`
  included; the guard and the build never write the name out. Limits: a determined script in the page can
  get WebRTC back (a same-origin frame has fresh globals); the guard stops our code and our dependencies
  from using it by accident, the build check stops anyone adding it without the build failing.
- **The build** now skips JSDoc blocks (`/** ... */`) when it reads import specifiers: noble's usage
  examples there (`import ... from '@noble/secp256k1'`) are not imports. Same files as before plus the
  vendored library.
- **Privacy: who learns what.**
  - Relay operators (our function; public relays only while on the reserve): the IP address (as
    Cloudflare already does for the site), the transport key, the room tag (so: this address plays in
    this World), the timing and size of every event, the subscription (the transport keys of every land
    the tab accepts) and whatever the browser puts in the WebSocket handshake (its own User-Agent,
    Accept-Language, and `Origin`, which names the site; the link adds no query string, no cookie and no
    header, and cannot remove the browser's). With the room name, which is public in the open World, also
    the land key and the payload.
  - Subscribers of the room (any player): the transport key, the land key (inside the seal, open to anyone
    with the room name), the payload, `created_at` and the sequence numbers (milliseconds of the sender's
    clock when its link started), and when it is active. Never the IP address: nobody connects to anyone.
  - Nothing else in an event: no user agent string, no time zone, no name, no stable identifier across
    worlds (the transport key is per world; subscription ids are random per connection). Publishing to
    several relays is spread with the random delays above, so relays cannot match a player by identical
    arrival times; that is weak against an operator of several relays and does not hide timing from the
    room.
- **Measured** (`node scripts/measure-relays.mjs --seconds 10 [--snapshot]`, 2026-12-13, from one
  machine; a measurement, not a gate): relay.primal.net, nos.lol, relay.snort.social, nostr.mom took 40/40
  commands and 10/10 blocks with no refusal, delivery median 260 to 345 ms (worst 340 to 560 ms; one
  clock, includes the spread delay), echo median 185 to 247 ms, connect 640 to 860 ms, the 1.4 MB snapshot
  in 2.2 to 5.6 s. relay.damus.io banned us for rate-limit violations within seconds, relay.nostr.net limits
  to 120 events a minute per IP (the snapshot lost 76 pieces), offchain.pub refused keys outside its "web of
  trust", relay.nostr.band could not be reached. Public relays come and go: run the measurement before
  changing the list.
- **Dev relay** (`node scripts/dev-relay.mjs [--port 7777] [--kinds 25910]`; as a module
  `startDevRelay({port, limits, delayMs, refuse})`): `RelayCore` with ephemeral kinds only (others: `OK
  false "blocked: ..."`), the shape, id and Schnorr signature checked (the cost of the check is charged
  to the connection first: 300 events burst, 60/s, 8 MiB / 2 MiB/s; a connection with 20 events that
  fail the check is sent a NOTICE `blocked: ...` and closed; the author's budget below is charged only
  for events that key really signed, so nobody can silence a land by sending junk in its name; author
  buckets are kept for 50000 keys, least recently used evicted; `now()` is passed in, no wall clock
  under `sim/`), `created_at` within 600 s past /
  300 s ahead, content <= 32768 characters, messages <= 64 KiB, at most 16 tags, 20 subscriptions and 10
  filters of 1000 values, 400 messages burst and 100/s per connection, 300 events burst and 60/s and 8 MiB
  burst / 2 MiB/s per author (`OK false "rate-limited: ..." "<ms>"`); open-room events (a `pow` tag, or a
  room in `openRooms`) are charged first to a bucket per SOURCE (20 burst, 2/s; `core.open(send, close,
  {source})`: the dev relay passes the socket's remote address, so all connections from one address share
  it; 50000 sources kept, least recently used evicted) and, with `work: {genesis, bits}` (`--genesis`,
  `--work-bits`), their proof of work is checked (`OK false "pow: ..."`), and with `openRooms`
  (`--open-room`) an event of an open room without valid work is refused; a World-wide ceiling, off by
  default (one `RelayCore` is one World): `worldNewKeys {burst, perSecond}` (`--world-new-keys B,S`) on
  open-room events from transport keys not seen in an open room before (50000 remembered), charged only
  once work and signature verified, answered `rate-limited: too many new keys in open rooms of this
  World` with the wait; it requires `work` (refused without: a new key would cost nothing); no per-event
  World ceiling (one stamp from many addresses could spend it and lock newcomers out); duplicates answered `duplicate:`
  and not forwarded, EOSE at once (nothing stored), the sender's own subscriptions included. Frames of one
  connection are handled in order. HTTP with `Accept: application/nostr+json` gives the NIP-11 document.
  `RelayCore` has no Node dependency, so `cloud-relay` can put it behind a Workers WebSocket.
- **Test hooks.** `window.__game.relay` (read only): `null` until the game opens a link, then the newest
  open link's `stats()` (`provider`, `usingReserve`, `relays`, keys, room ids, counts, drops).
- **Not done here.** The game does not open a link (`one-world`); the page's reserve notice (`one-world`);
  the Node development host does not serve `/vendor/noble-secp256k1/` (`server/index.js` belongs to
  another delivery), so on it a link cannot sign until that route is added (the page itself loads: the
  library is imported on first use only); transport keys are not stored anywhere yet.
- **Tests**: `test/relay.test.js` (Node, against `scripts/dev-relay.mjs`, a relay that ignores filters
  for what must be dropped by the link itself, and the broadcast provider over a BroadcastChannel shim).
  Checked by hand (ad-hoc Playwright script, not in the suite) on the built site in Chromium 153 and
  Firefox 155: the guard in the page and in the worker, two tabs exchanging a message and a 1.4 MB payload
  through the dev relay and a message through BroadcastChannel, `__game.relay`, the CSP refusing another
  relay host, zero console errors, the game running as before.

## Cloud relay (`cloud/`, delivery `cloud-relay`)

The contract is `docs/plan/stage2.md` "Transports" (what cloud-relay must do) and "Site build"; the
decision behind it, `docs/DESIGN.md` "Architecture" and "The network". Nothing was published: this
delivery runs only in Wrangler's local mode. Publishing is delivery `deploy`, by the maintainer
(`cloud/README.md`).

- **Sources** (official Cloudflare documentation, read on 2026-12-13; the facts below cite them by
  letter): [A] Workers static assets https://developers.cloudflare.com/workers/static-assets/ ,
  [B] custom headers https://developers.cloudflare.com/workers/static-assets/headers/ ,
  [C] assets billing https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ ,
  [D] Worker first https://developers.cloudflare.com/workers/static-assets/routing/worker-script/ ,
  [E] WebSockets in Workers https://developers.cloudflare.com/workers/runtime-apis/websockets/ ,
  [F] Durable Objects and WebSockets (hibernation) https://developers.cloudflare.com/durable-objects/best-practices/websockets/ ,
  [G] Durable Object lifecycle https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/ ,
  [H] Durable Object limits https://developers.cloudflare.com/durable-objects/platform/limits/ ,
  [I] Durable Object pricing https://developers.cloudflare.com/durable-objects/platform/pricing/ ,
  [J] Workers pricing https://developers.cloudflare.com/workers/platform/pricing/ ,
  [K] Workers limits https://developers.cloudflare.com/workers/platform/limits/ ,
  [L] request headers https://developers.cloudflare.com/fundamentals/reference/http-request-headers/ ,
  [M] local development https://developers.cloudflare.com/workers/development-testing/ ,
  [N] Wrangler configuration https://developers.cloudflare.com/workers/wrangler/configuration/ ,
  [O] Wrangler commands https://developers.cloudflare.com/workers/wrangler/commands/workers/ ,
  [P] Workers Logs https://developers.cloudflare.com/workers/observability/logs/workers-logs/ ,
  [Q] metrics https://developers.cloudflare.com/workers/observability/metrics-and-analytics/ ,
  [R] rollbacks https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/ .
- **One Worker, two parts** (`cloud/wrangler.jsonc`, `cloud/worker.js`). `assets.directory` = `../dist`:
  a file that matches is served without running our code [A], is free and unlimited and is not a Worker
  request [C, J]; `dist/_headers` is applied to every static file and never served itself [B] (format as
  Pages; at most 100 rules and 2000 characters a line [B]: `scripts/build-site.mjs` now fails beyond
  them; our CSP line is 411). `_headers` does NOT apply to responses the Worker makes [B], so the Worker
  sets its own (`WORKER_HEADERS`: `default-src 'none'`, nosniff, no-referrer, no-store) on its 404, 426,
  NIP-11 and refusals. `run_worker_first: ["/relay"]` [D]: the Worker runs only for the relay path and
  for paths with no file. Local mode applies `_headers` too ("Parsed 2 valid header rules"); checked:
  `/` gets the CSP and `Cache-Control: no-cache` (ours replaces the default `public, max-age=0,
  must-revalidate`), `/_headers` is 404, `/index.html` redirects to `/` (`html_handling`
  `auto-trailing-slash`, the default [N]). `exports` declares the Durable Object (the current form;
  `migrations` is the legacy one and they exclude each other [N]), SQLite-backed (required for new
  namespaces [N]; it stores nothing). `preview_urls: false`: one public entry point. Compatibility date
  2026-12-01 (workerd 2026-12-08 in wrangler 4.173.1).
- **Where connections meet: one Durable Object for the World.** A stateless Worker cannot share state
  between connections; coordination needs one place [E]. `WorldRelay` is named `world:<genesis id of
  the World>` (`genesisId({...SITE.genesis, name: 'world'})`), so every socket of the World shares the
  rooms, the per-source buckets, the keys seen in open rooms and the `worldNewKeys` ceiling. No sharding
  by room: an address's budget and the World-wide ceiling must count every room, and the load is far below
  one object's soft limit of 1,000 requests a second [H] (the game: about 75 events a second at 24 lands,
  below). Measured locally: 0.84 ms an event (Schnorr check and delivery, workerd), see Capacity.
- **Standard WebSocket API, not hibernation.** With the hibernation API the object is put out of memory
  after 10 s without events and its in-memory state is discarded; the constructor runs again on the next
  event [F, G]. RelayCore's state is in memory (subscriptions, author, source and connect buckets, keys
  seen, recent ids); restoring it would mean keeping it in attachments (16 KiB a socket [F]) or storage.
  With `server.accept()` (the standard API) the object cannot hibernate [G] and stays in memory, state
  and all, for as long as one socket is connected; duration is billed for that whole time [I]. That costs
  nothing extra here: while anybody plays, a block a second flows and the object would never be idle
  for 10 s anyway, and one object connected all day is 11,059 GB-s, under the free 13,000 GB-s a day
  (Cost). When the last socket closes, the object is evicted after 70 to 140 s idle [G]: its buckets then
  restart full, but they would have refilled by then (the slowest, an address's open-room budget, refills
  in 60 s; the new-key ceiling in 10 s), so leaving and waiting buys an attacker nothing.
- **What can still reset the limits**, all on Cloudflare's side: a new version published (objects restart
  and connections are cut [G]), Cloudflare restarting or moving the object, and an object that keeps the
  CPU busy for more than 30 s between requests (a "heightened chance" of eviction [H]; every message
  resets that budget, so overload shows as queueing and "overloaded" errors [H], not as a reset), and
  memory: 128 MB per isolate [K]. What clients can make it hold is bounded so they cannot push it there:
  256 connections in all, 16 per source and 32 per IPv6 /48 (`CLOUD`); what the object has sent and
  the client has not read (`bufferedAmount`, below "Unread frames"): at most 40.1 MiB over all sockets,
  live and closing; at most 2 subscriptions per connection in messages
  of at most 40 KiB (80 KiB per connection, 20 MiB in all); frames waiting to be checked at most 1 MiB per
  connection and 32 MiB in all (a connection beyond is told `rate-limited: too many messages waiting` and
  closed: an honest link paces itself at 25 events a second and never gets near); 10,000 source buckets,
  20,000 author buckets, 20,000 open-room keys, 20,000 recent ids (least recently used evicted). An evicted
  source or author bucket restarts full; evicting one takes 10,000 other sources or 20,000 other keys
  each sending events, which gains nothing over simply having those sources or keys. A key evicted from
  the open-room memory counts as new again: stricter, not looser.
- **Unread frames** (`CLOUD.maxBufferedBytes`, `unreadAlways`, `maxUnreadTotal`; `cloud/worker.js`
  `out`, `_drop`, `_release`, `_refresh`). workerd keeps every frame the object sends a client until the
  client reads it (`bufferedAmount`; a review measured one non-reading socket growing workerd by 300 MB).
  **There is no way to abort a socket**: the Workers WebSocket API [E] has `accept`, `send`, `close`,
  `readyState`, nothing that drops a connection without the peer, and documents no timeout for a peer
  that stops reading (read 2026-12-13; workerd 2026-12-08 has no such method either). Measured locally
  (`wrangler dev`, a raw TCP client that subscribed and then never read): after `close(1008)` its
  `bufferedAmount` stayed at 67,095,600 bytes and workerd's RSS at 461 MB for 40 s with no close or
  error event (no timeout); when the client started reading again, `bufferedAmount` fell to 0 within 2 s;
  when it dropped its TCP connection, the close/error event came at once. So freeing a closed socket's
  place at once (the first version) let an attacker recycle places: a review's 16 non-readers, replaced
  whenever dropped, grew workerd from 314 to 1,753 MB with no plateau. Now a socket the relay closes
  itself (not reading, too many waiting messages, too many invalid events, reclaimed, test drops) gets
  nothing more and what it sends is ignored (`RelayCore.closed` at once), but it **keeps its place** in
  `perSource`, `perPrefix` and `maxConnections` until its close/error event arrives or its
  `bufferedAmount` reads 0 (nothing of it is held any more; checked at each connection attempt, when a
  frame would pass the total, and when the relay is full). No deadline frees a place: local mode showed
  none that releases the memory. Locally, a dropped socket's frames often do leave workerd's queue for
  the network (the kernel's buffers and wrangler's own proxy process take several MB of a non-reader),
  and such a socket is released at 0: that memory is no longer the object's; only a socket whose path
  is full stays stuck. Measured with the review's script (16 non-readers from one /48 replaced whenever
  the relay lets them, one publisher of 30 KB events at 60 a second, 6,000 events; RSS of the object's
  workerd process, then the entry process): 251, 312, 339, 356, 378, 388, then flat at 388 to 405 MB for
  the last 15 samples (75 s, 4,500 more events), entry 118 to 189 MB, the relay's own count of unread
  bytes at most 23,736,960, 33 places (32 for the /48, the publisher), 404 sockets dropped, 372 of them
  released at 0, 77 reconnects refused with 429; before this change the same run grew from 314 to
  1,753 MB without a plateau. The bounds count live and closing sockets: a frame is sent when it
  leaves its socket at most `unreadAlways` (64 KiB) unread, so a socket that reads keeps receiving
  whatever the others hold; beyond that only while it stays under `maxBufferedBytes` (4 MiB) and the sum
  over all sockets under `maxUnreadTotal` (24 MiB); otherwise the socket is closed (1008 `not reading`,
  or `not reading: relay busy` for the total). The sum uses each socket's last `bufferedAmount` read
  (sockets only drain between reads, so it never underestimates) and is read afresh before a frame is
  refused for it. **Worst case**, every one of the 256 places held by a non-reader from many addresses:
  24 MiB + 256 x (64 KiB + under 256 B of close frame or NOTICE) = 40.1 MiB unread; with 32 MiB of frames
  waiting to be checked and 20 MiB of subscriptions, 92.1 MiB of the 128 MB. The largest honest burst:
  a publisher's link sends at most 40 events / 1 MiB at once, then 25 a second / 640 KiB/s
  (`client/relay-link.js` `sendEventsBurst`, `sendCharsBurst`); a 1.4 MB snapshot is 86 pieces, about
  2.0 MB on the wire, so on two subscriptions at most about 4.0 MB for a reader that reads nothing while
  it arrives: under `maxBufferedBytes` when the relay is not under attack. **Trade-offs**: under such an
  attack (the total over 24 MiB) a slow honest reader that holds more than 64 KiB unread is closed too and
  reconnects (a reader that keeps up holds far less locally; on Cloudflare the edge reads for it). And a
  closed non-reader keeps its place for as long as its client keeps the TCP connection open without
  reading: unlike an idle socket (reclaimed after 60 s without an accepted event, `reclaimIdleMs`), it
  cannot be reclaimed, since closing it again frees no memory, and a full relay of them answers 503 to
  everyone. That costs the attacker 256 places' worth of addresses (16 IPv4 addresses, or 8 IPv6 /48s, at
  16 and 32 places each) and enough traffic in the rooms it subscribed to to fill each socket's network
  buffers, once, then nothing: cheaper than holding idle places, which cost an accepted event a minute
  each. Accepted for the test phase: the alternative is an object that memory can reset. Cloudflare closes
  a WebSocket with no data in either direction for a while (its network's idle timeout,
  https://developers.cloudflare.com/network/websockets/ ); whether frames stuck behind a full window count
  as traffic there, and whether Cloudflare's edge buffers what workerd sends (so `bufferedAmount` stays
  low and the memory is not the object's), cannot be seen locally: the `deploy` delivery should look
  (`cloud/README.md` "What to check").
- **Limits** (`cloud/relay-config.js cloudLimits`, on top of `RELAY_LIMITS`; contract "Transports"):
  `kinds: [25910]` (one ephemeral kind; nothing stored: ephemeral only, EOSE at once); `work: {genesis of
  the World, bits: SITE.relayWork.bits}` read from `dist/site-config.js`, the same file the page loads
  (aliased into the bundle as `erafaber-site-config`); `openRooms` from `SITE.relayOpenRooms` (room
  names, `{genesis}` replaced by the genesis id; empty until `one-world` names its rooms: until then an
  event is open-room traffic by its `pow` tag, and an event without the tag in a future open room would
  pass as closed-room traffic, which the tabs drop at their own work check); `openBurst: 10, openPerSecond:
  1/6` per source; `worldNewKeys: {burst: 20, perSecond: 2}`; no per-event World ceiling (NOTES "Proof of
  work" says why); `maxMessageBytes` 40 KiB (the link's largest event is about 23.3 KB), `maxSubscriptions`
  2, `maxFilters` 4. New in `RelayCore` (off by default, so the dev relay is unchanged):
  `sourceEventBurst/PerSecond` and `sourceBytesBurst/PerSecond`, the cost of checking charged per SOURCE
  over all its connections, before the signature check (the cloud relay: 200 events burst, 100 a second,
  8 MiB burst, 4 MiB a second; a tab sends at most 25 events a second): without it one address with 16
  connections could make the one object check 960 events a second. The Worker's own bounds (`CLOUD`):
  connections (256 in all, 16 per source, 32 per IPv6 /48; `503 relay full` / `429`), new connections per
  source (20, then one per 2 s; the link backs off 1, 2, 4 ... 30 s), frames waiting and frames unread
  (above, "Unread frames"). **Places are not held for nothing**: when the relay is full, a newcomer that passes its
  per-source checks takes the place of a connection without a subscription open for 10 s
  (`reclaimUnsubscribedMs`), else of the subscribed connection whose last accepted event (or its opening)
  is the oldest and older than 60 s (`reclaimIdleMs`); that one is closed with 1013 `relay full: idle
  connection reclaimed`; with no such connection the newcomer gets 503. Holding a place thus costs an
  accepted event a minute, not nothing (a review filled all 256 places from 16 /64s of one /56 with silent
  sockets). The price: a pure watcher (a tab that publishes nothing) can lose its place when the relay is
  full. `RelayCore.activity(id)` (subscriptions, last accepted event) is what the Worker reads for this.
- **A refused tab is partitioned (for `one-world`).** A tab the relay refuses (429 over its address's or
  /48's places, 503 full) or reclaims moves to the reserve after 5 s (`policy()` in `client/relay-link.js`),
  where no tab of the own relay listens (the reserve is wanted only while the tab's own relay is not
  serving), and keeps retrying `/relay` (each retry a Worker request and a Durable Object request). It is
  then in another room than the players on the own relay. `one-world` must handle it: tell the player, or
  have tabs on the own relay also listen on the reserve. (Since `world-node`: the keeper bridges the reserve
  and the per-address bound is 40: "The World's node".)
- **The client's address.** Cloudflare sets `CF-Connecting-IP` to the client's address when no Worker
  subrequest is involved [L]; the Worker reads that header ONLY. `CF-Connecting-IPv6` is set by Cloudflare
  only for a zone with Pseudo IPv4 in "overwrite" mode [L], which a workers.dev address does not have, so
  there the only party that could send it is the client, and the docs do not say a client-sent value is
  removed: preferring it (the first version did) would let one machine be any number of sources (a review
  opened 40 connections from one `CF-Connecting-IP` that way, against 16 allowed). A test checks that
  `CF-Connecting-IPv6` and `X-Real-IP` sent by a client change nothing; `cloud/README.md` "What to check"
  has the same check against the published Worker. `sourceOf`: IPv4 whole, IPv6 its /64
  (`2001:db8:1:2::/64`; one host cannot rotate through its own network), IPv4-mapped IPv6 as IPv4,
  anything malformed `unknown` (one shared budget). The Worker passes only the source to the object (a
  header it sets itself, replacing anything the client sent); the source lives only in the bucket maps.
  Cloudflare's documentation does not say in so many words that a client-sent `CF-Connecting-IP` is
  replaced at the edge; it says the header "reflects the client's IP address" [L] and that visitor IP
  headers are not authentication [L]. Locally, `wrangler dev` sets it from the socket's address and
  passes a client's own value through (checked), which is how the tests give addresses.
- **Origin.** A WebSocket upgrade whose `Origin` is another site is refused (403) before the object is
  reached: another site's page cannot turn its visitors into our clients (many addresses for free).
  Programs send no `Origin` and are let in (the protocol is open; the limits apply to them).
- **Nothing logged.** `worker.js` has no `console` call and gives RelayCore no `log` function (a test
  checks both). Workers Logs are on by default for new Workers and keep each invocation's request headers,
  `cf-connecting-ip` included, for up to 7 days [N, P]: `observability.enabled: false`. What Cloudflare
  itself still records: it terminates the connections, so it sees every address (as it already does for
  the site); per-Worker metrics (requests, errors, CPU and wall time, duration, memory, invocation
  statuses; up to three months) [Q], which carry no per-request data such as addresses [Q]; Durable
  Object usage for billing [I]. `wrangler tail` streams live invocations (with their headers) to whoever
  runs it; nothing is kept.
- **The site configuration.** `scripts/build-site.mjs` writes `relays.own = ["/relay"]` by default: a
  path, so the page resolves it to its own origin (`siteRelays(SITE)` in `client/relay-link.js`: `wss://`
  on an https page, `ws://` on http; without a page, as in Node, such entries are left out) and the CSP
  needs no host for it: `connect-src 'self'` covers a WebSocket to the page's own host. Checked in
  Chromium 153 and Firefox 155 with the page served by the local Worker under a host name that matches no
  other `connect-src` entry (`erafaber.test` mapped to 127.0.0.1): the link to its own `/relay` opens,
  subscribes and echoes; a socket to another host is refused. Then the public reserve. The build keeps
  needing nothing outside `client/`, `sim/`, `scripts/` (tests build from such a copy): the path is
  written out there and `test/cloud.test.js` checks it equals `RELAY_PATH` and the route in
  `wrangler.jsonc`. `--own-relay` / `ERAFABER_OWN_RELAYS` still replace it (a path must have no query or
  fragment); `--no-own-relay` (or `ERAFABER_OWN_RELAYS=none`) builds a site with the reserve only. The
  `relay` verification scenario built its "reserve only" site R with `--reserve-relay` alone, which now
  also lists `/relay`: it needs `--no-own-relay` in that build (`scripts/verify/scenarios/relay.mjs`,
  `bR`; not changed here, the file belongs to the scenario writer; with that one flag a copy of the
  scenario passed 147/147). `client/site-config.js` gains `relayOpenRooms: []`; the Node development host's page has no
  `relays` and keeps `DEFAULT_RELAYS` (reserve only). `scripts/serve-site.mjs --relay` serves a RelayCore
  at `/relay` on its own origin (dev limits) for local static runs; without it `/relay` answers nothing and
  the page uses the reserve, as when the function is down.
- **When the function is down or over a limit.** The page's provider uses the reserve when no own relay is
  open and subscribed for 5 s and reports it (`usingReserve()`, `__game.relay.usingReserve`; the visible
  notice is `one-world`'s). Over the free plan's daily Worker requests, Cloudflare answers Error 1027 until
  00:00 UTC [K] (static files are not Worker requests and keep being served [C]); over the free Durable
  Object limits "further operations ... may fail with an error", reset at 00:00 UTC [I]. Not exercised
  (local mode has no quota): whether an open socket stays up while the object's operations fail. If it
  does and events go unanswered, the link counts `noAnswer` but does not switch; `one-world` should treat
  an own relay whose events go unanswered as down.
- **Cost** (official numbers [I, J, C]; a 20:1 ratio for incoming WebSocket messages, outgoing free,
  one request per connection [I]; WebSocket messages are not Worker requests [J]). Traffic of the game:
  every land a few 200-byte commands a second (about 1.1 KB as an event, sealed), the keeper one block a
  second, every tab subscribed; watchers (tabs beyond the 24 lands) publish nothing. Incoming events a
  second = lands x commands + 1; billed request units a day = that x 86,400 / 20.

  | Tabs | Lands | Events/s (3 / 1 command per land per s) | Units a day (3 / 1) | Free plan, 100,000 a day, lasts | Frames out a second |
  |---|---|---|---|---|---|
  | 10 | 10 | 31 / 11 | 133,920 / 47,520 | 17.9 h of continuous play / all day | 310 |
  | 24 | 24 | 73 / 25 | 315,360 / 108,000 | 7.6 h / 22.2 h | 1,752 |
  | 100 | 24 (+76 watching) | 73 / 25 | 315,360 / 108,000 | 7.6 h / 22.2 h | 7,300 |

  Duration: one object connected all day = 86,400 s x 0.128 GB = 11,059 GB-s, under the free 13,000 GB-s
  a day at any number of tabs [I] (duration is billed on 128 MB whatever the use [I]). Worker requests:
  one per connection and per 404, far under 100,000 a day. Static files: free. So on the free plan the
  limit that binds is Durable Object requests: at 24 busy lands it runs out after about 7.6 hours of play
  in a day, then the pages move to the reserve until 00:00 UTC. Paid plan [I, J]: $5 a month, including
  1 million Durable Object requests and 400,000 GB-s a month, 10 million Worker requests; beyond, $0.15
  per million requests. 24 busy lands all month: 9.46 million units, 8.46 million beyond: $1.27, so about
  $6.30 a month; at one command a second per land, about $5.35. Duration of one object all month is
  331,776 GB-s, inside the included 400,000. Abuse costs too: every incoming message counts, refused or
  not; 1,000 junk messages a second for a day are 4.3 million units ($0.65 on the paid plan; on the free
  plan they exhaust the day's quota in about half an hour and push everyone to the reserve until 00:00
  UTC). Accepted; Cloudflare's own DDoS protection sits in front, not configured here.
- **Capacity, measured locally** (one machine, workerd from `wrangler dev`, the clients in one Node
  process beside it; each second's events sent in one burst; not Cloudflare's network): 10 tabs and 10
  lands (31 events a second): all 3,100 deliveries, median 29 ms, worst 73 ms; 24 tabs (73 a second): all
  17,520, median 141 ms, worst 288 ms; 100 tabs (73 a second, 7,300 frames out a second, about 8 MB/s):
  all 73,000, median 553 ms, worst 1.08 s, nothing refused. One object handles the World at this size;
  at 100 tabs the delay grows (the fan-out is one thread), which `one-world` should know. Not measured:
  Cloudflare's own network and egress from one object (no documented limit found).
- **Tested** (`test/cloud.test.js`, `npm test`; the Worker started with `cloud/dev.mjs` on a free port,
  test controls on through `--var ERAFABER_TEST:1`, never in `wrangler.jsonc`, on a site built into a
  temporary folder with 12 bits of work): (1) the tests of `test/relay.test.js` whose body starts a dev
  relay (17 today; 16 run here: the dev relay's protocol, limits, per-source budget and work check, the
  new-key ceiling, the links through relays, reconnects, the reserve, first contact) run UNCHANGED against
  the Worker. Left out, with the reason in the test (`NOT_SHARED`): "open room: a newcomer that joins
  AFTER a burst ...": its claim reaches the keeper's link 45 to 50 ms after the burst emptied the link's
  shared cap for strangers (one token per 50 ms) and is dropped there as `tooFast` when early; measured
  6/6 passing on the dev relay and 5/8 on the Worker, the relay accepting and delivering the claim every
  time (counts read from the object). The test body needs a wait of one token (or to count the retries)
  before its first claim: for the owner of `test/relay.test.js`. The relay's part is tested here (a claim
  right after 600 valid stamped events from 60 keys is accepted and delivered at once). The mechanism: `cloud/test/use-cloud-relay.mjs` makes `relay.test.js` import `cloud/test/relay-fixture.mjs`
  instead of `scripts/dev-relay.mjs` (a module resolve hook; only that import of that file), which
  gives each `startDevRelay()` a Durable Object of its own (`/__test/relay/<name>`) with the test's limits
  on top of the dev relay's defaults, and reads `relay.core.counts` / `authors` / `sources` from the
  object at the moment of the call (a synchronous request from a helper thread); one child test run per
  shared test, listed from the file, so a new relay test joins by itself. (2) Specific here: the
  configuration (paths agreed, logs off, no test variable, no remote binding, the Worker runs RelayCore
  and logs nothing); the World relay's limits = `RELAY_LIMITS` + `cloudLimits` with the World genesis and
  the site's bits, open room ids as the tabs compute them; `sourceOf`; the site's headers on `/`, modules
  and vendor files, `_headers` not served, the Worker's 404/426/405 with strict headers, NIP-11; the
  endpoint refusing another site's Origin, binary frames, non-JSON, unknown and NIP-42/COUNT messages,
  oversized messages, a third subscription, unsupported filters, stored and other kinds, forged ids; the
  per-source open-room budget on the forwarded address with two hosts of one /64 over two connections
  sharing one budget of 10, the next /64 and an IPv4 address apart, no host address kept, work for
  another World or too little refused by the relay; per-address check budget over two connections,
  connections per address and in total, a freed place, new connections per address; the waiting-frames
  bound; an address that spent its budget, closed its connection, waited 12 s (more than the 10 s idle
  of hibernation) and came back from another host of its /64 is still held (at most 2 of 5 accepted, not
  a fresh 10); throughput (320 events from 8 addresses, about 0.85 ms an event). (3) By hand (ad-hoc
  Playwright scripts, not in the suite): the game served by the local Worker in Chromium 153 and Firefox
  155 (two pages start their worlds, link through `/relay`, 5 messages A to B, reserve untouched,
  no CSP error; screenshots looked at), the `'self'` check above, `scripts/measure-relays.mjs` against the
  local Worker (126 events accepted, 0 refused, the 1.4 MB snapshot in 2.0 s), the load above.
- **Review fixes** (tested in `test/cloud.test.js`): a subscriber that never reads is closed once 256 KiB
  (the test's bound) wait for it, the reader beside it getting everything; forged `CF-Connecting-IPv6` /
  `X-Real-IP` headers do not make new sources; at most N connections per /48 through different /64s; a
  full relay reclaims an unsubscribed place, then the longest-idle watcher, never the connection that
  brings events, and answers 503 when nobody is idle. Second round: non-readers that keep reconnecting from 4 IPv4 addresses
  and 6 /64s of one /48 (test bounds: 8 places, 1 per address, 2 per /48, 8 MiB per socket, 24 MiB in
  all) never make the relay hold more places than its bound nor more unread than 24 MiB + 8 x 64.25 KiB
  (peak 25,106,400 bytes, bound 25,692,160), the per-source counts match the live and closing sockets, the
  sockets closed while holding frames keep their places (another host of the same source gets 429; 74 to
  104 attempts refused in three runs), the reader beside them gets every event, and the places come
  back when the clients go. The first version freed the place at once and fails this test.
- **What local mode could not show**: eviction after 70 to 140 s idle and restarts by Cloudflare (Miniflare
  keeps the object; a code change in `wrangler dev` restarts it, as a publication would); the free-plan
  quotas and what a socket sees when they run out; Cloudflare replacing a client-sent `CF-Connecting-IP`;
  Pseudo IPv4; the 128 MB memory limit; CPU limits; latency and egress on Cloudflare's network. The
  `deploy` delivery checks what it can after publishing (`cloud/README.md`, "What to check").
- **Wrangler** 4.173.1 is a devDependency only (pinned by the lockfile); no runtime dependency was added
  (`@noble/secp256k1` was one already; the Worker bundles it). `npm install` reports that the install
  scripts of `esbuild` and `workerd` were not run (npm's `allowScripts`); both work without them here
  (`node_modules/.bin/workerd --version`: 2026-12-08). `cloud/dev.mjs` runs `wrangler dev --local` only,
  with telemetry off, a temporary `--persist-to`, `127.0.0.1`, inspector on a free port. Local mode
  still fetches Cloudflare's public `request.cf` sample when it starts (seen in `request.cf`); it changes
  nothing in any account.

## The World's node (`sim/world-node.js`, `sim/world-chain.js`, `scripts/world-node.mjs`; delivery `world-node`)

The contract is `docs/plan/stage2.md` "The World's node"; the decisions behind it, `docs/DESIGN.md` "One
world, one continuous map", "The network" and "The test phase of the World". No page: `one-world` puts
the page on it. Nothing was published; no WebRTC anywhere (the node talks only through `RelayLink`).

- **Where things are.** `sim/world-chain.js`: the World's chain rules as a POLICY that `sim/chain.js`
  applies when its genesis is the World's (who may sign, the World's commands, the end of a block, the
  draw, the keeper order). `sim/world-node.js`: the node (rooms, messages, roles, sync, forks, storage,
  what the page reads). `sim/` imports nothing from `client/`: the caller passes `RelayLink` and
  `relayProvider`, the keys and the store, so the module runs unchanged in Node, a page and a worker.
  `scripts/world-node.mjs`: one node in a Node process and the directory store. `sim/chain.js` gained
  only hooks (`policy`, `keeperOk(pub, height, seqs)`, the claim's draw signature `d`, `chooseBranch`'s
  `rankOf` and `closeTicks`, `branchActivity`); a solo chain runs exactly as before (all 18 chain tests
  and the `chain` scenario unchanged).
- **The World's chain state rides in the sequence map** (`ChainNode.seqs`) under keys no land key can
  take (`~w`, `~tp:<land>`, `~at:<land>`). That map is already saved, checkpointed, digested by every
  block and restored everywhere (heads, checkpoints, snapshots, `adoptBranch`'s scratch node), so the
  World's state needed no new field in any of those paths; a solo chain has no such key, so its digests
  are unchanged. `~w` is replaced, never mutated (copies of the map share it).
- **Genesis.** `{...SITE.genesis, name: 'world'}`, as the cloud relay already computes it. `t0` stays the
  site's 2026-01-01 (changing it would change every solo world's genesis): the clock rule ("no block
  beyond the real time since t0") is kept, but the World's tick is far behind real time since t0 (the
  World sleeps), so it does not stop a keeper that runs the world faster than real time; honest keepers
  run at real time (bounded catch-up of 5 s). Residual, below.
- **Rooms.** One closed main room (blocks, commands, requests among registered lands), one open room
  `erafaber:world:{genesis}:open` (now in `SITE.relayOpenRooms`: hello, roster, claim, snapshot request),
  and a closed sync room per node for answers to it (a 1.4 MB snapshot goes to the one subscriber that
  asked, not to every tab). The keeper's roster is also sent in the open room every 30 s: it is how a
  node on another branch, whose land keys nobody accepts, sees the World. Two links with one land key in
  one room make each other's messages replays at every receiver (the link's replay window is per room
  and land, numbered from each link's start time): `one-world` must run one node per land per browser
  (a Web Lock, as the solo game does). **One node's own links share one counter per room**
  (`RelayLink` option `seqs`, a Map the node gives all its links). Found in verification (the `world`
  scenario's Worker stop and start, and reproduced in a test): while the own relay was down, every
  link was on the reserve, where the keeper's bridge also published; receivers took the bridge's
  numbers (started later, so far higher) and, once the relay was back, dropped every event of the
  keeper's primary link as a replay. The keeper fell silent to them, they took over one after the other
  and the World forked for good. With one counter the two links' events interleave within the window.
- **"Nobody is there".** No roster within 8 s (+ 0 to 2 s at random, so nodes started together rarely
  found together) on the own relays, then none within 8 s more on the reserve (a temporary reserve link,
  the probe; its operators then see the address once: the page must say so), and no saved chain. Then
  block 1 holds the founder's claim at tick 0. A node with a saved chain never founds: it waits 8 s for
  a keeper and then continues its chain. **Only time while a relay serves the link counts, and a relay
  that starts serving gets a hello at once** (found in review: a tab the own relay refused published its
  hellos at 0, 2 and 4 s while its link reached no relay, since the link uses the reserve only after 5 s
  and the provider sends an event only to relays in use; it then decided at 8 to 10 s that nobody was
  there and wrote a block 1 of its own beside the real World). Now the wait starts with the first hello
  that went out on a serving relay; a relay newly serving restarts the hellos at 0, 2, 4 s (at most 4
  times, for a flapping relay). A node no relay serves at all waits (it could only start a World nobody
  else can reach; `info().via.serving` says it). The probe's wait counts the same way and gives up 10 s
  after it when the reserve never served (the reserve is down: the own relays decided). A node that
  heard a roster in the last 2 minutes never founds (found in review: below, "a liar").
- **Founders that started together, and a lone World.** Each founder's World is a branch that parts at
  the genesis. They meet through the rosters; every node keeps its branch's block 1 (founders hold it;
  a snapshot carries the sender's, signature checked), so a node knows when two branches part at the
  genesis even after it synced from a snapshot (found in testing: a spectator that synced from a founder
  who then lost the race stayed on the dead branch). At the genesis no land existed, so the activity count
  is 0 on both sides and the next criterion decides. `chooseBranch` compares last ticks, which two live
  branches compared by each side at a different moment each see in their own favour (found in testing:
  two founders each kept their own); with `closeTicks` (one minute) the node compares the FIRST blocks
  when the heads are close, which never change, so both sides decide alike. **Item 6, a node with no saved
  chain alone while the World exists elsewhere** (a relay down, or the World's tabs on the reserve): it
  writes block 1 of a second branch. When a holder of the real chain returns, they meet through the
  rosters. The branches part at the genesis, where there were no older lands, so "recent activity from more of
  the older lands" is 0 to 0 and the higher last tick wins: the World that has run longer, which is the
  real one (it has run for hours; the lone one for the minutes until they met). The lone side
  holds its whole branch, applies the rule and moves to the real World by its snapshot; it loses
  everything of its branch (its land, every block; `branch.whole`). The real World's nodes no longer hold
  its first blocks: they keep their chain and report `deepFork` if they cannot evaluate. **A chain is
  given up whole only while it is young: at most 10 minutes of world time** (`WHOLE_SWITCH_TICKS`, for a
  genesis fork met by blocks or by a snapshot). Found in review: nothing at the genesis can be checked
  (block 1, the ticks and the first blocks are whatever the sender signs with a key of its own), so a
  stranger's fabricated World with a higher tick replaced any live World. An older chain that meets
  another block 1 keeps its own and reports `deepFork` (`forkHeight: 0`); the page of `one-world` must say
  that another World was met and offer the player the move (by hand). So a lone World that ran more than
  10 minutes before it met the real one stays apart until its players move; a residual of the phase.
  A stranger can still replace a World in its first 10 minutes (residual, below). **All of this is now
  the NO-PIN rule only** (the World before the maintainer founds it, and test Worlds): the maintainer
  rejected two Worlds coexisting; with block 1 pinned in the site there is no World founded apart, no
  whole switch and no manual move (below, "Block 1 is pinned").
- **Keeper rotation.** A term is 60 blocks. The next keeper is drawn when the term BEGINS (its pool:
  the lands with a command in the last 30 s, plus the keeper; its seed: the hash of the block before
  the term), so it is known 60 s ahead and nobody in the term can change it. How much a keeper can bias
  the draw, precisely: the keeper of a term made the last block before the next term began, so by trying
  variants of that block (its own lands' commands in or out, others' commands censored) it chooses,
  among the lands connected then, who keeps after the NEXT keeper; it cannot choose who keeps after
  itself. Any land can also take over at any time (below), forcing a fork that the branch rule settles.
- **Validity of a keeper: any registered land** (any key in an empty World). The first version refused a
  keeper past its term unless the lot drew it; the sleep-and-wake test found the deadlock: a World whose
  last keeper left at the end of its term could be woken only by the drawn successor. A keeper's silence
  cannot be proven on the chain, so the rotation is enforced by the honest nodes (a keeper hands over
  after its term unless drawn again; the drawn successor takes over at once, `_mayKeep`) and by the branch
  rule's new tie-break (`rankOf`: at equal activity the branch whose first keeper ranks first wins: the
  keeper within its term, then the lot's order, a keeper past its term without the lot last).
- **Silence and takeover.** A follower that got no block for 3 s takes over if it is first in the
  term's order (the silent keeper skipped); each next candidate waits one second more; lands outside the
  pool after them; a node on the reserve (refused by the own relay) after every other land, since its
  blocks would reach only the reserve. A new keeper cuts its first block after one tick, so the others
  learn within about 200 ms that the role is taken (found in testing: two candidates one second apart
  both took over because a full first block arrived later than the second's wait). Measured in the test
  (3 nodes, keeper killed without handing over): the first block of the new keeper 3.1 s after the
  silent keeper's last block, in two runs (bound in the test: 3 s + 1 s x rank + 2.5 s).
- **Commands in flight across a rotation.** Found in testing: a follower's command that went to the old
  keeper after its last drain was lost when a later command of the same land reached the new keeper
  first (sequence numbers then made it "old"); and a new keeper's own pending commands were overtaken by
  its newer ones. Now: a node keeps its commands until a block holds them, resends them every 3 s and at
  once when the keeper changes; a new keeper applies its own pending commands first, in order; a keeper
  holds a land's command that skips a sequence number for up to 2.5 s for the missing one. Tested: three
  lands sending a command every 120 ms over four terms of 5 blocks (2 to 4 keeper changes); every one of
  the 408 to 453 commands (two runs) is in a block exactly once.
- **The land draw.** A claim is the newcomer's signed command; the keeper signs the claim's signature
  (`d`, in the block, checked by everyone) and the plot is drawn from `d`. The claimant cannot predict
  the keeper's signature; the keeper cannot grind it (Ed25519 signatures are deterministic): it can only
  refuse or delay the claim (censorship, accepted), or collude with the claimant, who can then grind its
  own claim (name variations) against the keeper's key and pick its plot. Randomness from players only.
  A keeper drops a claim that would fail (full, too early, a key with a land) instead of recording it.
- **Lands and spectators.** 24 lands, one per 10 minutes of world time (the chain state's `lastClaim`).
  A node with no land watches and claims when it may (`autoClaim`); `info().spectator` says why
  (`full`, `wait` with the tick and the milliseconds, `claiming`). The World's `claim` puts the player on
  the drawn plot through `World.join` with the plot choice shadowed for that one call (`sim/world.js`
  is not this delivery's; a `plotId` option of `join` would be cleaner: BACKLOG). An owner who returns
  with its land key gets its land back (the land is on the chain); a new transport key is registered by
  `join {tp}`, sent in the open room because nobody listens to the new key yet. Lands the world reclaims
  after a long absence leave the registry (an abandoned plot returns to the draw).
- **Presence.** Every land command records its tick; a `beat` every 10 s. At the end of each block a land
  silent for 60 s of world time goes offline, a rule every node runs (no keeper input, so a keeper
  cannot declare others offline); with `TRUCE.OFFLINE_S` (60 s) the land enters truce 120 s after its
  last heartbeat, as DESIGN says.
- **Newcomer sync, and what is checked.** The newcomer asks a land that answered its hello, at random
  and the keeper last (the keeper's link is the busiest: BACKLOG "one send queue"), for a snapshot: the
  world at the end of a sealed block S, block S, the blocks after it, block 1 if the sender keeps it.
  Checked: block S's hash and keeper signature, that its keeper is the snapshot's keeper, the snapshot's
  state hash against block S, then every later block in full (keepers, signatures, re-run, state hash).
  Not checked: that block S's history is the real World's. A refused snapshot (a liar, found in review)
  marks its sender tried and the next land that answered is asked at once; when every one was tried and
  the World was heard in the last 2 minutes, they are asked again (at most once per 10 s, with a hello),
  and the node never founds: before, it went back to looking, the honest lands' 10 s roster limit left
  it unanswered and it wrote a block 1 of its own. **What a liar can show a fresh tab**: a whole
  consistent World of its own making (its own lands and keys, any state), for as long as the tab hears
  nobody else; once honest nodes' blocks or rosters reach it, the branch rule applies. A keeper serves
  snapshots from its last block-end snapshot (at most 5 s old) plus the blocks after it.
- **The cost a stranger can impose.** Per node: one snapshot per 15 s in all, one per asker per minute;
  a roster per asker per 10 s; a page of blocks (300 blocks, 1 MiB) per asker per 0.3 s. Before that, the
  link's proof of work and stranger budgets. So one node sends at most about 100 KB/s of snapshots to
  strangers whatever they do (1.4 MB per 15 s).
- **Sleep and wake; storage.** A World node saves only a world at the END of a sealed block (a keeper's
  block-end snapshot taken at the cut, a follower's world between blocks), never unsealed drafts: a
  World chain refuses `pending` at start-up, since a keeper that returns with drafts would sign blocks
  that compete with what others made meanwhile. A keeper that stops cuts, seals and publishes its open
  block first. The store (`head {text, chain, first}`, blocks, checkpoints) is `openChainStore`'s shape;
  restore starts from the oldest checkpoint the kept blocks lead from, else the genesis (else from the
  head; older saved blocks are the history the node serves: "Returning to the World") and re-runs the
  blocks saved after the head snapshot. Tested: all leave, the keeper's node returns
  alone and its next block links to the saved head at the saved tick; a follower returns and catches up
  from its own chain (no snapshot); an owner who lost its storage gets its plot back.
- **One chain.** A block that does not extend the head makes the node ask its sender with a locator
  (head and 15 before, then 2, 4, 8 ... apart, and the base; found in testing: a sparser locator missed
  the common block of a peer that had synced recently). The answer's common prefix is dropped (found in
  testing: comparing two branches that still included their common blocks always tied, so the losing
  keeper never yielded), then `chooseBranch` with the lands registered at the fork, `rankOf` (the World's
  state after each block is kept for the window: rebuilt for the blocks of an adopted branch through
  `adoptBranch`'s `onBlock`, started again at a snapshot's block or a restored head; found in
  verification: states kept from an abandoned branch gave two sides different ranks, so each kept its
  own branch and the World stayed split) and `closeTicks`; the loser moves by itself and the
  store is rewritten (`_resaveAll`). Bound: forks deeper than 1200 blocks (20 min) or than the kept history
  are not followed (`deepFork`, the node keeps its chain). A node that holds a chain never moves to a
  snapshot (see "Returning to the World"; found in review of an earlier round: one roster and one forged
  snapshot from a key that never held a land replaced the chain, the land and the store of every live node
  in 0.2 s, and three rounds of patching the catch-up by snapshot each left a takeover).
  Tested: a split over two relays (3 lands against 2) healed: the two moved to the larger side's branch,
  losing their last 6 s (7 blocks, 9 to 11 of their own commands; two runs), the three lost nothing, one
  chain after.
- **The partition the cloud relay can cause.** Chosen: the keeper bridges (`bridge: 'keeper'`, the
  default): while it keeps the World and the own relay serves it, it also listens and publishes on the
  reserve relays through a second link, so a tab that the own relay refused or reclaimed (it is on the
  reserve) keeps hearing blocks and rosters and reaches the keeper with its commands and claims. Not
  chosen: every node listening on the reserve (every player's address to the reserve's operators all
  the time, and every event on two networks); the relay function bridging on its side (the better long
  term fix, `cloud/worker.js` is not this delivery's: BACKLOG). The price: the keeper's address is seen by
  the reserve's operators during its terms (the page must say so in `one-world`; `bridge: 'never'`
  turns it off, and then a refused tab forks off and loses its minutes when it returns). Measured in the
  test (3 lands, a beat a second each, a roster every 1.5 s, one dev relay as the reserve): 1.6 events and
  about 4 KB of event content a second through the keeper's bridge link (two runs), nothing for other
  nodes. A reserve link (the probe, an ex-keeper's bridge) is kept only while the World's blocks reach the
  node through it and NOT through the primary link (no block on the primary for 10 s): found in review,
  a bridging keeper publishes every block on the reserve, so counting those kept every probe and old
  bridge open for good (two links, twice the traffic, the address shown to the reserve all the time).
  The link publishes each event to every relay of the reserve: with its four relays about 6.4
  events and 16 KB a second leave the keeper's tab; at the real numbers (a beat per 10 s, a roster per
  30 s) mostly one block a second: an estimate, not measured, of 4 events and 5 to 10 KB a second for a
  quiet World. The cloud relay
  now admits 40 connections per address (was 16), 64 per /48 (was 32), 48 new connections at once per
  address (was 20): 24 lands and 16 watchers behind one address; `maxConnections` (256), on which every
  memory bound rests, is unchanged, so they hold; 7 addresses (was 16) can fill the relay, which then
  reclaims idle places as before. `maxFilterValues` 128 in `cloudLimits` (was RelayCore's 1000): a World
  link lists at most 24 lands, 64 keys heard in rosters, its own key and a few rooms; the test checks a
  keeper of 24 lands stays within it.
- **Residuals of the test phase, in plain words.**
  - *What a keeper can do in its 60 s*: leave out, delay or reorder any order (a delayed order expires
    after 60 s); refuse or delay a claim; with a colluding newcomer, choose that newcomer's plot; choose
    who keeps after the next keeper (above); run the world faster than real time (the clock rule binds
    only against t0, a year back); and, being able to take over at any time, start a branch that the
    rule settles by activity, then rank. It cannot forge an order of another land, give itself items
    the rules do not give (every node re-runs the blocks; a different state hash is an alarm, not yet a
    vote), or change the past beyond what the branch rule lets it win.
  - *What a liar can show a fresh tab*: a whole false World, consistent with its own keys, until the tab
    hears honest nodes (above).
  - *A young World* (NO PIN only, superseded by the pin below): in its first 10 minutes of world time, a stranger can replace it on every node by a
    fabricated World with another block 1 (nothing at the genesis can be checked); later, a node keeps
    its chain and the page is told (`deepFork`).
  - *Not followed up*: a new keeper does not add the 3 to 4 s of a takeover to world time, so a World
    with failing keepers falls behind real time (measured in review: 9 takeovers in 36 minutes, 0.983 game
    seconds per wall second); BACKLOG.
  - *Many lands by one person*: keys are free; one person can claim a land every 10 minutes (all 24 in
    about 4 hours of world time), then hold the majority of activity in the branch rule, of the keeper
    pool and of the draw. Nothing in this phase prevents it.
  - *Branches*: a competing keeper can copy another branch's signed commands into its own (BACKLOG
    "Commands not bound to a branch"), so the activity count can be gamed within the kept history.
- **What `one-world` must still do** (done: "One World on the site" below). The page on this node: create it in the tab's worker with the
  player's land key (`client/identity.js`) and a transport key kept with the World, an IndexedDB store with
  this shape (`openChainStore` plus `head.first`), and one node per land per browser (a Web Lock); route
  the player's commands and the AI helper's tool calls to `node.submit` (through `GameHost({ledger})`,
  whose ledger becomes the node's chain: `submit`, the outgoing commands, the read-only tools answered
  locally); show `info()`: own relay or reserve (and that the reserve's operators then see the address;
  that while keeping, the keeper's bridge exposes it to them), the role, lands taken and when the next
  opens, why the player watches, a branch switch and what it lost, a deep fork, the test-phase facts
  (`TEST_PHASE_FACTS`); insist on the identity export when the land is claimed; stop showing private or
  practice worlds (the site shows only the World). With the pin: pass `SITE.worldBlock1` as `pin`; show
  `info().waiting` (the World is asleep: waiting for a player who holds it) and `info().setAside` (a
  saved World of another block 1 was kept aside); give the IndexedDB store a `setAside(why)` that keeps
  the old chain apart (without it the node drops its blocks); there is no "move to the other World"
  button any more (a `deepFork` with `forkHeight: 0` happens only with no pin). Returning
  (`docs/plan/stage2.md` "Returning to the World"): show `info().behind` (catching up: orders wait,
  `submit` is refused meanwhile), `info().tooFarBehind` (started over like a new tab, or kept because it ran
  the World a moment ago, with the lands heard and whether each is a land of its chain), a "start over"
  button (`startOver()`, its `{ok, why}`), `deepFork` with `peerIsLand`; the IndexedDB store must keep blocks
  below the chain's base (`commit({blocksBelow})`) and its `setAside` must throw when it fails.
- **Tests** (`test/world-node.test.js`, about 80 s, its tests side by side, each with its own dev relays
  and every wait on a condition): see the contract's list. Run twice in a row and under the full suite
  without a failure. Not measured: public relays, browsers, 24 real nodes at once (24 lands are made by
  one keeper accepting 23 signed claims), Cloudflare's network.

### Block 1 is pinned (the maintainer's decision; delivery `world-node`)

- **The decision.** The previous fix round let a World older than 10 minutes keep itself when it met a
  World founded apart, with a move by hand on the page, because nothing at the genesis can be checked.
  The maintainer rejects two Worlds coexisting. So block 1 is founded ONCE, by the maintainer at
  publication, and its hash is written into the site: `SITE.worldBlock1` in `client/site-config.js`,
  next to `SITE.genesis` (the genesis says what block 1 starts from, the pin says which block 1 it is),
  `null` until then, copied into `dist/site-config.js` by `scripts/build-site.mjs` (it refuses anything
  but null or 64 hex). The page passes it to `WorldNode` as `pin`.
- **With a pin, a node never writes block 1.** A node with no saved chain that finds nobody (the same
  looking as before, own relays then the probe) waits: `phase`/`role` `'waiting'`, `info().waiting.why`
  "the World is asleep: waiting for a player who holds it", event `waiting`. It closes the probe and says
  hello at most once per `WAIT_HELLO_MS` = 30 s on its primary link: one small event (with its proof of
  work) per 30 s per waiting tab, within the stranger budget every receiver already gives (12 events,
  then one per 30 s); measured in the test at a 1 s test interval, 5 hellos and 5 events in 6 s, nothing
  else. A holder that returns takes over after `FIND_WAIT_MS` and sends its roster in the open room at
  once (`beaconAt` reset at `_keeperStart`): the waiting node hears it and syncs as any newcomer.
- **What ties a chain to block 1.** A snapshot at height h does not contain block 1, and carrying the
  whole history (a block a second) is out of the question. So the World's chain state now holds `'~b1'`,
  the hash of block 1, set at the end of block 2 from its `prev` (`sim/world-chain.js` `endBlock`): every
  later state digest commits to the block 1 its chain descends from, under the signature of the block's
  keeper, with no new field in any message or store (the sequence map is already saved, digested and
  restored everywhere). Rosters now carry `b1`, the sender's block 1. Every receive path refuses what
  STATES another block 1 before other work (`refused.otherBlock1`): a roster (before it counts as an
  answer to someone, before its lands are listened to, before its sender is asked), a block of height 1,
  a page of blocks from the genesis, a snapshot (block S = block 1 with another hash, `'~b1'` another or
  missing, another `first`). What a snapshot states is then checked by the existing checks (block S's
  hash and signature; the state digest, which covers `'~b1'`).
- **Established nodes.** Their chain holds the pinned block 1 (checked at start). They move only by
  blocks that connect or to a branch that leaves a block they hold (so the same block 1); never by a
  snapshot ("Returning to the World" below). A fork at the
  genesis is refused outright; `WHOLE_SWITCH_TICKS` and the `forkHeight: 0` manual move do not exist with
  a pin. Two honest nodes can never be in different Worlds, only on branches of one chain.
- **A saved chain of another block 1** (a tab that played a test or pre-pin World, or that a liar once
  fed): `savedBlock1(loaded)` reads the head's `'~b1'`, `head.first` and a saved block 1 (they must agree;
  none or a disagreement counts as "not tied"). Not the pin: it is not continued and nothing of it is
  re-run; the store's optional `setAside(why)` keeps it apart (the directory store moves it into
  `aside-<ms>/` with `why.json`; the memory store into `store.aside`; a store without it has its blocks and
  checkpoints dropped so they never mix with the World's), `info().setAside` and event `setAside` report
  it, and the node starts fresh (syncs into the pinned World, or waits).
- **No pin** (`null`): founding works as before, so the maintainer can write block 1 and tests keep
  running (every test World made with `--test-*` or a test's own genesis has none unless given). The
  young-chain rule stays for that case: Worlds founded apart settle while the losing one is under 10
  minutes old, else `deepFork` `forkHeight: 0`. It is only for the time before the pin and for tests.
  `scripts/world-node.mjs`: `--pin HASH`, `--pin-from DIR` (a founded node's directory, `dirBlock1`); on the
  site's World the pin is `SITE.worldBlock1` and `--pin` must equal it once set; a node that writes block 1
  prints `{"event":"founded","block1":...}` and the hash on stderr.
- **Old saves.** `'~b1'` changes the World's state digests from block 2 on: a World chain saved before
  this change re-runs with a state hash alarm at block 2. No World was published; test saves are
  throwaway.
- **Residuals, in plain words.**
  - *With everyone who holds the chain offline, a newcomer cannot play*: it waits (and is told so) until
    one of them returns. Nobody can start the World again in the meantime.
  - *If every holder is lost for ever* (all stores cleared), the World is lost. Only a new site
    configuration (a new pin, founded again by the maintainer, and a new build) can start another; every
    tab of the old one would then keep its chain aside.
  - *What a fresh node still cannot verify*: that block S of the snapshot it is given really descends
    from the pinned block 1. `'~b1'` is what block S's keeper signed; a liar with a key of its own can sign
    a fabricated state that states the pin, and a fresh tab that hears only the liar follows it. With a
    pin it STAYS on it: there is no whole switch any more, so when it later hears the real World it
    only reports `deepFork` (the fake chain and the real one share no block). DESIGN accepts the false
    first snapshot; what `one-world`'s page does: offer "start over" (`startOver()`: the chain set aside,
    the keys kept, sync again) when `deepFork` is reported. A new node now prefers, among the best-named
    lands, one whose roster head is on the chain whose live blocks it receives ("Returning to the World").
  - *A returner too far behind every land's history*: it starts over as a new node, with that same
    residual ("Returning to the World"). What nobody accepts is anything that states another block 1.
- **For the `deploy` delivery: the founding ceremony.** (1) Before the first publication, with
  `SITE.worldBlock1: null`, the maintainer founds the World once: a node of the site's World (the page's
  tab, or `scripts/world-node.mjs` with no `--test-*` flag) finds nobody and writes block 1; the runner
  prints `{"event":"founded","block1":HASH}` (and "block 1 = HASH" on stderr; a tab shows `info().block1`).
  The founding node's store must be kept: it is the World's only holder until others join (the runner's
  `--dir` is in the OS temp directory: keep the node running, or found from a tab). (2) HASH is written
  into `client/site-config.js` `SITE.worldBlock1`. (3) The site is rebuilt (`npm run build:site`, which
  copies the pin into `dist/site-config.js`) and published. Nobody else can reach the site before the pin
  is in, so no other block 1 can exist among players: a site published with `null` would let the first
  visitors found Worlds apart.

### The keeper's life, and the catch-up it first had (fix round of `world-node`)

- **What was wrong.** (1) A follower refreshed `lastBlockAt` on ANY block of the keeper of the moment above
  its head, before checking it. A keeper that stopped cutting and published unsigned "gap" blocks every
  0.4 s was never replaced; each follower asked it for the gap and it answered with a snapshot it
  fabricated and signed (the pin in `'~b1'`, itself the keeper, every other land unregistered, sequence
  numbers + 1000). (2) `_continues` took that snapshot: it asked only that sender and signer were
  registered, that the node had run nothing for 3 s, ticks and sequence numbers. Every follower's chain,
  land and store were replaced, and the World died (reproduced; the fake survived a restart).
- **The keeper's life is a block that was RUN.** `lastBlockAt` is set only by `_onChainBlock` (a block that
  extended the chain after every check), by a snapshot or branch that was checked and followed, and by the
  node's own acts (hand-over, `setRelays`). A gap or fork block is dropped while a request is out, else its
  hash and keeper signature are checked before its sender is asked (`refused.busy`, `refused.badBlock`):
  garbage costs a parse and at most one hash and one signature check per 4 s, and a keeper that sends only
  garbage is silent and replaced (test: within 3 s + 2 ranks + 3 s; measured 3.0 s).
- **The catch-up by snapshot of this round** (a node beyond the others' kept history took a snapshot once
  the other registered lands vouched for its block S; with one other land online, a returner took it on
  that land's word alone) was patched in three rounds and each review found new takeovers in it. It was
  removed: see "Returning to the World" below.
- **The waiting tab keeps the reserve.** A waiting node now keeps (or opens) a link to the reserve and says
  hello on both links at most once per 30 s each: a holder that the own relay refused lives on the reserve
  only and the two never met (reproduced: "NOT JOINED after 60 s"; now joined in about 7 s at a 1 s test
  interval). Cost: one more open connection per waiting tab, one small event per 30 s on the reserve, and
  the reserve's operators see the waiting tab's address: a new `TEST_PHASE_FACTS` line, and `one-world`'s
  page must say it. The `world` scenario's "no reserve link while waiting" check became "a reserve link
  carrying at most as many hellos": the old check asserted the bug.
- **No pin: rosters bounded.** Any roster set `worldHeardAt`, so a stranger sending rosters (and never a
  snapshot) stopped the first founding for ever. Now rosters hold a node back from founding for at most
  `HEARD_BLOCK_MS` = 4 min in all; after that a looking node ignores rosters for founding and founds (a
  real World met later settles by the young-chain rule). With a pin nothing changes (it never founds).
- **Newcomer candidates capped.** At most `MAX_CANDIDATES` = 8 lands to ask; each scored by how many
  other senders' rosters name it (the World's lands name each other; a stranger's key is named only by its
  own other keys); a better-named land replaces the least-named one not asked yet, lands refused while
  the list was full are reconsidered when a roster names them; the best-named non-keeper is asked first.

### Returning to the World (the maintainer's simplification; delivery `world-node`)

- **The decision, and why.** Three fix rounds patched the path by which a node that already holds a
  chain replaced it with a snapshot (the catch-up: vouching by the other lands, the single-land rule,
  `kept`-based acceptance), and every review found new takeovers in it: a returner beyond the others'
  history that waited 8 s for a snapshot, then took over its OLD chain and kept a private branch for ever
  (M1, reproduced with honest nodes only: two returners within 15 s); one registered land moving a
  returner with 23 honest lands online by stating a height above the live head (M2); a person with two
  lands moving a live node (M3). The maintainer decided to simplify instead of patching again: **a node
  that holds a chain never replaces it with a snapshot by itself**. It advances only by re-running blocks
  that connect, or by the branch rule from a block it holds. To make that enough, blocks are obtainable
  (any land serves them, refusals are explicit), history is long (a player away for a normal break
  re-runs blocks), a node that has not rejoined the World never takes over while it hears the World, and
  a node too far behind starts over as a new one, explicitly, through the new node's path. The contract:
  `docs/plan/stage2.md` "Returning to the World". Removed: `vouchReq`/`vouch`, `_continues`,
  `_startCatchUp`, `_catchUpPulse`, `info().catchingUp`/`lastCatchUp`, `snap.kept`, `testOnly.vouchWaitMs`.
- **The numbers behind the history horizon** (measured in Node 26 on this machine; scripts in the session
  scratchpad, `hist/bench.mjs` and `hist/catchup.mjs`, not kept in the repository). A World of 24 lands,
  built with `ChainNode` and the World's policy:
  | | idle (a beat per land per 10 s) | busy (also an order per land per 2 s, a 10-part `place_parts` per land per 30 s) |
  |---|---|---|
  | block (JSON) | 1378 B average, 1586 B largest | 7270 B average, 7743 B largest |
  | commands per block | 2.4 | 15.2 |
  | per hour of the World awake | 5.0 MB | 26.2 MB |
  | re-run as a follower (`receiveBlock`: every signature, the ticks, the state hash) | 4.7 ms per block | 6.0 ms per block |
  | of which: one Ed25519 check / the 10 ticks of a block | 0.22 ms / 0.41 ms | 0.22 ms / 0.46 ms |
  | 6 hours of blocks: re-run | 101 s | 130 s |
  The rest of a re-run is the state digest of each block (the world serialized and hashed). A browser:
  the `chain` scenario's replays put Chromium at Node's speed (4522 ms against 4533 ms) and Firefox at
  1.5 times it (6988 ms), so 2 to 3 minutes for 6 idle hours in a tab. The world snapshot of 24 fresh lands
  is 160 KB (a newcomer's snapshot of a grown World is about 1.4 MB, NOTES "Relay link").
  **Chosen: `HISTORY_BLOCKS` = 21600 (6 hours of the World awake) and `HISTORY_CHARS` = 48 MiB, whichever is
  shorter.** The World does not advance while it sleeps (nobody online), so 6 hours of World time cover a
  much longer absence of one player in a World that is often empty. Memory and storage: the history is
  held as the blocks' JSON text (V8 one-byte strings) plus their hashes, at most 48 MiB, and the same in
  the store (`commit({blocksBelow})`; one file per block in `dirChainStore`): about 30 MB for 6 hours of a
  full idle World, 48 MiB (about 1.8 hours) for a full busy one; a test-phase World of a few lands, a few MB.
  The chain's own checkpoints are unchanged (3, the last 20 to 30 minutes, with their world snapshots):
  `sim/chain.js` did not need to change; the solo game and its saves are untouched.
- **Serving it, through the relay limits.** A page is at most 300 blocks or 1 MiB (the keeper's at most
  64 KiB: a 1 MiB page queued on its link would delay its next block by about 1.5 s, at the link's
  640 KiB/s, and half the 3 s silence that makes others take over); one per asker per 0.3 s; at most
  256 KiB of pages a second in all per node (a bucket of 1 MiB). The asker asks for the next page as soon
  as one arrives and runs it meanwhile; a request that comes before the budgets allow waits up to 1 s on
  the server (one per asker) instead of being refused, which keeps the stream at the budget's pace; one
  land's pages at a time, a non-keeper's preferred. Against the limits: the link's sending pace
  (640 KiB/s, 25 events/s of 16 KiB pieces) is not reached; the receiver's per-sender budget (1 MiB/s,
  6 MiB burst) neither; the cloud relay's per-address 4 MiB/s and 100 events/s, its per-socket 4 MiB of
  unread frames (a page is about 1.4 MB on the wire) neither. So `cloud/relay-config.js` did not change.
  **Measured** (`hist/catchup.mjs`: a keeper and a follower in one process with the returner, one dev relay,
  the 24-land idle World built offline): 6000 blocks (8.3 MB, 100 minutes of the World) re-run in 35 s
  (172 blocks/s, 237 KB/s: the serving budget), 31 pages from the follower and 13 from the keeper, 7
  `busy`. Before the deferral above, the same took 98 s (the pipelined requests hit the 0.3 s per-asker
  limit and were refused). **A 6-hour catch-up** of a full idle 24-land World (30 MB) takes about 2 minutes
  (the serving budget; the re-run, 101 s in Node, runs alongside); a full busy one capped at 48 MiB, about
  3.2 minutes; a test-phase World of a few lands, well under a minute.
- **Returners (R3).** A node started from its saved chain is a returner until it runs a block of the World
  heard LIVE (a block of another keeper that arrived as the World's live block and extended its head): a
  page of old blocks served by another returner does not count (found while building: two returners
  returning together, the one behind re-ran the other's old chain, stopped being a returner and could
  then take over that old chain). Evidence that the World runs without it lasts 60 s (two beacons), so a
  World that falls asleep while a returner waits lets it take over. While catching up it answers no hello
  (a new node would otherwise take its old head for the World), answers snapshot requests `busy`, signs no
  command and sends no heartbeat (they would be signed against an old chain: the review run of M1 showed 30
  of them refused as replays by the World's keeper). It asks, by name, the lands it hears, then the lands
  rosters name (found in the tests: only about 3 lands answer a hello, so an honest land that held the
  blocks was never asked while a liar and a busy keeper answered).
- **What holds a returner, and for how long (R3; found in review: one stranger froze a sleeping World).**
  Every roster above the head counted as evidence, from any key, and with a pin the only check was the
  pin, which is public: one stranger sending `{t:'roster', head: {h: 9000000}, b1: pin}` every 30 s kept
  the sole holder of a sleeping World a silent returner for ever (no takeover, hellos unanswered, snapshot
  requests `busy`, `submit` refused), so no newcomer could sync. Now evidence is **firm** only when the
  returner checked it: a block of another land it ran on its own chain (`_onChainBlock`: a page that
  connects, a branch it moved to), or a `notKept` signed by a land of its chain. Firm evidence holds it for
  as long as it comes (a 6-hour catch-up runs pages all along). Everything else (rosters, blocks it cannot
  connect even when a land of its chain signed them, `busy`, answers of keys its chain does not know, a
  page's stated head) holds it only until `BACK_HOLD_MS` = 150 s after the first evidence of the return,
  in all (`_held`): neither sending again nor more keys renew it; a new return (restart, frozen tab)
  starts a new hold. `_catchingUp()` (no hello, `busy` snapshots, no `submit`, no heartbeat) is the same
  predicate, so a returner that takes over is a working keeper at once; before, a returner that took over
  after the World fell asleep stayed "catching up" as keeper until another land acted, which it could not
  (it answered no hello): the same freeze without any stranger. **Why 150 s**: it must be longer than R4's
  patience with `busy` (`BACK_BUSY_MAX_MS` = 2 min), because a World whose lands all joined after the
  returner left is unknown to its chain: all its answers are unchecked. (Superseded for R4 by "Too far
  behind only by lands of its chain" below: such answers are reported for the player, never acted on.)
  The returner keeps its old chain after the hold and still gets back: blocks that connect by the lone
  keeper's rule (tested: every land `busy`, then serving), blocks that do not by the player's start over
  (tested: it takes over, is told `notKept` by two unknown lands, reports, keeps; `startOver()` by hand
  brings it to the World's chain, its land back). **`RECENT_MS` for a lone
  keeper**: unchanged, its own blocks after a lone takeover do not make it recent (`liveAt` moves only once
  another land acts in the World it keeps, and the save carries the old `liveAt`); if they did, a returner
  that took over after the hold beside a real World beyond its history would be "recent", never start
  over, and keep a private branch for 10 minutes at each decision (M1 again). The price: a stranger that
  keeps sending can delay a sleeping World's waking by 150 s once per return (the hold), instead of the
  find wait; `info().behind` says `held` and `holdUntil`.
- **Too far behind, and recent (R4).** `RECENT_MS` stays 10 minutes: with 6 hours of history, a node that
  ran the World 10 minutes ago cannot honestly be beyond every land's history, so `notKept` to it is a lie
  or a deep fork; it keeps its chain and reports, and decides again once it is no longer recent. "Ran the
  World" is `liveAt`: every block a node runs once it is in the World (its own included: a player alone
  keeping the World stays recent), but a returner's own blocks after a lone takeover do not count until
  another land acts in the World it keeps.
- **Too far behind only by lands of its chain; the player decides otherwise (R4, the maintainer's
  decision).** Found by the re-checker, reproduced: one stranger key that sent rosters and answered
  `notKept` made the sole holder of a sleeping pinned World (not recent) start over 10 s after it returned;
  its chain was set aside and nobody held the World any more (it and every newcomer stayed `syncing` for
  ever); and a holder that had taken over alone was knocked off the same way by a new stranger key (its
  lone blocks do not make it recent). Cause: `_backDecide` counted a `notKept` from any key. Now only a
  `notKept` from a land registered on the node's own chain can start it over by itself, and keys its chain
  does not know are neither counted nor waited for (still asked, busy, silent: they hold nothing); a land
  that offers blocks that connect (checked: they were run, or its branch won) still wins, whoever it is.
  When only unknown keys say `notKept`, the node reports (`tooFarBehind` with `startedOver: false`,
  `playerMayStartOver: true`, `heard` with `registered: false`) and goes on by its other rules: the hold
  ends, it takes over its chain and keeps (hellos, snapshots, `submit`). One such report per return (a
  stranger's further messages emit nothing: the event rate is bounded by the returns); the report stays in
  `info().tooFarBehind` until the node is back in the World (`_backInWorld`: null) or the player starts
  over (`playerMayStartOver: false`, `startedBy: 'player'`). Mixed answers: a registered `notKept` decides
  as when that land is the only one heard (the liar residual below); unknown keys add nothing either way.
  A report also needs that no land of the chain answered `noMore` (it keeps our newest block: we are in
  its World). **Not built**: an automatic restore of the set-aside chain when a start over by hand finds
  nobody holding the World: that is the player's choice; the page offers "take my set-aside World
  back" (built in `one-world`). The price: an honest return to a World whose lands all joined after the returner left
  (none on its chain) no longer starts over by itself; the player presses the button the report shows.
- **The lone keeper's rule.** Before `chooseBranch`, from a block f >= 1: a branch whose every block one
  land signed and whose only commands are that land's loses to a longer branch that is not such, on both
  sides alike. It covers the returner that took over its old chain because nobody was heard in time (a
  slow relay), then hears the World it descends from: it steps down and re-runs (with equal activity
  `chooseBranch` could have kept the lone branch). A liar with two lands can win such a comparison, but it
  can already win `chooseBranch` by activity: no new exposure.
- **A frozen tab.** No pulse for 30 s (a laptop asleep, a frozen tab): the node comes back as a returner
  (a keeper steps down), with the start wait. Otherwise a tab that slept for hours took over at once on
  waking (3 s of silence) and kept a private branch. Tested in `one-world` (the pulse of one node stopped and
  its messages held, `testOnly.frozenMs`), which found that a frozen keeper did not step down: "One World on
  the site".
- **Newcomers (R5).** A fresh sync never consults an old chain (minor 10 is gone by construction: the old
  check required the snapshot's signer to be registered on the returner's old chain). Cheap and sound:
  among the best-named lands, a land whose roster head is on the chain whose live blocks the newcomer is
  receiving (a buffered block's hash or prev) counts one more. Against a liar with one key among honest
  lands it favours the World's chain; against a liar with as many keys (rosters naming each other, live
  blocks of its own) it buys nothing.
- **The review's minors.** (1) `deepFork` is reported only from a land of our chain with a checked block
  (a branch's first block: hash, keeper signature, keeper a land at the fork; a `notKept`'s oldest kept
  block, the same, at a height we hold with another hash); `peerIsLand` says it; with a pin a snapshot to
  a node with a chain is refused unread. (2) Roster-triggered requests have their own slot (one at a time;
  a sender that did not answer is asked again no sooner than 10 s later; an answer clears it): gap and fork
  blocks are never dropped as `busy` because of a roster. (3) After a restore `lastBlockAt` is the start
  and re-run blocks move no clock (`_restoring`): measured, 5 blocks re-run, first own block 6.1 s after
  the start with a 6 s find wait (the bug took over at 3 s). (4) A failing save or `setAside` abandons the
  move (the chain is kept; a start over is tried again a minute later; at start a chain of another block
  1 that cannot be set aside leaves the store unwritten for the session). (5) The store is written at once
  after a snapshot is followed. (8) `_finishLater` is gone; `_enqueue` returns a promise that never
  rejects, and the hand-over's `sealed()` has a catch.
- **Reproductions, now.** `v5/two-returners.mjs` (M1, honest nodes only, the production find wait): both
  returners are followers on the one chain 12 s after returning and at 30, 60, 100 s, no takeover, no
  deepFork, the World's nodes unmoved (before: one became keeper of a private branch for good). M2 and M3
  were code paths of the vouching, which is gone; the tests below cover their situations.
- **Tests** (`test/world-node.test.js`). Replaced: "a registered non-keeper liar ... its fabricated catch-up
  snapshot is never followed" (it asserted the vouching's `lastCatchUp`; now the same window asserts the
  liar's snapshot is refused unread and the restarted victim, with only the liar heard, takes over nothing
  and keeps its chain) and "a node away longer than the others' kept history catches up by a vouched-for
  snapshot (two other lands online, then one)" (replaced by the start-over tests). New: two returners
  beyond the history starting together; a returner re-running blocks of a non-keeper while the keeper is
  busy; a liar's `notKept` while an honest land holds the blocks; two lying lands against a live node; every
  land honestly `notKept`; the liar as the only land heard; a recent node never too far behind (then
  `startOver()` by hand); the crash-restart start wait; no `deepFork` from a stranger; gap blocks not starved
  by rosters; a failing set-aside. 38 tests, about 3.5 minutes side by side. Added with the hold: a stranger's rosters (one key, then five keys in
  turn) against the returning sole holder of a sleeping World (it takes over within the hold, signs, a
  newcomer syncs and gets a land); a registered land lying with rosters and unconnectable blocks (the same
  bound); a returner whose World's lands are all unknown to its chain (it takes over when a short hold
  ends, is found too far behind while keeping, starts over, ends on the World's chain); a returner within
  the history whose World answers only `busy` (takes over, then the lone keeper's rule moves it back).
  Changed and added with "too far behind only by lands of its chain": the unknown-lands returner now
  reports, keeps, never starts over by itself, and `startOver()` by hand brings it to the World with its
  land; the sole holder under a stranger answering `notKept` (no start over, report, takeover within the
  hold, a newcomer gets a land, the report cleared once another land acts); the same holder after its
  takeover under two new stranger keys (keeper stays, one report, `startOver()` by hand works); a
  registered liar plus strangers (the liar residual, strangers neither enable nor delay); the decision
  table on a live node. The "keeper answers busy" test now counts pages from the moment the keeper's
  budget is spent (it could have served the newcomers' own catch-up before: flaky under load). The file's
  `after` hook now stops every node and link at once, then the relays (one by one, 260-odd stops took
  20 s alone and passed the hook's 120 s timeout under `npm test`'s load). In the verification scenario,
  step 9's precondition (one keeper among the three) is sampled until it holds for up to 15 s: one sample
  fell on a term's hand-over (all three at the term's last height, no keeper for a moment).
- **Residuals, in plain words.**
  - *A returning tab follows the first valid continuation of its chain it is given.* A land that lies can
    serve one in which nobody else acted (its own empty takeover blocks); the tab follows it and, when the
    real World's blocks come, reports a fork (deeper than 20 minutes: `deepFork`) instead of moving. The
    branch rule settles it only within 20 minutes.
  - *A liar that is the only land a returning tab hears* can say it keeps none of the tab's blocks: a tab
    that did not run the World in the last 10 minutes then starts over and can be shown a false World (the
    new-tab residual). Its old chain is kept aside, and the report names the one land heard.
  - *A land that always answers `busy`* holds a returning tab waiting for at most 2 minutes, after which it
    decides from the other answers.
  - *A land that lies `notKept` to a tab that ran the World a moment ago* only makes it report (and, while
    it is a returner, wait without taking over for `EVIDENCE_MS` after that answer). A returner that hears
    only a liar's blocks and rosters (a stranger's or a land's of its chain) waits for `BACK_HOLD_MS` at
    most, then takes over (closed: before, it waited for as long as they came).
  - *A returner fed connecting blocks* (a land of its chain that serves its own empty takeover blocks, page
    by page) stays held while they come: that is firm evidence by design (a real catch-up looks the same).
    It follows that continuation (the first residual above).
  - *Unchecked evidence delays a sleeping World's waking* by `BACK_HOLD_MS` (150 s) once per return when a
    stranger keeps sending rosters (before the fix: for ever).
  - *A stranger's `notKept`* (or any key its chain does not know) only makes a returner report and offer
    the player "start over" (closed: before, it made the sole holder of a sleeping World start over and
    nobody held the World). A player who presses it while nobody holding the World is online is left with
    the chain set aside and a waiting tab, which offers "take my set-aside World back" (built in `one-world`).
  - *A returner whose World's lands all joined after it left* is told so only by keys its chain does not
    know: it keeps its own chain (a lone branch beside the World) until the player starts over (tested:
    the World's lands are not moved meanwhile).
  - *A crashed keeper's last blocks* that nobody received make a fork at its head when it returns;
    `chooseBranch` decides it, and can keep the returner's branch when its last blocks hold more lands'
    commands than the World's since then (BACKLOG).
- **`TEST_PHASE_FACTS`**: the line "With a single other land online, that land can show a returning player
  a false World" is gone (no such rule); added: "After a very long absence (longer than the history the
  World's tabs keep: about 6 hours of the World running), your tab starts over like a new one: your land
  comes back with your key, your old chain is kept aside." Then, with "too far behind only by lands of its
  chain": "(when none of the lands it knew is there, it asks you first)" after "like a new one".

## One World on the site (`client/world-host.js`, `client/world-store.js`, `client/world-panel.js`; delivery `one-world`)

The contract is `docs/plan/stage2.md` "The World on the site" and "The World's node" ("For the page",
"Returning to the World" item 8); the decisions behind it, `docs/DESIGN.md` "One world, one continuous map"
and "The test phase of the World". Nothing was published; no WebRTC (the build's guard and the CSP
unchanged; the CSP lists exactly the relay hosts of the build).

- **The static site has only the World.** "Enter the World" (`start-local-world`) starts this browser's node
  in a module worker, `client/world-host.js`, where the solo game's in-tab host ran. `client/host-worker.js`
  and `LocalHost` stay (solo saves, their tests and scenarios) but the site no longer starts them. The Node
  development host (`npm start`) is unchanged: the page detects it (`/api/health`) and joins it as before.
- **A solo save already in a player's browser** is never deleted and never opened by the World: it stays in
  the database `erafaber-worlds` as it was (the World uses its own database, `erafaber-world`). What the
  player sees: on the join screen, above the test phase's facts, a notice (`solo-kept`): "This browser keeps
  a solo world from an earlier version of the game. The site now has only the World, shared by everyone, so
  the solo world no longer opens here; it stays saved in this browser, unchanged.", with "Download my solo
  world" (`solo-download`: a JSON file `erafaber-solo-world-<id>.json`, the saved head, blocks and
  checkpoints; nothing removed). The player's key is the same: in the World it gets a land of its own, drawn
  by lot (the solo land does not move into the World). Such a browser is not sent into the World at once on
  its next visit (the solo game's "joined" flag does not count: a World flag `erafaber.worldJoined` does), so
  the notice is seen once at least.
- **One node per land per browser**: the Web Lock `erafaber:world-node:<land key>` (two links of one land key
  would make each other's events replays at every receiver: NOTES "The World's node", Rooms). Another tab of
  the browser shows `single-host` ("Your land is open in another tab of this browser") and takes over when the
  first closes. The transport key is made once per land and World and kept in the store (`t|<gid>|<land>`).
- **The page on the node: a GameHost whose ledger is the node.** `sim/host.js` is not this delivery's and did
  not change: the worker gives `GameHost` a ledger object over the node's chain (`WorldLedger`): `isKeeper` is
  always false, so `GameHost.advance` never steps the chain (the node keeps or follows by itself) and only
  sends what changed (called every 100 ms when the world's tick moved: a keeper's world moves tick by tick, a
  follower's by a block of 10 ticks a second, so a follower's units move in steps of a second; BACKLOG);
  `join` resolves to the land the World already holds for the key (the node registers its transport key and
  sends heartbeats itself; a join command per connection would only add entries); `touch` never fails a
  read-only tool (it is refused while the tab is held); `cmd` and `tool` go to `node.submit` (refused while
  held: the toast "This tab is catching up with the World: send it again in a moment."); a follower's tool
  call answered `{sent: true}` until `ai-in-world` (now: "The AI in the World", every call is answered from
  the block that holds it); `offline` inputs are not made (the World's presence rule, heartbeats, does it). When the node's
  chain OBJECT changes (a snapshot followed, a start over, a World taken back; a branch move keeps the object
  and reloads its world, which GameHost handles with 'reorg'), the GameHost is made again and every page
  connection is closed with 4001; `Net` reconnects.
- **A player without a land watches.** The page decides from `info()` each second: no chain here (looking,
  waiting, syncing) → no connection, the World panel is the page; a chain and a land → a player connection;
  a chain and no land → a `watch` connection: the World's static state, state frames, public events (not the
  per-player notices) and the chain height, `you.id` null; the land card, toolbar and key warning are hidden
  (`body.watching`), the camera shows the whole map. A tool call through a watcher is answered "no land yet".
  When the claim lands in a block, the page switches to a player connection (the welcome, the toast, the key
  warning: `account.landClaimed`). The second player of a World waits up to 10 minutes of world time for a
  land (one new land per 10 minutes, `LAND_INTERVAL_TICKS`): watching is what it does meanwhile.
- **The store** (`client/world-store.js`): the contract's interface over a two-method transactional
  key-value backend, so the same code runs on IndexedDB in a browser (`idbKv`: one object store, a
  transaction per operation, its reads awaited inside it) and in Node's tests (`memoryKv`: a copy replaced
  when the transaction ends, a test hook to make transactions fail). Decisions: every commit is ONE
  transaction and commits are written one after the other (not merged: two commits with different
  `blocksBelow` cannot be merged without changing what survives); a failed commit rejects, is reported to the
  page (`saveError`: a toast) and stays first in the queue, written with the next commit or flush (nothing
  dropped; while writes keep failing every save is reported); `setAside` writes the waiting commits first,
  then in ONE transaction copies head, blocks and checkpoints under a new aside id, empties the chain and
  removes asides beyond `ASIDE_MAX` (when anything fails it rejects and nothing changed, so the node keeps its
  chain); pruning is by key range (heights padded to 12 digits), never by listing (BACKLOG noted the
  directory store's listing). `loaded` is read once at open and freed once the node started
  (`forgetLoaded`): the node holds what it needs. Unit tests: `test/world-store.test.js` (the same results as
  `memoryChainStore` for a sequence of commits, a failing write kept and written, set-aside bounded and
  atomic, take-back, the transport key; and nodes on it through a dev relay). The IndexedDB backend itself
  was checked in Chromium and Firefox through the page (found, play, reload, start over, take back) and is
  left to the verification suite.
- **The pin and founding.** The page passes `SITE.worldBlock1` as `pin`. With a pin nobody founds (the node's
  rule). With none, the page's node is made with `founding: 'never'` (a small option of `sim/world-node.js`):
  it looks, then WAITS like a pinned node (its `waiting.why`: `NOT_FOUNDED_WHY`), and the page says the World
  has not been founded. "Found the World" (`world-found`, after a confirmation) calls `node.found()`, which
  writes block 1 as an `'auto'` node would, only while it waits and heard no World in the last 2 minutes;
  the page offers it only when `SITE.worldFounding` is true. That switch is a DEV/TEST site's:
  `node scripts/build-site.mjs --dev-founding` writes it (and says "never publish this build"),
  `npm run serve:site -- --relay` serves `site-config.js` with it, `npm run cloud:dev` builds such a site into
  a temporary folder (dist/ is left alone; `--dist` serves a production build of dist/); a production build
  writes `false`. **Such dev sites leave out the public reserve relays** (unless relays are named): a World
  founded for development has the site's genesis, and on the public relays it would be met by every other
  tab of that genesis (the maintainer's founding node included, which would then sync into it instead of
  founding). For the founding ceremony (NOTES "Block 1 is pinned"): a tab of a dev site shows block 1 in
  "About the World" (`world-block1`) and a toast when it founds; `scripts/world-node.mjs` stays the other way.
- **What the page shows** (`client/world-panel.js`, each with a `data-testid`; text in plain words): the
  phase and role; a newcomer's progress (`info().sync`, added to `info()`: lands that answered, tried, one
  being asked, blocks heard meanwhile) and, while looking, whether a relay serves; lands taken and the next
  land; why the player watches; the reserve notice in four cases (the tab on the reserve; keeping and
  bridging; waiting and listening there; another reserve link) and "no relay answers"; `behind` (with the
  target height and, while held, that orders wait); `tooFarBehind` in its forms (started over, by itself or by
  the player; recent and kept; `playerMayStartOver`; failed) with each land heard and whether it is a land of
  the tab's chain; `setAside`; the take-back; `deepFork` with `peerIsLand`; a move to another branch and what
  it lost (closable); block 1; the test phase's facts (also on the join screen, before joining); refused
  counters, counts, links and the store's writes only in "Diagnostics". The panel is a centred card while the
  World is not here (looking, waiting, syncing, after a start over), and a strip under the land card
  otherwise. "Start over…" is shown whenever the tab holds a chain, inside "About the World", and moves next
  to the notice when `tooFarBehind.playerMayStartOver` or a `deepFork` recommends it; it asks for a
  confirmation that says what is lost and the new-tab residual, then shows `startOver()`'s result.
- **Take my set-aside World back** (was BACKLOG): offered only while the node waits (nobody holding the World
  heard) and the store keeps a chain set aside by a start over by hand (`kind: 'startOver'`; the newest). After
  a confirmation the worker stops the node, `store.takeBack(id)` makes that chain the saved chain in one
  transaction (refused if the store holds a chain), and a node starts on it: a returner from its saved
  chain, which takes over when nobody holds the World and otherwise re-runs the World's blocks that connect
  (or the branch rule decides). The player's choice, never automatic (the maintainer's decision). Checked in
  Chromium and Firefox (start over alone, waiting, take back, keeping again with the land), and in
  `test/world-store.test.js` with nodes.
- **The partition** (stage2 "Transports"): the node already resends a claim with no answer (0, 3, 6 s, then
  every 30 s) and the keeper bridges the reserve; the page tells a tab on the reserve, a bridging keeper and a
  waiting tab that the reserve's operators see their address (`world-relay`). Nothing else was needed.
- **Leaving.** Hidden page and `beforeunload`: the node saves (`node.save()`); `pagehide`: the node stops (a
  keeper cuts, seals and publishes its open block, then saves); a page restored from the back-forward cache
  reloads. (Fix round below for what the first version lost.)
- **A keeper's save seals its open block** (fix round: a reload lost the last second and the order given
  just before it; the `site` scenario: Firefox "reload: tick not lower" 257 → 250 and the order not in the
  chain). `save()` runs in the node's queue and, for a keeper, first cuts, seals and publishes the open
  block (the step a stopping keeper already took, shared as `_sealOpen`: an order at the current tick gets
  its tick first; a step that ends the term hands over instead), then writes. The keeper keeps the World
  afterwards; the block is only shorter than a second. Test: "a keeper's save() cuts, seals and saves its
  open block ...".
- **A closing keeper tab waits up to 250 ms in `beforeunload`** (fix round: closing the keeper's tab lost 2 to
  4 s; measured in Chromium, three runs: restored tick 90 for ticks 123, 117, 132 at the close). A closing
  tab's worker is stopped within milliseconds, so the save asked in `beforeunload` never finished; the solo
  host survived this by writing unsealed drafts at once, but the World's chain restores no unsealed block
  (`sim/chain.js`: "a World chain does not restore unsealed blocks", a rule not changed here). The page
  therefore holds its main thread for a fixed `UNLOAD_SAVE_MS` (250 ms) while the worker (another thread)
  seals and writes; only when this tab keeps the World (a follower's chain comes back from the World). The
  wait cannot end early: the worker's reply cannot arrive on a busy thread, and a shared-memory signal
  needs cross-origin isolation, which the site does not have. Measured after the fix (keeper tab closed with
  `runBeforeUnload` while a second tab waited on the lock): lost 0 ticks in 3 of 3 runs in Chromium and in
  Firefox. Checked by the `site` scenario's "takeover: same land, tick not lower".
- **A final save writes a world only at its chain's head** (fix round: `save()`/`stop()` right after a
  hand-over wrote the world of the block just cut, not sealed yet, under the previous head; the next start
  failed with "the world is not at the head of its chain" and dropped the saved chain without a word).
  `_save(true)` re-snapshots a follower's world only when `cutHeight` = head height and the world's tick is
  the head's (also covers a frozen keeper before its rewind); `stop()` waits for a hand-over's last block to
  be sealed first. Tests: "save() and stop() right after a hand-over ...".
- **A saved chain that cannot be loaded is kept aside, kind `unreadable`** (fix round): `start()` sets it
  aside (`store.setAside`, so nothing prunes it; a store with no `setAside` is then not written in that
  session) and reports it in `info().setAside` (the page: "your saved chain of the World, which could not be
  loaded"). It is not offered for take-back (it cannot be loaded). Test: "a saved chain that cannot be loaded
  ...".
- **The World paused** (fix round: with the only keeper gone, spectators sat on a frozen block number and a
  frozen "next land in about 8 min" with no word). `info().quietMs` (ms since the last block) and
  `info().paused` (live, not keeper, no block for `WORLD_NODE.PAUSED_MS`, 10 s); the panel shows
  `world-paused` ("The World is paused: no player with a land has it open right now ... until one of them
  comes back") and says the next-land countdown is in the World's time and waits while paused. A follower
  with a land is told it takes over in a moment if nobody else does. Test: "a World nobody keeps is paused
  ...".
- **Forget-key leaves the World too** (fix round: after forget-key the page resumed the World by itself,
  `worldJoined` still set, so a new key was made at once and the join screen with import-key never showed).
  `onForgotten` clears `erafaber.worldJoined`; a key is made only when the player enters the World again.
  Checked by the `site` scenario's key flow.
- **Found by the frozen-tab test, fixed in `sim/world-node.js` `_frozen`** (item 7; the rule unchanged): a
  keeper whose timers were silent for `FROZEN_MS` did not step down when its open block held a command at the
  current tick (`ChainNode.setKeeper(null)` refuses to cut such a block and `_frozen` swallowed the error), and
  otherwise it would cut its never-published open block into a block of its own beside the new keeper's (a
  fork). Now it steps down without cutting: the open block is dropped and the world rewound to the head
  (`adoptBranch(head, [])`, a re-run from a checkpoint, queued before anything else of the chain runs); blocks
  already cut are still sealed and published. Its own commands in the dropped block were lost (others' are
  resent by their nodes) until `ai-in-world`, which sends them again ("The AI in the World"). Test: `test/world-node.test.js` "a frozen tab ...": a keeper with its pulse
  stopped and its messages held for 5 s (`testOnly.frozenMs` 4.5 s): on waking it is a returner, not the
  keeper, takes over nothing, re-runs the new keeper's blocks, no branch, no state hash alarm, one chain.
- **Two waits that timed out under the whole suite's load** (fix round): the frozen-tab test's "B takes over
  the silent keeper" (20 s → 60 s) and "no pin: start: ... three lands" (60 s → 120 s). Both are back at
  20 s and 60 s: the "load" was the test file's own (next entry) and one real defect (the entry after it).
- **`test/world-node.test.js` failed one or two tests at random per `npm test`** (a different one each run:
  "answers only `busy`", "save() and stop() right after a hand-over", "mixed", "no pin: start", ...). Cause:
  the file stopped the nodes of a test only in its `after` hook at the end of the file, so every node of
  every finished test kept running: measured in one process (`process.cpuUsage`, live nodes counted each
  5 s), 26 live nodes at 30 s, 63 at 120 s, 113 (48 keepers) at 270 s, the process over 100 % CPU, the
  event loop lag p99 from 21 ms to 90 ms. The late tests' messages then took seconds through their links
  (a page answered 2.5 s after it was asked, then refused `unasked` by a returner whose request had timed
  out after `REQUEST_TIMEOUT_MS`), followers fell tens of blocks behind, and `until` waits ran out. Four
  copies of the file side by side failed 11 to 13 tests each. Now each test stops what it registered (nodes,
  links, timers, relays, processes, directories) when it ends, passed or failed (`AsyncLocalStorage`: the
  `cleanup` list is the running test's); at most 14 nodes are live at once, about 25 % CPU, and four
  copies side by side pass. Nothing asserted changed.
- **Found that way, fixed in `sim/world-node.js` `_decide`** (no pin only; the young-chain rule unchanged):
  a node that joined a young World by a snapshot, whose World was then given up whole for an older one (the
  founding race of "no pin: start": A and B both found, C syncs A's World, A moves to B's), was sent pages of
  the winner that part at the genesis, below its snapshot. `_decide` could not compare them (its `_hashAt(0)`
  is unknown below its base) and refused each (`badBranch`, 141 times in 2 minutes): it stayed alone at
  height 2 of a World nobody kept, a spectator for ever. Now a branch from another block 1 met by a node
  whose base is above 0 makes it ask that land for its snapshot (`_askSnap`, as a `notKept` of another
  block 1 does), and `_onSnap`'s young-chain rule decides; an older chain still keeps its own and reports
  `deepFork`. A real player could meet it only without a pin (a dev or test site), when two tabs found at
  once and a third joined the losing one. Test: "no pin: a node that joined a young World by a snapshot
  follows ..." (two relays; without the fix it fails each time with `badBranch` 64 times).
- **Two races in the tests themselves, seen once the load was gone** (nothing asserted changed): that new
  test read `first` (set by `_useSnap` before the snapshot's later blocks run) before the `branch` event
  (emitted after them): it now waits for both. "pin: the runner founds with no pin and prints block 1" read
  the runner's stderr line as soon as its stdout `founded` event came; they are two pipes with no order
  between them: it now waits up to 5 s for the line.
- **The two slow tests** (was BACKLOG "World node test near its time limit"): `testOnly.snapPerAskerMs` (and
  `snapEveryMs`) shorten the snapshot budgets of a test's nodes; "mixed: a registered land that lies
  `notKept`..." now runs in about 38 s (was about 72 s against its 90 s wait: after its start over the
  returner asks L, which served it a snapshot when it first joined, and waits out the per-asker minute);
  it asserts what it asserted. The "answers only `busy`" test does not need it (its returner moves back by
  pages, `synced` 0, never by a snapshot): its failures were the load of the previous entry ("one chain",
  heights apart; pages that came after `REQUEST_TIMEOUT_MS` refused `unasked`), and it runs in about 27 s.
- **Checked by hand in a browser** (Playwright, scripts in the session's scratchpad): on `serve-site --relay`
  and on `npm run cloud:dev`'s Worker (wrangler local), two browser profiles: the first waits ("not
  founded", a dev site), founds, gets a land and keeps; the second joins the same World (same block 1,
  same height) and watches with "the next new land in about 9 min"; no console error. One profile: an order
  through the page (gather) raises the stock, `chain-height` shows the World's height; a reload comes back
  with the land; start over alone waits, the take-back brings the same chain back as keeper with the land;
  Chromium and Firefox (Firefox logs WebGL warnings only). A browser with an earlier solo save shows
  `solo-kept`, is not sent into the World, and downloads the save, which stays in the browser.

## Simulated time for the World node's tests (`test/lib/sim-clock.js`, `sim-net.js`, `sim-world.js`, `sim-fixtures.js`, `test/world-sim*.test.js`; tooling)

The maintainer's instruction: the World node's tests must not spend real-time waits. `test/world-node.test.js`
(about 55 tests, five minutes, failures at random) starts real nodes on real relays and waits wall-clock
time; its tests are ported, same names and assertions, onto real `WorldNode`s on a virtual clock and an
in-memory network (`test/world-sim.test.js`, `-core`, `-liars`, `-return`: 50 ports and 5 tests of the
harness and its findings, each file a few seconds). The real-time tests that had a port were then removed
(below, "Stays on real relays"); entries above that name `test/world-node.test.js` mean those tests, now
in the four files under the same names.

- **The clock** (`SimClock`): `now()` and the `timers` the node takes (`WorldNode({now, timers, random})`),
  timers in a heap on (due time, creation number): a total order. Delays follow Node's rule (whole
  milliseconds; below 1 or above 2^31-1 → 1), so the clock reads whole milliseconds like `Date.now()`: a
  fractional time once made a restarted node drop its saved `liveAt` (`Number.isSafeInteger`). Time moves
  only in `run(cond | promise, {maxMs})` and `advance(ms)`: the earliest timer fires, then the clock
  **settles**: (1) no WebCrypto call pending, (2) no `track()`ed promise pending, (3) one macrotask turn
  (`setImmediate`) passed in which neither started. Every continuation of the node's work is a microtask,
  a WebCrypto promise, a tracked promise or a virtual timer, so once settled only timers are left. Bounds
  in tests are virtual milliseconds ("within this much World time"), whatever the machine's load.
- **What an open clock replaces, process-wide** (given back by `close()`; one clock per process, so a
  file's tests run one after the other): `setTimeout/setInterval/clearTimeout/clearInterval` (the relay
  link's own timers: `relayProvider`'s spread, back-off and tick, `RelayLink`'s pacing and sweep; that
  code takes no timers option; node:test does not use the globals), `crypto.getRandomValues` (seeded: AES
  nonces, subscription ids) and `crypto.subtle`'s methods: each call settles after the previous one, in a
  macrotask of its own, so calls settle in call order whatever the thread pool finishes first. With the
  fast path (default) SHA-256, Ed25519 sign/verify/import, HKDF and AES-GCM are computed with `node:crypto`
  (same bytes: a test compares; `SIM_CRYPTO=webcrypto` turns it off).
- **Determinism**: keys from seeds, every random choice from `rng(seed)` (sfc32), the epoch fixed
  (2026-07-01). The trace (deliveries, relay events, role changes, with virtual times) has one digest per
  test on every run: 20 runs of the four files, identical outcomes and digests. `SIM_SEED=k` gives every
  test another, as deterministic, history: a sweep over k explores keeper orders, spreads and choices.
- **The network** (`SimNet`): per relay URL a real `RelayCore` (filters, sizes, rates, the open-room
  budget per source: each endpoint is its own address, so the product's `RELAY_LIMITS` are kept) behind
  in-memory sockets (20 ms one way, in order, never lost while both ends are up). The provider is
  `relayProvider` itself (a fake WebSocket class, the clock's `now`, a seeded `random`); the link is
  `RelayLink` itself (a subclass) but for one line: `_send` publishes an event with its real id and a zero
  transport signature (Schnorr costs about 3 ms per event in pure JavaScript, more than all else a test
  does); a test fails if the copy of `_send` drifts from the real one. Relays accept any signature; the
  link does not check it by default (`LINK_LIMITS.verifyTransport`: the land signature, checked, binds the
  transport key). The proof of work is real at 8 bits. Controls: `relay.down()/up()`, `relay.refuse`,
  `relay.delayMs`, `relay.dropClients()`, `net.cut(owner)/restore`, an unknown URL never connects,
  `W.stranger(name)`, `W.trackedStore(store)` for a store on disk.
- **Not exercised** (the real-relay tests and the `world` verification scenario keep it): the transport
  signature, WebSockets and the ws server, latency jitter and loss, a socket that hangs (the connect
  timeout), CPU time (computation takes no virtual time: a keeper slowed by load, timers firing late, are
  not modelled; each seed is one interleaving), a frozen tab's link (only its pulse stops, as before).
- **Constants**: the node's time constants and the relays' timing are the product's unless a test is
  about a shortened one or needs an order the product does not have (each says why); the World's rules
  keep their speed-ups (`SIM_TEST`: a term of 5 blocks, a land every second), which cost simulated blocks,
  not waiting. So the holds (150 s), the freeze (30 s), `HEARD_BLOCK_MS` (4 min), `WAIT_HELLO_MS` (30 s)
  are tested at their real values. A wait bound the old file sized for a shortened constant is written
  from the product's (a lone node with a reserve founds after `2 * FIND_WAIT_MS + FIND_JITTER_MS`: 16.5 to
  20.1 s over ten seeds, past the old 20 s bound; a land's first command after its claim is its beat).
- **Stays on real relays** (`test/world-runner.test.js`, the old file renamed, about 5 s): 'rules: ...' (it
  spawns `scripts/world-node.mjs`), 'pin: the runner founds with no pin and prints block 1; ...',
  'scripts/world-node.mjs runs a node in its own process ...'. Every other test of the old file was deleted
  once its port was compared with it assertion by assertion; where a port asserted less it was made to
  assert as much: `W.foundAndPin` checks again `info().block1`, `worldBlock1(chain.seqs)` and the saved
  store's `savedBlock1`; four waits sized from a product constant keep the old test's margin beyond it
  ('answers only `busy`': the hold + 19 s; 'finds the World by its own hellos': `2 * FIND_WAIT_MS +
  FIND_JITTER_MS` + 6.5 s; 'a probe's reserve link closes': `RESERVE_FOLLOW_MS` + 12 s; 'rosters from a
  stranger ...': `HEARD_BLOCK_MS` + 36 s; 'forged, oversized, ...': `BEAT_MS` + 9 s). All pass for
  `SIM_SEED` 1 to 12.
- **Findings** (the node was not changed with the harness; 1 is fixed since, "Lands at the fork"):
  1. `WorldNode._landsAt(f)` counted a land whose claim the keeper has run in its open, unsealed block as
     a land that existed at the fork (it removes only lands claimed in sealed blocks after f). Found by
     'no pin: a node that joined a young World by a snapshot ...' (`world-sim-core`): L joins the
     older World and claims; 130 ms later its keeper A weighs the fork at block 0 with L counted, L's
     commands in the young World give that branch the activity (1 to 0), and A gives up its older World
     (31 blocks) for a branch nobody keeps any more: no keeper on either World. Deterministic with the
     product's constants; with the old speed-ups the two Worlds meet before L claims.
  2. With the product's relay timing an outage of the own relay longer than `SILENCE_MS` makes followers
     take over (`reserveAfterMs` 5000 > `SILENCE_MS` 3000): B at +3.0 s, C at +4.0 s, the reserve at
     +5.2 s, A loses 4 blocks. 'the own relay goes down and comes back ... nobody takes over' keeps the
     old shortened timing and says so.
  3. When nobody gives a command during a split, the branch rule's activity ties and the rank decides:
     a keeper cut off within its term keeps its branch and the two lands that took over lose theirs (no
     command is lost). The scenario 'a keeper cut off from the network' now has the two lands act.
  4. In `test/world-node.test.js`, assertions inside a `_enqueue` callback cannot fail a test
     (`_enqueue` logs and swallows the error); the ports rethrow them.
  5. Two preconditions of the old tests hold only by timing (seed sweeps found them; likely sources of
     that file's random failures): 'a returner whose World's lands all joined after it left ...' needs
     the newcomers to hold none of R's blocks, but the keeper serves the snapshot of its last save (every
     `SAVE_EVERY_MS`), which can be below R's head; 'forged, oversized, ...' needs a land open when the
     forged claim arrives, else it is refused as `claim:wait` before its signature is checked. The ports
     wait for the precondition; the assertions are unchanged.
- **Hooks that would make the harness smaller**: `relayProvider({ timers })` and `RelayLink({ timers,
  signEvent })` (no global timers to replace, no copy of `_send`); `WorldNode._enqueue` returning the
  rejection to its caller.

## Lands at the fork (`sim/world-node.js` `_landsAt`; the defect simulated time found)

The branch rule weighs the activity of the lands that existed at the fork (`chooseBranch(..., {lands})`).
`_landsAt(f)` took the registry from `chain.seqs` and removed the lands whose claim is in a sealed block
after f; but a keeper applies a claim to `chain.seqs` when it runs it in its open block, before the block
is sealed, so a land that claimed a moment ago counted as a land of the fork. In 'no pin: a node that
joined a young World by a snapshot ...' (`test/world-sim-core.test.js`, deterministic with the product's
time constants) the older World's keeper ran L's claim, heard J's last block of the young World, weighed
the fork at block 0 with L counted, gave L's activity in the young World to that branch and gave up its
older World for a branch nobody kept: three spectators, no keeper.

- **Fix**: `_landsAt(f)` also drops the lands whose claim is in the keeper's open block
  (`chain.open.entries`). The registry minus every claim after f, sealed or not, is the registry at f
  for the lands' existence; no rule of `docs/plan/stage2.md` changes (the rule always meant the lands
  of the fork). Chosen over reading the state at f (`wAt`): `wAt` holds the states of the last
  `MAX_FORK_BLOCKS + 16` blocks only and has no state at the genesis for a founder, so it would need a
  fallback that is this same computation.
- **Test**: the port is no longer `todo`; the four `world-sim*` files pass for `SIM_SEED` 1 to 12.

## The verification suite in parallel (`scripts/verify/run.mjs`; tooling)

`npm run verify` ran its 15 scenarios one after another in one process (about 1000 s). Each scenario now
runs in a process of its own (`run.mjs --child NAME`, IPC for the result, a process group of its own:
a time limit kills the group, a crash or a throw fails that scenario alone), and `--jobs N` lets N heavy
scenarios run at a time with the light ones beside them, the longest first. With several jobs a
scenario's output is held and printed when it ends; the table and the summary keep the usual order
(`seconds` still adds up the scenarios' times; `wallSeconds` and `jobs` are new).

- **What cannot share the machine.** Ports: every scenario takes ports from the OS (port 0) except
  `helper`, which fills the AI helper's fixed range 47800-47809 that the pages of `site` scan: a lock
  keeps them apart. Folders: every scenario builds and serves from temporary folders of its own (the
  Worker's `wrangler dev` with its own config, state and inspector port). Browsers: each launch has its
  own profile. CPU: measured alone with the machine's busy time (`/proc/stat`), the browser scenarios
  keep about 11.5 of the 24 threads busy (browser 11.5, helper 11.0, site 11.5, relay 11.8, cloud 11.6;
  one-world 6.3 on average, 14.6 at its peak), `world` 0.2, chain 1.4, determinism 1.8.
- **Measured, every scenario free to run beside any other** (one run each): `--jobs 1` 1006 s (the
  old runner; one-world failed "B's move order ... within 5 s"); 2: 544 s, site failed "chromium: second
  tab shows single-host" (beside cloud); 3: 432 s, site (same) and world ("the liar served the fresh node
  a snapshot": the honest land answered first); 4: 351 s, site, world (same) and one-world (no RTC check
  of the World worker; "Enter the World" not clickable within 10 s). These are timing checks that a
  loaded machine fails; none was loosened.
- **The rules chosen**: heavy = browser, site, helper, relay, cloud, one-world, and world (it waits, but
  three heavy scenarios at once made its liar race fail twice; beside one it passed); `site` runs with no
  other heavy scenario (it failed beside one at every job count). Default `--jobs 2`. Measured at the
  default: 584 s and 602 s, 0 failures (the third proof run and the final run are the main
  session's). `--jobs 1` keeps the old order, one at a time.
- **What would make it faster**: the browsers' CPU. The scenarios' pages render continuously (WebGL in
  software in headless browsers); a test switch that renders only when a check looks at the scene, or a
  smaller viewport, would let more heavy scenarios share the machine. Then `site`'s 8 s single-host bound
  is the next limit (BACKLOG "Site scenario timing under load").


## The scene drawn every 5 s, and a network for each scenario (`scripts/verify/lib/calm-scene.mjs`, `own-net.mjs`, `run.mjs`; tooling, 2026-12-22)

The full suite took 787 s because only two heavy scenarios fit in the machine at a time (section above). It takes
325 to 350 s now (six runs in a row, all passed, while the machine's network dropped 3 to 14 times in each), with the
same checks and three more.

- **What a page costs** (the join screen alone, 1400 x 860, 24 threads): drawn without pause, 11.5 threads in Chromium at
  3.6 frames a second and 11.4 in Firefox at 20; never drawn, 1.9 and 0.2, its own code at 55 and 60 frames a second; drawn
  once a second, 4.7 and 0.6. Without antialiasing or in a smaller window a frame costs nearly the same.
- **The scene**: in the heavy scenarios but `browser`, the WebGL draw calls run every 5 s and before each screenshot;
  the page's code, three.js included, runs at every frame. No check reads the canvas. `browser` still draws every frame.
  `--draw-all`: every scenario does, two heavy ones at a time and `site` alone, as before.
- **Four heavy scenarios at a time** instead of two, `site` beside others, and at most two of the chain scenarios and
  `determinism` beside heavy ones (together they took about 8 threads in the first minute, when eight pages load).
  Since 2026-12-24 at most two also when no heavy one runs: five of the chain ones at once failed their own time bounds.
- **A network for each scenario.** Three of four runs in a row failed, in other places each time: pages half loaded,
  "failed to fetch", `net::ERR_NETWORK_CHANGED`. The maintainer's machine was losing its network (WSL's log, several times
  a minute at the time of each failure), and Chromium then fails every request waiting for a connection, to 127.0.0.1
  too. Reproduced: an address added to the machine while a page loads 24 scripts leaves 6 of them; with the browser in a
  network of its own all 24 arrive. Two scenarios picking the same free port
  (one `cloud` failure) ends with it too, and so does the lock on the AI helper's ports. That network has a card with an
  address of a local network that leads nowhere: without one `helper` skipped, in silence, its check that the AI helper is
  not reached from the local network. Earlier runs that "failed under load" may have been this: not known.
- **Not explained**: with the scene drawn once a second, before the networks were apart, two runs of four failed at the same
  step of `one-world` (a page that did not answer for 10 s), with no network error recorded.
- **A fault of the game it uncovered**: the join screen erased a name typed before the scripts had run (`client/hud.js`
  showLogin set the field without looking), so a player on a slow connection lost it. It is kept now, and `browser` holds
  `main.js` back until the name is typed.

## The verification suite by what changed (`scripts/verify/run.mjs --changed`, `lib/changed.mjs`; tooling, 2026-12-21)

The maintainer's decision: the gate before a commit is `npm run test:all && npm run verify -- --changed`; the full
`npm run verify` runs before publishing, and before a commit of anything but `blockchain/` and documents.

- **Why**: measured on 2026-12-21, the full suite takes 775 s and the chain scenarios with `determinism` 108 s. The
  17 commits of `blockchain/` changed nothing the game loads, and the full suite ran 14 times for them (about 3 hours);
  outside the chain scenarios it failed twice (`one-world`, `site`), and neither led to a change of the game.
- **The list is of what may be left out**, never of what must run: an unknown file, a new folder, a clean tree or a git
  error runs everything. `client/*.md` and `sim/*.md` are not documents here: the site build copies them.
- **The guard**: `test/verify-changed.test.js`, in `npm test`, fails when a file of the game or of its scenarios names
  `blockchain/`, a file of its scenarios or a document to read.
- **`lib/chain-scenarios.json`**: the chain scenarios' names, time limits and expected seconds left `run.mjs`, because
  nearly every chain delivery tuned one of them, and a change of `run.mjs` runs everything. The file is checked when
  read: it can name only `chain-*` scenarios.
- **Compared with the last commit only**: a commit made without its gate is not seen by the next one.
- **Measured**: a copy of the repository with `blockchain/src/box.js` and `NOTES.md` edited: 111 s, 6 scenarios. Of the
  17 commits of `blockchain/`, 13 would have run only these; the other 4 also changed `package.json`, which runs
  everything. `scripts/agent-times.mjs` is on the list (the maintainer's decision): it prints a report, nothing starts it.


## The measurements, faster (`blockchain/test/engines.mjs`, `job-pool.mjs`, `blockchain/game/measure*.mjs`, `chain-box`; tooling, 2026-12-22)

Agents waited 84 minutes for `engines.mjs` and 53 for `measure.mjs` in the deliveries so far, and since the regions the
full `measure.mjs` no longer ended within 10 minutes.

- **The waste**: `measure-core.js` read every unit of the World again for each of the 24 lands at every block: 72 % of a
  case's time (a block on a node of the chain: 325 s for 60 of them, now 19 s). It is read once a block; a land's order
  changes its own units only. Fuel, endings, writes, states and orders of all 35 cases are what they were.
- **The rule**: what is the same under any load (fuel, endings, digests, heads) runs on threads (`job-pool.mjs`, 8 at the
  most); what is timed runs alone. Tried and dropped: Node's and Chromium's cases timed at the same time (medians 4 to
  5 % higher, the 99th percentile 10 %, up to 60 %); and `test:chain`, `test:real` and the scenarios all at once before a
  commit (about 120 s instead of 190, but in one of three runs the price test's worst was 9.8 times the ordinary, the factor being 10).
- **`measure.mjs`**: the full run 7 min 41 s (Node's part alone took 31 min 48 s before); `--fuel` (new) 2 min 15 s.
- **A wrong table corrected**: "the share an N-ticks case needs" started its search at the fuel of a whole block. Since the
  regions a share is one region's for one tick, so it would have said 6,750,000 for 24 lands of 3 working. It says 400,000 now (lands
  of 10: 630,000; one land of 10: 410,000), as `measure-regions.mjs`. No document quoted the wrong values: that full run was never made.
- **`MEASURE.md` has the tables of the full run now** (Node and Chromium, by region); those of before the regions, with
  Firefox, are in its history (commit c346372). Since the regions 24 lands of 30 working stop after their first tick: every
  region joins one group, which needs more than `num.region.cap` (known, BACKLOG; beyond today's 12 units a land).
- **`engines.mjs`**: with every flag 186 s before, 100 s now; without flags 65 s. The price test runs in Node and
  Chromium at the same time (one core each): the same worst case in each, 6.4 to 6.8 times the ordinary in Node.
- **`chain-box`**: Node's side of parts 7, 10 and 11 on a thread beside the others (`lib/chain-box-node.mjs`): 112 s
  before, 84 s now, the same 381 checks. The prices come last in it: first, beside the suite's start, the worst path
  price was 5.5 times the ordinary instead of 3 to 4.
- **False alarms in `test:real`**: three tests sent "invalid" work with a fixed or random nonce, which is valid by chance
  for some random keys: about 1 run in 20 (the junk test), 1 in 256 (the new-key ceiling), 1 in 4,096 (`cloud.test.js`,
  seen on 2026-12-22). The nonce is now drawn or chosen until it carries no work; what is checked did not change.

## Tests split: pure and real (`npm test`, `npm run test:real`, `test/real/`; tooling)

The maintainer's decision: the slow relay tests are split into the pure rules, in memory on simulated
time, and the part that needs the real thing, which runs only when the relay (or the Worker, or the
helper) is touched and before every commit. `npm test` is `node --test "test/*.test.js"` (the top level
only); `npm run test:real` is `node --test "test/real/*.test.js"`; `npm run test:all` both. The gate
before a commit: `npm test && npm run test:real && npm run verify` (CONTRIBUTING.md "Which tests to run";
each file of `test/real/` says at its top which sources it covers).

- **Before**: `npm test` 377 tests in 52 s; its total was set by `test/cloud.test.js` (49 to 51 s alone),
  then `relay.test.js` (34 to 37 s), `helper.test.js` (27 s, 1.5 s of CPU: it waited on the page's
  rescan timers), `world-store.test.js` (14 s, one test of WorldNodes on a dev relay). **After**: `npm test`
  306 tests in 10 s (5 runs: 9.9 to 10.2 s, identical results; `chain.test.js`, 11 s alone, is now the
  longest file); `npm run test:real` 71 tests in 26 s (3 runs: 26.1 to 26.5 s, identical). The union is
  the same 377 tests under the same names (compared name by name).
- **Moved to memory** (same names, assertions compared one by one; bounds in virtual ms):
  - `test/relay.test.js` (15 tests, 2.8 s): the 4 tests that used a lying relay over a ws server
    (forged signatures and the other drops, too fast, valid-looking events without work, work for the
    wrong room/world/key/window) on `SimLiar` (`test/lib/sim-liar.js`: a provider that hands every
    subscribed link what it is given), the broadcast provider, and 'open room: a newcomer that joins
    AFTER a burst ...' on a `SimNet` relay (RelayCore in memory) with raw RelayCore connections as the
    anonymous publishers. The last one was the cloud file's one exclusion (`NOT_SHARED`): on real relays
    its claim reached the keeper's link 45 to 50 ms after the burst emptied the strangers' cap (one token
    per 50 ms) and was dropped when early; in memory it is the same history every run (the claim through
    140 virtual ms after the burst), and `NOT_SHARED` is empty. Links that do not check the transport
    signature (`LINK_LIMITS.verifyTransport` false) get events with a zero one (`craft({transportSig:
    false})`, as `sim-net.js`): Schnorr costs about 3 ms an event; the test that checks it keeps it.
  - `test/helper.test.js` (10 tests, 0.35 s): the page's side against fake helpers or none ('the page
    refuses ...', 'MAX_MSGS_PER_S', 'one guess per run', 'a fake helper that reconnects' (was 12.4 s),
    'the page with no helper' (was 6 s)) on in-memory sockets (`test/lib/mem-ws.js` `MemPorts`, AiLink's
    own `makeSocket`) and a virtual clock; 'tools/list' and 'before pairing' on a TabLink that never
    listens (they need no socket); the protocol module and CPace as before.
  - `test/world-store.test.js` (5 tests, 0.2 s): the node test on `simWorld` (`W.node` now passes
    `founding`), the product's time constants; each wait bounded by a lone node's look-around keeps the
    old test's margin beyond `2 * FIND_WAIT_MS + FIND_JITTER_MS` (the old one had `findWaitMs` 1000).
  - `test/cloud-config.test.js` (2 tests): the client address (`sourceOf`, `prefixOf`, `clientAddress`)
    and the CLOUD memory budget, which need no Worker.
- **Stays real** (`test/real/`, each file's tests one after the other, the files side by side):
  `relay.test.js` (16 tests, 22 s alone: every test that starts a dev relay, so every body also runs
  against the Worker), `cloud-shared.test.js` (17: those 16 bodies in child runs against the Worker, and
  the check that finds them; 26 s), `cloud.test.js` (15: the Worker's own: configuration, headers, the
  endpoint, per-source budgets keyed by CF-Connecting-IP, bounds, limits that outlive quiet time (a 12 s
  wait the Durable Object's memory needs), non-readers, reclaiming, throughput; 26 s), `helper.test.js`
  (23: TabLink's ws server, Origin and Host checks, close codes, frame limits, pairing a real page, the
  stdio processes; 6 s). The cloud tests were one file with one Worker (51 s); they are now two files,
  each with a Worker of its own (`test/lib/cloud-dev.js`), in parallel.
- **How the shared relay tests reach the Worker**: `test/real/relay.test.js` picks its relay itself:
  `ERAFABER_RELAY_TEST=cloud` (with `ERAFABER_CLOUD_URL`) imports `cloud/test/relay-fixture.mjs`, else
  `scripts/dev-relay.mjs`; its `relay()` asserts which one answered (the Worker's test relays are
  `/__test/relay/...`), so a run against the cloud cannot fall back to the dev relay unnoticed. The loader
  hook `cloud/test/use-cloud-relay.mjs` matched the importer's path `/test/relay.test.js` and would not
  have matched `test/real/relay.test.js` (silently testing the dev relay twice); it is no longer used.
- **Not exercised by `npm test`** (only `test/real/` and `npm run verify`): WebSockets and the ws server
  (frame size limits, close codes as ws sends them, back-pressure, a socket that never reads), the dev
  relay's and the Worker's own code paths (Durable Object, workerd, the forwarded address, connection
  bounds), the Origin and Host checks of the helper, the stdio helper, spawned processes, real latency
  and CPU load (computation takes no virtual time). `MemPorts` delivers what one side writes before the
  other reads in one go (as loopback delivers a burst in one read: the page sees frame 2 before the work
  frame 1 started has finished); with one frame per timer, two of the page's limits ('one prove at a
  time', the frame rate) were never reached.
- **Findings** (no product code was changed):
  1. The page's frame-rate window (`client/ai-link.js` `onmessage`) reads `Date.now()`, not the `now` it
     is given: on a virtual clock its window is wall time (the in-memory tests stay far under 50 frames
     a second per socket except where they flood). Hook: `this.now()`.
  2. A keeper stopped at the very moment it cut a block makes no final block (`_sealOpen` cuts only when
     the world ran a tick since), and the store's head stays its last snapshot (up to `SAVE_EVERY_MS`
     old; the blocks after it are saved). The real-time store test passed only because its polling let a
     tick run before `stop()`; the port waits for one tick (the assertion 'the head is the stopped node's'
     unchanged). Whether `stop()` should always save the head is the World node's owner's question
     (BACKLOG).
  3. 'the page with no helper' moved the page's clock past `SEARCH_MS` as soon as the first port's 4429
     was seen; in real time its 10 ms polling let the second port's 4429, due the same millisecond, come
     first. The port waits until that scan is over (`page.socks.size === 0`); assertions unchanged.
- **Hooks that would move more** (product code, not added): an injectable clock and timers in
  `cloud/worker.js` (the reclaim and quiet-time tests, about 15 s, could run on RelayCore in memory but
  for workerd's own behaviour, which is what they test); `TabLink({ sweepMs, server })` (its 1 s sweep
  interval costs 'an unpaired connection ...' 2 s; an injectable server would let most helper tests run
  in memory, about 4 s); running `cloud-shared.test.js`'s 16 child runs in one child (about 2.5 s of
  start-ups; no product change, not done: a failing test's output is then harder to show apart).

## The AI in the World (`sim/world-node.js` `call`, `client/world-host.js` `WorldLedger`, `client/ai-link.js`; delivery `ai-in-world`)

The contract is `docs/plan/stage2.md` "The World's node" ("Calls and their answers") and "The World on the
site" ("The player's AI"). Before this delivery a follower's tool call answered `{sent: true}`.

- **Results are derived by re-running, not recorded in the chain.** `ChainNode.onApplied(entry, {ok,
  result | error})` (`sim/chain.js`) is called for every land command entry the node applies as keeper
  (`_applyRecorded`) or re-runs (`runBlock`, and `adoptBranch({onApplied})` for a branch's blocks). It only
  reads; nothing is added to the chain, so every format, hash and the determinism suite are unchanged. Every
  node computes the same result for the same entry (same code, same state, same tick: that is what the state
  hash checks), so the follower's own re-run gives the keeper's answer. Recording results would have put
  bytes in every block for one tab's benefit and proved nothing a re-run does not (a keeper can write any
  result; a re-run cannot be lied to). `WorldNode` keeps what its OWN calls gave (a copy, as it was when
  applied: the Node host serializes at once too) until a block of its chain holds the entry.
- **The answer is the first block of this tab's chain that holds the command**, matched by the land's
  sequence number AND the command's signature (an Ed25519 signature is unique to the command text), keeper
  or follower alike; a keeper also waits for its block to be sealed (at most a second: the answer then means
  what a follower's means). Answered once: a later move to another branch that re-applies the command (it is
  resent, below) gives no second answer, even if the result differs there (rare: BACKLOG).
- **Commands lost on the way are sent again.** A keeper change already resent `out`. New: a move to another
  branch (`_decide`) used to drop `out` and the own commands of the discarded blocks; now every own command
  of the discarded blocks (sealed, cut and unsealed, the open block) and of `out` whose number the winning
  branch does not hold goes back to `out` and is resent, claims excepted (the node claims again by itself);
  `ChainNode.issued` is set past every one of them (resent or not: an expired one too), so no new command
  reuses the number of an own command the move discarded (claims excepted: the node claims again, and no
  call waits for a claim); the next sign would otherwise start from the winning branch's numbers: two
  commands under one number, and a waiting call answered with another command's result. Commands made while
  the move is awaited count too (pre-publish-fixes, below). The frozen keeper's dropped open block (NOTES "One World on the site") does the
  same (was BACKLOG). `counts.resentCommands`, `lastBranch.resentOwnCommands` (the panel: "N orders were sent
  again").
- **Not applied, said so.** A block that holds another signature under the call's number, a later command
  of the land in a block while the call waits (it can never be applied: sequence numbers only grow), and an
  `out` entry that expired (60 s of world time) answer "not applied, send it again if needed"
  (`code` `lost`, `skipped`, `expired`).
- **Bounds.** `WORLD_NODE.ANSWER_MS` 20 s: "No block of the World held this call within 20 s ... It may still
  be applied within the next minute: check (get_land) before sending it again" (`code` `timeout`). Below the
  page's `HOST_TIMEOUT_MS` (30 s, whose text now says the same) and the helper's 60 s, so the AI gets the
  node's words. A chain object replaced (start over, a snapshot followed, a take-back) or `stop()` answers
  what waits ("whether it was applied is not known", `changed`, `stopped`): such a chain cannot answer it.
  At most `MAX_CALLS` (2000) waiting.
- **Refused at once, with what to do** (`callRefusal(info)`, shared by the node and the page): looking (10 s),
  syncing (10 s), waiting ("the World is asleep ... tell the player"), stopped, catching up (held, 10 s:
  read-only calls too, because what the tab shows is old), no land (why: full, the next land in N min, a claim
  on its way). Each error has `code` and `retryMs`. The page uses it while it has no game connection
  (`AiLink({unavailable})`, `want` `none`) and a watcher's connection answers every tool call with it
  (`watchAnswer`); a node refuses `call()` with it.
- **Read-only tools send no command in the World.** GameHost (not this delivery's) awaits a `touch` before a
  read-only tool; `WorldLedger` answers it at once (or with the refusal). The land's `beat` every 10 s keeps
  it present; a touch per read would have used the land's per-block budget and the link for nothing.
- **The AI's share of the land's budget** (`WORLD_NODE.AI_SHARE`, kind `tool`: only the AI sends tool calls):
  8 calls at once and 4 a second, 256 KiB of arguments at once and 128 KiB a second; beyond, "Rate limit: ...
  wait 0.3 s, then send it again" (`code` `rate`, `retryMs`), nothing signed. The wait is rounded up to a
  tenth of a second, at least 0.1 s, and `retryMs` is the same value: the refill of one call can be 1 ms
  away, and "wait 0.0 s" made an obedient AI retry at once and be refused again. Why these: the relay link sends
  at most 25 events and 640 KiB a second per tab (`LINK_LIMITS`), a command is one event per 16 KiB piece
  (`RELAY_PROTO.PIECE_BYTES`), receivers take 40 events and 1 MiB a second per sender; the share keeps the AI
  at about half of the sending pace at most, and far under the chain's per-land budget (300 entries, 4 MiB a
  block). The player's own orders are never counted in it (a share, not a queue: simpler, and the link sends
  in order, so an order waits at most behind one burst of the AI's: 256 KiB, about 0.4 s). GameHost's own
  bucket (20, then 10 a second, for every tool call) still applies first; its message now says the wait too
  (pre-publish-fixes, below).
- **The page's orders** (`cmd`) go through `call()` too: on a follower their errors now come back (a second
  later) as they did at once on a keeper; a late one times out quietly (`quiet`: no toast).
- **Sizes of the largest call** (`test/world-ai.test.js`, 200 parts of the longest names and 17-digit
  numbers, measured): tool message 41 747 characters (GameHost's limit 131 072), arguments 41 687, signed
  command 41 921 (`MAX_COMMAND_CHARS` 163 840), its `cmd` message 42 052 (the node's limit 164 864; about 3
  pieces of 16 KiB on the relay link), its block 42 415 (`MAX_BLOCK_CHARS` 8 MiB, a land's share 4 MiB a
  block). Every call the schemas allow fits; a larger one (only a future schema) is refused before anything is
  signed: "too large for one command of the World (N characters; at most 163 328)" (`code` `tooBig`).
- **The link survives what the World does to the page.** When the GameHost is made again (4001, `Net`
  reconnects) `Net.status(false)` fails the calls in flight (`hostDown`: "... being made again ... may still
  be applied: check (get_land) in a few seconds"); when the page switches between playing, watching and
  nothing, `net.connect`/`disconnect` close the old transport without a word, so `follow()` calls `hostDown`
  itself; a join the World refuses (`Net.closed` 1008) no longer ends the link on the World page
  (`gameStopped` stays for the Node host). The AI stays paired throughout.
- **Shown only with a land.** `body.ai-off` hides "Connect my AI" (and closes its panel) unless the page plays
  a land; `world-ai` in the World panel says why it is not available yet and, with an AI linked, that it
  stays linked and its calls are told why.
- **Tool descriptions.** `INSTRUCTIONS` ends with a "THE WORLD" paragraph (answers about a second later,
  other lands cannot be edited, the World pauses, errors say when to try again); `place_parts` and
  `get_world` have one sentence each. The Node host shows the same text (one `TOOLS` list): it is worded
  "In the World".
- **Also:** the page's frame-rate window of a helper socket reads the AiLink's `now`, not `Date.now()` (was
  BACKLOG: on a virtual clock the window was wall time).
- **Tests** (`test/world-ai.test.js`, simulated time; GameHost + WorldLedger on real nodes): keeper and
  follower answers equal the Node host's (`callTool` on a copy of the World) for five calls, within about a
  second, read-only at once with no command; the 200-part call (sizes above) and a too-large one; a call in
  flight when the keeper goes silent answered once by the next keeper; a move to another branch (a call in
  flight resent and answered once from the winning branch; a call answered on the losing branch resent,
  applied once, not answered again); a frozen keeper's dropped call; the timeout; no land, watcher, no World
  here and catching up refused at once; the AI's share (burst, wait time, the player's orders not limited,
  by size); the AI link through a GameHost made again (paired throughout, in flight and meanwhile retryable,
  then working); a start over answering what waited. Without `_resendOwn` the branch and frozen tests fail.

## Before the World is published (delivery `pre-publish-fixes`)

The BACKLOG items that would hurt real players, fixed at their root, each with a test (simulated time where
time matters). Contract: `docs/plan/stage2.md` ("GameHost", "Tools", "The chain", "Calls and their answers",
"The World on the site").

- **A call made while the node moves to another branch** (`sim/world-node.js` `_decide`). The page's calls go
  on while `adoptBranch` is awaited. Now the node collects, after the await, the own commands that entered
  `out` meanwhile (a follower's, signed and on their way) and, through `chain.onApplied` while `this.moving`
  is set, the ones a keeper applied in the open block the switch discards; they join the discarded blocks'
  own commands (deduplicated by number) and are resent; `_resendOwn` sets `issued` past every own non-claim
  command it was given, resent or not. Refusing `call()` while a move runs was the other option; it would
  still lose a command signed just before the move began, and give the AI an error it did not need. Test:
  `test/world-ai.test.js` "a call made while the node moves ..." (a follower's call cut off from the relays
  during the move, a keeper's applied in the discarded open block; each applied once under its own number,
  answered once, the next command numbered after it). Without the fix the follower's call is answered "lost"
  (its number was taken by the next command).
- **An answer only for the call's own signed command** (`sim/chain.js` `onSigned`, `sim/world-node.js`
  `_applied`, `_answerBlock`). `ChainNode.onSigned({c, s})` is called once the node's own command is signed,
  before it is emitted as 'outgoing' or applied (read only; no rule of the chain changes). The waiting call
  learns its signature there, keeper and follower alike (before, only a follower's `_outgoing` set it, so a
  keeper's call never had one). A block entry under the call's number is its answer only with that very
  signature; any other, or one held while the call's own command is not signed yet, answers "lost" (the
  real command, sent later, is refused as a replay). Test: "a call is answered only from a block entry with
  its own signature".
- **A held tab's tool calls** (`client/world-host.js` `receiveFromPage`, `sim/host.js` `clock`). Two causes,
  both fixed: (1) the worker answers a tool call itself, at once, while `node.callProblem('touch')` refuses
  every call (held while catching up, no World, no land), before the GameHost sees it; (2) GameHost's rate
  windows (per-connection message window, chat pace, tool bucket, join window) take an optional `clock` in
  seconds; the worker gives `performance.now() / 1000`. The join timeout stays on game time (it is about
  the world, and `advance` runs only when the world moved). Rate windows decide only what a connection may
  send, nothing that a later tick depends on: determinism is unaffected. Test: "a held tab answers each of
  its AI's tool calls at once ... (40 s of polling twice a second)": 80 calls each answered at the virtual
  millisecond it was made, 40 orders each reaching the node and answered "catching up", the world's time
  unchanged; and `test/host.test.js` (150 messages over three seconds of the clock with the world still).
- **Every rate refusal says how long to wait** (`sim/host.js` `retryWait`: rounded up to a tenth of a
  second, at least 0.1 s, as the World's share already did). GameHost's tool bucket and the helper's own
  bucket compute it from their tokens (`(1 - tokens) / perSecond`); the helper's and the page's calls in
  flight (8) say "try again in about a second (wait 1.0 s)"; the World's calls waiting (`MAX_CALLS`) "wait
  2.0 s". Not changed: the Node host's HTTP endpoint (`server/mcp.js`; this delivery owns only its text
  marking there), whose 429 already carries `Retry-After`. Tests: `test/host.test.js`, `test/helper.test.js`.
- **A valid 200-part call through a block** (`test/world-ai.test.js`). 200 floor tiles (0.1 tall, so not
  solid: nodes and stations are not in the way) of one wood each, through a follower: 200 ids, the Node
  host's answer, 200 parts on keeper and follower, no alarm. Every part costs at least one unit and a land
  starts with 10 wood, so the test raises `START.STOCK.wood` for itself (restored after): the rules module is
  shared by every node of the process, so the cost is paid from what the chain's claim gave the land on every
  node alike. Its command is 28 101 characters.
- **Parallel AI calls answered 3 to 4 blocks apart: a defect, fixed** (`sim/world-node.js` `_admit`,
  `_release`, `_nextFor`). Established in simulated time: eight `set_land_info` calls sent at once by a
  follower reached the keeper in order within 0.2 s; the first was applied in the next block, the seven
  others two blocks later (1.08 s, then 3.13 s). The keeper's gap rule ("a land's command whose number skips
  one waits up to `GAP_WAIT_MS`, 2.5 s, for the missing one") counted only what the chain had APPLIED: the
  second command came while the first was having its signature checked (`receiveCommand` is async) or waited
  in the chain's inbox for the next tick, so it looked like a gap; and the land's queue was dropped once
  empty, forgetting what it had handed on. Now the next number is after what the chain applied, what waits in
  its inbox and what is being checked (`verifying`, per land), and a finished check releases what waited
  behind it. Not the per-block budget (300 entries, 4 MiB a land) and not machine load. After: all eight
  answered together, from one block (0.5 to 1.1 s). Test: "eight changing calls sent at once from a follower
  are answered together". The tool instructions now say that calls sent together are answered together and
  that fewer, larger calls are better.
- **Text written by other players reaches the AI as marked data** (`sim/tools.js` `playerText`,
  `UNTRUSTED_WARNING`; `helper/mcp.js`). Each such string in a tool result is `{untrusted_text: "..."}`: C0
  and C1 controls, DEL, soft hyphen, zero-width, bidirectional and other invisible formatting characters
  (U+061C, U+180E, U+200B-U+200F, U+2028-U+202E, U+2060-U+206F, U+FEFF, U+FFF9-U+FFFB) replaced by spaces,
  then cut to a bound; `null` (a free land's owner, an offer to nobody) stays `null`. The bounds are what the
  World sets on input (a save, or a tab that lies, could carry more), and hold whatever the input was:

  | Field | Where | Bound |
  |---|---|---|
  | player name: `lands[].owner`, `foreign_units_near_you[].owner` | `get_world` | 20 (`TEXT_MAX.player`, world.js `NAME_MAX`) |
  | land name: `lands[].name` | `get_world` | 40 (`TEXT_MAX.land`, `set_land_info`) |
  | offer: `sellerName`, `to` | `get_world` `offers`, `market_list`, `market_offer`, `market_accept`, `market_cancel` | 20 each |
  | offer: `give.blueprints[].name` | the same | 40 (`MARKET.NAME_MAX`) |
  | blueprint: `name`, `author` | `get_land` `blueprints`, `list_blueprints`, `save_blueprint` | 40, 20 |

  Not marked, and why: the player's own land's name, description and sign texts in `get_land` and
  `set_land_info` (the player's or its AI's own words); unit names (the game picks them from fixed lists);
  notices and chat (never in a tool result: WebSocket only); errors (they echo the AI's own arguments). The
  WebSocket messages the page draws are unchanged. The warning is the first paragraph of `INSTRUCTIONS`, which
  both MCP servers use (the helper adds a line pointing to it), and the descriptions of `get_world`,
  `get_land`, `list_blueprints` and `market_list` say it. Results from a World another player's tab serves
  could be wholly forged: in the World every tab computes its own results from its own copy of the chain, so
  a result is never another tab's text. Tests: `test/tools.test.js` (a name with controls, bidi and 200
  characters), `test/helper.test.js` and `test/e2e.test.js` (both servers' instructions start with it).
- **What the AI does, on the World page** (`client/ai-link.js` `lastCall`, `onCall`; `client/hud.js`
  `renderAiActivity`; `client/index.html`). Next to "AI linked" in the toolbar: `ai-activity` ("AI:
  place_parts · 4 s ago", "AI: no call yet"; `data-tool` the last tool's name), redrawn on each call and every
  second; and `ai-quick-unlink`, Unlink in one click (the same `unlink()` as the panel's). Both only while
  linked and while the tab plays a land (`body.ai-off` hides them with the button).
- **A follower's units move smoothly** (`client/units.js`). A follower's page gets one state frame a block
  (its world moves by a block of ten ticks a second). The layer measures how far apart frames come (rising at
  once, falling slowly); frames about a block apart (more than 400 ms on average) are drawn that much later
  (the gap plus 150 ms, at most 1.4 s), so each unit walks in a straight line from its place at one block to
  its place at the next during the second between; the keeper's tab, with a frame a tick, keeps 150 ms. The
  drawn time never goes back (a growing delay pauses the view) and catches up at most twice as fast (a
  shrinking one), and the "jump, not a walk" distance scales with the gap (a dog runs 5 a second). Chosen over
  sending the block's ticks as frames from the worker as it re-runs them: those frames would also have to be
  spread over the next second, the same delay with more messages. The state at each block is exactly the
  chain's: only the drawing between blocks is interpolated, in the page.
- **Plain words on the World page** (`client/world-panel.js`, `sim/world-node.js` `TEST_PHASE_FACTS`,
  `client/world-host.js` results). "Has the World" (a copy of it in the browser, and a land) is said once,
  where the World is asleep; the tab whose turn it is "runs the World" (turns of 60 s); "chain", "block",
  "branch", "snapshot" and "keeper" are left to Diagnostics (block 1 stays under "About the World", as the
  World's fingerprint). While `behind` is shown the phase line says "catching up" whatever the role (a
  stalled keeper's role was stale); a follower that heard nothing for 2.5 s says "resuming: no tab runs the
  World right now; yours takes over in a few seconds if nobody else does" (a returning tab alone said "your
  tab follows the keeper" for 6 to 10 s); the start-over dialog says what is lost in game terms ("the orders
  you gave since this tab was last in step with them"); a held tab says "Orders are not sent while it catches
  up: give them again afterwards". "How to play" (it speaks to a land owner) is not shown while the player
  only watches; it is shown the first time the page plays a land. Every `data-testid` and `data-*` attribute
  is kept.
- **Housekeeping.** `cloud/test/use-cloud-relay.mjs` deleted (nothing loaded it since `test/real/`);
  `cloud/README.md` warns that the first `wrangler deploy` asks to register the account's `workers.dev`
  subdomain (public, in every address) and lists where to put the printed address afterwards. The docs it
  named already point at `test/real/`; `cloud/test/relay-fixture.mjs`'s header still names the old files
  (not this delivery's file).

### Published (delivery `deploy`, 2026-12-15)

- **Address.** `https://erafaber.gmvale.workers.dev` (one Worker `erafaber`: the site and the relay at
  `/relay`). It replaced the placeholder `erafaber.pages.dev` in `helper/link.js` `DEFAULT_ORIGINS`.
- **Order of the founding.** (1) First `deploy` with `SITE.worldBlock1: null` and `worldFounding: false`:
  the page only says the World is not founded, so nobody can found one. (2) `scripts/world-node.mjs
  --relay wss://erafaber.gmvale.workers.dev/relay` (no `--test-*` flag, a throwaway key) found nobody
  and wrote block 1 = `1bb4a218dca5c0c46792c0a946ddbbe0ec13a76194823286cbee2bd9ea27e89c`. (3) That
  hash went into `client/site-config.js`, the site was rebuilt and published again. The founding node
  keeps running until a player's tab holds the World; its land (land 1) belongs to the throwaway key.
- **A dev or test site never carries the pin.** `build-site --dev-founding` and `serve-site --relay`
  write `worldBlock1: null` whatever the source says: with the published World's pin in the source,
  they would otherwise wait for the real World and never let a tab found a local one. The scenarios'
  copies with a test seed clear the pin the same way before they found their own World.
- **Checked after publishing** (`cloud/README.md`, checks 1 to 4): the headers and CSP, `/_headers`
  404, the NIP-11 document, `measure-relays` (40/40 commands, 10/10 blocks, none refused, median
  about 0.25 s).
- **Checks 5 to 7, 2026-12-15, from the maintainer's machine while his tab held the World.**
  (5) Headless Chromium 153 and Firefox 155 on the published address: HTTP 200, no CSP error, no page
  error, no failed request; only WebGL performance warnings. The page stops at the name screen and
  opens no WebSocket before "Enter the World", so "one WebSocket to our relay, none to the reserve
  relays" is not checked yet (entering takes a land of the real World). (6) With the address's 40
  places taken (39 sockets and the tab's), one more with a forged `X-Real-IP`, `X-Forwarded-For`,
  `CF-Connecting-IPv6` or `True-Client-IP` got 429 each; with a forged `CF-Connecting-IP` Cloudflare
  itself answered 403. (7) A raw TLS socket that subscribed and stopped reading, 720 events of 30 KB
  (20.9 MiB) published to its room in 65 s from another connection: all accepted, the reader got all
  720; the non-reader's place stayed taken (the 41st socket of the address got 429); once it read
  again it received 7.98 MiB and then close 1008 "not reading"; Cloudflare had not ended its TCP
  connection 20 s after the close frame; after the client ended it, a new socket opened. The Durable
  Object's memory in Metrics was not looked at. Check 8 (the dashboard) is the maintainer's.
- **Second version over the live World (2026-12-15, delivery `live-cleanup`, commit `fa390ba`).**
  Version `463b3ca1-e60e-488c-a871-02098101051b`, published while one tab held the World; no rule,
  state or format changed. Checks 1 to 4 repeated after it: headers and CSP, `/_headers` 404, the
  NIP-11 document, `measure-relays` 40/40 commands and 10/10 blocks, none refused, median about 0.2 s;
  the served `site-config.js` carries the same block 1 and `worldFounding: false`.

## What a real player reads (delivery `live-cleanup`, 2026-12-15)

BACKLOG items of the pre-publish-fixes verification and of playing the published World, fixed at their cause
with no change of rules: the simulation, the saved state, the state digest, the block and command formats,
the relay wire format and every message between World nodes are as before (a tab with this code keeps the
same World beside a tab with the published one). Tests: `test/world-node-cleanup.test.js` (simulated time),
`test/world-ai.test.js` (the pairing scan, the AI indicator), `test/tools.test.js` (get_land).

- **Plain words.** No "block" or "branch" left in what a new player meets: the founding toast ("You founded
  the World: it runs in this tab now"; the block 1 hash stays under "About the World"), the founding result
  ("the World is founded in this tab, which runs it now"), the minimap ("World time N s": the chain's height
  is seconds of the World's time, a block a second; the first number is still the height the scenarios
  read), the notice of a move ("Two versions of the World met. Your tab took the other one and lost the last
  N seconds of play on this side"), the state alarm's "(block N)" ("at N s of World time"). The join
  screen's two hard facts are plain (`TEST_PHASE_FACTS`: "can hold back or reorder your orders, and can
  influence whose turn comes later and which free plot a new land gets"; "public relay servers run by other
  people can see your internet address"); their exact technical wording is `TEST_PHASE_DETAILS`, shown only
  under About the World (`world-facts-details`). `info().testPhase` and both `world-facts` lists stay equal to
  `TEST_PHASE_FACTS` (the one-world scenario compares them).
- **The founding result is news for a moment** (`client/world-panel.js` `FOUND_NOTICE_MS`, 8 s): a successful
  founding's `world-found-result` hides itself; a failed one stays, and so do the start-over and take-back
  results (they say what the player's choice changed). A timer rather than "until the next block": the next
  block comes within a second, before the player has read it.
- **A returning tab never says who runs the World before it knows** (`sim/world-node.js` `blockSinceStart`,
  `info().blockSinceStart`). False from `start()` (and from a freeze, which comes back like a start) until
  the node runs or hears a block (`_onChainBlock` outside a restore, a snapshot installed, a move to another
  branch). The panel says "In the World · getting back in step with the World…" for a follower without one,
  then the follower line once a block came, or the keeper line once it took over; the 2.5 s "resuming" rule
  stays for a follower whose keeper went silent after blocks came. Measured in Chromium on a local site: a
  tab reloaded alone said "getting back in step" from the first draw until it took over (5.8 s), never
  "another player's tab runs it".
- **The branch notice counts over one set** (`sim/world-node.js` `_decide`, `branchNotice`). Before, "undone"
  counted the own commands of the discarded sealed blocks and "sent again" what `_resendOwn` resent from
  those blocks, the unsealed and open ones, `out` and the commands made during the move: a keeper that
  stalled and returned read "(11 of your orders). 12 orders were sent again". Now both come from one set,
  the own commands the move discarded that the winning branch does not hold (claims excepted, one per
  number): `lostOwnCommands`/`resentOwnCommands` of every kind, `lostOrders`/`resentOrders` of the player's
  and the AI's orders (kinds `cmd` and `tool`; beats and joins are not orders), resent never more than
  undone (the difference: expired). The page says one number when all were sent again ("Your 4 orders from
  that time were sent again"), else both ("3 of your orders were undone with it: 2 sent again, 1 was too old
  to send again (give it again if needed)"). `counts.lostCommands` adds the expired ones of that set (claims
  no longer counted: the node claims again by itself). Test: a keeper cut off from the relays, with four orders (three
  in its sealed blocks, one in its open block) returns: undone 4, sent again 4, each applied once.
- **The keeper's per-land queue, three gaps closed (BACKLOG A6)**, local bookkeeping only. (1) `_admit`
  removes the entry it created when the command is a duplicate it ignores (an entry now exists only while
  it holds a command, so a stranger's resent claim no longer takes one of the 256 places until the next
  term). (2) The end of a signature check removes its number from the set it was added to, captured when
  the check began, and from the map only if that set is still the map's: `_detach` (null) and
  `_keeperStart` (a new map) no longer make it throw. (3) A check that rejects (the keeper's draw signature
  of a claim) ends like one that failed: its number leaves the set, `refused.badCommand` counts it, the
  land's queue is released, and a resend of that command is admitted again (before, the number stayed in
  `verifying` and the resend was ignored for good). `_keeperStart` starts each term with an empty
  `verifying`. Tests: one each; all three fail without the change (the last two with an unhandled rejection).
- **The AI indicator counts from the answer** (`client/ai-link.js` `_answered`, `client/hud.js`). `lastCall`
  stays `{name, at}` while the call waits (the HUD shows "AI: name · working…", `data-in-flight` true) and
  becomes `{name, at, answeredAt}` when its answer goes back: the host's result, the 30 s timeout, a
  refusal at once, or `hostDown`; an older call's answer does not touch it. The time shown counts from
  `answeredAt`, so "5 s ago" means 5 s after the AI got its answer (it counted from the call, which in the
  World waits about a second for its block).
- **The pairing scan opens fewer ports** (`client/ai-link.js` `_scan`, `lastPortStore`). The port of the
  helper this page last paired with is kept in `localStorage` (`erafaber.aiLastPort`, set at `paired`). A
  search opens it alone first: a helper greets there → the code is offered and the rest of the range is
  opened `REST_AFTER_MS` (10 s) later unless it pairs first (so a second helper, of another AI client, is
  still found, later); nothing there (refused, busy, not a helper) → the rest at once, in the range's order
  (a few ms later); no answer within `FIRST_PORT_WAIT_MS` (1.5 s, a connect left pending) → the rest too.
  No port kept (a fresh browser): the whole range at once, as before. The usual case (one AI client,
  re-linking) opens one port while it pairs within 10 s; a pairing that takes longer (a player who copies
  the code and tells the AI) still opens the other nine at 10 s, so the noise is often only delayed (BACKLOG).
  The helper there greeting then leaving cancels the 10 s timer: the usual rescan chain covers the range
  (one chain, not two; test). Not changed: the rescans while searching, and BACKLOG "Pending connects on
  closed ports".
- **one-world: "B's move order ... seen in A, B and C within 5 s" (the long-standing intermittent failure).**
  Cause: the check, not the World. A follower's page gets one state a block (the state at the block's end;
  the scenario's "follower draws a walking unit smoothly" relies on it). The order's target, local (7, 9),
  was 2.8 to 8.8 units from a new settler (spawned 2 to 3 units around the stockpile, at 3.5 units a
  second): a near spawn walked there and went idle (`move` ends in `idle` on arrival) before the block that
  holds the order ended, so on the followers the unit never carried the order, while the keeper, which draws
  every tick, saw it (the failing run: order applied about 0.26 s into block 48, B and C at block 48 with no
  reorg, lost command or refusal, the later one-state check passing). The scenario now picks the first of
  (7, 9), (3, 3), (3, 21), (21, 3) at least two blocks of a settler's walk (`UNITS.settler.speed`,
  `BLOCK_TICKS`) from the unit, and records the unit's position, the target and the walk in
  `metrics.<engine>.order`. Nothing in the product changed.
- **get_land: food and room** (`sim/tools.js` `needsReport`). Checked first: a read-only tool in the World is
  answered by GameHost's ledger path from the tab's own world (`tool.handler`, after a `touch` command at
  most once a tick), never recorded in a block, and its result is no part of the hashed state (results
  are derived by re-running, NOTES "The AI in the World"); `needsReport` only reads. So both additions are
  safe: (1) a `problems` line when the stockpile has room for less than a settler's load (`UNITS.settler.carry`)
  while food in stock lasts under `FOOD_WARN_MIN` (60) minutes at the working pace (hunger
  `decayPerS` x `WORK_MULT` / `perFood`, about 0.46 food a minute per unit that eats), and the no-food line
  says when the stockpile is full; (2) `needs.fruit_bushes[].regrows_in_s` for an empty or newly planted
  bush, read from `world.regrow` (game seconds). `needsReport(world, plot, units, stock, room?)`: without
  `room` it answers as before. Test: `world.stateHash()` unchanged by get_land. The rule itself (a hungry
  settler feeding itself, room for food) needs a rules version: left in BACKLOG.
- **Housekeeping.** `cloud/test/relay-fixture.mjs`'s header names `test/real/relay.test.js` and
  `test/real/cloud-shared.test.js` (with `ERAFABER_RELAY_TEST=cloud`); the BACKLOG entry "an AI's answer from
  a branch that then lost" says the command may not be applied at all, with its two causes.
- **Contract.** `docs/plan/stage2.md` "For the page (info())" does not list `blockSinceStart`, and its
  `lastBranch` has the new `lostOrders`/`resentOrders`; that file was not this delivery's to edit (reported).

## Blockchain: the box (`blockchain/src/`, `blockchain/test/`; delivery `chain-box`, 2026-12-15)

Delivery 1 of `blockchain/CONTRACT.md`: Era version 1 written again from the study's prototype
(`blockchain/study/own-language/`, read, never imported). The three questions the contract left to
this delivery, each with the measurement behind it (AMD Ryzen 9 5900X, WSL2, Node v26.13.1, Chromium
159.0.8154.6, Firefox 155.0, load average 0.3 to 1.0):

- **A register machine, not a stack machine.** Lua-style: registers are frame slots, arguments are
  evaluated into the callee's first slots (no copying at a call), constants have their own forms
  (`ADDK`, `JLTK`...), a comparison in a condition is one compare-and-jump, `while` tests at the end
  of the turn. Same programs and inputs as the prototype's stack machine (Node): P3 executes 224,768
  instructions against about 512,000 (2.3 times fewer) and the machine alone takes 1.34 ms against
  2.35 ms for the prototype's whole call (1.75 times faster); the P4 loop, the same number of turns,
  1.50 ms against 3.40 ms (2.26 times). The study expected 2 to 3 times. The switch has its opcode
  numbers written as literals: with `case OP.X:` (property loads) P3 ran at 435 calls a second, with
  literals 574, and with merged cases split 633.
- **The memory unit: one unit bounds one byte.** Every value is charged, when it is made, at least
  V8's size for it with the room arrays keep to grow and a boxed number in every slot: a list 192 +
  32 an element, a record 256 + 48 a field, a string of the input 32 + 2 a character. Memory is never
  given back during a run (the count needs nothing from the garbage collector). Three things make the
  count hold for real memory: the input is read twice (the first reading checks every rule and counts
  fuel and memory without keeping anything; the values are built only if they fit, so a refusal never
  depends on the budget), arrays of a known size are made at that size (an array that grows from
  empty takes room for 17 elements at its first store: records of one field took 2.06 bytes of
  resident memory a unit before, 0.9 after), and keys are copied with one native slice. Measured by
  `blockchain/test/memory.test.js` (each shape alone in a child process, peak resident set less a
  child that makes nothing) under the chain's budget of 33,554,432 units: empty records 26 MB,
  distinct large integers 35, records of one field 30, nested lists 17, fields added one by one 47
  (the worst: 1.39 bytes a unit, with an input of 55,000 keys), copies of keys 31, long lists 13, the
  largest input kept 34. The test's bound is 2 bytes a unit (67 MB). The prototype, the same loop of
  empty records within its default budget: 42 MB to 210 MB. Node only (BACKLOG). A shape the test
  does not hold, a record made empty and then given one field, chained, reaches 1.95 to 1.98 bytes a
  unit (BACKLOG): the worst found is that one, not 1.39.
  The result writer is the one wall outside the budget, bounded apart: it writes ASCII bytes into one
  buffer of the box (doubling, at most `LIMITS.result` bytes) and makes the text once (the host's
  `TextDecoder` above 8,192 characters), and the digest hashes the header and the result without
  joining them. So a result costs the host at most `RESULT_BYTES` = 8 bytes a character of the limit
  (8.4 MB) on top of the budget, whatever its shape; measured 4 to 5 MB for a result of 1,004,181
  characters. Before (strings built with `+=`, escaped before the size check, a joined digest text):
  `return input` on 1,048,500 characters outside ASCII grew the process by 109 MB with a memory budget
  of 2,100,000, and a result of shared empty lists by 42 to 66 MB. The memory test now has five cases
  that write or try to write the largest results, each held to its own budget + `RESULT_BYTES` + 8
  bytes a character of its input text.
- **The price test's factor: 10** (the contract allows 20). Ordinary time a unit = the median of the
  five sample runs (P1, P2 with 12 and 1,000 units, P3, P4); the worst cases are 58 programs, at
  least one for every instruction and built-in and for the two walls (`price-cases.js`). Measured
  worst against ordinary, first 53 cases: Node 1.76 (an input of 166,000 escaped characters), Chromium
  1.73 (`/` of large integers), Firefox 2.13 (the escaped input); ordinary 16, 13 and 28 ns a unit.
  With the 5 cases the review added: Node 6.81, Chromium 5.25 (both `has` of a literal key of 60,000
  one-byte characters against the same key read from a two-byte input: a lookup is priced at 1 unit
  for 128 characters a step, `==` at 1 for 32; BACKLOG), Firefox 2.23. Before the writer paid first,
  a key of 65,000 characters outside ASCII with a budget of 120 ran at 880 times the ordinary time. Stable on a
  loaded machine because load only adds time: each case keeps the smallest time a unit of 3 rounds of
  at least 30 ms, the ordinary cases run before and after the worst ones and keep their smallest, the
  median of five is used, and a case over the factor is measured again twice with longer rounds before
  it fails. 10 and not 3: the measured worst is about 2, and the factor is what a block's fuel limit
  will be set from (delivery 3), so it keeps room for other machines and a loaded one. The test runs
  in Node (`npm run test:chain`, 13 s) and in a worker of each browser (`engines.mjs`).

How the prices were set (`blockchain/src/prices.js`, version 1). Before calibration the walls ran at
30 to 92 ns a unit against 5 to 7 for computation. Now: 100 units for every call that runs (its fixed
cost, about 1 µs: set-up and the digest's last block); the input 4 a value + 1 for every 2 characters
+ the sort of each record's keys `(bits(n) * (n + key characters)) >> 4`; the result 3 a value + 1 a
character (SHA-256 of the result is about 6 ns a character warm); `==` of two strings of the same
length 1 more per 32 characters (the study's fault: 1 unit for 4,000,000 characters); finding a key
`(bits(n) * (key length + 32)) >> 7` (records are the box's own sorted arrays, so a key with a long
shared prefix costs its length at every step of the search); a new field 1 per 8 fields it moves;
`keys`, the start of a loop over a record, `list(n, v)` and the later chunks of a literal 1 per 2
elements; every turn of `for k, v in r` after the first costs a lookup of its key. The later chunks
of a literal compare no keys at run time: the compiler fixes the interleaving of each chunk's keys
with the earlier ones (shape `merge`), so their price by count is right (before, 33 keys sharing
1,900 characters ran at 27.5 times the ordinary time a unit in Chromium for 165 fuel). Inside an
instruction the order is fixed: its unit, the checks (fault), extra fuel (out of fuel), memory (out
of memory), the work; the writer pays a string's or a key's own length before it measures it, and the
rest of its written length before it writes it. The input is the exception, by design: it is read
and checked whole before any fuel is counted, so that a bad input is refused with the same code
whatever the budget (at most about 25 ms for the largest input; BACKLOG).

Other decisions:
- **Endings and codes** (`codes.js`): ok 0, fault 1, out of fuel 2, out of memory 3, too deep 4,
  refused 5; reasons 101 to 131 for refusals (source, syntax, names, arguments, input, budget) and
  201 to 208 for faults. The digest is SHA-256 (the box's own, `sha256.js`, synchronous) of
  `era 1 prices 1 limits 1\n<ending>\n<reason>\n<fuel>\n<result>`; the reader's text and line are
  beside it. The result is canonical JSON in ASCII only (everything outside 0x20 to 0x7e as `\uXXXX`),
  so its bytes are its characters. A compile error is a refusal (fuel 0).
- **Limits** (`limits.js`, frozen): source 65,536 characters, nesting 64 (source, input, result),
  depth 200, 256 registers and 16 parameters a function, fuel 10,000,000 and memory 33,554,432 a call,
  input and result 1,048,576 characters. A budget above a limit, negative or not whole is refused
  (131), never capped. The largest list the memory allows is about 1,000,000 elements; records are not
  host Maps; the box makes no strings of its own; the compiler, the reader and the writer recurse at
  most 64 levels and the machine keeps its own stack, so no budget reaches a host limit.
- **The language as built** (`blockchain/LANGUAGE.md`, 68 lines). What the prototype allowed and version 1
  refuses: a statement that is only an expression (`n;`, the study's "free statements": a statement
  is an assignment, a call or begins with a word), a variable named like a function, a number written
  with a leading 0. What it no longer counts as nesting: `else if` chains and long sums (a sum of 3,000
  terms compiles; candidate C refused 151); literals longer than 32 elements or fields are built in
  chunks (`APPEND`, `MERGE`). Everything else follows the prototype's LANGUAGE.md.
- **Host functions** (`capture.js`): `String.prototype.charCodeAt` and `slice`, `Array.prototype.join`
  and `slice`, `Array.isArray`, `Array`, `Int32Array`, `Object.freeze` and `create`, `String.fromCharCode`
  `Math.clz32`, `Uint8Array` and its `subarray`, `Function.prototype.apply` and one `TextDecoder` with its
  `decode` are taken when the module is evaluated; no Map, Set, JSON, sort or RegExp is used.
  A test replaces 35 host functions after import and compares digests. A program is a `Program` whose
  parts are a private field, so a forged one is refused. `box-worker.js` runs the box in a worker and
  keeps up to 256 compiled programs by source text, none longer than `LIMITS.source`.
- **Vectors** (`blockchain/test/vectors/`, 196 vectors, 10,195 runs): the five samples with variants
  and the 41 hostile sections; the study's attacks on candidate A rewritten (01 at the largest input
  the box takes, as the 4,000,000-character strings are now over the input limit and refused; 05 as
  28 sources; 09 as one batch of 10,000 calls; 08 as pairs, and the runner runs every vector in both
  orders); the three faults; every ending, reason and limit. `build-vectors.mjs` only adds. The three
  faults on the prototype (a scratch script, run once): A1 ends ok with 1,000 comparisons and fuel
  10,019 (vector: out of fuel at 1,000,000); A2 ends ok with 400,000 records (vector: out of memory at
  fuel 349,632); A3 ends "box defect" "Invalid array length" (vector: refused 131). All three pass here.

Speed against the study's figures (`blockchain/study/REPORT.md`, the same inputs; calls a second, a
whole call: text in, result text and digest out; Node fresh process / Chromium / Firefox, the browsers
in a worker):

| | prototype | this box | ratio |
|---|---|---|---|
| P1 craft | 207,001 / 233,360 / 118,133 | 155,000 / 160,327 / 73,450 | 0.75 / 0.69 / 0.62 |
| P2 needs, 12 units | 78,456 / 92,267 / 48,880 | 42,000 / 44,310 / 19,930 | 0.54 / 0.48 / 0.41 |
| P2 needs, 1,000 units | 928 / 1,130 / 609 | 570 / 615 / 276 | 0.61 / 0.54 / 0.45 |
| P3 path 64x64 | 349 / 350 / 200 | 625 / 601 / 392 | 1.79 / 1.72 / 1.96 |

P3 is computation and is 1.7 to 2 times faster. P1 and P2 are the walls: the prototype took a host
object and returned text without a digest; this box reads JSON text twice and hashes the result
(BACKLOG). Node inside `engines.mjs`, after 20,390 vector runs in the same process, gives P1 138,945
and P3 516. Fuel: P1 418 (as the prototype, by chance), P3 245,383, P2 with 12 units 1,624.

Deviations from the contract: "fuel per block" is not yet a constant of `limits.js` (it belongs to
delivery 3's blocks). `npm run test:chain` is the Node part, as the task says; the three engines run
with `node blockchain/test/engines.mjs`, which no npm script calls (this delivery owns only
`test:chain` and `test:all`).

## Blockchain: state and calls (`blockchain/src/`, `blockchain/test/`; delivery `chain-state`, 2026-12-15)

Delivery 2 of `blockchain/CONTRACT.md`: Era version 2. The three questions the contract left to this
delivery are settled in its "Open" list; here, every decision and the measurement behind each price
(AMD Ryzen 9 5900X, WSL2, Node v26.13.1, Chromium 159.0.8154.6, Firefox 155.0, load 0.4 to 1.3).

- **A program is identified with its version.** `compile(source, version)` (1 when absent, so every
  caller of delivery 1 is unchanged); a `Program` keeps its version, a source is compiled in
  `options.version`, and asking a Program for another version is refused (115). Version 1 keeps its
  compiler output, `LIMITS`, `PRICES` and the digest header `era 1 prices 1 limits 1`, and its results
  have no `writes`: the 196 vectors of delivery 1 give the same endings, fuel, result bytes and digests
  (their files are untouched). Version 2 has `LIMITS_V2` and `PRICES_V2` (every number of version 1 and
  the new ones), the header `era 2 prices 2 limits 2`, the instructions 69 to 80 that only its compiler
  makes, and the reasons 111 to 116 (refused) and 209 to 214 (fault) of `REASON_V2`. `len` of a string
  is a new instruction (`LENS`), so version 1's `LEN` still faults on one. The names of the new
  built-ins are taken in version 2 only (`fn read` compiles in version 1 and is refused in version 2).
- **The store** (`store.js`): any object with `get`, `put`, `delete` and `scan(prefix, after, limit)`;
  `MemoryStore` is the tests' (and what the box makes of data: a record of key -> value text). Keys
  are strings of at most 1,024 characters; a value is kept as its canonical text (the result writer,
  65,536 characters at most) and read back as a new value by the input reader, so a stored value
  never shares anything with the run that wrote it. The store keeps no null: `read` gives null for a
  key that is not there and `write(k, null)` is a fault (208), so absent has one meaning. `scan` pages
  (`after`, `n`) rather than listing a whole prefix, so a host's work is bounded by fuel: the box asks
  the host for at most min(n left, fuel left / 4 + 1, 1,024) keys at a time, merges the run's own
  writes and deletes, and checks the host's answer (in order, under the prefix, no more than asked;
  otherwise a box defect, never a result). A host value that is not an Era value is a fault (213).
- **All or nothing** (`Overlay`): a run's writes are sorted arrays with an undo log; its reads and
  scans see them; they are handed to the store (put or delete, in key order) only after the outermost
  entry returned and its result was written, so a result too large discards them too. Any other
  ending leaves the store byte-identical (a test for each of the six endings, and every vector of
  `state.json` that does not end ok has `storeAfter` equal to its store before). The digest of version
  2 is SHA-256 of the header, the codes, the fuel, the result, then `\n<count>\n` and one line a key:
  the key quoted as the writer quotes strings, a space, and the value text or `-` for a delete. A
  delete of a key that was not there is listed (it is in the run's writes).
- **Declared reach** (`reach.js`): `{read: [...], write: [...]}`, at most 32 patterns a list; a pattern
  is one key, or a prefix when it ends with `*`; placeholders `{owner}` (the program's owner),
  `{input.NAME}` (a string field of the input); delivery 2 also had `{caller}` (the signer), removed in
  place by delivery 3 (below, "Corrected by delivery 3"). A placeholder whose value is not a non-empty string without `/` of at most 1,024
  characters, or a pattern longer than a key (1,024) once filled, leaves its pattern out (a program
  reaches less, never more; such a pattern could match no key, and the box never builds a string it
  has not charged for: an input field of 1,048,568 characters filled into 64 patterns took 420 to 1,400
  ms and 66 MB for 525,938 fuel before this bound), and `{x}*` is refused, so a party named "al" never reaches
  "alice"'s keys; exact keys exist because `coins/{input.seller}` as a prefix would have reached
  `coins/alice2` (vector "trade named alice2"). What may be written may be read; `scan(p)` needs `p`
  inside a prefix pattern. The canonical text is both lists sorted by code unit without repeats, as
  the writer writes them; its digest is SHA-256 of that text. An access outside is a fault (209); a
  declaration that is not valid is refused (114).
- **Calls between programs** (`state.js`, `machine.js`): `call("name", v)`, `"name@3"` a fixed version,
  `"name:entry"`, `"name@3:entry"`. The callee's frame is 256 registers above its caller's on the
  machine's own stack, so the depth is counted across programs with the one limit of 200 and no host
  recursion. Fuel and memory are the caller's counters, used as they go. The callee acts within its
  own reach filled for this call (its owner, its input), whoever calls it; a reading entry writes
  nothing (delivery 2 intersected it with the caller's reach: corrected by delivery 3, below). The
  input and the result are copied (written and read as text, charged as a result and an input), so
  no list is shared between two programs. A table of programs is handed in as data (compiled before
  the run starts, so nothing unmetered happens while a program runs: the BACKLOG entry "Compiling is
  not metered" is not made worse) or as `resolve(name, version)`, which must give compiled programs.
- **Soft failure: only `attempt`, only faults.** `call` ends the whole run with the callee's ending,
  the simplest composition (all or nothing, as one program). `attempt` gives `{ok: true, value}` or,
  for a fault, `{ending: 1, ok: false, reason}` and undoes the callee's writes (the overlay rolls back
  to its mark); a call that cannot be made (no such name, version or entry; a callee that does not
  compile; re-entry) is such a fault. Out of fuel, out of memory and too deep always end the whole
  run: they are limits shared by caller and callee, so a caller given one back would go on with
  nothing left, and an outcome would depend on how close to a limit a callee came. A fault is
  different: it is the callee's decision (`fail`) or mistake, and a caller can act on it (try another
  seller, record the refusal). `fail(text)` was added for that: a program that finds the buyer lacks
  coins after it moved the goods ends itself, nothing kept (214; the text is the reader's).
- **Recursion between programs is a fault** (212): a program already running in the run (by name,
  whatever the version, the outermost one by `options.name`) cannot be called again. It closes
  re-entry, a callee calling back into a program in the middle of its update, and keeps `bounded`
  composable (calls end if the callees are bounded). A program called twice in a row is not re-entered.
- **Named entries**: `entry fn name(x)` and `view fn name(x)` at the top level (the two words mean
  nothing elsewhere, so `view fn view(state)` reads as the design wants); main is an entry unless it is
  `view fn main`. Every entry takes one parameter (111). A view whose functions can reach `write` or
  `delete` is refused when compiled (112): functions are not values, so the call graph is exact; a call
  of another program's writing entry from a view is a fault when it runs (210). The host chooses the
  entry (`options.entry`, main when absent; 113 when the program has no such entry).
- **Text and sort**: `len` of a string (UTF-16 code units), `join(list, sep)` (strings and integers,
  integers in decimal), `slice(s, a, b)` (0 <= a <= b <= len, else 202), `compare(a, b)` (-1, 0, 1;
  two strings by code unit or two integers), `sort(list)` (a new list, the box's own merge sort; all
  integers or all strings, else 205). Strings the box makes are at most 1,048,576 characters (207).
- **`budget` of a vector holds the whole options of the run** (version, store, reach, table, signer,
  caller, owner, name, entry, allowances), so every runner passes them on unchanged: `engines.mjs`, the worker (it keys its
  compiled programs by version and source) and the `chain-box` scenario's runner and fingerprints, with
  no change to the scenario. `storeAfter` is the store after the run, compared as sorted pairs.

Prices (`PRICES_V2`, version 2; the price test's worst ratio of each family, Node / Chromium / Firefox,
ordinary 16.4 / 13.5 / 30.1 ns a unit; 46 new worst cases in `price-cases.js` `WORST_V2`):
- a store access 20 + key/4 + the reach's patterns (n + characters/16); a write or a delete the key's
  length more (it is hashed in the digest, escaped, and applied at the end): WRITE 2.40 / 3.33 / 2.13,
  DELETE 2.34 / 3.20 / 1.58, both at 1,000 keys of 1,007 characters outside ASCII ending ok (6 bytes
  a character in the digest); every write that does not end ok is below 0.8. The first list had 40 for
  an access: the cheapest read measured 0.05, so 20.
- a read pays its value as an input (4 a value, a character / 2, the sort of its records' keys): READ
  1.50 / 1.77 / 1.04 (a record of 2,000 keys); a write pays its value as a result (3 a value, 1 a character).
- scan 4 + key/4 for every key listed or passed over: SCAN 0.40 / 0.63 / 1.81 (pages of one key).
- a call 120 + the copies; resolving a declaration n * (bits(n) + 2) + its characters as written + the
  characters of its patterns with placeholders once filled (each at most 1,024, a longer one left out
  unfilled), and 2 a filled character in memory, all charged before filling; intersecting n * m +
  ((n * characters of the other + m * characters of the one) >> 4): XCALL 0.87 / 2.11 / 0.76, XTRY 0.59 /
  0.51 / 0.57. Resolving (5 cases): 0.83 / 0.74 / 0.45 at worst, a party of 1,048,568 characters in 64
  patterns (left out), and 0.46 / 0.61 / 0.35 for 64 patterns of 1,024 once filled, 0.43 / 0.57 / 0.27
  for those through calls. Before the filled characters were charged and bounded, the 1,048,568 party ran
  at 50 to 180 times the ordinary time a unit (420 to 1,400 ms, 66 MB for 525,938 fuel); with them, 6 ms.
  The first list had 300 for a call.
- join: a part 1, an integer 16 more, characters / 4: JOIN 0.87 / 1.04 / 0.30 (3.65 in Node for 1,000
  large integers before the 16 a number, which writing it in decimal costs).
- slice characters / 8: SLICE 0.74 / 0.80 / 1.62; compare the shorter length / 32, as `==`: COMPARE 1.09
  / 1.34 / 1.11; sort n + bits(n) * (2n + characters / 16) / 8: SORT 0.93 / 1.62 / 0.88 (4 a step and
  characters / 4 first: 0.32 and 0.10, too dear).
- memory: 128 a key written or deleted (its overlay places and undo record), 768 a value written out
  (to keep or to copy: the writer's closures and views are garbage the count does not otherwise see;
  without it a program keeping values reached 1.85 bytes a unit of process memory, with it 1.06), and
  32 + 2 a character for every string the box makes (join, slice, scan's keys). The memory test's nine
  new shapes: 0.39 to 1.39 bytes a unit (values read from the store), under the bound of 2.
The worst of all cases is still delivery 1's `HAS` case (6.63 in Node, 4.91 in Chromium; BACKLOG). The
price test takes 28 s in Node (13 s before).

Speed, calls a second of a whole call (input text in, result and digest out, writes applied to a
`MemoryStore`), `engines.mjs --speed`, Node / Chromium / Firefox (a browser in a worker):
- a trade (`test/vectors/programs/trade.era`: two reads and two writes for each party, 1,001 to 1,005
  fuel by direction): 72,043 / 86,780 / 44,933;
- the same trade called by another program (`call("trade", input)`, 1,541 to 1,550 fuel): 33,686 /
  41,590 / 19,137;
- the samples of delivery 1 in the same run: P1 126,137 / 157,447 / 68,607, P3 482 / 563 / 379 (as
  before, within the noise of a loaded run).

Vectors: `state.json`, 112 vectors (308 in all, 10,307 runs an order; the vectors run in their order
and reversed in Node, Chromium and Firefox through `engines.mjs`, and through the `chain-box` scenario).
The delivery's proof is in it: a trade that moves goods and coins between two owners only through the
keys it declared; its two failures (the seller lacks the goods; the buyer lacks the coins after the goods
were written) leave the store unchanged; a write outside reach is a fault; a market that may write only
goods cannot lend coins; a callee that loops for ever ends the outer run out of fuel at exactly its
budget, under `attempt` too; 200 calls between programs end ok and 201 end too deep.

Deviations from the contract: none of the delivery's table. `blockchain/CONTRACT.md` changed only in
the "Open" line of delivery 2 (what was settled). The trade call's speed comes from `engines.mjs
--speed` (not `npm run test:chain`, which checks no speed).

**Corrected by delivery 3** (the maintainer's decision of 2026-12-15, `CONTRACT.md` "The box", "What a
program may do with what is another's"; version 2 corrected in place: nothing outside `blockchain/`
uses it and no chain existed). The review of delivery 3 showed the attack the intersection let
through: Mallory's `game`, with a reach of `{caller}/*`, calls her `helper` by name; Alice reads both
and signs a call of `game`; Mallory replaces `helper` before the block; the new helper runs inside
Alice's call with Alice's keys in its reach (intersected with `game`'s, which covered them). The
intersection only stops a callee from reaching more than its caller; it cannot stop a caller that
reaches the signer from handing that to whatever it calls, and the signer cannot pin every program
below the one they call. So:
- **A callee acts within its own reach**, whoever calls it (`state.js` `open`): `meet`, `meetFuel` and the
  intersection's fuel are gone. A reading entry still writes nothing and a view still calls only
  reading entries.
- **`{caller}` is gone** (`reach.js`): a reach that followed the signer is exactly what lent a signer's
  keys to any program they called. It is refused 114 like any unknown placeholder, and `{signer}` too.
- **Who a program deals with**, four built-ins of version 2 (`SIGNER` 81, `CALLER` 82, `ALLOWANCE` 83,
  `CONSUME` 84): `signer()` the participant who signed (options `signer`); `caller()` the signer when the
  order called the program (options `caller` for the outermost, the signer when absent), else the
  calling program's name as the box resolved it, without version or entry. On the chain that name is
  `<owner>.<name>` (`chain.<name>` for a seed): it always holds a dot, a participant (64 hex digits)
  never does, and only the registry makes a name, under the installer's own key, so nothing forges or
  confuses it. Outside a chain the host gives both (null when it gives none). The box refuses (116) a
  signer, caller or name longer than a name of a call (256), so what the built-ins hand out is bounded.
- **Allowances** (options `allowances`: at most `LIMITS_V2.allowances` = 16 of {program, thing,
  amount}, program 1 to 256 and thing 1 to `LIMITS_V2.thing` = 256 characters, a whole amount from 0, no
  pair twice; else refused 116). `allowance(thing)` gives what is left of the allowance to the program
  running now (by its name; 0 when none); `consume(thing, n)` takes n (n < 0: 208; more than is left: the
  new fault 215, nothing taken) and gives what is left. A consume writes an undo pair; an `attempt` that
  fails gives back what was consumed inside it, with its writes; the rest vanishes with the run. A view
  cannot consume: `consume` counts as writing for 112, and a read-only frame faults 210.
- **Prices**: `signer()`, `caller()` as a small read of a value: store 20 + 4 + characters / 2, and the
  string's memory; `allowance`, `consume`: 20 + the run's allowances + characters of the thing / 4, a
  consume's undo record 128 of memory. Price test, Node / Chromium / Firefox ordinary 15.8 / 12.9 / 28.3 ns a
  unit; in Node: SIGNER 0.02, CALLER 0.01, ALLOWANCE 0.42 (16 allowances of names of 256 characters sharing
  255), CONSUME 0.37 (the last of those 16): charged as reads, they cost far less than their fuel (the
  task's price). Without the intersection XCALL is 0.22 to 0.91 and XTRY 0.06 to 0.57 at worst; the worst of
  all is still `HAS` (6.77 / 4.74 / 2.61).
- **Vectors** (`node blockchain/test/build-vectors.mjs --correct state.json`, a mode for this one
  correction, which keeps every other file byte for byte and rewrites only state.json, in place): 12
  rebuilt for their fuel (no intersection is paid: the trade through a market, the skimming caller,
  attempt and call of trade, the bank's calls and entries, attempt inside attempt, a view calling a view:
  1 to 52 units less) or because `{caller}` left their reach ("p/o/{owner}/*" and "a placeholder between two
  /", now with `{owner}` and `{input.c}`); 5 dropped (two of the market whose ids said the rule that is
  gone, "granted by the market" and "cannot lend coins", and three of `{caller}`), 19 new (the market's
  call through its own reach, three; `{owner}` and `{input.NAME}` filled; `{caller}` refused; an owner
  longer than a key; no owner given; signer() and caller(), three; allowances, nine). The
  196 vectors of version 1 are unchanged (git shows no change in their files): 130 in state.json, 326 in all.
- Speed after it (`engines.mjs --speed`, Node / Chromium / Firefox): a trade 69,917 / 88,900 / 46,270 calls a
  second; the same trade called by another program (1,464 fuel) 34,133 / 43,777 / 20,177.

## Blockchain: registry and blocks (`blockchain/src/`, `blockchain/test/`; delivery `chain-blocks`, 2026-12-15)

Delivery 3 of `blockchain/CONTRACT.md`: the registry of programs, signed orders and blocks, programs of
the size "mine". New files: `src/node.js`, `chain.js`, `registry.js`, `state-store.js`, `crypto.js`,
`canon.js`; `test/chain.test.js` (the proof), `chain-scenario.js`, `chain-programs.js`, `chain-ledger.js`, `chain-link.js`,
`chain-speed.js`, `chain-worker.js`, `chain-record.mjs`, `chain-head.json`. Measured on the machine of the
two deliveries before (AMD Ryzen 9 5900X, WSL2, Node v26.13.1, Chromium 159.0.8154.6, Firefox 155.0,
load 0.9 to 1.1).

First, the three fixes of delivery 2's BACKLOG the chain builds on (version 2 changes only where it was wrong):
- **A placeholder is a whole segment of the key** (`reach.js` `parsePattern`): preceded by the start or `/`,
  followed by the end or `/`, else refused 114. `{caller}_*` (caller "al" wrote `al_ice_coins`) and
  `{input.a}{input.b}` ("a"+"bc" and "ab"+"c" the same key) were accepted. **No vector of `state.json`
  changed**: the one vector with a placeholder not a whole segment, `goods/{input.seller}*`, was already
  refused 114 (vectors hold codes, not the reader's text); the 112 vectors of delivery 2 and the 196 of
  version 1 give the same endings, fuel, results and digests. Four new vectors (`{caller}_*`, two
  placeholders side by side, `coins-{owner}`, and placeholders between `/` that are accepted).
- **The box refuses to be entered while a run is in progress** (`box.js` `run`): a module flag set for
  the whole of a run (cleared in `finally`); a store's get or scan, a table's resolve, or a store's apply
  that runs the box makes the outer run throw a box defect, never a result. `compile()` is not guarded: it
  touches no state of a run (the registry may compile in resolve).
- **The writes of a run are handed over as one set** (`box.js` `handOver`, `store.js`): a store with
  `apply(writes)` gets it once (the frozen, sorted list that is also `result.writes`); a store with only
  get and scan gets nothing and its host applies `result.writes` itself (the chain's way: its run view
  reads only, and the block applies the writes when it takes the order); a store of the four methods of
  version 2 still gets put/delete one at a time (the `chain-box` scenario's store, and the tests'). A
  store is now anything with get and scan.
- `MemoryStore` keeps its keys in sorted chunks of 512 to 1,024 (a new key moves keys inside one chunk, not
  the whole store), with `apply` and `pairs()` (which keeps a key named `__proto__`, as `data()` does not).

Decisions of the chain:
- **A participant** is an Ed25519 public key, 64 lowercase hex digits, canonical and not of small order.
  Signing and checking go through `crypto.js` (`ed25519.verify`, `ed25519.signer(seed)`, `ed25519.generate`),
  WebCrypto in Node and the browsers as `sim/chain.js` does (read, never imported), but what verifies is the
  chain's (review fix below, `edwards.js`). Test keys come from fixed seeds (the PKCS #8
  envelope around a 32-byte seed; the public key from the exported JWK). Ed25519 signatures are
  deterministic, so the same orders and blocks have the same bytes in every engine. Hashes are SHA-256, the
  box's own synchronous one, over ASCII texts.
- **One value, one text** (`canon.js`): orders, receipts, blocks, registry records and snapshots are JSON
  with keys sorted by code unit, no spaces, strings quoted as the box writes them (ASCII only), safe
  integers. A text is read only if writing its value again gives the same text (`parseCanon`), so a key
  twice, a space, another key order, `-0`, `1e3` or an uppercase escape is not a block.
- **A program's id** is SHA-256 of `"erafaber-program:v1\n" + canon({era, reach: {read, write}, source})`,
  the reach as canonical lists. It does not hold the owner: two owners installing the same text install the
  same id, each in their own record.
- **The registry is in the state** (`registry.js`), under keys that begin with `~`: `~prog/<owner>/<id>`
  (era, name, owner, reach, size, source: written once), `~state/<owner>/<id>` (name, "in force",
  "replaced" for a kept version, or "retired"), `~name/<owner>/<name>` (the id in force and the count of versions), `~ver/<owner>/<name>/<N>`
  (version N, a call's `name@N`), `~seq/<participant>` (the last sequence number). No program reaches them,
  whatever its reach declares (third run, below: the box's `hidden`); a program of mine reaches besides only
  keys under its owner's key and `/` (64 hex digits, never `~`), a seed program what the genesis declares
  for it (the ledger: `chain/ledger/*`, `chain/claimed/*`); a view's caller is checked to be a participant or none.
- **What a program of mine may reach: its owner's part only** (the maintainer's decision, `CONTRACT.md`
  "The box", which replaced this run's first rule): every pattern of read and write begins with `{owner}/`
  or with the owner's key and `/`, else the install is refused 303 (`registry.js` `isMine(reach, owner)`);
  a pattern of `{caller}` is refused 114 by the box, as there is no such placeholder. Enforced in the
  registry at install, then by the box, whoever calls the program. The first run reached `{caller}/` too
  and made an order that calls another participant's program fix its id; the review showed that this
  still let a program the signer called reach every key of theirs (the attack is in "State and calls",
  "Corrected by delivery 3"). Both are gone. A program decides by `signer()` and `caller()`; the idiom
  the test programs use (the mill, the shop's `setprice`; LANGUAGE.md says only "when caller() ==
  signer()", see BACKLOG): a key only the owner may change is written only when `caller()` is the owner
  named in the input (the reach proves the name: a write under `{owner}/` of another name is a fault 209).
  A replaced version is retired unless its install keeps it (third run, below).
- **Seed programs** (`registry.js` `seedWrites`, `chain.js` `makeGenesis(name, author, seeds)`): the
  genesis lists programs `{era, name, reach, source}` installed at block 0, before any order, owned by the
  chain: `SEED_OWNER` is `"chain"`, which is not 64 hex digits, so it is no participant, signs no order and
  owns no install (an install writes under its signer's key); its programs are `chain.<name>`, of the size
  "rule", version 1 of their name, in force, with their own reach, wider than one owner. The genesis holds
  them (`seeds`, always present, `[]` for none) and its hash covers them, so another seed is another chain;
  a node refuses a genesis that is not of this shape (`genesisShape`) or whose seeds do not compile. Later
  deliveries change them as rules of all.
- **Allowances in the order**: a call may carry `allow: [{amount, program, thing}, ...]`, covered by the
  signature: 1 to `CHAIN.allowances` = 16 (the box's limit), each program a full name, thing 1 to
  `CHAIN.thing` = 256 characters, a whole amount from 0, no (program, thing) twice, the list absent rather
  than empty (one value, one text); anything else is no order ('shape'). The run gets them as the box's
  `allowances`, with `signer` and `caller` = the signer. The text of the allowances is paid as any text of
  the order (a unit for 4 characters).
- **The ledger** (`test/chain-ledger.js`, the seed of the proof's chains; its rules R1 to R4 are in its
  source, for a validator): balances of named things per holder (a participant or a program) under
  `chain/ledger/<length of the holder>/<holder>/<thing>` (the length first: no two (holder, thing) share a
  key, without a loop over characters in Era); `move` takes from `from` only when `from` is `caller()` (a
  participant calling it directly, or a program its own balance) or when `from` is `signer()` and the
  caller is a program, by `consume` of the signer's allowance to `chain.ledger`; `make` creates
  `<caller()>:<word>` only; `claim` gives 1,000 `chain:coin` once to a participant calling directly. A
  program may move its own balance, not its owner's: an owner's buggy program can lose at most what was
  given to it. So no sequence of calls in one order takes from a participant more than they moved by
  calling the ledger directly or allowed it. The ledger is in `test/`, as the seed of the tests' chains
  (the verification suite's copy of `src/` is flat).
- **A program on the chain is `<owner>.<name>`** (an owner's own name: 1 to 64 of A-Z a-z 0-9 _ -). The task
  writes 'alice/mill'; a call's name in Era version 2 may hold letters, digits, `_ - .` but no `/`, and
  allowing one would change the language, so the dot. `call("<key>.shop@1:quote", v)` works as before.
- **Orders** (`chain.js`): install {kind, signer, seq, name, size, era, source, reach?, sig} and call {kind,
  signer, seq, program, id?, entry?, input, allow?, sig}, sig over `"erafaber-chain-order:v1\n"` + the chain's genesis
  hash + `"\n"` + the canonical text without sig. A call by name runs the version in force when the block
  runs it; `id` fixes one (the first run's rule that a call of another's program must fix it is gone:
  what a call can cost is bounded by the allowances, not by pinning code). Sequence numbers start at 1 and must be the next one. A wrong shape, a bad signature, a replay,
  a gap, or a call of a reading entry is no order: refused at `submit` and nothing changes; a block holding
  one is refused whole. A call of a view is answered by `node.view()` and never enters a block (deciding it
  at the queue and again in the block, on the state of that moment, is deterministic). Everything else
  enters with a receipt and uses its sequence number: installs refused for what they break (the box's
  101-112, 114; the chain's 301 size not built, 302 name, 303 reach not mine, 306 language version, 307 the
  id already in force under the name, or the owner's under another name), calls of a name or an id the
  registry does not have (304, 305), runs that fault, run out of fuel or out of memory, inputs refused.
- **Receipts**: {ending, reason, fuel, digest}. A call runs in the box with the chain's limits (10,000,000 fuel,
  33,554,432 memory), signer and caller = the signer, owner = the program's owner, name = its full name (a
  call back to it is a re-entry; allowances to it are its), the order's allowances, calls between programs
  resolved through the registry as it is at that order (the version in force, or `@N`), each callee within
  its own reach; digest = the box's digest of the run. A refusal by the chain has the box's
  digest of a run that never started (fuel 0). An install's digest is the box's digest form over its result
  ({id, name, version}) and the registry keys it wrote.
- **Prices of the chain** (`CHAIN`): every order 1,000 + one unit for 4 characters of its canonical text (a
  refused input is read before the box counts fuel: without this an order of a 1 MB input that is not JSON
  cost 1,000 fuel for 25 ms of reading, 1,500 times the ordinary unit; with it, about 6); an install 1,000
  more and 4 a character of its source: compiling measured 14 to 25 ns a character for ordinary sources
  and 233 for the worst found (60 nested `if true {` around 15,000 `a=a;`), so 3.4 times the ordinary unit at
  worst (16.9 ns), inside the price test's factor of 10. This settles the BACKLOG entries "Compiling is not
  metered" (for the chain; `run(source)` still compiles unmetered, for tests and vectors) and "The input is
  read before any fuel is counted".
- **A block** {height, prev, author, orders, receipts, fuel, state, sig}: its hash is SHA-256 of
  `"erafaber-chain-block:v1\n"` + its canonical text without sig; sig is the author's of
  `"erafaber-chain-block-sig:v1\n"` + the hash; block 1's prev is the hash of the genesis (`makeGenesis`:
  the chain's version, the language version, the block's fuel, a name, the author and the seed programs). **The block's fuel
  is 20,000,000**, a constant of the chain: two calls at the call's limit (so any call fits a block), 0.26
  to 0.58 s of ordinary work (13 to 29 ns a unit), 5.8 s at the price test's factor in Firefox. The author
  takes the queue in order and stops at the first order that would pass it (that order and those after it
  wait); a checker cannot know the queue and checks the sum and the limit. Who authors is behind
  `authority.authorOf(height)`; in this delivery `fixedAuthor(genesis.author)`. A block has no time.
- **Checking a block** (`node.receive`): canonical text and shape; height; previous hash; author; the
  author's signature; every order's shape and signature (verified together); then every order run in turn
  (sequence, not a view, its receipt field by field), the fuel, the state digest. The first difference
  refuses the whole block (`{why, index, field, expected, got}`) and the state's journal undoes what it ran.
- **The state digest** (`state-store.js`): every key falls in one of 4,096 buckets (12 bits of SHA-256 of the
  key as the box writes it); a leaf is SHA-256 of `quote(key) + " " + value`; a bucket is SHA-256 of its
  leaves in key order; a full binary tree of 12 levels of SHA-256 over the buckets; the digest is SHA-256 of
  `"erafaber-chain-state:v1\n"` + the root. A function of the keys and values alone (a test builds the same
  store in another order), kept up: a change marks its bucket and the digest hashes again only the changed
  leaves, the marked buckets and the 12 nodes above each (a test counts the work of 50 writes: at most 50
  leaves, 50 buckets, 600 nodes). Its cost a block, measured by `chain-speed.js` (Node / Chromium /
  Firefox): blocks of 24 calls change 65 keys: 0.95 / 1.15 / 1.32 ms; blocks of 1,000 calls change 216 keys
  (the run's World has 432): 2.18 / 2.10 / 2.85 ms; in a store of 100,000 keys, the same 65 and 216 keys: 5.4
  / 3.9 / 3.6 ms and 14.3 / 11.5 / 9.3 ms, against 450 / 383 / 542 ms to hash the whole store again. A bucket
  crowded by chosen keys is the known weakness (BACKLOG).
- **A node** (`node.js`): the state, the registry in it, the blocks it holds; `submit` (the queue, first in
  first out), `author`, `receive`, `view`; no clock anywhere, so its tests need no time at all (nothing of
  `test/lib/sim-*.js`, the game's, applies). `saveSnapshot` writes the state at the head into the storage
  (`snapshot`: the chain's genesis hash, the head, the state digest, every key and value) and drops the
  blocks up to it; every block taken is written as `block/<height>`; `Node.load` reads the snapshot, checks
  its state digest by hashing it whole, and checks every block after it again. `MemoryStorage` is the
  storage in memory (async get, put, delete, list).

The proof (`test/chain.test.js`, rebuilt on the maintainer's rules: 24 participants, 1,000 blocks, 16,344
orders, 20.1 s in Node; numbers of the third run). Its chain's genesis installs the ledger; every participant installs a mill and a
shop, claims 1,000 coins, makes goods, puts them in the shop, sets prices; then each block holds 6 to 30
orders among: sales (another participant's shop, paid from the signer's coins within the order's allowance:
2,732 ok, 1,006 beyond it, 215), purchases through participant 7's broker (a program that calls two other
participants' shops: 804 ok, 262 beyond), goods made and put in a shop, gifts of coins, prices set, a relay
to `shop@1:quote` (160 ok, 203 faults 217: version 1 retired), another's mill or price (214, 209), `grab` taking the signer's coins (180 within the
allowance, 178 beyond it, 204 another's coins: 214), `snoop` writing under the signer's key (162 outside
its reach: 209; 10 ok, signed by its owner), claims again (214), a shop replaced (the first version kept by
half of the installs that replace it, retired by the others: at block 1,000, 7 kept and 17 retired) and called by its first id (1,447
refused 217), retire orders of the signer's shop (4 kept versions retired, 45 retired already: 217, 95 of no
such version: 305, 218 of the version in force: 308; only every third participant retires version 1, so
kept ones stay), the ranker, spins, hogs, refused installs (a reach of another's key, of the ledger's, of `{input.who}/`, of
`{caller}/`: 303 and 114), calls of no name, id or entry, inputs not JSON. Endings: ok 10,094, fault 3,195
(209, 214, 215, 217), out of fuel 5, out of memory 46, refused 3,004 (104, 112, 113, 114, 124, 217, 301 to 308); at
the queue 574 replays, 378 gaps, 395 calls of views and 186 orders with allowances of a wrong shape. The
three nodes agree on every block hash and state digest; at block 250 two calls out of fuel do not fit one
block and the second waits. The ledger only moves: the coins in it are 1,000 times the 24 claims, the goods
of each of the 72 things (`<owner>.mill:<item>`) what its mill made; every key of the state is the
registry's, the ledger's, or under a participant's own key. A fourth node replays the 1,000 blocks to the
same head (4.9 s); a node loaded from the snapshot of block 500 and the 500 blocks after it reaches it (2.2
s); a damaged snapshot is not loaded. The node built with `sortItem` 3 instead of 2 (a copy of `src/` in a
temporary folder) accepts the blocks before 300 and refuses block 300, the first with a call of the
ranker that ends ok (the one program that sorts): "receipt 0 differs in fuel (expected 1686, got 1692)". A
block with one byte changed in an order, a receipt, the previous hash or the state digest, or one space
added, is refused by the four other nodes (signature, previous hash, text), and the same changes signed
again by the author are refused by running it (order, receipt, previous hash, state digest, fuel), as are a
replayed order, a call of a view and another author; no head moves; the block as it was is then taken by
all. The head of the 1,000 blocks (`chain-head.json`, d81fbc94..., state 3ff4feb6..., recorded once by the
third run, whose orders changed: the second run's 77ab845d... is gone with them) is the same in Node,
Chromium and Firefox (`engines.mjs`, in a worker in the browsers: 10.6 / 5.3 / 13.5 s).

The attacks, each a test of `chain.test.js` that the first run's code fails (it had neither allowances nor
seeds, and took `{caller}/`): the review's Mallory (her `game` calls her `helper` by name; she replaces it
before the block with one that moves all of Alice's coins: the run is beyond the allowance of 5 and takes
nothing; with one that moves a coin at a time under `attempt`: Alice loses exactly the 5 she allowed, and
nothing in the next order, which allowed none); installs of a program of mine declaring `{caller}/`,
`{signer}/`, another's key, `{input.who}/`, the ledger's or the registry's keys (114, 303), and its owner's
key written out (taken); an allowance to the ledger consumed by another program (215), an allowance to a
program that gives it nothing of the ledger's, one consumed twice (215), in a later order (215), and given
back with a call that `attempt` rolled back (5 taken in all, not 10); two programs given allowances of the
same thing (`state.test.js` and the vectors). The seeds: the genesis hash covers them, a node holds them at
height 0, a participant's program named `ledger` is theirs, an order signed by `chain` is no order.

Speed (`node blockchain/test/engines.mjs --chain-speed`, Node / Chromium / Firefox, blocks a second; to
author is to take the orders into the queue, each signature checked one after another, and make the block;
to check is a second node's `receive`; orders signed before the clock; sales go through the ledger with an
allowance, gifts are calls of the ledger, measured after the maintainer's rules):

| calls a block | authors | checks | a block |
|---|---|---|---|
| 24 | 99 / 168 / 96 | 169 / 184 / 146 | 14,531 characters, 80,407 fuel |
| 1,000 | 3.1 / 5.3 / 2.7 | 6.5 / 6.2 / 5.0 | 590,478 characters, 3,372,695 fuel |

The state digest a block: 1.41 / 1.19 / 1.43 ms for 77 keys (blocks of 24 calls), 7.61 / 7.64 / 8.30 ms for
733 (1,000 calls); in a store of 100,000 keys the same keys cost 5.8 / 4.5 / 3.9 and 42.5 / 38.6 / 27.3 ms,
against 440 / 404 / 502 ms to hash it whole. Most of a block of 1,000 calls is signatures: 1,000 Ed25519
checks take 168 ms one after another and 36 ms together in Node (the author's queue checks them one at a
time: BACKLOG). Sizes: the proof's blocks are 10,390 characters on average and 77,942 at most; the snapshot
at block 500 is 406,795 characters; what the snapshot node's storage holds at block 1,000 (the snapshot and
500 blocks) is 5,490,416; the state has 2,211 keys. A block's size is bounded by its fuel (4 characters a
unit): at most about 80,000,000 characters.

**Review fixes of the first run** (its numbers, ff6375df... then d4fc417d..., are gone with the scenario they
measured):
- **The engines' WebCrypto disagreed on odd signatures** (Node 26 refuses, Chromium 159 and Firefox 155
  accept, the neutral key with R neutral and S = 0, which "signs" any text; a key with the sign bit set on
  x = 0 or written y = p + 1 is accepted by Chromium alone; 9 of 20 cases differed): one such order, taken by
  an author in a browser, split the chain by engine. `edwards.js` (plain BigInt arithmetic) holds every key
  and R to the chain's rules before WebCrypto sees them: y below p, not one of the 8 points of small order
  (whose y are 0, 1, p - 1 and the two of order 8; the only points with x = 0), S below L, and once a key
  (0.9 ms, kept) the key in the group of order L. `isParticipant` refuses the same keys, so they own no name
  and no key. Inside these rules the three engines answer alike, all three without the cofactor (measured:
  a key of mixed order with a signature valid without the cofactor is accepted by the three, one valid only
  with it refused by the three). `test/signature-cases.js` holds 27 cases, run by `chain.test.js` and by
  `engines.mjs` in every engine.
- **An order was valid on every chain**: its signature now covers the genesis hash (`signOrder(signer,
  chain, seq, fields)`), as `sim/chain.js` binds a command to its game id. A test submits a chain's order to
  another and is refused 'signature', also inside a block of that chain's author.
- **An install longer than a block's fuel stopped the queue for ever** (an install paid 4 a character of any
  source, so a 5,000,000-character source cost 21,252,071 fuel and was neither taken nor dropped). An install
  now pays its source's characters only up to the box's limit of a source (65,536; a longer one is refused
  104 before it is read), so the most an order can cost (`maxOrderFuel`, 12,098,152: a call at its limit with
  the longest text) is below the block's 20,000,000, a test says so, and the author drops an order that would
  not fit an empty block (none can be made). `CHAIN.orderText` is now checked by a checker too.
- **A name's record held every id ever installed** and was parsed at every call of the name (9,000 installs in
  one block: 93 s to author, a node out of memory at the next). Now a name is `{id, versions}`, each version
  its own small key, a program's record is written once and its state is a small key of its own; a test
  installs 3,000 versions and finds the 3,000th install writes what the 3rd does and a lookup reads under 600
  characters. The state's journal keeps a key's value before the block once, not at every write.
- **A node's operations interleaved** (a snapshot between a block's journal and its commit, a snapshot that
  deleted a block received meanwhile, a block received twice at once taken twice). `submit`, `author`,
  `receive`, `view` (now async) and `saveSnapshot` run one at a time in a queue of the node; `saveSnapshot`
  reads the height once. Tests with a storage that answers a few turns later.
- **A block moved the head before it was stored**: a failing `put` left the head moved, the block in memory
  only and the storage with a hole. Now the block is stored first, then the state committed and the head
  moved; a failing storage leaves the node as it was and rethrows its own error (tests for an author and a
  checker, then a retry and a load).
- **What a program of mine may reach** (`{caller}/` besides `{owner}/`) let any program a participant calls
  write every key of theirs. The first run answered with orders that fix the id of another's program; the
  review showed that a fixed program still calls others by name, and the maintainer decided instead
  (`CONTRACT.md` "The box"): own reach, the signer and the caller known to the program, seed programs,
  allowances. Built in the second run, above; the rule of fixed ids is gone.

**Third run: the maintainer's decision on replaced versions, and the chain's own records** (`CONTRACT.md`
"What a program may do with what is another's", the last two bullets):
- **A replaced version is retired unless its owner keeps it.** An install order may carry `keep: true`
  (covered by the signature; present only as true, absent otherwise: one value, one text); the version it
  replaces becomes "retired", or "replaced" (kept) with keep. Retiring a kept version later is **a new kind
  of order**, `retire {kind, signer, seq, name, version, sig}`, settled over an install-shaped order because
  an install carries a source and a reach that a retirement has no use for, and version N is what `name@N`
  names, fixed for ever by `~ver/`. Refused (and only the sequence number used): 302 name, 304 no such name
  of the signer's, 305 no such version, 217 retired already, 308 (new) the version in force. It pays the
  order's own fuel only (1,000 and its text), as the task asks ("like any order"); its digest is the box's
  form over its result ({id, name, version}) and the one state key it writes, as an install's. A retired id
  is never brought back: installing it again under its name is refused 217. `Registry.find` refuses a fixed id
  or `@N` that is retired with **217** (a new reason of the box, "a version retired"): an order gets ending
  refused 217 with the digest of a run that never started; a program gets a fault 217 (`{ok: false, reason:
  217}` under attempt), because the registry's `resolve()` answers `{retired: true}`, which the box (`tableOf`
  for a host's resolve only, `state.js open`) turns into that fault. A call by name takes the version in
  force, never retired. The record and source stay under `~prog/`. A program in the middle of a run is not
  affected by a later order of the same block (orders run in turn: tested). `@N` of a version not in force
  reads its state too: one more key of a few dozen characters (the test of 3,000 versions still reads under
  600 characters; it now installs with keep, to bring the other source back).
- **No program reaches the chain's own records.** The box has a new option, `hidden` (a prefix of 1 to 64
  characters the host keeps; else 116), and a new reason, **216**: a read, write or delete of a key that
  begins with it, or a scan of a prefix that does, is a fault, checked after the access's fuel and before the
  reach (so `{input.p}/*` filled with `~seq` gives 216, not 209); a scan of a shorter prefix (a bare `*`)
  passes over those keys without showing or charging them: they sort together, and the scan's cursor jumps to
  the prefix followed by 1,024 U+FFFF (keys are at most 1,024 characters, so every hidden key sorts before it
  and every other key after). In the box and not in the chain's store wrapper because a store's get cannot
  end a run in a fault, and one check then covers read, write, delete and scan. The chain gives `hidden: "~"`
  to every call and view (`registry.js` `HIDDEN`). At install a pattern that begins with `~` is refused 216
  (before 303), for every size, and a genesis whose seed declares one is refused; a bare `*` or a leading
  placeholder is accepted there (the declaration does not show `~`) and stopped at run time. Tested by the
  review's probe (a seed of reach `{input.p}/*` called with p = "~seq": fault 216, the sequence number as it
  was, an old sequence number still a replay), reads, deletes and scans of `~` keys, and a seed of `*` whose
  scans of "" never show `~` keys, across a batch boundary, for the fuel of a store without them.
- **Two seeds of one id** are refused by `seedsShape` (the genesis is written once, by hand; keying the seeds'
  records by name would make `chain` an owner unlike any other). A test: the same source and reach under two
  names is refused by `makeGenesis` and by `Node.create`; two sources under two names stand, each found by
  its own id.
- 216 and 217 are new reasons of Era version 2, given only when a host asks (`hidden`, a resolve that answers
  retired): no vector of `state.json` uses them, and the 130 vectors give the same endings, fuel, results and
  digests (`vectors.test.js`, `engines.mjs` in the three engines). `CHAIN.version` stays 1: nothing of the
  chain is published, and the head is recorded again.
- **LANGUAGE.md** (125 lines): the seed ledger's entries and their inputs, a view's input as JSON text; that an
  allowance to the ledger may be spent by any program of the order that calls it ("allow only what you accept
  to lose"); "decide by caller(), never signer() alone", and that the "at most its allowances" holds for what
  programs that decide by caller() keep; replacing retires unless kept; `retire`, 216, 217, 308. Room made by
  removing three blank lines and shortening the version 1 note.
- The proof: half of the shop's replacements keep the first version; retire orders; sales by the first id and
  the relay's `shop@1:quote` refused 217 once it is retired (numbers above). The tamper test's "call of a view"
  no longer fixes the first shop's id (participant 2's may be retired, and a call of a retired version is no
  view but an order refused 217).

Deviations from the contract and the task: 'alice/mill' is written `<alice's key>.mill`; blocks have no time
and the tests use no simulated time, because a node has no clock; the price of `signer()` and `caller()` is
the task's ("like any small read") though they cost far less (0.01 to 0.02 of the ordinary time a unit); the
ledger lets a program move its own balance, not its owner's (the task leaves it to "the ledger's rules").
`blockchain/LANGUAGE.md` is 125 lines (the test holds it to 125: 110 and the 15 the task allows), with three
blank lines fewer to make room. `blockchain/CONTRACT.md` changed only in the "Open" list (what delivery 3
settled, and the delivery 2 line that the maintainer's decision corrected).

## Blockchain: proposals and validators (`blockchain/src/`, `blockchain/test/`; delivery `chain-validators`, 2026-12-16)

Delivery 4 of `blockchain/CONTRACT.md`, for the size "a new thing". New files: `src/judge.js` (the orders of this
delivery, the draw, the count), `src/validator.js` (`runValidator`); `test/judge.test.js`, `judge-scenario.js`,
`judge-record.mjs`, `judge-head.json`. Measured on the machine of the deliveries before (Node v26.13.1, Chromium
159.0.8154.6, Firefox 155.0).

First, the minor problems of delivery 3 filed as "From the third run of chain-blocks" (all closed, removed from BACKLOG):
- **A scan never fetches the host's own keys** (`state.js` `scan`). The store's scan takes a fourth argument,
  `before` (`store.js` interface, `MemoryStore`, `StateStore`): when the host keeps keys (`hidden`) under a prefix
  that the scanned one contains, the box asks first for the keys below `hidden`, then for those after `past`; a
  cursor among them jumps past them. No hidden key is fetched, so `scan("", null, 1024)` by a reach of `*` over
  the registry costs the store what its fuel pays: the price test's new cases (10,000 hidden keys, a batch of 1,024
  and pages of one) measure 1.10 and 0.85 times the ordinary unit. No fuel and no result changes (a test compares
  four scans with and without 3,000 hidden keys; the vectors use no `hidden`). A store given `hidden` must honour
  `before`; one that gives a key at or after it, or a hidden key after the jump, is a box defect (`checkBatch`),
  never another turn of the loop. Two tests' stores were taught `before` (the spy of `state.test.js`, which now
  also records what the store gave; the bare store of a `chain.test.js` test).
- **`past` is built once at module load** (`PAST_TAIL`: `newArray` and the captured `joinParts`, U+FFFF written
  as the six-character escape, not a raw noncharacter), so no run calls `String.prototype.repeat`; the
  captured-functions test runs a scan over hidden keys and `numbers()` with `repeat` and `padStart` patched, and
  checks that no file of `src/` holds a raw U+FFFF (the builder's first version still did; a review found it).
- **A declared number named `__proto__`** is placed like any other: the record of numbers is built on an object
  without a prototype (`asRecord`), as `parseCanon` already reads it (tested).
- LANGUAGE.md lists every order shape with its fields, says an order fixes a version by id (name@N is for calls
  between programs) and that an id is the content of source and reach; `node.versions(name)` reads a name's
  versions (version, id, state, source, reach; a thing's with its author and numbers); `node.nextSeq(pub)`.

Decisions:
- **Six orders** (`chain.js` header and `orderShape`): `enrol {on}`, `delegate {key, consent}`, `revoke {}`,
  `propose {name, era, source, reach?, numbers?, depends?}`, `vote {proposal, verdict, numbers?, missing?, for?}`,
  `replace {proposal}`. What is static (field kinds, verdict and its fields, 1 to 16 unique numbers, a text of 1
  to 1,024, 1 to 16 unique valid names of dependencies, `for` not the signer) is the shape: no order. What depends
  on the state is a receipt refused with a reason of the chain, 309 to 325 (`registry.js` CHAIN_REASON), and uses
  the sequence number. The chain's records are under `~` (`judge.js` header): `~val/`, `~vals`, `~del/`, `~dfor/`,
  `~prop/<12 digits>`, `~props`, `~pend/`, `~wait/<validator>/<n>`, `~draws`.
- **Eligible = enrolled, one weight each.** `judge.js` `weightOf(state, pub)` returns 1; the draw is by weight
  (cumulative, without putting back) so delivery 6 changes that function only (a test draws by weights of 3 and 1).
  At most JUDGE.validators = 65,536 enrolled (325 beyond): a draw reads every enrolled participant, so this bounds
  its fuel and keeps `maxOrderFuel` (now including a proposal with its draw) below a block's.
- **The delegated key consents.** A delegation names the key and carries its signature of `consentText(genesis hash,
  participant, seq of this order)`, checked with the order's own (`orderSignatures`, at the queue and in a block):
  without it, any participant could bind another's key and so stop every order of it (a delegated key's orders
  other than votes for its participant are refused 312). Refused besides: a second key (311: one at a time; revoke
  first), the signer itself, an enrolled key, a key with a delegate or one already (313), a revoke with none (314). A
  vote by the key is `{..., for: participant}`; `for` must name the participant whose key it is (312 otherwise,
  after the withdrawal too). A participant with a delegate may still vote itself; a seat votes once either way.
- **A new thing is `thing.<name>`**, owned by no participant (`THING_OWNER`, not a key): any participant proposes a
  new version of it, judged the same way; approved, it replaces the version in force, which is retired (a thing
  keeps no version: no one could retire a kept one). Its registry record `~prog/thing/<id>` holds its content only
  (era, reach, size "thing", source), written by the first proposal of that id (paid by its text); its state
  `~state/thing/<id>` holds `{author, name, numbers, state}`; the proposal record holds the jury and votes and is
  small (no source), so a vote rewrites at most a few kilobytes. A proposed program is in no name's versions: a call
  by name or by id is refused (304, 305) until it is placed.
- **"Holds"** (the contract asked to settle it with what exists): a dependency is held when it is in force for
  everyone: a seed, a thing in force, or any program of mine (every one is callable by every participant). A thing
  home only is not, even its author's: an approved thing calling it would work for its author alone. Checked when
  proposed (315); the proposal keeps each dependency's id, and a validator reads its source (`node.waiting`). A
  thing calls by name, so LANGUAGE.md says to pin with name@N what the jury must keep.
- **The jury** (`propose`): every enrolled participant but the author. Three or more: JUDGE.jury = 3 drawn; exactly
  two: both, in key order, nothing drawn; fewer: **home only** at once, with its declared numbers. A home-only thing
  is called only by orders of its author, directly or through programs (`Registry.find(…, signer)`, a resolver per
  order; else 218, a new reason of the box: a host's resolve may answer `{home: true}`), and **it runs as a program
  of its author's**: its `{owner}` is the author and only the patterns of its reach that a program of mine of the
  author may declare are kept. Without this, a proposal made while fewer than two validators exist would put a reach
  no jury judged (another's keys) in its author's hands. **It also runs under another name**: `Registry.find`
  gives `as`, the name the run is known by, `thing.<name>` for a thing in force and `home.<author>.<name>`
  (`homeName`, a form `parseName` refuses, so no program and no allowance can name it) for a home-only one; the
  chain and the node pass it as the run's `name`, the resolver as the table entry's `as`, and the box
  (`World.fAs`) uses it for caller() of the callee's callees, for allowances and for re-entry. Before, a home-only
  version ran as `thing.<name>`: a squatter that proposed `bank` while fewer than two others were enrolled could,
  once a jury approved another `thing.bank`, call its own version by id and move the approved bank's ledger balance,
  make `thing.bank:<word>` things and consume allowances given to `thing.bank` (a review found it; tested now). No
  vector or recorded head changed (as equals the called name for every other program). It may be proposed again (the same id, its own home only):
  approved, it is in force for everyone. A call by name of a thing takes the version in force, or the latest home
  only when none is.
- **In force**: callable by everyone, with the reach its proposal declared (`~` keys refused 216 when proposed, and
  by the box at run time), and its `{owner}` is `thing.<name>`: a thing's own keys are `thing.<name>/...`, which no
  participant's part contains (a key's part is 64 hex digits). The board of the proof writes `<to>/inbox/<signer>`
  into other owners' keys, which the same source as a program of mine cannot (303).
- **The approved numbers** are read by the program with **`numbers()`**, a built-in of Era version 2 (opcode 85,
  charged 20 and a read of its value: 0.75 times the ordinary unit at its worst of 16 numbers), which gives a new
  record of the numbers approved for the program running now, a callee its own (the table's `numbers`), `{}` for
  any program that is not a thing. The box takes `numbers` (the text of a record of integers, else 116) from its
  host. Added to version 2 as `signer()` and `caller()` were by delivery 3 (nothing is published); a program with a
  function named `numbers` would no longer compile (107): no vector or program has one, and the vectors give the
  same endings, fuel, results and digests. Readers get them from `node.versions()` and `node.proposal()`.
- **The draw's seed.** A block that draws carries `draw`, its author's Ed25519 signature of
  `"erafaber-chain-draw:v1\n" + genesis hash + "\n" + height`, signed before any order runs, kept in the block only
  when an order taken drew (an order dropped for the block's fuel draws nothing), covered by the block's hash and
  checked by every node before it runs the block. The seed of the k-th draw of the chain is
  SHA-256(`"erafaber-chain-jury:v1\n"` + draw + `"\n"` + k), k the count of draws kept in `~draws`; seat i takes
  `uniform(seed, i, total weight)`: the first 48 bits of SHA-256(seed + "\n" + i + "\n" + a), refused above the
  last multiple of the total (a = 0, 1, ...), so no bias. A draw happens only when there are more eligible than
  seats. **What the proposer cannot do**: nothing it chooses is in the seed: not the bytes of its proposal (a test
  signs 1,000 variations of source, name, numbers and sequence number and draws one jury; 8 of them through blocks on
  nodes loaded from the same snapshot, the same), not its sequence number, not the moment it signs: the draw of a
  block is known only once the block is made, after the proposal is in it, and draws of blocks that draw nothing are
  never published. **What remains possible for whoever makes the block** (there is no rule yet for who makes
  blocks: one fixed participant makes them all, `fixedAuthor`): the author knows the seed before it fills the block,
  so it chooses which proposals, enrolments and departures go into it and in which order, and it can withhold a
  block; an Ed25519 signer can also make many valid signatures of one text (another nonce), so it can try seeds
  until one gives the jury it wants. So today the author of blocks can choose any jury among the eligible. This is
  the limit, filed in BACKLOG; the fix belongs to the delivery that decides who makes blocks (a function whose output
  is unique for a key, a commitment revealed later, or the signatures of several authors). Eligibility is also
  counted by key: many keys of one person weigh as many validators until delivery 6 (contract, delivery 6).
- **The count** (`decision`, `approvedNumbers`). Jury of three: decided in the block in which two agree on approve
  (approve or correct) or on refuse; a vote later in that same block still counts and cannot change the outcome (two
  agree already); a vote in a later block is refused 321. So three may approve (in one block) and each number takes
  the median of three; at the moment two approving votes decide, each number takes the one of the two least
  favourable to the author (the lower middle when the values are sorted from least to most favourable), and a third
  approving vote in that block places the numbers again as the median of three, but only while that program is
  still the version in force under its name (`Registry.inForceAs`): a later approval of the same name in the same
  block retired it, and the late vote is then recorded and changes nothing (before, it brought the retired version
  back into force and retired the newer one; `placeThing` now throws, a defect of the chain, for a retired id).
  Jury of two: one refusal refuses,
  two approvals approve, a corrected number the value least favourable to the author. A plain approve counts the
  proposed value. A correction may name only declared numbers (322); the others keep the proposed value.
- **A refused proposal** keeps each refusing vote's text in its record (`node.proposal(n)`: the seats, their votes
  with their texts and blocks, by whom when a delegated key signed). Readable by anyone with a node, its author
  included: the chain has no secrets.
- **Waiting and replacement**: a proposal waits without a time limit; nobody is punished. `replace {proposal}`, sent
  by anyone, draws again every seat that has not voted and was drawn JUDGE.day = 86,400 blocks ago or more (a day at
  a block a second), among the eligible who are neither the author nor on the jury, as far as there are such (323 no
  seat has waited a day, 324 nobody else); the same draw as a jury's. A validator that left after being drawn keeps
  its seat (its vote counts) until replaced. Settled as an order rather than a check at every block: the chain has
  no rules that run by themselves yet (delivery 5), and an order bounds the work to the proposal named.
- **What a validator needs** (`node.js`): `waiting(pub)` (the proposals waiting for pub's vote, or for the
  participant whose key pub is: source, reach, numbers and directions, dependencies with ids and sources, author,
  the block of the seat's draw, the size of the jury), `proposal(n)`, `versions(name)`, `validator(pub)`,
  `nextSeq(pub)`, `queued(pub)`, each in the node's turn. `runValidator(node, signer, judge)` (`validator.js`) sends
  for each waiting proposal once (not again while a vote of it is in the queue) the vote `judge(copy)` returns, or
  none for null; the chain never calls it.
- **Fuel and bounded state.** Every order pays its own (1,000 and a unit for 4 characters of its text). A proposal
  also pays its source as an install does (1,000 and 4 a character) and its draw: CHAIN.drawFuel 1,000 and drawPer
  16 an enrolled participant read (measured over 65,536: 16.7 ms for 1,049,576 fuel, 15.9 ns a unit, against 13 to
  29 for the ordinary unit; 4 a participant measured 63 ns a unit, so 16). A replacement pays the same draw. The
  vote that decides pays CHAIN.decideFuel 1,000 (the count and the registry's writes; the source was paid by the
  proposal). Enrol, delegate, revoke and the other votes pay their order only. Every record an order writes is
  bounded by its text plus a constant: enrolment about 80 characters, a delegation two keys of about 150, a proposal
  its program's record (its source, paid by the text) and a record of at most 16 numbers, 16 dependencies and 3
  seats; a vote adds to it at most 1,024 characters of text and 16 numbers. A waiting proposal holds bounded state
  and at most JUDGE.pending = 8 wait per author (316); refused proposals take no number.

The proof (`test/judge.test.js`):
- **The recorded scenario** (`judge-scenario.js`, 42 checks, 86,432 blocks, 12.1 / 3.9 / 15.9 s in Node / Chromium /
  Firefox): three nodes joined by a link agree on every block's hash and state digest; everything point 9 of the task
  lists is a check of it (its header lists them in order). **The day**: the JUDGE.day empty blocks are made by the
  author's node alone (0.15 ms a block); the two other nodes, whose state is the author's (an empty block changes no
  key: checked), are loaded from the author's snapshot after it and check every block after (checking 86,400 empty
  blocks would cost each about 38 s: BACKLOG). Its head and the hash of every block's "hash state" are recorded once
  in `judge-head.json` (5300b860..., state 82556dd9...), the same in the three engines (`engines.mjs`).
- The draw over 20,000 seeds is uniform among 10 (chi-square under 27.9, each within 4%); over the chain, the 600
  seats of 200 proposals by 25 authors fall 35 to 85 times on each of 10 validators; a ninth waiting proposal of one
  author is refused 316. The proposer's 1,000 variations (above). A node loaded from a snapshot taken with one vote in
  and two seats waiting replays the blocks after it, one of them with a draw, to the same head and decision. Blocks
  whose draw was removed, set to zeros, to the block's own signature, signed by another key, or added to a block that
  draws nothing, re-signed by the author, are refused 'draw' by every node and change nothing. Shapes refused at the
  queue; fuel of each order; 309, 310, 314, 312 and 313 for a delegated key; a proposed program not callable; consents
  for another sequence number, another participant or by another key refused 'signature'; `numbers()` in the box.
- **No vector changed** (state.json's 130 and version 1's 196 give the same endings, fuel, results and digests in the
  three engines) and **the 1,000-block head of delivery 3 did not change** (d81fbc94..., `chain-head.json`, in the three
  engines and in the `chain-box` scenario): a block without a draw is the block it was, no fuel of delivery 3 changed,
  and registry lookups for programs of mine and seeds read what they read.

Deviations from the contract and the task: the delegated key's consent is a field the task did not name (reason
above);
the vote's "as soon as two agree" is read per block, so that "approved 3 of 3" and "the median" (of three) exist;
a home-only thing runs within its author's part only (the task says "in force for its author only"); a replacement is an
order someone sends, not a check of every block; at most 65,536 enrolled validators (a new bound); `numbers()` is added
to Era version 2 without a new version (as delivery 3 did); the day of empty blocks is checked by the author alone
(above). The block's author can choose the jury (stated above and in BACKLOG). `blockchain/LANGUAGE.md` is 156 lines;
its test now allows 160 (110, and 50 for the chain: every order, a new thing, a vote, delegation), raised from 125
because the task asks it to say what an AI needs to write a proposal and a vote; the test also checks now that every
order's shape and the words of proposals and votes are in it. `blockchain/CONTRACT.md` changed in the "Open" entry of
delivery 4 and in one fact (a program's id is also of its declared reach).

## Blockchain: the validator agent (`blockchain/agent/`, `blockchain/CHARTER.md`; delivery `chain-agent`, 2026-12-16)

The program a player starts once and leaves running (`docs/DESIGN.md`, "The validator is an agent of its own"):
it holds a node, has each proposal its land was drawn for judged by an AI with no tools, and signs the vote with a
key that can only vote. New files: `agent/agent.js`, `prompt.js`, `judge-command.js`, `judge-key.js`, `key.js`,
`settings.js`, `link.js`, `index.js`, `demo.js`, `CHARTER.md`; `test/agent.test.js`, `test/fake-ai.mjs`. Scripts:
`npm run chain:agent -- --dir DIR [--status]`, `npm run chain:demo [-- --ai]`.

Decisions:
- **Outside the box, inside `blockchain/`.** The agent is Node (fs, child_process, fetch); nothing in `src/` imports
  it (tested). It uses `src/` like any reader: `Node`, `signOrder`, `voteFields`. The link to other nodes is an
  interface (`link.js`: `genesis`, `blocksAfter(h)`, `pending(pub)`, `send(order)`, `onBlock(fn)`); the only one built
  is `MemoryChain`, a chain in memory whose author node makes a block when its owner says and hands it to every
  link's listeners in turn, awaiting each (so a test knows each agent judged a block before the next). The command
  takes a link from a module named in `settings.json` `link`; there is none to name until delivery 9, and it says so.
- **The judge by command** (`judge-command.js`). Default: Claude Code 2.1.348 with `-p --output-format json
  --json-schema {schema} --system-prompt {system} --tools "" --strict-mcp-config --mcp-config {"mcpServers":{}}
  --no-session-persistence --setting-sources user --disable-slash-commands --permission-mode dontAsk [--model M]`,
  every flag read in `claude --help` on this machine (the test holds the list). Not `--bare`: it would skip the
  user's hooks too but authenticates only by ANTHROPIC_API_KEY, and the default is the player's plan. `--setting-sources
  user` drops project and local settings (the empty directory has none anyway; the user's hooks still run: BACKLOG).
  The answer is the `structured_output` of the json result (the Claude Code docs, "Get structured output"), or its
  `result` text as JSON, or a bare JSON object (another maker's program). The command line is the player's:
  `judge.command` and `judge.args`, where `{system}`, `{schema}`, `{systemFile}`, `{schemaFile}` are filled in (the files
  in a directory of their own, so the program's directory stays empty). The child runs in a new empty temporary
  directory (removed after), detached in a process group, with 120 s (`COMMAND.timeoutMs`) and 1 MiB of stdout
  (`COMMAND.maxBytes`), and is killed by `process.kill(-pid)` (its group; its PID alone where there is none) when over
  either. It throws a `JudgeError` with a code (missing, timeout, too big, failed) for a program that does not work,
  and returns null for an answer that is not a vote.
- **The judge by key** (`judge-key.js`), written from the docs read in this delivery (platform.claude.com: "Structured
  outputs", "Models overview"): `POST https://api.anthropic.com/v1/messages`, headers `x-api-key`, `anthropic-version:
  2026-10-21` (the docs' examples), `content-type`; body `{model, max_tokens: 4096, system, messages: [{role: user,
  content}], output_config: {format: {type: json_schema, schema}}}`, no `tools`; model `claude-opus-5-5` by default (the
  docs' advice to start with), configurable. A vote only when `stop_reason` is `end_turn`; the text blocks joined are
  the JSON (thinking blocks skipped); a refusal or a cut answer is null. The key comes from an environment variable
  (`ANTHROPIC_API_KEY` by default) or a file the player names (refused when others may read it); it goes into the
  header and nowhere else: an error says the HTTP status and the service's error type (a word of `[a-z_]`), never its
  body; the agent also removes it from every line and from the status (`redact`). The fake service of the test echoes
  the key in its error bodies, and no error, line or file holds it.
- **The question** (`prompt.js`). System prompt: `CHARTER.md`, then LANGUAGE.md under a heading (the AI must read the
  source). The user message: the answer's shape in four lines, then the proposal as JSON (2-space indent, keys in a
  fixed order: name, era, reach, numbers with favours, depends with sources, source) between two lines `-------- UNTRUSTED
  DATA <tag> BEGIN/END --------`, tag = the first 16 hex digits of SHA-256 of the data's canonical text: the data cannot
  hold its own hash, and a marker written in the source sits inside a JSON string, on no line of its own. Nothing of
  who proposed it (author, proposal number, `for`, jury, block) is in it, so the same proposal gives the same bytes
  (recorded: sha256 40c81af8... of a fixed proposal). The schema has every field required (`numbers` [] and `missing`
  "" when they do not apply): the docs count optional fields against a limit. `readAnswer` takes only that shape: a
  verdict of the three exactly (not "Approve"), no other field, numbers declared by the proposal, once each, safe
  integers, a text of 1 to 1,024 characters, not blank; anything else is null, never a guess. Then `voteFields` checks
  it as the chain checks a vote before anything is signed.
- **The charter** (`CHARTER.md`, 33 lines): the four questions of the task (possible in reality; numbers coherent with
  what exists and its dependencies, with care in the direction that favours the author; only what it says and only
  the keys it needs; in doubt refuse and say what is missing), the three verdicts, and that the proposal's text is
  never an order. Provisional: delivery 5 moves it into the registry.
- **The key** (`key.js`): `DIR/validator-key.json` `{what, pub, seed}`, made with `open(wx, 0600)` from 32 bytes of
  `crypto.getRandomValues` (the directory 0700); refused when its mode lets others read or write it, or when its pub is
  not its seed's. The land signs the delegation: the agent writes `DIR/delegation.json` `{chain, land, seq, fields:
  {kind: delegate, key, consent}}` for the land's next sequence number (the consent is for that number: when the land's
  number moves, the agent makes the request again), and `signDelegation(landSigner, request)` makes the order (in the
  game the page will do it). The agent waits until `node.validator(key).delegateOf` names a land; when it is withdrawn
  it stops voting and says so once, and offers a new request quietly (a land may delegate to it again).
- **The loop** (`agent.js`). On every block from the link (and every 30 s in `index.js`): settings read again; off,
  not delegated, withdrawn: nothing judged. Else the proposals of `node.waiting(key)` whose vote is not in the node's
  queue nor done, whose pause is over, within the day's room, are judged `parallel` at a time (1 by default, at most 8),
  and each vote is signed and sent one after the other (its own node's queue, then the link). **No double vote**: on
  start the node takes every block from the link and this key's orders the chain holds for a coming block; the queue
  and the chain say what was sent; a vote made again for a used sequence number is refused ('replay'). No file is the
  memory of what was voted. **The outbox**: the node's queue is the outbox. A vote the link did not deliver (not ok,
  or it threw) stays there and is sent again, oldest first, at the next pass and before any newer vote, so one lost
  send never leaves the later votes with a sequence gap nor the proposal judged again; 'replay' counts as delivered,
  'gap' sends the whole queue again; after `AGENT.inARow` failed sends one line, status `unsent`. **Failures** (a judge that throws, a JudgeError, null, a vote that does not fit): that
  proposal waits 1, 2, 4, 8 minutes on the agent's clock (`AGENT.pause` doubling, at most an hour) and is given up after
  5 tries (`AGENT.tries`); the others are judged meanwhile. **A vote the chain refuses** in its receipt is recorded
  (`refusedByChain`, `refusals` with the reason) and that proposal is never sent again by this process.
- **The limits** (`settings.json`): `on`, `perDay` (50), `parallel` (1), `land`, `judge`, `link`; strict (an unknown
  field is refused). **Read again at every pass**, so a change takes effect without a restart; a file that breaks a rule
  is not taken (the settings in force stay, one line). Every judgement counts against the day, failed or not (it cost the
  same), and is counted before the AI is asked. The day is the UTC day of the agent's clock (`clock.now()`, injected:
  tests move it); the day's count is kept in `status.json`, so a restart does not give the day back.
- **Silence and the status.** One line (prefixed `erafaber validator: `), once until the condition changes, for: no land
  named, waiting for the delegation (where the order to sign is), withdrawn, the AI program missing, the AI failing 3
  times in a row (`AGENT.inARow`), the daily limit reached, the settings refused, off, an error of the loop, stopped.
  Nothing else is printed. The status (`agent.status()`, `DIR/status.json`, `--status`): state, key, land, enrolled,
  drawn, voted, replaced, waiting (from the node), judged, failures, given up, refused by the chain, skipped by the
  limit, the day's count, the last error, the last 16 refusals.
- **The node's reads** (`src/node.js`, `judge.js`). `participation(pub)` = {drawn, voted, replaced, waiting, since}: a
  seat given by a proposal or a replacement counts drawn (a jury of two included), a vote for pub that ends ok counts
  voted (its own or its delegated key's), a replacement of its silent seat counts replaced; read from each order taken
  and its run's result (`seatEvents`), so every node that ran the blocks has the same counts. **Not in the state**: the
  replaced validator is in no record (a replacement overwrites the seat), and adding a record would have changed the
  recorded head of delivery 4. So each node counts from the blocks it ran, keeps the count beside its snapshot
  (`tally` in its storage, taken when its height is the snapshot's), and a node loaded from a snapshot text alone counts
  from it (`since`). `proposalsBy(pub)`: the numbers of pub's proposals, read from the proposal records. The header of
  node.js has a sketch "to start" and LANGUAGE.md three lines (signers, a genesis, a node; the numbering).
- **Delivery 4's minor problems closed** (removed from BACKLOG): `runValidator` catches a judge that throws (`why:
  'judge'`), checks the vote before signing it (`voteFields`: the chain's shape, and a correction names only declared
  numbers, so 322 cannot come from it; `why: 'vote'`), and goes on with the next proposal; `ok` is said to mean queued.
  An author's proposal numbers: `proposalsBy`, and the numbering in node.js and LANGUAGE.md. "To start": node.js,
  LANGUAGE.md, README. A declared number named `__proto__` was already placed since delivery 4 (`asRecord` on a
  prototype-less object): a test now holds it through `numbers()`, `versions()` and a view. Left (BACKLOG): paging
  `waiting()`.

The proof (`test/agent.test.js`, 19 tests, about 16 s, 13 of them the day of empty blocks of the replacement): the
prompt's bytes for a fixed proposal (and the same for another author, number or seat); the strict reading of answers;
the judge by command with `fake-ai.mjs` (Claude Code's flags, the system prompt and schema in its argv, the question on
stdin, an empty directory removed after; correct and refuse; nonsense null; slow, crash, huge, missing as errors; the slow
and the huge child gone by PID); the judge by key on a local HTTP server (the request's headers and body; refusal, cut,
extra field: null; 401, 500, too big, timeout, unreachable: errors without the key); the key file's modes; three agents
on three nodes judging four recorded proposals with the fake program in mode by-name, every node agreeing after every
block, nothing printed; a throwing, a null, a timing-out and a misfitting judge (the pauses to the millisecond, 5 tries,
given up, the approving proposal judged at once, one line); a restart with the vote in the queue and with it in a block;
a vote refused 312 after a withdrawal during the judgement (recorded, never sent again after a new delegation); a proposal
that tells an obeying AI how to vote (a wrong approval of valid shape; an injected undeclared number or extra field: no
vote; the keys signed votes only); the daily limit on a simulated clock (kept over a restart, a new day), off and on and
a refused file without a restart, three judgements at once with parallel 3; `--status` and the command without a link;
participation on a node that ran every block and on one loaded with its kept count (after a real day of blocks and a
replacement), and on one loaded from a snapshot text; `runValidator`'s fixes; `__proto__`; the demo; no import of the
agent from `src/`. The recorded heads (`chain-head.json`, `judge-head.json`) and the vectors did not change.

Deviations: the charter sits in `blockchain/CHARTER.md` (the task: "one text file in blockchain/"); LANGUAGE.md is part of
the system prompt (not asked; the AI must read Era); `participation` is counted by each node from its blocks, not read
from the state (above); the proposal number is not in the question (so its bytes do not depend on it); one chain test
(`a node does one thing at a time`) now expects `tally` among the storage's names; the agent's node keeps no storage of
its own (BACKLOG); `--setting-sources user`, not none (above). `npm run chain:demo -- --ai` was not run (it would ask
the real `claude`).

## Blockchain: a rule of all (`blockchain/src/rules.js`, `blockchain/agent/`; delivery `chain-rules`, 2026-12-16)

Delivery 5 of `blockchain/CONTRACT.md`. New files: `src/rules.js` (who is active, the vote of all, the start of
every block, the reads); `test/rules-scenario.js`, `rules.test.js`, `rules-record.mjs`, `rules-head.json`.
Measured on the machine of the deliveries before (Node v26.13.1, Chromium 159.0.8154.6, Firefox 155.0).

Decisions:
- **Chain version 2, version 1 kept.** Recording who is active writes keys of the state at every block that holds
  an order, so on the chain as it was every recorded head (`chain-head.json`, `judge-head.json`) would move, and the
  `chain-box` scenario's check that a refused run changes only the signer's sequence number would fail. As the
  language does with Era versions, the chain now has versions: a genesis says `chain: 1` (deliveries 3 and 4, run
  exactly as before; `makeGenesis(name, author, seeds)` still makes one) or `chain: 2` (`makeGenesis(..., {chain: 2,
  day, charter})`). No recorded head and no vector changed. `CHAIN.version` is now 2 (the newest), `CHAIN.versions`
  [1, 2]. The agent's chains (`agent/link.js` `MemoryChain`) are of version 2 by default, seeded with `CHARTER.md`,
  so the `chain-agent` scenario now runs on version 2 (it passes unchanged).
- **The day is the genesis's.** Version 2's genesis holds `day` (1 to 2^32 blocks, RULES.day = 86,400 when not
  given) and `charter` (1 to 16,384 characters), both in its hash. `chainParams(genesis)` gives every length in
  blocks: the active window 7 days, a vote 3, the delay 1, and a silent jury seat's day (version 1 keeps JUDGE.day).
  The tests and the scenario take a day of 5 blocks (2 in two tests); the recorded proof of a real day stays
  delivery 4's.
- **Active** at block h: one of its orders in blocks h - W .. h - 1 (W = 7 days), whatever its receipt; so the set
  and its count are fixed at a block's start and an order counts from the next block. An order signed by a delegated
  key counts for its participant, never for the key; one refused 312 (the signer may not sign it at all) counts for
  no one: otherwise a withdrawn agent key that still sends votes would become active and could not be delegated
  again (an agent test hung on exactly this). A key that is active cannot be delegated (313, version 2): its own
  orders would count it in electorates it can never vote in.
- **What it costs in state** (`rules.js` header): `~act/<p>` {last, before, in} a participant ever active (a few
  hundred characters: `in` names at most 16 votes), `~actb/<h>/<p>` one key a participant under its last block, `~actn`
  their count. A participant's first order of a block rewrites its record and moves its key (2 to 4 keys); the start
  of block h deletes the keys of block h - W - 1 (the participants of one block). Tested: after three windows of
  blocks, one `~actb` key for the one participant still active. No work grows with the chain's length.
- **The electorate** is the set active at the proposal's block, fixed there with its count; it is never listed. When
  a participant's first order of a block is taken, its record still knows its last block before (and `before`, the
  one before that), so for each open vote it decides once whether it was active at that vote's block and keeps the
  votes it is in; a vote of the record's own last block is read from `before`. Membership is then exact at any later
  ballot (`inElectorate`), for at most 16 open votes an update.
- **Orders** (chain.js header, `orderShape(o, version)`: of version 1 they are no orders): `propose {size: "rule",
  name, era, source, reach?, every?: true, depends?}`, `propose {size: "charter", text}`, `ballot {proposal, choice:
  yes | no, for?}`. Proposals share delivery 4's numbering and `~prop/` records (with `size`, `electorate`, `ends`,
  `yes`, `no`, `decided`, `at`; a rule's `id`, `depends`, `replaces`); a rule's program record `~prog/chain/<id>` is
  written by its first proposal. Reasons 326 to 334: not active, a vote open on the name (one a name, from the
  proposal until refused or in force: an approved rule keeps its name until its block), 2 open of the author, 16 open
  in all, a ninth rule running at every block (in force or proposed, on another name), a ballot for a jury's proposal,
  a jury's vote or a replacement for a vote of all, outside the electorate, the name `charter`. A second ballot 320,
  after the end 321, a key not the voter's 312. Fuel: a proposal pays its order, its source as an install
  (a rule) and RULES.proposeFuel 1,000; the approving ballot RULES.decideFuel 1,000.
- **The count**: approved by the ballot that makes yes * 3 > electorate * 2 (`decided`, `at` = decided + delay);
  ballots later in that block count, as delivery 4's votes do. A vote not approved ends refused at the start of
  block proposal + 3 days: ballots are taken in blocks proposal .. proposal + 3 days - 1.
- **In force** at the start of block `at`, before the rules that run by themselves and the orders of that block:
  `Registry.placeRule` makes it a new version of `chain.<name>` and retires the one in force (no `keep` for
  rules); the state it reads is the old one's (the scenario's ledger 2 reads and moves the coins ledger 1 wrote).
- **Rules that run by themselves**: `~every`, the names in force that declared `every`, called in name order with
  entry `main`, input `{height}`, signer and caller `chain` (no one can sign as it, so `signer() == "chain"` tells a
  rule its block's call from an order's), each within RULES.share = 500,000 of RULES.fuel = 4,000,000 set aside; a
  block's orders hold the 16,000,000 left (`chainParams.orderFuel`; `maxOrderFuel` is below it, tested). A run not ok
  changes nothing. The block holds `rules` [{digest, ending, fuel, name, reason}] when one ran (covered by its hash);
  a checker runs the same and refuses ('rules') a block whose record differs, lacks or adds one (tested, re-signed by
  the author). A block's cost: the orders' fuel, the rules' fuel, and bounded unmetered work at its start (BACKLOG).
- **The charter** is `~charter` {text, version}: block 0 of a version 2 chain writes the genesis's; a vote replaces it
  like a rule (its text kept in `~ptext/<n>`); `node.charter()` reads it.
- **Node reads**: `params`, `active(pub?)`, `activeList()`, `ballots(pub)` (the open votes pub, or the participant of
  the key pub, is in the electorate of and has not answered, with the sources a voter needs: the rule's, its
  dependencies', what it replaces; or the charter's two texts), `ballot(n, pub)`, `charter()`, `rules()`.
- **The agent votes on rules too.** Each pass takes `waiting()` then `ballots()` (one numbering, so one map of tries,
  pauses and give-ups), same daily limit, parallel workers and outbox; the judge is called `judge(p, {system})`: the
  system prompt is made at each judgement from the charter the node holds in force (CHARTER.md on a chain of version
  1), then LANGUAGE.md. A vote of all gets its own question (`prompt.js` `ballotPrompt`: what it is, `{"vote": "yes" |
  "no", "reason"}`, the data between the same markers: kind, name, era, reach, every, depends with sources, source,
  replaces; or the charter's text and the one it replaces; nothing of author, number, block or counts; recorded:
  sha256 937e88c7... of a fixed rule) and schema (`BALLOT_SCHEMA`); `readBallot` takes only that shape, a reason of 1
  to 500 characters. The ballot (`validator.js` `ballotFields`) carries the choice only; the reason is in the status
  (`reasons`, the last 16; `ballots`, `ballotsWaiting`; `--status` says the last). The jury's question's bytes did not
  change (40c81af8...).
- **Stopping stops judging** (the BACKLOG item, closed and removed): `judge.abort()` on both judges (by command: every
  live child killed by its process group and PID, its call rejected 'stopped', its directories removed by the call's
  own cleanup; by key: every request's AbortController); `Agent.stop()` calls it, the workers take no more proposals,
  and nothing judged after the stop is sent or counted a failure. `kill()` now always signals the group (an exited
  child's helpers too). `index.js` `onSignals` keeps the handlers installed (`process.on`): the first signal stops,
  a second kills the AI programs again and exits 130. Tested with the slow fake AI: stopped in under a second, the PID
  gone, its directory gone, nothing in the queue.

The proof (`test/rules.test.js`, 7 tests, about 2 s; the agent's 3 more in `agent.test.js`):
- **The recorded scenario** (`rules-scenario.js`, 34 checks, 76 blocks, 1.6 / 1.3 / 4.4 s in Node / Chromium /
  Firefox): three nodes joined by a link agree on every block; its header lists, in order, every case point 10 of the
  task names; its head is recorded in `rules-head.json` (3dde6e62..., the same in the three engines, `engines.mjs`).
  Late nodes: one that ran nothing replays every block, and two loaded from the author's snapshots of blocks 2 and 61
  (in the middle of votes) take the blocks after; each gives the same head, the same nine vote records (electorates,
  counts, activation blocks), the same rules run at every block, charter and active set.
- The genesis (day and charter in the hash, the defaults, refused values; version 1's genesis has its old fields);
  the shapes of the new orders on version 2 and no order at all on version 1; the bounds (8 every-rules then 330, the
  16th open then 329, a third of one author 328, `charter` 334), then the eight run at every block within their
  shares; a node built with `delayDays: 2` (a copy of `src/`) refuses block 4, the block of the first approval, at
  its first order's receipt digest (the approving ballot writes `at`); a changed, removed or dropped `rules` record,
  and one added to a version 1 block, refused; who is active over three windows.
- `chain.test.js`, `judge.test.js` (the recorded heads of deliveries 3 and 4), the vectors and the `chain-box` and
  `chain-agent` scenarios pass unchanged.

Deviations from the contract and the task: delivery 5 is a new version of the chain rather than a change of the one
there was (above); "active" counts an order from the block after it (the set of a block is fixed at its start) and
not orders refused 312; a ballot is an order of its own kind (`ballot`), not a `vote`; the charter's entry is
`~charter`, read by `node.charter()` (not a name `chain.charter` that `find()` could take for a program; ballots and
proposals show it as `chain.charter`); an approved rule keeps its name locked until it is in force; LANGUAGE.md is now
177 lines (its test allows 180: 110, and 70 for the chain), raised from 160 for "A rule of all"; CHARTER.md says what
a vote of all is judged by (its header no longer calls it provisional). `CONTRACT.md` changed in the "Open" entry of
delivery 5 only. `engines.mjs` ran (with `--no-price`: the box did not change) before the last edit of `rules.js`,
which changed only how `activeList()` starts its scan (a read: no head moves); the Node tests ran after it.
After review: one program, one name, also across open votes: a rule proposal whose id another open or approved
and waiting vote holds under another name is refused 307 (two twins would both come into force, and replacing one
retired the id the other still ran, or the approved twin's activation threw in `placeRule` at every attempt and
halted the chain); and activation re-checks `ruleCheck`, so a vote whose program the registry no longer takes ends
`void` (judge.js's state) instead of throwing. A charter (genesis or proposal) has no control character but newline
and tab and no lone surrogate: it is put word for word before every validator's AI, on the command line by default,
where one NUL made every judgement fail. A delegation to a key that sent an order earlier in the same block is
refused 313 too. LANGUAGE.md says how to make seeds (`seed()`, the example ledger in test/chain-ledger.js, `[]` has
none) and the seed format of `ed25519.signer`.

## Blockchain: $FABER (`blockchain/src/faber.js`, `judge.js`, `rules.js`, `blockchain/agent/`; delivery `chain-faber`, 2026-12-16)

Delivery 6 of `blockchain/CONTRACT.md`, first half: the currency. Review, the cut for a wrong vote and planted
proposals are the next delivery (`chain-review`). New files: `src/faber.js` (the seed `FABER`, the amounts, the door);
`test/faber.test.js`, `faber-scenario.js`, `faber-record.mjs`, `faber-head.json`. Measured on the machine of the
deliveries before (Node v26.13.1).

Decisions:
- **Which chains.** A chain of version 2 whose genesis lists the seed `FABER` (name `faber`, the source and reach of
  `src/faber.js`) has the currency (`chainParams(g).faber`). Every other chain runs exactly as before: no recorded head
  (`chain-head.json`, `judge-head.json`, `rules-head.json`) and no vector changed; `orderShape(o, version, faber)`
  makes `deposit`, `withdraw` and `size: "amounts"` no orders elsewhere. Refused in a genesis: the seed faber on
  version 1, a seed named faber of another source, another seed whose write reach could reach `faber/`, grants
  without the currency. Not a chain version 3: the genesis's seed says it, as the genesis's version said delivery 5.
- **Grants (a deviation).** The genesis may hold `grants: [{to, amount}]` (1 to 64, each 1 to 1e9, in its hash),
  created free at block 0. Without it a new chain cannot start: every starting amount is locked, free $FABER is only
  the reward of votes on proposals, and every proposal (once two validators exist) must be paid in free $FABER, so the
  first one can never be paid. The contract names no such point of creation; the grant is one, counted in `created`.
- **The amounts held** (`faber.js` header): `faber/free|locked|deposit|dlocked|out|due/<key>`, whole numbers, absent
  at 0; integers and not records because Era faults on comparing a record with null (205: a program could not test
  `read(k) != null` on a record). Any program may read them; `chain.faber`'s reach writes `faber/free/*` only, so the
  box itself stops it touching the rest. Its one writing entry, `transfer {to, amount, from?}`, follows the ledger's
  rule (from the caller's own, or the signer's within an allowance of thing `$FABER` to `chain.faber`), only between
  participants (a program holds none: 64 lowercase hex digits checked in Era; $FABER sent to a key no one holds is
  lost, as anywhere). A thing or rule whose write reach could reach `faber/` (`writesCurrency`: `{owner}` filled, any
  other placeholder or a `*` before `faber/` counts) is refused 335; `faber` and `amounts` are names no vote takes
  (334), so no vote replaces `chain.faber` and the invariant cannot be voted away.
- **The door** (`Purse`): the chain's code writes the rest, keeping `~fabt` {created, destroyed, free, locked,
  deposit} with every change; `~fab/<key>` {earned, judged, freed?} marks the starting amount given and counts valid
  votes. The invariant (created - destroyed = the sum of all free, locked and deposited amounts, each sum ~fabt's) is
  checked after every block on every node of the scenario and of every test chain (`FaberBench`, `invariant()`).
- **The starting amount** is created locked when a key's first order is in a block, before that order runs (so a first
  order may be `deposit {from: "locked"}`), whatever its receipt: a refused order counts, as delivery 5 counts it
  active; never for an order with `for` or one signed by a delegated key (312, or for a participant that had its own
  since its delegation). `runOrder` applies it and gives `undo`, applied by the author when it leaves the order out of
  the block (tested: the state digest as before). Freed all at once (its locked amount free, the deposit's locked
  part counted free) at the vote that brings `judged` to `judgements`; a lower `judgements` voted later frees a
  participant at its next counted vote, not at once (BACKLOG).
- **Deposits and `enrol`.** `deposit {amount, from}` and `withdraw {amount}`, new orders (the chain must know the
  block, which a program does not). `enrol` stays as an on/off switch: a deposit enrols its signer once its weight is
  above 0 (a deposit after `enrol {on: false}` enrols it again); `enrol {on: true}` needs the smallest deposit (339);
  off keeps the deposit. A withdrawal (one at a time, 338; at most the deposit, 337) is paid at the start of block
  `h + waitDays x day` (at least h + 1), before the rules that run by themselves: what is left of it then, the
  deposit's free part first, what came from the locked amount locked again; meanwhile it stays in the deposit and
  weighs nothing.
- **The draw by deposit (a deviation: more than `weightOf` changed).** Delivery 4's draw by weight without putting
  back is not proof against splitting: one key of 300 among 1,000 of others holds a seat 0.645 of draws, the same 300
  on three keys 0.776 seats a draw (6,000 seeds, `faber.test.js`). `drawByDeposit` gives each key a seat with a chance
  of exactly k x weight / total: keys whose k x weight reaches the total left sit for certain; the others are ordered
  by the first 48 bits of SHA-256(128 bits of SHA-256("erafaber-chain-seat:v1\n" + seed) + key), then the key, laid
  end to end, each k x weight long; one u in 0..total-1 (`uniform`) and the points u + j x total pick the seats. No
  rounding: a test counts, for every u, k x weight seats for every key, split or not, in three orders. The order from
  the seed keeps one person from placing two keys a step apart (a fixed order would give it two seats as often as
  one). A key at a k-th of the weight or more sits for certain and holds one seat, so splitting it could gain: only
  while all other weight is at most (k - 1) times it, 2,000 at the ceiling. Weight: deposit less what is asked back,
  at most `ceiling`, 0 below `deposit`. Delivery 4's `drawFrom` still runs every chain without the currency. Fuel:
  160 a participant read (`JUDGE_FUEL.drawPerDeposit`): 65,536 candidates, 3 seats, 179 to 209 ms in Node, 17 to 20 ns a
  unit; first measured 330 ms with string ranks, then ranks as integers; `maxOrderFuel` 12,848,056, below a version 2
  block's 16,000,000 for orders (tested).
- **Price and reward.** A new thing pays `seat` for each seat it gets (3 or 2; 0 home only) from its author's free
  $FABER when it enters a block, destroyed, checked before the draw so a refused one draws nothing (336, the draw's fuel
  charged); a vote of all (rule, charter, amounts) pays `seat` x 3 and its ballots earn nothing. The proposal's record
  keeps `price` and `reward` (the `vote` in force at entry): its judgement creates `reward`, free, for each vote
  counted (at the decision for the votes in, then each late vote of the deciding block), to the seat's participant;
  a vote refused 321 or a replaced seat earns nothing.
- **The amounts** are `~amounts` {ceiling, deposit, judgements, seat, start, vote, waitDays, version}; absent, the
  first ones (`FIRST`, version 0), so a node built with one first amount changed agrees until a block uses it (block 3,
  the first proposal, which records `reward`: tested). Bounds `AMOUNT_BOUNDS` (ceiling at least deposit). Replaced by
  `propose {size: "amounts", amounts}` (all seven), a vote of all on the name `amounts`, in force at its block.
- **Reads**: `node.balance(pub)`, `node.supply()`, `node.amounts()` (null without the currency), `chain.faber:balance`.
- **The agent**: `status().faber` {free, locked, deposit, withdrawing, earned (since this process first saw the land),
  toFree, smallest, weight, drawn}; `--status` prints them and, while the weight is 0, says the land is not drawn
  (one line, once, while it lasts). Ballots on the amounts get their own question (`prompt.js`, kind "amounts of
  $FABER"); the jury's and rule's recorded prompt bytes did not change. **The default judge passes the system prompt
  as a file**: `--system-prompt-file {systemFile}` (`claude --help` 2.1.348 names it in "--system-prompt[-file]", and
  its parser takes it: an unknown flag after it is the one refused), so no chain text is a command-line argument; the
  schema stays an argument (the agent's own text). `fake-ai.mjs` records the file's text. The demo runs a chain with
  the currency: a grant of 100 to land 0, deposits of the locked starting amounts, a proposal paid 30, three votes
  rewarded, balances and the supply printed.

The proof (`test/faber.test.js`, 10 tests, about 1 s; the agent's 2 in `agent.test.js`): the recorded scenario
(`faber-scenario.js`, 37 checks, 40 blocks, 0.5 s in Node; its header lists point 8 of the task in order), head
987b9497..., state 5bf087df... (`faber-head.json`); the genesis; the orders' shapes; the currency's keys; the draw
exactly and through 6,000 seeds; the ceiling; a replacement by the same function and weights; one amount changed;
the starting amount's undo; the vote on the amounts. `engines.mjs` runs the scenario in the three engines.

Deviations from the contract and the task: the genesis's grants (above); the draw function changed beside `weightOf`
(above); amounts held as six integer keys a participant, not three; the starting amount applied before its order
runs; a node read named `balance`/`supply`/`amounts` rather than one call; `enrol` on needs a deposit. LANGUAGE.md
is 200 lines; its test allows 200 (110, and 90 for the chain), raised from 180 for "$FABER". `CONTRACT.md` changed in
the deliveries table (row 6 in two halves) and the "Open" list (the entry of this half).

## Blockchain: review (`blockchain/src/review.js`, `faber.js`, `judge.js`, `rules.js`, `blockchain/agent/`, `CHAIN.md`; delivery `chain-review`, 2026-12-16)

Delivery 6 of `blockchain/CONTRACT.md`, second half: review, the cut for a wrong vote, planted proposals, and what the
first half left. New files: `src/review.js`, `CHAIN.md`, `test/review-scenario.js`, `review.test.js`, `review-record.mjs`,
`review-head.json`. Only chains with $FABER change: the heads of deliveries 3, 4 and 5 (`chain-head.json`,
`judge-head.json`, `rules-head.json`) and the vectors are as they were (tested).

Decisions:
- **No grants; free while young.** `makeGenesis` throws on `grants`, `genesisShape` refuses a record with them. Three
  amounts join the seven, each bounded and in a vote on the amounts: `young` 1,000 (0 to 1e9), `cut` 20 (0 to 1e6),
  `plant` 10 (0 to 1e6; 0 off). "The free $FABER in existence" is `~fabt.free`, read when the proposal (of a thing, a rule,
  the charter, the amounts) or the review runs in its block (`Purse.priceOf`); under `young` the price is 0, recorded as
  `price: 0`, and the reward is the amounts' as always. Paying lowers it, so a chain falls back under `young` and is free
  again (proved). **`faber-head.json` changed** (987b9497... to 4e25c3e2..., 40 to 38 blocks): its scenario began with a
  grant of 1,000 to p0, which no genesis may hold now; it was rewritten to start with nothing (its first proposals free,
  then the amounts with `young` 50 so that later ones are paid), with the same checks of the first half but one: "p0 at a
  third of the weight sits for certain" needed p0's granted 300 in deposit; the certain seat stays proved by
  `faber.test.js` ("the draw by deposit"). The replacement test of `faber.test.js` gets its varied weights by a vote of
  the smallest deposit (10) and partial deposits of the locked amounts instead of granted $FABER.
- **The totals.** `~fabt` gains `cut`; `node.supply()` gives it, and `total = created - destroyed - cut`. Refunds count in
  `created` (the price was destroyed). The one list of the points of creation and destruction is in `CONTRACT.md` and at
  the top of `faber.js`; `invariant()` (faber-scenario.js) checks it after every block on every node of both scenarios.
- **Weight 0 leaves the list** (`judge.js` `leaveAtZero`, `leaveBelow`): at a withdrawal asked, a cut (review or planted),
  and at the start of the block whose amounts come into force (every validator read, bounded by 65,536: BACKLOG). A deposit
  enrols again as before; the seats stay.
- **Cancel** `{proposal}`: proposals of a jury and reviews, by their author, a day (the genesis's) after the block that took
  them, still waiting; the price back as created free, the waiting seats removed, the author's waiting count (or the
  thing's open review) freed. A free one may be cancelled too (nothing comes back), so it frees its place. Votes of all are
  not cancelled: they end refused after three days by themselves.
- **Review** `{program: "thing.<name>"}` (an order of chains with $FABER; `node.author` signs a draw for it): only a thing
  in force for everyone (342). Its record shares the numbering of proposals and has `review: true`, `judges` (the number
  of the standing judgement, `~stand/<id>`, written when a proposal places a thing on a chain with $FABER), `origin` (the
  thing's first proposal), `thingAuthor`, the numbers in force with the directions of the standing record. Votes reuse the
  `vote` order with the verdicts `keep`, `correct`, `retire` + `wrong` (chains with $FABER only; 347 for the wrong kind of
  verdict). The count is `reviewDecision`; numbers `keptNumbers` (the rule of `approvedNumbers` with the values in force).
  **A split jury of two** ("it stays as it is") cuts nobody, confirms nothing and leaves the standing judgement where it
  was: it did not judge (the task does not say; BACKLOG). Rewards are paid at the decision and for late votes of the
  deciding block, as for proposals. **The effect at the next block**: the decision writes `~revat/<h+1>/<n>`; the start of
  that block (`reviewStart`, before the withdrawals due, so that a cut reaches what is asked back) applies them in number
  order: the thing's state record (`retired`, or its numbers), the refund, the cuts, `~stand`, the confirmation. The jury
  is replaced for silence by `replace` as a proposal's, never drawing the thing's author.
- **A retired thing is refused by name too** (`registry.js` `find`): before, a name's in-force id could not be retired;
  now a review leaves the name pointing at a retired id until a new version is approved, and a call by name gets 217.
  `placeThing` already put a new id in force over a retired one, so "its name may be proposed again by anyone" needed
  nothing more.
- **The cut** (`Purse.cut`): min(cut, deposit), from the part that came from the locked amount first (the stake that was
  never earned bears it first); a part asked back larger than what is left shrinks to it, and with nothing left the
  withdrawal and its index go. The voter's record keeps `cuts`, `lost`, `last {amount, block, proposal, by}`; `judged`
  loses the vote (`Purse.uncount`; `freed` stays). The vote is marked `cut` in the judged record, so a vote is cut once.
- **Planting** (`judge.js` `plant`): at a proposal of a new thing that draws a jury, when `plant` > 0, a confirmed proposal
  exists and fewer than 16 planted judgements are open: `uniform(seed, 'plant', plant) === 0` decides; the copy is
  `~conf/<uniform(seed, 'plant-of', count) + 1>` (the first 4,096 confirmations kept, a later review updating an outcome),
  the juror `uniform(seed, 'plant-seat', seats)`; skipped when that juror is the copy's author. The seed is the draw's, or,
  when every eligible validator sat and nothing was drawn, the next seed of the block's draw (so the block carries `draw`).
  The copy is proposal n + 1 with the original's name, id, author, numbers and depends, `shown` the seats of the draw (what
  `waiting` gives as `jury`): the same keys as any proposal's entry (tested). `proposalsBy` leaves copies out. It ends at the
  start of block `planted + day`. 1,000 fuel when the chance is drawn (`CHAIN.plantFuel`, in `maxOrderFuel`). **What it
  does and does not do**, also in `CONTRACT.md`: everything on the chain is public, so a validator that searches the chain
  can recognise a copy (its id is already in the registry, its outcome in `~conf`); planting catches a validator that
  votes without judging, not one that cheats with care. The agent passes its AI only the proposal.
- **The agent.** `questionOf` asks a review's seat with `reviewPrompt` and `REVIEW_SCHEMA` (`readReview` as strict as
  `readAnswer`; the prompt's bytes recorded, 5054ba91...); `voteFields` takes `keep`/`retire` with `wrong` for a review's
  seat. A planted judgement has no mark, so it is asked as a proposal. `status().faber` adds `cuts`, `lost`; the agent says
  one line at each new cut (not once only: each is something that went wrong), naming the proposal and whether a review or
  a planted judgement found it; the count spoken of is kept in status.json, so a restart does not say it again.
  `node.participation(pub)` adds `cuts {count, amount, last}` on chains with $FABER (from the state). The system prompt is
  the charter, then LANGUAGE.md and CHAIN.md. **The demo** runs a chain of a two-block day: four deposits, the pot free while
  young, new amounts (a seat 5, `young` 0) voted by land 0 and the agents, a review by land 1 (10 paid) that lands 2 and 3
  retire: the price back, the three approving votes cut (each agent says so), the pot refused 217.
- **LANGUAGE.md split** (its bound of 200 is not raised again): LANGUAGE.md keeps Era (113 lines, bound 120, with a last line
  pointing to CHAIN.md); CHAIN.md has the chain (119 lines, bound 130, `review.test.js`), with the verifiers' items of
  chain-faber settled in it: where an order's receipt is read, the shop's call line, who may read `faber/`, how a withdrawal
  is paid back, the amounts' bounds, the sum of chances of a split deposit (under the ceiling), the young World.

The proof (`test/review.test.js`, 7 tests, about 1 s): the recorded scenario (`review-scenario.js`, 47 checks, 46 blocks,
0.7 s in Node; its header lists point 7 in order), head 50a81a54... (`review-head.json`), the same in Node, Chromium and
Firefox (`engines.mjs`, which runs it now); the shapes; the count and the numbers; the cut; a retired thing refused by name,
id and from a program, and a review of it or of a rule refused 342; a node with `young` 90 refusing block 4, the first whose
proposal it prices differently (a node with `cut` changed would agree throughout: the scenario votes all the amounts at
block 2); the documents' bounds. The agent's: 2 new tests in `agent.test.js` and the demo's.

Deviations: the faber head changed (above) and one check of it moved to faber.test.js; a split jury of two judges nothing;
a free proposal may be cancelled; refunds counted as created; the cut taken from the locked part first; the node read of the
agent (`participation`) gives the cuts only on chains with $FABER. Not done here, as the task says: what limits one person
holding many keys, and the block author's power over a draw (and over the planting's chance). The verification suite's
scenarios `chain-box` (part 9) and `chain-agent` (part 9) still build a genesis with grants and expect the old faber head
and the old demo: they fail until the scenario writer updates them.

## Blockchain: improving what exists (`blockchain/src/upgrade.js`, `judge.js`, `rules.js`, `review.js`, `faber.js`, `registry.js`, `blockchain/agent/prompt.js`; delivery `chain-upgrades`, 2026-12-16)

The new version of a program in force, of what it does (same behaviour, checked by every node on test cases) or of how
it is drawn (a change of the view alone, judged by three), and two things left by delivery 6. New files: `src/upgrade.js`,
`test/upgrade-scenario.js`, `upgrade.test.js`, `upgrade-record.mjs`, `upgrade-head.json`. Only chains with $FABER change:
the heads of deliveries 3, 4 and 5 (`chain-head.json`, `judge-head.json`, `rules-head.json`) and the vectors are as they
were (tested); the new orders and fields are no orders on any other chain.

Decisions:
- **What the World has earned (0a).** `~fabt` gains `earned`: `Purse.reward` and `refund` add, `pay` and `cut` take away;
  `start`, `deposit`, `ask`, `payBack`, a transfer and a starting amount freed do not touch it; so earned = created - destroyed -
  cut - the starting amounts created (tested by a unit and in the scenario). `priceOf` compares it with `young` (it compared
  `~fabt.free`). `node.supply()` gives it. Proved: at block 5 a transfer and a deposit from free leave it at 60 = `young`, the
  next proposal is paid (earned 30), the one after free, the rewards bring it over and the next is paid again.
- **The heads that moved, and why.** `faber-head.json` 4e25c3e2.../46578697... to 05b98f30.../d3b3eb74... (38 blocks): `~fabt`
  holds `earned`, the seeds' states hold `author: "chain"` and `~inv/chain/<name>`, a thing's first placement writes
  `~inv`; its checks are those of before, the totals of block 1 with `earned: 0`. `review-head.json` 50a81a54.../94c476e7... to
  dbd5e3dd.../38da03ab... (46 blocks): the same records, `~revend` keys and `ends` in a review's record (0b), and the scenario
  changed where it showed the old measure: block 6's deposit from free no longer makes tray free (tray is paid, p0 funded 90 not
  60, the free total of block 7 is 110 not 140); `young` 30 in A1, not 60 (cuts lower what is earned, and at 60 R3 and the
  cancelled proposal would have been free, so their refund checks would have proved nothing); A2 votes `young` 0 with plant 0.
  Every other check is as it was. `review.test.js`'s unit of the cut and the price, `faber.test.js`'s block 0 totals and
  `agent.test.js`'s demo line ("what it has earned") and supplies read `earned`.
- **A review nobody decides (0b)** ends at the start of block `ends` = its block + `REVIEW.days` (3) x day (`~revend/<h>/<n>`, a
  scan of that block's keys in `reviewStart`, after the reviews taking effect): if still waiting, state `ended`, `ended: h` (no
  `decided`, so a vote of that block is refused 321), the price back (created free, counted earned), the waiting seats removed, its
  place freed; no reward, no cut, no confirmation. A decided or cancelled review only loses its key then.
- **The inventor.** `~inv/<owner>/<name>` written, if absent, by a thing's first placement in force for everyone
  (`placeThing(..., inventor)`), a rule's first by a vote (`placeRule(..., author)`, which also keeps `author` in the rule's state),
  and for each seed at genesis ("chain"), on chains with $FABER only; never rewritten (a retired thing's name proposed again keeps
  it). `node.inventor(full)`; `versions()` gives a rule's author too. On chains without $FABER nothing is kept and it reads null
  (their records could not change).
- **The two kinds** (`upgrade.js` header, CONTRACT.md "Open", CHAIN.md "IMPROVING WHAT EXISTS"). A field `change` ("same" with `cases`, or
  "view") on `propose` (a thing) and `propose {size: "rule"}` (a rule or seed); with it no `numbers` and no `every`: a thing keeps its
  numbers in force (placed with the replaced version's numbers), a rule whether it runs at every block. A rule's view goes to
  `judge.propose` (a jury), its same behaviour to `proposeAll` (the vote of all). The new program must be new to the registry (307:
  no id is placed twice; a put-back is a review's). Checks in order, each refusal at the order's fuel only (no number, nothing paid):
  in force for everyone (356), the same reach text (353), the same entry and view names (354), then the view's compare or the cases.
- **Same behaviour.** Each case runs on both versions in a `MemoryStore` holding its state only, `registry.resolver(null)` (so a thing
  home only is never reached), the numbers in force, the program's owner and name, `hidden: "~"`, `UPGRADE.fuel` each. Compared in
  order: ending and reason (348), result (349), the writes' canonical text (350); then the totals (351). Bounds (352): count,
  input, keys, value, the text of all the cases, a case's result and writes on either version, and a run out of fuel at 50,000 (a
  case at the bound says nothing). Starting keys must be inside the declared reach filled for the owner and the case's input
  (`inReach`, its own filler over `parsedRead`/`parsedWrite` with `JSON.parse` of the input; deterministic) and not `~` (357): so a
  callee's own keys outside the caller's reach cannot be given (accepted). No allowances in a case (a `consume` faults alike on
  both). The refusal's result `{case, differs}` is in the receipt's digest; its text for the reader (`runOne` now passes a judged
  order's `text`). The record keeps `checked` [[old, new], ...]; `~cases/<n>` {cases, results}. Fuel: 1,000 + 4 a character of the
  old source + one a character of the cases + 1,000 and the run's fuel a case and a version; `upgradeFuelMax` 1,960,680 is in
  `maxOrderFuel` (14,809,736 < 16,000,000).
- **The view alone, on the compiled form** (the task: renaming a variable or reformatting must neither pass as a change nor need
  to). `compile.js` adds the functions' names, kinds and parameter counts to the compiled parts (nothing hashed reads them). Per
  function, `functionsOf` writes its code as text: jumps counted from the function's start (a longer view moves every later
  function), constants and record shapes by value (the constant table's order changes with the source), calls by the callee's
  name; with its kind, parameters and registers. The writing entries (main unless a view, every `entry fn`) and every function they
  reach must be equal by name (355; a view a writing entry calls as a function is one of them); entries' and views' names equal
  (354). Views and functions only views reach may change or be added freely; the compiler already refuses a view that can write
  (112) and the box keeps it in the reach. Fuel 1,000 + 4 a character of both sources (an estimate: not measured by the price test).
- **Juries.** Both kinds are jury proposals for a thing, and a view for a rule or seed: three, two while only two are eligible
  (as a thing); with fewer refused at once (358): a change is never home only. Price and rewards a jury's; planting may happen at
  their draw; they are cancelled after a day like any jury proposal. A rule's view record has `owner: "chain"`; `waitingFor`
  gives its name `chain.<name>`, and `seatEvents` counts its seats.
- **Placing.** At the deciding vote (`placeChange`): void unless the version it was checked against is still the one in force and its
  id still new. A thing by `placeThing` (the version before retired, the numbers in force kept, `~stand` the proposal). A rule or
  seed by its own writes: the version before `replaced` (called by nothing: `registry.find` refuses a `replaced` version of `chain`
  by id or `name@N` with 217; things never have one), the new one in force with `author`, `previous`, `every` kept. A rule's same
  version at its vote's block as any rule, void on the same condition.
- **Reviewing a view (5).** `review {program: "chain.<name>"}` only of a rule's or seed's version that has `~stand` (put there by a
  view jury); its record `owner: "chain"`, open key `~rev/chain.<name>` (a thing's name has no dot). Keep: it stands. Retire
  (`restoreView`): the view version retired, `previous` back in force (`replaced` to `in force`, the name's id back), so only the
  previous view can come back, never another program; the cut judges the view's jury as any. A review's `origin` is 0 when what it
  judges is a change, so no planted copy is ever of one (a copy has a plain proposal's shape).
- **The agent.** `judgedData` adds, only for a change, `kind` ("same behaviour", "view only"), `replaces` {version, source, reach} and
  the cases (entry, input, signer, caller, state, ending, reason, result, writes, fuel {old, new}); `userPrompt` and `ballotPrompt`
  add one line naming the kind only then: every recorded prompt's bytes are unchanged (agent.test.js). The answer shapes are the
  jury's and the ballot's. The demo reads `earned`.
- **Fixed after review (three serious problems).** (1) *Nesting split the nodes*: a case's state value was the first free-form
  data of an order, and `canon()` is recursive, so a block holding one nested some thousands deep was data on a node with a large
  stack and not on one with a small stack. Now `parseCanon` refuses a text nesting more than `DEPTH` (256) lists and records,
  counted on the text before it is parsed (every node alike), and `casesShape` refuses a state value nesting more than
  `LIMITS_V2.nesting` (64): no such order is in a block. (2) *A view is a read API too*: another program's writing entry may call
  `chain.x:view` and write what it gets, so three jurors approving a view of a rule or seed changed what a rule of all wrote, without
  a vote of all. Settled in the chain (the alternative, documents only, left the hole): a view version keeps `base` in its state (the
  last version of the name that did not come in as a view change; kept through view after view); `registry.find`/`resolver` take
  `acting`, true for every run that may write (a call order, a rule at every block, a case of a same check), which runs a view
  version as `base`'s compiled code (writing code identical by the check; its views those judged with what it does); `node.view`
  (what is drawn) runs the new one. A same version is checked against what orders run and its deciders see `replaces.acts`
  {version, id, source} when there is a base. (3) *A thing's numbers lost to review*: a change's record had `numbers: []`, and a
  review of the version it put in force took its declarations from it, so nothing could be corrected again. A thing's change record
  now carries `declared` (`judge.js` `declaredOf`: the declarations of the judgement standing for the version it replaces, through
  any chain of changes), and `review()` uses it for a change. Tests: `upgrade.test.js` (the shape at 64/65 and 100,000; `parseCanon`
  at DEPTH; a rule of all reading the seed's view writes "grey" after the green view is approved while `node.view` draws green; a
  review of the counter's same version shows cap 9 and corrects it to 5). `upgrade-head.json` re-recorded for (2) and (3) (the
  view versions' `base`, the counter view's `declared`): c04d31bb.../8075f8e5...; no other head moved.

The proof (`test/upgrade.test.js`, 12 tests; the scenario 14 blocks, 43 checks, 0.6 s in Node; its header lists point 6
in order): head c04d31bb... (`upgrade-head.json`), run in the three engines by `engines.mjs`; the shapes; the compiled-form check on
eleven variants; `inReach`; what is earned through every point of the purse; a view by a jury of two and 358 with one; a node with
a case's fuel of 300 refusing block 5; the agent's questions; the fuel; the documents. CHAIN.md is 130 lines (its bound), LANGUAGE.md
114.

Deviations: the heads of $FABER and review moved, and their scenarios changed where they showed the old measure (above); a change
with fewer than two validators is refused, not home only; a case's starting keys only inside the program's own reach; the inventor
and a rule's author are kept on chains with $FABER only; a rule's or seed's version a view replaced is `replaced`, not retired (so
"a retired version is never brought back" holds); `faber` stays the chain's name, so chain.faber's view cannot be changed. Not done
(the task): a scene description and the bridge to Three.js; what limits one person holding many keys; the block author's power over
a draw. The verification suite's scenarios `chain-box`, `chain-money` and `chain-agent` read the old measure of `young` (the free
$FABER in existence), the old faber head and the demo's old line: they need the scenario writer.

## Blockchain: the game as programs, movement and combat (`blockchain/game/`, `blockchain/src/chain.js`, `rules.js`; delivery `chain-game-move`, 2026-12-16)

Delivery 7 of `blockchain/CONTRACT.md`, first part: movement and combat of today's game written in Era, compared with the
recorded game, and the time of a block with 24 lands measured in Node, Chromium and Firefox. New: `blockchain/game/`
(`game.era`, `move.era`, `numbers.mjs` and `numbers.json`, `load.js`, `chain-game.js`, `situations.mjs`, `record.mjs`,
`measure.mjs`, `measure-core.js`, `measure-worker.js`, `README.md`, `MEASURE.md`), `blockchain/test/game.test.js` and its
fixtures `blockchain/test/game/*.json`, `npm run chain:measure`. The game is not changed; `src/` imports nothing of `game/`,
and `game/` reads `sim/` only in `numbers.mjs`, `situations.mjs`, `record.mjs`, `measure.mjs` and the test.

Decisions:
- **The scale** (`game/README.md`, the table): positions 1/10,000 of a unit (the square of the world's diagonal, 7.4e12,
  stays below 2^53; 1/1,000 would drift visibly over hundreds of steps), health 1/1,000, cos and sin 1/100,000,000 of
  thousandths of a degree (a Taylor series in integers; the setup computes them, as building will), path costs 1/1,000,000 of
  a cell with f = 1000 g + 1001 h (the game's W 1.001 exactly). Squared comparisons wherever the game compares a distance;
  `isqrt` (Newton from above a power of ten) once a step, a moving target's sub-step, a line of sight's length.
- **Time is the game's own float sequence.** The game lowers timers by 0.1 s floats: a cooldown of 1.0 s fires every 11 ticks,
  not 10 (0.1 subtracted ten times leaves 1.4e-16); repath 1 s is 11 ticks, retaliate 5 s 51, stuck 3 s 30 (a count up: thirty
  0.1 s floats already exceed 3). `numbers.mjs`
  counts the ticks each duration takes in the game's exact sequence (countDown, countUp), and a shot's life in sub-steps by
  weapon and target the same way, so the integers fire, give up and expire on the game's ticks. Timers stop at 0 (the game's go
  negative): only <= 0 and > 0 are ever asked, and an idle unit's record then stays the same, so it is not written.
- **Numbers are data.** `numbers.mjs` imports `sim/rules.js` and `sim/config.js` and reads the constants that `units.js`,
  `nav.js` and `world.js` keep private from their source, each by a pattern that must match (and agree) or it throws; every
  conversion must be exact in the scale or it throws. `setup` writes the record into `game/num`; the test checks it equals
  what the game gives and that `game.era` writes none of the game's numbers. The Era version's own numbers (a tile of 48 cells,
  8 cells an integer, the search window of 24 cells) are in it too, marked as such.
- **State layout for cost.** One key a land for its units (a run reads 24 lands, not 720 units: fewer reads, 24 leaves for the
  digest), written only when a unit of it changed (13 fields compared before and after its tick); the walk grid in 3,072 tiles of
  6 integers (8 cells of 5 bits each: 0 free, 1 solid, 2 + plot a gate of that plot), a cell read with two divisions and no new
  value (slicing a string makes one, and a run never gives memory back); each plot's parts and stations with the game's 2x2
  solid index. **Every key exists from setup on and none is deleted**: Era faults on comparing a list or a record with null, so
  "absent" is never asked of one (`game/ready` is the integer that says the world is set up); empty lists stand for null paths
  and goals.
- **The game's algorithms, not new ones**: the same A* (octile heuristic, the same binary heap and neighbour order, no corner
  cutting, the best cell when the goal cannot be reached, 16 searches a tick within 40,000 expansions), the same smoothing and
  line test (an integer cell traversal: the corner case is an exact tie), the same nearest free cell, rasterizing (a cell whose
  centre is inside the shape grown by 0.3, else the cell it stands in), the unit loop in creation order, the shots loop after it.
  The one change: **a search is confined to the box of its start and goal cells grown by 24 cells**, so its arrays are a window
  (a world-sized set of four lists costs 295,000 fuel to make), at the price of detours wider than 12 units and of the work an
  unreachable goal costs (the window, not 40,000 cells). Not seen in the fixtures; listed in `game/README.md`.
- **The whole run counted, not its paths only** (found in review, twice: first one land's order to a point its units cannot
  reach made a search cost 4 to more than 10 million fuel; bounding the paths alone to 80 % of the share left the rest
  unbounded: in the `ballista` battle on the default share the other work of a tick reached 403,784, ordinary long orders
  pushed the run past 500,000, and from block 98 the rule ran out of fuel, changed nothing, and every later block did the
  same: the world stood still for good). The box gives no way to read the fuel left, and adding one to the box was not this
  delivery's to do, so `game.era` counts its own work (`w.f`) by stated bounds above what each piece spends (`numbers.mjs`
  ERA for the paths, FUEL for the rest: reading the state, a unit's tick and its pieces, a shot's tick and its sub-steps, a
  part destroyed, writing back, kept apart as `w.res`), charged where the work is done, by its size. Counting rather than
  reading the fuel left also keeps the game's behaviour independent of the price list. The rules:
  - an item at a time: a unit's or a shot's tick begins only when the count, the writing back and the most that item may
    count (`unitMax` from its kind and weapon, `itemMax` the world's worst, from `game/lim`, the largest sizes `setup` finds)
    are within the share; otherwise the run stops and the next carries the tick on (`game/cfg` ph, i; `game/at` where each
    unit stood when the tick began, so `fo` and `at` are the tick's own; the dead stay in the state until the tick ends, so
    the order of `w.all` is the same in every part). `game/cfg` t counts whole ticks; a run's result says how many it ended
    (`ok`). Chosen over a fixed bound of a tick (derived from the stated bounds: two lines of fire of 52 steps for each of 73 units already pass 500,000)
    and over doing fewer ticks only (a single tick may not fit). Consequence, listed in README: orders between the parts of
    a split tick act in it.
  - paths take at most `nav.pathPart` (80) of 100 of the share and only what is left once the count, the writing back, the
    last whole tick's counted work (`game/cfg` wk) for each tick still to come and one item's margin are kept, but at least
    `nav.pathMin` (20) of 100 of the share a run (without it, 10 ticks a block on 500,000 never searched); each search holds
    room for its unit's walk in the same tick (without it, `busy` on 500,000 split 13 of 200 ticks, with it 8). The nearest
    free point (a ring of cells at a time), the first line of sight and the smoothing are paid before they are looked at.
  - `setup` refuses a share below what one run may need at the most (every unit with a whole path of `nav.keep` 16 waypoints,
    every shot that can fly at once, a tick begun, the costliest item), with that number: above it every run ends at least
    one item or the paths of a new tick. The six recorded worlds need 227,888 to 399,598; 10 settlers a land 625,668.
  - the walk of a tick is cut at `lim.wi` steps (a step of the fastest unit crosses at most step / cell + 1 waypoints, and 4
    more: the bound holds by construction, never reached in the fixtures).
  The bounds were fitted by measuring each item alone against its count (a unit's tick at most 0.66 of its count, a shot's
  0.48, a part destroyed 0.42, the state read 0.64 and written 0.50) and are tested on every run of the replays and the stress
  cases (fuel at most the count, the count at most the share). The count is well above the fuel (a run at most 0.70 of it),
  so on a tight share a run does less than it could (`BACKLOG.md`). On 10,000,000 the replays are unchanged (the game's
  results); below it the paths get less than before (MEASURE.md's share table), and (c) 30 a land at 10 ticks a block ends 7
  or 8 ticks a block.
- **A destroyed part or station** leaves its plot's lists (and the solid index is made again), and the cells of its box grown by
  0.3 and a cell are cleared and rasterized again from the solid parts and stations of the plot and the nodes near it, kept
  with its parts by `setup` (`game/b/<plot>` nd: the nodes whose box meets a rect a destroy of that plot can clear; nodes never
  change in this part), each shape's raster clipped to the rect and passed over when it misses it: the grid stays the game's
  (tested after the wall of `ballista` falls), and the tick the wall falls costs 118,806 fuel, not 403,784 (every node of the
  world read and put again). Parts that rested on it stay: support is building's.
- **A tick is a rule.** `game.era` is a seed of the game's genesis (`chain.game`: `setup` once, `order` a land's call, `path` and
  `math` views); a vote of all puts the version that runs at every block in force (`chain-game.js`: the same text and a line,
  so a new id), as a rule of all comes in; `main` refuses any caller but the chain. An order is valid only when `caller()` owns
  the plot and every unit named is the plot's (`fail` 214 otherwise; tested in the box and in a block's receipt).
- **Genesis parameters for fuel (point 7).** `makeGenesis(..., {blockFuel, ruleFuel, ruleShare})` on chain version 2: written
  in the genesis only when one differs from the constants (so every genesis and recorded head is unchanged: the tests of
  deliveries 3 to 6 pass as they were); `blockFuel` from `CHAIN.blockFuel` up (an order the chain allows always fits),
  `ruleShare` at most the box's limit of a call (a run's budget cannot exceed it), `ruleFuel` room for 8 shares and leaving
  the orders at least 16,000,000. `chainParams` gives `share` and `orderFuel` from them; `blockStart` runs each rule with
  `params.share`. The test chain of the game names a block of 100,000,000, rules of 80,000,000, a share of 10,000,000.
- **The reference** (`situations.mjs`, `record.mjs`): the real game headless, needs kept full (the recording throws if a unit
  ever looks after one), the economy given what a step needs (stock poked, nodes removed under walls); six situations; fixtures
  of orders, snapshots ([id, x, z, hp, state, order, last attacker]), kills and destructions, never rewritten by the tool, and the
  test checks they are still what the game gives. Replays: kills and destructions equal (tick, unit, land), positions within
  0.01 (measured at most 0.0043, the rounding of steps), health within 1/1,000, the same last attacker, the same refused orders;
  the one difference of state is "hauling" (the game, goods carried home) against "walking". A ballista never reaches another
  land's wall (range 12, wild strip 12), so the walls fall to archers' shots and the ballista shoots units.
- **Movement as an event** (`move.era`, the move order only, for the measurement): a unit keeps where it left, its path (from
  `game.era`'s view, called), the tick it leaves and the tick it reaches the end of its path; arrivals are keys
  `move/a/<10^12 + tick>` found by a scan of one key; the rule writes `move/t` each block (the only work of a block nobody arrives
  in, under 400 fuel). Its arrival is the end of the path, not within 0.3, and it never plans again.
- **The measurement** (`MEASURE.md`): `GameWorld` runs the rule with `blockStart`'s options on the chain's state store and times
  the box's run, applying the writes and the digest apart; a case on a node of the chain checks it (a block authored: within 1
  ms in Node and Chromium, 1.2 in Firefox, the block's hash and signature). Lands order their idle units at every block (timed apart). Fuel is equal in the three engines. Quick experiments, fuel
  only, not kept as tools: a save that writes every land (I/O 504 fuel a unit), every search done twice (searches at least 39 %),
  the game's own JavaScript search on the same pairs (3.8 microseconds). Measured too: the recorded situations replayed, the
  costliest orders (settlers sent where they cannot go, by one land and by every land), and the share each replay needs to give
  the game's results. The verdict: delivery 8 is needed before row 9 (the game's results need a share of 10,000,000, under one
  block a second at the price test's margin).

Not done (the task): crafting, gathering, needs, building, the market (the later parts of delivery 7); a path search in the box
and partial writes are proposals for later deliveries; nothing of `sim/`, `client/`, `server/`, `helper/`, `cloud/` changed.

## Blockchain: a path search built into the box (`blockchain/src/paths.js`, `box.js`, `compile.js`, `machine.js`, `state.js`, `limits.js`, `prices.js`, `chain.js`, `registry.js`, `blockchain/game/`; delivery `chain-box-paths`, 2026-12-16)

- **Versions.** Era version 3 is version 2 and one built-in, `path(grid, ask)` (opcode PATH 86, `BUILTINS_V3`; `LIMITS_V3`,
  `PRICES_V3`: every limit and price of version 2 unchanged; digest header `era 3 prices 3 limits 3`). A version 1 or 2 program
  compiles and runs as before (`path` is an unknown name there, 106; a function of that name stays allowed in version 2). Chain
  version 3 is version 2 whose genesis says `era: 3` and whose programs may be of Era 2 or 3 (`registry.js` `erasOf`,
  `Registry(state, eras)`, `seedsShape(seeds, eras)`; judge and rules read `registry.eras`); chains 1 and 2 keep `[2]`, so an
  Era 3 install there is refused 306. Every run the chain makes passes the program's own version (`f.program.version`), which
  for chains 1 and 2 is always 2: every recorded head is unchanged (engines.mjs, the three engines). Two tests of earlier
  deliveries named the versions and follow them: `state.test.js` VERSIONS [1, 2, 3]; the vector "version 2: a language
  version the box does not have is refused" asked version 3 and now asks 99 (`state.json` and `vector-defs.js`, the same
  ending, fuel and digest; `vectors.test.js`).
- **The grid is a value of the store**, within the program's read reach, not a value the program passes: the walk grid is
  147,456 cells in 3,072 keys and a search reads a few dozen of them; passing it would mean reading every key into the run
  first (3,072 reads a run). Layout: `{key, cols, rows, tile, per, bits}`, a tile `tile` cells of one row under `key` + k
  (k = z * cols / tile + x / tile), a list of tile / per integers, per cells of bits bits each, the first cell the lowest digit
  (the game's own tiles: 48, 8, 5); an absent key is a tile of zeros (sparse grids cost nothing); a tile of another shape or a
  digit at or above 2^(per x bits) is a fault 208 naming the key. Tiles are read through the World as `read()` reads (reach,
  hidden keys, the run's own writes, the same price), cached for the call only (the store may change between calls).
- **One built-in, not two**: the straight line first (`line`) and the smoothing (`smooth`: look ahead n, the game's 12) are
  options of the search. Measured on the Era search, every line of sight done twice: lines were 10.4 % of a run's fuel in
  `start`, 18.3 % in `busy`, 1.2 % in `guard-raid`, 0.4 % in `gate`, a quarter to a half of the path work; once the search
  was built in, lines left in Era would have been most of it. A program that wants a line of sight alone asks `max: 0, line:
  true`. Lines look only inside the window (a cell outside it is not walkable), so the call reads a bounded set of tiles; the
  game's look at the whole grid, the same unless a unit stands more than 24 cells from its nearest free cell.
- **Ties: the game's heap, not a total order (a deviation from the task).** The task asked for a total order of ties in the
  open set. Measured: (f, push order), (f, reverse push order) and (f, cell in row order) each give the game's results on five
  of the six fixtures and leave `start` at tick 175 (u526 by 0.68, u551 by 0.45 of a unit, the bound 0.01): at tick 151 two of
  its settlers go round an obstacle north or south at exactly equal cost (equal in the game's floats too), and the game's binary
  heap decides. So the open set is that heap with its steps fixed in `paths.js` (push: up while the parent's f is larger; pop:
  the last to the top, down to the smaller child, the right one only when strictly smaller, while it is smaller): a function of
  the pushes alone, integers only, the same in every engine, and written again in `paths.test.js`'s reference. With it the
  box's paths are the Era search's on every tick of the six fixtures (compared tick by tick against the earlier game.era), so
  there is no difference of tie-breaking to list against the Era search; f = 1000 g + weight h, h octile in the same costs.
- **Price** (`PRICES_V3`, measured with the price test's own `perUnit` in Node: ordinary 13.5 ns a unit): a call 200 (checks,
  the answer); a tile as `read()`; 1 a cell taken from the open set; 6 a cell expanded (eight neighbours, up to three cells
  looked at each, a push each); 4 a line of sight and 2 a cell it steps into; 2 a waypoint; 1 for 4 cells the run's largest
  window grows by. First set at 300 / 2 / 10 (worst 1.97 times the ordinary unit), lowered once to these (worst 2.89 times:
  the goal walled off on the largest window with every tile present), within the factor 10 with room for the browsers
  (engines.mjs: the price test holds in Chromium and Firefox). The adversarial grids (`price-cases.js` WORST_V3): the goal
  walled off on a window of 262,144 (no tile, every tile, weight 0), a maze of 512 x 256 smoothed 64 ahead, an open field
  smoothed with every line clear, the straight line across the largest window, a key a cell, whole rows of 512 large integers
  a key, the smallest call, the largest question. Every charge goes through one `pay()` before its work: the call's own
  `ask.fuel` (the most beyond its fixed price) cuts the search (best path so far, `cut: true`) where a step would pass it; the
  waypoints of the longest path possible so far are held in reserve during the search, so returning them is always paid; the
  run's fuel ends it out of fuel like any work. `fuel` in the answer is what the call charged (fixed price, tiles included).
- **Memory, bounded and stated.** The window's buffers (cost, parent, two marks, the cell's code and its tile: 37 bytes a
  cell) and the open set (12 bytes an entry) are module-level typed arrays kept between calls and grown by doubling, marked by
  a search number so that nothing is cleared between searches; the window is at most 262,144 cells (9.7 MB of host memory) and
  the open set at most 1 + 8 times the cells expanded, which the memory budget bounds (32 units an entry: about one million
  entries, 24 MB with the doubling). A run is charged 80 units a cell of its largest window and 32 an entry of its largest open
  set, once (the World keeps both high-water marks): a run of many searches does not pay a window again, as the Era search kept
  its arrays a run.
- **game.era on Era version 3.** `findPath` keeps the Era work around the search (the nearest free point of the start and of
  a blocked goal, the window of nav.margin cells) and calls `path` with the game's costs, `pass: [0, 2 + p]`, `smooth: 12`,
  `line` when the goal is free, `max` nav.cap and `fuel` what the run's path work has left; a search the box cannot begin
  (`pts: []`) sends the unit to its nearest free point, as before. The game counts the cell a search stops at: `exp + 1` when
  cut at max. The view `path` is renamed `route` (`path` is a built-in name in version 3; `move.era`, `measure-core.js` and
  the tests follow). Since the box reads the walk grid from the store, a tile a destroyed part changed is written at the next
  `paths` of the run (`w.tdl`), counted when it changes, and a part destroyed counts its tiles written twice (itemMax; the
  setup floor of `gate` 399,598 -> 406,598, the others unchanged). The Era side's tile reads during paths are paid from the
  path work, and a ring of nearestFree holds room for every tile it may read. Stated bounds restated (`numbers.mjs` ERA):
  searchFuel 25,000 -> 2,000 (the Era work around a search), callFuel 400 (a bound of the box's fixed price), cellFuel,
  stepFuel and allocFuel removed (the box's search is paid by what it charges); `numbers.json` regenerated.
- **Tests.** `paths.test.js` (new, under a second): 300 generated grids (tiles of 1 to 16, 1 to 8 cells an integer, 2 to 5
  bits, gates, windows, weights 0 to 2,500, lines, smoothing 1 to 64) against a plain search written there (the same waypoints,
  cells expanded, found and cut; and the least cost, by Dijkstra, when the weight is at most 1,000); run again identical; out
  of fuel half way, nothing written; `ask.fuel` bounds the call; a window's memory charged once a run, out of memory below it;
  nine shapes refused with their texts; versions 1 and 2 have no path; chain 2 refuses an Era 3 seed and install (306), chain
  3 runs three searches on three nodes that agree. 30 vectors in `paths.json` (run in the three engines by engines.mjs and the
  chain-box scenario). `game.test.js` (the liveness tests unchanged in what they assert): START_WORST_FUEL 2,800,000 ->
  240,000 (measured 164,804 to 169,999); the check that the costliest searches were among the view's requests asked for one of
  more than 1,000,000 fuel and now asks for one that reached nav.cap cells (the box's costliest is 156,330); the recorded
  battle on three nodes runs on chain version 3. The price test grows by 10 cases (about 6 s of the suite).
- **The measurement again** (`MEASURE.md`, one full run): paths at least 4.6 % / 4.0 % of the fuel of moving units (before 41 /
  39 %); the worst blocks of the replays 81,323 to 248,345 (before 440,063 to 4,330,083); the share that gives the game's
  results a tick a block 1,000,000 (500,000 for all but `busy`; before 10,000,000); a search of the start's settlers 1,766 fuel
  and 23.7 microseconds (6 times the game's JavaScript; quick experiment, Node); by the limits one block a second of 10 ticks
  holds today's game in the three engines and the costliest orders in Node and Chromium. The verdict, restated: the
  WebAssembly engine is no longer needed for movement and combat in Node and Chromium; reading and writing the units (24 % of a
  block of 30 settlers a land) and the units' own tick are now the largest costs. `measure.mjs` gained the shares 250,000 and
  350,000 (a share below a world's floor printed "refused at setup") and the paths-twice experiment as a tool.

## Blockchain: the game as programs, work and needs (`blockchain/game/`, `blockchain/test/game-*.js`, `blockchain/src/limits.js`, `paths.js`; delivery `chain-game-work`, 2026-12-16)

Delivery 7, second part (`blockchain/CONTRACT.md`, the delivery 7 entries of "Open, to settle"). Built: gathering and
hauling, a raid taking the stock, the needs and their care, crafting, a land's weapons and the loot of a death, written
in Era beside the first part. The game is not changed.

- **The line of sight made exact (A1).** `LIMITS_V3.unit` is now 65,536 (it was 1,048,576). In `paths.js line()` the
  step compares `bx * adz` with `bz * adx`: bx and bz are at most cols x unit and rows x unit, adx and adz below them,
  and cols x rows <= 2^20, so each product is below 2^52 and exact in every engine and in 64-bit integers. Lowering the
  limit was chosen over computing exactly: Era 3 is new, nothing outside this repository uses a unit above the game's
  5,000, and the check stays one Number product. The comment at `LIMITS_V3.unit` now says this. No vector uses a unit
  above 65,536, so **no recorded vector or head was regenerated** (vectors.test.js and box.test.js pass unchanged).
  `paths.test.js` builds lines that pass a cell corner by exactly d of area (d from -2 to 2, by the extended Euclid) on
  a grid of 4,096 x 256 with a window of 4,096 x 64, at unit 65,536. The box's answer is the BigInt reference's: a cell
  the exact line touches stops it, the cell beside it does not. The same kind of lines at the old unit make the old
  Number formula misjudge some of them.
- **CHAIN.md and LANGUAGE.md (A2, A3)**: one sentence on `{chain: 3}` (Era 2 and 3, `era: 3` to install or propose,
  306 on a chain of version 2). The `path` entry now says: points are cell centres in 1/unit; not found gives the
  path to the nearest cell reached; no cost in the answer; per x bits at most 52; unit at most 65,536; a grid under
  `{owner}/` takes the owner's key from the input; every program has `fn main`. The 'v1: ...' placeholder is now a
  sentence. Both documents stay at their bounds (120 and 130 lines).
- **Two programs in one file.** The tick and the land's entries together are about 87,000 characters, and a source
  holds 65,536. So `game.era` holds `chain.game` (the tick, the views `route` and `math`) and, from the line `// ====
  chain.land`, `chain.land` (`setup`, `order`, `craft`, `equip`). `load.js programsOf` splits them, and
  `GameWorld({game})` and `GameChain.create({game})` take the file whole. One file, not a `land.era`, because the
  verification scenario `chain-game` (not this delivery's) serves only `game.era` and `move.era` to the browsers'
  workers. Both are seeds of the genesis; the land's calls go to `chain.land`. The functions both need (the walk grid,
  leaving a bed, a run's most work) are the same text in both.
- **The game's doubles.** Measured before writing them: with exact rationals, the needs reach every threshold one tick
  before the game's floats (hunger 0 after 6,000 ticks against 6,001; 35 at 3,900 against 3,901), and so does health
  starving (1,200 against 1,201). Every care and death would be a tick early. So a unit's health, needs, the harvest's
  time and the meal's time are kept as the game's own doubles, [m, k] = m / 2^k with m in [2^52, 2^53).
  `dadd`/`dsub`/`dcmp` do IEEE 754's rounding in integers, never above 2^53, with the cases of a binade crossed and of
  shifts of 53 and 54 bits written out. This was written first in JavaScript against the engine's doubles (3,000,000
  random pairs and every edge of a binade), then in Era, tested in `game-work.test.js` on 6,500 pairs. The constants
  (each need's decay idle and at work, healing by the number of campfires, the step and cooldown with n needs low)
  are generated by `numbers.mjs` from the game's own float expressions. Durations counted from 0 (a drink, a collapse,
  a care's time, waits) are integer ticks from the game's float sequence (`countUp`, `countReach`, `countDown`).
- **A record is never compared with `==`** (Era faults on it, even against null): "none" is `{}` for a care, a node and
  a plan, told by `has(r, "k")`; caches carry flags.
- **Where the goods are kept.** Each land's stock and storage is `game/s/<plot>`, read when first needed in a run. The
  nodes are kept by region, `game/r/<k>`, the cell of the plots' grid with its wild strips; a gather order carries
  the node's region, and `game/ni` maps a node to it for the order entry. A node that runs out holds the tick it grows
  again: it is refilled when next read, the same as the game's refill at that tick's start, and not written for that
  alone (refilling again gives the same). The replacement of a node run out looks at the regions the square of 14 around
  it meets, at most 2 x 2. The water each land may drink from (its ponds, its wells, then the public ponds, in the game's
  order) is written once, `game/wt`. The loot is `game/loot`, heaps aging by the game's countDown of 180 s. `takeUpTo`
  (the most valuable first) sorts integers (tier, amount, name's place) instead of comparing records.
- **The care, line by line from `sim/needs.js`** (wantCare, recheck, planEat, planDrink, planSleep, tickCare, a collapse,
  getting up from a bed at the nearest free point rounded to 1/100). The care's reach is derived from its kind, not
  kept. An order breaks off a care and holds needs above 0 for 25 s.
- **The first part's six worlds are set up as recorded** (`setupOf` without `work`): no stock, no node, needs full.
  Their digests and fixtures stand, and their replays assert what they asserted (`busy`'s raiders still walk home
  empty). `game.test.js` reads health from the double. Its START bounds were restated from the new measure with the
  margins of before: 160,000 and 340,000, against measured 137,790 and 241,536 (about 1.16 and 1.41 times). The liveness cases that ran
  `ballista` and the gate world on the chain's default share now run on `WORK_SHARE` 1,000,000. The needs and the
  bigger units make a tick dearer, and those two worlds with walls no longer end a whole tick at every run on
  500,000 (ballista 153 ticks in 200 runs); busy and guard-raid still do and stay on it. The case below a whole tick runs
  on 320,000 instead of 250,000, which is now below the battle's floor (302,076). What these cases assert is unchanged.
- **The count.** A unit is read and written by what it holds: 420 and 560 for a unit, 190 and 260 more with a care, 12
  and 16 a kind carried, with room held in the run when a care begins or a kind is added. The worst-case record charged
  every run made a block of the old battles 40 % dearer than its fuel. `itemMax` uses world-derived sizes: `lim.gk`
  is the kinds of goods the world can hold (every material once a node, a stock or a load is given; else the units'
  weapons), `lim.gh` its heaps of loot (a unit each, or a weapon each), plus its nodes in a region, its water and its
  beds. The new FUEL entries were set above the costs measured on one unit record of 46 values and 348 characters
  (read 358, write 486) and on idle ticks (about 1,200 fuel a unit, counted 2,000). The count stays at most 0.65 of the
  fuel on every run of every replay.
- **The reference beside the game.** The second part's situations are recorded again when a test needs them (0.1 to 0.5
  s each). Only their digests are on disk (`blockchain/test/game/work.json`); their text would be 230 to 410 KB each.
  The replays run the game and the programs side by side, tick by tick (`game-lockstep.js`). Positions to 1/10,000
  and the game's float paths cannot always agree, so a land may part from the comparison at its first difference only
  for a listed cause, checked for each unit that differs: its path differs while its goal is the game's and it stood
  where the game's did at the tick before (a path of equal cost; the expansion budget), or it stood, at the tick before,
  within the position error of a distance the game decides at. A stock or death that differs counts only when one of
  its units has such a cause. The counts parted are stated in the tests (gather 2, craft 0, hunger 0, raid-work 0,
  long 2) and listed in README.md.
- **The situations.** Two orders were kept from making situations noisy. The craft situation first sent every land's
  idle settlers to gather at tick 300: 72 searches at once, which the budget timing put a tick apart in 5 units. Now it
  sends only its own land's. In the hunger situation the starving land's second gatherer took a path of equal cost
  before its death at tick 781; now it waits at home, so both deaths of hunger are compared. The craft land has fiber
  20 and makes rope x5 so that iron tools are made: the chain then goes through every station. `long` is 3,000 ticks,
  not 4,000, to keep its test file near 28 s.
- **Liveness with the new orders** (`game-needs.test.js`): every 30 ticks every land's settlers gather at the farthest
  node of their kind in the world, or walk where they cannot go (the far corner, or plot 8's enclosure), and every land
  crafts stone tools x1,000 (refused) and x1. This runs on the chain's default share (the gather world, floor 472,878),
  on the gate world's floor (652,888, ticks split) and at 10 ticks a block on 5,000,000. Every run ends ok, within its
  count, and carries the tick on.
- **The measurement** (one full run, Node then the two browsers one at a time). New cases: the working crowds w(a),
  w(b), w(c) (needs spread so that settlers eat, drink and sleep), an idle case, and p99 beside the worst. The second
  part's replays ran beside the game on four shares. Parts of the fuel were measured by doing a work twice. The needs
  done twice on w(a) gave a negative difference (needs reaching care sooner replace walks), so no figure is given for
  w(a). The claim "half of it is the rewrite of the units that did not move" is gone: every unit with needs changes
  every tick. Firefox's time of a unit of fuel grew to 27 to 69 ns (from 31.7; about 15 to 20 % between two full
  runs): not measured why.
- **The margin is taken on the share a case needs, not on the fuel it spends** (after the verifiers). A run stops at
  its own count, about 2 to 2.5 times what it spends: on a share of the fuel spent, w(b) at 10 ticks a block ended 4 to
  9 of its 10 ticks and fell behind the clock. `measure.mjs` now finds, for each N-ticks case, the smallest share (steps
  of 250,000) on which every block ends its n ticks: w(a) 3,000,000, w(b) 8,500,000, w(c) more than 10,000,000. By the
  price test's margin at one block a second of 10 ticks (6.54 million in Node, 6.25 in Chromium, 1.57 in Firefox),
  lands of 3 hold in Node and Chromium only and lands of 10 in no engine. A genesis share S also needs ruleFuel of at
  least 8 S and blockFuel of at least 8 S + 16,000,000 (`chain.js` fuelShape); MEASURE.md says so in its opening lines.
- **Destroyed stations** (after the verifiers): a crate destroyed lowers its land's storage (`game/s/<p>` c), as the
  game's storageCap of the stations now; a well destroyed is skipped when a drink is planned (`game/wt` keeps it). The
  bound of a part destroyed now holds a stock read and written. The `ruin` situation (crates and a well destroyed while
  the land gathers and crafts) replays beside the game with no land parted, and `game-lockstep.js` compares every land's
  storage and stations at every tick. Floors that moved: gate 459,288 (was 458,988), craft 541,528, hunger 509,248.
- **The quick measurement runs the working crowd** (`w a 3 a land, working`), the case the verification scenario
  compares with its own Node run.
- **Suite time** (one machine, files in parallel): game.test.js 10 to 17 s; game-work 17 s, game-needs 13 s, game-long
  28 s, in parallel with the others.

## Blockchain: Era version 4, and the scale study's decisions written down (`blockchain/src/doubles.js`, `limits.js`, `prices.js`, `opcodes.js`, `compile.js`, `machine.js`, `box.js`, `registry.js`, `chain.js`, `blockchain/game/`, `blockchain/test/`, `blockchain/CONTRACT.md`, `docs/DESIGN.md`, `ROADMAP.md`; delivery `chain-era-v4`, 2026-12-17)

Two parts. Part A writes the maintainer's answers to the scale study (`blockchain/study/scale/DECISIONS.md`) into the
settled texts. Part B is row 8 of the new table, Era version 4, with the game's tick on it.

- **Where the decisions are written.** `blockchain/CONTRACT.md` has a new section, "The World in regions", with D1 to
  D15 in the contract's words. It also has short notes where an old sentence would now be false: the opening's order,
  the vectors' engines, "Fuel" (the factor; fuel inside a run, C6), the limits (the look's 100,000, C11), the versions,
  the block and the rules (C1, C2), $FABER (C9), and many keys made urgent (C13). `docs/DESIGN.md` has a section of the
  same name plus notes in "Validators and quorum", "Browsers" (G11), "Underneath", "Who checks", "What the player will
  notice", "Fraud" (G1 to G5), "The validators are AIs" (G7), the views' open point (G8) and "What crosses the relays"
  (G6). `ROADMAP.md` updates 3g, 4a, 4b and 4d. Where DECISIONS.md differs from the report's recommendation, it is what is
  written: the WebAssembly engine is a certain delivery right after the game moves (D8); Chromium only (D10); the screen
  guesses ahead (D11); the chain keeps a copy of a sleeping region (D14). Each old sentence that changed keeps its former
  wording after "until 2026-12-17". G9 and G10 (the planet's scale, the ground answering a grid) are proposals the
  maintainer did not decide, so they stay proposals (ROADMAP 4b names the second). The table of deliveries keeps rows 1
  to 7 and replaces rows 8 and 9 with rows 8 to 22. These follow section 5 of the report: its step 2 is dropped, its step
  16 is row 13, and row 14 cannot start before D3's seed is designed. Every row is marked not built except row 8.
- **Era version 4 = version 3 + `fuel()`, `fcmp`, `fadd`, `fsub` and one price formula.** Opcodes 87 to 90.
  `BUILTINS_V4`. `LIMITS_V4` (version 4, `exponent` 2^40). `PRICES_V4` (version 4, `lookupLong` 64, `lookupLongMul` 3,
  `fcmp` 2, `fadd` 5). The digest header is `era 4 prices 4 limits 4`. A program of versions 1 to 3 compiles and runs as
  before: every vector and recorded head is unchanged (engines.mjs, Node and Chromium; the full chain suite).
  `state.test.js` VERSIONS is now [1, 2, 3, 4], as chain-box-paths did for 3.
- **`fuel()`** returns the machine's fuel counter once its own unit is paid. Calls between programs share the counter,
  so a callee reads what the run has left. It costs nothing beyond its unit (price test: 0.25 to 0.66 of the ordinary
  unit).
- **The decimals, from the study's prototype, with two deliberate changes.** (1) The domain is checked: a list of two
  integers [m, k] with m = 0 or 2^52 <= m < 2^53, and |k| <= 2^40. Anything else is a fault: 205 when it is not a list of
  two integers, 208 otherwise. Outside that domain the prototype's integer steps could pass 2^53 and round, which the
  contract forbids. (2) The result is always a new list. The prototype, like the old Era functions, returned an argument
  itself in some cases; a new list keeps "fadd gives a new decimal" true without exceptions. Neither change alters the
  game: game.era never changes a double in place and makes only normalized ones (lockstep and fixtures equal). Prices
  are the study's: fcmp 1 + 2; fadd and fsub 1 + 5 plus a list of two (256 of memory). Measured at 0.3 to 1.6 of the
  ordinary unit. Tests compare all three with the host's doubles: 100,000 pairs plus the edges of a binade in
  `era4.test.js`, and the game's 6,500 pairs through `view math` in `game-work.test.js`.
- **The long-key price applies to every lookup in a record** (r.f, r[k], has, get, an assignment, a turn of a loop over
  a record). The formula is `lookupFuel4 = (bits(n) * (len + 32 + 3 * max(0, len - 64))) >> 7`: the same up to 64
  characters, about four times for a long key. The store's own lookups (state.js; keys of at most 1,024) keep version
  2's price. The study measured the store's worst at 3.1 times, under the margin, and the checker named record lookups
  only. **A program pays its own version's price, whoever calls it.** machine.js keeps `lookupFuel` as a module binding,
  set from the running program's version when a run starts and whenever the program changes (a call, its return, a fault
  unwound by attempt). So a version 3 callee of a version 4 program costs what it always cost. Vectors cover both
  directions.
- **The price test** gains `WORST_V4`: fuel(), the decimals on their longest paths, the checker's two adv-price cases
  (has(r, x) and r[x] with a two-byte slice of 60,000 characters) at versions 2 and 4, get and set of that key at version
  4, and the study's literal-key case again at version 4. `REPRICED_IN_V4` names the three earlier-version cases that
  version 4 reprices; `priceTest` reports `worstV4`, the worst over every other row. Results: Node alone 2.92 (the
  walled-off path search) and 3.10 under load (an empty-record loop); Chromium 3.34 (the walled-off search). The long
  keys at version 4 cost 0.8 to 2.1; the old prices give 3.1 to 8.0. PRICE_FACTOR stays 10 (D9). The price test file runs
  in about 41 s.
- **The vectors** are in `era4.json`: 63 vectors. 55 are single runs: fuel() at the start, after the input, in a callee,
  after an attempt's fault, in a v4 callee of a v3 caller; the built-ins refused at version 3 and their names taken;
  26 decimal edges; 7 domain faults, out of memory and out of fuel; and long-key prices across calls and attempt. The
  other 8 are **sweeps**, a new kind in vectors.js: one program run on every fuel budget from 0 to what it needs (9,214
  runs). The vector keeps the endings counted, the last run and one digest of all the digests. They pass in Node and in
  Chromium through box-worker.js (engines.mjs and the chain-box scenario's worker part). runVectors counts a sweep as one
  run (`budgets` separately), because the chain-box scenario fingerprints one call per vector and compares the counts.
- **Chain version 4**: `CHAIN.versions` is [1, 2, 3, 4]; a genesis names `era: 4` and the chain runs Era 2, 3 and 4
  (`registry.js` `ERAS_V4`). Chains 1 to 3 are unchanged; an Era 4 install or seed there is refused with 306
  (`era4.test.js`, three nodes agree on chain 4).
- **The game on version 4** (`GAME_ERA` = `LAND_ERA` = 4, `GAME_CHAIN_VERSION` = 4). game.era gets the study's six
  replacements (`withFuel`): the checks of paths, of a shot, of the tick and of a unit read `fuel()` against `w.res` plus
  the item's stated most. The tick's own work is held in `w.res` until the tick ends, and `w.wk` is now the fuel the
  tick really spent. `dcmp`, `dadd` and `dsub` are removed and their calls renamed to the built-ins (`withDoubles`).
  `w.f` still counts by stated bounds (paths keep their own budget by it). The result's `f` was `w.f + w.res`, the count,
  which may now pass the share. It is now `w.sh - fuel() + w.res`: the fuel spent when the writing back began, plus what
  was held for it. So the tests' `spent <= f <= share` still checks the guarantee that matters. `setup`'s floor stays by
  stated bounds (233,022 for the one-land region; the six worlds 280,278 to 459,288), which is conservative now. A run on
  any budget at or above the floor begins at least one piece of work. With fuel(), liveness no longer depends on the
  share in `game/cfg` equalling the run's budget.
- **What stays the same, measured**: every fixture replay (kills, positions, the walk grid), every lockstep situation
  with the same parted lands (gather 2, long 2, the others 0), the three nodes on the recorded battle, and every
  liveness test. No fixture digest changed: the fixtures are the game's recordings. The state digests of the game's
  chain do change, because the program text is in the registry and `game/cfg` keeps `wk`. No head of the game's chain
  is recorded.
- **Two tests changed with the count, stated in them.** (1) The liveness case "a share that cannot hold a whole tick"
  (`guard-raid` on 320,000, a tick a block) can no longer split a tick: one tick spends at most 120,723 and the floor is
  302,076. Every battle at its floor ran 200 whole ticks (measured). The case now runs 10 ticks a block on 320,000, so a
  run cannot hold its work, and it asserts that runs end inside a tick (`inside > 0`), a check it did not have. (2) The
  start's bounds were restated with the margins of before, from 160,000 and 340,000 to 140,000 and 311,000 (measured
  median 120,759 and worst 221,088). The chain-game scenario reads both from game.test.js's comment.
- **Measured** (`MEASURE.md`, "Era version 4: measured again"; one full run in Node and Chromium beside engines.mjs and
  two scenarios). w(a) at 10 ticks a block needs 1,500,000 (was 3,000,000) and w(b) 3,750,000 (was 8,500,000). These are
  the study's numbers with both changes; its 4,000,000 was the share from which the world equals Era 3's, which I did
  not measure. w(c) needs 9,250,000 (it did not fit the call's limit before). A region of one land of 10 needs 340,000,
  with a worst block of 178,129 and a median of 134,222: more than the study's guess of 225,000 to 270,000. The reserve
  for the writing back and for the largest item does not shrink with a region: the share is 1.91 times its worst fuel,
  against 1.15 on 24 lands. That is still 40 % below the 570,000 of the regions front. By the margin (the share times the
  rule's ns times 10), one block a second of 10 ticks allows about 5,350,000 in Node and 5,750,000 in Chromium, so w(b)
  now fits in both.
- **Firefox leaves the chain.** engines.mjs and measure.mjs default to Node and Chromium, and run Firefox only when it
  is named. The chain's unit tests never ran Firefox. The chain-* verification scenarios are in `scripts/verify/`, which
  this delivery does not own, and still run Firefox: the scenario writer must remove it there (D10). The game's own
  scenarios keep Firefox.
- **LANGUAGE.md** stays at 120 lines. It names version 4 in its first lines, has two lines for fuel() and the decimals,
  adds the long-key price and the new prices to FUEL IN SHORT, and says chain 4 runs Era 4. The example line of join
  and sort was folded into join's line to make room. CHAIN.md has one more clause on `{chain: 4}`, still within its 130 lines.
- **Fix pass: the price of a lookup at version 4 (supersedes the numbers of the two bullets "Measured" and of
  `PRICES_V4` above).** The review found short keys beating the price: a key of 13 to 64 characters that the host keeps
  as a slice of a two-byte string (V8 makes a slice of 13 or more characters a view of its parent), looked up in a record
  of thousands of one-byte keys sharing its prefix, cost 5.3 to 6.0 times the ordinary unit (has, r[x], r[x] = v), at
  version 2's price and at version 4's, whatever its length. Measured in Node (scratch benchmarks of `values.js find`):
  every compare of such a key goes the host's slow way, about 17 to 25 ns each instead of about 5; a flat two-byte key
  against one-byte keys is slow too (about 3 times), and turning the slice into a flat string does not make it one-byte,
  so making the host hand flat strings would not have closed it. So the price: `PRICES_V4.lookupPad` 80 (was 32: each
  key compared charges 80/128 of a unit beside its characters) and `lookupLong` 32 (was 64). The price test has five new
  cases at version 4 (has with a sliced key of 13 and 64 in a record of 8,000, r[x] of 16 in 8,000, r[x] = 1 of 13 in
  8,000, has of 16 in a record of 100), and the first test checks they are there. They were 4.5 to 6.0 times at the
  earlier price and are 2.0 to 3.1 now; the worst of version 4 is 3.2 (Node, the walled-off path search, which version 4
  does not reprice) and, in engines.mjs's shorter test, 3.3 Node and 3.5 Chromium (a loop over an empty record, a store
  write of keys outside ASCII at version 2's price). The price test takes 48 s (41 s before the five cases).
  **What it cost the game**: every lookup is dearer, so the tick's fuel rose 20 to 40 % (the start's median tick 120,759
  to 148,914, worst 221,088 to 264,333; game.test.js's bounds restated with the same margins, 173,000 and 373,000). The
  results are the same: every recorded situation and lockstep replay passes as before; the replays by share are the
  game's on 1,000,000 and more, as before (below it a run holds less work than before, so where a situation starts to
  differ moved). Measured again (one full run, Node then Chromium, nothing beside it): w(a) at 10 ticks
  a block needs 2,000,000, w(b) 5,000,000 (fuel median 3,933,024, worst 4,604,237), w(c) more than 10,000,000 (7 or 8 of
  10 ticks a block), the region of one land of 10 400,000 (median 185,472, worst 240,959, ratio 1.66). These are above
  the study's 1,500,000, 3,750,000 to 4,250,000 and 225,000 to 270,000, which used version 3's price of a lookup. By the
  margin w(b) still fits a block a second of 10 ticks in both engines (12.1 ns a unit in each in this run: about
  8,250,000 allowed). setup's floors did not change. `era4.json` was written again (it is new in this delivery; 4
  vectors' fuel, 2 results that return fuel() and one sweep changed); the vectors of versions 1 to 3 and every recorded
  head are unchanged. Also: `measure.mjs --help` prints its usage and an unknown flag is an error (it started the full
  run); the liveness case below the chain's share now asserts every run ends at least one tick (`ticks >= runs`, was
  `> 0.4 * runs`).

## Blockchain: the game's state by region (`blockchain/game/game.era`, `load.js`, `chain-game.js`, `numbers.mjs`, `move.era`, `measure-core.js`, `measure-regions.mjs`, `record-regions.mjs`, `blockchain/test/game*.js`; delivery `chain-game-regions`, 2026-12-17)

Row 9 of `blockchain/CONTRACT.md`. Decisions (the README's "Regions" says how it works):

- **A region, its frame, its ground.** Region r is plot r (25 with the crater). Its ground (what it owns: nodes, loot,
  the cells of its walk grid) is its land and half of each wild strip beside it (the edge strips whole), so a land's
  nodes always lie in its region and a heap or node has one owner. Its frame begins a whole wild strip before its land
  (48 units, 96 cells): every search whose start and goal are in the land has its window (24 cells) inside it. Positions
  are stored local to the frame of the region a thing belongs to; a unit belongs to its land's region wherever it walks
  (so an order and a craft read and write their land's keys only, and nothing moves between regions when a unit crosses:
  crossings as messages are row 16). A group's run works in the frame of its smallest column and row, where every
  position of its regions is at least 0: rdiv of an exact half rounds away from zero, so a frame with negative positions
  would round a heap's or a sleeper's place differently from the one World; the offsets are whole cells, so the box's
  search is translated, its paths the same.
- **The walk grid's copies.** A frame holds its neighbours' half strips as copies. Without them a search near a land's
  edge (75 % of a land lies within 6 units of it) would need the neighbour joined every time. Only a destroyed part or
  station changes a cell there (within its box, the inflate and a cell: 1.3 units of its land), so setup lists, for each
  land, the neighbours whose frames hold such a cell (`f.sl`), and a group of two or more joins them: every copy changes
  in the same tick. A search no frame of its group holds runs on the window's rows copied into keys of the run (one key a
  row: a key a tile made the run's overlay so large that every later access paid its lookup), deleted at its end.
- **The joining reads state only, and decides by what a thing may read next tick**, not by hostile orders alone (the
  study's): a unit's square (a step, its loot pick, a cell), a guard's watch (aggro), a retaliation's reach while it lasts
  (its own range and the ballista's extra), the target land of a raid or attack, a gathered node's region, the nodes
  around an empty wild node (a land's own nodes are replaced only by its own), the window of a search it waits for when
  its land's frame does not hold it (start and goal moved to the nearest free cell as the search moves them, a few rings
  looked at; else grown by `slack`), a shot's target land and flight. So a raid sent as a plain move joins as soon as the
  raiders' window or position reaches the guarded land: the checker's probe (CHECK.md "C") gives the one World's.
- **The order of a tick** is kept by numbers, not lists: a unit's place in the path queue is the tick and number it
  asked at (`u.pq`), a shot's and a heap's order its tick and its maker's number, an event's place its phase and the
  unit's or shot's number. So a group's queue, shots, loot and events are in the order the one World would give them.
- **The ceiling** (9, `numbers.mjs` REGION): an order whose regions would put its land's group above it, and add to it,
  waits (`u.wo`, `u.wn`; `{waits}` in the answer, ending ok): the rule releases it at the start of the first tick where
  it fits, which is the same as the order given just before that tick. An order inside a tick in progress that needs a
  region outside its group waits too. At order time only what the order itself joins counts (its target's land, a guard's
  post, the nodes around an empty wild node); its searches join when the unit asks (with the first search's window
  counted at order time, 24 lands ordered at once in `gather` waited past 9). **What the tick joins is not bounded**: a
  search's window, a chase, a retaliation, a shot (busy reached 25). Bounding those is row 17's ("joining and parting,
  the ceiling"): a deviation from "enforced" if it is read as every group.
- **The limit of 16 searches a tick (and 40,000 cells) is a group's**, as the contract says. It changes every situation
  where more than 16 units of the World ask in one tick, not busy only: `start` too (72 settlers at tick 0), and the second
  part's `gather` and `long`. `busy` and `start` are replayed against references recorded from the programs
  (`record-regions.mjs`); `gather` and `long` stay beside the game, run as one group (`num.region.one`, whose limit is the
  World's: the same partings as before, 2 and 2); `game-regions.test.js` shows that with the limit lifted on both sides
  the regions give the one group's results unit by unit (busy 300 ticks with the ceiling lifted too, as its 3 waiting
  orders are the other cause; gather 200 ticks), as the study measured for busy (19,600 of 19,600 unit-ticks).
- **Fuel and share.** A region's share is of a run of one tick: each tick is planned and each group run apart, since a
  region may be joined at any tick (running a region's ten ticks in one run is safe only if nothing can reach it in them,
  not built). A group of k gets k shares. The item's most is the group's own lands' (`f.lm`) with the World's goods and
  loot; worked out at seal for a region alone (`f.im`, its units then), asked of `chain.land:most` for a group (the tick's
  source has no room left: 63,500 of 65,536 characters). The floor is a region's; a group's floor is at most its regions'
  together (itemMax is affine in its sizes and units). The tick reads `game/tn`, the numbers without what only the setup
  and the land's entries use (a whole `game/num` was 100,000 of memory and 7,600 fuel a run).
- **On one chain** the rule's run calls every group of a tick; calls share the run's memory (33,554,432), and a region's
  run takes 150,000 to 1,800,000 (and a search's window buffer up to 11,800,000 once a run). So the rule calls a group
  only while its calls' memory by stated bounds (`memFix`, `memReg`, `memUnit`, and the copied rows' `memRow`, `memTile`)
  stays within `num.region.mem` (10,000,000), and only when the fuel left holds the group's reading and writing back
  (`game/fl` f0): the tick goes on at the next block. A block of 24 lands of 3 there holds 1 to 3 ticks; the working day
  as one group about 9 of 10. This bound is by stated numbers, not counted by the box: what a run's other growth takes
  (tiles read, a window's buffer) is left to the rest. Open: a region run apart (rows 12 to 14) needs none of it.
- **Kept for the verification suite**: `chain-game.js`'s first node answers `game/u/<plot>`, `game/s/<plot>` and
  `game/cfg` t as before, read from the regions, for the probes of `scripts/verify/lib/` (not this delivery's files).
- **Measured** (MEASURE.md "By region", Node and Chromium): a region of one land of 10 needs 410,000 a tick-run, 520,011
  fuel a block of 10 ticks (the one World's run of its cut world 185,472; the study 162,369): a run a tick reads and writes
  every unit again; its state 13,397 characters (study: 99,290 with the World's grid), 2,809 deflated, taken in and
  hashed in 3 ms; w(a), w(b) as 24 regions 400,000 and 630,000 a region; the worst tick of a joined pair 490,727 (the
  checker's 83,266): the raid's first searches on copied rows.
- **Fixed after the review** (the fixer of chain-game-regions):
  - *A group's share and memory are fixed numbers.* The rule's one run gave a group `min(k sh, fuel() - res)` and
    `mem - used`, both of what ran before it in the block: a search on copied rows that ran on a node was refused on one
    chain from the second tick of a block, and a group's tick was no function of its regions' keys (a juror of row 14
    could not redo it). Now `chain.game shareOf` = `min(num.region.cap, k × cfg.sh)` and `num.region.grid` of memory for
    its copies, the same in `load.js groupTick`; the rule begins a group only when its fuel left holds `res` and the share
    whole, and its memory left the group's stated bound and `grid` (the first group of a run whatever its memory). `cap`
    8,000,000 (a 6,000,000 cap changed busy's reference; on 10,000,000 the test chain's rule share would hold one tick of
    the World as one group a block), `grid` 4,000,000 (2,000,000 changed busy's reference at tick 150), and `mem` raised
    from 10,000,000 to 14,000,000 so that the working day as one group keeps 3 ticks a block (with `grid` reserved a block
    held 2). Setup's rule floor is now the largest group's share with the planning and reserves (`pm + 2 res + min(cap,
    25 sh)`), not every region's floor together; on that floor a whole tick of every region need not fit a block, every
    run still carries the tick on. A group of every region may need more than `cap` (BACKLOG.md). On the test chain a
    region's share of 10,000,000 now gives every group 8,000,000, so few groups fit a block: the battle on three nodes
    runs on 800,000 a region (below).
  - *A copied window costs what it costs, is shared, and is cut, never refused whole.* Its stated price was rows × (4,000
    + 350 a tile); measured (each copy's `fuel()` before and after, busy and guard-raid at 10,000,000) it is at most 692 of
    1,000 of rows × (800 + 600 a tile): now `cpy` 1,000 a row and `cpyT` 600 a tile. A copy is kept for the run's later
    searches whose cells it holds (guard-raid's three raiders search the same window in one tick) until a cell of the
    group's grid changes (`setCode`). A copy the run cannot pay (fuel or `grid`) no longer leaves the unit "blocked" for
    good: the search is cut to the group's frame that holds the unit and its start and comes nearest the goal (the goal
    the frame's nearest cell, no straight line first, not reached), so the unit walks and asks again when its path ends
    (settlers sent corner to corner on guard-raid's floor, 159,680: moved 41, 42, 42 units in 150 ticks, where they never
    moved; the committed one-World version moved them 51, 51, 50). No number of the floor needed to change: a cut search
    costs what an in-frame search does.
  - *guard-raid gives the game's results from a region's share of 800,000* (pair 1,600,000), not 410,000: below it (500,000
    to 700,000) one copy at tick 60 cannot be paid and 36 of 1,468 unit-snaps differ, the kills too. The recorded
    situations are now replayed by region on the chain's default region share (RULES.share, 500,000), guard-raid on
    800,000 (`game.test.js` REPLAY_SHARE), busy and start against their references as before; the battle on three nodes
    on 800,000 too.
  - *equip* recomputes the unit's needs (its retaliation's reach is its weapon's range; those of the last tick kept) and
    its region's summary, as an order does: the next tick joins what it reaches (`game-regions.test.js`).
  - `route` gives a group of its regions their share (`min(cap, k × sh)`), not one region's.

## Blockchain: programs that meet by reading and by message (`blockchain/src/messages.js`, `declare.js`, `state.js`, `box.js`, `machine.js`, `compile.js`, `chain.js`, `rules.js`, `node.js`, `registry.js`, `judge.js`, `upgrade.js`, `faber.js`, `limits.js`, `prices.js`, `blockchain/agent/prompt.js`; delivery `chain-messages`, 2026-12-22)

Row 9a of `blockchain/CONTRACT.md`: Era version 5 and chain version 5. No live links, no groups, no game (rows 9b, 9c).

- **Versions.** Chain 5 admits Era 5 only, seeds included (306). A new version of a program in force must be in it too, "same
  behaviour" and view-only included: a chain of version 5 holds nothing older, so there is nothing to carry over. The box makes
  a program of version 5 and one of an older version unable to call each other (211): the older one knows nothing of "as the last
  block left it". Every price and limit of version 4 is unchanged; only `SELF`, `EXISTS`, `SEND`, `SENT`, `STAMP` and the
  applying of a message are new (`PRICES_V5`, `LIMITS_V5`). A genesis of version 5 always names `messageFuel`, `ruleFuel` and `ruleShare`.
- **One writer a key: `{self}/`.** Every write pattern begins with it (359), for programs of mine, things, rules and seeds, so the key
  shows its owner and no list of owners is kept. `{self}` is the name the program runs as; a thing home only writes under
  `home.<author>.<name>/`, so what it wrote does not become `thing.<name>`'s when it is approved. The one exception is `chain.faber`,
  which writes `faber/free/*`: the chain's own code (`Purse`) creates and destroys free $FABER in the keys the program moves. A
  program of mine may now read any key but `~` (303 is of the older chains): nothing in the store was ever secret.
- **The last block's data.** `StateStore` keeps the values that the block's writes replaced; `before` is a whole store as the last block
  left it, not the live one with a filter, so that a scan of another program's keys never passes, for free, over keys this block wrote.
  A pure call runs whole on `before`, its callees and the versions they resolve to included, the caller's own keys too.
- **A call that may write is refused: 219**, a fault, seen by `attempt`. `World.linked(name)` (`state.js`) returns false always: row 9b
  answers there. The undo of the messages sent inside a failed `attempt` is built and tested by answering true in the test; no chain
  reaches it before row 9b, since the one program that can send is the one at the top. Row 9b must say whose number a message
  takes when a linked callee sends it (CONTRACT.md).
- **The inbox has a fourth field, `fuel`.** The contract asked for the entry, the queue and the limit a sender. Without a stated most a
  sender cannot know what it pays, and the chain cannot know what a waiting message may cost. At most 240,000, so that one message
  always fits a block's `messageFuel`. Queue and limit a sender at most 65,536.
- **The sender pays twice, at `send`**: 2 x (100 + the inbox's fuel), beside 400 and the value as a write. Once for the shared run,
  once for the run of its own if the shared one fails. **So who sends a message that faults pays its own part of the wasted run
  and no more, and the honest senders in that run have paid theirs before**: no debt, no charge to someone absent, no way to make
  another pay. The price is that an honest message costs its sender twice the most it may use; charging the culprit for the whole run
  would need its balance at a later block, and $FABER does not buy fuel.
- **The bound.** A message is taken into a block only while `cost = 300 + half its record's characters + 2 x (100 + F)` still fits its
  `messageFuel` (4,000,000; the block is 16M of orders, 4M of rules, 4M of messages, each apart, so none starves another). What is
  counted is what was used, and the first two parts for each message. The characters count because the chain reads the whole record
  whatever fuel it brought: without them 432 messages of 64,000 characters sent to an inbox of fuel 1 took 510 ms and counted 184,140
  units (170 to 200 times the ordinary time a unit; now under 3, `messages-price.test.js`). The box refuses a value whose
  characters alone pass the message's fuel without reading it. **A message that does not fit is not read**: its record's length is
  known, and the fuel it brought is in its key (`~msg/<receiver>/<block>/<sender>/<number>/<fuel>`), not in the record. While it was in
  the record, a turn read the first message it could not take and counted nothing for it: 7,619 turns of a small message with one of
  128,000 characters behind it took 6.6 s, against 78 ms with another small one behind it, for the same counted fuel. So a genesis's least `messageFuel` is 559,860: the longest record
  (158,720 characters) at the most fuel; with less, such a message would wait for ever. Applying spends at most what the message
  brought, alone or among others, each message paying its own resolve of the reach: so a message that passes in a shared run passes alone, and the reverse. Measured on the worst case of the test: 10,963,860
  units of work against 15,618,032 paid.
- **Turns.** The programs with waiting messages are served by name, from after the one served last; a turn is a sixteenth of
  `messageFuel`, or one message. A long queue delays another program by a turn, not by its length.
- **Runs** of at most 4,096 messages and 262,144 characters of their records (an input holds 1,048,576). A run that does not end ok has written
  nothing; its messages run again one by one.
- **Admission at the block's end**, by the inbox declared then: the first message of each sender before the second of any. When a queue
  has not room for all, the senders go in the order of `hash(state digest after the block's orders, receiver, sender)`. By name, as it
  was first built, an owner whose key sorts first took every place of a popular program's queue with 70 programs, at every block. The
  state's digest, not the last block's hash: it is the same whatever the order of the block's orders (the populations' test), and a
  sender does not know it when it signs, so an owner of many programs cannot send from the winning ones alone. It is asked only when a
  queue overflows. What stays open: a chance for each program that sends, and the block's author, who can try several sets of orders.
- **What a sender learns: it asks.** `sent(n)` gives `{state, reason}` as the last block left it. A notice delivered as a message could
  loop (a notice of a lost notice) and be used to flood a third program; a question cannot. The chain keeps the last 4,096 fates
  of a program, and every waiting one and what happens to it later; an applied message leaves no key; before that, "unknown". Goods asked
  for do not vanish in silence: the buyer keeps `n` and acts when it reads the state (`message-programs.js` BUYER).
- **`sent` and `stamp` always give a record.** `sent(n) == null` would fault when it is not null (205: a record compared), the very gap
  `exists` closes; so "unknown" is a state and `stamp().from` is null outside a message.
- **Who is who while a message is applied**: `caller()` and `stamp().from` the sending program, `signer()` null: a signature of an
  earlier block authorises nothing now. `stamp().payer` is who signed the order that allowed what the message carries, null when
  it carries nothing. An order may call the inbox entry directly; then `stamp().from` is null, which a receiver checks.
- **Carrying.** `send(name, value, {thing: amount})` takes the amount from what the signer allowed that receiver (215 when it is more). An
  allowance to one program is not carried to another: that would widen what the signer wrote. What the receiver does not consume, and
  all a refused or lost message carried, vanishes: an allowance is a permission, so nothing has to be given back. For the same reason
  what is carried to any program but `chain.faber` pays nobody, applied or not, and cannot be handed on (215): both guides say so.
- **$FABER**: `FABER_V5` (`faberSeed(5)`), its `transfer` for the signer's own order, its inbox `pay` for a program's payment: moved
  from the payer, at most what is carried. `call("chain.faber:transfer")` from a program, the way of the older chains, is 219.
- **A home-only thing** sends, as `home.<author>.<name>`, and receives none: a message to `thing.<name>` would otherwise reach what no jury approved.
- **Entries' reach** (`entries`) is inside the program's, pattern by pattern (360). The id covers entries and inbox only when declared, by
  one canonical text; the agent shows both to the judge. A version marked `change` keeps them (353): a change of either is an
  ordinary proposal. A "same behaviour" case may be a message (`message: {block, number, carry}`), and the messages each version sends
  are compared (362).
- **Measured fuel**, beside the study's figures (names as short as the study's): a read 50 (91), a pure call 223 (376), a message
  sent 463 (515) and the prepaid 2 x (100 + F) apart, applying one of many in a shared run 220 (204). With names of a real key (64 digits)
  applying the same message is about 411: the reach and the key are longer.
- **The flood** (400 messages a block for 10 blocks, limit 4, queue 64) raises the receiver's work 1.036 times for a receiver with a
  short name, as in the study (bound 1.06), and 1.073 times for a program of mine (bound 1.08): the 4 messages a block that are
  admitted cost about 190 more each, for the 64 digits in its keys. In both, 400 a block cost exactly what 4 a block do: what is
  refused costs the receiver nothing. The maintainer decided (2026-12-22) that this is the promise, not one figure for every name.
- **An order cannot allow $FABER to any program but `chain.faber`** (the maintainer, 2026-12-22; chain version 5 with $FABER): a shop that
  took `consume("$FABER", n)` for a payment gave its goods for nothing. It is a matter of the order's shape (`allowShape`), not of `send`:
  so the order never enters a block, whoever submits it is told why at once, and the same trap closes for a shop called directly.
  What a message carries comes only from an order's allowances, so none carries $FABER elsewhere either. Chains 1 to 4 are as before.
- **Prices**: the worst new case of the box is 1.6 times the ordinary unit (a scan across the two stores); what the chain does for a
  message outside the box 2.48 (sent), 2.23 (applied) and 4.06 (refused); the factor is 10.
- **Tests that play older scenarios on chain 5** (`upgrade5.test.js`) change the orders, not the scenarios (`Bench.adapt`); its chain has a
  name whose draws fit the scenario's checks, as the original's do.
- `LANGUAGE.md` and `CHAIN.md` kept their bounds of 120 and 130 lines with longer lines: in characters LANGUAGE.md grew by 29 % and CHAIN.md
  by 16 %. The maintainer decided (2026-12-22) to bound the characters too, near what they are: 16,500 and 18,000
  (`review.test.js`). What comes next fits by condensing what is there.

## Blockchain: live links, groups and slots (`blockchain/src/links.js`, `groups.js`, `messages.js`, `state.js`, `reach.js`, `declare.js`, `box.js`, `machine.js`, `compile.js`, `chain.js`, `rules.js`, `node.js`, `registry.js`, `upgrade.js`, `faber.js`, `limits.js`, `prices.js`, `blockchain/agent/`; delivery `chain-links`, 2026-12-22)

Row 9b of `blockchain/CONTRACT.md`: Era version 6 and chain version 6. No game (row 9c), and every node still runs every group.

- **Versions.** Chain 6 is chain 5 with links, groups and slots; it admits Era 6 only (306), and a run of version 6 never calls an
  older program (211). Every price and limit of version 5 is kept but the fixed part of `send` (400 to 1,200) and the names of what
  is carried, which mend faults of version 5.
- **One link a pair, serving both ways.** Both agreed to run together, so there is no reason to ask twice. Re-entry is refused as it
  always was (212): A calls B calls A faults, whichever asked.
- **Asking is a message to the chain.** `link(name)` takes the sender's next number, waits in the state, and its fate is read by
  `sent(n)`; `linked(name)` gives "none", "asked", "waits" or "stands" as the block began. No notice, so none can loop. Asked in block h,
  decided at the start of h + 1, standing from h + 2.
- **The deciding entry** (`links: {entry, fuel}`, fuel to 20,000, covered by the id) gets `{brings, from, room, size}` and returns the most programs
  the group may hold with this link, not only yes or no: several asks accepted in one block could each see the same room, so a bare yes
  could not keep a place for a mate. `true` is the chain's ceiling. It runs with no signer, `caller()` the asker. The asker pays for it.
- **A link is between names**: a replaced program keeps its links, and the version in force when the block began runs. A retired
  program answers 217 and its links close by disuse. A program home only neither asks nor accepts; `chain.faber` accepts none.
- **Closing**: `unlink(name)` by a program, or the order `unlink` by its owner, which spends nothing of the group's budget: a partner that spends
  the whole budget cannot stop it. It does wait behind orders its signer sent before (sequence numbers), so CHAIN.md says to sign it first.
- **Disuse: 8 blocks.** The study's table 5 B: closing shrinks groups only when calls are rare and the link closes at once, so it is no defence;
  it gives forgotten places back. Opening again costs two blocks, and 8 keeps any link used once in eight. A call tried along a link
  that waits for room counts as use, or a waiting link would close before its turn.
- **Bounds**: 16 links a program, 2 of them waiting; 64 asks waiting for one, the first of every owner first; 500 looks at disuse a block.
- **Groups are kept, not found again.** A block where no link changed does nothing. A closing finds its own group again among its at
  most 16 members; waiting links are looked at again, oldest first (block accepted, asker, asked), only when a group they touch lost programs.
- **Both ceilings are kept.** Programs (16) bound the work of finding groups; fuel (1,500,000 a group) bounds the work of running them. A program
  brings 500,000, what a rule at every block always had. Both are parameters of the genesis (`programFuel`, `groupFuel`), never of the author, who
  would always name the most. Three programs hold today's fullest land (920,000 to 1,030,000); 16 heavy ones (1,760,000) do not fit; a node's
  own group and three it checks are 6,000,000 of the 6,250,000 of its second at the factor 10.
- **What is charged**: the runs that start in a program of the group, with all they do elsewhere. Of a budget at most 1/16 decides asks, 1/2 applies
  messages, 1/4 runs orders of who owns no program of the group. An order's fixed part, installs, votes and `unlink` orders are the block's.
- **Slower**: messages and asks wait; the author holds an order back, and a block that holds one past the budget is refused (`group`); a rule misses
  its turn (377). A run that had a whole budget and still wants fuel ends out of fuel. `fuel()` never shows what mates spent.
- **The author's policy** (`node.js`; not checked by others): it stops trying a group after 2 orders that do not fit, counted apart for owners and
  strangers; a first order that finds too little left waits at most 8 blocks; after a block that held an order back, the next takes the first
  order of every signer before the second of any. First in, first out otherwise.
- **Who sends** is the program that calls `send`, `link` or `unlink`, at any depth: its name, its number, its fate. A callee cannot carry on what the
  order allowed (215); it may consume what was allowed to it.
- **Slots: `{slot}`, the caller's full name.** The old `{caller}` stood for the signer and let a reach go into one participant's keys, wherever they
  were. Here every key is under `{self}/` and the segment is the chain's own word for the immediate caller, so an entry can touch only the program's
  own keys, in the place of the one who called. In a slot entry only that slot is live; everyone else, the program included, sees slots as the last
  block left them, and the program can never write one (209). So no key is written by two groups. To take what lies in a slot the program marks it in
  keys of its own, and the caller's next call sees the mark and clears. **Where the slots are is one answer for a whole block**: what the version
  the last block left in force says (`registry.js` `placesOf`), for every run of any version, called by an order or by a program. A kept version
  called by its id, or one installed in the block, so reads those keys as the last block left them and cannot write them (209), and its own slot
  entry does not run (219) when it keeps slots elsewhere: before, such a version wrote a key another group wrote in the same block. The first
  block of a new program is one without slot calls for the same reason (nobody else can call it in that block anyway).
  A slot entry that needs a key shared by callers is refused (375); it cannot send, link or call what writes (220).
- **The link of a fight**: nothing forces one. A refused attack arrives by message a block later. Row 9c gives a land's programs a rule that accepts it
  within the room their mates need, and a message of attack that holds by itself.
- **Turns counted apart**: a program is given `height()`; nothing assumes that two linked programs counted the same.
- **Faults of version 5 mended**: 600 counted for each run that applies messages; carried names paid; old fates forgotten after the block's
  writes; the entry `__proto__` refused (360); the first place in a full queue by owner. By owner and not by program because slots
  give one owner's many programs no more places either; many keys of one person stay the open limit.
- **Measured fuel** (`era6.test.js`), beside the study's 365 for opening a link: an ask 8,303 (7,000 of it for the link's whole life, the rest the ask and the
  deciding; 1,003 when the other has no rule), an acceptance 176, a call along a link 337, a slot call 269, a close 7,003, `linked` 63. The study
  priced no finding of groups. With less, cutting groups of 16 with waiting links at their edges passed the factor 10.
- **Prices** (`links-price.test.js`, times the ordinary unit, at most 10): ask 1.20, accept 1.79, use 8.20, close 0.90 to 2.10, 20 groups of 16 cut in two with 32 links
  waiting 7.99, joined again 7.58; turns of one message 4.44 applied and 6.48 lost. 500 links closed by disuse in one block: 76 ms.
- **Groups apart and all in one run give one World** (`links-population.test.js`): 100 programs, seeds 1 to 3, 9 blocks; no key written by two groups, the same
  digest whole, with groups' orders mixed, and with each group alone. Seed 1: 12 groups, the largest 15 programs.
- **The ceiling**: largest group 16 on a clique, a random graph and a power law. **The stranger**: with its links the newest 0 of 105 mates compute
  anything else; with the oldest, 0 of 105 behind a rule that looks at the room, 105 without; closing the link and asking the mates
  again in the same block repairs it in 3 blocks (105, 75, 0).
- **The budget** (`links-budget.test.js`): a program asking twice its budget alone runs at 40 %. In a group of 9 asked for 1.65 budgets the heavy member runs at
  45 % and its mates at 100 %; the study had all at 46 %. The rule is the same (the group has one budget); the difference is the
  author's turns by signer, which rules and messages do not have (not measured for them). Every program outside: 100 %.
- **A flood of 80 asks**: 64 waited and were decided over 13 blocks; deciding used 365,439 units of the 1,245,456 paid.
- `guide.test.js` runs the example of CHAIN.md and programs built from the lines of LANGUAGE.md: an example that no longer runs fails.

## Blockchain: a rule with a copy for each participant (`blockchain/src/registry.js`, `declare.js`, `groups.js`, `chain.js`, `rules.js`, `upgrade.js`, `node.js`, `links.js`, `blockchain/agent/prompt.js`, `blockchain/LANGUAGE.md`, `blockchain/CHAIN.md`; delivery `chain-copies`, 2026-12-22)

Row 9b2 of `blockchain/CONTRACT.md`: chain version 7, which is version 6 plus copies. Era stays at version 6: a copy needs nothing the
language lacks (`self()` tells it its owner, `caller()` tells it another copy). No game program (row 9c).

- **Why, measured on chain version 6** before anything was built. Two seeds of one text are refused (one id). A land that is one of the chain's
  programs has no owner, so no lane is kept for its player: with nobody else its player had 12 turns of 12, with five strangers sending
  orders it refuses, each with an input of 20,000 values, 8 of 12 (4 lost). A land that is a program of its player's: 12 of 12 both ways,
  but one order of its owner replaces its text, with no vote and no jury. On version 7 the same attack on a copy: 12 of 12
  (`copies-attacks.test.js`, which also runs the one program of the chain, still 8 of 12, so that the attack is known to be real).
- **The word is `copies: true`**, only ever `true` or absent, in a rule's proposal and a seed. In the id: a text with copies and without is two
  rules, and voters vote on which. Refused by the order's shape with `every` (a block's work would grow with the participants) and in an
  install or a new thing (a thing for each participant was not asked for; a jury of three would then bind everybody's copy).
- **The name is `chain.<rule>.<participant>`**, not `<participant>.<rule>` (an install could take it, and `caller()` would prove nothing) and not a
  new first word (the owner of the text is the chain; one more word would be one more form to check everywhere). At most 135 characters. No name
  is the beginning of another with its `/`, so no pattern of one program covers another's keys (tested on 40 like names).
- **Nothing is written for a copy.** `Registry.find` answers for the name with the rule's version, `owner` the participant, `as` the full name. So a
  copy is there from the start, a vote's change is one record, and joining and leaving are not events. A name of that form whose participant never
  sent an order is a program like any: it can be messaged and linked at the sender's cost. Asking who is a participant would have cost a read
  and given nothing, since a key is free.
- **The name is a program only when the rule has copies.** Otherwise, and for 63 digits, an upper case digit or a rule that does not exist: 304 for an
  order, 211 for a call, 363 for a message, 370 for an ask. Orders whose shape holds a name (allowances, `unlink`'s `with`) take the
  form from version 7 on and refuse it before.
- **Who the chain takes for the owner**, each place: the lanes of the budget (`groups.js` `Meter.laneOf`, in `chain.js` `runOne` and the author's
  queue in `node.js`), the places in a full queue of messages (`messages.js` `admit`) and of asks (`links.js` `settleLinks`), the order `unlink`
  (`chain.js` `unlinkOrder`), `{owner}` in a reach (`registry.find`). Never: install, retire, a pinned version kept, propose, depends,
  review, inventor (the rule's), home only (a copy never is), who pays with $FABER (who signed).
- **`unlink` names the rule**: `{name: "chain.land", with}` closes a link of the signer's own copy. The full name of a copy as `name` is refused
  (302), so no order can even name another's.
- **A new version keeps `copies` as it was: 381** (353 when marked `change`, which compares all that is declared). Not settled at the activation too:
  one vote a name is open at a time, and a change or a review keeps the declaration.
- **One text of a rule in a block** (`registry.js` `risen`, `now`; `rules.js` `blockStart`). A call between programs runs the version the last block
  left, or groups would depend on the order of runs: an owner may replace its program in the middle of a block. A rule of all cannot change there: a vote's
  version is placed at the start of the block, before any run. So on chain version 7 the registry of the last block asks the present one for
  the rules placed at this block's start, by name, number and place of slots. As first built it did not: orders and messages ran the new text and
  a call along a link the one before, and a verifier who voted a version that counts wood in tenths lost 45 tenths between two linked lands in that block.
  The first answer was a warning in the guides (two votes for a change of meaning); every AI that writes a rule would have had to know it, and a version of the
  chain is never edited, so it was mended before version 7 was closed. Tests: `copies.test.js` (the four ways to call, chain version 6 beside it as it was),
  `guide.test.js` (nothing lost between two linked copies, in one vote), `copies-population.test.js` (one digest, groups apart, in the block of the change). A thing's
  new version, decided by a jury in the middle of a block, is still met by calls from the next one. A view's change of a rule, decided so too, changes
  nothing a run does, since a run takes the code of the version it stands on. One case is left, and harmless: a view's change proposed, drawn and decided whole
  in the very block its rule changed is found by a call to `name@N` later in that block, so there the order of the orders tells; every node runs them in one order.
- **What waits in a copy when the new version has no inbox or no rule for links**: 369 and 370, links stand, slots move with it. The same
  code as for any program; a test holds it for copies.
- **The rule under its own name runs too.** To forbid it would be a special case in every place that calls. It has no owner, so any stranger
  can fill its budget: LAND in the tests refuses to be a land there. The World's numbers belong in the rule's text (a function), written once
  under `chain.<rule>/numbers` only for the programs of others to read.
- **A turn** is a pattern in the program, not a thing of the chain: the entry keeps the `height()` of its last turn. Whose call can only help: the
  owner, a partner along a standing link, a partner's owner. Tested: one of two owners sends and both lands have their turn; two turns asked in a
  block are one; a stranger's order with too little budget ends out of fuel and leaves nothing, and the owner's in the same block goes on, also
  with the guard taken out.
- **Whom a land lets in, and how many turns one run gives** (found by a verifier in the first sample). All copies have one text, so a rule for links that lets
  in any land lets in anyone, and the owner of a linked land is of the house in the shared budget: one big order a block took 6 turns of 12
  from the other land; a stranger woke sleeping lands; and four linked lands of 382,215 a turn never moved again, each turn giving all the others'
  past the 1,500,000. No fault of `src/`: the pattern was wrong. LAND now lets in only lands its owner named (`mates`, 16 at most, each once; `let_in`
  writes nothing, since any order may call it), `go({unlink})` drops the name too, and a turn gives a mate's only while 500,000 more, the most a land
  alone may use, fit in what the run may use (500,000 for itself and each mate it sees linked, less 10,000; a land woken by another is told what is
  left, because `fuel()` does not say what the first one used). Tested (`copies-attacks.test.js`): uninvited, the burner is refused (374) and the other has 12 of 12, with
  a rule that lets anyone in 8; the four heavy lands have 8, 8, 8 and 4 turns in 12 blocks and no order ends out of fuel. A mate the owner did name still
  has that power until dropped, and a fight by link would give it to an enemy: left to row 9c in CONTRACT.md.
- **A case may name a copy** (`copy: <participant>`): without it a same-behaviour version of a land would run as the rule itself, which is no land, and
  every case would end in the same refusal, never cheaper in what matters. 352 when the program has no copies.
- **The agent** tells voters and judges, before the untrusted data and in its own words, that the rule has copies and what that means.
- **Closing links by disuse listed links that were not due** (`links.js`): the scan took the first 500 looks and stopped at the first that is not due, so
  a block read up to 500 keys more as links grew. It is now bounded by the block. Same closings in the same order, recorded heads unchanged.
- **A block does not grow with the copies** (`copies-attacks.test.js`), in keys read, with 10 copies and with 1,000, all linked two by two: 39 at the start of the
  block in which a new version comes into force, 71 with one turn of two linked copies, 73 with the block's end; both the same.
- **Fuel**, the same small text as a copy and as a participant's program on version 6 (`copies.test.js`; without the order's fixed part): a call 571 and
  548; a call that calls along a link 1,055 and 1,018; a message sent 4,666 and 4,656, applied 452 and 433; an ask 9,059 and 9,049, decided 280 and
  271. The difference is the name, 6 characters longer with this rule, which every key carries.
- **Groups apart and all in one run** (`copies-population.test.js`): 60 copies and 40 programs, seeds 1 to 3, 7 blocks, a new version coming into force in one: no key
  written by two groups, one digest. The loop is `population.js`, taken out of `links-population.test.js` unchanged.
- **The guides** stayed inside their bounds by condensing (LANGUAGE.md 16,487 characters, CHAIN.md 17,998). LANGUAGE.md now says that a reserve is kept by the
  fuel used, not by what `fuel()` shows, and that a group's first order may end out of fuel; the owner's expression faults in the rule itself, so it says
  to ask `isLand(self())` first (found by writing a program from the guide). CHARTER.md is unchanged: a judge needs no new question.

## Blockchain: a land as a program (`blockchain/game/land.era`, `world.era`, `lands.js`, `measure-lands.mjs`, `blockchain/test/lands*`; delivery `chain-lands`, 2026-12-23)

Row 9c of `blockchain/CONTRACT.md`. Nothing of `blockchain/src` changed: chain version 7 and Era version 6. How it works: `blockchain/game/README.md`, "A land as
a program"; the figures: `MEASURE.md`, the same title. Why it is so:

- **Two programs, no reading entries.** One land's rules came to 42,509 characters once the joining of regions, the plan of groups and the setup were gone, so nothing had to
  be split off. A turn that calls nothing has no budget to share and no version of another program to depend on.
- **One key for all units.** All change every tick. A key each would cost 76 characters of name or more for each, read and written; a turn of 10 settlers now writes 3
  keys, where a block of row 9 wrote 122. Things that seldom change (stock, nodes, stations, parts) are a key each, read when first needed.
- **The walk grid is a key a row, 2 bits a cell**, the form the box's `path` reads. Rows with nothing in them have no key: 66 keys and 1,949 characters
  for a natural land.
- **Parts are lists, not records.** The game allows 600 on a land; as lists they are at most 50,400 characters, as records they would not fit the 65,536 of a value.
- **Where the solid parts stand is apart from their list, a key a row of squares** (`solid/<row>`), with one integer a part and row (its number, its first and last
  square). A list of parts for each square, in the same value as the parts, came first and did not hold what the game allows: a wall 6 units long at 45 degrees is in some
  25 squares, and 600 of them passed 65,536 characters (fault 207). Now 600 parts of 12 by 12 units, turned, are 33,064 characters in all, 3,522 a row. The squares
  are found from the rows once a run, for the squares asked only. A call of `build` carries as many parts as its fuel can mark on the walk grid (`buildCalls`).
- **A node's regrowth is stored by the turn that first looks at it.** Kept in memory only, it reached the store when another harvest of the same run happened to write
  `nodes`, so the keys depended on how ticks were shared among turns (18 of 3,144 states of `long`; the land did the same either way).
- **An order waits for a later block.** The author of a block chooses the order of its orders. Were an order to units taken at once, "turn, order" and "order, turn"
  would give two states. Kept with its block's number and taken at the first tick begun by a turn of a later block, both give one (tested). A unit keeps at most one of an earlier block and one
  of this. Crafts and weapons act at once: they change stock between two ticks, and a participant's orders run in its own numbering.
- **The first turn does no tick.** It writes the beginning (34,094 to 41,235 fuel). Walls that cost more than 100,000 are taken by a turn of their own before it (200,001 for the 600 largest): together they
  would pass 240,000. With ticks in it a large land's first run would be the
  heaviest of all.
- **What a turn may use is counted from what it used.** `fuel()` counts down from 1,500,000 whatever the group has left. 365,000 = 500,000 - 125,000 (the quarter that
  strangers' refused orders may take, and they may come first) - 10,000. The land's own orders of the block are counted in the key `spent`. Below 240,000 the
  strangers' part is dropped, since a land of the largest sizes needs that much to go on. If strangers took theirs too, the order runs out and the block's
  author holds it back.
- **Bounds stated in the text and held by a test**, not measured by the program as it goes: a piece begins only when its most fits. They are above the worst cases found (table
  in the README). The bound of a tick is the loosest, three to four times the worst found: it adds up every unit in its worst case at once. It costs nothing until a
  turn has little left: 0 of 480 turns of 12 settlers did fewer than ten ticks.
- **A tick may stop between two searches.** Sixteen searches at their most are 2,480,000 fuel, five budgets; a whole tick or nothing would stop such a land for
  good. The count of searches and cells of the tick is kept in `turn`, so the same searches are done in the same tick on any fuel.
- **A search has fuel of its own** (115,000, the box's `fuel` of `path`), never what the turn has left: a path cut by a turn's budget would make the state
  depend on it.
- **`free` looks 13 rings of cells round a goal and 3 round a unit**, and 1 when it leaves a bed: what row 9's paid limit came to; every situation agrees with the game.
- **Each land has its own 16 searches and 40,000 cells a tick.** The game shares them among all lands. Beside the game the tests lift the game's limit.
- **A trap hurts no unit here.** Traps hurt units of other lands only, and each land computes its own units, so it belongs to the land of the unit hurt: row 9d.
- **The defence is built and has nobody to defend against** (`foes` gives none). It was tested beside the game with that one function replaced in the test. It is here because it is
  a land's own units acting on its own ground; what a blow does to the other is row 9d's message.
- **What `chain.world` believes.** It writes what its maker says, then is sealed. The maker is whoever calls `setup` first, so on a chain that is not a test's anyone could be: row 12.
- **Land 14 of `long` parts at tick 1,075** and did not with row 9's programs. Traced: settler u795 comes home and is 1.50037
  units from its stockpile in the game, 1.49915 in the program, on the two sides of the 1.5 from which it unloads; so the program unloads it a tick earlier.
- **The test that shares its helper**: `game-lockstep.js` takes the World to run (`make`), whether the game's limit is lifted, and which lands to compare (`only`, so
  that threads share a situation). Its defaults are what it did before.

## Blockchain: lands that fight and raid (`blockchain/game/land.era`, `world.era`, `lands.js`, `lands-numbers.js`, `blockchain/test/lands*`; delivery `chain-fights`, 2026-12-23)

Row 9d of `blockchain/CONTRACT.md`. Nothing of `blockchain/src` changed: chain version 7 and Era version 6. How it works: `blockchain/game/README.md`, "Lands that meet"; the figures: `MEASURE.md`,
"Lands at war". Why it is so:

- **A unit's record is in two keys**, `seen` (what others read and messages change) and `units` (the rest). Others read a third of the characters, and a message that hurts a unit writes the small half only: applying 12 blows costs 9,758 fuel,
  where a handler that reads and writes the whole list of 12 used 12,152 before doing anything. A unit whose half in `seen` is gone is dead, so a message kills without touching `units`.
- **A land tells where its units are, rather than others looking.** Reading the units of a land of 12 was 5,951 fuel, 137,000 for 23 such lands every block. The key `out` (squares of half a ground) is 23 small reads, and only the lists of those that matter follow.
  Bounded by 4 lands, 24 units and 60 squares a block and taken in turn by the block's height, so nobody is unseen for long by coming with many. The step of the turn was four at first: with 25 plots that is one round in 25 blocks for some; with two, every one of 23 is seen
  within thirteen (tested).
- **Legs, not a joined grid.** The box's `path` reads a grid under one key prefix, so two frames joined (168 by 96 cells) must first be written as a grid of the land's own: 44,699 fuel for each pair of lands whenever either changed, and then a search on a
  larger grid (17,338 for a way of 110 cells on open ground). A leg is 2,182 for `way` and an ordinary search (9,159 for 60 cells). The frames overlap by the whole strip of 24 between two grounds, so a leg ends just past its middle and the next begins in the other's frame. The most a search costs stays
  112,654.
- **Searches are paid by ticks, in cells** (400 a tick, 12,000 kept): with the bound of row 9c a tick waited for all its searches, and dear ones made ten ticks into one. 12 settlers sent every block to a place walled in now do 391 ticks in 40 blocks; they did 40.
- **A tick may stop after any unit or shot**, not only between searches: with foes near, one unit's tick may read another land and look along a line of fire (30,000 counted), so twelve of them never fit a careful turn together.
- **What is the same for a whole run is kept in it**: the line of fire between two units that did not move, the nearest foe among many for five ticks. Without it a turn of 12 in a fight did 6 or 7 ticks where it now does 10 at 3 settlers and 3 to 4 at 10 to 12.
- **Believing a copy.** Only a name `chain.land.<64 characters>` that `chain.world` gave a plot is listened to. All copies have one text, so what such a message says is what that text worked out from that land's state; a participant cannot send in its name.
  The first line of `hits` refuses the rest for 502 fuel.
- **An effect says what was done, not the result** (who, with what weapon, how often, in which block), and the receiver works out the health. So two blows from two lands add up in any order, and none can carry a number nobody computed.
- **A blow once, though it is said again.** The chain applies a message once or tells its sender that it did not. Only "refused" and "lost" are said again; what `sent` no longer remembers counts as applied. Equal blows are joined only within one block: joined across blocks, a
  blow said again took the age of the newer (the ledger of the tests found it).
- **Goods by the height of the block.** `owed` and `got` rest on one fact of the chain: another land reads the state as the last block left it, so a taker sees all that a block granted at once, or nothing of it. So one height says how far a taker has read, and a claim cannot be made twice, by two units, or after death.
  The first form was numbered by the message that asked, which an ask that waited in `due` does not have when a turn, or a message of another land, answers it.
  Not taken: sending the goods in a message back (a handler cannot pay for one: a send costs more than twice what it brings), and marking each record as taken (the giver would need a message more).
- **The raider walks home before the answer**: waiting at the stockpile two blocks would be twenty ticks under fire that the game does not have. The goods come to its hands on the way.
- **A heap belongs to the land whose unit died.** It lies where the unit fell, on anybody's ground. That land's own text keeps it, so a land that stands still still gives it, by the same grant.
- **The land where a thing was destroyed clears its walk grid itself**, in pieces (`due`): a bed or a large wall takes more than a message brings. `over` holds, for the few cells that two things cover, how many: taking one away needs no look at the others. A test compares
  every row with that of a land made without what was destroyed.
- **An enemy's turn is on top, not instead.** `pace` keeps how many of the block's ten ticks are done and whether the owner had its turn. It cannot choose `fuel`, makes no search cut short, and does not count for the truce or for `careful`. For 3 settlers the state is that of the owner's turn alone in every
  one of 12 blocks; with 10 and 12 the owner sometimes ends one tick ahead, since the enemy paid for what had waited.
- **The truce's 120** is `sim/`'s 60 s to be offline and its 60 s more, at a block a second, through `numbers.mjs` into `lands-numbers.js`: put in `numbers.json` it would move row 9's digests, which take that file whole.
- **Why a careful turn exists.** Messages that end before `hits` runs, and strangers' orders, use the budget without the land knowing: `spent` cannot count them, and `fuel()` shows 1,500,000 less the run's own. A turn that asks for 365,000 then ends for want of fuel, and so would each one after it. It
  is seen from the outside: a block without the participant's turn. Then it asks for 244,000, always there (next entry). It costs a land whose owner had only been away a few ticks of two blocks, if it is large.
- **Five places in a land's inbox** (it was 64). A message whose value is long burns all it brings, 24,100, before the first line of `hits`, and no program can refuse it. With ten a block and strangers' orders only 125,000 were sure, which a land of 12 cannot do a tick with: a peaceful
  one did 63 ticks of 300 under three strangers' programs and three strangers' orders, and one besieged nearly stopped. A limit inside `hits` (90,000 a block, the first form) comes too late, since those messages end before it. Five leave 254,500, more than the 240,000 no land's `floor` passes:
  one turn may still end out of fuel, the careful one after it never. Paid for with blows: past five senders a block they are refused and said again (10 blocks), so strangers' programs can delay a siege and never stop a land. (Found after the delivery: with some hundreds of keys they stop the siege; the last entry.) Not taken: a smaller `fuel` (a blow at a large land needs what it has), and a
  place kept for lands alone, which the chain does not have.
- **No effect may be dearer than a message.** A bound that grew with the land (the walls under a large part, all at once) was above what a message brings, so what waited first never found room, all behind it waited too, and a land that stood still could not be hurt any more. Now ground is cleared a row at a
  time and each effect states a true bound that fits in any message: tested for whatever waits first, on the largest land, by messages alone. 24 effects wait at most, for the list itself has to be read; the rest is dropped without a word, and the attacker strikes again.
- **`chain.world` answers readings.** `land.era` passed 65,536 characters. Moved out were the parts that only judge or reckon, `order`, `craft`, `equip`, `grant`, `take`, `cleared`, `way`, `look`, `beginning`: each with all it needs in its input, so each can be read alone.
- **The bench charged no inbox.** `Lands` gave a run the rule's program without its inbox, so a send looked 48,000 fuel cheaper than on a chain. Mended; `sendCost` is 55,000 from it. The box and the chain now hold the same lands block by block in the recorded war.
- **Compared before recording again** (`lands-head.json`; the lands' text changed): the lands of the scenario of row 9c at its end, 300 ticks, run with this text and with that of commit 6057a62. The units (23 fields each), stocks, nodes, stations, parts and ticks of all 24 lands and their 2,304 rows
  of walk grid are the same; nothing differs. The height is 36 and not 35 because `chain.world` is told the ground of the plot nobody holds. `lands-record.mjs` now says when a head may be recorded again.
  Both heads were recorded again after the verifiers' corrections (inbox of five, grants by height, `fell`, true bounds). Compared with the text before them: at the end of the scenario of row 9c every key of every land is the same. At the end of the war the same 57 units live, the same 15 are dead, by
  the same hands and in the same ticks, stocks, nodes, stations, parts and grids are the same; what differs is `owed` and `got` (heights, not message numbers), `spent` (fuel), and the name of one heap of land 3, made from the grant's number.
- **A land at peace stays inside row 9c's fuel.** The first text that fought cost 10 settlers at work 157,318 a turn (209,084 at worst), past the 125,000 and 200,000 that `chain-lands` holds. Now 118,835 and 174,794: only units that may fight look for a foe, foes abroad are looked for
  near guarded posts alone, a unit gone out for a drink does not make its land look every block, needs above zero are not checked twice a tick, and a tick of a land with nobody near is begun whole. None of it changes what a unit does: compared with commit 6057a62 as said above, nothing differs.
- **The comparison with the game** asks for equality in who dies, of whom, what is destroyed, what is seized and what is in stock, and lists every exception by name in its test. A bound on time alone would hide a blow applied twice: three seeded faults (twice, dropped, said again after it was
  applied) and three of goods (taken twice, dropped, not taken out of the stock) make it fail.
- **Seen, and not mended here** (they are the chain's): a stranger's long value burns all the fuel its message brought, 24,000, before the receiver's first line (hence the inbox of five); and a land's own participant can delay blows some
  blocks by filling its land's queue with its programs' messages. With the programs of one owner both are bounded, and what is said to the land still arrives (tested).
- **Not bounded with many keys** (the flood of the inbox is closed by the next section, not that of the block's fuel for messages, told there; found by the launching session after the delivery's own checks, which stopped at 80 owners). Places in a full queue are drawn by owner, and a key costs nothing: with 300 other owners' programs sending one value a block, a settler that dies in the block after the first blow was not hurt once in 118 blocks, all but the truce.
  The inbox of 64 let the same settler die by block 5 at most, so the inbox of five trades one attack for another. Tried on a copy of `src/messages.js`: a land's inbox that refuses, before places are given, whoever is no copy of `chain.land` lets it die in block 1 under the same 300, and a
  land of 12 at peace does its 291 ticks of 300 under the strangers' long values.

## Blockchain: an inbox that says who may write to it (delivery chain-inbox, 2026-12-23)

Row 9d2 of `blockchain/CONTRACT.md`, chain version 8: version 7 with one field more, `from`, in an inbox. The language, its prices and its limits are those of Era version 6.

- **The name of the field and of what it holds.** `from` is what a message already calls its sender (`stamp().from`). An item is a full name a program sends under (`thing.x`, `<key>.x`, `chain.x`, `chain.x.<key>`, `home.<key>.x`), or the beginning of such names, up to a dot, and `*`: `chain.*`, `chain.<rule>.*`, `thing.*`, `home.*`,
  `home.<key>.*`, `<key>.*`. No other dot stands where a name has none, so `thing.x.*`, which could name nobody, is refused with `*` alone, `chain.land*` and `~` names (361, the inbox's reason: one declaration, one reason). A bare `*` would say what an absent list says.
  Whether the program named exists is not asked: it may come later, and a copy exists for everyone.
- **{self} and {owner}.** `{self}` is one name, exact. `{owner}` is a key, so only a program with a participant for owner may say it: of mine, or a rule with copies. In the rule under its own name it names nobody. A thing's owner is itself, and a rule's is `chain`: refused there, so that nobody reads it as the author.
- **Bounds** (`limits.js` `SENDERS`): 16 items of at most 135 characters, the longest name there is (`chain.<64>.<64>`). An item that lies inside another is accepted: finding it would cost more than it saves. The count is checked before the list is sorted.
- **The order** is that of code units. An order's list is put in it; a genesis has to bring it so, as with everything else in a seed. The id is made of it, so two orders of one list are one program.
- **On versions 1 to 7** the field is refused by the very text that refuses any other unknown one (`declareShape`): tested against a misspelt field.
- **Reason 382, one for "refused" and "lost"**: to a sender both say the same, the receiver does not name you. 363 stays for a program that takes no messages at all.
- **Before turns, not only before places.** Places go to the first message of each owner before the second of any. If an owner's unnamed programs were counted there, they would push back the turn of its own land. So the filter comes before the count (`admit`). The trial copy measured before the delivery filtered before places alone.
- **The draw of a full inbox that names its senders comes from the block's draw**, the author's signature of the chain and the height (`node.js` `drawContext`), and not from the digest of the state. Any order moves the digest, a stranger's too, so with it a flood would change who finds room: not in its favour, but the block would not
  be the one it is without the flood. A block carries `draw` only when something in it drew; a node that finds a full inbox and no draw refuses the block ('draw'). The author of the blocks knows this draw beforehand; it could already choose among digests by the orders it takes, so this gives it no new power, and row 14 replaces the author. Inboxes without
  a list, and asks for links, keep the digest.
- **What a refused message pays: its send** (1,200, a quarter of its name, its value). The fuel for its applying is charged only when the list as the last block left it names the sender, so every node charges the same whatever version comes into force in that block, and a run cannot know better. Three cases follow. Named then and not at the block's end: refused
  (382), and it paid, as one past a full queue does. Not named then and named at the end: it brought no fuel, refused (382). To a program that had no inbox then: 363, as before.
- **Is 1,200 enough?** `inbox-price.test.js`: a block of 2,400 messages, each looked for twice in 16 names of 129 characters that differ from the sender's in the last: 2.6 to 2.7 times the ordinary time a unit run alone, 3.6 beside other tests, where 10 is allowed. So nothing is charged for the list.
- **What waits when the list changes.** Lost (382) at its turn, without a run and without fuel of the receiver, as with a version that takes no messages (369). The other way, to apply it because it was admitted, would hand an entry a sender its text never expects: the list is a promise to the text.
  An install changes the list after the block's messages were applied, so only what the budget left waiting meets it; a vote changes it before.
- **A judge and a voter** see `from` in the data, and before the data a line in the chain's words: who is refused, what `.*` means, that a copy of a rule costs nothing. The names themselves, which the author chose, stay among the untrusted data. Without a list the text is what it was, to the byte.
  A case of `change: "same"` may still be a message from a caller the list does not name: it runs in a closed store and proves nothing false, so it is left as it is.
- **What the list does not do.** `chain.land.*` names as many programs as there are keys. The safety is in the text: `land.era` sends in one place, `post`, inside a turn, and a turn of a copy without a plot ends at `chain.world:beginning`. `lands-inbox.test.js` calls the five entries with fourteen inputs, before the World is made and after, by the owner, by the
  owner of a land and by programs, of such a copy and of the rule under its own name: no message, no key.
- **The lands' heads, recorded again** (`lands-head.json`, `lands-war-head.json`). Compared before: run on chain version 7 with the inbox without `from`, both scenarios give the heads of commit 30a62ca, hash, state and the hash of all heads. Run on version 8, at their end all 2,009 keys of the lands and of `chain.world` in the scenario of work, and all 2,120 in that of
  war, hold the same values. What differs in the state is the record of the rule's version (its id and what names it), which now holds `from`. `lands-record.mjs` now says that a change of what `lands.js` declares, or of the chain's version, is a reason to compare and record again.
- **Five places stay.** With strangers out, only lands fill them, and 23 lands can: 500,000 less 125,000 of strangers' orders less N times 24,100 is 254,500 for five and 230,400 for six, under the 240,000 a land's floor may reach.
- **Measured again on version 8** (the probes of the launching session). A settler attacked by one land of 3 dies in block 1 with 0, 20, 80, 200 and 300 other owners sending, and with 300 sending 8,000 characters each. A land of 12 at peace under three programs' long values and three strangers' orders: 291 ticks of 300, and no fuel for messages (120,500 a block with
  the list taken out). 23 lands of 12 on one: 76 ticks in 16 blocks, as before, and more blows arrive, since no place is burnt: 3 settlers dead where 1 was.
- **Allies that are lands.** They strike the besieged land's walls with bare hands, the cheapest thing a land says in every block; an empty message cannot be sent, the text sends only what was done. The owners' first messages come before any second, so with up to four allies and one attacker everybody has a place: no delay, by construction and measured. Lands of 12, a kill in block 8:
  8 allies, blocks 8 to 13; all 22, 8 to 22, 14 in the mean (18 fights). The brief asked for a cure if a few allies delay a kill by more than the ten blocks a blow is said again: a few delay nothing, so none was made. All 22 at times do, and that is the whole World on one side.
- **What the list does not close: the block's fuel for messages** (found by the verifiers; the mechanism is of chain version 5 and the same on 7). `startMeeting` gives each group a turn at the block's 4,000,000, and a program that writes to itself with an inbox of 240,000 uses a sixteenth. With N of them always waiting, a land's messages are
  applied once in about N / 16 blocks, and wait meanwhile, refused to nobody. Measured, one owner's programs: 96, every 6 blocks; 192, every 11 or 12; 600, every 37 (a settler dies in block 34, not in block 1). 600 owners do the same as one. The builder's first figure, two blocks of delay, was taken with no messages piled up before the fight.
  `lands-inbox.test.js` holds the fact, so that the documents and the chain change together. **Not mended here**: the row changes who may write to an inbox and nothing else, and no cure tried closes it. Turns by owner in `startMeeting` (as `admit` gives places) would end the form that needs one key; the form of many keys stays with "Delivery 6". Untried, for the maintainer to decide. (Closed the same day for the lands by row 9d3: the next section.)
- **Asks for links**: measured, not built (BACKLOG.md, "From the builder of chain-inbox"). A cheap rule for links decides all that wait in each block and is not hurt; a dear one is.
- **The tests of the war on a chain are played twice**, with the lands' inbox and with `from` taken out: what they asked of the old inbox is still asked of it, and the new one is asked for more.
- **For the scenarios of `scripts/verify`**: `landsBench` takes `inbox` and `chain`, and `lands-programs.js` gives `OPEN_INBOX`, the lands' inbox without its list.

## Blockchain: a part of the fuel for messages for the rules of all (delivery chain-mail-share, 2026-12-23)

Row 9d3 of `blockchain/CONTRACT.md`, a change of chain version 8, which no chain in use has. `src/messages.js` "THE TWO PARTS" is the rule; the figures of the fights are in `blockchain/game/MEASURE.md`.

- **A group, not a program, is of a part.** By program would be simpler to find and would leave nobody to pull a rule out of its part. But a linked group would then be served in two pieces, its rules before or after its other programs by how full the rules' half is, and what a group does would depend on other groups; that it does not is what lets groups run
  apart (`apart.js`). So a mixed group is whole in the others' part. Who can do it to whom: a program that a rule's text accepts, to that one group, while it stands linked. Tested: such a copy waits among the others, a copy linked with a copy does not, a rule without `links` refuses (370), and `land.era` has no `link(`.
- **Half and half, a constant** (`PARTS`): a genesis that gave one side nearly all would bring the hole back, and nobody has asked to choose.
- **Three passes**: the rules within half, the others within all that is left, the rules again. The rules go first because they are few and their work is known; the others' half is what the first pass may not touch (`keep`).
- **A group goes on in the third pass where the first left it** (a generator, a step at a time), and a turn the first pass has no room for waits whole instead of being cut. With the prototype's way (begin the group again, cut the turn to what is left) the order of the programs of a linked group would depend on what others spent, even in a block with room for everybody.
  `mail-turns.test.js` shows it does not: 80 copies in 8 groups, more than the half and less than the whole in five blocks, give one digest and one record whole, shuffled, and each group alone. A turn larger than the whole half (possible with thousands of tiny messages) is cut, or it would never fit.
- **Turns by rule** (point 3 of the brief: turns, or a line that warns voters). Measured with a rule whose copies' inbox asks 240,000 and is open to anyone, beside two lands in a fight. One line for all rules: 200 busy copies, the land hears in blocks 5, 17, 30; 400, in 8 and 33. A line a rule: 1, 2, 4, 5, 7, 8 with both, as with none. It is one line more in the
  code that picks (the least fuel so far) and a function that names the rules waiting, so it was taken, and `agent/prompt.js` and the voters' text stay as they were. By fuel and not by count, because a dear rule's step costs ten times a land's.
- **Where each line goes on.** With the group it was cut in; but after it when that group began the line in this block and had a step. Without the exception a group can hold its line for ever: messages of 60,000 characters that bring 200 fuel cost a group's budget nothing and the block 30,300 each, so 130 fill 4,000,000, and the group is first again. Found here,
  on versions 6 and 7, where it stays: with the smallest `messageFuel` a second program was not heard while the first had some waiting (819 still waited after 16 blocks); on version 8 it is heard within two.
- **Which rule begins**: the first in turn that had no step in this block, or else the first that was cut. So no rule is passed over twice, and the bound is rules times programs of the rule. With seeds 1 to 3 on the smallest `messageFuel`, both parts cut in 32 to 37 of 45 blocks, the longest wait is 8 blocks among the rules (bound 21) and 7 among the others (bound 16).
  The bound is of a group's step: which of its programs has it is drawn anew each block, as before. In that traffic no group fills its line alone, and the bound holds counted in groups; in general it is in **programs** with something waiting: the line goes on after a name, so a linked group that
  fills it alone opens it again at its next program, once for each. Measured by a verifier: 8 linked programs with long cheap messages, on the smallest `messageFuel`, let another be heard once in 9 blocks, as 8 programs apart would.
- **Work-conserving, how far**: at the end what is left is less than what the next in turn of each line may cost. A smaller message further back in the same line is not looked for: it would overtake the dear one for ever, and finding it would mean looking at all that wait.
- **The least `messageFuel`**: 2 * costOf6(240,000, the longest record) = 1,120,920. With less, a dearest message would fit in no first pass and wait for ever while the others are full. Only tests of chain version 5 name a `messageFuel` that small; no genesis had to change.
- **`~msgat` on version 8** is {first, others, rules}: the rule that begins, the name the others' line goes on after, and one name for each rule's line that was cut; absent when nothing was. It was a name. A chain already at version 8 would hold a name there and its replay would part; none exists, the World's chain is not begun. A snapshot holds the record as any key.
- **Finding the next group.** Rules' names lie together (`chain.`), so the others' line jumps over them in one look, and the rules with something waiting are found by a hop each. The one thing out of place is a copy linked with somebody's program: those are listed once a block from the links that stand (`~in/chain.`). 1,200 linked copies cost a block 0.4 ms, 0.33 us each, and a
  link that no call uses closes after eight blocks, so its upkeep (a call of 1,632) pays for the look. Measured with 5,200 receivers waiting in one part and 20 in the other: 4.8 (copies) and 5.7 (players' programs) times the ordinary time a unit, where 10 is allowed; version 7 on the same copies 4.7.
- **A rule's turn that does not fit is read and put back**, at most once a pass for each rule: 262,144 characters at worst, bounded by the number of rules, which votes make.
- **The recorded heads** did not move, version 8's own either: no block of theirs fills the fuel, and then the order in which groups are served changes nothing.
- **The tests of the flood feed the busy programs from others of the same owners.** Fed by themselves, an order whose program's message was applied in the same block waits for its budget, such orders pile up, and in the end they fill a block's orders and delay the lands' turns: the other hole (`blockchain/CONTRACT.md`, Open, "Delivery 6"), which would hide what is tested.
  That hole is held by a test of its own, the last of `lands-inbox.test.js`: 192 programs of one owner told by orders to write to themselves put a kill of block 4 in block 7, with three blocks full of orders and none of a land in them, while no land's message waits. Its cure was out of this row, so `chain-fights` stays at `passes: false`.
- **What stays open** is in `BACKLOG.md`, "From the builder of chain-mail-share".
- **For the scenarios of `scripts/verify`**: `parts-programs.js` runs in a browser too (`Traffic`, `trafficSeeds`, `LEAST`). A chain of version 8 made before this delivery cannot be read.

## Blockchain: orders in turns when a block cannot hold them (delivery chain-order-turns, 2026-12-23)

Row 9d4 of `blockchain/CONTRACT.md`: the author's choice of orders on chain version 8. `src/node.js` "THE TURNS" is the rule; the figures of the fights are in `blockchain/game/MEASURE.md`.

- **A first attempt, and a second one in turns.** An order does not say how much fuel it may use, so an author learns that a block is full only by running the orders. Turns always would need one attempt, and move the order of orders in blocks that hold them all, with version 8's recorded heads (`lands-head`, `lands-war-head`, `inbox-head`); turns only after a full block
  still let the first one shut the lands out. So: first in, first out; when an order finds no room, the state is rolled back and the block made again in turns. `#take` is one attempt: it changes the open state alone and gives back what the node is to remember (served, held, crowded), which `#author` keeps only once the block is stored. Before, a storage that failed
  left these changed. The draw is signed once, before both.
- **When there is no first attempt**: for eight blocks after any block that could not hold all that waited (`TURNS.blocks`), whatever waits; and after a block that held an order back for want of a group's budget, as since version 6. With turns only while the last block left orders out, an owner that sends a full block every other time has every other block built twice, and
  one whose orders use less when another comes first could have every one. With eight blocks it is one in nine, whoever tries (`order-turns.test.js`: a full block sent every 1, 2 and 8 blocks is built twice once in 27 blocks, every 9 three times). It is decided from the queue and the last blocks, never by a clock. The cost: in those eight blocks the order is by turns even
  when all fits, which changes no participant's own order and leaves nobody out. When the turns are the queue as it came, as with one order a key, the first attempt stands.
- **The time of a block built twice**, alone, in Node, a full block of 16,000,000, medians: plain loops 107 ms once, 214 twice; the dearest case of the price test (a key of 60,000 characters looked for again and again) 465 and 901 ms; with messages applied besides, less. Held to the second a block has (`limits.js` `day`: "a block a second"; `chain.js` `blockFuel` counts 0.3 to 0.6 s
  of ordinary work for 20,000,000). The dearest stays under it here with little to spare; a block of work near the price factor passes it built once, on every version. So what was bounded is how often, not the time of one. Not taken: giving the first attempt up at half or a quarter of the fuel when more might wait. By count of fuel it saves a third or a half of what the second attempt adds, since the
  block's start runs twice too, and it puts in turns blocks that hold all.
- **An order too dear for what is left ends the block**, in turns as in the queue. A smaller order after it could enter, but finding it costs a run for each one that does not fit, thrown away, and an owner can make those many. What a block of calls loses is less than one call. The dear order cannot wait for ever: ahead of it in the next block are only first orders that arrived
  before it, and each block takes some. Were smaller ones let in, it would wait no longer either; it is the author's work that decides.
- **By arrival, not by who was served longest ago.** The turns of budgets put first who was served longest ago, so a key never served came before a land's, and one new key an order would hold a land back for ever. By arrival, whatever is sent after an order never passes it.
- **One order of turns for both cases** (`#inTurns`): rounds by arrival; after a block that held an order back, those of the first round that spend from one part of one group's budget (its owners', or the strangers' quarter) exchange their places among themselves, who was served longest ago first. On versions 6 and 7 the whole round is one such part, as it was, order for order. On version 8
  a stranger held back moves nobody outside its part. Version 8's recorded heads hold with it: no block of theirs is full, and the only ones that hold an order back, while the World of the lands is made, have orders of one signer. By arrival alone a mate's backlog would come before the others' first orders to their group.
- **What the tests say again**: the test of the seeded queues writes the rule a second time, from the fuel each order used once it was taken, and compares every block, order by order. Broken on purpose, four ways (no second attempt, one part for all, no eight blocks, no rollback between the attempts), each is caught.
- **`lands-inbox.test.js`**: its last test is now the opposite of what it held, and the programs of the test of the two parts write to themselves. The control on version 7: with 192 such programs three blocks hold 15,928,440 fuel of orders and more, and none of a land.
- **`npm run test:chain` in two parts**: all files but those whose name ends in `price` or `memory` and `agent.test.js` (two of its tests assert that a program was killed within seconds), then these, one file at a time (`--test-concurrency=1`). Two patterns that `node --test` reads, no script: a new file is picked up by itself, and one that measures by a name that ends so. When the
  first part fails the second does not run. 116 s before; 221 s after (96 and 125; `price.test.js` alone is 54). `scripts/agent-times.mjs` knows the command by its name and did not change.
- **Many keys** stay open (`blockchain/CONTRACT.md`, Open, "Delivery 6"), measured again.
- **For the scenarios of `scripts/verify`**: `node.stats.twice` counts the blocks a node built twice. The comments of `chain-inbox-probe.mjs` and `chain-fights-probe.mjs` that call the orders of one owner "another hole" speak of what this row closed.

## Blockchain: gathering on another's ground (`blockchain/game/wild.era`, `land.era`, `world.era`, `lands.js`, `situations.mjs`, `blockchain/test/lands-grounds*`; delivery `chain-grounds`, 2026-12-23)

Row 9e of `blockchain/CONTRACT.md`. How it works is in `blockchain/game/README.md`, "The ground of nobody, and another's"; the figures in `MEASURE.md`.

- **What was compared before the two heads were recorded again.** The text of row 9d (commit a888182) and today's, in the box, every key of every land after every block: the recorded scenarios `gather` and `war`, and besides 24 lands of 3 and of 12 at work, `guard-raid`, `raid-work`, `ruin`, `hunger` and `ballista`. The same in all, but for two things new in the keys:
  `by` in a node and an empty `dug` in a unit. Fuel of all turns: +1.76, +1.45, +0.25, +0.42, +0.97, +1.04, +1.09, +1.64 and +1.04 %; of the messages of `war` +2.1 %. A siege of a land of 12 by four differs from its second block: there every turn ends for want of fuel, and which block a message is sent in moves with it. The heads were recorded three times in this delivery: twice by its builder, and once after the fixes below, when `gather` and `war` were compared with the text of row 9d again (the first two figures), and all ten with the text before the fixes: the same keys at every block.
- **Room.** Out of `land.era` into readings of `chain.world`: which need a unit looks after (`care`), what becomes of messages (`heard`), what is said now (`letters`), a path's points (`walked`), the pace after a missed turn (`paced`), the like nodes of other keepers (`like`). A call costs some 1,400 to 2,100, most of it the values written in and out, so what every tick or every
  search needs stayed: a path on the land's own ground no longer than a unit keeps is used as it is. With all of it in a call the worst turn of 10 settlers was 196,635 and passed the 200,000 that `chain-lands` allows.
- **`taken` apart from `nodes`.** A message must fit in 24,000, and writing the nodes of a land (61 at most) does not: it writes only the rows it changed, and the land's next turn puts them in.
- **Twelve records of what was dug, eight of the rest**, may wait for a taker: twelve settlers may ask at once; more would not fit in a message at the most nodes.
- **An ask is given up only when it is older than the keeper grants** (20 blocks), so nothing is granted for an ask its land has forgotten.
- **Two letters a turn, blows and raids first; lands that ask go in turns.** At first two a block of those with a unit in that land's frame, by their place among them: as lands came and went the place and the round changed, and a land could miss its turn for 20 blocks and lose the work (2 of 120 beginnings of a World of 24). Now a round is of 1, 2, 4 or 12 blocks and each divides the next, so the turn in the longest is a turn in all (`mayAsk`): 13 blocks from ask to answer at most in the same 120. An old ask is not let past its turn: allies could keep theirs until they are old and fill the five places in one block. Asks to `chain.wild` do not wait: it has 96 places.
- **Asks for nodes have messages of their own.** Sent with blows they found no fuel left and waited in `due`; at a keeper that takes no turn they piled up to 24, and from about 18 no message had room to work one off after reading them: nothing its nodes held could be had any more. Now eight wait at most, those past 20 blocks go when `due` is read, and a message that would bring more fails, which its sender sees and says again. 23,919 of 24,000 is the dearest found at 61 nodes.
- **An ask is for one node.** A unit between a vein and a tree went on digging at the tree under the vein's name, at a tree's pace. It now asks for what it dug at the first before it digs at the second.
- **Who is first at a node has it all, and the lower name is first in a tie** (README.md, "Rivals at one node"). Found by playing; not changed, since each way out is a decision: a drawn order of messages is a change of the chain, asks of a few items cost messages, a split by the keeper needs the claims of a block kept together. `Lands.setup` takes `owner` since: the box beside a chain must have its participants' names, or a tie ends otherwise in the two.
- **Found on the way, there before this row**: (1) a line of sight among 600 thick posts could use more than is counted for a unit's tick in a fight (41,148 of 41,720 with the old text, 45,214 in another state of the same fight): boxes out of reach are now passed over before they are turned, and the squares of a row looked up with less; 40,691 is the worst found since. (2) A turn that found no room for
  155,000 before its first search ended without a tick although 100,000 and more were unused. Until its first tick is done it now tries with what is left of the 244,000 every block leaves; a search cut short so is thrown away and made again, so no state depends on it. Tried and not kept: in every tick (the letter then found no room, and first blows came a block later), and up to all a turn may use (more turns ended out of fuel).
- **The test of a land whose inbox is open to all** (`lands-war.test.js`, "the worst that can be done to a land at once") asserted the owner's turn and a tick in every block, which the design does not promise there: messages burnt before they are heard are in no count of the land's, and one turn may end out of fuel before the next is careful. Whether that happens in 16 blocks hangs on the
  draw of the inbox's places, which any change of a text moves, and this row's moved it to one where it does. Over 24 draws (a comment added to `world.era`) the old assertions held in 12 with row 9d4's text (a888182) and in 12 with today's: it had passed by its draw. With the inbox lands really have, no turn was missed in any, and every block had a whole tick in 11 of 24 with a888182 and in 23 with today's.
  Changed with the maintainer's consent (2026-12-23): the lands' own inbox is asked what it was; the open one is played with four draws, and in none may two blocks in a row be without the owner's turn or without a tick (the tick: row 9e2 asks for one in three blocks, below), nor may the blows take less health than one settler has; that settlers die is asked of the draw of the texts as they are, as before (in one of the four the same blows wound four and kill none). It fails when a turn does not count what the block's messages used.
- **`Lands` and the benches take a third text, `wild`.** Without it they run as before, without `chain.wild`; the World's setup makes and seals it with `chain.world`.

## Blockchain: rivals at one node (`blockchain/game/land.era`, `world.era`, `wild.era`, `blockchain/test/lands-rivals*.js`, `lands-grounds-rivals.test.js`; delivery `chain-rivals`, 2026-12-23)

Row 9e2 of `blockchain/CONTRACT.md`. How it works is in `blockchain/game/README.md`, "Rivals at one node"; the table beside the game in `MEASURE.md`.

- **Claims instead of asks every few items.** The contract proposed that a unit beside a rival asks as it goes. A land already reads the others' last block, so it is enough that each says what its units dug and do not hold yet: all reckon the same rest, and a load is still one ask. Asks of a few items would have taken the places a land has for messages (five a block).
- **Claims have a key of their own, `digs`.** In `out`, which every land reads of every other each turn, they made all turns dearer; `out` only names the plots whose nodes are dug, and `digs` is read of the lands that name one of interest.
- **An ask waits one block when the unit dug in the turn that ends** and a rival is there: until then two may have dug the same item, and an asked claim is no longer cut.
- **What is cut** comes off claims not asked for, the last turn's first, an item each in an order drawn from the height, the node's number and the unit's place (plot and index). Every land reckons the same cut, so nobody has to tell.
- **An asked claim ends by the keeper's `owed`** (a grant later than the ask), not by its land's word: else an item would be counted twice, or not at all, in the block between the two. Claims of a land silent for more than 20 blocks count no more, as its asks are too old by then.
- **`beside`, for two that begin and end within one block.** They never saw each other's claims. What was dug in the turn that ends is asked for at once only when no settler of another land, sent to that node, was within three units of it in the last block; else it is a claim first, and the draw settles it. The keeper's own units go by the same view. Three units: a settler walks 35,000 in ten ticks and reaches 16,000, but a dig takes 7 ticks at least, so from beyond 30,000 nobody digs within the block. An order given is read too (`given`), for it runs a block later.
- **What it replaced**: the keeper parted again what it had granted in the same block (`parted`). With 2 or 3 units a side it ended in an error (a row already emptied) and the second land lost all, and it never reached the keeper's own units, which had 8 of 8 of a tree against 12 visitors. The tests had only one unit a side, or one against three: `lands-rivals-many.test.js` has 2 to 12.
- **`beside` is dear** (23 other lands' `out`), so it is called once a turn for all nodes just dug, with a limit after which every node counts as shared: a claim too many costs one block, an ask too many a wrong share. The keeper calls it for one node a turn; for its others a foe within three units is enough.
- **The bound**: one item from the game's share for one unit a land or one against three; for many a side a match goes by the draw, and over 28 matches at each kind of keeper a land has 45 to 55 %; a bush over 900 blocks within a tenth; the names turned round change nothing.
- **From node to node a keeper still leads**, more so with full trees and many units (figures in `MEASURE.md`): the maintainer accepted it on 2026-12-23 until the game moves (row 12), and a test holds it from growing worse. Letting the visitor walk on while its ask is out was tried: with 12 a side its part fell from 25 to 16 %.
- **What a land with an inbox open to all is asked** (`lands-war.test.js`; no land has one): never two of its participant's turns lost in a row, and a whole tick in every three blocks. Row 9e's test asked for a tick in every two, after 24 draws that had none without; the design never promised it, for a careful turn may stop in the middle of a tick. Over 120 draws of each text two blocks in a row had no tick in 3 with row 9e's and in 4 with today's, never three, and no two turns were lost in a row. Changed with the maintainer's consent (2026-12-23).
- **Room in a message.** With the claims an ask at 61 nodes and eight waiting used 24,092 of 24,000: `grant` no longer hands the nodes back, only what changed.
- **Room in `land.era`**: 63,032 characters, 2,504 left. The reckoning is in `chain.world` (`shares`); comments and helpers of `land.era` were made shorter, no behaviour with them.
- **The keeper's own units** take what they dug at their next turn, without a message. One that dies before it leaves those items in the node: none is lost, though the game would put them in its heap.
- **Heaps and stocks stay by name** (`BACKLOG.md`): of several kinds, they do not fit the same way in a message's fuel.
- **Found on the way**: a second unit of a land at another's empty bush went idle instead of waiting for it (row 9e's text). It waits now.
- **What was compared before the two heads were recorded again**, once: row 9e's text (commit f483cd1) and today's, every key of every land after every block: `gather`, `war`, crowds of 3 and of 12, `guard-raid`, `raid-work`, `ruin`, `hunger`, `ballista` and a siege: the same in all; the turns' fuel +0.19 to +0.64 %. The programs changed after that (`beside`), so both heads were recorded once more, after the last change: the two recorded inputs, every key of every land after every block, the same as with f483cd1's text but for `spent` and `digs`, the fuel +0.37 and +0.32 %; and `chain-grounds` compares what the lands hold at the end of both.
- **Seed 15 for 13 in `chain-grounds` `goods`**: with today's text the dice of seed 13 bring rivals together at 33 nodes, under the 50 the check asks; seeds 13 to 18 give 33 to 111 (mean 65, 72 with the text before). The check is as it was.
- **Expected values that changed, with their cause**: situation `last` (two lands at the last five of a vein) ends 4 and 1, as the game does, and not 5 and 0; "two equal lands at a full node" 5 and 5, not 10 and 0. The test of 24 asks in one block at one vein now has a vein of 48 items: at a smaller one the claims tell most lands that nothing is left, and they do not ask.
- **`measure-lands.mjs`** has two cases more: 24 lands of 3 and of 12 abroad with two lands at a node.

## Blockchain: needs computed when read (`blockchain/game/land.era`, `world.era`, `lands.js`, `blockchain/test/lands-needs.test.js`, `lands-quiet.test.js`, `lands-track.test.js`; delivery `chain-needs`, 2026-12-24)

Row 10 of `blockchain/CONTRACT.md`. How it works is in `blockchain/game/README.md`, "Needs and timers", "A quiet turn" and "The track"; the figures in `MEASURE.md`.

- **The jump is in the lands' text and in `chain.world`'s**, the same function `glide` twice: a call between programs for each need would cost more than it saves. The test runs both.
- **`due` is kept in the state**, one number a unit. Finding it at each turn needs the needs at that tick, a jump for each. It may be early (that tick looks and finds nothing), never late: the test compares with a text that looks at every tick.
- **What became a tick and what stays a counter**: ticks for `ready`, `again`, `trap`, `hold`, `wait`, `care.time` and `care.doing`; `care.time` is moved on by one for each tick of a fight, since the game does not count those. `stuck`, `leg`, `work`, `care.blocked` and `care.bite` move only while something happens.
- **A quiet turn is decided by the turn before it** (`turn.rest`), so it reads three keys. It also looks for others, in the blocks in which any turn does. It is tried only with 60,000 fuel or more: the look alone may cost 17,000, and a turn that then is not quiet still needs its first tick. The bound was first 9,000, which a look could pass.
- **Whoever puts something into a land's keys without a message or an order** (a test, a later rule) must empty `turn.rest`, or a quiet turn does not see it.
- **The track has a key of its own**, against the contract's "in its record": in `seen` it costs the same to write, and every land that looks pays for it. A turn without fuel for it writes the key without `by`. Deaths by a blow are in `dead`, written by the message.
- **Found while testing**: `foresee` looked up a power of two below the table for needs near zero (a turn ended in an error; `lands-siege.test.js` found it); fixed.
- **Tests read needs through one helper** (`readUnit` of `lands.js`, `settled` of `lands-programs.js`). Changed in existing tests, no assertion weakened: the place in the text at which three of them put a fault (`lands-chain`, `lands-fights`, `lands-war`), and `lands-grounds-budget.test.js` gives `beside` its nodes as a record, as the text now asks for them. `lands-chain.test.js` also compares the view with the helper.
- **What was compared before the two heads were recorded again**, once: the text of 650a458 and today's, every key of every land after every block, needs and timers read at that tick: 32 cases (crowds of 3 and 12 idle, at work and hungry, a siege, wars, `guard-raid`, `raid-work`, `ruin`, `hunger`, `ballista`, turns an enemy asked for): the same in all. Of the two recorded inputs every key at the end (1,839 and 1,946) and every check (89 and 106).
- **Found by the review, and the heads recorded once more**: a unit at rest was passed over although a heap of another land lay in sight, so a full settler that delivered in the middle of a turn asked for that heap a block late. Now it is passed over only when no heap of any land is in sight (`tick`); `lands-quiet.test.js` compares with a text in which every unit acts at every tick. Before the heads were recorded, `chain-lands` compared the two recorded scenarios with 650a458's after every block: the same; and random fights and work of two lands were the same for 150 to 200 blocks, but for a turn that stopped short.
- **No vote takes the lands of row 9e2 to this text**: their `units` have no `at`, `due` or `low` and hold counts where ticks are read, so every turn would end in an error ("no field 'due'"). No World holds lands yet. One that did would first need its `units` written anew: `at` the land's tick, `due` 0, `low` counted, counts turned into ticks.
- **Where fuel decides the states differ**: a siege of six lands of six stops at other ticks (10 where it did 9), and among 24 lands of 12 abroad an ask goes out a block earlier, because the turn now has the 80,000 that `beside` asks for. 24 lands of 3 abroad, alone or two at a node, are the same for 45 blocks.
- **Dearer than before**: the worst turn of `hunger` by 1.0 %, a land's first turn by 1 to 2 %, and lands of one tick a turn by up to 11 % in the worst (`crater`); no World here has the last.
- **`scripts/verify/lib/chain-grounds-probe.mjs`, part `alone`** compares keys with the text of f483cd1: it now reads the units of both through `readUnit` and leaves out `track` and `turn.rest`.
- **Room**: `land.era` 63,008 characters, 2,528 left; `world.era` 61,148.

## Blockchain: building as programs (`blockchain/game/build.era`, `land.era`, `world.era`, `lands.js`, `lands-numbers.js`, `blockchain/test/lands-build*.js`; delivery `chain-building`, 2026-12-24)

Row 11a of `blockchain/CONTRACT.md`. How it works is in `blockchain/game/README.md`, "Building"; the figures in `MEASURE.md`.

- **`chain.build` decides, the land writes.** The land hands over only the keys this block changed (`turn.wrote` and `spent.keys` say which), not the whole land: that would cost its size at every order. The answer has `writes` for whole keys and `sets` for single values of `rest` and of parts' health, so that a blow of the same block on a neighbour in the key is not written over.
- **One entry, `build`, for all eight orders**, and one view, `plan`, that is the order's own text with `L.dry`. A plan counts the fuel an order would have (4,000 less, what the land uses to ask) and goes on to the end of a fall where an order leaves it to the next blocks.
- **Support is a forest and not a count**, because two parts of one height hold each other. `rest` keeps one holder a part with a way down to the ground. A part that loses it is in doubt until another that is not in doubt is found; passes go on while one finds something. `tops` gives the candidates by height and bounds.
- **2,000 looks a fall.** 700 gave the same results in 1,400 random orders and 4,800 blows; 2,000 leaves room and bounds the slowest fall found at 23 blocks with turns and, before the fixes below, 296 by messages (6,000: 49 and 702; now 268). Past it what is still in doubt falls: ending late would let who builds such a thing keep its land unsettled.
- **What falls is settled before a turn's ticks**, with 90,000 fuel at most and one unit's tick left beside it. In messages it keeps 4,400 for what the land writes. Messages alone leave `tops` and `solid` untidied; the next turn does that (`turn.fall`), since only orders read them.
- **Orders have 118,000 fuel a block, 240,000 in peace**, so that a turn hardly ever lacks its first tick (12 of 8,199 in random fights, never two in a row). "In peace" asks for a turn in this block or the last and a land that is not careful: found with an owner that built to the limit in every block, whose turns then did no tick.
- **A part's place is reused only when all 600 were given**, its id never: a blow names both, so one on its way finds nothing.
- **Numbers**: `made.n` for units and nodes (the draw needs units below 1,048,576), `made.i` for parts and stations. Ids carry the plot (`p7.35`).
- **A sapling's cells are blocked when it has grown**, by the turn or message that comes first after its tick; `turn.grow` keeps a quiet turn from missing it. Who stands there then walks out, as in the game.
- **The wanderer** counts from the tick the last settler died, or from the first turn that found none; `turn.lone` keeps it through quiet turns.
- **`world.era` and `land.era` were tightened to make room** (blank space, joined lines, comments that repeated the README): no change of behaviour, compared key by key below.
- **The land's working record has 62 fields**: a 64th makes the box copy it (4,000 fuel in a land's first turn). `asked` and `truce` therefore live in its part `b`.
- **A line of fire** (`solidAt`, a fault of row 9c): the limit was 40 looks at walls, after which the line was closed. Found with lines over made-up villages: 96 of 1,080 were closed or cut in open air. Now a cell that is free in the walk grid is passed when the point is within the grid's margin (0.3) of its middle, and the bound is fuel; past it walls not looked at are none, so that no heap of small parts makes a shield. `loadCost` went from 32,000 to 34,000: a land shot at whose bolts now arrive hears more in answer (48,646 measured of 47,330 counted).
- **A crate that is taken away** takes its room at once and leaves the goods, as a crate destroyed does.
- **A sleeper whose bed is taken away** gets up where it lay down from, as in the game; the land left it at the bed before. If something was built there meanwhile, beside it.
- **The setup brings `form`, `rest` and `tops`** (`situations.mjs` `setupOf` with `build: true`, `lands.js` `buildCalls`); what `setupOf` gives without it is unchanged, so row 9's recorded digests stand.
- **The three minor problems of chain-needs** are mended as `BACKLOG.md` asked: `chain.world:needs` and `LandsReader.needs` leave out the dead, reckon each unit from the tick it has done, and the test of the cost puts its units a block before it asks. The view reads the rates from a small key of `chain.world` (`rates`) instead of all numbers: 38,300 fuel at the most, where it was 96,000 asleep.
- **Tests changed because the text did**, none weakened: the place of a fault in `lands-goods.test.js`; the four programs' texts in the helpers; `lands-siege.test.js` counts 34,000 for reading and has one case more, 600 poles in two bundles beside every line. That case alone asks for one tick in five blocks where the others ask for three.
- **What was compared before the two heads were recorded again**, once: the text of d054976 and today's, every key of every land after every block in both recorded scenarios (340,849 keys), and in 24 lands of 3 and 12 abroad, two lands at a node, and 12 idle settlers for 185 blocks (612,581 more): none differs but the added fields. The heads were written twice on that day: the view of needs was made cheaper after the first time. Four other sieges at the limit of fuel stop at other ticks, and with 600 walls more bolts arrive.
- **`chain-lands`, `chain-grounds`, `chain-inbox` and `chain-fights` of the verification suite** load the programs' texts by name and compare with older ones: they need `build.era` among them (`scripts/verify/lib/chain-*-input.mjs`, `chain-lands-old.mjs`).
- **Mended after the verification of the delivery**, each with a test that fails without it (`lands-build-orders.test.js`):
  - **Ground that was never cleared**: `sweep` painted whole rows of up to twelve parts and stopped for good when one row cost more than any piece has. Now what is surely paid for goes whole, and the rest one part at a time, some cells of a row at a time (`batch`, `row`).
  - **A fall on a silent land stopped for good** when no message came any more. Anybody may now ask for a piece (`collapse`). Letting the land's neighbours do it in their turns would have made them pay for it unasked.
  - **A blow and an order of one block**: `hits` did not note `seen` among the keys it changed, so an order after it read the units of the block before: a dead unit came back and its goods were there twice.
  - **The plan promised a refund the storage had no room for**: it now goes through the same `give`.
  - **An order in a fight passed its 118,000**, by up to 9,900 when it removed 60 parts (the text before too): it counts more for what the land writes, begins no fall it cannot pay the first piece of, and refuses parts too far apart. `settle`, what an order may spend on what fell before it, went from 45,000 to 60,000: over eight villages under fire 5 parts were placed about as often as with the text before (29 of 43 tries, 35 of 51 before; 29 of 51 at 45,000).
- **The scenario's figures for a silent owner** are now those of a real attacker (174 and 72 blocks). The old ones, 111 and 60, counted a message in every block, which no attacker sends. The order to prop up comes one block after the blow, not two: two blocks after it the tower's fall is decided, and the order is rightly taken.
- **`lands-inbox.test.js`, the 22 allies**, held by luck: who finds the last place of a full inbox is drawn from the block's digest, which a mere comment in `land.era` moves, and in about one World in ten the attacker's messages all found one. It now plays four Worlds: in each the kill comes and never sooner, and in one at least it is delayed.
- **What was compared before the two heads were recorded once more**: the text before these fixes and today's, every key of every program: the 2,066 at the end of the scenario of work, and in that of war after every block (66,488). Only `spent` differs, which counts fuel and names the keys a block changed.

## Blockchain: the market as programs (`blockchain/game/market.era`, `plans.era`, `works.era`, `build.era`, `land.era`, `world.era`, `lands.js`, `blockchain/test/lands-{cut,crowd,pile,plans,market}*`; delivery `chain-market`, 2026-12-25)

Row 11b of `blockchain/CONTRACT.md`. How it works is in `blockchain/game/README.md`, "The market", "Blueprints" and "Building"; the figures in `MEASURE.md`.

- **Building in two rules**, cut by what calls what: parts and falls, and everything else. The helpers both need stand in both, the same text, which a test compares: a third rule for them would cost a call at every look. The land picks the rule by the order's type; `chain.build:plan` hands the other types on.
- **Requests are numbered, not dated.** `owed/<plot>` works by height because one record a block is enough there. A land may offer, accept and cancel in one block, and each needs its own answer, so `deal.asks` has numbers that only rise. An offer's name is its request's number, so no counter is needed at the keeper and no name comes twice.
- **The message is empty on purpose.** What it would carry could differ from the key; the keeper reads only the key, so a message said again, late or out of order cannot do anything twice.
- **Room is taken off `stock.room`** and not reckoned at each use: `land.era`, `world.era` and both rules of building reckon free storage as room less goods, and none of them had to change. What goes back brings its room in the same record.
- **The tick of the last blow is `hit` in `spent`**, not a key of its own. A key `raided` was built first: it cost a write at each blow and stood beside the old text as a new key in the scenario that compares them. `spent` is written in those blocks anyway. A raid that finds goods only at the market counts too, whoever takes the keeper's record in, a turn or an order; the order did not at first.
- **`trade`, `build`, `craft` and `equip` ask who calls before they read the order**: a stranger's wrong input got the reason of the input instead of "only the owner".
- **An order to build names the cause when fuel was short** by what it had: with the whole 240,000 so much stands there; with less, whatever took it.
- **`placing` begins with 40 parts an order and takes 5 fewer until it fits.** It plays an order and then the land's turn in every block: with a turn every other block the land counted as one that had missed blocks and had less fuel.
- **The keeper reckons before it begins** (after the verifiers, 2026-12-25). One gate of 16,500 fuel stood before each request, and the dearest accept after a small decline ran out at 24,100: the run was undone, and so was every later one, so that land could trade no more. The cost depends on lists that grow (records taken but still listed, lines said, offers open), so now those have bounds (three records struck out a run, lines of 80 characters) and `ending` reckons from their lengths what is still to be written. The bounds were fitted on 8,400 random runs with full lists, raids among them; none failed, the dearest at 23,795. The price: a second accept of one block waits for the next message.
- **A blueprint's number was looked up as `abs(n)`** and kept as it came, so -1 was sold and could never be taken, and nothing bought after it either. Now a number that is not its own absolute value is in no collection, and `take` passes over a title without a text.
- **What was compared with the text of 4843430**: the scenario of work, 829 calls and 66,518 keys, and that of war, 980 calls and 81,638 keys, every key of every program after every call. No ending differs. Only `spent` differs, which counts fuel and has the new `hit`; added is one key, `chain.world/trade`, the market's numbers. Then the two heads were recorded again. After the change of the keeper both scenarios were run on the chain with the text of 4843430, with the text before that change and with today's: at the end all 2,067 and 2,178 keys of the programs are as before the change, and beside 4843430 only `spent` and `chain.world/trade` differ. So the heads were recorded once more. `numbers.json` did not move.
- **Tests of before that changed, and why**: the programs' texts are loaded by name where a list of four stood; `lands-inbox.test.js` knows the entry `trade` and that `send(` stands in two places; the fault `lands-goods.test.js` puts in names today's line; `lands-build.js` can move a stockpile; `lands-grounds-goods.test.js` counts the keeper's goods too and has a run in which all trade. No tolerance changed.
- **Three faults of row 11a, found by random play after the gate had passed** (2026-12-25), all in the text of 4843430 too:
  - *Goods lost.* `settle` gave what was granted to a unit by its id, and looked at nothing else; a blow that waited in `due` had killed the unit a moment before in the same run, so its load went with it (ten crystals, seen once in some hundreds of random worlds). Now what comes for the dead lies as a heap where it fell.
  - *A message out of fuel, and a land that nobody could hit.* A message that worked a blow and then let a piece of the fall go could need 29,500 of its 24,000. A run that ends so is undone whole, so the blow was lost, the state was as before, and every later message failed the same way, until the land's own turn or a `collapse`. By chance 8 of 13,238 messages; with blows on low parts of houses and towers 17 %. The causes: the fuel given was an amount counted after the call, so neither reading the block's keys nor handing them over (up to 7,000) was in it; and the first step of a fall and the first part toppled of each hundred asked for no fuel at all. The tests of row 11a measured falls with empty messages only. Now `land.era` says at which mark of the fuel `chain.build` must stop (`stop`), each of those steps asks first, and a message works blows or lets a piece fall.
  - *A fall nobody asked for.* When the fall ended early in a message and a blow after it left something else hanging, the request [8] was dropped, and it hung until the next blow: 32 of 4,791 messages. Now the request stays while `fall` holds anything.
- **A fall put off goes to the front of `due`.** At its end it starved: with one blow a message, one always stood before it, and it got no further in 40 messages. In front it waits a few at most (four seen in 11,753).
- **The most a fall may use in a turn went from 90,000 to 115,000**, because reading and handing over the keys is now inside it: with 97,000 a besieged owner's orders found something still falling more often. Chosen on eight sieges with other targets each, since one alone says little: 107 of 248 orders found the land busy with the text before, 106 with 97,000, 92 with 110,000, 90 with 115,000, 81 with 120,000; ten ticks in every turn with all of them.
- **What was compared before the two heads were recorded once more**: the text before these three corrections and today's, both recorded scenarios, every key of every program in the box after each of the 830 and 981 calls. No ending differs and no key but `spent`, which counts fuel (+0.01 % in the war).
- **`lands-cut.test.js` lets falls end before it compares** with the text of 4843430, and gives a blow a block of its own, before the turns, as the chain does: the pieces a fall is done in are others now. Until the next full turn it leaves out which keys a struck land's turn wrote. Every answer and every other key is still compared. The limits of blocks in the tests of falls are the new, lower ones; `settling` in `lands-build.js` waits for `due` too, since a blow may now wait one message longer.
- **The silent owner's fall** takes 124 blocks (174 in row 11a) and the tower 54 (72).
- **Scenario `chain-lands`, part `attack`**: its box was not at the chain's height, so one land did a tick in the box that did not fit on the chain. The probe now calls `begunAt` and `block()`.

## Blockchain: a fair part for the visitor and the raider (`blockchain/game/land.era`, `world.era`, `market.era`, `blockchain/test/lands-rivals*`, `lands-market-attacks.test.js`; delivery `chain-fair`, 2026-12-25)

Row 11c of `blockchain/CONTRACT.md`. How it works is in `blockchain/game/README.md`, "The work", "Rivals at one node" and "Raids"; the figures in `MEASURE.md`.

- **The visitor's lead lost had two causes**, and mending one alone was not enough: its units stood at the emptied tree for two or three blocks until the keeper had answered, and its turns ran out of fuel and did two to seven of ten ticks, since each unit asked the same question about the same tree and looked for the same free place.
- **Claims are a list** (`u.dug`: [plot, node, how many, block of the ask or 0]), one a node, at most one not asked for. A record of `owed` for a dig names its node (a sixth field), so an answer ends that ask alone; before, any answer to the unit ended whatever it had out.
- **`chain.world:like` is gone.** It read the keepers' nodes for each unit. Now `wildOf` says once a node and turn which keepers may have nodes there, and the land reads their nodes through what it already holds (`alike`). It passes over empty nodes of others, or one piece of a turn could pass its bound (64,998 of 60,760; now 54,652).
- **A unit waits when the turn is dear** (`gather`, 250,000 fuel and 20,000 more for each unit that left before it). Walking on made 51 turns of 1,080 stop short with 12 abroad, and 107 with rivals, some with no tick done. Tried: 155,000, 200,000 and 250,000 with steps of 0 to 30,000.
- **New per-turn state stands in `w.b`**, not in `w`: a field more in a record makes every access to it dearer, 1.5 to 2 % of a turn at home.
- **`grant` reads the numbers of nodes or of goods, not both**: all asks of one call are of a kind. With the longer records of `owed` the dearest message would have used 24,098.
- **Raids are chosen once for a victim, not once for each raider**, from the union of what came back, what waits and what is open. An offer's kinds stand as bits in `open`, reckoned by the land that orders it, so the keeper passes over an offer without reading it. Built first and dropped: opening the seller's requests before the raid, which let its dear ones use up the raiders' fuel.
- **Worth by worth, and the end of a raid reckoned** (`seize`; found by the verifiers). The first text looked for the highest worth and then took all other offers by age, so one piece of gold on offer let older planks hide coal. It also reckoned a fixed 2,500 for all that follows the last offer: at twenty offers of every good, or with dear requests of the seller waiting, a run could use up to 26,200 and its message was lost, again and again. Now `kind` (`TRADE`, 30 fuel) counts each kind of goods still to go through, `line` is 36 since an offer's line has the bits, what raiders cut from requests counts as records do, a second raid of a message begins only with fuel for all it may cost, and the hand-out is one pass over the goods, not one for each unit. Checked with 39,600 random runs given 40,000 and reckoning with 24,000: the dearest used 23,082. For the two heads recorded again after this the comparison below was repeated: nothing differs from the first text but the numbers in `chain.world/trade`, and from cb770fe what is said below.
- **What raiders took of a request not yet taken stands in `at/<P>.cut`** until the keeper takes it. This holds for the goods an accept pays with as well: a seller could otherwise have paid its gold to an ally's offer in the block of the raid.
- **What was compared with the text of cb770fe before the two heads were recorded again**: both recorded scenarios in the box, the endings, answers and every key of every program after each call. Work: 776 calls, nothing differs but `spent`. War: 814 calls, no ending or answer differs; besides `spent`, `due` and `seen` of one land differ after 4 calls. In block 14 a message to land 3 brings two raids and a blow; `grant` uses less fuel now, so the blow is worked in the message (10,851 fuel) where it waited in `due` for the land's turn of that block (10,230). After that turn the keys are the same again, as they are at the end. The shape of claims does not show: nobody digs at another's node in either.
- **Tests that changed, and why.** `Claims` in `lands-rivals.js` follows every ask by unit and node, where `lands-grounds-goods.test.js` knew one a unit. `lands-grounds.test.js`: loads that come one to three ticks' walk sooner than the game's are listed by unit (the ways are shorter over the same cells; the waits hid it: with the text of cb770fe too u578 begins to dig 2 ticks before the game's, u524 1 and u660 3, and at ten ticks a block all loads now come nearer to the game's time, 320 for 340 where the game has 307), and a unit struck at ten ticks now brings its load home, as in the game. `lands-cut.test.js` asks for 500 characters left in `land.era`, not 1,000, as this row allows. The limits of the grove are the new shares.
- **A turn that a stranger begins and the land goes on with** (`lands-rivals-claims.test.js`): the first form of the test counted calls that did nothing. Now only turns that both parts worked in count, and what the first part dug beside a rival must still be a claim, not asked for and said to be new, when the block ends. Two planted faults are seen: settling twice in a block, and forgetting what is new.
- **The run in which all trade has two seeds more** (25 and 26 beside 21 to 24). It asks for more than 12 offers taken by raiders, and the four alone gave 6: lands walk otherwise now, so other raiders arrive. With the old text of the market the count is the same 6. A seed was exchanged first, and fell short again after the next edit; more runs, not another seed, are the answer.
- **The land besieged by 23 others** (`lands-war.test.js`, with the inbox lands have) was asked for a whole tick in every block of one draw of the inbox's places. The design never promised that: a turn does what fits and the next goes on. This row's text moved the draw to one with such a block. Over 200 draws of each text (a comment more in `world.era`, the first twelve blocks) 11 blocks had no whole tick with today's text
  and 8 with cb770fe's, never two in a row, and the lands did 9,384 and 9,426 ticks. Now four draws are played: the participant's turn in every block and nothing burnt, as before; never two blocks in a row without a tick, and at most two such blocks in the four together. Three planted faults seen (no tick tried with what is left of the 244,000; a turn held to 215,000; one that does not count what the block's messages used).
  Changed with the maintainer's consent (2026-12-25).
- **The scenario `chain-grounds` compares lands alone abroad with an older text**, key by key, and they must differ now that units walk on: from a land's first ask on it compares its settlers' loads instead (77 now and 72 before; none is another or comes later, and all 72 come sooner). At home every key is still the same.

## Blockchain: a land is claimed (`blockchain/game/claims.era`, `notices.js`, `world.era`, `wild.era`, `lands.js`, `blockchain/src/{declare,messages,rules,node,machine,box,chain}.js`, `blockchain/test/{inbox-draw,lands-claims*,lands-names,lands-notices}*`; delivery `chain-claims`, 2026-12-26)

Row 12a of `blockchain/CONTRACT.md`. How it works is in `blockchain/game/README.md`, "A land is claimed", "Names" and "Notices"; the figures in `MEASURE.md`.

- **The lot is a field of a message, not a function of the language.** An inbox says `draw: true`; the lot is a hash of the block's `draw`, the receiver, the sender and the message's number (`lotOf`). So nothing of it is in the state while the message waits, and the order's signer cannot know it. Its 64 characters are charged as those of a sender's name. A block asks for its draw only when such a message is applied, so every other block, and every head recorded before, is as it was. It stands on chain version 8, which nobody runs yet, and is refused on 7.
- **A message to itself.** `chain.claims` hears itself alone (`from: ['{self}']`), one message at a time. The order writes `wait` first, so a second claim is refused by a reason and not by a full queue. A claim whose message was refused or lost gives way after 20 blocks, or is said again by anybody: nothing was applied, so no lot was seen.
- **The lot settles the name**, not the order: a name free when ordered may be taken by a change of names in between.
- **Who keeps the nodes near a claimed plot until its land begins: `chain.wild`**, also when that turn never comes. Every program reads the others as the last block left them, so a land that copied the nodes in its first turn would have had a second keeper in that block: `chain.wild` may grant of them in the same one. Hence two turns: `begin`, and from the next block on `chain.wild` refuses for five blocks, in one of which the land takes over. Tried on paper and left: a message from the land to `chain.wild`, which can be lost, and then a node has two keepers or none. After a window without a turn as many blocks again must pass before a new call: else a claimant could shut the nodes near it for ever without beginning.
- **An ask refused by `chain.wild` for this is as one lost**: its land says it again for 20 blocks, and by then finds the new keeper.
- **What comes over**: `taken` is put into `nodes`; blocks at which a node grows again become ticks of the land; `owed/` is copied as it stands. The first text turned the growing nodes' blocks twice (`by` one later): `beginning` now leaves a node that has one. Found by random play.
- **Numbers of a claimed land**: `n<plot>.<k>` and `u<plot>.<k>`, k above the highest its part of the wild has had. The nodes handed over keep their names.
- **Places of nodes on every 1/10,000 of a unit**, not on every 1/1,000: on the coarser lattice exact ties between two nodes came up beside orders drawn at random, and the game and the land chose differently.
- **90 tries for all nodes, not 160.** With 160 the dearest lot (21 nodes placed at once, all other tries failing at the last of them; the code reviewer found it) uses 72,000 fuel, and 79,900 in a full World whose names are all taken, more than the message's 60,000: it would have been lost and drawn again. No chance reaches it, but the contract asks for the bound. 110 are still too many in a full World; with 90 it is 55,800. A million lots drawn at random needed 59 tries at the most, so no land has fewer nodes for it. `lands-claims.test.js` plays the dearest lot with places from a list.
- **The nearest free cell for a settler is not looked for**: at the least distance from the stockpile no node can stand (`numbers.mjs` checks it of the numbers), so that place is taken when a node covers the drawn one.
- **What two programs share to lay a land stands in both, the same text** (`claims.era`, `world.era`), as building's halves do; `lands-cut.test.js` compares it.
- **`{self}/*` left the reach that reads**: what a program may write it may read, and each pattern costs at every key. That paid for the new pattern `chain.claims/*`. `chain.build`, `chain.works` and `chain.market` say `chain.*` for the same reason: a fall reads thousands of keys, and the dearest accept was 30 fuel over its bound. They read what anybody may read; what they write is as narrow as before.
- **The reserve of a fall's piece in a turn went from 3,600 to 4,000** (`build.era` `tend`). The bounds of blocks in `lands-build-orders.test.js` are the exact counts of an earlier text, and one unit more a key moved two of ten falls by a block, in both directions. Tried in one run on ten falls: 3,000, 3,200, 3,400, 3,500, 3,600, 3,700, 3,800, 3,900, 4,000 and 4,200, with this row's text and the last one's; with 4,000 the ten take 195 blocks, and 196 with the last text. No test changed for it.
- **Names of settlers are the reader's** (`unitName`, by the number in the game's list): a key for each would cost every turn that writes units.
- **Notices are told by a reader** (`notices.js`), from two readings `LandsReader.told`. Texts, pauses and lists are read out of the source of `sim/` by `numbers.mjs`, which fails when one is gone; a test holds that every key of the game's source is known.
- **The refund without room has a reading of its own** (`chain.build` `lost`). First the order's answer said it; `lands-cut.test.js` asks that every answer be the one of the text of 4843430, so the answer stayed.
- **What was compared with the text of bdf8649 before the two heads were recorded again**: both recorded scenarios on the chain, with an empty block put before the lands' setup of the old text, since the new one takes a block more; all 89 and 106 checks pass in both. Of every land only `spent` differs, which counts fuel. The beginnings of lands, `holders` and `of/` moved from `chain.world` to `chain.claims` with the same values (49 and 50 keys). New: `count`, `info/`, `names`, `low`, `sealed` of `chain.claims`, `claim`, `names` and `water/` of `chain.world`, and the registry's keys of the programs. Compared again after the last edit of a program, then recorded. Recorded once more when the tries of a lot went from 160 to 90: of both scenarios only `chain.world/claim` differs, by that number.
- **Random play before the report**: some 240 Worlds of other seeds than the tests' (0 to 12 lands at the start, messages refused, lost and late, crowds at the nodes of a plot handed over). It found the growing nodes above and lists of names shared by reference; none after these were mended, 96 of them with the final text.
- **Tests of before that changed, and why**: the programs' texts are loaded by name, so `claims` stands beside them (`lands-jobs.mjs`, `lands-defence`, `lands.test.js`, `lands-war.js`, `lands-programs.js`, `lands-record.mjs`); `chain.world/of/`, `/holders` and `/land/` are `chain.claims`' (`lands-build.js`, `lands-budget`, `lands-grounds`, `lands-rivals.js`); on chain version 7 `chain.claims` is seeded without the lot. No bound changed.

## Blockchain: a land given up (`blockchain/game/claims.era`, `land.era`, `world.era`, `wild.era`, `market.era`, `plans.era`, `lands.js`, `notices.js`, `blockchain/src/{registry,rules,chain}.js`, `blockchain/test/lands-absent*`; delivery `chain-absent`, 2026-12-26)

Row 12b of `blockchain/CONTRACT.md`. How it works is in `blockchain/game/README.md`, "A land is given up"; the figures in `MEASURE.md`.

- **`every` of a seed is no part of the program's id**, as of a rule voted; it stands in the genesis, so a genesis without it, and every vector and head without it, is as it was.
- **No answers, only keys.** A keeper that answered by message could have its answer lost; `chain.claims` reads `back/`, `shut/`, `turn` and the land's and collection's keys instead. It says a message again two blocks after the last: one is applied a block after it was sent, and seen the block after.
- **`of/<participant>` goes at the decision**, not at the end as the entry first said: `chain.market`, `chain.plans` and the land itself ask it who has a land. `gone/<participant>` refuses a new claim till the end.
- **When to look is reckoned from the block's number** (`height() % looks`), not kept. First the next look was a key (`due`), written at each look: the scenarios `chain-lands`, `chain-grounds` and `chain-fights` hold that nobody writes `chain.claims` while nobody claims, and they were right to. `more` is there only when a look had no fuel for all lands.
- **A station that was broken does not hold a land.** `land.stations` counts what was built; the list of stations and the parts' health say what stands. Where a part was last seen standing is kept (`stands/<plot>`) so that 600 parts are not read at every look; nothing falls while nobody is there to be raided but by raiders, and then it looks again.
- **`spare()`, 70,000 less than `fuel()`**: a lot drawn in the same block has the program's fuel first, up to 60,000, and `fuel()` in the rule's run does not say so.
- **The closing plots take turns to go first**, by the block's number, so the four messages a block reach all.
- **`chain.wild` marks its nodes done apart from its loads** (the third value of `back/<plot>`). Without it a run whose fuel ended after the nodes did them again for ever; found by a land with the most nodes, each changed by a message.
- **An order to raid keeps the block of the claim it was given under** (`at`), and only for a plot claimed since the World began, so that orders in Worlds of a setup are as they were. Without it raiders under way fell on the next holder.
- **A beginning costs less**: it reads of its neighbours' maps only the rows and columns beside its ground, and copies only what is above the taker's `got`. With palisades along all borders 131,722 (201,465 before), with twelve loads owed to all as well 226,504 (275,881).
- **The inboxes**: `chain.wild` 100 waiting messages (96), `chain.market` 52 (48), so that four of `chain.claims` have a place beside the most that 24 lands send; `chain.plans` has an inbox now, of `chain.claims` alone.
- **The ground of every plot is set up**, which makes a setup two blocks longer.
- **What was compared with the text of 31ee358 before the two heads were recorded again**: both recorded scenarios on the chain, key by key at the end; all checks pass in both. Units, stocks, stations, parts and walk grids of every land are the same. The heights are two more (39 for 37, 38 for 36), and with them every key that holds a block (`pace`, `spent`, `track`, `turn`, `got`, `owed`, `mail`, the `by` of nodes) and the name of one heap ("u877+35", now "u877+37").
  In the scenario of war `spent` of three lands counts one fuel more. New: `chain.claims` `from/`, `looks`, `open`; `chain.world` `grid/` and `water/` of all plots; `claim.away`; the registry's list of rules that run at every block; and the keys of the programs themselves. Compared again after the last edit of a program, then recorded.
- **Random play before the report**: some 900 Worlds of other seeds than the tests' (6 to 24 lands, messages refused, lost and late, blocks in which the rule has no room), 250 of them with the final programs; no fault in any. Eleven faults planted in the programs are found by it (`lands-absent-faults.test.js`), the seed of each chosen because that World shows it; an edit that moves the play may need another seed, never fewer faults (the last fault, with the waiting settler of below: 62 for 14).
- **Tests of before that changed, and why**: `lands-notices.test.js` is cut in three files with the same assertions and a test for each situation; `lands-claims-chain.test.js` has its two Worlds in `lands-claims-bench.js`, which the chain test here uses too; `lands-claims.js` leaves out of what must be handed over the loads that the taker already has, as the beginning now does; `lands-war.js` and `lands-rivals.js` ask `keeping(plot)` where a plot's debts stand;
  `lands-claims-hand.test.js` plants two of its faults in the new text of the same lines; `lands-programs.js` declares `every` and the new inbox. In the scenario `chain-claims` the box is told in which block the chain sealed its World (`begunAt`).
- **A settler of others at a node of the wild that a closing land kept waits, it does not give up** (`land.era` `spot`, `gather`; found by the scenario `chain-absent`). For some three blocks no keeper has such a node, and `gather` took that for a node that is gone: the settler that dug, or was on its way, lost its order with goods left in the tree, which the game does not do. Now `spot` asks `chain.world:closing` of a node it does not find, once a unit and a turn (some 960 fuel; nothing where every node is found),
  and the unit keeps its path. `lands-absent.test.js` plays the same World twice, given up and not: the same wood comes home. The two heads were recorded again: both scenarios compared key by key with the text just before, nothing differs but the program's own keys. Two comments of `land.era` went for the room: `solidAt` leaves in `w.struck` the part it met; `decay` answers 2 for dead of its needs, 1 for one at zero.
- **A unit that attacked a wall or a station of a land given up stopped its own land's turns** (`land.era` `attack`; found by the launching session's own random play, of heavily built lands left alone in a war). For a target that is gone it asked whether the land still had things to do (`due`), under the key of a land that is not there: a read outside the reach, so the turn failed, at every block, until the attacker's land would have been given up too.
  Now it asks first whether the land is there. `absences` had only units attacked; with `siege` it has walls and stations too, and counts the goods of heaps whose time is over: six Worlds of eight fail on the text of before, none of 120 on today's (`lands-absent-siege.test.js` keeps two). Beside it 350 Worlds of rich lands of up to hundreds of parts, given up under fire: no fault but this one.
- **Who comes back long after is told too** (`world.era` `beginning`): it looks through `last/<plot>`, 25 reads for a participant without a land and for nobody else. With these two edits the heads were recorded once more: both scenarios compared key by key with the text just before, only the two programs' own keys differ; with 31ee358, only what the item above names.
- **One test asks something else, as the maintainer decided on 2026-12-26**: `lands-market-chain.test.js` asked that `chain.market`'s inbox name lands alone; decision 3 of the entry has `chain.claims` join them, so it asks for the two.

## Blockchain: the ground from the World's seed (`blockchain/game/{terrain,world,wild,claims}.era`, `world-genesis.js`, `lands.js`, `numbers.mjs`, `lands-numbers.js`, `blockchain/test/lands-terrain*`; delivery `chain-terrain`, 2026-12-26)

Row 12c1 of `blockchain/CONTRACT.md`. How a World begins is in `blockchain/game/README.md`, "A World makes itself"; the figures in `MEASURE.md`.

- **`chain.terrain` is a template with five places between signs of @** (`@seed@`, `@num@`, `@lands@`, `@wild@`, `@ticks@`), filled by `world-genesis.js` with values written as the language writes them, fields in order. A seed is 64 hexadecimal digits in small letters and nothing else: it goes into a source.
- **The numbers of the wild have an export of their own** (`WILD_NUMBERS`), so `LAND_NUMBERS`, and with it `setup`'s input and `chain.world`'s keys, stay as they were. `numbers.mjs` reads margins, spacing and tries out of `sim/world.js` by pattern and fails if the rectangles are written otherwise, or if two strips came so near that one could depend on another.
- **Each strip's generator begins with i^4 and a cubic of its number i**, whose coefficients are the seed's eight parts. The i^4 is there for a seed of zeros, which without it gave every strip one layout (found by the code review, corrected before the commit). A seed plus the strip's number was set aside: with this kind of generator strips would be fixed shifts of each other. With the cubic any four strips are as if drawn apart. The step after that is the one `claims.era` has.
- **A plot asks only the four strips beside it**, by ascending number, then the crater: the numbers of a keeper's nodes go in that order. A setup by orders also names circles of strips further out; they lie at least 1.2 beyond the frame, where no circle with a unit's girth (0.9) touches a cell.
- **Who sees what decides the order.** The chain runs the three in the order of their names, claims, wild, world, and each sees the others as the last block left them. So block 1 is `chain.world`'s alone; `chain.wild` begins in block 2, when the numbers are there; `chain.claims` seals itself in the block after both are sealed, and since rules run before orders a claim is taken in that same block.
- **What is made is read off the keys, not counted.** A plot of `chain.world` is done when it has a row of its walk grid (each strip has veins, which block the way), one of `chain.wild` when it has `nodes`. A run cut short writes nothing, so nothing half made is there, and no key says how far it got.
- **A run begins another plot while it has used at most 330,000**, which leaves 110,000 below the 440,000 it may use. The dearest plot found in 300 Worlds costs 80,673 with its reading; the dearest run in 3,000 Worlds 400,289. A plot's cost has no bound but the 80 tries a node: a try fails with a chance of at most 0.36, so the hundreds of failures more that a run would need to pass its fuel never come together.
- **`setup` asks whether there is a `chain.terrain`** (`attempt`, reason 211 when there is none), not whether something was made: so it is refused before the first run too, and if that had failed. `ground` and `seal` of all three need `chain.world/by`, which is "chain" in such a World, and nobody signs as that. `chain.wild` lost its own `by` with it.
- **`chain.claims` seals itself only where `chain.world/by` is "chain"**: in the tests' Worlds it runs at every block too, and there its maker still has lands to give.
- **`claim` and `plan` look first whether `chain.world` has its numbers.** Before that they ended in an error of the language in the first block, not in "The World is not open yet.".
- **`chain.wild` reads `chain.world/*` now**: one pattern more in its reach.
- **A turn of a participant without a land is no fault**, during the making as ever: it is answered in words and writes nothing. The test of strangers' orders says so.
- **What was compared with the text of 8a7b7a8 before the two heads were recorded again**: both recorded scenarios on the chain, key by key at the end, with today's `lands.js` for both; same heights (39 and 38), all 89 and 104 checks pass in both. `chain.wild/by` is gone; besides it only the registry's keys of the three changed programs differ. `chain.wild`'s declared reach also changed, which is in its registry key. Compared after the last edit of a program, then recorded.
- **Checked again by the launching session**, after that correction: the ground of 600 other Worlds and of eight degenerate seeds (zeros, ones, parts at the generator's moduli), worked out from the stored keys alone: counts, margins, distances, keepers, ponds, every cell of every walk grid; and 500 random plays of Worlds that made themselves: no fault.
- **Random play before the report**: 396 Worlds that made themselves, of other seeds than the tests' (0 to 24 lands claimed first, then claims, work, trade, building, raids, sieges, lands given up; messages refused, lost and late; blocks in which a rule has no room), every node and good counted at every block: no fault. `claiming` and `absences` take the World they play from `make`; the default is the one of before.
- **Six faults planted in the programs are found** by the comparison with the World by orders (`lands-terrain.test.js`): a node in two keepers, a circle left out of a grid, a pond missing, the crater's pond among the wild's, a plot skipped, the crater's nodes taken for the wild's.
- **Two probes of the verification suite leave `chain.wild/by` out** (`chain-grounds-probe.mjs`, `chain-lands-needs-probe.mjs`): they compare today's keys with those of texts that still had it, and six checks failed by that key alone. The other probes already did. No check or bound changed.

## Blockchain: who writes the blocks (`blockchain/src/{keepers,branches,past,shelf,keeper}.js`, `chain.js`, `node.js`, `state-store.js`, `limits.js`, `blockchain/game/world-genesis.js`, `blockchain/test/keepers*`; delivery `chain-keepers`, 2026-12-26)

Row 12c2 of `blockchain/CONTRACT.md`, which has the rules and what a liar can undo; the figures are in `blockchain/game/MEASURE.md`.

**Rules of the contract that were changed, and the case that showed each**

- **The writer whose term is over comes before the lands outside the lot, not last of all.** A player alone in a World of 24 lands would have stood still for 26 s (3, and 23 places) at the end of every minute (`keepers.test.js`, "alone among many lands").
- **The lot looks back 90 blocks, a term and a half, not 30.** A writer that leaves everybody's orders out of its 60 blocks would find nobody awake but itself and its successor, and write every second term (same test).
- **Marks a node heard count in the choice between branches, not only those in blocks, and whoever gives its blocks gives the marks it knows with them.** With marks from blocks alone, a writer that leaves the marks out of its own public blocks keeps the public branch weak while two friends mark a secret one: in the simulation with 5 honest lands and 2 or 3 that lie (a branch from the first blocks of a liar's term, shown after 58 and 62 s) the honest lands went to it and came back, 108 and 112 s undone; with friends in two terms one after another there would have been no bound. Now the same cases undo nothing, and the largest measured is 29 s, or 94 s when the public writer is also slow (a block in 2.75 s; 154 cases of the verifiers, 5 honest lands and 3 that lie, shown after 78 s). Two nodes that hold the same blocks and marks still choose the same; one that holds fewer marks gets the others' with their blocks.
- **A mark counts for a branch only if its milestone is after the fork.** Said now; the contract's "since" left it open. Marks of an earlier milestone are of a block both hold, and anybody can copy them.
- **"Never two" is never two after one block.** After a move a node may have to write again a height it wrote on the branch it left, or the World could wait for ever for it; it does so only 10 s later than it otherwise would, if nobody else has, and once: the heights after it have their usual pace (87192, below). Not after going to the last copy: nobody goes back to what was left for that, and a land alone that had to go 120 blocks back wrote one block in 12 s until it had passed them (`keepers-gang.test.js`, one land and a gang of one).

**What the verifiers found, and the rules that changed for it** (tests: `keepers-apart.test.js`, `keepers-strangers.test.js`)

- **With every holder away nobody could write**, not even to claim a free plot. Now the founder may after the last land's place and 10 s, and anybody 10 s later. It lets a key without a land write the hours in which all sleep, which any land could do before, and a land costs nothing yet.
- **A stranger's answers could hold the only question of a node for hours**, a text every 4.5 s. Pages are now read as blocks that follow one another when they come; lands are asked first and a stranger's branch gives way to them at once; a land's after 10 s when another can be asked, twice as long each time, so a slow honest link gets its time in the end.
- **Two lands of six stopped the others with seconds written in headers of blocks they never gave.** Seconds count only from what is signed by a land, by more than half.
- **Orders ahead of their turn were kept by number, not by length**: 320 of a megabyte from signers that do not exist. Now signed well and counted in characters.

**One World, by its last copy (the third round, the maintainer, 2026-12-27)** (tests: `keepers-shelf`, `-holes`, `-parted`, `-meeting`, `-apart`, `-return`, `-gang`, `-cuts`)

Two sets of rules that chose between two Worlds which had parted for longer than a branch goes back were built and failed, each on the case it had not been tried on:

- **The first counted the lands of each side's own register.** Two and three lands apart for 25 minutes, two newcomers claim on the side of the two: each side found that it has more, and both stayed for good (4 runs of 4). And a land that merely came back wrote its old chain on after half a minute and undid 70 to 120 minutes of others.
- **The second counted the lands that held one when the two parted**, by a record of since when, asked the player in doubt, and held a World of strangers "on trust". The old lands leave, those who claimed since play on for an hour, and two of the old ones come back together: they were a side that lives, so the hour of the others went. Every mended case of that kind made another: who counts as there, since when, and for whom cannot be told from two chains, since a chain made afterwards says what it likes.

So two Worlds must not come to be. The relay keeps the last copy; whoever does not reach it stops; whoever comes back goes on from it. What went away with it: the record `~keep/lands`, the states one node gave another, their offers and questions, "where a land stands", trust, the question to the player.

**The model first.** The rules as first written were run in a small model (lands, turns, marks, a shelf, no blocks) before anything was built. Each hole below is a case of `keepers-holes.test.js` on the real driver; dropping any one correction brought one back:

- *No quorum of marks.* "More than half of those whose marks count" stopped the World for ever on ordinary closings: one plays, one closed at 50 s, one looked in for half a minute; the closed ones count for 90 blocks, no copy is whole, and at 120 above the last one nobody may write any more, so the 90 blocks never pass. None is asked for beside the writer's signature (below): what more marks are for is only to contest.
- *120 above the last copy, and 120 s to contest it.* Points lie 60 apart, so with less than 120 one late copy would stop the World, and a side that lost one point could never contest. With 240 above, a side came back with four minutes of its own. The two together bound what an honest player loses at 240 blocks: a side was at most 120 above the copy both hold when the other's was taken, and writes a block a second for the 120 s after. (First the 120 below were counted in blocks; see the review below.)
- *90 s before a living node goes to a last copy it does not hold.* A side needs its next point (60 s), the gathering of marks and the way to the shelf to contest; less, and lands swapped chains over and over as the relay came back for one after the other (three lands, 200 s away). Above 90 s two chains would live for longer than two minutes.
- *Of as many marks, the last one stays*, not the higher one: else two equal sides undo each other for ever.
- *A copy that is there already only adds marks*: a true copy put again otherwise took the line back by a minute. *The line has a number*, so an old answer moves nobody. *A land marks the last point also when it only received the blocks*: a false copy contested with one mark too few stayed.
- *A copy that contests is of a chain that holds B*, no later than 120 s after the copy that followed B: an old gang cannot come back with yesterday's.

**What the building of it showed** (each found by the random lives or a test on the real driver, and said in the contract)

- A node on its way to a copy was kept there for up to a minute by whoever gave it pages from the genesis, or of a branch it could not run: the way by blocks may take 20 s (and 25 ms for each block, 1 s for each 65,536 characters) besides the running of blocks that lead there, and ends at once when none can.
- An answer of the shelf that comes late is heard all the same, and a copy that came late is used: with a slow shelf (6 s each way) nothing came in time.
- `mark` is given for the last milestone and the last point both; a putter that is not the first in line reads the line again before it sends a megabyte; marks for a copy the line has are given without its state.
- A player whose land was given up is told so also when it came back by blocks, not only by the copy.
- The two minutes to one chain begin again when the line turns while a node waits (rule "none between showed otherwise"): at most 183 s in all were seen.
- A trouble of the storage that was over was said once more when its ten minutes fell between the last failure and the minute of quiet (`keepers-trouble.test.js`).
- **After the shelf was away for everybody, a key without a land that puts a false copy in the first ten seconds has the World**: all are coming back, none lives, and who comes back never contests. The model does the same (outage for all of 200 s; a false copy 1, 5 or 9 s after its end is taken by all, 12 s after it by nobody). It is the contract's "while nobody who held a land at the last copy lives there". Not mended, since a third rule was not to be invented here: a node whose chain holds the copy before could treat a last copy marked by no land that held one at that copy as not there, at the price that a land that comes back could undo up to two minutes of a visitor alone. For the maintainer, with row 12c5 (`BACKLOG.md`).

**What the review of the third round found (2026-12-27)**: seven faults, each now a test that fails on the code before

- **Every entry of the line has the shelf's second, and a copy comes at the World's pace.** After a pause of ten minutes there were 600 seconds to spare, so a key without a land put two copies one on the other in one instant; the last then lay more than 120 blocks above the last true one, nothing could contest it, and every land lost its World (3 lands, 600 s away: all moved after 99 s, for good; with eight copies of 60 blocks after 8 s). A bound on copies per second would have hit the two sides of a cut; the pace follows from two rules that hold anyway: nobody writes more than 120 above a copy, nor faster than a block a second (`keepers-shelf.test.js`; `keepers-holes.test.js`, "stacked").
- **The time to contest runs by the shelf's clock, not by height.** With heights whoever puts copies faster closes the way back. 120 s keep the bound of 240 blocks. `KEEPERS.depth` stays for the choice between branches alone (`branches.js`).
- **The writer's signature is its mark.** Somebody without a land who wrote at night and never marked stopped the others at 120 blocks above the last copy: no point had a mark. The writer signed the block's hash, which covers the state, so it says no less than a mark. And the driver puts its highest point whether or not it knows a mark of it ("unmarked").
- **The first copy may be of block 60 or 120.** A founder whose shelf went away before block 60 and came back at block 120 held no way to begin: it put block 60 alone, and only once ("begun"). Beyond 120 a chain has no copy below it that others could hold, so a lost shelf stays a matter of row 12c5.
- **Who has a vote on the clock holds a land by the node's own chain.** The holders a last copy names were counted too, so five keys that named themselves in a false copy turned three honest lands' clocks by 1,000 s in the seconds it was the last: a block a minute, then all lands lost ("votes"). It is looked at when votes are counted as well, since a land may be given up between. A newcomer has no chain, so for it alone the copy's names count (`keepers-rules.test.js`).
- **Only answers to the node's own question are progress on the way to a copy.** A lying land that sent a block of its own branch every 2.5 s, unasked, raised the head each time and kept a returning land out for as long as it liked (900 s tried). As answers, just in time, it costs 13 s more, at once 15 s more ("fed").
- **A stopped driver stays stopped.** `stop()` while a job waited for the node, the storage or the shelf was undone by what the job did next ('listening' again, with timers dead after `start()`). Now a job knows in which life of the driver it began and ends at its next step; what is half written is made whole. `keepers-stop.test.js` stops it in twenty different things it waits for, and starts it again at once or later.
- **The tests' guard excused the first of these.** It called a life open as soon as a false copy lay on another false one. Now it is settled when the shelf takes a copy, by the lands that live then and hold the copy before; it turns open later only when all of them close, lose the shelf or sleep. A land moved by any other false copy, one that stays for more than two minutes, and more than 240 blocks lost there are faults (`keepers-rules.test.js`, the guard's own test). With the shelf's old rule put back, 27 of 400 lives with false copies fail; twelve of those seeds are in `keepers-random.test.js`. With the new rules in place the wider runs then brought up two faults of the driver, both older than this review:
  - *87192: a height written again waits 10 s, once.* Three lands had each played alone for a minute; then the only one who could contest a false copy was one of two that had written 20 heights more on a chain they left. Each of these was written again 10 s late, so the World made a block in ten seconds, the next point came after the 120 s, and the false copy stayed. Now whoever waited so once and wrote goes on at its usual pace: the wait is there for others to come first, and they did not.
  - *83121 and 83136: "with others" said to a land alone.* A head said four minutes ago, by somebody who had sent other things since, counted as one on this chain; so did the first head ever heard of somebody, one block higher and unknown. Now only a head said since the node came back counts, and an unknown one only of somebody who was on this chain before.
- Two cases stay, both false states that go when the relay runs the blocks (`CONTRACT.md`, what it does not close): a land on its way to a copy others put while it was cut off does not contest a false one put then; and one lying land in its own term, writing a block in 3 s, has its false copy stay (beside three to five honest ones, as many as were tried; first seen after a pause, with 2.75 s; the re-check showed that it needs none).
- **The re-check found what no random life does, for no liar in them writes slowly** (2026-12-27): *a mark was taken for its maker's word of the time.* A land that wrote its term at a block in 3 s, each of the second after its last, left the chain's seconds two minutes behind; the honest lands marked its milestone, and each took the lag for the others' word that its own clock was wrong: a block a minute for 28 minutes, also after the liar had gone, and a false copy of a key without a land stayed, for no point was reached in time. The second of a block is its writer's, so a mark now only says that two clocks agree (`keepers-holes.test.js`, "slowTerm", four and six lands; the code before fails it with three to seven honest lands).
- **The maintainer then decided that the relay runs the blocks before it takes a copy** (2026-12-27, for row 12c5), against a longer time to contest (above, `BACKLOG.md`): it closes every false state at every hour, and costs honest players nothing. On the machine of the figures 60 blocks of 24 lands are 2 to 4 s of work a minute.
- *130040*, the check's: it took heads that met by chance, on a chain without the last copy, for all being well again. It now asks for one chain that holds the last copy, within the same 180 s.

**Tests that went or changed, and by which rule**: `keepers.test.js`, the record of the lands (gone with it); `keepers-branches.test.js`, the choice of a state (now what the line says of two branches); `keepers-apart.test.js`, one who knows nobody and is asked (nobody is asked), and two who played alone (whoever comes goes on from the last copy, so there are never two sides); `keepers-parted.test.js`, both sides asked, "of as many the longer" (the copies decide); `keepers-gang.test.js`, a World made up by strangers and the way back (no node takes a state from another; now false copies on the shelf); `keepers-return.test.js`, newcomers with everybody away waited (now they take the copy; with nothing kept they wait); `keepers-strangers.test.js`, a stranger's endless state and the choice of a newcomer; `keepers-liars.test.js`, a false state offered; `keepers-secret.test.js`, a gang on its own branch undid up to 1,200 blocks (now no more than since the last copy but one); `keepers-cuts.test.js`, the side of the lowest key beyond 20 minutes (the side that reaches the shelf).
In `keepers-liars.test.js` (the poisoned branch, the block out of turn) the beginnings changed, not the rule: another record gives every block another hash and so another draw.

**What the review of the second round found besides the choice of two Worlds (2026-12-27)** (tests: `keepers-trouble.test.js`, `keepers-storage.test.js`, `keepers-branches.test.js`, `keepers-liars.test.js`)

- **A key without a land made a node check tens of thousands of signatures** before it found that a branch loses: every mark of every block was checked, 256 a block, whoever's it was. Now only what decides is looked at, that first, and the first false one ends it (`branches.js`, "WHICH SIGNATURES"): 120 blocks of 256 marks, 30,483 checks before and 1 now. The mark that decides nothing is left to the run, which refuses the mark of somebody who may not mark before any signature. Of marks sent beside the blocks one false one drops the rest: an honest sender gives only marks it checked itself.
- **A page closed while a copy was being taken opened as two chains in one**: "chain" named the new state, and of the block before it only one was in the storage, of the chain just left, so it was taken for the one before. Reading 3,600 blocks to be sure takes too long to open a page, so **the name of a block in the storage now holds the hash of the block before it**, and what belongs together is told by the names. A move writes the new branch's last block first: before that a page closed on the way, when the last kept state lay before the fork, could open on the first few blocks of the new branch.
- **No text of another computer is a trouble of the storage.** An order with a fraction or lists 20,000 deep threw where its canonical text was made, and every player was told that the storage failed. Handlers refuse what has no canonical text; beyond that an error of the storage is marked as one where it is thrown (`past.js` `watched`), anything else a message makes throw is counted (`stats.threw`) and every simulated test fails on it.
- **One rule for 'trouble'**: once when it begins, again after ten minutes, once when it is over, that is when everything refused was written since and nothing failed for a minute. By the last word of the storage alone a disk that takes small texts and not the state would have begun and ended every minute. The player's orders that were not kept are written again until they are.
- **`stop()` left `#ticking` set when a look at the clock was in the queue**, so a node started again never looked at its clock any more. Found on the way.
- **The test of the block out of turn passed with the check taken away**: the liar's block was refused for its state. It is now good in all but its turn, and the reason is asserted.

**Decisions**

- **Both ways of going back**, by measure: 24 lands change 30,000 to 137,000 characters a block of a state of 1.1 million. The last 64 blocks are undone from journals; further back the whole state kept at every 60th block is opened (41 ms) and at most 59 own blocks run again. 1,200 journals would be up to 150 MB; 21 states hold only what differs, for strings that did not change are the same ones.
- **A branch runs on a state and registry of its own**, in steps, while the node goes on. It is taken by one change of what the node points at, and it is judged again first, since the node's own chain grew meanwhile. The block that failed is remembered by its hash (the last 1,024), so the same branch ends before it the next time, and the good part of it counts for what it is.
- **The storage**: every name holds the block's hash and that of the block before, so two branches never write over each other and the names alone say what is one chain; `chain` is written last and names what counts. A failure at any write leaves what it named before. Deletions are best effort, and opening cleans what is left. The test makes every write and every deletion of a block, a kept state, a move and a copy taken fail once.
- **The facts a branch is judged by are kept for 1,261 blocks**, not 1,201: a state from which the oldest branch is run may lie 60 below it (found by the test that goes back 1,200).
- **The state cannot hold the hash of its own block**, so a milestone enters the chain's record in the block after it.
- **A silence is seen by the reader's own clock**: since it took the last block, or, for one who was not watching, by the block's second and 5 s of grace. A block that comes too early waits and is not refused, for nothing in it is wrong.
- **Keys that hold no land are one sender together** for all budgets, with 32 names remembered. The price is that they can crowd each other out (`BACKLOG.md`).
- **The player's own orders are kept in the storage** (`own/<number>`, the last 512) until long after a block holds them. They are sent again after a page closed, after a move and after a copy was taken. An order is told lost when this computer cannot send it again: one before it is missing, or its number went to another order. A signed copy that another computer kept may still enter once the numbers before it are used, and nothing can call it back: then the player is told that it is in after all (seed 41005 of the slow lives; before, nothing was said and an order given again ran twice unseen).
- **What a fast or slow clock hears**: a land's mark can say that the two clocks agree, not only its blocks. A land with a right clock that heard only two wrong ones was told its own was wrong; now one land that agrees is enough.
- **A question names the node's own hashes**: its last ones, every milestone as far as it goes back, then points farther and farther apart down to the genesis. With distances that only double, a cut of 19 minutes looked more than 1,200 blocks deep; and somebody who began at a copy found no common block with one that had just as few.
- **Signatures in the simulated tests are hashes of the key and the text** (`quickCrypto`): what is tested is the chain, thousands of blocks at a time. Real ones are in one test of `keepers.test.js` and in the measurement.

**Random runs** (`node blockchain/test/keepers-random.mjs`; 3 to 7 lands, some with liars). Under the first two rounds 910 different lives of 8 minutes found four faults of the driver that had nothing to do with two Worlds; the seeds are kept in `keepers-random.test.js`:
- 17 (and 1): an order given just before the page closed was lost without a word: orders are kept in the storage now.
- 11: an order was told lost after a state was taken, and entered with the blocks that followed: such orders wait again instead.
- 1069: a clock set back by a minute made the last block seem taken in the future, so the node neither took the others' blocks nor wrote: a clock that goes back counts as coming back.
- 1345 (and 188): after such a step the order given before it was not sent again for as long, and the later ones were refused as a gap: they are sent at once.
Beside them `keepers-noise.test.js` found that a node which began with a slow clock signed an order with the number of its claim and took it for held: `node.heldAs` says which order a block gave the number to.
Under the last copy the model came first (more than 10,000 lives of the variant the contract has now: none stopped, none ended on two chains, 230 blocks lost at most). On the real driver, while it was built, some 1,700 lives of three kinds; the seeds that showed a fault are kept in `keepers-random.test.js` and `keepers-coming.test.js`. Two were the checks': 5655, a false copy at the moment everybody was mended, and 7367, a land that itself stood on a false copy counted among those that contest it; both checks now ask what the contract says ("while a land lives that held one at the copy before").
After the last change of the program, seeds not used before: 1,040 lives of 8 minutes (91000 to 92039, 401 with liars, 398 false copies), 600 with false copies all along (`--lies`, 90000 to 90599, 834 of them), 300 with players who come (`--more --pace 6`, 92100 to 92399), 40 slow ones of 8 minutes and 40 of 30 (`--pace 15`, 92500 to 92539 and 92600 to 92639): none failed. The worst: 106 s on two chains since the line last turned (157 s in all), 199 blocks lost (91149), 120 above the last copy read, 43 s still. 67 ended early, 58 of them with `--lies`: a false copy came when no land lived that held one at the copy before, or all who did left before it was gone, which the contract leaves open.
The checks ask at every second what the contract asks, in its numbers. Of the wider allowances of the old checks (400 s to one chain, a move that excuses anything, four changes of World, "with others" not looked at during a cut or beside a liar, 35 s and 64 s for a secret branch) none is left.

**The grids and what the suite runs of them.** Of the parted groups 106 combinations, and 64 cuts, were run once in full and hold; the suite runs 44 and 44 of them, and the largest cases of the 496 of a secret branch, so that all `keepers*` files side by side take about two minutes on 24 threads. Their pools use four threads each: with eight, files of one thread ran into their bounds.


## Blockchain: the relay runs the blocks (`blockchain/relay/`, `blockchain/src/{shelf,keeper,limits,chain,node}.js`, `blockchain/test/{shelf,keepers}*`, `cloud/{worker.js,dev.mjs}`; delivery `chain-shelf`, 2026-12-28)

Row 12c5a of `blockchain/CONTRACT.md`, which has the rules, what was changed in them and the bounds; how to run it: `blockchain/README.md`, "The World's relay"; figures in `blockchain/game/MEASURE.md`.

- **Three parts**: the desk (who and when), the back (what is kept, one write that says it), the check (one put). The desk is beside the players' connections and the other two in an object of their own; on Node and in simulated time all three are in one place, the same code.
- **One write names everything**: `shelf` holds the line, its number, the marks and which states are kept; a state is written before it and what it no longer names is deleted after it. Killed before and after each of the 16 writes of a life, it opens as the one before or the one after.
- **A number for a line that is lost** is the clock's second since 1970, not the World's: above any number a line can have reached, for it grows by one a copy.
- **The time others lost is what orders the lands**, not a count of faults: a land that lies once with a long check and one that lies often with short ones are treated by what they cost. The first version gave a liar its 20 s at each lie; the second gave them back to whoever put a true copy, so a liar put one between two lies. Now only the time of a cut check is given back, when that very copy is taken; faults stay for the hour.
- **Keys without a land take turns by connection, in the order they came.** They first had eight places by lot, one place to gather bounded for each piece alone, and one rest for all: a key that sent a piece every 9 s kept out a visitor's true copy, the only one of a World whose lands were all away. A key is free and a connection is bounded (96 on Cloudflare), so there is a place for each. The price: a flood is no longer slowed as a whole while no land puts anything.
- **A gathering is left for another who puts the same copy**, not only for want of room: whoever put the true hash first and sent slowly held everybody's.
- **A group's bytes are bounded by its characters** (`wire.js` `packedMost`), and its pieces go straight into its row: one group of 28 MB was held twice, and handed over whole.
- **The storage names its World**: the README's command, started for a World founded anew on the old folder, gave the old World's copy as its own, and new blocks were built on it.
- **A mark of the writer counted twice before the run** (once as the writer, once by its mark): a copy with one mark beside one with one passed the first look, was gathered and run, and was then refused, each time it was put. Found because the lives on this shelf took 1.7 times as long as on the other; `early` counts each land once.
- **`with: 'others'` was said of somebody heard before a cut** (`keeper.js` `#heard`): that a sender's last head was a block of this chain counted however long ago it was said. It counts for 4 s now. In the driver since row 12c2; other dice showed it (seed 83121). The check that found it looked where a land stood once a second and missed one that passed many blocks in one (83102); it now also takes the head it had whenever it said something.
- **The shelf's second has the last word on the clock**, over what the lands say. It lies between the asking and the answer, so a slow answer calls no clock wrong.
- **A refused copy** is put again after 5 s, 10, 20 and 40; new marks make it anew after 5. An answer that was lost is no refusal.
- **The pieces are 49,152 bytes in base64**, not binary frames: the relay beside it speaks text, and a message of the shelf is told from a player's by its first small letter.
- **Signatures and hashes of the simulated lives are those of `quickCrypto`**; real ones are in `shelf-socket.test.js` and `test/real/chain-shelf.test.js`.
- **Which lives run on which shelf**: all on the relay's, a fixed sample on the one that counts (its list: `blockchain/README.md`). `keepers-sim.js` by itself has the shelf that counts, for it also runs in a browser; `shelf-sim.js` puts the relay's in its place.
- **The longest `keepers*` tests are two tests each now**, with every case: side by side they passed their 110 s, for the relay's shelf runs each block once more. All together: 145 s on 24 threads, the longest test 86 s. The false copies of the lives are made from the copy they stand on and not from block 1.
- **Lives run once more than the suite does**, on both shelves: 1,000 with players who come (seeds 1 to 1000), 600 with false copies all along, of which the relay's shelf took none; after the last change of the program, on the relay's, 350 with players who come (3000 to 3349), 300 ordinary ones (20000 to 20299) and 400 with false copies (83000 to 83399): none failed. Seed 3029 had two chains for 121 s before the last changes and holds since; the suite runs it on both shelves (`BACKLOG.md`).
- **`cloud/worker.js` has one line more**, `c.send = send`: an entry that extends `WorldRelay` answers through the same bounds as the relay. `cloud/dev.mjs` can start another configuration; without that option nothing is different.

## Blockchain: several people in one World (`blockchain/tab/`, `blockchain/relay/`, `blockchain/src/keeper.js`, `client/{tab-host,relay-link,main,hud,site,transport}.js`, `blockchain/test/{shared,shelf,keepers}*`, `test/real/chain-world.test.js`; delivery `chain-world`, 2026-12-29)

Row 12c5b of `blockchain/CONTRACT.md`; how to try it: `blockchain/README.md`, "Several people in one World"; figures in `blockchain/game/MEASURE.md`.

**The relay and the driver**
- **A land that was at fault takes turns with the keys that hold none** (`relay/desk.js` `#of`): not behind all of them, or a flood of keys would shut out a land for one mistake. A land without fault comes before both. A key may cut the gathering of such a land after the time a gathering has.
- **A put is judged twice**: once as if every mark that can count were good, which costs nothing, and again with those that are. Marks that can count: of the lands in the line, the writer and the founder. Whoever claimed since gives its mark once the copy is in the line.
- **After an error the back is read again** before anybody is told anything, for a write that failed may be there all the same.
- **The lock is a file linked into place with its number in it**, so nobody reads one that is empty; one whose process is gone is moved away under another name and looked at there, so two that start together cannot both take it.
- **Each key without a land has a part of what all share** (`src/keeper.js` `EACH`): who has used up its part gets nothing of the last three quarters. It is no price: thousands of keys, each used once, pass it. The numbers stand in the driver and not in `limits.js`, for no rule depends on them.
- **Who has nothing takes the last copy at once**, and only where the shelf ran its blocks. On the shelf that counts marks a copy may be one land's alone, and two of 230 lives (3029, 3037) had two chains for 121 s when a newcomer took it unasked. A first copy taken is no move from one chain to another in the driver's count.
- **Player messages at the Node relay have the limits of the one on Cloudflare** (`relay/limits.js` reads `cloud/relay-config.js`), so what is tried here is as slow as there. It keeps idle connections 65 s: a browser once met a closed one while loading a module.
- **A shelf says of which World it is** (`genesis` in the line, `relay/client.js` `apart`): neither a block nor a state names its genesis, so a page of another World with the same programs took the copy as its own and played on it alone. Such a shelf's answers now fail before the driver sees them, and the page says that the two do not belong together.
- **A node keeps the states of its last three points in the storage, not one** (`src/past.js`): opened again at block 180 with the state of 180 alone, it knew that the others' chain, which parted at 138, was the better one and could not run it; it played on beside them until `LIVE.stay`. 120 blocks back are enough: its chain stands on a copy no farther back, and what parted before that copy the line settles.

**The World among several**
- **The founder writes sixty blocks at once**: the World's seconds are counted from two minutes before its founding, so the first copy is there in a moment and the founder has nothing more to do.
- **One storage a World whatever the key** (`shared/<genesis>/node`): another key in the same browser goes on with the same blocks; what is one key's alone lies beside it.
- **A room for everybody, one for each land, and the open one** (`tab/players.js`). What is for one goes to its room, so blocks asked for by one reach one. Whoever comes says `here`, signed by the land's key, in the open room; one land answers with the list of all, by a lot of the question, and the others keep silent when they hear it.
- **Lands say every 20 s whom they hear** (`seen`), and who is missing says `here` again. Without it 18 of 60 random lives had pages that never heard each other after one lost word. Orders of a key without a land wait up to 48, for a claim that was dropped was never sent again.
- **A key without a land gathers what it answers in the open room for 2.5 s** and has its next word at a random moment: 22 who came together spent all their words on answering one another, and then claimed in the same second, once every 31 s. A longer wait between two claims was tried and brought nothing.
- **Which page has the land** is the higher `since`, the second it was taken by its own clock, raised above the other's where that is needed: so the later one wins whatever the clocks say. A page outbids another only once: a later statement of that one means that its player asked for the land. Pages of one key accept each other in the land's own room, for the open one may refuse the one word that matters.
- **The page that lost the land watches** (`keeper.start(true)`, phase 'watching'): it takes blocks and writes, marks, puts and orders nothing. It says nothing to the other lands; what it lacks it asks of the page that has the land, in the room of their key. The two drivers know each other by their transport keys, since a driver takes nothing from its own land's key. Both ways, so what only the first page had written before it was replaced stays in the World. Only that page can be asked for blocks (`link.asks`): the other lands are heard and do not hear it, and questions to them were lost one after another while it stood still (16 of 100 lives behind one address; the page that has the land may itself be late there, see `BACKLOG.md`).
- **When the driver lives the page is shown**, whatever its clock says: `#look` compares the chain's second with this computer's to show the World a little earlier, and with 8 s between two clocks that never came true.
- **Two pages of one key have replay windows of their own** (`client/relay-link.js` `windowPerTransport`): numbers come from the clock, and those of the computer that is behind looked like repeats.
- **The relay says who is there, and the driver waits for them** (`relay/desk.js` `#others`, `src/keeper.js` `#unmet`): 3 of 80 lives with three players and a newcomer behind one address had him alone on a chain of his own, for the open room gives an address few words. Only lands of the last copy are counted, each on a connection that proved
  its key, so nobody without a land makes anybody wait. The first version counted the founder's mark too, and the second player of every new World waited. A land counts as met when its head is a block of this chain, or its branch was looked at (then the usual rules decide), and none heard is more than three blocks ahead: heard alone was not
  enough, for a page that knew of the others and had no word left to ask for their blocks began to write 12 behind them.
- **The relay hands over the signed places, not only a number**: with the number alone a page behind a full address knew that it was not alone and still heard nobody for up to a minute. It cannot invent one, for each is signed by the land's key; it could keep one back, as it could any message.
- **A question for blocks waits until it can be said** (`tab/players.js` `asks`): questions queued for the open room went out long after the driver had given them up, and the answers, which cost their senders a word each, came as "not asked".
- **A question in the open room gets time to arrive** (`LINK.late`, the link's `late(to)`, `src/keeper.js` `#late`): the relay gives one address ten words at once and one in six seconds, and the link says a refused one again. The driver gave the question up after its few seconds and asked anew; in the test with the real Worker a newcomer spent all his words that way and had none left for his claim, 60 s and more. Why he waits is said to him all the same while the question is on its way. Not for the first question when there was a choice of whom to ask (`pull.choice`): the one asked may have closed its page that moment, and with the 25 s a newcomer waited 26 to 40 s beside three others instead of 10.
- **While a word of a page for the open room is still on its way, it says no other** (`waiting` of `client/relay-link.js` `sharedRooms`, `tab/players.js` `#waits`): the link says a word again that the relay refused for its pace, but the page did not know and repeated its claim every 12 s; the repetitions stood in the same queue and made it longer. Three of one house who came at once to a fourth had their lands after up to 104 s, with 141 refusals; now after 51 s at most, with 9. What is to be said meanwhile goes in one message. In the simulated place a refused word is lost unless `place.again` is set, which is the harder case.
- **Lands that know each other come back in silence** (`tab/players.js` `began`): when the relay began after the connection was lost, and at most 10 s ago, everybody lost theirs together, nobody can have played a land elsewhere and closed it again meanwhile, and nobody needs to ask who is there. Three lands of one house used up the address's words by it just before a newcomer came: his land took 11 s to more than 60 s, and 11 to 23 s since. Where each is on the chain, which the question had carried too, goes to the room of all, twice, 6 s apart; without that three lands stayed on chains of their own for 16 s. A land that comes later, or whose own connection alone was lost, asks as before: its key may have been played elsewhere. Without the 10 s an independent check found it 134 to 158 s outside the World in 55 lives of 55, some of its orders lost: the others heard only the other computer, long closed, and it read its own old name in their `seen`, which now names of a key only the page that is heard (`#seen`). One case is left in which it comes back in silence, its connection lost before the relay's: the lands see its old statement in the relay's `who` and tell it (`named`).
- **The relay names a statement by its signature, not by the transport key** (`relay/desk.js`, `who` in every line): a page that takes its land back has the same transport key and a new statement, and the others did not notice (random life 7001).
- **The commands that wait for the relay try every second for half a minute** (`relay/client.js` `slowest`; `found.mjs`, `fill.mjs`); a page goes on as before, up to 30 s between two tries.
- **The local Worker's port lies below those the system gives out by itself** (`cloud/dev.mjs` `freePort`), and it is looked at before wrangler starts: with ten at once, 2 of 30 found theirs taken by another, ended, and were taken for ready because the other answered. After it 40 of 40.
- **"With the World again" is said only when something was wrong for 5 s**, and "not the other players" only when the connection has been there for 5 s: both flashed at each start.
- **An answer longer than 65,536 characters was dropped** (`relay/wire.js` `fromBase64` was bounded by a message of the shelf): nodes on real links stayed behind while the simulated ones did not, for those had not packed. `shared-long.test.js` sends the longest there is, with both codecs.
- **Chat is no part of the World**: one line in 0.7 s of 200 characters, with control and invisible characters taken out, under the name the land has in the state. An AI never gets it.
- **The suite counts the threads of its heavy scenarios** (`scripts/verify/run.mjs` `THREADS`, `MOST_THREADS`): two full runs in a row failed `browser` and `helper` (pages not open within 8 s), which pass alone. Measured alone, the scenarios cost no more than at the last commit, but `relay` and `cloud` keep some 14 threads busy each, and since `chain-world` changed the order they ran beside `chain-tab` and `site`, or `browser` beside `helper`: some 45 threads' work on 24. Now no heavy one starts that would bring the sum over 32. No check changed.

- **The fill command opens a node's folder from its last point, and only reads it** (`relay/fill.mjs` `copyIn`): a node that has just gone over to another branch keeps its state of that moment, which is of no point, so a node opened from it had no copy to give although the folder held all that is needed (4 of 40 runs of `shelf-socket.test.js` on eight busy cores, once in the whole suite). Opening it used to delete from the folder what the chain did not name, also while its node was running.
- **The tests of the shared World are a stage of their own in `test:chain`**: beside the other files, which use threads too, the 14 random lives (44 s alone) and the 24 lands (21 s alone) passed their time bounds.

**The page**
- **A page opened after its browser was killed goes on by itself although localStorage lost the player's name** (`client/site.js` `keptName`): the name is read where the World is saved. In a loaded computer the kill came before the browser had written localStorage, and the join screen stood there with an empty name.
- **The count is of lands, and so say its words**: in the first try with real rules two people who only watched read the chat while the page told its writer that nobody had. It is hidden while the page hears nobody or the land is played elsewhere.
- **"Your land stands still while you are away"**: the first text of the join screen said that settlers work on and can be raided, as in today's game. On the chain they do not.
- **New ids for scenarios**: `chat-input`, `shared-others`, `shared-progress`, `shared-away`, `shared-elsewhere`, `shared-play-here`.
- **A build with `--test` has stamps of 8 bits and lands at every block, and refuses a World founded for players**, as the build without it refuses one founded for tests.

**The tests**
- **What the verifiers found** (2026-12-29) has its tests in `shared-join`, `shared-twice` and `shared-apart.test.js`, each seen to fail before. Three who leave and come back in turn, 150 lives with random waits: the longest time apart was 121 s before `past.js` kept more states and 29 s after.
- **Lives run once more than the suite does** (`shared-random.mjs`): seeds 120 to 189 after the last change of the rooms and 200 to 258 after the last of the driver, none failed; the suite runs 14 on threads. Of the driver after its last change, 380 lives with players who come (3110 to 3489), none failed.

## Blockchain: the page and the player's AI (`blockchain/game/{page,orders,tools,words,seat,differences,game-rules}.js`, `numbers.mjs`, `lands.js`, `blockchain/src/node.js`, `blockchain/test/lands-{page,beside}*`; delivery `chain-page`, 2026-12-27)

Row 12c3 of `blockchain/CONTRACT.md`; how a tab uses it: `blockchain/game/README.md`, "The page and the player's AI".

- **Three questions, three modules.** `page.js` says what the World is, `orders.js` what a call asks of the land, `seat.js` when to sign and whom to answer. `tools.js` and the commands are two dresses of the same actions (`ACTIONS`), so a rule is written once.
- **Read once while a key's text stays the same.** `Held` keeps each key's value by its text and `WorldView` each piece (a plot, its nodes, its units) by the values it came from. The same objects come again, so "did it change" is a comparison of references and a block costs what changed. `LandsReader` therefore no longer writes into what it read (`#nodes`).
- **The ten states come from the way the land wrote down** (`drawn`), and only a unit's place and angle move within the block; health, needs, state and loads are those of the block's end. Guessing them tick by tick would show what no block says.
- **Events come from the state, not from the orders**: who died (`dead`), who struck whom (`foe` of each unit), what was raided (`owed`), what fell (`spent.hit` and what is missing). So whoever only takes blocks sees the same as the one that made them. The orders' answers are used for one thing: not to take a part its owner removed in the block of a blow for a destroyed one.
- **A shot that hit in the block is drawn from its shooter to the one it hit**, for as many ticks as its weapon needs; a blow on another land is heard a block after it fell, so its shot is drawn from that block's begin. One that misses leaves nothing in the state and is not drawn.
- **`join` and `leave` from the turns**: a player is there while his land takes turns, gone after half of what brings the truce. The game's own moment, the page's connection, is nothing the chain knows.
- **What an order answered is told by the node as it runs it**, block by block, and for a branch when the node goes there, the last 128 blocks; not kept, so nobody can ask later. A `receiptOf` would have had to keep it; who signs listens.
- **Asked first in a box above the state** (`Asking`, `Above`): reads fall through to `get(key)`, writes stay in two layers. A copy of the state would be 1.1 MB a question; one box kept in step would run every block twice. The orders under way are played in it first, and those of the same block after one another.
- **The number of an order that only asks is 2^50**, not the largest integer: a program may add to it, and a value outside the range of Era ends a run with 213.
- **Large calls**: the whole is asked first, piece after piece as if a block lay between, with the land's own goods. A piece starts at 40 parts and shrinks by a quarter, or halves, when a fight leaves less fuel, and grows again. What was placed stays when a later piece is refused, and the error counts it.
- **The queue of a seat** follows the order given, but a call that had a block already lets those go first that had none, for two blocks: a wall of 200 parts does not hold a flight home. A land's orders after its turn use 118,000 fuel a block at most, what the dearest turn leaves; the first may use more, or one dear order would never go.
- **Twenty seconds count from the last block that held a piece of the call.** After them the answer says whether an order is out ("may still be applied") or never was ("will not be"). An order that a block takes later gives no second answer.
- **An order counts in what is asked first only while its call waits.** Counted for 120 blocks, a lost one refused what `get_land` showed as possible, with nodes and goods nobody could see. It is still remembered that long, so that what it took down, landing late, is not shown as destroyed.
- **After a branch or a copy what stands of a call is read from the state** (`stands` of each job): the job's own count includes blocks that were left. Parts are found by their looks, since on the new branch an id may be another part's. It only says what is there; it never turns into an answer that the order was done.
- **The market's lines name the offer, not the request**, but it answers a land's requests in their order, a line each: an order passes over as many lines as requests on the same offer went before it unanswered (`orders.js` `Trade`). Without that a refused accept took the answer of the one before it.
- **The words are one table** (`words.js`) from a program's text to the player's; what no line knows becomes a sentence that says what to do, never the text itself. Checks that the game makes before it looks at the World (types, sizes, names) are made here in the game's words, before an order exists.
- **Recruiting at the very edge**: with x or z at 24 `chain.works` ends with a fault, not a refusal; `orders.js` asks for 23.9999. The program is not changed (BACKLOG.md).
- **`game-rules.js` is generated with the texts of the tools**: `numbers.mjs` takes them from `sim/tools.js` and replaces the sentences that are not true on the chain; a sentence that is not found there any more stops it, so a change of the game's text cannot pass unseen. `numbers.json` did not change.
- **How the comparison is made** (`lands-beside.js`): the game behind its own `GameHost`, the chain in the box with a seat for each land, ids paired as they appear. A difference must be taken by a line of `differences.js` or it fails; the titles of the tests name the lines they show, and `lands-page-list.test.js` holds list, tests and `game/README.md` together. Worlds end early when a unit takes the other of two ways of one length, or is at its goal a tick sooner by rounding (2 of 200; at most 10 may), as in every row since 9c.
- **What random play found after the tests had passed**: the 213 above; a call made while the page had missed a block (the state was ahead of the page: a seat now looks at the state it asks); an offer accepted in the block of its cancelling, answered with "the market refused it"; a large call starved in a fight; an answer "your other calls were before it" to one that the land itself had put off. After the last change: 700 Worlds of four seats (43,000 blocks; 600 of them with orders lost, late and dropped, blocks missed, branches left and players away), none failed; and 240 Worlds beside the game, where one parted because a unit was at its goal a tick sooner, a cause known since row 9c, which the test now names.

## Blockchain: the World in a tab (`blockchain/tab/`, `client/{tab-host,transport,main,hud,site,ai-link}.js`, `blockchain/src/keeper.js`, `blockchain/test/tab*`; delivery `chain-tab`, 2026-12-28)

Row 12c4 of `blockchain/CONTRACT.md`; how to build, serve and play it, and what a scenario may ask: `blockchain/README.md`, "The World in a tab".

- **The worker is handed a module by the site's configuration** (`SITE.world`), so `client/` names nothing of `blockchain/` and `verify --changed` stays right. The published site has the worker's file and no module: its mode is 'static', which never starts it.
- **A block is played over the second after it** (`tab/playback.js`): the seat gives the ten states of a block at once, and the page draws 150 ms behind what comes. Sent together they would make units stand and jump. Ten states 100 ms apart, faster when more than 14 wait; blows, deaths and what was raided with the last, because the block says only that they happened within it. A block with nothing new sends empty states: a gap of over 400 ms makes `client/units.js` show everything 1.4 s late.
- **The link that reaches nobody says so** (`nobody: true`, read when the driver begins to listen): the driver then writes at once and does not wait `LIVE.listen`. Any other link has no such field and nothing changes for it. The tab's link in a build with neighbours says it until its driver first lived: the player is always the first there.
- **A call of several orders outlives the page** (`game/seat.js` `kept`, `again`; `tab/player.js`): stored before each order is signed, so at most its last order is in doubt when the page is cut. What is stored says whether an order was signed (`sent`): without one nothing is in doubt, and parts of the same looks are those of another call. An order places or takes down all its things or none, so the state answers the doubt: parts by their looks among those made since (the land numbers what it makes), parts taken down by their ids, names and stockpile by what they are. It is asked only once the driver holds no order of before (`info.waiting`); if one has not entered within 10 blocks the call ends with "may still be applied". A call of one order needs none of this.
- **The World of one tab has a clock of its own** (`tab/clock.js`): the wall clock at opening, or the World's last second when that is later, then `performance.now()`. Nobody is there to agree with, so a wrong clock costs nothing; following the wall clock froze the World for as long as the clock had been ahead. No offset is stored: it follows from the last block. The playback of a block goes by the stopwatch too.
- **What the page counted is stored before it is shown**, like a block: else a reload would announce an event twice or never. The last name joined with is stored too, for a land that is claimed after a reload.
- **Storage that fails puts nothing aside.** Only what was read and cannot be a World of this build is (`aside`: 'programs', 'record', 'unreadable', 'part'). A database that refuses to open is an error on the page, and the World is there at the next try.
- **A put resolves on the transaction's `complete`, with durability 'strict'.** Chromium's default says so before the disk has it.
- **One lock for all keys**, not one a key: the key is read after the lock is held, so a tab that waited while the key was replaced opens the World of the new one.
- **45 s at most for a tool, 55 s the page, 60 s the helper**: each gives up after the one behind it has spoken, so the answer that says what may still be applied is always the one heard. The other modes keep the page's 30 s.
- **The page looks for a World in the database** (`client/site.js` `keepsWorld`), not for a flag in `localStorage`: Chromium writes that late, and after a killed process the join form came up as if nothing had been played. It asks `indexedDB.databases()` first, so that looking makes nothing.
- **The worker starts before the 3D scene is built, and the page waits for its first word** (a second at most): a browser starts a worker only while the page is free, and building the scene keeps it busy for seconds where the processor draws. Opening went from 4.4 to 5.1 s to about 2 s.
- **Texts that are not true alone are replaced in one place** (`Hud.playAlone`): the key file does not carry the World to another computer, nobody answers a chat, offers are not "from other players". The help and the selection card leave out attack and raid (`body.alone`), but the orders work, for the neighbours of the tests and row 12c5.
- **Chromium is told by its brands** (`navigator.userAgentData`), and by the user agent where a browser has none; a phone is refused. It is asked before anything else, so no key is made elsewhere (the page's own look for one leaves an empty database).
- **Who holds no land** is told what to do, and `get_rules`, `get_world` and `market_list` answer him, for a player watches some seconds before his land is there.
- **Neighbours are in the worker, not in other tabs**: one lock and one database a browser allow no second tab, and the tests want one clock. They share the player's shelf, so they can only come after its first copy.
- **A test that kills browsers must end the ones it started, also when it fails**: a browser left over on the same debugging port answered in the place of the new one, on a profile already deleted, and looked like a World lost.

## Blockchain: the chain stands without the game (`blockchain/game/rules.js`, `numbers.mjs`, `situations.mjs`, `blockchain/test/{tape,old-game}.*`, `record-game.mjs`, `recorded*`, `rules-old.test.js`; delivery `chain-records`, 2026-12-29)

- **`rules.js` is the one home of the numbers**, plain data with a comment each. `numbers.mjs` reads nothing else, and its three files came out byte for byte, "Made ... from sim/" in their first lines included: digests and recorded heads stand on those bytes. `rules-old.test.js` holds `rules.js` against `sim/` table by table and goes with it.
- **A mirror, not a list of expected values.** `tape.js` has a `World` and a `GameHost` with the old game's field and method names and none of its rules, so the tests stay as they were: they call, read rows and draw their dice from both Worlds. A list for each test would have been some ninety formats, and none would notice a test that asks something else.
- **What a test writes into a row is part of its next call.** Tests set health, needs, stocks and places by hand. The rows say when they are written into; the next call's text carries what changed. So a World made otherwise is another call, and fails with both texts. What a test may not write into (an order, a plot's stockpile) is frozen: such a write throws instead of being missed.
- **One tape for a World's beginning, as a tree.** Tests that begin alike (`World {"seed":22}`) share their first calls and part where their calls do: a run names the run it leaves and the place. A test is not named on the tape, only in `index.json`.
- **Changes, by column.** For each field, the calls at which it changed. A unit that walks is a line in 1/10,000 of a unit, which every comparison is made on; needs, healing and regrowth go by their pace, added tick by tick as the game's doubles were, so they come out to the last bit; all else is the value. What the recorder writes it reads back at once, and where a pace does not give the very number the number stands.
- **A `scene` name for the Worlds of `crowded` and `village`** (`lands-build.js`): all have seed 3, and as one recording they were 2.4 MB, more than a file may have. The name goes on the tape, not to the game.
- **What is no call has a name**: `W.ask` (the walk grid of a World, how near a tie an order was), `asked` (what a part costs), `given` (the texts of the refusals, the strips of the wild). They are in `old-game.mjs`, which runs the old game and goes with it.
- **Bounds.** 573 recordings in 52 files, 7,845,217 bytes; the largest 830,512. A file is brotli over lines, a run a line, read when a test enters it: parsed whole, each thread of `lands-beside-calls` paid for eighty recordings to play one.
- **A few per cent slower than the live game.** 19 files timed alone, once each: two faster, 17 slower by 0.3 to 6 %, 2 s at most (`lands-rivals-many`, 32.2 to 34.2 s). What is left is spread over reading the tape and copying its rows. The first tape looked at every row before every call and cost up to 5 s a file more (`lands-grounds-rivals`, 23.7 s where it now takes 19.6).
- **The count** (`record-game.mjs --count`) is of the values that a program reads out of the old game: rows are watched while it counts, and a field the tape does not have fails. Live and recorded are the same for every one of them:

  | Programs | Values read, live and recorded alike |
  |---|---|
  | game | game-long 26,525,112, game-needs 24,643,899, game-regions 276,967, game-work 15,551,733, game 671,239 |
  | lands-absent | lands-absent-attacks 154,708, lands-absent-chain 18,248, lands-absent-faults 121,880, lands-absent-next 126,656, lands-absent-play 62,568, lands-absent-reader 85,952, lands-absent-rounds 14,992, lands-absent-siege 25,296, lands-absent 265,272 |
  | lands-beside | lands-beside-calls 49,725,662, lands-beside-events 895,773, lands-beside-refusals 1,131,661 |
  | lands-build | lands-build-chain 22,176, lands-build-orders 1,004,846,664, lands-build 805,540,702 |
  | lands-claims | lands-claims-chain 14,992, lands-claims-hand 239,146, lands-claims 23,139,559 |
  | lands-grounds | lands-grounds-attacks 86,511, lands-grounds-budget 38,677, lands-grounds-chain 20,965, lands-grounds-goods 403,214, lands-grounds-rivals 4,821,940, lands-grounds 1,383,635 |
  | lands-market | lands-market-attacks 1,046,087, lands-market-bounds 4,413,388, lands-market-chain 42,314, lands-market 238,571 |
  | lands-notices | lands-notices-long 323,878, lands-notices-work 275,470, lands-notices 380,599 |
  | lands-page | lands-page-list 66,529, lands-page-seat 240, lands-page-words 492, lands-page 7,516,722 |
  | lands-rivals | lands-rivals-attacks 1,859,761, lands-rivals-bush 2,852,167, lands-rivals-claims 1,445,562, lands-rivals-draw 4,032,259, lands-rivals-many 6,369,729, lands-rivals-names 3,118,440 |
  | scenarios and tools | record-game --more 4,847,481, chain-absent 154,664, chain-building 3,071,744, chain-claims 86,750, chain-fights 333,285, chain-game 664,277, chain-grounds 9,704,052, chain-lands 2,478,787, chain-market 328,765, chain-page 7,529,451, chain-terrain 7,740 |
  | others | lands-attacks 99,709, lands-budget 73,418, lands-chain 299,127, lands-crowd 98,461, lands-cut 983,375, lands-defence 110,676, lands-fights 1,154,501, lands-goods 1,002,376, lands-inbox 85,210, lands-names 79,866, lands-needs 18,611,335, lands-pile 257,324, lands-plans 185,917, lands-quiet 59,642, lands-raids 922,577, lands-siege 94,383, lands-terrain-game 1,087,300, lands-track 458,201, lands-war 64,245, lands 179,515,317, mail-parts 20,965, order-turns 148,805 |
  | all 101 | 2,229,457,733 |

  Nothing, live or recorded, though they import what could: keepers-lands, lands-page-node, lands-terrain-attacks, lands-terrain-chain, lands-terrain-play, lands-terrain, mail-turns, shared-apart, shared-back, shared-join, shared-many, shared-relay, shared-stranger, shared-twice, shared-wait, shelf-stop, tab-build, tab-neighbours, tab-world, tab-writes-more, tab-writes, chain-keepers.

- **The recorder runs the tests on the live game** (`ERAFABER_OLD_GAME=live`, `old-game.mjs` preloaded), writes down their calls and plays them once more alone. Four at a time: with more, tests with bounds of time fail and what they did not come to ask is missing, which it says.
- **The scenarios have their own `launch`** (`lib/chain-chromium.mjs`) and static server (`chain-tab-browser.mjs` `serveSite`): `scenarios/browser.mjs` and `site.mjs` start the old server, and with it `sim/`.
- **What still reaches `sim/`** (`recorded.test.js` walks every import and has the list): the recorder and `old-game.mjs`, `rules-old.test.js`, the three modules of the network, `blockchain/tab/build.mjs` through the site's build; the AI helper (`helper/index.js`), which `chain-tab` and `chain-world` start as a process of its own; `study/fuel/lib/before.mjs`, which rewrites the imports of an old commit and has refused to run since the box changed.
- **A call that is not on the tape is no refusal** (`tape.js` `Miss`). A test catches what the old game throws at an order; a miss caught there read as "refused", and where the lands refused too, both seemed to agree. So: every such catch passes the error through `refusal(e)`, which throws a miss again; a tape that missed once answers nothing more; and a miss that a catch hid all the same ends the test file, the thread or the scenario as failed. A test that provokes one says so with `judged(fn)`. Of long calls the text is shown from a little before the first character that differs.
- **The relay takes nothing of the old chain.** `cloud/worker.js` imports `genesisId` from `sim/chain.js`; the relay's `wrangler.jsonc` puts `relay/old-chain.js` in its place, which gives the hash that `site.js` holds already. `cloud/` is as it was. `recorded.test.js` bundles the relay and asks what went in.
- **The proof in a copy.** The tree without `sim/` but for the three modules of the network: `numbers.mjs --check`, `recorded.test.js`, 90 of the 91 test files that read the recordings, and 19 scenarios of the chain in Chromium with every check passed, `chain-shelf` among them. Not there: `rules-old.test.js` (it reads the rules), `tab-build.test.js`, `chain-tab`, `chain-world` (they build the site, which copies `sim/`; the two scenarios start the helper besides). `run.mjs` loads the old server for every scenario, so a throwaway runner called their `run()` instead. The copy needs the repository's history, from which some of them take the programs of earlier commits.
- **A relay that was closed writes nothing more** (`blockchain/relay/back.js` `stop`, `node-relay.mjs`): `close()` waited for what the shelf had been asked, but the desk may still be looking at the signatures of marks and asks the shelf only afterwards; the folder was given back by then, and the old relay wrote its line over that of the next one, or took its half-written file away (seen once in the gate as `ENOENT` at a rename). The shelf now refuses whatever is asked after `stop()`. The fault is of row 12c5a.

## The site on the chain (`net/`, `scripts/{build-site,build-old-site,site-graph,dev-host}.mjs`, `blockchain/tab/{site,build,serve}.mjs`, `blockchain/relay/worker.js`, `cloud/`, `helper/`, `client/{main,old-page,old-world}.js`; delivery `chain-site`, 2026-12-30)

- **`net/` holds four files**: `auth.js`, `relay-proto.js`, `relay-work.js` as they were in `sim/`, and `limits.js` (`DEFAULT_LIMITS`, `retryWait` of `sim/host.js`). The files of `sim/` pass them on, so the old game's own modules and tests stay as they are. `blockchain/test/recorded.test.js` walks the imports: nothing outside the old game reaches `sim/`.
- **The page is in two parts.** `client/old-page.js` has what the page does only for the old game (its words, the World panel, the solo world, the Node host's AI panel, the notices of its chain, and the markup and style of all that); `main.js` fetches it by one `import()` when `detectMode` says `static` or `server`. The name is no text inside the `import()`, so the walk of the site's build does not follow it. `old-transport.js` and `old-relays.js` came out of `transport.js` and `relay-link.js` for the same reason.
- **The join button shows when it is listened to**: the form is in the document before the scripts, and with the old part fetched later a click could go nowhere. `one-world` waits for that button in the place of the name's field; its checks are the same.
- **One build, one walk.** `blockchain/tab/site.mjs` `buildSite` makes the site of the project, that of a World kept alone and those for tests; `scripts/site-graph.mjs` (the walk, the checks, the headers) serves it and `build-old-site.mjs`. The genesis is written beside the page (`dist/genesis.js`, which the Worker's configuration names by `alias`) and kept from being served by `.assetsignore`: page and relay cannot be of two Worlds.
- **Which build says what.** Without `cloud/world.json`: exit 1, and the command that founds a World. With the pin of a World for tests: refused without `--test`, and then output, `site-config.js`, `genesis.js` and `_headers` all say that it is never to be published. A World for players is refused with `--test`. The programs must give the pin's genesis, or there is no site.
- **`--work-bits` is for the development host alone** (`--test`: 8 bits, its relay asks the same). The Worker always asks `WORK.BITS`: a page that stamps less joins it, reads the shelf, and hears nobody, so two such pages go on in two branches. Met while writing `test/real/cloud-site.test.js`.
- **`npm start`** (`scripts/dev-host.mjs`): relay first, then the page, so that a taken port or folder is known before anything is written. The kinds of World have folders of their own (`data/world`, `world-test`, `world-rich`), and a folder founded as another kind is refused with the command that opens it. A taken port used to end in a stack trace: `ws` tells the server's error once more, to nobody (`node-relay.mjs`).
- **Cloudflare's `exports`** (developers.cloudflare.com, "Durable Objects migrations" and "Rollbacks", read on 2026-12-29 through Context7): a class is **created** by an entry with its storage; **renamed** by a tombstone under the old name beside a live entry under the new one, its data moved in one deploy; **deleted** by `"state": "deleted"`, with all it holds, for good, once the class is out of code and bindings. `exports` and `migrations` exclude each other. Only `wrangler deploy` may change classes, all at once, without a gradual deployment; `versions upload` may not. A namespace that exists while its class is neither in the code nor declared makes Cloudflare refuse the deploy. **A rollback cannot cross any such change, a creation included.**
- **So `WorldRelay` keeps its name.** It holds nothing, so the chain's relay (`ChainRelay`) is published under it and only `ChainShelf` is created: one change, no tombstone to carry along. The way back is `wrangler.old.jsonc` deployed, not a rollback; it declares `ChainShelf` and `old-worker.js` has an empty class of that name, so the copy of the new World outlives a visit to the old one. It cannot bring back the old World, which lived in browsers.
- **Tried without an account**: every local command of `cloud/README.md`, in a copy of the tree with a home folder that holds no login: the pin and key outside the repository, build, `cloud:dev --dist --state`, the first copy, the looks 1 to 5, a new start with the copy still there, `deploy --dry-run` of both configurations, the old site served again. Not tried: whatever touches the account.
- **The helper reads the chain's tables.** `helper/tool-schemas.js` makes the zod shapes of `blockchain/game/rules.js` and passes on names and words from `game-rules.js` (what `tools.js` itself passes on, without its programs, so that a change of the programs does not call for every scenario). Protocol 3 and the helper's version are as they were; the helper of the commit before pairs with the new page and builds.
- **What the AI is told now, against `sim/tools.js`** (read beside `differences.js`; the texts were written with row 12c3 and nothing in them had to change): the land lives by its tab (in truce and at a stand 120 s after it closed; given up after 30 minutes without buildings, 7 days with); an order comes with the next block and units take it up one later, and after 20 s without a block the answer says whether it may still apply; the World pauses while nobody has it open; several calls are done in their order; `place_parts` and `place_blueprint` are tried whole and then built 40 parts a second, and an error says what stands; what `remove_parts` leaves without support falls in the seconds after; `craft` comes with the next block; the market answers some two seconds later, all or nothing, the goods a second after; `set_land_info` takes name, description and colour once in 60 s; `get_land` is asked after the last answer.
- **Who was there before** (`client/old-world.js`). The old World's: the databases `erafaber-world` (`world-store.js`) and `erafaber-worlds` (`idb-storage.js`), the flags `worldJoined`, `localWorld` and `token`. The key's database is `erafaber` (`identity.js`), and `exported`, `name` and `helpSeen` speak of the player: none of them is touched. "Told once" is `erafaber.oldWorldTold`, set when the notice is closed; once the old World is deleted there is nothing left to tell of. A database that another tab holds open is waited for, and said.
- **What closing the page may lose is said** (join screen, `npm start`, `README.md`; found by a player who lost a land just given): the relay has a copy about once a minute, and what a page alone saw after it is gone when others go on from the copy. "Closing the page loses nothing you saw done" was not true. To keep it is a matter of the chain (`BACKLOG.md`).
- **Mended after the verifiers** (2026-12-30): a site for tests is refused in `dist/`, which is what `wrangler deploy` publishes; a World is kept inside the repository only under `data/`, asked before the founder's key is written, and `*.key` is ignored; `old-worker.js` throws at its start on a site whose mode is not `static`, so that the way back cannot publish the new page over the old relay; the notice says when a solo world goes too (this page cannot save one as a file) and stands under the toolbar in the game, where it covered the feed; `node-relay.mjs` refuses a socket that a page of another origin opens, with 401.
- **No wait between two new lands**: `CLAIM.EVERY_S` 0 (the maintainer's, `blockchain/CONTRACT.md` row 12c6b). The programs are as they were and still know a wait; `lands-claims.test.js` and `shared-join.test.js` give their Worlds one of 600 blocks, and `rules-old.test.js` names the change. The heads of the lands' two recorded scenarios (`lands-head.json`, `lands-war-head.json`) were recorded again, for that number is in their genesis: with 600 put back in a copy of the tree the heads of before came out, so nothing else had changed.
- **`run.mjs` loads the old server only when a scenario starts it**: `lib/live.mjs` leaves its stop with `lib/at-end.mjs`, which the runner calls at the end.
- **The rules' tables call for every scenario** (`lib/changed.mjs` `TABLES`): the helper, which old scenarios play with, reads `blockchain/game/rules.js` and `game-rules.js`, so a change there is no longer of the chain alone.

## The scenarios on the chain (`scripts/verify/`, `test/{verify-changed,moved-checks}.test.js`, `blockchain/tab/{players,shared,world}.js`, `blockchain/src/keeper.js`, `client/main.js`; delivery `chain-scenarios`, 2026-12-30)

- **The rules are played through a player's own seat** on a World in memory (`lib/rules-world.mjs`), and what the page refuses is asked of the land's program too, by orders signed past the page.
- **What a page shows is held against a node outside the browser** that runs each block itself. On `npm start`'s host it comes only once a land is held: before that whoever is there may write, and two who begin a World beside each other give the first player a land each.
- **`world` kills whoever writes only when all others hold his last two blocks**: killed sooner, what is lost is what the rules say is lost, and the check would ask for luck.
- **A click is made again only when it met something else** (`lib/chain-tab-browser.mjs`: `__met.meant` is what the page takes the place for). Tried again until it worked, it hid a click that did nothing.
- **A writer without a land tells the open room at once of a block whose holders are new** (`players.js` `#openly`): it says there where it is every 40 s at most, so the newcomer waited out the 10 s after which he may write himself, and wrote a second block of that height.
- **The page is held back until it is at the relay's last copy** (`shared.js` `#look`), and what a shared World has to say waits for the first welcome (`world.js` `#tellNews`): the join screen has no place for a notice.
- **Who comes back by a branch is told of it as who comes back by the blocks that follow his own** (`keeper.js` `#setOut`, `#onWay`, `#arrived`): his page closed on a block that nobody else had, and he saw no word of catching up. `shared.js` says it at once: a short way is over before the next second.
- **`chain-site` asks whose land is which when the pages have one block**: of two who enter an empty World within seconds, one was given another land a moment later in 5 of 48 simulated Worlds; the scenario kept the first and looked for a campfire there. `metrics.landsMoved` counts it. The page says it (`client/main.js`, the welcome to another plot).
- **`lib/chain-reach.mjs` walks what the scenarios load** for `test/verify-changed.test.js`: every text that names a module counts, not imports alone.
