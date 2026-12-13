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
  origins: `DEFAULT_ORIGINS` = `https://erafaber.pages.dev` (the expected Cloudflare Pages name; the
  `deploy` delivery must confirm it or change it here), `--origin URL` (repeatable) and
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
  signed heartbeats is for `one-world`.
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
  have tabs on the own relay also listen on the reserve.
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
