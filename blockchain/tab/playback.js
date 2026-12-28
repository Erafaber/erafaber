// When the page is told what (blockchain/CONTRACT.md, "Row 12c4"). A block brings ten states at once, one for each tenth of its second: they go out a tenth of a second apart, so that units walk on from block to block. What a block
// changed besides goes out with the first of them, so that a player sees at once what he asked for; blows, deaths and health go out with the last, when the units are there.
//
//   const play = new Playback({ clock, timers, post }); play.block(states, messages); play.stop()
//     clock: () -> ms that only ever grow (a stopwatch): one that can be set back would hold the states for as long
//
// A block that comes late moves the states after it by as much, once: from then on they wait that long, and the next one that is as late is not seen. More than AHEAD states waiting (blocks that came together) go out faster, never skipped,
// since each says only what changed. A tenth in which nothing changed is said too: the page times how it draws by how often it hears.
const TENTH = 100, AHEAD = 14, LATE = new Set(['hit', 'kill', 'destroyed', 'raid']);

export class Playback {
  #clock; #timers; #post; #queue = []; #timer = null; #due = 0; #shots = []; #loot = [];
  constructor({ clock, timers, post }) { this.#clock = clock; this.#timers = timers; this.#post = post; }
  get waiting() { return this.#queue.length; }
  block(states, messages) {
    // everything anew: what was to come goes with it, but for what happened
    if (messages.some((m) => m.t === 'welcome')) { this.stop(); for (const m of messages) this.#send(m); return; }
    const late = (m) => m.t === 'hp' || (m.t === 'event' && LATE.has(m.kind)), after = messages.filter(late);
    for (const m of messages) if (!late(m)) this.#post(m);
    if (states.length === 0) { for (const m of after) this.#post(m); return; }
    states.forEach((state, i) => this.#queue.push({ after: i === states.length - 1 ? after : [], state }));
    if (this.#timer === null) { const now = this.#clock(); this.#due = Math.max(now, this.#due + TENTH); if (this.#due <= now) this.#next(); else this.#wait(now); }
  }
  /** What waits is let go; what happened in it is said. */
  stop() { if (this.#timer !== null) this.#timers.clearTimeout(this.#timer); this.#timer = null; for (const { after } of this.#queue.splice(0)) for (const m of after) if (m.t === 'event') this.#post(m); }
  #send(m) { if (m.t === 'state') { this.#shots = m.shots; this.#loot = m.loot; } this.#post(m); }
  #wait(now) { this.#timer = this.#timers.setTimeout(() => { this.#timer = null; this.#next(); }, Math.max(1, this.#due - now)); }
  #next() {
    const x = this.#queue.shift(); if (x === undefined) return;
    this.#send(x.state ?? { gone: [], loot: this.#loot, moves: [], shots: this.#shots, t: 'state', units: [] });
    for (const m of x.after) this.#post(m);
    if (this.#queue.length === 0) return;
    const now = this.#clock(); this.#due += this.#queue.length > AHEAD ? TENTH / 2 : TENTH; if (this.#due < now - TENTH) this.#due = now; // (its timers stood still)
    this.#wait(now);
  }
}
