---
id: 2026-12-04-verification-before-completion
title: Verification before completion - from Superpowers
kind: add
level: recommended
part: skill-verification-before-completion
touches:
  - skills/verification-before-completion/
  - rules/claude-manners--verification-before-completion.md
tokens_always_on: "+170"
tokens_how: estimated chars/2.6
quality: tried
risk: A skill folder and a rule file in your config folder. Instructions only; loads when used. No code runs on its own, no network.
undo: Roll back this run (rollback --last), or delete skills/verification-before-completion/ and rules/claude-manners--verification-before-completion.md.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The Superpowers skill Verification before completion becomes its own part: `skills/verification-before-completion/`. It adds one rule line:

> Verification skill: before calling work done, fixed or passing, run the checks and show the output.

## Why

It is one of the Superpowers skills that stay. In the owner's usage check (232 sessions since 2026-11-15) it was loaded 2 times. On a PC that still has the plugin, accept it together with "Superpowers plugin - replaced by five skills".

It is a copy of the skill from obra/superpowers (version 7.0.2, MIT, Jesse Vincent; the licence stays in the folder). The only change from the original: long dashes became plain hyphens.

## How it affects the agent

Before Claude says work is done, fixed or passing, it runs the command that proves it and reads the full output. A failing check is reported as it is, with the output. The same gate applies before a commit or a pull request. The rule line loads every session, so the habit holds even when the skill is not open.

Tokens: about 170 always on; about 1,384 when the skill is used.

## Undo

Roll back this run (`rollback --last`), or delete `skills/verification-before-completion/` and `rules/claude-manners--verification-before-completion.md`.
