---
id: 2026-12-08-session-names
title: Session names - session id and session namer in one part
kind: add
level: recommended
part: session-names
touches:
  - hooks/session-id.sh
  - hooks/session-id.js
  - hooks/session-namer.sh
  - hooks/session-namer.js
  - settings.json
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Runs once at session start to print the id, and on prompts, where it starts a small background Haiku call to name each session, which costs a little usage. No other network.
undo: Roll back this run (rollback --last), or delete the four hook files and their settings entries.
needs: [cmd:node]
after: []
settings: []
runs_code: true
ask_alone: false
---

## What changes

Session id and Session namer become one part, Session names. It shows the session id at each session start and names each session with a project key and a short title. The main session of a job with sub-orchestrators (SOs) is now named `<KEY> MO <job title>` (MO = main orchestrator), no longer `<KEY> Orchestrator <job title>`. Older `<KEY> Orchestrator ...` names stay protected.

Accept this card together with the two removal cards (Session id and Session namer). Accepted together, nothing is deleted and your settings stay; if you accept a removal card alone, its hook files are deleted and its settings entry is removed.

## Why

Both were small hooks for the same thing: telling sessions apart. One part is simpler to install and update.

## How it affects the agent

The same hook files and settings entries keep working. The values you set for the projects folder and keys are kept. No tokens: the hooks add no text to the conversation, except the one session id line you see at start.

## Undo

Roll back this run (`rollback --last`), or delete the four hook files and their settings entries.
