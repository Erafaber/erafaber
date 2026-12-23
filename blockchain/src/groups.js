// A group and its budget (blockchain/CONTRACT.md row 9b): chain version 6. A group is the programs joined by live links
// that stand (links.js keeps which, in the state); a program with none is a group by itself. Plain ES module, the same
// in Node and in a browser; deterministic. Used by messages.js, rules.js and chain.js, which run programs.
//
// THE BUDGET. In each block a group has `whole` fuel: what each of its programs brings (the genesis's programFuel) added
// up, at most the genesis's groupFuel. No author names it: who could would always name the most. The chain's own
// programs that link nobody but hold everyone's work (chain.faber) have the ceiling alone. What its runs SPEND is taken
// from it, never what they reserve, and all of them are the group's:
//   the asks its programs decide    (links.js)       at most whole / GROUPS.asks a block
//   the messages applied to them    (messages.js)    at most whole / GROUPS.mail
//   the rules that run by themselves (rules.js)      no bound of their own: what is left
//   the orders that call one of them (chain.js)      those of who owns none of its programs: whole / GROUPS.others
// A run is charged to the group of the program it starts in, with all it does along links (inside the group) and in slot
// entries and reading entries of others (they work for the caller). An order's own fixed part, an install, a vote and an
// unlink are the block's, not a group's.
//
// SLOWER means, when the work does not fit: a message and an ask wait; an order is held back by the block's author, and a
// block that holds one past the budget is refused by every node (`late`); a rule misses that block's turn. Only that
// group: nothing here is shared with another. A run that finds less than a whole budget and ends for want of it was cut
// by what others spent: it is not a failure of its own. A run that has a whole budget and ends for want of fuel is one,
// so no run blocks its group for ever (carrying a run over to the next block is row 13).
//
// WHAT A RUN CAN TELL. fuel() gives the same whatever the group had left (box.js `shown`): the limit a run is told is a
// constant of the chain, so nothing a program computes depends on who shares its group.
//
//   ~in/<program>     the group it is in (absent: alone)
//   ~group/<id>       its programs, sorted; id: the first of them (written by links.js alone, at the end of a block)

import { parseCanon } from './canon.js';
import { GROUPS } from './limits.js';

export const GKEY = Object.freeze({ in: (p) => '~in/' + p, group: (id) => '~group/' + id });

/** The programs of the group `name` is in, sorted: [name] when no link of it stands. */
export function membersOf(state, name) {
  const t = state.get(GKEY.in(name));
  return t === undefined ? [name] : parseCanon(state.get(GKEY.group(parseCanon(t))));
}

/**
 * Who may sign for a program, by its name: a participant's key, or null (a thing's and the chain's belong to no one). The
 * participant of a copy of a rule, "chain.<rule>.<participant>" (chain version 7; before it no program has such a name).
 */
export function ownerOf(name) {
  const at = name.indexOf('.'), first = name.slice(0, at);
  if (first === 'home') return name.slice(at + 1, name.indexOf('.', at + 1));
  if (first === 'chain') { const copy = name.indexOf('.', at + 1); return copy < 0 ? null : name.slice(copy + 1); }
  return first === 'thing' ? null : first;
}

/** The budgets of a block's groups, as its runs spend them. The groups are those that stood when the block began. */
export class Meter {
  #state; #params; #groups = new Map(); #of = new Map();
  constructor(state, params) { this.#state = state; this.#params = params; }

  /** The group of a program: {id, members, whole, left, asks, mail, others (left of each lane), owners, orders}. */
  of(name) {
    let g = this.#of.get(name);
    if (g !== undefined) return g;
    const members = membersOf(this.#state, name), P = this.#params;
    g = this.#groups.get(members[0]);
    if (g === undefined) {
      const whole = name === 'chain.faber' ? P.groupFuel : Math.min(P.groupFuel, members.length * P.programFuel);
      const part = (n) => Math.floor(whole / n), owners = new Set();
      for (const m of members) { const o = ownerOf(m); if (o !== null) owners.add(o); }
      g = { id: members[0], members, whole, left: whole, asks: part(GROUPS.asks), mail: part(GROUPS.mail), others: part(GROUPS.others), owners, orders: 0 };
      this.#groups.set(g.id, g);
    }
    for (const m of members) this.#of.set(m, g);
    return g;
  }

  /** The lane of an order of `signer` in a group: 'others' when the group's programs have owners and it is none of them, else null (what is left). */
  laneOf(g, signer) { return g.owners.size > 0 && !g.owners.has(signer) ? 'others' : null; }
  /** What a run in `lane` (null: none of its own) may spend now, and what it could at most in a block of its own. */
  room(g, lane) { return lane === null ? g.left : Math.min(g.left, g[lane]); }
  whole(g, lane) { return lane === null ? g.whole : Math.floor(g.whole / GROUPS[lane]); }
  spend(g, lane, fuel) {
    g.left -= fuel;
    if (lane !== null) g[lane] -= fuel;
    if (g.left < 0 || (lane !== null && g[lane] < 0)) throw new Error('chain defect: a group spent more than its budget');
  }
  /** What the block's groups spent: [[id, fuel], ...] by id (for tests and measurements). */
  spent() { return [...this.#groups.values()].map((g) => [g.id, g.whole - g.left]).sort((a, b) => (a[0] < b[0] ? -1 : 1)); }
}
