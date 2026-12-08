---
id: 2026-12-08-session-id-retired
title: Session id - removed, it is now part of Session names
kind: remove
level: recommended
part: session-id
touches:
  - hooks/session-id.sh
  - hooks/session-id.js
  - settings.json
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: With the Session names card accepted in the same run, nothing is deleted: the files and the hook entry move to Session names. Accepted alone, it deletes the two hook files after a backup and removes the SessionStart entry; no code runs, no network.
undo: Roll back this run (rollback --last).
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

Session id is now part of Session names, so this entry is retired. The "Session ID: ..." line at session start is shown by Session names.

Accept this card together with the Session names card and the Session namer removal card. Accepted together, nothing is deleted and your settings stay. Accepted alone, the two hook files are deleted and the SessionStart entry is removed from your settings.

## Why

Session id and Session namer were merged into one part, so there is one install and one update.

## How it affects the agent

Nothing changes when all three cards are accepted. If you edited a hook file, sync asks whether to keep it. No tokens.

## Undo

Roll back this run (`rollback --last`); the files come back from the backup.
