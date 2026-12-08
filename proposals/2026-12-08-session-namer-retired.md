---
id: 2026-12-08-session-namer-retired
title: Session namer - removed, it is now part of Session names
kind: remove
level: recommended
part: session-namer
touches:
  - hooks/session-namer.sh
  - hooks/session-namer.js
  - settings.json
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: With the Session names card accepted in the same run, nothing is deleted: the files and the hook entry move to Session names. Accepted alone, it deletes the two hook files after a backup and removes the UserPromptSubmit entry; no code runs, no network.
undo: Roll back this run (rollback --last).
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

Session namer is now part of Session names, so this entry is retired. The main session of a job with sub-orchestrators (SOs) is now named `<KEY> MO <job title>` (MO = main orchestrator), no longer `<KEY> Orchestrator <job title>`; older `<KEY> Orchestrator ...` names stay protected.

Accept this card together with the Session names card and the Session id removal card. Accepted together, nothing is deleted and your settings stay. Accepted alone, the two hook files are deleted and the UserPromptSubmit entry is removed from your settings.

## Why

Session id and Session namer were merged into one part, so there is one install and one update.

## How it affects the agent

Nothing changes when all three cards are accepted, except the new MO name. If you edited a hook file, sync asks whether to keep it. Your projects folder and key values are kept. No tokens.

## Undo

Roll back this run (`rollback --last`); the files come back from the backup.
