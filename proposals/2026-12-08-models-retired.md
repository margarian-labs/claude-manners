---
id: 2026-12-08-models-retired
title: Models and effort - merged into Orchestration
kind: remove
level: recommended
part: models
touches:
  - settings.json
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Nothing is reset when accepted with the Orchestration card; the settings only change owner. No code runs, no network.
undo: Roll back this run (rollback --last); the settings come back from the backup.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

Your main model, effort levels and the sub-agent model setting stay and now belong to Orchestration. Accept this card together with "Orchestration - four parts become one" and the other two removal cards.

## Why

The model and effort choices go with the roles that use them. One part keeps them together.

## How it affects the agent

Nothing changes when this card is accepted with the Orchestration card. If the Orchestration card is not accepted in the same run, those settings entries are removed.

## Undo

Roll back this run (`rollback --last`); the settings come back from the backup.
