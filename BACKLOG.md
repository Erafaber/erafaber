# Backlog

Known minor problems, compiled from reviewer reports. None of them blocks play. Each entry gives
the area, the problem and a suggested fix. When you fix one, delete its entry. New minor problems
found while verifying go here too (see CONTRIBUTING.md).

## Simulation

- **Needs (`server/needs.js`).** `_orderInterruptsCare` ends a care even when hunger or thirst is at 0, so an
  AI that re-sends an order every 2 s interrupts drinking before `drinkS` (3 s) finishes and the
  settlers die of thirst next to a pond. Fix: do not end a care whose need is at 0, or at least
  not once it is eating or drinking; or keep the care progress when the same care is planned again.
- **Gathering (`server/units.js`).** A settler waiting on a regrowing fruit bush never stops picking, so food
  fills the stockpile (the "stockpile full" notice repeats) and nothing tells the player. Fix: let
  a food gatherer wait while food in stock is high (for example above 60), or say in the notice
  that food is filling the stockpile.
- **Recruiting (`server/units.js`).** Recruiting with an explicit x, z only checks the centre point, so a ballista
  (radius 0.6) can spawn half inside a rock. Fix: check a circle of the unit radius against nodes,
  parts and stations, or snap to `nav.nearestFree`.
- **Pathfinding (`server/units.js`).** A search to an unreachable goal can use the whole 8 ms path budget of a tick, and
  the path queue is first in, first out. A client sending many move orders into a closed ring can make
  other players' units wait seconds for a path. Fix: serve the queue round robin per land, cache the
  "unreachable" result per goal cell for a few seconds, or lower `maxExpand` for goals inside a blocked region.
- **Combat (`server/units.js`).** `WEAPONS[].vsParts` is applied to parts only; melee hits and shots still do full
  damage to stations, so a crossbow breaks a crate (80 hp) in four bolts although solid stations
  block movement like walls. Fix: apply the same multiplier to stations, or document the difference in `get_rules`.
- **Stockpile move (`server/world.js`).** `_checkStockpileMove` counts any foreign unit within `STOCKPILE_MOVE.FOREIGN_NEAR` (12), which
  covers the whole adjacent wild strip, so one idle foreign settler parked there blocks the move
  forever. Fix: count only foreign units on the land, or units with a raid or attack order against it, or use a shorter distance.
- **Truce (`server/world.js`).** Truce starts `TRUCE.OFFLINE_S` after the owner disconnects even during a siege, so
  closing the tab ends an attack, and an offline second account can hold goods safe from raids.
  Fix: no truce while `player.attackedAt` is recent, and keep goods received by gift or trade raidable for a while.
- **Land reclaim (`server/world.js`).** `reclaimIdlePlots` treats a land with no parts and no stations as empty and frees it
  after `IDLE_PLOT_MINUTES` even when it holds a large stock, tools, extra units or blueprints.
  Fix: count those as built for the long threshold, or at least document it.
- **Node placement (`server/world.js`).** `_scatter` can put a tree 1.75 to 2.0 from a pond's centre, so the canopy hides most of
  the pond at normal zoom. Fix: keep trees about 2.5 or more from a pond.
- **Balance (`server/world.js`).** With three settlers on a fresh land every nearby tree is cut within about a
  minute (wood 10 to 66), then all settlers go idle and no notice or feed entry appears in that minute.
  Fix: more or regrowing trees near the start, or a notice that points to farther trees when the near ones run out.

## Network

- **Market broadcast (`server/index.js`).** Every market change sends the full offer list to every socket with no debounce; with 24
  players and 20 offers each that is about 213 KB per message, and a client cycling offer and cancel
  multiplies it. Fix: debounce the broadcast (about 200 ms), send deltas, and/or rate-limit market operations per player.
- **Saving (`server/index.js`, `server/world.js`).** `world.save()` writes synchronously every 10 s; a full world is about 9 MB and takes
  more than one tick to write. Fix: write asynchronously (`fs.promises.writeFile` of the serialised
  string), or save blueprints only when they change.
- **Join rate limit (`server/index.js`).** When the new-player rate limit holds a join, the login screen shows no
  error (nothing after 20 s), so the player does not know why the HUD never appears. Fix: send an
  error message with a retry time and show it on the login screen.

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
