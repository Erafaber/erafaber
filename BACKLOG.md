# Backlog

Known minor problems, compiled from reviewer reports. None of them blocks play. Each entry gives
the area, the problem and a suggested fix. When you fix one, delete its entry. New minor problems
found while verifying go here too (see CONTRIBUTING.md).

## Simulation

- **Needs (`sim/needs.js`).** `_orderInterruptsCare` ends a care even when hunger or thirst is at 0, so an
  AI that re-sends an order every 2 s interrupts drinking before `drinkS` (3 s) finishes and the
  settlers die of thirst next to a pond. Fix: do not end a care whose need is at 0, or at least
  not once it is eating or drinking; or keep the care progress when the same care is planned again.
- **Gathering (`sim/units.js`).** A settler waiting on a regrowing fruit bush never stops picking, so food
  fills the stockpile (the "stockpile full" notice repeats) and nothing tells the player. Fix: let
  a food gatherer wait while food in stock is high (for example above 60), or say in the notice
  that food is filling the stockpile.
- **Recruiting (`sim/units.js`).** Recruiting with an explicit x, z only checks the centre point, so a ballista
  (radius 0.6) can spawn half inside a rock. Fix: check a circle of the unit radius against nodes,
  parts and stations, or snap to `nav.nearestFree`.
- **Pathfinding (`sim/units.js`).** A search to an unreachable goal can use the whole 8 ms path budget of a tick, and
  the path queue is first in, first out. A client sending many move orders into a closed ring can make
  other players' units wait seconds for a path. Fix: serve the queue round robin per land, cache the
  "unreachable" result per goal cell for a few seconds, or lower `maxExpand` for goals inside a blocked region.
- **Combat (`sim/units.js`).** `WEAPONS[].vsParts` is applied to parts only; melee hits and shots still do full
  damage to stations, so a crossbow breaks a crate (80 hp) in four bolts although solid stations
  block movement like walls. Fix: apply the same multiplier to stations, or document the difference in `get_rules`.
- **Stockpile move (`sim/world.js`).** `_checkStockpileMove` counts any foreign unit within `STOCKPILE_MOVE.FOREIGN_NEAR` (12), which
  covers the whole adjacent wild strip, so one idle foreign settler parked there blocks the move
  forever. Fix: count only foreign units on the land, or units with a raid or attack order against it, or use a shorter distance.
- **Truce (`sim/world.js`).** Truce starts `TRUCE.OFFLINE_S` after the owner disconnects even during a siege, so
  closing the tab ends an attack, and an offline second account can hold goods safe from raids.
  Fix: no truce while `player.attackedAt` is recent, and keep goods received by gift or trade raidable for a while.
- **Land reclaim (`sim/world.js`).** `reclaimIdlePlots` treats a land with no parts and no stations as empty and frees it
  after `IDLE_PLOT_MINUTES` even when it holds a large stock, tools, extra units or blueprints.
  Fix: count those as built for the long threshold, or at least document it.
- **Node placement (`sim/world.js`).** `_scatter` can put a tree 1.75 to 2.0 from a pond's centre, so the canopy hides most of
  the pond at normal zoom. Fix: keep trees about 2.5 or more from a pond.
- **Balance (`sim/world.js`).** With three settlers on a fresh land every nearby tree is cut within about a
  minute (wood 10 to 66), then all settlers go idle and no notice or feed entry appears in that minute.
  Fix: more or regrowing trees near the start, or a notice that points to farther trees when the near ones run out.

## Network

- **Market broadcast (`server/index.js`).** Every market change sends the full offer list to every socket with no debounce; with 24
  players and 20 offers each that is about 213 KB per message, and a client cycling offer and cancel
  multiplies it. Fix: debounce the broadcast (about 200 ms), send deltas, and/or rate-limit market operations per player.
- **Saving (`server/index.js`, `sim/world.js`).** `world.save()` writes synchronously every 10 s; a full world is about 9 MB and takes
  more than one tick to write. Fix: write asynchronously (`fs.promises.writeFile` of the serialised
  string), or save blueprints only when they change.
- **Join rate limit (`server/index.js`).** When the new-player rate limit holds a join, the login screen shows no
  error (nothing after 20 s), so the player does not know why the HUD never appears. Fix: send an
  error message with a retry time and show it on the login screen.
- **Relay link: one send queue (`client/relay-link.js`).** `send()` is first in, first out across all
  rooms of a link and paced, so a large payload holds back every later message of the tab: a 1.4 MB
  snapshot delayed the next blocks by about 2 s, a 4 MiB payload by up to 9 s, longer than the 3 s after
  which a silent keeper is replaced. Fix: one send chain per room (sequence numbers are already per room)
  so small messages go between the pieces of a large payload in another room; or say in the contract that
  `one-world` sends snapshots from a tab that is not the keeper.
- **Relay link: bytes and BOM (`client/relay-link.js` `_deliver`).** `send()` accepts bytes, but the
  receiver decodes every payload as strict UTF-8: a binary payload (a compressed snapshot) is acknowledged
  to the sender and then dropped as `malformed` with no `onDrop` call; a text starting with U+FEFF loses
  it. Fix: refuse non-text in `send()` and decode with `ignoreBOM: true`, or carry a text-or-bytes flag in
  the signed header and deliver bytes as a `Uint8Array`; call `onDrop` on this path either way.
- **Relay link: refused events are not resent (`client/relay-link.js` `relayProvider`, OK handling).** An
  event a relay refuses (including `rate-limited` with a stated wait) is counted and forgotten; `send()`
  has already resolved, so the caller cannot tell which payload was hit, and one lost piece voids a whole
  split payload (relay.nostr.net lost 76 pieces of a snapshot). Fix: put a `rate-limited` event back at the
  head of that relay's queue for after the wait (within `queueMs`), and tell the caller when every relay
  in use refused a payload (an `onRefused({ids, relay, reason})` callback or a per-send result).
- **Relay link: a relay whose events mostly fail stays connected (`client/relay-link.js`).** Its forgeries
  are bounded (own queue, 200 events/s, native checks only) but it keeps costing a little CPU. Fix: count
  per relay the events that fail the land check and close it with back-off when most do.
- **No WebRTC: same-origin frames (`client/no-webrtc.js`).** The guard deletes `RTC*` from the page's own
  globals only; a script in the page can create an `about:blank` iframe whose window still has the peer
  connection (the relay scenario's metric `iframeRtc` is "function" in Chromium and Firefox). The CSP's
  `frame-src` does not govern `about:blank`. Fix: have the guard strip the globals of new same-origin
  frames (a MutationObserver on added iframes, or wrapping `HTMLIFrameElement.prototype.contentWindow`),
  or keep it documented as accepted (NOTES.md "Relay link", No WebRTC).
- **Cloud relay: oversized frames (`cloud/relay.js` `_message`).** The Worker answers each frame over
  `maxMessageBytes` with a NOTICE and keeps the connection until 1 MiB waits; `scripts/dev-relay.mjs` closes
  with 1009 at once (ws `maxPayload`). A review sent 2,940 frames of 100 KB (294 MB) in 6 s without being
  closed; each incoming frame counts toward the Durable Object quota (20 to 1). Fix: close with 1009 a text
  frame longer than `maxMessageBytes + 1024`, as the dev relay does; consider a small per-connection
  allowance of frames that are not valid relay messages.
- **Cloud relay: a connection over its message rate is never closed (`net/relay-proto.js` `_handle`,
  `cloud/relay.js`).** Each frame beyond `msgBurst`/`msgPerSecond` gets a NOTICE and the socket stays open:
  one socket at 2,000 frames a second uses the free plan's 100,000 daily units in about 17 minutes (then the
  relay is down for everyone until 00:00 UTC); on the paid plan the bill has no bound per connection. Fix:
  close with 1008 a connection over its rate for N frames and answer only the first such frame (an optional
  RelayCore limit, off in the dev relay), and add a per-source frame budget next to `sourceEvent*`.
- **Cloud relay: cost paragraph (`NOTES.md` "Cloud relay" Cost, `cloud/README.md`).** It discusses only junk
  WebSocket messages. Every HTTP request that matches no static file (404s, `/relay` without an upgrade,
  refused upgrades) is a Worker request against the free 100,000 a day (then Error 1027 on `/relay` until
  00:00 UTC; static files keep being served), and refused upgrades that reach the object are Durable Object
  requests too. Fix: say so, say the free plan is itself the hard cap (no bill, at worst a day on the
  reserve), and that before the paid plan the owner sets a Workers spending limit and a billing
  notification, with the amount.
- **Cloud relay: closed non-readers hold places (`cloud/relay.js` `_drop`, `_release`).** workerd cannot
  abort a socket, so a socket closed while it still holds unread frames keeps its place until its client
  reads them or drops the connection; 256 of them (16 IPv4 addresses) answer 503 to everyone for as long
  as the attacker keeps the TCP connections open, which is cheaper than holding idle places (NOTES.md
  "Cloud relay", Unread frames). Fix: after `deploy`, measure how long Cloudflare keeps such a connection
  and whether its frames count against the object's memory (`cloud/README.md` "What to check" 7); if the
  edge buffers them, lower what a closing socket is charged; otherwise give closing sockets a smaller
  per-source quota than live ones.

## Client

- **Event feed (`client/hud.js`).** A unit dying of hunger or thirst shows two lines in the feed: the client's kill line and the
  server notice with the advice. Fix: for the player's own units, skip the client line when `cause` is set.
- **Roofs (`client/parts.js`).** From the default camera a wedge roof reads as a flat deck of boards. Fix: add visible geometry
  such as a darker gable triangle or an eave overhang with a shadow line, then check at the default zoom.
- **Connect my AI (`client/hud.js`).** The token is masked in every command block until Show is clicked (Copy
  still copies the real token), which looks like a broken command; the "URL with the token" line is
  masked too, and the panel scrolls (948 px in a 772 px box at 860 px height). Fix: mask only the token
  field, show the commands with a short placeholder note, and tighten the panel so it fits.
- **Hover tooltip (`client/units.js`).** A hover tooltip over a tree that becomes a stump stays on screen with
  "Tree · 0/8 Wood / Right-click: Gather Wood" until the mouse moves. Fix: refresh the tooltip when the
  hovered node changes, and drop the gather hint for depleted nodes.
- **Local world notice (`client/hud.js`).** In a local (static) world only the Connect my AI panel and the join
  screen say that no server is involved; the help card, land card and account panel do not say the world lives
  in this tab and this browser's storage. Fix: add a one-line "this world is saved only in this browser" note to
  the account panel.
- **Start error lost (`client/main.js`, `client/transport.js`).** When a local world fails to start, `onStatus('error')`
  writes the detail, then `LocalTransport.open()` ends with 1008 and `closed()` overwrites it with "Could not join."
  (reproduced by making `openIdbStorage` throw; the IndexedDB-missing text from host-worker.js is lost the same
  way). Clicking Start again reuses the failed `LocalHost`, so only a reload retries. With localStorage blocked,
  `storage.localWorld` stays '' and `new LocalHost('')` throws in the submit handler, leaving "Starting the
  world..." forever. Fix: keep the host's error in `closed()` (set `hud.lastLoginError = detail` in `onStatus`),
  drop a `LocalHost` in status 'error' so the next click starts a new one, and catch the constructor error.
- **View lag after catch-up (`client/units.js`).** `push()` stamps each frame at `max(now, last.time + 20)`, so a burst
  of catch-up frames is queued into the future and replayed: a 60 s stall left the view 1.17 s behind; at the
  10-minute backlog cap that is about 12 s of stale positions (for example after a laptop wakes). Fix: when a
  frame arrives while the last snapshot is more than about 300 ms ahead of `now`, drop the queued snapshots and
  restart from the new one.
- **AI link: no hint when no helper answers (`client/hud.js`).** Without `--dev-origins` on a local page the
  panel stays on "Looking for the helper" with no hint that the origin was refused, and Chromium logs one
  `ERR_CONNECTION_REFUSED` console error per closed port of the scan range (the browser's own report). Fix:
  a short hint in the panel when no helper answers within a few seconds, naming the origin option.

## Determinism

- **Engines (`scripts/verify/scenarios/determinism.mjs`).** The cross-engine check has run only on V8 (Node and
  Chromium); Firefox and WebKit builds are not cached, so SpiderMonkey and JavaScriptCore have never run dmath or
  the scripted game, although DESIGN.md lists Firefox as a full node. Fix: install a Playwright Firefox (and
  WebKit) build where verify runs, or fail when Firefox is missing.
- **Hashing numbers (`sim/world.js`).** `canonicalJson` and the save write numbers with `JSON.stringify`
  (Number::toString). The spec only recommends (NOTE 2) which last digit to choose when several round-trip, so
  two engines could print the same double differently; V8, SpiderMonkey and JavaScriptCore all pick the closest
  today. -0 and +0 also hash alike (no behaviour-relevant -0 is reachable). Fix, if wanted: hash numbers as
  little-endian float64 bytes through a DataView instead of decimal text.
- **Pending notifications (`sim/world.js`).** `_plotDirty`, `_landDirty`, `_nodesDirty` and `_hpDirty` are not
  saved; index.js saves every 10 s of wall time, so a save right after a command and before the next tick loses
  that tick's 'plot'/'land'/'nodes'/'hp' events after a restart. State hashes stay equal, event streams differ;
  clients are unaffected (full state on join). Fix: save the pending sets (they are ids) or flush them at save time.
- **Presence as input (`sim/world.js`).** `online`, `offlineAt`, `lastSeen` and `lastTouch` are hashed
  (correctly: they drive truce and reclaim), but `setOnline`/`touch` come from each host's own WebSocket and MCP
  connections. Nodes agree only if presence changes reach every node as tick-stamped inputs. Fix: write this
  into the stage 2 input contract (presence, the startup "everyone offline" step and `setReclaimRules` are
  logged commands).

## Identity and host

- **AI secret default (`sim/world.js`).** `newSecret` defaults to a predictable counter (`secret-<seed>-<n>`), which
  also restarts after a save, a reclaim and a reload. Any host that builds a World without `newSecret` (a worker
  host, a future Node entry point) hands out guessable AI secrets, and on the Node server the AI secret is the
  bearer token of the HTTP MCP endpoint. Fix: make the default `globalThis.crypto.randomUUID()` when it exists (the
  secret is not hashed, so determinism is unaffected; the portability test must then allow that one use), and keep
  the counter only when a test passes it explicitly.
- **Open by default (`sim/host.js`).** `auth` defaults to null, which accepts any join and takes `pub` from the
  message as given. A worker or peer host that forgets `auth: createAuth()` silently lets anyone take any player
  by sending its public key. Fix: default to `createAuth()` and require an explicit `auth: 'insecure'` in tests,
  or at least log a warning when auth is null.
- **Message size (`sim/host.js`, `sim/tools.js`).** The 8192-character limit applies only when `receive()` gets a raw
  string; objects from a worker `postMessage` or a future peer link skip it. `place_parts` runs
  `parts.map(cleanPart)` on an arbitrarily large array before `World.placeParts` checks `PART.MAX_PER_CALL`, and
  `remove_parts` ids are similar. Fix: have every transport pass raw strings to `receive()` (write it into the
  GameHost contract), or bound object messages cheaply; and check `PART.MAX_PER_CALL` before the map.
- **Tool rate (`sim/host.js`, `server/mcp.js`).** Tool calls over the WebSocket (`tool` message) and over the HTTP MCP
  endpoint have separate per-player buckets (20 burst, 10/s each), so one player gets twice the documented rate by
  using both. Fix: one bucket per player (the host exposes `takeTool(playerId)` and `mcp.js` uses it), or document
  the combined limit.
- **Key creation race (`client/identity.js`).** `loadOrCreate` is not safe against concurrent calls: two tabs opened
  for the first time (or a reconnect hello while the first `generateKey` is pending) each make a pair and
  `storePair` keeps the last one, so the land bound to the first key is lost after a reload. Fix: keep the
  in-flight Promise in a module variable, write with `store.add` (fails if 'pair' exists) and re-read the stored
  pair on failure, and use a Web Lock (`navigator.locks`) across tabs.
- **Extractable private key (`client/identity.js`).** The private key is stored as an extractable CryptoKey, while the
  contract asks for a pair that is non-extractable by default: script running in the origin (XSS, a compromised
  vendor file) can `exportKey('pkcs8')` and keep the identity for good. Fix: generate extractable, offer
  `exportToFile` at creation (the contract already insists on an export when a land is first claimed), then
  re-import non-extractable before storing; imports are stored non-extractable too. Or record it in NOTES.md as an
  accepted risk.
- **Inline styles (`client/hud.js`, `scripts/build-site.mjs`).** The CSP needs `style-src 'unsafe-inline'` because the
  HUD builds `style="..."` attributes in innerHTML (about 14 places). Fix: move them to classes in style.css (or
  set `element.style` from script, which the CSP allows) and drop `'unsafe-inline'`.
- **Unreadable save replaced (`client/host-worker.js`, `sim/world.js`).** A save that exists but cannot be loaded (for
  example `version: 3`, as a tab with newer code would leave it) is silently replaced by a fresh world with the
  normal "Welcome!" toast; the old save goes to the single slot `world:<id>.v1.bak`, which has no restore UI and
  is overwritten on a second occurrence. This bites at the first SAVE_VERSION bump, when an old tab takes over a
  newer save. Fix: when `storage.read()` is non-null and `world.load()` returns false, fail the start with a clear
  message; refuse a newer version without moving it; offer "start a new world" as an explicit choice and keep
  backups under distinct keys.
- **Best-effort storage (`client/idb-storage.js`, `client/identity.js`).** Nothing calls `navigator.storage.persist()`
  (`persisted()` is false after starting a world), so the browser may evict the world save and the key under disk
  pressure, silently; the world has no export. Fix: call `navigator.storage.persist()` when the world is first
  created or the land claimed, show the result in the account panel, say in NOTES.md what is not covered, and add
  a world export file.
- **Key counted as saved on click (`client/account.js`, `client/identity.js`).** The key counts as saved as soon as
  `a.click()` runs; if the player cancels the save dialog or the download is blocked, "Key file saved" still
  shows, `key-warning` and the badge go away for good, and "Forget this key" shows the mild text. Not reproduced
  in a browser; follows from the code. Fix: use `showSaveFilePicker` where it exists (it reports a cancel);
  elsewhere say "download started" and mark the key saved only after the player confirms or re-selects the file
  through `previewImport`.
- **Fallback host election (`client/host-worker.js`).** Without `navigator.locks`, the BroadcastChannel fallback sets
  `hosting` only after the 300 ms wait, so two workers asking 'who' within 300 ms (session restore) both host and
  overwrite each other's save; a host blocked for more than 300 ms also fails to answer. Only matters where Web
  Locks is absent (old Safari). Fix: refuse to host without Web Locks with a clear message, or run a real
  election (random id announced on asking, lowest id wins, re-checked after the wait).
- **No backpressure on state frames (`client/host-worker.js`).** The worker posts state frames without backpressure: with
  the page frozen for 20 s (CDP lifecycle 'frozen', Chromium) 200 messages queued and arrived in one burst; a tab
  frozen for hours would queue about 36,000 per hour. Whether real Chrome freezes the worker too is not
  established. Fix: have the page acknowledge frames and let the worker skip state frames while more than a few
  are unacknowledged, sending a full frame on resume; or stop state frames while the page reports itself hidden.
- **Oversized message closes the game connection (`sim/host.js`).** A `tool` message may now be 128 KiB (enough
  for every call the schemas allow), but a longer message, or any other message over 8192 characters, still
  closes the player's connection with 1009 instead of answering an error. Fix: answer `{t:'error'}` (or a
  `toolResult` error with the id when the prefix is a tool call) and keep the connection, counting it against
  the flood limit.

