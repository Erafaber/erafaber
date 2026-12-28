// The clock of a World that one tab keeps alone (blockchain/CONTRACT.md, "Row 12c4"): this computer's when the World is opened, and from then on so much later as a stopwatch says. A clock that is set, by hand or by the system,
// while the page is open so moves no block; and one that ran ahead when the World was last played, and is right again, does not hold it: atLeast lets it go on from its own last second. Nobody else is there to agree with; where others
// are (row 12c5) the clock is this computer's own, for the driver tells the player when it is wrong (src/keeper.js).
//
//   const time = new WorldClock({ clock, stopwatch }); time.now() -> ms since 1970; time.atLeast(ms)
export class WorldClock {
  #from; #at; #stopwatch;
  constructor({ clock, stopwatch }) { this.#stopwatch = stopwatch; this.#from = clock(); this.#at = stopwatch(); }
  now = () => Math.floor(this.#from + this.#stopwatch() - this.#at);
  atLeast(ms) { this.#from += Math.max(0, ms - this.now()); }
}
