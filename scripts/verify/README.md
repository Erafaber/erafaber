# Verification suite

`npm run verify` runs end-to-end scenarios against the real game code. It complements `npm test`
(unit tests): each scenario plays a whole situation, records measurements and checks them against
stated thresholds.

```
npm run verify                         # every scenario
npm run verify -- --no-browser         # skip the Playwright scenarios (browser, site)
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
| `live` | Starts the real server (`startServer`) on a free port with a temporary data file. WebSocket join gets `welcome`; a `move` order moves a unit in the state stream; an order on a foreign unit answers an error. MCP: 401 without or with a wrong token; `initialize` (server name `erafaber`), `tools/list` (every SPEC tool), `get_land`, `place_parts` dry run and real, `craft`. A player cannot remove, order, dismiss or delete another land's parts, units or nodes, nor pass `plot_id`. | All exact. |
| `browser` | Playwright with a Chromium already on disk, against the same live server: join, click a settler (selection panel), right-click one of the land's trees (the server must receive a `gather` order on that tree for that settler), open and close every panel, count console errors and page errors. | Zero console errors; every panel opens and closes. |
| `site` | The static site with no server (stages 2 `solo-in-browser` and `identity`). Builds it with `scripts/build-site.mjs --out <temp dir>`, serves it with `scripts/serve-site.mjs --port 0` (its `_headers` CSP), and in Chromium (required) and Firefox (when cached), in a fresh context each: `start-local-world` (no `join-button`); `key-warning` shown, `key-later` hides it; `btn-connect-ai` shows `ai-local`; a settler is clicked and a tree right-clicked on the canvas, the order is read from the page; wood rises; `local.stats().tick` against wall time and the settlers' needs over 10 s or more; `local.stall(8000)` then catch-up while a 16 ms page timer measures the main thread; a reload resumes by itself; a second tab shows `single-host` and takes over when the first closes (`runBeforeUnload`); `btn-account` → `export-key` (download), Escape, `forget-key` → `confirm-ok` (page reloads keyless), `import-key` with the downloaded file on the join screen, `start-local-world`; then `checkIdentity` (lib/identity-browser.mjs). | `/api/health` 404 and a CSP header; gather order on the clicked tree; wood rises within 30 s; ticks per second within ±10% of `TICK_HZ`; needs of at least one settler change; back on time within 2 s of the stall, ticks within 10% of wall time, none dropped, bulk catch-up ticks, worker slice ≤ 50 ms, page gap ≤ 250 ms; reload and takeover (≤ 10 s): same player, plot and key, wood not lower, same unit count, tick not lower; key file = this land's public key; after forget no stored key and not in game; after import same player, plot and key, wood not lower, no `key-warning`; zero console errors (page and worker), page errors, failed requests, HTTP ≥ 400 and CSP violations (`securitypolicyviolation` events and CSP console messages). |

In-process scenarios advance the world with `world.tick()` (one fixed tick of 1/`TICK_HZ` s; there is no dt
argument): `economy` to `market` take a few seconds together, `determinism` about 4 s with Chromium.
`--no-browser` also skips the cross-engine part of `determinism` (recorded as `metrics.engines`).
The browser scenario takes about 40 s (software WebGL).
`site` takes about 80 s in Chromium and 45 s in Firefox (about 2 min with the build); its timeout
is 240 s. `--no-browser` skips `browser` and `site`. Its screenshots and the downloaded key file go to
`<output>/site-<engine>/`.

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
- `ai-local`: the "Connect my AI" placeholder shown instead of the MCP commands when the world runs
  in the tab.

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
for the browser, 240 s for `site`) fails it. `ctx.outDir` is the output folder. `lib/sim.mjs` has in-process helpers
(`newWorld`, `advance`, `unitsOf`, `give`, `clearNodes`...); `lib/live.mjs` starts the shared live
server and has WebSocket and MCP clients.
