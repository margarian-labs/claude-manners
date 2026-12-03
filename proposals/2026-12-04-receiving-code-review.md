---
id: 2026-12-04-receiving-code-review
title: Receiving code review - from Superpowers
kind: add
level: recommended
part: skill-receiving-code-review
touches:
  - skills/receiving-code-review/
tokens_always_on: "+100"
tokens_how: estimated chars/2.6
quality: tried
risk: A skill folder in your config folder. Instructions only; loads when used. No code runs on its own, no network.
undo: Roll back this run (rollback --last), or delete skills/receiving-code-review/.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The Superpowers skill Receiving code review becomes its own part: `skills/receiving-code-review/`. It has no rule file.

## Why

It is one of the Superpowers skills that stay. In the owner's usage check (232 sessions since 2026-11-15) it was never loaded, but it is kept for feedback on pull requests. On a PC that still has the plugin, accept it together with "Superpowers plugin - replaced by five skills".

It is a copy of the skill from obra/superpowers (version 7.0.2, MIT, Jesse Vincent; the licence stays in the folder). The only change from the original: long dashes became plain hyphens.

## How it affects the agent

When review feedback arrives, from you or another reviewer, the skill loads. Claude reads all of it and checks each point against the code before it changes anything. It asks about anything unclear and pushes back with a reason when a suggestion looks wrong, instead of agreeing without checking. It fixes items one at a time, blocking issues first, then simple ones, then complex ones, testing each.

Tokens: about 100 always on; about 2,372 when the skill is used.

## Undo

Roll back this run (`rollback --last`), or delete `skills/receiving-code-review/`.