## AI helper

- **First-time panel (`client/index.html`).** On first open step 1 (clone, Claude, Codex and JSON commands) is
  unfolded and "Link my AI" and the pairing code are below the fold at 1400x860; step 2 does not say that a newly
  added MCP server needs a new AI session or a restart before the helper runs. Fix: fold step 1 by default or
  scroll step 2 into view; add "Restart your AI client (or open a new session) so it starts the helper."
- **Scan console errors (`client/ai-link.js`).** With no helper running the page scans ten ports at 2, 4, 8, then
  every 10 s for 2 minutes; each closed port logs a WebSocket console error (about 100 over a full search). Fix:
  stop after a first full scan and show a Retry button (`notfound`), or back off further.
- **Late helper never offered (`client/ai-link.js`).** Once one helper answered (`waiting`) the page stops scanning,
  so a helper started afterwards (a second AI client) gets "No game tab is waiting" while the panel shows the
  code. Fix: while `waiting`, rescan the ports without a socket every `RESCAN_MAX_MS` and offer the current code
  to new helpers; stop on `linked`, `off` or the end of the search window.
- **Version handshake (`client/ai-link.js`, `helper/link.js`).** The page now names a helper of another protocol
  version in its note (close 4426), but the tab never tells the helper its own version, so the AI gets no
  "update the helper" hint. Fix: send `v` in `offer`; the helper answers a mismatch with a clear close reason and
  a matching `pair` message.
- **Refusal logs (`helper/link.js`).** Every refused upgrade (bad Origin or Host) and every slot eviction writes
  a stderr line with no rate limit, so a local program can fill the AI client's log; nothing tells the AI that
  more than one tab was waiting when it paired. Fix: rate-limit refusal and eviction lines per origin (one per
  10 s with a count), and add "N tabs were waiting" to the `pair` answer when more than one offered.
- **Exit delay (`helper/index.js`).** When the AI client exits and the linked tab does not answer the close frame
  (frozen tab), the process lingers up to 30 s (`ws` close timeout); the port is freed at once. Fix:
  `ws.terminate()` each socket about 500 ms after `close()`, or race `link.close()` against a 1 s timer.
- **Pending connects on closed ports (`client/ai-link.js`).** The scan assumes a closed loopback port refuses at once;
  where a connect stays pending (WSL2 `networkingMode=Mirrored`) the scan never settles and a helper started later
  is found only by luck. Fix: give each attempt its own 3 s connect timeout when no permission prompt can be
  pending (`loopbackPermission()` `granted` or null), or run the rescan timers independently of settled sockets.
- **The World: an AI's answer from a branch that then lost (`sim/world-node.js` `_answerBlock`, `_decide`,
  `sim/chain.js` `_drainInbox`).** A call is answered from the first block of the tab's chain that holds it.
  When that branch later loses, the command is sent again, but it may NOT be applied on the winner at all,
  and the AI, already told OK, is not told; when it is applied, its result there may differ (materials spent
  meanwhile). Two causes of a command never applied: (a) a newer command of the land reaches the winning
  keeper before the node moves and is forced in after `GAP_WAIT_MS` (2.5 s, shorter than `RESEND_MS`, 3 s),
  so `_resendOwn` skips every discarded command with a lower number (`seq <= mine`); (b) a resent command
  whose `tk` is ahead of the winner's tick (the winner started late after a takeover wait) is dropped by
  `_drainInbox` as from the future, and a newer command then overtakes it. This matches the published fact
  "the smaller side loses its last minutes when it heals"; calls still waiting are answered "skipped"
  honestly, only calls already answered are affected. Fix if it matters (both causes touch what the keeper
  accepts: a rules version, not a cleanup): keep a future-`tk` command in the inbox until its tick comes,
  make the keeper's gap wait longer than `RESEND_MS`, and after a move tell the page (a notice to the AI)
  which already answered calls the winning branch does not hold.

## Chain

- **Clock behind t0 (`client/host-worker.js`).** When the device clock is before the genesis `t0`
  (2026-01-01) plus the world's age, the pump only counts `clockWaits`: the world never ticks, no
  block is cut, the join is never saved, and a `save` request is never answered (so `onImported` /
  `onForgotten` in `client/main.js` hang on `await saveLocal()`). The player is told nothing (a dead
  CMOS battery gives 1970 or 2000). Fix: when the clock bound has stopped the world for a few
  seconds, post a notice ("This device's clock is behind; set the date and time and reload"), and
  have `saveNow(true)` answer `false` after a short timeout; consider not applying `t0` to a solo
  genesis.
- **Per-block digest cost (`sim/chain.js`).** Every cut builds the whole state text synchronously
  in the tick path (`stateText` = `world.snapshot()` + canonical JSON, plus `JSON.stringify` for a
  snapshot): O(whole world) once a second. Worker slices reach 6.8-16.7 ms in Chromium and 23-32 ms
  in Firefox on block-end ticks (SLICE_MS is 12); 50 ms for 12 000 parts in Node. Fix before
  `one-world`: an incremental digest (per land or per changed plot, cached between blocks) or a
  digest every N blocks, built without a full `world.snapshot()` copy.
- **Save size and history bound in bytes (`client/idb-storage.js`, `sim/chain.js`, `sim/host.js`).**
  The save grows from one 73 KB record to about 630 KB after 13 min (0.6 KB per second, plateau
  expected at 3 checkpoints, not measured). History is bounded in blocks (1200-1800), not bytes, and
  a refused tool call is still recorded whole: 300 `set_land_info` calls with a 125 000-character
  description make 1.19 MB per game second, 1.4 to 2.1 GB of kept history. In the World any land
  could do that to every tab (up to the per-land block budget). Fix: prune to the newest
  checkpoint when kept blocks pass a byte budget; a per-land byte budget per minute in the keeper;
  lower `MAX_COMMAND_CHARS` towards the largest valid tool call; state the plateau in NOTES.md.
- **Commands not bound to a branch (`sim/chain.js` `chooseBranch`).** A competing keeper can copy
  every signed command of the other branch into its own blocks (same ticks, unused sequence numbers
  there) and add one command of an older land of its own, so it always wins "more activity from
  older lands", as deep as the kept history (20-30 min). Fix: add to the signed command a recent
  block reference (height and hash within the expiry window) that `checkBlock` requires to be an
  ancestor; otherwise record the limit for `one-world` and bound the fork depth it accepts.
- **Block hash optional (`sim/chain.js` `checkBlock`, `chooseBranch`).** (The World's node now refuses a
  block without a 64-hex hash on every receive path and checks the hashes of a branch before comparing:
  `world-node`. The chain module itself still accepts one.) `checkBlock` accepts a
  block without `hash`; in a full tie `chooseBranch` then compares `a.hash <= undefined` (false), so
  two honest nodes each pick the other's branch and swap. It also counts lands from unverified
  entries. Fix: make `hash` mandatory (64 hex, equal to the computed hash), treat a branch whose
  last block lacks a valid hash as invalid, and state that a branch must pass verification before
  the result is acted on.
- **Refused pending drafts stop the start-up (`client/host-worker.js`, `sim/chain.js` `_sealPending`).**
  Start-up now refuses a save whose pending drafts fail the follower's checks (instead of signing an
  invalid block), and the worker turns that into a fatal error: the world stays in IndexedDB but the
  tab cannot open it. Saves made by this code always pass; only a save edited by hand or written by
  the first chain build (an order at the saved tick) hits it. Fix: on a refused `pending`, move the
  head aside (`backupHead('.pending')`) and start a new chain anchored on the saved world
  (`ChainNode.anchorFrom`), with a notice, as for an unreadable save.
- **Reorg not carried to storage and connections (`client/host-worker.js`, `sim/host.js`).** The
  worker ignores `'reorg'`: `unsaved` keeps the discarded blocks and the next save mixes branches;
  `_init` does not check that restored blocks link. GameHost's reorg handler keeps `c.player` from
  before `loadState`, and a connection whose player is gone gets nothing. Not reachable in solo
  play. Fix: on `'reorg'` drop `unsaved`/`unsavedCps` and persist `all: true` with a "delete blocks
  above height" op; set `c.player` to the reloaded player or close the connection with a message;
  verify links from base to head in `_init`.

- **Chain save and a clock that moves back (`sim/chain.js`, `client/host-worker.js`).** `saveState()` and `_sealPending()` apply the
  follower's clock rule strictly. If the device clock moves back more than `CLOCK_SKEW_MS` behind the
  world's tick (an NTP correction, a manual change), every close-time save throws and writes nothing,
  so orders made in that window are lost when the tab closes; a save written before the jump is
  refused at start-up until real time catches up. Fix: check drafts without the clock in
  `saveState()` (as `cut()` does) and raise an alarm at most; in `_sealPending()`, when only the
  clock fails, wait until real time reaches the draft's `to` before sealing. Add a test with the
  clock set back 10 s.
- **Chain saves from before the first chain commit (`client/host-worker.js`).** The saved head's `seqs` changed meaning
  without a version bump, so a save written by an uncommitted earlier build is refused at start-up
  whenever its unsealed part holds a land command, and the refusal is fatal in the worker (the world
  stays in IndexedDB but cannot be opened). Only development browsers have such saves. Fix: bump the
  chain meta version, and on a refused start-up move the head aside and anchor a new chain on the
  saved world instead of failing.

- **The World: a plot option for `World.join` (`sim/world.js`, `sim/world-chain.js`).** The World's claim
  puts the player on the drawn plot by shadowing `world._freePlotId` for one `join` call (`world.js` was
  not `world-node`'s). Fix: `join(name, pub, {plotId})`, used by `sim/world-chain.js`.
- **The World: losing-branch blocks stay in the store (`sim/world-node.js` `_resaveAll`, stores).** After
  a move to a shorter branch, blocks of the old branch above the new head stay in the store until pruned
  below the base; a restore stops at the first that does not link (harmless, some space). Fix: a commit op
  "delete blocks above height H".
- **The World: a drawn successor on the reserve (`sim/world-node.js` `_watch`).** A node the own relay
  refused does not take the role, so every time the lot draws it the World pauses 3 s or more until the
  next candidate takes over. Fix: leave nodes on the reserve out of the pool (they would need to say so
  on the chain), or let the keeper hand over to the next in the order at once when it knows the
  successor is on the reserve.
- **The World: many newcomers behind one address (`cloud/relay-config.js` `openBurst`, `openPerSecond`).**
  The cloud relay's open-room budget per address (10, then one per 6 s) is shared by every tab behind one
  NAT: 24 tabs with nothing saved send 72 hellos in their first 4 s, so most wait minutes for a roster.
  Not measured. Fix: measure with the World's node, then raise the burst for the open room or have a
  node with nothing saved send one hello at first.
- **The World: the relay could bridge the reserve (`cloud/worker.js`).** The keeper's bridge exposes the
  keeper's address to the reserve's operators during its terms. Fix: the relay function subscribes to
  the World's rooms on the reserve and republishes both ways (no player's address shown), and the
  nodes then use `bridge: 'never'`.
- **The World: `need` with no keeper (`sim/world-node.js` `_ask`).** Any land now answers a request that
  names it (a returning node asks the lands it hears by name: "Returning to the World"), but a request
  addressed to nobody is still answered only by the keeper; a live node that missed blocks while the
  keeper is silent learns them only from the next keeper's blocks (it asks again on the next gap). Fix:
  name the land the last block came from.
- **The World: a `deepFork` right after a whole-branch switch (`sim/world-node.js` `_onSnap`).** A node
  that has just moved to the winning World by its snapshot (`branch.whole`) can report `deepFork` a moment
  later for a peer of that same World (seen once in review: two Worlds founded apart, merged on a third
  relay; the node then converged with no alarm), so `info().deepFork` would tell the page its chain was
  kept when it was replaced. Fix: do not report `deepFork` for a peer on the branch just adopted, or
  clear it when the head later equals or extends that peer's chain; assert it stays null in the split test.
- **The World: several newcomers at once are served slowly (`sim/world-node.js` `_onRequest`,
  `_syncPulse`).** A node that cannot serve a snapshot now says so at once (`busy {retryMs}`: the asker
  moves on and comes back at the retry time), but a node still serves one snapshot per 15 s in all and one
  per asker per minute: with many newcomers (or tabs starting over) together the last waits about 15 s per
  newcomer ahead of it per land, and a tab that starts over less than a minute after its first sync waits
  up to a minute. Fix: raise the global cap with the same per-asker bound, or let the per-asker minute
  count only snapshots that were followed; have `info()` say which land a syncing node waits for.
- **The World: game time does not catch up after a takeover (`sim/world-node.js` `_keeperStart`, `_keep`).**
  Each takeover removes 3 to 4 s of world time for good (measured in review: 9 takeovers in 36 minutes,
  0.983 game seconds per wall second; steady blocks 0.998 to 1.0015), and nothing tells the player. Fix:
  decide and write it down: accept it (NOTES, with the number), or let a new keeper's first block carry
  the silence time (bounded by the real-time rule) so world time follows wall time.
- **The World: a fresh node trusts its first snapshot alone (`sim/world-node.js` `_onSnap`, `_installSnap`).**
  With a pin, a fresh tab (or one that started over) shown a self-consistent fabricated chain that states
  the pin follows it (the real World then produces `deepFork`, and the page offers `startOver()`). It now
  prefers a land whose roster head is on the chain whose live blocks it receives, which does nothing
  against a liar with as many keys as the honest lands online. Fix: before installing its first snapshot,
  ask the other lands that sent rosters for their block hash at S (a small new request), and refuse when a
  majority of those that hold S disagree (the next candidate is asked).
- **The World: a returning tab follows the first valid continuation it is given (`sim/world-node.js`
  `_onBlocks`).** A land that lies can serve a returner pages of its own empty takeover blocks from the
  returner's head; they are valid, so the returner follows them and, when the real World's blocks come,
  reports a fork (beyond 20 minutes `deepFork`) instead of moving. Fix: prefer the pages of a land whose
  roster head the other rosters agree on, or compare the two continuations by the branch rule even when
  the fork is deeper than `MAX_FORK_BLOCKS` while this node is a returner.
- **The World: unchecked evidence delays a sleeping World's waking by `BACK_HOLD_MS` (`sim/world-node.js`
  `_held`).** Rosters and unconnectable blocks from anyone hold a returner 150 s at most per return (was:
  for ever). Fix if 150 s proves too long in play: shorten the hold for evidence from keys the chain does
  not know once R4 can decide faster (a shorter `BACK_BUSY_MAX_MS`).
- **The World: a crashed keeper's last blocks (`sim/world-node.js` `_decide`).** A keeper that crashes
  after sealing blocks nobody received returns with a fork at its head; `chooseBranch` decides it by
  activity, and can keep the returner's branch when those last blocks hold more lands' commands than the
  World's branch since the fork. The returner then keeps waiting (it hears the World run beyond it) and the
  World's nodes report `deepFork` once the fork is deeper than 20 minutes. Fix: a returner yields to a
  branch whose head is far ahead in ticks, or stops publishing a block it did not see published.
- **The World: the directory store lists every block file at each save (`scripts/world-node.mjs`
  `dirChainStore`).** With 6 hours of history (21600 files) each `commit` (every 5 s) lists the directory
  and `loaded` reads every file at start. Fine for tests and experiments; `one-world`'s IndexedDB store
  must prune by key range. Fix: keep the lowest kept height in memory and remove files by name.
- **The World: an answer later than `REQUEST_TIMEOUT_MS` is lost (`sim/world-node.js` `_reqFor`,
  `_onBlocks`).** A request for blocks is given up after 4 s; a page that arrives later is refused
  `unasked`, and the node asks again, so a node whose round trip to the land it asks takes longer than 4 s
  (a saturated tab or relay) never gets a page. Seen in `test/world-node.test.js` while the file left every
  node running (NOTES.md "failed one or two tests at random"): a returner asked the keeper every 5 s and
  refused each late page. Fix: keep a timed-out request's identity for one more window and accept its
  pages (they are checked as any page), or let the timeout grow with the last answer's measured delay.
- **Verification: `world`'s step E2 fails now and then (`scripts/verify/scenarios/world.mjs`, "E2 (on the reserve only ...) ... within 30000 ms").** Again on 2026-12-25 in one of two full runs (54 of 55), and alone 59 of 59. Seen on 2026-12-23: 2 of
  16 runs, one inside `--changed` and one alone; nothing the scenario loads had changed. The join takes 2 s in most runs, 12 s in some, 25.9 s in one on a clean copy of
  the last commit, and over 30 s (`synced` 0) in the two that failed. Likely, not traced: E, stopped a moment before, took the one snapshot a node serves in 15 s, and
  E2 is told `busy` by each land it asks in turn (the entry above on several newcomers). Fix: trace the `busy` answers E2 gets in a run that fails; then mend
  how a newcomer waits, or let the step wait out E's 15 s first. Not a longer limit alone.
  Step 7 (the liar's snapshot) failed the same day in the same way, in the gate of chain-inbox beside other heavy work: the fresh node had asked and got nothing in 45 s (`liarSnaps` 0, `synced` 0, `founded` 0), so four checks fell.
  Again on 2026-12-29 in 2 of 4 full runs: the fresh node's first question brought nothing, the next went out some 30 s later, and 45 s were over before it followed (`snapsBackMs` 32 s; 1 to 3 s in the good runs). Under the same made load, five runs side by side of the last commit and of the tree with `chain-world`: 22 s twice and one failure (step E2) at the last commit, 10 s at most and none after. It goes with today's World node (row 12c6).
- **Tests: the dev relay's World-wide new-key ceiling test is flaky under load (`test/real/relay.test.js`
  "the World-wide ceiling on new keys in open rooms ...").** It failed once in a full `npm test` run
  ("keys already seen in the open room are not limited by the new-key ceiling") and passed 5 of 5 alone;
  it computes `now` and the work window once, so a slow run that crosses a window or a per-address
  budget refill boundary may see a refusal. Fix: take `now` per event (or retry the stamp on a window
  change) and assert on the refusal reason, not only on `ok`.
- **Tests: two races in `test/real/cloud.test.js` (2026-12-22, one failure each in five runs of the file).** "the WebSocket
  endpoint refuses what is not the protocol ..." waits for the four `OK` and the two `CLOSED` and then asserts that the event reached
  the subscription, but the relay sends `OK` before it delivers (`sim/relay-proto.js` `_event`), so the event may come a moment later.
  Fix: wait for the `EVENT` too. And `cloud/dev.mjs` `freePort` closes the port it found before `wrangler dev` takes it: another program
  may take it between ("Address already in use"), and all 15 tests of the file fail. Fix: try again with another port on that error.

