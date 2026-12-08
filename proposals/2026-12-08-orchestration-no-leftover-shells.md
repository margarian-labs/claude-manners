---
id: 2026-12-08-orchestration-no-leftover-shells
title: Orchestration - sub-orchestrators leave no shells running
kind: change
level: optional
part: orchestration
touches:
  - agents/sub-orchestrator.md
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Text only; an agent file loaded when a sub-orchestrator starts. No code runs, no network.
undo: Roll back this version.
needs: [part:subagents, part:agents, part:skill-grilling, claude>=2.1.339]
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

A sub-orchestrator never polls with sleep loops (a worker's completion notice wakes it) and stops every background shell it started before its final report.

## Why

Two agents of a finished job stayed listed as running for hours: each waited on a background polling loop it had started, and one loop could never end.

## How it affects the agent

Workers end cleanly when they report, so finished jobs no longer leave agents waiting in the list.

## Undo

Roll back this version.
