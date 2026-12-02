---
id: 2026-12-02-handoff-no-prompt
title: Handoff - no more "hand off to a fresh session?" question
kind: change
level: recommended
part: handoff
touches:
  - hooks/handoff-prompt.sh
  - hooks/handoff-prompt.js
  - settings.json
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Deletes two hook files and one Stop hook entry in settings.json, after a backup; no code runs, no network.
undo: Roll back this run (rollback --last); the hook files and the Stop entry come back from the backup.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The Stop hook that asked "hand off to a fresh session?" after 2 compactions at 80% of the context is removed: `hooks/handoff-prompt.sh`, `hooks/handoff-prompt.js` and its Stop entry in `settings.json`. The handoff skill stays.

## Why

You decide when a session needs a handoff. Say "write a handoff" whenever you want one.

## How it affects the agent

Claude no longer stops after an answer to ask about a handoff, and no one-minute countdown appears. Its old notes in `hooks/state/handoff-prompt-*.json` stay behind; delete them if you like. If you edited one of the two hook files, sync asks whether to keep it.

## Undo

Roll back this run (`rollback --last`).
