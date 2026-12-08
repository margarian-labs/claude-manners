---
id: 2026-12-08-compaction-recovery
title: Compaction - the 600k setting and compaction recovery in one part
kind: add
level: recommended
part: compaction
touches:
  - hooks/compact-recovery.sh
  - hooks/compact-recovery.js
  - compact-instructions.md
  - settings.json
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Changes two compaction settings and runs hooks before and after each compaction that print reminders into the session. Claude Code caps the 600k value at the model window. No network.
undo: Roll back this run (rollback --last), or delete the three recovery files and the compaction hook entries.
needs: [part:handoff, cmd:node]
after: []
settings: []
runs_code: true
ask_alone: false
---

## What changes

The two parts "Auto-compact at 600k" and "Compaction recovery" become one part named Compaction. It ships the 600k setting plus the recovery hooks (`hooks/compact-recovery.sh`, `hooks/compact-recovery.js`, `compact-instructions.md`). The files and settings are the same; only the part changes. Away mode now needs Compaction instead of Compaction recovery.

Accept this card together with the removal card for Compaction recovery. Accepted together, nothing is deleted and your settings stay; if you accept the removal card alone, the recovery hook files are deleted and their settings entries removed.

## Why

Both parts belong to the same job: keeping long sessions going and keeping your words after a compaction. One part is simpler to add, read and remove.

## How it affects the agent

No change in behavior. Compaction still starts at 600k tokens, and after each compaction the hook points Claude to the full transcript and your exact words. It adds about 255 tokens per compaction, nothing in normal turns.

## Undo

Roll back this run (`rollback --last`), or delete the three recovery files and the compaction hook entries.
