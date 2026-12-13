# Verification suite

`npm run verify` runs end-to-end scenarios against the real game code. It complements `npm test`
(unit tests): each scenario plays a whole situation, records measurements and checks them against
stated thresholds.

```
npm run verify                         # every scenario
npm run verify -- --no-browser         # skip the Playwright scenarios (browser, site, helper) and the browser parts of determinism, chain and relay
npm run verify -- --only combat,market # some scenarios
npm run verify -- --out ./verify-out   # where screenshots and summary.json go
npm run verify -- --list               # names and one-line descriptions
```

The run prints one line per scenario (failed checks are listed under it), a table, and a JSON
summary on the last line. The same summary is written to `summary.json` in the output folder.
The exit code is 0 only when every scenario passed.

The output folder defaults to `<OS temp dir>/erafaber-verify/<timestamp>`; `--out` or the
environment variable `ERAFABER_VERIFY_OUT` changes it. Its path is printed at the start.

## Scenarios

| Name | What it checks | Thresholds |
|---|---|---|
| `economy` | A fresh land's three settlers gather (two on trees, one on rock, nobody on bushes) for 30 game minutes with no help, on seeds 1, 2, 3, 7, 11. A second pair of runs with endless nodes measures output with needs on and with needs frozen. | All 3 settlers alive on every seed; self-care (1 − output with needs / output frozen) below 35% on every seed. |
| `production` | By direct `World` calls: ore refused without tools; stone tools by hand; a settler fetches iron ore from a wild vein; workbench → planks; kiln → bricks and charcoal; furnace from those bricks → iron. Era after each step. Refusals change nothing. | Exact recipe outputs; era equals `eraOf()` for each step; iron ore delivered within 300 s. |
| `building` | A 4×4 hut with a gate and a wedge roof via `placeParts`: dry run without materials (priced, missing listed, nothing changes), refused real call, then dry run and real call with materials. Rejections: floating, above `SUPPORT_GAP`, above `MAX_TOP`, outside the land, on the stockpile, too expensive, atomic batch. Removing a pillar collapses the slab and block on it. | Cost = Σ `partCost`; stock charged = dry-run cost; gate HP = `partMaxHp`; rejections place and charge nothing; 2 parts collapse. |
| `combat` | An archer kills an intruder; loot drops and is picked up. An open stockpile is raided (highest tier first) and the loot reaches the thief's land. A ring of walls with a gate around a stockpile: the gate is open to the owner only, the owner walks in, a raider is `blocked` and steals nothing; a crossbowman breaks a wall and the raid then succeeds. A land offline for `TRUCE.OFFLINE_S` enters truce: raids and attacks on it are refused; an MCP touch ends it. | Kill within 20 s; full load stolen; wall broken within 240 s; raid through the breach within 90 s. |
| `market` | Offer and accept swap goods; double accept and own accept fail; accept without the goods changes nothing; cancel and decline refund the escrow; a blueprint sale gives the buyer a copy with a new id at the same cost while the seller keeps the original. | Exact stocks. |
| `determinism` | The scripted game in `lib/det-script.mjs` (3 lands plus 4 with adversarial names joined at tick 150, two of them freed by the reclaim inside `tick()`; seed 11, 20 game minutes = 12000 ticks: names with a space at the 20-char cut, a double space before a collision number and a non-ASCII case pair, part rotations that round to 360, gathering, crafting by hand and at a workbench, a wall and stations, a bed and a recruited settler and dog, bows and crossbows, raids, a siege, truce, needs, market trades and a gift). (1) Two fresh Node worlds. (2) Saves at three ticks (1234, the first tick after 4000 with shots in flight, 8888) loaded with `memoryStorage` and continued to the end. (3) `server/` modules served raw by a local HTTP server and imported by a page in every cached Playwright engine (Chromium; Firefox and WebKit when cached, `metrics.engines` says which ran), which runs the same script; its save at tick 5000 is loaded in Node and continued. A planted 1e-9 change checks the diff tools. | `stateHash()` and the event stream equal at all 120 checkpoints (every 100 ticks) in every comparison; hash right after loading equals the saved world's; the browser's save is byte-identical to Node's; every simulation module imports in the browser; the script did each activity (gathering, crafting, building, recruiting, ≥10 hits, a kill, a raid, truce on/off, eat/drink/sleep trips, accepted trades). |
| `chain` | Stage 2 `chain-core` (`sim/chain.js`). (1) The scripted game of `lib/det-script.mjs` played through a keeper `ChainNode`: every player action (orders, crafting, equipment, stations, recruiting, market, joins and renames with the adversarial names, `place_parts`, `remove_parts`, `remove_node`, `plant_tree`, `set_land_info`, presence as `touch`) becomes a command signed by that land's Ed25519 key, going offline a keeper input; only host scaffolding no player can do (`give`, `setReclaimRules`) is left out. The same translated inputs are applied directly to a World without a chain (`applyLandCommand`). A fresh node re-executes the export block by block. (2) The same export re-executed in Chromium and Firefox (when cached) from `sim/` served raw. (3) Copies of the export with: a tampered command signature, two lands' commands swapped as relayed, one land's two commands swapped and re-signed by the keeper, a wrong previous hash (re-signed), a block beyond real time since t0 (clock set one tick short); two lands' joins swapped and re-signed; a tampered state hash re-signed and re-linked to the next 50 blocks. (4) The keeper's checkpoint at block 600 plus the later blocks; a forged snapshot (one stock +1). (5) A test v2 on a `world` genesis that lowers the reclaim threshold at height 100, an offline land, 140 blocks; new code and old code replay from genesis. (6) Five keeper nodes share 6 blocks, then branch (a: one pre-fork land active, 10 blocks; b: two, 8 blocks; c: one, 14; d: one, 10, other command; e: one plus a land born after the fork, 9); the node on a moves to b. | ≥ 40 commands succeed, among them every kind listed (equip fails without the gifts and is recorded too); every command tried is in the chain (land commands and keeper inputs counted exactly) and every signature verifies for this genesis; chain vs direct: equal command results and `stateHash()` after all 1200 blocks; fresh node, Chromium, Firefox: no rejection, no alarm, `stateHash()` equal after every block, same head. (3): every block before the bad one accepted and the bad one rejected with its reason (`bad command signature`, `wrong hash`/`bad keeper signature`, `replayed command`, `does not follow the head`, `beyond the real time`); the swapped joins: accepted, one alarm at block 1; the tampered state: exactly one alarm at its block, every later block accepted, final `stateHash()` = the keeper's. (4): checkpoint state = its block's; no rejection or alarm, same head and final hash; the forged one raises the alarm at its height. (5): blocks name rules 1 before 100 and 2 from 100; the threshold is the old one through block 99 and the new one from 100; the land survives the sweep at tick 600 and is reclaimed at the first sweep after 100 (block 120); same head and hash as the keeper; code without v2 accepts 1-99 and refuses 100 asking for an update. (6): b beats a by activity (whatever the order of the arguments); a branch beyond now - t0 loses; c beats a by tick; a/d by the lower hash; a land born after the fork does not count; the moved node has b's head and `stateHash()`, its reorg event names the fork, the discarded blocks and ticks, and it keeps running. |
| `live` | Starts the real server (`startServer`) on a free port with a temporary data file. WebSocket join gets `welcome`; a `move` order moves a unit in the state stream; an order on a foreign unit answers an error. MCP: 401 without or with a wrong token; `initialize` (server name `erafaber`), `tools/list` (every SPEC tool), `get_land`, `place_parts` dry run and real, `craft`. A player cannot remove, order, dismiss or delete another land's parts, units or nodes, nor pass `plot_id`. | All exact. |
| `browser` | Playwright with a Chromium already on disk, against the same live server: join, click a settler (selection panel), right-click one of the land's trees (the server must receive a `gather` order on that tree for that settler), open and close every panel, count console errors and page errors. | Zero console errors; every panel opens and closes. |
| `site` | The static site with no server (stages 2 `solo-in-browser` and `identity`). Builds it with `scripts/build-site.mjs --out <temp dir>`, serves it with `scripts/serve-site.mjs --port 0` (its `_headers` CSP), and in Chromium (required) and Firefox (when cached), in a fresh context each: `start-local-world` (no `join-button`); `key-warning` shown, `key-later` hides it; `btn-connect-ai` shows `ai-local`; a settler is clicked and a tree right-clicked on the canvas, the order is read from the page; wood rises; `local.stats().tick` against wall time and the settlers' needs over 10 s or more; `local.stall(8000)` then catch-up while a 16 ms page timer measures the main thread; a reload resumes by itself; a second tab shows `single-host` and takes over when the first closes (`runBeforeUnload`); `btn-account` → `export-key` (download), Escape, `forget-key` → `confirm-ok` (page reloads keyless), `import-key` with the downloaded file on the join screen, `start-local-world`; then `checkIdentity` (lib/identity-browser.mjs). | `/api/health` 404 and a CSP header; gather order on the clicked tree; wood rises within 30 s; ticks per second within ±10% of `TICK_HZ`; needs of at least one settler change; back on time within 2 s of the stall, ticks within 10% of wall time, none dropped, bulk catch-up ticks, worker slice ≤ 50 ms, page gap ≤ 250 ms; reload and takeover (≤ 10 s): same player, plot and key, wood not lower, same unit count, tick not lower; key file = this land's public key; after forget no stored key and not in game; after import same player, plot and key, wood not lower, no `key-warning`; zero console errors (page and worker), page errors, failed requests, HTTP ≥ 400 and CSP violations (`securitypolicyviolation` events and CSP console messages). Chain (stage 2 `chain-core`): `chain-height` visible and within 1 of `__game.chain.height`; over the real-time window the height rises 1 ± 0.15 blocks per second; the gather order is found in `__game.chain.exportBlocks()` as a `cmd` order on the clicked tree and settler, signed by this land's key (checked in Node with `verifyCommand`), within 5 s; the export has the site's genesis (`client/site-config.js` seed, t0, rules; name `solo:<world id>`; id = its hash = `__game.chain.genesis`) and re-runs in Node (`replayChain`) with no rejected block and no alarm, before and after the reload; an order sent again while the clock is paused (worker hook `pause`) at a tick inside a block is applied at that tick, then the saves and the reload come before any tick runs: after the reload the chain holds that order at that tick in a block ending one tick after it, and re-runs in Node; after the reload the same genesis, a height not lower and the same order command; no `chain-alarm` or `chain-discarded` and no alarm counted. Old save (Chromium): the site of commit `aeda605` (the last before chains; `PRE_CHAIN_REF`) is built from `git archive` into a temporary folder, a world is started there and the tab closed; its v1 save is read from IndexedDB; the new build is served on the same port (same origin, same IndexedDB and key) and opens it: same player id, plot, key and unit count, the page's stock within 3 of the save per item, the chain's base is that save (height 0, its tick) with the saved stock item by item, the chain grows (height ≥ 2) and re-runs in Node, no `chain-alarm`, zero console errors, page errors and HTTP ≥ 400. |
| `helper` | The AI helper (stage 2 `ai-helper`). Builds and serves the static site, spawns two real helpers (`node helper/index.js --ports 47800-47809 --dev-origins`, MCP as newline-delimited JSON-RPC on stdio) and fills the rest of 47800-47809 with WebSocket servers that greet as another app (a port another program holds is left alone and only its WebSocket console error is not counted, `metrics.foreignPorts`; the scenario first waits up to 10 s for the range to be free). Not reachable on a LAN address. Node host reference: `tools/list` of the live server's `/mcp`. In Chromium (required) and Firefox (when cached), fresh context each: before pairing `initialize`, `tools/list` and a game tool ("pair first"); `start-local-world`; 4 silent Node sockets with the page's Origin hold every slot of helper A and a recorder wraps `Channel.prototype.seal` in the page (`import('/link-crypto.js')`); `btn-connect-ai`, `ai-link-start` → `ai-link-state` `waiting` and `ai-pair-code`; the page's frames show the code offered to both helpers and to no impostor; after the scan settles (`aiLink.socks`), a wrong code, the right code (lower case), `linked` with the client's name, the same code again on both helpers; `get_land` against the page (`__game.me`, `land.stock`, `units.latest`); `craft stone_tools` and `order_units` gather seen in the page; `place_parts` dry run with 200 parts (the schema maximum, about 21 000 characters); `craft` with a number and with an extra `plot_id`; an unknown tool; foreign Origin, look-alike Origin, no Origin, non-loopback Host (Node sockets), a second tab while paired, a page served on `http://127.0.0.2` opening both helpers' sockets; `ai-unlink` → `off`, the next call; `ai-link-start` again, the old code, the new code; frames to helpers, the sealed plaintext and helpers' stderr; the tab closed, the next call; stdin closed, the helpers exit. | Code shown within 15 s; `linked` within 5 s of pairing; effects in the page within 5 s. `tools/list` = the Node host's tools (name, description, input schema each) plus `pair` only; pre-pair and post-unlink/post-close calls are errors that say to pair / unlinked / closed; wrong and reused codes refused, codes never in tool results or stderr; `get_land` plot, units and every stock item equal to the page (within the page's values just before and after); stone_tools +1 and the gather order in the page; the 200-part call reaches the game (no size or validation refusal: the game itself judges it); bad arguments refused naming the problem and nothing changes; the craft call is found in the page's exported chain as a `tool` command signed by the page's land key (within 5 s); every foreign socket `HTTP 403` (and logged by both helpers for the 127.0.0.2 page), the second tab closed 4409, the link still works after; the page sends only pairing steps (`offer`, `proof`, `nack`) and sealed `s` frames, never a pairing code, the private key or the AI secret, in a frame or in the plaintext of a sealed frame; the page links to helper A although its slots were held (the oldest silent socket closed 4429); helpers write only JSON-RPC on stdout and exit 0 when stdin closes; zero console errors (page and worker), page errors, failed requests, HTTP ≥ 400 and CSP violations. |
| `relay` | The relay link (stage 2 `relay-link`). Starts three `scripts/dev-relay.mjs` relays (two own, one reserve; each can be killed and restarted on its port). Builds the static site three times with `scripts/build-site.mjs --own-relay/--reserve-relay` (site A: the two own relays and the reserve; site R: the reserve only; the default configuration) and reads each `_headers` CSP; a copy of the sources (`client`, `sim`, `scripts`, `node_modules` linked) builds, and with the peer connection's name planted in `client/util.js`, then an alias of it in `client/index.html`, the build fails. Browser part (Chromium required, Firefox when cached; skipped by `--no-browser`): site A served by `serve-site`; pages A and B (own contexts, so own storage and land keys) start a world in the tab, page C (the stranger) is a plain document of the same site (`/site-config.js`, its own context). In each, `import('/relay-link.js')` (the same module instance as the page's) opens a `RelayLink` with `relayProvider(siteRelays(SITE))`, the land key of `client/identity.js` and a new transport key; A and B accept {A, B}, C accepts {A, B, C}; read through `window.__game.relay` (C: `relayStatus()`). Steps: RTC globals in pages A, B and A's host worker (`worker.evaluate` and the stats hook `webrtc`); 10 messages each way A↔B, 5 from C, 3 in a second room of B; the frames A sent (`EVENT`, `REQ`) and received; own relay 1 killed, 10 messages, restarted, 5 messages; a 1.4 MB payload A→B; both own relays killed, 3 messages; own relays restarted, first contact under flood: a second link in A (the keeper) and one in C (the newcomer), accepting nobody, join an OPEN room on the two own relays with the site's `relayWork`; Node floods that room through both relays with junk (fresh transport keys, 50 events a second per relay from two sockets each bound to 127.0.0.2; two in three without a proof of work, one in three with a made-up one); C searches the proof of work (`prepare`, a worker) while a 5 ms timer on its page measures the longest main-thread gap, then 12 searches of 18 bits in C's worker measure the engine's speed, then C sends its claim; then site R: `usingReserve`, an echo, and a WebSocket to `ws://127.0.0.2` (outside connect-src). Network log of every context (`request`, `websocket`). | connect-src exactly `'self'` + the configured relay origins + `ws://127.0.0.1:*` `ws://localhost:*` (site A, site R, default = `DEFAULT_RELAYS`; no `wss:`), also on the served header; no file of the built sites names the peer connection; planted builds exit non-zero naming the file. No `^(webkit\|moz)?RTC[A-Z]` global defined and `typeof` the peer connection and its two aliases `undefined` in A, B and the host worker; `__game.webrtc.gone` and its `removed` lists the peer connection; worker `webrtc.gone`. Link land key = `__game.account.pub`; three different land and transport keys; the page's relays = the build's. Every page connected and subscribed on both own relays within 8 s, not on the reserve (`state` off). Each side gets the other's 10 messages within 5 s, once each, in order, intact, with the sender's land and transport key, through a configured relay; worst send → receive ≤ 2 s; B counts ≥ 10 duplicates (both relays carried them); nothing from C at A or B and no event of C's transport key in A's received frames, while C gets A's 10 (control); nothing of the second room at A; own messages not delivered back; both own relays accepted ≥ 10 new events, the reserve 0; per own relay in the hook ≥ 10 accepted, 0 refused, an echo latency. Every EVENT A sent has the seven NIP-01 fields only, kind `RELAY_PROTO.KIND` (ephemeral), tags `[[x, room id]]` only, pubkey = transport key, content without the land key or the room name; every REQ has authors = the accepted transport keys, the room tag, the kind, `limit: 0`. Killed relay reported not connected within 4 s; all 10 still delivered within 5 s through the other relay; not on the reserve; after the restart A and B connected and subscribed within 15 s and the restarted relay accepts and delivers again. The payload in ceil(1.4 MB / `PIECE_BYTES`) = 86 pieces, received within 20 s with the same SHA-256 and length; no incomplete payload. Both own relays down: `usingReserve` and the reserve relay subscribed within 12 s, messages delivered through it. No drop of any reason at A or B. First contact: the page's `SITE.relayWork` = `{bits: WORK.BITS}` (the fixed difficulty) and the keeper's and newcomer's links both require `WORK.BITS`; both links subscribed within 8 s; C's search reaches ≥ `WORK.BITS` bits within 30 s; C's longest main-thread gap while searching ≤ 100 ms; the average search time at the site's bits, from the measured speed, ≤ 5 s (`metrics.<engine>.work`: attempts a second, average ms, the newcomer's search); C's claim reaches A's keeper link within 5 s, `stranger: true`, from C's land key, while the flood runs; the keeper dropped ≥ 50 events as `noWork`, unsealed only the claim (1 or 2: once per relay at most), dropped nothing `tooFast`, checked the work of each stranger event at most once (`workChecked` ≤ `received`); C searched once (`workSolved` 1) at `WORK.BITS`; each own relay refused open-room events from the junk address (`openLimited` > 0); the claim event A received has two tags, the room and `["pow", lc (64 hex), window, nonce (16 hex)]`, and no land key in its content. Site R lists the reserve only, `usingReserve` at once, its events echo; the unlisted WebSocket raises a `connect-src` `securitypolicyviolation`. The network log holds only the sites' origins and the three relays (plus that blocked socket); zero console errors (except the browser's own WebSocket connection errors to a relay the scenario killed, kept in `metrics.<engine>.ignoredConsole`), page errors, failed requests, HTTP ≥ 400 and CSP violations. `metrics.<engine>.iframeRtc` records whether a same-origin frame still has the peer connection (not a gate). The public-relay measurement (`scripts/measure-relays.mjs`) is not part of the suite. |

In-process scenarios advance the world with `world.tick()` (one fixed tick of 1/`TICK_HZ` s; there is no dt
argument): `economy` to `market` take a few seconds together, `determinism` about 4 s with Chromium.
`chain` takes about 25 s in Node and 15 s for both browsers (timeout 150 s); `--no-browser` skips its
cross-engine part (`metrics.engines`).
`--no-browser` also skips the cross-engine part of `determinism` (recorded as `metrics.engines`).
The browser scenario takes about 40 s (software WebGL).
`site` takes about 80 s in Chromium and 45 s in Firefox, plus about 20 s for the old-save case (build of
the old site from git included; about 2.5 min in all); its timeout is 300 s. `helper` takes about 35 to 60 s for both engines with the build; its timeout is 180 s. `--no-browser` skips `browser`, `site` and `helper`. `relay` takes about 85 s for both engines (about 10 s of builds, 50 to 60 s in Chromium, 25 s in Firefox); its timeout is 240 s; `--no-browser` keeps its builds and build checks (under 1 s) and skips the rest. Its screenshots go to `<output>/relay-<engine>/`. The screenshots and the downloaded key file of `site` go to
`<output>/site-<engine>/`, those of `helper` to `<output>/helper-<engine>/`.

## The browser contract

The interface text is translated and will keep changing, so `browser` finds elements **only** by
`data-testid` and never by visible text:

`join-name`, `join-button`, `game-canvas`, `stock-panel`, `btn-next-steps`, `btn-craft`,
`btn-recruit`, `btn-stations`, `btn-market`, `btn-connect-ai`, `btn-help`, `panel` (only the panel
that is open carries it), `selection-panel`, `minimap`, `event-feed`.

The player's key and the world hosted in the tab (static site):

- `start-local-world`: the join screen's button on the static site ("Start a world in this
  browser", or "Open my world" once one exists); `join-button` is shown only when the page comes
  from the Node host, `start-local-world` only on the static site.
- `single-host`: the join screen's notice that the world is open in another tab of this browser.
- `key-warning`: the card that asks for a key export once a land is claimed (not shown while the
  help card or the account panel is open); `key-later` snoozes it.
- `btn-account`: opens `account-panel` (the overlay; its card carries `panel` while open).
- `export-key`, `import-key`: one visible at a time (`export-key` in the key warning or the
  account panel, `import-key` on the join screen or in the account panel); address them with
  `getByTestId(id).filter({ visible: true })`. `import-key` opens a file chooser.
- `forget-key` (account panel), `confirm-ok` / `confirm-cancel` (the confirmation dialog).
- `ai-local`: the "Connect my AI" block shown instead of the MCP commands when the world runs in
  the tab (stage 2 `ai-helper`): the helper commands, the link and the pairing code.
- `ai-link-start`: "Link my AI" (also "Link again"): the page looks for helpers on
  ws://127.0.0.1:47800-47809 (each closed port logs a WebSocket console error in both engines, so a
  scenario that clicks it without a helper must expect those). Hidden while searching or linked.
