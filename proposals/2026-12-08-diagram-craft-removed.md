---
id: 2026-12-08-diagram-craft-removed
title: Diagram craft - removed
kind: remove
level: recommended
part: skill-diagram-craft
touches:
  - skills/diagram-craft/
tokens_always_on: "-134"
tokens_how: estimated chars/2.6
quality: tried
risk: Deletes the Diagram craft skill folder from your config folder, after a backup; no code runs, no network.
undo: Roll back this run (rollback --last); the skill folder comes back from the backup.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The Diagram craft skill (`skills/diagram-craft/`) is removed from your config folder. Nothing replaces it.

## Why

In the owner's usage check since 2026-10-05 (5,651 sessions) Claude never loaded this skill, yet its description (about 134 tokens) was in every session. The readable-pages skill no longer points to it (see the card "Readable pages - points to Design lookup").

## How it affects the agent

The agent no longer lists this skill. About 134 tokens leave every session. If you edited a file in the folder, sync asks whether to keep it.

## Undo

Roll back this run (`rollback --last`); the files come back from the backup.
