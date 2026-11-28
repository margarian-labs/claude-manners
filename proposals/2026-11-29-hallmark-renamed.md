---
id: 2026-11-29-hallmark-renamed
title: Hallmark - removed, it is now called Real Design
kind: remove
level: recommended
part: skill-hallmark
touches:
  - skills/hallmark/
  - rules/claude-manners--hallmark.md
tokens_always_on: "-211"
tokens_how: estimated chars/2.6
quality: tried
risk: Deletes the Hallmark skill folder and its rule file from your config folder, after a backup; no code runs on its own, no network.
undo: Roll back this run (rollback --last); the Hallmark files come back from the backup.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The Hallmark skill (`skills/hallmark/`) and its rule file (`rules/claude-manners--hallmark.md`) are removed. They come back under the new name in the card "Real Design - Hallmark under its new name". Accept both cards together. If you accept this one and skip or postpone Real Design, its card does not come back: add Real Design later from the parts list.

## Why

Hallmark is now called Real Design, and its design rules are being extended. Keeping both would load two copies of the same skill.

## How it affects the agent

Until you accept the Real Design card, the agent has no website design skill. With both cards accepted it works as before, under `/real-design`. If you edited a Hallmark file, sync asks whether to keep it. A kept `skills/hallmark/SKILL.md` keeps loading as a one-file skill, so remove it unless you need it.

## Undo

Roll back this run (`rollback --last`); the Hallmark files come back from the backup.