- `ai-link-state`: the link state; its `data-state` is `off`, `searching`, `waiting` (a code is
  shown), `linked`, `notfound` or `lost`; the text names the AI client once linked.
- `ai-pair-code`: the pairing code (`ABCD-EFGH`), visible only in `waiting`.
- `ai-unlink`: "Unlink" while linked, "Cancel" while searching or waiting.
- `ai-port`: the port of a helper started with `--port N` (scanned first; kept in the browser).

The chain of the world in the tab (stage 2 `chain-core`, read only):

- `chain-height`: the block height under the minimap ("Block N"; the number is the height), shown
  once the world runs in the tab.
- `chain-alarm`: the notice that this tab computed another world state than its chain records
  (hidden unless an alarm happened).
- `chain-discarded`: the notice that the world moved to another branch and the last minutes were
  discarded (hidden unless that happened; never in solo play).

`window.__game.chain`: `height`, `hash` (last block), `genesis` (genesis id), `alarms` (count),
`lastAlarm`, `discarded` (list of moves), `exportBlocks()` (a Promise of the kept chain:
`{format: 'erafaber-chain', genesis, id, keepers, upgrades, base, blocks}`, SPEC.md "Chain") and
`stats()`.

The relay link (stage 2 `relay-link`, read only; no new `data-testid`: the page shows nothing of it
yet, the reserve notice is delivery `one-world`):