## Tooling

- **Site build (`scripts/build-site.mjs`).** `--out DIR` removes DIR recursively before building, whatever it
  is, so a wrong path deletes a folder. Fix: refuse a DIR that is the repository root, outside
  the repository and the OS temp dir, or not empty without a marker file written by an earlier build.
- **Site scenario gaps (`scripts/verify/scenarios/site.mjs`).** (a) Every close and reload runs `beforeunload`; no check
  covers a hard close (notes say at most 5 s lost; 2.1 s measured by hand in Firefox). (b) No check covers a failed
  save (toast, `stats().saveErrors`) or an unreadable save. (c) "reload: tick not lower" depends on the
  `beforeunload` save landing before the worker dies, a race by construction (held 8/8 per engine). (d) Mode
  detection (`client/site.js`) is only tested with `mode: 'static'`; on the Node host a failed or slow
  `/api/health` (4 s timeout) silently turns the page into a static site. Fix: add a hard-close check with a
  tick-loss bound of 5 s plus margin and a forced save-failure check; have server/index.js serve
  `/site-config.js` with `mode: 'server'` so the dev host does not depend on a probe.
- **Site scenario timing under load (`scripts/verify/scenarios/site.mjs`).** With a load average near 33 the
  scenario failed once "chromium: second tab shows single-host" (static server) and once "takeover: same
  land, tick not lower" (tickClose 517, tick 508; a copy pointed at the Worker). Fix: re-run on a quiet
  machine first; if it persists, widen the timing of those checks without weakening what they assert.
  It also failed whenever another heavy scenario ran beside site while every page drew its scene at every
  frame; with the scene drawn every 5 s it passes beside three (NOTES.md "The scene drawn every 5 s").
  On 2026-12-28 a `page.reload` did not reach `load` within 8 s in `site` (beside `one-world`, `ai-world` and `relay`) and
  within 10 s in `ai-world` (beside `one-world`, `relay` and `chain-tab`) of one full run with four jobs; alone both pass
  (126 of 126, 188 of 188). To be steady before the maintainer publishes: the full `npm run verify` must pass then.


- **Cloud relay: one address can hold most of the shared unread budget** (`cloud/relay.js` `out`).
  Closing sockets of one address can keep up to `maxUnreadTotal` (24 MiB) unread for as long as
  their TCP connections stay open; every other socket is then guaranteed only `unreadAlways`
  (64 KiB), so an honest tab mid-snapshot could be closed with "relay busy". Shown by reading
  only (locally 3 to 6 MiB of headroom always remained). Fix: cap the unread bytes and the
  places one source's closing sockets may hold (for example 4 MiB and 2 to 4 places); this also
  covers the "closed non-reader holds its place for free" item.
- **The World: the solo in-tab host is no longer started by the site (`client/host-worker.js`,
  `client/transport.js` `LocalHost`).** Kept for solo saves and the scenarios that run it; dead code for the
  static site. Fix: remove it (and `idb-storage.js` `openChainStore`) once no scenario needs it, keeping the
  solo save download of the join screen (it reads the save directly).
- **The World page: the dev "not founded" notice beside a take-back (`client/world-panel.js`).** On a dev site
  a browser that holds a World set aside sees "has not been founded yet ... a tab may found one (below)"
  next to the take-back offer, and the found button is not directly below. Fix: hide or reword the notice
  while a take-back is offered; drop "(below)".
- **The World page: only the newest set-aside chain is shown, and not after a reload
  (`client/world-panel.js`, `client/world-host.js`).** A browser keeping two `startOver` chains shows one;
  after a reload `info().setAside` is null although `store.asides()` lists them. Fix: list every kept chain in
  "About the World" (kind, height, date), each with its take-back where allowed.
- **The World page: "About the World" runs past the viewport (`client/style.css`).** At 1400x860 the open
  panel ends 6 px below the window (max-height 560 px from y 306) over the minimap column; the join screen's
  facts list makes the login card scroll. Fix: `max-height: calc(100vh - <top> - 16px)`.
- **The World page: the solo-world file has no stated use (`client/index.html` `solo-kept`).** The notice says
  the solo world no longer opens here and does not say where the download can be used. Fix: say it opens in
  the Node development host (README) or what the file is for.
- **The World page: the solo download is unreachable once the player entered the World (`client/main.js`).**
  `solo-kept` / `solo-download` exist only on the join screen, which later visits skip. Fix: offer the
  download in "About the World" (or the account panel) while `storage.localWorld` is set; list its testid.
- **The World store: failed commits pile up without bound (`client/world-store.js` `commit`/`drain`).** Each
  commit is queued and `drain` stops at the first failure: a keeper whose writes keep failing (quota, an
  evicted database) holds about 110 MiB an hour of snapshots, and a toast comes every 5 s. Fix: fold a new
  commit into the waiting ones (newest head, blocks and checkpoints concatenated, prune bounds applied in
  order) and report a repeated failure at most once a minute.
- **The World store: listing set-aside chains reads all of them (`client/world-store.js` `readAsides`).**
  `entries` over the whole `a|<gid>|` prefix clones every block of every kept chain to keep only the metas
  (31 MiB in 374 ms for three chains of 21,600 small blocks; up to about 145 MiB at the history cap), at
  every start, set-aside, start over and take-back. Fix: keep metas under their own prefix (`am|<gid>|<id>`)
  or use `getAllKeys` then `get` each meta; update the key layout in SPEC.md.
- **The World: one store, two nodes of one browser with different keys (`client/world-host.js` `holdLand`).**
  The lock is per land key, the store per genesis: after an import or forget in one tab, another tab still
  running the old key and the reloaded tab run two nodes writing the same saved chain (one tab's start over
  empties it under the other). Also `start()` reads the public key before it waits for the lock. Fix: a second
  Web Lock per store (`erafaber:world-store:<gid>`) shown as `single-host`; read the key again once the lock
  is granted.
- **The World: a follower's own commands not yet in a block are not kept across a reload
  (`sim/world-node.js` `out`).** They were sent to the keeper (which normally applies them), but one lost on
  the way is not resent after a reload. Fix: keep `out` (signed commands with their seq) in the store and
  resend the ones no block holds at start.
- **The World: a closing keeper tab waits a fixed 250 ms (`client/main.js` `beforeunload`).** The wait cannot
  end when the worker's save is done (its reply cannot arrive on a busy thread). Fix if it is noticed: a
  shared-memory signal (needs cross-origin isolation: COOP/COEP headers) or a smaller bound measured on slow
  devices.
- **The World: a registered liar can hold off a returner's automatic start over for about 80 min**
  (`sim/world-node.js` `_backDecide`, branch path). By sending one fake block per page just under 4 s
  apart it keeps its state at `paging` until `MAX_FORK_BLOCKS`; meanwhile the honest returner keeps a
  private chain once its hold ends. Read only, not run; older than the returning rework. Also: one
  registered `notKept` starts a non-recent returner over even when another registered land answered
  `noMore` ("I hold your head"). Fix: bound the time a land may stay `paging` without a block that
  runs, and let a registered `noMore` outweigh a single registered `notKept`.
- **The World: lands at a fork still count a claim in a cut, unsealed block** (`sim/world-node.js`
  `_landsAt`, `sim/chain.js` `cut`). The open block's claims are dropped, but a block that was cut and
  is being sealed (a few milliseconds per block) has left `open` and is not in `blocks` yet, while
  `seqs` already holds its claims. Read only. Also there: the filter drops every `claim` entry, a
  failed one included, so two claims queued by a registered land (or a lying keeper's block) can drop
  a land that existed at the fork on one side only. Fix: drop the claims of the current epoch's
  unsealed drafts too, and only claims whose land was not registered at the fork.
- **World node: a keeper stopped right as it cut a block leaves the store's head behind
  (`sim/world-node.js` `_sealOpen`, `_save`).** `stop()` cuts a final block with a snapshot only when the
  world ran a tick since the last cut; otherwise the head written is the last periodic snapshot (up to
  `SAVE_EVERY_MS` old; the blocks after it are saved). Seen in the simulated port of the store test
  (NOTES.md "Tests split: pure and real", finding 2). Fix, if a restart should find the head as it was:
  in a final save, write the keeper's world as the head when it stands at the chain's head.

## From the pre-publish-fixes verification

- **Tests: two real-time tests of `test/real/` failed once while other tests ran beside them**
  (`test/real/cloud-shared.test.js` "a split payload (1.4 MB) reassembles": timed out waiting for the
  snapshot; `test/real/cloud.test.js` "limits outlive connections and quiet time": the 12 s refill gave a
  full budget). 1 of 3 runs, the one that shared the machine with a `node --test` of four files; 71 of 71
  twice alone. Fix: look at whether the second measures real time across a stalled process.

## From playing the published World (2026-12-15)

Taken off the queue by the maintainer on 2026-12-15: today's rules are to become programs of the
registry (`docs/DESIGN.md`, "The World is its programs"), so no rules version is planned for the
first entry. The test World keeps this fault until then.

- **A land starves beside its own fruit bushes.** The maintainer's land, run through the AI helper: three
  settlers were ordered to gather wood, stone and fiber and left for some hours. The stockpile filled
  (190 of 190) with materials, food went from 38 to 0, and the settlers died (12 losses in `stats`),
  with four full bushes on the land. Two causes: (1) a full stockpile takes no food; (2) a settler with a
  standing gather order does not go and pick food for itself when it is hungry and the stock has none.
  Done in `live-cleanup` (no rule changed): `get_land` `problems` now says, before anyone starves, that
  the stockpile has no room for a settler's load while food lasts under an hour, and the no-food line
  says the stockpile is full. Still to do, with a rules version (`sim/rule-versions.js`, a version 2 at
  an agreed World height): decide the rule in `docs/DESIGN.md` terms (a hungry settler eats from a bush;
  or food has its own room in the stockpile; or gathering a material stops while the stock has no room);
  and a toast for the player (the page sees the land's stock and cap: it could warn without a rule).

## From the live-cleanup verification

- **Toasts of a lost click order still say "branch" and "keeper"** (`sim/world-node.js` `_answerBlock`,
  `client/world-host.js` `WorldLedger.submit`). A player's click order (`cmd`) that was lost or overtaken
  on a move is answered with the AI's text, "This call was lost on the way (the World moved to another
  branch) ..." or "... (a keeper change or a move to another branch) ...", which `client/main.js` shows as
  a toast. Fix: in `WorldLedger.submit` for kind `cmd`, replace errors with code `lost` or `skipped` by a
  plain line ("Your order was lost when two versions of the World met: give it again."), and leave the
  AI's messages as they are; add the case to the one-world plain-words toasts.
- **The minimap's "World time N s" is the height, not seconds** (`client/index.html` `chain-height`,
  `client/main.js` the state alarm "at N s of World time"). Every keeper change cuts an early block
  (`fastCut`), so N runs ahead of the World's time by about one a keeper change (1821 against 1800 s after
  30 min with 20 changes, two tabs in simulated time). Fix: show the World's time from the tick
  (`tick / CONFIG.TICK_HZ`, as hours and minutes) and keep the height in a data attribute for the
  scenarios; or keep the number and stop calling it seconds ("World step N", title "about one a second").
  In the alarm, keep the height as a height (a maintainer's locator).
- **The pairing scan's console noise is often only delayed** (`client/ai-link.js` `REST_AFTER_MS`). With a
  helper on the remembered port, the other nine ports are opened 10 s later unless the pairing is done; a
  player who copies the code and tells the AI usually takes longer. Fix: open the rest only on evidence
  that the remembered helper is not the player's (a wrong proof, an expired code, the helper leaving, a
  click by the player), or after a much longer wait.
- **Join screen facts still lean on terms a new player may not know** (`sim/world-node.js`
  `TEST_PHASE_FACTS`): "relays down", "public relay servers", and the long sentence "can hold back or
  reorder your orders, and can influence whose turn comes later and which free plot a new land gets".
  Fix: wording polish ("if the connection between players breaks"; a shorter turn-taking sentence); the
  one-world check that both lists equal `TEST_PHASE_FACTS` follows by itself.
- **A tab reloaded alone says "getting back in step" for 5 to 12 s** (`client/world-panel.js`, the node's
  takeover wait): Chromium +5.1 s to +11.7 s before "your tab runs it now", Firefox 0.5 s to 8.4 s, with a
  spectator tab 9.5 s to 17.6 s; on a first load the phase is blank for 1 to 5 s. Never wrong, but long for
  a lone player. Fix: in a delivery allowed to change timing, shorten the takeover wait of a tab that hears
  no peer.
- **`docs/plan/stage2.md` does not list what `live-cleanup` added to `info()`** (lines 650, 781):
  `blockSinceStart`, `lastBranch.lostOrders` and `resentOrders`; `lastBranch.lostOwnCommands` now counts the
  own commands of any kind but claims that the move discarded and the winner does not hold (on a whole
  switch (`sim/world-node.js`, a young chain given up whole for a World founded apart) the field keeps its old meaning, every own entry of every
  block, claims included, with no `lostOrders`); `counts.lostCommands` no longer counts claims. Fix: the
  maintainer adds these to "For the page (info())" and the `branch` event.

## Blockchain: the box (`blockchain/`, delivery `chain-box`)

- **Memory bound measured in Node only (`blockchain/test/memory.test.js`).** The prices of `blockchain/src/prices.js`
  are V8's sizes; the resident memory of a Chromium or Firefox worker under the chain's budget was not measured.
  Fix: measure a worker's memory in `engines.mjs` (Chromium's `performance.measureUserAgentSpecificMemory`
  needs a cross-origin-isolated page; Firefox has no such API), or state the bound as Node's.
- **In the page's own realm, index setters reach the box (`blockchain/src/capture.js`).** The box captures the
  functions it calls, but writing `l[i]` on a new array still walks `Array.prototype` for a setter, so a page
  that defines `Object.defineProperty(Array.prototype, '0', {set})` sees values. In `box-worker.js` no page
  script runs, which is where the box is meant to run. Fix, if the box must also run on a page: say so in
  `box.js` and refuse to run when `Array.prototype` or `Object.prototype` has an indexed property.
- **Small calls are slower than the prototype's (`blockchain/src/values.js`).** P1 runs at 0.6 to 0.75 of the
  prototype's calls a second and P2 at 0.4 to 0.6 (NOTES "Blockchain: the box"): the input text is read
  twice (to check and count, then to build), and the result is written and hashed; the machine itself is
  2 to 3.6 times faster. Fix: one reading that builds and stops at the budget, if refusals may then depend
  on where the budget ran out (a decision of the language), or a faster SHA-256.
- **A lookup is priced at one unit for 128 characters a step, `==` at one for 32 (`blockchain/src/prices.js`
  `lookupFuel`).** `has(r, "<60,000 one-byte characters>")` on a one-key record whose key comes from a two-byte
  input runs at 6.8 times the ordinary time a unit in Node and 5.3 in Chromium (price test case of `HAS`):
  inside the factor of 10, the nearest case to it. Fix (a new price list, so before the first commit or as
  version 2): charge `((bits(n) + 1) * (length + lookupPad)) >> 5` and regenerate the vectors.
- **The source nesting limit is counted differently by construct (`blockchain/src/compile.js`).** `return` of
  63 nested parentheses is refused 103 "nested deeper than 64 levels" while 62 is accepted, and a list literal
  63 deep is accepted (64 refused). Fix: count every construct the same way, or word the refusal and
  LANGUAGE.md so the counted levels are explained.
- **The memory test misses the worst shape of records (`blockchain/test/memory-child.mjs`).** A record made
  empty and then given one field (`let r = {}; r.a = p; p = r;`, chained) is charged 304 units, but its two
  host arrays grow from empty to room for 17: under the full budget the process grows by 63.4 MB, 1.98 bytes a
  unit, against the test's bound of 2 (a literal of 2 fields then one more: 1.84). Fix: grow a record's arrays
  by the box's own rule (a new array of a size the box chose, as `newArray` does) in `SETF`/`SETI`, or charge
  their first growth at what the host takes; then add these shapes to `CASES`.
- **In the page's own realm, named properties reach the box too (`blockchain/src/compile.js`, `values.js`,
  `box.js`).** Besides index setters (above): the compiler reads `s.field` on step objects with no own `field`,
  so `Object.prototype.field = 'a'` changes what programs compile to; `Rec`, `Stop` and `CompileError` set
  their fields with `this.x = ...`, so accessors named `k` and `v` on `Object.prototype` see and replace every
  record's arrays; `Program.parts` is a public, replaceable static method returning the parts with a mutable
  `Int32Array` of code. None of it applies in `box-worker.js`. Fix: give step nodes both properties or build
  them on `dict()`; declare the fields as class fields (define, not set); keep the parts reader private to the
  module (a `static {}` block) and freeze the code; extend the capture test to named properties.

## Blockchain: state and calls (`blockchain/`, delivery `chain-state`)

- **The memory of version 2 is measured in Node only (`blockchain/test/memory-child.mjs`).** As for version 1
  (above): `PRICES_V2.writer` (768 units a value written out) covers the result writer's closures and views,
  measured as garbage in V8 (1.85 bytes a unit of a program that keeps values, 1.06 with the price); a
  browser's worker was not measured. Fix: with the version 1 entry above.
- **The result writer makes eight closures a call (`blockchain/src/values.js` `writeResult`).** Version 1 writes
  one result a run; version 2 also writes every value kept in the store and every value passed between
  programs, so the closures are now made once a write: the memory price `writer` pays for them, and a write
  of a small value costs about 0.4 of the ordinary time a unit. Fix: a writer of module-level functions
  over a state object (the same bytes, so no new version), then lower `writer` in a new price list.
- **Re-entry is by name, whatever the version (`blockchain/src/state.js` `open`).** `bank@1` calling `bank@2`
  is a fault 212 even when the two versions are different programs that share no key. Deliberately strict
  (a new version usually reaches the same keys); the registry of delivery 3 made a version an id under a
  name and kept it strict. Revisit if a program must call an older version of itself.
- **A host's store is trusted for its values' size (`blockchain/src/state.js` `parse`).** A value longer than
  65,536 characters is a fault 213, but the host's `get` is called before the box knows its length, so a
  host that keeps huge values spends its own time on them. The box writes none; only data handed in by a
  host can hold one.
- **LANGUAGE.md omits two rules of entries and reach (`blockchain/LANGUAGE.md`).** `fn main(input)` is required
  even in a program of views only (a view-only program that writes ends refused 109, not 112), and either of
  `read` and `write` may be left out of a declaration (none). Fix: say both, in ENTRIES and REACH.
- **A compiled Program as a table entry ends 211 "cannot run: no source" (`blockchain/src/box.js` `readyEntry`).**
  `programs: {mill: compile(...).program}` reads naturally from the header comment. Fix: accept a bare Program
  as `{program}` with no reach, or say in the text that an entry is `{source | program, reach, owner}`.
