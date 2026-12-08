---
id: 2026-12-08-brainstorming-retired
title: Brainstorming - removed, it is now part of Clarify
kind: remove
level: recommended
part: skill-brainstorming
touches:
  - skills/brainstorming/
  - rules/claude-manners--brainstorming.md
tokens_always_on: "-149"
tokens_how: estimated chars/2.6
quality: tried
risk: Deletes the old Brainstorming skill folder and its one-line rule from your config folder, after a backup; no code runs, no network.
undo: Roll back this run (rollback --last); the skill folder and the rule come back from the backup.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The old Brainstorming skill folder (`skills/brainstorming/`) and its one-line rule (`rules/claude-manners--brainstorming.md`) are removed. The rule "skip brainstorming unless I ask or use -p" goes too, because Clarify is never forced. Accept this card together with the Clarify card and the Grilling removal card. If you accept this one and skip Clarify, add Clarify from the parts list.

## Why

Brainstorming and Grilling overlapped, and a rule was needed to hold Brainstorming back. Clarify replaces both.

## How it affects the agent

The mockup server and the design-doc folders (`.brainstorm/` and `docs/specs/`) are unchanged and now live in the Clarify skill folder. Files you already have in your projects stay. If you edited a file in the old folder, sync asks whether to keep it.

## Undo

Roll back this run (`rollback --last`); the files come back from the backup.