- `window.__game.relay`: `null` until a `RelayLink` is open in the page, then the latest open link's
  `stats()`: `provider` (`relay` or `broadcast`), `usingReserve`, `relays` (per relay: `url`, `role`
  own/reserve, `state`, `connected`, `subscribed`, `connectMs`, `echoMs`, `echoMedianMs`,
  `echoWorstMs`, `echoSamples`, `accepted`, `refused`, `rateLimited`, `reconnects`...), `land`,
  `transport`, `rooms` (ids), `counts` (`delivered`, `duplicates`...), `dropped` (per reason).
  A scenario opens a link with `import('/relay-link.js')` (the module instance the page uses).
- `window.__game.webrtc`: `removed` (the RTC names the guard `client/no-webrtc.js` removed at
  start-up) and `gone` (no RTC global left); the host worker's `local.stats()` has the same as `webrtc`.

The page's link object is `window.__game.aiLink` (`state`, `view()`, `port`, `client`, and `socks`, the
scan's open sockets, each with `helper` true once it greeted as a helper: the `helper` scenario waits
for every one to be a helper before pairing, since Firefox logs a console error for a socket the page
closes while it is still connecting); the helper
runs as `node helper/index.js --ports A-B` with MCP on stdin/stdout and its port in the stderr line
`erafaber-helper: listening for the game tab on 127.0.0.1:<port>` (it accepts pages from
`http://127.0.0.1:*`, so the `site` scenario's server works).

Every `btn-*` must open something marked `panel`, and `Escape` (or the same button again) must
close it. Outside the DOM the scenario uses two things: the server's `World` (same process) for
where units and trees are and whether an order arrived, and `window.__game.w3d.toScreen(x, y, z)`
to turn a world point into a screen point. `site` has no server `World`: it reads units, orders, nodes, stock
and the key from the page (`window.__game.units.latest`, `nodes`, `me`, `land`, `account.pub`) and the
worker's clock from `window.__game.local.stats()`; `local.stall(ms)` blocks the worker. A click is only made where `elementFromPoint` is the
game canvas, so HUD panels never receive it.

## Browser

No browser is downloaded. `playwright-core` (a dev dependency, which never downloads browsers)
uses, in order: the executable in `ERAFABER_CHROMIUM`; Playwright's full Chromium
(`channel: 'chromium'`) in its cache (`~/.cache/ms-playwright`, or `PLAYWRIGHT_BROWSERS_PATH`); the
headless shell; any cached `chromium_headless_shell-*`. The full Chromium is preferred because the
headless shell takes about 5 s per screenshot of the WebGL scene. The one used is reported in the
summary (`metrics.chromium`). If none starts, the scenario fails saying so; use `--no-browser` on
machines without one.

## Determinism scenario: reading a failure

`lib/det-script.mjs` is the scripted game. It imports nothing (the `World` class and hash helpers
are passed in) so the same file runs in Node and in the browser page; keep it that way. Each
checkpoint is `[tick, stateHash, hash of the events since the previous checkpoint]`. When two runs
disagree, the scenario re-runs both sides hashing every tick between the last equal checkpoint and
the first different one, captures the canonical state (`canonicalJson(snapshot({ secrets: false }))`)
at the first differing tick and the tick before, and diffs them with `lib/state-diff.mjs`
(`diffStates(a, b)` → first differing path such as `units[0 id=u525].needs.hunger`, both values,
count). The failed check's detail and `metrics.<side>Divergence` hold the result. A module that
does not import in the browser fails the scenario with the module and the engine's error.

## Adding a scenario

Create `scenarios/<name>.mjs` exporting `name`, `description` and `async run(ctx)`, and add the name
to `ORDER` in `run.mjs`. `run` returns `{ metrics, checks }`; build it with `Report` from
`lib/check.mjs` (`ok`, `equal`, `atLeast`, `below`, `throws`, `succeeds`, `metric`). A scenario
passes when it recorded at least one check and all passed; an exception or a timeout (90 s, 120 s
for the browser, 150 s for `chain`, 300 s for `site`, 180 s for `helper`, 240 s for `relay`) fails it. `ctx.outDir` is the output folder. `lib/sim.mjs` has in-process helpers
(`newWorld`, `advance`, `unitsOf`, `give`, `clearNodes`...); `lib/live.mjs` starts the shared live
server and has WebSocket and MCP clients.