- **A store object missing get or scan is taken as store data (`blockchain/src/store.js`
  `isStoreData`).** A class instance or a `Map` has no own enumerable keys and becomes an empty `MemoryStore`:
  the program reads null, its writes go nowhere, the run ends ok. Fix: accept data only when its prototype is
  `Object.prototype` or null, else refuse 116; a unit test with a class missing `scan`.
- **`MemoryStore.data()` and the vectors' `storeAfter()` drop a key named `__proto__` (`blockchain/src/store.js`,
  `blockchain/test/vectors.js`).** Both build on `{}`; the store itself keeps the key, and so does `pairs()`,
  which the chain's snapshots use. Fix: `Object.create(null)` (and tests that compare it as such).
- **`Reach` has a public constructor and `declare()` takes any instance unchecked (`blockchain/src/reach.js`).** A
  host realm that imports `box.js` can hand in a Reach whose parsed patterns differ from its text and digest (not
  through the worker: structured clone). Fix: guard the constructor with a module secret as `Program` is, or keep
  the parsed patterns in a private field only `declare()` fills.

## Blockchain: registry and blocks (`blockchain/`, delivery `chain-blocks`)

- **A participant can crowd one bucket of the state digest (`blockchain/src/state-store.js`).** A key's bucket is
  12 bits of SHA-256 of the key, so 4,096 tries find a key of any bucket; a program that writes many keys of one
  bucket makes every later change of that bucket hash all its leaves again (a bucket of 100,000 keys: 6.4 MB
  hashed a block that touches it), and the digest's work is not charged in fuel. Fix: a tree inside a bucket
  (a Merkle search tree, or a sparse tree over the key's hash), or a price for a key by the size of its bucket.
- **The author checks the signatures of its queue one at a time (`blockchain/src/node.js` `submit`).** 1,000
  verifications take 168 ms one after another and 36 ms together (Node); a checker already verifies a block's
  orders together. Fix: a `submitAll(orders)` that verifies together, then takes them in order.
- **On chain versions 1 to 8 a node keeps every block's text and every compiled program in memory, and its queue has no bound (`blockchain/src/node.js`).**
  Version 9 lets blocks and programs go (`past.js`), and its driver bounds the queue (`keeper.js`, `LIVE.perLand`, `strangers`, `queue`); a node of version 9 used without the driver still takes every order
  `submit` is given. No World will run on an older version, so nothing is planned.
- **A receipt carries no text, so a signer learns only the code of a failure (`blockchain/src/chain.js`).**
  `fail("not enough wheat")` or a 209's key never reaches the signer; only `node.view()` returns the text. Fix:
  say in LANGUAGE.md's "On the chain" that a program should be tried with a view first, or a dry run of a
  writing entry on the state at the head that returns the whole box result without a block.
- **`node.view()` answers two shapes (`blockchain/src/node.js`).** A run gives the box's whole result; a chain
  refusal (113, 304, 116) only {ending, reason, result, text}. Fix: document the shape in the header (result is
  the JSON text of the value), or give both the same fields.
- **`author()` on an empty queue makes an empty block (`blockchain/src/node.js`).** A caller that authors in a
  loop extends the chain with empty blocks. Fine for a chain with no clock, not said. Fix: say it in the header,
  or `{ok: false, why: 'empty'}` unless an empty block is asked for.
- **Installs refused in the block cost the signer a sequence number and fuel with no warning (`blockchain/src/node.js`).**
  `submit` takes an install that will be refused 302, 303, 104 or 306 in the block. By the contract (every order
  uses its sequence number), but avoidable. Fix: `node.checkInstall(order)`, a dry run that answers the code the
  block would give.
- **The node's header lacks a "start here" (`blockchain/src/node.js`).** It now names `makeGenesis` and
  `signOrder`, but not `ed25519.generate` / `signer(seed)`, the shape of an install's `reach`
  (`{read: [...], write: [...]}`) or that a call's `input` (and a view's) is a JSON text. Fix: a short block with
  an install and a call order as examples, in the header or `blockchain/README.md`.
- **The same program installed by two owners is kept twice (`blockchain/src/registry.js`).** Its id does not
  depend on the owner, but `~prog/<owner>/<id>` holds the whole source for each. Fix: the source by id
  (`~src/<id>`), the record by owner.
- **A program of the registry is compiled again after a node loads, unmetered (`blockchain/src/registry.js`
  `ready`).** Its install paid for compiling once; a node loaded from a snapshot compiles each program the
  first time a call reaches it, inside a run. Bounded by the source's limit (at most about 14 ms), and the same
  on every node. Fix, if it matters: compile every program of the snapshot when it is loaded.
- **A program cannot learn its own name or owner (`blockchain/src/state.js`).** `{owner}` fills its reach, but
  the program gets its owner's key only from its input (the mill and the shop take `x.owner`, `x.seller` and
  let the reach refuse a lie, 209). Clear to a judge, but every caller must pass the owner along. Fix, in a
  new version: `self()` giving the program's full name, or `owner()`.
- **An allowance to the ledger is the ledger's, whichever program of the run asks it to move (`blockchain/test/chain-ledger.js`).**
  The signer of a call of `game` that calls `helper` who calls the ledger cannot say that only `game` may spend
  the 5 coins: any program of the run can, up to 5 in all. Bounded as decided (the worst is what the order
  allows), but coarse. Fix, if wanted: a ledger rule that takes `consume` only when caller() is named in the
  input of the order's program, or an allowance field naming the spender.
- **`signer()` and `caller()` cost far less than their fuel (`blockchain/src/prices.js` `whoFuel`).** Priced as a
  small read (24 + characters / 2), as the task asked; the price test measures them at 0.01 to 0.02 of the
  ordinary time a unit. Fix, in a new price list: 4 + characters / 16.
- **Outside a chain, a callee of a nameless program sees `caller() == signer()` when no signer is given
  (`blockchain/src/state.js`).** Both are null (or equal when the host names the program with the signer's
  string), so "called directly by the signer" passes for a program's call. Not possible on the chain. Fix:
  say in `box.js`'s header that the outermost program needs a name that is no participant, or refuse 116 a
  run whose `name` equals its `signer` and give a nameless program's callee a caller that is not null.
- **`keep: true` on an install that replaces nothing is accepted and means nothing (`blockchain/src/chain.js`
  `orderShape`).** A first install, or one refused, carries it harmlessly; a reader of a block may think a
  version was kept. Fix, if it matters: refuse it in the registry (a reason of its own) when the name has no
  version in force.

## Verification: an unstable check (2026-12-15)

- **`one-world`, "mixed versions: the keeper role passes between the two codes ... over at least 12
  blocks within 40 s"** failed once in the full gate of delivery `chain-state` (153 of 154, running
  beside `ai-world`) and passed alone right after (154 of 154). The delivery changed no file of the
  game. Fix: find whether the 40 s is real time that a loaded machine stretches (the two Node
  processes start late) and measure the check in blocks instead, without making it more lenient.

- **`site`: "chromium: second tab shows single-host" failed once (2026-12-16)** in the full gate of
  delivery `chain-rules`, with `site` running with no other scenario beside it (it was the last one);
  123 of 124. Run again alone right after, same tree: 124 of 124. The delivery touches nothing the
  site uses. The check waits 8 s for the second tab; find what the wait depends on before changing it.
- **`test/real/relay.test.js`: two `dev relay` tests failed now and then (2026-12-17, gate of chain-game-work).** "the World-wide
  ceiling on new keys in open rooms" (an event without work answered ok instead of `pow: `, line 614) failed in 2 of 5 runs of
  `npm run test:real`, and "one transport key with one stamp, flooding an open room" in 1 of 6 runs of the file; the first
  passed 8 of 8 alone. No file these tests load was changed by the delivery (nothing under sim/, server/, scripts/dev-relay.mjs),
  and they passed in every earlier gate. Another project on the same machine was running short bursts of processes at the time;
  not shown to be the cause. To do: find why an event with a made-up stamp can be answered ok (1 in 256 by chance at 8 bits
  does not explain 2 in 5), and make both tests independent of the machine's load.
  The same evening one run of `npm run test:real` failed 17 of 71 and the next run, a minute later, passed 71 of 71, with no
  file changed between them: the suite depends on what else the machine is doing.

## Blockchain: proposals and validators (`blockchain/`, delivery `chain-validators`)

- **The author of a block that draws can choose its jury (`blockchain/src/node.js`, `judge.js`).** The seed is
  the author's Ed25519 signature of the block's height; an Ed25519 signer can make many valid signatures of
  one text (any nonce), and an author also chooses which orders a block holds and in which order. Today one
  fixed participant authors every block. Fix, with the rule of who makes blocks: a seed no single author
  chooses (a verifiable random function, a commitment revealed later, or the signatures of several authors).
- **A thing's `depends` binds nothing at run time (`blockchain/src/state.js`, `judge.js`).** The proposal names
  the programs it depends on and its author must hold them, but the box lets the thing call any program by
  name; the jury reads the source to see what it calls. Fix, in a new version: a thing may call only the
  programs its proposal named (the table knows the calling program's declaration).
- **Dependencies are checked when proposed, not when decided (`blockchain/src/judge.js` `vote`).** A program
  named in `depends` that is retired or replaced while the proposal waits does not stop its approval. Fix, if it
  matters: check them again in the vote that decides (a proposal void when one is not held any more).
- **A draw reads every enrolled participant (`blockchain/src/judge.js` `eligible`).** Charged 16 a participant
  (65,536 at most, JUDGE.validators: 16.7 ms, 1,049,576 fuel). Fix, with delivery 6's weights: a tree of
  cumulative weights in the state, so a draw reads a few keys.
- **A silent seat is replaced only when someone sends `replace` (`blockchain/src/judge.js`).** Nothing draws again
  by itself after a day; the author of the proposal (or anyone) must ask. Fix, if wanted: rules that run by
  themselves (delivery 5) could send it.
- **A key delegated by a participant may hold seats of its own (`blockchain/src/judge.js` `delegate`).** A key
  enrolled is refused as a delegate, but one that was drawn, then left, then became another's delegate cannot
  vote for itself any more (312): its seats wait until replaced. Fix, if it matters: refuse a delegate that has a
  waiting seat (`~wait/<key>/`).
- **Two authors' home-only versions of one name (`blockchain/src/registry.js` `placeThing`).** A call by name
  takes the version in force, or the latest home-only one; the first author then reaches its own by id or
  `@N` only (a call by name is refused 218 for it). Fix, if it matters: a call by name of a thing with no version
  in force takes the signer's own home-only version.
- **The tests' day in blocks is made by the author alone (`blockchain/test/judge-scenario.js`).** The 86,400
  empty blocks of the recorded scenario are made by the author's node; the two others, whose state equals the
  author's (checked), are loaded from its snapshot instead of checking each (0.2 ms a block each, about 38 s).
  Fix, if a full check is wanted: a node that checks a run of blocks' signatures together.
- **The proposal state `void` is not documented, and a duplicate of a waiting proposal is accepted
  (`blockchain/LANGUAGE.md`, `src/judge.js` `propose`).** A second proposal with the same source and reach
  under another name waits, its jurors vote, and it ends `void` when the first is approved. Fix: add `void`
  to the states in LANGUAGE.md; refuse (307) a proposal whose id a waiting proposal already carries.
- **Orders are under-explained for an AI (`blockchain/LANGUAGE.md`, `src/node.js` `submit`).** The type of
  `reach` in propose/install (an object {read, write}, while `input` is JSON text) is not said; every
  malformed vote or proposal is refused as the bare word `shape` with no field named; there is no example of
  a program writing under its owner's key; a home-only thing silently drops reach patterns outside its
  author's keys (calls then fault 209) and runs as `home.<author>.<name>`, which no allowance can name.
  Fix: say each in LANGUAGE.md; make `submit` name the field whose shape failed.
- **One author can draw many juries for one program (`blockchain/src/judge.js` `propose`).** `thingCheck`
  looks at the placed state only, so the same program may be proposed again while a proposal of it waits
  (eight in one block draw eight juries; one approval puts it in force, the others end `void`), and again
  after a refusal, for fuel only. With five validators two colluders share a jury 3 in 10 times, so eight
  draws give them one about 94% of the time. Fix: refuse a proposal while another of the same id (or same
  author and name) waits; until delivery 6 prices a proposal, say in NOTES.md that proposing again draws again.
- **`node.waiting()` is not paged (`blockchain/src/judge.js` `waitingFor`).** It returns every seat at once,
  each with up to 65,536 characters of source and up to 16 dependencies' sources, and the number of authors is
  not bounded (the validator agent reads it at every pass). Fix: page `waiting(pub, after, limit)` and give
  dependency sources once per id. (The rest of this item, a judge that throws stopping `runValidator` and a
  correction of an undeclared number signed, was closed by delivery `chain-agent`.)
- **The cap of 65,536 enrolled validators can be filled by throwaway keys (`blockchain/src/judge.js` `enrol`).**
  An enrol costs its order's fuel only; once full, honest enrolments are refused 325, every draw costs
  1,049,576 fuel and every jury is the filler's. Fix, with delivery 6: a deposit per seat, and a tree of
  cumulative weights that removes the need for the cap.

## Blockchain: the validator agent (`blockchain/agent/`, delivery `chain-agent`)

- **`participation` is not in the state (`blockchain/src/node.js`, `judge.js` `seatEvents`).** Each node counts
  drawn, voted and replaced from the blocks it ran and keeps the count beside its snapshot; a node loaded from
  a snapshot text alone (as `judge-scenario.js` loads two nodes after the day) counts from that height
  (`since`). Putting the counts in the state would have changed the recorded head of delivery 4. Fix, with
  delivery 6 (rewards read the same records): keep the counts in the state, under `~`, in a new version.
- **The agent's node keeps no storage (`blockchain/agent/agent.js` `#begin`).** At every start it takes every
  block from the link again; fine in memory, not for a real chain. Fix, with delivery 9: a storage in DIR
  (`Node.load`) and a snapshot now and then.
- **A restarted agent says the daily limit again and counts the skipped proposals again (`agent.js` `#once`).**
  The day's judgements survive a restart (status.json), the set of proposals already skipped does not: the
  line is said once more and `skippedByLimit` grows by those proposals again. Fix, if it matters: keep the
  day's skipped proposal numbers in the status.
- **Claude Code's user settings still load (`blockchain/agent/judge-command.js` `claudeArgs`).** The judge
  passes `--setting-sources user` (no project or local settings; the temporary directory has none anyway), so
  hooks in the player's own `~/.claude/settings.json` run for each judgement. `--bare` would skip them but
  authenticates only by ANTHROPIC_API_KEY, not the player's plan. A `UserPromptSubmit` hook receives the
  proposal text, and user CLAUDE.md, plugins and `permissions.allow` rules apply. `claude --help` 2.1.348 also
  lists `--safe-mode` (all customizations off, auth kept) and `--restricted` (user, project and local settings
  files ignored). Fix: after one manual `claude -p --safe-mode --json-schema ...` run confirms login and the
  schema still work, add `--safe-mode` to `claudeArgs` and to the test's flag list.
- **The AI program gets the agent's whole environment (`judge-command.js` `runOnce`).** Claude Code needs
  HOME and its own variables; any secret in the agent's environment reaches the program too. Fix, if it
  matters: a setting that lists the variables passed.
- **On Windows the program's children are not killed (`judge-command.js` `kill`).** There is no process group:
  only the program's own PID is killed when over time or bytes. Fix, if Windows players run it: `taskkill /T`.
- **The README gives no example of a custom judge (`blockchain/README.md`, "Your validator").** The `args`
  format with `{system}`, `{schema}`, `{systemFile}`, `{schemaFile}`, that `args: null` means Claude Code's
  flags, and the answer's fixed shape are only in the headers of `judge-command.js` and `settings.js`. Fix: a
  short `settings.json` example for a command judge and one for a key judge, with the answer shape.
- **A bad key file ends the command with a stack trace (`blockchain/agent/index.js` `main`).** A key readable by
  others or damaged makes `prepare` throw; `main` does not catch it (exit 1 and a stack). Fix: catch it, write
  the one-line message to stderr, return 65 as for the settings.
- **A clean stop prints a line (`agent.js` `stop`).** Ctrl-C prints "stopped: by SIGINT", though nothing went
  wrong. Fix, optional: say the stop line only when the player did not ask for it.
- **A program that exits 0 but leaves a helper holding stdout is a timeout (`judge-command.js` `runOnce`).** The
  judge waits for `close`, so the judgement ends only at the time limit, as a timeout (since delivery
  `chain-rules` `kill()` always signals the group, so the helper is killed then). Fix: resolve on `exit` code 0
  after a short drain.
- **A proposal is given up after about 15 minutes of failures (`agent.js` `#failed`).** Five tries at 1, 2, 4, 8
  minutes never reach `pauseMax`, and "given up" lasts for the process's life, though the seat waits a day; a
  missing program counts as a try and against the day. Fix: a `missing` program is no try and costs no
  judgement; clear "given up" at the day change or when the judge settings change, or stretch the tries over
  the seat's day.
- **A restart counts the chain's old refusals again (`agent.js` `#begin`, `#read`).** `refusedByChain` and
  `refusals` come back from status.json, then the replay of every block adds them again. Fix: rebuild them
  from the replay (not from the file) while the node replays from height 0; with a storage (delivery 9), count
  only blocks above the height saved in the status.
- **A node that refuses a block of the chain is silent (`agent.js` `#catchUp`, `#onBlock`).** Only `lastError`
  is set; the node stays behind, sees no new proposal, and the land is replaced for silence. Fix:
  `#sayOnce('behind', ...)`, cleared when a later block is taken; `height` in `--status`.
- **A damaged `tally` entry stops `Node.load` (`blockchain/src/node.js` `load`).** `hasFields` checks only that the
  fields exist, so `seats: [7]` throws; and `tally` is written before `snapshot`, so a crash between them leaves
  a tally of another height. Fix: check the shape (participant, three non-negative safe integers) and fall
  back to `since` = snapshot height; name it by height (`tally/<height>`), written before the snapshot, the
  older deleted after.
- **Two agents can run on one directory (`agent.js` `#begin`, `#save`).** Each judges every proposal (twice the
  AI cost), counts its own daily limit and races on `status.json.tmp`; the chain still takes one vote. Fix: a
  lock file in DIR (`open 'wx'` with the PID, a stale one replaced), removed by `stop()`.
- **A refusal's text may hold control characters; the AI gets no dependency numbers (`agent/prompt.js`
  `readAnswer`, `judgedData`).** NUL, ESC sequences and lone surrogates in `missing` are signed into the chain
  and printed raw by the demo. `waiting()` gives each dependency's source but not its numbers in force, so the
  charter's second question cannot be answered for `numbers()` reads. Fix: refuse (null) a `missing` with
  control characters other than newline, and escape on every display; add the dependencies' numbers to
  `waiting()` and `judgedData` when delivery 5 or 6 next changes the prompt (its recorded bytes change).

## Blockchain: a rule of all (`blockchain/`, delivery `chain-rules`)

- **Being active costs one cheap order a week (`blockchain/src/rules.js` `activityWrites`).** Any order in a block
  counts, a refused one too (1,000 fuel and its text), and the electorate counts keys: one person with many
  keys, each sending a refused order every 7 days, enlarges every electorate and can block every vote (more
  than 2/3 is needed). Fix, with delivery 6 (one person, many keys): weigh the electorate by deposit, or count
  only orders that end ok.
