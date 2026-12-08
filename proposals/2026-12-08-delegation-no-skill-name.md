---
id: 2026-12-08-delegation-no-skill-name
title: Delegation - no outside skill named
kind: change
level: recommended
part: subagents
touches:
  - skills/delegation/SKILL.md
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Text only; no code runs, no network.
undo: Roll back this version, or restore skills/delegation/SKILL.md from the previous version.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

In the delegation skill, the example of another project's skill that picks its own sub-agent models is removed. The sentence now reads: "Skills that pick their own sub-agent models follow this table instead."

## Why

The example named a skill that is not part of this setup.

## How it affects the agent

Nothing changes.

## Undo

Roll back this version, or restore `skills/delegation/SKILL.md` from the previous version.
