---
id: 2026-12-08-compact-recovery-retired
title: Compaction recovery - removed, it is now part of Compaction
kind: remove
level: recommended
part: compact-recovery
touches:
  - hooks/compact-recovery.sh
  - hooks/compact-recovery.js
  - compact-instructions.md
  - settings.json
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: With the Compaction card accepted in the same run, nothing is deleted: the files and hook entries move to Compaction. Accepted alone, it deletes the recovery hook files and compact-instructions.md after a backup and removes their settings entries; no code runs, no network.
undo: Roll back this run (rollback --last).
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The part Compaction recovery is removed as a separate part. Its hook scripts, `compact-instructions.md` and settings entries now live in the part Compaction. Accept this card together with the card "Compaction - the 600k setting and compaction recovery in one part". If you accept this one alone, the recovery files are deleted and their settings entries removed.

## Why

Compaction and its recovery do one job, so they are now one part. Keeping both would list the same hooks twice.

## How it affects the agent

With both cards accepted, nothing changes: the same hooks run after each compaction. If you edited one of the files, sync asks whether to keep it.

## Undo

Roll back this run (`rollback --last`); the files come back from the backup.
