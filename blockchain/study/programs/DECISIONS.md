# The maintainer's decisions on the study (2026-12-22)

The questions are those of section 9 of `REPORT.md`, with its numbers. Every answer below is the
option the study recommends. They are written into `blockchain/CONTRACT.md` and `docs/DESIGN.md` ("The
World in groups of programs" in both) and `ROADMAP.md` (3g, 4a, 4b, 4d).

| # | Question | Decided |
|---|---|---|
| 1 | The unit of the World | The program and the keys it owns. A player's land is programs the player links as they like. Replaces "regions of one land" (D1 of `../scale/DECISIONS.md`) |
| 2 | A pure call of another program: on which data | Always the last block's. It never joins the two |
| 3 | A group that would grow past its ceiling | The new link does not stand, oldest links first. The call is refused and the program decides; the chain never turns it into a message by itself |
| 4 | How a block's messages for one program are applied | In runs of bounded size; a run that faults is done again a message at a time |
| 5 | What bounds the work a stranger's messages put on a node | The receiver states a queue size and a limit a sender; the sender pays |
| 6 | Where goods that change hands live | In one program that keeps them; a transfer is a message to it |
| 9 | Who keeps popular programs from taking live writing calls from everyone | The charter: the AIs that judge a new thing refuse a program meant for many that takes writes otherwise than by message or by a slot for each caller. The ceiling is the net |
| 10 | How long an unused link stands | It closes after a few blocks without use |

## Not decided yet

- Of this study: 7 (a group's budget), 8 (a run that does not fit its block; the same question as 5
  of `../fuel/REPORT.md`), 11 (where messages travel), 12 (whose digest). 11 and 12 rest on
  reasoning only: nothing was measured.
- Of the fuel study (`../fuel/REPORT.md`, section 8): 1, 2, 3, 5 and 6 (4 and 7 are answered in
  `../fuel/DECISIONS.md`). Its questions 1 and 2 speak of regions and must be asked again for groups
  of programs.

`blockchain/CONTRACT.md` says before which delivery each one must be answered.

## Known when deciding, to settle in the deliveries

- The size of the ceiling. 16 programs a group is too many when they are heavy (section 7); a
  ceiling that counts work was not measured.
- What a sender learns when its message is refused (decision 5).
- An accepting rule that sees the room left in the group (decision 3): a member that accepts a
  stranger first gives its own group's places away.
- The limit of the program that keeps the goods: about 20,000 trades a block on one node
  (decision 6). One keeper for each kind of goods was not measured.
- How many blocks "a few" is (decision 10).
