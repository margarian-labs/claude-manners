---
id: 2026-12-08-old-design-lookup-removed
title: Old design lookup - removed, it is now called Design lookup
kind: remove
level: recommended
part: skill-ui-ux-pro-max
touches:
  - skills/ui-ux-pro-max/
tokens_always_on: "-120"
tokens_how: estimated chars/2.6
quality: tried
risk: Deletes the old design database skill folder from your config folder, after a backup; no code runs on its own, no network.
undo: Roll back this run (rollback --last); the skill folder comes back from the backup.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The old design database skill folder (`skills/ui-ux-pro-max/`) is removed. It comes back under the new name in the card "Design lookup - the old skill under its new name". Accept both cards together. If you accept this one and skip or postpone Design lookup, its card does not come back: add Design lookup later from the parts list.

## Why

The skill was renamed to Design lookup so it reads as part of claude-manners. Keeping both would load two copies of the same skill. The readable-pages skill now names design-lookup.

## How it affects the agent

Until you accept the Design lookup card, the agent has no design database skill. With both cards accepted it works as before, under the new name. If you edited a file in the old folder, sync asks whether to keep it. A kept `skills/ui-ux-pro-max/SKILL.md` keeps loading as a one-file skill, so remove it unless you need it.

## Undo

Roll back this run (`rollback --last`); the files come back from the backup.
