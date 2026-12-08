---
id: 2026-12-08-subagents-no-leftover-shells
title: Sub-agents - no polling loops, no shells left running
kind: change
level: recommended
part: subagents
touches:
  - skills/delegation/SKILL.md
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Text only; a skill loaded before sub-agents start. No code runs, no network.
undo: Roll back this version.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

Every worker brief now says: no `sleep` polling loops (wait for the completion notice), and stop every background shell you started before you report.

## Why

Two agents of a finished job stayed listed as running for hours: each waited on a background polling loop it had started, and one loop could never end.

## How it affects the agent

Workers end cleanly when they report, so finished jobs no longer leave agents waiting in the list.

## Undo

Roll back this version.
