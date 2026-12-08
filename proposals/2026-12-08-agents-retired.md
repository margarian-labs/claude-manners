---
id: 2026-12-08-agents-retired
title: Planner, second opinion and Haiku worker - merged into Orchestration
kind: remove
level: recommended
part: agents
touches:
  - agents/planner.md
  - agents/second-opinion.md
  - agents/haiku-worker.md
tokens_always_on: "-295"
tokens_how: estimated chars/2.6
quality: tried
risk: Nothing is deleted when accepted with the Orchestration card; the three agent files only change owner. No code runs, no network.
undo: Roll back this run (rollback --last); the files come back from the backup.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The three agent files stay and now belong to Orchestration. The planner and second-opinion files keep the model value you chose. Accept this card together with "Orchestration - four parts become one" and the other two removal cards.

## Why

The planner, second-opinion and haiku-worker agents are part of the same way of working as the Orchestration rule. One part keeps them together.

## How it affects the agent

Nothing changes when this card is accepted with the Orchestration card. If the Orchestration card is not accepted in the same run, the three files are removed after a backup.

## Undo

Roll back this run (`rollback --last`); the files come back from the backup.
