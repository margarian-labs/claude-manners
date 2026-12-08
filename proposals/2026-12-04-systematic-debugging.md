---
id: 2026-12-04-systematic-debugging
title: Systematic debugging - root cause before fix
kind: add
level: recommended
part: skill-systematic-debugging
touches:
  - skills/systematic-debugging/
tokens_always_on: "+45"
tokens_how: estimated chars/2.6
quality: tried
risk: A skill folder in your config folder. Instructions and one helper shell script (find-polluter.sh) that Claude runs only on purpose. No network.
undo: Roll back this run (rollback --last), or delete skills/systematic-debugging/.
needs: []
after: []
settings: []
runs_code: true
ask_alone: false
---

## What changes

The Systematic debugging skill becomes its own part: `skills/systematic-debugging/`. It has no rule file.

## Why

In the owner's usage check (232 sessions since 2026-11-15) it was loaded 2 times.

In the skill, the references to the test-driven-development and verification-before-completion skills say "(if installed)".

## How it affects the agent

On a bug, a failing test or unexpected behavior, the skill loads and Claude investigates before it proposes a fix. It works through four phases: find the root cause, compare with working code, test one hypothesis at a time, then fix. After three failed fixes it stops and questions the approach.

The folder also has notes on root-cause tracing, waiting on conditions and layered checks, and a helper script, `find-polluter.sh`, that finds which test leaves stray files. Claude runs it only on purpose.

Tokens: about 45 always on; about 3,659 when the skill is used.

## Undo

Roll back this run (`rollback --last`), or delete `skills/systematic-debugging/`.
