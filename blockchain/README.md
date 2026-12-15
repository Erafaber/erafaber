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

Each step is usable and tested alone. The first is a study, because the choice of the box
decides whether the rest holds.

1. **The study of the box.** The language of programs and how it is metered; proof of the same
   result in Node, Chromium and Firefox; how many calls fit in a block of one second. Its result
   is this folder's contract (`blockchain/CONTRACT.md`).
2. **The box.** Run a program with fuel; out of fuel is a result, not a crash; nothing outside
   the box is reachable.
3. **The registry and calls.** Seed programs, a signed call, blocks, a state every node agrees
   on. A program of mine, installed by a signed order.
4. **Proposals and validators.** The draw from the block, the validator interface, signed votes,
   the count; corrected numbers; with too few validators, a proposal works for its author only.
5. **A rule of all.** The vote of all active participants, the delay, the activation block; the
   charter as a program of the registry.
6. **Review and credits.**
7. **The game uses it.** Erafaber's chain (`sim/chain.js`) and rules move onto it, one family at
   a time (`ROADMAP.md`, stage 3).

## What is open

`docs/DESIGN.md`, the end of "The World is its programs": who is an active participant when one
person holds many keys, what a vote costs the validator's owner, whether a rule of all can be
undone, how fast the box is.
