# Blockchain

A chain whose validators are AIs: the part of Erafaber's new foundation that can be built and
tested on its own (`docs/DESIGN.md`, "The World is its programs"). It lives in this folder so that
work on it does not wait for, or block, the game.

## What it is

- **Everything is a program.** The chain keeps a registry of programs. An order is always a call
  to a program that exists; there is no other kind of order.
- **Computers run, AIs judge.** Every node runs a call in a closed box (the same result on every
  computer, a fuel limit per block, no network, clock, file or chance) and checks signatures and
  counts. Whether a new program may exist is a judgement, and that is the validators' part.
- **The validators are AIs.** A proposal goes to validators drawn by lot; each one's AI judges it
  by the charter and returns a signed vote: approve, approve with corrected numbers, or refuse
  naming what is missing. Nodes count the votes; they never judge.
- **Three sizes of program, three ways in.** Mine: installed by my signed order, acts on what is
  mine. A new thing: three validators, 2 of 3. A rule of all: a vote of all active participants,
  more than 2/3, in force later at an agreed block.
- **Only the chain is fixed**: blocks, signatures, key custody, the box, the registry, the draw,
  the count and the block of activation. Everything else is a program and can be changed by vote.

## Boundaries

- This folder imports nothing from the game (`sim/`, `client/`, `server/`, `helper/`, `cloud/`),
  and knows nothing about lands, settlers or maps: it speaks of participants, programs, calls,
  proposals and votes. The game will use it; it does not use the game.
- Plain JavaScript ES modules that run unchanged in Node and in a browser; deterministic (no
  wall clock, no `Math.random`); no runtime dependency.
- A validator's AI is behind an interface, so the tests use scripted validators and never call
  a real AI.
- Its tests live in `blockchain/test/` and run with `npm run test:chain`.

## Order of work

The study of the box is done (`blockchain/study/REPORT.md`, 2026-12-15): three prototypes were
built and attacked, and the maintainer chose the game's own language, interpreted first, with
everything running in the box from the first version. What is built, in which order and what
each delivery must prove is in [CONTRACT.md](CONTRACT.md). `blockchain/study/` is evidence: no
product code imports from it.

Delivery 1, the box (Era version 1), and delivery 2, state and calls between programs (Era version
2), are built: `src/`, their tests and vectors in `test/`, and the description given to AIs in
[LANGUAGE.md](LANGUAGE.md). The reasons behind their numbers are in `NOTES.md`, "Blockchain: the
box" and "Blockchain: state and calls". A program is identified with its language version:
version 1 programs give what they gave before version 2 existed.

## The box (`src/`)

| File | What it is |
|---|---|
| `box.js` | the box: `compile(source, version)`, `run(program or source, inputText, options)`, `digestOf`, `digestOf2`, `tableOf` (the options are at its top) |
| `box-worker.js` | the box in a worker of its own, for a page (the message protocol is at its top) |
| `limits.js` | the chain's fixed limits: source, nesting, depth, fuel, memory, input, result; version 2: keys, kept values, strings, reach, names |
| `prices.js` | the price lists of versions 1 and 2 (fuel and memory), and the factor of the price test |
| `codes.js` | the six endings and the reason codes (`REASON_V2`: those version 2 adds) |
| `compile.js`, `opcodes.js`, `machine.js` | the compiler and the register machine (calls between programs are frames of its own stack) |
| `store.js` | the store's interface (get, put, delete, scan), `MemoryStore`, and the overlay that holds a run's writes |
| `reach.js` | declarations of reach: checked, canonical text and digest, filled for a run, intersected through calls |
| `state.js` | what a version 2 run has beside its registers: the store, the reach in force, the frames of calls, text and sort |
| `values.js`, `sha256.js`, `capture.js` | values, the input reader and the result writer; the digest; the captured host functions |

A run ends in exactly one of ok, fault, out of fuel, out of memory, too deep, refused. Its digest is
SHA-256 of the box's version, the ending and reason codes, the fuel used and the result's bytes, and
in version 2 the keys written and deleted with their value bytes. In version 2 the writes reach the
store only when the whole run ends ok.

## Tests (`test/`)

```bash
npm run test:chain                          # Node: unit tests, vectors (both orders), price test, memory test (~30 s)
node blockchain/test/engines.mjs            # every vector in Node, Chromium and Firefox (in a worker), and the price test in each (~2 min)
node blockchain/test/engines.mjs --speed    # also calls a second of the samples and of a trade
node blockchain/test/build-vectors.mjs      # adds the vectors of new definitions (vector-defs.js); never rewrites one
```

`test/vectors/*.json` are the conformance vectors, one a line: the samples (`samples.json`), the
study's attacks on candidate A (`attacks.json`), the three faults the study found in it
(`faults.json`), every ending, reason and limit (`language.json`), and Era version 2 (`state.json`:
the store, reach, calls, entries, text and sort, and the trade of `programs/trade.era`); a version 2
vector holds its store before (in its options) and after (`storeAfter`).

## What is open

`docs/DESIGN.md`, the end of "The World is its programs": who is an active participant when one
person holds many keys, what a vote costs the validator's owner, whether a rule of all can be
undone, how fast the box is.
