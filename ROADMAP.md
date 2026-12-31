# Roadmap

Each stage ends playable. The reasons behind the choices are in `docs/DESIGN.md`; the detail of what is on the chain, row by row,
is in `blockchain/CONTRACT.md`.

## Done

- **The game**: lands with settlers who get hungry, thirsty and tired; free-form parts, materials, stations and crafting; a market with
  escrow and blueprints; raids, walls, gates, ballistas and truce.
- **No game server**: a static site whose tabs are the nodes, one relay on the site's own address, a key made in the browser. The
  player's own AI runs the land through a small helper on the player's computer.
- **The chain** (stage 3, `blockchain/`): programs in a language of the game's own, run in a closed box with fuel; a registry; proposals judged by
  validators that are AIs, a vote of all for the rules, reviews, new versions, and $FABER for those who validate.
- **The game on the chain**: every rule of the game is a program. One World of 24 lands, made from its own beginning, whose lands
  write the blocks in turns. The relay keeps the last copy and runs its blocks before it takes it.

## Next: the rest of stage 3, the World is its programs

`docs/DESIGN.md`, "The World is its programs" and "Open-ended inventions".

- **The first publication of this World** is the maintainer's (`cloud/README.md`).
- **The WebAssembly engine**, a certain step (row 13): the same results and the same fuel as the interpreter's, faster, so that nothing
  has to be left out of a land.
- **Settlers who die of thirst beside water.** An order ends a care, so an AI that sends its orders again every 2 s interrupts the 3 s a drink
  takes (`BACKLOG.md`, "The rules of the game"). The remedy changes `blockchain/game/land.era`: another World if it comes before the publication, a
  new version of that program if it comes after.
- **Programs on the player's machine** (3a). The helper becomes an interface for programs the AI writes: documented data shapes, events to wait
  for, one call for what a routine needs. An example routine keeps a land fed and working with no message from the player. Nothing of the
  World changes.
- **Players' new programs, in the game.** What the chain can do becomes something players do: a program of mine that acts on my land; a new
  thing (an item, a machine, a building) with its recipe, its numbers and its look; the judging of others' proposals; the vote on a rule.
- **Knowledge and the interface** (3h). The right to make a thing: teaching, studying a specimen, reinventing. Interface programs, apart
  from the player's key.

## Stage 4: the planet

`docs/DESIGN.md`, "The planet" and "One world, one continuous map". The World becomes planet Earth at its real size. Each step ends playable:

- **4a. The study.** Scale (a step against a metre, a land against a place), the public data sets and their size in a static site, what is
  habitable, how a tab holds a planet. No code; its result is the stage contract. The part on how the World holds N players is done
  (`blockchain/study/scale/`, decided on 2026-12-17, and `blockchain/study/programs/`, decided on 2026-12-22: groups of programs checked by a jury
  of 3, `docs/DESIGN.md` "The World in groups of programs"); the scale of a step against a metre and the public data are not.
- **4b. A planet in one tab.** Real coordinates, the coarse real data, an endless map of invisible regions (places of the map: what is computed and
  saved apart is a group of programs), the ground program answering a region's grid (row 22). The player chooses a habitable place and starts
  there. Playable alone.
- **4c. Exploring.** The map starts hidden; settlers travel and reveal it; the explorer's AI describes what a place holds according to reality, and
  other lands' AIs judge the description as they judge an invention. Barriers stop settlers.
- **4d. The shared planet.** Groups of programs checked by a jury of 3 drawn by deposit, its draw out of the producer's reach, the cut of the whole
  deposit for a false result, the common chain as a tree of digests; messages between nodes, groups that form and part under a ceiling, groups
  asleep and awake, all of it over the real relay (rows 14 to 19); trade between lands that are far apart. Open: who orders the blocks; one
  person holding many keys, urgent before it.
- **4e. Genesis of the World.** Formats frozen; the test World of 24 lands is discarded and everyone starts on the planet. Transport inventions
  (boat, cart, clothing for the ice) gain their effect. The first version of the explorer page.

## Later

- Relaying through other players, light clients on phones, a second device per player.
- The helper as a validator with the tab closed.
- Explorer search, market and raid history, archive mode.
- Ammunition, armour and area damage.
- Construction time and food variety.
