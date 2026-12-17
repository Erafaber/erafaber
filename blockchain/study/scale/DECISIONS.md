# The maintainer's decisions on the study (2026-12-17)

The questions are those of section 2 of `REPORT.md`. Where the answer differs from the study's
recommendation, the line says so. These decisions are not yet written into
`blockchain/CONTRACT.md` and `docs/DESIGN.md`; section 3 of the report names the places.

| # | Question | Decided |
|---|---|---|
| D1 | How the World is computed | Regions of one land; the player's node runs its own region; a jury runs it again; two minutes for objections on what leaves it |
| D2 | Jurors of a region's block | 3, on every block |
| D3 | The seed of the jury's draw | Something the producer can neither choose nor know when it fixes its result. To be designed and attacked before the jury of runs is built |
| D4 | The cost of a proven false result | The whole deposit, for the producer and for the jurors who signed it |
| D5 | Who the jurors of a run are | Every node with a deposit, no AI needed, unpaid: a duty that goes with the deposit. Proposals stay judged by AIs |
| D6 | A fight across a border | The regions are run as one while they fight, the tick sees the neighbour's units near the border, and a ceiling limits how many lands may be joined |
| D7 | What stops being ticked | Needs and timers, computed when read. Walking and work stay ticked |
| D8 | Engine work | **Differs.** The small changes now (Era version 4: `fuel()`, the decimal built-ins, the corrected prices), and the WebAssembly engine is a certain delivery, right after the game is on the chain, not "only if a measurement asks". The maintainer's words: no limits on what fits inside a land |
| D9 | The safety margin | The wrong price corrected now; the factor stays 10 until the worst case is measured on more than one machine; then set, not below 5 |
| D10 | Firefox | **Differs.** The World supports Chrome and the browsers of its family only; Firefox does not enter. Every limit is planned on Chromium's figures. The Firefox investigation (step 2 of section 5) is dropped |
| D11 | The delay of an order | **Differs.** The screen runs the rule ahead for the player's own units. Known cost (measured): the cheapest form was off by more than a unit in 12 % to 17 % of the unit-seconds of a busy scene, so a visible correction must be handled, and the node does that work again |
| D12 | The far view's summary | Checked state for the ground and the buildings, remade only when they change; where the units are stays a look |
| D13 | Fuel limit of one look | 100,000 for one thing |
| D14 | A region whose only player is away | **Differs.** The common chain keeps a compressed copy while the World is small; past a measured size the keeping passes to the region's last jurors (300,000 lands would be about 4 GB on every node) |
| D15 | The order of construction | Engine changes, the game's state by region, the game onto the chain, then the split |

What the decisions change in section 5 of the report: step 2 is dropped; step 16 (the WebAssembly
engine) moves to right after step 6; Firefox leaves every test and measurement of the chain; the
design's "Firefox on desktop ... full nodes" (`docs/DESIGN.md`, G11) changes.
