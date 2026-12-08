---
id: 2026-12-08-grilling-retired
title: Grilling - removed, it is now part of Clarify
kind: remove
level: recommended
part: skill-grilling
touches:
  - skills/grilling/
tokens_always_on: "-155"
tokens_how: estimated chars/2.6
quality: tried
risk: Deletes the old Grilling skill folder from your config folder, after a backup; no code runs, no network.
undo: Roll back this run (rollback --last); the skill folder comes back from the backup.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The old Grilling skill folder (`skills/grilling/`) is removed. Its question rounds live on in Clarify. Accept this card together with the Clarify card and the Brainstorming removal card. If you accept this one and skip Clarify, the questions do not come back by themselves: add Clarify from the parts list.

## Why

Grilling and Brainstorming overlapped. Clarify is one skill that does both, and it is never forced.

## How it affects the agent

Until you accept the Clarify card, the agent has no question-round skill. With all cards accepted it asks as before, from Clarify. If you edited a file in the old folder, sync asks whether to keep it.

## Undo

Roll back this run (`rollback --last`); the files come back from the backup.
