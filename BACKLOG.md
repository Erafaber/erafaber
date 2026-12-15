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
- **Cloud relay: oversized frames (`cloud/worker.js` `_message`).** The Worker answers each frame over
  `maxMessageBytes` with a NOTICE and keeps the connection until 1 MiB waits; `scripts/dev-relay.mjs` closes
  with 1009 at once (ws `maxPayload`). A review sent 2,940 frames of 100 KB (294 MB) in 6 s without being
  closed; each incoming frame counts toward the Durable Object quota (20 to 1). Fix: close with 1009 a text
  frame longer than `maxMessageBytes + 1024`, as the dev relay does; consider a small per-connection
  allowance of frames that are not valid relay messages.
- **Cloud relay: a connection over its message rate is never closed (`sim/relay-proto.js` `_handle`,
  `cloud/worker.js`).** Each frame beyond `msgBurst`/`msgPerSecond` gets a NOTICE and the socket stays open:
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
- **Cloud relay: publishing steps (`cloud/README.md`).** They do not warn that the first `wrangler deploy`
  asks interactively to register the account's workers.dev subdomain when there is none (the name is public
  and in every URL), nor list the places to update with the printed address (`helper/` `DEFAULT_ORIGINS`
  still `https://erafaber.pages.dev`, `test/real/helper.test.js`, NOTES.md line about it, `docs/plan/stage2.md`).
  Fix: one sentence before the first deploy and one step after it.
- **Cloud relay: closed non-readers hold places (`cloud/worker.js` `_drop`, `_release`).** workerd cannot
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
- **Signalling relays (`scripts/build-site.mjs`).** `connect-src` allows `wss:` to any host (the contract asks for it
  for signalling), which is a wide exfiltration channel. Fix: once the trystero relay hosts are chosen, list
  them explicitly instead of `wss:`.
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
- **Untrusted text in tool results (`helper/mcp.js`, `server/mcp.js`, `sim/tools.js`).** The only warning that
  results carry other players' free text (land names and descriptions, owner names, signs, offers) is one sentence
  in the helper's MCP server instructions; some MCP clients never show instructions to the model, the Node host's
  `/mcp` does not have the sentence at all, and the results return those fields verbatim with nothing marking them.
  With peer play a whole result may come from another player's tab. No test checks the warning. Fix: put the
  warning in a shared place both servers use (the first line of `INSTRUCTIONS` and the descriptions of
  `get_world`, `get_land`, `market_list`), wrap player-written strings in results under one marked key (e.g.
  `untrusted_text`) with a length cap, test that both servers' instructions carry the warning, and when
  PeerTransport lands say that results from a world another player hosts can be wholly forged.
- **Exit delay (`helper/index.js`).** When the AI client exits and the linked tab does not answer the close frame
  (frozen tab), the process lingers up to 30 s (`ws` close timeout); the port is freed at once. Fix:
  `ws.terminate()` each socket about 500 ms after `close()`, or race `link.close()` against a 1 s timer.
- **Pending connects on closed ports (`client/ai-link.js`).** The scan assumes a closed loopback port refuses at once;
  where a connect stays pending (WSL2 `networkingMode=Mirrored`) the scan never settles and a helper started later
  is found only by luck. Fix: give each attempt its own 3 s connect timeout when no permission prompt can be
  pending (`loopbackPermission()` `granted` or null), or run the rescan timers independently of settled sockets.
- **The World: an AI's answer from a branch that then lost (`sim/world-node.js` `_answerBlock`, `_decide`).**
  A call is answered from the first block of the tab's chain that holds it; when that branch later loses, the
  command is resent and applied again on the winner, possibly with another result (materials spent meanwhile),
  and the AI is not told. Fix if it matters: after a move, send the AI a notice (or a second, marked answer)
  for calls whose recorded result changed.
