---
id: 2026-12-08-deprecation-and-migration-removed
title: Deprecation and migration - removed
kind: remove
level: recommended
part: skill-deprecation-and-migration
touches:
  - skills/deprecation-and-migration/
tokens_always_on: "-89"
tokens_how: estimated chars/2.6
quality: tried
risk: Deletes the Deprecation and migration skill folder from your config folder, after a backup; no code runs, no network.
undo: Roll back this run (rollback --last); the skill folder comes back from the backup.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The Deprecation and migration skill (`skills/deprecation-and-migration/`) is removed from your config folder. Nothing replaces it.

## Why

In the owner's usage check since 2026-10-05 (5,651 sessions) Claude never loaded this skill, yet its description (about 89 tokens) was in every session.

## How it affects the agent

The agent no longer lists this skill. About 89 tokens leave every session. If you edited a file in the folder, sync asks whether to keep it.

## Undo

Roll back this run (`rollback --last`); the files come back from the backup.
