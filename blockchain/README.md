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

## What is open

`docs/DESIGN.md`, the end of "The World is its programs": who is an active participant when one
person holds many keys, what a vote costs the validator's owner, whether a rule of all can be
undone, how fast the box is.
