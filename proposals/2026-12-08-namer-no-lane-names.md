---
id: 2026-12-08-namer-no-lane-names
title: Session names - lane names no longer protected
kind: change
level: recommended
part: session-namer
touches:
  - hooks/session-namer.js
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Changes the session-namer hook, which runs on every prompt. No network.
undo: Roll back this version.
needs: []
after: []
settings: []
runs_code: true
ask_alone: false
---

## What changes

Lane sessions are retired, so only names of the form `<KEY> Orchestrator ...` stay protected from the naming model. Lane names are no longer kept.

## Why

Orchestration now runs sub-orchestrator agents inside the main session, so lane sessions no longer exist and their names need no protection.

## How it affects the agent

Nothing changes for the agent. The hook runs as before, with one less protected name pattern. No extra tokens.

## Undo

Roll back this version.