- **Rate messages without a wait time (`sim/host.js` `_tool`, `helper/link.js` `callTool`, the World's in-flight cap).**
  GameHost's and the helper's own buckets (20 at once, then 10 a second) both answer "Rate limit: at most 10 tool
  calls per second. Wait a moment ..."; a flood of 12 changing calls through the real helper gets "Too many calls at
  once (at most 8): wait for the answers first." for calls 9 to 12. None says how long to wait; only the World's
  own share (`WORLD_NODE.AI_SHARE`) does, and an AI flooding meets the in-flight cap first. Fix: compute the wait
  from each bucket (`(1 - tokens) / toolsPerSecond`, rounded up to 0.1 s) and say it; word the in-flight refusal as
  "try again in about a second".
- **The World: a held tab's tool calls run into GameHost's frozen rate windows (`client/world-host.js` `recv`,
  `sim/host.js` lines 192 and 397).** GameHost counts its tool bucket and per-connection message window in
  `world.time`, which stands still while a returner is held (up to `BACK_HOLD_MS`) or a follower has no blocks. An AI
  polling twice a second gets 20 "catching up" refusals, then "Rate limit", and from the 60th message no answer
  at all (each call hangs until the AiLink's 30 s timeout); the player's orders on the connection are dropped too.
  Fix: in the worker's `recv` answer a `{"t":"tool"` message with `callRefusal(node.info())` when it is not null,
  before `host.receive` (as `watchMessage` does); for the general case give GameHost a real-time `now()` for its
  rate windows on a ledger that does not step.
- **The World: a call made while the node adopts a branch (`sim/world-node.js` `_decide`).** `ownLost` is collected
  before `await c.adoptBranch(...)`, then `out.clear()` and `_resendOwn(ownLost)` run: a follower's command that
  entered `out` during the await is dropped and its number reused by the next command; a keeper's command applied
  in the old open block during the await is never resent. The call gets the 20 s timeout although the command
  may be applied, and the next call may be told "lost". NOTES "The AI in the World" says no new command reuses a
  number, which is not true in this window. Fix: take `[...this.out.values()]` after the await and resend them
  with `ownLost`, and have `adoptBranch` return the own entries of the blocks it discards at the switch; or refuse
  `call()`/`submit()` with a retryable error while a move is in progress. Add the case to `test/world-ai.test.js`.
- **The World: a call matched by number only while its signature is unknown (`sim/world-node.js` `_applied`,
  `_answerBlock`).** `w.s` is set only in `_outgoing`, so it is null on a follower until signing resolves and always
  null on a keeper; a block holding another command of the land under the call's number (the same identity open in
  a second tab) settles the call with that command's result. Rare (the window is the signing time). Fix: let
  `ChainNode.submit` expose the built command (or an `onSigned` hook before 'outgoing' and `_applyRecorded`) and
  accept an entry only when its signature equals the call's; otherwise answer "lost".
- **The World: parallel AI calls are answered 3 to 4 blocks apart (`sim/world-node.js`).** Eight changing calls sent
  at once: the first answered in about 1 s, the other seven together at about 3.4 s; single `set_land_info` calls
  showed 2.5 to 4.9 s outliers. Inside the 20 s bound, nothing lost or doubled. Cause not established (the chain's
  per-land per-block budget or machine load). Fix: measure on a quiet machine; if it is the per-block limit, say in
  NOTES that parallel calls take 1 to 3.5 s and tell AIs to send fewer, larger calls.
- **Tests: no successful 200-part call through a block (`test/world-ai.test.js` "the largest call").** Its parts use
  `y` above the maximum height, so keeper and Node host both answer a validation error; the size case of the rate
  test also only produces errors. Fix: keep the size measurement and add one valid 200-part call (on the ground,
  inside the land, its cost earned through the chain) asserting 200 ids, the Node host's equal answer, 200 parts on
  keeper and follower, and no alarm.
- **The World page: the player cannot see what the AI does, and stopping it takes three steps (`client/hud.js`,
  `client/index.html`).** After pairing the only signs are one toast and the "AI linked" button; Unlink needs
  "AI linked", "Unlink", then closing the full-screen modal. Fix: a small last-call indicator (tool name and time)
  by the AI linked button, and an Unlink control reachable without the modal.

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
- **Tests: the dev relay's World-wide new-key ceiling test is flaky under load (`test/real/relay.test.js`
  "the World-wide ceiling on new keys in open rooms ...").** It failed once in a full `npm test` run
  ("keys already seen in the open room are not limited by the new-key ceiling") and passed 5 of 5 alone;
  it computes `now` and the work window once, so a slow run that crosses a window or a per-address
  budget refill boundary may see a refusal. Fix: take `now` per event (or retry the stamp on a window
  change) and assert on the refusal reason, not only on `ok`.