- **A vote that can no longer pass waits its three days (`blockchain/src/rules.js` `ballot`).** With more than a
  third of the electorate voting no, yes can never pass 2/3, but the vote holds its name (327) and a place of
  the 16 until its end. Fix, if it matters: end it refused at the ballot that makes approval impossible.
- **The chain's own work at the start of a block is not charged in fuel (`blockchain/src/rules.js` `blockStart`).**
  It is bounded (the participants of the one block that leaves the window, at most about 20,000 key deletions;
  at most 16 votes; the rules' 4,000,000 fuel), but a block 7 days after a crowded one deletes its keys unmetered.
  Fix, if it is measured to matter: spread the deletions (the key of a participant's last block is checked
  lazily) or count them against the block's fuel.
- **`node.activeList()` is not paged (`blockchain/src/node.js`).** It returns every participant active at the next
  block. Fix: `activeList(after, limit)`.
- **A rule's share of fuel is fixed (`blockchain/src/limits.js` RULES.share).** Each rule that runs at every block
  gets 500,000 whatever the number in force; what one does not use is not given to the others, and a rule cannot
  learn its share. Fix, in a new version, if rules need more: divide RULES.fuel among those in force.
- **One participant can keep a name locked without end (`blockchain/src/rules.js` `proposeAll`).** A vote holds its
  name (327) from the proposal until refused or in force, a refused vote takes the full three days, and its author
  may propose the same name again in the block it ends: one key keeps `charter` and `chain.ledger` unchangeable at
  two cheap orders every three days; eight keys hold all 16 places. Fix, with delivery 6: the author of a refused
  vote may not propose that name again for a day or more; or end a vote refused once approval is impossible; or
  let a second vote on a name wait its turn.
- **LANGUAGE.md's bound was raised from 160 to 180, then 200 lines (`blockchain/test/state.test.js`).** The builders
  raised it for "A rule of all" and for "$FABER" (delivery `chain-faber`); the file is 200 lines, at the bound, so the
  next delivery has no room. Fix: the maintainer accepts the bound, or the chain's sections are trimmed and the bound
  restored.
- **Reading results needs the source (`blockchain/LANGUAGE.md`).** Not said: a program reads a rule's state only
  through a view entry (`call("chain.daynight:phase", ...)`); the fields of a block's `receipts` and `rules`; what
  `proposal(n)` holds for a vote of all (`yes`, `no`, `electorate`, `at`, `decided`, states open / approved / in
  force / refused / void); `reasonText(code)` (chain.js); `{owner}` in a rule's reach; orders refused at submit come
  back as `why: 'shape'`. Fix: a short "reading results" paragraph (within the line bound above).
- **No recipe to run the agent on a short-day chain with the fake AI (`blockchain/README.md`).** The only recipe is
  `test/agent.test.js` (`MemoryChain.create({day})`, `judge: {kind: 'command', command, args: [fake-ai.mjs, mode],
  timeoutSeconds}`); `judge.kind` and `timeoutSeconds` are only in settings.js's comment. Fix: a short example in the
  agent section of README.md, or a demo flag that votes on a rule.
- **The agent's block handler waits for the judgement (`blockchain/agent/agent.js` `#onBlock`, pre-existing).** It
  ends with `await this.pass()`, so on `MemoryChain` `chain.block()` waits for the AI (up to its time limit), and on a
  real link the reception of later blocks may wait up to 120 s a judgement. Fix, by delivery 9 (a real link): run
  the pass in the background and keep receiving blocks.
- **A ballot's reason is printed raw by `--status` (`blockchain/agent/prompt.js` `readBallot`, `index.js`
  `statusLines`).** `readBallot` checks only length and blankness, so an AI steered by a proposal's text can put
  terminal escapes in front of the player (as the jury's `missing` above). Fix: `readBallot` answers null for a
  reason with control characters other than newline; `statusLines` replaces non-printable characters.

## Blockchain: $FABER (`blockchain/`, delivery `chain-faber`)

- **Many keys, many starting amounts (`blockchain/src/faber.js` `startWrites`).** Every key's first order creates
  100 locked $FABER, which it may put in deposit and so be drawn, judge and earn: a person with many keys has many
  deposits at the smallest, and fills the 65,536 enrolled places as before (the item of `chain-validators` above).
  Accepted by the maintainer for now (three players who know each other); to settle with what makes a key costly.
- **A lower `judgements` frees nobody at once (`faber.js` `Purse.reward`).** The starting amount is freed at the vote
  that brings a participant's count to the number in force; one whose count is already above a number voted lower
  waits for its next counted vote. Fix, if it matters: free at the block the amounts come into force, or when read.
- **A withdrawal's block is fixed when asked (`blockchain/src/judge.js` `withdraw`).** A vote that shortens
  `waitDays` does not shorten the waits already running. Fix, if it matters: keep the day asked and compute the block.
- **The start of a block pays withdrawals unmetered (`faber.js` `payBackDue`).** Bounded by the withdrawals asked in
  one block 7 days before (at most the orders of a block), as the other work at a block's start (the item of
  `chain-rules`). Fix with it.
- **The draw by deposit's fuel is measured in Node only (`judge.js` `JUDGE_FUEL.drawPerDeposit`).** 160 a
  participant read: 17 to 20 ns a unit in Node for 65,536 candidates; the price test does not cover the draw, and the
  hashing of each candidate's rank has not been timed in Chromium and Firefox. Fix: add a draw case to the price test.
- **A key at a third of all the weight sits for certain (`judge.js` `drawByDeposit`).** With three seats, while all
  other weight is at most twice a key's (2,000 at the ceiling), that key holds a seat in every draw and a person
  splitting it could hold more. Only with few validators. Fix, if it matters: a ceiling that follows the total weight
  (at most a k-th of it), so that no key is ever certain.
- **No bound on `created` over a long chain (`faber.js` `~fabt`).** A vote creates at most 1e6; 9e15 is reached after
  9e9 votes. Fix, with the World's genesis (delivery 9): check the totals stay safe integers.
- **The agent's "earned" restarts with the process (`blockchain/agent/agent.js` `#money`).** It counts from what the
  land had earned when this process first saw it; the status file does not keep it. Fix, if wanted: keep the base in
  status.json.

## Blockchain: review (`blockchain/`, delivery `chain-review`)

- **The start of a block does review's work unmetered (`src/review.js` `reviewStart`, `judge.js` `leaveBelow`).** The
  reviews decided in the block before (at most REVIEW.open, 64) take effect, each reading the record it judges and its
  jury; planted judgements end (at most 16); and amounts that come into force scan every validator (at most 65,536) to
  take off those at weight 0. Bounded, as the other work at a block's start (the items of `chain-rules` and
  `chain-faber`). Fix with them.
- **Free reviews create $FABER while the World is young (`review.js` `review`).** A review asked while the free $FABER
  in existence is under `young` costs nothing, and its jury earns 10 a vote as a free proposal's does; so does a planted
  judgement answered right. A group of players could ask reviews of each other's things only to mint rewards until
  `young` is reached. The cap is `young` itself (then every review is paid). Fix, if it matters: a lower first `young`,
  or no reward for a review that keeps the thing unchanged while young.
- **A review whose thing was replaced meanwhile (`review.js` `conclude`).** If another proposal approves a new version
  of the thing while its review is open, the review still concludes on the version it reviewed: its cuts and refund
  happen, its effect on the registry is skipped (the version is retired already). Never seen in play; tested by nothing.
- **A split jury of two judges nothing (`review.js` `reviewDecision`, STAYS).** One keep and one retire leaves the
  thing as it is, cuts nobody and confirms nothing, and the judgement that stands for the thing stays the earlier one:
  a later review judges the same votes again. Settled so (the task left it open); to look at again if juries of two
  are common.
- **Planting needs no draw of its own seed (`judge.js` `plant`).** When every eligible validator sits (no draw), the
  planting's chance takes a seed of its own from the block's draw; the block's author, who chooses which orders a
  block holds, has the same power over it as over a draw (accepted for now with the draw's).
- **A planted judgement keeps the outcome confirmed when it was planted (`src/judge.js` `plant`, `review.js`
  `votePlanted`).** If a later review flips the confirmation while the copy is open (kept by R1, planted, retired by R2
  within the day), a vote in line with the newest review is cut and one against it rewarded. Fix: read the outcome
  from `~conf/<~confof/<planted>>` when the vote arrives, or end the open copies of a proposal with no reward and no
  cut when its confirmed outcome changes.
- **The record of a review has no field list (`blockchain/CHAIN.md` REVIEW, `src/node.js` header).** proposal(n) of a
  review gives `review`, `outcome` (keep, retire, correct), `origin`, `thingAuthor`, `price`, `judges`, `cuts`, each
  vote's `cut`, `applied`, `at`; neither document lists them, nor says that a review and a planted seat take the next
  proposal number (a waiting seat's `proposal` is the review's own). Fix: one line in CHAIN.md's REVIEW section (it
  has room under its bound of 130 lines).

## From the verifiers of chain-faber (2026-12-16)

- **`blockchain/agent/agent.js`.** The land's $FABER in the agent's status is refreshed only at the end of a full pass. While the validator is off, waiting for delegation, withdrawn, or has no judge (`claude` missing), the pass returns earlier. Then `--status` shows no $FABER line or a stale one, and the 'deposit below the smallest' line is not said, although those are the moments a player looks at the status. Fix: Call `#money(st)` wherever the land (`st.for`) is known, before the early returns, or at the top of the pass.

## Blockchain: improving what exists (`blockchain/`, delivery `chain-upgrades`)

- **The fuel of a view's compare is an estimate (`src/limits.js` UPGRADE.sourceChar, `src/upgrade.js` `viewOnly`).** 4 a
  character of both sources, as compiling costs; the work grows with the compiled code (instructions), which no price test
  measures on the slowest engine. Fix: add the compare to `price-cases.js`, or charge by instruction with a bound on them.
- **A void change keeps its price (`src/upgrade.js` `placeChange`, `rules.js` `blockStart`).** A same or view version whose
  version in force was replaced before its decision is void and nothing is placed; its jurors earn, its price stays destroyed,
  as for any void proposal. Never seen in play; tested by nothing (the scenario has no race of two versions).
- **A rule's version a view replaced stays `replaced` for ever once a vote replaces the view version (`src/registry.js`
  `placeRule`).** It is called by nothing and no review can reach it any more; only `versions()` shows it as replaced, not
  retired. Fix, if it matters: retire the chain of `previous` versions when a vote places a rule.
- **A case's starting keys are only the program's own reach (`src/upgrade.js` `inReach`).** A same-behaviour version of a
  program whose callee reads keys of its own reach cannot give them: those calls see an empty store on both versions. Fix,
  if programs need it: accept keys inside the reach of a program the version declares in `depends`.
- **What the World has earned can go below 0 (`src/faber.js`).** Cuts lower it, so many cuts early keep proposals free for longer
  (the review scenario's cuts did, and its young was lowered for that). Accepted: the World is young again while it earns back.
- **The review scenario's comment on block 6 overstates what it shows (`blockchain/test/review-scenario.js`, header).** With
  `young` 30 the old measure (the free $FABER in existence, 50) also prices tray, so that block does not show that a deposit no
  longer makes a proposal free; `upgrade-scenario.js` block 5 does. Fix: correct the comment (or choose amounts where the old
  measure would make tray free, which moves `review-head.json`).
- **The fake AI takes a same or view proposal for a vote of all (`blockchain/test/fake-ai.mjs`).** It treats any string `kind`
  in the data as a ballot, and a change's data has `kind` "same behaviour" or "view only": in approve, correct, refuse and by-name
  modes it answers `{vote}` and the agent fails ('not a vote'). Fix: detect a vote of all as the agent does (`size` rule, charter
  or amounts, or those kinds), and test the fake AI on both questions.
- **A view's reads outside the reach are found only when it runs (`blockchain/CHAIN.md`, `agent/prompt.js`).** The view-only check
  does not look at what a view reads or calls: a view reading outside the declared reach passes and faults 209 when drawn, and one
  may call another program's view. Fix: say in CHAIN.md and the view's kind line that the jury checks it, or refuse statically a
  view body whose literal keys fall outside the reach.
- **Shapes of improving what exists left unsaid (`blockchain/CHAIN.md`, at its 130 lines).** A case's fields in `waiting`
  (ending, reason, result, writes [[key, value]], fuel {old, new}), `proposal(n).checked` [[old, new]], `cases` 1 to 16, `change`
  only "same" or "view" (others, a view with cases, a change with numbers: 'shape' with no reason), `numbers()` in a case the numbers
  in force, `thing.x@1` not a call order's `program` (304). Fix: one line (shorten another), or give the 'shape' refusals a reason.
- **A change made void in advance still waits and pays its jurors (`blockchain/src/judge.js` vote, `src/upgrade.js` placeChange).**
  When another version replaces the one a pending same or view proposal was checked against, it stays in its jurors' `waiting`
  and each vote earns `vote` although it can only end void; while young the proposer pays nothing. Fix: end such proposals when a
  version replaces theirs (drop the seats, refund, pay nothing), or tell the agent to skip a proposal that cannot take effect.
- **The jurors of a thing's change do not see its numbers in force (`blockchain/agent/prompt.js` judgedData, `src/upgrade.js`
  replacesOf).** The data shows `"numbers": []`; the kind line now says the thing keeps the numbers in force, but not their values,
  and the answer schema still offers "correct". Fix: add the numbers in force to `replaces`, and say "correct" is not for this kind.
- **A review of a change version does not show what it would go back to (`blockchain/src/judge.js` waitingFor, `agent/prompt.js`
  reviewPrompt).** A review seat gets no `change` and no `replaces`; for a rule's or seed's view version the jurors decide between it
  and the previous view without seeing the previous one, and the prompt speaks of "the thing" and its numbers. Fix: from the judged
  proposal (`rec.judges`) add `change` and `replaces` (for a rule's view: `previous`), and one line naming the kind and what retire does.
- **`upgradeFuelMax` is the most a passing check uses, not the most one charges (`blockchain/src/upgrade.js` sameCheck, `chain.js`).**
  `fuel += text` comes before the bound tests, so cases of about 8.3 million characters refused 352 charge about 8.3 million; the
  order still fits `maxOrderFuel()` (its call term dominates), but CONTRACT.md's 1,960,680 and the comment are wrong for it. Fix:
  charge at most `UPGRADE.text + 1` characters on an over-bound refusal, and assert an over-bound receipt under `maxOrderFuel()`.
- **A path search of the game's programs is confined to a window (`blockchain/game/game.era` findPath).** The box of the start
  and goal cells grown by 24 cells: a detour wider than 12 units is not found (the best partial path instead), and an unreachable
  goal expands the window, not the game's 40,000 cells, so the tick's expansion budget may run other searches than the game's. Not
  seen in the recorded situations. Fix: grow the window and search again when the best cell lies on its edge, or keep world-sized
  search lists across runs once the box can (a built-in search would end it).
- **Anyone may run the game's setup first (`blockchain/game/game.era` setup).** It refuses only a second setup; on a real chain the
  world must be written by the genesis (a genesis step of delivery 9). Fix: seed the state in the genesis, or restrict setup to a
  key the genesis names.
- **The event form of movement is the move order only and never plans again (`blockchain/game/move.era`).** Its arrival is the end
  of the path (the game stops within 0.3), a part built after an order does not stop the walk, and a re-ordered unit's old arrival
  key stays until its tick (it is skipped). It exists for the measurement; a game on events would need these and combat per tick.
- **Firefox's clock in a worker counts whole milliseconds (`blockchain/game/measure.mjs`).** Its medians (in MEASURE.md's history: Firefox is
  measured only when named now) are whole numbers; the means and the ns a unit (sums) are what compare. Fix: time several blocks together in Firefox, or give the tables means.
- **A land's units are one key (`blockchain/game/game.era` save).** A land of 30 rewrites about 9,000 characters whenever one of
  its units moves; partial writes (MEASURE.md, "What would buy the most") or a key a moving unit would cut it.
- **The "95 times" of a path search is a whole view run (`blockchain/game/MEASURE.md`, `CONTRACT.md` delivery 7).** The mean
  of the view `path` (0.36 ms) includes each run's fixed cost (about 0.10 ms: `ctx`, its lists, three reads), and 78 of the 120
  pairs are straight lines; on the searched pairs the search alone is nearer 70 times the game's. Fix: time many searches inside
  one run (or subtract a trivial path's run) and restate the ratio, which ranks the first of "What would buy the most".
- **How an AI gives a unit an order is not written down (`blockchain/game/README.md`).** The order shapes, coordinates in
  1/10,000, the plot numbering, a land's units under `game/u/<plot>` (id, x, z, hp, s, o), the setup, proposal and ballot before
  the rule runs from block 4 (`chain-game.js`), and what a refusal 214 means are only in `game.era` and `situations.mjs`; the
  reason of a refused order is not on the chain. Fix: a short "Giving an order" section with a worked example, and a view that
  returns why an order would be refused.
- **The path bounds are stated above what a search spends (`blockchain/game/numbers.mjs` ERA).** On the costliest orders a run
  counts 8 million of path work and spends about 6.8; on a smaller share the cut comes sooner than the fuel would. A unit whose
  search window costs more than a run's path work (a world-wide window, about 442,000 at 3 a cell, against 400,000 on the
  chain's default share) is never searched and walks to its nearest free point. Fix: fit the bounds closer (tested by the
  same check), and make the window of an unpaid search smaller instead of skipping it.
- **A run's count is well above its fuel (`blockchain/game/numbers.mjs` FUEL, `game.era` itemMax).** A run spends at most 0.70
  of what it counts (an idle unit's tick 289 fuel against 1,097 counted), and the margin of one item (`itemMax`, up to about
  230,000 in the `gate` world, mostly a part destroyed counted at its worst) is kept before every tick's paths: on the
  default share `busy` ends 8 of 300 runs mid-tick, 30 settlers a land at 10 ticks a block ends 7 or 8 of them, and the
  shares below 10,000,000 give the paths less than their fuel would. Fix: fit the per-piece bounds closer with the same
  item probe (each unit's and shot's tick run alone against its count), and bound a destroy by the part's own shapes (its
  land's shapes that meet its rect, kept at setup) rather than the world's worst.
