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