- **Tests: "open room: junk from fresh transport keys through an honest relay ..." fails about one run in
  twenty (`test/real/relay.test.js`).** One junk event in three carries a made-up stamp with a random nonce, and
  the test's link checks the work at `workBits: 12`: a random nonce passes 12 bits with probability 1/4096,
  so among the ~200 made-up stamps sent one passes now and then and is unsealed ("only the real claims were
  unsealed": 11 !== 10, seen once in a full `npm test`). The relay and the link behave as specified. Fix:
  draw each made-up nonce until `workBits(...)` is below `lim.workBits` (one hash each), so the junk
  verifiably carries no work.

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
  Seen again in parallel runs: "second tab shows single-host" failed whenever another heavy scenario ran
  beside site (--jobs 2, 3, 4); `run.mjs` now runs site with no other heavy scenario (NOTES.md "The
  verification suite in parallel").
- **Verification: the browser scenarios each keep about 11.5 of 24 threads busy** (measured alone; pages
  render continuously, WebGL in software). This caps `npm run verify` at two heavy scenarios at a time.
  Fix: a test switch that renders only when a check looks at the scene (or a smaller viewport).
- **One-world scenario: "B's move order ... seen on the unit in A, B and C within 5 s" fails at times on
  a quiet machine** (`seen: [true, false, false]`, 5005 ms: the keeper has it, the followers B and C
  only about 5.6 s later; the scenario's later one-state check passes). 2 of 6 runs with the `_landsAt`
  fix (both alone; it passed twice alone and twice beside world), 0 of 4 without it (two alone runs
  here, two earlier). No mechanism found: `_landsAt` is read only at a fork. Fix: record the followers'
  `lastBranch`, `refused` and block arrival times in the check's metrics, then decide.

- **Cloud relay: one address can hold most of the shared unread budget** (`cloud/worker.js` `out`).
  Closing sockets of one address can keep up to `maxUnreadTotal` (24 MiB) unread for as long as
  their TCP connections stay open; every other socket is then guaranteed only `unreadAlways`
  (64 KiB), so an honest tab mid-snapshot could be closed with "relay busy". Shown by reading
  only (locally 3 to 6 MiB of headroom always remained). Fix: cap the unread bytes and the
  places one source's closing sockets may hold (for example 4 MiB and 2 to 4 places); this also
  covers the "closed non-reader holds its place for free" item.
- **The World: a follower's units move once a second (`client/world-host.js`, `client/units.js`).** A
  follower's world moves by a block of 10 ticks a second, so the page gets one state frame a second and its
  units step (the keeper's move tick by tick). Fix: interpolate over a second when frames come a second
  apart, or send the block's ticks as frames as the follower re-runs them.
- **The World: the solo in-tab host is no longer started by the site (`client/host-worker.js`,
  `client/transport.js` `LocalHost`).** Kept for solo saves and the scenarios that run it; dead code for the
  static site. Fix: remove it (and `idb-storage.js` `openChainStore`) once no scenario needs it, keeping the
  solo save download of the join screen (it reads the save directly).
- **The World page: a stalled tab says two things at once (`client/world-panel.js` `_phaseText`).** While
  `behind` is shown, the role line still reads "your tab keeps it now" (35 s in a stall test while another
  tab had taken over). Fix: while `behind` is set, show the role as "Catching up" instead of the stale role.
- **The World page: a returning tab alone reads "your tab follows the keeper" for 6 to 10 s
  (`client/world-panel.js`).** There is no keeper until it takes over. Fix: say "Resuming the World..." (or "no
  keeper heard yet: this tab takes over in a few seconds") until a keeper is heard.
- **The World page: wording is jargon-heavy (`client/world-panel.js`).** "chain", "blocks", "branch",
  "snapshot", "set its chain aside"; "holds", "keeps", "follows" used loosely; the start-over dialog does not
  say in game terms what is lost; "Your orders wait" means they are refused and must be given again. Fix:
  define "holds" once ("someone with the World's copy and a land is online"), say what a start over costs
  ("orders given since your tab last synced"), say "orders are not sent while catching up; give them again
  afterwards".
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
- **The World page: "How to play" addresses a spectator as a land owner (`client/index.html`, `client/hud.js`).**
  "You command a land..." shows to a watcher; for an owner it covers the craft panel until dismissed
  (likely older behaviour). Fix: skip or adapt the overlay while watching.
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
- **`one-world` scenario: "B's move order is seen … within 5 s" failed 2 of 12 runs** (builder's runs;
  0 of 3 in the re-check, measured 0.5 to 1.2 s; passed in the main session's full run). Cause
  unknown. A guess: a fork right after B and C claim puts the order on the losing branch, and it is
  resent after `RESEND_MS` (3 s). Fix: have the scenario record `info.diag.counts.reorgs` and
  `lostCommands` of the three pages when this check fails, then decide.
- **World node: a keeper stopped right as it cut a block leaves the store's head behind
  (`sim/world-node.js` `_sealOpen`, `_save`).** `stop()` cuts a final block with a snapshot only when the
  world ran a tick since the last cut; otherwise the head written is the last periodic snapshot (up to
  `SAVE_EVERY_MS` old; the blocks after it are saved). Seen in the simulated port of the store test
  (NOTES.md "Tests split: pure and real", finding 2). Fix, if a restart should find the head as it was:
  in a final save, write the keeper's world as the head when it stands at the chain's head.
- **Tests: `cloud/test/use-cloud-relay.mjs` is no longer used, and three docs name the old test files.**
  `test/real/relay.test.js` picks the cloud relay itself (`ERAFABER_RELAY_TEST=cloud`); the hook matched
  the importer path `/test/relay.test.js`. `cloud/README.md` (lines 22, 38, 83) and `docs/plan/stage2.md`
  (217) still say `test/cloud.test.js` / `test/relay.test.js`. Fix: delete the hook, and point the docs at
  `test/real/cloud.test.js`, `test/real/cloud-shared.test.js`, `test/real/relay.test.js`.
- **Verification: `world` step 7 failed once in 5 full runs ("the liar served the fresh node a snapshot",
  "the fresh node refused it").** The fresh node took the honest node's snapshot and the liar served none
  (`liarSnaps: 0, honestSnaps: 1`), so the refusal the step is about never happened. The step depends on
  which node answers the fresh node's request first. Fix: make the scenario force the liar's answer (the
  honest node not serving snapshots for that step), keeping both checks.
- **Verification: `one-world` and `ai-world` cannot run side by side (`scripts/verify/run.mjs` `LOCKS`
  `world-tabs`).** With both running, chromium never showed `world-behind` to the 150 ms poll of
  one-world's "the reopened holder is catching up" in 2 of 2 full runs; apart, it passed every time. The
  notice lasts under 4 s and the panel renders once a second. Fix, to drop the lock: have the page keep
  what it last showed in a way the scenario can read (or render the notice on the state change).