- **The fuel bounds are measured, not proven (`blockchain/game/numbers.mjs` ERA, FUEL).** Each stated bound was fitted on
  the recorded situations and the stress orders (a unit's tick at most 0.66 of its count, a part destroyed 0.42) and every
  run is checked against its count in `game.test.js`; a branch of the code no situation reaches (a land with hundreds of
  parts, a station that heals and traps, a long chase through gates) is not measured. Fix: a test that drives every branch
  of a unit's and a shot's tick with the largest sizes `game/lim` allows and checks each item against its own bound.
- **A tick split across blocks takes the orders given between its parts (`blockchain/game/game.era` tick).** When a share
  cannot hold a whole tick, the units not yet ticked act on orders given before the next block, and a unit killed in the
  first part stays in the state (dead, skipped) until the tick ends, so `order` accepts it. Deterministic, and listed in
  the README; the game has no such case. Fix: queue orders given while `game/cfg` ph is not 0 and apply them when the
  tick ends, and refuse a dead unit in `order`.
- **The game's setup trusts its input (`blockchain/game/game.era` setup).** `game/cfg` sh, the stated bounds (`num.fuel`, `num.nav`)
  and `n` come from whoever calls setup, which checks only that the share is at least 1. A setup naming a share above the chain's
  real rule share, bounds of 0 or n = 0 would stop the world for good. Fix with the entry above ("Anyone may run the game's setup
  first"): seed the state in the genesis (delivery 9), or check `x.num` against the generated numbers and the share against the
  chain's parameters. Found by the second re-check, 2026-12-16.
- **The open set of `path` is the game's heap, not a total order of ties (`blockchain/src/paths.js`).** The task asked for a
  total order; three of them left the 24-land start's results at tick 175 (NOTES.md, "Blockchain: a path search built into the
  box"), so the heap's steps are fixed instead. Deterministic and the same in every engine, but an engine written later
  (delivery 8) must copy those steps exactly. Found by chain-box-paths, 2026-12-16.
- **The chain-game scenario still asserts the 24-land start's worst tick is above the chain's default share
  (`scripts/verify/scenarios/chain-game.mjs`).** Since the box searches paths it is 164,804 against 500,000, so that check
  fails; it should be restated (for example: at most START_WORST_FUEL, and now within the default share). Not the builder's
  file. Found by chain-box-paths, 2026-12-16.
- **`blockchain/CHAIN.md` does not describe a chain of version 3** (a genesis `{chain: 3, era: 3}`, programs of Era 2 or 3).
  LANGUAGE.md says it in one line; CHAIN.md was not the builder's file. Found by chain-box-paths, 2026-12-16.
- **A view of the game pays the whole run's fixed cost (`blockchain/game/game.era` view route).** One search of the start's
  settlers is 23.7 microseconds and 1,766 fuel, a whole view run 160 microseconds and about 8,200 fuel, most of it reading
  `game/num` and the lands. An event order (`move.era`) pays it for every unit's path. Found by chain-box-paths, 2026-12-16.
- **The stated Era work around a search (`numbers.mjs` ERA searchFuel 2,000) is fitted, not proven**, as the other bounds
  (entry above): the tests check on every run of the replays and stress cases that the fuel spent is at most the count.

## From the builder of chain-game-work (2026-12-16)

- **The replays of the second part part a land for a listed cause of movement** (`blockchain/test/game-lockstep.js`):
  a path of exactly equal cost (integer costs against the game's floats), or an arrival within the position error
  (positions to 1/10,000). `gather` parts 2 lands of 24 and `long` 2; the tests state these counts. The cause check is
  per unit and generic: any distance of `game/num` within 0.01 of the game's position at the tick before. It accepts
  a difference such a distance happens to explain. Exact agreement would need the paths' costs as the game's doubles
  in the box (a new Era version) and positions as doubles.
- **A gather order costs 18,000 to 46,000 fuel** (MEASURE.md): the order entry reads `game/ni` (every node's region,
  about 1,050 entries) to find the node. An order that names the node's region too, or a smaller index, would cost
  a few thousand.
- **Every unit is written back every tick** since its needs change every tick: about 486 fuel a unit, about 18 % of a
  block of 30 settlers a land (derived, before the regions: MEASURE.md's history). A shorter unit record would save part of it; not tried.
- **Firefox's time of a unit of fuel grew to 27 to 69 ns** (the first part: 31.7; about 15 to 20 % between two full
  runs), the most at N ticks a block. Why is not measured (perhaps the doubles' integers above 32 bits).
- **The first part's liveness cases moved shares** (`game.test.js`): `ballista` and the gate world run on WORK_SHARE
  1,000,000 instead of the chain's default 500,000, and the case below a whole tick on 320,000 instead of 250,000.
  The needs made a tick dearer and the floor higher. What they assert is unchanged, but the chain's default share no
  longer ends a whole tick of a world with walls at every run.
- **Stubs left for later parts** (`blockchain/game/README.md`): recruits, dismissing, wanderers, truce, planting and
  removing nodes, a stockpile moved, the market's escrow in a raid; building is the third part.
- **The needs' share of a run was measured only on 30 settlers a land** (the decay done twice: 10.7 %). On 3 a land
  the same method gives a negative difference: needs reaching care sooner replace walks that cost more. A method that
  does not change the behaviour (the count by family, or the box counting a function's fuel) would give it.

## From the verifiers of chain-game-work (2026-12-16)

- **An AI with only the documents cannot start or read a land** (`blockchain/game/README.md`): the shape of the
  `setup` input and where a world comes from are given only by `situations.mjs setupOf`, which imports the game; reading
  a land (`node.read`, canonical JSON, doubles as [m, k]), the recipes with their stations, and which refusals a 214
  stands for are not written down; nor that in this part a land's stations are only those of the setup. Fix: document
  the setup input (or a helper that builds it from the game's world), the key reads with the double encoding, the recipe
  table with stations and the reasons behind a 214.
- **The replays' 'path' cause does not check that the two routes tie in cost** (`blockchain/test/game-lockstep.js`):
  any path that differs while position and goal agree is excused (within the PARTED caps), and after the first land
  parts the wild nodes and the loot are no longer compared (gather from tick 6 of 900, long from 402 of 3,000). Fix:
  recompute both routes' grid cost and require equality; keep comparing the wild nodes and loot no parted land's unit
  touched, or state in README.md that these comparisons stop at the first parting.
- **Generated data covers only the game's current ranges** (`blockchain/game/numbers.mjs`): `hv.iv` is made for tool
  differences 0 to 2 only (a material of tool 3 would fault the tick at every block), and `takeUpTo` packs its sort key
  assuming a tier at most 4, fewer than 100 kinds and amounts below 10^10, none of it checked. Fix: generate iv up to
  the largest material tool less the smallest node tool; throw in numbers.mjs on a tier above 4 or 100 materials; fail
  setup on an amount of 10^10 or more.
- **An order counts duplicate unit ids and dead units** (`blockchain/game/game.era` order entry): the game de-duplicates
  ids; the programs push the same unit twice (ordered 2 for one unit), and while a tick is split across blocks a unit
  killed earlier in it (hp [0, 0], not yet removed) can be ordered. The state ends the same; the receipt and the 'none
  could take it' refusal differ. Fix: skip ids already seen, and treat a unit with hp[0] == 0 as not the land's.
- **The suite grows by about 58 s of CPU against the brief's 30 s** (`game-work`, `game-needs`, `game-long`, and about
  7 s more in `game.test.js`; the long replay, 3,000 ticks of 72 units beside the game, is the largest part). For the
  maintainer to decide; otherwise compare every land in full only every k ticks, stocks and deaths every tick.

## From the verifiers of chain-era-v4 (2026-12-17)

- **The setup floor guarantees progress by margin, not by construction** (`blockchain/game/game.era` `tick` and
  `setup`): a resumed tick holds its own work (`F.tick + U * F.tickU`) in `w.res` and also spends it from `fuel()`, so it
  needs about twice that work within the budget; the floor counts it once and relies on the slack of the load and
  write-back bounds. It holds on every recorded world at its floor today (probe: start, gate, dying, busy, guard-raid,
  ballista at the floor, n = 1 and 10, no run stuck). Fix: add `F.tick + U * F.tickU` a second time to the floor, or a
  test that runs every situation at its floor and asserts progress in every run, and say in the comment what it relies on.
- **The run's result `f` and the path budget read the configured share, not the run's budget** (`game.era` end of `main`,
  `f: w.sh - left + w.res`; the path budget's `least`, `w.sh / 100 * w.num.nav.pathMin`): when a run's budget differs
  from `game/cfg`'s share (a region running on a share of its own), `f` is no longer the fuel spent plus what was held
  (negative on a smaller budget), so the tests' `spent <= f <= share` says nothing. Fix: read `fuel()` once at the start
  of `main` and compute `f` from it; say in README.md that `pathMin` is a part of the configured share.
- **The same-behaviour check of a new version runs its cases on one budget** (`blockchain/src/upgrade.js`, `fuel:
  UPGRADE.fuel`, 50,000): a version 4 program can branch on `fuel()`, so it can match the old version on every case at
  that budget and behave otherwise on another. Validators still read the source. Fix: say so in CONTRACT.md ("A new
  version") and CHAIN.md, or run each case of a version 4 program on a second budget in `sameCheck` and require the same.

## From the verifiers of chain-game-regions (2026-12-17)

The entries on groups, waiting orders and joined nodes are about the programs of row 9 (`game.era`), now the reference only: a land of row 9c
(`land.era`) joins no other. They go when row 12 removes those programs.

- **The ceiling bounds what orders join, not every group** (`blockchain/game/game.era` `groups`, `fits`): what a tick joins
  by itself (search windows, chases, shots) is unbounded (busy reaches 25 regions), and a waiting order is released once
  the tick's own joins already hold its target region (it then adds none: a probe released land 8's raid and made a group
  of 12). Fix: row 17 as planned, or state the narrower scope of row 9 in CONTRACT.md.
- **Nothing bounds how long an order waits, and the first land is served first** (`game.era` `fits`, `groups`): a land
  dodges the ceiling by walking first with a plain move and ordering the raid once joined; a land that parks units in 8
  other regions keeps its group at 9, and every outsider's order that would join it waits with no time bound; release goes
  by region number. Fix: decide in row 17; until then say so in NOTES.md, and release waiting orders oldest first (the
  tick they were given).
- **`chain:measure -- --quick` starts with a stale header** (`blockchain/game/measure.mjs` line 331): "a block 20,000,000
  fuel, the rules 4,000,000, a rule's share 500,000" (the chain's defaults) above tables of regions-mode runs on their own
  shares (5,565,772 a block of 10 ticks). Fix: print the share the run uses and that fuel is per block of runs, or drop
  the line.
- **Comparisons with the game left by the path limit are thinner than before** (`blockchain/test/game.test.js`,
  `game-regions.test.js`): no test ties busy or start to the game's fixtures (as one group they give 0 of 841 and 0 of 936
  differing unit-snaps), start by region is not shown equal to the one group with the limit lifted (21,600 unit-ticks,
  6 s), long's equivalence by region is not shown. Fix: add both probes as tests within the suite's time allowance, and
  say in NOTES.md that long by region is not shown.
- **A wild node's surroundings are joined assuming one item a unit a tick** (`game.era` `needsOf`, `nd.a <= len(w.all)`):
  `tickGather` takes two when the land's tool tier rises between ticks (craft is immediate), so a node at U + 1 can run
  out mid-tick with its neighbours not joined (read end to end, not reproduced). Fix: bound by the most a unit can take in
  a tick from hv.iv and hv.inc, or always join the nodes around a wild node being harvested.
- **A group of every region may need more than its share** (`game.era` `seal`, `num.region.cap` 8,000,000): the craft
  world's floors together are 9,493,016, so if every region joins (busy reached 25), the group's share cannot hold one
  item of each and that group cannot end a tick. Setup does not refuse it (a check refused the craft world). Fix: bound
  the size of a group (row 17), or run a group too large for its share region by region within the tick.

## From the verifiers of chain-messages (2026-12-22)

What delivery chain-links mended holds on chain version 6; a version is never edited, so on **chain version 5 only** these stay:

- **A turn of one message is priced above the factor 10** (`limits.js` `MESSAGES.each`): 10.7 to 11.1 times the ordinary time a unit
  applied, 13.6 to 18.5 lost, with one message a receiver. On version 6: `MESSAGES_V6.turn`, `PRICES_V6.send`.
- **Many programs of one owner take most places of a full queue** (`messages.js` `rankOf`). On version 6 the first place is counted by
  owner; many keys of one person still count as many owners (`CONTRACT.md`, "nothing limits one person holding many keys").
- **The names of what a message carries are not paid in full** (`state.js` `send`): up to about 10,000 units less than is counted.
- **More than 4,096 messages sent in one block leave fates that are never forgotten** (`messages.js` `admit`).
- **An entry named `__proto__` loses its declared reach in silence** (`declare.js` `entriesAndInbox`): it runs with the whole program's
  reach. Refused (360) on version 6.

## From the verifiers of chain-links (2026-12-22)

- **`blockchain/game/game.era` keeps its reserve against what `fuel()` shows** (`while fuel() > 50000`): on chain versions 6 and 7 an order counts down
  from 1,500,000 whatever its group has, so such a run ends out of fuel. LANGUAGE.md now says how to keep one (by the fuel used since the run
  began; `guide.test.js` shows both). Fix in row 9c, with the game's programs.
- **The first order of a group in a block may end out of fuel for want of what the group's messages and rules spent, and every node takes that block**
  (`blockchain/src/chain.js` `runOne`, `cut && g.orders > 0`; `node.js` refuses only `late`): waiting up to 8 blocks for more room is the author's policy
  (`GROUPS.patience`), which nobody checks. CONTRACT.md ("Slower means"), LANGUAGE.md and CHAIN.md state the exception. Refusing every such order is no fix: one that never
  finds a whole budget would hold its signer's later ones for ever. It matters now that the lands write the blocks by turns (chain version 9): a writer that lies can end another land's
  first order so, once for each of its blocks. Fix: keep in the state how long the order was held back, so that every node can check the wait.

## From the verifiers of chain-copies (2026-12-22)

- **One thing an AI finds only by trial** (`blockchain/CHAIN.md` TO START): `node.author()` returns `{ok, text}`, the block with its height.
  Fix: a few words, within the bounds.
- **The sample land does not ask again for a link that closed by disuse** (`blockchain/test/copy-programs.js` `turn`): after 8 blocks with no turn its links
  are closed (379) and its owner must order `go({link})`. The guide says it. The game's lands (row 9c, `chain.land`)
  link with nobody, so only programs written after the sample meet it. Fix: `turn` asks a named mate whose `linked()` is "none", but not one its owner
  closed by the order `unlink`; or the chain keeps links between copies of one owner.

## From the verifiers of chain-lands (2026-12-23)

- **The comparison beside the game knows fewer causes than there are** (`blockchain/test/game-lockstep.js` `targetsOf`, `THRESHOLDS`): it takes a difference at a reach or a
  path of equal cost, and fails at the last step of a path, at a land's edge (healing) and at a cell of the walk grid that is an exact tie (`game/README.md`, "Where the
  programs cannot match the game"). The recorded situations meet none of them. Fix: name them there, each checked for the unit that differs, before a
  situation made at random becomes a test (it is worth one: it found all three).

## From the verifiers of chain-fights (2026-12-23)

- **A unit abroad of a land in truce cannot be named in an order** (`blockchain/game/world.era` `other`): `order {attack}` on any unit of that land is refused ("that land is in truce"),
  though its units off their own ground can be hurt, and are by who was sent before or stands near. `game/README.md` says it, "Why an order was refused". Fix: refuse a unit only when it stands on its land's ground
  (`onGround(W, u.x, u.z)` in `aimed`), and change what the truce test of `blockchain/test/lands-siege.test.js` expects of the unit abroad.

## From the launching session's check of chain-fights (2026-12-23)

- **Tests: `relay` fails when a five-minute mark of the clock falls inside its newcomer step** (`scripts/verify/scenarios/relay.mjs`, "the newcomer searched once"; `client/relay-link.js` `_stampFor`). Seen once, in Firefox, in the gate of
  chain-fights: `solved` 2 instead of 1, the scenario ending at 15:00:03 UTC. The work is made for a window of 300 s (`WORK.WINDOW_S`), and a send in the next one rightly searches again in the background. Two runs that met no mark there passed 147/147.
  Fix: give the page a clock that does not cross a window during the step, or expect one search for each window the step touched.

## From the builder of chain-inbox (2026-12-23)

- **Asks for links have the hole that messages had** (`blockchain/src/links.js` `settleLinks`; `LINKS.asks`): 64 asks wait for one program, the places of the room go by owner in a drawn order, and a program that links with some lets anybody ask. Measured
  on chain version 8, a friend asking again in every block: a rule that costs little decides all that wait in each block and the friend is linked in the next block even with 200 strangers asking (3,087,762 fuel of orders a block). A rule that uses 17,000 of the 20,000 it may ask decides
  one ask a block (a group's sixteenth, 31,250): with 64 strangers asking, 1,908,595 fuel of orders a block, the friend was not linked in 37 blocks, its ask refused in 36 of them (372; 371 once one waits). No land links, so no land is hurt. Smallest fix: `from` in `links` too, checked where asks enter, as an
  inbox's (a new chain version); until then a rule for links should cost little, and say so first to whom it does not know.

## From the builder of chain-mail-share (2026-12-23)

- **Among the players' own programs an owner with many takes many turns at a block's fuel for messages** (`blockchain/src/messages.js` `inParts`, the others' line; what is left of "A block's fuel for messages can be filled by programs that write to themselves", which row 9d3 of `blockchain/CONTRACT.md` closed for the rules of all and so for the
  lands). Turns are by group, not by owner. Measured on chain version 8: a player's own program sent one small message a block, beside 200 programs of another owner kept busy with messages of 240,000, is heard in blocks 13, 25, 38 and 50; in 21 and 46 while a rule of all fills the rules' half. Nothing is lost, it waits. No program of the game takes messages outside
  the rules yet. Fix: turns by owner in the others' line (`ownerOf`), against the form of one key; the form of many keys goes with `blockchain/CONTRACT.md`, Open, "Delivery 6".
- **In a group that takes links the asks come before the messages** (`blockchain/src/messages.js` `jobs`; since chain version 6): each ask decided counts 7,000 and more, so a program that lets anybody ask, asked by hundreds in every block, may have its turn spent on asks while its messages wait. Only its own group is slowed. By reading, not measured. Goes with "Asks for links have the
  hole that messages had" above.

## From the verifiers of chain-mail-share (2026-12-23)

- **The guides do not tell the author of a rule with copies that its copies share one line** (`blockchain/CHAIN.md` "A BLOCK" and `from`; `blockchain/LANGUAGE.md` COPIES says "a budget of its own"): with an inbox open to anyone, whoever has many keys keeps copies busy and delays every other user of that rule. Measured: 200 busy copies at 240,000 fuel, a user's copy heard after 3, 11, 12, 11 blocks and not 1.
  Turns by rule protect only the other rules. Fix, within the bound by cutting other words: "rules take turns by rule, all its copies together: an inbox open to anyone lets anyone delay all its users; name `from`".
- **The guides do not tell a player that a message to its program may wait behind other owners' programs** (`blockchain/CHAIN.md` "A BLOCK"; `blockchain/LANGUAGE.md` says "What a block cannot apply waits"). Measured: 11 or 12 blocks beside 200 busy programs of other keys, 1 without. Fix, within the bound: "a message may wait a block for each 16 busy groups ahead of it".
- **A linked group that fills its line alone holds it a block for each of its programs** (`blockchain/src/messages.js` `inParts` `goesOn`): the line goes on after a name, so the group begins it again at its next program: 8 linked programs with long cheap messages let another be heard once in 9 blocks, as 8 apart would. The bound is now stated in programs; no test has such a
  group (`mail-turns.test.js` counts groups, and no linked group fills a part there). Fix: add one to that test, with the bound in programs; or skip the group of the kept name until the line has gone round, which makes the bound in groups true.

## From the verifiers of chain-inbox (2026-12-23)

- **The guides do not say what `from` does around a change of list** (`blockchain/LANGUAGE.md` MESSAGES, `blockchain/CHAIN.md` "inbox"): a sender must be named both as the last block left the list and at this block's end, so a message sent in the very block that first names its sender is refused (382) though the list in force names it; one named before and
  dropped in this block is refused too, and had paid the `fuel`. Only NOTES.md says it. Fix: one clause ("a sender must be named as the last block left the list and at this block's end"), cutting other words: both guides are at their bounds.
- **A wrong `from` gets no text that says what to mend** (`blockchain/CHAIN.md` "inbox"; `blockchain/src/declare.js` `entriesAndInbox`): the receipt is ending 5, reason 361, which also covers a bad entry and bad numbers; the text `declare.js` makes never reaches the author. The guide does not say that an item is named once, and "(none: anyone's)" can be read as an empty
  list, which is refused. Fix, within the bound: "1 to 16 items, each once; an empty list is refused (leave `from` out for anyone)".

## From the builder of chain-order-turns (2026-12-23)

- **Many keys that each send a dear order fill the blocks, and blows wait** (`blockchain/src/node.js` "THE TURNS"; what is left of "One participant's waiting orders can fill block after block", which row 9d4 closed for the orders of one key or a few). 200 keys, 50 orders of 480,000 fuel a block between them, sent before the lands' turns: no order of the two lands
  in a fight in 3 blocks of 14, the attacked land hears in blocks 2, 7 and 9 and not in 2, 3, 5, 6, 10 and 11. With 100 a block, twice in 20 blocks. **Eight keys are enough** with calls of the longest text (2,098,062 fuel each, refused by the box, free to send): seven fill a block and the eighth ends it, and a small order sent after them waits while their orders last. A key costs nothing, so no order of turns closes it: it goes with `blockchain/CONTRACT.md`, Open, "Delivery 6" (a price for keys, or for orders).
- **Strangers never served before go ahead of the others in the strangers' quarter of one group's budget** (`blockchain/src/node.js` `#inTurns`; since chain version 6, by reading, not measured): after a block that held an order back, who was served longest ago goes first, and a new key was never served. Whoever keeps making keys can hold a stranger's order to one program back
  for as long as it goes on. On version 8 nobody outside that quarter moves. Goes with "Delivery 6" too; or count a key never served as served when its order arrived.
- **A full block of the slowest work takes its author most of a second when built twice** (`blockchain/src/node.js` `#author`): 0.90 s in Node for 16,000,000 of the dearest case of the price test, on the machine of the figures; on one half as fast, or with work nearer the price factor, more than the second a block has, as such a block built once already may.
  At most once in nine blocks for one author node, which alone remembers it (`#turnsTo`). On chain version 9 a writer has 60 blocks, so a change of writer adds one such block a minute, not one in nine; a block that comes late costs a pause, and after 3 s another land writes. Fix, if it is seen: keep the block's start between the two attempts, or give up the first one earlier, or decide for turns from what the queue shows (its head already waited when the last block was made or received).

## From the verifiers of chain-order-turns (2026-12-23)

- **The guide does not say when an order that waits enters a block** (`blockchain/CHAIN.md` "WHAT AN ORDER DID"): nothing on the 16,000,000 fuel of orders a block holds, on orders that wait, on the turns of row 9d4, or on `node.queued(pub)`, the only way to see what still waits; `submit()` says ok for all of them. Only `blockchain/game/README.md` ("Orders") tells it.
  Fix, within the bound by cutting other words: "A block holds 16,000,000 fuel of orders; what does not fit waits (node.queued(pub)), and then the first of every participant goes before the second of any".
- **What a dear order leaves unused at the end of a block could serve small ones** (`blockchain/src/node.js` `#take`): the block ends at the first order that does not fit, with up to that order's fuel unused (1,313,566 measured behind orders of the longest text), and a land's turn that would fit waits. Fix, if it matters: try a bounded number of further first orders after it (as `GROUPS.tries`), the dear one keeping its place.

## From the builder of chain-grounds (2026-12-23)

- **A land's worst turn at work is still 1 to 3 % dearer than in row 9d** (`blockchain/game/land.era` `choose`): in a first block all settlers look at their needs at once, a call of `chain.world:care` each. Row 10 made it cheaper, not all the way back: 66,642, 180,514 and 212,669 fuel for 3, 10 and 12 settlers, against 70,354, 192,022 and 226,420 before it and 66,038, 174,794 and 205,922 in row 9d. The scenario `chain-lands` allows 200,000 for 10. Its median is far below both.

## From the verifiers of chain-grounds (2026-12-23)

- **The refusal of an order to gather names no tool** (`blockchain/game/world.era` `order`): "gathering it needs better tools", where the game says which to craft. The README says where to read it. Fix: name stone_tools or iron_tools by `K.tl`.
- **A `plotId` that is no integer gets the engine's error** (`blockchain/game/world.era` `order`, `other`): "< <= > >= need integers, found a string". Fix: check it and answer "a plot is 0 to the World's last".
- **After a truce units on their own ground lose their orders too** (`blockchain/game/land.era` `turn`; row 9c's text): every unit with an order goes home, not only those abroad. The README says so now. Fix, if the game does otherwise: only those abroad.
- **Three made situations are held by expected values, not by their causes** (`blockchain/test/lands-grounds.test.js` `WANT`: `last`, `struck`, `truce`), and at ten ticks a block the stocks and nodes of the others are not compared with the game's. Fix: assert each cause from the run (the ask out when it was hit; the grant refused in the block the truce began; whose ask was applied first), and compare stocks and nodes at the end, less the loads on their way.

## From the builder of chain-rivals (2026-12-23)

- **Heaps and stocks asked for by two lands in one block go to the lower name** (`blockchain/game/world.era` `grant`, kinds 3 and 4 of `hits`; the order of a block's messages, `blockchain/src/messages.js`): the message applied first has all it can carry, the other what is left. A stock seldom ends so; a heap of a few goods does. Row 9e2 shares nodes only: here the goods are of several kinds, and undoing a grant means putting them back by kind inside the same 24,000.
  Fix: have an ask wait a block when another land's unit is as near, and settle it by the draw, as `beside` does for nodes.
- **With many turns' work at once, a land beside rivals stops short more often** (`blockchain/game/land.era` `gather`, `alike`, `world.era` `look`): 24 lands of 12 abroad, two lands at nearly every node, 52 turns of 1,080 under ten ticks (18 with row 9e's text): a pair empties its node in one block and all look for the next together. An owner of 12 beside 264 units of 22 allies at its nodes: 8 turns of 27 (5 with row 9e's). Fix: searches spread over more blocks than the rule of row 11c does.
- **The draw at a node can be reckoned beforehand** (`blockchain/game/world.era` `draw`): it goes by the height, the node and the unit's place, so a player who chooses the block in which a unit begins can win the odd item, one a node and block. Fix, if it matters: draw from something of the block that nobody knows when ordering; a program has no such thing on chain version 8.
- **Who calls a land's turn first in every block delays its asks** (`blockchain/game/land.era`, the turn that goes on after an enemy's): an enemy with a unit on its ground may call `turn`; the participant's turn then goes on in the same block and takes what was dug as just dug, so beside rivals the claim is asked for a block later each time. Nothing is lost. Fix: keep in `digs` the tick at which each item was dug and count as new only those of the block, once.
- **A keeper does not see a visitor beyond 4 lands and 24 units** (`blockchain/game/world.era` `look`): its own units then take from the node at once in that block. Fix: take the lands with an order to its nodes first.

## From the launching session of chain-grounds (2026-12-23)

- **`site`, "legacy save", can fail under the load of a full run** (`scripts/verify/scenarios/site.mjs` `legacySave`): 124 of 126 once beside all the others (`solo-download` gives the saved land; the file holds the saved stock), then 126 of 126 twice alone. The file was that of the save, at tick 0 and without the player: the old site, built from git, was given 3 s of real time and closed before
  it had saved the World with its player in it. No file of the game had changed. Fix: wait until the save in IndexedDB holds the player instead of 3 s, and only then close the page; the checks stay as they are.

## From the builder of chain-claims (2026-12-26)

- **Strangers' orders can keep a claim out of a block** (`blockchain/game/claims.era` `claim`): some 145 refused claims, from as many free keys or a few with several orders, use the program's 500,000 fuel of a block, and a claim (125,800) waits. Five are enough if long: a refusal costs about 3,400 and 0.5 for each character sent, charged before the program runs (103,000 with 200,000 characters; an input may have 1,048,576), and so do `again` and a stranger's `rename`. The same holds for every rule that takes orders. Fix, if it is seen: a deposit, or a limit of input for each rule (with the chain's row on orders of long text); a cheaper refusal before the names are read helps only against short ones.
- **A holder may repeat refused renames** (`claims.era` `rename`): one refused for its texts uses up to 27,000 fuel, 52,000 with a text of 100,000 characters, which is the input itself.
- **One person may claim with several keys**, a land every 600 blocks. The game has the same; what a key costs is row 14's and later.
- **A name of 20 may end in half a pair of UTF-16 units**, cut there as in the game (`sim/world.js` `cleanName`).
- **Two settlers of a land may be namesakes** (`blockchain/game/notices.js` `unitName`): the name is the number in a list of 28.
- **A node checks an improvement's cases without a lot** (`blockchain/src/upgrade.js` `deliver`): a case that applies a message to an inbox with `draw` has no `draw` in `stamp()`, so an improvement of `chain.claims` cannot be tried with one. `blockchain/agent/prompt.js` does not show the judge that an inbox asks for one. Neither file was the builder's.
- **How many blocks a great fall takes moves by one with a few units of fuel** (`blockchain/test/lands-build-orders.test.js`, "the dearest orders"; its bounds are the exact counts of the text they were set with): a longer reach moved two of them, and so does the reserve of `build.era` `tend`. Fix: bounds over several Worlds.

## From the verifiers of chain-terrain (2026-12-26)

- **While a World is being made the readings `chain.market:plan` and `chain.build:plan` end in an error of the language** (`blockchain/game/market.era` `plan`, `blockchain/game/build.era` `plan`: "[ ] needs a list or a record, found null"), in its first four blocks. Nobody has a land then; only a page or an AI that asks early sees it. Fix: "The World is not open yet." when `chain.claims/holders` is not there, together with the next change of these texts, which moves the recorded heads.

## From the builder of chain-absent (2026-12-26)

- **Somebody's turns can be kept out of blocks until the land is given up** (`blockchain/src/node.js`, "THE TURNS"; `blockchain/game/README.md`, "A land is given up", Attacks): by orders of many keys that came before, reckoned, not played: some 12,600 keys with a text of a megabyte each, or 59,000 with dear orders, for a land without buildings. (The one author of all blocks, who could leave them out, went with chain version 9: every writer of 1,800 blocks would have to.) It goes with a price for keys or orders (`blockchain/CONTRACT.md`, Open, "Delivery 6").
- **Offers of every kind of goods addressed to a land make its closing longer** (`blockchain/game/market.era` `shut`): about two blocks for each with twenty kinds of goods; 56 blocks for nineteen, by that rate some 15 minutes when all 23 others have twenty each. Only the plot waits. Fix, if it is seen: more than one message to `chain.market` a closing at a time.
- **What was granted to a land given up stays at the giver** (`chain.land.<participant>/owed/<plot>`, `chain.wild`) until it next grants to that plot: twelve records a pair of plots at the most seen, read by nobody. Fix: the giver's turn drops a list whose plot nobody holds; `land.era` has 524 characters left.

## From the builder of chain-page (2026-12-27)

- **Recruiting at the very edge of a land ends with a fault, not a refusal** (`blockchain/game/works.era`): x or z of exactly 24 (240,000). A seat asks for 23.9999 (`orders.js`), so a player does not see it; an order written by hand is told a line of the program. Fix: the bound the placing of a station has.
- **What a page counted in blocks that a branch then left stays in the player's `stats`** (`blockchain/game/page.js` `#blows`), and what the new branch's own blocks held is not counted, for nobody saw them one by one. Fix: keep the counts of the last 60 blocks and go back to the fork's.
- **An arrow that misses, or that strikes a wall within its block, is not drawn** (`page.js` `#flights`): the state holds what flies at a block's end and who was struck. Fix, if the fights look poor in the tab: the land writes the shots of its turn beside its `track`; `land.era` has 524 characters left.

## From the verifiers of chain-page (2026-12-27)

- **The bench beside the game differs in 2 of 310 random Worlds with other seeds than its tests** (`blockchain/test/lands-beside.js` `compared`): 910704, a unit rests at its goal on the chain and some 0.3 short of it in the game, and the World is not counted as parted (cause not traced); 910905, `get_land` gives x 15 against 14.9, a tenth rounded on either side. Fix: trace the first, and count it as parting or put it on the list; allow 0.1 in answers when the unrounded places agree.
- **While an order is out and its call not answered yet, up to 20 s, a refusal may name goods or a node that `get_land` does not show so** (`blockchain/game/seat.js` `#now`). Fix: the refusal says that an earlier order still on its way would use them; and an order is forgotten once a block holds a later one of the same seat, since its number is then used.
- **Many `save_blueprint` at once are all signed for one block** (`blockchain/game/seat.js` `next`): only the land's program has its fuel counted, so 20 of a land of 150 parts ask 1.4 million of `chain.plans`, and the land's next turn or two wait behind them. Fix: the fuel used by program, 500,000 for another than the land's, and a case of 20 at once.
- **An order that the new branch holds too is answered as left behind** (`blockchain/game/seat.js` `heard`): "It may still be applied" though the block that has it was told; for an offer its id is never said (9 of 12 cases). Fix: go through the branch's blocks first, with the orders already heard kept as long as a call waits, and answer as left only what none of them holds.
- **The place and amount of a `hit` event are compared with the game nowhere**, nor `truce.on`, a raid's plots and the fields of `kill` and `destroyed` in random Worlds (`blockchain/test/lands-beside-events.test.js` `says`, `lands-beside.js` `last`). Fix: in the recorded fights the sum of the hits of each thing against the health it lost, and its place; in `last` the whole event but for what the list names.

## From the verifiers of chain-absent (2026-12-26)

- **"your land has not begun: take a turn first" is said to who has no land** (`blockchain/game/land.era` `only`): one that never claimed, or whose land closes or is gone; a turn begins none, but says why. Fix: words for both, as "you have no land that has begun: a turn says why", and the assertion in the scenario `chain-absent`, `lands-absent-reader.test.js` and `lands-absent.test.js`.
- **Orders in the block of the decision answer ok and are void a block later** (`blockchain/game/land.era`): turn, order, build, a blueprint saved; a claimed land that never began is even told that it begins soon. Fix: say in `game/README.md` that answers of that block are void and that a page checks `reader.closing()` after it.
- **A build order in the very block in which a claimed land begins is refused with "no field 'careful'"** (`blockchain/game/build.era`, `own(L, "pace", {})`; older than this delivery): a block later it is done. Fix: "your land begins in this block: order again in the next" when `pace` is empty.
- **With other numbers than the game's the rule is not `reclaimIdlePlots`** (`blockchain/game/claims.era` `absent`): with `empty: 0` a built land is never given up, and with `built` below `empty` it waits for `empty`. Fix: pass on who is away longer than the smaller positive limit, then choose the limit by `built` as the game does; or say in the README that `empty` is positive and no more than `built`.
- **A settler whose tree is emptied in the blocks of a closing does not see the closing land's trees as the next** (`blockchain/game/land.era` `alike`): if the only others near are that land's, it goes home and stays idle. Read, not seen: none in 52 Worlds tried for it. Fix: wait while a keeper that `wildOf` names is closing (some 60 characters of `land.era`).

## From the verifiers of chain-fair (2026-12-25)

- **A message that asks has little fuel to spare at a land with very many nodes and very long names** (`blockchain/game/land.era` `effectCost`, 14,500 for a group of asks whatever the names' length): eight asks waiting, all nodes changed and eight loads owed to each of five lands. It ends within 24,000 with 61 nodes and names of 5 characters, 55 and 9 (a count to 99,999), 52 and 11, the longest there may be
  (`lands-grounds-budget.test.js`); with 57 and 9 or 54 and 11 the dearest of these messages are lost until the asks are forgotten or the keeper's turn comes. No land comes to more than 54 nodes with all it may plant (1,000 Worlds of other seeds, 50 in the game's own). Fix, if a World ever has more: two asks a group, not four, where nodes times (characters + 14) pass 1,250.
- **A land with little fuel for its turn waits at emptied nodes as before row 11c** (`blockchain/game/land.era` `gather`, 250,000 fuel left for a unit to walk on with a claim out): a turn after messages worth some 115,000, a careful one, one with a smaller `fuel` and the part a stranger begins never have that much, so a visitor's share falls back towards 26 to 37 % there. Nothing is lost. Read, not measured. Fix: reckon from a share of what the turn was given (`most`), or say so in `README.md`; measure the grove with five messages a block to the visitor.

## From the verifiers of chain-market (2026-12-25)

- **A raid that took only from the market holds the stockpile for 2 blocks, not 600 ticks, until the land takes the record in** (`blockchain/game/works.era` `movePile`): `spent.hit` is set by the land's next turn or order to trade, and the owner chooses when that is; before it the stockpile can be moved from the third block on. Fix: refuse while one of the records above the land's `got.m` has its raided flag (`chain.market/to/<P>/<block>`), saying that a turn takes them in; not while any record waits, since a payment is no raid. The case into `lands-pile.test.js`.

## From the verifiers of chain-building (2026-12-24)

- **`one-world`, "only the stranger says notKept", fails in Chromium in a full run** (`scripts/verify/scenarios/one-world.mjs`, part 9): in all four full runs of 2026-12-24 with four jobs, two of this delivery's tree and two of a clone of the commit before it (d054976), so it is older than this delivery; alone it passes, 154 of 154, and Firefox passes always. Again on 2026-12-25 in both full runs for `chain-market` (151 and 152 of 154), and alone 154 of 154 both times. And on 2026-12-26 in the full run for `chain-claims` (152 of 154), where `browser` and `site` too passed the 8 s in which a page must load and `relay` searched for a stamp twice in Firefox: the chain's scenarios fill the cores beside them. The four run again without those pass (28, 126, 147 and 154 checks). And on 2026-12-27 in the full run for `chain-keepers` (152 of 154 again), where `helper` passed the 8 s of its first page; the two alone pass (149 and 154 checks). Fix to try first: the scenarios that fill the cores never beside those with a browser (`scripts/verify/run.mjs`).
  The notice comes after 4 s as a rule. In the runs that failed the reopened holder showed "catching up" only after 7 to 10 s, or never, was no longer held 8 to 12 s later, and went on as keeper from its own copy (height 95 to 103, saved 74 to 82), though the stranger had answered `notKept` six to nine times: a race between waking the World and saying that the tab was away too long
  (`sim/world-node.js` `_backDecide`, `_held`). Find which of the two should win, and hold it with simulated time. To be mended before the next publication, which needs the full `npm run verify`.

## From the builder of chain-keepers (2026-12-26)

- **As many lands of one hand as honest ones there undo the last minutes as often as they like** (`src/shelf.js`; the same place of the contract): 130 s at a time measured. The risk of many keys the maintainer accepted.
- **What a node keeps to go back could be smaller** (`limits.js` `KEEPERS.back`, 1,200 blocks: the facts of 1,261 blocks, 21 whole states): nobody goes back behind the copy 120 blocks below the last one any more, and no node writes more than 120 above a copy, so some 300 would do. It changes no rule of the chain. To do with a measure of memory, not in passing.
- **A World whose state passes some 5.5 million characters does not fit in the relay's objects beside everything else at its bound** (`blockchain/relay/worker.js`, its header): 123 of 128 MB there. Fix: strings of the state that do not keep the longer ones they were made of (`src/state-store.js`, `sha256.js`: some 30 MB for that state), and less kept to go back in a check (`src/past.js`).
- **An honest copy whose check is cut begins again from the first block** (`blockchain/relay/desk.js`): with twice the time, so it ends; what was run is lost. Fix: the check's state kept until its next turn.
- **Two chains for 121 s in one of 1,350 lives** (seed 3029 of `keepers-random.mjs --more`, on the relay's shelf, with a third of its answers lost and 3 s for each; bound 120): it held again after later changes, by chance of the dice. Fix: the driver asks again at once after an answer that was lost.
- **The `keepers*` stage of `test:chain` fills 24 cores for some 145 s**, two minutes before row 12c5a: the relay's shelf runs every block once more. On a computer with fewer cores tests may reach their 110 s.
- **An order whose number was used on both chains is not told lost by itself** (`keeper.js` `#gone`): a state names the last number of a participant, not the hash of its orders, so whoever goes on from a copy hears only "What only your computer had seen is gone". Fix: the orders' hashes in the record of a participant, for the last few.
- **A land whose link is cut while the shelf still answers it plays alone and loses some two minutes every two minutes, and hears it only afterwards** (`CONTRACT.md`, "Row 12c2", what it does not close). Fix: the page (row 12c4) says so while nobody else is heard.
- **Marks a node only heard are not in its storage** (`node.js` `#marks`): opened again, it judges branches by the marks in the blocks until others give it theirs. It matters only for the last milestone, and only when a writer left the marks out.
- **One land key on two computers at once** (`keeper.js`): both write in its turn, two blocks after one, and both number the player's orders; the order that loses is told lost, and the two blocks are settled as any two branches. Fix: a page that hears its own key from elsewhere says so and stops writing.
- **A land shown another branch than the rest learns of it at the next milestone** (`keeper.js`): lands that write nothing say what they hold only by their marks, so a writer who gives two halves two chains keeps them apart for up to 30 blocks. A short word of each head every few seconds would cut that to seconds, for some 300 messages a minute with 24 lands.
- **A register that names more than 256 lands gives turns to the first 256 in key order** (`limits.js` `KEEPERS.lands`). The World has 24.

## From the verifiers of chain-keepers (2026-12-26)

- **In the first seconds of a new World players are told that a block was undone** (`blockchain/src/keeper.js` `#moved`), though they did nothing and lost nothing: two who come in together, with nobody writing, both write. Fix: no event for a move of a block or two that undid no order of the player's.
- **Reading a branch as long as is taken, 64 Mi characters, holds a node for some 3 s** (`blockchain/src/branches.js` `readBranch`, 45 ns a character; an honest branch of 1,200 blocks is 15 Mi): its signatures cost nothing any more, but whoever sends 64 MB of blocks of its own can so make a writer lose its term, once a minute and then less often for each key. Fix: keep what `keeper.js` `#follows` read of each page when it came, and weigh that.
- **A losing branch is asked for again more often than before** (`blockchain/src/keeper.js`, since only answers count as progress): messages alone. Fix: remember the head that lost until it grows by a milestone.
- **A failed save of the state waits for the next point** (`blockchain/src/node.js`, `state-store.js`): a node closed then runs up to 120 blocks to open, not 60. Fix: try again with the next block.
- **An event of the driver whose hearer calls `stop()` or `wake()` at once ends the way back with an error that is caught** (`blockchain/src/keeper.js` `#followOn`, `#askMore` after 'behind': `#pull` is null by then): `stats.threw` grows and the honest giver is not asked for a minute. Fix: look again whether `#pull` is the same after every event told.
- **A land alone on its chain can be told that it is "with others"** (`keeper.js` `#live`; one of 1,502 lives of the re-check, `keepers-random.mjs --seeds 1 --first 124295 --lies`, with one message of five lost). The words alone are wrong, until the next event.
- **A relay whose clock is a minute or more behind the lands' slows the World** (`src/shelf.js`, 'future'): 840 blocks in 20 minutes at 60 s behind, 699 at 100 s; 30 s costs nothing. Since row 12c5a the players are told that their clocks are wrong, by the shelf's second, though it is the relay's that is. Cloudflare's clock is right.
- **Something the driver was about to tell is not told when `stop()` falls in the middle of a move** (`blockchain/src/keeper.js` `#say`): a player who starts again is not told what was missed. Fix: keep the last event untold and say it at `start()`.
- **After a move to a branch the count of seats in the storage may be of the chain left behind** (`node.js` `goTo` does not write `tally`; `#loadFrom` compares its height alone), when the page closes before the next kept state and both heads had one height. It is the count of `participation`, not the chain's state. Fix: the block's hash in the tally.
- **An order told lost that enters from another computer's copy after the page was closed is not told** (`keeper.js` `#gone` is in memory only). Fix: keep those told lost in the storage beside `own/`.
- **After opening again, going back does not take off the seats the blocks left behind had given** (`blockchain/src/past.js` `#untrail`: `seats: null`; `node.js` `goTo`): the count of participation of that node differs from another's; the chain's state does not. Fix: keep the seats in the trail, or count again from the blocks left.
- **Of the player's own orders in a chain left behind only the last 512 are sent again or told lost one by one** (`keeper.js` `#keepOwn`, `LIVE.own`); older ones are covered by the words "What only your computer had seen is gone" alone. Fix: one event with their number.

## From the verifiers of chain-tab (2026-12-28)

- **For some 3 s after the land appears the page says "Welcome! This is your land..." and every order is refused** (`client/main.js`, the welcome toast; "Your land is being prepared: it begins within a few seconds"): the order is dropped and must be given again. Fix: keep the player watching (`tab-watching`) until the land has begun, or a line on the page until then and the toast only when it begins.
- **A build with `--rich` has room for 3,000 in its programs, and the page and the tools count 190** (`blockchain/tab/build.mjs` `num.store.base`; `game/page.js` `cap`, `game/orders.js` `roomOf` use `RULES.STORAGE.BASE`): the stockpile shows 1886/190 and crafting is refused until eight crates stand. Tests only. Fix: read the store's base and a crate's room from the World's own numbers (`game/num`).
- **The ghost of a station is green over a clay pit, reeds or a sand patch, and the World refuses it** (`client/main.js` `placementCheck`; the same in today's game): it skips nodes whose radius is 0, while the rules keep a footprint for them. Fix: the footprint of `sim/world.js` `nodeFootR` in place of `NODES[type].radius`.
- **When the World's module fails to load, "Enter the World" is dead until a reload** (`client/main.js` `startTab` returns early when `local` exists): the raw error is shown, then "Opening the World…" for ever. Fix: on an error at the start end the worker and set `local` back to null, or say in plain words to reload the page.
- **Some texts of the World that nobody else is in still speak of trade** (`client/index.html`, the ideas of "Connect my AI": a blueprint "to sell", "Offer 20 planks on the market"; `client/hud.js`, blueprints "can be sold here"): an offer that nobody can accept holds the goods until it is cancelled. Fix: other texts in `Hud.playAlone`, and a line in the market that nobody else is here.
- **Every land's settlers have the same names** (`blockchain/game/notices.js` `unitName`, the number within the land alone): the player's and a neighbour's are both Rita, Seth and Tess. Fix: mix the land's number into the index.
- **Craft, recruit and arm give no sign for 1.5 to 2 s that the order was sent** (`client/main.js`, mode 'chain'): who clicks again orders twice. Fix: a short "order sent", or the button held until the answer.

## From the verifiers of chain-shelf (2026-12-28)

- **A flood of keys without a land keeps the shelf's object computing while no land puts anything** (`blockchain/relay/desk.js`, `g.rest`): each connection rests after a refusal, the others do not, and a new connection has no rest. On the Free plan it can use up the day's seconds (`game/MEASURE.md`). Fix: a budget of such checks a day, or fewer connections for one address on this relay.

## Left by the build of chain-world (2026-12-29)

- **Coming back after more than a minute or so into a World of 24 lands at work takes longer than 10 s** (`blockchain/src/keeper.js`, by the contract: who is back within an hour runs the blocks it missed): 15 s after 200 s, some three minutes after an hour (`blockchain/game/MEASURE.md`). The page says how far it is. Fix: show the World from the last copy at once and run what was missed behind it, or the WebAssembly engine (row 13).
- **24 lands played all day pass the Free plan's 100,000 requests** (`blockchain/game/MEASURE.md`, "Several people in one World"): every land signs a turn in every block, some two million messages a day through the relay. Fix: turns sent every other second, or the Paid plan.
- **Many who come at the same moment wait for their lands** (`blockchain/tab/players.js` `LINK`): ten at once a minute and a half at most, 22 at once two minutes, for all are strangers and a stranger says one thing in 30 s. Fix: the relay's own word that a key knocked, or lands that vouch.
- **A key without a land alone in the World waits half a minute to a minute for its land** (`src/keepers.js`: without a land awake there is a block about every 20 s); the page says why. Fix: a rule of the chain, so not in passing.
- **On a new World each player after the first waits up to ten minutes for a land, one after the other** (`claims.era`, one opens every ten minutes): of friends who begin together the second and the third watch first. The same rule as in a tab; here it is met by everybody. A question for the maintainer (row 12c6).
- **When the relay begins again before the first copy that names a land, a newcomer may play beside the others for some seconds and lose what he did** (`blockchain/relay/desk.js` `#others`, `blockchain/src/keeper.js` `#unmet`): in the first two minutes of a new World nothing the relay kept says that anybody was there. 3 of 60 simulated lives in one house whose relay went away then: 9, 27 and 78 s, one land lost, and nothing warned the player. Fix: the relay keeps with the first copy that a land took part, or whoever founds a World says when it is open.
- **A page that waits says that it does not hear the others, also when it hears them and lacks their blocks** (`blockchain/tab/shared.js` UNMET): one land that says it is 50 blocks ahead and answers nothing keeps a newcomer waiting for two and a half minutes, once, beside others he hears well. Fix: words of its own for it, and a land that did not answer counts no more.
- **After the relay was away three living lands may lose about two minutes to a copy that one of them put** (`blockchain/src/keeper.js` `LIVE.stay`): one is back a few seconds before the others and puts block 120 of its branch; the others' branch is the longer one, their copies are refused for fewer marks, and after 90 s they go to the first one's. seen once in some eighty lives (house 601, each with its own address). By the rule that the last copy settles it; the page says what is gone. Fix: a land that just came back puts nothing until it met those the relay counts.
- **"Play here" may take long to reach the other lands when several players share one address and strangers have just flooded the rooms** (`blockchain/tab/players.js`): seen once, 20 s, under load; nothing was lost. The two pages of the key now know each other's transport keys and need the open room no more; the other lands still learn the new page there. Fix: the statement also in the room of all, from a page the lands already accept.
- **What is said after a return is the chain's language** (`blockchain/src/keeper.js` `#take`): "2 players vouch for it" (block numbers and branches went with delivery `chain-scenarios`); and nothing says, while it is alone, that somebody may have played further. Fix: "Somebody else had played further than this computer: the last N seconds here were replaced, and orders given in them may be gone".
- **After the relay was away pages say that players "left" who never closed theirs** (`blockchain/game/page.js`, the leave event, from who is awake by the blocks). Fix: no such event from blocks written while the page did not reach the others, nor just after.
- **For up to 24 s after the relay is back the page still says that it does not answer** (`blockchain/tab/shared.js` `second`; `relay/client.js`, up to 30 s between two tries): both pages were at one block by then, and the words change twice on the way. Fix: other words as soon as the socket is open, and shorter waits between tries.
- **"2 other lands are played now" means heard in the last minute** (`blockchain/tab/shared.js` `others`, `client/hud.js` `sharedOthers`): too many for a minute after somebody closed, too few in the first seconds. Fix: a word of goodbye when a page closes, and nothing shown until others had the time to be heard.
- **The first player alone reads "Your land is there in a few seconds" and waits about half a minute** (`client/hud.js` `tabWatching`), and the join screen says twice that there is one World for everyone (`hud.js` `local-explain`, `main.js` the facts). Fix: "within a minute" in a shared World, and one of the two sentences.
- **The bars at the top cover the title of "Save your key" and the toast of a refusal** (`client/style.css` `.tab-bars`). Fix: both below the bars while one is shown.
- **The times of coming back and of an order seen elsewhere are to be taken again on a quiet computer** (`blockchain/game/MEASURE.md`): with 3 to 5 lands and a load of 30 to 50 on 24 cores, 11 to 20 s in five returns (bound 10), 23 s from the click to the land on a second computer (20), 3.4 and 3.6 s for an offer and its acceptance (3).
- **A page's replay windows grow with every new transport key a land takes** (`client/relay-link.js` `windows` with `windowPerTransport`; `blockchain/tab/players.js` `#listed`): a land that goes on naming new ones for itself makes every page keep one more each time. Read, not run. Fix: in `setAccepted` drop the windows of keys no more accepted, once it is sure that nothing old can come again by them, and take a land's new key from a list once in some seconds.
- **A newcomer whose clock is wrong by minutes reads that an order of his was dropped** (`blockchain/tab/shared.js` `land`): it was his claim, which he never gave as an order. The warning about the clock stands beside it. Fix: while that warning is on, say that no land can be claimed until the clock is right; else "your claim did not get through: it is tried again".
- **Pages that come back within seconds of each other may play on two chains for up to half a minute** (`blockchain/tab/players.js`, until a land's `seen` shows who was not heard, 20 s): 7 of 150 random returns, 25 to 29 s. Fix: say sooner whom one hears, in the first minute after coming.
- **Who watches is not counted** (`blockchain/tab/shared.js` `others`): the page says how many other lands are played, for a key without a land can say anything about how many it is.
- **`chain-tab` stopped from outside leaves its Chromium running** (`scripts/verify/lib/chain-tab-browser.mjs`, `detached`): it is in a process group of its own, which `run.mjs` does not know; it keeps some five threads busy until somebody stops it, and slows every later run. Seen twice, each after a run cut short. Fix: the scenario names its browser to `run.mjs`, or stops it on SIGTERM.

## Left by the build of chain-records (2026-12-29)

- **Most test files that read the recordings are a few per cent slower than beside the live game** (`blockchain/test/tape.js`): 17 of 19 timed alone by 0.3 to 6 %, 2 s at most (`lands-rivals-many`, 32.2 to 34.2 s), against a bound of "no slower". Fix: accept it, as `blockchain/CONTRACT.md` row 12c6a says it, or a faster replay (the copying of rows and the reading of a run are what is left).
- **When the chain really differs some tests end with "the old game was not asked this" and do not say what differed** (`blockchain/test/lands-build.js` `working`, `raided`, `crowds`, `lands-market.js`, `lands-claims.js`): the first difference changes the next call, and the miss is thrown before the differences already found (`bad`) are told. The fault is found all the same. Fix: in each shared comparison catch a `Miss` (`tape.js`) and, if `bad` is not empty, throw both together, or stop at the first difference.

## From the verifiers of chain-site (2026-12-30)

- **What one page alone saw since the relay's last copy goes with it, a new land included** (`blockchain/src/keeper.js`, `blockchain/tab/world.js`; `blockchain/CONTRACT.md`, "Leaving and coming back"): a player got her land after the copy of block 600, closed the page before the next, others played on from 600, and it was gone when she returned; a dog recruited after the copy was entered again. The page, `npm start` and `README.md` say so now. The page claims another land by itself then, and since no land waits to open it has one at once, on another plot as a rule. Fix, if it is wanted: a copy given to the relay when a page closes, or right after a land is given.

## From the verifiers of chain-scenarios (2026-12-30)

- **`--no-browser` skips `helper` whole though its first part needs no browser** (`scripts/verify/run.mjs` `BROWSER_ONLY`, `scenarios/helper.mjs`): the tools listed and the refusal before pairing are asked by `ai-world` and `live` then. Fix: `helper.mjs` leaves out what follows the page when `ctx.browser` is false.
- **A build refused for naming WebRTC leaves the refused site in `--out`** (`scripts/build-site.mjs`, `scripts/site-graph.mjs` `checkFiles`): exit 1 and the reason, but the folder is there to be served or published. Fix: build beside it and move, or delete the folder when `checkFiles` throws.
- **Three who enter an empty World in the same second: one may lose a land just given** (`blockchain/tab/shared.js`, `blockchain/src/keeper.js`): two begin beside each other and the World settles on one of the two chains; he has another plot a moment later, and the page looks there now and says so. Two who come within twelve seconds: 5 of 48 simulated Worlds. When the one who kept hers leaves at once, the other waits 68 s for a land (20 s else): nobody who holds one is there to write. For the maintainer: accept it, or a longer wait before the first block of an empty World.
- **With three seconds there and back on every line, who comes back waits three and a half minutes** (`blockchain/src/keeper.js`, the seconds an answer may take): simulated, `Place.delay` 1500; with 1.8 s it takes 21 s. Fix: bounds that follow the way measured.
- **A scenario killed at its time limit leaves its folders in the temp folder** (`scripts/verify/run.mjs`, `cloud/dev.mjs`). Fix: a `TMPDIR` for each scenario, which `run.mjs` deletes when it ended.
- **An order sent in the very moment of a reload may be lost without a word** (`scenarios/site.mjs`, "the one sent in the very moment of it"; `differences.js` `answers`). For the maintainer: the page says so before it is left while an order waits, or it stays as it is.
- **Two versions of the page in one World are not tried** (`scripts/verify/moved/one-world.json`, the four entries "mixed versions"): one version exists. Fix: when a second one is published, `one-world` plays the published commit's page beside the working tree's and asks for one chain.
- **A block that only its writer had undoes up to a minute of the others when he is back** (`blockchain/src/branches.js`; `KEEPERS.close`): his page closes in the second in which it wrote a block that reached nobody, another writes on after 3 s, and he comes back within the minute: the branches are compared up to the last second both reach, his has one block more there, and the 12 seconds played since are undone (simulated, 6 of 6; without the lost block 0 of 3). The orders go in again and the page says so. Seen once in `ai-world`. For the maintainer: it is the rule as decided; or a branch that several lands wrote on stands before one block more.
